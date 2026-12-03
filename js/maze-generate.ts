/* =========================================================
   maze-generate.js — 迷路: 生成アルゴリズム・壁・宝箱・回復地点・敵スポーン・後片付け
   (旧 maze.js を分割 / 2026/08/03 リファクタ)
   内容: 再帰バックトラッカーによる迷路生成, 壁セグメント/当たり判定,
        宝箱(開封演出含む), 回復地点(いやしのいずみ), 敵スポーン,
        ステージオブジェクトの一括削除
   依存: maze-render.js
   読み込み順: maze-render.js → maze-generate.js → maze-stage1〜5.js → ...
========================================================= */

type MazeDirectionName = 'N' | 'S' | 'E' | 'W';

interface MazeCell {
  visited: boolean;
  walls: Record<MazeDirectionName, boolean>;
}

interface MazeDirection {
  name: MazeDirectionName;
  dr: number;
  dc: number;
  opp: MazeDirectionName;
}

/**
 * 迷路の壁際に、雰囲気づくり用の装飾(木・岩など、当たり判定なし)を散らして配置する。
 */
function scatterMazeDecorations(grid: MazeCell[][], cols: number, rows: number, buildFn: () => any, opts: any = {}): void {
  const density: number  = opts.density ?? 0.32;
  const [minS, maxS] = opts.scaleRange || [0.85, 1.25];
  const exclude  = new Set((opts.excludeCells || []).map((p: any) => `${p.r},${p.c}`));
  const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;
  const edgeOffset = cellConst * 0.32;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (exclude.has(`${r},${c}`)) continue;
      const cell = grid[r]![c]!;
      const closedDirs: { dx: number; dz: number }[] = [];
      if (cell.walls.N) closedDirs.push({ dx: 0, dz: -edgeOffset });
      if (cell.walls.S) closedDirs.push({ dx: 0, dz:  edgeOffset });
      if (cell.walls.E) closedDirs.push({ dx:  edgeOffset, dz: 0 });
      if (cell.walls.W) closedDirs.push({ dx: -edgeOffset, dz: 0 });
      if (!closedDirs.length) continue;
      if (Math.random() > density) continue;

      const pick = closedDirs[Math.floor(Math.random() * closedDirs.length)]!;
      const obj  = buildFn();
      obj.userData = obj.userData || {};
      obj.userData.mazePropObstacleCandidate = true;
      const s    = minS + Math.random() * (maxS - minS);
      obj.scale.set(s, s, s);
      obj.rotation.y = Math.random() * Math.PI * 2;
      obj.position.set(cellToWorldX(c) + pick.dx, 0, cellToWorldZ(r) + pick.dz);
      if (window.scene) window.scene.add(obj);
      stageDecorations.push(obj);
    }
  }
}

/* ---------------------------------------------------------
   部屋(ルーム)データ構造 (2026/09 Phase 1追加: ダンジョン探索刷新)
   迷路の中に開けた大広間・部屋を配置し、一本道迷路の単調さを解消する。
--------------------------------------------------------- */
interface MazeRoom {
  r: number;
  c: number;
  w: number;
  h: number;
  centerR: number;
  centerC: number;
}

let currentMazeRooms: MazeRoom[] = [];
if (typeof window !== 'undefined') window.currentMazeRooms = currentMazeRooms;

let isCurrentVillage: boolean = false;
if (typeof window !== 'undefined') (window as any).isCurrentVillage = false;

interface MazeGenerateOptions {
  roomCount?: number;
  minRoomSize?: number;
  maxRoomSize?: number;
}

/* ---------------------------------------------------------
   迷路生成 (ルーム＆コリドー + 再帰バックトラッカー)
--------------------------------------------------------- */
function generateMaze(cols: number, rows: number, opts: MazeGenerateOptions = {}): MazeCell[][] {
  const grid: MazeCell[][] = [];
  for (let r = 0; r < rows; r++) {
    const row: MazeCell[] = [];
    for (let c = 0; c < cols; c++) {
      row.push({ visited: false, walls: { N: true, S: true, E: true, W: true } });
    }
    grid.push(row);
  }

  const dirs: MazeDirection[] = [
    { name: 'N', dr: -1, dc:  0, opp: 'S' },
    { name: 'S', dr:  1, dc:  0, opp: 'N' },
    { name: 'E', dr:  0, dc:  1, opp: 'W' },
    { name: 'W', dr:  0, dc: -1, opp: 'E' },
  ];

  function ensureMazeConnectivity(): void {
    const reachable: boolean[][] = Array.from({ length: rows }, () => Array(cols).fill(false));
    const queue = [{ r: 0, c: 0 }];
    reachable[0]![0] = true;

    while (queue.length) {
      const cur = queue.shift()!;
      const cell = grid[cur.r]![cur.c]!;
      for (const d of dirs) {
        if (!cell.walls[d.name]) {
          const nr = cur.r + d.dr, nc = cur.c + d.dc;
          if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && !reachable[nr]![nc]) {
            reachable[nr]![nc] = true;
            queue.push({ r: nr, c: nc });
          }
        }
      }
    }

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (!reachable[r]![c]) {
          for (const d of dirs) {
            const nr = r + d.dr, nc = c + d.dc;
            if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && reachable[nr]![nc]) {
              grid[r]![c]!.walls[d.name] = false;
              grid[nr]![nc]!.walls[d.opp] = false;
              queue.push({ r, c });
              reachable[r]![c] = true;
              while (queue.length) {
                const qcur = queue.shift()!;
                const qcell = grid[qcur.r]![qcur.c]!;
                for (const qd of dirs) {
                  if (!qcell.walls[qd.name]) {
                    const qnr = qcur.r + qd.dr, qnc = qcur.c + qd.dc;
                    if (qnr >= 0 && qnr < rows && qnc >= 0 && qnc < cols && !reachable[qnr]![qnc]) {
                      reachable[qnr]![qnc] = true;
                      queue.push({ r: qnr, c: qnc });
                    }
                  }
                }
              }
              break;
            }
          }
        }
      }
    }
  }

  // 1. ルーム(大広間)の生成 (7x7以上のダンジョンで有効)
  const rooms: MazeRoom[] = [];
  const targetRoomCount = (typeof opts.roomCount === 'number')
    ? opts.roomCount
    : (cols >= 7 && rows >= 7 ? (cols >= 11 ? 3 : 2) : 0);

  const minRoomSize = opts.minRoomSize ?? 2;
  const maxRoomSize = opts.maxRoomSize ?? (cols >= 9 ? 3 : 2);

  const maxAttempts = 30;
  let attempts = 0;

  while (rooms.length < targetRoomCount && attempts < maxAttempts) {
    attempts++;
    const rw = Math.floor(Math.random() * (maxRoomSize - minRoomSize + 1)) + minRoomSize;
    const rh = Math.floor(Math.random() * (maxRoomSize - minRoomSize + 1)) + minRoomSize;

    // (0,0) 付近のスタート地点を避けて配置
    const rx = Math.floor(Math.random() * (cols - rw - 1)) + 1;
    const ry = Math.floor(Math.random() * (rows - rh - 1)) + 1;

    // 既存の部屋と重ならないかチェック (1セル以上の間隔)
    const overlaps = rooms.some(rm => {
      return !(rx + rw < rm.c - 1 || rx > rm.c + rm.w || ry + rh < rm.r - 1 || ry > rm.r + rm.h);
    });

    if (!overlaps) {
      const newRoom: MazeRoom = {
        r: ry,
        c: rx,
        w: rw,
        h: rh,
        centerR: ry + Math.floor(rh / 2),
        centerC: rx + Math.floor(rw / 2),
      };
      rooms.push(newRoom);

      // 部屋の内部セルを初期化（訪問済みにし、内部の壁を撤去）
      for (let r = ry; r < ry + rh; r++) {
        for (let c = rx; c < rx + rw; c++) {
          grid[r]![c]!.visited = true;
          if (r > ry) grid[r]![c]!.walls.N = false;
          if (r < ry + rh - 1) grid[r]![c]!.walls.S = false;
          if (c > rx) grid[r]![c]!.walls.W = false;
          if (c < rx + rw - 1) grid[r]![c]!.walls.E = false;
        }
      }
    }
  }

  currentMazeRooms = rooms;
  if (typeof window !== 'undefined') window.currentMazeRooms = rooms;

  // 2. 各部屋の外周壁に1〜2箇所の出入口(ドア)を開ける
  const doorCandidates: { fromR: number; fromC: number; toR: number; toC: number; dir: MazeDirectionName; opp: MazeDirectionName }[] = [];
  rooms.forEach(rm => {
    const doors: typeof doorCandidates = [];
    for (let r = rm.r; r < rm.r + rm.h; r++) {
      for (let c = rm.c; c < rm.c + rm.w; c++) {
        for (const d of dirs) {
          const nr = r + d.dr, nc = c + d.dc;
          if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && !grid[nr]![nc]!.visited) {
            doors.push({ fromR: r, fromC: c, toR: nr, toC: nc, dir: d.name, opp: d.opp });
          }
        }
      }
    }
    if (doors.length > 0) {
      const doorCount = Math.min(doors.length, Math.random() < 0.5 ? 2 : 1);
      for (let i = 0; i < doorCount; i++) {
        const idx = Math.floor(Math.random() * doors.length);
        const chosen = doors.splice(idx, 1)[0]!;
        grid[chosen.fromR]![chosen.fromC]!.walls[chosen.dir] = false;
        grid[chosen.toR]![chosen.toC]!.walls[chosen.opp] = false;
        doorCandidates.push(chosen);
      }
    }
  });

  // 3. 通路の迷路生成 (再帰バックトラッカー)
  const stack: { r: number; c: number }[] = [{ r: 0, c: 0 }];
  grid[0]![0]!.visited = true;

  doorCandidates.forEach(d => {
    if (!grid[d.toR]![d.toC]!.visited) {
      grid[d.toR]![d.toC]!.visited = true;
      stack.push({ r: d.toR, c: d.toC });
    }
  });

  while (stack.length) {
    const cur = stack[stack.length - 1]!;
    const neighbors: { r: number; c: number; dir: (typeof dirs)[number] }[] = [];
    for (const d of dirs) {
      const nr = cur.r + d.dr, nc = cur.c + d.dc;
      if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && !grid[nr]![nc]!.visited) {
        neighbors.push({ r: nr, c: nc, dir: d });
      }
    }
    if (neighbors.length) {
      const next = neighbors[Math.floor(Math.random() * neighbors.length)]!;
      grid[cur.r]![cur.c]!.walls[next.dir.name]  = false;
      grid[next.r]![next.c]!.walls[next.dir.opp] = false;
      grid[next.r]![next.c]!.visited             = true;
      stack.push({ r: next.r, c: next.c });
    } else {
      stack.pop();
      if (stack.length === 0) {
        for (let r = 0; r < rows; r++) {
          let found = false;
          for (let c = 0; c < cols; c++) {
            if (!grid[r]![c]!.visited) {
              for (const d of dirs) {
                const nr = r + d.dr, nc = c + d.dc;
                if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && grid[nr]![nc]!.visited) {
                  grid[r]![c]!.walls[d.name] = false;
                  grid[nr]![nc]!.walls[d.opp] = false;
                  grid[r]![c]!.visited = true;
                  stack.push({ r, c });
                  found = true;
                  break;
                }
              }
            }
            if (found) break;
          }
          if (found) break;
        }
      }
    }
  }

  // 4. 完全連結性の保証
  ensureMazeConnectivity();

  return grid;
}

/** BFSでスタートから最も遠いセルを探す (ボス配置用) */
function findFarthestCell(grid: MazeCell[][], cols: number, rows: number, startR: number = 0, startC: number = 0): { r: number; c: number; d: number } {
  const dist = grid.map(row => row.map(() => -1));
  const queue = [{ r: startR, c: startC }];
  dist[startR]![startC] = 0;
  let farthest = { r: startR, c: startC, d: 0 };

  while (queue.length) {
    const cur  = queue.shift()!;
    const d    = dist[cur.r]![cur.c]!;
    if (d > farthest.d) farthest = { r: cur.r, c: cur.c, d };
    const cell  = grid[cur.r]![cur.c]!;
    const moves: { r: number; c: number }[] = [];
    if (!cell.walls.N) moves.push({ r: cur.r - 1, c: cur.c });
    if (!cell.walls.S) moves.push({ r: cur.r + 1, c: cur.c });
    if (!cell.walls.E) moves.push({ r: cur.r,     c: cur.c + 1 });
    if (!cell.walls.W) moves.push({ r: cur.r,     c: cur.c - 1 });
    for (const m of moves) {
      if (dist[m.r]![m.c] === -1) {
        dist[m.r]![m.c] = d + 1;
        queue.push(m);
      }
    }
  }
  return farthest;
}

/** グリッド全体のBFS距離を返す (2026/07/25 追加: 2番目に遠いセルの特定などに使う) */
function bfsDistances(grid: MazeCell[][], cols: number, rows: number, startR: number = 0, startC: number = 0): number[][] {
  const dist = grid.map(row => row.map(() => -1));
  const queue = [{ r: startR, c: startC }];
  dist[startR]![startC] = 0;
  while (queue.length) {
    const cur  = queue.shift()!;
    const d    = dist[cur.r]![cur.c]!;
    const cell = grid[cur.r]![cur.c]!;
    const moves: { r: number; c: number }[] = [];
    if (!cell.walls.N) moves.push({ r: cur.r - 1, c: cur.c });
    if (!cell.walls.S) moves.push({ r: cur.r + 1, c: cur.c });
    if (!cell.walls.E) moves.push({ r: cur.r,     c: cur.c + 1 });
    if (!cell.walls.W) moves.push({ r: cur.r,     c: cur.c - 1 });
    for (const m of moves) {
      if (dist[m.r]![m.c] === -1) {
        dist[m.r]![m.c] = d + 1;
        queue.push(m);
      }
    }
  }
  return dist;
}

/**
 * スタートから2番目に遠いセルを探す (2026/07/25 追加)
 */
function findSecondFarthestCell(grid: MazeCell[][], cols: number, rows: number, excludeR: number, excludeC: number): { r: number; c: number; d: number } {
  const dist = bfsDistances(grid, cols, rows);
  let best = { r: 0, c: 0, d: -1 };
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (r === excludeR && c === excludeC) continue;
      if (dist[r]![c]! > best.d) best = { r, c, d: dist[r]![c]! };
    }
  }
  return best;
}

/**
 * 迷路を「ブレイド化」する (2026/08/13 追加)。
 */
function braidMaze(grid: MazeCell[][], cols: number, rows: number, loopChance: number = window.MAZE_BRAID_CHANCE || 0.2): void {
  const dirs: MazeDirection[] = [
    { name: 'N', dr: -1, dc:  0, opp: 'S' },
    { name: 'S', dr:  1, dc:  0, opp: 'N' },
    { name: 'E', dr:  0, dc:  1, opp: 'W' },
    { name: 'W', dr:  0, dc: -1, opp: 'E' },
  ];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cell = grid[r]![c]!;
      const openCount = dirs.reduce((n, d) => n + (cell.walls[d.name] ? 0 : 1), 0);
      if (openCount !== 1) continue;           // 行き止まり(開いている方向が1つ)だけが対象
      if (Math.random() > loopChance) continue; // 確率で「あえて」行き止まりのまま残す

      const candidates = dirs.filter(d => {
        if (!cell.walls[d.name]) return false;
        const nr = r + d.dr, nc = c + d.dc;
        return nr >= 0 && nr < rows && nc >= 0 && nc < cols;
      });
      if (candidates.length === 0) continue;

      const chosen = candidates[Math.floor(Math.random() * candidates.length)]!;
      cell.walls[chosen.name] = false;
      grid[r + chosen.dr]![c + chosen.dc]!.walls[chosen.opp] = false;
    }
  }
}

/* ---------------------------------------------------------
   壁セグメントの生成・当たり判定
--------------------------------------------------------- */
interface MazeWallCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface MazeRemovableWallHandle {
  mesh: any;
  collider: MazeWallCollider;
}

function createMazeWallSegmentMesh(width: number, wallH: number, depth: number): any {
  const createGeometry = (window as any).createMazeWallGeometry;
  const geometry = typeof createGeometry === 'function'
    ? createGeometry(width, wallH, depth)
    : new THREE.BoxGeometry(width, wallH, depth);
  const mesh = new THREE.Mesh(geometry, wallMat);
  if (depth > width) mesh.rotation.y = Math.PI / 2;
  return mesh;
}

function addWallSegment(cx: number, cz: number, width: number, depth: number): void {
  if (mazeThemeNeedsColorRefresh) {
    applyMazeVisualTheme(typeof currentStageNo === 'number' ? currentStageNo : 1);
    mazeThemeNeedsColorRefresh = false;
  }
  const wallH = typeof window.WALL_HEIGHT === 'number' ? window.WALL_HEIGHT : 2.5;
  const mesh = createMazeWallSegmentMesh(width, wallH, depth);
  mesh.position.set(cx, 0, cz);
  mesh.castShadow    = true;
  mesh.receiveShadow = true;
  if (window.scene) window.scene.add(mesh);
  mazeWallMeshes.push(mesh);
  mazeWallColliders.push({
    minX: cx - width / 2, maxX: cx + width / 2,
    minZ: cz - depth / 2, maxZ: cz + depth / 2,
  });
}

/**
 * 取り外し可能な壁セグメント (2026/08/04 追加: ステージ6の「釣りゲート」用)。
 */
function addRemovableWallSegment(cx: number, cz: number, width: number, depth: number): MazeRemovableWallHandle {
  if (mazeThemeNeedsColorRefresh) {
    applyMazeVisualTheme(typeof currentStageNo === 'number' ? currentStageNo : 1);
    mazeThemeNeedsColorRefresh = false;
  }
  const wallH = typeof window.WALL_HEIGHT === 'number' ? window.WALL_HEIGHT : 2.5;
  const mesh = createMazeWallSegmentMesh(width, wallH, depth);
  mesh.position.set(cx, 0, cz);
  mesh.castShadow    = true;
  mesh.receiveShadow = true;
  if (window.scene) window.scene.add(mesh);
  mazeWallMeshes.push(mesh);
  const collider = {
    minX: cx - width / 2, maxX: cx + width / 2,
    minZ: cz - depth / 2, maxZ: cz + depth / 2,
  };
  mazeWallColliders.push(collider);
  return { mesh, collider };
}

function removeRemovableWallSegment(handle: MazeRemovableWallHandle): void {
  if (!handle) return;
  if (window.scene) window.scene.remove(handle.mesh);
  mazeWallMeshes    = mazeWallMeshes.filter(m => m !== handle.mesh);
  mazeWallColliders = mazeWallColliders.filter(c => c !== handle.collider);
}

/* ---------------------------------------------------------
   ボタン(スイッチ)ギミック (2026/08/12 追加)
--------------------------------------------------------- */
let switchButtons: MazeSwitchButton[] = []; // { mesh, x, z, groupId, pressed }
let switchGates: MazeSwitchGate[]    = []; // { handle, groupId, requiredCount, opened }
let switchHintUntil: number        = 0;
let switchInteractionUntil: number = 0;

/** ボタンの見た目 (押されるとへこんで色が変わる、餅の的をイメージ) */
function buildSwitchButton(): any {
  const g = new THREE.Group();
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 0.6, 0.22, 12),
    new THREE.MeshStandardMaterial({ color: 0x5a4a3a, flatShading: true, roughness: 0.8 })
  );
  base.position.y = 0.11;
  base.castShadow = true;
  g.add(base);

  const padMat = new THREE.MeshStandardMaterial({
    color: 0xd8a850, emissive: 0x5a3010, emissiveIntensity: 0.25, flatShading: true,
  });
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.14, 12), padMat);
  pad.position.y = 0.29;
  pad.castShadow = true;
  g.add(pad);

  const light = new THREE.PointLight(0xffcf80, 0, 3.2, 2); // 初期は消灯
  light.position.y = 0.5;
  g.add(light);

  g.userData.pad    = pad;
  g.userData.padMat = padMat;
  g.userData.light  = light;
  return g;
}

/** ボタンの見た目を「押された状態」にする(演出込みのpressSwitchButtonと、演出無しの復元処理の共通部分) */
function applySwitchButtonPressedVisual(btn: MazeSwitchButton): void {
  btn.mesh.userData.pad.position.y = 0.20;
  btn.mesh.userData.padMat.color.setHex(0x7ad06a);
  btn.mesh.userData.padMat.emissive.setHex(0x1a4a10);
  btn.mesh.userData.light.intensity = 1.1;
}

/** 指定groupIdの押下数がrequiredCountに達しているゲートを(演出無しで)開く */
function tryOpenSwitchGatesSilently(groupId: string | number): void {
  const pressedCount = switchButtons.filter(b => b.groupId === groupId && b.pressed).length;
  for (const gate of switchGates) {
    if (gate.opened || gate.groupId !== groupId) continue;
    if (pressedCount >= gate.requiredCount) {
      gate.opened = true;
      removeRemovableWallSegment(gate.handle);
    }
  }
}

/**
 * ボタンを1つ配置する。同じgroupIdのボタン全てが押されると対応するゲートが開く。
 * idを渡しておくと、以前このidで既に押されていた場合(学びの回廊から戻った場合など)は
 * 押された見た目・状態のまま復元される (2026/09/11 追加。openedChestIdsと同じ考え方)。
 */
function spawnSwitchButton(x: number, z: number, groupId: string | number, id: string | null = null, colorHex?: number): void {
  const mesh = buildSwitchButton();
  mesh.position.set(x, 0, z);
  if (typeof colorHex === 'number' && mesh.userData.padMat) {
    mesh.userData.padMat.color.setHex(colorHex);
    mesh.userData.padMat.emissive.setHex(colorHex);
  }
  if (window.scene) window.scene.add(mesh);
  const btn: MazeSwitchButton = { mesh, x, z, groupId, pressed: false, id };
  switchButtons.push(btn);
  if (id && pressedSwitchIds.has(id)) {
    btn.pressed = true;
    applySwitchButtonPressedVisual(btn);
    tryOpenSwitchGatesSilently(groupId);
  }
}

/**
 * 取り外し可能な壁を「ゲート」として登録する。
 */
function registerSwitchGate(handle: any, groupId: string | number, requiredCount: number): void {
  switchGates.push({ handle, groupId, requiredCount, opened: false });
}

