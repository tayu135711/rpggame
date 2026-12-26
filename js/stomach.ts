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
   - 箱もからっぽ・胃袋もからっぽの時だけ、桜餅が非常食をくれる
     (2026/12/09変更: クールダウン制を廃止し、EMERGENCY_FOOD_PRICE=300コイン制にした。
      同日さらに借金制へ変更: 常に300コイン全額を引く。足りない分はツケ(所持金マイナス)に
      なり、借金に上限は付けない=救済が詰まらない形。借金は非常食だけに閉じ、店などの
      購入判定は「所持コインが価格以上あるときだけ可能」でそろえる)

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
  battleRoundsLeft?: number | null; // 逃げた戦闘の残りターン(次の戦闘へ持ち越し)
}

/* ---------------------------------------------------------
   「今日はもう表示しない」判定 (実際のカレンダー日付ベース)
--------------------------------------------------------- */
function getTodayKey(): string {
  // 2026/12/03 修正(小バグS9): 端末時刻ではなく Asia/Tokyo の日付キーに統一
  // (ログイン報酬・海賊・天気と同じ)。getGameDayKey が無ければ端末時刻にフォールバック。
  // 旧キーは toDateString() 形式だったため、移行初日だけ「今日はもう表示しない」が
  // リセットされる(害はない)。
  if (typeof getGameDayKey === 'function') return getGameDayKey();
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

/* ---------------------------------------------------------
   食べたときのパーティHP回復 (2026/10/15 追加)
   魚を食べると全員のHPがすこし回復(20%)、
   仲間を食べると全員のHPがおおきく回復(50%)。
   (消費期限切れで食中毒になる状態では回復しない)
--------------------------------------------------------- */
/** 生存している仲間(HP > 0 かつ HP < maxHp)がいるか */
function canPartyHealOnEat(): boolean {
  const fighters: Fighter[] = (typeof getAllFighters === 'function') ? getAllFighters() : [];
  return fighters.some(f => f.hp > 0 && f.hp < f.maxHp);
}

/** 食べたときのパーティ全員のHP回復。生存者(HP > 0)のHPを最大HPの指定割合ぶん回復 */
function healPartyOnEat(ratio: number): number {
  const fighters: Fighter[] = (typeof getAllFighters === 'function') ? getAllFighters() : [];
  let totalHealed = 0;
  fighters.forEach(f => {
    if (f.hp > 0 && f.hp < f.maxHp) {
      const amount = Math.max(1, Math.round(f.maxHp * ratio));
      const before = f.hp;
      f.hp = Math.min(f.maxHp, f.hp + amount);
      totalHealed += (f.hp - before);
    }
  });
  if (typeof updatePartyPanel === 'function') updatePartyPanel();
  return totalHealed;
}

/**
 * 2026/11/04 追加: 食べた仲間の鮮度(新鮮・食べ頃など)による「食べたときの強さ」の倍率。
 * 永続強化の量と全員HP回復の割合に掛ける。対象外・鮮度システムが無い環境は1(従来どおり)。
 */
function getEatMultOfFighter(fighter: Fighter): number {
  const q = (typeof getFreshnessQuality === 'function') ? getFreshnessQuality(fighter) : null;
  return q ? q.eatMult : 1;
}

/** 仲間を1体食べたときの胃袋の回復量。食べ頃(追熟のピーク)なら +1 おまけ(胃袋は整数なので、強さの差はここで出す) */
function getEatStomachRestore(fighter: Fighter): number {
  const q = (typeof getFreshnessQuality === 'function') ? getFreshnessQuality(fighter) : null;
  return STOMACH_EAT_RESTORE + (q && q.phase === 'peak' ? 1 : 0);
}

/** ボックスの「🍽」ボタンから呼ばれるエントリーポイント */
function requestEatFromBox(index: number): void {
  const fighter: Fighter = box[index]!;
  if (!fighter) return;

  // 桜餅/タケオは食料ではなく、物語上の仲間キャラクター。
  // ボックスに入っていても「食べる」操作そのものを出さない/直接呼ばれても拒否する。
  // (2026/09/10 修正: タケオの除外が漏れており、パーティ満員時にボックスへ避難した
  //  タケオが「たべる」ボタンから実際に食べられてしまうバグがあった)
  // 2026/12/08 変更: お絵かき味方・AIデザイン味方はボックスにいれば食べられる
  // (確認ダイアログに名前が出るので誤食は防げる)。
  if (fighter.isSweetPotatoAlly || fighter.typeRef?.name === '桜餅'
      || fighter.isTakeoAlly || fighter.typeRef?.name === 'タケオ') {
    showToast('桜餅や タケオは 食べられない なかまだよ');
    return;
  }

  // 2026/10/15 更新: 胃袋がMAX(3)でも、仲間のHPが減っているか、永続強化がまだ伸びるなら食べられる。
  // HP満タンかつ永続強化も上限(または対象外)のときだけ、無駄な食事を防ぐため弾く。
  if (typeof stamina !== 'undefined' && stamina >= MAX_STAMINA) {
    const stat = (typeof getEatStatOfFighter === 'function') ? getEatStatOfFighter(fighter) : null;
    const canBonus = stat ? (calcEatBonusGain(stat, fighter) > 0) : false;
    if (!canPartyHealOnEat() && !canBonus) {
      showToast('もう おなかいっぱいで HPもまんたんだよ');
      return;
    }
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
function requestEatFish(kind?: FreshnessStatus, speciesName?: string): void {
  if (typeof tickFish === 'function') tickFish();
  const count = Math.max(0, Number(typeof fishFoodCount !== 'undefined' ? fishFoodCount : 0));
  if (count <= 0) {
    showToast('食べられる魚が ないよ。島の釣り場で つってみよう！');
    return;
  }
  // 2026/12/09 変更: 魚は胃袋(出発回数)を回復しなくなった。食べる意味はHP回復と栄養補給だけなので、
  // HPが全員まんたんで栄養もバランスが取れているときだけ「おなかいっぱい」で止める。
  if (!canPartyHealOnEat() && typeof nutrientBuffer !== 'undefined' && isNutritionBufferBalanced(nutrientBuffer)) {
    showToast('もう おなかいっぱいで HPもまんたんだよ');
    return;
  }

  // どの鮮度の魚を食べるか決める(省略時は新しい順)
  const sum = speciesName && typeof getFishFreshnessSummaryForSpecies === 'function'
    ? getFishFreshnessSummaryForSpecies(speciesName)
    : (typeof getFishFreshnessSummary === 'function' ? getFishFreshnessSummary() : { fresh: count, expired: 0, spoiled: 0 });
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
    eatFishOfStatus(target, speciesName);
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
      initialFocus: 'no',
      keyboardFollowsFocus: true, // 2026/12/10 誤タップ点検: 取り返しのつかない確認は「やめる」側を初期選択にし、決定キーもフォーカス側を実行する
      onYes: () => eatFishOfStatus(target, speciesName),
    });
  } else {
    eatFishOfStatus(target, speciesName);
  }
}
window.requestEatFish = requestEatFish;
window.requestEatFishSpecies = (speciesName: string) => requestEatFish(undefined, speciesName);

// 魚を食べた時の「むしゃむしゃ……」演出用タイマー(連打しても前の演出を打ち切って重ならないようにする)
/** 縦持ち・タブ非表示中は食事演出の待ちを消費しない(演出長・回復量は不変) */
function scheduleStomachHeldTimeout(fn: () => void, waitMs: number): { cancel: () => void } {
  const schedule = (window as any).scheduleHeldTimeout;
  if (typeof schedule === 'function') return schedule(fn, waitMs);
  const id = setTimeout(fn, waitMs);
  return { cancel: () => clearTimeout(id) };
}
let eatFishToastTimers: Array<{ cancel: () => void }> = [];

/** 指定した鮮度の魚を1匹食べる本体(確認を通ったあとに呼ぶ) */
function eatFishOfStatus(status: FreshnessStatus, speciesName?: string): void {
  if (typeof consumeOneFish !== 'function') return;
  // 確認ダイアログを開いている間に時間がたって、鮮度が変わっていることもある。
  // 取り出す直前にもう一度、指定の鮮度の魚が残っているかを確かめる
  const consumed = consumeOneFish('eat', status, speciesName);
  if (!consumed) {
    showToast('食べられる魚が ないよ。島の釣り場で つってみよう！');
    return;
  }
  // 2026/11/04 追加: 魚も鮮度で食べたときの強さが変わる(魚は消費期限型。もうすぐ期限=85%)
  // 2026/12/09 変更: 魚は胃袋(出発回数)を回復しない仕様にした(入手が早く、胃袋の門番が
  // 実質なくなっていたため)。魚の役割はHP回復・栄養補給・プレゼント・料理の材料に絞る。
  const fishEatMult = (typeof getFreshnessEatMultByStatus === 'function') ? getFreshnessEatMultByStatus(status, 'use') : 1;
  const fishName = consumed.name;

  // 食中毒の抽選は「食べた瞬間」に内部で確定させる(結果は見せない)。新鮮な魚は必ず安全
  if (typeof rollFoodPoisonByStatus === 'function') rollFoodPoisonByStatus(status, fishName);

  // 2026/10/14 追加、2026/10/16 更新: 傷んでいない魚は魚種に応じた栄養として胃袋の中身に入る
  let fishNutrientNote = '';
  let fishNutrientName = '';
  if (status !== FRESHNESS_STATUS.SPOILED) {
    const fishNutrient = getNutrientOfFish(fishName);
    addNutrient(fishNutrient);
    fishNutrientName = NUTRIENT_NAMES[fishNutrient];
    fishNutrientNote = getNutrientToastNote(fishNutrient);
  }

  // 2026/10/15 追加: 傷んでいない魚は、パーティ全員のHPがすこし回復(最大HPの20%)
  let fishHealNote = '';
  if (status !== FRESHNESS_STATUS.SPOILED) {
    // 2026/12/25 修正(周AQ): 全員まんたん等で実際には回復していないときは回復文言を出さない
    if (healPartyOnEat(0.2 * fishEatMult) > 0) { // 2026/11/04 変更: 鮮度で回復の割合が変わる(新鮮=20% / もうすぐ期限=17%)
      fishHealNote = '<br><span style="font-size:var(--fs-xs); color:var(--green);">みかた全員のHPが すこし回復した！</span>';
    }
  }

  if (typeof updateFishUI === 'function') updateFishUI();
  // 2026/12/05 変更(実機指摘): 結果トーストは食事演出が閉じてから出す。
  // 以前は演出と同時に出て、下部中央の食事カードに重なり互いに読めなかった。
  eatFishToastTimers.forEach(t => t.cancel());
  eatFishToastTimers = [];
  const showEatFishResultToasts = () => {
    if (status === FRESHNESS_STATUS.FRESH) {
      // 2026/11/18 改善: トーストを1行に凝縮し、何が起きたかを一目で分かるように簡略化
      // 2026/12/09 変更: 魚は胃袋を回復しないので、HP回復と栄養だけを出す
      const nutrientPart = fishNutrientName ? ` / ${fishNutrientName}（連携攻撃）` : '';
      showToast(`🍽️ ${fishName}を食べた！${fishHealNote ? ' HP回復' : ''}${nutrientPart}`, { duration: 2800 });
    } else if (status === FRESHNESS_STATUS.EXPIRED) {
      // もうすぐ期限(消費期限型の警告段階)。まだ安全なので、「早めに食べて正解」と伝える
      const nutrientPart = fishNutrientName ? ` / ${fishNutrientName}（連携攻撃）` : '';
      showToast(`🍽️ ${fishName}を食べた！${fishHealNote ? ' HP回復' : ''}${nutrientPart}（早めに食べて正解）`, { duration: 2800 });
    } else {
      // 消費期限切れ: 仲間を食べた時と同じ「前兆だけ見せて、結果は見せない」演出
      showToast(`<span style="color:var(--red);">……なんだか ちょっと へんな においが した きがする……</span>`);
      eatFishToastTimers.push(scheduleStomachHeldTimeout(() => {
        showToast(`${fishName}を むしゃむしゃ……食べた！`);
      }, 1000));
    }
  };
  playFighterEatAnimation(fishName, fishNutrientName, {
    onFinish: showEatFishResultToasts,
    // 魚は消費期限型。EXPIREDは「もうすぐ期限」の警告段階でまだ安全なので通常モーション
    expiry: status === FRESHNESS_STATUS.SPOILED ? 'spoiled' : undefined,
  });
  if (typeof updateInventoryUI === 'function') updateInventoryUI();
  if (typeof saveGame === 'function') saveGame(false);
}

/**
 * 2026/12/04 追加(段階1・案1): 村のチュートリアル実習専用の「魚を食べる」。
 * 通常の requestEatFish は、開始直後(スタミナ・HPが満タン)だと満腹ガードで
 * 食べられないため、ガードを経由せず eatFishOfStatus を直接呼ぶ。
 * 対象は新鮮固定のアジ(consumeOneFish が最優先で取り出す)で、鮮度は FRESH 固定なので
 * 食中毒の抽選(rollFoodPoisonByStatus は SPOILED のみ)にも入らない。
 */
function eatFishForTutorial(speciesName: string): boolean {
  if (typeof hasPinnedFreshFish === 'function' && !hasPinnedFreshFish(speciesName)) return false;
  eatFishOfStatus(FRESHNESS_STATUS.FRESH, speciesName);
  return typeof hasPinnedFreshFish !== 'function' || !hasPinnedFreshFish(speciesName);
}
window.eatFishForTutorial = eatFishForTutorial;

/**
 * 2026/12/04 追加(段階1・案4): 初めて弱点を突いた瞬間に、弱点説明の残りを一度だけ出す。
 * battle-coop.ts の弱点ヒット確定箇所から呼ばれる。表示はトースト(モーダルではない)なので、
 * 戦闘のターン進行は止めない。
 * 出す条件: 2行版の弱点説明を見た人(seenWeaknessExplainerV2)だけ。旧5行版を見た既存セーブ
 * (seenWeaknessExplainer のみ)には出さないので、説明が二重になることはない。
 */
function maybeShowWeaknessHitTip(): void {
  const flags = typeof window.storyFlags !== 'undefined' ? window.storyFlags : null;
  if (!flags || !flags.seenWeaknessExplainerV2 || flags.seenWeaknessHitTip) return;
  flags.seenWeaknessHitTip = true;
  if (typeof window.saveGame === 'function') window.saveGame(false);
  const tip = (typeof STORY !== 'undefined' && STORY.weaknessHitTip) ? STORY.weaknessHitTip : '';
  if (tip && typeof showToast === 'function') showToast(tip, { duration: 6500 });
}
window.maybeShowWeaknessHitTip = maybeShowWeaknessHitTip;

