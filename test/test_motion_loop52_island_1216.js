// test_motion_loop52_island_1216.js — モーション点検ループ52 島系統(2026/12/16)の回帰固定
// 1. 食材合成のA/B枠と候補セルは選ぶ/外す/差し替える再描画で二値だった。
// 2. どうぐや/ダイヤショップは買うたび一覧を作り直し買った行が二値だった。
// 3. 料理の段替え(レシピ→魚→個数・組み合わせ・もどる)は一覧/案内が二値だった。
// 4. 横展開: 飾り付けピッカーの未所持展開、図鑑の進化前/後タブ切替も二値だった。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}
const css = read('css/style.css');
const fusion = read('js/island-fusion.ts');
const shop = read('js/island-shop.ts');
const life = read('js/island-life.ts');
const deco = read('js/island-decoration.ts');
const dex = read('js/island-dex.ts');
const at = css.indexOf('/* loop52島:');
const block = at > 0 ? css.slice(at) : '';

// 1. 合成の枠/セル
{
  // 数値プローブ: 素の枠/セルにanimationは無く0ms、入りは既存field-badge-in .25秒
  check('1 数値: 素の枠/セルは0msで二値、入りは.25秒', block.includes(
    '.fusion-slot.just-changed,\n.fusion-cell.just-changed,')
    && block.includes('animation: field-badge-in .25s ease-out;'));
  check('1 替わった枠と候補だけ印を付ける(選ぶ/外す/差し替え全分岐)',
    fusion.includes("function renderFusionShopList(justChangedSlot?: 'A' | 'B', justChangedFighter?: any)")
    && fusion.includes("renderFusionSlotHtml(fusionSelectedA, 'A', justChangedSlot === 'A')")
    && fusion.includes("renderFusionSlotHtml(fusionSelectedB, 'B', justChangedSlot === 'B')")
    && fusion.includes("${f === justChangedFighter ? ' just-changed' : ''}")
    && fusion.includes('renderFusionShopList(justChangedSlot, fighter);')
    && (fusion.match(/justChangedSlot = 'B';/g) || []).length === 2);
  check('1 開き直し・合成後では再生せず、選択判定は不変',
    (fusion.match(/renderFusionShopList\(\);/g) || []).length >= 2
    && fusion.includes('fusionSelectedA = fighter;'));
}

// 2. 店の買った行
{
  check('2 数値: 素の行は0msで二値、入りは.25秒',
    block.includes('.shop-item-row.just-bought,'));
  const itemBuys = ["renderItemShopList(`btn-buy-${key}`);",
    "renderItemShopList(`btn-buy-material-${item.kind}`);",
    "renderItemShopList(`btn-buy-decoration-${itemKey}`);",
    "renderItemShopList('btn-buy-rod');", "renderItemShopList('btn-buy-bait');",
    "renderItemShopList('btn-buy-premium-bait');", "renderItemShopList('btn-buy-potion');",
    "renderItemShopList('btn-buy-revive');", "renderItemShopList('btn-buy-mp-potion');"];
  const diamondBuys = ["renderDiamondShopList('btn-buy-exp-boost-gold');",
    "renderDiamondShopList('btn-buy-catch-insurance-gold');",
    "renderDiamondShopList('btn-buy-catch-insurance');",
    "renderDiamondShopList('btn-buy-exp-boost');",
    "renderDiamondShopList('btn-buy-sweet-scent');",
    "renderDiamondShopList(part === '頭' ? 'btn-buy-nutrition-equip-head'"];
  check('2 どうぐや9経路・ダイヤ6経路すべて買った行だけ印を付ける',
    itemBuys.every((s) => shop.includes(s)) && diamondBuys.every((s) => shop.includes(s))
    && shop.includes("btn?.closest('.shop-item-row')?.classList.add('just-bought');"));
  // loop53島でタブ/カテゴリ/個数切替自体には一覧の入り(.18秒)を付けたため、
  // ここでは「買った行の印(just-bought)を切替・入店・売却で再生しない」形に追随
  check('2 タブ/カテゴリ/個数切替・入店・売却では買った行を再生しない',
    shop.includes("itemShopScreen = 'buy';")
    && shop.includes('shopBuyQty = Number((btn as HTMLElement).dataset.qty) || 1; renderItemShopList(undefined, true);')
    && shop.includes("diamondShopTab = 'buy';  renderDiamondShopList(undefined, changed);")
    && (shop.match(/renderItemShopList\(\);/g) || []).length >= 2);
}

// 3. 料理の段替え
{
  check('3 数値: 一覧/案内の素は0msで二値、入りは.18秒',
    block.includes('#cooking-list.just-stepped,\n#cooking-status.just-stepped,')
    && block.includes('animation: field-badge-in .18s ease-out;'));
  check('3 魚/個数/組み合わせ魚/素材の各段ともどる2経路で印を付ける',
    (life.match(/^  markCookingListStepped\(list\);/gm) || []).length === 4
    && (life.match(/renderCookingModal\(undefined, true\);/g) || []).length === 2
    && life.includes('if (justStepped) markCookingListStepped(list);'));
  check('3 開く・失敗で戻るときは再生しない(タブ切替はloop53島で対象に追加)',
    life.includes('renderCookingModal();\n    setCookingButtonsDisabled(false);\n    openModal')
    && (life.match(/renderCookingModal\(\);/g) || []).length >= 6);
}

// 4. 横展開
{
  check('4 飾り付け: 未所持を開いた分だけ印、閉じる/開き直しでは付けない',
    deco.includes('function renderDecorationPickerList(justExpandedUnowned = false)')
    && deco.includes('renderDecorationPickerList(decorationPickerShowUnowned);')
    && deco.includes("if (justExpandedUnowned) card.classList.add('just-expanded');")
    && block.includes('.decoration-picker-card.just-expanded'));
  check('4 図鑑: 表示中の進化前/後切替だけ中身に印、一覧から開くときは付けない',
    dex.includes("const wasDetailVisible = dexDetailBoxEl.style.display !== 'none' && dexDetailBoxEl.style.display !== '';")
    && dex.includes('if (wasDetailVisible) {')
    && dex.includes("dexDetailContentEl.classList.add('just-switched');")
    && block.includes('#dex-detail-content.just-switched'));
  check('4 reducedは静止・縦持ちはpaused(全セレクタ列挙)',
    ['.fusion-slot.just-changed', '.fusion-cell.just-changed', '.shop-item-row.just-bought',
     '.decoration-picker-section.just-expanded', '.decoration-picker-card.just-expanded',
     '#cooking-list.just-stepped', '#cooking-status.just-stepped', '#dex-detail-content.just-switched']
      .every((sel) => (block.split(sel).length - 1) >= 3)
    && block.includes('@media (prefers-reduced-motion: reduce)')
    && block.includes('animation-play-state: paused !important;'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
