/* =========================================================
   maze-stage1.js — ステージ1: ケーキのしま
   (旧 maze.js を分割 / 2026/08/03 リファクタ)
   依存: maze-render.js, maze-generate.js
========================================================= */

/* ---------------------------------------------------------
   ステージ1: ケーキのしま (2026/07/25 修正: 1階/2階の2フロア構成に)
   同じseedで毎回同じレイアウトになるので、宝箱の位置を「奥に固定」できる。
--------------------------------------------------------- */
const STAGE1_VILLAGE_SEED: number = 190400;
const STAGE1_F1_SEED: number = 190401;
const STAGE1_F2_SEED: number = 190402;
let   stage1Floor: number     = 1;

// 2026/12/02: ケーキの同心円レイアウト(9x9・中心(4,4))。ケーキを上から見た層の形。
// 外側のリング(d=4)・クリームの壁(d=3)・中のリング(d=2)・クリームの壁(d=1)・中心(ボスの間)。
// クリームの壁は歩けないセルで、ドアのセルだけがリングをつなぐ。ドアはリングごとにずらす。
const CAKE_COLS = 9;
const CAKE_ROWS = 9;
const CAKE_CENTER_R = 4;
const CAKE_CENTER_C = 4;
const CAKE_DOOR_OUTER = { r: 7, c: 4 }; // d=3の帯のドア(南)。外側のリング→中のリング
const CAKE_DOOR_INNER = { r: 3, c: 4 }; // d=1の帯のドア(北)。中のリング→中心

/** 開口が1つも無いセル(クリームの壁)のキー一覧。敵や宝箱の配置ガードに使う */
function cakeUnwalkableKeys(grid: MazeCell[][], cols: number, rows: number): Set<string> {
  const keys = new Set<string>();
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cell = grid[r]![c]!;
      if (!cell || !cell.walls) { keys.add(`${r},${c}`); continue; }
      if (cell.walls.N && cell.walls.S && cell.walls.E && cell.walls.W) keys.add(`${r},${c}`);
    }
  }
  return keys;
}

/**
 * ケーキの同心円レイアウトを作る(9x9専用。それ以外は今まで通りの迷路にする)。
 * 外側のリング(32セル)→ドア(南)→中のリング(16セル)→ドア(西)→中心(ボスの間)。
 * リングの内部は全部開いていて、クリームの壁のセルはドア以外歩けない。
 */
function generateCakeMaze(cols: number, rows: number): MazeCell[][] {
  // 9x9以外ではケーキの層が作れないので、今まで通りの迷路にする
  if (cols !== CAKE_COLS || rows !== CAKE_ROWS) return generateMaze(cols, rows);
  const grid: MazeCell[][] = [];
  for (let r = 0; r < rows; r++) {
    const row: MazeCell[] = [];
    for (let c = 0; c < cols; c++) {
      row.push({ visited: true, walls: { N: true, S: true, E: true, W: true } });
    }
    grid.push(row);
  }

  // 中心からのチェビシェフ距離(d=0が中心、d=4が外側のリング)
  const cheb = (r: number, c: number): number =>
    Math.max(Math.abs(r - CAKE_CENTER_R), Math.abs(c - CAKE_CENTER_C));

  // 隣り合う2セルのあいだの壁を1枚開ける(範囲外なら何もしない)
  const openBetween = (r1: number, c1: number, r2: number, c2: number): void => {
    if (r1 < 0 || r1 >= rows || c1 < 0 || c1 >= cols) return;
    if (r2 < 0 || r2 >= rows || c2 < 0 || c2 >= cols) return;
    if (r2 === r1 + 1 && c2 === c1) { grid[r1]![c1]!.walls.S = false; grid[r2]![c2]!.walls.N = false; }
    else if (r2 === r1 - 1 && c2 === c1) { grid[r1]![c1]!.walls.N = false; grid[r2]![c2]!.walls.S = false; }
    else if (c2 === c1 + 1 && r2 === r1) { grid[r1]![c1]!.walls.E = false; grid[r2]![c2]!.walls.W = false; }
    else if (c2 === c1 - 1 && r2 === r1) { grid[r1]![c1]!.walls.W = false; grid[r2]![c2]!.walls.E = false; }
  };

  // リングの内部を開ける(d=4の外側のリングとd=2の中のリング)
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const d = cheb(r, c);
      if (d !== 4 && d !== 2) continue;
      if (c + 1 < cols && cheb(r, c + 1) === d) openBetween(r, c, r, c + 1);
      if (r + 1 < rows && cheb(r + 1, c) === d) openBetween(r, c, r + 1, c);
    }
  }

  // ドアを開ける(リングごとにずらす。まっすぐ進めないように南→北)。
  // 内側のドアは北側に置く(中のリングの北側が一番遠いので、中心が一番遠いセルになる)。
  openBetween(8, 4, CAKE_DOOR_OUTER.r, CAKE_DOOR_OUTER.c); // 外側のリング→ドアのセル
  openBetween(CAKE_DOOR_OUTER.r, CAKE_DOOR_OUTER.c, 6, 4); // ドアのセル→中のリング
  openBetween(2, 4, CAKE_DOOR_INNER.r, CAKE_DOOR_INNER.c); // 中のリング→ドアのセル
  openBetween(CAKE_DOOR_INNER.r, CAKE_DOOR_INNER.c, 4, 4); // ドアのセル→中心

  // リングを currentMazeRooms に登録する(ワープの渦の行き先に使うため)。
  // 中心(ボスの間)は登録しない(ワープでボスの間へ飛ばないように)。
  const rooms: MazeRoom[] = [
    { r: 0, c: 0, w: 9, h: 9, centerR: 0, centerC: 4 }, // 外側のリング(北の真ん中)
    { r: 2, c: 2, w: 5, h: 5, centerR: 6, centerC: 4 }, // 中のリング(南の真ん中)
  ];
  currentMazeRooms = rooms;
  if (typeof window !== 'undefined') window.currentMazeRooms = rooms;
  return grid;
}

