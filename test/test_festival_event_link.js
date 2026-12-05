// イベント連動(2026/12/04 追加)のテスト:
//  ・共通素材「まつりの実り」の保管(たい肥セーブ)とセーブ往復・旧セーブ互換
//  ・イベント各章のクリア報酬に まつりの実り(初回5・周回2・マイルストーン+3)が入る
//  ・おまつりの特別屋台(素材で交換)とスタンプ40この連動枠
//  ・畑の限定作物「星くずメロン」(素材が合う肥料・収穫・料理の材料・セーブ往復)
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

/* ================= A. たい肥(素材の財布)と畑 ================= */
console.log('--- まつりの実りの保管と畑の星くずメロン ---');
{
  class Group {
    constructor() { this.children = []; this.position = { set() {} }; }
    add(c) { this.children.push(c); }
    remove(c) { this.children.splice(this.children.indexOf(c), 1); }
    traverse(cb) { cb(this); this.children.forEach(ch => ch.traverse ? ch.traverse(cb) : cb(ch)); }
  }
  class Mesh extends Group { constructor(g, m) { super(); this.geometry = g; this.material = m; this.scale = { set() {} }; } }
  class Geometry { dispose() {} }
  const elements = new Map();
  const makeElement = () => ({
    style: { display: '', setProperty() {} }, dataset: {},
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    offsetWidth: 0, textContent: '', innerHTML: '',
    setAttribute() {}, addEventListener() {},
  });
  const toasts = [];
  const ctx = {
    console, setTimeout: () => 1, clearTimeout() {},
    THREE: {
      Group, Mesh, MeshStandardMaterial: class {},
      SphereGeometry: Geometry, ConeGeometry: Geometry, CylinderGeometry: Geometry,
    },
    islandScene: { add() {} },
    document: {
      getElementById(id) { if (!elements.has(id)) elements.set(id, makeElement()); return elements.get(id); },
      querySelector() { return makeElement(); },
    },
    playScreenTransition(scene, enter) { enter(); },
    box: [], party: [],
    FRESHNESS_STATUS: { SPOILED: 'SPOILED' },
    isFreshnessTarget: f => !!f.freshnessTarget,
    getDeadlineType: f => f.deadlineType,
    getFreshnessStatus: f => f.status,
    openConfirmDialog() {},
    escapeHtml: (s) => String(s),
    showToast: (m) => toasts.push(m),
    renderBoxRoster() {},
    saveGame: () => true,
    SFX: { save() {}, coin() {} },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(strip('island-compost.ts', read('js/island-compost.ts')), ctx, { filename: 'island-compost.ts' });
  const ev = (s) => vm.runInContext(s, ctx);

  // 素材の財布: 増やす・使う・足りないときは使えない
  check('最初は まつりの実り 0こ', ev('getFestivalFruitCount()') === 0);
  ev('addFestivalFruits(5)');
  check('addFestivalFruits で増える', ev('getFestivalFruitCount()') === 5);
  check('spendFestivalFruits は足りれば使える', ev('spendFestivalFruits(2)') === true && ev('getFestivalFruitCount()') === 3);
  check('spendFestivalFruits は足りなければ false で減らない', ev('spendFestivalFruits(99)') === false && ev('getFestivalFruitCount()') === 3);

  // セーブ往復と旧セーブ互換
  ev('restoreCompostSaveState({ growth: 1, berries: 2, nuts: 3, festivalFruits: 7 })');
  check('まつりの実りがセーブ状態に残る', ev('getCompostSaveState().festivalFruits') === 7 && ev('getFestivalFruitCount()') === 7);
  ev('restoreCompostSaveState({ growth: 1, berries: 2, nuts: 3 })');
  check('旧セーブ(まつりの実り無し)は 0 で復元できる', ev('getCompostSaveState().festivalFruits') === 0);

  // 星くずメロン: まつりの実りが合う肥料(+2)、合わない肥料は +1
  ev('restoreCompostSaveState({ growth: 0, berries: 1, nuts: 0, festivalFruits: 4 })');
  ev('restoreFieldSaveState({ crop: null, vegetable: 0, herb: 0 })');
  ev('plantFieldCrop("melon")');
  check('星くずメロンを植えられる', ev('getFieldCropInfo().name') === '星くずメロン');
  check('星くずメロンの栄養は炭水化物', ev('getFieldCropInfo().nutrient') === 'carb');
  ev('addFieldFertilizer("festival")');
  check('まつりの実りは星くずメロンにぴったりで たい肥+2', ev('getCompostSaveState().growth') === 2);
  check('肥料に使うと まつりの実りが1こ減る', ev('getFestivalFruitCount()') === 3);
  ev('addFieldFertilizer("berry")');
  check('合わない肥料(野いちご)は たい肥+1', ev('getCompostSaveState().growth') === 3);
  ev('addFieldFertilizer("festival")'); ev('addFieldFertilizer("festival")');
  check('まつりの実りを続けて入れると たい肥+2ずつ(残り1こ)', ev('getCompostSaveState().growth') === 7 && ev('getFestivalFruitCount()') === 1);
  ev('spendFestivalFruits(1)');
  ev('addFieldFertilizer("festival")');
  check('まつりの実りが尽きると肥料にできない(たい肥は増えない)', ev('getFestivalFruitCount()') === 0 && ev('getCompostSaveState().growth') === 7);
  ev('restoreCompostSaveState({ growth: 8, berries: 0, nuts: 0, festivalFruits: 0 })');
  ev('harvestFieldCrop()');
  check('収穫すると 星くずメロン ×2 が在庫に入る', ev('getFieldHarvestCounts().melon') === 2 && ev('getFieldSaveState().melon') === 2);
  check('料理の材料として使える', ev('consumeFieldHarvest("melon")') === true && ev('getFieldHarvestCounts().melon') === 1);

  // 畑のセーブ往復(メロン在庫)と旧セーブ互換
  ev('restoreFieldSaveState({ crop: null, vegetable: 1, herb: 1, melon: 3 })');
  check('星くずメロンの在庫がセーブ・復元できる', ev('getFieldSaveState().melon') === 3);
  ev('restoreFieldSaveState({ crop: null, vegetable: 1, herb: 1 })');
  check('旧セーブ(メロン無し)は 0 で復元できる', ev('getFieldSaveState().melon') === 0);
}

/* ================= B. イベント各章のクリア報酬 ================= */
console.log('--- イベントクリア報酬に まつりの実り ---');
{
  const src = read('js/event-stage.ts');
  const compost = { growth: 0, berries: 0, nuts: 0, festivalFruits: 0 };
  const ctx = {
    console,
    updateEventGardenQuestHud() {},
  };
  ctx.window = ctx;
  ctx.window.getCompostSaveState = () => ({ ...compost });
  ctx.window.restoreCompostSaveState = (cs) => { Object.assign(compost, cs); };
  ctx.window.isFieldCropPlanted = () => false;
  ctx.window.coins = 0;
  ctx.window.updateCurrencyUI = () => {};
  ctx.window.saveGame = () => {};
  ctx.window.showToast = () => {};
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
    + sliceFn(src, 'addEventGardenGrowth') + '\n'
    + sliceFn(src, 'grantEventChapterRewards') + '\n'
    + sliceFn(src, 'grantEventWreckClearRewards') + '\n'
    + sliceFn(src, 'grantEventStationClearRewards');
  vm.runInContext(strip('event-stage.ts', code), ctx, { filename: 'event-stage-slice.ts' });
  const ev = (s) => vm.runInContext(s, ctx);

  const r1 = ev('grantEventWreckClearRewards()');
  check('難破船の初回クリアで まつりの実り +5', compost.festivalFruits === 5 && r1.firstClear === true);
  check('初回メッセージに まつりの実り+5 が出る', r1.messages.some(m => m.includes('まつりの実り+5')), r1.messages.join(' / '));
  ev('grantEventWreckClearRewards()');
  check('周回クリアで まつりの実り +2', compost.festivalFruits === 7);
  const r3 = ev('grantEventWreckClearRewards()');
  check('3回目(マイルストーン)で +2 と +3', compost.festivalFruits === 12 && r3.messages.some(m => m.includes('まつりの実り+3')), r3.messages.join(' / '));
  const r4 = ev('grantEventStationClearRewards()');
  check('宇宙ステーションの初回でも +5(全章共通)', compost.festivalFruits === 17 && r4.firstClear === true);
  check('既存報酬(コイン・実り)も壊れていない', ctx.window.coins > 0 && compost.berries > 0 && compost.nuts > 0);
}

/* ================= C. おまつりの特別屋台とスタンプ連動枠 ================= */
console.log('--- 特別屋台とスタンプ40 ---');
{
  const backing = { growth: 0, berries: 0, nuts: 0, festivalFruits: 0 };
  const meals = [];
  const decorations = [];
  const ctx = {
    console,
    document: { getElementById: () => null, createElement: () => ({}), body: { appendChild() {} }, addEventListener() {} },
    nutrientBuffer: [],
    NUTRIENT_NAMES: { protein: 'たんぱく質', fat: '脂質', carb: '炭水化物', vitamin: 'ビタミン', mineral: 'ミネラル' },
    consumeNutrient() { return true; },
    updateNutritionStatusUI() {},
  };
  ctx.window = ctx;
  ctx.consumables = { potion: 0, mpPotion: 0, revive: 0, potionMax: 0, reviveMax: 0, sweetScent: 0 };
  ctx.window.playerEquipInventory = [];
  ctx.window.coins = 0;
  ctx.window.showToast = () => {};
  ctx.window.saveGame = () => {};
  ctx.window.getCompostSaveState = () => ({ ...backing });
  ctx.window.restoreCompostSaveState = (cs) => { Object.assign(backing, cs); };
  ctx.window.addFestivalFruits = (n) => { backing.festivalFruits += n; };
  ctx.window.spendFestivalFruits = (n) => { if (backing.festivalFruits < n) return false; backing.festivalFruits -= n; return true; };
  ctx.window.getFestivalFruitCount = () => backing.festivalFruits;
  ctx.window.addCookedMeal = (m) => meals.push(m);
  ctx.window.grantDecorationItem = (k, n) => { decorations.push([k, n]); return true; };
  vm.createContext(ctx);
  vm.runInContext(strip('festival-stage.ts', read('js/festival-stage.ts')), ctx, { filename: 'festival-stage.ts' });
  const ev = (s) => vm.runInContext(s, ctx);

  check('特別屋台の品ぞろえが6品ある(2026/12/06 カップケーキが移行して+1品)', ev('FESTIVAL_SPECIAL_TRADES.length') === 6);
  check('実りが無いと交換できない', ev('tradeFestivalSpecial("special-potion-max")') === false && ctx.consumables.potionMax === 0);
  ev('addFestivalFruits(10)');
  check('まんたんぐすりと交換できる(3こ消費)', ev('tradeFestivalSpecial("special-potion-max")') === true && ctx.consumables.potionMax === 1 && backing.festivalFruits === 7);
  check('限定おべんとう「まつりフルコース」と交換できる(2食分)', ev('tradeFestivalSpecial("special-full-course")') === true
    && meals.length === 1 && meals[0].name === 'まつりフルコース' && meals[0].uses === 2 && backing.festivalFruits === 3);
  check('あまい香り ×2 と交換できる', ev('tradeFestivalSpecial("special-scent")') === true && ctx.consumables.sweetScent === 2 && backing.festivalFruits === 1);
  check('実り不足では かざりもの と交換できない', ev('tradeFestivalSpecial("special-glowmushroom")') === false && decorations.length === 0);
  ev('addFestivalFruits(5)');
  check('限定かざりもの「光るキノコ」と交換できる', ev('tradeFestivalSpecial("special-glowmushroom")') === true
    && decorations.length === 1 && decorations[0][0] === 'glowmushroom' && backing.festivalFruits === 1);

  // スタンプ連動枠(40こ): 定義があり、give で実りが増え、復元でも残る
  const goal40 = ev('FESTIVAL_STAMP_GOALS.find(g => g.goal === 40)');
  check('スタンプ40この連動枠がある', !!goal40 && goal40.text.includes('まつりの実り'));
  const before = backing.festivalFruits;
  ev('FESTIVAL_STAMP_GOALS.find(g => g.goal === 40).give()');
  check('スタンプ40の報酬で まつりの実り +5', backing.festivalFruits === before + 5);
  ev('restoreFestivalSaveState({ claimedStamps: [40] })');
  check('スタンプ40の受け取り済みがセーブ・復元できる', ev('getFestivalSaveState().claimedStamps.includes(40)') === true);
}

/* ================= D. 組み合わせ料理の材料としての星くずメロン ================= */
console.log('--- 星くずメロンの組み合わせ料理 ---');
{
  const src = read('js/island-life.ts');
  const comboBlock = src.slice(src.indexOf('const COMBO_INGREDIENTS'), src.indexOf('];', src.indexOf('const COMBO_INGREDIENTS')) + 2);
  const namesBlock = src.slice(src.indexOf('const COMBO_MEAL_NAMES'), src.indexOf('};', src.indexOf('const COMBO_MEAL_NAMES')) + 2);
  const ctx = { console, FISH_SPECIES: [{ name: 'タイ', eatRestore: 1 }] };
  ctx.window = ctx;
  let fishNutrient = 'protein';
  ctx.getNutrientOfFish = () => fishNutrient;
  vm.createContext(ctx);
  const code = comboBlock + '\n' + namesBlock + '\n'
    + sliceFn(src, 'getComboMealName') + '\n'
    + sliceFn(src, 'computeComboMeal');
  vm.runInContext(strip('island-life.ts', code), ctx, { filename: 'island-life-slice.ts' });
  const ev = (s) => vm.runInContext(s, ctx);

  check('材料表に星くずメロン(炭水化物)がある', ev('COMBO_INGREDIENTS.some(c => c.kind === "melon" && c.nutrient === "carb")') === true);
  check('料理名は「星くずメロンの冷製スープ」', ev('getComboMealName("melon")') === '星くずメロンの冷製スープ');
  const unmatched = ev('computeComboMeal("タイ", "melon")');
  check('相性ふつうで 攻撃×1.15・炭水化物', !!unmatched && unmatched.atkMult === 1.15 && unmatched.nutrient === 'carb', JSON.stringify(unmatched));
  fishNutrient = 'carb';
  const matched = ev('computeComboMeal("タイ", "melon")');
  check('相性ぴったり(炭水化物の魚)で 攻撃×1.25', !!matched && matched.atkMult === 1.25 && matched.matched === true, JSON.stringify(matched));
}

console.log(`\n=== 結果: ${passed} passed, ${failed} failed ===`);
process.exit(failed > 0 ? 1 : 0);
