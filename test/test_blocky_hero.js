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
const baseTexture = new THREE.Texture();
const sharedMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, map: baseTexture });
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

// 歩く/止まるで動きが切り替わる(models-trainer.ts の updateWalkAnimation を取り出して試す)
const trainerText = read('js/models-trainer.ts');
const walkStart = trainerText.indexOf('function updateWalkAnimation');
const walkEnd = trainerText.indexOf('/** 宝箱操作用');
assert(walkStart >= 0 && walkEnd > walkStart, 'updateWalkAnimation が見つかる');
const walkOut = transformSync('walk.ts', trainerText.slice(walkStart, walkEnd));
if (walkOut.errors.length) throw new Error(walkOut.errors.map(e => e.message).join('\n'));
vm.runInContext(walkOut.code, context, { filename: 'walk' });
context.playBlockyHeroClip(hero, 'idle', { loop: true });
// 偽の clip に walk を足す(上の偽シーンには idle と攻撃だけがあるため)
context.__walk = new THREE.AnimationClip('walk', 0.4, [track('head')]);
vm.runInContext('blockyHero.clips.push(__walk);', context);
const walkHero = context.buildBlockyHeroModel({});
context.updateWalkAnimation(walkHero, 0.016, true);
assert.strictEqual(walkHero.userData.blockyCurrent.getClip().name, 'walk', '移動中は walk の動きになる');
context.updateWalkAnimation(walkHero, 0.016, false);
assert.strictEqual(walkHero.userData.blockyCurrent.getClip().name, 'idle', '止まると idle の動きに戻る');
const legacy = new THREE.Group();
legacy.userData = { legL: new THREE.Group(), legR: new THREE.Group(), armL: new THREE.Group(), armR: new THREE.Group(), walkPhase: 0 };
context.updateWalkAnimation(legacy, 0.1, true);
assert(legacy.userData.walkPhase > 0 && Math.abs(legacy.userData.legL.rotation.x) > 0, '従来のモデルは今までどおり手足を振って歩く');

// 島・フィールドの主人公の作り直し: 読み込みが終わっていれば refreshPlayerFieldModel を呼び、古い顔アイコンも捨てる
let refreshed = 0;
context.refreshPlayerFieldModel = () => { refreshed++; };
context.TRAINER = { _iconUrl: 'old-icon' };
context.applyBlockyHeroToPlayers(); // 選ばれている見た目の絵を読み込んでから作り直すので、結果は後で確認する(finish)

// 止められる
context.USE_BLOCKY_HERO = false;
context.applyBlockyHeroToPlayers();
assert.strictEqual(context.buildBlockyHeroModel(), null, 'window.USE_BLOCKY_HERO=false で従来のモデルに戻せる');