function openEatConfirm(index: number, status: FreshnessStatus, forceConfirm: boolean): void {
  const fighter: Fighter = box[index]!;
  if (!fighter) return;
  eatConfirmOpen  = true;
  eatConfirmIndex = index;

  eatConfirmTitleEl.textContent = `${fighter.name} を 食べますか？`;
  if (eatConfirmStatsEl) {
    // 2026/12/09 変更(実機指摘): 情報が多すぎるため、表示は「胃袋の増え分」と
    // 「伸びるステータス」だけに絞る。食べる効果自体 (回復量・鮮度・ボーナス) は変えない。
    const before = typeof stamina === 'number' ? stamina : 0;
    const after = Math.min(MAX_STAMINA, before + getEatStomachRestore(fighter));
    const stomachGain = after - before;
    const stomachPreview = stomachGain > 0
      ? `<span>胃袋 +${stomachGain}</span>`
      : '<span>胃袋は満タン（増えないよ）</span>';
    const predictedNutrient = status === FRESHNESS_STATUS.SPOILED ? null : getNutrientOfFighter(fighter);
    const eatBonus = predictedNutrient ? getEatStatOfFighter(fighter) : null;
    // 2026/12/25 修正(周AQ): 上限到達時は実際には伸びないので、確認でもそう出す
    const bonusPreview = eatBonus && (typeof calcEatBonusGain !== 'function' || calcEatBonusGain(eatBonus, fighter) > 0)
      ? `<span style="color:var(--green);">伸びるステータス：あなたの ${EAT_STAT_NAMES[eatBonus]}</span>`
      : eatBonus
        ? `<span>伸びるステータス：なし（あなたの ${EAT_STAT_NAMES[eatBonus]}は さいだい）</span>`
        : '<span>伸びるステータス：なし</span>';
    eatConfirmStatsEl.innerHTML = `${stomachPreview}${bonusPreview}`;
  }
  // 2026/10/13 変更: 期限の種類(消費期限型/賞味期限型)と残り時間を、確認の文面に出す
  const deadlineType: DeadlineType = (typeof getDeadlineType === 'function') ? getDeadlineType(fighter) : 'use';
  if (status === FRESHNESS_STATUS.SPOILED) {
    eatConfirmDescEl.textContent = deadlineType === 'use'
      ? 'あれ、なんだか においが……消費期限が 切れているよ。ほんとうに 食べて だいじょうぶ？'
      : 'あれ、なんだか においが……傷んでいるみたい。ほんとうに 食べて だいじょうぶ？';
  } else if (status === FRESHNESS_STATUS.EXPIRED) {
    // 賞味期限切れは「おいしさの期限切れ」。味は落ちているが、食べても安全。
    // 消費期限型の「もうすぐ期限」は、まだ安全だけど早めに食べたほうがいい、という警告
    // (2026/12/09: 期限の残り時間の細部は出さず、安全に関わる一言だけ残す)
    eatConfirmDescEl.textContent = deadlineType === 'best'
      ? '賞味期限が 切れているよ。味は 落ちているけど 食べても だいじょうぶ。一度食べると もとにはもどせません'
      : '期限が 近いよ。まだ安全だから、早めに食べるのは 正解！一度食べると もとにはもどせません';
  } else {
    eatConfirmDescEl.textContent = '一度食べると、もとにはもどせません';
  }

  // 消費期限切れの時だけ「今日はもう表示しない」を隠す(=毎回必ず聞く安全弁)
  if (eatConfirmSkipRow) eatConfirmSkipRow.style.display = forceConfirm ? 'none' : 'flex';
  if (eatConfirmSkipBox) eatConfirmSkipBox.checked = false;

  eatConfirmPanelEl.style.display = 'block';
  // 2026/12/10 誤タップ点検: 仲間を食べるのは取り返しがつかないため、初期選択は「やめる」側にする
  (btnEatNo as HTMLButtonElement | null)?.focus();
}

function closeEatConfirm(): void {
  eatConfirmOpen  = false;
  eatConfirmIndex = -1;
  eatConfirmPanelEl.style.display = 'none';
}

/**
 * 仲間を食べるときの短い食卓演出(2026/10/26 追加)。
 * 手を合わせて感謝し、ゆっくり味わう所作を島の主人公モデルで見せる。
 */
let fighterEatAnimationTimers: Array<{ cancel: () => void }> = [];
let fighterEatReturnDisplays: Array<{ element: HTMLElement; display: string }> = [];
/* 2026/12/05 追加(実機指摘): 食事演出が終わったあとに呼ぶ処理(結果トースト等)。
   演出の途中で次の食事が始まった場合は、消えてしまわないよう開始時に即時で呼ぶ。 */
let fighterEatOnFinish: (() => void) | null = null;
function flushFighterEatOnFinish(): void {
  const fn = fighterEatOnFinish;
  fighterEatOnFinish = null;
  if (fn) fn();
}

/**
 * 仲間を食べるときの短い食卓演出(2026/10/26 追加)。
 * 手を合わせて感謝し、ゆっくり味わう所作を島の主人公モデルで見せる。
 * 2026/12/03 追加(釣り大会): options.together が true のとき(出発時のおべんとう)は、
 * パーティの仲間といっしょに食べる演出になる。仲間の名前を並べて「みんなで 食べよう！」と出す。
 * 2026/12/05 変更(実機指摘): options.onFinish で、演出が閉じたあとに結果トースト等を
 * 出せるようにした。以前は結果トーストが演出中に出て、カード(下部中央)に重なって
 * 互いに読めなくなっていた。タイムラインも見直し、最後の言葉と「受け継ぐ力」が
 * 出てから全体がフェードアウトするようにした(カードだけ先に消える残骸表示の解消)。
 */
function playFighterEatAnimation(fighterName: string, nutrientName: string = '', options?: { together?: boolean; companions?: string[]; onFinish?: () => void; expiry?: 'stale' | 'spoiled' }): void {
  fighterEatAnimationTimers.forEach(t => t.cancel());
  fighterEatAnimationTimers = [];
  flushFighterEatOnFinish();
  fighterEatOnFinish = options?.onFinish || null;
  fighterEatReturnDisplays.forEach(({ element, display }) => { element.style.display = display; });
  fighterEatReturnDisplays = [];
  const together = !!options?.together;
  // 2026/12/16 追加(期限モーション): stale=賞味期限切れ(少し元気が落ちる) /
  // spoiled=消費期限切れ・傷んでいる(おそるおそる+不安)。みんなで食べる演出では使わない。
  // 食中毒に当たったかどうかは抽選結果を見せない仕様のため、spoiled は結果によらず毎回同じ反応。
  const expiry = together ? undefined : options?.expiry;
  const companions = (options?.companions || []).filter(n => typeof n === 'string' && n.length > 0).slice(0, 4);

  const canShowPlayer = typeof window.playIslandPlayerEatingAnimation === 'function'
    && window.playIslandPlayerEatingAnimation(expiry || 'fresh');
  // 魚や料理を食べる時、主人公の食事演出を邪魔しないよう開いているメニュー・モーダルを一時退避
  const hideCandidateIds = [
    'inventory-modal', 'party-modal', 'cooking-modal', 'fishing-ring-modal',
    'fish-catch-modal', 'dex-modal', 'island-menu-dropdown-panel', 'eat-confirm-panel',
    'fish-list-modal', 'island-menu-now'
  ];
  hideCandidateIds.forEach(id => {
    const element = document.getElementById(id);
    if (!element || getComputedStyle(element).display === 'none') return;
    fighterEatReturnDisplays.push({ element, display: element.style.display });
    element.style.display = 'none';
  });
  const menuToggle = document.getElementById('btn-island-menu-toggle');
  if (menuToggle && menuToggle.classList.contains('open')) {
    menuToggle.classList.remove('open');
  }

  const overlay = document.getElementById('meal-eat-animation');
  const caption = document.getElementById('meal-eat-caption');
  const food = document.getElementById('meal-eat-food');
  const nutrient = document.getElementById('meal-eat-nutrient');
  const companionsEl = document.getElementById('meal-eat-companions');
  if (food) food.textContent = fighterName;
  if (nutrient) {
    nutrient.textContent = '';
    nutrient.className = '';
  }
  // いっしょに食べる仲間(名前を並べる。仲間がいなければ出さない)
  if (companionsEl) {
    if (together && companions.length > 0) {
      companionsEl.textContent = `いっしょに食べる: ${companions.join('・')}`;
      companionsEl.style.display = 'block';
    } else {
      companionsEl.textContent = '';
      companionsEl.style.display = 'none';
    }
  }
  if (overlay && caption) {
    // 演出の途中で次の食事が始まると show が付いたままになり、フェードイン・
    // カード上昇・光輪のCSS一回限り演出が頭から再生されず終端姿勢のまま
    // 文面だけ切り替わっていた。一度外してリフローを挟み再始動させる
    // (演出長3200ms・文面の切替時刻は不変)
    overlay.className = '';
    void overlay.offsetWidth;
    overlay.className = expiry ? `show expiry-${expiry}` : 'show';
    caption.textContent = expiry === 'spoiled'
      ? '……なんだか へんな においが する……'
      : '食べ物を手に取る……';
    // 2026/12/03 追加: みんなで食べるときは、こちらの一言にする(食事中の決まり文句は使わない)
    if (together) caption.textContent = 'みんなで 食べよう！';
    fighterEatAnimationTimers.push(scheduleStomachHeldTimeout(() => {
      caption.textContent = together ? 'みんなで食べると、もっと おいしいね。'
        : expiry === 'spoiled' ? 'おそるおそる、ひと口……'
        : expiry === 'stale' ? '……味は落ちてるけど、まだ大丈夫。'
        : 'ひと口ずつ、たいせつに味わう……';
      overlay.classList.remove('hands-together');
      overlay.classList.add('bite');
      if (typeof SFX !== 'undefined' && typeof SFX.eat === 'function') SFX.eat();
    }, 1000));
    fighterEatAnimationTimers.push(scheduleStomachHeldTimeout(() => {
      caption.textContent = expiry === 'spoiled'
        ? '……だいじょうぶ、かな。'
        : '命をつないでくれて、ありがとう。';
      overlay.classList.remove('bite');
      if (nutrient && nutrientName) {
        nutrient.textContent = `受け継ぐ力：${nutrientName}`;
        nutrient.className = 'has-nutrient';
      }
    }, 1900));
    // カードは不透明のまま読み終える時間を確保し、最後は全体をまとめて消す
    fighterEatAnimationTimers.push(scheduleStomachHeldTimeout(() => {
      overlay.classList.add('finish');
    }, 2750));
    fighterEatAnimationTimers.push(scheduleStomachHeldTimeout(() => {
      overlay.className = '';
      fighterEatReturnDisplays.forEach(({ element, display }) => { element.style.display = display; });
      fighterEatReturnDisplays = [];
      flushFighterEatOnFinish();
    }, 3200));
  } else {
    fighterEatAnimationTimers.push(scheduleStomachHeldTimeout(() => {
      fighterEatReturnDisplays.forEach(({ element, display }) => { element.style.display = display; });
      fighterEatReturnDisplays = [];
      flushFighterEatOnFinish();
    }, 3200));
  }
}
window.playFighterEatAnimation = playFighterEatAnimation;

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
window.addEventListener('keydown', (event: KeyboardEvent) => {
  if (!eatConfirmOpen) return;
  const key = event.key.toLowerCase();
  // 2026/12/10 誤タップ点検: 決定キーはフォーカス中のボタンを実行する(初期は「やめる」)。
  // 矢印キーで「食べる」へ移せる。決定キーの連打で仲間を食べてしまう事故を防ぐ。
  // 2026/12/24修正(周D): パネル背景クリック等でフォーカスが外れると決定キーが
  // 「食べる」になっていた。初期選択どおり安全側(やめる)へ倒し、Tabも中で循環させる。
  if (key === 'tab') {
    event.preventDefault();
    event.stopPropagation();
    // 「今日はもう表示しない」チェックも循環に入れる(キーボードで届かなくしない)
    const stops = [eatConfirmSkipBox, btnEatNo, btnEatYes]
      .filter((el): el is HTMLElement => !!el
        && (el !== eatConfirmSkipBox || (eatConfirmSkipRow?.style.display !== 'none')));
    const idx = stops.indexOf(document.activeElement as HTMLElement);
    const next = event.shiftKey
      ? stops[idx <= 0 ? stops.length - 1 : idx - 1]
      : stops[idx < 0 || idx === stops.length - 1 ? 0 : idx + 1];
    next?.focus();
    return;
  }
  if (key === 'arrowleft' || key === 'arrowright' || key === 'arrowup' || key === 'arrowdown') {
    event.preventDefault();
    event.stopPropagation();
    const focusedNo = document.activeElement === btnEatNo;
    ((focusedNo ? btnEatYes : btnEatNo) as HTMLButtonElement | null)?.focus();
    return;
  }
  // チェックボックスに焦点があるときのSpaceはチェックの付け外しに使う
  if (key === ' ' && document.activeElement === eatConfirmSkipBox) return;
  if (key === 'enter' || key === 'z' || key === ' ') {
    event.preventDefault();
    event.stopPropagation();
    ((document.activeElement === btnEatYes ? btnEatYes : btnEatNo) as HTMLButtonElement | null)?.click();
  } else if (key === 'escape' || key === 'x') {
    event.preventDefault();
    event.stopPropagation();
    (btnEatNo as HTMLButtonElement | null)?.click();
  }
}, true);

