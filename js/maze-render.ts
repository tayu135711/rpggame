/* =========================================================
   maze-render.js — 迷路: プロシージャルテクスチャ・松明・座標変換・ミニマップ
   (旧 maze.js を分割 / 2026/08/03 リファクタ)
   依存: THREE, config.js
   読み込み順: config.js → ... → models-*.js(旧models.js。2026/08/11分割: common→trainer→scenery→stage1→stage2-3→stage4-5→stage6〜9→enemy-types) →
        maze-render.js → maze-generate.js → maze-stage1〜5.js → party.js → ...
========================================================= */

/* ---- 共有マテリアル ---- */
const wallMat = new THREE.MeshStandardMaterial({ color: 0x8a7863, flatShading: true, roughness: 1 });

/** フィールド敵が参照するモンスター定義の最小形 */
interface MazeEnemyType extends EnemyTypeLike {
  name: string;
  baseHp: number;
  atk?: number;
  build: (opts?: Record<string, unknown>) => any;
  element?: ElementKey;
  fleeResistance?: number;
  battleScale?: number;
}

/** 迷路上で管理する敵個体の共通形 */
interface MazeEnemy {
  mesh: any;
  type: MazeEnemyType;
  hp: number;
  maxHp: number;
  alive: boolean;
  isBoss?: boolean;
  isGuardBoss?: boolean;
  isMimic?: boolean;
  wasChasing?: boolean;
  visionRange?: number;
  visionAngle?: number;
  wanderTarget?: any;
  wanderTimer: number;
  isDiscountSticker?: boolean;
  chaseSpeedMult?: number;
  displayLevel?: number;
  enemyTypeIdx?: number;
  [key: string]: unknown;
}

interface MazeChest {
  mesh: any;
  opened: boolean;
  promptAnswered?: boolean;
  isGolden: boolean;
  id: string | null;
  isMimic: boolean;
  isBossReward: boolean;
}

interface MazeBossGate {
  mesh: any;
  x: number | null;
  z: number | null;
  triggered: boolean;
  promptOpen: boolean;
  promptAnswered: boolean;
  kind: string;
  label: string;
  desc: string;
  nextAction: () => void;
}

interface MazeSwitchButton {
  mesh: any;
  x: number;
  z: number;
  groupId: string | number;
  pressed: boolean;
  id?: string | null;
}

interface MazeSwitchGate {
  handle: any;
  groupId: string | number;
  requiredCount: number;
  opened: boolean;
}

interface MazeStageSecret {
  x: number;
  z: number;
  mesh: any;
  resolved: boolean;
  kind?: string;
  id?: string | null;
  allowedIndices?: number[];
  [key: string]: unknown;
}

interface MazeHealSpot {
  mesh: any;
  promptOpen: boolean;
  promptAnswered: boolean;
}

interface MazeCorridorEntrance {
  mesh: any;
  stageNo: number;
  spawnY: number;
  promptOpen?: boolean;
  promptAnswered?: boolean;
}

interface MazeVillagerNPC {
  mesh: any;
  dialogueLines: any;
  cooldownUntil: number;
}

