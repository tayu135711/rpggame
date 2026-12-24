/*
  GLB素材6点の組み込み (2026/12/17) の回帰テスト
  - 鏡餅・たこ焼き(sugamo, CC BY 3.0) / えびにぎり・にぎり・パン
    (Quaternius, ユーザー申告CC0) / 玉子にぎり(Kenney, CC0)
  - 新種3体(かがみもちさま・えびにぎり坊や・たまごにぎり坊や)は
    出現プール・とくぎ・鮮度・栄養・豆知識・設定文までそろえる
  - 既存3体(たこやき一舟ボンバー・さけにぎり坊や・カビパン海賊)は見た目だけ置き換え
  - 手足は付けない。読み込み前/失敗時は手組みモデルに戻る
  - クレジット表記(スタッフロール・あそびかた・README・公開用README・LICENSES.md)
  実行方法: node test/test_food_glb_1217.js
*/
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const models = read('js/models-food-glb.ts');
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
const srcMain = read('src/main.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

console.log('== GLB素材6点 ==');

// --- 1. 置き換え表(新種3体+既存3体) ---
const expected = [
  ['かがみもちさま', 'kagamiMochi', null],
  ['たこやき一舟ボンバー', 'takoyaki', 'takoyaki'],
  ['えびにぎり坊や', 'ebiNigiri', null],
  ['さけにぎり坊や', 'sushiNigiri', null],
  ['カビパン海賊', 'bread', null],
  ['たまごにぎり坊や', 'sushiEgg', null],
];
expected.forEach(([name, build, evolved]) => {
  check(`${name} が置き換え表にある`, models.includes(`'${name}':`));
  check(`${name} の素材キー ${build} がある`, models.includes(`build: '${build}'`));
  if (evolved) check(`${name} の進化形素材キー ${evolved} がある`, models.includes(`evolvedBuild: '${evolved}'`));
  check(`${name} はENEMY_TYPESにある`, enemyTypes.includes(`name: '${name}'`));
});

// --- 2. 素材ファイル(GLB・静止モデル・軽量化) ---
const defs = [...models.matchAll(/(\w+):\s*\{\s*url: '([^']+)',\s*height: [\d.]+/g)];
check('素材定義が15点ある(2026/12/19 Sketchfab6点+とうもろこし・ニワトリ、2026/12/24 ココナッツ追加)', defs.length === 15, String(defs.length));
let totalBytes = 0;
defs.forEach(([, key, url]) => {
  const file = path.join(root, url);
  check(`${key} のGLBファイルがある`, fs.existsSync(file), url);
  if (!fs.existsSync(file)) return;
  const buf = fs.readFileSync(file);
  totalBytes += buf.length;
  check(`${key} はGLB形式`, buf.readUInt32LE(0) === 0x46546c67 && buf.readUInt32LE(4) === 2);
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.slice(20, 20 + jsonLen).toString('utf8'));
  check(`${key} は静止モデル(骨・アニメーションなし)`,
    !gltf.skins && !(gltf.animations && gltf.animations.length));
  check(`${key} にメッシュがある`, Array.isArray(gltf.meshes) && gltf.meshes.length > 0);
});
check('素材合計が3.5MB未満(軽量化済み)', totalBytes > 0 && totalBytes < 3.5 * 1024 * 1024, String(totalBytes));

// --- 3. 顔・手足なし・フォールバック ---
check('目を作る', models.includes('function makeFoodGlbEye'));
check('口を作る', models.includes('function makeFoodGlbMouth'));
check('手足の自動追加を防ぐダミーがある',
  models.includes('g.userData.armL = dummy()') && models.includes('g.userData.legR = dummy()'));
check('読み込み前は手組みへ戻しカード固定を防ぐ目印を付ける',
  models.includes("assetFallbackPending = 'foodGlb:' + key"));
// 2026/12/21 ユーザー決定: かがみもちさまは元のライブラリ素材に目だけ付ける
const kagamiFace = models.slice(models.indexOf("if (key === 'kagamiMochi')"), models.indexOf("} else if (key === 'takoyaki')"));
check('かがみもちさまは目だけ付ける(頬・口なし)',
  kagamiFace.includes('makeFoodGlbEye') && !kagamiFace.includes('makeFoodGlbCheek')
  && !kagamiFace.includes('makeFoodGlbMouth') && !kagamiFace.includes('face('), kagamiFace);
check('本体の読み込み順に入っている', srcMain.includes("'js/models-food-glb.ts'"));
check('index.html の読み込み順に入っている', indexHtml.includes('js/models-food-glb.ts'));

// --- 4. 新種3体の配線(出現・とくぎ・鮮度・栄養・豆知識・設定文) ---
['かがみもちさま', 'えびにぎり坊や', 'たまごにぎり坊や'].forEach((name) => {
  check(`${name} の専用とくぎがある`, config.includes(`'${name}':`) && config.includes('role:'));
  check(`${name} の鮮度表がある`, (config.match(new RegExp(`'${name}':`, 'g')) || []).length >= 2);
  check(`${name} の栄養割り当てがある`, stomach.includes(`'${name}':`));
  check(`${name} の食材カテゴリがある`, freshness.includes(`'${name}': FOOD_CATEGORY.`));
  check(`${name} の豆知識がある`, knowledge.includes(`target: '${name}'`));
  check(`${name} の設定文がある`, lore.includes(`'${name}': [`));
});
check('かがみもちさまはステージ2プールに入っている', config.includes('2: [6, 7, 8, 87, 99, 100]'));
check('えび・たまごにぎりはステージ6プールに入っている', config.includes('6: [18, 19, 20, 21, 22, 88, 89]'));

// --- 5. クレジット表記 ---
const sugamo1 = '"kagami-mochi" by sugamo (https://poly.pizza/m/34UzqvW-77k)';
const sugamo2 = '"Takoyaki" by sugamo (https://poly.pizza/m/dKZ84zp5T6O)';
[['スタッフロール', ending], ['あそびかた', indexHtml], ['README', readme],
 ['公開用README', publicReadme], ['LICENSES.md', licenses]].forEach(([label, text]) => {
  check(`${label} に鏡餅のクレジットがある`, text.includes(sugamo1));
  check(`${label} にたこ焼きのクレジットがある`, text.includes(sugamo2));
  check(`${label} に CC BY 3.0 の表記がある`, text.includes('CC BY 3.0'));
  check(`${label} に改変(modified)の表記がある`, text.includes('modified'));
});
check('LICENSES.md にQuaternius申告の記録がある',
  licenses.includes('ユーザーの申告では CC0') && licenses.includes('QAL v1.0'));
check('LICENSES.md にKenney玉子にぎりの記録がある', licenses.includes('Sushi Egg by Kenney'));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
