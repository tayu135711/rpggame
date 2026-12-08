/*
  迷宮再設計 Phase 0: 配置台帳と辺ベース壁生成の自動検証 (2026/12/09 追加)

  検証項目:
  - 入口からゴール・全宝箱・ギミック必須物へ到達できる
  - 同じセルに重要物が2つ以上ない
  - トレーナー・衛兵が距離帯40〜60%にある
  - 隠しが本線セルから直接見えない(本線からの外れ具合 >= 2)
  - 壁の辺に重複がない(共有壁は1回だけ)
  - 7ステージの両フロアが台帳と辺ベース壁生成に移行している
  - チョコの川は流れが入口→ゴール向きで、下流端から入口へ戻る
    ループがある候補にだけ置ける(2026/12/09 追加)

  実行方法: node test/test_maze_placement.js
*/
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
const createPlacementLedger = loadActualFunction('js/maze-generate.ts', 'createPlacementLedger').invoke;
const collectMazeWallEdges = loadActualFunction('js/maze-generate.ts', 'collectMazeWallEdges').invoke;
const findFarthestCell = loadActualFunction('js/maze-generate.ts', 'findFarthestCell').invoke;
const mazeMath = mathWithRandom(mulberry32(20261209));
const generateMaze = loadActualFunction('js/maze-generate.ts', 'generateMaze', {
  window: {}, currentMazeRooms: [], Math: mazeMath,
}).invoke;
const braidMaze = loadActualFunction('js/maze-generate.ts', 'braidMaze', {
  window: { MAZE_BRAID_CHANCE: 0.2 }, Math: mazeMath,
}).invoke;
const generateCakeMaze = loadActualFunction('js/maze-stage1.ts', 'generateCakeMaze', {
  CAKE_COLS: 9, CAKE_ROWS: 9, CAKE_CENTER_R: 4, CAKE_CENTER_C: 4,
  CAKE_DOOR_OUTER: { r: 7, c: 4 }, CAKE_DOOR_INNER: { r: 3, c: 4 },
  currentMazeRooms: [], window: {}, generateMaze: () => null,
}).invoke;
const cakeUnwalkableKeys = loadActualFunction('js/maze-stage1.ts', 'cakeUnwalkableKeys').invoke;
const wagashiPondRect = loadActualFunction('js/maze-stage2.ts', 'wagashiPondRect').invoke;
const wagashiBridgeR = loadActualFunction('js/maze-stage2.ts', 'wagashiBridgeR', { wagashiPondRect }).invoke;
const generateWagashiMaze = loadActualFunction('js/maze-stage2.ts', 'generateWagashiMaze', {
  wagashiBridgeR, currentMazeRooms: [], window: {}, generateMaze: () => null,
}).invoke;
const wagashiUnwalkableKeys = loadActualFunction('js/maze-stage2.ts', 'wagashiUnwalkableKeys').invoke;
const generateSeafoodValleyMaze = loadActualFunction('js/maze-stage6.ts', 'generateSeafoodValleyMaze', {
  SEAFOOD_VALLEY_COLS: 15, SEAFOOD_VALLEY_ROWS: 7,
  currentMazeRooms: [], window: {}, generateMaze: () => null,
}).invoke;
const seafoodUnwalkableKeys = loadActualFunction('js/maze-stage6.ts', 'seafoodUnwalkableKeys').invoke;
const surpriseIsNearHotspot = loadActualFunction('js/maze-generate.ts', 'surpriseIsNearHotspot').invoke;
const findSurpriseCorridorCells = loadActualFunction('js/maze-generate.ts', 'findSurpriseCorridorCells', { surpriseIsNearHotspot }).invoke;
const findSurpriseRiverCorridors = loadActualFunction('js/maze-generate.ts', 'findSurpriseRiverCorridors', { findSurpriseCorridorCells }).invoke;
const findSurpriseRiverSegments = loadActualFunction('js/maze-generate.ts', 'findSurpriseRiverSegments', { surpriseIsNearHotspot, CHOCO_RIVER_MAX_CELLS: 4 }).invoke;
const validateChocoRiverPlacement = loadActualFunction('js/maze-generate.ts', 'validateChocoRiverPlacement').invoke;
const chocoRiverRemoveUpstreamComponent = loadActualFunction('js/maze-generate.ts', 'chocoRiverRemoveUpstreamComponent').invoke;

