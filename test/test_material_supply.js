/**
 * test/test_material_supply.js — 素材の供給と旧セーブ互換 (2026/12/06 追加)
 * おまつり・畑の削除に伴う付け替えを固定する:
 *  (1) どうぐやで素材を買えて、その素材で料理が作れる
 *  (2) やさいを初めて手に入れたとき(店購入・付与の両経路)に やさいスープが解放される
 *  (3) 旧セーブのまつりの実りが 1個=30コインで一回だけ換金される
 *  (4) イベント報酬にまつりの実りが含まれない
 *  (5) 旧セーブ読み込みで素材在庫と丘の段階が保たれる
 * 実行方法: node test/test_material_supply.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const strip = (file, code) => transformSync(file, code).code;

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log('  [PASS] ' + name); }
  else { failed++; console.log('  [FAIL] ' + name + (detail ? ' :: ' + detail : '')); }
}
function sliceFn(src, name) {
  const s = src.indexOf(`function ${name}`);
  if (s < 0) throw new Error('関数が見つからない: ' + name);
  return src.slice(s, src.indexOf('\n}\n', s) + 3);
}

// ---------- 共通のDOMモック ----------
class Group {
  constructor() { this.children = []; this.position = { set() {} }; }
  add(c) { this.children.push(c); }
  remove(c) { this.children.splice(this.children.indexOf(c), 1); }
  traverse(cb) { cb(this); this.children.forEach(ch => ch.traverse ? ch.traverse(cb) : cb(ch)); }
}
class Mesh extends Group { constructor(g, m) { super(); this.geometry = g; this.material = m; this.scale = { set() {} }; } }
class Geometry { dispose() {} }
const makeElement = () => ({
  style: { display: '', setProperty() {}, removeProperty() {} }, dataset: {},
  classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
  offsetWidth: 0, textContent: '', innerHTML: '',
  setAttribute() {}, removeAttribute() {}, addEventListener() {}, querySelectorAll: () => [],
});

/* ============ (1)(2) どうぐやで素材を買う・やさいスープ解放・料理 ============ */
console.log('--- どうぐやの素材購入と料理 ---');
{
  const toasts = [];
  const fishStock = [{ name: 'アジ' }, { name: 'タイ' }];
  const ctx = {
    console,
    // 2026/12/16: island-life.ts が住民の仮想時計の初期値に performance.now() を
    // 使うようになったため、ブラウザ同様に performance を渡す（モック不足の修正）。
    performance,
    setTimeout: (fn) => { if (typeof fn === 'function') fn(); return 1; }, clearTimeout() {},
    THREE: {
      Group, Mesh, MeshStandardMaterial: class {},
      SphereGeometry: Geometry, ConeGeometry: Geometry, CylinderGeometry: Geometry,
    },
    islandScene: { add() {} },
    document: {
      getElementById() { return makeElement(); },
      querySelector() { return makeElement(); },
      querySelectorAll: () => [],
    },
    coins: 1000,
    shopDialogueEl: null,
    showToast: (m) => toasts.push(m),
    updateCurrencyUI() {},
    triggerSweetPotatoReaction() {},
    renderItemShopList() {},
    saveGame: () => true,
    SFX: { coin() {}, save() {} },
    openModal() {},
    closeModal() {},
    fishFoodCount: 2,
    fishInventory: { 'アジ': 1, 'タイ': 1 },
    fishStock,
    consumeOneFish: (mode, kind, speciesName) => {
      const i = fishStock.findIndex(f => f.name === speciesName);
      if (i < 0) return null;
      return fishStock.splice(i, 1)[0];
    },
    FISH_SPECIES: [{ name: 'アジ', eatRestore: 1 }, { name: 'タイ', eatRestore: 2 }],
    getNutrientOfFish: (name) => ({ 'アジ': 'protein', 'タイ': 'mineral' }[name] || 'protein'),
    NUTRIENT_NAMES: { protein: 'たんぱく質', vitamin: 'ビタミン', carb: '炭水化物', fat: '脂質', mineral: 'ミネラル' },
  };
  ctx.window = ctx;
  // 2026/12/16 追随: 本体が performance/window を参照するため不足分を補う
  if (!ctx.performance) ctx.performance = performance;
  if (!ctx.window) ctx.window = ctx;
  if (!ctx.setTimeout) ctx.setTimeout = setTimeout;
  if (!ctx.clearTimeout) ctx.clearTimeout = clearTimeout;
  vm.createContext(ctx);
  const ev = (s) => vm.runInContext(s, ctx);
  vm.runInContext(strip('island-compost.ts', read('js/island-compost.ts')), ctx, { filename: 'island-compost.ts' });
  vm.runInContext(strip('island-life.ts', read('js/island-life.ts')), ctx, { filename: 'island-life.ts' });

  const shopSrc = read('js/island-shop.ts');
  const itemsMatch = shopSrc.match(/const MATERIAL_SHOP_ITEMS[^=]*= \[[\s\S]*?\n\];/);
  check('素材の品目表が抜き出せる', !!itemsMatch);
  const shopCode = (itemsMatch ? itemsMatch[0] + '\n' : '') + sliceFn(shopSrc, 'buyMaterialItem');
  vm.runInContext(strip('island-shop.ts', shopCode), ctx, { filename: 'island-shop-slice.ts' });

  const priceOf = (kind) => ev(`MATERIAL_SHOP_ITEMS.find(m => m.kind === '${kind}').price`);
  check('素材の値段(野いちご20・木の実20・やさい30・ハーブ30・星くずメロン150)',
    priceOf('berries') === 20 && priceOf('nuts') === 20 && priceOf('vegetable') === 30
    && priceOf('herb') === 30 && priceOf('melon') === 150);

  ev(`restoreCompostSaveState({ growth: 0, berries: 0, nuts: 0 })`);
  ev(`restoreFieldSaveState({ vegetable: 0, herb: 0, melon: 0 })`);
  ev(`restoreCookingSaveState({ cookedMeals: [], activeMealName: null, unlockedRecipes: ['ぽかぽかおべんとう'] })`);
  check('最初は やさいスープが未解放', ev(`isRecipeUnlocked('やさいスープ')`) === false);

  ev(`buyMaterialItem('vegetable')`);
  check('やさいを買うと在庫が増えてコインが減る',
    ev(`getFieldHarvestCounts().vegetable`) === 1 && ctx.coins === 970, `coins=${ctx.coins}`);
  check('(2) 店でやさいを買うと やさいスープが解放される', ev(`isRecipeUnlocked('やさいスープ')`) === true);

  ev(`buyMaterialItem('berries')`);
  ev(`buyMaterialItem('nuts')`);
  ev(`buyMaterialItem('herb')`);
  ev(`buyMaterialItem('melon')`);
  check('野いちご・木の実・ハーブ・星くずメロンも買えて在庫が増える',
    ev(`getFieldHarvestCounts().berries`) === 1 && ev(`getFieldHarvestCounts().nuts`) === 1
    && ev(`getFieldHarvestCounts().herb`) === 1 && ev(`getFieldHarvestCounts().melon`) === 1
    && ctx.coins === 1000 - 30 - 20 - 20 - 30 - 150, `coins=${ctx.coins}`);

  ctx.coins = 10;
  ev(`buyMaterialItem('melon')`);
  check('コインが足りないと買えない', ev(`getFieldHarvestCounts().melon`) === 1 && ctx.coins === 10);

  // (1) 買った素材で料理が作れる
  ev(`cookComboMeal('アジ', 'vegetable')`);
  check('(1) 買ったやさいで組み合わせ料理が作れる',
    ev(`cookedMeals.length`) === 1 && ev(`cookedMeals[0].name`) === 'やさいたっぷりスープ'
    && ev(`getFieldHarvestCounts().vegetable`) === 0);
  ev(`cookComboMeal('タイ', 'melon')`);
  check('(1) 買った星くずメロンでも料理が作れる',
    ev(`cookedMeals.length`) === 2 && ev(`cookedMeals[1].name`) === '星くずメロンの冷製スープ'
    && ev(`getFieldHarvestCounts().melon`) === 0);

  // (2) 付与の経路でも解放される
  ev(`restoreCookingSaveState({ cookedMeals: [], activeMealName: null, unlockedRecipes: ['ぽかぽかおべんとう'] })`);
  check('解放を戻すと やさいスープは未解放', ev(`isRecipeUnlocked('やさいスープ')`) === false);
  ev(`grantFieldHarvest('vegetable', 1)`);
  check('(2) やさいの付与でも やさいスープが解放される', ev(`isRecipeUnlocked('やさいスープ')`) === true);
}

