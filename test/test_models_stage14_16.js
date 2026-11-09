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
  ['buildSoftServeSlime', 0xb51f38, 0x2a2a2a],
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

console.log(`Stage 14-16 missing models: ${models.length} builders passed`);
