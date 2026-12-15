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
const sharedMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, map: baseTexture }); // 本物のglbの材質と同じ種類
['leg-left', 'leg-right', 'torso', 'arm-left', 'arm-right', 'head'].forEach(n => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.8, 0.4), sharedMaterial);
  m.name = n; rootNode.add(m);
});
const track = (node) => new THREE.QuaternionKeyframeTrack(node + '.quaternion', [0, 0.4], [0, 0, 0, 1, 0, 0, 0, 1]);
const clips = ['idle', 'attack-melee-right', 'attack-kick-right', 'emote-yes'].map(n => new THREE.AnimationClip(n, 0.4, [track('head'), track('arm-right')]));
// 倒れる動き: 根元(root)を後ろへ90度倒す(本物の die と同じ向きの動き)
const dieRoot = new THREE.QuaternionKeyframeTrack('root.quaternion', [0, 0.3], [0, 0, 0, 1, -Math.sin(Math.PI / 4), 0, 0, Math.cos(Math.PI / 4)]);
clips.push(new THREE.AnimationClip('die', 0.3, [dieRoot]));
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
// 2026/12/16 追随(ループ13): 息切れ位相がdt積算化され updateWalkAnimation が
// updateExhaustionPhase を使うようになったため、補助関数から取り出す。
const walkStart = trainerText.indexOf('function updateExhaustionPhase');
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
// 2026/12/16 追随: 歩行は実変位駆動になった(壁押しで足だけ動くのを防ぐ)。
// 移動中として扱われるには位置も実際に動かす必要がある。
context.updateWalkAnimation(walkHero, 0.016, false); // 基準位置を記録
walkHero.position.x += 0.08;
context.updateWalkAnimation(walkHero, 0.016, true);
assert.strictEqual(walkHero.userData.blockyCurrent.getClip().name, 'walk', '移動中は walk の動きになる');
context.updateWalkAnimation(walkHero, 0.016, false);
assert.strictEqual(walkHero.userData.blockyCurrent.getClip().name, 'idle', '止まると idle の動きに戻る');
const legacy = new THREE.Group();
legacy.userData = { legL: new THREE.Group(), legR: new THREE.Group(), armL: new THREE.Group(), armR: new THREE.Group(), walkPhase: 0 };
context.updateWalkAnimation(legacy, 0.1, false); // 基準位置を記録(実変位駆動への追随)
legacy.position.x += 0.48;
context.updateWalkAnimation(legacy, 0.1, true);
assert(legacy.userData.walkPhase > 0 && Math.abs(legacy.userData.legL.rotation.x) > 0, '従来のモデルは今までどおり手足を振って歩く');

