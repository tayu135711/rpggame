/*
  ダッシュ追従の回帰テスト (2026/12/16 追加)
  実機報告「プレイヤーがダッシュすると味方が追い付いけない」:
  主人公ダッシュは通常の1.45倍(6.96m/s)なのに追従上限が通常速度の
  1.15倍(5.52m/s)固定で、ダッシュ中ずっと間隔が開き続けていた
  (再現: ダッシュ2.94秒で1人目の超過距離が最大4.25m)。
  修正後は主人公の実速度と離れた距離で追従速度が上がり、
  通常歩行では従来速度のまま。高速でも壁・宝箱を飛び越えない。
  実行方法: node test/test_follower_dash_catchup_1216.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const party = fs.readFileSync(path.join(root, 'js/party.ts'), 'utf8');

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
  const candidates = [];
  for (let i = closeParen + 1; i < src.length && candidates.length < 5; i++) {
    if (src[i] === '{') candidates.push(i);
  }
  for (const brace of candidates) {
    const between = src.slice(closeParen + 1, brace).trim();
    if (/[:<]\s*$/.test(between)) continue;
    let depth = 0, end = -1;
    for (let i = brace; i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') { depth--; if (depth === 0) { end = i; break; } }
    }
    if (end < 0) continue;
    try { return transformSync('extract.ts', src.slice(start, end + 1)).code; } catch (e) { /* 次候補 */ }
  }
  throw new Error('extract failed: ' + name);
}
function extractConst(src, name) {
  const start = src.indexOf('const ' + name);
  const eq = src.indexOf('=', start);
  let depth = 0, end = -1;
  for (let i = eq + 1; i < src.length; i++) {
    const ch = src[i];
    if (ch === '{' || ch === '[' || ch === '(') depth++;
    else if (ch === '}' || ch === ']' || ch === ')') depth--;
    else if (ch === ';' && depth === 0) { end = i; break; }
  }
  return transformSync('extract.ts', src.slice(start, end + 1)).code;
}

const PLAYER_SPEED = 4.8;
const FOLLOW_SPEED = PLAYER_SPEED * 1.15; // 5.52
const DASH_SPEED = PLAYER_SPEED * 1.45;   // 6.96

function makeWorld(extra) {
  const sandbox = {
    console, performance,
    player: { position: { x: 0, y: 0, z: 0 }, rotation: { y: Math.PI / 2, z: 0 } },
    fieldPartyModels: [],
    FOLLOW_GAP: 1.3, FOLLOW_SPEED, PLAYER_SPEED,
    currentStageNo: 1, currentMapMode: 'stage',
    window: { stairsHeightAt: () => 0 },
    ...(extra || {}),
  };
  vm.createContext(sandbox);
  vm.runInContext([
    'let followerPrevPlayerX = NaN; let followerPrevPlayerZ = NaN; let followerLeaderSpeed = 0;',
    extractConst(party, 'FIELD_FOLLOW_MOTION'),
    extractFunction(party, 'followerDampK'),
    extractFunction(party, 'followerFollowSpeed'),
    extractFunction(party, 'measureFollowerRadius'),
    extractFunction(party, 'followerGapFor'),
    extractFunction(party, 'followerPositionFree'),
    extractFunction(party, 'moveFollowerToward'),
    extractFunction(party, 'placeFollowerBehindLeader'),
    extractFunction(party, 'followerLagParts'),
    extractFunction(party, 'followerSoftAbsSin01'), // loop58: 歩行弾みの接地包絡
    extractFunction(party, 'updateFollowerWalkMotion'),
    extractFunction(party, 'updateFieldFollowers'),
  ].join('\n') + '\nglobalThis.__api = { followerFollowSpeed, moveFollowerToward, updateFieldFollowers, FIELD_FOLLOW_MOTION };', sandbox);
  return { sandbox, api: sandbox.__api };
}

let nextId = 1;
const mkModel = (x, z) => ({
  position: { x, y: 0, z }, rotation: { y: Math.PI / 2, z: 0 },
  userData: { followRadius: 0.45 }, id: nextId++,
});

/* ---------- 追従速度の決まり方 ---------- */
console.log('\n追従速度:');
{
  const { api } = makeWorld();
  const s = api.followerFollowSpeed;
  check('通常歩行・間隔どおりは従来速度のまま', Math.abs(s(PLAYER_SPEED, 0) - FOLLOW_SPEED) < 1e-9, `s=${s(PLAYER_SPEED, 0)}`);
  check('通常歩行・少し離れても従来速度のまま(手触り不変)', Math.abs(s(PLAYER_SPEED, 0.6) - FOLLOW_SPEED) < 1e-9);
  check('ダッシュ中は主人公より速い', s(DASH_SPEED, 0) > DASH_SPEED, `s=${s(DASH_SPEED, 0)} dash=${DASH_SPEED}`);
  check('主人公が動いている間は離れるほど速くなる', s(PLAYER_SPEED, 1) < s(PLAYER_SPEED, 2) && s(PLAYER_SPEED, 2) < s(PLAYER_SPEED, 4));
  check('ダッシュ+大きく離れても上限を超えない',
    s(DASH_SPEED, 20) <= api.FIELD_FOLLOW_MOTION.maxFollowSpeed + 1e-9, `s=${s(DASH_SPEED, 20)}`);
  // 2026/12/16 main側変更「開始直後にタケオがダッシュしない」へ追随:
  // 主人公停止中は離れていても追従上限のまま(開始直後のダッシュ防止)
  check('主人公停止中は離れていてもダッシュしない', Math.abs(s(0, 4) - FOLLOW_SPEED) < 1e-9, `s=${s(0, 4)}`);
}

