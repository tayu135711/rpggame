// test_audit_ai_economy_1225.js — リリース前チェック周AI(2026/12/25)
// 経済・店・ツケ・非常食・売却の境界と表示一致(周Q/Mの同系統横展開)。
// 数値・判定強さ・報酬・解放条件・セーブ形式は変えない。
// 1) 店を閉じたら購入/売却/合成の確認も取り消し、閉店後に成立させない。
//    閉店直後はその場に立ったままで入店確認を出し直さない(再会話ループ)。
// 2) 99こ所持とツケ上限が重なったら理由表示を所持上限にそろえる。
// 3) ツケ境界(所持6こ・借金下限-1200・屋台半額8コイン)の実関数。
// 4) 村の装備価格 > 売却価格(転売で儲からない)。
// 5) ゴールド優先・あまい香りの投げなおし非消費・非常食の悪循環案内。
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const shop = read('js/island-shop.ts');
const fusion = read('js/island-fusion.ts');
const village = read('js/village-town.ts');
const stall = read('js/maze-stage14-16.ts');
const stomach = read('js/stomach.ts');
const config = read('js/config.ts');
const css = read('css/style.css');
const pkg = JSON.parse(read('package.json'));

let passed = 0, failed = 0;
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

// --- 1) 閉店後の確認残留・再会話ループ ---
check('どうぐやを閉じたら売却確認を取り消す',
  fnBody(shop, 'closeItemShop').includes("closeConfirmDialog('equip-sell-confirm')"));
check('どうぐや閉店後は入店確認を出し直さない',
  fnBody(shop, 'closeItemShop').includes('shopPromptAnswered = true'));
check('ダイヤショップを閉じたら購入確認を取り消す',
  fnBody(shop, 'closeDiamondShop').includes("closeConfirmDialog('diamond-shop-buy')"));
check('ダイヤショップ閉店後は入店確認を出し直さない',
  fnBody(shop, 'closeDiamondShop').includes('diamondShopPromptAnswered = true'));
check('合成屋を閉じたら合成確認を取り消す',
  fnBody(fusion, 'closeFusionShop').includes("closeConfirmDialog('fusion-execute')"));
check('合成屋閉店後は入店確認を出し直さない',
  fnBody(fusion, 'closeFusionShop').includes('fusionShopPromptAnswered = true'));
// 離れる/はなすで聞き直せる従来経路が残っている
for (const [src, flag] of [[shop, 'shopPromptAnswered'], [shop, 'diamondShopPromptAnswered'], [fusion, 'fusionShopPromptAnswered']]) {
  check(`${flag} は離脱・決定キーで解除される`,
    (src.match(new RegExp(flag + ' = false', 'g')) || []).length >= 2);
}
check('合成確認を開けなかったとき無反応にしない',
  fnBody(fusion, 'executeFusion').includes("showToast('いま 確認中だよ')"));

// --- 2) 99こ上限とツケ上限の理由一致 ---
check('島のきずぐすり説明は99こ所持を上限表示にする',
  shop.includes("potionCount >= SHOP_ITEM_CAP ? ' 上限99こ'"));
{
  const desc = village.slice(village.indexOf('const desc = creditRoom'));
  check('村の説明は所持上限をツケ上限より先に出す',
    desc.indexOf('atCap ?') >= 0 && desc.indexOf('atCap ?') < desc.indexOf('creditExhausted ?'));
  check('村の5こセット上限メッセージは残り個数で伝える',
    village.includes('上限99こまで（あと${Math.max(0, 99 - stockNow.current)}こ）だよ！')
    && !village.includes("vtRenderShop('もう99こ持っているよ！')"));
}
{
  const rows = stall.slice(stall.indexOf('function renderMarketStallModal'));
  check('屋台の説明は所持上限をツケ上限より先に出す',
    rows.indexOf('atCap ?') >= 0 && rows.indexOf('atCap ?') < rows.indexOf('creditExhausted ?'));
  const buy = fnBody(stall, 'buyMarketStallItem');
  check('屋台の購入判定は所持上限がツケ判定より前(課金前停止)',
    buy.indexOf('stockBuy >= 99') >= 0
    && buy.indexOf('stockBuy >= 99') < buy.indexOf('onCredit && !canCredit')
    && buy.indexOf('onCredit && !canCredit') < buy.indexOf('coins -= price'));
}

