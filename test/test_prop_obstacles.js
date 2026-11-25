/* 飾り・小物の当たり判定(丸型障害物)が「通路をふさがず、詰まない」ことを確かめる。
   実際のソースから addSafePropObstacles / checkCollision を取り出して、小さな迷路の模型で動かす。 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');

/* 関数の取り出し。rolldown があればそれで型を剥がし(CI)、無ければ、このテストが対象にする関数の
   型注釈だけを正規表現で剥がす(手元用)。 */
function stripTypes(file, src) {
  try {
    const { transformSync } = require('rolldown/experimental');
    const r = transformSync(path.join(root, file), src);
    if (r.errors.length === 0) return r.code;
  } catch (_e) { /* rolldown なし */ }
  return src.replace(/\??:\s*(?:PropObstacleCandidate\[\]|MazeKeyPoint\[\]|number)(?=\s*[,)\{])/g, '').replace(/\]!\./g, '].');
}
function extractFn(src, name) {
  const start = src.search(new RegExp(`function\\s+${name}\\s*\\(`));
  assert(start >= 0, `${name} が見つからない`);
  let i = src.indexOf('{', src.indexOf(')', start)), depth = 0;
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++;
    if (src[i] === '}' && --depth === 0) return src.slice(start, i + 1);
  }
  throw new Error(`${name} の終わりが見つからない`);
}
function load(file, name, globals) {
  const ctx = vm.createContext({ Math, Uint8Array, Int32Array, Infinity, ...globals });
  vm.runInContext(`${extractFn(stripTypes(file, read(file)), name)}\nthis.__fn = ${name};`, ctx);
  return ctx.__fn;
}

/* ---- 小さな迷路の模型: 横3マス(CELL=5)の通路。withRoom=true なら、真ん中の南に1マスの行き止まり(へや)がある ---- */
const wall = (cx, cz, w, d) => ({ minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2 });
const makeWorld = (withRoom) => ({
  mazeWallColliders: [
    wall(0, -2.5, 15.5, 0.5),                                   // 北の壁
    wall(-7.5, 0, 0.5, 5), wall(7.5, 0, 0.5, 5),                // 左右のおしまい
    ...(withRoom ? [
      wall(-5, 2.5, 5, 0.5), wall(5, 2.5, 5, 0.5),              // 南の壁(真ん中は へやの入口で開いている)
      wall(-2.5, 5, 0.5, 5), wall(2.5, 5, 0.5, 5), wall(0, 7.5, 5.5, 0.5), // へやの壁
    ] : [wall(0, 2.5, 15.5, 0.5)]),                             // 南の壁(ふつうの通路)
  ],
  obstacles: [],
});
const run = (cands, keys, withRoom = false, existing = []) => {
  const w = makeWorld(withRoom);
  existing.forEach((o) => w.obstacles.push(o));
  const add = load('js/maze-generate.ts', 'addSafePropObstacles', w);
  const n = add(cands, keys);
  return { n, obstacles: w.obstacles };
};
const START = { x: -5, z: 0 }, GOAL = { x: 5, z: 0 };

const checks = [];
const check = (label, fn) => { try { fn(); checks.push([label, true]); } catch (e) { checks.push([`${label}  ← ${e.message}`, false]); } };

