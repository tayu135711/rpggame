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

/** 溶岩グリルの熱気がこもる、赤黒く引き締まった雰囲気に切り替える */
function setGrillAtmosphere(): void {
  const scene = (window as any).scene;
  const hemi = (window as any).hemi;
  const sun = (window as any).sun;
  if (scene) {
    scene.background.setHex(0x1c0d0a);
    if (scene.fog) {
      scene.fog.color.setHex(0x2a1410);
      scene.fog.near = 6;
      scene.fog.far  = 24;
    }
  }
  if (hemi) hemi.intensity = 0.5;
  if (sun) sun.intensity  = 0.3;
}
(window as any).setGrillAtmosphere = setGrillAtmosphere;

/** ステージ7の入り口 (島から選ぶと、まず村マップから始まる) */
function setupStage7(): void {
  captureUsesLeft = typeof (window as any).MAX_CAPTURE_USES === 'number' ? (window as any).MAX_CAPTURE_USES : 3;
  setRaftVisual(false);
  const bgmPaths = (window as any).BGM_PATHS || {};
  setupStageVillage(7, {
    seed: STAGE7_VILLAGE_SEED,
    atmosphereFn: setGrillAtmosphere,
    wallColor: 0x3a2018,
    bgm: bgmPaths.village,
    enterDungeon: setupStage7Floor1,
  });
}
(window as any).setupStage7 = setupStage7;

