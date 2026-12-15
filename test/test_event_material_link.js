// イベントと素材の連動テスト (2026/12/06 作り直し: おまつり・畑削除に伴う追随)
//  ・イベント各章のクリア報酬はコイン・野いちご・木の実のみ(まつりの実りは含まれない)
//  ・コイン・野いちご・木の実の数値は従来どおり
//  ・星くずメロンは素材として付与・消費・セーブ往復でき、組み合わせ料理の材料になる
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

/* ================= A. 素材ストックと星くずメロン ================= */
console.log('--- 素材ストックと星くずメロン ---');
{
  class Group {
    constructor() { this.children = []; this.position = { set() {} }; }
    add(c) { this.children.push(c); }
    remove(c) { this.children.splice(this.children.indexOf(c), 1); }
    traverse(cb) { cb(this); this.children.forEach(ch => ch.traverse ? ch.traverse(cb) : cb(ch)); }
  }
  class Mesh extends Group { constructor(g, m) { super(); this.geometry = g; this.material = m; this.scale = { set() {} }; } }
  class Geometry { dispose() {} }
  const makeElement = () => ({
    style: { display: '', setProperty() {} }, dataset: {},
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    offsetWidth: 0, textContent: '', innerHTML: '',
    setAttribute() {}, addEventListener() {},
  });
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
  vm.runInContext(strip('island-compost.ts', read('js/island-compost.ts')), ctx, { filename: 'island-compost.ts' });
  const ev = (s) => vm.runInContext(s, ctx);

  check('まつりの実りの窓口はもう無い',
    ev('typeof addFestivalFruits') === 'undefined' && ev('typeof spendFestivalFruits') === 'undefined'
    && ev('typeof getFestivalFruitCount') === 'undefined');

  ev('restoreCompostSaveState({ growth: 1, berries: 2, nuts: 3, festivalFruits: 7 })');
  check('旧セーブのまつりの実りは読み捨てられ、在庫は保たれる',
    ev('getCompostSaveState().berries') === 2 && ev('getCompostSaveState().nuts') === 3
    && !('festivalFruits' in ev('getCompostSaveState()')));
  ev('restoreCompostSaveState({ growth: 1, berries: 2, nuts: 3 })');
  check('旧セーブ(まつりの実り無し)でも復元できる',
    ev('getCompostSaveState().berries') === 2 && !('growth' in ev('getCompostSaveState()')));

  // 星くずメロン: 付与・消費・セーブ往復
  ev('restoreFieldSaveState({ vegetable: 0, herb: 0, melon: 0 })');
  ev(`grantFieldHarvest('melon', 2)`);
  check('星くずメロンを付与できる', ev('getFieldHarvestCounts().melon') === 2 && ev('getFieldSaveState().melon') === 2);
  check('料理の材料として使える', ev('consumeFieldHarvest("melon")') === true && ev('getFieldHarvestCounts().melon') === 1);
  ev('restoreFieldSaveState({ crop: "melon", vegetable: 1, herb: 1, melon: 3 })');
  check('星くずメロンの在庫がセーブ・復元できる(旧cropは読み捨て)', ev('getFieldSaveState().melon') === 3);
  ev('restoreFieldSaveState({ vegetable: 1, herb: 1 })');
  check('旧セーブ(メロン無し)は 0 で復元できる', ev('getFieldSaveState().melon') === 0);
}