// --- 3. 配線 ---
const main = read('src/main.ts');
const iLoader = main.indexOf("'js/vendor/GLTFLoader.js'"), iThree = main.indexOf("'js/vendor/three.min.js'"), iHero = main.indexOf("'js/models-blocky-hero.ts'"), iTrainer = main.indexOf("'js/models-trainer.ts'");
assert(iThree >= 0 && iLoader > iThree, 'GLTFLoader は three.min.js の後に読み込む');
assert(iHero > iLoader && iHero > iTrainer, '主人公モデルは GLTFLoader とトレーナーモデルの後に読み込む');
const sw = read('sw.js');
['./js/vendor/GLTFLoader.js', './js/models-blocky-hero.js', './images/models/blocky/character-e.glb', './images/models/blocky/Textures/texture-e.png'].forEach(u => assert(sw.includes(u), `sw.js のプリキャッシュに ${u} がある`));
const trainerSrc = read('js/models-trainer.ts');
assert(/window\.buildBlockyHeroModel\(\{ fighter \}\)/.test(trainerSrc) && trainerSrc.includes('blockyFresh ?? buildTrainerModel'), '主人公の作り直し(rebuildTrainerVisual)は3Dモデルを優先し、無ければ従来のモデル');
assert(/isBlockyHero\) \{[\s\S]*?playBlockyHeroClip\(group, moving \? 'walk' : 'idle'/.test(trainerSrc), '歩く/待機の動きは moving で切り替える');
assert(trainerSrc.includes("'interact-right'"), '宝箱を開ける動き(interact-right)がある');
assert(/window\.applyBlockySkin\(targetGroup, fresh\.userData\.blockySkin\)/.test(trainerSrc), '作り直し(部品を移したあと)に、移し先へ見た目の絵をかけ直す');
assert(/loadBlockyHeroAssets[\s\S]*?Promise\.race[\s\S]*?4000[\s\S]*?applyBlockyHeroToPlayers/.test(main), '起動時に3Dモデルの読み込みを最大4秒だけ待ち、終わったら主人公を差し替える');
assert(read('js/party.ts').includes('window.buildBlockyHeroModel({ fighter })'), 'パーティ画面の顔アイコンも3Dモデルを使う');
assert(read('js/story.ts').includes("blockyHeroForPortrait"), '会話の顔アイコンも3Dモデルを使う(キャッシュのキーも分ける)');
const scene = read('js/battle-scene.ts');
assert(/window\.buildBlockyHeroModel\(\{ fighter: f \}\)/.test(scene) && /const m = blockyHero \? blockyHero : isTrainer/.test(scene), '戦闘では3Dモデルを使い、無ければ従来のモデルへ');
assert(read('js/models-common.ts').includes('updateBlockyHeroMixer'), '毎フレームの更新(updateCharacterPresentation)から動きを進める');
const fx = read('js/battle-effects.ts');
assert(fx.includes("'attack-kick-right'") && fx.includes("'emote-yes'"), '攻撃・補助の動きから3Dモデルの動きを流す');

// --- 4. 見た目(18種類の絵) ---
const skinIds = 'abcdefghijklmnopqr'.split('');
assert.strictEqual(context.BLOCKY_SKINS.length, 18, '見た目は18種類');
assert.strictEqual(context.BLOCKY_SKINS.map(k => k.id).join(''), skinIds.join(''), '見た目のidは a〜r');
context.BLOCKY_SKINS.forEach(k => assert(k.label && k.label.length > 0, `見た目 ${k.id} に名前がある`));
skinIds.forEach(id => {
  assert(fs.existsSync(path.join(root, `images/models/blocky/Textures/texture-${id}.png`)), `絵 texture-${id}.png がある`);
  assert(fs.existsSync(path.join(root, `images/models/blocky/Previews/character-${id}.png`)), `選択画面の絵 character-${id}.png がある`);
});
assert.strictEqual(context.sanitizeBlockySkin('j'), 'j', '正しい値はそのまま');
['', 'z', 'ab', null, undefined, 5, 'E'].forEach(v => assert.strictEqual(context.sanitizeBlockySkin(v), 'e', `不正値 ${String(v)} は e になる`));

// 絵の差し替え: 読み込み済みの絵があれば、作ったモデルの絵が差し替わり、ほかのモデル・元の絵は変わらない
context.USE_BLOCKY_HERO = true;
context.__skinTex = new THREE.Texture();
vm.runInContext("blockySkinTextures['j'] = __skinTex;", context);
const jHero = context.buildBlockyHeroModel({ fighter: { skin: 'j' } });
const eHero = context.buildBlockyHeroModel({ fighter: { skin: 'e' } });
const badHero = context.buildBlockyHeroModel({ fighter: { skin: 'zzz' } });
assert.strictEqual(jHero.userData.blockySkin, 'j', 'モデルが見た目 j を覚えている');
assert.strictEqual(eHero.userData.blockySkin, 'e', 'モデルが見た目 e を覚えている');
assert.strictEqual(badHero.userData.blockySkin, 'e', '不正な見た目は e');

const finish = () => {
  assert.strictEqual(refreshed, 1, '読み込み済みなら島・フィールドの主人公を作り直す(止めているときの呼び出しは数えない)');
  assert.strictEqual(context.TRAINER._iconUrl, undefined, 'パーティ画面の顔アイコンも作り直す');
  const jMaps = []; jHero.traverse(o => { if (o.isMesh) jMaps.push(o.material.map); });
  assert(jMaps.length === 6 && jMaps.every(m => m === context.__skinTex), 'j のモデルの全部品の絵が差し替わる');
  const eMaps = []; eHero.traverse(o => { if (o.isMesh) eMaps.push(o.material.map); });
  assert(eMaps.every(m => m === baseTexture), 'e のモデルの絵は元のまま');
  assert.strictEqual(sharedMaterial.map, baseTexture, '元の材質(共有)の絵は変わらない');

  // 配線
  const saveSrc = read('js/save.ts');
  assert(/skin: \/\^\[a-r\]\$\/\.test\(f\.skin/.test(saveSrc), 'セーブに見た目(skin)を書き出す');
  assert(/TRAINER\.skin = \/\^\[a-r\]\$\/\.test\(data\.trainer\.skin/.test(saveSrc), 'ロード時は不正値・旧セーブを e にして読む');
  assert(read('js/party.ts').includes("skin: 'e',"), 'TRAINER の初期の見た目は e');
  const chooser = read('js/appearance-chooser.ts');
  assert(chooser.includes('function openBlockySkinChooser') && chooser.includes("window.isBlockyHeroEnabled() && Array.isArray(window.BLOCKY_SKINS)"), '3Dモデルが使えるときは18種類の選択画面になる(使えないときは従来の画面)');
  assert(read('css/style.css').includes('#appearance-options.skin-grid'), '18種類を並べるCSSがある');
  console.log('Blocky hero tests passed: asset, build, clips, fallback, wiring, skins.');
};
// 絵の適用は Promise の後で行われる
Promise.resolve().then(() => Promise.resolve()).then(() => Promise.resolve()).then(finish).catch(e => { console.error(e); process.exit(1); });
