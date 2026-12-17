/*
  タケオ「大物一本釣り」専用モーションのテスト (2026/12/13 追加)
   ・旧 slash と同じ 1500ms・当たる瞬間 750ms (0.5) で、数値は変えない
   ・構え→投げる→引く→釣り上げる の4拍子が順に現れる
   ・竿が武器パーツとして登録され、糸・針・水しぶき・魚の演出がある
   ・対戦(online-room)でも fishing モーションが通る
  2026/12/17 修正: 基本技「一本釣りスラッシュ」も同じ釣りモーションにする。
   恒久仲間・支援ゲスト・旧セーブ復元の3定義と、旧版から slash で届く
   協力・対戦の再生経路でも、竿・糸・針・魚が出ることを固定する。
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

const fxSrc = read('js/battle-effects.ts');
const between = (a, b) => {
  const i = fxSrc.indexOf(a);
  const j = fxSrc.indexOf(b, i);
  if (i < 0 || j < 0) throw new Error('marker not found: ' + a);
  return fxSrc.slice(i, j);
};
const timingSrc = between('const BOLT_MOTION = ', '/** 狙った相手の方向へ斜めに踏み込む動き');
const ctx = { window: {}, Math, console };
vm.createContext(ctx);
vm.runInContext(
  transformSync('timing.ts', timingSrc).code
  + '\nthis.api = { getAttackMotionDuration, getAttackMotionStrikeDelay, fishingMotionPose, FISHING_MOTION };',
  ctx,
);
const api = ctx.api;

console.log('\n[大物一本釣り] タイミングと数値が不変');
check('長さは旧 slash と同じ1500ms', api.getAttackMotionDuration('fishing', false) === 1500
  && api.getAttackMotionDuration('fishing', false) === api.getAttackMotionDuration('slash', false));
check('当たる瞬間は旧 slash と同じ750ms', api.getAttackMotionStrikeDelay('fishing', false) === 750
  && api.getAttackMotionStrikeDelay('fishing', false) === api.getAttackMotionStrikeDelay('slash', false));
check('敵として出ても長さと当たる瞬間は同じ', api.getAttackMotionDuration('fishing', true) === 1500
  && api.getAttackMotionStrikeDelay('fishing', true) === 750);

const configSrc = read('js/config.ts');
const skillAt = configSrc.indexOf("name: '大物一本釣り'");
const skillBlock = configSrc.slice(skillAt, skillAt + 320);
check('技の数値は不変 (1.5倍/MP12/足止め25%)',
  skillBlock.includes('dmgMult: 1.5') && skillBlock.includes('mpCost: 12')
  && skillBlock.includes('hitRate: 0.25') && skillBlock.includes('bindTarget: true'), skillBlock);
check('技のモーションが fishing になっている', skillBlock.includes("motion: 'fishing'"), skillBlock);
check('SkillMotion 型に fishing がある', configSrc.includes("'guard' | 'fishing'"));

console.log('\n[一本釣りスラッシュ] 基本技も釣りモーション');
const baseSkillBlocks = (src) => [...src.matchAll(/name: '一本釣りスラッシュ'[\s\S]{0,220}/g)].map(m => m[0]);
const partyBaseSkills = baseSkillBlocks(read('js/party.ts'));
const saveBaseSkills = baseSkillBlocks(read('js/save.ts'));
check('恒久仲間と支援ゲストの基本技が両方 fishing',
  partyBaseSkills.length === 2 && partyBaseSkills.every(block =>
    block.includes('dmgMult: 1.35') && block.includes('mpCost: 9') && block.includes("motion: 'fishing'")),
  partyBaseSkills.join('\n---\n'));
check('旧セーブから復元したタケオの基本技も fishing',
  saveBaseSkills.length === 1 && saveBaseSkills.every(block =>
    block.includes('dmgMult: 1.35') && block.includes('mpCost: 9') && block.includes("motion: 'fishing'")),
  saveBaseSkills.join('\n---\n'));

console.log('\n[大物一本釣り] 4拍子の流れ');
const phases = [0.1, 0.4, 0.65, 0.9].map(t => api.fishingMotionPose(t).phase);
check('構え→投げる→引く→釣り上げる の順', phases.join(',') === 'stance,cast,pull,lift', phases.join(','));
const stance = api.fishingMotionPose(0.28);
const cast = api.fishingMotionPose(0.5);
const pull = api.fishingMotionPose(0.78);
const end = api.fishingMotionPose(1);
check('構えで竿を後ろへ大きく振りかぶる', stance.rodPitch < -1.0 && stance.armPitch < -1.0,
  `rod=${stance.rodPitch} arm=${stance.armPitch}`);
check('投げる拍子の終わり(当たる瞬間)で竿が前へ振り抜けている', cast.rodPitch > 0.4 && cast.armPitch > 0.2,
  `rod=${cast.rodPitch} arm=${cast.armPitch}`);
check('引く拍子で竿がしなり、体が後ろへ踏ん張る', pull.rodPitch < cast.rodPitch - 0.8 && pull.lean < -0.2,
  `rod=${pull.rodPitch} lean=${pull.lean}`);
check('引く途中で竿のしなりが最大になる', api.fishingMotionPose(0.64).rodBend > 0.9);
check('終わりには竿も腕も体も元の姿勢に戻る',
  Math.abs(end.rodPitch) < 1e-9 && Math.abs(end.armPitch) < 1e-9 && Math.abs(end.lean) < 1e-9,
  JSON.stringify(end));
check('始まりも元の姿勢', Math.abs(api.fishingMotionPose(0).rodPitch) < 1e-9);

console.log('\n[大物一本釣り] 竿・糸・針の配線');
const trainerSrc = read('js/models-trainer.ts');
check('タケオの竿が武器パーツとして登録される',
  trainerSrc.includes("g.userData.weaponKind = 'fishingRod'")
  && trainerSrc.includes('g.userData.fishingRodTip = rodTip'));
check('竿先の目印がある', trainerSrc.includes('rodTip.position.set(0, 0.86, 0)'));
check('糸・針・水しぶき・魚の演出関数がある',
  fxSrc.includes('function spawnFishingCastFX')
  && fxSrc.includes('window.spawnFishingCastFX = spawnFishingCastFX'));
check('水しぶきは12個まで', fxSrc.includes('for (let i = 0; i < 12; i++)'));
check('triggerAttackMotion が fishing で糸の演出を出す',
  fxSrc.includes("} else if (type === 'fishing') {")
  && fxSrc.includes('spawnFishingCastFX(mesh, (meta && meta.targetMesh) || null)'));
check('本体に fishing 専用の体の動きがある', fxSrc.includes("} else if (a.type === 'fishing') {"));
check('相手の前へ近づく近接一覧には入れない(糸が届く)',
  !/MELEE_APPROACH_TYPES = \[[^\]]*'fishing'/.test(fxSrc));

const onlineSrc = read('js/online-room.ts');
// 2026/12/16 追随(龍の爪・咆哮): 対戦側の許可リスト末尾に
// dragonClaw/dragonRoar が増え 'fishing'] で終わらなくなった。
// fishing が両リストに含まれること自体を確認する形にする。
check('対戦でも fishing モーションが通る',
  onlineSrc.includes("'guard', 'fishing']") && /'smash', 'fishing', 'dragonClaw', 'dragonRoar'\]/.test(onlineSrc));
check('旧版の対戦相手から slash で届いても技名で fishing に寄せる',
  onlineSrc.includes("pvpSkill?.name === '一本釣りスラッシュ' ? 'fishing'"));
const coopSrc = read('js/coop-battle.ts');
check('旧版ホストから slash で届いても協力再生で fishing に寄せる',
  coopSrc.includes("ev.skillName === '一本釣りスラッシュ' ? 'fishing'")
  && coopSrc.includes("first.skillName === '一本釣りスラッシュ' ? 'fishing'"));

console.log(`\n結果: ${passed} passed / ${failed} failed`);
process.exit(failed ? 1 : 0);
