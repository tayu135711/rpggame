/* =========================================================
   maze-stage6.js — ステージ6: 魚介のしま
   (2026/08/04 新規追加)
   依存: maze-render.js, maze-generate.js
   テーマ: お寿司・海の幸。1階の入り口に「釣りゲート」を設置し、
   つりざお・えさで魚を釣らないと先に進めない関門にしている(仕様書6シートNo.12)。

   2026/12/09 迷宮再設計 Phase 3:
   - 1階: 渓谷15x7(現行維持)+潮の満ち引き(90秒周期)+回転寿司のベルト。
     干潮で潮だまりの小部屋、満潮で近道の橋。ベルトは近道と宝箱用で、
     本線はベルトに乗らなくても・潮のどちらの状態でも到達できる。
   - 2階: 回転寿司の迷宮(円形)。中央がボスの間(厨房)、円形ベルトの
     外側に席(部屋)7つ。金の皿が厨房の前に来たときだけ門が開く。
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
   潮の満ち引き (2026/12/09 Phase 3 で90秒周期に変更)。
   満潮45秒/干潮45秒。切り替わり5秒前に音とトーストで知らせる。
   - 干潮: 潮だまりの小部屋(金箱 stage6-tide-niche-chest)への扉が開く。
     釣りで開く釣りゲートとは別条件で、二重条件にはしない
     (小部屋へは釣りゲート通過後に潮の近道で入る)。
   - 満潮: 近道の橋(セル(3,5))が使える。
   - 潮のセル(小部屋の中/橋の上)に立ったまま潮が切り替わったら、
     ダメージなしで岸へ押し戻す。
   本線(入口→階段)はどちらの潮でも通れる。
--------------------------------------------------------- */
const STAGE6_TIDE_HALF_MS = 45000; // 満潮・干潮それぞれ45秒(周期90秒)
const STAGE6_TIDE_WARN_MS = 5000;  // 切り替わり5秒前に知らせる
/** 干潮小部屋の中心は開始セルから2セル先(隣セルのさらに奥のセル中心)。
 *  2026/12/14 修正(最終全点検): 旧1.5セル先では小部屋の中心が
 *  隣セルの奥のグリッド壁の真上に来て、金箱が壁に埋まっていた。 */
const STAGE6_TIDE_NICHE_OFFSET_CELLS = 2;

/**
 * 干潮小部屋の扉になるグリッド壁の辺キー (純粋関数)。
 * 開始セル(0,0)から tideDir 方向の隣セルの、さらに奥の辺。
 * 隣がグリッド外(N/W)なら奥の辺はグリッド壁ではないので null
 * (その場合は取り外し壁を別に置く)。
 */
function stage6TideDoorEdgeKey(dirKey: string): string | null {
  if (dirKey === 'E') return 'V:0:2';
  if (dirKey === 'S') return 'H:2:0';
  return null;
}
if (typeof window !== 'undefined') (window as any).stage6TideDoorEdgeKey = stage6TideDoorEdgeKey;
let stage6TideElapsedMs: number      = 0; // 潮時計は dt 積算(会話・戦闘・メニュー中は進めない)
let stage6TideHighApplied: boolean   = true; // true=満潮(橋が使える) false=干潮(小部屋が開く)
let stage6TideWarnedHalf: number     = -1;
let stage6TideWallHandle: any        = null;
let stage6TideNicheActive: boolean   = false;
let stage6TideBadgeState: number     = -1; // -1:未表示 0:満潮 1:干潮
let stage6TideWallX: number | null   = null;
let stage6TideWallZ: number | null   = null;
let stage6TideWallW: number          = 0;
let stage6TideWallD: number          = 0;
/** 潮だまり小部屋の内側の矩形と岸(押し戻し用)。setupStage6Floor1 で決まる */
let stage6TideNicheRect: { minX: number; maxX: number; minZ: number; maxZ: number } | null = null;
let stage6TideNicheShore: { x: number; z: number } | null = null;
/** 近道の橋の取り外し壁(2枚)と橋の見た目 */
let stage6TideBridgeHandles: any[] = [];
let stage6TideBridgeMesh: any = null;
/** 潮の見た目の部品(2026/12/10 読み取りやすさの改善) */
let stage6TideDoorPanel: any = null;      // 満潮(小部屋が閉まっているとき)の水のパネル
let stage6TidePathGroup: any = null;      // 干潮(開いているとき)の砂色の道筋・目印・小部屋の床
let stage6TideBridgePanels: any[] = [];   // 干潮(橋が使えないとき)の橋の両端の水のパネル
let stage6TidePulseMeshes: any[] = [];    // 切り替わり5秒前に脈動させる部品
let stage6TideBadgeSecond: number = -1;   // バッジの残り秒数の表示済み値
let stage6TideVisualBlend: number = 1;    // 見た目の寄せ具合(1=満潮の姿/0=干潮の姿。判定は即時)
let stage6TideWarnBlend: number = 0;      // 警告脈動の寄せ具合(0=なし/1=全開。切替時刻は即時)
/** 漂流瓶(満潮のたびに流れ着くことがある。1入場1回まで) */
let stage6BottleSpawned: boolean = false;
let stage6Bottle: { mesh: any; x: number; z: number; hintUntil: number; appearT?: number } | null = null;
let stage6BottleInteractUntil: number = 0;

/** 潮の状態を経過時間から決める (純粋関数)。入場直後は満潮から始まる */
function stage6TideStateAt(elapsedMs: number): { high: boolean; msToSwitch: number; warn: boolean; halfIndex: number } {
  const cycle = STAGE6_TIDE_HALF_MS * 2;
  const pos = ((elapsedMs % cycle) + cycle) % cycle;
  const high = pos < STAGE6_TIDE_HALF_MS;
  const msToSwitch = high ? STAGE6_TIDE_HALF_MS - pos : cycle - pos;
  return { high, msToSwitch, warn: msToSwitch <= STAGE6_TIDE_WARN_MS, halfIndex: Math.floor(elapsedMs / STAGE6_TIDE_HALF_MS) };
}
if (typeof window !== 'undefined') (window as any).stage6TideStateAt = stage6TideStateAt;

/** 潮バッジの文言(残り秒数つき) (純粋関数) */
function stage6TideBadgeText(high: boolean, msToSwitch: number): string {
  const sec = Math.max(0, Math.ceil(msToSwitch / 1000));
  return high ? `満潮 （橋が使える） あと${sec}秒` : `干潮 （道が開いている） あと${sec}秒`;
}
if (typeof window !== 'undefined') (window as any).stage6TideBadgeText = stage6TideBadgeText;

/**
 * ベルトのセルの並びから「セル→ベルトが運ぶ向き」の表を作る (純粋関数)。
 * 向きはそのセルから次のセルへの向き。チョコの川と逆向きに重なる
 * 配置を避けるために使う(向きが同じ重なりは可)。
 */
function stage6BeltDirMap(cells: Array<{ r: number; c: number }>): Map<string, { dx: number; dz: number } | null> {
  const map = new Map<string, { dx: number; dz: number } | null>();
  for (let i = 0; i < cells.length; i++) {
    const a = cells[i]!;
    const b = cells[(i + 1) % cells.length]!;
    map.set(`${a.r},${a.c}`, { dx: Math.sign(b.c - a.c), dz: Math.sign(b.r - a.r) });
  }
  return map;
}
if (typeof window !== 'undefined') (window as any).stage6BeltDirMap = stage6BeltDirMap;

/** ベルトの筋の位置(区間内の循環位置) (純粋関数)。
 *  phase は進んだ距離。dirSign が実際の押し流しの向きと一致するため、
 *  筋は押し流される向きへ動く。戻り値は区間中心からのずれ(-len/2〜len/2)。 */
function stage6BeltStripeOffset(base: number, phase: number, dirSign: number, len: number): number {
  if (len <= 0) return 0;
  // phase は向き込みで積算した距離。dirSign を掛け直すと反転の瞬間に筋が鏡像位置へ跳ぶ。
  const raw = base + phase;
  return ((((raw % len) + len) % len) + len / 2) % len - len / 2 + 0;
}
if (typeof window !== 'undefined') (window as any).stage6BeltStripeOffset = stage6BeltStripeOffset;

/**
 * 金の皿の門の発光の強さ (純粋関数)。皿が門に近いほど強く光る。
 * 2026/12/16 修正(モーション点検ループ55): 距離に対して線形
 * だったため、窓の境界(dist=3.2)と遠端(dist=10)で発光の
 * 変化速度が 0↔-0.125/単位距離 と跳んでいた。表示だけ包絡化
 * する(両端値1.2/0.35・中間値0.775・門の開閉判定は不変)。
 */
function stage6GoldGateGlow(dist: number): number {
  if (dist <= STAGE6_GOLD_GATE_WINDOW) return 1.2;
  if (dist >= 10) return 0.35;
  const t = (dist - STAGE6_GOLD_GATE_WINDOW) / (10 - STAGE6_GOLD_GATE_WINDOW);
  const eased = t * t * (3 - 2 * t);
  return 1.2 - eased * (1.2 - 0.35);
}
if (typeof window !== 'undefined') (window as any).stage6GoldGateGlow = stage6GoldGateGlow;

/**
 * 潮のセルに立っているときの押し戻し先を決める (純粋関数)。
 * bridgeRect は橋セルの矩形、nicheRect は小部屋の内側の矩形。
 * 橋の上なら近い方の岸(北岸/南岸)、小部屋の中なら岸の点へ戻す。
 * どちらにもいなければ null。
 */
function stage6TidePushTarget(
  px: number, pz: number,
  bridgeRect: { minX: number; maxX: number; minZ: number; maxZ: number } | null,
  bridgeNorthShore: { x: number; z: number } | null,
  bridgeSouthShore: { x: number; z: number } | null,
  nicheRect: { minX: number; maxX: number; minZ: number; maxZ: number } | null,
  nicheShore: { x: number; z: number } | null
): { x: number; z: number } | null {
  if (bridgeRect && px >= bridgeRect.minX && px <= bridgeRect.maxX && pz >= bridgeRect.minZ && pz <= bridgeRect.maxZ) {
    if (!bridgeNorthShore || !bridgeSouthShore) return bridgeNorthShore || bridgeSouthShore;
    const dn = Math.hypot(px - bridgeNorthShore.x, pz - bridgeNorthShore.z);
    const ds = Math.hypot(px - bridgeSouthShore.x, pz - bridgeSouthShore.z);
    return dn <= ds ? bridgeNorthShore : bridgeSouthShore;
  }
  if (nicheRect && px >= nicheRect.minX && px <= nicheRect.maxX && pz >= nicheRect.minZ && pz <= nicheRect.maxZ) {
    return nicheShore;
  }
  return null;
}
if (typeof window !== 'undefined') (window as any).stage6TidePushTarget = stage6TidePushTarget;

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
  // 時間帯のライティングは weather-time.ts 側の経路で効いている。
  // (旧 window.applyFieldMood 呼び出しは定義が無く無動作だったため 2026/12/04 判断バッチで削除)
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
    spawnVillagerNPC(-3, -1, () => window.getVillageDialogueLines(6), '港のおかみさん'); // 周DG: 話しかけた時点のクリア状態で出す(セーブ置き換え境界)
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

   2026/12/09 Phase 3 の追加:
   - 貝の横穴と本線南側をつなぐ (5,2)-(5,3)。ベルトの周回と
     チョコの川の戻りループが成立するようになる。
   - 潮の近道の橋のセル (3,5)。満潮のときだけ取り外し壁が外れて
     (2,5) と (4,5) を結ぶ。台帳の距離計算では橋を閉じた版を使う。
   ========================================================= */

/** 渓谷のサイズ(15x7)。STAGE_MAZE_SIZES の 6 と同じ。 */
const SEAFOOD_VALLEY_COLS = 15;
const SEAFOOD_VALLEY_ROWS = 7;
/** 川の列(北から南へ流れる)。橋は(2,6)・(4,6)・(6,6)の3か所。 */
const SEAFOOD_RIVER_C = 6;
/** 潮の近道の橋のセル(満潮のときだけ渡れる) */
const STAGE6_TIDE_BRIDGE_CELL = { r: 3, c: 5 };
/** 貝殻の模様の隠しが出る水面のセル(川の列・橋(6,6)の北) */
const STAGE6_SHELL_WATER_CELL = { r: 5, c: 6 };
/** 岩の横穴の宝箱セル(ベルトの宝箱の枝の行き先) */
const STAGE6_F1_BRANCH_CHEST_CELL = { r: 4, c: 11 };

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

  // 2026/12/09 Phase 3: 貝の横穴と本線南側をつなぐ。回転寿司のベルトが
  // 周回できるようになり、チョコの川の下流端から入口へ戻るループも成立する。
  openBetween(5, 2, 5, 3);
  // 2026/12/09 Phase 3: 潮の近道の橋のセル(3,5)。グリッド上は開けておき、
  // 干潮の間は取り外し壁2枚で塞ぐ(満潮で橋が使える)。本線は橋なしでも通れる。
  openBetween(2, 5, 3, 5);
  openBetween(3, 5, 4, 5);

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
  // 2026/12/09 Phase 3: 潮の橋のセルの下にも水面を出す(橋の下用の低い水面)
  window.spawnMazeWaterSurface(
    cellToWorldX(STAGE6_TIDE_BRIDGE_CELL.c), cellToWorldZ(STAGE6_TIDE_BRIDGE_CELL.r), cellConst,
    true, 3.3
  );
}

/* =========================================================
   回転寿司のベルト (2026/12/09 Phase 3)
   決まった経路(セルの並び)を周回し、乗ると運ばれる。
   ベルト上では逆向きに歩けない(チョコの川の上流成分の打ち消しを
   流用する)。乗る・降りるは足元の判定で自動(ベルトの帯の中に
   入る/出るだけ)。降り損ねても周回して戻るので詰まない。
   ベルトの帯は経路の中心線から左右1.05までで、帯の外(壁際)は
   歩いて通れる。本線はベルトに乗らなくても到達できる。
   ========================================================= */