function expectedWallEdgeCount(grid, cols, rows) {
  let sides = 0, shared = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const w = grid[r][c].walls;
      sides += (w.N ? 1 : 0) + (w.S ? 1 : 0) + (w.E ? 1 : 0) + (w.W ? 1 : 0);
      if (c + 1 < cols && w.E && grid[r][c + 1].walls.W) shared++;
      if (r + 1 < rows && w.S && grid[r + 1][c].walls.N) shared++;
    }
  }
  return sides - shared;
}

// チョコの川の候補を実コードの検証で選び、テスト側の独立BFSでも確かめる
function chooseRiverCandidate(grid, cols, rows, goal) {
  const corridors = findSurpriseRiverCorridors(grid, cols, rows, 0, 0, goal.r, goal.c);
  const orient = new Map(findSurpriseCorridorCells(grid, cols, rows, 0, 0, goal.r, goal.c).map(cd => [`${cd.r},${cd.c}`, cd.orient]));
  const expand = (seed) => {
    const want = seed.axis === 'x' ? 'ew' : 'ns';
    const sr = seed.axis === 'z' ? 1 : 0, sc = seed.axis === 'x' ? 1 : 0;
    let hr = seed.r, hc = seed.c, tr = seed.r2, tc = seed.c2, n = 2;
    while (n < 4 && orient.get(`${hr - sr},${hc - sc}`) === want) { hr -= sr; hc -= sc; n++; }
    while (n < 4 && orient.get(`${tr + sr},${tc + sc}`) === want) { tr += sr; tc += sc; n++; }
    const cells = [];
    for (let i = 0; i < n; i++) cells.push({ r: hr + sr * i, c: hc + sc * i });
    return cells;
  };
  let chosen = null, fallback = null, validCount = 0;
  for (const seed of corridors) {
    const expanded = expand(seed);
    const variants = expanded.length > 2 ? [expanded, [{ r: seed.r, c: seed.c }, { r: seed.r2, c: seed.c2 }]] : [expanded];
    for (const cells of variants) {
      const v = validateChocoRiverPlacement(grid, cols, rows, 0, 0, goal.r, goal.c, cells, seed.axis);
      if (!v.ok) continue;
      validCount++;
      if (cells.length >= 3 && !chosen) chosen = { axis: seed.axis, cells, v };
      else if (!fallback) fallback = { axis: seed.axis, cells, v };
    }
  }
  if (!chosen && !fallback) {
    const segments = findSurpriseRiverSegments(grid, cols, rows, 0, 0, goal.r, goal.c, new Set());
    for (const seg of segments) {
      const v = validateChocoRiverPlacement(grid, cols, rows, 0, 0, goal.r, goal.c, seg.cells, seg.axis);
      if (!v.ok) continue;
      validCount++;
      if (seg.cells.length >= 3 && !chosen) chosen = { axis: seg.axis, cells: seg.cells, v };
      else if (!fallback) fallback = { axis: seg.axis, cells: seg.cells, v };
    }
    return { candidateCount: corridors.length + segments.length, validCount, chosen: chosen || fallback };
  }
  return { candidateCount: corridors.length, validCount, chosen: chosen || fallback };
}

