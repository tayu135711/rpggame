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
  captureUsesLeft = typeof window.MAX_CAPTURE_USES === 'number' ? window.MAX_CAPTURE_USES : 3;
  setRaftVisual(false);
  const bgmPaths = window.BGM_PATHS || {};
  setupStageVillage(2, {
    seed: STAGE2_VILLAGE_SEED,
    atmosphereFn: setForestAtmosphere,
    wallColor: 0x3a4a28,
    bgm: bgmPaths.village,
    enterDungeon: setupStage2Floor1,
    decorateFn: decorateStage2Village,
  });
}
window.setupStage2 = setupStage2;

/**
 * ステージ2の村エリアに村人NPCを配置する
 */
function decorateStage2Village(startX: number, startZ: number, half: number): void {
  if (typeof spawnVillagerNPC !== 'function') return;
  if (typeof window.getVillageDialogueLines === 'function') {
    spawnVillagerNPC(-3, -1, window.getVillageDialogueLines(2));
  }

  const storyFlags = window.storyFlags || {};
  const metSweetPotato = storyFlags.metSweetPotatoStage2;
  if (metSweetPotato) {
    if (typeof window.getStage2SweetPotatoLines === 'function') {
      spawnVillagerNPC(3, 1.5, window.getStage2SweetPotatoLines, 'スイートポテト');
    }
    return;
  }

  if (typeof window.showDialogueWithEntrance === 'function' && typeof window.STORY !== 'undefined') {
    if (typeof window.scopedStoryTimeout === 'function') {
      window.scopedStoryTimeout(() => {
        if (window.storyFlags && window.storyFlags.metSweetPotatoStage2) return;
        window.showDialogueWithEntrance('スイートポテト', window.STORY.stage2MeetSweetPotato, () => {
          if (window.storyFlags) window.storyFlags.metSweetPotatoStage2 = true;
          if (typeof window.consumables !== 'undefined' && typeof window.consumables.potion === 'number') {
            window.consumables.potion++;
          }
          if (typeof window.updateInventoryUI === 'function') window.updateInventoryUI();
          if (typeof window.saveGame === 'function') window.saveGame(false);
        });
      }, 900);
    }
  }
}

