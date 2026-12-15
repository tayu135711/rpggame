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
  STAGE4_ISLANDS: [
    { cx: 0, cz: 24, rx: 16.4, rz: 6.1 },
    { cx: 0, cz: 2, rx: 19, rz: 6.5 },
    { cx: 0, cz: -20, rx: 16.4, rz: 6.1 },
  ],
  STAGE4_BRIDGES: [
    {
      x: -8, zSouth: 20, zNorth: 7, anchors: [16.5, 12],
      windDir: 1, windStrength: 1.1, cycleMs: 6200,
      scaffold: { cx: -11.5, cz: 13, hw: 1.8, hl: 4.5 },
      returnPlank: { x: -11.5, zSouth: 21.6, zNorth: 13 },
      connector: { cx: -9.4, cz: 13, hw: 1.1, hl: 1.3 },
    },
    {
      x: 9, zSouth: -3.5, zNorth: -16, anchors: [-7, -11.5],
      windDir: -1, windStrength: 1.3, cycleMs: 6000,
      scaffold: { cx: 12.5, cz: -9.5, hw: 1.8, hl: 4.5 },
      returnPlank: { x: 12.5, zSouth: -1.2, zNorth: -9.5 },
      connector: { cx: 10.0, cz: -9.5, hw: 1.1, hl: 1.3 },
    },
  ],
  STAGE4_BRIDGE_MAX_OFFSET: 1.0,
  STAGE4_SAFE_MARGIN: 0.3,
  STAGE4_BRIDGE_ANCHOR_HALF_LENGTH: 1.1,
  STAGE4_BRIDGE_ANCHOR_HALF_WIDTH: 1.65,
};
const isIsland = loadActualFunction('js/maze-stage4.ts', 'isStage4IslandPosition', stage4Constants).invoke;
const getBridgeAt = loadActualFunction('js/maze-stage4.ts', 'getStage4BridgeAt', stage4Constants).invoke;
const getBridgeAnchorIndex = loadActualFunction('js/maze-stage4.ts', 'getStage4BridgeAnchorIndex', stage4Constants).invoke;
const isBridge = loadActualFunction('js/maze-stage4.ts', 'isStage4BridgePosition', {
  ...stage4Constants,
  getStage4BridgeAnchorIndex: getBridgeAnchorIndex,
}).invoke;
const isScaffold = loadActualFunction('js/maze-stage4.ts', 'isStage4ScaffoldPosition', stage4Constants).invoke;
const isSafe = loadActualFunction('js/maze-stage4.ts', 'isStage4SafePosition', {
  isStage4IslandPosition: isIsland,
  isStage4BridgePosition: isBridge,
  isStage4ScaffoldPosition: isScaffold,
}).invoke;
const calculateDrift = loadActualFunction('js/maze-stage4.ts', 'calculateStage4BridgeDrift', {
  ...stage4Constants,
  isStage4BridgePosition: isBridge,
  getStage4BridgeAnchorIndex: getBridgeAnchorIndex,
  getStage4BridgeAt: getBridgeAt,
}).invoke;
const isFieldPositionAllowed = loadActualFunction('js/main.ts', 'isFieldPositionAllowed', {
  currentStageNo: 4,
  currentMapMode: 'stage',
  window: { isStage4SafePosition: isSafe },
}).invoke;

assert(isIsland(0, 27) && isIsland(0, 2) && isIsland(0, -20), '南・中・北の3島は歩ける');
assert(!isIsland(0, 13) && !isIsland(0, -10), '島と島の間の海に足場はない');
assert(isBridge(-8, 14) && !isBridge(-6.5, 14), '踊り場以外の綱橋は橋の細い通路だけ');
assert(isSafe(0, 27) && isSafe(-8, 14) && isSafe(0, 2) && isSafe(9, -9) && isSafe(-10, -22.5),
  '南の島から2本の橋と中島を経てボスの門まで渡れるルートがつながる');
assert(!isSafe(0, 13), '橋の外へ踏み出すと安全地面ではない');
assert(isSafe(-9.5, 12) && !isBridge(-9.5, 14), '踊り場では広く立てるが、橋の細い区間は狭い');
assert(isSafe(-11.5, 13) && isSafe(-11.5, 17) && isSafe(12.5, -9.5) && isSafe(12.5, -6),
  '橋の下の足場と戻り板は安全地面（案Aでは宝箱への枝道）');