/* ---------------------------------------------------------
   苔むした石だたみ風テクスチャ (プロシージャル生成・外部画像なし)
--------------------------------------------------------- */
function createStoneTexture(mossy: boolean): any {
  const size = 256;
  const cvs  = document.createElement('canvas');
  cvs.width = size; cvs.height = size;
  const ctx = cvs.getContext('2d');
  if (!ctx) return null;

  // ベースの石色
  ctx.fillStyle = '#6b6459';
  ctx.fillRect(0, 0, size, size);

  // 石ブロックの目地(レンガ状にずらして配置)
  const blockSize = 32;
  ctx.strokeStyle = 'rgba(38,33,27,0.55)';
  ctx.lineWidth = 3;
  for (let y = 0; y < size; y += blockSize) {
    const offset = ((y / blockSize) % 2 === 0) ? 0 : blockSize / 2;
    for (let x = -blockSize; x < size + blockSize; x += blockSize) {
      ctx.strokeRect(x + offset, y, blockSize, blockSize);
    }
  }

  // 石のムラ(明暗のパッチで質感を出す)
  for (let i = 0; i < 150; i++) {
    const x = Math.random() * size, y = Math.random() * size;
    const r = 3 + Math.random() * 9;
    ctx.fillStyle = Math.random() < 0.5 ? 'rgba(28,24,20,0.18)' : 'rgba(160,150,130,0.14)';
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }

  // 苔(緑の斑点)。下寄り・すきま寄りに多めに配置してリアルさを出す
  if (mossy) {
    for (let i = 0; i < 100; i++) {
      const x = Math.random() * size;
      const y = size * 0.35 + Math.random() * size * 0.65;
      const r = 2 + Math.random() * 7;
      const g = 90 + Math.floor(Math.random() * 60);
      ctx.fillStyle = `rgba(35, ${g}, 40, ${0.25 + Math.random() * 0.35})`;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(cvs);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

const wallStoneTexture = createStoneTexture(true);
if (wallStoneTexture) {
  wallStoneTexture.repeat.set(1.4, 1);
  wallMat.map = wallStoneTexture;
  wallMat.needsUpdate = true;
}

const mazeColsConst = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 15;
const mazeRowsConst = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 15;
const mazeCellConst = typeof window.CELL === 'number' ? window.CELL : 4;

const mazeFloorTexture = createStoneTexture(true);
if (mazeFloorTexture) {
  mazeFloorTexture.repeat.set(mazeColsConst * 0.9, mazeRowsConst * 0.9);
}
const mazeFloorMat = new THREE.MeshStandardMaterial({ map: mazeFloorTexture || undefined, roughness: 1 });
let mazeFloorMesh: any = null;

/** 迷路の広さに合わせた苔石だたみの床を敷く (ステージ開始時に呼ぶ)
 * 2026/09/09 修正(ダンジョン探索刷新 Phase2): 以前はスクリプト読み込み時に一度だけ
 * 計算したmazeColsConst/mazeRowsConst(常に9x9基準)を使っていたため、
 * ステージごとに迷路サイズを変えても床の広さが9x9のまま変わらなかった。
 * 呼び出し時点のwindow.MAZE_COLS/MAZE_ROWSを毎回読み直し、床のテクスチャ繰り返し数・
 * ジオメトリの両方をそのステージのサイズに合わせる。 */
function setupMazeFloor(): void {
  const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : mazeColsConst;
  const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : mazeRowsConst;
  if (mazeFloorTexture) {
    mazeFloorTexture.repeat.set(cols * 0.9, rows * 0.9);
  }
  const geo = new THREE.PlaneGeometry(cols * mazeCellConst + 2, rows * mazeCellConst + 2);
  mazeFloorMesh = new THREE.Mesh(geo, mazeFloorMat);
  mazeFloorMesh.rotation.x = -Math.PI / 2;
  mazeFloorMesh.position.y = 0.01; // 地面との重なり(Zファイティング)を防ぐ
  mazeFloorMesh.receiveShadow = true;
  if (window.scene) window.scene.add(mazeFloorMesh);
  stageDecorations.push(mazeFloorMesh);
  const landmarkFn = (window as any).spawnStageThemeLandmark;
  if (typeof landmarkFn === 'function') landmarkFn(cols, rows);
}

/* ---- シーン上のオブジェクトリスト (scene は main.js で定義) ---- */
const obstacles: any[]       = []; // 丸型障害物(当たり判定付き装飾岩など)
let   mazeWallMeshes: any[]  = [];
let   mazeWallColliders: MazeWallCollider[] = [];
let   stageDecorations: any[] = [];
let   torches: any[]          = [];
let   chests: MazeChest[]     = [];
let   chestInteractKeyWasDown = false;
let   chestHintUntil = 0;
let   healSpots: MazeHealSpot[] = []; // { mesh, active } — active=trueの間は発動済み(再度離れるとfalseに戻る)
let   bossGate: MazeBossGate | null = null;
let   stageSecrets: MazeStageSecret[] = [];
let   corridorEntrances: MazeCorridorEntrance[] = []; // 学びの回廊の入口 (2026/08/04 追加。16シート) { mesh, stageNo, opened }
let   villagerNPCs: MazeVillagerNPC[] = []; // ステージの村人NPC (2026/08/05 追加、試作) { mesh, dialogueLines, cooldownUntil }
let   currentMapMode: string  = 'stage'; // stage / bossArena
const enemies: MazeEnemy[]   = []; // { mesh, type, hp, maxHp, alive, isBoss, wanderTarget, wanderTimer }

// 2026/08/17 追加(バグ対策): ステージ/フロアが切り替わるたびに増える世代カウンター。
let   mazeSceneGeneration: number = 0;

/**
 * ステージ切り替え時に3Dバッファを解放する。
 */
function disposeStageGeometry(mesh: any): void {
  if (!mesh || typeof mesh.traverse !== 'function') return;
  mesh.traverse((obj: any) => {
    if (obj.geometry && typeof obj.geometry.dispose === 'function') obj.geometry.dispose();
  });
}

/**
 * 開封済みの宝箱ID一覧 (2026/07/25 追加)
 */
let openedChestIds: Set<string> = new Set<string>();

/**
 * 押下済みのスイッチボタンID一覧 (2026/09/11 追加)
 * openedChestIdsと同じ考え方: clearStageObjects()では消えないため、学びの回廊(鳥居)から
 * 戻ってステージが再セットアップされても、既に押したボタンは押されたまま復元できる。
 */
let pressedSwitchIds: Set<string> = new Set<string>();

// ものがたりアイテム (2026/07/27 追加。金の宝箱から手に入る、ステージクリアの証)
let storyItems: Set<string> = new Set<string>();

/**
 * ものがたりアイテムを1つ手に入れる。既に持っていれば何も起きない(2重取得防止)。
 */
function collectStoryItem(stageNo: number): { id: string; name: string; desc: string } | null {
  const item = (typeof window.STORY_ITEMS !== 'undefined') ? window.STORY_ITEMS[stageNo] : null;
  if (!item || storyItems.has(item.id)) return null;
  storyItems.add(item.id);
  return item;
}

/**
 * シード付き疑似乱数生成器 (mulberry32)。同じseedなら毎回同じ数列を返す。
 */
function mulberry32(seed: number): () => number {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * fn()の実行中だけ Math.random を指定seedの疑似乱数に差し替える。
 */
function withSeededRandom<T>(seed: number, fn: () => T): T {
  const original = Math.random;
  Math.random = mulberry32(seed);
  try {
    return fn();
  } finally {
    Math.random = original;
  }
}

/* ---------------------------------------------------------
   松明 (迷路の暗がりを照らす明かり)
--------------------------------------------------------- */
/** 松明1本分のモデル+点光源をまとめて生成する */
function buildTorch(): any {
  const g = new THREE.Group();

  const poleMat = new THREE.MeshStandardMaterial({ color: 0x3a2a1a, flatShading: true });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 1.1, 6), poleMat);
  pole.position.y = 0.55;
  g.add(pole);

  const bowlMat = new THREE.MeshStandardMaterial({ color: 0x2a2420, flatShading: true });
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.08, 0.14, 8), bowlMat);
  bowl.position.y = 1.12;
  g.add(bowl);

  // 炎 (内側は明るい黄・外側はオレンジの2層 — ブルーム(発光)がかかる明るさにしてある)
  const flameOuter = new THREE.Mesh(
    new THREE.ConeGeometry(0.13, 0.34, 8),
    new THREE.MeshBasicMaterial({ color: 0xff8a30 })
  );
  flameOuter.position.y = 1.34;
  g.add(flameOuter);

  const flameInner = new THREE.Mesh(
    new THREE.ConeGeometry(0.07, 0.22, 8),
    new THREE.MeshBasicMaterial({ color: 0xffe45e })
  );
  flameInner.position.y = 1.32;
  g.add(flameInner);

  // 2026/09/08 修正: 「マップが暗すぎる」との指摘で、松明の明るさ・届く距離を拡張
  // (intensity 1.1→1.35, distance 6.5→8.5, decay 2→1.7でなめらかな減衰に)
  const light = new THREE.PointLight(0xffaa55, 1.35, 8.5, 1.7);
  light.position.y = 1.3;
  g.add(light);

  g.userData.flameOuter = flameOuter;
  g.userData.flameInner = flameInner;
  g.userData.light      = light;
  g.userData.phase      = Math.random() * Math.PI * 2;

  return g;
}