const STAGE6_BELT_SPEED = 3.0;      // 運ばれる速さ(歩き4.8より遅い)
const STAGE6_BELT_HALF_WIDTH = 1.05; // ベルトの帯の半分の幅
/** 1階ベルトの周回経路(本線の蛇行+貝の横穴の西列で閉じる輪) */
const STAGE6_F1_BELT_CELLS: Array<{ r: number; c: number }> = [
  { r: 2, c: 1 }, { r: 2, c: 2 }, { r: 2, c: 3 }, { r: 2, c: 4 }, { r: 2, c: 5 }, { r: 2, c: 6 }, { r: 2, c: 7 }, { r: 2, c: 8 },
  { r: 3, c: 8 }, { r: 4, c: 8 },
  { r: 4, c: 7 }, { r: 4, c: 6 }, { r: 4, c: 5 }, { r: 4, c: 4 }, { r: 4, c: 3 },
  { r: 5, c: 3 }, { r: 5, c: 2 }, { r: 5, c: 1 }, { r: 4, c: 1 }, { r: 3, c: 1 },
];
/** 1階ベルトの降り口(近道=潮の橋 / 宝箱の枝=横穴 / 隠し=南の川沿い) */
const STAGE6_F1_BELT_EXITS: Array<{ r: number; c: number; kind: 'shortcut' | 'chest' | 'hidden' }> = [
  { r: 2, c: 5, kind: 'shortcut' },
  { r: 4, c: 8, kind: 'chest' },
  { r: 5, c: 3, kind: 'hidden' },
];

interface Stage6BeltLoop {
  points: Array<{ x: number; z: number }>;
  segLens: number[];
  segStarts: number[];
  total: number;
}

/** セルの並び(中心の列)からベルトの周回経路を作る (純粋関数) */
function stage6BuildBeltLoop(points: Array<{ x: number; z: number }>): Stage6BeltLoop {
  const segLens: number[] = [];
  const segStarts: number[] = [];
  let total = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!;
    const b = points[(i + 1) % points.length]!;
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    segLens.push(len);
    segStarts.push(total);
    total += len;
  }
  return { points, segLens, segStarts, total };
}
if (typeof window !== 'undefined') (window as any).stage6BuildBeltLoop = stage6BuildBeltLoop;

/** 周回経路の距離 s の位置と向き(単位ベクトル)を返す (純粋関数) */
function stage6BeltPointAt(loop: Stage6BeltLoop, s: number): { x: number; z: number; dx: number; dz: number } {
  const total = loop.total > 0 ? loop.total : 1;
  let d = ((s % total) + total) % total;
  let i = 0;
  while (i < loop.segLens.length - 1 && d >= loop.segStarts[i]! + loop.segLens[i]!) i++;
  const a = loop.points[i]!;
  const b = loop.points[(i + 1) % loop.points.length]!;
  const len = loop.segLens[i]! > 0 ? loop.segLens[i]! : 1;
  const t = Math.min(1, Math.max(0, (d - loop.segStarts[i]!) / len));
  return {
    x: a.x + (b.x - a.x) * t,
    z: a.z + (b.z - a.z) * t,
    dx: (b.x - a.x) / len,
    dz: (b.z - a.z) / len,
  };
}
if (typeof window !== 'undefined') (window as any).stage6BeltPointAt = stage6BeltPointAt;

/** 座標からベルト経路への最寄り点(距離・周回距離・向き)を返す (純粋関数) */
function stage6BeltNearest(loop: Stage6BeltLoop, px: number, pz: number): { dist: number; s: number; dx: number; dz: number } {
  let best = { dist: Number.POSITIVE_INFINITY, s: 0, dx: 1, dz: 0 };
  for (let i = 0; i < loop.points.length; i++) {
    const a = loop.points[i]!;
    const b = loop.points[(i + 1) % loop.points.length]!;
    const vx = b.x - a.x, vz = b.z - a.z;
    const len2 = vx * vx + vz * vz;
    const t = len2 > 0 ? Math.min(1, Math.max(0, ((px - a.x) * vx + (pz - a.z) * vz) / len2)) : 0;
    const qx = a.x + vx * t, qz = a.z + vz * t;
    const dist = Math.hypot(px - qx, pz - qz);
    if (dist < best.dist) {
      const len = Math.sqrt(len2) > 0 ? Math.sqrt(len2) : 1;
      best = { dist, s: loop.segStarts[i]! + len * t, dx: vx / len, dz: vz / len };
    }
  }
  return best;
}
if (typeof window !== 'undefined') (window as any).stage6BeltNearest = stage6BeltNearest;

/**
 * ベルトの帯の中にいるかと、運ばれる向きを返す (純粋関数)。
 * dirSign はベルトの回る向き(+1=経路の並び順 / -1=逆)。
 * 帯の外では null(歩いて通れる)。
 */
function stage6BeltDriftAt(loop: Stage6BeltLoop | null, px: number, pz: number, dirSign: number): { dx: number; dz: number } | null {
  if (!loop) return null;
  const near = stage6BeltNearest(loop, px, pz);
  if (near.dist > STAGE6_BELT_HALF_WIDTH) return null;
  return { dx: near.dx * dirSign, dz: near.dz * dirSign };
}
if (typeof window !== 'undefined') (window as any).stage6BeltDriftAt = stage6BeltDriftAt;

/** 周回距離の円環距離 (純粋関数) */
function stage6BeltCircDist(a: number, b: number, total: number): number {
  const d = Math.abs(a - b) % total;
  return Math.min(d, total - d);
}
if (typeof window !== 'undefined') (window as any).stage6BeltCircDist = stage6BeltCircDist;

/* ---------------------------------------------------------
   2階のベルトの向きの反転と金の皿の門 (純粋関数)
   --------------------------------------------------------- */
const STAGE6_BELT_REVERSE_MS = 60000; // 60秒ごとにベルトの向きが逆になる
const STAGE6_BELT_REVERSE_WARN_MS = 5000;
const STAGE6_GOLD_GATE_WINDOW = 3.2;  // 金の皿が門の前±3.2にいる間、門が開く
const STAGE6_GOLD_GATE_GRACE_MS = 2000; // 皿が過ぎても2秒は開いたままにする
// 金の皿の初期位置は門の26手前。反転の折り返し点で待ち時間が伸びないよう
// 周期の両端の待ちが釣り合う位置に置く(閉まっている最長は約19秒)。
const STAGE6_GOLD_PLATE_LEAD = 26;

/** ベルトの向きを経過時間から決める (純粋関数)。+1=経路順 / -1=逆 */
function stage6BeltDirectionAt(elapsedMs: number): { dirSign: 1 | -1; msToFlip: number; warn: boolean; flipIndex: number } {
  const flipIndex = Math.floor(elapsedMs / STAGE6_BELT_REVERSE_MS);
  const dirSign: 1 | -1 = flipIndex % 2 === 0 ? 1 : -1;
  const msToFlip = STAGE6_BELT_REVERSE_MS - (elapsedMs % STAGE6_BELT_REVERSE_MS);
  return { dirSign, msToFlip, warn: msToFlip <= STAGE6_BELT_REVERSE_WARN_MS, flipIndex };
}
if (typeof window !== 'undefined') (window as any).stage6BeltDirectionAt = stage6BeltDirectionAt;

/**
 * 反転を繰り返すベルトの上で、皿の周回距離がどう動くか (純粋関数)。
 * 向きが60秒ごとに逆になるため、皿は「行って戻る」動きを繰り返す。
 * 1周期(60秒)で進む距離は 速さ×60秒 = 180 で、2階の周回(64)より
 * 長いので、皿は必ず門の前を通る(詰まない)。
 */
function stage6BeltPlateSAt(elapsedMs: number, startS: number, speed: number, total: number): number {
  const t = elapsedMs / 1000;
  const periodSec = STAGE6_BELT_REVERSE_MS / 1000;
  const k = Math.floor(t / periodSec);
  const rem = t - k * periodSec;
  const integral = k % 2 === 0 ? rem : periodSec - rem;
  const s = startS + speed * integral;
  return ((s % total) + total) % total;
}
if (typeof window !== 'undefined') (window as any).stage6BeltPlateSAt = stage6BeltPlateSAt;

/** 金の皿が門の前の窓に入っているか (純粋関数) */
function stage6GoldPlateInWindow(plateS: number, gateS: number, total: number): boolean {
  return stage6BeltCircDist(plateS, gateS, total) <= STAGE6_GOLD_GATE_WINDOW;
}
if (typeof window !== 'undefined') (window as any).stage6GoldPlateInWindow = stage6GoldPlateInWindow;

/* ---------------------------------------------------------
   ベルトの実行時状態
   --------------------------------------------------------- */
interface Stage6Plate {
  kind: 'enemy' | 'ingredient' | 'sushi' | 'gold' | 'chest';
  s: number;
  mesh: any;
  foodMesh: any | null;
  enemy: any | null;
  taken: boolean;
  foodExit01?: number; // 食材の取得包絡の進行(見た目だけ)
}
/** 食材の取得包絡の長さと縮み具合(t 0..1 で 1→0、両端で速度0) */
const STAGE6_PLATE_FOOD_EXIT_SEC = 0.4;
function stage6PlateFoodExitScale01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  const eased = c * c * (3 - 2 * c);
  return 1 - eased;
}
let stage6BeltActive: boolean = false;
let stage6BeltLoop: Stage6BeltLoop | null = null;
let stage6BeltStartAt: number = 0;
let stage6BeltElapsedMs: number = 0; // 反転時計は dt 積算(会話・戦闘・メニュー中は進めない)
let stage6BeltDirSign: 1 | -1 = 1;
let stage6BeltWarnedFlip: number = -1;
let stage6BeltGuideShown: boolean = false;
/** ベルトの筋(向きが分かるよう押し流しの向きへ動かす) */
let stage6BeltStripes: Array<{ mesh: any; len: number; base: number }> = [];
let stage6BeltStripePhase: number = 0;
let stage6Plates: Stage6Plate[] = [];
let stage6GoldGateS: number = 0;
let stage6GoldGateHandle: any = null;
let stage6GoldGatePanel: any = null;
let stage6GoldGateOpen: boolean = false;
let stage6GoldGatePanelT: number = 1; // 門板の見た目(1=閉じて見える/0=沈んで開く)。判定は即時
let stage6GoldGateLastInWindowAt: number = -100000;
let stage6ChestPlateChest: any = null;
let stage6Waterfall: { x: number; z: number; frontX: number; frontZ: number; landingX: number; landingZ: number; mesh: any; hintUntil: number; soundUntil: number } | null = null;
let stage6BeltInteractUntil: number = 0;

/** main.ts の移動処理から使う: 今いる場所のベルトの向き(帯の外は null) */
function getStage6BeltDriftAt(px: number, pz: number): { dx: number; dz: number } | null {
  if (!stage6BeltActive || currentStageNo !== 6 || currentMapMode !== 'stage') return null;
  return stage6BeltDriftAt(stage6BeltLoop, px, pz, stage6BeltDirSign);
}
if (typeof window !== 'undefined') (window as any).getStage6BeltDriftAt = getStage6BeltDriftAt;

/**
 * ベルト上面の地面高さ (2026/12/16 追加・モーション点検ループ12)。
 * 帯は中心y=0.04・厚さ0.07、筋は厚さ0.09で上面は0.085。主人公と
 * 追従仲間が帯に沈んでいたため、共通接地(stairsHeightAt)へ足す。
 * 押し流しの判定・速度は getStage6BeltDriftAt のまま不変。
 */
const STAGE6_BELT_TOP_Y = 0.085;
function stage6BeltHeightAt(px: number, pz: number): number {
  return getStage6BeltDriftAt(px, pz) ? STAGE6_BELT_TOP_Y : 0;
}
if (typeof window !== 'undefined') (window as any).stage6BeltHeightAt = stage6BeltHeightAt;

/** ベルトの見た目(帯と筋)を経路に沿って敷く。
 *  筋は区間ごとに stage6BeltStripes へ控え、毎フレーム押し流しの
 *  向きへ動かして流れの向きが分かるようにする。 */
function buildStage6BeltVisual(loop: Stage6BeltLoop): void {
  const scene = window.scene;
  if (!scene) return;
  stage6BeltStripes = [];
  stage6BeltStripePhase = 0;
  const beltMat = new THREE.MeshStandardMaterial({ color: 0x3a3f4a, flatShading: true, roughness: 0.6 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0x8a93a8, flatShading: true, roughness: 0.5 });
  for (let i = 0; i < loop.points.length; i++) {
    const a = loop.points[i]!;
    const b = loop.points[(i + 1) % loop.points.length]!;
    const len = loop.segLens[i]!;
    if (len <= 0) continue;
    const seg = new THREE.Group();
    const band = new THREE.Mesh(new THREE.BoxGeometry(len + 0.35, 0.07, STAGE6_BELT_HALF_WIDTH * 2), beltMat);
    band.receiveShadow = true;
    seg.add(band);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.09, STAGE6_BELT_HALF_WIDTH * 1.5), stripeMat);
    stripe.position.x = len * 0.25;
    seg.add(stripe);
    const stripe2 = stripe.clone();
    stripe2.position.x = -len * 0.25;
    seg.add(stripe2);
    stage6BeltStripes.push({ mesh: stripe, len, base: len * 0.25 });
    stage6BeltStripes.push({ mesh: stripe2, len, base: -len * 0.25 });
    seg.position.set((a.x + b.x) / 2, 0.04, (a.z + b.z) / 2);
    seg.rotation.y = Math.atan2(-(b.z - a.z), b.x - a.x);
    scene.add(seg);
    stageDecorations.push(seg);
  }
}

