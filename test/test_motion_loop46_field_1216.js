// モーション点検ループ46(フィールド系統)の回帰テスト
// 対象: 杵プレスわなの予備動作/戻りの線形速度跳び、動くチョコ壁の
// 見た目の線形せり上がり/沈下。いずれも区間長・両端/中間値・
// 落下/当たり判定の時刻は不変。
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
const slope = (f, x, h = 0.0005) => (f(x + h) - f(x - h)) / (2 * h);

// 1 杵プレス(抽出実行)
//   修正前: 予備動作は速度0.714/秒で跳び、戻りは15.5/秒で始まり
//   終端で急に0になっていた
{
  const fns = loadWithConsts('js/maze-generate.ts',
    'const TRAP_PRESS_PERIOD_SEC = 2.8;', ['trapPressPose']);
  let ok = !!fns;
  if (ok) {
    const pose = (t) => fns.trapPressPose(t / 2.8);
    const y = (t) => pose(t).y;
    ok = y(0) === 5.2 && y(1.2) === 5.2
      && Math.abs(y(1.55) - 5.45) < 1e-12 // 中間値不変
      && Math.abs(pose(1.55).shadowOpacity - 0.345) < 1e-12
      && Math.abs(slope(y, 1.201)) < 0.05 // 予備動作の出だし速度ほぼ0
      && Math.abs(slope(y, 1.899)) < 0.05 // 頂点でもほぼ0(落下は別)
      && pose(1.9).falling === true && Math.abs(y(1.96) - 3.125) < 1e-9 // 落下は線形のまま
      && y(2.02) === 0.55 && y(2.5) === 0.55
      && Math.abs(y(2.65) - 2.875) < 1e-12 // 戻り中間値不変
      && Math.abs(slope(y, 2.501)) < 0.5 // 戻りの出だし速度ほぼ0(旧15.5)
      && Math.abs(slope(y, 2.799)) < 0.5 // 終端でもほぼ0
      && Math.abs(y(2.8) - 5.2) < 1e-12
      && pose(1.5).falling === false && pose(2.6).falling === false;
  }
  check('1 杵プレスの予備動作/戻り包絡(区間・中間・落下・判定不変)', ok);
}

// 2 動くチョコ壁(抽出実行)
//   修正前: 見た目が線形で、せり上がり速度が静止から跳び終端で急停止。
//   判定用 fraction は線形のまま(当たり判定の出入り時刻不変)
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
  const fns = loadWithConsts('js/maze-generate.ts', consts,
    ['movingChocoWallPhaseAt']);
  let ok = !!fns;
  if (ok) {
    const at = fns.movingChocoWallPhaseAt;
    const vis = (t) => at(t).visualFraction;
    ok = at(0).fraction === 0 && vis(0) === 0
      && at(2600).fraction === 0 && vis(2600) === 0
      && Math.abs(at(2725).fraction - 0.04) < 1e-12 // 警告の判定値は線形のまま
      && Math.abs(vis(2725) - 0.04) < 1e-12 // 見た目の中間値も不変
      && Math.abs(at(3500).fraction - 0.08) < 1e-12 && Math.abs(vis(3500) - 0.08) < 1e-12
      && Math.abs(at(3800).fraction - 0.54) < 1e-12 // せり上がり中間(判定)
      && Math.abs(vis(3800) - 0.54) < 1e-12 // せり上がり中間(見た目)
      && Math.abs(slope(vis, 3501, 0.5)) < 0.0002 // 出だし速度ほぼ0
      && Math.abs(slope(vis, 4099, 0.5)) < 0.0002 // 終端速度ほぼ0
      && at(4100).fraction === 1 && vis(4100) === 1
      && Math.abs(at(6800).fraction - 0.5) < 1e-12 && Math.abs(vis(6800) - 0.5) < 1e-12
      && Math.abs(slope(vis, 6501, 0.5)) < 0.0002
      && Math.abs(slope(vis, 7099, 0.5)) < 0.0002
      // 当たり判定の閾値0.35を跨ぐ時刻が従来どおり(判定 fraction 線形)
      && at(3675).fraction < 0.35 && at(3677).fraction >= 0.35;
  }
  const gen = read('js/maze-generate.ts');
  check('2 チョコ壁は見た目だけ包絡(判定fraction・区間・中間不変)', ok
    && gen.includes('const baseY = -wall.wallH * (1 - state.visualFraction);')
    && gen.includes('const wantActive = movingChocoWallColliderActive(state.fraction);'));
}

// 3 過去ループの再発確認(loop45の土煙・湯気/炭煙・102矢印)
{
  const gen = read('js/maze-generate.ts');
  const s7 = read('js/maze-stage7.ts');
  const s14 = read('js/maze-stage14-16.ts');
  check('3 loop45の包絡尾修正が残っている',
    gen.includes('puff.material.opacity = bossGateDustOpacity01(progress);')
    && s7.includes('stage7SteamBurstOpacity01(s.t)')
    && s7.includes('stage7SmokeOpacity01(s.t)')
    && s14.includes('warehouse102ChevronEdgeScale'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
