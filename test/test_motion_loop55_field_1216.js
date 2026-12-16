// モーション点検ループ55(フィールド系統)の回帰テスト
// 対象:
// 1. ひび割れ隠し「木」の震えが開始直後に回転0→約-0.054radへ
//    1フレームで跳んでいた(最初の0.1秒だけ入り包絡)
// 2. ステージ6金皿門の発光が距離に対して線形で、窓境界と遠端で
//    変化速度が0↔-0.125/単位距離と跳んでいた(表示だけ包絡化)
// 3. 航行の雲が海域の端で濃さ0.8・大きさ30〜44のまま二値で
//    消えて反対側に現れていた(端の手前40で濃さ包絡)
// いずれも演出長・終端値・判定・報酬・速度は不変。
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

// 1 木の震え: 旧方式プローブ 開始1フレーム目(shakeT=0.6-1/60)で
//   約-0.0568rad。新方式は開始0、開始0.1秒以降(shakeT<=0.5)は
//   旧方式と完全一致、終端0、振幅は従来上限0.06以内。
{
  const f = loadFn('js/maze-generate.ts', 'crackedSecretShakeRotZ');
  const oldShake = (t) => Math.sin(t * 40) * 0.06 * (t / 0.6);
  let ok = !!f && Math.abs(oldShake(0.6 - 1 / 60)) > 0.05;
  ok = ok && near(f(0.6), 0) && near(f(0), 0);
  // 開始直後の1フレーム目は旧の1/10未満(跳び解消)
  ok = ok && Math.abs(f(0.6 - 1 / 60)) < Math.abs(oldShake(0.6 - 1 / 60)) / 10;
  // 開始0.1秒以降は従来値そのまま(演出の大部分は不変)
  for (const t of [0.5, 0.45, 0.3, 0.15, 0.05, 0.01]) {
    ok = ok && near(f(t), oldShake(t), 1e-12);
  }
  // 振幅上限と単調な包絡(開始から0.1秒で包絡1)
  let maxAbs = 0;
  for (let t = 0; t <= 0.6; t += 0.001) maxAbs = Math.max(maxAbs, Math.abs(f(t)));
  ok = ok && maxAbs <= 0.06;
  check('1 木の震えは開始で跳ばず、0.1秒以降と終端は従来どおり', ok);
  const src = read('js/maze-generate.ts');
  check('1 震えの長さ0.6秒・開始条件・開封判定は不変',
    src.includes("if (secret.kind === 'tree') secret.shakeT = 0.6;")
    && src.includes('secret.mesh.rotation.z = crackedSecretShakeRotZ(secret.shakeT);')
    && src.includes('if (secret.shakeT <= 0)'));
}

// 2 金皿門の発光: 旧方式は境界で傾き0↔-0.125。新方式は両端で
//   傾きほぼ0、両端値1.2/0.35・中間値0.775は不変、単調減少。
{
  const f = loadFn('js/maze-stage6.ts', 'stage6GoldGateGlow',
    'const STAGE6_GOLD_GATE_WINDOW = 3.2;\n');
  const W = 3.2;
  const oldGlow = (d) => d <= W ? 1.2 : d >= 10 ? 0.35
    : 1.2 - ((d - W) / (10 - W)) * 0.85;
  const slope = (g, d) => (g(d + 0.001) - g(d - 0.001)) / 0.002;
  let ok = !!f && near(slope(oldGlow, 6.6), -0.125, 1e-6)
    && near(slope(oldGlow, W - 0.01), 0, 1e-9);
  ok = ok && near(f(0), 1.2) && near(f(W), 1.2) && near(f(10), 0.35)
    && near(f(20), 0.35) && near(f((W + 10) / 2), 0.775, 1e-12);
  // 両端の傾きはほぼ0(速度の跳び解消)、中間では旧より緩やかに入る
  ok = ok && Math.abs(slope(f, W + 0.001)) < 0.001
    && Math.abs(slope(f, 10 - 0.001)) < 0.001;
  let mono = true, prev = Infinity;
  for (let d = 0; d <= 12; d += 0.1) {
    const v = f(d);
    if (v > prev + 1e-12) mono = false;
    prev = v;
  }
  ok = ok && mono;
  check('2 金皿門の発光は両端で速度が跳ばず、両端・中間値は不変', ok);
  const src = read('js/maze-stage6.ts');
  check('2 門の窓3.2・開閉判定は不変(表示だけ包絡化)',
    src.includes('const STAGE6_GOLD_GATE_WINDOW = 3.2;')
    && src.includes('stage6GoldGatePanel.material.emissiveIntensity = stage6GoldGateGlow(dist);')
    && src.includes('stage6GoldPlateInWindow(gold.s, stage6GoldGateS, loop.total)'));
}

