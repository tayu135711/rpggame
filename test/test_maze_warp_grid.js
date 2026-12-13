// ふしぎな渦(ワープポータル)のグリッド内判定テスト
// (node test/test_maze_warp_grid.js)
// 2026-12-13 実機指摘: ステージ13(記憶の回廊)で渦の上に立ってもワープしない。
// 原因: isInsideMazeGrid が素の定数 MAZE_COLS/MAZE_ROWS(常に9)で東端・南端を
// 計算していたため、11x11 のステージでは東側・南側の部屋中心(x/z > 16.5)が
// 「グリッド外」と判定され、渦の接触判定も着地判定も始まらなかった。
// cellToWorldX/Z は window.MAZE_COLS/MAZE_ROWS(ステージ別サイズ)を使うので、
// 判定も同じサイズで計算しなければならない。
const { loadActualFunction } = require('./actual_logic_loader');

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}

// config.ts の定数(既定9x9)と CELL
const MAZE_COLS = 9, MAZE_ROWS = 9, CELL = 5;

function makeGridFns(cols, rows) {
  const window = { MAZE_COLS: cols, MAZE_ROWS: rows, CELL };
  const cellToWorldX = loadActualFunction('js/maze-render.ts', 'cellToWorldX', { window }).invoke;
  const cellToWorldZ = loadActualFunction('js/maze-render.ts', 'cellToWorldZ', { window }).invoke;
  const isInsideMazeGrid = loadActualFunction('js/maze-generate.ts', 'isInsideMazeGrid', {
    window, cellToWorldX, cellToWorldZ, MAZE_COLS, MAZE_ROWS,
  }).invoke;
  return { cellToWorldX, cellToWorldZ, isInsideMazeGrid };
}

// STAGE_MAZE_SIZES / STAGE_MAZE_FLOOR_SIZES にある全サイズ + 既定9x9
const SIZES = [
  [9, 9], [11, 11], [15, 7], [7, 15], [7, 13], [9, 11], [11, 7],
];
for (const [cols, rows] of SIZES) {
  const { cellToWorldX, cellToWorldZ, isInsideMazeGrid } = makeGridFns(cols, rows);
  let outside = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!isInsideMazeGrid(cellToWorldX(c), cellToWorldZ(r))) outside.push(`${r},${c}`);
    }
  }
  check(`${cols}x${rows}: 全セル中心がグリッド内判定になる`, outside.length === 0,
    'outside=' + outside.slice(0, 8).join(' '));
  // グリッドの十分外(村・入口の小部屋想定)はグリッド外のまま
  const farX = cellToWorldX(cols - 1) + CELL * 2;
  const farZ = cellToWorldZ(rows - 1) + CELL * 2;
  check(`${cols}x${rows}: グリッド外の遠い座標は外判定のまま`,
    !isInsideMazeGrid(farX, 0) && !isInsideMazeGrid(0, farZ) &&
    !isInsideMazeGrid(cellToWorldX(0) - CELL * 2, 0) && !isInsideMazeGrid(0, cellToWorldZ(0) - CELL * 2));
}

// ステージ13の実配置: 南の部屋中心(5, 20)に渦が置かれる形で、
// その上に立ったプレイヤーが判定対象になること(実機再現の形)
{
  const { isInsideMazeGrid } = makeGridFns(11, 11);
  check('ステージ13: 南の部屋中心(5,20)はグリッド内', isInsideMazeGrid(5, 20) === true);
  check('ステージ13: 東の部屋中心(20,0)はグリッド内', isInsideMazeGrid(20, 0) === true);
  check('ステージ13: 南東隅セル中心(25,25)はグリッド内', isInsideMazeGrid(25, 25) === true);
}

console.log(`\n結果: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
