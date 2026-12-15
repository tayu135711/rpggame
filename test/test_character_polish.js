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


/* ---------- 2026/11/11 追加: 顔のバランス・表情・向き・輪郭 ---------- */
const T = context.THREE;
function buildDiscFace() {
  const g = new T.Group();
  const bodyMesh = new T.Mesh(new T.SphereGeometry(0.6, 12, 8), new T.MeshStandardMaterial({ color: 0x42230e }));
  bodyMesh.position.y = 0.6; g.add(bodyMesh);
  const parts = { whites: [], pupils: [], highlights: [] };
  [-0.18, 0.18].forEach(ex => {
    const white = new T.Mesh(new T.CircleGeometry(0.11, 12), new T.MeshBasicMaterial({ color: 0xffffff }));
    white.position.set(ex, 0.66, 0.57); g.add(white); parts.whites.push(white);
    const pupil = new T.Mesh(new T.CircleGeometry(0.055, 10), new T.MeshBasicMaterial({ color: 0x1a1a1a }));
    pupil.position.set(ex, 0.64, 0.585); g.add(pupil); parts.pupils.push(pupil);
    const hl = new T.Mesh(new T.CircleGeometry(0.02, 8), new T.MeshBasicMaterial({ color: 0xffffff }));
    hl.position.set(ex + 0.025, 0.665, 0.588); g.add(hl); parts.highlights.push(hl);
  });
  return { g, parts };
}

// 顔のバランス: 円板の目は 大きく・少し下げて・左右の間隔を広げる(黒目とハイライトも同じ比率で動く)
{
  const { g, parts } = buildDiscFace();
  context.enhanceCharacterModel(g);
  parts.whites.forEach((white, i) => {
    const ex = i === 0 ? -0.18 : 0.18;
    assert(Math.abs(white.scale.x - 1.25) < 1e-6, '白目が大きくなる');
    assert(white.position.y < 0.66, '目が少し下がる');
    assert(Math.abs(white.position.x) > Math.abs(ex), '左右の間隔が広がる');
    assert(Math.sign(white.position.x) === Math.sign(ex), '左右が入れ替わらない');
    assert(Math.abs(parts.pupils[i].scale.x - 1.25) < 1e-6 && Math.abs(parts.highlights[i].scale.x - 1.25) < 1e-6, '黒目・ハイライトも同じ比率で大きくなる');
    // 黒目は白目の中心から見て、元と同じ向き(下寄り)のまま
    assert(parts.pupils[i].position.y < white.position.y, '黒目が白目の下寄りの配置を保つ');
  });
  assert.strictEqual(g.userData.characterPresentation.faceParts.length, 6, '円板の目も(白目・黒目・ハイライトで)まばたき対象になる');
  // 左右がそろっていない円板(体の模様)は動かさない
  const { g: g2 } = buildDiscFace();
  const stray = new T.Mesh(new T.CircleGeometry(0.1, 12), new T.MeshBasicMaterial({ color: 0xffffff }));
  stray.position.set(0.3, 0.2, 0.5); g2.add(stray);
  context.enhanceCharacterModel(g2);
  assert.strictEqual(stray.scale.x, 1, '単独の白い円板(模様)は目として扱わない');
}

// 表情: hurt で目を細め、時間がたつと戻る。happy では専用の「にっこり目」に切り替える
{
  const { g, parts } = buildDiscFace();
  context.enhanceCharacterModel(g);
  const pres = g.userData.characterPresentation;
  const base = parts.whites[0].scale.y;
  pres.nextBlinkAt = Infinity;
  context.setCharacterEmotion(g, 'hurt', 500);
  context.updateCharacterPresentation(g, performance.now() + 10);
  assert(parts.whites[0].scale.y < base * 0.5, 'hurt で目が細くなる');
  context.updateCharacterPresentation(g, performance.now() + 5000);
  assert(Math.abs(parts.whites[0].scale.y - base) < 1e-9, '時間がたつと表情が戻る');

  const trainer = new T.Group();
  trainer.add(new T.Mesh(new T.SphereGeometry(0.4, 8, 8), new T.MeshStandardMaterial({ color: 0xffccaa })));
  trainer.userData.openEyes = new T.Group(); trainer.userData.blinkEyes = new T.Group();
  trainer.userData.blinkEyes.visible = false;
  trainer.add(trainer.userData.openEyes, trainer.userData.blinkEyes);
  context.enhanceCharacterModel(trainer);
  trainer.userData.characterPresentation.nextBlinkAt = Infinity;
  context.setCharacterEmotion(trainer, 'happy', 800);
  context.updateCharacterPresentation(trainer, performance.now() + 10);
  assert(trainer.userData.blinkEyes.visible && !trainer.userData.openEyes.visible, 'happy で主人公がにっこり目になる');
  context.updateCharacterPresentation(trainer, performance.now() + 5000);
  assert(!trainer.userData.blinkEyes.visible && trainer.userData.openEyes.visible, '表情が終わると開いた目に戻る');
}

