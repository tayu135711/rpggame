/* =========================================================
   maze-stage6.js — ステージ6: 魚介のしま
   (2026/08/04 新規追加)
   依存: maze-render.js, maze-generate.js
   テーマ: お寿司・海の幸。1階の入り口に「釣りゲート」を設置し、
   つりざお・えさで魚を釣らないと先に進めない関門にしている(仕様書6シートNo.12)。
========================================================= */

/* ---------------------------------------------------------
   ステージ6: 魚介のしま
   雑魚はお寿司・揚げ物系5種、ボスは「うに大王」。
--------------------------------------------------------- */
const STAGE6_VILLAGE_SEED = 680400;
const STAGE6_F1_SEED = 680401;
const STAGE6_F2_SEED = 680402;
let   stage6Floor     = 1;

/** 港・市場らしい、あたたかみのある海辺の雰囲気に切り替える */
function setHarborAtmosphere() {
  scene.fog.color.setHex(0x3a5a52);
  scene.fog.near = 8;
  scene.fog.far  = 28;
  scene.background.setHex(0x2a4a48);
  hemi.intensity = 0.7;
  sun.intensity  = 0.4;
}

/** ステージ6の入り口 (島から選ぶと、まず村マップから始まる) */
function setupStage6() {
  captureUsesLeft = MAX_CAPTURE_USES;
  setRaftVisual(false); // ステージ4から戻ってきた場合に備えてイカダを外す
  setupStageVillage(6, {
    seed: STAGE6_VILLAGE_SEED,
    atmosphereFn: setHarborAtmosphere,
    wallColor: 0x5a4a36,
    // 2026/08/17 修正: 村エリアはダンジョン探索と同じ曲だと無機質なので、村専用BGMに変更
    bgm: BGM_PATHS.village,
    enterDungeon: setupStage6Floor1,
    decorateFn: decorateStage6Village,
  });
}

/**
 * ステージ6の村エリア専用の小物配置 (2026/08/13 追加)
 * 花やパラソルは置かず、働く漁港らしい小物だけで構成する方針。
 * 石灯籠を四隅、木箱+浮き球の山を3箇所、干した漁網を2箇所。
 */
function decorateStage6Village(startX, startZ, half) {
  // 石灯籠を四隅に(壁からは少し離す)
  const cornerInset = half - 1.5;
  [[-cornerInset, -cornerInset], [cornerInset, -cornerInset], [-cornerInset, cornerInset], [cornerInset, cornerInset]]
    .forEach(([x, z]) => {
      const lantern = buildStoneLantern();
      lantern.position.set(x, 0, z);
      scene.add(lantern);
      stageDecorations.push(lantern);
      obstacles.push({ x, z, r: 0.45 });
    });

  // 木箱+浮き球の山を3箇所
  const crateSpots = [
    { x: -3.8, z: 0.4 },
    { x: 4.0,  z: -1.8 },
    { x: 1.8,  z: 2.6 },
  ];
  crateSpots.forEach(spot => {
    const stack = buildCrateBuoyStack();
    stack.position.set(spot.x, 0, spot.z);
    stack.rotation.y = Math.random() * Math.PI * 2;
    scene.add(stack);
    stageDecorations.push(stack);
    obstacles.push({ x: spot.x, z: spot.z, r: 0.85 });
  });

  // 干した漁網を2箇所(支柱の並ぶ向きに合わせてrotation.yを振る)
  const netSpots = [
    { x: -2.0, z: -3.6, rot: 0.15 },
    { x: 3.6,  z: 3.2,  rot: Math.PI / 2 + 0.1 },
  ];
  netSpots.forEach(spot => {
    const net = buildDryingNet();
    net.position.set(spot.x, 0, spot.z);
    net.rotation.y = spot.rot;
    scene.add(net);
    stageDecorations.push(net);
    obstacles.push({ x: spot.x, z: spot.z, r: 1.3 });
  });
}

