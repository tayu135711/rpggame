/**
 * test/test_stage16_refresh.js — ステージ16刷新「飴の線路のトロッコ」(2026/12/13)
 * 1) 温度帯と速度: 日向の柔らかい飴は6.0、日陰の固い飴は9.5、ブレーキで3。
 * 2) 経路: 本線は入口→ボスの門前、支線は分岐→枝の停留所(行き止まり)。
 *    本線は徒歩でも到達でき、線路のセルには敵・配置物を置かない。
 * 3) 通常宝箱1つ(枝の停留所の飴の糸の山・総数維持)・隠し部屋の金箱は★4上限。
 * 4) 分岐の既定進路と看板アイコン。
 * 5) 静的ピン: 案内文、乗降・分岐・ブレーキの操作、乗車中の事故防止
 *    (エンカウント・渦・わな・驚き要素)、粒子に点光源なし、更新配線。
 * 実行方法: node test/test_stage16_refresh.js
 */
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const stage16Src = read('js/maze-stage14-16.ts');
const storySrc = read('js/story.ts');
const mainSrc = read('js/main.ts');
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

// ---- 実コードの読み込み ----
const mazeMath = mathWithRandom(mulberry32(1600200));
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
const stage16TrolleyZoneForBand = loadActualFunction('js/maze-stage14-16.ts', 'stage16TrolleyZoneForBand').invoke;
const stage16TrolleyTargetSpeed = loadActualFunction('js/maze-stage14-16.ts', 'stage16TrolleyTargetSpeed').invoke;
const stage16ZoneToastText = loadActualFunction('js/maze-stage14-16.ts', 'stage16ZoneToastText').invoke;
const stage16BuildTrolleyRoute = loadActualFunction('js/maze-stage14-16.ts', 'stage16BuildTrolleyRoute').invoke;
const stage16DefaultJunctionChoice = loadActualFunction('js/maze-stage14-16.ts', 'stage16DefaultJunctionChoice').invoke;
const stage16NodeIconLabel = loadActualFunction('js/maze-stage14-16.ts', 'stage16NodeIconLabel').invoke;
const stage16SelectThreadShortcut = loadActualFunction('js/maze-stage14-16.ts', 'stage16SelectThreadShortcut', {
  stage16TrolleyZoneForBand,
}).invoke;
const stage16ThreadSpeedMult = loadActualFunction('js/maze-stage14-16.ts', 'stage16ThreadSpeedMult').invoke;
const stage16ThreadMultAt = loadActualFunction('js/maze-stage14-16.ts', 'stage16ThreadMultAt', {
  stage16ThreadSpeedMult,
}).invoke;

// ---- 温度帯と速度 ----
check('温度帯: 入口側は日向、進むと日陰と交互に変わる',
  stage16TrolleyZoneForBand(0) === 'sunny'
  && stage16TrolleyZoneForBand(0.3) === 'shade'
  && stage16TrolleyZoneForBand(0.55) === 'sunny'
  && stage16TrolleyZoneForBand(0.8) === 'shade'
  && stage16TrolleyZoneForBand(0.95) === 'shade');
check('速度: 日向の柔らかい飴は6.0(ダッシュ並み以下)',
  stage16TrolleyTargetSpeed('sunny', false) === 6.0);
check('速度: 日陰の固い飴は9.5(上限10以内)',
  stage16TrolleyTargetSpeed('shade', false) === 9.5);
check('速度: ブレーキで3まで落とせる(温度帯によらない)',
  stage16TrolleyTargetSpeed('sunny', true) === 3
  && stage16TrolleyTargetSpeed('shade', true) === 3);
check('案内: 温度帯の文が速い・ゆっくりを伝える',
  stage16ZoneToastText('shade').includes('速くなる')
  && stage16ZoneToastText('sunny').includes('ゆっくり'));

// ---- 分岐 ----
check('分岐: 既定の進路は門前(選ばなくても本線を進む)',
  stage16DefaultJunctionChoice(['gate', 'branch']) === 'gate'
  && stage16DefaultJunctionChoice(['branch', 'gate']) === 'gate');
check('分岐: 門前が無ければ入口側へ戻る既定になる',
  stage16DefaultJunctionChoice(['entrance', 'branch']) === 'entrance');
check('看板: 行き先アイコンは門・宝箱・村',
  stage16NodeIconLabel('gate') === '門'
  && stage16NodeIconLabel('branch') === '宝箱'
  && stage16NodeIconLabel('entrance') === '村');

