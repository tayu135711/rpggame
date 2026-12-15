const fs = require('fs');
const path = require('path');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
let failed = 0;
const check = (name, cond) => { console.log(`${cond ? '[PASS]' : '[FAIL]'} ${name}`); if (!cond) failed++; };
check('協力まねる表示をホスト記録へ同期', read('js/coop-battle.ts').includes('bs.lastEnemySkill = (state as any).lastEnemySkill'));
check('アリーナリタイアは実行時にも結果確定を再確認', (read('js/battle-ui.ts').match(/isArenaResultDecided/g) || []).length >= 2);
if (failed) process.exit(1);
console.log('全て合格');
