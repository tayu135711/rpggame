/* =========================================================
   maze-stage1.js — ステージ1: ケーキのしま
   (旧 maze.js を分割 / 2026/08/03 リファクタ)
   依存: maze-render.js, maze-generate.js
========================================================= */

/* ---------------------------------------------------------
   ステージ1: ケーキのしま (2026/07/25 修正: 1階/2階の2フロア構成に)
   同じseedで毎回同じレイアウトになるので、宝箱の位置を「奥に固定」できる。
--------------------------------------------------------- */
const STAGE1_VILLAGE_SEED: number = 190400;
const STAGE1_F1_SEED: number = 190401;
const STAGE1_F2_SEED: number = 190402;
let   stage1Floor: number     = 1;

function setStage1Guide(text: string): void {
  const el = document.getElementById('stage-guide-hint');
  if (!el) return;
  el.textContent = text;
  el.style.display = 'block';
}

/** ステージ1の入り口 (島から選ぶと、まず村マップから始まる) */
function setupStage1(): void {
  captureUsesLeft = typeof (window as any).MAX_CAPTURE_USES === 'number' ? (window as any).MAX_CAPTURE_USES : 3;
  setRaftVisual(false);
  const bgmPaths = (window as any).BGM_PATHS || {};
  setupStageVillage(1, {
    seed: STAGE1_VILLAGE_SEED,
    atmosphereFn: setDungeonAtmosphere,
    wallColor: 0x8a7863,
    bgm: bgmPaths.village,
    enterDungeon: setupStage1Floor1,
    decorateFn: decorateStage1Village,
  });
  setStage1Guide('ステージ1：まずは 奥のゲートへ');
  if (typeof (window as any).showDialogueOnce === 'function' && typeof (window as any).STORY !== 'undefined' && (window as any).STORY.stage1VillageTutorial) {
    if (typeof (window as any).scopedStoryTimeout === 'function') {
      (window as any).scopedStoryTimeout(() => (window as any).showDialogueOnce('seenStage1VillageTutorial', (window as any).STORY.stage1VillageTutorial), 400);
    }
  }
}
(window as any).setupStage1 = setupStage1;

/**
 * ステージ1の村エリアに村人NPC(村の老人)を配置する
 */
function decorateStage1Village(startX: number, startZ: number, half: number): void {
  if (typeof spawnVillagerNPC === 'function' && typeof (window as any).getVillageDialogueLines === 'function') {
    spawnVillagerNPC(-3, -1, (window as any).getVillageDialogueLines(1));
  }
}

