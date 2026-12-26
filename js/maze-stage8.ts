/* =========================================================
   maze-stage8.js — ステージ8: パン屋さんの島
   (2026/08/06 新規追加)
   依存: maze-render.js, maze-generate.js
   テーマ: パン。きつね色〜黄金色主体の、これまでにない
   あたたかい配色でシリーズにアクセントをつける。
========================================================= */

/* ---------------------------------------------------------
   ステージ8: パン屋さんの島
   雑魚はパン料理系5種、ボスは「大あくびフランスパン将軍」。
--------------------------------------------------------- */
const STAGE8_VILLAGE_SEED: number = 880400;
const STAGE8_F1_SEED: number = 880401;
const STAGE8_F2_SEED: number = 880402;
let   stage8Floor: number     = 1;

/** 2026/09/03 追加: ステージ8ボス部屋のステルス警告用。ボスゲートの座標を控えておき、
 * 毎フレーム距離をチェックして「そっと近づこう」の警告テキストを2段階で出す。
 * 実際の戦闘トリガーは既存のボスゲート(確認ダイアログ)のままで、ここでは
 * テキスト表示のみを行う(共有の敵AI/追跡ロジックには一切手を入れない)。 */
let stage8GuardGateX: number | null = null;
let stage8GuardGateZ: number | null = null;
let stage8GuardHintTier: number = 0; // 0:圏外 1:注意 2:危険

/* ---------------------------------------------------------
   迷宮再設計 Phase 3 (2026/12/09 追加): 発酵・食べられる壁・焼き色
   1階「パンの棚」: 窯の熱で壁が膨らみ、20秒ごとに近道のパターンA/Bが
   入れ替わる (本線はどちらのパターンでも必ず通れる)。パンの壁は
   調べると食べられて近道が開く (1回の入場で3回まで。入り直すと回復)。
   小麦粉の足跡の先に隠しの棚、窯の裏の壁を食べると家具「窯の置物」。
   2階「窯の中」9x11: 膨らむ壁の応用＋焼き色の順番 (うすい→きつね色→
   こんがり。順番は1階の棚の焼き色で分かる。間違えてもリセットのみ)。
   改変3つ (扉ずらし・一方通行近道・ボス前は発酵室=静かな間+回復。
   発酵室では壁は止まっている)。
--------------------------------------------------------- */

/** 発酵でパターンが入れ替わる周期 (秒) */
const STAGE8_FERMENT_PERIOD_SEC = 20;
/** 1回の入場でパンの壁を食べられる回数 */
const STAGE8_EAT_MAX_PER_ENTRY = 3;

/**
 * 閉じようとしている発酵壁の矩形に、主人公の体が重なっているか (純粋関数)。
 * 壁はセル1辺分 (CELL=5) の長さがあるため、中心からの距離だけで判定すると、
 * 端寄りを横切っている主人公の位置に壁が閉じてめり込む。壁矩形を主人公の
 * 壁判定半径0.4と小さな余白0.15で広げ、その中では閉じない。
 */
function stage8FermentWallBlockedByPlayer(
  px: number,
  pz: number,
  wall: { cx: number; cz: number; w: number; d: number },
): boolean {
  const clearance = 0.55;
  return Math.abs(px - wall.cx) <= wall.w / 2 + clearance
    && Math.abs(pz - wall.cz) <= wall.d / 2 + clearance;
}
if (typeof window !== 'undefined') (window as any).stage8FermentWallBlockedByPlayer = stage8FermentWallBlockedByPlayer;

interface Stage8Edge { r: number; c: number; dir: 'E' | 'S' }
interface Stage8FermentEdgeState extends Stage8Edge {
  cx: number; cz: number; w: number; d: number;
  handle: MazeRemovableWallHandle | null;
  pendingClose: boolean;
  swellT: number; // 閉じる壁の膨らみアニメーション (0..1、1で完了)
}
interface Stage8EdibleWall {
  id: string;
  kind: 'shortcut' | 'kiln';
  cx: number; cz: number;
  handle: MazeRemovableWallHandle;
  eaten: boolean;
}

let stage8Ferment: {
  pattern: 'A' | 'B';
  timer: number;
  edges: Stage8FermentEdgeState[];
  roomX: number | null; // 発酵室 (2階のボス前。壁が止まる範囲の中心)
  roomZ: number | null;
  roomHintShown: boolean;
} | null = null;
let stage8EdibleWalls: Stage8EdibleWall[] = [];
let stage8EatState: { eatsLeft: number; eatenIds: string[] } = { eatsLeft: STAGE8_EAT_MAX_PER_ENTRY, eatenIds: [] };
let stage8BakeShelfPos: { x: number; z: number } | null = null;
let stage8KilnRoom: { x: number; z: number; granted: boolean } | null = null;
let stage8FlourHintPos: { x: number; z: number } | null = null;
let stage8FlourHintShown = false;
let stage8FieldHintUntil = 0;
let stage8FieldInteractUntil = 0;
let stage8BreadWallMat: any = null;
// 開く側の壁の消失フェード(判定は即時外し、見た目だけ縮めて消す)
let stage8FadingWalls: Array<{ handle: MazeRemovableWallHandle; t: number }> = [];
function stage8FadeOutWall(handle: MazeRemovableWallHandle | null): void {
  if (!handle) return;
  mazeWallColliders = mazeWallColliders.filter(c => c !== handle.collider);
  stage8FadingWalls.push({ handle, t: 1 });
}
function stage8UpdateFadingWalls(dt: number): void {
  if (!stage8FadingWalls.length) return;
  for (const fw of stage8FadingWalls) {
    fw.t = Math.max(0, fw.t - Math.max(0, dt) / 0.45);
    // loop40: 線形だと縮み始め・終わりで速度が跳ぶため包絡を掛ける
    // (0.45秒・終端・判定切替時刻は不変)
    // loop58: 下限0.02だと高さ0.05の壁が最後に二値で消えていた(loop57と同系統)
    if (fw.handle.mesh) fw.handle.mesh.scale.y = Math.max(0.001, fw.t * fw.t * (3 - 2 * fw.t));
    // 2026/12/16 修正(モーション点検ループ13): 縮小フェードの完了時に
    // removeRemovableWallSegment の沈下演出がもう一度始まる二重演出に
    // なっていた。フェード完了時は即時除去する(判定切替時刻は不変)。
    if (fw.t <= 0) removeRemovableWallSegment(fw.handle, { instant: true });
  }
  stage8FadingWalls = stage8FadingWalls.filter(fw => fw.t > 0);
}

/** 辺のキー (buildMazeWallsFromGrid の removableEdgeKeys と同じ形) (純粋関数) */
function stage8EdgeKey(edge: Stage8Edge): string {
  return edge.dir === 'E' ? `V:${edge.r}:${edge.c + 1}` : `H:${edge.r + 1}:${edge.c}`;
}
if (typeof window !== 'undefined') (window as any).stage8EdgeKey = stage8EdgeKey;