function setupStage6Floor1() {
  currentStageNo = 6;
  currentMapMode = 'stage';
  stage6Floor = 1;

  if (typeof playBgm === 'function') playBgm(getStageBgm(6));
  withSeededRandom(STAGE6_F1_SEED, () => {
    clearStageObjects();
    setupMazeFloor();
    setHarborAtmosphere();

    // 壁はさびた桟橋の木材をイメージした色に
    wallMat.color.setHex(0x5a4a36);
    mazeFloorMat.color.setHex(0x2d251b); // 2026/08/15 追加: 未設定だった地面色を壁色から統一的に補完

    const grid      = generateMaze(MAZE_COLS, MAZE_ROWS);
    const stairCell = findFarthestCell(grid, MAZE_COLS, MAZE_ROWS);
    braidMaze(grid, MAZE_COLS, MAZE_ROWS);
    resetExploration(grid, 'ステージ6 (1かい)');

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
      () => buildRockClusterProp(0x7a7266),
      { density: 0.3, excludeCells: [{ r: 0, c: 0 }] });

    // プレイヤーをスタート位置へ
    const startX = cellToWorldX(0), startZ = cellToWorldZ(0);
    player.position.set(startX, 0, startZ);
    player.rotation.y = 0;
    fieldPartyModels.forEach((m, i) => {
      m.position.set(startX, 0, startZ - 1.3 * (i + 1));
    });

    // (2026/08/10: 村人NPC・小屋は村マップ側 setupStageVillage() に移設済み)

    // 釣りゲート (2026/08/04 追加): スタート地点(0,0)の開いている出口をすべて調べて、
    // その通路をまとめて塞ぐ形で釣り場+関門を設置する。魚を釣るまでこの先へ進めない。
    // (出口が2つ以上ある場合、1つだけふさいでも別の出口から迂回できてしまうため全部ふさぐ)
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

    // 雑魚敵 8体 (1階はやや控えめに。魚介のしま専用の5種からランダム)
    const usedCells = new Set([`0,0`, `${stairCell.r},${stairCell.c}`]);
    let spawned = 0, guard = 0;
    while (spawned < 8 && guard < 500) {
      guard++;
      const r = Math.floor(Math.random() * MAZE_ROWS);
      const c = Math.floor(Math.random() * MAZE_COLS);
      const key = `${r},${c}`;
      if (usedCells.has(key)) continue;
      usedCells.add(key);
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), [18, 19, 20, 21, 22]);
      spawned++;
    }

    // 2かいへの階段
    spawnBossGate(cellToWorldX(stairCell.c), cellToWorldZ(stairCell.r), {
      kind: 'stairs',
      label: '2かいへ すすみますか？',
      desc:  '魚介のしま 2かいへの かいだんだ',
      nextAction: () => setupStage6Floor2(),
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
      spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage6-f1-chest-${r}-${c}`);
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
        placeHiddenStageSecret(cellToWorldX(c), cellToWorldZ(r), { kind: 'chest', id: `stage6-f1-secret-${r}-${c}` });
        break;
      }
    }

    // 学びの回廊 入口 (2026/08/04 追加。16シート参照。ステージごとに1箇所)
    {
      let corridorGuard = 0;
      while (corridorGuard < 500) {
        corridorGuard++;
        const r = Math.floor(Math.random() * MAZE_ROWS);
        const c = Math.floor(Math.random() * MAZE_COLS);
        const key = `${r},${c}`;
        if (chestUsed.has(key)) continue;
        chestUsed.add(key);
        spawnCorridorEntrance(cellToWorldX(c), cellToWorldZ(r), 6);
        break;
      }
    }

    // 装飾: 岩礁(サンゴ) — 港の桟橋の下に広がる岩場のイメージ
    for (let i = 0; i < 12; i++) {
      const r = Math.floor(Math.random() * MAZE_ROWS);
      const c = Math.floor(Math.random() * MAZE_COLS);
      const reef = makeReefRock(
        cellToWorldX(c) + (Math.random() - 0.5) * 1.5,
        cellToWorldZ(r) + (Math.random() - 0.5) * 1.5
      );
      scene.add(reef);
      stageDecorations.push(reef);
    }

    // 松明 (通路を照らす明かり)
    for (let i = 0; i < 9; i++) {
      const r = Math.floor(Math.random() * MAZE_ROWS);
      const c = Math.floor(Math.random() * MAZE_COLS);
      spawnTorch(
        cellToWorldX(c) + (Math.random() - 0.5) * 1.6,
        cellToWorldZ(r) + (Math.random() - 0.5) * 1.6
      );
    }
  });

  // 2026/08/16 追加: 釣りゲートに気づく一幕(初回のみ)
  if (typeof showDialogueOnce === 'function' && typeof STORY !== 'undefined' && STORY.stage6FloorOneMood) {
    scopedStoryTimeout(() => showDialogueOnce('seenStage6FloorOneMood', STORY.stage6FloorOneMood), 400);
  }
}

/** ステージ6・2階 (奥に固定の宝箱と、うに大王への本当のボスゲート) */
function setupStage6Floor2() {
  currentStageNo = 6;
  currentMapMode = 'stage';
  stage6Floor = 2;

  if (typeof playBgm === 'function') playBgm(getStageBgm(6));
  withSeededRandom(STAGE6_F2_SEED, () => {
    clearStageObjects();
    setupMazeFloor();
    setHarborAtmosphere();

    // 2階はより深い海底へ近づくイメージで、壁色を暗く
    wallMat.color.setHex(0x362a1e);
    mazeFloorMat.color.setHex(0x1b150f); // 2026/08/15 追加

    const grid     = generateMaze(MAZE_COLS, MAZE_ROWS);
    const bossCell = findFarthestCell(grid, MAZE_COLS, MAZE_ROWS);
    const deepCell = findSecondFarthestCell(grid, MAZE_COLS, MAZE_ROWS, bossCell.r, bossCell.c);
    braidMaze(grid, MAZE_COLS, MAZE_ROWS);
    resetExploration(grid, 'ステージ6 (2かい)');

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
      () => buildRockClusterProp(0x7a7266),
      { density: 0.3, excludeCells: [{ r: 0, c: 0 }] });

    // プレイヤーは階段を上がってきた位置からスタート
    const startX = cellToWorldX(0), startZ = cellToWorldZ(0);
    player.position.set(startX, 0, startZ);
    player.rotation.y = 0;
    fieldPartyModels.forEach((m, i) => {
      m.position.set(startX, 0, startZ - 1.3 * (i + 1));
    });

    // 雑魚敵 10体 (2階は1階より手強い布陣)
    const usedCells = new Set([`0,0`, `${bossCell.r},${bossCell.c}`, `${deepCell.r},${deepCell.c}`]);
    let spawned = 0, guard = 0;
    while (spawned < 10 && guard < 500) {
      guard++;
      const r = Math.floor(Math.random() * MAZE_ROWS);
      const c = Math.floor(Math.random() * MAZE_COLS);
      const key = `${r},${c}`;
      if (usedCells.has(key)) continue;
      usedCells.add(key);
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), [18, 19, 20, 21, 22]);
      spawned++;
    }

    // ボスの間へのゲート (うに大王)
    spawnBossGate(cellToWorldX(bossCell.c), cellToWorldZ(bossCell.r), {
      label: 'うに大王が 待ちうけている…！ すすみますか？',
      desc:  'この先に入ると、たおすまで もどれません',
    });

    // 固定の宝箱 (奥のいちばん深いセルに固定配置)
    spawnChest(cellToWorldX(deepCell.c), cellToWorldZ(deepCell.r), false, 'stage6-f2-fixed-chest');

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
        spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage6-f2-chest-${r}-${c}`);
        break;
      }
    }

    // いやしのいずみ (ボスアリーナ入場直後(ゲート後)に1箇所だけ置く方式のため、ここでは配置しない)

    // 装飾: 岩礁(サンゴ)
    for (let i = 0; i < 12; i++) {
      const r = Math.floor(Math.random() * MAZE_ROWS);
      const c = Math.floor(Math.random() * MAZE_COLS);
      const reef = makeReefRock(
        cellToWorldX(c) + (Math.random() - 0.5) * 1.5,
        cellToWorldZ(r) + (Math.random() - 0.5) * 1.5
      );
      scene.add(reef);
      stageDecorations.push(reef);
    }

    // 松明 (通路を照らす明かり)
    for (let i = 0; i < 9; i++) {
      const r = Math.floor(Math.random() * MAZE_ROWS);
      const c = Math.floor(Math.random() * MAZE_COLS);
      spawnTorch(
        cellToWorldX(c) + (Math.random() - 0.5) * 1.6,
        cellToWorldZ(r) + (Math.random() - 0.5) * 1.6
      );
    }
  });

  // 2026/08/16 追加: うに大王の気配を感じる一幕(初回のみ)
  if (typeof showDialogueOnce === 'function' && typeof STORY !== 'undefined' && STORY.stage6FloorTwoMood) {
    scopedStoryTimeout(() => showDialogueOnce('seenStage6FloorTwoMood', STORY.stage6FloorTwoMood), 400);
  }
}
