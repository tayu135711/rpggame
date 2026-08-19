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
const STAGE7_VILLAGE_SEED = 780400;
const STAGE7_F1_SEED = 780401;
const STAGE7_F2_SEED = 780402;
let   stage7Floor     = 1;

/** 溶岩グリルの熱気がこもる、赤黒く引き締まった雰囲気に切り替える */
function setGrillAtmosphere() {
  scene.fog.color.setHex(0x2a1410);
  scene.fog.near = 6;
  scene.fog.far  = 24;
  scene.background.setHex(0x1c0d0a);
  hemi.intensity = 0.5;
  sun.intensity  = 0.3;
}

/** ステージ7の入り口 (島から選ぶと、まず村マップから始まる) */
function setupStage7() {
  captureUsesLeft = MAX_CAPTURE_USES;
  setRaftVisual(false); // 他ステージから戻ってきた場合に備えてイカダを外す
  setupStageVillage(7, {
    seed: STAGE7_VILLAGE_SEED,
    atmosphereFn: setGrillAtmosphere,
    wallColor: 0x3a2018,
    // 2026/08/17 修正: 村エリアはダンジョン探索と同じ曲だと無機質なので、村専用BGMに変更
    bgm: BGM_PATHS.village,
    enterDungeon: setupStage7Floor1,
  });
}

