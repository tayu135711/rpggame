/*
  キャラごとのモーション・演出プロファイルのテスト (2026/12/09 追加)
   ・全106種がプロファイルを持ち、組み合わせ(得意な動き・味付け・待機・被弾・演出)が互いに被らない
   ・敵のときも味方のときも同じプロファイルになる(進化後は進化後の姿として別になる)
   ・主人公のすがた・タケオ・桜餅・お絵かき味方も区別される
   ・攻撃の味付けは途中の姿勢だけを変え、終わりには元の姿勢にぴったり戻る(当たる瞬間は変えない)
   ・待機・被弾もキャラごとに違い、被弾は攻撃者から離れる向きを保って元に戻る
   ・演出の粒は、攻撃したキャラによって形・色・飛び方が変わる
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
const THREE = require(path.join(root, 'js/vendor/three.min.js'));
const fxSrc = read('js/battle-effects.ts');
const between = (startMarker, endMarker) => {
  const a = fxSrc.indexOf(startMarker);
  const b = fxSrc.indexOf(endMarker, a);
  if (a < 0 || b < 0) throw new Error('marker not found: ' + startMarker);
  return fxSrc.slice(a, b);
};

/* ---------------------------------------------------------
   1. プロファイルの解決
--------------------------------------------------------- */
console.log('\n[プロファイル] 全キャラの割り当て');
const typesSrc = read('js/models-enemy-types.ts');
const enemies = [...typesSrc.matchAll(/\{ name: '([^']+)',\s+color: (0x[0-9a-fA-F]+), build: \w+,\s+baseHp: \d+(?:, captureBaseHp: \d+)?, atk: \d+,[^\n]*?element: '(\w+)'/g)]
  .map(m => ({ name: m[1], color: parseInt(m[2], 16), element: m[3] }));
const evolvedNames = {};
for (const m of typesSrc.matchAll(/\{ name: '([^']+)',(?:(?!\{ name:)[\s\S])*?evolvedName: '([^']+)'/g)) evolvedNames[m[1]] = m[2];
enemies.forEach(e => { if (evolvedNames[e.name]) e.evolvedName = evolvedNames[e.name]; });
check('敵の定義を106種読み取れている', enemies.length === 106, String(enemies.length));

const profileSrc = between('/* ---------------------------------------------------------\n   キャラごとのモーション・演出プロファイル', 'function triggerAttackMotion');
const poolSrc = between('type EnemyMotionPool', 'window.ENEMY_MOTION_RULES = ENEMY_MOTION_RULES;') + 'window.ENEMY_MOTION_RULES = ENEMY_MOTION_RULES;';
const timingSrc = between('const BOLT_MOTION = ', '/** 狙った相手の方向へ斜めに踏み込む動き');
const pctx = {
  window: { ENEMY_TYPES: enemies }, Math, Array, console, THREE,
  ELEMENT_EFFECT_COLORS: { fire: 0xff5522, water: 0x3fa8ff, nature: 0x4fae4f, dark: 0x8a3fe0, light: 0xffe066 },
};
vm.createContext(pctx);
vm.runInContext(strip('profile.ts', timingSrc + '\n' + profileSrc + '\n' + poolSrc)
  + '\nthis.api = { getCharacterMotionProfile, resolveCharacterNormalMotion, resolveCharacterMotionIdentity, characterMotionProfileForMesh, pickEnemyNormalMotion, getAttackMotionDuration, getAttackMotionStrikeDelay, registerMotionParts, applyMotionParts, resetMotionParts, motionPartSwing, sharpBodyPulse, explosionBodyPulse, chargeReleasePulse };', pctx);
const api = pctx.api;

const profiles = enemies.map(e => api.getCharacterMotionProfile(e));
check('全106種がプロファイルを持つ', profiles.every(p => p && p.key && p.signatureMotion && p.flavor && p.fxShape && p.fxPattern));
const tupleOf = (p) => [p.signatureMotion, p.flavor, p.flavorAmp, p.flavorFreq, p.spinDir, p.armStyle, p.idleStyle, p.idleSpeed, p.idleAmp, p.idlePhase, p.hitStyle, p.hitAmp, p.defendStyle, p.supportStyle, p.fxShape, p.fxPattern, p.fxColor, p.fxCountMult, p.fxSpeed, p.fxSpin, p.boltShape, p.boltArc, p.slashAngle].join('|');
check('全106種の組み合わせが互いに被らない(使い回しになっていない)',
  new Set(profiles.map(tupleOf)).size === 106,
  'unique=' + new Set(profiles.map(tupleOf)).size);
const SIGNATURES = ['spin', 'jump', 'wobble', 'roll', 'normal', 'bolt', 'slap', 'claw', 'dragonClaw', 'headbutt', 'doubleSlap', 'bodyslam', 'slash', 'thrust', 'clamp', 'smash']; // dragonClaw=飴の大龍専用の爪(2026/12/16)
const SHAPES = ['sphere', 'cone', 'box', 'octa', 'tetra', 'torus', 'cylinder'];
const PATTERNS = ['rise', 'spiral', 'scatter', 'fountain', 'orbit', 'rain', 'wave', 'converge'];
check('得意な動き・粒の形・飛び方が、すべて実在するものになっている',
  profiles.every(p => SIGNATURES.includes(p.signatureMotion) && SHAPES.includes(p.fxShape) && PATTERNS.includes(p.fxPattern)));
check('得意な動きの長さと当たる瞬間が決まっている(ダメージのタイミングが崩れない)',
  profiles.every(p => { const d = api.getAttackMotionDuration(p.signatureMotion, false); const s = api.getAttackMotionStrikeDelay(p.signatureMotion, false); return d > 0 && s > 0 && s < d; }));
check('味付けの種類が広く分かれている(10種類以上)', new Set(profiles.map(p => p.flavor)).size >= 10, [...new Set(profiles.map(p => p.flavor))].join());
check('待機の種類が広く分かれている(8種類以上)', new Set(profiles.map(p => p.idleStyle)).size >= 8, [...new Set(profiles.map(p => p.idleStyle))].join());
// 2026/12/13 点検: 数値の微差ではなく、見た目で分かる型の組み合わせで被りを見る。
// 進化形も別形態として数え、主人公・タケオ・桜餅・トレーナーも含める。
const allFormProfiles = [];
for (const e of enemies) {
  allFormProfiles.push(api.getCharacterMotionProfile(e));
  if (e.evolvedName) allFormProfiles.push(api.getCharacterMotionProfile({ typeRef: e, name: e.evolvedName, evolved: true }));
}
for (const name of ['主人公', 'タケオ', '桜餅', 'トレーナー']) {
  allFormProfiles.push(api.getCharacterMotionProfile({ typeRef: { name, element: 'light', color: 0xffffff }, name }));
}
const qualitativeOf = (p) => [p.signatureMotion, p.flavor, p.idleStyle, p.armStyle, p.hitStyle, p.defendStyle, p.supportStyle, p.fxShape, p.fxPattern].join('|');
const coreOf = (p) => [p.signatureMotion, p.flavor, p.idleStyle, p.fxShape, p.fxPattern].join('|');
check('進化形を含む全162形態の見た目の組み合わせが被らない',
  allFormProfiles.length === 162 && new Set(allFormProfiles.map(qualitativeOf)).size === 162,
  `forms=${allFormProfiles.length} unique=${new Set(allFormProfiles.map(qualitativeOf)).size}`);
check('攻撃の味付け・待機・粒の核の組み合わせも全162形態で被らない',
  new Set(allFormProfiles.map(coreOf)).size === 162,
  'unique=' + new Set(allFormProfiles.map(coreOf)).size);
check('腕・被弾・防御・支援の型が一部だけに偏らず全種類使われている',
  new Set(allFormProfiles.map(p => p.armStyle)).size >= 6
  && new Set(allFormProfiles.map(p => p.hitStyle)).size === 8
  && new Set(allFormProfiles.map(p => p.defendStyle)).size === 6
  && new Set(allFormProfiles.map(p => p.supportStyle)).size >= 6,
  ['armStyle', 'hitStyle', 'defendStyle', 'supportStyle'].map(f => f + '=' + [...new Set(allFormProfiles.map(p => p[f]))].join(',')).join(' '));

console.log('\n[プロファイル] 敵と味方で同じ・進化と形態の区別');
check('敵の定義から作ったプロファイルと、味方(fighter)から作ったプロファイルが一致する',
  enemies.every(e => {
    const asEnemy = api.getCharacterMotionProfile(e);
    const asAlly = api.getCharacterMotionProfile({ typeRef: e, name: e.name });
    return asEnemy === asAlly;
  }));
const slimeType = enemies.find(e => e.name === 'いちごスライム');
const slimeBase = api.getCharacterMotionProfile({ typeRef: slimeType, name: slimeType.name });
const slimeEvolved = api.getCharacterMotionProfile({ typeRef: slimeType, name: slimeType.evolvedName, evolved: true });
check('進化後は、進化後の姿として別のプロファイルになる',
  slimeEvolved.key === '完熟いちごスライム' && tupleOf(slimeEvolved) !== tupleOf(slimeBase));
const heroHuman = api.getCharacterMotionProfile({ isTrainer: true, form: 'human', name: 'あなた' });
const heroSlime = api.getCharacterMotionProfile({ isTrainer: true, form: 'slime', name: 'あなた' });
const heroGolem = api.getCharacterMotionProfile({ isTrainer: true, form: 'golem', name: 'あなた' });
const heroGhost = api.getCharacterMotionProfile({ isTrainer: true, form: 'ghost', name: 'あなた' });
check('主人公の4つのすがたが互いに違う動きになる',
  new Set([heroHuman, heroSlime, heroGolem, heroGhost].map(tupleOf)).size === 4);
check('いちごスライムのすがたは、いちごスライム本人の動きになる(キャラそのものになる仕様)',
  heroSlime === slimeBase);
const takeo = api.getCharacterMotionProfile({ typeRef: { name: 'タケオ', element: 'light', color: 0xffd36b }, name: 'タケオ' });
const sweetPotato = api.getCharacterMotionProfile({ typeRef: { name: '桜餅', element: 'light', color: 0xff9fca }, name: '桜餅' });
check('タケオと桜餅も互いに違う動きになる', tupleOf(takeo) !== tupleOf(sweetPotato) && takeo.key === 'タケオ' && sweetPotato.key === '桜餅');
const drawnA = api.getCharacterMotionProfile({ typeRef: { name: 'あかまる', element: 'fire', drawnVisual: { primaryColor: 0xff0000, primaryElement: 'fire' } }, name: 'あかまる' });
const drawnB = api.getCharacterMotionProfile({ typeRef: { name: 'あおしかく', element: 'water', drawnVisual: { primaryColor: 0x0000ff, primaryElement: 'water' } }, name: 'あおしかく' });
check('お絵かき味方も、名前と色で違う動き・演出になる', tupleOf(drawnA) !== tupleOf(drawnB) && drawnA.fxColor !== drawnB.fxColor);
check('カニ衛兵隊長の壱・弐・参は、動きも味付けも互いに違う',
  (() => {
    const guards = ['カニ衛兵隊長・壱', 'カニ衛兵隊長・弐', 'カニ衛兵隊長・参'].map(n => api.getCharacterMotionProfile(enemies.find(e => e.name === n)));
    return new Set(guards.map(p => p.signatureMotion + '/' + p.flavor)).size === 3;
  })());
check('菌王の3形態も互いに違う動きになる',
  (() => {
    const kings = ['ベタベタ菌王', 'ぷくぷく菌王', 'のこりび菌王'].map(n => api.getCharacterMotionProfile(enemies.find(e => e.name === n)));
    return new Set(kings.map(tupleOf)).size === 3;
  })());
// 2026/12/20: 1クリップ素材4体(イカ/ブリトー/まるパン/バーガー)は
// 内蔵クリップだけでは同じに見えるため、外側モーションの振幅を
// キャラごとに違う方向へ固定する。得意な動き・味付けの種類は変えない
// (攻撃の長さ・当たる瞬間は signatureMotion で決まるため不変)。
const oneClipExpected = {
  'ぷかぷかいか': ['spin', 'wave', 1.35, 2, 0.6, 1.3, 1.25],
  'よるのぷかぷかいか': ['spin', 'orbit', 1.3, null, 0.65, 1.3, 1.2],
  'ブリトーファイター': ['slap', 'zigzag', 1.35, 4, 1.45, 1.15, 1.15],
  '炎のブリトーファイター': ['slap', 'corkscrew', 1.3, null, 1.5, 1.2, 1.25],
  'まるパンファイター': ['smash', 'squash', 1.3, 2, 0.75, 1.25, 1.3],
  '目覚めのまるパンファイター': ['smash', 'doubleHop', 1.25, null, 1.1, 1.2, 1.2],
  'バーガーファイター': ['roll', 'doubleHop', 1.55, null, 0.7, 1.2, 1.3],
  '黄金バーガーファイター': ['roll', 'spinTwirl', 1.45, null, 0.85, 1.25, 1.25],
};
const oneClipProfiles = {};
for (const baseName of ['ぷかぷかいか', 'ブリトーファイター', 'まるパンファイター', 'バーガーファイター']) {
  const type = enemies.find(e => e.name === baseName);
  oneClipProfiles[baseName] = api.getCharacterMotionProfile(type);
  oneClipProfiles[type.evolvedName] = api.getCharacterMotionProfile({ typeRef: type, name: type.evolvedName, evolved: true });
}
check('1クリップ素材4体+進化形の振幅がキャラごとの方向に固定されている',
  Object.entries(oneClipExpected).every(([name, [sig, flavor, flavorAmp, flavorFreq, idleSpeed, idleAmp, hitAmp]]) => {
    const p = oneClipProfiles[name];
    return p && p.signatureMotion === sig && p.flavor === flavor && p.flavorAmp === flavorAmp
      && (flavorFreq === null || p.flavorFreq === flavorFreq)
      && p.idleSpeed === idleSpeed && p.idleAmp === idleAmp && p.hitAmp === hitAmp;
  }),
  Object.entries(oneClipProfiles).map(([n, p]) => `${n}:${p.signatureMotion}/${p.flavor} amp=${p.flavorAmp} freq=${p.flavorFreq} idle=${p.idleSpeed}/${p.idleAmp} hit=${p.hitAmp}`).join(' '));
check('1クリップ素材4体の方向が分かれている(イカ・まるパン・バーガーは遅く、ブリトーは速い。バーガーの跳ねが最大)',
  oneClipProfiles['ぷかぷかいか'].idleSpeed < oneClipProfiles['ブリトーファイター'].idleSpeed
  && oneClipProfiles['まるパンファイター'].idleSpeed < oneClipProfiles['ブリトーファイター'].idleSpeed
  && oneClipProfiles['バーガーファイター'].flavorAmp > oneClipProfiles['ぷかぷかいか'].flavorAmp
  && oneClipProfiles['バーガーファイター'].flavorAmp > oneClipProfiles['ブリトーファイター'].flavorAmp
  && oneClipProfiles['バーガーファイター'].flavorAmp > oneClipProfiles['まるパンファイター'].flavorAmp);
check('振幅を上げても接地が崩れない範囲に収まる(イカの漂いの最下点・まるパンの潰れ・バーガーの跳ね)',
  // float 待機: py = 0.16 + sin*0.08*idleAmp の最下点が地面より上
  0.16 - 0.08 * oneClipProfiles['ぷかぷかいか'].idleAmp > 0
  // wave 味付け: flavorFreq 2 なら上下は sin(tπ) で常に上向き(沈まない)
  && oneClipProfiles['ぷかぷかいか'].flavorFreq === 2
  // squash 味付け: 縦の潰れは最大でも 0.70 倍を割らない
  && 1 - 0.22 * oneClipProfiles['まるパンファイター'].flavorAmp >= 0.70
  // doubleHop 味付け: 跳ねは包絡線との積で実効最大 0.24*amp*0.77 ≦ 0.30
  && 0.24 * oneClipProfiles['バーガーファイター'].flavorAmp * 0.77 <= 0.30);
check('mesh から解決しても同じプロファイルになる(戦闘モデルの印付け経由)',
  (() => {
    const mesh = new THREE.Group();
    mesh.userData.motionCharacterName = 'たい焼き忍者';
    const fromMesh = api.characterMotionProfileForMesh(mesh);
    const direct = api.getCharacterMotionProfile(enemies.find(e => e.name === 'たい焼き忍者'));
    return fromMesh === direct && mesh.userData.characterMotionProfile === direct;
  })());

/* ---------------------------------------------------------
   2. 攻撃の味付け・待機・被弾 (updateAttackMotions)
--------------------------------------------------------- */
console.log('\n[updateAttackMotions] キャラごとの味付け・待機・被弾');
const animStart = fxSrc.indexOf('function updateAttackMotions() {');
const animEnd = fxSrc.indexOf('\n}\n', animStart) + 3;
const animSrc = fxSrc.slice(animStart, animEnd);
// loop54戦闘追随: updateAttackMotionsが常駐表示の寄せ residentBlend を使うようになったため一緒に抽出する
const blendStart = fxSrc.indexOf('function residentBlend(');
const blendEnd = fxSrc.indexOf('\n}\n', blendStart) + 3;
const blendSrc = fxSrc.slice(blendStart, blendEnd);
// loop9追随: パーツ開始角・姿勢ブレンドの補助も一緒に抽出する
const poseHelperStart = fxSrc.indexOf('function applyPoseBlendFrom(');
const poseHelperEnd = fxSrc.indexOf('\n}\n', fxSrc.indexOf('function clearCompetingAnimsForDown(')) + 3;
const poseHelperSrc = fxSrc.slice(poseHelperStart, poseHelperEnd);
const clock = { t: 100000 };
const elementFxCalls = [];
const actx = {
  THREE, console, Math, window: { ENEMY_TYPES: enemies }, performance: { now: () => clock.t },
  ELEMENT_EFFECT_COLORS: { fire: 0xff5522, water: 0x3fa8ff, nature: 0x4fae4f, dark: 0x8a3fe0, light: 0xffe066 },
  allyModels: [], enemyBattleModels: [], defeatingModels: [],
  battleNow: () => clock.t,
  battleFxStepSeconds: (prev, now) => (!(prev > 0) || !(now > prev)) ? 1 / 60 : Math.min(0.05, (now - prev) / 1000),
  BOLT_MOTION: { duration: 1700, launch: 0.46, strike: 0.74 },
  getAttackMotionSoundRatio: () => 0.4,
  triggerCameraShake: () => {},
  triggerSettleBounce: () => {},
  spawnElementEffect: (mesh, element, opts) => elementFxCalls.push({ mesh, element, opts }),
  spawnImpactDust: () => {},
  applyVictoryPose: () => {},
  applyBossIdleMotion: () => {},
  BOSS_IDLE_STYLES: {},
  updateCameraShake: () => {},
  battleCameraActionLocked: false,
  SFX: { attack: () => {} },
};
vm.createContext(actx);
vm.runInContext(strip('anim.ts', profileSrc + '\n' + blendSrc + '\n' + poseHelperSrc + '\n' + animSrc) + '\nthis.update = updateAttackMotions;', actx);

function makeAllyMesh(profile) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.2, 0.8), new THREE.MeshBasicMaterial()));
  g.position.set(0, 0, 0.12);
  g.rotation.y = Math.PI;
  g.userData.baseX = 0; g.userData.baseZ = 0.12; g.userData.baseScale = 1; g.userData.baseRotationY = Math.PI;
  g.userData.armL = new THREE.Object3D(); g.userData.armR = new THREE.Object3D();
  g.userData.characterMotionProfile = profile;
  return g;
}
const profA = api.getCharacterMotionProfile(enemies.find(e => e.name === 'たい焼き忍者')); // zigzag
const profB = api.getCharacterMotionProfile(enemies.find(e => e.name === 'いちごスライム')); // squash
const meshA = makeAllyMesh(profA);
const meshB = makeAllyMesh(profB);
actx.allyModels.push(meshA, meshB);
const DUR = 1150;
for (const m of [meshA, meshB]) {
  m.userData.atkAnim = { start: clock.t, duration: DUR, dir: { x: 0, z: -1 }, type: 'normal', baseX: 0, baseZ: 0.12, baseY: 0, meta: { element: 'fire' }, isEnemy: false, characterProfile: m.userData.characterMotionProfile };
}
clock.t += DUR * 0.5;
actx.update();
const poseA = { x: meshA.position.x, y: meshA.position.y, z: meshA.position.z, ry: meshA.rotation.y, rz: meshA.rotation.z, sx: meshA.scale.x, sy: meshA.scale.y };
const poseB = { x: meshB.position.x, y: meshB.position.y, z: meshB.position.z, ry: meshB.rotation.y, rz: meshB.rotation.z, sx: meshB.scale.x, sy: meshB.scale.y };
check('同じ通常攻撃でも、キャラごとに途中の姿勢が違う',
  JSON.stringify(poseA) !== JSON.stringify(poseB), JSON.stringify({ poseA, poseB }));
