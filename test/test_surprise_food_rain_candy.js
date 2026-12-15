/**
 * test/test_surprise_food_rain_candy.js — 驚き要素「食べ物の雨」「お菓子の家」(2026/12/10 追加)
 * 退避ファイル js/stage-random-events.ts の2イベントを、現行の驚き要素の作法
 * (決定的な抽選・到達ガード・usedCells での競合回避)に合わせて作り直したもの。
 * 6 食べ物の雨: 30秒間、栄養5種の拾い物が最大20個降る。キャッチで栄養が胃袋へ。
 *    胃袋の上限は3(NUTRIENT_BUFFER_MAX)なので、残るのは最後の3個分まで。
 * 7 お菓子の家: 壁を食べると栄養。3回食べると魔女戦(逃走不可のイベント戦)。
 *    魔女はそのステージ帯の雑魚プールから一番HPが高い敵。新規の数値は作らない。
 * 6と7は1回の入場でどちらか1つまで(決定的。3分の1のフロアはどちらも無し)。
 * 実行方法: node test/test_surprise_food_rain_candy.js
 * maze-generate.ts の驚き要素ブロックを抜き出して vm で動かす(test_surprise_elements と同じ形)。
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const mazeSrc = fs.readFileSync(path.join(root, 'js', 'maze-generate.ts'), 'utf8').replace(/\r\n/g, '\n');
const renderSrc = fs.readFileSync(path.join(root, 'js', 'maze-render.ts'), 'utf8').replace(/\r\n/g, '\n');
const battleUiSrc = fs.readFileSync(path.join(root, 'js', 'battle-ui.ts'), 'utf8').replace(/\r\n/g, '\n');
const stomachSrc = fs.readFileSync(path.join(root, 'js', 'stomach.ts'), 'utf8');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

function extractFunction(text, signature) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) return null;
  let depth = 0;
  let end = start;
  for (let i = start; i < lines.length; i++) {
    const line = lines[i];
    for (const ch of line) {
      if (ch === '{') depth++;
      if (ch === '}') depth--;
    }
    if (i > start && depth <= 0) { end = i; break; }
  }
  return lines.slice(start, end + 1).join('\n');
}

function runJsIn(ctx, code, file, ret) {
  const js = transformSync(path.join(root, 'js', file), code).code;
  return vm.runInContext('(function(){\n' + js + '\n;return (' + ret + ');\n})()', ctx);
}

// ---------- THREE のスタブ ----------
class StubColor {
  constructor(hex) { this.hex = hex; }
  getHex() { return this.hex; }
  setHex(h) { this.hex = h; }
}
class StubMaterial {
  constructor(o) {
    this.opts = o || {};
    this.color = new StubColor((o && typeof o.color === 'number') ? o.color : 0xffffff);
  }
}
class StubMesh {
  constructor(geo, mat) {
    this.geometry = geo; this.material = mat;
    this.position = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
    this.rotation = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } }; // 2026/12/16 追随: 本体が rotation.set を使う
    this.scale = { x: 1, y: 1, z: 1, multiplyScalar(s) { this.x *= s; this.y *= s; this.z *= s; }, setScalar(s) { this.x = s; this.y = s; this.z = s; }, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
    this.castShadow = false; this.receiveShadow = false;
    this.visible = true;
    this.children = [];
  }
  add(child) { this.children.push(child); }
}
class StubGroup extends StubMesh {
  constructor() { super(null, null); }
}
const THREE = {
  Group: StubGroup,
  Mesh: StubMesh,
  SphereGeometry: function (r, w, h) { return { type: 'SphereGeometry', parameters: { radius: r, widthSeg: w, heightSeg: h } }; },
  BoxGeometry: function (w, h, d) { return { type: 'BoxGeometry', parameters: { width: w, height: h, depth: d } }; },
  ConeGeometry: function (r, h, s) { return { type: 'ConeGeometry', parameters: { radius: r, height: h, seg: s } }; },
  PlaneGeometry: function (w, h) { return { type: 'PlaneGeometry', parameters: { width: w, height: h } }; },
  MeshStandardMaterial: StubMaterial,
  MeshBasicMaterial: StubMaterial,
};

// ---------- 記録用の配列 ----------
const sceneAdds = [];
const sceneRemoves = [];
const toasts = [];
const nutrients = [];
const battleCalls = [];
const confirmDialogCalls = [];
const disposeCalls = [];
const enemies = [];
const chests = [];

const playerPos = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
function setPlayer(x, z) { playerPos.x = x; playerPos.y = 0; playerPos.z = z; }
function resetRecords() {
  sceneAdds.length = 0; sceneRemoves.length = 0; toasts.length = 0; nutrients.length = 0;
  battleCalls.length = 0; confirmDialogCalls.length = 0; disposeCalls.length = 0;
  enemies.length = 0; chests.length = 0;
}

// 魔女選び用: HPの違う敵タイプとステージ帯プール
const ENEMY_TYPES = [
  { name: 'タイプ0', baseHp: 50 },
  { name: 'タイプ1', baseHp: 80 },
  { name: 'タイプ2', baseHp: 60 },
  { name: 'タイプ3', baseHp: 120 },
  { name: 'タイプ4', baseHp: 90 },
  { name: 'タイプ5', baseHp: 200 },
];
const STAGE_MOB_TYPE_IDX = { 2: [0, 1, 2], 3: [1, 3, 4], 6: [2, 4, 5] };

const windowStub = {
  scene: {
    add(m) { sceneAdds.push(m); },
    remove(m) { sceneRemoves.push(m); },
  },
  CELL: 5, WALL_THICKNESS: 0.5, WALL_HEIGHT: 3.2,
  MAZE_COLS: 9, MAZE_ROWS: 9,
  player: { position: playerPos },
  ENEMY_TYPES,
  STAGE_MOB_TYPE_IDX,
  showToast(msg) { toasts.push(msg); },
  showTransitionLoading() {},
  hideTransitionLoading() {},
  afterTwoFrames(cb) { cb(); },
  openConfirmDialog(opts) { confirmDialogCalls.push(opts); return true; },
  beginBattleWithLoading(cb) { cb(); },
  scaleEnemyHp(hp) { return hp; },
  getNutritionDisplayName(n) { return n; },
  setupStage2Floor2() {}, setupStage3Floor2() {}, setupStage5Floor2() {},
  setupStage6Floor2() {}, setupStage7Floor2() {}, setupStage8Floor2() {},
};
const ctx = vm.createContext({
  window: windowStub,
  THREE,
  console,
  performance,
  SFX: { surprisePop() {}, pitfallFall() {}, encounterJingle() {}, chest() {} },
  mazeWallColliders: [],
  stageDecorations: [],
  enemies,
  chests,
  ENEMY_TYPES,
  currentStageNo: 2,
  currentMapMode: 'stage',
  isCurrentVillage: false,
  battleState: false,
  dialogueOpen: false,
  confirmDialogOpen: false,
  farCell: { r: 8, c: 8, d: 16 },
  disposeStageGeometry: (m) => { disposeCalls.push(m); },
  addNutrient: (n) => { nutrients.push(n); },
  actuallyStartBattle: (e) => { battleCalls.push(e); },
  createMazeWallSegmentMesh: () => new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({})),
  spawnChocoBar: (x, z) => { enemies.push({ alive: true, mesh: { position: { x, z } }, type: { name: '板チョコ' } }); },
  spawnChest: () => {},
  spawnEnemy: (x, z) => { enemies.push({ alive: true, mesh: { position: { x, z } } }); },
  collidesWithWalls: () => false,
  isFieldPositionAllowed: () => true,
});
vm.runInContext('findFarthestCell = function() { return farCell; };', ctx);

const cellToWorldXFn = extractFunction(renderSrc, 'function cellToWorldX');
const cellToWorldZFn = extractFunction(renderSrc, 'function cellToWorldZ');
const edgePosFn = extractFunction(mazeSrc, 'function movingChocoWallEdgePosition');
const stairsGateFn = extractFunction(mazeSrc, 'function buildStairsGate');
const bossGateFn = extractFunction(mazeSrc, 'function buildBossGate');
for (const [code, name] of [[cellToWorldXFn, 'cellToWorldX'], [cellToWorldZFn, 'cellToWorldZ'],
  [edgePosFn, 'movingChocoWallEdgePosition'], [stairsGateFn, 'buildStairsGate'], [bossGateFn, 'buildBossGate']]) {
  if (!code) { console.error('  [FAIL] 抜き出し失敗: ' + name); failed++; }
}

const chunkStart = mazeSrc.indexOf('const SURPRISE_STAGES');
const debugMarker = '(window as any).getSurpriseElementsDebug = () => ({';
const debugStart = mazeSrc.indexOf(debugMarker);
const chunkEnd = mazeSrc.indexOf('\n}', debugStart) + 2;
const chunk = mazeSrc.slice(chunkStart, chunkEnd);

const api = runJsIn(ctx,
  [cellToWorldXFn, cellToWorldZFn, edgePosFn, stairsGateFn, bossGateFn, chunk].join('\n'),
  'maze-generate.ts',
  `{ spawnSurpriseElementsForStage, updateSurpriseElements, clearSurpriseElements,
     getSurpriseElementsDebug: window.getSurpriseElementsDebug,
     surpriseEventKindForFloor, findSurpriseOpenCells, pickCandyWitchTypeIdx,
     foodRainDropCell, foodRainCanCollect, surpriseReachableCells,
     FOOD_RAIN_DURATION, FOOD_RAIN_INTERVAL, FOOD_RAIN_MAX, CANDY_HOUSE_MAX_BITES,
     SURPRISE_NUTRIENTS, SURPRISE_STAGES, cellToWorldX, cellToWorldZ }`);

const spawn = api.spawnSurpriseElementsForStage;
const update = api.updateSurpriseElements;
const clearAll = api.clearSurpriseElements;
const debug = api.getSurpriseElementsDebug;
const cellX = (c) => api.cellToWorldX(c);
const cellZ = (r) => api.cellToWorldZ(r);

// ---------- テスト用グリッド ----------
// test_surprise_elements と同じ9x9ループ。入口(0,0)→ループ→ゴール(8,8)。
function makeGrid() {
  const grid = [];
  for (let r = 0; r < 9; r++) {
    const row = [];
    for (let c = 0; c < 9; c++) row.push({ walls: { N: true, S: true, E: true, W: true }, visited: false });
    grid.push(row);
  }
  const openBetween = (r1, c1, r2, c2) => {
    if (r2 === r1 + 1 && c2 === c1) { grid[r1][c1].walls.S = false; grid[r2][c2].walls.N = false; }
    else if (r2 === r1 - 1 && c2 === c1) { grid[r1][c1].walls.N = false; grid[r2][c2].walls.S = false; }
    else if (c2 === c1 + 1 && r2 === r1) { grid[r1][c1].walls.E = false; grid[r2][c2].walls.W = false; }
    else if (c2 === c1 - 1 && r2 === r1) { grid[r1][c1].walls.W = false; grid[r2][c2].walls.E = false; }
  };
  const openPath = (cells) => { for (let i = 0; i + 1 < cells.length; i++) openBetween(cells[i][0], cells[i][1], cells[i + 1][0], cells[i + 1][1]); };
  openPath([[0, 0], [0, 1], [1, 1]]);
  openPath([[1, 1], [1, 2], [1, 3], [1, 4], [1, 5], [2, 5], [3, 5], [4, 5], [5, 5], [5, 4], [5, 3], [5, 2], [5, 1], [4, 1], [3, 1], [2, 1], [1, 1]]);
  openPath([[5, 5], [6, 5], [7, 5], [8, 5], [8, 6], [8, 7], [8, 8]]);
  openPath([[3, 5], [3, 6], [3, 7]]);
  openPath([[5, 3], [6, 3], [7, 3]]);
  openPath([[2, 1], [2, 2], [2, 3], [2, 4], [2, 5]]);
  openPath([[3, 1], [3, 2], [3, 3], [3, 4], [3, 5]]);
  openPath([[2, 2], [3, 2]]);
  openPath([[2, 4], [3, 4]]);
  return grid;
}
// 手組みレイアウト風: 通路は外周だけ。内側は壁4方向の岩(到達不能)。
function makeSealedGrid() {
  const grid = [];
  for (let r = 0; r < 9; r++) {
    const row = [];
    for (let c = 0; c < 9; c++) row.push({ walls: { N: true, S: true, E: true, W: true }, visited: false });
    grid.push(row);
  }
  const openBetween = (r1, c1, r2, c2) => {
    if (r2 === r1 + 1 && c2 === c1) { grid[r1][c1].walls.S = false; grid[r2][c2].walls.N = false; }
    else if (r2 === r1 - 1 && c2 === r1) { grid[r1][c1].walls.N = false; grid[r2][c2].walls.S = false; }
    else if (c2 === c1 + 1 && r2 === r1) { grid[r1][c1].walls.E = false; grid[r2][c2].walls.W = false; }
    else if (c2 === c1 - 1 && r2 === r1) { grid[r1][c1].walls.W = false; grid[r2][c2].walls.E = false; }
  };
  const openPath = (cells) => { for (let i = 0; i + 1 < cells.length; i++) openBetween(cells[i][0], cells[i][1], cells[i + 1][0], cells[i + 1][1]); };
  openPath([[0, 0], [0, 1], [0, 2], [0, 3], [0, 4], [0, 5], [0, 6], [0, 7], [0, 8]]);
  openPath([[0, 8], [1, 8], [2, 8], [3, 8], [4, 8], [5, 8], [6, 8], [7, 8], [8, 8]]);
  openPath([[0, 4], [1, 4], [2, 4]]); // 行き止まりの枝
  return grid;
}
function reachableSet(grid, sr, sc) {
  const seen = new Set([`${sr},${sc}`]);
  const q = [[sr, sc]];
  const dirs = [[-1, 0, 'N', 'S'], [1, 0, 'S', 'N'], [0, -1, 'W', 'E'], [0, 1, 'E', 'W']];
  while (q.length) {
    const [r, c] = q.pop();
    for (const [dr, dc, w, ow] of dirs) {
      const nr = r + dr, nc = c + dc;
      if (nr < 0 || nc < 0 || nr >= 9 || nc >= 9 || seen.has(`${nr},${nc}`)) continue;
      if (grid[r][c].walls[w] || grid[nr][nc].walls[ow]) continue;
      seen.add(`${nr},${nc}`); q.push([nr, nc]);
    }
  }
  return seen;
}
function setStage(stageNo, label) {
  vm.runInContext(`currentStageNo = ${stageNo};`, ctx);
  return label;
}

console.log('== 食べ物の雨・お菓子の家 ==');

// ---------- A. 純粋関数 ----------
console.log('-- 抽選・到達セル・魔女選び --');
check('抽選: ステージ2・1階は食べ物の雨', api.surpriseEventKindForFloor(2, 0) === 'rain');
check('抽選: ステージ3・1階はお菓子の家', api.surpriseEventKindForFloor(3, 0) === 'candyHouse');
check('抽選: ステージ2・2階はどちらも無し', api.surpriseEventKindForFloor(2, 1) === null);
{
  let rain = 0, candy = 0, none = 0, deterministic = true;
  for (const s of api.SURPRISE_STAGES) {
    for (const f of [0, 1]) {
      const k1 = api.surpriseEventKindForFloor(s, f);
      const k2 = api.surpriseEventKindForFloor(s, f);
      if (k1 !== k2) deterministic = false;
      if (k1 === 'rain') rain++; else if (k1 === 'candyHouse') candy++; else none++;
    }
  }
  check('抽選: 全対象ステージ×2階で決定的(同じ入力で同じ結果)', deterministic);
  check('抽選: 雨・家・無しの3種がすべて出る', rain > 0 && candy > 0 && none > 0, `rain=${rain} candy=${candy} none=${none}`);
  console.log(`         (内訳: 雨${rain} / 家${candy} / 無し${none}、全${rain + candy + none}フロア)`);
}
{
  const grid = makeSealedGrid();
  const cells = api.findSurpriseOpenCells(grid, 9, 9, 0, 0, 8, 8);
  const reach = reachableSet(grid, 0, 0);
  check('到達セル: 岩の中(到達不能)は候補に入らない', cells.every(c => reach.has(`${c.r},${c.c}`)));
  check('到達セル: スタート・最奥の近くは候補に入らない',
    cells.every(c => Math.max(Math.abs(c.r), Math.abs(c.c)) >= 2 && Math.max(Math.abs(c.r - 8), Math.abs(c.c - 8)) >= 2));
  check('到達セル: 候補が存在する', cells.length > 0, `cells=${cells.length}`);
}
{
  const cells = [{ r: 5, c: 5 }, { r: 5, c: 6 }, { r: 0, c: 0 }];
  const near = api.foodRainDropCell(cells, 5, 5, () => 0);
  check('雨の落とし先: 近くの到達セルが選ばれる', near && Math.max(Math.abs(near.r - 5), Math.abs(near.c - 5)) <= 2);
  const far = api.foodRainDropCell(cells, 8, 0, () => 0);
  check('雨の落とし先: 近くに無ければ一番近い到達セル', far && far.r === 5 && far.c === 5, JSON.stringify(far));
  check('雨の落とし先: 候補が無ければ null', api.foodRainDropCell([], 0, 0, () => 0) === null);
}
check('キャッチ判定: 近くて低い位置なら取れる', api.foodRainCanCollect(0, 1.0, 0, 0.5, 0) === true);
check('キャッチ判定: 高い位置では取れない', api.foodRainCanCollect(0, 3.0, 0, 0, 0) === false);
check('キャッチ判定: 遠ければ取れない', api.foodRainCanCollect(0, 1.0, 0, 3, 0) === false);
check('魔女選び: ステージ3のプールで一番HPが高い敵', api.pickCandyWitchTypeIdx(3, ENEMY_TYPES) === 3);
check('魔女選び: ステージ2のプールで一番HPが高い敵', api.pickCandyWitchTypeIdx(2, ENEMY_TYPES) === 1);
check('魔女選び: ステージ6のプールで一番HPが高い敵', api.pickCandyWitchTypeIdx(6, ENEMY_TYPES) === 5);
check('魔女選び: タイプが無ければ -1', api.pickCandyWitchTypeIdx(3, []) === -1);

// ---------- B. 数値(栄養ペース) ----------
console.log('-- 食べ物の雨の数値 --');
check('数値: 30秒・最大20個', api.FOOD_RAIN_DURATION === 30 && api.FOOD_RAIN_MAX === 20);
check('数値: 間隔×最大数が30秒に収まる', api.FOOD_RAIN_INTERVAL * api.FOOD_RAIN_MAX <= api.FOOD_RAIN_DURATION + api.FOOD_RAIN_INTERVAL);
check('数値: 栄養は5種', api.SURPRISE_NUTRIENTS.length === 5);
{
  // 胃袋の上限は stomach.ts の NUTRIENT_BUFFER_MAX。全部キャッチしても残るのは上限まで。
  const m = stomachSrc.match(/NUTRIENT_BUFFER_MAX = (\d+)/);
  const bufferMax = m ? parseInt(m[1], 10) : null;
  check('数値: 胃袋の上限が読める', bufferMax === 3, `bufferMax=${bufferMax}`);
  const buffer = [];
  for (let i = 0; i < api.FOOD_RAIN_MAX; i++) {
    buffer.push(api.SURPRISE_NUTRIENTS[i % 5]);
    while (buffer.length > bufferMax) buffer.shift();
  }
  check('数値: 20個全部キャッチしても胃袋に残るのは3個まで', buffer.length === bufferMax);
  // 1回の入場で雨が出る確率は決定的抽選で3分の1。期待される保持量は最大でも3×1/3=1.0
  console.log(`         (雨の保持上限 ${bufferMax}個/回、発生は約1/3フロア → 入場あたりの期待保持は最大でも ${(bufferMax / 3).toFixed(1)}個分)`);
}

// ---------- C. 食べ物の雨(通し) ----------
console.log('-- 食べ物の雨(通し) --');
{
  resetRecords();
  setStage(2);
  const grid = makeGrid();
  spawn(grid, 0, 0, 'ステージ2 (1かい)');
  const d0 = debug();
  check('雨: ステージ2・1階で雨が用意される', !!d0.foodRain);
  check('雨: お菓子の家は出ない(1回の入場で1つまで)', d0.candyHouses.length === 0);
  const reach = reachableSet(grid, 0, 0);
  check('雨: 落とし先セルは全部到達できる', d0.foodRain.cells.every(c => reach.has(`${c.r},${c.c}`)));
  setPlayer(cellX(3), cellZ(3));
  // 35秒分回す(0.1秒刻み)。途中で落下中の拾い物の下へ移動してキャッチを狙う。
  let maxSpawned = 0;
  for (let t = 0; t < 350; t++) {
    update(0.1);
    const d = debug();
    if (d.foodRain) {
      maxSpawned = Math.max(maxSpawned, d.foodRain.spawned);
      if (d.foodRain.drops.length > 0) {
        const drop = d.foodRain.drops[0];
        setPlayer(drop.x, drop.z);
      }
    }
  }
  const d1 = debug();
  check('雨: 降ったのは最大20個まで', maxSpawned > 0 && maxSpawned <= 20, `spawned=${maxSpawned}`);
  check('雨: キャッチで栄養が入る', nutrients.length > 0 && nutrients.every(n => api.SURPRISE_NUTRIENTS.includes(n)), JSON.stringify(nutrients));
  check('雨: キャッチ数が記録される', d1.foodRain && d1.foodRain.collected === nutrients.length);
  check('雨: 30秒を過ぎて降り終わる', d1.foodRain && d1.foodRain.active === false);
  check('雨: 開始と終了のトーストが出る', toasts.some(t => t.includes('降ってきた')) && toasts.some(t => t.includes('やんだ')));
  clearAll();
  check('雨: 片付けで状態が消える', debug().foodRain === null);
}

// ---------- D. お菓子の家(通し) ----------
console.log('-- お菓子の家(通し) --');
{
  resetRecords();
  setStage(3);
  const grid = makeGrid();
  spawn(grid, 0, 0, 'ステージ3 (1かい)');
  const d0 = debug();
  check('家: ステージ3・1階で家が置かれる', d0.candyHouses.length === 1);
  check('家: 食べ物の雨は出ない(1回の入場で1つまで)', d0.foodRain === null);
  const house = d0.candyHouses[0];
  const reach = reachableSet(grid, 0, 0);
  check('家: 置き場所は到達できるセル', reach.has(`${house.r},${house.c}`), JSON.stringify(house));
  const occupied = new Set([
    ...d0.swarmZones.map(s => `${s.x},${s.z}`),
    ...d0.fakeExits.map(f => `${f.x},${f.z}`),
  ]);
  check('家: 大群・偽の出口と場所が競合しない', !occupied.has(`${house.x},${house.z}`));
  // 近づくと確認が出る
  setPlayer(house.x, house.z);
  update(0.1);
  check('家: 近づくと確認ダイアログが出る', confirmDialogCalls.length === 1);
  // 「やめておく」では食べない。離れて戻るとまた聞ける
  confirmDialogCalls[0].onNo();
  update(0.1);
  check('家: やめておくと再度聞かれない', confirmDialogCalls.length === 1);
  setPlayer(house.x + 10, house.z + 10);
  update(0.1);
  setPlayer(house.x, house.z);
  update(0.1);
  check('家: 離れて戻るとまた聞ける', confirmDialogCalls.length === 2);
  // 3回食べる
  for (let bite = 1; bite <= 3; bite++) {
    const dlg = confirmDialogCalls[confirmDialogCalls.length - 1];
    dlg.onYes();
    if (bite < 3) {
      setPlayer(house.x + 10, house.z + 10);
      update(0.1);
      setPlayer(house.x, house.z);
      update(0.1);
    }
  }
  check('家: 3回食べると栄養が3回入る', nutrients.length === 3, JSON.stringify(nutrients));
  check('家: 3回目で魔女戦が始まる', battleCalls.length === 1);
  const witch = battleCalls[0];
  check('魔女戦: 逃走不可のイベント戦(isEventBattle)', !!witch && witch.isEventBattle === true);
  check('魔女戦: そのステージ帯の敵から選ばれる', !!witch && witch.type === ENEMY_TYPES[3], witch && witch.type && witch.type.name);
  check('魔女戦: ボス扱いではない(捕獲は通常敵と同じ)', !!witch && witch.isBoss === false);
  const d1 = debug();
  check('家: 魔女戦後は家が終わっている', d1.candyHouses[0].done === true && d1.candyHouses[0].bites === 3);
  check('家: 魔女のトーストが出る', toasts.some(t => t.includes('魔女が あらわれた')));
  clearAll();
  check('家: 片付けで消える', debug().candyHouses.length === 0);
}

// ---------- E. 手組みレイアウト(ステージ6・2階相当)の到達ガード ----------
console.log('-- 手組みレイアウトの到達ガード --');
{
  resetRecords();
  setStage(6);
  const grid = makeSealedGrid();
  spawn(grid, 0, 0, 'ステージ6 (2かい)');
  const d = debug();
  const reach = reachableSet(grid, 0, 0);
  if (d.foodRain) {
    check('手組み: 雨の落とし先は岩の中に入らない', d.foodRain.cells.every(c => reach.has(`${c.r},${c.c}`)));
  }
  for (const h of d.candyHouses) {
    check('手組み: 家は岩の中に置かれない', reach.has(`${h.r},${h.c}`), JSON.stringify(h));
  }
  check('手組み: 雨か家か無しのどれか1つまで', !(d.foodRain && d.candyHouses.length > 0));
  clearAll();
}
{
  // 全対象ステージ×2階で「雨と家が同時に出ない」ことと、家の到達可能性
  let ok = true;
  let detail = '';
  for (const s of api.SURPRISE_STAGES) {
    for (const f of [0, 1]) {
      resetRecords();
      setStage(s);
      const grid = makeGrid();
      spawn(grid, 0, 0, `ステージ${s} (${f === 0 ? '1かい' : '2かい'})`);
      const d = debug();
      if (d.foodRain && d.candyHouses.length > 0) { ok = false; detail = `stage${s} floor${f} 両方出た`; }
      const reach = reachableSet(grid, 0, 0);
      for (const h of d.candyHouses) {
        if (!reach.has(`${h.r},${h.c}`)) { ok = false; detail = `stage${s} floor${f} 家が到達不能`; }
      }
      if (d.foodRain && !d.foodRain.cells.every(c => reach.has(`${c.r},${c.c}`))) { ok = false; detail = `stage${s} floor${f} 雨のセルが到達不能`; }
      clearAll();
    }
  }
  check('全ステージ: 雨と家は同時に出ず、配置は到達できる場所だけ', ok, detail);
}

// ---------- F. ソース確認(配線) ----------
console.log('-- 配線(ソース確認) --');
check('配線: 戦闘開始時に家の promptOpen も戻す', battleUiSrc.includes('candyHouses.forEach'));
check('配線: 台帳が家のセルを確保する', mazeSrc.includes("for (const h of candyHouses) ledger.claim(h.r, h.c, 'surprise')"));
check('配線: 魔女戦は isEventBattle で始まる', mazeSrc.includes('isEventBattle: true') && mazeSrc.includes('startCandyWitchBattle'));
check('配線: 既存5要素の抽選塩は不変', mazeSrc.includes('surprisePick(walledEdges, stageNo, floorIdx, 3)')
  && mazeSrc.includes('surprisePick(corridorCells, stageNo, floorIdx, 11)')
  && mazeSrc.includes('surprisePick(deadEnds, stageNo, floorIdx, 41)')
  && mazeSrc.includes('floorIdx, 59)'));

console.log(failed === 0 ? '全チェック合格' : `${failed}件の失敗`);
process.exit(failed === 0 ? 0 : 1);
