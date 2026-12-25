// 2026/12/25 リリース前チェック20周目
const fs = require('fs');
let pass = 0, fail = 0;
function check(name, cond) { if (cond) pass++; else { fail++; console.log('FAIL', name); } }
const party = fs.readFileSync('js/party.ts', 'utf8');
const dex = fs.readFileSync('js/island-dex.ts', 'utf8');
const ex = fs.readFileSync('js/maze-stage10.ts', 'utf8');
check('寸法基準統一4か所', (party.match(/loop20: 本体だけの箱/g) || []).length === 3 && dex.includes('loop20: 本体だけの箱'));
check('EX節目', ex.includes('試練 全制覇') && ex.includes('試練クリア'));
check('トースト上書き回避', ex.includes('5200'));
console.log(`loop20 audit: ${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
