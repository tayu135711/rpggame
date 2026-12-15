// 素材ストック＋料理C(材料の組み合わせで作る)のテスト (2026/12/06 作り直し: 畑削除に伴う追随)
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const compostSource = fs.readFileSync(path.join(root, 'js', 'island-compost.ts'), 'utf8');
const lifeSource = fs.readFileSync(path.join(root, 'js', 'island-life.ts'), 'utf8');
const css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
const packageJson = fs.readFileSync(path.join(root, 'package.json'), 'utf8');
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

// ---------- 素材ストックの vm ----------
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
// 2026/12/16 追随: 本体が performance/window を参照するため不足分を補う
if (!compostContext.performance) compostContext.performance = performance;
if (!compostContext.window) compostContext.window = compostContext;
if (!compostContext.setTimeout) compostContext.setTimeout = setTimeout;
if (!compostContext.clearTimeout) compostContext.clearTimeout = clearTimeout;
vm.createContext(compostContext);
vm.runInContext(transformSync('island-compost.ts', compostSource).code, compostContext);
const compost = (expr) => vm.runInContext(expr, compostContext);

// (1) 素材を付与できて、セーブ状態は在庫だけになる
compost(`restoreCompostSaveState({ growth: 2, berries: 3, nuts: 3 })`);
compost(`restoreFieldSaveState({ vegetable: 0, herb: 0, melon: 0 })`);
compost(`grantFieldHarvest('vegetable', 3)`);
compost(`grantFieldHarvest('herb', 2)`);
compost(`grantFieldHarvest('melon', 1)`);
check('素材を付与できる(やさい・ハーブ・星くずメロン)',
  compost(`getFieldSaveState().vegetable`) === 3 && compost(`getFieldSaveState().herb`) === 2
  && compost(`getFieldSaveState().melon`) === 1);
check('素材の付与でセーブ状態は在庫だけになる (growth は残らない)',
  JSON.stringify(compost(`getCompostSaveState()`)) === JSON.stringify({ berries: 3, nuts: 3 }));
check('0以下の付与は無視される',
  (compost(`grantFieldHarvest('vegetable', 0)`), compost(`grantFieldHarvest('vegetable', -2)`),
    compost(`getFieldSaveState().vegetable`) === 3));

// (2) 素材が料理の材料として使える
check('やさいを材料として1つ使える',
  compost(`consumeFieldHarvest('vegetable')`) === true && compost(`getFieldSaveState().vegetable`) === 2);
check('在庫が0の材料は使えない',
  compost(`consumeFieldHarvest('vegetable')`) === true && compost(`consumeFieldHarvest('vegetable')`) === true
  && compost(`consumeFieldHarvest('vegetable')`) === false && compost(`getFieldSaveState().vegetable`) === 0);
check('木の実の材料は木の実の財布から引かれる',
  compost(`consumeFieldHarvest('nuts')`) === true && compost(`getCompostSaveState().nuts`) === 2);

// (3) 素材の在庫のセーブ・復元と旧セーブ互換
compost(`restoreFieldSaveState({ crop: 'nuts', vegetable: 5, herb: 2, melon: 1 })`);
check('素材の状態をセーブ・復元できる(旧cropは読み捨て)',
  JSON.stringify(compost(`getFieldSaveState()`)) === JSON.stringify({ vegetable: 5, herb: 2, melon: 1 }));
compost(`restoreFieldSaveState({})`);
check('素材の項目が無い旧セーブでも初期値で復元できる',
  JSON.stringify(compost(`getFieldSaveState()`)) === JSON.stringify({ vegetable: 0, herb: 0, melon: 0 }));

// (4) 実り交換は削除され、おまつり・畑の経路は無い (実り自体はプレゼント育成等で残る)
check('実り交換は削除されている (2026/12/09)',
  !eventSource.includes('openHarvestTradeModal') && !eventSource.includes('HARVEST_TRADES')
  && !eventSource.includes('function tradeHarvestItem'));
