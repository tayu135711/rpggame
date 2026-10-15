/* =========================================================
   stomach.js — 胃袋システム & 食中毒システム (2026/08/01 追加)
   依存: config.js (STOMACH_EAT_RESTORE, FOOD_POISON_CONFIG, FRESHNESS_STATUS等),
        party.js (box/party/showToast), freshness.js (getFreshnessStatus)
   読み込み順: config.js → ... → party.js → freshness.js → stomach.js → island.js → ...

   仕様まとめ:
   【胃袋システム】(仕様書「11_胃袋システム」より)
   - 既存のスタミナ(stamina/consumeStamina)を「胃袋」と呼び替えて流用
   - 壁時計での自動回復は廃止(island.jsのregenStaminaを無効化済み)
   - ボックスの子を「食べる」と、その子は消滅して胃袋が回復する
   - 食べる前に確認ダイアログを出す(「今日はもう表示しない」で以降スキップ可)
   - 箱もからっぽ・胃袋もからっぽの時だけ、スイートポテトが非常食をくれる
     (2026/08/09修正: 現実カレンダーの1日1回ではなく、EMERGENCY_FOOD_COOLDOWN_MSごとの実時間クールダウン制)

   【食中毒システム】(仕様書「12_食中毒システム(理不尽版)」より、確定仕様)
   - 食べた瞬間に安全/食中毒を内部で確定させるが、結果はプレイヤーには見せない
   - 実際に効果が出るのは、次に胃袋を消費してステージへ出発したタイミング
   - 消費期限切れ(SPOILED)の個体だけは、「今日はもう表示しない」を無視して
     必ず確認ダイアログを出す(安全弁)
   - 発動タイミングが戦闘中と重なった場合は、その場では発動させず
     フィールド探索に戻ったタイミングだけで進行させる(tickの呼び出し場所を
     フィールド探索ループだけに限定することで自然に実現している)
========================================================= */

/**
 * 型定義 (2026/08/24 フェーズ2で追加)
 */
interface PendingFoodPoison {
  severityKey: 'EXPIRED' | 'SPOILED';
  name?: string;
  delayRemaining: number;
}

interface ActiveFoodPoison {
  severityKey: 'EXPIRED' | 'SPOILED';
  causeName: string | null;
  ticksLeft: number;
  totalTicks: number;
  intervalMs: number;
  hpDamagePerTick: number;
  screenShake: boolean;
  rewardMult: number;
}

/* ---------------------------------------------------------
   「今日はもう表示しない」判定 (実際のカレンダー日付ベース)
--------------------------------------------------------- */
function getTodayKey(): string {
  return new Date().toDateString();
}

function isEatConfirmSkippedToday(): boolean {
  return localStorage.getItem('eatConfirmSkipDate') === getTodayKey();
}
function setEatConfirmSkippedToday(): void {
  localStorage.setItem('eatConfirmSkipDate', getTodayKey());
}

/* ---------------------------------------------------------
   確認ダイアログ (ゲート/宝箱の確認パネルと同じ見た目のパターンを流用)
--------------------------------------------------------- */
const eatConfirmPanelEl  = document.getElementById('eat-confirm-panel') as HTMLElement;
const eatConfirmTitleEl  = document.getElementById('eat-confirm-title') as HTMLElement;
const eatConfirmStatsEl  = document.getElementById('eat-confirm-stats') as HTMLElement | null;
const eatConfirmDescEl   = document.getElementById('eat-confirm-desc') as HTMLElement;
const eatConfirmSkipRow  = document.getElementById('eat-confirm-skip-label') as HTMLElement | null;
const eatConfirmSkipBox  = document.getElementById('eat-confirm-skip-today') as HTMLInputElement | null;
const btnEatYes = document.getElementById('btn-eat-yes');
const btnEatNo  = document.getElementById('btn-eat-no');

let eatConfirmOpen: boolean  = false;
let eatConfirmIndex: number = -1;

/** ボックスの「🍽」ボタンから呼ばれるエントリーポイント */
function requestEatFromBox(index: number): void {
  const fighter: Fighter = box[index]!;
  if (!fighter) return;

  // スイートポテト/タケオ/お絵かきの「はじめての仲間」は食料ではなく、物語上の
  // 仲間キャラクター。ボックスに入っていても「食べる」操作そのものを出さない/
  // 直接呼ばれても拒否する。
  // (2026/09/10 修正: タケオの除外が漏れており、パーティ満員時にボックスへ避難した
  //  タケオが「たべる」ボタンから実際に食べられてしまうバグがあった)
  // (2026/09/25 修正: 同じ理由で、お絵かきで作った「はじめての仲間」も除外漏れして
  //  いた。プレイヤー自身が描いた一点物のキャラクターなので、食料として消費されて
  //  はいけない)
  if (fighter.isSweetPotatoAlly || fighter.typeRef?.name === 'スイートポテト'
      || fighter.isTakeoAlly || fighter.typeRef?.name === 'タケオ'
      || fighter.isDrawnAlly) {
    showToast('スイートポテトや タケオ、じぶんで描いた仲間は 食べられない なかまだよ');
    return;
  }

  // 2026/08/02 修正: 胃袋がMAX(3)の時にも食べられてしまっていた問題。
  // 満腹の時点で弾き、確認ダイアログにも進ませない。
  if (typeof stamina !== 'undefined' && stamina >= MAX_STAMINA) {
    showToast('もう おなかいっぱいで これ以上は 食べられないよ');
    return;
  }

  const status = (typeof getFreshnessStatus === 'function') ? getFreshnessStatus(fighter) : FRESHNESS_STATUS.FRESH;

  // 消費期限切れは安全弁: 「今日はもう表示しない」を無視して必ず確認する
  const forceConfirm = (status === FRESHNESS_STATUS.SPOILED);

  if (!forceConfirm && isEatConfirmSkippedToday()) {
    performEat(index);
    return;
  }
  openEatConfirm(index, status, forceConfirm);
}
window.requestEatFromBox = requestEatFromBox;

