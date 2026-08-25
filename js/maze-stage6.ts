/* =========================================================
   maze-stage6.js — ステージ6: 魚介のしま
   (2026/08/04 新規追加)
   依存: maze-render.js, maze-generate.js
   テーマ: お寿司・海の幸。1階の入り口に「釣りゲート」を設置し、
   つりざお・えさで魚を釣らないと先に進めない関門にしている(仕様書6シートNo.12)。
========================================================= */

/* ---------------------------------------------------------
   ステージ6: 魚介のしま
   雑魚はお寿司・揚げ物系5種、ボスは「うに大王」。
--------------------------------------------------------- */
const STAGE6_VILLAGE_SEED: number = 680400;
const STAGE6_F1_SEED: number = 680401;
const STAGE6_F2_SEED: number = 680402;
let   stage6Floor: number     = 1;

/** 港・市場らしい、あたたかみのある海辺の雰囲気に切り替える */
function setHarborAtmosphere(): void {
  const scene = (window as any).scene;
  const hemi = (window as any).hemi;
  const sun = (window as any).sun;
  if (scene) {
    scene.background.setHex(0x2a4a48);
    if (scene.fog) {
      scene.fog.color.setHex(0x3a5a52);
      scene.fog.near = 8;
      scene.fog.far  = 28;
    }
  }
  if (hemi) hemi.intensity = 0.7;
  if (sun) sun.intensity  = 0.4;
}
(window as any).setHarborAtmosphere = setHarborAtmosphere;

/** ステージ6の入り口 (島から選ぶと、まず村マップから始まる) */
function setupStage6(): void {
  captureUsesLeft = typeof (window as any).MAX_CAPTURE_USES === 'number' ? (window as any).MAX_CAPTURE_USES : 3;
  setRaftVisual(false);
  const bgmPaths = (window as any).BGM_PATHS || {};
  setupStageVillage(6, {
    seed: STAGE6_VILLAGE_SEED,
    atmosphereFn: setHarborAtmosphere,
    wallColor: 0x5a4a36,
    bgm: bgmPaths.village,
    enterDungeon: setupStage6Floor1,
    decorateFn: decorateStage6Village,
  });
}
(window as any).setupStage6 = setupStage6;

/**
 * ステージ6の村エリア専用の小物配置 (2026/08/13 追加)
 */
function decorateStage6Village(startX: number, startZ: number, half: number): void {
  const scene = (window as any).scene;
  const cornerInset = half - 1.5;
  [[-cornerInset, -cornerInset], [cornerInset, -cornerInset], [-cornerInset, cornerInset], [cornerInset, cornerInset]]
    .forEach(([x, z]) => {
      const lantern = (typeof (window as any).buildStoneLantern === 'function') ? (window as any).buildStoneLantern() : new THREE.Group();
      lantern.position.set(x, 0, z);
      if (scene) scene.add(lantern);
      stageDecorations.push(lantern);
      obstacles.push({ x, z, r: 0.45 });
    });

  const crateSpots = [
    { x: -3.8, z: 0.4 },
    { x: 4.0,  z: -1.8 },
    { x: 1.8,  z: 2.6 },
  ];
  crateSpots.forEach(spot => {
    const stack = (typeof (window as any).buildCrateBuoyStack === 'function') ? (window as any).buildCrateBuoyStack() : new THREE.Group();
    stack.position.set(spot.x, 0, spot.z);
    stack.rotation.y = Math.random() * Math.PI * 2;
    if (scene) scene.add(stack);
    stageDecorations.push(stack);
    obstacles.push({ x: spot.x, z: spot.z, r: 0.85 });
  });

  const netSpots = [
    { x: -2.0, z: -3.6, rot: 0.15 },
    { x: 3.6,  z: 3.2,  rot: Math.PI / 2 + 0.1 },
  ];
  netSpots.forEach(spot => {
    const net = (typeof (window as any).buildDryingNet === 'function') ? (window as any).buildDryingNet() : new THREE.Group();
    net.position.set(spot.x, 0, spot.z);
    net.rotation.y = spot.rot;
    if (scene) scene.add(net);
    stageDecorations.push(net);
    obstacles.push({ x: spot.x, z: spot.z, r: 1.3 });
  });
}

