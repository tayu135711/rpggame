/**
 * test/test_stage13_refresh.js — ステージ13刷新「焼きいもの香りの回廊」(2026/12/13)
 * 1) 本線の香りの筋: 入口→ボスの門の経路が引け、全セル到達可能(香りなしでも通れる)。
 * 2) 記憶のかけら3つ: 台帳で本線から外れたセルに確保でき、枝の香りが結べる。
 * 3) 通常宝箱1つ(総数維持)・記憶の扉の金箱は★4上限・扉は門の近く。
 * 4) 配置の重なりなし(敵8・仲良し・回復・宝箱・かけら・扉・隠し部屋入口)。
 * 5) 会話: かけら3つとも真面目/普通/面白の3択、主人公の一人称なし。
 * 6) 静的ピン: 香りの案内文、粒子に点光源なし、渦(驚き要素)併存、更新配線。
 * 実行方法: node test/test_stage13_refresh.js
 */
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const stage13Src = read('js/maze-stage13.ts');
const storySrc = read('js/story.ts');
const mainSrc = read('js/main.ts');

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

// ---- 実コードの読み込み ----
const mazeMath = mathWithRandom(mulberry32(1300200));
const generateMaze = loadActualFunction('js/maze-generate.ts', 'generateMaze', {
  window: {}, currentMazeRooms: [], Math: mazeMath,
}).invoke;
const braidMaze = loadActualFunction('js/maze-generate.ts', 'braidMaze', {
  window: { MAZE_BRAID_CHANCE: 0.2 }, Math: mazeMath,
}).invoke;
const findFarthestCell = loadActualFunction('js/maze-generate.ts', 'findFarthestCell').invoke;
const createPlacementLedger = loadActualFunction('js/maze-generate.ts', 'createPlacementLedger').invoke;
const mazeFindPath = loadActualFunction('js/maze-generate.ts', 'mazeFindPath', {
  window: {}, mazeDoorEdgePassable: () => false,
}).invoke;
const isStarCappedChestId = loadActualFunction('js/maze-generate.ts', 'isStarCappedChestId', {
  window: {}, EVENT_UNLOCK_GOLD_CHEST_IDS: [],
}).invoke;
const capChestEquipRarity = loadActualFunction('js/maze-generate.ts', 'capChestEquipRarity', {
  window: {}, isStarCappedChestId,
}).invoke;
const stage13MainPathCells = loadActualFunction('js/maze-stage13.ts', 'stage13MainPathCells', {
  mazeFindPath,
}).invoke;
const stage13BranchCells = loadActualFunction('js/maze-stage13.ts', 'stage13BranchCells', {
  mazeFindPath,
}).invoke;
const stage13FragmentCount = loadActualFunction('js/maze-stage13.ts', 'stage13FragmentCount', {
  storyFlags: { stage13MemoryFragment1: true, stage13MemoryFragment3: true },
  STAGE13_FRAGMENT_FLAGS: ['stage13MemoryFragment1', 'stage13MemoryFragment2', 'stage13MemoryFragment3'],
}).invoke;

// ---- 配置シミュレーション(実配置と同じ順序・条件) ----
const COLS = 11, ROWS = 11;
const grid = generateMaze(COLS, ROWS, {});
braidMaze(grid, COLS, ROWS);
const bossCell = findFarthestCell(grid, COLS, ROWS);
const ledger = createPlacementLedger(grid, COLS, ROWS, bossCell.r, bossCell.c, { rng: mulberry32(777) });
ledger.claimFixed(0, 0, 'start');
ledger.claimFixed(bossCell.r, bossCell.c, 'goal');

const mainPath = stage13MainPathCells(grid, bossCell);
check('本線: 入口からボスの門まで経路が引ける(香りなしでも通れる)',
  mainPath.length > 1 && mainPath[0].r === 0 && mainPath[0].c === 0
  && mainPath[mainPath.length - 1].r === bossCell.r && mainPath[mainPath.length - 1].c === bossCell.c,
  `path=${mainPath.length} boss=${bossCell.r},${bossCell.c}`);
check('本線: 連続するセル同士が壁なしでつながっている',
  mainPath.every((p, i) => {
    if (i === 0) return true;
    const prev = mainPath[i - 1];
    const dr = p.r - prev.r, dc = p.c - prev.c;
    if (Math.abs(dr) + Math.abs(dc) !== 1) return false;
    const cell = grid[prev.r][prev.c];
    if (dr === -1) return !cell.walls.N;
    if (dr === 1) return !cell.walls.S;
    if (dc === 1) return !cell.walls.E;
    return !cell.walls.W;
  }));