/**
 * 釣った魚を食べる。
 * 2026/10/13 変更: 魚も傷むようになった。魚は傷みやすいので「消費期限型」(期限=安全の期限)。
 *   ・新鮮 / もうすぐ期限(EXPIRED) … 食べても安全(もうすぐ期限は「早めに食べてね」の警告だけ)
 *   ・消費期限切れ(SPOILED) … 食べる前に必ず確認を出し、食べた瞬間に食中毒の抽選をする
 *     (結果は見せず、次の出発で発動 = rollFoodPoisonByStatus。仲間を食べた時と同じ仕組み)
 * kind: 食べる魚の鮮度(FRESH/EXPIRED/SPOILED)。「もちもの」の鮮度ごとのボタンから渡される。
 *       省略時は、いちばん新しい鮮度の魚を食べる。
 */
function requestEatFish(kind?: FreshnessStatus): void {
  if (typeof tickFish === 'function') tickFish();
  const count = Math.max(0, Number(typeof fishFoodCount !== 'undefined' ? fishFoodCount : 0));
  if (count <= 0) {
    showToast('食べられる魚が ないよ。島の釣り場で つってみよう！');
    return;
  }
  if (typeof stamina !== 'undefined' && stamina >= MAX_STAMINA) {
    showToast('もう おなかいっぱいで 魚を食べられないよ');
    return;
  }

  // どの鮮度の魚を食べるか決める(省略時は新しい順)
  const sum = (typeof getFishFreshnessSummary === 'function') ? getFishFreshnessSummary() : { fresh: count, expired: 0, spoiled: 0 };
  const target: FreshnessStatus = (kind === FRESHNESS_STATUS.FRESH || kind === FRESHNESS_STATUS.EXPIRED || kind === FRESHNESS_STATUS.SPOILED)
    ? kind
    : (sum.fresh > 0 ? FRESHNESS_STATUS.FRESH : sum.expired > 0 ? FRESHNESS_STATUS.EXPIRED : FRESHNESS_STATUS.SPOILED);
  const have = target === FRESHNESS_STATUS.FRESH ? sum.fresh : target === FRESHNESS_STATUS.EXPIRED ? sum.expired : sum.spoiled;
  if (have <= 0) {
    showToast('その魚は もう いないよ');
    return;
  }

  if (target !== FRESHNESS_STATUS.SPOILED) {
    // 新鮮・もうすぐ期限の魚は安全なので、確認なしでそのまま食べる
    eatFishOfStatus(target);
    return;
  }
  // 消費期限切れの魚は、仲間(消費期限切れ)と同じく毎回かならず確認する(「今日はもう表示しない」は無し)
  const message = 'あれ、なんだか においが……この魚は 消費期限が 切れているよ。ほんとうに 食べて だいじょうぶ？';
  if (typeof openConfirmDialog === 'function') {
    openConfirmDialog({
      id: 'eat-fish',
      message,
      yesLabel: '食べる',
      noLabel: 'やめる',
      onYes: () => eatFishOfStatus(target),
    });
  } else {
    eatFishOfStatus(target);
  }
}
window.requestEatFish = requestEatFish;

// 魚を食べた時の「むしゃむしゃ……」演出用タイマー(連打しても前の演出を打ち切って重ならないようにする)
let eatFishToastTimers: ReturnType<typeof setTimeout>[] = [];

