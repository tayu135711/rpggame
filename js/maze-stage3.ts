/* =========================================================
   maze-stage3.js — ステージ3: フルーツパーラーのしま
   (旧 maze.js を分割 / 2026/08/03 リファクタ)
   依存: maze-render.js, maze-generate.js
========================================================= */

/* ---------------------------------------------------------
   ステージ3: フルーツパーラーのしま (2026/07/28 追加)
--------------------------------------------------------- */
const STAGE3_VILLAGE_SEED: number = 370400;
const STAGE3_F1_SEED: number = 370401;
const STAGE3_F2_SEED: number = 370402;
let   stage3Floor: number     = 1;

/* 2026/09/03 追加: 既視感演出。操作には一切影響しない、探索中にふと湧く
   雰囲気テキストのみ。各フロアで1回だけ、入場から少し経ってから出す。 */

/* ---------------------------------------------------------
   偽の部屋 (2026/12/09 追加・迷宮再設計 Phase 2)
   入ると棚が倒れて入口がふさがり、棚を押すと近道の出口が開く。
   棚を開けたあとは入口がふさがらない (詰み防止)。
--------------------------------------------------------- */
let stage3FakeRoom: {
  x: number; z: number;
  entryCx: number; entryCz: number; entryW: number; entryD: number;
  shortcutHandle: MazeRemovableWallHandle | null;
  entryHandle: MazeRemovableWallHandle | null;
  triggered: boolean;
  shelfOpened: boolean;
} | null = null;

/* ---------------------------------------------------------
   熟れすぎた床 (2026/12/09 追加・迷宮再設計 Phase 3)
   2階の枝に置く、熟れた色とひびで分かる崩れる床。踏むと
   ダメージなしで1階の隠しの棚へ落ちる。本線の必須経路には
   置かない (落ちなくてもボス門へ到達できる)。落ちた先の棚は
   1階の通常セルなので、歩いて階段から2階へ戻れる。
--------------------------------------------------------- */
interface Stage3RipeFloor { x: number; z: number; r: number; c: number; hole: any; used: boolean }
let stage3RipeFloors: Stage3RipeFloor[] = [];
let stage3RipeFall: { floor: Stage3RipeFloor; t: number } | null = null;
let stage3FallLandingPending = false;
let stage3FallLandingCell: { r: number; c: number } | null = null;

/** 熟れすぎた床のタイルを作る (熟れたオレンジ色＋ひび＋実) */
function spawnStage3RipeFloor(x: number, z: number, r: number, c: number): void {
  const scene = (typeof window !== 'undefined') ? window.scene : null;
  if (!scene) return;
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  const tile = new THREE.Mesh(
    new THREE.BoxGeometry(2.8, 0.06, 2.8),
    new THREE.MeshStandardMaterial({ color: 0xe07a1e, flatShading: true, roughness: 1 }));
  tile.position.y = 0.04;
  tile.receiveShadow = true;
  group.add(tile);
  const crackMat = new THREE.MeshStandardMaterial({ color: 0x5a2c08, flatShading: true, roughness: 1 });
  for (const tilt of [-0.6, 0.6]) {
    const crack = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.03, 2.0), crackMat);
    crack.position.set(tilt * 0.4, 0.08, 0);
    crack.rotation.y = tilt;
    group.add(crack);
  }
  const fruitMat = new THREE.MeshStandardMaterial({ color: 0xffa83a, flatShading: true, roughness: 0.8 });
  for (const off of [[-0.8, -0.8], [0.7, 0.6], [0.2, -0.9]] as const) {
    const fruit = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), fruitMat);
    fruit.position.set(off[0], 0.18, off[1]);
    group.add(fruit);
  }
  const hole = new THREE.Mesh(
    new THREE.BoxGeometry(2.4, 0.05, 2.4),
    new THREE.MeshStandardMaterial({ color: 0x050203, flatShading: true, roughness: 1 }));
  hole.position.y = 0.06;
  hole.visible = false;
  group.add(hole);
  scene.add(group);
  stageDecorations.push(group);
  stage3RipeFloors.push({ x, z, r, c, hole, used: false });
}