function setupStage6Floor1(): void {
  currentStageNo = 6;
  currentMapMode = 'stage';
  stage6Floor = 1;

  if (typeof (window as any).playBgm === 'function' && typeof (window as any).getStageBgm === 'function') {
    (window as any).playBgm((window as any).getStageBgm(6));
  }
  withSeededRandom(STAGE6_F1_SEED, () => {
    clearStageObjects();
    setupMazeFloor();
    setHarborAtmosphere();

    wallMat.color.setHex(0x5a4a36);
    mazeFloorMat.color.setHex(0x2d251b);

    const cols = typeof (window as any).MAZE_COLS === 'number' ? (window as any).MAZE_COLS : 15;
    const rows = typeof (window as any).MAZE_ROWS === 'number' ? (window as any).MAZE_ROWS : 15;
    const cellConst = typeof (window as any).CELL === 'number' ? (window as any).CELL : 4;
    const wallThick = typeof (window as any).WALL_THICKNESS === 'number' ? (window as any).WALL_THICKNESS : 0.5;

    const grid      = generateMaze(cols, rows);
    const stairCell = findFarthestCell(grid, cols, rows);
    braidMaze(grid, cols, rows);
    resetExploration(grid, 'ステージ6 (1かい)');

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
      () => (typeof (window as any).buildRockClusterProp === 'function') ? (window as any).buildRockClusterProp(0x7a7266) : new THREE.Group(),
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
    while (spawned < 8 && guard < 500) {
      guard++;
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      const key = `${r},${c}`;
      if (usedCells.has(key)) continue;
      usedCells.add(key);
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), [18, 19, 20, 21, 22]);
      spawned++;
    }

    spawnBossGate(cellToWorldX(stairCell.c), cellToWorldZ(stairCell.r), {
      kind: 'stairs',
      label: '2かいへ すすみますか？',
      desc:  '魚介のしま 2かいへの かいだんだ',
      nextAction: () => setupStage6Floor2(),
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
      spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage6-f1-chest-${r}-${c}`);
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
        placeHiddenStageSecret(cellToWorldX(c), cellToWorldZ(r), { kind: 'chest', id: `stage6-f1-secret-${r}-${c}` });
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
        spawnCorridorEntrance(cellToWorldX(c), cellToWorldZ(r), 6);
        break;
      }
    }

    const scene = (window as any).scene;
    for (let i = 0; i < 12; i++) {
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      if (typeof (window as any).makeReefRock === 'function') {
        const reef = (window as any).makeReefRock(
          cellToWorldX(c) + (Math.random() - 0.5) * 1.5,
          cellToWorldZ(r) + (Math.random() - 0.5) * 1.5
        );
        if (scene) scene.add(reef);
        stageDecorations.push(reef);
      }
    }

    for (let i = 0; i < 9; i++) {
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      spawnTorch(
        cellToWorldX(c) + (Math.random() - 0.5) * 1.6,
        cellToWorldZ(r) + (Math.random() - 0.5) * 1.6
      );
    }
  });

  if (typeof (window as any).showDialogueOnce === 'function' && typeof (window as any).STORY !== 'undefined' && (window as any).STORY.stage6FloorOneMood) {
    if (typeof (window as any).scopedStoryTimeout === 'function') {
      (window as any).scopedStoryTimeout(() => (window as any).showDialogueOnce('seenStage6FloorOneMood', (window as any).STORY.stage6FloorOneMood), 400);
    }
  }
}
(window as any).setupStage6Floor1 = setupStage6Floor1;

/** ステージ6・2階 */
function setupStage6Floor2(): void {
  currentStageNo = 6;
  currentMapMode = 'stage';
  stage6Floor = 2;

  if (typeof (window as any).playBgm === 'function' && typeof (window as any).getStageBgm === 'function') {
    (window as any).playBgm((window as any).getStageBgm(6));
  }
  withSeededRandom(STAGE6_F2_SEED, () => {
    clearStageObjects();
    setupMazeFloor();
    setHarborAtmosphere();

    wallMat.color.setHex(0x362a1e);
    mazeFloorMat.color.setHex(0x1b150f);

    const cols = typeof (window as any).MAZE_COLS === 'number' ? (window as any).MAZE_COLS : 15;
    const rows = typeof (window as any).MAZE_ROWS === 'number' ? (window as any).MAZE_ROWS : 15;
    const cellConst = typeof (window as any).CELL === 'number' ? (window as any).CELL : 4;
    const wallThick = typeof (window as any).WALL_THICKNESS === 'number' ? (window as any).WALL_THICKNESS : 0.5;

    const grid     = generateMaze(cols, rows);
    const bossCell = findFarthestCell(grid, cols, rows);
    const deepCell = findSecondFarthestCell(grid, cols, rows, bossCell.r, bossCell.c);
    braidMaze(grid, cols, rows);
    resetExploration(grid, 'ステージ6 (2かい)');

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
      () => (typeof (window as any).buildRockClusterProp === 'function') ? (window as any).buildRockClusterProp(0x7a7266) : new THREE.Group(),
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
    while (spawned < 10 && guard < 500) {
      guard++;
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      const key = `${r},${c}`;
      if (usedCells.has(key)) continue;
      usedCells.add(key);
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), [18, 19, 20, 21, 22]);
      spawned++;
    }

    spawnBossGate(cellToWorldX(bossCell.c), cellToWorldZ(bossCell.r), {
      label: 'うに大王が 待ちうけている…！ すすみますか？',
      desc:  'この先に入ると、たおすまで もどれません',
    });

    spawnChest(cellToWorldX(deepCell.c), cellToWorldZ(deepCell.r), false, 'stage6-f2-fixed-chest');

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
        spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage6-f2-chest-${r}-${c}`);
        break;
      }
    }

    const scene = (window as any).scene;
    for (let i = 0; i < 12; i++) {
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      if (typeof (window as any).makeReefRock === 'function') {
        const reef = (window as any).makeReefRock(
          cellToWorldX(c) + (Math.random() - 0.5) * 1.5,
          cellToWorldZ(r) + (Math.random() - 0.5) * 1.5
        );
        if (scene) scene.add(reef);
        stageDecorations.push(reef);
      }
    }

    for (let i = 0; i < 9; i++) {
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      spawnTorch(
        cellToWorldX(c) + (Math.random() - 0.5) * 1.6,
        cellToWorldZ(r) + (Math.random() - 0.5) * 1.6
      );
    }
  });

  if (typeof (window as any).showDialogueOnce === 'function' && typeof (window as any).STORY !== 'undefined' && (window as any).STORY.stage6FloorTwoMood) {
    if (typeof (window as any).scopedStoryTimeout === 'function') {
      (window as any).scopedStoryTimeout(() => (window as any).showDialogueOnce('seenStage6FloorTwoMood', (window as any).STORY.stage6FloorTwoMood), 400);
    }
  }
}
(window as any).setupStage6Floor2 = setupStage6Floor2;