function independentRiverCheck(grid, cols, rows, goal, choice) {
  const open = (r1, c1, r2, c2) => {
    if (r2 < 0 || r2 >= rows || c2 < 0 || c2 >= cols) return false;
    const a = grid[r1][c1], b = grid[r2][c2];
    if (r2 === r1 - 1) return !a.walls.N && !b.walls.S;
    if (r2 === r1 + 1) return !a.walls.S && !b.walls.N;
    if (c2 === c1 - 1) return !a.walls.W && !b.walls.E;
    if (c2 === c1 + 1) return !a.walls.E && !b.walls.W;
    return false;
  };
  const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const dist = grid.map(row => row.map(() => -1));
  dist[0][0] = 0;
  const q = [[0, 0]];
  while (q.length) {
    const [r, c] = q.shift();
    for (const [dr, dc] of dirs) {
      const nr = r + dr, nc = c + dc;
      if (nr < 0 || nr >= rows || nc < 0 || nc >= cols || dist[nr][nc] !== -1) continue;
      if (!open(r, c, nr, nc)) continue;
      dist[nr][nc] = dist[r][c] + 1; q.push([nr, nc]);
    }
  }
  const riverSet = new Set(choice.cells.map(cell => `${cell.r},${cell.c}`));
  const reach = (fr, fc, tr, tc) => {
    const seen = new Set([`${fr},${fc}`]); const qq = [[fr, fc]];
    while (qq.length) {
      const [r, c] = qq.shift();
      if (r === tr && c === tc) return true;
      for (const [dr, dc] of dirs) {
        const nr = r + dr, nc = c + dc;
        if (nr < 0 || nr >= rows || nc < 0 || nc >= cols || seen.has(`${nr},${nc}`)) continue;
        if (!open(r, c, nr, nc)) continue;
        const touches = riverSet.has(`${r},${c}`) || riverSet.has(`${nr},${nc}`);
        if (touches) {
          const along = choice.axis === 'x' ? (dr === 0 && dc !== 0) : (dc === 0 && dr !== 0);
          if (along && (choice.axis === 'x' ? dc : dr) !== choice.v.dirSign) continue;
        }
        seen.add(`${nr},${nc}`); qq.push([nr, nc]);
      }
    }
    return false;
  };
  const ordered = choice.v.dirSign === 1 ? choice.cells : choice.cells.slice().reverse();
  const monotonic = ordered.every((cell, i) => i === 0 || dist[cell.r][cell.c] > dist[ordered[i - 1].r][ordered[i - 1].c]);
  return {
    monotonic,
    startToGoal: reach(0, 0, goal.r, goal.c),
    downstreamToStart: reach(choice.v.downstream.r, choice.v.downstream.c, 0, 0),
  };
}

