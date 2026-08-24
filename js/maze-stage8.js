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
const STAGE8_VILLAGE_SEED = 880400;
const STAGE8_F1_SEED = 880401;
const STAGE8_F2_SEED = 880402;
let   stage8Floor     = 1;

/** 焼きたてパンのあたたかい香りがただよう、きつね色主体のやわらかい雰囲気に切り替える */
function setBakeryAtmosphere() {
  scene.fog.color.setHex(0x4a3418);
  scene.fog.near = 8;
  scene.fog.far  = 28;
  scene.background.setHex(0x3a2612);
  hemi.intensity = 0.8;
  sun.intensity  = 0.5;
}

/** ステージ8の入り口 (島から選ぶと、まず村マップから始まる) */
function setupStage8() {
  captureUsesLeft = MAX_CAPTURE_USES;
  setRaftVisual(false); // 他ステージから戻ってきた場合に備えてイカダを外す
  setupStageVillage(8, {
    seed: STAGE8_VILLAGE_SEED,
    atmosphereFn: setBakeryAtmosphere,
    wallColor: 0xa87840,
    // 2026/08/17 修正: 村エリアはダンジョン探索と同じ曲だと無機質なので、村専用BGMに変更
    bgm: BGM_PATHS.village,
    enterDungeon: setupStage8Floor1,
  });
}

