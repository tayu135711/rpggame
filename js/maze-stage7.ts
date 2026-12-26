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
    spawnVillagerNPC(-3, -1, () => window.getVillageDialogueLines(7), '炭焼き職人'); // 周DG: 話しかけた時点のクリア状態で出す(セーブ置き換え境界)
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
    resetExploration(grid, 'ステージ7 （1かい）', 0, 0, [stairCell]);
    const ledger = beginMazePlacement(grid, cols, rows, stairCell);

    buildMazeWallsFromGrid(grid, cols, rows);

    // 2026/12/03 追加(dm): 隠し部屋（ひび割れた壁の後ろの小さな部屋）
    if (typeof spawnHiddenRoomForGridStage === 'function') spawnHiddenRoomForGridStage(7, 0);

    // 2026/12/09 追加(迷宮再設計 Phase 3): 火加減の網・ポップコーン・炭掘り
    resetStage7Gimmicks();
    {
      // 網のセル: 本線に4つ (立ち止まらなければ通り抜けられる) + 枝に2つ
      for (let i = 0; i < 4; i++) {
        const spot = ledger.pick('gimmick', { maxOffPath: 0, bandMin: 0.15, bandMax: 0.9, minSeparation: 3, minDistFromStart: 2 });
        if (!spot) break;
        spawnStage7GrillCell(cellToWorldX(spot.c), cellToWorldZ(spot.r), spot.r, spot.c);
      }
      for (let i = 0; i < 2; i++) {
        const spot = ledger.pick('gimmick', { minOffPath: 1, bandMin: 0.2, bandMax: 0.9, minSeparation: 3 });
        if (!spot) break;
        spawnStage7GrillCell(cellToWorldX(spot.c), cellToWorldZ(spot.r), spot.r, spot.c);
      }
      // ポップコーン: 壁を越える近道 (往復ペア)。本線の必須経路にはしない
      placeStage7PopcornPair(ledger, grid, cols, rows, 0);
      placeStage7PopcornPair(ledger, grid, cols, rows, 1.7);
      // 炭掘り (隠し・浅): 食材か宝箱、たまに煙で敵が現れる
      for (let i = 0; i < 3; i++) {
        const spot = ledger.pick('secret', { hidden: true, preferDeadEnd: true, bandMin: 0.15, minSeparation: 3 });
        if (!spot) break;
        spawnStage7CoalDig(cellToWorldX(spot.c), cellToWorldZ(spot.r), i + 1);
      }
    }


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
    const chestUsed = new Set([`0,0`, `${stairCell.r},${stairCell.c}`]);

    // 2026/12/03 追加(df): 迷宮のトレーナーNPC(1階に1人)
    if (typeof spawnStageTrainers === 'function') {
      spawnStageTrainers(7, 1, grid, cols, rows, usedCells);
    }

    spawnBossGate(cellToWorldX(stairCell.c), cellToWorldZ(stairCell.r), {
      kind: 'stairs',
      label: '2かいへ すすみますか？',
      desc:  '焼肉のしま 2かいへの かいだんだ',
      nextAction: () => setupStage7Floor2(),
    });

    let chestSpawned = 0, chestGuard = 0;
    while (chestSpawned < 2 && chestGuard < 500) {
      chestGuard++;
      const spot = ledger.pick('chest', { bandMin: 0.25, minOffPath: 1, minSeparation: 2, minDistFromStart: 3 });
      if (!spot) break;
      const r = spot.r, c = spot.c;
      chestUsed.add(`${r},${c}`);
      usedCells.add(`${r},${c}`);
      spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage7-f1-chest-${r}-${c}`);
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
        placeHiddenStageSecret(cellToWorldX(c), cellToWorldZ(r), { kind: 'chest', id: `stage7-f1-secret-${r}-${c}` });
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
        spawnCorridorEntrance(cellToWorldX(c), cellToWorldZ(r), 7);
        break;
      }

    // 2026/11/09 追加: 迷宮内モンスター会話イベント
    if (typeof spawnStageMonsterDialogues === 'function') {
      spawnStageMonsterDialogues(7, grid, cols, rows, usedCells);
    }

    let spawned = 0, guard = 0;
    while (spawned < 9 && guard < 500) {
      guard++;
      const spot = ledger.pick('enemy', { minSeparation: 2, minDistFromStart: 1 });
      if (!spot) break;
      const r = spot.r, c = spot.c;
      usedCells.add(`${r},${c}`);
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), [24, 25, 26, 27, 28]);
      spawned++;
    }
    }


    scatterMazeDecorations(grid, cols, rows,
      () => (typeof window.buildRockClusterProp === 'function') ? window.buildRockClusterProp(0x4a2a22) : new THREE.Group(),
      { density: 0.3, excludeCells: [{ r: 0, c: 0 }] });

    const scene = window.scene;
    let decorPlaced1 = 0, decorGuard1 = 0;
    while (decorPlaced1 < 12 && decorGuard1 < 300) {
      decorGuard1++;
      const spot = ledger.pick('decor', { minSeparation: 1 });
      if (!spot) break;
      const r = spot.r, c = spot.c;
      if (typeof window.makeRock === 'function') {
        const coal = window.makeRock(
          cellToWorldX(c) + decorJitterAxis(grid, r, c, 'x', 1.5, 1.05),
          cellToWorldZ(r) + decorJitterAxis(grid, r, c, 'z', 1.5, 1.05)
        );
        if (scene) scene.add(coal);
        stageDecorations.push(coal);
      }
          decorPlaced1++;
    }

    let decorPlaced2 = 0, decorGuard2 = 0;
    while (decorPlaced2 < 12 && decorGuard2 < 300) {
      decorGuard2++;
      const spot = ledger.pick('decor', { minSeparation: 1 });
      if (!spot) break;
      const r = spot.r, c = spot.c;
      spawnTorch(
        cellToWorldX(c) + decorJitterAxis(grid, r, c, 'x', 1.6, 0.2),
        cellToWorldZ(r) + decorJitterAxis(grid, r, c, 'z', 1.6, 0.2)
      );
          decorPlaced2++;
    }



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
    // 2026/12/09 追加(迷宮再設計 Phase 3・2階改変): 扉のずれと、ゴール側
    // スイッチで開く一方通行ショートカット (ステージ3と同じ作り方)。
    const doorShifted = applyMazeDoorShift(grid, cols, rows, bossCell, 7);
    const shortcutEdge = findMazeShortcutEdge(grid, cols, rows, bossCell);
    if (shortcutEdge) setMazeEdge(grid, shortcutEdge.r, shortcutEdge.c, shortcutEdge.dir, true);
    const ledgerGrid = cloneMazeGrid(grid);
    if (shortcutEdge) setMazeEdge(ledgerGrid, shortcutEdge.r, shortcutEdge.c, shortcutEdge.dir, false);
    resetExploration(grid, 'ステージ7 （2かい）', 0, 0, [bossCell, deepCell]);
    const ledger = beginMazePlacement(ledgerGrid, cols, rows, bossCell);
    ledger.claimFixed(deepCell.r, deepCell.c, 'chest-fixed');

    buildMazeWallsFromGrid(grid, cols, rows);

    if (shortcutEdge) {
      setupMazeShortcutGate(grid, cols, rows, shortcutEdge, ledger, 'stage7-f2-shortcut', 'stage7-f2-shortcut-switch');
    }

    // 2026/12/11 削除(ユーザー決定): ずれの気づき会話は伏線系として外した。ずれ自体は残る。

    // 2026/12/09 追加(迷宮再設計 Phase 3): 冷蔵室・火柱・隠し(深)
    resetStage7Gimmicks();
    {
      // 改変3: ボス前の冷蔵室 (静かな間 + 回復スポット)。火柱の周期はここでは止まる
      const spot = ledger.pick('heal', { bandMin: 0.8, bandMax: 0.95, minSeparation: 1 });
      if (spot) {
        const cx = cellToWorldX(spot.c), cz = cellToWorldZ(spot.r);
        stage7ColdRoom = { x: cx, z: cz, r: spot.r, c: spot.c };
        spawnHealSpot(cx, cz);
        const patch = new THREE.Mesh(
          new THREE.PlaneGeometry(cellConst, cellConst),
          new THREE.MeshStandardMaterial({ color: 0xdfeef5, roughness: 0.4 })
        );
        patch.rotation.x = -Math.PI / 2;
        patch.position.set(cx, 0.02, cz);
        patch.receiveShadow = true;
        if (window.scene) window.scene.add(patch);
        stageDecorations.push(patch);
        if (typeof buildFridgeProp === 'function') {
          const fridge = buildFridgeProp();
          fridge.position.set(cx + 1.25, 0, cz - 1.25);
          if (window.scene) window.scene.add(fridge);
          stageDecorations.push(fridge);
          obstacles.push({ x: cx + 1.25, z: cz - 1.25, r: 0.7 });
        }
      }
    }
    {
      // 火柱: 本線に3つ、周期をずらして置く (噴いている間は通れない。ダメージなし)
      for (let i = 0; i < 3; i++) {
        const spot = ledger.pick('gimmick', { maxOffPath: 0, bandMin: 0.3, bandMax: 0.85, minSeparation: 3, minDistFromStart: 2 });
        if (!spot) break;
        spawnStage7FlamePillar(cellToWorldX(spot.c), cellToWorldZ(spot.r), spot.r, spot.c, i * 1.3);
      }
    }
    {
      // 隠し(深): 凍った岩の下の落とし穴 → 冷蔵室の奥の小部屋 → 鉄板テーブル
      const deepSpot = ledger.pick('secret', { hidden: true, preferDeadEnd: true, bandMin: 0.5, minSeparation: 2 });
      if (deepSpot) {
        const bx = cellToWorldX(deepSpot.c);
        const bz = cellToWorldZ(deepSpot.r);
        const landingZ = cellToWorldZ(rows);
        const innerZ = cellToWorldZ(rows + 1);
        buildMazeOutsideRoom(bx, landingZ, 'S');
        buildMazeOutsideRoom(bx, innerZ, 'N');
        spawnReturnLadder(bx - 1.2, landingZ, bx, bz);
        stage7IronTableRoom = { x: bx, z: innerZ };
        if (typeof buildIronTableProp === 'function') {
          const tableProp = buildIronTableProp();
          tableProp.position.set(bx, 0, innerZ);
          if (window.scene) window.scene.add(tableProp);
          stageDecorations.push(tableProp);
        }
        spawnHiddenPitfall(bx, bz, bx, landingZ, 'stage7-f2-cold-pitfall', { armed: false });
        spawnCrackedSecret(bx, bz, {
          id: 'stage7-f2-cold-rock',
          kind: 'stone',
          soundText: '……冷たい岩が きしむ音がした',
          nearText: '凍った岩を調べる',
          onOpen: () => {
            armHiddenPitfall('stage7-f2-cold-pitfall');
            if (typeof window.showToast === 'function') window.showToast('弱い地面。乗ると落ちる');
          },
        });
        const flags = (window as any).storyFlags || {};
        if (flags['stage7-f2-cold-rock']) armHiddenPitfall('stage7-f2-cold-pitfall');
      }
    }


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

    // 2026/12/03 追加(df): 迷宮のトレーナーNPC(2階に1人)
    if (typeof spawnStageTrainers === 'function') {
      spawnStageTrainers(7, 2, grid, cols, rows, usedCells);
    }

    spawnBossGate(cellToWorldX(bossCell.c), cellToWorldZ(bossCell.r), {
      label: 'ブリトーファイターが 待ちうけている……！ すすみますか？',
      desc:  'この先に入ると、たおすまで もどれません',
    });

    spawnChest(cellToWorldX(deepCell.c), cellToWorldZ(deepCell.r), false, 'stage7-f2-fixed-chest');

    {
      let chestGuard = 0;
      while (chestGuard < 500) {
        chestGuard++;
        const spot = ledger.pick('chest', { bandMin: 0.25, minOffPath: 1, minSeparation: 2, minDistFromStart: 3 });
        if (!spot) break;
        const r = spot.r, c = spot.c;
        chestUsed.add(`${r},${c}`);
        usedCells.add(`${r},${c}`);
        spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage7-f2-chest-${r}-${c}`);
        break;
      }

    // 2026/11/09 追加: 迷宮内モンスター会話イベント
    if (typeof spawnStageMonsterDialogues === 'function') {
      spawnStageMonsterDialogues(7, grid, cols, rows, usedCells);
    }

    let spawned = 0, guard = 0;
    while (spawned < 11 && guard < 500) {
      guard++;
      const spot = ledger.pick('enemy', { minSeparation: 2, minDistFromStart: 1 });
      if (!spot) break;
      const r = spot.r, c = spot.c;
      usedCells.add(`${r},${c}`);
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), [24, 25, 26, 27, 28]);
      spawned++;
    }
    }


    scatterMazeDecorations(grid, cols, rows,
      () => (typeof window.buildRockClusterProp === 'function') ? window.buildRockClusterProp(0x4a2a22) : new THREE.Group(),
      { density: 0.3, excludeCells: [{ r: 0, c: 0 }] });

    const scene = window.scene;
    let decorPlaced1 = 0, decorGuard1 = 0;
    while (decorPlaced1 < 12 && decorGuard1 < 300) {
      decorGuard1++;
      const spot = ledger.pick('decor', { minSeparation: 1 });
      if (!spot) break;
      const r = spot.r, c = spot.c;
      if (typeof window.makeRock === 'function') {
        const coal = window.makeRock(
          cellToWorldX(c) + decorJitterAxis(grid, r, c, 'x', 1.5, 1.05),
          cellToWorldZ(r) + decorJitterAxis(grid, r, c, 'z', 1.5, 1.05)
        );
        if (scene) scene.add(coal);
        stageDecorations.push(coal);
      }
          decorPlaced1++;
    }

    let decorPlaced2 = 0, decorGuard2 = 0;
    while (decorPlaced2 < 12 && decorGuard2 < 300) {
      decorGuard2++;
      const spot = ledger.pick('decor', { minSeparation: 1 });
      if (!spot) break;
      const r = spot.r, c = spot.c;
      spawnTorch(
        cellToWorldX(c) + decorJitterAxis(grid, r, c, 'x', 1.6, 0.2),
        cellToWorldZ(r) + decorJitterAxis(grid, r, c, 'z', 1.6, 0.2)
      );
          decorPlaced2++;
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
/** 2026/12/11 追加: 島帰還の片付けからも呼べるよう、ゲージを消して段階を初期化する */
function hideStage7HeatGauge(): void {
  stage7HeatGaugeTier = -1;
  const gaugeEl = document.getElementById('stage7-heat-gauge');
  // 2026/12/16 修正(モーション点検ループ27): 入りは field-badge-in で
  // 寄せ済みだったが、戦闘・島帰還で消える側は二値消失だった。
  // display は残し不透明度と visibility の遷移で消す(判定は不変)。
  if (gaugeEl && gaugeEl.style.display !== 'none') {
    gaugeEl.style.opacity = '0';
    gaugeEl.style.visibility = 'hidden';
  }
}
window.hideStage7HeatGauge = hideStage7HeatGauge;
function updateStage7HeatGauge(): void {
  const gaugeEl = document.getElementById('stage7-heat-gauge');
  if (!gaugeEl) return;

  // 2026/12/11 修正: 島にいるかどうかは表示スタイルだけでなく islandOverlayOpen
  // (島にいるかどうかの正)でも判定する。戦闘中・店の中でも出さない。
  // 呼び出し側(main.ts)もフィールド分岐の外で毎フレーム呼ぶ形に変え、
  // 場面が変わっても消し残しが起きないようにした。
  const islandFlagOpen = typeof islandOverlayOpen === 'undefined' || islandOverlayOpen;
  const islandVisible = islandFlagOpen && document.getElementById('island-overlay')?.style.display !== 'none';
  const inBattle = typeof battleState !== 'undefined' && !!battleState;
  const inStage7 = (typeof currentStageNo !== 'undefined' && currentStageNo === 7
    && (typeof currentMapMode === 'undefined' || currentMapMode === 'stage')
    && !islandVisible && !inBattle);
  if (!inStage7) {
    if (stage7HeatGaugeTier !== -1 || gaugeEl.style.visibility === 'visible') hideStage7HeatGauge();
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
    gaugeEl.style.opacity = '1';
    gaugeEl.style.visibility = 'visible';
  }
}
window.updateStage7HeatGauge = updateStage7HeatGauge;

/* ---------------------------------------------------------
   迷宮再設計 Phase 3 (2026/12/09 追加): ステージ7のギミック
   1階: 火加減 (網のセルを踏むとジューッと焼けて、範囲内の敵が
        寄ってくる。HPは減らない。移動の圧だけ) / ポップコーン (鉄板で弾けて
        壁を越える近道。往復ペアで着地点から必ず戻れる) /
        炭掘り (隠し・浅。食材か宝箱、たまに煙で敵が1体だけ現れる)
   2階: 火柱 (4秒周期。噴いている間は通れない。ダメージなし) /
        冷蔵室 (静かな間 + 回復スポット。火柱の周期が止まる) /
        隠し(深) 冷蔵室の奥 → 家具「鉄板テーブル」
--------------------------------------------------------- */
const STAGE7_GRILL_ATTRACT_SECONDS: number = 3;
const STAGE7_GRILL_RELEASE_SECONDS: number = 2.5;
/** 2026/12/10 追加: 網を踏んだらすぐ寄せる。対象は範囲14(約3.5セル)以内の敵を最大3体まで。
 *  追跡速度は main.ts の CHASE_EVENT_SPEED(4.35)と同値で、プレイヤー速度4.8より遅いため逃げ切れる */
const STAGE7_GRILL_ATTRACT_RADIUS: number = 14;
const STAGE7_GRILL_ATTRACT_MAX: number = 3;
const STAGE7_GRILL_CHASE_SPEED: number = 4.35;
const STAGE7_POPCORN_PERIOD: number = 4;
const STAGE7_POPCORN_POP_AT: number = 3.2;
const STAGE7_FLAME_PERIOD: number = 4;
const STAGE7_FLAME_ERUPT_SECONDS: number = 1.6;
const STAGE7_FLAME_WARN_SECONDS: number = 0.5;
const STAGE7_FLAME_BLOCK_RADIUS: number = 1.5;

/** 火柱の状態 (純粋関数)。周期4秒: 噴出1.6秒 → 静止 → 噴出0.5秒前に予告 */
function stage7FlameStateAt(t: number, offset: number): 'idle' | 'warn' | 'erupt' {
  const ph = ((t + offset) % STAGE7_FLAME_PERIOD + STAGE7_FLAME_PERIOD) % STAGE7_FLAME_PERIOD;
  if (ph < STAGE7_FLAME_ERUPT_SECONDS) return 'erupt';
  if (ph >= STAGE7_FLAME_PERIOD - STAGE7_FLAME_WARN_SECONDS) return 'warn';
  return 'idle';
}

/** 火柱が通れる時間 (1周期あたり)。セル1つ分 (4) を歩く速度4.8で渡る
 *  約0.85秒より十分長く、必ず通れるタイミングがある */
function stage7FlamePassableSeconds(): number {
  return STAGE7_FLAME_PERIOD - STAGE7_FLAME_ERUPT_SECONDS;
}

/** ポップコーンの状態 (純粋関数)。周期4秒: 加熱3.2秒 → 弾ける0.8秒 */
function stage7PopcornPhaseAt(t: number, offset: number): 'heat' | 'pop' {
  const ph = ((t + offset) % STAGE7_POPCORN_PERIOD + STAGE7_POPCORN_PERIOD) % STAGE7_POPCORN_PERIOD;
  return ph >= STAGE7_POPCORN_POP_AT ? 'pop' : 'heat';
}

/**
 * 弾ける直前の震え振幅 (純粋関数)。heatT 0.8 までは0、そこから
 * heatT 1.0 で最大0.05まで連続に増やす(2026/12/16 修正・
 * モーション点検ループ15: 0.8の二値切替で粒が最大約0.05跳んでいた)。
 * 弾ける時刻・飛行判定は変えない。
 */
/**
 * 弾けたふくらみの大きさ (2026/12/16 追加・モーション点検ループ18)。
 * 粒とふくらみが周期の境目で最終サイズのまま二値入れ替えになって
 * いた。弾ける0.8秒の最初と最後の0.15秒で膨らみ・しぼむ形にする
 * (周期・弾ける時刻・飛行判定は不変)。popAgeSec は弾けてからの秒数。
 */
function stage7PopcornPuffScale01(popAgeSec: number): number {
  const popDur = STAGE7_POPCORN_PERIOD - STAGE7_POPCORN_POP_AT;
  const k = Math.max(0, Math.min(1, Math.min(popAgeSec, popDur - popAgeSec) / 0.15));
  const eased = k * k * (3 - 2 * k);
  return 0.4 + 0.6 * eased;
}

/**
 * 加熱開始の粒の大きさ (2026/12/16 追加・モーション点検ループ57)。
 * 周期の頭で粒が scale0.4 で二値出現していた(ループ18の入りは
 * 0.4始まりだった)。最初の0.125秒だけ包絡を掛け、0.125秒以降は
 * 従来式(0.4→1、0.25秒で等倍)と完全一致させる(周期・弾ける
 * 時刻・飛行判定は不変)。ph は周期内の秒数。
 */
function stage7PopcornKernelIn01(ph: number): number {
  const k = Math.max(0, Math.min(1, ph / 0.25));
  const base = 0.4 + 0.6 * (k * k * (3 - 2 * k));
  const e = Math.max(0, Math.min(1, ph / 0.125));
  return base * (e * e * (3 - 2 * e));
}

function stage7PopcornShakeAmp(heatT: number): number {
  // loop50: 線形ランプで振幅の速度がheatT=0.8と1.0で跳んでいた
  // (0→0.25/heatT→0)。包絡にし両端・中間(0.9で0.025)・弾ける時刻は不変
  const ramp = Math.max(0, Math.min(1, (heatT - 0.8) / 0.2));
  return ramp * ramp * (3 - 2 * ramp) * 0.05;
}

/** 炭掘りの結果 (純粋関数)。食材50% / 宝箱30% / 煙で敵20% */
function stage7CoalOutcome(roll: number): 'ingredient' | 'chest' | 'enemy' {
  if (roll < 0.5) return 'ingredient';
  if (roll < 0.8) return 'chest';
  return 'enemy';
}

/** 網の寄せ対象を選ぶ (純粋関数)。範囲14以内の敵を近い順に最大3体まで。
 *  衛兵ボスと寄せ済みの敵は除く。戻り値は候補配列の添字 */
function stage7SelectGrillLureTargets(
  candidates: Array<{ x: number; z: number; isGuardBoss?: boolean; stage7Lured?: boolean }>,
  playerX: number,
  playerZ: number
): number[] {
  const scored: Array<{ index: number; dist: number }> = [];
  for (let i = 0; i < candidates.length; i++) {
    const cand = candidates[i]!;
    if (cand.isGuardBoss || cand.stage7Lured) continue;
    const dist = Math.hypot(cand.x - playerX, cand.z - playerZ);
    if (dist > STAGE7_GRILL_ATTRACT_RADIUS) continue;
    scored.push({ index: i, dist });
  }
  scored.sort((a, b) => a.dist - b.dist || a.index - b.index);
  return scored.slice(0, STAGE7_GRILL_ATTRACT_MAX).map(s => s.index);
}

/** 網の発動状態 (純粋関数)。セルに入った瞬間に発動し、立ち続けると3秒ごとに再発動する。
 *  飛翔中(airborne)は発動しない。離れるとタイマーは戻る */
function stage7GrillNextState(
  wasOnGrill: boolean,
  onGrill: boolean,
  timer: number,
  dt: number,
  airborne: boolean = false
): { timer: number; attract: boolean; onGrill: boolean } {
  if (!onGrill || airborne) return { timer: 0, attract: false, onGrill: false };
  if (!wasOnGrill) return { timer: 0, attract: true, onGrill: true };
  const next = timer + dt;
  if (next >= STAGE7_GRILL_ATTRACT_SECONDS) return { timer: 0, attract: true, onGrill: true };
  return { timer: next, attract: false, onGrill: true };
}

interface Stage7GrillCell { x: number; z: number; r: number; c: number; mesh: any; }
interface Stage7Popcorn {
  x: number; z: number; r: number; c: number;
  landX: number; landZ: number; landR: number; landC: number;
  mesh: any; offset: number; prevPhase: 'heat' | 'pop'; hintShown: boolean;
}
interface Stage7FlamePillar { x: number; z: number; r: number; c: number; mesh: any; offset: number; hintShown: boolean; }
let stage7GrillCells: Stage7GrillCell[] = [];
let stage7GrillTimer: number = 0;
let stage7GrillWasOn: boolean = false;
let stage7GrillOffTimer: number = 0;
let stage7GrillHintShown: boolean = false;
let stage7LuredEnemies: any[] = [];
let stage7Popcorns: Stage7Popcorn[] = [];
let stage7PopcornClock: number = 0;
let stage7PopcornFlight: { t: number; dur: number; fromX: number; fromZ: number; toX: number; toZ: number; peak: number } | null = null;
let stage7PopcornCooldown: number = 0; // 着地直後に戻り用で即跳ね返らないための猶予
let stage7FlamePillars: Stage7FlamePillar[] = [];
let stage7FlameClock: number = 0;
let stage7ColdRoom: { x: number; z: number; r: number; c: number } | null = null;
let stage7ColdHintShown: boolean = false;
let stage7IronTableRoom: { x: number; z: number } | null = null;
let stage7SmokePuffs: Array<{ mesh: any; t: number }> = [];
let stage7SteamBursts: Array<{ mesh: any; t: number }> = [];

/** フロア開始時にギミックの状態を初期化する (見た目は clearStageObjects が片付ける) */
function resetStage7Gimmicks(): void {
  stage7GrillCells = [];
  stage7GrillTimer = 0;
  stage7GrillWasOn = false;
  stage7GrillOffTimer = 0;
  stage7GrillHintShown = false;
  releaseStage7LuredEnemies();
  stage7Popcorns = [];
  stage7PopcornClock = 0;
  stage7PopcornFlight = null;
  stage7PopcornCooldown = 0;
  stage7FlamePillars = [];
  stage7FlameClock = 0;
  stage7ColdRoom = null;
  stage7ColdHintShown = false;
  stage7IronTableRoom = null;
  stage7SmokePuffs = [];
  stage7SteamBursts = [];
}

function spawnStage7GrillCell(x: number, z: number, r: number, c: number): void {
  const mesh = (typeof buildGrillCellProp === 'function') ? buildGrillCellProp() : new THREE.Group();
  mesh.position.set(x, 0, z);
  if (window.scene) window.scene.add(mesh);
  stageDecorations.push(mesh);
  stage7GrillCells.push({ x, z, r, c, mesh });
}

function spawnStage7Popcorn(x: number, z: number, r: number, c: number, landR: number, landC: number, offset: number): void {
  const mesh = (typeof buildPopcornLauncherProp === 'function') ? buildPopcornLauncherProp() : new THREE.Group();
  mesh.position.set(x, 0, z);
  if (window.scene) window.scene.add(mesh);
  stageDecorations.push(mesh);
  stage7Popcorns.push({
    x, z, r, c,
    landX: cellToWorldX(landC), landZ: cellToWorldZ(landR), landR, landC,
    mesh, offset, prevPhase: 'heat', hintShown: false,
  });
}

/** ポップコーンの着地点を探す。壁のある向きを優先し、着地点から歩いて
 *  戻れる (BFSで到達できる) 場所だけを選ぶ (詰み防止) */
function findStage7PopcornLanding(ledger: any, grid: MazeCell[][], cols: number, rows: number, r: number, c: number): { r: number; c: number } | null {
  const cell = grid[r]?.[c];
  if (!cell) return null;
  const dirs = [
    { dr: -1, dc: 0, wall: 'N' as const }, { dr: 1, dc: 0, wall: 'S' as const },
    { dr: 0, dc: 1, wall: 'E' as const }, { dr: 0, dc: -1, wall: 'W' as const },
  ];
  const ordered = [...dirs].sort((a, b) => Number(cell.walls[b.wall]) - Number(cell.walls[a.wall]));
  for (const d of ordered) {
    const lr = r + d.dr * 2, lc = c + d.dc * 2;
    if (lr < 0 || lr >= rows || lc < 0 || lc >= cols) continue;
    if (!ledger.walkable(lr, lc) || ledger.isClaimed(lr, lc)) continue;
    const back = (typeof mazeFindPath === 'function') ? mazeFindPath(grid, lr, lc, r, c) : [];
    if (!back || back.length === 0) continue;
    return { r: lr, c: lc };
  }
  return null;
}

/** ポップコーンを往復ペアで置く (着地点にも戻り用の鉄板がある) */
function placeStage7PopcornPair(ledger: any, grid: MazeCell[][], cols: number, rows: number, offset: number): boolean {
  for (let attempt = 0; attempt < 4; attempt++) {
    const spot = ledger.pick('gimmick', { bandMin: 0.2, bandMax: 0.85, minSeparation: 2, minDistFromStart: 2 });
    if (!spot) return false;
    const landing = findStage7PopcornLanding(ledger, grid, cols, rows, spot.r, spot.c);
    if (!landing) continue;
    if (!ledger.claim(landing.r, landing.c, 'gimmick')) continue;
    spawnStage7Popcorn(cellToWorldX(spot.c), cellToWorldZ(spot.r), spot.r, spot.c, landing.r, landing.c, offset);
    spawnStage7Popcorn(cellToWorldX(landing.c), cellToWorldZ(landing.r), landing.r, landing.c, spot.r, spot.c, offset + 2);
    return true;
  }
  return false;
}

function spawnStage7FlamePillar(x: number, z: number, r: number, c: number, offset: number): void {
  const mesh = (typeof buildFlamePillarProp === 'function') ? buildFlamePillarProp() : new THREE.Group();
  mesh.position.set(x, 0, z);
  if (window.scene) window.scene.add(mesh);
  stageDecorations.push(mesh);
  stage7FlamePillars.push({ x, z, r, c, mesh, offset, hintShown: false });
}

/** 炭掘り (隠し・浅) を置く。掘ると食材か宝箱、たまに煙で敵が1体だけ現れる */
function spawnStage7CoalDig(x: number, z: number, index: number): void {
  // 2026/12/14 修正(最終全点検): 炭を掘って宝箱が出たのに開けずに離れると、
  // 炭の開封記録だけが残り宝箱が二度と出なかった。宝箱が出たことを
  // 記録しておき、再入場時は未開封の宝箱を出し直す
  // (開封済みは spawnChest 側で抑制される)。
  const coalFlags = (window as any).storyFlags || {};
  if (coalFlags[`stage7-f1-coal-${index}-chest`]) {
    spawnChest(x, z, false, `stage7-f1-coal-chest-${index}`);
  }
  spawnCrackedSecret(x, z, {
    id: `stage7-f1-coal-${index}`,
    kind: 'coal',
    soundText: '……炭が パチパチと鳴っている',
    nearText: '炭の下を掘る',
    onOpen: () => {
      const outcome = stage7CoalOutcome(Math.random());
      if (outcome === 'ingredient') {
        if (typeof consumables !== 'undefined') consumables.potion += 1;
        if (typeof window !== 'undefined' && typeof (window as any).recordStageRunItem === 'function') (window as any).recordStageRunItem('consumable:potion', 'きずぐすり', 1, '🧪');
        if (typeof window.showToast === 'function') window.showToast('炭の下から きずぐすりが 出てきた！');
      } else if (outcome === 'chest') {
        const flags = (window as any).storyFlags || ((window as any).storyFlags = {});
        flags[`stage7-f1-coal-${index}-chest`] = true;
        spawnChest(x, z, false, `stage7-f1-coal-chest-${index}`, false, true); // 途中出現はせり上がり(ループ22)
        if (typeof window.showToast === 'function') window.showToast('炭の下から 宝箱が 出てきた！');
      } else {
        spawnStage7SmokePuffs(x, z);
        if (typeof window.SFX !== 'undefined' && typeof window.SFX.surprisePop === 'function') window.SFX.surprisePop();
        if (typeof window.showToast === 'function') window.showToast('煙が 上がって てきが あらわれた！');
        // 敵は1体だけ。すぐ戦闘にはせず、その場に現れるだけなので逃げられる
        const angles = [0, Math.PI / 2, Math.PI, Math.PI * 1.5];
        for (const ang of angles) {
          const ex = x + Math.cos(ang) * 2.8;
          const ez = z + Math.sin(ang) * 2.8;
          if (typeof collidesWithWalls === 'function' && collidesWithWalls(ex, ez, 0.65)) continue;
          if (typeof isFieldPositionAllowed === 'function' && !isFieldPositionAllowed(ex, ez)) continue;
          const coalEnemy = spawnEnemy(ex, ez, [24, 25, 26, 27, 28]);
          // 2026/12/16 修正(モーション点検ループ22): 煙の中の敵が等倍で
          // 二値出現していた。追加出現と同じせり上がりにする(判定は不変)。
          if (coalEnemy && typeof (window as any).beginEnemySpawnRise === 'function') {
            (window as any).beginEnemySpawnRise(coalEnemy);
          }
          break;
        }
      }
    },
  });
}

/**
 * 湯気噴き出し・炭の煙の入り包絡 (2026/12/16 追加・モーション点検ループ42)。
 * 最初の0.15秒が線形だったため、濃さの速度が入り終わりで
 * +2.90/秒→-0.55/秒(煙は+2.77→-0.45)へ跳んでいた。両端で速度0の
 * 包絡にする(0.15秒・寿命・終端の濃さと大きさは不変)。
 */
function stage7PuffIn01(tSec: number): number {
  const k = Math.max(0, Math.min(1, tSec / 0.15));
  return k * k * (3 - 2 * k);
}
/**
 * 網の湯気噴き出しの濃さ。2026/12/16 修正(モーション点検ループ45):
 * 入りは包絡済みだったが尾が線形(0.6-0.55t)で、濃さ0へ届く
 * 1.09秒付近で速度-0.55/秒が急に0になっていた。頂点
 * (0.15秒で0.5175)・中間(0.62秒で0.259)・寿命1.1秒は不変。
 */
function stage7SteamBurstOpacity01(tSec: number): number {
  const tail = Math.max(0, Math.min(1, (tSec - 0.15) / 0.94));
  return 0.5175 * stage7PuffIn01(tSec) * (1 - tail * tail * (3 - 2 * tail));
}
/**
 * 炭の煙の濃さ。同上、尾が線形(0.55-0.45t)で1.22秒付近の
 * 速度跳びが残っていた。頂点(0.15秒で0.4825)・中間
 * (0.686秒で約0.241)・寿命1.3秒は不変。
 */
function stage7SmokeOpacity01(tSec: number): number {
  const tail = Math.max(0, Math.min(1, (tSec - 0.15) / 1.0722));
  return 0.4825 * stage7PuffIn01(tSec) * (1 - tail * tail * (3 - 2 * tail));
}

/** 湯気・煙の終了片付け(シーン除去・装飾リスト除去・破棄をそろえる) */
function disposeStage7Puff(mesh: any): void {
  if (window.scene) window.scene.remove(mesh);
  stageDecorations = stageDecorations.filter((d: any) => d !== mesh);
  // 湯気は専用マテリアル、煙は clone 済みなので素材ごと破棄してよい
  if (typeof disposeStageGeometry === 'function') disposeStageGeometry(mesh);
}

/** 炭を掘ったときの煙 (灰色の球が上がって消える) */
function spawnStage7SmokePuffs(x: number, z: number): void {
  for (let i = 0; i < 3; i++) {
    // loop44: 複製元の素材を作って捨てていた(破棄漏れ)。粒ごとに
    // 専用素材を直接作り、終了時の共通破棄で形状ごと片付ける
    const puff = new THREE.Mesh(new THREE.SphereGeometry(0.32 + i * 0.1, 8, 6),
      new THREE.MeshStandardMaterial({ color: 0x9a9a9a, flatShading: true, transparent: true, opacity: 0.55 }));
    puff.position.set(x + (i - 1) * 0.3, 0.5, z + (i % 2) * 0.2);
    if (window.scene) window.scene.add(puff);
    stageDecorations.push(puff);
    stage7SmokePuffs.push({ mesh: puff, t: -i * 0.18 });
  }
}

/** 鉄板の湯気を動かす (白い粒が上がって消える繰り返し)。strength 0〜1 で強さが変わる */
/** 湯気1粒の濃さの包絡。周期の両端で0(巻き戻しの二値出現を消す。上昇・周期は不変) */
function stage7SteamOpacity01(phase: number): number {
  const t = Math.max(0, Math.min(1, phase));
  const inK = Math.min(1, t / 0.15);
  const easedIn = inK * inK * (3 - 2 * inK);
  // loop44: 尾が線形で山(0.15)と周期終端の両方で濃さの速度が
  // 跳んでいた。尾も包絡にし山1・中間(0.575で0.5)・両端0は不変
  const tail = Math.max(0, Math.min(1, (t - 0.15) / 0.85));
  return (1 - tail * tail * (3 - 2 * tail)) * easedIn;
}

function animateStage7Steam(mesh: any, now: number, strengthTarget: number, dt: number = 0.016): void {
  const puffs = mesh?.userData?.steamPuffs;
  if (!Array.isArray(puffs)) return;
  // 強さは二値で切り替えず目標へ平滑化する(踏んだ瞬間に湯気が跳んでいた)。
  // now は環境時計(ms)で、会話・メニュー・戦闘復帰時に位相が跳ばない。
  if (typeof mesh.userData._steamStrength !== 'number') {
    mesh.userData._steamStrength = strengthTarget;
  }
  mesh.userData._steamStrength += (strengthTarget - mesh.userData._steamStrength)
    * (1 - Math.exp(-5 * Math.max(0, dt)));
  const strength = mesh.userData._steamStrength;
  for (const p of puffs) {
    // 強さを大きな実時間値へ掛けると強さ変更で位相が跳ぶ。dt積算位相にする
    const dtSec = typeof p._steamLastNow === 'number' ? Math.min(0.1, Math.max(0, (now - p._steamLastNow) / 1000)) : 0;
    p._steamLastNow = now;
    if (typeof p._steamPhase !== 'number') p._steamPhase = p.phase;
    p._steamPhase = (p._steamPhase + dtSec * 0.45 * (0.8 + strength * 0.5)) % 1;
    const phase = p._steamPhase;
    p.mesh.position.y = 0.35 + phase * (1.1 + strength * 0.5);
    p.mesh.position.x = p.x + Math.sin(now * 0.002 + p.phase * 9) * 0.08;
    p.mesh.scale.setScalar((0.85 + phase * 1.1) * (0.85 + strength * 0.4));
    // 2026/12/16 修正(モーション点検ループ19): 周期の巻き戻しで濃さが
    // 0から最大へ跳んでいた。両端で0になる包絡にする(山は従来どおり)。
    if (p.mesh.material) p.mesh.material.opacity = stage7SteamOpacity01(phase) * (0.42 + strength * 0.35);
    p.mesh.visible = true;
  }
}

/** 網を踏んだときの湯気の噴き出し (白い球が上がって消える) */
function spawnStage7SteamBurst(x: number, z: number): void {
  for (let i = 0; i < 5; i++) {
    const puff = new THREE.Mesh(
      new THREE.SphereGeometry(0.26 + (i % 3) * 0.08, 8, 6),
      new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, transparent: true, opacity: 0.6, roughness: 1 })
    );
    puff.position.set(x + Math.sin(i * 2.2) * 0.8, 0.4, z + Math.cos(i * 1.8) * 0.8);
    if (window.scene) window.scene.add(puff);
    stageDecorations.push(puff);
    stage7SteamBursts.push({ mesh: puff, t: -i * 0.08 });
  }
}