function simulateFloor(label, grid, cols, rows, blockedKeys, opts) {
  const goal = findFarthestCell(grid, cols, rows);
  const ledger = createPlacementLedger(grid, cols, rows, goal.r, goal.c, {
    blockedKeys, rng: mulberry32(opts.seed),
  });
  ledger.claimFixed(0, 0, 'start');
  ledger.claimFixed(goal.r, goal.c, 'goal');
  check(`${label}: ゴールへ到達できる`, ledger.goalDist > 0 && ledger.dist[goal.r][goal.c] === ledger.goalDist,
    `goalDist=${ledger.goalDist}`);

  if (opts.floor === 2) {
    // 固定宝箱: ゴールを除いた中で一番遠いセル(ステージ1はドアセルも除く)
    let deep = { r: 0, c: 0, d: -1 };
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      if (r === goal.r && c === goal.c) continue;
      if (opts.stage === 1 && ((r === 7 && c === 4) || (r === 3 && c === 4))) continue;
      if (ledger.dist[r][c] > deep.d) deep = { r, c, d: ledger.dist[r][c] };
    }
    ledger.claimFixed(deep.r, deep.c, 'chest-fixed');
    check(`${label}: 固定宝箱へ到達できる`, deep.d > 0 && ledger.walkable(deep.r, deep.c), `deep=${deep.r},${deep.c} d=${deep.d}`);
  }

  if (opts.floor === 1) {
    // 隠し部屋の入口(外周・入口とゴールから離れた歩行可能セル)
    let hiddenRoom = null;
    for (let r = 0; r < rows && !hiddenRoom; r++) for (let c = 0; c < cols && !hiddenRoom; c++) {
      if (!(r === 0 || r === rows - 1 || c === 0 || c === cols - 1)) continue;
      if (Math.max(Math.abs(r), Math.abs(c)) < 2) continue;
      if (Math.max(Math.abs(r - goal.r), Math.abs(c - goal.c)) < 2) continue;
      if (ledger.walkable(r, c) && !ledger.isClaimed(r, c)) hiddenRoom = { r, c };
    }
    check(`${label}: 隠し部屋の入口を確保できる`, !!hiddenRoom && ledger.claim(hiddenRoom.r, hiddenRoom.c, 'hidden-room'));
  }

  // ギミック必須物(スイッチ)
  if (opts.gateCol !== undefined) ledger.blockCell(0, opts.gateCol, 'gimmick');
  const buttons = [];
  for (let i = 0; i < (opts.buttons || 0); i++) {
    const spot = ledger.pick('gimmick', { bandMin: 0.1, bandMax: 0.9, minSeparation: 2, minDistFromStart: 2 });
    if (spot) buttons.push(spot);
  }
  if (opts.buttons) {
    check(`${label}: スイッチ${opts.buttons}個へ到達できる`,
      buttons.length === opts.buttons && buttons.every(b => ledger.dist[b.r][b.c] >= 0),
      `placed=${buttons.length}`);
  }

  // ステージ2・2階のもち兵隊(入口の茶室の固定イベント)
  if (opts.stage === 2 && opts.floor === 2) {
    for (const cell of [{ r: 1, c: 2 }, { r: 2, c: 2 }, { r: 2, c: 1 }]) {
      ledger.claimFixed(cell.r, cell.c, 'guard-event');
    }
    for (const key of ['0,1', '0,2', '1,0', '1,1', '2,0']) {
      const [rr, cc] = key.split(',').map(Number);
      ledger.blockCell(rr, cc, 'reserved');
    }
  }

  // トレーナー(本線の関所: 距離帯40〜60%)
  if (opts.trainer) {
    const spot = ledger.pick('trainer', { bandMin: 0.4, bandMax: 0.6, preferDeadEnd: true, minSeparation: 2, minDistFromStart: 3 });
    const ratio = spot ? ledger.ratio(spot.r, spot.c) : -1;
    check(`${label}: トレーナーが距離帯40〜60%にある`, !!spot && ratio >= 0.4 && ratio <= 0.6,
      spot ? `cell=${spot.r},${spot.c} ratio=${ratio.toFixed(2)}` : 'no spot');
  }

  // 宝箱
  const chestCount = opts.floor === 1 ? 2 : 1;
  const chests = [];
  for (let i = 0; i < chestCount; i++) {
    const spot = ledger.pick('chest', { bandMin: 0.25, minOffPath: 1, minSeparation: 2, minDistFromStart: 3 });
    if (spot) chests.push(spot);
  }
  check(`${label}: 宝箱${chestCount}個へ到達できる`,
    chests.length === chestCount && chests.every(b => ledger.dist[b.r][b.c] >= 0), `placed=${chests.length}`);

  // 隠し(本線から直接見えない)
  if (opts.floor === 1) {
    const spot = ledger.pick('secret', { hidden: true, preferDeadEnd: true, bandMin: 0.2, minSeparation: 2 });
    check(`${label}: 隠しが本線セルから直接見えない`,
      !!spot && ledger.offPath[spot.r][spot.c] >= 2 && !ledger.visibleFromMainPath(spot.r, spot.c),
      spot ? `cell=${spot.r},${spot.c} offPath=${ledger.offPath[spot.r][spot.c]}` : 'no spot');
    const corridor = ledger.pick('corridor', { bandMin: 0.2, bandMax: 0.85, minSeparation: 2 });
    check(`${label}: 回廊入口へ到達できる`, !!corridor && ledger.dist[corridor.r][corridor.c] >= 0);
  }

  // モンスター会話(相方は開いている隣セルへ)
  const dialogue = ledger.pick('dialogue', { preferDeadEnd: true, bandMin: 0.1, minSeparation: 2, minDistFromStart: 2 });
  check(`${label}: モンスター会話へ到達できる`, !!dialogue && ledger.dist[dialogue.r][dialogue.c] >= 0);
  if (dialogue) {
    const cell = grid[dialogue.r][dialogue.c];
    const dirs = [
      { open: !cell.walls.E, dr: 0, dc: 1 }, { open: !cell.walls.W, dr: 0, dc: -1 },
      { open: !cell.walls.S, dr: 1, dc: 0 }, { open: !cell.walls.N, dr: -1, dc: 0 },
    ];
    let pairOk = false, pairTried = false;
    for (const d of dirs) {
      if (!d.open) continue;
      const nr = dialogue.r + d.dr, nc = dialogue.c + d.dc;
      if (!ledger.walkable(nr, nc)) continue;
      pairTried = true;
      pairOk = ledger.claim(nr, nc, 'dialogue-pair');
      break;
    }
    check(`${label}: 会話の相方は歩行可能な隣セルに置ける`, pairTried && pairOk);
  }

  // 敵(数は現行どおり)
  if (opts.stage === 1 && opts.floor === 1) {
    let tutorial = null;
    for (const target of [2, 3, 1]) {
      for (let r = 0; r < rows && !tutorial; r++) for (let c = 0; c < cols && !tutorial; c++) {
        if (ledger.dist[r][c] === target && !ledger.isClaimed(r, c) && ledger.walkable(r, c)) tutorial = { r, c };
      }
      if (tutorial) break;
    }
    check(`${label}: 最初の敵(チュートリアル)を確保できる`, !!tutorial && ledger.claimFixed(tutorial.r, tutorial.c, 'enemy-tutorial'));
  }
  let enemyPlaced = 0;
  for (let i = 0; i < opts.enemies; i++) {
    const spot = ledger.pick('enemy', { minSeparation: 2, minDistFromStart: 1 });
    if (spot) enemyPlaced++;
  }
  check(`${label}: 敵${opts.enemies}体を配置できる`, enemyPlaced === opts.enemies, `placed=${enemyPlaced}`);

  // 飾り
  let decorPlaced = 0;
  for (let i = 0; i < 12; i++) {
    if (ledger.pick('decor', { minSeparation: 1 })) decorPlaced++;
  }
  check(`${label}: 飾りを配置できる`, decorPlaced === 12, `placed=${decorPlaced}`);

  // 全体の検証
  const claims = ledger.claimsList();
  const keys = claims.map(cl => `${cl.r},${cl.c}`);
  check(`${label}: 同じセルに重要物が2つ以上ない`, new Set(keys).size === keys.length);
  check(`${label}: 全配置が歩行可能で到達できる`,
    claims.every(cl => ledger.walkable(cl.r, cl.c) && ledger.dist[cl.r][cl.c] >= 0),
    claims.filter(cl => !(ledger.walkable(cl.r, cl.c) && ledger.dist[cl.r][cl.c] >= 0)).map(cl => `${cl.owner}@${cl.r},${cl.c}`).join(' '));
  const issues = ledger.validate();
  check(`${label}: 台帳の自己検証で問題がない`, issues.length === 0, issues.join(' / '));

  // 壁の辺
  const edges = collectMazeWallEdges(grid, cols, rows);
  check(`${label}: 壁の辺に重複がない`, new Set(edges).size === edges.length);
  check(`${label}: 壁の辺の数が共有壁の重複を除いた数と一致する`,
    edges.length === expectedWallEdgeCount(grid, cols, rows),
    `edges=${edges.length} expected=${expectedWallEdgeCount(grid, cols, rows)}`);

  // チョコの川(2026/12/09): 流れに逆らえないため、入口→ゴール向きで
  // 下流端から入口へ戻るループがある候補にだけ置ける
  {
    const river = chooseRiverCandidate(grid, cols, rows, goal);
    if (opts.stage === 6) {
      // 渓谷は一本道で戻りループが無いため、現行レイアウトでは川を置かない
      // (Phase 1 の潮ギミック再設計でループを足すまでの仕様どおりの結果)
      check(`${label}: 戻りループが無いためチョコの川を置かない`,
        river.chosen === null, `candidates=${river.candidateCount} valid=${river.validCount}`);
    } else {
      check(`${label}: 置けるチョコの川の候補がある`, !!river.chosen,
        `candidates=${river.candidateCount} valid=${river.validCount}`);
      if (river.chosen) {
        const ind = independentRiverCheck(grid, cols, rows, goal, river.chosen);
        check(`${label}: 川の流れは入口→ゴール向きで下流端から入口へ戻れる`,
          ind.monotonic && ind.startToGoal && ind.downstreamToStart,
          JSON.stringify(ind));
      }
    }
  }
}

