/* =========================================================
   maze-stage8.js — ステージ8: パン屋さんの島
   (2026/08/06 新規追加)
   依存: maze-render.js, maze-generate.js
   テーマ: パン。きつね色〜黄金色主体の、これまでにない
   あたたかい配色でシリーズにアクセントをつける。
========================================================= */

/* ---------------------------------------------------------
   ステージ8: パン屋さんの島
   雑魚はパン料理系5種、ボスは「大あくびフランスパン将軍」。
--------------------------------------------------------- */
const STAGE8_VILLAGE_SEED: number = 880400;
const STAGE8_F1_SEED: number = 880401;
const STAGE8_F2_SEED: number = 880402;
let   stage8Floor: number     = 1;

/** 2026/09/03 追加: ステージ8ボス部屋のステルス警告用。ボスゲートの座標を控えておき、
 * 毎フレーム距離をチェックして「そっと近づこう」の警告テキストを2段階で出す。
 * 実際の戦闘トリガーは既存のボスゲート(確認ダイアログ)のままで、ここでは
 * テキスト表示のみを行う(共有の敵AI/追跡ロジックには一切手を入れない)。 */
let stage8GuardGateX: number | null = null;
let stage8GuardGateZ: number | null = null;
let stage8GuardHintTier: number = 0; // 0:圏外 1:注意 2:危険

/** 焼きたてパンのあたたかい香りがただよう、きつね色主体のやわらかい雰囲気に切り替える */
function setBakeryAtmosphere(): void {
  const scene = window.scene;
  const hemi = window.hemi;
  const sun = window.sun;
  if (scene) {
    scene.background.setHex(0x3a2612);
    if (scene.fog) {
      scene.fog.color.setHex(0x4a3418);
      scene.fog.near = 8;
      scene.fog.far  = 28;
    }
  }
  if (hemi) hemi.intensity = 0.8;
  if (sun) sun.intensity  = 0.45; // 旧: hemi 0.8 / sun 0.5
}
window.setBakeryAtmosphere = setBakeryAtmosphere;

/** ステージ8の入り口 (島から選ぶと、まず村マップから始まる) */
function setupStage8(): void {
  captureUsesLeft = typeof window.MAX_CAPTURE_USES === 'number' ? window.MAX_CAPTURE_USES : 3;
  setRaftVisual(false);
  if (typeof resetStage8GuardHint === 'function') resetStage8GuardHint();
  const bgmPaths = window.BGM_PATHS || {};
  setupStageVillage(8, {
    seed: STAGE8_VILLAGE_SEED,
    atmosphereFn: setBakeryAtmosphere,
    wallColor: 0xa87840,
    bgm: bgmPaths.village,
    enterDungeon: setupStage8Floor1,
    decorateFn: decorateStage8Village,
  });
}
window.setupStage8 = setupStage8;

/**
 * ステージ8の村エリア専用の小物配置
 */
function decorateStage8Village(startX: number, startZ: number, half: number): void {
  if (typeof spawnVillagerNPC === 'function' && typeof window.getVillageDialogueLines === 'function') {
    spawnVillagerNPC(-3, -1, window.getVillageDialogueLines(8));
  }

  const scene = window.scene;
  const breadSpots = [
    { x: -3.6, z: 1.8 },
    { x: 3.6,  z: -1.6 },
  ];
  breadSpots.forEach(spot => {
    const basket = (typeof window.buildBreadBasketDecor === 'function') ? window.buildBreadBasketDecor(spot.x, spot.z) : new THREE.Group();
    if (scene) scene.add(basket);
    stageDecorations.push(basket);
    obstacles.push({ x: spot.x, z: spot.z, r: 0.7 });
  });

  const sackSpots = [
    { x: -4.4, z: -2.4 },
    { x: 4.4,  z: 2.6 },
  ];
  sackSpots.forEach(spot => {
    const sack = (typeof window.buildFlourSackDecor === 'function') ? window.buildFlourSackDecor(spot.x, spot.z) : new THREE.Group();
    if (scene) scene.add(sack);
    stageDecorations.push(sack);
    obstacles.push({ x: spot.x, z: spot.z, r: 0.6 });
  });
}