/* ================= B. イベント各章のクリア報酬 ================= */
console.log('--- イベントクリア報酬(まつりの実りなし・数値は従来どおり) ---');
{
  const src = read('js/event-stage.ts');
  const compost = { berries: 0, nuts: 0 };
  const ctx = {
    console,
    updateEventGardenQuestHud() {},
  };
  ctx.window = ctx;
  ctx.window.getCompostSaveState = () => ({ ...compost });
  ctx.window.restoreCompostSaveState = (cs) => { Object.assign(compost, cs); };
  ctx.window.coins = 0;
  ctx.window.playerEquipInventory = [];
  ctx.window.getAllFighters = () => [];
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
    + sliceFn(src, 'ownsTravelerCharm') + '\n'
    + sliceFn(src, 'grantEventChapterRewards') + '\n'
    + sliceFn(src, 'grantEventWreckClearRewards') + '\n'
    + sliceFn(src, 'grantEventWarehouseClearRewards') + '\n'
    + sliceFn(src, 'grantEventMarketClearRewards') + '\n'
    + sliceFn(src, 'grantEventStationClearRewards');
  vm.runInContext(strip('event-stage.ts', code), ctx, { filename: 'event-stage-slice.ts' });
  const ev = (s) => vm.runInContext(s, ctx);

  const r1 = ev('grantEventWreckClearRewards()');
  check('難破船の初回クリア報酬(野いちご6・木の実5)', compost.berries === 6 && compost.nuts === 5 && r1.firstClear === true);
  check('初回メッセージにまつりの実りが出ない', !r1.messages.some(m => m.includes('まつりの実り')), r1.messages.join(' / '));
  check('初回メッセージに野いちご・木の実が出る', r1.messages.some(m => m.includes('野いちご+6')) && r1.messages.some(m => m.includes('木の実+5')), r1.messages.join(' / '));
  ev('grantEventWreckClearRewards()');
  check('周回クリア報酬(野いちご+2・木の実+1)', compost.berries === 8 && compost.nuts === 6);
  const r3 = ev('grantEventWreckClearRewards()');
  check('3回目(マイルストーン)報酬(周回+マイルストーン)', compost.berries === 14 && compost.nuts === 10
    && r3.messages.some(m => m.includes('野いちご+4')) && !r3.messages.some(m => m.includes('まつりの実り')), r3.messages.join(' / '));
  check('3回目で限定装備「旅人の守り」が渡る (2026/12/09 実り交換から移設)',
    r3.messages.some(m => m.includes('限定装備「旅人の守り」を手に入れた'))
    && ctx.window.playerEquipInventory.length === 1
    && ctx.window.playerEquipInventory[0].name === '旅人の守り');
  const coinsBeforeStation = ctx.window.coins;
  const r4 = ev('grantEventStationClearRewards()');
  check('宇宙ステーションの初回報酬(野いちご+10・木の実+8)', compost.berries === 24 && compost.nuts === 18 && r4.firstClear === true);
  check('コイン報酬も壊れていない', ctx.window.coins > coinsBeforeStation && coinsBeforeStation > 0);
  check('報酬でセーブ状態に growth は現れない', !('growth' in compost));
  check('報酬表にまつりの実りが残っていない', !src.includes('festivalFruits'));
}

/* ================= C. 星くずメロンの組み合わせ料理 ================= */
console.log('--- 星くずメロンの組み合わせ料理 ---');
{
  const ctx = {
    console,
    // 2026/12/16: island-life.ts が住民の仮想時計の初期値に performance.now() を
    // 使うようになったため、ブラウザ同様に performance を渡す（モック不足の修正）。
    performance,
    document: {
      getElementById() {
        return {
          style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {} },
          textContent: '', innerHTML: '', setAttribute() {}, addEventListener() {}, querySelectorAll: () => [],
        };
      },
      querySelectorAll: () => [],
    },
    window: { setTimeout: () => 1, clearTimeout() {} },
    escapeHtml: (s) => String(s),
    showToast() {},
    saveGame: () => true,
    openModal() {},
    closeModal() {},
    fishFoodCount: 0,
    FISH_SPECIES: [{ name: 'アジ', eatRestore: 1 }, { name: 'タイ', eatRestore: 2 }],
    getNutrientOfFish: (name) => ({ 'アジ': 'protein', 'タイ': 'carb' }[name] || 'protein'),
    NUTRIENT_NAMES: { protein: 'たんぱく質', vitamin: 'ビタミン', carb: '炭水化物', fat: '脂質', mineral: 'ミネラル' },
  };
  ctx.window = ctx.window;
  // 2026/12/16 追随: 本体が performance/window を参照するため不足分を補う
  if (!ctx.performance) ctx.performance = performance;
  if (!ctx.window) ctx.window = ctx;
  if (!ctx.setTimeout) ctx.setTimeout = setTimeout;
  if (!ctx.clearTimeout) ctx.clearTimeout = clearTimeout;
  vm.createContext(ctx);
  vm.runInContext(strip('island-life.ts', read('js/island-life.ts')), ctx, { filename: 'island-life.ts' });
  const ev = (s) => vm.runInContext(s, ctx);

  check('材料表に星くずメロン(炭水化物)がある', ev('COMBO_INGREDIENTS.some(c => c.kind === "melon" && c.nutrient === "carb")') === true);
  check('料理名は「星くずメロンの冷製スープ」', ev('getComboMealName("melon")') === '星くずメロンの冷製スープ');
  const unmatched = ev('computeComboMeal("アジ", "melon")');
  check('相性ふつうで 攻撃×1.15・炭水化物', !!unmatched && unmatched.atkMult === 1.15 && unmatched.nutrient === 'carb', JSON.stringify(unmatched));
  const matched = ev('computeComboMeal("タイ", "melon")');
  check('相性ぴったり(炭水化物の魚)で 攻撃×1.25', !!matched && matched.atkMult === 1.25 && matched.matched === true, JSON.stringify(matched));
}

console.log(`\nイベント・素材連動のテスト: passed=${passed} failed=${failed}`);
process.exit(failed > 0 ? 1 : 0);