check('攻撃中の演出は、攻撃したキャラのプロファイルで出る',
  elementFxCalls.length >= 2 && elementFxCalls.every(c => c.opts && c.opts.fxProfile === c.mesh.userData.characterMotionProfile));
clock.t += DUR * 0.5;
actx.update();
check('攻撃が終わると、どちらのキャラも元の位置・大きさ・向きにぴったり戻る',
  [meshA, meshB].every(m => m.position.x === 0 && m.position.y === 0 && m.position.z === 0.12 && m.scale.x === 1 && m.scale.y === 1 && !m.userData.atkAnim));

// 待機: 同じ時刻でも姿勢が違う
clock.t += 1000;
actx.update();
const idleA = [meshA.position.x, meshA.position.y, meshA.rotation.z, meshA.scale.y].join(',');
const idleB = [meshB.position.x, meshB.position.y, meshB.rotation.z, meshB.scale.y].join(',');
check('待機の姿勢がキャラごとに違う', idleA !== idleB, idleA + ' vs ' + idleB);
check('待機中も味方の向き(カメラと反対向き)は保たれる',
  Math.abs(meshA.rotation.y - Math.PI) < 0.85 && Math.abs(meshB.rotation.y - Math.PI) < 0.85);

// 被弾: スタイルの違う2体で途中の反応が違い、向きは攻撃者から離れ、終われば戻る
const hitFnStart = fxSrc.indexOf('function triggerHitReaction');
const hitFnEnd = fxSrc.indexOf('\nfunction triggerDefendMotion', hitFnStart);
const hitFnSrc = fxSrc.slice(hitFnStart, hitFnEnd);
const hitCtx = {
  window: { HAPTICS: { hit: () => {}, bigHit: () => {} }, setCharacterEmotion: () => {} },
  battleNow: () => clock.t,
  triggerHitEmissiveFlash: () => {}, triggerHitStop: () => {}, setBattleSlowMotion: () => {},
  triggerCameraShake: () => {}, triggerBattleFlash: () => {}, spawnImpactDust: () => {},
  SFX: { hitByDamage: () => {} },
  characterMotionProfileForMesh: (m) => m.userData.characterMotionProfile,
  capturePartPoseStart: () => null, // loop9: 被弾パーツ開始角の控え
};
vm.createContext(hitCtx);
vm.runInContext(strip('hit.ts', hitFnSrc) + '\nthis.trigger = triggerHitReaction;', hitCtx);
const attacker = new THREE.Group(); attacker.position.set(0, 0, -2);
clock.t += 5000;
hitCtx.trigger(meshA, { sourceMesh: attacker });
hitCtx.trigger(meshB, { sourceMesh: attacker });
check('被弾の反応の種類がキャラごとに記録される',
  meshA.userData.hitAnim.hitStyle === profA.hitStyle && meshB.userData.hitAnim.hitStyle === profB.hitStyle);