function setupStage8Floor1(): void {
  currentStageNo = 8;
  currentMapMode = 'stage';
  stage8Floor = 1;
  if (typeof resetStage8GuardHint === 'function') resetStage8GuardHint();

  if (typeof window.playBgm === 'function' && typeof window.getStageBgm === 'function') {
    window.playBgm(window.getStageBgm(8));
  }
  withSeededRandom(STAGE8_F1_SEED, () => {
    clearStageObjects();
    setupMazeFloor();
    setBakeryAtmosphere();

    wallMat.color.setHex(0xa87840);
    mazeFloorMat.color.setHex(0x543c20);

    const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 15;
    const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 15;
    const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;
    const wallThick = typeof window.WALL_THICKNESS === 'number' ? window.WALL_THICKNESS : 0.5;

    const grid      = generateMaze(cols, rows);
    const stairCell = findFarthestCell(grid, cols, rows);
    braidMaze(grid, cols, rows);
    resetExploration(grid, 'ステージ8 (1かい)');
    const ledger = beginMazePlacement(grid, cols, rows, stairCell);

    buildMazeWallsFromGrid(grid, cols, rows);

    // 2026/12/03 追加(dm): 隠し部屋（ひび割れた壁の後ろの小さな部屋）
    if (typeof spawnHiddenRoomForGridStage === 'function') spawnHiddenRoomForGridStage(8, 0);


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
    const chestUsed = new Set([`0,0`, `${stairCell.r},${stairCell.c}`]);

    // 2026/12/03 追加(df): 迷宮のトレーナーNPC(1階に1人)
    if (typeof spawnStageTrainers === 'function') {
      spawnStageTrainers(8, 1, grid, cols, rows, usedCells);
    }

    spawnBossGate(cellToWorldX(stairCell.c), cellToWorldZ(stairCell.r), {
      kind: 'stairs',
      label: '2かいへ すすみますか？',
      desc:  'パン屋さんの島 2かいへの かいだんだ',
      nextAction: () => setupStage8Floor2(),
    });

    let chestSpawned = 0, chestGuard = 0;
    while (chestSpawned < 2 && chestGuard < 500) {
      chestGuard++;
      const spot = ledger.pick('chest', { bandMin: 0.25, minOffPath: 1, minSeparation: 2, minDistFromStart: 3 });
      if (!spot) break;
      const r = spot.r, c = spot.c;
      chestUsed.add(`${r},${c}`);
      usedCells.add(`${r},${c}`);
      spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage8-f1-chest-${r}-${c}`);
      chestSpawned++;
    }

    {
      let secretGuard = 0;
      while (secretGuard < 500) {
        secretGuard++;
        const spot = ledger.pick('secret', { hidden: true, preferDeadEnd: true, bandMin: 0.2, minSeparation: 2 });
        if (!spot) break;
        const r = spot.r, c = spot.c;
        chestUsed.add(`${r},${c}`);
        usedCells.add(`${r},${c}`);
        placeHiddenStageSecret(cellToWorldX(c), cellToWorldZ(r), { kind: 'chest', id: `stage8-f1-secret-${r}-${c}` });
        break;
      }
    }

    {
      let corridorGuard = 0;
      while (corridorGuard < 500) {
        corridorGuard++;
        const spot = ledger.pick('corridor', { bandMin: 0.2, bandMax: 0.85, minSeparation: 2 });
        if (!spot) break;
        const r = spot.r, c = spot.c;
        chestUsed.add(`${r},${c}`);
        usedCells.add(`${r},${c}`);
        spawnCorridorEntrance(cellToWorldX(c), cellToWorldZ(r), 8);
        break;
      }

    // 2026/11/09 追加: 迷宮内モンスター会話イベント
    if (typeof spawnStageMonsterDialogues === 'function') {
      spawnStageMonsterDialogues(8, grid, cols, rows, usedCells);
    }

    let spawned = 0, guard = 0;
    while (spawned < 9 && guard < 500) {
      guard++;
      const spot = ledger.pick('enemy', { minSeparation: 2, minDistFromStart: 1 });
      if (!spot) break;
      const r = spot.r, c = spot.c;
      usedCells.add(`${r},${c}`);
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), [30, 31, 32, 33, 34]);
      spawned++;
    }
    }


    scatterMazeDecorations(grid, cols, rows,
      () => Math.random() < 0.5
        ? ((typeof window.buildLeafyTreeProp === 'function') ? window.buildLeafyTreeProp(0xd8a850, 0x6a4a28) : new THREE.Group())
        : ((typeof window.buildBerryBushProp === 'function') ? window.buildBerryBushProp(0x7a8a3a, 0xf0d888) : new THREE.Group()),
      { density: 0.3, excludeCells: [{ r: 0, c: 0 }] });

    const scene = window.scene;
    let decorPlaced1 = 0, decorGuard1 = 0;
    while (decorPlaced1 < 10 && decorGuard1 < 300) {
      decorGuard1++;
      const spot = ledger.pick('decor', { minSeparation: 1 });
      if (!spot) break;
      const r = spot.r, c = spot.c;
      const decor = (Math.random() < 0.6)
        ? ((typeof window.buildBreadBasketDecor === 'function') ? window.buildBreadBasketDecor(cellToWorldX(c) + (Math.random() - 0.5) * 1.5, cellToWorldZ(r) + (Math.random() - 0.5) * 1.5) : new THREE.Group())
        : ((typeof window.buildFlourSackDecor === 'function') ? window.buildFlourSackDecor(cellToWorldX(c) + (Math.random() - 0.5) * 1.5, cellToWorldZ(r) + (Math.random() - 0.5) * 1.5) : new THREE.Group());
      if (scene) scene.add(decor);
      stageDecorations.push(decor);
          decorPlaced1++;
    }

    let decorPlaced2 = 0, decorGuard2 = 0;
    while (decorPlaced2 < 12 && decorGuard2 < 300) {
      decorGuard2++;
      const spot = ledger.pick('decor', { minSeparation: 1 });
      if (!spot) break;
      const r = spot.r, c = spot.c;
      spawnTorch(
        cellToWorldX(c) + (Math.random() - 0.5) * 1.6,
        cellToWorldZ(r) + (Math.random() - 0.5) * 1.6
      );
          decorPlaced2++;
    }



  });

  if (typeof window.showDialogueOnce === 'function' && typeof window.STORY !== 'undefined' && window.STORY.stage8FloorOneMood) {
    if (typeof window.scopedStoryTimeout === 'function') {
      window.scopedStoryTimeout(() => window.showDialogueOnce('seenStage8FloorOneMood', window.STORY.stage8FloorOneMood), 400);
    }
  }
}
window.setupStage8Floor1 = setupStage8Floor1;

/** ステージ8・2階 */
function setupStage8Floor2(): void {
  currentStageNo = 8;
  currentMapMode = 'stage';
  stage8Floor = 2;

  if (typeof window.playBgm === 'function' && typeof window.getStageBgm === 'function') {
    window.playBgm(window.getStageBgm(8));
  }
  withSeededRandom(STAGE8_F2_SEED, () => {
    clearStageObjects();
    setupMazeFloor();
    setBakeryAtmosphere();

    wallMat.color.setHex(0x7a5228);
    mazeFloorMat.color.setHex(0x3d2914);

    const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 15;
    const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 15;
    const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;
    const wallThick = typeof window.WALL_THICKNESS === 'number' ? window.WALL_THICKNESS : 0.5;

    const grid     = generateMaze(cols, rows);
    const bossCell = findFarthestCell(grid, cols, rows);
    const deepCell = findSecondFarthestCell(grid, cols, rows, bossCell.r, bossCell.c);
    braidMaze(grid, cols, rows);
    resetExploration(grid, 'ステージ8 (2かい)');
    const ledger = beginMazePlacement(grid, cols, rows, bossCell);
    ledger.claimFixed(deepCell.r, deepCell.c, 'chest-fixed');

    buildMazeWallsFromGrid(grid, cols, rows);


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
    const chestUsed = new Set([`0,0`, `${bossCell.r},${bossCell.c}`, `${deepCell.r},${deepCell.c}`]);

    stage8GuardGateX = cellToWorldX(bossCell.c);
    stage8GuardGateZ = cellToWorldZ(bossCell.r);
    stage8GuardHintTier = 0;
    // 2026/12/03 追加(df): 迷宮のトレーナーNPC(2階に1人)
    if (typeof spawnStageTrainers === 'function') {
      spawnStageTrainers(8, 2, grid, cols, rows, usedCells);
    }

    spawnBossGate(stage8GuardGateX, stage8GuardGateZ, {
      label: '大あくびフランスパン将軍が 待ちうけている…！ すすみますか？',
      desc:  'この先に入ると、たおすまで もどれません',
    });

    spawnChest(cellToWorldX(deepCell.c), cellToWorldZ(deepCell.r), false, 'stage8-f2-fixed-chest');

    {
      let chestGuard = 0;
      while (chestGuard < 500) {
        chestGuard++;
        const spot = ledger.pick('chest', { bandMin: 0.25, minOffPath: 1, minSeparation: 2, minDistFromStart: 3 });
        if (!spot) break;
        const r = spot.r, c = spot.c;
        chestUsed.add(`${r},${c}`);
        usedCells.add(`${r},${c}`);
        spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage8-f2-chest-${r}-${c}`);
        break;
      }

    // 2026/11/09 追加: 迷宮内モンスター会話イベント
    if (typeof spawnStageMonsterDialogues === 'function') {
      spawnStageMonsterDialogues(8, grid, cols, rows, usedCells);
    }

    let spawned = 0, guard = 0;
    while (spawned < 11 && guard < 500) {
      guard++;
      const spot = ledger.pick('enemy', { minSeparation: 2, minDistFromStart: 1 });
      if (!spot) break;
      const r = spot.r, c = spot.c;
      usedCells.add(`${r},${c}`);
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), [30, 31, 32, 33, 34]);
      spawned++;
    }
    }


    scatterMazeDecorations(grid, cols, rows,
      () => Math.random() < 0.5
        ? ((typeof window.buildLeafyTreeProp === 'function') ? window.buildLeafyTreeProp(0xd8a850, 0x6a4a28) : new THREE.Group())
        : ((typeof window.buildBerryBushProp === 'function') ? window.buildBerryBushProp(0x7a8a3a, 0xf0d888) : new THREE.Group()),
      { density: 0.3, excludeCells: [{ r: 0, c: 0 }] });

    const scene = window.scene;
    let decorPlaced1 = 0, decorGuard1 = 0;
    while (decorPlaced1 < 8 && decorGuard1 < 300) {
      decorGuard1++;
      const spot = ledger.pick('decor', { minSeparation: 1 });
      if (!spot) break;
      const r = spot.r, c = spot.c;
      const decor = (Math.random() < 0.4)
        ? ((typeof window.buildBreadBasketDecor === 'function') ? window.buildBreadBasketDecor(cellToWorldX(c) + (Math.random() - 0.5) * 1.5, cellToWorldZ(r) + (Math.random() - 0.5) * 1.5) : new THREE.Group())
        : ((typeof window.buildFlourSackDecor === 'function') ? window.buildFlourSackDecor(cellToWorldX(c) + (Math.random() - 0.5) * 1.5, cellToWorldZ(r) + (Math.random() - 0.5) * 1.5) : new THREE.Group());
      if (scene) scene.add(decor);
      stageDecorations.push(decor);
          decorPlaced1++;
    }

    let decorPlaced2 = 0, decorGuard2 = 0;
    while (decorPlaced2 < 12 && decorGuard2 < 300) {
      decorGuard2++;
      const spot = ledger.pick('decor', { minSeparation: 1 });
      if (!spot) break;
      const r = spot.r, c = spot.c;
      spawnTorch(
        cellToWorldX(c) + (Math.random() - 0.5) * 1.6,
        cellToWorldZ(r) + (Math.random() - 0.5) * 1.6
      );
          decorPlaced2++;
    }


  });

  if (typeof window.showDialogueOnce === 'function' && typeof window.STORY !== 'undefined' && window.STORY.stage8FloorTwoMood) {
    if (typeof window.scopedStoryTimeout === 'function') {
      window.scopedStoryTimeout(() => window.showDialogueOnce('seenStage8FloorTwoMood', window.STORY.stage8FloorTwoMood), 400);
    }
  }
}
window.setupStage8Floor2 = setupStage8Floor2;

