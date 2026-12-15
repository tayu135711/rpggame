// ステージ2「わがしのしま」の日本庭園レイアウトのテスト (node test/test_stage2_wagashi.js)
// 2026-12-02: メインステージの迷路の抜本の2つ目。ステージ2の迷路を、
// 中央に池があり、池の上に橋がかかり、池のまわりに茶室が並ぶ日本庭園にする。
// メインと同じ generateMaze ではなく、新しい generateWagashiMaze を使う(1階・2階とも)。
// グリッドの形式は今と同じ MazeCell[][] (walls N/S/E/W) なので、あとの配置はそのまま動く。
const fs = require('fs');
const path = require('path');

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}

const root = path.join(__dirname, '..');
const stageSrc = fs.readFileSync(path.join(root, 'js', 'maze-stage2.ts'), 'utf8').replace(/\r\n/g, '\n');
const mazeGenSrc = fs.readFileSync(path.join(root, 'js', 'maze-generate.ts'), 'utf8').replace(/\r\n/g, '\n');
const configSrc = fs.readFileSync(path.join(root, 'js', 'config.ts'), 'utf8').replace(/\r\n/g, '\n');

// ---- 静的な配線チェック ----
check('generateWagashiMaze がある', /function generateWagashiMaze\(cols: number, rows: number, opts: \{ bridgeShift\?: number; openPond\?: boolean \} = \{\}\): MazeCell\[\]\[\]/.test(stageSrc));
check('wagashiPondRect がある', /function wagashiPondRect\(cols: number, rows: number\): \{ r0: number; c0: number; h: number; w: number \}/.test(stageSrc));
check('wagashiBridgeR がある', /function wagashiBridgeR\(cols: number, rows: number, shift: number = 0\): number/.test(stageSrc));
check('wagashiIsPondCell がある', /function wagashiIsPondCell\(r: number, c: number, cols: number, rows: number, shift: number = 0\): boolean/.test(stageSrc));
check('wagashiPondCells がある', /function wagashiPondCells\(cols: number, rows: number, shift: number = 0\): \{ r: number; c: number \}\[\]/.test(stageSrc));
check('wagashiUnwalkableKeys がある', /function wagashiUnwalkableKeys\(grid: MazeCell\[\]\[\], cols: number, rows: number\): Set<string>/.test(stageSrc));
check('1階は generateWagashiMaze を使う(池を開ける)', /const grid\s+= generateWagashiMaze\(cols, rows, \{ openPond: true \}\);\s*\n\s*const stairCell = findFarthestCell/.test(stageSrc));
check('2階は generateWagashiMaze を使う(橋のずれ＋池を開ける)', /const grid\s+= generateWagashiMaze\(cols, rows, \{ bridgeShift, openPond: true \}\);\s*\n\s*const bossCell = findFarthestCell/.test(stageSrc));
check('迷路のサイズは 9x9(STAGE_MAZE_SIZES の 2)',
  /2: \{ cols: 9, rows: 9 \}/.test(configSrc)
  && (stageSrc.match(/applyStageMazeSize\(2\);/g) || []).length === 2);
check('庭園には braidMaze を使わない(フォールバックの generateMaze だけ)',
  !/braidMaze\(grid, cols, rows\)/.test(stageSrc)
  && (stageSrc.match(/generateMaze\(cols, rows\)/g) || []).length === 1);