/** 松明をワールド座標(x, z)に設置する */
function spawnTorch(x: number, z: number): void {
  const t = buildTorch();
  t.position.set(x, 0, z);
  if (window.scene) window.scene.add(t);
  torches.push(t);
}

/** 松明の炎のゆらぎアニメーション(毎フレーム呼び出す) */
function updateTorches(): void {
  if (torches.length === 0) return;
  const t0 = performance.now() / 1000;
  for (const torch of torches) {
    const phase = torch.userData.phase;
    const flick = Math.sin(t0 * 9 + phase) * 0.5 + Math.sin(t0 * 17 + phase) * 0.3;
    const s = 1 + flick * 0.12;
    torch.userData.flameOuter.scale.set(s, 1 + flick * 0.18, s);
    torch.userData.flameInner.scale.set(s, 1 + flick * 0.18, s);
    torch.userData.light.intensity = 1.0 + flick * 0.35;
  }
}

/* ---------------------------------------------------------
   座標変換ヘルパー
--------------------------------------------------------- */
function cellToWorldX(c: number): number {
  const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 15;
  const cell = typeof window.CELL === 'number' ? window.CELL : 4;
  return (c - (cols - 1) / 2) * cell;
}
function cellToWorldZ(r: number): number {
  const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 15;
  const cell = typeof window.CELL === 'number' ? window.CELL : 4;
  return (r - (rows - 1) / 2) * cell;
}
/** ワールド座標→迷路のマス目(行・列)に変換する (ミニマップ探索判定用) */
function worldToCell(x: number, z: number): { c: number; r: number } {
  const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 15;
  const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 15;
  const cell = typeof window.CELL === 'number' ? window.CELL : 4;
  return {
    c: Math.round(x / cell + (cols - 1) / 2),
    r: Math.round(z / cell + (rows - 1) / 2),
  };
}

