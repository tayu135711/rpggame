// 素材ストック＋料理A(魚種で変わる料理)のテスト (2026/12/06 作り直し: 畑削除に伴う追随)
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
const eventSource = fs.readFileSync(path.join(root, 'js', 'event-stage.ts'), 'utf8');
const saveSource = fs.readFileSync(path.join(root, 'js', 'save.ts'), 'utf8');

let passed = 0;
function check(name, condition) {
  if (!condition) throw new Error(`FAIL: ${name}`);
  passed++;
  console.log(`  [PASS] ${name}`);
}

// ---------- 素材ストックの vm ----------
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
const unlockCalls = [];
const compostContext = {
  THREE: {
    Group, Mesh, MeshStandardMaterial: class {}, SphereGeometry: Geometry, ConeGeometry: Geometry, CylinderGeometry: Geometry,
  },
  islandScene: { add() {} },
  document: {
    getElementById() { return makeElement(); },
    querySelector() { return makeElement(); },
  },
  window: {
    setTimeout() { return 1; }, clearTimeout() {},
    unlockRecipe(name, reason) { unlockCalls.push([name, reason]); return true; },
  },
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

// (1) 堆肥の丘の段階判定は削除済み
check('丘の段階判定 getCompostStage は削除済み',
  compost(`typeof getCompostStage`) === 'undefined');

// (2) 素材を付与できて料理の材料として見える
compost(`restoreCompostSaveState({ growth: 6, berries: 1, nuts: 0 })`);
compost(`grantFieldHarvest('vegetable', 3)`);
compost(`grantFieldHarvest('herb', 2)`);
const harvest = compost(`getFieldHarvestCounts()`);
check('素材が料理の画面で見える数として返る',
  harvest.vegetable === 3 && harvest.herb === 2 && harvest.berries === 1 && harvest.nuts === 0 && harvest.melon === 0);
check('やさいの付与でやさいスープの解放が呼ばれる',
  unlockCalls.some(([name]) => name === 'やさいスープ'));
check('素材の付与でセーブ状態は在庫だけになる (growth は残らない)',
  JSON.stringify(compost(`getCompostSaveState()`)) === JSON.stringify({ berries: 1, nuts: 0 }));

// (3) 素材のセーブ・復元と旧セーブ互換
compost(`restoreFieldSaveState({ crop: 'nuts', vegetable: 5, herb: 2, melon: 1 })`);
check('素材の状態をセーブ・復元できる(旧cropは読み捨て)',
  JSON.stringify(compost(`getFieldSaveState()`)) === JSON.stringify({ vegetable: 5, herb: 2, melon: 1 }));
compost(`restoreFieldSaveState({})`);
check('素材の項目が無い旧セーブでも初期値で復元できる',
  JSON.stringify(compost(`getFieldSaveState()`)) === JSON.stringify({ vegetable: 0, herb: 0, melon: 0 }));
compost(`restoreFieldSaveState(null)`);
check('素材の状態が null でも壊れない',
  JSON.stringify(compost(`getFieldSaveState()`)) === JSON.stringify({ vegetable: 0, herb: 0, melon: 0 }));
check('セーブに素材の項目(field)が任意項目として追加されている',
  saveSource.includes('field?: FieldSaveState') && saveSource.includes('getFieldSaveState()')
  && saveSource.includes('restoreFieldSaveState(data.field'));
check('堆肥の丘は削除された (景色も当たり判定も出さない)',
  !compostSource.includes('compostHill')
  && !compostSource.includes('getCompostStage')
  && !compostSource.includes("registerIslandDynamicObstacle('compost-field'"));
check('畑・おまつりの入口がHTMLとメニューに残っていない',
  !html.includes('id="field-modal"') && !html.includes('id="btn-open-field"') && !html.includes('id="btn-open-festival"')
  && !dexSource.includes("buttonId: 'btn-open-field'") && !dexSource.includes("buttonId: 'btn-open-festival'"));

// ---------- 料理A: 魚種で変わる料理の vm ----------
const lifeElements = new Map();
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
  window: { setTimeout() { return 1; }, clearTimeout() {}, getFieldHarvestCounts: () => ({ vegetable: 3, herb: 2, berries: 1, nuts: 0, melon: 0 }) },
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
// 2026/12/16 追随: 本体が performance/window を参照するため不足分を補う
if (!lifeContext.performance) lifeContext.performance = performance;
if (!lifeContext.window) lifeContext.window = lifeContext;
if (!lifeContext.setTimeout) lifeContext.setTimeout = setTimeout;
if (!lifeContext.clearTimeout) lifeContext.clearTimeout = clearTimeout;
vm.createContext(lifeContext);
vm.runInContext(transformSync('island-life.ts', lifeSource).code, lifeContext);
const life = (expr) => vm.runInContext(expr, lifeContext);

// (4) 既存5レシピの基本の効果が変わっていない (+2026/12/04 ed: きなこだんごが末尾に追加された)
check('既存5レシピの基本の効果が変わっていない(+きなこだんご追加)', JSON.stringify(life(`MEAL_RECIPES.map(r => [r.name, r.atkMult, r.poisonResist, r.critBonus, r.uses, r.nutrient])`)) === JSON.stringify([
  ['ぽかぽかおべんとう', 1.2, 0, 0, 1, 'protein'],
  ['やさいスープ', 1, 0.5, 0, 1, 'vitamin'],
  ['キラキラおにぎり', 1, 0, 0.07, 1, 'carb'],
  ['バターさかなソテー', 1.1, 0, 0.03, 1, 'fat'],
  ['うみのミネラルしる', 1.05, 0.3, 0, 1, 'mineral'],
  ['きなこだんご', 1.05, 0, 0.03, 1, 'carb'],
]));

// (5) 魚種で料理の出来上がりが変わる
const taiBonus = life(`getFishCookingBonus(MEAL_RECIPES[4], 'タイ')`);
check('タイ/ヒラメはミネラル系で一段強い(ミネラルしる: 攻撃1.05→1.15・耐性0.3→0.5)',
  taiBonus.atkMult === 1.15 && taiBonus.poisonResist === 0.5 && taiBonus.uses === 1
  && life(`getFishCookingBonus(MEAL_RECIPES[4], 'ヒラメ').atkMult`) === 1.15
  && life(`getFishCookingBonus(MEAL_RECIPES[4], 'ヒラメ').poisonResist`) === 0.5);
const buriBonus = life(`getFishCookingBonus(MEAL_RECIPES[3], 'ブリ')`);
check('ブリ/マグロは脂質系で一段強く、2食分になる(ソテー: 攻撃1.1→1.2・会心0.03→0.06・uses2)',
  buriBonus.atkMult === 1.2 && buriBonus.critBonus === 0.06 && buriBonus.uses === 2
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

// (6) 材料ラベルが4・5品目も正しく出る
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

// 料理の画面で魚の内訳と素材が見える
life(`renderCookingModal()`);
const cookingStatus = lifeElements.get('cooking-status').textContent;
check('料理の画面で魚の内訳と素材が見える',
  cookingStatus.includes('タイ×2') && cookingStatus.includes('ブリ×1')
  && cookingStatus.includes('料理の素材： やさい×3・ハーブ×2・野いちご×1・木の実×0')
  && !cookingStatus.includes('料理当番'));

// (7) 実り交換は削除され、おまつりへの導線は無い (実り自体はプレゼント育成等で残る)
check('実り交換は削除されている (2026/12/09)',
  !eventSource.includes('openHarvestTradeModal') && !eventSource.includes('HARVEST_TRADES')
  && !eventSource.includes('function tradeHarvestItem'));
check('おまつりへの導線が残っていない',
  !eventSource.includes('openFestivalModal') && !dexSource.includes('shareBoxMemberToFestival')
  && !compostSource.includes('function compostBoxMember'));
check('料理のモーダルに絵文字が無い', (() => {
  const start = html.indexOf('<div id="cooking-modal"');
  const end = html.indexOf('<div id="meal-eat-animation"');
  const slice = html.slice(start, end);
  return !/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(slice);
})());

// (8) 組み合わせ料理のCSSに #hex の直書きが無い
check('組み合わせ料理のCSSに #hex の直書きが無い', (() => {
  const start = css.indexOf('.cooking-combo-btn');
  const slice = css.slice(start, start + 600);
  return !/#[0-9a-fA-F]{3,8}\b/.test(slice);
})());

console.log(`Passed: ${passed}`);
