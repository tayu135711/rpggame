/*
  周CJ (2026/12/26): 船・航行・海図・港の状態遷移 2巡目。
  周BHで航行ダイアログ (sail-*) の閉じ漏れは直ったが、航行中に
  sailing.ts の外で開く確認 (謎のゲート/霧の島/でかクジラ) は
  閉じる対象に入っておらず、中央パネルの脇から押せる航行HUDの
  「港にもどる」「海図」で遷移するとダイアログが残り、直接移動の
  後でも「挑む」で入場できてしまっていた。
  また敵船接触のエンカウント演出中 (seaBattlePending、約720ms) は
  暗転が pointer-events:none のため航行HUDが押せ、「港にもどる」
  だけ海戦ガードがあり「海図」「上陸する」案内ボタンには無かった。
  案内ボタンも戦闘開始時に隠しておらず、演出中に上陸確認を開いて
  航行を畳むと、その後に海戦が始まる二重遷移になっていた。
  海図の Esc/X は capture で確認ダイアログより先に海図だけ閉じ、
  直接移動の確認が海図なしで残っていた。確認表示中の海図タップも
  行き先だけ書き換えて確認と食い違っていた。
  お宝引き上げ中も、焦点の残ったHUDボタンへの決定キーで帰港・
  海図が開き、引き上げ画面が島に残る経路があった。
  不変条件:
   - 航行中に開く確認は遷移経路 (帰港/海図/海戦開始) で全部閉じる。
     ただし胃袋案内 (emergency-food-buy 等) は閉じると進行フラグが
     残るため対象外のままにする
   - 海戦の演出中・戦闘中は海図・案内・上陸・ゲート入場を始めない
   - 確認ダイアログ表示中は海図の Esc/X・タップで裏を操作しない
   - 引き上げ中は帰港・海図を始めない
  実行方法: node test/test_audit_cj_sail_transition_guard_1226.js
*/
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const sailing = fs.readFileSync(path.join(root, 'js/sailing.ts'), 'utf8');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

function functionBody(src, name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('function not found: ' + name);
  const brace = src.indexOf('{', src.indexOf(')', start));
  let depth = 0;
  for (let i = brace; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  throw new Error('body not found: ' + name);
}

// 遷移経路が閉じるダイアログID集合 (共通ヘルパー + 定数配列をたどる)
function closedDialogIds() {
  const at = sailing.indexOf('SAIL_DIALOG_IDS');
  if (at < 0) return new Set();
  const arr = sailing.slice(at, sailing.indexOf('];', at) + 2);
  return new Set([...arr.matchAll(/'([a-z][a-z-]+)'/g)].map(m => m[1]));
}
const closed = closedDialogIds();
for (const id of ['sail-land', 'sail-land-locked', 'sail-home', 'sail-treasure',
  'sail-turtle', 'sail-fasttravel']) {
  check(`周BH回帰: ${id} を閉じる`, closed.has(id));
}
for (const id of ['boss-rush-gate', 'infinite-island-gate',
  'infinite-island-checkpoint', 'field-battle-whale']) {
  check(`航行中に開く確認 ${id} も遷移で閉じる`, closed.has(id),
    'SAIL_DIALOG_IDS に無い: 帰港・海図・直接移動の後に残って入場できてしまう');
}
check('胃袋案内の確認は閉じる対象に入れない (進行フラグ残留防止)',
  !closed.has('emergency-food-buy') && !closed.has('stomach-empty-eat-guide'));

// 海戦ガード: 入口ごとに seaBattlePending / seaBattleActive を見る
function hasSeaBattleGuard(fn) {
  const body = functionBody(sailing, fn);
  return /seaBattlePending/.test(body) && /seaBattleActive/.test(body);
}
for (const fn of ['openSeaChart', 'sailOpenPromptFromButton', 'sailLandAtPort',
  'sailOpenStageInfoForLanding', 'sailEnterBossRushGate',
  'sailEnterInfiniteIsland', 'sailLandOnTurtle']) {
  check(`${fn} が海戦中は始まらない`, hasSeaBattleGuard(fn),
    fn + ' に seaBattlePending/seaBattleActive ガードが無い');
}
for (const fn of ['sailReturnToPort', 'sailFastTravelToPort', 'sailDoFastTravel']) {
  check(`回帰: ${fn} の海戦ガードが残っている`, hasSeaBattleGuard(fn));
}

check('openSeaChart が遷移中・引き上げ中は開かない',
  /sailTransitioning/.test(functionBody(sailing, 'openSeaChart'))
    && /sailSalvageOpen/.test(functionBody(sailing, 'openSeaChart')),
  '暗転中・引き上げ中に海図が開いて遷移先と食い違う');
check('sailReturnToPort が引き上げ中は帰らない',
  /sailSalvageOpen/.test(functionBody(sailing, 'sailReturnToPort')),
  '引き上げ画面が島に残って島からお宝を取れてしまう');
check('startSeaBattle が案内ボタンを隠す',
  /sailUpdatePromptButton\(null\)/.test(functionBody(sailing, 'startSeaBattle')),
  'エンカウント演出中に「上陸する」ボタンが残って押せる');

// 海図の Esc/X: 確認ダイアログ表示中は海図だけ閉じない
const chartKeyAt = sailing.lastIndexOf("if (!sailChartOpen) return;");
const chartKeyBlock = chartKeyAt >= 0 ? sailing.slice(chartKeyAt, chartKeyAt + 500) : '';
check('海図のEsc/Xが確認ダイアログ表示中は海図を閉じない',
  /confirmDialogOpen/.test(chartKeyBlock),
  'capture の海図ハンドラが確認のキャンセルより先に海図だけ閉じる');
check('海図タップが確認ダイアログ表示中は行き先を書き換えない',
  /confirmDialogOpen/.test(functionBody(sailing, 'sailChartCanvasTap')),
  '直接移動の確認中に別港をタップすると行き先と確認が食い違う');

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