function pressSwitchButton(btn: MazeSwitchButton): void {
  btn.pressed = true;
  applySwitchButtonPressedVisual(btn);
  if (btn.id) pressedSwitchIds.add(btn.id);
  if (typeof window.SFX !== 'undefined' && typeof window.SFX.pickup === 'function') window.SFX.pickup();

  const pressedCount = switchButtons.filter(b => b.groupId === btn.groupId && b.pressed).length;
  let openedNow = false;
  for (const gate of switchGates) {
    if (gate.opened || gate.groupId !== btn.groupId) continue;
    if (pressedCount >= gate.requiredCount) {
      gate.opened = true;
      removeRemovableWallSegment(gate.handle);
      openedNow = true;
    }
  }
  if (openedNow) {
    if (typeof window.showToast === 'function') window.showToast('ゴゴゴゴ……どこかで扉が開いた音がした！');
  } else {
    const need = (switchGates.find(g => g.groupId === btn.groupId)?.requiredCount || 0) - pressedCount;
    if (need > 0 && typeof window.showToast === 'function') {
      const message = String(btn.groupId) === 'stage3-f1-fruit-colors'
        ? `フルーツの色を見つけた！ (あと ${need}色)`
        : String(btn.groupId) === 'stage5-f1-spirit-light'
          ? `精霊の光が ともった！ (あと ${need}つ)`
          : `ボタンを押した！ (のこり ${need}こ)`;
      window.showToast(message);
    }
  }
}

/** ボタン演出とZキー押下判定(毎フレーム呼び出す) */
function updateSwitchButtons(): void {
  if (currentMapMode !== 'stage' || !switchButtons.length) return;
  if (typeof window.dialogueOpen !== 'undefined' && window.dialogueOpen) return;
  // 2026/09/01 修正: 宝箱確認は汎用ConfirmDialogに移行したので window.confirmDialogOpen を見る。
  // 2026/09/03 修正: ゲート確認(ボスの間)も同じく汎用ConfirmDialogへ移行したため、
  // window.confirmDialogOpen 側のチェックだけで両方カバーされるようになった。
  if (typeof window.confirmDialogOpen !== 'undefined' && window.confirmDialogOpen) return;
  if (window.battleState) return;

  const player = window.player;
  const keys = window.keys || {};
  if (!player) return;

  for (const btn of switchButtons) {
    if (btn.pressed) continue;
    const dist = Math.hypot(player.position.x - btn.x, player.position.z - btn.z);
    if (dist > 1.6) continue;
    if ((keys['z'] || keys['enter']) && performance.now() > switchInteractionUntil) {
      switchInteractionUntil = performance.now() + 900;
      pressSwitchButton(btn);
      return;
    }
    if (performance.now() > switchHintUntil) {
      switchHintUntil = performance.now() + 2200;
      if (typeof window.showToast === 'function') window.showToast('Zをおして ボタンをおす');
    }
  }
}

/** 指定座標(x,z)が壁コライダーと衝突しているか判定 */
function collidesWithWalls(x: number, z: number, radius: number): boolean {
  for (const w of mazeWallColliders) {
    const cx = Math.max(w.minX, Math.min(x, w.maxX));
    const cz = Math.max(w.minZ, Math.min(z, w.maxZ));
    const dx = x - cx, dz = z - cz;
    if (dx * dx + dz * dz < radius * radius) return true;
  }
  return false;
}

/** 飾りにつける丸い当たり判定の候補(中心 x,z と半径 r)。実際の判定は主人公の半径(0.5)が足される */
interface PropObstacleCandidate { x: number; z: number; r: number; }
/** どんな飾りを置いても「行けなくならない」ようにしたい地点(出発点・ボス・敵・宝箱など) */
interface MazeKeyPoint { x: number; z: number; }

/**
 * 2026/11/25 追加: 飾り(岩・キノコ・小物)に丸い当たり判定(obstacles)を足す。ただし「詰まない」ことを確かめてから足す。
 * 当たり判定を足したせいで通路がふさがる・出発点やボスに行けなくなる、が起きないよう、1つずつ次を確かめる:
 *   ・重要地点(keyPoints)から、判定の輪まで十分あいている
 *   ・仮に足した状態で、出発点(keyPoints[0])から行ける場所が「その輪の分だけ」しか減らない(=どこも切り離されない)
 *   ・足す前に行けた重要地点に、足したあとも行ける
 * 条件を満たさない飾りには当たり判定をつけない(見た目だけ。すり抜けられる)。
 * 行ける場所と無関係な飾り(壁の外など)にも付けない。足せた個数を返す。
 * 壁との判定は main.ts と同じ 0.4、丸型障害物との判定は 0.5 で、0.25 刻みの格子で調べる。
 */
function addSafePropObstacles(candidates: PropObstacleCandidate[], keyPoints: MazeKeyPoint[]): number {
  if (!candidates || candidates.length === 0 || !keyPoints || keyPoints.length === 0 || mazeWallColliders.length === 0) return 0;
  const WALL_R = 0.4;
  const PLAYER_R = 0.5;
  const STEP = 0.25;
  const KEY_GAP = 0.7;

  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const w of mazeWallColliders) {
    minX = Math.min(minX, w.minX); maxX = Math.max(maxX, w.maxX);
    minZ = Math.min(minZ, w.minZ); maxZ = Math.max(maxZ, w.maxZ);
  }
  minX -= 1; minZ -= 1; maxX += 1; maxZ += 1;
  const nx = Math.floor((maxX - minX) / STEP) + 1;
  const nz = Math.floor((maxZ - minZ) / STEP) + 1;
  const total = nx * nz;
  if (total > 600000) return 0;
  const blocked = new Uint8Array(total);

  // 円(中心 ox,oz・半径 reach)に重なる格子点をふさぐ。newly があれば「新しくふさいだ点」を入れる
  const markCircle = (ox, oz, reach, newly) => {
    const i0 = Math.max(0, Math.floor((ox - reach - minX) / STEP)), i1 = Math.min(nx - 1, Math.ceil((ox + reach - minX) / STEP));
    const j0 = Math.max(0, Math.floor((oz - reach - minZ) / STEP)), j1 = Math.min(nz - 1, Math.ceil((oz + reach - minZ) / STEP));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const dx = minX + i * STEP - ox, dz = minZ + j * STEP - oz;
        if (dx * dx + dz * dz >= reach * reach) continue;
        const k = j * nx + i;
        if (!blocked[k]) { blocked[k] = 1; if (newly) newly.push(k); }
      }
    }
  };
  // 壁(四角)は、四角の外側 WALL_R までをふさぐ(collidesWithWalls と同じ判定)
  for (const w of mazeWallColliders) {
    const i0 = Math.max(0, Math.floor((w.minX - WALL_R - minX) / STEP)), i1 = Math.min(nx - 1, Math.ceil((w.maxX + WALL_R - minX) / STEP));
    const j0 = Math.max(0, Math.floor((w.minZ - WALL_R - minZ) / STEP)), j1 = Math.min(nz - 1, Math.ceil((w.maxZ + WALL_R - minZ) / STEP));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const x = minX + i * STEP, z = minZ + j * STEP;
        const dx = x - Math.max(w.minX, Math.min(x, w.maxX)), dz = z - Math.max(w.minZ, Math.min(z, w.maxZ));
        if (dx * dx + dz * dz < WALL_R * WALL_R) blocked[j * nx + i] = 1;
      }
    }
  }
  obstacles.forEach((o) => markCircle(o.x, o.z, o.r + PLAYER_R, null));

  const nodeOf = (x, z) => {
    const i = Math.round((x - minX) / STEP), j = Math.round((z - minZ) / STEP);
    return (i < 0 || j < 0 || i >= nx || j >= nz) ? -1 : j * nx + i;
  };
  const queue = new Int32Array(total);
  const flood = (startK) => {
    const seen = new Uint8Array(total);
    if (startK < 0 || blocked[startK]) return { count: 0, seen };
    let head = 0, tail = 0;
    queue[tail++] = startK; seen[startK] = 1;
    while (head < tail) {
      const k = queue[head++];
      const i = k % nx;
      if (i > 0 && !blocked[k - 1] && !seen[k - 1]) { seen[k - 1] = 1; queue[tail++] = k - 1; }
      if (i < nx - 1 && !blocked[k + 1] && !seen[k + 1]) { seen[k + 1] = 1; queue[tail++] = k + 1; }
      if (k >= nx && !blocked[k - nx] && !seen[k - nx]) { seen[k - nx] = 1; queue[tail++] = k - nx; }
      if (k + nx < total && !blocked[k + nx] && !seen[k + nx]) { seen[k + nx] = 1; queue[tail++] = k + nx; }
    }
    return { count: tail, seen };
  };

  const startK = nodeOf(keyPoints[0]!.x, keyPoints[0]!.z);
  let state = flood(startK);
  if (state.count === 0) return 0; // 出発点がふさがっていて確かめられない → 何も足さない(安全側)
  const keyNodes = keyPoints.map((p) => nodeOf(p.x, p.z));
  const keyWasReachable = keyNodes.map((k) => k >= 0 && state.seen[k] === 1);

  let added = 0;
  for (const cand of candidates) {
    const reach = cand.r + PLAYER_R;
    if (keyPoints.some((p) => Math.hypot(p.x - cand.x, p.z - cand.z) < reach + KEY_GAP)) continue;
    const newly = [];
    markCircle(cand.x, cand.z, reach, newly);
    const undo = () => { for (const k of newly) blocked[k] = 0; };
    const reachedNow = newly.filter((k) => state.seen[k] === 1).length;
    if (reachedNow === 0) { undo(); continue; } // 行ける場所と関係ない(壁の外など)
    const after = flood(startK);
    const keepsKeys = keyNodes.every((k, idx) => !keyWasReachable[idx] || (k >= 0 && after.seen[k] === 1));
    if (after.count < state.count - reachedNow || !keepsKeys) { undo(); continue; } // どこかを切り離す → つけない
    obstacles.push({ x: cand.x, z: cand.z, r: cand.r });
    state = after;
    added++;
  }
  return added;
}
window.addSafePropObstacles = addSafePropObstacles;

/**
 * ステージ1〜13の迷路装飾を、通行可能性を確認してから当たり判定へ登録する。
 * setupMazeFloorから遅延実行し、各ステージが敵・宝箱・ボス門を配置し終えた後に評価する。
 */
function scheduleSafeStagePropObstacles(): void {
  const generation = mazeSceneGeneration;
  const stageNo = currentStageNo;
  if (stageNo < 1 || stageNo > 13 || currentMapMode !== 'stage') return;
  setTimeout(() => {
    if (generation !== mazeSceneGeneration || currentStageNo !== stageNo || currentMapMode !== 'stage') return;
    const candidates: { x: number; z: number; r: number }[] = [];
    stageDecorations.filter((obj: any) => obj?.userData?.mazePropObstacleCandidate).forEach((obj: any) => {
      obj.updateWorldMatrix?.(true, true);
      const box = new THREE.Box3().setFromObject(obj);
      if (box.isEmpty()) return;
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      if (size.y < 0.45) return;
      const r = Math.min(0.9, Math.max(0.25, Math.min(size.x, size.z) * 0.35));
      candidates.push({ x: center.x, z: center.z, r });
    });
    if (!candidates.length || typeof addSafePropObstacles !== 'function') return;
    const keyPoints: { x: number; z: number }[] = [];
    if (window.player) keyPoints.push({ x: window.player.position.x, z: window.player.position.z });
    enemies.forEach((enemy: any) => { if (enemy.mesh) keyPoints.push({ x: enemy.mesh.position.x, z: enemy.mesh.position.z }); });
    chests.forEach((chest: any) => { if (chest.mesh) keyPoints.push({ x: chest.mesh.position.x, z: chest.mesh.position.z }); });
    if (bossGate && bossGate.x !== null && bossGate.z !== null) keyPoints.push({ x: bossGate.x, z: bossGate.z });
    if (keyPoints.length) addSafePropObstacles(candidates, keyPoints);
  }, 0);
}
window.scheduleSafeStagePropObstacles = scheduleSafeStagePropObstacles;

/* ---------------------------------------------------------
   宝箱
--------------------------------------------------------- */
/**
 * @param isGolden 見た目と報酬倍率(コイン多め・装備ドロップ確定/高レア寄り)だけを決める「金色」フラグ。
 * @param isBossReward これがtrueの宝箱だけが、ものがたりアイテム(あかし)を渡し、島へ自動的に
 *   送り返す(ボス撃破直後の金の宝箱専用)。スイッチ仕掛けや隠し部屋などの「見た目は金だが
 *   探索中のおまけ報酬」の宝箱はisGoldenだけtrueにしてisBossRewardはfalseのままにする
 *   (2026/09/10 追加: 以前はisGoldenだけで両方を兼ねていたため、探索中の金の宝箱を開けると
 *   ステージクリア扱いで島に戻されてしまうバグがあった)。
 */
/**
 * 2026/10/23 追加: この宝箱をミミックにするか。迷路に並ぶ「ふつうの宝箱」(…-chest-行-列 / stage4-chest-番号)だけが対象で、
 * 奥の固定宝箱・金の宝箱・隠し宝箱・ボス報酬は対象外。id の文字列から決めるので、読み込み直しても同じ箱が同じ結果になる。
 */
function isMimicChestId(id: string | null, stageNo: number | null | undefined): boolean {
  if (!id || typeof stageNo !== 'number') return false;
  const first = (typeof MIMIC_FIRST_STAGE !== 'undefined') ? MIMIC_FIRST_STAGE : 3;
  const oneIn = (typeof MIMIC_CHEST_ONE_IN !== 'undefined') ? MIMIC_CHEST_ONE_IN : 6;
  if (stageNo < first || stageNo > 11) return false; // ステージ12は専用の偽宝箱を置いている
  if (!/-chest-\d+(-\d+)?$/.test(id)) return false;
  let h = 5381;
  for (let i = 0; i < id.length; i++) h = ((h * 33) ^ id.charCodeAt(i)) >>> 0;
  return h % oneIn === 0;
}

function spawnChest(x: number, z: number, isGolden: boolean = false, id: string | null = null, isBossReward: boolean = false): boolean {
  // ボス報酬の金箱だけは従来IDがnullで、再訪時に再出現する余地があった。
  // ステージ番号を含む固定IDにして、通常の開封済み箱と同じ保存経路へ乗せる。
  if (isBossReward && !id) id = `stage${currentStageNo || 1}-boss-reward-chest`;
  // 2026/11/10 修正: 開封済みで出さなかったときは false を返す。呼び出し側(ボス撃破処理)が
  // 「金の宝箱が出現した！」と案内して宝箱を開けるのを待ち続け、宝箱が無いのに島へ戻れなくなっていた。
  if (id && openedChestIds.has(id)) return false;
  if (!isGolden && !isBossReward && isMimicChestId(id, currentStageNo)) { spawnMimicChest(x, z, id); return true; }

  const mesh = (typeof window.buildChest === 'function') ? window.buildChest() : new THREE.Group();
  if (isGolden) {
    mesh.traverse((child: any) => {
      if (!child.material?.color) return;
      child.material.color.setHex(child.material.color.getHex() === 0xd9a13c ? 0xffd447 : 0xb87818);
      child.material.emissive?.setHex(0x4a2600);
      if (child.material.emissiveIntensity !== undefined) child.material.emissiveIntensity = 0.35;
    });
  }
  mesh.position.set(x, 0, z);
  if (window.scene) window.scene.add(mesh);
  const marker = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xffe45e })
  );
  marker.position.y = 1.8;
  mesh.add(marker);
  mesh.rotation.y = (Math.random() - 0.5) * 0.4;
  chests.push({ mesh, opened: false, isGolden, id, isMimic: false, isBossReward });
  return true;
}

function spawnMimicChest(x: number, z: number, id: string | null = null): void {
  if (id && openedChestIds.has(id)) return;

  const mesh = (typeof window.buildChest === 'function') ? window.buildChest() : new THREE.Group();
  mesh.position.set(x, 0, z);
  mesh.rotation.y = (Math.random() - 0.5) * 0.4;
  if (window.scene) window.scene.add(mesh);
  const marker = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff5b75 }));
  marker.position.y = 1.8;
  mesh.add(marker);
  chests.push({ mesh, opened: false, isGolden: false, id, isMimic: true, isBossReward: false });
}

interface ChestLootEntry {
  type: 'coin' | 'equip' | 'story';
  icon: string;
  name: string;
  badgeClass: string;
  stars?: string;
  statTag?: string;
  subText?: string;
}

function showChestLootPopup(entries: ChestLootEntry[], onDone?: () => void): void {
  const modal = document.getElementById('chest-loot-modal');
  const container = document.getElementById('chest-loot-items-container');
  const closeBtn = document.getElementById('btn-chest-loot-close');
  if (!modal || !container) {
    if (onDone) onDone();
    return;
  }

  container.innerHTML = '';
  entries.forEach((item, index) => {
    const card = document.createElement('div');
    card.className = 'chest-loot-card';
    card.style.animationDelay = `${index * 0.1}s`;

    const badge = document.createElement('div');
    badge.className = `chest-item-badge ${item.badgeClass}`;
    badge.textContent = item.icon;

    const info = document.createElement('div');
    info.className = 'chest-item-info';

    const name = document.createElement('div');
    name.className = 'chest-item-name';
    name.textContent = item.name;
    info.appendChild(name);

    if (item.stars || item.statTag || item.subText) {
      const meta = document.createElement('div');
      meta.className = 'chest-item-meta';
      if (item.stars) {
        const starsSpan = document.createElement('span');
        starsSpan.className = 'chest-loot-stars';
        starsSpan.textContent = item.stars;
        meta.appendChild(starsSpan);
      }
      if (item.statTag) {
        const tagSpan = document.createElement('span');
        tagSpan.className = 'chest-item-stat-tag';
        tagSpan.textContent = item.statTag;
        meta.appendChild(tagSpan);
      }
      if (item.subText) {
        const subSpan = document.createElement('span');
        subSpan.style.color = '#71717a';
        subSpan.textContent = item.subText;
        meta.appendChild(subSpan);
      }
      info.appendChild(meta);
    }

    card.appendChild(badge);
    card.appendChild(info);
    container.appendChild(card);
  });

  modal.style.display = 'flex';
  if (typeof window.SFX !== 'undefined' && typeof window.SFX.coin === 'function') {
    window.SFX.coin();
  }

  let closed = false;
  const handleClose = () => {
    if (closed) return;
    closed = true;
    modal.style.display = 'none';
    if (closeBtn) closeBtn.removeEventListener('click', handleClose);
    modal.removeEventListener('click', handleOverlayClick);
    window.removeEventListener('keydown', handleKeyClose);
    if (onDone) onDone();
  };

  const handleOverlayClick = (e: MouseEvent) => {
    if (e.target === modal) handleClose();
  };

  const handleKeyClose = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape' || e.key === 'z' || e.key === 'Z') {
      handleClose();
    }
  };

  if (closeBtn) closeBtn.addEventListener('click', handleClose);
  modal.addEventListener('click', handleOverlayClick);
  window.addEventListener('keydown', handleKeyClose);
}

let goldenChestFxTimer: number = 0;
/**
 * 2026/12/03 追加: 金の宝箱だけの特別演出。中身のアイコンを画面中央に大きくポップさせる。
 * iconHtml があればそれ(SVGアイコン)を優先し、無ければ icon(絵文字)を大きく出す。
 * どちらも無い中身でも、コインのSVGアイコン+名前で「金の宝箱らしい」見せ方に落ちる。
 * 操作は止めない(要素側が pointer-events: none)ので、後ろの会話・クリア画面はそのまま進む。
 */
function showGoldenChestFx(icon: string, name: string, iconHtml: string = ''): void {
  const fx = document.getElementById('golden-chest-fx');
  const iconEl = document.getElementById('golden-chest-fx-icon');
  const nameEl = document.getElementById('golden-chest-fx-name');
  if (!fx || !iconEl || !nameEl) return;
  if (iconHtml) iconEl.innerHTML = iconHtml;
  else if (icon) iconEl.textContent = icon;
  else iconEl.innerHTML = '<span class="icon-coin"></span>';
  nameEl.textContent = name || '金の宝箱';
  fx.classList.remove('show');
  void fx.offsetWidth; // 連続で開けたときにアニメーションを頭から再生し直す
  fx.classList.add('show');
  if (goldenChestFxTimer) window.clearTimeout(goldenChestFxTimer);
  goldenChestFxTimer = window.setTimeout(() => { fx.classList.remove('show'); }, 1750);
}
if (typeof window !== 'undefined') window.showGoldenChestFx = showGoldenChestFx;

