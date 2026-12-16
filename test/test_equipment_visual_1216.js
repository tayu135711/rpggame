/*
  装備の見た目点検 (2026/12/16)
   ・服の首輪が縦向きで顔の前の輪にならない
   ・拡大/移動済みモデルでも★5オーラが足元中心に付く
   ・接地影や旗で装備中心・オーラが巨大化/横ずれしない
   ・スライム/おばけ主人公は服だけが体色・つやに反映する
   ・進化形の生成でも頭装備時は hatless が渡る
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
  context.attachEquipmentVisuals(model, { name: '合成', equips: equips(5) });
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
  context.attachEquipmentVisuals(model, { name: '合成', equips: equips(5) });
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

/* スライム/おばけ主人公: 頭・足だけでは体色が変わらず、服で変わる */
for (const form of ['slime', 'ghost']) {
  for (const slot of ['頭', '足']) {
    const model = context.buildHeroModel({ form, equips: equips(5, [slot]) });
    const before = model.userData.equipTintMaterials.main.color.getHex();
    context.attachEquipmentVisuals(model, { name: '主人公', isTrainer: true, form, equips: equips(5, [slot]) });
    check(`${form}: ${slot}★5だけでは体色が変わらない`,
      model.userData.equipTintMaterials.main.color.getHex() === before);
  }
  const model = context.buildHeroModel({ form, equips: equips(5, ['服']) });
  const before = model.userData.equipTintMaterials.main.color.getHex();
  context.attachEquipmentVisuals(model, { name: '主人公', isTrainer: true, form, equips: equips(5, ['服']) });
  check(`${form}: 服★5では体色が変わる`,
    model.userData.equipTintMaterials.main.color.getHex() !== before);
  context.attachEquipmentVisuals(model, { name: '主人公', isTrainer: true, form, equips: equips(5, []) });
  check(`${form}: 服を外すと体色とつやが戻る`,
    model.userData.equipTintMaterials.main.color.getHex() === before
    && Math.abs(model.userData.equipTintMaterials.main.roughness - (form === 'ghost' ? 0.9 : 0.38)) < 0.001);
}

/* 進化形生成の同系統: 頭装備がある経路では hatless を渡す */
for (const file of ['js/battle-scene.ts', 'js/island-dex.ts', 'js/island-stage.ts', 'js/party.ts']) {
  const src = read(file);
  check(`${file}: 進化形へ hatless を渡す`, /evolvedBuild\(\{ ally: true, hatless:/.test(src));
}

console.log(`\n結果: ${passed} passed / ${failed} failed`);
process.exit(failed ? 1 : 0);
