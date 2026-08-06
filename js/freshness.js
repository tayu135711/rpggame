/* =========================================================
   freshness.js — 鮮度システム (賞味期限・消費期限) (2026/08/01 追加)
   依存: config.js (FRESHNESS_TABLE, FRESHNESS_STATUS, HOUR_MS/DAY_MS等), party.js (party/box)
   読み込み順: config.js → ... → party.js → freshness.js → island.js → save.js → battle-*.js → main.js

   仕様まとめ (仕様書「8_鮮度システム」「9_食材別鮮度表」より):
   - 仲間モンスターは捕獲した瞬間から劣化がはじまる (freshnessElapsedMs = 0)
   - パーティ在籍中だけ壁時計時間で劣化が進む。ボックス(冷蔵庫)预け中は完全停止する
   - bestBeforeMs を超えると「賞味期限切れ」(EXPIRED)、useByMs を超えると「消費期限切れ」(SPOILED)
   - トレーナー本体・ゲストNPC(タケオ)には適用しない(typeRefがFRESHNESS_TABLEに無いので自動的に対象外)
========================================================= */

/**
 * このfighterが鮮度システムの対象かどうか(仲間モンスターのみ。トレーナー/ゲストNPCは対象外)
 */
function isFreshnessTarget(fighter) {
  if (!fighter || fighter.isTrainer || fighter.isGuestNPC) return false;
  const name = fighter.typeRef ? fighter.typeRef.name : fighter.name;
  return !!FRESHNESS_TABLE[name];
}

/**
 * 捕獲した瞬間に呼ぶ。鮮度まわりのフィールドを初期化する(freshness100%からのスタートに相当)
 */
function initFreshness(fighter) {
  fighter.freshnessElapsedMs = 0;
  fighter.lastFreshnessTick  = Date.now();
}

/**
 * 経過した壁時計時間ぶんだけ freshnessElapsedMs を進める。
 * パーティ在籍中のfighterに対してのみ呼ぶこと(ボックス中は呼ばない=停止)。
 */
/**
 * 経過した壁時計時間ぶんだけ freshnessElapsedMs を進める。
 * 【重要】パーティ在籍中のみ進行させる。ボックス(冷蔵庫)预け中は完全停止する仕様
 * (8_鮮度システム item2)のため、party配列に実際に入っているかをここで確認する。
 * lastFreshnessTickは、ボックス中でも「次にパーティへ戻した瞬間からまた劣化が始まる」
 * ように、呼ばれるたびに常に現在時刻へ更新しておく(=経過時間を溜め込ませない)。
 */
function tickFreshness(fighter) {
  if (!isFreshnessTarget(fighter)) return;
  if (typeof fighter.freshnessElapsedMs !== 'number') initFreshness(fighter);
  const now = Date.now();
  const last = fighter.lastFreshnessTick || now;
  const inParty = (typeof party !== 'undefined') && party.indexOf(fighter) !== -1;
  if (inParty) {
    const elapsed = Math.max(0, now - last);
    // 2026/08/05 追加: ステージ7(焼肉の島)は溶岩グリルの熱で「真夏の暑さ」状態になっており、
    // その最中(島に戻っていない間)だけ鮮度劣化がSTAGE7_HEAT_DECAY_MULT倍で進む
    const islandVisible = document.getElementById('island-overlay')?.style.display !== 'none';
    const inStage7Heat = (typeof currentStageNo !== 'undefined' && currentStageNo === 7 && !islandVisible);
    const heatMult = inStage7Heat ? STAGE7_HEAT_DECAY_MULT : 1;
    fighter.freshnessElapsedMs += elapsed * heatMult;
  }
  fighter.lastFreshnessTick = now;
}

/** パーティ全員ぶんの鮮度をまとめて進める(スタミナのregenStaminaと同じタイミングで呼べばOK) */
function tickAllFreshness() {
  party.forEach(tickFreshness);
}

/**
 * 鮮度の状態を返す (FRESHNESS_STATUS.FRESH / EXPIRED / SPOILED)
 * 対象外のfighter(トレーナー・タケオ・テーブル未登録種族)は常にFRESHとして扱う
 */