/** 発酵のパターンでその辺が開いているか (A=辺0が開く / B=辺1が開く) (純粋関数) */
function stage8FermentEdgeOpen(pattern: 'A' | 'B', edgeIndex: number): boolean {
  return pattern === 'A' ? edgeIndex === 0 : edgeIndex === 1;
}
if (typeof window !== 'undefined') (window as any).stage8FermentEdgeOpen = stage8FermentEdgeOpen;

/** パンの壁を食べる回数の状態を作る (入場ごとに作り直す=回復) (純粋関数) */
function stage8CreateEatState(): { eatsLeft: number; eatenIds: string[] } {
  return { eatsLeft: STAGE8_EAT_MAX_PER_ENTRY, eatenIds: [] };
}
if (typeof window !== 'undefined') (window as any).stage8CreateEatState = stage8CreateEatState;

/**
 * パンの壁を1枚食べる判定 (純粋関数)。
 * 'eaten'=食べられた / 'already'=もう食べた壁 / 'full'=おなかいっぱい (入り直すと回復)。
 */
function stage8EatBreadWall(state: { eatsLeft: number; eatenIds: string[] }, wallId: string): 'eaten' | 'already' | 'full' {
  if (state.eatenIds.includes(wallId)) return 'already';
  if (state.eatsLeft <= 0) return 'full';
  state.eatsLeft--;
  state.eatenIds.push(wallId);
  return 'eaten';
}
if (typeof window !== 'undefined') (window as any).stage8EatBreadWall = stage8EatBreadWall;

/**
 * 近道になる閉じた辺を探す (発酵・食べられる壁・焼き色ゲートの候補選び)。
 * 開けると入口→ゴールの距離が minSaving 以上縮む辺を、互いに離れた順に返す。
 * 入口・ゴールのセルに接する辺は除く (本線の形を変えないため)。
 * 候補が足りない場合は条件を段階的に緩める (詰まないための保険)。
 */
function stage8FindShortcutEdges(
  grid: MazeCell[][], cols: number, rows: number,
  goal: { r: number; c: number }, excludeKeys: Set<string>,
  count: number, minSaving: number,
): Stage8Edge[] {
  const baseDist = bfsDistances(grid, cols, rows, 0, 0);
  const baseGoal = baseDist[goal.r]![goal.c]!;
  if (baseGoal <= 0) return [];
  const candidates: Array<Stage8Edge & { saving: number }> = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (baseDist[r]![c]! < 0) continue;
      for (const dir of ['E', 'S'] as const) {
        const nr = dir === 'S' ? r + 1 : r;
        const nc = dir === 'E' ? c + 1 : c;
        if (nr >= rows || nc >= cols) continue;
        if (baseDist[nr]![nc]! < 0) continue;
        if ((r === 0 && c === 0) || (nr === 0 && nc === 0)) continue;
        if ((r === goal.r && c === goal.c) || (nr === goal.r && nc === goal.c)) continue;
        const edge: Stage8Edge = { r, c, dir };
        if (excludeKeys.has(stage8EdgeKey(edge))) continue;
        const open = dir === 'E' ? !grid[r]![c]!.walls.E : !grid[r]![c]!.walls.S;
        if (open) continue;
        setMazeEdge(grid, r, c, dir, true);
        const nd = bfsDistances(grid, cols, rows, 0, 0)[goal.r]![goal.c]!;
        setMazeEdge(grid, r, c, dir, false);
        if (nd < 0) continue;
        candidates.push({ ...edge, saving: baseGoal - nd });
      }
    }
  }
  candidates.sort((a, b) => b.saving - a.saving);
  const chosen: Stage8Edge[] = [];
  const chosenKeys = new Set<string>();
  // 条件を段階的に緩める: 縮みが足りる辺 → 少しでも縮む辺 → どの閉じた辺でも
  for (const need of [minSaving, 2, 1, 0]) {
    for (const cand of candidates) {
      if (chosen.length >= count) break;
      if (cand.saving < need) continue;
      const key = stage8EdgeKey(cand);
      if (chosenKeys.has(key)) continue;
      const separated = chosen.every(e => Math.abs(e.r - cand.r) + Math.abs(e.c - cand.c) >= 3);
      if (!separated && need > 0) continue;
      chosen.push({ r: cand.r, c: cand.c, dir: cand.dir });
      chosenKeys.add(key);
    }
    if (chosen.length >= count) break;
  }
  return chosen;
}
if (typeof window !== 'undefined') (window as any).stage8FindShortcutEdges = stage8FindShortcutEdges;

/** 窯を置く北側の列を選ぶ (開口のある北端セル。入口・ゴールから離す) (純粋関数) */
function stage8PickKilnCol(grid: MazeCell[][], cols: number, rows: number, goal: { r: number; c: number }): number | null {
  const dist = bfsDistances(grid, cols, rows, 0, 0);
  let best: number | null = null;
  let bestDist = -1;
  for (let c = 2; c <= cols - 3; c++) {
    const cell = grid[0]![c]!;
    if (!cell || !cell.walls) continue;
    if (cell.walls.S && cell.walls.E && cell.walls.W) continue; // 開口が無いセルは除く
    if (Math.abs(c - goal.c) < 2 && goal.r < 2) continue;
    const d = dist[0]![c]!;
    if (d > bestDist) { bestDist = d; best = c; }
  }
  return best;
}
if (typeof window !== 'undefined') (window as any).stage8PickKilnCol = stage8PickKilnCol;

/**
 * 小麦粉の足跡を置くセル列 (純粋関数)。
 * 隠しの棚のセルから入口への最短路のうち、棚に近い最大6セルを
 * 入口側→棚の順で返す (本線で気づく→足跡を追う→棚を見つける)。
 */
function stage8FlourPathCells(grid: MazeCell[][], cols: number, rows: number, secret: { r: number; c: number }): { r: number; c: number }[] {
  const prev = new Map<string, string>();
  const seen = new Set<string>([`${secret.r},${secret.c}`]);
  const queue: Array<{ r: number; c: number }> = [{ r: secret.r, c: secret.c }];
  const dirs = [
    { name: 'N', dr: -1, dc: 0 }, { name: 'S', dr: 1, dc: 0 },
    { name: 'E', dr: 0, dc: 1 }, { name: 'W', dr: 0, dc: -1 },
  ] as const;
  while (queue.length) {
    const cur = queue.shift()!;
    if (cur.r === 0 && cur.c === 0) break;
    const cell = grid[cur.r]![cur.c]!;
    for (const d of dirs) {
      if (cell.walls[d.name]) continue;
      const nr = cur.r + d.dr, nc = cur.c + d.dc;
      if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
      const key = `${nr},${nc}`;
      if (seen.has(key)) continue;
      seen.add(key);
      prev.set(key, `${cur.r},${cur.c}`);
      queue.push({ r: nr, c: nc });
    }
  }
  if (!seen.has('0,0')) return [{ r: secret.r, c: secret.c }];
  const path: { r: number; c: number }[] = [];
  let key = '0,0';
  while (key !== `${secret.r},${secret.c}`) {
    const [r, c] = key.split(',').map(Number);
    path.push({ r: r!, c: c! });
    key = prev.get(key)!;
  }
  path.push({ r: secret.r, c: secret.c });
  return path.slice(Math.max(0, path.length - 6));
}
if (typeof window !== 'undefined') (window as any).stage8FlourPathCells = stage8FlourPathCells;