/* ---------------------------------------------------------
   実際に食べる処理
--------------------------------------------------------- */
function performEat(index: number): void {
  const fighter: Fighter = box[index]!;
  if (!fighter) return;
  // 2026/09/10 修正: requestEatFromBox側のガードと同じ理由(タケオの除外漏れ)。
  // performEatは直接呼ばれる経路(isEatConfirmSkippedToday時など)もあるため、
  // ここでも二重チェックしておく。
  if (fighter.isSweetPotatoAlly || fighter.typeRef?.name === '桜餅'
      || fighter.isTakeoAlly || fighter.typeRef?.name === 'タケオ') {
    showToast('桜餅や タケオは 食べられない なかまだよ');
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

  // 2026/11/04 追加: 鮮度の良い側。食べる直前の段階(新鮮・食べ頃・まだ固い…)で、胃袋の回復量と一言を決める
  const eatQuality = (typeof getFreshnessQuality === 'function') ? getFreshnessQuality(fighter) : null;
  const eatStomachRestore = getEatStomachRestore(fighter);
  let ripenessNote = '';
  if (eatQuality && !isSuspicious) {
    if (eatQuality.phase === 'peak') ripenessNote = '<br><span style="font-size:var(--fs-xs); color:var(--gold);">食べ頃だった！ ふだんより 力が みなぎる！</span>';
    else if (eatQuality.phase === 'unripe') ripenessNote = '<br><span style="font-size:var(--fs-xs); color:#a09a5a;">まだ固かった…あと少し待てば 食べ頃だったかも</span>';
    else if (eatQuality.phase === 'overripe') ripenessNote = '<br><span style="font-size:var(--fs-xs); color:#c9741a;">熟しすぎていた…食べ頃は 少し前だったみたい</span>';
  }

  // 2026/10/14 追加: 消費期限切れ(危険)でなければ、食べた仲間の栄養が胃袋の中身に入る
  let nutrientNote = '';
  let gainedNutrient: Nutrient | null = null;
  if (!isSuspicious) {
    const gained = getNutrientOfFighter(fighter);
    gainedNutrient = gained;
    addNutrient(gained);
    nutrientNote = getNutrientToastNote(gained);
    // 2026/10/15 追加: 食べた仲間の食材カテゴリに応じて、主人公が永続的に強くなる
    nutrientNote += getEatenBonusToastNote(grantEatenStatBonus(fighter));
  }

  // 2026/10/15 追加: 傷んでいない仲間を食べると、パーティ全員のHPがおおきく回復(最大HPの50%)
  let eatHealNote = '';
  if (!isSuspicious) {
    // 2026/12/25 修正(周AQ): 全員まんたん等で実際には回復していないときは回復文言を出さない
    if (healPartyOnEat(0.5 * getEatMultOfFighter(fighter)) > 0) { // 2026/11/04 変更: 鮮度で強さが変わる(新鮮=50% / 食べ頃=75% / 賞味期限切れ=25%)
      eatHealNote = '<br><span style="font-size:var(--fs-xs); color:var(--green);">みかた全員のHPが おおきく回復した！</span>';
    }
  }

  // 図鑑の栄養メモ用: この種族を食べたことを記録する(初めてのときだけセーブもする)
  // 2026/12/14 変更(要望): 豆知識などの設定は図鑑で見たときに見れる情報でよく、
  // 食べたときの設定表示は不要になった。食べて開いた設定断片(4つ目)の知らせは
  // 出さず、図鑑で見れる形にする。知らせ待ちに古い知らせが残らないよう、
  // 差分検出と消費だけは従来通り行う(表示はしない)。
  const eatenSpeciesName = fighter.typeRef ? fighter.typeRef.name : fighter.name;
  const loreBeforeEat = (typeof (window as any).snapshotLoreUnlocks === 'function')
    ? (window as any).snapshotLoreUnlocks(eatenSpeciesName) : null;
  if (typeof window.markMonsterEaten === 'function') {
    if (window.markMonsterEaten(eatenSpeciesName) && typeof window.saveGame === 'function') {
      window.saveGame(false);
    }
  }
  if (typeof (window as any).queueNewLoreUnlocks === 'function') {
    (window as any).queueNewLoreUnlocks(eatenSpeciesName, loreBeforeEat);
    (window as any).consumeLoreUnlocks(eatenSpeciesName);
  }

  // ボックスから消滅させる
  // 2026/12/06 追加(宝箱見直し Phase 3): 専用装備を付けていたら所持に戻す (アイテムは消えない)
  if (typeof detachSignatureEquip === 'function') detachSignatureEquip(fighter);
  box.splice(index, 1);

  // 胃袋(スタミナ)を回復
  // 2026/12/25 修正(周AQ): 結果トーストは上限で頭打ちした実増分で出す。
  // 以前は満タンでも「胃袋+1」と出て、確認画面の予告(増えないよ)と食い違っていた。
  const stomachBefore = (typeof stamina === 'number') ? stamina : 0;
  if (typeof stamina !== 'undefined') {
    stamina = Math.min(MAX_STAMINA, stamina + eatStomachRestore);
  }
  const eatStomachGain = ((typeof stamina === 'number') ? stamina : stomachBefore) - stomachBefore;
  const stomachGainText = eatStomachGain > 0 ? `胃袋+${eatStomachGain}` : '胃袋は満タン';
  if (typeof updateStaminaUI === 'function') updateStaminaUI();

  // 2026/12/05 変更(実機指摘): 結果トーストは食事演出が閉じてから出す。
  // 以前は演出開始から1200ms(演出の途中)に出て、下部中央の食事カードに重なっていた。
  const eatWithTimers = performEat as typeof performEat & {
    _toastTimer?: { cancel: () => void };
  };
  const showEatResultToasts = () => {
    if (isSuspicious) {
      showToast(`<span style="color:var(--red);">……なんだか ちょっと へんな においが した きがする……</span>`);
      eatWithTimers._toastTimer?.cancel();
      eatWithTimers._toastTimer = scheduleStomachHeldTimeout(() => {
        showToast(eatStomachGain > 0
          ? `${escapeHtml(fighterName)}を むしゃむしゃ……食べた！胃袋がすこし回復した`
          : `${escapeHtml(fighterName)}を むしゃむしゃ……食べた！胃袋は満タン`);
      }, 900);
    } else if (isStale) {
      // 賞味期限型: 味が落ちただけで安全 / 消費期限型の「もうすぐ期限」: 早めに食べて正解
      const staleMsg = (freshnessDeadlineType === 'best')
        ? `🍽️ ${escapeHtml(fighterName)}を食べた！ ${stomachGainText}（賞味期限切れ・安全）`
        : `🍽️ ${escapeHtml(fighterName)}を食べた！ ${stomachGainText}（早めに食べて正解）`;
      const nutrientPart = gainedNutrient ? ` / ${NUTRIENT_NAMES[gainedNutrient]}（連携攻撃）` : '';
      showToast(`${staleMsg}${nutrientPart}${eatHealNote ? ' / HP回復' : ''}`, { duration: 2800 });
    } else {
      // 2026/11/18 改善: 仲間を食べた時のトーストも1行に凝縮し、直感的に
      const nutrientPart = gainedNutrient ? ` / ${NUTRIENT_NAMES[gainedNutrient]}（連携攻撃）` : '';
      showToast(`🍽️ ${escapeHtml(fighterName)}を食べた！ ${stomachGainText}${eatHealNote ? ' / HP回復' : ''}${nutrientPart}`, { duration: 2800 });
    }
  };
  playFighterEatAnimation(fighterName, gainedNutrient ? NUTRIENT_NAMES[gainedNutrient] : '', {
    onFinish: showEatResultToasts,
    // 賞味期限型のEXPIREDだけ「賞味期限切れ」。消費期限型のEXPIREDは「もうすぐ期限」で通常モーション
    expiry: isSuspicious ? 'spoiled'
      : (isStale && freshnessDeadlineType === 'best') ? 'stale' : undefined,
  });

  const rosterEl = document.getElementById('party-roster');
  if (rosterEl?.classList.contains('split-roster') && typeof renderPartyRoster === 'function') {
    renderPartyRoster({ locked: explorationPartyLocked });
  } else if (typeof (window as any).refreshBoxRosterAfterRemoval === 'function') {
    // 2026/12/25 修正(周AQ): 食べたあと冷蔵庫のページ・選択が先頭へ飛ばないようにする
    (window as any).refreshBoxRosterAfterRemoval(index);
  } else if (typeof renderBoxRoster === 'function') {
    renderBoxRoster();
  }
  if (typeof saveGame === 'function') saveGame(false);
}

/* ---------------------------------------------------------
   栄養 (2026/10/14 追加。プロトタイプ)
   仲間や魚を食べると、その食べ物の主な栄養が「胃袋の中身」(nutrientBuffer、最大3つ)に入る。
   総攻撃のとき、いちばん最近食べた栄養のうち効果が実装済みのものが
   あれば、総攻撃が約7秒の「連携攻撃」(battle-coop.ts)になり、その栄養を1つ使い切る。
   ・食べたもの(仲間/魚)が消費期限切れ(危険)のときは、食中毒だけで栄養は入らない
   ・栄養の割り当ては食材のジャンル(freshness.tsのFOOD_CATEGORY_TABLE)から決める。
     魚は魚種ごとの栄養表で、肉・魚介 → たんぱく質 / 果物 → ビタミン / それ以外(菓子・パン・栗など) → 炭水化物
     割り当ては下の getNutrientOfMonsterName で個別に定義する(ステージ8まで+ステージ9〜17・イベント分)。5種類すべてが
     炎・水・自然・闇・光の連携攻撃に対応する。
--------------------------------------------------------- */
type Nutrient = 'protein' | 'carb' | 'fat' | 'vitamin' | 'mineral';
const NUTRIENT_IDS: Nutrient[] = ['protein', 'carb', 'fat', 'vitamin', 'mineral'];
const NUTRIENT_NAMES: Record<Nutrient, string> = {
  protein: 'たんぱく質', carb: '炭水化物', fat: '脂質', vitamin: 'ビタミン', mineral: 'ミネラル',
};
/** 総攻撃の連携攻撃が実装済みの栄養と、その属性。炭水化物は通常の総攻撃用として保持する */
const NUTRIENT_ALLOUT_ELEMENT: Partial<Record<Nutrient, ElementKey>> = {
  protein: 'fire', mineral: 'water', vitamin: 'nature', fat: 'dark', carb: 'light',
};
const NUTRIENT_ROLE_TEXT: Record<Nutrient, string> = {
  protein: '炎の連携攻撃',
  mineral: '水の連携攻撃',
  vitamin: '自然の連携攻撃',
  fat: '闇の連携攻撃',
  carb: '光の連携攻撃',
};
/** 弱点の栄養を使ったときの追加ダメージ(総ダメージに対する割合)。battle-coop.ts と表示文で共通に使う */
const NUTRIENT_WEAKNESS_BONUS_RATE = 0.25;
/** 弱点ヒットの効果を、プレイヤー向けに短く言った文 */
const WEAKNESS_EFFECT_TEXT = `ダメージ+${Math.round(NUTRIENT_WEAKNESS_BONUS_RATE * 100)}%＆ザコは足止め/ボスは攻撃力ダウン`;
/** 釣った魚の主な栄養。魚種ごとに総攻撃の分岐を増やす。 */
const FISH_NUTRIENT: Record<string, Nutrient> = {
  'アジ': 'protein', 'イワシ': 'protein', 'サバ': 'protein',
  'タイ': 'mineral', 'ヒラメ': 'mineral',
  'ブリ': 'fat', 'マグロ': 'fat',
};
function getNutrientOfFish(name: string | null | undefined): Nutrient {
  return (name && FISH_NUTRIENT[name]) || 'protein';
}
/** 胃袋の中身(栄養)の最大数。あふれたら古いものから消える */
const NUTRIENT_BUFFER_MAX = 3;
let nutrientBuffer: Nutrient[] = [];
let nutritionChangeNote = '';
let nutritionTutorialActive = false;
let nutritionTutorialStep = 0;

/**
 * 栄養バランスの判定結果(2026/10/26 追加)。
 * 連携攻撃の属性(pickAllOutNutrient)とは役割を分け、こちらは
 * 「胃袋の中身がからだにとってどういう状態か」だけを判定する。
 */
type NutritionBalanceState = 'empty' | 'insufficient' | 'balanced' | 'biased';
interface NutritionAssessment {
  state: NutritionBalanceState;
  nutrients: Nutrient[];
  missing: Nutrient[];
  repeated: Nutrient[];
  isBalanced: boolean;
  recoveryNutrients: Nutrient[];
}

function isNutritionBufferBalanced(buffer: readonly Nutrient[]): boolean {
  return buffer.length === NUTRIENT_BUFFER_MAX && new Set(buffer).size === NUTRIENT_BUFFER_MAX;
}

/** 栄養バランスを判定する純粋関数。画面やセーブには触れない。 */
function assessNutrition(buffer: readonly Nutrient[]): NutritionAssessment {
  const nutrients = buffer
    .filter((n): n is Nutrient => NUTRIENT_IDS.includes(n as Nutrient))
    .slice(-NUTRIENT_BUFFER_MAX);
  const counts = new Map<Nutrient, number>();
  nutrients.forEach((n) => counts.set(n, (counts.get(n) || 0) + 1));
  const missing = NUTRIENT_IDS.filter(n => !counts.has(n));
  const repeated = NUTRIENT_IDS.filter(n => (counts.get(n) || 0) >= 2);
  const isBalanced = isNutritionBufferBalanced(nutrients);
  const state: NutritionBalanceState = nutrients.length === 0
    ? 'empty'
    : nutrients.length < NUTRIENT_BUFFER_MAX
      ? 'insufficient'
      : isBalanced ? 'balanced' : 'biased';

  // 次に1つ食べたとき、古い1つが押し出されてバランスが整う栄養。
  const recoveryNutrients = NUTRIENT_IDS.filter((candidate) => {
    const after = nutrients.slice(-(NUTRIENT_BUFFER_MAX - 1)).concat(candidate);
    return isNutritionBufferBalanced(after);
  });
  return { state, nutrients, missing, repeated, isBalanced, recoveryNutrients };
}

function isBalancedNutrition(buffer: readonly Nutrient[] = nutrientBuffer): boolean {
  return assessNutrition(buffer).isBalanced;
}

/**
 * 栄養が満ちているか (2026/12/11 追加・ユーザー決定)。
 * お菓子の家など「栄養を食べる」ギミックは、胃袋(出発回数)ではなく
 * この栄養バッファの満ちで止まる。栄養総攻撃で消費すればまた食べられる。
 */
function isNutrientBufferFull(buffer: readonly Nutrient[] = nutrientBuffer): boolean {
  return buffer.length >= NUTRIENT_BUFFER_MAX;
}
if (typeof window !== 'undefined') (window as any).isNutrientBufferFull = isNutrientBufferFull;

function setNutritionChangeNote(before: NutritionAssessment, after: NutritionAssessment, added?: Nutrient): void {
  if (added) {
    if (after.isBalanced) {
      nutritionChangeNote = '3種類そろった！ バランス総攻撃が使えるよ';
    } else if (after.repeated.length > 0) {
      nutritionChangeNote = `${NUTRIENT_NAMES[added]}が増えた。${after.repeated.map(n => NUTRIENT_NAMES[n]).join('・')}が重なっているよ`;
    } else {
      nutritionChangeNote = `${NUTRIENT_NAMES[added]}が増えた`;
    }
  } else if (before.isBalanced && !after.isBalanced) {
    nutritionChangeNote = 'バランス総攻撃の力を1つ使ったよ';
  }
}

function advanceNutritionTutorial(assessment: NutritionAssessment): void {
  if (!nutritionTutorialActive) return;
  if (assessment.isBalanced) {
    nutritionTutorialActive = false;
    nutritionTutorialStep = 3;
    nutritionChangeNote = 'チュートリアル完了！ 3種類そろえると特別な総攻撃になるよ';
    if (typeof window.storyFlags !== 'undefined') window.storyFlags.seenNutritionTutorial = true;
    if (typeof window.saveGame === 'function') window.saveGame(false);
    return;
  }
  if (assessment.repeated.length > 0 && nutritionTutorialStep < 2) {
    nutritionTutorialStep = 2;
    nutritionChangeNote = '同じ栄養が重なると「偏り」になるよ。次はちがう栄養をためよう';
  } else if (assessment.nutrients.length >= 1 && nutritionTutorialStep < 1) {
    nutritionTutorialStep = 1;
    nutritionChangeNote = '栄養を1つためたよ。同じ栄養を続けると偏りになるよ';
  }
}

/** 最初の戦闘でだけ有効にする、栄養の操作ガイド。操作は止めず、実際の追加結果に反応する。
 *  2026/12/04 変更(段階1・案2): 文章で説明する方式をやめ、実習で覚える方式に置き換えた。
 *  ここでは短い一言だけを出し、実際の誘導(特殊必殺技ボタンを光らせて押させる)は
 *  battle-ui.ts の総攻撃の誘導実習(nutritionAllOutPractice)が受け持つ。 */
function startNutritionTutorial(): void {
  const flags = typeof window.storyFlags !== 'undefined' ? window.storyFlags : {};
  if (flags.seenNutritionTutorial || nutritionTutorialActive) return;
  nutritionTutorialActive = true;
  nutritionTutorialStep = 0;
  nutritionChangeNote = '栄養は「特殊必殺技」で使うよ。弱点に刺さるか、実習で確かめてみよう';
  updateNutritionBattleUI();
}

/** 2026/12/04 追加(段階1・案2): 総攻撃の誘導実習を終えたら、栄養チュートリアルも体験済みとして畳む */
function markNutritionTutorialSeen(): void {
  nutritionTutorialActive = false;
  if (typeof window.storyFlags !== 'undefined') window.storyFlags.seenNutritionTutorial = true;
}
window.markNutritionTutorialSeen = markNutritionTutorialSeen;

/**
 * 2026/12/26追加(周DB): セーブ置き換え(競合控え復元・ファイル読み込み・
 * はじめから)で、置き換え前の栄養チュートリアルの進行を畳む。残すと
 * 置き換え後の冒険で栄養をそろえたときに済みフラグが付いたり、逆に
 * 未体験の冒険で startNutritionTutorial が進行中扱いで始まらなかったり
 * していた。済みにはせず、胃袋・栄養の数値や判定は変えない。
 */
function resetNutritionTutorialForSaveRestore(): void {
  nutritionTutorialActive = false;
  nutritionTutorialStep = 0;
  nutritionChangeNote = '';
  if (typeof updateNutritionBattleUI === 'function') updateNutritionBattleUI();
}
window.resetNutritionTutorialForSaveRestore = resetNutritionTutorialForSaveRestore;

function updateNutritionBattleUI(): void {
  const panel = document.getElementById('battle-nutrition-feedback');
  if (!panel) return;
  const battleVisible = document.getElementById('battle-overlay')?.style.display !== 'none';
  if (!battleVisible && !nutritionTutorialActive) {
    panel.className = '';
    panel.innerHTML = '';
    return;
  }
  const assessment = assessNutrition(nutrientBuffer);
  // 2026/11/18 変更: 胃袋の3枠を1つずつボタンで見せる。タップした栄養が、次の総攻撃で使う(消費する)栄養になる。
  const pickedForAllOut = pickAllOutNutrient();
  let pickedMarked = false;
  // 2026/11/18 追加: 敵弱点栄養を取得して弱点バッジ表示に使う
  // 2026/11/19 変更: 実際に攻撃する相手(いま狙っている敵)の弱点を見せる。以前は「最初に生きている敵」だったので、
  // 狙いを変えると表示と実際の弱点判定がずれていた。
  const aliveEnemies: any[] = (typeof battleState !== 'undefined' && battleState && battleState.enemies) ? battleState.enemies.filter((e: any) => e.hp > 0) : [];
  const curEnemy: any = (typeof window.currentEnemy === 'function') ? window.currentEnemy() : null;
  const focusEnemy: any = (curEnemy && curEnemy.hp > 0) ? curEnemy : (aliveEnemies[0] ?? null);
  const enemyWeakNutrient: string = (focusEnemy && focusEnemy.type && typeof window.getEnemyNutrientWeakness === 'function')
    ? window.getEnemyNutrientWeakness(focusEnemy.type)
    : '';
  const slotButtons: string[] = [];
  for (let i = 0; i < NUTRIENT_BUFFER_MAX; i++) {
    const n = assessment.nutrients[i];
    if (!n) {
      slotButtons.push('<button type="button" class="battle-nutrition-slot empty" onclick="showEmptyNutritionSlotHint()" title="まだ栄養がないよ">―</button>');
      continue;
    }
    const el = NUTRIENT_ALLOUT_ELEMENT[n];
    const elName = el ? ((typeof ELEMENT_NAMES !== 'undefined' && ELEMENT_NAMES[el]) || el) : '';
    const slotPickOrder = selectedNutrientSlotIndices.indexOf(i);
    const isPicked = slotPickOrder !== -1 || (selectedNutrientSlotIndices.length === 0 && !pickedMarked && n === pickedForAllOut);
    if (selectedNutrientSlotIndices.length === 0 && isPicked) pickedMarked = true;
    const orderBadge = slotPickOrder !== -1 ? `<span class="slot-order">${slotPickOrder + 1}</span>` : '';
    // 2026/11/18 追加: この栄養が敵の弱点と一致する場合、「弱点」バッジを表示
    const isWeakMatch = enemyWeakNutrient && n === enemyWeakNutrient;
    const weakBadge = isWeakMatch ? '<span class="slot-weak-badge">弱点</span>' : '';
    slotButtons.push(
      `<button type="button" class="battle-nutrition-slot nutrition-${n}${isPicked ? ' picked' : ''}${isWeakMatch ? ' is-weakness' : ''}" data-slot-idx="${i}" data-nutrient="${n}" aria-pressed="${isPicked}" onclick="toggleNutrientSlotSelection(${i})" title="${NUTRIENT_NAMES[n]}: 使うと${NUTRIENT_ROLE_TEXT[n]} (タップで選択/解除)${isWeakMatch ? ' ← 敵の弱点！使うと' + WEAKNESS_EFFECT_TEXT : ''}">` +
      `${orderBadge}${weakBadge}<span class="slot-name">${NUTRIENT_NAMES[n]}</span>${elName ? `<span class="slot-el">${elName}</span>` : ''}</button>`
    );
  }
  const slots = slotButtons.join('');
  // 2026/11/25 整理: 状態の文言はバランスがそろったときだけ出す(偏り・あと◯種類は、スロットの並びで分かるので出さない)
  const stateText = assessment.isBalanced ? 'バランスOK' : '';
  const plan = getNutrientComboPlan();

  // 2026/11/19 整理: 常時表示は短く。効果のくわしい説明は「スロット長押し(title)」と「攻撃後の結果メッセージ」に任せる。
  //   ・弱点: スロットの💥と、敵HPバー横の「弱点: 🧂ミネラル」で気づける。ボタンにも 💥弱点 と付く
  //   ・コンボ: 効果の説明(desc)だけ1行出す(単発は、ボタンの属性表示で足りるので説明行なし)
  const elNameOf = (el: string) => (typeof ELEMENT_NAMES !== 'undefined' && (ELEMENT_NAMES as any)[el]) || el;
  const willHitWeak = !!(plan && enemyWeakNutrient && plan.nutrientsToSpend.includes(enemyWeakNutrient as Nutrient));
  // 2026/11/25 変更: 「ダメージ 1.50倍」は「×1.50」と大きく見せる(倍率以外の効果文はそのまま1行)
  const planMultMatch = (plan && plan.ready && plan.kind !== 'single') ? /^ダメージ\s*([0-9.]+)倍(?:\s*\+\s*)?(.*)$/.exec(plan.desc) : null;
  const planInfoHtml = (plan && plan.ready && plan.kind !== 'single')
    ? (planMultMatch
      ? `<div class="battle-nutrition-plan"><div class="plan-main"><span class="plan-mult"><small>ダメージ</small><b>×${planMultMatch[1]}</b></span>${planMultMatch[2] ? `<span class="plan-extra">${planMultMatch[2]}</span>` : ''}</div></div>`
      : `<div class="battle-nutrition-plan"><div class="plan-main"><span class="plan-extra">${plan.desc}</span></div></div>`)
    : '';

  // 2026/11/19 追加: 総攻撃を右下コマンドから右上パネルへ移したため、栄養が空でも押せる「ふつう総攻撃」ボタンをここに常設する(特殊と横並び)。
  // 仲間が2人以上 行動できない番(ほかの子がぼうぎょ済みなど)は、押せない見た目にする。
  const cmdBtn = document.getElementById('btn-all-out') as HTMLButtonElement | null;
  const unavailable = !cmdBtn || cmdBtn.disabled;
  let specialBtnHtml = '';
  if (plan && plan.ready) {
    const isCombo = plan.kind !== 'single';
    const elName = elNameOf(plan.primaryElement);
    // 2026/11/25 変更: 絵文字をやめ、「特殊必殺技」を小さな見出し、技名(または属性)を大きく見せる。弱点は小さな札で見せる
    const weakMark = willHitWeak ? '<span class="btn-weak">弱点</span>' : '';
    const mainName = isCombo ? plan.name : elName;
    const btnLabel = `<span class="btn-cap">特殊必殺技</span><span class="btn-main${String(mainName).length > 6 ? ' is-xlong' : String(mainName).length > 5 ? ' is-long' : ''}">${mainName}</span>${weakMark}`;
    const weakTitle = willHitWeak ? `　この敵の弱点！ ${WEAKNESS_EFFECT_TEXT}` : '';
    specialBtnHtml = `<button type="button" id="btn-nutrition-all-out" class="nutrition-all-out-trigger${isCombo ? ' is-combo' : ''}${unavailable ? ' is-unavailable' : ''}${willHitWeak ? ' is-weak-hit' : ''}" onclick="triggerAllOutFromNutrition()" title="胃袋の栄養を消費して特殊必殺技を発動！${weakTitle}">${btnLabel}</button>`;
  }
  const normalBtnHtml = `<button type="button" id="btn-normal-all-out" class="normal-all-out-trigger${unavailable ? ' is-unavailable' : ''}" onclick="triggerNormalAllOut()" title="栄養を使わない、ふつうの総攻撃（栄養は減らないよ）"><span class="btn-cap">ふつう</span><span class="btn-main">総攻撃</span></button>`;
  const allOutBtnHtml = `<div class="nutrition-allout-wrap${specialBtnHtml ? ' has-special' : ''}">${specialBtnHtml}${normalBtnHtml}</div>`;
  const weakHintHtml = '';

  panel.className = `show ${assessment.isBalanced ? 'balanced' : assessment.state === 'biased' ? 'biased' : ''}${plan ? ' has-allout-ready' : ''}`;
  const stateHtml = stateText ? `<strong>${stateText}</strong>` : '';
  // バランスボーナスが付いているときだけ、タイトルの横に小さく出す(戦闘中に読ませる文章は増やさない)
  const battleBonusRate = (plan && typeof plan.balanceBonusRate === 'number') ? plan.balanceBonusRate : 0;
  const bonusHtml = battleBonusRate > 0 ? `<span class="battle-nutrition-bonus">連携 +${Math.round(battleBonusRate * 100)}%</span>` : '';
  const noteHtml = nutritionChangeNote ? `<div class="battle-nutrition-next">${nutritionChangeNote}</div>` : '';
  panel.innerHTML = `<div class="battle-nutrition-title"><span>胃袋の栄養</span>${stateHtml}${bonusHtml}</div><div class="battle-nutrition-slots">${slots}</div>${planInfoHtml}${allOutBtnHtml}${weakHintHtml}${noteHtml}`;
  // 2026/12/04 追加(段階1・案2): パネルを作り直したので、総攻撃の誘導実習中なら
  // ボタンの状態(ふつうの総攻撃を押せなくする等)を付け直す。
  if (typeof window.applyAllOutPracticeGuide === 'function') window.applyAllOutPracticeGuide();
  placeNutritionAllOutWrap();
}

/**
 * 総攻撃ボタンの置き場所(2026/12/08 追加)。
 * PC(横画面・高さ521px以上)ではコマンド列の下に置く。スマホ横持ちでは
 * 従来どおり胃袋パネルの中に置く。画面サイズが変わったら置き直す。
 */
function placeNutritionAllOutWrap(): void {
  const panel = document.getElementById('battle-nutrition-feedback');
  const actions = document.getElementById('battle-actions');
  if (!panel || !actions) return;
  // 2026/12/08 修正: パネルは更新のたびに作り直されるため、コマンド列へ移した
  // 古い総攻撃ボタンが残り続けて何段も積み上がっていた。最新の1つだけ残す。
  const wraps = Array.from(document.querySelectorAll('.nutrition-allout-wrap')) as HTMLElement[];
  if (!wraps.length) return;
  const wrap = wraps.find(w => w.parentElement === panel) || wraps[wraps.length - 1]!;
  wraps.forEach(w => { if (w !== wrap) w.remove(); });
  const pcWide = window.matchMedia('(orientation: landscape) and (min-height: 521px)').matches;
  if (pcWide) {
    if (wrap.parentElement !== actions) actions.appendChild(wrap);
  } else if (wrap.parentElement !== panel) {
    const note = panel.querySelector('.battle-nutrition-next');
    if (note) panel.insertBefore(wrap, note);
    else panel.appendChild(wrap);
  }
}
window.placeNutritionAllOutWrap = placeNutritionAllOutWrap;
let nutritionAllOutResizeTimer: number | null = null;
window.addEventListener('resize', () => {
  if (nutritionAllOutResizeTimer !== null) window.clearTimeout(nutritionAllOutResizeTimer);
  nutritionAllOutResizeTimer = window.setTimeout(placeNutritionAllOutWrap, 150);
});

function escapeNutritionNoteText(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] || ch));
}

