// test_stage4_bridge_passage.js — ステージ4の綱橋が岩で塞がれないことの回帰テスト (2026/12/07 実機報告)
// 「ステージ4のカニのステージにある橋が岩が邪魔で渡れない」不具合の修正を固定する。
// 原因: 橋の出入口は島側の細い通行帯(|x-橋のx|<=0.72)へ絞られるのに、ランダム配置
// (岩・釣り場の防波堤・NPCの岩)が出入口付近を避けていなかった。
// 修正: randomOpenSpot が橋の出入口範囲を除外する。
// 2026/12/09 作り直し: 3島＋綱橋2本(千鳥配置)に広げた。風の区間・下の足場の
// 戻り道・ボスの門が入口から見えないことも合わせて固定する。
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const stage4 = read('js/maze-stage4.ts');

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}

/* ---------- 静的チェック: 除外の仕組みがあること ---------- */
check('橋の出入口の除外範囲の定数がある',
  stage4.includes('STAGE4_BRIDGE_ENTRANCE_CLEAR_HALF_WIDTH')
  && stage4.includes('STAGE4_BRIDGE_ENTRANCE_CLEAR_Z'));
check('出入口範囲の判定関数がある',
  /function isStage4BridgeEntranceBlockedZone\(x: number, z: number\): boolean/.test(stage4));
check('randomOpenSpot が出入口範囲を除外する',
  /if \(!isStage4IslandPosition\(x, z\)\) continue;[\s\S]{0,400}if \(isStage4BridgeEntranceBlockedZone\(x, z\)\) continue;/.test(stage4));
check('ボスの門は目隠し岩つきの定数位置に置く',
  stage4.includes('spawnBossGate(STAGE4_BOSS_X, STAGE4_BOSS_Z') && stage4.includes('STAGE4_BOSS_SCREEN_ROCKS'));

/* ---------- 本体から定数を読み取る(値のずれを防ぐ) ---------- */
function numConst(name) {
  const m = stage4.match(new RegExp('const ' + name + '(?:: number)? = ([-0-9.]+);'));
  if (!m) throw new Error('定数が見つからない: ' + name);
  return parseFloat(m[1]);
}
function literalConst(name) {
  const m = stage4.match(new RegExp('const ' + name + ' = (\\[[\\s\\S]*?\\n\\]);'));
  if (!m) throw new Error('定数が見つからない: ' + name);
  return eval(m[1]);
}
const SEED = numConst('STAGE4_SEED');
const HALF = numConst('STAGE4_HALF');
const BRIDGE_MAX_OFFSET = numConst('STAGE4_BRIDGE_MAX_OFFSET');
const ANCHOR_HALF_LENGTH = numConst('STAGE4_BRIDGE_ANCHOR_HALF_LENGTH');
const ANCHOR_HALF_WIDTH = numConst('STAGE4_BRIDGE_ANCHOR_HALF_WIDTH');
const CLEAR_HW = numConst('STAGE4_BRIDGE_ENTRANCE_CLEAR_HALF_WIDTH');
const CLEAR_Z = numConst('STAGE4_BRIDGE_ENTRANCE_CLEAR_Z');
const BOSS_X = numConst('STAGE4_BOSS_X');
const BOSS_Z = numConst('STAGE4_BOSS_Z');
const ISLANDS = literalConst('STAGE4_ISLANDS');
const BRIDGES = literalConst('STAGE4_BRIDGES');
const SCREEN_ROCKS = literalConst('STAGE4_BOSS_SCREEN_ROCKS');
const PLAYER_R = 0.5;   // checkCollision の半径 (js/main.ts)
const WALL_R = 0.4;     // collidesWithWalls の半径 (js/main.ts)
const START = { x: 0, z: ISLANDS[0].cz + 3 };

function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const isIsland = (x, z) => ISLANDS.some(i => {
  const nx = (x - i.cx) / i.rx, nz = (z - i.cz) / i.rz;
  return nx * nx + nz * nz <= 0.86;
});
const onIsland = (x, z, idx) => {
  const i = ISLANDS[idx];
  const nx = (x - i.cx) / i.rx, nz = (z - i.cz) / i.rz;
  return nx * nx + nz * nz <= 0.86;
};
const isBridge = (x, z) => BRIDGES.some(b =>
  b.anchors.some(a => Math.abs(z - a) <= ANCHOR_HALF_LENGTH && Math.abs(x - b.x) <= ANCHOR_HALF_WIDTH)
  || (Math.abs(x - b.x) <= BRIDGE_MAX_OFFSET && z >= b.zNorth - 0.2 && z <= b.zSouth + 0.2));
