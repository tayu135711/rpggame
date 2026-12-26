/*
  周CR: 村の店・屋台・行商の状態遷移 2巡目(セーブ置き換え境界の横展開)
  - 村の店・103屋台を開いたまま(購入確認・値引き交渉中含む)セーブ競合控え
    復元・ファイル読み込みで冒険が置き換わったら、置き換え前の品揃え・価格・
    値引き・確認で置き換え後の冒険の購入/ツケが成立しないか
  - 置き換え後に未解放ステージの村だったら、店を開き直しても買えないか
  - 島のどうぐや(売却確認・個数確認)も同じ境界で畳まれるか(共通範囲のみ)
  - 価格・ツケ上限・購入上限99・解放条件・セーブ形式は不変
  実行方法: node test/test_audit_cr_village_stall_restore_1226.js
*/
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const village = read('js/village-town.ts');
const stall = read('js/maze-stage14-16.ts');
const islandShop = read('js/island-shop.ts');
const save = read('js/save.ts');
const pkg = JSON.parse(read('package.json'));

let passed = 0, failed = 0;
function check(label, ok, detail = '') {
  if (ok) { passed++; console.log(`  [PASS] ${label}`); }
  else { failed++; console.log(`  [FAIL] ${label}${detail ? ` (${detail})` : ''}`); }
}
function fnBody(src, name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) return '';
  let depth = 0; const brace = src.indexOf('{', start);
  for (let i = brace; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) return src.slice(start, i + 1);
  }
  return src.slice(start);
}

console.log('\n[村の店: 開店時の冒険と違うセーブでは買えない]');
function vtCtx(opts = {}) {
  const state = { saves: 0, renders: [], confirm: null, closed: 0 };
  const ware = opts.ware || { key: 'potion', name: 'きずぐすり', price: 15, once: false,
    give() { this.given = (this.given || 0) + 1; } };
  const ctx = {
    window: {
      potionCreditRoom: () => 6,
      openConfirmDialog: (o) => { state.confirm = o; return true; },
      recordStageRunItem: () => {},
    },
    vtShopOpen: true,
    vtShopKind: opts.kind || 'item',
    vtStageNo: 13,
    vtShopTheme: {},
    vtShopOpenedStoryFlags: opts.openedFlags ?? null,
    vtShopBlockedAfterSaveRestore: !!opts.blocked,
    vtCloseShop: () => { state.closed++; ctx.vtShopOpen = false; },
    vtWares: () => [ware],
    vtWareStock: () => null,
    vtRenderShop: (m) => state.renders.push(m || ''),
    openedChestIds: new Set(),
    consumables: { potion: 0 },
    storyFlags: opts.currentFlags ?? {},
    updateCurrencyUI: () => {},
    saveGame: () => { state.saves++; },
    showToast: () => {},
    SFX: { chest: () => {} },
  };
  ctx.coins = opts.coins ?? 1000;
  const loaded = loadActualFunction('js/village-town.ts', 'vtBuy', ctx);
  return { fn: loaded.invoke, state, ctx: loaded.context, ware };
}
{
  const flags = {};
  const c = vtCtx({ openedFlags: flags, currentFlags: flags });
  c.fn('potion');
  check('村: 同じ冒険の開店中は従来どおり買える', c.ctx.coins === 985 && c.ware.given === 1 && c.state.saves === 1);
}
{
  const c = vtCtx({ openedFlags: {}, currentFlags: {}, coins: 0 });
  c.fn('potion');
  check('村: 置き換え後の冒険では購入もツケも成立せず店を畳む',
    c.ctx.coins === 0 && !c.ware.given && c.state.saves === 0 && c.state.closed >= 1,
    `coins=${c.ctx.coins} given=${c.ware.given} closed=${c.state.closed}`);
}
{
  // 高い一度だけの品の確認を開いたまま冒険が置き換わった場合
  const ware = { key: 'best', name: 'とっておき：服', price: 350, once: true,
    give() { this.given = (this.given || 0) + 1; } };
  const flags = {};
  const c = vtCtx({ openedFlags: flags, currentFlags: flags, kind: 'arms', ware });
  c.fn('best');
  check('村: 高い一度だけの品は確認を挟む(回帰)', !!c.state.confirm && c.ctx.coins === 1000);
  c.ctx.storyFlags = {}; // セーブ置き換えで storyFlags の実体が替わる
  c.state.confirm.onYes();
  check('村: 置き換え前の購入確認の「買う」では成立しない',
    c.ctx.coins === 1000 && !ware.given && c.state.saves === 0
    && !c.ctx.openedChestIds.has('vshop:13:best'));
}
{
  const c = vtCtx({ blocked: true });
  c.fn('potion');
  check('村: 置き換え後に未解放ステージの村では買えない',
    c.ctx.coins === 1000 && !c.ware.given && c.state.saves === 0);
}

