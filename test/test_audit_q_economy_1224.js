// test_audit_q_economy_1224.js — リリース前チェック周Q(2026/12/24)
// 経済・店・アイテム消費/所持上限/二重消費/表示一致。
// 数値・判定強さ・報酬・解放条件・セーブ形式は変えない。
// 購入で増える消耗品の上限99こ(島のどうぐや表示)を、えさ・とくせいえさ・
// 家具・ダイヤ消耗品・市場の屋台のえさにもそろえる。報酬などの付与は
// 従来どおり上限を超えても消さない(購入だけを止める)。
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const shop = read('js/island-shop.ts');
const village = read('js/village-town.ts');
const stall = read('js/maze-stage14-16.ts');
const pkg = JSON.parse(read('package.json'));

let passed = 0;
let failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}${detail ? ` :: ${detail}` : ''}`); }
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

// --- 購入上限99この共通判定 ---
check('購入上限の共通判定がある', shop.includes('function shopPurchaseCapNote('));
check('上限判定は表示と購入側で同じ関数を使う',
  (shop.match(/shopPurchaseCapNote\(/g) || []).length >= 8);
for (const fn of ['buyBait', 'buyPremiumBait', 'buyDecorationItem',
  'buyCatchInsurance', 'buyCatchInsuranceGold', 'buyExpBoost',
  'buyExpBoostGold', 'buySweetScent']) {
  check(`${fn} は上限を超える購入で課金しない`,
    fnBody(shop, fn).includes('shopPurchaseCapNote('));
}
// 課金より前に上限判定がある(上限で止めたらコイン・ダイヤを引かない)
for (const [fn, charge] of [['buyBait', 'coins -='], ['buyPremiumBait', 'coins -='],
  ['buyDecorationItem', 'coins -='], ['buyCatchInsurance', 'diamonds -='],
  ['buyExpBoost', 'diamonds -='], ['buySweetScent', 'diamonds -=']]) {
  const body = fnBody(shop, fn);
  check(`${fn} は上限判定が課金より前`,
    body.indexOf('shopPurchaseCapNote(') >= 0
    && body.indexOf('shopPurchaseCapNote(') < body.indexOf(charge));
}
// ボタン側も上限で無効化し、理由を出す(押してから初めて分かる形にしない)
check('えさ・とくせいえさのボタンは上限で無効化される',
  shop.includes("shopPurchaseCapNote(baitCount, BAIT_REFILL_AMOUNT)")
  && shop.includes('shopPurchaseCapNote(premiumCount, PREMIUM_BAIT_REFILL_AMOUNT)'));
check('家具のボタンは上限で無効化される',
  shop.includes('shopPurchaseCapNote(owned, 1)'));
check('ダイヤ消耗品のボタンは上限で無効化される',
  shop.includes('shopPurchaseCapNote(expBoostCount,')
  && shop.includes('shopPurchaseCapNote(insuranceCount, 1)')
  && shop.includes('shopPurchaseCapNote(sweetScentCount, 1)'));

// renderPurchaseButton の実関数: 上限メモがあるときは買える残高でも押せない
{
  const sandbox = { console, coins: 9999, diamonds: 999 };
  vm.createContext(sandbox);
  vm.runInContext(transformSync('s.ts', fnBody(shop, 'renderPurchaseButton')).code, sandbox);
  const capped = sandbox.renderPurchaseButton('b1', 10, '10コインで買う', 'coins', '', '上限99こまで（あと2こ）');
  check('上限メモつきボタンは無効化され理由が出る',
    capped.includes('disabled') && capped.includes('上限99こまで（あと2こ）'), capped);
  const normal = sandbox.renderPurchaseButton('b2', 10, '10コインで買う', 'coins');
  check('上限メモなしは従来どおり押せる',
    !normal.includes('disabled') && normal.includes('10コインで買う'), normal);
}

// --- 村の店: 5こセットが上限で買えないとき「99こ持っているよ」は嘘になる ---
check('村の店の上限ラベルは所持数と食い違わない',
  !village.includes("atCap ? '99こ持っているよ'")
  && village.includes('上限99こまで'));

// --- 市場の屋台: えさ5こセットも上限99こ ---
check('市場の屋台のえさも上限99こで止まる',
  stall.includes("item.id === 'bait'")
  && /baitCount \+ BAIT_REFILL_AMOUNT > 99/.test(stall));

// --- ダイヤショップ商品説明のモード例外・優先順 ---
const diamondList = fnBody(shop, 'renderDiamondShopList');
check('けいけんブーストは協力・アリーナ・対戦で減らないと書く',
  diamondList.includes('協力・アリーナ・対戦では減らない'));
check('けいけんブーストはゴールド優先と書く',
  diamondList.includes('ゴールドが残っている間はゴールドが先'));
check('もういっかい！は弁当につめられる戦闘だけと書く',
  diamondList.includes('弁当につめられる戦闘だけ'));
check('もういっかい！はゴールドを先に聞くと書く',
  diamondList.includes('ゴールドがあるときは先にゴールドを聞く'));
check('あまい香りは弁当につめられる戦闘だけと書く',
  (diamondList.match(/弁当につめられる戦闘だけ/g) || []).length >= 2);
check('栄養の余韻装備は協力・対戦で効かないと書く',
  diamondList.includes('栄養の余韻は協力・対戦では効かない'));

check('このテストが npm test に入っている',
  (pkg.scripts.test || '').includes('test/test_audit_q_economy_1224.js'));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
