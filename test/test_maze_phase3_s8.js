// 迷宮再設計 Phase 3 ステージ8「パンのしま」のテスト (node test/test_maze_phase3_s8.js)
// 2026-12-09: 発酵 (20秒ごとに近道のパターンA/Bが入れ替わる。本線は常時到達可能)、
// 食べられるパンの壁 (1回の入場で3回まで・入り直すと回復)、小麦粉の足跡の浅い隠し、
// 窯の裏の深い隠し (家具「窯の置物」)、2階「窯の中」9x11 の焼き色の順番と改変3つを検証する。
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const stage8Src = read('js/maze-stage8.ts');
const genSrc = read('js/maze-generate.ts');
const configSrc = read('js/config.ts');
const mainSrc = read('js/main.ts');
const decorSrc = read('js/island-decoration.ts');
const scenerySrc = read('js/models-scenery.ts');

// ---- 実コードの読み込み ----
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
const bfsDistances = loadActualFunction('js/maze-generate.ts', 'bfsDistances').invoke;
const findFarthestCell = loadActualFunction('js/maze-generate.ts', 'findFarthestCell').invoke;
const findSecondFarthestCell = loadActualFunction('js/maze-generate.ts', 'findSecondFarthestCell', { bfsDistances }).invoke;
const setMazeEdge = loadActualFunction('js/maze-generate.ts', 'setMazeEdge').invoke;
const mazeEdgeOpen = loadActualFunction('js/maze-generate.ts', 'mazeEdgeOpen').invoke;
const cloneMazeGrid = loadActualFunction('js/maze-generate.ts', 'cloneMazeGrid').invoke;
const mazeReachableCount = loadActualFunction('js/maze-generate.ts', 'mazeReachableCount', { bfsDistances }).invoke;
const createPlacementLedger = loadActualFunction('js/maze-generate.ts', 'createPlacementLedger').invoke;
const findMazeShortcutEdge = loadActualFunction('js/maze-generate.ts', 'findMazeShortcutEdge', { bfsDistances, mazeEdgeOpen, setMazeEdge }).invoke;
function makeDoorShift(windowObj) {
  return loadActualFunction('js/maze-generate.ts', 'applyMazeDoorShift', {
    window: windowObj, bfsDistances, mazeReachableCount, mazeEdgeOpen, setMazeEdge,
  }).invoke;
}
const BAKE_COLOR_ORDER_NAMES = ['うすい', 'きつね色', 'こんがり'];
const bakeColorOrderVerdict = loadActualFunction('js/maze-generate.ts', 'bakeColorOrderVerdict', { BAKE_COLOR_ORDER_NAMES }).invoke;

const stage8EdgeKey = loadActualFunction('js/maze-stage8.ts', 'stage8EdgeKey').invoke;
const stage8FermentEdgeOpen = loadActualFunction('js/maze-stage8.ts', 'stage8FermentEdgeOpen').invoke;
const stage8CreateEatState = loadActualFunction('js/maze-stage8.ts', 'stage8CreateEatState', { STAGE8_EAT_MAX_PER_ENTRY: 3 }).invoke;
const stage8EatBreadWall = loadActualFunction('js/maze-stage8.ts', 'stage8EatBreadWall').invoke;
const stage8FindShortcutEdges = loadActualFunction('js/maze-stage8.ts', 'stage8FindShortcutEdges', { bfsDistances, setMazeEdge, stage8EdgeKey }).invoke;
const stage8PickKilnCol = loadActualFunction('js/maze-stage8.ts', 'stage8PickKilnCol', { bfsDistances }).invoke;
const stage8FlourPathCells = loadActualFunction('js/maze-stage8.ts', 'stage8FlourPathCells').invoke;
const stage8FermentWallBlockedByPlayer = loadActualFunction('js/maze-stage8.ts', 'stage8FermentWallBlockedByPlayer').invoke;

function makeGrid(cols, rows, seed) {
  const m = mathWithRandom(mulberry32(seed));
  const gen = loadActualFunction('js/maze-generate.ts', 'generateMaze', { window: {}, currentMazeRooms: [], Math: m }).invoke;
  const braid = loadActualFunction('js/maze-generate.ts', 'braidMaze', { window: { MAZE_BRAID_CHANCE: 0.18 }, Math: m }).invoke;
  const grid = gen(cols, rows);
  const goal = findFarthestCell(grid, cols, rows);
  braid(grid, cols, rows);
  return { grid, goal };
}

