/*
  タケオとスイートポテトは装備しても見た目に反映しない (2026/12/13、ユーザー指示)
   ・頭・服・足の全枠に★5を付けても、装備メッシュ・本体色替え・★5オーラは付かない
   ・タケオの麦わら帽子と釣り竿、スイートポテトの葉とリボンはもともとの姿として残る
   ・主人公など他のキャラの装備反映は従来どおり付く
   ・数値と効果はこの見た目判定では触らない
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
const strip = (file, src) => transformSync(file, src).code;

const context = { console, performance, setTimeout, clearTimeout, Math };
context.window = context;
context.self = context;
context.globalThis = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root, 'js/vendor/three.min.js'), 'utf8'), context, { filename: 'three' });
vm.runInContext(strip('models-common.ts', read('js/models-common.ts')), context, { filename: 'models-common.ts' });
vm.runInContext(strip('models-trainer.ts', read('js/models-trainer.ts')), context, { filename: 'models-trainer.ts' });

const equips5 = {
  '頭': { rarity: 5, name: 'でんせつのヘッドギア' },
  '服': { rarity: 5, name: 'でんせつのマント' },
  '足': { rarity: 5, name: 'でんせつのブーツ' },
};
function countTagged(model, key) {
  let n = 0;
  model.traverse((o) => { if (o.userData && o.userData[key]) n++; });
  return n;
}
function equipMeshes(model, slot) {
  const found = [];
  model.traverse((o) => { if (o.userData && o.userData.equipmentSlot === slot) found.push(o); });
  return found;
}
function allEquipMeshes(model) {
  const found = [];
  model.traverse((o) => { if (o.userData && o.userData.equipmentSlot) found.push(o); });
  return found;
}
function materialHexes(model) {
  const hexes = [];
  model.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const materials = Array.isArray(o.material) ? o.material : [o.material];
    materials.forEach((m) => { if (m && m.color) hexes.push(m.color.getHex()); });
  });
  return hexes;
}

/* タケオ: hatless 指定でも麦わら帽子と釣り竿が残り、★5全枠でも見た目は変わらない */
const takeo = context.buildTakeoNPC({ hatless: true });
check('タケオ: hatlessでも麦わら帽子(特徴パーツ)が残る', countTagged(takeo, 'isSignatureHeadwear') >= 3,
  'signature=' + countTagged(takeo, 'isSignatureHeadwear'));
check('タケオ: 釣り竿が残る', !!takeo.userData.fishingRod && takeo.userData.weaponKind === 'fishingRod');
check('タケオ: 装備見た目を付けない目印がある', takeo.userData.equipmentVisualsDisabled === true);
const takeoColorsBefore = materialHexes(takeo);
const takeoMeshCountBefore = (() => { let n = 0; takeo.traverse((o) => { if (o.isMesh) n++; }); return n; })();
context.attachEquipmentVisuals(takeo, {
  name: 'タケオ',
  isTakeoAlly: true,
  typeRef: { name: 'タケオ' },
  equips: equips5,
});
check('タケオ: ★5全枠でも頭・服・足の装備メッシュが付かない', allEquipMeshes(takeo).length === 0,
  'slots=' + allEquipMeshes(takeo).map((o) => o.userData.equipmentSlot).join(','));
check('タケオ: ★5でも装備オーラが付かない',
  countTagged(takeo, 'equipmentAura') === 0 && !takeo.userData.equipTierAuraAdded);
check('タケオ: 装備後も麦わら帽子と釣り竿が残る',
  countTagged(takeo, 'isSignatureHeadwear') >= 3 && !!takeo.userData.fishingRod);
check('タケオ: 本体の色が変わらない',
  JSON.stringify(materialHexes(takeo)) === JSON.stringify(takeoColorsBefore));
check('タケオ: メッシュ数が変わらない',
  (() => { let n = 0; takeo.traverse((o) => { if (o.isMesh) n++; }); return n; })() === takeoMeshCountBefore);

