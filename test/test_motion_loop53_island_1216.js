// test_motion_loop53_island_1216.js — モーション点検ループ53 島系統(2026/12/16)の回帰固定
// 1. 図鑑の表示フィルター切替は一覧が二値で替わっていた。
// 2. 店/ダイヤ/料理/ステージ選択のタブ・カテゴリ・個数切替は一覧が二値だった。
// 3. もちものの対象選択の段替えは二値で、戻るとスクロールも先頭へ戻っていた。
// 4. 図鑑台の曲選びは再生中の印が二値で、スクロールも先頭へ戻っていた。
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
const dex = read('js/island-dex.ts');
const shop = read('js/island-shop.ts');
const life = read('js/island-life.ts');
const deco = read('js/island-decoration.ts');
const stage = read('js/island-stage.ts');
const at = css.indexOf('/* loop53島:');
const block = at > 0 ? css.slice(at) : '';

// 1. 図鑑フィルター
{
  check('1 数値: 素の一覧は0msで二値、入りは.18秒',
    block.includes('#dex-grid.just-filtered,')
    && block.includes('animation: field-badge-in .18s ease-out;'));
  check('1 切替時だけ印を付け、開く・詳細から戻るときは付けない',
    dex.includes('function renderDexGrid(justFiltered = false)')
    && dex.includes('renderDexGrid(true);')
    && (dex.match(/renderDexGrid\(\);/g) || []).length === 2
    && dex.includes("dexGridEl.classList.add('just-filtered');"));
}

// 2. タブ・カテゴリ・個数切替
{
  check('2 どうぐや: 購入/売却・カテゴリ・個数は実際に替わったときだけ印',
    shop.includes("const changed = itemShopTab !== 'buy';")
    && shop.includes("const changed = itemShopTab !== 'sell';")
    && shop.includes('const changed = itemShopCategory !== next;')
    && shop.includes('const changed = shopBuyQty !== next;')
    && (shop.match(/renderItemShopList\(undefined, changed\);/g) || []).length === 4
    && shop.includes('if (justSwitched) markShopListSwitched(itemShopListEl);'));
  check('2 ダイヤ: 買う/クイズ/ジャンケンは実際に替わったときだけ印',
    shop.includes("const changed = diamondShopTab !== 'buy';")
    && shop.includes("const changed = diamondShopTab !== 'quiz';")
    && shop.includes("const changed = diamondShopTab !== 'janken';")
    && (shop.match(/renderDiamondShopList\(undefined, changed\);/g) || []).length === 3
    && shop.includes('if (justSwitched) markShopListSwitched(diamondShopListEl);'));
  check('2 料理: つくる/おべんとう切替で印(おべんとう側の早期returnでも漏れない)',
    life.includes('const changed = cookingTab !== tab;')
    && life.includes('renderCookingModal(undefined, changed);')
    && life.includes('if (justStepped) markCookingListStepped(list); // loop53島'));
  check('2 ステージ選択: メイン/イベント切替で印、開くときは付けない',
    stage.includes('function renderStageSelectGrid(justSwitched = false)')
    && (stage.match(/renderStageSelectGrid\(changed\);/g) || []).length === 2
    && (stage.match(/renderStageSelectGrid\(\);/g) || []).length === 2
    && block.includes('#stage-select-grid.just-switched,'));
  check('2 入店・購入・売却では一覧の入りを付けない(買った行はloop52のまま)',
    (shop.match(/renderItemShopList\(\);/g) || []).length === 2
    && shop.includes("renderItemShopList('btn-buy-potion');"));
}

// 3. もちもの段替え
{
  check('3 対象選択へ進む段替えで印を付け、進む前のスクロールを控える',
    dex.includes('inventoryListScrollBeforeTarget = list.scrollTop;')
    && dex.includes("list.classList.add('just-stepped');"));
  check('3 もどる・使用後の戻りで印を付けスクロール位置へ戻す',
    dex.includes('onclick="updateInventoryUI(true)">もどる</button>')
    && dex.includes('updateInventoryUI(true); // loop53島')
    && dex.includes('function updateInventoryUI(justStepped = false)')
    && dex.includes('list.scrollTop = inventoryListScrollBeforeTarget;'));
  check('3 開くときは印を付けない',
    dex.includes('function openInventoryModal() {\n  updateInventoryUI();'));
}

// 4. 図鑑台の曲選び
{
  check('4 数値: 素の行は0msで二値、入りは.25秒',
    block.includes('.dexstand-track-btn.just-changed {')
    && block.includes('animation: field-badge-in .25s ease-out;'));
  check('4 選んだ/止めた行だけ印を付け、スクロール位置を保つ',
    deco.includes('function renderDexStandTracks(justChangedPath?: string | null)')
    && deco.includes("${justChangedPath === track.path ? ' just-changed' : ''}")
    && deco.includes('renderDexStandTracks(track.path);')
    && deco.includes('renderDexStandTracks(stoppedPath);')
    && deco.includes('const prevScrollTop = listEl.scrollTop;')
    && deco.includes('listEl.scrollTop = prevScrollTop;'));
  check('4 開くときは印を付けない',
    deco.includes('renderDexStandTracks();\n  modal.style.display'));
}

// 横展開: reduced / 縦持ち
{
  check('横展開 reducedは静止・縦持ちはpaused(全セレクタ列挙)',
    ['#dex-grid.just-filtered', '#item-shop-list.just-switched',
     '#diamond-shop-list.just-switched', '#inventory-list.just-stepped',
     '#stage-select-grid.just-switched', '.dexstand-track-btn.just-changed']
      .every((sel) => (block.split(sel).length - 1) >= 3)
    && block.includes('@media (prefers-reduced-motion: reduce)')
    && block.includes('animation-play-state: paused !important;'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