/** ベルトの降り口の目印(色つきの円盤と浮かぶ玉) */
function buildStage6ExitMarker(x: number, z: number, color: number): void {
  const scene = window.scene;
  if (!scene) return;
  const g = new THREE.Group();
  const disc = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 0.55, 0.06, 12),
    new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.35, flatShading: true, roughness: 0.5 })
  );
  disc.position.y = 0.1;
  g.add(disc);
  const orb = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 8, 8),
    new THREE.MeshBasicMaterial({ color })
  );
  orb.position.y = 1.15;
  g.add(orb);
  g.position.set(x, 0, z);
  scene.add(g);
  stageDecorations.push(g);
}

/** 皿の見た目を作る(寿司・金の皿・食材) */
function buildStage6PlateVisual(kind: Stage6Plate['kind']): { mesh: any; foodMesh: any | null } {
  const g = new THREE.Group();
  const plateColor = kind === 'gold' ? 0xf6c93d : 0xf2ede2;
  const plate = new THREE.Mesh(
    new THREE.CylinderGeometry(kind === 'gold' ? 0.72 : 0.62, kind === 'gold' ? 0.55 : 0.48, 0.09, 14),
    new THREE.MeshStandardMaterial({ color: plateColor, flatShading: true, roughness: 0.35, emissive: kind === 'gold' ? 0x8a6a10 : 0x000000, emissiveIntensity: kind === 'gold' ? 0.4 : 0 })
  );
  plate.position.y = 0.06;
  plate.castShadow = true;
  g.add(plate);
  let foodMesh: any = null;
  if (kind === 'sushi' || kind === 'ingredient' || kind === 'gold') {
    foodMesh = new THREE.Group();
    const rice = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.18, 0.34),
      new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 0.6 })
    );
    rice.position.y = 0.2;
    foodMesh.add(rice);
    const topping = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.09, 0.38),
      new THREE.MeshStandardMaterial({ color: kind === 'gold' ? 0xf6c93d : 0xe85a5a, flatShading: true, roughness: 0.45 })
    );
    topping.position.y = 0.33;
    foodMesh.add(topping);
    if (kind === 'gold') {
      const crown = new THREE.Mesh(
        new THREE.ConeGeometry(0.16, 0.24, 6),
        new THREE.MeshStandardMaterial({ color: 0xffe27a, flatShading: true, roughness: 0.3, emissive: 0x8a6a10, emissiveIntensity: 0.5 })
      );
      crown.position.y = 0.5;
      foodMesh.add(crown);
    }
    g.add(foodMesh);
  }
  return { mesh: g, foodMesh };
}

/** 皿を1つベルトに乗せる。敵の皿は実物の敵を spawnEnemy で出し、位置を皿に追従させる */
function addStage6Plate(kind: Stage6Plate['kind'], startS: number): Stage6Plate | null {
  if (!stage6BeltLoop) return null;
  const scene = window.scene;
  const pos = stage6BeltPointAt(stage6BeltLoop, startS);
  const visual = buildStage6PlateVisual(kind);
  visual.mesh.position.set(pos.x, 0.08, pos.z);
  if (scene) scene.add(visual.mesh);
  stageDecorations.push(visual.mesh);
  const plate: Stage6Plate = { kind, s: startS, mesh: visual.mesh, foodMesh: visual.foodMesh, enemy: null, taken: false };
  if (kind === 'enemy') {
    const enemy = spawnEnemy(pos.x, pos.z, [18, 19, 20, 21, 22]);
    if (enemy) {
      enemy.visionRange = 0; (enemy as any).onStage6Plate = true; // 皿の上では追いかけず、すれ違いで戦闘になる
      enemy.homeX = pos.x;
      enemy.homeZ = pos.z;
      if (enemy.wanderTarget && typeof enemy.wanderTarget.set === 'function') enemy.wanderTarget.set(pos.x, 0, pos.z);
      plate.enemy = enemy;
    }
  }
  stage6Plates.push(plate);
  return plate;
}

/** ベルトでプレイヤーを運ぶ(壁・障害物・範囲外では止まる。ダメージなし) */
function applyStage6BeltDrift(player: any, drift: { dx: number; dz: number }, dt: number): void {
  let nx = player.position.x;
  let nz = player.position.z;
  const tryX = nx + drift.dx * STAGE6_BELT_SPEED * dt;
  if (!(typeof collidesWithWalls === 'function' && collidesWithWalls(tryX, nz, 0.4, nx, nz)) &&
      !(typeof checkCollision === 'function' && checkCollision(tryX, nz, 0.5, nx, nz)) &&
      !(typeof isFieldPositionAllowed === 'function' && !isFieldPositionAllowed(tryX, nz))) {
    nx = tryX;
  }
  const tryZ = nz + drift.dz * STAGE6_BELT_SPEED * dt;
  if (!(typeof collidesWithWalls === 'function' && collidesWithWalls(nx, tryZ, 0.4, nx, nz)) &&
      !(typeof checkCollision === 'function' && checkCollision(nx, tryZ, 0.5, nx, nz)) &&
      !(typeof isFieldPositionAllowed === 'function' && !isFieldPositionAllowed(nx, tryZ))) {
    nz = tryZ;
  }
  player.position.x = nx;
  player.position.z = nz;
}

/** ベルトの状態を止める(ステージ離脱・階の切り替え時) */
function stopStage6Belt(): void {
  stage6BeltActive = false;
  stage6BeltLoop = null;
  stage6Plates = [];
  stage6BeltStripes = [];
  stage6BeltStripePhase = 0;
  stage6GoldGateHandle = null;
  stage6GoldGatePanel = null;
  stage6GoldGateOpen = false;
  stage6GoldGatePanelT = 1;
  stage6ChestPlateChest = null;
  stage6Waterfall = null;
  stage6Bottle = null;
}
window.stopStage6Belt = stopStage6Belt;

/* =========================================================
   2階: 回転寿司の迷宮 (2026/12/09 Phase 3)
   円形の迷宮。中央がボスの間(厨房)、その周りを円形ベルトが回る。
   ベルトの外側に席(部屋)が7つ。席の前で降りて探索し、また乗る。
   金の皿が厨房の前に来たときだけ門が開く。
   ベルトの帯の外(席側)は歩いて通れるので、ベルトに乗らなくても
   入口から門の前まで到達できる。
   ========================================================= */
const SUSHI_COLS = 11;
const SUSHI_ROWS = 11;
const SUSHI_BOSS_CELL = { r: 5, c: 5 };
const SUSHI_GATE_RING_CELL = { r: 7, c: 5 }; // 厨房の門の前のベルトのセル
const SUSHI_HEAL_CELL = { r: 9, c: 5 };      // ボス前の静かな間(南の席)
const SUSHI_WATERFALL_CELL = { r: 9, c: 1 }; // 滝の裏の隠し(南西の席)
/** 円形ベルトのセル(時計回り) */
const SUSHI_RING_CELLS: Array<{ r: number; c: number }> = [
  { r: 3, c: 3 }, { r: 3, c: 4 }, { r: 3, c: 5 }, { r: 3, c: 6 }, { r: 3, c: 7 },
  { r: 4, c: 7 }, { r: 5, c: 7 }, { r: 6, c: 7 }, { r: 7, c: 7 },
  { r: 7, c: 6 }, { r: 7, c: 5 }, { r: 7, c: 4 }, { r: 7, c: 3 },
  { r: 6, c: 3 }, { r: 5, c: 3 }, { r: 4, c: 3 },
];
/** 席(部屋)の定義。doorRing は席の前のベルトのセル */
const SUSHI_SEATS: Array<{ name: string; r0: number; c0: number; h: number; w: number; doorRing: { r: number; c: number } }> = [
  { name: '北の席', r0: 1, c0: 5, h: 2, w: 2, doorRing: { r: 3, c: 5 } },
  { name: '北東の席', r0: 1, c0: 8, h: 2, w: 2, doorRing: { r: 3, c: 7 } },
  { name: '東の席', r0: 5, c0: 8, h: 2, w: 2, doorRing: { r: 5, c: 7 } },
  { name: '南東の席', r0: 8, c0: 8, h: 2, w: 2, doorRing: { r: 7, c: 7 } },
  { name: '南の席', r0: 8, c0: 5, h: 2, w: 2, doorRing: { r: 7, c: 5 } },
  { name: '南西の席', r0: 8, c0: 1, h: 2, w: 2, doorRing: { r: 7, c: 3 } },
  { name: '西の席', r0: 5, c0: 1, h: 2, w: 2, doorRing: { r: 5, c: 3 } },
];

function sushiUnwalkableKeys(grid: MazeCell[][], cols: number, rows: number): Set<string> {
  return seafoodUnwalkableKeys(grid, cols, rows);
}

function generateSushiMaze(cols: number, rows: number): MazeCell[][] {
  if (cols !== SUSHI_COLS || rows !== SUSHI_ROWS) return generateMaze(cols, rows);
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
  const openRoom = (r0: number, c0: number, h: number, w: number): void => {
    for (let r = r0; r < r0 + h; r++) {
      for (let c = c0; c < c0 + w; c++) {
        if (r + 1 < r0 + h) openBetween(r, c, r + 1, c);
        if (c + 1 < c0 + w) openBetween(r, c, r, c + 1);
      }
    }
  };
  const openPath = (cells: [number, number][]): void => {
    for (let i = 0; i + 1 < cells.length; i++) {
      openBetween(cells[i]![0], cells[i]![1], cells[i + 1]![0], cells[i + 1]![1]);
    }
  };

  // 中央の厨房(ボスの間) 3x3。入口は南の門だけ(金の皿の門で塞ぐ)
  openRoom(4, 4, 3, 3);
  openBetween(6, 5, 7, 5);
  // 円形ベルトの輪
  openPath(SUSHI_RING_CELLS.map(cell => [cell.r, cell.c] as [number, number]));
  openBetween(4, 3, 3, 3); // 輪を閉じる
  // 入口(北西の小部屋)から輪の北西角へ
  openRoom(0, 0, 2, 2);
  openPath([[1, 1], [1, 2], [2, 2], [2, 3], [3, 3]]);
  // トレーナーの関所になる行き止まりの小部屋(入口→厨房の距離帯40〜60%)
  openBetween(2, 3, 2, 4);
  // 席7つと、席の前(輪)への細道
  openRoom(1, 5, 2, 2); // 北の席
  openBetween(2, 5, 3, 5);
  openRoom(1, 8, 2, 2); // 北東の席
  openBetween(2, 8, 2, 7);
  openBetween(2, 7, 3, 7);
  openRoom(5, 8, 2, 2); // 東の席
  openBetween(5, 8, 5, 7);
  openRoom(8, 8, 2, 2); // 南東の席
  openBetween(8, 8, 8, 7);
  openBetween(8, 7, 7, 7);
  openRoom(8, 5, 2, 2); // 南の席(静かな間)
  openBetween(8, 5, 7, 5);
  openRoom(8, 1, 2, 2); // 南西の席(滝の裏)
  openBetween(8, 2, 8, 3);
  openBetween(8, 3, 7, 3);
  openRoom(5, 1, 2, 2); // 西の席
  openBetween(5, 2, 5, 3);

  // 席と入口を currentMazeRooms に登録する(ワープの渦の行き先に使うため)
  const rooms: MazeRoom[] = SUSHI_SEATS.map(seat => ({
    r: seat.r0, c: seat.c0, w: seat.w, h: seat.h,
    centerR: seat.r0 + Math.floor(seat.h / 2), centerC: seat.c0 + Math.floor(seat.w / 2),
  }));
  rooms.push({ r: 0, c: 0, w: 2, h: 2, centerR: 0, centerC: 0 });
  currentMazeRooms = rooms;
  if (typeof window !== 'undefined') window.currentMazeRooms = rooms;
  return grid;
}

/** 潮の橋の見た目(満潮のときだけ出る浮き橋)。
 *  縁に水色の縁取りと両端の目印を付け、渡れる場所だと分かる形にする。 */
function buildStage6TideBridge(): any {
  const g = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x8a5a2e, flatShading: true, roughness: 0.85 });
  const deck = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.12, 4.4), woodMat);
  deck.position.y = 0.1;
  deck.receiveShadow = true;
  g.add(deck);
  for (const dx of [-1.55, 1.55]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.3, 4.4), woodMat);
    rail.position.set(dx, 0.3, 0);
    g.add(rail);
  }
  // 水色の縁取り(橋の両縁。潮の水の色で「潮で渡れる場所」を示す)
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x3ac0e0, emissive: 0x1a5a70, emissiveIntensity: 0.5, flatShading: true, roughness: 0.4 });
  for (const dx of [-1.72, 1.72]) {
    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 4.5), trimMat);
    trim.position.set(dx, 0.14, 0);
    g.add(trim);
  }
  // 両端の目印(円盤と浮かぶ玉。ベルトの降り口と同じ方式)
  for (const dz of [-2.05, 2.05]) {
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.5, 0.5, 0.06, 12),
      new THREE.MeshStandardMaterial({ color: 0x3ac0e0, emissive: 0x3ac0e0, emissiveIntensity: 0.35, flatShading: true, roughness: 0.5 })
    );
    disc.position.set(0, 0.2, dz);
    g.add(disc);
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), new THREE.MeshBasicMaterial({ color: 0x3ac0e0 }));
    orb.position.set(0, 1.2, dz);
    g.add(orb);
  }
  g.position.set(cellToWorldX(STAGE6_TIDE_BRIDGE_CELL.c), 0, cellToWorldZ(STAGE6_TIDE_BRIDGE_CELL.r));
  return g;
}

/**
 * 水でふさがれている場所のパネル(水色の半透明+白い泡の縁取り)。
 * 潮の扉・橋の両端に置き、閉まっているときに「潮で開く場所」だと示す。
 * horizontal=true は横向きの壁(N/S方向の扉)、false は縦向きの壁。
 */