/** 辺の壁セグメントの位置と大きさ */
function stage8EdgeSegment(edge: Stage8Edge): { cx: number; cz: number; w: number; d: number } {
  const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;
  const wallThick = typeof window.WALL_THICKNESS === 'number' ? window.WALL_THICKNESS : 0.5;
  if (edge.dir === 'E') return { cx: cellToWorldX(edge.c) + cellConst / 2, cz: cellToWorldZ(edge.r), w: wallThick, d: cellConst };
  return { cx: cellToWorldX(edge.c), cz: cellToWorldZ(edge.r) + cellConst / 2, w: cellConst, d: wallThick };
}

/** 食べられるパンの壁の見た目 (焼きたての金色に変える) */
function stage8ApplyBreadWallVisual(handle: MazeRemovableWallHandle): void {
  if (!stage8BreadWallMat) {
    stage8BreadWallMat = new THREE.MeshStandardMaterial({
      color: 0xe8b96a, emissive: 0x6a3d10, emissiveIntensity: 0.3, flatShading: true, roughness: 0.65,
    });
  }
  if (handle && handle.mesh) handle.mesh.material = stage8BreadWallMat;
}

/** 発酵の初期化 (パターンAから開始。辺はグリッド上は開けてある前提) */
function stage8InitFermentation(edges: Stage8Edge[], room: { x: number; z: number } | null): void {
  stage8Ferment = {
    pattern: 'A',
    timer: 0,
    roomX: room ? room.x : null,
    roomZ: room ? room.z : null,
    roomHintShown: false,
    edges: edges.map(e => ({
      ...e, ...stage8EdgeSegment(e),
      handle: null, pendingClose: false, swellT: 1,
    })),
  };
  stage8Ferment.edges.forEach((fe, i) => {
    if (!stage8FermentEdgeOpen('A', i)) {
      fe.handle = addRemovableWallSegment(fe.cx, fe.cz, fe.w, fe.d);
    }
  });
}

/** 発酵のパターンを入れ替える (閉じる壁はプレイヤーが離れるまで待つ) */
function stage8ToggleFermentation(): void {
  const f = stage8Ferment;
  if (!f || !f.edges.length) return;
  f.pattern = f.pattern === 'A' ? 'B' : 'A';
  f.timer = 0;
  f.edges.forEach((fe, i) => {
    if (stage8FermentEdgeOpen(f.pattern, i)) {
      // 開く側も即削除せず、当たり判定だけ即時外して見た目を縮めて消す
      // (閉じる側の膨らみと対になる。通れる判定は従来どおり即時)。
      if (fe.handle) { stage8FadeOutWall(fe.handle); fe.handle = null; }
      fe.pendingClose = false;
    } else if (!fe.handle) {
      fe.pendingClose = true;
    }
  });
  if (typeof window.SFX !== 'undefined' && typeof window.SFX.chocoRumble === 'function') window.SFX.chocoRumble();
  if (typeof window.showToast === 'function') window.showToast('壁が ふくらんで 通路が変わった！');
}

/** 窯の見た目 (1階の深い隠しの目印) */
function buildStage8KilnProp(): any {
  const g = new THREE.Group();
  const brickMat = new THREE.MeshStandardMaterial({ color: 0x9a5a34, flatShading: true, roughness: 0.9 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x2a1808, flatShading: true, roughness: 0.95 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.5, 1.1), brickMat);
  base.position.y = 0.25;
  base.castShadow = true;
  g.add(base);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.85, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), brickMat);
  dome.position.y = 0.5;
  dome.scale.set(1, 0.8, 0.7);
  dome.castShadow = true;
  g.add(dome);
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.45, 0.08), darkMat);
  mouth.position.set(0, 0.42, 0.56);
  g.add(mouth);
  const fire = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0xffa040, emissive: 0xff7a20, emissiveIntensity: 1.2, flatShading: true })
  );
  fire.position.set(0, 0.35, 0.58);
  g.add(fire);
  const chimney = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.7, 6), brickMat);
  chimney.position.set(0.45, 1.05, -0.2);
  chimney.castShadow = true;
  g.add(chimney);
  const light = new THREE.PointLight(0xffa040, 0.9, 4.5, 2);
  light.position.set(0, 0.6, 0.7);
  g.add(light);
  return g;
}

/** 焼き色の棚 (2階の焼き色の順番の手がかり。うすい→きつね色→こんがり) */
function stage8SpawnBakeShelf(r: number, c: number): void {
  const x = cellToWorldX(c), z = cellToWorldZ(r);
  const g = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x8a5a2e, flatShading: true, roughness: 0.85 });
  for (const dx of [-0.8, 0.8]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.2, 0.45), woodMat);
    leg.position.set(dx, 0.6, 0);
    leg.castShadow = true;
    g.add(leg);
  }
  const board = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.08, 0.5), woodMat);
  board.position.y = 0.75;
  board.castShadow = true;
  g.add(board);
  const bakeColors = [0xf2d492, 0xc98a3a, 0x7a4a20];
  bakeColors.forEach((color, i) => {
    const bread = new THREE.Mesh(
      new THREE.SphereGeometry(0.2, 8, 8),
      new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.6 })
    );
    bread.position.set(-0.55 + i * 0.55, 0.95, 0);
    bread.scale.set(1.25, 0.75, 0.95);
    bread.castShadow = true;
    g.add(bread);
  });
  g.position.set(x, 0, z);
  if (window.scene) window.scene.add(g);
  stageDecorations.push(g);
  stage8BakeShelfPos = { x, z };
}

/** 小麦粉の足跡を置く (浅い隠しの3段階手がかりの「追う」) */
function stage8SpawnFlourFootprints(cells: { r: number; c: number }[]): void {
  const mat = new THREE.MeshStandardMaterial({ color: 0xf5ead0, flatShading: true, roughness: 1 });
  cells.forEach((cell, i) => {
    for (let k = 0; k < 2; k++) {
      const print = new THREE.Mesh(new THREE.CircleGeometry(0.16, 10), mat);
      print.rotation.x = -Math.PI / 2;
      print.scale.set(1, 1.4, 1);
      const side = (i + k) % 2 === 0 ? -0.3 : 0.3;
      print.position.set(cellToWorldX(cell.c) + side, 0.03, cellToWorldZ(cell.r) + (k === 0 ? -0.5 : 0.5));
      print.receiveShadow = true;
      if (window.scene) window.scene.add(print);
      stageDecorations.push(print);
    }
  });
  if (cells.length) {
    stage8FlourHintPos = { x: cellToWorldX(cells[0]!.c), z: cellToWorldZ(cells[0]!.r) };
    stage8FlourHintShown = false;
  }
}

/**
 * ステージ8のフィールド判定 (毎フレーム呼び出す。main.ts から呼ばれる)。
 * 発酵の周期と壁の開閉、パンの壁を食べる判定、焼き色の棚と
 * 窯の置物の受け取り、発酵室では壁が止まる判定をまとめて行う。
 */