/* ---------- ダッシュ通しシミュレーション(3人鎖状) ---------- */
function runSim(fps, phases) {
  const { sandbox, api } = makeWorld();
  const dt = 1 / fps;
  sandbox.fieldPartyModels = [mkModel(-1.25, 0), mkModel(-2.53, 0), mkModel(-3.81, 0)];
  api.updateFieldFollowers(dt); // 前回位置の初期化
  let maxExcessAfterSettle = 0;
  let maxFollowerSpeed = 0;
  let t = 0;
  for (const [dur, pv] of phases) {
    for (let i = 0; i < Math.round(dur * fps); i++) {
      const before = sandbox.fieldPartyModels.map((m) => m.position.x);
      sandbox.player.position.x += pv * dt;
      api.updateFieldFollowers(dt);
      t += dt;
      sandbox.fieldPartyModels.forEach((m, k) => {
        maxFollowerSpeed = Math.max(maxFollowerSpeed, Math.abs(m.position.x - before[k]) / dt);
      });
      if (t > 0.5 && pv > PLAYER_SPEED) {
        maxExcessAfterSettle = Math.max(maxExcessAfterSettle,
          sandbox.player.position.x - sandbox.fieldPartyModels[0].position.x - 1.25);
      }
    }
  }
  const xs = [sandbox.player.position.x, ...sandbox.fieldPartyModels.map((m) => m.position.x)];
  const gaps = [xs[0] - xs[1], xs[1] - xs[2], xs[2] - xs[3]];
  return { maxExcessAfterSettle, maxFollowerSpeed, gaps, xs };
}

console.log('\nダッシュ通し:');
{
  // スタミナ満タン分(約2.94秒)ダッシュ→歩行→停止
  const r = runSim(60, [[2.94, DASH_SPEED], [2, PLAYER_SPEED], [2, 0]]);
  console.log(`  60fps: ダッシュ中の最大超過=${r.maxExcessAfterSettle.toFixed(2)}m 最終間隔=${r.gaps.map((g) => g.toFixed(2)).join('/')}`);
  check('60fpsダッシュで置いていかれない(超過0.6m未満)', r.maxExcessAfterSettle < 0.6);
  check('停止後は隊形の間隔へ戻る', r.gaps.every((g) => g > 1.0 && g < 1.6), JSON.stringify(r.gaps));
  check('隊形の順序が崩れない', r.xs[0] > r.xs[1] && r.xs[1] > r.xs[2] && r.xs[2] > r.xs[3]);

  const r30 = runSim(30, [[2.94, DASH_SPEED], [2, 0]]);
  console.log(`  30fps: ダッシュ中の最大超過=${r30.maxExcessAfterSettle.toFixed(2)}m 最終間隔=${r30.gaps.map((g) => g.toFixed(2)).join('/')}`);
  check('30fpsダッシュでも置いていかれない', r30.maxExcessAfterSettle < 0.6);

  const walk = runSim(60, [[4, PLAYER_SPEED], [2, 0]]);
  console.log(`  通常歩行: 味方の最大速度=${walk.maxFollowerSpeed.toFixed(2)}m/s 最終間隔=${walk.gaps.map((g) => g.toFixed(2)).join('/')}`);
  check('通常歩行では味方の速度が従来上限を超えない', walk.maxFollowerSpeed <= FOLLOW_SPEED + 0.01,
    `max=${walk.maxFollowerSpeed}`);
  check('通常歩行後も隊形の間隔へ戻る', walk.gaps.every((g) => g > 1.0 && g < 1.6));
}

/* ---------- 壁・宝箱で詰まらない/飛び越えない ---------- */
console.log('\n壁・宝箱:');
{
  // 宝箱(丸障害物)が真正面: 大きい1歩でも飛び越えず、手前で止まる
  const chest = { x: 1, z: 0, r: 0.5 };
  const { api } = makeWorld({
    checkCollision: (x, z, r) => Math.hypot(x - chest.x, z - chest.z) < r + chest.r,
  });
  const m = mkModel(0, 0);
  const moved = api.moveFollowerToward(m, 3, 0, 3);
  check('宝箱を飛び越えない', m.position.x < chest.x && moved < 1, `x=${m.position.x.toFixed(2)} moved=${moved.toFixed(2)}`);
  check('宝箱にめり込まない', Math.hypot(m.position.x - chest.x, m.position.z - chest.z) >= 0.45 + 0.08 + chest.r - 0.1);
}
{
  // 壁の角: 斜め目標へ高速移動しても壁を抜けず、沿って滑って回り込める
  const wall = { minX: 1, maxX: 1.3, minZ: -5, maxZ: 0.5 };
  const hitWall = (x, z, r) => x + r > wall.minX && x - r < wall.maxX && z + r > wall.minZ && z - r < wall.maxZ;
  const { api } = makeWorld({ collidesWithWalls: hitWall });
  const m = mkModel(0, 0);
  let insideWall = false;
  for (let i = 0; i < 120; i++) {
    api.moveFollowerToward(m, 3, 1.6, 11.5 / 60);
    if (hitWall(m.position.x, m.position.z, 0.3)) insideWall = true;
    if (Math.hypot(m.position.x - 3, m.position.z - 1.6) < 0.05) break;
  }
  check('壁にめり込まない', !insideWall, `pos=(${m.position.x.toFixed(2)},${m.position.z.toFixed(2)})`);
  check('壁の角を回り込んで目標へ着く(詰まらない)',
    Math.hypot(m.position.x - 3, m.position.z - 1.6) < 0.3,
    `pos=(${m.position.x.toFixed(2)},${m.position.z.toFixed(2)})`);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