/** 網を踏んだとき、範囲内の敵を寄せる (経路追跡で近づいてくる)。寄せた数を返す */
function attractStage7GrillEnemies(): number {
  const player = window.player;
  if (!player || typeof enemies === 'undefined') return 0;
  const valid: any[] = [];
  const candidates: Array<{ x: number; z: number; isGuardBoss?: boolean; stage7Lured?: boolean }> = [];
  for (const e of enemies) {
    if (!e || !e.mesh) continue;
    valid.push(e);
    candidates.push({
      x: e.mesh.position.x,
      z: e.mesh.position.z,
      isGuardBoss: !!e.isGuardBoss,
      stage7Lured: stage7LuredEnemies.includes(e),
    });
  }
  const targets = stage7SelectGrillLureTargets(candidates, player.position.x, player.position.z);
  for (const idx of targets) {
    const e = valid[idx];
    // 2026/12/10 変更(逃走フラグ棚卸し): 追跡イベント用の chaseEvent を借りると、
    // 通常の雑魚との戦闘まで逃走不可になってしまうため、寄せ専用の印に分けた
    // (追跡の動きは main.ts が chaseEvent と同じ分岐で処理する)。
    e.stage7Lured = true;
    e.chasePathTimer = 0;
    stage7LuredEnemies.push(e);
  }
  return targets.length;
}

