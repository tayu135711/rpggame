// モーション点検ループ57(フィールド系統)の回帰テスト
// 対象:
// 1. ステージ7ポップコーンの粒が周期の頭で scale0.4 で二値出現
//    していた(最初の0.125秒だけ包絡、以降は従来式と完全一致)
// 2. ステージ1橋・ステージ5光の橋/門壁/光壁の scale.y 下限0.05で、
//    出現1フレーム目に高さ5%(壁2.5なら0.125)で二値出現していた
//    (下限0.001へ。包絡が0.05を超えた以降は従来どおり)
// 3. 謎の老人(ピエロ)の上下動 |sin| が接地で速度-0.132→+0.132と
//    跳んでいた(|sin|<0.25の間だけ包絡、山・周期は不変)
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
function loadFns(file, names, extra = '') {
  const src = read(file);
  const parts = names.map((n) => extractFn(src, n));
  if (parts.some((p) => !p)) return null;
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(stripTypeScriptTypes(extra + parts.join('\n'))
    + '\nthis.__fns = {' + names.join(',') + '};', ctx);
  return ctx.__fns;
}
const smooth = (p) => { const c = Math.max(0, Math.min(1, p)); return c * c * (3 - 2 * c); };

// 1 粒: 旧方式は開始0.4・1フレーム目0.408。新方式は開始0・
//   1フレーム目約0.02、0.125秒以降は旧方式と完全一致、単調増加。
{
  const fns = loadFns('js/maze-stage7.ts', ['stage7PopcornKernelIn01']);
  const oldK = (ph) => 0.4 + 0.6 * smooth(Math.min(1, ph / 0.25));
  let ok = !!fns && near(oldK(0), 0.4) && oldK(1 / 60) > 0.4;
  const f = fns && fns.stage7PopcornKernelIn01;
  ok = ok && near(f(0), 0) && f(1 / 60) < 0.03 && near(f(0.25), 1);
  for (const ph of [0.125, 0.2, 0.25, 1, 3.2]) ok = ok && near(f(ph), oldK(ph), 1e-12);
  let mono = true, prev = -Infinity;
  for (let ph = 0; ph <= 0.3; ph += 0.005) {
    const v = f(ph);
    if (v < prev - 1e-12) mono = false;
    prev = v;
  }
  ok = ok && mono;
  check('1 ポップコーン粒はほぼ0から出て、0.125秒以降と終端は従来どおり', ok);
  const s7 = read('js/maze-stage7.ts');
  check('1 周期4秒・弾ける3.2秒・飛行判定は不変',
    s7.includes('const STAGE7_POPCORN_PERIOD: number = 4;')
    && s7.includes('const STAGE7_POPCORN_POP_AT: number = 3.2;')
    && s7.includes('const kernelIn = stage7PopcornKernelIn01(ph);')
    && s7.includes('if (dist < 1.3 && stage7PopcornCooldown <= 0)'));
}

// 2 scale下限: 旧方式は1フレーム目(fe≈0.004)でも0.05に張り付き、
//   壁高2.5で0.125の二値出現。新方式はfeそのまま(壁高約0.010)、
//   fe>=0.05以降は旧方式と完全一致、終端1は不変。
{
  const fe1 = smooth((1 / 60) / 0.45);
  let ok = near(fe1, 0.0040136158105979775, 1e-12)
    && near(Math.max(0.05, fe1), 0.05)
    && near(2.5 * Math.max(0.05, fe1), 0.125)
    && near(2.5 * Math.max(0.001, fe1), 0.010034039526494943, 1e-12);
  for (const fe of [0.05, 0.2, 0.5, 1]) {
    ok = ok && near(Math.max(0.001, fe), Math.max(0.05, fe), 1e-12);
  }
  check('2 橋・壁はほぼ0の高さから出て、包絡明け以降と終端は従来どおり', ok);
  const s1 = read('js/maze-stage1.ts');
  const s5 = read('js/maze-stage5.ts');
  check('2 下限0.001が4か所+位置1か所にそろい、0.45秒・判定は不変',
    s1.includes('stage1BridgeGroup.scale.set(1, Math.max(0.001, fe), 1);')
    && s5.includes('gate.bridgeMesh.scale.set(1, Math.max(0.001, bridgeFade), 1);')
    && s5.includes('gate.handle.mesh.scale.y = Math.max(0.001, wallFade);')
    && s5.includes('wall.mesh.scale.y = Math.max(0.001, wallFade);')
    && s5.includes('wall.mesh.position.y = wall.mesh.userData.baseY * Math.max(0.001, wallFade);')
    && !s1.includes('Math.max(0.05, fe)')
    && !s5.includes('Math.max(0.05,')
    && s1.includes('const fadeStep = Math.max(0, dt) / 0.45;')
    && s5.includes('const step = Math.max(0, dt) / 0.45;'));
}

// 3 老人上下動: 旧方式は接地で速度-0.132→+0.132(跳び0.264)。
//   新方式は接地速度ほぼ0、|sin|>=0.25・山0.06・周期は従来一致。
{
  const fns = loadFns('js/maze-generate.ts', ['mysteryElderBobY']);
  const oldY = (t) => Math.abs(Math.sin(t * 2.2)) * 0.06;
  const h = 1e-6;
  const oldJump = (oldY(2 * h) - oldY(h)) / h - (oldY(-h) - oldY(-2 * h)) / h;
  let ok = !!fns && near(oldJump, 0.264, 1e-6);
  const f = fns && fns.mysteryElderBobY;
  const newJump = (f(2 * h) - f(h)) / h - (f(-h) - f(-2 * h)) / h;
  ok = ok && Math.abs(newJump) < 1e-6 && near(f(0), 0)
    && near(f(Math.PI / 4.4), 0.06, 1e-12);
  for (const t of [0.2, 0.5, 1, 2, 3.7]) {
    if (Math.abs(Math.sin(t * 2.2)) >= 0.25) ok = ok && near(f(t), oldY(t), 1e-12);
  }
  // 周期 pi/2.2 で一致し、値は常に旧方式以下・0以上
  for (let t = 0; t < 3; t += 0.01) {
    ok = ok && near(f(t + Math.PI / 2.2), f(t), 1e-12)
      && f(t) >= 0 && f(t) <= oldY(t) + 1e-12;
  }
  check('3 老人の接地速度跳びが消え、山・周期・中間値は従来どおり', ok);
  const gen = read('js/maze-generate.ts');
  check('3 退場フェード中は上下動で上書きしない条件は不変',
    gen.includes('if (elder.mesh && !elder.fading) elder.mesh.position.y = mysteryElderBobY(t0);'));
}

// ループ49〜56の再発確認(対策コードが残っていること)
{
  const gen = read('js/maze-generate.ts');
  const weather = read('js/weather-time.ts');
  const sailing = read('js/sailing.ts');
  const s6 = read('js/maze-stage6.ts');
  check('回帰 追加敵・宝箱・落とし穴の包絡(loop56)が残っている',
    gen.includes('enemySpawnRiseScale01') && gen.includes('chestSpawnRiseScale01')
    && gen.includes('pitfallHoleOpen01'));
  check('回帰 木の震え・金皿門発光・雲端包絡(loop55)が残っている',
    gen.includes('crackedSecretShakeRotZ')
    && s6.includes('stage6GoldGateGlow')
    && sailing.includes('sailCloudEdgeOpacity01'));
  check('回帰 雨の包み込み剰余方式(loop54)が残っている',
    weather.includes('rainWrapAroundCamera'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