function setStage1Guide(text: string): void {
  const el = document.getElementById('stage-guide-hint');
  if (!el) return;
  el.textContent = text;
  el.style.display = 'block';
}

/** ステージ1の入り口 (島から選ぶと、まず村マップから始まる) */
function setupStage1(): void {
  captureUsesLeft = typeof window.MAX_CAPTURE_USES === 'number' ? window.MAX_CAPTURE_USES : 3;
  setRaftVisual(false);
  const bgmPaths = window.BGM_PATHS || {};
  setupStageVillage(1, {
    seed: STAGE1_VILLAGE_SEED,
    atmosphereFn: setDungeonAtmosphere,
    wallColor: 0x8a7863,
    bgm: bgmPaths.village,
    enterDungeon: setupStage1Floor1,
    decorateFn: decorateStage1Village,
  });
  // 2026/10/01 変更: 村のチュートリアル中は「村を見てまわろう」の案内(village-town.ts)。終わっていれば従来の文言
  setStage1Guide(typeof window.getVillageTutorialGuide === 'function' ? window.getVillageTutorialGuide() : 'ステージ1：まずは 奥のゲートへ');
  if (typeof window.showDialogueOnce === 'function' && typeof window.STORY !== 'undefined' && window.STORY.stage1VillageTutorial) {
    if (typeof window.scopedStoryTimeout === 'function') {
      window.scopedStoryTimeout(() => window.showDialogueOnce('seenStage1VillageTutorial', window.STORY.stage1VillageTutorial), 400);
    }
  }
}
window.setupStage1 = setupStage1;

/**
 * ステージ1の村エリアに村人NPC(村の老人)を配置する
 */
function decorateStage1Village(startX: number, startZ: number, half: number): void {
  if (typeof spawnVillagerNPC === 'function' && typeof window.getVillageDialogueLines === 'function') {
    spawnVillagerNPC(-3, -1, window.getVillageDialogueLines(1));
  }
}

