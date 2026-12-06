// test_spring_heal_motion.js — 癒しの泉の回復モーションの手の向き回帰テスト (2026-12-06)
//  実機報告「癒しの泉での回復時に手の向きがおかしい」への修正を固定する。
//  旧実装の問題:
//   ・開く向きの符号が固定(左+0.28・右-0.28)で、armL が -x 側にある手続きモデル
//     (人間・ゴーレム・おばけ)では手が外ではなく内側へ寄っていた。
//   ・上げ角 -1.15 では手が水平より約24°下に垂れていた。
//   ・開始時点の腕角度(歩行の振りの途中)を土台にするため、左右の高さがずれ得た。
//   ・手続き人間の手は親指が内側・前側に付いており、ねじりなしでは手のひらが
//     上を向いても親指が内側に残る(ありえない向き)になっていた。
//  修正後のピーク姿勢(正準姿勢)について、モデル系統ごとに次を検証する:
//   ・指先方向が前を向き、水平より大きく垂れていないこと
//   ・手が外向きに開いていること(内側へ寄らない)
//   ・手のひらが上を向くこと
//   ・親指側が外を向くこと(手のひら上向きと矛盾しない)
//   ・左右が鏡像対称であること
//  あわせて、同じ符号の誤りがあった戦闘の支援モーション(battle-effects.ts)が
//  腕のある側で開く符号を決めるようになっていることをソースで確認する。
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const mainSrc = fs.readFileSync(path.join(root, 'js/main.ts'), 'utf8');
const fxSrc = fs.readFileSync(path.join(root, 'js/battle-effects.ts'), 'utf8');

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('ok - ' + name); }
  else { fail++; console.log('FAIL - ' + name + (detail !== undefined ? ' :: ' + detail : '')); }
}

const computeQ = loadActualFunction('js/main.ts', 'computeSpringHealArmQuaternion').invoke;
const outwardSign = loadActualFunction('js/main.ts', 'armOutwardSign').invoke;

// クォータニオンでベクトルを回す
function rot(q, v) {
  const { x, y, z, w } = q;
  const tx = 2 * (y * v[2] - z * v[1]);
  const ty = 2 * (z * v[0] - x * v[2]);
  const tz = 2 * (x * v[1] - y * v[0]);
  return [
    v[0] + w * tx + (y * tz - z * ty),
    v[1] + w * ty + (z * tx - x * tz),
    v[2] + w * tz + (x * ty - y * tx),
  ];
}
const fmt = (v) => v.map((n) => n.toFixed(3)).join(',');

// 腕の局所方向: 指先は腕の長軸の -y、手のひらと親指側はモデル系統で異なる。
//  ブロッキー: 手のひら = 前面(+z)、親指側 = 外側の面(armL:+x / armR:-x)
//  手続き人間: 手のひら = 内側の面(armL:+x / armR:-x)、親指側 = 前面(+z)
//  ゴーレム/おばけ: 手のひらの区別なし(拳・球)。外向きに開くことだけを見る。
const FINGER = [0, -1, 0];

function checkPose(label, sideSign, usePalmTwist, palmLocal, thumbLocal) {
  const q = computeQ(sideSign, usePalmTwist, 0);
  const finger = rot(q, FINGER);
  check(`${label}: 指先が前を向く`, finger[2] > 0.85, fmt(finger));
  check(`${label}: 手が垂れていない(水平から約20°以内)`, finger[1] > -0.35, fmt(finger));
  check(`${label}: 手が外向きに開く`, Math.sign(finger[0]) === sideSign && Math.abs(finger[0]) > 0.1, fmt(finger));
  if (palmLocal) {
    const palm = rot(q, palmLocal);
    check(`${label}: 手のひらが上を向く`, palm[1] > 0.75, fmt(palm));
  }
  if (thumbLocal) {
    const thumb = rot(q, thumbLocal);
    check(`${label}: 親指側が外を向く`, Math.sign(thumb[0]) === sideSign && Math.abs(thumb[0]) > 0.7, fmt(thumb));
  }
  return q;
}

console.log('\n--- 1. ブロッキー主人公(armL:+x / armR:-x) ---');
const bL = checkPose('ブロッキー左腕', 1, false, [0, 0, 1], [1, 0, 0]);
const bR = checkPose('ブロッキー右腕', -1, false, [0, 0, 1], [-1, 0, 0]);

console.log('\n--- 2. 手続き人間(armL:-x / armR:+x、手のひらのねじりあり) ---');
const pL = checkPose('手続き人間左腕', -1, true, [1, 0, 0], [0, 0, 1]);
const pR = checkPose('手続き人間右腕', 1, true, [-1, 0, 0], [0, 0, 1]);

console.log('\n--- 3. ゴーレム/おばけ(armL:-x / armR:+x、ねじりなし) ---');
checkPose('ゴーレム左腕', -1, false, null, null);
checkPose('ゴーレム右腕', 1, false, null, null);

console.log('\n--- 4. 左右の鏡像対称 ---');
for (const [label, qL, qR] of [['ブロッキー', bL, bR], ['手続き人間', pL, pR]]) {
  const fL = rot(qL, FINGER);
  const fR = rot(qR, FINGER);
  check(`${label}: 指先方向が左右鏡像`, Math.abs(fL[0] + fR[0]) < 1e-9 && Math.abs(fL[1] - fR[1]) < 1e-9 && Math.abs(fL[2] - fR[2]) < 1e-9,
    `L=${fmt(fL)} R=${fmt(fR)}`);
}

console.log('\n--- 5. armOutwardSign ---');
check('armL が +x 側なら +1', outwardSign({ position: { x: 0.4 } }) === 1);
check('armL が -x 側なら -1', outwardSign({ position: { x: -0.42 } }) === -1);
check('腕がなければ既定 +1', outwardSign(null) === 1);
check('position がなければ既定 +1', outwardSign({}) === 1);

console.log('\n--- 6. 配線(ソース確認) ---');
check('泉モーションが正準姿勢へ slerp する', /computeSpringHealArmQuaternion\(side, usePalmTwist, shimmerArm\)/.test(mainSrc) && /\.slerp\(new THREE\.Quaternion/.test(mainSrc));
check('旧固定符号(+0.28 / -0.28)が残っていない', !/leftBase\.z \+ 0\.28/.test(mainSrc) && !/rightBase\.z - 0\.28/.test(mainSrc));
check('戦闘の支援モーションが腕のある側で開く符号を決める', /window\.armOutwardSign\(ud\.armL\)/.test(fxSrc) && /window\.armOutwardSign\(ud\.armR\)/.test(fxSrc));
check('支援モーションの旧固定符号が残っていない', !/armLBase\.z \+ profile\.armSpread/.test(fxSrc) && !/armRBase\.z - profile\.armSpread/.test(fxSrc));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail > 0 ? 1 : 0);
