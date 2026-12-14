/*
  島デコの「じゆう配置」(2026/12/03 追加)の回帰テスト
  プレイヤー意見「もうちょい島のところを自由にしてほしい」への対応:
   ・固定スポット(7か所)以外の好きな場所にも置けること(上限つき)
   ・建物/桟橋の通路/他の飾りと重なる場所には置けず、島の通行が壊れないこと
   ・スポット設置時に決めた向きがセーブに残ること
   ・旧セーブ(新キーが無い)でもそのまま読み込める形式であること
*/
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const deco = read('js/island-decoration.ts');
const save = read('js/save.ts');
const scene = read('js/island-scene.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

console.log('\n[island-decoration-freedom] じゆう配置の仕組み');
const maxMatch = deco.match(/const FREE_DECORATION_MAX = (\d+);/);
check('じゆう配置の上限が定義されている', !!maxMatch);
const freeMax = maxMatch ? Number(maxMatch[1]) : 0;
check('上限はスポット数(16)より十分大きく、描画負荷的に無理のない範囲(15〜40)', freeMax >= 15 && freeMax <= 40, `FREE_DECORATION_MAX=${freeMax}`);
check('上限チェックが設置(placeFreeDecoration)と開始判定(tryStart)の両方にあり、拡張Dのボーナスを反映する(getFreeDecorationMax)',
  (deco.match(/freeDecorations\.length >= getFreeDecorationMax\(\)/g) || []).length >= 2
  && deco.includes('function getFreeDecorationMax()'));
check('じゆう配置の設置・移動・撤去・再構築の関数がある',
  ['placeFreeDecoration', 'moveFreeDecoration', 'removeFreeDecoration', 'rebuildFreeDecorationsFromState', 'canPlaceFreeDecoration', 'canPlaceFreeDecorationAt']
    .every(fn => deco.includes(`function ${fn}(`)));
check('固定スポットは16か所(従来の7か所＋拡張Dの3か所＋拡張Eの3か所＋拡張Fの3か所。D/E/Fは拡張購入後のみ解放)',
  [...deco.matchAll(/\.\.\.slotPos\(\d+, [\d.]+\)/g)].length === 16
  && (deco.match(/minPhase: 'E'/g) || []).length === 3
  && (deco.match(/minPhase: 'F'/g) || []).length === 3);
check('じゆう配置も動的障害物として登録・解除される(歩行判定に効く)',
  deco.includes('registerDecorationWalkCollision(`deco-free:${id}`')
  && deco.includes('registerDecorationWalkCollision(`deco-free:${rec.id}`')
  && deco.includes('unregisterDecorationWalkCollision(`deco-free:${id}`)')
  && deco.includes('(window as any).registerIslandDynamicObstacle(key, x, z, getDecorationObstacleRadius(itemKey));'));
check('ロード後の再構築で じゆう配置も作り直される',
  /function rebuildIslandDecorationsFromState[\s\S]*?rebuildFreeDecorationsFromState\(\);/.test(deco));
check('エディタで地面タップ→家具選択→ゴースト配置→確定、の経路が配線されている',
  deco.includes('openDecorationPickerForFreePoint') && deco.includes('startDecorationPlacement')
  && deco.includes('tryStartFreeDecorationPlacement') && deco.includes('decorationPlacementActive')
  && deco.includes('confirmDecorationPlacement'));

console.log('\n[island-decoration-freedom] 向きの保存');
check('スポット設置時に向きが記録される', deco.includes('placedDecorationRotations[slotId] = rotationOverride'));
check('再構築時に保存した向きが復元され、無い場合は中心向きにフォールバックする',
  deco.includes('placedDecorationRotations[slot.id]') && deco.includes('Math.atan2(-slot.x, -slot.z)'));
check('スポット間移動で向きの記録も移る', deco.includes('placedDecorationRotations[destinationSlotId] = placedDecorationRotations[sourceSlotId]'));
check('撤去で向きの記録が消える', deco.includes('delete placedDecorationRotations[slotId]'));

console.log('\n[island-decoration-freedom] セーブ形式と旧セーブ互換');
check('セーブの型で freeDecorations / placedDecorationRotations は任意項目(旧セーブに無くてよい)',
  save.includes('freeDecorations?:') && save.includes('placedDecorationRotations?:'));
check('保存時に両キーが書き出される',
  save.includes('freeDecorations: (typeof freeDecorations !==') && save.includes('placedDecorationRotations: (typeof placedDecorationRotations !=='));
check('読み込み時に配列でない値を弾き、壊れた記録を取り除く',
  save.includes('Array.isArray(data.freeDecorations)') && save.includes('Number.isFinite(rec.x)'));
check('従来のキー(decorationInventory / placedDecorations)の保存・読込はそのまま残っている',
  save.includes('placedDecorations: (typeof placedDecorations !==') && save.includes('data.placedDecorations'));

// ---- canPlaceFreeDecorationAt の実挙動 ----
// 依存するグローバルは、実ファイルの値に合わせてスタブする
const RADII = { bench: 0.8, flowerbed: 0.95, lantern: 0.55, cottage: 1.25, lamppost: 0.48, parasol: 1.05, cratebuoy: 0.72 };
const portPos = (() => { const m = scene.match(/const PORT_POS = \{ x: (-?[\d.]+), z: (-?[\d.]+) \};/); return { x: Number(m[1]), z: Number(m[2]) }; })();
const takeoPos = (() => { const m = scene.match(/const TAKEO_POS = \{ x: (-?[\d.]+), z: (-?[\d.]+) \};/); return { x: Number(m[1]), z: Number(m[2]) }; })();
const slots = [...deco.matchAll(/\.\.\.slotPos\((\d+), ([\d.]+)\)/g)].map(m => {
  const rad = Number(m[1]) * Math.PI / 180;
  return { id: `slot${m[1]}`, x: Math.sin(rad) * Number(m[2]), z: Math.cos(rad) * Number(m[2]) };
});
const movableStub = [
  { id: 'fountain', label: '噴水', x: 0, z: 0, radius: 1.55 },
  { id: 'lamp-0', label: '街灯', x: -3.8, z: 3.4, radius: 0.32 },
  { id: 'lamp-1', label: '街灯', x: 3.8, z: 3.4, radius: 0.32 },
  { id: 'lamp-2', label: '街灯', x: -3.8, z: -4.6, radius: 0.32 },
  { id: 'lamp-3', label: '街灯', x: 3.8, z: -4.6, radius: 0.32 },
  { id: 'bench-0', label: 'ベンチ', x: 2.6, z: 4.2, radius: 0.60 },
  { id: 'tree-0', label: 'ヤシの木', x: 5.6, z: 2.4, radius: 0.52 },
  { id: 'tree-1', label: 'ヤシの木', x: -5.9, z: 2.0, radius: 0.52 },
  { id: 'tree-2', label: 'ヤシの木', x: 3.4, z: 5.4, radius: 0.52 },
  { id: 'tree-3', label: 'ヤシの木', x: -3.6, z: 5.6, radius: 0.52 },
  { id: 'tree-4', label: 'ヤシの木', x: -1.4, z: -6.4, radius: 0.52 },
  { id: 'tree-5', label: 'ヤシの木', x: 2.6, z: -6.0, radius: 0.52 },
];
const fixedBuildings = [
  { x: -6.5, z: -2.6, radius: 1.65 },
  { x: 6.5, z: -2.6, radius: 1.65 },
  { x: 0, z: -6.6, radius: 1.5 },
  { x: takeoPos.x, z: takeoPos.z, radius: 0.9 },
  { x: portPos.x, z: portPos.z, radius: 1.8 },
];
// 位置定数は別ファイル定義のため、初期化前参照で落ちない退避つき参照になっている
check('建物の立ち入り禁止リストがソース側と一致する',
  deco.includes('{ x: -6.5, z: -2.6, radius: 1.65 }') && deco.includes('{ x: 0, z: -6.6, radius: 1.5 }')
  && /TAKEO_POS[^]*?radius: 0\.9/.test(deco) && /MUKIMUKI_POS[^]*?radius: 0\.9/.test(deco)
  && /PORT_POS[^]*?radius: 1\.8/.test(deco));

let islandRadiusStub = 13.4;
const freeStub = []; // canPlaceFreeDecorationAt 側と参照を共有するため、再代入せず中身を入れ替える
const distFn = loadActualFunction('js/island-decoration.ts', 'decorationDistanceToSegment', {}).invoke;
const radiusFn = loadActualFunction('js/island-decoration.ts', 'getDecorationObstacleRadius', { DECORATION_OBSTACLE_RADII: RADII }).invoke;
const canAt = loadActualFunction('js/island-decoration.ts', 'canPlaceFreeDecorationAt', {
  getCurrentIslandRadius: () => islandRadiusStub,
  DECORATION_FIXED_BUILDINGS: fixedBuildings,
  DECORATION_SLOTS: slots,
  DECORATION_OBSTACLE_RADII: RADII,
  PORT_POS: portPos,
  FISHING_DOCK_START: { x: -9.5, z: 8.5 },
  FISHING_DOCK_END: { x: -13.5, z: 12.0 },
  getDecorationMovableTargets: () => movableStub,
  decorationDistanceToSegment: distFn,
  freeDecorations: freeStub,
}).invoke;
const canFor = loadActualFunction('js/island-decoration.ts', 'canPlaceFreeDecoration', {
  getDecorationObstacleRadius: radiusFn,
  canPlaceFreeDecorationAt: canAt,
}).invoke;

console.log('\n[island-decoration-freedom] 置ける場所・置けない場所');
check('開けた場所(0,-3.5)には置ける', canAt(0.55, 0, -3.5) === true);
check('アイテム種類から引く判定でも置ける(とうろう)', canFor('lantern', 0, -3.5) === true);
check('建物の真上(どうぐや 6.5,-2.6)には置けない', canAt(0.48, 6.5, -2.6) === false);
check('噴水(0,0)のそばには置けない', canAt(0.48, 0.9, 0) === false);
check('出現地点(0,3.6)の真上には置けない', canAt(0.48, 0, 3.6) === false);
check('固定スポットの真上には置けない', canAt(0.48, slots[0].x, slots[0].z) === false);
check('フェーズCのランドマーク(感謝の広場 0,12.6)には置けない', canAt(0.48, 0, 12.6) === false);
check('釣り桟橋の付け根(通路の始点)には置けない', canAt(0.48, -9.26, 8.29) === false);
check('島の外(半径オーバー)には置けない', canAt(0.48, 0, 13.2) === false && canAt(0.55, 12.9, 0) === false);
check('数値でない座標は置けない', canAt(0.48, NaN, 0) === false && canAt(0.48, 0, Infinity) === false);

islandRadiusStub = 8.5;
check('序盤の小さい島(半径8.5)では、外周寄り(8.2,0)に置けない', canAt(0.48, 8.2, 0) === false);
check('序盤の小さい島でも、開けた場所(0,-3.5)には置ける', canAt(0.55, 0, -3.5) === true);
islandRadiusStub = 13.4;
check('島が広がれば(半径13.4)、外周寄り(8.2,0)にも置ける', canAt(0.48, 8.2, 0) === true);

console.log('\n[island-decoration-freedom] 大きさと重なり');
check('大きい飾り(デコ部屋)は、ダイヤショップに近い(0,-4.2)には置けない', canFor('cottage', 0, -4.2) === false);
check('大きい飾りでも、十分開けた(0,-3.5)には置ける', canFor('cottage', 0, -3.5) === true);
freeStub.push({ id: 'free-1', itemKey: 'bench', x: 0, z: -3.5, rotation: 0 });
check('既にある じゆう配置と重なる場所には置けない', canAt(0.48, 0, -2.6) === false);
check('移動中は自分自身を衝突相手から外せる(ignoreFreeId)', canAt(0.8, 0, -3.5, 'free-1') === true);
check('別の飾りからは、ignoreFreeId を付けても重なりが解けない', canAt(0.48, 0, -2.6, 'free-99') === false);
freeStub.length = 0;

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
