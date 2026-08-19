/* =========================================================
   maze-stage1.js — ステージ1: ケーキのしま
   (旧 maze.js を分割 / 2026/08/03 リファクタ)
   依存: maze-render.js, maze-generate.js
========================================================= */

/* ---------------------------------------------------------
   ステージ1: ケーキのしま (2026/07/25 修正: 1階/2階の2フロア構成に)
   同じseedで毎回同じレイアウトになるので、宝箱の位置を「奥に固定」できる。
--------------------------------------------------------- */
const STAGE1_VILLAGE_SEED = 190400;
const STAGE1_F1_SEED = 190401;
const STAGE1_F2_SEED = 190402;
let   stage1Floor     = 1;

function setStage1Guide(text) {
  const el = document.getElementById('stage-guide-hint');
  if (!el) return;
  el.textContent = text;
  el.style.display = 'block';
}

/** ステージ1の入り口 (島から選ぶと、まず村マップから始まる) */
function setupStage1() {
  captureUsesLeft = MAX_CAPTURE_USES;
  setRaftVisual(false); // ステージ4から戻ってきた場合に備えてイカダを外す
  setupStageVillage(1, {
    seed: STAGE1_VILLAGE_SEED,
    atmosphereFn: setDungeonAtmosphere,
    wallColor: 0x8a7863,
    // 2026/08/17 修正: 村エリアはダンジョン探索と同じ曲だと無機質なので、村専用BGMに変更
    bgm: BGM_PATHS.village,
    enterDungeon: setupStage1Floor1,
    decorateFn: decorateStage1Village,
  });
  setStage1Guide('ステージ1：まずは 奥のゲートへ');
  if (typeof showDialogueOnce === 'function' && typeof STORY !== 'undefined' && STORY.stage1VillageTutorial) {
    scopedStoryTimeout(() => showDialogueOnce('seenStage1VillageTutorial', STORY.stage1VillageTutorial), 400);
  }
}

/**
 * ステージ1の村エリアに村人NPC(村の老人)を配置する (2026/08/14 追加、バグ修正)。
 * STAGE_VILLAGE_DIALOGUES自体は2026/08/05から存在していたが、
 * spawnVillagerNPC()を呼ぶ箇所がどのステージにも無く、実際には一度も表示されていなかった。
 */
function decorateStage1Village(startX, startZ, half) {
  if (typeof spawnVillagerNPC === 'function' && typeof getVillageDialogueLines === 'function') {
    spawnVillagerNPC(-3, -1, getVillageDialogueLines(1));
  }
}

