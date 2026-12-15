/*
  家の退出・階段の詰み回帰テスト (2026/12/09 追加)
  実機報告: おばばの家を出た直後に柵の壁の中で一歩も動けなくなった。
  丸い村(ステージ5)では家の退出先が外周の壁ブロックの中に入っていた。
  - 壁にめり込んだ状態から外へ出る動きが許されること(めり込みが深くなる動きは止まる)
  - 全ての村・全ての建物で、退出先と仲間の置き場所が壁・障害物に当たらないこと
  - 階段の高さ(stairsHeightAt)が段に合うこと(仲間が段に埋まらない)
  実行方法: node test/test_house_stairs_stuck.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const mazeGen = read('js/maze-generate.ts');
const village = read('js/village-town.ts');
const mainTs = read('js/main.ts');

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
    if (!slice.includes('return')) continue; // 戻り値の型注釈だけの切り出しを除く
    try {
      const code = transformSync('extract.ts', slice);
      return code.code;
    } catch (e) { /* 次の候補へ */ }
  }
  throw new Error('extract failed: ' + name);
}

function extractConst(src, name) {
  const start = src.indexOf('const ' + name);
  if (start < 0) throw new Error('const not found: ' + name);
  const eq = src.indexOf('=', start);
  let depth = 0, end = -1;
  for (let i = eq + 1; i < src.length; i++) {
    const ch = src[i];
    if (ch === '{' || ch === '[' || ch === '(') depth++;
    else if (ch === '}' || ch === ']' || ch === ')') depth--;
    else if (ch === ';' && depth === 0) { end = i; break; }
  }
  if (end < 0) throw new Error('const end not found: ' + name);
  const slice = src.slice(start, end + 1);
  return transformSync('extract.ts', slice).code;
}

// 村の外周の壁(maze-generate.ts の村セットアップと同じ形を再現)
function ringColliders(half) {
  const list = [];
  const ringN = 64;
  for (let i = 0; i < ringN; i++) {
    const a = (i / ringN) * Math.PI * 2;
    const x = Math.cos(a) * half, z = Math.sin(a) * half;
    list.push({ minX: x - 0.8, maxX: x + 0.8, minZ: z - 0.8, maxZ: z + 0.8 });
  }
  return list;
}
function squareColliders(half) {
  const t = 0.5;
  return [
    { minX: -half, maxX: half, minZ: -half - t / 2, maxZ: -half + t / 2 },
    { minX: -half, maxX: half, minZ: half - t / 2, maxZ: half + t / 2 },
    { minX: -half - t / 2, maxX: -half + t / 2, minZ: -half, maxZ: half },
    { minX: half - t / 2, maxX: half + t / 2, minZ: -half, maxZ: half },
  ];
}
// 家の中の壁(vtInterior: W=10, D=8、壁厚0.4、中心 cx=70+idx*24, cz=0)
function interiorColliders(idx) {
  const cx = 70 + idx * 24, cz = 0, W = 10, D = 8;
  return [
    { minX: cx - (W + 0.8) / 2, maxX: cx + (W + 0.8) / 2, minZ: cz - D / 2 - 0.4, maxZ: cz - D / 2 },
    { minX: cx - W / 2 - 0.4, maxX: cx - W / 2, minZ: cz - (D + 0.8) / 2, maxZ: cz + (D + 0.8) / 2 },
    { minX: cx + W / 2, maxX: cx + W / 2 + 0.4, minZ: cz - (D + 0.8) / 2, maxZ: cz + (D + 0.8) / 2 },
    { minX: cx - (W + 0.8) / 2, maxX: cx + (W + 0.8) / 2, minZ: cz + D / 2, maxZ: cz + D / 2 + 0.4 },
  ];
}