// パターンのグリッドを作る (台帳用グリッドから、開いている発酵の辺だけ開ける)
function patternGrid(ledgerGrid, fermentEdges, pattern) {
  const g = cloneMazeGrid(ledgerGrid);
  fermentEdges.forEach((e, i) => {
    if (stage8FermentEdgeOpen(pattern, i)) setMazeEdge(g, e.r, e.c, e.dir, true);
  });
  return g;
}
function allClaimsReachable(grid, cols, rows, claims) {
  const dist = bfsDistances(grid, cols, rows, 0, 0);
  return claims.every(cl => dist[cl.r][cl.c] >= 0);
}

console.log('--- 発酵のパターン判定 (純粋関数) ---');
check('パターンAは辺0が開き辺1が閉じる', stage8FermentEdgeOpen('A', 0) === true && stage8FermentEdgeOpen('A', 1) === false);
check('パターンBは辺1が開き辺0が閉じる', stage8FermentEdgeOpen('B', 0) === false && stage8FermentEdgeOpen('B', 1) === true);
check('辺キーは buildMazeWallsFromGrid の形と一致する',
  stage8EdgeKey({ r: 2, c: 3, dir: 'E' }) === 'V:2:4' && stage8EdgeKey({ r: 2, c: 3, dir: 'S' }) === 'H:3:3');

// 2026/12/16 回帰: CELL=5 の壁は長さ5あるため、中心から2.2離れた端寄りでも
// 主人公の体は壁矩形に重なる。中心距離1.5だけで閉じるとめり込む。
{
  const verticalWall = { cx: 0, cz: 0, w: 0.5, d: 5 };
  const horizontalWall = { cx: 0, cz: 0, w: 5, d: 0.5 };
  check('発酵壁の端寄りを横切っている間は閉じない (縦壁)',
    stage8FermentWallBlockedByPlayer(0, 2.2, verticalWall) === true);
  check('発酵壁の端寄りを横切っている間は閉じない (横壁)',
    stage8FermentWallBlockedByPlayer(-2.2, 0, horizontalWall) === true);
  check('発酵壁の矩形と主人公半径から離れたら閉じられる',
    stage8FermentWallBlockedByPlayer(0, 3.2, verticalWall) === false
    && stage8FermentWallBlockedByPlayer(1.0, 0, verticalWall) === false);
  check('発酵壁の閉じ判定は中心距離ではなく矩形判定を使う',
    stage8Src.includes('stage8FermentWallBlockedByPlayer(px, pz, fe)')
    && !stage8Src.includes('Math.hypot(px - fe.cx, pz - fe.cz) > 1.5'));
}

console.log('--- パンの壁を食べる回数 (純粋関数) ---');
{
  const st = stage8CreateEatState();
  check('入場直後は3回食べられる', st.eatsLeft === 3);
  check('1枚目を食べられる', stage8EatBreadWall(st, 'w1') === 'eaten' && st.eatsLeft === 2);
  check('同じ壁は二度食べられない', stage8EatBreadWall(st, 'w1') === 'already' && st.eatsLeft === 2);
  check('2枚目・3枚目を食べられる',
    stage8EatBreadWall(st, 'w2') === 'eaten' && stage8EatBreadWall(st, 'w3') === 'eaten' && st.eatsLeft === 0);
  check('4枚目はおなかいっぱいで食べられない', stage8EatBreadWall(st, 'w4') === 'full' && st.eatsLeft === 0);
  const st2 = stage8CreateEatState();
  check('入り直すと回数が回復して取り逃しが無い', st2.eatsLeft === 3 && stage8EatBreadWall(st2, 'w4') === 'eaten');
}

console.log('--- 焼き色の順番判定 (純粋関数) ---');
check('最初に うすい は正しい', bakeColorOrderVerdict([], 0) === 'correct');
check('最初に きつね色 は間違い (リセットのみ)', bakeColorOrderVerdict([], 1) === 'wrong');
check('うすい→きつね色 は正しい', bakeColorOrderVerdict([0], 1) === 'correct');
check('うすい→こんがり は間違い', bakeColorOrderVerdict([0], 2) === 'wrong');
check('うすい→きつね色→こんがり で完成', bakeColorOrderVerdict([0, 1], 2) === 'complete');
check('同じ色の二度押しは間違い', bakeColorOrderVerdict([0], 0) === 'wrong');

