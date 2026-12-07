/* =========================================================
   maze-stage7.js — ステージ7: 焼肉のしま
   (2026/08/05 新規追加)
   依存: maze-render.js, maze-generate.js
   テーマ: お肉・焼肉。溶岩グリルの熱気で「真夏の暑さ」状態になっており、
   道中(島に戻るまで)は仲間の鮮度劣化がSTAGE7_HEAT_DECAY_MULT倍で進む(config.js/freshness.js参照)。
========================================================= */

/* ---------------------------------------------------------
   ステージ7: 焼肉のしま
   雑魚は肉料理系5種、ボスは「溶岩ステーキ王」。
--------------------------------------------------------- */
const STAGE7_VILLAGE_SEED: number = 780400;
const STAGE7_F1_SEED: number = 780401;
const STAGE7_F2_SEED: number = 780402;
let   stage7Floor: number     = 1;

/** 2026/09/03 追加: 「熱で仲間の鮮度劣化が1.6倍速い」という既存仕様(freshness.ts参照)を、
 * 探索中に見えるゲージとして可視化する。新しい数値やペナルティは増やさず、
 * 既存のgetFreshnessStatus()の結果をそのまま表示するだけ。 */
let stage7HeatGaugeTier: number = -1; // -1:未表示 0:FRESH 1:EXPIRED 2:SPOILED

/** 溶岩グリルの熱気がこもる、赤黒く引き締まった雰囲気に切り替える */
function setGrillAtmosphere(): void {
  const scene = window.scene;
  const hemi = window.hemi;
  const sun = window.sun;
  if (scene) {
    scene.background.setHex(0x1c0d0a);
    if (scene.fog) {
      scene.fog.color.setHex(0x2a1410);
      scene.fog.near = 6;
      scene.fog.far  = 24;
    }
  }
  // 2026/12/05 底上げ: 全ステージで床の実効の暗さが最暗級(床色×光の合計)だったため、
  // 雰囲気の色はそのままに光だけ引き上げた(合計 0.99→1.14)。
  if (hemi) hemi.intensity = 0.72;
  if (sun) sun.intensity  = 0.42; // 旧: hemi 0.5 / sun 0.3 → 2026/12/05 前: hemi 0.64 / sun 0.35
}
window.setGrillAtmosphere = setGrillAtmosphere;

/** ステージ7の入り口 (島から選ぶと、まず村マップから始まる) */
function setupStage7(): void {
  captureUsesLeft = typeof window.MAX_CAPTURE_USES === 'number' ? window.MAX_CAPTURE_USES : 3;
  setRaftVisual(false);
  const bgmPaths = window.BGM_PATHS || {};
  setupStageVillage(7, {
    seed: STAGE7_VILLAGE_SEED,
    atmosphereFn: setGrillAtmosphere,
    wallColor: 0x3a2018,
    bgm: bgmPaths.village,
    enterDungeon: setupStage7Floor1,
    decorateFn: decorateStage7Village,
  });
}
window.setupStage7 = setupStage7;

/**
 * ステージ7の村エリア専用の小物配置
 */
function decorateStage7Village(startX: number, startZ: number, half: number): void {
  if (typeof spawnVillagerNPC === 'function' && typeof window.getVillageDialogueLines === 'function') {
    spawnVillagerNPC(-3, -1, window.getVillageDialogueLines(7));
  }

  const scene = window.scene;
  const rockSpots = [
    { x: -3.8, z: 1.6 },
    { x: 3.8,  z: -1.4 },
    { x: 0,    z: 3.2 },
  ];
  rockSpots.forEach(spot => {
    const rock = (typeof window.buildRockClusterProp === 'function') ? window.buildRockClusterProp(0x4a2a22) : new THREE.Group();
    rock.position.set(spot.x, 0, spot.z);
    if (scene) scene.add(rock);
    stageDecorations.push(rock);
    obstacles.push({ x: spot.x, z: spot.z, r: 0.7 });
  });

  const lampSpots = [
    { x: -4.6, z: -2.2 },
    { x: 4.6,  z: 2.4 },
  ];
  lampSpots.forEach(spot => {
    const lamp = (typeof window.buildLamppost === 'function') ? window.buildLamppost() : new THREE.Group();
    lamp.position.set(spot.x, 0, spot.z);
    if (scene) scene.add(lamp);
    stageDecorations.push(lamp);
    obstacles.push({ x: spot.x, z: spot.z, r: 0.3 });
  });
}

