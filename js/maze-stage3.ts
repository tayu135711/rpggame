/* =========================================================
   maze-stage3.js — ステージ3: フルーツパーラーのしま
   (旧 maze.js を分割 / 2026/08/03 リファクタ)
   依存: maze-render.js, maze-generate.js
========================================================= */

/* ---------------------------------------------------------
   ステージ3: フルーツパーラーのしま (2026/07/28 追加)
--------------------------------------------------------- */
const STAGE3_VILLAGE_SEED: number = 370400;
const STAGE3_F1_SEED: number = 370401;
const STAGE3_F2_SEED: number = 370402;
let   stage3Floor: number     = 1;

/** ステージ3の入り口 (島から選ぶと、まず村マップから始まる) */
function setupStage3(): void {
  captureUsesLeft = typeof (window as any).MAX_CAPTURE_USES === 'number' ? (window as any).MAX_CAPTURE_USES : 3;
  setRaftVisual(false);
  const bgmPaths = (window as any).BGM_PATHS || {};
  setupStageVillage(3, {
    seed: STAGE3_VILLAGE_SEED,
    atmosphereFn: setBeachAtmosphere,
    wallColor: 0xe8c878,
    bgm: bgmPaths.village,
    enterDungeon: setupStage3Floor1,
    decorateFn: decorateStage3Village,
  });
}
(window as any).setupStage3 = setupStage3;

/**
 * ステージ3の村エリア専用の小物配置 (2026/08/13 追加)
 */
function decorateStage3Village(startX: number, startZ: number, half: number): void {
  const scene = (window as any).scene;
  const tableSpots = [
    { x: -3.6, z: 1.4,  color: 0xe85a5a },
    { x: 3.6,  z: 1.2,  color: 0xf0a03a },
    { x: 0,    z: -1.8, color: 0xf5d94a },
  ];
  tableSpots.forEach(spot => {
    const table = (typeof (window as any).buildParasolTable === 'function') ? (window as any).buildParasolTable(spot.color) : new THREE.Group();
    table.position.set(spot.x, 0, spot.z);
    table.rotation.y = Math.random() * Math.PI * 2;
    if (scene) scene.add(table);
    stageDecorations.push(table);
    obstacles.push({ x: spot.x, z: spot.z, r: 0.9 });
  });

  const petalColors = [0xe85a5a, 0xf0a03a, 0xf5d94a];
  const bedSpots = [
    { x: -5.3, z: 3.6 },
    { x: 5.3,  z: 3.6 },
    { x: -5.3, z: -2.4 },
    { x: 5.3,  z: -2.4 },
    { x: -1.8, z: 4.8 },
  ];
  bedSpots.forEach((spot, i) => {
    const bed = (typeof (window as any).buildFlowerBed === 'function') ? (window as any).buildFlowerBed(petalColors[i % petalColors.length]) : new THREE.Group();
    bed.position.set(spot.x, 0, spot.z);
    if (scene) scene.add(bed);
    stageDecorations.push(bed);
    obstacles.push({ x: spot.x, z: spot.z, r: 0.75 });
  });
}

