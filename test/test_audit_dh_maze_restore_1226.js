// test_audit_dh_maze_restore_1226.js — リリース前チェック周DH(2026/12/26)
// 迷宮探索・敵ラベル・ミニマップ・カメラ・追跡の状態遷移 3巡目+セーブ置き換え境界:
//  1. 迷宮探索の状態(グリッド・探索マス・ミニマップ拡大・現在ステージ・
//     捕獲回数・エンカウント猶予・敵Lvラベル・場面オブジェクト)は、
//     島へ戻ってもメモリに残るのに、セーブ置き換えの共通入口
//     (resetTransientStateForSaveReplacement)に畳み処理が無かった。
//     置き換え後の冒険で、前の冒険のステージ番号・捕獲回数0・
//     ミニマップの階層ラベル・凍結したLvラベルが残り得た。
//  2. ボスの間/階段ゲートの遷移待ち(300ms・保留タイマー)には、
//     エンカウント遷移にある場面世代ガードが無く、待ちの間に場面が
//     切り替わっても古いゲートの遷移が後から発火し得た。
// 数値・判定の強さ・報酬・解放条件・セーブ形式は変えない。
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const render = read('js/maze-render.ts');
const main = read('js/main.ts');
const saveTs = read('js/save.ts');
const pkg = JSON.parse(read('package.json'));