console.log('--- 壁の辺(手作り2x2) ---');
{
  const cell = () => ({ visited: true, walls: { N: true, S: true, E: true, W: true } });
  const grid = [[cell(), cell()], [cell(), cell()]];
  const edges = collectMazeWallEdges(grid, 2, 2);
  check('2x2全壁の辺は12本', edges.length === 12 && new Set(edges).size === 12, `edges=${edges.length}`);
  check('2x2全壁に外周の辺が含まれる', edges.includes('V:0:0') && edges.includes('H:2:1') && edges.includes('H:0:0') && edges.includes('V:1:2'));
}

console.log('--- ステージ1(ケーキ 9x9) ---');
{
  const grid = generateCakeMaze(9, 9);
  const blocked = cakeUnwalkableKeys(grid, 9, 9);
  simulateFloor('S1F1', grid, 9, 9, blocked, { stage: 1, floor: 1, enemies: 5, seed: 101 });
  simulateFloor('S1F2', grid, 9, 9, blocked, { stage: 1, floor: 2, enemies: 8, seed: 102 });
}

console.log('--- ステージ2(わがし庭園 9x9) ---');
{
  const grid = generateWagashiMaze(9, 9);
  const blocked = wagashiUnwalkableKeys(grid, 9, 9);
  simulateFloor('S2F1', grid, 9, 9, blocked, { stage: 2, floor: 1, enemies: 8, buttons: 3, trainer: true, seed: 201 });
  simulateFloor('S2F2', grid, 9, 9, blocked, { stage: 2, floor: 2, enemies: 10, trainer: true, seed: 202 });
}

