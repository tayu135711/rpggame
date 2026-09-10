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
const eatConfirmDescEl   = document.getElementById('eat-confirm-desc') as HTMLElement;
const eatConfirmSkipRow  = document.getElementById('eat-confirm-skip-label') as HTMLElement | null;
const eatConfirmSkipBox  = document.getElementById('eat-confirm-skip-today') as HTMLInputElement | null;
const btnEatYes = document.getElementById('btn-eat-yes');
const btnEatNo  = document.getElementById('btn-eat-no');

let eatConfirmOpen: boolean  = false;
let eatConfirmIndex: number = -1;

/** ボックスの「🍽」ボタンから呼ばれるエントリーポイント */
// 2026/08/05 追加: 「1時間に3回まで」の食事回数制限。胃袋(スタミナ)の残量とは別に、
// 現実1時間(HOUR_MS)ごとにリセットされる独立したカウンタ。
// 胃袋に余裕があっても、3回食べたらそれ以上は食べられない(現実の食事回数に寄せた仕様)。
let dailyEatCount: number = 0;
let dailyEatWindowStart: number = Date.now();
const DAILY_EAT_LIMIT = 3;

/** 1時間経過していたら食事回数カウンタをリセットする */
function checkDailyEatReset(): void {
  if (Date.now() - dailyEatWindowStart >= HOUR_MS) {
    dailyEatCount = 0;
    dailyEatWindowStart = Date.now();
  }
}

/**
 * 「食事」回数バッジを更新する (2026/08/14 追加)。
 * 上限に達するまでユーザーに何も知らせていなかった不親切さを解消するため、
 * フィールド・島マップそれぞれの常設バッジに残り回数を表示する。
 */
function updateMealCountBadge(): void {
  checkDailyEatReset();
  const remaining = Math.max(0, DAILY_EAT_LIMIT - dailyEatCount);
  const text = `${remaining}/${DAILY_EAT_LIMIT}`;
  const fieldEl  = document.getElementById('meal-count');
  const islandEl = document.getElementById('meal-count-island');
  if (fieldEl)  fieldEl.textContent  = text;
  if (islandEl) islandEl.textContent = text;
  const fieldBadge  = document.getElementById('meal-count-badge');
  const islandBadge = document.getElementById('meal-count-island')?.closest('.currency-badge');
  if (fieldBadge)  fieldBadge.classList.toggle('low', remaining <= 0);
  if (islandBadge) islandBadge.classList.toggle('low', remaining <= 0);
}
window.updateMealCountBadge = updateMealCountBadge;
updateMealCountBadge();

