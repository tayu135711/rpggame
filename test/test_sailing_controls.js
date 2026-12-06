/*
  船移動の操作性改善の回帰テスト (2026/12/06 追加)
  ユーザーの実機評価「船移動めっちゃいい。あとは操作性をもっと向上して」への対応。
  - スティックのデッドゾーンと速度応答カーブ (倒し量→速度の割合)
  - 旋回モデル (角速度の滑らかな追従・行き過ぎなし・低速時の機敏さ)
  - 向きの合い具合による減速 (大きく曲がるときの旋回半径の縮小)
  - 上陸補助 (桟橋へ向かうときだけ距離に応じた速度上限。接岸シミュレーションつき)
  - カメラ追従 (旋回中の遅れが旧来の等速追従より小さいこと)
  - 配線の静的チェック (アナログ入力の公開と消費、最高速などの数値が不変であること)
  実行方法: node test/test_sailing_controls.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const sailing = read('js/sailing.ts');
const mainTs = read('js/main.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;

function extractFunction(src, name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('function not found: ' + name);
  const paren = src.indexOf('(', start);
  let pDepth = 0, closeParen = -1;
  for (let i = paren; i < src.length; i++) {
    if (src[i] === '(') pDepth++;
    else if (src[i] === ')') { pDepth--; if (pDepth === 0) { closeParen = i; break; } }
  }
  if (closeParen < 0) throw new Error('unbalanced parens: ' + name);
  const candidates = [];
  for (let i = closeParen + 1; i < src.length && candidates.length < 5; i++) {
    if (src[i] === '{') candidates.push(i);
  }
  for (const brace of candidates) {
    let depth = 0, end = -1;
    for (let i = brace; i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') { depth--; if (depth === 0) { end = i; break; } }
    }
    if (end < 0) continue;
    const slice = src.slice(start, end + 1);
    try {
      const code = transformSync('extract.ts', slice);
      if (!code.errors.length && code.code.includes('function ' + name)) return slice;
    } catch (e) { /* 次の候補へ */ }
  }
  throw new Error('body not found: ' + name);
}
function extractConst(src, marker, endMarker) {
  const start = src.indexOf(marker);
  if (start < 0) throw new Error('const not found: ' + marker);
  const end = src.indexOf(endMarker, start);
  if (end < 0) throw new Error('end marker not found: ' + marker);
  return src.slice(start, end + endMarker.length);
}
function runBundle(bundleSrc, globals) {
  const ctx = vm.createContext({ console, Math, ...globals });
  const code = transformSync('bundle.ts', bundleSrc);
  if (code.errors.length) throw new Error(code.errors.map((e) => e.message).join('\n'));
  vm.runInContext(code.code, ctx, { filename: 'bundle.ts' });
  return ctx;
}

const ctx = runBundle([
  extractConst(sailing, 'const SAIL_MAX_SPEED', ';'),
  extractConst(sailing, 'const SAIL_TURN_RATE', ';'),
  extractConst(sailing, 'const SAIL_TURN_GAIN', ';'),
  extractConst(sailing, 'const SAIL_TURN_TAU', ';'),
  extractConst(sailing, 'const SAIL_LOW_SPEED_TURN_BONUS', ';'),
  extractConst(sailing, 'const SAIL_INPUT_DEADZONE', ';'),
  extractConst(sailing, 'const SAIL_DOCK_ASSIST_RADIUS', ';'),
  extractConst(sailing, 'const SAIL_DOCK_CAP_SLOPE', ';'),
  extractConst(sailing, 'const SAIL_DOCK_CAP_FLOOR', ';'),
  extractConst(sailing, 'const SAIL_FISH_CAP_FLOOR', ';'),
  extractConst(sailing, 'const SAIL_DOCK_CAP_ANGLE_FULL', ';'),
  extractConst(sailing, 'const SAIL_DOCK_CAP_ANGLE_NONE', ';'),
  extractConst(sailing, 'const SAIL_CAM_FOLLOW_GAIN', ';'),
  extractConst(sailing, 'const SAIL_CAM_FEEDFORWARD', ';'),
  extractConst(sailing, 'const SAIL_CAM_LEAD', ';'),
  extractConst(sailing, 'const SAIL_CAM_LEAD_MAX', ';'),
  extractConst(sailing, 'const SAIL_CAM_DIST', ';'),
  extractConst(sailing, 'const SAIL_CAM_HEIGHT', ';'),
  extractConst(sailing, 'const SAIL_CAM_LOOK_AHEAD', ';'),
  extractConst(sailing, 'const SAIL_CAM_LOOK_HEIGHT', ';'),
  extractConst(sailing, 'const SAIL_CAM_BASE_FOV', ';'),
  extractConst(sailing, 'const SAIL_CAM_POS_FOLLOW_RATE', ';'),
  extractConst(sailing, 'const SAIL_CAM_WIDE_ASPECT', ';'),
  extractConst(sailing, 'const SAIL_CAM_WIDE_LOOK_HEIGHT', ';'),
  extractConst(sailing, 'const SAIL_CAM_WIDE_FOV', ';'),
  ...['sailAngleDiff', 'sailTurnToward', 'sailApproachSpeed', 'sailStickSpeedFraction',
    'sailApplyDeadzone', 'sailTurnStep', 'sailAlignmentFactor', 'sailDockSpeedCap',
    'sailCamYawStep', 'sailCameraFrame', 'sailPushOutOfCircles']
    .map((fn) => extractFunction(sailing, fn)),
].join('\n'), {});
const S = (expr) => vm.runInContext(expr, ctx);
const DT = 1 / 60;