/** 栄養の小分類を、診断ではなく学習用のメモとして開く。 */
function openNutritionNotes(): void {
  const modal = document.getElementById('nutrition-note-modal');
  const list = document.getElementById('nutrition-note-list');
  if (!modal || !list || typeof getNutritionKnowledgeEntries !== 'function') return;

  const assessment = assessNutrition(nutrientBuffer);
  const recoveryText = assessment.recoveryNutrients.length > 0
    ? `つぎは ${assessment.recoveryNutrients.map(n => NUTRIENT_NAMES[n]).join(' / ')} がおすすめ！`
    : assessment.state === 'insufficient' ? 'いろいろな食べ物をためしてみよう' : '3つの栄養がばっちり揃っています！';
  const biasText = assessment.repeated.length > 0
    ? `${assessment.repeated.map(n => NUTRIENT_NAMES[n]).join(' / ')} が重なっています`
    : '';

  const bonusRate = getNutritionBalanceBonusRate(nutrientBuffer);
  const bonusStatusText = bonusRate > 0
    ? ` いまのバランスボーナス： 連携攻撃 +${Math.round(bonusRate * 100)}%`
    : ' いまのバランスボーナス： なし（栄養の種類を そろえると付くよ）';
  const headerHtml = `
    <div class="nutrition-note-guide-card">
      <div class="nutrition-balance-rule-title">⚡ ルール：3枠すべて違うと バランス総攻撃！</div>
      <p style="margin:4px 0 6px; font-size:var(--fs-xs); color:var(--ink);">食べた仲間の栄養は胃袋に最大3つたまります。3枠がすべて異なる栄養（たんぱく質・炭水化物・ビタミン等）になると、戦闘中に大威力の「バランス総攻撃！」が使えます。</p>
      <p style="margin:4px 0 6px; font-size:var(--fs-xs); color:var(--ink);">バランスボーナス： 栄養の種類が 2種類そろうと連携攻撃 +5%、3種類そろうと +10% 強くなります。偏っても弱くはならないので、好きな食べ物を自由に組み合わせて大丈夫です。</p>
      <div class="nutrition-note-current-status">
        <strong>現在の胃袋のアドバイス：</strong>
        <span>${biasText ? biasText + '。' : ''}${recoveryText}</span>
        <span>${bonusStatusText}</span>
      </div>
    </div>
  `;

  const entries = getNutritionKnowledgeEntries();
  list.innerHTML = headerHtml + entries.map((entry) => `<article class="nutrition-note-entry"><h3>${escapeNutritionNoteText(entry.target)}</h3><strong>${escapeNutritionNoteText(entry.title)}</strong><p>${escapeNutritionNoteText(entry.content)}</p></article>`).join('');
  modal.style.display = 'flex';
}

function closeNutritionNotes(): void {
  const modal = document.getElementById('nutrition-note-modal');
  if (modal) modal.style.display = 'none';
}

window.openNutritionNotes = openNutritionNotes;
window.closeNutritionNotes = closeNutritionNotes;
document.getElementById('btn-nutrition-note-close')?.addEventListener('click', closeNutritionNotes);
document.getElementById('nutrition-note-modal')?.addEventListener('click', (event) => {
  if (event.target === event.currentTarget) closeNutritionNotes();
});

/** 栄養カルテの小さな表示を更新する(2026/10/26 追加、2026/11/09 1行コンパクト化)。 */
function updateNutritionStatusUI(): void {
  const panel = document.getElementById('nutrition-status-panel');
  if (!panel) return;
  const assessment = assessNutrition(nutrientBuffer);
  const stateText: Record<NutritionBalanceState, string> = {
    empty: 'まだ 栄養がないよ',
    insufficient: `あと ${NUTRIENT_BUFFER_MAX - assessment.nutrients.length}つで バランス！`,
    balanced: 'バランス ばっちり！',
    biased: '栄養が かたよっているよ',
  };
  const stateClass = assessment.isBalanced ? 'balanced' : assessment.repeated.length > 0 ? 'biased' : 'low';
  const visibleStateText = assessment.repeated.length > 0 && !assessment.isBalanced
    ? stateText.biased
    : stateText[assessment.state];
  const counts = new Map<Nutrient, number>();
  assessment.nutrients.forEach((n) => counts.set(n, (counts.get(n) || 0) + 1));
  const chips = NUTRIENT_IDS.filter(n => counts.has(n)).map(n => `<span class="nutrition-chip nutrition-${n}">${NUTRIENT_NAMES[n]} ×${counts.get(n)}</span>`).join('');
  // バランスボーナス: 栄養の種類がそろっているときだけ、今のボーナスを小さく見せる
  const balanceBonusRate = getNutritionBalanceBonusRate(nutrientBuffer);
  const bonusChip = balanceBonusRate > 0
    ? `<span class="nutrition-bonus-chip">連携ボーナス +${Math.round(balanceBonusRate * 100)}%</span>`
    : '';

  // 2026/11/09 改修: 詳細や操作ボタンを押し下げないよう、カルテ本体は1行のコンパクト表示に集約。
  // ルール(3枠すべて違うと バランス総攻撃！)やアドバイスは「栄養メモを読む」内で詳しく案内する。
  panel.innerHTML = `
    <div class="nutrition-status-compact">
      <div class="nutrition-compact-main">
        <span class="nutrition-status-title-badge">栄養カルテ</span>
        <strong class="nutrition-state-${stateClass}">${visibleStateText}</strong>
        <div class="nutrition-chips">${chips || '<span class="nutrition-empty">からっぽ</span>'}</div>
        ${bonusChip}
      </div>
      <button class="nutrition-note-button" type="button" onclick="openNutritionNotes()" title="栄養メモとルールを読む">栄養メモを読む</button>
    </div>
  `;
  panel.className = `nutrition-status-panel nutrition-state-${stateClass}`;
  updateNutritionBattleUI();
}

window.updateNutritionStatusUI = updateNutritionStatusUI;
window.startNutritionTutorial = startNutritionTutorial;
window.updateNutritionBattleUI = updateNutritionBattleUI;
window.getNutritionBuffer = () => nutrientBuffer.slice();
// 2026/12/11 追加(キャラ強さ調整): 発酵のめぐみ (麹の精) 用。不足している栄養の
// 種類を優先してバッファへ加える (上限3は addNutrient 側の規則どおり)。
window.getNutritionBufferCount = () => nutrientBuffer.length;
window.gainNutritionFromSkill = (count: number) => {
  const n = Math.max(0, Math.floor(count || 0));
  for (let i = 0; i < n; i++) {
    if (nutrientBuffer.length >= NUTRIENT_BUFFER_MAX) break;
    const missing = NUTRIENT_IDS.filter(id => !nutrientBuffer.includes(id));
    const pick = missing.length > 0
      ? missing[Math.floor(Math.random() * missing.length)]!
      : NUTRIENT_IDS[Math.floor(Math.random() * NUTRIENT_IDS.length)]!;
    addNutrient(pick);
  }
};
window.getNutritionDisplayName = (n: string) => NUTRIENT_NAMES[n as Nutrient] || n;
// 2026/12/02 追加(豆知識の見直し): 捕獲時の豆知識に「この子を食べるとどの栄養がとれるか」を付けるために公開する
window.getNutrientOfFighter = getNutrientOfFighter;
window.assessNutrition = assessNutrition;
window.isBalancedNutrition = isBalancedNutrition;

function announceNutritionTransition(before: NutritionAssessment, after: NutritionAssessment): void {
  if (typeof window.showToast !== 'function') return;
  if (!before.isBalanced && after.isBalanced) {
    window.showToast('栄養が 3種類そろった！ バランス総攻撃が つかえるよ');
  } else if (before.isBalanced && !after.isBalanced) {
    window.showToast('バランス総攻撃の力を 1つつかったよ');
  }
}