// 2026/12/09 変更(迷宮再設計 Phase 2): 3つのスイッチの門は水位ギミックに置換。
// 西の部屋の入口は炭水化物の栄養の扉になり、金の宝箱は池底へ移った (ID維持)。
check('1階の西の部屋の入口は栄養の扉(入口の茶室の西の壁)',
  /buildMazeWallsFromGrid\(grid, cols, rows, new Set\(\['V:0:0'\]\)\)/.test(stageSrc)
  && /stage2WestDoorHandle = stage2WallHandles\.get\('V:0:0'\)/.test(stageSrc)
  && /spawnNutritionDoor\(cellToWorldX\(0\) - cellConst \/ 2, cellToWorldZ\(0\), wallThick, cellConst, 'carb', 'stage2-f1-nutrition-door'/.test(stageSrc)
  && !/stage2-f1-switches/.test(stageSrc));
check('1階の金の宝箱は池底にある(ID維持)',
  /spawnChest\(cellToWorldX\(pondCenter\.c\), cellToWorldZ\(pondCenter\.r\), true, 'stage2-f1-switch-treasure'\)/.test(stageSrc)
  && /spawnChest\(roomCx, roomCz, false, 'stage2-f1-secret-nutrition'\)/.test(stageSrc));
check('水位ギミックの配線がある(水門・水位切替・池の周囲の辺)',
  /function setStage2WaterLevel\(drained: boolean, cols: number, rows: number, animate: boolean = false\): void/.test(stageSrc)
  && /function wagashiPondPerimeterEdges/.test(stageSrc)
  && /function wagashiBridgeGateEdges/.test(stageSrc)
  && /spawnStage2Watergate\(cellToWorldX\(watergateCell\.c\), cellToWorldZ\(watergateCell\.r\)\)/.test(stageSrc));
check('2階改変の配線がある(橋のずれ・池底ショートカット・回復スポット)',
  /stage2F2DoorShifted/.test(stageSrc)
  && /registerSwitchGate\(handle, 'stage2-f2-shortcut', 1\)/.test(stageSrc)
  && /spawnHealSpot\(cellToWorldX\(healCell\.c\), cellToWorldZ\(healCell\.r\)\)/.test(stageSrc));
check('テーマ色は変えていない(1階の壁・床)',
  /wallMat\.color\.setHex\(0x3a4a28\);/.test(stageSrc)
  && /mazeFloorMat\.color\.setHex\(0x1d2514\);/.test(stageSrc));
check('テーマ色は変えていない(2階の壁・床)',
  /wallMat\.color\.setHex\(0x24331a\);/.test(stageSrc)
  && /mazeFloorMat\.color\.setHex\(0x121a0d\);/.test(stageSrc));
check('森の雰囲気は変えていない(両階とも setForestAtmosphere)',
  (stageSrc.match(/setForestAtmosphere\(\);/g) || []).length >= 2);
check('BGMは変えていない(両階とも stage2)',
  (stageSrc.match(/playBgm\(bgmPaths\.stage2\)/g) || []).length >= 2);
check('配置のガード: usedCells・chestUsed に歩けないセルを入れる(両階・4か所)',
  (stageSrc.match(/Set<string>\(\[\.\.\.wagashiBlocked/g) || []).length === 4);
check('配置のガード: 飾りの散布も歩けないセルを避ける(2026/12/04 全面点検で追加)',
  stageSrc.includes('...[...wagashiBlocked].map('));
check('飾りの除外に池のセルを入れる(両階)',
  (stageSrc.match(/\.\.\.wagashiPondCells\(cols, rows/g) || []).length === 2);
check('木・たいまつの配置で池のセルを避ける(両階・4か所)',
  (stageSrc.match(/if \(wagashiIsPondCell\(r, c, cols, rows/g) || []).length === 4);

// ---- 関数の切り出しと型の除去 ----
function extractFn(src, name) {
  const lines = src.split('\n');
  const startIdx = lines.findIndex(l => l.startsWith('function ' + name + '('));
  if (startIdx === -1) return null;
  let endIdx = startIdx + 1;
  while (endIdx < lines.length && lines[endIdx] !== '}') endIdx++;
  if (endIdx >= lines.length) return null;
  return lines.slice(startIdx, endIdx + 1).join('\n');
}
function stripTypes(code) {
  return code
    // 2026/12/09 追加(迷宮再設計 Phase 2): opts 引数の型注釈を落とす
    .replace(/opts: \{[^}]*\} = \{\}/g, 'opts = {}')
    .replace(/\]\!/g, ']')
    .replace(/\)\!/g, ')')
    .replace(/: \{[^}]*\}\[\]/g, '')
    .replace(/\): \{[^}]*\}\[\]/g, ')')
    .replace(/\): \{[^}]*\}/g, ')')
    .replace(/: MazeCell\[\]\[\]/g, '')
    .replace(/: MazeCell\[\]/g, '')
    .replace(/: MazeRoom\[\]/g, '')
    .replace(/: number\[\]\[\]/g, '')
    .replace(/: \{ r: number; c: number; d: number \}/g, '')
    .replace(/: Set<string>/g, '')
    .replace(/<string>/g, '')
    .replace(/: boolean/g, '')
    .replace(/: number/g, '')
    .replace(/: void/g, '');
}