function setupStage7Floor1(): void {
  currentStageNo = 7;
  currentMapMode = 'stage';
  stage7Floor = 1;

  if (typeof (window as any).playBgm === 'function' && typeof (window as any).getStageBgm === 'function') {
    (window as any).playBgm((window as any).getStageBgm(7));
  }
  withSeededRandom(STAGE7_F1_SEED, () => {
    clearStageObjects();
    setupMazeFloor();
    setGrillAtmosphere();

    wallMat.color.setHex(0x3a2018);
    mazeFloorMat.color.setHex(0x1d100c);

    const cols = typeof (window as any).MAZE_COLS === 'number' ? (window as any).MAZE_COLS : 15;
    const rows = typeof (window as any).MAZE_ROWS === 'number' ? (window as any).MAZE_ROWS : 15;
    const cellConst = typeof (window as any).CELL === 'number' ? (window as any).CELL : 4;
    const wallThick = typeof (window as any).WALL_THICKNESS === 'number' ? (window as any).WALL_THICKNESS : 0.5;

    const grid      = generateMaze(cols, rows);
    const stairCell = findFarthestCell(grid, cols, rows);
    braidMaze(grid, cols, rows);
    resetExploration(grid, 'ステージ7 (1かい)');

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cell = grid[r][c];
        const cx   = cellToWorldX(c);
        const cz   = cellToWorldZ(r);
        if (cell.walls.N) addWallSegment(cx, cz - cellConst / 2, cellConst, wallThick);
        if (cell.walls.S) addWallSegment(cx, cz + cellConst / 2, cellConst, wallThick);
        if (cell.walls.E) addWallSegment(cx + cellConst / 2, cz, wallThick, cellConst);
        if (cell.walls.W) addWallSegment(cx - cellConst / 2, cz, wallThick, cellConst);
      }
    }

    scatterMazeDecorations(grid, cols, rows,
      () => (typeof (window as any).buildRockClusterProp === 'function') ? (window as any).buildRockClusterProp(0x4a2a22) : new THREE.Group(),
      { density: 0.3, excludeCells: [{ r: 0, c: 0 }] });

    const startX = cellToWorldX(0), startZ = cellToWorldZ(0);
    const player = (window as any).player;
    if (player) {
      player.position.set(startX, 0, startZ);
      player.rotation.y = 0;
    }
    const fieldPartyModels: any[] = (window as any).fieldPartyModels || [];
    fieldPartyModels.forEach((m, i) => {
      m.position.set(startX, 0, startZ - 1.3 * (i + 1));
    });

    {
      const startCell = grid[0][0];
      const dirs = [
        { key: 'N', open: !startCell.walls.N, cx: startX,               cz: startZ - cellConst / 2, w: cellConst,      d: wallThick, spotX: startX,             spotZ: startZ - cellConst * 0.7 },
        { key: 'S', open: !startCell.walls.S, cx: startX,               cz: startZ + cellConst / 2, w: cellConst,      d: wallThick, spotX: startX,             spotZ: startZ + cellConst * 0.7 },
        { key: 'E', open: !startCell.walls.E, cx: startX + cellConst/2, cz: startZ,                 w: wallThick, d: cellConst, spotX: startX + cellConst * 0.7, spotZ: startZ },
        { key: 'W', open: !startCell.walls.W, cx: startX - cellConst/2, cz: startZ,                 w: wallThick, d: cellConst, spotX: startX - cellConst * 0.7, spotZ: startZ },
      ];
      const openDirs = dirs.filter(d => d.open);
      if (openDirs.length > 0) {
        placeMazeFishingGate(openDirs[0].spotX, openDirs[0].spotZ, openDirs.map(d => ({ cx: d.cx, cz: d.cz, w: d.w, d: d.d })));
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

    const scene = (window as any).scene;
    for (let i = 0; i < 12; i++) {
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      if (typeof (window as any).makeRock === 'function') {
        const coal = (window as any).makeRock(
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
  });

  if (typeof (window as any).showDialogueOnce === 'function' && typeof (window as any).STORY !== 'undefined' && (window as any).STORY.stage7FloorOneMood) {
    if (typeof (window as any).scopedStoryTimeout === 'function') {
      (window as any).scopedStoryTimeout(() => (window as any).showDialogueOnce('seenStage7FloorOneMood', (window as any).STORY.stage7FloorOneMood), 400);
    }
  }
}
(window as any).setupStage7Floor1 = setupStage7Floor1;

/** ステージ7・2階 */
function setupStage7Floor2(): void {
  currentStageNo = 7;
  currentMapMode = 'stage';
  stage7Floor = 2;

  if (typeof (window as any).playBgm === 'function' && typeof (window as any).getStageBgm === 'function') {
    (window as any).playBgm((window as any).getStageBgm(7));
  }
  withSeededRandom(STAGE7_F2_SEED, () => {
    clearStageObjects();
    setupMazeFloor();
    setGrillAtmosphere();

    wallMat.color.setHex(0x2a1410);
    mazeFloorMat.color.setHex(0x150a08);

    const cols = typeof (window as any).MAZE_COLS === 'number' ? (window as any).MAZE_COLS : 15;
    const rows = typeof (window as any).MAZE_ROWS === 'number' ? (window as any).MAZE_ROWS : 15;
    const cellConst = typeof (window as any).CELL === 'number' ? (window as any).CELL : 4;
    const wallThick = typeof (window as any).WALL_THICKNESS === 'number' ? (window as any).WALL_THICKNESS : 0.5;

    const grid     = generateMaze(cols, rows);
    const bossCell = findFarthestCell(grid, cols, rows);
    const deepCell = findSecondFarthestCell(grid, cols, rows, bossCell.r, bossCell.c);
    braidMaze(grid, cols, rows);
    resetExploration(grid, 'ステージ7 (2かい)');

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cell = grid[r][c];
        const cx   = cellToWorldX(c);
        const cz   = cellToWorldZ(r);
        if (cell.walls.N) addWallSegment(cx, cz - cellConst / 2, cellConst, wallThick);
        if (cell.walls.S) addWallSegment(cx, cz + cellConst / 2, cellConst, wallThick);
        if (cell.walls.E) addWallSegment(cx + cellConst / 2, cz, wallThick, cellConst);
        if (cell.walls.W) addWallSegment(cx - cellConst / 2, cz, wallThick, cellConst);
      }
    }

    scatterMazeDecorations(grid, cols, rows,
      () => (typeof (window as any).buildRockClusterProp === 'function') ? (window as any).buildRockClusterProp(0x4a2a22) : new THREE.Group(),
      { density: 0.3, excludeCells: [{ r: 0, c: 0 }] });

    const startX = cellToWorldX(0), startZ = cellToWorldZ(0);
    const player = (window as any).player;
    if (player) {
      player.position.set(startX, 0, startZ);
      player.rotation.y = 0;
    }
    const fieldPartyModels: any[] = (window as any).fieldPartyModels || [];
    fieldPartyModels.forEach((m, i) => {
      m.position.set(startX, 0, startZ - 1.3 * (i + 1));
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

    const scene = (window as any).scene;
    for (let i = 0; i < 12; i++) {
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      if (typeof (window as any).makeRock === 'function') {
        const coal = (window as any).makeRock(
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
  });

  if (typeof (window as any).showDialogueOnce === 'function' && typeof (window as any).STORY !== 'undefined' && (window as any).STORY.stage7FloorTwoMood) {
    if (typeof (window as any).scopedStoryTimeout === 'function') {
      (window as any).scopedStoryTimeout(() => (window as any).showDialogueOnce('seenStage7FloorTwoMood', (window as any).STORY.stage7FloorTwoMood), 400);
    }
  }
}
(window as any).setupStage7Floor2 = setupStage7Floor2;
