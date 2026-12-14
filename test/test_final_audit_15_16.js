/**
 * test/test_final_audit_15_16.js — 最後の全点検(ステージ15・16)(2026/12/14)
 * 実ブラウザ実測で見つけた「範囲内なのに歩いて届かない」配置の回帰テスト。
 * 1) ステージ16: 徒歩範囲の円が重なっていても壁で隔てられれば届かない。
 *    回復の泉・隠し入口・夜の宝箱は到達可能性で候補を絞る。
 * 2) ステージ15: 回復の泉は幾何学的な近さではなく、ボスの門からの
 *    経路距離が一番近いセルへ置く(実測では門から24セル先だった)。
 * 実行方法: node test/test_final_audit_15_16.js
 */
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const stageSrc = read('js/maze-stage14-16.ts');
const generateSrc = read('js/maze-generate.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function mathWithRandom(rng) {
  return {
    floor: Math.floor, ceil: Math.ceil, round: Math.round,
    min: Math.min, max: Math.max, abs: Math.abs, random: rng,
  };
}

const stage16WalkReachableCells = loadActualFunction(
  'js/maze-stage14-16.ts', 'stage16WalkReachableCells').invoke;
const stage16BuildTrolleyRoute = loadActualFunction(
  'js/maze-stage14-16.ts', 'stage16BuildTrolleyRoute').invoke;
const stage16WalkReachableKeysForGrid = loadActualFunction(
  'js/maze-stage14-16.ts', 'stage16WalkReachableKeysForGrid',
  { stage16BuildTrolleyRoute, stage16WalkReachableCells, window: {} }).invoke;
const lateStageHealCell = loadActualFunction(
  'js/maze-stage14-16.ts', 'lateStageHealCell',
  { stage16WalkReachableCells }).invoke;

// ---- 合成グリッド: 円は重なるが壁で隔てられたセル ----
{
  // 3x3、全セル壁あり。中央(1,1)だけ西が開き、(1,0)は東が開く。
  // (1,2)は幾何学的には近いが壁で隔てられている。
  const grid = Array.from({ length: 3 }, () => Array.from({ length: 3 }, () => ({
    walls: { N: true, S: true, E: true, W: true },
  })));
  grid[1][1].walls.W = false; grid[1][0].walls.E = false;
  grid[1][1].walls.S = false; grid[2][1].walls.N = false;
  const zones = [{ x: 0, z: 0, r: 8 }]; // 中央セル中心(0,0)半径8: 全セル中心が範囲内
  const reach = stage16WalkReachableCells(grid, 3, 3, [{ r: 1, c: 1 }], zones, 5);
  check('徒歩到達: 壁の無い辺でつながるセルだけ届く',
    reach.has('1,1') && reach.has('1,0') && reach.has('2,1'));
  check('徒歩到達: 範囲内でも壁で隔てられたセルは届かない',
    !reach.has('1,2') && !reach.has('0,1') && !reach.has('0,0'));
  // 回復の泉(15形): 門(1,1)の斜め隣(0,2)等ではなく経路距離1のセル
  const heal15 = lateStageHealCell(grid, 3, 3, { r: 1, c: 1 }, new Set(), null, 5);
  check('回復の泉15: 門からの経路距離が一番近いセルを選ぶ',
    !!heal15 && ((heal15.r === 1 && heal15.c === 0) || (heal15.r === 2 && heal15.c === 1)),
    JSON.stringify(heal15));
  // 回復の泉(16形): 門前ホーム(1,0)から徒歩範囲内で届くセルだけ
  const heal16 = lateStageHealCell(grid, 3, 3, { r: 1, c: 1 }, new Set(), { r: 1, c: 0 }, 5);
  check('回復の泉16: 門前ホームから歩いて届くセルを選ぶ',
    !!heal16 && heal16.r === 2 && heal16.c === 1, JSON.stringify(heal16));
  const healBlocked = lateStageHealCell(
    grid, 3, 3, { r: 1, c: 1 }, new Set(['1,0', '2,1']), null, 5);
  check('回復の泉: 確保済みセルしか無ければ null(従来方式へ戻す)',
    healBlocked === null, JSON.stringify(healBlocked));
}

// ---- 実配置シミュレーション(15・16の固定シード相当) ----
const generateMaze = loadActualFunction('js/maze-generate.ts', 'generateMaze', {
  window: {}, currentMazeRooms: [], Math: mathWithRandom(mulberry32(1600200)),
}).invoke;
const braidMaze = loadActualFunction('js/maze-generate.ts', 'braidMaze', {
  window: { MAZE_BRAID_CHANCE: 0.2 }, Math: mathWithRandom(mulberry32(1600200)),
}).invoke;
const findFarthestCell = loadActualFunction('js/maze-generate.ts', 'findFarthestCell').invoke;

{
  const COLS = 11, ROWS = 11;
  const grid = generateMaze(COLS, ROWS, { roomCount: 1 });
  braidMaze(grid, COLS, ROWS);
  const bossCell = findFarthestCell(grid, COLS, ROWS);
  const route = stage16BuildTrolleyRoute(grid, COLS, ROWS, bossCell, [`${bossCell.r},${bossCell.c}`]);
  const gateCell = route.mainPath[route.gateIndex];
  const heal = lateStageHealCell(grid, COLS, ROWS, bossCell, new Set(), gateCell, 5);
  const reachable = stage16WalkReachableKeysForGrid(grid, COLS, ROWS, bossCell, 5);
  check('回復の泉16(実配置): ボスの門の近くで、門・ホーム自体ではない',
    !!heal && Math.max(Math.abs(heal.r - bossCell.r), Math.abs(heal.c - bossCell.c)) <= 3
    && !(heal.r === bossCell.r && heal.c === bossCell.c)
    && !(heal.r === gateCell.r && heal.c === gateCell.c), JSON.stringify(heal));
  check('徒歩到達(実配置): 線路・ホームのセル自体は配置先に含めない',
    !reachable.has('0,0') && !reachable.has(`${gateCell.r},${gateCell.c}`)
    && route.mainPath.every(p => !reachable.has(`${p.r},${p.c}`)));
  check('徒歩到達(実配置): 全セルが歩けるわけではない(トロッコだけの維持)',
    reachable.size < COLS * ROWS, `reachable=${reachable.size}`);
}

// ---- 静的ピン: 配置側の配線 ----
check('隠し入口16: 優先候補は徒歩範囲内で到達できるセルだけ',
  stageSrc.includes('stage16WalkReachableCells(\n            grid, cols, rows, stage16StationCells, wallZones, cellConst16)'));
check('回復の泉15・16: lateStageHealCell で選び、無ければ従来方式へ戻す',
  stageSrc.includes('healCellReserved = lateStageHealCell(grid, cols, rows, bossCell, healBlocked,')
  && stageSrc.includes('healCellReserved ?? findNearbyFreeCell(bossCell.r, bossCell.c, used)'));
check('夜の宝箱16: ホームから歩いて届く行き止まりだけに置く',
  generateSrc.includes('stage16WalkReachableKeysForGrid')
  && generateSrc.includes('deadEnds = deadEnds.filter(d => reachable.has(`${d.r},${d.c}`))'));
check('境界: 宝箱ID・報酬・点光源は変えていない',
  generateSrc.includes('const id = `night-chest-${stageNo}-${floorIdx}-${dayKey}`;')
  && !/PointLight/.test(stageSrc.slice(
    stageSrc.indexOf('function stage16WalkReachableCells'),
    stageSrc.indexOf('interface Stage16Node'))));

console.log(`\n${passed} passed / ${failed} failed`);
process.exit(failed ? 1 : 0);