function updateStage8Field(dt: number = 0.016): void {
  if (typeof currentStageNo === 'undefined' || currentStageNo !== 8 || currentMapMode !== 'stage') return;
  if (typeof isCurrentVillage !== 'undefined' && isCurrentVillage) return;
  const player = window.player;
  if (!player) return;
  const busy = (typeof window.dialogueOpen !== 'undefined' && window.dialogueOpen)
    || (typeof window.confirmDialogOpen !== 'undefined' && window.confirmDialogOpen)
    || !!window.battleState;
  const px = player.position.x, pz = player.position.z;

  // 発酵: 20秒ごとに近道のパターンA/Bが入れ替わる (発酵室では止まる)
  const f = stage8Ferment;
  if (f && f.edges.length) {
    const inRoom = f.roomX !== null && f.roomZ !== null
      && Math.hypot(px - f.roomX, pz - f.roomZ) < 3.2;
    if (inRoom && !f.roomHintShown) {
      f.roomHintShown = true;
      if (typeof window.showToast === 'function') window.showToast('発酵室。壁の膨らみは止まっている');
    }
    if (!busy && !inRoom) {
      f.timer += dt;
      if (f.timer >= STAGE8_FERMENT_PERIOD_SEC) stage8ToggleFermentation();
    }
    for (const fe of f.edges) {
      if (fe.pendingClose && !fe.handle) {
        // プレイヤーが壁の場所にいる間は閉じない (めり込み防止)。
        // 壁はセル1辺分の長さがあるため、中心距離ではなく矩形全体で見る。
        if (!stage8FermentWallBlockedByPlayer(px, pz, fe)) {
          fe.handle = addRemovableWallSegment(fe.cx, fe.cz, fe.w, fe.d);
          fe.pendingClose = false;
          fe.swellT = 0;
          // 2026/12/16 修正(モーション点検ループ13): 閉じる壁が scale.y=0.3
          // で二値出現していた。ほぼ0から膨らませる(膨らみ時間0.8秒と
          // 判定が付く時刻は従来どおり)。
          if (fe.handle.mesh) fe.handle.mesh.scale.y = 0.001; // loop58: 高さ0.05で二値出現させない
        }
      }
      if (fe.handle && fe.swellT < 1) {
        fe.swellT = Math.min(1, fe.swellT + dt / 0.8);
        // loop40: 膨らみも線形の両端速度跳びを包絡で消す(0.8秒・終端は不変)
        const swellE = fe.swellT * fe.swellT * (3 - 2 * fe.swellT);
        if (fe.handle.mesh) fe.handle.mesh.scale.y = 0.001 + 0.999 * swellE; // loop58
      }
    }
  }
  stage8UpdateFadingWalls(dt);

  if (busy) return;
  const keys = window.keys || {};
  const now = performance.now();

  // パンの壁を食べる (調べると1枚消える。1回の入場で3回まで)
  for (const wall of stage8EdibleWalls) {
    if (wall.eaten) continue;
    const dist = Math.hypot(px - wall.cx, pz - wall.cz);
    if (dist > 2.1) continue;
    if ((keys['z'] || keys['enter']) && now > stage8FieldInteractUntil) {
      stage8FieldInteractUntil = now + 900;
      const verdict = stage8EatBreadWall(stage8EatState, wall.id);
      if (verdict === 'eaten') {
        wall.eaten = true;
        stage8FadeOutWall(wall.handle);
        if (typeof window.SFX !== 'undefined' && typeof window.SFX.pickup === 'function') window.SFX.pickup();
        if (typeof window.showToast === 'function') {
          window.showToast(wall.kind === 'kiln'
            ? '窯の裏の壁を食べた！ 奥に部屋がある！'
            : `パンの壁を食べた！ 近道が開いた （あと ${stage8EatState.eatsLeft}回）`);
        }
      } else if (verdict === 'full') {
        // 2026/12/11 修正(実機指摘): パン壁は近道で本線は別にあることが文言から
        // 分からず「進めない」と受け取られた。食べなくても進めることを明示する。
        if (typeof window.showToast === 'function') {
          window.showToast(wall.kind === 'kiln'
            ? 'もう食べられない。食べなくても進める。入り直すと食べられる'
            : 'もう食べられない。この壁は近道。回り道でも進める');
        }
      }
      return;
    }
    if (now > stage8FieldHintUntil) {
      stage8FieldHintUntil = now + 2400;
      if (typeof window.showToast === 'function') {
        window.showToast(stage8EatState.eatsLeft > 0
          ? (wall.kind === 'kiln'
            ? `${interactPressLabel()} パンの壁を食べる （あと ${stage8EatState.eatsLeft}回）`
            : `${interactPressLabel()} パンの壁を食べる (近道・あと ${stage8EatState.eatsLeft}回)`)
          : (wall.kind === 'kiln'
            ? 'パンの壁。今は食べられない'
            : 'パンの壁（近道）。今は食べられない。回り道でも進める'));
      }
    }
    break;
  }

  // 小麦粉の足跡に気づく (浅い隠しの3段階手がかりの1段階目)
  if (stage8FlourHintPos && !stage8FlourHintShown) {
    if (Math.hypot(px - stage8FlourHintPos.x, pz - stage8FlourHintPos.z) < 3.0) {
      stage8FlourHintShown = true;
      if (typeof window.showToast === 'function') window.showToast('小麦粉の足跡だ。たどってみよう');
    }
  }

  // 焼き色の棚 (2階の焼き色の順番の手がかり)
  if (stage8BakeShelfPos && typeof window.showDialogueOnce === 'function') {
    if (Math.hypot(px - stage8BakeShelfPos.x, pz - stage8BakeShelfPos.z) < 2.2) {
      window.showDialogueOnce('stage8-f1-bake-shelf', [
        { name: '', text: '棚にパンが3つ並んでいる。うすい色、きつね色、こんがり色。' },
        { name: '', text: '焼き色の順に濃くなっているみたいだ。窯を開ける順番のヒントかも。' },
      ]);
    }
  }

  // 窯の裏の部屋: 窯の置物を受け取る (深い隠し)
  if (stage8KilnRoom && !stage8KilnRoom.granted) {
    if (Math.hypot(px - stage8KilnRoom.x, pz - stage8KilnRoom.z) < 1.8) {
      stage8KilnRoom.granted = true;
      const flags = (window as any).storyFlags || ((window as any).storyFlags = {});
      flags.stage8F1KilnOrnament = true;
      if (typeof window.grantDecorationItem === 'function') window.grantDecorationItem('kilnornament', 1);
      if (typeof window.showDialogueOnce === 'function') {
        window.showDialogueOnce('stage8-f1-kiln-ornament', [
          { name: '', text: '窯の置物を見つけた！ 島に飾れる家具だ。' },
          { name: '', text: '栄養メモ： パンは炭水化物。体を動かすエネルギーのもとになるよ。' },
        ]);
      }
    }
  }
}
window.updateStage8Field = updateStage8Field;