/* ---------------------------------------------------------
   ミニマップ (じわじわ開放方式)
--------------------------------------------------------- */
const minimapWrapEl       = document.getElementById('minimap-wrap') as HTMLElement | null;
const minimapFloorLabelEl = document.getElementById('minimap-floor-label') as HTMLElement | null;
const minimapCanvas       = document.getElementById('minimap-canvas') as HTMLCanvasElement | null;
const minimapCtx          = minimapCanvas ? minimapCanvas.getContext('2d') : null;
const minimapZoomOverlay  = document.getElementById('minimap-zoom-overlay') as HTMLElement | null;
const minimapZoomCanvas   = document.getElementById('minimap-zoom-canvas') as HTMLCanvasElement | null;
const minimapZoomCtx      = minimapZoomCanvas ? minimapZoomCanvas.getContext('2d') : null;

let currentMazeGrid: MazeCell[][] | null = null;   // setupStage時点の grid (壁情報)
let exploredCells: boolean[][]   = [];     // [r][c] = true/false (訪れたことがあるか)
let minimapZoomOpen: boolean  = false;
/** 現在挑戦中のステージ番号 */
let currentStageNo: number | null   = null;
/** つかまえるの残り回数 */
let captureUsesLeft: number  = typeof window.MAX_CAPTURE_USES === 'number' ? window.MAX_CAPTURE_USES : 3;

