// 実りのオアシス: 敵隊形・重なり防止・外周制限・カメラ回帰テスト
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const eventSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'event-stage.ts'), 'utf8').replace(/\r\n/g, '\n');
const cameraSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'battle-camera.ts'), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function test(name, fn) { try { fn(); passed++; console.log('  [PASS] ' + name); } catch (e) { failed++; console.log('  [FAIL] ' + name + '\n         ' + e.message); } }
function extractRuntimeHelpers() {
  const formationStart = eventSrc.indexOf('const EVENT_GARDEN_FORMATIONS = [');
  const configStart = eventSrc.indexOf('const EVENT_GARDEN_FOE_MIN_DISTANCE =');
  const spawnStart = eventSrc.indexOf('function getEventGardenSpawnPoint(');
  const spacingStart = eventSrc.indexOf('function resolveEventGardenFoeSpacing(');
  const spawnEnd = eventSrc.indexOf('/** 敵同士の重なりをほどき', spawnStart);
  const spacingEnd = eventSrc.indexOf('/** 海賊ゾンビ1体をスポーン */', spacingStart);
  assert.ok(formationStart >= 0 && spawnStart > formationStart && spawnEnd > spawnStart && spacingStart > spawnEnd && spacingEnd > spacingStart, '配置・間隔補正関数が見つからない');
  const formationEnd = eventSrc.indexOf('];', formationStart) + 2;
  let source = eventSrc.slice(formationStart, formationEnd) + '\n' + eventSrc.slice(configStart, spawnStart) + '\n' + eventSrc.slice(spawnStart, spawnEnd) + '\n' + eventSrc.slice(spacingStart, spacingEnd);
  source = source
    .replace(/\]!/g, ']')
    .replace(/\]!/g, ']')
    .replace(/\(f: EventGardenFoe\)/g, '(f)')
    .replace(/\): \{ x: number; z: number; formation: string \}/g, ')')
    .replace(/\(foes: EventGardenFoe\[\], iterations: number = 8\): void/g, '(foes, iterations = 8)');
  const context = {};
  vm.runInNewContext(source + '\nthis.helpers = { EVENT_GARDEN_FORMATIONS, EVENT_GARDEN_FOE_MIN_DISTANCE, EVENT_GARDEN_FOE_MAX_RADIUS, getEventGardenSpawnPoint, resolveEventGardenFoeSpacing };', context);
  return context.helpers;
}

