/**
 * test/test_surprise_elements.js — 驚き要素5つ (2026/12/03 zip dj 追加)
 * 1) 壁から飛び出す敵(擬態): 壁に化けた板チョコ。近づくまで壁と同じ見た目。
 *    ヒントは、たまにパッと開く目と、壁のひび割れ。近づくと壁が剥がれて板チョコが飛び出し戦闘に。
 *    倒すと壁だった場所の当たり判定が外れて抜け道が開く(グリッドの壁を外してあるため)。
 * 2) 落とし穴: ひび割れた床(1階だけ)。踏むと落ちてふりだし(スタート地点)に戻される。
 *    1階の下には階が無いので2かいへ上がることはない。落ちた先(スタート地点の近く)には宝箱が1つある。
 * 3) 動く床(チョコの川): 流れるチョコの床。立っていると勝手に運ばれ、上流成分を
 *    打ち消すためダッシュでも逆らえない。流れは入口→ゴール向きで、
 *    下流端から入口へ戻るループがある場所にだけ置く(詰み防止)。
 * 4) 敵の大群: 行き止まりに入ると、弱い敵が4〜5体いっきに湧いて囲んでくる(ステージ11以降は5体)。
 *    敵は通常の速さで、戦闘からも逃げられる(理不尽な詰みにしない)。
 * 5) 偽の出口: 本物のゲートそっくり。入るとスタート地点に戻される(一度きり)。
 *    ヒントは、扉・看板の色のわずかな違いと、梁・手すりの傾き。
 * 配置はすべて決定的(ステージ番号とフロア回数からの計算)で、シード付き乱数を消費しない。
 * 実行方法: node test/test_surprise_elements.js
 * maze-generate.ts / maze-render.ts の関数を抜き出して vm で動かす(既存のテストと同じ形)。
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const mazeSrc = fs.readFileSync(path.join(root, 'js', 'maze-generate.ts'), 'utf8').replace(/\r\n/g, '\n');
const renderSrc = fs.readFileSync(path.join(root, 'js', 'maze-render.ts'), 'utf8').replace(/\r\n/g, '\n');
const mainSrc = fs.readFileSync(path.join(root, 'js', 'main.ts'), 'utf8').replace(/\r\n/g, '\n');
const modalSrc = fs.readFileSync(path.join(root, 'js', 'modal-manager.ts'), 'utf8');
const audioSrc = fs.readFileSync(path.join(root, 'js', 'audio.ts'), 'utf8');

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
    // 2026/12/16 追随(モーションloop12): 壁ミミックの剥がれ演出が終わると
    // updateSurpriseElements が group.rotation.set(0,0,0) で姿勢を戻すように
    // なった。実物の THREE.Euler には set があるので、モックにも同じ形で付ける。
    // scale.set/setScalar はループ13側の追随(出現/消滅の拡大縮小等)で必要。
    this.rotation = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
    this.scale = { x: 1, y: 1, z: 1, set(x, y, z) { this.x = x; this.y = y; this.z = z; }, setScalar(s) { this.x = s; this.y = s; this.z = s; } };
    this.castShadow = false; this.receiveShadow = false;
    this.visible = true;
  }
}
class StubGroup {
  constructor() {
    this.children = [];
    this.position = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
    // rotation.set は StubMesh 側のコメントと同じ理由(loop12 の剥がれ演出リセット)。
    // scale.set/setScalar はループ13側の追随(出現/消滅の拡大縮小等)で必要。
    this.rotation = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
    this.scale = { x: 1, y: 1, z: 1, set(x, y, z) { this.x = x; this.y = y; this.z = z; }, setScalar(s) { this.x = s; this.y = s; this.z = s; } };
    this.visible = true;
  }
  add(c) { this.children.push(c); return this; }
  traverse(cb) {
    const walk = (o) => { cb(o); if (o.children) o.children.forEach(walk); };
    walk(this);
  }
}
const THREE = {
  Group: StubGroup,
  Mesh: StubMesh,
  BoxGeometry: function (w, h, d) { return { type: 'BoxGeometry', parameters: { width: w, height: h, depth: d } }; },
  SphereGeometry: function (r) { return { type: 'SphereGeometry', parameters: { radius: r } }; },
  ConeGeometry: function (r, h) { return { type: 'ConeGeometry', parameters: { radius: r, height: h } }; },
  PlaneGeometry: function (w, h) { return { type: 'PlaneGeometry', parameters: { width: w, height: h } }; },
  MeshStandardMaterial: StubMaterial,
  MeshBasicMaterial: StubMaterial,
};

// ---------- 記録用の配列 ----------
const sceneAdds = [];
const sceneRemoves = [];
const toasts = [];
const sfxCalls = [];
const disposeCalls = [];
const chocoBarCalls = [];
const chestCalls = [];
const enemyCalls = [];
const encounterCalls = [];
const confirmDialogCalls = [];
const transitionLoadingCalls = [];
const floor2Calls = [];
const enemies = [];
const chests = [];

const playerPos = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
function setPlayer(x, z) { playerPos.x = x; playerPos.y = 0; playerPos.z = z; }
function resetRecords() {
  sceneAdds.length = 0; sceneRemoves.length = 0; toasts.length = 0; sfxCalls.length = 0;
  disposeCalls.length = 0; chocoBarCalls.length = 0; chestCalls.length = 0; enemyCalls.length = 0;
  encounterCalls.length = 0; confirmDialogCalls.length = 0; transitionLoadingCalls.length = 0;
  floor2Calls.length = 0; enemies.length = 0; chests.length = 0;
}

const windowStub = {
  scene: {
    add(m) { sceneAdds.push(m); },
    remove(m) { sceneRemoves.push(m); },
  },
  CELL: 5, WALL_THICKNESS: 0.5, WALL_HEIGHT: 3.2,
  MAZE_COLS: 9, MAZE_ROWS: 9,
  player: { position: playerPos },
  showToast(msg) { toasts.push(msg); },
  showTransitionLoading(mode) { transitionLoadingCalls.push(mode); },
  hideTransitionLoading() { transitionLoadingCalls.push('hide'); },
  afterTwoFrames(cb) { cb(); },
  openConfirmDialog(opts) { confirmDialogCalls.push(opts); },
  triggerEncounter(e) { encounterCalls.push(e); },
  setupStage2Floor2() { floor2Calls.push(2); },
  setupStage3Floor2() { floor2Calls.push(3); },
  setupStage5Floor2() { floor2Calls.push(5); },
  setupStage6Floor2() { floor2Calls.push(6); },
  setupStage7Floor2() { floor2Calls.push(7); },
  setupStage8Floor2() { floor2Calls.push(8); },
};
const ctx = vm.createContext({
  window: windowStub,
  THREE,
  console,
  performance,
  SFX: {
    surprisePop() { sfxCalls.push('surprisePop'); },
    pitfallFall() { sfxCalls.push('pitfallFall'); },
    encounterJingle() { sfxCalls.push('encounterJingle'); },
  },
  mazeWallColliders: [],
  stageDecorations: [],
  enemies,
  chests,
  currentStageNo: 2,
  currentMapMode: 'stage',
  isCurrentVillage: false,
  battleState: false,
  dialogueOpen: false,
  confirmDialogOpen: false,
  farCell: { r: 8, c: 8, d: 16 },
  disposeStageGeometry: (m) => { disposeCalls.push(m); },
  // 依存する既存関数はスタブにする
  createMazeWallSegmentMesh: () => new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({})),
  // 2026/12/03 変更(dq): 壁から飛び出す敵はミミックではなく板チョコになった
  spawnChocoBar: (x, z) => {
    chocoBarCalls.push({ x, z });
    enemies.push({ alive: true, mesh: { position: { x, z } }, type: { name: '板チョコ' } });
  },
  spawnChest: (x, z, isGolden, id) => { chestCalls.push({ x, z, isGolden, id }); },
  spawnEnemy: (x, z) => {
    enemyCalls.push({ x, z });
    enemies.push({ alive: true, mesh: { position: { x, z } } });
  },
  collidesWithWalls: () => false,
  isFieldPositionAllowed: () => true,
});
vm.runInContext('findFarthestCell = function() { return farCell; };', ctx);

// 実在の関数と驚き要素5つのブロックを1つの IIFE にまとめて読み込む
// (チョコ壁のテストと同じ形。抽出関数同士が呼び合えるようにするため)
const cellToWorldXFn = extractFunction(renderSrc, 'function cellToWorldX');
const cellToWorldZFn = extractFunction(renderSrc, 'function cellToWorldZ');
const edgePosFn = extractFunction(mazeSrc, 'function movingChocoWallEdgePosition');
const stairsGateFn = extractFunction(mazeSrc, 'function buildStairsGate');
const bossGateFn = extractFunction(mazeSrc, 'function buildBossGate');
for (const [code, name] of [[cellToWorldXFn, 'cellToWorldX'], [cellToWorldZFn, 'cellToWorldZ'],
  [edgePosFn, 'movingChocoWallEdgePosition'], [stairsGateFn, 'buildStairsGate'], [bossGateFn, 'buildBossGate']]) {
  if (!code) { console.error('  [FAIL] 抜き出し失敗: ' + name); failed++; }
}

// 驚き要素5つのブロック全体(定数〜window公開まで)を切り出す
// (次のセクションのコメントの途中で切ると閉じていない /* が残るため、
//  公開ブロックの閉じ括弧で終える。チョコ壁のテストと同じ考え方)
const chunkStart = mazeSrc.indexOf('const SURPRISE_STAGES');
const debugMarker = '(window as any).getSurpriseElementsDebug = () => ({';
const debugStart = mazeSrc.indexOf(debugMarker);
const chunkEnd = mazeSrc.indexOf('\n}', debugStart) + 2;
const chunk = mazeSrc.slice(chunkStart, chunkEnd);

const api = runJsIn(ctx,
  [cellToWorldXFn, cellToWorldZFn, edgePosFn, stairsGateFn, bossGateFn, chunk].join('\n'),
  'maze-generate.ts',
  `{ spawnSurpriseElementsForStage, updateSurpriseElements, clearSurpriseElements,
     getSurpriseElementsDebug: window.getSurpriseElementsDebug, surpriseFloorIdxFromLabel, surprisePick,
     findSurpriseWalledEdges, findSurpriseDeadEnds, findSurpriseCorridorCells,
     findSurpriseRiverCorridors, surpriseHasFloor2, surpriseSwarmCount,
     chocoRiverDriftAt, getChocoRiverDriftAt: window.getChocoRiverDriftAt,
     chocoRiverRemoveUpstreamComponent: window.chocoRiverRemoveUpstreamComponent,
     validateChocoRiverPlacement: window.validateChocoRiverPlacement,
     wallMimicEyesOpen, cellToWorldX, cellToWorldZ }`);

const spawn = api.spawnSurpriseElementsForStage;
const update = api.updateSurpriseElements;
const clearAll = api.clearSurpriseElements;
const debug = api.getSurpriseElementsDebug;
const floorIdxFromLabel = api.surpriseFloorIdxFromLabel;
const pick = api.surprisePick;
const findWalledEdges = api.findSurpriseWalledEdges;
const findDeadEnds = api.findSurpriseDeadEnds;
const findCorridors = api.findSurpriseCorridorCells;
const findRivers = api.findSurpriseRiverCorridors;
const hasFloor2 = api.surpriseHasFloor2;
const swarmCount = api.surpriseSwarmCount;
const driftAt = api.chocoRiverDriftAt;
const removeUpstream = api.chocoRiverRemoveUpstreamComponent;
const validateRiver = api.validateChocoRiverPlacement;
const eyesOpen = api.wallMimicEyesOpen;
const cellX = (c) => api.cellToWorldX(c);
const cellZ = (r) => api.cellToWorldZ(r);

// ---------- 9x9 のテスト用グリッド ----------
// 入口(0,0)→長方形のループ(行1・列5・行5・列1)→ゴール(8,8)への枝道。
// ループ上の直線区間は川の候補になり、枝道(列5の南・行8)は戻りループが
// 無いため川の候補として却下される(2026/12/09 の詰み防止の検証用)。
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
  openPath([[0, 0], [0, 1], [1, 1]]); // 入口→ループ
  openPath([[1, 1], [1, 2], [1, 3], [1, 4], [1, 5], [2, 5], [3, 5], [4, 5], [5, 5], [5, 4], [5, 3], [5, 2], [5, 1], [4, 1], [3, 1], [2, 1], [1, 1]]); // ループ
  openPath([[5, 5], [6, 5], [7, 5], [8, 5], [8, 6], [8, 7], [8, 8]]); // ゴールへの枝道
  openPath([[3, 5], [3, 6], [3, 7]]); // 届く行き止まり(大群・偽の出口の置き場所)
  openPath([[5, 3], [6, 3], [7, 3]]); // 届く行き止まり2つ目
  // ループ内側の弦(行2・行3)。(2,3)-(3,3) の壁辺だけ残し、両側とも
  // 届く抜け道候補にする(壁ミミックの到達ガード 2026/12/10 の検証用)。
  openPath([[2, 1], [2, 2], [2, 3], [2, 4], [2, 5]]);
  openPath([[3, 1], [3, 2], [3, 3], [3, 4], [3, 5]]);
  openPath([[2, 2], [3, 2]]);
  openPath([[2, 4], [3, 4]]);
  return grid;
}
function wallsSnapshot(grid) {
  return grid.map((row) => row.map((cell) => [cell.walls.N, cell.walls.S, cell.walls.E, cell.walls.W]));
}
function countWallDiffs(before, after) {
  let n = 0;
  for (let r = 0; r < before.length; r++)
    for (let c = 0; c < before[r].length; c++)
      for (let k = 0; k < 4; k++) if (before[r][c][k] !== after[r][c][k]) n++;
  return n;
}
// sceneAdds にある全メッシュの色・形状を集める(偽の出口のヒントの検査用)
function collectSceneMaterials() {
  const out = [];
  const walk = (o) => {
    if (o.material && o.material.color && typeof o.material.color.getHex === 'function') {
      out.push({ hex: o.material.color.getHex(), params: (o.geometry && o.geometry.parameters) || {}, rot: o.rotation || {} });
    }
    if (o.children) o.children.forEach(walk);
  };
  sceneAdds.forEach(walk);
  return out;
}

console.log('== 驚き要素5つ ==');

// ---------- A. 純粋関数 ----------
console.log('-- 階数・選択・数 --');
check('階数: 「ステージ2 (1かい)」は1階(0)', floorIdxFromLabel('ステージ2 (1かい)') === 0);
check('階数: 「ステージ2 (2かい)」は2階(1)', floorIdxFromLabel('ステージ2 (2かい)') === 1);
check('階数: 「ステージ11 (？？？)」は1階(0)', floorIdxFromLabel('ステージ11 (？？？)') === 0);
check('階数: ラベル無しは1階(0)', floorIdxFromLabel('') === 0);
check('選択: 同じ入力なら同じ結果(決定的)', pick([1, 2, 3, 4, 5], 2, 0, 3) === pick([1, 2, 3, 4, 5], 2, 0, 3));
check('選択: リストの中の要素を返す', [1, 2, 3, 4, 5].includes(pick([1, 2, 3, 4, 5], 2, 0, 3)));
check('選択: 空リストは null', pick([], 2, 0, 3) === null);
check('大群の数: ステージ2は4体', swarmCount(2) === 4);
check('大群の数: ステージ11は5体', swarmCount(11) === 5);
check('大群の数: ステージ16は5体', swarmCount(16) === 5);
check('2かい有無: ステージ2は2かいがある', hasFloor2(2) === true);
check('2かい有無: ステージ11は2かいが無い', hasFloor2(11) === false);
check('2かい有無: ステージ13は2かいが無い', hasFloor2(13) === false);

console.log('-- 壁ミミックの目(4000ms周期で550msだけ開く) --');
check('目: 周期の始めは開いている', eyesOpen(0, 0) === true);
check('目: 550ms後は閉じている', eyesOpen(1000, 0) === false);
check('目: 3999msは閉じている', eyesOpen(3999, 0) === false);
check('目: 4000msでまた開く', eyesOpen(4000, 0) === true);
check('目: 位相で開くタイミングがずれる', eyesOpen(200, 3800) === true && eyesOpen(1000, 3800) === false);

console.log('-- チョコの川の流れ(純粋関数) --');
const testRiver = { minX: 0, maxX: 10, minZ: 0, maxZ: 4, dirX: 1, dirZ: 0 };
check('川: 川の上では流れる方向を返す', JSON.stringify(driftAt(testRiver, 5, 2)) === JSON.stringify({ dx: 1, dz: 0 }));
check('川: 川の外(横)は null', driftAt(testRiver, 11, 2) === null);
check('川: 川の外(縦)は null', driftAt(testRiver, 5, 5) === null);
check('川: ダッシュ(約7.0)で上流へ進もうとしても上流成分が消える', JSON.stringify(removeUpstream(-6.96, 0, { dx: 1, dz: 0 })) === JSON.stringify({ x: 0, z: 0 }));
check('川: 斜め上流は横成分だけ残る', JSON.stringify(removeUpstream(-6.96, 3, { dx: 1, dz: 0 })) === JSON.stringify({ x: 0, z: 3 }));
check('川: 下流方向の移動はそのまま', JSON.stringify(removeUpstream(6.96, 0, { dx: 1, dz: 0 })) === JSON.stringify({ x: 6.96, z: 0 }));
check('川: 横方向の移動はそのまま', JSON.stringify(removeUpstream(0, 5, { dx: 1, dz: 0 })) === JSON.stringify({ x: 0, z: 5 }));
check('川: 南へ流れる川でも上流成分だけ消える', JSON.stringify(removeUpstream(2, -6.96, { dx: 0, dz: 1 })) === JSON.stringify({ x: 2, z: 0 }));
check('川: 上流成分を消した後にドリフトを足すと下流へ運ばれる', (() => {
  const v = removeUpstream(-6.96, 0, { dx: 1, dz: 0 });
  return v.x + 2.2 > 0 && v.z === 0;
})());
check('川: main.ts の移動処理が上流成分を打ち消す', mainSrc.includes('getChocoRiverDriftAt') && mainSrc.includes('chocoRiverRemoveUpstreamComponent'));

console.log('-- 候補の探し方 --');
{
  const grid = makeGrid();
  const edges = findWalledEdges(grid, 9, 9, 0, 0, 8, 8);
  check('壁の辺: 候補がある', edges.length > 0);
  check('壁の辺: 両側に壁がある辺だけ', edges.every((e) => {
    const a = grid[e.r][e.c];
    const b = e.dir === 'E' ? grid[e.r][e.c + 1] : grid[e.r + 1][e.c];
    return e.dir === 'E' ? (a.walls.E && b.walls.W) : (a.walls.S && b.walls.N);
  }));
  check('壁の辺: スタート・最奥の近くは避ける', edges.every((e) => {
    const near = (r, c) => Math.max(Math.abs(r - 0), Math.abs(c - 0)) < 2 || Math.max(Math.abs(r - 8), Math.abs(c - 8)) < 2;
    return !near(e.r, e.c) && !near(e.dir === 'E' ? e.r : e.r + 1, e.dir === 'E' ? e.c + 1 : e.c);
  }));
  const dead = findDeadEnds(grid, 9, 9, 0, 0, 8, 8);
  check('行き止まり: 候補がある', dead.length > 0);
  check('行き止まり: 3方向以上が壁のセルだけ', dead.every((d) => {
    const w = grid[d.r][d.c].walls;
    return ['N', 'S', 'E', 'W'].filter((k) => w[k]).length >= 3;
  }));
  check('行き止まり: 廊下のセルは含まない', !dead.some((d) => (d.r === 1 && d.c >= 2 && d.c <= 4) || (d.r === 5 && d.c >= 2 && d.c <= 4) || (d.c === 1 && d.r >= 2 && d.r <= 4) || (d.c === 5 && d.r >= 2 && d.r <= 4)));
  check('行き止まり: スタート・最奥は含まない', !dead.some((d) => (d.r === 0 && d.c === 0) || (d.r === 8 && d.c === 8)));
  const corr = findCorridors(grid, 9, 9, 0, 0, 8, 8);
  check('廊下: 東西の廊下が見つかる', corr.some((cd) => cd.r === 1 && cd.c === 3 && cd.orient === 'ew'));
  check('廊下: 南北の廊下が見つかる', corr.some((cd) => cd.r === 6 && cd.c === 3 && cd.orient === 'ns'));
  check('廊下: ループの角(1,1)は含まない', !corr.some((cd) => cd.r === 1 && cd.c === 1));
  check('廊下: ループの直線9＋弦2＋枝道3の計14マス', corr.length === 14, `corr=${corr.length}`);
  const rivers = findRivers(grid, 9, 9, 0, 0, 8, 8);
  check('川の候補: 東西に流れる候補がある', rivers.some((rc) => rc.axis === 'x' && rc.r === 1));
  check('川の候補: 南北に流れる候補がある', rivers.some((rc) => rc.axis === 'z' && rc.c === 5));
  check('川の候補: 2マス分のペアになっている', rivers.every((rc) => (rc.axis === 'x' && rc.r2 === rc.r && Math.abs(rc.c2 - rc.c) === 1) || (rc.axis === 'z' && rc.c2 === rc.c && Math.abs(rc.r2 - rc.r) === 1)));
}

console.log('-- 到達できないセルを候補にしない(手組みレイアウトの岩の中対策) --');
{
  // 全壁の9x9に、届く行き止まり(2,1)と、岩の中のセル(5,5:壁4方向)と
  // 岩の中の廊下ペア(6,6)-(6,7)だけを開いた格子。ステージ6の2階のような
  // 手組みレイアウトで、開いていないセルが候補に混ざらないことを固定する。
  const g = [];
  for (let r = 0; r < 9; r++) {
    const row = [];
    for (let c = 0; c < 9; c++) row.push({ visited: true, walls: { N: true, S: true, E: true, W: true } });
    g.push(row);
  }
  const open = (r1, c1, r2, c2) => {
    if (r2 === r1 + 1) { g[r1][c1].walls.S = false; g[r2][c2].walls.N = false; }
    else if (c2 === c1 + 1) { g[r1][c1].walls.E = false; g[r2][c2].walls.W = false; }
  };
  open(0, 0, 1, 0); open(1, 0, 2, 0); open(2, 0, 2, 1); // (2,1)が届く行き止まり
  open(6, 6, 6, 7); // 岩の中の廊下ペア(スタートから届かない)
  const dead = findDeadEnds(g, 9, 9, 0, 0, 8, 8);
  check('到達ガード: 届く行き止まりは候補になる', dead.some((d) => d.r === 2 && d.c === 1));
  check('到達ガード: 岩の中のセル(5,5)は行き止まり候補にならない', !dead.some((d) => d.r === 5 && d.c === 5));
  const corr = findCorridors(g, 9, 9, 0, 0, 8, 8);
  check('到達ガード: 岩の中の廊下ペアは廊下候補にならない', !corr.some((cd) => cd.r === 6 && (cd.c === 6 || cd.c === 7)));
  // 夜の宝箱の選び方(日付salt)を400日分回しても、届かないセルは選ばれない
  let allReachable = true;
  let badDay = '';
  for (let i = 0; i < 400; i++) {
    const d = new Date(Date.UTC(2026, 11, 1 + i));
    const dayKey = d.toISOString().slice(0, 10);
    let daySalt = 0;
    for (let k = 0; k < dayKey.length; k++) daySalt = (daySalt * 31 + dayKey.charCodeAt(k)) >>> 0;
    const p = pick(dead, 6, 1, 71 + (daySalt % 97));
    if (!p || !(p.r === 2 && p.c === 1)) { allReachable = false; badDay = `${dayKey} -> ${JSON.stringify(p)}`; break; }
  }
  check('到達ガード: 夜の宝箱は400日分回しても届くセルだけを選ぶ', allReachable, badDay);
  // 壁ミミックの辺も同じガード: 両側とも届く辺だけが候補になる。
  // (2,1)-(3,1)-(3,2)-(2,2) の小さい輪を作ると、(2,1)-(2,2) の壁辺が
  // 両側到達可能な抜け道候補になる。岩の中の辺は候補にならない。
  const g2 = [];
  for (let r = 0; r < 9; r++) {
    const row = [];
    for (let c = 0; c < 9; c++) row.push({ visited: true, walls: { N: true, S: true, E: true, W: true } });
    g2.push(row);
  }
  const open2 = (r1, c1, r2, c2) => {
    if (r2 === r1 + 1) { g2[r1][c1].walls.S = false; g2[r2][c2].walls.N = false; }
    else if (c2 === c1 + 1) { g2[r1][c1].walls.E = false; g2[r2][c2].walls.W = false; }
  };
  open2(0, 0, 1, 0); open2(1, 0, 2, 0); open2(2, 0, 2, 1);
  open2(2, 1, 3, 1); open2(3, 1, 3, 2); open2(2, 2, 3, 2);
  const edges2 = findWalledEdges(g2, 9, 9, 0, 0, 8, 8);
  check('到達ガード: 両側届く壁辺はミミック候補になる', edges2.some((e) => e.r === 2 && e.c === 1 && e.dir === 'E'));
  const reach2 = new Set(['0,0', '1,0', '2,0', '2,1', '3,1', '3,2', '2,2']);
  check('到達ガード: 岩の中・片側だけ届く辺はミミック候補にならない',
    edges2.every((e) => reach2.has(e.r + ',' + e.c) && reach2.has((e.dir === 'E' ? e.r : e.r + 1) + ',' + (e.dir === 'E' ? e.c + 1 : e.c))),
    JSON.stringify(edges2));
}

console.log('-- チョコの川の配置検証(詰み防止) --');
{
  const grid = makeGrid();
  const top = validateRiver(grid, 9, 9, 0, 0, 8, 8, [{ r: 1, c: 2 }, { r: 1, c: 3 }, { r: 1, c: 4 }], 'x');
  check('配置検証: ループ上の区間は置ける', top.ok === true, JSON.stringify(top));
  check('配置検証: 流れは入口→ゴール向き(東)', top.dirSign === 1 && top.upstream.c === 2 && top.downstream.c === 4);
  check('配置検証: 下流端から入口へ戻れる', top.downstreamToStart === true && top.startToGoal === true);
  const reversed = validateRiver(grid, 9, 9, 5, 5, 1, 1, [{ r: 5, c: 2 }, { r: 5, c: 3 }, { r: 5, c: 4 }], 'x');
  check('配置検証: BFS距離が減る向きの区間は流れが逆向きになる', reversed.ok === true && reversed.dirSign === -1 && reversed.downstream.c === 2, JSON.stringify(reversed));
  const spur = validateRiver(grid, 9, 9, 0, 0, 8, 8, [{ r: 6, c: 5 }, { r: 7, c: 5 }], 'z');
  check('配置検証: 戻りループが無い枝道には置けない', spur.ok === false && spur.downstreamToStart === false, JSON.stringify(spur));
  const nonMono = validateRiver(grid, 9, 9, 1, 3, 8, 8, [{ r: 5, c: 2 }, { r: 5, c: 3 }, { r: 5, c: 4 }], 'x');
  check('配置検証: BFS距離が単調でない区間には置けない', nonMono.ok === false && nonMono.reason === 'flow-not-toward-goal', JSON.stringify(nonMono));
  const blocked = validateRiver(grid, 9, 9, 0, 0, 8, 8, [{ r: 1, c: 2 }, { r: 1, c: 3 }, { r: 1, c: 4 }], 'x', new Set(['5,1,S', '5,2,E', '5,3,E', '5,4,E', '2,1,E', '3,1,E', '2,4,E', '3,4,E']));
  check('配置検証: 戻りループが塞がれると置けない', blocked.ok === false && blocked.downstreamToStart === false, JSON.stringify(blocked));
}

// ---------- B. 配置の統合テスト ----------
console.log('-- 配置(ステージ2・1かい) --');
{
  resetRecords();
  ctx.currentStageNo = 2;
  const grid = makeGrid();
  const before = wallsSnapshot(grid);
  spawn(grid, 0, 0, 'ステージ2 (1かい)');
  const st = debug();
  check('配置: 壁ミミックが1つ', st.wallMimics.length === 1);
  check('配置: 落とし穴が1つ', st.pitfalls.length === 1);
  check('配置: チョコの川が1つ', st.chocoRivers.length === 1);
  check('配置: 川は種の2マスより広がっている(廊下の続きまで最大4マス)',
    st.chocoRivers.length === 1
      && Math.max(st.chocoRivers[0].maxX - st.chocoRivers[0].minX, st.chocoRivers[0].maxZ - st.chocoRivers[0].minZ) >= 3 * 5 - 0.01,
    st.chocoRivers.length ? `spanX=${st.chocoRivers[0].maxX - st.chocoRivers[0].minX} spanZ=${st.chocoRivers[0].maxZ - st.chocoRivers[0].minZ}` : '川なし');
  check('配置: 川の流れは入口→ゴール向きで下流端から入口へ戻れる', (() => {
    if (st.chocoRivers.length !== 1) return false;
    const river = st.chocoRivers[0];
    if (!river.cells || river.cells.length < 2) return false;
    const ordered = river.cells.slice().sort((a, b) => river.axis === 'x' ? a.c - b.c : a.r - b.r);
    const v = validateRiver(grid, 9, 9, 0, 0, 8, 8, ordered, river.axis);
    return v.ok && v.startToGoal && v.downstreamToStart
      && river.cells[0].r === v.upstream.r && river.cells[0].c === v.upstream.c;
  })(), JSON.stringify(st.chocoRivers[0] || null));
  check('配置: 大群のゾーンが1つ', st.swarmZones.length === 1);
  check('配置: 偽の出口が1つ', st.fakeExits.length === 1);
  check('配置: 壁ミミックでグリッドの壁が2か所だけ外れる(抜け道)', countWallDiffs(before, wallsSnapshot(grid)) === 2);
  check('配置: 壁ミミックの当たり判定が1つ増える', ctx.mazeWallColliders.length === 1);
  check('配置: 1かいの偽の出口は階段の形', st.fakeExits[0].kind === 'stairs');
  const mats = collectSceneMaterials();
  check('川の作り込み: 岸(0x54331a)と絞りチョコの渦(0x7a4a24)がある',
    mats.some((m) => m.hex === 0x54331a) && mats.some((m) => m.hex === 0x7a4a24));
  check('偽の出口(階段): 矢印が本物の青(0x6fd0ff)ではなく紫(0xc080ff)', mats.some((m) => m.hex === 0xc080ff) && !mats.some((m) => m.hex === 0x6fd0ff));
  const rails = mats.filter((m) => m.params.width === 0.12 && m.params.height === 0.1);
  check('偽の出口(階段): 手すりが2本ある', rails.length === 2);
  check('偽の出口(階段): 片方の手すりだけ傾きが増えている(0.08)', rails.some((r) => Math.abs(r.rot.x - (Math.PI / 4 + 0.08)) < 0.01) && rails.some((r) => Math.abs(r.rot.x - Math.PI / 4) < 0.01));
}

console.log('-- 配置(ステージ2・2かい) --');
{
  resetRecords();
  ctx.currentStageNo = 2;
  const grid = makeGrid();
  spawn(grid, 0, 0, 'ステージ2 (2かい)');
  const st = debug();
  check('配置: 2かいには落とし穴が無い', st.pitfalls.length === 0);
  check('配置: 2かいにも壁ミミック・川・大群・偽の出口がある', st.wallMimics.length === 1 && st.chocoRivers.length === 1 && st.swarmZones.length === 1 && st.fakeExits.length === 1);
  check('配置: 2かいの偽の出口はボスの門の形', st.fakeExits[0].kind === 'boss');
}

console.log('-- 配置(ステージ11・1階層だけ) --');
{
  resetRecords();
  ctx.currentStageNo = 11;
  const grid = makeGrid();
  spawn(grid, 0, 0, 'ステージ11 (？？？)');
  const st = debug();
  check('配置: ステージ11にも5要素が1つずつある', st.wallMimics.length === 1 && st.pitfalls.length === 1 && st.chocoRivers.length === 1 && st.swarmZones.length === 1 && st.fakeExits.length === 1);
  check('配置: ステージ11の偽の出口はボスの門の形', st.fakeExits[0].kind === 'boss');
  const mats = collectSceneMaterials();
  check('偽の出口(ボス): 扉が本物の金(0xd49b38)ではなく紫がかった金(0xa86bc0)', mats.some((m) => m.hex === 0xa86bc0) && !mats.some((m) => m.hex === 0xd49b38));
  check('偽の出口(ボス): 看板の玉が本物の黄色(0xffe45e)ではなく紫(0xc080ff)', mats.some((m) => m.hex === 0xc080ff) && !mats.some((m) => m.hex === 0xffe45e));
  const beams = mats.filter((m) => m.params.width === 3.2 && m.params.height === 0.65);
  check('偽の出口(ボス): 上の梁が少し傾いている', beams.length === 1 && Math.abs(beams[0].rot.z - 0.05) < 0.001);
}

console.log('-- 配置(対象外のステージ) --');
{
  resetRecords();
  ctx.currentStageNo = 1;
  spawn(makeGrid(), 0, 0, 'ステージ1 (1かい)');
  const st1 = debug();
  check('配置: ステージ1(チュートリアル)には置かない', st1.wallMimics.length === 0 && st1.pitfalls.length === 0 && st1.chocoRivers.length === 0 && st1.swarmZones.length === 0 && st1.fakeExits.length === 0);
  ctx.currentStageNo = 101;
  spawn(makeGrid(), 0, 0, 'イベント (難破船)');
  const st101 = debug();
  check('配置: イベントステージには置かない', st101.wallMimics.length === 0 && st101.pitfalls.length === 0 && st101.chocoRivers.length === 0 && st101.swarmZones.length === 0 && st101.fakeExits.length === 0);
  ctx.currentStageNo = 4;
  spawn(makeGrid(), 0, 0, 'ステージ4 (？？？)');
  const st4 = debug();
  check('配置: ステージ4(別形式のマップ)には置かない', st4.wallMimics.length === 0 && st4.pitfalls.length === 0 && st4.chocoRivers.length === 0 && st4.swarmZones.length === 0 && st4.fakeExits.length === 0);
}

// ---------- C. 毎フレームの動き ----------
console.log('-- 壁ミミック(飛び出し・抜け道) --');
{
  resetRecords();
  ctx.currentStageNo = 2;
  spawn(makeGrid(), 0, 0, 'ステージ2 (1かい)');
  const m = debug().wallMimics[0];
  setPlayer(m.x, m.z);
  update(0.016);
  check('壁ミミック: 近づくと板チョコが飛び出す', chocoBarCalls.length === 1);
  // 2026/12/13 変更: 飛び出しても即戦闘にはならず、逃げ切れない速さで追ってくる
  check('壁ミミック: 飛び出してもすぐ戦闘にならない', encounterCalls.length === 0);
  check('壁ミミック: 板チョコが追跡状態で出る',
    enemies.length === 1 && enemies[0].chaseEvent === true
    && enemies[0].chaseEventSpeed > 4.8 * 1.45 && typeof enemies[0].chaseStartAt === 'number');
  check('壁ミミック: 飛び出すときに板チョコだと分かるトーストが出る', toasts.some((t) => t.includes('板チョコ')));
  check('壁ミミック: 飛び出す音が鳴る', sfxCalls.includes('surprisePop'));
  check('壁ミミック: 飛び出した後は popped になる', debug().wallMimics[0].popped === true);
  // 倒したら抜け道が開く
  const collidersBefore = ctx.mazeWallColliders.length;
  enemies[0].alive = false;
  update(0.016);
  check('壁ミミック: 倒すと当たり判定が外れる(抜け道が開く)', ctx.mazeWallColliders.length === collidersBefore - 1);
  check('壁ミミック: 倒すと抜け道のトーストが出る', toasts.some((t) => t.includes('抜け道')));
  check('壁ミミック: 倒した後は defeated になる', debug().wallMimics[0].defeated === true);
}

console.log('-- 落とし穴(2かいがあるステージ) --');
{
  resetRecords();
  ctx.currentStageNo = 2;
  spawn(makeGrid(), 0, 0, 'ステージ2 (1かい)');
  const p = debug().pitfalls[0];
  setPlayer(p.x, p.z);
  update(0.016);
  check('落とし穴: 踏む前にひび割れのヒントが出る', toasts.some((t) => t.includes('ひび割れ')));
  check('落とし穴: 踏むと落下の音が鳴る', sfxCalls.includes('pitfallFall'));
  for (let i = 0; i < 10 && !toasts.some((t) => t.includes('ふりだし')); i++) update(0.1);
  check('落とし穴: 落下後に「おちた！」のローディングが出る', transitionLoadingCalls.includes('fall'));
  // 2026/12/07 修正: 1階の下には階が無いので、穴に落ちても2かいへ上がらない
  check('落とし穴: 2かいのセットアップは呼ばれない', floor2Calls.length === 0);
  check('落とし穴: 2かいがあるステージでもふりだしに戻される', Math.abs(playerPos.x - cellX(0)) < 0.001 && Math.abs(playerPos.z - cellZ(0)) < 0.001);
  check('落とし穴: 落ちた先に宝箱が置かれる', chestCalls.some((c) => c.id === 'stage2-pitfall-treasure'));
  check('落とし穴: ふりだしのトーストが出る', toasts.some((t) => t.includes('ふりだし')));
  check('落とし穴: 「2かいへ おちた」のトーストは出ない', !toasts.some((t) => t.includes('2かいへ おちた')));
}

console.log('-- 落とし穴(1階層だけのステージ) --');
{
  resetRecords();
  ctx.currentStageNo = 11;
  spawn(makeGrid(), 0, 0, 'ステージ11 (？？？)');
  const p = debug().pitfalls[0];
  setPlayer(p.x, p.z);
  update(0.016);
  for (let i = 0; i < 10 && !toasts.some((t) => t.includes('ふりだし')); i++) update(0.1);
  check('落とし穴: 1階層だけのステージではふりだしに戻される', Math.abs(playerPos.x - cellX(0)) < 0.001 && Math.abs(playerPos.z - cellZ(0)) < 0.001);
  check('落とし穴: ふりだしのトーストが出る', toasts.some((t) => t.includes('ふりだし')));
  check('落とし穴: 1階層だけのステージでは2かいのセットアップは呼ばれない', floor2Calls.length === 0);
  check('落とし穴: 1階層だけのステージでは宝箱は出ない(従来どおり)', !chestCalls.some((c) => c.id === 'stage11-pitfall-treasure'));
}

console.log('-- チョコの川 --');
{
  resetRecords();
  ctx.currentStageNo = 2;
  spawn(makeGrid(), 0, 0, 'ステージ2 (1かい)');
  const river = debug().chocoRivers[0];
  setPlayer(river.x, river.z);
  const beforeX = playerPos.x, beforeZ = playerPos.z;
  for (let i = 0; i < 5; i++) update(0.1);
  const movedX = playerPos.x - beforeX;
  const movedZ = playerPos.z - beforeZ;
  check('川: 立っていると流れる方向へ運ばれる', Math.abs(movedX - river.dirX * 2.2 * 0.5) < 0.05 && Math.abs(movedZ - river.dirZ * 2.2 * 0.5) < 0.05);
  check('川: 流れる速さは2.2〜3.2の範囲', Math.hypot(movedX, movedZ) >= 2.2 * 0.5 - 0.05 && Math.hypot(movedX, movedZ) <= 3.2 * 0.5 + 0.05);
  check('川: 初めて乗ると「逆らえない」ヒントのトーストが出る', toasts.some((t) => t.includes('チョコの川') && t.includes('逆らえない')));
}
{
  // 2026/12/07 追加: 壁際の細い帯でも流れが効くこと(川沿いの抜け道の回帰テスト)。
  // 以前は流れの行き先を半径0.5で判定していたため、壁までの距離0.4〜0.5の帯では
  // 流れが止まり、壁に張り付いて歩くと川を避けて通れた。
  resetRecords();
  ctx.currentStageNo = 2;
  spawn(makeGrid(), 0, 0, 'ステージ2 (1かい)');
  const river = debug().chocoRivers[0];
  const riverAxis = river.dirX !== 0 ? 'x' : 'z';
  // 廊下(幅5)の両側の壁を実判定にする。壁の内側の面は川の中心から±2.25
  const wallRects = riverAxis === 'x' ? [
    { minX: river.minX - 5, maxX: river.maxX + 5, minZ: river.z - 2.75, maxZ: river.z - 2.25 },
    { minX: river.minX - 5, maxX: river.maxX + 5, minZ: river.z + 2.25, maxZ: river.z + 2.75 },
  ] : [
    { minX: river.x - 2.75, maxX: river.x - 2.25, minZ: river.minZ - 5, maxZ: river.maxZ + 5 },
    { minX: river.x + 2.25, maxX: river.x + 2.75, minZ: river.minZ - 5, maxZ: river.maxZ + 5 },
  ];
  ctx.collidesWithWalls = (x, z, r) => wallRects.some((w) => {
    const dx = Math.max(w.minX - x, 0, x - w.maxX);
    const dz = Math.max(w.minZ - z, 0, z - w.maxZ);
    return dx * dx + dz * dz < r * r;
  });
  // 片側の壁に張り付いた位置(壁まで約0.43)。通常移動では壁まで0.4まで寄れる
  const hug = (side) => riverAxis === 'x'
    ? setPlayer(river.x, river.z + side * 1.82)
    : setPlayer(river.x + side * 1.82, river.z);
  hug(-1);
  const beforeX = playerPos.x, beforeZ = playerPos.z;
  for (let i = 0; i < 5; i++) update(0.1);
  check('川: 片側の壁際の帯でも流される(抜け道にならない)',
    Math.abs((playerPos.x - beforeX) - river.dirX * 2.2 * 0.5) < 0.05 &&
    Math.abs((playerPos.z - beforeZ) - river.dirZ * 2.2 * 0.5) < 0.05,
    `moved=(${playerPos.x - beforeX}, ${playerPos.z - beforeZ})`);
  // 反対側も同じ
  hug(1);
  const beforeX2 = playerPos.x, beforeZ2 = playerPos.z;
  for (let i = 0; i < 5; i++) update(0.1);
  check('川: 反対側の壁際の帯でも流される',
    Math.abs((playerPos.x - beforeX2) - river.dirX * 2.2 * 0.5) < 0.05 &&
    Math.abs((playerPos.z - beforeZ2) - river.dirZ * 2.2 * 0.5) < 0.05,
    `moved=(${playerPos.x - beforeX2}, ${playerPos.z - beforeZ2})`);
  // 幾何の固定: 流れの判定範囲(半幅)は、壁に張り付いたときの中心位置(壁面2.25-半径0.4=1.85)を
  // 覆っていなければならない。幅を狭めると壁際の帯が流れの外に出て抜け道が再発する
  const halfW = riverAxis === 'x' ? (river.maxZ - river.minZ) / 2 : (river.maxX - river.minX) / 2;
  check('川: 流れの半幅が壁際の到達限界(1.85)を覆う', halfW >= 1.85, `halfW=${halfW}`);
  ctx.collidesWithWalls = () => false;
}

console.log('-- 敵の大群 --');
{
  resetRecords();
  ctx.currentStageNo = 2;
  spawn(makeGrid(), 0, 0, 'ステージ2 (1かい)');
  const zone = debug().swarmZones[0];
  setPlayer(zone.x, zone.z);
  update(0.016);
  check('大群: ステージ2では4体いっきに湧く', enemyCalls.length === 4);
  check('大群: 湧いたら一番近い敵とすぐ戦闘になる', encounterCalls.length >= 1);
  check('大群: かこまれたトーストが出る', toasts.some((t) => t.includes('かこまれた')));
  check('大群: ゾーンは一度きり(used になる)', debug().swarmZones[0].used === true);
  // 2回目は湧かない
  resetRecords();
  setPlayer(zone.x, zone.z);
  update(0.016);
  check('大群: 一度きりなので2回目は湧かない', enemyCalls.length === 0);
}
{
  resetRecords();
  ctx.currentStageNo = 11;
  spawn(makeGrid(), 0, 0, 'ステージ11 (？？？)');
  const zone = debug().swarmZones[0];
  setPlayer(zone.x, zone.z);
  update(0.016);
  check('大群: ステージ11では5体いっきに湧く', enemyCalls.length === 5);
}

console.log('-- 偽の出口 --');
{
  resetRecords();
  ctx.currentStageNo = 2;
  spawn(makeGrid(), 0, 0, 'ステージ2 (1かい)');
  const f = debug().fakeExits[0];
  setPlayer(f.x, f.z);
  update(0.016);
  check('偽の出口: 近づくと確認ダイアログが出る', confirmDialogCalls.length === 1);
  check('偽の出口: ダイアログは本物と同じ文面(罠)', confirmDialogCalls[0].message.includes('2かいへ すすみますか？'));
  check('偽の出口: 「すすむ」を選ぶとスタート地点に戻される', (() => {
    confirmDialogCalls[0].onYes();
    return Math.abs(playerPos.x - cellX(0)) < 0.001 && Math.abs(playerPos.z - cellZ(0)) < 0.001;
  })());
  check('偽の出口: 偽だと分かるトーストが出る', toasts.some((t) => t.includes('偽の出口')));
  check('偽の出口: 一度きり(used になる)', debug().fakeExits[0].used === true);
  check('偽の出口: 入った後は門が消える', sceneRemoves.length >= 1);
}
{
  resetRecords();
  ctx.currentStageNo = 2;
  spawn(makeGrid(), 0, 0, 'ステージ2 (1かい)');
  const f = debug().fakeExits[0];
  setPlayer(f.x, f.z);
  update(0.016);
  check('偽の出口: 「やめる」を選ぶと戻されない', (() => {
    confirmDialogCalls[0].onNo();
    return Math.abs(playerPos.x - f.x) < 0.001 && Math.abs(playerPos.z - f.z) < 0.001;
  })());
  update(0.016);
  check('偽の出口: 「やめる」を選んだ直後は聞き直されない', confirmDialogCalls.length === 1);
  // 離れて戻るとまた聞かれる
  setPlayer(cellX(0), cellZ(0));
  update(0.016);
  setPlayer(f.x, f.z);
  update(0.016);
  check('偽の出口: 離れて戻るとまた聞かれる', confirmDialogCalls.length === 2);
}

console.log('-- 片付け・ガード --');
{
  resetRecords();
  ctx.currentStageNo = 2;
  spawn(makeGrid(), 0, 0, 'ステージ2 (1かい)');
  const before = debug();
  check('片付け: 置く前は5要素がそろっている', before.wallMimics.length === 1 && before.pitfalls.length === 1 && before.chocoRivers.length === 1 && before.swarmZones.length === 1 && before.fakeExits.length === 1);
  clearAll();
  const after = debug();
  check('片付け: clearSurpriseElements で全部消える', after.wallMimics.length === 0 && after.pitfalls.length === 0 && after.chocoRivers.length === 0 && after.swarmZones.length === 0 && after.fakeExits.length === 0);
  check('片付け: 壁ミミックの当たり判定も消える', ctx.mazeWallColliders.length === 0);
  check('片付け: 置き直すとまた5要素が出る(再訪で復活)', (() => { spawn(makeGrid(), 0, 0, 'ステージ2 (1かい)'); const st = debug(); return st.wallMimics.length === 1 && st.fakeExits.length === 1; })());
}
{
  resetRecords();
  ctx.currentStageNo = 2;
  spawn(makeGrid(), 0, 0, 'ステージ2 (1かい)');
  const p = debug().pitfalls[0];
  ctx.battleState = true;
  setPlayer(p.x, p.z);
  update(0.016);
  check('ガード: 戦闘中は落とし穴が発動しない', !toasts.some((t) => t.includes('ひび割れ')) && debug().pitfalls[0].used === false);
  ctx.battleState = false;
  ctx.dialogueOpen = true;
  update(0.016);
  check('ガード: 会話中は落とし穴が発動しない', debug().pitfalls[0].used === false);
  ctx.dialogueOpen = false;
}

console.log('-- フック・SFX(ソース確認) --');
check('フック: resetExploration から驚き要素を置く', mazeSrc.includes('spawnSurpriseElementsForStage') && renderSrc.includes('spawnSurpriseElementsForStage(grid, startR, startC, stageLabel, hotspots)'));
check('フック: main.ts から毎フレーム更新する', mainSrc.includes('updateSurpriseElements(dt)'));
check('フック: 落下中はエンカウントしないガードがある', mainSrc.includes('surprisePitfallFalling'));
check('フック: clearStageObjects で片付ける', mazeSrc.includes('clearSurpriseElements'));
check('SFX: surprisePop が定義されている', audioSrc.includes('surprisePop()'));
check('SFX: pitfallFall が定義されている', audioSrc.includes('pitfallFall()'));
check('ローディング: 落とし穴の fall モードがある', modalSrc.includes("fall: { title: 'おちた！'") && modalSrc.includes("'battle' | 'stairs' | 'fall'"));

console.log(failed === 0 ? '全チェック合格' : `失敗: ${failed}件`);
process.exit(failed === 0 ? 0 : 1);