function buildStage6TideWaterPanel(width: number, horizontal: boolean): any {
  const g = new THREE.Group();
  const panel = new THREE.Mesh(
    new THREE.BoxGeometry(horizontal ? width * 0.94 : 0.18, 1.7, horizontal ? 0.18 : width * 0.94),
    new THREE.MeshStandardMaterial({ color: 0x4fc3e8, transparent: true, opacity: 0.55, emissive: 0x1a5a70, emissiveIntensity: 0.45, flatShading: true, roughness: 0.25 })
  );
  panel.position.y = 0.95;
  g.add(panel);
  const foamMat = new THREE.MeshStandardMaterial({ color: 0xeaf6ff, emissive: 0xeaf6ff, emissiveIntensity: 0.25, flatShading: true, roughness: 0.5 });
  // 白い泡の縁取り(上辺と左右の辺)
  const top = new THREE.Mesh(new THREE.BoxGeometry(horizontal ? width * 0.98 : 0.24, 0.16, horizontal ? 0.24 : width * 0.98), foamMat);
  top.position.y = 1.84;
  g.add(top);
  for (const side of [-1, 1]) {
    const edge = new THREE.Mesh(new THREE.BoxGeometry(horizontal ? 0.16 : 0.24, 1.7, horizontal ? 0.24 : 0.16), foamMat);
    if (horizontal) edge.position.set(side * width * 0.47, 0.95, 0);
    else edge.position.set(0, 0.95, side * width * 0.47);
    g.add(edge);
  }
  g.userData.panelMesh = panel;
  return g;
}

/** 漂流瓶の見た目 */
function buildStage6Bottle(): any {
  const g = new THREE.Group();
  const glass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.2, 0.55, 8),
    new THREE.MeshStandardMaterial({ color: 0x3a8a6a, flatShading: true, roughness: 0.3, transparent: true, opacity: 0.85 })
  );
  glass.position.y = 0.28;
  glass.castShadow = true;
  g.add(glass);
  const paper = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.09, 0.4, 6),
    new THREE.MeshStandardMaterial({ color: 0xf2e8c8, flatShading: true, roughness: 0.9 })
  );
  paper.position.y = 0.28;
  g.add(paper);
  const cork = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.11, 0.12, 6),
    new THREE.MeshStandardMaterial({ color: 0xb08a4a, flatShading: true, roughness: 0.9 })
  );
  cork.position.y = 0.6;
  g.add(cork);
  return g;
}