function setupStage7Floor1() {
  currentStageNo = 7;
  currentMapMode = 'stage';
  stage7Floor = 1;

  if (typeof playBgm === 'function') playBgm(getStageBgm(7));
  withSeededRandom(STAGE7_F1_SEED, () => {
    clearStageObjects();
    setupMazeFloor();
    setGrillAtmosphere();

    // 壁は炭火グリルの焦げた鉄板をイメージした色に
    wallMat.color.setHex(0x3a2018);
    mazeFloorMat.color.setHex(0x1d100c); // 2026/08/15 追加: 未設定だった地面色を壁色から統一的に補完

    const grid      = generateMaze(MAZE_COLS, MAZE_ROWS);
    const stairCell = findFarthestCell(grid, MAZE_COLS, MAZE_ROWS);
    braidMaze(grid, MAZE_COLS, MAZE_ROWS);
    resetExploration(grid, 'ステージ7 (1かい)');

    // 壁を配置
    for (let r = 0; r < MAZE_ROWS; r++) {
      for (let c = 0; c < MAZE_COLS; c++) {
        const cell = grid[r][c];
        const cx   = cellToWorldX(c);
        const cz   = cellToWorldZ(r);
        if (cell.walls.N) addWallSegment(cx, cz - CELL / 2, CELL, WALL_THICKNESS);
        if (cell.walls.S) addWallSegment(cx, cz + CELL / 2, CELL, WALL_THICKNESS);
        if (cell.walls.E) addWallSegment(cx + CELL / 2, cz, WALL_THICKNESS, CELL);
        if (cell.walls.W) addWallSegment(cx - CELL / 2, cz, WALL_THICKNESS, CELL);
      }
    }

    // 壁際に装飾を散らして雰囲気を出す(2026/08/15 追加)
    scatterMazeDecorations(grid, MAZE_COLS, MAZE_ROWS,
      () => buildRockClusterProp(0x4a2a22),
      { density: 0.3, excludeCells: [{ r: 0, c: 0 }] });

    // プレイヤーをスタート位置へ
    const startX = cellToWorldX(0), startZ = cellToWorldZ(0);
    player.position.set(startX, 0, startZ);
    player.rotation.y = 0;
    fieldPartyModels.forEach((m, i) => {
      m.position.set(startX, 0, startZ - 1.3 * (i + 1));
    });

    // (2026/08/13: 村人NPC・小屋は廃止。このステージの村エリアには何も置かない方針)

    // 釣りゲート (2026/08/15 追加): ステージ6と同じ仕組みを流用し、スタート地点(0,0)の
    // 開いている出口をすべて塞ぐ形で釣り場+関門を設置する。魚を釣るまでこの先へ進めない。
    // (スイートポテトがステージ6→7の解放時に「次は竿がないとクリアできない」と予告している)
    {
      const startCell = grid[0][0];
      const dirs = [
        { key: 'N', open: !startCell.walls.N, cx: startX,          cz: startZ - CELL / 2, w: CELL,           d: WALL_THICKNESS, spotX: startX,        spotZ: startZ - CELL * 0.7 },
        { key: 'S', open: !startCell.walls.S, cx: startX,          cz: startZ + CELL / 2, w: CELL,           d: WALL_THICKNESS, spotX: startX,        spotZ: startZ + CELL * 0.7 },
        { key: 'E', open: !startCell.walls.E, cx: startX + CELL/2, cz: startZ,            w: WALL_THICKNESS, d: CELL,           spotX: startX + CELL * 0.7, spotZ: startZ },
        { key: 'W', open: !startCell.walls.W, cx: startX - CELL/2, cz: startZ,            w: WALL_THICKNESS, d: CELL,           spotX: startX - CELL * 0.7, spotZ: startZ },
      ];
      const openDirs = dirs.filter(d => d.open);
      if (openDirs.length > 0) {
        placeMazeFishingGate(openDirs[0].spotX, openDirs[0].spotZ, openDirs.map(d => ({ cx: d.cx, cz: d.cz, w: d.w, d: d.d })));
      }
    }

    // 雑魚敵 9体 (1階。焼肉のしま専用の5種からランダム)
    const usedCells = new Set([`0,0`, `${stairCell.r},${stairCell.c}`]);
    let spawned = 0, guard = 0;
    while (spawned < 9 && guard < 500) {
      guard++;
      const r = Math.floor(Math.random() * MAZE_ROWS);
      const c = Math.floor(Math.random() * MAZE_COLS);
      const key = `${r},${c}`;
      if (usedCells.has(key)) continue;
      usedCells.add(key);
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), [24, 25, 26, 27, 28]);
      spawned++;
    }

    // 2かいへの階段
    spawnBossGate(cellToWorldX(stairCell.c), cellToWorldZ(stairCell.r), {
      kind: 'stairs',
      label: '2かいへ すすみますか？',
      desc:  '焼肉のしま 2かいへの かいだんだ',
      nextAction: () => setupStage7Floor2(),
    });

    // 宝箱2個
    const chestUsed = new Set([`0,0`, `${stairCell.r},${stairCell.c}`]);
    let chestSpawned = 0, chestGuard = 0;
    while (chestSpawned < 2 && chestGuard < 500) {
      chestGuard++;
      const r = Math.floor(Math.random() * MAZE_ROWS);
      const c = Math.floor(Math.random() * MAZE_COLS);
      const key = `${r},${c}`;
      if (chestUsed.has(key)) continue;
      chestUsed.add(key);
      spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage7-f1-chest-${r}-${c}`);
      chestSpawned++;
    }

    // 隠し宝箱 (Zキー/決定で調べると出現)
    {
      let secretGuard = 0;
      while (secretGuard < 500) {
        secretGuard++;
        const r = Math.floor(Math.random() * MAZE_ROWS);
        const c = Math.floor(Math.random() * MAZE_COLS);
        const key = `${r},${c}`;
        if (chestUsed.has(key)) continue;
        chestUsed.add(key);
        placeHiddenStageSecret(cellToWorldX(c), cellToWorldZ(r), { kind: 'chest', id: `stage7-f1-secret-${r}-${c}` });
        break;
      }
    }

    // 学びの回廊 入口 (16シート参照。ステージごとに1箇所)
    {
      let corridorGuard = 0;
      while (corridorGuard < 500) {
        corridorGuard++;
        const r = Math.floor(Math.random() * MAZE_ROWS);
        const c = Math.floor(Math.random() * MAZE_COLS);
        const key = `${r},${c}`;
        if (chestUsed.has(key)) continue;
        chestUsed.add(key);
        spawnCorridorEntrance(cellToWorldX(c), cellToWorldZ(r), 7);
        break;
      }
    }

    // 装飾: 炭火の岩(makeRockを流用し、グリルの下に散らばる炭のイメージ)
    for (let i = 0; i < 12; i++) {
      const r = Math.floor(Math.random() * MAZE_ROWS);
      const c = Math.floor(Math.random() * MAZE_COLS);
      const coal = makeRock(
        cellToWorldX(c) + (Math.random() - 0.5) * 1.5,
        cellToWorldZ(r) + (Math.random() - 0.5) * 1.5
      );
      scene.add(coal);
      stageDecorations.push(coal);
    }

    // 松明 (通路を照らす明かり。灼熱の演出として他ステージより多めに配置)
    for (let i = 0; i < 12; i++) {
      const r = Math.floor(Math.random() * MAZE_ROWS);
      const c = Math.floor(Math.random() * MAZE_COLS);
      spawnTorch(
        cellToWorldX(c) + (Math.random() - 0.5) * 1.6,
        cellToWorldZ(r) + (Math.random() - 0.5) * 1.6
      );
    }
  });

  // 2026/08/16 追加: 熱気に面食らう一幕(初回のみ)
  if (typeof showDialogueOnce === 'function' && typeof STORY !== 'undefined' && STORY.stage7FloorOneMood) {
    scopedStoryTimeout(() => showDialogueOnce('seenStage7FloorOneMood', STORY.stage7FloorOneMood), 400);
  }
}

/** ステージ7・2階 (奥に固定の宝箱と、溶岩ステーキ王への本当のボスゲート) */
function setupStage7Floor2() {
  currentStageNo = 7;
  currentMapMode = 'stage';
  stage7Floor = 2;

  if (typeof playBgm === 'function') playBgm(getStageBgm(7));
  withSeededRandom(STAGE7_F2_SEED, () => {
    clearStageObjects();
    setupMazeFloor();
    setGrillAtmosphere();

    // 2階はさらに炉心に近づくイメージで、壁色をより暗く赤黒く
    wallMat.color.setHex(0x2a1410);
    mazeFloorMat.color.setHex(0x150a08); // 2026/08/15 追加

    const grid     = generateMaze(MAZE_COLS, MAZE_ROWS);
    const bossCell = findFarthestCell(grid, MAZE_COLS, MAZE_ROWS);
    const deepCell = findSecondFarthestCell(grid, MAZE_COLS, MAZE_ROWS, bossCell.r, bossCell.c);
    braidMaze(grid, MAZE_COLS, MAZE_ROWS);
    resetExploration(grid, 'ステージ7 (2かい)');

    // 壁を配置
    for (let r = 0; r < MAZE_ROWS; r++) {
      for (let c = 0; c < MAZE_COLS; c++) {
        const cell = grid[r][c];
        const cx   = cellToWorldX(c);
        const cz   = cellToWorldZ(r);
        if (cell.walls.N) addWallSegment(cx, cz - CELL / 2, CELL, WALL_THICKNESS);
        if (cell.walls.S) addWallSegment(cx, cz + CELL / 2, CELL, WALL_THICKNESS);
        if (cell.walls.E) addWallSegment(cx + CELL / 2, cz, WALL_THICKNESS, CELL);
        if (cell.walls.W) addWallSegment(cx - CELL / 2, cz, WALL_THICKNESS, CELL);
      }
    }

    // 壁際に装飾を散らして雰囲気を出す(2026/08/15 追加)
    scatterMazeDecorations(grid, MAZE_COLS, MAZE_ROWS,
      () => buildRockClusterProp(0x4a2a22),
      { density: 0.3, excludeCells: [{ r: 0, c: 0 }] });

    // プレイヤーは階段を上がってきた位置からスタート
    const startX = cellToWorldX(0), startZ = cellToWorldZ(0);
    player.position.set(startX, 0, startZ);
    player.rotation.y = 0;
    fieldPartyModels.forEach((m, i) => {
      m.position.set(startX, 0, startZ - 1.3 * (i + 1));
    });

    // 雑魚敵 11体 (2階は1階より手強い布陣)
    const usedCells = new Set([`0,0`, `${bossCell.r},${bossCell.c}`, `${deepCell.r},${deepCell.c}`]);
    let spawned = 0, guard = 0;
    while (spawned < 11 && guard < 500) {
      guard++;
      const r = Math.floor(Math.random() * MAZE_ROWS);
      const c = Math.floor(Math.random() * MAZE_COLS);
      const key = `${r},${c}`;
      if (usedCells.has(key)) continue;
      usedCells.add(key);
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), [24, 25, 26, 27, 28]);
      spawned++;
    }

    // ボスの間へのゲート (溶岩ステーキ王)
    spawnBossGate(cellToWorldX(bossCell.c), cellToWorldZ(bossCell.r), {
      label: '溶岩ステーキ王が 待ちうけている…！ すすみますか？',
      desc:  'この先に入ると、たおすまで もどれません',
    });

    // 固定の宝箱 (奥のいちばん深いセルに固定配置)
    spawnChest(cellToWorldX(deepCell.c), cellToWorldZ(deepCell.r), false, 'stage7-f2-fixed-chest');

    // 追加の宝箱1個
    const chestUsed = new Set([`0,0`, `${bossCell.r},${bossCell.c}`, `${deepCell.r},${deepCell.c}`]);
    {
      let chestGuard = 0;
      while (chestGuard < 500) {
        chestGuard++;
        const r = Math.floor(Math.random() * MAZE_ROWS);
        const c = Math.floor(Math.random() * MAZE_COLS);
        const key = `${r},${c}`;
        if (chestUsed.has(key)) continue;
        chestUsed.add(key);
        spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage7-f2-chest-${r}-${c}`);
        break;
      }
    }

    // いやしのいずみ (ボスアリーナ入場直後(ゲート後)に1箇所だけ置く方式のため、ここでは配置しない)

    // 装飾: 炭火の岩
    for (let i = 0; i < 12; i++) {
      const r = Math.floor(Math.random() * MAZE_ROWS);
      const c = Math.floor(Math.random() * MAZE_COLS);
      const coal = makeRock(
        cellToWorldX(c) + (Math.random() - 0.5) * 1.5,
        cellToWorldZ(r) + (Math.random() - 0.5) * 1.5
      );
      scene.add(coal);
      stageDecorations.push(coal);
    }

    // 松明 (通路を照らす明かり)
    for (let i = 0; i < 12; i++) {
      const r = Math.floor(Math.random() * MAZE_ROWS);
      const c = Math.floor(Math.random() * MAZE_COLS);
      spawnTorch(
        cellToWorldX(c) + (Math.random() - 0.5) * 1.6,
        cellToWorldZ(r) + (Math.random() - 0.5) * 1.6
      );
    }
  });

  // 2026/08/16 追加: 溶岩ステーキ王の匂いに気づく一幕(初回のみ)
  if (typeof showDialogueOnce === 'function' && typeof STORY !== 'undefined' && STORY.stage7FloorTwoMood) {
    scopedStoryTimeout(() => showDialogueOnce('seenStage7FloorTwoMood', STORY.stage7FloorTwoMood), 400);
  }
}