const sandbox = { console, Math, window: {} };
sandbox.window = sandbox;
vm.createContext(sandbox);
const bundle = [
  'let mazeWallColliders = [];',
  'let bossGate = null;',
  'function checkCollision(x, z, radius) { return false; }',
  extractFunction(mazeGen, 'wallPenetrationDepth'),
  extractFunction(mazeGen, 'collidesWithWalls'),
  // 2026/12/16 追随: stairsHeightAt / stairsGateAtTop は通常の階段ゲートの
  // 段だけを見る bossStairsHeightAt へ分離された(帰還門・ベルト等の共通接地と
  // 上段判定を分けるため)。抽出側も依存関数を一緒に取り出す。
  extractFunction(mazeGen, 'bossStairsHeightAt'),
  extractFunction(mazeGen, 'stairsHeightAt'),
  extractConst(mazeGen, 'STAIRS_GATE_TOP_HEIGHT'),
  extractFunction(mazeGen, 'stairsGateAtTop'),
  extractFunction(village, 'vtSpotFree'),
  extractFunction(village, 'vtSafeSpots'),
  extractConst(village, 'VILLAGE_SHAPES'),
  extractConst(village, 'VILLAGE_LAYOUTS'),
  'globalThis.__setColliders = (v) => { mazeWallColliders = v; };',
  'globalThis.__setGate = (v) => { bossGate = v; };',
  'globalThis.VILLAGE_SHAPES = VILLAGE_SHAPES;',
  'globalThis.VILLAGE_LAYOUTS = VILLAGE_LAYOUTS;',
].join('\n');
vm.runInContext(bundle, sandbox);

const { collidesWithWalls, stairsHeightAt, stairsGateAtTop, vtSafeSpots, VILLAGE_SHAPES, VILLAGE_LAYOUTS } = sandbox;
const setColliders = (v) => sandbox.__setColliders(v);
const setGate = (v) => sandbox.__setGate(v);

// --- 壁からの脱出 ---
setColliders(ringColliders(14));
// 旧退出先(ステージ5 houseA): 壁ブロックの中に入っている
check('旧退出先(-5.5,12.3)は壁に当たっている(再現)', collidesWithWalls(-5.5, 12.3, 0.4) === true);
check('壁の中から中心へ向かう動きは許される', collidesWithWalls(-5.5, 12.2, 0.4, -5.5, 12.3) === false);
check('壁の中から深く入る動きは止まる', collidesWithWalls(-5.5, 12.6, 0.4, -5.5, 12.3) === true);
check('壁の外から壁へ入る動きは今まで通り止まる', collidesWithWalls(-5.5, 12.0, 0.4, -5.5, 11.5) === true);
check('壁から離れた場所は当たらない', collidesWithWalls(0, 0, 0.4, 0, 0.1) === false);
// 軸別移動のシミュレーション: 壁の中から中心方向へ歩いて抜けられる
{
  let x = -5.5, z = 12.3, escaped = false;
  for (let i = 0; i < 200; i++) {
    const len = Math.hypot(x, z);
    const mx = (-x / len) * 0.07, mz = (-z / len) * 0.07;
    if (!collidesWithWalls(x + mx, z, 0.4, x, z)) x += mx;
    if (!collidesWithWalls(x, z + mz, 0.4, x, z)) z += mz;
    if (!collidesWithWalls(x, z, 0.4)) { escaped = true; break; }
  }
  check('壁の中から歩いて抜けられる', escaped === true, `最終位置 (${x.toFixed(2)}, ${z.toFixed(2)})`);
}