function openChest(chest: MazeChest): void {
  if (chest.opened) return;
  chest.opened = true;
  const chestGeneration = mazeSceneGeneration;
  if (chest.isMimic) {
    if (chest.id) {
      openedChestIds.add(chest.id);
      if (typeof window.saveGame === 'function') window.saveGame(false);
    }
    if (typeof window.SFX !== 'undefined' && typeof window.SFX.hitBig === 'function') window.SFX.hitBig();
    if (typeof window.showToast === 'function') window.showToast('ギギギ……その宝箱、動いた！？ ミミックだ！');
    if (typeof window.playChestOpenAnimation === 'function') window.playChestOpenAnimation(chest, false);
    if (typeof window.triggerChestOpenAnimation === 'function') window.triggerChestOpenAnimation(chest);
    setTimeout(() => {
      if (mazeSceneGeneration !== chestGeneration || currentMapMode !== 'stage') return;
      if (window.scene) window.scene.remove(chest.mesh);
      if (typeof window.spawnMimic === 'function') window.spawnMimic(chest.mesh.position.x, chest.mesh.position.z);
    }, 420);
    return;
  }
  if (typeof window.SFX !== 'undefined' && typeof window.SFX.chest === 'function') window.SFX.chest();
  if (typeof window.playChestOpenAnimation === 'function') window.playChestOpenAnimation(chest, chest.isGolden || chest.isBossReward);
  if (typeof window.triggerChestOpenAnimation === 'function') window.triggerChestOpenAnimation(chest);
  if (chest.id) {
    const wasOpened = openedChestIds.has(chest.id);
    openedChestIds.add(chest.id);
    if (!wasOpened) {
      const unlockMap: Record<string, string> = {
        'stage6-tide-niche-chest': 'カビた難破船',
        'stage5-f1-spirit-sanctuary': '忘れられた倉庫',
        'stage3-f1-fruit-parlor': 'おかし工房の市場',
        'stage2-f1-switch-treasure': '星くず宇宙ステーション',
      };
      const unlockedName = unlockMap[chest.id];
      if (unlockedName && typeof window.showToast === 'function') {
        setTimeout(() => {
          window.showToast(`★ 隠し宝箱の報酬で イベントステージ「${unlockedName}」が解放された！`);
        }, 1200);
      }
    }
    if (typeof window.saveGame === 'function') window.saveGame(false);
  }

  setTimeout(() => {
    const sameScene = mazeSceneGeneration === chestGeneration;
    if (window.scene) window.scene.remove(chest.mesh);
    let gotCoins = chest.isGolden ? 80 + Math.floor(Math.random() * 61) : 10 + Math.floor(Math.random() * 21);
    if (typeof window.foodPoisonRewardMult === 'number') gotCoins = Math.round(gotCoins * window.foodPoisonRewardMult);
    gotCoins = (typeof (window as any).scaleCoinReward === 'function' ? (window as any).scaleCoinReward(gotCoins) : gotCoins); // 2026/12/02: コイン全体倍率(config.ts COIN_REWARD_MULT)
    gotCoins = (typeof calcMimicFestivalCoins === 'function') ? calcMimicFestivalCoins(gotCoins) : gotCoins; // 2026/12/02: ミミック祭りの間は宝箱のコイン2倍(このステージ内だけ。ミミックは手前で return 済み)
    if (typeof window.coins === 'number') window.coins += gotCoins;

    const lootItems: Array<{ icon: string; label: string; iconHtml?: string }> = [{ icon: '金', iconHtml: '<span class="icon-coin"></span>', label: `コイン +${gotCoins}` }];
    let showcaseIcon = '🪙';
    let showcaseName = `ゴールド +${gotCoins}`;
    let showcaseIconHtml = '<span class="icon-coin"></span>';
    const popupEntries: ChestLootEntry[] = [
      {
        type: 'coin',
        icon: '🪙',
        name: `ゴールド +${gotCoins}`,
        badgeClass: 'badge-coin',
        subText: `所持コイン: ${window.coins} G`
      }
    ];

    const dropChance = typeof window.CHEST_EQUIP_DROP_CHANCE === 'number' ? window.CHEST_EQUIP_DROP_CHANCE : 0.45;
    // 2026/11/16 修正: 開封ダイアログ(下の chestDialogueLines)でも使うので、ブロックの外で宣言する
    // (以前はブロック内の const を外から参照しており、宝箱を開けるとエラーで止まっていた)
    let newEquip: any = null;
    let gotItem: any = null;
    if (chest.isGolden || Math.random() < dropChance) {
      const rolledRarity = chest.isGolden
        ? ((typeof window.rollRarity === 'function') ? window.rollRarity() : 3)
        : ((typeof window.rollRarityCapped === 'function') ? window.rollRarityCapped(2) : 2);
      newEquip = (typeof window.createEquipItem === 'function') ? window.createEquipItem(rolledRarity) : null;
      if (newEquip) {
        if (Array.isArray(window.playerEquipInventory)) window.playerEquipInventory.push(newEquip);
        const EQUIP_PART_ICON: Record<string, string> = { '頭': '👑', '服': '🛡️', '足': '👢' };
        const partIcon = EQUIP_PART_ICON[newEquip.part] || '⚔️';
        const rarityStars = '★'.repeat(newEquip.rarity || rolledRarity) + '☆'.repeat(Math.max(0, 5 - (newEquip.rarity || rolledRarity)));
        // 2026/10/08 修正: 装備の実際の項目名は atkBonus / hpBonus(def・speedは存在しない)。
        // 以前は存在しない atk/def/speed/hp を見ていたため、宝箱ポップアップの数値表示が常に空になっていた。
        const statLabel = [
          newEquip.atkBonus ? `攻撃力+${newEquip.atkBonus}` : '',
          newEquip.hpBonus ? `HP+${newEquip.hpBonus}` : '',
        ].filter(Boolean).join(' ');

        // 2026-12-02 修正: コイン・証は iconHtml (SVGアイコン) があるのに、装備だけ
        // icon が部位の漢字1文字 ('頭'/'服'/'足') のままで、入手演出とクリア一覧に
        // 文字だけ出ていた。宝箱ポップアップと同じ部位アイコン (👑/🛡️/👢) を
        // iconHtml にして、見た目をそろえる。
        lootItems.push({ icon: newEquip.part || '装', iconHtml: `<span>${partIcon}</span>`, label: newEquip.name });
        popupEntries.push({
          type: 'equip',
          icon: partIcon,
          name: newEquip.name,
          badgeClass: `badge-equip-r${Math.min(5, Math.max(1, newEquip.rarity || rolledRarity))}`,
          stars: rarityStars,
          statTag: statLabel || undefined,
          subText: newEquip.part ? `[${newEquip.part}そうび]` : undefined
        });
        showcaseIcon = partIcon;
        showcaseName = newEquip.name;
        showcaseIconHtml = `<span>${partIcon}</span>`;
      }
    }
    if (chest.isBossReward && typeof collectStoryItem === 'function') {
      gotItem = collectStoryItem(currentStageNo ?? 1);
      if (gotItem) {
        lootItems.push({ icon: '証', iconHtml: '<span class="icon-proof"></span>', label: gotItem.name });
        popupEntries.push({
          type: 'story',
          icon: '💎',
          name: gotItem.name,
          badgeClass: 'badge-story',
          subText: '大事なアイテム'
        });
        showcaseIcon = '💎';
        showcaseName = gotItem.name;
        showcaseIconHtml = '<span class="icon-proof"></span>';
      }
    }
    if (chest.isGolden || chest.isBossReward) {
      if (typeof window.setChestRewardShowcase === 'function') window.setChestRewardShowcase(showcaseIcon, showcaseName);
    }
    // 2026/12/03 追加: 金の宝箱だけの特別演出。報酬が確定したこのタイミングで、専用効果音
    // 「ピコーン」(SFX.goldChest)と、中身のアイコンが中央にポップする演出を出す。
    // シーンが既に切り替わっている場合は出さない。通常の宝箱・ミミックでは呼ばれない。
    let goldenFxPlayed = false;
    if (sameScene && (chest.isGolden || chest.isBossReward)) {
      if (typeof window.SFX !== 'undefined' && typeof window.SFX.goldChest === 'function') {
        window.SFX.goldChest();
        goldenFxPlayed = true;
      }
      if (typeof window.showGoldenChestFx === 'function') window.showGoldenChestFx(showcaseIcon, showcaseName, showcaseIconHtml);
    }
    if (typeof window.updateCurrencyUI === 'function') window.updateCurrencyUI();
    if (typeof window.saveGame === 'function') window.saveGame(false);

    const exBossReturnPending = (window as any).exBossReturnPending === true;
    if (sameScene && chest.isBossReward && currentMapMode === 'bossArena' && !exBossReturnPending && typeof showStageClearScreen === 'function') {
      if (typeof window.scheduleBossReturn === 'function') window.scheduleBossReturn(120000);
      showStageClearScreen(lootItems, () => {
        if (typeof window.scheduleBossReturn === 'function') window.scheduleBossReturn(300);
      });
    } else if (sameScene) {
      // 2026/11/16 変更: 宝箱の開封メッセージを中央モーダルではなく、いつもの会話ダイアログ(下部)でテンポよく表示する
      const chestDialogueLines: Array<{ name?: string; text: string }> = [
        { name: '宝箱', text: '宝箱をあけた！' },
        { name: '宝箱', text: `ゴールド +${gotCoins} を手に入れた！\n(所持コイン: ${window.coins} G)` },
      ];
      if (newEquip) {
        const stars = '★'.repeat(newEquip.rarity || 1);
        const partName = newEquip.part ? `[${newEquip.part}] ` : '';
        const statLabel = [
          newEquip.atkBonus ? `攻撃力+${newEquip.atkBonus}` : '',
          newEquip.hpBonus ? `HP+${newEquip.hpBonus}` : '',
        ].filter(Boolean).join(' ');
        chestDialogueLines.push({
          name: '宝箱',
          text: `そうび品 ${partName}「${newEquip.name}」(${stars}) を手に入れた！${statLabel ? '\n' + statLabel : ''}`
        });
      }
      if (gotItem) {
        chestDialogueLines.push({
          name: '宝箱',
          text: `だいじなもの「${gotItem.name}」を手に入れた！`
        });
      }

      // 2026/12/03: 金の宝箱は専用効果音(goldChest)が鳴った直後なので、コイン音は重ねない
      if (!goldenFxPlayed && typeof window.SFX !== 'undefined' && typeof window.SFX.coin === 'function') {
        window.SFX.coin();
      }

      const onChestClosed = () => {
        // 2026/12/03 追加(cn): 初めて装備を手に入れたときの案内。宝箱を閉じた直後に出す。
        // ボス報酬の宝箱は閉じた直後に帰還するため出さない(島に戻ったときに改めて出る)。
        if (!chest.isBossReward && typeof window.maybeShowEquipGuide === 'function') window.maybeShowEquipGuide();
        if (chest.isBossReward && !exBossReturnPending && typeof window.scheduleBossReturn === 'function') {
          window.scheduleBossReturn(1600);
        } else if (chest.isBossReward && exBossReturnPending && typeof (window as any).scheduleAltarReturn === 'function') {
          // 2026/10/23 追加: EXボスの宝箱は、ポップアップを閉じたら祭壇へ戻す(以前は撃破から15秒の固定タイマーだけで、
          // 宝箱を開けても戻る合図が無かった)
          (window as any).scheduleAltarReturn(1200);
        }
      };

      if (typeof window.showDialogue === 'function') {
        window.showDialogue(chestDialogueLines, onChestClosed);
      } else {
        showChestLootPopup(popupEntries, onChestClosed);
      }
    } else if (typeof window.showToast === 'function') {
      // ステージを離れた後も報酬は確定させるが、古い画面のモーダルは持ち越さない。
      window.showToast('宝箱の報酬を 手に入れた！');
    }
  }, (chest.isGolden || chest.isBossReward) ? 720 : 550);
}

function spawnMimic(x: number, z: number): void {
  // 2026/10/23 変更: ステージに合わせた強さにする(ステージ12では従来どおり HP210・こうげき32)
  const mimicStats = (typeof getMimicStatsForStage === 'function') ? getMimicStatsForStage(currentStageNo) : { hp: 210, atk: 32 };
  const mimicType = {
    name: 'ミミック', color: 0x5d3828, build: window.buildStage12Mimic || (() => new THREE.Group()),
    baseHp: mimicStats.hp, atk: mimicStats.atk, catchMod: 0, element: 'dark' as ElementKey, uncatchable: true,
    fleeResistance: 1, moveName: 'かみつき',
    skillProfile: { role: 'attack', name: 'かみつき', dmgMult: 1.25, mpCost: 0, effectElement: 'dark', motion: 'smash', desc: '宝箱の口でかみつく' },
  };
  const mesh = mimicType.build();
  const mimicAccent = typeof window.getCharacterAccentColor === 'function' ? window.getCharacterAccentColor('dark', 0xff617a) : 0xff617a;
  if (typeof window.enhanceCharacterModel === 'function') window.enhanceCharacterModel(mesh, { outlineColor: 0x2d2030, accentColor: mimicAccent, accentIntensity: 0.55 });
  mesh.scale.set(1.25, 1.25, 1.25);
  mesh.position.set(x, 0, z);
  if (window.scene) window.scene.add(mesh);
  const marker = buildEnemyAlertMarker(true);
  marker.visible = true;
  mesh.add(marker);
  enemies.push({
    mesh, type: mimicType, hp: mimicType.baseHp, maxHp: mimicType.baseHp, alive: true,
    isGuardBoss: true, isMimic: true, wasChasing: false, visionRange: 8.5,
    visionAngle: Math.cos(Math.PI * 0.34), wanderTarget: new THREE.Vector3(x, 0, z),
    wanderTimer: 0, isDiscountSticker: false, chaseSpeedMult: 0.85,
    displayLevel: rollDisplayLevelForStage(currentStageNo, false)
  });
}

/* ---------------------------------------------------------
   ステージクリア演出 (2026/08/13 追加)
--------------------------------------------------------- */
function showLootRevealQueueThen(lootQueue: any[], onDone: () => void): void {
  const box    = document.getElementById('loot-reveal-modal');
  const iconEl = document.getElementById('loot-reveal-icon');
  const nameEl = document.getElementById('loot-reveal-name');
  const btn    = document.getElementById('btn-loot-reveal-next');
  if (!box || !lootQueue || !lootQueue.length) { onDone(); return; }

  const queue = lootQueue.slice();
  const showNext = () => {
    if (!queue.length) {
      box.style.display = 'none';
      if (btn) btn.onclick = null;
      onDone();
      return;
    }
    const item = queue.shift();
    if (iconEl) { if (item.iconHtml) iconEl.innerHTML = item.iconHtml; else iconEl.textContent = item.icon; }
    if (nameEl) nameEl.textContent = item.label;
    box.style.display = 'flex';
    if (typeof window.SFX !== 'undefined' && typeof window.SFX.gacha === 'function') window.SFX.gacha();
  };

  if (btn) {
    btn.onclick = showNext;
  }
  showNext();
}

function showStageClearScreen(lootQueue: any[], onClose?: () => void): void {
  showLootRevealQueueThen(lootQueue, () => {
    const modal        = document.getElementById('stage-clear-modal');
    const listEl        = document.getElementById('stage-clear-loot-list');
    const stageNameEl   = document.getElementById('stage-clear-stagename');
    if (!modal) { if (onClose) onClose(); return; }

    const stages: any[] = window.STAGES || [];
    const stage = (typeof currentStageNo === 'number') ? stages.find(s => s.no === currentStageNo) : null;
    if (stageNameEl) stageNameEl.textContent = stage ? stage.name : '';
    if (listEl) {
      listEl.innerHTML = lootQueue.map(item =>
        `<div class="stage-clear-loot-row"><span class="stage-clear-loot-icon">${item.iconHtml || item.icon}</span><span>${item.label}</span></div>`
      ).join('');
    }
    modal.style.display = 'flex';

    const btn = document.getElementById('btn-stage-clear-close');
    if (btn) {
      btn.onclick = () => {
        modal.style.display = 'none';
        if (onClose) onClose();
      };
    }
  });
}

/* ---------------------------------------------------------
   宝箱を開けるモーション (2026/07/26 追加)
--------------------------------------------------------- */
let openingChestAnims: any[] = [];

function triggerChestOpenAnimation(chest: any): void {
  const hinge = chest.mesh.userData.lidHinge;
  if (hinge) {
    openingChestAnims.push({ hinge, start: performance.now(), duration: 550 });
  }

  const sparkle = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1 })
  );
  sparkle.position.copy(chest.mesh.position);
  sparkle.position.y += 1.3;
  if (window.scene) window.scene.add(sparkle);
  const sparkleStart = performance.now();
  (function animateSparkle() {
    const t = (performance.now() - sparkleStart) / 500;
    if (t >= 1) {
      if (window.scene) window.scene.remove(sparkle);
      if (typeof window.disposeModel === 'function') window.disposeModel(sparkle);
      return;
    }
    sparkle.scale.setScalar(1 + t * 3.2);
    sparkle.material.opacity = 1 - t;
    requestAnimationFrame(animateSparkle);
  })();
}

/** 毎フレーム呼び出して、開封中の宝箱のふたアニメを進める */
function updateChestAnimations(): void {
  if (openingChestAnims.length === 0) return;
  const now = performance.now();
  openingChestAnims = openingChestAnims.filter(a => {
    const t = Math.min(1, (now - a.start) / a.duration);
    const eased = 1 - Math.pow(1 - t, 3);
    a.hinge.rotation.x = -eased * 2.05;
    return t < 1;
  });
}

function buildBossGate(kind: string = 'boss'): any {
  const gate = new THREE.Group();
  const stone  = new THREE.MeshStandardMaterial({ color: 0x4a3028, flatShading: true });
  const accentColor = kind === 'stairs' ? 0x3fa0c8 : 0xd49b38;
  const gold = new THREE.MeshStandardMaterial({ color: accentColor, emissive: 0x102a3a, emissiveIntensity: 0.2, flatShading: true });
  [-1.25, 1.25].forEach(x => {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.7, 3.3, 0.7), stone);
    pillar.position.set(x, 1.65, 0);
    pillar.castShadow = true;
    gate.add(pillar);
  });
  const top = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.65, 0.75), stone);
  top.position.y = 3.15;
  top.castShadow = true;
  gate.add(top);
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.8, 2.5, 0.18), gold);
  door.position.set(0, 1.25, 0.12);
  door.castShadow = true;
  gate.add(door);
  const sign = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 10), new THREE.MeshBasicMaterial({ color: kind === 'stairs' ? 0x6fd0ff : 0xffe45e }));
  sign.position.set(0, 3.55, 0);
  gate.add(sign);
  return gate;
}

interface BossGateOptions {
  kind?: string;
  label?: string;
  desc?: string;
  nextAction?: () => void;
}

function spawnBossGate(x: number, z: number, opts: BossGateOptions = {}): void {
  const kind = opts.kind || 'boss';
  const mesh = buildBossGate(kind);
  mesh.position.set(x, 0, z);
  if (window.scene) window.scene.add(mesh);
  stageDecorations.push(mesh);
  bossGate = {
    mesh, x, z, triggered: false, promptOpen: false, promptAnswered: false,
    kind,
    label: opts.label || 'ボスの間へ すすみますか？',
    desc:  opts.desc  || 'この先に入ると、たおすまで もどれません',
    nextAction: opts.nextAction || (() => { if (typeof setupBossArena === 'function') setupBossArena(); }),
  };
}

/**
 * 各ステージの「村マップ」共通処理 (2026/08/10 追加)
 */
interface StageVillageOptions {
  seed: number;
  atmosphereFn?: () => void;
  wallColor?: number;
  floorColor?: number;
  bgm?: string;
  withHouse?: boolean;
  decorateFn?: (startX: number, startZ: number, half: number) => void;
  enterDungeon: () => void;
}

function setupStageVillage(stageNo: number, opts: StageVillageOptions): void {
  currentStageNo = stageNo;
  currentMapMode = 'stage';
  if (typeof window.playBgm === 'function' && opts.bgm) window.playBgm(opts.bgm);

  withSeededRandom(opts.seed, () => {
    clearStageObjects();
    isCurrentVillage = true;
    if (typeof window !== 'undefined') (window as any).isCurrentVillage = true;
    setupMazeFloor();
    if (typeof opts.atmosphereFn === 'function') opts.atmosphereFn();
    if (opts.wallColor  != null) wallMat.color.setHex(opts.wallColor);
    if (opts.floorColor != null) mazeFloorMat.color.setHex(opts.floorColor);
    if (minimapWrapEl) minimapWrapEl.style.display = 'none';

    // 2026/10/01 変更: 村を刷新(village-town.ts)。広場+建物4軒を置くため 6.5→14 に拡大。
    // ただし作るのは「特別なステージ」だけ(isVillageTownStage)。それ以外のステージと、
    // village-town.tsが未ロードの環境では、従来どおりの小さな入口(6.5)のまま。
    const useTown = typeof buildVillageTown === 'function'
      && (typeof isVillageTownStage !== 'function' || isVillageTownStage(stageNo));
    const half = useTown ? 14 : 6.5;
    const wallThick = typeof window.WALL_THICKNESS === 'number' ? window.WALL_THICKNESS : 0.5;
    // 丸い村(2026/12/02 追加): 壁を四角ではなく、小さい壁ブロックを円に並べる。
    // ブロックは1.6の大きさで、円周に沿って1.375ずつ並べるので、すき間なくつながる。
    // 当たり判定はそのまま(ブロックのAABB)。村の外の壁は木の柵に置き換える(見た目だけ)。
    const vtShape = (typeof (window as any).villageShapeFor === 'function') ? (window as any).villageShapeFor(stageNo) : 'square';
    if (useTown && vtShape === 'round') {
      const ringN = 64;
      for (let i = 0; i < ringN; i++) {
        const a = (i / ringN) * Math.PI * 2;
        addWallSegment(Math.cos(a) * half, Math.sin(a) * half, 1.6, 1.6);
      }
    } else {
      addWallSegment(0, -half, half * 2, wallThick);
      addWallSegment(0, half,  half * 2, wallThick);
      addWallSegment(-half, 0, wallThick, half * 2);
      addWallSegment(half, 0,  wallThick, half * 2);
    }

    const startX = 0, startZ = half - 2;
    const player = window.player;
    if (player) {
      player.position.set(startX, 0, startZ);
      player.rotation.y = Math.PI;
    }
    const fieldPartyModels: any[] = window.fieldPartyModels || [];
    fieldPartyModels.forEach((m, i) => {
      m.position.set(startX, 0, startZ + 1.3 * (i + 1));
    });

    decorateVillageVariation(stageNo, half);
    if (typeof opts.decorateFn === 'function') opts.decorateFn(startX, startZ, half);
    if (useTown) buildVillageTown(stageNo, half);

    spawnBossGate(0, -(half - 1.5), {
      kind:  'stairs',
      label: 'ダンジョンへ すすみますか？',
      desc:  'この先が本来の探索エリアです',
      nextAction: opts.enterDungeon,
    });
  });
}

