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
const generateSpongeCorridorMaze = loadActualFunction('js/maze-stage1.ts', 'generateSpongeCorridorMaze', {
  SPONGE_COLS: 11, SPONGE_ROWS: 7, currentMazeRooms: [], window: {}, generateMaze: () => null,
}).invoke;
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
const generateSushiMaze = loadActualFunction('js/maze-stage6.ts', 'generateSushiMaze', {
  SUSHI_COLS: 11, SUSHI_ROWS: 11,
  SUSHI_RING_CELLS: [
    { r: 3, c: 3 }, { r: 3, c: 4 }, { r: 3, c: 5 }, { r: 3, c: 6 }, { r: 3, c: 7 },
    { r: 4, c: 7 }, { r: 5, c: 7 }, { r: 6, c: 7 }, { r: 7, c: 7 },
    { r: 7, c: 6 }, { r: 7, c: 5 }, { r: 7, c: 4 }, { r: 7, c: 3 },
    { r: 6, c: 3 }, { r: 5, c: 3 }, { r: 4, c: 3 },
  ],
  SUSHI_SEATS: [
    { name: '北の席', r0: 1, c0: 5, h: 2, w: 2, doorRing: { r: 3, c: 5 } },
    { name: '北東の席', r0: 1, c0: 8, h: 2, w: 2, doorRing: { r: 3, c: 7 } },
    { name: '東の席', r0: 5, c0: 8, h: 2, w: 2, doorRing: { r: 5, c: 7 } },
    { name: '南東の席', r0: 8, c0: 8, h: 2, w: 2, doorRing: { r: 7, c: 7 } },
    { name: '南の席', r0: 8, c0: 5, h: 2, w: 2, doorRing: { r: 7, c: 5 } },
    { name: '南西の席', r0: 8, c0: 1, h: 2, w: 2, doorRing: { r: 7, c: 3 } },
    { name: '西の席', r0: 5, c0: 1, h: 2, w: 2, doorRing: { r: 5, c: 3 } },
  ],
  currentMazeRooms: [], window: {}, generateMaze: () => null,
}).invoke;
const sushiUnwalkableKeys = loadActualFunction('js/maze-stage6.ts', 'sushiUnwalkableKeys', { seafoodUnwalkableKeys }).invoke;
const surpriseIsNearHotspot = loadActualFunction('js/maze-generate.ts', 'surpriseIsNearHotspot').invoke;
const surpriseReachableCells = loadActualFunction('js/maze-generate.ts', 'surpriseReachableCells', {}).invoke;
const findSurpriseCorridorCells = loadActualFunction('js/maze-generate.ts', 'findSurpriseCorridorCells', { surpriseIsNearHotspot, surpriseReachableCells }).invoke;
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
  // 2026/12/12 追加: 入口から到達できる全セルが入口へ戻れること(下流の先の
  // 行き止まりへ流れで入って戻れない詰みを防ぐ。実コードの検証と独立に確かめる)
  const stepOk = (r, c, dr, dc) => {
    const nr = r + dr, nc = c + dc;
    if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) return false;
    if (!open(r, c, nr, nc)) return false;
    const touches = riverSet.has(`${r},${c}`) || riverSet.has(`${nr},${nc}`);
    if (touches) {
      const along = choice.axis === 'x' ? (dr === 0 && dc !== 0) : (dc === 0 && dr !== 0);
      if (along && (choice.axis === 'x' ? dc : dr) !== choice.v.dirSign) return false;
    }
    return true;
  };
  const directedSet = (reverse) => {
    const seen = new Set(['0,0']);
    const qq = [[0, 0]];
    while (qq.length) {
      const [r, c] = qq.shift();
      for (const [dr, dc] of dirs) {
        if (reverse) {
          const pr = r - dr, pc = c - dc;
          if (pr < 0 || pc < 0 || pr >= rows || pc >= cols || seen.has(`${pr},${pc}`)) continue;
          if (!stepOk(pr, pc, dr, dc)) continue;
          seen.add(`${pr},${pc}`); qq.push([pr, pc]);
        } else {
          if (!stepOk(r, c, dr, dc)) continue;
          const nr = r + dr, nc = c + dc;
          if (seen.has(`${nr},${nc}`)) continue;
          seen.add(`${nr},${nc}`); qq.push([nr, nc]);
        }
      }
    }
    return seen;
  };
  const fwdSet = directedSet(false), returnSet = directedSet(true);
  const allReturn = [...fwdSet].every(key => returnSet.has(key));
  return {
    monotonic,
    startToGoal: reach(0, 0, goal.r, goal.c),
    downstreamToStart: reach(choice.v.downstream.r, choice.v.downstream.c, 0, 0),
    allReturn,
  };
}

