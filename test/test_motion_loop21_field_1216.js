// モーション点検ループ21(フィールド系統)の回帰テスト
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const { stripTypeScriptTypes } = require('node:module');
const strip = (src) => stripTypeScriptTypes(src);
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
let pass = 0, fail = 0;
function check(name, ok) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name); }
}
const gen = read('js/maze-generate.ts');
const s6 = read('js/maze-stage6.ts');
const s7 = read('js/maze-stage7.ts');
const s13 = read('js/maze-stage13.ts');
const s1416 = read('js/maze-stage14-16.ts');
const parasite = read('js/parasite-appearances.ts');
const main = read('js/main.ts');

function extractFn(src, name) {
  const m = src.match(new RegExp('function ' + name + '[\\s\\S]*?\\n\\}'));
  return m ? m[0] : null;
}
function loadFns(src, names) {
  const parts = names.map((n) => extractFn(src, n));
  if (parts.some((p) => !p)) return null;
  return new Function(strip(parts.join('\n')) + '; return {' + names.join(',') + '};')();
}
function continuous(fn, from, to, maxStep) {
  let prev = fn(from);
  for (let t = from + 0.001; t <= to; t += 0.001) {
    const k = fn(t);
    if (Math.abs(k - prev) > maxStep) return false;
    prev = k;
  }
  return true;
}

// 1 寄生虫: 縦持ち分を繰り延べ、大きさは位置と同じ緩急(長さ・端は不変)
{
  const fns = loadFns(parasite, ['parasiteEaseInOut']);
  let ok = !!fns;
  if (ok) {
    const e = fns.parasiteEaseInOut;
    ok = e(0) === 0 && e(1) === 1 && Math.abs(e(0.5) - 0.5) < 1e-12
      && e(0.1) < 0.1 && e(0.9) > 0.9 // 出だし・止まり際はゆっくり
      && continuous(e, 0, 1, 0.01);
  }
  check('1 寄生虫の大きさ緩急と縦持ち繰り延べ(数値)', ok
    && parasite.includes('app.scaleK = a.from + (a.to - a.from) * parasiteEaseInOut(p);')
    && parasite.includes('function parasiteNotePortraitFrozenMs(ms: number): void {')
    && parasite.includes('app.startedAt += shift;')
    && parasite.includes('if (app.posAnim) app.posAnim.t0 += shift;')
    && parasite.includes('if (app.scaleAnim) app.scaleAnim.t0 += shift;')
    && parasite.includes('(window as any).parasiteNotePortraitFrozenMs = parasiteNotePortraitFrozenMs;')
    && main.includes('(window as any).parasiteNotePortraitFrozenMs(Math.max(0, dt) * 1000);')
    // 登場の長さは従来どおり
    && parasite.includes('startParasiteScaleAnim(app, 1, at, 800);')
    && parasite.includes('startParasitePosAnim(app, { x: tp.x + 0.55, y: 0, z: tp.z - 0.3 }, at, 1400);'));
}

// 2 宝箱きらめき: 入りは濃さ0・小さく、頂点1と終わり0・500msは不変
{
  const fns = loadFns(gen, ['fieldSmooth01', 'chestSparkleOpacity01', 'chestSparkleScale01']);
  let ok = !!fns;
  if (ok) {
    const op = fns.chestSparkleOpacity01, sc = fns.chestSparkleScale01;
    ok = op(0) === 0 && Math.abs(op(0.15) - 1) < 1e-12 && op(1) === 0
      // loop44追随: 線形だった尾を包絡にしたため中間の濃さが変わる
      // (頂点1・中間0.575で0.5・終端0・500msは不変)
      && Math.abs(op(0.575) - 0.5) < 1e-12
      && Math.abs(sc(0) - 0.35) < 1e-12
      && Math.abs(sc(0.15) - (1 + 0.15 * 3.2)) < 1e-12 // 包絡明けは従来線
      && Math.abs(sc(1) - 4.2) < 1e-12
      && continuous(op, 0, 1, 0.02) && continuous(sc, 0, 1, 0.05);
  }
  check('2 宝箱きらめきの入り包絡は連続で頂点・終端不変(数値)', ok
    && gen.includes('opacity: 0 })')
    && gen.includes('sparkle.scale.setScalar(chestSparkleScale01(0));')
    && gen.includes('a.sparkle.material.opacity = chestSparkleOpacity01(t);')
    && gen.includes('chestSparkleAnims.push({ sparkle, elapsedMs: 0, duration: 500 });')
    && gen.includes('openingChestAnims.push({ hinge, elapsedMs: 0, duration: 550 });'));
}

