// 2026/12/25 リリース前チェック16周目
const fs = require('fs');
let pass = 0, fail = 0;
function check(name, cond) { if (cond) pass++; else { fail++; console.log('FAIL', name); } }
const isl = fs.readFileSync('js/island-stage.ts', 'utf8');
const bc = fs.readFileSync('js/battle-commands.ts', 'utf8');
const bu = fs.readFileSync('js/battle-ui.ts', 'utf8');
const be = fs.readFileSync('js/battle-effects.ts', 'utf8');
check('シルエット不透明化', isl.includes('transparent: false,') && isl.includes('opacity: 1,'));
check('ボス勝利BGM保持フラグ', bc.includes('__bossVictoryBgmHold = true'));
check('復帰でボス曲へ戻さない', bu.includes('__bossVictoryBgmHold = false; return;'));
check('入場中は受け側反応を遅らせる', be.includes('入場中は反応を重ねず'));
check('勝利開始で残留を消す', bu.includes('delete m.userData.coverAnim'));
check('勝利で定位置へ寄せる', be.includes('振り返り280msの間に定位置へ寄せる'));
check('協力捕獲防御', bc.includes('window.isCoopBattle()') && bc.includes('isMukimukiChallenge'));
check('プレビューカメラ共通・向き正面', isl.includes('camera.position.set(1.05, 1.3, 4.35)') && isl.includes('bossModel.rotation.y = 0.22'));
console.log(`loop16 audit: ${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