function requestEatFromBox(index: number): void {
  const fighter: Fighter = box[index]!;
  if (!fighter) return;

  // スイートポテト/タケオは食料ではなく、物語上の仲間キャラクター。ボックスに
  // 入っていても「食べる」操作そのものを出さない/直接呼ばれても拒否する。
  // (2026/09/10 修正: タケオの除外が漏れており、パーティ満員時にボックスへ避難した
  //  タケオが「たべる」ボタンから実際に食べられてしまうバグがあった)
  if (fighter.isSweetPotatoAlly || fighter.typeRef?.name === 'スイートポテト'
      || fighter.isTakeoAlly || fighter.typeRef?.name === 'タケオ') {
    showToast('スイートポテトや タケオは 食べられない なかまだよ');
    return;
  }

  // 2026/08/05 追加: 1時間に3回の食事回数制限。胃袋に余裕があっても、これ以上は食べさせない
  // 2026/08/11 修正: 「また明日」という表現が、実際のリセット条件(現実1時間経過)と
  // 食い違っていて分かりにくかったため、実際に何分待てば良いかを表示するようにした。
  // 2026/08/14 再有効化: 上限に達するまで何も知らせない不親切さを、常設バッジ+確認
  // ダイアログの残り回数表示(updateMealCountBadge/openEatConfirm)で解消した上で復活。
  checkDailyEatReset();
  if (dailyEatCount >= DAILY_EAT_LIMIT) {
    const remainMs  = Math.max(0, HOUR_MS - (Date.now() - dailyEatWindowStart));
    const remainMin = Math.max(1, Math.ceil(remainMs / 60000));
    showToast(`食事は1時間に${DAILY_EAT_LIMIT}回までだよ。あと約${remainMin}分で また食べられるようになるよ`);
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

/** 釣った魚を食べる。魚は仲間モンスターと違い、鮮度・食中毒判定の対象外。 */
function requestEatFish(): void {
  const count = Math.max(0, Number(typeof fishFoodCount !== 'undefined' ? fishFoodCount : 0));
  if (count <= 0) {
    showToast('食べられる魚が ないよ。島の釣り場で つってみよう！');
    return;
  }
  checkDailyEatReset();
  if (dailyEatCount >= DAILY_EAT_LIMIT) {
    const remainMin = Math.max(1, Math.ceil((HOUR_MS - (Date.now() - dailyEatWindowStart)) / 60000));
    showToast(`食事は1時間に${DAILY_EAT_LIMIT}回までだよ。あと約${remainMin}分で また食べられるよ`);
    return;
  }
  if (typeof stamina !== 'undefined' && stamina >= MAX_STAMINA) {
    showToast('もう おなかいっぱいで 魚を食べられないよ');
    return;
  }
  fishFoodCount -= 1;
  window.fishFoodCount = fishFoodCount;
  dailyEatCount += 1;
  updateMealCountBadge();
  if (typeof stamina !== 'undefined') stamina = Math.min(MAX_STAMINA, stamina + STOMACH_EAT_RESTORE);
  if (typeof updateStaminaUI === 'function') updateStaminaUI();
  if (typeof updateFishUI === 'function') updateFishUI();
  if (typeof SFX !== 'undefined' && typeof SFX.eat === 'function') SFX.eat();
  showToast('<span style="color:var(--green);">魚を むしゃむしゃ……食べた！胃袋がすこし回復した</span>');
  if (typeof updateInventoryUI === 'function') updateInventoryUI();
  if (typeof saveGame === 'function') saveGame(false);
}
window.requestEatFish = requestEatFish;

function openEatConfirm(index: number, status: FreshnessStatus, forceConfirm: boolean): void {
  const fighter: Fighter = box[index]!;
  if (!fighter) return;
  eatConfirmOpen  = true;
  eatConfirmIndex = index;

  eatConfirmTitleEl.textContent = `${fighter.name} を 食べますか？`;
  if (status === FRESHNESS_STATUS.SPOILED) {
    eatConfirmDescEl.textContent = 'あれ、なんだか においが……ほんとうに 食べて だいじょうぶ？';
  } else if (status === FRESHNESS_STATUS.EXPIRED) {
    eatConfirmDescEl.textContent = 'すこし 時間が たっているみたい……一度食べると もとにはもどせません';
  } else {
    eatConfirmDescEl.textContent = '一度食べると、もとにはもどせません';
  }

  // 消費期限切れの時だけ「今日はもう表示しない」を隠す(=毎回必ず聞く安全弁)
  if (eatConfirmSkipRow) eatConfirmSkipRow.style.display = forceConfirm ? 'none' : 'flex';
  if (eatConfirmSkipBox) eatConfirmSkipBox.checked = false;

  // 2026/08/14 追加: 食べる前に残り回数がひと目でわかるようにする
  checkDailyEatReset();
  const mealCountEl = document.getElementById('eat-confirm-meal-count');
  if (mealCountEl) {
    const remaining = Math.max(0, DAILY_EAT_LIMIT - dailyEatCount);
    mealCountEl.textContent = `食事: 残り ${remaining}/${DAILY_EAT_LIMIT}回`;
  }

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
  if (fighter.isSweetPotatoAlly || fighter.typeRef?.name === 'スイートポテト'
      || fighter.isTakeoAlly || fighter.typeRef?.name === 'タケオ') {
    showToast('スイートポテトや タケオは 食べられない なかまだよ');
    return;
  }

  // 2026/08/02 追加: 食中毒に「当たったかどうか」とは無関係に、鮮度が落ちた個体を
  // 食べた瞬間は一律で不穏な前兆トーストを出す。結果が見えないまま少しドキドキさせるための演出で、
  // 実際に食中毒が発動するかどうかの抽選(rollFoodPoisonSecretly)には一切影響しない。
  const freshnessStatus = (typeof getFreshnessStatus === 'function') ? getFreshnessStatus(fighter) : FRESHNESS_STATUS.FRESH;
  const isSuspicious = freshnessStatus !== FRESHNESS_STATUS.FRESH;
  const fighterName = fighter.name;

  // 食中毒判定は「食べた瞬間」に内部で確定させる(結果は見せない)
  rollFoodPoisonSecretly(fighter);

  // 2026/08/05 追加: 1日の食事回数カウンタを進める
  checkDailyEatReset();
  dailyEatCount++;
  updateMealCountBadge();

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
      const warnColor = (freshnessStatus === FRESHNESS_STATUS.SPOILED) ? 'var(--red)' : '#e0a83a';
      showToast(`<span style="color:${warnColor};">……なんだか ちょっと へんな においが した きがする……</span>`);
      clearTimeout(eatWithTimers._toastTimer);
      eatWithTimers._toastTimer = setTimeout(() => {
        showToast(`${fighterName}を むしゃむしゃ……食べた！胃袋がすこし回復した`);
      }, 900);
    } else {
      showToast(`<span style="color:var(--green);">${fighterName}を むしゃむしゃ……食べた！新鮮で安心、胃袋がすこし回復した</span>`);
    }
  }, 1200);

  if (typeof renderBoxRoster === 'function') renderBoxRoster();
  if (typeof saveGame === 'function') saveGame(false);
}

