/* =========================================================
   maze-stage2.js — ステージ2: わがしのしま
   (旧 maze.js を分割 / 2026/08/03 リファクタ)
   依存: maze-render.js, maze-generate.js
========================================================= */

/* ---------------------------------------------------------
   ステージ2: わがしのしま (2026/07/25 修正: 森テーマの1階/2階構成に)
--------------------------------------------------------- */
const STAGE2_VILLAGE_SEED: number = 280400;
const STAGE2_F1_SEED: number = 280401;
const STAGE2_F2_SEED: number = 280402;
let   stage2Floor: number     = 1;

/** ステージ2の入り口 (島から選ぶと、まず村マップから始まる) */
function setupStage2(): void {
  captureUsesLeft = typeof (window as any).MAX_CAPTURE_USES === 'number' ? (window as any).MAX_CAPTURE_USES : 3;
  setRaftVisual(false);
  const bgmPaths = (window as any).BGM_PATHS || {};
  setupStageVillage(2, {
    seed: STAGE2_VILLAGE_SEED,
    atmosphereFn: setForestAtmosphere,
    wallColor: 0x3a4a28,
    bgm: bgmPaths.village,
    enterDungeon: setupStage2Floor1,
    decorateFn: decorateStage2Village,
  });
}
(window as any).setupStage2 = setupStage2;

/**
 * ステージ2の村エリアに村人NPCを配置する
 */
function decorateStage2Village(startX: number, startZ: number, half: number): void {
  if (typeof spawnVillagerNPC !== 'function') return;
  if (typeof (window as any).getVillageDialogueLines === 'function') {
    spawnVillagerNPC(-3, -1, (window as any).getVillageDialogueLines(2));
  }

  const storyFlags = (window as any).storyFlags || {};
  const metSweetPotato = storyFlags.metSweetPotatoStage2;
  if (metSweetPotato) {
    if (typeof (window as any).getStage2SweetPotatoLines === 'function') {
      spawnVillagerNPC(3, 1.5, (window as any).getStage2SweetPotatoLines);
    }
    return;
  }

  if (typeof (window as any).showDialogueWithEntrance === 'function' && typeof (window as any).STORY !== 'undefined') {
    if (typeof (window as any).scopedStoryTimeout === 'function') {
      (window as any).scopedStoryTimeout(() => {
        if ((window as any).storyFlags && (window as any).storyFlags.metSweetPotatoStage2) return;
        (window as any).showDialogueWithEntrance('スイートポテト', (window as any).STORY.stage2MeetSweetPotato, () => {
          if ((window as any).storyFlags) (window as any).storyFlags.metSweetPotatoStage2 = true;
          if (typeof (window as any).consumables !== 'undefined' && typeof (window as any).consumables.potion === 'number') {
            (window as any).consumables.potion++;
          }
          if (typeof (window as any).updateInventoryUI === 'function') (window as any).updateInventoryUI();
          if (typeof (window as any).saveGame === 'function') (window as any).saveGame(false);
        });
      }, 900);
    }
  }
}

