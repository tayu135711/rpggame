/*
  かばう隊形(2026/12/16 ユーザー指示「かばうやくのモーションを真ん中に
  集めてほしい」)の回帰テスト
  ・かばう役は味方列(敵列)の真ん中・最前列の少し前へ出る
  ・守られる側はその後ろ・左右へ集まり、狙われた味方は真後ろへ入る
  ・倒れた味方は動かさない。人数が多いときは後ろへ複数列に分かれる
  ・集まる→保持→戻る の進み具合は両端で速度0、保持中は1
  ・反撃の間も隊形を保ち、終わってから解く配線がある
  数値・ダメージ・反撃条件・攻撃時間・当たる瞬間は変えていない。
  実行方法: node test/test_cover_center_formation_1216.js
*/
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const fxSrc = fs.readFileSync(path.join(root, 'js/battle-effects.ts'), 'utf8');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
const near = (a, b) => Math.abs(a - b) < 1e-9;

// 設定値は実装からそのまま読む(テスト側に写しを作らない)
const settingsMatch = fxSrc.match(/const COVER_CENTER_MOTION = (\{[\s\S]*?\n\});/);
check('COVER_CENTER_MOTION 設定がある', !!settingsMatch);
const COVER_CENTER_MOTION = eval(`(${settingsMatch[1]})`);
check('集まる+保持+戻る は旧1750msのまま',
  COVER_CENTER_MOTION.holdMs + COVER_CENTER_MOTION.returnMs === 1750,
  `${COVER_CENTER_MOTION.holdMs}+${COVER_CENTER_MOTION.returnMs}`);

const formation = loadActualFunction('js/battle-effects.ts', 'coverCenterFormation', { COVER_CENTER_MOTION }).invoke;
const stepFn = loadActualFunction('js/battle-effects.ts', 'coverFormationStep', { COVER_CENTER_MOTION }).invoke;

// ---- 味方4人: 端のかばう役が真ん中へ、狙われた味方は真後ろへ ----
const allies = [-1.575, -0.525, 0.525, 1.575].map(x => ({ x, z: -0.1 }));
const t1 = formation(allies, 0, 3, -1);
check('味方: かばう役は列の真ん中(x=0)', near(t1[0].x, 0), JSON.stringify(t1[0]));
check('味方: かばう役は最前列より相手側へ出る', near(t1[0].z, -0.1 - COVER_CENTER_MOTION.frontStep), JSON.stringify(t1[0]));
check('味方: 狙われた味方は真後ろ(x=0・かばう役より後ろ)',
  near(t1[3].x, 0) && t1[3].z > t1[0].z, JSON.stringify(t1[3]));
check('味方: 残りは左右に分かれる',
  t1[1].x < 0 && t1[2].x > 0 && near(Math.abs(t1[1].x), Math.abs(t1[2].x)),
  JSON.stringify([t1[1], t1[2]]));
check('味方: 守られる側は全員かばう役より後ろ',
  [1, 2, 3].every(i => t1[i].z > t1[0].z));

// ---- 敵3体: 敵列でも真ん中・最前列(味方側)へ ----
const enemies = [{ x: -1.9, z: -3.0 }, { x: 0, z: -3.8 }, { x: 1.9, z: -3.0 }];
const t2 = formation(enemies, 2, 0, 1);
check('敵: かばう役は列の真ん中(x=0)', near(t2[2].x, 0), JSON.stringify(t2[2]));
check('敵: かばう役は最前列より味方側へ出る',
  near(t2[2].z, -3.0 + COVER_CENTER_MOTION.frontStep), JSON.stringify(t2[2]));
// 守られる側が2人のときは真後ろの席が無く、左右に分かれて後ろへ入る
check('敵: 狙われた敵は後ろ左右のどちらか',
  Math.abs(t2[0].x) > 0.5 && Math.abs(t2[0].x) < COVER_CENTER_MOTION.enemySlotGap && t2[0].z < t2[2].z,
  JSON.stringify(t2[0]));
check('敵: もう1体は左右どちらか・後ろ', Math.abs(t2[1].x) > 0.5 && t2[1].z < t2[2].z, JSON.stringify(t2[1]));

