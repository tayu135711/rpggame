/**
 * test/test_stage15_refresh.js — ステージ15刷新「干し場の迷宮」(2026/12/13)
 * 1) 日光スイッチと干し足場: 日陰の湿った砂は速度0.45倍、日よけを開けて
 *    干し上がれば通常どおり。湿ったままでも渡れる(詰みなし)。
 * 2) 湿った砂の区間: まっすぐな通路に敷かれ、両端は乾いた岸。
 *    配置物と重ならず、本線は干さなくても通れる(到達可能性)。
 * 3) 通常宝箱1つ(砂の薄い場所に埋まった箱・総数維持)・隠し部屋の金箱は★4上限。
 * 4) 配置の重なりなし(敵8・仲良し・トレーナー・回復・宝箱・湿った砂・隠し部屋入口)。
 * 5) 静的ピン: 案内文、粒子に点光源なし、速度への配線、更新配線。
 * 実行方法: node test/test_stage15_refresh.js
 */
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const stage15Src = read('js/maze-stage14-16.ts');
const storySrc = read('js/story.ts');
const mainSrc = read('js/main.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function mathWithRandom(rng) {
  return {
    floor: Math.floor, ceil: Math.ceil, round: Math.round,
    min: Math.min, max: Math.max, abs: Math.abs, random: rng,
  };
}

// ---- 実コードの読み込み ----
const mazeMath = mathWithRandom(mulberry32(1500200));
const generateMaze = loadActualFunction('js/maze-generate.ts', 'generateMaze', {
  window: {}, currentMazeRooms: [], Math: mazeMath,
}).invoke;
const braidMaze = loadActualFunction('js/maze-generate.ts', 'braidMaze', {
  window: { MAZE_BRAID_CHANCE: 0.2 }, Math: mazeMath,
}).invoke;
const findFarthestCell = loadActualFunction('js/maze-generate.ts', 'findFarthestCell').invoke;
const createPlacementLedger = loadActualFunction('js/maze-generate.ts', 'createPlacementLedger').invoke;
const mazeFindPath = loadActualFunction('js/maze-generate.ts', 'mazeFindPath', {
  window: {}, mazeDoorEdgePassable: () => false,
}).invoke;
const isStarCappedChestId = loadActualFunction('js/maze-generate.ts', 'isStarCappedChestId', {
  window: {}, EVENT_UNLOCK_GOLD_CHEST_IDS: [],
}).invoke;
const capChestEquipRarity = loadActualFunction('js/maze-generate.ts', 'capChestEquipRarity', {
  window: {}, isStarCappedChestId,
}).invoke;
const stage15SelectWetRuns = loadActualFunction('js/maze-stage14-16.ts', 'stage15SelectWetRuns').invoke;
const stage15WetSpeedMult = loadActualFunction('js/maze-stage14-16.ts', 'stage15WetSpeedMult').invoke;
const stage15SwitchToastText = loadActualFunction('js/maze-stage14-16.ts', 'stage15SwitchToastText').invoke;
const stage15MoveSpeedMultAt = loadActualFunction('js/maze-stage14-16.ts', 'stage15MoveSpeedMultAt', {
  stage15WetSpeedMult,
}).invoke;

// ---- 日光スイッチと速度 ----
check('速度: 日陰の湿った砂は0.45倍(足が沈む)', stage15WetSpeedMult(false) === 0.45);
check('速度: 干し上がれば通常どおり(罰なし)', stage15WetSpeedMult(true) === 1);
check('速度: 区間の外は通常どおり',
  stage15MoveSpeedMultAt([{ minX: 0, maxX: 5, minZ: 0, maxZ: 5, dried: false }], 10, 10) === 1);
check('速度: 湿った区間の中は遅く、干すと戻る',
  stage15MoveSpeedMultAt([{ minX: 0, maxX: 5, minZ: 0, maxZ: 5, dried: false }], 2, 2) === 0.45
  && stage15MoveSpeedMultAt([{ minX: 0, maxX: 5, minZ: 0, maxZ: 5, dried: true }], 2, 2) === 1);
check('案内: スイッチの文が浮く・沈むを伝える',
  stage15SwitchToastText(true).includes('浮き上がった')
  && stage15SwitchToastText(false).includes('沈んでいく'));