function getFreshnessStatus(fighter) {
  if (!isFreshnessTarget(fighter)) return FRESHNESS_STATUS.FRESH;
  tickFreshness(fighter); // 参照する直前に最新化する(表示のたびに呼んでもコスト極小)
  const name = fighter.typeRef ? fighter.typeRef.name : fighter.name;
  const table = FRESHNESS_TABLE[name];
  const elapsed = fighter.freshnessElapsedMs || 0;
  if (elapsed >= table.useByMs)      return FRESHNESS_STATUS.SPOILED;
  if (elapsed >= table.bestBeforeMs) return FRESHNESS_STATUS.EXPIRED;
  return FRESHNESS_STATUS.FRESH;
}

/** 現在の鮮度状態に応じたATK倍率を返す(通常攻撃・とくぎのダメージ計算に掛ける) */
function getFreshnessAtkMult(fighter) {
  const status = getFreshnessStatus(fighter);
  if (status === FRESHNESS_STATUS.SPOILED) return FRESHNESS_SPOILED_ATK_MULT;
  if (status === FRESHNESS_STATUS.EXPIRED) return FRESHNESS_EXPIRED_ATK_MULT;
  return 1;
}

/** バッジ表示用の色を返す(緑=新鮮/黄=賞味期限切れ/赤=消費期限切れ) */
function getFreshnessBadgeColor(fighter) {
  const status = getFreshnessStatus(fighter);
  if (status === FRESHNESS_STATUS.SPOILED) return '#e04a4a'; // 赤
  if (status === FRESHNESS_STATUS.EXPIRED) return '#e0c02a'; // 黄
  return '#4ac06a'; // 緑
}

/** バッジ表示用の短いラベルを返す(対象外のfighterは空文字) */
function getFreshnessLabel(fighter) {
  if (!isFreshnessTarget(fighter)) return '';
  const status = getFreshnessStatus(fighter);
  if (status === FRESHNESS_STATUS.SPOILED) return '消費期限切れ';
  if (status === FRESHNESS_STATUS.EXPIRED) return '賞味期限切れ';
  return '新鮮';
}

/**
 * なかまアイコンに重ねる丸バッジのHTML片を返す(対象外のfighterは空文字)。
 * 呼び出し側のアイコンラッパーに position:relative を付けておくこと。
 */
function getFreshnessDotHtml(fighter) {
  if (!isFreshnessTarget(fighter)) return '';
  const color = getFreshnessBadgeColor(fighter);
  const label = getFreshnessLabel(fighter);
  return `<span class="freshness-dot" title="鮮度: ${label}" style="position:absolute; bottom:-1px; right:-1px; width:9px; height:9px; border-radius:50%; background:${color}; border:1.5px solid var(--ink); box-shadow:0 0 0 1px rgba(255,255,255,0.6);"></span>`;
}

/**
 * パーティ編成画面などで使う、テキスト付きの鮮度バッジHTML片を返す(対象外のfighterは空文字)。
 */
function getFreshnessBadgeHtml(fighter) {
  if (!isFreshnessTarget(fighter)) return '';
  const color = getFreshnessBadgeColor(fighter);
  const label = getFreshnessLabel(fighter);
  return `<span style="background:${color}; color:#fff; font-size:8px; padding:1px 4px; border:1.5px solid var(--ink); font-weight:800; border-radius:3px; white-space:nowrap;">${label}</span>`;
}

/**
 * フレッシュシロップ使用時に呼ぶ。対象1体の鮮度を全回復する。
 * (どうぐや実装時に呼び出す想定。フェーズ4で配線予定)
 */
function restoreFreshnessFully(fighter) {
  if (!isFreshnessTarget(fighter)) return;
  fighter.freshnessElapsedMs = 0;
  fighter.lastFreshnessTick  = Date.now();
}

// 他のファイルからも参照できるよう公開
window.isFreshnessTarget       = isFreshnessTarget;
window.initFreshness           = initFreshness;
window.tickFreshness           = tickFreshness;
window.tickAllFreshness        = tickAllFreshness;
window.getFreshnessStatus      = getFreshnessStatus;
window.getFreshnessAtkMult     = getFreshnessAtkMult;
window.getFreshnessBadgeColor  = getFreshnessBadgeColor;
window.getFreshnessLabel       = getFreshnessLabel;
window.getFreshnessDotHtml     = getFreshnessDotHtml;
window.getFreshnessBadgeHtml   = getFreshnessBadgeHtml;
window.restoreFreshnessFully   = restoreFreshnessFully;