// ---- 全体攻撃(狙われた味方なし)でも隊形になる ----
const t3 = formation(allies, 1, -1, -1);
check('全体: かばう役は真ん中', near(t3[1].x, 0));
check('全体: 守られる3人は後ろ左右+真後ろ',
  [0, 2, 3].every(i => t3[i].z > t3[1].z)
  && [0, 2, 3].filter(i => near(t3[i].x, 0)).length === 1);

// ---- 倒れた味方は動かさない ----
const withFainted = allies.map((m, i) => (i === 2 ? { ...m, active: false } : m));
const t4 = formation(withFainted, 0, 3, -1);
check('倒れた味方は定位置のまま(stay)',
  t4[2].role === 'stay' && near(t4[2].x, allies[2].x) && near(t4[2].z, allies[2].z));

// ---- 1人だけ(全体攻撃を自分で受ける等)は前へ出るだけ ----
const t5 = formation([{ x: 0, z: -0.1 }], 0, -1, -1);
check('1人: 真ん中のまま前へ', near(t5[0].x, 0) && t5[0].z < -0.1);

// ---- 協力16体: 後ろへ複数列、幅は上限内、全員に席がある ----
const coop = Array.from({ length: 16 }, (_, i) => ({
  x: ((i % 8) - 3.5) * 0.8, z: i < 8 ? -1.0 : 0.4,
}));
const t6 = formation(coop, 0, 15, -1);
const protectedTargets = t6.filter(t => t.role === 'protected');
check('16体: 守られる15人全員に席がある', protectedTargets.length === 15);
check('16体: 列の幅は上限内',
  Math.max(...protectedTargets.map(t => t.x)) - Math.min(...protectedTargets.map(t => t.x))
    <= COVER_CENTER_MOTION.maxSlotSpan + 1e-9);
check('16体: 後ろへ複数列に分かれる',
  new Set(protectedTargets.map(t => Math.round(t.z * 100))).size >= 3);
check('16体: 席が重ならない',
  new Set(protectedTargets.map(t => `${t.x.toFixed(3)},${t.z.toFixed(3)}`)).size === 15);

// ---- 進み具合: 両端速度0・保持中1・戻り切って0 ----
const anim = { start: 1000, holdUntil: 1000 + COVER_CENTER_MOTION.holdMs, returnMs: COVER_CENTER_MOTION.returnMs, fromStep: 0 };
check('開始直後は定位置(step=0)', near(stepFn(1000, anim), 0));
check('集まり切ったら隊形(step=1)', near(stepFn(1000 + COVER_CENTER_MOTION.gatherMs, anim), 1));
check('保持中はずっと隊形', near(stepFn(1000 + COVER_CENTER_MOTION.holdMs - 1, anim), 1));
check('戻り切ったら定位置', near(stepFn(1000 + 1750, anim), 0));
const midGather = stepFn(1000 + COVER_CENTER_MOTION.gatherMs / 2, anim);
check('集まる途中は中間値', midGather > 0.4 && midGather < 0.6, String(midGather));
// 連続攻撃で保持を延ばしても跳ばない(保持中は1のまま)
const extended = { ...anim, holdUntil: anim.holdUntil + 1250, returnMs: COVER_CENTER_MOTION.counterReturnMs };
check('反撃で保持を延ばしても隊形のまま',
  near(stepFn(1000 + COVER_CENTER_MOTION.holdMs + 600, extended), 1));

// ---- 配線: 反撃で隊形を延ばす・攻撃側は真ん中の位置へ踏み込む ----
check('反撃開始で隊形の保持を延ばす',
  fxSrc.includes('extendCoverFormationForCounter(mesh, duration)'));
check('攻撃の踏み込み先はかばう隊形の位置',
  fxSrc.includes('coverTargetAnim.toX') && fxSrc.includes('coverTargetAnim.toZ'));
check('守られる側の寄せ(coverGatherAnim)がある',
  fxSrc.includes('coverGatherAnim') && fxSrc.includes('window.coverCenterFormation = coverCenterFormation'));
check('かばう役が倒れたら隊形を解く',
  fxSrc.includes('leader.userData?.fainted') && fxSrc.includes('a.holdUntil = now'));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