const SAFE_MARGIN = numConst('STAGE4_SAFE_MARGIN');
const isScaffold = (x, z) => BRIDGES.some(b => {
  const s = b.scaffold;
  if (Math.abs(x - s.cx) <= s.hw + SAFE_MARGIN && Math.abs(z - s.cz) <= s.hl + SAFE_MARGIN) return true;
  const c = b.connector;
  if (Math.abs(x - c.cx) <= c.hw + SAFE_MARGIN && Math.abs(z - c.cz) <= c.hl + SAFE_MARGIN) return true;
  const p = b.returnPlank;
  return Math.abs(x - p.x) <= BRIDGE_MAX_OFFSET + SAFE_MARGIN
    && z >= Math.min(p.zSouth, p.zNorth) - 0.2 && z <= Math.max(p.zSouth, p.zNorth) + 0.2;
});
const isSafe = (x, z) => isIsland(x, z) || isBridge(x, z) || isScaffold(x, z);
const inClearZone = (x, z) => BRIDGES.some(b =>
  Math.abs(x - b.x) <= CLEAR_HW
  && (Math.abs(z - b.zSouth) <= CLEAR_Z || Math.abs(z - b.zNorth) <= CLEAR_Z));

/* 本体の配置手順を再現する。
   岩の生成(makeReefRock)は乱数を消費するため、その分も再現する。
   敵・宝箱の生成が消費する乱数の個数は本体の内部事情で変わりうるため、
   シードごとに消費量をずらして「配置のずれ」全般に耐えることを確かめる。 */
function simulateLayout(seed, useExclusion) {
  const rand = mulberry32(seed);
  const placed = [
    { x: START.x, z: START.z, r: 3.5 },
    { x: 11, z: -21, r: 3.5 },
    { x: BOSS_X, z: BOSS_Z, r: 4 },
    ...SCREEN_ROCKS.map(r => ({ x: r.x, z: r.z, r: r.r })),
  ];
  const far = (x, z, m) => placed.every(p => Math.hypot(p.x - x, p.z - z) >= (m + (p.r || 0)));
  function spot(m, islandIndex) {
    let g = 0;
    while (g < 800) {
      g++;
      const x = (rand() * 2 - 1) * HALF, z = (rand() * 2 - 1) * HALF;
      if (!isIsland(x, z)) continue;
      if (typeof islandIndex === 'number' && !onIsland(x, z, islandIndex)) continue;
      if (useExclusion && inClearZone(x, z)) continue;
      if (far(x, z, m)) return { x, z };
    }
    return null;
  }
  function reefRandoms() {
    const c = 2 + Math.floor(rand() * 3);
    for (let i = 0; i < c; i++) { rand(); rand(); rand(); rand(); rand(); rand(); rand(); }
    for (let i = 0; i < 3; i++) { rand(); rand(); }
  }
  const discs = SCREEN_ROCKS.map(r => ({ x: r.x, z: r.z, r: r.r }));   // 目隠し岩＋丸型障害物
  const walls = [];   // {cx,cz,w,d} 釣り場の防波堤
  const spotsInZone = [];
  const takeSpot = (m, r, islandIndex) => {
    const s = spot(m, islandIndex);
    if (!s) return null;
    placed.push({ x: s.x, z: s.z, r });
    if (inClearZone(s.x, s.z)) spotsInZone.push(s);
    return s;
  };
  // 岩 18個(島を回して配置)
  for (let i = 0; i < 18; i++) {
    const s = takeSpot(3.2, 1.1, i % ISLANDS.length);
    if (!s) break;
    discs.push({ x: s.x, z: s.z, r: 1.1 });
    reefRandoms();
  }
  // 敵14体・宝箱3個(生成の乱数消費をずらす)
  const fuzz = mulberry32(seed ^ 0x9e3779b9);
  for (let i = 0; i < 14; i++) { if (!takeSpot(2.6, 1.2, i % ISLANDS.length)) break; const k = Math.floor(fuzz() * 40); for (let j = 0; j < k; j++) rand(); }
  for (let i = 0; i < 3; i++) { if (!takeSpot(2.6, 1.2, i % ISLANDS.length)) break; const k = Math.floor(fuzz() * 20); for (let j = 0; j < k; j++) rand(); }
  // 釣り場(防波堤2枚、中島)
  const fish = takeSpot(3.0, 2.4, 1);
  if (fish) {
    walls.push({ cx: fish.x - 1.45, cz: fish.z, w: 0.5, d: 3.0 });
    walls.push({ cx: fish.x + 1.45, cz: fish.z, w: 0.5, d: 3.0 });
  }
  takeSpot(2.6, 1.2, 2); // 隠し宝箱(北の島)
  takeSpot(2.6, 1.2, 1); // 回廊入口(中島)
  // NPC + その横の岩(南の島)
  const npc = takeSpot(2.4, 1.2, 0);
  if (npc) discs.push({ x: npc.x + 0.8, z: npc.z + 0.8, r: 1.0 });
  takeSpot(2.6, 1.2, 1); // 仲良しペア(中島)
  return { discs, walls, spotsInZone };
}