console.log('--- 1階「パンの棚」9x9 (実シード) ---');
{
  const cols = 9, rows = 9;
  const { grid, goal } = makeGrid(cols, rows, 880401);
  const fermentEdges = stage8FindShortcutEdges(grid, cols, rows, goal, new Set(), 2, 3);
  check('発酵の辺が2本見つかる', fermentEdges.length === 2, `found=${fermentEdges.length}`);
  const fermentKeys = new Set(fermentEdges.map(stage8EdgeKey));
  const edibleEdges = stage8FindShortcutEdges(grid, cols, rows, goal, fermentKeys, 5, 2);
  check('食べられる壁の候補が3本以上ある (上限5本)', edibleEdges.length >= 3 && edibleEdges.length <= 5,
    `found=${edibleEdges.length}`);
  check('食べられる壁は発酵の辺と重ならない', edibleEdges.every(e => !fermentKeys.has(stage8EdgeKey(e))));
  const kilnCol = stage8PickKilnCol(grid, cols, rows, goal);
  check('窯の列が北端で開口のあるセルに選ばれる',
    kilnCol !== null && kilnCol >= 2 && kilnCol <= cols - 3
    && (!grid[0][kilnCol].walls.S || !grid[0][kilnCol].walls.E || !grid[0][kilnCol].walls.W),
    `kilnCol=${kilnCol}`);

  const ledgerGrid = cloneMazeGrid(grid);
  for (const e of fermentEdges) setMazeEdge(grid, e.r, e.c, e.dir, true);

  // 両パターンと本線のみ (発酵の辺を両方閉じた状態) で階段へ到達できる
  for (const pattern of ['A', 'B']) {
    const pg = patternGrid(ledgerGrid, fermentEdges, pattern);
    const dist = bfsDistances(pg, cols, rows, 0, 0);
    check(`パターン${pattern}で階段へ到達できる`, dist[goal.r][goal.c] > 0, `dist=${dist[goal.r][goal.c]}`);
    check(`パターン${pattern}で全セルへ到達できる (近道だけが入れ替わる)`,
      mazeReachableCount(pg, cols, rows) === cols * rows);
  }
  {
    const dist = bfsDistances(ledgerGrid, cols, rows, 0, 0);
    check('発酵の辺を両方閉じても本線で階段へ到達できる', dist[goal.r][goal.c] > 0);
    // 食べられる壁を全部閉じたまま (食べていない状態) でも本線は通れる
    check('食べられる壁は本線の必須経路ではない', edibleEdges.every(e => {
      const open = e.dir === 'E' ? !ledgerGrid[e.r][e.c].walls.E : !ledgerGrid[e.r][e.c].walls.S;
      return !open;
    }) && dist[goal.r][goal.c] > 0);
    // どの食べられる壁を開けても到達性は壊れない
    const g2 = cloneMazeGrid(ledgerGrid);
    for (const e of edibleEdges) setMazeEdge(g2, e.r, e.c, e.dir, true);
    check('食べられる壁を全部開けても到達性が保たれる', mazeReachableCount(g2, cols, rows) === cols * rows);
  }

  // 台帳シミュレーション (実装と同じ順序)
  const ledger = createPlacementLedger(ledgerGrid, cols, rows, goal.r, goal.c, { rng: mulberry32(801) });
  ledger.claimFixed(0, 0, 'start');
  ledger.claimFixed(goal.r, goal.c, 'goal');
  if (kilnCol !== null) ledger.claimFixed(0, kilnCol, 'gimmick');
  const shelf = ledger.pick('landmark', { bandMin: 0.05, bandMax: 0.35, minSeparation: 2, minDistFromStart: 2 });
  check('焼き色の棚を入口側に置ける', !!shelf && ledger.dist[shelf.r][shelf.c] >= 0);
  let chests = 0;
  for (let i = 0; i < 2; i++) if (ledger.pick('chest', { bandMin: 0.25, minOffPath: 1, minSeparation: 2, minDistFromStart: 3 })) chests++;
  check('宝箱2個を配置できる (現行維持)', chests === 2);
  const secret = ledger.pick('secret', { hidden: true, preferDeadEnd: true, bandMin: 0.2, minSeparation: 2 });
  check('浅い隠し (足跡の棚) が本線から直接見えない',
    !!secret && ledger.offPath[secret.r][secret.c] >= 2 && !ledger.visibleFromMainPath(secret.r, secret.c),
    secret ? `cell=${secret.r},${secret.c} offPath=${ledger.offPath[secret.r][secret.c]}` : 'no spot');
  if (secret) {
    const pathCells = stage8FlourPathCells(ledgerGrid, cols, rows, secret);
    check('足跡の列は棚のセルで終わる', pathCells.length >= 1
      && pathCells[pathCells.length - 1].r === secret.r && pathCells[pathCells.length - 1].c === secret.c);
    check('足跡の列は最大6セル', pathCells.length <= 6, `len=${pathCells.length}`);
    let adjacentOk = true;
    for (let i = 1; i < pathCells.length; i++) {
      const a = pathCells[i - 1], b = pathCells[i];
      const manhattan = Math.abs(a.r - b.r) + Math.abs(a.c - b.c);
      const cell = ledgerGrid[a.r][a.c];
      const open = (b.r === a.r - 1 && !cell.walls.N) || (b.r === a.r + 1 && !cell.walls.S)
        || (b.c === a.c - 1 && !cell.walls.W) || (b.c === a.c + 1 && !cell.walls.E);
      if (manhattan !== 1 || !open) adjacentOk = false;
    }
    check('足跡は開いた通路に沿って棚まで続く', adjacentOk);
    check('足跡の始点は棚より入口に近い',
      ledger.dist[pathCells[0].r][pathCells[0].c] < ledger.dist[secret.r][secret.c]);
  }
  const corridor = ledger.pick('corridor', { bandMin: 0.2, bandMax: 0.85, minSeparation: 2 });
  check('回廊入口へ到達できる', !!corridor && ledger.dist[corridor.r][corridor.c] >= 0);
  let enemies = 0;
  for (let i = 0; i < 9; i++) if (ledger.pick('enemy', { minSeparation: 2, minDistFromStart: 1 })) enemies++;
  check('敵9体を配置できる (現行維持)', enemies === 9, `placed=${enemies}`);
  const claims = ledger.claimsList();
  check('同じセルに重要物が2つ以上ない', new Set(claims.map(cl => `${cl.r},${cl.c}`)).size === claims.length);
  check('台帳の自己検証で問題がない', ledger.validate().length === 0, ledger.validate().join(' / '));
  for (const pattern of ['A', 'B']) {
    check(`パターン${pattern}でも全配置へ到達できる`,
      allClaimsReachable(patternGrid(ledgerGrid, fermentEdges, pattern), cols, rows, claims));
  }
}

