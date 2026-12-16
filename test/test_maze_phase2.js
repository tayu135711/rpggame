// 迷宮再設計 Phase 2 のテスト (node test/test_maze_phase2.js)
// 2026-12-09: 共通の隠し基盤・栄養の扉・ゼリーの床・色の順番パズル・
// 2階改変ヘルパー・ステージ2の水位ギミックの純粋関数と配線を検証する。
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}

const root = path.join(__dirname, '..');
const genSrc = fs.readFileSync(path.join(root, 'js', 'maze-generate.ts'), 'utf8');
const stage2Src = fs.readFileSync(path.join(root, 'js', 'maze-stage2.ts'), 'utf8');
const stage3Src = fs.readFileSync(path.join(root, 'js', 'maze-stage3.ts'), 'utf8');
const decorSrc = fs.readFileSync(path.join(root, 'js', 'island-decoration.ts'), 'utf8');
const mainSrc = fs.readFileSync(path.join(root, 'js', 'main.ts'), 'utf8');

// ---- ソースから定数を取り出す (テスト側で写さない) ----
function extractStringArray(src, constName) {
  const m = src.match(new RegExp('const ' + constName + '[^=]*= \\[([^\\]]*)\\]'));
  if (!m) return null;
  return m[1].split(',').map(s => s.trim().replace(/^'|'$/g, '')).filter(Boolean);
}
const FRUIT_COLOR_ORDER_NAMES = extractStringArray(genSrc, 'FRUIT_COLOR_ORDER_NAMES');
const EVENT_UNLOCK_GOLD_CHEST_IDS = extractStringArray(genSrc, 'EVENT_UNLOCK_GOLD_CHEST_IDS');
check('色の順番は あか→きいろ→みどり', JSON.stringify(FRUIT_COLOR_ORDER_NAMES) === JSON.stringify(['あか', 'きいろ', 'みどり']));
check('イベント解放の金箱IDが4つそろっている',
  JSON.stringify(EVENT_UNLOCK_GOLD_CHEST_IDS) === JSON.stringify([
    'stage2-f1-switch-treasure', 'stage3-f1-fruit-parlor',
    'stage5-f1-spirit-sanctuary', 'stage6-tide-niche-chest',
  ]));

// ---- 実コードの読み込み ----
const fruitColorOrderVerdict = loadActualFunction('js/maze-generate.ts', 'fruitColorOrderVerdict', { FRUIT_COLOR_ORDER_NAMES }).invoke;
const nutritionDoorCanOpen = loadActualFunction('js/maze-generate.ts', 'nutritionDoorCanOpen').invoke;
const isStarCappedChestId = loadActualFunction('js/maze-generate.ts', 'isStarCappedChestId', { EVENT_UNLOCK_GOLD_CHEST_IDS }).invoke;
const capChestEquipRarity = loadActualFunction('js/maze-generate.ts', 'capChestEquipRarity', { isStarCappedChestId }).invoke;
const computeJellySlideDirection = loadActualFunction('js/maze-generate.ts', 'computeJellySlideDirection').invoke;
const jellyRectAt = loadActualFunction('js/maze-generate.ts', 'jellyRectAt').invoke;
const bfsDistances = loadActualFunction('js/maze-generate.ts', 'bfsDistances').invoke;
const mazeEdgeOpen = loadActualFunction('js/maze-generate.ts', 'mazeEdgeOpen').invoke;
const setMazeEdge = loadActualFunction('js/maze-generate.ts', 'setMazeEdge').invoke;
const mazeReachableCount = loadActualFunction('js/maze-generate.ts', 'mazeReachableCount', { bfsDistances }).invoke;
const cloneMazeGrid = loadActualFunction('js/maze-generate.ts', 'cloneMazeGrid').invoke;
const findMazeShortcutEdge = loadActualFunction('js/maze-generate.ts', 'findMazeShortcutEdge', { bfsDistances, mazeEdgeOpen, setMazeEdge }).invoke;
function makeDoorShift(windowObj) {
  return loadActualFunction('js/maze-generate.ts', 'applyMazeDoorShift', {
    window: windowObj, bfsDistances, mazeReachableCount, mazeEdgeOpen, setMazeEdge,
  }).invoke;
}
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function mathWithRandom(rng) {
  return {
    floor: Math.floor, ceil: Math.ceil, round: Math.round,
    min: Math.min, max: Math.max, abs: Math.abs, random: rng,
  };
}
const mazeMath = mathWithRandom(mulberry32(20261209));
const generateMaze = loadActualFunction('js/maze-generate.ts', 'generateMaze', {
  window: {}, currentMazeRooms: [], Math: mazeMath,
}).invoke;
const braidMaze = loadActualFunction('js/maze-generate.ts', 'braidMaze', {
  window: { MAZE_BRAID_CHANCE: 0.2 }, Math: mazeMath,
}).invoke;
const findFarthestCell = loadActualFunction('js/maze-generate.ts', 'findFarthestCell').invoke;
const wagashiPondRect = loadActualFunction('js/maze-stage2.ts', 'wagashiPondRect').invoke;
const wagashiBridgeR = loadActualFunction('js/maze-stage2.ts', 'wagashiBridgeR', { wagashiPondRect }).invoke;
const generateWagashiMaze = loadActualFunction('js/maze-stage2.ts', 'generateWagashiMaze', {
  wagashiBridgeR, wagashiPondRect, currentMazeRooms: [], window: {}, generateMaze: () => null,
}).invoke;
const wagashiPondPerimeterEdges = loadActualFunction('js/maze-stage2.ts', 'wagashiPondPerimeterEdges', { wagashiPondRect, wagashiBridgeR }).invoke;
const wagashiBridgeGateEdges = loadActualFunction('js/maze-stage2.ts', 'wagashiBridgeGateEdges', { wagashiPondRect, wagashiBridgeR }).invoke;
const findStage3JellyRun = loadActualFunction('js/maze-stage3.ts', 'findStage3JellyRun').invoke;

