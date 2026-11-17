const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');

const context = { console, Math, Date, setTimeout, clearTimeout };
context.window = context;
context.self = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root, 'js/vendor/three.min.js'), 'utf8'), context);
context.addAuraRing = (group) => group;

for (const file of ['models-stage4-5.ts', 'models-stage4-5-sculpt.ts', 'models-stage6.ts', 'models-stage7.ts', 'models-stage8.ts', 'models-stage6-8-sculpt.ts']) {
  const source = fs.readFileSync(path.join(root, 'js', file), 'utf8');
  const output = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText;
  vm.runInContext(output, context, { filename: file });
}

const builders = [
  'buildCrabMan','buildCrabManEvolved','buildKeganiMan','buildKeganiManEvolved','buildWaterEcho','buildWaterEchoEvolved','buildSeaSpirit','buildSeaSpiritEvolved',
  'buildSakeNigiriKid','buildSakeNigiriKidEvolved','buildTakoyakiBomber','buildTakoyakiBomberEvolved',
  'buildMaguroIttachi','buildMaguroIttachiEvolved','buildEbiFrySoldier','buildEbiFrySoldierEvolved',
  'buildIkuraSwarm','buildIkuraSwarmEvolved','buildUniKing','buildUniKingEvolved',
  'buildHambaguKid','buildHambaguKidEvolved','buildGyozaNinja','buildGyozaNinjaEvolved',
  'buildKaraageBoss','buildKaraageBossEvolved','buildSausageCoil','buildSausageCoilEvolved',
  'buildShabuShabuYurari','buildShabuShabuYurariEvolved','buildLavaSteakKing','buildLavaSteakKingEvolved',
  'buildCroissantSwirl','buildCroissantSwirlEvolved','buildMelonPanBoy','buildMelonPanBoyEvolved',
  'buildAnpanJizo','buildAnpanJizoEvolved','buildGluttonBaguette','buildGluttonBaguetteEvolved',
  'buildPretzelKnight','buildPretzelKnightEvolved','buildYawningBaguetteGeneral','buildYawningBaguetteGeneralEvolved',
];

for (const name of builders) {
  const first = context[name]({ ally: false });
  const second = context[name]({ ally: false });
  if (!first || !first.children || first.children.length < 2) throw new Error(`${name}: no model children`);
  if (first.children.length !== second.children.length) throw new Error(`${name}: non-deterministic child count`);
  first.updateMatrixWorld(true);
  const bounds = new context.THREE.Box3().setFromObject(first);
  if (![bounds.min.x, bounds.min.y, bounds.min.z, bounds.max.x, bounds.max.y, bounds.max.z].every(Number.isFinite)) {
    throw new Error(`${name}: invalid bounds`);
  }
}
console.log(`Stage 4-8 individual sculpt: ${builders.length}/${builders.length} builders passed`);