/* ================= デッドゾーン ================= */
check('デッドゾーン: 0.05 は無入力', S('sailApplyDeadzone(0.05, 0.10)') === 0);
check('デッドゾーン: ちょうど境界 0.10 は無入力', S('sailApplyDeadzone(0.10, 0.10)') === 0);
check('デッドゾーン: 0.55 は 0.5 に振り直される', near(S('sailApplyDeadzone(0.55, 0.10)'), 0.5, 1e-9));
check('デッドゾーン: 1.0 は 1.0 のまま', S('sailApplyDeadzone(1.0, 0.10)') === 1);
check('デッドゾーン: 1を超えても 1 に収まる', S('sailApplyDeadzone(1.4, 0.10)') === 1);

/* ================= 速度応答カーブ ================= */
check('速度カーブ: 0 → 0、1 → 1', S('sailStickSpeedFraction(0)') === 0 && S('sailStickSpeedFraction(1)') === 1);
const f25 = S('sailStickSpeedFraction(0.25)');
const f50 = S('sailStickSpeedFraction(0.5)');
const f75 = S('sailStickSpeedFraction(0.75)');
check('速度カーブ: 浅い倒しは線形より細かく効く (0.25 → 0.25未満)', f25 < 0.25 && f25 > 0.1, String(f25));
check('速度カーブ: 半分倒しは約0.4 (微調整と加速の両立)', f50 > 0.35 && f50 < 0.45, String(f50));
check('速度カーブ: 単調増加', f25 < f50 && f50 < f75 && f75 < 1, `${f25} ${f50} ${f75}`);

/* ================= 旋回モデル ================= */
function simTurn(desired, speedFrac, seconds) {
  let heading = 0, vel = 0, peakVel = 0, overshoot = 0, firstStep = null;
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) {
    const [h, v] = S(`sailTurnStep(${heading}, ${desired}, ${vel}, ${speedFrac}, ${DT})`);
    if (firstStep === null) firstStep = Math.abs(h - heading);
    heading = h; vel = v;
    peakVel = Math.max(peakVel, Math.abs(vel));
    const diff = S(`sailAngleDiff(${heading}, ${desired})`);
    if (Math.sign(diff) !== Math.sign(desired) && Math.abs(diff) > 1e-9) overshoot = Math.max(overshoot, Math.abs(diff));
  }
  return { heading, vel, peakVel, overshoot, firstStep, diff: S(`sailAngleDiff(${heading}, ${desired})`) };
}
const turn90 = simTurn(Math.PI / 2, 1, 2);
check('旋回: 90度は2秒以内に収束する', Math.abs(turn90.diff) < 0.01, `diff=${turn90.diff}`);
check('旋回: 行き過ぎて揺れない (オーバーシュートなし)', turn90.overshoot < 1e-9, `overshoot=${turn90.overshoot}`);
check('旋回: 出だしは滑らか (初フレームの回転が上限いっぱいでない)',
  turn90.firstStep < S('SAIL_TURN_RATE') * DT, `firstStep=${turn90.firstStep}`);
