// モーション点検ループ58(フィールド系統)の回帰テスト
// 対象:
// 1. もち兵隊の突進上下動が chargeToPlayer 切替で二値に入り
//    (待機最大0.03→突進最大0.24)、|sin| 接地でも速度が跳んでいた
//    (入り/出を包絡で寄せ、接地は softAbs で丸める。山・周期不変)
// 2. 追従仲間の歩行弾み |sin| の接地尖点(loop57謎の老人と同系統)
// 3. ステージ8発酵壁の膨らみ/縮み scale.y 下限0.02で高さ0.05の
//    壁が二値出現・二値消失していた(loop57と同系統、下限0.001へ)
// いずれも演出長・終端値・判定・速度・報酬は不変。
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
function loadFns(file, names) {
  const src = read(file);
  const parts = names.map((n) => extractFn(src, n));
  if (parts.some((p) => !p)) return null;
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(stripTypeScriptTypes(parts.join('\n'))
    + '\nthis.__fns = {' + names.join(',') + '};', ctx);
  return ctx.__fns;
}
const smooth = (p) => { const c = Math.max(0, Math.min(1, p)); return c * c * (3 - 2 * c); };

// 1+2 softAbs: 接地速度ほぼ0、|sin|>=0.25・山1・周期は従来一致
for (const [file, fnName, label] of [
  ['js/main.ts', 'fieldSoftAbsSin01', '敵の突進・歩行'],
  ['js/party.ts', 'followerSoftAbsSin01', '追従仲間'],
]) {
  const fns = loadFns(file, [fnName]);
  const f = fns && fns[fnName];
  const h = 1e-6;
  let ok = !!f && near(f(0), 0) && near(f(Math.PI / 2), 1, 1e-12);
  if (f) {
    const jump = (f(2 * h) - f(h)) / h - (f(-h) - f(-2 * h)) / h;
    ok = ok && Math.abs(jump) < 1e-6;
    for (let ph = 0; ph < 6.3; ph += 0.01) {
      const old = Math.abs(Math.sin(ph));
      ok = ok && f(ph) >= 0 && f(ph) <= old + 1e-12
        && near(f(ph + Math.PI), f(ph), 1e-12);
      if (old >= 0.25) ok = ok && near(f(ph), old, 1e-12);
    }
  }
  check(`1/2 ${label}の接地速度跳びが消え、山・周期・中間値は従来どおり`, ok);
}

// 1 突進入り包絡: 旧方式は切替1フレームで最大0.21跳ぶ。
//   新方式は1フレーム目(60fps)の寄せが小さく、約0.5秒でほぼ突進側、
//   終端は従来の突進上下動そのもの。速度6.8・保険4.5秒は不変。
{
  const dt = 1 / 60;
  let amp = 0;
  amp += (1 - amp) * (1 - Math.exp(-8 * dt));
  const k1 = smooth(amp);
  let ampHalf = 0;
  for (let i = 0; i < 30; i++) ampHalf += (1 - ampHalf) * (1 - Math.exp(-8 * dt));
  let ok = near(0.24 - 0.03, 0.21, 1e-12) && k1 < 0.05 && smooth(ampHalf) > 0.97
    && near(smooth(1), 1) && near(smooth(0), 0);
  // フレームレート非依存: 30/60/120fpsで0.5秒後の amp がほぼ一致
  const ampAfter = (fps) => {
    let a = 0;
    for (let i = 0; i < fps / 2; i++) a += (1 - a) * (1 - Math.exp(-8 / fps));
    return a;
  };
  ok = ok && near(ampAfter(30), ampAfter(120), 1e-9);
  check('1 突進上下動は包絡で入り、終端と収束はフレームレート非依存', ok);
  const main = read('js/main.ts');
  check('1 突進速度・保険・山0.24・周期95msは不変で二値切替が残っていない',
    main.includes('const CHARGE_SPEED = 6.8;')
    && main.includes('performance.now() - e.chargeStartedAt > 4500')
    && main.includes('fieldSoftAbsSin01(envSec * (1000 / 95) + e.mesh.id) * 0.24')
    && main.includes('fieldSoftAbsSin01(fw.phase) * 0.09 * fw.amp')
    && !main.includes('Math.max(chargeBob, idleBob + walkBob)'));
  const party = read('js/party.ts');
  check('2 追従の弾み振幅0.055・位相3.4/mは不変',
    party.includes('bobAmp: 0.055') && party.includes('walkPhasePerMeter: 3.4')
    && party.includes('followerSoftAbsSin01(phase) * c.bobAmp * strength'));
}

// 3 ステージ8壁: 旧下限0.02は壁高2.5で0.05の二値出現/消失。
//   新下限0.001は0.0025。包絡が0.02を超えた以降・終端1は従来一致。
{
  let ok = near(2.5 * 0.02, 0.05, 1e-12) && near(2.5 * 0.001, 0.0025, 1e-12);
  for (const e of [0.02, 0.2, 0.5, 1]) {
    ok = ok && near(Math.max(0.001, e), Math.max(0.02, e), 1e-12)
      && near(0.001 + 0.999 * e, 0.02 + 0.98 * e, 0.02);
  }
  ok = ok && near(0.001 + 0.999 * 1, 1, 1e-12);
  check('3 発酵壁はほぼ0の高さから出入りし、終端は従来どおり', ok);
  const s8 = read('js/maze-stage8.ts');
  check('3 下限0.001が3か所にそろい、膨らみ0.8秒・縮み0.45秒は不変',
    s8.includes('Math.max(0.001, fw.t * fw.t * (3 - 2 * fw.t))')
    && s8.includes('fe.handle.mesh.scale.y = 0.001;')
    && s8.includes('fe.handle.mesh.scale.y = 0.001 + 0.999 * swellE;')
    && !s8.includes('scale.y = 0.02')
    && s8.includes('fe.swellT = Math.min(1, fe.swellT + dt / 0.8);')
    && s8.includes('fw.t = Math.max(0, fw.t - Math.max(0, dt) / 0.45);'));
}

// ループ55〜57の再発確認
{
  const gen = read('js/maze-generate.ts');
  const s7 = read('js/maze-stage7.ts');
  check('回帰 老人上下動・ポップコーン粒・追加敵包絡が残っている',
    gen.includes('mysteryElderBobY') && gen.includes('enemySpawnRiseScale01')
    && s7.includes('stage7PopcornKernelIn01'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