/* ============ (3) 旧セーブのまつりの実りの換金 ============ */
console.log('--- 旧セーブのまつりの実りの換金 ---');
{
  const saveSrc = read('js/save.ts');
  const ctx = { console };
  ctx.window = ctx;
  // 2026/12/16 追随: 本体が performance/window を参照するため不足分を補う
  if (!ctx.performance) ctx.performance = performance;
  if (!ctx.window) ctx.window = ctx;
  if (!ctx.setTimeout) ctx.setTimeout = setTimeout;
  if (!ctx.clearTimeout) ctx.clearTimeout = clearTimeout;
  vm.createContext(ctx);
  const code = 'let festivalFruitConversionCoins = 0;\n' + sliceFn(saveSrc, 'migrateSaveData');
  vm.runInContext(strip('save.ts', code), ctx, { filename: 'save-slice.ts' });
  const ev = (s) => vm.runInContext(s, ctx);

  const old = {
    version: 3, coins: 100,
    compost: { growth: 5, berries: 3, nuts: 2, festivalFruits: 4 },
    field: { crop: 'herb', vegetable: 2, herb: 1, melon: 1 },
    festival: { day: '2026-12-05', servedToday: [], totalServed: 9, claimedStamps: [3], migratedHarvest: true },
  };
  const migrated = ev('migrateSaveData(' + JSON.stringify(old) + ')');
  check('(3) まつりの実り4こが120コインに換金される', migrated.coins === 220, `coins=${migrated.coins}`);
  check('(3) 換金フラグが立ち、compost から実りが外れる',
    migrated.festivalFruitsConverted === true && !('festivalFruits' in migrated.compost));
  check('(3) バージョンが7に上がる', migrated.version === 7);
  check('(3) 換金額がトースト用に記録される', ev('festivalFruitConversionCoins') === 120);
  check('(3) 素材在庫と丘の段階はマイグレーションで変わらない',
    migrated.compost.growth === 5 && migrated.compost.berries === 3 && migrated.compost.nuts === 2
    && migrated.field.vegetable === 2 && migrated.field.melon === 1);

  const again = ev('migrateSaveData(' + JSON.stringify(migrated) + ')');
  check('(3) 二回目に読んでも換金されない', again.coins === 220);

  const noFruits = ev('migrateSaveData(' + JSON.stringify({ version: 3, coins: 50, compost: { growth: 0, berries: 0, nuts: 0, festivalFruits: 0 } }) + ')');
  check('(3) 実りが0こならコインは変わらない', noFruits.coins === 50 && noFruits.festivalFruitsConverted === true);

  const v2 = ev('migrateSaveData(' + JSON.stringify({ version: 2, coins: 0, compost: { growth: 0, berries: 0, nuts: 0, festivalFruits: 2 } }) + ')');
  check('(3) v2セーブも最後まで換金される', v2.coins === 60 && v2.version === 7, `coins=${v2.coins}`);
}

