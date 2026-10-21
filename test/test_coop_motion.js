/*
  総攻撃(連携攻撃)の動きの滑らかさのテスト (2026/10/16 追加)
  動きの計算(computeCoopAllyPose / computeCoopCamera)は副作用のない関数なので、60fpsで全フレームを取り出して、
  場面の継ぎ目で「静止から一気に最大速度へ跳ねる」「向きが1フレームで飛ぶ」が無いことを数値で確かめる。
  実測(改善前→改善後)の例: 集結の開始 5200ms の味方の位置 11.0→1.3、回転 13.6→0.9、カメラ 12.9→1.4(単位/秒)。
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'battle-coop.ts'), 'utf8').replace(/\r\n/g, '\n');
const a = src.indexOf('const COOP_DURATION_MS');
const b = src.indexOf('window.computeCoopAllyPose');
const ctx = {};
vm.createContext(ctx);
vm.runInContext(transformSync('coop.ts', src.slice(a, b)).code + '\nthis.api = { computeCoopAllyPose, computeCoopCamera, COOP_PHASE, COOP_DURATION_MS, coopStrikeStart, COOP_STRIKE_DURATION, COOP_STRIKE_IMPACT_AT };', ctx);
const api = ctx.api;

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

const DT = 1000 / 60;
const wrap = (d) => { while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
const BASE = [{ x: -1.2, z: 3.2 }, { x: 1.2, z: 3.2 }, { x: 0, z: 4.1 }];
const allyCtx = (el, i) => ({ cx: 0, cz: -2.2, pullback: 0, element: el, i, n: 3, baseX: BASE[i].x, baseZ: BASE[i].z, baseScale: 1 });
const pose = (el, i) => (t) => api.computeCoopAllyPose(allyCtx(el, i), t);
const cam = (el, pb) => (t) => api.computeCoopCamera({ cx: 0, cz: -2.2, pullback: pb, element: el }, t);

/** 区間内で、1フレームのあいだに起きる「速度の変化」の最大値(単位/秒)。複数チャンネルはまとめて大きさにする */
function speedJump(sample, chans, t0, t1, isAngle) {
  let best = 0;
  for (let t = t0; t <= t1; t += DT) {
    let sq = 0;
    for (const ch of chans) {
      const p = sample(t - DT)[ch], q = sample(t)[ch], r = sample(t + DT)[ch];
      const v1 = (isAngle ? wrap(q - p) : q - p) / (DT / 1000), v2 = (isAngle ? wrap(r - q) : r - q) / (DT / 1000);
      sq += (v2 - v1) * (v2 - v1);
    }
    best = Math.max(best, Math.sqrt(sq));
  }
  return best;
}
// 2026/10/20: 5属性すべて。以前は自然と闇が小刻みに揺れる動きだったため外していたが、震え(プルプル)をやめて全属性を確認する
const STEADY = ['fire', 'water', 'nature', 'light', 'dark'];
const worstAlly = (fn) => Math.max(...STEADY.flatMap(el => [0, 1, 2].map(i => fn(el, i))));
const worstCam = (fn) => Math.max(...STEADY.flatMap(el => [0, 1.2].map(pb => fn(el, pb))));
const P = api.COOP_PHASE;