// --- 全ての村・建物の退出/入室スポット ---
for (const stageNo of Object.keys(VILLAGE_LAYOUTS)) {
  const shape = VILLAGE_SHAPES[stageNo] || 'square';
  setColliders(shape === 'round' ? ringColliders(14) : squareColliders(14));
  VILLAGE_LAYOUTS[stageNo].buildings.forEach((def, i) => {
    const doorZ = def.z + def.d / 2 + 0.9;
    const outSpots = vtSafeSpots(def.x, doorZ + 1.6, 0, 3);
    const outFree = outSpots.every(s => !collidesWithWalls(s.x, s.z, 0.4));
    check(`ステージ${stageNo} ${def.kind} 退出先と仲間3体の置き場所が壁に当たらない`, outFree,
      outSpots.map(s => `(${s.x.toFixed(2)},${s.z.toFixed(2)})`).join(' '));
    const spread = outSpots.every((s, j) => outSpots.every((t, k) => j === k || Math.hypot(s.x - t.x, s.z - t.z) >= 0.7));
    check(`ステージ${stageNo} ${def.kind} 置き場所同士が重ならない`, spread);
    // 入室: 家の中の壁だけがある状態で入室先を見る
    setColliders(interiorColliders(i));
    const inSpots = vtSafeSpots(70 + i * 24, 1.6, Math.PI, 3);
    const inFree = inSpots.every(s => !collidesWithWalls(s.x, s.z, 0.4));
    check(`ステージ${stageNo} ${def.kind} 入室先と仲間3体の置き場所が壁に当たらない`, inFree,
      inSpots.map(s => `(${s.x.toFixed(2)},${s.z.toFixed(2)})`).join(' '));
    setColliders(shape === 'round' ? ringColliders(14) : squareColliders(14));
  });
}

// --- 階段の高さ ---
setGate({ kind: 'stairs', x: 0, z: -12.5 });
check('階段の下は高さ0', stairsHeightAt(0, -11.0) === 0);
check('1段目は0.5', stairsHeightAt(0, -11.8) === 0.5);
check('3段目は1.5', stairsHeightAt(0, -12.6) === 1.5);
check('踊り場は2.5', stairsHeightAt(0, -13.7) === 2.5);
check('階段の横は高さ0', stairsHeightAt(2.0, -12.6) === 0);
setGate({ kind: 'boss', x: 0, z: -12.5 });
check('ボス門では高さ0', stairsHeightAt(0, -12.6) === 0);
setGate(null);
check('ゲートが無ければ高さ0', stairsHeightAt(0, -12.6) === 0);

// --- 階段ゲートの上段判定と到達可能性 (2026/12/10 追加) ---
// 実機報告: ステージ5の階段を上っても門の先へ進めない。原因は、確認ダイアログの
// 発火条件「ゲート中心から北へ0.6以上」が丸い村の外周壁に阻まれて満たせなかったこと。
// 判定は高さ2.0以上(4段目以降)へ変え、丸い村のゲートは少し南へ移した。
setGate({ kind: 'stairs', x: 0, z: -12.5 });
check('階段の下では上段判定にならない', stairsGateAtTop(0, -11.0) === false);
check('下段(1段目)では上段判定にならない', stairsGateAtTop(0, -11.8) === false);
check('3段目(高さ1.5)では上段判定にならない', stairsGateAtTop(0, -12.6) === false);
check('4段目(高さ2.0)で上段判定になる', stairsGateAtTop(0, -12.8) === true);
check('踊り場(高さ2.5)で上段判定になる', stairsGateAtTop(0, -13.7) === true);
check('階段の横では上段判定にならない', stairsGateAtTop(2.0, -13.7) === false);
setGate({ kind: 'boss', x: 0, z: -12.5 });
check('ボス門では上段判定にならない', stairsGateAtTop(0, -13.7) === false);

// 階段ゲートのポータル面の当たり判定(spawnBossGate と同じ)
function portalCollider(gx, gz) {
  return { minX: gx - 1.3, maxX: gx + 1.3, minZ: gz - 1.8, maxZ: gz - 1.45 };
}
// main.ts の移動と同じ軸別移動で北へ歩き、ダイアログ条件(距離2.0未満かつ上段)へ届くか
function simulateStairsApproach(colliders, gx, gz, sx, sz, diagonal) {
  setColliders(colliders.concat([portalCollider(gx, gz)]));
  setGate({ kind: 'stairs', x: gx, z: gz });
  let x = sx, z = sz;
  const step = 4.8 / 60;
  let dialogReachable = false, minLz = 0, maxHeight = 0;
  for (let frame = 0; frame < 60 * 20; frame++) {
    let mx = 0, mz = -step;
    if (diagonal) {
      const dx = gx - x, dz = (gz - 1.2) - z;
      const len = Math.hypot(dx, dz) || 1;
      mx = (dx / len) * step; mz = (dz / len) * step;
    }
    if (!collidesWithWalls(x + mx, z, 0.4, x, z)) x += mx;
    if (!collidesWithWalls(x, z + mz, 0.4, x, z)) z += mz;
    if (z - gz < minLz) minLz = z - gz;
    maxHeight = Math.max(maxHeight, stairsHeightAt(x, z));
    if (Math.hypot(x - gx, z - gz) < 2.0 && stairsGateAtTop(x, z)) dialogReachable = true;
  }
  return { dialogReachable, minLz, maxHeight, x, z };
}