/** 村の導線・施設は固定したまま、周囲の飾りだけをステージ固有シードで変える。 */
function decorateVillageVariation(stageNo: number, half: number): void {
  if (!window.scene) return;
  const palette: Record<number, { main: number; accent: number }> = {
    1: { main: 0xf1b16d, accent: 0xffe7a4 }, 2: { main: 0x7da95c, accent: 0xf5d17e },
    3: { main: 0xe95d76, accent: 0xffd15c }, 4: { main: 0x4f9fb5, accent: 0xd7f4ff },
    5: { main: 0x63c8d9, accent: 0xc3fbff }, 6: { main: 0x8a5b39, accent: 0x5eb7c7 },
    7: { main: 0xc44e29, accent: 0xffa23e }, 8: { main: 0xd69a47, accent: 0xffd78c },
    9: { main: 0x76536c, accent: 0xe5a55b }, 10: { main: 0x7968b5, accent: 0xf4d88b },
    11: { main: 0x4a3667, accent: 0x8acbff }, 12: { main: 0x4c795c, accent: 0xb8e783 },
    13: { main: 0x96576b, accent: 0xffbb7a },
  };
  const colors = palette[stageNo] ?? { main: 0xf1b16d, accent: 0xffe7a4 };
  const makeMat = (color: number, emissive = 0): any => new THREE.MeshStandardMaterial({
    color, emissive, emissiveIntensity: emissive ? 0.35 : 0, flatShading: true, roughness: 0.86,
  });
  const addGroup = (group: any, x: number, z: number, rotation: number): void => {
    group.position.set(x, 0, z);
    group.rotation.y = rotation;
    window.scene!.add(group);
    stageDecorations.push(group);
  };
  const count = 3 + (stageNo % 3);
  // 村の飾りが建物・入口・ゲートなどに重ならないよう、置き場所が塞がっていたら角度をずらして置く(2026/12/03 追加)。
  // ずらしは決め打ちの角度だけで行い、乱数の消費量は今まで通り(他の飾りや村の配置が変わらないように)。
  const vtLayout: any = (typeof (window as any).villageLayoutFor === 'function'
    && typeof (window as any).isVillageTownStage === 'function' && (window as any).isVillageTownStage(stageNo))
    ? (window as any).villageLayoutFor(stageNo) : null;
  const vtShapeStr: string = (typeof (window as any).villageShapeFor === 'function') ? (window as any).villageShapeFor(stageNo) : 'square';
  const decorBlocked = (x: number, z: number): boolean => {
    if (Math.abs(x) < 2.2 && z > -half - 0.5 && z < -half + 3.4) return true;   // 北のゲートの前
    if (Math.hypot(x, z - (half - 2)) < 2.2) return true;                       // プレイヤーの開始位置のまわり
    for (const p of placedDecors) if (Math.hypot(x - p.x, z - p.z) < 1.6) return true; // すでに置いた飾りのそば
    if (!vtLayout) return false;
    for (const b of vtLayout.buildings) {
      if (Math.abs(x - b.x) < b.w / 2 + 1.15 && Math.abs(z - b.z) < b.d / 2 + 1.15) return true; // 建物(少し余裕を持たせる)
      const fz = b.z + b.d / 2;                                                  // 建物の入口前(入口〜出た先の位置)
      if (Math.abs(x - b.x) < 1.9 && z > fz - 0.3 && z < fz + 3.2) return true;
    }
    const pts: [number, number][] = [vtLayout.barrel, vtLayout.hiddenChest, vtLayout.board, vtLayout.child];
    for (const p of pts) if (Math.hypot(x - p[0], z - p[1]) < 1.7) return true;  // たる・隠し宝箱・かんばん・子ども
    if (vtShapeStr === 'L' && Math.hypot(x - 11.0, z + 3.0) < 3.4) return true;  // L字の村の港の水たまり
    return false;
  };
  const placedDecors: { x: number; z: number }[] = [];
  for (let i = 0; i < count; i++) {
    const angle = ((i + 0.5) / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.32;
    const radius = Math.max(5.2, half - 1.5 - Math.random() * 1.4);
    let placed: { x: number; z: number; a: number } | null = null;
    for (const off of [0, 0.9, -0.9, 1.8, -1.8, 2.7, -2.7]) {
      const a = angle + off;
      const px = Math.cos(a) * radius, pz = Math.sin(a) * radius;
      if (!decorBlocked(px, pz)) { placed = { x: px, z: pz, a }; break; }
    }
    if (!placed) continue; // どこにも置けないときは、その飾りは置かない
    const x = placed.x, z = placed.z, ang = placed.a;
    placedDecors.push({ x, z });
    const group = new THREE.Group();
    if ((i + stageNo) % 3 === 0) {
      // 食材の屋台。ステージごとに天幕と看板の色を変える。
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.72, 0.62), makeMat(colors.main));
      body.position.y = 0.36; group.add(body);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(0.95, 0.35, 4), makeMat(colors.accent));
      roof.rotation.y = Math.PI / 4; roof.position.y = 0.95; group.add(roof);
      addGroup(group, x, z, ang + Math.PI / 2);
      obstacles.push({ x, z, r: 0.85 }); // 屋台は通り抜けられないようにする
    } else if ((i + stageNo) % 3 === 1) {
      // 村の目印になる木箱/植木。小さくして歩行ルートから外す。
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.58, 0.58), makeMat(colors.main));
      box.position.y = 0.29; group.add(box);
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.45, 8, 6), makeMat(colors.accent, colors.accent));
      leaf.position.y = 0.88; group.add(leaf);
      addGroup(group, x, z, ang);
      obstacles.push({ x, z, r: 0.5 }); // 木箱/植木は通り抜けられないようにする
    } else {
      // 小さな食材バスケット。村に「何かを探しに来た」感じを足す。
      const basket = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.1, 8, 16), makeMat(colors.main));
      basket.rotation.x = Math.PI / 2; basket.position.y = 0.22; group.add(basket);
      [-0.18, 0.18].forEach(px => {
        const food = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), makeMat(colors.accent, colors.accent));
        food.position.set(px, 0.4, 0); group.add(food);
      });
      addGroup(group, x, z, ang);
      obstacles.push({ x, z, r: 0.45 }); // かごは通り抜けられないようにする
    }
  }
}

/**
 * 迷路に入った直後に、そのステージらしさを視覚で伝えるランドマーク。
 * 既存の床・壁・敵配置とは独立した「見せ場」なので、迷路生成や攻略難度を変更しない。
 * ステージごとに形を変え、単なる色違いの使い回しにならないようにする。
 */
function spawnStageThemeLandmark(cols: number, rows: number): void {
  if (typeof currentStageNo !== 'number' || currentMapMode !== 'stage' || !window.scene) return;
  const stageNo = currentStageNo;
  if (stageNo === 10) return; // 祭壇は専用の建築物を持つ

  const cell = typeof window.CELL === 'number' ? window.CELL : 4;
  const x = cellToWorldX(Math.max(1, cols - 2));
  const z = cellToWorldZ(Math.max(1, Math.floor(rows * 0.2)));
  const group = new THREE.Group();
  group.position.set(x, 0, z);

  const baseColors: Record<number, number> = {
    1: 0xffb36b, 2: 0xe8c58a, 3: 0xf05c74, 4: 0x4fa8bd, 5: 0x9be8ff,
    6: 0x4a9eb4, 7: 0xe35b2d, 8: 0xd99a45, 9: 0xb34d5a, 11: 0x8e62d1,
    12: 0x6fc59b, 13: 0xe77d70,
  };
  const accent = baseColors[stageNo] || 0xd6a447;
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x332b30, roughness: 0.9, flatShading: true });
  const accentMat = new THREE.MeshStandardMaterial({ color: accent, emissive: accent, emissiveIntensity: 0.16, roughness: 0.7, flatShading: true });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.0, 0.18, 10), baseMat);
  base.position.y = 0.09;
  base.castShadow = true;
  group.add(base);

  const addMesh = (source: any, y = 0.8, scale = 1, material: any = accentMat): void => {
    // Geometryを直接渡しても、必ず表示可能なMeshへ変換する。
    // 以前はGeometryにposition/scaleを設定していたため、実ブラウザでも
    // ステージ固有ランドマーク生成時に停止する状態になっていた。
    const mesh = source && source.isBufferGeometry
      ? new THREE.Mesh(source, material)
      : source;
    if (!mesh || !mesh.position || !mesh.scale) return;
    mesh.position.y = y;
    mesh.scale.setScalar(scale);
    mesh.castShadow = true;
    group.add(mesh);
  };
  switch (stageNo) {
    case 1: { // ケーキ：段々のスポンジとチェリー
      addMesh(new THREE.CylinderGeometry(0.58, 0.68, 0.42, 10), 0.38);
      addMesh(new THREE.CylinderGeometry(0.42, 0.5, 0.25, 10), 0.7);
      const cherry = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), new THREE.MeshStandardMaterial({ color: 0xd93358, emissive: 0x3a0710 }));
      cherry.position.set(0, 1.0, 0); cherry.castShadow = true; group.add(cherry); break;
    }
    case 2: { // 和菓子：餅の輪と竹串
      addMesh(new THREE.TorusGeometry(0.42, 0.16, 10, 20), 0.48);
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.25, 8), new THREE.MeshStandardMaterial({ color: 0x8f5d2d }));
      stick.rotation.z = 0.42; stick.position.set(0.28, 0.72, 0); group.add(stick); break;
    }
    case 3: { // フルーツ：三色の果実
      [0xe84f5b, 0xf6bd3d, 0x62c76a].forEach((color, i) => {
        const fruit = new THREE.Mesh(new THREE.SphereGeometry(0.25, 10, 8), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.12 }));
        fruit.position.set((i - 1) * 0.34, 0.55 + (i === 1 ? 0.18 : 0), 0); fruit.castShadow = true; group.add(fruit);
      }); break;
    }
    case 4: { // カニ：甲羅と左右の爪
      addMesh(new THREE.SphereGeometry(0.55, 10, 6), 0.55, 1);
      [-1, 1].forEach(side => {
        const claw = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.07, 8, 12, Math.PI * 1.35), accentMat);
        claw.rotation.z = side * 0.4; claw.position.set(side * 0.65, 0.62, 0); group.add(claw);
      }); break;
    }
    case 5: case 11: { // 精霊/深淵：浮遊する結晶
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.48, 0), accentMat);
      crystal.rotation.set(0.2, 0.4, 0.1); crystal.position.y = 0.92; crystal.castShadow = true; group.add(crystal); break;
    }
    case 6: { // 港：浮き輪と係留杭
      addMesh(new THREE.TorusGeometry(0.48, 0.12, 10, 20), 0.55);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 1.3, 8), new THREE.MeshStandardMaterial({ color: 0x8b5a35 }));
      pole.position.set(0, 0.7, 0); group.add(pole); break;
    }
    case 7: { // 焼肉：小さな鉄板と炭火
      addMesh(new THREE.BoxGeometry(1.0, 0.18, 0.72), 0.42);
      [-0.25, 0, 0.25].forEach(px => {
        const coal = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), new THREE.MeshStandardMaterial({ color: 0xff6a2d, emissive: 0xff2400, emissiveIntensity: 0.8 }));
        coal.position.set(px, 0.62, 0); group.add(coal);
      }); break;
    }
    case 8: { // パン：焼きたてのパン山
      addMesh(new THREE.SphereGeometry(0.48, 10, 8), 0.56, 1.05);
      const cut = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.32, 0.55), new THREE.MeshStandardMaterial({ color: 0xffd88a }));
      cut.rotation.z = -0.25; cut.position.set(0, 0.74, 0); group.add(cut); break;
    }
    case 9: { // 城：王冠
      const crown = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.72, 5), accentMat);
      crown.position.y = 0.75; crown.rotation.y = Math.PI / 5; crown.castShadow = true; group.add(crown); break;
    }
    case 12: { // 森：キノコと苔石
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 0.55, 8), new THREE.MeshStandardMaterial({ color: 0xd8c7a1 }));
      stem.position.set(0, 0.4, 0); group.add(stem);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.38, 10, 6), accentMat);
      cap.scale.y = 0.48; cap.position.set(0, 0.76, 0); group.add(cap); break;
    }
    case 13: { // スイートポテト：焼き芋の断面
      // Three.js r128にはCapsuleGeometryがないため、球体を伸ばして代用する。
      const potato = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), new THREE.MeshStandardMaterial({ color: 0xa84b3a, flatShading: true }));
      potato.rotation.z = Math.PI / 2.3; potato.scale.set(1.5, 0.72, 0.72); potato.position.y = 0.55; potato.castShadow = true; group.add(potato);
      const glow = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshStandardMaterial({ color: 0xffc36c, emissive: 0xff6a2d, emissiveIntensity: 0.4 }));
      glow.position.set(0, 0.58, 0.2); group.add(glow); break;
    }
    default: addMesh(new THREE.OctahedronGeometry(0.4, 0), 0.8, 1, accentMat); break;
  }

  // 中央のシンボルだけでは遠目に似て見えるため、入口付近にだけ置く
  // 「そのステージらしい小物の組み合わせ」も追加する。通路を塞がない位置に
  // まとめ、当たり判定は持たせず、探索の視認性と雰囲気だけを変える。
  const propMat = (color: number, emissive = 0x000000): any => new THREE.MeshStandardMaterial({
    color, emissive, emissiveIntensity: emissive ? 0.35 : 0, roughness: 0.82, flatShading: true,
  });
  const addSideProp = (mesh: any, px: number, pz: number, py = 0.35): void => {
    // geometryをそのまま渡した小物は、ステージの基調色でMesh化する。
    const object = mesh && mesh.isBufferGeometry
      ? new THREE.Mesh(mesh, propMat(accent))
      : mesh;
    object.position.set(px, py, pz);
    object.castShadow = true;
    group.add(object);
  };
  switch (stageNo) {
    case 1: { // ケーキ屋の入口: クリーム柱とキャンドル
      [-0.95, 0.95].forEach(px => addSideProp(new THREE.CylinderGeometry(0.11, 0.16, 0.7, 8), px, 0, 0.35));
      [-0.95, 0.95].forEach(px => addSideProp(new THREE.SphereGeometry(0.12, 8, 6), px, 0, 0.78));
      break;
    }
    case 2: { // 月見庭園: 竹垣の短い門
      [-0.9, 0.9].forEach(px => addSideProp(new THREE.CylinderGeometry(0.08, 0.1, 1.2, 8), px, 0, 0.6));
      addSideProp(new THREE.BoxGeometry(1.8, 0.08, 0.1), 0, 0, 1.08);
      break;
    }
    case 3: { // フルーツパーラー: 色ガラスの三連台
      [0xe84f5b, 0xf6bd3d, 0x62c76a].forEach((color, i) => {
        addSideProp(new THREE.CylinderGeometry(0.14, 0.18, 0.65, 8), (i - 1) * 0.48, 0.65, 0.33);
        const orb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), propMat(color, color));
        addSideProp(orb, (i - 1) * 0.48, 0.65, 0.76);
      });
      break;
    }
    case 4: { // 潮だまり: 波止場の杭と浮き輪
      [-0.95, 0.95].forEach(px => addSideProp(new THREE.CylinderGeometry(0.09, 0.12, 1.25, 8), px, 0, 0.62));
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.09, 8, 18), propMat(0xffd35a));
      addSideProp(ring, 0, 0.15, 0.62);
      break;
    }
    case 5: { // 精霊の泉: 水面の輪と浮遊光
      const pool = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.08, 8, 24), propMat(0x7ee8ff, 0x2b9bb7));
      addSideProp(pool, 0, 0, 0.22);
      [-0.58, 0.58].forEach(px => {
        const orb = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), propMat(0xd9fbff, 0x73dfff));
        addSideProp(orb, px, 0.08, 1.35);
      });
      break;
    }
    case 6: { // 港: 木箱と網の杭
      [-0.85, 0.85].forEach(px => addSideProp(new THREE.BoxGeometry(0.38, 0.38, 0.38), px, 0.05, 0.2));
      addSideProp(new THREE.CylinderGeometry(0.06, 0.08, 1.1, 8), 0, 0, 0.55);
      break;
    }
    case 7: { // 焼肉: 炭火台と煙突
      addSideProp(new THREE.BoxGeometry(1.35, 0.16, 0.65), 0, 0, 0.38);
      [-0.35, 0, 0.35].forEach(px => addSideProp(new THREE.SphereGeometry(0.1, 8, 6), px, 0, 0.55));
      addSideProp(new THREE.CylinderGeometry(0.12, 0.18, 0.9, 8), 0, 0, 1.05);
      break;
    }
    case 8: { // パン工房: 小麦袋と焼き窯の煙
      [-0.72, 0.72].forEach(px => addSideProp(new THREE.SphereGeometry(0.3, 8, 6), px, 0, 0.3));
      addSideProp(new THREE.CylinderGeometry(0.16, 0.2, 0.75, 8), 0, 0, 0.7);
      break;
    }
    case 9: { // 深海城: 二本の石柱
      [-0.92, 0.92].forEach(px => addSideProp(new THREE.CylinderGeometry(0.16, 0.22, 1.5, 8), px, 0, 0.75));
      addSideProp(new THREE.BoxGeometry(1.9, 0.16, 0.16), 0, 0, 1.35);
      break;
    }
    case 11: { // 灯りの深淵: 低い灯籠と暗い光
      [-0.72, 0.72].forEach(px => {
        addSideProp(new THREE.CylinderGeometry(0.13, 0.18, 0.7, 8), px, 0, 0.35);
        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), propMat(0xb9d8ff, 0x4a6dff));
        addSideProp(lamp, px, 0, 0.82);
      });
      break;
    }
    case 12: { // 湿った森: きのこの群生
      [-0.75, 0.65].forEach((px, i) => {
        addSideProp(new THREE.CylinderGeometry(0.08, 0.13, 0.45 + i * 0.12, 8), px, 0.1, 0.25);
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.24 + i * 0.04, 8, 6), propMat(i ? 0x72d6b0 : 0x4e91d1, i ? 0x183d2d : 0x10243e));
        cap.scale.y = 0.45;
        addSideProp(cap, px, 0.1, 0.62 + i * 0.12);
      });
      break;
    }
    case 13: { // 記憶の焼き芋: 焼けた石と記憶のリボン
      [-0.78, 0.78].forEach(px => addSideProp(new THREE.DodecahedronGeometry(0.25, 0), px, 0, 0.25));
      const ribbon = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.035, 6, 18), propMat(0xd98bc8, 0x6b2c76));
      ribbon.rotation.x = Math.PI / 2;
      addSideProp(ribbon, 0, 0, 0.95);
      break;
    }
    default: break;
  }

  window.scene.add(group);
  stageDecorations.push(group);
  maybeSpawnMysteryElder(cols, rows);
  if (typeof maybeSpawnStageRandomEvent === 'function') maybeSpawnStageRandomEvent(cols, rows);
}
window.spawnStageThemeLandmark = spawnStageThemeLandmark;

function setupBossArena(): void {
  currentMapMode = 'bossArena';
  if (typeof window.playBgm === 'function' && typeof window.getBossBgm === 'function' && typeof currentStageNo === 'number') {
    window.playBgm(window.getBossBgm(currentStageNo));
  }
  clearStageObjects();
  setupMazeFloor();
  const scene = window.scene;
  const hemi = window.hemi;
  const sun = window.sun;

  if (currentStageNo === 4) {
    setSeaAtmosphere();
    wallMat.color.setHex(0x1a3a4a);
    mazeFloorMat.color.setHex(0x1f6a8a);
  } else if (currentStageNo === 6) {
    if (typeof window.setHarborAtmosphere === 'function') window.setHarborAtmosphere();
    if (scene && scene.fog) {
      scene.fog.color.setHex(0x122a2e);
      scene.fog.near = 6;
      scene.fog.far  = 22;
      scene.background.setHex(0x0e2024);
    }
    // 2026/09/08 修正: 全ボスの間の中で最も暗かったため引き上げ(hemi 0.3→0.45, sun 0.12→0.22)
    if (hemi) hemi.intensity = 0.59;
    if (sun) sun.intensity  = 0.28; // 旧: hemi 0.45 / sun 0.22
    wallMat.color.setHex(0x1a2e2a);
    mazeFloorMat.color.setHex(0x143038);
  } else if (currentStageNo === 7) {
    if (typeof window.setGrillAtmosphere === 'function') window.setGrillAtmosphere();
    if (scene && scene.fog) {
      scene.fog.color.setHex(0x3a1208);
      scene.fog.near = 5;
      scene.fog.far  = 20;
      scene.background.setHex(0x240a04);
    }
    if (hemi) hemi.intensity = 0.69;
    if (sun) sun.intensity  = 0.52; // 旧: hemi 0.55 / sun 0.5
    wallMat.color.setHex(0x2a1008);
    mazeFloorMat.color.setHex(0x1c0a06);
  } else if (currentStageNo === 8) {
    if (typeof window.setBakeryAtmosphere === 'function') window.setBakeryAtmosphere();
    if (scene && scene.fog) {
      scene.fog.color.setHex(0x4a3018);
      scene.fog.near = 7;
      scene.fog.far  = 26;
      scene.background.setHex(0x3a2410);
    }
    if (hemi) hemi.intensity = 0.75;
    if (sun) sun.intensity  = 0.49; // 旧: hemi 0.75 / sun 0.55
    wallMat.color.setHex(0x5a3e20);
    mazeFloorMat.color.setHex(0x3a2814);
  } else if (currentStageNo === 9) {
    if (typeof window.setCastleAtmosphere === 'function') window.setCastleAtmosphere();
    if (scene && scene.fog) {
      scene.fog.color.setHex(0x201828);
      scene.fog.near = 6;
      scene.fog.far  = 24;
      scene.background.setHex(0x140e18);
    }
    // 2026/09/08 修正: 他のボスの間と揃える形で少し引き上げ(hemi 0.45→0.55, sun 0.25→0.3)
    if (hemi) hemi.intensity = 0.69;
    if (sun) sun.intensity  = 0.35; // 旧: hemi 0.55 / sun 0.3
    wallMat.color.setHex(0x4a4854);
    mazeFloorMat.color.setHex(0x3a1420);
  } else {
    setDungeonAtmosphere();
    wallMat.color.setHex(0x241a24);
  }
  if (minimapWrapEl) minimapWrapEl.style.display = 'none';

  const arenaHalf = 14;
  const wallThick = typeof window.WALL_THICKNESS === 'number' ? window.WALL_THICKNESS : 0.5;
  addWallSegment(0, -arenaHalf, arenaHalf * 2, wallThick);
  addWallSegment(0, arenaHalf, arenaHalf * 2, wallThick);
  addWallSegment(-arenaHalf, 0, wallThick, arenaHalf * 2);
  addWallSegment(arenaHalf, 0, wallThick, arenaHalf * 2);

  const player = window.player;
  if (player) {
    player.position.set(0, 0, 8);
    player.rotation.y = Math.PI;
  }
  const fieldPartyModels: any[] = window.fieldPartyModels || [];
  fieldPartyModels.forEach((m, i) => m.position.set(0, 0, 8 + 1.3 * (i + 1)));
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    spawnTorch(Math.cos(angle) * 10, Math.sin(angle) * 10);
  }
  spawnHealSpot(0, 5);
  const bossIdxMap = window.STAGE_BOSS_TYPE_IDX || {};
  spawnBoss(0, -6, bossIdxMap[currentStageNo || 1] || 1);
  // 2026/12/02 追加: 時間帯のライティングを重ねる
  if (typeof window.applyFieldMood === 'function') window.applyFieldMood(typeof currentStageNo === 'number' ? currentStageNo : 1);
}

/* ---------------------------------------------------------
   回復地点 (いやしのいずみ)
--------------------------------------------------------- */
function spawnHealSpot(x: number, z: number): void {
  const mesh = (typeof window.buildHealSpring === 'function') ? window.buildHealSpring() : new THREE.Group();
  mesh.position.set(x, 0, z);
  if (window.scene) window.scene.add(mesh);
  healSpots.push({ mesh, promptOpen: false, promptAnswered: false });
}

/**
 * 指定セルの近くで、まだ使われていない空きセルを1つ探して返す。
 */
