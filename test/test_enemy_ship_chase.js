/*
  敵船の追跡行動 (2026/12/07 追加) の回帰テスト
  - モード遷移 (発見距離で追跡へ / 離れたら帰還へ / 帰還完了で巡回へ / 猶予中は追わない)
  - 追跡速度が自船の最高速度より遅いこと (全速で逃げれば振り切れる)
  - 逃走・捕捉・横切り逃げのシミュレーション
  - 陸地 (港の島) に入らないこと、海域の外に出ないこと
  - 配線の静的チェック (追跡モード・HUD表示・あそびかた・既存仕様の維持)
  実行方法: node test/test_enemy_ship_chase.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const sailing = read('js/sailing.ts');
const indexHtml = read('index.html');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

function extractFunction(src, name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('function not found: ' + name);
  const paren = src.indexOf('(', start);
  let pDepth = 0, closeParen = -1;
  for (let i = paren; i < src.length; i++) {
    if (src[i] === '(') pDepth++;
    else if (src[i] === ')') { pDepth--; if (pDepth === 0) { closeParen = i; break; } }
  }
  if (closeParen < 0) throw new Error('unbalanced parens: ' + name);
  const candidates = [];
  for (let i = closeParen + 1; i < src.length && candidates.length < 5; i++) {
    if (src[i] === '{') candidates.push(i);
  }
  for (const brace of candidates) {
    let depth = 0, end = -1;
    for (let i = brace; i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') { depth--; if (depth === 0) { end = i; break; } }
    }
    if (end < 0) continue;
    const slice = src.slice(start, end + 1);
    try {
      const code = transformSync('extract.ts', slice);
      if (!code.errors.length && code.code.includes('function ' + name)) return slice;
    } catch (e) { /* 次の候補へ */ }
  }
  throw new Error('body not found: ' + name);
}
function extractConst(src, marker, endMarker) {
  const start = src.indexOf(marker);
  if (start < 0) throw new Error('const not found: ' + marker);
  const end = src.indexOf(endMarker, start);
  if (end < 0) throw new Error('end marker not found: ' + marker);
  return src.slice(start, end + endMarker.length);
}
function runBundle(bundleSrc, globals) {
  const ctx = vm.createContext({ console, Math, ...globals });
  const code = transformSync('bundle.ts', bundleSrc);
  if (code.errors.length) throw new Error(code.errors.map((e) => e.message).join('\n'));
  vm.runInContext(code.code, ctx, { filename: 'bundle.ts' });
  return ctx;
}