// 向き: faceCameraYaw があれば待機中に近い回り方でゆっくり寄る(π→0.42 も遠回りしない)。動作中は触らない
{
  const { g } = buildDiscFace();
  context.enhanceCharacterModel(g);
  g.rotation.y = Math.PI;
  g.userData.faceCameraYaw = 0.42;
  let travelled = 0, last = g.rotation.y;
  for (let i = 0; i < 80; i++) {
    context.updateCharacterPresentation(g, 1000 + i * 16);
    travelled += Math.abs(g.rotation.y - last); last = g.rotation.y;
  }
  assert(Math.abs(g.rotation.y - 0.42) < 0.05, '指定の向きまで回る');
  assert(travelled < Math.PI * 1.1, '遠回り(逆回り)をしない');
  g.userData.faceCameraYaw = undefined;
  g.userData.atkAnim = { start: 0 };
  g.userData.faceCameraYaw = 1.0;
  const before = g.rotation.y;
  context.updateCharacterPresentation(g, 5000);
  assert.strictEqual(g.rotation.y, before, '攻撃などの動作中は向きを書き換えない');
}

// 戦闘の待機: 敵は大きめに呼吸して上下にゆれ、動作中のあとにゆれの差分が残らない
{
  const { g } = buildDiscFace();
  context.enhanceCharacterModel(g);
  g.userData.battleIdleLife = 'enemy';
  g.userData.baseScale = 1;
  g.position.y = 0;
  let maxY = 0, minScale = 9, maxScale = 0;
  for (let i = 0; i < 200; i++) {
    context.updateCharacterPresentation(g, i * 20);
    maxY = Math.max(maxY, g.position.y); minScale = Math.min(minScale, g.scale.y); maxScale = Math.max(maxScale, g.scale.y);
  }
  assert(maxY > 0.015 && maxY <= 0.031, '敵の上下ゆれが見える大きさで、大きすぎない');
  // 2026/12/16 追随: 戦闘待機の伸縮は待機側(updateAttackMotions)が決める形になり、
  // 共通表示は上書きしない(上書きすると待機の潰れ・傾きが消えるため)。
  // ここでは共通表示が scale を触らないことを固定する。呼吸の伸縮自体は待機側の担当。
  assert(maxScale - minScale < 1e-9, '共通表示は戦闘待機の伸縮を上書きしない');
  g.userData.atkAnim = { start: 0 };
  context.updateCharacterPresentation(g, 5000);
  g.position.y = 0; delete g.userData.atkAnim;
  for (let i = 0; i < 100; i++) context.updateCharacterPresentation(g, 6000 + i * 20);
  assert(g.position.y >= -1e-9 && g.position.y <= 0.031, '動作のあとに上下ゆれの差分が残って沈まない');
}

// 輪郭: 小さいパーツでも見える太さを保ち、色はパーツの色に合わせる(単色の濃紫にしない)
{
  const g = new T.Group();
  const big = new T.Mesh(new T.SphereGeometry(0.6, 12, 8), new T.MeshStandardMaterial({ color: 0xffffff }));
  big.position.y = 0.6; g.add(big);
  const small = new T.Mesh(new T.SphereGeometry(0.08, 8, 8), new T.MeshStandardMaterial({ color: 0xd61e38 }));
  small.position.set(0.5, 1.0, 0); g.add(small);
  const speck = new T.Mesh(new T.SphereGeometry(0.01, 6, 6), new T.MeshStandardMaterial({ color: 0xffffff }));
  speck.position.set(0, 0.2, 0.5); g.add(speck);
  context.enhanceCharacterModel(g, { outlineColor: 0x272447 });
  const inks = [];
  g.traverse(o => { if (o.userData?.characterOutline) inks.push(o); });
  assert.strictEqual(inks.length, 2, '極小のパーツ(粒)には輪郭を付けない');
  const inkOfBig = inks.find(o => o.name.startsWith(big.name || 'character-part') && Math.abs(o.position.y - 0.6) < 1e-6);
  const inkOfSmall = inks.find(o => Math.abs(o.position.x - 0.5) < 1e-6);
  const growBig = inkOfBig.scale.x - 1, growSmall = inkOfSmall.scale.x - 1;
  assert(growSmall > growBig, '小さいパーツほど拡大率を高くして、輪郭の太さをそろえる');
  assert(growSmall <= 0.1601, '拡大率に上限がある(小さいパーツに巨大な縁が付かない)');
  assert(inkOfSmall.material.color.getHex() !== inkOfBig.material.color.getHex(), '輪郭色はパーツの色に応じて変わる');
}

console.log('Character polish tests passed: paired eye highlights, blinking, and outlines.');