/**
 * ノックバック開始の共通口 (2026/12/16 追加・第2弾)。実体は
 * maze-generate.ts の startTrapKnockback (壁・宝箱で止まる/滑る通常移動判定、
 * 落とし穴回避、無敵1.0秒、reduced-motion短縮を共通利用)。
 * 無敵中は始めない (連続ヒット・二重吹き飛び防止)。ダメージは足さない。
 */
function stage7StartKnockback(
  kind: string, sourceX: number, sourceZ: number,
  dirOverride?: { x: number; z: number }
): boolean {
  const w = window as any;
  if (typeof w.startTrapKnockback !== 'function') return false;
  if (typeof w.isTrapKnockbackInvulnerable === 'function' && w.isTrapKnockbackInvulnerable()) return false;
  w.startTrapKnockback(kind, sourceX, sourceZ, dirOverride);
  return true;
}

/** 網を踏んだ瞬間の発動 (ジューッ音・湯気・敵が気づいた予告) */
function triggerStage7Grill(g: Stage7GrillCell): void {
  if (typeof window.SFX !== 'undefined' && typeof window.SFX.grillSizzle === 'function') window.SFX.grillSizzle();
  spawnStage7SteamBurst(g.x, g.z);
  const lured = attractStage7GrillEnemies();
  if (lured > 0 && typeof window.showToast === 'function') {
    window.showToast('鉄板のにおいで敵が気づいた');
  }
  // 2026/12/16 追加(ノックバック第2弾): 熱さで跳ねる。敵寄せ・ダメージなしは
  // 従来どおり。向きは網の中心からではなく向いている方向 (セルに入った瞬間に
  // 来た方向へ跳ね返されると本線の網が渡れなくなるため、勢いのまま前へ跳ねる。
  // 無敵1.0秒の間は再発動しないので、その間に渡り切れる)
  const player = window.player;
  if (player && !stage7PopcornFlight) {
    const ry = typeof player.rotation?.y === 'number' ? player.rotation.y : 0;
    stage7StartKnockback('grill', g.x, g.z, { x: Math.sin(ry), z: Math.cos(ry) });
  }
}

