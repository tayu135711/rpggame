/**
 * test/test_pirate_material_cycle.js — 海賊と素材の循環 (2026/12/06 作り直し)
 * 旧 test_festival_pirate_cycle.js の後継。おまつり・畑の削除に伴い、
 * おまつり側の検証を外し、海賊・オアシス交換・素材付与・組み合わせ料理の
 * 検証を新仕様(素材は付与と購入で増え、丘の成長は増えない)へ追随させた。
 * 実行方法: node test/test_pirate_material_cycle.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const eventSrc = fs.readFileSync(path.join(root, 'js', 'event-stage.ts'), 'utf8').replace(/\r\n/g, '\n');
const compostSrc = fs.readFileSync(path.join(root, 'js', 'island-compost.ts'), 'utf8');
const lifeSrc = fs.readFileSync(path.join(root, 'js', 'island-life.ts'), 'utf8');
const cssSrc = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
const packageJson = fs.readFileSync(path.join(root, 'package.json'), 'utf8');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

function runJsIn(ctx, code, ret) {
  const js = transformSync(path.join(root, 'js', 'event-stage.ts'), code).code;
  return vm.runInContext('(function(){\n' + js + '\n;return (' + ret + ');\n})()', ctx);
}

function extractFunction(text, signature) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) return null;
  let end = start;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i] === '}') { end = i; break; }
  }
  return lines.slice(start, end + 1).join('\n');
}

// ---------- 共通のDOMモック ----------
class Group {
  constructor() { this.children = []; this.position = { set() {} }; }
  add(child) { this.children.push(child); child.parent = this; }
  remove(child) { this.children.splice(this.children.indexOf(child), 1); }
  traverse(callback) {
    callback(this);
    this.children.forEach(child => child.traverse ? child.traverse(callback) : callback(child));
  }
}
class Mesh extends Group {
  constructor(geometry, material) { super(); this.geometry = geometry; this.material = material; this.scale = { set() {} }; }
}
class Geometry { dispose() {} }
const makeElement = () => {
  const classes = new Set();
  return {
    style: { display: '', setProperty() {}, removeProperty() {} },
    dataset: {},
    classList: {
      add(name) { classes.add(name); },
      remove(name) { classes.delete(name); },
      toggle(name, force) { if (force) classes.add(name); else classes.delete(name); },
      contains(name) { return classes.has(name); },
    },
    offsetWidth: 0,
    textContent: '',
    innerHTML: '',
    setAttribute(name, value) { this[name] = value; },
    removeAttribute() {},
    addEventListener() {},
    querySelectorAll() { return []; },
  };
};

// ---------- 土台: 素材を直接もらう ----------
console.log('--- 土台: 素材の付与 ---');
const compostContext = {
  THREE: {
    Group, Mesh, MeshStandardMaterial: class {}, SphereGeometry: Geometry, ConeGeometry: Geometry, CylinderGeometry: Geometry,
  },
  islandScene: { add() {} },
  document: {
    getElementById() { return makeElement(); },
    querySelector() { return makeElement(); },
  },
  window: { setTimeout() { return 1; }, clearTimeout() {} },
  showToast() {},
  saveGame: () => true,
};
vm.createContext(compostContext);
vm.runInContext(transformSync('island-compost.ts', compostSrc).code, compostContext);
const compost = (expr) => vm.runInContext(expr, compostContext);

compost(`restoreCompostSaveState({ growth: 0, berries: 0, nuts: 0 })`);
compost(`restoreFieldSaveState({ vegetable: 0, herb: 0, melon: 0 })`);
compost(`grantFieldHarvest('vegetable', 2)`);
check('素材(やさい)を直接もらえる', compost(`getFieldSaveState().vegetable`) === 2);
compost(`grantFieldHarvest('herb', 1)`);
check('素材(ハーブ)を直接もらえる', compost(`getFieldSaveState().herb`) === 1);
compost(`grantFieldHarvest('nuts', 3)`);
check('素材(木の実)は木の実の財布に入る', compost(`getCompostSaveState().nuts`) === 3);
compost(`grantFieldHarvest('vegetable', 0)`);
compost(`grantFieldHarvest('herb', -2)`);
check('0以下の素材はもらえない', compost(`getFieldSaveState().vegetable`) === 2 && compost(`getFieldSaveState().herb`) === 1);
check('素材の付与で丘の成長は増えない', compost(`getCompostSaveState().growth`) === 0);
compost(`restoreFieldSaveState({ vegetable: 0, herb: 0, melon: 0 })`);
check('素材の状態はセーブ・復元できる',
  JSON.stringify(compost(`getFieldSaveState()`)) === JSON.stringify({ vegetable: 0, herb: 0, melon: 0 }));

// ---------- 磨き: 組み合わせ料理の名前 ----------
console.log('--- 磨き: 組み合わせ料理の名前 ---');
const lifeElements = new Map();
const fieldStock = { vegetable: 3, herb: 2, nuts: 2, berries: 1, melon: 0 };
const lifeFishStock = [{ name: 'タイ' }, { name: 'タイ' }, { name: 'ブリ' }, { name: 'アジ' }];
const lifeContext = {
  document: {
    getElementById(id) {
      if (!lifeElements.has(id)) lifeElements.set(id, makeElement());
      return lifeElements.get(id);
    },
    querySelectorAll() { return []; },
  },
  window: {
    setTimeout(fn) { if (typeof fn === 'function') fn(); return 1; },
    clearTimeout() {},
    getFieldHarvestCounts: () => ({ ...fieldStock }),
    consumeFieldHarvest: (kind) => {
      if ((fieldStock[kind] || 0) <= 0) return false;
      fieldStock[kind]--;
      return true;
    },
  },
  showToast() {},
  saveGame: () => true,
  openModal() {},
  closeModal() {},
  fishFoodCount: 4,
  fishInventory: { 'タイ': 2, 'ブリ': 1, 'アジ': 1 },
  fishStock: lifeFishStock,
  consumeOneFish: (mode, kind, speciesName) => {
    const i = lifeFishStock.findIndex(f => f.name === speciesName);
    if (i < 0) return null;
    return lifeFishStock.splice(i, 1)[0];
  },
  FISH_SPECIES: [
    { name: 'アジ', eatRestore: 1 }, { name: 'イワシ', eatRestore: 1 }, { name: 'サバ', eatRestore: 2 },
    { name: 'タイ', eatRestore: 2 }, { name: 'ヒラメ', eatRestore: 2 },
    { name: 'ブリ', eatRestore: 3 }, { name: 'マグロ', eatRestore: 4 },
  ],
  getNutrientOfFish: (name) => ({ 'アジ': 'protein', 'イワシ': 'protein', 'サバ': 'protein', 'タイ': 'mineral', 'ヒラメ': 'mineral', 'ブリ': 'fat', 'マグロ': 'fat' }[name] || 'protein'),
  NUTRIENT_NAMES: { protein: 'たんぱく質', vitamin: 'ビタミン', carb: '炭水化物', fat: '脂質', mineral: 'ミネラル' },
};
vm.createContext(lifeContext);
vm.runInContext(transformSync('island-life.ts', lifeSrc).code, lifeContext);
const life = (expr) => vm.runInContext(expr, lifeContext);

check('組み合わせ料理に材料ごとの名前が付く(やさい・ハーブ・木の実)',
  life(`getComboMealName('vegetable')`) === 'やさいたっぷりスープ'
  && life(`getComboMealName('herb')`) === 'ハーブソテー'
  && life(`getComboMealName('nuts')`) === '木の実の炊きこみ');
check('知らない材料の名前は汎用のまま', life(`getComboMealName('seaweed')`) === '組み合わせ料理');
{
  const meal = life(`buildComboMeal('タイ', 'herb')`);
  check('組み合わせ料理の出来上がりの名前が材料で決まる(タイのハーブソテー)',
    meal.name === 'ハーブソテー' && meal.fishName === 'タイ' && meal.nutrient === 'mineral');
  const vegMeal = life(`buildComboMeal('アジ', 'vegetable')`);
  check('やさいの組み合わせ料理の名前も変わる', vegMeal.name === 'やさいたっぷりスープ' && vegMeal.nutrient === 'vitamin');
}
check('基本5レシピの名前は変わっていない (+2026/12/04 ed: きなこだんごが末尾に追加された)',
  JSON.stringify(life(`MEAL_RECIPES.map(r => r.name)`)) === JSON.stringify(['ぽかぽかおべんとう', 'やさいスープ', 'キラキラおにぎり', 'バターさかなソテー', 'うみのミネラルしる', 'きなこだんご']));
check('組み合わせの計算(栄養・効果)は変わっていない',
  life(`computeComboMeal('タイ', 'herb').critBonus`) === 0.12
  && life(`computeComboMeal('ブリ', 'nuts').atkMult`) === 1.15
  && life(`computeComboMeal('アジ', 'vegetable').uses`) === 2);
life(`cookComboMeal('タイ', 'herb')`);
check('組み合わせ料理を作ると名前つきでおべんとうになる',
  life(`cookedMeals.length`) === 1 && life(`cookedMeals[0].name`) === 'ハーブソテー'
  && life(`cookedMeals[0].fishName`) === 'タイ');
check('出来上がりの表示にも新しい名前が出る', lifeElements.get('cooking-result').textContent.includes('ハーブソテー'));
{
  // 旧おまつり限定メニューの所持分は、効果インライン保存のまま使える
  life(`addCookedMeal({ name: 'おまつりやきとり', description: '攻撃力が15%アップ', atkMult: 1.15, poisonResist: 0, critBonus: 0, uses: 1, nutrient: 'protein' })`);
  check('できあがりのおべんとうを1つ追加できる(旧限定メニューの所持分)',
    life(`cookedMeals.length`) === 2 && life(`cookedMeals[1].name`) === 'おまつりやきとり'
    && life(`getCookingSaveState().activeMealName`) === 'おまつりやきとり');
  const saved = life(`getCookingSaveState()`);
  life(`restoreCookingSaveState({ cookedMeals: [], activeMealName: null })`);
  check('おべんとうを全部消せる', life(`cookedMeals.length`) === 0);
  life('restoreCookingSaveState(' + JSON.stringify(saved) + ')');
  check('追加したおべんとうはセーブ・復元できる(栄養つき)',
    life(`cookedMeals.length`) === 2 && life(`cookedMeals[1].nutrient`) === 'protein'
    && life(`getCookingSaveState().activeMealName`) === 'おまつりやきとり');
  life(`addCookedMeal(null)`);
  life(`addCookedMeal({ name: 'こわれたおべんとう' })`);
  check('おかしなおべんとうは追加されない', life(`cookedMeals.length`) === 2);
}

// ---------- 海賊C: オアシスの交換モーダル ----------
console.log('--- 海賊C: オアシスの実り交換(一覧モーダル) ---');
const harvestTradesMatch = eventSrc.match(/const HARVEST_TRADES[^=]*= \[[\s\S]*?\n\];/);
check('実り交換の品目表が1つにまとまっている', !!harvestTradesMatch);
function makeTradeCtx(compostInit) {
  const compostState = { berries: compostInit.berries || 0, nuts: compostInit.nuts || 0, growth: 0 };
  const harvestCalls = [];
  const baitCalls = [];
  const toasts = [];
  const dialogues = [];
  const registry = {};
  const created = [];
  function fakeEl(id) {
    const el = {
      id, innerHTML: '', textContent: '', style: {},
      classList: { add() {}, remove() {} },
      addEventListener() {},
      setAttribute() {},
    };
    return el;
  }
  ['harvest-trade-modal', 'harvest-trade-box'].forEach(id => { registry[id] = fakeEl(id); });
  const ctx = {
    console,
    consumables: { potion: 0, mpPotion: 0, revive: 0 },
    document: {
      getElementById: (id) => registry[id] || null,
      createElement: () => { const el = fakeEl(''); created.push(el); return el; },
      body: { appendChild() {} },
      addEventListener() {},
    },
    window: {
      getCompostSaveState: () => ({ ...compostState }),
      restoreCompostSaveState: (s) => { compostState.berries = s.berries; compostState.nuts = s.nuts; compostState.growth = s.growth; },
      getFieldHarvestCounts: () => ({ vegetable: 1, herb: 0, berries: compostState.berries, nuts: compostState.nuts }),
      grantFieldHarvest: (kind, n) => { harvestCalls.push([kind, n]); },
      addFishingBait: (n) => { baitCalls.push(n); },
      baitCount: 2,
      coins: 0,
      playerEquipInventory: [],
      updateCurrencyUI() {},
      saveGame() {},
      showToast: (m) => toasts.push(m),
      showDialogue: (lines) => { dialogues.push(lines); },
      SFX: { coin() {} },
    },
  };
  vm.createContext(ctx);
  const code = (harvestTradesMatch ? harvestTradesMatch[0] + '\n' : '')
    + extractFunction(eventSrc, 'function tradeHarvestItem(') + '\n'
    + extractFunction(eventSrc, 'function ensureHarvestTradeModal(') + '\n'
    + extractFunction(eventSrc, 'function renderHarvestTradeModal(') + '\n'
    + extractFunction(eventSrc, 'function closeHarvestTradeModal(') + '\n'
    + extractFunction(eventSrc, 'function openHarvestTradeModal(');
  const fns = runJsIn(ctx, code, '{ tradeHarvestItem, openHarvestTradeModal, closeHarvestTradeModal }');
  return { ctx, compost: compostState, harvestCalls, baitCalls, toasts, dialogues, registry, fns };
}
{
  const t = makeTradeCtx({ berries: 5, nuts: 3 });
  const trades = runJsIn(t.ctx, (harvestTradesMatch ? harvestTradesMatch[0] : ''), 'HARVEST_TRADES');
  check('交換品目が10品ある(既存5品＋循環3品＋家具2品)', trades.length === 10, `count=${trades.length}`);
  check('家具の品目2品(干し網・看板)と値段が入っている',
    trades.find(x => x.id === 'deco-dryingnet').costBerries === 2 && trades.find(x => x.id === 'deco-dryingnet').costNuts === 2
    && trades.find(x => x.id === 'deco-signboard').costBerries === 3 && trades.find(x => x.id === 'deco-signboard').costNuts === 1);
  check('既存の5品と値段が残っている',
    trades.find(x => x.id === 'potion').costBerries === 1
    && trades.find(x => x.id === 'mpPotion').costBerries === 2
    && trades.find(x => x.id === 'revive').costNuts === 1
    && trades.find(x => x.id === 'coins').costNuts === 2
    && trades.find(x => x.id === 'charm').costBerries === 2 && trades.find(x => x.id === 'charm').costNuts === 2);
  check('循環の品目3品と値段が入っている',
    trades.find(x => x.id === 'vegetable').costBerries === 3
    && trades.find(x => x.id === 'herb').costNuts === 3
    && trades.find(x => x.id === 'bait').costBerries === 2);
  check('野いちご3こでやさい1こに交換できる',
    t.fns.tradeHarvestItem('vegetable') === true && t.compost.berries === 2
    && t.harvestCalls.some(c => c[0] === 'vegetable' && c[1] === 1));
  check('野いちご2こで魚のえさ5こに交換できる',
    t.fns.tradeHarvestItem('bait') === true && t.compost.berries === 0 && t.baitCalls.includes(5));
  check('木の実3こでハーブ1こに交換できる',
    t.fns.tradeHarvestItem('herb') === true && t.compost.nuts === 0 && t.harvestCalls.some(c => c[0] === 'herb' && c[1] === 1));
  check('実りが無くなると交換できない', t.fns.tradeHarvestItem('potion') === false && t.compost.berries === 0);
  check('既存の品目も交換できる(HPポーション)', (() => {
    const t2 = makeTradeCtx({ berries: 1, nuts: 0 });
    return t2.fns.tradeHarvestItem('potion') === true && t2.ctx.consumables.potion === 1 && t2.compost.berries === 0;
  })());
  check('知らない品目は交換できない', t.fns.tradeHarvestItem('nope') === false);
  check('交換のトーストが出る', t.toasts.some(x => x.includes('やさい')));
}
{
  const t = makeTradeCtx({ berries: 3, nuts: 0 });
  t.fns.openHarvestTradeModal();
  check('実りがあると交換モーダルが開く', t.registry['harvest-trade-modal'].style.display === 'flex');
  const html = t.registry['harvest-trade-box'].innerHTML;
  check('交換モーダルに全品が並ぶ',
    html.includes('HPポーション') && html.includes('旅人の守り') && html.includes('やさい ×1')
    && html.includes('ハーブ ×1') && html.includes('魚のえさ ×5'));
  check('交換モーダルに実りの在庫と素材が見える', html.includes('野いちご 3こ') && html.includes('やさい 1こ') && html.includes('えさ 2こ'));
  check('買えない品目はボタンが押せない(木の実が無いのでハーブは買えない)', html.includes("tradeHarvestItem('herb')") && html.includes('実りが たりないよ'));
  t.fns.closeHarvestTradeModal();
  check('交換モーダルを閉じられる', t.registry['harvest-trade-modal'].style.display === 'none');
  const t2 = makeTradeCtx({ berries: 0, nuts: 0 });
  t2.fns.openHarvestTradeModal();
  check('実りが無いとモーダルは開かず案内の会話が出る',
    t2.registry['harvest-trade-modal'].style.display !== 'flex' && t2.dialogues.length === 1
    && t2.dialogues[0].some(l => l.text.includes('野いちご')));
}

// ---------- 海賊C: 海賊と船長の影の報酬 ----------
console.log('--- 海賊C: 海賊と船長の影の報酬 ---');
function makeDefeatCtx() {
  const compostState = { berries: 0, nuts: 0, growth: 0 };
  const harvestCalls = [];
  const toasts = [];
  const ctx = {
    console,
    consumables: { potion: 0, mpPotion: 0, revive: 0 },
    window: {
      getCompostSaveState: () => compostState,
      restoreCompostSaveState: (s) => { compostState.berries = s.berries; compostState.nuts = s.nuts; compostState.growth = s.growth; },
      coins: 0, updateCurrencyUI() {}, saveGame() {}, showToast: (m) => toasts.push(m),
      grantFieldHarvest: (kind, n) => { harvestCalls.push([kind, n]); },
      SFX: { hitBig() {} },
      showDialogue: () => {},
    },
  };
  vm.createContext(ctx);
  return { ctx, compost: compostState, harvestCalls, toasts };
}
function makeFoe(kind) {
  return {
    g: { visible: true, position: { set() {} }, rotation: { y: 0 }, userData: {} }, x: 0, z: 0, t: 0, seed: 0, spawnCount: 0,
    m: 0, tm: 1, dashX: 0, dashZ: 0, dashTravelled: 0, dashPattern: 0, dashSide: 1,
    archetype: 0, attackRange: 10, windupDuration: 0.5, recoveryDuration: 1, chaseSpeed: 3,
    coordinationCooldown: 0, flankX: 0, flankZ: 0, arms: [], alive: true,
    kind, baseColor: 0x6b3fa0, marker: null,
  };
}
{
  const scaleSrc = extractFunction(eventSrc, 'function scaleCoinForEvent(');
  const defeatSrc = extractFunction(eventSrc, 'function defeatEventGardenFoe(');
  const todaySrc = extractFunction(eventSrc, 'function getEventGardenToday(');
  const targetSrc = extractFunction(eventSrc, 'function getEventGardenDailyGoalTarget(');
  const dailySrc = extractFunction(eventSrc, 'function updateEventGardenDailyGoal(');
  const milestonesMatch = eventSrc.match(/const PIRATE_MILESTONES[^=]*= \[[\s\S]*?\n\];/);
  check('海賊の撃破関数が抜き出せる', !!scaleSrc && !!defeatSrc);
  if (scaleSrc && defeatSrc) {
    const t = makeDefeatCtx();
    const code = 'let eventGardenProgress = { piratesDefeated: 0, claimedMilestones: [] };\n'
      + 'let eventGardenBoss = null;\nfunction updateEventGardenQuestHud(){}\nfunction spawnGardenBurst(){}\n'
      + (milestonesMatch ? milestonesMatch[0] + '\n' : '')
      + scaleSrc + '\n' + todaySrc + '\n' + targetSrc + '\n' + dailySrc + '\n' + defeatSrc;
    const defeat = runJsIn(t.ctx, code, 'defeatEventGardenFoe');
    defeat(makeFoe(1)); // レア
    check('レアな海賊を倒すとやさい1こもらえる',
      t.harvestCalls.some(c => c[0] === 'vegetable' && c[1] === 1) && t.toasts.some(x => x.includes('やさい+1')));
    defeat(makeFoe(0)); // ふつう
    check('ふつうの海賊では素材はもらえない', t.harvestCalls.length === 1);
    defeat(makeFoe(2)); // 実り
    check('実りの海賊では素材はもらえない(実りそのものが多い)', t.harvestCalls.length === 1);
    check('海賊の報酬で丘の成長は増えない', t.compost.growth === 0);
  }
}
{
  const scaleSrc = extractFunction(eventSrc, 'function scaleCoinForEvent(');
  const bossSrc = extractFunction(eventSrc, 'function defeatEventGardenBoss(');
  const captainMilestonesMatch = eventSrc.match(/const CAPTAIN_MILESTONES[^=]*= \[[\s\S]*?\n\];/);
  check('船長の影の撃破関数が抜き出せる', !!scaleSrc && !!bossSrc);
  if (scaleSrc && bossSrc) {
    const t = makeDefeatCtx();
    const codeFirst = 'let eventGardenProgress = { bossCleared: false, bossWins: 0, claimedBossMilestones: [], killsSinceBoss: 7 };\n'
      + 'let eventGardenBoss = { visible: true, position: { x: 0, z: 0 } };\n'
      + 'function updateEventGardenQuestHud(){}\nfunction spawnGardenBurst(){}\n'
      + (captainMilestonesMatch ? captainMilestonesMatch[0] + '\n' : '')
      + scaleSrc + '\n' + bossSrc;
    const defeatFirst = runJsIn(t.ctx, codeFirst, 'defeatEventGardenBoss');
    defeatFirst();
    check('船長の影の初回撃破でやさい2こ・ハーブ1こもらえる',
      t.harvestCalls.some(c => c[0] === 'vegetable' && c[1] === 2)
      && t.harvestCalls.some(c => c[0] === 'herb' && c[1] === 1)
      && t.toasts.some(x => x.includes('やさい+2・ハーブ+1')));

    const t2 = makeDefeatCtx();
    const codeRepeat = 'let eventGardenProgress = { bossCleared: true, bossWins: 2, claimedBossMilestones: [], killsSinceBoss: 7 };\n'
      + 'let eventGardenBoss = { visible: true, position: { x: 0, z: 0 } };\n'
      + 'function updateEventGardenQuestHud(){}\nfunction spawnGardenBurst(){}\n'
      + (captainMilestonesMatch ? captainMilestonesMatch[0] + '\n' : '')
      + scaleSrc + '\n' + bossSrc;
    const defeatRepeat = runJsIn(t2.ctx, codeRepeat, 'defeatEventGardenBoss');
    defeatRepeat();
    check('船長の影の再戦ではやさい1こもらえる(ハーブはなし)',
      t2.harvestCalls.some(c => c[0] === 'vegetable' && c[1] === 1)
      && !t2.harvestCalls.some(c => c[0] === 'herb')
      && t2.toasts.some(x => x.includes('やさい+1')));
    check('船長3勝の追加報酬は残っている(HPポーション3こ)',
      t2.ctx.consumables.potion === 3 && t2.toasts.some(x => x.includes('船長3勝達成')));
  }
}

// ---------- 既存の仕組みが残っている ----------
console.log('--- 既存の仕組みが残っている ---');
check('おまつりへの導線が残っていない',
  !eventSrc.includes('openFestivalModal') && !eventSrc.includes('おまつり屋台通りへ'));
check('海賊: ひろい屋から実りの交換が開ける', /function talkToForageNpcInGarden[\s\S]*?openHarvestTradeModal/.test(eventSrc));
check('海賊: ひろい屋の案内に畑への導線が無い', !eventSrc.includes('島の「畑」も見てみてね'));
check('海賊: 103章の報酬とフィナーレが残っている', /function grantEventMarketClearRewards/.test(eventSrc) && /function runEventMarketFinale/.test(eventSrc));
check('海賊: 3種類の海賊と目印が残っている', /f\.kind = kindRoll === 7 \? 1 : kindRoll === 3 \? 2 : 0/.test(eventSrc) && /f\.marker\.visible = f\.kind !== 0/.test(eventSrc));
check('海賊: 船長の影の逃げと間隔が残っている',
  /船長の影は 影にまぎれて 逃げた/.test(eventSrc)
  && /eventGardenBossCooldown = eventGardenBossHp === 2 \? 1\.05 : 1\.35/.test(eventSrc)
  && /eventGardenBossHp <= 1 && distance < 5/.test(eventSrc));
{
  const restoreSrc = extractFunction(eventSrc, 'function restoreEventGardenSaveState(');
  const getSrc = extractFunction(eventSrc, 'function getEventGardenSaveState(');
  check('再戦カウンターのセーブ・復元関数が抜き出せる', !!restoreSrc && !!getSrc);
  if (restoreSrc && getSrc) {
    const ctx = { console, window: {} };
    vm.createContext(ctx);
    const code = 'let eventGardenProgress = {};\nfunction updateEventGardenQuestHud(){}\n' + restoreSrc + '\n' + getSrc;
    const fns = runJsIn(ctx, code, '{ restoreEventGardenSaveState, getEventGardenSaveState }');
    fns.restoreEventGardenSaveState({ killsSinceBoss: 5, marketClears: 2, piratesDefeated: 9 });
    check('再戦カウンターがセーブ・復元される', fns.getEventGardenSaveState().killsSinceBoss === 5);
    fns.restoreEventGardenSaveState({});
    check('旧セーブ(未設定)でも復元できる', fns.getEventGardenSaveState().killsSinceBoss === 0);
  }
}
{
  const grantSrc = extractFunction(eventSrc, 'function grantEventChapterRewards(');
  const marketSrc = extractFunction(eventSrc, 'function grantEventMarketClearRewards(');
  const scaleSrc = extractFunction(eventSrc, 'function scaleCoinForEvent(');
  check('市場報酬の関数が抜き出せる', !!grantSrc && !!marketSrc && !!scaleSrc);
  if (grantSrc && marketSrc && scaleSrc) {
    const compostState = { berries: 0, nuts: 0, growth: 0 };
    const ctx = {
      console,
      window: {
        getCompostSaveState: () => compostState,
        restoreCompostSaveState: (s) => { compostState.berries = s.berries; compostState.nuts = s.nuts; compostState.growth = s.growth; },
        coins: 0, updateCurrencyUI() {}, saveGame() {}, showToast() {},
      },
    };
    vm.createContext(ctx);
    const code = 'let eventGardenProgress = { marketClears: 0, claimedMarketMilestones: [] };\nfunction updateEventGardenQuestHud(){}\n'
      + scaleSrc + '\n' + grantSrc + '\n' + marketSrc;
    const grant = runJsIn(ctx, code, 'grantEventMarketClearRewards');
    const first = grant();
    check('市場初回クリアで報酬が出る(野いちご9・木の実7)', first.firstClear === true && compostState.berries === 9 && compostState.nuts === 7);
    check('市場報酬にまつりの実りが含まれない', !first.messages.some(m => m.includes('まつりの実り')) && !('festivalFruits' in compostState));
  }
}
check('料理C: 組み合わせの材料と相性ぴったりが残っている',
  lifeSrc.includes('COMBO_INGREDIENTS') && lifeSrc.includes('相性ぴったり') && lifeSrc.includes('computeComboMeal'));

// ---------- 実り交換モーダルの見た目と、おまつり・畑CSSの除去 ----------
{
  check('実り交換モーダルの描画クラスがある',
    eventSrc.includes('harvest-trade-title') && eventSrc.includes('harvest-trade-stock')
    && eventSrc.includes('harvest-trade-item'));
  check('おまつり・畑のCSSが残っていない',
    !cssSrc.includes('.festival-') && !cssSrc.includes('#field-modal')
    && !cssSrc.includes('.field-crop') && !cssSrc.includes('.field-match-note'));
}
check('npm test のチェーンに新しいテストが追加されている', packageJson.includes('test_pirate_material_cycle.js'));

console.log(`\n海賊・素材循環のテスト: ${failed === 0 ? 'all passed' : failed + '件 不合格'}`);
process.exit(failed ? 1 : 0);