/** モンスター名から、その食材の主な栄養を引く。個別割り当てが無い名前は null。 */
function getNutrientOfMonsterName(name: string | null | undefined): Nutrient | null {
  if (!name) return null;
  // 食材モンスターに栄養を個別割り当てする。食材カテゴリは鮮度・食中毒判定用、
  // こちらは胃袋に入る栄養と連携攻撃属性用なので、同じカテゴリ内でも差を持たせられる。
  const assigned: Record<string, Nutrient> = {
    'チョコドロップ': 'fat', 'バースデーケーキ王': 'fat', 'ドーナツリング': 'fat', 'ダークモンブラン': 'fat',
    '板チョコ': 'fat',
    'いちごタルト姫': 'fat', '毒きのこ': 'fat',
    '抹茶ロール': 'carb', '大福おばけ': 'carb', 'たい焼き忍者': 'carb',
    'はなみ団子三兄弟': 'carb', '羊羹将軍': 'carb',
    'いちごスライム': 'vitamin', 'パイナップル鎧武者': 'vitamin',
    'ぶどう妖精トリオ': 'vitamin', 'ココナッツ大将軍': 'vitamin',
    'カニマン': 'protein', 'さけにぎり坊や': 'protein', 'たこやき一舟ボンバー': 'protein',
    'まぐろ一太刀': 'protein', 'ケガ二マン': 'mineral', 'えびフライ兵士': 'mineral',
    'いくらの大群': 'mineral', 'うに大王': 'mineral',
    'ハンバーグ小僧': 'protein', 'ぎょうざ忍者': 'protein', 'ニワトリ番長': 'protein',
    'うでぐるぐるソーセージ': 'protein', 'しゃぶしゃぶゆらり': 'protein', '溶岩ステーキ王': 'protein',
    'くるくるクロワッサン': 'carb', 'メロンパンぼうや': 'carb',
    'あんぱん地蔵': 'carb', 'くいしんぼうバゲット': 'carb',
    'プレッツェルの騎士': 'carb', '大あくびフランスパン将軍': 'carb',
    // ステージ9〜17とイベントの敵 (2026/12/04 判断バッチで補完)。
    // これが無い敵はカテゴリ経由の推定(肉・魚介→タンパク質/果物→ビタミン/他→炭水化物)に
    // 落ち、ステージ9以降は全員「炭水化物」と図鑑メモに出てしまっていた。
    // 割り当ては各カテゴリ内の既存パターンにそろえた(魚介の雑魚=タンパク質・ボス級=ミネラル、
    // 果物=ビタミン、肉=タンパク質、パン・主食=炭水化物、乳製品のお菓子=脂質か炭水化物)。
    'カニ衛兵隊長・壱': 'protein', 'カニ衛兵隊長・弐': 'protein', 'カニ衛兵隊長・参': 'protein',
    'カニロード': 'mineral',
    'おにぎりロード': 'carb', // ごはん(炭水化物)が中心
    'マロンライダー': 'carb', // 栗はでんぷん(炭水化物)が中心
    'いちごかき氷の精': 'carb', 'ソフトクリームの精': 'fat', 'キーンとひめ': 'fat',
    '干し柿ゴーレム': 'vitamin', 'するめん': 'protein', '高野豆腐将軍': 'protein', // 豆腐はタンパク質が豊富
    '杏仁豆腐の精': 'carb', '小籠包ボム': 'protein', '龍のひげ飴の精': 'carb', // 飴は砂糖(炭水化物)
    '麹の精': 'carb', // 発酵でデンプンから糖を作る
    'カビパン海賊': 'carb', 'カビみかん砲手': 'vitamin', 'カビハム見張り': 'protein',
    'カビもち甲板員': 'carb', 'カビきのこ航海士': 'vitamin', 'カビケーキ調理長': 'carb',
    'カビカビ船長': 'carb', 'ブルーチーズの精': 'fat', '梅干しの精': 'vitamin',
    // 倉庫の期限切れ兵: 種類は特定できないが、主な栄養だけは正体から決められる
    // (缶づめ=魚・肉の缶詰が代表でタンパク質、おべんとう=ごはんが中心で炭水化物、卵=タンパク質)。
    // 種類表には入れないので、弱点は今までどおり属性ルールのまま変わらない。
    '期限切れ缶づめ兵': 'protein', '期限切れおべんとう兵': 'carb', '期限切れ卵兵': 'protein',
    // 市場の専用敵(2026/12/04): シュークリーム=生クリーム(脂質)、キャンディ=砂糖(炭水化物)、
    // 元帥=パン(炭水化物)、マカロンの精=バターと卵の焼き菓子(脂質)。
    'シュークリームぼうず': 'fat', 'キャンディツイスト': 'carb',
    'ねむたげフランスパン元帥': 'carb', 'マカロンの精': 'fat',
    // 宇宙ステーションの専用ボス・精(2026/12/04): 番人は氷の結晶の体(ミネラル)、
    // シャーベットは果汁と砂糖を凍らせたもの(炭水化物)。
    '冷凍庫の番人': 'mineral', 'シャーベットの精': 'carb',
    // 2026/12/14 追加(仲間化): 龍=肉・魚介系でタンパク質、ゴーレム=岩でミネラル、
    // ゆで卵=タンパク質、チーズケーキ=脂質、クロワッサン=炭水化物、アボカド=脂質。
    'おこげ龍': 'protein', 'ロックゴーレム': 'mineral',
    // 2026/12/19: ライブラリ素材ボス8体
    'ジンジャーブレッド将軍': 'carb', 'ぷかぷかいか': 'protein', 'クラーケン大王': 'mineral',
    'ブリトーファイター': 'protein', 'まるパンファイター': 'carb', 'バーガーファイター': 'carb',
    'パンプキンナイト': 'vitamin', 'わたあめおばけ': 'carb',
    'ゆでたまご兄弟': 'protein', 'チーズケーキの精': 'fat',
    'バタークロワッサンぼうや': 'carb', 'アボカドの精': 'fat',
    // 2026/12/17 追加: 鏡餅=炭水化物、えびにぎり・たまごにぎり=タンパク質。
    'かがみもちさま': 'carb', 'えびにぎり坊や': 'protein', 'たまごにぎり坊や': 'protein',
    // 2026/12/19 追加: アイス・和菓子・焼き菓子は炭水化物。
    'しゃりしゃりスイカバー': 'carb', '抹茶アイス侍': 'carb', 'どら焼き職人': 'carb', 'ふわふわカステラ': 'carb',
    // 2026/12/19 追加: とうもろこし・バナナ=炭水化物、ブロッコリー・にんじん=ビタミン。
    'ぷちぷちとうもろこし': 'carb', 'もりもりブロッコリー': 'vitamin',
    'ねこバナナ': 'carb', 'にんじんナイト': 'vitamin',
    // たな卸し大佐(段ボールの体)・菌王・寄生虫ビブリオ・腐った食べ物(捕獲不可)は
    // 食べ物ではない/食べられないので登録しない。
  };
  return assigned[name] || null;
}
window.getNutrientOfMonsterName = getNutrientOfMonsterName;

/** 食べた仲間の主な栄養 */
function getNutrientOfFighter(fighter: Fighter): Nutrient {
  const name = fighter.typeRef ? fighter.typeRef.name : fighter.name;
  const assignedNutrient = getNutrientOfMonsterName(name);
  if (assignedNutrient) return assignedNutrient;
  const cat = (typeof getFoodCategory === 'function') ? getFoodCategory(fighter) : null;
  if (cat === FOOD_CATEGORY.MEAT || cat === FOOD_CATEGORY.SEAFOOD) return 'protein';
  if (cat === FOOD_CATEGORY.FRUIT) return 'vitamin';
  return 'carb';
}

/** 栄養素の「からだでの働き」(図鑑の栄養メモ用。一般的な働きを短く書いたもの) */
const NUTRIENT_BODY_ROLE_TEXT: Record<Nutrient, string> = {
  protein: '筋肉や臓器、血など、からだをつくる材料になる。不足すると体力が落ちやすい。',
  carb: 'からだと脳を動かすエネルギー源。ごはん・パン・いもなどに多い。',
  fat: 'エネルギーをためたり、体温を保ったりする。とりすぎには注意。',
  vitamin: 'からだの調子を整える手伝いをする。野菜や果物に多い。',
  mineral: '骨や歯、血などをつくる材料。鉄やカルシウムなどが含まれる。',
};

/**
 * 図鑑の栄養メモ用データ。その食材の主な栄養と、連携での役割・からだでの働きを返す。
 * 個別割り当てが無いモンスターは、食材カテゴリから推定する(食べたときに実際に入る栄養と同じ決め方)。
 */
function getDexNutrientMemoData(monsterName: string): { nutrient: Nutrient; nutrientName: string; icon: string; roleText: string; bodyRoleText: string } | null {
  if (!monsterName) return null;
  let nutrient = getNutrientOfMonsterName(monsterName);
  if (!nutrient && typeof getFoodCategory === 'function') {
    const cat = getFoodCategory({ name: monsterName } as Fighter);
    if (cat === FOOD_CATEGORY.MEAT || cat === FOOD_CATEGORY.SEAFOOD) nutrient = 'protein';
    else if (cat === FOOD_CATEGORY.FRUIT) nutrient = 'vitamin';
    else nutrient = 'carb';
  }
  if (!nutrient) return null;
  return {
    nutrient,
    nutrientName: NUTRIENT_NAMES[nutrient],
    icon: NUTRIENT_ICONS[nutrient],
    roleText: NUTRIENT_ROLE_TEXT[nutrient],
    bodyRoleText: NUTRIENT_BODY_ROLE_TEXT[nutrient],
  };
}
window.getDexNutrientMemoData = getDexNutrientMemoData;

/** 栄養を胃袋の中身に入れる(最大数を超えたら古いものから捨てる) */
function addNutrient(n: Nutrient): void {
  const before = assessNutrition(nutrientBuffer);
  nutrientBuffer.push(n);
  while (nutrientBuffer.length > NUTRIENT_BUFFER_MAX) {
    nutrientBuffer.shift();
    clearNutrientSelection(); // 古いものが押し出されると スロット番号がずれるので、選択はリセットする
  }
  const after = assessNutrition(nutrientBuffer);
  setNutritionChangeNote(before, after, n);
  advanceNutritionTutorial(after);
  announceNutritionTransition(before, after);
  updateNutritionStatusUI();
  updateAllOutNutrientUI();
}

/**
 * 2026/11/18 追加: 総攻撃に使う栄養を、戦闘中の「胃袋の栄養」パネルでプレイヤーが選べる。
 * 選んだ栄養が胃袋にあるあいだはそれを使い、無くなったら(使い切った/押し出された)自動で解除して
 * 「いちばん最近食べた栄養」に戻る。
 */
let selectedAllOutNutrient: Nutrient | null = null;


interface NutrientComboDef {
  id: string;
  name: string;
  desc: string;
  dmgMult: number;
  ready: boolean;
  atkBuff?: number;
  defBuff?: number;
  atkDebuff?: number;
  defDebuff?: number;
  healPct?: number;
  cleanse?: boolean;
  turns?: number;
  motionStyle?: 'rush' | 'smash' | 'heal' | 'cleanse' | 'break';
}

// 栄養1つだけでも、属性を変えるだけの総攻撃にならないよう役割を分ける。
// 「何を食べたか」が、威力・支援効果・モーションのすべてに反映される。
const NUTRIENT_SINGLE_TABLE: Record<Nutrient, NutrientComboDef> = {
  protein: { id: 'protein_rush', name: 'たんぱく質ラッシュ', desc: '味方攻撃力UP(2T)', dmgMult: 1.25, atkBuff: 1.12, motionStyle: 'rush', ready: true },
  carb:    { id: 'carb_smash', name: '炭水化物ごりごりアタック', desc: '大ダメージ', dmgMult: 1.65, motionStyle: 'smash', ready: true },
  fat:     { id: 'fat_recovery', name: '脂質リカバリー', desc: '味方全体HP28%回復', dmgMult: 0.78, healPct: 0.28, motionStyle: 'heal', ready: true },
  vitamin: { id: 'vitamin_cleanse', name: 'ビタミンリフレッシュ', desc: '全体HP12%回復＋弱体解除', dmgMult: 0.95, healPct: 0.12, cleanse: true, motionStyle: 'cleanse', ready: true },
  mineral: { id: 'mineral_break', name: 'ミネラルブレイク', desc: '敵の防御力ダウン(2T)', dmgMult: 1.08, defDebuff: 1.18, motionStyle: 'break', ready: true },
};

/**
 * 栄養コンボ定数表 (2026/11/18 追加)
 * 2つの栄養、または3種バランス(フルコース)を消費して発動する。
 * 第1段階では効果が動くコンボ(ready: true)のみ選択可能とし、
 * バフ・回復メイン(ready: false)は「じゅんびちゅう」としてボタンを無効化する。
 *
 * 【第2段階への注意点】
 * - 味方の defBuffMult (0.8 = 被ダメ20%カット) と 敵の defBuffMult (1.15 = 被ダメ15%増加) は向きが反対なので取り違えないこと。
 * - 敵の攻撃力ダウンは、既存のとくぎには手を加えず、コンボからの付与時のみ安全比較(Math.min)で適用すること。
 */
const NUTRIENT_COMBO_TABLE: Record<string, NutrientComboDef> = {
  'carb+protein':    { id: 'muscle_charge',  name: '筋力チャージ',      desc: 'ダメージ 1.60倍', dmgMult: 1.60, ready: true },
  'double':          { id: 'double',         name: 'ダブル',           desc: 'ダメージ 1.50倍', dmgMult: 1.50, ready: true },
  'full_course':     { id: 'full_course',    name: 'フルコース',       desc: 'ダメージ 2.00倍 + 全体回復35% + 敵攻撃ダウン', dmgMult: 2.00, healPct: 0.35, atkDebuff: 0.75, ready: true },
  'fat+protein':     { id: 'stamina_boost',  name: 'げんきブースト',  desc: '味方攻撃力UP(2T)', dmgMult: 1.15, atkBuff: 1.15,   ready: true },
  'carb+fat':        { id: 'calorie_over',   name: 'カロリーオーバー',  desc: '敵防御力ダウン(2T)', dmgMult: 1.15, defDebuff: 1.15, ready: true },
  'protein+vitamin': { id: 'protect_meat',   name: 'プロテクトミート',  desc: '味方防御力UP(2T)', dmgMult: 1.15, defBuff: 0.80,   ready: true },
  'mineral+protein': { id: 'calcium_bone',   name: 'カルシウムボーン',  desc: '敵攻撃力ダウン(2T)', dmgMult: 1.15, atkDebuff: 0.75, ready: true },
  'carb+vitamin':    { id: 'energy_supply',  name: 'エナジーサプライ',  desc: '全体HP15%回復',   dmgMult: 1.15, healPct: 0.15,   ready: true },
  'carb+mineral':    { id: 'electrolyte',    name: '電解質チャージ',    desc: '全体弱体解除',    dmgMult: 1.15, cleanse: true,   ready: true },
  'fat+vitamin':     { id: 'glossy_guard',   name: 'ツヤツヤガード',    desc: '被ダメ半減(1T)',  dmgMult: 1.00, defBuff: 0.50, turns: 1, ready: true },
  'fat+mineral':     { id: 'deep_salt',      name: 'ディープソルト',    desc: '敵攻撃力ダウン(2T)', dmgMult: 1.10, atkDebuff: 0.75, ready: true },
  'mineral+vitamin': { id: 'refresh',        name: 'リフレッシュ',      desc: '弱体解除+HP25%回復', dmgMult: 1.00, healPct: 0.25, cleanse: true, ready: true },
};

/**
 * 敵の弱点の決め方 (2026/12/03 統一): 「その食べ物に不足しがちな栄養 = 弱点」。
 * 以前は種類ごとの対応(肉=脂質、魚介=ビタミン等)に栄養学的な理由が無く、
 * プレイヤーが弱点を予測できなかった。不足しがちな栄養で統一すれば、
 * 食べ物の種類を見ただけで弱点がだいたい予測でき、理由も説明できる。
 * 決め方の優先順位: 個別指定(理由つき) → 食べ物の種類 → 属性フォールバック。
 * 弱点の数値(追加ダメージ率 NUTRIENT_WEAKNESS_BONUS_RATE など)は変えていない。
 * reason は図鑑の栄養メモで弱点と一緒に見せる文。hint は未発見のときに
 * 出す手がかりで、栄養の名前そのものは伏せ、働き(役割)だけで伝える。
 */