// 3 追加出現の土煙: 入りは濃さ0、頂点0.4と終わり0・せり上がり0.55秒は不変
{
  const fns = loadFns(gen, ['fieldSmooth01', 'enemySpawnDustOpacity01', 'enemySpawnDustScale01']);
  let ok = !!fns;
  if (ok) {
    const op = fns.enemySpawnDustOpacity01, sc = fns.enemySpawnDustScale01;
    ok = op(0) === 0 && Math.abs(op(0.15) - 0.4) < 1e-12 && op(1) === 0
      && Math.abs(sc(0) - 0.7 * 0.55) < 1e-12
      && Math.abs(sc(0.15) - (0.7 + 0.15 * 1.1)) < 1e-12
      && Math.abs(sc(1) - 1.8) < 1e-12
      && continuous(op, 0, 1, 0.01) && continuous(sc, 0, 1, 0.02);
  }
  check('3 土煙の入り包絡は連続で頂点・終端不変(数値)', ok
    && gen.includes('const ENEMY_SPAWN_RISE_SEC = 0.55;')
    && gen.includes('const ENEMY_SPAWN_RISE_FROM = 0.35;')
    && gen.includes('opacity: 0, depthWrite: false')
    && gen.includes('d.mesh.material.opacity = enemySpawnDustOpacity01(p);'));
}

// 4 消失フェードは両端で速度0、長さ0.6秒と浮き上がり0.3は不変
{
  const fns = loadFns(gen, ['fieldSmooth01', 'enemyMeshFadeOpacity01']);
  let ok = !!fns;
  if (ok) {
    const op = fns.enemyMeshFadeOpacity01;
    ok = op(0) === 1 && op(1) === 0 && Math.abs(op(0.5) - 0.5) < 1e-12
      && op(0.05) > 0.99 && op(0.95) < 0.01
      && continuous(op, 0, 1, 0.01);
  }
  check('4 消失フェードの残り濃さは連続(数値)', ok
    && gen.includes('enemyMeshFades.push({ mesh, t: 0, duration: 0.6, baseY: mesh.position.y, mats, lights });') // loop30: 光も同じ残り率で落とす
    && gen.includes('f.mesh.position.y = f.baseY + fieldSmooth01(p) * 0.3;')
    && gen.includes('(window as any).beginEnemyMeshFadeOut = beginEnemyMeshFadeOut;'));
}

// 5 二値消失していた4か所が共通フェードへ(判定・報酬は即時のまま)
{
  check('5 大砲B・山・かけら・漂流瓶はフェードで消える', 
    s1416.includes("(window as any).beginEnemyMeshFadeOut(target.ref.mesh);")
    && s1416.includes('target.ref.alive = false;')
    && s1416.includes("(window as any).beginEnemyMeshFadeOut(secret.mesh);")
    // ループ22追随: 山の宝箱は途中出現のせり上がり(riseIn)付きになった
    && s1416.includes('spawnChest(cx, cz, false, chestId, false, true);')
    && s13.includes("(window as any).beginEnemyMeshFadeOut(secret.mesh);")
    && s13.includes('storyFlags[flag] = true;')
    && s6.includes("(window as any).beginEnemyMeshFadeOut(bottle.mesh);")
    && s6.includes('stage6Bottle = null;')
    // 旧来の即時除去が残っていない(フォールバック側の除去は許容)
    && !s1416.includes('window.scene.remove(target.ref.mesh);\n        // 2026/12/16 修正(モーション点検ループ13'));
}

// 6 フレームレート依存lerp: 60fps係数は従来一致、収束はFPSによらない
{
  const fns = loadFns(gen, ['fieldFrameRateLerpK']);
  let ok = !!fns;
  if (ok) {
    const k = fns.fieldFrameRateLerpK;
    ok = Math.abs(k(1 / 60) - 10 / 60) < 0.001 // 60fpsの手触りは従来どおり
      && k(0) === 0
      && k(0.1) < 1; // 低FPSでも1に吸着しない
    // 1秒後の残りはFPSによらずほぼ同じ
    const rests = [10, 30, 60, 120].map((fps) => {
      let v = 0;
      for (let i = 0; i < fps; i++) v += (1 - v) * k(1 / fps);
      return 1 - v;
    });
    ok = ok && Math.max(...rests) - Math.min(...rests) < 0.001;
  }
  check('6 階段・火柱のlerpは指数係数でFPS非依存(数値)', ok
    && gen.includes('const k = fieldFrameRateLerpK(dt || 0.016);')
    && !gen.includes('const k = Math.min(1, (dt || 0.016) * 10);')
    && s7.includes('(window as any).fieldFrameRateLerpK(dt)')
    && !s7.includes('flame.scale.y += (targetY - flame.scale.y) * Math.min(1, dt * 10);'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