/* fighter側のフラグだけでも除外される(モデル目印が無い経路の守り) */
const takeoByFighter = context.buildTrainerModel({ clothed: true, hatless: true, bootless: true, appearance: 'cap' });
context.attachEquipmentVisuals(takeoByFighter, { name: 'タケオ', isTakeoAlly: true, equips: equips5 });
check('タケオ判定: fighterフラグでも装備メッシュとオーラが付かない',
  allEquipMeshes(takeoByFighter).length === 0 && countTagged(takeoByFighter, 'equipmentAura') === 0);

/* スイートポテト: 葉とリボンが残り、★5全枠でも見た目は変わらない */
const sweet = context.buildSweetPotatoNPC();
check('スイートポテト: 葉とリボン(特徴パーツ)がある', countTagged(sweet, 'isSignatureHeadwear') >= 6,
  'signature=' + countTagged(sweet, 'isSignatureHeadwear'));
check('スイートポテト: 装備見た目を付けない目印がある', sweet.userData.equipmentVisualsDisabled === true);
const sweetColorsBefore = materialHexes(sweet);
const sweetMeshCountBefore = (() => { let n = 0; sweet.traverse((o) => { if (o.isMesh) n++; }); return n; })();
context.attachEquipmentVisuals(sweet, {
  name: 'スイートポテト',
  isSweetPotatoAlly: true,
  typeRef: { name: 'スイートポテト' },
  equips: equips5,
});
check('スイートポテト: ★5全枠でも頭・服・足の装備メッシュが付かない', allEquipMeshes(sweet).length === 0,
  'slots=' + allEquipMeshes(sweet).map((o) => o.userData.equipmentSlot).join(','));
check('スイートポテト: ★5でも装備オーラが付かない',
  countTagged(sweet, 'equipmentAura') === 0 && !sweet.userData.equipTierAuraAdded);
check('スイートポテト: 装備後も葉とリボンが残る', countTagged(sweet, 'isSignatureHeadwear') >= 6);
check('スイートポテト: 本体の色が変わらない',
  JSON.stringify(materialHexes(sweet)) === JSON.stringify(sweetColorsBefore));
check('スイートポテト: メッシュ数が変わらない',
  (() => { let n = 0; sweet.traverse((o) => { if (o.isMesh) n++; }); return n; })() === sweetMeshCountBefore);

/* fighter側の種族名だけでも除外される */
const sweetByType = context.buildTrainerModel({ clothed: true, hatless: true, bootless: true, appearance: 'cap' });
context.attachEquipmentVisuals(sweetByType, { name: '別の表示名', typeRef: { name: 'スイートポテト' }, equips: equips5 });
check('スイートポテト判定: 種族名でも装備メッシュとオーラが付かない',
  allEquipMeshes(sweetByType).length === 0 && countTagged(sweetByType, 'equipmentAura') === 0);

/* 主人公(手順型): 従来どおり装備が付く */
const hero = context.buildTrainerModel({ clothed: true, hatless: true, bootless: true, appearance: 'cap' });
context.attachEquipmentVisuals(hero, { name: '主人公', isTrainer: true, equips: equips5 });
check('主人公: 装備の帽子・服・足が付く',
  equipMeshes(hero, 'hat').length === 1 && equipMeshes(hero, 'scarf').length === 1 && equipMeshes(hero, 'boots').length === 1);
check('主人公: ★5の装備オーラが付く', countTagged(hero, 'equipmentAura') === 1 && hero.userData.equipTierAuraAdded === true);

/* 装備なしでも特徴だけが残る */
const takeoBare = context.buildTakeoNPC();
context.attachEquipmentVisuals(takeoBare, { name: 'タケオ', isTakeoAlly: true, equips: {} });
check('タケオ素: 麦わら帽子だけ残り装備メッシュなし',
  countTagged(takeoBare, 'isSignatureHeadwear') >= 3 && allEquipMeshes(takeoBare).length === 0);

console.log(`\n結果: ${passed} passed / ${failed} failed`);
process.exit(failed ? 1 : 0);