// 敵8体
const enemyCells = [];
for (let i = 0; i < 8; i++) {
  const spot = ledger.pick('enemy', { minDistFromStart: 3, minSeparation: 2 });
  if (spot) enemyCells.push(spot);
}
check('敵: 8体を台帳で確保できる(総数維持)', enemyCells.length === 8, `got=${enemyCells.length}`);

// 通常宝箱1つ
const chestCell = ledger.pick('chest', {
  bandMin: 0.25, bandMax: 0.9, minOffPath: 1, preferDeadEnd: true, minSeparation: 2,
});
check('通常宝箱: 本線から外れたセルに1つ置ける', !!chestCell);

// 記憶のかけら3つ
const bands = [[0.12, 0.42], [0.4, 0.68], [0.66, 0.95]];
const fragmentCells = bands.map(([bandMin, bandMax]) => ledger.pick('secret', {
  bandMin, bandMax, minOffPath: 1, preferDeadEnd: true, minSeparation: 2, minDistFromStart: 2,
}));
check('かけら: 3つとも確保できる', fragmentCells.every(Boolean),
  JSON.stringify(fragmentCells));
check('かけら: 本線から外れている(枝の香りの先)',
  fragmentCells.every(p => p && ledger.offPath[p.r][p.c] >= 1));
check('かけら: 入口から到達できる',
  fragmentCells.every(p => p && mazeFindPath(grid, 0, 0, p.r, p.c).length > 0));
check('枝の香り: 本線からかけらへ結ぶセル列が引ける',
  fragmentCells.every(p => p && stage13BranchCells(grid, mainPath, p).length >= 1));
check('かけら数: storyFlags から数えられる', stage13FragmentCount() === 2);

// 記憶の扉(門の近く)
const doorCell = ledger.pickNear('secret', bossCell.r, bossCell.c);
check('記憶の扉: ボスの門の近くに置ける',
  !!doorCell && Math.max(Math.abs(doorCell.r - bossCell.r), Math.abs(doorCell.c - bossCell.c)) <= 2,
  JSON.stringify(doorCell));

// 重なりなし
const placed = [
  ...enemyCells.map(p => `${p.r},${p.c}`),
  chestCell && `${chestCell.r},${chestCell.c}`,
  ...fragmentCells.map(p => p && `${p.r},${p.c}`),
  doorCell && `${doorCell.r},${doorCell.c}`,
  '0,0', `${bossCell.r},${bossCell.c}`,
].filter(Boolean);
check('配置: 重要物同士が同じセルに重ならない', new Set(placed).size === placed.length,
  placed.join(' '));
check('配置: 台帳の検証で到達不能な配置がない',
  ledger.validate().filter(s => s.includes('到達できない')).length === 0,
  ledger.validate().join(' / '));

// ★4上限
check('隠し報酬: 記憶の扉の金箱は★4上限の対象',
  isStarCappedChestId('hidden-13-memory-door-chest') === true);
check('隠し報酬: ★5抽選でも★4に切られる', capChestEquipRarity('hidden-13-memory-door-chest', 5) === 4);

// ---- 会話 ----
for (let i = 1; i <= 3; i++) {
  const key = `stage13MemoryFragment${i}`;
  const idx = storySrc.indexOf(key + ':');
  const slice = idx >= 0 ? storySrc.slice(idx, idx + 2600) : '';
  check(`会話: ${key} に真面目/普通/面白の3択がある`,
    slice.includes("tone: 'serious'") && slice.includes("tone: 'normal'") && slice.includes("tone: 'funny'"));
  check(`会話: ${key} の主人公の返事に一人称(ぼく/わたし)が無い`,
    !/name: 'あなた', text: '[^']*(ぼく|わたし)/.test(slice));
}
check('会話: 記憶の扉の限定会話がある', storySrc.includes('stage13MemoryDoorOpen:'));

// ---- 静的ピン ----
check('案内: ガイド文が香りの筋を指す',
  stage13Src.includes('焼きいもの香りの筋をたどって祭壇へ'));
check('案内: 入場会話も香りの筋を指す(光る道の文言が残っていない)',
  storySrc.includes('焼きいもの香りの筋をたどれば') && !storySrc.includes('足元の光をたどれば'));
check('香り: 粒子に点光源を使わない(重さ対策)',
  !/PointLight/.test(stage13Src.slice(stage13Src.indexOf('buildStage13Scent'), stage13Src.indexOf('updateStage13Scent'))));
check('香り: Points 1つで描く', stage13Src.includes('new THREE.Points('));
check('渦と併存: resetExploration(驚き要素・渦)を従来どおり呼ぶ',
  stage13Src.includes('resetExploration(grid,'));
check('隠し部屋: 従来どおり置き、香りが壁へ吸い込まれる手がかりを足す',
  stage13Src.includes('spawnHiddenRoomForGridStage(13, 0)') && stage13Src.includes('hiddenRoom.wallX'));
