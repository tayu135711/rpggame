// 迷宮再設計 Phase 3 ステージ6(魚介のしま)のテスト
// (node test/test_maze_phase3_s6.js)
// 2026-12-09: 潮の満ち引き・回転寿司のベルト・金の皿の門・
// 回転寿司の迷宮(2階)の純粋関数、到達可能性、配置台帳、配線を検証する。
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

const stage6Src = read('js/maze-stage6.ts');
const genSrc = read('js/maze-generate.ts');
const mainSrc = read('js/main.ts');
const configSrc = read('js/config.ts');
const decorSrc = read('js/island-decoration.ts');
const modelsSrc = read('js/models-scenery.ts');

// ---- ソースから定数・セル表を取り出す(テスト側で写さない) ----
function numConst(src, name) {
  const m = src.match(new RegExp('const ' + name + '\\s*=\\s*([0-9]+(?:\\.[0-9]+)?)'));
  return m ? Number(m[1]) : null;
}
function cellArray(src, name) {
  const m = src.match(new RegExp('const ' + name + '[^=]*= \\[([\\s\\S]*?)\\];'));
  if (!m) return null;
  const cells = [];
  const re = /\{\s*r:\s*(\d+),\s*c:\s*(\d+)(?:,\s*kind:\s*'(\w+)')?\s*\}/g;
  let mm;
  while ((mm = re.exec(m[1])) !== null) {
    const cell = { r: Number(mm[1]), c: Number(mm[2]) };
    if (mm[3]) cell.kind = mm[3];
    cells.push(cell);
  }
  return cells;
}
function cellConst(src, name) {
  const m = src.match(new RegExp('const ' + name + '\\s*=\\s*\\{\\s*r:\\s*(\\d+),\\s*c:\\s*(\\d+)\\s*\\}'));
  return m ? { r: Number(m[1]), c: Number(m[2]) } : null;
}
function seatsConst(src) {
  const m = src.match(/const SUSHI_SEATS[^=]*= \[([\s\S]*?)\];/);
  if (!m) return null;
  const seats = [];
  const re = /\{\s*name:\s*'([^']+)',\s*r0:\s*(\d+),\s*c0:\s*(\d+),\s*h:\s*(\d+),\s*w:\s*(\d+),\s*doorRing:\s*\{\s*r:\s*(\d+),\s*c:\s*(\d+)\s*\}\s*\}/g;
  let mm;
  while ((mm = re.exec(m[1])) !== null) {
    seats.push({
      name: mm[1], r0: Number(mm[2]), c0: Number(mm[3]), h: Number(mm[4]), w: Number(mm[5]),
      doorRing: { r: Number(mm[6]), c: Number(mm[7]) },
    });
  }
  return seats;
}

const TIDE_HALF = numConst(stage6Src, 'STAGE6_TIDE_HALF_MS');
const TIDE_WARN = numConst(stage6Src, 'STAGE6_TIDE_WARN_MS');
const BELT_SPEED = numConst(stage6Src, 'STAGE6_BELT_SPEED');
const BELT_HALF_WIDTH = numConst(stage6Src, 'STAGE6_BELT_HALF_WIDTH');
const BELT_REVERSE = numConst(stage6Src, 'STAGE6_BELT_REVERSE_MS');
const BELT_REVERSE_WARN = numConst(stage6Src, 'STAGE6_BELT_REVERSE_WARN_MS');
const GOLD_WINDOW = numConst(stage6Src, 'STAGE6_GOLD_GATE_WINDOW');
const GOLD_GRACE = numConst(stage6Src, 'STAGE6_GOLD_GATE_GRACE_MS');
const GOLD_LEAD = numConst(stage6Src, 'STAGE6_GOLD_PLATE_LEAD');
const F1_BELT_CELLS = cellArray(stage6Src, 'STAGE6_F1_BELT_CELLS');
const F1_BELT_EXITS = cellArray(stage6Src, 'STAGE6_F1_BELT_EXITS');
const RING_CELLS = cellArray(stage6Src, 'SUSHI_RING_CELLS');
const SEATS = seatsConst(stage6Src);
const BRIDGE_CELL = cellConst(stage6Src, 'STAGE6_TIDE_BRIDGE_CELL');
const BRANCH_CHEST_CELL = cellConst(stage6Src, 'STAGE6_F1_BRANCH_CHEST_CELL');
const BOSS_CELL = cellConst(stage6Src, 'SUSHI_BOSS_CELL');
const GATE_RING_CELL = cellConst(stage6Src, 'SUSHI_GATE_RING_CELL');
const HEAL_CELL = cellConst(stage6Src, 'SUSHI_HEAL_CELL');
const WATERFALL_CELL = cellConst(stage6Src, 'SUSHI_WATERFALL_CELL');

check('定数: 潮は満潮45秒/干潮45秒(周期90秒)、警告は5秒前',
  TIDE_HALF === 45000 && TIDE_WARN === 5000, `half=${TIDE_HALF} warn=${TIDE_WARN}`);
check('定数: ベルト反転は60秒ごと・警告5秒前、金の皿の窓±3.2・保持2秒',
  BELT_REVERSE === 60000 && BELT_REVERSE_WARN === 5000 && GOLD_WINDOW === 3.2 && GOLD_GRACE === 2000,
  `reverse=${BELT_REVERSE} warn=${BELT_REVERSE_WARN} window=${GOLD_WINDOW} grace=${GOLD_GRACE}`);
check('定数: ベルトの速さは歩き(4.8)より遅く、帯はセルの半分より細い',
  BELT_SPEED > 0 && BELT_SPEED < 4.8 && BELT_HALF_WIDTH < 2, `speed=${BELT_SPEED} halfWidth=${BELT_HALF_WIDTH}`);
check('セル表: 1階ベルト20セル・降り口3つ・2階の輪16セル・席7つ',
  F1_BELT_CELLS && F1_BELT_CELLS.length === 20 && F1_BELT_EXITS && F1_BELT_EXITS.length === 3
  && RING_CELLS && RING_CELLS.length === 16 && SEATS && SEATS.length >= 6 && SEATS.length <= 8,
  `belt=${F1_BELT_CELLS && F1_BELT_CELLS.length} exits=${F1_BELT_EXITS && F1_BELT_EXITS.length} ring=${RING_CELLS && RING_CELLS.length} seats=${SEATS && SEATS.length}`);

