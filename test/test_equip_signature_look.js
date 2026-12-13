/*
  装備で特徴が壊れない見た目 (2026/12/13、実機指摘)
   ・タケオは頭装備でも麦わら帽子が残り、装備の帽子はその上に重なる
     (以前は hatless で帽子が消え、丸い地肌頭＋ずれた兜になっていた)
   ・スイートポテトは葉っぱの髪とリボンが残り、装備の帽子は脇に傾けて載る
   ・特徴パーツと釣り竿は頭アンカーの基準に含めない
     (マフラー高さや装備位置がずれない)
   ・主人公(髪ドーム)と仲間モンスターの装備反映は従来どおり付く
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

const equips = {
  '頭': { rarity: 3, name: 'ぎんのヘッドギア' },
  '服': { rarity: 3, name: 'ぎんのマント' },
  '足': { rarity: 3, name: 'ぎんのブーツ' },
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

/* タケオ: hatless 指定でも麦わら帽子が残り、装備帽子はその上に重なる */
const takeo = context.buildTakeoNPC({ hatless: true });
check('タケオ: hatlessでも麦わら帽子(特徴パーツ)が残る', countTagged(takeo, 'isSignatureHeadwear') >= 3,
  'signature=' + countTagged(takeo, 'isSignatureHeadwear'));
check('タケオ: 装備の載せ位置指定がある', !!takeo.userData.equipSignatureHead);
context.attachEquipmentVisuals(takeo, { equips });
const takeoHat = equipMeshes(takeo, 'hat')[0];
check('タケオ: 装備の帽子が付く', !!takeoHat);
check('タケオ: 装備の帽子は麦わら帽子の上(y>=1.95)に中心で載る',
  !!takeoHat && takeoHat.position.y >= 1.95 && Math.abs(takeoHat.position.x) < 0.05,
  takeoHat && JSON.stringify(takeoHat.position));
check('タケオ: 服・足の装備も付く',
  equipMeshes(takeo, 'scarf').length === 1 && equipMeshes(takeo, 'boots').length === 1);
const takeoScarf = equipMeshes(takeo, 'scarf')[0];
check('タケオ: マフラーが首元(麦わら帽子基準で浮かない)',
  !!takeoScarf && takeoScarf.position.y < 1.55,
  takeoScarf && 'y=' + takeoScarf.position.y);

/* スイートポテト: 葉っぱ・リボンが残り、装備帽子は脇に傾く */
const sweet = context.buildSweetPotatoNPC();
check('スイートポテト: 葉っぱ・リボン(特徴パーツ)がある', countTagged(sweet, 'isSignatureHeadwear') >= 6,
  'signature=' + countTagged(sweet, 'isSignatureHeadwear'));
context.attachEquipmentVisuals(sweet, { equips });
const sweetHat = equipMeshes(sweet, 'hat')[0];
check('スイートポテト: 装備の帽子が葉っぱの脇に傾けて載る',
  !!sweetHat && sweetHat.position.x > 0.1 && Math.abs(sweetHat.rotation.z) > 0.1,
  sweetHat && JSON.stringify(sweetHat.position) + ' rotZ=' + sweetHat.rotation.z);
check('スイートポテト: 装備後も特徴パーツが残る', countTagged(sweet, 'isSignatureHeadwear') >= 6);

/* 主人公(手順型): 髪ドームが残り、装備が付く */
const hero = context.buildTrainerModel({ clothed: true, hatless: true, bootless: true, appearance: 'cap' });
context.attachEquipmentVisuals(hero, { equips });
check('主人公: 装備の帽子・服・足が付く',
  equipMeshes(hero, 'hat').length === 1 && equipMeshes(hero, 'scarf').length === 1 && equipMeshes(hero, 'boots').length === 1);

/* 装備なしでは特徴だけが残り、装備メッシュは付かない */
const takeoBare = context.buildTakeoNPC();
context.attachEquipmentVisuals(takeoBare, { equips: {} });
check('タケオ素: 麦わら帽子だけ残り装備メッシュなし',
  countTagged(takeoBare, 'isSignatureHeadwear') >= 3 && equipMeshes(takeoBare, 'hat').length === 0);

console.log(`\n結果: ${passed} passed / ${failed} failed`);
process.exit(failed ? 1 : 0);