console.log('--- 1階: 別シードでも発酵の両パターンが成立する ---');
for (const seed of [880411, 880421, 880431]) {
  const cols = 9, rows = 9;
  const { grid, goal } = makeGrid(cols, rows, seed);
  const fermentEdges = stage8FindShortcutEdges(grid, cols, rows, goal, new Set(), 2, 3);
  const ok = fermentEdges.length === 2 && ['A', 'B'].every(pattern => {
    const pg = patternGrid(grid, fermentEdges, pattern);
    return bfsDistances(pg, cols, rows, 0, 0)[goal.r][goal.c] > 0;
  });
  check(`seed=${seed}: 発酵の辺2本と両パターンの到達性`, ok, `found=${fermentEdges.length}`);
}

console.log('--- 2階「窯の中」9x11 (実シード) ---');
{
  const cols = 9, rows = 11;
  const m = mathWithRandom(mulberry32(880402));
  const gen = loadActualFunction('js/maze-generate.ts', 'generateMaze', { window: {}, currentMazeRooms: [], Math: m }).invoke;
  const braid = loadActualFunction('js/maze-generate.ts', 'braidMaze', { window: { MAZE_BRAID_CHANCE: 0.18 }, Math: m }).invoke;
  const grid = gen(cols, rows);
  const boss = findFarthestCell(grid, cols, rows);
  const deep = findSecondFarthestCell(grid, cols, rows, boss.r, boss.c);
  braid(grid, cols, rows);

  // 改変1: 扉のずれ (1回目はフラグを立てるだけ、2回目以降でずれて到達性が保たれる)
  const flags = {};
  const doorShift = makeDoorShift({ storyFlags: flags });
  const baseReach = mazeReachableCount(grid, cols, rows);
  const first = doorShift(grid, cols, rows, boss, 8);
  check('扉のずれ: 初回入場ではずれない', first === false && flags.stage8F2DoorShifted === true);
  const second = doorShift(grid, cols, rows, boss, 8);
  check('扉のずれ: 2回目以降の入場でずれる', second === true);
  check('扉のずれ: ずれてもボスへ到達でき、到達セル数が減らない',
    bfsDistances(grid, cols, rows, 0, 0)[boss.r][boss.c] > 0 && mazeReachableCount(grid, cols, rows) >= baseReach);

  // 改変2: 一方通行近道
  const shortcutEdge = findMazeShortcutEdge(grid, cols, rows, boss);
  check('一方通行近道の辺が見つかる (縮み4以上)', !!shortcutEdge && shortcutEdge.saving >= 4,
    shortcutEdge ? `saving=${shortcutEdge.saving}` : 'none');
  if (shortcutEdge) setMazeEdge(grid, shortcutEdge.r, shortcutEdge.c, shortcutEdge.dir, true);

  const usedKeys = new Set();
  if (shortcutEdge) usedKeys.add(stage8EdgeKey(shortcutEdge));
  const fermentEdges = stage8FindShortcutEdges(grid, cols, rows, boss, usedKeys, 2, 3);
  check('発酵の辺が2本見つかる (近道とは別)', fermentEdges.length === 2
    && fermentEdges.every(e => !usedKeys.has(stage8EdgeKey(e))), `found=${fermentEdges.length}`);
  for (const e of fermentEdges) { setMazeEdge(grid, e.r, e.c, e.dir, true); usedKeys.add(stage8EdgeKey(e)); }
  const bakeEdges = stage8FindShortcutEdges(grid, cols, rows, boss, usedKeys, 1, 4);
  check('焼き色ゲートの辺が見つかる', bakeEdges.length === 1);
  const bakeEdge = bakeEdges[0];
  if (bakeEdge) setMazeEdge(grid, bakeEdge.r, bakeEdge.c, bakeEdge.dir, true);

  const ledgerGrid = cloneMazeGrid(grid);
  if (shortcutEdge) setMazeEdge(ledgerGrid, shortcutEdge.r, shortcutEdge.c, shortcutEdge.dir, false);
  for (const e of fermentEdges) setMazeEdge(ledgerGrid, e.r, e.c, e.dir, false);
  if (bakeEdge) setMazeEdge(ledgerGrid, bakeEdge.r, bakeEdge.c, bakeEdge.dir, false);

  {
    const dist = bfsDistances(ledgerGrid, cols, rows, 0, 0);
    check('近道・発酵・窯の辺を全部閉じても本線でボスへ到達できる', dist[boss.r][boss.c] > 0);
    check('固定宝箱 (stage8-f2-fixed-chest) へ本線で到達できる', dist[deep.r][deep.c] > 0,
      `deep=${deep.r},${deep.c} dist=${dist[deep.r][deep.c]}`);
  }
  for (const pattern of ['A', 'B']) {
    const pg = patternGrid(ledgerGrid, fermentEdges, pattern);
    check(`パターン${pattern}でボスへ到達できる`, bfsDistances(pg, cols, rows, 0, 0)[boss.r][boss.c] > 0);
  }

  const ledger = createPlacementLedger(ledgerGrid, cols, rows, boss.r, boss.c, { rng: mulberry32(802) });
  ledger.claimFixed(0, 0, 'start');
  ledger.claimFixed(boss.r, boss.c, 'goal');
  ledger.claimFixed(deep.r, deep.c, 'chest-fixed');
  // 焼き色ボタン3つ (窯の辺を閉じた距離で到達できる場所)
  let buttons = 0;
  for (let i = 0; i < 3; i++) {
    const spot = ledger.pick('gimmick', { bandMin: 0.15, bandMax: 0.75, minSeparation: 2, minDistFromStart: 2 });
    if (spot && ledger.dist[spot.r][spot.c] >= 0) buttons++;
  }
  check('焼き色ボタン3つへ本線で到達できる', buttons === 3, `placed=${buttons}`);
  // 改変3: 発酵室 (ボス前の回復スポット)
  const heal = ledger.pick('heal', { bandMin: 0.8, bandMax: 0.95, minSeparation: 1 });
  check('発酵室の回復スポットがボスの手前にある',
    !!heal && ledger.dist[heal.r][heal.c] > 0 && ledger.dist[heal.r][heal.c] < ledger.dist[boss.r][boss.c],
    heal ? `healDist=${ledger.dist[heal.r][heal.c]} bossDist=${ledger.dist[boss.r][boss.c]}` : 'no spot');
  let chests = 0;
  if (ledger.pick('chest', { bandMin: 0.25, minOffPath: 1, minSeparation: 2, minDistFromStart: 3 })) chests++;
  check('通常宝箱1個を配置できる (固定宝箱と合わせて現行維持)', chests === 1);
  let enemies = 0;
  for (let i = 0; i < 11; i++) if (ledger.pick('enemy', { minSeparation: 2, minDistFromStart: 1 })) enemies++;
  check('敵11体を配置できる (現行維持)', enemies === 11, `placed=${enemies}`);
  const claims = ledger.claimsList();
  check('同じセルに重要物が2つ以上ない', new Set(claims.map(cl => `${cl.r},${cl.c}`)).size === claims.length);
  check('台帳の自己検証で問題がない', ledger.validate().length === 0, ledger.validate().join(' / '));
  for (const pattern of ['A', 'B']) {
    check(`パターン${pattern}でも全配置へ到達できる`,
      allClaimsReachable(patternGrid(ledgerGrid, fermentEdges, pattern), cols, rows, claims));
  }
}

