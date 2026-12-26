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
let   stage1F2DoorShifted     = false; // 2026/12/09 追加: 2階の内側ドアが東へずれている入場かどうか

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
function generateCakeMaze(cols: number, rows: number, innerDoor: 'N' | 'E' = 'N'): MazeCell[][] {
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
  // 2026/12/09 追加(迷宮再設計 Phase 1・2階改変1): 2回目以降の入場では内側ドアが東へ90度ずれる
  if (innerDoor === 'E') {
    openBetween(4, 6, 4, 5); // 中のリング→ドアのセル(東)
    openBetween(4, 5, 4, 4); // ドアのセル→中心
  } else {
    openBetween(2, 4, CAKE_DOOR_INNER.r, CAKE_DOOR_INNER.c); // 中のリング→ドアのセル
    openBetween(CAKE_DOOR_INNER.r, CAKE_DOOR_INNER.c, 4, 4); // ドアのセル→中心
  }
  // 2026/12/09 追加(迷宮再設計 Phase 1・2階改変2): 外側リングから中心への近道の通路。
  // グリッド上は開けておき、実際の扉は中心側のスイッチで開く取り外し壁で塞ぐ
  // (setupStage1Floor2 が V:4:2 と V:4:4 に取り外し壁を置く)。
  openBetween(4, 0, 4, 1);
  openBetween(4, 1, 4, 2);
  openBetween(4, 2, 4, 3);
  openBetween(4, 3, 4, 4);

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

/* ---------------------------------------------------------
   ステージ1・1階「スポンジの回廊」(2026/12/09 迷宮再設計 Phase 1)
   11x7 横型。中央をチョコの川(列5)が縦に流れ、渡るのは橋(3,5)だけ。
   川は北→南へ流れ、流れに逆らえない(Phase 0 の共通仕様)。西岸の
   出入り口は行0・1・2・4・5・6で、どの川セルからでも同行の出口から
   西岸へ戻れる(2026/12/12 修正: 行1・5の出口が無く、下流端の南壁沿いを
   橋ゲートの角まで滑る経路だけに脱出が依存して北側ポケットで詰む
   実プレイ報告があったため、全川セルに同行出口を持たせた)。
   いちごの重しスイッチ(6,1)で橋がかかり、東へ渡れる。
   浅い隠し: 川沿いの足跡の先(6,4)の宝箱。深い隠し: ろうそく3本を
   消すとチョコの壁が溶けて小部屋(6,10)が開く。
--------------------------------------------------------- */
const SPONGE_COLS = 11;
const SPONGE_ROWS = 7;
const SPONGE_STAIRS_CELL = { r: 0, c: 10 };
const SPONGE_BRIDGE_CELL = { r: 3, c: 5 };
const SPONGE_RIVER_SEGMENTS: Array<Array<{ r: number; c: number }>> = [
  [{ r: 0, c: 5 }, { r: 1, c: 5 }, { r: 2, c: 5 }],
  [{ r: 4, c: 5 }, { r: 5, c: 5 }, { r: 6, c: 5 }],
];
const SPONGE_SWITCH_CELL = { r: 6, c: 1 };
const SPONGE_EMPTY_CHEST_CELL = { r: 0, c: 2 };
const SPONGE_BASIN_CHEST_CELL = { r: 6, c: 4 };
const SPONGE_PUDDING_CELL = { r: 5, c: 4 }; // プリンの床(南へ跳ねると壁の向こうの水たまり(6,4)へ届く)
const SPONGE_CANDLE_CELLS = [{ r: 0, c: 7 }, { r: 2, c: 10 }, { r: 5, c: 7 }];
const SPONGE_DEEP_CELL = { r: 6, c: 10 };

/**
 * スポンジの回廊のレイアウトを作る(11x7専用。それ以外は通常迷路)。
 * 西(列0〜4)=入口とスイッチの部屋、川(列5)、東(列6〜10)=階段と隠しの部屋。
 */
function generateSpongeCorridorMaze(cols: number, rows: number): MazeCell[][] {
  if (cols !== SPONGE_COLS || rows !== SPONGE_ROWS) return generateMaze(cols, rows);
  const grid: MazeCell[][] = [];
  for (let r = 0; r < rows; r++) {
    const row: MazeCell[] = [];
    for (let c = 0; c < cols; c++) {
      row.push({ visited: true, walls: { N: true, S: true, E: true, W: true } });
    }
    grid.push(row);
  }
  const openBetween = (r1: number, c1: number, r2: number, c2: number): void => {
    if (r1 < 0 || r1 >= rows || c1 < 0 || c1 >= cols) return;
    if (r2 < 0 || r2 >= rows || c2 < 0 || c2 >= cols) return;
    if (r2 === r1 + 1 && c2 === c1) { grid[r1]![c1]!.walls.S = false; grid[r2]![c2]!.walls.N = false; }
    else if (r2 === r1 - 1 && c2 === c1) { grid[r1]![c1]!.walls.N = false; grid[r2]![c2]!.walls.S = false; }
    else if (c2 === c1 + 1 && r2 === r1) { grid[r1]![c1]!.walls.E = false; grid[r2]![c2]!.walls.W = false; }
    else if (c2 === c1 - 1 && r2 === r1) { grid[r1]![c1]!.walls.W = false; grid[r2]![c2]!.walls.E = false; }
  };
  const openH = (r: number, cFrom: number, cTo: number): void => {
    for (let c = cFrom; c < cTo; c++) openBetween(r, c, r, c + 1);
  };
  const openV = (c: number, rFrom: number, rTo: number): void => {
    for (let r = rFrom; r < rTo; r++) openBetween(r, c, r + 1, c);
  };

  // 西: 入口の廊下(行0)と川沿いの廊下(列4)
  openH(0, 0, 4);
  openV(4, 0, 4);
  // 西: 川への出入り口(行0・1・2・4・5・6)と橋(行3)。
  // 2026/12/12: 行1・5にも出口を開け、全川セルから同行で西へ戻れるようにした
  openBetween(0, 4, 0, 5);
  openBetween(1, 4, 1, 5);
  openBetween(2, 4, 2, 5);
  openBetween(4, 4, 4, 5);
  openBetween(5, 4, 5, 5);
  openBetween(6, 4, 6, 5);
  openBetween(3, 4, 3, 5);
  openBetween(3, 5, 3, 6);
  // 川の縦の流れ(橋の南北は壁で区切る)
  openV(5, 0, 2);
  openV(5, 4, 6);
  // 西: 北西の部屋と中央の縦廊下
  openBetween(0, 0, 1, 0);
  openH(1, 0, 2);
  openH(2, 0, 1);
  openV(0, 1, 2);
  openV(1, 1, 2);
  openBetween(0, 2, 1, 2);
  openV(2, 1, 3);
  openBetween(2, 2, 2, 3);
  openBetween(2, 3, 2, 4);
  openH(3, 2, 4);
  openBetween(3, 3, 4, 3);
  openBetween(4, 3, 4, 4);
  // 西: 南西の部屋(スイッチの部屋)と滝壺への道
  openBetween(3, 2, 4, 2);
  openH(4, 0, 2);
  openH(5, 0, 2);
  openH(6, 0, 2);
  openV(0, 4, 6);
  openV(1, 4, 6);
  openV(2, 4, 6);
  openBetween(4, 2, 4, 3);
  openBetween(5, 2, 5, 3);
  openBetween(6, 2, 6, 3);
  openV(3, 4, 6);
  openBetween(4, 4, 5, 4);
  openBetween(5, 3, 5, 4);
  openBetween(6, 3, 6, 4);
  // 東: 川沿いの廊下(列6・列7)
  openV(6, 0, 6);
  openV(7, 0, 6);
  openBetween(0, 6, 0, 7);
  openBetween(1, 6, 1, 7);
  openBetween(3, 6, 3, 7);
  openBetween(6, 6, 6, 7);
  // 東: 北の部屋(階段)
  openH(0, 7, 10);
  openH(1, 7, 10);
  openV(8, 0, 1);
  openV(9, 0, 1);
  openV(10, 0, 1);
  // 東: 中央の部屋
  openBetween(3, 7, 3, 8);
  openH(2, 8, 10);
  openH(3, 8, 10);
  openH(4, 8, 10);
  openV(8, 2, 4);
  openV(9, 2, 4);
  openV(10, 2, 4);
  openBetween(1, 8, 2, 8);
  // 東: 南の部屋と深い隠しの小部屋(入口は (6,9)-(6,10) だけ。扉はチョコの壁で塞ぐ)
  openBetween(4, 8, 5, 8);
  openH(5, 8, 10);
  openBetween(6, 7, 6, 8);
  openH(6, 8, 10);
  openV(8, 5, 6);
  openV(9, 5, 6);

  // 部屋を currentMazeRooms に登録する(ワープの渦の行き先用。階段のセル自体は含めない)
  const rooms: MazeRoom[] = [
    { r: 0, c: 0, w: 5, h: 3, centerR: 1, centerC: 1 }, // 北西の部屋
    { r: 4, c: 0, w: 3, h: 3, centerR: 5, centerC: 1 }, // 南西の部屋
    { r: 0, c: 7, w: 4, h: 2, centerR: 0, centerC: 8 }, // 北の部屋
    { r: 5, c: 7, w: 4, h: 2, centerR: 6, centerC: 8 }, // 南の部屋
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

/* ---------------------------------------------------------
   ステージ1・1階の小物と更新 (2026/12/09 迷宮再設計 Phase 1)
--------------------------------------------------------- */
let stage1BridgeGroup: any = null;
let stage1CandleFlames: Array<{ flame: any; switchId: string }> = [];
let stage1HintCooldownUntil = 0;

/** 橋の見た目。いちごの重しスイッチを押すまでは出ない */
function buildStage1Bridge(): void {
  const g = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x9c6a3e, flatShading: true, roughness: 0.8 });
  const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x6e4520, flatShading: true, roughness: 0.85 });
  for (let i = 0; i < 5; i++) {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.09, 2.3), woodMat);
    plank.position.set(-1.6 + i * 0.8, 0.14, 0);
    plank.castShadow = true;
    plank.receiveShadow = true;
    g.add(plank);
  }
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(3.7, 0.09, 0.09), darkWoodMat);
    rail.position.set(0, 0.58, side * 1.05);
    rail.castShadow = true;
    g.add(rail);
    for (const px of [-1.7, 0, 1.7]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.55, 0.1), darkWoodMat);
      post.position.set(px, 0.32, side * 1.05);
      g.add(post);
    }
  }
  g.position.set(cellToWorldX(SPONGE_BRIDGE_CELL.c), 0, cellToWorldZ(SPONGE_BRIDGE_CELL.r));
  g.visible = (typeof pressedSwitchIds !== 'undefined') && pressedSwitchIds.has('stage1-f1-bridge-switch');
  g.userData.fade01 = g.visible ? 1 : 0; // 出現フェード(判定はスイッチで即時確定)
  if (window.scene) window.scene.add(g);
  stageDecorations.push(g);
  stage1BridgeGroup = g;
}