/** 寄せた敵を通常の徘徊に戻す */
function releaseStage7LuredEnemies(): void {
  for (const e of stage7LuredEnemies) {
    if (!e) continue;
    e.stage7Lured = false;
    // 2026/12/25 修正(周AN): 追跡中だけ点く「！」も一緒に消す。消さないと
    // 徘徊に戻っても背中越しに「！」が残り、追われているように見えた。
    // wasChasing も戻し、次に本当に追跡が始まった遷移で点き直せるようにする。
    e.alertMarkerOn = false;
    e.wasChasing = false;
  }
  stage7LuredEnemies = [];
}

function startStage7PopcornFlight(pop: Stage7Popcorn): void {
  const player = window.player;
  if (!player || stage7PopcornFlight) return;
  if (typeof window.SFX !== 'undefined' && typeof window.SFX.surprisePop === 'function') window.SFX.surprisePop();
  stage7PopcornFlight = {
    t: 0, dur: 0.75,
    fromX: player.position.x, fromZ: player.position.z,
    toX: pop.landX, toZ: pop.landZ,
    peak: 3.4,
  };
}

/** ステージ7ギミックの毎フレーム更新。main.ts のフィールド探索分岐から呼ぶ */
function updateStage7Gimmicks(dt: number): void {
  if (typeof currentStageNo === 'undefined' || currentStageNo !== 7) return;
  if (currentMapMode !== 'stage') return;
  const player = window.player;
  if (!player) return;

  // 飛んでいる最中に戦闘が始まったら、着地を確定させてから戦闘へ渡す
  if (stage7PopcornFlight) {
    const f = stage7PopcornFlight;
    f.t += window.battleState ? 1 : dt / f.dur;
    const t = Math.min(1, f.t);
    player.position.x = f.fromX + (f.toX - f.fromX) * t;
    player.position.z = f.fromZ + (f.toZ - f.fromZ) * t;
    player.position.y = Math.sin(Math.PI * t) * f.peak;
    if (t >= 1) {
      player.position.y = 0;
      stage7PopcornFlight = null;
      stage7PopcornCooldown = 1.2;
      // 2026/12/16 追加(ノックバック第2弾): 着地の勢いで飛んできた向きへ
      // 少し跳ねる (1.6/0.30秒)。着地点自体は従来の往復ペアのまま変えず、
      // 跳ねは壁・宝箱で止まる通常移動判定+落とし穴回避を通るため
      // 到達不能な場所へは行かない。戦闘突入で着地を確定したときは付けない
      // (戦闘後に吹き飛ぶのを防ぐ)。ダメージは元々なし
      if (!window.battleState) {
        stage7StartKnockback('popcorn', f.fromX, f.fromZ);
      }
    }
    return;
  }
  if (window.battleState) {
    if (stage7LuredEnemies.length) releaseStage7LuredEnemies();
    return;
  }
  if (typeof window.dialogueOpen !== 'undefined' && window.dialogueOpen) return;
  if (typeof window.confirmDialogOpen !== 'undefined' && window.confirmDialogOpen) return;

  const now = performance.now();
  const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;

  // --- 火加減: 網のセルを踏んだらすぐ寄せる (立ち続けると3秒ごとに再発動) ---
  if (stage7GrillCells.length) {
    let onGrill = false;
    let activeGrill: Stage7GrillCell | null = null;
    const airborne = player.position.y > 0.5;
    for (let i = 0; i < stage7GrillCells.length; i++) {
      const g = stage7GrillCells[i]!;
      const dx = Math.abs(player.position.x - g.x);
      const dz = Math.abs(player.position.z - g.z);
      const onThis = dx <= cellConst / 2 && dz <= cellConst / 2 && !airborne;
      if (onThis) { onGrill = true; activeGrill = g; }
      const embers = g.mesh?.userData?.embers;
      // 環境時計基準＋強さ平滑化(踏む/離れる瞬間に炭火と湯気が跳ばない)
      const envMs = (typeof (window as any).fieldEnvTimeSec === 'function')
        ? (window as any).fieldEnvTimeSec() * 1000 : now;
      if (g.mesh) {
        if (typeof g.mesh.userData._grillHeat !== 'number') {
          g.mesh.userData._grillHeat = onThis ? 1 : 0;
        }
        g.mesh.userData._grillHeat += ((onThis ? 1 : 0) - g.mesh.userData._grillHeat)
          * (1 - Math.exp(-5 * Math.max(0, dt)));
      }
      const heat = g.mesh?.userData?._grillHeat ?? (onThis ? 1 : 0);
      if (embers?.material) {
        // 周波数を実時間へ掛けると強さ変更で位相が跳ぶためdt積算する
        if (g.mesh && typeof g.mesh.userData._emberPhase !== 'number') {
          g.mesh.userData._emberPhase = i * 1.7;
        }
        if (g.mesh) g.mesh.userData._emberPhase += Math.max(0, dt) * (8 + 4 * heat);
        const emberPhase = g.mesh?.userData?._emberPhase ?? i * 1.7;
        const coolIntensity = 1.0 + Math.sin(emberPhase) * 0.25;
        const hotIntensity = 1.45 + Math.sin(emberPhase) * 0.3;
        embers.material.emissiveIntensity = coolIntensity + (hotIntensity - coolIntensity) * heat;
      }
      animateStage7Steam(g.mesh, envMs, onThis ? 1 : 0.45, dt);
      if (!stage7GrillHintShown && Math.hypot(dx, dz) < 4.5) {
        stage7GrillHintShown = true;
        if (typeof window.showToast === 'function') window.showToast('鉄板。踏むと跳ねて、敵が寄ってくる');
      }
    }
    const next = stage7GrillNextState(stage7GrillWasOn, onGrill, stage7GrillTimer, dt, airborne);
    stage7GrillTimer = next.timer;
    stage7GrillWasOn = next.onGrill;
    if (next.attract && activeGrill) triggerStage7Grill(activeGrill);
    if (onGrill) {
      stage7GrillOffTimer = 0;
    } else if (stage7LuredEnemies.length) {
      stage7GrillOffTimer += dt;
      if (stage7GrillOffTimer >= STAGE7_GRILL_RELEASE_SECONDS) {
        releaseStage7LuredEnemies();
        stage7GrillOffTimer = 0;
      }
    }
  }

  // --- ポップコーン: 周期と飛翔 ---
  if (stage7Popcorns.length) {
    stage7PopcornClock += dt;
    if (stage7PopcornCooldown > 0) stage7PopcornCooldown = Math.max(0, stage7PopcornCooldown - dt);
    for (const pop of stage7Popcorns) {
      const phase = stage7PopcornPhaseAt(stage7PopcornClock, pop.offset);
      const kernel = pop.mesh?.userData?.kernel;
      const puff = pop.mesh?.userData?.puff;
      const dist = Math.hypot(player.position.x - pop.x, player.position.z - pop.z);
      if (!pop.hintShown && dist < 4) {
        pop.hintShown = true;
        if (typeof window.showToast === 'function') window.showToast('ポップコーン。弾ける瞬間に乗ると跳ぶ');
      }
      const envMs = (typeof (window as any).fieldEnvTimeSec === 'function')
        ? (window as any).fieldEnvTimeSec() * 1000 : now;
      if (phase === 'heat') {
        const ph = ((stage7PopcornClock + pop.offset) % STAGE7_POPCORN_PERIOD + STAGE7_POPCORN_PERIOD) % STAGE7_POPCORN_PERIOD;
        const heatT = Math.min(1, ph / STAGE7_POPCORN_POP_AT);
        animateStage7Steam(pop.mesh, envMs, 0.4 + heatT * 0.4, dt);
        if (kernel) {
          kernel.visible = true;
          // 周期の頭で粒が二値出現しないよう、最初だけ小さい(loop57)
          const kernelIn = stage7PopcornKernelIn01(ph);
          kernel.scale.set(
            (1 + heatT * 0.35) * kernelIn,
            (1.25 + heatT * 0.4) * kernelIn,
            (1 + heatT * 0.35) * kernelIn);
          kernel.position.x = Math.sin(envMs * 0.05) * stage7PopcornShakeAmp(heatT);
        }
        if (puff) puff.visible = false;
      } else {
        animateStage7Steam(pop.mesh, envMs, 1, dt);
        if (kernel) kernel.visible = false;
        if (puff) {
          const popPh = ((stage7PopcornClock + pop.offset) % STAGE7_POPCORN_PERIOD + STAGE7_POPCORN_PERIOD) % STAGE7_POPCORN_PERIOD;
          puff.visible = true;
          puff.scale.setScalar(stage7PopcornPuffScale01(popPh - STAGE7_POPCORN_POP_AT));
        }
        // 弾ける瞬間 (弾けている間) に乗っていれば飛ぶ。乗り損ねても次の周期が来る
        if (dist < 1.3 && stage7PopcornCooldown <= 0) {
          startStage7PopcornFlight(pop);
          pop.prevPhase = phase;
          break;
        }
      }
      pop.prevPhase = phase;
    }
    if (stage7PopcornFlight) return;
  }

  // --- 火柱: 周期と通行ブロック (冷蔵室では周期が止まる) ---
  if (stage7FlamePillars.length) {
    const inColdRoom = !!stage7ColdRoom &&
      Math.hypot(player.position.x - stage7ColdRoom.x, player.position.z - stage7ColdRoom.z) < 3.2;
    if (!inColdRoom) stage7FlameClock += dt;
    if (inColdRoom && !stage7ColdHintShown) {
      stage7ColdHintShown = true;
      if (typeof window.showToast === 'function') window.showToast('冷蔵室。火柱は止まっている');
    }
    for (const pillar of stage7FlamePillars) {
      const state = stage7FlameStateAt(stage7FlameClock, pillar.offset);
      const flame = pillar.mesh?.userData?.flame;
      const envMs = (typeof (window as any).fieldEnvTimeSec === 'function')
        ? (window as any).fieldEnvTimeSec() * 1000 : now;
      const targetY = state === 'erupt' ? 0.95 + Math.sin(envMs * 0.02 + pillar.offset) * 0.07
        : state === 'warn' ? 0.3 + Math.sin(envMs * 0.03) * 0.06
        : 0.04;
      // 2026/12/16 修正(モーション点検ループ21): min(1, dt*10) は低FPSで
      // 吸着し収束がフレームレート依存だった。60fps時の係数に一致する
      // 指数係数(fieldFrameRateLerpK)へ。周期・目標高さ・押し出しは不変。
      if (flame) {
        const flameK = typeof (window as any).fieldFrameRateLerpK === 'function'
          ? (window as any).fieldFrameRateLerpK(dt)
          : 1 - Math.exp(-10.9396 * Math.max(0, dt || 0));
        flame.scale.y += (targetY - flame.scale.y) * flameK;
      }
      const dist = Math.hypot(player.position.x - pillar.x, player.position.z - pillar.z);
      if (!pillar.hintShown && dist < 5) {
        pillar.hintShown = true;
        if (typeof window.showToast === 'function') window.showToast('火柱。当たると吹き飛ぶ');
      }
      // 噴いている間は通れない (ダメージなし)
      if (state === 'erupt' && dist < STAGE7_FLAME_BLOCK_RADIUS) {
        // 2026/12/16 変更(ノックバック第2弾): 旧・柱の外への瞬間押し出しを
        // 吹き飛びへ置き換え。無敵1.0秒で連続ヒットしない。壁に阻まれて
        // 吹き飛び後も柱の中に残った場合だけ、従来の押し出しを
        // フォールバックとして使う (吹き飛び中は重ねない)
        const kbActive = typeof (window as any).isTrapKnockbackActive === 'function'
          && (window as any).isTrapKnockbackActive();
        if (!kbActive && !stage7StartKnockback('flame', pillar.x, pillar.z)) {
          if (dist > 0.001) {
            const push = STAGE7_FLAME_BLOCK_RADIUS / dist;
            player.position.x = pillar.x + (player.position.x - pillar.x) * push;
            player.position.z = pillar.z + (player.position.z - pillar.z) * push;
          } else {
            player.position.z = pillar.z - STAGE7_FLAME_BLOCK_RADIUS;
          }
        }
      }
    }
  }

  // --- 網を踏んだときの湯気の噴き出し ---
  if (stage7SteamBursts.length) {
    for (let i = stage7SteamBursts.length - 1; i >= 0; i--) {
      const s = stage7SteamBursts[i]!;
      s.t += dt;
      if (s.t < 0) { s.mesh.visible = false; continue; }
      s.mesh.visible = true;
      s.mesh.position.y += dt * 1.6;
      // 2026/12/16 修正(モーション点検ループ17): 出た瞬間に不透明度0.6・
      // 等倍で二値出現していた。最初の0.15秒だけ濃さと大きさを寄せる
      // (上昇速度・寿命1.1秒は不変)。
      const burstIn = stage7PuffIn01(s.t); // loop42: 線形の両端速度跳びを包絡で消す
      s.mesh.scale.setScalar((1 + s.t * 1.1) * (0.55 + 0.45 * burstIn));
      if (s.mesh.material) s.mesh.material.opacity = stage7SteamBurstOpacity01(s.t); // loop45: 線形の尾を包絡へ
      if (s.t > 1.1) {
        disposeStage7Puff(s.mesh);
        stage7SteamBursts.splice(i, 1);
      }
    }
  }

  // --- 炭の煙 ---
  if (stage7SmokePuffs.length) {
    for (let i = stage7SmokePuffs.length - 1; i >= 0; i--) {
      const s = stage7SmokePuffs[i]!;
      s.t += dt;
      if (s.t < 0) { s.mesh.visible = false; continue; }
      s.mesh.visible = true;
      s.mesh.position.y += dt * 1.1;
      // 同上(炭の煙): 出た瞬間の二値出現を最初の0.15秒で寄せる
      const smokeIn = stage7PuffIn01(s.t); // loop42: 同上
      s.mesh.scale.setScalar((1 + s.t * 0.8) * (0.55 + 0.45 * smokeIn));
      if (s.mesh.material) s.mesh.material.opacity = stage7SmokeOpacity01(s.t); // loop45: 同上
      if (s.t > 1.3) {
        disposeStage7Puff(s.mesh);
        stage7SmokePuffs.splice(i, 1);
      }
    }
  }

  // --- 隠し(深): 鉄板テーブルの受け取り ---
  if (stage7IronTableRoom) {
    const flags = (window as any).storyFlags || {};
    if (!flags.stage7F2IronTable) {
      const dist = Math.hypot(player.position.x - stage7IronTableRoom.x, player.position.z - stage7IronTableRoom.z);
      if (dist < 2.2) {
        flags.stage7F2IronTable = true;
        (window as any).storyFlags = flags;
        if (typeof window.grantDecorationItem === 'function') window.grantDecorationItem('irontable', 1);
        if (typeof window.showDialogueOnce === 'function') {
          window.showDialogueOnce('stage7-f2-iron-table-memo', [
            { name: '', text: '鉄板テーブルを見つけた！ 島に飾れる家具だ。' },
            { name: '', text: '栄養メモ： 鉄板で焼くと 肉のうまみが閉じ込められる。焼きすぎには注意。' },
          ]);
        }
      }
    }
  }
}
window.updateStage7Gimmicks = updateStage7Gimmicks;
// 撮影・検証用 (getMazeTrapsDebug と同じ作法)
(window as any).getStage7GrillDebug = () => ({
  cells: stage7GrillCells.map(g => ({ x: g.x, z: g.z, r: g.r, c: g.c })),
  popcorns: stage7Popcorns.map(p => ({ x: p.x, z: p.z, landX: p.landX, landZ: p.landZ })),
  flamePillars: stage7FlamePillars.map(p => ({ x: p.x, z: p.z, r: p.r, c: p.c })),
  flameClock: stage7FlameClock,
  popcornClock: stage7PopcornClock,
  popcornFlight: stage7PopcornFlight ? { ...stage7PopcornFlight } : null,
  luredCount: stage7LuredEnemies.length,
  grillTimer: stage7GrillTimer,
  grillWasOn: stage7GrillWasOn,
  enemies: (typeof enemies !== 'undefined' && Array.isArray(enemies))
    ? enemies.map((e: any, i: number) => ({ i, x: e?.mesh?.position?.x, z: e?.mesh?.position?.z, lured: !!e?.stage7Lured, guard: !!e?.isGuardBoss }))
    : null,
});
// 撮影・検証用: 敵の退避と寄せ対象の配置
(window as any).stage7DebugMoveEnemy = (index: number, x: number, z: number) => {
  if (typeof enemies === 'undefined' || !Array.isArray(enemies)) return false;
  const e: any = enemies[index];
  if (!e || !e.mesh) return false;
  e.mesh.position.set(x, 0, z);
  e.homeX = x; e.homeZ = z;
  return true;
};
