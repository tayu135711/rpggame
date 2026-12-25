// モーション点検ループ38(フィールド系統)の回帰テスト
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
function loadFn(src, name, prelude) {
  const fnSrc = extractFn(src, name);
  if (!fnSrc) return null;
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext((prelude || '') + stripTypeScriptTypes(fnSrc), ctx);
  return ctx[name];
}

const main = read('js/main.ts');
const mazeRender = read('js/maze-render.ts');

// 1 Lvラベルだけ壁の角で二値出入りしていた(「！」はループ31で包絡済み)。
//   判定は即時のまま、濃さだけ約0.18秒で寄せ、終端は0/1ちょうど
{
  const step = loadFn(main, 'enemyLabelFadeStep01', 'const ENEMY_LABEL_FADE_SEC = 0.18;\n');
  let ok = typeof step === 'function';
  if (ok) {
    // 60fpsで約11フレーム(0.18秒)で到達し、途中で跳ばない
    let cur = 0, frames = 0, prev = 0, mono = true, maxJump = 0;
    while (cur < 1 && frames < 60) {
      cur = step(cur, true, 1 / 60); frames++;
      if (cur < prev) mono = false;
      maxJump = Math.max(maxJump, cur - prev); prev = cur;
    }
    ok = mono && cur === 1 && frames >= 10 && frames <= 12 && maxJump < 0.1
      && step(0.05, false, 1) === 0 // 終端は0ちょうど(残り濃さなし。dt上限0.1秒はマーカーと同じ)
      && step(0.95, true, 1) === 1
      && step(0.5, true, 0) === 0.5 // dt=0では進まない(縦持ち・停止中)
      && step(NaN, true, 1 / 60) > 0 && step(NaN, false, 1 / 60) === 0;
  }
  check('1a Lvラベル濃さ包絡(0.18秒・終端ちょうど・dt0で停止)', ok);
  const labels = main.slice(main.indexOf('function updateEnemyLevelLabels'),
    main.indexOf('function pushEnemyAway'));
  check('1b 表示判定は従来どおり即時(視線・表示希望・カメラ前方)',
    labels.includes('isEnemyVisibleFromPlayer(e, playerCell, dynamicWallRects)')
    && labels.includes('shouldShowEnemyFieldLabel')
    && labels.includes('if (v.z <= 1)'));
  check('1c 消える側は最後の位置・文言で薄め、文言と色分けは不変',
    labels.includes('e.__labelLeftPx') && labels.includes('e.__labelText')
    && labels.includes("`Lv.${e.displayLevel}`")
    && labels.includes("'lv-higher'") && labels.includes("'lv-lower'")
    && labels.includes('fade * fade * (3 - 2 * fade)'));
}

// 2 ミニマップ現在地矢印がマス中心へ吸着し、跨ぐたび1マス跳んでいた。
//   自分の位置だけ連続座標で描き、マス中心では従来位置と一致する
{
  const pt = loadFn(mazeRender, 'minimapPlayerPoint');
  let ok = typeof pt === 'function';
  if (ok) {
    // 15x15・CELL=4・1マス10px・余白0: マス(7,7)中心はワールド(0,0)→(75,75)
    const center = pt(0, 0, 15, 15, 4, 10, 0, 0);
    // マス境界の前後で跳ばない(従来は境界で10px跳んでいた)
    const before = pt(1.99, 0, 15, 15, 4, 10, 0, 0);
    const after = pt(2.01, 0, 15, 15, 4, 10, 0, 0);
    // グリッド外(隠し部屋)は端のマス中心へ寄せ、マップ外へ消えない
    const outside = pt(999, -999, 15, 15, 4, 10, 0, 0);
    ok = center.x === 75 && center.y === 75
      && Math.abs(after.x - before.x) < 0.1
      && before.x > 75 && after.x < 85
      && outside.x === 145 && outside.y === 5;
  }
  check('2a 矢印位置は連続・マス中心は従来一致・グリッド外は端寄せ', ok);
  const draw = mazeRender.slice(mazeRender.indexOf('function drawMinimapOn'),
    mazeRender.indexOf('function minimapPlayerPoint'));
  check('2b 敵・宝箱マーカーは従来どおりマス単位(探索情報は変えない)',
    draw.includes('minimapChestMarkers()')
    && (draw.match(/offsetX \+ c \* cell \+ cell \/ 2/g) || []).length >= 3
    && draw.includes('minimapPlayerPoint(window.player.position.x'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