function simulateFloor(label, grid, cols, rows, blockedKeys, opts) {
  const goal = opts.goal || findFarthestCell(grid, cols, rows);
  // 台帳の距離計算用グリッド(ゲートで閉まる辺を閉じた版)を渡せる
  const ledger = createPlacementLedger(opts.ledgerGrid || grid, cols, rows, goal.r, goal.c, {
    blockedKeys, rng: mulberry32(opts.seed),
  });
  ledger.claimFixed(0, 0, 'start');
  ledger.claimFixed(goal.r, goal.c, 'goal');
  // 固定配置(川・橋・ギミック等)を先に確保する
  for (const ec of (opts.extraClaims || [])) ledger.claimFixed(ec.r, ec.c, ec.owner);
  check(`${label}: ゴールへ到達できる`, ledger.goalDist > 0 && ledger.dist[goal.r][goal.c] === ledger.goalDist,
    `goalDist=${ledger.goalDist}`);

  if (opts.floor === 2) {
    // 固定宝箱: ゴールを除いた中で一番遠いセル(ステージ1はドアセルも除く)
    let deep = { r: 0, c: 0, d: -1 };
    const deepExclude = new Set(opts.deepExclude || (opts.stage === 1 ? ['7,4', '3,4'] : []));
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      if (r === goal.r && c === goal.c) continue;
      if (deepExclude.has(`${r},${c}`)) continue;
      if (ledger.isClaimed(r, c)) continue;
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

  // モンスター会話(2026/12/11 変更: 相方は pairA と同じセルのすぐ隣に置く。
  // 距離の実測は test_friendly_duo_distance.js が全ステージ・全階で見る)
  const dialogue = ledger.pick('dialogue', { preferDeadEnd: true, bandMin: 0.1, minSeparation: 2, minDistFromStart: 2 });
  check(`${label}: モンスター会話へ到達できる`, !!dialogue && ledger.dist[dialogue.r][dialogue.c] >= 0);
  if (dialogue) {
    check(`${label}: 会話の相方は同じセル内に並べる(追加のセル確保なし)`,
      ledger.walkable(dialogue.r, dialogue.c) && ledger.ownerAt(dialogue.r, dialogue.c) === 'dialogue');
  }

  // 敵(数は現行どおり)
  if (opts.stage === 1 && opts.floor === 1) {
    // チュートリアル敵は空っぽ宝箱(入口から2マス)から出る
    check(`${label}: 空っぽ宝箱が入口から2マスにある`,
      ledger.dist[0][2] === 2 && ledger.ownerAt(0, 2) === 'empty-chest',
      `dist=${ledger.dist[0][2]} owner=${ledger.ownerAt(0, 2)}`);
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
  // (ステージ1の1階は川の区間を固定しているため、専用チェックで確かめる)
  if (!opts.skipRiver) {
    const river = chooseRiverCandidate(grid, cols, rows, goal);
    if (opts.stage === 6 && opts.floor === 1) {
      // 2026/12/09 Phase 3: 貝の横穴の接続と潮の橋で戻りループが成立し、
      // チョコの川を置けるようになった
      check(`${label}: 戻りループが成立しチョコの川を置ける`, !!river.chosen,
        `candidates=${river.candidateCount} valid=${river.validCount}`);
      if (river.chosen) {
        const ind = independentRiverCheck(grid, cols, rows, goal, river.chosen);
        check(`${label}: 川の流れは入口→ゴール向きで下流端から入口へ戻れる`,
          ind.monotonic && ind.startToGoal && ind.downstreamToStart && ind.allReturn,
          JSON.stringify(ind));
      }
    } else if (opts.allowNoRiver && !river.chosen) {
      // 2026/12/12: 「入れるセルは必ず戻れる」検証を強めた結果、安全に置ける
      // 川候補がない階は川なしになる(下流の先の行き止まりへの詰み防止)。
      // 候補があるのに置けないのではなく、候補自体が全て危険な階であることを確かめる
      check(`${label}: 安全な川候補がないため川なし(候補は全て戻りループ不成立)`,
        river.candidateCount > 0 && river.validCount === 0,
        `candidates=${river.candidateCount} valid=${river.validCount}`);
    } else {
      check(`${label}: 置けるチョコの川の候補がある`, !!river.chosen,
        `candidates=${river.candidateCount} valid=${river.validCount}`);
      if (river.chosen) {
        const ind = independentRiverCheck(grid, cols, rows, goal, river.chosen);
        check(`${label}: 川の流れは入口→ゴール向きで下流端から入口へ戻れる`,
          ind.monotonic && ind.startToGoal && ind.downstreamToStart && ind.allReturn,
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

console.log('--- ステージ1(1階スポンジの回廊 11x7 / 2階ケーキ 9x9) ---');
{
  const SPONGE_RIVER_SEGMENTS = [
    [{ r: 0, c: 5 }, { r: 1, c: 5 }, { r: 2, c: 5 }],
    [{ r: 4, c: 5 }, { r: 5, c: 5 }, { r: 6, c: 5 }],
  ];
  const grid1 = generateSpongeCorridorMaze(11, 7);
  const blocked1 = cakeUnwalkableKeys(grid1, 11, 7);
  const riverClaims = [];
  for (const seg of SPONGE_RIVER_SEGMENTS) for (const cell of seg) riverClaims.push({ r: cell.r, c: cell.c, owner: 'river' });
  simulateFloor('S1F1', grid1, 11, 7, blocked1, {
    stage: 1, floor: 1, enemies: 5, seed: 101, goal: { r: 0, c: 10 }, skipRiver: true,
    extraClaims: [
      ...riverClaims,
      { r: 3, c: 5, owner: 'bridge' },
      { r: 6, c: 1, owner: 'gimmick' },
      { r: 0, c: 2, owner: 'empty-chest' },
      { r: 6, c: 4, owner: 'chest-fixed' },
      { r: 5, c: 4, owner: 'gimmick' },
      { r: 0, c: 7, owner: 'gimmick' },
      { r: 2, c: 10, owner: 'gimmick' },
      { r: 5, c: 7, owner: 'gimmick' },
      { r: 6, c: 10, owner: 'hidden-deep' },
    ],
  });

  // 川の区間ごとの検証(実コードの検証+独立BFS)
  SPONGE_RIVER_SEGMENTS.forEach((seg, i) => {
    const v = validateChocoRiverPlacement(grid1, 11, 7, 0, 0, 0, 10, seg, 'z');
    check(`S1F1: チョコの川${i + 1}の配置検証を通る`, v.ok && v.dirSign === 1, v.reason);
    if (v.ok) {
      const ind = independentRiverCheck(grid1, 11, 7, { r: 0, c: 10 }, { axis: 'z', cells: seg, v });
      check(`S1F1: 川${i + 1}は入口→ゴール向きで下流端から入口へ戻れる`,
        ind.monotonic && ind.startToGoal && ind.downstreamToStart && ind.allReturn, JSON.stringify(ind));
    }
  });

  // 橋が無いと東へ渡れない(橋セルを塞いだBFSでゴールへ届かない)
  {
    const openEdge = (r1, c1, r2, c2) => {
      const a = grid1[r1][c1], b = grid1[r2][c2];
      if (r2 === r1 - 1) return !a.walls.N && !b.walls.S;
      if (r2 === r1 + 1) return !a.walls.S && !b.walls.N;
      if (c2 === c1 - 1) return !a.walls.W && !b.walls.E;
      if (c2 === c1 + 1) return !a.walls.E && !b.walls.W;
      return false;
    };
    const reachWithoutBridge = () => {
      const seen = new Set(['0,0']); const q = [[0, 0]];
      while (q.length) {
        const [r, c] = q.shift();
        if (r === 0 && c === 10) return true;
        for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
          const nr = r + dr, nc = c + dc;
          if (nr < 0 || nr >= 7 || nc < 0 || nc >= 11 || seen.has(`${nr},${nc}`)) continue;
          if (nr === 3 && nc === 5) continue; // 橋セルを塞ぐ
          // 川の東岸は壁なので、橋なしでは東へ出られないはず
          if (!openEdge(r, c, nr, nc)) continue;
          seen.add(`${nr},${nc}`); q.push([nr, nc]);
        }
      }
      return false;
    };
    check('S1F1: 橋が無いと東の階段へ渡れない', !reachWithoutBridge());
  }

  // 隠し2件とスイッチの置き場所
  {
    const ledger1 = createPlacementLedger(grid1, 11, 7, 0, 10, { blockedKeys: blocked1, rng: mulberry32(101) });
    check('S1F1: 滝壺の宝箱(浅い隠し)が本線から見えない',
      ledger1.offPath[6][4] >= 2 && !ledger1.visibleFromMainPath(6, 4),
      `offPath=${ledger1.offPath[6][4]}`);
    check('S1F1: 深い隠しの小部屋が本線から見えない',
      ledger1.offPath[6][10] >= 2 && !ledger1.visibleFromMainPath(6, 10),
      `offPath=${ledger1.offPath[6][10]}`);
    const deepCell = grid1[6][10];
    check('S1F1: 深い隠しの入口は西側の1辺だけ',
      !deepCell.walls.W && deepCell.walls.N && deepCell.walls.E && deepCell.walls.S);
    const switchRatio = ledger1.ratio(6, 1);
    check('S1F1: いちごの重しスイッチが距離帯40〜70%にある',
      ledger1.dist[6][1] >= 0 && switchRatio >= 0.4 && switchRatio <= 0.7,
      `ratio=${switchRatio.toFixed(2)}`);
    check('S1F1: 川のセルは東岸へ開いていない(橋だけが渡れる)',
      [0, 1, 2, 4, 5, 6].every(r => grid1[r][5].walls.E && grid1[r][6].walls.W));
  }

  // プリンの床(5,4): 南へ跳ねると壁の向こうの水たまり(6,4)へ届き、
  // 東は川なので跳ねても川を越えられない。着地点からは歩いて入口へ戻れる
  {
    const riverKeys = new Set();
    for (const seg of SPONGE_RIVER_SEGMENTS) for (const cell of seg) riverKeys.add(`${cell.r},${cell.c}`);
    const landingOk = (r, c) => r >= 0 && r < 7 && c >= 0 && c < 11 && !riverKeys.has(`${r},${c}`)
      && (!grid1[r][c].walls.N || !grid1[r][c].walls.S || !grid1[r][c].walls.E || !grid1[r][c].walls.W);
    check('S1F1: プリンの床の南の着地点が水たまりの宝箱セル', landingOk(6, 4) && grid1[5][4].walls.S && grid1[6][4].walls.N);
    check('S1F1: プリンの床から東へ跳ねても川を越えられない', !landingOk(5, 5));
    check('S1F1: プリンの床の北・西の着地点も安全', landingOk(4, 4) && landingOk(5, 3));
    // 着地点(6,4)から入口(0,0)へ歩いて戻れる
    const seen = new Set(['6,4']); const q = [[6, 4]];
    let back = false;
    while (q.length) {
      const [r, c] = q.shift();
      if (r === 0 && c === 0) { back = true; break; }
      for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const nr = r + dr, nc = c + dc;
        if (nr < 0 || nr >= 7 || nc < 0 || nc >= 11 || seen.has(`${nr},${nc}`)) continue;
        const a = grid1[r][c], b = grid1[nr][nc];
        const open = (dr === -1 && !a.walls.N && !b.walls.S) || (dr === 1 && !a.walls.S && !b.walls.N)
          || (dc === -1 && !a.walls.W && !b.walls.E) || (dc === 1 && !a.walls.E && !b.walls.W);
        if (!open) continue;
        seen.add(`${nr},${nc}`); q.push([nr, nc]);
      }
    }
    check('S1F1: プリンの着地点から入口へ歩いて戻れる', back);
  }

  // 2階: 東ドア(2回目以降の入場)のレイアウトで検証する
  const grid2 = generateCakeMaze(9, 9, 'E');
  const blocked2 = cakeUnwalkableKeys(grid2, 9, 9);
  // 台帳は近道の辺を閉じたグリッドで距離を計算する(実装と同じ)
  const ledgerGrid2 = grid2.map(row => row.map(cell => ({
    visited: cell.visited,
    walls: { N: cell.walls.N, S: cell.walls.S, E: cell.walls.E, W: cell.walls.W },
  })));
  ledgerGrid2[4][1].walls.E = true;
  ledgerGrid2[4][2].walls.W = true;
  ledgerGrid2[4][3].walls.E = true;
  ledgerGrid2[4][4].walls.W = true;
  simulateFloor('S1F2', grid2, 9, 9, blocked2, {
    stage: 1, floor: 2, enemies: 8, seed: 102, goal: { r: 4, c: 4 }, ledgerGrid: ledgerGrid2,
    deepExclude: ['7,4', '4,5', '4,1', '4,3', '3,6', '4,2'],
    extraClaims: [
      { r: 3, c: 6, owner: 'heal' },
      { r: 4, c: 2, owner: 'gimmick' },
      { r: 4, c: 1, owner: 'reserved' },
      { r: 4, c: 3, owner: 'reserved' },
    ],
  });
  {
    const grid2n = generateCakeMaze(9, 9, 'N');
    const ledgerN = createPlacementLedger(grid2n, 9, 9, 4, 4, { blockedKeys: cakeUnwalkableKeys(grid2n, 9, 9), rng: mulberry32(103) });
    check('S1F2: 北ドアでも中心へ到達できる', ledgerN.dist[4][4] > 0);
    check('S1F2: 北ドアと東ドアで内側ドアの開口が違う',
      !grid2n[3][4].walls.S && grid2n[4][5].walls.W && !grid2[4][5].walls.W && grid2[3][4].walls.S);
    check('S1F2: 近道の通路が外側リングから中心まで開いている',
      !grid2[4][0].walls.E && !grid2[4][1].walls.E && !grid2[4][2].walls.E && !grid2[4][3].walls.E);
    const ledger2 = createPlacementLedger(ledgerGrid2, 9, 9, 4, 4, { blockedKeys: blocked2, rng: mulberry32(104) });
    check('S1F2: 回復スポット(静かな間)がボスの手前にある',
      ledger2.dist[3][6] > 0 && ledger2.dist[3][6] < ledger2.dist[4][4],
      `healDist=${ledger2.dist[3][6]} bossDist=${ledger2.dist[4][4]}`);
    // 固定宝箱は近道を閉じた距離で一番遠いセル(中のリングの北西)になる
    let deep2 = { r: 0, c: 0, d: -1 };
    const ex2 = new Set(['7,4', '4,5', '4,1', '4,3', '3,6', '4,2']);
    for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) {
      if (r === 4 && c === 4) continue;
      if (ex2.has(`${r},${c}`)) continue;
      if (ledger2.dist[r][c] > deep2.d) deep2 = { r, c, d: ledger2.dist[r][c] };
    }
    check('S1F2: 固定宝箱が中のリングの奥にある',
      deep2.r >= 2 && deep2.r <= 6 && deep2.c >= 2 && deep2.c <= 6,
      `deep=${deep2.r},${deep2.c} d=${deep2.d}`);
  }
}

console.log('--- ステージ2(わがし庭園 9x9) ---');
{
  const grid = generateWagashiMaze(9, 9);
  const blocked = wagashiUnwalkableKeys(grid, 9, 9);
  simulateFloor('S2F1', grid, 9, 9, blocked, { stage: 2, floor: 1, enemies: 8, buttons: 3, trainer: true, seed: 201 });
  simulateFloor('S2F2', grid, 9, 9, blocked, { stage: 2, floor: 2, enemies: 10, trainer: true, seed: 202 });
}

console.log('--- ステージ3/5/7/8(実寸・実ステージのシード) ---');
// 2026/12/14 追随(全ステージ点検): 前提が一律11x11になっていたが実寸は
// S3=11x11/7x13、S5=両階9x9、S7=両階9x9、S8=9x9/9x11(cols x rows)。
// ゲーム側の迷宮サイズ自体は変えない。
const STAGE_SEEDS = { 3: [370401, 370402], 5: [570401, 570402], 7: [780401, 780402], 8: [880401, 880402] };
const STAGE_FLOOR_SIZES = {
  3: [{ cols: 11, rows: 11 }, { cols: 7, rows: 13 }],
  5: [{ cols: 9, rows: 9 }, { cols: 9, rows: 9 }],
  7: [{ cols: 9, rows: 9 }, { cols: 9, rows: 9 }],
  8: [{ cols: 9, rows: 9 }, { cols: 9, rows: 11 }],
};
for (const stage of [3, 5, 7, 8]) {
  for (const floor of [1, 2]) {
    const { cols, rows } = STAGE_FLOOR_SIZES[stage][floor - 1];
    const localMath = mathWithRandom(mulberry32(STAGE_SEEDS[stage][floor - 1]));
    const genLocal = loadActualFunction('js/maze-generate.ts', 'generateMaze', {
      window: {}, currentMazeRooms: [], Math: localMath,
    }).invoke;
    const braidLocal = loadActualFunction('js/maze-generate.ts', 'braidMaze', {
      window: { MAZE_BRAID_CHANCE: 0.18 }, Math: localMath,
    }).invoke;
    const grid = genLocal(cols, rows);
    braidLocal(grid, cols, rows);
    simulateFloor(`S${stage}F${floor}`, grid, cols, rows, undefined, {
      stage, floor,
      enemies: floor === 1 ? (stage >= 7 ? 9 : 8) : (stage >= 7 ? 11 : 10),
      buttons: floor === 1 ? (stage === 3 ? 3 : stage === 5 ? 2 : 0) : 0,
      gateCol: floor === 1 && stage === 3 ? Math.max(1, Math.floor(cols / 2))
        : floor === 1 && stage === 5 ? Math.max(1, Math.floor(cols * 0.65)) : undefined,
      trainer: true,
      seed: stage * 100 + floor,
      // 2026/12/12: S5F1 は全候補が下流の先の行き止まりへ流れる危険があり
      // 「入れるセルは必ず戻れる」検証で全て弾かれるため川なしが正しい
      // 2026/12/14: 実寸に直した結果、S3F2(7x13)とS7F1(9x9)も同じく
      // 安全な候補が無く川なしが正しい(候補はあるが全て戻りループ不成立)。
      allowNoRiver: (stage === 5 && floor === 1) || (stage === 3 && floor === 2) || (stage === 7 && floor === 1),
    });
  }
}

console.log('--- ステージ6(1階渓谷 15x7 / 2階回転寿司 11x11) ---');
{
  const grid = generateSeafoodValleyMaze(15, 7);
  const blocked = seafoodUnwalkableKeys(grid, 15, 7);
  // 2026/12/09 Phase 3: ベルトの輪・潮の橋・宝箱の枝を固定配置として確保する
  const beltCells = [
    [2, 1], [2, 2], [2, 3], [2, 4], [2, 5], [2, 6], [2, 7], [2, 8],
    [3, 8], [4, 8], [4, 7], [4, 6], [4, 5], [4, 4], [4, 3],
    [5, 3], [5, 2], [5, 1], [4, 1], [3, 1],
  ];
  simulateFloor('S6F1', grid, 15, 7, blocked, {
    stage: 6, floor: 1, enemies: 8, trainer: true, seed: 601,
    extraClaims: [
      ...beltCells.map(([r, c]) => ({ r, c, owner: 'gimmick' })),
      { r: 3, c: 5, owner: 'gimmick' },
      { r: 4, c: 11, owner: 'chest-fixed' },
      { r: 6, c: 6, owner: 'gimmick' },
    ],
  });
  // 2階は回転寿司の迷宮(円形)。ゴールは中央の厨房(5,5)
  const sushiGrid = generateSushiMaze(11, 11);
  const sushiBlocked = sushiUnwalkableKeys(sushiGrid, 11, 11);
  // 輪と厨房は確保(claim)ではなく配置対象外(blocked)にする。
  // 輪を確保するとトレーナーの距離帯セルまで分離条件で弾かれてしまうため
  // (実コードの setupStage6Floor2 と同じ扱い)。
  const ringCells = [
    [3, 3], [3, 4], [3, 5], [3, 6], [3, 7], [4, 7], [5, 7], [6, 7], [7, 7],
    [7, 6], [7, 5], [7, 4], [7, 3], [6, 3], [5, 3], [4, 3],
  ];
  for (const [r, c] of ringCells) sushiBlocked.add(`${r},${c}`);
  // 厨房は配置対象外。ただしゴール(5,5)は台帳が goal として確保するため除く
  for (let r = 4; r <= 6; r++) for (let c = 4; c <= 6; c++) {
    if (!(r === 5 && c === 5)) sushiBlocked.add(`${r},${c}`);
  }
  simulateFloor('S6F2', sushiGrid, 11, 11, sushiBlocked, {
    stage: 6, floor: 2, enemies: 10, trainer: true, seed: 602, goal: { r: 5, c: 5 },
    extraClaims: [
      { r: 9, c: 5, owner: 'heal' },
      { r: 9, c: 1, owner: 'gimmick' },
    ],
  });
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
    // 2026/12/09 変更(迷宮再設計 Phase 2): 2階はショートカットを閉じた
    // ledgerGrid で台帳を開始するため、どちらも数える
    check(`stage${n}: 両フロアが配置台帳を開始する`,
      (src.match(/beginMazePlacement\((grid|ledgerGrid), cols, rows/g) || []).length >= 2);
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
    && gen.includes('チョコの川。流れに逆らえない'));
  check('main.ts が川の上流成分を打ち消す', read('js/main.ts').includes('chocoRiverRemoveUpstreamComponent'));
  // 迷宮再設計 Phase 1(ステージ1パイロット)の配線
  const stage1 = read('js/maze-stage1.ts');
  check('stage1: スポンジの回廊の生成関数がある', stage1.includes('function generateSpongeCorridorMaze'));
  check('stage1: 1階は階サイズ上書きで11x7になる', stage1.includes('applyStageMazeSize(1, 1)') && read('js/config.ts').includes('STAGE_MAZE_FLOOR_SIZES'));
  check('stage1: 橋スイッチのグループIDがある', stage1.includes("'stage1-f1-bridge'") && stage1.includes("'stage1-f1-bridge-switch'"));
  check('stage1: ろうそくのグループIDがある', stage1.includes("'stage1-f1-candles'"));
  check('stage1: 川を配置検証つきで置く', stage1.includes('validateChocoRiverPlacement') && stage1.includes('spawnChocoRiver'));
  check('stage1: 隠し宝箱のIDがある', stage1.includes('stage1-f1-riverbank-secret') && stage1.includes('stage1-f1-cream-sofa'));
  check('stage1: 2階のドアずれ・近道・回復スポットがある',
    stage1.includes('stage1F2DoorShifted') && stage1.includes("'stage1-f2-shortcut'") && stage1.includes('spawnHealSpot'));
  check('宝箱: 隠しの固定報酬がある', gen.includes('stage1-f1-cream-sofa') && gen.includes('stage1-f1-riverbank-secret'));
  check('家具: クリームのソファがある',
    read('js/island-decoration.ts').includes("'creamsofa'") && read('js/models-scenery.ts').includes('function buildCreamSofa'));
  check('会話: 空っぽ宝箱の3トーン選択肢がある',
    read('js/story.ts').includes('stage1EmptyChest') && read('js/story.ts').includes("tone: 'serious'"));
  check('stage1: プリンの床が置かれている',
    stage1.includes('SPONGE_PUDDING_CELL') && stage1.includes('spawnPuddingFloor'));
  check('プリンの床: 跳ねと着地検証の仕組みがある',
    gen.includes('function updatePuddingFloors') && gen.includes('function puddingLandingOk')
    && gen.includes('window.triggerPuddingBounce') && read('js/main.ts').includes('updatePuddingFloors(dt)'));
  check('プリンの床: 見た目のビルダーがある', read('js/models-scenery.ts').includes('function buildPuddingFloor'));
  const pkg = JSON.parse(read('package.json'));
  check('package.json の test に組み込まれている', pkg.scripts.test.includes('node test/test_maze_placement.js'));
}

console.log('--- 配置物の重なり機械検出 (2026/12/11 追加) ---');
{
  // 実機スクリーンショット(ステージ7・2階)で見つかった重なりの再発防止:
  //  - 偽の出口がボス門セル、大群が固定宝箱セルへ重なっていた
  //    (ブレイド前の最奥セルで決まる実ゴールと、ブレイド後の最奥のずれ)
  //  - 飾り(岩の集まり等)が壁へめり込んでいた
  //  - 門前に配置物が置かれて門と重なって見えた
  const cheb = (r1, c1, r2, c2) => Math.max(Math.abs(r1 - r2), Math.abs(c1 - c2));
  const cellXFor = (cols, cell) => (c) => (c - (cols - 1) / 2) * cell;
  const cellZFor = (rows, cell) => (r) => (r - (rows - 1) / 2) * cell;

  // (1) decorJitterAxis: ずらし量が壁面・セル境界を越えない
  {
    const seq = [0, 0.999999, 0.5, 0.25, 0.75];
    let si = 0;
    const fakeMath = { floor: Math.floor, min: Math.min, max: Math.max, abs: Math.abs, random: () => seq[(si++) % seq.length] };
    const jitter = loadActualFunction('js/maze-generate.ts', 'decorJitterAxis', {
      window: { CELL: 4, WALL_THICKNESS: 0.5 }, Math: fakeMath,
    }).invoke;
    const mkGrid = (wall) => [[0, 1, 2], [0, 1, 2], [0, 1, 2]].map(row => row.map(() => ({
      visited: true, walls: { N: wall, S: wall, E: wall, W: wall },
    })));
    let okWall = true, okOpen = true;
    for (let i = 0; i < 40; i++) {
      const ox = jitter(mkGrid(true), 1, 1, 'x', 1.5, 1.05);
      const oz = jitter(mkGrid(true), 1, 1, 'z', 1.5, 1.05);
      if (Math.abs(ox) > 4 / 2 - 0.25 - 1.05 - 0.04 + 1e-9) okWall = false;
      if (Math.abs(oz) > 4 / 2 - 0.25 - 1.05 - 0.04 + 1e-9) okWall = false;
      const px = jitter(mkGrid(false), 1, 1, 'x', 1.5, 1.05);
      if (Math.abs(px) > 4 / 2 - 1.05 - 0.04 + 1e-9) okOpen = false;
    }
    check('decorJitterAxis: 壁側へ半径+余白を超えて寄らない', okWall);
    check('decorJitterAxis: 開いた側でもセル境界を越えない', okOpen);
  }

  // (2) 驚き要素・夜の宝箱・動くチョコ壁: 実ゴール/固定宝箱の近くへ置かれない
  {
    const cellToWorldX = loadActualFunction('js/maze-render.ts', 'cellToWorldX', { window: { MAZE_COLS: 9, CELL: 5 } }).invoke;
    const cellToWorldZ = loadActualFunction('js/maze-render.ts', 'cellToWorldZ', { window: { MAZE_ROWS: 9, CELL: 5 } }).invoke;
    const findWalledEdges = loadActualFunction('js/maze-generate.ts', 'findSurpriseWalledEdges', { surpriseIsNearHotspot, surpriseReachableCells }).invoke;
    const findDeadEnds = loadActualFunction('js/maze-generate.ts', 'findSurpriseDeadEnds', { surpriseIsNearHotspot, surpriseReachableCells }).invoke;
    const findOpenCells = loadActualFunction('js/maze-generate.ts', 'findSurpriseOpenCells', { surpriseIsNearHotspot, surpriseReachableCells }).invoke;
    const surprisePick = loadActualFunction('js/maze-generate.ts', 'surprisePick').invoke;
    const floorIdxFromLabel = loadActualFunction('js/maze-generate.ts', 'surpriseFloorIdxFromLabel').invoke;
    const eventKind = loadActualFunction('js/maze-generate.ts', 'surpriseEventKindForFloor').invoke;
    const edgePos = loadActualFunction('js/maze-generate.ts', 'movingChocoWallEdgePosition', {
      cellToWorldX, cellToWorldZ, window: { CELL: 5 },
    }).invoke;
    const conflictsBelt = loadActualFunction('js/maze-generate.ts', 'chocoRiverConflictsBelt', { window: {} }).invoke;

    const rec = { mimic: [], pit: [], river: [], fake: [], candy: [], chest: [] };
    const swarmZones = [];
    const surpriseGlobals = {
      window: { MAZE_COLS: 9, MAZE_ROWS: 9, CELL: 5, setupStage7Floor2: () => {}, setupStage3Floor2: () => {}, setupStage5Floor2: () => {} },
      currentStageNo: 7, isCurrentVillage: false,
      SURPRISE_STAGES: [2, 3, 5, 6, 7, 8, 11, 13, 14, 15, 16],
      CHOCO_RIVER_MAX_CELLS: 4,
      chocoRiverBeltDirs: null,
      clearSurpriseElements: () => { swarmZones.length = 0; },
      surpriseFloorIdxFromLabel: floorIdxFromLabel,
      findFarthestCell,
      findSurpriseWalledEdges: findWalledEdges,
      findSurpriseDeadEnds: findDeadEnds,
      findSurpriseCorridorCells,
      findSurpriseRiverCorridors,
      findSurpriseRiverSegments,
      findSurpriseOpenCells: findOpenCells,
      surprisePick,
      movingChocoWallEdgePosition: edgePos,
      validateChocoRiverPlacement,
      chocoRiverConflictsBelt: conflictsBelt,
      surpriseEventKindForFloor: eventKind,
      surpriseHasFloor2: (n) => [2, 3, 5, 6, 7, 8].includes(n),
      cellToWorldX, cellToWorldZ,
      swarmZones,
      spawnWallMimicDisguise: (x, z, axis, pick) => rec.mimic.push(pick),
      spawnPitfallTile: (x, z, r, c) => rec.pit.push({ r, c }),
      spawnChocoRiver: (cx, cz, axis, dirSign, len, cells) => rec.river.push(...cells),
      spawnFakeExit: (x, z, kind, r, c) => rec.fake.push({ r, c, kind }),
      spawnCandyHouse: (x, z, r, c) => rec.candy.push({ r, c }),
      getGameTimeSlot: () => 'evening',
      getGameDayKey: () => '2026-12-11',
      spawnChest: (x, z, golden, id) => { rec.chest.push({ x, z, id }); return true; },
    };
    const spawnSurprise = loadActualFunction('js/maze-generate.ts', 'spawnSurpriseElementsForStage', surpriseGlobals);
    const spawnNight = loadActualFunction('js/maze-generate.ts', 'spawnNightChestForStage', surpriseGlobals).invoke;
    const chocoCandidates = loadActualFunction('js/maze-generate.ts', 'findMovingChocoWallCandidates', { findFarthestCell }).invoke;

    const secondFarthest = (grid, cols, rows, goal) => {
      // findFarthestCell と同じ距離で、ゴールを除いた最遠セル(固定宝箱の決め方)
      const dist = grid.map(row => row.map(() => -1));
      const open = (r, c, nr, nc) => {
        const a = grid[r][c], b = grid[nr][nc];
        if (nr === r - 1) return !a.walls.N && !b.walls.S;
        if (nr === r + 1) return !a.walls.S && !b.walls.N;
        if (nc === c - 1) return !a.walls.W && !b.walls.E;
        return !a.walls.E && !b.walls.W;
      };
      dist[0][0] = 0; const q = [[0, 0]];
      while (q.length) {
        const [r, c] = q.shift();
        for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
          const nr = r + dr, nc = c + dc;
          if (nr < 0 || nr >= rows || nc < 0 || nc >= cols || dist[nr][nc] !== -1) continue;
          if (!open(r, c, nr, nc)) continue;
          dist[nr][nc] = dist[r][c] + 1; q.push([nr, nc]);
        }
      }
      let best = { r: 0, c: 0, d: -1 };
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        if (r === goal.r && c === goal.c) continue;
        if (dist[r][c] > best.d) best = { r, c, d: dist[r][c] };
      }
      return best;
    };

    let surpriseBad = [], nightBad = [], chocoBad = [], shiftedCases = 0, placedCounts = { fake: 0, swarm: 0, candy: 0 };
    for (const stageNo of [3, 5, 7, 8]) {
      for (let seed = 1; seed <= 6; seed++) {
        const cols = 9, rows = 9;
        const gen = loadActualFunction('js/maze-generate.ts', 'generateMaze', {
          window: {}, currentMazeRooms: [], Math: mathWithRandom(mulberry32(seed * 1000 + stageNo)),
        }).invoke;
        const braid = loadActualFunction('js/maze-generate.ts', 'braidMaze', {
          window: { MAZE_BRAID_CHANCE: 0.2 }, Math: mathWithRandom(mulberry32(seed * 77 + stageNo)),
        }).invoke;
        const grid = gen(cols, rows, {});
        // 実ステージと同じ順序: ブレイド前に実ゴール/固定宝箱を決め、ブレイド後に驚き要素を置く
        const bossCell = findFarthestCell(grid, cols, rows, 0, 0);
        const deepCell = secondFarthest(grid, cols, rows, bossCell);
        braid(grid, cols, rows);
        const farAfter = findFarthestCell(grid, cols, rows, 0, 0);
        if (farAfter.r !== bossCell.r || farAfter.c !== bossCell.c) shiftedCases++;
        const hotspots = [bossCell, deepCell];
        rec.mimic = []; rec.pit = []; rec.river = []; rec.fake = []; rec.candy = []; rec.chest = [];
        spawnSurprise.context.currentStageNo = stageNo;
        spawnSurprise.context.foodRain = null;
        spawnSurprise.invoke(grid, 0, 0, '2かい', hotspots);
        placedCounts.fake += rec.fake.length;
        placedCounts.swarm += swarmZones.length;
        placedCounts.candy += rec.candy.length;
        const cells = [
          ...rec.pit.map(p => ({ ...p, what: 'pitfall' })),
          ...rec.river.map(p => ({ ...p, what: 'river' })),
          ...rec.fake.map(p => ({ ...p, what: 'fakeExit' })),
          ...rec.candy.map(p => ({ ...p, what: 'candyHouse' })),
          ...swarmZones.map(p => ({ r: p.r, c: p.c, what: 'swarm' })),
        ];
        for (const m of rec.mimic) {
          cells.push({ r: m.r, c: m.c, what: 'mimic' });
          cells.push(m.dir === 'E' ? { r: m.r, c: m.c + 1, what: 'mimic' } : { r: m.r + 1, c: m.c, what: 'mimic' });
        }
        const rain = spawnSurprise.context.foodRain;
        if (rain && rain.cells) for (const p of rain.cells) cells.push({ ...p, what: 'foodRain' });
        for (const cell of cells) {
          for (const h of hotspots) {
            if (cheb(cell.r, cell.c, h.r, h.c) < 2) surpriseBad.push(`S${stageNo} seed${seed} ${cell.what}@${cell.r},${cell.c} vs hotspot ${h.r},${h.c}`);
          }
        }
        // 夜の宝箱
        spawnNight(grid, 0, 0, '2かい', hotspots);
        for (const ch of rec.chest) {
          const cc = Math.round(ch.x / 5 + (cols - 1) / 2), rr = Math.round(ch.z / 5 + (rows - 1) / 2);
          for (const h of hotspots) if (cheb(rr, cc, h.r, h.c) < 2) nightBad.push(`S${stageNo} seed${seed} night@${rr},${cc}`);
        }
        // 動くチョコ壁の候補
        for (const cd of chocoCandidates(grid, cols, rows, 0, 0, hotspots)) {
          const other = cd.dir === 'E' ? { r: cd.r, c: cd.c + 1 } : { r: cd.r + 1, c: cd.c };
          for (const h of hotspots) {
            if (cheb(cd.r, cd.c, h.r, h.c) < 2 || cheb(other.r, other.c, h.r, h.c) < 2) {
              chocoBad.push(`S${stageNo} seed${seed} choco@${cd.r},${cd.c}${cd.dir}`);
            }
          }
        }
      }
    }
    check('驚き要素が実ゴール/固定宝箱の近く(チェビシェフ距離2未満)に置かれない',
      surpriseBad.length === 0, surpriseBad.slice(0, 5).join(' / '));
    check('夜の宝箱が実ゴール/固定宝箱の近くに置かれない', nightBad.length === 0, nightBad.slice(0, 5).join(' / '));
    check('動くチョコ壁の候補が実ゴール/固定宝箱に触れる辺にない', chocoBad.length === 0, chocoBad.slice(0, 5).join(' / '));
    check('走査でブレイド前後の最奥ずれケースを含んでいる', shiftedCases > 0, `shifted=${shiftedCases}`);
    check('走査で驚き要素が実際に配置されている(空振りでない)',
      placedCounts.fake + placedCounts.swarm + placedCounts.candy > 0, JSON.stringify(placedCounts));
  }

  // (3) 台帳: 門前の予約と、偽の出口の取り込み(記録セル欠落時の座標フォールバック)
  {
    const cellToWorldX = loadActualFunction('js/maze-render.ts', 'cellToWorldX', { window: { MAZE_COLS: 9, CELL: 5 } }).invoke;
    const cellToWorldZ = loadActualFunction('js/maze-render.ts', 'cellToWorldZ', { window: { MAZE_ROWS: 9, CELL: 5 } }).invoke;
    const placementCellFromWorld = loadActualFunction('js/maze-generate.ts', 'placementCellFromWorld', { window: { CELL: 5 } }).invoke;
    const gen = loadActualFunction('js/maze-generate.ts', 'generateMaze', {
      window: {}, currentMazeRooms: [], Math: mathWithRandom(mulberry32(4242)),
    }).invoke;
    const grid = gen(9, 9, {});
    const goal = findFarthestCell(grid, 9, 9, 0, 0);
    // 偽の出口が記録セル(0,0)のまま置かれた旧状態を再現する
    let fakeCell = null;
    for (let r = 0; r < 9 && !fakeCell; r++) for (let c = 0; c < 9 && !fakeCell; c++) {
      if ((r !== 0 || c !== 0) && !(r === goal.r && c === goal.c) && cheb(r, c, goal.r, goal.c) >= 3) fakeCell = { r, c };
    }
    const begin = loadActualFunction('js/maze-generate.ts', 'beginMazePlacement', {
      createPlacementLedger, placementCellFromWorld, cellToWorldX, cellToWorldZ,
      stageDecorations: [], mysteryElders: [], pitfalls: [], swarmZones: [],
      fakeExits: [{ x: cellToWorldX(fakeCell.c), z: cellToWorldZ(fakeCell.r), r: 0, c: 0 }],
      candyHouses: [], chocoRivers: [], chests: [],
    }).invoke;
    const ledger = begin(grid, 9, 9, goal);
    check('偽の出口のセルが座標から台帳へ取り込まれる', ledger.ownerAt(fakeCell.r, fakeCell.c) === 'surprise',
      `owner=${ledger.ownerAt(fakeCell.r, fakeCell.c)}`);
    const gc = grid[goal.r][goal.c];
    const approaches = [
      { open: !gc.walls.N, r: goal.r - 1, c: goal.c }, { open: !gc.walls.S, r: goal.r + 1, c: goal.c },
      { open: !gc.walls.E, r: goal.r, c: goal.c + 1 }, { open: !gc.walls.W, r: goal.r, c: goal.c - 1 },
    ].filter(d => d.open);
    check('門(ゴール)の開いた隣セルが門前として予約される',
      approaches.length > 0 && approaches.every(d => ledger.ownerAt(d.r, d.c) === 'reserved'),
      approaches.map(d => `${d.r},${d.c}:${ledger.ownerAt(d.r, d.c)}`).join(' '));
    const reservedCell = approaches[0];
    ledger.claimFixed(reservedCell.r, reservedCell.c, 'chest-fixed');
    check('門前予約は固定宝箱の claimFixed で上書きできる(競合にならない)',
      ledger.ownerAt(reservedCell.r, reservedCell.c) === 'chest-fixed' && ledger.validate().length === 0,
      ledger.validate().join(' / '));
    check('門前予約後もゴールへ到達できる', ledger.dist[goal.r][goal.c] === ledger.goalDist && ledger.goalDist > 0);
  }

  // (4) 飾りのフットプリント走査: 壁へのめり込みと配置物同士の交差がない
  {
    const claimRadius = (owner) => owner === 'goal' ? 1.7
      : (owner === 'chest' || owner === 'chest-fixed' || owner === 'chest-night') ? 0.8
      : (owner === 'enemy' || owner === 'enemy-tutorial') ? 1.0
      : owner === 'heal' ? 1.3 : owner === 'surprise' ? 1.2 : 1.0;
    const runScan = (cell, cols, rows, seed) => {
      const gen = loadActualFunction('js/maze-generate.ts', 'generateMaze', {
        window: {}, currentMazeRooms: [], Math: mathWithRandom(mulberry32(seed)),
      }).invoke;
      const grid = gen(cols, rows, {});
      const goal = findFarthestCell(grid, cols, rows, 0, 0);
      const cellToWorldX = loadActualFunction('js/maze-render.ts', 'cellToWorldX', { window: { MAZE_COLS: cols, CELL: cell } }).invoke;
      const cellToWorldZ = loadActualFunction('js/maze-render.ts', 'cellToWorldZ', { window: { MAZE_ROWS: rows, CELL: cell } }).invoke;
      const placementCellFromWorld = loadActualFunction('js/maze-generate.ts', 'placementCellFromWorld', { window: { CELL: cell } }).invoke;
      const begin = loadActualFunction('js/maze-generate.ts', 'beginMazePlacement', {
        createPlacementLedger, placementCellFromWorld, cellToWorldX, cellToWorldZ,
        stageDecorations: [], mysteryElders: [], pitfalls: [], swarmZones: [],
        fakeExits: [], candyHouses: [], chocoRivers: [], chests: [],
      }).invoke;
      const ledger = begin(grid, cols, rows, goal);
      ledger.claimFixed(goal.r, goal.c, 'goal');
      const deep = (() => {
        let best = { r: 0, c: 0, d: -1 };
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
          if (r === goal.r && c === goal.c) continue;
          if (ledger.isClaimed(r, c)) continue;
          if (ledger.dist[r][c] > best.d) best = { r, c, d: ledger.dist[r][c] };
        }
        return best;
      })();
      ledger.claimFixed(deep.r, deep.c, 'chest-fixed');
      for (let i = 0; i < 2; i++) ledger.pick('chest', { bandMin: 0.25, minSeparation: 2, minDistFromStart: 3 });
      ledger.pick('heal', { minSeparation: 1 });
      for (let i = 0; i < 8; i++) ledger.pick('enemy', { minSeparation: 2, minDistFromStart: 1 });

      const decorMath = {
        floor: Math.floor, min: Math.min, max: Math.max, abs: Math.abs, hypot: Math.hypot, PI: Math.PI,
        random: mulberry32(seed * 31 + 7),
      };
      const stageDecorations = [];
      const scatter = loadActualFunction('js/maze-generate.ts', 'scatterMazeDecorations', {
        window: { CELL: cell, WALL_THICKNESS: 0.5, scene: { add: () => {} } },
        THREE: { Box3: class { setFromObject(obj) { return obj.__box; } } },
        stageDecorations, currentPlacementLedger: ledger, cellToWorldX, cellToWorldZ, Math: decorMath,
      }).invoke;
      const radii = [0.5, 0.85, 1.06, 1.3];
      let bi = 0;
      const buildFn = () => {
        const rad = radii[(bi++) % radii.length];
        return {
          __box: { min: { x: -rad, z: -rad }, max: { x: rad, z: rad } },
          userData: {}, scale: { set: () => {} }, rotation: {},
          position: { x: 0, z: 0, set(x, y, z) { this.x = x; this.z = z; } },
          __rad: rad,
        };
      };
      scatter(grid, cols, rows, buildFn, { density: 1.0, scaleRange: [1, 1] });

      const wallFaceDist = cell / 2 - 0.25;
      const problems = [];
      const placed = stageDecorations.map(o => ({ x: o.position.x, z: o.position.z, r: o.__rad }));
      for (const d of placed) {
        const cc = Math.round(d.x / cell + (cols - 1) / 2), rr = Math.round(d.z / cell + (rows - 1) / 2);
        const cx = cellXFor(cols, cell)(cc), cz = cellZFor(rows, cell)(rr);
        const w = grid[rr][cc].walls;
        if (w.E && (cx + wallFaceDist) - d.x < d.r - 1e-9) problems.push(`wallE@${rr},${cc}`);
        if (w.W && d.x - (cx - wallFaceDist) < d.r - 1e-9) problems.push(`wallW@${rr},${cc}`);
        if (w.S && (cz + wallFaceDist) - d.z < d.r - 1e-9) problems.push(`wallS@${rr},${cc}`);
        if (w.N && d.z - (cz - wallFaceDist) < d.r - 1e-9) problems.push(`wallN@${rr},${cc}`);
        if (ledger.ownerAt(rr, cc) !== 'decor') problems.push(`unclaimed@${rr},${cc}:${ledger.ownerAt(rr, cc)}`);
      }
      for (let i = 0; i < placed.length; i++) for (let j = i + 1; j < placed.length; j++) {
        const a = placed[i], b = placed[j];
        if (Math.hypot(a.x - b.x, a.z - b.z) < a.r + b.r + 0.05 - 1e-9) problems.push(`decor-decor ${i}-${j}`);
      }
      const claims = ledger.claimsList().filter(cl => cl.owner !== 'decor' && cl.owner !== 'reserved' && cl.owner !== 'start');
      for (const d of placed) {
        for (const cl of claims) {
          const nx = cellXFor(cols, cell)(cl.c), nz = cellZFor(rows, cell)(cl.r);
          if (Math.hypot(nx - d.x, nz - d.z) < claimRadius(cl.owner) + d.r + 0.05 - 1e-9) {
            problems.push(`decor-${cl.owner}@${cl.r},${cl.c}`);
          }
        }
      }
      // 配置物同士(台帳の確保セル)のフットプリント交差
      const fps = claims.map(cl => ({ x: cellXFor(cols, cell)(cl.c), z: cellZFor(rows, cell)(cl.r), r: claimRadius(cl.owner), owner: cl.owner }));
      for (let i = 0; i < fps.length; i++) for (let j = i + 1; j < fps.length; j++) {
        const a = fps[i], b = fps[j];
        if (Math.hypot(a.x - b.x, a.z - b.z) < a.r + b.r - 1e-9) problems.push(`claim-claim ${a.owner}-${b.owner}`);
      }
      return { problems, placedCount: placed.length, goalOk: ledger.dist[goal.r][goal.c] === ledger.goalDist };
    };
    let allProblems = [], totalPlaced = 0, allGoalOk = true;
    for (const [cell, cols, rows, seed] of [[5, 9, 9, 11], [5, 9, 9, 12], [4, 11, 11, 21], [4, 11, 11, 22], [4, 15, 15, 31]]) {
      const res = runScan(cell, cols, rows, seed);
      allProblems = allProblems.concat(res.problems.map(p => `cell${cell} seed${seed} ${p}`));
      totalPlaced += res.placedCount;
      allGoalOk = allGoalOk && res.goalOk;
    }
    check('飾りのフットプリントが壁へめり込まず配置物と交差しない(全走査)',
      allProblems.length === 0, allProblems.slice(0, 6).join(' / '));
    check('フットプリント走査で飾りが実際に配置されている', totalPlaced > 0, `placed=${totalPlaced}`);
    check('フットプリント走査後もゴールへ到達できる', allGoalOk);
  }

  // (5) 配線の静的チェック
  {
    const gen = read('js/maze-generate.ts');
    check('驚き要素の配置が実ゴール情報(hotspots)を受け取る',
      gen.includes('function spawnSurpriseElementsForStage(grid: MazeCell[][], startR: number = 0, startC: number = 0, stageLabel: string = \'\', hotspots'));
    check('夜の宝箱と動くチョコ壁も hotspots を受け取る',
      gen.includes('function spawnNightChestForStage(grid: MazeCell[][], startR: number, startC: number, stageLabel: string, hotspots')
      && gen.includes('function findMovingChocoWallCandidates(grid: MazeCell[][], cols: number, rows: number, startR: number = 0, startC: number = 0, hotspots'));
    check('resetExploration が hotspots を渡す',
      read('js/maze-render.ts').includes('spawnSurpriseElementsForStage(grid, startR, startC, stageLabel, hotspots)'));
    check('偽の出口が実セルを記録する', gen.includes("spawnFakeExit(cellToWorldX(fakePick.c), cellToWorldZ(fakePick.r), kind, fakePick.r, fakePick.c)"));
    check('飾りのずらし制限(decorJitterAxis)がステージ側で使われている',
      ['js/maze-stage1.ts', 'js/maze-stage3.ts', 'js/maze-stage7.ts', 'js/maze-stage8.ts'].every(f => read(f).includes('decorJitterAxis(grid, r, c')));
    check('動くチョコ壁の天板が壁の上端へ食い込む高さになっている',
      gen.includes('cap.position.y = wallH - 0.475'));
  }
}

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
