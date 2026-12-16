/*
  かばう真ん中受け止め(2026/12/16 ユーザー最新指示)の回帰テスト
  ・コマンド入力中と通常時は通常の立ち位置(かばう成立だけでは動かない)
  ・攻撃が来た瞬間に、かばう役だけが急いで列の真ん中・最前列へ来る
  ・守られる側は集まらない。味方側・敵側どちらも他の隊形は壊さない
  ・終わったら元の位置へ戻る。戻りかけに次の攻撃が来たら跳ばず急ぎ直す
  ・反撃の間も真ん中を保ち、終わってから戻る
  旧仕様(守られる側が後ろ左右へ集まる隊形)からの変更に合わせて書き換えた。
  数値・ダメージ・攻撃時間・当たる瞬間は変えていない。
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
check('急ぐ+保持+戻る は旧1750msのまま',
  COVER_CENTER_MOTION.holdMs + COVER_CENTER_MOTION.returnMs === 1750,
  `${COVER_CENTER_MOTION.holdMs}+${COVER_CENTER_MOTION.returnMs}`);
check('守られる側の席設定(後ろ左右)は残っていない',
  !('behindStep' in COVER_CENTER_MOTION) && !('allySlotGap' in COVER_CENTER_MOTION));

const formation = loadActualFunction('js/battle-effects.ts', 'coverCenterFormation', { COVER_CENTER_MOTION }).invoke;
const stepFn = loadActualFunction('js/battle-effects.ts', 'coverFormationStep', { COVER_CENTER_MOTION }).invoke;

// ---- 味方4人: 端のかばう役だけが真ん中へ、他は定位置 ----
const allies = [-1.575, -0.525, 0.525, 1.575].map(x => ({ x, z: -0.1 }));
const t1 = formation(allies, 0, 3, -1);
check('味方: かばう役は列の真ん中(x=0)', near(t1[0].x, 0), JSON.stringify(t1[0]));
check('味方: かばう役は最前列より相手側へ出る', near(t1[0].z, -0.1 - COVER_CENTER_MOTION.frontStep), JSON.stringify(t1[0]));
check('味方: 守られる側は集まらず定位置のまま',
  [1, 2, 3].every(i => t1[i].role === 'stay' && near(t1[i].x, allies[i].x) && near(t1[i].z, allies[i].z)),
  JSON.stringify(t1));

// ---- 敵3体: 敵列でもかばう役だけ真ん中・最前列(味方側)へ ----
const enemies = [{ x: -1.9, z: -3.0 }, { x: 0, z: -3.8 }, { x: 1.9, z: -3.0 }];
const t2 = formation(enemies, 2, 0, 1);
check('敵: かばう役は列の真ん中(x=0)', near(t2[2].x, 0), JSON.stringify(t2[2]));
check('敵: かばう役は最前列より味方側へ出る',
  near(t2[2].z, -3.0 + COVER_CENTER_MOTION.frontStep), JSON.stringify(t2[2]));
check('敵: 他の敵は隊形を壊さず定位置のまま',
  [0, 1].every(i => t2[i].role === 'stay' && near(t2[i].x, enemies[i].x) && near(t2[i].z, enemies[i].z)));

// ---- 全体攻撃(狙われた味方なし)でもかばう役だけ真ん中 ----
const t3 = formation(allies, 1, -1, -1);
check('全体: かばう役は真ん中', near(t3[1].x, 0) && t3[1].role === 'cover');
check('全体: 他の3人は定位置のまま',
  [0, 2, 3].every(i => t3[i].role === 'stay' && near(t3[i].x, allies[i].x)));

// ---- 倒れた味方は真ん中の計算に入れない・動かさない ----
const withFainted = allies.map((m, i) => (i === 2 ? { ...m, active: false } : m));
const t4 = formation(withFainted, 0, 3, -1);
check('倒れた味方は定位置のまま(stay)',
  t4[2].role === 'stay' && near(t4[2].x, allies[2].x) && near(t4[2].z, allies[2].z));
check('真ん中は生存者の平均', near(t4[0].x, (-1.575 - 0.525 + 1.575) / 3), JSON.stringify(t4[0]));

// ---- 1人だけは真ん中のまま前へ ----
const t5 = formation([{ x: 0, z: -0.1 }], 0, -1, -1);
check('1人: 真ん中のまま前へ', near(t5[0].x, 0) && t5[0].z < -0.1);

// ---- 協力16体でも動くのはかばう役だけ ----
const coop = Array.from({ length: 16 }, (_, i) => ({
  x: ((i % 8) - 3.5) * 0.8, z: i < 8 ? -1.0 : 0.4,
}));
const t6 = formation(coop, 0, 15, -1);
check('16体: 動くのはかばう役1人だけ',
  t6.filter(t => t.role === 'cover').length === 1
  && t6.every((t, i) => i === 0 || (t.role === 'stay' && near(t.x, coop[i].x) && near(t.z, coop[i].z))));

// ---- 進み具合: 両端速度0・保持中1・戻り切って0 ----
const anim = { start: 1000, holdUntil: 1000 + COVER_CENTER_MOTION.holdMs, returnMs: COVER_CENTER_MOTION.returnMs, fromStep: 0 };
check('開始直後は定位置(step=0)', near(stepFn(1000, anim), 0));
check('急ぎ切ったら真ん中(step=1)', near(stepFn(1000 + COVER_CENTER_MOTION.gatherMs, anim), 1));
check('保持中はずっと真ん中', near(stepFn(1000 + COVER_CENTER_MOTION.holdMs - 1, anim), 1));
check('戻り切ったら定位置', near(stepFn(1000 + 1750, anim), 0));
const midGather = stepFn(1000 + COVER_CENTER_MOTION.gatherMs / 2, anim);
check('急ぐ途中は中間値', midGather > 0.4 && midGather < 0.6, String(midGather));
// 戻りかけ(fromStep=0.5)から急ぎ直しても跳ばない
const regather = { start: 5000, holdUntil: 5000 + COVER_CENTER_MOTION.holdMs, returnMs: COVER_CENTER_MOTION.returnMs, fromStep: 0.5 };
check('戻りかけから急ぎ直すと現在位置から始まる',
  near(stepFn(5000, regather), 0.5) && near(stepFn(5000 + COVER_CENTER_MOTION.gatherMs, regather), 1));
// 反撃で保持を延ばしても真ん中のまま
const extended = { ...anim, holdUntil: anim.holdUntil + 1250, returnMs: COVER_CENTER_MOTION.counterReturnMs };
check('反撃で保持を延ばしても真ん中のまま',
  near(stepFn(1000 + COVER_CENTER_MOTION.holdMs + 600, extended), 1));

// ---- 配線: かばう役だけ動く・反撃で保持延長・攻撃側は真ん中へ踏み込む ----
check('守られる側の寄せアニメを新規に作らない',
  !fxSrc.includes('m.userData.coverGatherAnim = anim'));
check('戻りかけの連続攻撃は現在位置から急ぎ直す',
  fxSrc.includes('anim.fromStep = step'));
check('反撃開始で真ん中の保持を延ばす',
  fxSrc.includes('extendCoverFormationForCounter(mesh, duration)'));
check('攻撃の踏み込み先は真ん中の受け止め位置',
  fxSrc.includes('coverTargetAnim.toX') && fxSrc.includes('coverTargetAnim.toZ'));
check('かばう反撃は通常攻撃モーションで返す',
  fxSrc.includes('resolveCharacterNormalMotion(entity || mesh)')
  && fxSrc.includes('keepCameraVariant: true'));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