/** 滝の見た目(南西の席の南壁) */
function buildStage6Waterfall(): any {
  const g = new THREE.Group();
  const fall = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 2.4),
    new THREE.MeshStandardMaterial({ color: 0x6ab8e8, transparent: true, opacity: 0.55, roughness: 0.25, side: THREE.DoubleSide })
  );
  fall.position.y = 1.2;
  g.add(fall);
  g.userData.fallMesh = fall;
  const foamMat = new THREE.MeshStandardMaterial({ color: 0xeaf6ff, flatShading: true, roughness: 0.6 });
  for (let i = 0; i < 5; i++) {
    const foam = new THREE.Mesh(new THREE.SphereGeometry(0.22 + (i % 3) * 0.06, 7, 6), foamMat);
    foam.position.set(-1.0 + i * 0.5, 0.12, 0.25);
    g.add(foam);
  }
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x7a7266, flatShading: true, roughness: 0.95 });
  for (const dx of [-1.5, 1.5]) {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.5, 0), rockMat);
    rock.position.set(dx, 0.4, 0.1);
    rock.castShadow = true;
    g.add(rock);
  }
  return g;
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
    // チョコの川がベルトと逆向きに重ならないよう、ベルトの向き表を先に渡す
    // (resetExploration の中の川の配置で使う。行2は川もベルトも東向きで一致する)
    if (typeof (window as any).setChocoRiverBeltDirs === 'function') {
      (window as any).setChocoRiverBeltDirs(stage6BeltDirMap(STAGE6_F1_BELT_CELLS));
    }
    const valleyBlockedCells = [...valleyBlocked].map(k => {
      const parts = k.split(',');
      return { r: Number(parts[0]), c: Number(parts[1]) };
    });
    resetExploration(grid, 'ステージ6 （1かい）', 0, 0, [stairCell]);
    // 2026/12/09 Phase 3: 台帳の距離は潮の橋を閉じた版で計算する
    // (橋は近道なので、本線の距離帯を崩さないため。ステージ1・2と同じ考え方)。
    // ベルトのセルと橋のセルは台帳の配置対象から外す(敵・宝箱・飾り・わなを置かない)。
    const ledgerGrid = cloneMazeGrid(grid);
    setMazeEdge(ledgerGrid, 2, 5, 'S', false);
    setMazeEdge(ledgerGrid, 3, 5, 'S', false);
    const ledgerBlocked = new Set<string>(valleyBlocked);
    for (const cell of STAGE6_F1_BELT_CELLS) ledgerBlocked.add(`${cell.r},${cell.c}`);
    ledgerBlocked.add(`${STAGE6_TIDE_BRIDGE_CELL.r},${STAGE6_TIDE_BRIDGE_CELL.c}`);
    ledgerBlocked.add('6,6'); // 貝殻の模様の宝箱が出る橋のセル
    const ledger = beginMazePlacement(ledgerGrid, cols, rows, stairCell, ledgerBlocked);
    for (const cell of STAGE6_F1_BELT_CELLS) {
      if (!ledger.isClaimed(cell.r, cell.c)) ledger.claimFixed(cell.r, cell.c, 'gimmick');
    }
    ledger.claimFixed(STAGE6_F1_BRANCH_CHEST_CELL.r, STAGE6_F1_BRANCH_CHEST_CELL.c, 'chest-fixed');
    ledger.claimFixed(6, 6, 'gimmick');

    setupMazeFloor();
    setHarborAtmosphere();

    wallMat.color.setHex(0x5a4a36);
    mazeFloorMat.color.setHex(0x2d251b);

    // 干潮小部屋の扉は隣セルの奥のグリッド壁そのものを使う。
    // 通常の壁として作ると潮の壁を外してもグリッド壁が残って入れないため、
    // 取り外し可能な壁として生成し、ハンドルを小部屋側で受け取る。
    const startOpenKeys = (['N', 'S', 'E', 'W'] as const).filter(k => !grid[0]![0]!.walls[k]);
    const tideDoorEdgeKey = startOpenKeys.length >= 2 ? stage6TideDoorEdgeKey(startOpenKeys[1]!) : null;
    const wallHandles = buildMazeWallsFromGrid(grid, cols, rows,
      tideDoorEdgeKey ? new Set([tideDoorEdgeKey]) : undefined);
    let tideDoorHandle: any = tideDoorEdgeKey ? (wallHandles.get(tideDoorEdgeKey) ?? null) : null;

    // 2026/12/03 追加(dm): 隠し部屋（ひび割れた壁の後ろの小さな部屋）
    if (typeof spawnHiddenRoomForGridStage === 'function') spawnHiddenRoomForGridStage(6, 0);

    // 2026/12/03 追加: 川と橋の下に水面を出す(見た目だけ)
    spawnSeafoodRiverWater(grid, cols, rows);

    // 2026/12/09 Phase 3: 潮の近道の橋(入場直後は満潮で使える)
    stage6TideBridgeMesh = buildStage6TideBridge();
    if (window.scene) window.scene.add(stage6TideBridgeMesh);
    stageDecorations.push(stage6TideBridgeMesh);
    stage6TideBridgeHandles = [];
    // 干潮(橋が使えないとき)は橋の両端に水のパネルを出す
    stage6TideBridgePanels = [];
    {
      const bx = cellToWorldX(STAGE6_TIDE_BRIDGE_CELL.c);
      for (const bz of [(cellToWorldZ(2) + cellToWorldZ(3)) / 2, (cellToWorldZ(3) + cellToWorldZ(4)) / 2]) {
        const panel = buildStage6TideWaterPanel(cellConst, true);
        panel.position.set(bx, 0, bz);
        panel.visible = false;
        if (window.scene) window.scene.add(panel);
        stageDecorations.push(panel);
        stage6TideBridgePanels.push(panel);
      }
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
      // あれば、隣セルのさらに奥のセルを隠し小部屋にする。
      // 2026/12/14 修正(最終全点検): 中心を開始セルから1.5セル先に置いていたため
      // 金箱が隣セルの奥のグリッド壁の真上に埋まっていた。2セル先(奥のセル中心)へ
      // 移し、扉はそのグリッド壁を取り外し可能にしたものを使う。
      // 2026/12/09 Phase 3: 小部屋は干潮のときだけ入れる近道で、釣りで開く
      // 釣りゲートとは二重条件にしない(扉は潮の壁1枚だけ)。
      if (openDirs.length >= 2) {
        const tideDir = openDirs[1]!;
        let niCx = startX, niCz = startZ;
        if (tideDir.key === 'N') niCz = startZ - cellConst * STAGE6_TIDE_NICHE_OFFSET_CELLS;
        if (tideDir.key === 'S') niCz = startZ + cellConst * STAGE6_TIDE_NICHE_OFFSET_CELLS;
        if (tideDir.key === 'E') niCx = startX + cellConst * STAGE6_TIDE_NICHE_OFFSET_CELLS;
        if (tideDir.key === 'W') niCx = startX - cellConst * STAGE6_TIDE_NICHE_OFFSET_CELLS;

        if (tideDir.key === 'N' || tideDir.key === 'S') {
          const doorZ = tideDir.key === 'N' ? niCz + cellConst * 0.5 : niCz - cellConst * 0.5;
          const farZ  = tideDir.key === 'N' ? niCz - cellConst * 0.5 : niCz + cellConst * 0.5;
          stage6TideWallX = niCx; stage6TideWallZ = doorZ; stage6TideWallW = cellConst; stage6TideWallD = wallThick;
          stage6TideWallHandle = tideDoorHandle ?? addRemovableWallSegment(niCx, doorZ, cellConst, wallThick);
          tideDoorHandle = null;
          addWallSegment(niCx, farZ, cellConst, wallThick);
          addWallSegment(niCx - cellConst / 2, niCz, wallThick, cellConst);
          addWallSegment(niCx + cellConst / 2, niCz, wallThick, cellConst);
          stage6TideNicheRect = { minX: niCx - cellConst / 2, maxX: niCx + cellConst / 2, minZ: Math.min(doorZ, farZ), maxZ: Math.max(doorZ, farZ) };
          stage6TideNicheShore = { x: niCx, z: tideDir.key === 'N' ? doorZ + 1.2 : doorZ - 1.2 };
        } else {
          const doorX = tideDir.key === 'E' ? niCx - cellConst * 0.5 : niCx + cellConst * 0.5;
          const farX  = tideDir.key === 'E' ? niCx + cellConst * 0.5 : niCx - cellConst * 0.5;
          stage6TideWallX = doorX; stage6TideWallZ = niCz; stage6TideWallW = wallThick; stage6TideWallD = cellConst;
          stage6TideWallHandle = tideDoorHandle ?? addRemovableWallSegment(doorX, niCz, wallThick, cellConst);
          tideDoorHandle = null;
          addWallSegment(farX, niCz, wallThick, cellConst);
          addWallSegment(niCx, niCz - cellConst / 2, cellConst, wallThick);
          addWallSegment(niCx, niCz + cellConst / 2, cellConst, wallThick);
          stage6TideNicheRect = { minX: Math.min(doorX, farX), maxX: Math.max(doorX, farX), minZ: niCz - cellConst / 2, maxZ: niCz + cellConst / 2 };
          stage6TideNicheShore = { x: tideDir.key === 'E' ? doorX - 1.2 : doorX + 1.2, z: niCz };
        }

        spawnChest(niCx, niCz, true, 'stage6-tide-niche-chest');
        stage6TideNicheActive = true;

        // 2026/12/10 読み取りやすさ: 潮の扉の見た目。
        // 閉まっているとき(満潮)は水のパネルで「潮で開く場所」を示し、
        // 開いているとき(干潮)は砂色の道筋と目印で通れる場所だと示す。
        {
          const horizontal = tideDir.key === 'N' || tideDir.key === 'S';
          const doorX = stage6TideWallX ?? niCx;
          const doorZ = stage6TideWallZ ?? niCz;
          const shore = stage6TideNicheShore ?? { x: niCx, z: niCz };
          const sceneRef = window.scene;
          // 水のパネル(満潮のときだけ表示)
          stage6TideDoorPanel = buildStage6TideWaterPanel(cellConst, horizontal);
          stage6TideDoorPanel.position.set(doorX, 0, doorZ);
          stage6TideDoorPanel.visible = true;
          if (sceneRef) sceneRef.add(stage6TideDoorPanel);
          stageDecorations.push(stage6TideDoorPanel);
          // 砂色の道筋・目印・小部屋の床(干潮のときだけ表示)
          const pathGroup = new THREE.Group();
          const sandMat = new THREE.MeshStandardMaterial({ color: 0xe8d29a, emissive: 0x6a5a20, emissiveIntensity: 0.25, flatShading: true, roughness: 0.7 });
          const nicheFloor = new THREE.Mesh(new THREE.BoxGeometry(cellConst - 0.3, 0.05, cellConst - 0.3), sandMat);
          nicheFloor.position.set(niCx, 0.06, niCz);
          nicheFloor.receiveShadow = true;
          pathGroup.add(nicheFloor);
          const pathLen = Math.hypot(niCx - shore.x, niCz - shore.z) + 0.6;
          const pathStrip = new THREE.Mesh(
            new THREE.BoxGeometry(horizontal ? 2.2 : pathLen, 0.05, horizontal ? pathLen : 2.2), sandMat);
          pathStrip.position.set((shore.x + niCx) / 2, 0.06, (shore.z + niCz) / 2);
          pathStrip.receiveShadow = true;
          pathGroup.add(pathStrip);
          const edgeMat = new THREE.MeshStandardMaterial({ color: 0x3ac0e0, emissive: 0x1a5a70, emissiveIntensity: 0.5, flatShading: true, roughness: 0.4 });
          for (const side of [-1, 1]) {
            const edge = new THREE.Mesh(
              new THREE.BoxGeometry(horizontal ? 0.14 : pathLen, 0.09, horizontal ? pathLen : 0.14), edgeMat);
            edge.position.set(
              (shore.x + niCx) / 2 + (horizontal ? side * 1.1 : 0), 0.08,
              (shore.z + niCz) / 2 + (horizontal ? 0 : side * 1.1));
            pathGroup.add(edge);
          }
          const disc = new THREE.Mesh(
            new THREE.CylinderGeometry(0.55, 0.55, 0.06, 12),
            new THREE.MeshStandardMaterial({ color: 0x3ac0e0, emissive: 0x3ac0e0, emissiveIntensity: 0.35, flatShading: true, roughness: 0.5 })
          );
          disc.position.set(shore.x, 0.12, shore.z);
          pathGroup.add(disc);
          const orb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), new THREE.MeshBasicMaterial({ color: 0x3ac0e0 }));
          orb.position.set(shore.x, 1.15, shore.z);
          pathGroup.add(orb);
          // 脈動は目印だけにかける(道筋全体を拡大すると位置がずれるため)
          pathGroup.userData.pulseMeshes = [disc, orb];
          pathGroup.visible = false;
          if (sceneRef) sceneRef.add(pathGroup);
          stageDecorations.push(pathGroup);
          stage6TidePathGroup = pathGroup;
          stage6TidePulseMeshes = [stage6TideDoorPanel, pathGroup, ...stage6TideBridgePanels];
          if (stage6TideBridgeMesh) stage6TidePulseMeshes.push(stage6TideBridgeMesh);
        }
        startStage6TideCycle();
      } else {
        stage6TideNicheActive = false;
      }
    }

    const usedCells = new Set<string>([...valleyBlocked, `0,0`, `${stairCell.r},${stairCell.c}`]);
    const chestUsed = new Set<string>([...valleyBlocked, `0,0`, `${stairCell.r},${stairCell.c}`]);
    for (const cl of ledger.claimsList()) {
      usedCells.add(`${cl.r},${cl.c}`);
      chestUsed.add(`${cl.r},${cl.c}`);
    }

    // 2026/12/03 追加(df): 迷宮のトレーナーNPC(1階に1人)
    if (typeof spawnStageTrainers === 'function') {
      spawnStageTrainers(6, 1, grid, cols, rows, usedCells);
    }

    spawnBossGate(cellToWorldX(stairCell.c), cellToWorldZ(stairCell.r), {
      kind: 'stairs',
      label: '2かいへ すすみますか？',
      desc:  '魚介のしま 2かいへの かいだんだ',
      nextAction: () => setupStage6Floor2(),
    });

    // 宝箱は現行どおり2個。1個はベルトの宝箱の枝(岩の横穴)に固定する
    spawnChest(cellToWorldX(STAGE6_F1_BRANCH_CHEST_CELL.c), cellToWorldZ(STAGE6_F1_BRANCH_CHEST_CELL.r), false,
      `stage6-f1-chest-${STAGE6_F1_BRANCH_CHEST_CELL.r}-${STAGE6_F1_BRANCH_CHEST_CELL.c}`);
    {
      const spot = ledger.pick('chest', { bandMin: 0.25, minOffPath: 1, minSeparation: 2, minDistFromStart: 3 });
      if (spot) {
        chestUsed.add(`${spot.r},${spot.c}`);
        usedCells.add(`${spot.r},${spot.c}`);
        spawnChest(cellToWorldX(spot.c), cellToWorldZ(spot.r), false, `stage6-f1-chest-${spot.r}-${spot.c}`);
      }
    }

    // 隠し(浅): 満潮のときだけ水面に見える貝殻の模様 → 宝箱(きずぐすり固定)
    {
      const shellX = cellToWorldX(STAGE6_SHELL_WATER_CELL.c);
      const shellZ = cellToWorldZ(STAGE6_SHELL_WATER_CELL.r) + 1.2;
      const chestX = cellToWorldX(6);
      const chestZ = cellToWorldZ(6) - 1.4;
      const flags = (window as any).storyFlags || {};
      spawnCrackedSecret(shellX, shellZ, {
        id: 'stage6-f1-shell-pattern',
        kind: 'shell',
        visibleWhen: () => stage6TideHighApplied,
        soundText: '……水面で 何かが きらりと光った',
        nearText: '貝殻の模様を調べる',
        onOpen: () => {
          spawnChest(chestX, chestZ, false, 'stage6-f1-shell-secret', false, true); // 途中出現はせり上がり(ループ22)
          if (typeof window.showToast === 'function') window.showToast('貝殻の模様のそばに 宝箱があった！');
        },
      });
      // 模様を調べ済みで宝箱が未開封の再訪では、宝箱を最初から出す
      if (flags['stage6-f1-shell-pattern']) spawnChest(chestX, chestZ, false, 'stage6-f1-shell-secret');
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
        spawnCorridorEntrance(cellToWorldX(c), cellToWorldZ(r), 6);
        break;
      }
    }

    // 2026/12/09 Phase 3: 回転寿司のベルト(皿の敵2体は敵8体のうち2体)
    stage6BeltLoop = stage6BuildBeltLoop(STAGE6_F1_BELT_CELLS.map(cell => ({ x: cellToWorldX(cell.c), z: cellToWorldZ(cell.r) })));
    stage6BeltActive = true;
    stage6BeltStartAt = Date.now();
    stage6BeltElapsedMs = 0;
    stage6BeltDirSign = 1;
    stage6BeltWarnedFlip = -1;
    stage6BeltGuideShown = false;
    stage6Plates = [];
    buildStage6BeltVisual(stage6BeltLoop);
    const exitColors = { shortcut: 0x3ac0e0, chest: 0xf6bd3d, hidden: 0xff8fb3 } as const;
    for (const exit of STAGE6_F1_BELT_EXITS) {
      buildStage6ExitMarker(cellToWorldX(exit.c), cellToWorldZ(exit.r), exitColors[exit.kind]);
    }
    addStage6Plate('enemy', stage6BeltLoop.total * 0.3);
    addStage6Plate('enemy', stage6BeltLoop.total * 0.75);
    addStage6Plate('sushi', stage6BeltLoop.total * 0.55);

    // 2026/11/09 追加: 迷宮内モンスター会話イベント
    if (typeof spawnStageMonsterDialogues === 'function') {
      spawnStageMonsterDialogues(6, grid, cols, rows, usedCells);
    }

    // 敵は8体(皿の敵2体+通常6体)
    let spawned = 0, guard = 0;
    while (spawned < 6 && guard < 500) {
      guard++;
      const spot = ledger.pick('enemy', { minSeparation: 2, minDistFromStart: 1 });
      if (!spot) break;
      const r = spot.r, c = spot.c;
      usedCells.add(`${r},${c}`);
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), [18, 19, 20, 21, 22]);
      spawned++;
    }

    scatterMazeDecorations(grid, cols, rows,
      () => (typeof window.buildRockClusterProp === 'function') ? window.buildRockClusterProp(0x7a7266) : new THREE.Group(),
      { density: 0.3, excludeCells: [{ r: 0, c: 0 }, ...valleyBlockedCells, ...STAGE6_F1_BELT_CELLS, STAGE6_TIDE_BRIDGE_CELL] });

    const scene = window.scene;
    let decorPlaced1 = 0, decorGuard1 = 0;
    while (decorPlaced1 < 12 && decorGuard1 < 300) {
      decorGuard1++;
      const spot = ledger.pick('decor', { minSeparation: 1 });
      if (!spot) break;
      const r = spot.r, c = spot.c;
      if (typeof window.makeReefRock === 'function') {
        const reef = window.makeReefRock(
          cellToWorldX(c) + decorJitterAxis(grid, r, c, 'x', 1.5, 1.05),
          cellToWorldZ(r) + decorJitterAxis(grid, r, c, 'z', 1.5, 1.05)
        );
        if (scene) scene.add(reef);
        stageDecorations.push(reef);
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

  if (typeof window.showDialogueOnce === 'function' && typeof window.STORY !== 'undefined' && window.STORY.stage6FloorOneMood) {
    if (typeof window.scopedStoryTimeout === 'function') {
      window.scopedStoryTimeout(() => window.showDialogueOnce('seenStage6FloorOneMood', window.STORY.stage6FloorOneMood), 400);
    }
  }
}
window.setupStage6Floor1 = setupStage6Floor1;

/** 厨房の周りの辺に壁ミミックが付いたら外す(金の皿の門を迂回させないため) */
function neutralizeStage6KitchenMimic(grid: MazeCell[][]): void {
  if (typeof wallMimics === 'undefined' || !wallMimics.length) return;
  const inKitchen = (r: number, c: number): boolean => r >= 4 && r <= 6 && c >= 4 && c <= 6;
  for (let i = wallMimics.length - 1; i >= 0; i--) {
    const m = wallMimics[i]!;
    const r2 = m.edge.dir === 'S' ? m.edge.r + 1 : m.edge.r;
    const c2 = m.edge.dir === 'E' ? m.edge.c + 1 : m.edge.c;
    const touchesKitchen = inKitchen(m.edge.r, m.edge.c) !== inKitchen(r2, c2);
    if (!touchesKitchen) continue;
    setMazeEdge(grid, m.edge.r, m.edge.c, m.edge.dir, false);
    if (typeof mazeWallColliders !== 'undefined') {
      const idx = mazeWallColliders.indexOf(m.collider);
      if (idx >= 0) mazeWallColliders.splice(idx, 1);
    }
    if (window.scene && m.group) window.scene.remove(m.group);
    if (typeof stageDecorations !== 'undefined') {
      stageDecorations = stageDecorations.filter(d => d !== m.group);
    }
    // ループ31: 装飾リストからも壁ミミック一覧からも外すため場面
    // 片付けに掛からず、形状・専用素材が残っていた。共有wallMatを
    // 守る共通破棄で片付ける(迂回防止の判定は従来どおり)
    if (typeof (window as any).disposeWallMimicGroup === 'function') {
      (window as any).disposeWallMimicGroup(m.group);
    }
    wallMimics.splice(i, 1);
  }
}

/** ステージ6・2階: 回転寿司の迷宮 */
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
    applyStageMazeSize(6, 2);

    const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : SUSHI_COLS;
    const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : SUSHI_ROWS;
    const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;
    const wallThick = typeof window.WALL_THICKNESS === 'number' ? window.WALL_THICKNESS : 0.5;

    // 2026/12/02 変更: 1かいと同じく、グリッド生成と resetExploration() を
    // setupMazeFloor() の前に回した(理由は1かいと同じ)。
    const grid     = generateSushiMaze(cols, rows);
    const bossCell = { r: SUSHI_BOSS_CELL.r, c: SUSHI_BOSS_CELL.c };
    // 2階のベルトは60秒ごとに反転するため、輪のセルには川を重ねない
    // (どちら向きでも半分の時間は逆流になるため)
    if (typeof (window as any).setChocoRiverBeltDirs === 'function') {
      const ringDirs = new Map<string, { dx: number; dz: number } | null>();
      for (const cell of SUSHI_RING_CELLS) ringDirs.set(`${cell.r},${cell.c}`, null);
      (window as any).setChocoRiverBeltDirs(ringDirs);
    }
    const sushiBlocked = sushiUnwalkableKeys(grid, cols, rows);
    const sushiBlockedCells = [...sushiBlocked].map(k => {
      const parts = k.split(',');
      return { r: Number(parts[0]), c: Number(parts[1]) };
    });
    resetExploration(grid, 'ステージ6 （2かい）', 0, 0, [bossCell, SUSHI_HEAL_CELL, SUSHI_GATE_RING_CELL, SUSHI_WATERFALL_CELL]);
    neutralizeStage6KitchenMimic(grid);
    // 固定宝箱は入口から一番遠い席のセル(南東の席)。厨房・門・回復・滝のセルは除く
    const distForChest = bfsDistances(grid, cols, rows, 0, 0);
    let deepCell = { r: 9, c: 9, d: -1 };
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (r >= 4 && r <= 6 && c >= 4 && c <= 6) continue;
        if (r === SUSHI_GATE_RING_CELL.r && c === SUSHI_GATE_RING_CELL.c) continue;
        if (r === SUSHI_HEAL_CELL.r && c === SUSHI_HEAL_CELL.c) continue;
        if (r === SUSHI_WATERFALL_CELL.r && c === SUSHI_WATERFALL_CELL.c) continue;
        if (SUSHI_RING_CELLS.some(cell => cell.r === r && cell.c === c)) continue;
        if (distForChest[r]![c]! > deepCell.d) deepCell = { r, c, d: distForChest[r]![c]! };
      }
    }
    // 台帳の配置対象からベルトの輪・厨房・門・回復・滝のセルを外す
    // (台帳の検証は席と通路のセルで通る。輪と厨房は固定配置として確保する)
    const ledgerBlocked = new Set<string>(sushiBlocked);
    for (const cell of SUSHI_RING_CELLS) ledgerBlocked.add(`${cell.r},${cell.c}`);
    for (let r = 4; r <= 6; r++) for (let c = 4; c <= 6; c++) ledgerBlocked.add(`${r},${c}`);
    ledgerBlocked.add(`${SUSHI_HEAL_CELL.r},${SUSHI_HEAL_CELL.c}`);
    ledgerBlocked.add(`${SUSHI_WATERFALL_CELL.r},${SUSHI_WATERFALL_CELL.c}`);
    const ledger = beginMazePlacement(grid, cols, rows, bossCell, ledgerBlocked);
    ledger.claimFixed(deepCell.r, deepCell.c, 'chest-fixed');
    ledger.claimFixed(SUSHI_HEAL_CELL.r, SUSHI_HEAL_CELL.c, 'heal');
    ledger.claimFixed(SUSHI_WATERFALL_CELL.r, SUSHI_WATERFALL_CELL.c, 'gimmick');
    ledger.claimFixed(SUSHI_GATE_RING_CELL.r, SUSHI_GATE_RING_CELL.c, 'gimmick');
    // 輪のセルは確保(claim)ではなく配置対象外(blocked)にする。
    // 確保するとトレーナーの距離帯のセルまで分離条件で弾かれてしまうため

    setupMazeFloor();
    setHarborAtmosphere();

    wallMat.color.setHex(0x362a1e);
    mazeFloorMat.color.setHex(0x1b150f);

    buildMazeWallsFromGrid(grid, cols, rows);

    // 金の皿の門(厨房の南の入口)。金の皿が前に来たときだけ開く
    const gateX = cellToWorldX(SUSHI_GATE_RING_CELL.c);
    const gateZ = (cellToWorldZ(6) + cellToWorldZ(7)) / 2;
    stage6GoldGateHandle = addRemovableWallSegment(gateX, gateZ, cellConst, wallThick);
    stage6GoldGateOpen = false;
    stage6GoldGatePanelT = 1;
    stage6GoldGateLastInWindowAt = -100000;
    {
      const panel = new THREE.Mesh(
        new THREE.BoxGeometry(cellConst * 0.92, 1.7, 0.22),
        new THREE.MeshStandardMaterial({ color: 0xf6c93d, emissive: 0x8a6a10, emissiveIntensity: 0.35, flatShading: true, roughness: 0.35 })
      );
      panel.position.set(gateX, 0.95, gateZ);
      panel.castShadow = true;
      if (window.scene) window.scene.add(panel);
      stageDecorations.push(panel);
      stage6GoldGatePanel = panel;
    }

    // ボス前の静かな間(南の席の回復スポット)
    spawnHealSpot(cellToWorldX(SUSHI_HEAL_CELL.c), cellToWorldZ(SUSHI_HEAL_CELL.r));

    // 隠し(深): 南西の席の滝の裏 → 小部屋 → たんぱく質の栄養の扉 → 船の舵輪+図鑑メモ
    {
      const wx = cellToWorldX(SUSHI_WATERFALL_CELL.c);
      const frontZ = cellToWorldZ(SUSHI_WATERFALL_CELL.r);
      const landingZ = cellToWorldZ(rows);
      const innerZ = cellToWorldZ(rows + 1);
      const waterfallMesh = buildStage6Waterfall();
      waterfallMesh.position.set(wx, 0, frontZ + cellConst / 2 - 0.15);
      if (window.scene) window.scene.add(waterfallMesh);
      stageDecorations.push(waterfallMesh);
      buildMazeOutsideRoom(wx, landingZ, 'S');
      buildMazeOutsideRoom(wx, innerZ, 'N');
      spawnReturnLadder(wx - 1.2, landingZ, wx, frontZ);
      spawnNutritionDoor(wx, landingZ + cellConst / 2, cellConst, wallThick, 'protein', 'stage6-f2-nutrition-door', {
        onOpen: () => {
          const flags = (window as any).storyFlags || ((window as any).storyFlags = {});
          if (!flags.stage6F2ShipWheel) {
            flags.stage6F2ShipWheel = true;
            if (typeof window.grantDecorationItem === 'function') window.grantDecorationItem('shipwheel', 1);
            if (typeof window.showDialogueOnce === 'function') {
              window.showDialogueOnce('stage6-f2-shipwheel-memo', [
                { name: '', text: '船の舵輪を見つけた！ 島に飾れる家具だ。' },
                { name: '', text: 'ずかんメモ： 魚はたんぱく質が豊富。筋肉や体の材料になる。' },
                {
                  choiceTitle: '滝の裏のメモ',
                  choice: [
                    { label: '大切に持ち帰ろう', tone: 'serious', lines: [{ name: '', text: '船の舵輪を 大切にしまった。' }] },
                    { label: '島に飾ろう', tone: 'normal', lines: [{ name: '', text: '島に飾るのが楽しみだ。' }] },
                    { label: '回して船ごっこをしよう', tone: 'funny', lines: [{ name: '', text: '舵を回すまねをして、少しだけ船長気分になった。' }] },
                  ],
                },
              ]);
            }
          }
        },
      });
      const wheelProp = buildShipWheelProp();
      wheelProp.position.set(wx, 0, innerZ);
      if (window.scene) window.scene.add(wheelProp);
      stageDecorations.push(wheelProp);
      stage6Waterfall = {
        x: wx, z: frontZ + cellConst / 2 - 0.15,
        frontX: wx, frontZ,
        landingX: wx, landingZ,
        mesh: waterfallMesh, hintUntil: 0, soundUntil: 0,
      };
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

    const usedCells = new Set<string>([...sushiBlocked, `0,0`, `${bossCell.r},${bossCell.c}`, `${deepCell.r},${deepCell.c}`]);
    const chestUsed = new Set<string>([...sushiBlocked, `0,0`, `${bossCell.r},${bossCell.c}`, `${deepCell.r},${deepCell.c}`]);
    for (const cl of ledger.claimsList()) {
      usedCells.add(`${cl.r},${cl.c}`);
      chestUsed.add(`${cl.r},${cl.c}`);
    }

    // 2026/12/03 追加(df): 迷宮のトレーナーNPC(2階に1人)
    if (typeof spawnStageTrainers === 'function') {
      spawnStageTrainers(6, 2, grid, cols, rows, usedCells);
    }

    spawnBossGate(cellToWorldX(bossCell.c), cellToWorldZ(bossCell.r), {
      label: 'クラーケン大王が 待ちうけている……！ すすみますか？',
      desc:  'この先に入ると、たおすまで もどれません',
    });

    spawnChest(cellToWorldX(deepCell.c), cellToWorldZ(deepCell.r), false, 'stage6-f2-fixed-chest');

    // 円形ベルトと皿(宝箱は現行どおり2個で、もう1個は皿に乗って回る)
    stage6BeltLoop = stage6BuildBeltLoop(SUSHI_RING_CELLS.map(cell => ({ x: cellToWorldX(cell.c), z: cellToWorldZ(cell.r) })));
    stage6BeltActive = true;
    stage6BeltStartAt = Date.now();
    stage6BeltElapsedMs = 0;
    stage6BeltDirSign = 1;
    stage6BeltWarnedFlip = -1;
    stage6BeltGuideShown = false;
    stage6Plates = [];
    buildStage6BeltVisual(stage6BeltLoop);
    for (const seat of SUSHI_SEATS) {
      buildStage6ExitMarker(cellToWorldX(seat.doorRing.c), cellToWorldZ(seat.doorRing.r), 0xf2ede2);
    }
    const gatePos = stage6BeltNearest(stage6BeltLoop, gateX, cellToWorldZ(SUSHI_GATE_RING_CELL.r));
    stage6GoldGateS = gatePos.s;
    const total = stage6BeltLoop.total;
    addStage6Plate('gold', ((stage6GoldGateS - STAGE6_GOLD_PLATE_LEAD) % total + total) % total);
    addStage6Plate('enemy', total * 0.34);
    addStage6Plate('enemy', total * 0.67);
    addStage6Plate('ingredient', total * 0.17);
    addStage6Plate('ingredient', total * 0.5);
    addStage6Plate('ingredient', total * 0.84);
    {
      const chestPlate = addStage6Plate('chest', total * 0.75);
      if (chestPlate) {
        const pos = stage6BeltPointAt(stage6BeltLoop, chestPlate.s);
        spawnChest(pos.x, pos.z, false, 'stage6-f2-chest-plate');
        const chestList: any[] = (typeof chests !== 'undefined') ? chests : [];
        stage6ChestPlateChest = chestList.find((ch: any) => ch.id === 'stage6-f2-chest-plate') || null;
        if (stage6ChestPlateChest && stage6ChestPlateChest.mesh) {
          stage6ChestPlateChest.mesh.position.y = 0.14;
        }
      }
    }

    // 2026/11/09 追加: 迷宮内モンスター会話イベント
    if (typeof spawnStageMonsterDialogues === 'function') {
      spawnStageMonsterDialogues(6, grid, cols, rows, usedCells);
    }

    // 敵は10体(皿の敵2体+席などの通常8体)
    let spawned = 0, guard = 0;
    while (spawned < 8 && guard < 500) {
      guard++;
      const spot = ledger.pick('enemy', { minSeparation: 2, minDistFromStart: 1 });
      if (!spot) break;
      const r = spot.r, c = spot.c;
      usedCells.add(`${r},${c}`);
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), [18, 19, 20, 21, 22]);
      spawned++;
    }

    scatterMazeDecorations(grid, cols, rows,
      () => (typeof window.buildRockClusterProp === 'function') ? window.buildRockClusterProp(0x7a7266) : new THREE.Group(),
      { density: 0.3, excludeCells: [{ r: 0, c: 0 }, ...sushiBlockedCells, ...SUSHI_RING_CELLS] });

    const scene = window.scene;
    let decorPlaced1 = 0, decorGuard1 = 0;
    while (decorPlaced1 < 12 && decorGuard1 < 300) {
      decorGuard1++;
      const spot = ledger.pick('decor', { minSeparation: 1 });
      if (!spot) break;
      const r = spot.r, c = spot.c;
      if (typeof window.makeReefRock === 'function') {
        const reef = window.makeReefRock(
          cellToWorldX(c) + decorJitterAxis(grid, r, c, 'x', 1.5, 1.05),
          cellToWorldZ(r) + decorJitterAxis(grid, r, c, 'z', 1.5, 1.05)
        );
        if (scene) scene.add(reef);
        stageDecorations.push(reef);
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

  if (typeof window.showDialogueOnce === 'function') {
    const showMood = (): void => {
      if (typeof window.STORY !== 'undefined' && window.STORY.stage6FloorTwoMood) {
        window.showDialogueOnce('seenStage6FloorTwoMood', window.STORY.stage6FloorTwoMood);
      }
    };
    if (typeof window.scopedStoryTimeout === 'function') {
      window.scopedStoryTimeout(() => window.showDialogueOnce('seenStage6SushiMazeGuide', [
        { name: '', text: '回転寿司の迷宮だ。ベルトに乗ると運ばれるよ。' },
        { name: '', text: '金の皿が厨房の前に来たときだけ、門が開く。' },
        {
          choiceTitle: '回転寿司の迷宮',
          choice: [
            { label: '金の皿を待とう', tone: 'serious', lines: [{ name: '', text: '金の皿のタイミングを 見はらうことにした。' }] },
            { label: '席を回ってみよう', tone: 'normal', lines: [{ name: '', text: '席には 宝箱やてきがいるかもしれない。' }] },
            { label: 'お寿司、食べたいな', tone: 'funny', lines: [{ name: '', text: 'おなかが鳴る前に 進むことにした。' }] },
          ],
        },
      ], showMood), 400);
    }
  }
}
window.setupStage6Floor2 = setupStage6Floor2;

/* ---------------------------------------------------------
   潮の満ち引きの管理 (2026/12/09 Phase 3 で90秒周期に変更)。
   小部屋と橋は setupStage6Floor1 で1回だけ作り、ここでは
   取り外し可能な壁の着脱・押し戻し・漂流瓶・警告バッジだけを行う。
   本線(入口→階段)はどちらの潮でも通れる。
--------------------------------------------------------- */
/** 潮の見た目をブレンドで置く(橋・扉パネルは沈下、道・橋パネルは浮上) */
function applyStage6TideVisuals(): void {
  const e = stage6TideVisualBlend;
  const k = e * e * (3 - 2 * e);
  if (stage6TideBridgeMesh) {
    stage6TideBridgeMesh.visible = k > 0.02;
    stage6TideBridgeMesh.position.y = -(1 - k) * 0.6;
  }
  if (stage6TideDoorPanel) {
    stage6TideDoorPanel.visible = k > 0.02;
    stage6TideDoorPanel.position.y = -(1 - k) * 1.9;
  }
  if (stage6TidePathGroup) {
    stage6TidePathGroup.visible = k < 0.98;
    stage6TidePathGroup.position.y = -k * 0.4;
  }
  for (const panel of stage6TideBridgePanels) {
    panel.visible = k < 0.98;
    panel.position.y = -k * 1.9;
  }
}

function startStage6TideCycle(): void {
  stage6TideElapsedMs = 0;
  stage6TideHighApplied = true;
  stage6TideWarnedHalf = -1;
  stage6BottleSpawned = false;
  stage6Bottle = null;
  stage6TideBadgeState = -1;
  stage6TideBadgeSecond = -1;
  // 入場直後は満潮: 水のパネル表示・道筋非表示・橋表示・橋パネル非表示(即時)
  stage6TideVisualBlend = 1;
  stage6TideWarnBlend = 0;
  applyStage6TideVisuals();
}
window.startStage6TideCycle = startStage6TideCycle;

function stopStage6TideCycle(): void {
  stage6TideNicheActive = false;
  stage6TideWallHandle = null;
  stage6TideWallX = null;
  stage6TideWallZ = null;
  stage6TideNicheRect = null;
  stage6TideNicheShore = null;
  stage6TideBridgeHandles = [];
  stage6TideBridgeMesh = null;
  stage6TideDoorPanel = null;
  stage6TidePathGroup = null;
  stage6TideBridgePanels = [];
  stage6TidePulseMeshes = [];
  stage6TideBadgeSecond = -1;
  if (typeof (window as any).setChocoRiverBeltDirs === 'function') {
    (window as any).setChocoRiverBeltDirs(null);
  }
  const badge = document.getElementById('stage6-tide-badge');
  // 2026/12/16 修正(モーション点検ループ27): 潮バッジだけ入り・消えとも
  // display 二値だった(色の切替は判断待ちのまま触らない)。消える側は
  // 不透明度と visibility の遷移で畳む(切替時刻・判定は不変)。
  if (badge && badge.style.display !== 'none') {
    badge.style.opacity = '0';
    badge.style.visibility = 'hidden';
  }
  stage6TideBadgeState = -1;
  stopStage6Belt();
}
window.stopStage6TideCycle = stopStage6TideCycle;

/** 満潮に戻す際、記憶しておいた座標で小部屋の壁を再生成する */
function rebuildStage6TideWall(): void {
  if (stage6TideWallX === null || stage6TideWallZ === null) return;
  if (typeof addRemovableWallSegment === 'function') {
    stage6TideWallHandle = addRemovableWallSegment(stage6TideWallX, stage6TideWallZ, stage6TideWallW, stage6TideWallD, { riseIn: true });
  }
}

/** 橋のセルの矩形と岸(押し戻し用) */
function stage6TideBridgeGeom(): {
  rect: { minX: number; maxX: number; minZ: number; maxZ: number };
  northShore: { x: number; z: number };
  southShore: { x: number; z: number };
} {
  const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;
  const cx = cellToWorldX(STAGE6_TIDE_BRIDGE_CELL.c);
  const cz = cellToWorldZ(STAGE6_TIDE_BRIDGE_CELL.r);
  return {
    rect: { minX: cx - cellConst / 2, maxX: cx + cellConst / 2, minZ: cz - cellConst / 2, maxZ: cz + cellConst / 2 },
    northShore: { x: cx, z: cellToWorldZ(2) },
    southShore: { x: cx, z: cellToWorldZ(4) },
  };
}

/** 潮の切り替わりで、潮のセルにいるプレイヤーと仲間を岸へ押し戻す(ダメージなし) */
function stage6TidePushback(toHigh: boolean): void {
  const player = window.player;
  if (!player) return;
  const geom = stage6TideBridgeGeom();
  const targets: Array<{ obj: any; dx: number; dz: number }> = [{ obj: player, dx: 0, dz: 0 }];
  const fieldPartyModels: any[] = window.fieldPartyModels || [];
  fieldPartyModels.forEach((m, i) => targets.push({ obj: m, dx: (i - 1) * 0.7, dz: 0.5 }));
  let pushed = false;
  for (const t of targets) {
    const pos = t.obj.position;
    if (!pos) continue;
    // 満潮になる瞬間は小部屋から、干潮になる瞬間は橋の上から押し戻す
    const target = toHigh
      ? stage6TidePushTarget(pos.x, pos.z, null, null, null, stage6TideNicheRect, stage6TideNicheShore)
      : stage6TidePushTarget(pos.x, pos.z, geom.rect, geom.northShore, geom.southShore, null, null);
    if (target) {
      pos.x = target.x + t.dx;
      pos.z = target.z + t.dz;
      pushed = true;
    }
  }
  if (pushed) {
    if (typeof window.SFX !== 'undefined' && typeof window.SFX.surprisePop === 'function') window.SFX.surprisePop();
    if (typeof window.showToast === 'function') window.showToast('潮に押し戻された');
  }
}

/** 漂流瓶の出現の大きさ。両端で速度0、終わりは等倍(判定・報酬は即時) */
function stage6BottleAppearScale01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  const eased = c * c * (3 - 2 * c);
  return 0.35 + 0.65 * eased;
}
/** 漂流瓶の出現の沈み込み。終わりは従来の高さ0 */
function stage6BottleAppearSinkY(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  const eased = c * c * (3 - 2 * c);
  return -(1 - eased) * 0.3;
}

