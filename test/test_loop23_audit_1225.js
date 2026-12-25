// 2026/12/25 リリース前チェック23周目
const fs = require('fs');
let pass = 0, fail = 0;
function check(name, cond) { if (cond) pass++; else { fail++; console.log('FAIL', name); } }
const party = fs.readFileSync('js/party.ts', 'utf8');
check('トースト順送り', party.includes('同時発火した案内を順送りにする') && party.includes('toastState.queue.shift()'));
check('suspense即時', party.includes('!opts.suspense'));
console.log(`loop23 audit: ${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
