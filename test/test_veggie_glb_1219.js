/*
  Sketchfab CC BY 4.0 素材5点の組み込み (2026/12/19) の回帰テスト
  - とうもろこし(顔付け)・ブロッコリー・ねこバナナ(レア枠)・にんじんナイトは新規キャラ
  - ニワトリ番長は ChickenAndEgg へ見た目置き換え(数値・技・入手経路は不変)
  - ブロッコリー/ねこバナナ/にんじんナイトは内蔵モーション1本を活かす
  - クレジット表記(スタッフロール・あそびかた・README・公開用README・LICENSES.md)
  実行方法: node test/test_veggie_glb_1219.js
*/
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const foodGlb = read('js/models-food-glb.ts');
const foodMonsters = read('js/models-food-monsters.ts');
const enemyTypes = read('js/models-enemy-types.ts');
const config = read('js/config.ts');
const knowledge = read('js/knowledge.ts');
const lore = read('js/monster-lore.ts');
const stomach = read('js/stomach.ts');
const freshness = read('js/freshness.ts');
const ending = read('js/ending.ts');
const indexHtml = read('index.html');
const readme = read('README.md');
const publicReadme = read('public/README.md');
const licenses = read('LICENSES.md');
const battleEffects = read('js/battle-effects.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

console.log('== Sketchfab CC BY 4.0 素材5点 ==');

// 新規4種がENEMY_TYPES・図鑑・豆知識・栄養・鮮度・とくぎ・モーションにある
['ぷちぷちとうもろこし', 'もりもりブロッコリー', 'ねこバナナ', 'にんじんナイト'].forEach((name) => {
  check(`${name} はENEMY_TYPESにある`, enemyTypes.includes(`name: '${name}'`));
  check(`${name} の図鑑文がある`, lore.includes(`'${name}': [`));
  check(`${name} の豆知識がある`, knowledge.includes(`target: '${name}'`));
  check(`${name} の栄養分類がある`, stomach.includes(`'${name}':`));
  check(`${name} の鮮度分類がある`, freshness.includes(`'${name}': FOOD_CATEGORY.`));
  check(`${name} のとくぎがある`, config.includes(`'${name}':`));
  check(`${name} のモーションプロファイルがある`, battleEffects.includes(`'${name}': { signatureMotion:`));
});

// 置き換え表
check('とうもろこしはfood-glb素材', foodGlb.includes("'ぷちぷちとうもろこし': { build: 'corn' }"));
check('とうもろこしに顔を付ける', foodGlb.includes("key === 'corn'"));
check('ニワトリ番長はchickenEgg素材', foodGlb.includes("'ニワトリ番長':       { build: 'chickenEgg', evolvedBuild: 'chickenEgg' }"));
check('ニワトリ番長の旧chickenBlob対応付けは外れている', !foodMonsters.includes("'ニワトリ番長': { build: 'chickenBlob'"));
check('ブロッコリーはfood-monsters素材', foodMonsters.includes("'もりもりブロッコリー': { build: 'broccoli' }"));
check('ねこバナナはfood-monsters素材', foodMonsters.includes("'ねこバナナ':           { build: 'catBanana' }"));
check('にんじんナイトはfood-monsters素材', foodMonsters.includes("'にんじんナイト':       { build: 'carrotKnight' }"));
check('ねこバナナは実頂点fitBoxで正規化する', foodMonsters.includes('fitBox: { min: [-0.359, 3.751, -0.662], size: [1.236, 2.147, 1.177] }'));
check('fitBox素材もmeasuredSizeを持つ', foodMonsters.includes('} else if (def.fitBox) {') && foodMonsters.includes('width: def.fitBox.size[0] * s, height: def.height'));
check('素材モデルは生成直後に待機姿勢を反映する', foodMonsters.includes('mixer.update(0);'));
check('素材モデルは画面外判定で消えない', foodMonsters.includes('o.frustumCulled = false;'));

// 出現プール
check('とうもろこし・ねこバナナはステージ3プール(idx102・104)', config.includes('3: [10, 11, 12, 86, 98, 102, 104]'));
check('ブロッコリーはステージ12プール(idx103)', config.includes('12: [5, 27, 33, 34, 103]'));
check('にんじんナイトはステージ9プール(idx105)', config.includes('9: [14, 21, 56, 57, 58, 105]'));

// 素材ファイル: GLB・軽量化・モーション有無
const files = [
  ['corn', 0, 1024 * 1024],
  ['broccoli', 1, 1536 * 1024],
  ['cat-banana', 1, 1024 * 1024],
  ['carrot-knight', 1, 1024 * 1024],
  ['chicken-egg', 0, 512 * 1024],
];
files.forEach(([key, anims, maxBytes]) => {
  const file = path.join(root, `images/models/food-glb/${key}.glb`);
  check(`${key}.glb がある`, fs.existsSync(file));
  if (!fs.existsSync(file)) return;
  const buf = fs.readFileSync(file);
  check(`${key} は軽量化済み`, buf.length < maxBytes, String(buf.length));
  check(`${key} はGLB形式`, buf.readUInt32LE(0) === 0x46546c67 && buf.readUInt32LE(4) === 2);
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.slice(20, 20 + jsonLen).toString('utf8'));
  check(`${key} のアニメーションは${anims}本`, (gltf.animations || []).length === anims,
    JSON.stringify((gltf.animations || []).map((a) => a.name)));
});

// クレジット表記の同期
[
  '"Cartoon Corn Character – 3D Model" by Skill Artist (https://sketchfab.com/3d-models/cartoon-corn-character-3d-model-67a0109f3dbb437392395e95cf723eb3)',
  '"Cool Broccoli" by FeatheredSnek (https://sketchfab.com/3d-models/cool-broccoli-5744520600de4934b44cc3e5005da2c1)',
  '"Cute Cat in Cute Banana" by SOBOL (https://sketchfab.com/3d-models/cute-cat-in-cute-banana-fb3eee24c9fc422ea256b95d5148931f)',
  '"Carrot Crusader" by jamethy (https://sketchfab.com/3d-models/carrot-crusader-4555b3b5554f4149b4420ab9e25e76b3)',
  '"ChickenAndEgg" by KeitoToto (https://sketchfab.com/3d-models/chickenandegg-3e40ef02e3eb4e4faf41671a37190a63)',
].forEach((credit) => {
  check(`スタッフロールに ${credit.slice(0, 32)}`, ending.includes(credit));
  check(`あそびかたに ${credit.slice(0, 32)}`, indexHtml.includes(credit));
  check(`READMEに ${credit.slice(0, 32)}`, readme.includes(credit));
  check(`公開用READMEに ${credit.slice(0, 32)}`, publicReadme.includes(credit));
  check(`LICENSES.mdに ${credit.slice(0, 32)}`, licenses.includes(credit));
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
