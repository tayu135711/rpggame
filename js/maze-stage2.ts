/* =========================================================
   maze-stage2.js — ステージ2: わがしのしま
   (旧 maze.js を分割 / 2026/08/03 リファクタ)
   依存: maze-render.js, maze-generate.js
========================================================= */

/* ---------------------------------------------------------
   ステージ2: わがしのしま (2026/07/25 修正: 森テーマの1階/2階構成に)
--------------------------------------------------------- */
const STAGE2_VILLAGE_SEED: number = 280400;
const STAGE2_F1_SEED: number = 280401;
const STAGE2_F2_SEED: number = 280402;
let   stage2Floor: number     = 1;
// 2026/12/07 追加: 2階のもち兵隊(突進イベントの3体)。2階を作り直すたびに入れ替える。
let   stage2MochiGuards: any[] = [];

/** ステージ2の入り口 (島から選ぶと、まず村マップから始まる) */
function setupStage2(): void {
  captureUsesLeft = typeof window.MAX_CAPTURE_USES === 'number' ? window.MAX_CAPTURE_USES : 3;
  setRaftVisual(false);
  const bgmPaths = window.BGM_PATHS || {};
  setupStageVillage(2, {
    seed: STAGE2_VILLAGE_SEED,
    atmosphereFn: setForestAtmosphere,
    wallColor: 0x3a4a28,
    bgm: bgmPaths.village,
    enterDungeon: setupStage2Floor1,
    decorateFn: decorateStage2Village,
  });
}
window.setupStage2 = setupStage2;

/**
 * ステージ2の村エリアに村人NPCを配置する
 */
function decorateStage2Village(startX: number, startZ: number, half: number): void {
  if (typeof spawnVillagerNPC !== 'function') return;
  if (typeof window.getVillageDialogueLines === 'function') {
    spawnVillagerNPC(-3, -1, window.getVillageDialogueLines(2));
  }

  const storyFlags = window.storyFlags || {};
  const metSweetPotato = storyFlags.metSweetPotatoStage2;
  if (metSweetPotato) {
    if (typeof window.getStage2SweetPotatoLines === 'function') {
      spawnVillagerNPC(3, 1.5, window.getStage2SweetPotatoLines, 'スイートポテト');
    }
    return;
  }

  if (typeof window.showDialogueWithEntrance === 'function' && typeof window.STORY !== 'undefined') {
    if (typeof window.scopedStoryTimeout === 'function') {
      window.scopedStoryTimeout(() => {
        if (window.storyFlags && window.storyFlags.metSweetPotatoStage2) return;
        window.showDialogueWithEntrance('スイートポテト', window.STORY.stage2MeetSweetPotato, () => {
          if (window.storyFlags) window.storyFlags.metSweetPotatoStage2 = true;
          if (typeof window.consumables !== 'undefined' && typeof window.consumables.potion === 'number') {
            window.consumables.potion++;
          }
          if (typeof window.updateInventoryUI === 'function') window.updateInventoryUI();
          if (typeof window.saveGame === 'function') window.saveGame(false);
        });
      }, 900);
    }
  }
}

/* =========================================================
   2026/12/02 追加: ステージ2「わがしのしま」の日本庭園レイアウト。
   メインと同じ generateMaze ではなく、中央に池があり、池の上に橋がかかり、
   池のまわりに茶室が並ぶ日本庭園の形を作る。
   庭園の形: 入口の茶室(左上・3x3)、中の茶室(右上・3x3)、奥の茶室(右下・3x3・ボス)、
   西の庭(左下・3x3)。中央に池(最大3x3)があり、橋(中央の行)が池を渡る。
   茶室と庭は、幅1セルの廊下(上・下・左・右・橋)でつながる。
   池のセルは壁でふさぎ、歩けない。橋のセルだけが池を渡れる。
   グリッドの形式は generateMaze と同じ MazeCell[][] (walls N/S/E/W) なので、
   あとの配置(壁・ボスのセル・敵・宝箱・ワープの渦・ランダムイベント)はそのまま動く。
   茶室は currentMazeRooms にも登録する(ワープの渦の行き先に使うため)。
   レイアウトは決め打ちで、ランダム要素は無い(配置はシードで固定される)。
   狭いグリッド(7未満)では庭園の形が作れないので、今まで通りの迷路にする。
   ========================================================= */

