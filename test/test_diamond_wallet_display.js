/*
  所持ダイヤ表示の分かりやすさ (2026/12/09 実機指摘) の回帰テスト
  - 所持ダイヤはタブの上に大きく、アイコン付きで常時表示する (クイズタブでも見える)
  - 一覧をスクロールしても見えるよう上端に張り付く
  - ダイヤ不足のボタンは「あと何こ不足か」まで出す
  - 価格やダイヤの入手方法は変えない
  実行方法: node test/test_diamond_wallet_display.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const shop = read('js/island-shop.ts');
const css = read('css/style.css');
const pkg = JSON.parse(read('package.json'));

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

function fnBody(src, name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) return '';
  let paren = 0, brace = -1;
  for (let i = src.indexOf('(', start); i < src.length; i++) {
    if (src[i] === '(') paren++;
    else if (src[i] === ')') { paren--; if (paren === 0) { brace = src.indexOf('{', i); break; } }
  }
  let depth = 0;
  for (let i = brace; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  return src.slice(start);
}

console.log('[静的チェック]');
const renderFn = fnBody(shop, 'renderDiamondShopList');
check('所持ダイヤの大きな表示がある', renderFn.includes('diamond-wallet-bar') && renderFn.includes('diamond-wallet-count'));
check('ダイヤのアイコン付き', renderFn.includes('diamond-wallet-icon'));
check('タブより前に表示する (両タブで見える)',
  renderFn.indexOf('walletHtml + tabsHtml') >= 0);
check('買うタブ側の小さい帯は無くなった', !renderFn.includes('所持ダイヤ：<strong>'));
check('上端に張り付く (sticky)', /\.diamond-wallet-bar \{[^}]*position: sticky/.test(css));
check('数字が大きい (30px)', /\.diamond-wallet-count \{[^}]*font-size: 30px/.test(css));
check('ダイヤ不足は残り個数まで出す', /あと\$\{price - balance\}こ不足/.test(shop));
check('このテストが npm test に入っている',
  (pkg.scripts.test || '').includes('test/test_diamond_wallet_display.js'));

console.log('\n[ボタン表示シミュレーション]');
const sandbox = { console, coins: 100, diamonds: 7 };
vm.createContext(sandbox);
vm.runInContext(transformSync('s.ts', fnBody(shop, 'renderPurchaseButton')).code, sandbox);
const shortBtn = sandbox.renderPurchaseButton('b1', 20, 'ダイヤ20こで買う', 'diamonds');
check('不足時は「あと13こ不足」', shortBtn.includes('あと13こ不足') && shortBtn.includes('disabled'), shortBtn);
sandbox.diamonds = 25;
const okBtn = sandbox.renderPurchaseButton('b2', 20, 'ダイヤ20こで買う', 'diamonds');
check('買えるときは不足表示なし・押せる', !okBtn.includes('不足') && !okBtn.includes('disabled') && okBtn.includes('shop-buy-btn-affordable'), okBtn);
const coinBtn = sandbox.renderPurchaseButton('b3', 500, '500コインで買う', 'coins');
// 2026/12/14 変更(リリース前点検): コインもダイヤと同じく不足額を出す
check('コイン不足は不足額つき', coinBtn.includes('コイン不足') && /あと\d+コイン不足/.test(coinBtn), coinBtn);

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