check('旋回: 角速度は上限 (2.6 rad/s) を超えない', turn90.peakVel <= 2.6 + 1e-9, `peak=${turn90.peakVel}`);
const turn180 = simTurn(Math.PI, 1, 2.5);
check('旋回: 180度も2.5秒以内に収束する', Math.abs(turn180.diff) < 0.01, `diff=${turn180.diff}`);
const turnSmall = simTurn(0.1, 1, 1);
check('旋回: 小さい修正は穏やかに収まる (角速度が小さい)',
  Math.abs(turnSmall.diff) < 0.005 && turnSmall.peakVel < 0.7, `diff=${turnSmall.diff} peak=${turnSmall.peakVel}`);
const turnLow = simTurn(Math.PI / 2, 0, 2);
check('旋回: 低速では機敏になる (上限が高速時より大きい)',
  turnLow.peakVel > turn90.peakVel * 1.2, `low=${turnLow.peakVel} high=${turn90.peakVel}`);
check('旋回: 低速の上限は +35% まで', turnLow.peakVel <= 2.6 * 1.35 + 1e-9, `peak=${turnLow.peakVel}`);

/* ================= 向きの合い具合による減速 ================= */
check('減速係数: 正面は 1', near(S('sailAlignmentFactor(0)'), 1, 1e-9));
check('減速係数: 正反対は 0.25', near(S('sailAlignmentFactor(Math.PI)'), 0.25, 1e-9));
const align90 = S('sailAlignmentFactor(Math.PI / 2)');
check('減速係数: 真横は約0.58', align90 > 0.5 && align90 < 0.65, String(align90));
check('減速係数: ずれが大きいほど小さい',
  S('sailAlignmentFactor(0.3)') > S('sailAlignmentFactor(1.0)') && S('sailAlignmentFactor(1.0)') > S('sailAlignmentFactor(2.0)'));

/* ================= 上陸補助の速度上限 ================= */
check('上陸補助: 補助半径の外では効かない', S('sailDockSpeedCap(30, 0, 1.6)') >= 30);
check('上陸補助: 距離3で真正面なら上限は 2.16', near(S('sailDockSpeedCap(3, 0, 1.6)'), 2.16, 1e-9));
check('上陸補助: 桟橋のすぐそばでは下限 1.6 で寄れる', near(S('sailDockSpeedCap(0.5, 0, 1.6)'), 1.6, 1e-9));
check('上陸補助: 真横を向いていたら効かない', S('sailDockSpeedCap(3, Math.PI / 2, 1.6)') >= 30);
check('上陸補助: 離れる向きでは効かない', S('sailDockSpeedCap(3, Math.PI, 1.6)') >= 30);
const capMid = S('sailDockSpeedCap(3, 0.9, 1.6)');
check('上陸補助: 斜め接近では部分的に効く (角度で滑らかに弱まる)', capMid > 2.16 && capMid < 30, String(capMid));
check('上陸補助: 近づくほど上限が下がる',
  S('sailDockSpeedCap(10, 0, 1.6)') > S('sailDockSpeedCap(5, 0, 1.6)') && S('sailDockSpeedCap(5, 0, 1.6)') > S('sailDockSpeedCap(2, 0, 1.6)'));

/* ================= 接岸シミュレーション (2D・島の押し出しつき) =================
   桟橋 (0,0)、島中心 (0,-13)・押し出し半径 11.6 (実ゲームの landRadius 10.5 + 余白 1.1)。
   旧モデル = 等速旋回 2.6 rad/s・目標速度は常に最高速・時定数 0.55/0.35。
   新モデル = 角速度モデル・向きの合い具合による減速・上陸補助の上限つき。 */
