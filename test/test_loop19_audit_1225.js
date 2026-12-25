// 2026/12/25 リリース前チェック19周目
const fs = require('fs');
let pass = 0, fail = 0;
function check(name, cond) { if (cond) pass++; else { fail++; console.log('FAIL', name); } }
const be = fs.readFileSync('js/battle-effects.ts', 'utf8');
const mc = fs.readFileSync('js/models-common.ts', 'utf8');
const mt = fs.readFileSync('js/models-trainer.ts', 'utf8');
const cb = fs.readFileSync('js/coop-battle.ts', 'utf8');
check('ため解放で構えを控える', be.includes('解放時に構え姿勢を控え'));
check('addOutline印', mc.includes("outline.userData.characterOutline = true"));
check('影円盤の印7か所以上', (mt.match(/isGroundShadow = true/g) || []).length >= 7);
check('協力勝利音', cb.includes('協力勝利でも勝利音を鳴らす'));
console.log(`loop19 audit: ${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
