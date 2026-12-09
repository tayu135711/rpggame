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
  extractFunction(mazeGen, 'stairsHeightAt'),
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

const { collidesWithWalls, stairsHeightAt, vtSafeSpots, VILLAGE_SHAPES, VILLAGE_LAYOUTS } = sandbox;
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

// --- 配線の静的チェック ---
check('主人公の移動が壁の脱出救済を使う', /collidesWithWalls\(tryX, nz, 0\.4, nx, nz\)/.test(mainTs) && /collidesWithWalls\(nx, tryZ, 0\.4, nx, nz\)/.test(mainTs));
check('階段の確認は横へ離れても出し直せる', /Math\.abs\(player\.position\.x - gateX\) > 1\.6/.test(mainTs));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
