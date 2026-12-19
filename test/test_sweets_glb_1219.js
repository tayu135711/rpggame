/*
  Sketchfab CC BY 4.0 素材6点の組み込み (2026/12/19) の回帰テスト
  - スイカバー・抹茶アイス・どら焼き・カステラは新規キャラ
  - たい焼き・団子は既存キャラの見た目置き換え(数値・技・入手経路は不変)
  - 全6点アニメーション無しのためボス枠には置かない
  - クレジット表記(スタッフロール・あそびかた・README・公開用README・LICENSES.md)
  実行方法: node test/test_sweets_glb_1219.js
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
const saveTs = read('js/save.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

console.log('== Sketchfab CC BY 4.0 素材6点 ==');

const expected = [
  ['しゃりしゃりスイカバー', 'watermelin', null],
  ['抹茶アイス侍', 'matchaIce', null],
  ['どら焼き職人', 'dorayaki', null],
  ['ふわふわカステラ', 'castella', null],
  ['たい焼き忍者', 'taiyaki', 'taiyaki'],
  ['はなみ団子三兄弟', 'dango', 'dango'],
];
expected.forEach(([name, build, evolved]) => {
  check(`${name} が置き換え表にある`, models.includes(`'${name}':`));
  check(`${name} の素材キー ${build} がある`, models.includes(`build: '${build}'`));
  if (evolved) check(`${name} の進化形素材キー ${evolved} がある`, models.includes(`evolvedBuild: '${evolved}'`));
  check(`${name} はENEMY_TYPESにある`, enemyTypes.includes(`name: '${name}'`));
});

// 素材ファイル: GLB・静止モデル・軽量化(たい焼き25.6MB級・どら焼き4MB級を縮小済み)
['watermelin', 'matcha-ice', 'taiyaki', 'dango', 'dorayaki', 'castella'].forEach((key) => {
  const file = path.join(root, `images/models/food-glb/${key}.glb`);
  check(`${key}.glb がある`, fs.existsSync(file));
  if (!fs.existsSync(file)) return;
  const buf = fs.readFileSync(file);
  check(`${key} は1MB未満に軽量化済み`, buf.length < 1024 * 1024, String(buf.length));
  check(`${key} はGLB形式`, buf.readUInt32LE(0) === 0x46546c67 && buf.readUInt32LE(4) === 2);
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.slice(20, 20 + jsonLen).toString('utf8'));
  check(`${key} はアニメーション無し(ボス枠に置かない根拠)`,
    !(gltf.animations && gltf.animations.length));
});

// 顔付け: 団子・どら焼き・カステラだけ。スイカバー・抹茶・たい焼きは素材の顔を使う
check('団子は3玉に顔を付ける', models.includes("key === 'dango'"));
check('どら焼きに顔を付ける', models.includes("key === 'dorayaki'"));
check('カステラに顔を付ける', models.includes("key === 'castella'"));
check('手足の自動追加を防ぐダミーがある',
  models.includes('g.userData.armL = dummy()') && models.includes('g.userData.legR = dummy()'));

// 新規4種の配線
['しゃりしゃりスイカバー', '抹茶アイス侍', 'どら焼き職人', 'ふわふわカステラ'].forEach((name) => {
  check(`${name} の専用とくぎがある`, config.includes(`'${name}':`) && config.includes('role:'));
  check(`${name} の鮮度表がある`, (config.match(new RegExp(`'${name}':`, 'g')) || []).length >= 2);
  check(`${name} の栄養割り当てがある`, stomach.includes(`'${name}':`));
  check(`${name} の食材カテゴリがある`, freshness.includes(`'${name}': FOOD_CATEGORY.`));
  check(`${name} の豆知識がある`, knowledge.includes(`target: '${name}'`));
  check(`${name} の設定文がある`, lore.includes(`'${name}': [`));
});
check('しゃりしゃりスイカバーはステージ3プール(idx98)', config.includes('3: [10, 11, 12, 86, 98, 102, 104]'));
check('抹茶アイス・どら焼きはステージ2プール(idx99・100)', config.includes('2: [6, 7, 8, 87, 99, 100]'));
check('ふわふわカステラはステージ1プール(idx101)', config.includes('1: [0, 2, 3, 4, 5, 101]'));

// クレジット表記
const credits = [
  '"watermelin" by LanaGre (https://sketchfab.com/3d-models/watermelin-dc6f7a47fdf84d18a88cdcad728a8cf2)',
  '"Kawaiicecream" by DogOnAKeyboard (https://sketchfab.com/3d-models/kawaiicecream-98d60aa30b484fdd80db7f3d097ffde4)',
  '"Taiyaki" by patrakeevasveta (https://sketchfab.com/3d-models/taiyaki-a8ca187f40504b9084b9052c569e5122)',
  '"Dango" by Voyage (https://sketchfab.com/3d-models/dango-34e0cb9038da4e1b86fdd40fdd6ff111)',
  '"dorayaki" by BuuMya (https://sketchfab.com/3d-models/dorayaki-926b53a3423d4dc4834c2196fe6c9e79)',
  '"Castella Cake (Low Poly)" by ditovirnantio (https://sketchfab.com/3d-models/castella-cake-low-poly-5a739414f7014608a9f432f8749dd3f3)',
];
[['スタッフロール', ending], ['あそびかた', indexHtml], ['README', readme],
 ['公開用README', publicReadme], ['LICENSES.md', licenses]].forEach(([label, text]) => {
  credits.forEach((c) => check(`${label} にクレジットがある: ${c.slice(0, 32)}...`, text.includes(c)));
  check(`${label} に CC BY 4.0 の表記がある`, text.includes('CC BY 4.0'));
  check(`${label} に改変(modified)の表記がある`, text.includes('modified'));
});

// モーション: 6体(+進化2体)がそれぞれ違う組み合わせであること
const battleEffects = fs.readFileSync(path.join(root, 'js/battle-effects.ts'), 'utf8');
const motionNames = ['しゃりしゃりスイカバー','抹茶アイス侍','どら焼き職人','ふわふわカステラ','たい焼き忍者','特上たい焼き忍者','はなみ団子三兄弟','三色はなみ団子三兄弟'];
const combos = new Set();
motionNames.forEach((name) => {
  const m = battleEffects.match(new RegExp(`'${name}': \\{([^}]*)\\}`));
  check(`${name} のモーション上書きがある`, !!m);
  if (!m) return;
  const body = m[1];
  ['signatureMotion','flavor','idleStyle','hitStyle','defendStyle','supportStyle','fxShape','fxPattern','fxColor'].forEach((f) => {
    check(`${name} の ${f} が指定されている`, body.includes(f + ':'));
  });
  const combo = ['signatureMotion','flavor','idleStyle','hitStyle','defendStyle','supportStyle','fxPattern']
    .map((f) => (body.match(new RegExp(f + ": '([^']+)'")) || [])[1]).join('|');
  check(`${name} のモーション組み合わせが他と重ならない`, !combos.has(combo));
  combos.add(combo);
  check(`${name} の倒れ方が専用分岐にある`, battleEffects.includes(`defeatName === '${name}'`));
});
check('スイカバーは寝ている素材を起こす(rotX)', models.includes('rotX: Math.PI / 2'));


// 2026/12/19 改名: 旧名はセーブ移行の対応表にだけ残り、新名へ寄せる
[['スイカバーの精', 'しゃりしゃりスイカバー'], ['抹茶アイスの精', '抹茶アイス侍'],
 ['どら焼きぼうや', 'どら焼き職人'], ['カステラぼうや', 'ふわふわカステラ']].forEach(([oldName, newName]) => {
  check(`旧名 ${oldName} の仲間復元対応がある`, saveTs.includes(`'${oldName}': '${newName}'`));
  check(`旧名 ${oldName} の名前記録対応がある`,
    (saveTs.match(new RegExp(`'${oldName}': '${newName}'`, 'g')) || []).length >= 2);
  check(`旧名 怒りの${oldName} の名前記録対応がある`, saveTs.includes(`'怒りの${oldName}': '怒りの${newName}'`));
  check(`旧名 ${oldName} が定義・図鑑・豆知識に残っていない`,
    ![enemyTypes, config, knowledge, lore, models, stomach, freshness, battleEffects].some((t) => t.includes(oldName)));
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
