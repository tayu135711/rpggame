/* =========================================================
   maze-stage5.js — ステージ5: 海の精霊の修行の場
   (旧 maze.js を分割 / 2026/08/03 リファクタ)
   依存: maze-render.js, maze-generate.js
========================================================= */

/* ---------------------------------------------------------
   ステージ5: 海の精霊の修行の場 (2026/07/28 追加)
--------------------------------------------------------- */
const STAGE5_VILLAGE_SEED: number = 570400;
const STAGE5_F1_SEED: number = 570401;
const STAGE5_F2_SEED: number = 570402;
let   stage5Floor: number     = 1;

// 2026/12/07 変更(ステージ5の敵刷新): 旧出現は水しぶきの分身(16)1種だけだったため、
// 海と精霊の修行の場に合う既存種族を加えた。水しぶきの分身は目玉として重み3倍
// (出現率37.5%)、ほかは各12.5%。平均は HP79.4/攻撃14.75 で旧(80/15)とほぼ同じ帯。
// 種族の中身は STAGE_MOB_TYPE_IDX[5] とそろえる(増援・トレーナー・隠し部屋の守りも同じ顔ぶれ)。
const STAGE5_ENEMY_POOL: number[] = [16, 16, 16, 12, 14, 18, 22, 10];

function setupStage5(): void {
  captureUsesLeft = typeof window.MAX_CAPTURE_USES === 'number' ? window.MAX_CAPTURE_USES : 3;
  setRaftVisual(false);
  const bgmPaths = window.BGM_PATHS || {};
  setupStageVillage(5, {
    seed: STAGE5_VILLAGE_SEED,
    atmosphereFn: setSpiritAtmosphere,
    // 2026/09/28 修正: 「ステージがまぶしい」報告を受けて、ほぼ白に近かった壁色を少し濃くした
    wallColor: 0xa3c9d8,
    bgm: bgmPaths.village,
    withHouse: false,
    enterDungeon: setupStage5Floor1,
    decorateFn: decorateStage5Village,
  });
  if (typeof window.showDialogueOnce === 'function' && typeof window.STORY !== 'undefined' && window.STORY.stage5Intro) {
    if (typeof window.scopedStoryTimeout === 'function') {
      window.scopedStoryTimeout(() => window.showDialogueOnce('stage5-intro', window.STORY.stage5Intro), 350);
    }
  }
}
window.setupStage5 = setupStage5;

/**
 * ステージ5の村エリア専用の小物配置
 */
function decorateStage5Village(startX: number, startZ: number, half: number): void {
  if (typeof spawnVillagerNPC === 'function' && typeof window.getVillageDialogueLines === 'function') {
    spawnVillagerNPC(-3, -1, window.getVillageDialogueLines(5));
  }

  const scene = window.scene;
  const benchSpots = [
    { x: -3.6, z: 2.4 },
    { x: 3.6,  z: -2.0 },
  ];
  benchSpots.forEach(spot => {
    const bench = (typeof window.buildBench === 'function') ? window.buildBench() : new THREE.Group();
    bench.position.set(spot.x, 0, spot.z);
    bench.rotation.y = Math.random() * Math.PI * 2;
    if (scene) scene.add(bench);
    stageDecorations.push(bench);
    obstacles.push({ x: spot.x, z: spot.z, r: 0.6 });
  });

  const lampSpots = [
    { x: -4.4, z: -2.6 },
    { x: 4.4,  z: 2.8 },
  ];
  lampSpots.forEach(spot => {
    const lamp = (typeof window.buildLamppost === 'function') ? window.buildLamppost() : new THREE.Group();
    lamp.position.set(spot.x, 0, spot.z);
    if (scene) scene.add(lamp);
    stageDecorations.push(lamp);
    obstacles.push({ x: spot.x, z: spot.z, r: 0.3 });
  });
}