function setupStage2Floor1(): void {
  currentStageNo = 2;
  currentMapMode = 'stage';
  stage2Floor = 1;

  const bgmPaths = (window as any).BGM_PATHS || {};
  if (typeof (window as any).playBgm === 'function') (window as any).playBgm(bgmPaths.stage2);
  withSeededRandom(STAGE2_F1_SEED, () => {
    clearStageObjects();
    setupMazeFloor();
    setForestAtmosphere();

    wallMat.color.setHex(0x3a4a28);
    mazeFloorMat.color.setHex(0x1d2514);

    const cols = typeof (window as any).MAZE_COLS === 'number' ? (window as any).MAZE_COLS : 15;
    const rows = typeof (window as any).MAZE_ROWS === 'number' ? (window as any).MAZE_ROWS : 15;
    const cellConst = typeof (window as any).CELL === 'number' ? (window as any).CELL : 4;
    const wallThick = typeof (window as any).WALL_THICKNESS === 'number' ? (window as any).WALL_THICKNESS : 0.5;

    const grid      = generateMaze(cols, rows);
    const stairCell = findFarthestCell(grid, cols, rows);
    braidMaze(grid, cols, rows);
    resetExploration(grid, 'ステージ2 (1かい)');

    let stage2SwitchGateHandle: any = null;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cell = grid[r][c];
        const cx   = cellToWorldX(c);
        const cz   = cellToWorldZ(r);
        if (cell.walls.N) addWallSegment(cx, cz - cellConst / 2, cellConst, wallThick);
        if (cell.walls.S) addWallSegment(cx, cz + cellConst / 2, cellConst, wallThick);
        if (cell.walls.E) addWallSegment(cx + cellConst / 2, cz, wallThick, cellConst);
        if (cell.walls.W) {
          if (r === 0 && c === 0) {
            stage2SwitchGateHandle = addRemovableWallSegment(cx - cellConst / 2, cz, wallThick, cellConst);
          } else {
            addWallSegment(cx - cellConst / 2, cz, wallThick, cellConst);
          }
        }
      }
    }

    scatterMazeDecorations(grid, cols, rows,
      () => Math.random() < 0.5
        ? ((typeof (window as any).buildPineTreeProp === 'function') ? (window as any).buildPineTreeProp(0x3a6a2e, 0x4a3624) : new THREE.Group())
        : ((typeof (window as any).buildLeafyTreeProp === 'function') ? (window as any).buildLeafyTreeProp(0x4a8a3a, 0x5a4028) : new THREE.Group()),
      { density: 0.34, excludeCells: [{ r: 0, c: 0 }] });

    {
      const roomCx = cellToWorldX(0) - cellConst;
      const roomCz = cellToWorldZ(0);
      addWallSegment(roomCx, roomCz - cellConst / 2, cellConst, wallThick);
      addWallSegment(roomCx, roomCz + cellConst / 2, cellConst, wallThick);
      addWallSegment(roomCx - cellConst / 2, roomCz, wallThick, cellConst);
      spawnChest(roomCx, roomCz, true, 'stage2-f1-switch-treasure');
      spawnTorch(roomCx, roomCz - 1.6);
      registerSwitchGate(stage2SwitchGateHandle, 'stage2-f1-switches', 3);
    }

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
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), [6, 7, 8]);
      spawned++;
    }

    spawnBossGate(cellToWorldX(stairCell.c), cellToWorldZ(stairCell.r), {
      kind: 'stairs',
      label: '2かいへ すすみますか？',
      desc:  'わがしのしま 2かいへの かいだんだ',
      nextAction: () => setupStage2Floor2(),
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
      spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage2-f1-chest-${r}-${c}`);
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
        placeHiddenStageSecret(cellToWorldX(c), cellToWorldZ(r), { kind: 'chest', id: `stage2-f1-secret-${r}-${c}` });
        break;
      }
    }

    {
      let buttonSpawned = 0, buttonGuard = 0;
      while (buttonSpawned < 3 && buttonGuard < 500) {
        buttonGuard++;
        const r = Math.floor(Math.random() * rows);
        const c = Math.floor(Math.random() * cols);
        const key = `${r},${c}`;
        if (chestUsed.has(key)) continue;
        chestUsed.add(key);
        spawnSwitchButton(cellToWorldX(c), cellToWorldZ(r), 'stage2-f1-switches');
        buttonSpawned++;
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
        spawnCorridorEntrance(cellToWorldX(c), cellToWorldZ(r), 2);
        break;
      }
    }

    const scene = (window as any).scene;
    for (let i = 0; i < 12; i++) {
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      if (typeof (window as any).makeTree === 'function') {
        const tree = (window as any).makeTree(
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

    if (typeof (window as any).showDialogueOnce === 'function') {
      (window as any).showDialogueOnce('stage2-f1-switch-hint', [
        { name: '', text: '森のどこかに、光るボタンが3つ かくれているようだ。' },
        { name: '', text: '全部おすと、なにかが起こるかも……？' },
      ]);
    }
  });

  if (typeof (window as any).showDialogueOnce === 'function' && typeof (window as any).STORY !== 'undefined' && (window as any).STORY.stage2FloorOneMood) {
    if (typeof (window as any).scopedStoryTimeout === 'function') {
      (window as any).scopedStoryTimeout(() => (window as any).showDialogueOnce('seenStage2FloorOneMood', (window as any).STORY.stage2FloorOneMood), 400);
    }
  }
}
(window as any).setupStage2Floor1 = setupStage2Floor1;

/** ステージ2・2階 */
function setupStage2Floor2(): void {
  currentStageNo = 2;
  currentMapMode = 'stage';
  stage2Floor = 2;

  const bgmPaths = (window as any).BGM_PATHS || {};
  if (typeof (window as any).playBgm === 'function') (window as any).playBgm(bgmPaths.stage2);
  withSeededRandom(STAGE2_F2_SEED, () => {
    clearStageObjects();
    setupMazeFloor();
    setForestAtmosphere();

    wallMat.color.setHex(0x24331a);
    mazeFloorMat.color.setHex(0x121a0d);

    const cols = typeof (window as any).MAZE_COLS === 'number' ? (window as any).MAZE_COLS : 15;
    const rows = typeof (window as any).MAZE_ROWS === 'number' ? (window as any).MAZE_ROWS : 15;
    const cellConst = typeof (window as any).CELL === 'number' ? (window as any).CELL : 4;
    const wallThick = typeof (window as any).WALL_THICKNESS === 'number' ? (window as any).WALL_THICKNESS : 0.5;

    const grid     = generateMaze(cols, rows);
    const bossCell = findFarthestCell(grid, cols, rows);
    const deepCell = findSecondFarthestCell(grid, cols, rows, bossCell.r, bossCell.c);
    braidMaze(grid, cols, rows);
    resetExploration(grid, 'ステージ2 (2かい)');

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
      () => Math.random() < 0.7
        ? ((typeof (window as any).buildPineTreeProp === 'function') ? (window as any).buildPineTreeProp(0x28481f, 0x3a2a1c) : new THREE.Group())
        : ((typeof (window as any).buildLeafyTreeProp === 'function') ? (window as any).buildLeafyTreeProp(0x38621f, 0x4a3624) : new THREE.Group()),
      { density: 0.4, excludeCells: [{ r: 0, c: 0 }, { r: bossCell.r, c: bossCell.c }] });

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
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), [6, 7, 8]);
      spawned++;
    }

    spawnBossGate(cellToWorldX(bossCell.c), cellToWorldZ(bossCell.r));
    spawnChest(cellToWorldX(deepCell.c), cellToWorldZ(deepCell.r), false, 'stage2-f2-fixed-chest');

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
        spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage2-f2-chest-${r}-${c}`);
        break;
      }
    }

    const scene = (window as any).scene;
    for (let i = 0; i < 12; i++) {
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      if (typeof (window as any).makeTree === 'function') {
        const tree = (window as any).makeTree(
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

  if (typeof (window as any).showDialogueOnce === 'function' && typeof (window as any).STORY !== 'undefined' && (window as any).STORY.stage2FloorTwoMood) {
    if (typeof (window as any).scopedStoryTimeout === 'function') {
      (window as any).scopedStoryTimeout(() => (window as any).showDialogueOnce('seenStage2FloorTwoMood', (window as any).STORY.stage2FloorTwoMood), 400);
    }
  }
}
(window as any).setupStage2Floor2 = setupStage2Floor2;