function setupStage7Floor1(): void {
  currentStageNo = 7;
  currentMapMode = 'stage';
  stage7Floor = 1;

  if (typeof window.playBgm === 'function' && typeof window.getStageBgm === 'function') {
    window.playBgm(window.getStageBgm(7));
  }
  withSeededRandom(STAGE7_F1_SEED, () => {
    clearStageObjects();
    setupMazeFloor();
    setGrillAtmosphere();

    wallMat.color.setHex(0x3a2018);
    mazeFloorMat.color.setHex(0x1d100c);

    const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 15;
    const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 15;
    const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;
    const wallThick = typeof window.WALL_THICKNESS === 'number' ? window.WALL_THICKNESS : 0.5;

    const grid      = generateMaze(cols, rows);
    const stairCell = findFarthestCell(grid, cols, rows);
    braidMaze(grid, cols, rows);
    resetExploration(grid, 'ステージ7 (1かい)');

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cell = grid[r]![c]!;
        const cx   = cellToWorldX(c);
        const cz   = cellToWorldZ(r);
        if (cell.walls.N) addWallSegment(cx, cz - cellConst / 2, cellConst, wallThick);
        if (cell.walls.S) addWallSegment(cx, cz + cellConst / 2, cellConst, wallThick);
        if (cell.walls.E) addWallSegment(cx + cellConst / 2, cz, wallThick, cellConst);
        if (cell.walls.W) addWallSegment(cx - cellConst / 2, cz, wallThick, cellConst);
      }
    }

    scatterMazeDecorations(grid, cols, rows,
      () => (typeof window.buildRockClusterProp === 'function') ? window.buildRockClusterProp(0x4a2a22) : new THREE.Group(),
      { density: 0.3, excludeCells: [{ r: 0, c: 0 }] });

    const startX = cellToWorldX(0), startZ = cellToWorldZ(0);
    const player = window.player;
    if (player) {
      player.position.set(startX, 0, startZ);
      player.rotation.y = 0;
    }
    const fieldPartyModels: any[] = window.fieldPartyModels || [];
    fieldPartyModels.forEach((m, i) => {
      // 2026/12/04 修正(全面点検): 開始セルは北端の行で、北へ並べると2体目以降が壁の外に出ていた。壁の内側で止め、横にずらして重なりも避ける(ステージ12の前例と同じ考え方)。
      m.position.set(startX + (i - 1) * 0.7, 0, Math.max(startZ - 1.3 * (i + 1), startZ - 1.1));
    });

    {
      const startCell = grid[0]![0]!;
      const dirs = [
        { key: 'N', open: !startCell.walls.N, cx: startX,               cz: startZ - cellConst / 2, w: cellConst,      d: wallThick, spotX: startX,             spotZ: startZ - cellConst * 0.7 },
        { key: 'S', open: !startCell.walls.S, cx: startX,               cz: startZ + cellConst / 2, w: cellConst,      d: wallThick, spotX: startX,             spotZ: startZ + cellConst * 0.7 },
        { key: 'E', open: !startCell.walls.E, cx: startX + cellConst/2, cz: startZ,                 w: wallThick, d: cellConst, spotX: startX + cellConst * 0.7, spotZ: startZ },
        { key: 'W', open: !startCell.walls.W, cx: startX - cellConst/2, cz: startZ,                 w: wallThick, d: cellConst, spotX: startX - cellConst * 0.7, spotZ: startZ },
      ];
      const openDirs = dirs.filter(d => d.open);
      if (openDirs.length > 0) {
        placeMazeFishingGate(openDirs[0]!.spotX, openDirs[0]!.spotZ, openDirs.map(d => ({ cx: d.cx, cz: d.cz, w: d.w, d: d.d })));
      }
    }

    const usedCells = new Set([`0,0`, `${stairCell.r},${stairCell.c}`]);
    let spawned = 0, guard = 0;
    while (spawned < 9 && guard < 500) {
      guard++;
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      const key = `${r},${c}`;
      if (usedCells.has(key)) continue;
      usedCells.add(key);
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), [24, 25, 26, 27, 28]);
      spawned++;
    }

    spawnBossGate(cellToWorldX(stairCell.c), cellToWorldZ(stairCell.r), {
      kind: 'stairs',
      label: '2かいへ すすみますか？',
      desc:  '焼肉のしま 2かいへの かいだんだ',
      nextAction: () => setupStage7Floor2(),
    });

    const chestUsed = new Set([`0,0`, `${stairCell.r},${stairCell.c}`]);
    let chestSpawned = 0, chestGuard = 0;
    while (chestSpawned < 2 && chestGuard < 500) {
      chestGuard++;
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      const key = `${r},${c}`;
      if (chestUsed.has(key)) continue;
      chestUsed.add(key);
      spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage7-f1-chest-${r}-${c}`);
      chestSpawned++;
    }

    {
      let secretGuard = 0;
      while (secretGuard < 500) {
        secretGuard++;
        const r = Math.floor(Math.random() * rows);
        const c = Math.floor(Math.random() * cols);
        const key = `${r},${c}`;
        if (chestUsed.has(key)) continue;
        chestUsed.add(key);
        placeHiddenStageSecret(cellToWorldX(c), cellToWorldZ(r), { kind: 'chest', id: `stage7-f1-secret-${r}-${c}` });
        break;
      }
    }

    {
      let corridorGuard = 0;
      while (corridorGuard < 500) {
        corridorGuard++;
        const r = Math.floor(Math.random() * rows);
        const c = Math.floor(Math.random() * cols);
        const key = `${r},${c}`;
        if (chestUsed.has(key)) continue;
        chestUsed.add(key);
        spawnCorridorEntrance(cellToWorldX(c), cellToWorldZ(r), 7);
        break;
      }
    }

    const scene = window.scene;
    for (let i = 0; i < 12; i++) {
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      if (typeof window.makeRock === 'function') {
        const coal = window.makeRock(
          cellToWorldX(c) + (Math.random() - 0.5) * 1.5,
          cellToWorldZ(r) + (Math.random() - 0.5) * 1.5
        );
        if (scene) scene.add(coal);
        stageDecorations.push(coal);
      }
    }

    for (let i = 0; i < 12; i++) {
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      spawnTorch(
        cellToWorldX(c) + (Math.random() - 0.5) * 1.6,
        cellToWorldZ(r) + (Math.random() - 0.5) * 1.6
      );
    }

    // 2026/11/09 追加: 迷宮内モンスター会話イベント
    if (typeof spawnStageMonsterDialogues === 'function') {
      spawnStageMonsterDialogues(7, grid, cols, rows, usedCells);
    }

    // 2026/12/03 追加(df): 迷宮のトレーナーNPC(1階に1人)
    if (typeof spawnStageTrainers === 'function') {
      spawnStageTrainers(7, 1, grid, cols, rows, usedCells);
    }

    // 2026/12/03 追加(dm): 隠し部屋（ひび割れた壁の後ろの小さな部屋）
    if (typeof spawnHiddenRoomForGridStage === 'function') spawnHiddenRoomForGridStage(7, 0);
  });

  if (typeof window.showDialogueOnce === 'function' && typeof window.STORY !== 'undefined' && window.STORY.stage7FloorOneMood) {
    if (typeof window.scopedStoryTimeout === 'function') {
      window.scopedStoryTimeout(() => window.showDialogueOnce('seenStage7FloorOneMood', window.STORY.stage7FloorOneMood), 400);
    }
  }
}
window.setupStage7Floor1 = setupStage7Floor1;

/** ステージ7・2階 */
function setupStage7Floor2(): void {
  currentStageNo = 7;
  currentMapMode = 'stage';
  stage7Floor = 2;

  if (typeof window.playBgm === 'function' && typeof window.getStageBgm === 'function') {
    window.playBgm(window.getStageBgm(7));
  }
  withSeededRandom(STAGE7_F2_SEED, () => {
    clearStageObjects();
    setupMazeFloor();
    setGrillAtmosphere();

    wallMat.color.setHex(0x2a1410);
    mazeFloorMat.color.setHex(0x150a08);

    const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 15;
    const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 15;
    const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;
    const wallThick = typeof window.WALL_THICKNESS === 'number' ? window.WALL_THICKNESS : 0.5;

    const grid     = generateMaze(cols, rows);
    const bossCell = findFarthestCell(grid, cols, rows);
    const deepCell = findSecondFarthestCell(grid, cols, rows, bossCell.r, bossCell.c);
    braidMaze(grid, cols, rows);
    resetExploration(grid, 'ステージ7 (2かい)');

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cell = grid[r]![c]!;
        const cx   = cellToWorldX(c);
        const cz   = cellToWorldZ(r);
        if (cell.walls.N) addWallSegment(cx, cz - cellConst / 2, cellConst, wallThick);
        if (cell.walls.S) addWallSegment(cx, cz + cellConst / 2, cellConst, wallThick);
        if (cell.walls.E) addWallSegment(cx + cellConst / 2, cz, wallThick, cellConst);
        if (cell.walls.W) addWallSegment(cx - cellConst / 2, cz, wallThick, cellConst);
      }
    }

    scatterMazeDecorations(grid, cols, rows,
      () => (typeof window.buildRockClusterProp === 'function') ? window.buildRockClusterProp(0x4a2a22) : new THREE.Group(),
      { density: 0.3, excludeCells: [{ r: 0, c: 0 }] });

    const startX = cellToWorldX(0), startZ = cellToWorldZ(0);
    const player = window.player;
    if (player) {
      player.position.set(startX, 0, startZ);
      player.rotation.y = 0;
    }
    const fieldPartyModels: any[] = window.fieldPartyModels || [];
    fieldPartyModels.forEach((m, i) => {
      // 2026/12/04 修正(全面点検): 開始セルは北端の行で、北へ並べると2体目以降が壁の外に出ていた。壁の内側で止め、横にずらして重なりも避ける(ステージ12の前例と同じ考え方)。
      m.position.set(startX + (i - 1) * 0.7, 0, Math.max(startZ - 1.3 * (i + 1), startZ - 1.1));
    });

    const usedCells = new Set([`0,0`, `${bossCell.r},${bossCell.c}`, `${deepCell.r},${deepCell.c}`]);
    let spawned = 0, guard = 0;
    while (spawned < 11 && guard < 500) {
      guard++;
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      const key = `${r},${c}`;
      if (usedCells.has(key)) continue;
      usedCells.add(key);
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), [24, 25, 26, 27, 28]);
      spawned++;
    }

    spawnBossGate(cellToWorldX(bossCell.c), cellToWorldZ(bossCell.r), {
      label: '溶岩ステーキ王が 待ちうけている…！ すすみますか？',
      desc:  'この先に入ると、たおすまで もどれません',
    });

    spawnChest(cellToWorldX(deepCell.c), cellToWorldZ(deepCell.r), false, 'stage7-f2-fixed-chest');

    const chestUsed = new Set([`0,0`, `${bossCell.r},${bossCell.c}`, `${deepCell.r},${deepCell.c}`]);
    {
      let chestGuard = 0;
      while (chestGuard < 500) {
        chestGuard++;
        const r = Math.floor(Math.random() * rows);
        const c = Math.floor(Math.random() * cols);
        const key = `${r},${c}`;
        if (chestUsed.has(key)) continue;
        chestUsed.add(key);
        spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage7-f2-chest-${r}-${c}`);
        break;
      }
    }

    const scene = window.scene;
    for (let i = 0; i < 12; i++) {
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      if (typeof window.makeRock === 'function') {
        const coal = window.makeRock(
          cellToWorldX(c) + (Math.random() - 0.5) * 1.5,
          cellToWorldZ(r) + (Math.random() - 0.5) * 1.5
        );
        if (scene) scene.add(coal);
        stageDecorations.push(coal);
      }
    }

    for (let i = 0; i < 12; i++) {
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      spawnTorch(
        cellToWorldX(c) + (Math.random() - 0.5) * 1.6,
        cellToWorldZ(r) + (Math.random() - 0.5) * 1.6
      );
    }

    // 2026/11/09 追加: 迷宮内モンスター会話イベント
    if (typeof spawnStageMonsterDialogues === 'function') {
      spawnStageMonsterDialogues(7, grid, cols, rows, usedCells);
    }

    // 2026/12/03 追加(df): 迷宮のトレーナーNPC(2階に1人)
    if (typeof spawnStageTrainers === 'function') {
      spawnStageTrainers(7, 2, grid, cols, rows, usedCells);
    }
  });

  if (typeof window.showDialogueOnce === 'function' && typeof window.STORY !== 'undefined' && window.STORY.stage7FloorTwoMood) {
    if (typeof window.scopedStoryTimeout === 'function') {
      window.scopedStoryTimeout(() => window.showDialogueOnce('seenStage7FloorTwoMood', window.STORY.stage7FloorTwoMood), 400);
    }
  }
}
window.setupStage7Floor2 = setupStage7Floor2;