const bundle = [
  extractConst(sailing, 'const SAIL_MAX_SPEED', ';'),
  extractConst(sailing, 'const SAIL_AREAS', '];'),
  extractConst(sailing, 'const SAIL_PORTS', '];'),
  extractConst(sailing, 'const SAIL_ROCKS', '];'),
  extractConst(sailing, 'const SAIL_GATES', '];'),
  extractConst(sailing, 'const SAIL_HUB_KEEP_OUT', ';'),
  extractFunction(sailing, 'sailAreaById'),
  extractFunction(sailing, 'sailAngleDiff'),
  extractFunction(sailing, 'sailTurnToward'),
  extractFunction(sailing, 'sailApproachSpeed'),
  extractFunction(sailing, 'sailPushOutOfCircles'),
  extractFunction(sailing, 'sailClampToSea'),
  extractFunction(sailing, 'sailClampToArea'),
  extractConst(sailing, 'const SAIL_ENEMY_SHIPS', '];'),
  extractConst(sailing, 'const SAIL_ENEMY_SHIP_RADIUS', ';'),
  extractConst(sailing, 'const SAIL_ENEMY_SHIP_IMMUNITY_MS', ';'),
  extractConst(sailing, 'const SAIL_ENEMY_SHIP_RESPAWN_SEC', ';'),
  extractConst(sailing, 'const SAIL_ENEMY_SHIP_DETECT_RADIUS', ';'),
  extractConst(sailing, 'const SAIL_ENEMY_SHIP_GIVEUP_RADIUS', ';'),
  extractConst(sailing, 'const SAIL_ENEMY_SHIP_CHASE_SPEED_MULT', ';'),
  extractConst(sailing, 'const SAIL_ENEMY_SHIP_CHASE_TURN_RATE', ';'),
  extractConst(sailing, 'const SAIL_ENEMY_SHIP_CHASE_ACCEL_TAU', ';'),
  extractConst(sailing, 'const SAIL_ENEMY_SHIP_RETURN_SPEED', ';'),
  extractConst(sailing, 'const SAIL_ENEMY_SHIP_HULL_RADIUS', ';'),
  extractFunction(sailing, 'sailEnemyShipPatrolPos'),
  extractFunction(sailing, 'sailEnemyShipNextMode'),
  extractFunction(sailing, 'sailEnemyShipChaseSpeed'),
  extractFunction(sailing, 'sailEnemyShipSteer'),
].join('\n');
const ctx = runBundle(bundle, {});
const exported = vm.runInContext(`({
  SAIL_MAX_SPEED, SAIL_AREAS, SAIL_PORTS, SAIL_ROCKS, SAIL_GATES, SAIL_HUB_KEEP_OUT,
  SAIL_ENEMY_SHIPS, SAIL_ENEMY_SHIP_RADIUS, SAIL_ENEMY_SHIP_IMMUNITY_MS,
  SAIL_ENEMY_SHIP_RESPAWN_SEC, SAIL_ENEMY_SHIP_DETECT_RADIUS, SAIL_ENEMY_SHIP_GIVEUP_RADIUS,
  SAIL_ENEMY_SHIP_CHASE_SPEED_MULT, SAIL_ENEMY_SHIP_CHASE_TURN_RATE,
  SAIL_ENEMY_SHIP_CHASE_ACCEL_TAU, SAIL_ENEMY_SHIP_RETURN_SPEED, SAIL_ENEMY_SHIP_HULL_RADIUS,
  sailAreaById, sailApproachSpeed, sailPushOutOfCircles, sailClampToArea,
  sailEnemyShipPatrolPos, sailEnemyShipNextMode, sailEnemyShipChaseSpeed, sailEnemyShipSteer,
})`, ctx);
const {
  SAIL_MAX_SPEED, SAIL_PORTS, SAIL_ROCKS, SAIL_GATES, SAIL_HUB_KEEP_OUT,
  SAIL_ENEMY_SHIPS, SAIL_ENEMY_SHIP_RADIUS, SAIL_ENEMY_SHIP_IMMUNITY_MS,
  SAIL_ENEMY_SHIP_RESPAWN_SEC, SAIL_ENEMY_SHIP_DETECT_RADIUS, SAIL_ENEMY_SHIP_GIVEUP_RADIUS,
  SAIL_ENEMY_SHIP_CHASE_SPEED_MULT, SAIL_ENEMY_SHIP_CHASE_TURN_RATE,
  SAIL_ENEMY_SHIP_CHASE_ACCEL_TAU, SAIL_ENEMY_SHIP_RETURN_SPEED, SAIL_ENEMY_SHIP_HULL_RADIUS,
  sailAreaById, sailApproachSpeed, sailPushOutOfCircles, sailClampToArea,
  sailEnemyShipPatrolPos, sailEnemyShipNextMode, sailEnemyShipChaseSpeed, sailEnemyShipSteer,
} = exported;

console.log('--- 追跡の定数 ---');
check('発見距離は28', SAIL_ENEMY_SHIP_DETECT_RADIUS === 28, `=${SAIL_ENEMY_SHIP_DETECT_RADIUS}`);
check('諦める距離は44 (発見距離より大きい)',
  SAIL_ENEMY_SHIP_GIVEUP_RADIUS === 44 && SAIL_ENEMY_SHIP_GIVEUP_RADIUS > SAIL_ENEMY_SHIP_DETECT_RADIUS,
  `=${SAIL_ENEMY_SHIP_GIVEUP_RADIUS}`);
