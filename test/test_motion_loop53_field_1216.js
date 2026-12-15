// モーション点検ループ53(フィールド系統)の回帰テスト
// 対象:
// 1. ステージ2池底もち兵隊の二値出現(scale0.35・沈み込み/土煙なし)
// 2. イベント102荷物(scale0.55)と出現敵(scale0.35)の二値出現
// 3. 宝箱開封きらめきが場面切替で次の場面に残る破棄漏れ
// 4. 隠し部屋の沈下退場参照が場面切替後も残る保持漏れ
// いずれも演出長・終端値・判定・報酬は不変。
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
function loadFn(file, name) {
  const src = extractFn(read(file), name);
  if (!src) return null;
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(stripTypeScriptTypes(src) + `\nthis.__fn = ${name};`, ctx);
  return ctx.__fn;
}
const oldRise = (t, from) => from + (1 - from) * (1 - Math.pow(1 - t, 3));

// 1 もち兵隊: 出現直後はほぼ0、t>=0.25は従来線、終端1
//   修正前プローブ: t=0 scale=0.35
{
  const f = loadFn('js/maze-stage2.ts', 'stage2PondGuardScale01');
  check('1 出現直後はほぼ0(t>=0.25は従来線・終端1・単調)',
    !!f && f(0) <= 0.001 && near(oldRise(0, 0.35), 0.35)
    && near(f(0.25), oldRise(0.25, 0.35)) && near(f(0.5), oldRise(0.5, 0.35))
    && near(f(1), 1) && f(0.05) < f(0.125) && f(0.125) < f(0.25));
  const src = read('js/maze-stage2.ts');
  check('1 せり上がり0.6秒・出現条件は不変(loop52池底金箱も残る)',
    src.includes('stage2PondGuardRiseT = Math.min(1, stage2PondGuardRiseT + Math.max(0, dt) / 0.6);')
    && src.includes('stage2PondChestScale01(rise)'));
}

// 2 102荷物・出現敵: 出現直後はほぼ0、t>=0.25は従来線、終端1
//   修正前プローブ: 荷物t=0 scale=0.55 / 敵t=0 scale=0.35
{
  const f = loadFn('js/maze-stage14-16.ts', 'warehouse102AppearScale01');
  check('2 荷物・敵とも出現直後はほぼ0(t>=0.25は従来線・終端1)',
    !!f && f(0, 0.55) <= 0.001 && f(0, 0.35) <= 0.001
    && near(f(0.25, 0.55), oldRise(0.25, 0.55))
    && near(f(0.25, 0.35), oldRise(0.25, 0.35))
    && near(f(1, 0.55), 1) && near(f(1, 0.35), 1)
    && f(0.05, 0.55) < f(0.125, 0.55) && f(0.125, 0.55) < f(0.25, 0.55));
  const src = read('js/maze-stage14-16.ts');
  check('2 出現長(荷物0.45秒・敵0.55秒)と退場は不変(loop52樽も残る)',
    src.includes('cargo.appearT = Math.min(1, cargo.appearT + Math.max(0, dt) / 0.45);')
    && src.includes('ud._warehouse102RiseT = Math.min(1, ud._warehouse102RiseT + Math.max(0, dt) / 0.55);')
    && src.includes('ship101WashupTiltRad(w.appearT)'));
}

// 3 開封きらめき: 場面切替で除去+破棄し、アニメ参照を捨てる
{
  const src = read('js/maze-generate.ts');
  const clear = extractFn(src, 'clearChestAnimations') || '';
  const clearStage = extractFn(src, 'clearStageObjects') || '';
  check('3 きらめきは場面切替で除去+破棄され参照も消える',
    clear.includes('window.scene.remove(a.sparkle);')
    && clear.includes('disposeStageGeometry(a.sparkle);')
    && clear.includes('chestSparkleAnims = [];')
    && clear.includes('openingChestAnims = [];')
    && clear.includes('chestSpawnRiseAnims = [];')
    && clearStage.includes('clearChestAnimations();'));
  check('3 きらめき500ms・蓋550msは不変',
    src.includes('chestSparkleAnims.push({ sparkle, elapsedMs: 0, duration: 500 });')
    && src.includes('openingChestAnims.push({ hinge, elapsedMs: 0, duration: 550 });'));
}

// 4 隠し部屋沈下退場: 場面切替で参照を捨てる(破棄は装飾リスト側)
{
  const src = read('js/hidden-rooms.ts');
  const clear = extractFn(src, 'clearHiddenRooms') || '';
  check('4 沈下退場の参照が場面切替で消える(沈下0.45秒は不変)',
    clear.includes('hiddenRoomSinkExits = [];')
    && src.includes('const HIDDEN_ROOM_WALL_SINK_SEC = 0.45;'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