/** 橋の床面高さ(板の天面0.185)。橋が出ている間だけ。共通地面高さ判定用。 */
function stage1BridgeHeightAt(x: number, z: number): number {
  if (typeof currentStageNo !== 'undefined' && currentStageNo !== 1) return 0;
  if (typeof isCurrentVillage !== 'undefined' && isCurrentVillage) return 0;
  if (stage1Floor !== 1 || !stage1BridgeGroup || !stage1BridgeGroup.visible) return 0;
  const dx = Math.abs(x - stage1BridgeGroup.position.x);
  const dz = Math.abs(z - stage1BridgeGroup.position.z);
  // 板5枚: x方向±1.96、z方向±1.15(buildStage1Bridge の寸法)
  return (dx <= 1.96 && dz <= 1.15) ? 0.185 : 0;
}
if (typeof window !== 'undefined') (window as any).stage1BridgeHeightAt = stage1BridgeHeightAt;

/** いちごの重しの見た目(スイッチの隣に置く) */
function buildStage1StrawberryWeight(): void {
  const g = new THREE.Group();
  const berryMat = new THREE.MeshStandardMaterial({ color: 0xe8455a, flatShading: true, roughness: 0.5 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x5aa860, flatShading: true });
  const berry = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), berryMat);
  berry.scale.set(1, 0.9, 1);
  berry.position.y = 0.38;
  berry.castShadow = true;
  g.add(berry);
  const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.18, 8), leafMat);
  leaf.position.y = 0.78;
  g.add(leaf);
  g.position.set(cellToWorldX(SPONGE_SWITCH_CELL.c) + 1.0, 0, cellToWorldZ(SPONGE_SWITCH_CELL.r) + 0.9);
  if (window.scene) window.scene.add(g);
  stageDecorations.push(g);
}

