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
const STAGE6_VILLAGE_SEED: number = 680400;
const STAGE6_F1_SEED: number = 680401;
const STAGE6_F2_SEED: number = 680402;
let   stage6Floor: number     = 1;

/* ---------------------------------------------------------
   2026/09/03 追加: 干潮/満潮ギミック用の状態。
   スタート地点(0,0)から、釣りゲートに使っていない方の開いた方向へ
   さらに1マス分奥に「隠し小部屋」を作り、既存の迷路生成の壁とは
   完全に独立した取り外し可能な壁(1枚)で塞ぐ。本来の進行ルート
   (迷路そのものと釣りゲート)には一切干渉しないため、
   満潮のタイミングが悪くても詰みは発生しない。
--------------------------------------------------------- */
const STAGE6_TIDE_INTERVAL_MS = 40000; // 40秒ごとに切り替え
const STAGE6_TIDE_WARN_MS     = 6000;  // 切り替え6秒前に予告
let stage6TideOpen: boolean          = false;
let stage6TideNextSwitchAt: number   = 0;
let stage6TideWarned: boolean        = false;
let stage6TideWallHandle: any        = null;
let stage6TideNicheActive: boolean   = false;
let stage6TideBadgeState: number     = -1; // -1:未表示 0:満潮 1:干潮
let stage6TideWallX: number | null   = null;
let stage6TideWallZ: number | null   = null;
let stage6TideWallW: number          = 0;
let stage6TideWallD: number          = 0;

/** 港・市場らしい、あたたかみのある海辺の雰囲気に切り替える */
function setHarborAtmosphere(): void {
  const scene = window.scene;
  const hemi = window.hemi;
  const sun = window.sun;
  if (scene) {
    scene.background.setHex(0x2a4a48);
    if (scene.fog) {
      scene.fog.color.setHex(0x3a5a52);
      scene.fog.near = 8;
      scene.fog.far  = 28;
    }
  }
  if (hemi) hemi.intensity = 0.82;
  if (sun) sun.intensity  = 0.43; // 旧: hemi 0.7 / sun 0.4
  // 2026/12/02 追加: 時間帯のライティングを重ねる
  if (typeof window.applyFieldMood === 'function') window.applyFieldMood(typeof currentStageNo === 'number' ? currentStageNo : 1);
}
window.setHarborAtmosphere = setHarborAtmosphere;

/** ステージ6の入り口 (島から選ぶと、まず村マップから始まる) */
function setupStage6(): void {
  captureUsesLeft = typeof window.MAX_CAPTURE_USES === 'number' ? window.MAX_CAPTURE_USES : 3;
  setRaftVisual(false);
  if (typeof stopStage6TideCycle === 'function') stopStage6TideCycle();
  const bgmPaths = window.BGM_PATHS || {};
  setupStageVillage(6, {
    seed: STAGE6_VILLAGE_SEED,
    atmosphereFn: setHarborAtmosphere,
    wallColor: 0x5a4a36,
    bgm: bgmPaths.village,
    enterDungeon: setupStage6Floor1,
    decorateFn: decorateStage6Village,
  });
}
window.setupStage6 = setupStage6;

/**
 * ステージ6の村エリア専用の小物配置 (2026/08/13 追加)
 */
function decorateStage6Village(startX: number, startZ: number, half: number): void {
  if (typeof spawnVillagerNPC === 'function' && typeof window.getVillageDialogueLines === 'function') {
    spawnVillagerNPC(-3, -1, window.getVillageDialogueLines(6));
  }

  const scene = window.scene;
  const cornerInset = half - 1.5;
  [[-cornerInset, -cornerInset], [cornerInset, -cornerInset], [-cornerInset, cornerInset], [cornerInset, cornerInset]]
    .forEach(([x, z]) => {
      const lantern = (typeof window.buildStoneLantern === 'function') ? window.buildStoneLantern() : new THREE.Group();
      lantern.position.set(x, 0, z);
      if (scene) scene.add(lantern);
      stageDecorations.push(lantern);
      obstacles.push({ x, z, r: 0.45 });
    });

  const crateSpots = [
    { x: -3.8, z: 0.4 },
    { x: 4.0,  z: -1.8 },
    { x: 1.8,  z: 2.6 },
  ];
  crateSpots.forEach(spot => {
    const stack = (typeof window.buildCrateBuoyStack === 'function') ? window.buildCrateBuoyStack() : new THREE.Group();
    stack.position.set(spot.x, 0, spot.z);
    stack.rotation.y = Math.random() * Math.PI * 2;
    if (scene) scene.add(stack);
    stageDecorations.push(stack);
    obstacles.push({ x: spot.x, z: spot.z, r: 0.85 });
  });

  const netSpots = [
    { x: -2.0, z: -3.6, rot: 0.15 },
    { x: 3.6,  z: 3.2,  rot: Math.PI / 2 + 0.1 },
  ];
  netSpots.forEach(spot => {
    const net = (typeof window.buildDryingNet === 'function') ? window.buildDryingNet() : new THREE.Group();
    net.position.set(spot.x, 0, spot.z);
    net.rotation.y = spot.rot;
    if (scene) scene.add(net);
    stageDecorations.push(net);
    obstacles.push({ x: spot.x, z: spot.z, r: 1.3 });
  });
}

