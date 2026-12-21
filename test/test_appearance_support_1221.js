/**
 * test/test_appearance_support_1221.js — 全キャラ見た目点検の支援 2026/12/21
 * 進化形 sculpt の浮く輪・棘・玉と、カニ衛兵の目が甲羅に埋もれる件を固定する。
 * 数値・判定・報酬・解放条件・セーブ形式には触らない。
 * 実行方法: node test/test_appearance_support_1221.js
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
let passed = 0, failed = 0;
function check(label, ok, detail) {
  if (ok) { passed++; console.log(`  [PASS] ${label}`); }
  else { failed++; console.log(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); }
}
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const sculpt = read('js/models-stage9-16-sculpt.ts');
const stage9 = read('js/models-stage9.ts');

console.log('== 進化形の浮く記号を外す ==');
['buildCrabGuardOneEvolved', 'buildCrabGuardTwoEvolved', 'buildCrabGuardThreeEvolved',
 'buildCrabLordEvolved', 'buildChestnutRiderBossEvolved'].forEach((name) => {
  check(`${name} の sculpt 追加なし`, sculpt.includes(`wrap('${name}', () => {})`));
});
check('浮く輪の半径0.72/1.02が残っていない', !/ring\(g,0x[0-9a-f]+,\[0,0\.(88|91|95|65),0\],0\.7/.test(sculpt) && !sculpt.includes('ring(g,0xffd77b,[0,1.02,0],1.02'));

console.log('== カニ衛兵の目 ==');
check('目が甲羅の前・上に出ている(3体)', (stage9.match(/eye\.position\.set\(ex, 0\.76, 0\.48\)/g) || []).length === 3);
check('目が少し大きい(3体)', (stage9.match(/SphereGeometry\(0\.065, 8, 8\), eyeMat/g) || []).length === 3);

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