/** 指定した鮮度の魚を1匹食べる本体(確認を通ったあとに呼ぶ) */
function eatFishOfStatus(status: FreshnessStatus): void {
  if (typeof consumeOneFish !== 'function') return;
  // 確認ダイアログを開いている間に時間がたって、鮮度が変わっていることもある。
  // 取り出す直前にもう一度、指定の鮮度の魚が残っているかを確かめる
  const consumed = consumeOneFish('eat', status);
  if (!consumed) {
    showToast('食べられる魚が ないよ。島の釣り場で つってみよう！');
    return;
  }
  const restore  = consumed.eatRestore;
  const fishName = consumed.name;

  // 食中毒の抽選は「食べた瞬間」に内部で確定させる(結果は見せない)。新鮮な魚は必ず安全
  if (typeof rollFoodPoisonByStatus === 'function') rollFoodPoisonByStatus(status, fishName);

  // 2026/10/14 追加: 傷んでいない魚は、たんぱく質として胃袋の中身に入る
  let fishNutrientNote = '';
  if (status !== FRESHNESS_STATUS.SPOILED) {
    addNutrient('protein');
    fishNutrientNote = getNutrientToastNote('protein');
  }

  if (typeof stamina !== 'undefined') stamina = Math.min(MAX_STAMINA, stamina + restore);
  if (typeof updateStaminaUI === 'function') updateStaminaUI();
  if (typeof updateFishUI === 'function') updateFishUI();
  if (typeof SFX !== 'undefined' && typeof SFX.eat === 'function') SFX.eat();

  eatFishToastTimers.forEach(clearTimeout);
  eatFishToastTimers = [];
  if (status === FRESHNESS_STATUS.FRESH) {
    showToast(`<span style="color:var(--green);">${fishName}を むしゃむしゃ……食べた！新鮮で安心、胃袋が <b>+${restore}</b> 回復した</span>${fishNutrientNote}`, { duration: fishNutrientNote ? 3600 : undefined });
  } else if (status === FRESHNESS_STATUS.EXPIRED) {
    // もうすぐ期限(消費期限型の警告段階)。まだ安全なので、「早めに食べて正解」と伝える
    showToast(`<span style="color:#e0a83a;">${fishName}を むしゃむしゃ……食べた！もうすぐ期限だったから 早めに食べて 正解。胃袋が <b>+${restore}</b> 回復した</span>${fishNutrientNote}`, { duration: fishNutrientNote ? 3600 : 3000 });
  } else {
    // 消費期限切れ: 仲間を食べた時と同じ「前兆だけ見せて、結果は見せない」演出
    showToast('……いただきます。', { suspense: true, duration: 500 });
    eatFishToastTimers.push(setTimeout(() => {
      showToast(`<span style="color:var(--red);">……なんだか ちょっと へんな においが した きがする……</span>`);
    }, 700));
    eatFishToastTimers.push(setTimeout(() => {
      showToast(`${fishName}を むしゃむしゃ……食べた！胃袋が <b>+${restore}</b> 回復した`);
    }, 1700));
  }
  if (typeof updateInventoryUI === 'function') updateInventoryUI();
  if (typeof saveGame === 'function') saveGame(false);
}



function openEatConfirm(index: number, status: FreshnessStatus, forceConfirm: boolean): void {
  const fighter: Fighter = box[index]!;
  if (!fighter) return;
  eatConfirmOpen  = true;
  eatConfirmIndex = index;

  eatConfirmTitleEl.textContent = `${fighter.name} を 食べますか？`;
  if (eatConfirmStatsEl) {
    const before = typeof stamina === 'number' ? stamina : 0;
    const after = Math.min(MAX_STAMINA, before + STOMACH_EAT_RESTORE);
    // 2026/10/13 変更: 状態の呼び名は期限の種類で変わる(消費期限型=もうすぐ期限/消費期限切れ、賞味期限型=賞味期限切れ/傷んでいる)
    const statusLabel = (typeof getFreshnessStatusName === 'function' && typeof getDeadlineType === 'function')
      ? getFreshnessStatusName(status, getDeadlineType(fighter))
      : (status === FRESHNESS_STATUS.FRESH ? '新鮮' : status === FRESHNESS_STATUS.EXPIRED ? '賞味期限切れ' : '消費期限切れ');
    eatConfirmStatsEl.innerHTML = `<span>Lv.${fighter.level || 1}</span><span>胃袋 ${before}/${MAX_STAMINA} → ${after}/${MAX_STAMINA}</span><span class="eat-freshness ${status === FRESHNESS_STATUS.FRESH ? 'fresh' : 'warning'}">鮮度：${statusLabel}</span>`;
  }
  // 2026/10/13 変更: 期限の種類(消費期限型/賞味期限型)と残り時間を、確認の文面に出す
  const deadlineType: DeadlineType = (typeof getDeadlineType === 'function') ? getDeadlineType(fighter) : 'use';
  const deadlineText = (typeof getFreshnessDeadlineText === 'function') ? getFreshnessDeadlineText(fighter) : '';
  if (status === FRESHNESS_STATUS.SPOILED) {
    eatConfirmDescEl.textContent = deadlineType === 'use'
      ? 'あれ、なんだか においが……消費期限が 切れているよ。ほんとうに 食べて だいじょうぶ？'
      : 'あれ、なんだか においが……傷んでいるみたい。ほんとうに 食べて だいじょうぶ？';
  } else if (status === FRESHNESS_STATUS.EXPIRED) {
    // 賞味期限切れは「おいしさの期限切れ」。味は落ちているが、食べても安全。
    // 消費期限型の「もうすぐ期限」は、まだ安全だけど早めに食べたほうがいい、という警告
    eatConfirmDescEl.textContent = deadlineType === 'best'
      ? '賞味期限が 切れているよ。味は 落ちているけど 食べても だいじょうぶ。一度食べると もとにはもどせません'
      : `${deadlineText}。まだ安全だから、早めに食べるのは 正解！一度食べると もとにはもどせません`;
  } else {
    eatConfirmDescEl.textContent = `${deadlineText ? deadlineText + '。' : ''}一度食べると、もとにはもどせません`;
  }

  // 消費期限切れの時だけ「今日はもう表示しない」を隠す(=毎回必ず聞く安全弁)
  if (eatConfirmSkipRow) eatConfirmSkipRow.style.display = forceConfirm ? 'none' : 'flex';
  if (eatConfirmSkipBox) eatConfirmSkipBox.checked = false;

  eatConfirmPanelEl.style.display = 'block';
}

function closeEatConfirm(): void {
  eatConfirmOpen  = false;
  eatConfirmIndex = -1;
  eatConfirmPanelEl.style.display = 'none';
}

