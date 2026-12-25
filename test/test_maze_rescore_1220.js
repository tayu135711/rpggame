// 採点くん不合格(70点)指摘1〜3の対応 (2026/12/20):
// 1. 借金中でもきずぐすりだけ上限つきツケ購入(所持6こ・借金下限-1200)
// 2. 終盤(S12以降)編成門番の明示(ボス級の仲間+回復役。門前警告+村の子供)
// 3. スマホ横持ち740x360で警告文の折り返し修正(文言短縮+ダイアログ幅)
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const shop = read('js/island-shop.ts');
const village = read('js/village-town.ts');
const main = read('js/main.ts');
const css = read('css/style.css');

let passed = 0, failed = 0;
function check(name, ok) {
  if (ok) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}`); }
}

console.log('--- 1. きずぐすり上限つきツケ購入 ---');
check('所持上限は6こ(simの対処あり薬6この水準)', shop.includes('const POTION_CREDIT_HOLD_CAP = 6;'));
check('借金下限は-1200(非常食4回分・観測最大-908から6こ買える)', shop.includes('const POTION_CREDIT_DEBT_FLOOR = -1200;'));
check('きずぐすりの値段は不変(15コイン)', shop.includes('const POTION_PRICE   = 15;'));

// potionCreditRoom の実ロジックを抽出して境界を検証する
const fnSrc = shop.match(/function potionCreditRoom\(current: number, price: number = POTION_PRICE\): number \{[\s\S]*?\n\}/)[0]
  .replace('(current: number, price: number = POTION_PRICE): number', '(current, price = POTION_PRICE)');
function room(coins, current) {
  const POTION_PRICE = 15, POTION_CREDIT_HOLD_CAP = 6, POTION_CREDIT_DEBT_FLOOR = -1200;
  return eval(`${fnSrc}; potionCreditRoom(${current})`);
}
check('借金-908・所持0なら6こ買える(観測した悪循環を断てる)', room(-908, 0) === 6);
check('購入後-998で下限-1200の内側', -908 - 15 * room(-908, 0) === -998);
check('所持6こではツケできない(所持上限)', room(-100, 6) === 0);
check('所持5こならあと1こだけ', room(-100, 5) === 1);
check('借金-1200ではツケできない(借金下限)', room(-1200, 0) === 0);
check('借金-1185ならあと1こだけ', room(-1185, 0) === 1);
check('借金-1190では1こも買えない(下限を割る)', room(-1190, 0) === 0);
check('所持99こではツケできない', room(-100, 99) === 0);

check('ツケは1こも払えないときだけ(払えるときは従来のまとめ買い)',
  shop.includes('if (credit && coins < price) return Math.max(0, Math.min(qty, potionCreditRoom(current)));'));
check('島の店: きずぐすり行だけcredit有効', shop.includes("renderBulkPurchaseButton('btn-buy-potion', POTION_PRICE, potionCount, '', true)"));
check('島の店: 他商品にcreditを付けていない',
  (shop.match(/renderBulkPurchaseButton\([^)]*, true\)/g) || []).length === 1
  && !shop.includes("shopBulkCount(REVIVE_PRICE, current, true)")
  && !shop.includes("shopBulkCount(MP_POTION_PRICE, current, true)"));
check('島の店: ボタンにツケ明示', shop.includes('こ買う（ツケ）'));
check('島の店: 残り上限を明示', shop.includes('ツケあと${potionCreditRoom(potionCount)}こ')
  && shop.includes('（ツケ・買ったあと上限まであと${Math.max(0, creditRoom - count)}こ）'));
check('島の店: 上限到達時の理由表示', shop.includes('ツケは${POTION_CREDIT_HOLD_CAP}こまで持てるよ')
  && shop.includes('ツケの上限だよ'));
check('村の店: きずぐすり単品だけツケ可(5こセット対象外)',
  village.includes("w.key === 'potion' && coins < w.price")
  && !village.includes("w.key === 'potion5' && coins"));
check('村の店: ツケと残り上限を明示', village.includes('（ツケあと${creditRoom}こ）')
  && village.includes('${w.price} コイン（ツケ）'));
check('消耗品は売却できない(売るのは装備だけ=転売益なし)',
  shop.includes('const sellable = playerEquipInventory.filter')
  && !/sell.*consumables|consumables.*sell/i.test(shop));

console.log('--- 2. 終盤編成門番の明示 ---');
check('S12以降だけ編成警告を出す', main.includes('prepStageNo >= 12 && prepStageNo <= 17'));
check('ボス級+回復役の両方なしを1行で伝える', main.includes('👑 ボス級の仲間と 回復役が いない'));
check('ボス級なしは再戦捕獲へ誘導', main.includes('👑 ボス級の仲間が いない（再戦で捕まえよう）'));
check('回復役なしを伝える', main.includes('💚 回復とくぎの仲間が いない'));
check('ボス級判定は既存データ(bodySlam/ボス種判定)', main.includes('f.typeRef.bodySlam')
  && main.includes('isBossSpeciesForCapture'));
check('回復役判定は実技解決を使う', main.includes('getFighterSkillInfo')
  && main.includes('getFighterSecondSkillInfo'));
check('足りていれば出ない(noStrong/noHealerのときだけpush)',
  main.includes('if (noStrong && noHealer)') && main.includes('else if (noStrong)') && main.includes('else if (noHealer)'));
check('村の子供(S12・13)にも明示', village.includes('VILLAGE_CHILD_LATE_PARTY')
  // 2026/12/25 周BF: クリア後の子供セリフにも残すため 2村×前後=4か所
  && (village.match(/VILLAGE_CHILD_LATE_PARTY,/g) || []).length === 4
  && village.includes('再戦で捕まえたボスの仲間と、回復とくぎの子を連れていくと安心だよ'));

console.log('--- 3. スマホ折り返し修正 ---');
check('かび文言を短縮(「る）」だけの折り返し解消)', main.includes('が かびて弱い')
  && !main.includes('かびている（弱くなっている）'));
check('横持ち低高さで確認ダイアログを広げる', css.includes('@media (orientation: landscape) and (max-height: 500px)')
  && css.includes('.confirm-panel--generic { width: min(440px, 92vw); max-width: min(440px, 92vw); padding: 16px 20px; }'));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