/** ろうそく1本(スイッチ＋ろうそくの見た目。吹き消すと炎が消える) */
function spawnStage1Candle(cell: { r: number; c: number }, index: number): void {
  const x = cellToWorldX(cell.c), z = cellToWorldZ(cell.r);
  const switchId = `stage1-f1-candle-${index}`;
  spawnSwitchButton(x, z, 'stage1-f1-candles', switchId, 0xfff2cc);
  const g = new THREE.Group();
  const waxMat = new THREE.MeshStandardMaterial({ color: 0xfff2cc, flatShading: true, roughness: 0.6 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.18, 0.55, 10), waxMat);
  body.position.y = 0.28;
  body.castShadow = true;
  g.add(body);
  const flameMat = new THREE.MeshStandardMaterial({
    color: 0xffb03a, emissive: 0xff7a1a, emissiveIntensity: 1.6, flatShading: true,
  });
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.26, 8), flameMat);
  flame.position.y = 0.68;
  g.add(flame);
  g.position.set(x + 0.95, 0, z + 0.95);
  if (window.scene) window.scene.add(g);
  stageDecorations.push(g);
  const alreadyOut = (typeof pressedSwitchIds !== 'undefined') && pressedSwitchIds.has(switchId);
  flame.visible = !alreadyOut;
  flame.userData.fade01 = alreadyOut ? 0 : 1;
  stage1CandleFlames.push({ flame, switchId });
}

/** 川沿いの足跡(浅い隠しへの手がかり。川沿いを南へたどり、滝壺へ曲がる) */
function buildStage1Footprints(): void {
  const mat = new THREE.MeshStandardMaterial({ color: 0x4a2c14, flatShading: true, roughness: 0.9 });
  const spots: Array<{ r: number; c: number; dx: number; dz: number }> = [
    { r: 4, c: 4, dx: 0.25, dz: 0.9 },
    { r: 5, c: 4, dx: -0.25, dz: -0.4 },
    { r: 5, c: 4, dx: 0.2, dz: 0.7 },
    { r: 5, c: 3, dx: -0.2, dz: 0.4 },
    { r: 6, c: 3, dx: 0.25, dz: -0.3 },
    { r: 6, c: 3, dx: -0.2, dz: 0.8 },
    { r: 6, c: 4, dx: -1.0, dz: 0.2 },
  ];
  for (const s of spots) {
    const print = new THREE.Mesh(new THREE.CircleGeometry(0.17, 10), mat);
    print.rotation.x = -Math.PI / 2;
    print.scale.set(1, 1.45, 1);
    print.position.set(cellToWorldX(s.c) + s.dx, 0.03, cellToWorldZ(s.r) + s.dz);
    print.receiveShadow = true;
    if (window.scene) window.scene.add(print);
    stageDecorations.push(print);
  }
}

/** 最初の宝箱(空っぽ)。調べるとチョコドロップが出て戦闘チュートリアルへ */
function spawnStage1EmptyChest(): void {
  const x = cellToWorldX(SPONGE_EMPTY_CHEST_CELL.c), z = cellToWorldZ(SPONGE_EMPTY_CHEST_CELL.r);
  const mesh = (typeof window.buildChest === 'function') ? window.buildChest() : new THREE.Group();
  mesh.position.set(x, 0, z);
  if (window.scene) window.scene.add(mesh);
  stageDecorations.push(mesh);
  // 2026/12/13 追加: 宝箱の見た目なので当たり判定も付ける(開けても残る飾りのため外さない)
  if (typeof (window as any).addChestObstacle === 'function') (window as any).addChestObstacle(x, z);
  const flags = (window as any).storyFlags;
  if (flags && flags.seenStage1EmptyChest) return; // 開封済み: 飾りとして残すだけ
  stageSecrets.push({ x, z, mesh, resolved: false, kind: 'emptyChest', id: 'stage1-f1-empty-chest' });
}

