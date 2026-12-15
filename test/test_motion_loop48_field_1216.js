// モーション点検ループ48(フィールド系統)の回帰テスト
// 対象: 癒しの泉モーションの腕の震えが窓の端で値ごと跳ぶ件、
// 金宝箱ショーケースの浮遊が最大速度で始まる件。
// いずれも演出長・振幅・周期・中央部/山の値は不変。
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
function loadFns(file, names) {
  const src = read(file);
  const parts = names.map((n) => extractFn(src, n));
  if (parts.some((p) => !p)) return null;
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(stripTypeScriptTypes(parts.join('\n'))
    + '\nthis.fns = { ' + names.join(', ') + ' };', ctx);
  return ctx.fns;
}
const slope = (f, x, h = 0.0005) => (f(x + h) - f(x - h)) / (2 * h);
const near = (a, b, eps = 1e-12) => Math.abs(a - b) < eps;

// 1 癒しの泉の腕の震え(抽出実行)
//   修正前: t=0.2で0→+0.0333rad、t=0.78で-0.0317rad→0へ値が跳んでいた
{
  const fns = loadFns('js/main.ts', ['springHealShimmer']);
  let ok = !!fns;
  if (ok) {
    const s = fns.springHealShimmer;
    const old = (t) => Math.sin(t * Math.PI * 12) * 0.035;
    ok = s(0.2) === 0 && s(0.78) === 0 && s(0) === 0 && s(1) === 0
      && Math.abs(s(0.200001)) < 1e-9 // 窓の入りで跳ばない(旧+0.0333)
      && Math.abs(s(0.779999)) < 1e-9 // 窓の出で跳ばない(旧-0.0317)
      && Math.abs(slope(s, 0.2005)) < 0.02 // 入りの速度ほぼ0(旧は値+0.0333の跳び)
      && Math.abs(slope(s, 0.7795)) < 0.02 // 出の速度ほぼ0(旧は値-0.0317の跳び)
      && near(s(0.28), old(0.28)) && near(s(0.49), old(0.49))
      && near(s(0.70), old(0.70)) // 中央部は従来値そのまま
      && near(Math.abs(s(11 / 24)), 0.035); // 山の振幅0.035は不変
  }
  const main = read('js/main.ts');
  check('1 泉の震えは窓の両端で跳ばない(1800ms・振幅・中央部不変)', ok
    && main.includes('const shimmer = springHealShimmer(t);')
    && main.includes('const duration = 1800;')
    && !main.includes('t > 0.2 && t < 0.78 ? Math.sin'));
}

// 2 金宝箱ショーケースの浮遊(抽出実行)
//   修正前: せり上がり終端(速度0)の直後に宝石0.273/秒・輪0.167/秒で
//   浮遊が始まり、速度が跳んでいた
{
  const fns = loadFns('js/maze-generate.ts',
    ['goldenChestFloatBob', 'goldenChestRingPulse']);
  let ok = !!fns;
  if (ok) {
    const bob = fns.goldenChestFloatBob;
    const ring = fns.goldenChestRingPulse;
    ok = bob(0) === 0 && bob(-100) === 0 && ring(0) === 0 && ring(-100) === 0
      && Math.abs(slope(bob, 0.5, 0.5)) * 1000 < 0.001 // 出だし速度ほぼ0/秒(旧0.273)
      && Math.abs(slope(ring, 0.5, 0.5)) * 1000 < 0.001 // 出だし速度ほぼ0/秒(旧0.167)
      && near(bob(330), Math.sin(1) * 0.09) // 包絡が等倍になる330ms以降は従来値
      && near(bob(330 * Math.PI / 2), 0.09) // 山の位置・振幅不変
      && near(bob(1160), Math.sin(1160 / 330) * 0.09) // 浮遊終端(2400-1240ms)も従来値
      && near(ring(300), Math.sin(1) * 0.05)
      && near(ring(300 * Math.PI / 2), 0.05);
  }
  const gen = read('js/maze-generate.ts');
  check('2 金宝箱の浮遊は静止から寄せる(2400ms・周期・振幅・報酬不変)', ok
    && gen.includes('const bob = goldenChestFloatBob(floatT);')
    && gen.includes('goldenChestRingPulse(floatT)')
    && gen.includes('const DURATION = 2400;')
    && !gen.includes('floatT > 0 ? Math.sin'));
}

// 3 過去ループの再発確認(loop47の祭壇光輪・チョコ川筋の包絡)
{
  const gen = read('js/maze-generate.ts');
  const s10 = read('js/maze-stage10.ts');
  check('3 loop47の包絡修正が残っている',
    gen.includes('chocoRiverStripeEdgeScale01(along, len)')
    && s10.includes('altarUnlockRingOpacity01(p) * 0.85'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
