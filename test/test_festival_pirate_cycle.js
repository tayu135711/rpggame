/**
 * test/test_festival_pirate_cycle.js — 海賊C・おまつりC (2026/12/03 zip ct 追加)
 * 海賊C: オアシスの実り交換を一覧モーダル化し、循環の品目(やさい・ハーブ・魚のえさ)を追加。
 *   レアな海賊と船長の影の報酬に畑の収穫物を追加。ひろい屋から畑への案内。
 * おまつりC: おまつりモーダルに「実りの屋台」を追加(実り→畑の収穫物・限定おべんとう2品)。
 *   「わたす」した栄養が畑の作物の栄養と合うと たい肥+1。
 * 磨き: 組み合わせ料理に材料ごとの名前を付ける(タイのハーブソテー など)。
 * 実行方法: node test/test_festival_pirate_cycle.js
 * festival-stage.ts は vm で動かし、event-stage.ts と island-compost.ts / island-life.ts は
 * 関数を抜き出して動かす。既存のおまつりA・B、海賊A・B、堆肥C・料理Cの仕組みもここで再確認する。
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const festivalSrc = fs.readFileSync(path.join(root, 'js', 'festival-stage.ts'), 'utf8');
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

// 抜き出したTS関数をJSへ変換し、与えた vm コンテキストの中で実行して返す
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

// ---------- 土台: 畑の収穫物を直接もらう・作物の情報・たい肥を増やす ----------
console.log('--- 土台: 畑の収穫物・作物の情報・たい肥 ---');
const compostElements = new Map();
const compostSelectorElements = new Map();
const compostContext = {
  THREE: {
    Group, Mesh, MeshStandardMaterial: class {}, SphereGeometry: Geometry, ConeGeometry: Geometry, CylinderGeometry: Geometry,
  },
  islandScene: { add() {} },
  document: {
    getElementById(id) {
      if (!compostElements.has(id)) compostElements.set(id, makeElement());
      return compostElements.get(id);
    },
    querySelector(selector) {
      if (!compostSelectorElements.has(selector)) compostSelectorElements.set(selector, makeElement());
      return compostSelectorElements.get(selector);
    },
  },
  window: { setTimeout() { return 1; }, clearTimeout() {} },
  playScreenTransition(scene, enter) { enter(); },
  box: [],
  party: [],
  FRESHNESS_STATUS: { SPOILED: 'SPOILED' },
  isFreshnessTarget: fighter => !!fighter.freshnessTarget,
  getDeadlineType: fighter => fighter.deadlineType,
  getFreshnessStatus: fighter => fighter.status,
  openConfirmDialog: (opts) => { if (opts && typeof opts.onYes === 'function') opts.onYes(); },
  showToast() {},
  renderBoxRoster() {},
  saveGame: () => true,
  SFX: { save() {}, coin() {} },
  fishStock: [],
  getFishFreshnessStatus: f => f.status,
  consumeOneFish: (mode, kind) => {
    const i = compostContext.fishStock.findIndex(f => f.status === kind);
    if (i < 0) return null;
    return compostContext.fishStock.splice(i, 1)[0];
  },
};
vm.createContext(compostContext);
vm.runInContext(transformSync('island-compost.ts', compostSrc).code, compostContext);
const compost = (expr) => vm.runInContext(expr, compostContext);

compost(`restoreCompostSaveState({ growth: 0, berries: 0, nuts: 0 })`);
compost(`restoreFieldSaveState({ crop: null, vegetable: 0, herb: 0 })`);
compost(`grantFieldHarvest('vegetable', 2)`);
check('畑の収穫物(やさい)を直接もらえる', compost(`getFieldSaveState().vegetable`) === 2);
compost(`grantFieldHarvest('herb', 1)`);
check('畑の収穫物(ハーブ)を直接もらえる', compost(`getFieldSaveState().herb`) === 1);
compost(`grantFieldHarvest('nuts', 3)`);
check('畑の収穫物(木の実)は木の実の財布に入る', compost(`getCompostSaveState().nuts`) === 3);
compost(`grantFieldHarvest('vegetable', 0)`);
compost(`grantFieldHarvest('herb', -2)`);
check('0以下の収穫物はもらえない', compost(`getFieldSaveState().vegetable`) === 2 && compost(`getFieldSaveState().herb`) === 1);
check('何も植えていないとき作物の情報は null', compost(`getFieldCropInfo()`) === null);
compost(`restoreCompostSaveState({ growth: 0, berries: 2, nuts: 0 })`);
compost(`plantFieldCrop('herb')`);
{
  const info = compost(`getFieldCropInfo()`);
  check('育てている作物の情報が分かる(ハーブ・ミネラル)', info && info.kind === 'herb' && info.name === 'ハーブ' && info.nutrient === 'mineral', JSON.stringify(info));
}
compost(`addCompostGrowth(2)`);
check('たい肥を直接増やせる', compost(`getCompostSaveState().growth`) === 2);
compost(`addFieldFertilizer('berry')`);
check('たい肥を増やしたあとも肥料の相性は残っている(野いちご→ハーブで+2)', compost(`getCompostSaveState().growth`) === 4 && compost(`getCompostSaveState().berries`) === 1);
compost(`restoreCompostSaveState({ growth: 0, berries: 0, nuts: 0 })`);
compost(`restoreFieldSaveState({ crop: null, vegetable: 0, herb: 0 })`);
check('畑の状態はセーブ・復元できる(形は変わらない)',
  JSON.stringify(compost(`getFieldSaveState()`)) === JSON.stringify({ crop: null, vegetable: 0, herb: 0, melon: 0 }));

// ---------- 磨き: 組み合わせ料理の名前 ----------
console.log('--- 磨き: 組み合わせ料理の名前 ---');
const lifeElements = new Map();
const fieldStock = { vegetable: 3, herb: 2, nuts: 2, berries: 1 };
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
  // おまつり限定メニューを追加する土台(addCookedMeal)
  life(`addCookedMeal({ name: 'おまつりやきとり', description: '攻撃力が15%アップ', atkMult: 1.15, poisonResist: 0, critBonus: 0, uses: 1, nutrient: 'protein' })`);
  check('おべんとうを1つ追加できる(おまつり限定メニュー用)',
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

// ---------- おまつりC: festival-stage.ts を vm で動かす ----------
function makeFestivalCycleEnv(fixedDay) {
  const toasts = [];
  const growthCalls = [];
  const addedMeals = [];
  const compost = { berries: 5, nuts: 3, growth: 0 };
  const field = { vegetable: 1, herb: 0, berries: 5, nuts: 3 };
  let cropInfo = { kind: 'vegetable', name: 'やさい', nutrient: 'vitamin' };
  const elements = new Map();
  const ctx = {
    console,
    document: {
      getElementById: (id) => {
        if (!elements.has(id)) elements.set(id, makeElement());
        return elements.get(id);
      },
      createElement: () => makeElement(),
      body: { appendChild() {}, classList: { add() {}, remove() {} } },
      addEventListener() {},
    },
    nutrientBuffer: [],
    NUTRIENT_NAMES: { protein: 'たんぱく質', fat: '脂質', carb: '炭水化物', vitamin: 'ビタミン', mineral: 'ミネラル' },
    consumeNutrient(n) { const i = ctx.nutrientBuffer.indexOf(n); if (i < 0) return false; ctx.nutrientBuffer.splice(i, 1); return true; },
    updateNutritionStatusUI() {},
    getRandomQuizQuestion: () => ({ question: 'テストの説明文。', correctAnswer: '答え', correctTitle: 'タイトル', correctContent: '本文', options: ['答え', 'はずれ1', 'はずれ2', 'はずれ3'] }),
  };
  if (fixedDay) { const RealDate = Date; ctx.Date = function () { return new RealDate(fixedDay + 'T12:00:00'); }; }
  ctx.window = ctx;
  ctx.consumables = { potion: 0, mpPotion: 0, revive: 0 };
  ctx.window.playerEquipInventory = [];
  ctx.window.coins = 0;
  ctx.window.showToast = (m) => toasts.push(m);
  ctx.window.saveGame = () => {};
  ctx.window.SFX = { coin() {} };
  ctx.window.getCompostSaveState = () => ({ growth: compost.growth, berries: compost.berries, nuts: compost.nuts });
  ctx.window.restoreCompostSaveState = (s) => { compost.berries = s.berries; compost.nuts = s.nuts; compost.growth = s.growth; };
  ctx.window.getFieldHarvestCounts = () => ({ ...field });
  ctx.window.grantFieldHarvest = (kind, n) => { field[kind] = (field[kind] || 0) + n; };
  ctx.window.getFieldCropInfo = () => cropInfo;
  ctx.window.setCropInfo = (v) => { cropInfo = v; };
  ctx.window.addCompostGrowth = (n) => { compost.growth += n; growthCalls.push(n); };
  ctx.window.addCookedMeal = (meal) => { addedMeals.push(meal); };
  vm.createContext(ctx);
  vm.runInContext(transformSync(path.join(root, 'js', 'festival-stage.ts'), festivalSrc).code, ctx, { filename: 'festival-stage.ts' });
  return { ctx, toasts, growthCalls, addedMeals, compost, field, elements, ev: (s) => vm.runInContext(s, ctx) };
}

// 大あたりの日でも特別な屋台でもない日を探す(ごほうびの基本額で検証するため)
function findPlainDay() {
  const probe = makeFestivalCycleEnv();
  for (let d = 1; d <= 28; d++) {
    const k = `2026-12-${String(d).padStart(2, '0')}`;
    const stall = probe.ev(`getFestivalTodayStalls("${k}").filter(s => s.need !== "balanced")[0]`);
    if (!probe.ev(`isFestivalLuckyDay("${k}")`) && probe.ev(`getFestivalSpecialStallId("${k}")`) !== stall.id) return { day: k, stall };
  }
  return null;
}
// ビタミンの屋台とビタミンでない屋台が両方ある日を探す(わたす→畑のボーナス検証用)
function findVitaminDay() {
  const probe = makeFestivalCycleEnv();
  for (let d = 1; d <= 28; d++) {
    const k = `2026-12-${String(d).padStart(2, '0')}`;
    const stalls = probe.ev(`getFestivalTodayStalls("${k}")`);
    const withVitamin = stalls.find(s => s.need !== 'balanced' && s.need.includes('vitamin'));
    const withoutVitamin = stalls.find(s => s.need !== 'balanced' && !s.need.includes('vitamin'));
    if (withVitamin && withoutVitamin) return { day: k, withVitamin, withoutVitamin };
  }
  return null;
}

console.log('--- おまつりC: 実りの屋台 ---');
{
  const env = makeFestivalCycleEnv('2026-12-05');
  env.ev('restoreFestivalSaveState({})');
  env.ev('renderFestivalModal()');
  const html = env.elements.get('festival-box').innerHTML;
  check('おまつりモーダルに「実りの屋台」が出る', html.includes('実りの屋台'));
  check('実りの在庫と畑の収穫物が見える', html.includes('野いちご 5こ') && html.includes('木の実 3こ') && html.includes('やさい 1こ'));
  check('畑で育てている作物と相性の栄養が見える', html.includes('やさい') && html.includes('ビタミンと相性ぴったり'));
  check('実りの屋台に限定おべんとう2品が並ぶ', html.includes('おまつりやきとり') && html.includes('まつりのかき氷'));
  check('実りの屋台の交換ボタンがある', html.includes("tradeFestivalHarvest('fest-yakitori')") && html.includes("tradeFestivalHarvest('fest-vegetable')"));
}
{
  // 限定おべんとう: おまつりやきとり(野いちご2・木の実1 → たんぱく質・攻撃×1.15)
  const env = makeFestivalCycleEnv('2026-12-05');
  const ok = env.ev(`tradeFestivalHarvest('fest-yakitori')`);
  check('おまつりやきとりを実りで交換できる', ok === true && env.compost.berries === 3 && env.compost.nuts === 2, `berries=${env.compost.berries} nuts=${env.compost.nuts}`);
  check('おまつりやきとりはおべんとうになる(たんぱく質・攻撃×1.15・1食)',
    env.addedMeals.length === 1 && env.addedMeals[0].name === 'おまつりやきとり'
    && env.addedMeals[0].nutrient === 'protein' && env.addedMeals[0].atkMult === 1.15 && env.addedMeals[0].uses === 1);
  check('交換のトーストが出る', env.toasts.some(t => t.includes('おまつりやきとり')));
  // まつりのかき氷(野いちご3 → ビタミン・食中毒耐性+0.4)
  const ok2 = env.ev(`tradeFestivalHarvest('fest-kakigori')`);
  check('まつりのかき氷を実りで交換できる', ok2 === true && env.compost.berries === 0, `berries=${env.compost.berries}`);
  check('まつりのかき氷はおべんとうになる(ビタミン・食中毒耐性+0.4)',
    env.addedMeals.length === 2 && env.addedMeals[1].name === 'まつりのかき氷'
    && env.addedMeals[1].nutrient === 'vitamin' && env.addedMeals[1].poisonResist === 0.4);
}
{
  // 畑の収穫物への交換と、実りが足りないとき
  const env = makeFestivalCycleEnv('2026-12-05');
  env.compost.berries = 3;
  env.compost.nuts = 3;
  const okVeg = env.ev(`tradeFestivalHarvest('fest-vegetable')`);
  check('野いちご3こでやさい1こに交換できる', okVeg === true && env.compost.berries === 0 && env.field.vegetable === 2, `berries=${env.compost.berries} vegetable=${env.field.vegetable}`);
  const okHerb = env.ev(`tradeFestivalHarvest('fest-herb')`);
  check('木の実3こでハーブ1こに交換できる', okHerb === true && env.compost.nuts === 0 && env.field.herb === 1, `nuts=${env.compost.nuts} herb=${env.field.herb}`);
  const okPoor = env.ev(`tradeFestivalHarvest('fest-vegetable')`);
  check('実りが足りないと交換できない', okPoor === false && env.field.vegetable === 2);
  check('知らない品目は交換できない', env.ev(`tradeFestivalHarvest('nope')`) === false);
}

console.log('--- おまつりC: 「わたす」と畑の循環 ---');
{
  const vday = findVitaminDay();
  check('検証用の日(ビタミンの屋台とそうでない屋台がある日)が見つかる', !!vday);
  if (vday) {
    const env = makeFestivalCycleEnv(vday.day);
    env.ev('restoreFestivalSaveState({})');
    // やさい(ビタミン)を育てているとき、ビタミンの屋台にわたすと たい肥+1
    env.ctx.nutrientBuffer.push(...vday.withVitamin.need);
    env.ev(`serveFestivalStall("${vday.withVitamin.id}")`);
    check('わたした栄養が畑の作物の栄養と合うと たい肥+1', env.growthCalls.length === 1 && env.growthCalls[0] === 1 && env.compost.growth === 1, `growthCalls=${JSON.stringify(env.growthCalls)}`);
    check('相性ぴったりのトーストが出る', env.toasts.some(t => t.includes('たい肥+1')));
    // 合わない栄養の屋台では増えない
    env.ctx.nutrientBuffer.push(...vday.withoutVitamin.need);
    env.ev(`serveFestivalStall("${vday.withoutVitamin.id}")`);
    check('合わない栄養の屋台では たい肥は増えない', env.growthCalls.length === 1 && env.compost.growth === 1);
  }
  // 畑で何も育てていないときはボーナスなし
  const env2 = makeFestivalCycleEnv(vday ? vday.day : '2026-12-05');
  env2.ev('restoreFestivalSaveState({})');
  env2.ctx.setCropInfo(null);
  const stall = env2.ev('getFestivalTodayStalls().filter(s => s.need !== "balanced")[0]');
  env2.ctx.nutrientBuffer.push(...stall.need);
  env2.ev(`serveFestivalStall("${stall.id}")`);
  check('畑で何も育てていないときはボーナスなし', env2.growthCalls.length === 0);
}
{
  // 実りの在庫を持つ仕組みが無い環境では、実りの屋台の欄は出さず、従来どおり動く
  const toasts = [];
  const ctx = {
    console,
    document: {
      getElementById: (id) => {
        if (id === 'festival-box') return ctx._box;
        return null;
      },
      createElement: () => makeElement(),
      body: { appendChild() {}, classList: { add() {}, remove() {} } },
      addEventListener() {},
    },
    nutrientBuffer: [],
    NUTRIENT_NAMES: { protein: 'たんぱく質', fat: '脂質', carb: '炭水化物', vitamin: 'ビタミン', mineral: 'ミネラル' },
    consumeNutrient(n) { const i = ctx.nutrientBuffer.indexOf(n); if (i < 0) return false; ctx.nutrientBuffer.splice(i, 1); return true; },
    updateNutritionStatusUI() {},
    getRandomQuizQuestion: () => null,
  };
  ctx._box = makeElement();
  ctx.window = ctx;
  ctx.consumables = { potion: 0, mpPotion: 0, revive: 0 };
  ctx.window.playerEquipInventory = [];
  ctx.window.coins = 0;
  ctx.window.showToast = (m) => toasts.push(m);
  ctx.window.saveGame = () => {};
  vm.createContext(ctx);
  vm.runInContext(transformSync(path.join(root, 'js', 'festival-stage.ts'), festivalSrc).code, ctx, { filename: 'festival-stage.ts' });
  const ev = (s) => vm.runInContext(s, ctx);
  ev('restoreFestivalSaveState({})');
  ev('renderFestivalModal()');
  check('実りの仕組みが無い環境では実りの屋台の欄は出ない(従来どおり)', !ctx._box.innerHTML.includes('実りの屋台'));
  const plain = findPlainDay();
  if (plain) {
    const env = makeFestivalCycleEnv(plain.day);
    env.ev('restoreFestivalSaveState({})');
    const stall = env.ev('getFestivalTodayStalls().filter(s => s.need !== "balanced")[0]');
    env.ctx.nutrientBuffer.push(...stall.need);
    const before = stall.reward.kind === 'coins' ? env.ctx.coins : env.ctx.consumables[stall.reward.key];
    env.ev(`serveFestivalStall("${stall.id}", false)`);
    const after = stall.reward.kind === 'coins' ? env.ctx.coins : env.ctx.consumables[stall.reward.key];
    check('ふつうの日のごほうびの基本額は変わらない', after - before === stall.reward.amount, `gained=${after - before} base=${stall.reward.amount}`);
  } else {
    check('検証用のふつうの日が見つかる', false);
  }
}

// ---------- 海賊C: オアシスの交換モーダル ----------
console.log('--- 海賊C: オアシスの実り交換(一覧モーダル) ---');
const harvestTradesMatch = eventSrc.match(/const HARVEST_TRADES[^=]*= \[[\s\S]*?\n\];/);
check('実り交換の品目表が1つにまとまっている', !!harvestTradesMatch);
function makeTradeCtx(compostInit) {
  const compost = { berries: compostInit.berries || 0, nuts: compostInit.nuts || 0, growth: 0 };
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
    // 2026/12/03 変更(バグ修正の弾・大2): 薬は consumables に入る(playerInventory は未定義)。
    consumables: { potion: 0, mpPotion: 0, revive: 0 },
    document: {
      getElementById: (id) => registry[id] || null,
      createElement: () => { const el = fakeEl(''); created.push(el); return el; },
      body: { appendChild() {} },
      addEventListener() {},
    },
    window: {
      getCompostSaveState: () => ({ ...compost }),
      restoreCompostSaveState: (s) => { compost.berries = s.berries; compost.nuts = s.nuts; compost.growth = s.growth; },
      getFieldHarvestCounts: () => ({ vegetable: 1, herb: 0, berries: compost.berries, nuts: compost.nuts }),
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
  return { ctx, compost, harvestCalls, baitCalls, toasts, dialogues, registry, fns };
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
  // 交換の実行
  check('野いちご3こでやさい1こに交換できる',
    t.fns.tradeHarvestItem('vegetable') === true && t.compost.berries === 2
    && t.harvestCalls.some(c => c[0] === 'vegetable' && c[1] === 1));
  check('野いちご2こで魚のえさ5こに交換できる',
    t.fns.tradeHarvestItem('bait') === true && t.compost.berries === 0 && t.baitCalls.includes(5));
  check('実りが足りないと交換できない(ハーブは木の実3こ必要)',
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
  // モーダルの開閉
  const t = makeTradeCtx({ berries: 3, nuts: 0 });
  t.fns.openHarvestTradeModal();
  check('実りがあると交換モーダルが開く', t.registry['harvest-trade-modal'].style.display === 'flex');
  const html = t.registry['harvest-trade-box'].innerHTML;
  check('交換モーダルに全8品が並ぶ',
    html.includes('HPポーション') && html.includes('旅人の守り') && html.includes('やさい ×1')
    && html.includes('ハーブ ×1') && html.includes('魚のえさ ×5'));
  check('交換モーダルに実りの在庫と畑の収穫物が見える', html.includes('野いちご 3こ') && html.includes('やさい 1こ') && html.includes('えさ 2こ'));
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
function makeDefeatCtx(progressInit) {
  const compost = { berries: 0, nuts: 0, growth: 0 };
  const harvestCalls = [];
  const toasts = [];
  const ctx = {
    console,
    // 2026/12/03 変更(バグ修正の弾・大2): 薬は consumables に入る(playerInventory は未定義)。
    consumables: { potion: 0, mpPotion: 0, revive: 0 },
    window: {
      getCompostSaveState: () => compost,
      restoreCompostSaveState: (s) => { compost.berries = s.berries; compost.nuts = s.nuts; compost.growth = s.growth; },
      coins: 0, updateCurrencyUI() {}, saveGame() {}, showToast: (m) => toasts.push(m),
      grantFieldHarvest: (kind, n) => { harvestCalls.push([kind, n]); },
      SFX: { hitBig() {} },
      showDialogue: () => {},
    },
  };
  vm.createContext(ctx);
  return { ctx, compost, harvestCalls, toasts };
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
  // 2026/12/03 追加(バグ修正の弾・I5): 撃破まわりは addEventGardenGrowth も呼ぶので、一緒に抜き出す
  const growthSrc = extractFunction(eventSrc, 'function addEventGardenGrowth(');
  // 2026/12/03 追加(バグ修正の弾・大2): マイルストーンの表を関数内から外へ出したので、抜き出しも必要。
  const milestonesMatch = eventSrc.match(/const PIRATE_MILESTONES[^=]*= \[[\s\S]*?\n\];/);
  check('海賊の撃破関数が抜き出せる', !!scaleSrc && !!defeatSrc);
  if (scaleSrc && defeatSrc) {
    const t = makeDefeatCtx();
    const code = 'let eventGardenProgress = { piratesDefeated: 0, claimedMilestones: [] };\n'
      + 'let eventGardenBoss = null;\nfunction updateEventGardenQuestHud(){}\nfunction spawnGardenBurst(){}\n'
      + (milestonesMatch ? milestonesMatch[0] + '\n' : '')
      + (growthSrc || '') + '\n'
      + scaleSrc + '\n' + todaySrc + '\n' + targetSrc + '\n' + dailySrc + '\n' + defeatSrc;
    const defeat = runJsIn(t.ctx, code, 'defeatEventGardenFoe');
    defeat(makeFoe(1)); // レア
    check('レアな海賊を倒すとやさい1こもらえる',
      t.harvestCalls.some(c => c[0] === 'vegetable' && c[1] === 1) && t.toasts.some(x => x.includes('やさい+1')));
    defeat(makeFoe(0)); // ふつう
    check('ふつうの海賊では収穫物はもらえない', t.harvestCalls.length === 1);
    defeat(makeFoe(2)); // 実り
    check('実りの海賊では収穫物はもらえない(実りそのものが多い)', t.harvestCalls.length === 1);
  }
}
{
  // 船長の影: 初回と再戦
  const scaleSrc = extractFunction(eventSrc, 'function scaleCoinForEvent(');
  const bossSrc = extractFunction(eventSrc, 'function defeatEventGardenBoss(');
  // 2026/12/03 追加(バグ修正の弾・I5): 撃破まわりは addEventGardenGrowth も呼ぶので、一緒に抜き出す
  const growthSrc = extractFunction(eventSrc, 'function addEventGardenGrowth(');
  // 2026/12/03 追加(バグ修正の弾・大2): マイルストーンの表を関数内から外へ出したので、抜き出しも必要。
  const captainMilestonesMatch = eventSrc.match(/const CAPTAIN_MILESTONES[^=]*= \[[\s\S]*?\n\];/);
  check('船長の影の撃破関数が抜き出せる', !!scaleSrc && !!bossSrc);
  if (scaleSrc && bossSrc) {
    const t = makeDefeatCtx();
    const codeFirst = 'let eventGardenProgress = { bossCleared: false, bossWins: 0, claimedBossMilestones: [], killsSinceBoss: 7 };\n'
      + 'let eventGardenBoss = { visible: true, position: { x: 0, z: 0 } };\n'
      + 'function updateEventGardenQuestHud(){}\nfunction spawnGardenBurst(){}\n'
      + (captainMilestonesMatch ? captainMilestonesMatch[0] + '\n' : '')
      + (growthSrc || '') + '\n'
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
      + (growthSrc || '') + '\n'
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

// ---------- 既存の仕組みが残っている(おまつりA・B、海賊A・B、堆肥C・料理C) ----------
console.log('--- 既存の仕組みが残っている ---');
check('おまつり: 大あたりの日・特別な屋台の仕組みが残っている',
  /function isFestivalLuckyDay/.test(festivalSrc) && /function getFestivalSpecialStallId/.test(festivalSrc)
  && /function festivalRewardMult/.test(festivalSrc));
check('おまつり: スタンプ報酬(3・7・20・25・30)が残っている',
  /goal: 3,/.test(festivalSrc) && /goal: 7,/.test(festivalSrc) && /goal: 20,/.test(festivalSrc)
  && /goal: 25,/.test(festivalSrc) && /goal: 30,[\s\S]*?まつりのはっぴ/.test(festivalSrc));
check('おまつり: 「わたす」はクイズ経由のまま', /onclick="tryServeFestivalStall/.test(festivalSrc) && /getRandomQuizQuestion/.test(festivalSrc));
check('おまつり: 「おすそわけ」が残っている', /shareBoxMemberToFestival/.test(festivalSrc));
{
  const probe = makeFestivalCycleEnv();
  let luckyCount = 0;
  for (let d = 1; d <= 28; d++) if (probe.ev(`isFestivalLuckyDay("2026-12-${String(d).padStart(2, '0')}")`)) luckyCount++;
  check('大あたりの日がたまに来る(28日で1〜7日)', luckyCount >= 1 && luckyCount <= 7, `lucky=${luckyCount}`);
}
check('海賊: ひろい屋から実りの交換が開ける', /function talkToForageNpcInGarden[\s\S]*?openHarvestTradeModal/.test(eventSrc));
check('海賊: ひろい屋の案内に畑への導線が入っている', eventSrc.includes('島の「畑」も見てみてね'));
check('海賊: 103章の報酬とフィナーレが残っている', /function grantEventMarketClearRewards/.test(eventSrc) && /function runEventMarketFinale/.test(eventSrc));
check('海賊: 3種類の海賊と目印が残っている', /f\.kind = kindRoll === 7 \? 1 : kindRoll === 3 \? 2 : 0/.test(eventSrc) && /f\.marker\.visible = f\.kind !== 0/.test(eventSrc));
check('海賊: 船長の影の逃げと間隔が残っている',
  /船長の影は 影にまぎれて 逃げた/.test(eventSrc)
  && /eventGardenBossCooldown = eventGardenBossHp === 2 \? 1\.05 : 1\.35/.test(eventSrc)
  && /eventGardenBossHp <= 1 && distance < 5/.test(eventSrc));
{
  // 再戦カウンターのセーブ・復元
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
  // 市場クリア報酬(初回)
  const grantSrc = extractFunction(eventSrc, 'function grantEventChapterRewards(');
  const marketSrc = extractFunction(eventSrc, 'function grantEventMarketClearRewards(');
  const scaleSrc = extractFunction(eventSrc, 'function scaleCoinForEvent(');
  // 2026/12/03 追加(バグ修正の弾・I5): 章クリア報酬も addEventGardenGrowth を呼ぶので、一緒に抜き出す
  const growthSrc = extractFunction(eventSrc, 'function addEventGardenGrowth(');
  check('市場報酬の関数が抜き出せる', !!grantSrc && !!marketSrc && !!scaleSrc);
  if (grantSrc && marketSrc && scaleSrc) {
    const compost = { berries: 0, nuts: 0, growth: 0 };
    const ctx = {
      console,
      window: {
        getCompostSaveState: () => compost,
        restoreCompostSaveState: (s) => { compost.berries = s.berries; compost.nuts = s.nuts; compost.growth = s.growth; },
        coins: 0, updateCurrencyUI() {}, saveGame() {}, showToast() {},
      },
    };
    vm.createContext(ctx);
    const code = 'let eventGardenProgress = { marketClears: 0, claimedMarketMilestones: [] };\nfunction updateEventGardenQuestHud(){}\n'
      + (growthSrc || '') + '\n'
      + scaleSrc + '\n' + grantSrc + '\n' + marketSrc;
    const grant = runJsIn(ctx, code, 'grantEventMarketClearRewards');
    const first = grant();
    check('市場初回クリアで報酬が出る', first.firstClear === true && compost.berries >= 9 && compost.nuts >= 7);
  }
}
check('堆肥C: 肥料の相性(合う+2・合わない+1)が残っている',
  compostSrc.includes("bestCrop: 'vegetable'") && compostSrc.includes('matched ? 2 : 1'));
check('料理C: 組み合わせの材料と相性ぴったりが残っている',
  lifeSrc.includes('COMBO_INGREDIENTS') && lifeSrc.includes('相性ぴったり') && lifeSrc.includes('computeComboMeal'));
check('おまつりの「おすそわけ」とオアシスの交換が残っている',
  festivalSrc.includes('shareBoxMemberToFestival') && eventSrc.includes('openHarvestTradeModal'));

// ---------- 新しいCSSに #hex の直書きが無い ----------
{
  const start = cssSrc.indexOf('/* 2026/12/03 追加(ct)');
  const endMarker = cssSrc.indexOf('.harvest-trade-close', start);
  const end = endMarker >= 0 ? cssSrc.indexOf('}', endMarker) + 1 : -1;
  const block = (start >= 0 && end > start) ? cssSrc.slice(start, end) : '';
  check('新しいCSS(実りの屋台・実り交換モーダル)に #hex の直書きが無い', block.length > 0 && !/#[0-9a-fA-F]{3,8}\b/.test(block), block.length === 0 ? '追加ブロックが見つからない' : undefined);
  check('実りの屋台と交換モーダルのCSSクラスがある',
    cssSrc.includes('.festival-harvest') && cssSrc.includes('#harvest-trade-modal') && cssSrc.includes('.harvest-trade-btn'));
}
check('npm test のチェーンに新しいテストが追加されている', packageJson.includes('test_festival_pirate_cycle.js'));

console.log(`\n海賊C・おまつりCのテスト: ${failed === 0 ? 'all passed' : failed + '件 不合格'}`);
process.exit(failed ? 1 : 0);