/**
 * ステージ1のフィールド更新(毎フレーム)。橋とろうそくの見た目をスイッチ状態に
 * 合わせ、橋とろうそくのヒント会話を一度だけ出す。
 */
function updateStage1FieldObjects(dt: number = 0.016): void {
  if (currentMapMode !== 'stage' || currentStageNo !== 1) return;
  const pressed = (typeof pressedSwitchIds !== 'undefined') ? pressedSwitchIds : null;
  // 2026/12/16 修正(モーション点検ループ11): 橋とろうそくの炎が二値で
  // 出現・消失していた。判定(橋の高さ・スイッチ)は即時確定のまま、
  // 見た目だけ短いスケールフェードで寄せる。
  const fadeStep = Math.max(0, dt) / 0.45;
  if (stage1BridgeGroup && pressed) {
    const target = pressed.has('stage1-f1-bridge-switch') ? 1 : 0;
    if (typeof stage1BridgeGroup.userData.fade01 !== 'number') {
      stage1BridgeGroup.userData.fade01 = target;
    }
    const cur = stage1BridgeGroup.userData.fade01;
    stage1BridgeGroup.userData.fade01 = target > cur
      ? Math.min(target, cur + fadeStep) : Math.max(target, cur - fadeStep);
    const f = stage1BridgeGroup.userData.fade01;
    stage1BridgeGroup.visible = f > 0;
    // loop40: 線形だと出現・消失の両端で伸縮速度が跳ぶため包絡を掛ける
    // (0.45秒・終端の大きさ・橋の高さ判定は不変)
    const fe = f * f * (3 - 2 * f);
    // loop57: 下限0.05だと出現1フレーム目に高さ5%で二値出現していた
    stage1BridgeGroup.scale.set(1, Math.max(0.001, fe), 1);
  }
  if (pressed) {
    for (const cf of stage1CandleFlames) {
      if (!cf.flame) continue;
      const target = pressed.has(cf.switchId) ? 0 : 1;
      if (typeof cf.flame.userData.fade01 !== 'number') cf.flame.userData.fade01 = target;
      const cur = cf.flame.userData.fade01;
      cf.flame.userData.fade01 = target > cur
        ? Math.min(target, cur + fadeStep) : Math.max(target, cur - fadeStep);
      const f = cf.flame.userData.fade01;
      cf.flame.visible = f > 0;
      const fe = f * f * (3 - 2 * f); // loop40: 橋と同じく両端速度0
      cf.flame.scale.setScalar(Math.max(0.01, fe));
    }
  }
  if (stage1Floor !== 1) return;
  // 2026/12/09 修正: ステージ1は村マップから始まり、村でも stage1Floor===1 のため、
  // 村で迷宮座標の近くを通ると橋・ろうそくのヒント会話が村で開いてしまっていた。
  // ヒントは迷宮1階の中でのみ出す(他のフィールド更新と同じ isCurrentVillage 判定)。
  if (typeof isCurrentVillage !== 'undefined' && isCurrentVillage) return;
  if (typeof window.dialogueOpen !== 'undefined' && window.dialogueOpen) return;
  if (window.battleState) return;
  const player = window.player;
  if (!player || !pressed) return;
  if (performance.now() < stage1HintCooldownUntil) return;
  const flags = (window as any).storyFlags;
  if (!flags || typeof window.showDialogueOnce !== 'function' || typeof window.STORY === 'undefined') return;
  if (!flags.seenStage1BridgeHint && !pressed.has('stage1-f1-bridge-switch') && window.STORY.stage1BridgeHint) {
    const d = Math.hypot(player.position.x - cellToWorldX(4), player.position.z - cellToWorldZ(3));
    if (d < 3.4) {
      stage1HintCooldownUntil = performance.now() + 3000;
      window.showDialogueOnce('seenStage1BridgeHint', window.STORY.stage1BridgeHint);
      return;
    }
  }
  if (!flags.seenStage1CandleHint && window.STORY.stage1CandleHint) {
    for (const cell of SPONGE_CANDLE_CELLS) {
      const d = Math.hypot(player.position.x - cellToWorldX(cell.c), player.position.z - cellToWorldZ(cell.r));
      if (d < 3.4) {
        stage1HintCooldownUntil = performance.now() + 3000;
        window.showDialogueOnce('seenStage1CandleHint', window.STORY.stage1CandleHint);
        return;
      }
    }
  }
}
window.updateStage1FieldObjects = updateStage1FieldObjects;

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
    spawnVillagerNPC(-3, -1, () => window.getVillageDialogueLines(1), '村の老人'); // 周DG: 話しかけた時点のクリア状態で出す(セーブ置き換え境界)
  }
}

