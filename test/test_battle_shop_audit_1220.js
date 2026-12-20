const fs=require('fs'),path=require('path');const root=path.join(__dirname,'..');
let p=0,f=0;const check=(l,ok)=>{ok?p++:f++;console.log(`  [${ok?'PASS':'FAIL'}] ${l}`)};
const read=x=>fs.readFileSync(path.join(root,x),'utf8');
const ui=read('js/battle-ui.ts'),cmd=read('js/battle-commands.ts');
// updateCommandUI が自動行動ガードを上書きしない
const upd=ui.slice(ui.indexOf('function updateCommandUI'));
check('もどる自動行動ガード維持',upd.includes('autoLast')&&upd.includes('自動行動は不可'));
check('栄養総攻撃協力理由',ui.includes("isCoopBattle() ? '協力バトルでは つかえないよ'"));
check('弁当aria理由',ui.includes("btnCapture.setAttribute('aria-label'"));
check('とくぎaria理由',ui.includes("btnSkill.setAttribute('aria-label'"));
check('きずぐすり理由表示',cmd.includes("consumables.potion <= 0 ? 'もっていないよ'"));
check('ふっかつ理由表示',cmd.includes("consumables.revive <= 0 ? 'もっていないよ'"));
check('MPくすり理由表示',cmd.includes("consumables.mpPotion <= 0 ? 'もっていないよ'"));
console.log(`\n${p} passed, ${f} failed`);process.exit(f?1:0);