console.log('\n[coop] 場面の継ぎ目で、静止から一気に最大速度へ跳ねない(単位/秒。改善前の値を括弧で併記)');
const g = worstAlly((el, i) => speedJump(pose(el, i), ['x', 'y', 'z'], P.gatherFrom - 20, P.gatherFrom + 50));
check(`集結の開始: 味方の位置の速度変化が小さい (${g.toFixed(1)} / 上限3.0 / 改善前11.0)`, g <= 3.0);
const gr = worstAlly((el, i) => speedJump(pose(el, i), ['rotY'], P.gatherFrom - 20, P.gatherFrom + 50, true));
check(`集結の開始: 味方の回転が静止から加速する (${gr.toFixed(1)} / 上限3.0 / 改善前13.6)`, gr <= 3.0);
const gc = worstCam((el, pb) => speedJump(cam(el, pb), ['px', 'py', 'pz'], P.gatherFrom - 20, P.gatherFrom + 50));
check(`集結の開始: カメラが急発進しない (${gc.toFixed(1)} / 上限3.0 / 改善前12.9)`, gc <= 3.0);
const sr = worstAlly((el, i) => speedJump(pose(el, i), ['rotY'], P.gatherEnd - 20, P.gatherEnd + 50, true));
check(`集結から叩きつけ: 回転が最大の速さから急に止まらない (${sr.toFixed(1)} / 上限4.0 / 改善前9.6)`, sr <= 4.0);
const sc = worstCam((el, pb) => speedJump(cam(el, pb), ['px', 'py', 'pz'], P.gatherEnd - 20, P.gatherEnd + 50));
check(`叩きつけの開始: カメラの位置が急発進しない (${sc.toFixed(1)} / 上限8.0 / 改善前13.8)`, sc <= 8.0);
const sl = worstCam((el) => speedJump(cam(el, 0), ['ly', 'lz'], P.gatherEnd - 20, P.gatherEnd + 50));
check(`叩きつけの開始: カメラの視線先が急に落ちない (${sl.toFixed(1)} / 上限8.0 / 改善前14.6)`, sl <= 8.0);

console.log('\n[coop] 突撃(乱舞)の前後');
const dp = worstAlly((el, i) => { const s0 = api.coopStrikeStart(i, 3); return speedJump(pose(el, i), ['x', 'y', 'z'], s0 - 20, s0 + 60); });
check(`突撃の開始: 静止から加速して踏み込む (${dp.toFixed(1)} / 上限2.5 / 改善前5.7)`, dp <= 2.5);
const dr = worstAlly((el, i) => { const s0 = api.coopStrikeStart(i, 3); return speedJump(pose(el, i), ['rotY'], s0 - 20, s0 + 60, true); });
check(`突撃の開始: 向きが1フレームで飛ばない (${dr.toFixed(1)} / 上限7.0 / 改善前13.2)`, dr <= 7.0);
const er = worstAlly((el, i) => { const s1 = api.coopStrikeStart(i, 3) + api.COOP_STRIKE_DURATION; return speedJump(pose(el, i), ['rotY'], s1 - 40, s1 + 40, true); });
check(`突撃の終わり: 向きが0へ収束し、1フレームで戻らない (${er.toFixed(1)} / 上限5.0 / 改善前20.5)`, er <= 5.0);

console.log('\n[coop] 位置が飛ばない・元へ戻る');
let maxStep = 0;
for (const el of ['fire', 'water', 'light', 'dark', 'nature']) for (let i = 0; i < 3; i++) {
  let prev = pose(el, i)(0);
  for (let t = DT; t <= api.COOP_DURATION_MS; t += DT) { const p = pose(el, i)(t); maxStep = Math.max(maxStep, Math.hypot(p.x - prev.x, p.y - prev.y, p.z - prev.z)); prev = p; }
}
check(`どの属性・どの味方も、1フレームの移動が0.8以下(叩きつけの落下が最大) (${maxStep.toFixed(2)})`, maxStep <= 0.8);
{
  let ok = true;
  for (const el of ['fire', 'water', 'light', 'dark', 'nature']) for (let i = 0; i < 3; i++) {
    const s = pose(el, i)(0), e = pose(el, i)(api.COOP_DURATION_MS);
    ok = ok && Math.hypot(s.x - BASE[i].x, s.z - BASE[i].z) < 1e-9 && Math.hypot(e.x - BASE[i].x, e.z - BASE[i].z) < 1e-9 && e.y === 0 && Math.abs(wrap(e.rotY - Math.PI)) < 1e-9;
  }
  check('始まる前と終わった後は、元の位置・向きに戻っている(全属性)', ok);
}
{
  // 叩きつけの回転: 集結の最後の回転の速さと、叩きつけの最初の回転の速さがつながっている
  const c = allyCtx('fire', 0), f = (t) => api.computeCoopAllyPose(c, t).rotY;
  const vEnd = wrap(f(P.gatherEnd - 1) - f(P.gatherEnd - 2)) * 1000, vStart = wrap(f(P.gatherEnd + 2) - f(P.gatherEnd + 1)) * 1000;
  check(`集結の終わりと叩きつけの始まりで、回転の速さが連続している (${vEnd.toFixed(1)} → ${vStart.toFixed(1)} rad/s)`, Math.abs(vEnd - vStart) <= 3.0);
}

