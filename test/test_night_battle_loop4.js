// 夜間バグ探し第4周: 敵6体配置・全体デバフ1回判定・総攻撃代表者・逃走率表示
const fs = require('fs');
const path = require('path');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
let failed = 0;
const check = (name, cond) => { console.log(`${cond ? '[PASS]' : '[FAIL]'} ${name}`); if (!cond) failed++; };
const scene = read('js/battle-scene.ts');
const ui = read('js/battle-ui.ts');
const bc = read('js/battle-commands.ts');
check('敵5体は2列5位置', scene.includes('if (count === 5)'));
check('敵6体以上も全員分の位置', scene.includes('for (let i = 0; i < count; i++)'));
check('全体デバフは対象ごと1回判定を共有', bc.includes('debuffHitByTarget') && (bc.match(/debuffHitFor\(target\)/g) || []).length >= 4);
check('総攻撃は代表者が倒れても生存参加者で実行', ui.includes('allOutAlive') && bc.includes('allOutParticipants: fightersToAct'));
check('総攻撃実行時に行動不能参加者を除く', bc.includes('fighters = fighters.filter(f => canJoinAllOut(f))'));
check('逃走成功率をボタン内にも出す', ui.includes('にげる 約${fleePct}%'));
if (failed) { console.error(`結果: ${failed} 件失敗`); process.exit(1); }
console.log('全て合格');