// ---- 配置シミュレーション(実配置と同じ順序・条件) ----
const COLS = 11, ROWS = 11;
const grid = generateMaze(COLS, ROWS, { roomCount: 1 });
braidMaze(grid, COLS, ROWS);
const bossCell = findFarthestCell(grid, COLS, ROWS);
const route = stage16BuildTrolleyRoute(grid, COLS, ROWS, bossCell, [`${bossCell.r},${bossCell.c}`]);
const routeCells = [
  ...route.mainPath.slice(0, route.gateIndex + 1),
  ...route.branchPath,
];
const routeKeys = routeCells.map(p => `${p.r},${p.c}`);

const connected = (cells) => cells.every((p, i) => {
  if (i === 0) return true;
  const prev = cells[i - 1];
  if (Math.abs(p.r - prev.r) + Math.abs(p.c - prev.c) !== 1) return false;
  const cell = grid[prev.r][prev.c];
  if (p.r === prev.r + 1) return !cell.walls.S;
  if (p.r === prev.r - 1) return !cell.walls.N;
  if (p.c === prev.c + 1) return !cell.walls.E;
  return !cell.walls.W;
});

check('本線: 入口からボスの門までつながっている',
  route.mainPath.length > 3
  && route.mainPath[0].r === 0 && route.mainPath[0].c === 0
  && route.mainPath[route.mainPath.length - 1].r === bossCell.r
  && route.mainPath[route.mainPath.length - 1].c === bossCell.c
  && connected(route.mainPath),
  `path=${route.mainPath.length} boss=${bossCell.r},${bossCell.c}`);
check('本線: 門前ホームはボスの門の手前にある(終点で必ず止まる)',
  route.gateIndex >= 1 && route.gateIndex < route.mainPath.length - 1);
check('本線: 徒歩でも入口からボスの門へ到達できる(トロッコ必須にしない)',
  mazeFindPath(grid, 0, 0, bossCell.r, bossCell.c).length > 0);
check('支線: 分岐から枝の停留所までつながっている',
  route.junctionIndex >= 2 && route.branchPath.length >= 3 && connected(route.branchPath),
  `junction=${route.junctionIndex} branch=${route.branchPath.length}`);
check('支線: 分岐は本線上で、門前ホームまで2セル以上残る',
  route.gateIndex - route.junctionIndex >= 2
  && route.branchPath[0].r === route.mainPath[route.junctionIndex].r
  && route.branchPath[0].c === route.mainPath[route.junctionIndex].c);
const branchEnd = route.branchPath[route.branchPath.length - 1];
check('支線: 停留所は行き止まりで、徒歩でも到達できる(通常宝箱の置き場)',
  !!branchEnd && mazeFindPath(grid, 0, 0, branchEnd.r, branchEnd.c).length > 0);
check('経路: 線路のセルに重なりがない(分岐セルだけ共有)',
  new Set(routeKeys).size === routeKeys.length - 1,
  `cells=${routeKeys.length} uniq=${new Set(routeKeys).size}`);

// 台帳: 線路のセルを塞いで配置する(実配置と同じ)
const ledger = createPlacementLedger(grid, COLS, ROWS, bossCell.r, bossCell.c, {
  rng: mulberry32(777), blockedKeys: new Set(routeKeys),
});
ledger.claimFixed(0, 0, 'start');
ledger.claimFixed(bossCell.r, bossCell.c, 'goal');
const enemyCells = [];
for (let i = 0; i < 8; i++) {
  const spot = ledger.pick('enemy', { minDistFromStart: 3, minSeparation: 2 });
  if (spot) enemyCells.push(spot);
}
check('敵: 8体を台帳で確保できる(総数維持)', enemyCells.length === 8, `got=${enemyCells.length}`);
check('敵: 線路のセルには置かれない(乗車中のエンカウント防止)',
  enemyCells.every(p => !routeKeys.includes(`${p.r},${p.c}`)));
const duoCell = ledger.pick('dialogue', {
  preferDeadEnd: true, minOffPath: 1, bandMin: 0.1, minSeparation: 3, minDistFromStart: 2,
});
const trainerCell = ledger.pick('trainer', {
  bandMin: 0.4, bandMax: 0.6, preferDeadEnd: true, minSeparation: 2, minDistFromStart: 3,
});
check('仲良し2人組・トレーナーを線路と重ならず確保できる',
  !!duoCell && !!trainerCell
  && !routeKeys.includes(`${duoCell.r},${duoCell.c}`)
  && !routeKeys.includes(`${trainerCell.r},${trainerCell.c}`));
