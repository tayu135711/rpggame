/* =========================================================
   maze-stage2.js — ステージ2: わがしのしま
   (旧 maze.js を分割 / 2026/08/03 リファクタ)
   依存: maze-render.js, maze-generate.js
========================================================= */

/* ---------------------------------------------------------
   ステージ2: わがしのしま
--------------------------------------------------------- */
/* ---------------------------------------------------------
   ステージ2: わがしのしま (2026/07/25 修正: 森テーマの1階/2階構成に)
--------------------------------------------------------- */
const STAGE2_VILLAGE_SEED = 280400;
const STAGE2_F1_SEED = 280401;
const STAGE2_F2_SEED = 280402;
let   stage2Floor     = 1;

/** ステージ2の入り口 (島から選ぶと、まず村マップから始まる) */
function setupStage2() {
  captureUsesLeft = MAX_CAPTURE_USES;
  setRaftVisual(false); // ステージ4から戻ってきた場合に備えてイカダを外す
  setupStageVillage(2, {
    seed: STAGE2_VILLAGE_SEED,
    atmosphereFn: setForestAtmosphere,
    wallColor: 0x3a4a28,
    // 2026/08/17 修正: 村エリアはダンジョン探索と同じ曲だと無機質なので、村専用BGMに変更
    bgm: BGM_PATHS.village,
    enterDungeon: setupStage2Floor1,
    decorateFn: decorateStage2Village,
  });
}

/**
 * ステージ2の村エリアに村人NPCを配置する (2026/08/14 追加)。
 * わがし屋の女将(ステージ1の村の老人と同じ固定ヒント)は常設NPCとして配置する。
 * スイートポテトは初対面のみ「歩いて話しかけてくる」演出付きで自動発生させ(2026/08/14 追加)、
 * 一度会った後は通常の待機NPCとしてヒントをくれる形に切り替える。
 */
function decorateStage2Village(startX, startZ, half) {
  if (typeof spawnVillagerNPC !== 'function') return;
  if (typeof getVillageDialogueLines === 'function') {
    spawnVillagerNPC(-3, -1, getVillageDialogueLines(2));
  }

  const metSweetPotato = typeof storyFlags !== 'undefined' && storyFlags.metSweetPotatoStage2;
  if (metSweetPotato) {
    if (typeof getStage2SweetPotatoLines === 'function') {
      spawnVillagerNPC(3, 1.5, getStage2SweetPotatoLines);
    }
    return;
  }

  // 初対面: 少し間を置いてから、スイートポテトが歩いて話しかけてくる
  if (typeof showDialogueWithEntrance === 'function' && typeof STORY !== 'undefined') {
    scopedStoryTimeout(() => {
      if (typeof storyFlags !== 'undefined' && storyFlags.metSweetPotatoStage2) return; // 二重発生防止
      showDialogueWithEntrance('スイートポテト', STORY.stage2MeetSweetPotato, () => {
        storyFlags.metSweetPotatoStage2 = true;
        if (typeof consumables !== 'undefined') consumables.potion++;
        if (typeof updateInventoryUI === 'function') updateInventoryUI();
        if (typeof saveGame === 'function') saveGame(false);
      });
    }, 900);
  }
}

