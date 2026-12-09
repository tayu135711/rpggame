// 迷宮再設計 Phase 3 ステージ5「光を運ぶ」のテスト (node test/test_maze_phase3_s5.js)
// 2026-12-09: 光の橋の開閉・光なしで本線到達可能・光のリセット・
// 2階改変(左右反転・扉ずらし・近道・静かな間)・家具のhidden条件を検証する。
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const stage5Src = read('js/maze-stage5.ts');
const genSrc = read('js/maze-generate.ts');
const decorSrc = read('js/island-decoration.ts');
const scenerySrc = read('js/models-scenery.ts');
const mainSrc = read('js/main.ts');

// ---- 実コードの読み込み ----
const spiritLightVisionMult = loadActualFunction('js/maze-stage5.ts', 'spiritLightVisionMult').invoke;
const spiritGateOpenFor = loadActualFunction('js/maze-stage5.ts', 'spiritGateOpenFor').invoke;
const mirrorMazeGridHorizontally = loadActualFunction('js/maze-stage5.ts', 'mirrorMazeGridHorizontally').invoke;
const bfsDistances = loadActualFunction('js/maze-generate.ts', 'bfsDistances').invoke;
const mazeEdgeOpen = loadActualFunction('js/maze-generate.ts', 'mazeEdgeOpen').invoke;
const setMazeEdge = loadActualFunction('js/maze-generate.ts', 'setMazeEdge').invoke;
const mazeReachableCount = loadActualFunction('js/maze-generate.ts', 'mazeReachableCount', { bfsDistances }).invoke;
const cloneMazeGrid = loadActualFunction('js/maze-generate.ts', 'cloneMazeGrid').invoke;
const findMazeShortcutEdge = loadActualFunction('js/maze-generate.ts', 'findMazeShortcutEdge', { bfsDistances, mazeEdgeOpen, setMazeEdge }).invoke;
const findFarthestCell = loadActualFunction('js/maze-generate.ts', 'findFarthestCell').invoke;
function extractStringArray(src, constName) {
  const m = src.match(new RegExp('const ' + constName + '[^=]*= \\[([^\\]]*)\\]'));
  if (!m) return null;
  return m[1].split(',').map(s => s.trim().replace(/^'|'$/g, '')).filter(Boolean);
}
const EVENT_UNLOCK_GOLD_CHEST_IDS = extractStringArray(genSrc, 'EVENT_UNLOCK_GOLD_CHEST_IDS');
const isStarCappedChestId = loadActualFunction('js/maze-generate.ts', 'isStarCappedChestId', { EVENT_UNLOCK_GOLD_CHEST_IDS }).invoke;
const capChestEquipRarity = loadActualFunction('js/maze-generate.ts', 'capChestEquipRarity', { isStarCappedChestId }).invoke;

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = (t + Math.imul(t ^ t >>> 7, 61 | t)) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function mathWithRandom(rng) {
  return {
    floor: Math.floor, ceil: Math.ceil, round: Math.round,
    min: Math.min, max: Math.max, abs: Math.abs, random: rng,
  };
}
const mazeMath = mathWithRandom(mulberry32(570402));
const generateMaze = loadActualFunction('js/maze-generate.ts', 'generateMaze', {
  window: {}, currentMazeRooms: [], Math: mazeMath,
}).invoke;
const braidMaze = loadActualFunction('js/maze-generate.ts', 'braidMaze', {
  window: { MAZE_BRAID_CHANCE: 0.2 }, Math: mazeMath,
}).invoke;

// ---- 光の橋の開閉と感知範囲 ----
check('光を持つと橋の門が開く', spiritGateOpenFor(true) === true);
check('光がないと橋の門は閉じている', spiritGateOpenFor(false) === false);
check('光を持つと敵の感知範囲が1.25倍になる', spiritLightVisionMult(true) === 1.25);
check('光がないと感知範囲は通常どおり', spiritLightVisionMult(false) === 1);
check('main.ts が感知範囲へ光の倍率を掛けている',
  mainSrc.includes('getStage5SpiritVisionMult') && mainSrc.includes('weatherVisionMult * spiritVisionMult'));
check('main.ts が光の毎フレーム更新を呼んでいる', mainSrc.includes('updateStage5SpiritLight(dt)'));