check('追跡速度は自船最高速度の82% (天候1.0で8.61 < 10.5)',
  Math.abs(sailEnemyShipChaseSpeed(1) - SAIL_MAX_SPEED * 0.82) < 1e-9
  && sailEnemyShipChaseSpeed(1) < SAIL_MAX_SPEED,
  `chase=${sailEnemyShipChaseSpeed(1)} max=${SAIL_MAX_SPEED}`);
check('天候で自船が遅くなっても追跡速度の方が遅い (倍率0.7でも82%を保つ)',
  sailEnemyShipChaseSpeed(0.7) < SAIL_MAX_SPEED * 0.7,
  `chase=${sailEnemyShipChaseSpeed(0.7)} player=${SAIL_MAX_SPEED * 0.7}`);
check('接触距離4.2・猶予20秒・再出現90秒は従来通り',
  SAIL_ENEMY_SHIP_RADIUS === 4.2 && SAIL_ENEMY_SHIP_IMMUNITY_MS === 20000 && SAIL_ENEMY_SHIP_RESPAWN_SEC === 90);

console.log('--- モード遷移 ---');
check('巡回中: 発見距離の外では追わない',
  sailEnemyShipNextMode('patrol', SAIL_ENEMY_SHIP_DETECT_RADIUS + 1, 0, true) === 'patrol');
check('巡回中: 発見距離内に入ると追跡へ',
  sailEnemyShipNextMode('patrol', SAIL_ENEMY_SHIP_DETECT_RADIUS, 0, true) === 'chase');
check('巡回中: 猶予中 (canChase=false) は発見距離内でも追わない',
  sailEnemyShipNextMode('patrol', 10, 0, false) === 'patrol');
check('追跡中: 諦める距離以内は追い続ける',
  sailEnemyShipNextMode('chase', SAIL_ENEMY_SHIP_GIVEUP_RADIUS, 0, true) === 'chase');
check('追跡中: 諦める距離を超えたら帰還へ',
  sailEnemyShipNextMode('chase', SAIL_ENEMY_SHIP_GIVEUP_RADIUS + 0.1, 0, true) === 'return');
check('追跡中: 追跡不可 (猶予・戦闘中など) になったら帰還へ',
  sailEnemyShipNextMode('chase', 10, 0, false) === 'return');
check('帰還中: 巡回点へ着いたら巡回へ',
  sailEnemyShipNextMode('return', 60, 0.6, true) === 'patrol');
check('帰還中: 巡回点から離れている間は帰還を続ける',
  sailEnemyShipNextMode('return', 60, 5, true) === 'return');
check('帰還中: プレイヤーを再発見したら追跡へ戻る',
  sailEnemyShipNextMode('return', SAIL_ENEMY_SHIP_DETECT_RADIUS, 5, true) === 'chase');
check('沈没・離脱・不在のモードは遷移判定で変えない',
  ['sinking', 'leaving', 'gone'].every(m => sailEnemyShipNextMode(m, 1, 0, true) === m));

