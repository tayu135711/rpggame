/*
  周CZ: 釣りの状態遷移 3巡目 (セーブ置き換え境界の横展開。周BW/CP〜CVの続き)
  - 島釣りの待ち・アタリ・釣果演出・レシピ通知待ち行列を持ったまま
    設定からセーブ競合控え復元・ファイル読み込みで冒険が置き換わったら、
    置き換え後の冒険へ釣果・レシピ習得・鮮度案内フラグ・完了処理が
    成立しないか (島メニューは待ち・演出中も開けるため到達可能)
  - 海釣り・迷路釣りゲートも同じ系統で畳む (航行中は島メニューが隠れ、
    迷路では設定入口が無いため現状は到達しにくいが、入口が増えても
    漏れないよう防御する)
  - 竿ゲート (600+ステージ9 / 2500+ステージ14)・重み112中レア8・
    レア倍率上限6倍・えさ購入上限99は不変
  実行方法: node test/test_audit_cz_fishing_restore_1226.js
*/
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const fishing = read('js/island-fishing.ts');
const sailing = read('js/sailing.ts');
const maze = read('js/maze-generate.ts');
const save = read('js/save.ts');
const pkg = JSON.parse(read('package.json'));

let passed = 0, failed = 0;
function check(label, ok, detail = '') {
  if (ok) { passed++; console.log(`  [PASS] ${label}`); }
  else { failed++; console.log(`  [FAIL] ${label}${detail ? ` (${detail})` : ''}`); }
}
function functionBody(src, name) {
  const start = src.search(new RegExp(`function\\s+${name}\\s*\\(`));
  if (start < 0) return '';
  const brace = src.indexOf('{', src.indexOf(')', start));
  let depth = 0;
  for (let i = brace; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  return '';
}
const makeEl = () => ({
  style: { display: '', setProperty() {}, removeProperty() {} },
  textContent: '', innerHTML: '', dataset: {},
  classList: { add() {}, remove() {}, contains: () => false, toggle() {} },
  addEventListener() {}, removeEventListener() {},
});

console.log('\n[島釣り: 置き換えで畳み、釣果・レシピを持ち込まない]');
try {
  const elements = new Map();
  const state = { cancelled: 0, ringDisposed: 0, biteCleared: 0 };
  const ctx = {
    window: {},
    document: { getElementById(id) { if (!elements.has(id)) elements.set(id, makeEl()); return elements.get(id); } },
    fishingStateGeneration: 5,
    pendingFishRecipeNotices: [{ name: 'マグロ', sizeCm: 120 }],
    lastFishingDoubleCatch: { name: 'ブリ', sizeCm: 60 },
    fishCatchPresentationOpen: true,
    lastCastPremiumBait: true,
    fishingCooldownUntil: 99999,
    fishingState: 'waiting',
    fishingCast: { start: 0, dur: 600, from: { x: 0, y: 0, z: 0 } },
    fishingReel: { kind: 'success' },
    fishingFaceTurn: { from: 0, to: 1, start: 0 },
    fishingBobber: { visible: true },
    fishingLine: { visible: true },
    disposeFishingRing() { state.ringDisposed++; },
    clearFishingBiteTimer() { state.biteCleared++; },
    cancelFishing() { state.cancelled++; },
  };
  ctx.document.getElementById('fish-catch-modal').style.display = 'flex';
  ctx.document.getElementById('fishing-ring-modal').style.display = 'block';
  const loaded = loadActualFunction('js/island-fishing.ts', 'resetFishingStateForSaveRestore', ctx);
  loaded.invoke();
  const c = loaded.context;
  check('世代が進む (遅延タイマー・カットイン閉じ・リング結果を無効化する前提)',
    c.fishingStateGeneration === 6);
  check('レシピ通知の待ち行列と連釣表示は出さずに捨てる',
    c.pendingFishRecipeNotices.length === 0 && c.lastFishingDoubleCatch === null);
  check('釣果演出フラグ・とくせいえさ倍率・クールダウンは残らない',
    c.fishCatchPresentationOpen === false && c.lastCastPremiumBait === false
    && c.fishingCooldownUntil === 0);
  check('釣果カットインとリングは閉じ、リングは破棄される',
    elements.get('fish-catch-modal').style.display === 'none'
    && elements.get('fishing-ring-modal').style.display === 'none'
    && state.ringDisposed === 1);
  check('釣りは中断され idle へ戻り、投げ・リール・向き回転・ウキ・糸が残らない',
    state.cancelled === 1 && c.fishingState === 'idle'
    && c.fishingCast === null && c.fishingReel === null && c.fishingFaceTurn === null
    && c.fishingBobber.visible === false && c.fishingLine.visible === false);
} catch (e) {
  check('resetFishingStateForSaveRestore が実関数として実行できる', false, e.message);
}

console.log('\n[遅延処理の世代照合]');
check('釣果カットインの閉じ処理は世代が変わったら通知・完了・鮮度案内を持ち込まない',
  /fishingStateGeneration/.test(functionBody(fishing, 'showFishCatchCutin')));
check('あわせリングの結果は世代が変わったら決着を持ち込まない',
  // 引数の型注釈に括弧・波括弧があるため functionBody では切り出せない
  /ringGeneration !== fishingStateGeneration/.test(
    fishing.slice(fishing.indexOf('function openFishingRingUI('),
      fishing.indexOf('function openFishingRingUI(') + 5000)));
check('鮮度案内の遅延トーストは世代が変わったら出さない',
  /fishingStateGeneration/.test(functionBody(fishing, 'showFishSpoilHintOnce')));
check('魚ジャンプ演出の結果タイマーは世代違いで新しい通知行列を出さない',
  /animationGeneration !== fishingAnimGeneration/.test(functionBody(fishing, 'beginFishJump'))
  && !/animationGeneration !== fishingAnimGeneration \|\| !islandOverlayOpen/.test(functionBody(fishing, 'beginFishJump')));

console.log('\n[海釣り・迷路釣りゲート: 同じ系統で畳む]');
check('海釣りの置き換え用リセットがあり、中断処理を通す',
  /function resetSeaFishingForSaveRestore/.test(sailing)
  && /sailCancelSeaFishing\(\)/.test(functionBody(sailing, 'resetSeaFishingForSaveRestore'))
  && sailing.includes('resetSeaFishingForSaveRestore = resetSeaFishingForSaveRestore')
    || /window\.resetSeaFishingForSaveRestore/.test(sailing));
check('迷路釣りの置き換え用リセットがあり、挑戦番号を進めてタイマーを無効化する',
  /function resetMazeFishingForSaveRestore/.test(maze)
  && /mazeFishingAttemptId\+\+|mazeFishingAttemptId \+= 1/.test(functionBody(maze, 'resetMazeFishingForSaveRestore'))
  && /cancelMazeFishing\(\)/.test(functionBody(maze, 'resetMazeFishingForSaveRestore')));

console.log('\n[セーブ置き換え入口への配線]');
check('restoreSaveContent が島・海・迷路の釣りを畳む',
  save.includes('resetFishingStateForSaveRestore')
  && save.includes('resetSeaFishingForSaveRestore')
  && save.includes('resetMazeFishingForSaveRestore'));
check('島釣りの畳みは海釣りより先 (海側の中断が通知行列を出してしまう前に捨てる)',
  save.indexOf('resetFishingStateForSaveRestore') >= 0
  && save.indexOf('resetFishingStateForSaveRestore') < save.indexOf('resetSeaFishingForSaveRestore'));

console.log('\n[数値の不変条件]');
check('竿2段階目は600コイン+ステージ9', /price:\s*600,\s*unlockStage:\s*9/.test(fishing));
check('竿3段階目は2500コイン+ステージ14', /price:\s*2500,\s*unlockStage:\s*14/.test(fishing));
const weights = [...fishing.matchAll(/\{ name: '[^']+',\s+minCm:[^}]*weight:\s*(\d+)/g)]
  .map(m => Number(m[1]));
check('魚種の重み合計は112・レアはブリ6+マグロ2=8',
  weights.reduce((a, b) => a + b, 0) === 112
  && /name: 'ブリ',[^}]*weight:\s*6/.test(fishing)
  && /name: 'マグロ',[^}]*weight:\s*2/.test(fishing));
check('レア倍率上限は6倍のまま', /FISHING_RARE_MULT_CAP = 6/.test(fishing));
check('えさ購入上限99の判定が残っている (現状確認のみ)',
  /baitCount \+ BAIT_REFILL_AMOUNT > 99/.test(read('js/maze-stage14-16.ts')));
check('このテストが npm test に登録されている',
  (pkg.scripts.test || '').includes('test_audit_cz_fishing_restore_1226.js'));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