// 2026/12/02 追加: グリッドのセルに開口があるか(歩けるセルか)。
// グリッドが無い・範囲外・壁情報が無いセルは、歩けるものとして扱う
// (今まで通り動かすためのフォールバック。ステージ4などグリッドが無い場合)。
function mazeGridCellHasOpening(grid: MazeCell[][] | null, r: number, c: number): boolean {
  if (!grid) return true;
  const row = grid[r];
  if (!row) return true;
  const cell = row[c];
  if (!cell || !cell.walls) return true;
  return !cell.walls.N || !cell.walls.S || !cell.walls.E || !cell.walls.W;
}

// 2026/12/02 変更: 歩けるセルだけを返すようにした。以前は歩行可否を見なかったため、
// ステージ2の池や庭の壁の上に、お菓子の家や謎の老人が置かれることがあった。
// currentMazeGrid(今の階のグリッド)があれば、開口が1つも無いセルは候補から外す。
// グリッドが無いときは今まで通り動く。
function findNearbyFreeCell(centerR: number, centerC: number, usedSet: Set<string>): { r: number; c: number } | null {
  const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 15;
  const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 15;
  const grid: MazeCell[][] | null = (typeof currentMazeGrid !== 'undefined') ? currentMazeGrid : null;
  for (let radius = 1; radius <= Math.max(rows, cols); radius++) {
    const candidates: { r: number; c: number }[] = [];
    for (let dr = -radius; dr <= radius; dr++) {
      for (let dc = -radius; dc <= radius; dc++) {
        if (Math.max(Math.abs(dr), Math.abs(dc)) !== radius) continue;
        const r = centerR + dr, c = centerC + dc;
        if (r < 0 || r >= rows || c < 0 || c >= cols) continue;
        const key = `${r},${c}`;
        if (usedSet.has(key)) continue;
        if (!mazeGridCellHasOpening(grid, r, c)) continue;
        candidates.push({ r, c });
      }
    }
    if (candidates.length > 0) {
      return candidates[Math.floor(Math.random() * candidates.length)]!;
    }
  }
  return null;
}

/** 回復地点のふわふわアニメーション(毎フレーム呼び出す) */
function updateHealSpots(): void {
  if (healSpots.length === 0) return;
  const t0 = performance.now() / 1000;
  for (const spot of healSpots) {
    const g = spot.mesh;
    if (!g || !g.userData) continue;
    const phase = g.userData.phase || 0;
    if (g.userData.crystal) g.userData.crystal.rotation.y = t0 * 0.8 + phase;
    if (g.userData.light)   g.userData.light.intensity = 0.85 + Math.sin(t0 * 2 + phase) * 0.25;
    (g.userData.motes || []).forEach((mote: any, i: number) => {
      const a = t0 * 0.6 + phase + (i / 5) * Math.PI * 2;
      mote.position.x = Math.cos(a) * 0.55;
      mote.position.z = Math.sin(a) * 0.55;
      mote.position.y = 0.35 + Math.sin(t0 * 2 + i) * 0.12;
    });
  }
}

/** プレイヤーが回復地点に近づいたときの判定・発動(毎フレーム呼び出す) */
function updateHealSpotTrigger(): void {
  // 2026/09/01 修正: 回復スポット確認は汎用ConfirmDialogに移行したので window.confirmDialogOpen を見る。
  if (typeof window.confirmDialogOpen !== 'undefined' && window.confirmDialogOpen) return;
  const player = window.player;
  if (!player) return;
  const triggerDist = typeof window.HEAL_SPOT_TRIGGER_DIST === 'number' ? window.HEAL_SPOT_TRIGGER_DIST : 1.8;
  const resetDist = typeof window.HEAL_SPOT_RESET_DIST === 'number' ? window.HEAL_SPOT_RESET_DIST : 2.5;

  for (const spot of healSpots) {
    if (spot.promptOpen || !spot.mesh) continue;
    const dist = Math.hypot(
      player.position.x - spot.mesh.position.x,
      player.position.z - spot.mesh.position.z
    );
    if (dist < triggerDist && !spot.promptAnswered) {
      if (typeof window.showHealSpotConfirm === 'function') window.showHealSpotConfirm(spot);
      break;
    } else if (dist > resetDist && spot.promptAnswered) {
      spot.promptAnswered = false;
    }
  }
}

/* ---------------------------------------------------------
   探索中ランダムイベント: 謎の老人 (ダブルアップチャレンジ)
--------------------------------------------------------- */
let mysteryElders: any[] = [];

function spawnMysteryElder(x: number, z: number): void {
  const mesh = (typeof window.buildVillagerNPC === 'function')
    ? window.buildVillagerNPC({ name: '謎の老人' })
    : ((typeof window.buildTrainerModel === 'function') ? window.buildTrainerModel() : new THREE.Group());
  mesh.position.set(x, 0, z);
  const ringGeo = new THREE.RingGeometry(0.5, 0.72, 24);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffd700, side: THREE.DoubleSide, transparent: true, opacity: 0.75 });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.04;
  mesh.add(ring);
  if (window.scene) window.scene.add(mesh);
  mysteryElders.push({ mesh, ring, promptOpen: false, promptAnswered: false, completed: false });
}

function maybeSpawnMysteryElder(cols: number, rows: number): void {
  if (mysteryElders.length > 0) return;
  if (typeof currentStageNo === 'number' && (currentStageNo <= 1 || currentStageNo >= 99)) return;
  if (currentMapMode === 'bossArena' || isCurrentVillage) return;
  if (cols < 7 || rows < 7) return;
  if (Math.random() > 0.65) return; // 65%の確率で迷路内に登場

  const used = new Set<string>(['0,0', `${rows - 1},${cols - 1}`]);
  const candR = Math.max(1, Math.min(rows - 2, Math.floor(rows * (0.3 + Math.random() * 0.4))));
  const candC = Math.max(1, Math.min(cols - 2, Math.floor(cols * (0.3 + Math.random() * 0.4))));
  const cell = findNearbyFreeCell(candR, candC, used);
  if (!cell) return;
  spawnMysteryElder(cellToWorldX(cell.c), cellToWorldZ(cell.r));
}

function updateMysteryElderTrigger(): void {
  if (mysteryElders.length === 0) return;
  const t0 = performance.now() / 1000;
  for (const elder of mysteryElders) {
    if (elder.ring) elder.ring.rotation.z = t0 * 0.7;
  }
  if (typeof window.confirmDialogOpen !== 'undefined' && window.confirmDialogOpen) return;
  if (typeof window.dialogueOpen !== 'undefined' && window.dialogueOpen) return;
  if (typeof window.battleLocked !== 'undefined' && window.battleLocked) return;
  const player = window.player;
  if (!player) return;

  for (const elder of mysteryElders) {
    if (elder.completed || elder.promptOpen || !elder.mesh) continue;
    const dist = Math.hypot(player.position.x - elder.mesh.position.x, player.position.z - elder.mesh.position.z);
    if (dist < 1.9 && !elder.promptAnswered) {
      elder.promptOpen = true;
      if (typeof window.openConfirmDialog === 'function') {
        window.openConfirmDialog({
          message: '謎の老人「ほっほっほ…運試しをせんかね？ 当たれば所持コインが倍増、ハズレなら手強い魔物と勝負じゃ！」',
          yesLabel: 'ダブルアップに挑む',
          noLabel: 'やめておく',
          onYes: () => {
            elder.promptOpen = false;
            elder.completed = true;
            if (window.scene && elder.mesh) window.scene.remove(elder.mesh);
            if (Math.random() < 0.5) {
              const curCoins = typeof window.coins === 'number' ? window.coins : 0;
              const reward = Math.max(40, Math.min(500, curCoins));
              if (typeof window.coins === 'number') window.coins += reward;
              if (typeof window.updateCurrencyUI === 'function') window.updateCurrencyUI();
              if (typeof window.SFX !== 'undefined' && typeof window.SFX.chest === 'function') window.SFX.chest();
              if (typeof window.showToast === 'function') {
                window.showToast(`🎉 大当たり！ 謎の老人から コイン +${reward} G をもらった！`);
              }
              if (typeof window.saveGame === 'function') window.saveGame(false);
            } else {
              if (typeof window.showToast === 'function') {
                window.showToast('謎の老人「おっと、手強い魔物が目を覚ましたようじゃ！」');
              }
              const enemyTypes = window.ENEMY_TYPES || [];
              const baseEnemy = enemies.find(e => e && e.alive && !e.isBoss)?.type
                || enemyTypes[Math.min(enemyTypes.length - 1, Math.max(0, (currentStageNo || 2) * 3 - 1))];
              if (baseEnemy && typeof (window as any).triggerEncounter === 'function') {
                const strongType = {
                  ...baseEnemy,
                  name: `凶暴な${baseEnemy.name}`,
                  baseHp: Math.round(baseEnemy.baseHp * 1.35),
                  atk: Math.round(baseEnemy.atk * 1.15),
                };
                const specialEnemy = {
                  mesh: null,
                  type: strongType,
                  hp: strongType.baseHp,
                  maxHp: strongType.baseHp,
                  alive: true,
                  rewardCoinMult: 2.2,
                  rewardExpMult: 1.5,
                };
                setTimeout(() => {
                  (window as any).triggerEncounter(specialEnemy);
                }, 450);
              }
            }
          },
          onNo: () => {
            elder.promptOpen = false;
            elder.promptAnswered = true;
          },
        });
      }
      break;
    } else if (dist > 2.8 && elder.promptAnswered) {
      elder.promptAnswered = false;
    }
  }
}
window.updateMysteryElderTrigger = updateMysteryElderTrigger;
window.spawnMysteryElder = spawnMysteryElder;

/* ---------------------------------------------------------
   学びの回廊 入口 (2026/08/04 追加)
--------------------------------------------------------- */
const CORRIDOR_TRIGGER_DIST = 1.9;

let corridorUsedForStage: Record<number, boolean> = {};

function buildCorridorEntranceMarker(): any {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // 2026/09 変更: 絵文字(⛩️)をやめ、鳥居の形をシンプルな図形として直接描く
    ctx.strokeStyle = '#c8362a';
    ctx.fillStyle = '#c8362a';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    // 2本の柱
    ctx.beginPath();
    ctx.moveTo(38, 30); ctx.lineTo(38, 100);
    ctx.moveTo(90, 30); ctx.lineTo(90, 100);
    ctx.stroke();
    // 上の笠木(かさぎ)
    ctx.fillRect(24, 26, 80, 10);
    // その下の島木(しまぎ)
    ctx.fillRect(30, 42, 68, 7);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  const marker = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false }));
  marker.scale.set(1.15, 1.15, 1);
  marker.position.y = 1.3;
  return marker;
}

/** 迷路内に「学びの回廊」の入口を1つ設置する */
function spawnCorridorEntrance(x: number, z: number, stageNo: number): void {
  if (corridorUsedForStage[stageNo]) return;
  const torii = typeof buildShrineTorii === 'function' ? buildShrineTorii(0xe74c3c) : buildCorridorEntranceMarker();
  torii.position.x = x;
  torii.position.z = z;
  if (typeof buildShrineTorii === 'function') {
    torii.position.y = 0;
    torii.scale.set(0.6, 0.6, 0.6);
  } else {
    torii.position.y = 1.3;
  }
  if (window.scene) window.scene.add(torii);
  corridorEntrances.push({ mesh: torii, stageNo, spawnY: torii.position.y });
}

/** 入口のふわふわアニメーション(毎フレーム呼び出す) */
function updateCorridorEntrances(): void {
  if (corridorEntrances.length === 0) return;
}

let corridorReturnState: any = null;

function showCorridorGateConfirm(c: MazeCorridorEntrance): void {
  c.promptOpen = true;
  openConfirmDialog({
    message: '学びの回廊に 入場しますか？\n鳥居をくぐって 3つの クイズに 挑戦しよう',
    onYes: () => {
      c.promptOpen = false;
      // 2026/10/07 追加: 入場の確認で出していた体験型ガイドの指を消す(次は最初のクイズで出る)
      if (typeof window.corridorGuideHide === 'function') window.corridorGuideHide();
      if (typeof setupShrineArena !== 'function') return;
      const player = window.player;
      corridorReturnState = {
        stageNo: c.stageNo,
        x: player ? player.position.x : 0,
        y: player ? player.position.y : 0,
        z: player ? player.position.z : 0,
        rotY: player ? player.rotation.y : 0,
        exploredCells: (typeof exploredCells !== 'undefined')
          ? exploredCells.map(row => row.slice())
          : null,
      };
      corridorUsedForStage[c.stageNo] = true;
      setupShrineArena(c.stageNo);
    },
    onNo: () => {
      c.promptAnswered = true;
      c.promptOpen = false;
      if (typeof window.corridorGuideHide === 'function') window.corridorGuideHide();
    },
  });
  // 2026/10/07 追加: 初めて入るときだけ、「はい」を指で示す体験型ガイド(island-corridor.ts)
  if (typeof window.corridorGuideShow === 'function') window.corridorGuideShow('enter');
}

/** 入口への近接判定(毎フレーム呼び出す) */
function updateCorridorEntranceProximity(): void {
  if (corridorEntrances.length === 0) return;
  if (typeof window.dialogueOpen !== 'undefined' && window.dialogueOpen) return;
  if (typeof window.confirmDialogOpen !== 'undefined' && window.confirmDialogOpen) return;

  const player = window.player;
  if (!player) return;

  for (const c of corridorEntrances) {
    if (!c.mesh) continue;
    const dist = Math.hypot(player.position.x - c.mesh.position.x, player.position.z - c.mesh.position.z);
    const near = dist < CORRIDOR_TRIGGER_DIST;
    if (near && typeof window.updateCorridorHint === 'function') window.updateCorridorHint(true);
    if (near && !c.promptAnswered) {
      showCorridorGateConfirm(c);
      return;
    }
    if (!near && c.promptAnswered && dist > CORRIDOR_TRIGGER_DIST + 1.3) {
      c.promptAnswered = false;
    }
    if (near) return;
  }
  if (typeof window.updateCorridorHint === 'function') window.updateCorridorHint(false);
}

/* ---------------------------------------------------------
   村人NPC (2026/08/05 追加、試作)
--------------------------------------------------------- */
const VILLAGER_TRIGGER_DIST = 1.9;
let villagerInteractKeyWasDown: boolean = false;

/**
 * 迷路内に村人NPCを1体配置する。
 */
function spawnVillagerNPC(x: number, z: number, dialogueLines: any, speakerHint?: string): void {
  const lines = Array.isArray(dialogueLines) ? dialogueLines : [dialogueLines];
  const names = Array.from(new Set(lines
    .filter((line: any) => line && typeof line === 'object' && typeof line.name === 'string')
    .map((line: any) => line.name)));
  // 2026/11/04 変更: 話し手の名前で見た目を変える(以前は全員同じ老人モデルだった)。
  // セリフが関数で名前が取れない場面(ステージ2のスイートポテト等)は、4つ目の引数で話し手を教える。
  const lookName: string = speakerHint || (names[0] as string) || '';
  let mesh: any;
  if (lookName === 'スイートポテト' && typeof window.buildSweetPotatoNPC === 'function') {
    mesh = window.buildSweetPotatoNPC();
    const sp = typeof VILLAGER_HEIGHT_BY_KIND !== 'undefined' ? VILLAGER_HEIGHT_BY_KIND.man : 1.0;
    const spBox = new THREE.Box3().setFromObject(mesh);
    const spH = Math.max(0.1, spBox.max.y - Math.min(0, spBox.min.y));
    mesh.scale.setScalar(sp / spH);
  } else {
    mesh = (typeof window.buildVillagerNPC === 'function') ? window.buildVillagerNPC({ name: lookName }) : ((typeof window.buildTrainerModel === 'function') ? window.buildTrainerModel() : new THREE.Group());
  }
  mesh.position.set(x, 0, z);
  if (window.scene) window.scene.add(mesh);
  mesh.userData.dialogueSpeakerNames = names;
  const registry = ((window as any).dialogueSpeakerRegistry ||= []);
  registry.push({ mesh, names });
  villagerNPCs.push({ mesh, dialogueLines, cooldownUntil: 0 });
}

/** 村人の待機アニメーション(毎フレーム呼び出す) */
function updateVillagerIdle(dt: number): void {
  if (villagerNPCs.length === 0) return;
  const t0 = performance.now() / 1000;
  villagerNPCs.forEach(v => {
    // 2026/11/19 追加: ブロックキャラの村人は、待機の動き(idle)を進める。ゆらゆらの傾きは従来モデルだけ
    if (v.mesh && v.mesh.userData.blockyMixer && typeof window.updateBlockyHeroMixer === 'function') {
      window.updateBlockyHeroMixer(v.mesh, performance.now());
    } else if (v.mesh && !v.mesh.userData.dialogueTalkAnim) {
      v.mesh.rotation.z = Math.sin(t0 * 1.1) * 0.03;
    }
  });
}

/** 村人への近接判定+入力処理(毎フレーム呼び出す) */
function updateVillagerProximity(): void {
  if (villagerNPCs.length === 0) return;
  const keys = window.keys || {};
  const keyDown = !!(keys['z'] || keys['enter'] || keys[' ']);
  const justPressed = keyDown && !villagerInteractKeyWasDown;
  villagerInteractKeyWasDown = keyDown;

  if (typeof window.dialogueOpen !== 'undefined' && window.dialogueOpen) return;

  const player = window.player;
  if (!player) return;

  for (const v of villagerNPCs) {
    if (!v.mesh) continue;
    const dist = Math.hypot(player.position.x - v.mesh.position.x, player.position.z - v.mesh.position.z);
    const near = dist < VILLAGER_TRIGGER_DIST;
    if (near && typeof updateVillagerHint === 'function') updateVillagerHint(true);
    if (near && justPressed && performance.now() >= v.cooldownUntil) {
      v.cooldownUntil = performance.now() + 800;
      const lines = (typeof v.dialogueLines === 'function') ? v.dialogueLines() : v.dialogueLines;
      if (typeof window.showDialogue === 'function' && lines) window.showDialogue(lines);
      return;
    }
    if (near) return;
  }
  if (typeof updateVillagerHint === 'function') updateVillagerHint(false);
}

function updateVillagerHint(visible: boolean): void {
  const el = document.getElementById('villager-talk-hint');
  if (el) el.style.display = visible ? 'block' : 'none';
}
window.updateVillagerHint = updateVillagerHint;

/* ---------------------------------------------------------
   迷宮内のモンスター会話イベント (2026/11/09 追加)
   ステージ内の行き止まりや部屋にモンスターNPCペアを配置し、
   話しかけるとモンスター同士の掛け合い／主人公とのやりとりが発生する。
   バトルにはならない「友好的なモンスター」として出現し、
   会話後に小さな回復アイテム(HP回復トースト)を贈る。
--------------------------------------------------------- */

/** 友好的モンスターNPCペアを迷路内の指定地点に配置する。
 *  pairA / pairB それぞれにモンスター名とモデルビルダーが要る。
 *  会話は pairA が話しかけられた時に開始し、ペアのやりとりを順に表示する。 */
function spawnMonsterConvoNPCs(
  x: number, z: number,
  pairA: { name: string; buildFn: (() => any) | null },
  pairB: { name: string; buildFn: (() => any) | null } | null,
  dialogueLines: { name: string; text: string }[],
  rewardHpPct: number = 0.08
): void {
  if (typeof spawnVillagerNPC !== 'function') return;

  // pairA を中心(x, z)に配置
  const makeMesh = (buildFn: (() => any) | null): any => {
    if (buildFn) {
      try {
        const m = buildFn();
        if (typeof window.enhanceCharacterModel === 'function') {
          window.enhanceCharacterModel(m, { outlineColor: 0x2d2030 });
        }
        m.scale.set(1.1, 1.1, 1.1);
        // 友好的モンスターは緑色の「♪」マーカーを頭上に表示
        const canvas = document.createElement('canvas');
        canvas.width = 64; canvas.height = 64;
        const ctx2d = canvas.getContext('2d');
        if (ctx2d) {
          ctx2d.font = 'bold 48px Arial';
          ctx2d.textAlign = 'center';
          ctx2d.textBaseline = 'middle';
          ctx2d.fillStyle = '#44dd66';
          ctx2d.fillText('♪', 32, 34);
        }
        const tex = new THREE.CanvasTexture(canvas);
        tex.needsUpdate = true;
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
        sp.scale.set(0.9, 0.9, 1);
        sp.position.y = 2.0;
        m.add(sp);
        return m;
      } catch (_) { /* fall through */ }
    }
    // フォールバック: 丸い緑の豆粒キャラ
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 7), new THREE.MeshStandardMaterial({ color: 0x5bcd7a, roughness: 0.7 }));
    body.position.y = 0.35;
    g.add(body);
    return g;
  };

  const meshA = makeMesh(pairA.buildFn);
  meshA.position.set(x, 0, z);
  if (window.scene) window.scene.add(meshA);

  if (pairB) {
    const meshB = makeMesh(pairB.buildFn);
    meshB.position.set(x + 1.6, 0, z);
    // pairBはセリフなし(姿だけ配置)、pairAに話しかけると両者の掛け合いが始まる
    if (window.scene) window.scene.add(meshB);
    stageDecorations.push(meshB); // クリアアップ時に回収
  }

  // 会話後にHP少し回復するラッパー
  const linesWithReward = () => {
    const player = window.player;
    const party: any[] = window.party || [];
    // 会話が終わったあとに回復トーストを出す(onCompleteは使えないので次フレームでチェックせず、
    // 事前にセリフの末尾へ回復演出の説明を添えておく)
    const rewardLine = {
      name: '',
      text: `（${pairA.name}は、あたたかい空気をわけてくれた。パーティ全員のHPが少し回復した！）`
    };
    const allLines = [...dialogueLines, rewardLine];
    // 表示直前にHP回復
    party.forEach((f: any) => {
      if (f && typeof f.hp === 'number' && typeof f.maxHp === 'number') {
        f.hp = Math.min(f.maxHp, f.hp + Math.ceil(f.maxHp * rewardHpPct));
      }
    });
    if (typeof window.updateBattleUI === 'function') window.updateBattleUI();
    return allLines;
  };

  const registry = ((window as any).dialogueSpeakerRegistry ||= []);
  const names = Array.from(new Set(dialogueLines.map(l => l.name).filter(Boolean)));
  meshA.userData.dialogueSpeakerNames = names;
  registry.push({ mesh: meshA, names });
  villagerNPCs.push({ mesh: meshA, dialogueLines: linesWithReward, cooldownUntil: 0 });
  stageDecorations.push(meshA);
}
window.spawnMonsterConvoNPCs = spawnMonsterConvoNPCs;