console.log('\n[coop] 小刻みに震えない(プルプルしない)。5属性ごとに別々の動きをする');
{
  // 2026/10/20: 時刻そのものに掛けた細かい揺れ(sin(t*0.025)等)をやめた。動く向きが反転する回数で「震え」を数える。
  // 改善前(合計): 炎59 / 水67 / 自然179 / 光59 / 闇105。倍速は時間が縮むだけなので、この回数は倍速でも変わらない。
  const reversals = (el, i) => {
    let n = 0;
    for (const ch of ['x', 'y', 'z', 'rotY', 'scale']) {
      let prev = null, pv = 0;
      for (let t = 0; t <= api.COOP_DURATION_MS; t += DT) {
        const val = pose(el, i)(t)[ch];
        if (prev !== null) { const v = val - prev; if (Math.abs(v) > 1e-4) { if (pv !== 0 && Math.sign(v) !== Math.sign(pv)) n++; pv = v; } }
        prev = val;
      }
    }
    return n;
  };
  const worstRev = Math.max(...STEADY.flatMap(el => [0, 1, 2].map(i => reversals(el, i))));
  check(`どの属性・どの味方も、動きの向きが反転する回数が少ない (${worstRev} / 上限60 / 改善前最大179)`, worstRev <= 60);
  // 5属性が、見た目にはっきり違う動きをする(同じ味方の突撃中の軌跡が、属性どうしで離れている)
  const trace = (el) => { const s0 = api.coopStrikeStart(0, 3); const out = []; for (let k = 0; k <= 10; k++) { const p = pose(el, 0)(s0 + (k / 10) * api.COOP_STRIKE_DURATION); out.push([p.x, p.y, p.z, p.rotY, p.rotX || 0, p.rotZ || 0, p.scale]); } return out; };
  const dist = (a, b) => Math.max(...a.map((r, k) => Math.hypot(...r.map((v, j) => v - b[k][j]))));
  const els = ['fire', 'water', 'nature', 'light', 'dark'];
  let minD = Infinity, pair = '';
  for (let x = 0; x < els.length; x++) for (let y = x + 1; y < els.length; y++) { const d = dist(trace(els[x]), trace(els[y])); if (d < minD) { minD = d; pair = els[x] + '/' + els[y]; } }
  check(`5属性の突撃は、どの2つを比べても姿勢がはっきり違う (最小の差 ${minD.toFixed(2)} [${pair}] / 下限0.5)`, minD >= 0.5);
  // 宙返り・傾きを使う属性は、前転(rotX)・傾き(rotZ)が出て、終わると0へ戻る
  const flip = pose('nature', 0), s0 = api.coopStrikeStart(0, 3);
  const midX = flip(s0 + api.COOP_STRIKE_DURATION * 0.5).rotX, endX = flip(s0 + api.COOP_STRIKE_DURATION + 40).rotX;
  check(`自然: 突撃の途中で前転し(rotX=${midX.toFixed(2)})、終わると元へ戻る(${endX.toFixed(2)})`, Math.abs(midX) > 1 && Math.abs(endX) < 1e-9);
  const dk = pose('dark', 0);
  check('闇: 突撃の途中でいったん姿を消し(scaleがほぼ0)、着弾のときには現れている', dk(s0 + api.COOP_STRIKE_DURATION * 0.2).scale < 0.35 * dk(s0 - 50).scale && dk(s0 + api.COOP_STRIKE_DURATION * 0.45).scale >= dk(s0 - 50).scale - 1e-9);
}

console.log('\n=====================================');
console.log(`Total: ${passed + failed}, Passed: ${passed}, Failed: ${failed}`);
console.log('=====================================');
process.exit(failed ? 1 : 0);