console.log('--- ステージ3/5/7/8(通常迷路 11x11・実ステージのシード) ---');
const STAGE_SEEDS = { 3: [370401, 370402], 5: [570401, 570402], 7: [780401, 780402], 8: [880401, 880402] };
for (const stage of [3, 5, 7, 8]) {
  for (const floor of [1, 2]) {
    const localMath = mathWithRandom(mulberry32(STAGE_SEEDS[stage][floor - 1]));
    const genLocal = loadActualFunction('js/maze-generate.ts', 'generateMaze', {
      window: {}, currentMazeRooms: [], Math: localMath,
    }).invoke;
    const braidLocal = loadActualFunction('js/maze-generate.ts', 'braidMaze', {
      window: { MAZE_BRAID_CHANCE: 0.18 }, Math: localMath,
    }).invoke;
    const grid = genLocal(11, 11);
    braidLocal(grid, 11, 11);
    simulateFloor(`S${stage}F${floor}`, grid, 11, 11, undefined, {
      stage, floor,
      enemies: floor === 1 ? (stage >= 7 ? 9 : 8) : (stage >= 7 ? 11 : 10),
      buttons: floor === 1 ? (stage === 3 ? 3 : stage === 5 ? 2 : 0) : 0,
      gateCol: floor === 1 && stage === 3 ? Math.max(1, Math.floor(11 / 2))
        : floor === 1 && stage === 5 ? Math.max(1, Math.floor(11 * 0.65)) : undefined,
      trainer: true,
      seed: stage * 100 + floor,
    });
  }
}