clock.t += 100;
actx.update();
const hitPoseA = [meshA.position.x, meshA.position.y, meshA.position.z, meshA.rotation.y, meshA.rotation.z, meshA.scale.y].join(',');
const hitPoseB = [meshB.position.x, meshB.position.y, meshB.position.z, meshB.rotation.y, meshB.rotation.z, meshB.scale.y].join(',');
check('被弾中の姿勢がキャラごとに違う', hitPoseA !== hitPoseB, hitPoseA + ' vs ' + hitPoseB);
check('被弾は攻撃者から離れる向きへ下がる', meshA.position.z > 0.12 && meshB.position.z > 0.12);
clock.t += 400;
actx.update();
check('被弾が終わると元の位置・向き・大きさに戻る',
  [meshA, meshB].every(m => m.position.x === 0 && m.position.z === 0.12 && m.scale.x === 1 && Math.abs(m.rotation.y - Math.PI) < 1e-9 && !m.userData.hitAnim));

/* ---------------------------------------------------------
   3. 演出の粒 (spawnElementEffect)
--------------------------------------------------------- */
console.log('\n[spawnElementEffect] キャラごとの粒');
const fxHelpers = [
  between('function battleFxStepSeconds', '/* 総攻撃は同じ形の粒子'),
  between('function getElementParticleGeometry', 'function disposeElementParticleGroup'),
  between('function disposeElementParticleGroup', '/** 戦闘途中終了'),
  between('function markBattleTransient', '/** 3D斬撃・打撃アーク軌跡 */'),
  between('function spawnElementEffect', 'function spawnHealEffect'),
].join('\n');
const scene = new THREE.Scene();
const raf = [];
const fctx = {
  THREE, console, Math, window: { battleScene: scene },
  ELEMENT_EFFECT_COLORS: { fire: 0xff5522, water: 0x3fa8ff, nature: 0x4fae4f, dark: 0x8a3fe0, light: 0xffe066 },
  battleNow: () => clock.t,
  SFX: { elementCast: () => {} },
  requestAnimationFrame: (fn) => { raf.push(fn); },
};
vm.createContext(fctx);
vm.runInContext(strip('fx.ts', fxHelpers) + '\nthis.spawn = spawnElementEffect;', fctx);
const target = new THREE.Group(); target.position.set(0, 0, -1);
const profOrbit = profiles.find(p => p.fxPattern === 'orbit');
const profRain = profiles.find(p => p.fxPattern === 'rain');
check('周回(orbit)と雨(rain)の演出を持つキャラがいる(確認が空振りしていない)', !!profOrbit && !!profRain);
const srcOrbit = new THREE.Group(); srcOrbit.userData.characterMotionProfile = profOrbit;
const srcRain = new THREE.Group(); srcRain.userData.characterMotionProfile = profRain;
const particleGroupOf = (before) => scene.children.slice(before).find(c => c.children.length >= 4 && c.children[0].userData && (c.children[0].userData.vel || c.children[0].userData.orbit));
let beforeCount = scene.children.length;
fctx.spawn(target, 'light', { skill: true, sourceMesh: srcOrbit });
const groupOrbit = particleGroupOf(beforeCount);
beforeCount = scene.children.length;
fctx.spawn(target, 'light', { skill: true, sourceMesh: srcRain });
const groupRain = particleGroupOf(beforeCount);
check('粒の数がキャラごとの量の倍率どおりになっている',
  groupOrbit.children.length === Math.max(4, Math.round(18 * profOrbit.fxCountMult))
  && groupRain.children.length === Math.max(4, Math.round(18 * profRain.fxCountMult)),
  `${groupOrbit.children.length} vs ${groupRain.children.length}`);
check('周回のキャラの粒は、中心の周りを回る動きになる', groupOrbit.children.every(p => !!p.userData.orbit));
check('雨のキャラの粒は、上から下向きに落ちる', groupRain.children.every(p => p.userData.vel.y < 0 && p.position.y > 1));
const geoType = (g) => g.children[0].geometry.type;
const colorHex = (g) => g.children[0].material.color.getHex();
check('粒の形か色がキャラごとに違う', geoType(groupOrbit) !== geoType(groupRain) || colorHex(groupOrbit) !== colorHex(groupRain),
  `${geoType(groupOrbit)}/${colorHex(groupOrbit).toString(16)} vs ${geoType(groupRain)}/${colorHex(groupRain).toString(16)}`);
check('演出の色は属性の色そのままではなく、キャラの色が混ざっている',
  colorHex(groupOrbit) !== 0xffe066 || colorHex(groupRain) !== 0xffe066);
// 片付け: 時間を進めると両方消える
clock.t += 1000;
for (let i = 0; i < 4; i++) raf.splice(0).forEach(f => f());
check('演出は時間が経つと片付く(残らない)', scene.children.length === 0, String(scene.children.length));

/* ---------------------------------------------------------
   4. 迫力(溜め→打撃・着弾の輪・ヒットストップ)
--------------------------------------------------------- */
console.log('\n[迫力] 溜め→打撃のメリハリと着弾演出');
// 打撃の瞬間に潰れて伸びるか(通常攻撃 t=0.55 付近)
const meshP = makeAllyMesh(profA);
actx.allyModels.push(meshP);
clock.t += 10000;
meshP.userData.atkAnim = { start: clock.t, duration: DUR, dir: { x: 0, z: -1 }, type: 'normal', baseX: 0, baseZ: 0.12, baseY: 0, meta: { element: null }, isEnemy: false, characterProfile: profA };
clock.t += DUR * 0.40;
actx.update();
const preStrikeScaleY = meshP.scale.y;
clock.t += DUR * 0.15;
actx.update();
check('当たる直前は縮んで溜め、当たる瞬間に潰れて伸びる(メリハリ)',
  meshP.scale.y < preStrikeScaleY && meshP.scale.x > 1, `preY=${preStrikeScaleY} strikeY=${meshP.scale.y} strikeX=${meshP.scale.x}`);
clock.t += DUR * 0.45;
actx.update();
check('打撃の味付けが終わっても元の姿勢に戻る', meshP.scale.x === 1 && meshP.scale.y === 1 && !meshP.userData.atkAnim);
actx.allyModels.pop();