interface EnemyWeaknessRule {
  nutrient: Nutrient;
  reason: string;
  hint: string;
}

/** 食べ物の種類ごとの弱点。「不足しがちな栄養」で統一してある */
const ENEMY_WEAKNESS_BY_CATEGORY: Record<string, EnemyWeaknessRule> = {
  // お菓子・乳製品: 砂糖と脂が中心で、タンパク質が不足しがち
  dairy:   { nutrient: 'protein', reason: 'お菓子は砂糖と脂が中心で、たんぱく質が不足しがち', hint: 'お菓子は「からだをつくる栄養」が不足しがち。その栄養が弱点のはず' },
  // 果物: タンパク質がほとんど入っていない
  fruit:   { nutrient: 'protein', reason: '果物はたんぱく質がほとんど入っていない', hint: '果物は「からだをつくる栄養」がほとんど入っていない。その栄養が弱点のはず' },
  // 魚介: 炭水化物がほとんど入っていない
  seafood: { nutrient: 'carb',    reason: '魚介は炭水化物がほとんど入っていない', hint: '魚介は「エネルギーのもとになる栄養」がほとんど入っていない。その栄養が弱点のはず' },
  // 肉: タンパク質と脂は豊富だけど、ビタミン(とくにC)が不足しがち
  meat:    { nutrient: 'vitamin', reason: '肉はたんぱく質と脂は豊富だけど、ビタミン（とくにC）が不足しがち', hint: '肉は「からだの調子を整える栄養」が不足しがち。その栄養が弱点のはず' },
  // パン: 炭水化物が中心で、ミネラルが不足しがち
  bread:   { nutrient: 'mineral', reason: 'パンは炭水化物が中心で、ミネラルが不足しがち', hint: 'パンは「骨や血をつくる栄養」が不足しがち。その栄養が弱点のはず' },
};

/**
 * 個別指定。種類ルールでは決まらない・決めてはいけない相手だけを置く。
 * 種類ルールで説明できる相手(羊羹将軍・バースデーケーキ王・大福おばけ=お菓子、
 * パイナップル鎧武者=果物、くるくるクロワッサン=パン、毒きのこ=お菓子の種類表)
 * は個別指定を外し、種類ルールに寄せた。
 */
const ENEMY_SPECIFIC_WEAKNESS_RULES: Record<string, EnemyWeaknessRule> = {
  // おにぎり(ごはん)は炭水化物が中心。属性(闇)で決めると「炭水化物が弱点」に
  // なって食べ物としての説明がつかないため、不足しがちな栄養で個別に決める
  'おにぎりロード': { nutrient: 'protein', reason: 'おにぎり（ごはん）は炭水化物が中心で、たんぱく質が不足しがち', hint: 'ごはんは「からだをつくる栄養」が不足しがち。その栄養が弱点のはず' },
  // 栗はでんぷん(炭水化物)が中心で、タンパク質が少なめ。おにぎりロードと同じ理由で個別に決める
  'マロンライダー': { nutrient: 'protein', reason: '栗はでんぷん（炭水化物）が中心で、たんぱく質が少なめ', hint: '栗は「からだをつくる栄養」が少なめ。その栄養が弱点のはず' },
  // ケーキ(甘いもの)なので種類ルール(お菓子→タンパク質)と同じ。種類表に名前が無いボスのため個別に置く
  'ダークモンブラン': { nutrient: 'protein', reason: 'ケーキなどの甘いものは、たんぱく質が不足しがち', hint: '甘いケーキは「からだをつくる栄養」が不足しがち。その栄養が弱点のはず' },
  // 塩(ミネラル)にはカビを抑える力がある。塩漬けや梅干しが保存食になるのと同じ理屈
  'カビカビ船長': { nutrient: 'mineral', reason: '塩（ミネラル）にはカビを抑える力がある', hint: 'カビは塩に弱いらしい' },
  // 第2章のボス。長く棚に置かれた食べ物は、時間とともにビタミンが失われていく
  'たな卸し大佐': { nutrient: 'vitamin', reason: '長く棚に置かれた食べ物は、ビタミンが失われて不足している', hint: '長く置かれた食べ物は「からだの調子を整える栄養」が失われがち。その栄養が弱点のはず' },
  // ステージ14〜16のボス(通常の敵は属性ルールのまま)
  'キーンとひめ': { nutrient: 'vitamin', reason: 'アイスや氷のお菓子は、ビタミンがほとんど入っていない', hint: '氷のお菓子は「からだの調子を整える栄養」がほとんど入っていない。その栄養が弱点のはず' },
  '高野豆腐将軍': { nutrient: 'vitamin', reason: '豆腐はたんぱく質が豊富だけど、ビタミンCがほとんど入っていない', hint: '豆腐は「からだの調子を整える栄養」の一部が入っていない。その栄養が弱点のはず' },
  '龍のひげ飴の精': { nutrient: 'mineral', reason: '飴は砂糖だけなので、ミネラルが不足している', hint: '飴は「骨や血をつくる栄養」が入っていない。その栄養が弱点のはず' },
  // 菌王は段階ごとに弱点が変わる必殺ギミック(胃袋の栄養を切りかえて戦う)。仮の姿=タンパク質 → ①炭水化物 → ②脂質 → ③ミネラル
  '寄生虫ビブリオ': { nutrient: 'protein', reason: '寄生虫は宿主のたんぱく質を奪って生きるので、たんぱく質の連携が効く', hint: '寄生虫は「からだをつくる栄養」を奪うらしい' },
  'ベタベタ菌王': { nutrient: 'carb',    reason: '菌は糖（炭水化物）をエサに増えるので、その連携で増殖のバランスが崩れる', hint: '菌は糖をエサに増えるらしい' },
  'ぷくぷく菌王': { nutrient: 'fat',     reason: '菌の体は脂の膜でできているので、脂質の連携が効く', hint: '菌の体は脂の膜でできているらしい' },
  'のこりび菌王': { nutrient: 'mineral', reason: 'ミネラル（塩分）は菌の増殖を抑える', hint: '塩分は菌を抑えるらしい' },
  // 2026/12/14 追加(仲間化): ロックゴーレムは石の体で種類表に入れないため個別指定。
  // 岩は酸(ビタミンCなど)で少しずつ溶ける、という理屈でビタミンを弱点にする。
  'ロックゴーレム': { nutrient: 'vitamin', reason: '岩は酸に弱く、ビタミンCのような酸で少しずつ溶ける', hint: '岩は酸に弱いらしい' },
  // 2026/12/19: バーガー/わたあめは種類表に入れないため個別指定(旧ボスと同じ弱点帯)
  'バーガーファイター': { nutrient: 'protein', reason: 'バンズは炭水化物が中心で、たんぱく質が不足しがち', hint: 'バンズは「からだをつくる栄養」が不足しがち。その栄養が弱点のはず' },
  'わたあめおばけ': { nutrient: 'mineral', reason: 'わたあめは砂糖だけなので、ミネラルが不足している', hint: 'わたあめは「骨や血をつくる栄養」が入っていない。その栄養が弱点のはず' },
};

/** 属性フォールバック。食べ物でない相手(菌・精霊など)用に残してある */
const ENEMY_WEAKNESS_BY_ELEMENT: Record<string, EnemyWeaknessRule> = {
  fire:   { nutrient: 'mineral', reason: 'ミネラルは熱で壊れないので、燃える相手に効く', hint: '燃える相手は、熱で壊れない栄養が苦手らしい' },
  nature: { nutrient: 'protein', reason: '植物はたんぱく質が不足しがち', hint: '植物は「からだをつくる栄養」が不足しがち。その栄養が弱点のはず' },
  water:  { nutrient: 'fat',     reason: '脂質は水に溶けないので、水の相手に効く', hint: '水の相手は、水に溶けない栄養が苦手らしい' },
  dark:   { nutrient: 'carb',    reason: '菌は糖（炭水化物）をエサに増えるので、その連携で増殖のバランスが崩れる', hint: '闇の相手は、糖の栄養と相性が悪いらしい' },
};
const ENEMY_WEAKNESS_DEFAULT_RULE: EnemyWeaknessRule = {
  nutrient: 'vitamin', reason: 'ビタミンは多くの食べ物で不足しがち', hint: '食べ物には不足しがちな栄養があって、それが弱点になるよ',
};

const NUTRIENT_ICONS: Record<Nutrient, string> = {
  protein: '🍖',
  carb: '🌾',
  fat: '🧈',
  vitamin: '🥕',
  mineral: '🧂',
};

/**
 * 敵の食べ物の種類を返す。type に直接入っている場合を優先し、無ければ名前から
 * 種類表(FOOD_CATEGORY_TABLE)を引く。2026/11/19 の重大バグ(種類が未設定の敵が
 * 全員ミネラルになっていた)の教訓: 実際の ENEMY_TYPES は foodCategory を持たない
 * ので、名前引きをしないと種類ルールが永遠に働かない。名前引きは
 * getDexNutrientMemoData が使っているのと同じ方法(getFoodCategory に名前だけの
 * ダミーを渡す)。
 */
function resolveEnemyFoodCategory(enemyType: any): string | null {
  if (!enemyType) return null;
  if (enemyType.foodCategory !== undefined && enemyType.foodCategory !== null) return enemyType.foodCategory;
  if (enemyType.name && typeof getFoodCategory === 'function') {
    return getFoodCategory({ name: enemyType.name } as Fighter);
  }
  return null;
}

/** 敵の弱点と、その理由・ヒントを返す。図鑑の栄養メモ表示にも使う */
function getEnemyWeaknessInfo(enemyType: any): EnemyWeaknessRule {
  if (!enemyType) return { nutrient: 'carb', reason: '', hint: ENEMY_WEAKNESS_DEFAULT_RULE.hint };
  const name = enemyType.name || '';
  const specific = ENEMY_SPECIFIC_WEAKNESS_RULES[name];
  if (specific) return specific;
  const cat = resolveEnemyFoodCategory(enemyType);
  if (cat && ENEMY_WEAKNESS_BY_CATEGORY[cat]) return ENEMY_WEAKNESS_BY_CATEGORY[cat]!;
  const byElement = ENEMY_WEAKNESS_BY_ELEMENT[enemyType.element as string];
  if (byElement) return byElement;
  return ENEMY_WEAKNESS_DEFAULT_RULE;
}

function getEnemyNutrientWeakness(enemyType: any): Nutrient {
  return getEnemyWeaknessInfo(enemyType).nutrient;
}

/**
 * 胃袋パネルの「特殊必殺技」ボタン。2026/11/19 修正: コマンドの総攻撃ボタンを代わりに押す方式をやめ、
 * 「栄養を使う総攻撃」として直接キューに積む(queueAllOut(true))。
 * コマンドの総攻撃ボタンは いつでも ふつうの総攻撃のままなので、お互いに混ざらない。
 */
function triggerAllOutFromNutrition(): void {
  const btnAllOut = document.getElementById('btn-all-out') as HTMLButtonElement | null;
  if (!btnAllOut || btnAllOut.disabled || typeof window.queueAllOut !== 'function') {
    if (typeof window.showToast === 'function') {
      window.showToast('いまは つかえないよ（仲間が2人以上 まだ行動できる番に つかえるよ）');
    }
    return;
  }
  window.queueAllOut(true);
}

/** 胃袋パネルの「ふつうの総攻撃」ボタン。栄養は使わず、減りもしない */
function triggerNormalAllOut(): void {
  const btnAllOut = document.getElementById('btn-all-out') as HTMLButtonElement | null;
  if (!btnAllOut || btnAllOut.disabled || typeof window.queueAllOut !== 'function') {
    if (typeof window.showToast === 'function') {
      window.showToast('いまは つかえないよ（仲間が2人以上 まだ行動できる番に つかえるよ）');
    }
    return;
  }
  window.queueNormalAllOut();
}
window.triggerNormalAllOut = triggerNormalAllOut;

window.getEnemyNutrientWeakness = getEnemyNutrientWeakness;
window.getEnemyWeaknessInfo = getEnemyWeaknessInfo;
window.NUTRIENT_ICONS = NUTRIENT_ICONS;
window.triggerAllOutFromNutrition = triggerAllOutFromNutrition;


// ===== バランスボーナス (2026/12/03 追加: 栄養を学べる要素) =====
// 胃袋の栄養の「種類」がそろうほど、連携攻撃が少しだけ強くなる上乗せボーナス。
// 設計: 下げる調整は入れない(偏っても今まで通り)。種類が2つで+5%、3つで+10%が上限。
// 連携倍率への適用は battle-coop.ts 側で行い、最終倍率は既存の上限
// (2.50)で丸められるため、このボーナスが上限と喧嘩することはない
// (最大でも フルコース2.00 × 1.10 = 2.20 で、上限の内側に収まる)。

/** 胃袋の栄養の種類数から、バランスボーナス率を返す (0 / 0.05 / 0.10)。 */
function getNutritionBalanceBonusRate(buffer: readonly Nutrient[] = nutrientBuffer): number {
  const valid = (buffer || []).filter((n): n is Nutrient => !!n && (NUTRIENT_IDS as readonly string[]).includes(n));
  const recent = valid.slice(-NUTRIENT_BUFFER_MAX);
  const distinct = new Set(recent).size;
  if (distinct >= 3) return 0.10;
  if (distinct === 2) return 0.05;
  return 0;
}
window.getNutritionBalanceBonusRate = getNutritionBalanceBonusRate;

/** 連携プランに、現在の胃袋から計算したバランスボーナス率を持たせる (dmgMult 自体は変えない)。 */
function attachNutritionBalanceBonus(plan: NutrientComboPlan): NutrientComboPlan {
  plan.balanceBonusRate = getNutritionBalanceBonusRate(nutrientBuffer);
  return plan;
}

/** 選択されている胃袋スロットのインデックス配列 (0〜2) */
let selectedNutrientSlotIndices: number[] = [];

/** 栄養パネルの選択(スロット番号・単発選択)をすべて解除する。胃袋の中身が変わったときに呼ぶ */
function clearNutrientSelection(): void {
  selectedNutrientSlotIndices = [];
  selectedAllOutNutrient = null;
}
window.clearNutrientSelection = clearNutrientSelection;

/** 指定した栄養を、いま胃袋にある分でぜんぶ使えるか(同じ栄養を2つ使うダブル等も数えて判定) */
function canSpendNutrients(list: readonly Nutrient[]): boolean {
  const pool = nutrientBuffer.slice();
  for (const n of list) {
    const i = pool.indexOf(n);
    if (i === -1) return false;
    pool.splice(i, 1);
  }
  return true;
}
window.canSpendNutrients = canSpendNutrients;

interface NutrientComboPlan {
  kind: 'single' | 'combo' | 'full_course';
  name: string;
  desc: string;
  dmgMult: number;
  primaryNutrient: Nutrient;
  primaryElement: ElementKey;
  nutrientsToSpend: Nutrient[];
  ready: boolean;
  isBalanced: boolean;
  /** バランスボーナス率 (0 / 0.05 / 0.10)。dmgMult には含めず、実行時に上乗せする。 */
  balanceBonusRate?: number;
  // コンボの追加効果(定数表 NUTRIENT_COMBO_TABLE から引き継ぐ。単発・フルコースでは無いこともある)
  id?: string;
  atkBuff?: number;
  defBuff?: number;
  atkDebuff?: number;
  defDebuff?: number;
  healPct?: number;
  cleanse?: boolean;
  turns?: number;
  motionStyle?: 'rush' | 'smash' | 'heal' | 'cleanse' | 'break';
}

function buildSingleNutrientPlan(n: Nutrient, balanced: boolean): NutrientComboPlan {
  const el = NUTRIENT_ALLOUT_ELEMENT[n] || 'fire';
  const def = NUTRIENT_SINGLE_TABLE[n];
  return attachNutritionBalanceBonus({
    kind: 'single',
    name: balanced ? 'バランス総攻撃' : def.name,
    desc: balanced ? 'バランス良好！' : def.desc,
    dmgMult: balanced ? 1.20 : def.dmgMult,
    primaryNutrient: n,
    primaryElement: el,
    nutrientsToSpend: [n],
    ready: true,
    isBalanced: balanced,
    id: balanced ? undefined : def.id,
    atkBuff: balanced ? undefined : def.atkBuff,
    defDebuff: balanced ? undefined : def.defDebuff,
    healPct: balanced ? undefined : def.healPct,
    cleanse: balanced ? undefined : def.cleanse,
    motionStyle: balanced ? undefined : def.motionStyle,
  });
}

