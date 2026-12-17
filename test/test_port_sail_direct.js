// 港から直接出航・ステージ選択は戻るとき用 (2026/12/17 実機指摘)
const fs = require('fs'); const path = require('path');
const root = path.join(__dirname, '..');
const stage = fs.readFileSync(path.join(root, 'js/island-stage.ts'), 'utf8');
const dialog = fs.readFileSync(path.join(root, 'js/confirm-dialog.ts'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
let passed = 0, failed = 0;
function check(name, cond) { if (cond) { passed++; console.log(`  [PASS] ${name}`); } else { failed++; console.log(`  [FAIL] ${name}`); } }
check('港から直接出航できる', stage.includes("yesLabel: '船で出航する'") && stage.includes('(window as any).startSailing();'));
check('ステージ選択は別ボタン', stage.includes("altLabel: 'ステージをえらぶ'"));
check('船が未解放なら従来どおり選択へ', stage.includes('if (!sailingReady)'));
check('確認ダイアログに3つ目のボタン', html.includes('btn-generic-confirm-alt') && dialog.includes('confirmDialogAltCallback'));
check('未解放ステージは一覧に出さない', stage.includes('if (!st.unlocked) return;'));
check('package.json の test に組み込まれている', pkg.scripts.test.includes('test_port_sail_direct.js'));
console.log(`\ntest_port_sail_direct: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
