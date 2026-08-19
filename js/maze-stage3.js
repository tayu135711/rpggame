/* =========================================================
   maze-stage3.js — ステージ3: フルーツパーラーのしま
   (旧 maze.js を分割 / 2026/08/03 リファクタ)
   依存: maze-render.js, maze-generate.js
========================================================= */

/* ---------------------------------------------------------
   ステージ3: フルーツパーラーのしま (2026/07/28 追加)
   南国リゾート風。1階/2階の2フロア構成で、わがしのしまと同じ骨組み。
--------------------------------------------------------- */
const STAGE3_VILLAGE_SEED = 370400;
const STAGE3_F1_SEED = 370401;
const STAGE3_F2_SEED = 370402;
let   stage3Floor     = 1;

/** ステージ3の入り口 (島から選ぶと、まず村マップから始まる) */
function setupStage3() {
  captureUsesLeft = MAX_CAPTURE_USES;
  setRaftVisual(false); // ステージ4から戻ってきた場合に備えてイカダを外す
  setupStageVillage(3, {
    seed: STAGE3_VILLAGE_SEED,
    atmosphereFn: setBeachAtmosphere,
    wallColor: 0xe8c878,
    // 2026/08/17 修正: 村エリアはダンジョン探索と同じ曲だと無機質なので、村専用BGMに変更
    bgm: BGM_PATHS.village,
    enterDungeon: setupStage3Floor1,
    decorateFn: decorateStage3Village,
  });
}

/**
 * ステージ3の村エリア専用の小物配置 (2026/08/13 追加)
 * 南国フルーツパーラーらしく、ビーチパラソル付きテーブル3卓 + いちご/みかん/レモン寄りの
 * 色違いの花壇5つを置く。startX/startZ(プレイヤー開始位置)とhalf(部屋の半径)を避けて配置。
 */
function decorateStage3Village(startX, startZ, half) {
  // パラソルテーブル3卓(色を少しずつ変えて南国らしい賑わいを出す)
  const tableSpots = [
    { x: -3.6, z: 1.4,  color: 0xe85a5a }, // いちご寄りの赤
    { x: 3.6,  z: 1.2,  color: 0xf0a03a }, // みかん寄りのオレンジ
    { x: 0,    z: -1.8, color: 0xf5d94a }, // レモン寄りの黄色
  ];
  tableSpots.forEach(spot => {
    const table = buildParasolTable(spot.color);
    table.position.set(spot.x, 0, spot.z);
    table.rotation.y = Math.random() * Math.PI * 2;
    scene.add(table);
    stageDecorations.push(table);
    obstacles.push({ x: spot.x, z: spot.z, r: 0.9 });
  });

  // 花壇5つ(いちご/みかん/レモン寄りの色をローテーション)
  const petalColors = [0xe85a5a, 0xf0a03a, 0xf5d94a];
  const bedSpots = [
    { x: -5.3, z: 3.6 },
    { x: 5.3,  z: 3.6 },
    { x: -5.3, z: -2.4 },
    { x: 5.3,  z: -2.4 },
    { x: -1.8, z: 4.8 },
  ];
  bedSpots.forEach((spot, i) => {
    const bed = buildFlowerBed(petalColors[i % petalColors.length]);
    bed.position.set(spot.x, 0, spot.z);
    scene.add(bed);
    stageDecorations.push(bed);
    obstacles.push({ x: spot.x, z: spot.z, r: 0.75 });
  });
}