/* ---------------------------------------------------------
   迷宮内モンスター会話: ステージ別スクリプト (2026/11/09 追加)
   spawnStageMonsterDialogues(stageNo, grid, cols, rows) を各ステージ setup 後に呼ぶ。
   startCell({ r, c })は主人公スタート位置(通常 0,0)を除外するために使う。
--------------------------------------------------------- */
const MONSTER_DIALOGUES: Record<number, {
  pairA: { name: string; buildKey: string };
  pairB: { name: string; buildKey: string } | null;
  lines: { name: string; text: string }[];
}[]> = {
  1: [
    {
      pairA: { name: 'チョコドロップ',   buildKey: 'buildChocoGhost' },
      pairB: { name: 'ドーナツリング', buildKey: 'buildDonutRing' },
      lines: [
        { name: 'チョコドロップ', text: 'ふわ〜ん。ねえねえ、きみってホントに「ドーナツ」なの？ どっちかというとリングだよね？' },
        { name: 'ドーナツリング', text: 'うるさいっ！ ドーナツリングはひとつの名前だよ！ 分割するな！' },
        { name: 'チョコドロップ', text: 'じゃあぼくは「チョコ・おばけ」って呼ばれてもいいの？' },
        { name: 'ドーナツリング', text: '……ちょっと待って。それはちょっとかっこいいかも。' },
        { name: 'あなた', text: '(ふたりは なかよさそうに たっていた。ちかよっても おこらなかった。)' },
      ],
    },
  ],
  2: [
    {
      pairA: { name: '大福おばけ',   buildKey: 'buildDaifukuGhost' },
      pairB: { name: 'たい焼き忍者', buildKey: 'buildTaiyakiNinja' },
      lines: [
        { name: 'たい焼き忍者', text: 'ぬっ……おぬしも あんこ派か？' },
        { name: '大福おばけ', text: 'もちろん！ あんこなしの大福なんて 大福じゃないもん。' },
        { name: 'たい焼き忍者', text: 'うむ。しかしわが流派は カスタードも認めておる。異端ではない。' },
        { name: '大福おばけ', text: 'カスタード……！？ それは……それは……もしかして おいしいやつ？' },
        { name: 'たい焼き忍者', text: 'ぬっ。試してみよ。ふところに ひとつある。' },
        { name: 'あなた', text: '(おふたりは あんこの問答を くりひろげていた。なんか ほっとする。)' },
      ],
    },
  ],
  3: [
    {
      pairA: { name: 'いちごスライム', buildKey: 'buildStrawberrySlime' },
      pairB: { name: 'パイナップル鎧武者', buildKey: 'buildPineappleWarrior' },
      lines: [
        { name: 'パイナップル鎧武者', text: 'スライムよ。きさまの酸味は 何%か答えよ！' },
        { name: 'いちごスライム', text: 'えっ……わかんない！ いちごだから あまずっぱいよ？' },
        { name: 'パイナップル鎧武者', text: 'ぬぅ……わしは60%酸味じゃ。じゃあきさまは 甘さ何%か？' },
        { name: 'いちごスライム', text: '100%！ いや……70%！ ……数えてないよ〜！' },
        { name: 'パイナップル鎧武者', text: '……良い答えじゃ。正直な者は嫌いではない。ゆけ、旅人よ。' },
        { name: 'あなた', text: '(フルーツ同士の 謎の問答だった。でも なぜか 元気が出てきた。)' },
      ],
    },
  ],
  4: [
    {
      pairA: { name: 'カニマン',   buildKey: 'buildCrabman' },
      pairB: { name: 'ケガ二マン', buildKey: 'buildWoundedCrabman' },
      lines: [
        { name: 'ケガ二マン', text: 'やあ主人公。かにさんたちは いつでも怒ってるわけじゃないよ？' },
        { name: 'カニマン', text: 'そうだ！ さっきも夕日を見て ちょっとしんみりしてたとこだ。' },
        { name: 'ケガ二マン', text: 'さみしい時は ハサミを ちょっとだけ ひらくんだ。こうして。' },
        { name: 'カニマン', text: '……見せてやるな。恥ずかしいじゃないか。' },
        { name: 'あなた', text: '(カニたちの かわいらしい一面を 見た気がした。)' },
      ],
    },
  ],
  5: [
    {
      pairA: { name: '水しぶきの分身', buildKey: 'buildWaterSprite' },
      pairB: null,
      lines: [
        { name: '水しぶきの分身', text: 'おぉ……旅人よ。こんなところまで来るとは。' },
        { name: '水しぶきの分身', text: 'ここは 修行の場。でも きみは 戦わなくていい。ちょっと 一息ついて。' },
        { name: '水しぶきの分身', text: 'わたしは 本体の 分身。でも 分身にも こころはあるよ？' },
        { name: 'あなた', text: '(なんだか ふしぎと 心が おちついた。)' },
      ],
    },
  ],
  6: [
    {
      pairA: { name: 'さけにぎり坊や', buildKey: 'buildSalmonRiceball' },
      pairB: { name: 'たこやきボンバー', buildKey: 'buildTakoyakiBomber' },
      lines: [
        { name: 'たこやきボンバー', text: 'ドゴォン！ ……あっ、びっくりしたか？ ごめんごめん、癖でやってしもた。' },
        { name: 'さけにぎり坊や', text: 'ボンバーは爆発しながら挨拶するの、やめてほしいんだよね……。' },
        { name: 'たこやきボンバー', text: 'じゃあ何て言えばええの？「やあ」？「こんにちは」？' },
        { name: 'さけにぎり坊や', text: 'どっちでも！ 爆発しなければ！' },
        { name: 'あなた', text: '(なんか ドタバタしてるけど なかよさそうだった。)' },
      ],
    },
  ],
  7: [
    {
      pairA: { name: 'ハンバーグ小僧', buildKey: 'buildHamburgerKid' },
      pairB: { name: 'からあげ番長', buildKey: 'buildKaraagebanto' },
      lines: [
        { name: 'からあげ番長', text: 'やいやい！ からあげとハンバーグ、どっちがうまいか決着つけようじゃねぇか！' },
        { name: 'ハンバーグ小僧', text: 'おれは永遠に「どっちもうまい」って言い続けるよ……。' },
        { name: 'からあげ番長', text: 'それは……卑怯だぞ！！' },
        { name: 'ハンバーグ小僧', text: 'だっておれがからあげだったら からあげって言うし、ハンバーグだからハンバーグって言うし……。' },
        { name: 'からあげ番長', text: 'ぐぬぬ……! まあ……一理ある……。' },
        { name: 'あなた', text: '(おなかがすいてきた。)' },
      ],
    },
  ],
  8: [
    {
      pairA: { name: 'くるくるクロワッサン', buildKey: 'buildCroissant' },
      pairB: { name: 'メロンパンぼうや', buildKey: 'buildMelonPan' },
      lines: [
        { name: 'メロンパンぼうや', text: 'クロワッサンさん……ぼく、パン屋さんの中で 一番かっこいいのってだれだと思う？' },
        { name: 'くるくるクロワッサン', text: 'くるくるしてる人！ つまりわたし！' },
        { name: 'メロンパンぼうや', text: 'えっ……ぼく、格子模様がかっこいいと思ってたんだけど……。' },
        { name: 'くるくるクロワッサン', text: 'そうよ！ 格子はかっこいい！ でもくるくるもかっこいい！ 両方正解！' },
        { name: 'メロンパンぼうや', text: 'やったぁ……！ ぼくのあみ目が認められた……！' },
        { name: 'あなた', text: '(パンたちは まぶしそうに笑っていた。)' },
      ],
    },
  ],
};

/** 指定ステージのモンスター会話NPCを迷路内に配置する。
 *  各ステージの setup 末尾から呼び出す。
 *  usedCells: すでに使用済みのセルキー Set<string> (スタート・ボスゲートなど) */
function spawnStageMonsterDialogues(
  stageNo: number,
  grid: MazeCell[][] | null,
  cols: number,
  rows: number,
  usedCells?: Set<string>
): void {
  const defs = MONSTER_DIALOGUES[stageNo];
  if (!defs || !defs.length) return;
  if (!grid) return;
  const used = usedCells ? new Set(usedCells) : new Set<string>();
  const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;

  // 行き止まり(3方向が壁)のセルを探す
  const deadEnds: { r: number; c: number }[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (used.has(`${r},${c}`)) continue;
      const cell = grid[r]![c]!;
      const wallCount = (['N', 'S', 'E', 'W'] as const).filter(d => cell.walls[d]).length;
      if (wallCount >= 3) deadEnds.push({ r, c });
    }
  }
  // 行き止まりが少ない場合は通常セルも候補にする
  const candidates = deadEnds.length >= defs.length ? deadEnds : (() => {
    const all: { r: number; c: number }[] = [];
    for (let r = 1; r < rows; r++) for (let c = 1; c < cols; c++) {
      if (!used.has(`${r},${c}`)) all.push({ r, c });
    }
    return all;
  })();

  // ランダムに選ぶ(seededRandが使える環境ではシード内なので決定論的)
  const shuffled = [...candidates].sort(() => Math.random() - 0.5);

  defs.forEach((def, i) => {
    const spot = shuffled[i];
    if (!spot) return;
    const key = `${spot.r},${spot.c}`;
    if (used.has(key)) return;
    used.add(key);
    const wx = (spot.c - (cols - 1) / 2) * cellConst;
    const wz = (spot.r - (rows - 1) / 2) * cellConst;

    const getBuildFn = (key: string): (() => any) | null => {
      const fn = (window as any)[key];
      return typeof fn === 'function' ? fn : null;
    };

    spawnMonsterConvoNPCs(
      wx, wz,
      { name: def.pairA.name, buildFn: getBuildFn(def.pairA.buildKey) },
      def.pairB ? { name: def.pairB.name, buildFn: getBuildFn(def.pairB.buildKey) } : null,
      def.lines,
      0.08
    );
  });
}
window.spawnStageMonsterDialogues = spawnStageMonsterDialogues;
function buildEnemyAlertMarker(isBoss: boolean = false): any {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.font = 'bold 112px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('!', 64, 65);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  const marker = new THREE.Sprite(new THREE.SpriteMaterial({
    map: texture,
    color: isBoss ? 0xff5050 : 0xff2020,
    transparent: true,
    depthTest: false,
  }));
  marker.scale.set(isBoss ? 1.25 : 0.9, isBoss ? 1.25 : 0.9, 1);
  marker.position.y = isBoss ? 2.8 : 2.15;
  marker.visible = false;
  return marker;
}

function applyColorVariantToMesh(mesh: any, colorHex: number = 0xffcf4d, emissiveHex: number = 0xff8a3d, intensity: number = 0.28): void {
  const tint = new THREE.Color(colorHex);
  const emissive = new THREE.Color(emissiveHex);
  mesh.traverse((child: any) => {
    if (!child.isMesh || !child.material) return;
    // 2026/10/23 追加: 強い色づけ(EXボス)のときは、輪郭線(黒い縁取り)まで染めない。染めると縁取りが消えて輪郭がぼやける
    if (intensity > 0.4 && child.userData?.characterOutline) return;
    const mats = Array.isArray(child.material) ? child.material : [child.material];
    mats.forEach((mat: any) => {
      if (mat.color) mat.color.lerp(tint, intensity);
      if (mat.emissive) {
        mat.emissive.copy(emissive);
        mat.emissiveIntensity = Math.max(mat.emissiveIntensity || 0.15, 0.35);
      }
      if (mat.opacity !== undefined) mat.opacity = Math.min(1, (mat.opacity || 1) + 0.02);
    });
  });
}

/** 光らせず、スーパーの値引きシールらしさだけでレア個体を知らせる。 */
function addDiscountStickerToMesh(mesh: any): void {
  if (!mesh || typeof document === 'undefined') return;
  const canvas = document.createElement('canvas');
  canvas.width = 180; canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.save();
  ctx.translate(90, 48);
  ctx.rotate(-0.12);
  ctx.fillStyle = '#e73632';
  ctx.strokeStyle = '#fff5c7';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.roundRect(-72, -32, 144, 64, 12);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#fff5c7';
  ctx.font = '900 27px sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('３割引き！', 0, -5);
  ctx.font = '900 17px sans-serif';
  ctx.fillText('EXP 3000％', 0, 19);
  ctx.restore();
  const sticker = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthTest: false }));
  sticker.name = 'discount-sticker';
  sticker.scale.set(1.06, 0.57, 1);
  sticker.position.set(0, 1.05, 0.58);
  mesh.add(sticker);
  mesh.userData.discountSticker = sticker;
}

interface SpawnEnemyOptions {
  standGuard?: boolean;
  displayName?: string;
  eventGroupSize?: number;
  eventStoryKey?: string;
}

function spawnEnemy(x: number, z: number, allowedIndices: number[] = [0, 1, 2, 3, 4], opts: SpawnEnemyOptions = {}): void {
  const randIdx = allowedIndices[Math.floor(Math.random() * allowedIndices.length)];
  if (randIdx === undefined) return;
  const enemyTypes = window.ENEMY_TYPES || [];
  const baseType  = enemyTypes[randIdx];
  if (!baseType) return;
  const type = opts.displayName ? { ...baseType, name: opts.displayName } : baseType;
  const mesh  = type.build();
  const guardAccent = typeof window.getCharacterAccentColor === 'function' ? window.getCharacterAccentColor(type.element, 0xffbd5b) : 0xffbd5b;
  if (typeof window.enhanceCharacterModel === 'function') window.enhanceCharacterModel(mesh, opts.standGuard
    ? { outlineColor: 0x2d2030, accentColor: guardAccent, accentIntensity: 0.48 }
    : { outlineColor: 0x2d2030 });
  mesh.scale.set(1.3, 1.3, 1.3);
  mesh.position.set(x, 0, z);
  if (window.scene) window.scene.add(mesh);

  const standGuard = !!opts.standGuard;

  const marker = buildEnemyAlertMarker(standGuard);
  mesh.add(marker);
  mesh.userData.chaseMarker = marker;
  if (standGuard) {
    marker.visible = true;
    marker.material.color.setHex(0xff2020);
  }

  const stickerChance = typeof window.DISCOUNT_STICKER_CHANCE === 'number' ? window.DISCOUNT_STICKER_CHANCE : 0.08;
  const isDiscountSticker = !standGuard && Math.random() < stickerChance;
  if (isDiscountSticker) addDiscountStickerToMesh(mesh);

  const chaseSpeedMult = Math.max(0.58, Math.min(1.55,
    (1.5 - type.baseHp / 150) * (0.78 + Math.random() * 0.45)));
  const fleeWhenSpotted = isDiscountSticker && Math.random() < 0.55;
  const fleeSpeedMult = fleeWhenSpotted ? 1.05 + Math.random() * 0.45 : 1;

  // 2026/12/02(タスクC): 雑魚のHPは ENEMY_HP_MULT(1.3倍)でまとめて調整する。ボスは
  // spawnBoss 側で BOSS_HP_MULT をかけた baseHp を持つので、ここは通らない。
  const fieldHp = (typeof window.scaleEnemyHp === 'function') ? window.scaleEnemyHp(type.baseHp) : type.baseHp;
  enemies.push({
    mesh, type,
    hp: fieldHp, maxHp: fieldHp,
    alive: true,
    isGuardBoss: standGuard,
    wasChasing: false,
    visionRange: 8.5,
    visionAngle: Math.cos(Math.PI * 0.34),
    wanderTarget: new THREE.Vector3(x, 0, z),
    wanderTimer: 0,
    isDiscountSticker,
    fleeWhenSpotted,
    fleeSpeedMult,
    eventGroupSize: opts.eventGroupSize,
    eventStoryKey: opts.eventStoryKey,
    chaseSpeedMult,
    displayLevel: rollDisplayLevelForStage(currentStageNo, standGuard),
  });
}

function rollDisplayLevelForStage(stageNo: number | null | undefined, isBoss: boolean): number {
  const stage = (typeof stageNo === 'number' && stageNo >= 1) ? (STAGE_LEVEL_ALIAS[stageNo] ?? stageNo) : 1;
  const base1 = typeof window.CAPTURE_LEVEL_BASE_STAGE1 !== 'undefined' ? window.CAPTURE_LEVEL_BASE_STAGE1 : 1;
  const perStage = typeof window.CAPTURE_LEVEL_PER_STAGE !== 'undefined' ? window.CAPTURE_LEVEL_PER_STAGE : 5;
  let base = base1 + perStage * (stage - 1);
  if (isBoss) {
    const bossBonus = typeof window.CAPTURE_LEVEL_BOSS_BONUS !== 'undefined' ? window.CAPTURE_LEVEL_BOSS_BONUS : 8;
    base += bossBonus;
  }
  const variance = 0.85 + Math.random() * 0.3; // ±15%
  return Math.max(1, Math.round(base * variance));
}

function spawnTakeoEnemy(x: number, z: number): void {
  const takeoType = {
    name: 'タケオ',
    color: 0x2f6fd0,
    build: (typeof window.buildTakeoNPC === 'function') ? window.buildTakeoNPC : window.buildTrainerModel,
    baseHp: 260, atk: 27, catchMod: 0, element: 'light' as ElementKey,
    uncatchable: true, fleeResistance: 1,
    moveName: 'せいなるひかり',
  };
  const mesh = typeof takeoType.build === 'function' ? takeoType.build() : new THREE.Group();
  const takeoAccent = typeof window.getCharacterAccentColor === 'function' ? window.getCharacterAccentColor('light', 0xffd36b) : 0xffd36b;
  if (typeof window.enhanceCharacterModel === 'function') window.enhanceCharacterModel(mesh, { outlineColor: 0x2d2030, accentColor: takeoAccent, accentIntensity: 0.5 });
  mesh.scale.set(1.3, 1.3, 1.3);
  mesh.position.set(x, 0, z);
  if (window.scene) window.scene.add(mesh);

  const marker = buildEnemyAlertMarker();
  mesh.add(marker);
  mesh.userData.chaseMarker = marker;

  enemies.push({
    mesh, type: takeoType,
    hp: takeoType.baseHp, maxHp: takeoType.baseHp,
    alive: true,
    wasChasing: false,
    visionRange: 8.5,
    visionAngle: Math.cos(Math.PI * 0.34),
    wanderTarget: new THREE.Vector3(x, 0, z),
    wanderTimer: 0,
    isDiscountSticker: false,
    chaseSpeedMult: 1,
  });
}

function spawnBoss(x: number, z: number, enemyTypeIdx: number = 1, boost?: { hpMult: number; atkMult: number }): void {
  const enemyTypes = window.ENEMY_TYPES || [];
  const baseType = enemyTypes[enemyTypeIdx];
  if (!baseType) return;
  const bossHpMultStage1 = typeof window.BOSS_HP_MULT_STAGE1 !== 'undefined' ? window.BOSS_HP_MULT_STAGE1 : 3;
  const bossHpMultStage2 = typeof window.BOSS_HP_MULT_STAGE2 !== 'undefined' ? window.BOSS_HP_MULT_STAGE2 : 4.5;
  const bossHpMultStage3 = typeof window.BOSS_HP_MULT_STAGE3 !== 'undefined' ? window.BOSS_HP_MULT_STAGE3 : 5;
  const bossHpMultGeneral = typeof window.BOSS_HP_MULT !== 'undefined' ? window.BOSS_HP_MULT : 8.5;
  // 2026/09/10 修正: 「ステージ1だけでなく2・3のボスHPも下げてほしい」との要望を受け、
  // ステージ1専用倍率だけだった分岐を1〜3まで拡張。EXステージ版(ステージ10経由で挑む扱いに
  // なりcurrentStageNoが1〜3にならない)はこれまで通り対象外でBOSS_HP_MULTが使われる。
  const hpMult = currentStageNo === 1 ? bossHpMultStage1
    : currentStageNo === 2 ? bossHpMultStage2
    : currentStageNo === 3 ? bossHpMultStage3
    : bossHpMultGeneral;
  // 2026/09/09 追加: 「最初のケーキ王からクリアできない」との報告を受け、ATK倍率も
  // HPと同様にステージ1だけ専用の低い値(BOSS_ATK_MULT_STAGE1)を使うようにした。
  // Lv1の主人公・捕獲直後のなかまはHPが30〜42ほどしかなく、他ボスと同じ1.6倍だと
  // 2発で戦闘不能になりかねなかったため。
  const bossAtkMultStage1 = typeof window.BOSS_ATK_MULT_STAGE1 !== 'undefined' ? window.BOSS_ATK_MULT_STAGE1 : 1.0;
  const atkMult = (currentStageNo === 1) ? bossAtkMultStage1 : 1.6;
  const bossScale = typeof window.BOSS_SCALE_MULT === 'number' ? window.BOSS_SCALE_MULT : 1.6;
  // 2026/12/02 追加: ステージ16の追跡パート(mold-chase.ts)の結果で、ぷくぷく菌王だけHP・攻撃を強くする。指定なしなら従来どおり。
  const hpBoost = (boost && boost.hpMult > 0) ? boost.hpMult : 1;
  const atkBoost = (boost && boost.atkMult > 0) ? boost.atkMult : 1;
  const bossType = Object.assign({}, baseType, {
    baseHp:      Math.round(baseType.baseHp * hpMult * hpBoost),
    atk:         Math.round(baseType.atk * atkMult * atkBoost),
    battleScale: bossScale,
  });
  const mesh = baseType.build();
  const bossAccent = typeof window.getCharacterAccentColor === 'function' ? window.getCharacterAccentColor(baseType.element, 0xff617a) : 0xff617a;
  if (typeof window.enhanceCharacterModel === 'function') window.enhanceCharacterModel(mesh, { outlineColor: 0x2d2030, outlineScale: 1.02, accentColor: bossAccent, accentIntensity: 0.68 });
  // モデルごとの元サイズをそろえ、探索中でも通常の敵よりひと目で大きく見せる。
  const fieldBossBounds = new THREE.Box3().setFromObject(mesh);
  const fieldBossHeight = fieldBossBounds.max.y - fieldBossBounds.min.y;
  const fieldBossSpan = Math.max(
    fieldBossBounds.max.x - fieldBossBounds.min.x,
    fieldBossBounds.max.z - fieldBossBounds.min.z
  );
  const fieldBossTargetHeight = typeof window.FIELD_BOSS_TARGET_HEIGHT === 'number'
    ? window.FIELD_BOSS_TARGET_HEIGHT
    : 2.4;
  const fieldBossMaxSpan = 2.6;
  // 2026/12/03 追加: ステージ11のおにぎりロードだけは、戦闘側の巨大化(battle-scene.ts の
  // ONIGIRI_LORD_GIANT_HEIGHT / ONIGIRI_LORD_GIANT_SPAN)とそろえて、フィールドでも
  // 巨大なまま立たせる。通常の決まり(目標2.4・幅の上限2.6)だと、金の槌の横幅に
  // 引っかかって小さく潰れてしまい、戦闘で巨大化した姿との落差が大きかったため。
  // 判定は戦闘側と同じ「名前がおにぎりロード」。他のボスは今まで通り。
  const isFieldGiantBoss = !!baseType && baseType.name === 'おにぎりロード';
  const fieldGiantTargetHeight = typeof window.ONIGIRI_LORD_GIANT_HEIGHT === 'number'
    ? window.ONIGIRI_LORD_GIANT_HEIGHT
    : 4.3;
  const fieldGiantMaxSpan = typeof window.ONIGIRI_LORD_GIANT_SPAN === 'number'
    ? window.ONIGIRI_LORD_GIANT_SPAN
    : 7.6;
  const effectiveFieldTargetHeight = isFieldGiantBoss ? fieldGiantTargetHeight : fieldBossTargetHeight;
  const effectiveFieldMaxSpan = isFieldGiantBoss ? fieldGiantMaxSpan : fieldBossMaxSpan;
  const fieldBossScale = Number.isFinite(fieldBossHeight) && fieldBossHeight > 0.1
    ? Math.min(effectiveFieldTargetHeight / fieldBossHeight, fieldBossSpan > 0.1 ? effectiveFieldMaxSpan / fieldBossSpan : 999)
    : 2.0;
  mesh.scale.setScalar(fieldBossScale);
  // 2026/12/03 追加: フィールドでは毎フレームの updateCharacterPresentation(models-common.ts)が
  // userData.baseScale を基準倍率としてスケールを戻す。巨大ボスだけは基準倍率も合わせておかないと、
  // 付けたスケールが次のフレームで消えてしまう(主人公が main.ts で userData.baseScale を
  // 明示しているのと同じ仕組み)。他のボスには付けない(今の見た目を変えないため)。
  if (isFieldGiantBoss) {
    mesh.userData.baseScale = fieldBossScale;
  }
  mesh.position.set(x, 0, z);
  if (window.scene) window.scene.add(mesh);

  const marker = buildEnemyAlertMarker(true);
  marker.visible = true;
  mesh.add(marker);

  enemies.push({
    mesh, type: bossType,
    hp: bossType.baseHp, maxHp: bossType.baseHp,
    alive: true, isBoss: true, isGuardBoss: true,
    enemyTypeIdx,
    wasChasing: false,
    visionRange: 10.5,
    visionAngle: Math.cos(Math.PI * 0.42),
    wanderTarget: new THREE.Vector3(x, 0, z),
    wanderTimer: 0,
    displayLevel: rollDisplayLevelForStage(currentStageNo, true),
  });
}