// --- 3) ツケ境界の実関数 ---
{
  const sandbox = { console, coins: 0, window: {} };
  vm.createContext(sandbox);
  const code = [
    'const POTION_PRICE = 15;',
    'const POTION_CREDIT_HOLD_CAP = 6;',
    'const POTION_CREDIT_DEBT_FLOOR = -1200;',
    fnBody(shop, 'potionCreditRoom'),
  ].join('\n');
  vm.runInContext(transformSync('s.ts', code).code, sandbox);
  const room = sandbox.potionCreditRoom;
  const cases = [
    // [coins, current, price, expected, label]
    [0, 0, 15, 6, '所持0・借金なしは6こまで'],
    [0, 5, 15, 1, '所持5こはあと1こ'],
    [0, 6, 15, 0, '所持6こはツケ不可'],
    [0, 99, 15, 0, '所持99こはツケ不可'],
    [-1185, 0, 15, 1, '購入後ちょうど-1200は可'],
    [-1186, 0, 15, 0, '購入後-1201は不可'],
    [-1200, 0, 15, 0, '借金下限では不可'],
    [-1192, 0, 8, 1, '屋台半額8コインで購入後-1200は可'],
    [-1193, 0, 8, 0, '屋台半額でも下限超過は不可'],
    [-900, 0, 15, 6, '借金-900でも所持上限6こが効く'],
  ];
  for (const [coins, cur, price, expected, label] of cases) {
    sandbox.coins = coins;
    check(`ツケ境界: ${label}`, room(cur, price) === expected,
      `coins=${coins} cur=${cur} price=${price} got=${room(cur, price)}`);
  }
}
// ツケ対象はきずぐすり単品だけ(5こセット・上位薬・蘇生・他商品は対象外)
check('村のツケはきずぐすり単品だけ',
  village.includes("w.key === 'potion' && coins < w.price"));
check('屋台のツケはきずぐすり単品だけ',
  stall.includes("item.id === 'potion' && coins < price")
  && stall.includes("const canCredit = item.id === 'potion'"));
check('島のまとめ買いツケはきずぐすりだけ',
  shop.includes("const pendCredit = pend.id === 'btn-buy-potion'"));

// --- 4) 転売で儲からない(村の装備価格 > 売却価格) ---
{
  const sellStart = config.indexOf('EQUIP_SELL_PRICE_BY_RARITY');
  const sellBlock = config.slice(sellStart, config.indexOf('};', sellStart));
  const sell = {};
  for (const m of sellBlock.matchAll(/^\s+([1-5]):\s*(\d+),/gm)) sell[m[1]] = Number(m[2]);
  const priceLine = village.match(/VILLAGE_EQUIP_PRICE[^=]*=\s*\{([^}]*)\}/)[1];
  const buy = {};
  for (const m of priceLine.matchAll(/([1-5]):\s*(\d+)/g)) buy[m[1]] = Number(m[2]);
  for (const r of [1, 2, 3, 4]) {
    check(`★${r}装備は買値${buy[r]} > 売値${sell[r]}で転売益なし`,
      buy[r] > sell[r], `buy=${buy[r]} sell=${sell[r]}`);
  }
  check('★5装備は村の店に置かない(売値500の転売経路なし)',
    village.includes('星5装備は店に置かない'));
}

// --- 5) 優先順・非消費・非常食案内の表示一致 ---
const diamondList = fnBody(shop, 'renderDiamondShopList');
check('けいけんブースト・ゴールドは先に減ると書く',
  diamondList.includes('ゴールドが先に減る'));
check('もういっかい！ゴールドは先に聞くと書く',
  (diamondList.match(/ゴールドがあるときは先にゴールドを聞く/g) || []).length >= 2);
check('あまい香りは投げなおしで減らないと書く',
  diamondList.includes('もういっかい！の投げなおしでは減らない'));
check('非常食確認は借金で薬ツケも止まる悪循環を案内する',
  stomach.includes('借金が増えると、きずぐすりのツケも上限で買えなくなるよ')
  && stomach.includes('島のクイズや学びの回廊でもコインを稼げるよ'));

check('どうぐや分割後の直下要素は旧2カラムグリッドでも全幅',
  css.includes('#item-shop-list > .shop-split-layout,')
  && css.includes('#item-shop-list > .shop-pager,')
  && css.includes('grid-column: 1 / -1; }'));
check('2カラム行の長い購入ボタンは縮んで折り返し品名を潰さない',
  css.includes('.shop-rows .shop-buy-btn { flex:0 1 auto; min-width:0; min-height:44px; white-space:normal;')
  && css.includes('.shop-rows .shop-item-row > div:first-child { flex:1 1 96px; min-width:84px; }'));
check('横持ちの買う画面はページ送りまでパネル内に収める',
  css.includes('#shop-screen:has(#item-shop-list > .shop-split-layout) .shop-dialogue')
  && css.includes('max-height:calc(100dvh - 76px)'));
check('カテゴリ非表示が2カラム行のflexより強い',
  css.includes('.shop-rows .shop-item-row.shop-category-hidden { display:none; }'));
check('横持ちのカテゴリは2x2でページ送りを押し出さない',
  css.includes('.shop-category-col { display:grid; grid-template-columns:repeat(2,1fr); gap:6px; }'));
check('このテストが npm test に入っている',
  (pkg.scripts.test || '').includes('test/test_audit_ai_economy_1225.js'));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