// 勝利ポーズ中は動きのデータを止める(腕を手で動かすため)
const pausedHero = context.buildBlockyHeroModel({});
let pt = 5000; context.updateBlockyHeroMixer(pausedHero, pt);
pausedHero.userData.blockyMixerPaused = true;
const timeBefore = pausedHero.userData.blockyCurrent.time;
pt += 100; context.updateBlockyHeroMixer(pausedHero, pt);
assert.strictEqual(pausedHero.userData.blockyCurrent.time, timeBefore, '止めている間は動きが進まない');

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
assert(/const fresh = buildHeroModel\(fighter\);/.test(trainerSrc) && /buildBlockyHeroModel\(\{ fighter \}\)/.test(trainerSrc) && trainerSrc.includes('blocky ?? buildTrainerModel'), '主人公の作り直し(rebuildTrainerVisual)は生成入口(buildHeroModel)経由で、3Dモデルを優先し、無ければ従来のモデル');
assert(/isBlockyHero\) \{[\s\S]*?playBlockyHeroClip\(group, moving \? 'walk' : 'idle'/.test(trainerSrc), '歩く/待機の動きは moving で切り替える');
assert(trainerSrc.includes("'interact-right'"), '宝箱を開ける動き(interact-right)がある');
assert(/window\.applyBlockyParts\(targetGroup, fresh\.userData\.blockyParts \|\| \{\}\)/.test(trainerSrc), '作り直し(部品を移したあと)に、移し先へ見た目(部品ごとの絵)をかけ直す');
assert(/loadBlockyHeroAssets[\s\S]*?Promise\.race[\s\S]*?4000/.test(main), '起動時に3Dモデルの読み込みを最大4秒だけ待つ');
assert(!/Promise\.race[\s\S]*?applyBlockyHeroToPlayers/.test(main), '読み込み完了時の主人公差し替えはモデル側の完了コールバックに一本化し、起動処理で二重実行しない');
assert(/resolve\(true\)[\s\S]*?applyBlockyHeroToPlayers\(\)/.test(read('js/models-blocky-hero.ts')), '3Dモデル読み込み完了時に主人公を差し替える');
assert(read('js/party.ts').includes('window.buildBlockyHeroModel({ fighter })'), 'パーティ画面の顔アイコンも3Dモデルを使う');
assert(read('js/story.ts').includes("blockyHeroForPortrait"), '会話の顔アイコンも3Dモデルを使う(キャッシュのキーも分ける)');
assert(/window\.BLOCKY_HERO_ROD_POS/.test(trainerSrc) && trainerSrc.includes('defaultRodPos'), '釣り竿は、3Dモデルのときは専用の位置へ・従来のモデルでは元の位置へ');
assert(/if \(model\.userData\.isBlockyHero\) \{[\s\S]*?色は掛けない/.test(read('js/models-common.ts')), '3Dモデルの主人公には装備レベルの色を掛けない(服の絵で表す)');
assert(read('js/battle-effects.ts').includes('mesh.userData.blockyMixerPaused = true'), '勝利ポーズ中は3Dモデルの動きを止める');
const commonSrc = read('js/models-common.ts');
assert(/if \(scarfItem && !model\.userData\.isBlockyHero/.test(commonSrc) && /if \(bootsItem && !model\.userData\.isBlockyHero/.test(commonSrc), '3Dモデルの主人公には、服・足の小物(マント・ブーツ)を出さない(服の絵で表す)');
assert(/if \(headItem\) \{[\s\S]*?createHatMesh/.test(commonSrc), '帽子は3Dモデルの主人公にも従来どおり付く');
const scene = read('js/battle-scene.ts');
assert(/window\.buildHeroModel\(f\)/.test(scene) && /const m = heroModel \? heroModel : blockyHero \? blockyHero : isTrainer/.test(scene), '戦闘では生成入口(buildHeroModel)を使い、無ければ3Dモデル・従来のモデルへ');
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
['', 'z', 'ab', null, undefined, 5, 'E'].forEach(v => assert.strictEqual(context.sanitizeBlockySkin(v), 'd', `不正値 ${String(v)} は d になる`));

// 絵の差し替え: 読み込み済みの絵があれば、作ったモデルの絵が差し替わり、ほかのモデル・元の絵は変わらない
context.USE_BLOCKY_HERO = true;
context.__skinTex = new THREE.Texture();
vm.runInContext("blockySkinTextures['j'] = __skinTex;", context);
const jHero = context.buildBlockyHeroModel({ fighter: { skin: 'j' } });
const eHero = context.buildBlockyHeroModel({ fighter: { skin: 'e' } });
const badHero = context.buildBlockyHeroModel({ fighter: { skin: 'zzz' } });
assert.strictEqual(jHero.userData.blockySkin, 'j', 'モデルが見た目 j を覚えている');
assert.strictEqual(eHero.userData.blockySkin, 'e', 'モデルが見た目 e を覚えている');
assert.strictEqual(badHero.userData.blockySkin, 'd', '不正な見た目は d');

// 部品ごとの絵: 頭=e、胴と両腕=j、両足=r
context.__texR = new THREE.Texture();
vm.runInContext("blockySkinTextures['r'] = __texR;", context);
const mixHero = context.buildBlockyHeroModel({ fighter: { skin: 'e' } });
context.applyBlockyParts(mixHero, { head: 'e', body: 'j', legs: 'r' });
// --- 頭を左右に振り続ける動きを取り除く ---
{
  const q = (node) => new THREE.QuaternionKeyframeTrack(node + '.quaternion', [0, 0.5], [0, 0, 0, 1, 0, 0.13, 0, 0.99]);
  const mk = (name) => new THREE.AnimationClip(name, 0.5, [q('head'), q('arm-right')]);
  const out = context.blockyStripHeadSway([mk('idle'), mk('walk'), mk('attack-melee-right'), mk('emote-no'), mk('emote-yes')]);
  const heads = (c) => c.tracks.filter(tr => tr.name.startsWith('head.')).length;
  ['idle', 'walk', 'attack-melee-right'].forEach((n, i) => { assert.strictEqual(heads(out[i]), 0, `${n} から頭の動きが無くなる`); });
  // 待機(idle)は腕も振れ続けて「手をぶらぶら」に見えるので、腕の動きも取り除く。歩き・攻撃の腕の動きは残す
  assert.strictEqual(out[0].tracks.length, 0, 'idle から腕の動きも無くなる(戦闘中に手がぶらぶらしない)');
  ['walk', 'attack-melee-right'].forEach((n, i) => { assert.strictEqual(out[i + 1].tracks.length, 1, `${n} の腕の動きは残る`); });
  assert.strictEqual(out[3].tracks.length, 2, 'emote-no は頭も腕もそのまま');
  assert.strictEqual(heads(out[3]), 1, 'emote-no(首を横に振る表現)は残す');
  assert.strictEqual(heads(out[4]), 1, 'emote-yes(うなずく表現)は残す');
}
assert(read('js/models-blocky-hero.ts').includes('blockyHero.clips = blockyStripHeadSway('), '読み込んだ動きから頭の振れを取り除いて使う');

// --- 倒れる動き(die): 最後の姿勢で止まり、ふっかつで立ち姿に戻る ---
{
  const dh = context.buildBlockyHeroModel({});
  let now2 = 9000; context.updateBlockyHeroMixer(dh, now2);
  context.playBlockyHeroClip(dh, 'die', { hold: true });
  for (let i = 0; i < 12; i++) { now2 += 60; context.updateBlockyHeroMixer(dh, now2); } // 0.72秒(動きは0.3秒)
  assert.strictEqual(dh.userData.blockyCurrent.getClip().name, 'die', '倒れる動きは終わっても idle に戻らず、最後の姿勢で止まる');
  const rootNode = dh.getObjectByName('root');
  assert(Math.abs(rootNode.quaternion.x) > 0.6, '根元が倒れた姿勢になっている');
  context.resetBlockyHeroPose(dh);
  assert.strictEqual(dh.userData.blockyCurrent.getClip().name, 'idle', 'ふっかつで idle に戻る');
  now2 += 60; context.updateBlockyHeroMixer(dh, now2);
  assert(Math.abs(rootNode.quaternion.x) < 1e-6 && Math.abs(rootNode.quaternion.w - 1) < 1e-6, '根元の向きが元に戻る(寝たまま残らない)');
}
const faintSrc = read('js/battle-effects.ts');
assert(/isBlockyHero && typeof window\.playBlockyHeroClip === 'function'\) window\.playBlockyHeroClip\(mesh, 'die', \{ hold: true \}\)/.test(faintSrc), '倒れたとき、3Dモデルの主人公は die の動きを流す');
assert(faintSrc.includes('window.resetBlockyHeroPose(mesh)'), 'ふっかつのとき、3Dモデルの主人公を立ち姿へ戻す');
// 2026/12/15 追随: 沈み込み量はキャラごとの hitAmp 倍(-0.16 * hitAmp)に
// なり、最終姿勢の再適用(applyFaintFinalPose)にも同じ除外が入った。
// 主人公を除外する意図は不変なので、新しい形で両方を見る。
assert(/if \(!mesh\.userData\.isBlockyHero\) \{[\s\S]{0,300}?mesh\.position\.y = -0\.16 \*/.test(faintSrc), '3Dモデルの主人公には、沈み込みと傾きを足さない(素材の倒れる動きと二重にしない)');
assert(/if \(!mesh\.userData\.isBlockyHero\) \{[\s\S]{0,300}?const faintEndY = -0\.16 \*/.test(faintSrc), 'ひんし遷移中も3Dモデルの主人公には沈み込みを足さない');

// --- 手の肌の色をそろえる ---
assert.strictEqual(context.isBlockySkinTone(245, 209, 168), true, '薄い桃色は肌色');
assert.strictEqual(context.isBlockySkinTone(139, 90, 64), true, '茶色は肌色');
[[120, 120, 130], [90, 180, 120], [255, 190, 70], [60, 70, 120], [210, 80, 70]].forEach(c => assert.strictEqual(context.isBlockySkinTone(...c), false, `${c} は肌色でない(ロボ・ゾンビ・黄色い服・紺・赤い服)`));
{
  const W = 8, H = 4, px = new Uint8ClampedArray(W * H * 4);
  const put = (x, y, r, g, b, a = 255) => { const i = (y * W + x) * 4; px[i] = r; px[i + 1] = g; px[i + 2] = b; px[i + 3] = a; };
  put(0, 0, 245, 209, 168);         // 範囲内の肌 → 塗り替わる
  put(1, 0, 235, 190, 150);         // 範囲内の肌の影 → 濃淡を残して塗り替わる
  put(2, 0, 60, 70, 120);           // 範囲内の袖(紺) → そのまま
  put(3, 0, 245, 209, 168, 0);      // 透明 → そのまま
  put(5, 2, 245, 209, 168);         // 範囲外の肌 → そのまま
  const changed = context.blockyRecolorSkin(px, W, [{ x: 0, y: 0, w: 4, h: 2 }], [245, 209, 168], [139, 90, 64], 70);
  assert.strictEqual(changed, 2, '範囲内の肌の2画素だけ塗り替える');
  assert.deepStrictEqual(Array.from(px.slice(0, 3)), [139, 90, 64], '肌の色が目的の色になる');
  assert.deepStrictEqual(Array.from(px.slice(4, 7)), [129, 71, 46], '濃淡(影)は残る');
  assert.deepStrictEqual(Array.from(px.slice(8, 11)), [60, 70, 120], '袖の色は変わらない');
  const j = (5 * 1 + 2 * W) * 4;
  assert.deepStrictEqual(Array.from(px.slice(j, j + 3)), [245, 209, 168], '範囲外は変わらない');
}

// --- 装備のレア度で服・足が変わる ---
const T = context.BLOCKY_OUTFIT_BY_RARITY;
[1, 2, 3, 4, 5].forEach(r => {
  assert(/^[a-r]$/.test(T.body[r]) && /^[a-r]$/.test(T.legs[r]), `レア度${r}の服・足の見た目が決まっている`);
  assert(fs.existsSync(path.join(root, `images/models/blocky/Textures/texture-${T.body[r]}.png`)), `レア度${r}の服の絵がある`);
  assert(fs.existsSync(path.join(root, `images/models/blocky/Textures/texture-${T.legs[r]}.png`)), `レア度${r}の足の絵がある`);
});
assert.strictEqual(new Set([1, 2, 3, 4, 5].map(r => T.body[r])).size, 5, '服はレア度ごとに全部違う見た目');
assert.strictEqual(new Set([1, 2, 3, 4, 5].map(r => T.legs[r])).size, 5, '足もレア度ごとに全部違う見た目');
const bare = context.blockyOutfitParts({ skin: 'a', equips: {} });
assert.strictEqual(`${bare.head}${bare.body}${bare.legs}`, 'aaa', '装備なしは、選んだ見た目のまま');
const dressed = context.blockyOutfitParts({ skin: 'a', equips: { '服': { rarity: 3 }, '足': { rarity: 5 }, '頭': { rarity: 5 } } });
assert.strictEqual(dressed.head, 'a', '頭(顔・髪)は選んだ見た目のまま(頭の装備でも変わらない)');
assert.strictEqual(dressed.body, T.body[3], '服の装備(レア度3)で胴と腕が変わる');
assert.strictEqual(dressed.legs, T.legs[5], '足の装備(レア度5)で足が変わる');
const onlyBody = context.blockyOutfitParts({ skin: 'a', equips: { '服': { rarity: 1 } } });
assert.strictEqual(onlyBody.legs, 'a', '足の装備が無ければ、足は選んだ見た目のまま');
const odd = context.blockyOutfitParts({ skin: 'zzz', equips: { '服': { rarity: 9 }, '足': { rarity: 'x' } } });
assert.strictEqual(`${odd.head}${odd.body}${odd.legs}`, 'ddd', '不正な見た目・レア度は、既定の見た目に落ちる');
// モデルを作ると、装備の服が貼られる(絵が読み込み済みのとき)
context.__tex3 = new THREE.Texture(); context.__tex5 = new THREE.Texture();
vm.runInContext(`blockySkinTextures['${T.body[3]}'] = __tex3; blockySkinTextures['${T.legs[5]}'] = __tex5;`, context);
const outfitHero = context.buildBlockyHeroModel({ fighter: { skin: 'e', equips: { '服': { rarity: 3 }, '足': { rarity: 5 } } } });
// 読み込み済みの絵は、その場で貼られる(顔アイコン・試着プレビューは同じ瞬間に撮るので、あとから貼るのでは間に合わない)
context.__texP = new THREE.Texture();
vm.runInContext("blockySkinTextures['p'] = __texP;", context);
const syncHero = context.buildBlockyHeroModel({ fighter: { skin: 'e', equips: { '服': { rarity: 2 } } } });
assert.strictEqual(syncHero.getObjectByName('torso').material.map, context.__texP, '読み込み済みの絵は、モデルを作った直後に貼られている');
assert.strictEqual(syncHero.getObjectByName('arm-left').material.map, context.__texP, '腕も同じ');
const finish = () => {
  const om = (n) => outfitHero.getObjectByName(n).material.map;
  assert.strictEqual(om('head'), baseTexture, '頭は選んだ見た目(e)の絵のまま');
  ['torso', 'arm-left', 'arm-right'].forEach(n => assert.strictEqual(om(n), context.__tex3, `${n} は服(レア度3)の絵`));
  ['leg-left', 'leg-right'].forEach(n => assert.strictEqual(om(n), context.__tex5, `${n} は足(レア度5)の絵`));
  const mapOf = (name) => mixHero.getObjectByName(name).material.map;
  assert.strictEqual(mapOf('head'), baseTexture, '頭は e の絵');
  ['torso', 'arm-left', 'arm-right'].forEach(n => assert.strictEqual(mapOf(n), context.__skinTex, `${n} は j の絵`));
  ['leg-left', 'leg-right'].forEach(n => assert.strictEqual(mapOf(n), context.__texR, `${n} は r の絵`));
  assert.strictEqual(mixHero.userData.blockyParts.body, 'j', '指定した部品の見た目を覚えている');
  assert.strictEqual(refreshed, 1, '読み込み済みなら島・フィールドの主人公を作り直す(止めているときの呼び出しは数えない)');
  assert.strictEqual(context.TRAINER._iconUrl, undefined, 'パーティ画面の顔アイコンも作り直す');
  const coreParts = ['head', 'torso', 'arm-left', 'arm-right', 'leg-left', 'leg-right'];
  const jMaps = coreParts.map(n => jHero.getObjectByName(n).material.map);
  assert(jMaps.every(m => m === context.__skinTex), 'j のモデルの身体6部品の絵が差し替わる');
  const eMaps = coreParts.map(n => eHero.getObjectByName(n).material.map);
  assert(eMaps.every(m => m === baseTexture), 'e のモデルの身体6部品の絵は元のまま');
assert(jHero.getObjectByName('food-hero-apron'), '料理人エプロンの部品が主人公に付く');
assert(jHero.getObjectByName('food-hero-satchel'), '料理人ポーチの部品が主人公に付く');
assert(jHero.getObjectByName('food-hero-chef-cap'), '料理人コック帽の部品が主人公に付く');
assert.strictEqual(jHero.getObjectByName('food-hero-apron').visible, false, '服未装備ではエプロンを固定表示しない');
assert.strictEqual(jHero.getObjectByName('food-hero-satchel').visible, false, '服未装備ではポーチを固定表示しない');
assert.strictEqual(jHero.getObjectByName('food-hero-chef-cap').visible, false, '頭未装備ではコック帽を固定表示しない');
const chefHero = context.buildBlockyHeroModel({ fighter: { skin: 'j', equips: { '頭': { rarity: 1 }, '服': { rarity: 2 }, '足': null } } });
assert.strictEqual(chefHero.getObjectByName('food-hero-apron').visible, true, '服装備時だけエプロンを表示する');
assert.strictEqual(chefHero.getObjectByName('food-hero-satchel').visible, true, '服装備時だけポーチを表示する');
assert.strictEqual(chefHero.getObjectByName('food-hero-chef-cap').visible, true, '頭装備時だけコック帽を表示する');
assert.strictEqual(chefHero.getObjectByName('food-hero-apron').children.filter(o => o.name === 'food-hero-apron-body').length, 1, 'エプロン本体が二重化しない');
// 2026/11/27 見直し: 小物の大きさは「胴・頭の部品そのもの」から決める。
// (以前は子の腕・頭まで含めて測っていたため、エプロンが顔まで伸び、ポーチが腕の外へ浮いていた)
// 本物の glb と同じ作り(腕と頭が胴の子・頭は 0.1 倍・胴は y 0.3〜1.2)の模型で、位置と大きさを確かめる
{
  const part = (name, w, h, d, x, y, z) => { const geo = new THREE.BoxGeometry(w, h, d); geo.translate(x, y, z); const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial()); m.name = name; return m; };
  const realTorso = part('torso', 0.8, 0.9, 0.6, 0, 0.75, 0); // y 0.3〜1.2
  realTorso.position.set(0, 0.7, 0);
  const realArmL = part('arm-left', 0.4, 1.1, 0.4, 0.2, -0.45, 0); realArmL.position.set(0.4, 1.1, -0.1);
  const realArmR = part('arm-right', 0.4, 1.1, 0.4, -0.2, -0.45, 0); realArmR.position.set(-0.4, 1.1, -0.1);
  const realHead = part('head', 8, 8, 8, 0, 4, 0); realHead.position.set(0, 1.2, 0); realHead.scale.setScalar(0.1);
  realTorso.add(realArmL, realArmR, realHead);
  const model = new THREE.Group(); model.add(realTorso);
  model.userData = { torso: realTorso, head: realHead };
  context.__realModel = model;
  vm.runInContext('addFoodHeroAccessories(__realModel);', context);
  model.updateMatrixWorld(true);
  const wbox = (o) => new THREE.Box3().setFromObject(o);
  const headB = wbox(realHead);
  const apronB = wbox(model.getObjectByName('food-hero-apron-body'));
  const bandB = wbox(model.getObjectByName('food-hero-apron-band'));
  const pouchB = wbox(model.getObjectByName('food-hero-satchel'));
  const capB = wbox(model.getObjectByName('food-hero-chef-cap'));
  const armsB = wbox(realArmL).union(wbox(realArmR));
  const torsoOnly = new THREE.Box3().setFromObject(new THREE.Mesh(realTorso.geometry)); // 胴の部品だけ(子を含まない): y 0.3〜1.2, x ±0.4
  const eps = 1e-3;
  assert(apronB.max.y <= torsoOnly.max.y + 0.7 + eps && apronB.max.y <= headB.min.y + eps, 'エプロンは顔(頭の部品)にかからない');
  assert(apronB.min.y >= 1.0 - eps, 'エプロンは胴の下端(=足の付け根)より下へ出ない');
  assert(apronB.max.x - apronB.min.x < 0.8, 'エプロンの幅は胴(0.8)より細い');
  assert(apronB.max.y - apronB.min.y < 0.9, 'エプロンの高さは胴(0.9)より低い');
  assert(bandB.max.y <= headB.min.y && bandB.min.y >= 1.0 - eps, '腰ひもは胴の高さの中にある');
  assert(pouchB.min.x > armsB.min.x && pouchB.max.x < armsB.max.x, 'ポーチは両腕の外へ浮かない');
  assert(Math.abs(pouchB.max.x) <= 0.4 + eps || Math.abs(pouchB.min.x) <= 0.4 + eps, 'ポーチは胴の幅の中に収まる');
  assert(pouchB.min.y >= 1.0 - eps && pouchB.max.y <= headB.min.y, 'ポーチは胴の高さの中(頭より下)にある');
  const headH = headB.max.y - headB.min.y;
  assert(capB.max.y <= headB.max.y + eps, 'コック帽は頭の上へ出ない(頭装備の帽子と二重にならない)');
  assert(capB.min.y >= headB.min.y - eps, 'コック帽は頭の部品の範囲にある');
  assert(capB.max.x - capB.min.x < headB.max.x - headB.min.x + headH * 0.2, 'コック帽は頭より一回りしか大きくない');
}
context.syncFoodHeroAccessories(chefHero, { equips: { '頭': null, '服': null, '足': null } });
assert.strictEqual(chefHero.getObjectByName('food-hero-apron').visible, false, '服を外すとエプロンが消える');
assert.strictEqual(chefHero.getObjectByName('food-hero-satchel').visible, false, '服を外すとポーチが消える');
assert.strictEqual(chefHero.getObjectByName('food-hero-chef-cap').visible, false, '頭を外すとコック帽が消える');
  assert(/isFoodHeroAccessory/.test(read('js/models-common.ts')), '料理人小物は頭装備の位置計測から除外される');
  assert.strictEqual(sharedMaterial.map, baseTexture, '元の材質(共有)の絵は変わらない');

  // 配線
  const saveSrc = read('js/save.ts');
  assert(/skin: \/\^\[a-r\]\$\/\.test\(f\.skin/.test(saveSrc), 'セーブに見た目(skin)を書き出す');
  assert(/TRAINER\.skin = \/\^\[a-r\]\$\/\.test\(data\.trainer\.skin/.test(saveSrc), 'ロード時は不正値・旧セーブを e にして読む');
  assert(read('js/party.ts').includes("skin: 'd',"), 'TRAINER の初期の見た目は d');
  const chooser = read('js/appearance-chooser.ts');
  assert(chooser.includes('function openBlockySkinChooser') && chooser.includes("window.isBlockyHeroEnabled() && Array.isArray(window.BLOCKY_SKINS)"), '3Dモデルが使えるときは18種類の選択画面になる(使えないときは従来の画面)');
  assert(read('css/style.css').includes('#appearance-options.skin-grid'), '18種類を並べるCSSがある');
  console.log('Blocky hero tests passed: asset, build, clips, fallback, wiring, skins.');
};
// 絵の適用は Promise の後で行われる
Promise.resolve().then(() => Promise.resolve()).then(() => Promise.resolve()).then(finish).catch(e => { console.error(e); process.exit(1); });