function setupStage8Floor1() {
  currentStageNo = 8;
  currentMapMode = 'stage';
  stage8Floor = 1;

  if (typeof playBgm === 'function') playBgm(getStageBgm(8));
  withSeededRandom(STAGE8_F1_SEED, () => {
    clearStageObjects();
    setupMazeFloor();
    setBakeryAtmosphere();

    // 壁は焼きたてパンの生地をイメージしたきつね色に
    wallMat.color.setHex(0xa87840);
    mazeFloorMat.color.setHex(0x543c20); // 2026/08/15 追加: 未設定だった地面色を壁色から統一的に補完

    const grid      = generateMaze(MAZE_COLS, MAZE_ROWS);
    const stairCell = findFarthestCell(grid, MAZE_COLS, MAZE_ROWS);
    braidMaze(grid, MAZE_COLS, MAZE_ROWS);
    resetExploration(grid, 'ステージ8 (1かい)');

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
      () => Math.random() < 0.5 ? buildLeafyTreeProp(0xd8a850, 0x6a4a28) : buildBerryBushProp(0x7a8a3a, 0xf0d888),
      { density: 0.3, excludeCells: [{ r: 0, c: 0 }] });

    // プレイヤーをスタート位置へ
    const startX = cellToWorldX(0), startZ = cellToWorldZ(0);
    player.position.set(startX, 0, startZ);
    player.rotation.y = 0;
    fieldPartyModels.forEach((m, i) => {
      m.position.set(startX, 0, startZ - 1.3 * (i + 1));
    });

    // (2026/08/13: 村人NPC・小屋は廃止。このステージの村エリアには何も置かない方針)

    // 雑魚敵 9体 (1階。パン屋さんの島専用の5種からランダム)
    const usedCells = new Set([`0,0`, `${stairCell.r},${stairCell.c}`]);
    let spawned = 0, guard = 0;
    while (spawned < 9 && guard < 500) {
      guard++;
      const r = Math.floor(Math.random() * MAZE_ROWS);
      const c = Math.floor(Math.random() * MAZE_COLS);
      const key = `${r},${c}`;
      if (usedCells.has(key)) continue;
      usedCells.add(key);
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), [30, 31, 32, 33, 34]);
      spawned++;
    }

    // 2かいへの階段
    spawnBossGate(cellToWorldX(stairCell.c), cellToWorldZ(stairCell.r), {
      kind: 'stairs',
      label: '2かいへ すすみますか？',
      desc:  'パン屋さんの島 2かいへの かいだんだ',
      nextAction: () => setupStage8Floor2(),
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
      spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage8-f1-chest-${r}-${c}`);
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
        placeHiddenStageSecret(cellToWorldX(c), cellToWorldZ(r), { kind: 'chest', id: `stage8-f1-secret-${r}-${c}` });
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
        spawnCorridorEntrance(cellToWorldX(c), cellToWorldZ(r), 8);
        break;
      }
    }

    // 装飾: 焼きたてパンのかご・小麦粉の袋 (2026/08/13 追加)
    for (let i = 0; i < 10; i++) {
      const r = Math.floor(Math.random() * MAZE_ROWS);
      const c = Math.floor(Math.random() * MAZE_COLS);
      const key = `${r},${c}`;
      if (chestUsed.has(key)) continue;
      const decor = (Math.random() < 0.6)
        ? buildBreadBasketDecor(cellToWorldX(c) + (Math.random() - 0.5) * 1.5, cellToWorldZ(r) + (Math.random() - 0.5) * 1.5)
        : buildFlourSackDecor(cellToWorldX(c) + (Math.random() - 0.5) * 1.5, cellToWorldZ(r) + (Math.random() - 0.5) * 1.5);
      scene.add(decor);
      stageDecorations.push(decor);
    }

    // 松明 (通路を照らす明かり。焼きたてのあたたかさを出すため多めに配置)
    for (let i = 0; i < 12; i++) {
      const r = Math.floor(Math.random() * MAZE_ROWS);
      const c = Math.floor(Math.random() * MAZE_COLS);
      spawnTorch(
        cellToWorldX(c) + (Math.random() - 0.5) * 1.6,
        cellToWorldZ(r) + (Math.random() - 0.5) * 1.6
      );
    }
  });

  // 2026/08/16 追加: のんびりした空気に触れる一幕(初回のみ)
  if (typeof showDialogueOnce === 'function' && typeof STORY !== 'undefined' && STORY.stage8FloorOneMood) {
    scopedStoryTimeout(() => showDialogueOnce('seenStage8FloorOneMood', STORY.stage8FloorOneMood), 400);
  }
}

/** ステージ8・2階 (奥に固定の宝箱と、大あくびフランスパン将軍への本当のボスゲート) */
function setupStage8Floor2() {
  currentStageNo = 8;
  currentMapMode = 'stage';
  stage8Floor = 2;

  if (typeof playBgm === 'function') playBgm(getStageBgm(8));
  withSeededRandom(STAGE8_F2_SEED, () => {
    clearStageObjects();
    setupMazeFloor();
    setBakeryAtmosphere();

    // 2階は厨房の奥、オーブンに近づくイメージで壁色をより濃く
    wallMat.color.setHex(0x7a5228);
    mazeFloorMat.color.setHex(0x3d2914); // 2026/08/15 追加

    const grid     = generateMaze(MAZE_COLS, MAZE_ROWS);
    const bossCell = findFarthestCell(grid, MAZE_COLS, MAZE_ROWS);
    const deepCell = findSecondFarthestCell(grid, MAZE_COLS, MAZE_ROWS, bossCell.r, bossCell.c);
    braidMaze(grid, MAZE_COLS, MAZE_ROWS);
    resetExploration(grid, 'ステージ8 (2かい)');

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
      () => Math.random() < 0.5 ? buildLeafyTreeProp(0xd8a850, 0x6a4a28) : buildBerryBushProp(0x7a8a3a, 0xf0d888),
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
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), [30, 31, 32, 33, 34]);
      spawned++;
    }

    // ボスの間へのゲート (大あくびフランスパン将軍)
    spawnBossGate(cellToWorldX(bossCell.c), cellToWorldZ(bossCell.r), {
      label: '大あくびフランスパン将軍が 待ちうけている…！ すすみますか？',
      desc:  'この先に入ると、たおすまで もどれません',
    });

    // 固定の宝箱 (奥のいちばん深いセルに固定配置)
    spawnChest(cellToWorldX(deepCell.c), cellToWorldZ(deepCell.r), false, 'stage8-f2-fixed-chest');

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
        spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage8-f2-chest-${r}-${c}`);
        break;
      }
    }

    // いやしのいずみ (ボスアリーナ入場直後(ゲート後)に1箇所だけ置く方式のため、ここでは配置しない)

    // 装飾: 厨房の奥らしく、小麦粉の袋を中心に配置 (2026/08/13 追加)
    for (let i = 0; i < 8; i++) {
      const r = Math.floor(Math.random() * MAZE_ROWS);
      const c = Math.floor(Math.random() * MAZE_COLS);
      const key = `${r},${c}`;
      if (chestUsed.has(key)) continue;
      const decor = (Math.random() < 0.4)
        ? buildBreadBasketDecor(cellToWorldX(c) + (Math.random() - 0.5) * 1.5, cellToWorldZ(r) + (Math.random() - 0.5) * 1.5)
        : buildFlourSackDecor(cellToWorldX(c) + (Math.random() - 0.5) * 1.5, cellToWorldZ(r) + (Math.random() - 0.5) * 1.5);
      scene.add(decor);
      stageDecorations.push(decor);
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

  // 2026/08/16 追加: 寝息に気づく一幕(初回のみ)
  if (typeof showDialogueOnce === 'function' && typeof STORY !== 'undefined' && STORY.stage8FloorTwoMood) {
    scopedStoryTimeout(() => showDialogueOnce('seenStage8FloorTwoMood', STORY.stage8FloorTwoMood), 400);
  }
}