// ---- 色の順番パズル ----
check('順番パズル: 最初に あか は正しい', fruitColorOrderVerdict([], 0) === 'correct');
check('順番パズル: 最初に きいろ は間違い', fruitColorOrderVerdict([], 1) === 'wrong');
check('順番パズル: あか→きいろ は正しい', fruitColorOrderVerdict([0], 1) === 'correct');
check('順番パズル: あか→みどり は間違い', fruitColorOrderVerdict([0], 2) === 'wrong');
check('順番パズル: あか→きいろ→みどり で完成', fruitColorOrderVerdict([0, 1], 2) === 'complete');
check('順番パズル: 同じ色の二度押しは間違い', fruitColorOrderVerdict([0], 0) === 'wrong');

// ---- 栄養の扉 ----
check('栄養の扉: 炭水化物の仲間がいれば開く', nutritionDoorCanOpen('carb', ['protein', 'carb', null]) === true);
check('栄養の扉: いなければ開かない', nutritionDoorCanOpen('vitamin', ['protein', 'carb']) === false);
check('栄養の扉: 空のパーティでは開かない', nutritionDoorCanOpen('carb', []) === false);

// ---- ★4上限 ----
check('★4上限: イベント解放の金箱は対象', isStarCappedChestId('stage2-f1-switch-treasure') === true
  && isStarCappedChestId('stage3-f1-fruit-parlor') === true
  && isStarCappedChestId('stage5-f1-spirit-sanctuary') === true
  && isStarCappedChestId('stage6-tide-niche-chest') === true);
check('★4上限: 隠し部屋の宝箱は対象', isStarCappedChestId('hidden-3-f0-chest') === true);
check('★4上限: 追加の隠し扉の宝箱も対象', isStarCappedChestId('hidden-12-room6-chest') === true
  && capChestEquipRarity('hidden-12-room6-chest', 5) === 4);
check('★4上限: 通常の宝箱は対象外', isStarCappedChestId('stage3-f2-fixed-chest') === false
  && isStarCappedChestId('stage3-f1-secret-melon') === false
  && isStarCappedChestId(null) === false);
check('★4上限: ★5は★4に切り下げられる', capChestEquipRarity('stage2-f1-switch-treasure', 5) === 4);
check('★4上限: ★3はそのまま', capChestEquipRarity('stage2-f1-switch-treasure', 3) === 3);
check('★4上限: 対象外の★5はそのまま', capChestEquipRarity('stage3-f2-fixed-chest', 5) === 5);

