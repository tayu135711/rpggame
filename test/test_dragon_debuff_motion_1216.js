/*
  おこげ龍デバフ専用モーション(2026/12/16)の回帰テスト
  - 飴の亀裂: 頭を高く上げ翼を大きく広げる / 飴の沈黙: 頭を低く前に出し翼をゆっくり畳む
  - 赤い気配の波: 口元から全味方へ弧で飛び、到着=効果適用時刻
  - 手組みフォールバックでも咆哮が見える / 咆哮の体の動きは残し粒子だけ抑える
  数値プローブ: 時間軸の境界(開始・構え・発動・到着・余韻・終了)を固定する。
  実行方法: node test/test_dragon_debuff_motion_1216.js
*/
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

let passed = 0;
let failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? ' :: ' + detail : ''}`); }
}

console.log('== おこげ龍デバフ専用モーション ==');

const dragonModel = read('js/models-dragon-glb.ts');
const battleUi = read('js/battle-ui.ts');
const battleEffects = read('js/battle-effects.ts');

// --- 時間軸プローブ(定数を抜き出して境界を数値で固定) ---
const num = (src, key) => {
  const m = src.match(new RegExp(`${key}: ([0-9.]+)`));
  return m ? Number(m[1]) : NaN;
};
const M = {
  startMs: num(dragonModel, 'startMs'),
  poseMs: num(dragonModel, 'poseMs'),
  bindPoseMs: num(dragonModel, 'bindPoseMs'),
  waveLaunchMs: num(dragonModel, 'waveLaunchMs'),
  clipReturnMs: num(dragonModel, 'clipReturnMs'),
  arrivalMs: num(dragonModel, 'arrivalMs'),
  endMs: num(dragonModel, 'endMs'),
  particleCap: num(dragonModel, 'particleCap'),
  particlesPerAlly: num(dragonModel, 'particlesPerAlly'),
  reducedParticlesPerAlly: num(dragonModel, 'reducedParticlesPerAlly'),
  reducedAmp: num(dragonModel, 'reducedAmp'),
};
check('時間軸の境界が順序どおり(開始<構え<発動<クリップ戻り<到着<終了)',
  M.startMs === 0 && M.poseMs === 260 && M.waveLaunchMs === 300
  && M.clipReturnMs === 900 && M.endMs === 1250
  && M.startMs < M.poseMs && M.poseMs < M.waveLaunchMs
  && M.waveLaunchMs < M.clipReturnMs && M.clipReturnMs < M.arrivalMs
  && M.arrivalMs < M.endMs,
  JSON.stringify(M));
// 効果適用は wait(850) 後。wait は実時間を1.15/0.75倍し battleNow は
// 0.75倍速で進むため、battleNow上の到着は 850×1.15=977.5ms。
check('粒子到着=効果適用時刻(wait(850)×1.15=977.5ms)',
  Math.abs(M.arrivalMs - 850 * 1.15) < 0.001
  && (battleUi.match(/await wait\(850\);/g) || []).length >= 2);
check('沈黙の構えは亀裂よりゆっくり(520>260)',
  M.bindPoseMs === 520 && M.bindPoseMs > M.poseMs);
check('粒子は支援上限16個内(通常4個/人・reduced2個/人)',
  M.particleCap === 16 && M.particlesPerAlly === 4
  && M.reducedParticlesPerAlly === 2
  && battleEffects.includes('Math.min(M.particleCap'));
check('咆哮の体の動きはreduced-motionでも等倍で残し、時間は変えない',
  dragonModel.includes('dragonDebuffPoseAt(ud.dragonRoarKind || \'awaken\', roarElapsed, false)')
  && battleEffects.includes('prefers-reduced-motion: reduce'));

// 粒子進行プローブ: 遅延があっても到着時刻にちょうど1になる式か
check('粒子進行は遅延込みでも到着時刻に1になる',
  battleEffects.includes('const from = M.waveLaunchMs + delayMs;')
  && battleEffects.includes('M.arrivalMs - from')
  && battleEffects.includes('delay: slot * 45'));

// --- 姿勢の分け方 ---
check('亀裂は頭を高く上げ翼を大きく広げる',
  dragonModel.includes("if (kind === 'defDown') return { k, headX: -0.55 * amp, neckX: -0.30 * amp, wing: 0.16 * amp };"));
check('沈黙は頭を低く前に出し翼を畳む方向へ寄せる',
  dragonModel.includes("if (kind === 'bind') return { k, headX: 0.42 * amp, neckX: 0.22 * amp, wing: -0.14 * amp };"));
check('翼骨(Body002_L/R、素材名Body.002_L/R)を捕捉しMixer更新後に加算する',
  dragonModel.includes("node.name === 'Body002_L'")
  && dragonModel.includes("node.name === 'Body002_R'")
  && dragonModel.includes("node.name === 'Body003'") // 首もsanitize後の名前で捕捉
  && dragonModel.includes('wingL.rotation.z += offL - prev.l;')
  && dragonModel.includes('wingR.rotation.z += offR - prev.r;'));
check('ヒットストップで翼の加算が積み上がらない',
  dragonModel.includes('dragonWingApplied'));
check('咆哮クリップ尺は不変(AttackPose 0.55倍速・900msで待機へ)',
  dragonModel.includes("playDragonClip(model, 'AttackPose', false, 0.55)")
  && dragonModel.includes('clipReturnMs: 900'));

// --- 赤い気配の波 ---
check('波は口元(頭骨)から各味方へ弧で飛ぶ',
  battleEffects.includes('function spawnDragonDebuffWave')
  && battleEffects.includes('dragonHeadBone')
  && battleEffects.includes('Math.sin(gt * Math.PI) * 0.55'));
check('波の色はB案の炎色・橙で体を赤く染めない',
  battleEffects.includes('0xff462a') && battleEffects.includes('0xff8034')
  && battleEffects.includes('group.userData.isDragonDebuffWave = true;'));
check('波はbattleNowで進み戦闘が変われば消える(残留しない)',
  battleEffects.includes('const elapsed = battleNow() - start;')
  && battleEffects.includes('(window as any).battleState !== battleAtWave')
  && battleEffects.includes('markBattleTransient(new THREE.Group())'));
check('亀裂・沈黙の両方で波を全味方へ出す',
  (battleUi.match(/startDragonDebuffRoarFx\(mesh, '(defDown|bind)', alive\);/g) || []).length === 2
  && battleUi.includes('alive.filter((t: Fighter) => t.hp > 0)'));
check('デバフ輪は対象者だけ・無効装備には付けない(現行どおり)',
  battleUi.includes('window.noteEquipStatusGuard(t)) return;')
  && battleUi.includes('const victims = shuffled.slice(0, Math.min(2, shuffled.length));'));

// --- 手組みフォールバック ---
check('フォールバックでは汎用デバフ支援モーションと足元輪で咆哮を見せる',
  battleUi.includes('mesh.userData.dragonFallback')
  && battleUi.includes("window.triggerSupportSkillMotion(mesh, 'debuff')")
  && battleUi.includes("window.spawnSupportSkillEffect(mesh, 'fire', 'debuff')"));
check('龍に武器・手足を追加しない(既存方針維持)',
  dragonModel.includes('noHeldWeapon = true')
  && battleEffects.includes('group.userData.isDragonDebuffWave = true;'));

// --- 数値不変 ---
check('効果量・持続・クールダウンは不変',
  battleUi.includes('mergeSharedBuffMultState(t.defBuffMult, t.defBuffTurns, 1.3, 2)')
  && battleUi.includes('DRAGON_DEF_ROAR_CD = 5')
  && battleUi.includes('DRAGON_BIND_ROAR_CD = 4')
  && battleUi.includes('(t as any).boundTurns = Math.max((t as any).boundTurns || 0, 1);'));

console.log(`\n結果: ${passed} passed / ${failed} failed`);
process.exit(failed ? 1 : 0);
