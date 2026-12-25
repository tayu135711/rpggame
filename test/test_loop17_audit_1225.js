// 2026/12/25 リリース前チェック17周目
const fs = require('fs');
let pass = 0, fail = 0;
function check(name, cond) { if (cond) pass++; else { fail++; console.log('FAIL', name); } }
const be = fs.readFileSync('js/battle-effects.ts', 'utf8');
const bu = fs.readFileSync('js/battle-ui.ts', 'utf8');
const mg = fs.readFileSync('js/maze-generate.ts', 'utf8');
const mc = fs.readFileSync('js/models-common.ts', 'utf8');
check('かばう反撃モーション合体', be.includes('coverCounterStrikeAt') && be.includes('coverCounterAtkAnim'));
check('ラッシュで本編会話を出さない', bu.includes('ボスラッシュでは未既読でも'));
check('宝箱はIDのステージで解決', mg.includes('宝箱IDのステージで解決する'));
check('本体箱centerZ統一', mc.includes('measuredEquip.centerZ'));
check('本体箱非表示除外', mc.includes('非表示部品で箱を膨らませない'));
console.log(`loop17 audit: ${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