// 案A: 足場と橋をつなぐ横板・戻り板の岸接続・縁の余裕
assert(isSafe(-9.4, 13) && isSafe(10.0, -9.5), '足場と橋をつなぐ横板は安全地面');
assert(isSafe(-11.5, 20.8) && isSafe(12.5, -1.6), '戻り板は岸の安全範囲まで届く');
assert(isSafe(-8.95, 14) && isSafe(-11.5, 13.0) && isScaffold(-13.45, 13), '縁に少しはみ出しても安全地面（判定の余裕）');
assert(!stage4.includes('下の足場に落ちた') && !stage4.includes('ちゃぷん'),
  '案A: 落下テレポートの文言が残っていない');
assert(stage4.includes('stage4LastSafeX'), '案A: 縁で止まる判定（直近の安全位置）がある');
assert(isFieldPositionAllowed(-8, 14) && !isFieldPositionAllowed(0, 13),
  'ステージ4の敵移動判定は安全地面の範囲に限定する');
assert.strictEqual(JSON.stringify(calculateDrift(0, 2, 0)), '{"dx":0,"dz":0}', '橋の外では風を受けない');
assert.strictEqual(calculateDrift(-7, 12, 3300).dx, 0, '踊り場では横風をしのげる');
// 案A(落下なし): 風は落とす力ではなく進みを遅らせる程度に弱めた
assert(calculateDrift(-8, 14, 3300).dx > 0.4, '西の橋は東向きの横風が吹く');
assert(calculateDrift(9, -9.5, 3300).dx < -0.7, '東の橋は西向きの横風が吹く');
assert(Math.abs(calculateDrift(9, -9.5, 3300).dx) < 1.0, '横風は落下させる強さではない');
assert(stage4.includes('buildStage4OceanRoute()') && /if \(!isStage4IslandPosition\(x, z\)\) continue/.test(stage4),
  '橋と島を描画し、敵や宝箱は岸へ配置する');
// 2026/12/15 追従配置の変更で、仲間の安全判定は followerPositionFree に集約され、
// 判定へ渡す変数名が nextX/nextZ から x/z に変わった。判定自体（ステージ4かつ
// stage モードで安全地面の外を弾く）は残っているため、古い文字列ではなく、
// 移動候補とリーダーの後ろへの配置の両方がその判定を通ることを確認する。
const partySrc = fs.readFileSync(path.join(root, 'js/party.ts'), 'utf8');
assert(main.includes('updateStage4RopeBridge(dt)') && main.includes('getStage4RopeBridgeDrift')
  && main.includes('isFieldPositionAllowed(enx, enz)')
&& partySrc.includes('!isStage4Safe(x, z)')
&& partySrc.includes("currentMapMode === 'stage'")
&& partySrc.includes('followerPositionFree(model, nx, nz, fromX, fromZ)')
&& partySrc.includes('followerPositionFree(model, cx, cz, leaderPos.x, leaderPos.z)'),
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
// 2026/12/11 変更: 仕切り壁は床タイル(2.0)の境目に合わせ z=±2.0、高さは胸壁の1.7
// (壁の北側でプレイヤーが壁の上に立って見える実機報告への対応。開口の左右交互は不変)
assert.deepStrictEqual(walls.slice(4), [
  [-3.25, 2, 13.5, 0.5, 1.7],
  [3.25, -2, 13.5, 0.5, 1.7],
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
  && main.includes('updateStage9CrestPuzzle(dt)'), // ループ14: 紋章発光をdtで寄せるため引数追加(意図した変更)
  'S字通路に任意の紋章パズルを配置し、探索中に更新する');

assert(stage12.includes('function setupStage12Room1()')
  && stage12.includes('function setupStage12Room2()')
  && stage12.includes('function setupStage12Room3()')
  && stage12.includes('STAGE12_TORCH_ORDER')
  && stage12.includes('STAGE12_PITFALL_TRAPS'),
  '既に独自の松明パズル・落とし葉回廊・分岐を持つ森ステージは残す');

console.log('Normal stage topology tests passed: island rope bridge, castle switchback, and forest puzzle rooms.');
