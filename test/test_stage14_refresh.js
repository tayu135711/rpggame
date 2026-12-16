/**
 * test/test_stage14_refresh.js — ステージ14刷新「迷宮全体が冷蔵庫」(2026/12/13)
 * 1) 温度帯: 入口からの距離帯で野菜室→冷蔵棚→冷凍棚に分かれ、
 *    鮮度の進みが野菜室=通常 / 冷蔵棚=冷蔵庫と同じ / 冷凍棚=その半分。
 * 2) 凍った床: 冷蔵棚・冷凍棚のまっすぐな通路に敷かれ、両端は雪の岸。
 *    配置物と重ならず、本線は滑らなくても通れる(到達可能性)。
 * 3) 通常宝箱1つ(かき氷の山の下・総数維持)・隠し部屋の金箱は★4上限。
 * 4) 配置の重なりなし(敵8・仲良し・トレーナー・回復・宝箱・凍った床・隠し部屋入口)。
 * 5) 静的ピン: 案内文、粒子に点光源なし、鮮度への配線、更新配線。
 * 実行方法: node test/test_stage14_refresh.js
 */
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const stage14Src = read('js/maze-stage14-16.ts');
const storySrc = read('js/story.ts');
const mainSrc = read('js/main.ts');
const freshnessSrc = read('js/freshness.ts');
const mazeGenSrc = read('js/maze-generate.ts');
const mazeRenderSrc = read('js/maze-render.ts');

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
const mazeMath = mathWithRandom(mulberry32(1400200));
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
const jellyNearHintText = loadActualFunction('js/maze-generate.ts', 'jellyNearHintText', {
  window: {},
}).invoke;
const stage14ZoneForBand = loadActualFunction('js/maze-stage14-16.ts', 'stage14ZoneForBand').invoke;
const stage14ZoneFreshnessMult = loadActualFunction('js/maze-stage14-16.ts', 'stage14ZoneFreshnessMult').invoke;
const stage14ZoneToastText = loadActualFunction('js/maze-stage14-16.ts', 'stage14ZoneToastText').invoke;
const stage14SelectIceRuns = loadActualFunction('js/maze-stage14-16.ts', 'stage14SelectIceRuns').invoke;

// ---- 温度帯 ----
check('温度帯: 入口側は野菜室', stage14ZoneForBand(0) === 'veggie' && stage14ZoneForBand(0.33) === 'veggie');
check('温度帯: 中ほどは冷蔵棚', stage14ZoneForBand(0.34) === 'fridge' && stage14ZoneForBand(0.71) === 'fridge');
check('温度帯: 奥は冷凍棚', stage14ZoneForBand(0.72) === 'freezer' && stage14ZoneForBand(1) === 'freezer');
check('鮮度: 野菜室は通常どおり(罰なし)', stage14ZoneFreshnessMult('veggie') === 1);
check('鮮度: 冷蔵棚は冷蔵庫(FRIDGE_DECAY_MULT=0.1)と同じ', stage14ZoneFreshnessMult('fridge') === 0.1);
check('鮮度: 冷凍棚は冷蔵棚の半分', stage14ZoneFreshnessMult('freezer') === 0.05);
check('案内: 温度帯の文が鮮度の進みを伝える',
  stage14ZoneToastText('freezer').includes('鮮度がほぼ進まない')
  && stage14ZoneToastText('fridge').includes('鮮度の進みが遅い')
  && stage14ZoneToastText('veggie').includes('通常どおり進む'));
check('案内: 凍った床の近接案内が雪の岸での止まり方を伝える',
  jellyNearHintText('ice').includes('凍った床') && jellyNearHintText('ice').includes('雪の岸'));

// ---- 配置シミュレーション(実配置と同じ順序・条件) ----
const COLS = 11, ROWS = 11;
const grid = generateMaze(COLS, ROWS, {});
braidMaze(grid, COLS, ROWS);
const bossCell = findFarthestCell(grid, COLS, ROWS);
const ledger = createPlacementLedger(grid, COLS, ROWS, bossCell.r, bossCell.c, { rng: mulberry32(777) });
ledger.claimFixed(0, 0, 'start');
ledger.claimFixed(bossCell.r, bossCell.c, 'goal');