check('広い通路に小さな飾りなら、当たり判定がつく', () => {
  const r = run([{ x: 0, z: 0, r: 0.5 }], [START, GOAL]);
  assert.strictEqual(r.n, 1); assert.strictEqual(r.obstacles.length, 1);
});
check('通路をふさぐ大きさの飾りには、つけない(詰まない)', () => {
  const r = run([{ x: 0, z: 0, r: 1.8 }], [START, GOAL]);
  assert.strictEqual(r.n, 0); assert.strictEqual(r.obstacles.length, 0);
});
check('出発点・重要地点のすぐそばの飾りには、つけない', () => {
  const r = run([{ x: -5, z: 0, r: 0.5 }, { x: 5, z: 0.5, r: 0.5 }], [START, GOAL]);
  assert.strictEqual(r.n, 0);
});
check('へやの入口をふさいで行き止まりを切り離す飾りには、つけない(重要地点がなくても)', () => {
  const r = run([{ x: 0, z: 2.5, r: 1.5 }], [START, GOAL], true);
  assert.strictEqual(r.n, 0);
});
check('壁の外にある飾りには、つけない(行ける場所と無関係)', () => {
  const r = run([{ x: 0, z: 12, r: 0.6 }, { x: 20, z: 0, r: 0.6 }], [START, GOAL]);
  assert.strictEqual(r.n, 0);
});
check('1つずつ確かめる: 通れる分だけつけ、塞ぐ分は断る', () => {
  const r = run([{ x: -2, z: -1, r: 0.4 }, { x: 0, z: 0, r: 1.8 }, { x: 3, z: 1, r: 0.4 }], [START, GOAL]);
  assert.strictEqual(r.n, 2); assert.strictEqual(r.obstacles.length, 2);
});
check('出発点がふさがっているときは、何もつけない(確かめられないので安全側)', () => {
  assert.strictEqual(run([{ x: 0, z: 0, r: 0.5 }], [{ x: 0, z: -2.5 }, GOAL]).n, 0);
});
check('重要地点が無いときは、何もつけない', () => {
  assert.strictEqual(run([{ x: 0, z: 0, r: 0.5 }], []).n, 0);
});
check('すでにある丸型障害物と合わせて通路をふさぐときも、つけない', () => {
  assert.strictEqual(run([{ x: 0, z: 0.9, r: 0.5 }], [START, GOAL], false, [{ x: 0, z: -0.8, r: 0.5 }]).n, 0);
});
check('へや経由で回り込めるなら、大きな飾りでも通路はふさがらない(つく)', () => {
  assert.strictEqual(run([{ x: 0, z: 0, r: 1.8 }], [START, GOAL], true).n, 1);
});

/* ---- checkCollision: 内側に入ってしまっても、外へ出る動きは止めない ---- */
const checkCollision = load('js/main.ts', 'checkCollision', { Math, obstacles: [{ x: 0, z: 0, r: 1 }] });
check('輪の外から中へ入る動きは止まる(これまで通り)', () => {
  assert.strictEqual(checkCollision(1.2, 0, 0.5, 2, 0), true);
  assert.strictEqual(checkCollision(1.2, 0, 0.5), true);
});
check('輪の内側にいても、外へ向かう動きは許す(詰み防止)', () => {
  assert.strictEqual(checkCollision(0.6, 0, 0.5, 0.3, 0), false);
});
check('輪の内側で、中心へ近づく動きは止まる', () => {
  assert.strictEqual(checkCollision(0.1, 0, 0.5, 0.3, 0), true);
});
check('輪の外では、障害物の無い方向へ動ける', () => {
  assert.strictEqual(checkCollision(5, 0, 0.5, 4.8, 0), false);
});

/* ---- 組み込み(ソースの確認) ---- */
const stage = read('js/maze-stage14-16.ts'), main = read('js/main.ts');
check('Kenney小物は、置いたあとに当たり判定を足す', () => assert(/parent\.add\(model\);\s*addPropObstaclesFor\(\[model\]\)/.test(stage)));
check('岩・キノコ(scatterMazeDecorations)にも当たり判定を足す', () => assert(/decoStart[\s\S]*?scatterMazeDecorations[\s\S]*?addPropObstaclesFor\(stageDecorations\.slice\(decoStart\)\)/.test(stage)));
check('ボス部屋の水晶にも当たり判定を足す', () => assert(/eventPropKeyPoints = \[\{ x: 0, z: 7 \}[\s\S]*?addPropObstaclesFor\(stageDecorations\.filter/.test(stage)));
check('迷路の重要地点(出発点・仲間・ボス・回復・隠し箱・敵)を渡している', () => assert(/keyPoints\.push\(secretPos\)/.test(stage) && /enemies\.forEach\(\(e: any\)[\s\S]*?keyPoints\.push/.test(stage) && /eventPropKeyPoints = keyPoints/.test(stage)));
check('低い飾り(膝より下)には当たり判定をつけない', () => assert(/PROP_OBSTACLE_MIN_HEIGHT = 0\.45/.test(stage) && /size\.y < PROP_OBSTACLE_MIN_HEIGHT\) return \[\]/.test(stage)));
check('移動処理が現在位置を checkCollision へ渡している', () => assert(/checkCollision\(tryX, nz, 0\.5, nx, nz\)/.test(main) && /checkCollision\(nx, tryZ, 0\.5, nx, nz\)/.test(main)));

let failed = 0;
for (const [label, ok] of checks) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}`); failed++; }
}
console.log(`飾りの当たり判定テスト: ${checks.length - failed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