// 3 雲の端包絡: 旧方式は巻き戻し(dx=850)の前後とも濃さ0.8。
//   新方式は端(±425)で0、端から40内側(±385)以遠は1(濃さ0.8)、
//   巻き戻し前後で濃さが連続する。
{
  const f = loadFn('js/sailing.ts', 'sailCloudEdgeOpacity01');
  const R = 365, edge = R + 60;
  let ok = !!f && near(f(edge, R), 0) && near(f(-edge, R), 0)
    && near(f(edge - 40, R), 1) && near(f(-(edge - 40), R), 1)
    && near(f(0, R), 1) && near(f(123, R), 1);
  // 中間(端から20)では包絡0.5
  ok = ok && near(f(edge - 20, R), 0.5, 1e-12);
  // 巻き戻し前後: +edge直前と -edge直後で濃さがほぼ同じ(跳ばない)
  ok = ok && near(f(edge - 0.01, R), f(-edge + 0.01, R), 1e-6)
    && f(edge - 0.01, R) < 0.001;
  // 端へ近づくほど単調に薄れる
  let mono = true, prev = Infinity;
  for (let x = edge - 40; x <= edge; x += 1) {
    const v = f(x, R);
    if (v > prev + 1e-12) mono = false;
    prev = v;
  }
  ok = ok && mono;
  check('3 雲は端で濃さ0まで薄れて回り、中央部は従来どおり', ok);
  const src = read('js/sailing.ts');
  check('3 雲の速さ・回る位置・中央部の濃さ0.8は不変',
    src.includes('cloud.position.x += (cloud.userData.drift || 0.5) * dt;')
    && src.includes('if (cloud.position.x > area.cx + area.radius + 60) cloud.position.x -= (area.radius + 60) * 2;')
    && src.includes('cloud.material.opacity = 0.8 * sailCloudEdgeOpacity01(cloud.position.x - area.cx, area.radius);')
    && src.includes('opacity: 0.8, depthWrite: false'));
}

// ループ49〜54の再発確認(対策コードが残っていること)
{
  const gen = read('js/maze-generate.ts');
  const main = read('js/main.ts');
  const weather = read('js/weather-time.ts');
  const s11 = read('js/maze-stage11.ts');
  const s14 = read('js/maze-stage14-16.ts');
  check('回帰 ボス会話の壁/霧blend(loop49)が残っている',
    main.includes('ループ49'));
  check('回帰 雨の包み込み剰余方式(loop54)が残っている',
    weather.includes('rainWrapAroundCamera'));
  check('回帰 亡霊マーカー倍率(loop54)が残っている',
    s11.includes('loop54') && gen.includes('alertFadeMul01'));
  check('回帰 祠光の参照破棄(loop54)が残っている',
    gen.includes('loop54: 本殿の光アニメ参照を場面切替で捨てる'));
  check('回帰 開封きらめき場面残留対策(loop53)が残っている',
    gen.includes('clearChestAnimations(); // loop53'));
  check('回帰 樽傾き包絡(loop52)が残っている',
    s14.includes('ship101WashupTiltRad(w.appearT); // loop52'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