function setupStage2Floor1() {
  currentStageNo = 2;
  currentMapMode = 'stage';
  stage2Floor = 1;

  if (typeof playBgm === 'function') playBgm(BGM_PATHS.stage2);
  withSeededRandom(STAGE2_F1_SEED, () => {
    clearStageObjects();
    setupMazeFloor();
    setForestAtmosphere();

    // 壁は苔むした木の柵をイメージした深緑色
    wallMat.color.setHex(0x3a4a28);
    mazeFloorMat.color.setHex(0x1d2514); // 2026/08/15 追加: 未設定だった地面色を壁色から統一的に補完

    const grid      = generateMaze(MAZE_COLS, MAZE_ROWS);
    const stairCell = findFarthestCell(grid, MAZE_COLS, MAZE_ROWS);
    braidMaze(grid, MAZE_COLS, MAZE_ROWS);
    resetExploration(grid, 'ステージ2 (1かい)');

    // 壁を配置
    // 2026/08/12 追加: (0,0)の西壁だけは「ボタンギミック」の宝物庫ゲートにする
    let stage2SwitchGateHandle = null;
    for (let r = 0; r < MAZE_ROWS; r++) {
      for (let c = 0; c < MAZE_COLS; c++) {
        const cell = grid[r][c];
        const cx   = cellToWorldX(c);
        const cz   = cellToWorldZ(r);
        if (cell.walls.N) addWallSegment(cx, cz - CELL / 2, CELL, WALL_THICKNESS);
        if (cell.walls.S) addWallSegment(cx, cz + CELL / 2, CELL, WALL_THICKNESS);
        if (cell.walls.E) addWallSegment(cx + CELL / 2, cz, WALL_THICKNESS, CELL);
        if (cell.walls.W) {
          if (r === 0 && c === 0) {
            stage2SwitchGateHandle = addRemovableWallSegment(cx - CELL / 2, cz, WALL_THICKNESS, CELL);
          } else {
            addWallSegment(cx - CELL / 2, cz, WALL_THICKNESS, CELL);
          }
        }
      }
    }

    // 木々を壁際に散らして森らしい質感を出す(2026/08/15 追加)
    scatterMazeDecorations(grid, MAZE_COLS, MAZE_ROWS,
      () => Math.random() < 0.5 ? buildPineTreeProp(0x3a6a2e, 0x4a3624) : buildLeafyTreeProp(0x4a8a3a, 0x5a4028),
      { density: 0.34, excludeCells: [{ r: 0, c: 0 }] });

    // ボタンギミック: マップ最西端の外側に宝物庫の小部屋を作り、(0,0)の西壁を
    // ゲート化する。3つのボタンを全部押すと開いて金の宝箱にたどり着ける。
    {
      const roomCx = cellToWorldX(0) - CELL;
      const roomCz = cellToWorldZ(0);
      addWallSegment(roomCx, roomCz - CELL / 2, CELL, WALL_THICKNESS); // 北
      addWallSegment(roomCx, roomCz + CELL / 2, CELL, WALL_THICKNESS); // 南
      addWallSegment(roomCx - CELL / 2, roomCz, WALL_THICKNESS, CELL); // 西(奥の壁、東側はゲートなので壁なし)
      spawnChest(roomCx, roomCz, true, 'stage2-f1-switch-treasure');
      spawnTorch(roomCx, roomCz - 1.6);
      registerSwitchGate(stage2SwitchGateHandle, 'stage2-f1-switches', 3);
    }

    // プレイヤーをスタート位置へ
    const startX = cellToWorldX(0), startZ = cellToWorldZ(0);
    player.position.set(startX, 0, startZ);
    player.rotation.y = 0;
    fieldPartyModels.forEach((m, i) => {
      m.position.set(startX, 0, startZ - 1.3 * (i + 1));
    });

    // (2026/08/13: 村人NPC・小屋は廃止。このステージの村エリアには何も置かない方針)

    // 雑魚敵 8体 (1階はやや控えめに。わがしのしま専用の3種)
    const usedCells = new Set([`0,0`, `${stairCell.r},${stairCell.c}`]);
    let spawned = 0, guard = 0;
    while (spawned < 8 && guard < 500) {
      guard++;
      const r = Math.floor(Math.random() * MAZE_ROWS);
      const c = Math.floor(Math.random() * MAZE_COLS);
      const key = `${r},${c}`;
      if (usedCells.has(key)) continue;
      usedCells.add(key);
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), [6, 7, 8]);
      spawned++;
    }

    // 2階への階段
    spawnBossGate(cellToWorldX(stairCell.c), cellToWorldZ(stairCell.r), {
      kind: 'stairs',
      label: '2かいへ すすみますか？',
      desc:  'わがしのしま 2かいへの かいだんだ',
      nextAction: () => setupStage2Floor2(),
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
      spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage2-f1-chest-${r}-${c}`);
      chestSpawned++;
    }

    // 隠し宝箱 (2026/07/27 追加: Zキー/決定で調べると出現)
    {
      let secretGuard = 0;
      while (secretGuard < 500) {
        secretGuard++;
        const r = Math.floor(Math.random() * MAZE_ROWS);
        const c = Math.floor(Math.random() * MAZE_COLS);
        const key = `${r},${c}`;
        if (chestUsed.has(key)) continue;
        chestUsed.add(key);
        placeHiddenStageSecret(cellToWorldX(c), cellToWorldZ(r), { kind: 'chest', id: `stage2-f1-secret-${r}-${c}` });
        break;
      }
    }

    // ボタンギミックの「ボタン」3つ (2026/08/12 追加。全部押すと西の宝物庫が開く)
    {
      let buttonSpawned = 0, buttonGuard = 0;
      while (buttonSpawned < 3 && buttonGuard < 500) {
        buttonGuard++;
        const r = Math.floor(Math.random() * MAZE_ROWS);
        const c = Math.floor(Math.random() * MAZE_COLS);
        const key = `${r},${c}`;
        if (chestUsed.has(key)) continue;
        chestUsed.add(key);
        spawnSwitchButton(cellToWorldX(c), cellToWorldZ(r), 'stage2-f1-switches');
        buttonSpawned++;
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
        spawnCorridorEntrance(cellToWorldX(c), cellToWorldZ(r), 2);
        break;
      }
    }

    // 装飾木 (2026/07/25 修正: 岩→木に変更して森らしく)
    for (let i = 0; i < 12; i++) {
      const r = Math.floor(Math.random() * MAZE_ROWS);
      const c = Math.floor(Math.random() * MAZE_COLS);
      const tree = makeTree(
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

    if (typeof showDialogueOnce === 'function') {
      showDialogueOnce('stage2-f1-switch-hint', [
        { name: '', text: '森のどこかに、光るボタンが3つ かくれているようだ。' },
        { name: '', text: '全部おすと、なにかが起こるかも……？' },
      ]);
    }
  });

  // 2026/08/14 追加: 森1階に入って最初の一幕(タケオがもういないことに、ふと気づく)
  if (typeof showDialogueOnce === 'function' && typeof STORY !== 'undefined' && STORY.stage2FloorOneMood) {
    scopedStoryTimeout(() => showDialogueOnce('seenStage2FloorOneMood', STORY.stage2FloorOneMood), 400);
  }
}

/** ステージ2・2階 (2026/07/25 追加: 奥に固定の宝箱と、羊羹将軍への本当のボスゲート) */
function setupStage2Floor2() {
  currentStageNo = 2;
  currentMapMode = 'stage';
  stage2Floor = 2;

  if (typeof playBgm === 'function') playBgm(BGM_PATHS.stage2);
  withSeededRandom(STAGE2_F2_SEED, () => {
    clearStageObjects();
    setupMazeFloor();
    setForestAtmosphere();

    // 2階はより深い森の色合いに
    wallMat.color.setHex(0x24331a);
    mazeFloorMat.color.setHex(0x121a0d); // 2026/08/15 追加

    const grid     = generateMaze(MAZE_COLS, MAZE_ROWS);
    const bossCell = findFarthestCell(grid, MAZE_COLS, MAZE_ROWS);
    const deepCell = findSecondFarthestCell(grid, MAZE_COLS, MAZE_ROWS, bossCell.r, bossCell.c);
    braidMaze(grid, MAZE_COLS, MAZE_ROWS);
    resetExploration(grid, 'ステージ2 (2かい)');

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

    // 2階はより深く、針葉樹を多めに(2026/08/15 追加)
    scatterMazeDecorations(grid, MAZE_COLS, MAZE_ROWS,
      () => Math.random() < 0.7 ? buildPineTreeProp(0x28481f, 0x3a2a1c) : buildLeafyTreeProp(0x38621f, 0x4a3624),
      { density: 0.4, excludeCells: [{ r: 0, c: 0 }, { r: bossCell.r, c: bossCell.c }] });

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
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), [6, 7, 8]);
      spawned++;
    }

    // ボスの間へのゲート (羊羹将軍)
    spawnBossGate(cellToWorldX(bossCell.c), cellToWorldZ(bossCell.r));

    // 固定の宝箱 (奥のいちばん深いセルに固定配置。一度開けたら二度と出現しない)
    spawnChest(cellToWorldX(deepCell.c), cellToWorldZ(deepCell.r), false, 'stage2-f2-fixed-chest');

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
        spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage2-f2-chest-${r}-${c}`);
        break;
      }
    }

    // いやしのいずみ (2026/08/03 修正: 道中/ボス手前ではなく、ゲートを抜けてボスの間に
    // 入ってすぐの場所(setupBossArena側)に1箇所だけ置くよう変更したため、ここでは配置しない
    for (let i = 0; i < 12; i++) {
      const r = Math.floor(Math.random() * MAZE_ROWS);
      const c = Math.floor(Math.random() * MAZE_COLS);
      const tree = makeTree(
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

  // 2026/08/14 追加: 森2階に入って最初の一幕(もち兵隊に足止めされる)
  if (typeof showDialogueOnce === 'function' && typeof STORY !== 'undefined' && STORY.stage2FloorTwoMood) {
    scopedStoryTimeout(() => showDialogueOnce('seenStage2FloorTwoMood', STORY.stage2FloorTwoMood), 400);
  }
}