/** 満潮のたびに漂流瓶が流れ着くことがある(1入場1回まで) */
function stage6MaybeSpawnBottle(): void {
  if (stage6BottleSpawned) return;
  if (Math.random() >= 0.6) return;
  stage6BottleSpawned = true;
  const bx = cellToWorldX(6) - 1.3;
  const bz = cellToWorldZ(6);
  const mesh = buildStage6Bottle();
  // 2026/12/16 修正(モーション点検ループ22): 満潮の瞬間に等倍で二値出現
  // していた。水面から浮き上がる包絡にする(拾える判定・報酬は即時)。
  const s0 = stage6BottleAppearScale01(0);
  if (mesh.scale) mesh.scale.set(s0, s0, s0);
  mesh.position.set(bx, stage6BottleAppearSinkY(0), bz);
  if (window.scene) window.scene.add(mesh);
  stageDecorations.push(mesh);
  stage6Bottle = { mesh, x: bx, z: bz, hintUntil: 0, appearT: 0 };
  if (typeof window.showToast === 'function') window.showToast('漂流瓶が流れ着いている……');
}

/** 漂流瓶を開ける(コインか手紙の会話) */
function stage6OpenBottle(): void {
  if (!stage6Bottle) return;
  const bottle = stage6Bottle;
  stage6Bottle = null;
  // 2026/12/16 修正(モーション点検ループ21): 瓶が二値で消え、形状・素材も
  // 破棄されていなかった。報酬・会話は従来どおり即時で、姿だけ共通
  // フェードで消し、破棄はフェード側(場面切替時は片付け側)が行う。
  if (typeof (window as any).beginEnemyMeshFadeOut === 'function') {
    (window as any).beginEnemyMeshFadeOut(bottle.mesh);
  } else {
    if (window.scene) window.scene.remove(bottle.mesh);
    stageDecorations = stageDecorations.filter(d => d !== bottle.mesh);
    // loop40: 他の同系統フォールバックとそろえ、形状・素材も破棄する
    if (typeof disposeStageGeometry === 'function') disposeStageGeometry(bottle.mesh);
  }
  if (Math.random() < 0.5) {
    const coins = 90 + Math.floor(Math.random() * 61);
    if (typeof window.coins === 'number') window.coins += coins;
    if (typeof window !== 'undefined' && typeof (window as any).recordStageRunCoins === 'function') (window as any).recordStageRunCoins(coins);
    if (typeof window.SFX !== 'undefined' && typeof window.SFX.coin === 'function') window.SFX.coin();
    if (typeof window.showToast === 'function') window.showToast(`漂流瓶の中に コインが入っていた！ +${coins}`);
    if (typeof window.saveGame === 'function') window.saveGame(false);
  } else if (typeof window.showDialogue === 'function') {
    window.showDialogue([
      { name: '', text: '漂流瓶の中に 手紙が入っていた。' },
      { name: '', text: '「潮の音が聞こえたら、貝殻の模様を探してみて」' },
      {
        choiceTitle: '漂流瓶の手紙',
        choice: [
          { label: '模様を探してみよう', tone: 'serious', lines: [{ name: '', text: '水面を よく見ることにした。' }] },
          { label: '誰の手紙だろう', tone: 'normal', lines: [{ name: '', text: '差出人の名前は かすれて読めなかった。' }] },
          { label: '返事を瓶に入れよう', tone: 'funny', lines: [{ name: '', text: '返事の代わりに 小さな貝殻を入れて流した。' }] },
        ],
      },
    ]);
  }
}