const mainPath = [{ r: 0, c: 0 }, ...mazeFindPath(grid, 0, 0, bossCell.r, bossCell.c)];
check('本線: 入口からボスの門まで経路が引ける(滑らなくても通れる)',
  mainPath.length > 1
  && mainPath[mainPath.length - 1].r === bossCell.r
  && mainPath[mainPath.length - 1].c === bossCell.c,
  `path=${mainPath.length} boss=${bossCell.r},${bossCell.c}`);

// 敵8体
const enemyCells = [];
for (let i = 0; i < 8; i++) {
  const spot = ledger.pick('enemy', { minDistFromStart: 3, minSeparation: 2 });
  if (spot) enemyCells.push(spot);
}
check('敵: 8体を台帳で確保できる(総数維持)', enemyCells.length === 8, `got=${enemyCells.length}`);

// 仲良し2人組・トレーナー(実配置と同じ条件)
const duoCell = ledger.pick('dialogue', {
  preferDeadEnd: true, minOffPath: 1, bandMin: 0.1, minSeparation: 3, minDistFromStart: 2,
});
const trainerCell = ledger.pick('trainer', {
  bandMin: 0.4, bandMax: 0.6, preferDeadEnd: true, minSeparation: 2, minDistFromStart: 3,
});
check('仲良し2人組・トレーナーを台帳で確保できる', !!duoCell && !!trainerCell);

// 通常宝箱1つ(かき氷の山)
const chestCell = ledger.pick('chest', {
  bandMin: 0.25, bandMax: 0.9, minOffPath: 1, preferDeadEnd: true, minSeparation: 2,
});
check('通常宝箱: 本線から外れたセルに1つ置ける', !!chestCell);
check('通常宝箱: 入口から到達できる',
  !!chestCell && mazeFindPath(grid, 0, 0, chestCell.r, chestCell.c).length > 0);

// 凍った床
const blockedKeys = ledger.claimsList().map(cl => `${cl.r},${cl.c}`);
const iceRuns = stage14SelectIceRuns(grid, COLS, ROWS, ledger.dist, ledger.goalDist, blockedKeys);
const iceCells = iceRuns.flatMap(run => run.iceCells);
check('凍った床: 1本以上敷ける', iceRuns.length >= 1, `runs=${iceRuns.length}`);
check('凍った床: 冷蔵棚・冷凍棚(距離帯0.3以上)にだけある',
  iceCells.every(p => ledger.dist[p.r][p.c] / ledger.goalDist >= 0.3));
check('凍った床: 配置物(敵・宝箱・門など)と重ならない',
  iceRuns.every(run => run.cells.every(p => !blockedKeys.includes(`${p.r},${p.c}`))));
check('凍った床: 通路同士が重ならない',
  new Set(iceRuns.flatMap(run => run.cells.map(p => `${p.r},${p.c}`))).size
    === iceRuns.reduce((n, run) => n + run.cells.length, 0));
check('凍った床: 両端は雪の岸として凍らせない(滑り止めがある)',
  iceRuns.every(run => run.cells.length >= 3 && run.iceCells.length === run.cells.length - 2));
check('凍った床: まっすぐつながった通路である(滑る先が読める)',
  iceRuns.every(run => run.cells.every((p, i) => {
    if (i === 0) return true;
    const prev = run.cells[i - 1];
    if (Math.abs(p.r - prev.r) + Math.abs(p.c - prev.c) !== 1) return false;
    const cell = grid[prev.r][prev.c];
    if (p.r === prev.r + 1) return !cell.walls.S;
    if (p.r === prev.r - 1) return !cell.walls.N;
    if (p.c === prev.c + 1) return !cell.walls.E;
    return !cell.walls.W;
  })));