/** わがし庭園の池の四角(行・列・高さ・幅)。中央の帯の真ん中に最大3x3で置く。 */
function wagashiPondRect(cols: number, rows: number): { r0: number; c0: number; h: number; w: number } {
  const midH = Math.max(0, rows - 6);
  const midW = Math.max(0, cols - 6);
  const h = Math.min(3, midH);
  const w = Math.min(3, midW);
  const r0 = 3 + Math.floor((midH - h) / 2);
  const c0 = 3 + Math.floor((midW - w) / 2);
  return { r0, c0, h, w };
}

/** 池を渡る橋の行(池の中央の行) */
function wagashiBridgeR(cols: number, rows: number): number {
  const pond = wagashiPondRect(cols, rows);
  return pond.r0 + Math.floor(pond.h / 2);
}

/** 池のセルか(歩けない水)。橋の行のセルは橋なので池ではない。 */
function wagashiIsPondCell(r: number, c: number, cols: number, rows: number): boolean {
  const pond = wagashiPondRect(cols, rows);
  if (r < pond.r0 || r >= pond.r0 + pond.h) return false;
  if (c < pond.c0 || c >= pond.c0 + pond.w) return false;
  return r !== wagashiBridgeR(cols, rows);
}

/** 池のセルの一覧(飾りの除外リスト用) */
function wagashiPondCells(cols: number, rows: number): { r: number; c: number }[] {
  const cells: { r: number; c: number }[] = [];
  const pond = wagashiPondRect(cols, rows);
  for (let r = pond.r0; r < pond.r0 + pond.h; r++) {
    for (let c = pond.c0; c < pond.c0 + pond.w; c++) {
      if (r !== wagashiBridgeR(cols, rows)) cells.push({ r, c });
    }
  }
  return cells;
}

/**
 * 池と橋の下に水面を出す (2026/12/03 追加・見た目だけ)。
 * 池のセルには通常の高さの水面、橋の行のセルには橋の下用の低い水面を敷く。
 * 歩ける・歩けないの判定はグリッドの壁のままで、水面は一切関与しない。
 * 乱数は使わない(シード付き乱数の流れを変えて配置がずれるのを防ぐため)。
 */
function spawnWagashiPondWater(cols: number, rows: number): void {
  if (typeof window.spawnMazeWaterSurface !== 'function') return;
  const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;
  const pond = wagashiPondRect(cols, rows);
  const bridgeR = wagashiBridgeR(cols, rows);
  for (let r = pond.r0; r < pond.r0 + pond.h; r++) {
    for (let c = pond.c0; c < pond.c0 + pond.w; c++) {
      window.spawnMazeWaterSurface(
        cellToWorldX(c), cellToWorldZ(r), cellConst,
        r === bridgeR, (r * 7 + c * 13) * 0.7
      );
    }
  }
}

