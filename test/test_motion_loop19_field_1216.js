// モーション点検ループ19(フィールド系統)の回帰テスト
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const { stripTypeScriptTypes } = require('node:module');
const strip = (src) => stripTypeScriptTypes(src);
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
let pass = 0, fail = 0;
function check(name, ok) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name); }
}
const s6 = read('js/maze-stage6.ts');
const s10 = read('js/maze-stage10.ts');
const s1416 = read('js/maze-stage14-16.ts');
const sail = read('js/sailing.ts');
const s7 = read('js/maze-stage7.ts');

function extractFn(src, name) {
  const m = src.match(new RegExp('function ' + name + '[\\s\\S]*?\\n\\}'));
  return m ? m[0] : null;
}
function loadFn(src, name) {
  const fn = extractFn(src, name);
  return fn ? new Function(strip(fn) + '; return ' + name + ';')() : null;
}

// 1 潮の警告脈動は振幅が寄る(周期・振幅上限・切替時刻不変)
{
  const scale = loadFn(s6, 'stage6TideWarnPulseScale');
  let ok = !!scale;
  if (ok) {
    // blend 0 では位相によらず等倍、blend 1 では従来の振幅
    for (const ms of [0, 100, 131, 262, 1000, 5000]) {
      if (scale(ms, 0) !== 1) ok = false;
      const expected = 1 + Math.sin(ms * 0.012) * 0.07;
      if (Math.abs(scale(ms, 1) - expected) > 1e-12) ok = false;
    }
    // blend を細かく動かしても跳ばない
    let prev = scale(131, 0);
    for (let b = 0.001; b <= 1; b += 0.001) {
      const k = scale(131, b);
      if (Math.abs(k - prev) > 0.001) ok = false;
      prev = k;
    }
    if (scale(131, -1) !== 1) ok = false;
  }
  check('1 潮の警告脈動の包絡は連続(数値)', ok
    && s6.includes('const pulseScale = stage6TideWarnPulseScale(envMs, stage6TideWarnBlend);')
    && s6.includes('stage6TideWarnBlend = 0;') // 入場時に初期化
    && !s6.includes('const pulseScale = st.warn ?'));
}

// 2 祭壇の解錠光輪は両端で濃さ0(長さ・広がり不変)
{
  const op = loadFn(s10, 'altarUnlockRingOpacity01');
  let ok = !!op;
  if (ok) {
    ok = op(0) === 0 && op(1) === 0 && op(-1) === 0 && op(2) === 0
      && Math.abs(op(0.15) - 0.93925) < 1e-12 // loop47: 尾包絡化で入り終わりは少し明るい
      && Math.abs(op(0.5) - 0.5) < 1e-12
      && op(0.075) > 0 && op(0.075) < op(0.15);
    let prev = op(0);
    for (let t = 0.001; t <= 1; t += 0.001) {
      const k = op(t);
      if (Math.abs(k - prev) > 0.01) ok = false;
      prev = k;
    }
  }
  check('2 解錠光輪の濃さは連続(数値、1.1秒不変)', ok
    && s10.includes('const ALTAR_UNLOCK_EFFECT_SECONDS = 1.1;')
    && s10.includes('e.mesh.scale.setScalar(altarUnlockRingScale01(p));') // loop47: 広がりも包絡
    && s10.includes('e.mesh.material.opacity = altarUnlockRingOpacity01(p) * 0.85;'));
}

// 3 航行の波紋(海・魚影)は周期の両端で濃さ0、山は従来どおり
{
  const op = loadFn(sail, 'sailRippleOpacity01');
  let ok = !!op;
  if (ok) {
    ok = op(0) === 0 && Math.abs(op(1)) < 1e-12 && Math.abs(op(0.999)) < 0.01
      && Math.abs(op(0.18) / 0.82 - 1) < 1e-12 // 山は従来の最大濃さ
      && op(0.09) > 0 && op(0.09) < op(0.18);
    // 巻き戻しをまたいでも跳ばない
    let prev = op(0);
    for (let t = 0.001; t <= 2; t += 0.001) {
      const k = op(t);
      if (Math.abs(k - prev) > 0.01) ok = false;
      prev = k;
    }
  }
  check('3 波紋の包絡は連続で山は不変(数値)', ok
    && sail.includes('rip.material.opacity = 0.24 * sailRippleOpacity01(frac) / 0.82;')
    && sail.includes('rip.material.opacity = 0.55 * sailRippleOpacity01(ph) / 0.82;')
    && sail.includes('const frac = (sailTime * 0.22 + rip.userData.phase) % 1;'));
}

// 4 トロッコの風粒子は周期の端で床下へ沈む(他の粒子と同じ作法)
{
  const fade = loadFn(s1416, 'particleEdgeFade');
  let ok = !!fade;
  if (ok) {
    // oy の最大 2.3 でも端では床下(0未満)、中盤は沈まない
    ok = 2.3 - (1 - fade(0)) * 2.4 < 0
      && 2.3 - (1 - fade(1)) * 2.4 < 0
      && fade(0.5) === 1;
  }
  check('4 風粒子の端の沈み込み(数値)', ok
    && s1416.includes('w.oy - (1 - particleEdgeFade(t)) * 2.4,')
    && s1416.includes('stage16WindPoints.material.opacity = flow * 0.55;'));
}

// 5 ステージ7の湯気は周期の両端で濃さ0、山は従来どおり
{
  const op = loadFn(s7, 'stage7SteamOpacity01');
  let ok = !!op;
  if (ok) {
    ok = op(0) === 0 && op(1) === 0
      && Math.abs(op(0.15) - 1) < 1e-12
      && op(0.075) > 0 && op(0.075) < 1;
    let prev = op(0);
    for (let t = 0.001; t <= 1; t += 0.001) {
      const k = op(t);
      if (Math.abs(k - prev) > 0.02) ok = false;
      prev = k;
    }
  }
  check('5 湯気の包絡は連続で山は不変(数値)', ok
    && s7.includes('p.mesh.material.opacity = stage7SteamOpacity01(phase) * (0.42 + strength * 0.35);'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