check('配置: 台帳の検証で到達不能な配置がない',
  ledger.validate().filter(s => s.includes('到達できない')).length === 0,
  ledger.validate().join(' / '));

// ★4上限(隠し部屋の金箱)
check('隠し報酬: 隠し部屋の金箱は★4上限の対象',
  isStarCappedChestId('hidden-16-f0-chest') === true);
check('隠し報酬: ★5抽選でも★4に切られる', capChestEquipRarity('hidden-16-f0-chest', 5) === 4);

// ---- 静的ピン ----
const trolleySrc = stage16Src.slice(
  stage16Src.indexOf('ステージ16刷新・主役ギミック'),
  stage16Src.indexOf('イベント102/103 Kenney景観'));
check('案内: ガイド文がホーム・温度帯・分岐の操作を指す',
  stage16Src.includes('飴の線路の谷：ホームでトロッコに乗ろう。日陰の線路は速く、日向はゆっくり。分岐は←→で進路を選ぶよ。枝の近くには飴の糸の近道もあるよ'));
check('案内: 入場会話が細工場と温度帯を説明する',
  storySrc.includes('谷全体が龍のひげ飴の細工場だ')
  && storySrc.includes('日陰の線路は固くて速くて、日向は柔らかくてゆっくり'));
check('乗車: ホームで調べると乗れる(インタラクト登録)',
  trolleySrc.includes('registerLateStageInteractable({')
  && trolleySrc.includes('stage16BoardTrolley(node.id)'));
check('操作: 停車中は↑発車・↓戻る・Z降車、走行中は↓ブレーキ・←→進路選択',
  trolleySrc.includes("pressed(['w', 'arrowup'])")
  && trolleySrc.includes("pressed(['s', 'arrowdown'])")
  && trolleySrc.includes("pressed(['z', 'enter', ' '])")
  && trolleySrc.includes("held(['s', 'arrowdown', 'shift', 'b'])")
  && trolleySrc.includes("pressed(['a', 'arrowleft'])"));
check('詰み回避: ホームへ近づくと自動減速して停まる(降り損ねなし)',
  trolleySrc.includes("destNode !== 'junction' && remain < 7"));
check('詰み回避: 台が無いホームでは余り台が戻ってくる',
  trolleySrc.includes('トロッコが ホームへ戻ってきた'));
check('仲間: 荷台に一緒に乗る(後ろへ並べる)',
  trolleySrc.includes('fieldPartyModels.forEach') && trolleySrc.includes('behind'));
check('看板: 分岐に行き先アイコンと光る矢印がある',
  trolleySrc.includes('buildStage16JunctionSign') && trolleySrc.includes('stage16UpdateSignGlow'));
check('速度の見え方: 風の粒子と線路の継ぎ目音がある',
  trolleySrc.includes('buildStage16Wind') && trolleySrc.includes('SFX.captureTick'));
check('粒子: 風・糸の粒子に点光源を使わない(重さ対策)',
  !/PointLight/.test(trolleySrc));
check('宝箱: 枝の停留所の飴の糸の山を調べると宝箱が出る(見える形)',
  stage16Src.includes('buildStage16CandyMound') && stage16Src.includes('stage16-candy-mound'));
check('宝箱: 宝箱IDは従来形式のまま(総数・報酬は不変)',
  stage16Src.includes('`stage${no}-secret-${chestCell.r}-${chestCell.c}`'));
check('隠し部屋: 支線の線路と糸の粒子の吸い込みを手がかりに足す',
  trolleySrc.includes('hiddenRoom.wallX') && trolleySrc.includes('buildStage16ThreadFlow'));
check('飾り: 飴の糸の棚を散らす(発光きのこではない・点光源なし)',
  stage16Src.includes('buildStage16CandyRackProp() : buildRockClusterProp(t.rock)'));
check('台帳: 線路のセルを塞いで beginMazePlacement で配置を管理する',
  stage16Src.includes('new Set(stage16RouteCells.map(p => `${p.r},${p.c}`))'));
check('乗車中: 徒歩移動を止め、エンカウントしない(main.ts配線)',
  mainSrc.includes('stage16TrolleyRiding') && mainSrc.includes('updateStage16Trolley'));
check('乗車中: 渦・わな・驚き要素で乗車が壊れない',
  (generateSrc.match(/stage16TrolleyRiding/g) || []).length >= 3);
check('カメラ: 乗車中は少し引き、揺れは設定に連動する',
  mainSrc.includes('trolleyPullBack') && mainSrc.includes('getScreenShakeScale'));