console.log('--- ステージ6(渓谷 15x7) ---');
{
  const grid = generateSeafoodValleyMaze(15, 7);
  const blocked = seafoodUnwalkableKeys(grid, 15, 7);
  simulateFloor('S6F1', grid, 15, 7, blocked, { stage: 6, floor: 1, enemies: 8, trainer: true, seed: 601 });
  simulateFloor('S6F2', grid, 15, 7, blocked, { stage: 6, floor: 2, enemies: 10, trainer: true, seed: 602 });
}

console.log('--- チョコの川の上流成分(純粋関数) ---');
{
  const dash = chocoRiverRemoveUpstreamComponent(-6.96, 2, { dx: 1, dz: 0 });
  check('ダッシュでも上流成分が消えて横成分だけ残る', dash.x === 0 && dash.z === 2, JSON.stringify(dash));
  const down = chocoRiverRemoveUpstreamComponent(6.96, 0, { dx: 1, dz: 0 });
  check('下流方向はそのまま進める', down.x === 6.96 && down.z === 0, JSON.stringify(down));
}

console.log('--- 配線の静的チェック ---');
{
  const stageFiles = [1, 2, 3, 5, 6, 7, 8];
  for (const n of stageFiles) {
    const src = read(`js/maze-stage${n}.ts`);
    check(`stage${n}: 両フロアが辺ベース壁生成を使う`,
      (src.match(/buildMazeWallsFromGrid\(grid, cols, rows/g) || []).length >= 2);
    check(`stage${n}: 両フロアが配置台帳を開始する`,
      (src.match(/beginMazePlacement\(grid, cols, rows/g) || []).length >= 2);
    check(`stage${n}: 全セル×4方向の壁ループが残っていない`,
      !src.includes('if (cell.walls.S) addWallSegment(cx, cz + cellConst / 2'));
    check(`stage${n}: 固定宝箱IDが残っている`, src.includes(`stage${n}-f2-fixed-chest`));
  }
  check('stage2: スイッチ宝箱IDが残っている', read('js/maze-stage2.ts').includes('stage2-f1-switch-treasure'));
  check('stage3: フルーツパーラーIDが残っている', read('js/maze-stage3.ts').includes('stage3-f1-fruit-parlor'));
  check('stage5: 精霊の聖域IDが残っている', read('js/maze-stage5.ts').includes('stage5-f1-spirit-sanctuary'));
  check('stage6: 干潮小部屋IDが残っている', read('js/maze-stage6.ts').includes('stage6-tide-niche-chest'));
  const gen = read('js/maze-generate.ts');
  check('台帳APIがある', gen.includes('function createPlacementLedger') && gen.includes('function beginMazePlacement'));
  check('辺ベース壁生成がある', gen.includes('function collectMazeWallEdges') && gen.includes('function buildMazeWallsFromGrid'));
  check('トレーナーは距離帯40〜60%で選ぶ', gen.includes("ledger.pick('trainer'") || gen.includes("pick('trainer', {"));
  check('チョコの川の配置検証と上流成分の打ち消しがある',
    gen.includes('function validateChocoRiverPlacement') && gen.includes('function chocoRiverRemoveUpstreamComponent')
    && gen.includes('流れが強くて 逆らえない'));
  check('main.ts が川の上流成分を打ち消す', read('js/main.ts').includes('chocoRiverRemoveUpstreamComponent'));
  const pkg = JSON.parse(read('package.json'));
  check('package.json の test に組み込まれている', pkg.scripts.test.includes('node test/test_maze_placement.js'));
}

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
