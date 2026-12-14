/**
 * test/test_water_visuals.js — ステージ2の池・ステージ6の川の水面 (2026/12/03 追加)
 *
 * 実行方法: node test/test_water_visuals.js
 * 静的チェック(配線・定数・乱数を使わないこと)と、THREEスタブで実際に
 * 水面を出す関数を動かすチェック。
 * 確認すること:
 *   - 池のセルと川のセルに水面が出る
 *   - 橋のセルでは水面が池・川の水面より下(かつ床より上)にある
 *   - 歩けない判定(グリッドの壁)が変わっていない
 *   - 橋が今まで通り渡れる(BFSで到達できる)
 *   - 水面の揺れが進み、片付け後は参照が落ちる
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');
const renderSrc = read('js/maze-render.ts');
const stage2Src = read('js/maze-stage2.ts');
const stage6Src = read('js/maze-stage6.ts');
const mainSrc = read('js/main.ts');

let passed = 0, failed = 0;
function check(label, ok, detail) {
  if (ok) { console.log(`  [PASS] ${label}`); passed++; }
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// ---- 静的チェック ----
check('maze-render.ts に spawnMazeWaterSurface がある', /function spawnMazeWaterSurface\(/.test(renderSrc));
check('maze-render.ts に updateMazeWaterSurfaces がある', /function updateMazeWaterSurfaces\(/.test(renderSrc));
check('水面の色は 0x3fa7d6', /const MAZE_WATER_COLOR: number\s*= 0x3fa7d6;/.test(renderSrc));
check('水面の不透明度は 0.72', /const MAZE_WATER_OPACITY: number\s*= 0\.72;/.test(renderSrc));
check('水面の高さは 0.09', /const MAZE_WATER_Y: number\s*= 0\.09;/.test(renderSrc));
check('橋の下の水面の高さは 0.03', /const MAZE_WATER_BRIDGE_Y: number\s*= 0\.03;/.test(renderSrc));
check('橋の下の水面は池・川の水面より低く、床(0.01)より高い', 0.01 < 0.03 && 0.03 < 0.09);
check('水面は stageDecorations に入る(片付けは clearStageObjects に任せる)',
  /stageDecorations\.push\(mesh\);/.test(renderSrc));
check('水面は当たり判定に関与しない(spawnMazeWaterSurface 内に colliders / obstacles が無い)',
  (() => {
    const body = renderSrc.split('function spawnMazeWaterSurface')[1].split('window.spawnMazeWaterSurface')[0];
    return !/mazeWallColliders|obstacles/.test(body);
  })());
check('main.ts のアニメーションループから typeof ガード付きで呼ばれる',
  /if \(typeof updateMazeWaterSurfaces === 'function'\) updateMazeWaterSurfaces\(\);/.test(mainSrc));

check('ステージ2に spawnWagashiPondWater がある', /function spawnWagashiPondWater\(cols: number, rows: number(, shift: number = 0)?\): void/.test(stage2Src));
check('ステージ2の両階から spawnWagashiPondWater を呼ぶ',
  (stage2Src.match(/spawnWagashiPondWater\(cols, rows(, bridgeShift)?\);/g) || []).length === 2);
check('ステージ2の水面ヘルパーは池の四角と橋の行から置く場所を決める',
  /wagashiPondRect\(cols, rows\)/.test(stage2Src) && /wagashiBridgeR\(cols, rows\)/.test(stage2Src));
check('ステージ6に spawnSeafoodRiverWater がある', /function spawnSeafoodRiverWater\(grid: MazeCell\[\]\[\], cols: number, rows: number\): void/.test(stage6Src));
check('ステージ6の1階(渓谷)から spawnSeafoodRiverWater を呼ぶ',
  (stage6Src.match(/spawnSeafoodRiverWater\(grid, cols, rows\);/g) || []).length === 1);
check('ステージ6の2階(回転寿司の迷宮)は渓谷の水面ではなく滝の見た目を使う',
  stage6Src.includes('function buildStage6Waterfall()'));
check('ステージ6の水面ヘルパーは渓谷レイアウト(15x7)のときだけ出す',
  /if \(cols !== SEAFOOD_VALLEY_COLS \|\| rows !== SEAFOOD_VALLEY_ROWS\) return;/.test(stage6Src));
check('水面ヘルパーは乱数を使わない(シード付き乱数の流れを変えない)',
  (() => {
    const h2 = stage2Src.split('function spawnWagashiPondWater')[1].split('\n}')[0];
    const h6 = stage6Src.split('function spawnSeafoodRiverWater')[1].split('\n}')[0];
    return !/Math\.random/.test(h2) && !/Math\.random/.test(h6);
  })());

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
    .replace(/\]\!/g, ']')
    .replace(/\)\!/g, ')')
    .replace(/: \{[^}]*\} = \{\}/g, ' = {}')
    .replace(/\): \{[^}]*\}\[\]/g, ')')
    .replace(/\): \{[^}]*\}/g, ')')
    .replace(/: MazeCell\[\]\[\]/g, '')
    .replace(/: MazeCell\[\]/g, '')
    .replace(/: MazeRoom\[\]/g, '')
    .replace(/: number\[\]\[\]/g, '')
    .replace(/: \[number, number\]\[\]/g, '')
    .replace(/: Set<string>/g, '')
    .replace(/<string>/g, '')
    .replace(/: boolean/g, '')
    .replace(/: number/g, '')
    .replace(/: void/g, '')
    .replace(/: any/g, '');
}

// ---- THREE のスタブ ----
function makeTHREE() {
  class MeshStandardMaterial { constructor(opts) { Object.assign(this, opts || {}); } }
  class PlaneGeometry { constructor(w, h) { this.width = w; this.height = h; } }
  class Mesh {
    constructor(geometry, material) {
      this.geometry = geometry;
      this.material = material;
      this.position = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
      this.rotation = { x: 0, y: 0, z: 0 };
      this.userData = {};
      this.parent = null;
      this.renderOrder = 0;
      this.receiveShadow = false;
    }
  }
  return { MeshStandardMaterial, PlaneGeometry, Mesh };
}
function makeScene() {
  return {
    children: [],
    add(m) { m.parent = this; this.children.push(m); },
    remove(m) { m.parent = null; this.children = this.children.filter(c => c !== m); },
  };
}

function buildApi() {
  const waterConsts = renderSrc.split('\n').filter(l => /^const MAZE_WATER_/.test(l));
  const seafoodConsts = stage6Src.split('\n').filter(l => /^const SEAFOOD_(VALLEY_COLS|VALLEY_ROWS|RIVER_C) /.test(l) || /^const SEAFOOD_(VALLEY_COLS|VALLEY_ROWS|RIVER_C):/.test(l) || /^const STAGE6_TIDE_BRIDGE_CELL /.test(l));
  const parts = [
    ...waterConsts,
    ...seafoodConsts,
    extractFn(renderSrc, 'cellToWorldX'),
    extractFn(renderSrc, 'cellToWorldZ'),
    extractFn(renderSrc, 'spawnMazeWaterSurface'),
    extractFn(renderSrc, 'updateMazeWaterSurfaces'),
    extractFn(stage2Src, 'wagashiPondRect'),
    extractFn(stage2Src, 'wagashiBridgeR'),
    extractFn(stage2Src, 'wagashiIsPondCell'),
    extractFn(stage2Src, 'generateWagashiMaze'),
    extractFn(stage2Src, 'spawnWagashiPondWater'),
    extractFn(stage6Src, 'generateSeafoodValleyMaze'),
    extractFn(stage6Src, 'spawnSeafoodRiverWater'),
  ];
  check('対象の関数・定数をすべて取り出せた', parts.every(p => typeof p === 'string' && p.length > 0),
    parts.map((p, i) => (p ? '' : `#${i}が空`)).filter(Boolean).join(','));
  const code = stripTypes(parts.join('\n'));
  const factory = new Function('THREE', 'window', 'stageDecorations', `
    let mazeWaterSurfaces = [];
    let currentMazeRooms = [];
    function generateMaze() { throw new Error('フォールバックは使われないはず'); }
    ${code}
    return {
      spawnMazeWaterSurface, updateMazeWaterSurfaces,
      wagashiPondRect, wagashiBridgeR, wagashiIsPondCell, generateWagashiMaze, spawnWagashiPondWater,
      generateSeafoodValleyMaze, spawnSeafoodRiverWater,
      cellToWorldX, cellToWorldZ,
      getWaterCount: () => mazeWaterSurfaces.length,
      MAZE_WATER_Y, MAZE_WATER_BRIDGE_Y, MAZE_WATER_COLOR, MAZE_WATER_OPACITY,
    };
  `);
  const scene = makeScene();
  const windowStub = { scene, CELL: 4, MAZE_COLS: 9, MAZE_ROWS: 9 };
  const decorations = [];
  const api = factory(makeTHREE(), windowStub, decorations);
  windowStub.spawnMazeWaterSurface = api.spawnMazeWaterSurface;
  return { api, scene, windowStub, decorations };
}

function bfsDist(grid, cols, rows, sr, sc) {
  const dist = Array.from({ length: rows }, () => Array(cols).fill(-1));
  const q = [[sr, sc]];
  dist[sr][sc] = 0;
  const dirs = [[-1, 0, 'N'], [1, 0, 'S'], [0, -1, 'W'], [0, 1, 'E']];
  while (q.length) {
    const [r, c] = q.shift();
    for (const [dr, dc, w] of dirs) {
      const nr = r + dr, nc = c + dc;
      if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
      if (grid[r][c].walls[w]) continue;
      if (dist[nr][nc] !== -1) continue;
      dist[nr][nc] = dist[r][c] + 1;
      q.push([nr, nc]);
    }
  }
  return dist;
}
const keyOf = (m, api) => `${m.position.x},${m.position.z}`;
function meshAt(scene, x, z) {
  return scene.children.find(m => Math.abs(m.position.x - x) < 0.001 && Math.abs(m.position.z - z) < 0.001);
}

// ---- ステージ2: 9x9(池が3x3になるサイズ) ----
{
  const { api, scene, decorations } = buildApi();
  const grid = api.generateWagashiMaze(9, 9);
  api.spawnWagashiPondWater(9, 9);

  check('ステージ2(9x9): 池の四角いっぱいに水面が9枚出る', scene.children.length === 9, `実際は${scene.children.length}枚`);
  check('ステージ2(9x9): 水面は片付け対象(stageDecorations)にも入る', decorations.length === 9);

  let pondOk = true, bridgeOk = true, matOk = true;
  for (let r = 3; r <= 5; r++) {
    for (let c = 3; c <= 5; c++) {
      const m = meshAt(scene, api.cellToWorldX(c), api.cellToWorldZ(r));
      if (!m) { pondOk = false; bridgeOk = false; continue; }
      if (r === 4) { if (Math.abs(m.position.y - api.MAZE_WATER_BRIDGE_Y) > 1e-9) bridgeOk = false; }
      else if (Math.abs(m.position.y - api.MAZE_WATER_Y) > 1e-9) pondOk = false;
      if (!(m.material.transparent === true && m.material.opacity === api.MAZE_WATER_OPACITY && m.material.color === api.MAZE_WATER_COLOR)) matOk = false;
    }
  }
  check('ステージ2(9x9): 池のセル(6セル)は水面の高さ0.09', pondOk);
  check('ステージ2(9x9): 橋の行のセル(3セル)は橋の下の高さ0.03で、水が橋の下にも続く', bridgeOk);
  check('ステージ2(9x9): 水面は半透明で水色', matOk);

  // 歩ける・歩けないは変わっていない
  const pondCells = [];
  for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) if (api.wagashiIsPondCell(r, c, 9, 9)) pondCells.push([r, c]);
  check('ステージ2(9x9): 池のセルは6つで、全部グリッド上で歩けない(壁でふさがっている)',
    pondCells.length === 6 && pondCells.every(([r, c]) => { const w = grid[r][c].walls; return w.N && w.S && w.E && w.W; }));
  const dist = bfsDist(grid, 9, 9, 0, 0);
  check('ステージ2(9x9): 橋の行を通って奥の茶室(ボス)まで今まで通り到達できる',
    dist[4][4] > 0 && dist[8][8] > 0, `橋の中央=${dist[4][4]}, 奥=${dist[8][8]}`);

  // 揺れの更新と片付け
  api.updateMazeWaterSurfaces();
  const wobbleOk = scene.children.every(m =>
    Math.abs(m.position.y - m.userData.waterBaseY) <= 0.015 + 1e-9 &&
    Math.abs(m.material.opacity - api.MAZE_WATER_OPACITY) <= 0.05 + 1e-9);
  check('ステージ2(9x9): 水面の揺れは上下±0.015・不透明度±0.05の範囲', wobbleOk);
  [...scene.children].forEach(m => scene.remove(m));
  api.updateMazeWaterSurfaces();
  check('ステージ2(9x9): 片付け後は水面の参照が落ちる', api.getWaterCount() === 0);
}

// ---- ステージ2: 7x7(適用サイズは9x9。小さいサイズでも壊れず、池は橋の1セルだけになる) ----
{
  const { api, scene, windowStub } = buildApi();
  windowStub.MAZE_COLS = 7;
  windowStub.MAZE_ROWS = 7;
  api.spawnWagashiPondWater(7, 7);
  check('ステージ2(7x7): 小さいサイズでは池の四角は橋の行の1セルだけなので、低い水面が1枚だけ出る',
    scene.children.length === 1 && Math.abs(scene.children[0].position.y - api.MAZE_WATER_BRIDGE_Y) < 1e-9,
    `実際は${scene.children.length}枚`);
}

// ---- ステージ6: 15x7の渓谷 ----
{
  const { api, scene } = buildApi();
  const grid = api.generateSeafoodValleyMaze(15, 7);
  const wallsBefore = JSON.stringify(grid.map(row => row.map(cell => cell.walls)));
  api.spawnSeafoodRiverWater(grid, 15, 7);
  const wallsAfter = JSON.stringify(grid.map(row => row.map(cell => cell.walls)));

  check('ステージ6: 川の列(列6)の全7セルと潮の橋の下に水面が出る', scene.children.length === 8, `実際は${scene.children.length}枚`);
  check('ステージ6: 水面を出してもグリッドの壁は変わらない', wallsBefore === wallsAfter);

  const riverX = api.cellToWorldX(6);
  let riverOk = true, bridgeOk = true;
  for (let r = 0; r < 7; r++) {
    const m = meshAt(scene, riverX, api.cellToWorldZ(r));
    if (!m) { riverOk = false; bridgeOk = false; continue; }
    const isBridge = [2, 4, 6].includes(r);
    if (isBridge) { if (Math.abs(m.position.y - api.MAZE_WATER_BRIDGE_Y) > 1e-9) bridgeOk = false; }
    else if (Math.abs(m.position.y - api.MAZE_WATER_Y) > 1e-9) riverOk = false;
  }
  check('ステージ6: 川のセル(橋以外4セル)は水面の高さ0.09', riverOk);
  check('ステージ6: 橋のセル(2,6)・(4,6)・(6,6)は橋の下の高さ0.03で、水が橋の下にも続く', bridgeOk);

  check('ステージ6: 橋以外の川のセルは今まで通り歩けない(壁でふさがっている)',
    [0, 1, 3, 5].every(r => { const w = grid[r][6].walls; return w.N && w.S && w.E && w.W; }));
  const dist = bfsDist(grid, 15, 7, 0, 0);
  check('ステージ6: 貝の横穴の接続を通るとボスのセル(6,14)まで近道で到達できる', dist[6][14] === 20, `距離=${dist[6][14]}`);
  check('ステージ6: 橋のセルは歩ける(到達できる)', dist[2][6] > 0 && dist[4][6] > 0 && dist[6][6] > 0);

  api.spawnSeafoodRiverWater(grid, 9, 9);
  check('ステージ6: 渓谷レイアウトでないサイズでは水面を出さない', scene.children.length === 8);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