const btnMinimapZoom = document.getElementById('btn-minimap-zoom');
if (btnMinimapZoom) {
  btnMinimapZoom.addEventListener('click', () => {
    minimapZoomOpen = true;
    if (minimapZoomOverlay) minimapZoomOverlay.style.display = 'flex';
    renderMinimap();
  });
}
const btnMinimapZoomClose = document.getElementById('btn-minimap-zoom-close');
if (btnMinimapZoomClose) {
  btnMinimapZoomClose.addEventListener('click', () => {
    minimapZoomOpen = false;
    if (minimapZoomOverlay) minimapZoomOverlay.style.display = 'none';
  });
}

/** ステージ開始時に呼び出す。探索状況をリセットしてミニマップを表示する */
function resetExploration(grid: MazeCell[][], stageLabel: string): void {
  currentMazeGrid = grid;
  exploredCells = [];
  const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 15;
  const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 15;
  for (let r = 0; r < rows; r++) exploredCells.push(new Array(cols).fill(false));
  if (exploredCells[0]) exploredCells[0][0] = true; // スタート地点はあらかじめ見えている
  if (minimapFloorLabelEl) minimapFloorLabelEl.textContent = stageLabel;
  if (minimapWrapEl) minimapWrapEl.style.display = 'flex';
  renderMinimap();
}

/** プレイヤーの現在位置に応じて探索マスを更新する(毎フレーム呼び出す) */
function updateExploration(): void {
  if (!currentMazeGrid || !window.player) return;
  const { r, c } = worldToCell(window.player.position.x, window.player.position.z);
  const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 15;
  const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 15;
  if (r < 0 || r >= rows || c < 0 || c >= cols) return;
  if (exploredCells[r] && !exploredCells[r][c]) {
    exploredCells[r][c] = true;
  }
  renderMinimap();
}

