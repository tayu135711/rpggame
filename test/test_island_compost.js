const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const source = fs.readFileSync(path.join(__dirname, '..', 'js', 'island-compost.ts'), 'utf8');
const code = transformSync('island-compost.ts', source).code;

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
const makeElement = () => ({
  style: { display: '', setProperty() {} },
  textContent: '',
  setAttribute() {},
  addEventListener() {},
});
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
    querySelector() { return makeElement(); },
  },
  window: {},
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

console.log(`Passed: ${passed}`);
