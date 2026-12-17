/*
  Mint素材(CC0)の仲間・敵モデル置き換え (2026/12/13) の回帰テスト
  - 新規種は足さず、既存キャラの見た目だけを置き換える(図鑑・セーブ互換を壊さない)
  - 目・口を付けてモンスターらしくする。手足は付けない
  - 読み込みが間に合わない・失敗したときは手組みモデルに戻る(戦闘中に差し替えない)
  - クレジット表記(ゲーム内・README・LICENSES.md)
  - GLB本体はプリキャッシュに入れない(実行時キャッシュ)
  実行方法: node test/test_mint_monsters.js
*/
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const models = read('js/models-mint-monsters.ts');
const enemyTypes = read('js/models-enemy-types.ts');
const ending = read('js/ending.ts');
const indexHtml = read('index.html');
const readme = read('README.md');
const publicReadme = read('public/README.md');
const licenses = read('LICENSES.md');
const sw = read('sw.js');
const srcMain = read('src/main.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

console.log('== Mint素材モデル ==');

// --- 1. 置き換え表(既存キャラのみ) ---
const expected = [
  ['期限切れ卵兵', 'egg', null],
  ['バースデーケーキ王', 'cheesecake', 'cheesecake'],
  ['くるくるクロワッサン', 'croissant', 'croissant'],
  // 2026/12/17: マスクメロン将軍はアボカド素材姿が名前と合わず対応付けを外し、
  // 手組みの網目メロンへ戻したため、置き換え表には無い。
];
expected.forEach(([name, build, evolved]) => {
  check(`${name} が置き換え表にある`, models.includes(`'${name}':`));
  check(`${name} の素材キー ${build} がある`, models.includes(`build: '${build}'`));
  if (evolved) check(`${name} の進化形素材キー ${evolved} がある`, models.includes(`evolvedBuild: '${evolved}'`));
  check(`${name} は既存のENEMY_TYPESにある`, enemyTypes.includes(`name: '${name}'`));
});

// --- 2. 素材ファイル(GLB・静止モデル) ---
const defs = [...models.matchAll(/(\w+):\s*\{\s*url: '([^']+)',\s*height: [\d.]+/g)];
check('素材定義が4体ある', defs.length === 4, String(defs.length));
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

// --- 3. 目・口・手足なし ---
check('目を作る', models.includes('function makeMintEye') && models.includes('userData.mintEye = true'));
check('口を作る', models.includes('function makeMintMouth') && models.includes('userData.mintMouth = true'));
check('4体すべてに顔を付ける',
  ["key === 'egg'", "key === 'cheesecake'", "key === 'croissant'", "key === 'avocado'"]
    .every((s) => models.includes(s)));
check('まばたきできる', models.includes('g.userData.setBlink ='));
check('手足の自動追加を防ぐ', models.includes('g.userData.armL = dummy();') && models.includes('g.userData.legL = dummy();'));

// --- 4. 先読み・戻し(戦闘中に差し替えない) ---
check('読み込み前は null を返して手組みモデルに任せる',
  models.includes('if (!slot || !slot.scene) {') && models.includes('return null;'));
check('生成関数が手組みモデルへ戻る形になっている',
  // 2026/12/16 追随: 戻り値に assetFallbackPending の目印を付ける形へ変わった。
  models.includes('const fallback = original.apply(this, args);')
  && models.includes("fallback.userData.assetFallbackPending = 'mint:' + key"));
check('読み込み失敗を記録して再試行で壊れない', models.includes('slot.failed = true'));
check('材質を個体ごとに複製する', models.includes('o.material.clone()'));
check('輪郭線を付けない(素材の細部を潰さない)', models.includes('o.userData.skipCharacterPolish = true;'));
check('読み込み順: enemy-types の後に models-mint-monsters(index.html)',
  indexHtml.indexOf('js/models-enemy-types.ts') < indexHtml.indexOf('js/models-mint-monsters.ts'));
check('読み込み順: enemy-types の後に models-mint-monsters(src/main.ts)',
  srcMain.indexOf('js/models-enemy-types.ts') < srcMain.indexOf('js/models-mint-monsters.ts'));

// --- 5. クレジット ---
const CREDIT = '3D models by Mint (CC0)';
check('スタッフロールにクレジットがある', ending.includes(CREDIT));
check('あそびかたにクレジットがある', indexHtml.includes(CREDIT));
check('READMEに出典1行(modifiedつき)がある', readme.includes(CREDIT) && readme.includes('modified'));
check('公開用READMEに出典1行(modifiedつき)がある', publicReadme.includes(CREDIT) && publicReadme.includes('modified'));
check('LICENSES.mdに作者がある', licenses.includes('作者：Mint'));
check('LICENSES.mdにライセンス(CC0 1.0)がある', licenses.includes('CC0 1.0'));
check('LICENSES.mdに入手元URLがある', licenses.includes('https://mint.gg/free-3d-models/category/food'));
check('LICENSES.mdに確認日(2026-12-13)がある', licenses.includes('2026-12-13'));

 // --- 6. Service Worker ---
check('sw.jsプリキャッシュに models-mint-monsters.js がある', sw.includes("'./js/models-mint-monsters.js'"));
check('GLB本体はプリキャッシュに入れていない(実行時キャッシュ)',
  !sw.includes('models/mint/egg.glb') && !sw.includes('models/mint/avocado.glb'));

// --- 7. フォールバックの手足(2026/12/14 夜間点検) ---
const wreck = read('js/models-event-wreck.ts');
check('手組みフォールバックもダミー手足を登録して自動追加を防ぐ',
  wreck.includes('g.userData.armL = dummy();') && wreck.includes('g.userData.legR = dummy();'));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
