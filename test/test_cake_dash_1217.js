/*
  バースデーケーキ王の目の間隔 + ダッシュのかくかく対策 (2026/12/17)
  ・ケーキ王(Mintチーズケーキ素材姿)の目が±0.2w・頬が±0.33wと離れすぎ、
    頬が体の外へはみ出していた → 目±0.14w・頬±0.26w。
  ・ダッシュ倍率が1.0↔1.45へ1フレームで跳んでいた → なめらかに寄せる
    (定常1.45・スタミナ判定は不変)。ゆれ弱/reduced-motionではさらに緩やか。
  ・スライム/ゴーレム/おばけ型の歩行位相が実時間基準でダッシュに追随せず、
    主人公(Blocky)の歩行クリップも常に1倍で足が滑っていた →
    実変位・実速度基準にする(通常速度4.8m/sでは従来と一致)。
  実行方法: node test/test_cake_dash_1217.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');
const root = path.join(__dirname, '..');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

/* ---------- ケーキ王の目・頬の位置 ---------- */
console.log('\nケーキ王の顔:');
{
  const src = fs.readFileSync(path.join(root, 'js/models-mint-monsters.ts'), 'utf8');
  const seg = src.slice(src.indexOf("key === 'cheesecake'"), src.indexOf("key === 'croissant'"));
  const eye = seg.match(/makeMintEye\(0\.105\), side \* w \* ([\d.]+)/);
  const cheek = seg.match(/makeMintCheek\(0\.07\), side \* w \* ([\d.]+)/);
  check('目の横位置が寄っている(±0.14w)', !!eye && Math.abs(parseFloat(eye[1]) - 0.14) < 1e-9, seg.slice(0, 200));
  check('頬が体の内側にある(±0.26w)', !!cheek && Math.abs(parseFloat(cheek[1]) - 0.26) < 1e-9);
  check('目の大きさ・高さは不変', seg.includes('makeMintEye(0.105)') && seg.includes('h * 0.58'));
}

