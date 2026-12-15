// モーション点検ループ50(フィールド系統)の回帰テスト
// 対象: 引き上げ画面の泡の二値出現、ポップコーン震え振幅と
// 動くチョコ壁の震え振幅の線形ランプ両端の速度跳び。
// いずれも演出長・両端/中間値・判定・報酬は不変。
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
function loadWithConsts(file, consts, names) {
  const src = read(file);
  const parts = names.map((n) => extractFn(src, n));
  if (parts.some((p) => !p)) return null;
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(consts + '\n' + stripTypeScriptTypes(parts.join('\n'))
    + '\nthis.fns = { ' + names.join(', ') + ' };', ctx);
  return ctx.fns;
}
const near = (a, b, eps = 1e-12) => Math.abs(a - b) < eps;
const slope = (f, x, h = 1e-5) => (f(x + h) - f(x - h)) / (2 * h);

// 1 引き上げ画面の泡: 周期の境目で濃さ0から入る
//   修正前: 0%でopacity .9、100%で0のため巻き戻しで二値出現していた
{
  const css = read('css/style.css');
  const m = css.match(/@keyframes salvage-bubble-rise \{([^}]*)\} ([^}]*)\} ([^}]*)\}/);
  let ok = !!m;
  if (ok) {
    ok = /0% \{ transform: translateY\(0\); opacity: 0; \}/.test(m[0])
      && /18% \{ opacity: \.9; \}/.test(m[0])
      && /100% \{ transform: translateY\(-52px\); opacity: 0; \}/.test(m[0]);
  }
  // 周期・遅延の割り当ては従来どおり
  check('1 引き上げの泡は濃さ0から入り頂点.9・上昇-52px・周期不変', ok
    && css.includes('.salvage-bubbles circle { animation: salvage-bubble-rise 3.4s ease-in infinite; }')
    && css.includes('animation-duration: 4.6s; animation-delay: .8s;')
    && css.includes('animation-duration: 2.8s; animation-delay: 1.5s;'));
}

// 2 ポップコーン震え振幅: 両端で速度0
//   修正前: 線形で傾きが0.8で0→0.25/heatT、1.0で0.25→0と跳んでいた
{
  const fns = loadWithConsts('js/maze-stage7.ts', '', ['stage7PopcornShakeAmp']);
  let ok = !!fns;
  if (ok) {
    const amp = fns.stage7PopcornShakeAmp;
    ok = amp(0) === 0 && amp(0.8) === 0
      && near(amp(0.9), 0.025) && near(amp(1), 0.05) && near(amp(1.2), 0.05)
      && Math.abs(slope(amp, 0.8)) < 1e-3
      && Math.abs(slope(amp, 1)) < 1e-3
      && near(slope(amp, 0.9), 0.375, 1e-3); // 中間の最大傾きは線形の1.5倍
    let prev = 0;
    for (let heatT = 0.8; heatT <= 1.0001; heatT += 0.01) {
      const a = amp(heatT);
      if (a < prev) ok = false; // 単調
      prev = a;
    }
  }
  check('2 ポップコーン震え振幅は両端速度0(両端・中間・弾ける時刻不変)', ok);
}

// 3 動くチョコ壁の震え振幅: 寄せの両端で速度0
//   修正前: 線形で傾きが寄せ開始で0→0.005/ms、寄せ終わりで0.005→0と跳んでいた
{
  const consts = [
    'const MOVING_CHOCO_WALL_DOWN_MS = 2600;',
    'const MOVING_CHOCO_WALL_WARN_MS = 900;',
    'const MOVING_CHOCO_WALL_MOVE_MS = 600;',
    'const MOVING_CHOCO_WALL_UP_MS = 2400;',
    'const MOVING_CHOCO_WALL_WARN_BEFORE_LOWER_MS = 500;',
    'const MOVING_CHOCO_WALL_CYCLE_MS = 7100;',
    'const MOVING_CHOCO_WALL_WARN_PEEK = 0.08;',
  ].join('\n');
  const fns = loadWithConsts('js/maze-generate.ts', consts, ['movingChocoWallPhaseAt']);
  let ok = !!fns;
  if (ok) {
    const at = (t) => fns.movingChocoWallPhaseAt(t).shakeAmp;
    ok = at(2599) === 0 && at(2600) === 0
      && near(at(2700), 0.5) && at(3050) === 1
      && near(at(3400), 0.5) && at(3500) === 0
      && at(6000) === 0 && near(at(6100), 0.5)
      && at(6250) === 1 && near(at(6400), 0.5) && at(6500) === 0
      && Math.abs(slope(at, 2600, 0.01)) < 1e-4
      && Math.abs(slope(at, 2800, 0.01)) < 1e-4
      && near(slope(at, 2700, 0.01), 0.0075, 1e-4)
      // フェーズ・判定用fractionは従来どおり
      && fns.movingChocoWallPhaseAt(3500).phase === 'rising'
      && near(fns.movingChocoWallPhaseAt(3500).fraction, 0.08);
  }
  check('3 チョコ壁の震え振幅は両端速度0(寄せ区間・中間・判定時刻不変)', ok);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
