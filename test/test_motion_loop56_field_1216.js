// モーション点検ループ56(フィールド系統)の回帰テスト
// 対象:
// 1. 追加出現の敵本体が沈み込み無しで scale0.35(身長1.5なら高さ
//    約0.52)で二値出現していた(最初の1/4だけ包絡)
// 2. 途中出現の宝箱が沈み込み0.35でも本体天面(高さ0.084)と目印
//    マーカー(高さ0.28・半径0.056)が scale0.35 で二値出現していた
//    (最初の1/4だけ包絡)
// 3. 落とし穴の穴が開始の割れ目 scale0.15(幅0.33〜0.36)で二値
//    出現していた(落下の最初の10%だけ包絡、3系統共通)
// いずれも演出長・終端値・判定・報酬・速度は不変。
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
function loadFns(file, names, extra = '') {
  const src = read(file);
  const parts = names.map((n) => extractFn(src, n));
  if (parts.some((p) => !p)) return null;
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(stripTypeScriptTypes(extra + parts.join('\n'))
    + '\nthis.__fns = {' + names.join(',') + '};', ctx);
  return ctx.__fns;
}
const smooth = (p) => { const c = Math.max(0, Math.min(1, p)); return c * c * (3 - 2 * c); };

// 1 敵本体: 旧方式は開始0.35。新方式は開始ほぼ0、p>=0.25 は旧方式と
//   完全一致、終端1、単調増加。
{
  const fns = loadFns('js/maze-generate.ts',
    ['fieldSmooth01', 'enemySpawnRiseScale01'],
    'const ENEMY_SPAWN_RISE_FROM = 0.35;\n');
  const oldScale = (p) => 0.35 + 0.65 * (1 - Math.pow(1 - p, 3));
  let ok = !!fns && near(oldScale(0), 0.35);
  const f = fns && fns.enemySpawnRiseScale01;
  ok = ok && f(0) <= 0.001 && near(f(1), 1) && f(1 / 60 / 0.55) < 0.02;
  for (const p of [0.25, 0.4, 0.6, 0.85, 1]) ok = ok && near(f(p), oldScale(p), 1e-12);
  let mono = true, prev = -Infinity;
  for (let p = 0; p <= 1; p += 0.01) {
    const v = f(p);
    if (v < prev - 1e-12) mono = false;
    prev = v;
  }
  ok = ok && mono;
  check('1 追加出現の敵はほぼ0から出て、1/4以降と終端は従来どおり', ok);
  const src = read('js/maze-generate.ts');
  check('1 せり上がり0.55秒・開始倍率定数・土煙は不変',
    src.includes('const ENEMY_SPAWN_RISE_SEC = 0.55;')
    && src.includes('const ENEMY_SPAWN_RISE_FROM = 0.35;')
    && src.includes('const s = fullScale * enemySpawnRiseScale01(0);')
    && src.includes('const s = rise.fullScale * enemySpawnRiseScale01(p);'));
}

// 2 宝箱: 旧方式は開始0.35(マーカー高さ0.28)。新方式は開始ほぼ0、
//   t>=0.25 は旧方式と完全一致、中間0.675・終端1・沈み込みは不変。
{
  const fns = loadFns('js/maze-generate.ts',
    ['fieldSmooth01', 'chestSpawnRiseScale01', 'chestSpawnRiseSinkY']);
  const oldScale = (t) => 0.35 + 0.65 * smooth(t);
  let ok = !!fns && near(1.8 * oldScale(0) - 0.35, 0.28, 1e-12);
  const f = fns && fns.chestSpawnRiseScale01;
  ok = ok && f(0) <= 0.001 && near(f(0.5), 0.675, 1e-12) && near(f(1), 1);
  for (const t of [0.25, 0.4, 0.6, 0.85, 1]) ok = ok && near(f(t), oldScale(t), 1e-12);
  ok = ok && near(fns.chestSpawnRiseSinkY(0), -0.35) && near(fns.chestSpawnRiseSinkY(1), 0);
  check('2 途中出現の宝箱はほぼ0から出て、1/4以降・沈み込みは従来どおり', ok);
  const src = read('js/maze-generate.ts');
  check('2 せり上がり450ms・riseIn配線は不変',
    src.includes('const CHEST_SPAWN_RISE_MS = 450;')
    && src.includes('if (riseIn) beginChestSpawnRise(mesh);')
    && src.includes('const s0 = chestSpawnRiseScale01(0);'));
}

// 3 落とし穴の穴: 旧方式は開始0.15。新方式は開始0、t01>=0.1 は旧方式と
//   完全一致、0.45以降1、単調増加。
{
  const fns = loadFns('js/maze-generate.ts', ['pitfallHoleOpen01']);
  const oldOpen = (t01) => 0.15 + 0.85 * smooth(t01 / 0.45);
  let ok = !!fns && near(oldOpen(0), 0.15) && near(2.2 * oldOpen(0), 0.33, 1e-12);
  const f = fns && fns.pitfallHoleOpen01;
  ok = ok && near(f(0), 0) && near(f(-1), 0) && near(f(0.45), 1) && near(f(1), 1);
  for (const t of [0.1, 0.225, 0.35, 0.45, 0.8]) ok = ok && near(f(t), oldOpen(t), 1e-12);
  let mono = true, prev = -Infinity;
  for (let t = 0; t <= 1; t += 0.01) {
    const v = f(t);
    if (v < prev - 1e-12) mono = false;
    prev = v;
  }
  ok = ok && mono;
  check('3 落とし穴の穴は0から開き、落下10%以降と終端は従来どおり', ok);
  const src = read('js/maze-generate.ts');
  const s3 = read('js/maze-stage3.ts');
  check('3 落下時間・3系統の配線は不変',
    src.includes('const PITFALL_FALL_MS = 600;')
    && src.includes('fs.pitfall.hole.scale.set(k, 1, k);')
    && src.includes('(pit as any).hole.scale.set(k, k, 1);')
    && s3.includes('stage3RipeFall.floor.hole.scale.set(k, 1, k);'));
}

// ループ49〜55の再発確認(対策コードが残っていること)
{
  const gen = read('js/maze-generate.ts');
  const main = read('js/main.ts');
  const weather = read('js/weather-time.ts');
  const sailing = read('js/sailing.ts');
  const s6 = read('js/maze-stage6.ts');
  const s11 = read('js/maze-stage11.ts');
  const s14 = read('js/maze-stage14-16.ts');
  check('回帰 木の震え・金皿門発光・雲端包絡(loop55)が残っている',
    gen.includes('crackedSecretShakeRotZ')
    && s6.includes('stage6GoldGateGlow')
    && sailing.includes('sailCloudEdgeOpacity01'));
  check('回帰 雨の包み込み剰余方式(loop54)が残っている',
    weather.includes('rainWrapAroundCamera'));
  check('回帰 亡霊マーカー倍率(loop54)が残っている',
    s11.includes('loop54') && gen.includes('alertFadeMul01'));
  check('回帰 開封きらめき場面残留対策(loop53)が残っている',
    gen.includes('clearChestAnimations(); // loop53'));
  check('回帰 樽傾き包絡(loop52)が残っている',
    s14.includes('ship101WashupTiltRad(w.appearT); // loop52'));
  check('回帰 ボス会話の壁/霧blend(loop49)が残っている',
    main.includes('ループ49'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