/* ---------------------------------------------------------
   食中毒: 判定 (食べた瞬間) と 発動 (次の出発タイミング)
--------------------------------------------------------- */
// 発動待ちの食中毒キュー。{ severityKey, delayRemaining } の配列
let pendingFoodPoisons: PendingFoodPoison[] = [];
// 現在フィールドで進行中の食中毒(1件だけ。探索ステージをまたいで残らない)
let activeFoodPoison: ActiveFoodPoison | null = null;
let foodPoisonTickAccumMs: number = 0;
let foodPoisonShakeUntil: number  = 0;

/** 食べた瞬間に呼ぶ。安全/食中毒を内部でこっそり決めてキューに積む(プレイヤーには見せない) */
function rollFoodPoisonSecretly(fighter: Fighter): void {
  const status = (typeof getFreshnessStatus === 'function') ? getFreshnessStatus(fighter) : FRESHNESS_STATUS.FRESH;
  if (status === FRESHNESS_STATUS.FRESH) return; // 新鮮なものを食べた場合は安全

  const severityKey = (status === FRESHNESS_STATUS.SPOILED) ? 'SPOILED' : 'EXPIRED';
  const cfg = FOOD_POISON_CONFIG[severityKey];
  if (Math.random() >= cfg.chance) return; // 抽選の結果セーフ

  pendingFoodPoisons.push({
    severityKey,
    // 2026/08/02 追加: 発動時に「何を食べたせいか」を名指しできるように、食べた個体の名前も控えておく
    // (原因と罰の結びつきが、潜伏期間のせいで弱くなりすぎるのを防ぐための対応)
    name: fighter.name,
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
// 詰み事故が起こり得た。DAILY_EAT_LIMITのリセットと同じ考え方で、実時間クールダウン
// (EMERGENCY_FOOD_COOLDOWN_MS = ゲーム内1日ぶん)に統一する。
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
    if (f.isSweetPotatoAlly || f.isTakeoAlly) return false;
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
  const fishFood = Number(typeof fishFoodCount !== 'undefined' ? fishFoodCount : 0);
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
  const shopStage = typeof STAGES !== 'undefined' ? STAGES.find(s => s.no === 2) : null;
  const shopUnlocked = !shopStage || shopStage.unlocked;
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