// 着弾の輪と光条
const burstSrc = between('function spawnImpactBurstFX', 'window.spawnImpactBurstFX');
const burstScene = new THREE.Scene();
const burstRaf = [];
const bctx = {
  THREE, console, Math, window: { battleScene: burstScene },
  ELEMENT_EFFECT_COLORS: { fire: 0xff5522, water: 0x3fa8ff, nature: 0x4fae4f, dark: 0x8a3fe0, light: 0xffe066 },
  battleNow: () => clock.t,
  markBattleTransient: (n) => { n.userData = n.userData || {}; n.userData.battleTransient = true; return n; },
  requestAnimationFrame: (fn) => { burstRaf.push(fn); },
};
vm.createContext(bctx);
vm.runInContext(strip('burst.ts', fxHelpers + '\n' + burstSrc) + '\nthis.spawn = spawnImpactBurstFX;', bctx);
const burstTarget = new THREE.Group(); burstTarget.position.set(0, 0, -1);
const burstSource = new THREE.Group(); burstSource.userData.characterMotionProfile = profA;
bctx.spawn(burstTarget, { element: 'fire', sourceMesh: burstSource });
const burstGroup = burstScene.children[0];
check('着弾で輪と光条が出る', !!burstGroup && burstGroup.children.length >= 6, burstGroup ? String(burstGroup.children.length) : 'none');
const ring0 = burstGroup.children[0];
const ringScale0 = ring0.scale.x;
clock.t += 150;
burstRaf.splice(0).forEach(f => f());
check('輪は広がりながら薄くなる', ring0.scale.x > ringScale0 && ring0.material.opacity < 0.9);
clock.t += 400;
for (let i = 0; i < 3; i++) burstRaf.splice(0).forEach(f => f());
check('着弾演出は片付く(残らない)', burstScene.children.length === 0, String(burstScene.children.length));

// ヒットストップの長さ(会心>強い>通常)
const hitStops = [];
const hitCtx2 = {
  window: { HAPTICS: { hit: () => {}, bigHit: () => {} }, setCharacterEmotion: () => {} },
  battleNow: () => clock.t,
  setBattleSlowMotion: () => {},
  triggerHitStop: (ms) => hitStops.push(ms),
  triggerHitEmissiveFlash: () => {}, triggerHitStop2: () => {}, setBattleSlowMotion2: () => {},
  triggerCameraShake: () => {}, triggerBattleFlash: () => {}, spawnImpactDust: () => {},
  spawnImpactBurstFX: () => {},
  SFX: { hitByDamage: () => {} },
  characterMotionProfileForMesh: (m) => m.userData.characterMotionProfile,
  capturePartPoseStart: () => null, // loop9: 被弾パーツ開始角の控え
};
vm.createContext(hitCtx2);
vm.runInContext(strip('hit2.ts', hitFnSrc) + '\nthis.trigger = triggerHitReaction;', hitCtx2);
const hitTarget2 = makeAllyMesh(profB);
hitCtx2.trigger(hitTarget2, { sourceMesh: attacker });
hitCtx2.trigger(hitTarget2, { sourceMesh: attacker, big: true });
hitCtx2.trigger(hitTarget2, { sourceMesh: attacker, weakness: true });
hitCtx2.trigger(hitTarget2, { sourceMesh: attacker, critical: true });
check('ヒットストップは通常55ms・強い90ms・弱点110ms・会心150ms', hitStops.join() === '55,90,110,150', hitStops.join());

// 弱点の区別・げんきブースト・カットイン・粒の上限(配線の確認)
const coopSrc = read('js/battle-coop.ts');
const commandsSrc = read('js/battle-commands.ts');
const sceneSrc = read('js/battle-scene.ts');
const cssSrc = read('css/style.css');
check('通常攻撃は弱点の印を被弾反応とダメージ数字へ渡す',
  commandsSrc.includes("weakness: affinity > 1.0") && commandsSrc.includes("affinity > 1.0 ? 'weak' : ''"));
check('連携攻撃も弱点の印を渡す',
  coopSrc.includes('weakness: plan.affinity > 1.0') && coopSrc.includes("plan.affinity > 1.0 ? 'weak' : ''"));
check('弱点のダメージ数字は大きく橙色で光る(会心優先の上書きもある)',
  cssSrc.includes('.damage-popup.big.weak') && cssSrc.includes('.damage-popup.crit.weak'));
check('げんきブースト発動で味方全員に輪と光が出る',
  coopSrc.includes('comboPlan.atkBuff') && coopSrc.includes('spawnImpactBurstFX') && coopSrc.includes('spawnSupportSkillEffect'));
check('カメラ側の追加はしない(カットインの寄り・黒帯・弱点カメラなし)',
  !sceneSrc.includes('battle-letterbox') && !fxSrc.includes('triggerCameraFovPunch(crit ? 0.7') &&
  !commandsSrc.includes('power: 0.7, dur: 420') && !read('index.html').includes('battle-letterbox'));
check('カットインの顔と技名は行き過ぎてから収まる(表示時間は不変)',
  cssSrc.includes('scale(1.10)') && cssSrc.includes('scale(1.12)') && cssSrc.includes('animation-duration: 2s'));
check('属性演出の粒には上限32個がある(スマホ横持ち対策)',
  fxSrc.includes('Math.min(32, Math.max(4, Math.round(baseCount * fxDensity'));

// スターレイル式の迫力 第1段の残り(黒帯・よろけ・弱点カメラ・撃破スロー)
hitCtx2.trigger(hitTarget2, { sourceMesh: attacker, weakness: true });
check('弱点の被弾はよろけの印を持つ', hitTarget2.userData.hitAnim && hitTarget2.userData.hitAnim.weak === true);
check('弱点では大きくのけぞってふらつく(よろけ)',
  fxSrc.includes('h.weak ? 0.32') && fxSrc.includes('h.weak ? 0.24') && fxSrc.includes('Math.sin(t * Math.PI * 3) * 0.13'));
check('弱点の通常攻撃でもカメラは今の構図のまま',
  !commandsSrc.includes("affinity > 1.0 && typeof window.cineCut === 'function'"));
check('撃破は止まったあと一瞬スローになる',
  fxSrc.includes('setBattleSlowMotionUnlessLonger(0.35, 220)')); // loop8: 長いスローを上書きしない形へ追随
const htmlSrc = read('index.html');
check('黒帯は付けない(カメラは今の構図のまま)',
  !htmlSrc.includes('battle-letterbox') && !cssSrc.includes('#battle-letterbox'));

// ドーナツリングの転がり(ユーザー指摘: めちゃくちゃに見える)
const donutProfile = profiles[2];
check('ドーナツリングは転がって進み、左右の揺れで車輪らしくなる',
  donutProfile.signatureMotion === 'roll' && donutProfile.flavor === 'sideSway' && donutProfile.fxShape === 'torus');
check('転がる・回る本体に回転の味付けを重ねるときは弱める',
  fxSrc.includes("const rotScale = (a.type === 'roll' || a.type === 'spin') ? 0.3 : 1") &&
  fxSrc.includes('env * Math.PI * 0.6 * amp * rotScale'));

// パーツ単位の動き(構え→発動→余韻)
console.log('\n[パーツ] 部品の登録と3拍子の振り');
const partModel = new THREE.Group();
const bodyMesh = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 10), new THREE.MeshBasicMaterial());
bodyMesh.position.set(0, 0.55, 0);
partModel.add(bodyMesh);
const armMesh = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.5, 0.16), new THREE.MeshBasicMaterial());
armMesh.position.set(0.62, 0.55, 0);
partModel.add(armMesh);
const hatMesh = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.35, 10), new THREE.MeshBasicMaterial());
hatMesh.position.set(0, 1.18, 0);
partModel.add(hatMesh);
const eyeMesh = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshBasicMaterial());
eyeMesh.position.set(0.15, 0.78, 0.46);
partModel.add(eyeMesh);
partModel.userData = {};
const parts = api.registerMotionParts(partModel);
const roles = parts.map(p => p.role);
check('横の部品と上の部品がパーツとして登録される', roles.includes('sideR') && roles.includes('top'), roles.join(','));
check('目(顔の飾り)は単独パーツにしない', !parts.some(p => p.node === eyeMesh));
check('帽子(top)より下の目は巻き込まれない', !parts.some(p => p.node.children && p.node.children.includes(eyeMesh)));
check('3拍子: 構えで引き、発動で振り抜き、終わりに戻る',
  api.motionPartSwing(0.2, 0.55) < -0.5 && api.motionPartSwing(0.62, 0.55) > 0.5 && api.motionPartSwing(1, 0.55) === 0 && api.motionPartSwing(0, 0.55) === 0);
const sidePart = parts.find(p => p.role === 'sideR');
const prof = { flavorAmp: 1, spinDir: 1, armStyle: 'both' };
api.applyMotionParts(partModel, 0.62, 0.55, 'normal', prof);
check('発動の瞬間に横のパーツが振れる', Math.abs(sidePart.node.rotation.x - sidePart.baseX) > 0.3, String(sidePart.node.rotation.x));
api.applyMotionParts(partModel, 0.3, 0.55, 'bolt', prof);
check('撃つ技では構えでパーツを前に出す(通常攻撃と違う形)', sidePart.node.rotation.x < sidePart.baseX - 0.4, String(sidePart.node.rotation.x));
api.resetMotionParts(partModel);
check('終わりには元の角度に戻る', sidePart.node.rotation.x === sidePart.baseX && sidePart.node.rotation.z === sidePart.baseZ);
// 2026/12/14 実機指摘: 桜餅は専用ポーズで動かすため汎用パーツ登録をしない
// (顔の飾りが top 部品へ付け替えられて技中に顔が消えるのを防ぐ)
{
  const sakura = new THREE.Group();
  sakura.userData = { isSakuramochi: true };
  check('桜餅は汎用モーションパーツに登録されない', api.registerMotionParts(sakura).length === 0);
}