function setupStage5Floor1(): void {
  currentStageNo = 5;
  currentMapMode = 'stage';
  stage5Floor = 1;

  if (typeof window.playBgm === 'function' && typeof window.getStageBgm === 'function') {
    window.playBgm(window.getStageBgm(5));
  }
  withSeededRandom(STAGE5_F1_SEED, () => {
    clearStageObjects();
    setupMazeFloor();
    setSpiritAtmosphere();

    // 2026/09/28 修正: 「ステージがまぶしい」報告を受けて、ほぼ白に近かった壁色を少し濃くした
    wallMat.color.setHex(0xa3c9d8);
    mazeFloorMat.color.setHex(0x687478);

    const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 15;
    const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 15;
    const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;
    const wallThick = typeof window.WALL_THICKNESS === 'number' ? window.WALL_THICKNESS : 0.5;

    const grid      = generateMaze(cols, rows);
    const stairCell = findFarthestCell(grid, cols, rows);
    braidMaze(grid, cols, rows);
    resetExploration(grid, 'ステージ5 (1かい)');

    // 精霊の光を2つ集める寄り道。階段へ向かう本線は塞がない。
    const spiritGateCol = Math.max(1, Math.floor(cols * 0.65));
    let spiritGateHandle: any = null;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cell = grid[r]![c]!;
        const cx   = cellToWorldX(c);
        const cz   = cellToWorldZ(r);
        if (cell.walls.N) {
          if (r === 0 && c === spiritGateCol) {
            spiritGateHandle = addRemovableWallSegment(cx, cz - cellConst / 2, cellConst, wallThick);
          } else {
            addWallSegment(cx, cz - cellConst / 2, cellConst, wallThick);
          }
        }
        if (cell.walls.S) addWallSegment(cx, cz + cellConst / 2, cellConst, wallThick);
        if (cell.walls.E) addWallSegment(cx + cellConst / 2, cz, wallThick, cellConst);
        if (cell.walls.W) addWallSegment(cx - cellConst / 2, cz, wallThick, cellConst);
      }
    }

    const spiritRoomX = cellToWorldX(spiritGateCol);
    const spiritRoomZ = cellToWorldZ(-1);
    addWallSegment(spiritRoomX, spiritRoomZ - cellConst / 2, cellConst, wallThick);
    addWallSegment(spiritRoomX - cellConst / 2, spiritRoomZ, wallThick, cellConst);
    addWallSegment(spiritRoomX + cellConst / 2, spiritRoomZ, wallThick, cellConst);
    spawnChest(spiritRoomX, spiritRoomZ, true, 'stage5-f1-spirit-sanctuary');
    registerSwitchGate(spiritGateHandle, 'stage5-f1-spirit-light', 2);

    scatterMazeDecorations(grid, cols, rows,
      () => Math.random() < 0.5
        ? ((typeof window.buildLeafyTreeProp === 'function') ? window.buildLeafyTreeProp(0xbfe0e8, 0xd8e8ec) : new THREE.Group())
        : ((typeof window.buildRockClusterProp === 'function') ? window.buildRockClusterProp(0x9fc4d4) : new THREE.Group()),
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
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), STAGE5_ENEMY_POOL);
      spawned++;
    }

    spawnBossGate(cellToWorldX(stairCell.c), cellToWorldZ(stairCell.r), {
      kind: 'stairs',
      label: '2かいへ すすみますか？',
      desc:  '海の精霊の修行の場 2かいへの かいだんだ',
      nextAction: () => setupStage5Floor2(),
    });

    const chestUsed = new Set([`0,0`, `${stairCell.r},${stairCell.c}`, `-1,${spiritGateCol}`]);
    let chestSpawned = 0, chestGuard = 0;
    while (chestSpawned < 2 && chestGuard < 500) {
      chestGuard++;
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      const key = `${r},${c}`;
      if (chestUsed.has(key)) continue;
      chestUsed.add(key);
      spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage5-f1-chest-${r}-${c}`);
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
        placeHiddenStageSecret(cellToWorldX(c), cellToWorldZ(r), { kind: 'chest', id: `stage5-f1-secret-${r}-${c}` });
        break;
      }
    }

    {
      let lightCount = 0, lightGuard = 0;
      while (lightCount < 2 && lightGuard < 500) {
        lightGuard++;
        const r = Math.floor(Math.random() * rows);
        const c = Math.floor(Math.random() * cols);
        const key = `${r},${c}`;
        if (chestUsed.has(key) || (r === 0 && c === spiritGateCol)) continue;
        chestUsed.add(key);
        const lightColors = [0x8de8ff, 0xd9a7ff];
        spawnSwitchButton(cellToWorldX(c), cellToWorldZ(r), 'stage5-f1-spirit-light', `stage5-f1-spirit-light-${lightCount}-${r}-${c}`, lightColors[lightCount]);
        lightCount++;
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
        spawnCorridorEntrance(cellToWorldX(c), cellToWorldZ(r), 5);
        break;
      }
    }

    const scene = window.scene;
    for (let i = 0; i < 12; i++) {
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      if (typeof window.makeReefRock === 'function') {
        const tree = window.makeReefRock(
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
      spawnStageMonsterDialogues(5, grid, cols, rows, usedCells);
    }

    // 2026/12/03 追加(df): 迷宮のトレーナーNPC(1階に1人)
    if (typeof spawnStageTrainers === 'function') {
      spawnStageTrainers(5, 1, grid, cols, rows, usedCells);
    }

    // 2026/12/03 追加(dm): 隠し部屋（ひび割れた壁の後ろの小さな部屋）
    if (typeof spawnHiddenRoomForGridStage === 'function') spawnHiddenRoomForGridStage(5, 0);
  });
}
window.setupStage5Floor1 = setupStage5Floor1;

/** ステージ5・2階 */
function setupStage5Floor2(): void {
  currentStageNo = 5;
  currentMapMode = 'stage';
  stage5Floor = 2;

  if (typeof window.playBgm === 'function' && typeof window.getStageBgm === 'function') {
    window.playBgm(window.getStageBgm(5));
  }
  withSeededRandom(STAGE5_F2_SEED, () => {
    clearStageObjects();
    setupMazeFloor();
    setSpiritAtmosphere();

    // 2026/09/28 修正: 「ステージがまぶしい」報告を受けて、ほぼ白に近かった壁色を少し濃くした
    wallMat.color.setHex(0x82b8cc);
    mazeFloorMat.color.setHex(0x546c74);

    const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 15;
    const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 15;
    const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;
    const wallThick = typeof window.WALL_THICKNESS === 'number' ? window.WALL_THICKNESS : 0.5;

    const grid     = generateMaze(cols, rows);
    const bossCell = findFarthestCell(grid, cols, rows);
    const deepCell = findSecondFarthestCell(grid, cols, rows, bossCell.r, bossCell.c);
    braidMaze(grid, cols, rows);
    resetExploration(grid, 'ステージ5 (2かい)');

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
      () => Math.random() < 0.5
        ? ((typeof window.buildLeafyTreeProp === 'function') ? window.buildLeafyTreeProp(0xbfe0e8, 0xd8e8ec) : new THREE.Group())
        : ((typeof window.buildRockClusterProp === 'function') ? window.buildRockClusterProp(0x9fc4d4) : new THREE.Group()),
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
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), STAGE5_ENEMY_POOL);
      spawned++;
    }

    spawnBossGate(cellToWorldX(bossCell.c), cellToWorldZ(bossCell.r));
    spawnChest(cellToWorldX(deepCell.c), cellToWorldZ(deepCell.r), false, 'stage5-f2-fixed-chest');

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
        spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage5-f2-chest-${r}-${c}`);
        break;
      }
    }

    const scene = window.scene;
    for (let i = 0; i < 12; i++) {
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      if (typeof window.makeReefRock === 'function') {
        const tree = window.makeReefRock(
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
      spawnStageMonsterDialogues(5, grid, cols, rows, usedCells);
    }

    // 2026/12/03 追加(df): 迷宮のトレーナーNPC(2階に1人)
    if (typeof spawnStageTrainers === 'function') {
      spawnStageTrainers(5, 2, grid, cols, rows, usedCells);
    }
  });
}
window.setupStage5Floor2 = setupStage5Floor2;