function simSteerStep(state, desired, useNew) {
  const maxSpeed = 10.5;
  let target = 0;
  if (useNew) {
    const sf = state.speed / maxSpeed;
    [state.heading, state.vel] = S(`sailTurnStep(${state.heading}, ${desired}, ${state.vel}, ${sf}, ${DT})`);
    target = maxSpeed * S(`sailAlignmentFactor(sailAngleDiff(${state.heading}, ${desired}))`);
    const dist = Math.hypot(state.x, state.z);
    const angle = Math.abs(S(`sailAngleDiff(${desired}, ${Math.atan2(-state.x, -state.z)})`));
    const cap = S(`sailDockSpeedCap(${dist}, ${angle}, 1.6)`);
    if (cap < target) target = cap;
  } else {
    state.heading = S(`sailTurnToward(${state.heading}, ${desired}, 2.6 * ${DT})`);
    target = maxSpeed;
  }
  const tau = useNew ? (target < state.speed ? 0.26 : 0.50) : 0.55;
  state.speed = S(`sailApproachSpeed(${state.speed}, ${target}, ${tau}, ${DT})`);
}
function simMove(state) {
  state.x += Math.sin(state.heading) * state.speed * DT;
  state.z += Math.cos(state.heading) * state.speed * DT;
  [state.x, state.z] = S(`sailPushOutOfCircles(${state.x}, ${state.z}, [{x:0, z:-13, r:10.5}], 1.1)`);
}
// シナリオA: 沖から桟橋へ滑り込み、確認範囲に入った時点で入力を離す
function simApproach(useNew) {
  const st = { x: 16, z: 16, heading: Math.atan2(-16, -16) + 0.6, vel: 0, speed: 0 };
  let released = false, entrySpeed = null, entryTime = null;
  for (let i = 0; i < 60 * 12; i++) {
    const dist = Math.hypot(st.x, st.z);
    if (entryTime === null && dist <= 7.5) { entryTime = i * DT; entrySpeed = st.speed; released = true; }
    if (!released) {
      simSteerStep(st, Math.atan2(-st.x, -st.z), useNew);
    } else {
      if (useNew) { st.heading += st.vel * DT; st.vel *= Math.exp(-DT / 0.06); }
      st.speed = S(`sailApproachSpeed(${st.speed}, 0, 0.35, ${DT})`);
    }
    simMove(st);
    if (released && st.speed < 0.05) break;
  }
  return { finalDist: Math.hypot(st.x, st.z), entrySpeed, entryTime };
}
const appNew = simApproach(true);
const appOld = simApproach(false);
check('接岸A: 新モデルは確認範囲 (7.5) に到達する', appNew.entryTime !== null && appNew.entryTime < 8, `entryTime=${appNew.entryTime}`);
check('接岸A: 新モデルは確認範囲へ穏やかな速さで入る (7未満)', appNew.entrySpeed !== null && appNew.entrySpeed < 7, `entrySpeed=${appNew.entrySpeed}`);
check('接岸A: 旧モデルより3以上遅い速さで入る (止まりやすい)', appNew.entrySpeed < appOld.entrySpeed - 3,
  `new=${appNew.entrySpeed} old=${appOld.entrySpeed}`);
check('接岸A: 入力なしで滑っても確認範囲内に止まる', appNew.finalDist <= 7.5, `finalDist=${appNew.finalDist}`);
check('接岸A: 到達が旧モデルの1.6倍以上遅くならない (補助で待たされない)',
  appNew.entryTime <= appOld.entryTime * 1.6, `new=${appNew.entryTime} old=${appOld.entryTime}`);
// シナリオB: 桟橋を通り過ぎて離れていく船が切り返す (行き過ぎの回復)
function simTurnBack(useNew) {
  const st = { x: 6, z: 8, heading: Math.atan2(6, 8), vel: 0, speed: 10.5 };
  let maxDist = Math.hypot(st.x, st.z), reentryTime = null;
  for (let i = 0; i < 60 * 10; i++) {
    simSteerStep(st, Math.atan2(-st.x, -st.z), useNew);
    simMove(st);
    const dist = Math.hypot(st.x, st.z);
    maxDist = Math.max(maxDist, dist);
    if (dist <= 7.5) { reentryTime = (i + 1) * DT; break; }
  }
  return { maxDist, reentryTime };
}
const backNew = simTurnBack(true);
const backOld = simTurnBack(false);
check('接岸B: 切り返しの行き過ぎ距離が旧モデルより小さい', backNew.maxDist < backOld.maxDist - 1.5,
  `new=${backNew.maxDist} old=${backOld.maxDist}`);