/* =========================================================
   2026/12/02 追加: ステージ6の渓谷レイアウト。
   渓谷の川のように曲がりくねった一本道(幅1セル)が西から東へ進み、
   途中で川(列6)を3回渡る。横穴は3つ(貝の横穴・サンゴの横穴・岩の横穴)。
   形は長方形にこだわらず、渓谷らしく自由な形にしている。
   入口は(0,0)、ボス(うに大王)は一番遠いセル(6,14)・距離30。
   横穴は currentMazeRooms にも登録する(ワープの渦の行き先に使うため)。
   レイアウトは決め打ちで、ランダム要素は無い(配置はシードで固定される)。
   ========================================================= */

/** 渓谷のサイズ(15x7)。STAGE_MAZE_SIZES の 6 と同じ。 */
const SEAFOOD_VALLEY_COLS = 15;
const SEAFOOD_VALLEY_ROWS = 7;
/** 川の列(北から南へ流れる)。橋は(2,6)・(4,6)・(6,6)の3か所。 */
const SEAFOOD_RIVER_C = 6;

/** 歩けないセルのキー一覧(渓谷の壁・川など、開口が1つも無いセル)。配置の除外用。 */
function seafoodUnwalkableKeys(grid: MazeCell[][], cols: number, rows: number): Set<string> {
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

function generateSeafoodValleyMaze(cols: number, rows: number): MazeCell[][] {
  // 15x7以外では渓谷の形が作れないので、今まで通りの迷路にする
  if (cols !== SEAFOOD_VALLEY_COLS || rows !== SEAFOOD_VALLEY_ROWS) return generateMaze(cols, rows);
  const grid: MazeCell[][] = [];
  for (let r = 0; r < rows; r++) {
    const row: MazeCell[] = [];
    for (let c = 0; c < cols; c++) {
      row.push({ visited: true, walls: { N: true, S: true, E: true, W: true } });
    }
    grid.push(row);
  }

  // 隣り合う2セルのあいだの壁を1枚開ける(範囲外なら何もしない)
  const openBetween = (r1: number, c1: number, r2: number, c2: number): void => {
    if (r1 < 0 || r1 >= rows || c1 < 0 || c1 >= cols) return;
    if (r2 < 0 || r2 >= rows || c2 < 0 || c2 >= cols) return;
    if (r2 === r1 + 1 && c2 === c1) { grid[r1]![c1]!.walls.S = false; grid[r2]![c2]!.walls.N = false; }
    else if (r2 === r1 - 1 && c2 === c1) { grid[r1]![c1]!.walls.N = false; grid[r2]![c2]!.walls.S = false; }
    else if (c2 === c1 + 1 && r2 === r1) { grid[r1]![c1]!.walls.E = false; grid[r2]![c2]!.walls.W = false; }
    else if (c2 === c1 - 1 && r2 === r1) { grid[r1]![c1]!.walls.W = false; grid[r2]![c2]!.walls.E = false; }
  };
  // 部屋(r0,c0から高さh・幅w)の内部の壁を全部開ける
  const openRoom = (r0: number, c0: number, h: number, w: number): void => {
    for (let r = r0; r < r0 + h; r++) {
      for (let c = c0; c < c0 + w; c++) {
        if (r + 1 < r0 + h) openBetween(r, c, r + 1, c);
        if (c + 1 < c0 + w) openBetween(r, c, r, c + 1);
      }
    }
  };
  // 1本道(セルの並び)を開ける
  const openPath = (cells: [number, number][]): void => {
    for (let i = 0; i + 1 < cells.length; i++) {
      openBetween(cells[i]![0], cells[i]![1], cells[i + 1]![0], cells[i + 1]![1]);
    }
  };
  // 1セルをふさぐ(丸みを出すため横穴の角を切るときに使う)。隣のセルの共有壁も閉じる。
  const closeCell = (r: number, c: number): void => {
    if (r < 0 || r >= rows || c < 0 || c >= cols) return;
    grid[r]![c]!.walls = { N: true, S: true, E: true, W: true };
    if (r > 0) grid[r - 1]![c]!.walls.S = true;
    if (r + 1 < rows) grid[r + 1]![c]!.walls.N = true;
    if (c > 0) grid[r]![c - 1]!.walls.E = true;
    if (c + 1 < cols) grid[r]![c + 1]!.walls.W = true;
  };

  // メインの廊下: 渓谷の川のように曲がりくねった一本道(西→東、距離30)
  openPath([
    [0, 0], [1, 0], [2, 0],
    [2, 1], [2, 2], [2, 3], [2, 4], [2, 5], [2, 6], [2, 7], [2, 8],
    [3, 8], [4, 8],
    [4, 7], [4, 6], [4, 5], [4, 4], [4, 3],
    [5, 3], [6, 3],
    [6, 4], [6, 5], [6, 6], [6, 7], [6, 8], [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14],
  ]);
  // 干潮小部屋への入口(0,1)。東は行き止まりで、(0,1)の東の壁は閉じたままにする。
  openBetween(0, 0, 0, 1);
  // 横穴3つ
  openRoom(3, 0, 3, 3); // 貝の横穴(西)
  openBetween(2, 1, 3, 1); // 貝の横穴への入口
  openRoom(0, 9, 3, 3); // サンゴの横穴(北東)
  closeCell(0, 9); // 丸みを出すため上の角2つを切る
  closeCell(0, 11);
  openBetween(2, 8, 2, 9); // サンゴの横穴への細道
  openBetween(2, 9, 1, 9);
  openRoom(3, 10, 3, 3); // 岩の横穴(東)
  openBetween(4, 8, 4, 9); // 岩の横穴への細道
  openBetween(4, 9, 4, 10);
  openBetween(4, 10, 3, 10);
  // 川(列6)は壁でふさいだままにしておく。橋の3セル(2,6)・(4,6)・(6,6)だけが
  // メインの廊下の開口で渡れる(川のセル自体は開口が無いので歩けない)。

  // 横穴3つを currentMazeRooms に登録する(ワープの渦の行き先に使うため)。
  const rooms: MazeRoom[] = [
    { r: 3, c: 0, w: 3, h: 3, centerR: 4, centerC: 1 },
    { r: 0, c: 9, w: 3, h: 3, centerR: 1, centerC: 10 },
    { r: 3, c: 10, w: 3, h: 3, centerR: 4, centerC: 11 },
  ];
  currentMazeRooms = rooms;
  if (typeof window !== 'undefined') window.currentMazeRooms = rooms;
  return grid;
}

/**
 * 川(列6)と橋の下に水面を出す (2026/12/03 追加・見た目だけ)。
 * 川のセルには通常の高さの水面、橋のセル(開口があるセル)には
 * 橋の下用の低い水面を敷く。歩ける・歩けないの判定はグリッドの
 * 壁のままで、水面は一切関与しない。渓谷レイアウト(15x7)の
 * ときだけ出す。乱数は使わない(配置のシードがずれるのを防ぐため)。
 */
function spawnSeafoodRiverWater(grid: MazeCell[][], cols: number, rows: number): void {
  if (cols !== SEAFOOD_VALLEY_COLS || rows !== SEAFOOD_VALLEY_ROWS) return;
  if (typeof window.spawnMazeWaterSurface !== 'function') return;
  const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;
  for (let r = 0; r < rows; r++) {
    const cell = grid[r]![SEAFOOD_RIVER_C]!;
    if (!cell || !cell.walls) continue;
    const isBridge = !(cell.walls.N && cell.walls.S && cell.walls.E && cell.walls.W);
    window.spawnMazeWaterSurface(
      cellToWorldX(SEAFOOD_RIVER_C), cellToWorldZ(r), cellConst,
      isBridge, (r * 11 + SEAFOOD_RIVER_C * 5) * 0.7
    );
  }
}

function setupStage6Floor1(): void {
  currentStageNo = 6;
  currentMapMode = 'stage';
  stage6Floor = 1;

  if (typeof window.playBgm === 'function' && typeof window.getStageBgm === 'function') {
    window.playBgm(window.getStageBgm(6));
  }
  withSeededRandom(STAGE6_F1_SEED, () => {
    clearStageObjects();
    applyStageMazeSize(6);

    const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 15;
    const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 15;
    const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;
    const wallThick = typeof window.WALL_THICKNESS === 'number' ? window.WALL_THICKNESS : 0.5;

    // 2026/12/02 変更: グリッド生成と resetExploration() を setupMazeFloor() の
    // 前に回した。setupMazeFloor() は末尾でランドマーク→謎の老人・ランダムイベントを
    // 出すが、その置き場所を決める findNearbyFreeCell() は currentMazeGrid(今の階の
    // グリッド)を見るため。以前はグリッド生成より先に呼ばれていて、前の階のグリッドで
    // 判定していたので、歩けないセルの上に家や老人が置かれることがあった(ステージ2・5・8と同じ)。
    // generateSeafoodValleyMaze・findFarthestCell・seafoodUnwalkableKeys・
    // resetExploration は Math.random を使わないので、シード付き乱数の流れは変わらない。
    const grid      = generateSeafoodValleyMaze(cols, rows);
    const stairCell = findFarthestCell(grid, cols, rows);
    const valleyBlocked = seafoodUnwalkableKeys(grid, cols, rows);
    const valleyBlockedCells = [...valleyBlocked].map(k => {
      const parts = k.split(',');
      return { r: Number(parts[0]), c: Number(parts[1]) };
    });
    resetExploration(grid, 'ステージ6 (1かい)');

    setupMazeFloor();
    setHarborAtmosphere();

    wallMat.color.setHex(0x5a4a36);
    mazeFloorMat.color.setHex(0x2d251b);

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

    // 2026/12/03 追加: 川と橋の下に水面を出す(見た目だけ)
    spawnSeafoodRiverWater(grid, cols, rows);

    scatterMazeDecorations(grid, cols, rows,
      () => (typeof window.buildRockClusterProp === 'function') ? window.buildRockClusterProp(0x7a7266) : new THREE.Group(),
      { density: 0.3, excludeCells: [{ r: 0, c: 0 }, ...valleyBlockedCells] });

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

      // 2026/09/03 追加: 干潮小部屋。釣りゲートに使っていない別方向(openDirs[1])が
      // あれば、そこからさらに1マス奥に隠し小部屋を作る。既存の迷路の壁配置とは
      // 完全に独立した座標(cellConst*1.5ぶん先)を使うため、絶対に重ならない。
      if (openDirs.length >= 2) {
        const tideDir = openDirs[1]!;
        let niCx = startX, niCz = startZ;
        if (tideDir.key === 'N') niCz = startZ - cellConst * 1.5;
        if (tideDir.key === 'S') niCz = startZ + cellConst * 1.5;
        if (tideDir.key === 'E') niCx = startX + cellConst * 1.5;
        if (tideDir.key === 'W') niCx = startX - cellConst * 1.5;

        if (tideDir.key === 'N' || tideDir.key === 'S') {
          const doorZ = tideDir.key === 'N' ? niCz + cellConst * 0.5 : niCz - cellConst * 0.5;
          const farZ  = tideDir.key === 'N' ? niCz - cellConst * 0.5 : niCz + cellConst * 0.5;
          stage6TideWallX = niCx; stage6TideWallZ = doorZ; stage6TideWallW = cellConst; stage6TideWallD = wallThick;
          stage6TideWallHandle = addRemovableWallSegment(niCx, doorZ, cellConst, wallThick);
          addWallSegment(niCx, farZ, cellConst, wallThick);
          addWallSegment(niCx - cellConst / 2, niCz, wallThick, cellConst);
          addWallSegment(niCx + cellConst / 2, niCz, wallThick, cellConst);
        } else {
          const doorX = tideDir.key === 'E' ? niCx - cellConst * 0.5 : niCx + cellConst * 0.5;
          const farX  = tideDir.key === 'E' ? niCx + cellConst * 0.5 : niCx - cellConst * 0.5;
          stage6TideWallX = doorX; stage6TideWallZ = niCz; stage6TideWallW = wallThick; stage6TideWallD = cellConst;
          stage6TideWallHandle = addRemovableWallSegment(doorX, niCz, wallThick, cellConst);
          addWallSegment(farX, niCz, wallThick, cellConst);
          addWallSegment(niCx, niCz - cellConst / 2, cellConst, wallThick);
          addWallSegment(niCx, niCz + cellConst / 2, cellConst, wallThick);
        }

        spawnChest(niCx, niCz, true, 'stage6-tide-niche-chest');
        stage6TideNicheActive = true;
        startStage6TideCycle();
      } else {
        stage6TideNicheActive = false;
      }
    }

    const usedCells = new Set([...valleyBlocked, `0,0`, `${stairCell.r},${stairCell.c}`]);
    let spawned = 0, guard = 0;
    while (spawned < 8 && guard < 500) {
      guard++;
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      const key = `${r},${c}`;
      if (usedCells.has(key)) continue;
      usedCells.add(key);
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), [18, 19, 20, 21, 22]);
      spawned++;
    }

    spawnBossGate(cellToWorldX(stairCell.c), cellToWorldZ(stairCell.r), {
      kind: 'stairs',
      label: '2かいへ すすみますか？',
      desc:  '魚介のしま 2かいへの かいだんだ',
      nextAction: () => setupStage6Floor2(),
    });

    const chestUsed = new Set([...valleyBlocked, `0,0`, `${stairCell.r},${stairCell.c}`]);
    let chestSpawned = 0, chestGuard = 0;
    while (chestSpawned < 2 && chestGuard < 500) {
      chestGuard++;
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      const key = `${r},${c}`;
      if (chestUsed.has(key)) continue;
      chestUsed.add(key);
      spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage6-f1-chest-${r}-${c}`);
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
        placeHiddenStageSecret(cellToWorldX(c), cellToWorldZ(r), { kind: 'chest', id: `stage6-f1-secret-${r}-${c}` });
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
        spawnCorridorEntrance(cellToWorldX(c), cellToWorldZ(r), 6);
        break;
      }
    }

    const scene = window.scene;
    for (let i = 0; i < 12; i++) {
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      if (valleyBlocked.has(`${r},${c}`)) continue;
      if (typeof window.makeReefRock === 'function') {
        const reef = window.makeReefRock(
          cellToWorldX(c) + (Math.random() - 0.5) * 1.5,
          cellToWorldZ(r) + (Math.random() - 0.5) * 1.5
        );
        if (scene) scene.add(reef);
        stageDecorations.push(reef);
      }
    }

    for (let i = 0; i < 9; i++) {
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      if (valleyBlocked.has(`${r},${c}`)) continue;
      spawnTorch(
        cellToWorldX(c) + (Math.random() - 0.5) * 1.6,
        cellToWorldZ(r) + (Math.random() - 0.5) * 1.6
      );
    }

    // 2026/11/09 追加: 迷宮内モンスター会話イベント
    if (typeof spawnStageMonsterDialogues === 'function') {
      spawnStageMonsterDialogues(6, grid, cols, rows, usedCells);
    }

    // 2026/12/03 追加(df): 迷宮のトレーナーNPC(1階に1人)
    if (typeof spawnStageTrainers === 'function') {
      spawnStageTrainers(6, 1, grid, cols, rows, usedCells);
    }

    // 2026/12/03 追加(dm): 隠し部屋（ひび割れた壁の後ろの小さな部屋）
    if (typeof spawnHiddenRoomForGridStage === 'function') spawnHiddenRoomForGridStage(6, 0);
  });

  if (typeof window.showDialogueOnce === 'function' && typeof window.STORY !== 'undefined' && window.STORY.stage6FloorOneMood) {
    if (typeof window.scopedStoryTimeout === 'function') {
      window.scopedStoryTimeout(() => window.showDialogueOnce('seenStage6FloorOneMood', window.STORY.stage6FloorOneMood), 400);
    }
  }
}
window.setupStage6Floor1 = setupStage6Floor1;

/** ステージ6・2階 */
function setupStage6Floor2(): void {
  currentStageNo = 6;
  currentMapMode = 'stage';
  stage6Floor = 2;
  if (typeof stopStage6TideCycle === 'function') stopStage6TideCycle();

  if (typeof window.playBgm === 'function' && typeof window.getStageBgm === 'function') {
    window.playBgm(window.getStageBgm(6));
  }
  withSeededRandom(STAGE6_F2_SEED, () => {
    clearStageObjects();
    applyStageMazeSize(6);

    const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 15;
    const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 15;
    const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;
    const wallThick = typeof window.WALL_THICKNESS === 'number' ? window.WALL_THICKNESS : 0.5;

    // 2026/12/02 変更: 1かいと同じく、グリッド生成と resetExploration() を
    // setupMazeFloor() の前に回した(理由は1かいと同じ)。
    const grid     = generateSeafoodValleyMaze(cols, rows);
    const bossCell = findFarthestCell(grid, cols, rows);
    const deepCell = findSecondFarthestCell(grid, cols, rows, bossCell.r, bossCell.c);
    const valleyBlocked = seafoodUnwalkableKeys(grid, cols, rows);
    const valleyBlockedCells = [...valleyBlocked].map(k => {
      const parts = k.split(',');
      return { r: Number(parts[0]), c: Number(parts[1]) };
    });
    resetExploration(grid, 'ステージ6 (2かい)');

    setupMazeFloor();
    setHarborAtmosphere();

    wallMat.color.setHex(0x362a1e);
    mazeFloorMat.color.setHex(0x1b150f);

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

    // 2026/12/03 追加: 川と橋の下に水面を出す(見た目だけ)
    spawnSeafoodRiverWater(grid, cols, rows);

    scatterMazeDecorations(grid, cols, rows,
      () => (typeof window.buildRockClusterProp === 'function') ? window.buildRockClusterProp(0x7a7266) : new THREE.Group(),
      { density: 0.3, excludeCells: [{ r: 0, c: 0 }, ...valleyBlockedCells] });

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

    const usedCells = new Set([...valleyBlocked, `0,0`, `${bossCell.r},${bossCell.c}`, `${deepCell.r},${deepCell.c}`]);
    let spawned = 0, guard = 0;
    while (spawned < 10 && guard < 500) {
      guard++;
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      const key = `${r},${c}`;
      if (usedCells.has(key)) continue;
      usedCells.add(key);
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), [18, 19, 20, 21, 22]);
      spawned++;
    }

    spawnBossGate(cellToWorldX(bossCell.c), cellToWorldZ(bossCell.r), {
      label: 'うに大王が 待ちうけている…！ すすみますか？',
      desc:  'この先に入ると、たおすまで もどれません',
    });

    spawnChest(cellToWorldX(deepCell.c), cellToWorldZ(deepCell.r), false, 'stage6-f2-fixed-chest');

    const chestUsed = new Set([...valleyBlocked, `0,0`, `${bossCell.r},${bossCell.c}`, `${deepCell.r},${deepCell.c}`]);
    {
      let chestGuard = 0;
      while (chestGuard < 500) {
        chestGuard++;
        const r = Math.floor(Math.random() * rows);
        const c = Math.floor(Math.random() * cols);
        const key = `${r},${c}`;
        if (chestUsed.has(key)) continue;
        chestUsed.add(key);
        spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage6-f2-chest-${r}-${c}`);
        break;
      }
    }

    const scene = window.scene;
    for (let i = 0; i < 12; i++) {
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      if (valleyBlocked.has(`${r},${c}`)) continue;
      if (typeof window.makeReefRock === 'function') {
        const reef = window.makeReefRock(
          cellToWorldX(c) + (Math.random() - 0.5) * 1.5,
          cellToWorldZ(r) + (Math.random() - 0.5) * 1.5
        );
        if (scene) scene.add(reef);
        stageDecorations.push(reef);
      }
    }

    for (let i = 0; i < 9; i++) {
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      if (valleyBlocked.has(`${r},${c}`)) continue;
      spawnTorch(
        cellToWorldX(c) + (Math.random() - 0.5) * 1.6,
        cellToWorldZ(r) + (Math.random() - 0.5) * 1.6
      );
    }

    // 2026/11/09 追加: 迷宮内モンスター会話イベント
    if (typeof spawnStageMonsterDialogues === 'function') {
      spawnStageMonsterDialogues(6, grid, cols, rows, usedCells);
    }

    // 2026/12/03 追加(df): 迷宮のトレーナーNPC(2階に1人)
    if (typeof spawnStageTrainers === 'function') {
      spawnStageTrainers(6, 2, grid, cols, rows, usedCells);
    }
  });

  if (typeof window.showDialogueOnce === 'function' && typeof window.STORY !== 'undefined' && window.STORY.stage6FloorTwoMood) {
    if (typeof window.scopedStoryTimeout === 'function') {
      window.scopedStoryTimeout(() => window.showDialogueOnce('seenStage6FloorTwoMood', window.STORY.stage6FloorTwoMood), 400);
    }
  }
}
window.setupStage6Floor2 = setupStage6Floor2;

