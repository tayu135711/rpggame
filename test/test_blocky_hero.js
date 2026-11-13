// 主人公の3Dモデル(Kenney Blocky Characters)の差し替えのテスト (2026/11/12)
//  ・素材(glb)の構造: 頭/胴/両腕/両足の部品、必要な動き、テクスチャ、CC0のライセンス表記
//  ・モデルの組み立て: 既存の仕組み(装備・輪郭・向き)が使う userData が付く / 動きが切り替わって idle に戻る
//  ・読み込めないとき・止めたときは null を返す(=従来のモデルへフォールバック)
//  ・配線: 起動経路・プリキャッシュ・戦闘への組み込み
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');

// --- 1. 素材(glb) ---
const glbPath = path.join(root, 'images/models/blocky/character-e.glb');
const glb = fs.readFileSync(glbPath);
assert.strictEqual(glb.toString('ascii', 0, 4), 'glTF', 'glb の形式である');
const jsonLen = glb.readUInt32LE(12);
const gltf = JSON.parse(glb.toString('utf8', 20, 20 + jsonLen));
const nodeNames = gltf.nodes.map(n => n.name);
['head', 'torso', 'arm-left', 'arm-right', 'leg-left', 'leg-right'].forEach(n => assert(nodeNames.includes(n), `部品 ${n} がある`));
assert.strictEqual((gltf.skins || []).length, 0, '骨(スキン)は無い(部品ごとの回転で動く作り)');
const clipNames = gltf.animations.map(a => a.name);
['idle', 'walk', 'attack-melee-right', 'attack-kick-right', 'emote-yes', 'die'].forEach(n => assert(clipNames.includes(n), `動き ${n} がある`));
gltf.images.forEach(img => assert(fs.existsSync(path.join(path.dirname(glbPath), img.uri)), `テクスチャ ${img.uri} がある`));
const license = fs.readFileSync(path.join(root, 'images/models/blocky/License-Kenney-BlockyCharacters.txt'), 'utf8');
assert(/CC0|Creative Commons Zero/.test(license), 'ライセンス(CC0)の表記が同じ場所にある');
assert(glb.length < 300 * 1024, 'モデルは軽い(300KB未満)');

// --- 2. モデルの組み立て(本物のglbの代わりに、同じ名前の部品でできた偽のシーンで試す) ---
const context = { console, performance, setTimeout, Math };
context.window = context; context.self = context; context.globalThis = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root, 'js/vendor/three.min.js'), 'utf8'), context, { filename: 'three' });
const THREE = context.THREE;
const out = transformSync('models-blocky-hero.ts', read('js/models-blocky-hero.ts'));
if (out.errors.length) throw new Error(out.errors.map(e => e.message).join('\n'));
vm.runInContext(out.code, context, { filename: 'models-blocky-hero' });

assert.strictEqual(context.buildBlockyHeroModel(), null, '読み込み前(または失敗時)は null → 従来のモデルを使う');
assert.strictEqual(context.isBlockyHeroEnabled(), false, '読み込み前は使えない扱い');

const fakeScene = new THREE.Group();
const top = new THREE.Group(); top.name = 'character-a'; fakeScene.add(top);
const rootNode = new THREE.Group(); rootNode.name = 'root'; top.add(rootNode);
const sharedMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });
['leg-left', 'leg-right', 'torso', 'arm-left', 'arm-right', 'head'].forEach(n => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.8, 0.4), sharedMaterial);
  m.name = n; rootNode.add(m);
});
const track = (node) => new THREE.QuaternionKeyframeTrack(node + '.quaternion', [0, 0.4], [0, 0, 0, 1, 0, 0, 0, 1]);
const clips = ['idle', 'attack-melee-right', 'attack-kick-right', 'emote-yes'].map(n => new THREE.AnimationClip(n, 0.4, [track('head'), track('arm-right')]));
vm.runInContext('blockyHero.scene = __scene; blockyHero.clips = __clips;', Object.assign(context, { __scene: fakeScene, __clips: clips }));

