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
const selectorElements = new Map();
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
const confirmCalls = [];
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
    querySelector(selector) {
      if (!selectorElements.has(selector)) selectorElements.set(selector, makeElement());
      return selectorElements.get(selector);
    },
  },
  window: {
    setTimeout() { return 1; },
    clearTimeout() {},
  },
  playScreenTransition(scene, enter) { enter(); },
  box: [],
  party: [],
  FRESHNESS_STATUS: { SPOILED: 'SPOILED' },
  isFreshnessTarget: fighter => !!fighter.freshnessTarget,
  getDeadlineType: fighter => fighter.deadlineType,
  getFreshnessStatus: fighter => fighter.status,
  openConfirmDialog: options => confirmCalls.push(options),
  // 2026/12/04 B-1: escapeHtml は runtime-lifecycle.ts の共通関数になったため、ハーネス側でも用意する
  escapeHtml: (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'),
  showToast() {},
  renderBoxRoster() {},
  saveGame: () => true,
  SFX: { save() {} },
};
vm.createContext(context);
vm.runInContext(code, context);

let passed = 0;
function check(name, condition) {
  if (!condition) throw new Error(`FAIL: ${name}`);
  passed++;
  console.log(`  [PASS] ${name}`);
}

check('成長段階が草・花・実り・木の実の木へ進む', [0, 1, 2, 3, 4].every((stage, index) => (
  vm.runInContext(`getCompostStage(${[0, 1, 3, 6, 10][index]})`, context) === stage
)));

const expiredUseBy = { name: '期限切れの魚', freshnessTarget: true, deadlineType: 'use', status: 'SPOILED' };
const expiredBestBy = { name: '期限切れの羊羹', freshnessTarget: true, deadlineType: 'best', status: 'SPOILED' };
const safeMember = { name: '新鮮な魚', freshnessTarget: true, deadlineType: 'use', status: 'FRESH' };
context.box.push(expiredUseBy, expiredBestBy, safeMember);
check('消費期限切れだけがたい肥の対象になる',
  context.isCompostEligible(expiredUseBy)
  && !context.isCompostEligible(expiredBestBy)
  && !context.isCompostEligible(safeMember));

context.addFieldCompanionFertilizer(0);
check('作物を植えていないときは、たい肥化の確認は出ない(バグ修正の弾・I5)',
  confirmCalls.length === 0 && context.box.length === 3);
// 2026/12/03 変更(バグ修正の弾・I5): たい肥化は作物を植えているときだけできる。先に植える。
vm.runInContext('plantFieldCrop("vegetable")', context);
context.addFieldCompanionFertilizer(0);
check('たい肥化には確認操作が必要', confirmCalls.length === 1 && context.box.length === 3);
confirmCalls[0].onYes();
check('確認後に対象の仲間だけがボックスから消え、丘が成長する(たい肥+2)',
  context.box.length === 2 && context.box[0] === expiredBestBy
  && vm.runInContext('getCompostSaveState().growth', context) === 2);

vm.runInContext('restoreCompostSaveState({ growth: 6, berries: 2, nuts: 1 })', context);
check('丘の成長と食材在庫をセーブ状態から復元できる',
  JSON.stringify(vm.runInContext('getCompostSaveState()', context)) === JSON.stringify({ growth: 6, berries: 2, nuts: 1, festivalFruits: 0 }));
// 2026/12/02 に、たい肥の丘の画面(モーダル・丘の絵)は削除され、残りは数値の仕組みだけになった。
// 段階の確認は、画面ではなく復元された成長度から割り出す形に合わせる。
check('成長段階は復元された成長度から割り出せる(丘の画面は持たない)',
  vm.runInContext('getCompostStage()', context) === 3);
vm.runInContext('restoreCompostSaveState({ growth: 10, berries: 4, nuts: 3 })', context);
check('最大段階も数値として復元される',
  vm.runInContext('getCompostStage()', context) === 4
  && JSON.stringify(vm.runInContext('getCompostSaveState()', context)) === JSON.stringify({ growth: 10, berries: 4, nuts: 3, festivalFruits: 0 }));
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