/* ---------------------------------------------------------
   2026/09/03 追加: 干潮/満潮サイクルの管理。
   小部屋そのものはsetupStage6Floor1内で1回だけ生成し、ここでは
   取り外し可能な壁(stage6TideWallHandle)の着脱と、警告バッジの
   表示だけを行う。既存の迷路生成・進行ルートには一切関与しない。
--------------------------------------------------------- */
function startStage6TideCycle(): void {
  stage6TideOpen = false;
  stage6TideNextSwitchAt = Date.now() + STAGE6_TIDE_INTERVAL_MS;
  stage6TideWarned = false;
  stage6TideBadgeState = -1;
}
window.startStage6TideCycle = startStage6TideCycle;

function stopStage6TideCycle(): void {
  stage6TideNicheActive = false;
  stage6TideWallHandle = null;
  stage6TideWallX = null;
  stage6TideWallZ = null;
  const badge = document.getElementById('stage6-tide-badge');
  if (badge) badge.style.display = 'none';
  stage6TideBadgeState = -1;
}
window.stopStage6TideCycle = stopStage6TideCycle;

/** 満潮に戻す際、記憶しておいた座標で壁を再生成する */
function rebuildStage6TideWall(): void {
  if (stage6TideWallX === null || stage6TideWallZ === null) return;
  if (typeof addRemovableWallSegment === 'function') {
    stage6TideWallHandle = addRemovableWallSegment(stage6TideWallX, stage6TideWallZ, stage6TideWallW, stage6TideWallD);
  }
}

