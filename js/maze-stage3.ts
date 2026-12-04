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

/* 2026/09/03 追加: 既視感演出。操作には一切影響しない、探索中にふと湧く
   雰囲気テキストのみ。各フロアで1回だけ、入場から少し経ってから出す。 */
const STAGE3_DEJAVU_DELAY_MS = 18000;
let stage3DejavuShownF1 = false;
let stage3DejavuShownF2 = false;
let stage3DejavuTimerStart = 0;

/** ステージ3の入り口 (島から選ぶと、まず村マップから始まる) */
function setupStage3(): void {
  captureUsesLeft = typeof window.MAX_CAPTURE_USES === 'number' ? window.MAX_CAPTURE_USES : 3;
  setRaftVisual(false);
  const bgmPaths = window.BGM_PATHS || {};
  setupStageVillage(3, {
    seed: STAGE3_VILLAGE_SEED,
    atmosphereFn: setBeachAtmosphere,
    wallColor: 0xe8c878,
    bgm: bgmPaths.village,
    enterDungeon: setupStage3Floor1,
    decorateFn: decorateStage3Village,
  });
}
window.setupStage3 = setupStage3;

/**
 * ステージ3の村エリア専用の小物配置 (2026/08/13 追加)
 */
function decorateStage3Village(startX: number, startZ: number, half: number): void {
  if (typeof spawnVillagerNPC === 'function' && typeof window.getVillageDialogueLines === 'function') {
    spawnVillagerNPC(-3, -1, window.getVillageDialogueLines(3));
  }

  const scene = window.scene;
  const tableSpots = [
    { x: -3.6, z: 1.4,  color: 0xe85a5a },
    { x: 3.6,  z: 1.2,  color: 0xf0a03a },
    { x: 0,    z: -1.8, color: 0xf5d94a },
  ];
  tableSpots.forEach(spot => {
    const table = (typeof window.buildParasolTable === 'function') ? window.buildParasolTable(spot.color) : new THREE.Group();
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
    const bed = (typeof window.buildFlowerBed === 'function') ? window.buildFlowerBed(petalColors[i % petalColors.length]) : new THREE.Group();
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
  stage3DejavuTimerStart = Date.now();

  const bgmPaths = window.BGM_PATHS || {};
  if (typeof window.playBgm === 'function') window.playBgm(bgmPaths.stage3);
  withSeededRandom(STAGE3_F1_SEED, () => {
    clearStageObjects();
    setupMazeFloor();
    setBeachAtmosphere();

    wallMat.color.setHex(0xe8c878);
    mazeFloorMat.color.setHex(0x74643c);

    const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 15;
    const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 15;
    const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;
    const wallThick = typeof window.WALL_THICKNESS === 'number' ? window.WALL_THICKNESS : 0.5;

    const grid      = generateMaze(cols, rows);
    const stairCell = findFarthestCell(grid, cols, rows);
    braidMaze(grid, cols, rows);
    resetExploration(grid, 'ステージ3 (1かい)');

    // 赤・黄・緑の「色」を集めると、メイン進行とは別の隠しパーラーが開く。
    const fruitGateCol = Math.max(1, Math.floor(cols / 2));
    let fruitGateHandle: any = null;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cell = grid[r]![c]!;
        const cx   = cellToWorldX(c);
        const cz   = cellToWorldZ(r);
        if (cell.walls.N) {
          if (r === 0 && c === fruitGateCol) {
            fruitGateHandle = addRemovableWallSegment(cx, cz - cellConst / 2, cellConst, wallThick);
          } else {
            addWallSegment(cx, cz - cellConst / 2, cellConst, wallThick);
          }
        }
        if (cell.walls.S) addWallSegment(cx, cz + cellConst / 2, cellConst, wallThick);
        if (cell.walls.E) addWallSegment(cx + cellConst / 2, cz, wallThick, cellConst);
        if (cell.walls.W) addWallSegment(cx - cellConst / 2, cz, wallThick, cellConst);
      }
    }

    // 迷路の外側に、3色をそろえた時だけ入れる小さな隠しパーラーを作る。
    const secretX = cellToWorldX(fruitGateCol);
    const secretZ = cellToWorldZ(-1);
    addWallSegment(secretX, secretZ - cellConst / 2, cellConst, wallThick);
    addWallSegment(secretX - cellConst / 2, secretZ, wallThick, cellConst);
    addWallSegment(secretX + cellConst / 2, secretZ, wallThick, cellConst);
    spawnChest(secretX, secretZ, true, 'stage3-f1-fruit-parlor');
    registerSwitchGate(fruitGateHandle, 'stage3-f1-fruit-colors', 3);

    scatterMazeDecorations(grid, cols, rows,
      () => Math.random() < 0.6
        ? ((typeof window.buildBerryBushProp === 'function') ? window.buildBerryBushProp(0x5a7a2a, 0xffa83a) : new THREE.Group())
        : ((typeof window.buildLeafyTreeProp === 'function') ? window.buildLeafyTreeProp(0x8fbf4a, 0x8a5a2e) : new THREE.Group()),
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

    const chestUsed = new Set([`0,0`, `${stairCell.r},${stairCell.c}`, `-1,${fruitGateCol}`]);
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
      let buttonSpawned = 0, buttonGuard = 0;
      while (buttonSpawned < 3 && buttonGuard < 500) {
        buttonGuard++;
        const r = Math.floor(Math.random() * rows);
        const c = Math.floor(Math.random() * cols);
        const key = `${r},${c}`;
        if (chestUsed.has(key) || (r === 0 && c === fruitGateCol)) continue;
        chestUsed.add(key);
        const fruitColors = [0xe84f5b, 0xf6bd3d, 0x62c76a];
        spawnSwitchButton(cellToWorldX(c), cellToWorldZ(r), 'stage3-f1-fruit-colors', `stage3-f1-fruit-color-${buttonSpawned}-${r}-${c}`, fruitColors[buttonSpawned]);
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
        spawnCorridorEntrance(cellToWorldX(c), cellToWorldZ(r), 3);
        break;
      }
    }

    const scene = window.scene;
    for (let i = 0; i < 12; i++) {
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      if (typeof window.makePalmTree === 'function') {
        const tree = window.makePalmTree(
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

    // 2026/11/09 追加: 迷宮内モンスター会話イベント
    if (typeof spawnStageMonsterDialogues === 'function') {
      spawnStageMonsterDialogues(3, grid, cols, rows, usedCells);
    }

    // 2026/12/03 追加(df): 迷宮のトレーナーNPC(1階に1人)
    if (typeof spawnStageTrainers === 'function') {
      spawnStageTrainers(3, 1, grid, cols, rows, usedCells);
    }

    // 2026/12/03 追加(dm): 隠し部屋（ひび割れた壁の後ろの小さな部屋）
    if (typeof spawnHiddenRoomForGridStage === 'function') spawnHiddenRoomForGridStage(3, 0);
  });

  if (typeof window.showDialogueOnce === 'function' && typeof window.STORY !== 'undefined' && window.STORY.stage3FloorOneMood) {
    if (typeof window.scopedStoryTimeout === 'function') {
      window.scopedStoryTimeout(() => window.showDialogueOnce('seenStage3FloorOneMood', window.STORY.stage3FloorOneMood), 400);
    }
  }
}
window.setupStage3Floor1 = setupStage3Floor1;

/** ステージ3・2階 */
function setupStage3Floor2(): void {
  currentStageNo = 3;
  currentMapMode = 'stage';
  stage3Floor = 2;
  stage3DejavuTimerStart = Date.now();

  const bgmPaths = window.BGM_PATHS || {};
  if (typeof window.playBgm === 'function') window.playBgm(bgmPaths.stage3);
  withSeededRandom(STAGE3_F2_SEED, () => {
    clearStageObjects();
    setupMazeFloor();
    setBeachAtmosphere();

    wallMat.color.setHex(0xd89a4a);
    mazeFloorMat.color.setHex(0x6c4d25);

    const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 15;
    const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 15;
    const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;
    const wallThick = typeof window.WALL_THICKNESS === 'number' ? window.WALL_THICKNESS : 0.5;

    const grid     = generateMaze(cols, rows);
    const bossCell = findFarthestCell(grid, cols, rows);
    const deepCell = findSecondFarthestCell(grid, cols, rows, bossCell.r, bossCell.c);
    braidMaze(grid, cols, rows);
    resetExploration(grid, 'ステージ3 (2かい)');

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
      () => Math.random() < 0.6
        ? ((typeof window.buildBerryBushProp === 'function') ? window.buildBerryBushProp(0x5a7a2a, 0xffa83a) : new THREE.Group())
        : ((typeof window.buildLeafyTreeProp === 'function') ? window.buildLeafyTreeProp(0x8fbf4a, 0x8a5a2e) : new THREE.Group()),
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

    const scene = window.scene;
    for (let i = 0; i < 12; i++) {
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      if (typeof window.makePalmTree === 'function') {
        const tree = window.makePalmTree(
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

    // 2026/11/09 追加: 迷宮内モンスター会話イベント
    if (typeof spawnStageMonsterDialogues === 'function') {
      spawnStageMonsterDialogues(3, grid, cols, rows, usedCells);
    }

    // 2026/12/03 追加(df): 迷宮のトレーナーNPC(2階に1人)
    if (typeof spawnStageTrainers === 'function') {
      spawnStageTrainers(3, 2, grid, cols, rows, usedCells);
    }
  });

  if (typeof window.showDialogueOnce === 'function' && typeof window.STORY !== 'undefined' && window.STORY.stage3FloorTwoMood) {
    if (typeof window.scopedStoryTimeout === 'function') {
      window.scopedStoryTimeout(() => window.showDialogueOnce('seenStage3FloorTwoMood', window.STORY.stage3FloorTwoMood), 400);
    }
  }
}
window.setupStage3Floor2 = setupStage3Floor2;

/** 2026/09/03 追加: ステージ3の既視感演出(毎フレーム呼び出す)。各フロアで1回だけ、
 * 入場からしばらく経ってからトーストを出す。操作・進行への影響は一切無い。 */
function updateStage3Dejavu(): void {
  if (typeof currentStageNo === 'undefined' || currentStageNo !== 3 || currentMapMode !== 'stage') return;
  if (typeof window.dialogueOpen !== 'undefined' && window.dialogueOpen) return;
  if (window.battleState) return;

  const already = stage3Floor === 1 ? stage3DejavuShownF1 : stage3DejavuShownF2;
  if (already) return;
  if (Date.now() - stage3DejavuTimerStart < STAGE3_DEJAVU_DELAY_MS) return;

  if (stage3Floor === 1) stage3DejavuShownF1 = true;
  else stage3DejavuShownF2 = true;

  if (typeof window.showToast === 'function') {
    window.showToast(stage3Floor === 1
      ? '（……あれ？ この曲がり角、さっきも見た気がする）'
      : '（誰かに 名前を呼ばれたような……気のせい、かな）');
  }
}
window.updateStage3Dejavu = updateStage3Dejavu;
