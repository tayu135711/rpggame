/**
 * test/test_moving_chocolate_walls.js — 動くチョコ壁 (2026/12/03 zip dh 追加)
 * 1) 迷宮の通路の狭所に、床からせり上がるチョコレートの壁を置く(1フロア1つ)。
 * 2) 壁は決まったサイクルで上下する(開く→警告(震える＋ゴゴゴ音)→せり上がる→閉じる→下がる)。
 * 3) 壁が上がるときにプレイヤーが重なっていたら、ダメージ無しで通路方向へ押し出す。
 * 4) 見た目は迷宮の壁と同じ作り(テーマの形＋wallMat)に、チョコの天板と床の溝を足す。
 * 5) 配置は決定的で、シード付き乱数を消費しない(既存の宝箱・敵の配置をずらさない)。
 * 実行方法: node test/test_moving_chocolate_walls.js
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
const audioSrc = fs.readFileSync(path.join(root, 'js', 'audio.ts'), 'utf8');
const packageJson = fs.readFileSync(path.join(root, 'package.json'), 'utf8');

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

// ---------- THREE・window のスタブ ----------
class StubGroup {
  constructor() {
    this.children = [];
    this.position = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
  }
  add(c) { this.children.push(c); return this; }
}
class StubMesh {
  constructor(geo, mat) {
    this.geometry = geo; this.material = mat;
    this.position = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
    this.rotation = { y: 0 };
    this.castShadow = false; this.receiveShadow = false;
  }
}
class StubBoxGeometry {
  constructor(w, h, d) { this.type = 'BoxGeometry'; this.w = w; this.h = h; this.d = d; }
}
class StubMeshStandardMaterial { constructor(o) { this.opts = o; } }
const THREE = {
  Group: StubGroup, Mesh: StubMesh, BoxGeometry: StubBoxGeometry,
  MeshStandardMaterial: StubMeshStandardMaterial,
};

const sceneAdds = [];
const sceneRemoves = [];
const toasts = [];
const sfxCalls = [];
const disposeCalls = [];
const windowStub = {
  scene: {
    add(m) { sceneAdds.push(m); },
    remove(m) { sceneRemoves.push(m); },
  },
  CELL: 5, WALL_THICKNESS: 0.5, WALL_HEIGHT: 3.2,
  MAZE_COLS: 9, MAZE_ROWS: 9,
  player: { position: { x: 0, y: 0, z: 0 } },
  showToast(msg) { toasts.push(msg); },
  createMazeWallGeometry: undefined,
};
const ctx = vm.createContext({
  window: windowStub,
  THREE,
  console,
  SFX: {
    chocoRumble() { sfxCalls.push('chocoRumble'); },
    chocoThud() { sfxCalls.push('chocoThud'); },
  },
  wallMat: {},
  mazeWallColliders: [],
  stageDecorations: [],
  currentStageNo: 2,
  currentMapMode: 'stage',
  isCurrentVillage: false,
  // findFarthestCell は既存関数のためスタブにする(最奥セルは差し替え可能。既定は右下(8,8))
  farCell: { r: 8, c: 8, d: 99 },
  disposeStageGeometry: (m) => { disposeCalls.push(m); },
});
// スタブは vm の中で定義する(Node側のアロー関数だと vm の farCell が見えないため)
vm.runInContext('findFarthestCell = function() { return farCell; };', ctx);

// 動くチョコ壁のブロック全体(定数〜window公開まで)を切り出す
const chunkStart = mazeSrc.indexOf('const MOVING_CHOCO_WALL_STAGES');
const exposeMarker = '(window as any).movingChocoWallPhaseAt = movingChocoWallPhaseAt;';
const chunkEnd = mazeSrc.indexOf('}', mazeSrc.indexOf(exposeMarker)) + 1;
const chunk = mazeSrc.slice(chunkStart, chunkEnd);
const createWallMeshFn = extractFunction(mazeSrc, 'function createMazeWallSegmentMesh');
const cellToWorldXFn = extractFunction(renderSrc, 'function cellToWorldX');
const cellToWorldZFn = extractFunction(renderSrc, 'function cellToWorldZ');

const api = runJsIn(ctx,
  [createWallMeshFn, cellToWorldXFn, cellToWorldZFn, chunk].join('\n'),
  'maze-generate.ts',
  `{ spawnMovingChocolateWall, spawnMovingChocolateWallsForStage, clearMovingChocolateWalls,
     updateMovingChocolateWalls, movingChocoWallPhaseAt, movingChocoWallColliderActive,
     findMovingChocoWallCandidates, movingChocoWallEdgePosition, shovePlayerOutOfMovingWall,
     getWalls: () => movingChocolateWalls,
     MOVING_CHOCO_WALL_STAGES, MOVING_CHOCO_WALL_COUNT_PER_FLOOR,
     MOVING_CHOCO_WALL_DOWN_MS, MOVING_CHOCO_WALL_WARN_MS, MOVING_CHOCO_WALL_MOVE_MS,
     MOVING_CHOCO_WALL_UP_MS, MOVING_CHOCO_WALL_CYCLE_MS,
     MOVING_CHOCO_WALL_COLLIDER_FRACTION, MOVING_CHOCO_WALL_WARN_PEEK }`);

// ---------- 合成グリッドのヘルパー ----------
// 全セルが壁で閉じたグリッドを作り、指定した辺だけ開ける。
// opens: [[r, c, 'E'|'S']] の配列
function gridWithOpen(cols, rows, opens) {
  const grid = [];
  for (let r = 0; r < rows; r++) {
    const row = [];
    for (let c = 0; c < cols; c++) row.push({ visited: true, walls: { N: true, S: true, E: true, W: true } });
    grid.push(row);
  }
  for (const [r, c, dir] of opens) {
    if (dir === 'E' && c + 1 < cols) { grid[r][c].walls.E = false; grid[r][c + 1].walls.W = false; }
    if (dir === 'S' && r + 1 < rows) { grid[r][c].walls.S = false; grid[r + 1][c].walls.N = false; }
  }
  return grid;
}
// 4行目の東西の直線廊下(セル(4,1)〜(4,7)が東西に開いている)。
// 両端のセルも直線にするため、(4,0)-(4,1)と(4,6)-(4,7)の辺も開けておく
// (ただし(4,0)と(4,7)自体は直線にならないので候補にはならない)。
function corridorGrid() {
  return gridWithOpen(9, 9, [
    [4, 0, 'E'], [4, 1, 'E'], [4, 2, 'E'], [4, 3, 'E'], [4, 4, 'E'], [4, 5, 'E'], [4, 6, 'E'], [4, 7, 'E'],
  ]);
}

// ---------- 定数・対象ステージ ----------
console.log('--- 定数・対象ステージ ---');
check('対象ステージに2・3・5・6・7・8・11・13・14・15・16が入っている',
  [2, 3, 5, 6, 7, 8, 11, 13, 14, 15, 16].every((n) => api.MOVING_CHOCO_WALL_STAGES.includes(n)));
check('ステージ1(チュートリアル)は対象外', !api.MOVING_CHOCO_WALL_STAGES.includes(1));
check('4・9・10・12(別形式のマップ)は対象外',
  ![4, 9, 10, 12].some((n) => api.MOVING_CHOCO_WALL_STAGES.includes(n)));
check('イベントステージは対象外(今回はメインステージだけ)',
  ![101, 102, 104].some((n) => api.MOVING_CHOCO_WALL_STAGES.includes(n)));
check('1フロアに置く壁は1つだけ', api.MOVING_CHOCO_WALL_COUNT_PER_FLOOR === 1);
check('開いている時間は2600ms', api.MOVING_CHOCO_WALL_DOWN_MS === 2600);
check('警告は900ms', api.MOVING_CHOCO_WALL_WARN_MS === 900);
check('上がる/下がる時間は600msずつ', api.MOVING_CHOCO_WALL_MOVE_MS === 600);
check('閉じている時間は2400ms', api.MOVING_CHOCO_WALL_UP_MS === 2400);
check('1サイクルは7100ms(2600+900+600+2400+600)',
  api.MOVING_CHOCO_WALL_CYCLE_MS === 7100);
check('通れる猶予は3500ms以上(開き2600＋警告900。1マス5を速度4.8で通る約1.1秒の3倍以上)',
  api.MOVING_CHOCO_WALL_DOWN_MS + api.MOVING_CHOCO_WALL_WARN_MS >= 3000);
check('当たり判定が出るのは上がり具合35%以上(せり上がり途中の低いうちはすり抜けられる)',
  api.MOVING_CHOCO_WALL_COLLIDER_FRACTION === 0.35);

// ---------- フェーズ ----------
console.log('--- フェーズ ---');
check('t=0はdown(開いている・上がり0・震えない)',
  (() => { const s = api.movingChocoWallPhaseAt(0); return s.phase === 'down' && s.fraction === 0 && !s.shaking; })());
check('t=2599はまだdown', api.movingChocoWallPhaseAt(2599).phase === 'down');
check('t=2600はwarn(警告・少し顔を出す・震える)',
  (() => { const s = api.movingChocoWallPhaseAt(2600); return s.phase === 'warn' && s.fraction === 0 && s.shaking; })()); // ループ9: 警告開始で跳ばず徐々に顔を出す
check('t=3499はまだwarn', api.movingChocoWallPhaseAt(3499).phase === 'warn');
check('t=3500はrising(警告の顔出しから連続)',
  (() => { const s = api.movingChocoWallPhaseAt(3500); return s.phase === 'rising' && Math.abs(s.fraction - api.MOVING_CHOCO_WALL_WARN_PEEK) < 0.001; })());
check('t=3800はrisingの途中(上がり0.5)',
  (() => { const s = api.movingChocoWallPhaseAt(3800); return s.phase === 'rising' && Math.abs(s.fraction - (api.MOVING_CHOCO_WALL_WARN_PEEK + (1 - api.MOVING_CHOCO_WALL_WARN_PEEK) * 0.5)) < 0.001; })());
check('t=4100はup(閉じている・上がり1)',
  (() => { const s = api.movingChocoWallPhaseAt(4100); return s.phase === 'up' && s.fraction === 1 && !s.shaking; })());
check('t=6000はupの末尾で震える(下がる合図)',
  (() => { const s = api.movingChocoWallPhaseAt(6000); return s.phase === 'up' && s.shaking; })());
check('t=6500はlowering(下がり始め・上がり1)',
  (() => { const s = api.movingChocoWallPhaseAt(6500); return s.phase === 'lowering' && s.fraction === 1; })());
check('t=6800はloweringの途中(上がり0.5)',
  (() => { const s = api.movingChocoWallPhaseAt(6800); return s.phase === 'lowering' && Math.abs(s.fraction - 0.5) < 0.001; })());
check('t=7100は次のサイクルのdownに戻る', api.movingChocoWallPhaseAt(7100).phase === 'down');
check('t=14200(2サイクル後)もdown', api.movingChocoWallPhaseAt(14200).phase === 'down');
check('tがマイナスでも壊れない(7100で割った余りで扱う)',
  api.movingChocoWallPhaseAt(-100).phase === 'lowering');

// ---------- 当たり判定の出し入れ ----------
console.log('--- 当たり判定 ---');
check('上がり0は当たり判定なし', !api.movingChocoWallColliderActive(0));
check('上がり0.34は当たり判定なし', !api.movingChocoWallColliderActive(0.34));
check('上がり0.35は当たり判定あり', api.movingChocoWallColliderActive(0.35));
check('上がり1は当たり判定あり', api.movingChocoWallColliderActive(1));

// ---------- 候補の検出 ----------
console.log('--- 候補の検出 ---');
{
  const cands = api.findMovingChocoWallCandidates(corridorGrid(), 9, 9, 0, 0);
  check('直線の廊下では候補が見つかる(6か所)',
    cands.length === 6, `見つかった数: ${cands.length}`);
  check('直線の廊下の候補は全部E方向(東西の通路)',
    cands.every((c) => c.dir === 'E'));
}
{
  // 3x3の部屋(内部を全部開ける)。部屋のセルは開いている壁が3〜4枚なので候補にならない
  const opens = [];
  for (let r = 3; r <= 5; r++) for (let c = 3; c <= 5; c++) {
    if (c < 5) opens.push([r, c, 'E']);
    if (r < 5) opens.push([r, c, 'S']);
  }
  const cands = api.findMovingChocoWallCandidates(gridWithOpen(9, 9, opens), 9, 9, 0, 0);
  check('部屋の中は候補にならない(回り込めて脅かしにならないため)', cands.length === 0, `見つかった数: ${cands.length}`);
}
{
  // 曲がり角(セル(4,4)は東だけ、セル(4,5)は西と南だけ開いている)
  const cands = api.findMovingChocoWallCandidates(gridWithOpen(9, 9, [[4, 4, 'E'], [4, 5, 'S']]), 9, 9, 0, 0);
  check('曲がり角は候補にならない', cands.length === 0, `見つかった数: ${cands.length}`);
}
{
  // スタート(0,0)の近くは避ける。0行目の廊下では(0,2)-(0,3)の辺だけ残る
  const cands = api.findMovingChocoWallCandidates(
    gridWithOpen(9, 9, [[0, 0, 'E'], [0, 1, 'E'], [0, 2, 'E'], [0, 3, 'E']]), 9, 9, 0, 0);
  check('スタートの近くは候補から外れる(0行目の廊下で1か所だけ残る)',
    cands.length === 1 && cands[0].r === 0 && cands[0].c === 2,
    `見つかった数: ${cands.length} ${JSON.stringify(cands)}`);
}
{
  // 最奥(ボス付近)の近くは避ける。最奥セルを(4,4)にすると、4行目の廊下の
  // (4,3)-(4,4)・(4,4)-(4,5)・(4,5)-(4,6)の辺が外れて(4,1)・(4,2)・(4,6)だけ残る
  ctx.farCell = { r: 4, c: 4, d: 99 };
  const cands = api.findMovingChocoWallCandidates(corridorGrid(), 9, 9, 0, 0);
  check('最奥の近くは候補から外れる(最奥(4,4)の近くの3辺が無い)',
    cands.length === 3 && cands.every((c) => c.c === 1 || c.c === 2 || c.c === 6),
    `候補の列: ${cands.map((c) => c.c).join(',')}`);
  ctx.farCell = { r: 8, c: 8, d: 99 };
}
{
  // 南北の直線廊下(4列目のセル(1,4)〜(7,4))も候補になる
  const cands = api.findMovingChocoWallCandidates(
    gridWithOpen(9, 9, [[1, 4, 'S'], [2, 4, 'S'], [3, 4, 'S'], [4, 4, 'S'], [5, 4, 'S'], [6, 4, 'S']]), 9, 9, 0, 0);
  check('南北の直線廊下ではS方向の候補が見つかる',
    cands.length > 0 && cands.every((c) => c.dir === 'S'), `見つかった数: ${cands.length}`);
}

// ---------- 辺の位置 ----------
console.log('--- 辺の位置 ---');
{
  const posE = api.movingChocoWallEdgePosition(4, 3, 'E');
  check('E辺の壁はセルの東の端(セル(4,3)のx=-5＋2.5=-2.5、z=0)で、通路は東西(x方向)',
    posE.x === -2.5 && posE.z === 0 && posE.axis === 'x', JSON.stringify(posE));
  const posS = api.movingChocoWallEdgePosition(4, 3, 'S');
  check('S辺の壁はセルの南の端(x=-5、z=0＋2.5=2.5)で、通路は南北(z方向)',
    posS.x === -5 && posS.z === 2.5 && posS.axis === 'z', JSON.stringify(posS));
}

// ---------- 壁のスポーン ----------
console.log('--- 壁のスポーン ---');
function resetVmState() {
  api.clearMovingChocolateWalls();
  ctx.mazeWallColliders.length = 0;
  ctx.stageDecorations.length = 0;
  sceneAdds.length = 0;
  sceneRemoves.length = 0;
  toasts.length = 0;
  sfxCalls.length = 0;
  windowStub.player.position.x = 0;
  windowStub.player.position.z = 0;
}
{
  resetVmState();
  ctx.currentStageNo = 2;
  const wall = api.spawnMovingChocolateWall(-2.5, 0, 'x', 1042);
  check('壁が1つ置ける', !!wall && api.getWalls().length === 1);
  check('壁のグループの初期位置は床下(y=-3.2)',
    wall.group.position.y === -3.2, `y=${wall.group.position.y}`);
  check('壁の本体・天板・溝がある(グループに本体＋天板＋装飾、溝は別メッシュ)',
    wall.group.children.length > 2 && !!wall.groove);
  check('壁の装飾に板チョコのパネル(0x5a3016)がある',
    wall.group.children.some((ch) => ch.material && ch.material.opts && ch.material.opts.color === 0x5a3016));
  check('壁の天板はチョコ色(0x7b4a21)', wall.group.children[1].material.opts.color === 0x7b4a21);
  check('床の溝はダークチョコ色(0x3a1c0c)', wall.groove.material.opts.color === 0x3a1c0c);
  check('溝は床のすぐ上(y=0.04)', wall.groove.position.y === 0.04);
  check('コライダーは最初は出ていない(下がっている間は通れる)',
    !wall.colliderActive && ctx.mazeWallColliders.length === 0);
  check('東西の通路の壁のコライダーは、厚みがx方向・長さがz方向',
    wall.collider.minX === -2.75 && wall.collider.maxX === -2.25
    && wall.collider.minZ === -2.5 && wall.collider.maxZ === 2.5,
    JSON.stringify(wall.collider));
  check('壁のメッシュと溝はシーンに追加される', sceneAdds.length >= 2);
}
{
  resetVmState();
  const wall = api.spawnMovingChocolateWall(-5, 2.5, 'z', 0);
  check('南北の通路の壁のコライダーは、長さがx方向・厚みがz方向',
    wall.collider.minX === -7.5 && wall.collider.maxX === -2.5
    && wall.collider.minZ === 2.25 && wall.collider.maxZ === 2.75,
    JSON.stringify(wall.collider));
}

// ---------- フロアへの配置 ----------
console.log('--- フロアへの配置 ---');
{
  resetVmState();
  ctx.currentStageNo = 2;
  api.spawnMovingChocolateWallsForStage(corridorGrid(), 0, 0);
  check('ステージ2の廊下に壁が1つ置かれる', api.getWalls().length === 1);
  const wall = api.getWalls()[0];
  check('壁の位置は決定的(ステージ2・1階は候補の3番目: セル(4,3)のE辺)',
    wall.x === -2.5 && wall.z === 0 && wall.axis === 'x',
    `x=${wall.x} z=${wall.z} axis=${wall.axis}`);
  check('壁は開いた状態から始まる(tが2400未満)', wall.t >= 0 && wall.t < 2400);
}
{
  resetVmState();
  ctx.currentStageNo = 1;
  api.spawnMovingChocolateWallsForStage(corridorGrid(), 0, 0);
  check('ステージ1(チュートリアル)には壁を置かない', api.getWalls().length === 0);
}
{
  resetVmState();
  ctx.currentStageNo = 2;
  // 候補が無いグリッド(全部壁で閉じている)
  api.spawnMovingChocolateWallsForStage(gridWithOpen(9, 9, []), 0, 0);
  check('候補が無いフロアには壁を置かない(壊れない)', api.getWalls().length === 0);
}
{
  resetVmState();
  ctx.currentStageNo = 2;
  api.spawnMovingChocolateWallsForStage(corridorGrid(), 0, 0);
  const first = api.getWalls()[0];
  api.spawnMovingChocolateWallsForStage(corridorGrid(), 0, 0);
  check('同じフロアに置き直しても壁は1つのまま(古い壁が片付く)',
    api.getWalls().length === 1 && api.getWalls()[0] !== first);
}
{
  // シード付き乱数を消費しないこと(既存の宝箱・敵の配置をずらさないため)
  const src = extractFunction(mazeSrc, 'function spawnMovingChocolateWallsForStage');
  check('配置でMath.randomを使わない(シード付き乱数の流れを変えない)',
    src !== null && !src.includes('Math.random'));
}

// ---------- 更新ループ ----------
console.log('--- 更新ループ ---');
{
  resetVmState();
  ctx.currentStageNo = 2;
  ctx.currentMapMode = 'stage';
  windowStub.player.position.x = 30;
  windowStub.player.position.z = 30;
  api.spawnMovingChocolateWallsForStage(corridorGrid(), 0, 0);
  const wall = api.getWalls()[0];
  const t0 = wall.t;
  api.updateMovingChocolateWalls(0.016);
  check('updateで壁の時刻がdt分だけ進む(16ms)',
    Math.abs(wall.t - (t0 + 16)) < 0.001, `t=${wall.t} (開始 ${t0})`);
  api.updateMovingChocolateWalls(1);
  check('dtが大きくても0.1秒までに丸められる(1秒→100ms)',
    Math.abs(wall.t - (t0 + 116)) < 0.001, `t=${wall.t}`);
}
{
  resetVmState();
  ctx.currentStageNo = 2;
  ctx.currentMapMode = 'stage';
  windowStub.player.position.x = 30;
  windowStub.player.position.z = 30;
  api.spawnMovingChocolateWallsForStage(corridorGrid(), 0, 0);
  const wall = api.getWalls()[0];
  // 開始時刻はフロア回数で変わるので、時刻を直接置いてから進める
  wall.t = 3600; // risingの途中(上がり約0.17)
  for (let i = 0; i < 3; i++) api.updateMovingChocolateWalls(0.1); // t=3900(上がり約0.67)
  check('壁がせり上がると当たり判定が出る(上がり0.35以上でmazeWallCollidersに入る)',
    wall.colliderActive && ctx.mazeWallColliders.includes(wall.collider),
    `fraction=${wall.fraction} phase=${wall.phase}`);
  // 下がりきるまで進める: t=7000から100msで t=7100→次のサイクルのdown
  wall.t = 7000;
  api.updateMovingChocolateWalls(0.1);
  check('壁が下がると当たり判定が消える(次のサイクルのdownに戻る)',
    !wall.colliderActive && !ctx.mazeWallColliders.includes(wall.collider),
    `fraction=${wall.fraction} phase=${wall.phase}`);
}
{
  // 警告フェーズに入った瞬間にゴゴゴ音が鳴る(プレイヤーが近いときだけ)
  resetVmState();
  ctx.currentStageNo = 2;
  ctx.currentMapMode = 'stage';
  api.spawnMovingChocolateWallsForStage(corridorGrid(), 0, 0);
  const wall = api.getWalls()[0];
  // プレイヤーを壁のそばに置く(壁の位置はフロア回数で変わるので決め打ちしない)
  windowStub.player.position.x = wall.x;
  windowStub.player.position.z = wall.z;
  // 開始時刻はフロア回数で変わるので、時刻を直接置いてから進める(t=2500→2600でwarn開始)
  wall.t = 2500;
  api.updateMovingChocolateWalls(0.1);
  check('警告フェーズに入るとゴゴゴ音(chocoRumble)が鳴る',
    sfxCalls.includes('chocoRumble'), `鳴った音: ${sfxCalls.join(',')}`);
  check('警告フェーズに入ると説明トーストが出る',
    toasts.some((m) => m.includes('チョコの壁が うごいている')), `トースト: ${toasts.join(' / ')}`);
  const toastCount = toasts.length;
  for (let i = 0; i < 10; i++) api.updateMovingChocolateWalls(0.1);
  check('説明トーストは1フロア1回だけ(2回目は出ない)', toasts.length === toastCount);
}
{
  // プレイヤーが遠いときは警告音が鳴らない
  resetVmState();
  ctx.currentStageNo = 2;
  ctx.currentMapMode = 'stage';
  windowStub.player.position.x = 30;
  windowStub.player.position.z = 30;
  api.spawnMovingChocolateWallsForStage(corridorGrid(), 0, 0);
  const wall = api.getWalls()[0];
  wall.t = 2500;
  api.updateMovingChocolateWalls(0.1);
  check('プレイヤーが遠いときは警告音が鳴らない', !sfxCalls.includes('chocoRumble'));
}
{
  // せり上がりきった瞬間にドンッという音が鳴る
  resetVmState();
  ctx.currentStageNo = 2;
  ctx.currentMapMode = 'stage';
  api.spawnMovingChocolateWallsForStage(corridorGrid(), 0, 0);
  const wall = api.getWalls()[0];
  windowStub.player.position.x = wall.x;
  windowStub.player.position.z = wall.z;
  // 開始時刻はフロア回数で変わるので、時刻を直接置いてから進める(t=4000→4100でup開始)
  wall.t = 4000;
  api.updateMovingChocolateWalls(0.1);
  check('壁がせり上がりきるとドンッという音(chocoThud)が鳴る',
    sfxCalls.includes('chocoThud'), `鳴った音: ${sfxCalls.join(',')}`);
}

// ---------- 押し出し ----------
// 2026/12/09: 押し出し先は面から0.45(移動判定の半径0.4の少し外)。
// 以前の0.55では壁へ押し続けると「進む→押し戻される」を繰り返して振動した。
console.log('--- 押し出し ---');
{
  resetVmState();
  ctx.currentStageNo = 2;
  api.spawnMovingChocolateWallsForStage(corridorGrid(), 0, 0);
  const wall = api.getWalls()[0];
  // 当たり判定を出して、プレイヤーを壁の真上に立たせる
  wall.colliderActive = true;
  ctx.mazeWallColliders.push(wall.collider);
  windowStub.player.position.x = wall.x; // 壁の中心と同じx(西側に押し出される)
  windowStub.player.position.z = wall.z;
  api.shovePlayerOutOfMovingWall(wall);
  check('壁の上にいるプレイヤーは通路方向へ押し出される(西側: コライダーの西端-0.45)',
    Math.abs(windowStub.player.position.x - (wall.collider.minX - 0.45)) < 0.001,
    `x=${windowStub.player.position.x} (期待 ${wall.collider.minX - 0.45})`);
  check('押し出しでトーストが出る(1回だけ)',
    toasts.some((m) => m.includes('おし出された')));
  const toastCount = toasts.length;
  api.shovePlayerOutOfMovingWall(wall);
  check('押し出しのトーストは1回だけ(重なっていなければ出ない)', toasts.length === toastCount);
}
{
  resetVmState();
  ctx.currentStageNo = 2;
  api.spawnMovingChocolateWallsForStage(corridorGrid(), 0, 0);
  const wall = api.getWalls()[0];
  wall.colliderActive = true;
  ctx.mazeWallColliders.push(wall.collider);
  windowStub.player.position.x = wall.x + 0.5; // 壁の東側(コライダーの東端から0.25の位置。重なっている)
  windowStub.player.position.z = wall.z;
  api.shovePlayerOutOfMovingWall(wall);
  check('壁の東側にいるプレイヤーは東側へ押し出される(コライダーの東端+0.45)',
    Math.abs(windowStub.player.position.x - (wall.collider.maxX + 0.45)) < 0.001,
    `x=${windowStub.player.position.x} (期待 ${wall.collider.maxX + 0.45})`);
}
{
  resetVmState();
  ctx.currentStageNo = 2;
  api.spawnMovingChocolateWallsForStage(corridorGrid(), 0, 0);
  const wall = api.getWalls()[0];
  wall.colliderActive = true;
  ctx.mazeWallColliders.push(wall.collider);
  // 南北の通路の壁(z方向)の押し出し
  const wallZ = api.spawnMovingChocolateWall(-5, 2.5, 'z', 0);
  wallZ.colliderActive = true;
  ctx.mazeWallColliders.push(wallZ.collider);
  windowStub.player.position.x = -5;
  windowStub.player.position.z = 2.5;
  api.shovePlayerOutOfMovingWall(wallZ);
  check('南北の通路の壁ではz方向へ押し出される(z=1.8)',
    Math.abs(windowStub.player.position.z - 1.8) < 0.001,
    `z=${windowStub.player.position.z}`);
}
{
  resetVmState();
  ctx.currentStageNo = 2;
  api.spawnMovingChocolateWallsForStage(corridorGrid(), 0, 0);
  const wall = api.getWalls()[0];
  wall.colliderActive = true;
  ctx.mazeWallColliders.push(wall.collider);
  windowStub.player.position.x = 10; // 壁から遠い
  windowStub.player.position.z = 10;
  api.shovePlayerOutOfMovingWall(wall);
  check('壁から離れているプレイヤーは押し出されない',
    windowStub.player.position.x === 10 && windowStub.player.position.z === 10);
}
{
  // 押し出しにダメージ処理が無いこと(仕様: 押し出すだけで、HPは減らない)
  const src = extractFunction(mazeSrc, 'function shovePlayerOutOfMovingWall');
  check('押し出しのコードにダメージ・HPの処理が無い(理不尽な死にしない)',
    src !== null && !/damage|hp\b|takeDamage/i.test(src));
}

// ---------- 片付け ----------
console.log('--- 片付け ---');
{
  resetVmState();
  ctx.currentStageNo = 2;
  api.spawnMovingChocolateWallsForStage(corridorGrid(), 0, 0);
  const wall = api.getWalls()[0];
  wall.colliderActive = true;
  ctx.mazeWallColliders.push(wall.collider);
  api.clearMovingChocolateWalls();
  check('片付けで壁の配列が空になる', api.getWalls().length === 0);
  check('片付けで当たり判定も外れる', !ctx.mazeWallColliders.includes(wall.collider));
  check('片付けでメッシュがシーンから外れる', sceneRemoves.length >= 2);
  check('片付けでジオメトリが破棄される', disposeCalls.length >= 2);
  api.clearMovingChocolateWalls();
  check('片付けを2回呼んでも壊れない', api.getWalls().length === 0);
}

// ---------- 配線 ----------
console.log('--- 配線 ---');
check('main.ts のフィールド探索分岐から updateMovingChocolateWalls(dt) を呼んでいる',
  mainSrc.includes('updateMovingChocolateWalls(dt)'));
check('maze-render.ts の resetExploration() から spawnMovingChocolateWallsForStage() を呼んでいる',
  renderSrc.includes('spawnMovingChocolateWallsForStage(grid, startR, startC, hotspots)'));
check('maze-generate.ts の clearStageObjects() から clearMovingChocolateWalls() を呼んでいる',
  mazeSrc.includes('clearMovingChocolateWalls()'));
check('audio.ts に SFX.chocoRumble(ゴゴゴ音)がある', /chocoRumble\(\)\s*\{/.test(audioSrc));
check('audio.ts に SFX.chocoThud(ドンッ)がある', /chocoThud\(\)\s*\{/.test(audioSrc));
check('package.json の npm test に test_moving_chocolate_walls.js が入っている',
  packageJson.includes('test_moving_chocolate_walls.js'));
check('maze-generate.ts に動くチョコ壁が window へ公開されている',
  mazeSrc.includes('(window as any).spawnMovingChocolateWallsForStage')
  && mazeSrc.includes('(window as any).updateMovingChocolateWalls'));

// ---------- 結果 ----------
if (failed > 0) {
  console.error(`\n${failed} 件のチェックが失敗しました。`);
  process.exit(1);
} else {
  console.log('\n全チェック合格。');
}