// ---- ゼリーの床 ----
check('ゼリー: 速さが足りなければ滑らない', computeJellySlideDirection(0.2, 0.1) === null);
check('ゼリー: 滑る向きは正規化される', (() => {
  const d = computeJellySlideDirection(3, 4);
  return d && Math.abs(d.dx - 0.6) < 1e-9 && Math.abs(d.dz - 0.8) < 1e-9;
})());
check('ゼリー: 矩形の中だけがゼリー', (() => {
  const rects = [{ minX: -2, maxX: 2, minZ: -1, maxZ: 1, kind: 'jelly' }];
  return jellyRectAt(rects, 0, 0) !== null && jellyRectAt(rects, 3, 0) === null && jellyRectAt(rects, 0, 2) === null;
})());

// ---- ステージ2 水位 ----
{
  const COLS = 9, ROWS = 9;
  const closed = generateWagashiMaze(COLS, ROWS);
  const open = generateWagashiMaze(COLS, ROWS, { openPond: true });
  const pond = wagashiPondRect(COLS, ROWS);
  // 池底のセル (橋の行ではない南のセル。金の宝箱の場所)
  const pondCenter = { r: pond.r0 + pond.h - 1, c: pond.c0 + 1 };
  const distClosed = bfsDistances(closed, COLS, ROWS, 0, 0);
  const distOpen = bfsDistances(open, COLS, ROWS, 0, 0);
  check('水位: 閉じた池の中心には届かない', distClosed[pondCenter.r][pondCenter.c] < 0);
  check('水位: 開けた池の中心には届く(水を抜いた状態)', distOpen[pondCenter.r][pondCenter.c] >= 0);
  const perim = wagashiPondPerimeterEdges(COLS, ROWS);
  check('水位: 池の周囲の辺がある(塞ぐ対象)', perim.length >= 8, 'edges=' + perim.length);
  // 周囲の辺を全部閉じると、橋だけが渡れる状態に戻る
  const refilled = cloneMazeGrid(open);
  for (const e of perim) setMazeEdge(refilled, e.r, e.c, e.dir, false);
  const distRefilled = bfsDistances(refilled, COLS, ROWS, 0, 0);
  const bridgeR = wagashiBridgeR(COLS, ROWS);
  check('水位: 水を戻すと池底には届かない', distRefilled[pondCenter.r][pondCenter.c] < 0);
  check('水位: 水を戻しても橋は渡れる', distRefilled[bridgeR][pond.c0 + 1] >= 0 && distRefilled[ROWS - 1][COLS - 1] >= 0);
  // 橋の出入口を閉じても池底経由で向こう側へ行ける (詰み防止)
  const drained = cloneMazeGrid(open);
  for (const e of wagashiBridgeGateEdges(COLS, ROWS)) setMazeEdge(drained, e.r, e.c, e.dir, false);
  const distDrained = bfsDistances(drained, COLS, ROWS, 0, 0);
  check('水位: 水を抜くと池底経由で向こう側へ行ける', distDrained[ROWS - 1][COLS - 1] >= 0);
  check('水位: 水を抜いても水門のセルへ戻れる', distDrained[bridgeR][pond.c0 - 1] >= 0);
  const shifted = generateWagashiMaze(COLS, ROWS, { bridgeShift: 1, openPond: true });
  check('水位: 2階の橋はずれる(行5)', wagashiBridgeR(COLS, ROWS, 1) === 5
    && bfsDistances(shifted, COLS, ROWS, 0, 0)[ROWS - 1][COLS - 1] >= 0);
}

// ---- ステージ3 ゼリーの直線 ----
{
  const grid = generateMaze(11, 11);
  braidMaze(grid, 11, 11);
  const run = findStage3JellyRun(grid, 11, 11);
  check('ゼリー: 実際の迷路で直線が見つかるか、無ければ null', run === null || run.cells.length >= 5);
  if (run) {
    const cells = run.cells;
    let straight = true;
    for (let i = 1; i < cells.length; i++) {
      const a = cells[i - 1], b = cells[i];
      if (!(a.r === b.r && b.c === a.c + 1) && !(a.c === b.c && b.r === a.r + 1)) straight = false;
    }
    check('ゼリー: 直線のセルは連続している', straight);
  }
}

