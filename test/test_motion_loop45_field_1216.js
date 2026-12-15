// モーション点検ループ45(フィールド系統)の回帰テスト
// 対象: 赤ゲート土煙の除去時濃さ残り、ステージ7湯気噴き出し/炭煙の
// 線形尾、イベント102ベルト矢印の巻き戻し時大きさ残り。
// いずれも演出長・頂点/中間値・判定・報酬は不変。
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
const slope = (f, x, h = 0.001) => (f(x + h) - f(x - h)) / (2 * h);

// 1 赤ゲート土煙の濃さ(抽出実行)
//   修正前: 進行1でも濃さ0.05が残り、除去で二値消失していた
{
  const fns = loadFns('js/maze-generate.ts', ['bossGateDust01', 'bossGateDustOpacity01']);
  let ok = !!fns;
  if (ok) {
    const op = fns.bossGateDustOpacity01;
    ok = Math.abs(op(0) - 0.39) < 1e-12
      && Math.abs(op(0.5) - 0.22) < 1e-12
      && op(1) === 0
      && Math.abs(slope(op, 0.999)) < 0.01
      && op(0.25) > op(0.5) && op(0.5) > op(0.75);
  }
  check('1 ゲート土煙は開始/中間不変で除去時に濃さ0', ok
    && read('js/maze-generate.ts').includes('puff.material.opacity = bossGateDustOpacity01(progress);'));
}

// 2 ステージ7湯気噴き出し・炭煙の尾包絡(抽出実行)
//   修正前: 尾が線形で、濃さ0へ届く付近で速度-0.55/-0.45/秒が急に0
{
  const fns = loadFns('js/maze-stage7.ts',
    ['stage7PuffIn01', 'stage7SteamBurstOpacity01', 'stage7SmokeOpacity01']);
  let ok = !!fns;
  if (ok) {
    const steam = fns.stage7SteamBurstOpacity01, smoke = fns.stage7SmokeOpacity01;
    ok = steam(0) === 0 && Math.abs(steam(0.15) - 0.5175) < 1e-12
      && Math.abs(steam(0.62) - 0.259) < 1e-3
      && Math.abs(steam(1.09)) < 1e-9 && steam(1.1) === 0
      && Math.abs(slope(steam, 0.15)) < 0.05 && Math.abs(slope(steam, 1.085)) < 0.05
      && smoke(0) === 0 && Math.abs(smoke(0.15) - 0.4825) < 1e-12
      && Math.abs(smoke(0.686) - 0.2413) < 1e-3
      && Math.abs(smoke(1.2222)) < 1e-6 && smoke(1.3) === 0
      && Math.abs(slope(smoke, 0.15)) < 0.05 && Math.abs(slope(smoke, 1.215)) < 0.05;
  }
  const s7 = read('js/maze-stage7.ts');
  check('2 湯気/炭煙の尾包絡(頂点・中間・寿命不変、両端速度ほぼ0)', ok
    && s7.includes('stage7SteamBurstOpacity01(s.t)')
    && s7.includes('stage7SmokeOpacity01(s.t)')
    && s7.includes('if (s.t > 1.1)') && s7.includes('if (s.t > 1.3)'));
}

// 3 イベント102ベルト矢印の端の大きさ(抽出実行)
//   修正前: 端で大きさ0.2が残り、巻き戻しで二値に跳んでいた
{
  const fns = loadFns('js/maze-stage14-16.ts', ['warehouse102ChevronEdgeScale']);
  let ok = !!fns;
  if (ok) {
    const edge = fns.warehouse102ChevronEdgeScale;
    ok = edge(4.3, 5) === 0 && edge(-4.3, 5) === 0
      && Math.abs(edge(3.95, 5) - 0.6) < 1e-12
      && Math.abs(edge(3.6, 5) - 1) < 1e-9 && Math.abs(edge(0, 5) - 1) < 1e-9
      && edge(4.0, 5) > edge(4.2, 5) && edge(4.2, 5) > 0;
  }
  check('3 102矢印は中間/内側不変で端の大きさ0(巻き戻しで跳ばない)', ok);
}

// 4 過去ループの再発確認(loop44のモーダル・きらめき・波紋・スピードライン)
{
  const gen = read('js/maze-generate.ts');
  const s = read('js/sailing.ts');
  check('4 loop44の閉じフェード・包絡・閾値解消が残っている',
    gen.includes('function hideFieldModalFade(modal: HTMLElement | null): void {')
    && gen.includes('return inK * (1 - fieldSmooth01((c - 0.15) / 0.85));')
    && s.includes('const opacity = fx * (0.72 + 0.28 * Math.sin(sailTime * 9));')
    && !s.includes('fx <= 0.02 ? 0 : fx *'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
