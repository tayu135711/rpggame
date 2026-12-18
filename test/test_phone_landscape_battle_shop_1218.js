// スマホ横持ち(740x360)戦闘・ショップ下端見切れ修正の回帰テスト (2026/12/18)
const fs = require('fs');
const path = require('path');
const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'style.css'), 'utf8');
let passed = 0, failed = 0;
function check(name, ok) {
  if (ok) { passed++; console.log('  [PASS] ' + name); }
  else { failed++; console.log('  [FAIL] ' + name); }
}
const block = css.slice(css.indexOf('スマホ横持ち点検(740x360)'));
check('横持ち低画面ブロックがある', block.includes('@media (orientation: landscape) and (max-height: 500px)'));
check('戦闘コマンドが画面下端基準で収まる', /body #battle-actions \{ bottom: 6px;/.test(block));
check('村の店が2列で「とじる」まで見える', /#village-shop-modal \.vt-shop-rows \{ display: grid; grid-template-columns: repeat\(2/.test(block));
check('船プレビューが低画面で縮み性能欄が切れない', /#ship-parts-stage \{ min-height: 118px;/.test(block));
check('料理一覧に最低限の高さがある', /#cooking-list \{ min-height: 96px; \}/.test(block));
console.log(`結果: ${passed} passed / ${failed} failed`);
process.exit(failed ? 1 : 0);