function setupStage1Floor1(): void {
  currentStageNo = 1;
  currentMapMode = 'stage';
  stage1Floor = 1;
  setStage1Guide('1かい：敵と戦いながら 2かいへの階段を探そう');

  const bgmPaths = window.BGM_PATHS || {};
  if (typeof window.playBgm === 'function') window.playBgm(bgmPaths.stage1);
  withSeededRandom(STAGE1_F1_SEED, () => {
    clearStageObjects();
    applyStageMazeSize(1);

    const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 15;
    const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 15;
    const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;
    const wallThick = typeof window.WALL_THICKNESS === 'number' ? window.WALL_THICKNESS : 0.5;

    // 2026/12/02 変更: グリッド生成と resetExploration() を setupMazeFloor() の
    // 前に回した。setupMazeFloor() は末尾でランドマーク→謎の老人・ランダムイベントを
    // 出すが、その置き場所を決める findNearbyFreeCell() は currentMazeGrid(今の階の
    // グリッド)を見るため。以前はグリッド生成より先に呼ばれていて、前の階のグリッドで
    // 判定していたので、歩けないセルの上に家や老人が置かれることがあった(ステージ2と同じ)。
    // generateCakeMaze・findFarthestCell・cakeUnwalkableKeys・
    // resetExploration は Math.random を使わないので、シード付き乱数の流れは変わらない。
    const grid      = generateCakeMaze(cols, rows);
    const stairCell = findFarthestCell(grid, cols, rows);
    const cakeBlocked = cakeUnwalkableKeys(grid, cols, rows);
    const cakeBlockedCells = [...cakeBlocked].map(k => {
      const parts = k.split(',');
      return { r: Number(parts[0]), c: Number(parts[1]) };
    });
    resetExploration(grid, 'ステージ1 (1かい)');

    setupMazeFloor();
    setDungeonAtmosphere();

    wallMat.color.setHex(0xf7d9c4);
    mazeFloorMat.color.setHex(0xc9955a);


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
      () => Math.random() < 0.55
        ? ((typeof window.buildCupcakeProp === 'function') ? window.buildCupcakeProp() : new THREE.Group())
        : ((typeof window.buildCandyCaneProp === 'function') ? window.buildCandyCaneProp() : new THREE.Group()),
      { density: 0.3, excludeCells: [{ r: 0, c: 0 }, ...cakeBlockedCells] });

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

    const startDist = bfsDistances(grid, cols, rows, 0, 0);
    let firstEnemyCell: { r: number; c: number } | null = null;
    for (const targetDist of [2, 3, 1]) {
      for (let r = 0; r < rows && !firstEnemyCell; r++) {
        for (let c = 0; c < cols && !firstEnemyCell; c++) {
          if (r === stairCell.r && c === stairCell.c) continue;
          if (startDist[r]![c] === targetDist) firstEnemyCell = { r, c };
        }
      }
      if (firstEnemyCell) break;
    }
    const usedCells = new Set<string>([...cakeBlocked, `0,0`, `${stairCell.r},${stairCell.c}`]);
    if (firstEnemyCell) {
      usedCells.add(`${firstEnemyCell.r},${firstEnemyCell.c}`);
      spawnEnemy(cellToWorldX(firstEnemyCell.c), cellToWorldZ(firstEnemyCell.r), [0]);
      const tutorialEnemy = enemies[enemies.length - 1];
      if (tutorialEnemy) {
        tutorialEnemy.isTutorialEnemy = true;
        tutorialEnemy.maxHp = Math.round(tutorialEnemy.maxHp * 2.2);
        tutorialEnemy.hp = tutorialEnemy.maxHp;
      }
    }

    let spawned = 0, guard = 0;
    const remainingEnemyCount = firstEnemyCell ? 5 : 6;
    while (spawned < remainingEnemyCount && guard < 500) {
      guard++;
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      const key = `${r},${c}`;
      if (usedCells.has(key)) continue;
      usedCells.add(key);
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), [0, 2]);
      spawned++;
    }

    spawnBossGate(cellToWorldX(stairCell.c), cellToWorldZ(stairCell.r), {
      kind: 'stairs',
      label: '2かいへ すすみますか？',
      desc:  'ケーキのしま 2かいへの かいだんだ',
      nextAction: () => setupStage1Floor2(),
    });

    const chestUsed = new Set<string>([...cakeBlocked, `0,0`, `${stairCell.r},${stairCell.c}`]);
    let chestSpawned = 0, chestGuard = 0;
    while (chestSpawned < 2 && chestGuard < 500) {
      chestGuard++;
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      const key = `${r},${c}`;
      if (chestUsed.has(key)) continue;
      chestUsed.add(key);
      spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage1-f1-chest-${r}-${c}`);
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
        placeHiddenStageSecret(cellToWorldX(c), cellToWorldZ(r), { kind: 'enemy', allowedIndices: [0, 2] });
        break;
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
        spawnCorridorEntrance(cellToWorldX(c), cellToWorldZ(r), 1);
        break;
      }
    }

    const scene = window.scene;
    {
      let rockPlaced = 0, rockGuard = 0;
      while (rockPlaced < 10 && rockGuard < 300) {
        rockGuard++;
        const r = Math.floor(Math.random() * rows);
        const c = Math.floor(Math.random() * cols);
        if (cakeBlocked.has(`${r},${c}`)) continue;
        if (typeof window.makeRock === 'function') {
          const rock = window.makeRock(
            cellToWorldX(c) + (Math.random() - 0.5) * 1.5,
            cellToWorldZ(r) + (Math.random() - 0.5) * 1.5
          );
          rock.scale.setScalar(0.6);
          if (scene) scene.add(rock);
          stageDecorations.push(rock);
        }
        rockPlaced++;
      }
    }

    {
      let torchPlaced = 0, torchGuard = 0;
      while (torchPlaced < 9 && torchGuard < 300) {
        torchGuard++;
        const r = Math.floor(Math.random() * rows);
        const c = Math.floor(Math.random() * cols);
        if (cakeBlocked.has(`${r},${c}`)) continue;
        spawnTorch(
          cellToWorldX(c) + (Math.random() - 0.5) * 1.6,
          cellToWorldZ(r) + (Math.random() - 0.5) * 1.6
        );
        torchPlaced++;
      }
    }

    // 2026/11/09 追加: 迷宮内モンスター会話イベント
    if (typeof spawnStageMonsterDialogues === 'function') {
      spawnStageMonsterDialogues(1, grid, cols, rows, usedCells);
    }

    // 2026/12/03 追加(dm): 隠し部屋（ひび割れた壁の後ろの小さな部屋）
    if (typeof spawnHiddenRoomForGridStage === 'function') spawnHiddenRoomForGridStage(1, 0);
  });

  if (typeof window.showDialogueOnce === 'function' && typeof window.STORY !== 'undefined' && window.STORY.stage1FloorOneSmell) {
    if (typeof window.scopedStoryTimeout === 'function') {
      window.scopedStoryTimeout(() => window.showDialogueOnce('seenStage1FloorOneSmell', window.STORY.stage1FloorOneSmell, () => {
        // 2026/12/03 追加: 弱点の説明フェーズ(初回のみ)。匂いの会話の直後に続け、
        // 最初の戦闘の前に「不足しがちな栄養 = 弱点」のルールを教える。
        // 匂いの会話を見終わっている既存セーブでも、完了コールバック経由で一度だけ流れる。
        // 2026/12/04 変更(段階1・案4): 2行版を見た人だけ seenWeaknessExplainerV2 を立てる。
        // 初めて弱点を突いたときの補足(weaknessHitTip)は、このフラグがある人だけに出す。
        // 旧5行版を見た既存セーブ(seenWeaknessExplainer のみ)には補足を出さないので、
        // 説明が二重になることはない。showDialogueOnce は既出だと即コールバックするので、
        // 判定は呼び出し前の状態で控えておく。
        if (window.STORY.weaknessExplainer) {
          const flags = (window as any).storyFlags;
          const alreadySeenExplainer = !!(flags && flags.seenWeaknessExplainer);
          // 2026/12/05 追加(会話選択肢パイロット②): 説明の直後に確認クイズを続ける。
          // weaknessExplainer 本体(2行)は変えず、クイズ行を連結して渡す。
          const explainerLines = window.STORY.weaknessExplainerQuiz
            ? window.STORY.weaknessExplainer.concat(window.STORY.weaknessExplainerQuiz)
            : window.STORY.weaknessExplainer;
          window.showDialogueOnce('seenWeaknessExplainer', explainerLines, () => {
            if (!alreadySeenExplainer && flags) flags.seenWeaknessExplainerV2 = true;
          });
        }
      }), 400);
    }
  }
}
window.setupStage1Floor1 = setupStage1Floor1;

/** ステージ1・2階 */
function setupStage1Floor2(): void {
  currentStageNo = 1;
  currentMapMode = 'stage';
  stage1Floor = 2;
  setStage1Guide('2かい：回復しながら 奥のボスの間を目指そう');

  const bgmPaths = window.BGM_PATHS || {};
  if (typeof window.playBgm === 'function') window.playBgm(bgmPaths.stage1);
  withSeededRandom(STAGE1_F2_SEED, () => {
    clearStageObjects();
    applyStageMazeSize(1);

    const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 15;
    const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 15;
    const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;
    const wallThick = typeof window.WALL_THICKNESS === 'number' ? window.WALL_THICKNESS : 0.5;

    // 2026/12/02 変更: グリッド生成と resetExploration() を setupMazeFloor() の
    // 前に回した(1かいと同じ理由。ランダムイベントの置き場所が今の階のグリッドを見るため)。
    const grid     = generateCakeMaze(cols, rows);
    const bossCell = findFarthestCell(grid, cols, rows);
    // 2026/12/02: 固定宝箱はドアのセルに置かない。ドアのセルは中心への唯一の入口で、
    // 2番目に遠いセルは必ずドアのセルになるため。ボスとドアを除いた中で一番遠いセル
    // (中のリングの北側(2,4))を使う。
    const distForChest = bfsDistances(grid, cols, rows, 0, 0);
    let deepCell = { r: 0, c: 0, d: -1 };
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (r === bossCell.r && c === bossCell.c) continue;
        if (r === CAKE_DOOR_OUTER.r && c === CAKE_DOOR_OUTER.c) continue;
        if (r === CAKE_DOOR_INNER.r && c === CAKE_DOOR_INNER.c) continue;
        if (distForChest[r]![c]! > deepCell.d) deepCell = { r, c, d: distForChest[r]![c]! };
      }
    }
    const cakeBlocked = cakeUnwalkableKeys(grid, cols, rows);
    const cakeBlockedCells = [...cakeBlocked].map(k => {
      const parts = k.split(',');
      return { r: Number(parts[0]), c: Number(parts[1]) };
    });
    resetExploration(grid, 'ステージ1 (2かい)');

    setupMazeFloor();
    setDungeonAtmosphere();

    wallMat.color.setHex(0x8a5a3c);
    mazeFloorMat.color.setHex(0x5a3a24);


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
      () => Math.random() < 0.55
        ? ((typeof window.buildCupcakeProp === 'function') ? window.buildCupcakeProp() : new THREE.Group())
        : ((typeof window.buildCandyCaneProp === 'function') ? window.buildCandyCaneProp() : new THREE.Group()),
      { density: 0.3, excludeCells: [{ r: 0, c: 0 }, ...cakeBlockedCells] });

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

    const usedCells = new Set<string>([...cakeBlocked, `0,0`, `${bossCell.r},${bossCell.c}`, `${deepCell.r},${deepCell.c}`]);
    let spawned = 0, guard = 0;
    while (spawned < 8 && guard < 500) {
      guard++;
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      const key = `${r},${c}`;
      if (usedCells.has(key)) continue;
      usedCells.add(key);
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), [0, 2, 4]);
      spawned++;
    }

    spawnBossGate(cellToWorldX(bossCell.c), cellToWorldZ(bossCell.r));
    spawnChest(cellToWorldX(deepCell.c), cellToWorldZ(deepCell.r), false, 'stage1-f2-fixed-chest');

    const chestUsed = new Set<string>([...cakeBlocked, `0,0`, `${bossCell.r},${bossCell.c}`, `${deepCell.r},${deepCell.c}`]);
    {
      let chestGuard = 0;
      while (chestGuard < 500) {
        chestGuard++;
        const r = Math.floor(Math.random() * rows);
        const c = Math.floor(Math.random() * cols);
        const key = `${r},${c}`;
        if (chestUsed.has(key)) continue;
        chestUsed.add(key);
        spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage1-f2-chest-${r}-${c}`);
        break;
      }
    }

    const scene = window.scene;
    {
      let rockPlaced = 0, rockGuard = 0;
      while (rockPlaced < 10 && rockGuard < 300) {
        rockGuard++;
        const r = Math.floor(Math.random() * rows);
        const c = Math.floor(Math.random() * cols);
        if (cakeBlocked.has(`${r},${c}`)) continue;
        if (typeof window.makeRock === 'function') {
          const rock = window.makeRock(
            cellToWorldX(c) + (Math.random() - 0.5) * 1.5,
            cellToWorldZ(r) + (Math.random() - 0.5) * 1.5
          );
          rock.scale.setScalar(0.6);
          if (scene) scene.add(rock);
          stageDecorations.push(rock);
        }
        rockPlaced++;
      }
    }

    {
      let torchPlaced = 0, torchGuard = 0;
      while (torchPlaced < 9 && torchGuard < 300) {
        torchGuard++;
        const r = Math.floor(Math.random() * rows);
        const c = Math.floor(Math.random() * cols);
        if (cakeBlocked.has(`${r},${c}`)) continue;
        spawnTorch(
          cellToWorldX(c) + (Math.random() - 0.5) * 1.6,
          cellToWorldZ(r) + (Math.random() - 0.5) * 1.6
        );
        torchPlaced++;
      }
    }
  });

  if (typeof window.showDialogueOnce === 'function' && typeof window.STORY !== 'undefined' && window.STORY.stage1FloorTwoSmell) {
    if (typeof window.scopedStoryTimeout === 'function') {
      window.scopedStoryTimeout(() => window.showDialogueOnce('seenStage1FloorTwoSmell', window.STORY.stage1FloorTwoSmell), 400);
    }
  }
}
window.setupStage1Floor2 = setupStage1Floor2;
