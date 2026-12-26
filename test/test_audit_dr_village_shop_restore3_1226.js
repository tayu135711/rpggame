/*
  周DR: 村の店・屋台・行商の状態遷移 3巡目(セーブ置き換え境界+終了後復帰)
  - 島のどうぐや入店確認(item-shop)が置き換えで畳まれるか(ダイヤ周CTと統一)
  - 未解放の冒険では入店確認・入店自体が開かないか(ダイヤ周DMと統一)
  - 屋台ラッシュ開始会話の終了コールバックが置き換え後の冒険で始まらないか
    (買い物屋台の声かけ周CRと統一)
  - ラッシュ中の応対・値引き交渉クイズ回答が置き換え後の冒険で成立しないか
  - 価格・報酬・解放条件・セーブ形式は不変。既知判断待ち(島道具屋購入関数
    自体の開店ガード・残留ボタン焦点購入、屋台スクロール等)は触らない
  実行方法: node test/test_audit_dr_village_shop_restore3_1226.js
*/
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const islandShop = read('js/island-shop.ts');
const stall = read('js/maze-stage14-16.ts');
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

console.log('\n[島のどうぐや: 入店確認の畳み・未解放ガード]');
{
  const closed = [];
  const ctx = {
    pendingShopBuy: { id: 'x' },
    shopScreenEl: { style: { display: 'none' } },
    closeConfirmDialog: (id) => closed.push(id),
    closeItemShop: () => closed.push('closeItemShop'),
    window: {},
  };
  const loaded = loadActualFunction('js/island-shop.ts', 'resetItemShopForSaveRestore', ctx);
  loaded.invoke();
  check('置き換えで入店確認(item-shop)も畳む', closed.includes('item-shop'), closed.join(','));
  check('置き換えで売却確認も畳む(回帰)', closed.includes('equip-sell-confirm'), closed.join(','));
  check('個数確認の保留を捨てる(回帰)', loaded.context.pendingShopBuy === null);
}
{
  // 店が開いている場合も入店確認は畳む
  const closed = [];
  const ctx = {
    pendingShopBuy: null,
    shopScreenEl: { style: { display: 'block' } },
    closeConfirmDialog: (id) => closed.push(id),
    closeItemShop: () => closed.push('closeItemShop'),
    window: {},
  };
  loadActualFunction('js/island-shop.ts', 'resetItemShopForSaveRestore', ctx).invoke();
  check('開店中でも入店確認を畳んでから閉店経路を通す',
    closed.includes('item-shop') && closed.includes('closeItemShop'), closed.join(','));
}
{
  let confirms = 0;
  const ctx = {
    isItemShopUnlocked: () => false,
    openConfirmDialog: () => { confirms++; },
    openItemShop: () => {},
    shopPromptAnswered: false,
  };
  loadActualFunction('js/island-shop.ts', 'showShopConfirm', ctx).invoke();
  check('未解放では入店確認を開かない', confirms === 0, `confirms=${confirms}`);
  ctx.isItemShopUnlocked = () => true;
  loadActualFunction('js/island-shop.ts', 'showShopConfirm', ctx).invoke();
  check('解放済みでは従来どおり入店確認を開く', confirms === 1, `confirms=${confirms}`);
}
check('入店関数自体も未解放では開かない(残留経路の二重ガード)',
  /function openItemShop\(\) \{[^}]*isItemShopUnlocked/.test(islandShop)
  || fnBody(islandShop, 'openItemShop').slice(0, 600).includes('isItemShopUnlocked'));