function getNutrientComboPlan(): NutrientComboPlan | null {
  const validIndices = selectedNutrientSlotIndices.filter(i => i >= 0 && i < nutrientBuffer.length);
  const isBalancedState = isBalancedNutrition(nutrientBuffer);

  // 1. 未選択: 直近の栄養 (1つ消費)
  if (validIndices.length === 0) {
    const picked = pickAllOutNutrient();
    if (!picked) return null;
    return buildSingleNutrientPlan(picked, isBalancedState);
  }

  // 2. 1つ選択: その栄養で単発 (1つ消費)
  if (validIndices.length === 1) {
    const n = nutrientBuffer[validIndices[0]!]!;
    return buildSingleNutrientPlan(n, isBalancedState);
  }

  // 3. 2つ選択: コンボ (2つ消費)
  if (validIndices.length === 2) {
    const n1 = nutrientBuffer[validIndices[0]!]!;
    const n2 = nutrientBuffer[validIndices[1]!]!;
    const primaryEl = NUTRIENT_ALLOUT_ELEMENT[n1] || 'fire';

    if (n1 === n2) {
      const def = NUTRIENT_COMBO_TABLE['double']!;
      return attachNutritionBalanceBonus({
        kind: 'combo',
        name: `ダブル${NUTRIENT_NAMES[n1]}`,
        desc: def.desc,
        dmgMult: def.dmgMult,
        primaryNutrient: n1,
        primaryElement: primaryEl,
        nutrientsToSpend: [n1, n2],
        ready: def.ready,
        isBalanced: false,
      });
    }

    const key = [n1, n2].sort().join('+');
    const def = NUTRIENT_COMBO_TABLE[key];
    if (def) {
      return attachNutritionBalanceBonus({
        kind: 'combo',
        name: def.name,
        desc: def.desc,
        dmgMult: def.dmgMult,
        primaryNutrient: n1,
        primaryElement: primaryEl,
        nutrientsToSpend: [n1, n2],
        ready: def.ready,
        isBalanced: false,
        atkBuff: def.atkBuff,
        defBuff: def.defBuff,
        atkDebuff: def.atkDebuff,
        defDebuff: def.defDebuff,
        healPct: def.healPct,
        cleanse: def.cleanse,
        turns: def.turns,
        id: def.id,
      });
    }
  }

  // 4. 3つ選択: フルコース (3つ消費)
  if (validIndices.length === 3) {
    const n1 = nutrientBuffer[validIndices[0]!]!;
    const n2 = nutrientBuffer[validIndices[1]!]!;
    const n3 = nutrientBuffer[validIndices[2]!]!;
    const distinct = new Set([n1, n2, n3]);
    const primaryEl = NUTRIENT_ALLOUT_ELEMENT[n1] || 'fire';

    if (distinct.size === 3) {
      const def = NUTRIENT_COMBO_TABLE['full_course']!;
      return attachNutritionBalanceBonus({
        kind: 'full_course',
        name: def.name,
        desc: def.desc,
        dmgMult: def.dmgMult,
        primaryNutrient: n1,
        primaryElement: primaryEl,
        nutrientsToSpend: [n1, n2, n3],
        ready: def.ready,
        isBalanced: true,
        healPct: def.healPct,
        atkDebuff: def.atkDebuff,
        id: def.id,
      });
    }
  }

  return null;
}

/**
 * 空の栄養スロットを押したときの案内。
 * 2026/12/02 追加: 空きスロットは押せない(span・pointer-events: none)だったため、
 * タップがパネルをすり抜けて戦闘画面の「タップでこうげき」に届き、ふつうの攻撃が出ていた。
 * スロット自体をボタンにして、ここでは攻撃せず、栄養の貯め方だけ案内する。
 */
function showEmptyNutritionSlotHint(): void {
  if (typeof window.showToast === 'function') {
    window.showToast('ここには まだ栄養がないよ。食べて 胃袋にためよう！');
  }
}
window.showEmptyNutritionSlotHint = showEmptyNutritionSlotHint;

function toggleNutrientSlotSelection(slotIdx: number): void {
  if (slotIdx < 0 || slotIdx >= nutrientBuffer.length) return;
  const existingIdx = selectedNutrientSlotIndices.indexOf(slotIdx);
  if (existingIdx !== -1) {
    selectedNutrientSlotIndices.splice(existingIdx, 1);
  } else {
    const isBalancedState = isBalancedNutrition(nutrientBuffer);
    const maxSelect = (isBalancedState && nutrientBuffer.length >= 3) ? 3 : 2;
    if (selectedNutrientSlotIndices.length >= maxSelect) {
      selectedNutrientSlotIndices.shift();
    }
    selectedNutrientSlotIndices.push(slotIdx);
  }

  if (selectedNutrientSlotIndices.length > 0) {
    const firstIdx = selectedNutrientSlotIndices[0]!;
    selectedAllOutNutrient = nutrientBuffer[firstIdx] || null;
  } else {
    selectedAllOutNutrient = null;
  }

  if (typeof window.SFX !== 'undefined' && typeof window.SFX.select === 'function') window.SFX.select();
  updateAllOutNutrientUI();
}
window.toggleNutrientSlotSelection = toggleNutrientSlotSelection;
window.getNutrientComboPlan = getNutrientComboPlan;
window.NUTRIENT_COMBO_TABLE = NUTRIENT_COMBO_TABLE;

/** 総攻撃を変える栄養(選んだもの→無ければいちばん最近食べた、効果が実装済みのもの)。無ければ null */
function pickAllOutNutrient(): Nutrient | null {
  if (selectedAllOutNutrient) {
    if (nutrientBuffer.includes(selectedAllOutNutrient) && NUTRIENT_ALLOUT_ELEMENT[selectedAllOutNutrient]) {
      return selectedAllOutNutrient;
    }
    selectedAllOutNutrient = null;
  }
  for (let i = nutrientBuffer.length - 1; i >= 0; i--) {
    const n = nutrientBuffer[i]!;
    if (NUTRIENT_ALLOUT_ELEMENT[n]) return n;
  }
  return null;
}

/** 栄養を1つ使い切る(いちばん新しい同じ栄養から)。使えたら true */
function consumeNutrient(n: Nutrient): boolean {
  const before = assessNutrition(nutrientBuffer);
  const idx = nutrientBuffer.lastIndexOf(n);
  if (idx === -1) return false;
  if (nutritionEchoCharges > 0 && hasNutritionEchoEquipment()) {
    nutritionEchoCharges -= 1;
    nutritionChangeNote = '装備「栄養の余韻」で 栄養がのこった！';
    announceNutritionTransition(before, before);
    updateNutritionStatusUI();
    updateAllOutNutrientUI();
    return true;
  }
  nutrientBuffer.splice(idx, 1);
  // 2026/11/19 修正: 使ったあとはスロット番号がずれる。以前は選択(番号)が残っていたため、
  // 次の特殊必殺技で「ちがう栄養を選んだ状態」になったり、選択が空振りして ふつうの攻撃扱いになっていた。
  clearNutrientSelection();
  const after = assessNutrition(nutrientBuffer);
  setNutritionChangeNote(before, after);
  announceNutritionTransition(before, after);
  updateNutritionStatusUI();
  updateAllOutNutrientUI();
  return true;
}

/** 戦闘中の栄養パネルから、総攻撃に使う栄養を選ぶ(同じものをもう一度押すと解除=いちばん新しい栄養に戻る) */
function selectAllOutNutrient(n: string | null): void {
  if (!n) {
    selectedNutrientSlotIndices = [];
    selectedAllOutNutrient = null;
    updateAllOutNutrientUI();
    return;
  }
  const nutrient = NUTRIENT_IDS.includes(n as Nutrient) ? (n as Nutrient) : null;
  if (!nutrient || !nutrientBuffer.includes(nutrient)) return;
  const idx = nutrientBuffer.lastIndexOf(nutrient);
  if (idx !== -1) {
    toggleNutrientSlotSelection(idx);
  }
}
window.selectAllOutNutrient = selectAllOutNutrient;
window.pickAllOutNutrient = pickAllOutNutrient; // 2026/12/04 追加(段階1・案2): 誘導実習の発動判定で使う

// 栄養の余韻 (装備効果) の残り回数。島へ戻るときに resetActiveBattleNutrient で戻す。
let nutritionEchoCharges = 1;

function hasNutritionEchoEquipment(): boolean {
  return typeof playerEquipInventory !== 'undefined'
    && playerEquipInventory.some((item: EquipItemLike) => item.equippedTo && item.specialEffect === 'nutritionEcho');
}

function resetActiveBattleNutrient(): void {
  nutritionEchoCharges = 1;
  updateAllOutNutrientUI();
}

window.resetActiveBattleNutrient = resetActiveBattleNutrient;

/* ---------------------------------------------------------
   食べた仲間による、主人公の永続強化 (2026/10/15 追加)
   仲間を食べると、その仲間の食材カテゴリに応じて主人公が永続的に強くなる(魚は対象外)。
     肉 → こうげき / 魚介 → HP / 果物 → すばやさ / 乳製品・菓子 → MP
   ・1回の上昇は(こうげき+1・HP+3・すばやさ+1・MP+2)を基本に、食べた仲間のレベルで最大1.5倍
   ・種類ごとに上限あり(EAT_BONUS_CAP)。上限に達したら、それ以上は伸びない
   ・消費期限切れ(食中毒の抽選に入る状態)で食べたときは強化なし(栄養と同じ扱い)
   ・食材カテゴリが未登録の仲間(パン系など)は、いまは強化なし(後で決める)
   ・こうげき/HP/MPは主人公の数値そのものに足す(セーブ済み)。すばやさだけは専用の値が
     無いので getSpeed(battle-scene.ts)が eatenBonus.spd を足す。eatenBonus は上限管理と表示用
--------------------------------------------------------- */
type EatStat = 'atk' | 'hp' | 'spd' | 'mp';
const EAT_STAT_IDS: EatStat[] = ['atk', 'hp', 'spd', 'mp'];
const EAT_STAT_NAMES: Record<EatStat, string> = { atk: 'こうげき', hp: 'HP', spd: 'すばやさ', mp: 'MP' };
const EAT_BONUS_BASE: Record<EatStat, number> = { atk: 1, hp: 3, spd: 1, mp: 2 };
const EAT_BONUS_CAP: Record<EatStat, number> = { atk: 15, hp: 45, spd: 10, mp: 30 };
const EAT_BONUS_MAX_MULT = 1.5;
/** これまでに食べた仲間から受けた強化の合計(中身は書き換えるだけ。作り直さない) */
const eatenBonus: Record<EatStat, number> = { atk: 0, hp: 0, spd: 0, mp: 0 };

/** 食べた仲間が、主人公のどの数値を伸ばすか。対象外(カテゴリ未登録・パン系)は null */
function getEatStatOfFighter(fighter: Fighter): EatStat | null {
  const cat = (typeof getFoodCategory === 'function') ? getFoodCategory(fighter) : null;
  if (cat === FOOD_CATEGORY.MEAT) return 'atk';
  if (cat === FOOD_CATEGORY.SEAFOOD) return 'hp';
  if (cat === FOOD_CATEGORY.FRUIT) return 'spd';
  if (cat === FOOD_CATEGORY.DAIRY) return 'mp';
  return null;
}

/** この仲間を食べたときの上昇量(レベルで1.0〜1.5倍、上限までの残りで頭打ち) */
function calcEatBonusGain(stat: EatStat, fighter: Fighter): number {
  const lv = Math.max(1, fighter.level || 1);
  const evolveLv = (typeof EVOLVE_LEVEL === 'number') ? EVOLVE_LEVEL : 30;
  const mult = 1 + (EAT_BONUS_MAX_MULT - 1) * Math.min(1, (lv - 1) / Math.max(1, evolveLv - 1));
  // 2026/11/04 追加: 鮮度で食べたときの強さが変わる(新鮮=満額 / 食べ頃=1.5倍 / もうすぐ期限=85% / 賞味期限切れ=半分)。最低でも+1は入る
  const want = Math.max(1, Math.round(EAT_BONUS_BASE[stat] * mult * getEatMultOfFighter(fighter)));
  return Math.max(0, Math.min(want, EAT_BONUS_CAP[stat] - eatenBonus[stat]));
}

/** 食べた仲間のぶん、主人公を強くする。結果を返す(対象外は null、上限で0なら gain=0) */
function grantEatenStatBonus(fighter: Fighter): { stat: EatStat; gain: number } | null {
  const stat = getEatStatOfFighter(fighter);
  if (!stat) return null;
  const gain = calcEatBonusGain(stat, fighter);
  if (gain <= 0) return { stat, gain: 0 };
  const before = stat === 'atk' ? TRAINER.atk : stat === 'hp' ? TRAINER.maxHp : stat === 'mp' ? TRAINER.maxMp : (typeof TRAINER.spd === 'number' ? TRAINER.spd : 0);
  eatenBonus[stat] += gain;
  if (stat === 'atk') {
    TRAINER.atk += gain;
  } else if (stat === 'hp') {
    TRAINER.maxHp += gain;
    TRAINER.hp += gain;
  } else if (stat === 'spd') {
    TRAINER.spd = (TRAINER.spd || 0) + gain;
  } else if (stat === 'mp') {
    TRAINER.maxMp = (TRAINER.maxMp || 0) + gain;
    TRAINER.mp = (TRAINER.mp || 0) + gain;
  }
  const after = stat === 'atk' ? TRAINER.atk : stat === 'hp' ? TRAINER.maxHp : stat === 'mp' ? TRAINER.maxMp : before + gain;
  if (typeof window.showStatChangeOverlay === 'function') {
    window.showStatChangeOverlay('食べた力が 身についた！', [{ label: `あなたの ${EAT_STAT_NAMES[stat]}`, before, after, gain }], 'eat');
  }
  return { stat, gain };
}

/** セーブから復元(知らない値・壊れた値は0に。上限を超えていたら上限に収める) */
function restoreEatenBonus(raw: unknown): void {
  const src = (raw && typeof raw === 'object') ? raw as Record<string, unknown> : {};
  for (const s of EAT_STAT_IDS) {
    const v = Number(src[s]);
    eatenBonus[s] = Number.isFinite(v) ? Math.max(0, Math.min(EAT_BONUS_CAP[s], Math.floor(v))) : 0;
  }
}

/** 食べた時のトーストに添える一言(強化なしの仲間は空) */
function getEatenBonusToastNote(r: { stat: EatStat; gain: number } | null): string {
  if (!r) return '';
  const name = EAT_STAT_NAMES[r.stat];
  if (r.gain <= 0) {
    return `<br><span style="font-size:var(--fs-xs); color:var(--gold);">あなたの ${name}は これいじょう のびないよ(さいだい)</span>`;
  }
  return `<br><span style="font-size:var(--fs-xs); color:var(--green);">あなたの ${name}が +${r.gain}！(たべたぶん ${eatenBonus[r.stat]}/${EAT_BONUS_CAP[r.stat]})</span>`;
}

/** 食べた時のトーストに添える一言。総攻撃が変わる栄養のときだけ出す(効果の無い栄養は静かに記録するだけ) */
function getNutrientToastNote(n: Nutrient): string {
  const el = NUTRIENT_ALLOUT_ELEMENT[n];
  if (!el) return '';
  return `<br><span style="font-size:var(--fs-xs); color:var(--gold);">${NUTRIENT_NAMES[n]}を とりこんだ！ ${NUTRIENT_ROLE_TEXT[n]}になるよ</span>`;
}

/**
 * 栄養パネルまわりの表示を更新する。
 * 2026/11/19 変更: コマンドの「総攻撃」ボタンは いつでも ふつうの総攻撃なので、栄養の属性バッジは出さない
 * (出すと「このボタンが特殊になる」と勘違いしやすかった)。また、このボタンを disabled にすることもしない
 * (以前は準備中コンボを選ぶと、ふつうの総攻撃まで押せなくなっていた)。
 * 特殊必殺技の中身は、右の「胃袋の栄養」パネルの特殊必殺技ボタンに表示する。
 */
