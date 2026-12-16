/*
  装備の見た目点検 (2026/12/16)
   ・服の首輪が縦向きで顔の前の輪にならない
   ・拡大/移動済みモデルでも★5オーラが足元中心に付く
   ・接地影や旗で装備中心・オーラが巨大化/横ずれしない
   ・装備の見た目反映は人間型の主人公だけ(2026/12/16 ユーザー決定)
   ・主人公の他の姿・仲間・タケオ・桜餅では帽子・マフラー・靴・体色・★5オーラを出さない
   ・仲間の生成で内蔵帽子を外す hatless を渡さない
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
const context = { console, performance, setTimeout, clearTimeout, Math };
context.window = context;
context.self = context;
context.globalThis = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root, 'js/vendor/three.min.js'), 'utf8'), context, { filename: 'three' });
vm.runInContext(transformSync('models-common.ts', read('js/models-common.ts')).code, context, { filename: 'models-common.ts' });
vm.runInContext(transformSync('models-trainer.ts', read('js/models-trainer.ts')).code, context, { filename: 'models-trainer.ts' });
const THREE = context.THREE;
const item = (rarity) => ({ rarity, name: 'でんせつの装備' });
const equips = (rarity, slots = ['頭', '服', '足']) => {
  const e = { '頭': null, '服': null, '足': null };
  slots.forEach((s) => { e[s] = item(rarity); });
  return e;
};
function tagged(model, slot) {
  let found = null;
  model.traverse((o) => { if (o.userData && o.userData.equipmentSlot === slot) found = o; });
  return found;
}
function aura(model) {
  let found = null;
  model.traverse((o) => { if (o.userData && o.userData.equipmentAura) found = o; });
  return found;
}
function boxOf(obj) {
  obj.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(obj);
}

/* 服★1〜5: 首輪・襟・毛皮輪は水平 */
for (let rarity = 1; rarity <= 5; rarity++) {
  const model = context.buildTrainerModel({ clothed: true, hatless: true, bootless: true, appearance: 'cap' });
  context.attachEquipmentVisuals(model, { name: '主人公', isTrainer: true, equips: equips(rarity, ['服']) });
  const scarf = tagged(model, 'scarf');
  let horizontalRings = 0;
  let verticalNeckRings = 0;
  scarf.traverse((o) => {
    if (!o.isMesh || o.geometry.type !== 'TorusGeometry') return;
    const p = o.geometry.parameters;
    if (p.radius < 0.17 || p.radius > 0.23 || p.arc < Math.PI * 1.9) return;
    if (Math.abs(Math.abs(o.rotation.x) - Math.PI / 2) < 0.001) horizontalRings++;
    else verticalNeckRings++;
  });
  check(`服★${rarity}: 首輪が水平`, horizontalRings >= 1 && verticalNeckRings === 0,
    `horizontal=${horizontalRings} vertical=${verticalNeckRings}`);
}

/* 本体中心から外れた旗と巨大な接地影があっても、装備は本体に付く */
function syntheticModel() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.SphereGeometry(0.55, 18, 12),
    new THREE.MeshStandardMaterial({ color: 0x66aa55 }),
  );
  body.position.set(0.2, 0.55, -0.1);
  g.add(body);
  const flag = new THREE.Mesh(
    new THREE.BoxGeometry(0.7, 1.5, 0.08),
    new THREE.MeshStandardMaterial({ color: 0x884422 }),
  );
  flag.position.set(-1.7, 1.25, 0.4);
  g.userData.weaponMesh = flag;
  g.add(flag);
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(3, 24),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.2 }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.01;
  shadow.userData.isGroundShadow = true;
  g.add(shadow);
  return g;
}
{
  const model = syntheticModel();
  context.attachEquipmentVisuals(model, { name: '主人公', isTrainer: true, form: 'human', equips: equips(5) });
  const hatBox = boxOf(tagged(model, 'hat'));
  const bootsBox = boxOf(tagged(model, 'boots'));
  const auraBox = boxOf(aura(model));
  const hatCenterX = (hatBox.min.x + hatBox.max.x) / 2;
  const bootsCenterX = (bootsBox.min.x + bootsBox.max.x) / 2;
  const auraCenterX = (auraBox.min.x + auraBox.max.x) / 2;
  check('旗に引っ張られず帽子が本体中心付近', Math.abs(hatCenterX - 0.2) < 0.35, `hatCenterX=${hatCenterX}`);
  check('靴が本体中心付近', Math.abs(bootsCenterX - 0.2) < 0.2, `bootsCenterX=${bootsCenterX}`);
  check('接地影でオーラが巨大化しない', auraBox.max.x - auraBox.min.x < 1.6,
    `auraWidth=${auraBox.max.x - auraBox.min.x}`);
  check('オーラ中心が本体中心', Math.abs(auraCenterX - 0.2) < 0.05, `auraCenterX=${auraCenterX}`);
}

