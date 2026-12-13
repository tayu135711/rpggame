// 名前なし点検: キャラ・アイテム・装備・家具・ステージ・技に空欄や「名前なし」が無いこと。
// 会話の地の文(name: '')と未解放・未捕獲の伏せ表示(？？？)は意図的なので対象外。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
let passed = 0, failed = 0;
function check(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? ' => ' + detail : ''}`); }
}
const files = fs.readdirSync(path.join(root, 'js')).filter(f => f.endsWith('.ts'));
let unnamed = [];
let emptyDataName = [];
for (const f of files) {
  const src = fs.readFileSync(path.join(root, 'js', f), 'utf8');
  for (const line of src.split('\n')) { if (line.includes('名前なし') && !line.trim().startsWith('//') && !line.trim().startsWith('*') && !line.trim().startsWith('・')) unnamed.push(`${f}: ${line.trim().slice(0,80)}`); }
  // データ定義らしい行の name: '' (text: を伴わないもの)
  for (const line of src.split('\n')) {
    if (/name:\s*''/.test(line) && !line.includes('text:')) emptyDataName.push(`${f}: ${line.trim().slice(0, 80)}`);
  }
}
check('「名前なし」の文字列が無い', unnamed.length === 0, unnamed.join(','));
check('データ定義に空の名前が無い(地の文を除く)', emptyDataName.length === 0, emptyDataName.join(' / '));
console.log(`\n結果: ${passed} 合格 / ${failed} 失敗`);
process.exit(failed ? 1 : 0);