console.log('\n[村の店: セーブ置き換え時のリセット]');
check('村: リセット関数があり公開されている',
  village.includes('function resetVillageShopForSaveRestore')
  && village.includes('window.resetVillageShopForSaveRestore = resetVillageShopForSaveRestore;'));
{
  const body = fnBody(village, 'resetVillageShopForSaveRestore');
  check('村: リセットで店と購入確認を畳む(vtCloseShop経由)',
    body.includes('vtCloseShop()'));
  check('村: 置き換え後の冒険で未解放の村なら開き直しを止める',
    body.includes('vtShopBlockedAfterSaveRestore = true')
    && body.includes('unlocked'));
  check('村: 開店時に冒険を覚え、場面を作り直したら止めを解く',
    fnBody(village, 'vtOpenShop').includes('vtShopOpenedStoryFlags')
    && fnBody(village, 'buildVillageTown').includes('vtShopBlockedAfterSaveRestore = false'));
  check('村: 止め中は店を開かない',
    fnBody(village, 'vtOpenShop').includes('vtShopBlockedAfterSaveRestore'));
}

console.log('\n[103屋台: 開店時の冒険と違うセーブでは買えない・値引きしない]');
function stallCtx(opts = {}) {
  const state = { saves: 0, renders: 0, toasts: [], closed: 0 };
  const items = [
    { id: 'potion', name: 'きずぐすり', basePrice: () => 15,
      grant() { this.given = (this.given || 0) + 1; return '買った'; } },
  ];
  const ctx = {
    window: {
      showToast: (m) => state.toasts.push(m),
      potionCreditRoom: () => 6,
    },
    marketStallOpen: true,
    marketStallOpenedStoryFlags: opts.openedFlags ?? null,
    closeMarketStallModal: () => { state.closed++; ctx.marketStallOpen = false; },
    MARKET_STALL_ITEMS: items,
    marketStallPrice: (base) => Math.max(1, Math.ceil(base / 2)), // 値引き中
    consumables: { potion: 0 },
    baitCount: 0,
    BAIT_REFILL_AMOUNT: 5,
    storyFlags: opts.currentFlags ?? {},
    renderMarketStallModal: () => { state.renders++; },
    updateCurrencyUI: () => {},
    saveGame: () => { state.saves++; },
    SFX: { coin: () => {} },
  };
  ctx.coins = opts.coins ?? 1000;
  const loaded = loadActualFunction('js/maze-stage14-16.ts', 'buyMarketStallItem', ctx);
  return { fn: loaded.invoke, state, ctx: loaded.context, items };
}
{
  const flags = {};
  const c = stallCtx({ openedFlags: flags, currentFlags: flags });
  c.fn('potion');
  check('屋台: 同じ冒険の値引き中は従来どおり半額で買える',
    c.ctx.coins === 992 && c.items[0].given === 1 && c.state.saves === 1, `coins=${c.ctx.coins}`);
}
{
  const c = stallCtx({ openedFlags: {}, currentFlags: {}, coins: 0 });
  c.fn('potion');
  check('屋台: 置き換え後の冒険では値引き価格でも購入・ツケが成立せず畳む',
    c.ctx.coins === 0 && !c.items[0].given && c.state.saves === 0 && c.state.closed >= 1,
    `coins=${c.ctx.coins} given=${c.items[0].given} closed=${c.state.closed}`);
}
check('屋台: 値引き交渉の開始・回答も冒険の照合を通る',
  fnBody(stall, 'startMarketStallHaggle').includes('marketStallOpenedStoryFlags')
  && fnBody(stall, 'answerMarketStallQuiz').includes('marketStallOpenedStoryFlags'));