// 2026/12/13 修正: 頭が高い位置にあるモデル(キーンとひめ型)でも目が頭と一緒に動く
{
  const tall = new THREE.Group();
  const dress = new THREE.Mesh(new THREE.ConeGeometry(0.62, 0.85, 10), new THREE.MeshBasicMaterial());
  dress.position.y = 0.45; tall.add(dress);
  const torsoM = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 10), new THREE.MeshBasicMaterial());
  torsoM.position.y = 1.65; tall.add(torsoM);
  const headM = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), new THREE.MeshBasicMaterial());
  headM.position.y = 2.0; tall.add(headM);
  const eyes = [-0.09, 0.09].map(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), new THREE.MeshBasicMaterial());
    eye.position.set(ex, 2.0, 0.2); tall.add(eye); return eye;
  });
  const gem = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), new THREE.MeshBasicMaterial());
  gem.position.set(0, 1.6, 0.27); tall.add(gem);
  tall.userData = {};
  const tallParts = api.registerMotionParts(tall);
  check('高い頭の目も単独パーツにならない', !tallParts.some(p => eyes.includes(p.node)), tallParts.map(p => p.role).join(','));
  const topPart = tallParts.find(p => p.role === 'top');
  check('高い頭の目は頭のピボットに付く', !!topPart && eyes.every(e => topPart.node.children.includes(e)));
  check('胸の宝石は頭に巻き込まれない', !!topPart && !topPart.node.children.includes(gem));
  // 頭が振れても目と頭の相対位置が保たれる
  const relBefore = eyes.map(e => { const v = new THREE.Vector3(); e.getWorldPosition(v); const h = new THREE.Vector3(); headM.getWorldPosition(h); return v.sub(h).length(); });
  api.applyMotionParts(tall, 0.62, 0.55, 'normal', prof);
  tall.updateMatrixWorld(true);
  const relAfter = eyes.map(e => { const v = new THREE.Vector3(); e.getWorldPosition(v); const h = new THREE.Vector3(); headM.getWorldPosition(h); return v.sub(h).length(); });
  check('攻撃中も目と頭の距離が変わらない(ずれない)',
    relBefore.every((d, i) => Math.abs(d - relAfter[i]) < 0.001), relBefore.join(',') + ' -> ' + relAfter.join(','));
  api.resetMotionParts(tall);
}

// 2026/12/10 試作(sharp): 溜め・加速・伸び・余韻の強化と、拍の区切り不変
console.log('\n[試作] sharp代表キャラ');
const sharpNames = ['まぐろ一太刀', '本まぐろ一太刀', 'ココナッツ大将軍', '大将軍ココナッツ', '期限切れ缶づめ兵', '毒きのこ', 'おにぎりロード', '黄金おにぎりロード'];
for (const n of sharpNames) {
  check(`sharp代表: ${n} は swingSharp`, api.getCharacterMotionProfile(n).swingSharp === true);
}
check('sharp代表以外は従来どおり(いちごスライム)', api.getCharacterMotionProfile('いちごスライム').swingSharp === false);
check('期限切れ缶づめ兵は槍の突き(thrust)', api.getCharacterMotionProfile('期限切れ缶づめ兵').signatureMotion === 'thrust');
{
  // 構え: sharp は途中で -1 を行き過ぎ、構え終わりでは -1 に収まる
  let minSharp = 0;
  for (let t = 0.01; t < 0.39; t += 0.01) minSharp = Math.min(minSharp, api.motionPartSwing(t, 0.55, true));
  check('sharp構え: 途中で少し行き過ぎる(溜めの張り)', minSharp < -1.02, String(minSharp));
  check('sharp構え: 構え終わりは -1', Math.abs(api.motionPartSwing(0.39, 0.55, true) + 1) < 0.02, String(api.motionPartSwing(0.39, 0.55, true)));
  // 発動: sharp は中盤で遅く、振り抜き直前で追いつく(加速)
  const midT = 0.39 + 0.13; // 発動区間の中点
  check('sharp発動: 中盤は通常より遅れている(加速の溜め)', api.motionPartSwing(midT, 0.55, true) < api.motionPartSwing(midT, 0.55, false),
    `${api.motionPartSwing(midT, 0.55, true)} vs ${api.motionPartSwing(midT, 0.55, false)}`);
  check('sharp発動: 振り抜きは +1(当たる瞬間は不変)', Math.abs(api.motionPartSwing(0.65, 0.55, true) - 1) < 0.02, String(api.motionPartSwing(0.65, 0.55, true)));
  // 余韻: sharp は戻り中盤でも振れが残る
  check('sharp余韻: 戻りの中盤で振れが長く残る', Math.abs(api.motionPartSwing(0.8, 0.55, true)) > Math.abs(api.motionPartSwing(0.8, 0.55, false)),
    `${api.motionPartSwing(0.8, 0.55, true)} vs ${api.motionPartSwing(0.8, 0.55, false)}`);
  check('sharp: t=0とt=1で0', api.motionPartSwing(0, 0.55, true) === 0 && api.motionPartSwing(1, 0.55, true) === 0);
}
{
  // 体の伸び縮み: 構え終わりで沈み、命中直後で伸び、終わりに等倍へ戻る(連続)
  const w = api.sharpBodyPulse(0.39, 0.55);
  const s = api.sharpBodyPulse(0.61, 0.55);
  const e = api.sharpBodyPulse(1, 0.55);
  check('sharp体: 構え終わりで沈む(sy<1)', Math.abs(w.sy - 0.93) < 0.02 && w.sxz > 1, JSON.stringify(w));
  check('sharp体: 命中直後で伸びる(sy>1.1)', Math.abs(s.sy - 1.13) < 0.02 && s.sxz < 1, JSON.stringify(s));
  check('sharp体: 終わりは等倍', e.sy === 1 && e.sxz === 1, JSON.stringify(e));
  // 区切りの前後で跳ばない
  const before = api.sharpBodyPulse(0.609, 0.55).sy;
  const after = api.sharpBodyPulse(0.611, 0.55).sy;
  check('sharp体: 命中区切りで跳ばない', Math.abs(before - after) < 0.02, `${before} -> ${after}`);
}
check('sharp: 武器本体の踏み込みは加速する', fxSrc.includes('Math.pow(tp, 2.2)'));
check('sharp: 斬撃の弧は振り抜き後も長く残る', fxSrc.includes('arcSharp'));
check('必殺の刃: 斬撃の弧は太く広い', fxSrc.includes('RingGeometry(0.46, 0.9'));
check('必殺の刃: 弧の濃さと残像がある', fxSrc.includes('0.72 * arcFade') && fxSrc.includes('slashArcTrail'));
check('必殺の刃: 斬撃武器は大きく表示される', fxSrc.includes('Math.max(1.28, Math.min(1.85'));
check('必殺の刃: 腕の振り下ろしに加速がある', fxSrc.includes('releaseEased = Math.pow(release, 1.8)'));
check('槌: 叩きつけの軌跡と残像がある', fxSrc.includes('smashArc') && fxSrc.includes('smashArcTrail') && fxSrc.includes('0.7 * arcFade'));
check('槌: 振りかぶりが大きく、振り下ろしで加速する', fxSrc.includes('-tp * 1.15') && fxSrc.includes('-1.15 + drop * 1.5'));
check('槌: 武器は体に埋もれない大きさ', fxSrc.includes('Math.max(1.28, Math.min(1.95'));
check('槌: 金格子の大きな槌メッシュ', fxSrc.includes("weaponKey === 'paddle'") && fxSrc.includes('BoxGeometry(0.8, 0.8, 0.42)'));
{
  // 爆発系の技: 溜めで膨らみ、爆発直後に大きく膨らんで反動で押され、終わりに戻る
  const sr = 0.6;
  // loop50追随: 震えのchargeは着弾で跳ばないよう着弾へ向けて消えるため、
  // 溜めの膨らみは着弾少し前(sr-0.12)で測る(膨らみ自体は従来どおり)。
  const charge = api.explosionBodyPulse(sr - 0.12, sr);
  const burst = api.explosionBodyPulse(sr + 0.03, sr);
  const recoil = api.explosionBodyPulse(sr + 0.08, sr);
  const end = api.explosionBodyPulse(1, sr);
  check('爆発: 溜めで横へ膨らむ', charge.sxz > 1.1 && charge.charge > 0.7 && charge.recoil === 0, JSON.stringify(charge));
  check('爆発: 爆発直後に大きく膨らむ', burst.sxz > 1.25 && burst.sy > 1.05, JSON.stringify(burst));
  check('爆発: 爆発後に反動で押される', recoil.recoil > 0.5, JSON.stringify(recoil));
  check('爆発: 終わりは等倍・反動なし', end.sy === 1 && end.sxz === 1 && end.recoil === 0, JSON.stringify(end));
  // 区切りの前後で跳ばない(爆発の膨らみは連続に立ち上がる)
  const b0 = api.explosionBodyPulse(sr - 0.001, sr).sxz;
  const b1 = api.explosionBodyPulse(sr + 0.001, sr).sxz;
  check('爆発: 当たる瞬間に跳ばない', Math.abs(b0 - b1) < 0.05, `${b0} -> ${b1}`);
  // 反動は後半で消える
  const late = api.explosionBodyPulse(0.97, sr);
  check('爆発: 反動は後半で消える', late.recoil < 0.05, JSON.stringify(late));
}
check('爆発: 演出は当たる瞬間に1回だけ出る', fxSrc.includes('a.explosionFired = true') && fxSrc.includes('spawnExplosionBurstFX(mesh)'));
check('爆発: 衝撃波と煙の演出がある', fxSrc.includes('衝撃波') && fxSrc.includes('煙'));

// 全キャラ点検: 本体と味付けの重なり対策
console.log('\n[点検] 組み合わせの重なり対策');
check('撃つ技の溜め中は位置の味付けを弱める(発射で跳ばないよう、なだらかに戻す)', fxSrc.includes("t < 0.40 ? 0.3 : t < 0.52 ? 0.3 + 0.7 * ((t - 0.40) / 0.12) : 1"));
check('跳ぶ・体当たりの最中は上下の味付けを弱める', fxSrc.includes("const yScale = (a.type === 'jump' || a.type === 'bodyslam') ? 0.4 : 1"));
check('ゆれる本体では伸縮の味付けを弱める', fxSrc.includes("const sqScale = a.type === 'wobble' ? 0.5 : 1"));
check('転がる本体では円を描く味付けの移動も弱める', fxSrc.includes('0.22 * amp * rotScale * moveScale'));
check('被弾の跳ねは後ろへ跳ねる弧(まっすぐ上へ飛ばない)',
  fxSrc.includes('mesh.position.y += hitEnv * 0.12 * hitAmp') && fxSrc.includes('mesh.position.z += hitEnv * 0.24 * hitAmp * dirZ'));
check('被弾の回転はよろけの回転+傾き+後ろへのずれ', fxSrc.includes('hitEnv * 0.45 * hitAmp'));
check('被弾の押し出しは少し浮く弧になる', fxSrc.includes('knockEased * (1 - knockEased) * 4 * 0.05'));
check('ぼうぎょの回転は背を向けない程度', fxSrc.includes('defendEnv * Math.PI * 0.35'));