if (btnEatYes) {
  btnEatYes.addEventListener('click', () => {
    const index = eatConfirmIndex;
    if (eatConfirmSkipRow && eatConfirmSkipRow.style.display !== 'none' && eatConfirmSkipBox && eatConfirmSkipBox.checked) {
      setEatConfirmSkippedToday();
    }
    closeEatConfirm();
    if (index >= 0) performEat(index);
  });
}
if (btnEatNo) {
  btnEatNo.addEventListener('click', () => {
    if (typeof SFX !== 'undefined') SFX.cancel?.();
    closeEatConfirm();
  });
}

/* ---------------------------------------------------------
   実際に食べる処理
--------------------------------------------------------- */
function performEat(index: number): void {
  const fighter: Fighter = box[index]!;
  if (!fighter) return;
  // 2026/09/10 修正: requestEatFromBox側のガードと同じ理由(タケオの除外漏れ)。
  // performEatは直接呼ばれる経路(isEatConfirmSkippedToday時など)もあるため、
  // ここでも二重チェックしておく。
  // 2026/09/28 修正: requestEatFromBox側にだけ入っていたお絵かきの仲間(isDrawnAlly)の除外が
  // こちらに無かったので揃えた(直接呼ばれる経路の二重チェックの意味がなかった)。
  if (fighter.isSweetPotatoAlly || fighter.typeRef?.name === 'スイートポテト'
      || fighter.isTakeoAlly || fighter.typeRef?.name === 'タケオ'
      || fighter.isDrawnAlly) {
    showToast('スイートポテトや タケオ、じぶんで描いた仲間は 食べられない なかまだよ');
    return;
  }

  // 2026/08/02 追加: 食中毒に「当たったかどうか」とは無関係に、消費期限が切れた個体を
  // 食べた瞬間は一律で不穏な前兆トーストを出す。結果が見えないまま少しドキドキさせるための演出で、
  // 実際に食中毒が発動するかどうかの抽選(rollFoodPoisonSecretly)には一切影響しない。
  // 2026/10/13 変更: 賞味期限切れ(味が落ちただけで安全)では不穏な前兆を出さない。
  const freshnessStatus = (typeof getFreshnessStatus === 'function') ? getFreshnessStatus(fighter) : FRESHNESS_STATUS.FRESH;
  const isSuspicious = freshnessStatus === FRESHNESS_STATUS.SPOILED;
  const isStale      = freshnessStatus === FRESHNESS_STATUS.EXPIRED;
  const freshnessDeadlineType: DeadlineType = (typeof getDeadlineType === 'function') ? getDeadlineType(fighter) : 'use';
  const fighterName = fighter.name;

  // 食中毒判定は「食べた瞬間」に内部で確定させる(結果は見せない)
  rollFoodPoisonSecretly(fighter);

  // 2026/10/14 追加: 消費期限切れ(危険)でなければ、食べた仲間の栄養が胃袋の中身に入る
  let nutrientNote = '';
  if (!isSuspicious) {
    const gained = getNutrientOfFighter(fighter);
    addNutrient(gained);
    nutrientNote = getNutrientToastNote(gained);
  }

  // ボックスから消滅させる
  box.splice(index, 1);

  // 胃袋(スタミナ)を回復
  if (typeof stamina !== 'undefined') {
    stamina = Math.min(MAX_STAMINA, stamina + STOMACH_EAT_RESTORE);
  }
  if (typeof updateStaminaUI === 'function') updateStaminaUI();

  if (typeof SFX !== 'undefined' && typeof SFX.eat === 'function') SFX.eat();

  // 2026/08/15追加(仕様会議⑪): 「食べる」演出に「いただきます」の儀式を追加。
  // 元々「捕獲したモンスターを、最終的には食べないといけない」という切なさをテーマとして
  // あえて残す方針なので、演出を茶化さず、きちんと手を合わせる間を作ってから食べ始める。
  showToast('……いただきます。', { suspense: true, duration: 500 });

  // 2026/08/02 追加(仕様書11シート item13): そうびガチャの「溜めてから結果表示」を「食べる」にも流用。
  // 「むしゃむしゃ……」で一拍(溜め)を作ってから、そうびガチャのレアリティ色分けと同じ発想で
  // 安全(緑)/不穏(黄・赤)を色で出し分ける。抽選そのものへの影響は一切ない、見た目だけの演出。
  const eatWithTimers = performEat as typeof performEat & {
    _mushaTimer?: ReturnType<typeof setTimeout>;
    _revealTimer?: ReturnType<typeof setTimeout>;
    _toastTimer?: ReturnType<typeof setTimeout>;
  };
  clearTimeout(eatWithTimers._mushaTimer);
  eatWithTimers._mushaTimer = setTimeout(() => {
    showToast('むしゃむしゃ……', { suspense: true, duration: 700 });
  }, 500);

  clearTimeout(eatWithTimers._revealTimer);
  eatWithTimers._revealTimer = setTimeout(() => {
    if (typeof SFX !== 'undefined' && typeof SFX.gacha === 'function') SFX.gacha();

    if (isSuspicious) {
      showToast(`<span style="color:var(--red);">……なんだか ちょっと へんな においが した きがする……</span>`);
      clearTimeout(eatWithTimers._toastTimer);
      eatWithTimers._toastTimer = setTimeout(() => {
        showToast(`${fighterName}を むしゃむしゃ……食べた！胃袋がすこし回復した`);
      }, 900);
    } else if (isStale) {
      // 賞味期限型: 味が落ちただけで安全 / 消費期限型の「もうすぐ期限」: 早めに食べて正解
      const staleMsg = (freshnessDeadlineType === 'best')
        ? `${fighterName}を むしゃむしゃ……食べた！味は すこし おちていたけど、賞味期限切れなら だいじょうぶ。胃袋がすこし回復した`
        : `${fighterName}を むしゃむしゃ……食べた！もうすぐ消費期限だったから 早めに食べて 正解。胃袋がすこし回復した`;
      showToast(`<span style="color:#e0a83a;">${staleMsg}</span>${nutrientNote}`, { duration: nutrientNote ? 3600 : undefined });
    } else {
      showToast(`<span style="color:var(--green);">${fighterName}を むしゃむしゃ……食べた！新鮮で安心、胃袋がすこし回復した</span>${nutrientNote}`, { duration: nutrientNote ? 3600 : undefined });
    }
  }, 1200);

  if (typeof renderBoxRoster === 'function') renderBoxRoster();
  if (typeof saveGame === 'function') saveGame(false);
}

