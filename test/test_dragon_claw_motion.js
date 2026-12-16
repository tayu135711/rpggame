/*
  飴の大龍の通常攻撃モーション(2026/12/16 実機感想「回る感じ」)の回帰テスト
  - 通常攻撃は外側spinの2回転ではなく、構え→踏み込んで爪を振り下ろす
    専用dragonClaw。内側はGLB既存クリップ Attack(前脚の爪振り)を使う
  - 攻撃時間1450ms・当たる瞬間0.6(870ms)は旧spinと同一(数値不変)
  - GLBアニメーション6種がそろっている
  実行方法: node test/test_dragon_claw_motion.js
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

console.log('== 飴の大龍の爪モーション ==');
const fxSrc = read('js/battle-effects.ts');
const dragonSrc = read('js/models-dragon-glb.ts');
const cameraSrc = read('js/battle-camera.ts');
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
vm.runInContext(transformSync('dragon-claw.ts', timingSrc + '\n' + profileSrc).code
  + '\nthis.api = { resolveCharacterNormalMotion, getAttackMotionDuration, getAttackMotionStrikeDelay, getAttackMotionSoundRatio };', ctx);
const api = ctx.api;

check('通常攻撃はdragonClaw(回転spinではない)',
  api.resolveCharacterNormalMotion({ name: 'おこげ龍', element: 'fire' }) // 2026/12/16 統合追随: 表示名がおこげ龍へ改名済み === 'dragonClaw');
check('攻撃時間は旧spinと同じ1450ms',
  api.getAttackMotionDuration('dragonClaw', true) === 1450
  && api.getAttackMotionDuration('dragonClaw', false) === 1450
  && api.getAttackMotionDuration('spin', true) === 1450);
check('当たる瞬間は旧spinと同じ870ms(0.6)',
  api.getAttackMotionStrikeDelay('dragonClaw', true) === 870
  && api.getAttackMotionStrikeDelay('spin', true) === 870);
check('振り音の時刻も旧spinと同じ0.42',
  api.getAttackMotionSoundRatio('dragonClaw', true) === 0.42);
check('爪分岐(構え0.28→着弾0.6→余韻0.62から戻る)に入る',
  fxSrc.includes("a.type === 'dragonClaw' || a.type === 'headbutt'")
  && fxSrc.includes("a.type === 'dragonClaw' ? 0.62")
  && fxSrc.includes('const isClawLike'));
check('相手の前まで近づく動きと狙い踏み込みの対象に入っている',
  fxSrc.includes("'claw', 'dragonClaw', 'headbutt'")
  && fxSrc.includes('dragonClaw: 0.92'));
check('カメラは従来spinと同じ引き(wide)の構図',
  cameraSrc.includes("case 'spin': case 'dragonClaw': return 'wide'"));
check('内側はGLB Attackクリップを着弾に合わせて再生する配線のまま',
  dragonSrc.includes("queue([['Attack', false, ts, 300]")
  && dragonSrc.includes('dragonClaw 1450ms・着弾0.6=870ms'));

// GLBのアニメーション6種と、前脚骨がAttackで動くこと
const glb = fs.readFileSync(path.join(root, 'images/models/dragon/dragon.glb'));
const jsonLen = glb.readUInt32LE(12);
const gltf = JSON.parse(glb.slice(20, 20 + jsonLen).toString('utf8'));
const clipNames = (gltf.animations || []).map((a) => a.name).sort();
check('GLBアニメーションは6種(Attack/AttackPose/Flying_loop/GroundToFly/Idle_loop/Walk_menacing_loop)',
  JSON.stringify(clipNames) === JSON.stringify(['Attack', 'AttackPose', 'Flying_loop', 'GroundToFly', 'Idle_loop', 'Walk_menacing_loop']),
  clipNames.join(','));
const attack = (gltf.animations || []).find((a) => a.name === 'Attack');
const attackTargets = new Set((attack ? attack.channels : []).map((c) => gltf.nodes[c.target.node].name));
check('Attackクリップは左右の前脚(LegFront)を動かす爪攻撃',
  [...attackTargets].some((n) => n.startsWith('LegFront_L'))
  && [...attackTargets].some((n) => n.startsWith('LegFront_R')));

// 爪の踏み込み量: 着弾0.6でreach0.92へほぼ到達し、終わりに戻る(分岐の式の数値確認)
const pose = (t) => {
  const windupEnd = 0.28, strikeEnd = 0.62;
  if (t < windupEnd) { const e = 1 - Math.pow(1 - t / windupEnd, 2); return -0.18 * e; }
  if (t < strikeEnd) {
    const tp = (t - windupEnd) / (strikeEnd - windupEnd);
    const e = 1 - Math.pow(1 - tp, 3);
    return 0.92 * e - 0.18 * (1 - e);
  }
  const tp = (t - strikeEnd) / (1 - strikeEnd);
  return 0.92 * Math.pow(1 - tp, 3);
};
check('構えで引き(-0.18)、着弾0.6で0.92近くまで踏み込み、終わりに戻る',
  Math.abs(pose(0.28) + 0.18) < 1e-9 && pose(0.6) > 0.9 && Math.abs(pose(1)) < 1e-9,
  [pose(0.28), pose(0.6), pose(1)].join(','));
const maxStepAt = (dt) => {
  let m = 0;
  for (let t = 0; t < 1; t += dt) m = Math.max(m, Math.abs(pose(Math.min(1, t + dt)) - pose(t)));
  return m;
};
// 跳び(二値の段差)なら刻みを半分にしても段差が残る。連続なら段差もほぼ半分になる
const step60 = maxStepAt(16.7 / 1450);
const step120 = maxStepAt(16.7 / 1450 / 2);
check('踏み込みが連続(刻み半分で段差もほぼ半分=跳びなし)',
  step120 < step60 * 0.65, `${step60} -> ${step120}`);

console.log(`\n${passed} passed / ${failed} failed`);
process.exit(failed ? 1 : 0);