// 自然な動き: パーツの遅れと被弾・ぼうぎょの連動
console.log('\n[自然さ] パーツの追随と連動');
const topPart = parts.find(p => p.role === 'top');
api.applyMotionParts(partModel, 0.62, 0.55, 'normal', prof);
const sideAtStrike = sidePart.node.rotation.x;
api.applyMotionParts(partModel, 0.57, 0.55, 'normal', prof);
check('上のパーツは腕より少し遅れて動く', Math.abs(topPart.node.rotation.z - topPart.baseZ) < Math.abs(sideAtStrike - sidePart.baseX));
check('被弾でパーツものけぞる配線がある', fxSrc.includes('hitParts') && fxSrc.includes('hitEnv * 0.45 * hitAmp'));
check('ぼうぎょでパーツも構える配線がある', fxSrc.includes('defendParts') && fxSrc.includes('defendEnv * 0.5'));
check('ボスのパーツも待機で揺れ、溜めで構える配線がある', fxSrc.includes('bossParts') && fxSrc.includes('- 0.55 * chargeBlend'));
// 積み上がり防止(全キャラ数値点検で発見): 毎フレーム足す形に戻っていないこと
check('攻撃中は大きさ・高さ・傾きを毎フレーム基準へ戻す', fxSrc.includes('mesh.scale.set(baseScale, baseScale, baseScale);\n      mesh.position.y = 0;\n      mesh.rotation.x = 0;\n      mesh.rotation.z = 0;'));
check('被弾の高さは基準から決める(足さない)', fxSrc.includes('mesh.position.y = knockEased * (1 - knockEased) * 4 * 0.05 * flinch;') && !fxSrc.includes('mesh.position.y += knockEased'));
check('味付けのひねりは基準+ひねりで決める(足さない)', fxSrc.includes('flavorTwist') && !fxSrc.includes('mesh.rotation.y += spinDir * env'));
check('回転攻撃は2回転して元の向きに戻る', fxSrc.includes('tp * (Math.PI * 4 + 0.5)'));
check('平手打ち系は打撃の位置から戻る', fxSrc.includes('reachBack * (1 - easedBack)'));
check('撃破の回転は時間で決める', fxSrc.includes('t * Math.PI * 3 * defeatSpin'));
// 採点指摘(2026/12/09): 協力戦闘の被弾方向と弱点時のカメラ揺れ
const coopSrc2 = read('js/battle-coop.ts');
check('協力の連携攻撃の被弾は攻撃者基準の方向になる', coopSrc2.includes('weakness: plan.affinity > 1.0, sourceMesh: meshes[i] || null'));
check('協力のフィニッシュの被弾も攻撃者基準の方向になる', coopSrc2.includes('{ big: true, sourceMesh: meshes[0] || null }'));
check('弱点でもカメラの揺れは強めない(ヒットストップは残る)', fxSrc.includes('crit ? 0.36 : big ? 0.28 : 0.16') && !fxSrc.includes('weak ? 0.30') && fxSrc.includes('weak ? 110'));
// 武器を持つキャラは通常攻撃で武器を振る(2026/12/09 実機指摘)
const weaponSigs = {
  '羊羹将軍': 'slash', '溶岩ステーキ王': 'slash', 'プレッツェルの騎士': 'slash',
  '高野豆腐将軍': 'slash', 'カビパン海賊': 'slash', 'まぐろ一太刀': 'slash',
  'カニ衛兵隊長・弐': 'thrust', 'カニ衛兵隊長・参': 'slash',
  '大あくびフランスパン将軍': 'smash', 'おにぎりロード': 'smash', 'ムキムキマン': 'smash', 'キーンとひめ': 'smash',
  'ケガ二マン': 'clamp', 'カニロード': 'clamp',
};
check('武器を持つキャラの通常攻撃が武器の動きになっている',
  Object.entries(weaponSigs).every(([n, sig]) => {
    const e = enemies.find(x => x.name === n);
    return e && api.getCharacterMotionProfile(e).signatureMotion === sig;
  }),
  Object.entries(weaponSigs).map(([n, sig]) => n + '=' + (api.getCharacterMotionProfile(enemies.find(x => x.name === n) || {}).signatureMotion || '?')).join(','));
check('武器を持たないキャラの動きは変わっていない(代表確認)',
  api.getCharacterMotionProfile(enemies.find(x => x.name === 'いちごスライム')).signatureMotion === 'wobble'
  && api.getCharacterMotionProfile(enemies.find(x => x.name === 'ドーナツリング')).signatureMotion === 'roll'
  && api.getCharacterMotionProfile(enemies.find(x => x.name === 'バースデーケーキ王')).signatureMotion === 'bodyslam');
// 武器パーツが3拍子で振れる(腕と武器が登録のあとに付く場合も拾う)
const wpnModel = new THREE.Group();
const wpnBody = new THREE.Mesh(new THREE.SphereGeometry(0.6, 12, 10), new THREE.MeshBasicMaterial());
wpnBody.position.y = 0.8; wpnModel.add(wpnBody);
wpnModel.userData = {};
api.registerMotionParts(wpnModel);
const wpnArm = new THREE.Group(); wpnArm.name = 'armR'; wpnArm.position.set(0.6, 0.8, 0);
const wpnSword = new THREE.Group();
const wpnBlade = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.4, 0.02), new THREE.MeshBasicMaterial());
wpnBlade.position.y = 0.25; wpnSword.add(wpnBlade);
wpnSword.position.set(0.1, -0.15, 0.1);
wpnArm.add(wpnSword); wpnModel.add(wpnArm);
wpnModel.userData.armR = wpnArm;
wpnModel.userData.weaponMesh = wpnSword;
wpnModel.userData.weaponKind = 'sword';
const melonProfile = api.getCharacterMotionProfile(enemies.find(x => x.name === 'ココナッツ大将軍'));
api.applyMotionParts(wpnModel, 0.34, 0.5, 'slash', melonProfile);
const wpnWindup = wpnSword.rotation.x;
api.applyMotionParts(wpnModel, 0.6, 0.5, 'slash', melonProfile);
const wpnStrike = wpnSword.rotation.x;
const wpnStrikeZ = wpnSword.rotation.z;
api.applyMotionParts(wpnModel, 1, 0.5, 'slash', melonProfile);
check('武器が構えで後ろへ引いて発動で振り抜ける', wpnWindup < -0.5 && wpnStrike > 0.5 && Math.abs(wpnStrikeZ) > 0.5, 'windup=' + wpnWindup.toFixed(2) + ' strike=' + wpnStrike.toFixed(2) + ' z=' + wpnStrikeZ.toFixed(2));
check('武器の振りは終わりに元の向きへ戻る', Math.abs(wpnSword.rotation.x) < 1e-9 && Math.abs(wpnSword.rotation.y) < 1e-9 && Math.abs(wpnSword.rotation.z) < 1e-9);
api.resetMotionParts(wpnModel);
check('武器の振り幅が腕より大きい(剣が主役になる)', fxSrc.includes("swing * 1.25 * amp") && fxSrc.includes("hasWeapon && p.role === 'armR' ? 1.05"));
api.resetMotionParts(partModel);

