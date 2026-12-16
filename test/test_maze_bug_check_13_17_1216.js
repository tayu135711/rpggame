/**
 * test/test_maze_bug_check_13_17_1216.js — ステージ13〜17・イベント101〜105・
 * 無限の島のバグ点検(2026/12/16)で直した不具合の回帰テスト。
 * 1) わなが入口の隣セル(壁越しで経路距離3以上)に置かれない
 * 2) 101の船長フィギュアとボス会話演出モデルが重ならない(会話中だけ隠す)
 * 3) 無限の島ボス階の下りの階段はゴールセル中心に出る(壁際で倒しても登れる)
 *    繰り返し制覇の文言で初回報酬が現れたと言わない
 * 4) 記憶のかけら・飴の糸の山・石像のきらめきが共通上下動で沈まない
 * 実行方法: node test/test_maze_bug_check_13_17_1216.js
 */
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const gen = read('js/maze-generate.ts');
const main = read('js/main.ts');
const stage13 = read('js/maze-stage13.ts');
const stage1416 = read('js/maze-stage14-16.ts');
const infinite = read('js/infinite-island.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

// ---- 1) わな配置: 入口の隣セルを除く ----
const validateTrapPlacement = loadActualFunction('js/maze-generate.ts', 'validateTrapPlacement').invoke;
const selectTrapCells = loadActualFunction('js/maze-generate.ts', 'selectTrapCells', {
  TRAP_STAGES: [2, 3, 5, 6, 7, 8, 11, 13, 14, 15, 16],
  validateTrapPlacement,
}).invoke;
{
  // 入口(0,0)の隣(1,0)だけが「経路距離3以上・本線から外れた」候補になる台帳。
  // 壁越しで遠回りする地形を模す。ここに置くと validateTrapPlacement が
  // 「わなが入口の隣にある」と判定する。
  const rows = 6, cols = 6;
  const claimed = new Set();
  const ledger = {
    rows, cols,
    walkable: () => true,
    isClaimed: (r, c) => claimed.has(`${r},${c}`),
    claim: (r, c) => { if (claimed.has(`${r},${c}`)) return false; claimed.add(`${r},${c}`); return true; },
    // 候補になるのは入口の隣(1,0)だけ(他は入口距離0で除外される)
    dist: Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => (r === 1 && c === 0) ? 5 : 0)),
    offPath: Array.from({ length: rows }, () => new Array(cols).fill(2)),
    ratio: () => 0.5,
  };
  const grid = Array.from({ length: rows }, () => Array.from({ length: cols }, () => ({
    walls: { N: false, S: false, E: false, W: false },
  })));
  const traps = selectTrapCells(ledger, grid, cols, rows, 0, 0, 5, 5, 16, 0);
  check('わなが入口の隣セル(1,0)に置かれない',
    !traps.some((t) => Math.max(Math.abs(t.r), Math.abs(t.c)) <= 1),
    JSON.stringify(traps));
  check('わな配置の検証で入口隣接の指摘が出ない',
    !validateTrapPlacement(grid, cols, rows, 0, 0, 5, 5, traps)
      .some((i) => i.includes('入口の隣')));
  check('候補の入口隣接除外が実装にある',
    gen.includes('if (cheb({ r, c }, { r: startR, c: startC }) < 2) continue;'));
}

// ---- 2) 101 船長フィギュアとボス会話の重なり ----
// 門(0,-23)の手前1.65に演出モデル(0,-21.35)、船長フィギュアは(0,-20.5)。
// 距離0.85で重なるため、会話の間だけ重なる装飾を隠して終わったら戻す。
check('101の船長フィギュアと演出モデルの距離が重なる配置である(前提)',
  Math.abs((-23 + 1.65) - (-20.5)) < 1.2
  && stage1416.includes('captainFigure.position.set(0, 0, -20.5)')
  && stage1416.includes('spawnBossGate(0, -23, {'));
check('ボス会話中は立ち位置と重なる装飾を隠し、門は隠さない',
  main.includes('hiddenDecorations')
  && main.includes('obj === gateMesh')
  && main.includes('Math.hypot(obj.position.x - opts.bossX, obj.position.z - opts.bossZ) < 1.2'));
check('会話演出の終了で隠した装飾を戻す',
  main.includes('for (const entry of st.hiddenDecorations)')
  && main.includes('entry.obj.visible = entry.visible'));

// ---- 3) 無限の島: 階段位置と繰り返し制覇の文言 ----
check('下りの階段はゴールセル中心の記録位置に出す',
  infinite.includes('infiniteBossStairsPos = { x: cellToWorldX(plan.bossCell.c), z: cellToWorldZ(plan.bossCell.r) }')
  && infinite.includes('const goalX = infiniteBossStairsPos ? infiniteBossStairsPos.x'));
check('繰り返し制覇では初回報酬が現れたと言わない',
  infinite.includes("? '最深部の岩が開き、青く光る記念碑と、潮の流れのような靴が 現れた。'")
  && infinite.includes(": '最深部の岩が開き、青い光が 静かに差し込んだ。'"));

// ---- 4) きらめきの基準高さ・発光 ----
check('記憶のかけら(13)は基準高さ0.95・発光基準0.85を渡す',
  stage13.includes('group.userData.sparkleBaseY = 0.95;')
  && stage13.includes('group.userData.markerEmissiveBase = 0.85;'));
check('飴の糸の山(16)は基準高さ0.95を渡す',
  stage1416.includes('group.userData.sparkleBaseY = 0.95;'));
check('石像の回想(17)は基準高さ0.85を渡す',
  stage1416.includes('group.userData.sparkleBaseY = 0.85;'));
check('共通更新は発光基準があるマーカーを弱い値で上書きしない',
  gen.includes('u.markerEmissiveBase * (0.7 + pulse * 0.45)'));

// ---- 同系統: 既存の基準高さ(14かき氷・15砂山)が壊れていない ----
check('かき氷の山(14)の基準高さ1.95は従来どおり',
  stage1416.includes('group.userData.sparkleBaseY = 1.95;'));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
