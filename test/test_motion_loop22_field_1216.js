// モーション点検ループ22(フィールド系統)の回帰テスト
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
const s9 = read('js/maze-stage9.ts');
const s10 = read('js/maze-stage10.ts');
const s13 = read('js/maze-stage13.ts');
const s1416 = read('js/maze-stage14-16.ts');
const s2 = read('js/maze-stage2.ts');
const s3 = read('js/maze-stage3.ts');
const s8 = read('js/maze-stage8.ts');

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

// 1 途中出現の宝箱: 小さい姿からせり上がり、終わりは等倍・高さ0(数値)
{
  const fns = loadFns(gen, ['fieldSmooth01', 'chestSpawnRiseScale01', 'chestSpawnRiseSinkY']);
  let ok = !!fns;
  if (ok) {
    const sc = fns.chestSpawnRiseScale01, sink = fns.chestSpawnRiseSinkY;
    // loop56追随: 開始scale0.35の二値出現へ最初の1/4だけ包絡を
    // 掛けたため開始はほぼ0(t>=0.25・中間・終端は従来どおり)
    ok = sc(0) <= 0.001 && sc(1) === 1
      && Math.abs(sc(0.5) - 0.675) < 1e-12
      && sc(0.05) < 0.36 && sc(0.95) > 0.99 // 両端はゆっくり
      && Math.abs(sink(0) + 0.35) < 1e-12 && sink(1) === 0
      && continuous(sc, 0, 1, 0.01) && continuous(sink, 0, 1, 0.01);
  }
  check('1 宝箱せり上がり包絡は連続で終端は等倍・高さ0(数値)', ok
    && gen.includes('const CHEST_SPAWN_RISE_MS = 450;')
    && gen.includes('riseIn: boolean = false')
    && gen.includes('if (riseIn) beginChestSpawnRise(mesh);')
    && gen.includes('chestSpawnRiseAnims.push({ mesh, elapsedMs: 0, duration: CHEST_SPAWN_RISE_MS });'));
}

// 2 途中出現の宝箱12か所が riseIn、初期配置は従来どおり
{
  check('2 秘密・落とし穴・紋章・記憶の扉・山・炭・試練報酬の箱はせり上がる',
    gen.includes('spawnChest(secret.x, secret.z, false, secret.id, false, true);')
    && gen.includes('spawnChest(x, z, false, id, false, true);')
    && s9.includes("spawnChest(-5.4, 7.2, false, 'stage9-crest-cache', false, true);")
    && s13.includes('true, STAGE13_MEMORY_DOOR_CHEST_ID, false, true);')
    && s1416.includes('spawnChest(cx, cz, false, chestId, false, true);')
    && s7.includes('spawnChest(x, z, false, `stage7-f1-coal-chest-${index}`, false, true);')
    && s10.includes('true, true) !== false;')
    && s6.includes("spawnChest(chestX, chestZ, false, 'stage6-f1-shell-secret', false, true);")
    && s8.includes("spawnChest(sx, sz, false, 'stage8-f1-secret-flour', false, true);")
    && s2.includes("'stage2-f1-secret-pond', false, true);")
    && s3.includes("'stage3-f1-fall-shelf-chest', false, true);")
    && s3.includes("'stage3-f1-secret-melon', false, true);")
    // ミミック化した箱にも包絡が伝わる
    && gen.includes('spawnSillyMimicChest(x, z, id, riseIn);')
    && gen.includes('spawnMimicChest(x, z, id, riseIn);'));
}

// 3 途中出現の敵4系統が追加出現のせり上がりを使う(判定・強さは不変)
{
  check('3 秘密の敵・チュートリアル敵・大群・炭の敵はせり上がる',
    gen.includes('if (secretEnemy) beginEnemySpawnRise(secretEnemy);')
    && gen.includes('if (tutorialSpawned) beginEnemySpawnRise(tutorialSpawned);')
    && gen.includes('if (swarmEnemy) beginEnemySpawnRise(swarmEnemy);')
    && s7.includes('(window as any).beginEnemySpawnRise(coalEnemy);')
    // せり上がりの長さ・開始倍率は従来どおり
    && gen.includes('const ENEMY_SPAWN_RISE_SEC = 0.55;')
    && gen.includes('const ENEMY_SPAWN_RISE_FROM = 0.35;'));
}

// 4 漂流瓶: 水面から浮き上がり、終わりは等倍・高さ0(数値)
{
  const fns = loadFns(s6, ['stage6BottleAppearScale01', 'stage6BottleAppearSinkY']);
  let ok = !!fns;
  if (ok) {
    const sc = fns.stage6BottleAppearScale01, sink = fns.stage6BottleAppearSinkY;
    ok = Math.abs(sc(0) - 0.35) < 1e-12 && sc(1) === 1
      && Math.abs(sink(0) + 0.3) < 1e-12 && sink(1) === 0
      && sc(0.05) < 0.36 && sc(0.95) > 0.99
      && continuous(sc, 0, 1, 0.01) && continuous(sink, 0, 1, 0.01);
  }
  check('4 漂流瓶の浮き上がり包絡は連続で終端は等倍・高さ0(数値)', ok
    && s6.includes('stage6Bottle = { mesh, x: bx, z: bz, hintUntil: 0, appearT: 0 };')
    && s6.includes('stage6Bottle.appearT = Math.min(1, stage6Bottle.appearT + Math.max(0, dt) / 0.6);')
    // 拾える判定・報酬は従来どおり即時
    && s6.includes('if (dist < 1.7) {')
    && s6.includes('stage6OpenBottle();'));
}

// 5 統合時の横展開: ボス報酬箱・夜の宝箱・隠し部屋の金箱も途中出現はせり上がり
{
  const bc = read('js/battle-commands.ts');
  const hr = read('js/hidden-rooms.ts');
  check('5 ボス報酬箱・夜の宝箱・隠し部屋金箱にriseInが渡る',
    bc.includes("isDragonVictory ? 'stage16-dragon-boss-reward-chest' : null, true, true)")
    && gen.includes('spawnChest(cellToWorldX(pick.c), cellToWorldZ(pick.r), false, id, false, true)')
    && hr.includes('spawnChest(x, z, true, `${room.id}-chest`, false, true)'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