check('屋台: 開店時に冒険を覚える',
  fnBody(stall, 'openMarketStallModal').includes('marketStallOpenedStoryFlags'));
check('屋台: 会話中に置き換わったら開店しない',
  fnBody(stall, 'openMarketStallIntro').includes('storyFlags'));

console.log('\n[103屋台: セーブ置き換え時のリセット]');
check('屋台: リセット関数があり公開されている',
  stall.includes('function resetMarketStallForSaveRestore')
  && stall.includes('resetMarketStallForSaveRestore'));
{
  const body = fnBody(stall, 'resetMarketStallForSaveRestore');
  check('屋台: リセットで店を畳み値引き・交渉・クイズを消す',
    body.includes('closeMarketStallModal()')
    && body.includes('marketStallDiscount = false')
    && body.includes('marketStallHaggleUsed = false')
    && body.includes('marketStallQuiz = null'));
  check('屋台: ラッシュ完了の持ち越しも消す(置き換え後の冒険で開店・門を開けない)',
    body.includes('freshMarket103Rush()'));
}

console.log('\n[島のどうぐや: 売却・個数確認も同じ境界で畳む(共通範囲)]');
check('島店: リセット関数があり公開されている',
  islandShop.includes('function resetItemShopForSaveRestore')
  && islandShop.includes('window.resetItemShopForSaveRestore = resetItemShopForSaveRestore;'));
{
  const body = fnBody(islandShop, 'resetItemShopForSaveRestore');
  check('島店: 個数確認を消し、開いていれば閉店経路(売却確認取消つき)を通す',
    body.includes('pendingShopBuy = null') && body.includes('closeItemShop()'));
}

console.log('\n[セーブ置き換え成功時に全店リセットを呼ぶ]');
{
  // 周DC: 畳み処理は共通入口へ集約。復元が共通入口を呼び、その中で
  // 村・屋台・島店のリセットを回廊リセットと同列に呼ぶことを見る。
  const restore = fnBody(save, 'restoreSaveContent');
  const helper = fnBody(save, 'resetTransientStateForSaveReplacement');
  check('save: 村・屋台・島店のリセットを回廊リセットと同列に呼ぶ',
    restore.includes('resetTransientStateForSaveReplacement()')
    && helper.includes('resetVillageShopForSaveRestore')
    && helper.includes('resetMarketStallForSaveRestore')
    && helper.includes('resetItemShopForSaveRestore')
    && helper.indexOf('resetVillageShopForSaveRestore') > helper.indexOf('resetCorridorStateForSaveRestore'));
}

console.log('\n[回帰: 価格・上限・ツケ・解放条件は不変]');
check('村: 99こ上限とツケ判定は従来どおり',
  fnBody(village, 'vtBuy').includes('> 99') && fnBody(village, 'vtBuy').includes('potionCreditRoom'));
check('屋台: 半額値引きと99こ上限は従来どおり',
  stall.includes('Math.ceil(base / 2)') && fnBody(stall, 'buyMarketStallItem').includes('>= 99'));
check('package.json に周CRテストが登録されている',
  pkg.scripts.test.includes('test_audit_cr_village_stall_restore_1226.js'));

console.log(`\n周CR 村の店・屋台セーブ置き換え: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
