// モーション点検ループ41(フィールド系統)の回帰テスト
// 対象: ステージ11亡霊フェードの線形包絡、金の宝箱ショーケースの
// 線形フェード群、party.ts撮影/追従モデルのテクスチャ破棄漏れ。
// 文字列固定は「包絡を掛ける箇所と演出長が変わっていない」ことの
// 確認のためで、数値の正しさは下の抽出プローブで見る。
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
const smooth = (t) => t * t * (3 - 2 * t);

// 1 ステージ11亡霊フェード包絡の数値(抽出実行)
{
  const src = extractFn(read('js/maze-stage11.ts'), 'stage11GhostFade01');
  let ok = !!src;
  if (ok) {
    const ctx = {};
    vm.createContext(ctx);
    vm.runInContext(stripTypeScriptTypes(src) + '\nthis.fn = stage11GhostFade01;', ctx);
    const f = ctx.fn;
    const eps = 1e-4;
    ok = f(0) === 0 && f(0.5) === 0.5 && f(1) === 1
      && Math.abs(f(0.25) - smooth(0.25)) < 1e-12 && f(0.25) < 0.25
      && (f(eps) - f(0)) / eps < 0.001 && (f(1) - f(1 - eps)) / eps < 0.001
      && f(-1) === 0 && f(2) === 1;
  }
  check('1 亡霊フェード包絡(両端0/1・中間0.5・両端速度ほぼ0・範囲外固定)', ok);
  const s11 = read('js/maze-stage11.ts');
  check('1b 亡霊フェードの適用箇所と長さ(入り0.8秒/消え0.7秒・浮き0.35)不変',
    // loop54フィールド追随: 本体フェード係数をkに受けて「！」マーカー濃さへも掛ける形になった
    s11.includes('applyStage11GhostFade(f.mats, k)') && s11.includes('marker.userData.alertFadeMul01 = k')
    && s11.includes('applyStage11GhostFade(f.mats, 1 - fadeE)')
    && s11.includes('f.mesh.position.y = f.baseY + fadeE * 0.35')
    && s11.includes('duration: 0.8') && s11.includes('duration: 0.7'));
}

// 2 金の宝箱ショーケース: 線形フェードが包絡化され長さ・終端が不変
{
  const gen = read('js/maze-generate.ts');
  check('2 ショーケース包絡の適用箇所(入り/消え/ラベル/宝石/粒子/柱)',
    gen.includes('const fadeIn = smooth01(elapsed / 220)')
    && gen.includes('fadeOut = 1 - smooth01(sc.fadeElapsedMs / 180)')
    && gen.includes('fadeOut = 1 - smooth01((elapsed - (DURATION - 350)) / 350)')
    && gen.includes('1 - smooth01(sc.labelFadeElapsedMs / 200)')
    && gen.includes('(0.35 + 0.65 * smooth01(riseT * 1.6)) * smooth01(riseT * 3)')
    && gen.includes('0.95 * k * smooth01(riseT * 2)')
    && gen.includes('const riseK = smooth01(riseT)'));
  check('2b ショーケースの演出長・終端値が不変(2400/520/240/1000ms・濃さ係数)',
    gen.includes('const DURATION = 2400') && gen.includes('const LID_MS = 520')
    && gen.includes('const RISE_START = 240') && gen.includes('const RISE_MS = 1000')
    && gen.includes('sc.pillar.material.opacity = 0.36 * k * (0.35 + 0.65 * riseK)')
    && gen.includes('sc.ring.material.opacity = 0.5 * k * (1 - riseK * 0.45)'));
  // 数値: 包絡化しても中間点の濃さは従来と一致し、両端速度は0になる
  const eps = 1e-4;
  check('2c 包絡の中間一致と両端速度(線形との差は両端寄りのみ)',
    smooth(0.5) === 0.5 && smooth(0.25) < 0.25 && smooth(0.75) > 0.75
    && (smooth(eps)) / eps < 0.001 && (1 - smooth(1 - eps)) / eps < 0.001);
}

// 3 party.ts テクスチャ破棄(抽出実行プローブ)
// 統合時追随: 島系統と同型修正が重なったため、uniforms含む上位互換ヘルパーへ統一
{
  const src = extractFn(read('js/party.ts'), 'disposePartyModelObject');
  let ok = !!src;
  if (ok) {
    const ctx = {};
    vm.createContext(ctx);
    vm.runInContext(stripTypeScriptTypes(src) + '\nthis.fn = disposePartyModelObject;', ctx);
    const disposed = [];
    const tex = (id) => ({ isTexture: true, dispose: () => disposed.push('tex' + id) });
    const shared = tex('shared');
    const matA = { map: shared, normalMap: tex('n'), dispose: () => disposed.push('matA') };
    const matB = { map: shared, uniforms: { u: { value: tex('u') }, arr: { value: [tex('a1')] } },
      dispose: () => disposed.push('matB') };
    const nodes = [
      { geometry: { dispose: () => disposed.push('geo1') }, material: matA },
      { geometry: { dispose: () => disposed.push('geo2') }, material: [matB] },
      { geometry: null, material: null },
    ];
    ctx.fn({ traverse: (cb) => nodes.forEach(cb) });
    // 共有テクスチャは1回だけ、全テクスチャ・素材・形状が破棄される
    ok = disposed.filter((d) => d === 'texshared').length === 1
      && ['texn', 'texu', 'texa1', 'matA', 'matB', 'geo1', 'geo2']
        .every((d) => disposed.includes(d));
    // null・traverse無しでも落ちない
    ctx.fn(null); ctx.fn({});
  }
  check('3 撮影モデル破棄(テクスチャ全種・共有は1回・形状/素材も破棄)', ok);
  const party = read('js/party.ts');
  const calls = (party.match(/disposePartyModelObject\(/g) || []).length;
  check('3b 破棄箇所は定義+8か所で、旧来の形状/素材のみ破棄が残っていない',
    calls === 9 && !party.includes('(Array.isArray(o.material) ? o.material : [o.material]).forEach((m: any) => m.dispose())'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
