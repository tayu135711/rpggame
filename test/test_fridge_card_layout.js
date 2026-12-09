/*
  魚の冷蔵庫カードのはみ出し修正 (2026/12/09 実機指摘) の回帰テスト
  - 数と「ぜんぶ入れる」ボタンは縦に積み、カード内に収まる
  - 「魚の冷蔵庫」の見出しは1行で出す
  - カードの高さは中身に合わせて確保する
  実行方法: node test/test_fridge_card_layout.js
*/
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const dex = read('js/island-dex.ts');
const css = read('css/style.css');
const pkg = JSON.parse(read('package.json'));

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

console.log('[静的チェック]');
check('冷蔵庫の行に専用クラスが付く', /className: 'inventory-row-fridge'/.test(dex));
check('数はspanで出す (ボタンと縦積み)', /<span>\$\{fishSum\.cold\}ひき入り/.test(dex));
check('行クラスが出力に反映される', /r\.className \? ' ' \+ r\.className/.test(dex));
check('冷蔵庫の値は縦積み', /\.inventory-row-fridge \.inventory-row-value \{[^}]*flex-direction: column/.test(css));
check('冷蔵庫カードの高さを確保', /\.inventory-row-fridge \{ min-height: 84px; \}/.test(css));
check('見出しは1行で出す', /\.inventory-row-label > span \{ white-space: nowrap;/.test(css));
check('長い見出しでもカードからはみ出さない (省略記号で受ける)',
  /\.inventory-row-label > span \{[^}]*text-overflow: ellipsis/.test(css));
check('行のボタン高さを抑える', /\.inventory-row-value \.btn \{[^}]*min-height: 40px/.test(css));
check('このテストが npm test に入っている',
  (pkg.scripts.test || '').includes('test/test_fridge_card_layout.js'));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