/** 歩けないセルのキー一覧(池・庭の壁など、開口が1つも無いセル)。配置の除外用。 */
function wagashiUnwalkableKeys(grid: MazeCell[][], cols: number, rows: number): Set<string> {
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

function generateWagashiMaze(cols: number, rows: number): MazeCell[][] {
  // 狭いグリッドでは庭園の形が作れないので、今まで通りの迷路にする
  if (cols < 7 || rows < 7) return generateMaze(cols, rows);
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

  // 茶室4つ(3x3・内部は全部開いている)
  openRoom(0, 0, 3, 3); // 入口の茶室(左上)
  openRoom(0, cols - 3, 3, 3); // 中の茶室(右上)
  openRoom(rows - 3, cols - 3, 3, 3); // 奥の茶室(右下・ボス)
  openRoom(rows - 3, 0, 3, 3); // 西の庭(左下)
  // 廊下: 上の行・下の行・左の列・右の列・橋の行(池を渡る)
  const topR = 1, botR = rows - 2, leftC = 2, rightC = cols - 3;
  const bridgeR = wagashiBridgeR(cols, rows);
  for (let c = leftC; c < rightC; c++) openBetween(topR, c, topR, c + 1);
  for (let c = leftC; c < rightC; c++) openBetween(botR, c, botR, c + 1);
  for (let r = 2; r < rows - 2; r++) openBetween(r, leftC, r + 1, leftC);
  for (let r = 2; r < rows - 2; r++) openBetween(r, rightC, r + 1, rightC);
  for (let c = leftC; c < rightC; c++) openBetween(bridgeR, c, bridgeR, c + 1);

  // 茶室を currentMazeRooms に登録する(ワープの渦の行き先に使うため)。
  // 池は部屋ではないので登録しない。
  const rooms: MazeRoom[] = [
    { r: 0, c: 0, w: 3, h: 3, centerR: 1, centerC: 1 },
    { r: 0, c: cols - 3, w: 3, h: 3, centerR: 1, centerC: cols - 2 },
    { r: rows - 3, c: cols - 3, w: 3, h: 3, centerR: rows - 2, centerC: cols - 2 },
    { r: rows - 3, c: 0, w: 3, h: 3, centerR: rows - 2, centerC: 1 },
  ];
  currentMazeRooms = rooms;
  if (typeof window !== 'undefined') window.currentMazeRooms = rooms;
  return grid;
}

function setupStage2Floor1(): void {
  currentStageNo = 2;
  currentMapMode = 'stage';
  stage2Floor = 1;

  const bgmPaths = window.BGM_PATHS || {};
  if (typeof window.playBgm === 'function') window.playBgm(bgmPaths.stage2);
  withSeededRandom(STAGE2_F1_SEED, () => {
    clearStageObjects();
    applyStageMazeSize(2);

    const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 15;
    const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 15;
    const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;
    const wallThick = typeof window.WALL_THICKNESS === 'number' ? window.WALL_THICKNESS : 0.5;

    // 2026/12/02 変更: グリッド生成と resetExploration() を setupMazeFloor() の
    // 前に回した。setupMazeFloor() は末尾でランドマーク→謎の老人・ランダムイベントを
    // 出すが、その置き場所を決める findNearbyFreeCell() は currentMazeGrid(今の階の
    // グリッド)を見るため。以前はグリッド生成より先に呼ばれていて、前の階のグリッドで
    // 判定していたので、池や庭の壁の上に家や老人が置かれることがあった。
    // generateWagashiMaze・findFarthestCell・wagashiUnwalkableKeys・
    // resetExploration は Math.random を使わないので、シード付き乱数の流れは変わらない。
    const grid      = generateWagashiMaze(cols, rows);
    const stairCell = findFarthestCell(grid, cols, rows);
    const wagashiBlocked = wagashiUnwalkableKeys(grid, cols, rows);
    resetExploration(grid, 'ステージ2 (1かい)');

    setupMazeFloor();
    setForestAtmosphere();

    wallMat.color.setHex(0x3a4a28);
    mazeFloorMat.color.setHex(0x1d2514);


    let stage2SwitchGateHandle: any = null;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cell = grid[r]![c]!;
        const cx   = cellToWorldX(c);
        const cz   = cellToWorldZ(r);
        if (cell.walls.N) addWallSegment(cx, cz - cellConst / 2, cellConst, wallThick);
        if (cell.walls.S) addWallSegment(cx, cz + cellConst / 2, cellConst, wallThick);
        if (cell.walls.E) addWallSegment(cx + cellConst / 2, cz, wallThick, cellConst);
        if (cell.walls.W) {
          if (r === 0 && c === 0) {
            stage2SwitchGateHandle = addRemovableWallSegment(cx - cellConst / 2, cz, wallThick, cellConst);
          } else {
            addWallSegment(cx - cellConst / 2, cz, wallThick, cellConst);
          }
        }
      }
    }

    // 2026/12/03 追加: 池と橋の下に水面を出す(見た目だけ)
    spawnWagashiPondWater(cols, rows);

    scatterMazeDecorations(grid, cols, rows,
      () => Math.random() < 0.5
        ? ((typeof window.buildPineTreeProp === 'function') ? window.buildPineTreeProp(0x3a6a2e, 0x4a3624) : new THREE.Group())
        : ((typeof window.buildLeafyTreeProp === 'function') ? window.buildLeafyTreeProp(0x4a8a3a, 0x5a4028) : new THREE.Group()),
      // 2026/12/04 修正(全面点検): 歩けない密閉セルにも置かれて無駄になっていたため、
      // ステージ1(cakeBlocked)と同じく歩行不可セルを除外する。
      { density: 0.34, excludeCells: [{ r: 0, c: 0 }, ...wagashiPondCells(cols, rows),
        ...[...wagashiBlocked].map(k => { const [r, c] = k.split(',').map(Number); return { r: r!, c: c! }; })] });

    {
      const roomCx = cellToWorldX(0) - cellConst;
      const roomCz = cellToWorldZ(0);
      addWallSegment(roomCx, roomCz - cellConst / 2, cellConst, wallThick);
      addWallSegment(roomCx, roomCz + cellConst / 2, cellConst, wallThick);
      addWallSegment(roomCx - cellConst / 2, roomCz, wallThick, cellConst);
      // 2026/12/04 修正(全面点検): この部屋は迷路グリッドの外(西に1セル)にあり、
      // 共通の床はグリッド+1しかはみ出していないため、部屋の大部分に床が無く
      // 宝箱が下の共通地面の上に置かれて見えた。隠し部屋の床パッチと同じ方法で敷き足す。
      if (typeof mazeFloorMat !== 'undefined' && mazeFloorMat && window.scene) {
        const patch = new THREE.Mesh(new THREE.PlaneGeometry(cellConst, cellConst), mazeFloorMat);
        patch.rotation.x = -Math.PI / 2;
        patch.position.set(roomCx, 0.02, roomCz);
        patch.receiveShadow = true;
        window.scene.add(patch);
        stageDecorations.push(patch);
      }
      spawnChest(roomCx, roomCz, true, 'stage2-f1-switch-treasure');
      spawnTorch(roomCx, roomCz - 1.6);
      registerSwitchGate(stage2SwitchGateHandle, 'stage2-f1-switches', 3);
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

    const usedCells = new Set<string>([...wagashiBlocked, `0,0`, `${stairCell.r},${stairCell.c}`]);
    let spawned = 0, guard = 0;
    while (spawned < 8 && guard < 500) {
      guard++;
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      const key = `${r},${c}`;
      if (usedCells.has(key)) continue;
      usedCells.add(key);
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), [6, 7, 8]);
      spawned++;
    }

    spawnBossGate(cellToWorldX(stairCell.c), cellToWorldZ(stairCell.r), {
      kind: 'stairs',
      label: '2かいへ すすみますか？',
      desc:  'わがしのしま 2かいへの かいだんだ',
      nextAction: () => setupStage2Floor2(),
    });

    const chestUsed = new Set<string>([...wagashiBlocked, `0,0`, `${stairCell.r},${stairCell.c}`]);
    let chestSpawned = 0, chestGuard = 0;
    while (chestSpawned < 2 && chestGuard < 500) {
      chestGuard++;
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      const key = `${r},${c}`;
      if (chestUsed.has(key)) continue;
      chestUsed.add(key);
      spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage2-f1-chest-${r}-${c}`);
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
        placeHiddenStageSecret(cellToWorldX(c), cellToWorldZ(r), { kind: 'chest', id: `stage2-f1-secret-${r}-${c}` });
        break;
      }
    }

    {
      let buttonSpawned = 0, buttonGuard = 0;
      while (buttonSpawned < 3 && buttonGuard < 500) {
        buttonGuard++;
        const r = Math.floor(Math.random() * rows);
        const c = Math.floor(Math.random() * cols);
        const key = `${r},${c}`;
        if (chestUsed.has(key)) continue;
        chestUsed.add(key);
        spawnSwitchButton(cellToWorldX(c), cellToWorldZ(r), 'stage2-f1-switches', `stage2-f1-switch-${r}-${c}`);
        buttonSpawned++;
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
        spawnCorridorEntrance(cellToWorldX(c), cellToWorldZ(r), 2);
        break;
      }
    }

    const scene = window.scene;
    {
      let treePlaced = 0, treeGuard = 0;
      while (treePlaced < 12 && treeGuard < 300) {
        treeGuard++;
        const r = Math.floor(Math.random() * rows);
        const c = Math.floor(Math.random() * cols);
        if (wagashiIsPondCell(r, c, cols, rows)) continue;
        // 2026/12/04 修正(全面点検): 歩けない密閉セルにも置かれて無駄になっていた(ステージ1の松明は cakeBlocked を除外済み)
        if (wagashiBlocked.has(`${r},${c}`)) continue;
        if (typeof window.makeTree === 'function') {
          const tree = window.makeTree(
            cellToWorldX(c) + (Math.random() - 0.5) * 1.5,
            cellToWorldZ(r) + (Math.random() - 0.5) * 1.5
          );
          if (scene) scene.add(tree);
          stageDecorations.push(tree);
        }
        treePlaced++;
      }
    }

    {
      let torchPlaced = 0, torchGuard = 0;
      while (torchPlaced < 9 && torchGuard < 300) {
        torchGuard++;
        const r = Math.floor(Math.random() * rows);
        const c = Math.floor(Math.random() * cols);
        if (wagashiIsPondCell(r, c, cols, rows)) continue;
        // 2026/12/04 修正(全面点検): 歩けない密閉セルにも置かれて無駄になっていた(ステージ1の松明は cakeBlocked を除外済み)
        if (wagashiBlocked.has(`${r},${c}`)) continue;
        spawnTorch(
          cellToWorldX(c) + (Math.random() - 0.5) * 1.6,
          cellToWorldZ(r) + (Math.random() - 0.5) * 1.6
        );
        torchPlaced++;
      }
    }

    // 2026/11/09 追加: 迷宮内モンスター会話イベント
    if (typeof spawnStageMonsterDialogues === 'function') {
      spawnStageMonsterDialogues(2, grid, cols, rows, usedCells);
    }

    // 2026/12/03 追加(df): 迷宮のトレーナーNPC(1階に1人)
    if (typeof spawnStageTrainers === 'function') {
      spawnStageTrainers(2, 1, grid, cols, rows, usedCells);
    }

    // 2026/12/03 追加(dm): 隠し部屋（ひび割れた壁の後ろの小さな部屋）
    if (typeof spawnHiddenRoomForGridStage === 'function') spawnHiddenRoomForGridStage(2, 0);

    if (typeof window.showDialogueOnce === 'function') {
      window.showDialogueOnce('stage2-f1-switch-hint', [
        { name: '', text: '森のどこかに、光るボタンが3つ かくれているようだ。' },
        { name: '', text: '全部おすと、なにかが起こるかも……？' },
      ]);
    }
  });

  if (typeof window.showDialogueOnce === 'function' && typeof window.STORY !== 'undefined' && window.STORY.stage2FloorOneMood) {
    if (typeof window.scopedStoryTimeout === 'function') {
      window.scopedStoryTimeout(() => window.showDialogueOnce('seenStage2FloorOneMood', window.STORY.stage2FloorOneMood), 400);
    }
  }
}
window.setupStage2Floor1 = setupStage2Floor1;

/**
 * ステージ2・2階の固定宝箱の置きセルを選ぶ (2026/12/04 判断バッチ)。
 * 固定宝箱はボス部屋の中に置かない。庭園レイアウトではボスは奥の茶室(3x3)に
 * おり、単純な「2番目に遠いセル」は同じ茶室内の隣セルになって、宝箱がボス部屋の
 * 中に入ってしまっていた。ステージ1がドアセルを避けたのと同じ方針で、
 * ボス部屋(ボスセルのある3x3茶室)のセルと歩けないセルを除いた中で一番遠い
 * セルを使う。BFS距離で選ぶので到達可能性は保たれる。庭園が作れない小さい
 * グリッドでは従来の選び方(2番目に遠いセル)に戻す。
 */
function pickStage2FixedChestCell(
  grid: MazeCell[][], cols: number, rows: number,
  bossCell: { r: number; c: number }, wagashiBlocked: Set<string>,
): { r: number; c: number; d: number } {
  const fallback = findSecondFarthestCell(grid, cols, rows, bossCell.r, bossCell.c);
  if (cols < 7 || rows < 7) return fallback;
  const roomOrigins = [
    { r: 0, c: 0 }, { r: 0, c: cols - 3 },
    { r: rows - 3, c: cols - 3 }, { r: rows - 3, c: 0 },
  ];
  const bossRoom = roomOrigins.find(o =>
    bossCell.r >= o.r && bossCell.r < o.r + 3 && bossCell.c >= o.c && bossCell.c < o.c + 3);
  if (!bossRoom) return fallback;
  const distForChest = bfsDistances(grid, cols, rows, 0, 0);
  let best = { r: 0, c: 0, d: -1 };
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (r >= bossRoom.r && r < bossRoom.r + 3 && c >= bossRoom.c && c < bossRoom.c + 3) continue;
      if (wagashiBlocked.has(`${r},${c}`)) continue;
      if (r === 0 && c === 0) continue;
      if (distForChest[r]![c]! > best.d) best = { r, c, d: distForChest[r]![c]! };
    }
  }
  return best.d >= 0 ? best : fallback;
}

/** ステージ2・2階 */
function setupStage2Floor2(): void {
  currentStageNo = 2;
  currentMapMode = 'stage';
  stage2Floor = 2;

  const bgmPaths = window.BGM_PATHS || {};
  if (typeof window.playBgm === 'function') window.playBgm(bgmPaths.stage2);
  withSeededRandom(STAGE2_F2_SEED, () => {
    clearStageObjects();
    applyStageMazeSize(2);

    const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 15;
    const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 15;
    const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;
    const wallThick = typeof window.WALL_THICKNESS === 'number' ? window.WALL_THICKNESS : 0.5;

    // 2026/12/02 変更: 1かいと同じく、グリッド生成と resetExploration() を
    // setupMazeFloor() の前に回した(理由は1かいと同じ)。
    const grid     = generateWagashiMaze(cols, rows);
    const bossCell = findFarthestCell(grid, cols, rows);
    const wagashiBlocked = wagashiUnwalkableKeys(grid, cols, rows);
    const deepCell = pickStage2FixedChestCell(grid, cols, rows, bossCell, wagashiBlocked);
    resetExploration(grid, 'ステージ2 (2かい)');

    setupMazeFloor();
    setForestAtmosphere();

    wallMat.color.setHex(0x24331a);
    mazeFloorMat.color.setHex(0x121a0d);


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

    // 2026/12/03 追加: 池と橋の下に水面を出す(見た目だけ)
    spawnWagashiPondWater(cols, rows);

    scatterMazeDecorations(grid, cols, rows,
      () => Math.random() < 0.7
        ? ((typeof window.buildPineTreeProp === 'function') ? window.buildPineTreeProp(0x28481f, 0x3a2a1c) : new THREE.Group())
        : ((typeof window.buildLeafyTreeProp === 'function') ? window.buildLeafyTreeProp(0x38621f, 0x4a3624) : new THREE.Group()),
      { density: 0.4, excludeCells: [{ r: 0, c: 0 }, { r: bossCell.r, c: bossCell.c }, ...wagashiPondCells(cols, rows)] });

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

    const usedCells = new Set<string>([...wagashiBlocked, `0,0`, `${bossCell.r},${bossCell.c}`, `${deepCell.r},${deepCell.c}`]);

    // 2026/11/25 追加: 2階の「もち兵隊」は説明文だけで終わっていたため、
    // 入口から少し進んだ通路に実際のイベント敵として配置する。
    // 2026/12/07 変更(ユーザー指示): 通路に置いて接触待ちにする形をやめ、
    // 2階に入った直後に3体が突進してくる強制戦闘イベントにした。
    // 入口の茶室(3x3)に3体を並べ、会話のあと突進させる(startStage2MochiChargeEvent)。
    // 勝つまで再発生し(逃走・全滅ではフラグが立たない)、ボスの間も通れない。
    const storyFlags = window.storyFlags || {};
    stage2MochiGuards = [];
    if (!storyFlags.defeatedStage2MochiGuard) {
      const guardCells = [{ r: 1, c: 2 }, { r: 2, c: 2 }, { r: 2, c: 1 }];
      guardCells.forEach((cell) => {
        const key = `${cell.r},${cell.c}`;
        if (usedCells.has(key)) return;
        usedCells.add(key);
        const gx = cellToWorldX(cell.c), gz = cellToWorldZ(cell.r);
        const guard = spawnEnemy(gx, gz, [6], {
          standGuard: true,
          displayName: 'もち兵隊',
          eventGroupSize: 3,
          eventStoryKey: 'defeatedStage2MochiGuard',
          fleeableEvent: false, // 2026/12/08 変更: イベント戦も逃走不可
          chargeEvent: true,
        });
        if (guard) {
          // 入口(プレイヤーの開始位置)のほうを向かせる
          guard.mesh.rotation.y = Math.atan2(startX - gx, startZ - gz);
          stage2MochiGuards.push(guard);
        }
      });
      // 突進イベントの最中に通常敵が入口の茶室へ湧いて競合しないよう、茶室全体を配置除外にする
      ['0,1', '0,2', '1,0', '1,1', '2,0'].forEach((key) => usedCells.add(key));
    }

    let spawned = 0, guard = 0;
    while (spawned < 10 && guard < 500) {
      guard++;
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      const key = `${r},${c}`;
      if (usedCells.has(key)) continue;
      usedCells.add(key);
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), [6, 7, 8]);
      spawned++;
    }

    spawnBossGate(cellToWorldX(bossCell.c), cellToWorldZ(bossCell.r));
    spawnChest(cellToWorldX(deepCell.c), cellToWorldZ(deepCell.r), false, 'stage2-f2-fixed-chest');

    // 2026/12/03 追加(df): 迷宮のトレーナーNPC(2階に1人)
    if (typeof spawnStageTrainers === 'function') {
      spawnStageTrainers(2, 2, grid, cols, rows, usedCells);
    }

    const chestUsed = new Set<string>([...wagashiBlocked, `0,0`, `${bossCell.r},${bossCell.c}`, `${deepCell.r},${deepCell.c}`]);
    {
      let chestGuard = 0;
      while (chestGuard < 500) {
        chestGuard++;
        const r = Math.floor(Math.random() * rows);
        const c = Math.floor(Math.random() * cols);
        const key = `${r},${c}`;
        if (chestUsed.has(key)) continue;
        chestUsed.add(key);
        spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage2-f2-chest-${r}-${c}`);
        break;
      }
    }

    const scene = window.scene;
    {
      let treePlaced = 0, treeGuard = 0;
      while (treePlaced < 12 && treeGuard < 300) {
        treeGuard++;
        const r = Math.floor(Math.random() * rows);
        const c = Math.floor(Math.random() * cols);
        if (wagashiIsPondCell(r, c, cols, rows)) continue;
        // 2026/12/04 修正(全面点検): 歩けない密閉セルにも置かれて無駄になっていた(ステージ1の松明は cakeBlocked を除外済み)
        if (wagashiBlocked.has(`${r},${c}`)) continue;
        if (typeof window.makeTree === 'function') {
          const tree = window.makeTree(
            cellToWorldX(c) + (Math.random() - 0.5) * 1.5,
            cellToWorldZ(r) + (Math.random() - 0.5) * 1.5
          );
          if (scene) scene.add(tree);
          stageDecorations.push(tree);
        }
        treePlaced++;
      }
    }

    {
      let torchPlaced = 0, torchGuard = 0;
      while (torchPlaced < 9 && torchGuard < 300) {
        torchGuard++;
        const r = Math.floor(Math.random() * rows);
        const c = Math.floor(Math.random() * cols);
        if (wagashiIsPondCell(r, c, cols, rows)) continue;
        // 2026/12/04 修正(全面点検): 歩けない密閉セルにも置かれて無駄になっていた(ステージ1の松明は cakeBlocked を除外済み)
        if (wagashiBlocked.has(`${r},${c}`)) continue;
        spawnTorch(
          cellToWorldX(c) + (Math.random() - 0.5) * 1.6,
          cellToWorldZ(r) + (Math.random() - 0.5) * 1.6
        );
        torchPlaced++;
      }
    }
  });

  // 2026/12/07 変更(ユーザー指示): 2階に入った直後の会話だけだった一幕を、
  // もち兵隊が突進してくる強制戦闘イベントにした。勝つまでは入るたびに起きる。
  if (typeof window.scopedStoryTimeout === 'function') {
    window.scopedStoryTimeout(() => startStage2MochiChargeEvent(), 400);
  }
}
window.setupStage2Floor2 = setupStage2Floor2;

