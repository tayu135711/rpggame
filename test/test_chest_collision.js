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
  return src
    .replace(/:\s*(number\[\]|number|boolean|any|void|MazeChest)(?=\s*[,)=;{])/g, '');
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
  ${extractFn(gen, 'propPassageWidths')}
  ${extractFn(gen, 'addHealSpotObstacle')}
  ${extractFn(gen, 'addChestObstacle')}
  ${extractFn(gen, 'removeChestObstacle')}
  this.__add = addChestObstacle;
  this.__remove = removeChestObstacle;
  this.__fit = fitPropObstacleRadius;
  this.__addHeal = addHealSpotObstacle;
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

check('細い通路の真ん中の泉は判定を付けず、通路の先へ歩ける(ステージ12部屋6)', () => {
  // レーン幅2.1(仕切り壁 x=0 と x=2.1、厚さ0.5)、泉は中心(1.05, 0.4)、蓋壁 z=-1
  mazeWallColliders.push(
    { minX: -0.25, maxX: 0.25, minZ: -8, maxZ: 2 },
    { minX: 1.85, maxX: 2.35, minZ: -8, maxZ: 2 },
    { minX: 0, maxX: 2.1, minZ: -1.25, maxZ: -0.75 },
  );
  const before = obstacles.length;
  const ob = ctx.__addHeal(1.05, 0.4);
  assert.strictEqual(ob, null, '塞がる場所では判定を付けない');
  assert.strictEqual(obstacles.length, before);
  mazeWallColliders.length = 0;
});
check('少し広い行き止まりの泉は判定を縮めて残し、横を通れる(ステージ12部屋3)', () => {
  // レーン幅3.0(外周 x=-4.2、仕切り x=-1.2)、泉は中心(-2.7, 0.2)、蓋壁 z=-1
  mazeWallColliders.push(
    { minX: -4.45, maxX: -3.95, minZ: -8, maxZ: 2 },
    { minX: -1.45, maxX: -0.95, minZ: -8, maxZ: 2 },
    { minX: -4.2, maxX: -1.2, minZ: -1.25, maxZ: -0.75 },
  );
  const ob = ctx.__addHeal(-2.7, 0.2);
  assert(ob && ob.r < 0.55, '判定が縮む r=' + (ob && ob.r));
  // 主人公の中心は壁面から0.4離れた範囲 [-3.55, -1.85] を動ける。
  // 泉の排他半径(r+0.5)が中心からの最大横ずれ0.85より小さいので横を通れる。
  assert(ob.r + 0.5 < 0.85, '横を通れない r=' + ob.r);
  obstacles.length = 0;
  mazeWallColliders.length = 0;
});
check('開けた場所の泉は判定半径0.55のまま', () => {
  const ob = ctx.__addHeal(10, 10);
  assert.strictEqual(ob.r, 0.55);
  obstacles.length = 0;
});
check('宝箱は細い通路でも判定を縮めすぎない(行き止まりの目的地)', () => {
  mazeWallColliders.push(
    { minX: -0.25, maxX: 0.25, minZ: -8, maxZ: 2 },
    { minX: 1.85, maxX: 2.35, minZ: -8, maxZ: 2 },
  );
  assert.strictEqual(ctx.__fit(1.05, 0.4, 0.62), 0.62);
  mazeWallColliders.length = 0;
});

/* ---- 組み込み(ソースの確認) ---- */
const genSrc = read('js/maze-generate.ts');
const mainSrc = read('js/main.ts');
check('通常・ミミック・あほなミミックの宝箱すべてに判定が付く', () => {
  assert.strictEqual((genSrc.match(/obstacle: addChestObstacle\(x, z\)/g) || []).length, 3);
});
check('openChest で判定を外す', () => assert(/function openChest\(chest: MazeChest\): void \{\s*if \(chest\.opened\) return;\s*chest\.opened = true;[\s\S]{0,200}?removeChestObstacle\(chest\);/.test(genSrc)));
check('開ける判定は中心距離1.4未満のまま', () => assert(/if \(cd < 1\.4\)/.test(mainSrc)));
check('回復の泉にも判定が付く(細い通路を塞ぐ場所では付けない)', () => assert(/function spawnHealSpot[\s\S]{0,600}?addHealSpotObstacle\(x, z\)/.test(genSrc)));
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
