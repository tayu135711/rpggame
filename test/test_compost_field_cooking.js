// 堆肥B(畑)＋料理A(魚種で変わる料理)のテスト (2026/12/03 追加 cr)
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const compostSource = fs.readFileSync(path.join(root, 'js', 'island-compost.ts'), 'utf8');
const lifeSource = fs.readFileSync(path.join(root, 'js', 'island-life.ts'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
const dexSource = fs.readFileSync(path.join(root, 'js', 'island-dex.ts'), 'utf8');
const festivalSource = fs.readFileSync(path.join(root, 'js', 'festival-stage.ts'), 'utf8');
const eventSource = fs.readFileSync(path.join(root, 'js', 'event-stage.ts'), 'utf8');
const saveSource = fs.readFileSync(path.join(root, 'js', 'save.ts'), 'utf8');

let passed = 0;
function check(name, condition) {
  if (!condition) throw new Error(`FAIL: ${name}`);
  passed++;
  console.log(`  [PASS] ${name}`);
}

// ---------- 堆肥B: 畑の vm ----------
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
  openConfirmDialog: () => {},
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

// (1) 畑の成長段階(5段階)が肥料と成長で進む
check('畑の成長段階が5段階(0/1/3/6/10)で進む',
  [0, 1, 2, 3, 4].every((stage, i) => compost(`getCompostStage(${[0, 1, 3, 6, 10][i]})`) === stage));
compost(`restoreCompostSaveState({ growth: 0, berries: 3, nuts: 0 })`);
compost(`plantFieldCrop('vegetable')`);
check('やさいを植えられる', compost(`getFieldSaveState().crop`) === 'vegetable');
compost(`addFieldFertilizer('berry')`);
compost(`addFieldFertilizer('berry')`);
compost(`addFieldFertilizer('berry')`);
check('野いちごの肥料でたい肥が増え、段階が進む',
  compost(`getCompostSaveState().growth`) === 3 && compost(`getCompostStage()`) === 2
  && compost(`getCompostSaveState().berries`) === 0);
check('収穫前は肥料を入れられない', (() => {
  compost(`addFieldFertilizer('berry')`);
  return compost(`getCompostSaveState().growth`) === 3;
})());
compost(`harvestFieldCrop()`);
check('やさいを収穫できて、たい肥は0に戻り、また植えられる',
  compost(`getFieldSaveState().vegetable`) === 3 && compost(`getCompostSaveState().growth`) === 0
  && compost(`getFieldSaveState().crop`) === null);

// 期限切れの魚も肥料になる
compostContext.fishStock.push({ name: 'アジ', status: 'SPOILED' }, { name: 'サバ', status: 'FRESH' });
compost(`plantFieldCrop('herb')`);
compost(`addFieldFertilizer('fish')`);
check('期限切れの魚1匹が肥料になり、新鮮な魚は残る',
  compost(`getCompostSaveState().growth`) === 1 && compostContext.fishStock.length === 1
  && compostContext.fishStock[0].name === 'サバ');
check('ハーブはたい肥6こで収穫できる(まだ早い)',
  (() => { compost(`harvestFieldCrop()`); return compost(`getFieldSaveState().herb`) === 0; })());

// (2) 作物が収穫できて料理の材料として見える
compost(`restoreCompostSaveState({ growth: 6, berries: 0, nuts: 0 })`);
compost(`harvestFieldCrop()`);
const harvest = compost(`getFieldHarvestCounts()`);
check('収穫物が料理の画面で見える数として返る',
  harvest.vegetable === 3 && harvest.herb === 2 && harvest.berries === 0 && harvest.nuts === 0);

// (6) 畑の状態のセーブ・復元と旧セーブ互換
compost(`restoreFieldSaveState({ crop: 'nuts', vegetable: 5, herb: 2 })`);
check('畑の状態をセーブ・復元できる',
  JSON.stringify(compost(`getFieldSaveState()`)) === JSON.stringify({ crop: 'nuts', vegetable: 5, herb: 2, melon: 0 }));
compost(`restoreFieldSaveState({})`);
check('畑の項目が無い旧セーブでも初期値で復元できる',
  JSON.stringify(compost(`getFieldSaveState()`)) === JSON.stringify({ crop: null, vegetable: 0, herb: 0, melon: 0 }));
compost(`restoreFieldSaveState(null)`);
check('畑の状態が null でも壊れない',
  JSON.stringify(compost(`getFieldSaveState()`)) === JSON.stringify({ crop: null, vegetable: 0, herb: 0, melon: 0 }));
check('セーブに畑の項目(field)が任意項目として追加されている',
  saveSource.includes('field?: FieldSaveState') && saveSource.includes('getFieldSaveState()')
  && saveSource.includes('restoreFieldSaveState(data.field'));
check('畑は島メニューから開けて、丘は島のシーンに置かれる',
  html.includes('id="btn-open-field"') && html.includes('id="field-modal"')
  && dexSource.includes("buttonId: 'btn-open-field'")
  && compostSource.includes('mountCompostHillToIsland')
  && compostSource.includes('islandScene.add(compostHill)'));
check('死んだ compost-modal は無く、畑のモーダルに置き換わっている',
  !html.includes('compost-modal') && !html.includes('btn-open-compost') && !compostSource.includes('compost-hill-art'));

// ---------- 料理A: 魚種で変わる料理の vm ----------
const lifeElements = new Map();
const lifeContext = {
  document: {
    getElementById(id) {
      if (!lifeElements.has(id)) lifeElements.set(id, makeElement());
      return lifeElements.get(id);
    },
    querySelectorAll() { return []; },
  },
  window: { setTimeout() { return 1; }, clearTimeout() {}, getFieldHarvestCounts: () => ({ vegetable: 3, herb: 2, berries: 1, nuts: 0 }) },
  // 2026/12/04 B-1: escapeHtml は runtime-lifecycle.ts の共通関数になったため、ハーネス側でも用意する
  escapeHtml: (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'),
  showToast() {},
  saveGame: () => true,
  openModal() {},
  closeModal() {},
  fishFoodCount: 3,
  fishInventory: { 'タイ': 2, 'ブリ': 1 },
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

// (3) 魚種で料理の出来上がりが変わる
const mineralSoup = life(`MEAL_RECIPES[4]`);
const taiBonus = life(`getFishCookingBonus(MEAL_RECIPES[4], 'タイ')`);
check('タイ/ヒラメはミネラル系で一段強い(ミネラルしる: 攻撃1.05→1.15・耐性0.3→0.5)',
  taiBonus.atkMult === 1.15 && taiBonus.poisonResist === 0.5 && taiBonus.uses === 1
  && life(`getFishCookingBonus(MEAL_RECIPES[4], 'ヒラメ').atkMult`) === 1.15
  && life(`getFishCookingBonus(MEAL_RECIPES[4], 'ヒラメ').poisonResist`) === 0.5);
const buriBonus = life(`getFishCookingBonus(MEAL_RECIPES[3], 'ブリ')`);
check('ブリ/マグロは脂質系で一段強く、2食分になる(ソテー: 攻撃1.1→1.2・会心0.05→0.1・uses2)',
  buriBonus.atkMult === 1.2 && buriBonus.critBonus === 0.1 && buriBonus.uses === 2
  && life(`getFishCookingBonus(MEAL_RECIPES[3], 'マグロ').uses`) === 2);
check('サバはたんぱく質でおべんとうが一段強い(攻撃1.2→1.3)',
  life(`getFishCookingBonus(MEAL_RECIPES[0], 'サバ').atkMult`) === 1.3
  && life(`getFishCookingBonus(MEAL_RECIPES[0], 'アジ').atkMult`) === 1.3);
check('魚の栄養がレシピと合わないとボーナスは無い(タイのおべんとうは基本のまま)',
  JSON.stringify(life(`getFishCookingBonus(MEAL_RECIPES[0], 'タイ')`)) === JSON.stringify({ atkMult: 1.2, poisonResist: 0, critBonus: 0, uses: 1, notes: [] }));
const cooked = life(`buildCookedMeal(MEAL_RECIPES[3], 'ブリ')`);
check('出来上がりのおべんとうに魚種が残り、名前はレシピのまま',
  cooked.name === 'バターさかなソテー' && cooked.fishName === 'ブリ' && cooked.uses === 2
  && cooked.description.includes('ブリ'));

// (5) 材料ラベルが4・5品目も正しく出る
life(`setCookingDishVisual(3)`);
check('4品目バターさかなソテーの材料ラベルが出る',
  lifeElements.get('cooking-ingredient-a').textContent === '魚'
  && lifeElements.get('cooking-ingredient-b').textContent === 'バター'
  && lifeElements.get('cooking-ingredient-c').textContent === '香草'
  && lifeElements.get('cooking-pot').dataset.dish === 'ソテー');
life(`setCookingDishVisual(4, 'タイ')`);
check('5品目うみのミネラルしるの材料ラベルが出て、魚種が表示される',
  lifeElements.get('cooking-ingredient-a').textContent === 'タイ'
  && lifeElements.get('cooking-ingredient-b').textContent === '海藻'
  && lifeElements.get('cooking-ingredient-c').textContent === 'だし'
  && lifeElements.get('cooking-pot').dataset.dish === 'しるもの');
life(`setCookingDishVisual(2, 'タイ')`);
check('魚が材料でないレシピは魚種でラベルが変わらない',
  lifeElements.get('cooking-ingredient-a').textContent === 'ごはん');

// 料理の画面で魚の内訳と畑の収穫物が見える
life(`renderCookingModal()`);
const cookingStatus = lifeElements.get('cooking-status').textContent;
check('料理の画面で魚の内訳と畑の収穫物が見える',
  cookingStatus.includes('タイ×2') && cookingStatus.includes('ブリ×1')
  && cookingStatus.includes('畑の収穫物: やさい×3・ハーブ×2・野いちご×1・木の実×0')
  && !cookingStatus.includes('料理当番'));

// (7) おまつりの「おすそわけ」とオアシスの交換が壊れていない
// 2026/12/03 変更(小バグ・整理): 旧 compostBoxMember(+1ルート)は削除。肥料にする経路は
// 畑モーダルの addFieldCompanionFertilizer(+2) だけ。おすそわけは shareBoxMemberToFestival。
check('おまつりの「おすそわけ」とオアシスの交換が残っている',
  festivalSource.includes('shareBoxMemberToFestival')
  && eventSource.includes('openHarvestTradeModal')
  && dexSource.includes('shareBoxMemberToFestival')
  && compostSource.includes('function addFieldCompanionFertilizer')
  && !compostSource.includes('function compostBoxMember'));
check('畑のモーダルに絵文字が無い', (() => {
  const start = html.indexOf('<div id="cooking-modal"');
  const end = html.indexOf('<div id="meal-eat-animation"');
  const slice = html.slice(start, end);
  return !/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(slice);
})());

// (8) 新しいCSSに #hex の直書きが無い
check('畑のCSSに #hex の直書きが無い', (() => {
  const start = css.indexOf('/* 2026/12/03 追加(cr): 畑のモーダル');
  const end = css.indexOf('.field-stock');
  const slice = css.slice(start, css.indexOf('}', end) + 1);
  return !/#[0-9a-fA-F]{3,8}\b/.test(slice);
})());

console.log(`Passed: ${passed}`);