/* ---------------------------------------------------------
   栄養 (2026/10/14 追加。プロトタイプ)
   仲間や魚を食べると、その食べ物の主な栄養が「胃袋の中身」(nutrientBuffer、最大3つ)に入る。
   総攻撃のとき、いちばん最近食べた栄養のうち効果が実装済みのもの(いまは たんぱく質=火 だけ)が
   あれば、総攻撃が約7秒の「連携攻撃」(battle-coop.ts)になり、その栄養を1つ使い切る。
   ・食べたもの(仲間/魚)が消費期限切れ(危険)のときは、食中毒だけで栄養は入らない
   ・栄養の割り当ては食材のジャンル(freshness.tsのFOOD_CATEGORY_TABLE)から決める:
       肉・魚介 → たんぱく質 / 果物 → ビタミン / それ以外(菓子・パン・栗など) → 炭水化物
     (脂質・ミネラルを割り当てる食べ物は、設計メモで決めてから足す)
--------------------------------------------------------- */
type Nutrient = 'protein' | 'carb' | 'fat' | 'vitamin' | 'mineral';
const NUTRIENT_IDS: Nutrient[] = ['protein', 'carb', 'fat', 'vitamin', 'mineral'];
const NUTRIENT_NAMES: Record<Nutrient, string> = {
  protein: 'たんぱく質', carb: '炭水化物', fat: '脂質', vitamin: 'ビタミン', mineral: 'ミネラル',
};
/** 総攻撃の連携攻撃が実装済みの栄養と、その属性。ここに足すと、その栄養を食べたとき総攻撃が変わる */
const NUTRIENT_ALLOUT_ELEMENT: Partial<Record<Nutrient, ElementKey>> = { protein: 'fire' };
/** 胃袋の中身(栄養)の最大数。あふれたら古いものから消える */
const NUTRIENT_BUFFER_MAX = 3;
let nutrientBuffer: Nutrient[] = [];

/** 食べた仲間の主な栄養 */
function getNutrientOfFighter(fighter: Fighter): Nutrient {
  const cat = (typeof getFoodCategory === 'function') ? getFoodCategory(fighter) : null;
  if (cat === FOOD_CATEGORY.MEAT || cat === FOOD_CATEGORY.SEAFOOD) return 'protein';
  if (cat === FOOD_CATEGORY.FRUIT) return 'vitamin';
  return 'carb';
}

/** 栄養を胃袋の中身に入れる(最大数を超えたら古いものから捨てる) */
function addNutrient(n: Nutrient): void {
  nutrientBuffer.push(n);
  while (nutrientBuffer.length > NUTRIENT_BUFFER_MAX) nutrientBuffer.shift();
  updateAllOutNutrientUI();
}

/** 総攻撃を変える栄養(いちばん最近食べた、効果が実装済みのもの)。無ければ null */
function pickAllOutNutrient(): Nutrient | null {
  for (let i = nutrientBuffer.length - 1; i >= 0; i--) {
    const n = nutrientBuffer[i]!;
    if (NUTRIENT_ALLOUT_ELEMENT[n]) return n;
  }
  return null;
}

/** 栄養を1つ使い切る(いちばん新しい同じ栄養から)。使えたら true */
function consumeNutrient(n: Nutrient): boolean {
  const idx = nutrientBuffer.lastIndexOf(n);
  if (idx === -1) return false;
  nutrientBuffer.splice(idx, 1);
  updateAllOutNutrientUI();
  return true;
}

/** 食べた時のトーストに添える一言。総攻撃が変わる栄養のときだけ出す(効果の無い栄養は静かに記録するだけ) */
function getNutrientToastNote(n: Nutrient): string {
  const el = NUTRIENT_ALLOUT_ELEMENT[n];
  if (!el) return '';
  const elName = (typeof ELEMENT_NAMES !== 'undefined' && ELEMENT_NAMES[el]) || el;
  return `<br><span style="font-size:11px; color:var(--gold);">${NUTRIENT_NAMES[n]}を とりこんだ！ 総攻撃が ${elName}の 連携攻撃に！</span>`;
}

