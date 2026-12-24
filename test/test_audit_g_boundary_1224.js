// test_audit_g_boundary_1224.js — 規律全体チェック周G(2026/12/24)
// 境界値・上限: 桜餅の二重加入(ボックス在籍時)と、
// 「旅人の守り」文字列IDによる再読み込み消失の修正を確認する。
// 数値・判定・報酬・解放条件・セーブ形式は変えない。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let passed = 0, failed = 0;
function check(name, ok) {
  if (ok) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}`); }
}
const party = read('js/party.ts');
check('桜餅加入はボックス在籍も確認する', party.includes('box.some(f => f.isSweetPotatoAlly)'));
const eventStage = read('js/event-stage.ts');
check('旅人の守りの付与IDは数値', eventStage.includes('id: Date.now() + Math.random(),'));
check('旅人の守りの文字列ID付与が残っていない', !eventStage.includes("'equip-traveler-charm-' + Date.now()"));
const save = read('js/save.ts');
check('旧セーブの文字列ID旅人の守りを救済する', save.includes("startsWith('equip-traveler-charm-')"));
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