check('おまつり・畑の経路が残っていない',
  !eventSource.includes('openFestivalModal')
  && !compostSource.includes('function addFieldCompanionFertilizer')
  && !compostSource.includes('function plantFieldCrop')
  && !compostSource.includes('function compostBoxMember'));

// ---------- 料理C: 組み合わせ料理の vm ----------
const lifeElements = new Map();
const fieldStock = { vegetable: 3, herb: 2, nuts: 2, berries: 1, melon: 0 };
const lifeFishStock = [{ name: 'タイ' }, { name: 'タイ' }, { name: 'ブリ' }, { name: 'アジ' }];
const lifeContext = {
  // 2026/12/16: island-life.ts が住民の仮想時計の初期値に performance.now() を
  // 使うようになったため、ブラウザ同様に performance を渡す（モック不足の修正）。
  performance,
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
// 2026/12/16 追随: 本体が performance/window を参照するため不足分を補う
if (!lifeContext.performance) lifeContext.performance = performance;
if (!lifeContext.window) lifeContext.window = lifeContext;
if (!lifeContext.setTimeout) lifeContext.setTimeout = setTimeout;
if (!lifeContext.clearTimeout) lifeContext.clearTimeout = clearTimeout;
vm.createContext(lifeContext);
vm.runInContext(transformSync('island-life.ts', lifeSource).code, lifeContext);
const life = (expr) => vm.runInContext(expr, lifeContext);

// (5) 既存5レシピの基本の効果が変わっていない (+2026/12/04 ed: きなこだんごが末尾に追加された)
check('既存5レシピの基本の効果が変わっていない(+きなこだんご追加)', JSON.stringify(life(`MEAL_RECIPES.map(r => [r.name, r.atkMult, r.poisonResist, r.critBonus, r.uses, r.nutrient])`)) === JSON.stringify([
  ['ぽかぽかおべんとう', 1.2, 0, 0, 1, 'protein'],
  ['やさいスープ', 1, 0.5, 0, 1, 'vitamin'],
  ['キラキラおにぎり', 1, 0, 0.07, 1, 'carb'],
  ['バターさかなソテー', 1.1, 0, 0.03, 1, 'fat'],
  ['うみのミネラルしる', 1.05, 0.3, 0, 1, 'mineral'],
  ['きなこだんご', 1.05, 0, 0.03, 1, 'carb'],
]));

// (6) 料理Aの魚種ボーナスが残っている
check('料理Aの魚種ボーナスが残っている(タイのミネラルしる・ブリのソテー)',
  life(`getFishCookingBonus(MEAL_RECIPES[4], 'タイ').atkMult`) === 1.15
  && life(`getFishCookingBonus(MEAL_RECIPES[3], 'ブリ').atkMult`) === 1.2
  && life(`getFishCookingBonus(MEAL_RECIPES[3], 'ブリ').uses`) === 2);

// (7) 材料の組み合わせで栄養と効果が決まる
const taiHerb = life(`computeComboMeal('タイ', 'herb')`);
check('タイ＋ハーブはミネラルで相性ぴったり(会心+6%・1食)',
  taiHerb.nutrient === 'mineral' && taiHerb.matched === true && taiHerb.critBonus === 0.06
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
  && life(`getComboPreviewText('タイ', 'herb')`).includes('会心率+6%')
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
  && life(`cookedMeals[0].critBonus`) === 0.06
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

// (8) 組み合わせ料理のCSSに #hex の直書きが無い
check('組み合わせ料理のCSSに #hex の直書きが無い', (() => {
  const start = css.indexOf('.cooking-combo-btn');
  const slice = css.slice(start, css.indexOf('}', css.indexOf('.cooking-combo-preview')) + 1);
  return !/#[0-9a-fA-F]{3,8}\b/.test(slice);
})());
check('npm test のチェーンに新しいテストが追加されている',
  packageJson.includes('test_compost_cooking_cycle.js'));

console.log(`Passed: ${passed}`);