/** 戦闘の「総攻撃」ボタンに、いまの栄養で変わる属性を小さく出す(無ければ隠す) */
function updateAllOutNutrientUI(): void {
  const badge = document.getElementById('all-out-nutrient');
  if (!badge) return;
  const n = pickAllOutNutrient();
  if (!n) {
    badge.style.display = 'none';
    badge.textContent = '';
    badge.title = '';
    return;
  }
  const el = NUTRIENT_ALLOUT_ELEMENT[n]!;
  const elName = (typeof ELEMENT_NAMES !== 'undefined' && ELEMENT_NAMES[el]) || el;
  badge.textContent = elName;
  badge.title = `${NUTRIENT_NAMES[n]}の力: 総攻撃が ${elName}の 連携攻撃になる(使うと栄養を1つ使い切る)`;
  badge.style.display = 'inline-block';
}
window.updateAllOutNutrientUI = updateAllOutNutrientUI;

/* ---------------------------------------------------------
   食中毒: 判定 (食べた瞬間) と 発動 (次の出発タイミング)
--------------------------------------------------------- */
// 発動待ちの食中毒キュー。{ severityKey, delayRemaining } の配列
let pendingFoodPoisons: PendingFoodPoison[] = [];
// 現在フィールドで進行中の食中毒(1件だけ。探索ステージをまたいで残らない)
let activeFoodPoison: ActiveFoodPoison | null = null;
let foodPoisonTickAccumMs: number = 0;
let foodPoisonShakeUntil: number  = 0;

/** 食べた瞬間に呼ぶ(仲間を食べる時)。仲間の鮮度から食中毒の抽選をする */
function rollFoodPoisonSecretly(fighter: Fighter): void {
  const status = (typeof getFreshnessStatus === 'function') ? getFreshnessStatus(fighter) : FRESHNESS_STATUS.FRESH;
  rollFoodPoisonByStatus(status, fighter.name);
}

/**
 * 食べた瞬間に呼ぶ。安全/食中毒を内部でこっそり決めてキューに積む(プレイヤーには見せない)。
 * 2026/10/13 追加: 仲間(rollFoodPoisonSecretly)と釣った魚(eatFishOfStatus)の両方から使えるように、
 * 「鮮度と名前」だけを受け取る形に切り出した。発動の仕組み(次の出発で発動)は完全に共通。
 */
function rollFoodPoisonByStatus(status: FreshnessStatus, foodName?: string | null): void {
  // 2026/10/13 変更: 食中毒の抽選に入るのは消費期限切れ(安全でない)だけ。
  // 新鮮なものはもちろん、賞味期限切れ(おいしさが落ちただけ)も食べて安全。
  if (status !== FRESHNESS_STATUS.SPOILED) return;

  const severityKey = 'SPOILED';
  const cfg = FOOD_POISON_CONFIG[severityKey];
  if (Math.random() >= cfg.chance) return; // 抽選の結果セーフ

  pendingFoodPoisons.push({
    severityKey,
    // 2026/08/02 追加: 発動時に「何を食べたせいか」を名指しできるように、食べた個体の名前も控えておく
    // (原因と罰の結びつきが、潜伏期間のせいで弱くなりすぎるのを防ぐための対応)
    name: foodName || undefined,
    // 「発動が遅い」個体(賞味期限切れ)は50%の確率でさらに1回、出発を先送りする
    delayRemaining: (cfg.slowOnset && Math.random() < 0.5) ? 1 : 0,
  });
}

/** 出発ボタンを押した瞬間(=consumeStaminaの直後)に呼ぶ */
function onDepartForFoodPoison(): void {
  if (pendingFoodPoisons.length === 0) return;

  // まず、前回までの出発で先送りカウンタが0になっている物があれば1件だけ発動させる
  // (「賞味期限切れ→発動が遅い」を、今回の出発ではなく次の出発まで持ち越すため、
  //  発動判定 → 先送りカウンタ減算 の順にしている点が重要)
  if (!activeFoodPoison) {
    const idx = pendingFoodPoisons.findIndex(p => p.delayRemaining <= 0);
    if (idx >= 0) {
      const picked = pendingFoodPoisons.splice(idx, 1)[0]!;
      activateFoodPoison(picked.severityKey, picked.name);
    }
  }

  // その上で、まだ先送り中のものは1回分だけカウンタを減らす(次の出発で発動候補になる)
  pendingFoodPoisons.forEach(p => { if (p.delayRemaining > 0) p.delayRemaining--; });
}
window.onDepartForFoodPoison = onDepartForFoodPoison;

function activateFoodPoison(severityKey: 'EXPIRED' | 'SPOILED', causeName?: string | null): void {
  const cfg = FOOD_POISON_CONFIG[severityKey];
  // 2026/08/02 修正: 固定ダメージだとレベルが上がるほど相対的に軽くなってしまうため、
  // 発動時点のmaxHpに対する割合から実際のダメージ量を算出する(最低1は保証)
  const maxHp = (typeof TRAINER !== 'undefined' && typeof TRAINER.maxHp === 'number') ? TRAINER.maxHp : 40;
  const hpDamagePerTick = Math.max(1, Math.round(maxHp * cfg.hpDamagePercentPerTick));

  activeFoodPoison = {
    severityKey,
    causeName: causeName || null,
    ticksLeft: cfg.tickCount,
    totalTicks: cfg.tickCount,
    intervalMs: cfg.tickIntervalMs,
    hpDamagePerTick,
    screenShake: cfg.screenShake,
    rewardMult: cfg.rewardMult,
  };
  foodPoisonTickAccumMs = 0;
  window.foodPoisonRewardMult = cfg.rewardMult;

  if (typeof SFX !== 'undefined' && typeof SFX.poisonHit === 'function') SFX.poisonHit();
  // 2026/08/02 修正: 原因(食べた個体名)を名指しすることで、潜伏期間があっても
  // 「なぜ今このデバフが来たのか」をプレイヤーが追えるようにする
  const causeText = causeName ? `${causeName}を 食べたときの` : '';
  showToast(`……なんだか おなかの ようすが おかしい……！(${causeText}${cfg.label}の 食中毒かも)`);
  updateFoodPoisonBadge();
}