test('敵配置に5種類の隊形が定義される', () => {
  const block = eventSrc.match(/const EVENT_GARDEN_FORMATIONS = \[([\s\S]*?)\n\];/);
  assert.ok(block, '隊形定義が見つからない');
  for (const name of ['ring', 'wedge', 'flank', 'stagger', 'ambush']) assert.match(block[1], new RegExp(`name: '${name}'`));
});
test('初回の3体は同じ隊形に揃い、個体の再出現回数で次の隊形へ進む', () => {
  const h = extractRuntimeHelpers();
  const first = [0, 1, 2].map(seed => h.getEventGardenSpawnPoint({ seed, spawnCount: 0 }));
  assert.deepStrictEqual(first.map(p => p.formation), ['ring', 'ring', 'ring']);
  const next = h.getEventGardenSpawnPoint({ seed: 0, spawnCount: 1 });
  assert.strictEqual(next.formation, 'wedge');
  assert.notDeepStrictEqual([first[0].x, first[0].z], [next.x, next.z]);
});
test('同じ個体・同じ再出現回数なら配置を再現できる', () => {
  const h = extractRuntimeHelpers();
  const a = h.getEventGardenSpawnPoint({ seed: 2, spawnCount: 4 });
  const b = h.getEventGardenSpawnPoint({ seed: 2, spawnCount: 4 });
  assert.strictEqual(a.x, b.x);
  assert.strictEqual(a.z, b.z);
  assert.strictEqual(a.formation, 'ambush');
});
test('スポーン位置は島の外周制限より内側に収まる', () => {
  const h = extractRuntimeHelpers();
  for (let seed = 0; seed < 3; seed++) for (let count = 0; count < 5; count++) {
    const p = h.getEventGardenSpawnPoint({ seed, spawnCount: count });
    assert.ok(Math.hypot(p.x, p.z) < h.EVENT_GARDEN_FOE_MAX_RADIUS);
  }
});
test('敵同士が重なった場合は最小距離まで押し分ける', () => {
  const h = extractRuntimeHelpers();
  const foes = [
    { x: 0, z: 0, seed: 0, alive: true },
    { x: 0.2, z: 0, seed: 1, alive: true },
    { x: 0.4, z: 0, seed: 2, alive: true },
  ];
  h.resolveEventGardenFoeSpacing(foes, 8);
  for (let i = 0; i < foes.length; i++) for (let j = i + 1; j < foes.length; j++) {
    assert.ok(Math.hypot(foes[i].x - foes[j].x, foes[i].z - foes[j].z) >= h.EVENT_GARDEN_FOE_MIN_DISTANCE - 0.01);
  }
});
test('同じ座標に重なった敵でもNaNを発生させずに分離する', () => {
  const h = extractRuntimeHelpers();
  const foes = [{ x: 0, z: 0, seed: 0, alive: true }, { x: 0, z: 0, seed: 1, alive: true }];
  h.resolveEventGardenFoeSpacing(foes, 8);
  assert.ok(foes.every(f => Number.isFinite(f.x) && Number.isFinite(f.z)));
  assert.ok(Math.hypot(foes[0].x - foes[1].x, foes[0].z - foes[1].z) >= h.EVENT_GARDEN_FOE_MIN_DISTANCE - 0.01);
});
test('島の外周を越えた敵は安全半径内へ戻される', () => {
  const h = extractRuntimeHelpers();
  const foes = [{ x: 40, z: 0, seed: 0, alive: true }, { x: -50, z: 0, seed: 1, alive: true }];
  h.resolveEventGardenFoeSpacing(foes, 8);
  for (const f of foes) assert.ok(Math.hypot(f.x, f.z) <= h.EVENT_GARDEN_FOE_MAX_RADIUS + 1e-8);
});
test('10,000通りの配置で外周制限と敵同士の間隔を検証する', () => {
  const h = extractRuntimeHelpers();
  let state = 0x5eed1234;
  const random = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 0x100000000; };
  for (let sample = 0; sample < 10000; sample++) {
    const foes = Array.from({ length: 3 }, (_, seed) => ({
      x: (random() * 2 - 1) * 24,
      z: (random() * 2 - 1) * 24,
      seed,
      alive: true,
    }));
    h.resolveEventGardenFoeSpacing(foes, 8);
    for (const f of foes) assert.ok(Math.hypot(f.x, f.z) <= h.EVENT_GARDEN_FOE_MAX_RADIUS + 1e-7);
    for (let i = 0; i < foes.length; i++) for (let j = i + 1; j < foes.length; j++) {
      assert.ok(Math.hypot(foes[i].x - foes[j].x, foes[i].z - foes[j].z) >= h.EVENT_GARDEN_FOE_MIN_DISTANCE - 0.04, `sample=${sample}, pair=${i}-${j}`);
    }
  }
});
test('撃破済みの敵は押し分け計算から除外される', () => {
  const h = extractRuntimeHelpers();
  const foes = [{ x: 0, z: 0, seed: 0, alive: true }, { x: 0.1, z: 0, seed: 1, alive: false }];
  const before = { x: foes[1].x, z: foes[1].z };
  h.resolveEventGardenFoeSpacing(foes);
  assert.deepStrictEqual({ x: foes[1].x, z: foes[1].z }, before);
});
test('毎フレームの敵移動後に押し分け・外周補正を実行する', () => {
  assert.match(eventSrc, /resolveEventGardenFoeSpacing\(eventGardenFoes\)/);
  assert.ok(eventSrc.indexOf('resolveEventGardenFoeSpacing(eventGardenFoes)') > eventSrc.indexOf('eventGardenFoes.forEach(f => {', eventSrc.indexOf('function updateEventStageGarden')));
});
test('カメラは敵数と味方数の合計で段階的に画角を広げる', () => {
  assert.match(cameraSrc, /Math\.max\(1, enemyCount\) \+ Math\.max\(1, allyCount\)/);
  assert.match(cameraSrc, /totalSpread >= 7/);
  assert.match(cameraSrc, /totalSpread >= 5/);
  assert.match(cameraSrc, /totalSpread >= 3/);
});

console.log(`\n敵配置テスト: ${passed}件 合格 / ${failed}件 不合格`);
process.exit(failed ? 1 : 0);