/** 警告脈動の倍率。blend 0..1 で振幅だけを寄せる(周期・振幅の上限は従来どおり) */
function stage6TideWarnPulseScale(envMs: number, blend: number): number {
  const b = Math.max(0, Math.min(1, blend));
  const eased = b * b * (3 - 2 * b);
  return 1 + Math.sin(envMs * 0.012) * 0.07 * eased;
}

/** ステージ6の潮の満ち引きを進める(毎フレーム呼び出す) */
function updateStage6Tide(dt: number = 0.016): void {
  if (!stage6TideNicheActive) return;
  if (typeof currentStageNo === 'undefined' || currentStageNo !== 6 || currentMapMode !== 'stage' || stage6Floor !== 1) return;
  // 漂流瓶の浮き上がり(見た目だけ。バッジの有無に依らず進める)
  if (stage6Bottle && typeof stage6Bottle.appearT === 'number' && stage6Bottle.appearT < 1) {
    stage6Bottle.appearT = Math.min(1, stage6Bottle.appearT + Math.max(0, dt) / 0.6);
    const bs = stage6BottleAppearScale01(stage6Bottle.appearT);
    if (stage6Bottle.mesh.scale) stage6Bottle.mesh.scale.set(bs, bs, bs);
    if (stage6Bottle.mesh.position) stage6Bottle.mesh.position.y = stage6BottleAppearSinkY(stage6Bottle.appearT);
  }
  const badge = document.getElementById('stage6-tide-badge');
  if (!badge) return;

  const now = Date.now();
  // 実時間だと会話・戦闘中に切替時刻を過ぎ、復帰直後に警告なしで潮が跳ぶ(ベルト反転と同じ)
  stage6TideElapsedMs += Math.max(0, dt) * 1000;
  const st = stage6TideStateAt(stage6TideElapsedMs);

  if (st.warn && stage6TideWarnedHalf !== st.halfIndex) {
    stage6TideWarnedHalf = st.halfIndex;
    if (typeof window.SFX !== 'undefined' && typeof window.SFX.shipWhistle === 'function') window.SFX.shipWhistle();
    if (typeof window.showToast === 'function') {
      window.showToast(st.high ? '潮が引く' : '潮が満ちる');
    }
  }

  if (st.high !== stage6TideHighApplied) {
    stage6TideHighApplied = st.high;
    if (typeof window.SFX !== 'undefined' && typeof window.SFX.elementCast === 'function') window.SFX.elementCast('water');
    if (st.high) {
      // 満潮: 小部屋を閉じ、橋を使えるようにする
      stage6TidePushback(true);
      rebuildStage6TideWall();
      for (const h of stage6TideBridgeHandles) removeRemovableWallSegment(h);
      stage6TideBridgeHandles = [];
      if (typeof window.showToast === 'function') window.showToast('潮が満ちた。橋が使える');
      stage6MaybeSpawnBottle();
    } else {
      // 干潮: 小部屋を開き、橋を閉じる
      stage6TidePushback(false);
      if (stage6TideWallHandle && typeof removeRemovableWallSegment === 'function') {
        removeRemovableWallSegment(stage6TideWallHandle);
        stage6TideWallHandle = null;
      }
      const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;
      const wallThick = typeof window.WALL_THICKNESS === 'number' ? window.WALL_THICKNESS : 0.5;
      const bx = cellToWorldX(STAGE6_TIDE_BRIDGE_CELL.c);
      stage6TideBridgeHandles = [
        addRemovableWallSegment(bx, (cellToWorldZ(2) + cellToWorldZ(3)) / 2, cellConst, wallThick, { riseIn: true }),
        addRemovableWallSegment(bx, (cellToWorldZ(3) + cellToWorldZ(4)) / 2, cellConst, wallThick, { riseIn: true }),
      ];
      if (typeof window.showToast === 'function') window.showToast('潮が引いた。隠れた道が現れた');
    }
  }

  // 2026/12/16 修正(モーション点検ループ14): 橋・道・扉パネルが潮の切替で
  // 二値入れ替えになっていた。壁の判定・押し戻し・切替時刻は即時のまま、
  // 見た目だけ約0.6秒で沈下/浮上させる。
  {
    const target = stage6TideHighApplied ? 1 : 0;
    const step = Math.max(0, dt) / 0.6;
    stage6TideVisualBlend = target > stage6TideVisualBlend
      ? Math.min(target, stage6TideVisualBlend + step)
      : Math.max(target, stage6TideVisualBlend - step);
    applyStage6TideVisuals();
  }

  // 切り替わり5秒前は、水のパネルと目印を脈動させて場所でも知らせる
  const envMs = (typeof (window as any).fieldEnvTimeSec === 'function')
    ? (window as any).fieldEnvTimeSec() * 1000 : now;
  // 2026/12/16 修正(モーション点検ループ19): 警告の開始・終了で脈動の
  // 倍率が二値で跳んでいた(位相次第で最大7%)。警告判定・切替時刻・
  // バッジは即時のまま、振幅だけ約0.35秒で寄せる。
  {
    const warnTarget = st.warn ? 1 : 0;
    const warnStep = Math.max(0, dt) / 0.35;
    stage6TideWarnBlend = warnTarget > stage6TideWarnBlend
      ? Math.min(warnTarget, stage6TideWarnBlend + warnStep)
      : Math.max(warnTarget, stage6TideWarnBlend - warnStep);
  }
  const pulseScale = stage6TideWarnPulseScale(envMs, stage6TideWarnBlend);
  for (const m of stage6TidePulseMeshes) {
    if (!m) continue;
    const targets = (m.userData && Array.isArray(m.userData.pulseMeshes)) ? m.userData.pulseMeshes : [m];
    for (const t of targets) {
      if (t && t.scale && typeof t.scale.setScalar === 'function') t.scale.setScalar(pulseScale);
    }
  }

  const newState = stage6TideHighApplied ? 0 : 1;
  const second = Math.max(0, Math.ceil(st.msToSwitch / 1000));
  if (newState !== stage6TideBadgeState || second !== stage6TideBadgeSecond) {
    stage6TideBadgeState = newState;
    stage6TideBadgeSecond = second;
    badge.textContent = stage6TideBadgeText(stage6TideHighApplied, st.msToSwitch);
    badge.style.color = st.warn ? '#ff9d5c' : (stage6TideHighApplied ? 'var(--ink)' : '#3ac0e0');
    badge.style.display = 'flex';
    badge.style.opacity = '1';
    badge.style.visibility = 'visible';
  }
}
window.updateStage6Tide = updateStage6Tide;

/* ---------------------------------------------------------
   ベルト・金の皿の門・滝・漂流瓶の毎フレーム更新
   --------------------------------------------------------- */