// ---- 2階改変ヘルパー ----
{
  const grid = generateMaze(11, 11);
  braidMaze(grid, 11, 11);
  const goal = findFarthestCell(grid, 11, 11);
  const edge = findMazeShortcutEdge(grid, 11, 11, goal);
  check('ショートカット: 4以上短くなる辺が見つかるか null', edge === null || edge.saving >= 4);
  if (edge) {
    const before = bfsDistances(grid, 11, 11, 0, 0)[goal.r][goal.c];
    setMazeEdge(grid, edge.r, edge.c, edge.dir, true);
    const after = bfsDistances(grid, 11, 11, 0, 0)[goal.r][goal.c];
    check('ショートカット: 開くとゴールまで短くなる', after < before && before - after === edge.saving);
    setMazeEdge(grid, edge.r, edge.c, edge.dir, false);
  }
  const windowObj = { storyFlags: {} };
  const applyMazeDoorShift = makeDoorShift(windowObj);
  const reachBefore = mazeReachableCount(grid, 11, 11);
  const first = applyMazeDoorShift(grid, 11, 11, goal, 3);
  check('扉のずれ: 初回入場ではずらさない', first === false && windowObj.storyFlags.stage3F2DoorShifted === true);
  const second = applyMazeDoorShift(grid, 11, 11, goal, 3);
  const reachAfter = mazeReachableCount(grid, 11, 11);
  check('扉のずれ: 2回目以降はずらしても到達可能性は保たれる',
    reachAfter >= reachBefore && bfsDistances(grid, 11, 11, 0, 0)[goal.r][goal.c] >= 0,
    'shifted=' + second + ' reach ' + reachBefore + '->' + reachAfter);
}

// ---- 静的な配線チェック ----
check('隠し基盤: ひび割れ・落とし穴・音の手がかりが maze-generate にある',
  /function spawnCrackedSecret/.test(genSrc)
  && /function spawnHiddenPitfall/.test(genSrc)
  && /function spawnReturnLadder/.test(genSrc)
  && /soundText/.test(genSrc));
check('隠し基盤: 既存の隠し部屋にも音の手がかりが入った',
  !/壁の向こうで 何か音がする/.test(fs.readFileSync(path.join(root, 'js', 'hidden-rooms.ts'), 'utf8')));
check('栄養の扉: ステージ2・3の隠し入口に配置されている',
  /'stage2-f1-nutrition-door'/.test(stage2Src)
  && /'stage2-f2-nutrition-door'/.test(stage2Src)
  && /'stage3-f1-nutrition-door'/.test(stage3Src));
check('栄養の扉: 開かないとき必要な栄養素が分かる表示がある',
  /の仲間がいると開きそうだ/.test(genSrc) && /NUTRIENT_DOOR_COLORS/.test(genSrc));
check('ゼリーの床: ステージ3に配置され、落とし穴と宝箱がある',
  /addJellyRect\(/.test(stage3Src) && /addJellyPitfall\(/.test(stage3Src));
check('色の順番パズル: 間違えるとリセットされる配線がある',
  /fruitColorOrderVerdict\(/.test(genSrc) && /順番がちがうみたい/.test(genSrc));
check('偽の部屋: 棚が倒れて入口がふさがる配線がある',
  /function updateStage3FakeRoom/.test(stage3Src) && /棚が倒れて 入口がふさがった/.test(stage3Src));
check('固定IDの宝箱は維持されている',
  /'stage2-f1-switch-treasure'/.test(stage2Src)
  && /'stage3-f1-fruit-parlor'/.test(stage3Src)
  && /'stage3-f2-fixed-chest'/.test(stage3Src));
check('旧い隠し (placeHiddenStageSecret) はステージ2・3から外れた',
  !/placeHiddenStageSecret/.test(stage2Src) && !/placeHiddenStageSecret/.test(stage3Src));
check('深い隠しの家具がカタログにあり宝箱抽選から外れている',
  /key: 'bamboolantern'/.test(decorSrc)
  && /key: 'fruitshelf'/.test(decorSrc)
  && /d\.source !== 'hidden'/.test(decorSrc));
check('毎フレームの更新が main に配線されている',
  /updateNutritionDoors/.test(mainSrc)
  && /updateCrackedSecrets/.test(mainSrc)
  && /updateHiddenPitfalls/.test(mainSrc)
  && /updateJellyFloors/.test(mainSrc)
  && /updateStage2Watergate/.test(mainSrc)
  && /updateStage3FakeRoom/.test(mainSrc));
check('敵と宝箱の数は変えていない',
  /while \(spawned < 8 && guard < 500\)/.test(stage2Src)
  && /while \(spawned < 10 && guard < 500\)/.test(stage2Src)
  && /while \(spawned < 8 && guard < 500\)/.test(stage3Src)
  && /while \(spawned < 10 && guard < 500\)/.test(stage3Src));

console.log('');
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