// 追跡シミュレーションの共通部品 (実コードの操舵・加速・遷移を使う)
function simulateChase(opts) {
  const dt = 1 / 60;
  const area = sailAreaById(1);
  const def = SAIL_ENEMY_SHIPS[0];
  const [sx, sz, sh] = sailEnemyShipPatrolPos(def, 0);
  let ex = opts.enemyX !== undefined ? opts.enemyX : sx;
  let ez = opts.enemyZ !== undefined ? opts.enemyZ : sz;
  let eh = opts.enemyHeading !== undefined ? opts.enemyHeading : sh;
  let px = opts.playerX, pz = opts.playerZ;
  let mode = 'patrol';
  let speed = 0;
  let minDist = Infinity;
  let contactAt = -1;
  let gaveUpAt = -1;
  let minLandDist = Infinity;
  const obstacles = [];
  if (opts.withLand) {
    obstacles.push({ x: 0, z: 0, r: SAIL_HUB_KEEP_OUT });
    SAIL_PORTS.filter(p => p.areaId === 1).forEach(p => obstacles.push({ x: p.x, z: p.z, r: p.landRadius }));
    SAIL_ROCKS.filter(r => r.areaId === 1).forEach(r => obstacles.push({ x: r.x, z: r.z, r: r.r }));
    SAIL_GATES.filter(g => g.areaId === 1).forEach(g => obstacles.push({ x: g.x, z: g.z, r: 5.0 }));
  }
  const steps = Math.round(opts.seconds / dt);
  for (let i = 0; i < steps; i++) {
    const t = i * dt;
    // プレイヤーの移動 (opts.playerMove が [vx, vz] を返す)
    const [vx, vz] = opts.playerMove(t, px, pz);
    px += vx * dt; pz += vz * dt;
    const dist = Math.hypot(px - ex, pz - ez);
    minDist = Math.min(minDist, dist);
    const [ppx, ppz] = sailEnemyShipPatrolPos(def, 0);
    const next = sailEnemyShipNextMode(mode, dist, Math.hypot(ppx - ex, ppz - ez), true);
    if (next !== mode) {
      if (next === 'chase' && mode === 'patrol') speed = def.patrolR * def.patrolSpeed;
      if (next === 'return' && mode === 'chase' && gaveUpAt < 0) gaveUpAt = t;
      mode = next;
    }
    if (mode === 'chase' || mode === 'return') {
      const target = mode === 'chase' ? sailEnemyShipChaseSpeed(1) : SAIL_ENEMY_SHIP_RETURN_SPEED;
      speed = sailApproachSpeed(speed, target, SAIL_ENEMY_SHIP_CHASE_ACCEL_TAU, dt);
      const tx = mode === 'chase' ? px : ppx;
      const tz = mode === 'chase' ? pz : ppz;
      [ex, ez, eh] = sailEnemyShipSteer(ex, ez, eh, tx, tz, speed, SAIL_ENEMY_SHIP_CHASE_TURN_RATE, dt);
      if (opts.withLand) {
        [ex, ez] = sailPushOutOfCircles(ex, ez, obstacles, SAIL_ENEMY_SHIP_HULL_RADIUS);
        [ex, ez] = sailClampToArea(ex, ez, area);
        for (const o of obstacles) {
          minLandDist = Math.min(minLandDist, Math.hypot(ex - o.x, ez - o.z) - o.r);
        }
      }
    }
    const d2 = Math.hypot(px - ex, pz - ez);
    minDist = Math.min(minDist, d2);
    if (contactAt < 0 && d2 <= SAIL_ENEMY_SHIP_RADIUS) contactAt = t;
  }
  return { minDist, contactAt, gaveUpAt, mode, ex, ez, minLandDist, area };
}

console.log('--- 追跡シミュレーション ---');
// 全速でまっすぐ逃げる: 接触せず、やがて諦める
{
  const def = SAIL_ENEMY_SHIPS[0];
  const [sx, sz, sh] = sailEnemyShipPatrolPos(def, 0);
  const r = simulateChase({
    seconds: 40, playerX: sx + 20, playerZ: sz,
    playerMove: () => [SAIL_MAX_SPEED, 0],
  });
  check('全速で逃げれば接触しない', r.contactAt < 0 && r.minDist > SAIL_ENEMY_SHIP_RADIUS,
    `minDist=${r.minDist.toFixed(2)} contactAt=${r.contactAt}`);
  check('全速で逃げれば諦めて帰還する (40秒以内)', r.gaveUpAt >= 0 && r.gaveUpAt < 40,
    `gaveUpAt=${r.gaveUpAt}`);
}
// 止まっているプレイヤーは捕まる
{
  const def = SAIL_ENEMY_SHIPS[0];
  const [sx, sz] = sailEnemyShipPatrolPos(def, 0);
  const r = simulateChase({
    seconds: 15, playerX: sx + 25, playerZ: sz,
    playerMove: () => [0, 0],
  });
  check('止まっていると追いつかれて接触する (15秒以内)', r.contactAt >= 0 && r.contactAt < 15,
    `contactAt=${r.contactAt}`);
}
// 横切って逃げる: 全速なら接触しない
{
  const def = SAIL_ENEMY_SHIPS[0];
  const [sx, sz] = sailEnemyShipPatrolPos(def, 0);
  const r = simulateChase({
    seconds: 40, playerX: sx + 24, playerZ: sz,
    playerMove: () => [0, SAIL_MAX_SPEED],
  });
  check('横切って全速で逃げれば接触しない', r.contactAt < 0 && r.minDist > SAIL_ENEMY_SHIP_RADIUS,
    `minDist=${r.minDist.toFixed(2)} contactAt=${r.contactAt}`);
}
// 半分の速さで逃げると追いつかれる (追跡が無意味にならない)
{
  const def = SAIL_ENEMY_SHIPS[0];
  const [sx, sz] = sailEnemyShipPatrolPos(def, 0);
  const r = simulateChase({
    seconds: 30, playerX: sx + 18, playerZ: sz,
    playerMove: () => [SAIL_MAX_SPEED * 0.5, 0],
  });
  check('半分の速さでは追いつかれる', r.contactAt >= 0, `minDist=${r.minDist.toFixed(2)}`);
}