check('接岸B: 確認範囲へ戻るのが旧モデルより速い',
  backNew.reentryTime !== null && backOld.reentryTime !== null && backNew.reentryTime < backOld.reentryTime,
  `new=${backNew.reentryTime} old=${backOld.reentryTime}`);

/* ================= カメラ追従 ================= */
function simCamera(useNew, seconds) {
  let camYaw = 0, heading = 0;
  const turnRate = 2.6;
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    heading += turnRate * DT;
    camYaw = useNew
      ? S(`sailCamYawStep(${camYaw}, ${heading}, ${turnRate}, ${DT})`)
      : S(`sailTurnToward(${camYaw}, ${heading}, 1.9 * ${DT})`);
  }
  return Math.abs(S(`sailAngleDiff(${camYaw}, ${heading})`));
}
const camLagNew = simCamera(true, 1.0);
const camLagOld = simCamera(false, 1.0);
check('カメラ: 旋回中の遅れが旧来の等速追従より小さい', camLagNew < camLagOld, `new=${camLagNew} old=${camLagOld}`);
check('カメラ: 旋回中の遅れは 0.25 rad 未満 (船が中央付近に収まる)', camLagNew < 0.25, `lag=${camLagNew}`);
let camSettle = 0;
for (let i = 0; i < 120; i++) camSettle = S(`sailCamYawStep(${camSettle}, 1.2, 0, ${DT})`);
check('カメラ: 静止した船首へ滑らかに収束する', Math.abs(S(`sailAngleDiff(${camSettle}, 1.2)`)) < 0.01, `camYaw=${camSettle}`);

/* ================= 配線の静的チェック ================= */
const updateSailingSrc = sailing.slice(sailing.indexOf('function updateSailing('), sailing.indexOf('function sailUpdateHudLabel'));
check('配線: 操船がアナログ入力 (getJoystickVector) を読む', updateSailingSrc.includes('getJoystickVector'));
check('配線: 操船が新しい旋回モデルを使う', updateSailingSrc.includes('sailTurnStep('));
check('配線: 操船が上陸補助を使う', updateSailingSrc.includes('sailDockApproachCap('));
check('配線: カメラが新しい追従を使う', updateSailingSrc.includes('sailCamYawStep('));
check('配線: 旧来の等速カメラ追従は残っていない', !updateSailingSrc.includes('sailTurnToward(sailCamYaw'));
check('配線: main.ts がアナログベクトルを公開する', mainTs.includes('getJoystickVector = () => joyVec'));
check('配線: スティック移動でベクトルが更新される', mainTs.includes('joyVec.x = dx / MAX_RADIUS'));
check('配線: スティックを離すとベクトルが無効になる', mainTs.includes('joyVec.active = false'));
check('数値: 最高速の基準値は不変 (10.5)', S('SAIL_MAX_SPEED') === 10.5);
check('数値: 帆パーツの倍率は従来どおり掛かる', updateSailingSrc.includes('getShipSailSpeedMult'));

/* ================= カメラ構図: 船のすぐ後ろの追尾カメラ =================
   スライムもりもり3の航行画面をお手本に、船が画面下部に大きく映り、
   船越しに前方の海・島・岩礁が見える構図であることを投影計算で固定する。
   船の寸法は成長最大 (マスト高さ約2.85) とパーツ装着 (両舷の大砲) を想定。 */
const frame0 = S('sailCameraFrame(0, 0, 0)');
check('構図: カメラは船のすぐ後ろ (距離5.6・高さ2.9)',
  near(Math.hypot(frame0.x, frame0.z), 5.6, 1e-9) && frame0.y === 2.9 && frame0.z < 0,
  JSON.stringify(frame0));
check('構図: 注視点は船越しの前方 (前方4.2・高さ1.05)、FOVは55',
  near(frame0.lookZ, 4.2, 1e-9) && frame0.lookY === 1.05 && frame0.fov === 55, JSON.stringify(frame0));
check('構図: 旧構図 (距離12.5・高さ5.6) より大幅に近い・低い',
  S('SAIL_CAM_DIST') < 12.5 / 2 && S('SAIL_CAM_HEIGHT') < 5.6 * 0.6);