console.log('\n[屋台ラッシュ: 開始会話・応対の置き換え境界]');
{
  const flags = {};
  let dialogueCb = null; let begun = 0;
  const ctx = {
    market103Rush: { state: 'idle' },
    storyFlags: flags,
    currentStageNo: 103,
    lateStageMechanicNo: 103,
    window: { showDialogue: (lines, cb) => { dialogueCb = cb; } },
    beginMarket103Rush: () => { begun++; },
  };
  const loaded = loadActualFunction('js/maze-stage14-16.ts', 'openMarket103RushIntro', ctx);
  loaded.invoke();
  check('開始会話が出る(回帰)', typeof dialogueCb === 'function');
  loaded.context.storyFlags = {}; // セーブ置き換え
  dialogueCb();
  check('会話中に置き換わったらラッシュを始めない', begun === 0, `begun=${begun}`);
}
{
  const flags = {};
  let dialogueCb = null; let begun = 0;
  const ctx = {
    market103Rush: { state: 'idle' },
    storyFlags: flags,
    currentStageNo: 103,
    lateStageMechanicNo: 103,
    window: { showDialogue: (lines, cb) => { dialogueCb = cb; } },
    beginMarket103Rush: () => { begun++; },
  };
  loadActualFunction('js/maze-stage14-16.ts', 'openMarket103RushIntro', ctx).invoke();
  dialogueCb();
  check('同じ冒険では従来どおりラッシュが始まる', begun === 1, `begun=${begun}`);
}
{
  // ラッシュ応対: 置き換え後は売上・応対数が進まず屋台を畳む
  const opened = {};
  const rush = { state: 'running', phase: 'choice', quiz: null, served: 0, correct: 0,
    sales: 0, combo: 0, bestCombo: 0, crowdBoost: false, feedback: '', phaseTimer: 0,
    current: { label: '行商人', nutrient: 'protein', items: [{ name: 'さけにぎり', nutrient: 'protein' }] } };
  let closed = 0;
  const ctx = {
    market103Rush: rush, marketStallOpen: true,
    marketStallOpenedStoryFlags: opened, storyFlags: {},
    closeMarketStallModal: () => { closed++; ctx.marketStallOpen = false; },
    market103ItemNutrient: (i) => i.nutrient,
    renderMarket103Rush: () => {}, refreshMarket103RushGuide: () => {},
    market103Sfx: () => {},
    MARKET103_SALE_BASE: 80, MARKET103_COMBO_BONUS_PER: 8, MARKET103_COMBO_BONUS_CAP: 10,
    MARKET103_FEEDBACK_SEC: 0.85, MARKET103_FEEDBACK_SEC_BOOST: 0.5,
    NUTRIENT_NAMES: { protein: 'たんぱく質' },
    window: {},
  };
  loadActualFunction('js/maze-stage14-16.ts', 'serveMarket103Item', ctx).invoke(0);
  check('置き換え後の応対で売上・応対数が進まない',
    rush.served === 0 && rush.sales === 0 && closed >= 1,
    `served=${rush.served} sales=${rush.sales} closed=${closed}`);
}
{
  const opened = {};
  const rush = { state: 'running', phase: 'choice', served: 0, crowdBoost: false,
    feedback: '', phaseTimer: 0,
    quiz: { question: 'q', options: ['a', 'b'], correctAnswer: 'a' }, haggleUsed: false };
  let closed = 0;
  const ctx = {
    market103Rush: rush, marketStallOpen: true,
    marketStallOpenedStoryFlags: opened, storyFlags: {},
    closeMarketStallModal: () => { closed++; ctx.marketStallOpen = false; },
    renderMarket103Rush: () => {}, refreshMarket103RushGuide: () => {},
    market103Sfx: () => {}, window: {},
  };
  loadActualFunction('js/maze-stage14-16.ts', 'answerMarket103RushQuiz', ctx).invoke(0);
  check('置き換え後の交渉クイズ回答で客足アップが成立しない',
    rush.crowdBoost === false && rush.served === 0 && closed >= 1,
    `boost=${rush.crowdBoost} served=${rush.served} closed=${closed}`);
}
{
  // 同じ冒険では応対が従来どおり成立する(回帰)
  const flags = {};
  const rush = { state: 'running', phase: 'choice', quiz: null, served: 0, correct: 0,
    sales: 0, combo: 0, bestCombo: 0, crowdBoost: false, feedback: '', phaseTimer: 0,
    current: { label: '行商人', nutrient: 'protein', items: [{ name: 'さけにぎり', nutrient: 'protein' }] } };
  const ctx = {
    market103Rush: rush, marketStallOpen: true,
    marketStallOpenedStoryFlags: flags, storyFlags: flags,
    closeMarketStallModal: () => {},
    market103ItemNutrient: (i) => i.nutrient,
    renderMarket103Rush: () => {}, refreshMarket103RushGuide: () => {},
    market103Sfx: () => {},
    MARKET103_SALE_BASE: 80, MARKET103_COMBO_BONUS_PER: 8, MARKET103_COMBO_BONUS_CAP: 10,
    MARKET103_FEEDBACK_SEC: 0.85, MARKET103_FEEDBACK_SEC_BOOST: 0.5,
    NUTRIENT_NAMES: { protein: 'たんぱく質' },
    window: {},
  };
  loadActualFunction('js/maze-stage14-16.ts', 'serveMarket103Item', ctx).invoke(0);
  check('同じ冒険では応対が従来どおり成立する', rush.served === 1 && rush.sales === 80,
    `served=${rush.served} sales=${rush.sales}`);
}

console.log('\n[共通入口への登録(回帰)]');
{
  const body = fnBody(save, 'resetTransientStateForSaveReplacement');
  check('共通入口に村店・屋台・島どうぐやの畳みが登録されている',
    body.includes('resetVillageShopForSaveRestore')
    && body.includes('resetMarketStallForSaveRestore')
    && body.includes('resetItemShopForSaveRestore'));
  check('package.json の test チェーンに登録されている',
    (pkg.scripts.test || '').includes('test_audit_dr_village_shop_restore3_1226.js'));
}

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