function setupStage2Floor1(): void {
  currentStageNo = 2;
  currentMapMode = 'stage';
  stage2Floor = 1;

  const bgmPaths = window.BGM_PATHS || {};
  if (typeof window.playBgm === 'function') window.playBgm(bgmPaths.stage2);
  withSeededRandom(STAGE2_F1_SEED, () => {
    clearStageObjects();
    applyStageMazeSize(2);
    setupMazeFloor();
    setForestAtmosphere();

    wallMat.color.setHex(0x3a4a28);
    mazeFloorMat.color.setHex(0x1d2514);

    const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 15;
    const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 15;
    const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;
    const wallThick = typeof window.WALL_THICKNESS === 'number' ? window.WALL_THICKNESS : 0.5;

    const grid      = generateMaze(cols, rows);
    const stairCell = findFarthestCell(grid, cols, rows);
    braidMaze(grid, cols, rows);
    resetExploration(grid, 'ステージ2 (1かい)');

    let stage2SwitchGateHandle: any = null;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cell = grid[r]![c]!;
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
        ? ((typeof window.buildPineTreeProp === 'function') ? window.buildPineTreeProp(0x3a6a2e, 0x4a3624) : new THREE.Group())
        : ((typeof window.buildLeafyTreeProp === 'function') ? window.buildLeafyTreeProp(0x4a8a3a, 0x5a4028) : new THREE.Group()),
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
    const player = window.player;
    if (player) {
      player.position.set(startX, 0, startZ);
      player.rotation.y = 0;
    }
    const fieldPartyModels: any[] = window.fieldPartyModels || [];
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
        spawnSwitchButton(cellToWorldX(c), cellToWorldZ(r), 'stage2-f1-switches', `stage2-f1-switch-${r}-${c}`);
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

    const scene = window.scene;
    for (let i = 0; i < 12; i++) {
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      if (typeof window.makeTree === 'function') {
        const tree = window.makeTree(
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
      spawnStageMonsterDialogues(2, grid, cols, rows, usedCells);
    }

    if (typeof window.showDialogueOnce === 'function') {
      window.showDialogueOnce('stage2-f1-switch-hint', [
        { name: '', text: '森のどこかに、光るボタンが3つ かくれているようだ。' },
        { name: '', text: '全部おすと、なにかが起こるかも……？' },
      ]);
    }
  });

  if (typeof window.showDialogueOnce === 'function' && typeof window.STORY !== 'undefined' && window.STORY.stage2FloorOneMood) {
    if (typeof window.scopedStoryTimeout === 'function') {
      window.scopedStoryTimeout(() => window.showDialogueOnce('seenStage2FloorOneMood', window.STORY.stage2FloorOneMood), 400);
    }
  }
}
window.setupStage2Floor1 = setupStage2Floor1;

/** ステージ2・2階 */
function setupStage2Floor2(): void {
  currentStageNo = 2;
  currentMapMode = 'stage';
  stage2Floor = 2;

  const bgmPaths = window.BGM_PATHS || {};
  if (typeof window.playBgm === 'function') window.playBgm(bgmPaths.stage2);
  withSeededRandom(STAGE2_F2_SEED, () => {
    clearStageObjects();
    applyStageMazeSize(2);
    setupMazeFloor();
    setForestAtmosphere();

    wallMat.color.setHex(0x24331a);
    mazeFloorMat.color.setHex(0x121a0d);

    const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 15;
    const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 15;
    const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;
    const wallThick = typeof window.WALL_THICKNESS === 'number' ? window.WALL_THICKNESS : 0.5;

    const grid     = generateMaze(cols, rows);
    const bossCell = findFarthestCell(grid, cols, rows);
    const deepCell = findSecondFarthestCell(grid, cols, rows, bossCell.r, bossCell.c);
    braidMaze(grid, cols, rows);
    resetExploration(grid, 'ステージ2 (2かい)');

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
      () => Math.random() < 0.7
        ? ((typeof window.buildPineTreeProp === 'function') ? window.buildPineTreeProp(0x28481f, 0x3a2a1c) : new THREE.Group())
        : ((typeof window.buildLeafyTreeProp === 'function') ? window.buildLeafyTreeProp(0x38621f, 0x4a3624) : new THREE.Group()),
      { density: 0.4, excludeCells: [{ r: 0, c: 0 }, { r: bossCell.r, c: bossCell.c }] });

    const startX = cellToWorldX(0), startZ = cellToWorldZ(0);
    const player = window.player;
    if (player) {
      player.position.set(startX, 0, startZ);
      player.rotation.y = 0;
    }
    const fieldPartyModels: any[] = window.fieldPartyModels || [];
    fieldPartyModels.forEach((m, i) => {
      m.position.set(startX, 0, startZ - 1.3 * (i + 1));
    });

    const usedCells = new Set([`0,0`, `${bossCell.r},${bossCell.c}`, `${deepCell.r},${deepCell.c}`]);

    // 2026/11/25 追加: 2階の「もち兵隊」は説明文だけで終わっていたため、
    // 入口から少し進んだ通路に実際のイベント敵として配置する。
    // 接触すると同じ見た目・名前の3体編成で戦闘になり、接触済みフラグを保存する。
    const storyFlags = window.storyFlags || {};
    if (!storyFlags.seenStage2MochiGuardBattle) {
      const distances = bfsDistances(grid, cols, rows, 0, 0);
      let guardCell: { r: number; c: number } | null = null;
      for (const targetDist of [2, 3, 1]) {
        for (let r = 0; r < rows && !guardCell; r++) {
          for (let c = 0; c < cols && !guardCell; c++) {
            if (distances[r]![c] !== targetDist) continue;
            const key = `${r},${c}`;
            if (!usedCells.has(key)) guardCell = { r, c };
          }
        }
        if (guardCell) break;
      }
      if (guardCell) {
        const key = `${guardCell.r},${guardCell.c}`;
        usedCells.add(key);
        spawnEnemy(cellToWorldX(guardCell.c), cellToWorldZ(guardCell.r), [6], {
          standGuard: true,
          displayName: 'もち兵隊',
          eventGroupSize: 3,
          eventStoryKey: 'seenStage2MochiGuardBattle',
        });
      }
    }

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

    const scene = window.scene;
    for (let i = 0; i < 12; i++) {
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      if (typeof window.makeTree === 'function') {
        const tree = window.makeTree(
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

  if (typeof window.showDialogueOnce === 'function' && typeof window.STORY !== 'undefined' && window.STORY.stage2FloorTwoMood) {
    if (typeof window.scopedStoryTimeout === 'function') {
      window.scopedStoryTimeout(() => window.showDialogueOnce('seenStage2FloorTwoMood', window.STORY.stage2FloorTwoMood), 400);
    }
  }
}
window.setupStage2Floor2 = setupStage2Floor2;