const wagashiFn = extractFn(stageSrc, 'generateWagashiMaze');
const pondRectFn = extractFn(stageSrc, 'wagashiPondRect');
const bridgeFn = extractFn(stageSrc, 'wagashiBridgeR');
const isPondFn = extractFn(stageSrc, 'wagashiIsPondCell');
const pondCellsFn = extractFn(stageSrc, 'wagashiPondCells');
const unwalkableFn = extractFn(stageSrc, 'wagashiUnwalkableKeys');
const farthestFn = extractFn(mazeGenSrc, 'findFarthestCell');
const secondFn = extractFn(mazeGenSrc, 'findSecondFarthestCell');
const bfsFn = extractFn(mazeGenSrc, 'bfsDistances');
check('対象の関数をすべて取り出せた',
  !!(wagashiFn && pondRectFn && bridgeFn && isPondFn && pondCellsFn && unwalkableFn && farthestFn && secondFn && bfsFn));

function buildApi() {
  const harness = `
    let currentMazeRooms = [];
    const window = {};
    function generateMaze(cols, rows) { return null; }
    ${stripTypes(pondRectFn)}
    ${stripTypes(bridgeFn)}
    ${stripTypes(isPondFn)}
    ${stripTypes(pondCellsFn)}
    ${stripTypes(unwalkableFn)}
    ${stripTypes(wagashiFn)}
    ${stripTypes(farthestFn)}
    ${stripTypes(secondFn)}
    ${stripTypes(bfsFn)}
    return {
      generateWagashiMaze, wagashiPondRect, wagashiBridgeR, wagashiIsPondCell, wagashiPondCells, wagashiUnwalkableKeys,
      findFarthestCell, findSecondFarthestCell, bfsDistances,
      getRooms: () => currentMazeRooms,
      getWindowRooms: () => window.currentMazeRooms,
    };
  `;
  return new Function(harness)();
}
const api = buildApi();

// ---- BFS(壁をたどって到達できるセルを数える) ----
function bfsReachable(grid, cols, rows, startR, startC) {
  const seen = Array.from({ length: rows }, () => Array(cols).fill(false));
  const queue = [{ r: startR, c: startC }];
  seen[startR][startC] = true;
  let count = 0;
  while (queue.length) {
    const cur = queue.shift();
    count++;
    const cell = grid[cur.r][cur.c];
    const moves = [];
    if (!cell.walls.N) moves.push({ r: cur.r - 1, c: cur.c });
    if (!cell.walls.S) moves.push({ r: cur.r + 1, c: cur.c });
    if (!cell.walls.E) moves.push({ r: cur.r, c: cur.c + 1 });
    if (!cell.walls.W) moves.push({ r: cur.r, c: cur.c - 1 });
    for (const m of moves) {
      if (m.r < 0 || m.r >= rows || m.c < 0 || m.c >= cols) continue;
      if (!seen[m.r][m.c]) { seen[m.r][m.c] = true; queue.push(m); }
    }
  }
  return { count, seen };
}
function openBetween(grid, r1, c1, r2, c2) {
  const a = grid[r1][c1], b = grid[r2][c2];
  if (r2 === r1 + 1) return !a.walls.S && !b.walls.N;
  if (r2 === r1 - 1) return !a.walls.N && !b.walls.S;
  if (c2 === c1 + 1) return !a.walls.E && !b.walls.W;
  if (c2 === c1 - 1) return !a.walls.W && !b.walls.E;
  return false;
}
function cellClosed(grid, r, c) {
  const w = grid[r][c].walls;
  return w.N && w.S && w.E && w.W;
}
function cellOpen(grid, r, c) {
  return !cellClosed(grid, r, c);
}