// ---- 配置シミュレーション(実配置と同じ順序・条件) ----
const COLS = 11, ROWS = 11;
const grid = generateMaze(COLS, ROWS, {});
braidMaze(grid, COLS, ROWS);
const bossCell = findFarthestCell(grid, COLS, ROWS);
const ledger = createPlacementLedger(grid, COLS, ROWS, bossCell.r, bossCell.c, { rng: mulberry32(777) });
ledger.claimFixed(0, 0, 'start');
ledger.claimFixed(bossCell.r, bossCell.c, 'goal');

const mainPath = [{ r: 0, c: 0 }, ...mazeFindPath(grid, 0, 0, bossCell.r, bossCell.c)];
check('本線: 入口からボスの門まで経路が引ける(干さなくても通れる)',
  mainPath.length > 1
  && mainPath[mainPath.length - 1].r === bossCell.r
  && mainPath[mainPath.length - 1].c === bossCell.c,
  `path=${mainPath.length} boss=${bossCell.r},${bossCell.c}`);

// 敵8体
const enemyCells = [];
for (let i = 0; i < 8; i++) {
  const spot = ledger.pick('enemy', { minDistFromStart: 3, minSeparation: 2 });
  if (spot) enemyCells.push(spot);
}
check('敵: 8体を台帳で確保できる(総数維持)', enemyCells.length === 8, `got=${enemyCells.length}`);

// 仲良し2人組・トレーナー(実配置と同じ条件)
const duoCell = ledger.pick('dialogue', {
  preferDeadEnd: true, minOffPath: 1, bandMin: 0.1, minSeparation: 3, minDistFromStart: 2,
});
const trainerCell = ledger.pick('trainer', {
  bandMin: 0.4, bandMax: 0.6, preferDeadEnd: true, minSeparation: 2, minDistFromStart: 3,
});
check('仲良し2人組・トレーナーを台帳で確保できる', !!duoCell && !!trainerCell);

// 通常宝箱1つ(砂の薄い場所に埋まった箱)
const chestCell = ledger.pick('chest', {
  bandMin: 0.25, bandMax: 0.9, minOffPath: 1, preferDeadEnd: true, minSeparation: 2,
});
check('通常宝箱: 本線から外れたセルに1つ置ける', !!chestCell);
check('通常宝箱: 入口から到達できる',
  !!chestCell && mazeFindPath(grid, 0, 0, chestCell.r, chestCell.c).length > 0);

// 湿った砂の区間
const blockedKeys = ledger.claimsList().map(cl => `${cl.r},${cl.c}`);
const wetRuns = stage15SelectWetRuns(grid, COLS, ROWS, ledger.dist, ledger.goalDist, blockedKeys);
const wetCells = wetRuns.flatMap(run => run.wetCells);
check('湿った砂: 1本以上敷ける', wetRuns.length >= 1, `runs=${wetRuns.length}`);
check('湿った砂: 区間は最大4本・湿るセルは最大16(敷きすぎない)',
  wetRuns.length <= 4 && wetCells.length <= 16,
  `runs=${wetRuns.length} wet=${wetCells.length}`);
check('湿った砂: 配置物(敵・宝箱・門など)と重ならない',
  wetRuns.every(run => run.cells.every(p => !blockedKeys.includes(`${p.r},${p.c}`))));
check('湿った砂: 区間同士が重ならない',
  new Set(wetRuns.flatMap(run => run.cells.map(p => `${p.r},${p.c}`))).size
    === wetRuns.reduce((n, run) => n + run.cells.length, 0));
check('湿った砂: 両端は乾いた岸として湿らせない(日よけの置き場がある)',
  wetRuns.every(run => run.cells.length >= 4 && run.wetCells.length === run.cells.length - 2));
check('湿った砂: まっすぐつながった通路である(渡る先が読める)',
  wetRuns.every(run => run.cells.every((p, i) => {
    if (i === 0) return true;
    const prev = run.cells[i - 1];
    if (Math.abs(p.r - prev.r) + Math.abs(p.c - prev.c) !== 1) return false;
    const cell = grid[prev.r][prev.c];
    if (p.r === prev.r + 1) return !cell.walls.S;
    if (p.r === prev.r - 1) return !cell.walls.N;
    if (p.c === prev.c + 1) return !cell.walls.E;
    return !cell.walls.W;
  })));