console.log('--- 配線の静的チェック ---');
check('2階は階サイズ上書きで9x11になる (1階は9x9のまま)',
  /8:\s*\{\s*1:\s*\{\s*cols: 9, rows: 9 \},\s*2:\s*\{\s*cols: 9, rows: 11 \}\s*\}/.test(configSrc)
  && stage8Src.includes('applyStageMazeSize(8, 1)') && stage8Src.includes('applyStageMazeSize(8, 2)'));
check('発酵の周期は20秒', /STAGE8_FERMENT_PERIOD_SEC = 20/.test(stage8Src));
check('食べられる回数は入場ごとに3回', /STAGE8_EAT_MAX_PER_ENTRY = 3/.test(stage8Src)
  && stage8Src.includes('stage8CreateEatState()'));
check('main.ts がステージ8のフィールド判定を呼ぶ', mainSrc.includes('updateStage8Field(dt)'));
check('発酵室では壁が止まる (タイマーを進めない)', /inRoom/.test(stage8Src) && stage8Src.includes('発酵室。壁の膨らみは止まっている'));
check('閉じる壁はプレイヤーが離れるまで待つ', stage8Src.includes('pendingClose'));
check('固定宝箱ID stage8-f2-fixed-chest が残っている', stage8Src.includes("'stage8-f2-fixed-chest'"));
check('浅い隠しの宝箱IDがある', stage8Src.includes("'stage8-f1-secret-flour'"));
check('焼き色ゲートのグループIDとボタンIDがある',
  stage8Src.includes("'stage8-f2-bake-order'") && stage8Src.includes('stage8-f2-bake-color-'));