/** 2026/08/16 追加: 食中毒バッジ(#food-poison-badge)の表示内容を、現在のactiveFoodPoisonに合わせて更新する */
function updateFoodPoisonBadge(): void {
  const badgeEl = (typeof document !== 'undefined') ? document.getElementById('food-poison-badge') : null;
  if (!badgeEl) return;
  if (!activeFoodPoison) {
    badgeEl.style.display = 'none';
    return;
  }
  const isSpoiled = activeFoodPoison.severityKey === 'SPOILED';
  badgeEl.style.display = 'flex';
  badgeEl.classList.toggle('severity-spoiled', isSpoiled);
  const labelEl = document.getElementById('food-poison-label');
  const iconEl  = document.getElementById('food-poison-icon');
  if (iconEl) iconEl.textContent = '毒';
  if (labelEl) {
    const causeText = activeFoodPoison.causeName ? `${activeFoodPoison.causeName}で ` : '';
    labelEl.textContent = `${causeText}食中毒中… のこり${activeFoodPoison.ticksLeft}回`;
  }
}
window.updateFoodPoisonBadge = updateFoodPoisonBadge;

/** ステージを出て島に戻った時に呼ぶ。効果はそのステージ限定なので打ち切る */
function clearActiveFoodPoison(): void {
  activeFoodPoison = null;
  foodPoisonTickAccumMs = 0;
  window.foodPoisonRewardMult = 1;
  updateFoodPoisonBadge();
}
window.clearActiveFoodPoison = clearActiveFoodPoison;

/**
 * フィールド探索ループ(戦闘中は除く)からだけ呼ぶ。
 * これを戦闘中は呼ばないようにするだけで、「戦闘中に発動タイミングが重なったら
 * 持ち越す」という仕様(12_食中毒システム item6)を自然に満たせる。
 */
function tickFoodPoisonEffect(dtMs: number): void {
  if (!activeFoodPoison) return;
  foodPoisonTickAccumMs += dtMs;
  if (foodPoisonTickAccumMs < activeFoodPoison.intervalMs) return;
  foodPoisonTickAccumMs = 0;

  const dmg = activeFoodPoison.hpDamagePerTick;
  if (typeof TRAINER !== 'undefined') {
    TRAINER.hp = Math.max(1, TRAINER.hp - dmg); // フィールド上では戦闘外死亡を起こさないよう1で下げ止め
  }
  showToast(`おなかが いたい……食中毒で HPが ${dmg} へった`);

  if (activeFoodPoison.screenShake) {
    foodPoisonShakeUntil = performance.now() + 500;
  }

  activeFoodPoison.ticksLeft--;
  updateFoodPoisonBadge();
  if (activeFoodPoison.ticksLeft <= 0) {
    showToast('……ようやく おなかが おちついてきた');
    clearActiveFoodPoison();
  }
}
window.tickFoodPoisonEffect = tickFoodPoisonEffect;

/** main.jsのフィールド操作(dx/dz)に、食中毒中の「操作が乱れる」演出を軽くかける */
function applyFoodPoisonMovementJitter(dx: number, dz: number): { dx: number; dz: number } {
  if (performance.now() >= foodPoisonShakeUntil) return { dx, dz };
  const jitter = 0.6;
  return {
    dx: dx + (Math.random() - 0.5) * jitter,
    dz: dz + (Math.random() - 0.5) * jitter,
  };
}
window.applyFoodPoisonMovementJitter = applyFoodPoisonMovementJitter;

/** カメラ/画面ゆれ量(main.jsのカメラ更新箇所から参照する用) */
function getFoodPoisonShakeOffset(): { x: number; y: number } {
  if (performance.now() >= foodPoisonShakeUntil) return { x: 0, y: 0 };
  const t = 0.35;
  return { x: (Math.random() - 0.5) * t, y: (Math.random() - 0.5) * t };
}
window.getFoodPoisonShakeOffset = getFoodPoisonShakeOffset;

// 報酬減少の初期値(食中毒が発動していない間は1倍=減少なし)
window.foodPoisonRewardMult = 1;

/* ---------------------------------------------------------
   非常食(スイートポテトの救済措置): ボックス・胃袋の両方が空の時だけ
--------------------------------------------------------- */
// 2026/08/09 修正: 「現実のカレンダー日付が変わるまで再取得不可」だと、日付境界を
// またぐタイミング次第で「胃袋0・ボックス0・非常食も使用済み」から一切抜け出せない
// 詰み事故が起こり得た。実時間クールダウン(EMERGENCY_FOOD_COOLDOWN_MS = ゲーム内1日ぶん)に統一する。
function isEmergencyFoodAvailableToday(): boolean {
  const lastAt = Number(localStorage.getItem('emergencyFoodLastAt') || 0);
  const cooldown = (typeof EMERGENCY_FOOD_COOLDOWN_MS === 'number') ? EMERGENCY_FOOD_COOLDOWN_MS : HOUR_MS;
  return (Date.now() - lastAt) >= cooldown;
}