function projectToNdc(p, aspect) {
  // heading=0 のとき前方=+z。カメラと注視点はアスペクト比ごとの構図を使う
  const fr = S(`sailCameraFrame(0, 0, 0, ${aspect})`);
  const cam = [fr.x, fr.y, fr.z];
  const tgt = [fr.lookX, fr.lookY, fr.lookZ];
  let f = tgt.map((v, i) => v - cam[i]);
  const fl = Math.hypot(...f); f = f.map((v) => v / fl);
  let r = [-f[2], 0, f[0]];
  const rl = Math.hypot(...r); r = r.map((v) => v / rl);
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const d = p.map((v, i) => v - cam[i]);
  const z = d.reduce((s, v, i) => s + v * f[i], 0);
  const x = d.reduce((s, v, i) => s + v * r[i], 0);
  const y = d.reduce((s, v, i) => s + v * u[i], 0);
  const tanV = Math.tan((fr.fov * Math.PI / 180) / 2);
  return { x: x / (z * tanV * aspect), y: y / (z * tanV), z };
}
for (const [label, aspect] of [['PC 1280x800', 1280 / 800], ['スマホ横持ち 844x390', 844 / 390]]) {
  const shipPts = [];
  for (const x of [-0.72, 0.72]) for (const y of [0, 0.7, 1.5, 2.85]) for (const z of [-1.0, 1.45]) shipPts.push([x, y, z]);
  const proj = shipPts.map((p) => projectToNdc(p, aspect));
  const xs = proj.map((p) => p.x), ys = proj.map((p) => p.y);
  const mast = projectToNdc([0, 2.85, 0.15], aspect);
  const stern = projectToNdc([0, 0, -1.0], aspect);
  check(`構図(${label}): 成長最大・パーツ装着でも船が画面内に収まる`,
    Math.min(...xs) > -0.95 && Math.max(...xs) < 0.95 && Math.min(...ys) > -0.98 && Math.max(...ys) < 0.85,
    `x[${Math.min(...xs).toFixed(2)},${Math.max(...xs).toFixed(2)}] y[${Math.min(...ys).toFixed(2)},${Math.max(...ys).toFixed(2)}]`);
  check(`構図(${label}): 船が大きく映る (縦の占有が画面の5割超)`,
    (Math.max(...ys) - Math.min(...ys)) / 2 > 0.5, `span=${((Math.max(...ys) - Math.min(...ys)) / 2).toFixed(2)}`);
  check(`構図(${label}): 船尾は画面下部、マスト先端は上部寄りに収まる`,
    stern.y < -0.7 && mast.y > 0.1 && mast.y < 0.65, `stern=${stern.y.toFixed(2)} mast=${mast.y.toFixed(2)}`);
  const objLow = projectToNdc([0, 0, 25], aspect);
  const objHigh = projectToNdc([0, 3, 25], aspect);
  const horizon = projectToNdc([0, 0, 200], aspect);
  check(`構図(${label}): 前方の島・岩礁と水平線が見える (船越しの見通し)`,
    objLow.y > -0.2 && objHigh.y < 0.5 && horizon.y > -0.1 && horizon.y < 0.35,
    `obj25[${objLow.y.toFixed(2)},${objHigh.y.toFixed(2)}] horizon=${horizon.y.toFixed(2)}`);
}
const wideFrame = S('sailCameraFrame(0, 0, 0, 844 / 390)');
check('構図: 横に長い画面では注視点を上げてFOVを広げ、マストが上部HUDと重なりにくい',
  wideFrame.lookY === 1.95 && wideFrame.fov === 60
  && projectToNdc([0, 2.95, 0.15], 844 / 390).y < 0.3
  && projectToNdc([0, 0, -1.0], 844 / 390).y > -0.98,
  JSON.stringify(wideFrame));
check('配線: 航行更新が新しいカメラ構図を使う',
  updateSailingSrc.includes('sailCameraFrame(') && updateSailingSrc.includes('SAIL_CAM_POS_FOLLOW_RATE'));
check('配線: 出航時と海域ゲート通過時にカメラを構図へ即座に合わせる',
  sailing.includes('sailSnapCameraToFrame(); // 出航の最初の1フレームから')
  && sailing.includes('sailSnapCameraToFrame(); // 暗転の間にカメラも'));
check('配線: 旧来の遠いカメラ定数は残っていない',
  !sailing.includes('const camDist = 12.5, camHeight = 5.6'));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