function setupStage1Floor1(): void {
  currentStageNo = 1;
  currentMapMode = 'stage';
  stage1Floor = 1;
  // 2026/12/09 変更(迷宮再設計 Phase 1): スポンジの回廊。橋の掛け方を案内する
  setStage1Guide('1かい：いちごの重しで橋をかけ、チョコの川をわたろう');

  const bgmPaths = window.BGM_PATHS || {};
  if (typeof window.playBgm === 'function') window.playBgm(bgmPaths.stage1);
  withSeededRandom(STAGE1_F1_SEED, () => {
    clearStageObjects();
    applyStageMazeSize(1, 1);

    const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 15;
    const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 15;
    const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;
    const wallThick = typeof window.WALL_THICKNESS === 'number' ? window.WALL_THICKNESS : 0.5;

    // 2026/12/09 変更(迷宮再設計 Phase 1): 1階はスポンジの回廊(11x7)。
    // グリッド生成と resetExploration() を setupMazeFloor() の前に回すのは従来どおり
    // (ランドマーク・謎の老人の置き場所が今の階のグリッドを見るため)。
    const grid = generateSpongeCorridorMaze(cols, rows);
    const stairCell = { r: SPONGE_STAIRS_CELL.r, c: SPONGE_STAIRS_CELL.c };
    const spongeBlocked = cakeUnwalkableKeys(grid, cols, rows);
    const spongeBlockedCells = [...spongeBlocked].map(k => {
      const parts = k.split(',');
      return { r: Number(parts[0]), c: Number(parts[1]) };
    });
    resetExploration(grid, 'ステージ1 （1かい）', 0, 0, [stairCell]);
    const ledger = beginMazePlacement(grid, cols, rows, stairCell, spongeBlocked);
    // 固定配置を先に確保する(川・橋・スイッチ・空っぽ宝箱・隠し2件・ろうそく)
    for (const segment of SPONGE_RIVER_SEGMENTS) {
      for (const cell of segment) ledger.claimFixed(cell.r, cell.c, 'river');
    }
    ledger.claimFixed(SPONGE_BRIDGE_CELL.r, SPONGE_BRIDGE_CELL.c, 'bridge');
    ledger.claimFixed(SPONGE_SWITCH_CELL.r, SPONGE_SWITCH_CELL.c, 'gimmick');
    ledger.claimFixed(SPONGE_EMPTY_CHEST_CELL.r, SPONGE_EMPTY_CHEST_CELL.c, 'empty-chest');
    ledger.claimFixed(SPONGE_BASIN_CHEST_CELL.r, SPONGE_BASIN_CHEST_CELL.c, 'chest-fixed');
    ledger.claimFixed(SPONGE_PUDDING_CELL.r, SPONGE_PUDDING_CELL.c, 'gimmick');
    for (const cell of SPONGE_CANDLE_CELLS) ledger.claimFixed(cell.r, cell.c, 'gimmick');
    ledger.claimFixed(SPONGE_DEEP_CELL.r, SPONGE_DEEP_CELL.c, 'hidden-deep');

    setupMazeFloor();
    setDungeonAtmosphere();

    wallMat.color.setHex(0xf7d9c4);
    mazeFloorMat.color.setHex(0xc9955a);

    buildMazeWallsFromGrid(grid, cols, rows);

    // 橋の扉(取り外し壁2枚。いちごの重しスイッチで開く)と深い隠しのチョコの壁
    // 2026/12/12 修正(詰み防止): 西の扉は北端を0.5短くする。川(2,5)の南壁に
    // 流れで張り付いた状態から西へ抜ける余裕が0.25しかなく、実プレイ検証で
    // 脱出できない詰みが確定したため。短くしても北端の角の隙間は主人公の
    // 直径0.8未満(約0.79)で、スイッチ前は橋を渡れない(テストで固定)。
    const bridgeGateW = addRemovableWallSegment(cellToWorldX(5) - cellConst / 2, cellToWorldZ(3) + 0.25, wallThick, cellConst - 0.5);
    const bridgeGateE = addRemovableWallSegment(cellToWorldX(6) - cellConst / 2, cellToWorldZ(3), wallThick, cellConst);
    registerSwitchGate(bridgeGateW, 'stage1-f1-bridge', 1);
    registerSwitchGate(bridgeGateE, 'stage1-f1-bridge', 1);
    const deepGate = addRemovableWallSegment(cellToWorldX(10) - cellConst / 2, cellToWorldZ(6), wallThick, cellConst);
    registerSwitchGate(deepGate, 'stage1-f1-candles', 3);

    // 2026/12/03 追加(dm): 隠し部屋（ひび割れた壁の後ろの小さな部屋）
    if (typeof spawnHiddenRoomForGridStage === 'function') spawnHiddenRoomForGridStage(1, 0);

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

    const usedCells = new Set<string>([...spongeBlocked, `0,0`, `${stairCell.r},${stairCell.c}`]);
    const chestUsed = new Set<string>([...spongeBlocked, `0,0`, `${stairCell.r},${stairCell.c}`]);
    for (const cl of ledger.claimsList()) {
      usedCells.add(`${cl.r},${cl.c}`);
      chestUsed.add(`${cl.r},${cl.c}`);
    }

    spawnBossGate(cellToWorldX(stairCell.c), cellToWorldZ(stairCell.r), {
      kind: 'stairs',
      label: '2かいへ すすみますか？',
      desc:  'ケーキのしま 2かいへの かいだんだ',
      nextAction: () => setupStage1Floor2(),
    });

    // チョコの川(Phase 0 の配置検証を通った区間だけ置く。流れは北→南)
    for (const segment of SPONGE_RIVER_SEGMENTS) {
      const check = validateChocoRiverPlacement(grid, cols, rows, 0, 0, stairCell.r, stairCell.c, segment, 'z');
      if (!check.ok) continue;
      const head = segment[0]!, tail = segment[segment.length - 1]!;
      const ordered = check.dirSign === 1 ? segment : segment.slice().reverse();
      spawnChocoRiver(cellToWorldX(5), (cellToWorldZ(head.r) + cellToWorldZ(tail.r)) / 2, 'z', check.dirSign, segment.length, ordered);
    }

    // 橋の見た目(スイッチを押すまで出ない)と、いちごの重しスイッチ
    buildStage1Bridge();
    spawnSwitchButton(cellToWorldX(SPONGE_SWITCH_CELL.c), cellToWorldZ(SPONGE_SWITCH_CELL.r), 'stage1-f1-bridge', 'stage1-f1-bridge-switch', 0xe8455a);
    buildStage1StrawberryWeight();

    // ろうそく3本(深い隠し)
    stage1CandleFlames = [];
    SPONGE_CANDLE_CELLS.forEach((cell, i) => spawnStage1Candle(cell, i));

    // 最初の宝箱は空っぽ(チョコドロップの戦闘チュートリアル)
    spawnStage1EmptyChest();

    // 浅い隠し: 川沿いの足跡の先の宝箱(滝壺)
    spawnChest(cellToWorldX(SPONGE_BASIN_CHEST_CELL.c), cellToWorldZ(SPONGE_BASIN_CHEST_CELL.r), false, 'stage1-f1-riverbank-secret');
    // プリンの床: 足跡の途中(5,4)に置く。南へ跳ねると壁の向こうの水たまり(6,4)へ
    // 届く近道になる(歩いても(6,3)経由で戻れる)。東は川なので跳ねても出ない
    spawnPuddingFloor(cellToWorldX(SPONGE_PUDDING_CELL.c), cellToWorldZ(SPONGE_PUDDING_CELL.r), SPONGE_PUDDING_CELL.r, SPONGE_PUDDING_CELL.c);
    buildStage1Footprints();

    // 深い隠し: クリームのソファの宝箱と誕生日メモ
    spawnChest(cellToWorldX(SPONGE_DEEP_CELL.c), cellToWorldZ(SPONGE_DEEP_CELL.r), true, 'stage1-f1-cream-sofa');
    if (typeof placeHiddenStageSecret === 'function') {
      placeHiddenStageSecret(cellToWorldX(SPONGE_DEEP_CELL.c) + 1.2, cellToWorldZ(SPONGE_DEEP_CELL.r) + 1.0, {
        kind: 'dialogue',
        id: 'stage1-f1-birthday-memo',
        lines: (typeof window.STORY !== 'undefined') ? window.STORY.stage1BirthdayMemo : undefined,
      } as any);
    }

    let chestSpawned = 0, chestGuard = 0;
    while (chestSpawned < 2 && chestGuard < 500) {
      chestGuard++;
      const spot = ledger.pick('chest', { bandMin: 0.25, minOffPath: 1, minSeparation: 2, minDistFromStart: 3 });
      if (!spot) break;
      const r = spot.r, c = spot.c;
      chestUsed.add(`${r},${c}`);
      usedCells.add(`${r},${c}`);
      spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage1-f1-chest-${r}-${c}`);
      chestSpawned++;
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
        spawnCorridorEntrance(cellToWorldX(c), cellToWorldZ(r), 1);
        break;
      }
    }

    // 2026/11/09 追加: 迷宮内モンスター会話イベント
    if (typeof spawnStageMonsterDialogues === 'function') {
      spawnStageMonsterDialogues(1, grid, cols, rows, usedCells);
    }

    // 敵は5体(残り1体は空っぽ宝箱のチュートリアル敵で合計6体)
    let spawned = 0, guard = 0;
    while (spawned < 5 && guard < 500) {
      guard++;
      const spot = ledger.pick('enemy', { minSeparation: 2, minDistFromStart: 1 });
      if (!spot) break;
      const r = spot.r, c = spot.c;
      usedCells.add(`${r},${c}`);
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), [0, 2]);
      spawned++;
    }

    scatterMazeDecorations(grid, cols, rows,
      () => Math.random() < 0.55
        ? ((typeof window.buildCupcakeProp === 'function') ? window.buildCupcakeProp() : new THREE.Group())
        : ((typeof window.buildCandyCaneProp === 'function') ? window.buildCandyCaneProp() : new THREE.Group()),
      { density: 0.3, excludeCells: [{ r: 0, c: 0 }, ...spongeBlockedCells] });

    const scene = window.scene;
    {
      let rockPlaced = 0, rockGuard = 0;
      while (rockPlaced < 10 && rockGuard < 300) {
        rockGuard++;
        const r = Math.floor(Math.random() * rows);
        const c = Math.floor(Math.random() * cols);
        if (spongeBlocked.has(`${r},${c}`)) continue;
        if (!ledger.walkable(r, c) || ledger.isClaimed(r, c)) continue;
        if (typeof window.makeRock === 'function') {
          const rock = window.makeRock(
            cellToWorldX(c) + decorJitterAxis(grid, r, c, 'x', 1.5, 1.05),
            cellToWorldZ(r) + decorJitterAxis(grid, r, c, 'z', 1.5, 1.05)
          );
          rock.scale.setScalar(0.6);
          if (scene) scene.add(rock);
          stageDecorations.push(rock);
        }
        ledger.claim(r, c, 'decor');
        rockPlaced++;
      }
    }

    {
      let torchPlaced = 0, torchGuard = 0;
      while (torchPlaced < 9 && torchGuard < 300) {
        torchGuard++;
        const r = Math.floor(Math.random() * rows);
        const c = Math.floor(Math.random() * cols);
        if (spongeBlocked.has(`${r},${c}`)) continue;
        if (!ledger.walkable(r, c) || ledger.isClaimed(r, c)) continue;
        spawnTorch(
          cellToWorldX(c) + decorJitterAxis(grid, r, c, 'x', 1.6, 0.2),
          cellToWorldZ(r) + decorJitterAxis(grid, r, c, 'z', 1.6, 0.2)
        );
        ledger.claim(r, c, 'decor');
        torchPlaced++;
      }
    }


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
  setStage1Guide('2かい：いやしのいずみで回復して 奥のボスの間を目指そう');

  const bgmPaths = window.BGM_PATHS || {};
  if (typeof window.playBgm === 'function') window.playBgm(bgmPaths.stage1);
  withSeededRandom(STAGE1_F2_SEED, () => {
    clearStageObjects();
    applyStageMazeSize(1, 2);

    const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 15;
    const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 15;
    const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;
    const wallThick = typeof window.WALL_THICKNESS === 'number' ? window.WALL_THICKNESS : 0.5;

    // 2026/12/02 変更: グリッド生成と resetExploration() を setupMazeFloor() の
    // 前に回した(1かいと同じ理由。ランダムイベントの置き場所が今の階のグリッドを見るため)。
    // 2026/12/09 追加(迷宮再設計 Phase 1・改変1): 内側ドアは2回目以降の入場で東へ90度ずれ、以後固定
    const stage1Flags = (window as any).storyFlags;
    const doorShifted = !!(stage1Flags && stage1Flags.stage1F2DoorShifted);
    stage1F2DoorShifted = doorShifted;
    const grid     = generateCakeMaze(cols, rows, doorShifted ? 'E' : 'N');
    if (stage1Flags && !doorShifted) stage1Flags.stage1F2DoorShifted = true;
    // ボスの間は中心で固定する(東ドアのときは最遠セルが中心でなくなるため)
    const bossCell = { r: CAKE_CENTER_R, c: CAKE_CENTER_C };
    const innerDoorCell = doorShifted ? { r: 4, c: 5 } : { r: CAKE_DOOR_INNER.r, c: CAKE_DOOR_INNER.c };
    // 改変3: ボス前の静かな間(内側ドアの手前の回復スポット)
    const healCell = doorShifted ? { r: 3, c: 6 } : { r: 2, c: 3 };
    // 改変2: 近道のスイッチ(中のリング西側。中心側からだけ開く)
    const shortcutSwitchCell = { r: 4, c: 2 };
    // 2026/12/02: 固定宝箱はドアのセルに置かない。ドアのセルは中心への唯一の入口で、
    // 2番目に遠いセルは必ずドアのセルになるため。ボスとドアを除いた中で一番遠いセル
    // (中のリングの北側(2,4))を使う。
    // 2026/12/09 変更: 近道の通路・回復スポット・スイッチのセルも除く。
    // 近道は扉が閉まっている間は通れないので、距離計算では近道の辺を閉じた
    // グリッドを使う(開いたままだと中心までの距離が短くなり、配置の距離帯が崩れる)。
    const ledgerGrid: MazeCell[][] = grid.map(row => row.map(cell => ({
      visited: cell.visited,
      walls: { N: cell.walls.N, S: cell.walls.S, E: cell.walls.E, W: cell.walls.W },
    })));
    ledgerGrid[4]![1]!.walls.E = true;
    ledgerGrid[4]![2]!.walls.W = true;
    ledgerGrid[4]![3]!.walls.E = true;
    ledgerGrid[4]![4]!.walls.W = true;
    const distForChest = bfsDistances(ledgerGrid, cols, rows, 0, 0);
    let deepCell = { r: 0, c: 0, d: -1 };
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (r === bossCell.r && c === bossCell.c) continue;
        if (r === CAKE_DOOR_OUTER.r && c === CAKE_DOOR_OUTER.c) continue;
        if (r === innerDoorCell.r && c === innerDoorCell.c) continue;
        if (r === 4 && (c === 1 || c === 3)) continue;
        if (r === healCell.r && c === healCell.c) continue;
        if (r === shortcutSwitchCell.r && c === shortcutSwitchCell.c) continue;
        if (distForChest[r]![c]! > deepCell.d) deepCell = { r, c, d: distForChest[r]![c]! };
      }
    }
    const cakeBlocked = cakeUnwalkableKeys(grid, cols, rows);
    const cakeBlockedCells = [...cakeBlocked].map(k => {
      const parts = k.split(',');
      return { r: Number(parts[0]), c: Number(parts[1]) };
    });
    resetExploration(grid, 'ステージ1 （2かい）', 0, 0, [bossCell, deepCell]);
    const ledger = beginMazePlacement(ledgerGrid, cols, rows, bossCell, cakeBlocked);
    ledger.claimFixed(deepCell.r, deepCell.c, 'chest-fixed');
    ledger.claimFixed(healCell.r, healCell.c, 'heal');
    ledger.claimFixed(shortcutSwitchCell.r, shortcutSwitchCell.c, 'gimmick');
    ledger.claimFixed(4, 1, 'reserved');
    ledger.claimFixed(4, 3, 'reserved');

    setupMazeFloor();
    setDungeonAtmosphere();

    wallMat.color.setHex(0x8a5a3c);
    mazeFloorMat.color.setHex(0x5a3a24);


    buildMazeWallsFromGrid(grid, cols, rows);

    // 改変2: 近道の扉(取り外し壁2枚。中のリングのスイッチで開く)
    const shortcutGateA = addRemovableWallSegment(cellToWorldX(2) - cellConst / 2, cellToWorldZ(4), wallThick, cellConst);
    const shortcutGateB = addRemovableWallSegment(cellToWorldX(4) - cellConst / 2, cellToWorldZ(4), wallThick, cellConst);
    registerSwitchGate(shortcutGateA, 'stage1-f2-shortcut', 1);
    registerSwitchGate(shortcutGateB, 'stage1-f2-shortcut', 1);
    spawnSwitchButton(cellToWorldX(shortcutSwitchCell.c), cellToWorldZ(shortcutSwitchCell.r), 'stage1-f2-shortcut', 'stage1-f2-shortcut-switch', 0x8a5a3c);

    // 改変3: ボス前の静かな間の回復スポット
    spawnHealSpot(cellToWorldX(healCell.c), cellToWorldZ(healCell.r));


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

    const usedCells = new Set<string>([...cakeBlocked, `0,0`, `${bossCell.r},${bossCell.c}`, `${deepCell.r},${deepCell.c}`,
      `${healCell.r},${healCell.c}`, `${shortcutSwitchCell.r},${shortcutSwitchCell.c}`, '4,1', '4,3']);
    const chestUsed = new Set<string>([...cakeBlocked, `0,0`, `${bossCell.r},${bossCell.c}`, `${deepCell.r},${deepCell.c}`,
      `${healCell.r},${healCell.c}`, `${shortcutSwitchCell.r},${shortcutSwitchCell.c}`, '4,1', '4,3']);

    spawnBossGate(cellToWorldX(bossCell.c), cellToWorldZ(bossCell.r));
    spawnChest(cellToWorldX(deepCell.c), cellToWorldZ(deepCell.r), false, 'stage1-f2-fixed-chest');

    {
      let chestGuard = 0;
      while (chestGuard < 500) {
        chestGuard++;
        const spot = ledger.pick('chest', { bandMin: 0.25, minOffPath: 1, minSeparation: 2, minDistFromStart: 3 });
        if (!spot) break;
        const r = spot.r, c = spot.c;
        chestUsed.add(`${r},${c}`);
        usedCells.add(`${r},${c}`);
        spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage1-f2-chest-${r}-${c}`);
        break;
      }

    let spawned = 0, guard = 0;
    while (spawned < 8 && guard < 500) {
      guard++;
      const spot = ledger.pick('enemy', { minSeparation: 2, minDistFromStart: 1 });
      if (!spot) break;
      const r = spot.r, c = spot.c;
      usedCells.add(`${r},${c}`);
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), [0, 2, 4]);
      spawned++;
    }
    }


    scatterMazeDecorations(grid, cols, rows,
      () => Math.random() < 0.55
        ? ((typeof window.buildCupcakeProp === 'function') ? window.buildCupcakeProp() : new THREE.Group())
        : ((typeof window.buildCandyCaneProp === 'function') ? window.buildCandyCaneProp() : new THREE.Group()),
      { density: 0.3, excludeCells: [{ r: 0, c: 0 }, ...cakeBlockedCells] });

    const scene = window.scene;
    {
      let rockPlaced = 0, rockGuard = 0;
      while (rockPlaced < 10 && rockGuard < 300) {
        rockGuard++;
        const r = Math.floor(Math.random() * rows);
        const c = Math.floor(Math.random() * cols);
        if (cakeBlocked.has(`${r},${c}`)) continue;
        if (!ledger.walkable(r, c) || ledger.isClaimed(r, c)) continue;
        if (typeof window.makeRock === 'function') {
          const rock = window.makeRock(
            cellToWorldX(c) + decorJitterAxis(grid, r, c, 'x', 1.5, 1.05),
            cellToWorldZ(r) + decorJitterAxis(grid, r, c, 'z', 1.5, 1.05)
          );
          rock.scale.setScalar(0.6);
          if (scene) scene.add(rock);
          stageDecorations.push(rock);
        }
        ledger.claim(r, c, 'decor');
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
        if (!ledger.walkable(r, c) || ledger.isClaimed(r, c)) continue;
        spawnTorch(
          cellToWorldX(c) + decorJitterAxis(grid, r, c, 'x', 1.6, 0.2),
          cellToWorldZ(r) + decorJitterAxis(grid, r, c, 'z', 1.6, 0.2)
        );
        ledger.claim(r, c, 'decor');
        torchPlaced++;
      }
    }
  });

  if (typeof window.showDialogueOnce === 'function' && typeof window.STORY !== 'undefined' && window.STORY.stage1FloorTwoSmell) {
    if (typeof window.scopedStoryTimeout === 'function') {
      // 2026/12/11 削除(ユーザー決定): ドアずれの気づき会話は伏線系として外した。ずれ自体は残る。
      window.scopedStoryTimeout(() => window.showDialogueOnce('seenStage1FloorTwoSmell', window.STORY.stage1FloorTwoSmell), 400);
    }
  }
}
window.setupStage1Floor2 = setupStage1Floor2;
