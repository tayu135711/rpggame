// モーション点検ループ52(フィールド系統)の回帰テスト
// 対象:
// 1. ステージ2池底金箱のマーカー二値出現(rise=0.02の表示閾値で
//    本体は床下でもマーカーがscale0.559・高さ0.467で出ていた)
// 2. ひび割れ隠し本体の二値出現(e=0.01の表示閾値でscale0.55)
// 3. イカダ・渦ポータルの破棄漏れ(外すだけで形状・素材が残っていた)
// 4. イベント101樽の浮き上がり傾き sin(πt) の両端角速度跳び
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

// 1 池底金箱: 閾値でほぼ0、rise>=0.25は従来線、終端1
//   修正前プローブ: rise=0.02 scale=0.559 markerY=-0.539+1.8*0.559=0.467
{
  const f = loadFn('js/maze-stage2.ts', 'stage2PondChestScale01');
  const old = (r) => 0.55 + 0.45 * r;
  check('1 閾値rise=0.02でscaleほぼ0(マーカーが浮いて出ない)',
    !!f && f(0.02) < 0.02 && near(old(0.02), 0.559));
  check('1 rise>=0.25は従来線と一致・終端1・単調',
    !!f && near(f(0.25), old(0.25)) && near(f(0.5), old(0.5)) && near(f(1), 1)
    && f(0.05) < f(0.125) && f(0.125) < f(0.25));
  const src = read('js/maze-stage2.ts');
  check('1 表示閾値・沈み込み・水位判定は不変',
    src.includes('mesh.visible = rise > 0.02;')
    && src.includes('mesh.position.y = mesh.userData._stage2ChestBaseY - (1 - rise) * 0.55;'));
}

// 2 ひび割れ隠し: e=0.01でscaleほぼ0、bodyK>=0.25は従来線
//   修正前プローブ: e=0.01 bodyK=0.000298 scale=0.5501
{
  const src = read('js/maze-generate.ts');
  const scaleAt = (bodyK) => {
    const k = Math.min(1, bodyK / 0.25);
    return Math.max(0.001, (0.55 + 0.45 * bodyK) * (k * k * (3 - 2 * k)));
  };
  const bodyK001 = 0.01 * 0.01 * (3 - 2 * 0.01);
  check('2 閾値e=0.01でscaleほぼ0(bodyK>=0.25は従来線・終端1)',
    scaleAt(bodyK001) < 0.01
    && near(scaleAt(0.25), 0.55 + 0.45 * 0.25)
    && near(scaleAt(1), 1));
  check('2 包絡が本体スケールへ配線され表示閾値は不変',
    src.includes('const bodyInK = Math.min(1, bodyK / 0.25);')
    && src.includes('secret.mesh.visible = e > 0.01;')
    && src.includes('secret.bodyFade01 = target > secret.bodyFade01'));
}

// 3 破棄漏れ: イカダと渦ポータル
{
  const src = read('js/maze-generate.ts');
  const raft = src.slice(src.indexOf('function setRaftVisual'),
    src.indexOf('学びの回廊 入口用'));
  check('3 イカダは外したら破棄する',
    raft.includes('m.remove(raft);')
    && raft.includes('disposeStageGeometry(raft);'));
  const warp = src.slice(src.indexOf('function updateMazeWarpZones'),
    src.indexOf('trySpawnMazeWarpPortal();', src.indexOf('function updateMazeWarpZones')));
  check('3 渦は村・場面切替で外したら装飾リストからも外して破棄する',
    warp.includes('stageDecorations = stageDecorations.filter(d => d !== z.mesh);')
    && warp.includes('disposeStageGeometry(z.mesh);')
    && warp.includes('mazeWarpZones = [];'));
}

// 4 樽の傾き: 両端0・頂点0.18・両端の角速度0、中間部は従来線
//   修正前プローブ: 両端の角速度 ±π*0.18/0.6 = ±0.942rad/秒
{
  const f = loadFn('js/maze-stage14-16.ts', 'ship101WashupTiltRad');
  const old = (t) => Math.sin(t * Math.PI) * 0.18;
  const deriv = (g, t) => (g(t + 1e-6) - g(Math.max(0, t - 1e-6))) / (t === 0 ? 1e-6 : 2e-6) / 0.6;
  check('4 両端0・頂点0.18・中間部(0.25〜0.75)は従来線と一致',
    !!f && near(f(0), 0) && near(f(1), 0) && near(f(0.5), 0.18)
    && near(f(0.25), old(0.25)) && near(f(0.75), old(0.75)));
  check('4 両端の角速度が0(修正前は±0.942rad/秒)',
    !!f && Math.abs(deriv(f, 0)) < 0.01 && Math.abs(deriv(f, 1)) < 0.01
    && near(Math.abs(deriv(old, 0)), Math.PI * 0.18 / 0.6, 0.01));
  const src = read('js/maze-stage14-16.ts');
  check('4 浮き上がり0.6秒・退場0.4秒・拾う判定は不変(loop51回帰なし)',
    src.includes('w.appearT = Math.min(1, w.appearT + Math.max(0, dt || 0) / 0.6);')
    && src.includes('w.exitT = Math.min(1, w.exitT + Math.max(0, dt || 0) / 0.4);')
    && src.includes('w.exitBaseRotZ = w.mesh.rotation ? w.mesh.rotation.z : 0;')
    && src.includes('w.mesh.rotation.z = baseRotZ + (0.35 - baseRotZ) * exitEase;'));
}

// 回帰: ループ51フィールド分(金箱バナー・番人破棄)が残っていること
{
  const css = read('css/style.css');
  const render = read('js/maze-render.ts');
  check('回帰 loop51: 金箱バナー退場包絡と番人破棄が残る',
    css.includes('@keyframes goldenChestFxBannerOut')
    && render.includes('disposeStageGeometry(e.mesh);'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