/* ============ (4) イベント報酬にまつりの実りが含まれない ============ */
console.log('--- イベント報酬にまつりの実りが含まれない ---');
{
  const src = read('js/event-stage.ts');
  const compost = { growth: 0, berries: 0, nuts: 0 };
  const ctx = { console, updateEventGardenQuestHud() {} };
  ctx.window = ctx;
  ctx.window.getCompostSaveState = () => ({ ...compost });
  ctx.window.restoreCompostSaveState = (cs) => { Object.assign(compost, cs); };
  ctx.window.coins = 0;
  ctx.window.updateCurrencyUI = () => {};
  ctx.window.saveGame = () => {};
  ctx.window.showToast = () => {};
  // 2026/12/16 追随: 本体が performance/window を参照するため不足分を補う
  if (!ctx.performance) ctx.performance = performance;
  if (!ctx.window) ctx.window = ctx;
  if (!ctx.setTimeout) ctx.setTimeout = setTimeout;
  if (!ctx.clearTimeout) ctx.clearTimeout = clearTimeout;
  vm.createContext(ctx);
  const prelude = `
    let eventGardenProgress = {
      piratesDefeated: 0, bossCleared: false, bossWins: 0,
      claimedMilestones: [], claimedBossMilestones: [],
      wreckClears: 0, claimedWreckMilestones: [],
      warehouseClears: 0, claimedWarehouseMilestones: [],
      stationClears: 0, claimedStationMilestones: [],
      marketClears: 0, claimedMarketMilestones: [],
      killsSinceBoss: 0, dailyDate: '', dailyDefeats: 0, dailyGoalClaimed: false,
    };
  `;
  const code = prelude
    + sliceFn(src, 'scaleCoinForEvent') + '\n'
    + sliceFn(src, 'grantEventChapterRewards') + '\n'
    + sliceFn(src, 'grantEventWreckClearRewards') + '\n'
    + sliceFn(src, 'grantEventWarehouseClearRewards') + '\n'
    + sliceFn(src, 'grantEventMarketClearRewards') + '\n'
    + sliceFn(src, 'grantEventStationClearRewards');
  vm.runInContext(strip('event-stage.ts', code), ctx, { filename: 'event-stage-slice.ts' });
  const ev = (s) => vm.runInContext(s, ctx);

  const rewards = [
    ev('grantEventWreckClearRewards()'),
    ev('grantEventWarehouseClearRewards()'),
    ev('grantEventMarketClearRewards()'),
    ev('grantEventStationClearRewards()'),
  ];
  check('(4) 全章の報酬メッセージにまつりの実りが出ない',
    rewards.every(r => !r.messages.some(m => m.includes('まつりの実り'))),
    rewards.map(r => r.messages.join(' / ')).join(' | '));
  check('(4) 報酬の保存状態にまつりの実りが入らない', !('festivalFruits' in compost));
  check('(4) コイン・野いちご・木の実の報酬は出る', ctx.window.coins > 0 && compost.berries > 0 && compost.nuts > 0);
  check('(4) 報酬表にまつりの実りが残っていない', !src.includes('festivalFruits'));
}