check('通常宝箱: 隠し箱ではなく見える宝箱として置く',
  stage13Src.includes("spawnChest(cellToWorldX(chestCell.c)") && !stage13Src.includes("kind: 'chest'"));
check('台帳: beginMazePlacement で配置を管理する',
  stage13Src.includes('beginMazePlacement(grid, cols, rows, bossCell)'));
check('更新配線: main.ts が香りの更新を呼ぶ', mainSrc.includes('updateStage13Scent'));
check('扉: 判定を付けない(集めなくても祭壇へ進める)',
  !/addWallSegment|addRemovableWallSegment/.test(
    stage13Src.slice(stage13Src.indexOf('function buildStage13MemoryDoor'), stage13Src.indexOf('function openStage13MemoryDoor'))));

// ---- 2026/12/14 見直し修正の回帰固定 ----
// かけら配置: 距離帯・分離距離が厳しくても本線上へ置かない
// (実測ではかけら3つのうち2つが本線上に置かれ、桃色粒子が2個だけだった)
{
  const stage13PickFragmentCell = loadActualFunction('js/maze-stage13.ts', 'stage13PickFragmentCell', {
    Math: mathWithRandom(mulberry32(42)),
  }).invoke;
  const claimed = new Set(['1,2']);
  const fakeLedger = {
    rows: 3, cols: 5,
    walkable: () => true,
    isClaimed: (r, c) => claimed.has(`${r},${c}`),
    isDeadEnd: () => false,
    offPath: [[1, 1, 1, 1, 1], [0, 0, 0, 0, 0], [1, 1, 1, 1, 1]],
    dist: [[2, 3, 4, 5, 6], [0, 1, 2, 3, 4], [2, 3, 4, 5, 6]],
    ratio: (r, c) => c / 4,
    claimsList: () => [{ r: 1, c: 2, owner: 'goal', priority: 100 }],
    claim: (r, c) => { claimed.add(`${r},${c}`); return true; },
    pick: () => ({ r: 1, c: 2 }), // 従来pickの本線フォールバック相当
  };
  const spot = stage13PickFragmentCell(fakeLedger, 0.4, 0.68);
  check('かけら配置: 分離距離を緩めても本線から外れたセルを選ぶ',
    !!spot && fakeLedger.offPath[spot.r][spot.c] >= 1, JSON.stringify(spot));
}
check('かけら配置: 実配置が stage13PickFragmentCell を使う',
  stage13Src.includes('stage13PickFragmentCell(ledger, bandMin, bandMax)'));
check('枝の香り: 集めたかけらへは引かない(未収集だけ fragmentCells に入れる)',
  /storyFlags\[flag\]\) return;\s*\n\s*fragmentCells\.push\(spot\);/.test(stage13Src));
// ループ13: 扉板は二値消失ではなく沈下演出の完了後に親から外して破棄する形へ変更。
check('記憶の扉: 開くときに扉板を親グループから外す(scene.removeでは外れない)',
  stage13Src.includes('anim.panel.parent.remove(anim.panel)')
  && stage13Src.includes('disposeStage13Object(anim.panel);')
  && !stage13Src.includes('scene.remove(stage13MemoryDoorPanel);'));
check('記憶の扉: 金箱を二重に出さない',
  stage13Src.includes('alreadySpawned'));

// かけら配置: 距離帯の中に隣接セルしか無くても、帯を広げて分離距離を守る
// (最終点検実測: かけら2つが (1,0)・(2,0) と隣り合っていた)
{
  const stage13PickFragmentCell = loadActualFunction('js/maze-stage13.ts', 'stage13PickFragmentCell', {
    Math: mathWithRandom(mulberry32(7)),
  }).invoke;
  const claimed = new Set(['0,3']);
  const fakeLedger = {
    rows: 1, cols: 7,
    walkable: () => true,
    isClaimed: (r, c) => claimed.has(`${r},${c}`),
    isDeadEnd: () => false,
    offPath: [[1, 1, 1, 1, 1, 1, 1]],
    dist: [[2, 3, 4, 5, 6, 7, 8]],
    ratio: (r, c) => c / 6,
    claimsList: () => [{ r: 0, c: 3, owner: 'secret', priority: 60 }],
    claim: (r, c) => { claimed.add(`${r},${c}`); return true; },
    pick: () => null,
  };
  const spot = stage13PickFragmentCell(fakeLedger, 0.4, 0.68);
  check('かけら配置: 帯を広げてでも既存かけらと隣り合わない',
    !!spot && Math.abs(spot.c - 3) >= 2, JSON.stringify(spot));
}

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