/** 熟れすぎた床の判定と落下 (毎フレーム呼び出す。main.ts から呼ばれる) */
function updateStage3RipeFloors(dt: number): void {
  const player = (typeof window !== 'undefined') ? window.player : null;
  if (!player) return;
  if (stage3RipeFall) {
    stage3RipeFall.t += dt;
    // 等速で沈み始めていたのを加速カーブへ(落下時間0.55秒・深度2.2は不変)
    player.position.y = -2.2 * pitfallFallEase01(stage3RipeFall.t / 0.55);
    if (stage3RipeFall.floor.hole) {
      const k = pitfallHoleOpen01(stage3RipeFall.t / 0.55);
      stage3RipeFall.floor.hole.scale.set(k, 1, k);
    }
    if (stage3RipeFall.t >= 0.55) {
      stage3RipeFall = null;
      (window as any).surprisePitfallFalling = false;
      player.position.y = 0;
      // 戦闘が始まっていたら落下を中止する (戦闘を壊さない)
      if (typeof battleState !== 'undefined' && battleState) return;
      stage3FallLandingPending = true;
      setupStage3Floor1();
    }
    return;
  }
  if (typeof currentMapMode !== 'undefined' && currentMapMode !== 'stage') return;
  if (typeof currentStageNo !== 'undefined' && currentStageNo !== 3) return;
  if (stage3Floor !== 2) return;
  if (typeof isCurrentVillage !== 'undefined' && isCurrentVillage) return;
  if (typeof battleState !== 'undefined' && battleState) return;
  if (typeof dialogueOpen !== 'undefined' && dialogueOpen) return;
  for (const f of stage3RipeFloors) {
    if (f.used) continue;
    if (Math.hypot(player.position.x - f.x, player.position.z - f.z) < 1.3) {
      f.used = true;
      if (f.hole) {
        f.hole.visible = true;
        const k = pitfallHoleOpen01(0);
        f.hole.scale.set(k, 1, k); // 最終サイズで二値出現させない
      }
      if (typeof SFX !== 'undefined' && typeof SFX.pitfallFall === 'function') SFX.pitfallFall();
      if (typeof window.showToast === 'function') window.showToast('熟れた床が崩れた');
      stage3RipeFall = { floor: f, t: 0 };
      (window as any).surprisePitfallFalling = true;
      break;
    }
  }
}
if (typeof window !== 'undefined') (window as any).updateStage3RipeFloors = updateStage3RipeFloors;
// わなノックバックの着地回避用: まだ崩れていない熟れ床の位置
if (typeof window !== 'undefined') {
  (window as any).getStage3RipeFloorDebug = () =>
    stage3RipeFloors.filter(f => !f.used).map(f => ({ x: f.x, z: f.z }));
}

/** ゼリーの床を置く直線の通路を探す (5セル以上の開いた直線) */
function findStage3JellyRun(grid: MazeCell[][], cols: number, rows: number): { cells: { r: number; c: number }[] } | null {
  const runs: { r: number; c: number }[][] = [];
  for (let r = 0; r < rows; r++) {
    let run: { r: number; c: number }[] = [{ r, c: 0 }];
    for (let c = 0; c < cols - 1; c++) {
      if (!grid[r]![c]!.walls.E) run.push({ r, c: c + 1 });
      else { if (run.length >= 5) runs.push(run); run = [{ r, c: c + 1 }]; }
    }
    if (run.length >= 5) runs.push(run);
  }
  for (let c = 0; c < cols; c++) {
    let run: { r: number; c: number }[] = [{ r: 0, c }];
    for (let r = 0; r < rows - 1; r++) {
      if (!grid[r]![c]!.walls.S) run.push({ r: r + 1, c });
      else { if (run.length >= 5) runs.push(run); run = [{ r: r + 1, c }]; }
    }
    if (run.length >= 5) runs.push(run);
  }
  if (!runs.length) return null;
  runs.sort((a, b) => b.length - a.length);
  return { cells: runs[0]! };
}
if (typeof window !== 'undefined') (window as any).findStage3JellyRun = findStage3JellyRun;

/** 偽の部屋の判定 (毎フレーム呼び出す。main.ts から呼ばれる) */
function updateStage3FakeRoom(): void {
  if (typeof currentStageNo === 'undefined' || currentStageNo !== 3 || currentMapMode !== 'stage') return;
  // 村では偽の部屋を発動させない(部屋座標と重なっても棚倒し・壁生成をしない)
  if (typeof isCurrentVillage !== 'undefined' && isCurrentVillage) return;
  if (typeof stage3Floor === 'undefined' || stage3Floor !== 1) return;
  const room = stage3FakeRoom;
  if (!room || room.triggered || room.shelfOpened) return;
  if (typeof window.dialogueOpen !== 'undefined' && window.dialogueOpen) return;
  if (window.battleState) return;
  const player = window.player;
  if (!player) return;
  const dist = Math.hypot(player.position.x - room.x, player.position.z - room.z);
  if (dist > 1.7) return;
  room.triggered = true;
  // 2026/12/14 変更(全ステージ点検): ミニマップにも壁として描けるよう控える
  // 棚が倒れて入口を塞ぐ壁はせり上がらせる(判定は即時)
  room.entryHandle = addRemovableWallSegment(room.entryCx, room.entryCz, room.entryW, room.entryD, { riseIn: true });
  if (typeof window.SFX !== 'undefined' && typeof window.SFX.chocoRumble === 'function') window.SFX.chocoRumble();
  if (typeof window.showToast === 'function') window.showToast('棚が倒れて 入口がふさがった！ 棚を押してみよう');
}
window.updateStage3FakeRoom = updateStage3FakeRoom;

/** ステージ3の入り口 (島から選ぶと、まず村マップから始まる) */
function setupStage3(): void {
  captureUsesLeft = typeof window.MAX_CAPTURE_USES === 'number' ? window.MAX_CAPTURE_USES : 3;
  setRaftVisual(false);
  const bgmPaths = window.BGM_PATHS || {};
  setupStageVillage(3, {
    seed: STAGE3_VILLAGE_SEED,
    atmosphereFn: setBeachAtmosphere,
    wallColor: 0xe8c878,
    bgm: bgmPaths.village,
    enterDungeon: setupStage3Floor1,
    decorateFn: decorateStage3Village,
  });
}
window.setupStage3 = setupStage3;

/**
 * ステージ3の村エリア専用の小物配置 (2026/08/13 追加)
 */
