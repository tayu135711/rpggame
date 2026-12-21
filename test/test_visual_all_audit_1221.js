/**
 * test/test_visual_all_audit_1221.js — 全キャラ見た目点検 2026/12/21
 * ライブラリ素材は素材そのまま(記号・色調整を外す)、手組みの浮く記号は外す。
 * 数値・判定・報酬・解放条件・セーブ形式には触らない。
 */
const fs = require('fs'); const path = require('path');
const root = path.join(__dirname, '..');
let passed = 0, failed = 0;
function check(label, ok) { if (ok) { passed++; console.log(`  [PASS] ${label}`); } else { failed++; console.log(`  [FAIL] ${label}`); } }
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const small = read('js/models-name-fix.ts');
const big = read('js/models-name-fix-big.ts');
const food = read('js/models-food-monsters.ts');
// 素材ボス8体に記号・色調整がない
check('素材ボスの記号はフォールバック専用と明記', small.includes('手組みフォールバック姿専用'));
check('クラーケン明るさ補正(真っ赤単色)がない', !food.includes('[1.72, 1.60, 1.52]'));
check('にんじんナイト色補正がない', !food.includes('setRGB(3.2, 2.9, 2.5)'));
// 進化形sculptの浮く輪・球・棘がない
['js/models-stage4-5-sculpt.ts','js/models-stage6-8-sculpt.ts','js/models-stage9-16-sculpt.ts'].forEach((f) =>
  check(`${f} に進化形の浮く飾りwrapがない`, !/wrap\('\w*Evolved'/.test(read(f))));
// 手組みの記号過多を縮めた
check('麹の粒が12個', small.includes('i < 12; i++) { // 2026/12/21'));
check('浮くZzzがない', !big.includes("'zzz'"));
check('かがみもち餅山はフォールバック専用(big側ガードはPR #728)', big.includes("'mochiLower'"));
check('梅干しの葉が小さい', read('js/models-event-wreck.ts').includes('leaf.scale.set(0.85, 0.28, 0.8)'));
// 守るもの
check('抹茶ロールは以前の姿のまま', small.includes("'[0.36, ev ? 0x1e4a22 : 0x2f5a28]'") || small.includes('[0.36, ev ? 0x1e4a22 : 0x2f5a28]'));
check('ピンクの目の保護ガードが残る', small.includes('ダークモンブランのピンクの目'));
console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