// ---- 光のリセット(詰み防止) ----
check('階の開始で光が台座へ戻る(1階・2階)',
  (stage5Src.match(/resetStage5SpiritLight\(\); \/\/ 階を出ると光は台座へ戻る/g) || []).length === 2);
check('台座で光を持ち直せる(トグル)', stage5Src.includes('spiritLightCarried = !spiritLightCarried'));
check('光を落としても台座で取り直せる案内がある', stage5Src.includes('精霊の光を持つ'));

// ---- 1階: 橋の先の金箱と旧スイッチ廃止 ----
check('金箱ID stage5-f1-spirit-sanctuary が維持されている', stage5Src.includes("spawnChest(spiritRoomX, spiritRoomZ, true, 'stage5-f1-spirit-sanctuary')"));
check('金箱は★4上限の対象', isStarCappedChestId('stage5-f1-spirit-sanctuary') === true && capChestEquipRarity('stage5-f1-spirit-sanctuary', 5) === 4);
check('旧スイッチ(光2つ)が廃止されている',
  !stage5Src.includes('spawnSwitchButton') && !stage5Src.includes("registerSwitchGate(spiritGateHandle, 'stage5-f1-spirit-light'"));
check('金箱の部屋は光の橋で開く', stage5Src.includes('registerSpiritLightGate(spiritGateHandle'));
check('光の壁が現れる仕組みがある', stage5Src.includes('spawnSpiritLightWall'));
check('隠し(浅): 文字の石碑と隠しの泉がある',
  stage5Src.includes('spawnSpiritInscription') && stage5Src.includes('stage5F1SpringOpened') && stage5Src.includes('buildMazeOutsideRoom(springRoomX, springRoomZ'));
check('台座は配置台帳経由で置く', stage5Src.includes("ledger.pick('gimmick'") && stage5Src.includes('spawnSpiritPedestal'));

// ---- 敵数・宝箱数の維持 ----
check('1階の敵は8体', stage5Src.includes('while (spawned < 8'));
check('2階の敵は10体', stage5Src.includes('while (spawned < 10'));
check('1階の通常宝箱は2つ', stage5Src.includes('while (chestSpawned < 2'));
check('1階の隠し宝箱が残っている', stage5Src.includes('placeHiddenStageSecret'));
check('2階の固定宝箱IDが維持されている', stage5Src.includes("'stage5-f2-fixed-chest'"));

// ---- 2階改変: 左右反転 ----
{
  const cols = 15, rows = 15;
  const generated = generateMaze(cols, rows);
  braidMaze(generated, cols, rows);
  const mirrored = mirrorMazeGridHorizontally(generated, cols, rows);
  check('左右反転で全セル到達性が保たれる', mazeReachableCount(mirrored, cols, rows) === cols * rows);
  // 反転の正しさ: 反転後のセル(r,c)の東壁 = 元のセル(r, cols-1-c)の西壁
  let mirrorOk = true;
  for (let r = 0; r < rows && mirrorOk; r++) {
    for (let c = 0; c < cols; c++) {
      const m = mirrored[r][c].walls;
      const src = generated[r][cols - 1 - c].walls;
      if (m.E !== src.W || m.W !== src.E || m.N !== src.N || m.S !== src.S) { mirrorOk = false; break; }
    }
  }
  check('左右反転で東西の壁が入れ替わる', mirrorOk);
  const twice = mirrorMazeGridHorizontally(mirrored, cols, rows);
  let twiceOk = true;
  for (let r = 0; r < rows && twiceOk; r++) {
    for (let c = 0; c < cols; c++) {
      const a = twice[r][c].walls, b = generated[r][c].walls;
      if (a.N !== b.N || a.S !== b.S || a.E !== b.E || a.W !== b.W) { twiceOk = false; break; }
    }
  }
  check('2回反転すると元に戻る', twiceOk);

  // ---- 光なしで本線到達可能(近道の門が閉じた状態でもボスへ届く) ----
  const boss = findFarthestCell(mirrored, cols, rows);
  const shortcut = findMazeShortcutEdge(mirrored, cols, rows, boss);
  const closedGrid = cloneMazeGrid(mirrored);
  if (shortcut) setMazeEdge(closedGrid, shortcut.r, shortcut.c, shortcut.dir, false);
  const distClosed = bfsDistances(closedGrid, cols, rows, 0, 0)[boss.r][boss.c];
  check('光なし(近道が閉じた状態)でもボスへ到達できる', distClosed >= 0, `dist=${distClosed}`);
  check('光なしでも全セル到達可能(詰みなし)', mazeReachableCount(closedGrid, cols, rows) === cols * rows);
  if (shortcut) {
    const openGrid = cloneMazeGrid(mirrored);
    setMazeEdge(openGrid, shortcut.r, shortcut.c, shortcut.dir, true);
    const distOpen = bfsDistances(openGrid, cols, rows, 0, 0)[boss.r][boss.c];
    check('光の近道を開くとボスまでの距離が縮む', distOpen >= 0 && distOpen < distClosed, `open=${distOpen} closed=${distClosed}`);
  } else {
    check('光の近道を開くとボスまでの距離が縮む', false, 'shortcut edge not found');
  }
}

