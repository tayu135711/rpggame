// モーション点検ループ40(フィールド系統)の回帰テスト
// 対象: 線形フェードの包絡終端速度跳び(ステージ1橋/ろうそく・
// ステージ5光の橋/壁・ステージ8発酵壁・ステージ11捧げもの・
// ステージ12/17松明)と、漂流瓶フォールバックの破棄漏れ。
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

// 1 数値プローブ: 包絡は両端0/1・中間0.5で、両端の速度が0
{
  const eps = 1e-4;
  const d0 = (smooth(eps) - smooth(0)) / eps;
  const d1 = (smooth(1) - smooth(1 - eps)) / eps;
  const dMid = (smooth(0.5 + eps) - smooth(0.5 - eps)) / (2 * eps);
  check('1 包絡の数値(0/0.5/1=0/0.5/1、両端速度ほぼ0・中間1.5倍)',
    smooth(0) === 0 && smooth(0.5) === 0.5 && smooth(1) === 1
    && d0 < 0.001 && d1 < 0.001 && Math.abs(dMid - 1.5) < 0.001);
}

// 2 ステージ5 spiritFadeStep の戻り値が包絡化されている(抽出実行)
{
  const src = extractFn(read('js/maze-stage5.ts'), 'spiritFadeStep');
  let ok = !!src;
  if (ok) {
    const ctx = {};
    vm.createContext(ctx);
    vm.runInContext(stripTypeScriptTypes(src) + '\nthis.fn = spiritFadeStep;', ctx);
    const obj = { visible: true, userData: { fade01: 0, fadeTarget01: 1 } };
    // 0.45秒の半分進めると保持値は0.5、戻り値も0.5。1/4では包絡値
    const quarter = ctx.fn(obj, 0.45 / 4);
    ok = Math.abs(obj.userData.fade01 - 0.25) < 1e-9
      && Math.abs(quarter - smooth(0.25)) < 1e-9 && quarter < 0.25;
    const half = ctx.fn(obj, 0.45 / 4);
    ok = ok && Math.abs(half - 0.5) < 1e-9;
    // 終端でちょうど1、dt0では進まない(縦持ち・停止中は不変)
    ok = ok && ctx.fn(obj, 10) === 1 && ctx.fn(obj, 0) === 1;
    // 消える側も同じ包絡(0.75保持では包絡値、visibleは保持値で決まる)
    obj.userData.fadeTarget01 = 0;
    const back = ctx.fn(obj, 0.45 / 4);
    ok = ok && Math.abs(back - smooth(0.75)) < 1e-9 && obj.visible === true;
  }
  check('2 ステージ5光フェード戻り値の包絡(保持値は線形・終端不変)', ok);
}

// 3 松明 applyTorchFlicker が flameFade01 へ包絡を掛ける(抽出実行)
{
  const src = extractFn(read('js/maze-render.ts'), 'applyTorchFlicker');
  let ok = !!src;
  if (ok) {
    const ctx = {
      fieldEnvTimeSec: () => 0,
      nightLightBoostFactor: () => 1,
      window: {},
    };
    vm.createContext(ctx);
    vm.runInContext(stripTypeScriptTypes(src) + '\nthis.fn = applyTorchFlicker;', ctx);
    const mk = (fade01) => ({
      userData: {
        phase: 0, flameFade01: fade01, baseLightIntensity: 1.35,
        flameOuter: { scale: { set(x, y, z) { this.x = x; this.y = y; } } },
        flameInner: null,
        light: { intensity: 0 },
      },
    });
    // 位相0ではちらつき0。fade0.25の光量は線形(0.3375)でなく包絡値
    const t1 = mk(0.25); ctx.fn(t1, 0);
    ok = Math.abs(t1.userData.light.intensity - 1.35 * smooth(0.25)) < 1e-9
      && Math.abs(t1.userData.flameOuter.scale.x - smooth(0.25)) < 1e-9;
    // 終端1・0は従来どおり。未設定(undefined)は1として従来どおり
    const t2 = mk(1); ctx.fn(t2, 0);
    const t3 = mk(0); ctx.fn(t3, 0);
    const t4 = mk(undefined); ctx.fn(t4, 0);
    ok = ok && Math.abs(t2.userData.light.intensity - 1.35) < 1e-9
      && t3.userData.light.intensity === 0
      && Math.abs(t4.userData.light.intensity - 1.35) < 1e-9;
  }
  check('3 松明フェードの包絡(ステージ12点火/消灯・通常松明は不変)', ok);
}

// 4 各所へ包絡が掛かり、演出長・終端は変わっていない
{
  const s1 = read('js/maze-stage1.ts');
  const s8 = read('js/maze-stage8.ts');
  const s11 = read('js/maze-stage11.ts');
  const s17 = read('js/maze-stage14-16.ts');
  // loop57: 橋の下限0.05は出現1フレーム目の二値出現だったため0.001へ
  check('4a ステージ1橋/ろうそく(0.45秒・終端0.001/0.01は不変)',
    s1.includes('const fe = f * f * (3 - 2 * f);')
    && s1.includes('stage1BridgeGroup.scale.set(1, Math.max(0.001, fe), 1);')
    && s1.includes('cf.flame.scale.setScalar(Math.max(0.01, fe));')
    && s1.includes('const fadeStep = Math.max(0, dt) / 0.45;'));
  check('4b ステージ8発酵壁の膨らみ/消失(0.8/0.45秒・終端は不変)',
    s8.includes('const swellE = fe.swellT * fe.swellT * (3 - 2 * fe.swellT);')
    && s8.includes('fe.handle.mesh.scale.y = 0.001 + 0.999 * swellE;') // loop58追随
    && s8.includes('fw.t * fw.t * (3 - 2 * fw.t)')
    && s8.includes('fe.swellT + dt / 0.8') && s8.includes('fw.t - Math.max(0, dt) / 0.45'));
  check('4c ステージ11捧げもの退場(0.35秒・浮き上がり0.3は不変)',
    s11.includes('const exitE = offer.fadeT * offer.fadeT * (3 - 2 * offer.fadeT);')
    && s11.includes('offer.mesh.scale.setScalar(Math.max(0.01, 0.55 * (1 - exitE)));')
    && s11.includes('offer.mesh.position.y = exitE * 0.3;')
    && s11.includes('offer.fadeT + Math.max(0, dt || 0) / 0.35'));
  check('4d ステージ17封印松明(0.45秒・終端は不変)',
    s17.includes('const fade = fadeRaw * fadeRaw * (3 - 2 * fadeRaw);')
    && s17.includes('u.flameFade01 + Math.max(0, dt) / 0.45'));
}

// 5 漂流瓶フォールバックでも破棄する(同系統の他フォールバックと統一)
{
  const s6 = read('js/maze-stage6.ts');
  const i = s6.indexOf('function stage6OpenBottle');
  const body = s6.slice(i, i + 900);
  check('5 漂流瓶フォールバックの破棄漏れ解消',
    body.includes('disposeStageGeometry(bottle.mesh)')
    && body.includes('beginEnemyMeshFadeOut'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
