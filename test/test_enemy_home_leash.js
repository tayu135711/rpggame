/**
 * test/test_enemy_home_leash.js — 迷宮の敵の離れすぎ対策 (2026/12/09 追加)
 * 実行方法: node test/test_enemy_home_leash.js
 *
 * 背景: 実機で同種の敵2体が通路を挟んで離れ、プレイヤーが間に入る形になっていた。
 * 原因は徘徊が現在位置中心のランダムウォークで、時間が経つほど敵が迷宮中へ
 * 散らばっていたこと(追跡で離れた敵もその場から徘徊を再開していた)。
 *
 * 仕様:
 *  - 敵は配置位置(ホーム)を記録し、徘徊先はホームの半径内から選ぶ。
 *  - ホームから半径より離れたら帰宅モードになり、配置位置へ戻る
 *    (帰宅中は迷路の経路で壁を回り込む。経路が無い場面では横逃げで回り込む)。
 *  - 敵の強さ・数・捕獲率などの数値は変えない。
 *
 * テスト方法: js/main.ts の pickEnemyWanderTarget を抜き出して動かす
 * (test_dex_complete_reward.js と同じ方式)。帰宅の経路追従は静的チェックで固定する。
 */
const fs = require('fs');
const path = require('path');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const mainSrc = read('js/main.ts');
const mazeGenSrc = read('js/maze-generate.ts');
const mazeRenderSrc = read('js/maze-render.ts');

let passed = 0, failed = 0;
function check(label, ok, detail) {
  if (ok) { console.log(`  [PASS] ${label}`); passed++; }
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// --- main.ts から pickEnemyWanderTarget の塊を抜き出す ---
const start = mainSrc.indexOf('const ENEMY_HOME_RADIUS');
const triggerIdx = mainSrc.indexOf('function triggerEncounter', start);
if (start < 0 || triggerIdx < 0) throw new Error('pickEnemyWanderTarget が main.ts に見つからない');
// triggerEncounter の直前にある pickEnemyWanderTarget の閉じ括弧までを切り取る
// (間にコメントが入っても壊れないよう、最後の '\n}' を終端にする)
const end = mainSrc.lastIndexOf('\n}', triggerIdx);
if (end < start) throw new Error('pickEnemyWanderTarget の終端が見つからない');
const slice = mainSrc.slice(start, end + 2);
const js = transformSync(path.join(root, 'js/main.ts'), slice).code;

function makeEnemy(x, z, home) {
  const e = {
    mesh: { position: { x, z } },
    wanderTarget: {
      x, z,
      set(nx, _y, nz) { this.x = nx; this.z = nz; },
    },
  };
  if (home) { e.homeX = home.x; e.homeZ = home.z; }
  return e;
}

const api = new Function(`${js}\nreturn { pickEnemyWanderTarget, ENEMY_HOME_RADIUS };`)();
const R = api.ENEMY_HOME_RADIUS;

console.log('\n--- A. 徘徊先はホームのまわりだけ ---');
{
  const e = makeEnemy(10, 20, { x: 10, z: 20 });
  let allInside = true;
  let anyReturning = false;
  for (let i = 0; i < 200; i++) {
    api.pickEnemyWanderTarget(e);
    const d = Math.hypot(e.wanderTarget.x - 10, e.wanderTarget.z - 20);
    if (d > R * 0.85 + 1e-9) allInside = false;
    if (e.returningHome) anyReturning = true;
    // 徘徊先へ移動したことにする(ランダムウォークの模擬)
    e.mesh.position.x = e.wanderTarget.x;
    e.mesh.position.z = e.wanderTarget.z;
  }
  check('200回徘徊してもホーム半径の内側に留まる', allInside);
  check('ホーム近くでは帰宅モードにならない', !anyReturning);
}

console.log('\n--- B. 離れすぎたら帰宅モード ---');
{
  const e = makeEnemy(10 + R + 5, 20, { x: 10, z: 20 });
  api.pickEnemyWanderTarget(e);
  check('半径より離れたら帰宅モードになる', e.returningHome === true);
  check('帰宅モードの目標はホームそのもの', e.wanderTarget.x === 10 && e.wanderTarget.z === 20);
  check('帰宅開始時に経路タイマーが初期化される', e.homePathTimer === 0);

  // ホームへ戻ったあとは通常徘徊に戻る
  e.mesh.position.x = 10.5; e.mesh.position.z = 20;
  api.pickEnemyWanderTarget(e);
  check('ホーム近くに戻れば帰宅モードが解ける', e.returningHome === false);
}

console.log('\n--- C. ホーム未設定の敵は現在位置で初期化 ---');
{
  const e = makeEnemy(-4, 8, null);
  api.pickEnemyWanderTarget(e);
  check('homeX/homeZ が現在位置で初期化される', e.homeX === -4 && e.homeZ === 8);
  check('初期化直後は帰宅モードにならない', e.returningHome === false);
}

console.log('\n--- D. 同種ペアが離れない(配置間隔の維持) ---');
{
  // 2セル離れて配置された同種2体が、徘徊を繰り返しても互いの近くに留まる
  const a = makeEnemy(0, 0, { x: 0, z: 0 });
  const b = makeEnemy(8, 0, { x: 8, z: 0 });
  let maxDist = 0;
  for (let i = 0; i < 300; i++) {
    for (const e of [a, b]) {
      api.pickEnemyWanderTarget(e);
      e.mesh.position.x = e.wanderTarget.x;
      e.mesh.position.z = e.wanderTarget.z;
    }
    maxDist = Math.max(maxDist, Math.hypot(a.mesh.position.x - b.mesh.position.x, a.mesh.position.z - b.mesh.position.z));
  }
  check('ペアの最大距離が配置間隔+半径2つ分を超えない', maxDist <= 8 + R * 2 * 0.85 + 1e-9, `maxDist=${maxDist}`);
}

console.log('\n--- E. 実装の静的固定 ---');
check('spawnEnemy が配置位置をホームとして記録する',
  mazeGenSrc.includes('homeX: x') && mazeGenSrc.includes('homeZ: z'));
check('MazeEnemy 型にホーム関連フィールドがある',
  mazeRenderSrc.includes('homeX?: number') && mazeRenderSrc.includes('returningHome?: boolean'));
check('AIループがホーム未設定の敵を初期化する',
  mainSrc.includes("typeof e.homeX !== 'number'"));
check('帰宅中は迷路の経路(mazeFindPath)で戻る',
  mainSrc.includes('e.homePath = mazeFindPath(grid, from.r, from.c, to.r, to.c)'));
check('帰宅中の壁衝突では経路を引き直して横逃げする',
  mainSrc.includes('帰宅中の壁衝突'));
check('徘徊先の選択は pickEnemyWanderTarget に集約されている',
  mainSrc.includes('pickEnemyWanderTarget(e);'));
check('旧ランダムウォーク(現在位置±3)が残っていない',
  !mainSrc.includes('(Math.random() - 0.5) * 6'));

console.log(`\n結果: ${passed} passed / ${failed} failed`);
process.exit(failed ? 1 : 0);
