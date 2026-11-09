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

context.compostBoxMember(0);
check('たい肥化には確認操作が必要', confirmCalls.length === 1 && context.box.length === 3);
confirmCalls[0].onYes();
check('確認後に対象の仲間だけがボックスから消え、丘が成長する',
  context.box.length === 2 && context.box[0] === expiredBestBy
  && vm.runInContext('getCompostSaveState().growth', context) === 1);

vm.runInContext('restoreCompostSaveState({ growth: 6, berries: 2, nuts: 1 })', context);
check('丘の成長と食材在庫をセーブ状態から復元できる',
  JSON.stringify(vm.runInContext('getCompostSaveState()', context)) === JSON.stringify({ growth: 6, berries: 2, nuts: 1 }));
const hillArt = selectorElements.get('.compost-hill-art');
check('成長段階に応じて丘の植物・実り・木を切り替える',
  hillArt.dataset.stage === '3' && hillArt.classList.contains('has-grass')
  && hillArt.classList.contains('has-flowers') && hillArt.classList.contains('has-fruit')
  && !hillArt.classList.contains('has-tree'));
vm.runInContext('restoreCompostSaveState({ growth: 10, berries: 4, nuts: 3 })', context);
check('最大段階では木の姿を表示する',
  hillArt.dataset.stage === '4' && hillArt.classList.contains('has-tree'));
check('画面切り替えに歩く食べ物の演出を用意する',
  html.includes('id="scene-transition-screen"') && html.includes('scene-walker-rice')
  && html.includes('scene-walker-carrot') && html.includes('scene-walker-fish')
  && css.includes('@keyframes transition-food-walk'));
check('料理とたい肥にそれぞれ奥行きのあるカメラ演出を用意する',
  html.includes('id="cooking-camera"') && html.includes('class="compost-camera"')
  && css.includes('@keyframes cooking-camera-orbit')
  && css.includes('@keyframes compost-camera-grow'));
const compostArt = html.slice(html.indexOf('<div class="compost-hill-art"'), html.indexOf('<div id="compost-stage"'));
check('たい肥の丘は植物の絵文字ではなくCSSで描画する',
  !/\p{Extended_Pictographic}/u.test(compostArt)
  && css.includes('.compost-sprout::after')
  && css.includes('.compost-flower::after')
  && css.includes('.compost-tree::after'));

console.log(`Passed: ${passed}`);