console.log('--- 陸地と海域 ---');
{
  // 港の島の向こう側にプレイヤーを置き、追跡で島へ突っ込む配置にする
  const port = SAIL_PORTS.find(p => p.areaId === 1 && p.landRadius > 0);
  const r = simulateChase({
    seconds: 25, withLand: true,
    enemyX: port.x - port.landRadius - 26, enemyZ: port.z,
    enemyHeading: Math.atan2(1, 0),
    playerX: port.x + port.landRadius + 6, playerZ: port.z,
    playerMove: () => [0, 0],
  });
  check('追跡中も港の島 (陸地) には入らない',
    r.minLandDist >= SAIL_ENEMY_SHIP_HULL_RADIUS - 1e-6,
    `minLandDist=${r.minLandDist.toFixed(3)}`);
  const areaDist = Math.hypot(r.ex - r.area.cx, r.ez - r.area.cz);
  check('追跡中も海域の外に出ない', areaDist <= r.area.radius + 1e-6, `dist=${areaDist.toFixed(2)} r=${r.area.radius}`);
}
{
  // 海域の端で追跡しても外へ出ない
  const area = sailAreaById(1);
  let [x, z] = sailClampToArea(area.cx + area.radius + 50, area.cz, area);
  check('海域クランプが外側の座標を内側へ戻す',
    Math.hypot(x - area.cx, z - area.cz) <= area.radius + 1e-6);
}

console.log('--- 配線 (静的チェック) ---');
check('追跡モードが定義されている', /'patrol' \| 'chase' \| 'return'/.test(sailing));
check('更新処理が追跡・帰還を扱う',
  sailing.includes("ship.mode === 'patrol' || ship.mode === 'chase' || ship.mode === 'return'"));
check('追跡中も接触で戦闘に入る (startSeaBattle へ接続)',
  /if \(canChase && dist <= shipRadius\) \{\s*\n\s*startSeaBattle\(ship\);/.test(sailing)
  && /const shipRadius = ship\.def\.big \? SAIL_BIG_SHIP_RADIUS : SAIL_ENEMY_SHIP_RADIUS;/.test(sailing));
check('HUDに追跡中の警告がある', sailing.includes('てき船が 追いかけてくる！'));
check('自船の押し出しが追跡中の敵船にも効く',
  /s\.mode === 'patrol' \|\| s\.mode === 'chase' \|\| s\.mode === 'return'/.test(sailing));
check('あそびかたに追跡の説明がある',
  indexHtml.includes('てき船は近づくと追いかけてきます') && indexHtml.includes('振り切れます'));
check('沈没→再出現と離脱の既存仕様が残っている',
  sailing.includes("ship.mode = 'sinking'") && sailing.includes("ship.mode = 'leaving'")
  && sailing.includes('SAIL_ENEMY_SHIP_RESPAWN_SEC * 1000'));

console.log(`\n結果: ${passed} 合格 / ${failed} 失敗`);
process.exit(failed ? 1 : 0);