function decorateStage3Village(startX: number, startZ: number, half: number): void {
  if (typeof spawnVillagerNPC === 'function' && typeof window.getVillageDialogueLines === 'function') {
    spawnVillagerNPC(-3, -1, () => window.getVillageDialogueLines(3), '南国のおばあ'); // 周DG: 話しかけた時点のクリア状態で出す(セーブ置き換え境界)
  }

  const scene = window.scene;
  const tableSpots = [
    { x: -3.6, z: 1.4,  color: 0xe85a5a },
    { x: 3.6,  z: 1.2,  color: 0xf0a03a },
    { x: 0,    z: -1.8, color: 0xf5d94a },
  ];
  tableSpots.forEach(spot => {
    const table = (typeof window.buildParasolTable === 'function') ? window.buildParasolTable(spot.color) : new THREE.Group();
    table.position.set(spot.x, 0, spot.z);
    table.rotation.y = Math.random() * Math.PI * 2;
    if (scene) scene.add(table);
    stageDecorations.push(table);
    obstacles.push({ x: spot.x, z: spot.z, r: 0.9 });
  });

  const petalColors = [0xe85a5a, 0xf0a03a, 0xf5d94a];
  const bedSpots = [
    { x: -5.3, z: 3.6 },
    { x: 5.3,  z: 3.6 },
    { x: -5.3, z: -2.4 },
    { x: 5.3,  z: -2.4 },
    { x: -1.8, z: 4.8 },
  ];
  bedSpots.forEach((spot, i) => {
    const bed = (typeof window.buildFlowerBed === 'function') ? window.buildFlowerBed(petalColors[i % petalColors.length]) : new THREE.Group();
    bed.position.set(spot.x, 0, spot.z);
    if (scene) scene.add(bed);
    stageDecorations.push(bed);
    obstacles.push({ x: spot.x, z: spot.z, r: 0.75 });
  });
}

