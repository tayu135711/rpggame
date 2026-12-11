// test/test_island_compost.js — 素材ストックと丘の景色 (2026/12/06 作り直し)
// 畑(作付け・肥料・収穫)とおまつりを削除したため、このテストは
// 「素材の在庫が壊れず、丘は保存済み段階のまま固定表示される」ことを固定する。
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const source = fs.readFileSync(path.join(__dirname, '..', 'js', 'island-compost.ts'), 'utf8');
const code = transformSync('island-compost.ts', source).code;
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'style.css'), 'utf8');

class Group {
  constructor() {
    this.children = [];
    this.position = { set() {} };
  }
  add(child) { this.children.push(child); }
  remove(child) { this.children.splice(this.children.indexOf(child), 1); }
  traverse(callback) {
    callback(this);
    this.children.forEach(child => child.traverse ? child.traverse(callback) : callback(child));
  }
}
class Mesh extends Group {
  constructor(geometry, material) {
    super();
    this.geometry = geometry;
    this.material = material;
    this.scale = { set() {} };
  }
}
class Geometry {
  dispose() {}
}
const elements = new Map();
const makeElement = () => {
  const classes = new Set();
  return {
    style: { display: '', setProperty() {} },
    dataset: {},
    classList: {
      add(name) { classes.add(name); },
      remove(name) { classes.delete(name); },
      toggle(name, force) { if (force) classes.add(name); else classes.delete(name); },
      contains(name) { return classes.has(name); },
    },
    offsetWidth: 0,
    textContent: '',
    setAttribute(name, value) { this[name] = value; },
    addEventListener() {},
  };
};
const unlockCalls = [];
const context = {
  THREE: {
    Group,
    Mesh,
    MeshStandardMaterial: class {},
    SphereGeometry: Geometry,
    ConeGeometry: Geometry,
    CylinderGeometry: Geometry,
  },
  islandScene: { add() {} },
  document: {
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, makeElement());
      return elements.get(id);
    },
    querySelector() { return makeElement(); },
  },
  window: {
    setTimeout() { return 1; },
    clearTimeout() {},
    unlockRecipe(name, reason) { unlockCalls.push([name, reason]); return true; },
  },
  showToast() {},
  saveGame: () => true,
};
vm.createContext(context);
vm.runInContext(code, context);
const ev = (expr) => vm.runInContext(expr, context);

let passed = 0;
function check(name, condition) {
  if (!condition) throw new Error(`FAIL: ${name}`);
  passed++;
  console.log(`  [PASS] ${name}`);
}

check('堆肥の丘の段階・景色の関数は削除済み',
  ev(`typeof getCompostStage`) === 'undefined'
  && ev(`typeof isCompostUnlocked`) === 'undefined'
  && ev(`typeof updateCompostHillAppearance`) === 'undefined'
  && ev(`typeof mountCompostHillToIsland`) === 'undefined');

check('畑・おまつりの関数はもう無い',
  ev(`typeof plantFieldCrop`) === 'undefined'
  && ev(`typeof addFieldFertilizer`) === 'undefined'
  && ev(`typeof harvestFieldCrop`) === 'undefined'
  && ev(`typeof addFieldCompanionFertilizer`) === 'undefined'
  && ev(`typeof isFieldCropPlanted`) === 'undefined'
  && ev(`typeof getFieldCropInfo`) === 'undefined'
  && ev(`typeof addCompostGrowth`) === 'undefined'
  && ev(`typeof addFestivalFruits`) === 'undefined'
  && ev(`typeof window.openFieldModal`) === 'undefined');

check('野いちごを増やして使える(足りなければ減らない)',
  (ev('addCompostBerries(3)'), ev('getCompostSaveState().berries') === 3
    && ev('spendCompostBerries(2)') === true && ev('getCompostSaveState().berries') === 1
    && ev('spendCompostBerries(5)') === false && ev('getCompostSaveState().berries') === 1));

check('木の実を付与して使える',
  (ev(`grantFieldHarvest('nuts', 2)`), ev('getCompostSaveState().nuts') === 2
    && ev('spendCompostNuts(1)') === true && ev('getCompostSaveState().nuts') === 1
    && ev('spendCompostNuts(9)') === false && ev('getCompostSaveState().nuts') === 1));

check('素材を付与して料理の材料として使える',
  (ev(`grantFieldHarvest('vegetable', 2)`), ev(`grantFieldHarvest('herb', 1)`), ev(`grantFieldHarvest('melon', 1)`),
    ev('getFieldHarvestCounts().vegetable') === 2 && ev('getFieldHarvestCounts().herb') === 1 && ev('getFieldHarvestCounts().melon') === 1
    && ev(`consumeFieldHarvest('vegetable')`) === true && ev('getFieldHarvestCounts().vegetable') === 1
    && ev(`consumeFieldHarvest('melon')`) === true && ev(`consumeFieldHarvest('melon')`) === false));

check('やさいを手に入れるとやさいスープの解放が呼ばれる',
  unlockCalls.some(([name]) => name === 'やさいスープ'));

check('素材の付与・消費でセーブ状態は在庫だけになる',
  JSON.stringify(ev('getCompostSaveState()')) === JSON.stringify({ berries: 1, nuts: 1 }));

ev('restoreCompostSaveState({ growth: 6, berries: 2, nuts: 1 })');
check('growth のある旧セーブでも在庫は復元でき、growth は残らない',
  JSON.stringify(ev('getCompostSaveState()')) === JSON.stringify({ berries: 2, nuts: 1 }));

ev('restoreCompostSaveState({ growth: 10, berries: 4, nuts: 3, festivalFruits: 9 })');
check('旧セーブのまつりの実りと growth は読み捨てられ、在庫は保たれる',
  JSON.stringify(ev('getCompostSaveState()')) === JSON.stringify({ berries: 4, nuts: 3 }));

ev(`restoreFieldSaveState({ crop: 'herb', vegetable: 2, herb: 3, melon: 1 })`);
check('旧セーブの作物(crop)は読み捨てられ、素材在庫は保たれる',
  JSON.stringify(ev('getFieldSaveState()')) === JSON.stringify({ vegetable: 2, herb: 3, melon: 1 }));
ev('restoreFieldSaveState(null)');
check('素材の項目が無い旧セーブでも初期値で復元できる',
  JSON.stringify(ev('getFieldSaveState()')) === JSON.stringify({ vegetable: 0, herb: 0, melon: 0 }));

check('畑のモーダルとボタンがHTMLに残っていない',
  !html.includes('id="field-modal"') && !html.includes('id="btn-open-field"') && !html.includes('id="btn-open-festival"'));
check('画面切り替えに歩く食べ物の演出を用意する',
  html.includes('id="scene-transition-screen"') && html.includes('scene-walker-rice')
  && html.includes('scene-walker-carrot') && html.includes('scene-walker-fish')
  && css.includes('@keyframes transition-food-walk'));
check('料理に奥行きのあるカメラ演出を用意する',
  html.includes('id="cooking-camera"')
  && css.includes('@keyframes cooking-camera-orbit'));
check('削除された、たい肥の丘の画面(絵・カメラ演出)が残っていない',
  !html.includes('compost-hill-art') && !html.includes('compost-camera')
  && !css.includes('@keyframes compost-camera-grow') && !source.includes('compost-hill-art'));

console.log(`Passed: ${passed}`);