/** ステージ8のフィールド状態を片付ける (フロア入場時に作り直す) */
function resetStage8FieldState(): void {
  for (const fw of stage8FadingWalls) removeRemovableWallSegment(fw.handle, { instant: true });
  stage8FadingWalls = [];
  stage8Ferment = null;
  stage8EdibleWalls = [];
  stage8EatState = stage8CreateEatState();
  stage8BakeShelfPos = null;
  stage8KilnRoom = null;
  stage8FlourHintPos = null;
  stage8FlourHintShown = false;
}

/** 焼きたてパンのあたたかい香りがただよう、きつね色主体のやわらかい雰囲気に切り替える */
function setBakeryAtmosphere(): void {
  const scene = window.scene;
  const hemi = window.hemi;
  const sun = window.sun;
  if (scene) {
    scene.background.setHex(0x3a2612);
    if (scene.fog) {
      scene.fog.color.setHex(0x4a3418);
      scene.fog.near = 8;
      scene.fog.far  = 28;
    }
  }
  if (hemi) hemi.intensity = 0.8;
  if (sun) sun.intensity  = 0.45; // 旧: hemi 0.8 / sun 0.5
}
window.setBakeryAtmosphere = setBakeryAtmosphere;

/** ステージ8の入り口 (島から選ぶと、まず村マップから始まる) */
function setupStage8(): void {
  captureUsesLeft = typeof window.MAX_CAPTURE_USES === 'number' ? window.MAX_CAPTURE_USES : 3;
  setRaftVisual(false);
  if (typeof resetStage8GuardHint === 'function') resetStage8GuardHint();
  const bgmPaths = window.BGM_PATHS || {};
  setupStageVillage(8, {
    seed: STAGE8_VILLAGE_SEED,
    atmosphereFn: setBakeryAtmosphere,
    wallColor: 0xa87840,
    bgm: bgmPaths.village,
    enterDungeon: setupStage8Floor1,
    decorateFn: decorateStage8Village,
  });
}
window.setupStage8 = setupStage8;

/**
 * ステージ8の村エリア専用の小物配置
 */
function decorateStage8Village(startX: number, startZ: number, half: number): void {
  if (typeof spawnVillagerNPC === 'function' && typeof window.getVillageDialogueLines === 'function') {
    spawnVillagerNPC(-3, -1, () => window.getVillageDialogueLines(8), 'パン屋のおじいさん'); // 周DG: 話しかけた時点のクリア状態で出す(セーブ置き換え境界)
  }

  const scene = window.scene;
  const breadSpots = [
    { x: -3.6, z: 1.8 },
    { x: 3.6,  z: -1.6 },
  ];
  breadSpots.forEach(spot => {
    const basket = (typeof window.buildBreadBasketDecor === 'function') ? window.buildBreadBasketDecor(spot.x, spot.z) : new THREE.Group();
    if (scene) scene.add(basket);
    stageDecorations.push(basket);
    obstacles.push({ x: spot.x, z: spot.z, r: 0.7 });
  });

  const sackSpots = [
    { x: -4.4, z: -2.4 },
    { x: 4.4,  z: 2.6 },
  ];
  sackSpots.forEach(spot => {
    const sack = (typeof window.buildFlourSackDecor === 'function') ? window.buildFlourSackDecor(spot.x, spot.z) : new THREE.Group();
    if (scene) scene.add(sack);
    stageDecorations.push(sack);
    obstacles.push({ x: spot.x, z: spot.z, r: 0.6 });
  });
}