function setupStage3Floor1() {
  currentStageNo = 3;
  currentMapMode = 'stage';
  stage3Floor = 1;

  if (typeof playBgm === 'function') playBgm(BGM_PATHS.stage3);
  withSeededRandom(STAGE3_F1_SEED, () => {
    clearStageObjects();
    setupMazeFloor();
    setBeachAtmosphere();

    // 壁は明るい砂浜色に
    wallMat.color.setHex(0xe8c878);
    mazeFloorMat.color.setHex(0x74643c); // 2026/08/15 追加: 未設定だった地面色を壁色から統一的に補完

    const grid      = generateMaze(MAZE_COLS, MAZE_ROWS);
    const stairCell = findFarthestCell(grid, MAZE_COLS, MAZE_ROWS);
    braidMaze(grid, MAZE_COLS, MAZE_ROWS);
    resetExploration(grid, 'ステージ3 (1かい)');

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
      () => Math.random() < 0.6 ? buildBerryBushProp(0x5a7a2a, 0xffa83a) : buildLeafyTreeProp(0x8fbf4a, 0x8a5a2e),
      { density: 0.3, excludeCells: [{ r: 0, c: 0 }] });

    // プレイヤーをスタート位置へ
    const startX = cellToWorldX(0), startZ = cellToWorldZ(0);
    player.position.set(startX, 0, startZ);
    player.rotation.y = 0;
    fieldPartyModels.forEach((m, i) => {
      m.position.set(startX, 0, startZ - 1.3 * (i + 1));
    });

    // (2026/08/10: 村人NPC・小屋は村マップ側 setupStageVillage() に移設済み)

    // 雑魚敵 8体 (1階はやや控えめに。フルーツパーラーのしま専用の3種)
    const usedCells = new Set([`0,0`, `${stairCell.r},${stairCell.c}`]);
    let spawned = 0, guard = 0;
    while (spawned < 8 && guard < 500) {
      guard++;
      const r = Math.floor(Math.random() * MAZE_ROWS);
      const c = Math.floor(Math.random() * MAZE_COLS);
      const key = `${r},${c}`;
      if (usedCells.has(key)) continue;
      usedCells.add(key);
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), [10, 11, 12]);
      spawned++;
    }

    // 2階への階段
    spawnBossGate(cellToWorldX(stairCell.c), cellToWorldZ(stairCell.r), {
      kind: 'stairs',
      label: '2かいへ すすみますか？',
      desc:  'フルーツパーラーのしま 2かいへの かいだんだ',
      nextAction: () => setupStage3Floor2(),
    });

    // 宝箱2個 (idを付けて開封済みなら二度と出現しないようにする)
    const chestUsed = new Set([`0,0`, `${stairCell.r},${stairCell.c}`]);
    let chestSpawned = 0, chestGuard = 0;
    while (chestSpawned < 2 && chestGuard < 500) {
      chestGuard++;
      const r = Math.floor(Math.random() * MAZE_ROWS);
      const c = Math.floor(Math.random() * MAZE_COLS);
      const key = `${r},${c}`;
      if (chestUsed.has(key)) continue;
      chestUsed.add(key);
      spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage3-f1-chest-${r}-${c}`);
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
        placeHiddenStageSecret(cellToWorldX(c), cellToWorldZ(r), { kind: 'chest', id: `stage3-f1-secret-${r}-${c}` });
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
        spawnCorridorEntrance(cellToWorldX(c), cellToWorldZ(r), 3);
        break;
      }
    }

    // 装飾ヤシの木
    for (let i = 0; i < 12; i++) {
      const r = Math.floor(Math.random() * MAZE_ROWS);
      const c = Math.floor(Math.random() * MAZE_COLS);
      const tree = makePalmTree(
        cellToWorldX(c) + (Math.random() - 0.5) * 1.5,
        cellToWorldZ(r) + (Math.random() - 0.5) * 1.5
      );
      scene.add(tree);
      stageDecorations.push(tree);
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

  // 2026/08/14 追加: フルーツパーラーのしま 1階に入って最初の一幕
  if (typeof showDialogueOnce === 'function' && typeof STORY !== 'undefined' && STORY.stage3FloorOneMood) {
    scopedStoryTimeout(() => showDialogueOnce('seenStage3FloorOneMood', STORY.stage3FloorOneMood), 400);
  }
}

/** ステージ3・2階 (奥に固定の宝箱と、マスクメロン将軍への本当のボスゲート) */
function setupStage3Floor2() {
  currentStageNo = 3;
  currentMapMode = 'stage';
  stage3Floor = 2;

  if (typeof playBgm === 'function') playBgm(BGM_PATHS.stage3);
  withSeededRandom(STAGE3_F2_SEED, () => {
    clearStageObjects();
    setupMazeFloor();
    setBeachAtmosphere();

    // 2階はより濃い夕焼けリゾートの色合いに
    wallMat.color.setHex(0xd89a4a);
    mazeFloorMat.color.setHex(0x6c4d25); // 2026/08/15 追加

    const grid     = generateMaze(MAZE_COLS, MAZE_ROWS);
    const bossCell = findFarthestCell(grid, MAZE_COLS, MAZE_ROWS);
    const deepCell = findSecondFarthestCell(grid, MAZE_COLS, MAZE_ROWS, bossCell.r, bossCell.c);
    braidMaze(grid, MAZE_COLS, MAZE_ROWS);
    resetExploration(grid, 'ステージ3 (2かい)');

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
      () => Math.random() < 0.6 ? buildBerryBushProp(0x5a7a2a, 0xffa83a) : buildLeafyTreeProp(0x8fbf4a, 0x8a5a2e),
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
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), [10, 11, 12]);
      spawned++;
    }

    // ボスの間へのゲート (マスクメロン将軍)
    spawnBossGate(cellToWorldX(bossCell.c), cellToWorldZ(bossCell.r));

    // 固定の宝箱 (奥のいちばん深いセルに固定配置。一度開けたら二度と出現しない)
    spawnChest(cellToWorldX(deepCell.c), cellToWorldZ(deepCell.r), false, 'stage3-f2-fixed-chest');

    // 追加の宝箱1個 (seedが固定なので毎回同じ位置に出る)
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
        spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage3-f2-chest-${r}-${c}`);
        break;
      }
    }

    // いやしのいずみ (2026/08/03 修正: 道中/ボス手前ではなく、ゲートを抜けてボスの間に
    // 入ってすぐの場所(setupBossArena側)に1箇所だけ置くよう変更したため、ここでは配置しない

    // 装飾ヤシの木
    for (let i = 0; i < 12; i++) {
      const r = Math.floor(Math.random() * MAZE_ROWS);
      const c = Math.floor(Math.random() * MAZE_COLS);
      const tree = makePalmTree(
        cellToWorldX(c) + (Math.random() - 0.5) * 1.5,
        cellToWorldZ(r) + (Math.random() - 0.5) * 1.5
      );
      scene.add(tree);
      stageDecorations.push(tree);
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

  // 2026/08/14 追加: フルーツパーラーのしま 2階に入って最初の一幕
  if (typeof showDialogueOnce === 'function' && typeof STORY !== 'undefined' && STORY.stage3FloorTwoMood) {
    scopedStoryTimeout(() => showDialogueOnce('seenStage3FloorTwoMood', STORY.stage3FloorTwoMood), 400);
  }
}