// 全ての村の形と迷宮内階段ゲートで上段へ届くこと
const stairsCases = [
  // [名前, 壁コライダー, ゲートx, ゲートz]
  ['丸い村(ステージ5・13)', ringColliders(14), 0, -(14 - 2.4)],
  ['四角い村(ステージ1・12)', squareColliders(14), 0, -(14 - 1.5)],
  ['L字の村(ステージ6)', squareColliders(14), 0, -(14 - 1.5)],
  ['小さい村(half=6.5)', squareColliders(6.5), 0, -(6.5 - 1.5)],
  ['迷宮の階段セル', [{ minX: -2, maxX: 2, minZ: -2.25, maxZ: -1.75 }], 0, 0],
];
for (const [name, colliders, gx, gz] of stairsCases) {
  for (const sx of [gx, gx + 0.5, gx - 0.5, gx + 1.0, gx - 1.0]) {
    const r = simulateStairsApproach(colliders, gx, gz, sx, gz + 4.5, false);
    check(`${name}: x=${sx.toFixed(1)}から階段を上って確認が出る位置へ届く`, r.dialogReachable,
      `最北lz=${r.minLz.toFixed(2)} 最大高さ=${r.maxHeight}`);
  }
  const d = simulateStairsApproach(colliders, gx, gz, gx + 3, gz + 4.5, true);
  check(`${name}: 斜めに近づいても確認が出る位置へ届く`, d.dialogReachable,
    `最北lz=${d.minLz.toFixed(2)} 最大高さ=${d.maxHeight} 終点=(${d.x.toFixed(2)},${d.z.toFixed(2)})`);
  const straight = simulateStairsApproach(colliders, gx, gz, gx, gz + 4.5, false);
  check(`${name}: 踊り場の高さ2.5まで登れる`, straight.maxHeight === 2.5, `最大高さ=${straight.maxHeight}`);
}
// 旧配置(丸い村のゲートが北寄り)の再現: 旧条件(北へ0.6)では届かなかったことの固定
{
  const old = simulateStairsApproach(ringColliders(14), 0, -12.5, 0, -8, false);
  check('旧配置の丸い村では北へ0.6の旧条件に届かなかった(再現)', old.minLz > -0.6,
    `最北lz=${old.minLz.toFixed(2)}`);
}

// --- 配線の静的チェック ---
check('主人公の移動が壁の脱出救済を使う', /collidesWithWalls\(tryX, nz, 0\.4, nx, nz\)/.test(mainTs) && /collidesWithWalls\(nx, tryZ, 0\.4, nx, nz\)/.test(mainTs));
check('階段の確認は横へ離れても出し直せる', /Math\.abs\(player\.position\.x - gateX\) > 1\.6/.test(mainTs));
check('階段の確認は高さの上段判定を使う', mainTs.includes('stairsGateAtTop(player.position.x, player.position.z)'));
check('階段の確認に旧座標閾値(北へ0.6)が残っていない', !mainTs.includes('(player.position.z - gateZ) < -0.6'));
check('丸い村のゲートは南へ移して踊り場を確保する', mazeGen.includes("-(half - 2.4)") && mazeGen.includes("vtShape === 'round'"));
check('村の飾り到達確認が階段の上段到達も見る', mazeGen.includes('stairsGateAtTop(a * step - lim, b * step - lim)'));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