// ---- 実コードの読み込み ----
const stage6TideStateAt = loadActualFunction('js/maze-stage6.ts', 'stage6TideStateAt', {
  STAGE6_TIDE_HALF_MS: TIDE_HALF, STAGE6_TIDE_WARN_MS: TIDE_WARN,
}).invoke;
const stage6TidePushTarget = loadActualFunction('js/maze-stage6.ts', 'stage6TidePushTarget').invoke;
const stage6BuildBeltLoop = loadActualFunction('js/maze-stage6.ts', 'stage6BuildBeltLoop').invoke;
const stage6BeltPointAt = loadActualFunction('js/maze-stage6.ts', 'stage6BeltPointAt').invoke;
const stage6BeltNearest = loadActualFunction('js/maze-stage6.ts', 'stage6BeltNearest').invoke;
const stage6BeltDriftAt = loadActualFunction('js/maze-stage6.ts', 'stage6BeltDriftAt', {
  stage6BeltNearest, STAGE6_BELT_HALF_WIDTH: BELT_HALF_WIDTH,
}).invoke;
const stage6BeltCircDist = loadActualFunction('js/maze-stage6.ts', 'stage6BeltCircDist').invoke;
const stage6BeltDirectionAt = loadActualFunction('js/maze-stage6.ts', 'stage6BeltDirectionAt', {
  STAGE6_BELT_REVERSE_MS: BELT_REVERSE, STAGE6_BELT_REVERSE_WARN_MS: BELT_REVERSE_WARN,
}).invoke;
const stage6BeltPlateSAt = loadActualFunction('js/maze-stage6.ts', 'stage6BeltPlateSAt', {
  STAGE6_BELT_REVERSE_MS: BELT_REVERSE,
}).invoke;
const stage6GoldPlateInWindow = loadActualFunction('js/maze-stage6.ts', 'stage6GoldPlateInWindow', {
  stage6BeltCircDist, STAGE6_GOLD_GATE_WINDOW: GOLD_WINDOW,
}).invoke;
const chocoRiverRemoveUpstreamComponent = loadActualFunction('js/maze-generate.ts', 'chocoRiverRemoveUpstreamComponent').invoke;
const chocoRiverConflictsBelt = loadActualFunction('js/maze-generate.ts', 'chocoRiverConflictsBelt').invoke;
const stage6TideBadgeText = loadActualFunction('js/maze-stage6.ts', 'stage6TideBadgeText').invoke;
const stage6BeltDirMap = loadActualFunction('js/maze-stage6.ts', 'stage6BeltDirMap').invoke;
const stage6BeltStripeOffset = loadActualFunction('js/maze-stage6.ts', 'stage6BeltStripeOffset').invoke;
const stage6GoldGateGlow = loadActualFunction('js/maze-stage6.ts', 'stage6GoldGateGlow', {
  STAGE6_GOLD_GATE_WINDOW: GOLD_WINDOW,
}).invoke;
const validateChocoRiverPlacement = loadActualFunction('js/maze-generate.ts', 'validateChocoRiverPlacement').invoke;
const surpriseIsNearHotspot = loadActualFunction('js/maze-generate.ts', 'surpriseIsNearHotspot').invoke;
const findSurpriseRiverSegments = loadActualFunction('js/maze-generate.ts', 'findSurpriseRiverSegments', {
  surpriseIsNearHotspot, CHOCO_RIVER_MAX_CELLS: numConst(genSrc, 'CHOCO_RIVER_MAX_CELLS') || 4,
}).invoke;
const createPlacementLedger = loadActualFunction('js/maze-generate.ts', 'createPlacementLedger').invoke;
const cloneMazeGrid = loadActualFunction('js/maze-generate.ts', 'cloneMazeGrid').invoke;
const setMazeEdge = loadActualFunction('js/maze-generate.ts', 'setMazeEdge').invoke;
const findFarthestCell = loadActualFunction('js/maze-generate.ts', 'findFarthestCell').invoke;
const generateSeafoodValleyMaze = loadActualFunction('js/maze-stage6.ts', 'generateSeafoodValleyMaze', {
  SEAFOOD_VALLEY_COLS: 15, SEAFOOD_VALLEY_ROWS: 7,
  currentMazeRooms: [], window: {}, generateMaze: () => null,
}).invoke;
const seafoodUnwalkableKeys = loadActualFunction('js/maze-stage6.ts', 'seafoodUnwalkableKeys').invoke;
const generateSushiMaze = loadActualFunction('js/maze-stage6.ts', 'generateSushiMaze', {
  SUSHI_COLS: 11, SUSHI_ROWS: 11, SUSHI_RING_CELLS: RING_CELLS, SUSHI_SEATS: SEATS,
  currentMazeRooms: [], window: {}, generateMaze: () => null,
}).invoke;
const sushiUnwalkableKeys = loadActualFunction('js/maze-stage6.ts', 'sushiUnwalkableKeys', { seafoodUnwalkableKeys }).invoke;