function passableFactory(discs, walls) {
  return (x, z) => {
    if (!isSafe(x, z)) return false;
    for (const d of discs) if (Math.hypot(x - d.x, z - d.z) < PLAYER_R + d.r) return false;
    for (const w of walls) {
      if (Math.abs(x - w.cx) < w.w / 2 + WALL_R && Math.abs(z - w.cz) < w.d / 2 + WALL_R) return false;
    }
    return true;
  };
}

function reachable(passable, sx, sz, tx, tz) {
  const step = 0.25, min = -HALF, max = HALF;
  const n = Math.round((max - min) / step) + 1;
  const idx = (ix, iz) => iz * n + ix;
  const seen = new Uint8Array(n * n);
  const q = [];
  const six = Math.round((sx - min) / step), siz = Math.round((sz - min) / step);
  seen[idx(six, siz)] = 1; q.push([six, siz]);
  while (q.length) {
    const [ix, iz] = q.pop();
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const jx = ix + dx, jz = iz + dz;
      if (jx < 0 || jz < 0 || jx >= n || jz >= n) continue;
      if (seen[idx(jx, jz)]) continue;
      if (!passable(min + jx * step, min + jz * step)) continue;
      seen[idx(jx, jz)] = 1; q.push([jx, jz]);
    }
  }
  const tix = Math.round((tx - min) / step), tiz = Math.round((tz - min) / step);
  for (let jz = Math.max(0, tiz - 4); jz <= Math.min(n - 1, tiz + 4); jz++) {
    for (let jx = Math.max(0, tix - 4); jx <= Math.min(n - 1, tix + 4); jx++) {
      if (seen[idx(jx, jz)]) return true;
    }
  }
  return false;
}

/* 出入口の通行帯が全幅あいているか(風のあおりでも渡れる余裕があるか) */
function entranceChannelClear(passable) {
  for (const b of BRIDGES) {
    for (const endZ of [b.zSouth - 0.5, b.zNorth + 0.5]) {
      for (let k = -6; k <= 6; k++) {
        if (!passable(b.x + k * 0.11, endZ)) return false;
      }
    }
  }
  return true;
}

/* 入口・中島からボスの門への直線が目隠し岩で遮られるか */
function bossLineBlocked(fromX, fromZ) {
  for (let t = 0.05; t < 0.98; t += 0.01) {
    const x = fromX + (BOSS_X - fromX) * t;
    const z = fromZ + (BOSS_Z - fromZ) * t;
    for (const r of SCREEN_ROCKS) {
      if (Math.hypot(x - r.x, z - r.z) < r.r) return true;
    }
  }
  return false;
}
check('入口からボスの門への直線が目隠し岩で遮られる', bossLineBlocked(START.x, START.z));
check('中島の中心からボスの門への直線が目隠し岩で遮られる', bossLineBlocked(0, ISLANDS[1].cz));
check('東の橋の北端からボスの門への直線が目隠し岩で遮られる',
  bossLineBlocked(BRIDGES[1].x, BRIDGES[1].zNorth));