function setupStage3Floor1(): void {
  currentStageNo = 3;
  currentMapMode = 'stage';
  stage3Floor = 1;

  const bgmPaths = window.BGM_PATHS || {};
  if (typeof window.playBgm === 'function') window.playBgm(bgmPaths.stage3);
  withSeededRandom(STAGE3_F1_SEED, () => {
    clearStageObjects();
    applyStageMazeSize(3, 1);
    setupMazeFloor();
    setBeachAtmosphere();

    wallMat.color.setHex(0xe8c878);
    mazeFloorMat.color.setHex(0x74643c);

    const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 15;
    const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 15;
    const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;
    const wallThick = typeof window.WALL_THICKNESS === 'number' ? window.WALL_THICKNESS : 0.5;

    const grid      = generateMaze(cols, rows);
    const stairCell = findFarthestCell(grid, cols, rows);
    braidMaze(grid, cols, rows);
    resetExploration(grid, 'ステージ3 （1かい）', 0, 0, [stairCell]);

    // 赤・黄・緑の「色」を集めると、メイン進行とは別の隠しパーラーが開く。
    // 2026/12/09 変更(迷宮再設計 Phase 2): 色は順番パズル (あか→きいろ→みどり)。
    // 順番の判定は pressSwitchButton 側 (maze-generate.ts) が担う。
    const fruitGateCol = Math.max(1, Math.floor(cols / 2));
    const ledger = beginMazePlacement(grid, cols, rows, stairCell);
    ledger.blockCell(0, fruitGateCol, 'gimmick');

    // 偽の部屋: 入口がふさがり、棚を押すと近道が開く行き止まり
    stage3FakeRoom = null;
    let fakeShortcutKey: string | null = null;
    let fakeCell: { r: number; c: number } | null = null;
    let fakeEntryDir: 'N' | 'E' | 'S' | 'W' | null = null;
    let fakeShortcutDir: 'N' | 'E' | 'S' | 'W' | null = null;
    {
      const spot = ledger.pick('secret', { hidden: true, preferDeadEnd: true, bandMin: 0.25, minSeparation: 2 });
      if (spot) {
        const cell = grid[spot.r]![spot.c]!;
        const dists = bfsDistances(grid, cols, rows, 0, 0);
        const dirs: Array<{ dir: 'N' | 'E' | 'S' | 'W'; dr: number; dc: number }> = [
          { dir: 'N', dr: -1, dc: 0 }, { dir: 'E', dr: 0, dc: 1 }, { dir: 'S', dr: 1, dc: 0 }, { dir: 'W', dr: 0, dc: -1 },
        ];
        const openDirs = dirs.filter(d => !cell.walls[d.dir]);
        const closedDirs = dirs.filter(d => cell.walls[d.dir]
          && spot.r + d.dr >= 0 && spot.r + d.dr < rows && spot.c + d.dc >= 0 && spot.c + d.dc < cols);
        if (openDirs.length >= 1 && closedDirs.length >= 1) {
          fakeCell = { r: spot.r, c: spot.c };
          fakeEntryDir = openDirs[0]!.dir;
          closedDirs.sort((a, b) => (dists[spot.r + a.dr]![spot.c + a.dc]! - dists[spot.r + b.dr]![spot.c + b.dc]!));
          fakeShortcutDir = closedDirs[0]!.dir;
          fakeShortcutKey = fakeShortcutDir === 'E' ? `V:${spot.r}:${spot.c + 1}`
            : fakeShortcutDir === 'W' ? `V:${spot.r}:${spot.c}`
            : fakeShortcutDir === 'S' ? `H:${spot.r + 1}:${spot.c}` : `H:${spot.r}:${spot.c}`;
        }
      }
    }

    // 2026/12/09 追加(迷宮再設計 Phase 3): 2階の熟れた床から落ちる先の隠しの棚。
    // 本線から直接見えない行き止まりに置き、落ちた先の宝箱 (消耗品) と帰還の起点になる。
    stage3FallLandingCell = null;
    {
      const spot = ledger.pick('secret', { hidden: true, preferDeadEnd: true, bandMin: 0.3, minSeparation: 3 });
      if (spot) {
        stage3FallLandingCell = { r: spot.r, c: spot.c };
        spawnCrackedSecret(cellToWorldX(spot.c), cellToWorldZ(spot.r), {
          id: 'stage3-f1-fall-shelf', kind: 'shelf',
          soundText: '……棚の向こうで カサカサと音がする',
          nearText: '棚を調べる',
          onOpen: () => {
            spawnChest(cellToWorldX(spot.c), cellToWorldZ(spot.r), false, 'stage3-f1-fall-shelf-chest', false, true); // 途中出現はせり上がり(ループ22)
            if (typeof window.showToast === 'function') window.showToast('落ちた先の棚に たからばこが あった！');
          },
        });
        // 2026/12/25修正(周AW): 棚を開けて宝箱を開けずに離れると二度と出なかった
        // (ステージ6・8の同系統修正の横展開)。再入場時は未開封を出し直す。
        if (((window as any).storyFlags || {})['stage3-f1-fall-shelf']) {
          spawnChest(cellToWorldX(spot.c), cellToWorldZ(spot.r), false, 'stage3-f1-fall-shelf-chest');
        }
        // 棚の見た目 (落ちた先の目印)
        const scene = window.scene;
        if (scene) {
          const shelf = new THREE.Group();
          const shelfMat = new THREE.MeshStandardMaterial({ color: 0x9a6a34, flatShading: true, roughness: 1 });
          for (let i = 0; i < 3; i++) {
            const board = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.12, 0.5), shelfMat);
            board.position.set(0, 0.5 + i * 0.55, 0);
            shelf.add(board);
          }
          const fruitMat = new THREE.MeshStandardMaterial({ color: 0xffa83a, flatShading: true, roughness: 0.8 });
          const fruit = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), fruitMat);
          fruit.position.set(-0.6, 1.2, 0);
          shelf.add(fruit);
          shelf.position.set(cellToWorldX(spot.c), 0, cellToWorldZ(spot.r) - 1.2);
          scene.add(shelf);
          stageDecorations.push(shelf);
        }
      }
    }

    // ゼリーの床: 直線の通路の真ん中に敷き、滑った先に宝箱、滑りすぎると落とし穴
    let jellyChestPlaced = false;
    const jellyRun = findStage3JellyRun(grid, cols, rows);
    if (jellyRun) {
      const cells = jellyRun.cells;
      const jellyCells = cells.slice(1, 4);
      const chestCell = cells[4]!;
      const pitCell = cells.length >= 6 ? cells[5]! : null;
      for (const jc of jellyCells) ledger.claimFixed(jc.r, jc.c, 'gimmick');
      ledger.claimFixed(chestCell.r, chestCell.c, 'chest');
      if (pitCell) ledger.claimFixed(pitCell.r, pitCell.c, 'gimmick');
      const jx0 = Math.min(...jellyCells.map(jc => cellToWorldX(jc.c)));
      const jx1 = Math.max(...jellyCells.map(jc => cellToWorldX(jc.c)));
      const jz0 = Math.min(...jellyCells.map(jc => cellToWorldZ(jc.r)));
      const jz1 = Math.max(...jellyCells.map(jc => cellToWorldZ(jc.r)));
      addJellyRect((jx0 + jx1) / 2, (jz0 + jz1) / 2, (jx1 - jx0) + cellConst, (jz1 - jz0) + cellConst, 'jelly');
      spawnChest(cellToWorldX(chestCell.c), cellToWorldZ(chestCell.r), false, `stage3-f1-chest-${chestCell.r}-${chestCell.c}`);
      jellyChestPlaced = true;
      if (pitCell) addJellyPitfall(cellToWorldX(pitCell.c), cellToWorldZ(pitCell.r), pitCell.r, pitCell.c);
    }

    const removableKeys = new Set([`H:0:${fruitGateCol}`]);
    if (fakeShortcutKey) removableKeys.add(fakeShortcutKey);
    const gateWallHandles = buildMazeWallsFromGrid(grid, cols, rows, removableKeys);

    // 2026/12/03 追加(dm): 隠し部屋（ひび割れた壁の後ろの小さな部屋）
    if (typeof spawnHiddenRoomForGridStage === 'function') spawnHiddenRoomForGridStage(3, 0);
    const fruitGateHandle = gateWallHandles.get(`H:0:${fruitGateCol}`) ?? null;

    // 迷路の外側に、3色を順番にそろえた時だけ入れる隠しパーラーを作る。
    // 2026/12/09 変更(迷宮再設計 Phase 2): パーラーは2セル構成。
    // 外側は色の順番ゲート、内側はビタミンの栄養の扉の向こうで、
    // 金の宝箱 (ID維持・★4上限) とフルーツの棚がある。
    const secretX = cellToWorldX(fruitGateCol);
    const secretZ = cellToWorldZ(-1);
    const innerZ = cellToWorldZ(-2);
    addWallSegment(secretX - cellConst / 2, secretZ, wallThick, cellConst);
    addWallSegment(secretX + cellConst / 2, secretZ, wallThick, cellConst);
    addWallSegment(secretX, innerZ - cellConst / 2, cellConst, wallThick);
    addWallSegment(secretX - cellConst / 2, innerZ, wallThick, cellConst);
    addWallSegment(secretX + cellConst / 2, innerZ, wallThick, cellConst);
    if (typeof mazeFloorMat !== 'undefined' && mazeFloorMat && window.scene) {
      const patch = new THREE.Mesh(new THREE.PlaneGeometry(cellConst, cellConst), mazeFloorMat);
      patch.rotation.x = -Math.PI / 2;
      patch.position.set(secretX, 0.02, innerZ);
      patch.receiveShadow = true;
      window.scene.add(patch);
      stageDecorations.push(patch);
    }
    spawnChest(secretX, innerZ, true, 'stage3-f1-fruit-parlor');
    registerSwitchGate(fruitGateHandle, 'stage3-f1-fruit-colors', 3);
    spawnNutritionDoor(secretX, secretZ - cellConst / 2, cellConst, wallThick, 'vitamin', 'stage3-f1-nutrition-door', {
      onOpen: () => {
        const flags = (window as any).storyFlags || {};
        if (!flags.stage3F1FruitShelf) {
          flags.stage3F1FruitShelf = true;
          if (typeof window.grantDecorationItem === 'function') window.grantDecorationItem('fruitshelf', 1);
          if (typeof window.showDialogueOnce === 'function') {
            window.showDialogueOnce('stage3-f1-fruit-memo', [
              { name: '', text: 'フルーツの棚を見つけた！ 島に飾れる家具だ。' },
              { name: '', text: '栄養メモ： ビタミンは体の調子を整える。果物にたくさん入っているよ。' },
              {
                choiceTitle: 'フルーツの棚のメモ',
                choice: [
                  { label: '果物を並べよう', tone: 'serious', lines: [{ name: '', text: 'きれいに並べるのが楽しみだ。' }] },
                  { label: '島に飾ろう', tone: 'normal', lines: [{ name: '', text: '島がにぎやかになりそうだ。' }] },
                  { label: '棚ごと食べちゃおう', tone: 'funny', lines: [{ name: '', text: '……棚は食べられない。たぶん。' }] },
                ],
              },
            ]);
          }
        }
      },
    });
    const shelfProp = buildFruitShelfProp();
    shelfProp.position.set(secretX + 1.1, 0, innerZ);
    if (window.scene) window.scene.add(shelfProp);
    stageDecorations.push(shelfProp);

    // 偽の部屋の仕掛け (棚が倒れて入口がふさがり、棚を押すと近道が開く)
    if (fakeCell && fakeEntryDir && fakeShortcutDir && fakeShortcutKey) {
      const fx = cellToWorldX(fakeCell.c);
      const fz = cellToWorldZ(fakeCell.r);
      const entrySeg = fakeEntryDir === 'E' ? { cx: fx + cellConst / 2, cz: fz, w: wallThick, d: cellConst }
        : fakeEntryDir === 'W' ? { cx: fx - cellConst / 2, cz: fz, w: wallThick, d: cellConst }
        : fakeEntryDir === 'S' ? { cx: fx, cz: fz + cellConst / 2, w: cellConst, d: wallThick }
        : { cx: fx, cz: fz - cellConst / 2, w: cellConst, d: wallThick };
      const shortcutHandle = gateWallHandles.get(fakeShortcutKey) ?? null;
      const flags = (window as any).storyFlags || {};
      const shelfAlreadyOpened = !!flags['stage3-f1-fake-shelf'];
      stage3FakeRoom = {
        x: fx, z: fz,
        entryCx: entrySeg.cx, entryCz: entrySeg.cz, entryW: entrySeg.w, entryD: entrySeg.d,
        shortcutHandle,
        entryHandle: null,
        triggered: false,
        shelfOpened: shelfAlreadyOpened,
      };
      if (shelfAlreadyOpened && shortcutHandle) removeRemovableWallSegment(shortcutHandle, { instant: true });
      spawnCrackedSecret(fx, fz, {
        id: 'stage3-f1-fake-shelf',
        kind: 'shelf',
        soundText: '……棚の向こうで カサカサと音がする',
        nearText: '棚を押す',
        onOpen: () => {
          if (stage3FakeRoom) stage3FakeRoom.shelfOpened = true;
          if (shortcutHandle) removeRemovableWallSegment(shortcutHandle);
          if (typeof window.showToast === 'function') window.showToast('棚の向こうに 通路があった！');
        },
      });
    }


    const startX = cellToWorldX(0), startZ = cellToWorldZ(0);
    const player = window.player;
    // 2026/12/09 追加(迷宮再設計 Phase 3): 2階の熟れた床から落ちてきた場合は
    // 隠しの棚に着地する。棚は通常セルなので、歩いて階段から2階へ戻れる。
    const fellFromF2 = stage3FallLandingPending && stage3FallLandingCell;
    stage3FallLandingPending = false;
    if (player) {
      if (fellFromF2) {
        player.position.set(cellToWorldX(stage3FallLandingCell!.c), 0, cellToWorldZ(stage3FallLandingCell!.r));
        if (typeof window.showToast === 'function') window.showToast('1かいの棚に 落ちた！ 階段から2かいへ戻れるよ');
      } else {
        player.position.set(startX, 0, startZ);
      }
      player.rotation.y = 0;
    }
    const fieldPartyModels: any[] = window.fieldPartyModels || [];
    fieldPartyModels.forEach((m, i) => {
      if (fellFromF2 && player) {
        m.position.set(player.position.x + (i - 1) * 0.7, 0, player.position.z + 0.8);
      } else {
        // 2026/12/04 修正(全面点検): 開始セルは北端の行で、北へ並べると2体目以降が壁の外に出ていた。壁の内側で止め、横にずらして重なりも避ける(ステージ12の前例と同じ考え方)。
        m.position.set(startX + (i - 1) * 0.7, 0, Math.max(startZ - 1.3 * (i + 1), startZ - 1.1));
      }
    });

    const usedCells = new Set([`0,0`, `${stairCell.r},${stairCell.c}`]);
    const chestUsed = new Set([`0,0`, `${stairCell.r},${stairCell.c}`, `-1,${fruitGateCol}`]);

    {
      let buttonSpawned = 0, buttonGuard = 0;
      while (buttonSpawned < 3 && buttonGuard < 500) {
        buttonGuard++;
        const spot = ledger.pick('gimmick', { bandMin: 0.1, bandMax: 0.9, minSeparation: 2, minDistFromStart: 2 });
        if (!spot) break;
        const r = spot.r, c = spot.c;
        chestUsed.add(`${r},${c}`);
        usedCells.add(`${r},${c}`);
        const fruitColors = [0xe84f5b, 0xf6bd3d, 0x62c76a];
        spawnSwitchButton(cellToWorldX(c), cellToWorldZ(r), 'stage3-f1-fruit-colors', `stage3-f1-fruit-color-${buttonSpawned}-${r}-${c}`, fruitColors[buttonSpawned]);
        buttonSpawned++;
      }
    }

    // 2026/12/03 追加(df): 迷宮のトレーナーNPC(1階に1人)
    if (typeof spawnStageTrainers === 'function') {
      spawnStageTrainers(3, 1, grid, cols, rows, usedCells);
    }

    spawnBossGate(cellToWorldX(stairCell.c), cellToWorldZ(stairCell.r), {
      kind: 'stairs',
      label: '2かいへ すすみますか？',
      desc:  'フルーツパーラーのしま 2かいへの かいだんだ',
      nextAction: () => setupStage3Floor2(),
    });

    // 宝箱は合計2つ (ゼリーの先の宝箱を含む)
    let chestSpawned = 0, chestGuard = 0;
    while (chestSpawned < (jellyChestPlaced ? 1 : 2) && chestGuard < 500) {
      chestGuard++;
      const spot = ledger.pick('chest', { bandMin: 0.25, minOffPath: 1, minSeparation: 2, minDistFromStart: 3 });
      if (!spot) break;
      const r = spot.r, c = spot.c;
      chestUsed.add(`${r},${c}`);
      usedCells.add(`${r},${c}`);
      spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage3-f1-chest-${r}-${c}`);
      chestSpawned++;
    }

    // 隠し(浅): ヤシの木をゆらすと銀の宝箱が落ちる
    {
      const spot = ledger.pick('secret', { hidden: true, preferDeadEnd: true, bandMin: 0.2, minSeparation: 2 });
      if (spot) {
        const r = spot.r, c = spot.c;
        chestUsed.add(`${r},${c}`);
        usedCells.add(`${r},${c}`);
        spawnCrackedSecret(cellToWorldX(c), cellToWorldZ(r), {
          id: 'stage3-f1-melon-tree',
          kind: 'tree',
          soundText: '……木の上で ゴソゴソと音がする',
          nearText: 'ヤシの木をゆらす',
          onOpen: () => {
            spawnChest(cellToWorldX(c), cellToWorldZ(r), false, 'stage3-f1-secret-melon', false, true); // 途中出現はせり上がり(ループ22)
            if (typeof window.showToast === 'function') window.showToast('宝箱が落ちてきた！');
          },
        });
        // 2026/12/25修正(周AW): 木をゆらして宝箱を開けずに離れると二度と出なかった
        // (ステージ6・8の同系統修正の横展開)。再入場時は未開封を出し直す。
        if (((window as any).storyFlags || {})['stage3-f1-melon-tree']) {
          spawnChest(cellToWorldX(c), cellToWorldZ(r), false, 'stage3-f1-secret-melon');
        }
      }
    }


    {
      let corridorGuard = 0;
      while (corridorGuard < 500) {
        corridorGuard++;
        const spot = ledger.pick('corridor', { bandMin: 0.2, bandMax: 0.85, minSeparation: 2 });
        if (!spot) break;
        const r = spot.r, c = spot.c;
        chestUsed.add(`${r},${c}`);
        usedCells.add(`${r},${c}`);
        spawnCorridorEntrance(cellToWorldX(c), cellToWorldZ(r), 3);
        break;
      }

    // 2026/11/09 追加: 迷宮内モンスター会話イベント
    if (typeof spawnStageMonsterDialogues === 'function') {
      spawnStageMonsterDialogues(3, grid, cols, rows, usedCells);
    }

    let spawned = 0, guard = 0;
    while (spawned < 8 && guard < 500) {
      guard++;
      const spot = ledger.pick('enemy', { minSeparation: 2, minDistFromStart: 1 });
      if (!spot) break;
      const r = spot.r, c = spot.c;
      usedCells.add(`${r},${c}`);
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), [10, 11, 12]);
      spawned++;
    }
    }


    scatterMazeDecorations(grid, cols, rows,
      () => Math.random() < 0.6
        ? ((typeof window.buildBerryBushProp === 'function') ? window.buildBerryBushProp(0x5a7a2a, 0xffa83a) : new THREE.Group())
        : ((typeof window.buildLeafyTreeProp === 'function') ? window.buildLeafyTreeProp(0x8fbf4a, 0x8a5a2e) : new THREE.Group()),
      { density: 0.3, excludeCells: [{ r: 0, c: 0 }] });

    const scene = window.scene;
    let decorPlaced1 = 0, decorGuard1 = 0;
    while (decorPlaced1 < 12 && decorGuard1 < 300) {
      decorGuard1++;
      const spot = ledger.pick('decor', { minSeparation: 1 });
      if (!spot) break;
      const r = spot.r, c = spot.c;
      if (typeof window.makePalmTree === 'function') {
        const tree = window.makePalmTree(
          cellToWorldX(c) + decorJitterAxis(grid, r, c, 'x', 1.5, 1.05),
          cellToWorldZ(r) + decorJitterAxis(grid, r, c, 'z', 1.5, 1.05)
        );
        if (scene) scene.add(tree);
        stageDecorations.push(tree);
      }
          decorPlaced1++;
    }

    let decorPlaced2 = 0, decorGuard2 = 0;
    while (decorPlaced2 < 9 && decorGuard2 < 300) {
      decorGuard2++;
      const spot = ledger.pick('decor', { minSeparation: 1 });
      if (!spot) break;
      const r = spot.r, c = spot.c;
      spawnTorch(
        cellToWorldX(c) + decorJitterAxis(grid, r, c, 'x', 1.6, 0.2),
        cellToWorldZ(r) + decorJitterAxis(grid, r, c, 'z', 1.6, 0.2)
      );
          decorPlaced2++;
    }



  });

  if (typeof window.showDialogueOnce === 'function' && typeof window.STORY !== 'undefined' && window.STORY.stage3FloorOneMood) {
    if (typeof window.scopedStoryTimeout === 'function') {
      window.scopedStoryTimeout(() => window.showDialogueOnce('seenStage3FloorOneMood', window.STORY.stage3FloorOneMood), 400);
    }
  }
  // 色の順番パズルの手がかり (歌)
  if (typeof window.showDialogueOnce === 'function') {
    window.showDialogueOnce('stage3-f1-color-song', [
      { name: '', text: '♪ あか・きいろ・みどり、じゅんばんに おしてね ♪' },
      { name: '', text: '色のボタンは、歌の順番に押すのが大事みたいだ。' },
    ]);
  }
}
window.setupStage3Floor1 = setupStage3Floor1;

/** ステージ3・2階 */
function setupStage3Floor2(): void {
  currentStageNo = 3;
  currentMapMode = 'stage';
  stage3Floor = 2;

  const bgmPaths = window.BGM_PATHS || {};
  if (typeof window.playBgm === 'function') window.playBgm(bgmPaths.stage3);
  withSeededRandom(STAGE3_F2_SEED, () => {
    clearStageObjects();
    applyStageMazeSize(3, 2);
    setupMazeFloor();
    setBeachAtmosphere();

    wallMat.color.setHex(0xd89a4a);
    mazeFloorMat.color.setHex(0x6c4d25);

    const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 15;
    const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 15;
    const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;
    const wallThick = typeof window.WALL_THICKNESS === 'number' ? window.WALL_THICKNESS : 0.5;

    const grid     = generateMaze(cols, rows);
    const bossCell = findFarthestCell(grid, cols, rows);
    const deepCell = findSecondFarthestCell(grid, cols, rows, bossCell.r, bossCell.c);
    braidMaze(grid, cols, rows);
    // 2026/12/09 追加(迷宮再設計 Phase 2・2階改変): 扉のずれ (2回目以降の入場で
    // 通路の開閉が1組入れ替わる) と、ゴール側スイッチで開く一方通行ショートカット。
    const doorShifted = applyMazeDoorShift(grid, cols, rows, bossCell, 3);
    const shortcutEdge = findMazeShortcutEdge(grid, cols, rows, bossCell);
    if (shortcutEdge) setMazeEdge(grid, shortcutEdge.r, shortcutEdge.c, shortcutEdge.dir, true);
    const ledgerGrid = cloneMazeGrid(grid);
    if (shortcutEdge) setMazeEdge(ledgerGrid, shortcutEdge.r, shortcutEdge.c, shortcutEdge.dir, false);
    resetExploration(grid, 'ステージ3 （2かい）', 0, 0, [bossCell, deepCell]);
    const ledger = beginMazePlacement(ledgerGrid, cols, rows, bossCell);
    ledger.claimFixed(deepCell.r, deepCell.c, 'chest-fixed');

    buildMazeWallsFromGrid(grid, cols, rows);

    if (shortcutEdge) {
      setupMazeShortcutGate(grid, cols, rows, shortcutEdge, ledger, 'stage3-f2-shortcut', 'stage3-f2-shortcut-switch');
    }

    // 改変3: ボス前の静かな間 (回復スポット)
    {
      const spot = ledger.pick('heal', { bandMin: 0.8, bandMax: 0.95, minSeparation: 1 });
      if (spot) spawnHealSpot(cellToWorldX(spot.c), cellToWorldZ(spot.r));
    }

    // 2026/12/09 追加(迷宮再設計 Phase 3): 熟れすぎた床 (本線から外れた枝に2つ)。
    // 踏むと1階の隠しの棚へ落ちる。本線の必須経路には置かない。
    stage3RipeFloors = [];
    stage3RipeFall = null;
    {
      let ripePlaced = 0, ripeGuard = 0;
      while (ripePlaced < 2 && ripeGuard < 500) {
        ripeGuard++;
        const spot = ledger.pick('gimmick', { minOffPath: 2, bandMin: 0.3, bandMax: 0.85, minSeparation: 3 });
        if (!spot) break;
        spawnStage3RipeFloor(cellToWorldX(spot.c), cellToWorldZ(spot.r), spot.r, spot.c);
        ripePlaced++;
      }
    }

    // 2026/12/11 削除(ユーザー決定): ずれの気づき会話は伏線系として外した。ずれ自体は残る。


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

    const usedCells = new Set([`0,0`, `${bossCell.r},${bossCell.c}`, `${deepCell.r},${deepCell.c}`]);
    const chestUsed = new Set([`0,0`, `${bossCell.r},${bossCell.c}`, `${deepCell.r},${deepCell.c}`]);

    // 2026/12/03 追加(df): 迷宮のトレーナーNPC(2階に1人)
    if (typeof spawnStageTrainers === 'function') {
      spawnStageTrainers(3, 2, grid, cols, rows, usedCells);
    }

    spawnBossGate(cellToWorldX(bossCell.c), cellToWorldZ(bossCell.r));
    spawnChest(cellToWorldX(deepCell.c), cellToWorldZ(deepCell.r), false, 'stage3-f2-fixed-chest');

    {
      let chestGuard = 0;
      while (chestGuard < 500) {
        chestGuard++;
        const spot = ledger.pick('chest', { bandMin: 0.25, minOffPath: 1, minSeparation: 2, minDistFromStart: 3 });
        if (!spot) break;
        const r = spot.r, c = spot.c;
        chestUsed.add(`${r},${c}`);
        usedCells.add(`${r},${c}`);
        spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage3-f2-chest-${r}-${c}`);
        break;
      }

    // 2026/11/09 追加: 迷宮内モンスター会話イベント
    if (typeof spawnStageMonsterDialogues === 'function') {
      spawnStageMonsterDialogues(3, grid, cols, rows, usedCells);
    }

    let spawned = 0, guard = 0;
    while (spawned < 10 && guard < 500) {
      guard++;
      const spot = ledger.pick('enemy', { minSeparation: 2, minDistFromStart: 1 });
      if (!spot) break;
      const r = spot.r, c = spot.c;
      usedCells.add(`${r},${c}`);
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), [10, 11, 12]);
      spawned++;
    }
    }


    scatterMazeDecorations(grid, cols, rows,
      () => Math.random() < 0.6
        ? ((typeof window.buildBerryBushProp === 'function') ? window.buildBerryBushProp(0x5a7a2a, 0xffa83a) : new THREE.Group())
        : ((typeof window.buildLeafyTreeProp === 'function') ? window.buildLeafyTreeProp(0x8fbf4a, 0x8a5a2e) : new THREE.Group()),
      { density: 0.3, excludeCells: [{ r: 0, c: 0 }] });

    const scene = window.scene;
    let decorPlaced1 = 0, decorGuard1 = 0;
    while (decorPlaced1 < 12 && decorGuard1 < 300) {
      decorGuard1++;
      const spot = ledger.pick('decor', { minSeparation: 1 });
      if (!spot) break;
      const r = spot.r, c = spot.c;
      if (typeof window.makePalmTree === 'function') {
        const tree = window.makePalmTree(
          cellToWorldX(c) + decorJitterAxis(grid, r, c, 'x', 1.5, 1.05),
          cellToWorldZ(r) + decorJitterAxis(grid, r, c, 'z', 1.5, 1.05)
        );
        if (scene) scene.add(tree);
        stageDecorations.push(tree);
      }
          decorPlaced1++;
    }

    let decorPlaced2 = 0, decorGuard2 = 0;
    while (decorPlaced2 < 9 && decorGuard2 < 300) {
      decorGuard2++;
      const spot = ledger.pick('decor', { minSeparation: 1 });
      if (!spot) break;
      const r = spot.r, c = spot.c;
      spawnTorch(
        cellToWorldX(c) + decorJitterAxis(grid, r, c, 'x', 1.6, 0.2),
        cellToWorldZ(r) + decorJitterAxis(grid, r, c, 'z', 1.6, 0.2)
      );
          decorPlaced2++;
    }


  });

  if (typeof window.showDialogueOnce === 'function' && typeof window.STORY !== 'undefined' && window.STORY.stage3FloorTwoMood) {
    if (typeof window.scopedStoryTimeout === 'function') {
      window.scopedStoryTimeout(() => window.showDialogueOnce('seenStage3FloorTwoMood', window.STORY.stage3FloorTwoMood), 400);
    }
  }
}
window.setupStage3Floor2 = setupStage3Floor2;

// 2026/12/11 削除(ユーザー決定): 既視感(デジャヴ)の伏線表示は外した。