/** 2026/09/03 追加: ステージ8ボス部屋への接近ステルス警告(毎フレーム呼び出す)。
 * 既存のゲート確認ダイアログ(main.ts内、距離2.0未満で発火)より手前の距離で、
 * 2段階のテキストヒントだけを出す。戦闘トリガー自体には一切関与しない。 */
function updateStage8GuardHint(): void {
  if (stage8GuardGateX === null || stage8GuardGateZ === null) return;
  const player = window.player;
  const hintEl = document.getElementById('stage8-guard-hint');
  if (!player || !hintEl) return;

  const dist = Math.hypot(player.position.x - stage8GuardGateX, player.position.z - stage8GuardGateZ);
  let tier = 0;
  if (dist < 3.0) tier = 2;
  else if (dist < 5.0) tier = 1;

  if (tier !== stage8GuardHintTier) {
    stage8GuardHintTier = tier;
    if (tier === 0) {
      hintEl.style.display = 'none';
    } else {
      hintEl.textContent = tier === 1 ? 'すぅ……すぅ……(そっと ちかづこう)' : 'いびきが 大きい……！ おきちゃうかも……';
      hintEl.style.background = tier === 1 ? 'rgba(150, 90, 20, 0.88)' : 'rgba(170, 40, 30, 0.9)';
      hintEl.style.display = 'block';
    }
  }
}
window.updateStage8GuardHint = updateStage8GuardHint;

/** 2026/09/03 追加: 他ステージ/村へ移動した際に警告状態をリセットする */
function resetStage8GuardHint(): void {
  stage8GuardGateX = null;
  stage8GuardGateZ = null;
  stage8GuardHintTier = 0;
  const hintEl = document.getElementById('stage8-guard-hint');
  if (hintEl) hintEl.style.display = 'none';
}
window.resetStage8GuardHint = resetStage8GuardHint;