// ---- 独立したグリッド検証ヘルパー ----
function edgeOpen(grid, r, c, nr, nc) {
  const a = grid[r] && grid[r][c], b = grid[nr] && grid[nr][nc];
  if (!a || !b) return false;
  if (nr === r - 1 && nc === c) return !a.walls.N && !b.walls.S;
  if (nr === r + 1 && nc === c) return !a.walls.S && !b.walls.N;
  if (nc === c - 1 && nr === r) return !a.walls.W && !b.walls.E;
  if (nc === c + 1 && nr === r) return !a.walls.E && !b.walls.W;
  return false;
}
function bfs(grid, cols, rows, sr, sc) {
  const dist = grid.map(row => row.map(() => -1));
  const q = [[sr, sc]];
  dist[sr][sc] = 0;
  while (q.length) {
    const [r, c] = q.shift();
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const nr = r + dr, nc = c + dc;
      if (nr < 0 || nr >= rows || nc < 0 || nc >= cols || dist[nr][nc] !== -1) continue;
      if (!edgeOpen(grid, r, c, nr, nc)) continue;
      dist[nr][nc] = dist[r][c] + 1;
      q.push([nr, nc]);
    }
  }
  return dist;
}
function walkableCell(grid, r, c) {
  const cell = grid[r] && grid[r][c];
  return !!cell && !(cell.walls.N && cell.walls.S && cell.walls.E && cell.walls.W);
}
function loopClosed(grid, cells) {
  for (let i = 0; i < cells.length; i++) {
    const a = cells[i], b = cells[(i + 1) % cells.length];
    if (Math.abs(a.r - b.r) + Math.abs(a.c - b.c) !== 1) return false;
    if (!edgeOpen(grid, a.r, a.c, b.r, b.c)) return false;
  }
  return true;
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

// ================= 潮 =================
console.log('--- 潮の周期と押し戻し ---');
{
  check('潮: 入場直後は満潮', stage6TideStateAt(0).high === true && stage6TideStateAt(0).msToSwitch === 45000);
  check('潮: 44,999msまで満潮、45,000msで干潮',
    stage6TideStateAt(44999).high === true && stage6TideStateAt(45000).high === false);
  check('潮: 89,999msまで干潮、90,000msで満潮に戻る(周期90秒)',
    stage6TideStateAt(89999).high === false && stage6TideStateAt(90000).high === true);
  check('潮: 警告は切り替わり5秒前だけ',
    stage6TideStateAt(39999).warn === false && stage6TideStateAt(40000).warn === true
    && stage6TideStateAt(84999).warn === false && stage6TideStateAt(85000).warn === true
    && stage6TideStateAt(10000).warn === false);
  check('潮: 半周期の番号が進む',
    stage6TideStateAt(0).halfIndex === 0 && stage6TideStateAt(45000).halfIndex === 1
    && stage6TideStateAt(90000).halfIndex === 2);

  const bridgeRect = { minX: -10, maxX: -6, minZ: -2, maxZ: 2 };
  const north = { x: -8, z: -6 }, south = { x: -8, z: 6 };
  const nicheRect = { minX: 10, maxX: 16, minZ: -14, maxZ: -10 };
  const nicheShore = { x: 8, z: -12 };
  const nearNorth = stage6TidePushTarget(-8, -1, bridgeRect, north, south, nicheRect, nicheShore);
  const nearSouth = stage6TidePushTarget(-8, 1, bridgeRect, north, south, nicheRect, nicheShore);
  const inNiche = stage6TidePushTarget(13, -12, bridgeRect, north, south, nicheRect, nicheShore);
  const outside = stage6TidePushTarget(0, 0, bridgeRect, north, south, nicheRect, nicheShore);
  check('押し戻し: 橋の上では近い方の岸へ戻る',
    nearNorth === north && nearSouth === south);
  check('押し戻し: 小部屋の中では岸へ戻る', inNiche === nicheShore);
  check('押し戻し: 潮のセルの外では何も起きない', outside === null);
  check('押し戻し: 矩形が無ければ null',
    stage6TidePushTarget(-8, 0, null, null, null, null, null) === null);
}

// ================= ベルト幾何 =================
console.log('--- ベルトの幾何と逆走防止 ---');
const CELL = 4;
const f1World = (cell) => ({ x: (cell.c - 7) * CELL, z: (cell.r - 3) * CELL });
const f1Loop = stage6BuildBeltLoop(F1_BELT_CELLS.map(f1World));
{
  check('ベルト: 1階の周回長は20セル×4=80', Math.abs(f1Loop.total - 80) < 1e-9, `total=${f1Loop.total}`);
  const p0 = stage6BeltPointAt(f1Loop, 0);
  const pWrap = stage6BeltPointAt(f1Loop, f1Loop.total);
  const pNext = stage6BeltPointAt(f1Loop, CELL);
  check('ベルト: 周回距離0と1周後は同じ場所(周回する)',
    Math.abs(p0.x - pWrap.x) < 1e-9 && Math.abs(p0.z - pWrap.z) < 1e-9);
  check('ベルト: 1セル進むと次のセルの中心に着く',
    Math.abs(pNext.x - f1World(F1_BELT_CELLS[1]).x) < 1e-9 && Math.abs(pNext.z - f1World(F1_BELT_CELLS[1]).z) < 1e-9);
  check('ベルト: 負の周回距離も巻き戻る',
    Math.abs(stage6BeltPointAt(f1Loop, -CELL).x - f1World(F1_BELT_CELLS[19]).x) < 1e-9);

  const mid = f1World({ r: 2, c: 3 }); // 東向き区間の真ん中
  const drift = stage6BeltDriftAt(f1Loop, mid.x, mid.z, 1);
  const driftRev = stage6BeltDriftAt(f1Loop, mid.x, mid.z, -1);
  check('ベルト: 帯の真ん中では経路の向きに運ばれる',
    drift && Math.abs(drift.dx - 1) < 1e-9 && Math.abs(drift.dz) < 1e-9, JSON.stringify(drift));
  check('ベルト: 向きが逆なら運ばれる向きも逆になる',
    driftRev && Math.abs(driftRev.dx + 1) < 1e-9 && Math.abs(driftRev.dz) < 1e-9);
  check('ベルト: 帯の縁(半幅1.05の内側)ではまだ運ばれる',
    stage6BeltDriftAt(f1Loop, mid.x, mid.z + 1.0, 1) !== null);
  check('ベルト: 帯の外では運ばれない(歩いて通れる=本線がベルトなしでも通れる)',
    stage6BeltDriftAt(f1Loop, mid.x, mid.z + 1.5, 1) === null
    && stage6BeltDriftAt(f1Loop, mid.x, mid.z - 1.5, 1) === null);
  check('ベルト: 経路が無ければ null', stage6BeltDriftAt(null, 0, 0, 1) === null);

  // 逆走不可: チョコの川の上流成分打ち消しを流用する
  const walkBack = chocoRiverRemoveUpstreamComponent(-4.8, 1.5, drift);
  const dashBack = chocoRiverRemoveUpstreamComponent(-6.96, 0, drift);
  const walkFwd = chocoRiverRemoveUpstreamComponent(4.8, 0, drift);
  const walkSide = chocoRiverRemoveUpstreamComponent(0, 4.8, drift);
  check('逆走防止: ベルトと逆向きの歩き成分が消え、横成分は残る(降りられる)',
    walkBack.x === 0 && walkBack.z === 1.5, JSON.stringify(walkBack));
  check('逆走防止: ダッシュでも逆向き成分は消える', dashBack.x === 0 && dashBack.z === 0);
  check('逆走防止: ベルトと同じ向きはそのまま進める', walkFwd.x === 4.8 && walkFwd.z === 0);
  check('逆走防止: 真横の移動はそのまま(降り口で横に歩ける)', walkSide.x === 0 && walkSide.z === 4.8);

  check('円環距離: 周回をまたいだ距離が測れる',
    stage6BeltCircDist(1, 79, 80) === 2 && stage6BeltCircDist(10, 30, 80) === 20);
}

// ================= 金の皿の門 =================
console.log('--- 金の皿の門とベルト反転 ---');
const ringWorld = (cell) => ({ x: (cell.c - 5) * CELL, z: (cell.r - 5) * CELL });
const ringLoop = stage6BuildBeltLoop(RING_CELLS.map(ringWorld));
const gateIndex = RING_CELLS.findIndex(cell => cell.r === GATE_RING_CELL.r && cell.c === GATE_RING_CELL.c);
const gateS = gateIndex * CELL;
{
  check('金の皿: 2階の周回長は16セル×4=64、門は周回距離40',
    Math.abs(ringLoop.total - 64) < 1e-9 && gateS === 40, `total=${ringLoop.total} gateS=${gateS}`);
  check('反転: 最初は経路順、60秒で逆、120秒で戻る',
    stage6BeltDirectionAt(0).dirSign === 1 && stage6BeltDirectionAt(59999).dirSign === 1
    && stage6BeltDirectionAt(60000).dirSign === -1 && stage6BeltDirectionAt(120000).dirSign === 1);
  check('反転: 警告は反転の5秒前だけ',
    stage6BeltDirectionAt(54999).warn === false && stage6BeltDirectionAt(55000).warn === true
    && stage6BeltDirectionAt(10000).warn === false);

  // 10分間を100ms刻みで回し、門の開閉周期を測る(皿の初期位置は実コードどおり門の26手前)
  const goldStartS = (((gateS - GOLD_LEAD) % ringLoop.total) + ringLoop.total) % ringLoop.total;
  const step = 100;
  let inWindow = false, runStart = 0, lastRunEnd = null, firstStart = null;
  let maxGap = 0, minRun = Infinity, runCount = 0;
  for (let t = 0; t <= 600000; t += step) {
    const s = stage6BeltPlateSAt(t, goldStartS, BELT_SPEED, ringLoop.total);
    const now = stage6GoldPlateInWindow(s, gateS, ringLoop.total);
    if (now && !inWindow) {
      runStart = t;
      if (firstStart === null) firstStart = t;
      if (lastRunEnd !== null) maxGap = Math.max(maxGap, t - lastRunEnd);
      runCount++;
    }
    if (!now && inWindow) {
      minRun = Math.min(minRun, t - runStart);
      lastRunEnd = t;
    }
    inWindow = now;
  }
  check('金の皿: 門は繰り返し開く(10分で複数回)', runCount >= 10, `runs=${runCount}`);
  check('金の皿: 最初の開門まで15秒以内(入ってすぐ待たされすぎない)',
    firstStart !== null && firstStart <= 15000, `first=${firstStart}ms`);
  check('金の皿: 閉まっている最長が約22秒以内(必ず周回してくる=詰まない)',
    maxGap <= 23000, `maxGap=${maxGap}ms`);
  check('金の皿: 開いている時間は保持2秒込みで3.8秒以上ある(通り抜けられる)',
    minRun + GOLD_GRACE >= 3800, `minRun=${minRun}ms grace=${GOLD_GRACE}ms`);

  // 純粋関数の皿位置と、実行時の積分(向き×速さ×dt)の一致
  let sInc = goldStartS, maxDiff = 0;
  const dt = 0.1;
  for (let t = 0; t < 180; t += dt) {
    const dir = stage6BeltDirectionAt(Math.round(t * 1000)).dirSign;
    sInc = (((sInc + dir * BELT_SPEED * dt) % ringLoop.total) + ringLoop.total) % ringLoop.total;
    const sPure = stage6BeltPlateSAt(Math.round((t + dt) * 1000), goldStartS, BELT_SPEED, ringLoop.total);
    maxDiff = Math.max(maxDiff, stage6BeltCircDist(sInc, sPure, ringLoop.total));
  }
  check('金の皿: 純粋関数の位置と実行時の積分が一致する', maxDiff < 0.4, `maxDiff=${maxDiff.toFixed(3)}`);
}

// ================= 1階の到達可能性 =================
console.log('--- 1階(渓谷)の到達可能性 ---');
{
  const grid = generateSeafoodValleyMaze(15, 7);
  const goal = findFarthestCell(grid, 15, 7);
  check('1階: 階段(ゴール)は南東の端', goal.r === 6 && goal.c === 14, `goal=${goal.r},${goal.c}`);

  const distOpen = bfs(grid, 15, 7, 0, 0);
  check('1階: 満潮(橋あり)で入口→階段に到達できる', distOpen[goal.r][goal.c] >= 0);

  const closed = cloneMazeGrid(grid);
  setMazeEdge(closed, 2, 5, 'S', false);
  setMazeEdge(closed, 3, 5, 'S', false);
  const distClosed = bfs(closed, 15, 7, 0, 0);
  check('1階: 干潮(橋なし)でも入口→階段に到達できる(本線は橋に依存しない)',
    distClosed[goal.r][goal.c] >= 0, `dist=${distClosed[goal.r][goal.c]}`);
  check('1階: 干潮では橋セルに入れない', distClosed[BRIDGE_CELL.r][BRIDGE_CELL.c] < 0);
  check('1階: 満潮では橋セルを通れる(近道が使える)', distOpen[BRIDGE_CELL.r][BRIDGE_CELL.c] >= 0);
  check('1階: 潮だまり小部屋の入口(0,1)に到達できる', distClosed[0][1] >= 0);

  check('1階: ベルトの輪が閉じている(全区間の辺が開いている)', loopClosed(grid, F1_BELT_CELLS));
  check('1階: ベルトの全セルが歩行可能で入口から到達できる',
    F1_BELT_CELLS.every(cell => walkableCell(grid, cell.r, cell.c) && distClosed[cell.r][cell.c] >= 0));

  const beltSet = new Set(F1_BELT_CELLS.map(cell => `${cell.r},${cell.c}`));
  check('1階: 降り口3つが全部ベルト上にある',
    F1_BELT_EXITS.every(exit => beltSet.has(`${exit.r},${exit.c}`)));
  const kinds = F1_BELT_EXITS.map(exit => exit.kind).sort();
  check('1階: 降り口の内訳は近道・宝箱の枝・隠しの着地点',
    JSON.stringify(kinds) === JSON.stringify(['chest', 'hidden', 'shortcut']), kinds.join(','));

  const shortcut = F1_BELT_EXITS.find(exit => exit.kind === 'shortcut');
  const chestExit = F1_BELT_EXITS.find(exit => exit.kind === 'chest');
  const hiddenExit = F1_BELT_EXITS.find(exit => exit.kind === 'hidden');
  const distFromShortcut = bfs(grid, 15, 7, shortcut.r, shortcut.c);
  check('1階: 近道の降り口から潮の橋を渡って南側へ行ける',
    distFromShortcut[4][5] >= 0 && distFromShortcut[BRIDGE_CELL.r][BRIDGE_CELL.c] >= 0);
  const distFromChestExit = bfs(closed, 15, 7, chestExit.r, chestExit.c);
  check('1階: 宝箱の枝の降り口から岩の横穴の宝箱へ行ける',
    distFromChestExit[BRANCH_CHEST_CELL.r][BRANCH_CHEST_CELL.c] >= 0);
  const distFromHiddenExit = bfs(closed, 15, 7, hiddenExit.r, hiddenExit.c);
  check('1階: 隠しの降り口から貝殻の模様の宝箱が出る橋(6,6)へ行ける',
    distFromHiddenExit[6][6] >= 0);

  // チョコの川: 戻りループが成立し、置ける区間がある
  const riverCells = [{ r: 2, c: 2 }, { r: 2, c: 3 }, { r: 2, c: 4 }];
  const vOpen = validateChocoRiverPlacement(grid, 15, 7, 0, 0, goal.r, goal.c, riverCells, 'x');
  check('1階: チョコの川の区間(行2)が配置検証を通る(満潮)', vOpen.ok === true, vOpen.reason);
  const vClosed = validateChocoRiverPlacement(closed, 15, 7, 0, 0, goal.r, goal.c, riverCells, 'x');
  check('1階: 橋を閉じた状態でも川の検証を通る(干潮でも戻りループが成立)',
    vClosed.ok === true, vClosed.reason);
  const segments = findSurpriseRiverSegments(grid, 15, 7, 0, 0, goal.r, goal.c);
  const anyValid = segments.some(seg =>
    validateChocoRiverPlacement(grid, 15, 7, 0, 0, goal.r, goal.c, seg.cells, seg.axis).ok);
  check('1階: 汎用配置の候補探索でも置ける川の区間が見つかる',
    anyValid === true, `segments=${segments.length}`);

  // 川とベルトの逆流防止: 行2は川もベルトも東向きで競合しない。
  // 行4の区間は川が東向き・ベルトが西向きで競合するため置けない。
  const beltDirs = stage6BeltDirMap(F1_BELT_CELLS);
  check('逆流防止: 行2の川(東向き)はベルトと競合しない',
    chocoRiverConflictsBelt(riverCells, 'x', vOpen.dirSign, beltDirs) === false,
    `dirSign=${vOpen.dirSign}`);
  const row4Cells = [{ r: 4, c: 6 }, { r: 4, c: 7 }];
  const vRow4 = validateChocoRiverPlacement(grid, 15, 7, 0, 0, goal.r, goal.c, row4Cells, 'x');
  check('逆流防止: 行4の川(東向き)は西向きベルトと競合する',
    vRow4.ok === true && chocoRiverConflictsBelt(row4Cells, 'x', vRow4.dirSign, beltDirs) === true,
    `ok=${vRow4.ok} dirSign=${vRow4.dirSign} reason=${vRow4.reason}`);
  check('逆流防止: ベルト表が無いフロアでは競合判定をしない',
    chocoRiverConflictsBelt(riverCells, 'x', 1, null) === false);
  // 2階の輪は反転するため重ね禁止(null)。輪の区間は川にできない
  const ringDirs = new Map(RING_CELLS.map(cell => [`${cell.r},${cell.c}`, null]));
  check('逆流防止: 2階の輪の区間は川と競合する(反転のため重ね禁止)',
    chocoRiverConflictsBelt([{ r: 7, c: 5 }, { r: 7, c: 6 }], 'x', 1, ringDirs) === true
    && chocoRiverConflictsBelt([{ r: 3, c: 5 }, { r: 3, c: 6 }], 'x', 1, ringDirs) === true);
  // ベルトの向き表: 行2は東、行4は西、東の縦列は南
  check('ベルト向き表: 行2=東・行4=西・(3,8)=南',
    beltDirs.get('2,3').dx === 1 && beltDirs.get('4,6').dx === -1 && beltDirs.get('3,8').dz === 1);
}

// ================= 2階の到達可能性 =================
console.log('--- 2階(回転寿司の迷宮)の到達可能性 ---');
{
  const grid = generateSushiMaze(11, 11);
  const dist = bfs(grid, 11, 11, 0, 0);

  check('2階: 輪が閉じている(全区間の辺が開いている)', loopClosed(grid, RING_CELLS));
  check('2階: 輪の全セルが入口から到達できる',
    RING_CELLS.every(cell => dist[cell.r][cell.c] >= 0));

  const ringSet = new Set(RING_CELLS.map(cell => `${cell.r},${cell.c}`));
  let allSeatsReachable = true, allDoorsOk = true, allSeatsReturn = true;
  for (const seat of SEATS) {
    const cells = [];
    for (let r = seat.r0; r < seat.r0 + seat.h; r++) {
      for (let c = seat.c0; c < seat.c0 + seat.w; c++) cells.push({ r, c });
    }
    if (!cells.every(cell => dist[cell.r][cell.c] >= 0)) allSeatsReachable = false;
    if (!ringSet.has(`${seat.doorRing.r},${seat.doorRing.c}`)) allDoorsOk = false;
    // 席の前が輪でなく細道を挟む席は、細道1セル経由で輪へつながっていればよい
    // (席のセルから降り口まで2歩以内)
    const distToDoor = bfs(grid, 11, 11, seat.doorRing.r, seat.doorRing.c);
    const nearestSeatStep = Math.min(...cells.map(cell => distToDoor[cell.r][cell.c]));
    if (!(nearestSeatStep >= 1 && nearestSeatStep <= 2)) allDoorsOk = false;
    const center = cells[Math.floor(cells.length / 2)];
    const distFromSeat = bfs(grid, 11, 11, center.r, center.c);
    const returnsToRing = RING_CELLS.some(cell => distFromSeat[cell.r][cell.c] >= 0)
      && distFromSeat[seat.doorRing.r][seat.doorRing.c] >= 0;
    if (!returnsToRing) allSeatsReturn = false;
  }
  check('2階: 全席のセルが入口から到達できる', allSeatsReachable);
  check('2階: 全席の降り口が輪の上にある', allDoorsOk);
  check('2階: 全席からベルト(輪)へ戻れる', allSeatsReturn);

  check('2階: 金の皿の門の辺(6,5)-(7,5)がグリッド上は開いている',
    edgeOpen(grid, 6, 5, 7, 5));
  let kitchenSealed = true;
  for (let r = 4; r <= 6; r++) {
    for (let c = 4; c <= 6; c++) {
      for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const nr = r + dr, nc = c + dc;
        if (nr >= 4 && nr <= 6 && nc >= 4 && nc <= 6) continue;
        if (r === 6 && c === 5 && nr === 7 && nc === 5) continue; // 金の皿の門
        if (edgeOpen(grid, r, c, nr, nc)) kitchenSealed = false;
      }
    }
  }
  check('2階: 厨房の入口は金の皿の門だけ(迂回路がない)', kitchenSealed);
  check('2階: 門が開いていればボスの間へ到達できる', dist[BOSS_CELL.r][BOSS_CELL.c] >= 0);

  const gateClosed = cloneMazeGrid(grid);
  setMazeEdge(gateClosed, 6, 5, 'S', false);
  const distGateClosed = bfs(gateClosed, 11, 11, 0, 0);
  check('2階: 門が閉まっている間はボスの間に入れない',
    distGateClosed[BOSS_CELL.r][BOSS_CELL.c] < 0);
  check('2階: 門が閉まっていても全席と輪は回れる(門の前で待てる)',
    SEATS.every(seat => distGateClosed[seat.r0][seat.c0] >= 0)
    && RING_CELLS.every(cell => distGateClosed[cell.r][cell.c] >= 0));
  check('2階: ベルトに乗らなくても入口から門の前へ歩いて行ける',
    distGateClosed[GATE_RING_CELL.r][GATE_RING_CELL.c] >= 0);

  const southSeat = SEATS.find(seat => seat.name === '南の席');
  const swSeat = SEATS.find(seat => seat.name === '南西の席');
  const inSeat = (seat, cell) => seat && cell.r >= seat.r0 && cell.r < seat.r0 + seat.h
    && cell.c >= seat.c0 && cell.c < seat.c0 + seat.w;
  check('2階: 回復スポットは南の席(ボス前の静かな間)にある',
    inSeat(southSeat, HEAL_CELL) && dist[HEAL_CELL.r][HEAL_CELL.c] >= 0);
  check('2階: 滝は南西の席にある', inSeat(swSeat, WATERFALL_CELL) && dist[WATERFALL_CELL.r][WATERFALL_CELL.c] >= 0);

  // 固定宝箱: 厨房・輪・門・回復・滝を除いて一番遠いセル
  let deep = { r: -1, c: -1, d: -1 };
  for (let r = 0; r < 11; r++) {
    for (let c = 0; c < 11; c++) {
      if (r >= 4 && r <= 6 && c >= 4 && c <= 6) continue;
      if (ringSet.has(`${r},${c}`)) continue;
      if (r === HEAL_CELL.r && c === HEAL_CELL.c) continue;
      if (r === WATERFALL_CELL.r && c === WATERFALL_CELL.c) continue;
      if (dist[r][c] > deep.d) deep = { r, c, d: dist[r][c] };
    }
  }
  check('2階: 固定宝箱は入口から一番遠い席のセル(南東の席の奥)',
    deep.r === 9 && deep.c === 9 && deep.d > 0, `deep=${deep.r},${deep.c} d=${deep.d}`);

  // トレーナーの関所(行き止まりの小部屋)が距離帯40〜60%にある
  const trainerDist = dist[2][4];
  const ratio = trainerDist / dist[BOSS_CELL.r][BOSS_CELL.c];
  const trainerCell = grid[2][4];
  const wallCount = ['N', 'S', 'E', 'W'].filter(d => trainerCell.walls[d]).length;
  check('2階: トレーナーの関所は行き止まりで距離帯40〜60%にある',
    wallCount >= 3 && ratio >= 0.4 && ratio <= 0.6, `dist=${trainerDist} ratio=${ratio.toFixed(2)} walls=${wallCount}`);
}