/** 2026/09/03 追加: ステージ7探索中、パーティで一番傷みが進んでいる仲間の鮮度状態を
 * ゲージ(色付きバッジ)として表示する(毎フレーム呼び出す)。新しい劣化ロジックは
 * 追加せず、既存のgetFreshnessStatus()の結果を読むだけ。表示は少し間引く(6フレームに1回)。
 */
let stage7HeatGaugeSkip = 0;
function updateStage7HeatGauge(): void {
  const gaugeEl = document.getElementById('stage7-heat-gauge');
  if (!gaugeEl) return;

  const islandVisible = document.getElementById('island-overlay')?.style.display !== 'none';
  const inStage7 = (typeof currentStageNo !== 'undefined' && currentStageNo === 7 && !islandVisible);
  if (!inStage7) {
    if (stage7HeatGaugeTier !== -1) {
      stage7HeatGaugeTier = -1;
      gaugeEl.style.display = 'none';
    }
    return;
  }

  stage7HeatGaugeSkip++;
  if (stage7HeatGaugeSkip < 6) return;
  stage7HeatGaugeSkip = 0;

  const partyList: any[] = (typeof party !== 'undefined') ? party : [];
  if (typeof getFreshnessStatus !== 'function' || typeof FRESHNESS_STATUS === 'undefined' || partyList.length === 0) return;

  let worstTier = 0; // 0:FRESH 1:EXPIRED 2:SPOILED
  for (const f of partyList) {
    const status = getFreshnessStatus(f);
    if (status === FRESHNESS_STATUS.SPOILED) { worstTier = 2; break; }
    if (status === FRESHNESS_STATUS.EXPIRED && worstTier < 1) worstTier = 1;
  }

  if (worstTier !== stage7HeatGaugeTier) {
    stage7HeatGaugeTier = worstTier;
    if (worstTier === 0) {
      gaugeEl.textContent = '熱気の中でも まだ 新鮮';
      gaugeEl.style.background = 'var(--green)';
    } else if (worstTier === 1) {
      gaugeEl.textContent = '熱で 傷みが はやまってる かも……';
      gaugeEl.style.background = '#a06600'; // 2026/12/07: 白文字で4.5:1を満たすよう暗くした (旧#e0a83a は約2.2:1)
    } else {
      gaugeEl.textContent = '早く 島に もどらないと……！';
      gaugeEl.style.background = 'var(--red)';
    }
    gaugeEl.style.display = 'block';
  }
}
window.updateStage7HeatGauge = updateStage7HeatGauge;