function setupStage3Floor1(): void {
  currentStageNo = 3;
  currentMapMode = 'stage';
  stage3Floor = 1;

  const bgmPaths = (window as any).BGM_PATHS || {};
  if (typeof (window as any).playBgm === 'function') (window as any).playBgm(bgmPaths.stage3);
  withSeededRandom(STAGE3_F1_SEED, () => {
    clearStageObjects();
    setupMazeFloor();
    setBeachAtmosphere();

    wallMat.color.setHex(0xe8c878);
    mazeFloorMat.color.setHex(0x74643c);

    const cols = typeof (window as any).MAZE_COLS === 'number' ? (window as any).MAZE_COLS : 15;
    const rows = typeof (window as any).MAZE_ROWS === 'number' ? (window as any).MAZE_ROWS : 15;
    const cellConst = typeof (window as any).CELL === 'number' ? (window as any).CELL : 4;
    const wallThick = typeof (window as any).WALL_THICKNESS === 'number' ? (window as any).WALL_THICKNESS : 0.5;

    const grid      = generateMaze(cols, rows);
    const stairCell = findFarthestCell(grid, cols, rows);
    braidMaze(grid, cols, rows);
    resetExploration(grid, 'ステージ3 (1かい)');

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
      () => Math.random() < 0.6
        ? ((typeof (window as any).buildBerryBushProp === 'function') ? (window as any).buildBerryBushProp(0x5a7a2a, 0xffa83a) : new THREE.Group())
        : ((typeof (window as any).buildLeafyTreeProp === 'function') ? (window as any).buildLeafyTreeProp(0x8fbf4a, 0x8a5a2e) : new THREE.Group()),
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

    const usedCells = new Set([`0,0`, `${stairCell.r},${stairCell.c}`]);
    let spawned = 0, guard = 0;
    while (spawned < 8 && guard < 500) {
      guard++;
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      const key = `${r},${c}`;
      if (usedCells.has(key)) continue;
      usedCells.add(key);
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), [10, 11, 12]);
      spawned++;
    }

    spawnBossGate(cellToWorldX(stairCell.c), cellToWorldZ(stairCell.r), {
      kind: 'stairs',
      label: '2かいへ すすみますか？',
      desc:  'フルーツパーラーのしま 2かいへの かいだんだ',
      nextAction: () => setupStage3Floor2(),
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
      spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage3-f1-chest-${r}-${c}`);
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
        placeHiddenStageSecret(cellToWorldX(c), cellToWorldZ(r), { kind: 'chest', id: `stage3-f1-secret-${r}-${c}` });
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
        spawnCorridorEntrance(cellToWorldX(c), cellToWorldZ(r), 3);
        break;
      }
    }

    const scene = (window as any).scene;
    for (let i = 0; i < 12; i++) {
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      if (typeof (window as any).makePalmTree === 'function') {
        const tree = (window as any).makePalmTree(
          cellToWorldX(c) + (Math.random() - 0.5) * 1.5,
          cellToWorldZ(r) + (Math.random() - 0.5) * 1.5
        );
        if (scene) scene.add(tree);
        stageDecorations.push(tree);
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

  if (typeof (window as any).showDialogueOnce === 'function' && typeof (window as any).STORY !== 'undefined' && (window as any).STORY.stage3FloorOneMood) {
    if (typeof (window as any).scopedStoryTimeout === 'function') {
      (window as any).scopedStoryTimeout(() => (window as any).showDialogueOnce('seenStage3FloorOneMood', (window as any).STORY.stage3FloorOneMood), 400);
    }
  }
}
(window as any).setupStage3Floor1 = setupStage3Floor1;

/** ステージ3・2階 */
function setupStage3Floor2(): void {
  currentStageNo = 3;
  currentMapMode = 'stage';
  stage3Floor = 2;

  const bgmPaths = (window as any).BGM_PATHS || {};
  if (typeof (window as any).playBgm === 'function') (window as any).playBgm(bgmPaths.stage3);
  withSeededRandom(STAGE3_F2_SEED, () => {
    clearStageObjects();
    setupMazeFloor();
    setBeachAtmosphere();

    wallMat.color.setHex(0xd89a4a);
    mazeFloorMat.color.setHex(0x6c4d25);

    const cols = typeof (window as any).MAZE_COLS === 'number' ? (window as any).MAZE_COLS : 15;
    const rows = typeof (window as any).MAZE_ROWS === 'number' ? (window as any).MAZE_ROWS : 15;
    const cellConst = typeof (window as any).CELL === 'number' ? (window as any).CELL : 4;
    const wallThick = typeof (window as any).WALL_THICKNESS === 'number' ? (window as any).WALL_THICKNESS : 0.5;

    const grid     = generateMaze(cols, rows);
    const bossCell = findFarthestCell(grid, cols, rows);
    const deepCell = findSecondFarthestCell(grid, cols, rows, bossCell.r, bossCell.c);
    braidMaze(grid, cols, rows);
    resetExploration(grid, 'ステージ3 (2かい)');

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
      () => Math.random() < 0.6
        ? ((typeof (window as any).buildBerryBushProp === 'function') ? (window as any).buildBerryBushProp(0x5a7a2a, 0xffa83a) : new THREE.Group())
        : ((typeof (window as any).buildLeafyTreeProp === 'function') ? (window as any).buildLeafyTreeProp(0x8fbf4a, 0x8a5a2e) : new THREE.Group()),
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
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), [10, 11, 12]);
      spawned++;
    }

    spawnBossGate(cellToWorldX(bossCell.c), cellToWorldZ(bossCell.r));
    spawnChest(cellToWorldX(deepCell.c), cellToWorldZ(deepCell.r), false, 'stage3-f2-fixed-chest');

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
        spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage3-f2-chest-${r}-${c}`);
        break;
      }
    }

    const scene = (window as any).scene;
    for (let i = 0; i < 12; i++) {
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      if (typeof (window as any).makePalmTree === 'function') {
        const tree = (window as any).makePalmTree(
          cellToWorldX(c) + (Math.random() - 0.5) * 1.5,
          cellToWorldZ(r) + (Math.random() - 0.5) * 1.5
        );
        if (scene) scene.add(tree);
        stageDecorations.push(tree);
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

  if (typeof (window as any).showDialogueOnce === 'function' && typeof (window as any).STORY !== 'undefined' && (window as any).STORY.stage3FloorTwoMood) {
    if (typeof (window as any).scopedStoryTimeout === 'function') {
      (window as any).scopedStoryTimeout(() => (window as any).showDialogueOnce('seenStage3FloorTwoMood', (window as any).STORY.stage3FloorTwoMood), 400);
    }
  }
}
(window as any).setupStage3Floor2 = setupStage3Floor2;
