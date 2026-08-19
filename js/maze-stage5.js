/* =========================================================
   maze-stage5.js — ステージ5: 海の精霊の修行の場
   (旧 maze.js を分割 / 2026/08/03 リファクタ)
   依存: maze-render.js, maze-generate.js
========================================================= */

/* ---------------------------------------------------------
   ステージ5: 海の精霊の修行の場 (2026/07/28 追加)
   雑魚は精霊の分身、ボスは精霊本人。どちらも幻なのでつかまえられない(uncatchable)。
--------------------------------------------------------- */
const STAGE5_VILLAGE_SEED = 570400;
const STAGE5_F1_SEED = 570401;
const STAGE5_F2_SEED = 570402;
let   stage5Floor     = 1;

function setupStage5() {
  captureUsesLeft = MAX_CAPTURE_USES;
  setRaftVisual(false); // ステージ4から戻ってきた場合に備えてイカダを外す
  setupStageVillage(5, {
    seed: STAGE5_VILLAGE_SEED,
    atmosphereFn: setSpiritAtmosphere,
    wallColor: 0xcfe8f0,
    // 2026/08/17 修正: 村エリアはダンジョン探索と同じ曲だと無機質なので、村専用BGMに変更
    bgm: BGM_PATHS.village,
    withHouse: false, // 幻想的な修行場の雰囲気を保つため小屋は置かない
    enterDungeon: setupStage5Floor1,
  });
  if (typeof showDialogueOnce === 'function' && typeof STORY !== 'undefined' && STORY.stage5Intro) {
    scopedStoryTimeout(() => showDialogueOnce('stage5-intro', STORY.stage5Intro), 350);
  }
}

