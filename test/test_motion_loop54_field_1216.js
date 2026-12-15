// モーション点検ループ54(フィールド系統)の回帰テスト
// 対象:
// 1. 雨粒の包み込みが1回分だけで、カメラの大跳び(ワープ等)後に
//    雨が範囲外に残って欠けていた(剰余で包み込む)
// 2. ステージ11亡霊の「！」マーカー濃さが毎フレーム上書きされ、
//    本体フェード中も全濃度で二値出現していた(倍率を掛け合わせる)
// 3. 祠本殿の光アニメ参照が場面切替後も残り、重ね呼びで点光源が
//    積み重なって明るさが倍化していた
// いずれも演出長・終端値・判定・報酬は不変。
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.join(__dirname, '..');
const { stripTypeScriptTypes } = require('node:module');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
function check(name, ok) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name); }
}
const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;
function extractFn(src, name) {
  const i = src.indexOf('function ' + name + '(');
  if (i < 0) return null;
  let j = src.indexOf('{\n', i), d = 0, k = j;
  for (; k < src.length; k++) {
    if (src[k] === '{') d++;
    else if (src[k] === '}') { d--; if (!d) break; }
  }
  return src.slice(i, k + 1);
}
function loadFn(file, name, extra = '') {
  const src = extractFn(read(file), name);
  if (!src) return null;
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(stripTypeScriptTypes(extra + src) + `\nthis.__fn = ${name};`, ctx);
  return ctx.__fn;
}

// 1 雨の包み込み: 大跳びでも1フレームで範囲内へ。範囲内は不変、
//   旧方式プローブ: x=0,cx=60 は1回包んでも34で範囲[43,77]の外
{
  const f = loadFn('js/weather-time.ts', 'rainWrapAroundCamera');
  const AREA = 34, half = AREA / 2;
  const oldWrap = (x, cx) => { if (x < cx - half) x += AREA; if (x > cx + half) x -= AREA; return x; };
  let ok = !!f && oldWrap(0, 60) === 34 && oldWrap(0, 60) < 60 - half;
  for (const cx of [-120, -60, 0, 60, 200]) {
    for (const x of [-200, -57, 0, 33.9, 200]) {
      const v = f(x, cx, AREA);
      ok = ok && v >= cx - half && v < cx + half;
      // 包み込みは AREA の整数倍だけずらす(雨粒の相対配置は不変)
      ok = ok && near(Math.abs((x - v) / AREA) % 1, 0, 1e-9);
    }
  }
  ok = ok && near(f(5, 0, AREA), 5) && near(f(-16.9, 0, AREA), -16.9)
    && near(f(17.1, 0, AREA), -16.9);
  check('1 雨粒は大跳び後も1回で範囲内(範囲内・相対配置は不変)', ok);
  const src = read('js/weather-time.ts');
  check('1 落下速度・範囲・個数は不変',
    src.includes('const RAIN_AREA = 34;') && src.includes('const RAIN_FALL_SPEED = 14;')
    && src.includes('const RAIN_DROP_COUNT = 500;')
    && src.includes('x = rainWrapAroundCamera(x, cx, RAIN_AREA);')
    && src.includes('z = rainWrapAroundCamera(z, cz, RAIN_AREA);'));
}

// 2 マーカー倍率: 本体フェード倍率0では出ず、倍率1では従来どおり。
//   旧方式プローブ: 本体濃さ0でも alertFade01=1 で opacity=1
{
  const f = loadFn('js/maze-generate.ts', 'updateAlertMarkerFade',
    'const ALERT_MARKER_FADE_SEC = 0.18;\n');
  const mk = (mul) => ({
    visible: true,
    userData: mul === undefined ? {} : { alertFadeMul01: mul },
    material: { opacity: 1 },
  });
  let ok = !!f;
  const m0 = mk(0); f(m0, true, 0.016);
  ok = ok && m0.visible === false && m0.material.opacity === 0;
  const mHalf = mk(0.5); f(mHalf, true, 0.016);
  ok = ok && mHalf.visible === true && near(mHalf.material.opacity, 0.5);
  const m1 = mk(undefined); f(m1, true, 0.016);
  ok = ok && m1.visible === true && near(m1.material.opacity, 1);
  // 出し入れ包絡そのものは従来どおり(0.18秒で寄る)
  const mIn = mk(undefined); mIn.visible = false; mIn.material.opacity = 0;
  f(mIn, true, 0.09);
  ok = ok && near(mIn.material.opacity, 0.5);
  check('2 マーカー濃さに本体フェード倍率が掛かる(未設定は従来どおり)', ok);
  const s11 = read('js/maze-stage11.ts');
  check('2 亡霊出現直後は倍率0、フェードと同期し完了で1(0.8秒不変)',
    s11.includes('mesh.userData.chaseMarker.userData.alertFadeMul01 = 0;')
    && s11.includes('if (marker) marker.userData.alertFadeMul01 = k;')
    && s11.includes('if (marker) marker.userData.alertFadeMul01 = 1;')
    && s11.includes('stage11GhostFadeIn = { mesh, t: 0, duration: 0.8,'));
}

// 3 祠本殿: 場面切替でアニメ参照を捨て、重ね呼びでは光源を増やさない
{
  const gen = read('js/maze-generate.ts');
  check('3 場面切替で光アニメ参照を捨てる',
    gen.includes('shrineShineAnim = null;'));
  check('3 重ね呼びは無効化し光源を1つだけ持つ(0.6秒・終端は不変)',
    gen.includes('if (window.shrineHonden.userData.shineLight) return;')
    && gen.includes('window.shrineHonden.userData.shineLight = light;')
    && gen.includes('const SHRINE_SHINE_SEC = 0.6;')
    && gen.includes('shrineShineAnim.light.intensity = 1.5 * k;'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
