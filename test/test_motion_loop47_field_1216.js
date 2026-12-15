// モーション点検ループ47(フィールド系統)の回帰テスト
// 対象: 祭壇の解錠光輪の線形尾・線形広がりの速度跳び、チョコ川の筋の
// 巻き戻し端での等倍瞬間移動。いずれも演出長・両端/中間値・判定は不変。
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

// 1 祭壇の解錠光輪(抽出実行)
//   修正前: 濃さの尾が線形で除去時に速度-1(p単位)→0へ跳び、
//   広がりも線形で両端速度3.2/1.1秒が跳んでいた
{
  const fns = loadFns('js/maze-stage10.ts',
    ['altarUnlockRingOpacity01', 'altarUnlockRingScale01']);
  let ok = !!fns;
  if (ok) {
    const op = fns.altarUnlockRingOpacity01;
    const sc = fns.altarUnlockRingScale01;
    ok = op(0) === 0 && op(1) === 0 && op(-1) === 0 && op(2) === 0
      && Math.abs(op(0.5) - 0.5) < 1e-12 // 中間値不変
      && Math.abs(slope(op, 0.999)) < 0.05 // 尾の速度ほぼ0(旧-1)
      && sc(0) === 1 && Math.abs(sc(0.5) - 2.6) < 1e-12 // 中間不変
      && Math.abs(sc(1) - 4.2) < 1e-12 // 終端不変
      && Math.abs(slope(sc, 0.001)) < 0.05 // 出だし速度ほぼ0(旧3.2)
      && Math.abs(slope(sc, 0.999)) < 0.05; // 終端速度ほぼ0
  }
  const s10 = read('js/maze-stage10.ts');
  check('1 解錠光輪の尾・広がり包絡(1.1秒・両端・中間不変)', ok
    && s10.includes('const ALTAR_UNLOCK_EFFECT_SECONDS = 1.1;')
    && s10.includes('e.mesh.scale.setScalar(altarUnlockRingScale01(p));')
    && s10.includes('e.mesh.material.opacity = altarUnlockRingOpacity01(p) * 0.85;'));
}

// 2 チョコ川の筋の端包絡(抽出実行)
//   修正前: 筋が川の端で等倍(長さ0.42〜0.66)のまま反対側へ瞬間移動
{
  const fns = loadFns('js/maze-generate.ts', ['chocoRiverStripeEdgeScale01']);
  let ok = !!fns;
  if (ok) {
    const e = (along) => fns.chocoRiverStripeEdgeScale01(along, 8);
    ok = e(4) === 0 && e(-4) === 0 // 両端で大きさ0(巻き戻しで跳ばない)
      && e(0) === 1 && e(3.55) === 1 && e(-3.55) === 1 // 中央部は等倍のまま
      && Math.abs(e(3.775) - 0.5) < 1e-12 // 端から0.225で半分
      && Math.abs(slope(e, 3.999)) < 0.05 // 端で速度ほぼ0
      && Math.abs(slope(e, 3.551)) < 0.05; // 等倍へ戻る境目でもほぼ0
  }
  const gen = read('js/maze-generate.ts');
  check('2 チョコ川の筋は端で大きさを落とす(流れ・判定不変)', ok
    && gen.includes('const edgeScale = Math.max(0.001, chocoRiverStripeEdgeScale01(along, len));')
    && gen.includes('river.flowT += dt * CHOCO_RIVER_SPEED * 0.6;'));
}

// 3 過去ループの再発確認(loop46の杵プレス・チョコ壁、loop45の尾包絡)
{
  const gen = read('js/maze-generate.ts');
  const s7 = read('js/maze-stage7.ts');
  check('3 loop45/46の包絡修正が残っている',
    gen.includes('visualFraction')
    && gen.includes('puff.material.opacity = bossGateDustOpacity01(progress);')
    && s7.includes('stage7SteamBurstOpacity01(s.t)'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
