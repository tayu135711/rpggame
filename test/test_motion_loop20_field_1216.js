// モーション点検ループ20(フィールド系統)の回帰テスト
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
const sail = read('js/sailing.ts');
const s6 = read('js/maze-stage6.ts');
const css = read('css/style.css');

function extractFn(src, name) {
  const m = src.match(new RegExp('function ' + name + '[\\s\\S]*?\\n\\}'));
  return m ? m[0] : null;
}
function loadFn(src, name) {
  const fn = extractFn(src, name);
  return fn ? new Function(strip(fn) + '; return ' + name + ';')() : null;
}
function continuous(fn, from, to, maxStep) {
  let prev = fn(from);
  for (let t = from + 0.001; t <= to; t += 0.001) {
    const k = fn(t);
    if (Math.abs(k - prev) > maxStep) return false;
    prev = k;
  }
  return true;
}

// 1 サルベージの波予告は入りで濃さ0、到達時は従来どおり1(予告0.7秒不変)
{
  const op = loadFn(sail, 'sailSalvageWaveOpacity01');
  let ok = !!op;
  if (ok) {
    ok = op(0) === 0 && op(1) === 1
      && Math.abs(op(0.25) - (0.35 + 0.25 * 0.65)) < 1e-12 // 包絡明けは従来線
      && Math.abs(op(0.5) - (0.35 + 0.5 * 0.65)) < 1e-12
      && op(0.05) > 0 && op(0.05) < 0.35
      && continuous(op, 0, 1, 0.01);
  }
  check('1 波予告の入り包絡は連続で到達濃さ不変(数値)', ok
    && sail.includes('els.waveShape.style.opacity = String(sailSalvageWaveOpacity01(t));')
    && sail.includes('const SAIL_SALVAGE_WAVE_WARNING_SEC = 0.7;')
    && css.includes('.salvage-splash { opacity: 0; transition: opacity .18s ease-out; }'));
}

// 2 ロープ色は閾値の手前で寄り、帯の外と閾値以上は従来色
{
  const col = loadFn(sail, 'sailSalvageRopeColor');
  const parse = (s) => s.match(/\d+/g).map(Number);
  let ok = !!col;
  if (ok) {
    ok = col(0) === 'rgb(232,217,176)'      // #e8d9b0
      && col(0.5) === 'rgb(232,217,176)'
      && col(0.65) === 'rgb(245,158,11)'     // #f59e0b
      && col(0.8) === 'rgb(245,158,11)'
      && col(0.9) === 'rgb(240,91,87)'       // #f05b57
      && col(1) === 'rgb(240,91,87)';
    // 閾値をまたいでも跳ばない(1成分あたりの変化が小さい)
    let prev = parse(col(0));
    for (let r = 0.001; r <= 1; r += 0.001) {
      const cur = parse(col(r));
      for (let j = 0; j < 3; j++) if (Math.abs(cur[j] - prev[j]) > 2) ok = false;
      prev = cur;
    }
  }
  check('2 ロープ色は連続で閾値色は不変(数値)', ok
    && sail.includes("els.rope.setAttribute('stroke', sailSalvageRopeColor(tensionRatio));")
    && !sail.includes("const ropeColor = tensionRatio >= 0.9"));
}

// 3 取得包絡(漂流物・海のお宝・ステージ6食材)は両端で速度0の縮み
{
  const sailScale = loadFn(sail, 'sailPickupExitScale01');
  const s6Scale = loadFn(s6, 'stage6PlateFoodExitScale01');
  let ok = !!sailScale && !!s6Scale;
  if (ok) {
    for (const fn of [sailScale, s6Scale]) {
      ok = ok && fn(0) === 1 && fn(1) === 0 && fn(-1) === 1 && fn(2) === 0
        && Math.abs(fn(0.5) - 0.5) < 1e-12
        && continuous(fn, 0, 1, 0.01);
    }
  }
  check('3 取得包絡の縮みは連続(数値)', ok
    && sail.includes('const SAIL_PICKUP_EXIT_SEC = 0.4;')
    && sail.includes("state.exit01 = typeof state.enter01 === 'number' ? 1 - state.enter01 : 0;") // 漂流物: 即時消失しない(loop30: 入り途中でも大きさ不変)
    && sail.includes('st.exit01 = typeof st.enter01 === \'number\' ? 1 - st.enter01 : 0;') // お宝目印(loop26: 入り包絡の途中でも大きさが跳ばない位置から退場)
    && sail.includes('st.mesh.visible = true;')
    && !sail.includes('if (state.mesh) state.mesh.visible = false;')
    && s6.includes('const STAGE6_PLATE_FOOD_EXIT_SEC = 0.4;')
    && s6.includes('plate.foodExit01 = 0;')
    && !s6.includes('if (plate.foodMesh) plate.foodMesh.visible = false;'));
}

// 4 航行フォグは夜間視界の効きで寄り、端の距離は従来どおり
{
  const fog = loadFn(sail, 'sailSailingFogDistances');
  let ok = !!fog;
  if (ok) {
    const day = fog(0, 0), night = fog(1, 0), mid = fog(0.5, 0);
    ok = day[0] === 70 && day[1] === 300
      && night[0] === 95 && night[1] === 390
      && mid[0] > day[0] && mid[0] < night[0]
      && mid[1] > day[1] && mid[1] < night[1]
      && Math.abs(fog(1, 1)[0] - 95 * 0.75) < 1e-12   // 気配の狭まりは従来式
      && Math.abs(fog(0, 1)[1] - 300 * 0.7) < 1e-12
      && continuous((b) => fog(b, 0)[1], 0, 1, 0.1);
  }
  check('4 フォグ距離は連続で端は不変(数値)', ok
    && sail.includes('sailNightVisionBlend === null')
    // 2026/12/16 追随(loop42): 気配の効きにsmoothstep包絡
    // (sailPresenceVisual01)が掛かり両端の速度跳びが消えた(端の距離は不変)。
    && sail.includes('const [fogNear, fogFar] = sailSailingFogDistances(sailNightVisionBlend, sailPresenceVisual01(sailBigPresence));')
    && !sail.includes('islandScene.fog.near = (nightVision ? 95 : 70)'));
}

// 5 巨大生物の見た目の向きは反転でも跳ばず、十分な時間で目標へ一致
{
  const step = loadFn(sail, 'sailGiantDisplayHeadingStep');
  let ok = !!step;
  if (ok) {
    // 目標が真反対でも1フレーム(1/60秒)で跳ばない
    const one = step(0, Math.PI, 1 / 60);
    ok = one > 0 && one < 0.2
      // dt=0 では動かない(停止中に回らない)
      && step(1.2, -2.0, 0) === 1.2
      // 巻き戻し方向(最短回転)を選ぶ
      && step(3.0, -3.0, 1 / 60) > 3.0;
    // 3秒進めれば目標へほぼ一致(フレームレートによらない)
    for (const fps of [30, 60, 120]) {
      let h = 0;
      for (let i = 0; i < fps * 3; i++) h = step(h, 1.5, 1 / fps);
      if (Math.abs(h - 1.5) > 0.01) ok = false;
    }
  }
  check('5 巨大生物の表示向きは連続で収束(数値)', ok
    && (sail.match(/sailApplyGiantDisplayHeading\(st, dt\);/g) || []).length === 2
    && sail.includes('st.heading = Math.atan2(dx, dz);')); // 移動方向は従来どおり
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