check('一方通行近道のグループIDがある', stage8Src.includes("'stage8-f2-shortcut'"));
check('扉のずれを適用する', stage8Src.includes('applyMazeDoorShift(grid, cols, rows, bossCell, 8)'));
check('敵数は1階9・2階11のまま', stage8Src.includes('spawned < 9') && stage8Src.includes('spawned < 11'));
check('焼き色の判定とリセットが pressSwitchButton にある',
  genSrc.includes('function bakeColorOrderVerdict') && genSrc.includes("'stage8-f2-bake-order'")
  && genSrc.includes('焼き色の順番がちがうみたい'));
check('家具「窯の置物」は hidden・HP+3',
  /key: 'kilnornament'.*source: 'hidden'.*effect: \{ hp: 3 \}/.test(decorSrc));
check('窯の置物の見た目のビルダーがある', scenerySrc.includes('function buildKilnOrnamentProp'));
check('窯の置物は隠しの固定付与で渡す (宝箱抽選に入れない)',
  stage8Src.includes("grantDecorationItem('kilnornament'") && stage8Src.includes('stage8F1KilnOrnament'));
check('主人公のセリフに一人称 (ぼく/わたし) が無い', !/ぼく|わたし/.test(stage8Src));
{
  // 2026/12/14 全ステージ点検: 「焼き色の棚」「窯の置物」の薄い選択肢は外し、セリフだけ残した
  check('選択肢: 焼き色の棚・窯の置物の薄い選択肢は外れている(セリフは残る)',
    !stage8Src.includes("choiceTitle: '焼き色の棚'")
    && !stage8Src.includes("choiceTitle: '窯の置物のメモ'")
    && stage8Src.includes('棚にパンが3つ並んでいる。うすい色、きつね色、こんがり色。')
    && stage8Src.includes('窯の置物を見つけた！ 島に飾れる家具だ。'));
}
check('両フロアが辺ベース壁生成と配置台帳を使う',
  (stage8Src.match(/buildMazeWallsFromGrid\(grid, cols, rows/g) || []).length >= 2
  && (stage8Src.match(/beginMazePlacement\((grid|ledgerGrid), cols, rows/g) || []).length >= 2);

console.log(`\n結果: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