let passed = 0;
let failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}${detail ? ` :: ${detail}` : ''}`); }
}
const slice = (src, from, to) => {
  const i = src.indexOf(from);
  if (i < 0) return '';
  const j = to ? src.indexOf(to, i + from.length) : -1;
  return src.slice(i, j < 0 ? undefined : j);
};
const runCode = (sandbox, code) => {
  vm.createContext(sandbox);
  vm.runInContext(transformSync('extract.ts', code).code, sandbox);
  return sandbox;
};

// ---- 1. 迷宮探索の畳み入口(実コード) ----
function mazeSandbox() {
  const events = { clearStage: 0 };
  const labelPool = [{ style: { display: 'block' } }, { style: { display: 'block' } }];
  const els = {
    'chase-vignette': { style: { display: 'block' } },
    'stage-guide-hint': { style: { display: 'block' } },
  };
  const sandbox = {
    console,
    minimapZoomOpen: true,
    minimapZoomOverlay: { style: { display: 'flex' } },
    minimapWrapEl: { style: { display: 'flex' } },
    minimapFloorLabelEl: { textContent: 'ステージ16 （2かい）' },
    currentMazeGrid: [[{ walls: { N: true, S: true, E: true, W: true } }]],
    currentMazeFloorIdx: 1,
    exploredCells: [[true]],
    exploredCellsVersion: 7,
    minimapStaticCache: new Map([[140, { sig: 'x' }]]),
    currentStageNo: 16,
    captureUsesLeft: 0,
    encounterGraceUntil: 999999999,
    mapEnemyLabelsEl: { children: labelPool },
    clearStageObjects: () => { events.clearStage++; },
    document: { getElementById: (id) => els[id] || null },
    window: { MAX_CAPTURE_USES: 3 },
  };
  sandbox.window.window = sandbox.window;
  const code = render.includes('function resetMazeExplorationForSaveRestore')
    ? slice(render, '// 周DH: 迷宮探索の畳み入口', '// 2026/08/28 追加')
    : '';
  runCode(sandbox, code);
  return { sandbox, events, labelPool, els };
}
{
  const { sandbox, events, labelPool, els } = mazeSandbox();
  check('迷宮探索の置き換え畳み入口がある',
    typeof sandbox.window.resetMazeExplorationForSaveRestore === 'function');
  if (typeof sandbox.window.resetMazeExplorationForSaveRestore === 'function') {
    sandbox.resetMazeExplorationForSaveRestore();
  }
  check('場面オブジェクトを片付ける(clearStageObjects・世代を進める)',
    events.clearStage === 1, JSON.stringify(events));
  check('ミニマップ拡大・小地図・階層ラベルが消える',
    sandbox.minimapZoomOpen === false
      && sandbox.minimapZoomOverlay.style.display === 'none'
      && sandbox.minimapWrapEl.style.display === 'none'
      && sandbox.minimapFloorLabelEl.textContent === '',
    JSON.stringify({ z: sandbox.minimapZoomOpen, label: sandbox.minimapFloorLabelEl.textContent }));
  check('グリッド・探索マス・静的キャッシュが捨てられる',
    sandbox.currentMazeGrid === null
      && Array.isArray(sandbox.exploredCells) && sandbox.exploredCells.length === 0
      && sandbox.currentMazeFloorIdx === 0
      && sandbox.minimapStaticCache.size === 0);
  check('現在ステージ・捕獲回数・エンカウント猶予が前の冒険から残らない',
    sandbox.currentStageNo === null
      && sandbox.captureUsesLeft === 3
      && sandbox.encounterGraceUntil === 0,
    JSON.stringify({ s: sandbox.currentStageNo, c: sandbox.captureUsesLeft, g: sandbox.encounterGraceUntil }));
  check('凍結した敵Lvラベル・追跡の暗転・案内が消える',
    labelPool.every((el) => el.style.display === 'none')
      && els['chase-vignette'].style.display === 'none'
      && els['stage-guide-hint'].style.display === 'none');
}
// 共通入口への配線(ちょうど1回)
{
  const helper = slice(saveTs, 'function resetTransientStateForSaveReplacement',
    '(window as any).resetTransientStateForSaveReplacement');
  const count = (helper.match(/resetMazeExplorationForSaveRestore\(\)/g) || []).length;
  check('共通入口が迷宮探索の畳みをちょうど1回呼ぶ', count === 1, `count=${count}`);
}

// ---- 2. ゲート遷移待ちの場面世代ガード ----
{
  const gateBlock = slice(main, 'function showGateConfirm', 'タイトル画面');
  check('ゲート遷移は場面世代を控える',
    gateBlock.includes('gateGeneration') && gateBlock.includes('mazeSceneGeneration'),
    '世代の控えが無い');
  check('世代が変わっていたら古いゲート遷移を発火しない',
    /gateSceneChanged\(\)/.test(gateBlock),
    '世代不一致の打ち切りが無い');
  check('エンカウント遷移の世代ガードは従来どおり(回帰)',
    main.includes('encounterSceneChanged'));
}

// ---- 3. 回帰: ラベル視線・ミニマップ宝箱/出口 ----
{
  const labelFn = slice(render, 'function shouldShowEnemyFieldLabel', '/** ワールド座標');
  const sandbox = runCode({ console, window: {} }, labelFn);
  const fn = sandbox.window.shouldShowEnemyFieldLabel;
  check('壁越し・未発見ミミックにラベルを出さない(回帰)',
    typeof fn === 'function'
      && fn({ isMimic: false }, false) === false
      && fn({ isMimic: true, mimicRevealed: false }, true) === false
      && fn({ isMimic: true, mimicRevealed: true }, true) === true
      && fn({ isMimic: false }, true) === true);
  const hiddenFn = slice(render, 'const MINIMAP_HIDDEN_CHEST_IDS', '/**\n * ミニマップに出す宝箱マーカー');
  const sb2 = runCode({ console, window: {} }, hiddenFn);
  const isHidden = sb2.window.isMinimapHiddenChest;
  check('隠し宝箱はミニマップに出さず通常宝箱は出す(回帰)',
    typeof isHidden === 'function'
      && isHidden('night-chest-1') === true
      && isHidden('stage1-f1-cream-sofa') === true
      && isHidden('stage2-f1-normal') === false);
  check('このテストが npm test に登録されている',
    pkg.scripts.test.includes('test_audit_dh_maze_restore_1226.js'));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
