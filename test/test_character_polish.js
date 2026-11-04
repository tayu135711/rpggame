const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const context = { console, performance, setTimeout, Math };
context.window = context;
context.self = context;
context.globalThis = context;
vm.createContext(context);

function run(file, source) {
  vm.runInContext(source, context, { filename: file });
}

run('three', fs.readFileSync(path.join(root, 'js/vendor/three.min.js'), 'utf8'));
const commonPath = path.join(root, 'js/models-common.ts');
const common = transformSync(commonPath, fs.readFileSync(commonPath, 'utf8'));
if (common.errors.length) throw new Error(common.errors.map(error => error.message).join('\n'));
run('models-common', common.code);

const model = new context.THREE.Group();
const body = new context.THREE.Mesh(
  new context.THREE.SphereGeometry(0.5, 12, 8),
  new context.THREE.MeshStandardMaterial({ color: 0xb45b78 })
);
body.position.y = 0.5;
model.add(body);
const eyeMaterial = new context.THREE.MeshBasicMaterial({ color: 0x2a2a2a });
[-0.14, 0.14].forEach(x => {
  const eye = new context.THREE.Mesh(new context.THREE.SphereGeometry(0.055, 8, 8), eyeMaterial);
  eye.position.set(x, 0.62, 0.44);
  model.add(eye);
});
const spot = new context.THREE.Mesh(new context.THREE.SphereGeometry(0.04, 8, 8), eyeMaterial);
spot.position.set(0.38, 0.3, 0.35);
model.add(spot);

context.enhanceCharacterModel(model);
const presentation = model.userData.characterPresentation;
const eyes = presentation.faceParts.map(part => part.mesh);
const highlights = [];
let outlines = 0;
model.traverse(object => {
  if (object.userData?.characterEyeHighlight) highlights.push(object);
  if (object.userData?.characterOutline) outlines++;
});

assert.strictEqual(eyes.length, 2, '左右対称の目だけをまばたき対象にする');
assert.strictEqual(highlights.length, 2, '左右の目にハイライトを追加する');
assert.strictEqual(outlines, 4, '各キャラクターメッシュに明瞭な輪郭を付ける');
assert(eyes.every(eye => eye.children.some(child => child.userData?.characterEyeHighlight)),
  '目のハイライトが目のメッシュに追従する');

const eyeScales = eyes.map(eye => eye.scale.y);
const spotScale = spot.scale.y;
context.updateCharacterPresentation(model, presentation.nextBlinkAt);
assert(eyes.every((eye, index) => eye.scale.y < eyeScales[index]), '両目が同時にまばたきする');
assert.strictEqual(spot.scale.y, spotScale, '顔の左右にない模様はまばたきしない');

console.log('Character polish tests passed: paired eye highlights, blinking, and outlines.');
