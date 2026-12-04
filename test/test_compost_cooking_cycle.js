// 堆肥C(肥料の種類で育つ作物が変わる)＋料理C(材料の組み合わせで作る)のテスト (2026/12/03 追加 cs)
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const compostSource = fs.readFileSync(path.join(root, 'js', 'island-compost.ts'), 'utf8');
const lifeSource = fs.readFileSync(path.join(root, 'js', 'island-life.ts'), 'utf8');
const css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
const packageJson = fs.readFileSync(path.join(root, 'package.json'), 'utf8');
const festivalSource = fs.readFileSync(path.join(root, 'js', 'festival-stage.ts'), 'utf8');
const eventSource = fs.readFileSync(path.join(root, 'js', 'event-stage.ts'), 'utf8');

let passed = 0;
function check(name, condition) {
  if (!condition) throw new Error(`FAIL: ${name}`);
  passed++;
  console.log(`  [PASS] ${name}`);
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

// ---------- 堆肥C: 畑の vm ----------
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
vm.runInContext(transformSync('island-compost.ts', compostSource).code, compostContext);
const compost = (expr) => vm.runInContext(expr, compostContext);

// (1) 肥料の種類で育つ作物が変わる
compostContext.fishStock = [
  { name: 'アジ', status: 'SPOILED' }, { name: 'イワシ', status: 'SPOILED' }, { name: 'サバ', status: 'SPOILED' },
];
compost(`restoreCompostSaveState({ growth: 0, berries: 3, nuts: 3 })`);
compost(`restoreFieldSaveState({ crop: null, vegetable: 0, herb: 0 })`);
compost(`plantFieldCrop('vegetable')`);
compost(`addFieldFertilizer('fish')`);
check('魚の肥料は やさいに合うので たい肥+2',
  compost(`getCompostSaveState().growth`) === 2);
compost(`addFieldFertilizer('berry')`);
check('合わない肥料(野いちご→やさい)は たい肥+1',
  compost(`getCompostSaveState().growth`) === 3);
compost(`harvestFieldCrop()`);
check('合う肥料で早く育った やさいを収穫できる',
  compost(`getFieldSaveState().vegetable`) === 3 && compost(`getCompostSaveState().growth`) === 0);
compost(`plantFieldCrop('herb')`);
compost(`addFieldFertilizer('berry')`);
check('野いちごの肥料は ハーブに合うので たい肥+2',
  compost(`getCompostSaveState().growth`) === 2);
compost(`addFieldFertilizer('fish')`);
check('合わない肥料(魚→ハーブ)は たい肥+1',
  compost(`getCompostSaveState().growth`) === 3);
compost(`restoreCompostSaveState({ growth: 0, berries: 0, nuts: 3 })`);
compost(`restoreFieldSaveState({ crop: null, vegetable: 0, herb: 0 })`);
compost(`plantFieldCrop('nuts')`);
compost(`addFieldFertilizer('nuts')`);
check('木の実の肥料は 木の実に合うので たい肥+2、木の実を1こ使う',
  compost(`getCompostSaveState().growth`) === 2 && compost(`getCompostSaveState().nuts`) === 2);
check('畑モーダルに肥料の相性と入れた肥料の数が表示される', (() => {
  compost(`renderFieldModal()`);
  const html = compostElements.get('field-fertilizer').innerHTML;
  return html.includes('育ちやすい') && html.includes('木の実') && html.includes('いま入れた肥料');
})());

// 期限切れの仲間を肥料にできる(おすそわけとは別ルート)
compost(`restoreCompostSaveState({ growth: 1, berries: 0, nuts: 0 })`);
compostContext.box.push({ name: 'くされかけの仲間', freshnessTarget: true, deadlineType: 'use', status: 'SPOILED' });
compost(`addFieldCompanionFertilizer(0)`);
check('期限切れの仲間を肥料にすると たい肥+2、仲間はボックスからいなくなる',
  compost(`getCompostSaveState().growth`) === 3 && compostContext.box.length === 0
  && compost(`getCompostSaveState().berries`) === 1);
compostContext.box.push({ name: '元気な仲間', freshnessTarget: true, deadlineType: 'use', status: 'FRESH' });
compost(`addFieldCompanionFertilizer(0)`);
check('期限切れでない仲間は肥料にできない',
  compost(`getCompostSaveState().growth`) === 3 && compostContext.box.length === 1);

// (2) 収穫物が料理の材料として使える
compost(`restoreFieldSaveState({ crop: null, vegetable: 3, herb: 2 })`);
check('収穫した やさいを材料として1つ使える',
  compost(`consumeFieldHarvest('vegetable')`) === true && compost(`getFieldSaveState().vegetable`) === 2);
check('在庫が0の材料は使えない',
  compost(`consumeFieldHarvest('vegetable')`) === true && compost(`consumeFieldHarvest('vegetable')`) === true
  && compost(`consumeFieldHarvest('vegetable')`) === false && compost(`getFieldSaveState().vegetable`) === 0);

// (6) 畑・材料の在庫のセーブ・復元と旧セーブ互換
compost(`restoreFieldSaveState({ crop: 'nuts', vegetable: 5, herb: 2 })`);
check('畑の状態をセーブ・復元できる(形は変わらない)',
  JSON.stringify(compost(`getFieldSaveState()`)) === JSON.stringify({ crop: 'nuts', vegetable: 5, herb: 2, melon: 0 }));
compost(`restoreFieldSaveState({})`);
check('畑の項目が無い旧セーブでも初期値で復元できる',
  JSON.stringify(compost(`getFieldSaveState()`)) === JSON.stringify({ crop: null, vegetable: 0, herb: 0, melon: 0 }));

// (7) おまつりの「おすそわけ」とオアシスの交換が壊れていない
// 2026/12/03 変更(小バグ・整理): 旧 compostBoxMember(+1ルート)は削除。肥料にする経路は
// 畑モーダルの addFieldCompanionFertilizer(+2) だけ。
check('おまつりの「おすそわけ」とオアシスの交換が残っている',
  festivalSource.includes('shareBoxMemberToFestival')
  && eventSource.includes('openHarvestTradeModal')
  && compostSource.includes('function addFieldCompanionFertilizer')
  && !compostSource.includes('function compostBoxMember'));

// ---------- 料理C: 組み合わせ料理の vm ----------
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
  // 調理アニメの setTimeout は即実行し、作るところまで進める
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
  // 2026/12/04 B-1: escapeHtml は runtime-lifecycle.ts の共通関数になったため、ハーネス側でも用意する
  escapeHtml: (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'),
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
vm.runInContext(transformSync('island-life.ts', lifeSource).code, lifeContext);
const life = (expr) => vm.runInContext(expr, lifeContext);

// (4) 既存5レシピの基本の効果が変わっていない (+2026/12/04 ed: きなこだんごが末尾に追加された)
check('既存5レシピの基本の効果が変わっていない(+きなこだんご追加)', JSON.stringify(life(`MEAL_RECIPES.map(r => [r.name, r.atkMult, r.poisonResist, r.critBonus, r.uses, r.nutrient])`)) === JSON.stringify([
  ['ぽかぽかおべんとう', 1.2, 0, 0, 1, 'protein'],
  ['やさいスープ', 1, 0.5, 0, 1, 'vitamin'],
  ['キラキラおにぎり', 1, 0, 0.15, 1, 'carb'],
  ['バターさかなソテー', 1.1, 0, 0.05, 1, 'fat'],
  ['うみのミネラルしる', 1.05, 0.3, 0, 1, 'mineral'],
  ['きなこだんご', 1.05, 0, 0.05, 1, 'carb'],
]));

// (5) 料理Aの魚種ボーナスが残っている
check('料理Aの魚種ボーナスが残っている(タイのミネラルしる・ブリのソテー)',
  life(`getFishCookingBonus(MEAL_RECIPES[4], 'タイ').atkMult`) === 1.15
  && life(`getFishCookingBonus(MEAL_RECIPES[3], 'ブリ').atkMult`) === 1.2
  && life(`getFishCookingBonus(MEAL_RECIPES[3], 'ブリ').uses`) === 2);

// (3) 材料の組み合わせで栄養と効果が決まる
const taiHerb = life(`computeComboMeal('タイ', 'herb')`);
check('タイ＋ハーブはミネラルで相性ぴったり(会心+12%・1食)',
  taiHerb.nutrient === 'mineral' && taiHerb.matched === true && taiHerb.critBonus === 0.12
  && taiHerb.atkMult === 1.05 && taiHerb.poisonResist === 0.1 && taiHerb.uses === 1);
const buriNuts = life(`computeComboMeal('ブリ', 'nuts')`);
check('ブリ＋木の実は脂質で相性ぴったり(攻撃×1.15・レア魚で2食分)',
  buriNuts.nutrient === 'fat' && buriNuts.matched === true && buriNuts.atkMult === 1.15 && buriNuts.uses === 2);
const ajiVeg = life(`computeComboMeal('アジ', 'vegetable')`);
check('アジ＋やさいはビタミンで2食分(相性なしでも食中毒耐性+0.3)',
  ajiVeg.nutrient === 'vitamin' && ajiVeg.matched === false && ajiVeg.poisonResist === 0.3 && ajiVeg.uses === 2);
const sabaNuts = life(`computeComboMeal('サバ', 'nuts')`);
check('サバ＋木の実は脂質だが相性なし(攻撃×1.1・1食分)',
  sabaNuts.nutrient === 'fat' && sabaNuts.matched === false && sabaNuts.atkMult === 1.1 && sabaNuts.uses === 1);
const maguroVeg = life(`computeComboMeal('マグロ', 'vegetable')`);
check('マグロ＋やさいはビタミンで2食分(レア魚でも2食分のまま)',
  maguroVeg.nutrient === 'vitamin' && maguroVeg.uses === 2 && maguroVeg.poisonResist === 0.3);
check('知らない材料では組み合わせができない',
  life(`computeComboMeal('タイ', 'seaweed')`) === null);
check('できあがりのプレビューに栄養・効果・相性が出る',
  life(`getComboPreviewText('タイ', 'herb')`).includes('ミネラル')
  && life(`getComboPreviewText('タイ', 'herb')`).includes('相性ぴったり')
  && life(`getComboPreviewText('タイ', 'herb')`).includes('会心率+12%')
  && life(`getComboPreviewText('アジ', 'vegetable')`).includes('2食分'));
const comboMeal = life(`buildComboMeal('タイ', 'herb')`);
check('組み合わせ料理の出来上がりに魚種と材料が残る',
  comboMeal.name === 'ハーブソテー' && comboMeal.fishName === 'タイ' && comboMeal.comboIngredient === 'herb'
  && comboMeal.nutrient === 'mineral' && comboMeal.description.includes('ハーブ'));

// 組み合わせの画面: 魚をえらぶ→材料をえらぶ(できあがり付き)
life(`renderCookingModal()`);
check('料理の「つくる」に「組み合わせでつくる」がある',
  lifeElements.get('cooking-list').innerHTML.includes('組み合わせでつくる'));
life(`renderCookingComboFishPicker()`);
check('組み合わせの魚えらびに在庫のある魚種だけ並ぶ',
  lifeElements.get('cooking-list').innerHTML.includes('タイ ×2')
  && lifeElements.get('cooking-list').innerHTML.includes('ブリ ×1'));
life(`renderCookingComboIngredientPicker('タイ')`);
const comboListHtml = lifeElements.get('cooking-list').innerHTML;
check('材料えらびにできあがりのプレビューが出る(相性ぴったり・栄養・効果)',
  comboListHtml.includes('相性ぴったり') && comboListHtml.includes('ミネラル')
  && comboListHtml.includes('ハーブ') && comboListHtml.includes('やさい'));

// 組み合わせ料理を実際に作る(魚1匹＋材料1つを消費する)
life(`cookComboMeal('タイ', 'herb')`);
check('組み合わせ料理ができて、魚とハーブが1つずつ減る',
  life(`cookedMeals.length`) === 1
  && life(`cookedMeals[0].name`) === 'ハーブソテー'
  && life(`cookedMeals[0].nutrient`) === 'mineral'
  && life(`cookedMeals[0].critBonus`) === 0.12
  && lifeFishStock.filter(f => f.name === 'タイ').length === 1
  && fieldStock.herb === 1);
life(`cookComboMeal('ブリ', 'nuts')`);
check('ブリ＋木の実の組み合わせ料理ができて2食分になる',
  life(`cookedMeals.length`) === 2
  && life(`cookedMeals[1].atkMult`) === 1.15 && life(`cookedMeals[1].uses`) === 2
  && fieldStock.nuts === 1);
life(`cookComboMeal('タイ', 'herb')`);
check('ハーブを使い切ると材料えらびでハーブのボタンが押せなくなる', (() => {
  life(`renderCookingComboIngredientPicker('タイ')`);
  const html = lifeElements.get('cooking-list').innerHTML;
  return html.includes('data-ingredient="herb" disabled') && html.includes('data-ingredient="vegetable"');
})());

// (8) 新しいCSSに #hex の直書きが無い
check('組み合わせ料理・畑の新しいCSSに #hex の直書きが無い', (() => {
  const start = css.indexOf('/* 2026/12/03 追加(cs): 組み合わせ料理');
  const slice = css.slice(start, css.indexOf('}', css.indexOf('.cooking-combo-preview')) + 1);
  return !/#[0-9a-fA-F]{3,8}\b/.test(slice);
})());
check('npm test のチェーンに新しいテストが追加されている',
  packageJson.includes('test_compost_cooking_cycle.js'));

console.log(`Passed: ${passed}`);