function setupStage5Floor1() {
  currentStageNo = 5;
  currentMapMode = 'stage';
  stage5Floor = 1;

  if (typeof playBgm === 'function') playBgm(getStageBgm(5));
  withSeededRandom(STAGE5_F1_SEED, () => {
    clearStageObjects();
    setupMazeFloor();
    setSpiritAtmosphere();

    // 壁は幻想的な水色に
    wallMat.color.setHex(0xcfe8f0);
    mazeFloorMat.color.setHex(0x687478); // 2026/08/15 追加: 未設定だった地面色を壁色から統一的に補完

    const grid      = generateMaze(MAZE_COLS, MAZE_ROWS);
    const stairCell = findFarthestCell(grid, MAZE_COLS, MAZE_ROWS);
    braidMaze(grid, MAZE_COLS, MAZE_ROWS);
    resetExploration(grid, 'ステージ5 (1かい)');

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
      () => Math.random() < 0.5 ? buildLeafyTreeProp(0xbfe0e8, 0xd8e8ec) : buildRockClusterProp(0x9fc4d4),
      { density: 0.3, excludeCells: [{ r: 0, c: 0 }] });

    // プレイヤーをスタート位置へ
    const startX = cellToWorldX(0), startZ = cellToWorldZ(0);
    player.position.set(startX, 0, startZ);
    player.rotation.y = 0;
    fieldPartyModels.forEach((m, i) => {
      m.position.set(startX, 0, startZ - 1.3 * (i + 1));
    });

    // (2026/08/13: 村人NPCは廃止。このステージの村エリアには何も置かない方針)

    // 雑魚敵 8体 (1階はやや控えめに。水しぶきの分身のみ)
    const usedCells = new Set([`0,0`, `${stairCell.r},${stairCell.c}`]);
    let spawned = 0, guard = 0;
    while (spawned < 8 && guard < 500) {
      guard++;
      const r = Math.floor(Math.random() * MAZE_ROWS);
      const c = Math.floor(Math.random() * MAZE_COLS);
      const key = `${r},${c}`;
      if (usedCells.has(key)) continue;
      usedCells.add(key);
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), [16]);
      spawned++;
    }

    // 2階への階段
    spawnBossGate(cellToWorldX(stairCell.c), cellToWorldZ(stairCell.r), {
      kind: 'stairs',
      label: '2かいへ すすみますか？',
      desc:  '海の精霊の修行の場 2かいへの かいだんだ',
      nextAction: () => setupStage5Floor2(),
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
      spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage5-f1-chest-${r}-${c}`);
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
        placeHiddenStageSecret(cellToWorldX(c), cellToWorldZ(r), { kind: 'chest', id: `stage5-f1-secret-${r}-${c}` });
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
        spawnCorridorEntrance(cellToWorldX(c), cellToWorldZ(r), 5);
        break;
      }
    }

    // 装飾岩(浮き岩を修行の場の装飾として流用)
    for (let i = 0; i < 12; i++) {
      const r = Math.floor(Math.random() * MAZE_ROWS);
      const c = Math.floor(Math.random() * MAZE_COLS);
      const tree = makeReefRock(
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
}

/** ステージ5・2階 (奥に固定の宝箱と、海の精霊への本当のボスゲート) */
function setupStage5Floor2() {
  currentStageNo = 5;
  currentMapMode = 'stage';
  stage5Floor = 2;

  if (typeof playBgm === 'function') playBgm(getStageBgm(5));
  withSeededRandom(STAGE5_F2_SEED, () => {
    clearStageObjects();
    setupMazeFloor();
    setSpiritAtmosphere();

    // 2階はより深く澄んだ色合いに
    wallMat.color.setHex(0xa8d8e8);
    mazeFloorMat.color.setHex(0x546c74); // 2026/08/15 追加

    const grid     = generateMaze(MAZE_COLS, MAZE_ROWS);
    const bossCell = findFarthestCell(grid, MAZE_COLS, MAZE_ROWS);
    const deepCell = findSecondFarthestCell(grid, MAZE_COLS, MAZE_ROWS, bossCell.r, bossCell.c);
    braidMaze(grid, MAZE_COLS, MAZE_ROWS);
    resetExploration(grid, 'ステージ5 (2かい)');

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
      () => Math.random() < 0.5 ? buildLeafyTreeProp(0xbfe0e8, 0xd8e8ec) : buildRockClusterProp(0x9fc4d4),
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
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), [16]);
      spawned++;
    }

    // ボスの間へのゲート (海の精霊)
    spawnBossGate(cellToWorldX(bossCell.c), cellToWorldZ(bossCell.r));

    // 固定の宝箱 (奥のいちばん深いセルに固定配置。一度開けたら二度と出現しない)
    spawnChest(cellToWorldX(deepCell.c), cellToWorldZ(deepCell.r), false, 'stage5-f2-fixed-chest');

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
        spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage5-f2-chest-${r}-${c}`);
        break;
      }
    }

    // いやしのいずみ (2026/08/03 修正: 道中/ボス手前ではなく、ゲートを抜けてボスの間に
    // 入ってすぐの場所(setupBossArena側)に1箇所だけ置くよう変更したため、ここでは配置しない

    // 装飾岩(浮き岩を修行の場の装飾として流用)
    for (let i = 0; i < 12; i++) {
      const r = Math.floor(Math.random() * MAZE_ROWS);
      const c = Math.floor(Math.random() * MAZE_COLS);
      const tree = makeReefRock(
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
}

/**
 * プレイヤーと敵の直線上に壁が存在しないか判定する (視界判定)
 * @param {number} x1 - 始点X (敵)
 * @param {number} z1 - 始点Z (敵)
 * @param {number} x2 - 終点X (プレイヤー)
 * @param {number} z2 - 終点Z (プレイヤー)
 * @returns {boolean} 壁に遮られていなければ true
 */
function isLineOfSightClear(x1, z1, x2, z2) {
  for (const w of mazeWallColliders) {
    if (lineIntersectsAABB(x1, z1, x2, z2, w.minX, w.maxX, w.minZ, w.maxZ)) {
      return false; // 壁に衝突＝視界が遮られている
    }
  }
  return true;
}

/** 簡易的な線分と矩形(AABB)の交差判定 */
function lineIntersectsAABB(x1, z1, x2, z2, minX, maxX, minZ, maxZ) {
  let tMin = 0.0;
  let tMax = 1.0;
  
  const dx = x2 - x1;
  const dz = z2 - z1;
  
  // X軸のクリッピング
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
  
  // Z軸のクリッピング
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