/**
 * ボックス内に「食べられる」仲間がいるかを判定する (2026/08/17 追加)。
 * スイートポテトやタケオなど食べられない仲間のみの場合は false を返す。
 */
function hasEdibleMonsterInBox(): boolean {
  if (typeof box === 'undefined' || !Array.isArray(box) || box.length === 0) return false;
  return box.some((f: Fighter) => {
    if (!f) return false;
    // 2026/09/28 修正: お絵かきの仲間(isDrawnAlly)だけがボックスにいる時に「食べられる子がいる」と
    // 誤判定され、非常食が出ない/「ボックスから食べよう」と案内されて詰む不具合を防ぐ。
    if (f.isSweetPotatoAlly || f.isTakeoAlly || f.isDrawnAlly) return false;
    const name = f.typeName || f.name || (f.typeRef && f.typeRef.name);
    return name !== 'スイートポテト' && name !== 'タケオ';
  });
}
window.hasEdibleMonsterInBox = hasEdibleMonsterInBox;

/**
 * 胃袋が0で出発できないときの初心者向け案内メッセージを組み立てる (2026/08/17 追加)。
 * プレイヤーの現在の所持状況(仲間/魚/釣り道具/コイン/非常食)に応じて最も適切な誘導を行う。
 */
function getStomachDepletedHelpMessage(): string {
  // 1. ボックスに食べられる仲間がいる場合
  if (hasEdibleMonsterInBox()) {
    return '胃袋が空っぽ…「もちもの」の「れいぞうこ(ボックス)」から仲間を食べて回復しよう！';
  }

  // 2. 食べられる魚を持っている場合
  // 2026/10/13 変更: 傷んだ魚(消費期限切れ)は「食べて回復しよう」と案内しない。傷んでいない魚の数で判断する
  const fishFood = (typeof getEdibleFishCount === 'function')
    ? getEdibleFishCount()
    : Number(typeof fishFoodCount !== 'undefined' ? fishFoodCount : 0);
  if (fishFood > 0) {
    return '胃袋が空っぽ…「もちもの」の魚を食べて回復しよう！';
  }

  // 3. 釣り竿とエサがある場合
  const rodTier = Number(typeof fishingRodTier !== 'undefined' ? fishingRodTier : 0);
  const bait = Number(typeof baitCount !== 'undefined' ? baitCount : 0);
  if (rodTier > 0 && bait > 0) {
    return '胃袋が空っぽ…島の海岸で魚を釣って食べよう！';
  }

  // 4. どうぐ屋でエサが買える場合 (コインあり)
  const currentCoins = Number(typeof coins !== 'undefined' ? coins : 0);
  // 2026/09/11 修正(バグ): 上と同じ理由で、実際の解放判定(isItemShopUnlocked)に統一する。
  const shopUnlocked = (typeof window !== 'undefined' && typeof window.isItemShopUnlocked === 'function') ? window.isItemShopUnlocked() : true;
  if (shopUnlocked && currentCoins >= 10) {
    return '胃袋が空っぽ…どうぐ屋で「えさ」を買って、魚を釣って食べよう！';
  }

  // 5. 非常食のクールダウン待ち時間
  const lastAt = Number(localStorage.getItem('emergencyFoodLastAt') || 0);
  const cooldown = (typeof EMERGENCY_FOOD_COOLDOWN_MS === 'number') ? EMERGENCY_FOOD_COOLDOWN_MS : HOUR_MS;
  const remainMs = Math.max(0, cooldown - (Date.now() - lastAt));
  const remainMin = Math.max(1, Math.ceil(remainMs / 60000));

  return `胃袋が空っぽ…スイートポテトの非常食まであと約${remainMin}分待つか、クイズでコインを集めよう！`;
}
window.getStomachDepletedHelpMessage = getStomachDepletedHelpMessage;

/**
 * 出発しようとしたが胃袋もボックスも空だった時に呼ぶ。
 * クールダウン(EMERGENCY_FOOD_COOLDOWN_MS)ごとに1回だけ、スイートポテトが非常食をくれて胃袋を回復する。
 * @returns {boolean} 非常食を渡した(=会話を表示した)ならtrue
 */
function tryGrantEmergencyFood(): boolean {
  if (hasEdibleMonsterInBox()) return false; // ボックスに食べられる子がいるなら対象外
  if (!isEmergencyFoodAvailableToday()) return false;

  localStorage.setItem('emergencyFoodLastAt', String(Date.now()));
  if (typeof stamina !== 'undefined') {
    stamina = Math.min(MAX_STAMINA, stamina + EMERGENCY_FOOD_RESTORE);
  }
  if (typeof updateStaminaUI === 'function') updateStaminaUI();
  if (typeof saveGame === 'function') saveGame(false);

  const lines = [
    { name: 'スイートポテト', text: 'あれ、おなかペコペコみたいだね……ボックスも からっぽかぁ。' },
    { name: 'スイートポテト', text: 'しょうがないなあ、今回は これ、非常食をあげる！' },
    { name: 'スイートポテト', text: '……でも しょっちゅうは あげられないから、次はちゃんと 食べ物を確保してね？' },
  ];
  if (typeof showDialogue === 'function') {
    showDialogue(lines, () => showToast('非常食で 胃袋がすこし回復した！'));
  } else {
    showToast('スイートポテトが 非常食をくれた！胃袋がすこし回復した');
  }
  return true;
}
window.tryGrantEmergencyFood = tryGrantEmergencyFood;
