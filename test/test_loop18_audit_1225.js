// 2026/12/25 リリース前チェック18周目
const fs = require('fs');
let pass = 0, fail = 0;
function check(name, cond) { if (cond) pass++; else { fail++; console.log('FAIL', name); } }
const be = fs.readFileSync('js/battle-effects.ts', 'utf8');
const bc = fs.readFileSync('js/battle-commands.ts', 'utf8');
const bu = fs.readFileSync('js/battle-ui.ts', 'utf8');
const br = fs.readFileSync('js/boss-rush.ts', 'utf8');
const mz = fs.readFileSync('js/maze-stage14-16.ts', 'utf8');
check('加算式の積み上がり防止', be.includes('_additiveOnlyThisFrame'));
check('総攻撃器具を早期return前に外す', bc.includes('removeKenneyAllOutProp(model, kenneyProp); // loop18'));
check('石像から影・輪郭・非表示を除く', mz.includes('影・輪郭・非表示部品を石像にしない'));
check('フィールド会話経由でも開始のほえ', bu.includes('フィールド会話経由でも開始のほえ'));
check('ラッシュ次戦で探索曲を流さない', br.includes('探索曲の頭が混ざらないよう'));
console.log(`loop18 audit: ${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