/* ---------------------------------------------------------
   ステージオブジェクトの一括削除
--------------------------------------------------------- */
function clearStageObjects(): void {
  if (typeof mazeSceneGeneration === 'number') { mazeSceneGeneration++; window.mazeSceneGeneration = mazeSceneGeneration; }
  if (typeof (window as any).disposeLateStageEventMechanic === 'function') (window as any).disposeLateStageEventMechanic();
  // 2026/09/09 追加(ダンジョン探索刷新 Phase2): applyStageMazeSize()でステージ別に
  // window.MAZE_COLS/MAZE_ROWSを書き換えるようになったため、そのステージから離れた後も
  // 値が残り続け、次に入った(サイズ指定のない)ステージの床・ミニマップ・座標変換が
  // 前のステージのサイズのまま狂ってしまう問題があった。ステージ切り替えの起点である
  // ここで毎回既定値(9x9)へ戻し、サイズを変えたいステージだけが直後に
  // applyStageMazeSize()で上書きする、という一方向の流れに統一する。
  window.MAZE_COLS = MAZE_COLS;
  window.MAZE_ROWS = MAZE_ROWS;
  const scene = window.scene;

  mazeWallMeshes.forEach(m => { if (scene) scene.remove(m); disposeStageGeometry(m); });
  mazeWallMeshes   = [];
  mazeWallColliders = [];
  enemies.forEach(e => { if (e.mesh) { if (scene) scene.remove(e.mesh); disposeStageGeometry(e.mesh); } });
  enemies.length = 0;
  stageDecorations.forEach(d => { if (scene) scene.remove(d); disposeStageGeometry(d); });
  stageDecorations = [];
  torches.forEach(t => { if (scene) scene.remove(t); disposeStageGeometry(t); });
  torches = [];
  mazeWarpZones.forEach(z => { if (z.mesh) { if (scene) scene.remove(z.mesh); disposeStageGeometry(z.mesh); } });
  mazeWarpZones = [];
  currentMazeRooms = [];
  if (typeof window !== 'undefined') (window as any).currentMazeRooms = [];
  isCurrentVillage = false;
  if (typeof window !== 'undefined') (window as any).isCurrentVillage = false;
  chests.forEach(c => { if (c.mesh) { if (scene) scene.remove(c.mesh); disposeStageGeometry(c.mesh); } });
  chests = [];
  healSpots.forEach(s => { if (s.mesh) { if (scene) scene.remove(s.mesh); disposeStageGeometry(s.mesh); } });
  healSpots = [];
  mysteryElders.forEach(e => { if (e.mesh) { if (scene) scene.remove(e.mesh); disposeStageGeometry(e.mesh); } });
  mysteryElders = [];
  stageSecrets.forEach(s => { if (s.mesh) { if (scene) scene.remove(s.mesh); disposeStageGeometry(s.mesh); } });
  stageSecrets = [];
  corridorEntrances.forEach(c => { if (c.mesh) { if (scene) scene.remove(c.mesh); disposeStageGeometry(c.mesh); } });
  corridorEntrances = [];
  villagerNPCs.forEach(v => { if (v.mesh) { if (scene) scene.remove(v.mesh); disposeStageGeometry(v.mesh); } });
  const registry = (window as any).dialogueSpeakerRegistry;
  if (Array.isArray(registry)) {
    const live = new Set(villagerNPCs.map(v => v.mesh));
    (window as any).dialogueSpeakerRegistry = registry.filter((entry: any) => !live.has(entry.mesh));
  }
  villagerNPCs = [];
  bossGate = null;
  obstacles.length = 0;
  if (typeof resetVillageTown === 'function') resetVillageTown(); // 2026/10/01 追加: 村の刷新(village-town.ts)の状態・画面部品を片付ける
  if (typeof resetStageRandomEvents === 'function') resetStageRandomEvents(); // 2026/12/02 追加: ランダムイベントの状態・タイマーを初期化

  if (mazeFishingGate && mazeFishingGate.marker) { if (scene) scene.remove(mazeFishingGate.marker); disposeStageGeometry(mazeFishingGate.marker); }
  mazeFishingGate = null;
  mazeFishingState = 'idle';
  mazeFishingCastUntil = 0;

  if (typeof disposeFishingRing === 'function') {
    disposeFishingRing(); // 2026/11/26 修正: 制限時間タイマーごと片付ける(古いタイマーが次のゲージを巻き込まないように)
  } else if (typeof fishingRingCtrl !== 'undefined' && fishingRingCtrl) {
    fishingRingCtrl.destroy();
    fishingRingCtrl = null;
  }
  const m = document.getElementById('fishing-ring-modal');
  if (m) m.style.display = 'none';

  if (typeof window.shrineGates !== 'undefined') {
    window.shrineGates.forEach((g: any) => { if (g.mesh) { if (scene) scene.remove(g.mesh); disposeStageGeometry(g.mesh); } });
    window.shrineGates = [];
  }
  if (window.shrineHonden) {
    if (scene) scene.remove(window.shrineHonden);
    disposeStageGeometry(window.shrineHonden);
    window.shrineHonden = null;
  }
  if (typeof altarGates !== 'undefined') {
    altarGates.forEach((g: any) => { if (g.mesh) { if (scene) scene.remove(g.mesh); disposeStageGeometry(g.mesh); } });
    altarGates = [];
  }
  if (typeof stage11LightOfferings !== 'undefined') {
    stage11LightOfferings.forEach((o: any) => { if (o.mesh) { if (scene) scene.remove(o.mesh); disposeStageGeometry(o.mesh); } });
    stage11LightOfferings = [];
  }
  if (typeof switchButtons !== 'undefined') {
    switchButtons.forEach(b => { if (b.mesh) { if (scene) scene.remove(b.mesh); disposeStageGeometry(b.mesh); } });
    switchButtons = [];
  }
  if (typeof switchGates !== 'undefined') {
    switchGates.forEach(g => { if (g.handle) { if (scene) scene.remove(g.handle); disposeStageGeometry(g.handle); } });
    switchGates = [];
  }

  // 2026/09/18追加: ステージ6の干潮/満潮バッジ(#stage6-tide-badge)がstopStage6TideCycle()
  // を呼ぶ場所が無く、一度表示されると島マップ等に戻っても最後の表示("満潮"等)が
  // 残り続けてしまうバグがあったため、ステージ離脱の共通処理であるここで必ず片付ける。
  if (typeof window.stopStage6TideCycle === 'function') window.stopStage6TideCycle();
}

let stageSecretHintUntil: number       = 0;
let stageSecretInteractionUntil: number = 0;

function createHiddenSecretMarker(x: number, z: number): any {
  const group = new THREE.Group();

  const marker = new THREE.Mesh(
    new THREE.SphereGeometry(0.24, 10, 10),
    new THREE.MeshStandardMaterial({
      color: 0x86c67f, flatShading: true, roughness: 0.85,
      emissive: 0xffe27a, emissiveIntensity: 0.2,
    })
  );
  marker.position.y = 0.22;
  marker.castShadow = true;
  group.add(marker);

  const sparkle = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.09, 0),
    new THREE.MeshBasicMaterial({ color: 0xfff3b0, transparent: true, opacity: 0.85 })
  );
  sparkle.position.y = 0.72;
  group.add(sparkle);

  const glowLight = new THREE.PointLight(0xffe6a0, 0.55, 2.6);
  glowLight.position.y = 0.5;
  group.add(glowLight);

  group.position.set(x, 0, z);
  group.userData.sparkle  = sparkle;
  group.userData.marker   = marker;
  group.userData.glowLight = glowLight;
  group.userData.bobTime  = Math.random() * Math.PI * 2;
  return group;
}

function placeHiddenStageSecret(x: number, z: number, opts: Partial<MazeStageSecret> = {}): void {
  const mesh = createHiddenSecretMarker(x, z);
  mesh.userData.hidden = true;
  if (window.scene) window.scene.add(mesh);
  stageDecorations.push(mesh);
  stageSecrets.push(Object.assign({ x, z, mesh, resolved: false }, opts));
}

function revealStageSecret(secret: MazeStageSecret): void {
  secret.resolved = true;
  if (secret.mesh) {
    if (window.scene) window.scene.remove(secret.mesh);
    stageDecorations = stageDecorations.filter(d => d !== secret.mesh);
  }
  if (secret.kind === 'chest') {
    spawnChest(secret.x, secret.z, false, secret.id);
    if (typeof window.showToast === 'function') window.showToast(String(secret.message || 'ひみつの たからばこを みつけた！'));
  } else if (secret.kind === 'enemy') {
    spawnEnemy(secret.x, secret.z, secret.allowedIndices || [0, 2, 4, 5]);
    if (typeof window.showToast === 'function') window.showToast('どこからか かくれたモンスターが あらわれた！');
  }
}

function updateStageInteractables(dt: number = 0.016): void {
  if (currentMapMode !== 'stage' || !stageSecrets.length) return;

  for (const secret of stageSecrets) {
    if (secret.resolved || !secret.mesh || !secret.mesh.userData.sparkle) continue;
    const u = secret.mesh.userData;
    u.bobTime += dt;
    u.sparkle.position.y = 0.72 + Math.sin(u.bobTime * 1.8) * 0.08;
    u.sparkle.rotation.y += dt * 1.4;
    const pulse = 0.55 + Math.sin(u.bobTime * 2.2) * 0.35;
    if (u.glowLight) u.glowLight.intensity = 0.35 + pulse * 0.4;
    if (u.marker)    u.marker.material.emissiveIntensity = 0.12 + pulse * 0.18;
  }

  if (typeof window.dialogueOpen !== 'undefined' && window.dialogueOpen) return;
  // 2026/09/01 修正: 宝箱確認は汎用ConfirmDialogに移行したので window.confirmDialogOpen を見る。
  // 2026/09/03 修正: ゲート確認(ボスの間)も同じく汎用ConfirmDialogへ移行したため、
  // window.confirmDialogOpen 側のチェックだけで両方カバーされるようになった。
  if (typeof window.confirmDialogOpen !== 'undefined' && window.confirmDialogOpen) return;
  if (window.battleState) return;

  const player = window.player;
  const keys = window.keys || {};
  if (!player) return;

  for (const secret of stageSecrets) {
    if (secret.resolved) continue;
    const dist = Math.hypot(player.position.x - secret.x, player.position.z - secret.z);
    if (dist > 1.7) continue;
    if ((keys['z'] || keys['enter']) && performance.now() > stageSecretInteractionUntil) {
      stageSecretInteractionUntil = performance.now() + 900;
      revealStageSecret(secret);
      return;
    }
    if (performance.now() > stageSecretHintUntil) {
      stageSecretHintUntil = performance.now() + 2200;
      if (typeof window.showToast === 'function') window.showToast('Zをおして しらべる');
    }
  }
}

/** 迷路突入時、屋外の明るいフォグ/ライティングから暗い洞窟風の雰囲気に切り替える */
function setDungeonAtmosphere(): void {
  const scene = window.scene;
  const hemi = window.hemi;
  const sun = window.sun;
  if (scene && scene.fog) {
    scene.fog.color.setHex(0x140f18);
    scene.fog.near = 6;
    scene.fog.far  = 26;
    scene.background.setHex(0x140f18);
  }
  // 2026/09/08 修正: 「マップが暗すぎて見れない」との指摘を受け、雰囲気は保ちつつ
  // 視認性を確保する方向に引き上げ(hemi 0.35→0.55, sun 0.15→0.3)
  if (hemi) hemi.intensity = 0.69;
  if (sun) sun.intensity  = 0.35; // 旧: hemi 0.55 / sun 0.3
  // 2026/12/02 追加: 時間帯のライティングを重ねる
  if (typeof window.applyFieldMood === 'function') window.applyFieldMood(typeof currentStageNo === 'number' ? currentStageNo : 1);
}

/* ---------------------------------------------------------
   釣りゲート (2026/08/04 追加: ステージ6「魚介のしま」専用)
--------------------------------------------------------- */
interface MazeFishingGate {
  x: number;
  z: number;
  marker: any;
  wallHandles: MazeRemovableWallHandle[];
  resolved: boolean;
}

interface MazeFishingRod {
  waitMin: number;
  waitMax: number;
}

let mazeFishingGate: MazeFishingGate | null = null; // { x, z, marker, wallHandles, resolved }
let mazeFishingState: string = 'idle'; // idle / waiting / bite
let mazeFishingCooldownUntil: number = 0;
// キャストの放物線アニメーションが終わる時刻。これより前は updateMazeFishingGate が
// マーカーのY(上下動)を書かない(放物線側と競合させないため。詳細は下のbob処理の注記)
let mazeFishingCastUntil: number = 0;
let mazeFishingInteractKeyWasDown: boolean = false;
let mazeFishingHintUntil: number = 0;

function placeMazeFishingGate(spotX: number, spotZ: number, wallSpecs: { cx: number; cz: number; w: number; d: number }[]): void {
  const marker = (typeof window.buildFishingSpotMarker === 'function') ? window.buildFishingSpotMarker() : null;
  if (marker) {
    marker.position.set(spotX, 1.4, spotZ);
    if (window.scene) window.scene.add(marker);
    stageDecorations.push(marker);
  }
  const wallHandles = wallSpecs.map(w => addRemovableWallSegment(w.cx, w.cz, w.w, w.d));
  mazeFishingGate  = { x: spotX, z: spotZ, marker, wallHandles, resolved: false };
  mazeFishingState = 'idle';
}

function updateMazeFishingGate(): void {
  if (!mazeFishingGate || mazeFishingGate.resolved) return;
  // 2026/12/03 修正: キャスト中(放物線アニメーションの550ms)はマーカーのYを書かない。
  // animateFishingCastArc は rAF 経由で描画の後に走るため、以前はこの上下動が毎フレーム
  // 描画直前に勝ち、放物線の高さ(+0.9)が一度も画面に出ず、マーカーがプレイヤーの位置へ
  // 瞬間移動してから水平に滑って見えていた(釣り中の「画面が変」の一因)。
  if (mazeFishingGate.marker && performance.now() >= mazeFishingCastUntil) {
    mazeFishingGate.marker.position.y = 1.4 + Math.sin(performance.now() * 0.0014) * 0.08;
  }
  if (typeof window.dialogueOpen !== 'undefined' && window.dialogueOpen) return;
  // 2026/09/01 修正: 宝箱確認は汎用ConfirmDialogに移行したので window.confirmDialogOpen を見る。
  // 2026/09/03 修正: ゲート確認(ボスの間)も同じく汎用ConfirmDialogへ移行したため、
  // window.confirmDialogOpen 側のチェックだけで両方カバーされるようになった。
  if (typeof window.confirmDialogOpen !== 'undefined' && window.confirmDialogOpen) return;
  if (typeof window.fishingStartConfirmOpen !== 'undefined' && window.fishingStartConfirmOpen) return;
  if (window.battleState) return;

  const player = window.player;
  const keys = window.keys || {};
  if (!player) return;

  const dist = Math.hypot(player.position.x - mazeFishingGate.x, player.position.z - mazeFishingGate.z);
  const near = dist <= 1.9;
  const keyDown = !!(keys['z'] || keys['enter'] || keys[' ']);
  const justPressed = keyDown && !mazeFishingInteractKeyWasDown;
  mazeFishingInteractKeyWasDown = keyDown;

  if (near && mazeFishingState === 'idle' && performance.now() > mazeFishingHintUntil) {
    mazeFishingHintUntil = performance.now() + 2200;
    if (typeof window.fishingRodTier === 'undefined' || window.fishingRodTier <= 0) {
      if (typeof window.showToast === 'function') window.showToast('つりざおが無い…どうぐや(スイートポテト)で買ってこよう');
    } else if (typeof window.baitCount === 'undefined' || window.baitCount <= 0) {
      if (typeof window.showToast === 'function') window.showToast('えさが無い…どうぐやで買ってこよう');
    } else {
      if (typeof window.showToast === 'function') window.showToast('Zで つりを する(魚を釣らないと この先へ進めない)');
    }
  }

  if (mazeFishingState === 'bite') {
    if (justPressed && typeof fishingRingCtrl !== 'undefined' && fishingRingCtrl) fishingRingCtrl.press();
    return;
  }

  if (!near || !justPressed) return;

  if (mazeFishingState === 'idle') {
    if (performance.now() < mazeFishingCooldownUntil) return;
    requestStartMazeFishing();
  }
}

function requestStartMazeFishing(): void {
  if (mazeFishingState !== 'idle') return;
  if (typeof window.fishingRodTier === 'undefined' || window.fishingRodTier <= 0) {
    if (typeof window.showToast === 'function') window.showToast('つりざおを 持っていないよ。どうぐやの スイートポテトに 相談してみよう！');
    return;
  }
  if (typeof window.baitCount === 'undefined' || window.baitCount <= 0) {
    if (typeof window.showToast === 'function') window.showToast('えさが ない！どうぐやで えさを 買ってこよう！');
    return;
  }
  if (typeof window.showFishingStartConfirm !== 'function') { startMazeFishing(); return; }
  window.showFishingStartConfirm(startMazeFishing);
}

function startMazeFishing(): void {
  if (mazeFishingState !== 'idle') return;
  if (typeof window.fishingRodTier === 'undefined' || window.fishingRodTier <= 0) {
    if (typeof window.showToast === 'function') window.showToast('つりざおを 持っていないよ。どうぐやの スイートポテトに 相談してみよう！');
    return;
  }
  if (typeof window.baitCount === 'undefined' || window.baitCount <= 0) {
    if (typeof window.showToast === 'function') window.showToast('えさが ない！どうぐやで えさを 買ってこよう！');
    return;
  }
  if (typeof window.baitCount === 'number') window.baitCount--;
  if (typeof window.saveGame === 'function') window.saveGame(false);

  const rodTiers = window.FISHING_ROD_TIERS || [];
  const rodTierIdx = typeof window.fishingRodTier === 'number' ? window.fishingRodTier : 1;
  const rod = rodTiers[rodTierIdx] || { waitMin: 1200, waitMax: 3000 };
  mazeFishingState = 'waiting';
  if (typeof window.showToast === 'function') window.showToast('つりざおを なげた……');
  const player = window.player;
  if (mazeFishingGate && mazeFishingGate.marker && player && typeof window.animateFishingCastArc === 'function') {
    mazeFishingCastUntil = performance.now() + 550; // animateFishingCastArc の既定の長さ(550ms)と同じ
    window.animateFishingCastArc(mazeFishingGate.marker, player.position.x, player.position.z, mazeFishingGate.x, mazeFishingGate.z);
  }
  const waitMs = rod.waitMin + Math.random() * (rod.waitMax - rod.waitMin);
  const biteGeneration = (typeof mazeSceneGeneration === 'number') ? mazeSceneGeneration : null;
  setTimeout(() => triggerMazeFishingBite(rod, biteGeneration), waitMs);
}

function triggerMazeFishingBite(rod: MazeFishingRod, biteGeneration: number | null): void {
  if (mazeFishingState !== 'waiting') return;
  const sceneChanged = (biteGeneration !== null)
    && (typeof mazeSceneGeneration === 'number')
    && mazeSceneGeneration !== biteGeneration;
  if (sceneChanged) {
    mazeFishingState = 'idle';
    return;
  }
  if (typeof window.isFieldMenuOpen === 'function' && window.isFieldMenuOpen()) {
    setTimeout(() => triggerMazeFishingBite(rod, biteGeneration), 300);
    return;
  }
  mazeFishingState = 'bite';
  if (typeof window.openFishingRingUI === 'function') {
    window.openFishingRingUI(rod, (success: boolean) => landMazeFish(success));
  } else {
    if (typeof window.showToast === 'function') window.showToast('！！ なにか かかった！ Zで あわせろ！');
    landMazeFish(true);
  }
}