// ================= 配置台帳シミュレーション =================
console.log('--- 配置台帳(実コードの台帳で再現) ---');
{
  // 1階: 橋を閉じた台帳グリッド+ベルト除外
  const grid = generateSeafoodValleyMaze(15, 7);
  const goal = findFarthestCell(grid, 15, 7);
  const ledgerGrid = cloneMazeGrid(grid);
  setMazeEdge(ledgerGrid, 2, 5, 'S', false);
  setMazeEdge(ledgerGrid, 3, 5, 'S', false);
  const blocked = new Set(seafoodUnwalkableKeys(grid, 15, 7));
  for (const cell of F1_BELT_CELLS) blocked.add(`${cell.r},${cell.c}`);
  blocked.add(`${BRIDGE_CELL.r},${BRIDGE_CELL.c}`);
  blocked.add('6,6');
  const ledger = createPlacementLedger(ledgerGrid, 15, 7, goal.r, goal.c, {
    blockedKeys: blocked, rng: mulberry32(601),
  });
  ledger.claimFixed(0, 0, 'start');
  ledger.claimFixed(goal.r, goal.c, 'goal');
  for (const cell of F1_BELT_CELLS) {
    if (!ledger.isClaimed(cell.r, cell.c)) ledger.claimFixed(cell.r, cell.c, 'gimmick');
  }
  ledger.claimFixed(BRANCH_CHEST_CELL.r, BRANCH_CHEST_CELL.c, 'chest-fixed');
  ledger.claimFixed(6, 6, 'gimmick');
  const trainer = ledger.pick('trainer', { bandMin: 0.4, bandMax: 0.6, preferDeadEnd: true, minSeparation: 2, minDistFromStart: 3 });
  check('台帳1階: トレーナーが距離帯40〜60%に置ける',
    !!trainer && ledger.ratio(trainer.r, trainer.c) >= 0.4 && ledger.ratio(trainer.r, trainer.c) <= 0.6,
    trainer ? `cell=${trainer.r},${trainer.c}` : 'no spot');
  const chest = ledger.pick('chest', { bandMin: 0.25, minOffPath: 1, minSeparation: 2, minDistFromStart: 3 });
  check('台帳1階: 台帳の宝箱1個が置ける(岩の横穴の固定と合わせて2個)', !!chest);
  let enemies = 0;
  for (let i = 0; i < 6; i++) if (ledger.pick('enemy', { minSeparation: 2, minDistFromStart: 1 })) enemies++;
  check('台帳1階: 通常の敵6体が置ける(皿の敵2体と合わせて8体)', enemies === 6, `placed=${enemies}`);
  let decor = 0;
  for (let i = 0; i < 12; i++) if (ledger.pick('decor', { minSeparation: 1 })) decor++;
  check('台帳1階: 飾り12個が置ける', decor === 12, `placed=${decor}`);
  const issues = ledger.validate();
  check('台帳1階: 自己検証で問題がない', issues.length === 0, issues.join(' / '));
}
{
  // 2階: 輪・厨房・回復・滝を配置対象外にした台帳
  const grid = generateSushiMaze(11, 11);
  const blocked = new Set(sushiUnwalkableKeys(grid, 11, 11));
  for (const cell of RING_CELLS) blocked.add(`${cell.r},${cell.c}`);
  for (let r = 4; r <= 6; r++) for (let c = 4; c <= 6; c++) blocked.add(`${r},${c}`);
  blocked.add(`${HEAL_CELL.r},${HEAL_CELL.c}`);
  blocked.add(`${WATERFALL_CELL.r},${WATERFALL_CELL.c}`);
  const ledger = createPlacementLedger(grid, 11, 11, BOSS_CELL.r, BOSS_CELL.c, {
    blockedKeys: blocked, rng: mulberry32(602),
  });
  ledger.claimFixed(0, 0, 'start');
  ledger.claimFixed(BOSS_CELL.r, BOSS_CELL.c, 'goal');
  ledger.claimFixed(9, 9, 'chest-fixed');
  ledger.claimFixed(HEAL_CELL.r, HEAL_CELL.c, 'heal');
  ledger.claimFixed(WATERFALL_CELL.r, WATERFALL_CELL.c, 'gimmick');
  ledger.claimFixed(GATE_RING_CELL.r, GATE_RING_CELL.c, 'gimmick');
  const trainer = ledger.pick('trainer', { bandMin: 0.4, bandMax: 0.6, preferDeadEnd: true, minSeparation: 2, minDistFromStart: 3 });
  check('台帳2階: トレーナーが距離帯40〜60%に置ける',
    !!trainer && ledger.ratio(trainer.r, trainer.c) >= 0.4 && ledger.ratio(trainer.r, trainer.c) <= 0.6,
    trainer ? `cell=${trainer.r},${trainer.c} ratio=${ledger.ratio(trainer.r, trainer.c).toFixed(2)}` : 'no spot');
  const chest = ledger.pick('chest', { bandMin: 0.25, minOffPath: 1, minSeparation: 2, minDistFromStart: 3 });
  check('台帳2階: 台帳の宝箱が置ける余地がある', !!chest);
  let enemies = 0;
  for (let i = 0; i < 8; i++) if (ledger.pick('enemy', { minSeparation: 2, minDistFromStart: 1 })) enemies++;
  check('台帳2階: 通常の敵8体が置ける(皿の敵2体と合わせて10体)', enemies === 8, `placed=${enemies}`);
  let decor = 0;
  for (let i = 0; i < 12; i++) if (ledger.pick('decor', { minSeparation: 1 })) decor++;
  check('台帳2階: 飾り12個が置ける', decor === 12, `placed=${decor}`);
  const issues = ledger.validate();
  check('台帳2階: 自己検証で問題がない', issues.length === 0, issues.join(' / '));
}

