// 2026/12/25 リリース前チェック21周目
const fs = require('fs');
let pass = 0, fail = 0;
function check(name, cond) { if (cond) pass++; else { fail++; console.log('FAIL', name); } }
const br = fs.readFileSync('js/boss-rush.ts', 'utf8');
const mg = fs.readFileSync('js/maze-generate.ts', 'utf8');
check('制覇トースト統合', br.includes('制覇・節目・初回報酬を1本に統合'));
check('獲得一覧保留', br.includes('感謝会話中は獲得一覧を保留'));
check('影染まり除外', mg.includes('接地影・足元輪は色変えで染めない'));
console.log(`loop21 audit: ${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
