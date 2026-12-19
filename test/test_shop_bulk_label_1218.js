// まとめ買いの表示個数・金額と実購入個数の一致 (2026/12/18 バグ点検)
// 所持上限99こに近いとき・コインが一部しか足りないとき、ボタン表示が
// 選んだ個数そのままだと実際に買える個数とずれる。表示側も買う側と
// 同じ shopBulkCount で個数を決めることを固定する。
const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'island-shop.ts'), 'utf8');
let passed = 0, failed = 0;
function check(name, ok) {
  if (ok) { passed++; console.log('  [PASS] ' + name); }
  else { failed++; console.log('  [FAIL] ' + name); }
}
check('まとめ買い表示が shopBulkCount で個数を決める',
  /function renderBulkPurchaseButton[\s\S]{0,400}const count = shopBulkCount\(unitPrice, current, credit\);/.test(src));
check('表示金額・個数が実購入個数から作られる',
  src.includes('`${unitPrice * count}コインで${count}こ買う`'));
check('選んだ個数そのままの表示が残っていない',
  !/\* shopBuyQty, `\$\{[^`]*shopBuyQty\}こ買う`/.test(src));
for (const id of ['btn-buy-potion', 'btn-buy-mp-potion', 'btn-buy-revive']) {
  check(`${id} がまとめ買い表示を使う`, src.includes(`renderBulkPurchaseButton('${id}'`));
}
check('上位の薬がまとめ買い表示を使う', src.includes('renderBulkPurchaseButton(`btn-buy-${t.key}`'));
check('素材がまとめ買い表示を使う', src.includes('renderBulkPurchaseButton(`btn-buy-material-${item.kind}`'));
check('99こ所持時は押せない表示になる', src.includes("'99こ持っているよ'"));
console.log(`結果: ${passed} passed / ${failed} failed`);
process.exit(failed ? 1 : 0);
