/* 宝箱の当たり判定(2026/12/13 実機指示)。
   宝箱を通り抜けられず、開けられる距離に立てて、開けたら判定が外れることを確かめる。
   同じ系統の回復の泉と、ステージ14以降・ボスの間の松明の登録範囲も固定する。 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');

function stripTypes(file, src) {
  try {
    const { transformSync } = require('rolldown/experimental');
    const r = transformSync(path.join(root, file), src);
    if (r.errors.length === 0) return r.code;
  } catch (_e) { /* rolldown なし */ }
  return src;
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

const gen = stripTypes('js/maze-generate.ts', read('js/maze-generate.ts'));
const obstacles = [];
const mazeWallColliders = [];
const ctx = vm.createContext({ Math, obstacles, mazeWallColliders, window: {} });
vm.runInContext(`
  const CHEST_OBSTACLE_R = 0.62;
  ${extractFn(gen, 'fitPropObstacleRadius')}
  ${extractFn(gen, 'addChestObstacle')}
  ${extractFn(gen, 'removeChestObstacle')}
  this.__add = addChestObstacle;
  this.__remove = removeChestObstacle;
  this.__fit = fitPropObstacleRadius;
`, ctx);

const checks = [];
const check = (label, fn) => { try { fn(); checks.push([label, true]); } catch (e) { checks.push([`${label}  ← ${e.message}`, false]); } };

check('宝箱の判定は obstacles に丸型で登録される', () => {
  const ob = ctx.__add(3, -2);
  assert.strictEqual(obstacles.length, 1);
  assert.deepStrictEqual({ x: ob.x, z: ob.z, r: ob.r }, { x: 3, z: -2, r: 0.62 });
});
check('開けたら判定が外れる(見えない壁を残さない)', () => {
  const chest = { obstacle: obstacles[0] };
  ctx.__remove(chest);
  assert.strictEqual(obstacles.length, 0);
  assert.strictEqual(chest.obstacle, undefined);
  ctx.__remove(chest); // 二重に外しても落ちない
  ctx.__remove(null);
});
check('判定半径+主人公半径(0.5)が開ける距離(1.4)より小さい', () => {
  assert(0.62 + 0.5 < 1.4, '正面から開けられる距離に立てない');
});
check('回復の泉の判定半径+主人公半径が発動距離(1.8)より小さい', () => {
  assert(0.55 + 0.5 < 1.8);
});
check('壁に近い宝箱は、細い隙間ができない半径へ縮む', () => {
  // 隠し部屋の中央(壁の内面まで1.75)では通行幅0.23の隙間になるため0.35へ縮む
  mazeWallColliders.push({ minX: 1.75, maxX: 2.25, minZ: -5, maxZ: 5 });
  const r = ctx.__fit(0, 0, 0.62);
  assert(Math.abs(r - 0.35) < 1e-9, 'r=' + r);
  mazeWallColliders.length = 0;
  assert.strictEqual(ctx.__fit(0, 0, 0.62), 0.62); // 壁が無ければそのまま
});

/* ---- 組み込み(ソースの確認) ---- */
const genSrc = read('js/maze-generate.ts');
const mainSrc = read('js/main.ts');
check('通常・ミミック・あほなミミックの宝箱すべてに判定が付く', () => {
  assert.strictEqual((genSrc.match(/obstacle: addChestObstacle\(x, z\)/g) || []).length, 3);
});
check('openChest で判定を外す', () => assert(/function openChest\(chest: MazeChest\): void \{\s*if \(chest\.opened\) return;\s*chest\.opened = true;[\s\S]{0,200}?removeChestObstacle\(chest\);/.test(genSrc)));
check('開ける判定は中心距離1.4未満のまま', () => assert(/if \(cd < 1\.4\)/.test(mainSrc)));
check('回復の泉にも判定が付く', () => assert(/function spawnHealSpot[\s\S]{0,600}?obstacles\.push\(\{ x, z, r: fitPropObstacleRadius\(x, z, 0\.55\) \}\)/.test(genSrc)));
check('ステージ1の空っぽ宝箱と101の船長の宝箱にも判定が付く', () => {
  assert(/addChestObstacle\(x, z\)/.test(read('js/maze-stage1.ts')));
  assert(/addChestObstacle\(x, z\)/.test(read('js/maze-stage14-16.ts')));
});
check('松明・飾りの判定登録はステージ14以降とボスの間にも広がっている', () => {
  assert(/mapMode !== 'stage' && mapMode !== 'bossArena'/.test(genSrc));
  assert(!/stageNo > 13/.test(genSrc));
});
check('宝箱の判定半径はソースでも0.62', () => assert(/const CHEST_OBSTACLE_R = 0\.62;/.test(genSrc)));

let failed = 0;
for (const [label, ok] of checks) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}`); failed++; }
}
console.log(`宝箱の当たり判定テスト: ${checks.length - failed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
