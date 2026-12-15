// モーション点検ループ42(フィールド系統)の回帰テスト
// 対象: 線形フェードの包絡漏れ4系統(ステージ7湯気噴き出し/炭の煙の
// 入り、赤いゲート出現の土煙、天候ホタル/夜の釣り場の夜フェード、
// 航行の気配ベール/雲/霧)。いずれも演出長・終端値・中間値は不変で、
// 両端の速度だけ0にする。文字列固定は適用箇所と長さの確認のためで、
// 数値の正しさは下の抽出プローブで見る。
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.join(__dirname, '..');
const { stripTypeScriptTypes } = require('node:module');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
let pass = 0, fail = 0;
function check(name, ok) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name); }
}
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
function loadFn(file, name) {
  const src = extractFn(read(file), name);
  if (!src) return null;
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(stripTypeScriptTypes(src) + '\nthis.fn = ' + name + ';', ctx);
  return ctx.fn;
}
const smooth = (t) => t * t * (3 - 2 * t);
const eps = 1e-4;

// 1 ステージ7 湯気噴き出し・炭の煙の入り包絡(抽出実行)
//   修正前: 濃さ速度が入り終わりで +2.90→-0.55/秒(煙+2.77→-0.45)へ跳んだ
{
  const f = loadFn('js/maze-stage7.ts', 'stage7PuffIn01');
  let ok = !!f;
  if (ok) {
    ok = f(0) === 0 && f(0.075) === 0.5 && f(0.15) === 1 && f(1.1) === 1
      && Math.abs(f(0.0375) - smooth(0.25)) < 1e-12 && f(0.0375) < 0.25
      && f(0.15 * eps) / (0.15 * eps) < 0.01
      && (1 - f(0.15 * (1 - eps))) / (0.15 * eps) < 0.01
      && f(-0.08) === 0;
    // 濃さの終端: 入り終わり・寿命終端は従来どおり
    const burstOpacity = (t) => Math.max(0, 0.6 - t * 0.55) * f(t);
    ok = ok && Math.abs(burstOpacity(0.15) - (0.6 - 0.15 * 0.55)) < 1e-12
      && burstOpacity(0) === 0 && burstOpacity(1.1) === 0;
  }
  check('1 湯気/煙入り包絡(0/0.075/0.15秒=0/0.5/1・両端速度ほぼ0)', ok);
  const s7 = read('js/maze-stage7.ts');
  check('1b 適用箇所と寿命・終端式が不変(1.1/1.3秒)',
    s7.includes('const burstIn = stage7PuffIn01(s.t);')
    && s7.includes('const smokeIn = stage7PuffIn01(s.t);')
    && s7.includes('Math.max(0, 0.6 - s.t * 0.55) * burstIn')
    && s7.includes('Math.max(0, 0.55 - s.t * 0.45) * smokeIn')
    && s7.includes('if (s.t > 1.1)') && s7.includes('if (s.t > 1.3)'));
}

// 2 赤いゲート出現の土煙包絡(抽出実行)
//   修正前: 広がり・大きさ・濃さが線形で開始/除去時に速度が跳んだ
{
  const f = loadFn('js/maze-generate.ts', 'bossGateDust01');
  let ok = !!f;
  if (ok) {
    ok = f(0) === 0 && f(0.5) === 0.5 && f(1) === 1
      && Math.abs(f(0.25) - smooth(0.25)) < 1e-12
      && f(eps) / eps < 0.001 && (1 - f(1 - eps)) / eps < 0.001
      && f(-1) === 0 && f(2) === 1;
    // 終端値: 濃さ0.39→0.05・大きさ係数0.55→1.7は従来どおり
    ok = ok && Math.abs((0.34 * (1 - f(0)) + 0.05) - 0.39) < 1e-12
      && Math.abs((0.34 * (1 - f(1)) + 0.05) - 0.05) < 1e-12
      && Math.abs((0.55 + f(1) * 1.15) - 1.7) < 1e-12;
  }
  check('2 ゲート土煙包絡(両端0/1・中間0.5・両端速度ほぼ0)', ok);
  const gen = read('js/maze-generate.ts');
  check('2b 適用箇所と出現時間・終端式が不変(2400ms)',
    gen.includes('const dustP = bossGateDust01(progress);')
    && gen.includes('puff.material.opacity = 0.34 * (1 - dustP) + 0.05;')
    && gen.includes('const duration = gate.appearDurationMs || 2400;'));
}

// 3 天候ホタル・夜の釣り場の夜フェード包絡(抽出実行)
//   修正前: 表示切替nightFactor0.05で濃さ0.09が二値出現し、
//   満ち切る0.5で濃さ速度が急に0になっていた
{
  const f = loadFn('js/weather-time.ts', 'nightFade01');
  let ok = !!f;
  if (ok) {
    ok = f(0) === 0 && f(0.25) === 0.5 && f(0.5) === 1 && f(1) === 1
      && Math.abs(f(0.05) - smooth(0.1)) < 1e-12 && 0.9 * f(0.05) < 0.03
      && f(0.5 * eps) / (0.5 * eps) < 0.01
      && (1 - f(0.5 * (1 - eps))) / (0.5 * eps) < 0.01
      && f(-1) === 0;
  }
  check('3 夜フェード包絡(0/0.25/0.5=0/0.5/1・切替時の跳び0.09→0.025)', ok);
  const w = read('js/weather-time.ts');
  check('3b 適用箇所と表示条件・終端濃さが不変',
    w.includes('* nightFade01(nightFactor)')
    && w.includes('0.9 * nightFade01(nightFactor)')
    && w.includes('islandFireflies.visible = nightFactor > 0.05;')
    && w.includes('nightFishingSpotMarker.visible = nightFactor > 0.05;'));
}

// 4 航行の気配見た目包絡(抽出実行)
//   修正前: 気配が一定速度で寄るためベール濃さ速度が0.28/秒→0へ跳んだ
{
  const f = loadFn('js/sailing.ts', 'sailPresenceVisual01');
  let ok = !!f;
  if (ok) {
    ok = f(0) === 0 && f(0.5) === 0.5 && f(1) === 1
      && Math.abs(f(0.25) - smooth(0.25)) < 1e-12
      && f(eps) / eps < 0.001 && (1 - f(1 - eps)) / eps < 0.001
      && f(-1) === 0 && f(2) === 1;
  }
  check('4 気配見た目包絡(両端0/1・中間0.5・両端速度ほぼ0)', ok);
  const s = read('js/sailing.ts');
  check('4b ベール/雲/霧へ適用し、寄る速度・波の見た目は不変',
    s.includes('Math.round(sailPresenceVisual01(sailBigPresence) * 40) / 100')
    && s.includes('const p = sailPresenceVisual01(sailBigPresence);')
    && s.includes('sailSailingFogDistances(sailNightVisionBlend, sailPresenceVisual01(sailBigPresence))')
    && s.includes('const step = dt * 0.7;')
    && s.includes('sailPresenceLook(SAIL_SEA_LOOKS[sailCurrentAreaId] || SAIL_SEA_LOOKS[1]!, sailBigPresence)'));
}

// 5 過去ループの再発確認(loop40/41包絡が残っている)
{
  const gen = read('js/maze-generate.ts');
  const s11 = read('js/maze-stage11.ts');
  check('5 亡霊・金箱ショーケース包絡(loop40/41)が残っている',
    s11.includes('stage11GhostFade01(f.t)')
    && gen.includes('const fadeIn = smooth01(elapsed / 220)'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