// ---- 9x9(ステージ2の実際のサイズ)で動かす ----
const COLS = 9, ROWS = 9;
const grid = api.generateWagashiMaze(COLS, ROWS);

check('グリッドは9行x9列', grid.length === ROWS && grid.every(row => row.length === COLS));
check('全セルが walls N/S/E/W(真偽値)を持つ',
  grid.every(row => row.every(cell => cell && cell.walls
    && typeof cell.walls.N === 'boolean' && typeof cell.walls.S === 'boolean'
    && typeof cell.walls.E === 'boolean' && typeof cell.walls.W === 'boolean')));
check('池は中央の3x3(行3-5・列3-5)', (() => {
  const p = api.wagashiPondRect(COLS, ROWS);
  return p.r0 === 3 && p.c0 === 3 && p.h === 3 && p.w === 3;
})());
check('橋の行は池の中央の行(4)', api.wagashiBridgeR(COLS, ROWS) === 4);
check('池のセルは6つ(3x3から橋の行を除く)', api.wagashiPondCells(COLS, ROWS).length === 6);
check('池のセルは壁で囲まれている(開口0)',
  api.wagashiPondCells(COLS, ROWS).every(({ r, c }) => cellClosed(grid, r, c)));
check('橋のセル(行4・列3-5)は開いている(池を渡れる)',
  [3, 4, 5].every(c => cellOpen(grid, 4, c))
  && openBetween(grid, 4, 2, 4, 3) && openBetween(grid, 4, 5, 4, 6));
check('wagashiIsPondCell は池で true、橋・入口で false',
  api.wagashiIsPondCell(3, 4, COLS, ROWS) === true
  && api.wagashiIsPondCell(5, 5, COLS, ROWS) === true
  && api.wagashiIsPondCell(4, 4, COLS, ROWS) === false
  && api.wagashiIsPondCell(0, 0, COLS, ROWS) === false
  && api.wagashiIsPondCell(1, 4, COLS, ROWS) === false);
check('茶室は4つあり、どれも3x3で内部は全部開いている',
  (() => {
    const rooms = [[0, 0], [0, 6], [6, 6], [6, 0]];
    return rooms.every(([r0, c0]) => {
      for (let r = r0; r < r0 + 3; r++) for (let c = c0; c < c0 + 3; c++) {
        if (r + 1 < r0 + 3 && !openBetween(grid, r, c, r + 1, c)) return false;
        if (c + 1 < c0 + 3 && !openBetween(grid, r, c, r, c + 1)) return false;
      }
      return true;
    });
  })());
check('上の廊下(行1)は入口の茶室から中の茶室までつながっている',
  (() => { for (let c = 2; c < 6; c++) if (!openBetween(grid, 1, c, 1, c + 1)) return false; return true; })());
check('下の廊下(行7)は西の庭から奥の茶室までつながっている',
  (() => { for (let c = 2; c < 6; c++) if (!openBetween(grid, 7, c, 7, c + 1)) return false; return true; })());
check('左の廊下(列2)は入口の茶室から西の庭までつながっている',
  (() => { for (let r = 2; r < 6; r++) if (!openBetween(grid, r, 2, r + 1, 2)) return false; return true; })());
check('右の廊下(列6)は中の茶室から奥の茶室までつながっている',
  (() => { for (let r = 2; r < 6; r++) if (!openBetween(grid, r, 6, r + 1, 6)) return false; return true; })());
check('外周の壁は全部閉じている',
  (() => {
    for (let c = 0; c < COLS; c++) if (!grid[0][c].walls.N || !grid[ROWS - 1][c].walls.S) return false;
    for (let r = 0; r < ROWS; r++) if (!grid[r][0].walls.W || !grid[r][COLS - 1].walls.E) return false;
    return true;
  })());