/** 金の皿の門の開閉を反映する */
function stage6ApplyGoldGate(open: boolean): void {
  if (open === stage6GoldGateOpen) return;
  stage6GoldGateOpen = open;
  if (open) {
    if (stage6GoldGateHandle) {
      removeRemovableWallSegment(stage6GoldGateHandle);
      stage6GoldGateHandle = null;
    }
    if (stage6GoldGatePanel) stage6GoldGatePanel.visible = true; // 判定は開き、板は沈んで消える
    const player = window.player;
    if (player) {
      const gateX = cellToWorldX(SUSHI_GATE_RING_CELL.c);
      const gateZ = cellToWorldZ(SUSHI_GATE_RING_CELL.r);
      if (Math.hypot(player.position.x - gateX, player.position.z - gateZ) < 11) {
        if (typeof window.SFX !== 'undefined' && typeof window.SFX.fanfare === 'function') window.SFX.fanfare();
        if (typeof window.showToast === 'function') window.showToast('金の皿。厨房の門が開いた');
      }
    }
  } else {
    const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;
    const wallThick = typeof window.WALL_THICKNESS === 'number' ? window.WALL_THICKNESS : 0.5;
    stage6GoldGateHandle = addRemovableWallSegment(
      cellToWorldX(SUSHI_GATE_RING_CELL.c), (cellToWorldZ(6) + cellToWorldZ(7)) / 2, cellConst, wallThick, { riseIn: true }
    );
    if (stage6GoldGatePanel) stage6GoldGatePanel.visible = true; // 判定は閉じ、板はせり上がる
  }
}

/** 金の皿門の板だけを沈下/せり上がりさせる(素材は門専用なので共有の心配なし) */
function updateStage6GoldGatePanel(dt: number): void {
  const panel = stage6GoldGatePanel;
  if (!panel) return;
  const target = stage6GoldGateOpen ? 0 : 1;
  const step = Math.max(0, dt) / 0.45;
  if (stage6GoldGatePanelT < target) stage6GoldGatePanelT = Math.min(target, stage6GoldGatePanelT + step);
  else if (stage6GoldGatePanelT > target) stage6GoldGatePanelT = Math.max(target, stage6GoldGatePanelT - step);
  const t = stage6GoldGatePanelT;
  const eased = t * t * (3 - 2 * t);
  panel.visible = eased > 0.02;
  panel.position.y = -0.85 + eased * 1.8; // 閉:0.95 / 開:-0.85(床下)
}

/** プレイヤーが厨房の中にいるか(門が閉まっても中に閉じ込めないため) */
function stage6PlayerInKitchen(): boolean {
  const player = window.player;
  if (!player) return false;
  const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;
  const minX = cellToWorldX(4) - cellConst / 2, maxX = cellToWorldX(6) + cellConst / 2;
  const minZ = cellToWorldZ(4) - cellConst / 2, maxZ = cellToWorldZ(6) + cellConst / 2;
  return player.position.x >= minX && player.position.x <= maxX
    && player.position.z >= minZ && player.position.z <= maxZ;
}

/** ステージ6のベルトまわりを進める(毎フレーム呼び出す) */
function updateStage6Belt(dt: number = 0.016): void {
  if (!stage6BeltActive || !stage6BeltLoop) return;
  if (typeof currentStageNo === 'undefined' || currentStageNo !== 6 || currentMapMode !== 'stage') return;
  updateStage6GoldGatePanel(dt); // 門板の沈下は会話中も見た目だけ進める
  if (typeof window.dialogueOpen !== 'undefined' && window.dialogueOpen) return;
  if (typeof window.confirmDialogOpen !== 'undefined' && window.confirmDialogOpen) return;
  if (window.battleState) return;
  const player = window.player;
  if (!player) return;
  const loop = stage6BeltLoop;
  const now = Date.now();
  // 反転時計は dt 積算。実時間だと会話・戦闘中に反転時刻を過ぎ、再開直後に予告なしで逆になる。
  stage6BeltElapsedMs += Math.max(0, dt) * 1000;
  const elapsed = stage6BeltElapsedMs;

  // 2階: 一定時間ごとにベルトの向きが逆になる(5秒前に知らせる)
  if (stage6Floor === 2) {
    const dir = stage6BeltDirectionAt(elapsed);
    if (dir.warn && stage6BeltWarnedFlip !== dir.flipIndex) {
      stage6BeltWarnedFlip = dir.flipIndex;
      if (typeof window.SFX !== 'undefined' && typeof window.SFX.shipWhistle === 'function') window.SFX.shipWhistle();
      if (typeof window.showToast === 'function') window.showToast('ベルトの向きが逆になる');
    }
    if (dir.dirSign !== stage6BeltDirSign) {
      stage6BeltDirSign = dir.dirSign;
      if (typeof window.showToast === 'function') window.showToast('ベルトの向きが逆になった');
    }
  }

  // ベルトの筋を押し流しの向きへ動かす(流れの向きが分かるように)
  stage6BeltStripePhase += dt * STAGE6_BELT_SPEED * 0.6 * stage6BeltDirSign; // 向き込みで積算し反転で跳ばない
  for (const s of stage6BeltStripes) {
    if (s.mesh) s.mesh.position.x = stage6BeltStripeOffset(s.base, stage6BeltStripePhase, stage6BeltDirSign, s.len);
  }

  // 皿を進める
  for (const plate of stage6Plates) {
    plate.s = ((plate.s + stage6BeltDirSign * STAGE6_BELT_SPEED * dt) % loop.total + loop.total) % loop.total;
    const pos = stage6BeltPointAt(loop, plate.s);
    if (plate.mesh) {
      plate.mesh.position.set(pos.x, 0.08, pos.z);
      // 2026/12/14 修正(同系統点検): 角で皿の向きが90度いきなり
      // 変わっていたため、目標の向きへなめらかに寄せる。
      const targetAngle = Math.atan2(pos.dx * stage6BeltDirSign, pos.dz * stage6BeltDirSign);
      let diff = targetAngle - plate.mesh.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      plate.mesh.rotation.y += diff * (1 - Math.exp(-7 * dt));
    }
    if (plate.kind === 'enemy' && plate.enemy && plate.enemy.alive && plate.enemy.mesh) {
      plate.enemy.mesh.position.x = pos.x;
      plate.enemy.mesh.position.z = pos.z;
      plate.enemy.homeX = pos.x;
      plate.enemy.homeZ = pos.z;
      if (plate.enemy.wanderTarget && typeof plate.enemy.wanderTarget.set === 'function') {
        plate.enemy.wanderTarget.set(pos.x, 0, pos.z);
      }
      const enemyTarget = Math.atan2(pos.dx * stage6BeltDirSign, pos.dz * stage6BeltDirSign);
      let enemyDiff = enemyTarget - plate.enemy.mesh.rotation.y;
      while (enemyDiff > Math.PI) enemyDiff -= Math.PI * 2;
      while (enemyDiff < -Math.PI) enemyDiff += Math.PI * 2;
      plate.enemy.mesh.rotation.y += enemyDiff * (1 - Math.exp(-7 * dt));
    }
    if (plate.kind === 'chest' && stage6ChestPlateChest && !stage6ChestPlateChest.opened && stage6ChestPlateChest.mesh) {
      stage6ChestPlateChest.mesh.position.set(pos.x, 0.14, pos.z);
      if (plate.mesh) stage6ChestPlateChest.mesh.rotation.y = plate.mesh.rotation.y;
      // 2026/12/14 修正(最終全点検): 宝箱の丸型障害物が出現位置に残り続け、
      // 輪の途中に見えない壁ができていた。見た目と一緒に運ぶ。
      if (stage6ChestPlateChest.obstacle) {
        stage6ChestPlateChest.obstacle.x = pos.x;
        stage6ChestPlateChest.obstacle.z = pos.z;
      }
    }
    // 2026/12/16 修正(モーション点検ループ20): 食材が取得瞬間に二値消失
    // していた。取得条件・報酬は即時確定のまま、皿の上で持ち上げながら
    // 縮めて消す(ベルト停止中は皿と一緒に止まる)。
    if (plate.kind === 'ingredient' && plate.taken
      && typeof plate.foodExit01 === 'number' && plate.foodMesh) {
      plate.foodExit01 = Math.min(1,
        plate.foodExit01 + Math.max(0, dt) / STAGE6_PLATE_FOOD_EXIT_SEC);
      const scale = stage6PlateFoodExitScale01(plate.foodExit01);
      plate.foodMesh.scale.setScalar(Math.max(0.001, scale));
      plate.foodMesh.position.y = (1 - scale) * 0.5;
      if (plate.foodExit01 >= 1) {
        plate.foodExit01 = undefined;
        plate.foodMesh.visible = false;
        plate.foodMesh.scale.setScalar(1);
        plate.foodMesh.position.y = 0;
      }
    }
    if (plate.kind === 'ingredient' && !plate.taken) {
      const dist = Math.hypot(player.position.x - pos.x, player.position.z - pos.z);
      if (dist < 1.3) {
        plate.taken = true;
        plate.foodExit01 = 0;
        if (plate.foodMesh) plate.foodMesh.visible = true;
        if (typeof window.grantFieldHarvest === 'function') window.grantFieldHarvest('vegetable', 1);
        if (typeof window.SFX !== 'undefined' && typeof window.SFX.pickup === 'function') window.SFX.pickup();
        if (typeof window.showToast === 'function') window.showToast('お皿の やさいを もらった！');
        if (typeof window.saveGame === 'function') window.saveGame(false);
      }
    }
  }

  // 金の皿の門(2階)
  if (stage6Floor === 2) {
    const gold = stage6Plates.find(p => p.kind === 'gold');
    if (gold) {
      // 猶予もベルト時計(dt積算)で測る。実時間だと会話中に猶予が切れて復帰直後に門が閉じる
      if (stage6GoldPlateInWindow(gold.s, stage6GoldGateS, loop.total)) stage6GoldGateLastInWindowAt = elapsed;
      const open = stage6GoldPlateInWindow(gold.s, stage6GoldGateS, loop.total)
        || elapsed - stage6GoldGateLastInWindowAt <= STAGE6_GOLD_GATE_GRACE_MS
        || stage6PlayerInKitchen();
      stage6ApplyGoldGate(open);
      // 金の皿が近づいたら門の板の発光を強めて「もうすぐ開く」ことを示す
      if (stage6GoldGatePanel && stage6GoldGatePanel.material) {
        const dist = stage6BeltCircDist(gold.s, stage6GoldGateS, loop.total);
        stage6GoldGatePanel.material.emissiveIntensity = stage6GoldGateGlow(dist);
      }
    }
  }

  // ベルトで運ぶ。チョコの川と重なる区間(1階の行2)では川の流れが運ぶため、
  // ベルトの運搬は重ねない(速さが二重になって速くなりすぎるのを防ぐ)。
  // 逆走防止は main.ts 側で川・ベルトの両方に効いている。
  const drift = stage6BeltDriftAt(loop, player.position.x, player.position.z, stage6BeltDirSign);
  const riverDrift = typeof (window as any).getChocoRiverDriftAt === 'function'
    ? (window as any).getChocoRiverDriftAt(player.position.x, player.position.z) : null;
  if (drift && !riverDrift) {
    if (!stage6BeltGuideShown) {
      stage6BeltGuideShown = true;
      if (typeof window.showToast === 'function') {
        window.showToast(stage6Floor === 1
          ? '回転寿司ベルト。乗ると運ばれる。横に歩くと降りられる'
          : '回転寿司ベルト。乗ると運ばれる。席の前で横に歩くと降りられる');
      }
    }
    applyStage6BeltDrift(player, drift, dt);
  }

  const keys = window.keys || {};

  // 漂流瓶(1階)
  if (stage6Floor === 1 && stage6Bottle) {
    const dist = Math.hypot(player.position.x - stage6Bottle.x, player.position.z - stage6Bottle.z);
    if (dist < 1.7) {
      if ((keys['z'] || keys['enter']) && performance.now() > stage6BottleInteractUntil) {
        stage6BottleInteractUntil = performance.now() + 900;
        stage6OpenBottle();
      } else if (performance.now() > stage6Bottle.hintUntil) {
        stage6Bottle.hintUntil = performance.now() + 2400;
        if (typeof window.showToast === 'function') window.showToast(`${interactPressLabel()} 漂流瓶をあける`);
      }
    }
  }

  // 滝の裏(2階): 音→近づく→Zで裏へ
  if (stage6Floor === 2 && stage6Waterfall) {
    const wf = stage6Waterfall;
    if (wf.mesh && wf.mesh.userData.fallMesh) {
      // 環境時計基準(会話・メニュー・戦闘復帰時に滝の位相が跳ばない)
      const envSec = (typeof (window as any).fieldEnvTimeSec === 'function')
        ? (window as any).fieldEnvTimeSec() : performance.now() / 1000;
      wf.mesh.userData.fallMesh.material.opacity = 0.5 + Math.sin(envSec * 4) * 0.08;
    }
    const dist = Math.hypot(player.position.x - wf.x, player.position.z - wf.z);
    if (dist < 7 && dist >= 2.4 && performance.now() > wf.soundUntil) {
      wf.soundUntil = performance.now() + 7000;
      if (typeof window.showToast === 'function') window.showToast('……水の音がする');
    }
    if (dist < 2.4) {
      // はしごで戻った直後は着地点が滝の判定範囲内のため、Z押しっぱなしで即再入場させない
      const ladderLatched = typeof (window as any).returnLadderKeyLatched === 'function' && (window as any).returnLadderKeyLatched();
      if ((keys['z'] || keys['enter']) && !ladderLatched && performance.now() > stage6BeltInteractUntil) {
        stage6BeltInteractUntil = performance.now() + 900;
        player.position.set(wf.landingX, 0, wf.landingZ);
        if (typeof (window as any).snapFieldFollowersBehindPlayer === 'function') (window as any).snapFieldFollowersBehindPlayer();
        if (typeof window.SFX !== 'undefined' && typeof window.SFX.surprisePop === 'function') window.SFX.surprisePop();
        if (typeof window.showToast === 'function') window.showToast('滝の裏に 小さな部屋があった！');
      } else if (performance.now() > wf.hintUntil) {
        wf.hintUntil = performance.now() + 2400;
        if (typeof window.showToast === 'function') window.showToast(`${interactPressLabel()} 滝の裏を調べる`);
      }
    }
  }
}
window.updateStage6Belt = updateStage6Belt;