/* ============ (5) 旧セーブ読み込みで在庫と丘の段階が保たれる ============ */
console.log('--- 旧セーブ読み込みで在庫と丘の段階が保たれる ---');
{
  const ctx = {
    console, setTimeout: () => 1, clearTimeout() {},
    THREE: {
      Group, Mesh, MeshStandardMaterial: class {},
      SphereGeometry: Geometry, ConeGeometry: Geometry, CylinderGeometry: Geometry,
    },
    islandScene: { add() {} },
    document: {
      getElementById() { return makeElement(); },
      querySelector() { return makeElement(); },
    },
    showToast() {},
    saveGame: () => true,
  };
  ctx.window = ctx;
  // 2026/12/16 追随: 本体が performance/window を参照するため不足分を補う
  if (!ctx.performance) ctx.performance = performance;
  if (!ctx.window) ctx.window = ctx;
  if (!ctx.setTimeout) ctx.setTimeout = setTimeout;
  if (!ctx.clearTimeout) ctx.clearTimeout = clearTimeout;
  vm.createContext(ctx);
  const ev = (s) => vm.runInContext(s, ctx);
  vm.runInContext(strip('island-compost.ts', read('js/island-compost.ts')), ctx, { filename: 'island-compost.ts' });

  ev(`restoreCompostSaveState({ growth: 6, berries: 3, nuts: 2, festivalFruits: 9 })`);
  ev(`restoreFieldSaveState({ crop: 'herb', vegetable: 2, herb: 1, melon: 1 })`);
  check('(5) 素材在庫が保たれる',
    ev(`getCompostSaveState().berries`) === 3 && ev(`getCompostSaveState().nuts`) === 2
    && ev(`getFieldHarvestCounts().vegetable`) === 2 && ev(`getFieldHarvestCounts().herb`) === 1
    && ev(`getFieldHarvestCounts().melon`) === 1);
  check('(5) growth は読み捨てられセーブ状態に残らない', !('growth' in ev(`getCompostSaveState()`)));
  check('(5) まつりの実りと crop は読み捨てられる',
    !('festivalFruits' in ev(`getCompostSaveState()`)) && !('crop' in ev(`getFieldSaveState()`)));
  ev(`grantFieldHarvest('vegetable', 1)`);
  ev(`addCompostBerries(2)`);
  check('(5) 読み込み後も素材は増える',
    ev(`getFieldHarvestCounts().vegetable`) === 3 && ev(`getCompostSaveState().berries`) === 5);
}

console.log(`\n素材供給のテスト: passed=${passed} failed=${failed}`);
process.exit(failed > 0 ? 1 : 0);
