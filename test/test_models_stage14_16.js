const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const context = { console, Math };
context.window = context;
context.self = context;
context.globalThis = context;
vm.createContext(context);

function runTypeScript(relativePath) {
  const filename = path.join(root, relativePath);
  const result = transformSync(filename, fs.readFileSync(filename, 'utf8'));
  if (result.errors.length) {
    throw new Error(result.errors.map(error => error.message).join('\n'));
  }
  vm.runInContext(result.code, context, { filename });
}

vm.runInContext(fs.readFileSync(path.join(root, 'js/vendor/three.min.js'), 'utf8'), context);
runTypeScript('js/models-stage14-16.ts');

const models = [
  ['buildSoftServeSlime', 0x2a2a2a, 0x2a2a2a], // 2026/12/20: 目は黒く統一
  ['buildSurumen', 0x6a140a, 0x2a2015],
  ['buildAlmondTofuSprite', 0x5a1830, 0x2a2a2a],
];

for (const [builderName, wildEyeColor, allyEyeColor] of models) {
  const builder = context[builderName];
  assert.equal(typeof builder, 'function', `${builderName} is defined`);

  const wild = builder();
  const ally = builder({ ally: true });
  for (const [form, model] of [['wild', wild], ['ally', ally]]) {
    assert.equal(model.type, 'Group', `${builderName} ${form} returns a THREE.Group`);
    const meshes = [];
    model.traverse(object => {
      if (object.isMesh) meshes.push(object);
    });
    assert.ok(meshes.length >= 6, `${builderName} ${form} has its complete model`);
    assert.ok(meshes.every(mesh => mesh.geometry && mesh.material), `${builderName} ${form} meshes are renderable`);
  }

  const eyeColors = model => {
    const colors = [];
    model.traverse(object => {
      if (object.isMesh && object.material.color) colors.push(object.material.color.getHex());
    });
    return colors;
  };
  assert.ok(eyeColors(wild).includes(wildEyeColor), `${builderName} wild form has hostile eye color`);
  assert.ok(eyeColors(ally).includes(allyEyeColor), `${builderName} ally form has calm eye color`);
}

// 2026/12/13 修正: キーンとひめの頭・目・ほっぺ・王冠は headGroup にまとまっている
// (別々の部品だと戦闘モーションで頭だけ振れて目がずれて見える)
context.addOutline = mesh => mesh; // 本体は models-common.ts。ここでは素通しでよい
for (const opts of [{}, { ally: true }]) {
  const princess = context.buildIceHeadachePrincess(opts);
  const headGroup = princess.userData.headGroup;
  assert.ok(headGroup && headGroup.type === 'Group', 'キーンとひめに headGroup がある');
  assert.equal(princess.userData.head.parent, headGroup, '頭は headGroup の子');
  const eyeColor = opts.ally ? 0x3a2a2a : 0x2a8ac0;
  const eyesInGroup = [];
  headGroup.traverse(object => {
    if (object.isMesh && object.material.color && object.material.color.getHex() === eyeColor) eyesInGroup.push(object);
  });
  assert.equal(eyesInGroup.length, 2, '目2つが headGroup の中にある');
  const headMeshes = [];
  headGroup.traverse(object => { if (object.isMesh) headMeshes.push(object); });
  assert.ok(headMeshes.length >= 12, `頭・目・ほっぺ・王冠7本がまとまっている (${headMeshes.length})`);
}

console.log(`Stage 14-16 missing models: ${models.length} builders passed`);