/** 1つのcanvasにミニマップを描画する共通処理 */
function drawMinimapOn(ctx: CanvasRenderingContext2D | null, size: number): void {
  if (!ctx || !currentMazeGrid) return;
  const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 15;
  const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 15;
  // 2026/09/09 修正(ダンジョン探索刷新 Phase2): cols===rows前提でcell = size / cols を
  // 縦横共通に使っていたため、縦横比の違うステージ(例: 15x5の渓谷型)だとマス目が
  // 正方形からつぶれた長方形になり見づらかった。Math.max(cols, rows)基準の正方形マス目
  // で描画し、余白はoffsetX/offsetYで中央寄せする。
  const cell = size / Math.max(cols, rows);
  const offsetX = (size - cols * cell) / 2;
  const offsetY = (size - rows * cell) / 2;
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = '#0c0a10';
  ctx.fillRect(0, 0, size, size);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!exploredCells[r] || !exploredCells[r]![c]) continue;
      const x = offsetX + c * cell, y = offsetY + r * cell;

      ctx.fillStyle = '#5a4c3e';
      ctx.fillRect(x, y, cell, cell);

      const wcell = currentMazeGrid?.[r]?.[c];
      if (wcell && wcell.walls) {
        ctx.strokeStyle = '#f0e6cc';
        ctx.lineWidth = Math.max(1, cell * 0.1);
        ctx.beginPath();
        if (wcell.walls.N) { ctx.moveTo(x, y);        ctx.lineTo(x + cell, y); }
        if (wcell.walls.S) { ctx.moveTo(x, y + cell);  ctx.lineTo(x + cell, y + cell); }
        if (wcell.walls.E) { ctx.moveTo(x + cell, y);  ctx.lineTo(x + cell, y + cell); }
        if (wcell.walls.W) { ctx.moveTo(x, y);         ctx.lineTo(x, y + cell); }
        ctx.stroke();
      }
    }
  }

  // 宝箱アイコン (見つけたマスのみ)
  chests.forEach(ch => {
    if (ch.opened || !ch.mesh) return;
    const { r, c } = worldToCell(ch.mesh.position.x, ch.mesh.position.z);
    if (r < 0 || r >= rows || c < 0 || c >= cols || !exploredCells[r] || !exploredCells[r][c]) return;
    const x = offsetX + c * cell + cell / 2, y = offsetY + r * cell + cell / 2;
    ctx.fillStyle = '#ffd24a';
    ctx.strokeStyle = '#2b1810';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x, y, cell * 0.16, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
  });

  // 回復地点アイコン (見つけたマスのみ)
  healSpots.forEach(spot => {
    if (!spot.mesh) return;
    const { r, c } = worldToCell(spot.mesh.position.x, spot.mesh.position.z);
    if (r < 0 || r >= rows || c < 0 || c >= cols || !exploredCells[r] || !exploredCells[r][c]) return;
    const x = offsetX + c * cell + cell / 2, y = offsetY + r * cell + cell / 2;
    ctx.fillStyle = '#6fe0d0';
    ctx.strokeStyle = '#0e5a50';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y - cell * 0.18);
    ctx.lineTo(x + cell * 0.14, y);
    ctx.lineTo(x, y + cell * 0.18);
    ctx.lineTo(x - cell * 0.14, y);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
  });

  // ボスアイコン (見つけたマスのみ)
  enemies.forEach(e => {
    if (!e.isBoss || !e.alive || !e.mesh) return;
    const { r, c } = worldToCell(e.mesh.position.x, e.mesh.position.z);
    if (r < 0 || r >= rows || c < 0 || c >= cols || !exploredCells[r] || !exploredCells[r][c]) return;
    const x = offsetX + c * cell + cell / 2, y = offsetY + r * cell + cell / 2;
    ctx.fillStyle = '#ff4444';
    ctx.beginPath();
    ctx.moveTo(x, y - cell * 0.22);
    ctx.lineTo(x + cell * 0.2, y + cell * 0.16);
    ctx.lineTo(x - cell * 0.2, y + cell * 0.16);
    ctx.closePath();
    ctx.fill();
  });

  // 通常の敵も赤い点で表示する
  enemies.forEach(e => {
    if (e.isBoss || !e.alive || !e.mesh) return;
    const { r, c } = worldToCell(e.mesh.position.x, e.mesh.position.z);
    if (r < 0 || r >= rows || c < 0 || c >= cols || !exploredCells[r] || !exploredCells[r][c]) return;
    const x = offsetX + c * cell + cell / 2, y = offsetY + r * cell + cell / 2;
    ctx.fillStyle = '#ff5050';
    ctx.beginPath();
    ctx.arc(x, y, cell * 0.12, 0, Math.PI * 2);
    ctx.fill();
  });

  // プレイヤー(現在地は常に表示)
  if (window.player) {
    const { r: pr, c: pc } = worldToCell(window.player.position.x, window.player.position.z);
    const px = offsetX + pc * cell + cell / 2, py = offsetY + pr * cell + cell / 2;
    const angle = typeof playerAngle === 'number' ? playerAngle : 0;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(angle);
    ctx.fillStyle = '#4a90d9';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, -cell * 0.28);
    ctx.lineTo(cell * 0.18, cell * 0.2);
    ctx.lineTo(-cell * 0.18, cell * 0.2);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }
}

/** ミニマップ(小)と、開いていれば拡大表示も更新する */
function renderMinimap(): void {
  if (minimapCanvas) drawMinimapOn(minimapCtx, minimapCanvas.width);
  if (minimapZoomOpen && minimapZoomCanvas) drawMinimapOn(minimapZoomCtx, minimapZoomCanvas.width);
}

// 2026/08/28 追加: let宣言がwindowに自動で乗らないバグの一括修正(詳細はconfig.ts参照)
window.mazeSceneGeneration = mazeSceneGeneration;
