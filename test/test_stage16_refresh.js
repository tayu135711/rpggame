/**
 * test/test_stage16_refresh.js — ステージ16刷新「飴の線路のトロッコ」(2026/12/13)
 * 1) 温度帯と速度: 日向の柔らかい飴は6.0、日陰の固い飴は9.5、ブレーキで3。
 * 2) 経路: 本線は入口→途中停留所→ボスの門前、支線は最大3本で各先に停留所。
 *    移動はトロッコだけ(徒歩はホーム周辺だけ)。線路のセルには敵・配置物を置かない。
 * 6) 滑らかさ: 角丸め曲線・速度の寄せ・徒歩範囲・祭壇の光(2026/12/14 実機指摘)。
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
const stage16SmoothPathPoints = loadActualFunction('js/maze-stage14-16.ts', 'stage16SmoothPathPoints').invoke;
const stage16SmoothAngle = loadActualFunction('js/maze-stage14-16.ts', 'stage16SmoothAngle').invoke;
const stage16SmoothSpeed = loadActualFunction('js/maze-stage14-16.ts', 'stage16SmoothSpeed').invoke;
const stage16WalkAllowed = loadActualFunction('js/maze-stage14-16.ts', 'stage16WalkAllowed').invoke;
const stage16CurveSpeedLimit = loadActualFunction('js/maze-stage14-16.ts', 'stage16CurveSpeedLimit').invoke;
const stage16JunctionSpeedLimit = loadActualFunction('js/maze-stage14-16.ts', 'stage16JunctionSpeedLimit').invoke;
const stage16TurnBlendFactor = loadActualFunction('js/maze-stage14-16.ts', 'stage16TurnBlendFactor').invoke;
const stage16ResampleSmoothPoints = loadActualFunction('js/maze-stage14-16.ts', 'stage16ResampleSmoothPoints').invoke;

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
  && stage16ZoneToastText('sunny').includes('遅くなる'));

// ---- 分岐 ----
check('分岐: 既定の進路は本線の続き(選ばなくても本線を進む)',
  stage16DefaultJunctionChoice([{ toNode: 'branch', kind: 'branch' }, { toNode: 'stop2', kind: 'main' }]) === 'stop2'
  && stage16DefaultJunctionChoice(['gate', 'branch']) === 'gate');
check('分岐: 本線の続きが無ければ入口側へ戻る既定になる',
  stage16DefaultJunctionChoice(['entrance', 'branch']) === 'entrance'
  && stage16DefaultJunctionChoice([{ toNode: 'branch2', kind: 'branch' }, { toNode: 'stop1', kind: 'main' }]) === 'stop1');
check('分岐: 支線から来たら入口側の本線が既定(戻り方向)',
  stage16DefaultJunctionChoice(
    [{ toNode: 'stop1', kind: 'main', depth: 10 }, { toNode: 'stop2', kind: 'main', depth: 20 }],
    { kind: 'branch', forward: false }) === 'stop1'
  && stage16DefaultJunctionChoice(
    [{ toNode: 'stop1', kind: 'main', depth: 10 }, { toNode: 'branch', kind: 'branch', depth: 18 }, { toNode: 'stop2', kind: 'main', depth: 20 }],
    { kind: 'main', forward: true }) === 'stop2');
check('看板: 行き先アイコンは門・宝箱・村・停留所',
  stage16NodeIconLabel('gate') === '門'
  && stage16NodeIconLabel('branch') === '宝箱'
  && stage16NodeIconLabel('entrance') === '村'
  && stage16NodeIconLabel('branch2') === '枝の停留所'
  && stage16NodeIconLabel('stop1') === '停留所');

// ---- 配置シミュレーション(実配置と同じ順序・条件) ----
const COLS = 11, ROWS = 11;
const grid = generateMaze(COLS, ROWS, { roomCount: 1 });
braidMaze(grid, COLS, ROWS);
const bossCell = findFarthestCell(grid, COLS, ROWS);
const route = stage16BuildTrolleyRoute(grid, COLS, ROWS, bossCell, [`${bossCell.r},${bossCell.c}`]);
const routeCells = [
  ...route.mainPath.slice(0, route.gateIndex + 1),
  ...route.branches.flatMap(b => b.path),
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
check('本線: 線路で入口からボスの門前までつながっている(移動はトロッコだけ)',
  route.mainPath.slice(0, route.gateIndex + 1).length > 3
  && connected(route.mainPath.slice(0, route.gateIndex + 1)));
check('広さ: 支線が複数あり、各支線の先に停留所がある',
  route.branches.length >= 2 && route.branches.length <= 3
  && route.branches.every(b => b.path.length >= 3 && connected(b.path)),
  `branches=${route.branches.length}`);
check('広さ: 本線に途中停留所がある',
  route.stopIndices.length >= 1
  && route.stopIndices.every(i => i >= 3 && route.gateIndex - i >= 3),
  `stops=${route.stopIndices.join(',')}`);
check('広さ: 分岐同士・停留所同士が近すぎない',
  route.branches.every((b, i) => route.branches.every((o, j) => i === j || Math.abs(b.junctionIndex - o.junctionIndex) >= 3))
  && route.stopIndices.every(i => route.branches.every(b => Math.abs(b.junctionIndex - i) >= 3)));
check('支線: 分岐から枝の停留所までつながっている',
  route.junctionIndex >= 2 && route.branchPath.length >= 3 && connected(route.branchPath),
  `junction=${route.junctionIndex} branch=${route.branchPath.length}`);
check('支線: 分岐は本線上で、門前ホームまで2セル以上残る',
  route.gateIndex - route.junctionIndex >= 2
  && route.branchPath[0].r === route.mainPath[route.junctionIndex].r
  && route.branchPath[0].c === route.mainPath[route.junctionIndex].c);
const branchEnd = route.branchPath[route.branchPath.length - 1];
check('支線: 主支線の停留所は行き止まり(通常宝箱の置き場)',
  !!branchEnd && route.branches[0].path[route.branches[0].path.length - 1].r === branchEnd.r);
check('経路: 線路のセルに重なりがない(分岐セルだけ共有)',
  new Set(routeKeys).size === routeKeys.length - route.branches.length,
  `cells=${routeKeys.length} uniq=${new Set(routeKeys).size} branches=${route.branches.length}`);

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
check('案内: ガイド文がトロッコだけ・加速・ブレーキ・分岐・温度帯を指す',
  stage16Src.includes('飴の線路の谷：移動はトロッコだけ。ホームで乗って、↑で加速・↓でブレーキ、分岐は←→で進路を選ぶよ。日陰は速く、日向はゆっくり'));
check('案内: 入場会話が細工場と温度帯を説明する',
  storySrc.includes('谷全体が龍のひげ飴の細工場だ')
  && storySrc.includes('日陰の線路は固くて速くて、日向は柔らかくてゆっくり'));
check('乗車: ホームで調べると乗れる(インタラクト登録)',
  trolleySrc.includes('registerLateStageInteractable({')
  && trolleySrc.includes('stage16BoardTrolley(node.id)'));
check('操作: 停車中は↑発車・↓戻る・Z降車、走行中は↑加速・↓ブレーキ・←→進路選択',
  trolleySrc.includes("pressed(['w', 'arrowup'])")
  && trolleySrc.includes("pressed(['s', 'arrowdown'])")
  && trolleySrc.includes("pressed(['z', 'enter', ' '])")
  && trolleySrc.includes("held(['s', 'arrowdown', 'shift', 'b'])")
  && trolleySrc.includes("held(['w', 'arrowup'])")
  && trolleySrc.includes("pressed(['a', 'arrowleft'])"));
check('操作: ブレーキ長押しで途中停車し、↑再発車・↓逆走できる',
  trolleySrc.includes('midStop') && trolleySrc.includes('brakeHold')
  && trolleySrc.includes('線路の途中で停車'));
check('詰み回避: ホームへ近づくと残り距離に合わせて減速して停まる(降り損ねなし)',
  trolleySrc.includes('approachingStation')
  && trolleySrc.includes('Math.max(0.45, remain * 0.65)'));
check('詰み回避: 台が無いホームでは余り台が戻ってくる',
  trolleySrc.includes('トロッコがホームに戻った'));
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
check('カメラ: 乗車中は少し引き、引きと揺れはなめらか・設定に連動する',
  mainSrc.includes('trolleyPullBackSmooth') && mainSrc.includes('getScreenShakeScale')
  && !mainSrc.includes('Math.sin(t * 23)'));
check('他ステージ不変: イベントは従来の隠し箱と配置のまま',
  stage16Src.includes("placeHiddenStageSecret(cellToWorldX(c), cellToWorldZ(r), {")
  && stage16Src.includes('no !== 14 && no !== 15 && no !== 16 && typeof spawnHiddenRoomForGridStage'));

// ---- 滑らかさ・徒歩範囲・祭壇の光(2026/12/14 実機指摘) ----
{
  // 角丸め: 直角の折れ線が、向きの変化が小さい曲線になる
  const corner = [
    { x: 0, z: 0, band: 0 }, { x: 5, z: 0, band: 0.1 },
    { x: 10, z: 0, band: 0.2 }, { x: 10, z: 5, band: 0.3 },
    { x: 10, z: 10, band: 0.4 },
  ];
  const smooth = stage16SmoothPathPoints(corner, 2);
  let maxTurn = 0;
  for (let i = 1; i < smooth.length - 1; i++) {
    const a1 = Math.atan2(smooth[i].x - smooth[i - 1].x, smooth[i].z - smooth[i - 1].z);
    const a2 = Math.atan2(smooth[i + 1].x - smooth[i].x, smooth[i + 1].z - smooth[i].z);
    let d = Math.abs(a2 - a1);
    if (d > Math.PI) d = Math.PI * 2 - d;
    maxTurn = Math.max(maxTurn, d);
  }
  check('滑らかさ: 角丸めで向きの急変が小さい(90度→小刻み)',
    smooth.length > corner.length && maxTurn < Math.PI / 4,
    `points=${smooth.length} maxTurn=${maxTurn.toFixed(3)}`);
  check('滑らかさ: 両端(ホーム)はそのまま残る',
    smooth[0].x === 0 && smooth[0].z === 0
    && smooth[smooth.length - 1].x === 10 && smooth[smooth.length - 1].z === 10);
  check('滑らかさ: 向きは目標へ少しずつ寄る',
    Math.abs(stage16SmoothAngle(0, Math.PI / 2, 1 / 60, 7)) < 0.2
    && Math.abs(stage16SmoothAngle(0, Math.PI / 2, 2, 7) - Math.PI / 2) < 0.01);
  // 速度: 上限・ブレーキ目標を守りながら寄る
  let v = 0;
  for (let i = 0; i < 600; i++) v = stage16SmoothSpeed(v, 9.5, 1 / 60, { throttle: true });
  check('滑らかさ: 加速しても日陰の上限9.5を超えない', v <= 9.5 && v > 9.4, `v=${v}`);
  let vb = 9.5;
  for (let i = 0; i < 60; i++) vb = stage16SmoothSpeed(vb, 3, 1 / 60, { braking: true });
  check('滑らかさ: ブレーキは1秒で3近くまで効く(効きは維持)', vb < 3.6 && vb >= 3, `v=${vb}`);
  let vs = 9.5;
  for (let i = 0; i < 60; i++) vs = stage16SmoothSpeed(vs, 6.0, 1 / 60, {});
  check('滑らかさ: 温度帯の切り替えは急に落ちない', vs > 6.5 && vs < 8.5, `v=${vs}`);
  // 徒歩範囲
  const zones = [{ x: 0, z: 0, r: 8 }, { x: 30, z: 0, r: 8 }];
  check('移動はトロッコだけ: ホーム周辺は歩ける',
    stage16WalkAllowed(zones, 5, 0, 0, 0) === true
    && stage16WalkAllowed(zones, 30, 5, 30, 0) === true);
  check('移動はトロッコだけ: ホーム周辺の外へは歩いて出られない',
    stage16WalkAllowed(zones, 15, 0, 5, 0) === false);
  check('移動はトロッコだけ: 範囲外にいる場合は戻れる(詰み防止)',
    stage16WalkAllowed(zones, 14, 0, 15, 0) === true
    && stage16WalkAllowed([], 100, 100, 0, 0) === true);
  // ---- カクカク再指摘(2026/12/14): 実測で見つけた跳ねの数値ピン ----
  // 経路: Chaikin4回+等間隔取り直しで、頂点ごとの向き変化が小さい
  const curve = stage16ResampleSmoothPoints(stage16SmoothPathPoints(corner, 4), 0.25, 8);
  let maxTurn2 = 0;
  let maxSeg = 0;
  for (let i = 1; i < curve.length; i++) {
    maxSeg = Math.max(maxSeg, Math.hypot(curve[i].x - curve[i - 1].x, curve[i].z - curve[i - 1].z));
    if (i < curve.length - 1) {
      const a1 = Math.atan2(curve[i].x - curve[i - 1].x, curve[i].z - curve[i - 1].z);
      const a2 = Math.atan2(curve[i + 1].x - curve[i].x, curve[i + 1].z - curve[i].z);
      let d = Math.abs(a2 - a1);
      if (d > Math.PI) d = Math.PI * 2 - d;
      maxTurn2 = Math.max(maxTurn2, d);
    }
  }
  check('カクカク再指摘: 等間隔+平滑化で頂点の向き変化が小さい',
    maxTurn2 < 0.16 && maxSeg < 0.45,
    `maxTurn=${maxTurn2.toFixed(3)} maxSeg=${maxSeg.toFixed(3)} points=${curve.length}`);
  check('カクカク再指摘: 平滑化しても両端は残り、角の内側に収まる',
    curve[0].x === 0 && curve[0].z === 0
    && curve[curve.length - 1].x === 10 && curve[curve.length - 1].z === 10
    && curve.every(p => p.x <= 10.01 && p.z >= -0.01));
  // カーブ上限: 段階切り替えではなく連続に下がる
  let curveContinuous = true;
  let prevLimit = stage16CurveSpeedLimit(1);
  for (let theta = 0.01; theta <= Math.PI; theta += 0.01) {
    const limit = stage16CurveSpeedLimit(Math.cos(theta));
    if (Math.abs(limit - prevLimit) > 0.1 || limit > prevLimit + 1e-9) curveContinuous = false;
    prevLimit = limit;
  }
  check('カクカク再指摘: カーブの速度上限が連続に下がる(直線9.5・きついカーブ4.4)',
    curveContinuous
    && stage16CurveSpeedLimit(1) === 9.5
    && Math.abs(stage16CurveSpeedLimit(0) - 4.4) < 0.6
    && stage16CurveSpeedLimit(-1) === 4.4);
  // 分岐: 直進は落とさず、曲がるほど・近づくほど落とす
  check('カクカク再指摘: 分岐は直進なら減速せず、曲がると近づくにつれて落とす',
    stage16JunctionSpeedLimit(0, 2) === 9.5
    && stage16JunctionSpeedLimit(Math.PI / 2, 20) === 9.5
    && stage16JunctionSpeedLimit(Math.PI / 2, 4) < 6.2
    && stage16JunctionSpeedLimit(Math.PI, 4) === 4.2
    && stage16JunctionSpeedLimit(Math.PI / 2, 8) > stage16JunctionSpeedLimit(Math.PI / 2, 4));
  // 分岐通過の表示混ぜ: 始めと終わりで速度が跳ねない形(smoothstep)
  check('カクカク再指摘: 分岐の表示混ぜは両端でなめらか',
    stage16TurnBlendFactor(0) === 0
    && stage16TurnBlendFactor(2.4) === 1
    && stage16TurnBlendFactor(10) === 1
    && Math.abs(stage16TurnBlendFactor(1.2) - 0.5) < 1e-9
    && stage16TurnBlendFactor(0.12) < 0.02);
  check('カクカク再指摘: 本線全体を平滑化して辺に分ける(分岐で曲がりが集中しない)',
    stage16Src.includes('本線全体を一度に平滑化してからノード位置で辺に分ける')
    && stage16Src.includes('stage16ResampleSmoothPoints(stage16SmoothPathPoints(rawPoints, 4), 0.25, 8)'));
  check('カクカク再指摘: 仲間は分岐直後に前の辺を追う(全員が固まらない)',
    stage16Src.includes('仲間はまだ前の辺の上を追う'));
  check('カクカク再指摘: 途中停車は速度0まで落とし切ってから停まる',
    stage16Src.includes('長押しが続いたら目標を0にして'));
  check('カクカク再指摘: カメラは乗車中だけ速度つきバネで追従する',
    mainSrc.includes('_camSmoothPos') && mainSrc.includes('速度つきのバネで追従'));
  // 2026/12/16 修正(トロッコ視点かくかく再指摘): 揺れを _camOffset へ
  // 足すと迷宮クランプの横オフセット符号保持が符号反転ごとに効き、
  // カメラ目標が左右±1.2へ切り替わっていた。揺れはクランプとバネの
  // 後でカメラ位置へだけ足し、乗車中は階段接地で座席高さを
  // 引き戻さないこと。
  check('視点かくかく再指摘: 揺れはクランプ・バネの後でカメラへだけ足す',
    !mainSrc.includes('_camOffset.x += Math.sin(t * 8)')
    && mainSrc.includes('camera.position.x += trolleyShakeX')
    && mainSrc.includes('camera.position.y += trolleyShakeY'));
  check('視点かくかく再指摘: 乗車中は階段接地で主人公の高さを引き戻さない',
    generateSrc.includes('if ((window as any).stage16TrolleyRiding) return;')
    && generateSrc.includes('座席の高さ'));
  // 2026/12/16 追加修正(再々指摘): 前回修正で大きな跳びは消えたが、
  // フレーム間隔のばらつき・低FPSではカメラ速度の跳ねが残っていた。
  // 原因は (1) カメラdtを updateCamera 呼び出し間隔の実時刻で測り
  // 主人公移動のフレーム時間と食い違っていた (2) バネを1フレーム
  // 丸ごと積分していた (3) 注視点が主人公位置へ直接張り付いていた。
  check('視点かくかく再々指摘: カメラdtは主人公移動と同じフレーム時間を使う',
    mainSrc.includes('function updateCamera(frameDt')
    && mainSrc.includes('updateCamera(dt);')
    && mainSrc.includes('主人公移動と同じフレーム時間'));
  check('視点かくかく再々指摘: バネは小刻みに積分し注視点も同じバネで追う',
    mainSrc.includes('trolleyCameraSpringStep(_camSmoothPos, _camSmoothVel, _camTarget, _camTargetVel, camDt, 4)')
    && mainSrc.includes('trolleyCameraSpringStep(_camSmoothLook, _camSmoothLookVel, _camLookTarget, _camLookTargetVel, camDt, 1)')
    && mainSrc.includes('_camLook.copy(_camSmoothLook)'));
  // バネ自体の数値確認: 等速目標では遅れず、刻みを分けると
  // 大きいdtでも速度の跳ねが小さいこと、dt=0では動かないこと。
  const springStep = loadActualFunction('js/main.ts', 'trolleyCameraSpringStep').invoke;
  {
    // 等速 8m/s の目標を 30fps で追う: 速度見込みで遅れがほぼ出ない
    // (走行中からの追従。乗車直後は停車状態から加速するので
    // 速度0から8m/sへ瞬時に跳ぶ条件は実走には無い)
    const pos = { x: 0, y: 0, z: 0 }, vel = { x: 8, y: 0, z: 0 };
    let maxLag = 0;
    for (let i = 1; i <= 90; i++) {
      const t = i / 30;
      springStep(pos, vel, { x: 8 * t, y: 0, z: 0 }, { x: 8, y: 0, z: 0 }, 1 / 30, 4);
      maxLag = Math.max(maxLag, Math.abs(8 * t - pos.x));
    }
    // 目標はフレーム終端の位置なので、半フレーム分(8m/s・30fpsで
    // 約0.13〜0.17m)の定常的な遅れは残るが、増え続けないこと
    check('視点かくかく再々指摘: 等速走行でカメラの遅れが増え続けない',
      maxLag < 0.2, `maxLag=${maxLag}`);
  }
  {
    // 目標が急に止まる場面を大きいdt(20fps)で積分: 4刻みの方が
    // 1刻みより速度の跳ね(フレーム間の速度変化)が小さい
    const runSpring = (substeps) => {
      const pos = { x: 0, y: 0, z: 0 }, vel = { x: 8, y: 0, z: 0 };
      let prevVel = 8, maxJump = 0;
      for (let i = 0; i < 40; i++) {
        springStep(pos, vel, { x: 4, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, 0.05, substeps);
        maxJump = Math.max(maxJump, Math.abs(vel.x - prevVel));
        prevVel = vel.x;
      }
      return { maxJump, pos, vel };
    };
    const one = runSpring(1), four = runSpring(4);
    check('視点かくかく再々指摘: 小刻み積分で大きいdtでも速度の跳ねが小さい',
      four.maxJump < one.maxJump
      && Math.abs(four.pos.x - 4) < 0.01 && Math.abs(four.vel.x) < 0.01,
      `one=${one.maxJump} four=${four.maxJump} pos=${four.pos.x}`);
    const still = { x: 1, y: 2, z: 3 }, stillVel = { x: 0, y: 0, z: 0 };
    springStep(still, stillVel, { x: 9, y: 9, z: 9 }, { x: 0, y: 0, z: 0 }, 0, 4);
    check('視点かくかく再々指摘: dt=0ではカメラが動かない',
      still.x === 1 && still.y === 2 && still.z === 3);
  }
}
check('移動はトロッコだけ: 歩いて渡る糸の近道は廃止された',
  !stage16Src.includes('buildStage16ThreadBridge')
  && !mainSrc.includes('getStage16ThreadMoveSpeedMult')
  && !storySrc.includes('飴の糸を伝って歩いて渡る近道'));
check('移動はトロッコだけ: main.ts の移動判定に徒歩範囲が入る',
  mainSrc.includes('isStage16WalkAllowed') && trolleySrc.includes('stage16WalkZones'));
check('到達保証: 敵・仲良し・トレーナーはホーム周辺、隠し入口はホーム近くを優先',
  stage16Src.includes('stage16PickNearStation')
  && stage16Src.includes('stage16HiddenPreferredKeys'));
check('祭壇の光: 石像の目印が大きく、輪と膜がある(ステージ17)',
  stage16Src.includes('OctahedronGeometry(0.21, 0)')
  && stage16Src.includes('未点火の松明が真っ暗な'));
{
  const stage10Src = read('js/maze-stage10.ts');
  const stage13Src = read('js/maze-stage13.ts');
  check('祭壇の光: 試練の祭壇の光の柱・台座・神様が強くなっている',
    stage10Src.includes('opacity: 0.32') && stage10Src.includes('emissiveIntensity: unlocked ? 1.15 : 0'));
  check('祭壇の光: 記憶の扉の灯りが強くなっている',
    stage13Src.includes('emissiveIntensity: 0.95'));
  check('同系統: 通常のボスの門に黄色い扉が無く、裏ボスの赤い扉だけ光る',
    !generateSrc.includes('0xd49b38')
    && generateSrc.includes('emissive: 0x7a0d05, emissiveIntensity: 0.85'));
  const stage6Src = read('js/maze-stage6.ts');
  check('同系統のかくかく: ベルトの皿・敵の向きがなめらかに寄る',
    stage6Src.includes('角で皿の向きが90度いきなり'));
  check('同系統のかくかく: ゼリーの滑り始めの速度が跳ねない',
    generateSrc.includes('jellySlideSpeedNow'));
  check('同系統のかくかく: 追跡・徘徊の敵の向きがなめらかに寄る',
    mainSrc.includes('追跡・徘徊で向きが瞬時に'));
}

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