check('湿った砂: 入口セルとボスの門には敷かない',
  !wetCells.some(p => (p.r === 0 && p.c === 0) || (p.r === bossCell.r && p.c === bossCell.c)));
check('湿った砂: 区間の両端へ入口から到達できる(日よけへ行ける)',
  wetRuns.every(run => [run.cells[0], run.cells[run.cells.length - 1]]
    .every(p => mazeFindPath(grid, 0, 0, p.r, p.c).length > 0)));
check('配置: 台帳の検証で到達不能な配置がない',
  ledger.validate().filter(s => s.includes('到達できない')).length === 0,
  ledger.validate().join(' / '));

// ★4上限(隠し部屋の金箱)
check('隠し報酬: 隠し部屋の金箱は★4上限の対象',
  isStarCappedChestId('hidden-15-f0-chest') === true);
check('隠し報酬: ★5抽選でも★4に切られる', capChestEquipRarity('hidden-15-f0-chest', 5) === 4);

// ---- 静的ピン ----
check('案内: ガイド文が日よけと砂の薄い場所を指す',
  stage15Src.includes('干し場の迷宮：日よけを開けて干し足場を浮かせよう。砂の薄い場所には箱が埋まっているよ'));
check('案内: 入場会話が干し場と日よけを説明する',
  storySrc.includes('迷宮全体が干し場だ') && storySrc.includes('足場が干いて浮き上がる'));
check('日よけ: 調べると開け閉めできる(インタラクト登録)',
  stage15Src.includes('registerLateStageInteractable({')
  && stage15Src.includes('toggleStage15Awning(state)'));
check('日よけ: 操作直後の案内がヒント再表示に上書きされない',
  stage15Src.includes('lateStageInteractHintUntil = performance.now() + 2600;'));
check('日よけ: ボスの間では反応しない(迷路内だけ)',
  stage15Src.includes("currentMapMode !== 'stage') return;")
  && stage15Src.includes('getStage15MoveSpeedMult'));
check('砂粒子: 粒子に点光源を使わない(重さ対策)',
  !/PointLight/.test(stage15Src.slice(stage15Src.indexOf('buildStage15SandWind'), stage15Src.indexOf('toggleStage15Awning'))));
check('砂粒子: Points 1つで描く',
  stage15Src.slice(stage15Src.indexOf('buildStage15SandWind'), stage15Src.indexOf('toggleStage15Awning'))
    .includes('new THREE.Points('));
check('埋まった箱: 砂の薄い場所を調べると宝箱が出る(隠し箱ではなく見える形)',
  stage15Src.includes('buildStage15SandMound') && stage15Src.includes('stage15-buried-chest'));
check('埋まった箱: 宝箱IDは従来形式のまま(総数・報酬は不変)',
  stage15Src.includes('`stage${no}-secret-${chestCell.r}-${chestCell.c}`'));
check('隠し部屋: 干し棚の影と砂粒子の吸い込みを手がかりに足す',
  stage15Src.includes('buildStage15DryingRackProp()')
  && stage15Src.includes('hiddenRoomLate.wallX'));
check('飾り: 干し棚を散らす(発光きのこではない・点光源なし)',
  stage15Src.includes('buildStage15DryingRackProp() : buildRockClusterProp(t.rock)'));
check('速度: 湿った砂の倍率が main.ts の移動へ配線されている',
  mainSrc.includes('getStage15MoveSpeedMult') && mainSrc.includes('stage15MoveMult'));
check('台帳: beginMazePlacement で配置を管理する',
  stage15Src.includes('beginMazePlacement(grid, cols, rows, bossCell)'));
check('更新配線: main.ts が干し場の更新を呼ぶ', mainSrc.includes('updateStage15DryYard'));
check('他ステージ不変: イベントは従来の隠し箱と配置のまま(16は刷新で台帳化)',
  stage15Src.includes("placeHiddenStageSecret(cellToWorldX(c), cellToWorldZ(r), {")
  && stage15Src.includes('no !== 14 && no !== 15 && no !== 16 && typeof spawnHiddenRoomForGridStage'));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
