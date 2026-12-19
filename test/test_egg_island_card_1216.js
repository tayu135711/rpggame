/*
  2026/12/16 実機指摘「この卵と島の卵が違う」の回帰テスト
  - カード画像は素材読み込み前の手組み姿をキャッシュしない(既存修正)。
  - しかし島住民・フィールド追従・図鑑ビューア・冷蔵庫など、作った
    モデルを使い続ける常駐表示は、素材が届いた後も手組み姿
    (期限切れ卵兵なら盾とヘルメット付き単体卵)のまま残り、
    カード・図鑑・戦闘の素材姿(ゆで卵2つ並び)と食い違っていた。
  - 素材到着を検知して常駐モデルを作り直し、姿をそろえる。
  - 期限切れ卵兵とゆでたまご兄弟の見分け(スタンプ+眉 / 星)は保つ。
  実行方法: node test/test_egg_island_card_1216.js
*/
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const party = read('js/party.ts');
const islandLife = read('js/island-life.ts');
const islandDex = read('js/island-dex.ts');
const mint = read('js/models-mint-monsters.ts');
const food = read('js/models-food-monsters.ts');
const golem = read('js/models-stone-golem.ts');
const maze = read('js/maze-generate.ts');
const main = read('js/main.ts');
const islandStage = read('js/island-stage.ts');
const coop = read('js/coop-battle.ts');
const stage10 = read('js/maze-stage10.ts');
const stage1416 = read('js/maze-stage14-16.ts');
const villagers = read('js/models-villagers.ts');
const blocky = read('js/models-blocky-hero.ts');
const villageTown = read('js/village-town.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

console.log('== 素材到着の判定 ==');
check('Mint素材の読み込み済み判定がある',
  mint.includes('function isMintMonsterAssetReady(key') && mint.includes('isMintMonsterAssetReady = isMintMonsterAssetReady'));
check('Food素材の読み込み済み判定がある',
  food.includes('function isFoodMonsterAssetReady(key') && food.includes('isFoodMonsterAssetReady = isFoodMonsterAssetReady'));
check('ゴーレム素材の読み込み済み判定がある',
  golem.includes('function isStoneGolemAssetReady()') && golem.includes('isStoneGolemAssetReady = isStoneGolemAssetReady'));
check('ゴーレムの手組み姿にも待機目印が付く',
  golem.includes("fallback.userData.assetFallbackPending = 'golem'"));
check('共通判定 assetFallbackNowReady がある',
  party.includes('function assetFallbackNowReady(model') && party.includes('assetFallbackNowReady = assetFallbackNowReady'));
check('共通判定は mint/food/golem を見る',
  party.includes("kind === 'mint'") && party.includes("kind === 'food'") && party.includes("pending === 'golem'"));
check('カード画像キャッシュ保護は維持(5経路)',
  (party.match(/!isAssetFallbackCapture\(model\)/g) || []).length === 5);

console.log('== 常駐モデルの作り直し ==');
check('島住民は素材到着で作り直す',
  islandLife.includes('assetFallbackNowReady(existing.model)')
  && islandLife.includes('visualKey === visualKey && !assetReady'));
check('島住民の素材差し替えで出現包絡を再生しない',
  islandLife.includes('assetReady && (existing as any).spawnT >= 0.35'));
check('フィールド追従は素材到着で作り直す',
  party.includes('assetFallbackNowReady(fieldPartyModels[i])')
  && party.includes('refreshFieldFollowerModel(fighter)'));
check('追従の作り直しは戦闘中は待つ',
  party.includes('!(window as any).battleState && typeof party'));
check('追従の作り直しで歩行位相を引き継ぐ',
  party.includes('nud.walkPhase = oud.walkPhase'));
check('冷蔵庫は素材到着で作り直す',
  islandDex.includes('boxFridgeActors.some(actor => (window as any).assetFallbackNowReady(actor.model))'));
check('図鑑ビューアは素材到着で作り直す',
  islandDex.includes('_viewerConfig') && islandDex.includes('assetFallbackNowReady(_viewerModel)'));
check('図鑑ビューアはアクション中は切らない',
  islandDex.includes("_viewerAction === 'idle' && _viewerConfig"));

check('フィールド敵・ボスは素材到着で作り直す',
  maze.includes('function refreshFieldEnemyAssetModel(e')
  && main.includes('refreshFieldEnemyAssetModel(e)'));
check('フィールド敵の作り直しでマーカー・シールを引き継ぐ',
  maze.includes('mesh.userData.chaseMarker = marker')
  && maze.includes('addDiscountStickerToMesh(mesh, e.discountTier)'));

console.log('== 期限切れ卵兵とゆでたまご兄弟の見分け ==');
check('卵兵だけに期限切れスタンプ+眉',
  mint.includes("if (variant !== 'new')") && mint.includes("'eggGuardBrow'") && mint.includes('addExpiredStamps(g,'));
check('ゆでたまご兄弟は星の飾り',
  mint.includes("variant: 'new'") && mint.includes("mintProp = key === 'egg' ? 'star'"));
check('両者とも同じ卵素材を使う(置き換え対応)',
  mint.includes("'期限切れ卵兵': { build: 'egg' }")
  && mint.includes("'ゆでたまご兄弟': { build: 'egg', variant: 'new' }"));

console.log('== 素材ライブラリ全キャラ横展開 ==');
const mintNames = ['期限切れ卵兵','ゆでたまご兄弟','バースデーケーキ王','チーズケーキの精','くるくるクロワッサン','バタークロワッサンぼうや','アボカドの精'];
check('Mint全7種が置き換え表にある(マスクメロン将軍は2026/12/17に手組み網目メロンへ戻した)', mintNames.every(n => mint.includes(`'${n}'`)), mintNames.filter(n=>!mint.includes(`'${n}'`)).join(','));
const foodNames = ['毒きのこ','カビきのこ航海士','もりもりブロッコリー','ねこバナナ','にんじんナイト'];
check('Food全5種が置き換え表にある(ニワトリ番長は2026/12/19にChickenAndEggへ置き換え)', foodNames.every(n => food.includes(`'${n}'`)));
check('Mint/Food進化形も素材側で作る', mint.includes('evolvedBuild') && food.includes('evolvedBuild'));
check('常駐モデルの共通作り直し登録がある',
  party.includes('function registerAssetPendingModel') && party.includes('function refreshAssetPendingModels')
  && main.includes('refreshAssetPendingModels()'));
check('共通作り直しは戦闘中は差し替えない', party.includes('if ((window as any).battleState) return;'));
check('会話NPCは素材差し替え済み生成で作る',
  maze.includes('assetType.build()') && maze.includes('registerAssetPendingModel(meshA') && maze.includes('registerAssetPendingModel(meshB'));
check('祭壇EXボスは素材到着で作り直す', stage10.includes('registerAssetPendingModel(mini'));
check('歴代ボス石像は素材到着で作り直す', stage1416.includes('registerAssetPendingModel(group'));
check('村人/店主ブロック素材の待機目印と作り直し',
  villagers.includes("assetFallbackPending = 'blocky'") && blocky.includes('function isBlockyHeroAssetReady')
  && maze.includes('registerAssetPendingModel(mesh,') && villageTown.includes('registerAssetPendingModel(m,'));
check('ステージ風景画像は手組み姿を固定しない',
  islandStage.includes('hasAssetFallback') && islandStage.includes('if (!hasAssetFallback) stageDioramaUrlCache'));
check('協力ボス画像は手組み姿を固定しない', coop.includes('isAssetFallbackCapture(model)'));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