function landMazeFish(success: boolean): void {
  mazeFishingState = 'idle';
  mazeFishingCooldownUntil = performance.now() + 900;
  if (!success) {
    if (typeof window.showToast === 'function') window.showToast('……にげられた');
    return;
  }
  if (!mazeFishingGate) return;
  const gate = mazeFishingGate;
  gate.resolved = true;
  gate.wallHandles.forEach((h: MazeRemovableWallHandle) => removeRemovableWallSegment(h));
  if (gate.marker) {
    if (window.scene) window.scene.remove(gate.marker);
    stageDecorations = stageDecorations.filter(d => d !== gate.marker);
  }
  if (typeof window.fishCount !== 'undefined') { window.fishCount++; }
  if (typeof window.saveGame === 'function') window.saveGame(false);
  if (typeof window.showToast === 'function') window.showToast('魚が つれた！ 道が ひらけた！');
  if (typeof window.SFX !== 'undefined' && typeof window.SFX.levelUp === 'function') window.SFX.levelUp();
}

/** 森の中の雰囲気に切り替える (2026/07/25 追加: ステージ2「わがしのしま」用) */
function setForestAtmosphere(): void {
  const scene = window.scene;
  const hemi = window.hemi;
  const sun = window.sun;
  if (scene && scene.fog) {
    scene.fog.color.setHex(0x14260f);
    scene.fog.near = 7;
    scene.fog.far  = 24;
    scene.background.setHex(0x1c3016);
  }
  if (hemi) hemi.intensity = 0.69;
  if (sun) sun.intensity  = 0.35; // 旧: hemi 0.55 / sun 0.3
  // 2026/12/02 追加: 時間帯のライティングを重ねる
  if (typeof window.applyFieldMood === 'function') window.applyFieldMood(typeof currentStageNo === 'number' ? currentStageNo : 1);
}

/** 南国の明るい雰囲気に切り替える (2026/07/28 追加: ステージ3「フルーツパーラーのしま」用) */
function setBeachAtmosphere(): void {
  const scene = window.scene;
  const hemi = window.hemi;
  const sun = window.sun;
  if (scene && scene.fog) {
    scene.fog.color.setHex(0x8fd8e0);
    scene.fog.near = 9;
    scene.fog.far  = 30;
    scene.background.setHex(0x6cc7d8);
  }
  if (hemi) hemi.intensity = 0.78;
  if (sun) sun.intensity  = 0.46; // 旧: hemi 0.85 / sun 0.55
  // 2026/12/02 追加: 時間帯のライティングを重ねる
  if (typeof window.applyFieldMood === 'function') window.applyFieldMood(typeof currentStageNo === 'number' ? currentStageNo : 1);
}

/** 荒波の海の雰囲気に切り替える (2026/07/28 追加: ステージ4「カニ軍団のしま」用) */
function setSeaAtmosphere(): void {
  const scene = window.scene;
  const hemi = window.hemi;
  const sun = window.sun;
  if (scene && scene.fog) {
    scene.fog.color.setHex(0x1c4a5e);
    scene.fog.near = 8;
    scene.fog.far  = 27;
    scene.background.setHex(0x143848);
  }
  if (hemi) hemi.intensity = 0.74;
  if (sun) sun.intensity  = 0.4; // 旧: hemi 0.6 / sun 0.35
  // 2026/12/02 追加: 時間帯のライティングを重ねる
  if (typeof window.applyFieldMood === 'function') window.applyFieldMood(typeof currentStageNo === 'number' ? currentStageNo : 1);
}

/** ステージ4用: 地面をゆらゆら揺れる海面風に見せるための小さな変形を与える */
function updateSeaStageFloor(): void {
  if (currentStageNo !== 4 || !mazeFloorMesh) return;
  const t = performance.now() * 0.001;
  mazeFloorMesh.position.y = 0.01 + Math.sin(t * 1.7) * 0.008;
  mazeFloorMesh.rotation.z = Math.sin(t * 0.8) * 0.012;
  if (mazeFloorMesh.material && mazeFloorMesh.material.map) {
    mazeFloorMesh.material.map.offset.x = (t * 0.03) % 1;
  }
}

/** 幻想的な修行の場の雰囲気に切り替える (2026/07/28 追加: ステージ5「海の精霊の修行の場」用) */
function setSpiritAtmosphere(): void {
  const scene = window.scene;
  const hemi = window.hemi;
  const sun = window.sun;
  // 2026/09/28 修正: 「ステージがまぶしい」報告を受けて調整。空・霧・環境光強度が揃って
  // ほぼ白に近い色/最大値になっており、幻想的というより単に画面が白飛びして見えていた。
  // 色味(氷/水の精霊らしい水色)は保ったまま、白すぎない濃さに寄せてある。
  if (scene && scene.fog) {
    scene.fog.color.setHex(0xb8dde6);
    scene.fog.near = 7;
    scene.fog.far  = 24;
    scene.background.setHex(0x9ecbdc);
  }
  if (hemi) hemi.intensity = 0.78;
  if (sun) sun.intensity  = 0.46; // 旧: hemi 0.7 / sun 0.45
  // 2026/12/02 追加: 時間帯のライティングを重ねる
  if (typeof window.applyFieldMood === 'function') window.applyFieldMood(typeof currentStageNo === 'number' ? currentStageNo : 1);
}

/**
 * プレイヤー/パーティの足元にイカダを表示するかどうかを切り替える (2026/07/28 追加)
 */
function setRaftVisual(enabled: boolean): void {
  const fieldPartyModels: any[] = window.fieldPartyModels || [];
  const targets = [window.player, ...fieldPartyModels];
  targets.forEach(m => {
    if (!m) return;
    if (enabled) {
      if (m.userData.raftMesh) return;
      const raft = (typeof window.buildRaft === 'function') ? window.buildRaft() : new THREE.Group();
      raft.position.y = -0.05;
      m.add(raft);
      m.userData.raftMesh = raft;
    } else if (m.userData.raftMesh) {
      m.remove(m.userData.raftMesh);
      m.userData.raftMesh = null;
    }
  });
}

/* =========================================================
   学びの回廊 入口用の鳥居モデル・神社アリーナ
========================================================= */
function buildShrineTorii(accentColor: number = 0xc0392b): any {
  const group = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.9, flatShading: true });
  const darkWood = new THREE.MeshStandardMaterial({ color: 0x3d1c04, roughness: 0.9, flatShading: true });

  [-1.8, 1.8].forEach(x => {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 4.5, 8), woodMat);
    pillar.position.set(x, 2.25, 0);
    pillar.castShadow = true;
    group.add(pillar);
  });
  const kasagi = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.35, 0.4), darkWood);
  kasagi.position.set(0, 4.5, 0);
  kasagi.castShadow = true;
  group.add(kasagi);
  const shimaki = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.25, 0.35), woodMat);
  shimaki.position.set(0, 4.2, 0);
  shimaki.castShadow = true;
  group.add(shimaki);
  const nuki = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.2, 0.15), woodMat);
  nuki.position.set(0, 3.2, 0);
  nuki.castShadow = true;
  group.add(nuki);

  return group;
}

function buildShrineHonden(): any {
  const group = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x3d1c04, roughness: 0.9 });
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x8b7355, roughness: 0.9 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x1a251a, roughness: 0.9 });
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x8b0000, roughness: 0.5 });

  const base = new THREE.Mesh(new THREE.BoxGeometry(6, 0.5, 5), baseMat);
  base.position.set(0, 0.25, 0);
  base.castShadow = true; base.receiveShadow = true;
  group.add(base);

  const body = new THREE.Mesh(new THREE.BoxGeometry(5, 3, 4), wallMat);
  body.position.set(0, 2, 0);
  body.castShadow = true; body.receiveShadow = true;
  group.add(body);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(4.5, 2, 4), roofMat);
  roof.rotation.y = Math.PI / 4;
  roof.position.set(0, 4.5, 0);
  roof.castShadow = true;
  group.add(roof);

  const door = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.2, 0.2), doorMat);
  door.position.set(0, 1.6, 2.0);
  group.add(door);
  group.userData.door = door;

  return group;
}

function setShrineAtmosphere(): void {
  const scene = window.scene;
  const hemi = window.hemi;
  const sun = window.sun;
  if (scene) {
    scene.background.setHex(0x1c1930);
    if (scene.fog) {
      scene.fog.color.setHex(0x1c1930);
      scene.fog.near = 6;
      scene.fog.far  = 22;
    }
  }
  if (typeof wallMat !== 'undefined')      wallMat.color.setHex(0x2b2b3d);
  if (typeof mazeFloorMat !== 'undefined') mazeFloorMat.color.setHex(0x1e1e2a);
  if (hemi) hemi.intensity = 0.64;
  if (sun) sun.intensity = 0.37; // 旧: hemi 0.5 / sun 0.32
}

let shrineGates: any[] = [];
let shrineGateWasNear: boolean = false;

function setupShrineArena(stageNo: number): void {
  currentMapMode = 'corridor';
  shrineGateWasNear = false;
  const bgmPaths = window.BGM_PATHS || {};
  const getBoss = (typeof window.getBossBgm === 'function') ? window.getBossBgm(stageNo) : bgmPaths.boss1;
  if (typeof window.playBgm === 'function') window.playBgm(bgmPaths.shrine || bgmPaths.boss2 || getBoss);
  clearStageObjects();
  setupMazeFloor();
  setShrineAtmosphere();

  if (typeof minimapWrapEl !== 'undefined' && minimapWrapEl) minimapWrapEl.style.display = 'none';

  const pathLen = 30;
  const wallThick = typeof window.WALL_THICKNESS === 'number' ? window.WALL_THICKNESS : 0.5;
  addWallSegment( 4, 0, wallThick, pathLen);
  addWallSegment(-4, 0, wallThick, pathLen);
  addWallSegment(0, -pathLen / 2, 8, wallThick);
  addWallSegment(0,  pathLen / 2, 8, wallThick);

  for (let z = 10; z >= -10; z -= 5) {
    spawnTorch( 3, z);
    spawnTorch(-3, z);
  }

  const honden = buildShrineHonden();
  honden.position.set(0, 0, -11);
  if (window.scene) window.scene.add(honden);
  stageDecorations.push(honden);
  window.shrineHonden = honden;

  const gateZPositions = [6, 0, -6];
  shrineGates = [];
  gateZPositions.forEach((z, i) => {
    const torii = buildShrineTorii(0xe74c3c);
    torii.position.set(0, 0, z);
    if (window.scene) window.scene.add(torii);
    stageDecorations.push(torii);
    shrineGates.push({ mesh: torii, z, questionIdx: i, answered: false });
  });

  const player = window.player;
  if (player) {
    player.position.set(0, 0, 13);
    player.rotation.y = Math.PI;
  }
  const fieldPartyModels: any[] = window.fieldPartyModels || [];
  fieldPartyModels.forEach((m, i) => m.position.set(0, 0, 13 + 1.2 * (i + 1)));

  if (typeof window.initShrineQuizzes === 'function') {
    window.initShrineQuizzes(stageNo);
  }
}
window.setupShrineArena = setupShrineArena;

function shineShrineHonden(): void {
  if (!window.shrineHonden) return;
  const door = window.shrineHonden.userData.door;
  if (door) {
    door.material.emissive.setHex(0xffaa00);
    door.material.emissiveIntensity = 0.8;
  }
  const light = new THREE.PointLight(0xffaa00, 1.5, 10);
  light.position.set(0, 2, 3);
  window.shrineHonden.add(light);
}
window.shineShrineHonden = shineShrineHonden;

function updateShrineGateProximity(): void {
  if (currentMapMode !== 'corridor' || !shrineGates || shrineGates.length === 0) return;
  if (typeof window.dialogueOpen !== 'undefined' && window.dialogueOpen) return;

  const gate = shrineGates
    .filter(g => !g.answered)
    .sort((a, b) => a.questionIdx - b.questionIdx)[0];

  if (!gate) {
    shrineGateWasNear = false;
    return;
  }

  const player = window.player;
  if (!player) return;

  const dist = Math.abs(player.position.z - gate.z);
  const inRange = dist < 2.0 && Math.abs(player.position.x) < 3.0;
  if (inRange && !shrineGateWasNear && typeof window.openShrineQuiz === 'function') {
    window.openShrineQuiz(gate.questionIdx);
  }
  shrineGateWasNear = inRange;
}

function reloadCurrentStage(stageNo: number): void {
  currentMapMode = 'stage';
  clearStageObjects();

  const floorFn = window['setupStage' + stageNo + 'Floor1'];
  const setupFn = (typeof floorFn === 'function') ? floorFn : window['setupStage' + stageNo];
  if (typeof setupFn === 'function') {
    setupFn();
  } else {
    console.warn('[reloadCurrentStage] setupStage' + stageNo + '(Floor1) が見つかりません。フィールドの雰囲気だけ復元します。');
    if (typeof window.resetFieldAtmosphere === 'function') window.resetFieldAtmosphere();
  }
}
window.reloadCurrentStage = reloadCurrentStage;

/* ---------------------------------------------------------
   ふしぎな渦 (ランダムワープポータル) — 2026/09/08 追加
   「マップでランダムな位置にワープする機能」の要望と、マップのマンネリ化
   対策(docs/dungeon-exploration-spec.md Phase3の地形ギミック)を兼ねる。
   Phase1で導入した「ルーム(部屋)」が2つ以上あるマップにだけ、確率で
   1箇所出現する。踏むと別の部屋へランダムに飛ばされる — 探索の近道にも
   なるし、思わぬ場所に飛ばされる一発ギミックとしても機能する。
--------------------------------------------------------- */
interface MazeWarpZone {
  x: number;
  z: number;
  r: number;
  mesh: any;
}

let mazeWarpZones: MazeWarpZone[] = [];
let mazeWarpSpawnedForGeneration: number = -1;
let mazeWarpCooldownUntil: number = 0;

/** 渦の見た目(2重リング+発光コア)を生成する */
function buildWarpPortal(): any {
  const g = new THREE.Group();

  const ringMat = new THREE.MeshBasicMaterial({ color: 0x9a5fff, transparent: true, opacity: 0.85 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.09, 12, 28), ringMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.5;
  g.add(ring);

  const ring2Mat = new THREE.MeshBasicMaterial({ color: 0x5fe8ff, transparent: true, opacity: 0.6 });
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.05, 10, 24), ring2Mat);
  ring2.rotation.x = Math.PI / 2;
  ring2.position.y = 0.5;
  g.add(ring2);

  const coreMat = new THREE.MeshBasicMaterial({ color: 0xf0e6ff });
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 10), coreMat);
  core.position.y = 0.5;
  g.add(core);

  g.userData.ring  = ring;
  g.userData.ring2 = ring2;
  g.userData.phase = Math.random() * Math.PI * 2;
  return g;
}

/**
 * 2026/11/11 追加: その座標が「迷路グリッドの内側」か。ふしぎな渦は迷路グリッド(部屋の座標)の世界でしか
 * 成り立たないので、村・入口・回廊など「グリッド外の小さな場所」にいる時は発動させない/行き先にしない。
 */
function isInsideMazeGrid(x: number, z: number, margin: number = 1.5): boolean {
  const minX = cellToWorldX(0) - margin, maxX = cellToWorldX(MAZE_COLS - 1) + margin;
  const minZ = cellToWorldZ(0) - margin, maxZ = cellToWorldZ(MAZE_ROWS - 1) + margin;
  return x >= minX && x <= maxX && z >= minZ && z <= maxZ;
}

/** 2026/11/11 追加: ゲート(ボスの間・階段)や回廊の入口に近い座標か。渦の設置/着地の候補から外す。 */
function isNearWarpKeepout(x: number, z: number, r: number = 3.0): boolean {
  if (bossGate && bossGate.x !== null && bossGate.z !== null && Math.hypot(x - bossGate.x, z - bossGate.z) < r) return true;
  return corridorEntrances.some(c => c.mesh && Math.hypot(x - c.mesh.position.x, z - c.mesh.position.z) < r);
}

/**
 * 現在のマップ(部屋が2つ以上あるルーム&コリドー型マップ限定)に、確率で
 * 渦を1箇所だけ出現させる。mazeSceneGeneration(部屋/ステージ切替のたびに
 * clearStageObjects()側でインクリメントされるカウンタ)を見て、同じ生成に
 * つき1回だけ判定するようにしている。
 */
function trySpawnMazeWarpPortal(): void {
  if (mazeWarpSpawnedForGeneration === mazeSceneGeneration) return;
  mazeWarpSpawnedForGeneration = mazeSceneGeneration;

  if (currentMapMode !== 'stage' || isCurrentVillage) return;
  if (!currentMazeRooms || currentMazeRooms.length < 2) return; // 行き先が無いと意味が無い
  if (Math.random() > 0.5) return; // 出現率50%。毎回あると「時々」感が薄れる

  // 2026/09/08 修正: 「部屋0番を避ける」は配列の並び順(生成された順)が
  // スタート地点からの近さと無関係だったため、実際には意図通りに機能していなかった。
  // (0,0)セルから最も近い部屋を計算して、それだけを避けるようにした。
  let nearestStartRoom = currentMazeRooms[0]!;
  let nearestStartDist = Infinity;
  currentMazeRooms.forEach(rm => {
    const d = Math.hypot(rm.centerC - 0, rm.centerR - 0);
    if (d < nearestStartDist) { nearestStartDist = d; nearestStartRoom = rm; }
  });
  // 2026/11/11 変更: スタート地点の部屋・ゲート/回廊入口の近くの部屋は避ける。候補が無ければ渦は出さない
  // (以前は候補が無いと currentMazeRooms[0] に無条件で置いていた)。
  const pool = currentMazeRooms.filter(rm => rm !== nearestStartRoom
    && !isNearWarpKeepout(cellToWorldX(rm.centerC), cellToWorldZ(rm.centerR)));
  if (!pool.length) return;
  const room = pool[Math.floor(Math.random() * pool.length)]!;
  const wx = cellToWorldX(room.centerC);
  const wz = cellToWorldZ(room.centerR);

  const portal = buildWarpPortal();
  portal.position.set(wx, 0, wz);
  if (window.scene) window.scene.add(portal);
  stageDecorations.push(portal);
  mazeWarpZones.push({ x: wx, z: wz, r: 1.1, mesh: portal });
}

/** 渦に踏み込んだプレイヤーを、他の部屋のどこかへランダムに送る */
function triggerMazeWarp(fromZone: MazeWarpZone): void {
  if (isCurrentVillage) return;
  if (!currentMazeRooms || currentMazeRooms.length < 2) return;
  const player = window.player;
  if (!player) return;
  // 2026/11/11 追加: 迷路グリッドの外(村・入口の小部屋など)にいる時は飛ばさない
  if (currentMapMode !== 'stage' || !isInsideMazeGrid(player.position.x, player.position.z)) return;

  // 自分が今いる部屋以外を優先して行き先にする(同じ場所に戻ってきても驚きが無いため)。
  // 2026/11/11 追加: ゲート/回廊入口の近くの部屋は行き先にしない(着地した瞬間に確認ダイアログが出る事故を防ぐ)。
  const candidates = currentMazeRooms.filter(rm => {
    const wx = cellToWorldX(rm.centerC), wz = cellToWorldZ(rm.centerR);
    return Math.hypot(wx - fromZone.x, wz - fromZone.z) > 1.0 && !isNearWarpKeepout(wx, wz);
  });
  if (!candidates.length) return; // 安全な行き先が無ければ飛ばない(以前は全部屋から選んでいた)
  const pool = candidates;
  const dest = pool[Math.floor(Math.random() * pool.length)]!;
  let dx = cellToWorldX(dest.centerC);
  let dz = cellToWorldZ(dest.centerR);

  // 安全着地チェック: もし部屋の中心が壁や障害物に重なっている場合、安全な空き座標を探す
  if (typeof collidesWithWalls === 'function' && collidesWithWalls(dx, dz, 0.45)) {
    let foundSafe = false;
    const offsets = [
      [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6],
      [1.0, 0], [-1.0, 0], [0, 1.0], [0, -1.0]
    ];
    for (const [ox = 0, oz = 0] of offsets) {
      if (!collidesWithWalls(dx + ox, dz + oz, 0.45)) {
        dx += ox;
        dz += oz;
        foundSafe = true;
        break;
      }
    }
    if (!foundSafe) return; // 壁内などへの不正ワープを防ぎ、プレイヤーが詰むのを防ぐ
  }
  if (!isInsideMazeGrid(dx, dz)) return; // 2026/11/11 追加: 最終的な着地点がグリッドの外なら中止

  mazeWarpCooldownUntil = performance.now() + 1200;
  if (typeof window.showToast === 'function') window.showToast('ふしぎな渦に すいこまれた……！');
  if (typeof SFX !== 'undefined' && SFX.warp) SFX.warp();
  player.position.set(dx, 0, dz);
  if (typeof fieldPartyModels !== 'undefined' && fieldPartyModels) {
    fieldPartyModels.forEach((m: any, i: number) => {
      m.position.set(dx + (Math.random() - 0.5) * 0.8, 0, dz + 1.0 + i * 0.6);
    });
  }
}

/** 渦のアニメーション更新+プレイヤーとの接触判定(毎フレーム呼び出す) */
function updateMazeWarpZones(dt: number = 0.016): void {
  if (currentMapMode !== 'stage' || isCurrentVillage) {
    if (mazeWarpZones.length) {
      mazeWarpZones.forEach(z => { if (z.mesh && window.scene) window.scene.remove(z.mesh); });
      mazeWarpZones = [];
    }
    return;
  }
  trySpawnMazeWarpPortal();
  if (!mazeWarpZones.length) return;

  const t0 = performance.now() / 1000;
  mazeWarpZones.forEach(z => {
    if (!z.mesh) return;
    z.mesh.rotation.y += dt * 1.4;
    const pulse = 1 + Math.sin(t0 * 3 + z.mesh.userData.phase) * 0.12;
    if (z.mesh.userData.ring) z.mesh.userData.ring.scale.set(pulse, pulse, 1);
    if (z.mesh.userData.ring2) z.mesh.userData.ring2.scale.set(pulse, pulse, 1);
  });

  if (currentMapMode !== 'stage') return;
  if (typeof dialogueOpen !== 'undefined' && dialogueOpen) return;
  if (typeof window.confirmDialogOpen !== 'undefined' && window.confirmDialogOpen) return;
  if (battleState) return;
  if (performance.now() < mazeWarpCooldownUntil) return;

  const player = window.player;
  if (!player) return;
  if (!isInsideMazeGrid(player.position.x, player.position.z)) return; // 2026/11/11 追加

  for (const zone of mazeWarpZones) {
    const dist = Math.hypot(player.position.x - zone.x, player.position.z - zone.z);
    if (dist < zone.r) {
      triggerMazeWarp(zone);
      return;
    }
  }
}
window.updateMazeWarpZones = updateMazeWarpZones;
