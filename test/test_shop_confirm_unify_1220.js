// 2026/12/20 購入確認の統一(監視係判断)の回帰テスト。
// 原則: 確認は取り返しのつかないものだけ1回。それ以外はそろえる。
// - 竿: どうぐやの確認画面1回だけ(二重ダイアログなし)
// - まとめ買い: 個数選択画面が確認を兼ねる
// - 安い単品(えさ・とくせいえさ・家具): 村の店・屋台と同じ即購入
// - ダイヤ・装備売却・船パーツ・島拡張・村の一度だけの高い品・非常食: 確認1回を残す
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let passed = 0, failed = 0;
function check(name, ok, detail = '') {
  if (ok) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name} ${detail}`); }
}
const shop = read('js/island-shop.ts');
check('竿の二重確認ダイアログが無い', !shop.includes('rod-buy-confirm'));
check('竿は確認画面を通る(pendingShopBuy)', shop.includes('pendingShopBuy = { id: el.id') && shop.includes("itemShopScreen = 'confirm'"));
check('竿の確認画面に所持金の変化が出る', shop.includes("pend.id === 'btn-buy-rod'") && shop.includes('所持金 ${coinCount}コイン'));
check('えさ・とくせいえさ・家具は即購入', shop.includes("['btn-buy-bait', 'btn-buy-premium-bait'].includes(el.id)") && shop.includes("el.classList.contains('btn-buy-decoration')") && shop.includes('dispatchShopBuy(el.id);'));
check('ダイヤ購入は確認1回を残す', shop.includes('function confirmDiamondPurchase') && shop.includes("id: 'diamond-shop-buy'"));
check('装備売却は確認1回を残す', shop.includes("id: 'equip-sell-confirm'"));
check('船パーツ購入は確認1回を残す', read('js/ship-parts.ts').includes("id: 'ship-part-buy-confirm'"));
check('村の一度だけの高い品は確認1回を残す', read('js/village-town.ts').includes("id: 'village-buy-confirm'"));
check('非常食(ツケ)は確認1回を残す', read('js/stomach.ts').includes("id: 'emergency-food-buy'"));
check('npm test チェーンに登録されている', read('package.json').includes('node test/test_shop_confirm_unify_1220.js'));
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
