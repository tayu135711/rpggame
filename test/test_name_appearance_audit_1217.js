/**
 * test/test_name_appearance_audit_1217.js — 見た目と名前の一致点検 (2026/12/17)
 * 全87種+進化44種を撮影して目視点検し、確実な食い違いを直した分の固定。
 * 実行方法: node test/test_name_appearance_audit_1217.js
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

const stage23 = read('js/models-stage2-3.ts');
const stage6 = read('js/models-stage6.ts');
const sculpt = read('js/models-stage6-8-sculpt.ts');
const checkPage = read('character-check.html');
const enemyTypes = read('js/models-enemy-types.ts');

// 進化名と色の一致
check('マスカット妖精トリオは黄緑へ寄せる', stage23.includes('0x9fd66a') && stage23.includes('buildGrapeFairyTrioEvolved'));
check('金いくらの大群は金色へ寄せる', stage6.includes('0xffc93a') && stage6.includes('buildIkuraSwarmEvolved'));
check('大とろにぎり坊やは淡いピンクへ寄せる', stage6.includes('0xf7b8c4') && stage6.includes('buildSakeNigiriKidEvolved'));
check('さけにぎりの葉が切り身を隠さない', sculpt.includes('0.74, -0.14, 0.17'));

// 確認ページが現行モデル全部を読める順になっている
for (const name of ['EffectComposer', 'models-dragon-glb', 'models-stone-golem', 'models-drowned-behemoth', 'models-food-monsters', 'models-mint-monsters']) {
  check(`character-check が ${name} を読む`, checkPage.includes(name));
}
check('character-check の順序: dragon/golem/behemoth → enemy-types → food/mint',
  checkPage.indexOf('models-dragon-glb') < checkPage.indexOf('models-enemy-types') &&
  checkPage.indexOf('models-stone-golem') < checkPage.indexOf('models-enemy-types') &&
  checkPage.indexOf('models-drowned-behemoth') < checkPage.indexOf('models-enemy-types') &&
  checkPage.indexOf('models-enemy-types') < checkPage.indexOf('models-food-monsters') &&
  checkPage.indexOf('models-food-monsters') < checkPage.indexOf('models-mint-monsters'));

// 総数の固定(点検範囲)
const species = (enemyTypes.match(/\{\s*name:/g) || []).length;
const evolved = (enemyTypes.match(/evolvedName:/g) || []).length;
check(`点検範囲は102種+進化52種 (実際 ${species}+${evolved})`, species === 102 && evolved === 52);

// 境界: ダークモンブランの目はピンク
const stage1416 = read('js/models-stage14-16.ts');
check('ダークモンブランのピンク 0xff5c8a が残っている', stage1416.includes('0xff5c8a'));

console.log(`見た目と名前の点検テスト: ${failed ? failed + ' failed' : 'all passed'}`);
process.exitCode = failed ? 1 : 0;