check('2階は左右反転して生成する', stage5Src.includes('mirrorMazeGridHorizontally(generated, cols, rows)'));
check('2階に扉ずらしがある', stage5Src.includes('applyMazeDoorShift(grid, cols, rows, bossCell, 5)'));
check('2階に光で開く近道がある', stage5Src.includes('findMazeShortcutEdge(grid, cols, rows, bossCell)') && stage5Src.includes('registerSpiritLightGate(handle, cx, cz'));
check('2階にボス前の静かな間(回復)がある', stage5Src.includes("ledger.pick('heal', { bandMin: 0.8, bandMax: 0.95"));
check('2階の霧が濃い(視界が狭い)', stage5Src.includes('scene.fog.far = 14') && stage5Src.includes('scene.fog.near = 4'));
check('ボス門の手前で光が消える演出がある',
  stage5Src.includes('startSpiritBossBlackout') && stage5Src.includes('scene.fog.far = 5') && stage5Src.includes('回復の泉の光だけが'));
check('暗転のあと光は台座へ戻る(持ち直せる)', stage5Src.includes('spiritLightCarried = false;\n  applySpiritLightState();'));

// ---- 隠し(深)と家具 ----
check('石像に光を運ぶ隠しがある', stage5Src.includes('spawnSpiritStatue') && stage5Src.includes("grantDecorationItem('spiritlamp', 1)"));
check('家具の付与は1回だけ(フラグで守る)', stage5Src.includes('if (flags.stage5F2SpiritLamp) return;'));
check('家具「精霊のランプ」が hidden で MP+3',
  /key: 'spiritlamp'.*source: 'hidden'.*effect: \{ mp: 3 \}/.test(decorSrc));
check('家具の半径と在庫キーがそろっている',
  decorSrc.includes('spiritlamp: 0.45') && decorSrc.includes('spiritlamp: 0'));
check('家具の見た目ビルダーがある', scenerySrc.includes('function buildSpiritLampProp()'));
check('隠し報酬は家具のみ(星5装備を渡さない)',
  stage5Src.includes("grantDecorationItem('spiritlamp', 1)") && !stage5Src.includes('rarity: 5') && !stage5Src.includes('star5'));

// ---- 会話の作法 ----
check('主人公のセリフに一人称がない', !/ぼく|わたし/.test(stage5Src));
{
  const toneOrders = [...stage5Src.matchAll(/tone: '(serious|normal|funny)'/g)].map(m => m[1]);
  let orderOk = toneOrders.length >= 9 && toneOrders.length % 3 === 0;
  for (let i = 0; i + 2 < toneOrders.length; i += 3) {
    if (toneOrders[i] !== 'serious' || toneOrders[i + 1] !== 'normal' || toneOrders[i + 2] !== 'funny') orderOk = false;
  }
  check('会話選択肢は真面目→普通→面白の順', orderOk, JSON.stringify(toneOrders));
}
check('光の説明は短い1行', stage5Src.includes('台座の光を持つと、光の橋が見えるらしい。'));

console.log(`\n結果: ${pass} passed, ${fail} failed`);
process.exit(fail > 0 ? 1 : 0);
