/* =========================================================
   maze-render.js — 迷路: プロシージャルテクスチャ・松明・座標変換・ミニマップ
   (旧 maze.js を分割 / 2026/08/03 リファクタ)
   依存: THREE, config.js
   読み込み順: config.js → ... → models-*.js(旧models.js。2026/08/11分割: common→trainer→scenery→stage1→stage2-3→stage4-5→stage6〜9→enemy-types) →
        maze-render.js → maze-generate.js → maze-stage1〜5.js → party.js → ...
========================================================= */

/* ---- 共有マテリアル ---- */
const wallMat = new THREE.MeshStandardMaterial({ color: 0x8a7863, flatShading: true, roughness: 1 });

/* ---------------------------------------------------------
   苔むした石だたみ風テクスチャ (プロシージャル生成・外部画像なし)
--------------------------------------------------------- */
function createStoneTexture(mossy) {
  const size = 256;
  const cvs  = document.createElement('canvas');
  cvs.width = size; cvs.height = size;
  const ctx = cvs.getContext('2d');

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
wallStoneTexture.repeat.set(1.4, 1);
wallMat.map = wallStoneTexture;
wallMat.needsUpdate = true;

const mazeFloorTexture = createStoneTexture(true);
mazeFloorTexture.repeat.set(MAZE_COLS * 0.9, MAZE_ROWS * 0.9);
const mazeFloorMat = new THREE.MeshStandardMaterial({ map: mazeFloorTexture, roughness: 1 });
let mazeFloorMesh = null;

/** 迷路の広さに合わせた苔石だたみの床を敷く (ステージ開始時に呼ぶ) */
function setupMazeFloor() {
  const geo = new THREE.PlaneGeometry(MAZE_COLS * CELL + 2, MAZE_ROWS * CELL + 2);
  mazeFloorMesh = new THREE.Mesh(geo, mazeFloorMat);
  mazeFloorMesh.rotation.x = -Math.PI / 2;
  mazeFloorMesh.position.y = 0.01; // 地面との重なり(Zファイティング)を防ぐ
  mazeFloorMesh.receiveShadow = true;
  scene.add(mazeFloorMesh);
  stageDecorations.push(mazeFloorMesh);
}

/* ---- シーン上のオブジェクトリスト (scene は main.js で定義) ---- */
const obstacles       = []; // 丸型障害物(当たり判定付き装飾岩など)
let   mazeWallMeshes  = [];
let   mazeWallColliders = [];
let   stageDecorations = [];
let   torches          = [];
let   chests          = [];
let   healSpots       = []; // { mesh, active } — active=trueの間は発動済み(再度離れるとfalseに戻る)
let   bossGate        = null;
let   stageSecrets    = [];
let   corridorEntrances = []; // 学びの回廊の入口 (2026/08/04 追加。16シート) { mesh, stageNo, opened }
let   villagerNPCs    = []; // ステージの村人NPC (2026/08/05 追加、試作) { mesh, dialogueLines, cooldownUntil }
let   currentMapMode  = 'stage'; // stage / bossArena
const enemies         = []; // { mesh, type, hp, maxHp, alive, isBoss, wanderTarget, wanderTimer }

// 2026/08/17 追加(バグ対策): ステージ/フロアが切り替わるたびに増える世代カウンター。
// clearStageObjects() の先頭でインクリメントされる。setTimeout()で予約した
// ストーリー演出などが、発火する前にプレイヤーが別のフロア/ステージ/島へ
// 移動していた場合に「誤って表示される」のを防ぐ目的で使う (story.js の
// scopedStoryTimeout() を参照)。
let   mazeSceneGeneration = 0;

/**
 * ステージ切り替え時に3Dバッファを解放する。
 * マテリアルは共有されているものがあるためここではgeometryだけを破棄し、
 * 共有マテリアルを壊さずに長時間プレイ時のGPUメモリ増加を抑える。
 */
function disposeStageGeometry(mesh) {
  if (!mesh || typeof mesh.traverse !== 'function') return;
  mesh.traverse(obj => {
    if (obj.geometry && typeof obj.geometry.dispose === 'function') obj.geometry.dispose();
  });
}

/**
 * 開封済みの宝箱ID一覧 (2026/07/25 追加)
 * 「一度開けたら二度と開けられない」を実現するため、開封済みの宝箱idを
 * ここに記録しておく。同じ階に再入場してもこのidの宝箱は出現しなくなる。
 * save.js でセーブデータにも含めて永続化する。
 */
let openedChestIds = new Set();

// ものがたりアイテム (2026/07/27 追加。金の宝箱から手に入る、ステージクリアの証)
let storyItems = new Set();

/**
 * ものがたりアイテムを1つ手に入れる。既に持っていれば何も起きない(2重取得防止)。
 * ボスの間を何度でも訪れられる場合でも、コイン/装備は毎回もらえるが
 * ものがたりアイテムは最初の1回だけ手に入る設計。
 * @param {number} stageNo
 * @returns {{id:string,name:string,desc:string}|null} 新しく手に入れたアイテム(無ければnull)
 */
function collectStoryItem(stageNo) {
  const item = (typeof STORY_ITEMS !== 'undefined') ? STORY_ITEMS[stageNo] : null;
  if (!item || storyItems.has(item.id)) return null;
  storyItems.add(item.id);
  return item;
}

/**
 * シード付き疑似乱数生成器 (mulberry32)。同じseedなら毎回同じ数列を返す。
 * 2026/07/25 追加: ステージのマップ・敵の初期配置・宝箱の位置を、
 * 再訪問しても毎回同じ「作り込まれたレベル」として固定するために使う。
 */
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * fn()の実行中だけ Math.random を指定seedの疑似乱数に差し替える。
 * 既存のgenerateMaze()や配置ループを一切書き換えずに、
 * そのステージ/階だけを毎回同じレイアウトにできる。
 */
function withSeededRandom(seed, fn) {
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
function buildTorch() {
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

  const light = new THREE.PointLight(0xffaa55, 1.1, 6.5, 2);
  light.position.y = 1.3;
  g.add(light);

  g.userData.flameOuter = flameOuter;
  g.userData.flameInner = flameInner;
  g.userData.light      = light;
  g.userData.phase      = Math.random() * Math.PI * 2;

  return g;
}

/** 松明をワールド座標(x, z)に設置する */
function spawnTorch(x, z) {
  const t = buildTorch();
  t.position.set(x, 0, z);
  scene.add(t);
  torches.push(t);
}

/** 松明の炎のゆらぎアニメーション(毎フレーム呼び出す) */
function updateTorches() {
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
function cellToWorldX(c) { return (c - (MAZE_COLS - 1) / 2) * CELL; }
function cellToWorldZ(r) { return (r - (MAZE_ROWS - 1) / 2) * CELL; }
/** ワールド座標→迷路のマス目(行・列)に変換する (ミニマップ探索判定用) */
function worldToCell(x, z) {
  return {
    c: Math.round(x / CELL + (MAZE_COLS - 1) / 2),
    r: Math.round(z / CELL + (MAZE_ROWS - 1) / 2),
  };
}

/* ---------------------------------------------------------
   ミニマップ (じわじわ開放方式)
   歩いて訪れたマスだけを地図上に表示する。ワイヤーフレームの
   迷路と違い、実際に足を運んでいない場所は真っ暗なまま。
--------------------------------------------------------- */
const minimapWrapEl       = document.getElementById('minimap-wrap');
const minimapFloorLabelEl = document.getElementById('minimap-floor-label');
const minimapCanvas       = document.getElementById('minimap-canvas');
const minimapCtx          = minimapCanvas ? minimapCanvas.getContext('2d') : null;
const minimapZoomOverlay  = document.getElementById('minimap-zoom-overlay');
const minimapZoomCanvas   = document.getElementById('minimap-zoom-canvas');
const minimapZoomCtx      = minimapZoomCanvas ? minimapZoomCanvas.getContext('2d') : null;

let currentMazeGrid = null;   // setupStage時点の grid (壁情報)
let exploredCells   = [];     // [r][c] = true/false (訪れたことがあるか)
let minimapZoomOpen  = false;
/** 現在挑戦中のステージ番号 (2026/07/24 追加: ボス撃破時の次ステージ解放を汎用化するため) */
let currentStageNo   = null;
/** つかまえるの残り回数 (2026/07/28 追加: ステージ出発のたびにMAX_CAPTURE_USESへリセット) */
let captureUsesLeft  = MAX_CAPTURE_USES;

document.getElementById('btn-minimap-zoom').addEventListener('click', () => {
  minimapZoomOpen = true;
  minimapZoomOverlay.style.display = 'flex';
  renderMinimap();
});
document.getElementById('btn-minimap-zoom-close').addEventListener('click', () => {
  minimapZoomOpen = false;
  minimapZoomOverlay.style.display = 'none';
});

/** ステージ開始時に呼び出す。探索状況をリセットしてミニマップを表示する */
function resetExploration(grid, stageLabel) {
  currentMazeGrid = grid;
  exploredCells = [];
  for (let r = 0; r < MAZE_ROWS; r++) exploredCells.push(new Array(MAZE_COLS).fill(false));
  exploredCells[0][0] = true; // スタート地点はあらかじめ見えている
  if (minimapFloorLabelEl) minimapFloorLabelEl.textContent = stageLabel;
  if (minimapWrapEl) minimapWrapEl.style.display = 'flex';
  renderMinimap();
}

/** プレイヤーの現在位置に応じて探索マスを更新する(毎フレーム呼び出す) */
function updateExploration() {
  if (!currentMazeGrid) return;
  const { r, c } = worldToCell(player.position.x, player.position.z);
  if (r < 0 || r >= MAZE_ROWS || c < 0 || c >= MAZE_COLS) return;
  if (!exploredCells[r][c]) {
    exploredCells[r][c] = true;
  }
  // 2026/08/04 修正(バグ): 以前は「新しいマスを見つけた時だけ」ミニマップを再描画していたため、
  // 既に解放済みのエリアを歩いているとプレイヤーのピンが古い位置のまま固まって見えるバグがあった。
  // プレイヤーの現在地は毎フレーム動くので、探索済みかどうかに関わらず常に再描画する。
  renderMinimap();
}

/** 1つのcanvasにミニマップを描画する共通処理 */
function drawMinimapOn(ctx, size) {
  if (!ctx || !currentMazeGrid) return;
  const cell = size / MAZE_COLS;
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = '#0c0a10';
  ctx.fillRect(0, 0, size, size);

  for (let r = 0; r < MAZE_ROWS; r++) {
    for (let c = 0; c < MAZE_COLS; c++) {
      if (!exploredCells[r][c]) continue;
      const x = c * cell, y = r * cell;

      ctx.fillStyle = '#5a4c3e';
      ctx.fillRect(x, y, cell, cell);

      const wcell = currentMazeGrid[r][c];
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

  // 宝箱アイコン (見つけたマスのみ)
  chests.forEach(ch => {
    if (ch.opened) return;
    const { r, c } = worldToCell(ch.mesh.position.x, ch.mesh.position.z);
    if (r < 0 || r >= MAZE_ROWS || c < 0 || c >= MAZE_COLS || !exploredCells[r][c]) return;
    const x = c * cell + cell / 2, y = r * cell + cell / 2;
    ctx.fillStyle = '#ffd24a';
    ctx.strokeStyle = '#2b1810';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x, y, cell * 0.16, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
  });

  // 回復地点アイコン (見つけたマスのみ)
  healSpots.forEach(spot => {
    const { r, c } = worldToCell(spot.mesh.position.x, spot.mesh.position.z);
    if (r < 0 || r >= MAZE_ROWS || c < 0 || c >= MAZE_COLS || !exploredCells[r][c]) return;
    const x = c * cell + cell / 2, y = r * cell + cell / 2;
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
    if (!e.isBoss || !e.alive) return;
    const { r, c } = worldToCell(e.mesh.position.x, e.mesh.position.z);
    if (r < 0 || r >= MAZE_ROWS || c < 0 || c >= MAZE_COLS || !exploredCells[r][c]) return;
    const x = c * cell + cell / 2, y = r * cell + cell / 2;
    ctx.fillStyle = '#ff4444';
    ctx.beginPath();
    ctx.moveTo(x, y - cell * 0.22);
    ctx.lineTo(x + cell * 0.2, y + cell * 0.16);
    ctx.lineTo(x - cell * 0.2, y + cell * 0.16);
    ctx.closePath();
    ctx.fill();
  });

  // 2026/08/03 追加: 通常の敵も赤い点で表示する(今まではボスしか出ておらず、
  // 「マップに敵がいることが分からない」という指摘があったため)
  enemies.forEach(e => {
    if (e.isBoss || !e.alive) return;
    const { r, c } = worldToCell(e.mesh.position.x, e.mesh.position.z);
    if (r < 0 || r >= MAZE_ROWS || c < 0 || c >= MAZE_COLS || !exploredCells[r][c]) return;
    const x = c * cell + cell / 2, y = r * cell + cell / 2;
    ctx.fillStyle = '#ff5050';
    ctx.beginPath();
    ctx.arc(x, y, cell * 0.12, 0, Math.PI * 2);
    ctx.fill();
  });

  // プレイヤー(現在地は常に表示)
  const { r: pr, c: pc } = worldToCell(player.position.x, player.position.z);
  const px = pc * cell + cell / 2, py = pr * cell + cell / 2;
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(playerAngle);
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

/** ミニマップ(小)と、開いていれば拡大表示も更新する */
function renderMinimap() {
  if (minimapCanvas) drawMinimapOn(minimapCtx, minimapCanvas.width);
  if (minimapZoomOpen && minimapZoomCanvas) drawMinimapOn(minimapZoomCtx, minimapZoomCanvas.width);
}
