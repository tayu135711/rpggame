/*
  Food_Monsters素材(Quaternius CC0)の仲間・敵モデル置き換え (2026/12/13) の回帰テスト
  - 新規種は足さず、既存キャラの見た目だけを置き換える(図鑑・セーブ互換を壊さない)
  - 読み込みが間に合わない・失敗したときは手組みモデルに戻る(戦闘中に差し替えない)
  - クレジット表記(ゲーム内・README・LICENSES.md)
  - glb本体はプリキャッシュに入れない(実行時キャッシュ)
  実行方法: node test/test_food_monsters.js
*/
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const models = read('js/models-food-monsters.ts');
const enemyTypes = read('js/models-enemy-types.ts');
const ending = read('js/ending.ts');
const indexHtml = read('index.html');
const readme = read('README.md');
const publicReadme = read('public/README.md');
const licenses = read('LICENSES.md');
const sw = read('sw.js');
const srcMain = read('src/main.ts');
const modelsCommon = read('js/models-common.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

console.log('== Food_Monsters素材モデル ==');

// --- 1. 置き換え表(全7体・既存キャラのみ) ---
const expected = [
  ['毒きのこ', 'mushnub', 'mushroomKing'],
  ['カビきのこ航海士', 'mushnubEvolved', null],
  // 2026/12/19: ニワトリ番長はChickenAndEggへ置き換え(test_veggie_glb_1219で確認)
  ['もりもりブロッコリー', 'broccoli', null],
  ['ねこバナナ', 'catBanana', null],
  ['にんじんナイト', 'carrotKnight', null],
  // 2026/12/17: あおカニ大王(旧ギョロリ大王)・するめんは素材姿が世界観に合わず
  // 対応付けを外して手組み姿へ戻したため、置き換え表には無い。
];
expected.forEach(([name, build, evolved]) => {
  check(`${name} が置き換え表にある`, models.includes(`'${name}':`));
  check(`${name} の素材キー ${build} がある`, models.includes(`build: '${build}'`));
  if (evolved) check(`${name} の進化形素材キー ${evolved} がある`, models.includes(`evolvedBuild: '${evolved}'`));
  // 置き換え先は既存キャラであること(新規種を足していない)
  check(`${name} は既存のENEMY_TYPESにある`, enemyTypes.includes(`name: '${name}'`));
});

// --- 2. 素材ファイルとアニメーション名 ---
const defs = [...models.matchAll(/(\w+):\s*\{\s*url: '([^']+)',\s*height: [\d.]+, idle: '([^']+)',\s*attack: '([^']+)',\s*hit: '([^']+)',\s*death: '([^']+)',\s*joy: '([^']+)'/g)];
check('素材定義が18体ある', defs.length === 18, String(defs.length));
let totalBytes = 0;
defs.forEach(([, key, url, idle, attack, hit, death, joy]) => {
  const file = path.join(root, url);
  check(`${key} のglbファイルがある`, fs.existsSync(file), url);
  if (!fs.existsSync(file)) return;
  totalBytes += fs.statSync(file).size;
  // GLBのJSONチャンクを読む(2026/12/13: 容量対策で.gltfから.glbへ変換)
  const buf = fs.readFileSync(file);
  const gltf = JSON.parse(buf.toString('utf8', 20, 20 + buf.readUInt32LE(12)));
  const anims = (gltf.animations || []).map((a) => a.name);
  [idle, attack, hit, death, joy].forEach((clip) => {
    check(`${key} にアニメーション ${clip} がある`, anims.includes(clip), anims.join(','));
  });
  check(`${key} は骨つき(スキンあり)`, key === 'squidBoss' || (Array.isArray(gltf.skins) && gltf.skins.length > 0)); // ぷかぷかいかはノードアニメーション
});
check('素材合計が10MB未満(容量確認)', totalBytes > 0 && totalBytes < 10 * 1024 * 1024, String(totalBytes));
check('ライセンス写しが素材フォルダにある',
  fs.existsSync(path.join(root, 'images/models/food-monsters/License-Quaternius.txt')));

// --- 3. 先読み・戻し(戦闘中に差し替えない) ---
check('読み込み前は null を返して手組みモデルに任せる',
  models.includes('if (!slot || !slot.scene) {') && models.includes('return null;'));
check('生成関数が手組みモデルへ戻る形になっている',
  // 2026/12/16 追随: 戻り値に assetFallbackPending の目印を付ける形へ変わった。
  models.includes('const fallback = original.apply(this, args);')
  && models.includes("fallback.userData.assetFallbackPending = 'food:' + key"));
check('読み込み失敗を記録して再試行で壊れない', models.includes('slot.failed = true'));
check('骨ごと複製する(複数体が同じ動きで重ならない)',
  models.includes('function cloneFoodMonsterScene') && models.includes('o.bind(new THREE.Skeleton('));
check('材質を個体ごとに複製する', models.includes('o.material.clone()'));
check('輪郭線を付けない(bind poseの塊防止)', models.includes('o.userData.skipCharacterPolish = true;'));
check('手足の自動追加を防ぐ', models.includes('g.userData.armL =') && models.includes('g.userData.legL ='));
check('攻撃・被弾・撃破・勝利で素材アニメーションを重ねる',
  models.includes("trigger(ud.atkAnim, 'attack');") &&
  models.includes("trigger(ud.hitAnim, 'hit');") &&
  models.includes("trigger(ud.defeatAnim, 'death');") &&
  models.includes("playFoodMonsterClip(model, 'joy');"));
check('毎フレーム更新が updateCharacterPresentation から呼ばれる',
  modelsCommon.includes('const mixerMs =') &&
  modelsCommon.includes('updateFoodMonsterMixer(model, mixerMs)'));
check('読み込み順: enemy-types の後に models-food-monsters(index.html)',
  indexHtml.indexOf('js/models-enemy-types.ts') < indexHtml.indexOf('js/models-food-monsters.ts'));
check('読み込み順: enemy-types の後に models-food-monsters(src/main.ts)',
  srcMain.indexOf('js/models-enemy-types.ts') < srcMain.indexOf('js/models-food-monsters.ts'));

// --- 4. クレジット ---
const CREDIT = '3D models by Quaternius (CC0)';
check('スタッフロールにクレジットがある', ending.includes(CREDIT));
check('あそびかたにクレジットがある', indexHtml.includes(CREDIT));
check('READMEに出典1行(modifiedつき)がある', readme.includes(CREDIT) && readme.includes('modified'));
check('公開用READMEに出典1行(modifiedつき)がある', publicReadme.includes(CREDIT) && publicReadme.includes('modified'));
check('LICENSES.mdに作者がある', licenses.includes('Quaternius'));
check('LICENSES.mdにライセンス(CC0 1.0)がある', licenses.includes('CC0 1.0'));
check('LICENSES.mdに入手元URLがある', licenses.includes('https://quaternius.itch.io/ultimate-platformer-pack'));
check('LICENSES.mdに確認日(2026-12-13)がある', licenses.includes('2026-12-13'));

// --- 5. Service Worker ---
check('sw.jsプリキャッシュに models-food-monsters.js がある', sw.includes("'./js/models-food-monsters.js'"));
check('glb本体はプリキャッシュに入れていない(実行時キャッシュ)',
  !sw.includes('food-monsters/mushnub.glb') && !sw.includes('food-monsters/fish-big.glb') &&
  !sw.includes('food-monsters/mushroom-king.glb'));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
