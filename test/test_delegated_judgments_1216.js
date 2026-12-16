/*
  2026/12/16 委任判断3件の回帰テスト
  1) おこげ龍の属性攻撃は回転せず、火・闇・光=爪 / 水・自然=咆哮。
     長さ・当たる瞬間・音の時刻は置き換え前(spin/jump)と同一。
  2) 桜餅「みんな応援！」は2ターン(倍率・会心・MPは不変)。
  3) 敵ボスの赤い目は金色。味方時の落ち着いた色と
     ダークモンブランのピンクの目は変えない。
  実行方法: node test/test_delegated_judgments_1216.js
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
  else { failed++; console.log(`  [FAIL] ${name}${detail ? ' :: ' + detail : ''}`); }
}

console.log('== 委任判断3件 (2026/12/16) ==');
const fxSrc = read('js/battle-effects.ts');
const between = (startMarker, endMarker) => {
  const a = fxSrc.indexOf(startMarker);
  const b = fxSrc.indexOf(endMarker, a);
  if (a < 0 || b < 0) throw new Error('marker not found: ' + startMarker);
  return fxSrc.slice(a, b);
};
const timingSrc = between('const BOLT_MOTION = ', '/** 狙った相手の方向へ斜めに踏み込む動き');
const profileSrc = between('/* ---------------------------------------------------------\n   キャラごとのモーション・演出プロファイル', 'function triggerAttackMotion');
const ctx = {
  window: {}, Math, Array, console,
  ELEMENT_EFFECT_COLORS: { fire: 0xff5522, water: 0x3fa8ff, nature: 0x4fae4f, dark: 0x8a3fe0, light: 0xffe066 },
};
vm.createContext(ctx);
vm.runInContext(transformSync('delegated.ts', timingSrc + '\n' + profileSrc).code
  + '\nthis.api = { resolveCharacterNormalMotion, resolveCharacterElementMotion, getAttackMotionDuration, getAttackMotionStrikeDelay, getAttackMotionSoundRatio };', ctx);
const api = ctx.api;
const dragon = { name: 'おこげ龍', element: 'fire' };

for (const el of ['fire', 'dark', 'light']) {
  check(`おこげ龍 ${el}属性は爪(dragonClaw)`, api.resolveCharacterElementMotion(dragon, el) === 'dragonClaw');
}
for (const el of ['water', 'nature']) {
  check(`おこげ龍 ${el}属性は咆哮(dragonRoar)`, api.resolveCharacterElementMotion(dragon, el) === 'dragonRoar');
}
check('旧名「飴の大龍」でも爪/咆哮になる',
  api.resolveCharacterElementMotion({ name: '飴の大龍' }, 'fire') === 'dragonClaw'
  && api.resolveCharacterElementMotion({ name: '飴の大龍' }, 'water') === 'dragonRoar');
check('通常攻撃も爪のまま', api.resolveCharacterNormalMotion(dragon) === 'dragonClaw');
check('まねる等でspin/jump指定が届いても爪/咆哮へ替える',
  api.resolveCharacterElementMotion(dragon, 'fire', 'spin') === 'dragonClaw'
  && api.resolveCharacterElementMotion(dragon, 'water', 'jump') === 'dragonRoar');
check('技に合う指定(斬撃・ブレス)はそのまま',
  api.resolveCharacterElementMotion(dragon, 'fire', 'slash') === 'slash'
  && api.resolveCharacterElementMotion(dragon, 'fire', 'breath') === 'breath');
check('他のキャラの属性モーションは従来どおり',
  api.resolveCharacterElementMotion({ name: '羊羹将軍' }, 'fire') === 'spin'
  && api.resolveCharacterElementMotion({ name: '羊羹将軍' }, 'water') === 'jump');
check('描いた味方(同名)は龍専用にしない',
  api.resolveCharacterElementMotion({ name: 'おこげ龍', isDrawnAlly: true }, 'fire') === 'spin');
check('爪は旧spinと長さ・着弾・音が同一',
  api.getAttackMotionDuration('dragonClaw', true) === api.getAttackMotionDuration('spin', true)
  && api.getAttackMotionStrikeDelay('dragonClaw', true) === api.getAttackMotionStrikeDelay('spin', true)
  && api.getAttackMotionSoundRatio('dragonClaw', true) === api.getAttackMotionSoundRatio('spin', true));
check('咆哮は旧jumpと長さ・着弾・音が同一(1350ms/1148ms)',
  api.getAttackMotionDuration('dragonRoar', true) === 1350
  && api.getAttackMotionDuration('dragonRoar', true) === api.getAttackMotionDuration('jump', true)
  && api.getAttackMotionStrikeDelay('dragonRoar', true) === 1148
  && api.getAttackMotionStrikeDelay('dragonRoar', true) === api.getAttackMotionStrikeDelay('jump', true)
  && api.getAttackMotionSoundRatio('dragonRoar', true) === api.getAttackMotionSoundRatio('jump', true));
check('咆哮分岐は回転yを足さず、のけぞり→突き出しで見せる',
  fxSrc.includes("a.type === 'jump' || a.type === 'dragonRoar'")
  && fxSrc.includes('mesh.rotation.x = -0.42 * roarEnv + 0.32 * thrustEnv'));
check('triggerAttackMotionの最終防衛があり、必殺は対象外',
  fxSrc.includes("if (!meta.bossUltimate && (type === 'spin' || type === 'jump'))"));
const cameraSrc = read('js/battle-camera.ts');
check('カメラ寄りは爪=wide(旧spin)・咆哮=medium(旧jump)のまま',
  cameraSrc.includes("case 'spin': case 'dragonClaw': return 'wide'")
  && cameraSrc.includes("case 'jump': case 'dragonRoar': return 'medium'"));
const commandsSrc = read('js/battle-commands.ts');
const onlineSrc = read('js/online-room.ts');
const coopSrc = read('js/coop-battle.ts');
check('通常戦闘(技・属性通常)が解決を通る',
  (commandsSrc.match(/resolveCharacterElementMotion/g) || []).length >= 2);
check('対戦再生が解決を通り、爪/咆哮が許可リストにある',
  onlineSrc.includes('resolveCharacterElementMotion')
  && onlineSrc.includes("'dragonClaw', 'dragonRoar'"));
check('協力再生が解決を通る', coopSrc.includes('resolveCharacterElementMotion'));
const dragonGlbSrc = read('js/models-dragon-glb.ts');
check('GLB内側は咆哮でAttackPoseを着弾まで保持する',
  dragonGlbSrc.includes("atk.type === 'dragonRoar'")
  && dragonGlbSrc.includes('ud.dragonRoarUntil = nowMs + 1148'));

// 桜餅バフ2ターン
for (const file of ['js/party.ts', 'js/save.ts']) {
  const src = read(file);
  check(`${file} みんな応援！は2ターン・倍率/会心/MP不変・説明も2ターン`,
    src.includes('atkBuffMult: 1.25, critBuffPct: 0.15, buffTurns: 2, mpCost: 10')
    && src.includes('会心率を 2ターン上げる')
    && !src.includes('会心率を 3ターン上げる'));
}
const configSrc = read('js/config.ts');
check('図鑑説明も2ターン', configSrc.includes('会心率を 2ターン上げる（使ったターンも数える）'));

// 敵ボスの目=金色
const eyeFiles = {
  'js/models-stage1.ts': ['0xffc94d'],
  'js/models-stage2-3.ts': ['0xffc94d'],
  'js/models-stage4-5.ts': ['0xffc94d'],
  'js/models-stage6.ts': ['0xffc94d'],
  'js/models-stage9.ts': ['0xffc94d'],
  'js/models-stage14-16.ts': ['0xffc94d', '0xff5c8a'],
  'js/models-event-wreck.ts': ['0xffc94d', '0xd99a1f'],
};
for (const [file, colors] of Object.entries(eyeFiles)) {
  const src = read(file);
  check(`${file} 金色の目があり保護タグが付く`,
    colors.every(c => src.includes(c)) && src.includes('preserveBossEyeColor'));
}
const redEyeLiterals = ['0xff3020', '0xff5020', '0xff3040', '0xff2040', '0xc03020', '0xff3a5a', '0xe0302a', '0xd02a1a'];
const modelSrcAll = Object.keys(eyeFiles).map(read).join('\n')
  .split('\n').filter(line => !line.includes('addAuraRing')).join('\n'); // 進化オーラの色は目ではない
check('ボス系モデルに旧赤目リテラルが残っていない',
  redEyeLiterals.every(c => !modelSrcAll.includes(c)),
  redEyeLiterals.filter(c => modelSrcAll.includes(c)).join(','));
const stage1416 = read('js/models-stage14-16.ts');
check('ダークモンブランのピンクの目(0xff5c8a)は不変で保護される',
  stage1416.includes('const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff5c8a });')
  && stage1416.includes('eyeMat.userData = { preserveBossEyeColor: true };'));
const mazeSrc = read('js/maze-generate.ts');
check('EX/第2形態の色変えは目を守り、シルエット(0.95)は従来どおり黒くする',
  mazeSrc.includes('intensity <= 0.7 && mat.userData?.preserveBossEyeColor'));

console.log(`\n委任判断3件: ${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