function updateAllOutNutrientUI(): void {
  updateNutritionStatusUI();
  const badge = document.getElementById('all-out-nutrient');
  if (badge) {
    badge.style.display = 'none';
    badge.textContent = '';
    badge.title = '';
  }
  const plan = getNutrientComboPlan();
  if (!plan) return;
  if (!plan.ready) {
    nutritionChangeNote = `「${plan.name}」は じゅんびちゅう だよ（ほかの組み合わせを えらんでね）`;
  }
  // 2026/11/19 整理: コンボの説明はパネル内の説明行に出すので、下のメモ行では繰り返さない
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
// 2026/12/16 修正(モーション点検ループ17): 揺れ500msを実時間の期限で
// 持っていたため、縦持ち・タブ非表示の間に消費され横に戻すと揺れが
// 消えていた。保留タイマーで消す形にし、見える時間500msは不変。
let foodPoisonShakeActive = false;
let foodPoisonShakeTimer: { cancel: () => void } | null = null;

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
  const meal = (typeof window !== 'undefined') ? (window as any).cookingBuff : null;
  const resist = meal && typeof meal.poisonResist === 'number' ? meal.poisonResist : 0;
  const effectiveChance = cfg.chance * (resist >= 1 ? 0 : (resist > 0 ? 1 - resist : 1));
  if (Math.random() >= effectiveChance) return; // 抽選の結果セーフ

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
  // 2026/12/16 追加(期限モーション): 発動の瞬間は主人公がおなかを抱えて震える。
  // 数値・判定は不変で、見た目だけ。reduced-motionはモーション側で振幅を抑える。
  if (typeof window.triggerFoodPoisonSufferMotion === 'function') {
    window.triggerFoodPoisonSufferMotion(1600);
  }
  // 2026/08/02 修正: 原因(食べた個体名)を名指しすることで、潜伏期間があっても
  // 「なぜ今このデバフが来たのか」をプレイヤーが追えるようにする
  const causeText = causeName ? `${causeName}を 食べたときの` : '';
  showToast(`……なんだか おなかの ようすが おかしい……！(${causeText}${cfg.label}の 食中毒かも) 戦闘では コマンドが ランダムになり、3ターン以内に 勝てないと ゲームオーバー！ 島へ戻れば 治るよ`);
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
    const battleRounds = (typeof window !== 'undefined' && typeof (window as any).foodPoisonBattleRoundsLeft === 'number')
      ? (window as any).foodPoisonBattleRoundsLeft : null;
    labelEl.textContent = battleRounds !== null
      ? `${causeText}食中毒中… コマンドがランダム！ あと${battleRounds}ターンで勝てないとゲームオーバー`
      : `${causeText}食中毒中… のこり${activeFoodPoison.ticksLeft}回（戦闘は3ターン以内に勝つこと）`;
  }
}
window.updateFoodPoisonBadge = updateFoodPoisonBadge;

/** ステージを出て島に戻った時に呼ぶ。効果はそのステージ限定なので打ち切る */
function clearActiveFoodPoison(): void {
  activeFoodPoison = null;
  foodPoisonShakeActive = false;
  if (foodPoisonShakeTimer) { foodPoisonShakeTimer.cancel(); foodPoisonShakeTimer = null; }
  foodPoisonTickAccumMs = 0;
  window.foodPoisonRewardMult = 1;
  (window as any).foodPoisonBattleRoundsLeft = null;
  updateFoodPoisonBadge();
}
window.clearActiveFoodPoison = clearActiveFoodPoison;

/** 2026/12/16 追加: 食中毒が発動中か(戦闘のコマンドランダム化・3ターン判定用) */
function isFoodPoisonActive(): boolean { return !!activeFoodPoison; }
window.isFoodPoisonActive = isFoodPoisonActive;

/**
 * 2026/12/16 追加(既定案承認): にげる・リタイアで抜けた戦闘の残りターンは
 * 次の戦闘へ持ち越す(逃げて制限をリセットできない)。勝った戦闘では
 * 持ち越さず、次の戦闘は改めて3ターン。薬は足さず、島帰還が逃げ道。
 */
function getFoodPoisonCarryRounds(): number | null {
  return activeFoodPoison && typeof activeFoodPoison.battleRoundsLeft === 'number'
    ? activeFoodPoison.battleRoundsLeft : null;
}
window.getFoodPoisonCarryRounds = getFoodPoisonCarryRounds;
function setFoodPoisonCarryRounds(rounds: number | null): void {
  if (activeFoodPoison) activeFoodPoison.battleRoundsLeft = rounds;
}
window.setFoodPoisonCarryRounds = setFoodPoisonCarryRounds;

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
  // 2026/12/10 修正(設定の効き点検): 食中毒で減ったHPがパーティ表示に反映されていなかった
  if (typeof updatePartyPanel === 'function') updatePartyPanel();
  showToast(`おなかが いたい……食中毒で HPが ${dmg} へった`);
  // ティックのたびに短く苦しむ(画面揺れ・操作の乱れは従来どおり)
  if (typeof window.triggerFoodPoisonSufferMotion === 'function') {
    window.triggerFoodPoisonSufferMotion(1100);
  }
  const poisonBadgeEl = (typeof document !== 'undefined') ? document.getElementById('food-poison-badge') : null;
  if (poisonBadgeEl) {
    poisonBadgeEl.classList.remove('poison-pulse');
    void poisonBadgeEl.offsetWidth;
    poisonBadgeEl.classList.add('poison-pulse');
  }

  if (activeFoodPoison.screenShake) {
    foodPoisonShakeActive = true;
    if (foodPoisonShakeTimer) foodPoisonShakeTimer.cancel();
    foodPoisonShakeTimer = scheduleStomachHeldTimeout(() => {
      foodPoisonShakeActive = false;
      foodPoisonShakeTimer = null;
    }, 500);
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
  if (!foodPoisonShakeActive) return { dx, dz };
  const jitter = 0.6;
  return {
    dx: dx + (Math.random() - 0.5) * jitter,
    dz: dz + (Math.random() - 0.5) * jitter,
  };
}
window.applyFoodPoisonMovementJitter = applyFoodPoisonMovementJitter;

/** カメラ/画面ゆれ量(main.jsのカメラ更新箇所から参照する用) */
function getFoodPoisonShakeOffset(): { x: number; y: number } {
  if (!foodPoisonShakeActive) return { x: 0, y: 0 };
  // 2026/12/16 修正(期限モーション): トロッコの揺れ等と同じく「画面のゆれ」設定に
  // 連動していなかった。設定で揺れを切っている人・reduced-motionでは揺らさない。
  const shakeScale = (typeof window.getScreenShakeScale === 'function') ? window.getScreenShakeScale() : 1;
  const t = 0.35 * shakeScale;
  return { x: (Math.random() - 0.5) * t, y: (Math.random() - 0.5) * t };
}
window.getFoodPoisonShakeOffset = getFoodPoisonShakeOffset;

// 報酬減少の初期値(食中毒が発動していない間は1倍=減少なし)
window.foodPoisonRewardMult = 1;

/* ---------------------------------------------------------
   非常食(桜餅の救済措置): ボックス・胃袋の両方が空の時だけ
--------------------------------------------------------- */
// 2026/12/09 変更: クールダウン制(1時間に1回・無料)を廃止し、300コイン制にした。
// 待ち時間で詰む事故はなくなり、代わりにコインが対価になる。同日さらに借金制へ変更:
// 常に300コイン全額を引く。所持金が足りなければマイナス(ツケ)になり、借金に上限は
// 付けない(救済が詰まらない形を最優先する)。マイナスの所持金はセーブ往復でも保持する
// (save.ts の coins 復元で 0 クランプしない)。店などの購入は coins < 価格 で弾く形の
// ため、借金中は自動的に買えなくなる(借金は非常食の救済だけに閉じる)。
/** 非常食の値段(コイン)。config.ts の EMERGENCY_FOOD_PRICE を参照する */
function getEmergencyFoodPrice(): number {
  return (typeof EMERGENCY_FOOD_PRICE === 'number' && EMERGENCY_FOOD_PRICE > 0) ? EMERGENCY_FOOD_PRICE : 300;
}

/**
 * ボックス内に「食べられる」仲間がいるかを判定する (2026/08/17 追加)。
 * 桜餅やタケオなど食べられない仲間のみの場合は false を返す。
 */
function hasEdibleMonsterInBox(): boolean {
  if (typeof box === 'undefined' || !Array.isArray(box) || box.length === 0) return false;
  return box.some((f: Fighter) => {
    if (!f) return false;
    if (f.isSweetPotatoAlly || f.isTakeoAlly) return false;
    const name = f.typeName || f.name || (f.typeRef && f.typeRef.name);
    return name !== '桜餅' && name !== 'タケオ';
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
    return '胃袋が空っぽ……「もちもの」の「れいぞうこ（ボックス）」から仲間を食べて回復しよう！';
  }

  // 2. 非常食(300コイン。借金制なので足りなくても全額引いてツケになる)
  // 2026/12/09 変更: 魚は胃袋を回復しなくなったため、魚・釣りへの案内は外した。
  // 胃袋の回復手段は「冷蔵庫の仲間を食べる」と「非常食」の2つだけ。
  const currentCoins = Number(typeof coins !== 'undefined' ? coins : 0);
  const price = getEmergencyFoodPrice();
  if (currentCoins >= price) {
    return `胃袋が空っぽ……桜餅の非常食（${price}コイン）で満たそう！`;
  }
  return `胃袋が空っぽ……クイズでコインを集めるか、桜餅の非常食（${price}コイン。足りない分はツケになるよ）で満たそう！`;
}
window.getStomachDepletedHelpMessage = getStomachDepletedHelpMessage;

/** ボックス内の「食べられる」仲間の一覧(桜餅・タケオを除く) */
function getEdibleBoxMonsters(): Fighter[] {
  if (typeof box === 'undefined' || !Array.isArray(box)) return [];
  return box.filter((f: Fighter) => {
    if (!f) return false;
    if (f.isSweetPotatoAlly || f.isTakeoAlly) return false;
    const name = f.typeName || f.name || (f.typeRef && f.typeRef.name);
    return name !== '桜餅' && name !== 'タケオ';
  });
}

/**
 * 非常食を渡す本体。支払い(全額引き)・胃袋回復・桜餅の会話まで行う。
 * 2026/12/09 変更: クールダウン制を廃止し、EMERGENCY_FOOD_PRICE(300コイン)制にした。
 * 同日さらに借金制へ変更: 常に全額を引く。所持金が足りなければマイナス(ツケ)になり、
 * 借金に上限は付けない(救済が詰まらない形)。稼いだコインで自然に返済されていく。
 */
function grantEmergencyFood(): void {
  const price = getEmergencyFoodPrice();
  const beforeCoins = (typeof coins === 'number' && Number.isFinite(coins)) ? Math.floor(coins) : 0;
  if (typeof coins !== 'undefined') {
    coins -= price;
    if (typeof updateCurrencyUI === 'function') updateCurrencyUI();
  }
  const afterCoins = beforeCoins - price;

  if (typeof stamina !== 'undefined') {
    stamina = Math.min(MAX_STAMINA, stamina + EMERGENCY_FOOD_RESTORE);
  }
  if (typeof updateStaminaUI === 'function') updateStaminaUI();
  if (typeof saveGame === 'function') saveGame(false);

  const priceLine = afterCoins >= 0
    ? `非常食をあげるよ。${price}コインね！`
    : `非常食は${price}コインなんだけど……今の所持金だと足りないね。足りない分はツケにしておくよ(借金${-afterCoins}コイン)。稼いだら返してね！`;
  // 2026/12/14 修正(リリース前点検): ボックスに食べられる仲間がいて非常食を選んだ
  // 場合も「ボックスも からっぽかぁ」と言っていたため、状況で言い分ける。
  const boxEmpty = getEdibleBoxMonsters().length === 0;
  const lines = [
    { name: '桜餅', text: boxEmpty
      ? 'あれ、おなかペコペコみたいだね……ボックスも からっぽかぁ。'
      : 'あれ、おなかペコペコみたいだね……非常食にしよっか。' },
    { name: '桜餅', text: priceLine },
    { name: '桜餅', expression: 'angry', text: '……次はちゃんと 食べ物を確保してね？' },
  ];
  const toastText = `非常食で 胃袋がすこし回復した！(-${price}コイン、所持金 ${afterCoins}コイン${afterCoins < 0 ? '・ツケ中' : ''})` + ' もう一度「出発する」を押してね';
  if (typeof showDialogue === 'function') {
    showDialogue(lines, () => showToast(toastText));
  } else {
    showToast(`桜餅が 非常食をくれた！${toastText}`);
  }
}

// 胃袋0の案内フローが進行中かどうか(出発ボタンの連打で確認が重ならないようにする)
let stomachEmptyGuidanceOpen = false;

/**
 * 出発しようとしたが胃袋が空だった時に呼ぶ入口。
 * 2026/12/09 変更: 払う前に「はい/いいえ」で選ばせる形にした。
 * ・冷蔵庫(ボックス)に食べられる仲間がいる場合: まず「食べて満たす？」と聞き、
 *   はいならボックス画面を開いて「たべる」へ導入する。いいえなら非常食の確認へ進む。
 * ・ボックスが空の場合: 非常食の購入確認(300コイン全額引き。不足時はツケになる旨と
 *   支払い後の所持金を出す)へ進む。
 * どちらも「いいえ」のときは、現在の状況に合った詰み案内を出す。
 * @returns {boolean} 案内を開始した(=出発を止めて確認を出した)ならtrue
 */
function startStomachEmptyGuidance(): boolean {
  if (stomachEmptyGuidanceOpen) return true; // すでに案内中。重ねて開かない
  if (typeof openConfirmDialog !== 'function') return false; // 確認UIが無い環境では従来の案内文へ
  if (typeof dialogueOpen !== 'undefined' && dialogueOpen) return false; // 会話中は重ねない

  const price = getEmergencyFoodPrice();
  const haveCoins = (typeof coins === 'number' && Number.isFinite(coins)) ? Math.floor(coins) : 0;
  const edibles = getEdibleBoxMonsters();

  const askEmergencyFood = (): void => {
    const afterCoins = haveCoins - price;
    // 2026/12/19 追加(迷宮厳し目点検): ツケが増えると薬が買えず全滅を繰り返す悪循環に
    // 入るため、胃袋を使わずコインを稼げる場所をその場で伝える(値段・借金制は不変)。
    const message = `桜餅の非常食を ${price}コインで買う？(胃袋+${EMERGENCY_FOOD_RESTORE})(所持金 ${haveCoins}コイン → ${afterCoins}コイン${afterCoins < 0 ? '。足りない分はツケになるよ。借金が増えると、きずぐすりのツケも上限で買えなくなるよ。島のクイズや学びの回廊でもコインを稼げるよ' : ''})`;
    const opened = openConfirmDialog({
      id: 'emergency-food-buy',
      message,
      yesLabel: 'はい',
      noLabel: 'いいえ',
      initialFocus: 'no',
      keyboardFollowsFocus: true, // 2026/12/10 誤タップ点検: 取り返しのつかない確認は「やめる」側を初期選択にし、決定キーもフォーカス側を実行する
      onYes: () => { stomachEmptyGuidanceOpen = false; grantEmergencyFood(); },
      onNo: () => {
        stomachEmptyGuidanceOpen = false;
        showToast(getStomachDepletedHelpMessage());
        if (typeof SFX !== 'undefined' && typeof SFX.cancel === 'function') SFX.cancel();
      },
    });
    if (!opened) {
      stomachEmptyGuidanceOpen = false;
      // 2026/12/09 夜間点検で修正: 別の確認ダイアログが開いていて開けなかったとき、
      // 出発だけ止まって無反応になっていた。詰み案内をトーストで出す。
      showToast(getStomachDepletedHelpMessage());
    }
  };

  stomachEmptyGuidanceOpen = true;
  if (edibles.length > 0) {
    const first = edibles[0]!;
    const firstName = first.typeName || first.name || (first.typeRef && first.typeRef.name) || '仲間';
    const who = edibles.length > 1 ? `${firstName}たち（${edibles.length}体）` : firstName;
    const opened = openConfirmDialog({
      id: 'stomach-empty-eat-guide',
      message: `れいぞうこに${who}がいるよ。食べて胃袋を満たす？`,
      yesLabel: 'はい',
      noLabel: 'いいえ',
      onYes: () => {
        stomachEmptyGuidanceOpen = false;
        if (typeof window.openBoxEatGuide === 'function') window.openBoxEatGuide();
        else showToast('「なかま」の「ボックス」から仲間を食べて回復しよう！');
      },
      onNo: () => { askEmergencyFood(); },
    });
    if (!opened) { stomachEmptyGuidanceOpen = false; return false; }
  } else {
    askEmergencyFood();
  }
  return true;
}
window.startStomachEmptyGuidance = startStomachEmptyGuidance;