function setupStage1Floor1(): void {
  currentStageNo = 1;
  currentMapMode = 'stage';
  stage1Floor = 1;
  setStage1Guide('1かい：敵と戦いながら 2かいへの階段を探そう');

  const bgmPaths = (window as any).BGM_PATHS || {};
  if (typeof (window as any).playBgm === 'function') (window as any).playBgm(bgmPaths.stage1);
  withSeededRandom(STAGE1_F1_SEED, () => {
    clearStageObjects();
    setupMazeFloor();
    setDungeonAtmosphere();

    wallMat.color.setHex(0x8a7863);
    mazeFloorMat.color.setHex(0x453c32);

    const cols = typeof (window as any).MAZE_COLS === 'number' ? (window as any).MAZE_COLS : 15;
    const rows = typeof (window as any).MAZE_ROWS === 'number' ? (window as any).MAZE_ROWS : 15;
    const cellConst = typeof (window as any).CELL === 'number' ? (window as any).CELL : 4;
    const wallThick = typeof (window as any).WALL_THICKNESS === 'number' ? (window as any).WALL_THICKNESS : 0.5;

    const grid      = generateMaze(cols, rows);
    const stairCell = findFarthestCell(grid, cols, rows);
    braidMaze(grid, cols, rows);
    resetExploration(grid, 'ステージ1 (1かい)');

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
      () => Math.random() < 0.55
        ? ((typeof (window as any).buildBerryBushProp === 'function') ? (window as any).buildBerryBushProp(0x6a5a34, 0xff8fa8) : new THREE.Group())
        : ((typeof (window as any).buildRockClusterProp === 'function') ? (window as any).buildRockClusterProp(0xc9a878) : new THREE.Group()),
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

    const startDist = bfsDistances(grid, cols, rows, 0, 0);
    let firstEnemyCell: { r: number; c: number } | null = null;
    for (const targetDist of [2, 3, 1]) {
      for (let r = 0; r < rows && !firstEnemyCell; r++) {
        for (let c = 0; c < cols && !firstEnemyCell; c++) {
          if (r === stairCell.r && c === stairCell.c) continue;
          if (startDist[r][c] === targetDist) firstEnemyCell = { r, c };
        }
      }
      if (firstEnemyCell) break;
    }
    const usedCells = new Set([`0,0`, `${stairCell.r},${stairCell.c}`]);
    if (firstEnemyCell) {
      usedCells.add(`${firstEnemyCell.r},${firstEnemyCell.c}`);
      spawnEnemy(cellToWorldX(firstEnemyCell.c), cellToWorldZ(firstEnemyCell.r), [0]);
      const tutorialEnemy = enemies[enemies.length - 1];
      if (tutorialEnemy) {
        tutorialEnemy.isTutorialEnemy = true;
        tutorialEnemy.maxHp = Math.round(tutorialEnemy.maxHp * 2.2);
        tutorialEnemy.hp = tutorialEnemy.maxHp;
      }
    }

    let spawned = 0, guard = 0;
    const remainingEnemyCount = firstEnemyCell ? 5 : 6;
    while (spawned < remainingEnemyCount && guard < 500) {
      guard++;
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      const key = `${r},${c}`;
      if (usedCells.has(key)) continue;
      usedCells.add(key);
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), [0, 2]);
      spawned++;
    }

    spawnBossGate(cellToWorldX(stairCell.c), cellToWorldZ(stairCell.r), {
      kind: 'stairs',
      label: '2かいへ すすみますか？',
      desc:  'ケーキのしま 2かいへの かいだんだ',
      nextAction: () => setupStage1Floor2(),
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
      spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage1-f1-chest-${r}-${c}`);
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
        placeHiddenStageSecret(cellToWorldX(c), cellToWorldZ(r), { kind: 'enemy', allowedIndices: [0, 2] });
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
        spawnCorridorEntrance(cellToWorldX(c), cellToWorldZ(r), 1);
        break;
      }
    }

    const scene = (window as any).scene;
    for (let i = 0; i < 10; i++) {
      const r    = Math.floor(Math.random() * rows);
      const c    = Math.floor(Math.random() * cols);
      if (typeof (window as any).makeRock === 'function') {
        const rock = (window as any).makeRock(
          cellToWorldX(c) + (Math.random() - 0.5) * 1.5,
          cellToWorldZ(r) + (Math.random() - 0.5) * 1.5
        );
        rock.scale.setScalar(0.6);
        if (scene) scene.add(rock);
        stageDecorations.push(rock);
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

  if (typeof (window as any).showDialogueOnce === 'function' && typeof (window as any).STORY !== 'undefined' && (window as any).STORY.stage1FloorOneSmell) {
    if (typeof (window as any).scopedStoryTimeout === 'function') {
      (window as any).scopedStoryTimeout(() => (window as any).showDialogueOnce('seenStage1FloorOneSmell', (window as any).STORY.stage1FloorOneSmell), 400);
    }
  }
}
(window as any).setupStage1Floor1 = setupStage1Floor1;

/** ステージ1・2階 */
function setupStage1Floor2(): void {
  currentStageNo = 1;
  currentMapMode = 'stage';
  stage1Floor = 2;
  setStage1Guide('2かい：回復しながら 奥のボスの間を目指そう');

  const bgmPaths = (window as any).BGM_PATHS || {};
  if (typeof (window as any).playBgm === 'function') (window as any).playBgm(bgmPaths.stage1);
  withSeededRandom(STAGE1_F2_SEED, () => {
    clearStageObjects();
    setupMazeFloor();
    setDungeonAtmosphere();

    wallMat.color.setHex(0x6a5648);
    mazeFloorMat.color.setHex(0x352b24);

    const cols = typeof (window as any).MAZE_COLS === 'number' ? (window as any).MAZE_COLS : 15;
    const rows = typeof (window as any).MAZE_ROWS === 'number' ? (window as any).MAZE_ROWS : 15;
    const cellConst = typeof (window as any).CELL === 'number' ? (window as any).CELL : 4;
    const wallThick = typeof (window as any).WALL_THICKNESS === 'number' ? (window as any).WALL_THICKNESS : 0.5;

    const grid     = generateMaze(cols, rows);
    const bossCell = findFarthestCell(grid, cols, rows);
    const deepCell = findSecondFarthestCell(grid, cols, rows, bossCell.r, bossCell.c);
    braidMaze(grid, cols, rows);
    resetExploration(grid, 'ステージ1 (2かい)');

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
      () => Math.random() < 0.55
        ? ((typeof (window as any).buildBerryBushProp === 'function') ? (window as any).buildBerryBushProp(0x6a5a34, 0xff8fa8) : new THREE.Group())
        : ((typeof (window as any).buildRockClusterProp === 'function') ? (window as any).buildRockClusterProp(0xc9a878) : new THREE.Group()),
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
    while (spawned < 8 && guard < 500) {
      guard++;
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      const key = `${r},${c}`;
      if (usedCells.has(key)) continue;
      usedCells.add(key);
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), [0, 2, 4]);
      spawned++;
    }

    spawnBossGate(cellToWorldX(bossCell.c), cellToWorldZ(bossCell.r));
    spawnChest(cellToWorldX(deepCell.c), cellToWorldZ(deepCell.r), false, 'stage1-f2-fixed-chest');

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
        spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage1-f2-chest-${r}-${c}`);
        break;
      }
    }

    const scene = (window as any).scene;
    for (let i = 0; i < 10; i++) {
      const r    = Math.floor(Math.random() * rows);
      const c    = Math.floor(Math.random() * cols);
      if (typeof (window as any).makeRock === 'function') {
        const rock = (window as any).makeRock(
          cellToWorldX(c) + (Math.random() - 0.5) * 1.5,
          cellToWorldZ(r) + (Math.random() - 0.5) * 1.5
        );
        rock.scale.setScalar(0.6);
        if (scene) scene.add(rock);
        stageDecorations.push(rock);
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

  if (typeof (window as any).showDialogueOnce === 'function' && typeof (window as any).STORY !== 'undefined' && (window as any).STORY.stage1FloorTwoSmell) {
    if (typeof (window as any).scopedStoryTimeout === 'function') {
      (window as any).scopedStoryTimeout(() => (window as any).showDialogueOnce('seenStage1FloorTwoSmell', (window as any).STORY.stage1FloorTwoSmell), 400);
    }
  }
}
(window as any).setupStage1Floor2 = setupStage1Floor2;