// ================= 配線の静的チェック =================
console.log('--- 配線の静的チェック ---');
{
  check('固定ID: 潮だまり金箱 stage6-tide-niche-chest が残っている',
    stage6Src.includes("'stage6-tide-niche-chest'"));
  check('固定ID: 2階固定宝箱 stage6-f2-fixed-chest が残っている',
    stage6Src.includes("'stage6-f2-fixed-chest'"));
  check('隠し(浅): 貝殻の模様の宝箱 stage6-f1-shell-secret がある',
    stage6Src.includes("'stage6-f1-shell-secret'") && stage6Src.includes("kind: 'shell'"));
  check('宝箱: 2階の皿の宝箱 stage6-f2-chest-plate がある',
    stage6Src.includes("'stage6-f2-chest-plate'"));

  const plateCount = (kind) => (stage6Src.match(new RegExp(`addStage6Plate\\('${kind}'`, 'g')) || []).length;
  check('皿: 敵の皿4枚(1階2+2階2)・金の皿1・宝箱1・食材3・寿司1',
    plateCount('enemy') === 4 && plateCount('gold') === 1 && plateCount('chest') === 1
    && plateCount('ingredient') === 3 && plateCount('sushi') === 1,
    `enemy=${plateCount('enemy')} gold=${plateCount('gold')} chest=${plateCount('chest')} ingredient=${plateCount('ingredient')} sushi=${plateCount('sushi')}`);
  check('敵数: 1階は皿2+通常6=8体、2階は皿2+通常8=10体',
    stage6Src.includes('spawned < 6') && stage6Src.includes('spawned < 8'));
  check('回復スポットと船の舵輪の付与がある',
    stage6Src.includes('spawnHealSpot(') && stage6Src.includes("grantDecorationItem('shipwheel', 1)"));
  check('台帳: 両フロアが beginMazePlacement を使う',
    (stage6Src.match(/beginMazePlacement\((grid|ledgerGrid), cols, rows/g) || []).length >= 2);

  check('main配線: ベルトのドリフト取得と毎フレーム更新がある',
    mainSrc.includes('getStage6BeltDriftAt') && mainSrc.includes('updateStage6Belt(dt)'));
  check('main配線: ベルトでも上流成分打ち消し(逆走防止)を使う',
    /getStage6BeltDriftAt[\s\S]{0,400}chocoRiverRemoveUpstreamComponent/.test(mainSrc));
  check('config: ステージ6の2階サイズ上書き11x11がある',
    /6:\s*\{\s*2:\s*\{\s*cols:\s*11,\s*rows:\s*11\s*\}\s*\}/.test(configSrc));
  check('貝殻の模様: maze-generate に shell 種別と中身固定(きずぐすり)がある',
    genSrc.includes("'shell'") && genSrc.includes("chest.id === 'stage6-f1-shell-secret' ? 'potion'"));
  check('家具: 船の舵輪は hidden・攻撃+1',
    /key:\s*'shipwheel'[\s\S]{0,200}source:\s*'hidden'[\s\S]{0,80}effect:\s*\{\s*atk:\s*1\s*\}/.test(decorSrc));
  check('家具: 船の舵輪の見た目 buildShipWheelProp がある',
    modelsSrc.includes('function buildShipWheelProp()') && decorSrc.includes('buildShipWheelProp()'));

  // 選択肢は真面目→普通→面白の3トーン順で、主人公の返事に一人称がない
  const toneRe = /tone:\s*'(serious|normal|funny)',\s*lines:\s*\[\{\s*name:\s*'',\s*text:\s*'([^']*)'\s*\}\]/g;
  const tones = [];
  const texts = [];
  let tm;
  while ((tm = toneRe.exec(stage6Src)) !== null) { tones.push(tm[1]); texts.push(tm[2]); }
  check('選択肢: 真面目→普通→面白の順が3か所そろっている',
    JSON.stringify(tones) === JSON.stringify([
      'serious', 'normal', 'funny',
      'serious', 'normal', 'funny',
      'serious', 'normal', 'funny',
    ]), tones.join(','));
  check('選択肢: 主人公の返事に一人称(ぼく/わたし)がない',
    texts.every(t => !t.includes('ぼく') && !t.includes('わたし')), texts.join(' / '));

  // 読み取りやすさ(2026/12/10): 潮のバッジ・筋の動き・金の門の発光
  check('潮バッジ: 残り秒数が文言に入る',
    stage6TideBadgeText(true, 32000) === '満潮 （橋が使える） あと32秒'
    && stage6TideBadgeText(false, 4500) === '干潮 （道が開いている） あと5秒',
    stage6TideBadgeText(true, 32000) + ' / ' + stage6TideBadgeText(false, 4500));
  check('ベルトの筋: 押し流しの向きへ動き、区間内で循環する',
    // phase は向き込みで積算する(反転の瞬間に筋が鏡像位置へ跳ばないため)
    stage6BeltStripeOffset(0, 1, 1, 4) > stage6BeltStripeOffset(0, 0, 1, 4)
    && stage6BeltStripeOffset(0, -1, -1, 4) < stage6BeltStripeOffset(0, 0, -1, 4)
    && Math.abs(stage6BeltStripeOffset(0, 1.5, 1, 4) - stage6BeltStripeOffset(0, 1.5, -1, 4)) < 1e-9
    && Math.abs(stage6BeltStripeOffset(1, 4, 1, 4) - stage6BeltStripeOffset(1, 0, 1, 4)) < 1e-9);
  check('金の門の発光: 皿が近いほど強く、遠いと通常の強さ',
    stage6GoldGateGlow(0) > stage6GoldGateGlow(6)
    && stage6GoldGateGlow(6) > stage6GoldGateGlow(20)
    && stage6GoldGateGlow(20) === 0.35);
  check('潮の見た目: 水のパネル・砂色の道筋・橋の縁取りの配線がある',
    stage6Src.includes('buildStage6TideWaterPanel')
    && stage6Src.includes('stage6TideDoorPanel')
    && stage6Src.includes('stage6TidePathGroup')
    && stage6Src.includes('stage6TideBridgePanels'));
  check('潮の手がかり: バッジの残り秒数と5秒前の脈動がある',
    stage6Src.includes('stage6TideBadgeText(stage6TideHighApplied, st.msToSwitch)')
    && stage6Src.includes('stage6TidePulseMeshes'));
  check('逆流防止の配線: 両フロアがベルト向き表を渡し、配置側で競合を弾く',
    (stage6Src.match(/setChocoRiverBeltDirs/g) || []).length >= 2
    && genSrc.includes('chocoRiverConflictsBelt(cells, seed.axis, check.dirSign, chocoRiverBeltDirs)')
    && genSrc.includes('chocoRiverConflictsBelt(seg.cells, seg.axis, check.dirSign, chocoRiverBeltDirs)'));
  const storySrc = read('js/story.ts');
  check('入場時の会話: 潮の90秒周期の説明がある',
    storySrc.includes('潮は90秒で満ち引きする'));
}

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