assert.strictEqual(context.isBlockyHeroEnabled(), true, '読み込み済みなら使える');
const hero = context.buildBlockyHeroModel({});
assert(hero && hero.isGroup, 'モデルが作られる');
assert.strictEqual(hero.userData.isBlockyHero, true, '目印(isBlockyHero)が付く');
assert.strictEqual(hero.userData.head.name, 'head', 'userData.head = 頭');
assert.strictEqual(hero.userData.armL.name, 'arm-left', 'userData.armL = 左腕');
assert.strictEqual(hero.userData.armR.name, 'arm-right', 'userData.armR = 右腕');
assert.strictEqual(hero.userData.legL.name, 'leg-left', 'userData.legL = 左足');
assert.strictEqual(hero.userData.legR.name, 'leg-right', 'userData.legR = 右足');
assert(hero.userData.equipTintMaterials && hero.userData.equipTintMaterials.main, '上着の色(装備レベル)の対象材質が登録される');
assert.notStrictEqual(hero.userData.torso.material, sharedMaterial, '材質は1体ごとに複製される(色の変更が他へ移らない)');
const hero2 = context.buildBlockyHeroModel({});
assert.notStrictEqual(hero2.userData.torso.material, hero.userData.torso.material, '2体目とも材質が別');

// 動き: idle を流している → 攻撃を1回流す → 終わったら idle に戻る
assert.strictEqual(hero.userData.blockyCurrent.getClip().name, 'idle', '最初は idle');
context.playBlockyHeroClip(hero, 'attack-melee-right');
assert.strictEqual(hero.userData.blockyCurrent.getClip().name, 'attack-melee-right', '攻撃の動きに切り替わる');
let now = 1000;
context.updateBlockyHeroMixer(hero, now);
for (let i = 0; i < 12; i++) { now += 60; context.updateBlockyHeroMixer(hero, now); } // 0.72秒ぶん進める(動きは0.4秒)
assert.strictEqual(hero.userData.blockyCurrent.getClip().name, 'idle', '攻撃が終わると idle に戻る');
context.playBlockyHeroClip(hero, 'no-such-clip');
assert.strictEqual(hero.userData.blockyCurrent.getClip().name, 'idle', '無い動きを指定しても何も起きない');

// 止められる
context.USE_BLOCKY_HERO = false;
assert.strictEqual(context.buildBlockyHeroModel(), null, 'window.USE_BLOCKY_HERO=false で従来のモデルに戻せる');

// --- 3. 配線 ---
const main = read('src/main.ts');
const iLoader = main.indexOf("'js/vendor/GLTFLoader.js'"), iThree = main.indexOf("'js/vendor/three.min.js'"), iHero = main.indexOf("'js/models-blocky-hero.ts'"), iTrainer = main.indexOf("'js/models-trainer.ts'");
assert(iThree >= 0 && iLoader > iThree, 'GLTFLoader は three.min.js の後に読み込む');
assert(iHero > iLoader && iHero > iTrainer, '主人公モデルは GLTFLoader とトレーナーモデルの後に読み込む');
const sw = read('sw.js');
['./js/vendor/GLTFLoader.js', './js/models-blocky-hero.js', './images/models/blocky/character-e.glb', './images/models/blocky/Textures/texture-e.png'].forEach(u => assert(sw.includes(u), `sw.js のプリキャッシュに ${u} がある`));
const scene = read('js/battle-scene.ts');
assert(/window\.buildBlockyHeroModel\(\{ fighter: f \}\)/.test(scene) && /const m = blockyHero \? blockyHero : isTrainer/.test(scene), '戦闘では3Dモデルを使い、無ければ従来のモデルへ');
assert(read('js/models-common.ts').includes('updateBlockyHeroMixer'), '毎フレームの更新(updateCharacterPresentation)から動きを進める');
const fx = read('js/battle-effects.ts');
assert(fx.includes("'attack-kick-right'") && fx.includes("'emote-yes'"), '攻撃・補助の動きから3Dモデルの動きを流す');

console.log('Blocky hero tests passed: asset, build, clips, fallback, wiring.');
