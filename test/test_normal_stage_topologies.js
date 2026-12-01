const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const stage4 = fs.readFileSync(path.join(root, 'js/maze-stage4.ts'), 'utf8');
const stage9 = fs.readFileSync(path.join(root, 'js/maze-stage9.ts'), 'utf8');
const stage12 = fs.readFileSync(path.join(root, 'js/maze-stage12.ts'), 'utf8');
const main = fs.readFileSync(path.join(root, 'js/main.ts'), 'utf8');

const stage4Constants = {
  STAGE4_ISLAND_RADIUS_X: 16.4,
  STAGE4_ISLAND_RADIUS_Z: 6.1,
  STAGE4_ISLAND_CENTER_Z: 14,
  STAGE4_BRIDGE_HALF_LENGTH: 9,
  STAGE4_BRIDGE_MAX_OFFSET: 0.72,
  STAGE4_BRIDGE_ANCHOR_Z: [-5, 0, 5],
  STAGE4_BRIDGE_ANCHOR_HALF_LENGTH: 1.1,
  STAGE4_BRIDGE_ANCHOR_HALF_WIDTH: 1.65,
};
const isIsland = loadActualFunction('js/maze-stage4.ts', 'isStage4IslandPosition', stage4Constants).invoke;
const getBridgeAnchorIndex = loadActualFunction('js/maze-stage4.ts', 'getStage4BridgeAnchorIndex', stage4Constants).invoke;
const isBridge = loadActualFunction('js/maze-stage4.ts', 'isStage4BridgePosition', {
  ...stage4Constants,
  getStage4BridgeAnchorIndex: getBridgeAnchorIndex,
}).invoke;
const isSafe = loadActualFunction('js/maze-stage4.ts', 'isStage4SafePosition', {
  isStage4IslandPosition: isIsland,
  isStage4BridgePosition: isBridge,
}).invoke;
const calculateDrift = loadActualFunction('js/maze-stage4.ts', 'calculateStage4BridgeDrift', {
  ...stage4Constants,
  isStage4BridgePosition: isBridge,
  getStage4BridgeAnchorIndex: getBridgeAnchorIndex,
}).invoke;
const isFieldPositionAllowed = loadActualFunction('js/main.ts', 'isFieldPositionAllowed', {
  currentStageNo: 4,
  currentMapMode: 'stage',
  window: { isStage4SafePosition: isSafe },
}).invoke;

assert(isIsland(0, 17) && isIsland(0, -17), '南北両岸は歩ける');
assert(!isIsland(0, 0), '海の中央に島の足場はない');
assert(isBridge(0, 0) && !isBridge(1, 2.5), '踊り場以外の綱橋は中央の細い通路だけ');
assert(isSafe(0, 17) && isSafe(0, 0) && isSafe(0, -17), '岸から岸まで渡れるルートがつながる');
assert(!isSafe(3, 0), '橋の外へ踏み出すと安全地面ではない');
assert(isSafe(1.5, 5) && !isBridge(1.5, 3), '踊り場では広く立てるが、橋の細い区間は狭い');
assert(isFieldPositionAllowed(0, 0) && !isFieldPositionAllowed(3, 0),
  'ステージ4の敵移動判定は安全地面の範囲に限定する');
assert.strictEqual(JSON.stringify(calculateDrift(0, 0, 0)), '{"dx":0,"dz":0}', '橋の外では風を受けない');
assert.strictEqual(calculateDrift(1, 5, 3300).dx, 0, '踊り場では横風をしのげる');
assert(calculateDrift(0, 2.5, 3300).dx > 0.9, '横風の周期は片側へ押す');
assert(calculateDrift(0, 2.5, 9500).dx < -0.9, '次の周期は反対側へ押す');
assert(stage4.includes('buildStage4OceanRoute()') && /if \(!isStage4IslandPosition\(x, z\)\) continue/.test(stage4),
  '橋と島を描画し、敵や宝箱は岸へ配置する');
assert(main.includes('updateStage4RopeBridge(dt)') && main.includes('getStage4RopeBridgeDrift')
  && main.includes('isFieldPositionAllowed(enx, enz)')
&& fs.readFileSync(path.join(root, 'js/party.ts'), 'utf8').includes('isStage4Safe(nextX, nextZ)')
&& fs.readFileSync(path.join(root, 'js/party.ts'), 'utf8').includes("currentMapMode === 'stage'"),
  'プレイヤー・敵・仲間が島と綱橋以外へ踏み出さない');

const walls = [];
const stage9Arena = loadActualFunction('js/maze-stage9.ts', 'buildStage9Arena', {
  WALL_THICKNESS: 0.5,
  addWallSegment: (...args) => walls.push(args),
  addStage9RouteStripe: () => {},
  spawnTorch: () => {},
}).invoke;
stage9Arena(10, true);
assert.strictEqual(walls.length, 6, '城の入口は外周と2枚の仕切り壁で構成');
assert.deepStrictEqual(walls.slice(4), [
  [-3.25, 2.4, 13.5, 0.5],
  [3.25, -2.4, 13.5, 0.5],
], '仕切り壁の開口が左右交互になり、S字の通路になる');
assert(stage9.includes('buildStage9Arena(10, true)') && stage9.includes('addStage9RouteStripe'),
  '入口にS字通路の床サインを配置する');
const calculateCrestProgress = loadActualFunction('js/maze-stage9.ts', 'calculateStage9CrestProgress', {
  STAGE9_CREST_ORDER: [0, 1, 2],
}).invoke;
const wrongCrest = calculateCrestProgress(0, 1);
assert(!wrongCrest.correct && wrongCrest.progress === 0 && !wrongCrest.complete,
  '紋章を誤った順で押すと最初からやり直す');
const wrongAfterProgress = calculateCrestProgress(1, 2);
assert(!wrongAfterProgress.correct && wrongAfterProgress.progress === 0,
  '途中で順番を間違えても進行をリセットする');
const finalCrest = calculateCrestProgress(2, 2);
assert(finalCrest.correct && finalCrest.progress === 3 && finalCrest.complete,
  '三つの紋章を順に調べると隠し報酬が開く');
assert(stage9.includes('buildStage9Crests()') && stage9.includes('updateStage9CrestPuzzle')
  && main.includes('updateStage9CrestPuzzle()'),
  'S字通路に任意の紋章パズルを配置し、探索中に更新する');

assert(stage12.includes('function setupStage12Room1()')
  && stage12.includes('function setupStage12Room2()')
  && stage12.includes('function setupStage12Room3()')
  && stage12.includes('STAGE12_TORCH_ORDER')
  && stage12.includes('STAGE12_PITFALL_TRAPS'),
  '既に独自の松明パズル・落とし葉回廊・分岐を持つ森ステージは残す');

console.log('Normal stage topology tests passed: island rope bridge, castle switchback, and forest puzzle rooms.');