/**
 * プレイヤーと敵の直線上に壁が存在しないか判定する (視界判定)
 */
function isLineOfSightClear(x1: number, z1: number, x2: number, z2: number): boolean {
  for (const w of mazeWallColliders) {
    if (lineIntersectsAABB(x1, z1, x2, z2, w.minX, w.maxX, w.minZ, w.maxZ)) {
      return false;
    }
  }
  return true;
}

/** 簡易的な線分と矩形(AABB)の交差判定 */
function lineIntersectsAABB(x1: number, z1: number, x2: number, z2: number, minX: number, maxX: number, minZ: number, maxZ: number): boolean {
  let tMin = 0.0;
  let tMax = 1.0;
  
  const dx = x2 - x1;
  const dz = z2 - z1;
  
  if (Math.abs(dx) < 0.000001) {
    if (x1 < minX || x1 > maxX) return false;
  } else {
    const invDX = 1.0 / dx;
    let t1 = (minX - x1) * invDX;
    let t2 = (maxX - x1) * invDX;
    if (t1 > t2) { const temp = t1; t1 = t2; t2 = temp; }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }
  
  if (Math.abs(dz) < 0.000001) {
    if (z1 < minZ || z1 > maxZ) return false;
  } else {
    const invDZ = 1.0 / dz;
    let t1 = (minZ - z1) * invDZ;
    let t2 = (maxZ - z1) * invDZ;
    if (t1 > t2) { const temp = t1; t1 = t2; t2 = temp; }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }
  
  return true;
}