/* 拡大・移動済みモデル: オーラは足元に残り、二重変換されない */
for (const tr of [
  { label: '島相当', scale: 0.62, pos: [3, 0, -2] },
  { label: 'フィールド相当', scale: 0.55, pos: [-4, 0.2, 5] },
  { label: '拡大', scale: 1.4, pos: [2, 1, 3] },
]) {
  const model = syntheticModel();
  model.scale.setScalar(tr.scale);
  model.position.set(...tr.pos);
  model.updateMatrixWorld(true);
  context.attachEquipmentVisuals(model, { name: '主人公', isTrainer: true, form: 'human', equips: equips(5) });
  const auraBox = boxOf(aura(model));
  const centerX = (auraBox.min.x + auraBox.max.x) / 2;
  const centerZ = (auraBox.min.z + auraBox.max.z) / 2;
  check(`${tr.label}: オーラ中心が本体位置`, Math.abs(centerX - (tr.pos[0] + 0.2 * tr.scale)) < 0.05
    && Math.abs(centerZ - (tr.pos[2] - 0.1 * tr.scale)) < 0.05,
  `center=${centerX},${centerZ}`);
  check(`${tr.label}: オーラが足元`, Math.abs(auraBox.min.y - tr.pos[1]) < 0.08 * tr.scale + 0.02,
    `auraMinY=${auraBox.min.y} posY=${tr.pos[1]}`);
  check(`${tr.label}: オーラ径が本体相当`, auraBox.max.x - auraBox.min.x < 1.6 * tr.scale,
    `auraWidth=${auraBox.max.x - auraBox.min.x}`);
}

/* 人間型以外の主人公の姿: 全スロット★5でも装備メッシュ・オーラ・体色変化なし */
for (const form of ['slime', 'golem', 'ghost']) {
  const model = context.buildHeroModel({ form, equips: equips(5) });
  const mats = model.userData.equipTintMaterials || {};
  const before = Object.values(mats).map((m) => m.color.getHex());
  const roughBefore = Object.values(mats).map((m) => m.roughness);
  context.attachEquipmentVisuals(model, { name: '主人公', isTrainer: true, form, equips: equips(5) });
  check(`${form}: 帽子・マフラー・靴を出さない`,
    !tagged(model, 'hat') && !tagged(model, 'scarf') && !tagged(model, 'boots'));
  check(`${form}: ★5オーラを出さない`, !aura(model));
  check(`${form}: 体色とつやが変わらない`,
    Object.values(mats).every((m, i) => m.color.getHex() === before[i] && m.roughness === roughBefore[i]));
}

/* 仲間・お絵かき味方・タケオ・桜餅: 全スロット★5でも何も出さない */
for (const fighter of [
  { name: '仲間', equips: equips(5) },
  { name: 'お絵かき', isDrawnAlly: true, equips: equips(5) },
  { name: 'タケオ', isTakeoAlly: true, equips: equips(5) },
  { name: '桜餅', isSweetPotatoAlly: true, equips: equips(5) },
]) {
  const model = syntheticModel();
  model.userData.equipTintMaterials = { main: model.children[0].material };
  const before = model.children[0].material.color.getHex();
  context.attachEquipmentVisuals(model, fighter);
  check(`${fighter.name}: 装備メッシュ・オーラ・体色変化なし`,
    !tagged(model, 'hat') && !tagged(model, 'scarf') && !tagged(model, 'boots') && !aura(model)
    && model.children[0].material.color.getHex() === before);
}