check('他ステージ不変: イベントは従来の隠し箱と配置のまま',
  stage16Src.includes("placeHiddenStageSecret(cellToWorldX(c), cellToWorldZ(r), {")
  && stage16Src.includes('no !== 14 && no !== 15 && no !== 16 && typeof spawnHiddenRoomForGridStage'));

// ---- 糸の近道(2026/12/14 追加) ----
const shortcut = stage16SelectThreadShortcut(grid, route);
check('糸の近道: 支線と本線を隔てる壁に架けられる',
  !!shortcut
  && route.branchPath.some(p => p.r === shortcut.branchCell.r && p.c === shortcut.branchCell.c)
  && route.mainPath.some(p => p.r === shortcut.mainCell.r && p.c === shortcut.mainCell.c),
  shortcut ? `branch=${shortcut.branchCell.r},${shortcut.branchCell.c} main=${shortcut.mainCell.r},${shortcut.mainCell.c}` : 'none');
check('糸の近道: 分岐経由より3セル以上短い(近道になっている)',
  !!shortcut && shortcut.saving >= 3,
  shortcut ? `saving=${shortcut.saving}` : 'none');
check('糸の近道: 停留所の宝箱セルと門前ホームより奥には架けない',
  !!shortcut
  && shortcut.branchIndex < route.branchPath.length - 1
  && shortcut.mainIndex > route.junctionIndex + 1
  && shortcut.mainIndex <= route.gateIndex);
if (shortcut) {
  const a = shortcut.branchCell, b = shortcut.mainCell;
  const dir = b.r === a.r - 1 ? 'N' : b.r === a.r + 1 ? 'S' : b.c === a.c + 1 ? 'E' : 'W';
  check('糸の近道: 架ける場所には壁がある(開ける前は通れない)',
    grid[a.r][a.c].walls[dir] === true);
  // 壁を開けると支線から本線へ直接歩ける(詰みなし・両方向)
  const opp = { N: 'S', S: 'N', E: 'W', W: 'E' }[dir];
  grid[a.r][a.c].walls[dir] = false;
  grid[b.r][b.c].walls[opp] = false;
  const viaThread = mazeFindPath(grid, a.r, a.c, b.r, b.c);
  const backThread = mazeFindPath(grid, b.r, b.c, a.r, a.c);
  const toBoss = mazeFindPath(grid, a.r, a.c, bossCell.r, bossCell.c);
  check('糸の近道: 開けた後は両方向に歩けて、ボスの門へも到達できる',
    viaThread.length > 0 && backThread.length > 0 && toBoss.length > 0);
  check('糸の近道: 温度帯は線路と同じ判定(帯から決まる)',
    shortcut.zone === stage16TrolleyZoneForBand(shortcut.band));
}
check('糸の速度: 日陰の固い糸は速く、日向の柔らかい糸はたわんで遅い',
  stage16ThreadSpeedMult('shade') === 1.3 && stage16ThreadSpeedMult('sunny') === 0.75);
check('糸の速度: 帯の上だけ倍率が効き、外れると通常どおり',
  stage16ThreadMultAt({ ax: 0, az: 0, bx: 5, bz: 0, zone: 'shade' }, 2.5, 0.5) === 1.3
  && stage16ThreadMultAt({ ax: 0, az: 0, bx: 5, bz: 0, zone: 'sunny' }, 2.5, 0) === 0.75
  && stage16ThreadMultAt({ ax: 0, az: 0, bx: 5, bz: 0, zone: 'shade' }, 2.5, 3) === 1
  && stage16ThreadMultAt(null, 0, 0) === 1);
check('糸の近道: 橋の見た目があり、判定は付けない(詰み防止)',
  trolleySrc.includes('buildStage16ThreadBridge')
  && stage16Src.includes('stage16SelectThreadShortcut(grid, stage16Route)'));
check('糸の近道: 壁はグリッドで外す(フィールド・ミニマップ・経路が一致)',
  stage16Src.includes('grid[a.r]![a.c]!.walls.N = false')
  && stage16Src.includes("ledgerLate.claim(a.r, a.c, 'decor')"));
check('糸の速度: main.ts の移動速度に倍率が掛かる',
  mainSrc.includes('getStage16ThreadMoveSpeedMult')
  && mainSrc.includes('stage16ThreadMoveMult'));
check('案内: 入場会話が糸の近道を説明する',
  storySrc.includes('飴の糸を伝って歩いて渡る近道'));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