/**
 * 2026/12/07 追加: ステージ2・2階のもち兵隊突進イベント。
 * 入口の茶室に並んだ3体が、会話のあとプレイヤーへ突進して強制戦闘になる。
 * 突進中はプレイヤーの移動だけを止める(fieldEventLock)。戦闘が始まれば解除される。
 * 逃走したら兵隊はその場に残り(接触で再戦)、2階へ入り直すと再び突進する。
 * 勝利(捕獲で制した場合を含む)で defeatedStage2MochiGuard が立ち、二度と起きない。
 */
function startStage2MochiChargeEvent(): void {
  const flags = window.storyFlags || {};
  if (flags.defeatedStage2MochiGuard) return;
  if (currentStageNo !== 2 || currentMapMode !== 'stage' || stage2Floor !== 2) return;
  const guards = stage2MochiGuards.filter((g) => g && g.alive);
  if (!guards.length) return;
  (window as any).fieldEventLock = true;
  const beginCharge = () => {
    const now = performance.now();
    guards.forEach((g) => {
      g.chargeToPlayer = true;
      g.chargeStartedAt = now;
    });
  };
  if (typeof window.showDialogue === 'function' && typeof window.STORY !== 'undefined' && window.STORY.stage2FloorTwoMood) {
    window.showDialogue(window.STORY.stage2FloorTwoMood, beginCharge);
  } else {
    beginCharge();
  }
}
window.startStage2MochiChargeEvent = startStage2MochiChargeEvent;

/**
 * 2026/12/07 追加: もち兵隊に勝つまで、ボスの間へ通れない(ゲート判定から呼ばれる)。
 * warehouse102GateBlocked と同じ扱いで、理由の会話を出して true を返す。
 * 突進イベントを逃げて通り過ぎても、ボスの間には入れないための進行条件。
 */
function stage2MochiGateBlocked(): boolean {
  if (currentStageNo !== 2 || currentMapMode !== 'stage' || stage2Floor !== 2) return false;
  const flags = window.storyFlags || {};
  if (flags.defeatedStage2MochiGuard) return false;
  if (typeof window.showDialogue === 'function') {
    window.showDialogue([
      'ボスの間への扉の前に、もち兵隊の札が かかっている。',
      { name: 'もち兵隊', text: '将軍のお許しなくば、この先は通行禁止であーる！' },
      { name: 'あなた', text: 'もち兵隊を たおさないと 通れないみたいだ。入口のほうで 待っているはず……！' },
    ]);
  }
  return true;
}
window.stage2MochiGateBlocked = stage2MochiGateBlocked;