/* ブロック型主人公: 四角い頭に対して帽子が小さく載るだけ・浮く・沈みすぎない */
{
  const expected = {
    1: { width: [1.04, 1.16], bottom: [-0.22, -0.10] },
    2: { width: [1.14, 1.26], bottom: [-0.11, 0.01] },
    3: { width: [1.04, 1.16], bottom: [-0.21, -0.09] },
    4: { width: [1.06, 1.18], bottom: [-0.05, 0.07] },
    5: { width: [1.28, 1.40], bottom: [-0.11, 0.01] },
  };
  for (let rarity = 1; rarity <= 5; rarity++) {
    const model = new THREE.Group();
    const torso = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 1.2, 0.4),
      new THREE.MeshStandardMaterial({ color: 0xdd8833 }),
    );
    torso.position.y = 0.6;
    const head = new THREE.Mesh(
      new THREE.BoxGeometry(0.565, 0.508, 0.565),
      new THREE.MeshStandardMaterial({ color: 0xffaa55 }),
    );
    head.position.y = 1.461;
    model.add(torso, head);
    model.userData.isBlockyHero = true;
    model.userData.heroForm = 'human';
    model.userData.head = head;
    context.attachEquipmentVisuals(model, {
      name: '主人公', isTrainer: true, form: 'human', equips: equips(rarity, ['頭']),
    });
    const hatBox = boxOf(tagged(model, 'hat'));
    const widthRatio = Math.max(hatBox.max.x - hatBox.min.x, hatBox.max.z - hatBox.min.z) / 0.565;
    const bottomRatio = (hatBox.min.y - 1.715) / 0.508;
    const centerX = (hatBox.min.x + hatBox.max.x) / 2;
    const centerZ = (hatBox.min.z + hatBox.max.z) / 2;
    check(`ブロック主人公 頭★${rarity}: 帽子幅が頭幅相当`,
      widthRatio >= expected[rarity].width[0] && widthRatio <= expected[rarity].width[1],
      `widthRatio=${widthRatio}`);
    check(`ブロック主人公 頭★${rarity}: 帽子下端が浮かず沈みすぎない`,
      bottomRatio >= expected[rarity].bottom[0] && bottomRatio <= expected[rarity].bottom[1],
      `bottomRatio=${bottomRatio}`);
    check(`ブロック主人公 頭★${rarity}: 帽子中心が頭中心`,
      Math.abs(centerX) < 0.02 && Math.abs(centerZ) < 0.02,
      `center=${centerX},${centerZ}`);
  }
}

/* 人間型の主人公: 従来どおり帽子・マフラー・靴・★5オーラが出る */
{
  const model = context.buildTrainerModel({ clothed: true, hatless: true, bootless: true, appearance: 'cap' });
  context.attachEquipmentVisuals(model, { name: '主人公', isTrainer: true, form: 'human', equips: equips(5) });
  check('人間型主人公: 帽子・マフラー・靴・★5オーラが出る',
    !!tagged(model, 'hat') && !!tagged(model, 'scarf') && !!tagged(model, 'boots') && !!aura(model));
}

/* 仲間生成の同系統: 装備で内蔵帽子を外さない(hatless を渡さない) */
for (const file of ['js/island-life.ts', 'js/island-dex.ts', 'js/island-stage.ts']) {
  check(`${file}: 仲間生成で hatless を渡さない`, !read(file).includes('hatless:'));
}
check('js/party.ts: hatless は人間型主人公フォールバックの1か所だけ',
  (read('js/party.ts').match(/hatless:/g) || []).length === 1);
check('js/battle-scene.ts: hatless は人間型主人公フォールバックの1か所だけ',
  (read('js/battle-scene.ts').match(/hatless:/g) || []).length === 1);

console.log(`\n結果: ${passed} passed / ${failed} failed`);
process.exit(failed ? 1 : 0);