/* ---------- ダッシュ倍率のなめらかさ ---------- */
console.log('\nダッシュ倍率:');
function makeDash(extra) {
  const src = fs.readFileSync(path.join(root, 'js/config.ts'), 'utf8').replace(/\r\n/g, '\n');
  const a = src.indexOf('const DASH_STAMINA_MAX');
  const b = src.indexOf('window.updateDashStamina = updateDashStamina;');
  const code = transformSync('config-dash.ts', src.slice(a, b)).code;
  const ctx = {
    document: { getElementById: () => null, querySelectorAll: () => [] },
    window: { triggerDashExhaustion: () => {}, ...(extra || {}) },
  };
  if (extra && extra.__reduced) ctx.matchMedia = () => ({ matches: true });
  vm.createContext(ctx);
  vm.runInContext(code + '\nthis.mult = dashSpeedMultiplier; this.update = updateDashStamina;', ctx);
  return ctx;
}
{
  const dt = 1 / 60;
  const d = makeDash();
  let prev = d.mult(dt, false);
  let maxStep = 0;
  for (let i = 0; i < 60; i++) { const m = d.mult(dt, true); maxStep = Math.max(maxStep, Math.abs(m - prev)); prev = m; }
  check('ダッシュ開始で倍率が1フレームで跳ばない(旧: 0.45跳び)', maxStep < 0.12, `maxStep=${maxStep.toFixed(3)}`);
  check('1秒ダッシュで定常1.45へ到達する', Math.abs(prev - 1.45) < 1e-9, `mult=${prev}`);
  let maxDown = 0;
  for (let i = 0; i < 60; i++) { const m = d.mult(dt, false); maxDown = Math.max(maxDown, Math.abs(m - prev)); prev = m; }
  check('ダッシュ終了・息切れでも倍率が跳ばない', maxDown < 0.12, `maxDown=${maxDown.toFixed(3)}`);
  check('終了後は1.0へ戻る', Math.abs(prev - 1) < 1e-9, `mult=${prev}`);
  // 30fpsでも同じ時間で寄る(フレームレート依存でない)
  const d30 = makeDash(); let m30 = 1;
  for (let i = 0; i < 15; i++) m30 = d30.mult(1 / 30, true);
  const d60 = makeDash(); let m60 = 1;
  for (let i = 0; i < 30; i++) m60 = d60.mult(1 / 60, true);
  check('0.5秒後の倍率が30fps/60fpsでほぼ同じ', Math.abs(m30 - m60) < 0.01, `30fps=${m30.toFixed(3)} 60fps=${m60.toFixed(3)}`);
  // reduced-motion / ゆれ弱ではさらに緩やか
  const dr = makeDash({ __reduced: true }); let mr = 1;
  for (let i = 0; i < 6; i++) mr = dr.mult(dt, true);
  const dn = makeDash(); let mn = 1;
  for (let i = 0; i < 6; i++) mn = dn.mult(dt, true);
  check('reduced-motionでは加速が緩やか', mr < mn && mr > 1, `reduced=${mr.toFixed(3)} normal=${mn.toFixed(3)}`);
  const dw = makeDash({ getScreenShakeScale: () => 0 }); let mw = 1;
  for (let i = 0; i < 6; i++) mw = dw.mult(dt, true);
  check('画面のゆれオフでも加速が緩やか', mw < mn && mw > 1, `shakeOff=${mw.toFixed(3)} normal=${mn.toFixed(3)}`);
  // スタミナ判定は従来どおり(短いダッシュは途切れない)
  const ds = makeDash(); let n = 0;
  for (let i = 0; i < 90; i++) if (ds.update(dt, true, true)) n++;
  check('スタミナ判定は不変(1.5秒ダッシュ成立)', n === 90, `成立 ${n}/90`);
  // 配線: フィールドと島の両方で使う
  const main = fs.readFileSync(path.join(root, 'js/main.ts'), 'utf8');
  const island = fs.readFileSync(path.join(root, 'js/island-stage.ts'), 'utf8');
  check('フィールド移動がなめらか倍率を使う', main.includes('window.dashSpeedMultiplier(dt, isDashing)'));
  check('島移動がなめらか倍率を使う', island.includes('window.dashSpeedMultiplier(dt, isDashing)'));
}

/* ---------- 歩行位相・クリップ速度の実速度追随 ---------- */
console.log('\n歩行の実速度追随:');
{
  const src = fs.readFileSync(path.join(root, 'js/models-trainer.ts'), 'utf8');
  const a = src.indexOf('function heroWalkPhaseStep');
  const b = src.indexOf('function updateSlimeHeroWalk');
  const code = transformSync('phase.ts', src.slice(a, b)).code;
  const ctx = {}; vm.createContext(ctx);
  vm.runInContext(code + '\nthis.step = heroWalkPhaseStep;', ctx);
  const dt = 1 / 60;
  const walk = ctx.step({ _walkDisp: 4.8 * dt }, dt, 10);
  check('通常速度4.8m/sでは従来のdt*10と一致', Math.abs(walk - dt * 10) < 1e-9, `step=${walk}`);
  const dash = ctx.step({ _walkDisp: 4.8 * 1.45 * dt }, dt, 10);
  check('ダッシュでは位相も1.45倍速く進む', Math.abs(dash - dt * 10 * 1.45) < 1e-9, `step=${dash}`);
  const none = ctx.step({}, dt, 10);
  check('変位が取れない場面は従来どおりdt基準', Math.abs(none - dt * 10) < 1e-9);
  check('スライム/ゴーレム/おばけ型すべて実変位基準',
    (src.match(/heroWalkPhaseStep\(u, dt,/g) || []).length === 3);
  check('主人公クリップ再生速度が実速度へ寄る配線がある',
    src.includes('bu.blockyCurrent.timeScale = nextScale') && src.includes('actualSpeed / 4.8'));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