check('凍った床: 入口セルとボスの門には敷かない',
  !iceCells.some(p => (p.r === 0 && p.c === 0) || (p.r === bossCell.r && p.c === bossCell.c)));
check('配置: 台帳の検証で到達不能な配置がない',
  ledger.validate().filter(s => s.includes('到達できない')).length === 0,
  ledger.validate().join(' / '));

// ★4上限(隠し部屋の金箱)
check('隠し報酬: 隠し部屋の金箱は★4上限の対象',
  isStarCappedChestId('hidden-14-f0-chest') === true);
check('隠し報酬: ★5抽選でも★4に切られる', capChestEquipRarity('hidden-14-f0-chest', 5) === 4);

// ---- 静的ピン ----
check('案内: ガイド文が冷蔵庫の棚と雪の岸を指す',
  stage14Src.includes('冷蔵庫の棚を進んで宮殿へ。凍った床は雪の岸で止まれるよ'));
check('案内: 入場会話が温度帯と凍った床を説明する',
  storySrc.includes('大きな冷蔵庫みたいだ') && storySrc.includes('雪の岸で止まれるよ'));
check('凍った床: ゼリーの床の滑り判定を kind=ice で使う',
  stage14Src.includes("addJellyRect(cx, cz, w, d, 'ice')") && mazeGenSrc.includes("'jelly' | 'wet' | 'ice'"));
check('霧: 粒子に点光源を使わない(重さ対策)',
  !/PointLight/.test(stage14Src.slice(stage14Src.indexOf('buildStage14Mist'), stage14Src.indexOf('updateStage14Fridge'))));
check('霧: Points 1つで描く',
  stage14Src.slice(stage14Src.indexOf('buildStage14Mist'), stage14Src.indexOf('updateStage14Fridge'))
    .includes('new THREE.Points('));
check('かき氷: 山を調べると宝箱が出る(隠し箱ではなく見える形)',
  stage14Src.includes('buildStage14KakigoriMound') && stage14Src.includes('spawnChest(cx, cz, false, chestId, false, true)'));
check('かき氷: 宝箱IDは従来形式のまま(総数・報酬は不変)',
  stage14Src.includes('`stage${no}-secret-${chestCell.r}-${chestCell.c}`'));
check('隠し部屋: 霜の壁へ冷気が吸い込まれる手がかりを足す',
  stage14Src.includes('spawnHiddenRoomForGridStage(no, 0)') && stage14Src.includes('hiddenRoomLate.wallX'));
check('鮮度: 温度帯の倍率が freshness へ配線されている',
  freshnessSrc.includes('__stage14FreshnessMult') && stage14Src.includes('__stage14FreshnessMult'));
check('台帳: beginMazePlacement で配置を管理する',
  stage14Src.includes('beginMazePlacement(grid, cols, rows, bossCell)'));
check('更新配線: main.ts が冷蔵庫の更新を呼ぶ', mainSrc.includes('updateStage14Fridge'));
// 2026/12/14 追加(ステージ14見直し): 村への鮮度の漏れ・ミニマップ・きらめき
check('鮮度: 村では温度帯が効かない(村も mode=stage のため明示で外す)',
  stage14Src.includes('isCurrentVillage') && freshnessSrc.includes('isCurrentVillage'));
check('かき氷: 削る前の山もミニマップの宝箱マーカーに出る',
  mazeRenderSrc.includes("secret.id === 'stage14-kakigori-mound'") && mazeRenderSrc.includes('isChestMound'));
check('かき氷: てっぺんのきらめきが山の中に埋まらない(基準の高さを渡す)',
  stage14Src.includes('sparkleBaseY = 1.95') && mazeGenSrc.includes('u.sparkleBaseY'));
check('他ステージ不変: イベントは従来の隠し箱と配置のまま(15・16は刷新で台帳化)',
  stage14Src.includes("placeHiddenStageSecret(cellToWorldX(c), cellToWorldZ(r), {")
  && stage14Src.includes('no !== 14 && no !== 15 && no !== 16 && typeof spawnHiddenRoomForGridStage'));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