const reach = bfsReachable(grid, COLS, ROWS, 0, 0);
check('開始位置(入口の茶室・0,0)から歩ける51セルに全部到達できる', reach.count === 51);
check('池のセルには到達できない(6セルは到達不可)',
  api.wagashiPondCells(COLS, ROWS).every(({ r, c }) => !reach.seen[r][c]));
check('歩けないセルは30(池6＋庭の壁24)',
  api.wagashiUnwalkableKeys(grid, COLS, ROWS).size === 30);
check('wagashiUnwalkableKeys は池を含み、入口と橋を含まない',
  (() => {
    const keys = api.wagashiUnwalkableKeys(grid, COLS, ROWS);
    return keys.has('3,4') && keys.has('5,5') && !keys.has('0,0') && !keys.has('4,4') && !keys.has('7,7');
  })());
const farthest = api.findFarthestCell(grid, COLS, ROWS, 0, 0);
check('開始位置から一番遠いセルは奥の茶室の隅(8,8)である', farthest.r === 8 && farthest.c === 8);
check('開始位置から一番遠いセルの距離は16', farthest.d === 16);
check('ボスのセル(一番遠いセル)は奥の茶室の中にある(行6-8・列6-8)',
  farthest.r >= 6 && farthest.r <= 8 && farthest.c >= 6 && farthest.c <= 8);
const second = api.findSecondFarthestCell(grid, COLS, ROWS, farthest.r, farthest.c);
check('2番目に遠いセルは(7,8)で距離15', second.r === 7 && second.c === 8 && second.d === 15);

const rooms = api.getRooms();
check('茶室は currentMazeRooms に4つ登録される',
  rooms.length === 4);
check('currentMazeRooms は window にも出ている', api.getWindowRooms() === rooms);
check('部屋の一覧は茶室4つ(入口・中・奥・西の庭、3x3)',
  rooms.length === 4
  && rooms.some(rm => rm.r === 0 && rm.c === 0 && rm.w === 3 && rm.h === 3 && rm.centerR === 1 && rm.centerC === 1)
  && rooms.some(rm => rm.r === 0 && rm.c === 6 && rm.w === 3 && rm.h === 3 && rm.centerR === 1 && rm.centerC === 7)
  && rooms.some(rm => rm.r === 6 && rm.c === 6 && rm.w === 3 && rm.h === 3 && rm.centerR === 7 && rm.centerC === 7)
  && rooms.some(rm => rm.r === 6 && rm.c === 0 && rm.w === 3 && rm.h === 3 && rm.centerR === 7 && rm.centerC === 1));
check('敵・宝箱を置けるセルが十分ある(開始・ボス以外で49)',
  (() => {
    let n = 0;
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      if ((r === 0 && c === 0) || (r === farthest.r && c === farthest.c)) continue;
      if (reach.seen[r][c]) n++;
    }
    return n === 49;
  })());
check('2回生成しても同じ形になる(決め打ちでランダム要素なし)',
  (() => {
    const g2 = api.generateWagashiMaze(COLS, ROWS);
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const a = grid[r][c].walls, b = g2[r][c].walls;
      if (a.N !== b.N || a.S !== b.S || a.E !== b.E || a.W !== b.W) return false;
    }
    return true;
  })());

// ---- ほかのサイズでも壊れない ----
for (const [c2, r2, walkable, fx, fy, fd] of [[7, 7, 41, 6, 6, 12], [11, 11, 61, 10, 10, 20], [13, 11, 67, 12, 10, 22]]) {
  const g = api.generateWagashiMaze(c2, r2);
  const rc = bfsReachable(g, c2, r2, 0, 0);
  check(`${c2}x${r2}でも歩ける${walkable}セルに全部到達できる`, rc.count === walkable);
  const f = api.findFarthestCell(g, c2, r2, 0, 0);
  check(`${c2}x${r2}でも一番遠いセルは奥の茶室の隅(${fy},${fx})・距離${fd}である`, f.r === fy && f.c === fx && f.d === fd);
  const rms = api.getRooms();
  check(`${c2}x${r2}でも茶室は4つ登録される`, rms.length === 4);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
