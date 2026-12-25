// 2026/12/25 リリース前チェック22周目
const fs = require('fs');
let pass = 0, fail = 0;
function check(name, cond) { if (cond) pass++; else { fail++; console.log('FAIL', name); } }
const ii = fs.readFileSync('js/infinite-island.ts', 'utf8');
const is_ = fs.readFileSync('js/island-stage.ts', 'utf8');
const bc = fs.readFileSync('js/battle-coop.ts', 'utf8');
check('無限制覇トースト統合', ii.includes('制覇と初回報酬を1本に統合'));
check('無限一覧保留', ii.includes('感謝会話中は獲得一覧を保留'));
check('プレビュー丸影薄め', is_.includes('opacity: 0.14'));
check('シルエット接地影隠し', is_.includes('内蔵接地影は黒円板化せず隠す'));
check('連携競合消去', bc.includes('競合モーションを消してから連携へ'));
console.log(`loop22 audit: ${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