function setupStage1Floor1() {
  currentStageNo = 1;
  currentMapMode = 'stage';
  stage1Floor = 1;
  setStage1Guide('1かい：敵と戦いながら 2かいへの階段を探そう');

  if (typeof playBgm === 'function') playBgm(BGM_PATHS.stage1);
  withSeededRandom(STAGE1_F1_SEED, () => {
    clearStageObjects();
    setupMazeFloor();
    setDungeonAtmosphere();

    // 壁のテクスチャ色をケーキ島用に戻す
    wallMat.color.setHex(0x8a7863);
    mazeFloorMat.color.setHex(0x453c32); // 2026/08/15 追加: 未設定だった地面色を壁色から統一的に補完

    const grid      = generateMaze(MAZE_COLS, MAZE_ROWS);
    const stairCell = findFarthestCell(grid, MAZE_COLS, MAZE_ROWS);
    braidMaze(grid, MAZE_COLS, MAZE_ROWS);
    resetExploration(grid, 'ステージ1 (1かい)');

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
      () => Math.random() < 0.55 ? buildBerryBushProp(0x6a5a34, 0xff8fa8) : buildRockClusterProp(0xc9a878),
      { density: 0.3, excludeCells: [{ r: 0, c: 0 }] });

    // プレイヤーをスタート位置へ
    const startX = cellToWorldX(0), startZ = cellToWorldZ(0);
    player.position.set(startX, 0, startZ);
    player.rotation.y = 0;
    fieldPartyModels.forEach((m, i) => {
      m.position.set(startX, 0, startZ - 1.3 * (i + 1));
    });

    // (2026/08/13: 村人NPC・小屋は廃止。このステージの村エリアには何も置かない方針)

    // 2026/08/17 追加: 初戦闘チュートリアル(takeoFirstBattleAdvice)を確実に早いタイミングで
    // 発生させるため、スタート地点から2〜3マスの通路上に敵を1体、狙って配置する。
    // (それまでは6体を完全ランダム配置していたため、迷路の形によっては最初の敵に
    // 出会うまでプレイヤーがしばらく彷徨うことがあり、チュートリアルの発火が遅れて分かりにくかった)
    const startDist = bfsDistances(grid, MAZE_COLS, MAZE_ROWS, 0, 0);
    let firstEnemyCell = null;
    for (const targetDist of [2, 3, 1]) {
      for (let r = 0; r < MAZE_ROWS && !firstEnemyCell; r++) {
        for (let c = 0; c < MAZE_COLS && !firstEnemyCell; c++) {
          if (r === stairCell.r && c === stairCell.c) continue;
          if (startDist[r][c] === targetDist) firstEnemyCell = { r, c };
        }
      }
      if (firstEnemyCell) break;
    }
    const usedCells = new Set([`0,0`, `${stairCell.r},${stairCell.c}`]);
    if (firstEnemyCell) {
      usedCells.add(`${firstEnemyCell.r},${firstEnemyCell.c}`);
      // 2026/08/18 修正: この1体は「こうげき/アイテム/ぼうぎょ」を1つずつ
      // 実際に押しながら覚える実習(startBattleTutorialPractice)の相手になる。
      // タイプをtype[0]に固定して毎回同じ見た目にし、通常より打たれ強くHPを
      // 底上げすることで、練習の途中(3手に満たないうち)で倒れてしまい
      // 実習が尻切れになる事故を防ぐ(「敵は決めたとおりに動く」の相談どおり、
      // この個体だけ挙動を安定させる)。
      spawnEnemy(cellToWorldX(firstEnemyCell.c), cellToWorldZ(firstEnemyCell.r), [0]);
      const tutorialEnemy = enemies[enemies.length - 1];
      if (tutorialEnemy) {
        tutorialEnemy.isTutorialEnemy = true;
        tutorialEnemy.maxHp = Math.round(tutorialEnemy.maxHp * 2.2);
        tutorialEnemy.hp = tutorialEnemy.maxHp;
      }
    }

    // 雑魚敵 (1階は少しだけ控えめに。上の狙い配置ぶんを引いた残りをランダム配置)
    let spawned = 0, guard = 0;
    const remainingEnemyCount = firstEnemyCell ? 5 : 6;
    while (spawned < remainingEnemyCount && guard < 500) {
      guard++;
      const r = Math.floor(Math.random() * MAZE_ROWS);
      const c = Math.floor(Math.random() * MAZE_COLS);
      const key = `${r},${c}`;
      if (usedCells.has(key)) continue;
      usedCells.add(key);
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), [0, 2]);
      spawned++;
    }

    // 2階への階段 (2026/07/25 追加: 1階の奥がボスの間ではなく2階へつながる)
    spawnBossGate(cellToWorldX(stairCell.c), cellToWorldZ(stairCell.r), {
      kind: 'stairs',
      label: '2かいへ すすみますか？',
      desc:  'ケーキのしま 2かいへの かいだんだ',
      nextAction: () => setupStage1Floor2(),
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
      spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage1-f1-chest-${r}-${c}`);
      chestSpawned++;
    }

    // 隠しモンスター (2026/07/27 追加: Zキー/決定で調べると出現。1階と同じ敵プールを使う)
    {
      let secretGuard = 0;
      while (secretGuard < 500) {
        secretGuard++;
        const r = Math.floor(Math.random() * MAZE_ROWS);
        const c = Math.floor(Math.random() * MAZE_COLS);
        const key = `${r},${c}`;
        if (chestUsed.has(key)) continue;
        chestUsed.add(key);
        placeHiddenStageSecret(cellToWorldX(c), cellToWorldZ(r), { kind: 'enemy', allowedIndices: [0, 2] });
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
        spawnCorridorEntrance(cellToWorldX(c), cellToWorldZ(r), 1);
        break;
      }
    }

    // 装飾岩 (当たり判定なし)
    for (let i = 0; i < 10; i++) {
      const r    = Math.floor(Math.random() * MAZE_ROWS);
      const c    = Math.floor(Math.random() * MAZE_COLS);
      const rock = makeRock(
        cellToWorldX(c) + (Math.random() - 0.5) * 1.5,
        cellToWorldZ(r) + (Math.random() - 0.5) * 1.5
      );
      rock.scale.setScalar(0.6);
      scene.add(rock);
      stageDecorations.push(rock);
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

  // 2026/08/13 追加: 洞窟に入って最初に感じる甘い香りの会話 (初回のみ)
  if (typeof showDialogueOnce === 'function' && typeof STORY !== 'undefined' && STORY.stage1FloorOneSmell) {
    scopedStoryTimeout(() => showDialogueOnce('seenStage1FloorOneSmell', STORY.stage1FloorOneSmell), 400);
  }
}

/** ステージ1・2階 (2026/07/25 追加: 奥に固定の宝箱と、ホールケーキ王への本当のボスゲート) */
function setupStage1Floor2() {
  currentStageNo = 1;
  currentMapMode = 'stage';
  stage1Floor = 2;
  setStage1Guide('2かい：回復しながら 奥のボスの間を目指そう');

  if (typeof playBgm === 'function') playBgm(BGM_PATHS.stage1);
  withSeededRandom(STAGE1_F2_SEED, () => {
    clearStageObjects();
    setupMazeFloor();
    setDungeonAtmosphere();

    // 2階は1階よりも少し不穏な色合いの壁にして視覚的に区別する
    wallMat.color.setHex(0x6a5648);
    mazeFloorMat.color.setHex(0x352b24); // 2026/08/15 追加

    const grid     = generateMaze(MAZE_COLS, MAZE_ROWS);
    const bossCell = findFarthestCell(grid, MAZE_COLS, MAZE_ROWS);
    const deepCell = findSecondFarthestCell(grid, MAZE_COLS, MAZE_ROWS, bossCell.r, bossCell.c);
    braidMaze(grid, MAZE_COLS, MAZE_ROWS);
    resetExploration(grid, 'ステージ1 (2かい)');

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
      () => Math.random() < 0.55 ? buildBerryBushProp(0x6a5a34, 0xff8fa8) : buildRockClusterProp(0xc9a878),
      { density: 0.3, excludeCells: [{ r: 0, c: 0 }] });

    // プレイヤーは階段を上がってきた位置からスタート
    const startX = cellToWorldX(0), startZ = cellToWorldZ(0);
    player.position.set(startX, 0, startZ);
    player.rotation.y = 0;
    fieldPartyModels.forEach((m, i) => {
      m.position.set(startX, 0, startZ - 1.3 * (i + 1));
    });

    // 雑魚敵 8体 (2階は少しだけ控えめに)
    const usedCells = new Set([`0,0`, `${bossCell.r},${bossCell.c}`, `${deepCell.r},${deepCell.c}`]);
    let spawned = 0, guard = 0;
    while (spawned < 8 && guard < 500) {
      guard++;
      const r = Math.floor(Math.random() * MAZE_ROWS);
      const c = Math.floor(Math.random() * MAZE_COLS);
      const key = `${r},${c}`;
      if (usedCells.has(key)) continue;
      usedCells.add(key);
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), [0, 2, 4]); // 2026/08/03 修正: [0,2,5]だと自然属性の「もりのぬし」がケーキ島に混ざってしまう誤りだったため、ケーキ系の「抹茶ロール」(4)に修正
      spawned++;
    }

    // ボスの間へのゲート (ホールケーキ王)
    spawnBossGate(cellToWorldX(bossCell.c), cellToWorldZ(bossCell.r));

    // 固定の宝箱 (2026/07/25 追加: 奥のいちばん深いセルに固定配置。一度開けたら二度と出現しない)
    spawnChest(cellToWorldX(deepCell.c), cellToWorldZ(deepCell.r), false, 'stage1-f2-fixed-chest');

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
        spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage1-f2-chest-${r}-${c}`);
        break;
      }
    }

    // いやしのいずみ (2026/08/03 修正: 道中/ボス手前ではなく、ゲートを抜けてボスの間に
    // 入ってすぐの場所(setupBossArena側)に1箇所だけ置くよう変更したため、ここでは配置しない
    for (let i = 0; i < 10; i++) {
      const r    = Math.floor(Math.random() * MAZE_ROWS);
      const c    = Math.floor(Math.random() * MAZE_COLS);
      const rock = makeRock(
        cellToWorldX(c) + (Math.random() - 0.5) * 1.5,
        cellToWorldZ(r) + (Math.random() - 0.5) * 1.5
      );
      rock.scale.setScalar(0.6);
      scene.add(rock);
      stageDecorations.push(rock);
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

  // 2026/08/13 追加: 2階に上がってすぐの「もっと甘い匂いがする」会話 (初回のみ)
  if (typeof showDialogueOnce === 'function' && typeof STORY !== 'undefined' && STORY.stage1FloorTwoSmell) {
    scopedStoryTimeout(() => showDialogueOnce('seenStage1FloorTwoSmell', STORY.stage1FloorTwoSmell), 400);
  }
}