/** ステージ6の干潮/満潮サイクルを進める(毎フレーム呼び出す) */
function updateStage6Tide(): void {
  if (!stage6TideNicheActive) return;
  if (typeof currentStageNo === 'undefined' || currentStageNo !== 6 || currentMapMode !== 'stage' || stage6Floor !== 1) return;
  const badge = document.getElementById('stage6-tide-badge');
  if (!badge) return;

  const now = Date.now();
  const msLeft = stage6TideNextSwitchAt - now;

  if (msLeft <= 0) {
    stage6TideOpen = !stage6TideOpen;
    stage6TideNextSwitchAt = now + STAGE6_TIDE_INTERVAL_MS;
    stage6TideWarned = false;
    if (stage6TideOpen) {
      if (stage6TideWallHandle && typeof removeRemovableWallSegment === 'function') {
        removeRemovableWallSegment(stage6TideWallHandle);
        stage6TideWallHandle = null;
      }
      if (typeof window.showToast === 'function') window.showToast('潮が引いた……！ 隠れた道が現れた！');
    } else {
      rebuildStage6TideWall();
      if (typeof window.showToast === 'function') window.showToast('潮が満ちてきた……');
    }
  } else if (!stage6TideWarned && msLeft <= STAGE6_TIDE_WARN_MS) {
    stage6TideWarned = true;
    if (typeof window.showToast === 'function') {
      window.showToast(stage6TideOpen ? 'そろそろ 潮が満ちてくる ころだ……' : 'そろそろ 潮が引く ころだ……');
    }
  }

  const newState = stage6TideOpen ? 1 : 0;
  if (newState !== stage6TideBadgeState) {
    stage6TideBadgeState = newState;
    badge.textContent = stage6TideOpen ? '干潮 (道が開いている)' : '満潮';
    badge.style.color = stage6TideOpen ? '#3ac0e0' : 'var(--ink)';
    badge.style.display = 'flex';
  }
}
window.updateStage6Tide = updateStage6Tide;