check('風の区間は2本の橋で向きと強さが違う',
  BRIDGES[0].windDir !== BRIDGES[1].windDir && BRIDGES[0].windStrength !== BRIDGES[1].windStrength);

/* ---------- 修正前の再現: 実シードで出入口に岩が置かれる ---------- */
{
  const before = simulateLayout(SEED, false);
  check('修正前の配置では出入口範囲に配置が入り込む(不具合の再現)',
    before.spotsInZone.length > 0,
    JSON.stringify(before.spotsInZone.map(s => ({ x: +s.x.toFixed(2), z: +s.z.toFixed(2) }))));
}

/* ---------- 修正後: 実シード + 多数シードで橋が渡れる ---------- */
const seeds = [SEED];
for (let i = 0; i < 120; i++) seeds.push(SEED + 1 + i * 7919);
let zoneViolations = 0, toBossFail = 0, backFail = 0, channelFail = 0, scaffoldFail = 0;
for (const seed of seeds) {
  const layout = simulateLayout(seed, true);
  if (layout.spotsInZone.length > 0) zoneViolations++;
  const passable = passableFactory(layout.discs, layout.walls);
  if (!reachable(passable, START.x, START.z, BOSS_X, BOSS_Z)) toBossFail++;
  if (!reachable(passable, BOSS_X, BOSS_Z, START.x, START.z)) backFail++;
  if (!entranceChannelClear(passable)) channelFail++;
  // 案A: 下の足場(宝箱への枝道)から岸へ戻れるし、横板で橋へも上がれる
  for (const b of BRIDGES) {
    if (!reachable(passable, b.scaffold.cx, b.scaffold.cz, b.x, b.zSouth + 1)) scaffoldFail++;
    if (!reachable(passable, b.scaffold.cx, b.scaffold.cz, b.x, b.anchors[1])) scaffoldFail++;
    if (!reachable(passable, START.x, START.z, b.scaffold.cx, b.scaffold.cz)) scaffoldFail++;
  }
}
check('除外範囲にランダム配置が置かれない(121シード)', zoneViolations === 0, 'violations=' + zoneViolations);
check('南の島から2本の橋と中島を経てボスの門へ到達できる(121シード)', toBossFail === 0, 'fail=' + toBossFail);
check('ボスの門から南の島へ戻れる(121シード)', backFail === 0, 'fail=' + backFail);
check('橋の出入口の通行帯が全幅あいている(121シード)', channelFail === 0, 'fail=' + channelFail);
check('下の足場から岸へ戻れる・橋へ上がれる・入口から足場へ行ける(121シード)', scaffoldFail === 0, 'fail=' + scaffoldFail);

/* ---------- 案A(落下なし)の固定 ---------- */
check('落下テレポートが廃止されている',
  !stage4.includes('下の足場に落ちた') && !stage4.includes('ちゃぷん')
  && stage4.includes('stage4LastSafeX'));
check('戻り道の目印(矢印・旗・縁取り)がある',
  stage4.includes('STAGE4_GUIDE_MATERIAL') && stage4.includes('STAGE4_FLAG_MATERIAL')
  && stage4.includes('addArrow'));
check('真ん中の宝箱は足場の枝道に置く(ID不変)',
  /stage4-chest-\$\{i\}/.test(stage4) && stage4.includes('STAGE4_BRIDGES[0]!.scaffold'));
{
  // 動画の場面: 足場と橋の境界を横切れる(判定の隙間がない)
  const passable = passableFactory([], []);
  check('動画の場面: 足場の中心から橋の踊り場へ歩いて渡れる',
    reachable(passable, BRIDGES[0].scaffold.cx, BRIDGES[0].scaffold.cz, BRIDGES[0].x, BRIDGES[0].anchors[1])
    && reachable(passable, BRIDGES[1].scaffold.cx, BRIDGES[1].scaffold.cz, BRIDGES[1].x, BRIDGES[1].anchors[1]));
  check('動画の場面: 足場の宝箱位置へ入口から到達できる',
    reachable(passable, START.x, START.z, BRIDGES[0].scaffold.cx - 0.6, BRIDGES[0].scaffold.cz + 3.0));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
