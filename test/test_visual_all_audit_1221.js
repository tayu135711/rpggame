/**
 * test/test_visual_all_audit_1221.js — 全キャラ見た目点検 2026/12/21
 * 進化形sculptの浮く輪・球・棘を外し、梅干しの葉を縮めたことを固定する。
 * 素材そのまま・記号削除の本体は PR #728/#730 側。数値等は不変。
 */
const fs = require('fs'); const path = require('path');
const root = path.join(__dirname, '..');
let passed = 0, failed = 0;
function check(label, ok) { if (ok) { passed++; console.log(`  [PASS] ${label}`); } else { failed++; console.log(`  [FAIL] ${label}`); } }
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
['js/models-stage4-5-sculpt.ts','js/models-stage6-8-sculpt.ts'].forEach((f) =>
  check(`${f} に進化形の浮く飾りwrapがない`, !/wrap\('\w*Evolved'/.test(read(f))));
check('梅干しの葉が小さい', read('js/models-event-wreck.ts').includes('leaf.scale.set(0.85, 0.28, 0.8)'));
check('クラーケン過剰明るさ補正がない', !read('js/models-food-monsters.ts').includes('[1.72, 1.60, 1.52]'));
console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