// 内蔵武器(刀・葉の剣・槍)が武器パーツとして登録され振れる(2026/12/09 夜間監査)
const builtinModel = new THREE.Group();
const builtinBody = new THREE.Mesh(new THREE.SphereGeometry(0.6, 12, 10), new THREE.MeshBasicMaterial());
builtinBody.position.y = 0.8; builtinModel.add(builtinBody);
for (let i = 0; i < 10; i++) {
  const deco = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), new THREE.MeshBasicMaterial());
  deco.position.set(0.5, 1.4, 0); builtinModel.add(deco);
}
const builtinSword = new THREE.Group();
builtinSword.position.set(0.4, 0.4, 0.1); builtinSword.rotation.z = -0.8;
const builtinBlade = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.6, 4), new THREE.MeshBasicMaterial());
builtinBlade.position.y = 0.3; builtinSword.add(builtinBlade);
builtinModel.add(builtinSword);
builtinModel.userData = { weaponMesh: builtinSword, weaponKind: 'sword' };
const builtinParts = api.registerMotionParts(builtinModel);
check('内蔵武器が登録上限に押し出されず武器パーツになる', builtinParts.some(p => p.role === 'weapon' && p.node === builtinSword));
const builtinBaseZ = builtinSword.rotation.z;
api.applyMotionParts(builtinModel, 0.6, 0.5, 'slash', melonProfile);
check('内蔵武器が発動で振れる', Math.abs(builtinSword.rotation.z - builtinBaseZ) > 0.5, 'z=' + builtinSword.rotation.z.toFixed(2));
api.resetMotionParts(builtinModel);
check('内蔵武器の振りは終わりに元の向きへ戻る', Math.abs(builtinSword.rotation.z - builtinBaseZ) < 1e-9);
const stage6Src = read('js/models-stage6.ts');
const stage23Src = read('js/models-stage2-3.ts');
const wreckSrc = read('js/models-event-wreck.ts');
check('まぐろ一太刀の刀が武器として明示登録される', stage6Src.includes("g.userData.weaponMesh = katana") && stage6Src.includes("g.userData.weaponKind = 'sword'"));
check('パイナップル鎧武者の葉の剣が武器として明示登録される', stage23Src.includes("g.userData.weaponMesh = leafSword"));
check('期限切れ缶づめ兵の槍が柄と穂先一体で武器登録される', wreckSrc.includes("g.userData.weaponMesh = spear") && wreckSrc.includes("g.userData.weaponKind = 'spear'"));
const battleSceneSrc = read('js/battle-scene.ts');
check('常時武器の名前判定が敵と味方で統一される', (battleSceneSrc.match(/weaponKindForName\(String\(/g) || []).length >= 2 && battleSceneSrc.includes('太刀|鎧武者|武者'));
check('内蔵武器がある場合は後付け武器を重ねない', battleSceneSrc.includes('m.userData.weaponMesh ? null'));
const roomSrc = read('js/online-room.ts');
check('対戦の攻撃とくぎが一律 bolt にならない', !roomSrc.includes("event.actionType === 'skill' ? 'bolt'") && roomSrc.includes('pvpSkillMotion'));
check('対戦の必殺技で武器FXが出る', roomSrc.includes('spawnUltimateWeaponFX(attackerModel, pvpUltimateMotion'));
check('対戦の技モーションが相手側へも伝わる', roomSrc.includes("motion: typeof candidate.motion === 'string'") && roomSrc.includes("'spin', 'heal', 'buff', 'jump', 'slash'"));

// ため攻撃・反撃の演出 (2026/12/11)
{
  const sr = 0.56;
  const start = api.chargeReleasePulse(0, sr);
  // loop50追随: 解放の山が着弾前から立ち上がり膨らみ/震えが着弾で
  // 跳ばない形になったため、溜めの膨らみは着弾少し前(sr-0.12)で測る。
  const swell = api.chargeReleasePulse(sr - 0.12, sr);
  const burst = api.chargeReleasePulse(sr + 0.01, sr);
  const end = api.chargeReleasePulse(1, sr);
  check('ため解放: 開始は等倍', Math.abs(start.sy - 1) < 1e-9 && Math.abs(start.sxz - 1) < 1e-9);
  check('ため解放: 当たる直前に膨らむ', swell.sxz > 1.03 && swell.swell > 0.7);
  check('ため解放: 当たる瞬間に伸びる', burst.sy > 1.1);
  check('ため解放: 終わりは等倍に戻る', Math.abs(end.sy - 1) < 0.02 && Math.abs(end.sxz - 1) < 0.02);
  const fxSrc2 = read('js/battle-effects.ts');
  check('ため解放: 演出は当たる瞬間に1回だけ出る', fxSrc2.includes('a.chargeReleaseFired = true') && fxSrc2.includes('spawnChargeReleaseFX(mesh'));
  check('ため中: 持続表示のフックがある', fxSrc2.includes('window.setChargeGlow = setChargeGlow') && fxSrc2.includes('updateChargeGlowForMesh(mesh)'));
  check('ため中: ためが解けたら表示も消える(中断は220msフェード)', fxSrc2.includes('const chargingNow = !!(g.entity && (g.entity.chargingSkill || g.entity.chargingSkillId));') && fxSrc2.includes('(now - g.fadeOutStart) / 220'));
  check('ため開始: 構えのモーションと音がある', fxSrc2.includes('window.playChargeStartMotion = playChargeStartMotion') && fxSrc2.includes('SFX.chargeGather'));
  check('反撃: 受け止めて返す動きがある', fxSrc2.includes('window.playCounterMotion = playCounterMotion') && fxSrc2.includes('spawnCounterSlashFX'));
  // かばう反撃の見せ場: 専用時間1250ms、5拍の姿勢、かばう中は重い受け止め
  const counterSrc = fxSrc2.slice(fxSrc2.indexOf('const COVER_COUNTER_MOTION = {'), fxSrc2.indexOf('window.coverCounterPose = coverCounterPose;'));
  const cctx = { window: {}, Math, console };
  vm.createContext(cctx);
  vm.runInContext(strip('counter.ts', counterSrc) + '\nthis.api = { COVER_COUNTER_MOTION, coverCounterPose };', cctx);
  const cm = cctx.api.COVER_COUNTER_MOTION;
  const pose = cctx.api.coverCounterPose;
  check('反撃: 専用演出時間が1250msに延びている(旧460ms)', cm.durationMs === 1250 && cm.strikeT === 0.62);
  const p0 = pose(0, true), pBrace = pose(cm.braceEndT, true), pCharge = pose(cm.chargeEndT, true);
  const pStrike = pose(cm.strikeT, true), pFollow = pose(cm.followEndT, true), pEnd = pose(1, true);
  check('反撃: 開始と終了は基準姿勢に戻る',
    Math.abs(p0.offset) < 1e-9 && Math.abs(p0.sy - 1) < 1e-9 && Math.abs(p0.swing) < 1e-9
    && Math.abs(pEnd.offset) < 1e-9 && Math.abs(pEnd.sy - 1) < 1e-9 && Math.abs(pEnd.swing) < 1e-9);
  check('反撃: 受け止めで後ろへ下がって潰れる', pBrace.phase === 'charge' && pBrace.offset < -0.2 && pBrace.sy < 0.85 && pBrace.lean < 0);
  check('反撃: ためで武器をいっぱいに引いて震える', pCharge.swing <= -1.0 && pCharge.tremble === 1 && pCharge.offset < 0);
  check('反撃: 当たる瞬間に踏み込んで伸び、振り抜く', pStrike.offset > 0.6 && pStrike.sy > 1.05 && pStrike.swing > 0.8 && pStrike.lean > 0);
  check('反撃: 余韻で振り抜きを保持してから戻る', pFollow.swing > 0.4 && pFollow.offset > 0.4 && Math.abs(pEnd.swing) < 1e-9);
  const pBraceLight = pose(cm.braceEndT, false), pStrikeLight = pose(cm.strikeT, false);
  check('反撃: かばう中(heavy)は受け止めも踏み込みも大きい',
    Math.abs(pBrace.offset) > Math.abs(pBraceLight.offset) && pStrike.offset > pStrikeLight.offset && pBrace.sy < pBraceLight.sy);
  check('反撃: かばう中を自動で重い受け止めとして判定する',
    fxSrc2.includes('(entity.coverTurns || 0) > 0') && fxSrc2.includes('spawnCounterBraceFX(mesh, heavy)'));
  // 2026/12/16 追随: かばう反撃は通常攻撃モーション(atkAnim)になったため、
  // 飛び出しの構えは counterAnim と atkAnim のどちらでも上書きしない。
  check('反撃: かばう飛び出しが反撃の腕を上書きしない',
    fxSrc2.includes('if (mesh.userData.counterAnim || mesh.userData.atkAnim) return;'));
  const uiSrc2 = read('js/battle-ui.ts');
  check('反撃: 行動の区切りで反撃の残り時間まで待つ(次の行動に潰されない)',
    uiSrc2.includes('counterMotionRemainingMs') && fxSrc2.includes('window.counterMotionRemainingMs = counterMotionRemainingMs'));
  check('反撃: 数字は当たる瞬間に出し、とどめは即時表示',
    fxSrc2.includes('window.showCounterDamagePopup = showCounterDamagePopup') && fxSrc2.includes('if (killing ||'));
  const coopSrc2 = read('js/coop-battle.ts');
  const roomSrc2 = read('js/online-room.ts');
  // 2026/12/16 追随: かばう反撃は通常攻撃モーションの着弾、それ以外は
  // 専用モーションの62%。どちらも getCounterStrikeDelayMs で合わせる。
  check('反撃: 協力・対戦の再生も当たる瞬間と余韻まで待つ',
    coopSrc2.includes('getCounterStrikeDelayMs') && roomSrc2.includes('getCounterStrikeDelayMs'));
  // 味方の歩行と追従配置: 大きさで間隔が変わり、手足なしでも弾んで歩く
  const partySrc2 = read('js/party.ts');
  const followSrc = partySrc2.slice(partySrc2.indexOf('const FIELD_FOLLOW_MOTION = {'),
    partySrc2.indexOf('(window as any).updateFollowerWalkMotion = updateFollowerWalkMotion;'));
  const fctx = { window: {}, Math, console, PLAYER_SPEED: 4.8, performance: { now: () => 0 } };
  vm.createContext(fctx);
  vm.runInContext(strip('follow.ts', followSrc)
    + '\nthis.api = { FIELD_FOLLOW_MOTION, followerGapFor, updateFollowerWalkMotion };', fctx);
  const gapSmall = fctx.api.followerGapFor(null, { userData: { followRadius: 0.32 } });
  const gapGolem = fctx.api.followerGapFor(null, { userData: { followRadius: 0.75 } });
  const gapDragon = fctx.api.followerGapFor({ userData: { followRadius: 0.75 } }, { userData: { followRadius: 1.15 } });
  check('追従: 小さいキャラは近く、大きいキャラは離れて並ぶ',
    gapSmall >= 1.05 && gapGolem > gapSmall && gapDragon > gapGolem,
    `small=${gapSmall} golem=${gapGolem} dragon=${gapDragon}`);
  const fakeModel = () => ({
    position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1, set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
    userData: { baseScale: 1, walkPhase: 0 },
  });
  const walker = fakeModel();
  let maxBob = 0, maxSway = 0;
  for (let i = 0; i < 60; i++) {
    fctx.api.updateFollowerWalkMotion(walker, 1 / 60, 4.8 / 60);
    maxBob = Math.max(maxBob, walker.userData._followWalkBob || 0);
    maxSway = Math.max(maxSway, Math.abs(walker.rotation.z));
  }
  check('歩行: 手足のないキャラも上下に弾んで傾く', maxBob > 0.03 && maxSway > 0.03,
    `bob=${maxBob} sway=${maxSway}`);
  for (let i = 0; i < 120; i++) fctx.api.updateFollowerWalkMotion(walker, 1 / 60, 0);
  check('歩行: 止まると弾みと傾きが収まる',
    (walker.userData._followWalkBob || 0) < 0.005 && Math.abs(walker.rotation.z) < 0.01
    && Math.abs(walker.scale.y - 1) < 0.01);
  const legged = fakeModel();
  legged.userData.legL = { rotation: { x: 0 } };
  legged.userData.legR = { rotation: { x: 0 } };
  legged.userData.armL = { rotation: { x: 0.2 } };
  legged.userData.armR = { rotation: { x: 0.2 } };
  let legSwing = 0;
  for (let i = 0; i < 60; i++) {
    fctx.api.updateFollowerWalkMotion(legged, 1 / 60, 4.8 / 60);
    legSwing = Math.max(legSwing, Math.abs(legged.userData.legL.rotation.x - legged.userData.legR.rotation.x));
  }
  check('歩行: 手足があるキャラは腕・脚を交互に振る', legSwing > 0.5, `swing=${legSwing}`);
  check('追従: 大きく離れたらリーダーの後ろへ置き、重ねない',
    partySrc2.includes('placeFollowerBehindLeader(model, leaderPos, leaderAngle, gap)'));
  check('追従: 止まっているときはリーダーの向きへ寄せる(横向きで止まらない)',
    partySrc2.includes(': leaderAngle;'));
  check('追従: 壁に沿って滑れるよう軸ごとに試す',
    partySrc2.includes('moveFollowerToward') && partySrc2.includes('followerPositionFree'));
  const trainerSrc2 = read('js/models-trainer.ts');
  check('歩行: 桜餅の葉スカート・巾着・塩漬けの花が遅れて揺れる部品に登録される',
    trainerSrc2.includes('followLagParts = [sakuraLeafMesh, sakuraLeafOutline, leafVeinGroup, pochette, flowerGroup]'));
  check('歩行: タケオの釣り竿が遅れて揺れる部品に入る',
    partySrc2.includes('add(model.userData.fishingRod)'));
  // 実機指摘「桜餅が動くと目が体の中に食い込む」:
  // 顔だけのグループを直接回すと後ろ傾けで目が沈むため、
  // 戦闘・必殺バフ・店のすべての首傾けが奥行き補正つき入口を通る
  const shopSrc2 = read('js/island-shop.ts');
  check('桜餅: 顔の傾けは奥行き補正つき入口を通る(目が体へ食い込まない)',
    trainerSrc2.includes('setSakuramochiHeadTilt')
    && trainerSrc2.includes('headGroup.position.z = eyeZ - (eyeY * Math.sin(rotationX) + eyeZ * Math.cos(rotationX))')
    && fxSrc2.includes('mesh.userData.setSakuramochiHeadTilt(rx, rz)')
    && fxSrc2.includes('ud.setSakuramochiHeadTilt(headRx, headRz)')
    && shopSrc2.includes('ud.setSakuramochiHeadTilt(rx, rz)')
    && !/headGroup\.rotation\.[xz] =/.test(shopSrc2.replace('else { headGroup.rotation.x = rx; headGroup.rotation.z = rz; }', '')));
  check('桜餅: 店のリアクションは前の首傾きと巾着の揺れを持ち越さない',
    shopSrc2.includes('setHeadTilt(0, 0);')
    && shopSrc2.includes('pouchResetBase'));
  const foodSrc2 = read('js/models-food-monsters.ts');
  check('歩行: 素材モデルは歩行クリップがあれば使う',
    foodSrc2.includes('/walk|run/i') && partySrc2.includes("playStoneGolemClip(model, clipState)")
    && partySrc2.includes("'Walk_menacing_loop'"));
  const audioSrc = read('js/audio.ts');
  check('ため・反撃の音がある', audioSrc.includes('chargeGather()') && audioSrc.includes('chargePulse(') && audioSrc.includes('chargeRelease()') && audioSrc.includes('counterSlash()'));
  const cmdSrc = read('js/battle-commands.ts');
  check('味方のため開始と解放が配線される', cmdSrc.includes('playChargeStartMotion(chargeModel, skillElement)') && cmdSrc.includes('chargeRelease: chargeFireMult > 0'));
  const uiSrc = read('js/battle-ui.ts');
  check('アリーナ敵のため開始と解放が配線される', uiSrc.includes('playChargeStartMotion(mesh, skillElement)') && uiSrc.includes('arenaChargeFire,'));
  const partySrc = read('js/party.ts');
  check('反撃の構えと装備反撃で反撃モーションが出る', (partySrc.match(/playCounterMotion\(/g) || []).length >= 3);
  const coopSrc = read('js/coop-battle.ts');
  check('協力のため・反撃が再生側へ伝わる', coopSrc.includes('fighterChargeStart: true') && coopSrc.includes('ev.chargeRelease = true') && coopSrc.includes('counter: true') && coopSrc.includes('playCounterMotion(model, targetMesh, { coverCounter:'));
  check('対戦のため・反撃が再生側へ伝わる', roomSrc.includes("event.stat === 'charge'") && roomSrc.includes('pvpChargeRelease') && roomSrc.includes("event.moveName === '反撃'"));
  check('構え中: 盾の持続表示のフックがある', fxSrc2.includes('window.setStanceGlow = setStanceGlow') && fxSrc2.includes('updateStanceGlowForMesh(mesh)') && fxSrc2.includes('window.flashStanceShield = flashStanceShield'));
  check('構え中: かばうと反撃の構えで盾が出る', fxSrc2.includes("stanceGlowDesiredKind") && fxSrc2.includes("(entity.coverTurns || 0) > 0") && fxSrc2.includes("(entity.counterStanceTurns || 0) > 0"));
  check('かばう: 受け止めた瞬間に盾が閃光する', uiSrc.includes('flashStanceShield(targetModel)') && partySrc.includes('flashStanceShield(coverMesh)'));
  check('協力・対戦の構え表示が再生側へ伝わる', coopSrc.includes('setStanceGlow(model, stanceKind, fighter, -1)') && coopSrc.includes('ev.covered') && roomSrc.includes('pvpRefreshStanceGlows()') && roomSrc.includes("event.moveName === 'かばう'"));
  check('まねる: 合図の構えと音がある', fxSrc2.includes('window.playMimicPose = playMimicPose') && fxSrc2.includes('updateMimicPoseForMesh(mesh)') && audioSrc.includes('mimicCopy()'));
  check('まねる: 4経路で合図が出る', cmdSrc.includes('playMimicPose(mimicModel)') && uiSrc.includes('playMimicPose(mesh)') && coopSrc.includes('ev.mimic') && roomSrc.includes('pvpMimic'));
  check('背水: HP割合で光が強くなる重ね演出がある', fxSrc2.includes('spawnDesperateBurstFX') && fxSrc2.includes('a.desperateIntensity') && audioSrc.includes('desperateStrike('));
  check('背水: 4経路で強さが渡る', cmdSrc.includes('desperateIntensity: skill.desperate') && uiSrc.includes('desperateIntensity') && coopSrc.includes('desperateIntensity: ev.desperateIntensity') && roomSrc.includes('desperateIntensity: (pvpSkill as any)?.desperate'));
  check('かばう: 飛び出しの動きがある', fxSrc2.includes('window.playCoverStepMotion = playCoverStepMotion') && fxSrc2.includes('updateCoverStepForMesh(mesh)'));
  check('かばう: 4経路で飛び出す', uiSrc.includes('playCoverStepMotion(targetModel') && partySrc.includes('playCoverStepMotion(coverMesh') && coopSrc.includes('coveredIndex') && roomSrc.includes('coveredFromIdx'));
  check('夜間点検: アリーナのまねる合図フラグが残らない', uiSrc.includes('if (!useSkill) (e as any)._arenaMimic = false;'));
  check('夜間点検: 背水は満タンでも弱い合図が出る', cmdSrc.includes('0.15 + 0.85 *') && coopSrc.includes('0.15 + 0.85 *'));
  check('モーション点検: 味方の待機で武器パーツが基準へ戻る', fxSrc.includes('allyIdleParts') && fxSrc.includes("p.role === 'weapon'"));
  check('主人公点検: 勝利ポーズは両腕そろえて基準姿勢から上げる', fxSrc.includes('victoryArmBase') && fxSrc.includes('isBlockyHero || mesh.userData.heroForm'));
  check('主人公点検: 主人公の待機は両腕そろえて揺らす', fxSrc.includes('heroArmBase'));

  // 桜餅専用モーション (2026/12/13 作り直し。バフ必殺技は対象外)
  const sakuraMotion = pctx.window.SAKURAMOCHI_MOTION;
  const sakuraPose = pctx.window.sakuramochiMotionPose;
  const sakuraProfile = api.getCharacterMotionProfile({ name: '桜餅' });
  check('桜餅: 浮遊・跳ね・橙の粒をやめ、ぷるん味付けと桜色になった',
    sakuraProfile.flavor === 'purun' && sakuraProfile.hitStyle === 'squash'
    && sakuraProfile.fxPattern === 'rise' && sakuraProfile.fxColor === 0xff8fab);
  check('桜餅: バフ必殺技の supportStyle は触っていない',
    sakuraProfile.supportStyle === 'hokuhoku');
  check('桜餅: 攻撃の長さと当たる瞬間は従来どおり(1150ms / 0.625)',
    api.getAttackMotionDuration('wobble', false) === 1150
    && Math.abs(api.getAttackMotionStrikeDelay('wobble', false) / 1150 - 0.625) < 0.01
    && sakuraMotion.attack.strike === 0.625);
  const pose0 = sakuraPose('attack', 0);
  const pose1 = sakuraPose('attack', 1);
  check('桜餅: 攻撃ポーズは両端で基準姿勢へ戻る',
    Math.abs(pose0.squashY) < 0.02 && Math.abs(pose1.squashY) < 0.02
    && Math.abs(pose1.armRaise) < 0.02 && pose1.expression === 'normal');
  const windup = sakuraPose('attack', 0.3);
  const strike = sakuraPose('attack', 0.625);
  check('桜餅: 溜めで潰れて腕を引き、当たる瞬間に伸びて両腕を押し出す',
    windup.squashY < -0.05 && windup.armRaise < 0
    && strike.squashY > 0.08 && strike.armRaise > 0.8 && strike.expression === 'angry');
  check('桜餅: 被弾は閉じ線＋悲しみ、防御は怒り、勝利は喜びの表情',
    sakuraPose('hit', 0.2).expression === 'sad'
    && sakuraPose('hit', 0.2).closedEyes === true
    && sakuraPose('hit', 0.9).closedEyes === false
    && sakuraPose('hit', 0.8).expression === 'sad'
    && sakuraPose('defend', 0.5).expression === 'angry'
    && sakuraPose('victory', 0.5).expression === 'joy');
  check('桜餅: 花びらと蒸気の粒は合計16個以内で顔を避ける軌道',
    sakuraMotion.fx.petalCount + sakuraMotion.fx.steamCount <= 16
    && sakuraMotion.fx.petalStartRadius >= 0.55
    && sakuraMotion.fx.petalBaseY + sakuraMotion.fx.rise < 0.75);
  check('桜餅: パーツは基準姿勢から計算し、終わりに戻す配線がある',
    fxSrc.includes('applySakuramochiPartPose(mesh, pose)')
    && fxSrc.includes('resetSakuramochiParts(mesh)')
    && fxSrc.includes('spawnSakuramochiPetalFX'));
  const shopSrc = read('js/island-shop.ts');
  check('桜餅: 店の反応で喜び・悲しみの表情を使う',
    shopSrc.includes("sweetPotatoReactionType === 'happy' ? 'joy'")
    && shopSrc.includes("setSakuramochiShopExpression")
    && shopSrc.includes("'shy'") && shopSrc.includes("'troubled'"));
  const commonSrc = read('js/models-common.ts');
  check('桜餅: 共通の感情処理が表情差分を上書きしない',
    commonSrc.includes('isSakuramochi') && commonSrc.includes('sakuramochiExpressionActive'));
}

console.log(`\ncharacter motion profiles test: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