function setupStage8Floor1(): void {
  currentStageNo = 8;
  currentMapMode = 'stage';
  stage8Floor = 1;
  if (typeof resetStage8GuardHint === 'function') resetStage8GuardHint();

  if (typeof window.playBgm === 'function' && typeof window.getStageBgm === 'function') {
    window.playBgm(window.getStageBgm(8));
  }
  withSeededRandom(STAGE8_F1_SEED, () => {
    clearStageObjects();
    applyStageMazeSize(8, 1);
    setupMazeFloor();
    setBakeryAtmosphere();
    resetStage8FieldState();

    wallMat.color.setHex(0xa87840);
    mazeFloorMat.color.setHex(0x543c20);

    const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 15;
    const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 15;
    const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;
    const wallThick = typeof window.WALL_THICKNESS === 'number' ? window.WALL_THICKNESS : 0.5;

    const grid      = generateMaze(cols, rows);
    const stairCell = findFarthestCell(grid, cols, rows);
    braidMaze(grid, cols, rows);
    // 2026/12/09 変更(迷宮再設計 Phase 3): 発酵と食べられる壁。
    // 発酵の辺はグリッド上は開けておき、閉じている側だけ取り外し壁で塞ぐ。
    // 台帳は発酵の辺を閉じたグリッドで距離を計算する (本線だけで配置が成立する)。
    const fermentEdges = stage8FindShortcutEdges(grid, cols, rows, stairCell, new Set(), 2, 3);
    const fermentKeys = new Set(fermentEdges.map(stage8EdgeKey));
    const edibleEdges = stage8FindShortcutEdges(grid, cols, rows, stairCell, fermentKeys, 5, 2);
    const kilnCol = stage8PickKilnCol(grid, cols, rows, stairCell);
    const ledgerGrid = cloneMazeGrid(grid);
    for (const e of fermentEdges) setMazeEdge(grid, e.r, e.c, e.dir, true);
    resetExploration(grid, 'ステージ8 （1かい）', 0, 0, [stairCell]);
    const ledger = beginMazePlacement(ledgerGrid, cols, rows, stairCell);
    if (kilnCol !== null) ledger.claimFixed(0, kilnCol, 'gimmick');

    const removableKeys = new Set<string>(edibleEdges.map(stage8EdgeKey));
    if (kilnCol !== null) removableKeys.add(`H:0:${kilnCol}`);
    const wallHandles = buildMazeWallsFromGrid(grid, cols, rows, removableKeys);

    // 2026/12/03 追加(dm): 隠し部屋（ひび割れた壁の後ろの小さな部屋）
    if (typeof spawnHiddenRoomForGridStage === 'function') spawnHiddenRoomForGridStage(8, 0);

    // 発酵の初期化 (パターンAから開始)
    stage8InitFermentation(fermentEdges, null);

    // 食べられるパンの壁 (近道と窯の裏。1回の入場で3回まで)
    for (const e of edibleEdges) {
      const handle = wallHandles.get(stage8EdgeKey(e));
      if (!handle) continue;
      stage8ApplyBreadWallVisual(handle);
      const seg = stage8EdgeSegment(e);
      stage8EdibleWalls.push({
        id: `stage8-edible-${e.r}-${e.c}-${e.dir}`, kind: 'shortcut',
        cx: seg.cx, cz: seg.cz, handle, eaten: false,
      });
    }

    // 深い隠し: 窯の裏の壁を食べると小部屋があり、窯の置物が置いてある
    if (kilnCol !== null) {
      const kilnHandle = wallHandles.get(`H:0:${kilnCol}`);
      if (kilnHandle) {
        stage8ApplyBreadWallVisual(kilnHandle);
        stage8EdibleWalls.push({
          id: 'stage8-edible-kiln', kind: 'kiln',
          cx: cellToWorldX(kilnCol), cz: cellToWorldZ(0) - cellConst / 2,
          handle: kilnHandle, eaten: false,
        });
      }
      const roomX = cellToWorldX(kilnCol);
      const roomZ = cellToWorldZ(-1);
      buildMazeOutsideRoom(roomX, roomZ, 'S');
      const kiln = buildStage8KilnProp();
      const kilnZ = cellToWorldZ(0) - cellConst / 2 + 0.55;
      kiln.position.set(roomX, 0, kilnZ);
      if (window.scene) window.scene.add(kiln);
      stageDecorations.push(kiln);
      obstacles.push({ x: roomX, z: kilnZ, r: 0.5 });
      const ornament = buildKilnOrnamentProp();
      ornament.position.set(roomX, 0, roomZ);
      if (window.scene) window.scene.add(ornament);
      stageDecorations.push(ornament);
      const flags = (window as any).storyFlags || {};
      stage8KilnRoom = { x: roomX, z: roomZ, granted: !!flags.stage8F1KilnOrnament };
    }

    // 焼き色の棚 (2階の焼き色の順番の手がかり)
    {
      const spot = ledger.pick('landmark', { bandMin: 0.05, bandMax: 0.35, minSeparation: 2, minDistFromStart: 2 });
      if (spot) stage8SpawnBakeShelf(spot.r, spot.c);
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

    const usedCells = new Set([`0,0`, `${stairCell.r},${stairCell.c}`]);
    const chestUsed = new Set([`0,0`, `${stairCell.r},${stairCell.c}`]);

    // 2026/12/03 追加(df): 迷宮のトレーナーNPC(1階に1人)
    if (typeof spawnStageTrainers === 'function') {
      spawnStageTrainers(8, 1, grid, cols, rows, usedCells);
    }

    spawnBossGate(cellToWorldX(stairCell.c), cellToWorldZ(stairCell.r), {
      kind: 'stairs',
      label: '2かいへ すすみますか？',
      desc:  'パン屋さんのしま 2かいへの かいだんだ', // 2026/12/25修正(周AE): ステージ名表記をそろえる
      nextAction: () => setupStage8Floor2(),
    });

    let chestSpawned = 0, chestGuard = 0;
    while (chestSpawned < 2 && chestGuard < 500) {
      chestGuard++;
      const spot = ledger.pick('chest', { bandMin: 0.25, minOffPath: 1, minSeparation: 2, minDistFromStart: 3 });
      if (!spot) break;
      const r = spot.r, c = spot.c;
      chestUsed.add(`${r},${c}`);
      usedCells.add(`${r},${c}`);
      spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage8-f1-chest-${r}-${c}`);
      chestSpawned++;
    }

    // 隠し(浅): 小麦粉の足跡を追うと隠しの棚があり、調べると宝箱が出る (消耗品)
    {
      const spot = ledger.pick('secret', { hidden: true, preferDeadEnd: true, bandMin: 0.2, minSeparation: 2 });
      if (spot) {
        const r = spot.r, c = spot.c;
        chestUsed.add(`${r},${c}`);
        usedCells.add(`${r},${c}`);
        const sx = cellToWorldX(c), sz = cellToWorldZ(r);
        stage8SpawnFlourFootprints(stage8FlourPathCells(ledgerGrid, cols, rows, spot));
        spawnCrackedSecret(sx, sz, {
          id: 'stage8-f1-flour-shelf',
          kind: 'shelf',
          soundText: '……小麦粉の足跡が 棚のほうへ続いている',
          nearText: '隠しの棚を調べる',
          onOpen: () => {
            spawnChest(sx, sz, false, 'stage8-f1-secret-flour', false, true); // 途中出現はせり上がり(ループ22)
            if (typeof window.showToast === 'function') window.showToast('棚の奥から 宝箱が出てきた！');
          },
        });
        // 2026/12/14 修正(最終全点検): 棚を開けて宝箱を開けずに離れると、
        // 棚の開封記録だけが残り宝箱が二度と出なかった。再入場時は
        // 未開封の宝箱を出し直す (開封済みは spawnChest 側で抑制される)。
        const shelfFlags = (window as any).storyFlags || {};
        if (shelfFlags['stage8-f1-flour-shelf']) {
          spawnChest(sx, sz, false, 'stage8-f1-secret-flour');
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
        spawnCorridorEntrance(cellToWorldX(c), cellToWorldZ(r), 8);
        break;
      }

    // 2026/11/09 追加: 迷宮内モンスター会話イベント
    if (typeof spawnStageMonsterDialogues === 'function') {
      spawnStageMonsterDialogues(8, grid, cols, rows, usedCells);
    }

    let spawned = 0, guard = 0;
    while (spawned < 9 && guard < 500) {
      guard++;
      const spot = ledger.pick('enemy', { minSeparation: 2, minDistFromStart: 1 });
      if (!spot) break;
      const r = spot.r, c = spot.c;
      usedCells.add(`${r},${c}`);
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), [30, 31, 32, 33, 34]);
      spawned++;
    }
    }


    scatterMazeDecorations(grid, cols, rows,
      () => Math.random() < 0.5
        ? ((typeof window.buildLeafyTreeProp === 'function') ? window.buildLeafyTreeProp(0xd8a850, 0x6a4a28) : new THREE.Group())
        : ((typeof window.buildBerryBushProp === 'function') ? window.buildBerryBushProp(0x7a8a3a, 0xf0d888) : new THREE.Group()),
      { density: 0.3, excludeCells: [{ r: 0, c: 0 }] });

    const scene = window.scene;
    let decorPlaced1 = 0, decorGuard1 = 0;
    while (decorPlaced1 < 10 && decorGuard1 < 300) {
      decorGuard1++;
      const spot = ledger.pick('decor', { minSeparation: 1 });
      if (!spot) break;
      const r = spot.r, c = spot.c;
      const decor = (Math.random() < 0.6)
        ? ((typeof window.buildBreadBasketDecor === 'function') ? window.buildBreadBasketDecor(cellToWorldX(c) + decorJitterAxis(grid, r, c, 'x', 1.5, 1.05), cellToWorldZ(r) + decorJitterAxis(grid, r, c, 'z', 1.5, 1.05)) : new THREE.Group())
        : ((typeof window.buildFlourSackDecor === 'function') ? window.buildFlourSackDecor(cellToWorldX(c) + decorJitterAxis(grid, r, c, 'x', 1.5, 1.05), cellToWorldZ(r) + decorJitterAxis(grid, r, c, 'z', 1.5, 1.05)) : new THREE.Group());
      if (scene) scene.add(decor);
      stageDecorations.push(decor);
          decorPlaced1++;
    }

    let decorPlaced2 = 0, decorGuard2 = 0;
    while (decorPlaced2 < 12 && decorGuard2 < 300) {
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

  if (typeof window.showDialogueOnce === 'function' && typeof window.STORY !== 'undefined' && window.STORY.stage8FloorOneMood) {
    if (typeof window.scopedStoryTimeout === 'function') {
      window.scopedStoryTimeout(() => window.showDialogueOnce('seenStage8FloorOneMood', window.STORY.stage8FloorOneMood), 400);
    }
  }
  // 発酵と食べられる壁の案内 (短く)
  if (typeof window.showDialogueOnce === 'function') {
    window.showDialogueOnce('stage8-f1-ferment-hint', [
      { name: '', text: '窯の熱で 壁がふくらんでいる。時間がたつと 近道の通路が入れ替わるみたいだ。' },
      { name: '', text: '金色のパンの壁は 食べられるみたい。1回で3枚まで、入り直すと また食べられるよ。' },
    ]);
  }
}
window.setupStage8Floor1 = setupStage8Floor1;

/** ステージ8・2階 */
function setupStage8Floor2(): void {
  currentStageNo = 8;
  currentMapMode = 'stage';
  stage8Floor = 2;

  if (typeof window.playBgm === 'function' && typeof window.getStageBgm === 'function') {
    window.playBgm(window.getStageBgm(8));
  }
  withSeededRandom(STAGE8_F2_SEED, () => {
    clearStageObjects();
    applyStageMazeSize(8, 2);
    setupMazeFloor();
    setBakeryAtmosphere();
    resetStage8FieldState();

    wallMat.color.setHex(0x7a5228);
    mazeFloorMat.color.setHex(0x3d2914);

    const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 15;
    const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 15;
    const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;
    const wallThick = typeof window.WALL_THICKNESS === 'number' ? window.WALL_THICKNESS : 0.5;

    const grid     = generateMaze(cols, rows);
    const bossCell = findFarthestCell(grid, cols, rows);
    const deepCell = findSecondFarthestCell(grid, cols, rows, bossCell.r, bossCell.c);
    braidMaze(grid, cols, rows);
    // 2026/12/09 変更(迷宮再設計 Phase 3・2階「窯の中」9x11):
    // 改変1「扉のずれ」(2回目以降の入場で通路の開閉が1組入れ替わる) と、
    // 改変2「一方通行近道」(ゴール側スイッチで開く)、膨らむ壁の応用 (発酵)、
    // 焼き色の順番で開く窯の近道。台帳は近道・発酵・窯の辺を閉じた
    // グリッドで距離を計算する (本線だけで配置が成立する)。
    const doorShifted = applyMazeDoorShift(grid, cols, rows, bossCell, 8);
    const shortcutEdge = findMazeShortcutEdge(grid, cols, rows, bossCell);
    if (shortcutEdge) setMazeEdge(grid, shortcutEdge.r, shortcutEdge.c, shortcutEdge.dir, true);
    const usedEdgeKeys = new Set<string>();
    if (shortcutEdge) usedEdgeKeys.add(stage8EdgeKey(shortcutEdge));
    const fermentEdges = stage8FindShortcutEdges(grid, cols, rows, bossCell, usedEdgeKeys, 2, 3);
    for (const e of fermentEdges) { setMazeEdge(grid, e.r, e.c, e.dir, true); usedEdgeKeys.add(stage8EdgeKey(e)); }
    const bakeEdges = stage8FindShortcutEdges(grid, cols, rows, bossCell, usedEdgeKeys, 1, 4);
    const bakeEdge = bakeEdges.length ? bakeEdges[0]! : null;
    if (bakeEdge) setMazeEdge(grid, bakeEdge.r, bakeEdge.c, bakeEdge.dir, true);
    const ledgerGrid = cloneMazeGrid(grid);
    if (shortcutEdge) setMazeEdge(ledgerGrid, shortcutEdge.r, shortcutEdge.c, shortcutEdge.dir, false);
    for (const e of fermentEdges) setMazeEdge(ledgerGrid, e.r, e.c, e.dir, false);
    if (bakeEdge) setMazeEdge(ledgerGrid, bakeEdge.r, bakeEdge.c, bakeEdge.dir, false);
    resetExploration(grid, 'ステージ8 （2かい）', 0, 0, [bossCell, deepCell]);
    const ledger = beginMazePlacement(ledgerGrid, cols, rows, bossCell);
    ledger.claimFixed(deepCell.r, deepCell.c, 'chest-fixed');

    buildMazeWallsFromGrid(grid, cols, rows);

    if (shortcutEdge) {
      setupMazeShortcutGate(grid, cols, rows, shortcutEdge, ledger, 'stage8-f2-shortcut', 'stage8-f2-shortcut-switch');
    }

    // 焼き色の順番: 窯を うすい→きつね色→こんがり の順に開けると近道が開く
    // (順番は1階の棚の焼き色で分かる。間違えてもリセットのみ)
    if (bakeEdge) {
      const seg = stage8EdgeSegment(bakeEdge);
      const bakeHandle = addRemovableWallSegment(seg.cx, seg.cz, seg.w, seg.d);
      registerSwitchGate(bakeHandle, 'stage8-f2-bake-order', 3);
      const bakeColors = [0xf2d492, 0xc98a3a, 0x7a4a20];
      let bakeSpawned = 0, bakeGuard = 0;
      while (bakeSpawned < 3 && bakeGuard < 500) {
        bakeGuard++;
        const spot = ledger.pick('gimmick', { bandMin: 0.15, bandMax: 0.75, minSeparation: 2, minDistFromStart: 2 });
        if (!spot) break;
        spawnSwitchButton(cellToWorldX(spot.c), cellToWorldZ(spot.r), 'stage8-f2-bake-order',
          `stage8-f2-bake-color-${bakeSpawned}-${spot.r}-${spot.c}`, bakeColors[bakeSpawned]);
        bakeSpawned++;
      }
    }

    // 改変3: ボス前の発酵室 (静かな間+回復スポット。発酵室では壁は止まっている)
    let fermentRoom: { x: number; z: number } | null = null;
    {
      const spot = ledger.pick('heal', { bandMin: 0.8, bandMax: 0.95, minSeparation: 1 });
      if (spot) {
        spawnHealSpot(cellToWorldX(spot.c), cellToWorldZ(spot.r));
        fermentRoom = { x: cellToWorldX(spot.c), z: cellToWorldZ(spot.r) };
      }
    }

    // 膨らむ壁の応用 (発酵室の範囲では止まる)
    stage8InitFermentation(fermentEdges, fermentRoom);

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

    stage8GuardGateX = cellToWorldX(bossCell.c);
    stage8GuardGateZ = cellToWorldZ(bossCell.r);
    stage8GuardHintTier = 0;
    // 2026/12/03 追加(df): 迷宮のトレーナーNPC(2階に1人)
    if (typeof spawnStageTrainers === 'function') {
      spawnStageTrainers(8, 2, grid, cols, rows, usedCells);
    }

    spawnBossGate(stage8GuardGateX, stage8GuardGateZ, {
      label: 'まるパンファイターが 待ちうけている……！ すすみますか？',
      desc:  'この先に入ると、たおすまで もどれません',
    });

    spawnChest(cellToWorldX(deepCell.c), cellToWorldZ(deepCell.r), false, 'stage8-f2-fixed-chest');

    {
      let chestGuard = 0;
      while (chestGuard < 500) {
        chestGuard++;
        const spot = ledger.pick('chest', { bandMin: 0.25, minOffPath: 1, minSeparation: 2, minDistFromStart: 3 });
        if (!spot) break;
        const r = spot.r, c = spot.c;
        chestUsed.add(`${r},${c}`);
        usedCells.add(`${r},${c}`);
        spawnChest(cellToWorldX(c), cellToWorldZ(r), false, `stage8-f2-chest-${r}-${c}`);
        break;
      }

    // 2026/11/09 追加: 迷宮内モンスター会話イベント
    if (typeof spawnStageMonsterDialogues === 'function') {
      spawnStageMonsterDialogues(8, grid, cols, rows, usedCells);
    }

    let spawned = 0, guard = 0;
    while (spawned < 11 && guard < 500) {
      guard++;
      const spot = ledger.pick('enemy', { minSeparation: 2, minDistFromStart: 1 });
      if (!spot) break;
      const r = spot.r, c = spot.c;
      usedCells.add(`${r},${c}`);
      spawnEnemy(cellToWorldX(c), cellToWorldZ(r), [30, 31, 32, 33, 34]);
      spawned++;
    }
    }


    scatterMazeDecorations(grid, cols, rows,
      () => Math.random() < 0.5
        ? ((typeof window.buildLeafyTreeProp === 'function') ? window.buildLeafyTreeProp(0xd8a850, 0x6a4a28) : new THREE.Group())
        : ((typeof window.buildBerryBushProp === 'function') ? window.buildBerryBushProp(0x7a8a3a, 0xf0d888) : new THREE.Group()),
      { density: 0.3, excludeCells: [{ r: 0, c: 0 }] });

    const scene = window.scene;
    let decorPlaced1 = 0, decorGuard1 = 0;
    while (decorPlaced1 < 8 && decorGuard1 < 300) {
      decorGuard1++;
      const spot = ledger.pick('decor', { minSeparation: 1 });
      if (!spot) break;
      const r = spot.r, c = spot.c;
      const decor = (Math.random() < 0.4)
        ? ((typeof window.buildBreadBasketDecor === 'function') ? window.buildBreadBasketDecor(cellToWorldX(c) + decorJitterAxis(grid, r, c, 'x', 1.5, 1.05), cellToWorldZ(r) + decorJitterAxis(grid, r, c, 'z', 1.5, 1.05)) : new THREE.Group())
        : ((typeof window.buildFlourSackDecor === 'function') ? window.buildFlourSackDecor(cellToWorldX(c) + decorJitterAxis(grid, r, c, 'x', 1.5, 1.05), cellToWorldZ(r) + decorJitterAxis(grid, r, c, 'z', 1.5, 1.05)) : new THREE.Group());
      if (scene) scene.add(decor);
      stageDecorations.push(decor);
          decorPlaced1++;
    }

    let decorPlaced2 = 0, decorGuard2 = 0;
    while (decorPlaced2 < 12 && decorGuard2 < 300) {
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

  if (typeof window.showDialogueOnce === 'function' && typeof window.STORY !== 'undefined' && window.STORY.stage8FloorTwoMood) {
    if (typeof window.scopedStoryTimeout === 'function') {
      window.scopedStoryTimeout(() => window.showDialogueOnce('seenStage8FloorTwoMood', window.STORY.stage8FloorTwoMood), 400);
    }
  }
  // 焼き色の順番の案内 (短く)
  if (typeof window.showDialogueOnce === 'function') {
    window.showDialogueOnce('stage8-f2-bake-hint', [
      { name: '', text: '窯のスイッチが3つある。焼き色の順に開けると 近道が開きそうだ。' },
      { name: '', text: '順番は1かいの棚のパンで分かるはず。間違えても やり直せるよ。' },
    ]);
  }
}
window.setupStage8Floor2 = setupStage8Floor2;

/** 2026/09/03 追加: ステージ8ボス部屋への接近ステルス警告(毎フレーム呼び出す)。
 * 既存のゲート確認ダイアログ(main.ts内、距離2.0未満で発火)より手前の距離で、
 * 2段階のテキストヒントだけを出す。戦闘トリガー自体には一切関与しない。 */
function updateStage8GuardHint(): void {
  const hintEl = document.getElementById('stage8-guard-hint');
  if (!hintEl) return;
  // 2026/12/14 修正(最終全点検): ステージ7の熱ゲージと同系統で、
  // ボス門の近くで戦闘に入ったり島へ戻ったりすると警告が残っていた。
  // ステージ8の2階を歩いている間だけ出し、それ以外では必ず消す
  // (呼び出しは main.ts の場面分岐の外で毎フレーム行う)。
  const islandFlagOpen = typeof islandOverlayOpen === 'undefined' || islandOverlayOpen;
  const islandVisible = islandFlagOpen && document.getElementById('island-overlay')?.style.display !== 'none';
  const inStage8Floor2 = stage8GuardGateX !== null && stage8GuardGateZ !== null
    && (typeof currentStageNo === 'undefined' || currentStageNo === 8)
    && (typeof currentMapMode === 'undefined' || currentMapMode === 'stage')
    && !islandVisible && !window.battleState;
  if (!inStage8Floor2) {
    if (stage8GuardHintTier !== 0 || hintEl.style.display !== 'none') {
      stage8GuardHintTier = 0;
      // 消える側も二値にしない(ループ27。入り/段階色はループ24で包絡済み)
      hintEl.style.opacity = '0';
      hintEl.style.visibility = 'hidden';
    }
    return;
  }
  const player = window.player;
  if (!player) return;

  const dist = Math.hypot(player.position.x - stage8GuardGateX!, player.position.z - stage8GuardGateZ!);
  let tier = 0;
  if (dist < 3.0) tier = 2;
  else if (dist < 5.0) tier = 1;

  if (tier !== stage8GuardHintTier) {
    stage8GuardHintTier = tier;
    if (tier === 0) {
      hintEl.style.opacity = '0';
      hintEl.style.visibility = 'hidden';
    } else {
      hintEl.textContent = tier === 1 ? 'すぅ……すぅ……（そっと ちかづこう）' : 'いびきが 大きい……！ おきちゃうかも……';
      hintEl.style.background = tier === 1 ? 'rgba(150, 90, 20, 0.88)' : 'rgba(170, 40, 30, 0.9)';
      hintEl.style.display = 'block';
      hintEl.style.opacity = '1';
      hintEl.style.visibility = 'visible';
    }
  }
}
window.updateStage8GuardHint = updateStage8GuardHint;

/** 2026/09/03 追加: 他ステージ/村へ移動した際に警告状態をリセットする */
function resetStage8GuardHint(): void {
  stage8GuardGateX = null;
  stage8GuardGateZ = null;
  stage8GuardHintTier = 0;
  const hintEl = document.getElementById('stage8-guard-hint');
  if (hintEl && hintEl.style.display !== 'none') {
    hintEl.style.opacity = '0';
    hintEl.style.visibility = 'hidden';
  }
}
window.resetStage8GuardHint = resetStage8GuardHint;
