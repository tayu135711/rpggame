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
  const wallThick = typeof window.WALL_THICKNESS === 'number' ? window.WALL_THICKNESS : 0.5;
  const edgeOffset = cellConst * 0.32;
  // 2026/12/11 修正(配置重なり): 飾りの占有範囲(フットプリント)が壁面や
  // 隣セルの配置物へはみ出さないよう、実寸を測って寄せ量を制限する。
  // 従来は一律 CELL*0.32 寄せていたため、岩の集まり(半径約1.06)などが
  // 壁へ最大0.4ほどめり込んでいた(実測: ステージ7・2階の岩)。
  const wallFaceDist = cellConst / 2 - wallThick / 2; // セル中心から壁の内面まで
  const ledger: any = (typeof currentPlacementLedger !== 'undefined') ? currentPlacementLedger : null;
  if (ledger && !Array.isArray(ledger.__decorFootprints)) ledger.__decorFootprints = [];
  const footprints: Array<{ x: number; z: number; r: number }> = ledger ? ledger.__decorFootprints : [];
  const measureRadius = (obj: any): number => {
    try {
      const b = new THREE.Box3().setFromObject(obj);
      const rx = (b.max.x - b.min.x) / 2;
      const rz = (b.max.z - b.min.z) / 2;
      const rad = Math.max(rx, rz);
      return Number.isFinite(rad) && rad > 0 ? rad : 0.6;
    } catch (e) { return 0.6; }
  };
  // 隣セルの確保済み配置物(門・宝箱・敵の家など)との交差判定用の半径
  const claimRadius = (owner: string | null): number => {
    if (owner === 'goal') return 1.7;
    if (owner === 'chest' || owner === 'chest-fixed' || owner === 'chest-night') return 0.8;
    if (owner === 'enemy' || owner === 'enemy-tutorial') return 1.0;
    if (owner === 'heal') return 1.3;
    if (owner === 'surprise') return 1.2;
    return 1.0;
  };

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (exclude.has(`${r},${c}`)) continue;
      // 2026/12/09 追加(Phase 0): 配置台帳で確保済みのセルには飾りを置かない
      if (ledger && ledger.isClaimed(r, c)) continue;
      const cell = grid[r]![c]!;
      const closedDirs: { dx: number; dz: number }[] = [];
      if (cell.walls.N) closedDirs.push({ dx: 0, dz: -1 });
      if (cell.walls.S) closedDirs.push({ dx: 0, dz:  1 });
      if (cell.walls.E) closedDirs.push({ dx:  1, dz: 0 });
      if (cell.walls.W) closedDirs.push({ dx: -1, dz: 0 });
      if (!closedDirs.length) continue;
      if (Math.random() > density) continue;

      const obj  = buildFn();
      obj.userData = obj.userData || {};
      obj.userData.mazePropObstacleCandidate = true;
      const s    = minS + Math.random() * (maxS - minS);
      obj.scale.set(s, s, s);
      obj.rotation.y = Math.random() * Math.PI * 2;
      const radius = measureRadius(obj);
      // 壁面へめり込まない寄せ量。半径が壁面までの距離を超える飾りは置かない
      const maxOffset = wallFaceDist - radius - 0.04;
      if (maxOffset < 0) continue;
      const offset = Math.min(edgeOffset, maxOffset);
      const cx = cellToWorldX(c), cz = cellToWorldZ(r);
      // 寄せる向きを順に試し、占有範囲が交差しない向きを選ぶ
      const startIdx = Math.floor(Math.random() * closedDirs.length);
      let placed: { x: number; z: number } | null = null;
      for (let i = 0; i < closedDirs.length && !placed; i++) {
        const dir = closedDirs[(startIdx + i) % closedDirs.length]!;
        const px = cx + dir.dx * offset;
        const pz = cz + dir.dz * offset;
        let ok = true;
        for (const fp of footprints) {
          if (Math.hypot(fp.x - px, fp.z - pz) < fp.r + radius + 0.05) { ok = false; break; }
        }
        if (ok && ledger) {
          for (let dr = -1; dr <= 1 && ok; dr++) {
            for (let dc = -1; dc <= 1 && ok; dc++) {
              if (dr === 0 && dc === 0) continue;
              const nr = r + dr, nc = c + dc;
              if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
              const owner = ledger.ownerAt(nr, nc);
              if (!owner || owner === 'decor' || owner === 'reserved') continue;
              const nx = cellToWorldX(nc), nz = cellToWorldZ(nr);
              if (Math.hypot(nx - px, nz - pz) < claimRadius(owner) + radius + 0.05) ok = false;
            }
          }
        }
        if (ok) placed = { x: px, z: pz };
      }
      if (!placed) continue;
      obj.position.set(placed.x, 0, placed.z);
      if (window.scene) window.scene.add(obj);
      stageDecorations.push(obj);
      footprints.push({ x: placed.x, z: placed.z, r: radius });
      // 2026/12/09 追加(Phase 0): 飾りを置いたセルを台帳に記録し、岩・松明と重ならないようにする
      if (ledger) ledger.claim(r, c, 'decor');
    }
  }
}

/**
 * 飾りのずらし量を、占有範囲(半径 radius)が壁面とセル境界を越えない範囲へ
 * 制限する (2026/12/11 追加・配置重なり修正)。ステージ個別の飾りループ
 * (岩・松明・ヤシなど)が使う。乱数の消費順は従来の
 * (Math.random() - 0.5) * spread と同じ1回分。
 */
function decorJitterAxis(grid: MazeCell[][], r: number, c: number, axis: 'x' | 'z', spread: number, radius: number): number {
  const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;
  const wallThick = typeof window.WALL_THICKNESS === 'number' ? window.WALL_THICKNESS : 0.5;
  let off = (Math.random() - 0.5) * spread;
  const cell = grid[r]?.[c];
  const wallFace = cellConst / 2 - wallThick / 2 - radius - 0.04;
  const cellFace = cellConst / 2 - radius - 0.04;
  if (axis === 'x') {
    if (off > 0) off = Math.min(off, cell && cell.walls.E ? wallFace : cellFace);
    else if (off < 0) off = Math.max(off, -(cell && cell.walls.W ? wallFace : cellFace));
  } else {
    if (off > 0) off = Math.min(off, cell && cell.walls.S ? wallFace : cellFace);
    else if (off < 0) off = Math.max(off, -(cell && cell.walls.N ? wallFace : cellFace));
  }
  return off;
}
if (typeof window !== 'undefined') (window as any).decorJitterAxis = decorJitterAxis;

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
/**
 * 迷路の壁を考慮した最短経路(BFS)。開始マスから目標マスまでの
 * マス列(開始マスを含まない)を返す。届かない場合は空配列。
 * 追跡イベント(2026/12/08 追加)の敵が迷路を抜けて追ってくるために使う。
 */
/**
 * 壁辺でも、その辺に壁コライダーが無ければ通れる扱いにする(2026/12/09 追加)。
 * 扉(スイッチ扉・栄養の扉・橋ゲート等)は開くとコライダーが外れるため、
 * 開いた扉を通る経路が引けるようになる。グリッドの壁フラグだけを見ると
 * 開いた扉の向こうへ入った敵が帰巣経路を引けず、壁へ押し続け続けてしまう。
 * コライダーが取得できない環境(テスト等)では従来どおり壁として扱う。
 */
function mazeDoorEdgePassable(r: number, c: number, d: MazeDirection): boolean {
  if (typeof collidesWithWalls !== 'function') return false;
  if (typeof cellToWorldX !== 'function' || typeof cellToWorldZ !== 'function') return false;
  const cellSize = typeof CELL === 'number' ? CELL : 4;
  const mx = cellToWorldX(c) + d.dc * cellSize / 2;
  const mz = cellToWorldZ(r) + d.dr * cellSize / 2;
  return !collidesWithWalls(mx, mz, 0.2);
}

function mazeFindPath(grid: MazeCell[][] | null, sr: number, sc: number, tr: number, tc: number): Array<{ r: number; c: number }> {
  if (!grid || !grid[sr] || !grid[sr][sc] || !grid[tr] || !grid[tr][tc]) return [];
  if (sr === tr && sc === tc) return [];
  const rows = grid.length;
  const cols = grid[0] ? grid[0].length : 0;
  const prev = new Map<string, string>();
  const seen = new Set<string>([`${sr},${sc}`]);
  const queue: Array<{ r: number; c: number }> = [{ r: sr, c: sc }];
  const dirs: MazeDirection[] = [
    { name: 'N', dr: -1, dc: 0, opp: 'S' },
    { name: 'S', dr: 1, dc: 0, opp: 'N' },
    { name: 'E', dr: 0, dc: 1, opp: 'W' },
    { name: 'W', dr: 0, dc: -1, opp: 'E' },
  ];
  while (queue.length) {
    const cur = queue.shift()!;
    if (cur.r === tr && cur.c === tc) break;
    const cell = grid[cur.r]![cur.c]!;
    for (const d of dirs) {
      if (cell.walls[d.name] && !(typeof mazeDoorEdgePassable === 'function' && mazeDoorEdgePassable(cur.r, cur.c, d))) continue;
      const nr = cur.r + d.dr;
      const nc = cur.c + d.dc;
      if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
      const key = `${nr},${nc}`;
      if (seen.has(key)) continue;
      seen.add(key);
      prev.set(key, `${cur.r},${cur.c}`);
      queue.push({ r: nr, c: nc });
    }
  }
  if (!seen.has(`${tr},${tc}`)) return [];
  const path: Array<{ r: number; c: number }> = [];
  let key = `${tr},${tc}`;
  while (key !== `${sr},${sc}`) {
    const [r, c] = key.split(',').map(Number);
    path.unshift({ r: r!, c: c! });
    key = prev.get(key)!;
  }
  return path;
}
window.mazeFindPath = mazeFindPath;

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
   配置台帳 (Placement Ledger) (2026/12/09 追加: 迷宮再設計 Phase 0)
   迷路内の全配置(敵・宝箱・ギミック・トレーナー・隠し・NPC・飾り)を
   1つの台帳で管理し、同じセルへの重なりと壁際へのめり込みをなくす。
   台帳はセルごとに「使用者」「入口からのBFS距離」「本線(入口→ゴール
   の最短路)からの外れ具合」を持ち、距離帯(入口→ゴールを0〜100%)と
   最小分離を指定してセルを確保できる。
   優先順位: 階段/ボス門 > ギミック必須物 > トレーナー/衛兵 > 宝箱 >
             隠し > NPC会話・回廊入口 > 敵 > 飾り・松明・岩
   createPlacementLedger は外部ヘルパーに依存しない自己完結関数
   (test/test_maze_placement.js が実コードを抽出して検証するため)。
--------------------------------------------------------- */
interface PlacementPickCriteria {
  bandMin?: number;        // 入口→ゴールの距離帯の下限(0〜1)
  bandMax?: number;        // 入口→ゴールの距離帯の上限(0〜1)
  minOffPath?: number;     // 本線から最低これだけ外れる
  maxOffPath?: number;     // 本線からこれ以上外れない
  minSeparation?: number;  // 重要物の確保セルとの最小チェビシェフ距離
  deadEndOnly?: boolean;   // 行き止まりだけ
  preferDeadEnd?: boolean; // 行き止まりを優先(無ければ通常セル)
  hidden?: boolean;        // 本線セルから直接見えない場所だけ
  minDistFromStart?: number;
  maxDistFromStart?: number;
}

interface PlacementClaim {
  r: number;
  c: number;
  owner: string;
  priority: number;
}

interface PlacementLedger {
  cols: number;
  rows: number;
  goalR: number;
  goalC: number;
  goalDist: number;
  dist: number[][];
  offPath: number[][];
  mainPath: Set<string>;
  claims: Map<string, PlacementClaim>;
  conflicts: string[];
  walkable: (r: number, c: number) => boolean;
  isDeadEnd: (r: number, c: number) => boolean;
  ratio: (r: number, c: number) => number;
  visibleFromMainPath: (r: number, c: number) => boolean;
  isClaimed: (r: number, c: number) => boolean;
  ownerAt: (r: number, c: number) => string | null;
  claim: (r: number, c: number, owner: string) => boolean;
  claimFixed: (r: number, c: number, owner: string) => boolean;
  blockCell: (r: number, c: number, owner: string) => boolean;
  pick: (owner: string, criteria?: PlacementPickCriteria) => { r: number; c: number } | null;
  pickNear: (owner: string, centerR: number, centerC: number) => { r: number; c: number } | null;
  claimsList: () => PlacementClaim[];
  validate: () => string[];
}

function createPlacementLedger(
  grid: MazeCell[][],
  cols: number,
  rows: number,
  goalR: number,
  goalC: number,
  opts: { startR?: number; startC?: number; blockedKeys?: Set<string> | string[]; rng?: () => number } = {}
): PlacementLedger {
  const startR = typeof opts.startR === 'number' ? opts.startR : 0;
  const startC = typeof opts.startC === 'number' ? opts.startC : 0;
  const rng = typeof opts.rng === 'function' ? opts.rng : Math.random;
  const blocked = new Set<string>(opts.blockedKeys ? [...opts.blockedKeys] : []);
  const keyOf = (r: number, c: number): string => `${r},${c}`;
  const inBounds = (r: number, c: number): boolean => r >= 0 && r < rows && c >= 0 && c < cols;
  const cellAt = (r: number, c: number): MazeCell | null => {
    if (!inBounds(r, c)) return null;
    const row = grid[r];
    return row && row[c] ? row[c]! : null;
  };
  const hasOpening = (r: number, c: number): boolean => {
    const cell = cellAt(r, c);
    if (!cell || !cell.walls) return false;
    return !cell.walls.N || !cell.walls.S || !cell.walls.E || !cell.walls.W;
  };
  const openNeighbors = (r: number, c: number): Array<{ r: number; c: number }> => {
    const cell = cellAt(r, c);
    const out: Array<{ r: number; c: number }> = [];
    if (!cell || !cell.walls) return out;
    if (!cell.walls.N && inBounds(r - 1, c)) out.push({ r: r - 1, c });
    if (!cell.walls.S && inBounds(r + 1, c)) out.push({ r: r + 1, c });
    if (!cell.walls.E && inBounds(r, c + 1)) out.push({ r, c: c + 1 });
    if (!cell.walls.W && inBounds(r, c - 1)) out.push({ r, c: c - 1 });
    return out;
  };

  // 入口からのBFS距離と親(本線の復元用)
  const dist: number[][] = Array.from({ length: rows }, () => new Array(cols).fill(-1));
  const parent = new Map<string, string>();
  const queue: Array<{ r: number; c: number }> = [];
  if (inBounds(startR, startC)) {
    dist[startR]![startC] = 0;
    queue.push({ r: startR, c: startC });
  }
  while (queue.length) {
    const cur = queue.shift()!;
    for (const nb of openNeighbors(cur.r, cur.c)) {
      if (dist[nb.r]![nb.c] === -1) {
        dist[nb.r]![nb.c] = dist[cur.r]![cur.c]! + 1;
        parent.set(keyOf(nb.r, nb.c), keyOf(cur.r, cur.c));
        queue.push(nb);
      }
    }
  }
  const goalDist = inBounds(goalR, goalC) && dist[goalR]![goalC]! >= 0 ? dist[goalR]![goalC]! : 0;

  // 本線(入口→ゴールの最短路1本)
  const mainPath = new Set<string>();
  if (goalDist > 0 || (goalR === startR && goalC === startC)) {
    let curKey: string | undefined = keyOf(goalR, goalC);
    while (curKey) {
      mainPath.add(curKey);
      if (curKey === keyOf(startR, startC)) break;
      curKey = parent.get(curKey);
    }
  }

  // 本線からの外れ具合(本線セルを起点にしたBFS距離)
  const offPath: number[][] = Array.from({ length: rows }, () => new Array(cols).fill(-1));
  const offQueue: Array<{ r: number; c: number }> = [];
  for (const k of mainPath) {
    const [r, c] = k.split(',').map(Number);
    offPath[r!]![c!] = 0;
    offQueue.push({ r: r!, c: c! });
  }
  while (offQueue.length) {
    const cur = offQueue.shift()!;
    for (const nb of openNeighbors(cur.r, cur.c)) {
      if (offPath[nb.r]![nb.c] === -1) {
        offPath[nb.r]![nb.c] = offPath[cur.r]![cur.c]! + 1;
        offQueue.push(nb);
      }
    }
  }

  const walkable = (r: number, c: number): boolean =>
    inBounds(r, c) && hasOpening(r, c) && dist[r]![c]! >= 0 && !blocked.has(keyOf(r, c));
  const isDeadEnd = (r: number, c: number): boolean => {
    const cell = cellAt(r, c);
    if (!cell || !cell.walls) return false;
    return (['N', 'S', 'E', 'W'] as const).filter(d => cell.walls[d]).length >= 3;
  };
  const ratio = (r: number, c: number): number => {
    if (!inBounds(r, c) || goalDist <= 0) return 0;
    const d = dist[r]![c]!;
    return d < 0 ? 0 : d / goalDist;
  };
  // 本線セルから直接見えるか(本線の上、または開いた壁で本線セルと隣り合う)。
  // offPath が 0/1 のセルがこれに当たる。
  const visibleFromMainPath = (r: number, c: number): boolean =>
    inBounds(r, c) && offPath[r]![c]! >= 0 && offPath[r]![c]! <= 1;

  const PRIORITY: Record<string, number> = {
    start: 100, goal: 100, gimmick: 90, trainer: 80, guard: 80, 'guard-event': 80,
    chest: 70, 'chest-fixed': 70, 'chest-night': 70, secret: 60,
    'hidden-room': 60, surprise: 55, trap: 55, dialogue: 50, 'dialogue-pair': 50,
    corridor: 50, elder: 50, landmark: 50, warp: 50, enemy: 40,
    'enemy-tutorial': 85, reserved: 95, decor: 10,
    // 2026/12/09 追加(迷宮再設計 Phase 1): 川・橋・回復・深い隠し・空っぽ宝箱の確保用
    river: 95, bridge: 95, heal: 60, 'hidden-deep': 60, 'empty-chest': 85,
  };
  const priorityOf = (owner: string): number => PRIORITY[owner] ?? 50;

  const claims = new Map<string, PlacementClaim>();
  const conflicts: string[] = [];

  const claim = (r: number, c: number, owner: string): boolean => {
    if (!walkable(r, c)) return false;
    const key = keyOf(r, c);
    const existing = claims.get(key);
    if (existing) {
      // 飾りなど低優先の確保は高優先で上書きできる(飾りは最後に置く運用だが保険)
      if (priorityOf(owner) > existing.priority && existing.owner === 'decor') {
        claims.set(key, { r, c, owner, priority: priorityOf(owner) });
        return true;
      }
      return false;
    }
    claims.set(key, { r, c, owner, priority: priorityOf(owner) });
    return true;
  };
  // 固定配置(ゴール・固定宝箱・ギミックの部屋など)。競合したら記録して上書きする。
  const claimFixed = (r: number, c: number, owner: string): boolean => {
    if (!inBounds(r, c)) return false;
    const key = keyOf(r, c);
    const existing = claims.get(key);
    // 2026/12/11 修正(配置重なり): 'reserved' は門前などの柔らかい予約なので、
    // 固定配置が上書きしても競合として扱わない。
    if (existing && existing.owner !== owner && existing.owner !== 'reserved') {
      conflicts.push(`固定配置 ${owner} が ${existing.owner} と競合 （${key}）`);
    }
    if (!hasOpening(r, c) || dist[r]![c]! < 0) {
      conflicts.push(`固定配置 ${owner} が歩けないセルにある （${key}）`);
    }
    claims.set(key, { r, c, owner, priority: priorityOf(owner) });
    return true;
  };
  const blockCell = (r: number, c: number, owner: string): boolean => claimFixed(r, c, owner);

  const separationOk = (r: number, c: number, minSeparation: number): boolean => {
    if (minSeparation <= 1) return true;
    for (const cl of claims.values()) {
      if (cl.priority < 40) continue; // 飾りとの分離は求めない
      // 川・橋は地形なので、岸のセルへの配置まで分離で弾かない(セル自体の重なりは claims で防ぐ)
      if (cl.owner === 'river' || cl.owner === 'bridge') continue;
      if (Math.max(Math.abs(cl.r - r), Math.abs(cl.c - c)) < minSeparation) return false;
    }
    return true;
  };

  const pick = (owner: string, criteria: PlacementPickCriteria = {}): { r: number; c: number } | null => {
    const base: Required<PlacementPickCriteria> = {
      bandMin: criteria.bandMin ?? 0,
      bandMax: criteria.bandMax ?? 1,
      minOffPath: criteria.minOffPath ?? 0,
      maxOffPath: criteria.maxOffPath ?? Number.MAX_SAFE_INTEGER,
      minSeparation: criteria.minSeparation ?? 1,
      deadEndOnly: criteria.deadEndOnly ?? false,
      preferDeadEnd: criteria.preferDeadEnd ?? false,
      hidden: criteria.hidden ?? false,
      minDistFromStart: criteria.minDistFromStart ?? 1,
      maxDistFromStart: criteria.maxDistFromStart ?? Number.MAX_SAFE_INTEGER,
    };
    // 条件を段階的に緩める(詰まないための保険。緩めたことは validate で検出できる)
    const tiers: Array<Required<PlacementPickCriteria>> = [
      base,
      { ...base, deadEndOnly: false },
      { ...base, deadEndOnly: false, minOffPath: 0 },
      { ...base, deadEndOnly: false, minOffPath: 0, bandMin: Math.max(0, base.bandMin - 0.2), bandMax: Math.min(1, base.bandMax + 0.2), minDistFromStart: Math.min(base.minDistFromStart, 1) },
      { ...base, deadEndOnly: false, minOffPath: 0, bandMin: 0, bandMax: 1, minDistFromStart: 1, minSeparation: 1, hidden: false },
      { ...base, deadEndOnly: false, minOffPath: 0, bandMin: 0, bandMax: 1, minDistFromStart: 0, minSeparation: 1, hidden: false },
    ];
    for (const crit of tiers) {
      const candidates: Array<{ r: number; c: number }> = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (!walkable(r, c)) continue;
          if (claims.has(keyOf(r, c))) continue;
          const d = dist[r]![c]!;
          if (d < crit.minDistFromStart || d > crit.maxDistFromStart) continue;
          const rt = ratio(r, c);
          if (rt < crit.bandMin || rt > crit.bandMax) continue;
          const off = offPath[r]![c]!;
          if (off < crit.minOffPath || off > crit.maxOffPath) continue;
          if (crit.hidden && visibleFromMainPath(r, c)) continue;
          if ((crit.deadEndOnly || crit.preferDeadEnd) && tiers.indexOf(crit) === 0 && !isDeadEnd(r, c)) continue;
          if (!separationOk(r, c, crit.minSeparation)) continue;
          candidates.push({ r, c });
        }
      }
      if (candidates.length) {
        const chosen = candidates[Math.floor(rng() * candidates.length)]!;
        if (claim(chosen.r, chosen.c, owner)) return chosen;
      }
    }
    return null;
  };

  const pickNear = (owner: string, centerR: number, centerC: number): { r: number; c: number } | null => {
    if (claim(centerR, centerC, owner)) return { r: centerR, c: centerC };
    for (let radius = 1; radius <= Math.max(rows, cols); radius++) {
      const candidates: Array<{ r: number; c: number }> = [];
      for (let dr = -radius; dr <= radius; dr++) {
        for (let dc = -radius; dc <= radius; dc++) {
          if (Math.max(Math.abs(dr), Math.abs(dc)) !== radius) continue;
          const r = centerR + dr, c = centerC + dc;
          if (walkable(r, c) && !claims.has(keyOf(r, c))) candidates.push({ r, c });
        }
      }
      if (candidates.length) {
        const chosen = candidates[Math.floor(rng() * candidates.length)]!;
        if (claim(chosen.r, chosen.c, owner)) return chosen;
      }
    }
    return null;
  };

  const validate = (): string[] => {
    const issues: string[] = [...conflicts];
    for (const cl of claims.values()) {
      if (dist[cl.r]![cl.c]! < 0) issues.push(`到達できない配置 ${cl.owner} （${cl.r},${cl.c}）`);
      if ((cl.owner === 'trainer' || cl.owner === 'guard')) {
        const rt = ratio(cl.r, cl.c);
        if (rt < 0.4 || rt > 0.6) issues.push(`トレーナー/衛兵が距離帯40〜60%の外 ${cl.owner} （${cl.r},${cl.c}） ratio=${rt.toFixed(2)}`);
      }
      if (cl.owner === 'secret' && visibleFromMainPath(cl.r, cl.c)) {
        issues.push(`隠しが本線から見える （${cl.r},${cl.c}）`);
      }
    }
    return issues;
  };

  return {
    cols, rows, goalR, goalC, goalDist, dist, offPath, mainPath, claims, conflicts,
    walkable, isDeadEnd, ratio, visibleFromMainPath,
    isClaimed: (r: number, c: number) => claims.has(keyOf(r, c)),
    ownerAt: (r: number, c: number) => claims.get(keyOf(r, c))?.owner ?? null,
    claim, claimFixed, blockCell, pick, pickNear,
    claimsList: () => [...claims.values()],
    validate,
  };
}
if (typeof window !== 'undefined') (window as any).createPlacementLedger = createPlacementLedger;

/** 今のフロアの配置台帳(フロア開始時に beginMazePlacement で作る) */
let currentPlacementLedger: PlacementLedger | null = null;

function getPlacementLedger(): PlacementLedger | null {
  return currentPlacementLedger;
}
if (typeof window !== 'undefined') (window as any).getPlacementLedger = getPlacementLedger;

/** ワールド座標からセルへ変換する(台帳への取り込み用) */
function placementCellFromWorld(x: number, z: number, cols: number, rows: number): { r: number; c: number } {
  const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;
  return {
    c: Math.round(x / cellConst + (cols - 1) / 2),
    r: Math.round(z / cellConst + (rows - 1) / 2),
  };
}

/**
 * フロアの配置台帳を開始する。グリッド生成と resetExploration() の後に呼ぶこと
 * (驚き要素が壁を開ける場合があるため、その後のグリッドで距離を計算する)。
 * 既に置かれているランドマーク・謎の老人・驚き要素・夜の宝箱は台帳へ取り込む。
 */
function beginMazePlacement(
  grid: MazeCell[][],
  cols: number,
  rows: number,
  goalCell: { r: number; c: number },
  blockedKeys?: Set<string>
): PlacementLedger {
  const ledger = createPlacementLedger(grid, cols, rows, goalCell.r, goalCell.c, { blockedKeys });
  currentPlacementLedger = ledger;
  ledger.claimFixed(0, 0, 'start');
  ledger.claimFixed(goalCell.r, goalCell.c, 'goal');
  // 2026/12/11 修正(配置重なり): 門(ゴール)の占有範囲として、開いている隣セル
  // (門前)も柔らかく予約する。門前に岩・飾り・敵の家が置かれると門の扉に
  // めり込んで見えるため。固定配置(深い宝箱など)は claimFixed で上書きできる。
  {
    const goalGridCell = grid[goalCell.r]?.[goalCell.c];
    if (goalGridCell && goalGridCell.walls) {
      const dirs: Array<{ open: boolean; dr: number; dc: number }> = [
        { open: !goalGridCell.walls.N, dr: -1, dc: 0 },
        { open: !goalGridCell.walls.S, dr: 1, dc: 0 },
        { open: !goalGridCell.walls.E, dr: 0, dc: 1 },
        { open: !goalGridCell.walls.W, dr: 0, dc: -1 },
      ];
      for (const d of dirs) {
        if (d.open) ledger.claim(goalCell.r + d.dr, goalCell.c + d.dc, 'reserved');
      }
    }
  }
  // 既に置かれている物の取り込み
  if (typeof stageDecorations !== 'undefined') {
    for (const d of stageDecorations) {
      if (d && d.userData && d.userData.isStageLandmark && d.position) {
        const cell = placementCellFromWorld(d.position.x, d.position.z, cols, rows);
        if (!ledger.claim(cell.r, cell.c, 'landmark')) {
          // 台帳開始前に置かれたランドマークが歩けない/確保済みセルにあれば、近くの空きセルへ移す
          const picked = ledger.pickNear('landmark', cell.r, cell.c);
          if (picked && typeof d.position.set === 'function') d.position.set(cellToWorldX(picked.c), 0, cellToWorldZ(picked.r));
        }
      }
    }
  }
  if (typeof mysteryElders !== 'undefined') {
    for (const e of mysteryElders) {
      if (e && e.mesh && e.mesh.position) {
        const cell = placementCellFromWorld(e.mesh.position.x, e.mesh.position.z, cols, rows);
        if (!ledger.claim(cell.r, cell.c, 'elder')) {
          const picked = ledger.pickNear('elder', cell.r, cell.c);
          if (picked && typeof e.mesh.position.set === 'function') e.mesh.position.set(cellToWorldX(picked.c), 0, cellToWorldZ(picked.r));
        }
      }
    }
  }
  if (typeof pitfalls !== 'undefined') for (const p of pitfalls) ledger.claim(p.r, p.c, 'surprise');
  if (typeof swarmZones !== 'undefined') for (const s of swarmZones) ledger.claim(s.r, s.c, 'surprise');
  if (typeof fakeExits !== 'undefined') for (const f of fakeExits) {
    // 2026/12/11 修正(配置重なり): 記録セルが無い/ずれている場合はワールド座標から取り込む
    const cell = (typeof f.r === 'number' && typeof f.c === 'number' && (f.r !== 0 || f.c !== 0))
      ? { r: f.r, c: f.c }
      : placementCellFromWorld(f.x, f.z, cols, rows);
    ledger.claim(cell.r, cell.c, 'surprise');
  }
  if (typeof candyHouses !== 'undefined') for (const h of candyHouses) ledger.claim(h.r, h.c, 'surprise');
  if (typeof chocoRivers !== 'undefined') {
    for (const river of chocoRivers) {
      const a = placementCellFromWorld(river.minX, river.minZ, cols, rows);
      const b = placementCellFromWorld(river.maxX, river.maxZ, cols, rows);
      for (let r = Math.min(a.r, b.r); r <= Math.max(a.r, b.r); r++) {
        for (let c = Math.min(a.c, b.c); c <= Math.max(a.c, b.c); c++) ledger.claim(r, c, 'surprise');
      }
    }
  }
  if (typeof chests !== 'undefined') {
    for (const ch of chests) {
      if (ch.mesh && ch.mesh.position) {
        const cell = placementCellFromWorld(ch.mesh.position.x, ch.mesh.position.z, cols, rows);
        ledger.claim(cell.r, cell.c, 'chest-night');
      }
    }
  }
  // 2026/12/09 追加: わな4種は台帳が確定した後に置く(先行配置を全部避けるため)
  if (typeof spawnTrapsWithLedger === 'function') spawnTrapsWithLedger(ledger, grid, cols, rows, goalCell);
  return ledger;
}
if (typeof window !== 'undefined') (window as any).beginMazePlacement = beginMazePlacement;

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
  height?: number; // 沈下/せり上がりの移動量(壁の高さ)
}

function createMazeWallSegmentMesh(width: number, wallH: number, depth: number, worldOffset = 0): any {
  const createGeometry = (window as any).createMazeWallGeometry;
  const geometry = typeof createGeometry === 'function'
    ? createGeometry(width, wallH, depth, worldOffset)
    : new THREE.BoxGeometry(width, wallH, depth);
  const mesh = new THREE.Mesh(geometry, wallMat);
  if (depth > width) mesh.rotation.y = Math.PI / 2;
  return mesh;
}

/**
 * 壁セグメントの模様(胸壁の凹凸など)を世界座標に固定するための開始位置。
 * 2026/12/11 追加(実機報告): 従来はセグメント内の相対位置で凹凸が決まっていたため、
 * 長さの違う壁がつながる場所で凹凸の位相がずれて「つながっていない」ように見えた。
 * 横壁は世界X、縦壁(回転して置く)は世界Zの符号反転を模様座標にする。
 */
function mazeWallPatternOffset(cx: number, cz: number, width: number, depth: number): number {
  const horizontal = Math.max(width, depth);
  return depth > width ? -cz - horizontal / 2 : cx - horizontal / 2;
}
if (typeof window !== 'undefined') (window as any).mazeWallPatternOffset = mazeWallPatternOffset;

function addWallSegment(cx: number, cz: number, width: number, depth: number, heightOverride?: number): void {
  if (mazeThemeNeedsColorRefresh) {
    applyMazeVisualTheme(typeof currentStageNo === 'number' ? currentStageNo : 1);
    mazeThemeNeedsColorRefresh = false;
  }
  // 2026/12/05 追加(描画削減): グリッドの内壁は隣り合う2セルから同じ辺が
  // 2回登録されるため、完全に同じ矩形の壁が2重に描かれていた
  // (実測: ステージ102で壁193個中75個が重複)。当たり判定の矩形が
  // 完全一致する壁が既にある場合は追加しない。当たり判定は矩形の
  // 集合で決まるので挙動は変わらず、見た目も同一図形の重なりが
  // 消えるだけ(隠し部屋の removeWallSegmentAt が1つ外せば済むようにもなる)。
  const rect = {
    minX: cx - width / 2, maxX: cx + width / 2,
    minZ: cz - depth / 2, maxZ: cz + depth / 2,
  };
  const isDuplicate = mazeWallColliders.some(c =>
    Math.abs(c.minX - rect.minX) < 0.01 && Math.abs(c.maxX - rect.maxX) < 0.01 &&
    Math.abs(c.minZ - rect.minZ) < 0.01 && Math.abs(c.maxZ - rect.maxZ) < 0.01);
  if (isDuplicate) return;
  const wallH = typeof heightOverride === 'number' && heightOverride > 0
    ? heightOverride
    : (typeof window.WALL_HEIGHT === 'number' ? window.WALL_HEIGHT : 2.5);
  const mesh = createMazeWallSegmentMesh(width, wallH, depth, mazeWallPatternOffset(cx, cz, width, depth));
  mesh.position.set(cx, 0, cz);
  mesh.castShadow    = true;
  mesh.receiveShadow = true;
  if (window.scene) window.scene.add(mesh);
  mazeWallMeshes.push(mesh);
  mazeWallColliders.push(rect);
}

/**
 * 取り外し可能な壁セグメント (2026/08/04 追加: ステージ4・6・7の「釣りゲート」用)。
 * 2026/12/16 変更(モーション点検ループ12): 開閉が二値で壁が瞬時に
 * 出現/消失していた。当たり判定は従来どおり即時に切り替え、見た目だけ
 * 短く沈める/せり上げる。沈み切ったらジオメトリを破棄する
 * (壁マテリアル wallMat は共有なので破棄しない)。
 * 初期配置は従来どおり即時表示で、途中で塞ぐ場合だけ riseIn を渡す。
 */
interface RemovableWallAnim {
  mesh: any;
  followers: Array<{ mesh: any; baseY: number }>; // 一緒に沈むパネル等
  fromY: number;
  toY: number;
  t: number;
  duration: number;
  removeAtEnd: boolean;
}
let removableWallAnims: RemovableWallAnim[] = [];
const REMOVABLE_WALL_ANIM_SEC = 0.45;

function startRemovableWallAnim(mesh: any, toY: number, removeAtEnd: boolean,
  followers: Array<{ mesh: any; baseY: number }> = []): void {
  const fromY = mesh.position.y;
  const travel = Math.abs(toY - fromY);
  if (travel < 0.01) {
    if (removeAtEnd) finishRemovableWallRemoval(mesh, followers);
    return;
  }
  removableWallAnims = removableWallAnims.filter(a => a.mesh !== mesh);
  removableWallAnims.push({
    mesh, followers, fromY, toY, t: 0,
    duration: Math.max(0.12, REMOVABLE_WALL_ANIM_SEC * Math.min(1, travel / 2.65)),
    removeAtEnd,
  });
}

function finishRemovableWallRemoval(mesh: any, followers: Array<{ mesh: any; baseY: number }>): void {
  if (window.scene) window.scene.remove(mesh);
  mazeWallMeshes = mazeWallMeshes.filter(m => m !== mesh);
  // ジオメトリだけ破棄する。wallMat は全壁で共有しているため触らない。
  if (mesh && typeof mesh.traverse === 'function') {
    mesh.traverse((obj: any) => {
      if (obj.geometry && typeof obj.geometry.dispose === 'function') obj.geometry.dispose();
    });
  }
  for (const f of followers) {
    if (window.scene) window.scene.remove(f.mesh);
    if (typeof stageDecorations !== 'undefined') {
      stageDecorations = stageDecorations.filter(d => d !== f.mesh);
    }
    // パネル等は専用マテリアルなのでジオメトリ・マテリアルとも破棄する
    if (f.mesh && typeof f.mesh.traverse === 'function') {
      f.mesh.traverse((obj: any) => {
        if (obj.geometry && typeof obj.geometry.dispose === 'function') obj.geometry.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : (obj.material ? [obj.material] : []);
        mats.forEach((m: any) => { if (m && typeof m.dispose === 'function') m.dispose(); });
      });
    }
  }
}

/** 取り外し壁の沈下/せり上がりを進める(main.ts のフィールド分岐から呼ぶ) */
function updateRemovableWallAnims(dt: number): void {
  if (!removableWallAnims.length) return;
  const step = Math.max(0, Math.min(dt || 0, 0.1));
  removableWallAnims = removableWallAnims.filter(anim => {
    anim.t += step / anim.duration;
    const p = Math.min(1, anim.t);
    const eased = p * p * (3 - 2 * p);
    const y = anim.fromY + (anim.toY - anim.fromY) * eased;
    anim.mesh.position.y = y;
    for (const f of anim.followers) f.mesh.position.y = f.baseY + (y - anim.fromY);
    if (p < 1) return true;
    if (anim.removeAtEnd) finishRemovableWallRemoval(anim.mesh, anim.followers);
    else anim.mesh.position.y = anim.toY;
    return false;
  });
}
if (typeof window !== 'undefined') (window as any).updateRemovableWallAnims = updateRemovableWallAnims;

function addRemovableWallSegment(cx: number, cz: number, width: number, depth: number,
  opts: { riseIn?: boolean } = {}): MazeRemovableWallHandle {
  if (mazeThemeNeedsColorRefresh) {
    applyMazeVisualTheme(typeof currentStageNo === 'number' ? currentStageNo : 1);
    mazeThemeNeedsColorRefresh = false;
  }
  const wallH = typeof window.WALL_HEIGHT === 'number' ? window.WALL_HEIGHT : 2.5;
  const mesh = createMazeWallSegmentMesh(width, wallH, depth, mazeWallPatternOffset(cx, cz, width, depth));
  mesh.position.set(cx, opts.riseIn ? -(wallH + 0.15) : 0, cz);
  mesh.castShadow    = true;
  mesh.receiveShadow = true;
  if (window.scene) window.scene.add(mesh);
  mazeWallMeshes.push(mesh);
  const collider = {
    minX: cx - width / 2, maxX: cx + width / 2,
    minZ: cz - depth / 2, maxZ: cz + depth / 2,
  };
  mazeWallColliders.push(collider);
  if (opts.riseIn) startRemovableWallAnim(mesh, 0, false);
  return { mesh, collider, height: wallH };
}

function removeRemovableWallSegment(handle: MazeRemovableWallHandle,
  opts: { instant?: boolean; followers?: any[] } = {}): void {
  if (!handle) return;
  // 当たり判定は即時に外す(見た目の沈下中も通れる)
  mazeWallColliders = mazeWallColliders.filter(c => c !== handle.collider);
  const followers = (opts.followers || []).filter(Boolean)
    .map((mesh: any) => ({ mesh, baseY: mesh.position.y }));
  if (opts.instant) {
    removableWallAnims = removableWallAnims.filter(a => a.mesh !== handle.mesh);
    finishRemovableWallRemoval(handle.mesh, followers);
    return;
  }
  // 既に沈下中・片付け済みなら二重に始めない
  if (removableWallAnims.some(a => a.mesh === handle.mesh && a.removeAtEnd)) return;
  if (!mazeWallMeshes.includes(handle.mesh)) return;
  const wallH = typeof handle.height === 'number' ? handle.height
    : (typeof window.WALL_HEIGHT === 'number' ? window.WALL_HEIGHT : 2.5);
  startRemovableWallAnim(handle.mesh, -(wallH + 0.15), true, followers);
}

/**
 * 迷路グリッドの壁の辺を列挙する (2026/12/09 追加: 迷宮再設計 Phase 0)。
 * 辺キー: H:{r}:{c} = セル(r,c)の北辺(r=rows は南外周), V:{r}:{c} = セル(r,c)の西辺(c=cols は東外周)。
 * 隣り合う2セルの共有壁は1つの辺として1回だけ現れる。
 * 外部ヘルパーに依存しない自己完結関数(test/test_maze_placement.js が検証する)。
 */
function collectMazeWallEdges(grid: MazeCell[][], cols: number, rows: number): string[] {
  const edges: string[] = [];
  const seen = new Set<string>();
  const add = (key: string): void => {
    if (!seen.has(key)) { seen.add(key); edges.push(key); }
  };
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cell = grid[r]?.[c] ?? null;
      if (!cell || !cell.walls) continue;
      if (cell.walls.N) add(`H:${r}:${c}`);
      if (cell.walls.E) add(`V:${r}:${c + 1}`);
      if (r === rows - 1 && cell.walls.S) add(`H:${rows}:${c}`);
      if (c === 0 && cell.walls.W) add(`V:${r}:0`);
    }
  }
  return edges;
}
if (typeof window !== 'undefined') (window as any).collectMazeWallEdges = collectMazeWallEdges;

/**
 * 辺ベースで迷路の壁を生成する (2026/12/09 追加: 迷宮再設計 Phase 0)。
 * 従来の「全セル×4方向」ループは共有壁を2回生成していたため、辺ごとに1回だけ作る。
 * removableEdgeKeys に指定した辺は取り外し可能な壁として作り、ハンドルを返す
 * (ステージ2の西のゲート・ステージ3/5の北のゲート用)。
 */
function buildMazeWallsFromGrid(
  grid: MazeCell[][],
  cols: number,
  rows: number,
  removableEdgeKeys?: Set<string>
): Map<string, MazeRemovableWallHandle> {
  const handles = new Map<string, MazeRemovableWallHandle>();
  const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;
  const wallThick = typeof window.WALL_THICKNESS === 'number' ? window.WALL_THICKNESS : 0.5;
  for (const key of collectMazeWallEdges(grid, cols, rows)) {
    const parts = key.split(':');
    const kind = parts[0]!;
    const r = Number(parts[1]);
    const c = Number(parts[2]);
    let cx: number, cz: number, w: number, d: number;
    if (kind === 'H') {
      cx = cellToWorldX(c);
      cz = r < rows ? cellToWorldZ(r) - cellConst / 2 : cellToWorldZ(rows - 1) + cellConst / 2;
      w = cellConst; d = wallThick;
    } else {
      cx = c < cols ? cellToWorldX(c) - cellConst / 2 : cellToWorldX(cols - 1) + cellConst / 2;
      cz = cellToWorldZ(r);
      w = wallThick; d = cellConst;
    }
    if (removableEdgeKeys && removableEdgeKeys.has(key)) {
      handles.set(key, addRemovableWallSegment(cx, cz, w, d));
    } else {
      addWallSegment(cx, cz, w, d);
    }
  }
  return handles;
}
if (typeof window !== 'undefined') (window as any).buildMazeWallsFromGrid = buildMazeWallsFromGrid;

/* =========================================================
   動くチョコ壁 (2026/12/03 追加 dh: 第13弾)
   脅かし要素。迷宮の通路の狭所に、床からせり上がるチョコレートの壁を置く。
   壁は決まったサイクルで上下する(開いている→警告(震える+ゴゴゴ音)→せり上がる→
   閉じている→下がる)。閉じている間は通路が塞がるが、必ずまた開くので詰まらない。
   壁が上がるときにプレイヤーが重なっていたら、ダメージ無しで通路方向へ押し出す
   (理不尽な死にしないため)。敵は当たり判定で止まるだけ。
   見た目は迷宮の壁と同じ作り(createMazeWallSegmentMesh: テーマの形＋wallMat)に、
   チョコの天板と床の溝(壁が出てくる場所の目印)を足したもの。
   2026/12/04 追加: 両面に板チョコのパネルと垂れチョコの装飾も足し、
   テーマの壁色のままでも「チョコの壁」と分かる見た目にした。
   配置は resetExploration() から spawnMovingChocolateWallsForStage() が呼ぶ。
   壁の決定は決定的(ステージ番号とフロア回数からの計算)で、シード付き乱数を
   消費しない。乱数の流れを変えて既存の宝箱・敵の配置をずらさないため。
--------------------------------------------------------- */

/** 動くチョコ壁を置くステージ。ステージ1はチュートリアルなので置かない。
 *  4・9・10・12は resetExploration() を通らない別形式のマップなので対象外。 */
const MOVING_CHOCO_WALL_STAGES: number[] = [2, 3, 5, 6, 7, 8, 11, 13, 14, 15, 16];
/** 1フロアに置く壁の数(脅かしのスパイス。障害物コースにしないため1つだけ) */
const MOVING_CHOCO_WALL_COUNT_PER_FLOOR = 1;
/** サイクルの各フェーズの長さ(ms)。開いている時間は、プレイヤーが通るのに十分な長さにする
 *  (1マス=5を速度4.8で通るのに約1.1秒。開き2600ms＋警告900msで約3.5秒の猶予)。 */
const MOVING_CHOCO_WALL_DOWN_MS = 2600; // 開いている(床下)
const MOVING_CHOCO_WALL_WARN_MS = 900;  // 警告(少しだけ顔を出して震える＋ゴゴゴ音)
const MOVING_CHOCO_WALL_MOVE_MS = 600;  // 上がる/下がる時間
const MOVING_CHOCO_WALL_UP_MS   = 2400; // 閉じている(最後の500msは震えて下がる合図)
const MOVING_CHOCO_WALL_WARN_BEFORE_LOWER_MS = 500;
const MOVING_CHOCO_WALL_CYCLE_MS =
  MOVING_CHOCO_WALL_DOWN_MS + MOVING_CHOCO_WALL_WARN_MS + MOVING_CHOCO_WALL_MOVE_MS
  + MOVING_CHOCO_WALL_UP_MS + MOVING_CHOCO_WALL_MOVE_MS; // 7100
/** 当たり判定が出る上がり具合。せり上がり途中の低いうちはすり抜けられる */
const MOVING_CHOCO_WALL_COLLIDER_FRACTION = 0.35;
/** 警告フェーズで床から顔を出す高さの割合(壁の高さの8%≒0.26。チョコの先端が見える) */
const MOVING_CHOCO_WALL_WARN_PEEK = 0.08;
/** チョコの天板と床の溝の色(ダークチョコ／ミルクチョコ) */
const MOVING_CHOCO_WALL_CAP_COLOR = 0x7b4a21;
const MOVING_CHOCO_WALL_GROOVE_COLOR = 0x3a1c0c;

interface MovingChocolateWall {
  group: any;
  mesh: any;
  groove: any;
  collider: MazeWallCollider;
  colliderActive: boolean;
  x: number;
  z: number;
  /** 通路の方向。'x'=東西の通路(壁は南北に伸びる)、'z'=南北の通路(壁は東西に伸びる) */
  axis: 'x' | 'z';
  wallH: number;
  /** サイクル内の経過時間(ms)。updateMovingChocolateWalls() が dt で進める */
  t: number;
  phase: string;
  fraction: number;
  introToastShown: boolean;
  shoveToastShown: boolean;
  /** プレイヤーが最後にいた側(-1=西/北、1=東/南)。壁がせり上がる瞬間に
   *  プレイヤーの中心が壁の真上にいたとき、来た側へ押し戻すために使う */
  lastPlayerSideX?: number;
  lastPlayerSideZ?: number;
}

let movingChocolateWalls: MovingChocolateWall[] = [];
/** フロア回数(決定的な壁の選択に使う。ステージが変わったら0に戻る) */
let movingChocoWallFloorCounter = 0;
let movingChocoWallLastStageNo: number | null = null;

/** サイクル内の時刻 tMs でのフェーズと上がり具合を返す(純粋関数。テスト用)。 */
function movingChocoWallPhaseAt(tMs: number): { phase: string; fraction: number; visualFraction: number; shaking: boolean; shakeAmp: number } {
  const cycle = MOVING_CHOCO_WALL_CYCLE_MS;
  const t = ((tMs % cycle) + cycle) % cycle;
  const downEnd = MOVING_CHOCO_WALL_DOWN_MS; // 2600
  const warnEnd = downEnd + MOVING_CHOCO_WALL_WARN_MS; // 3500
  const riseEnd = warnEnd + MOVING_CHOCO_WALL_MOVE_MS; // 4100
  const upEnd = riseEnd + MOVING_CHOCO_WALL_UP_MS; // 6500
  // 震えの振幅は警告の出入り200msで寄せる(二値だと横ずれが最大0.06跳ぶ。
  // フェーズ・fraction・当たり判定の時刻は従来どおり)
  // loop50: 線形ランプで振幅の速度が寄せの両端で跳んでいた
  // (0→0.005/ms→0)。包絡にし寄せ区間・中間(100msで0.5)・頂点1は不変
  const shakeRamp = (start: number, end: number): number => {
    const k = Math.max(0, Math.min(1,
      Math.min((t - start) / 200, (end - t) / 200)));
    return k * k * (3 - 2 * k);
  };
  // 2026/12/16 修正(モーション点検ループ46): 見た目のせり上がり/沈下が
  // 線形で、静止から速度が跳び終端で急に止まっていた。判定用 fraction
  // (当たり判定の出入り時刻)は従来どおり線形のまま、見た目だけ
  // visualFraction の包絡で寄せる(区間長・両端/中間値は不変)。
  const smooth01 = (k0: number): number => {
    const k = Math.max(0, Math.min(1, k0));
    return k * k * (3 - 2 * k);
  };
  if (t < downEnd) return { phase: 'down', fraction: 0, visualFraction: 0, shaking: false, shakeAmp: 0 };
  if (t < warnEnd) {
    const peekK = Math.min(1, (t - downEnd) / 250);
    return { phase: 'warn', fraction: MOVING_CHOCO_WALL_WARN_PEEK * peekK, visualFraction: MOVING_CHOCO_WALL_WARN_PEEK * smooth01(peekK), shaking: true, shakeAmp: shakeRamp(downEnd, warnEnd) }; // 警告開始で跳ばず徐々に顔を出す
  }
  if (t < riseEnd) {
    const riseK = (t - warnEnd) / MOVING_CHOCO_WALL_MOVE_MS;
    return { phase: 'rising', fraction: MOVING_CHOCO_WALL_WARN_PEEK + (1 - MOVING_CHOCO_WALL_WARN_PEEK) * riseK, visualFraction: MOVING_CHOCO_WALL_WARN_PEEK + (1 - MOVING_CHOCO_WALL_WARN_PEEK) * smooth01(riseK), shaking: false, shakeAmp: 0 }; // 警告の顔出しから連続させる
  }
  if (t < upEnd) {
    const warnStart = upEnd - MOVING_CHOCO_WALL_WARN_BEFORE_LOWER_MS;
    return { phase: 'up', fraction: 1, visualFraction: 1, shaking: t >= warnStart, shakeAmp: t >= warnStart ? shakeRamp(warnStart, upEnd) : 0 };
  }
  const lowerK = (t - upEnd) / MOVING_CHOCO_WALL_MOVE_MS;
  return { phase: 'lowering', fraction: 1 - lowerK, visualFraction: 1 - smooth01(lowerK), shaking: false, shakeAmp: 0 };
}

/** 上がり具合 fraction のときに当たり判定があるか */
function movingChocoWallColliderActive(fraction: number): boolean {
  return fraction >= MOVING_CHOCO_WALL_COLLIDER_FRACTION;
}

/** 動くチョコ壁を1つ置く。(cx, cz) は壁の中心。axis は通路の方向。
 *  壁は下がった状態(床下)から始める。コライダーは最初は出さない。 */
function spawnMovingChocolateWall(cx: number, cz: number, axis: 'x' | 'z', startTms: number): MovingChocolateWall | null {
  const scene = (typeof window !== 'undefined') ? window.scene : null;
  if (!scene) return null;
  const cell = typeof window.CELL === 'number' ? window.CELL : 4;
  const wallThick = typeof window.WALL_THICKNESS === 'number' ? window.WALL_THICKNESS : 0.5;
  const wallH = typeof window.WALL_HEIGHT === 'number' ? window.WALL_HEIGHT : 2.5;

  const group = new THREE.Group();
  group.position.set(cx, -wallH, cz); // 下がった状態から始める(床下に隠れている)
  // 本体は迷宮の壁と同じ作り(テーマの形＋wallMat)。通路が東西なら壁は南北に伸びる。
  const mesh = axis === 'x'
    ? createMazeWallSegmentMesh(wallThick, wallH, cell)
    : createMazeWallSegmentMesh(cell, wallH, wallThick);
  // テーマのジオメトリは y=0〜wallH、フォールバックの Box は -wallH/2〜wallH/2。
  // どちらも床(0)から立ち上がる形にそろえる(警告の「顔出し」の高さを同じにするため)。
  if (mesh.geometry && mesh.geometry.type === 'BoxGeometry') mesh.position.y = wallH / 2;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);

  // チョコの天板(壁の上端にのせるミルクチョコ色の帯。動く壁だと分かる目印)
  // 2026/12/11 修正(配置重なり): 壁の上端はテーマ形状で波打つ(炎テーマは
  // 最低で高さの76%)ため、従来の高さ0.42の天板は谷の上で最大0.35浮いて
  // 「浮いた板」に見えていた。天板を下へ伸ばして壁の上端へ食い込ませ、
  // どのテーマでも隙間なく接する形にする(上面の高さは wallH のまま)。
  const capMat = new THREE.MeshStandardMaterial({ color: MOVING_CHOCO_WALL_CAP_COLOR, flatShading: true, roughness: 0.7 });
  const capLen = cell + 0.12;
  const cap = new THREE.Mesh(
    axis === 'x'
      ? new THREE.BoxGeometry(wallThick + 0.18, 0.95, capLen)
      : new THREE.BoxGeometry(capLen, 0.95, wallThick + 0.18),
    capMat);
  cap.position.y = wallH - 0.475;
  cap.castShadow = true;
  group.add(cap);

  // 2026/12/04 追加: チョコらしい装飾(板チョコのパネルと垂れチョコ)。
  // 本体がテーマの壁色のままで「チョコ壁」に見えなかったため、両面に足す。
  addMovingChocoWallDecorations(group, axis, cell, wallThick, wallH);

  // 床の溝(壁が出てくる場所の目印。壁が下がっている間だけ見える)
  const grooveMat = new THREE.MeshStandardMaterial({ color: MOVING_CHOCO_WALL_GROOVE_COLOR, flatShading: true, roughness: 1 });
  const groove = new THREE.Mesh(
    axis === 'x'
      ? new THREE.BoxGeometry(wallThick + 0.5, 0.06, cell + 0.1)
      : new THREE.BoxGeometry(cell + 0.1, 0.06, wallThick + 0.5),
    grooveMat);
  groove.position.set(cx, 0.04, cz);
  groove.receiveShadow = true;

  const halfT = wallThick / 2;
  const halfC = cell / 2;
  const collider: MazeWallCollider = axis === 'x'
    ? { minX: cx - halfT, maxX: cx + halfT, minZ: cz - halfC, maxZ: cz + halfC }
    : { minX: cx - halfC, maxX: cx + halfC, minZ: cz - halfT, maxZ: cz + halfT };

  const wall: MovingChocolateWall = {
    group, mesh, groove, collider, colliderActive: false,
    x: cx, z: cz, axis, wallH,
    t: startTms, phase: 'down', fraction: 0,
    introToastShown: false, shoveToastShown: false,
  };
  scene.add(group);
  scene.add(groove);
  stageDecorations.push(group);
  stageDecorations.push(groove);
  movingChocolateWalls.push(wall);
  return wall;
}

/** 動くチョコ壁の装飾 (2026/12/04 追加)。
 *  両面に板チョコのパネル(4列×2段、色は2色の交互)と、天板から垂れる
 *  チョコ(3か所×両面)を足す。本体(テーマの壁)の面が平面である前提は、
 *  壁ミミックのひび割れ・目と同じ置き方。装飾はすべてグループの子なので
 *  壁の上下にそのまま付いて動き、当たり判定には関与しない。
 *  色・長さのばらつきは添字からの決定的な計算で、乱数は使わない。 */
function addMovingChocoWallDecorations(group: any, axis: 'x' | 'z', cell: number, wallThick: number, wallH: number): void {
  const panelMats = [0x5a3016, 0x673a1a].map(color =>
    new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.45 }));
  const dripMat = new THREE.MeshStandardMaterial({ color: MOVING_CHOCO_WALL_CAP_COLOR, flatShading: true, roughness: 0.35 });
  const faceOff = wallThick / 2 + 0.03; // パネルの中心(面から少しだけ浮かせる)
  const cols = 4, rows = 2;
  const panelAlong = (cell / cols) * 0.74;
  const panelH = wallH * 0.34;
  for (const side of [-1, 1]) {
    // 板チョコのパネル
    for (let row = 0; row < rows; row++) {
      const y = wallH * (row === 0 ? 0.27 : 0.66);
      for (let col = 0; col < cols; col++) {
        const along = -cell / 2 + (col + 0.5) * (cell / cols);
        const panel = new THREE.Mesh(
          axis === 'x'
            ? new THREE.BoxGeometry(0.1, panelH, panelAlong)
            : new THREE.BoxGeometry(panelAlong, panelH, 0.1),
          panelMats[(col + row) % 2]!);
        if (axis === 'x') panel.position.set(side * faceOff, y, along);
        else panel.position.set(along, y, side * faceOff);
        panel.castShadow = true;
        panel.receiveShadow = true;
        group.add(panel);
      }
    }
    // 天板から垂れるチョコ(細長い帯＋先端のふくらみ)
    const dripLens = [0.55, 0.9, 0.42];
    for (let i = 0; i < dripLens.length; i++) {
      const along = -cell / 4 + i * (cell / 4);
      const len = dripLens[i]!;
      const topY = wallH - 0.4;
      const drip = new THREE.Mesh(
        axis === 'x'
          ? new THREE.BoxGeometry(0.09, len, 0.17)
          : new THREE.BoxGeometry(0.17, len, 0.09),
        dripMat);
      if (axis === 'x') drip.position.set(side * (wallThick / 2 + 0.02), topY - len / 2, along);
      else drip.position.set(along, topY - len / 2, side * (wallThick / 2 + 0.02));
      drip.castShadow = true;
      group.add(drip);
      const tip = new THREE.Mesh(
        axis === 'x'
          ? new THREE.BoxGeometry(0.11, 0.13, 0.23)
          : new THREE.BoxGeometry(0.23, 0.13, 0.11),
        dripMat);
      if (axis === 'x') tip.position.set(side * (wallThick / 2 + 0.02), topY - len, along);
      else tip.position.set(along, topY - len, side * (wallThick / 2 + 0.02));
      tip.castShadow = true;
      group.add(tip);
    }
  }
}

/** 壁の当たり判定に重なったプレイヤーを、通路方向へ押し出す(ダメージ無し)。
 *  壁がせり上がる瞬間にプレイヤーが上に立っていたときの、挟み込み防止。
 *  2026/12/09 修正(実機報告「壁に近づくと操作反転する」の同系統チェック):
 *  押し出しの発動半径(0.5)が移動判定の半径(0.4)より大きく、押し出し先
 *  (面から0.55)から壁へ押し続けると「進む→押し戻される」を繰り返して
 *  振動していた。発動半径を移動判定と同じ0.4にそろえ、押し出し先を
 *  0.45にして、押し続けてもその場で止まる形にする。押し出す側は、
 *  プレイヤーの中心が壁の範囲内にあるときは来た側(lastPlayerSide)を
 *  使い、入力と逆向きに押し出されないようにする。 */
function shovePlayerOutOfMovingWall(wall: MovingChocolateWall): void {
  const player = (typeof window !== 'undefined') ? window.player : null;
  if (!player || !wall.colliderActive) return;
  const r = 0.4; // 移動判定(collidesWithWalls)と同じ半径
  const out = 0.45; // 押し出し先(面からの距離)。移動判定の半径より少しだけ外
  const c = wall.collider;
  const px = player.position.x, pz = player.position.z;
  const closestX = Math.max(c.minX, Math.min(px, c.maxX));
  const closestZ = Math.max(c.minZ, Math.min(pz, c.maxZ));
  const dx = px - closestX, dz = pz - closestZ;
  if (dx * dx + dz * dz >= r * r) return; // 重なっていない
  if (wall.axis === 'x') {
    // 通路は東西。中心が壁の範囲内なら来た側へ押し戻す
    const side = px < c.minX ? -1 : px > c.maxX ? 1 : (wall.lastPlayerSideX ?? (px <= wall.x ? -1 : 1));
    player.position.x = side < 0 ? c.minX - out : c.maxX + out;
  } else {
    const side = pz < c.minZ ? -1 : pz > c.maxZ ? 1 : (wall.lastPlayerSideZ ?? (pz <= wall.z ? -1 : 1));
    player.position.z = side < 0 ? c.minZ - out : c.maxZ + out;
  }
  if (!wall.shoveToastShown) {
    wall.shoveToastShown = true;
    if (typeof window.showToast === 'function') window.showToast('チョコの壁に押し出された');
  }
  if (typeof SFX !== 'undefined' && typeof SFX.chocoThud === 'function') SFX.chocoThud();
}

/** 動くチョコ壁に重なった敵を押し出す (2026/12/03 追加・小バグM5)。
 * プレイヤーと同じく通路の向きに押し出す。壁が下がれば敵はまた動ける。
 * さまよい先(wanderTarget)も一緒に移し、押し出された直後に壁のセルへ戻らないようにする。 */
function shoveEnemiesOutOfMovingWall(wall: MovingChocolateWall): void {
  if (!wall.colliderActive || typeof enemies === 'undefined') return;
  const c = wall.collider;
  const r = 0.5; // 敵の半径(移動判定と同じ 0.5)
  for (const enemy of enemies) {
    if (!enemy || !enemy.alive || !enemy.mesh) continue;
    const px = enemy.mesh.position.x, pz = enemy.mesh.position.z;
    const closestX = Math.max(c.minX, Math.min(px, c.maxX));
    const closestZ = Math.max(c.minZ, Math.min(pz, c.maxZ));
    const dx = px - closestX, dz = pz - closestZ;
    if (dx * dx + dz * dz >= r * r) continue; // 重なっていない
    if (wall.axis === 'x') {
      enemy.mesh.position.x = (px <= wall.x) ? c.minX - r - 0.05 : c.maxX + r + 0.05;
    } else {
      enemy.mesh.position.z = (pz <= wall.z) ? c.minZ - r - 0.05 : c.maxZ + r + 0.05;
    }
    if (enemy.wanderTarget) {
      enemy.wanderTarget.x = enemy.mesh.position.x;
      enemy.wanderTarget.z = enemy.mesh.position.z;
    }
  }
}

/** 動くチョコ壁を置ける通路の狭所(セルとセルの間の辺)を探す。
 *  条件: 辺が開いていて、両側のセルが「まっすぐな廊下」(開いている壁が南北だけ・または東西だけ)。
 *  部屋の中や曲がり角は対象外(壁があっても回り込めて脅かしにならないため)。
 *  スタートと最奥(ボス付近)の近くは避ける。 */
function findMovingChocoWallCandidates(grid: MazeCell[][], cols: number, rows: number, startR: number = 0, startC: number = 0, hotspots: Array<{ r: number; c: number }> = []): Array<{ r: number; c: number; dir: 'E' | 'S' }> {
  const candidates: Array<{ r: number; c: number; dir: 'E' | 'S' }> = [];
  if (!grid) return candidates;
  const cellAt = (r: number, c: number): MazeCell | null =>
    (grid[r] && grid[r][c]) ? grid[r][c]! : null;
  const isStraightCorridor = (r: number, c: number): boolean => {
    const cell = cellAt(r, c);
    if (!cell || !cell.walls) return false;
    const w = cell.walls;
    const ns = w.N === false && w.S === false && w.E === true && w.W === true;
    const ew = w.E === false && w.W === false && w.N === true && w.S === true;
    return ns || ew;
  };
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (c + 1 < cols) {
        const a = cellAt(r, c), b = cellAt(r, c + 1);
        if (a && b && a.walls && b.walls && a.walls.E === false && b.walls.W === false
            && isStraightCorridor(r, c) && isStraightCorridor(r, c + 1)) {
          candidates.push({ r, c, dir: 'E' });
        }
      }
      if (r + 1 < rows) {
        const a = cellAt(r, c), b = cellAt(r + 1, c);
        if (a && b && a.walls && b.walls && a.walls.S === false && b.walls.N === false
            && isStraightCorridor(r, c) && isStraightCorridor(r + 1, c)) {
          candidates.push({ r, c, dir: 'S' });
        }
      }
    }
  }
  const far = (typeof findFarthestCell === 'function') ? findFarthestCell(grid, cols, rows, startR, startC) : null;
  // 2026/12/11 修正(配置重なり): 実ゴール/固定宝箱セルに触れる辺には動くチョコ壁を置かない
  // (門前を塞いで門と重なって見えるのを防ぐ)。辺の両側のセルで判定する。
  const hotspotList = Array.isArray(hotspots) ? hotspots : [];
  const nearHotspot = (r: number, c: number): boolean =>
    hotspotList.some(h => Math.max(Math.abs(r - h.r), Math.abs(c - h.c)) < 2);
  return candidates.filter(cd => {
    const dStart = Math.max(Math.abs(cd.r - startR), Math.abs(cd.c - startC));
    if (dStart < 2) return false;
    if (far) {
      const dFar = Math.max(Math.abs(cd.r - far.r), Math.abs(cd.c - far.c));
      if (dFar < 2) return false;
    }
    if (nearHotspot(cd.r, cd.c)) return false;
    if (cd.dir === 'E' ? nearHotspot(cd.r, cd.c + 1) : nearHotspot(cd.r + 1, cd.c)) return false;
    return true;
  });
}

/** 辺の位置をワールド座標に直す。'E'=セル(r,c)と(r,c+1)の間、'S'=セル(r,c)と(r+1,c)の間。
 *  axis は通路の方向('x'=東西の通路、'z'=南北の通路)。 */
function movingChocoWallEdgePosition(r: number, c: number, dir: 'E' | 'S'): { x: number; z: number; axis: 'x' | 'z' } {
  const cell = typeof window.CELL === 'number' ? window.CELL : 4;
  if (dir === 'E') return { x: cellToWorldX(c) + cell / 2, z: cellToWorldZ(r), axis: 'x' };
  return { x: cellToWorldX(c), z: cellToWorldZ(r) + cell / 2, axis: 'z' };
}

/** 今のフロアに動くチョコ壁を置く。resetExploration() から呼ぶ。
 *  対象外のステージ・候補が無いフロアでは何もしない。 */
function spawnMovingChocolateWallsForStage(grid: MazeCell[][], startR: number = 0, startC: number = 0, hotspots: Array<{ r: number; c: number }> = []): void {
  clearMovingChocolateWalls();
  const stageNo = typeof currentStageNo === 'number' ? currentStageNo : 1;
  if (MOVING_CHOCO_WALL_STAGES.indexOf(stageNo) < 0) return;
  if (!grid) return;
  if (typeof isCurrentVillage !== 'undefined' && isCurrentVillage) return;
  if (stageNo !== movingChocoWallLastStageNo) {
    movingChocoWallFloorCounter = 0;
    movingChocoWallLastStageNo = stageNo;
  }
  const floorIdx = movingChocoWallFloorCounter++;
  const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 15;
  const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 15;
  const candidates = findMovingChocoWallCandidates(grid, cols, rows, startR, startC, hotspots);
  if (candidates.length === 0) return;
  // 決定的な選択(シード付き乱数を使わない。乱数の流れを変えないため)
  const pickIdx = (stageNo * 31 + floorIdx * 17) % candidates.length;
  const pick = candidates[pickIdx]!;
  const pos = movingChocoWallEdgePosition(pick.r, pick.c, pick.dir);
  // 開いた状態から始める(入った直後に壁が閉じていて驚かないように)
  const startT = (stageNo * 521 + floorIdx * 377) % 2400;
  for (let i = 0; i < MOVING_CHOCO_WALL_COUNT_PER_FLOOR; i++) {
    spawnMovingChocolateWall(pos.x, pos.z, pos.axis, startT);
  }
}

/** 動くチョコ壁を全部片付ける(ステージ切り替え時。clearStageObjects() から呼ぶ)。
 *  メッシュは stageDecorations 経由でも消えるが、ここで配列と当たり判定も片付ける。 */
function clearMovingChocolateWalls(): void {
  if (movingChocolateWalls.length === 0) return;
  const scene = (typeof window !== 'undefined') ? window.scene : null;
  for (const wall of movingChocolateWalls) {
    if (wall.colliderActive && typeof mazeWallColliders !== 'undefined') {
      mazeWallColliders = mazeWallColliders.filter(c => c !== wall.collider);
    }
    wall.colliderActive = false;
    if (scene) {
      scene.remove(wall.group);
      if (wall.groove) scene.remove(wall.groove);
    }
    if (typeof disposeStageGeometry === 'function') {
      disposeStageGeometry(wall.group);
      if (wall.groove) disposeStageGeometry(wall.groove);
    }
    if (typeof stageDecorations !== 'undefined') {
      stageDecorations = stageDecorations.filter(d => d !== wall.group && d !== wall.groove);
    }
  }
  movingChocolateWalls = [];
}

/** 動くチョコ壁の毎フレーム更新。main.ts のフィールド探索分岐から呼ぶ
 *  (会話・メニュー表示中はその分岐に入らないので、壁は自然に止まる)。 */
function updateMovingChocolateWalls(dt: number): void {
  if (movingChocolateWalls.length === 0) return;
  if (typeof currentMapMode !== 'undefined' && currentMapMode !== 'stage') return;
  if (typeof isCurrentVillage !== 'undefined' && isCurrentVillage) return;
  const dtMs = Math.max(0, Math.min(dt, 0.1)) * 1000;
  const player = (typeof window !== 'undefined') ? window.player : null;
  for (const wall of movingChocolateWalls) {
    wall.t += dtMs;
    const state = movingChocoWallPhaseAt(wall.t);
    const prevPhase = wall.phase;
    wall.phase = state.phase;
    wall.fraction = state.fraction;
    // 上がり具合をメッシュに反映(グループを上下させる)。警告中は横に震える
    // ループ46: 見た目は包絡の visualFraction、判定は fraction のまま
    const baseY = -wall.wallH * (1 - state.visualFraction);
    let jx = 0, jz = 0;
    if (state.shaking) {
      const sh = Math.sin(wall.t * 0.045) * 0.06 * state.shakeAmp;
      if (wall.axis === 'x') jz = sh; else jx = sh;
    }
    wall.group.position.set(wall.x + jx, baseY, wall.z + jz);
    // 当たり判定の出し入れ(迷宮の壁と同じ mazeWallColliders に入れる)
    const wantActive = movingChocoWallColliderActive(state.fraction);
    if (wantActive && !wall.colliderActive) {
      wall.colliderActive = true;
      if (typeof mazeWallColliders !== 'undefined' && mazeWallColliders.indexOf(wall.collider) < 0) {
        mazeWallColliders.push(wall.collider);
      }
    } else if (!wantActive && wall.colliderActive) {
      wall.colliderActive = false;
      if (typeof mazeWallColliders !== 'undefined') {
        mazeWallColliders = mazeWallColliders.filter(c => c !== wall.collider);
      }
    }
    if (!player) continue;
    const dist = Math.hypot(player.position.x - wall.x, player.position.z - wall.z);
    // 警告フェーズに入った瞬間のゴゴゴ音(プレイヤーが近いときだけ鳴らす)
    if (state.phase === 'warn' && prevPhase !== 'warn' && dist < 9) {
      if (typeof SFX !== 'undefined' && typeof SFX.chocoRumble === 'function') SFX.chocoRumble();
    }
    // せり上がりきった瞬間のドンッ(プレイヤーが近いときだけ鳴らす)
    if (prevPhase === 'rising' && state.phase === 'up' && dist < 12) {
      if (typeof SFX !== 'undefined' && typeof SFX.chocoThud === 'function') SFX.chocoThud();
    }
    // 初めて近づいたときの説明トースト(1フロア1回)
    if (dist < 6 && !wall.introToastShown) {
      wall.introToastShown = true;
      if (typeof window.showToast === 'function') {
        window.showToast('動くチョコの壁。タイミングを見て通る');
      }
    }
    // プレイヤーが来た側を記録する(中心が壁の範囲内にあるときの押し出し先判定用)
    {
      const c = wall.collider;
      if (wall.axis === 'x') {
        if (player.position.x < c.minX) wall.lastPlayerSideX = -1;
        else if (player.position.x > c.maxX) wall.lastPlayerSideX = 1;
      } else {
        if (player.position.z < c.minZ) wall.lastPlayerSideZ = -1;
        else if (player.position.z > c.maxZ) wall.lastPlayerSideZ = 1;
      }
    }
    // 壁に重なったプレイヤー・敵を押し出す
    // (2026/12/03 修正・小バグM5: 敵も押し出す。以前は敵が壁のセルに閉じ込められた)
    if (wall.colliderActive) {
      shovePlayerOutOfMovingWall(wall);
      shoveEnemiesOutOfMovingWall(wall);
    }
  }
}
if (typeof window !== 'undefined') {
  (window as any).spawnMovingChocolateWallsForStage = spawnMovingChocolateWallsForStage;
  (window as any).updateMovingChocolateWalls = updateMovingChocolateWalls;
  (window as any).movingChocoWallPhaseAt = movingChocoWallPhaseAt;
}

/* =========================================================
   驚き要素5つ (2026/12/03 追加 dj)
   チョコ壁(dh)と同じ感じの、迷宮の脅かし・驚きを増やす仕掛け5つ。
   1 壁から飛び出す敵(擬態): 壁に化けた板チョコ。近づくと飛び出して戦闘に。
     倒すと抜け道が開く(壁だった場所のグリッドの壁を外してあるため)。
     見分けのヒントは、たまにパッと開く目と、壁のひび割れ。
   2 落とし穴: ひび割れた床(1階だけに置く)。踏むと落ちて、ふりだし
     (スタート地点)に戻される。1階の下には階が無いため、2かいへ上がる
     ことはない(2026/12/07 修正: 以前は2かいのセットアップを呼んでいて、
     穴に落ちると2かいへ上がってしまっていた)。
     2かいがあるステージでは、落ちた先(スタート地点の近く)に宝箱が1つ置いてある。
   3 動く床(チョコの川): 流れるチョコの床。立っていると勝手に運ばれる。
   4 敵の大群: 行き止まりに入ると、弱い敵が4〜5体いっきに湧いて囲んでくる。
     囲まれても逃げられる(敵は通常の速さで、戦闘からも逃げられる)。
   5 偽の出口: 本物のゲートそっくりの偽物。入るとスタート地点に戻される。
     見分けのヒントは、扉・看板の色のわずかな違いと、梁・手すりの傾き。
   6 食べ物の雨(2026/12/10 追加): 30秒間、栄養の拾い物が最大20個降る。
     キャッチすると栄養が胃袋に入る(胃袋の上限3で自然に頭打ちになる)。
   7 お菓子の家(2026/12/10 追加): 壁を食べると栄養が入る。3回食べると
     魔女(そのステージ帯の敵)が現れて逃走不可のイベント戦になる。
     6と7は1回の入場でどちらか1つまで(決定的に選ぶ。残りは無し)。
   配置は resetExploration() から spawnSurpriseElementsForStage() が呼ぶ。
   決定的(ステージ番号とフロア回数からの計算)で、シード付き乱数を消費しない。
   (チョコ壁と同じ理由。配置の選択に Math.random は使わない。
   ただし戦闘が始まった後の敵の種類選びなど、スポーン後の実行時は Math.random を使う)
   階数は resetExploration() のラベル('ステージ2 (1かい)' / '(2かい)')で判定する
   (カウンターだと再訪時にずれるため。ラベルなら再訪しても安定する)。
--------------------------------------------------------- */

/** 驚き要素を置くステージ。チョコ壁と同じグリッド迷路のメインステージ。
 *  ステージ1はチュートリアルなので置かない。4・9・10・12は別形式のマップ、
 *  イベントステージは今回対象外(チョコ壁と同じ)。 */
const SURPRISE_STAGES: number[] = [2, 3, 5, 6, 7, 8, 11, 13, 14, 15, 16];
/** 壁ミミック: 近づいたら飛び出す距離 */
const WALL_MIMIC_TRIGGER_DIST = 2.6;
/** 壁ミミック(板チョコ)の追跡速度。2026/12/13 変更: 姿が出たら即戦闘ではなく、
 *  プレイヤーが移動できる状態で追ってくる形にした。プレイヤーの最大速度
 *  (歩き4.8×ダッシュ1.45×図鑑ボーナス1.15×晴れ1.05≒8.4)より速く、
 *  ダッシュでも逃げ切れない。出現直後の溜め(WALL_MIMIC_REVEAL_PAUSE_MS)の間に
 *  離れれば、ダッシュで約3秒・歩きで約1秒の追跡になる(実測値の計算は
 *  test/test_choco_wall_chase.js)。 */
const WALL_MIMIC_CHASE_SPEED = 8.8;
/** 壁ミミック: 姿が出てから追い始めるまでの溜め。この間は動かず、接触しても戦闘にならない */
const WALL_MIMIC_REVEAL_PAUSE_MS = 700;
/** 壁ミミック: 板チョコの出現位置を壁の面からプレイヤー側へずらす距離。
 *  壁の当たり判定(厚さ0.5の半分0.25+敵の半径0.65=0.9)より外に出し、
 *  自分の壁に引っかかって追跡が止まらないようにする。 */
const WALL_MIMIC_SPAWN_OFFSET = 1.15;
/** 壁ミミックの目: 4000ms周期で550msだけパッと開く */
const WALL_MIMIC_EYE_PERIOD_MS = 4000;
const WALL_MIMIC_EYE_OPEN_MS = 550;
/** 落とし穴: 踏むと落ちる距離(タイルの中心から)・落下アニメの時間 */
const PITFALL_TRIGGER_DIST = 1.2;
const PITFALL_FALL_MS = 600;
/**
 * 落下の進み具合 (2026/12/16 修正・モーション点検ループ17)。
 * 等速だと踏んだ瞬間に最大速度で沈み始めて粗かった。落下時間と
 * 最終深度は不変のまま、初速0から加速する二乗カーブにする
 * (驚き落とし穴・隠し落とし穴・ステージ3熟れ床・ステージ12罠で共通)。
 */
function pitfallFallEase01(t01: number): number {
  const t = Math.min(1, Math.max(0, t01));
  return t * t;
}
/**
 * 落とし穴の穴の開き具合 (2026/12/16 追加・モーション点検ループ18)。
 * 穴が落下開始の瞬間に最終サイズで二値出現していた。落下の最初の
 * 45%で小さな割れ目から最終サイズまで広げる(落下時間・判定は不変)。
 * t01 は落下進行 0..1、戻り値は穴メッシュの平面スケール。
 */
function pitfallHoleOpen01(t01: number): number {
  const t = Math.min(1, Math.max(0, t01 / 0.45));
  const eased = t * t * (3 - 2 * t);
  // loop56: 開始の割れ目 scale0.15(穴の幅0.33〜0.36)が二値出現して
  // いた。落下の最初の10%だけ包絡を掛ける(t01>=0.1・終端1・落下
  // 時間・判定は従来どおり。驚き/隠し/ステージ3の3系統共通)
  const inK = Math.min(1, Math.max(0, t01) / 0.1);
  return (0.15 + 0.85 * eased) * (inK * inK * (3 - 2 * inK));
}
/** チョコの川: 流れる速さ・幅
 *  2026/12/09 変更: 川の中では移動ベクトルの上流成分を打ち消すため、流速が
 *  歩き(4.8)・ダッシュ(約7.0)より遅くても上流へは進めない。横方向と
 *  下流方向の移動はできる。下流への運搬はこの速さで従来どおり行う。
 *  2026/12/04 変更: 幅を2.2→3.0に広げ、長さも種の2マスから最大4マスまで
 *  廊下の続く限り広げるようにした(配置の決め方は spawnSurpriseElementsForStage)。
 *  2026/12/07 変更: 幅を3.0→3.5に広げた。幅3.0では廊下(幅4)の壁際に床の細い帯が
 *  残り、そこを歩くと川を避けて通る抜け道に見えたため、川の縁を壁際まで届かせる。 */
const CHOCO_RIVER_SPEED = 2.2;
const CHOCO_RIVER_WIDTH = 3.5;
/** チョコの川の最大の長さ(セル数)。種になる2マスのペアから前後に広げる上限 */
const CHOCO_RIVER_MAX_CELLS = 4;
/** 敵の大群: 入ったら湧くまでの距離・湧く数(ステージ11以降は5体) */
const SWARM_TRIGGER_DIST = 1.6;
const SWARM_COUNT_EARLY = 4;
const SWARM_COUNT_LATE = 5;
/** 偽の出口: 近づいたら確認ダイアログが出る距離・離れたら再度聞ける距離 */
const FAKE_EXIT_TRIGGER_DIST = 2.0;
const FAKE_EXIT_RESET_DIST = 3.2;
/** 偽の出口の見分けのヒントの色(本物: 門の石0x4a3028・階段の矢印0x6fd0ff) */
const FAKE_EXIT_DOOR_COLOR = 0xa86bc0;
const FAKE_EXIT_SIGN_COLOR = 0xc080ff;
/** 食べ物の雨: 降る秒数・落とす間隔・最大数・落とし始めの高さ・落下速度。
 *  栄養は胃袋の上限(NUTRIENT_BUFFER_MAX=3)で頭打ちになるため、最大20個
 *  降っても残るのは最後の3個分までで、入手ペースは崩れない。 */
const FOOD_RAIN_DURATION = 30;
const FOOD_RAIN_INTERVAL = 1.5;
const FOOD_RAIN_MAX = 20;
const FOOD_RAIN_START_Y = 6;
const FOOD_RAIN_FALL_SPEED = 4;
/** 食べ物の雨: キャッチできる水平距離と高さ(この高さ以下で近づくと取れる) */
const FOOD_RAIN_COLLECT_DIST = 1.5;
const FOOD_RAIN_COLLECT_MAX_Y = 2.2;
/** 食べ物の雨: 落とすセルの範囲(プレイヤーのセルからチェビシェフ距離でこの以内) */
const FOOD_RAIN_CELL_RADIUS = 2;
/** 食べ物の雨・お菓子の家の栄養5種と色(栄養の順に対応) */
const SURPRISE_NUTRIENTS: Array<'protein' | 'carb' | 'fat' | 'vitamin' | 'mineral'> = ['protein', 'carb', 'fat', 'vitamin', 'mineral'];
const FOOD_RAIN_COLORS: number[] = [0xff5b5b, 0xffd24a, 0xff9d4d, 0x7ddc5b, 0x9d7bff];
/** お菓子の家: 近づいたら聞く距離・離れたら再度聞ける距離・魔女が出るまでの回数 */
const CANDY_HOUSE_TRIGGER_DIST = 2.0;
const CANDY_HOUSE_RESET_DIST = 3.2;
const CANDY_HOUSE_MAX_BITES = 3;

interface WallMimic {
  group: any;
  eyes: any[];
  collider: MazeWallCollider;
  x: number;
  z: number;
  axis: 'x' | 'z';
  edge: { r: number; c: number; dir: 'E' | 'S' };
  enemy: any | null;
  popped: boolean;
  defeated: boolean;
  eyePhase: number;
  introToastShown: boolean;
  peelT?: number;   // 剥がれ演出の進行(0..1)。終わるまで壁の見た目を残す
  peelSide?: number; // プレイヤーがいる側(-1/1)
}
interface Pitfall {
  group: any;
  hole: any;
  x: number;
  z: number;
  r: number;
  c: number;
  used: boolean;
  hintShown: boolean;
}
interface ChocoRiver {
  group: any;
  stripes: any[];
  stripeBase: number[];
  /** 泡(流れに合わせて小さく上下する)。baseY は基準の高さ、phase はずれ */
  bubbles: Array<{ mesh: any; baseY: number; phase: number }>;
  /** 川の全長(ワールド単位)。筋の周回に使う */
  len: number;
  flowT: number;
  x: number;
  z: number;
  axis: 'x' | 'z';
  dirX: number;
  dirZ: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** 川が占めるセル(上流→下流の順。配置検証とデバッグ用) */
  cells: Array<{ r: number; c: number }>;
  hintShown: boolean;
}
interface SwarmZone {
  x: number;
  z: number;
  r: number;
  c: number;
  used: boolean;
}
interface FakeExit {
  group: any;
  mesh: any;
  x: number;
  z: number;
  r: number;
  c: number;
  kind: 'stairs' | 'boss';
  used: boolean;
  promptOpen: boolean;
  promptAnswered: boolean;
}
interface FoodRainDrop {
  mesh: any;
  x: number;
  y: number;
  z: number;
  nutrient: 'protein' | 'carb' | 'fat' | 'vitamin' | 'mineral';
  age: number; // 出現からの秒数(入り包絡用。落下・取得判定は y のまま)
}
interface FoodRainState {
  active: boolean;
  started: boolean;
  elapsed: number;
  spawnTimer: number;
  spawned: number;
  collected: number;
  endToastShown: boolean;
  drops: FoodRainDrop[];
  /** 落としてよいセル(到達できるセルだけ。配置時に決める) */
  cells: Array<{ r: number; c: number }>;
  cols: number;
  rows: number;
}
interface CandyHouse {
  group: any;
  walls: any[];
  x: number;
  z: number;
  r: number;
  c: number;
  stageNo: number;
  bites: number;
  done: boolean;
  promptOpen: boolean;
  promptAnswered: boolean;
  biteAnim?: { wall: any; t: number; fromScale: number; toScale: number } | null;
}

let wallMimics: WallMimic[] = [];
let pitfalls: Pitfall[] = [];
let chocoRivers: ChocoRiver[] = [];
/**
 * チョコの川とベルト(運ぶ床)の向きの競合を避けるための表。
 * ステージ6のセットアップが resetExploration() の前に設定する。
 * キーは `${r},${c}`、値はベルトが運ぶ向き。null は「ベルトの向きが
 * 周期で反転するなど、川を重ねてはいけないセル」を表す。
 * 表が無いフロア(ベルトが無い)では競合判定をしない。
 */
let chocoRiverBeltDirs: Map<string, { dx: number; dz: number } | null> | null = null;
function setChocoRiverBeltDirs(map: Map<string, { dx: number; dz: number } | null> | null): void {
  chocoRiverBeltDirs = map;
}
if (typeof window !== 'undefined') (window as any).setChocoRiverBeltDirs = setChocoRiverBeltDirs;

/**
 * 川の流れがベルトの向きと競合するか (純粋関数)。
 * 川のセルがベルトのセルと重なり、ベルトの向きが川の流れと違う
 * (または重ね禁止の null) 場合は競合。向きが同じ重なりは競合しない
 * (ステージ6・1階の行2のように、川とベルトが同じ向きに運ぶ区間)。
 */
function chocoRiverConflictsBelt(
  cells: Array<{ r: number; c: number }>,
  axis: 'x' | 'z',
  dirSign: 1 | -1,
  beltDirs: Map<string, { dx: number; dz: number } | null> | null
): boolean {
  if (!beltDirs) return false;
  const flowX = axis === 'x' ? dirSign : 0;
  const flowZ = axis === 'z' ? dirSign : 0;
  for (const cell of cells) {
    const key = `${cell.r},${cell.c}`;
    if (!beltDirs.has(key)) continue;
    const beltDir = beltDirs.get(key);
    if (!beltDir) return true;
    if (beltDir.dx !== flowX || beltDir.dz !== flowZ) return true;
  }
  return false;
}
if (typeof window !== 'undefined') (window as any).chocoRiverConflictsBelt = chocoRiverConflictsBelt;
let swarmZones: SwarmZone[] = [];
let fakeExits: FakeExit[] = [];
let foodRain: FoodRainState | null = null;
let candyHouses: CandyHouse[] = [];
/** 落下中の状態(落とし穴)。落下中は他の驚き要素を判定しない */
let pitfallFallState: { pitfall: Pitfall; t: number; phase: 'dropping' | 'transitioning' } | null = null;
/** 今のフロアのスタート地点(偽の出口・落とし穴の戻り先) */
let surpriseStartR = 0;
let surpriseStartC = 0;

/** ステージラベルから階数を返す。'2かい' が入っていれば2階(1)、それ以外は1階(0)。
 *  (カウンターだと再訪時にずれるため、ラベルで判定する) */
function surpriseFloorIdxFromLabel(stageLabel: string): number {
  return (stageLabel && stageLabel.indexOf('2かい') >= 0) ? 1 : 0;
}

/** 決定的な選択(シード付き乱数を使わない。チョコ壁と同じ理由) */
function surprisePick<T>(list: T[], stageNo: number, floorIdx: number, salt: number): T | null {
  if (!list || list.length === 0) return null;
  return list[(stageNo * 31 + floorIdx * 17 + salt) % list.length] ?? null;
}

/** スタート・最奥の近くかどうか(チェビシェフ距離で2未満なら近い) */
function surpriseIsNearHotspot(r: number, c: number, startR: number, startC: number, farR: number, farC: number): boolean {
  const dStart = Math.max(Math.abs(r - startR), Math.abs(c - startC));
  if (dStart < 2) return true;
  const dFar = Math.max(Math.abs(r - farR), Math.abs(c - farC));
  if (dFar < 2) return true;
  return false;
}

/** 壁ミミックの候補: 内部の辺のうち、両側に壁があるもの(抜け道にできる辺)。
 *  スタート・最奥の近くは避ける。 */
function findSurpriseWalledEdges(grid: MazeCell[][], cols: number, rows: number, startR: number, startC: number, farR: number, farC: number): Array<{ r: number; c: number; dir: 'E' | 'S' }> {
  const edges: Array<{ r: number; c: number; dir: 'E' | 'S' }> = [];
  if (!grid) return edges;
  // 抜け道は届く場所同士をつなぐ辺だけにする。手組みレイアウトの岩の中の
  // 辺を選ぶとミミックに永遠に会えず、片側だけ届く辺では倒した先が岩の
  // 中の行き止まりになるため、両側とも到達できる辺に絞る(2026-12-10)。
  const reachable = surpriseReachableCells(grid, cols, rows, startR, startC);
  const cellAt = (r: number, c: number): MazeCell | null => (grid[r] && grid[r][c]) ? grid[r][c]! : null;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (c + 1 < cols) {
        const a = cellAt(r, c), b = cellAt(r, c + 1);
        if (a && b && a.walls && b.walls && a.walls.E === true && b.walls.W === true
            && reachable.has(`${r},${c}`) && reachable.has(`${r},${c + 1}`)
            && !surpriseIsNearHotspot(r, c, startR, startC, farR, farC)
            && !surpriseIsNearHotspot(r, c + 1, startR, startC, farR, farC)) {
          edges.push({ r, c, dir: 'E' });
        }
      }
      if (r + 1 < rows) {
        const a = cellAt(r, c), b = cellAt(r + 1, c);
        if (a && b && a.walls && b.walls && a.walls.S === true && b.walls.N === true
            && reachable.has(`${r},${c}`) && reachable.has(`${r + 1},${c}`)
            && !surpriseIsNearHotspot(r, c, startR, startC, farR, farC)
            && !surpriseIsNearHotspot(r + 1, c, startR, startC, farR, farC)) {
          edges.push({ r, c, dir: 'S' });
        }
      }
    }
  }
  return edges;
}

/** スタートから格子の壁を辿って到達できるセル集合。
 *  手組みレイアウト(ステージ6の2階など)には開いていないセル(壁4方向)が
 *  残るため、配置候補は到達できるセルだけに絞る。届かない場所に宝箱や
 *  驚き要素を置かないための共通ガード(2026-12-10、夜の宝箱が岩の中に
 *  出た実例への対処)。 */
function surpriseReachableCells(grid: MazeCell[][], cols: number, rows: number, startR: number, startC: number): Set<string> {
  const seen = new Set<string>();
  if (!grid || !grid[startR] || !grid[startR][startC]) return seen;
  const dirs: Array<[number, number, 'N' | 'S' | 'E' | 'W', 'N' | 'S' | 'E' | 'W']> = [
    [-1, 0, 'N', 'S'], [1, 0, 'S', 'N'], [0, -1, 'W', 'E'], [0, 1, 'E', 'W'],
  ];
  const q: Array<[number, number]> = [[startR, startC]];
  seen.add(`${startR},${startC}`);
  while (q.length) {
    const [r, c] = q.pop()!;
    const cell = grid[r]![c]!;
    if (!cell || !cell.walls) continue;
    for (const [dr, dc, w, ow] of dirs) {
      const nr = r + dr, nc = c + dc;
      if (nr < 0 || nc < 0 || nr >= rows || nc >= cols || seen.has(`${nr},${nc}`)) continue;
      const next = grid[nr]![nc]!;
      if (!next || !next.walls) continue;
      if (cell.walls[w] || next.walls[ow]) continue;
      seen.add(`${nr},${nc}`);
      q.push([nr, nc]);
    }
  }
  return seen;
}

/** 行き止まりのセル(3方向が壁)。スタート・最奥の近くは避ける。
 *  (大群のゾーンと偽の出口の置き場所。トレーナー・仲良し2人組と同じ選び方)
 *  スタートから到達できるセルだけを候補にする。 */
function findSurpriseDeadEnds(grid: MazeCell[][], cols: number, rows: number, startR: number, startC: number, farR: number, farC: number): Array<{ r: number; c: number }> {
  const deadEnds: Array<{ r: number; c: number }> = [];
  if (!grid) return deadEnds;
  const reachable = surpriseReachableCells(grid, cols, rows, startR, startC);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (surpriseIsNearHotspot(r, c, startR, startC, farR, farC)) continue;
      if (!reachable.has(`${r},${c}`)) continue;
      const cell = grid[r]![c]!;
      if (!cell || !cell.walls) continue;
      const wallCount = (['N', 'S', 'E', 'W'] as const).filter(d => cell.walls[d]).length;
      if (wallCount >= 3) deadEnds.push({ r, c });
    }
  }
  return deadEnds;
}

/** まっすぐな廊下のセル。orient は開いている方向('ns'=南北に開いている / 'ew'=東西に開いている)。
 *  (落とし穴の置き場所。チョコ壁の findMovingChocoWallCandidates と同じ考え方) */
function findSurpriseCorridorCells(grid: MazeCell[][], cols: number, rows: number, startR: number, startC: number, farR: number, farC: number): Array<{ r: number; c: number; orient: 'ns' | 'ew' }> {
  const cells: Array<{ r: number; c: number; orient: 'ns' | 'ew' }> = [];
  if (!grid) return cells;
  const reachable = surpriseReachableCells(grid, cols, rows, startR, startC);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (surpriseIsNearHotspot(r, c, startR, startC, farR, farC)) continue;
      if (!reachable.has(`${r},${c}`)) continue;
      const cell = grid[r]![c]!;
      if (!cell || !cell.walls) continue;
      const w = cell.walls;
      const ns = w.N === false && w.S === false && w.E === true && w.W === true;
      const ew = w.E === false && w.W === false && w.N === true && w.S === true;
      if (ns) cells.push({ r, c, orient: 'ns' });
      else if (ew) cells.push({ r, c, orient: 'ew' });
    }
  }
  return cells;
}

/** チョコの川の候補: 隣り合う2つの直線廊下セル(同じ向き)。川は2マス分流れる。
 *  r2/c2 は2つ目のセル。axis は川の流れる方向('x'=東西に流れる / 'z'=南北に流れる)。 */
function findSurpriseRiverCorridors(grid: MazeCell[][], cols: number, rows: number, startR: number, startC: number, farR: number, farC: number): Array<{ r: number; c: number; r2: number; c2: number; axis: 'x' | 'z' }> {
  const pairs: Array<{ r: number; c: number; r2: number; c2: number; axis: 'x' | 'z' }> = [];
  const cells = findSurpriseCorridorCells(grid, cols, rows, startR, startC, farR, farC);
  const keyOf = (r: number, c: number): string => `${r},${c}`;
  const byKey = new Map<string, 'ns' | 'ew'>();
  for (const cd of cells) byKey.set(keyOf(cd.r, cd.c), cd.orient);
  for (const cd of cells) {
    if (cd.orient === 'ew' && byKey.get(keyOf(cd.r, cd.c + 1)) === 'ew') {
      pairs.push({ r: cd.r, c: cd.c, r2: cd.r, c2: cd.c + 1, axis: 'x' });
    }
    if (cd.orient === 'ns' && byKey.get(keyOf(cd.r + 1, cd.c)) === 'ns') {
      pairs.push({ r: cd.r, c: cd.c, r2: cd.r + 1, c2: cd.c, axis: 'z' });
    }
  }
  return pairs;
}

/** チョコの川の予備候補: 軸方向に連続して開いている2〜4セルの区間。
 *  まっすぐな廊下セルだけでは戻りループのある候補が無いフロア向けに、
 *  横方向の開口があるセル(T字路・十字路)も含める。横の開口は川への
 *  出入り口になるだけで、流れに逆らえない性質は変わらない。
 *  区間の両端は軸方向の外側へも開いていること(入口と出口があること)。
 *  置けるかどうかは validateChocoRiverPlacement で別途確かめる。 */
function findSurpriseRiverSegments(grid: MazeCell[][], cols: number, rows: number, startR: number, startC: number, farR: number, farC: number, usedCells?: Set<string>): Array<{ axis: 'x' | 'z'; cells: Array<{ r: number; c: number }> }> {
  const segments: Array<{ axis: 'x' | 'z'; cells: Array<{ r: number; c: number }> }> = [];
  if (!grid) return segments;
  const cellAt = (r: number, c: number): MazeCell | null => (r >= 0 && r < rows && c >= 0 && c < cols && grid[r] && grid[r][c]) ? grid[r][c]! : null;
  const isOpen = (r1: number, c1: number, r2: number, c2: number): boolean => {
    const a = cellAt(r1, c1), b = cellAt(r2, c2);
    if (!a || !b || !a.walls || !b.walls) return false;
    if (r2 === r1 - 1 && c2 === c1) return a.walls.N === false && b.walls.S === false;
    if (r2 === r1 + 1 && c2 === c1) return a.walls.S === false && b.walls.N === false;
    if (r2 === r1 && c2 === c1 - 1) return a.walls.W === false && b.walls.E === false;
    if (r2 === r1 && c2 === c1 + 1) return a.walls.E === false && b.walls.W === false;
    return false;
  };
  for (const axis of ['x', 'z'] as const) {
    const stepR = axis === 'z' ? 1 : 0;
    const stepC = axis === 'x' ? 1 : 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        for (let len = 2; len <= CHOCO_RIVER_MAX_CELLS; len++) {
          const cells: Array<{ r: number; c: number }> = [];
          let ok = true;
          for (let i = 0; i < len; i++) {
            const rr = r + stepR * i, cc = c + stepC * i;
            if (!cellAt(rr, cc)) { ok = false; break; }
            if (surpriseIsNearHotspot(rr, cc, startR, startC, farR, farC)) { ok = false; break; }
            if (usedCells && usedCells.has(`${rr},${cc}`)) { ok = false; break; }
            cells.push({ r: rr, c: cc });
          }
          if (!ok) continue;
          for (let i = 0; i + 1 < len; i++) {
            if (!isOpen(cells[i]!.r, cells[i]!.c, cells[i + 1]!.r, cells[i + 1]!.c)) { ok = false; break; }
          }
          if (!ok) continue;
          const head = cells[0]!, tail = cells[len - 1]!;
          if (!isOpen(head.r, head.c, head.r - stepR, head.c - stepC)) continue;
          if (!isOpen(tail.r, tail.c, tail.r + stepR, tail.c + stepC)) continue;
          segments.push({ axis, cells });
        }
      }
    }
  }
  return segments;
}

/** ステージに2かいがあるか(setupStageNFloor2 が定義されているか) */
function surpriseHasFloor2(stageNo: number): boolean {
  return typeof (window as any)['setupStage' + stageNo + 'Floor2'] === 'function';
}

/** 大群で湧く敵の数。ステージ11以降は5体、それ以外は4体 */
function surpriseSwarmCount(stageNo: number): number {
  return stageNo >= 11 ? SWARM_COUNT_LATE : SWARM_COUNT_EARLY;
}

/** 大群・壁ミミックの敵プール。そのステージの雑魚プールを使う(無ければ既定値) */
function surpriseSwarmPool(stageNo: number): number[] {
  const pools = (typeof window !== 'undefined') ? (window as any).STAGE_MOB_TYPE_IDX : null;
  const pool = pools ? pools[stageNo] : null;
  return (pool && pool.length) ? pool.slice() : [0, 1, 2, 3, 4];
}

/** 食べ物の雨 / お菓子の家のどちらが出るか(決定的)。
 *  1回の入場でどちらか1つまで。3分の1のフロアはどちらも出ない。
 *  既存の驚き要素5つとは別枠で、セルは usedCells で競合を避ける。 */
function surpriseEventKindForFloor(stageNo: number, floorIdx: number): 'rain' | 'candyHouse' | null {
  const v = (stageNo * 31 + floorIdx * 17 + 97) % 3;
  if (v === 0) return 'rain';
  if (v === 1) return 'candyHouse';
  return null;
}

/** 到達できる開いたセル(スタート・最奥の近くを除く)。
 *  食べ物の雨の落とし先と、お菓子の家の予備の置き場所に使う。 */
function findSurpriseOpenCells(grid: MazeCell[][], cols: number, rows: number, startR: number, startC: number, farR: number, farC: number): Array<{ r: number; c: number }> {
  const cells: Array<{ r: number; c: number }> = [];
  if (!grid) return cells;
  const reachable = surpriseReachableCells(grid, cols, rows, startR, startC);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!reachable.has(`${r},${c}`)) continue;
      if (surpriseIsNearHotspot(r, c, startR, startC, farR, farC)) continue;
      cells.push({ r, c });
    }
  }
  return cells;
}

/** お菓子の家の魔女の敵タイプ番号。そのステージ帯の雑魚プールから
 *  一番HPが高いものを選ぶ(決定的。同点はプールの先頭側)。新規の数値は作らない。 */
function pickCandyWitchTypeIdx(stageNo: number, types: any[]): number {
  if (!types || types.length === 0) return -1;
  const pool = surpriseSwarmPool(stageNo).filter(idx => types[idx]);
  if (pool.length === 0) return -1;
  let best = pool[0]!;
  let bestHp = -1;
  for (const idx of pool) {
    const hp = (types[idx] && typeof types[idx].baseHp === 'number') ? types[idx].baseHp : 0;
    if (hp > bestHp) { bestHp = hp; best = idx; }
  }
  return best;
}

/** 食べ物の雨を落とすセル。プレイヤーのセルの近く(チェビシェフ距離
 *  FOOD_RAIN_CELL_RADIUS 以内)にある到達セルから選ぶ。近くに無ければ
 *  一番近い到達セル。cells は到達できるセルだけを渡すこと(純粋関数)。 */
function foodRainDropCell(cells: Array<{ r: number; c: number }>, playerR: number, playerC: number, rand: () => number): { r: number; c: number } | null {
  if (!cells || cells.length === 0) return null;
  const near = cells.filter(cell => Math.max(Math.abs(cell.r - playerR), Math.abs(cell.c - playerC)) <= FOOD_RAIN_CELL_RADIUS);
  if (near.length > 0) return near[Math.floor(rand() * near.length)] ?? near[0]!;
  let best = cells[0]!;
  let bestDist = Infinity;
  for (const cell of cells) {
    const d = Math.max(Math.abs(cell.r - playerR), Math.abs(cell.c - playerC));
    if (d < bestDist) { bestDist = d; best = cell; }
  }
  return best;
}

/** 食べ物の雨をキャッチできるか(純粋関数)。水平距離が近く、
 *  高さがキャッチできる範囲まで下りていること。 */
function foodRainCanCollect(dropX: number, dropY: number, dropZ: number, playerX: number, playerZ: number): boolean {
  if (dropY > FOOD_RAIN_COLLECT_MAX_Y || dropY < 0) return false;
  const dx = dropX - playerX;
  const dz = dropZ - playerZ;
  return Math.sqrt(dx * dx + dz * dz) < FOOD_RAIN_COLLECT_DIST;
}

/** ワールド座標からセルを求める(placementCellFromWorld と同じ式の局所版) */
function surpriseCellFromWorld(x: number, z: number, cols: number, rows: number): { r: number; c: number } {
  const cellConst = (typeof window !== 'undefined' && typeof window.CELL === 'number') ? window.CELL : 4;
  return {
    c: Math.max(0, Math.min(cols - 1, Math.round(x / cellConst + (cols - 1) / 2))),
    r: Math.max(0, Math.min(rows - 1, Math.round(z / cellConst + (rows - 1) / 2))),
  };
}

/** チョコの川の上にいるかの判定。川の上にいれば流れる方向の単位ベクトルを返す(純粋関数)。 */
function chocoRiverDriftAt(river: ChocoRiver, px: number, pz: number): { dx: number; dz: number } | null {
  if (px < river.minX || px > river.maxX || pz < river.minZ || pz > river.maxZ) return null;
  return { dx: river.dirX, dz: river.dirZ };
}

/** 今のフロアのチョコの川のうち、座標を含む川の流れ方向を返す(無ければ null)。 */
function getChocoRiverDriftAt(px: number, pz: number): { dx: number; dz: number } | null {
  for (const river of chocoRivers) {
    const drift = chocoRiverDriftAt(river, px, pz);
    if (drift) return drift;
  }
  return null;
}

/** 移動ベクトルから上流成分を取り除く(純粋関数)。
 *  drift は流れ方向の単位ベクトル。流れに逆らう成分だけを消し、
 *  横方向と下流方向の成分はそのまま残す。ダッシュでも上流へ進めない。 */
function chocoRiverRemoveUpstreamComponent(moveX: number, moveZ: number, drift: { dx: number; dz: number } | null): { x: number; z: number } {
  if (!drift) return { x: moveX, z: moveZ };
  const along = moveX * drift.dx + moveZ * drift.dz;
  if (along >= 0) return { x: moveX, z: moveZ };
  return { x: moveX - along * drift.dx, z: moveZ - along * drift.dz };
}

/** チョコの川の配置検証結果。ok のときだけ川を置いてよい。 */
interface ChocoRiverPlacementCheck {
  ok: boolean;
  dirSign: 1 | -1;
  upstream: { r: number; c: number };
  downstream: { r: number; c: number };
  startToGoal: boolean;
  startToUpstream: boolean;
  downstreamToStart: boolean;
  downstreamToGoal: boolean;
  reason: string;
}

/** チョコの川を置いてよいか検証する(純粋関数)。
 *  cells は川のセルを軸の+方向順に並べたもの。流れの向きは入口からの
 *  BFS距離が増える向きにそろえる。川の区間を一方通行として扱った
 *  有向グラフで「入口→ゴール」「入口→川の上流端」「川の下流端→入口」
 *  がすべて成立するときだけ ok にする(詰み・取り逃し防止)。
 *  blockedEdgeKeys は壁ミミックの辺など「開いているが通れない」辺
 *  (形式 `${r},${c},E|S`)で、検証では通れないものとして扱う。 */
function validateChocoRiverPlacement(
  grid: MazeCell[][],
  cols: number,
  rows: number,
  startR: number,
  startC: number,
  goalR: number,
  goalC: number,
  cells: Array<{ r: number; c: number }>,
  axis: 'x' | 'z',
  blockedEdgeKeys?: Set<string>
): ChocoRiverPlacementCheck {
  const first = cells[0] ?? { r: startR, c: startC };
  const last = cells[cells.length - 1] ?? first;
  const fail = (reason: string, partial?: Partial<ChocoRiverPlacementCheck>): ChocoRiverPlacementCheck => ({
    ok: false, dirSign: 1, upstream: first, downstream: last,
    startToGoal: false, startToUpstream: false, downstreamToStart: false, downstreamToGoal: false,
    reason, ...(partial ?? {}),
  });
  if (!grid || cells.length < 2) return fail('cells-too-short');
  const inBounds = (r: number, c: number): boolean => r >= 0 && r < rows && c >= 0 && c < cols;
  const cellAt = (r: number, c: number): MazeCell | null => (inBounds(r, c) && grid[r] && grid[r][c]) ? grid[r][c]! : null;
  const edgeKey = (r1: number, c1: number, r2: number, c2: number): string => {
    if (r2 === r1 && c2 === c1 + 1) return `${r1},${c1},E`;
    if (r2 === r1 && c2 === c1 - 1) return `${r2},${c2},E`;
    if (c2 === c1 && r2 === r1 + 1) return `${r1},${c1},S`;
    if (c2 === c1 && r2 === r1 - 1) return `${r2},${c2},S`;
    return '';
  };
  const isOpenEdge = (r1: number, c1: number, r2: number, c2: number): boolean => {
    const a = cellAt(r1, c1), b = cellAt(r2, c2);
    if (!a || !b || !a.walls || !b.walls) return false;
    if (blockedEdgeKeys && blockedEdgeKeys.has(edgeKey(r1, c1, r2, c2))) return false;
    if (r2 === r1 - 1 && c2 === c1) return a.walls.N === false && b.walls.S === false;
    if (r2 === r1 + 1 && c2 === c1) return a.walls.S === false && b.walls.N === false;
    if (r2 === r1 && c2 === c1 - 1) return a.walls.W === false && b.walls.E === false;
    if (r2 === r1 && c2 === c1 + 1) return a.walls.E === false && b.walls.W === false;
    return false;
  };
  const dirs = [{ dr: -1, dc: 0 }, { dr: 1, dc: 0 }, { dr: 0, dc: -1 }, { dr: 0, dc: 1 }];
  // 川のセル列の形(直線・隣接・開口)を確かめる
  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i]!;
    if (!cellAt(cell.r, cell.c)) return fail('cell-out-of-bounds');
    if (i > 0) {
      const prev = cells[i - 1]!;
      const stepOk = axis === 'x'
        ? (cell.r === prev.r && cell.c === prev.c + 1)
        : (cell.c === prev.c && cell.r === prev.r + 1);
      if (!stepOk) return fail('cells-not-straight');
      if (!isOpenEdge(prev.r, prev.c, cell.r, cell.c)) return fail('cells-not-connected');
    }
  }
  // 入口からのBFS距離(無向)で流れの向きを決める
  const dist: number[][] = [];
  for (let r = 0; r < rows; r++) dist.push(new Array(cols).fill(-1));
  if (!cellAt(startR, startC) || !cellAt(goalR, goalC)) return fail('start-or-goal-missing');
  dist[startR]![startC] = 0;
  const queue: Array<{ r: number; c: number }> = [{ r: startR, c: startC }];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const d of dirs) {
      const nr = cur.r + d.dr, nc = cur.c + d.dc;
      if (!inBounds(nr, nc) || dist[nr]![nc] !== -1) continue;
      if (!isOpenEdge(cur.r, cur.c, nr, nc)) continue;
      dist[nr]![nc] = dist[cur.r]![cur.c]! + 1;
      queue.push({ r: nr, c: nc });
    }
  }
  if (dist[goalR]![goalC] === -1) return fail('goal-unreachable-undirected');
  const dists = cells.map(cell => dist[cell.r]![cell.c]!);
  if (dists.some(d => d === -1)) return fail('river-cell-unreachable');
  let increasing = true, decreasing = true;
  for (let i = 1; i < dists.length; i++) {
    if (!(dists[i]! > dists[i - 1]!)) increasing = false;
    if (!(dists[i]! < dists[i - 1]!)) decreasing = false;
  }
  if (!increasing && !decreasing) return fail('flow-not-toward-goal');
  const dirSign: 1 | -1 = increasing ? 1 : -1;
  const upstream = dirSign === 1 ? first : last;
  const downstream = dirSign === 1 ? last : first;
  // 川を一方通行として扱った有向グラフの到達判定
  const riverSet = new Set(cells.map(cell => `${cell.r},${cell.c}`));
  const directedStep = (r: number, c: number, dr: number, dc: number): boolean => {
    const nr = r + dr, nc = c + dc;
    if (!inBounds(nr, nc)) return false;
    if (!isOpenEdge(r, c, nr, nc)) return false;
    const touchesRiver = riverSet.has(`${r},${c}`) || riverSet.has(`${nr},${nc}`);
    if (touchesRiver) {
      const alongAxis = axis === 'x' ? (dr === 0 && dc !== 0) : (dc === 0 && dr !== 0);
      if (alongAxis) {
        const stepSign = axis === 'x' ? dc : dr;
        if (stepSign !== dirSign) return false; // 上流へは進めない
      }
    }
    return true;
  };
  const directedReachable = (fromR: number, fromC: number, toR: number, toC: number): boolean => {
    if (fromR === toR && fromC === toC) return true;
    const seen = new Set<string>([`${fromR},${fromC}`]);
    const q: Array<{ r: number; c: number }> = [{ r: fromR, c: fromC }];
    while (q.length) {
      const cur = q.shift()!;
      for (const d of dirs) {
        if (!directedStep(cur.r, cur.c, d.dr, d.dc)) continue;
        const nr = cur.r + d.dr, nc = cur.c + d.dc;
        const key = `${nr},${nc}`;
        if (seen.has(key)) continue;
        if (nr === toR && nc === toC) return true;
        seen.add(key);
        q.push({ r: nr, c: nc });
      }
    }
    return false;
  };
  const startToGoal = directedReachable(startR, startC, goalR, goalC);
  const startToUpstream = directedReachable(startR, startC, upstream.r, upstream.c);
  const downstreamToStart = directedReachable(downstream.r, downstream.c, startR, startC);
  const downstreamToGoal = directedReachable(downstream.r, downstream.c, goalR, goalC);
  // 2026/12/12 追加(詰み防止): 下流端だけでなく、入口から到達できる全セルが
  // 入口へ戻れることを確かめる。下流の先にある行き止まりセル(下流端の先の
  // 1セルだけの部屋など)は、流れで入れてしまうのに上流へ戻れず詰むため、
  // そのような川は置かない(ステージ11・13で実測)。
  const directedSet = (fromR: number, fromC: number, reverse: boolean): Set<string> => {
    const seen = new Set<string>([`${fromR},${fromC}`]);
    const q: Array<{ r: number; c: number }> = [{ r: fromR, c: fromC }];
    while (q.length) {
      const cur = q.shift()!;
      for (const d of dirs) {
        if (reverse) {
          const pr = cur.r - d.dr, pc = cur.c - d.dc;
          if (!inBounds(pr, pc)) continue;
          const key = `${pr},${pc}`;
          if (seen.has(key)) continue;
          if (!directedStep(pr, pc, d.dr, d.dc)) continue;
          seen.add(key);
          q.push({ r: pr, c: pc });
        } else {
          if (!directedStep(cur.r, cur.c, d.dr, d.dc)) continue;
          const nr = cur.r + d.dr, nc = cur.c + d.dc;
          const key = `${nr},${nc}`;
          if (seen.has(key)) continue;
          seen.add(key);
          q.push({ r: nr, c: nc });
        }
      }
    }
    return seen;
  };
  const fwdSet = directedSet(startR, startC, false);
  const returnSet = directedSet(startR, startC, true);
  let allReturn = true;
  for (const key of fwdSet) {
    if (!returnSet.has(key)) { allReturn = false; break; }
  }
  const ok = startToGoal && startToUpstream && downstreamToStart && downstreamToGoal && allReturn;
  return {
    ok, dirSign, upstream, downstream,
    startToGoal, startToUpstream, downstreamToStart, downstreamToGoal,
    reason: ok ? 'ok' : (!startToGoal ? 'no-start-to-goal' : !startToUpstream ? 'no-start-to-upstream' : !downstreamToStart ? 'no-return-loop' : !allReturn ? 'no-return-loop-cell' : 'no-downstream-to-goal'),
  };
}

/** チョコの川の流れでプレイヤーを運ぶ。
 *  2026/12/07 修正: 以前は半径0.5で行き先を一括判定していたため、壁に張り付いた
 *  細い帯(壁までの距離0.4〜0.5)では流れが止まり、川沿いの抜け道になっていた。
 *  通常移動と同じ半径0.4・軸別判定にして、壁際でも流れが効くようにする。 */
function applyChocoRiverDrift(player: any, drift: { dx: number; dz: number }, dt: number): void {
  let nx = player.position.x;
  let nz = player.position.z;
  const tryX = nx + drift.dx * CHOCO_RIVER_SPEED * dt;
  if (!(typeof collidesWithWalls === 'function' && collidesWithWalls(tryX, nz, 0.4, nx, nz)) &&
      !(typeof checkCollision === 'function' && checkCollision(tryX, nz, 0.5, nx, nz)) &&
      !(typeof isFieldPositionAllowed === 'function' && !isFieldPositionAllowed(tryX, nz))) {
    nx = tryX;
  }
  const tryZ = nz + drift.dz * CHOCO_RIVER_SPEED * dt;
  if (!(typeof collidesWithWalls === 'function' && collidesWithWalls(nx, tryZ, 0.4, nx, nz)) &&
      !(typeof checkCollision === 'function' && checkCollision(nx, tryZ, 0.5, nx, nz)) &&
      !(typeof isFieldPositionAllowed === 'function' && !isFieldPositionAllowed(nx, tryZ))) {
    nz = tryZ;
  }
  player.position.x = nx;
  player.position.z = nz;
}

/** 壁ミミックの目が開いているか。nowMs は performance.now()。eyePhase はミミックごとの位相。
 *  (4000ms周期で550msだけ開く。純粋関数) */
function wallMimicEyesOpen(nowMs: number, eyePhase: number): boolean {
  const t = ((nowMs + eyePhase) % WALL_MIMIC_EYE_PERIOD_MS + WALL_MIMIC_EYE_PERIOD_MS) % WALL_MIMIC_EYE_PERIOD_MS;
  return t < WALL_MIMIC_EYE_OPEN_MS;
}

/**
 * 壁ミミックの目の開き具合 (2026/12/16 追加・モーション点検ループ18)。
 * 目が最終サイズで二値出現・二値消失していた。開く550msの最初と
 * 最後の120msで膨らみ・しぼむ形にする(周期・開く長さは不変)。
 */
function wallMimicEyeScale01(nowMs: number, eyePhase: number): number {
  const t = ((nowMs + eyePhase) % WALL_MIMIC_EYE_PERIOD_MS + WALL_MIMIC_EYE_PERIOD_MS) % WALL_MIMIC_EYE_PERIOD_MS;
  if (t >= WALL_MIMIC_EYE_OPEN_MS) return 0;
  const k = Math.min(1, Math.min(t, WALL_MIMIC_EYE_OPEN_MS - t) / 120);
  return k * k * (3 - 2 * k);
}

/** 壁ミミックの見た目(擬態)を作る。迷宮の壁と同じ作りに、ひび割れと目を足す。
 *  グリッドの壁は呼び出し側で外してある(壁のメッシュは建たない)ので、この見た目が壁の代わりになる。
 *  当たり判定は抜け道の辺を塞ぐ(倒されるまで通れない)。 */
function spawnWallMimicDisguise(x: number, z: number, axis: 'x' | 'z', edge: { r: number; c: number; dir: 'E' | 'S' }, stageNo: number, floorIdx: number): WallMimic | null {
  const scene = (typeof window !== 'undefined') ? window.scene : null;
  if (!scene) return null;
  const cell = typeof window.CELL === 'number' ? window.CELL : 4;
  const wallThick = typeof window.WALL_THICKNESS === 'number' ? window.WALL_THICKNESS : 0.5;
  const wallH = typeof window.WALL_HEIGHT === 'number' ? window.WALL_HEIGHT : 2.5;

  const group = new THREE.Group();
  group.position.set(x, 0, z);
  // 本体は迷宮の壁と同じ作り(テーマの形＋wallMat)。チョコ壁と同じ作り方。
  const mesh = axis === 'x'
    ? createMazeWallSegmentMesh(wallThick, wallH, cell)
    : createMazeWallSegmentMesh(cell, wallH, wallThick);
  if (mesh.geometry && mesh.geometry.type === 'BoxGeometry') mesh.position.y = wallH / 2;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);

  // ひび割れ(両面にV字の細い線。壁のヒントのひとつ)
  const crackMat = new THREE.MeshStandardMaterial({ color: 0x2a1408, flatShading: true, roughness: 1 });
  for (const side of [-1, 1]) {
    for (const tilt of [-0.5, 0.5]) {
      const crack = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.8, 0.09), crackMat);
      if (axis === 'x') {
        crack.position.set(side * (wallThick / 2 + 0.03), 1.5, tilt * 0.3);
        crack.rotation.x = tilt;
      } else {
        crack.position.set(tilt * 0.3, 1.5, side * (wallThick / 2 + 0.03));
        crack.rotation.z = tilt;
      }
      group.add(crack);
    }
  }

  // 目(両面に2つずつ。ふだんは見えない。たまにパッと開くのがヒント)
  const eyeWhiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 0.4 });
  const pupilMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, flatShading: true, roughness: 0.4 });
  const eyes: any[] = [];
  for (const side of [-1, 1]) {
    for (const eo of [-0.35, 0.35]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 10), eyeWhiteMat);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), pupilMat);
      if (axis === 'x') {
        eye.position.set(side * (wallThick / 2 + 0.08), 1.7, eo);
        pupil.position.set(side * (wallThick / 2 + 0.15), 1.7, eo);
      } else {
        eye.position.set(eo, 1.7, side * (wallThick / 2 + 0.08));
        pupil.position.set(eo, 1.7, side * (wallThick / 2 + 0.15));
      }
      eye.visible = false;
      pupil.visible = false;
      group.add(eye);
      group.add(pupil);
      eyes.push(eye, pupil);
    }
  }

  // 当たり判定(抜け道の辺を塞ぐ。倒されるまで通れない)
  const halfT = wallThick / 2;
  const halfC = cell / 2;
  const collider: MazeWallCollider = axis === 'x'
    ? { minX: x - halfT, maxX: x + halfT, minZ: z - halfC, maxZ: z + halfC }
    : { minX: x - halfC, maxX: x + halfC, minZ: z - halfT, maxZ: z + halfT };
  if (typeof mazeWallColliders !== 'undefined') mazeWallColliders.push(collider);

  scene.add(group);
  stageDecorations.push(group);
  const rec: WallMimic = {
    group, eyes, collider, x, z, axis, edge,
    enemy: null, popped: false, defeated: false,
    eyePhase: (stageNo * 131 + floorIdx * 57) % WALL_MIMIC_EYE_PERIOD_MS,
    introToastShown: false,
  };
  wallMimics.push(rec);
  return rec;
}

/**
 * 敵の追加出現のせり上がり (2026/12/16 追加・モーション点検ループ12)。
 * 通常スケールのまま二値で湧いていた追加敵(壁ミミック・ステージ12の
 * 松明ミス・亡霊)を、小さい姿から土煙とともに元の大きさへ戻す。
 * 位置・敵数・数値・判定は不変。進行は main.ts の敵ループがdtで進める。
 */
const ENEMY_SPAWN_RISE_SEC = 0.55;
const ENEMY_SPAWN_RISE_FROM = 0.35;
/** 0..1 を両端で速度0の滑らかな係数へ(モーション点検ループ21の包絡用) */
function fieldSmooth01(p: number): number {
  const c = Math.max(0, Math.min(1, p));
  return c * c * (3 - 2 * c);
}
/**
 * 追加出現の土煙の濃さ。2026/12/16 修正(モーション点検ループ21):
 * 敵本体は小さい姿からせり上がるのに、土煙だけ濃さ0.4・等倍で
 * 二値出現していた。最初の15%で入り、頂点0.4と終わり0は従来どおり。
 */
function enemySpawnDustOpacity01(p: number): number {
  const c = Math.max(0, Math.min(1, p));
  const inK = fieldSmooth01(c / 0.15);
  // loop44: 尾が線形で頂点(0.15)と除去(1)の両方で濃さの速度が
  // 跳んでいた。尾も包絡にし頂点0.4・中間(0.575で0.2)・終端0は不変
  return 0.4 * inK * (1 - fieldSmooth01((c - 0.15) / 0.85));
}
/** 追加出現の敵本体の大きさ。loop56: 沈み込みが無く scale0.35
 * (身長1.5なら高さ約0.52)で二値出現していたため、最初の1/4だけ
 * 包絡を掛ける(p>=0.25・終端1・0.55秒・判定は従来どおり) */
function enemySpawnRiseScale01(p: number): number {
  const c = Math.max(0, Math.min(1, p));
  const eased = 1 - Math.pow(1 - c, 3);
  return Math.max(0.001,
    (ENEMY_SPAWN_RISE_FROM + (1 - ENEMY_SPAWN_RISE_FROM) * eased)
    * fieldSmooth01(c / 0.25));
}
/** 土煙の大きさ。入りだけ小さくし、包絡明け以降は従来線(0.7+p*1.1) */
function enemySpawnDustScale01(p: number): number {
  const c = Math.max(0, Math.min(1, p));
  const inK = fieldSmooth01(c / 0.15);
  return (0.7 + c * 1.1) * (0.55 + 0.45 * inK);
}
function beginEnemySpawnRise(enemy: any): void {
  const mesh = enemy && enemy.mesh;
  if (!mesh || !mesh.scale || mesh.userData._spawnRise) return;
  const fullScale = typeof mesh.userData.baseScale === 'number'
    ? mesh.userData.baseScale
    : (typeof mesh.scale.x === 'number' && mesh.scale.x > 0 ? mesh.scale.x : 1);
  const dust: any[] = [];
  const scene = (typeof window !== 'undefined') ? window.scene : null;
  if (scene && typeof THREE !== 'undefined') {
    for (let i = 0; i < 6; i++) {
      const puff = new THREE.Mesh(
        new THREE.SphereGeometry(0.22, 8, 6),
        new THREE.MeshBasicMaterial({ color: 0xcbb59a, transparent: true, opacity: 0, depthWrite: false }),
      );
      const angle = (i / 6) * Math.PI * 2;
      const baseX = mesh.position.x + Math.cos(angle) * 0.45;
      const baseZ = mesh.position.z + Math.sin(angle) * 0.45;
      puff.position.set(baseX, 0.16, baseZ);
      const ds0 = enemySpawnDustScale01(0);
      puff.scale.set(ds0, ds0 * 0.55, ds0);
      scene.add(puff);
      // 2026/12/16 修正(モーション点検ループ30): 土煙はどこにも登録されて
      // おらず、せり上がり途中(0.55秒)で場面が変わると次の場面に土煙だけ
      // 残って破棄もされなかった。装飾リストへ登録し、通常終了時は外す。
      if (typeof stageDecorations !== 'undefined') stageDecorations.push(puff);
      dust.push({ mesh: puff, baseX, baseZ, angle });
    }
  }
  mesh.userData._spawnRise = { t: 0, fullScale, dust };
  const s = fullScale * enemySpawnRiseScale01(0); // loop56: 出現直後はほぼ0
  mesh.scale.set(s, s, s);
  mesh.userData.baseScale = s;
}
if (typeof window !== 'undefined') (window as any).beginEnemySpawnRise = beginEnemySpawnRise;

function updateEnemySpawnRise(enemy: any, dt: number): void {
  const mesh = enemy && enemy.mesh;
  const rise = mesh && mesh.userData._spawnRise;
  if (!rise) return;
  rise.t += Math.max(0, Math.min(dt || 0, 0.1)) / ENEMY_SPAWN_RISE_SEC;
  const p = Math.min(1, rise.t);
  const s = rise.fullScale * enemySpawnRiseScale01(p); // loop56
  mesh.scale.set(s, s, s);
  mesh.userData.baseScale = s;
  for (const d of rise.dust) {
    const spread = 0.45 + p * 0.55;
    d.mesh.position.x = mesh.position.x + Math.cos(d.angle) * spread;
    d.mesh.position.z = mesh.position.z + Math.sin(d.angle) * spread;
    d.mesh.position.y = 0.16 + p * 0.3;
    const ds = enemySpawnDustScale01(p);
    d.mesh.scale.set(ds, ds * 0.55, ds);
    if (d.mesh.material) d.mesh.material.opacity = enemySpawnDustOpacity01(p);
  }
  if (p >= 1) {
    mesh.scale.set(rise.fullScale, rise.fullScale, rise.fullScale);
    mesh.userData.baseScale = rise.fullScale;
    const scene = (typeof window !== 'undefined') ? window.scene : null;
    for (const d of rise.dust) {
      if (scene) scene.remove(d.mesh);
      if (typeof stageDecorations !== 'undefined') {
        const di = stageDecorations.indexOf(d.mesh);
        if (di >= 0) stageDecorations.splice(di, 1);
      }
      if (d.mesh.geometry) d.mesh.geometry.dispose();
      if (d.mesh.material) d.mesh.material.dispose();
    }
    delete mesh.userData._spawnRise;
  }
}
if (typeof window !== 'undefined') (window as any).updateEnemySpawnRise = updateEnemySpawnRise;

/** 敵メッシュの消失フェード(あほなミミックの逃走など。二値消失の解消) */
interface EnemyMeshFade { mesh: any; t: number; duration: number; baseY: number; mats: Array<{ mat: any; opacity: number; transparent: boolean }>; lights: Array<{ light: any; intensity: number }> }
let enemyMeshFades: EnemyMeshFade[] = [];
function beginEnemyMeshFadeOut(mesh: any): void {
  if (!mesh) return;
  if (enemyMeshFades.some((f) => f.mesh === mesh)) return; // 二重開始で濃さを二重に薄めない
  const mats: EnemyMeshFade['mats'] = [];
  const lights: EnemyMeshFade['lights'] = [];
  const seen = new Set<any>();
  if (typeof mesh.traverse === 'function') {
    mesh.traverse((obj: any) => {
      const list = Array.isArray(obj.material) ? obj.material : (obj.material ? [obj.material] : []);
      for (const mat of list) {
        if (seen.has(mat)) continue;
        seen.add(mat);
        mats.push({ mat, opacity: typeof mat.opacity === 'number' ? mat.opacity : 1, transparent: !!mat.transparent });
      }
    });
  }
  // 2026/12/16 修正(モーション点検ループ30): 光を持つ物(隠しマーカー等)は
  // 姿だけ薄れて光が最後に二値で消えていた。光量も同じ残り率で落とす。
  if (typeof mesh.traverse === 'function') {
    mesh.traverse((obj: any) => {
      if (obj && obj.isLight && typeof obj.intensity === 'number') {
        lights.push({ light: obj, intensity: obj.intensity });
      }
    });
  }
  if (typeof stageDecorations !== 'undefined' && !stageDecorations.includes(mesh)) stageDecorations.push(mesh);
  enemyMeshFades.push({ mesh, t: 0, duration: 0.6, baseY: mesh.position.y, mats, lights });
}
/** 消失フェードの残り濃さ。線形だと出だしと消え際で速度が跳ぶため両端を滑らかにする */
function enemyMeshFadeOpacity01(p: number): number {
  return 1 - fieldSmooth01(p);
}
function updateEnemyMeshFades(dt: number): void {
  if (!enemyMeshFades.length) return;
  const step = Math.max(0, Math.min(dt || 0, 0.1));
  enemyMeshFades = enemyMeshFades.filter((f) => {
    f.t += step / f.duration;
    const p = Math.min(1, f.t);
    const remain = enemyMeshFadeOpacity01(p);
    for (const s of f.mats) { s.mat.transparent = true; s.mat.opacity = s.opacity * remain; }
    for (const l of f.lights) l.light.intensity = l.intensity * remain;
    f.mesh.position.y = f.baseY + fieldSmooth01(p) * 0.3;
    if (p < 1) return true;
    if (window.scene) window.scene.remove(f.mesh);
    if (typeof stageDecorations !== 'undefined') {
      const di = stageDecorations.indexOf(f.mesh);
      if (di >= 0) stageDecorations.splice(di, 1);
    }
    if (typeof disposeStageGeometry === 'function') disposeStageGeometry(f.mesh);
    return false;
  });
}
if (typeof window !== 'undefined') (window as any).updateEnemyMeshFades = updateEnemyMeshFades;
// 2026/12/16 追加(モーション点検ループ21): 大砲・かけら・山・漂流瓶など
// 取得/撃破で二値消失していた物も同じフェードを使えるよう公開する。
// 判定・報酬・カウントは呼び出し側で従来どおり即時に確定し、見た目だけ遅らせる。
if (typeof window !== 'undefined') (window as any).beginEnemyMeshFadeOut = beginEnemyMeshFadeOut;

/**
 * 壁ミミック剥がれ演出の沈み込み量(2026/12/16 修正・モーション点検
 * ループ33)。従来は高さ2.5の壁が0.35だけ沈んで傾いた姿のまま
 * visible=false で二値消失していた。前半は従来どおり倒れながら
 * 沈み、後半で床下まで沈み切ってから消す(長さ・判定・追跡は不変)。
 */
function wallMimicPeelSinkY(p: number): number {
  const c = Math.max(0, Math.min(1, p));
  const eased = c * c * (3 - 2 * c);
  const late = Math.max(0, Math.min(1, (c - 0.55) / 0.45));
  return -eased * 0.35 - (late * late * (3 - 2 * late)) * 2.3;
}

/** 壁ミミックが飛び出す(壁が剥がれて板チョコが現れる)。
 *  2026/12/13 変更: すぐ戦闘には入らず、姿が出たあとプレイヤーは移動でき、
 *  板チョコが逃げ切れない速さで追ってくる。捕まったら戦闘(逃走不可・
 *  捕獲の扱いは従来どおり)。追跡の動きは main.ts の chaseEvent 分岐が担い、
 *  速度と溜めは chaseEventSpeed / chaseStartAt で渡す(亡霊・ピエロは不変)。
 *  出現位置は壁の面からプレイヤー側へずらし、自分の壁の当たり判定に
 *  引っかかって止まらないようにする(抜け道は倒すまで塞いだまま)。 */
function popWallMimic(m: WallMimic): void {
  m.popped = true;
  // 壁の見た目は一瞬で消さず、プレイヤーの反対側へ倒れながら沈む
  // 「剥がれる」中間姿勢を見せる(updateSurpriseElements が進める。
  // 当たり判定は倒すまで従来どおり塞いだまま)
  m.peelT = 0;
  const peelPlayer = (typeof window !== 'undefined') ? window.player : null;
  m.peelSide = m.axis === 'x'
    ? (peelPlayer && peelPlayer.position.x < m.x ? -1 : 1)
    : (peelPlayer && peelPlayer.position.z < m.z ? -1 : 1);
  if (typeof SFX !== 'undefined' && typeof SFX.surprisePop === 'function') SFX.surprisePop();
  if (typeof window.showToast === 'function') window.showToast('壁の板チョコが追ってくる');
  const player = (typeof window !== 'undefined') ? window.player : null;
  // 壁の面に垂直な方向で、プレイヤーがいる側へずらして出す
  let sx = m.x;
  let sz = m.z;
  if (m.axis === 'x') {
    const side = player && player.position.x < m.x ? -1 : 1;
    sx = m.x + side * WALL_MIMIC_SPAWN_OFFSET;
  } else {
    const side = player && player.position.z < m.z ? -1 : 1;
    sz = m.z + side * WALL_MIMIC_SPAWN_OFFSET;
  }
  const before = (typeof enemies !== 'undefined') ? enemies.length : 0;
  if (typeof spawnChocoBar === 'function') spawnChocoBar(sx, sz);
  const e = (typeof enemies !== 'undefined' && enemies.length > before) ? enemies[enemies.length - 1] : null;
  if (e) {
    m.enemy = e;
    beginEnemySpawnRise(e);
    e.chaseEvent = true;
    e.chaseEventSpeed = WALL_MIMIC_CHASE_SPEED;
    e.chaseStartAt = performance.now() + WALL_MIMIC_REVEAL_PAUSE_MS;
    if (player && e.mesh && e.mesh.rotation) {
      e.mesh.rotation.y = Math.atan2(player.position.x - sx, player.position.z - sz);
    }
  }
}

/** 落とし穴のタイルを作る。ひび割れた床(見た目のヒント)。踏むと穴が開いた見た目になる。 */
function spawnPitfallTile(x: number, z: number, r: number, c: number): Pitfall | null {
  const scene = (typeof window !== 'undefined') ? window.scene : null;
  if (!scene) return null;
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  // ひび割れたタイル(床より少しだけ上に出す)
  const tile = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 0.06, 2.6),
    new THREE.MeshStandardMaterial({ color: 0x4a2c14, flatShading: true, roughness: 1 }));
  tile.position.y = 0.04;
  tile.receiveShadow = true;
  group.add(tile);
  // ひび(ジグザグの細い線を2本)
  const crackMat = new THREE.MeshStandardMaterial({ color: 0x1c0e04, flatShading: true, roughness: 1 });
  for (const tilt of [-0.6, 0.6]) {
    const crack = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.03, 1.8), crackMat);
    crack.position.set(tilt * 0.4, 0.08, 0);
    crack.rotation.y = tilt;
    group.add(crack);
  }
  // 穴(踏んだあとに見える真っ暗な穴。ふだんは隠れている)
  const hole = new THREE.Mesh(
    new THREE.BoxGeometry(2.2, 0.05, 2.2),
    new THREE.MeshStandardMaterial({ color: 0x050203, flatShading: true, roughness: 1 }));
  hole.position.y = 0.06;
  hole.visible = false;
  group.add(hole);
  scene.add(group);
  stageDecorations.push(group);
  const rec: Pitfall = { group, hole, x, z, r, c, used: false, hintShown: false };
  pitfalls.push(rec);
  return rec;
}

/** 落とし穴を踏んだときの処理。落下アニメのあと、ふりだし(スタート地点)に戻る。
 *  落とし穴は1階だけに置かれ、1階の下には階が無いので、2かいへ上がることはない。 */
function triggerPitfall(p: Pitfall): void {
  p.used = true;
  if (p.hole) {
    p.hole.visible = true;
    const k = pitfallHoleOpen01(0);
    p.hole.scale.set(k, 1, k); // 最終サイズで二値出現させない
  }
  if (typeof SFX !== 'undefined' && typeof SFX.pitfallFall === 'function') SFX.pitfallFall();
  if (typeof window.showToast === 'function') window.showToast('床が抜けた');
  pitfallFallState = { pitfall: p, t: 0, phase: 'dropping' };
  (window as any).surprisePitfallFalling = true;
}

/** 落下のあとの遷移(ローディングを出してから実行する)。 */
function runPitfallTransition(): void {
  pitfallFallState = null;
  (window as any).surprisePitfallFalling = false;
  const player = (typeof window !== 'undefined') ? window.player : null;
  // 落下中に戦闘が始まっていたら、落下を中止して元の高さに戻す(戦闘を壊さないため)
  if (typeof battleState !== 'undefined' && battleState) {
    if (player) player.position.y = 0;
    if (typeof (window as any).hideTransitionLoading === 'function') (window as any).hideTransitionLoading();
    return;
  }
  // 落とし穴は1階だけに置かれ、1階の下には階が無い。落ちたらふりだし
  // (スタート地点)に戻される(HPダメージは無し。進み具合が戻るだけ)。
  // 2026/12/07 修正: 以前は2かいがあるステージで setupStageNFloor2 を呼んでいて、
  // 穴に落ちると階段と同じく2かいへ上がってしまっていた(実機報告)。
  if (player) {
    player.position.set(cellToWorldX(surpriseStartC), 0, cellToWorldZ(surpriseStartR));
    const followers = (typeof window !== 'undefined') ? (window as any).fieldPartyModels || [] : [];
    followers.forEach((m: any, i: number) => {
      // 2026/12/14 修正(全ステージ点検): 南へ1.3刻みだと3体目がセル南壁の
      // 向こう(壁の中・外)に出る。入口と同じく横並びで壁の内側に止める。
      if (m) m.position.set(cellToWorldX(surpriseStartC) + (i - 1) * 0.7, 0, Math.max(cellToWorldZ(surpriseStartR) - 1.3 * (i + 1), cellToWorldZ(surpriseStartR) - 1.1));
    });
  }
  // 落ちたごほうびの宝箱は、従来どおり2かいがあるステージだけに出す
  // (着地点が2かいからスタート地点へ変わるだけで、出現範囲は変えない)。
  const stageNo = typeof currentStageNo === 'number' ? currentStageNo : 1;
  if (surpriseHasFloor2(stageNo)) spawnPitfallTreasure();
  if (typeof window.showToast === 'function') window.showToast('ふりだしに戻された');
  if (typeof (window as any).hideTransitionLoading === 'function') (window as any).hideTransitionLoading();
}

/** 落とし穴でふりだしに戻されたあと、着地点の近くに宝箱を1つ置く(落ちたごほうび)。
 *  壁に重ならず、既存の宝箱とも重ならない場所を探す。開封済みなら出さない。 */
function spawnPitfallTreasure(): void {
  const player = (typeof window !== 'undefined') ? window.player : null;
  if (!player) return;
  const stageNo = typeof currentStageNo === 'number' ? currentStageNo : 1;
  const id = `stage${stageNo}-pitfall-treasure`;
  // 2026/12/03 修正(小バグM6): 置ける場所が無いと無音で出なかった。最後に着地点そのもの
  // (プレイヤーが立っている場所=必ず歩ける)を試し、それでもダメなら警告を出す。
  const offsets = [[2.5, 0], [0, 2.5], [-2.5, 0], [0, -2.5], [3.5, 0], [0, 3.5], [0, 0]];
  for (const [ox, oz] of offsets) {
    const x = player.position.x + ox;
    const z = player.position.z + oz;
    if (typeof collidesWithWalls === 'function' && collidesWithWalls(x, z, 0.6)) continue;
    if (typeof isFieldPositionAllowed === 'function' && !isFieldPositionAllowed(x, z)) continue;
    let nearChest = false;
    if (typeof chests !== 'undefined') {
      for (const ch of chests) {
        if (Math.hypot(ch.mesh.position.x - x, ch.mesh.position.z - z) < 1.5) { nearChest = true; break; }
      }
    }
    if (nearChest) continue;
    if (typeof spawnChest === 'function') spawnChest(x, z, false, id, false, true);
    return;
  }
  console.warn(`[pitfall] 宝箱を置ける場所が無かった（ステージ${stageNo}）。`);
}

/** チョコの川を作る。流れるチョコの床。(cx, cz) は川全体の中心。
 *  dirSign は流れる向き(1/-1)。cellCount は川の長さ(セル数、2〜4)。
 *  2026/12/04 変更: 長さを可変にし、見た目も作り込んだ(川底・岸・筋の増量・
 *  絞りチョコの渦・泡・カカオのかけら)。装飾の配置はすべて添字からの
 *  決定的な計算で、乱数は使わない(配置のシードをずらさないため)。
 *  流される範囲(矩形)は川面の広がりそのままで、歩行判定には関与しない。 */
/**
 * チョコ川の筋の端での大きさ比 (2026/12/16 追加・モーション点検ループ47)。
 * 筋は川の端で反対側へ巻き戻るが、等倍のまま瞬間移動していた
 * (102ベルト矢印・粒子と同系統の漏れ)。端から0.45以内で流れ方向の
 * 大きさだけを両端速度0で落とす(流れの速さ・筋の数・流される判定は不変。
 * 素材は共有なので濃さは触らない)。
 */
function chocoRiverStripeEdgeScale01(along: number, len: number): number {
  const edge = Math.max(0, Math.min(1, (len / 2 - Math.abs(along)) / 0.45));
  return edge * edge * (3 - 2 * edge);
}
function spawnChocoRiver(cx: number, cz: number, axis: 'x' | 'z', dirSign: 1 | -1, cellCount: number = 2, cells: Array<{ r: number; c: number }> = []): ChocoRiver | null {
  const scene = (typeof window !== 'undefined') ? window.scene : null;
  if (!scene) return null;
  const cell = typeof window.CELL === 'number' ? window.CELL : 4;
  const len = cell * cellCount;
  const group = new THREE.Group();
  group.position.set(cx, 0, cz);
  const alongX = axis === 'x';
  // 寸法ヘルパー: along=流れ方向の長さ、cross=川幅方向の長さ
  const box = (along: number, h: number, cross: number): any =>
    new THREE.BoxGeometry(alongX ? along : cross, h, alongX ? cross : along);
  const place = (mesh: any, alongPos: number, y: number, crossPos: number): void => {
    if (alongX) mesh.position.set(alongPos, y, crossPos);
    else mesh.position.set(crossPos, y, alongPos);
  };

  // 川底(川面より一回り大きい濃いチョコ。岸の下地にもなる)
  const bed = new THREE.Mesh(box(len + 0.4, 0.04, CHOCO_RIVER_WIDTH + 0.5),
    new THREE.MeshStandardMaterial({ color: 0x40240f, flatShading: true, roughness: 0.6 }));
  place(bed, 0, 0.025, 0);
  bed.receiveShadow = true;
  group.add(bed);
  // 川面(つやつやのミルクチョコ)
  const strip = new THREE.Mesh(box(len, 0.06, CHOCO_RIVER_WIDTH),
    new THREE.MeshStandardMaterial({ color: 0x6b4226, flatShading: true, roughness: 0.25 }));
  place(strip, 0, 0.05, 0);
  strip.receiveShadow = true;
  group.add(strip);
  // 岸(両側の少し盛り上がった縁。川らしさを出す土手)
  const bankMat = new THREE.MeshStandardMaterial({ color: 0x54331a, flatShading: true, roughness: 0.55 });
  for (const side of [-1, 1]) {
    const bank = new THREE.Mesh(box(len + 0.2, 0.13, 0.34), bankMat);
    place(bank, 0, 0.075, side * (CHOCO_RIVER_WIDTH / 2 - 0.08));
    bank.castShadow = true;
    bank.receiveShadow = true;
    group.add(bank);
  }
  // 流れる筋(明るいチョコの帯。長さに応じて本数を増やす)
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0x9a6a3f, flatShading: true, roughness: 0.4 });
  const stripes: any[] = [];
  const stripeBase: number[] = [];
  const stripeCount = Math.max(3, cellCount * 2 - 1);
  for (let i = 0; i < stripeCount; i++) {
    const stripe = new THREE.Mesh(box(0.42 + (i % 3) * 0.12, 0.03, CHOCO_RIVER_WIDTH * 0.62), stripeMat);
    const base = -len / 2 + (i + 0.5) * (len / stripeCount);
    stripeBase.push(base);
    place(stripe, base, 0.095, 0);
    // loop47: 初回更新前から端の筋を落としておく(更新側と同じ包絡)
    const edgeScale0 = Math.max(0.001, chocoRiverStripeEdgeScale01(base, len));
    if (alongX) stripe.scale.set(edgeScale0, 1, 1);
    else stripe.scale.set(1, 1, edgeScale0);
    group.add(stripe);
    stripes.push(stripe);
  }
  // 絞りチョコの渦(流れの途中にぽこっと盛り上がった飾り)
  const swirlMat = new THREE.MeshStandardMaterial({ color: 0x7a4a24, flatShading: true, roughness: 0.35 });
  const swirlCount = Math.max(1, Math.floor(cellCount / 2));
  for (let i = 0; i < swirlCount; i++) {
    const swirl = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.34, 10), swirlMat);
    place(swirl, -len / 2 + (i + 0.5) * (len / swirlCount), 0.25, i % 2 === 0 ? -0.55 : 0.55);
    swirl.castShadow = true;
    group.add(swirl);
  }
  // 泡(小さなキャラメル色の丸み。更新側で流れに合わせて上下する)
  const bubbleMat = new THREE.MeshStandardMaterial({ color: 0xd9a860, flatShading: true, roughness: 0.3 });
  const bubbles: Array<{ mesh: any; baseY: number; phase: number }> = [];
  const bubbleCount = cellCount * 2;
  for (let i = 0; i < bubbleCount; i++) {
    const bubble = new THREE.Mesh(new THREE.SphereGeometry(0.07 + (i % 3) * 0.025, 8, 8), bubbleMat);
    const alongPos = -len / 2 + ((i * 0.618) % 1) * len + (len / bubbleCount) * 0.5;
    const crossPos = (((i * 37) % 10) / 10 - 0.5) * (CHOCO_RIVER_WIDTH - 1.1);
    place(bubble, alongPos, 0.1, crossPos);
    group.add(bubble);
    bubbles.push({ mesh: bubble, baseY: 0.1, phase: i * 1.37 });
  }
  // カカオのかけら(川面に浮かぶ濃い欠片)
  const chunkMat = new THREE.MeshStandardMaterial({ color: 0x3a1e0d, flatShading: true, roughness: 0.5 });
  for (let i = 0; i < cellCount - 1; i++) {
    const chunk = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.09, 0.26), chunkMat);
    place(chunk, -len / 2 + (i + 1) * (len / cellCount), 0.11, i % 2 === 0 ? 0.8 : -0.8);
    chunk.rotation.y = i * 0.7 + 0.3;
    chunk.castShadow = true;
    group.add(chunk);
  }
  scene.add(group);
  stageDecorations.push(group);
  const halfLen = len / 2;
  const halfW = CHOCO_RIVER_WIDTH / 2 + 0.25;
  const rec: ChocoRiver = {
    group, stripes, stripeBase, bubbles, len, flowT: 0,
    x: cx, z: cz, axis,
    dirX: axis === 'x' ? dirSign : 0,
    dirZ: axis === 'z' ? dirSign : 0,
    minX: axis === 'x' ? cx - halfLen : cx - halfW,
    maxX: axis === 'x' ? cx + halfLen : cx + halfW,
    minZ: axis === 'z' ? cz - halfLen : cz - halfW,
    maxZ: axis === 'z' ? cz + halfLen : cz + halfW,
    cells: cells.slice(),
    hintShown: false,
  };
  chocoRivers.push(rec);
  return rec;
}

/** 敵の大群を湧かせる。プレイヤーのまわりに弱い敵を出し、一番近い敵とすぐ戦闘に入る。
 *  残った敵は通常の速さで追ってくる(逃げられる)。 */
function triggerSwarmZone(zone: SwarmZone): void {
  zone.used = true;
  const stageNo = typeof currentStageNo === 'number' ? currentStageNo : 1;
  const count = surpriseSwarmCount(stageNo);
  const pool = surpriseSwarmPool(stageNo);
  const player = (typeof window !== 'undefined') ? window.player : null;
  if (!player) return;
  if (typeof SFX !== 'undefined' && typeof SFX.encounterJingle === 'function') SFX.encounterJingle();
  if (typeof window.showToast === 'function') window.showToast('敵に囲まれた');
  const before = (typeof enemies !== 'undefined') ? enemies.length : 0;
  let placed = 0;
  let guard = 0;
  while (placed < count && guard < 40) {
    guard++;
    const ang = Math.random() * Math.PI * 2;
    const rad = 2.6 + Math.random() * 1.4;
    const x = player.position.x + Math.cos(ang) * rad;
    const z = player.position.z + Math.sin(ang) * rad;
    if (typeof collidesWithWalls === 'function' && collidesWithWalls(x, z, 0.65)) continue;
    if (typeof isFieldPositionAllowed === 'function' && !isFieldPositionAllowed(x, z)) continue;
    if (typeof spawnEnemy === 'function') {
      const swarmEnemy = spawnEnemy(x, z, pool);
      // 2026/12/16 修正(モーション点検ループ22): 大群が等倍で二値出現
      // していた。追加出現と同じせり上がりにする(数・強さ・即戦闘は不変)。
      if (swarmEnemy) beginEnemySpawnRise(swarmEnemy);
    }
    placed++;
  }
  // 一番近い敵とすぐ戦闘に入る
  let nearest: any = null;
  let nearestD = Infinity;
  if (typeof enemies !== 'undefined') {
    for (let i = before; i < enemies.length; i++) {
      const e = enemies[i];
      const d = Math.hypot(e.mesh.position.x - player.position.x, e.mesh.position.z - player.position.z);
      if (d < nearestD) { nearestD = d; nearest = e; }
    }
  }
  if (nearest && typeof (window as any).triggerEncounter === 'function') (window as any).triggerEncounter(nearest);
}

/** 偽の出口の見た目に、わずかな違いを付ける(本物と見分けるヒント)。
 *  ボスの門: 石の柱と梁が紫がかっている・上の梁が少し傾いている。
 *  階段: 矢印が紫・片方の手すりが少しずれている。門全体も少しだけ傾けて置く。 */
function applyFakeExitTell(gate: any, kind: 'stairs' | 'boss'): void {
  if (!gate || typeof gate.traverse !== 'function') return;
  let railTilted = false;
  gate.traverse((child: any) => {
    if (!child || !child.geometry || !child.material || !child.material.color) return;
    const params = child.geometry.parameters || {};
    const hex = (typeof child.material.color.getHex === 'function') ? child.material.color.getHex() : -1;
    if (kind === 'boss') {
      if (hex === 0x4a3028) child.material.color.setHex(FAKE_EXIT_DOOR_COLOR);
      if (params.width === 3.2 && params.height === 0.65) child.rotation.z = 0.05;
    } else {
      if (hex === 0x6fd0ff) child.material.color.setHex(FAKE_EXIT_SIGN_COLOR);
      if (!railTilted && params.width === 0.12 && params.height === 0.1) {
        child.rotation.x = (child.rotation.x || 0) + 0.08;
        railTilted = true;
      }
    }
  });
}

/** 偽の出口を作る。本物のゲートと同じ形で、わずかな違いだけ付ける。 */
function spawnFakeExit(x: number, z: number, kind: 'stairs' | 'boss', r: number = 0, c: number = 0): FakeExit | null {
  const scene = (typeof window !== 'undefined') ? window.scene : null;
  if (!scene) return null;
  const mesh = kind === 'stairs' ? buildStairsGate() : buildBossGate('boss');
  applyFakeExitTell(mesh, kind);
  mesh.position.set(x, 0, z);
  // 門全体も少しだけ傾けて置く(本物と見分けるヒントのひとつ)
  mesh.rotation.y = 0.06;
  scene.add(mesh);
  stageDecorations.push(mesh);
  // 2026/12/11 修正(配置重なり): 置いたセルを記録する。従来は r/c が 0,0 のままで、
  // beginMazePlacement の台帳取り込みが偽の出口のセルを確保できず、他の配置物が
  // 同じセルへ重なって置かれる余地があった。
  const rec: FakeExit = { group: mesh, mesh, x, z, r, c, kind, used: false, promptOpen: false, promptAnswered: false };
  fakeExits.push(rec);
  return rec;
}

/** 偽の出口に入ったときの処理。スタート地点に戻される。偽の出口は消える(一度きり)。 */
function triggerFakeExit(f: FakeExit): void {
  f.used = true;
  if (typeof SFX !== 'undefined' && typeof SFX.surprisePop === 'function') SFX.surprisePop();
  const player = (typeof window !== 'undefined') ? window.player : null;
  if (player) {
    player.position.set(cellToWorldX(surpriseStartC), 0, cellToWorldZ(surpriseStartR));
    const followers = (typeof window !== 'undefined') ? (window as any).fieldPartyModels || [] : [];
    followers.forEach((m: any, i: number) => {
      // 2026/12/14 修正(全ステージ点検): 南へ1.3刻みだと3体目がセル南壁の
      // 向こう(壁の中・外)に出る。入口と同じく横並びで壁の内側に止める。
      if (m) m.position.set(cellToWorldX(surpriseStartC) + (i - 1) * 0.7, 0, Math.max(cellToWorldZ(surpriseStartR) - 1.3 * (i + 1), cellToWorldZ(surpriseStartR) - 1.1));
    });
  }
  if (f.mesh) {
    if (window.scene) window.scene.remove(f.mesh);
    if (typeof disposeStageGeometry === 'function') disposeStageGeometry(f.mesh);
    if (typeof stageDecorations !== 'undefined') stageDecorations = stageDecorations.filter(d => d !== f.mesh);
  }
  if (typeof window.showToast === 'function') window.showToast('偽の出口。元の場所に戻された');
}

/** 食べ物の雨の拾い物メッシュ(栄養の色の丸い食べ物) */
function buildFoodRainDropMesh(color: number): any {
  const group = new THREE.Group();
  const ball = new THREE.Mesh(
    new THREE.SphereGeometry(0.24, 10, 8),
    new THREE.MeshStandardMaterial({ color, roughness: 0.6 })
  );
  group.add(ball);
  const cap = new THREE.Mesh(
    new THREE.BoxGeometry(0.2, 0.2, 0.2),
    new THREE.MeshStandardMaterial({ color: 0xfff2c0, roughness: 0.5 })
  );
  cap.position.y = 0.3;
  group.add(cap);
  return group;
}

/** 食べ物の雨の入り包絡(2026/12/16 追加・モーション点検ループ25)。
 * 高さ6に等倍で二値出現していた。最初の0.25秒だけ小さく出す
 * (落下速度・取得判定・個数は不変)。 */
function foodRainDropInScale01(ageSec: number): number {
  const k = Math.max(0, Math.min(1, Math.max(0, ageSec) / 0.25));
  return 0.35 + 0.65 * (k * k * (3 - 2 * k));
}
/** 食べ物の雨の取得・着地の退場包絡。取得/着地の瞬間に二値消失していた。 */
const FOOD_RAIN_DROP_EXIT_SEC = 0.3;
function foodRainDropExitEase01(p: number): number {
  const c = Math.max(0, Math.min(1, p));
  return c * c * (3 - 2 * c);
}
/**
 * 着地退場の大きさ(2026/12/16 修正・モーション点検ループ33)。
 * 従来は横0.6倍・縦0.1倍の潰れた姿のまま破棄され二値消失して
 * いた。潰れ方は前半そのままに、後半でほぼ0まで寄せる
 * (退場の長さ0.3秒・取得判定は不変)。
 */
function foodRainDropLandScale01(p: number): { xz: number; y: number } {
  const c = Math.max(0, Math.min(1, p));
  const late = Math.max(0, Math.min(1, (c - 0.6) / 0.4));
  const remain = 1 - (late * late * (3 - 2 * late));
  return {
    xz: Math.max(0.001, (1 - c * 0.4) * remain),
    y: Math.max(0.001, Math.max(0.05, 1 - c * 0.9) * remain),
  };
}
interface FoodRainDropExit { mesh: any; t: number; kind: 'collect' | 'land'; x: number; y: number; z: number }
let foodRainDropExits: FoodRainDropExit[] = [];
function disposeFoodRainDropMesh(mesh: any): void {
  if (window.scene && mesh) window.scene.remove(mesh);
  if (mesh && typeof disposeStageGeometry === 'function') disposeStageGeometry(mesh);
  if (mesh && typeof stageDecorations !== 'undefined') stageDecorations = stageDecorations.filter(d => d !== mesh);
}
function updateFoodRainDropExits(dt: number): void {
  if (!foodRainDropExits.length) return;
  const step = Math.max(0, Math.min(dt || 0, 0.1));
  foodRainDropExits = foodRainDropExits.filter((exit) => {
    exit.t += step / FOOD_RAIN_DROP_EXIT_SEC;
    const p = foodRainDropExitEase01(exit.t);
    if (exit.mesh) {
      if (exit.kind === 'collect') {
        const sc = Math.max(0.001, 1 - p);
        exit.mesh.scale.set(sc, sc, sc);
        exit.mesh.position.set(exit.x, exit.y + p * 0.5, exit.z);
      } else {
        // 着地は潰れて沈む(取得判定は着地時点で確定済み)。
        // ループ33: 終端はほぼ0まで寄せてから破棄する
        const landScale = foodRainDropLandScale01(p);
        exit.mesh.scale.set(landScale.xz, landScale.y, landScale.xz);
        exit.mesh.position.set(exit.x, exit.y - p * 0.25, exit.z);
      }
    }
    if (exit.t >= 1) { disposeFoodRainDropMesh(exit.mesh); return false; }
    return true;
  });
}

/** 食べ物の雨を1個落とす。落とし先は到達できるセルだけ(foodRain.cells)。 */
function spawnFoodRainDrop(player: any): void {
  if (!foodRain || !player) return;
  const pc = surpriseCellFromWorld(player.position.x, player.position.z, foodRain.cols, foodRain.rows);
  const cell = foodRainDropCell(foodRain.cells, pc.r, pc.c, Math.random);
  if (!cell) return;
  const nutrientIdx = Math.floor(Math.random() * SURPRISE_NUTRIENTS.length);
  const nutrient = SURPRISE_NUTRIENTS[nutrientIdx]!;
  const x = cellToWorldX(cell.c) + (Math.random() - 0.5) * 2.4;
  const z = cellToWorldZ(cell.r) + (Math.random() - 0.5) * 2.4;
  const mesh = buildFoodRainDropMesh(FOOD_RAIN_COLORS[nutrientIdx]!);
  mesh.position.set(x, FOOD_RAIN_START_Y, z);
  mesh.scale.setScalar(foodRainDropInScale01(0));
  if (window.scene) window.scene.add(mesh);
  if (typeof stageDecorations !== 'undefined') stageDecorations.push(mesh);
  foodRain.drops.push({ mesh, x, y: FOOD_RAIN_START_Y, z, nutrient, age: 0 });
  foodRain.spawned++;
}

function removeFoodRainDrop(index: number, exitKind?: 'collect' | 'land'): void {
  if (!foodRain) return;
  const drop = foodRain.drops[index];
  if (!drop) return;
  foodRain.drops.splice(index, 1);
  // 取得・着地は判定確定のまま、見た目だけ退場包絡へ渡す(ループ25)
  if (exitKind && drop.mesh) {
    foodRainDropExits.push({ mesh: drop.mesh, t: 0, kind: exitKind, x: drop.x, y: drop.y, z: drop.z });
    return;
  }
  disposeFoodRainDropMesh(drop.mesh);
}

/** 栄養を胃袋に入れてトーストで知らせる(食べ物の雨・お菓子の家共通) */
function grantSurpriseNutrient(nutrient: 'protein' | 'carb' | 'fat' | 'vitamin' | 'mineral', leadText: string): void {
  if (typeof addNutrient === 'function') addNutrient(nutrient);
  const name = (typeof (window as any).getNutritionDisplayName === 'function')
    ? (window as any).getNutritionDisplayName(nutrient) : nutrient;
  if (typeof window.showToast === 'function') window.showToast(`${leadText}「${name}」が胃袋に入ったよ。`);
  if (typeof SFX !== 'undefined' && typeof (SFX as any).chest === 'function') (SFX as any).chest();
}

/** お菓子の家を置く(壁4面とクリームの屋根。食べると壁が1面ずつ消える) */
function spawnCandyHouse(x: number, z: number, r: number, c: number, stageNo: number): CandyHouse | null {
  const scene = (typeof window !== 'undefined') ? window.scene : null;
  if (!scene) return null;
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xff9db1, roughness: 0.7 });
  const creamMat = new THREE.MeshStandardMaterial({ color: 0xfff2c0, roughness: 0.6 });
  const floor = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.12, 1.9), creamMat);
  floor.position.y = 0.06;
  group.add(floor);
  const mkWall = (w: number, d: number, px: number, pz: number): any => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 1.1, d), wallMat);
    m.position.set(px, 0.65, pz);
    group.add(m);
    return m;
  };
  const wallF = mkWall(1.9, 0.12, 0, 0.9);
  const wallB = mkWall(1.9, 0.12, 0, -0.9);
  const wallL = mkWall(0.12, 1.7, -0.9, 0);
  const wallR = mkWall(0.12, 1.7, 0.9, 0);
  const door = new THREE.Mesh(
    new THREE.BoxGeometry(0.45, 0.7, 0.06),
    new THREE.MeshStandardMaterial({ color: 0x8a5a3b, roughness: 0.8 })
  );
  door.position.set(0, -0.2, 0.09);
  wallF.add(door);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(1.55, 0.85, 4), creamMat);
  roof.position.y = 1.65;
  roof.rotation.y = Math.PI / 4;
  group.add(roof);
  const marker = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xff5b75 })
  );
  marker.position.y = 2.4;
  group.add(marker);
  scene.add(group);
  if (typeof stageDecorations !== 'undefined') stageDecorations.push(group);
  const rec: CandyHouse = {
    group, walls: [wallF, wallL, wallR, wallB], x, z, r, c, stageNo,
    bites: 0, done: false, promptOpen: false, promptAnswered: false,
  };
  candyHouses.push(rec);
  return rec;
}

/** お菓子の家の魔女戦を始める。道中イベント戦と同じ扱い(isEventBattle で逃走不可)。
 *  魔女はそのステージ帯の雑魚プールから選ぶため、捕獲は通常敵と同じ扱い。 */
function startCandyWitchBattle(house: CandyHouse): void {
  const types: any[] = (typeof ENEMY_TYPES !== 'undefined') ? ENEMY_TYPES : ((typeof window !== 'undefined' ? window.ENEMY_TYPES : null) || []);
  const idx = pickCandyWitchTypeIdx(house.stageNo, types);
  const type = idx >= 0 ? types[idx] : null;
  if (!type) {
    if (typeof window.showToast === 'function') window.showToast('魔女は いなかったみたい……');
    return;
  }
  const hp = (typeof window.scaleEnemyHp === 'function') ? window.scaleEnemyHp(type.baseHp, house.stageNo) : type.baseHp;
  const enemy: any = {
    type, hp, maxHp: hp, alive: true, isBoss: false, mesh: null,
    eventGroupSize: 1,
    isEventBattle: true,
    atkDebuffMult: 1, atkDebuffTurns: 0, bound: false,
  };
  const begin = () => {
    if (typeof actuallyStartBattle === 'function') actuallyStartBattle(enemy);
  };
  if (typeof window.beginBattleWithLoading === 'function') window.beginBattleWithLoading(begin);
  else begin();
}

/** お菓子の家を食べたあとの大きさ(1口ごとに0.88倍。従来の即時縮小と同じ終端) */
function candyHouseGroupScale01(bites: number): number {
  return Math.pow(0.88, Math.max(0, bites));
}
const CANDY_HOUSE_BITE_SEC = 0.35;
function candyHouseBiteEase01(p: number): number {
  const c = Math.max(0, Math.min(1, p));
  return c * c * (3 - 2 * c);
}
/**
 * 壁を食べる見た目の包絡(2026/12/16 追加・モーション点検ループ25)。
 * 以前は壁が二値消失し、家全体も1フレームで0.88倍に跳んでいた。
 * 栄養・回数・魔女戦の判定は即時確定のまま、壁は縮んで沈み、
 * 家は同じ終端倍率へ0.35秒で寄せる。
 */
function updateCandyHouseBiteAnims(dt: number): void {
  const step = Math.max(0, Math.min(dt || 0, 0.1));
  for (const h of candyHouses) {
    const anim = h.biteAnim;
    if (!anim) continue;
    anim.t += step / CANDY_HOUSE_BITE_SEC;
    const p = candyHouseBiteEase01(anim.t);
    if (anim.wall) {
      const sc = Math.max(0.001, 1 - p);
      anim.wall.scale.set(sc, sc, sc);
      anim.wall.position.y = 0.65 * (1 - p) + 0.1 * p;
    }
    if (h.group && h.group.scale) {
      h.group.scale.setScalar(anim.fromScale + (anim.toScale - anim.fromScale) * p);
    }
    if (anim.t >= 1) {
      if (anim.wall) {
        anim.wall.visible = false;
        anim.wall.scale.set(1, 1, 1);
        anim.wall.position.y = 0.65;
      }
      h.biteAnim = null;
    }
  }
}

/** お菓子の家の壁を1回食べる。3回目で魔女戦になる。
 *  2026/12/11 変更(ユーザー決定): 食べられない理由は栄養が満ちている状態にそろえる。
 *  栄養総攻撃で消費すれば島へ戻らなくてもまた食べられる。入り直しでも回復する。 */
function eatCandyHouseWall(house: CandyHouse): void {
  if (house.done) return;
  if (typeof (window as any).isNutrientBufferFull === 'function' && (window as any).isNutrientBufferFull()) {
    house.promptAnswered = true;
    if (typeof window.showToast === 'function') {
      window.showToast('栄養がいっぱい……栄養総攻撃で消費すると また食べられる（食べなくても先へ進めるよ）');
    }
    return;
  }
  house.bites++;
  const nutrient = SURPRISE_NUTRIENTS[Math.floor(Math.random() * SURPRISE_NUTRIENTS.length)]!;
  grantSurpriseNutrient(nutrient, 'お菓子の壁を食べた！');
  const wall = house.walls[house.bites - 1];
  if (house.bites < CANDY_HOUSE_MAX_BITES) {
    // 壁の消失と家の縮小は包絡で見せる(3回目は魔女戦への遷移で家ごと外れる)
    house.biteAnim = {
      wall: wall || null, t: 0,
      fromScale: (house.group && house.group.scale && typeof house.group.scale.x === 'number')
        ? house.group.scale.x : candyHouseGroupScale01(house.bites - 1),
      toScale: candyHouseGroupScale01(house.bites),
    };
  } else if (wall) {
    wall.visible = false;
  }
  house.promptAnswered = true;
  if (house.bites >= CANDY_HOUSE_MAX_BITES) {
    house.done = true;
    if (typeof SFX !== 'undefined' && typeof SFX.surprisePop === 'function') SFX.surprisePop();
    if (typeof window.showToast === 'function') window.showToast('お菓子の家から 魔女が あらわれた！');
    if (window.scene && house.group) window.scene.remove(house.group);
    if (house.group && typeof disposeStageGeometry === 'function') disposeStageGeometry(house.group);
    if (house.group && typeof stageDecorations !== 'undefined') stageDecorations = stageDecorations.filter(d => d !== house.group);
    startCandyWitchBattle(house);
  } else if (house.bites === CANDY_HOUSE_MAX_BITES - 1) {
    if (typeof window.showToast === 'function') window.showToast('家の中から 怒った声が聞こえる……！');
  }
}

/** 今のフロアに驚き要素5つを置く。resetExploration() から呼ぶ。
 *  対象外のステージ・候補が無いフロアでは何もしない。 */
function spawnSurpriseElementsForStage(grid: MazeCell[][], startR: number = 0, startC: number = 0, stageLabel: string = '', hotspots: Array<{ r: number; c: number }> = []): void {
  clearSurpriseElements();
  const stageNo = typeof currentStageNo === 'number' ? currentStageNo : 1;
  if (SURPRISE_STAGES.indexOf(stageNo) < 0) return;
  if (!grid) return;
  if (typeof isCurrentVillage !== 'undefined' && isCurrentVillage) return;
  const floorIdx = surpriseFloorIdxFromLabel(stageLabel);
  surpriseStartR = startR;
  surpriseStartC = startC;
  const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 15;
  const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 15;
  const far = (typeof findFarthestCell === 'function') ? findFarthestCell(grid, cols, rows, startR, startC) : null;
  const farR = far ? far.r : rows - 1;
  const farC = far ? far.c : cols - 1;
  // 2026/12/11 修正(配置重なり): ゴール(ボス門/階段)と固定宝箱のセルは、
  // ブレイド前の最奥セルで決まるため、ブレイド後の最奥(far)とずれることがある。
  // ずれた場合に偽の出口・大群・お菓子の家が門や固定宝箱のセルへ重なっていた
  // (実測: ステージ7・2階で偽の出口がボス門セル、大群が固定宝箱セルと一致)。
  // ステージ側が渡す実ゴール/固定宝箱セル(hotspots)の近くも候補から外す。
  const hotspotList = Array.isArray(hotspots) ? hotspots : [];
  const nearHotspot = (r: number, c: number): boolean =>
    hotspotList.some(h => Math.max(Math.abs(r - h.r), Math.abs(c - h.c)) < 2);
  const edgeNearHotspot = (r: number, c: number, dir: 'E' | 'S'): boolean =>
    nearHotspot(r, c) || (dir === 'E' ? nearHotspot(r, c + 1) : nearHotspot(r + 1, c));
  const usedCells = new Set<string>();
  // 壁ミミックの辺は倒すまで通れないため、川の配置検証では塞がれた辺として扱う
  const mimicBlockedEdges = new Set<string>();

  // 1 壁ミミック(壁の辺を1つ選び、グリッドの壁を外して抜け道にする)
  const walledEdges = findSurpriseWalledEdges(grid, cols, rows, startR, startC, farR, farC)
    .filter(e => !edgeNearHotspot(e.r, e.c, e.dir));
  const wallPick = surprisePick(walledEdges, stageNo, floorIdx, 3);
  if (wallPick) {
    const a = grid[wallPick.r]![wallPick.c]!;
    if (wallPick.dir === 'E') {
      a.walls.E = false;
      grid[wallPick.r]![wallPick.c + 1]!.walls.W = false;
    } else {
      a.walls.S = false;
      grid[wallPick.r + 1]![wallPick.c]!.walls.N = false;
    }
    mimicBlockedEdges.add(`${wallPick.r},${wallPick.c},${wallPick.dir}`);
    const pos = movingChocoWallEdgePosition(wallPick.r, wallPick.c, wallPick.dir);
    spawnWallMimicDisguise(pos.x, pos.z, pos.axis, wallPick, stageNo, floorIdx);
  }

  // 2 落とし穴(1階だけ。落ちるとふりだしに戻される)
  if (floorIdx === 0) {
    const corridorCells = findSurpriseCorridorCells(grid, cols, rows, startR, startC, farR, farC)
      .filter(cd => !usedCells.has(`${cd.r},${cd.c}`) && !nearHotspot(cd.r, cd.c));
    const pitPick = surprisePick(corridorCells, stageNo, floorIdx, 11);
    if (pitPick) {
      usedCells.add(`${pitPick.r},${pitPick.c}`);
      spawnPitfallTile(cellToWorldX(pitPick.c), cellToWorldZ(pitPick.r), pitPick.r, pitPick.c);
    }
  }

  // 3 チョコの川(直線廊下。種の2マスから、同じ向きの廊下が続く限り
  //    最大 CHOCO_RIVER_MAX_CELLS マスまで広げる。2026/12/04 変更)
  // 2026/12/09 変更: 流れに逆らえなくなったため、配置前に
  // validateChocoRiverPlacement で「流れが入口→ゴール向き」かつ
  // 「下流端から入口へ戻るループがある」ことを確かめる。成立しない
  // 候補は別の候補を選び、どれも成立しなければ川を置かない。
  const riverCorridors = findSurpriseRiverCorridors(grid, cols, rows, startR, startC, farR, farC)
    .filter(rc => !usedCells.has(`${rc.r},${rc.c}`) && !usedCells.has(`${rc.r2},${rc.c2}`)
      && !nearHotspot(rc.r, rc.c) && !nearHotspot(rc.r2, rc.c2));
  {
    // 広げられる先は「まっすぐな廊下のセル(同じ向き)」だけ。廊下セルは
    // スタート・最奥の近くを既に除いてあるので、進行の要所には広がらない。
    // 落とし穴など先に置いた要素のセル(usedCells)にも広げない。
    const corridorOrient = new Map<string, string>(
      findSurpriseCorridorCells(grid, cols, rows, startR, startC, farR, farC)
        .filter(cd => !nearHotspot(cd.r, cd.c))
        .map(cd => [`${cd.r},${cd.c}`, cd.orient] as [string, string]));
    const expandRiverCells = (seed: { r: number; c: number; r2: number; c2: number; axis: 'x' | 'z' }): Array<{ r: number; c: number }> => {
      const wantOrient = seed.axis === 'x' ? 'ew' : 'ns';
      const stepR = seed.axis === 'z' ? 1 : 0;
      const stepC = seed.axis === 'x' ? 1 : 0;
      let headR = seed.r, headC = seed.c;
      let tailR = seed.r2, tailC = seed.c2;
      let cellCount = 2;
      while (cellCount < CHOCO_RIVER_MAX_CELLS) {
        const nr = headR - stepR, nc = headC - stepC;
        if (corridorOrient.get(`${nr},${nc}`) !== wantOrient || usedCells.has(`${nr},${nc}`)) break;
        headR = nr; headC = nc; cellCount++;
      }
      while (cellCount < CHOCO_RIVER_MAX_CELLS) {
        const nr = tailR + stepR, nc = tailC + stepC;
        if (corridorOrient.get(`${nr},${nc}`) !== wantOrient || usedCells.has(`${nr},${nc}`)) break;
        tailR = nr; tailC = nc; cellCount++;
      }
      const cells: Array<{ r: number; c: number }> = [];
      for (let i = 0; i < cellCount; i++) cells.push({ r: headR + stepR * i, c: headC + stepC * i });
      return cells;
    };
    // 決定的な候補順(従来の surprisePick の位置から回す)。3マス以上に
    // 広がる成立候補を優先し、無ければ2マスの成立候補を使う。
    const startIdx = riverCorridors.length > 0 ? (stageNo * 31 + floorIdx * 17 + 23) % riverCorridors.length : 0;
    let chosen: { axis: 'x' | 'z'; cells: Array<{ r: number; c: number }>; check: ChocoRiverPlacementCheck } | null = null;
    let fallback: { axis: 'x' | 'z'; cells: Array<{ r: number; c: number }>; check: ChocoRiverPlacementCheck } | null = null;
    for (let i = 0; i < riverCorridors.length && !chosen; i++) {
      const seed = riverCorridors[(startIdx + i) % riverCorridors.length]!;
      const expanded = expandRiverCells(seed);
      const variants = expanded.length > 2
        ? [expanded, [{ r: seed.r, c: seed.c }, { r: seed.r2, c: seed.c2 }]]
        : [expanded];
      for (const cells of variants) {
        const check = validateChocoRiverPlacement(grid, cols, rows, startR, startC, farR, farC, cells, seed.axis, mimicBlockedEdges);
        if (!check.ok) continue;
        // ベルトと逆向きに重なる川は置かない(逆流防止。向きが同じ重なりは可)
        if (chocoRiverConflictsBelt(cells, seed.axis, check.dirSign, chocoRiverBeltDirs)) continue;
        if (cells.length >= 3) { chosen = { axis: seed.axis, cells, check }; break; }
        if (!fallback) fallback = { axis: seed.axis, cells, check };
      }
    }
    // まっすぐな廊下の候補がどれも成立しないフロアでは、横の開口がある
    // セルを含む区間も候補にする(戻りループのある区間を拾うため)。
    if (!chosen && !fallback) {
      const segments = findSurpriseRiverSegments(grid, cols, rows, startR, startC, farR, farC, usedCells)
        .filter(seg => !seg.cells.some(cell => nearHotspot(cell.r, cell.c)));
      if (segments.length > 0) {
        const segStartIdx = (stageNo * 31 + floorIdx * 17 + 23) % segments.length;
        for (let i = 0; i < segments.length && !chosen; i++) {
          const seg = segments[(segStartIdx + i) % segments.length]!;
          const check = validateChocoRiverPlacement(grid, cols, rows, startR, startC, farR, farC, seg.cells, seg.axis, mimicBlockedEdges);
          if (!check.ok) continue;
          if (chocoRiverConflictsBelt(seg.cells, seg.axis, check.dirSign, chocoRiverBeltDirs)) continue;
          if (seg.cells.length >= 3) chosen = { axis: seg.axis, cells: seg.cells, check };
          else if (!fallback) fallback = { axis: seg.axis, cells: seg.cells, check };
        }
      }
    }
    const riverChoice = chosen ?? fallback;
    if (riverChoice) {
      const cells = riverChoice.cells;
      for (const cell of cells) usedCells.add(`${cell.r},${cell.c}`);
      const head = cells[0]!, tail = cells[cells.length - 1]!;
      const cx = (cellToWorldX(head.c) + cellToWorldX(tail.c)) / 2;
      const cz = (cellToWorldZ(head.r) + cellToWorldZ(tail.r)) / 2;
      const orderedCells = riverChoice.check.dirSign === 1 ? cells : cells.slice().reverse();
      spawnChocoRiver(cx, cz, riverChoice.axis, riverChoice.check.dirSign, cells.length, orderedCells);
    }
  }

  // 4 敵の大群(行き止まり)
  const deadEnds = findSurpriseDeadEnds(grid, cols, rows, startR, startC, farR, farC)
    .filter(d => !usedCells.has(`${d.r},${d.c}`) && !nearHotspot(d.r, d.c));
  const swarmPick = surprisePick(deadEnds, stageNo, floorIdx, 41);
  if (swarmPick) {
    usedCells.add(`${swarmPick.r},${swarmPick.c}`);
    swarmZones.push({ x: cellToWorldX(swarmPick.c), z: cellToWorldZ(swarmPick.r), r: swarmPick.r, c: swarmPick.c, used: false });
  }

  // 5 偽の出口(行き止まり。大群と別の場所)
  const fakePick = surprisePick(deadEnds.filter(d => !usedCells.has(`${d.r},${d.c}`)), stageNo, floorIdx, 59);
  if (fakePick) {
    usedCells.add(`${fakePick.r},${fakePick.c}`);
    const hasFloor2 = surpriseHasFloor2(stageNo);
    const kind: 'stairs' | 'boss' = (hasFloor2 && floorIdx === 0) ? 'stairs' : 'boss';
    spawnFakeExit(cellToWorldX(fakePick.c), cellToWorldZ(fakePick.r), kind, fakePick.r, fakePick.c);
  }

  // 6・7 食べ物の雨 / お菓子の家(2026/12/10 追加)。1回の入場でどちらか
  // 1つまでを決定的に選び、既存の5つとは usedCells で場所を競合させない。
  const eventKind = surpriseEventKindForFloor(stageNo, floorIdx);
  if (eventKind === 'rain') {
    const cells = findSurpriseOpenCells(grid, cols, rows, startR, startC, farR, farC)
      .filter(cell => !usedCells.has(`${cell.r},${cell.c}`) && !nearHotspot(cell.r, cell.c));
    if (cells.length > 0) {
      foodRain = {
        active: true, started: false, elapsed: 0, spawnTimer: 0, spawned: 0,
        collected: 0, endToastShown: false, drops: [], cells, cols, rows,
      };
    }
  } else if (eventKind === 'candyHouse') {
    const candyDeadEnds = deadEnds.filter(d => !usedCells.has(`${d.r},${d.c}`));
    const candyPick = surprisePick(candyDeadEnds, stageNo, floorIdx, 83)
      ?? surprisePick(
        findSurpriseOpenCells(grid, cols, rows, startR, startC, farR, farC).filter(cell => !usedCells.has(`${cell.r},${cell.c}`) && !nearHotspot(cell.r, cell.c)),
        stageNo, floorIdx, 83);
    if (candyPick) {
      usedCells.add(`${candyPick.r},${candyPick.c}`);
      spawnCandyHouse(cellToWorldX(candyPick.c), cellToWorldZ(candyPick.r), candyPick.r, candyPick.c, stageNo);
    }
  }
}

/** 夜だけの宝箱(2026/12/03 追加 dk)。夜の時間帯だけ、行き止まりに宝箱が1つ出る。
 *  日付キー入りのIDなので、開けたら翌日まで出ない(開封済みなら spawnChest が false を返す)。
 *  場所は日付で変わる(決定的)。大群・偽の出口と別の場所にするため salt は大きめに。
 *  2026/12/06 変更(宝箱見直し Phase 2): 毎日復活する金箱は格と矛盾するため、ふつうの宝箱に格下げ。
 *  夕方限定の出現ギミックと日替わり復活はそのまま維持し、見た目と中身だけ普通格にした(IDは不変)。 */
function spawnNightChestForStage(grid: MazeCell[][], startR: number, startC: number, stageLabel: string, hotspots: Array<{ r: number; c: number }> = []): void {
  const stageNo = typeof currentStageNo === 'number' ? currentStageNo : 1;
  if (SURPRISE_STAGES.indexOf(stageNo) < 0) return;
  if (!grid) return;
  if (typeof isCurrentVillage !== 'undefined' && isCurrentVillage) return;
  if (typeof getGameTimeSlot !== 'function' || getGameTimeSlot() !== 'evening') return;
  const floorIdx = surpriseFloorIdxFromLabel(stageLabel);
  const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 15;
  const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 15;
  const far = (typeof findFarthestCell === 'function') ? findFarthestCell(grid, cols, rows, startR, startC) : null;
  const farR = far ? far.r : rows - 1;
  const farC = far ? far.c : cols - 1;
  // 2026/12/11 修正(配置重なり): 実ゴール/固定宝箱セルの近くには夜の宝箱も置かない
  let deadEnds = findSurpriseDeadEnds(grid, cols, rows, startR, startC, farR, farC)
    .filter(d => !(Array.isArray(hotspots) ? hotspots : []).some(h => Math.max(Math.abs(d.r - h.r), Math.abs(d.c - h.c)) < 2));
  // 2026/12/14 修正(最後の全点検): ステージ16は移動がトロッコだけのため、
  // ホームから歩いて届かない行き止まりに置くと、出現の案内だけ出て
  // 開けられない宝箱になる(実測: (5,6)は徒歩範囲の外だった)。
  // ホームから徒歩範囲の中だけで届くセルに絞り、無ければ置かない。
  if (stageNo === 16 && typeof window !== 'undefined'
    && typeof (window as any).stage16WalkReachableKeysForGrid === 'function' && far) {
    const bossHotspot = (Array.isArray(hotspots) && hotspots.length) ? hotspots[0]! : { r: farR, c: farC };
    const reachable = (window as any).stage16WalkReachableKeysForGrid(
      grid, cols, rows, bossHotspot,
      typeof window.CELL === 'number' ? window.CELL : 5) as Set<string>;
    deadEnds = deadEnds.filter(d => reachable.has(`${d.r},${d.c}`));
  }
  const dayKey = (typeof getGameDayKey === 'function') ? getGameDayKey() : '';
  let daySalt = 0;
  for (let i = 0; i < dayKey.length; i++) daySalt = (daySalt * 31 + dayKey.charCodeAt(i)) >>> 0;
  const pick = surprisePick(deadEnds, stageNo, floorIdx, 71 + (daySalt % 97));
  if (!pick) return;
  const id = `night-chest-${stageNo}-${floorIdx}-${dayKey}`;
  const spawned = (typeof spawnChest === 'function') ? spawnChest(cellToWorldX(pick.c), cellToWorldZ(pick.r), false, id, false, true) : false; // 夜の宝箱も途中出現はせり上がり(ループ22統合)
  if (spawned && typeof window.showToast === 'function') {
    window.showToast('夜だけの宝箱が あらわれた！');
  }
}

/** 驚き要素を全部片付ける(ステージ切り替え時。clearStageObjects() から呼ぶ)。 */
/**
 * 壁ミミックの見た目を破棄する。擬態の本体は全壁共有の wallMat を
 * 使うため、disposeStageGeometry(マテリアルごと破棄)では共有
 * マテリアルまで壊れる。ジオメトリと専用マテリアル(ひび・目)だけ
 * 破棄する。場面片付けとステージ6の厨房前除去で共用する。
 */
function disposeWallMimicGroup(group: any): void {
  if (!group || typeof group.traverse !== 'function') return;
  group.traverse((obj: any) => {
    if (obj.geometry && typeof obj.geometry.dispose === 'function') obj.geometry.dispose();
    const mats = Array.isArray(obj.material) ? obj.material : (obj.material ? [obj.material] : []);
    mats.forEach((mat: any) => {
      if (typeof wallMat !== 'undefined' && mat === wallMat) return;
      if (mat.map && typeof mat.map.dispose === 'function') mat.map.dispose();
      if (typeof mat.dispose === 'function') mat.dispose();
    });
  });
}
if (typeof window !== 'undefined') (window as any).disposeWallMimicGroup = disposeWallMimicGroup;

function clearSurpriseElements(): void {
  pitfallFallState = null;
  (window as any).surprisePitfallFalling = false;
  const scene = (typeof window !== 'undefined') ? window.scene : null;
  for (const m of wallMimics) {
    if (typeof mazeWallColliders !== 'undefined') {
      mazeWallColliders = mazeWallColliders.filter(c => c !== m.collider);
    }
    if (scene && m.group) scene.remove(m.group);
    disposeWallMimicGroup(m.group);
    if (typeof stageDecorations !== 'undefined') stageDecorations = stageDecorations.filter(d => d !== m.group);
  }
  wallMimics = [];
  for (const p of pitfalls) {
    if (scene && p.group) scene.remove(p.group);
    if (typeof disposeStageGeometry === 'function' && p.group) disposeStageGeometry(p.group);
    if (typeof stageDecorations !== 'undefined') stageDecorations = stageDecorations.filter(d => d !== p.group);
  }
  pitfalls = [];
  for (const r of chocoRivers) {
    if (scene && r.group) scene.remove(r.group);
    if (typeof disposeStageGeometry === 'function' && r.group) disposeStageGeometry(r.group);
    if (typeof stageDecorations !== 'undefined') stageDecorations = stageDecorations.filter(d => d !== r.group);
  }
  chocoRivers = [];
  if (typeof puddingFloors !== 'undefined') {
    for (const pf of puddingFloors) {
      if (scene && pf.mesh) scene.remove(pf.mesh);
      if (typeof disposeStageGeometry === 'function' && pf.mesh) disposeStageGeometry(pf.mesh);
    }
    puddingFloors = [];
    puddingBounce = null;
    puddingPrevPlayerPos = null;
  }
  swarmZones = [];
  for (const f of fakeExits) {
    if (scene && f.mesh) scene.remove(f.mesh);
    if (typeof disposeStageGeometry === 'function' && f.mesh) disposeStageGeometry(f.mesh);
    if (typeof stageDecorations !== 'undefined') stageDecorations = stageDecorations.filter(d => d !== f.mesh);
  }
  fakeExits = [];
  if (foodRain) {
    for (const d of foodRain.drops) {
      if (scene && d.mesh) scene.remove(d.mesh);
      if (typeof disposeStageGeometry === 'function' && d.mesh) disposeStageGeometry(d.mesh);
      if (typeof stageDecorations !== 'undefined') stageDecorations = stageDecorations.filter(s => s !== d.mesh);
    }
  }
  foodRain = null;
  for (const exit of foodRainDropExits) disposeFoodRainDropMesh(exit.mesh);
  foodRainDropExits = [];
  for (const h of candyHouses) {
    if (scene && h.group) scene.remove(h.group);
    if (typeof disposeStageGeometry === 'function' && h.group) disposeStageGeometry(h.group);
    if (typeof stageDecorations !== 'undefined') stageDecorations = stageDecorations.filter(d => d !== h.group);
  }
  candyHouses = [];
}

/** 驚き要素の毎フレーム更新。main.ts のフィールド探索分岐から呼ぶ
 *  (会話・メニュー・戦闘中はその分岐に入らないので、自然に止まる)。 */
function updateSurpriseElements(dt: number): void {
  if (wallMimics.length === 0 && pitfalls.length === 0 && chocoRivers.length === 0 && swarmZones.length === 0 && fakeExits.length === 0 && !foodRain && candyHouses.length === 0) return;
  if (typeof currentMapMode !== 'undefined' && currentMapMode !== 'stage') return;
  if (typeof isCurrentVillage !== 'undefined' && isCurrentVillage) return;
  if (typeof battleState !== 'undefined' && battleState) return;
  if (typeof dialogueOpen !== 'undefined' && dialogueOpen) return;
  if (typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen) return;
  // 2026/12/13 追加(ステージ16刷新): トロッコ乗車中は驚き要素を発動させない
  // (壁ミミックの飛び出し・落とし穴などで乗車が壊れないように)
  if (typeof window !== 'undefined' && (window as any).stage16TrolleyRiding) return;
  const player = (typeof window !== 'undefined') ? window.player : null;
  if (!player) return;
  const now = performance.now();
  const dtMs = Math.max(0, Math.min(dt, 0.1)) * 1000;
  // 2026/12/16 修正(モーション点検ループ13・横展開): 壁ミミックの目の
  // 点滅位相は実時間ではなく環境時計で見る(会話・メニュー・縦持ちで
  // 止まっている間に位相だけ進まない。周期4000ms・開く550msは不変)。
  const eyeNowMs = (typeof fieldEnvTimeSec === 'function') ? fieldEnvTimeSec() * 1000 : now;

  // 1 壁ミミック(目の点滅・飛び出し・倒されたら抜け道が開く)
  for (const m of wallMimics) {
    const eyeScale = m.popped ? 0 : wallMimicEyeScale01(eyeNowMs, m.eyePhase);
    for (const eye of m.eyes) {
      eye.visible = eyeScale > 0.02;
      if (eye.scale) eye.scale.setScalar(Math.max(0.01, eyeScale));
    }
    if (m.popped) {
      // 剥がれ演出: プレイヤーの反対側へ倒れながら沈んで消える
      if (m.group && m.group.visible && (m.peelT ?? 1) < 1) {
        m.peelT = Math.min(1, (m.peelT ?? 0) + Math.max(0, Math.min(dt, 0.1)) / ENEMY_SPAWN_RISE_SEC);
        const p = m.peelT;
        const eased = p * p * (3 - 2 * p);
        const side = m.peelSide ?? 1;
        if (m.axis === 'x') {
          m.group.rotation.z = side * eased * 0.55;
          m.group.position.x = m.x - side * eased * 0.25;
        } else {
          m.group.rotation.x = -side * eased * 0.55;
          m.group.position.z = m.z - side * eased * 0.25;
        }
        m.group.position.y = wallMimicPeelSinkY(p); // ループ33: 終端は床下まで沈み切る
        if (p >= 1) {
          m.group.visible = false;
          m.group.rotation.set(0, 0, 0);
          m.group.position.set(m.x, 0, m.z);
        }
      }
      // 倒されたら当たり判定を外す(抜け道が開く)。逃げられたら塞いだまま。
      if (!m.defeated && m.enemy && !m.enemy.alive) {
        m.defeated = true;
        if (typeof mazeWallColliders !== 'undefined') {
          mazeWallColliders = mazeWallColliders.filter(c => c !== m.collider);
        }
        if (typeof window.showToast === 'function') window.showToast('板チョコを たおした！ 抜け道が ひらけた！');
      }
      continue;
    }
    const dist = Math.hypot(player.position.x - m.x, player.position.z - m.z);
    if (dist < 6 && !m.introToastShown) {
      m.introToastShown = true;
      // 目が開いているのを見たことがあるプレイヤーへの、さりげないヒント
      if (typeof window.showToast === 'function') window.showToast('この壁、なんだか 様子がおかしい……？');
    }
    if (dist < WALL_MIMIC_TRIGGER_DIST) popWallMimic(m);
  }

  // 2 落とし穴(落下中は落下アニメだけ進める)
  if (pitfallFallState) {
    const fs = pitfallFallState;
    if (fs.phase === 'dropping') {
      fs.t += dtMs;
      if (player) player.position.y = -pitfallFallEase01(fs.t / PITFALL_FALL_MS) * 2.4;
      if (fs.pitfall && fs.pitfall.hole) {
        const k = pitfallHoleOpen01(fs.t / PITFALL_FALL_MS);
        fs.pitfall.hole.scale.set(k, 1, k);
      }
      if (fs.t >= PITFALL_FALL_MS) {
        fs.phase = 'transitioning';
        if (typeof (window as any).showTransitionLoading === 'function') {
          // 2026/12/07 追加(ロード画面の見直し): 落ちた先のステージ名だけ添える
          // (豆知識は出さず、驚きの間を保つ)。
          const fallInfo = (typeof (window as any).getStageLoadingInfo === 'function' && typeof currentStageNo === 'number')
            ? (window as any).getStageLoadingInfo(currentStageNo) : null;
          (window as any).showTransitionLoading('fall', fallInfo ? { destination: fallInfo.name } : undefined);
        }
        if (typeof (window as any).afterTwoFrames === 'function') (window as any).afterTwoFrames(runPitfallTransition);
        else runPitfallTransition();
      }
    }
  } else {
    for (const p of pitfalls) {
      if (p.used) continue;
      const dist = Math.hypot(player.position.x - p.x, player.position.z - p.z);
      if (dist < 3 && !p.hintShown) {
        p.hintShown = true;
        if (typeof window.showToast === 'function') window.showToast('ひび割れた床。踏むと落ちる');
      }
      if (dist < PITFALL_TRIGGER_DIST) triggerPitfall(p);
    }
  }

  // 3 チョコの川(立っていると流される。筋も流れる)
  for (const river of chocoRivers) {
    const len = river.len ?? (typeof window.CELL === 'number' ? window.CELL : 4) * 2;
    river.flowT += dt * CHOCO_RIVER_SPEED * 0.6;
    // 筋は実際に流される向きへ動かす(2026/12/04 修正: 以前は川の向きに
    // 関わらず常に+方向へ動いていて、逆流して見える川があった)
    const flowSign = river.axis === 'x' ? river.dirX : river.dirZ;
    river.stripes.forEach((stripe: any, i: number) => {
      const base = river.stripeBase[i] ?? 0;
      const along = ((((base + river.flowT * flowSign) % len) + len) % len) - len / 2;
      if (river.axis === 'x') stripe.position.set(along, 0.095, 0);
      else stripe.position.set(0, 0.095, along);
      // loop47: 巻き戻しの端で等倍のまま瞬間移動しないよう、流れ方向の
      // 大きさだけ端で落とす(川幅方向・高さは等倍のまま)
      const edgeScale = Math.max(0.001, chocoRiverStripeEdgeScale01(along, len));
      if (stripe.scale) {
        if (river.axis === 'x') stripe.scale.set(edgeScale, 1, 1);
        else stripe.scale.set(1, 1, edgeScale);
      }
    });
    // 泡は流れに合わせて小さく上下する
    for (const b of river.bubbles ?? []) {
      b.mesh.position.y = b.baseY + Math.sin(river.flowT * 2.2 + b.phase) * 0.025;
    }
    const drift = chocoRiverDriftAt(river, player.position.x, player.position.z);
    if (drift) {
      if (!river.hintShown) {
        river.hintShown = true;
        if (typeof window.showToast === 'function') window.showToast('チョコの川。流れに逆らえない');
      }
      applyChocoRiverDrift(player, drift, dt);
    }
  }

  // 4 敵の大群(行き止まりに入ったら湧く)
  for (const zone of swarmZones) {
    if (zone.used) continue;
    const dist = Math.hypot(player.position.x - zone.x, player.position.z - zone.z);
    if (dist < SWARM_TRIGGER_DIST) triggerSwarmZone(zone);
  }

  // 5 偽の出口(近づいたら確認ダイアログ。本物と同じ文面が罠)
  for (const f of fakeExits) {
    // 2026/12/09 追加: ダイアログが開いていないのに promptOpen が残っていたら古い待ち状態として戻す
    if (f.promptOpen && !(window as any).confirmDialogOpen) f.promptOpen = false;
    if (f.used || f.promptOpen) continue;
    const dist = Math.hypot(player.position.x - f.x, player.position.z - f.z);
    if (dist < FAKE_EXIT_TRIGGER_DIST && !f.promptAnswered) {
      // 2026/12/03 修正(バグ修正の弾・M3): 開けたときだけ promptOpen を立てる。
      // 旧: 開く前に立てていたので、他のダイアログが開いているときに上書きされて
      // promptOpen がずっと true のままになり、偽の出口の判定が止まることがあった。
      if (typeof (window as any).openConfirmDialog === 'function') {
        const opened = (window as any).openConfirmDialog({
          message: (f.kind === 'stairs' ? '2かいへ すすみますか？' : 'ボスの間へ すすみますか？') + '\n'
            + (f.kind === 'stairs' ? 'この先は 2かいへの かいだんだ' : 'この先に入ると、たおすまで もどれません'),
          yesLabel: 'すすむ',
          noLabel: 'やめる',
          onYes: () => { f.promptOpen = false; triggerFakeExit(f); },
          onNo: () => { f.promptOpen = false; f.promptAnswered = true; },
        });
        if (opened) f.promptOpen = true;
      }
    } else if (dist > FAKE_EXIT_RESET_DIST && f.promptAnswered) {
      f.promptAnswered = false;
    }
  }

  // 6 食べ物の雨(30秒間、到達できるセルにだけ落とす。キャッチで栄養)
  updateFoodRainDropExits(dt);
  if (foodRain && foodRain.active) {
    if (!foodRain.started) {
      foodRain.started = true;
      if (typeof window.showToast === 'function') window.showToast('空から 食べ物が 降ってきた！ キャッチしてね（取らなくても進めるよ）');
    }
    foodRain.elapsed += dt;
    if (foodRain.spawned < FOOD_RAIN_MAX && foodRain.elapsed < FOOD_RAIN_DURATION) {
      foodRain.spawnTimer += dt;
      while (foodRain.spawnTimer >= FOOD_RAIN_INTERVAL && foodRain.spawned < FOOD_RAIN_MAX) {
        foodRain.spawnTimer -= FOOD_RAIN_INTERVAL;
        spawnFoodRainDrop(player);
      }
    }
    for (let i = foodRain.drops.length - 1; i >= 0; i--) {
      const drop = foodRain.drops[i]!;
      drop.y -= FOOD_RAIN_FALL_SPEED * dt;
      drop.age += dt;
      if (drop.mesh) {
        drop.mesh.position.set(drop.x, drop.y, drop.z);
        drop.mesh.scale.setScalar(foodRainDropInScale01(drop.age));
      }
      if (foodRainCanCollect(drop.x, drop.y, drop.z, player.position.x, player.position.z)) {
        const nutrient = drop.nutrient;
        removeFoodRainDrop(i, 'collect');
        foodRain.collected++;
        grantSurpriseNutrient(nutrient, '食べ物をキャッチ！');
        continue;
      }
      if (drop.y <= 0.15) removeFoodRainDrop(i, 'land');
    }
    if (foodRain.elapsed >= FOOD_RAIN_DURATION && !foodRain.endToastShown) {
      foodRain.endToastShown = true;
      if (typeof window.showToast === 'function') window.showToast('食べ物の雨が やんだよ。');
    }
    if (foodRain.elapsed >= FOOD_RAIN_DURATION && foodRain.drops.length === 0) foodRain.active = false;
  }

  // 7 お菓子の家(近づいたら確認。3回食べると魔女戦)
  updateCandyHouseBiteAnims(dt);
  for (const h of candyHouses) {
    if (h.promptOpen && !(window as any).confirmDialogOpen) h.promptOpen = false;
    if (h.done || h.promptOpen) continue;
    const dist = Math.hypot(player.position.x - h.x, player.position.z - h.z);
    if (dist < CANDY_HOUSE_TRIGGER_DIST && !h.promptAnswered) {
      // 栄養が満ちている間は確認を出さず、回復方法を知らせる(離れれば再度聞ける)
      if (typeof (window as any).isNutrientBufferFull === 'function' && (window as any).isNutrientBufferFull()) {
        h.promptAnswered = true;
        if (typeof window.showToast === 'function') {
          window.showToast('栄養がいっぱい……栄養総攻撃で消費すると また食べられる（食べなくても先へ進めるよ）');
        }
        continue;
      }
      if (typeof (window as any).openConfirmDialog === 'function') {
        const opened = (window as any).openConfirmDialog({
          message: 'お菓子の家だ！\n壁を ひとくち 食べる？ 甘くて おいしいよ（食べなくても先へ進めるよ）',
          yesLabel: '食べる',
          noLabel: 'やめておく',
          onYes: () => { h.promptOpen = false; eatCandyHouseWall(h); },
          onNo: () => { h.promptOpen = false; h.promptAnswered = true; },
        });
        if (opened) h.promptOpen = true;
      }
    } else if (dist > CANDY_HOUSE_RESET_DIST && h.promptAnswered) {
      h.promptAnswered = false;
    }
  }
}
if (typeof window !== 'undefined') {
  (window as any).spawnSurpriseElementsForStage = spawnSurpriseElementsForStage;
  (window as any).updateSurpriseElements = updateSurpriseElements;
  // 検証用: 今のフロアの壁ミミック一覧(位置・飛び出し済みか)を読む
  (window as any).getWallMimics = () => wallMimics;
  (window as any).clearSurpriseElements = clearSurpriseElements;
  (window as any).surpriseFloorIdxFromLabel = surpriseFloorIdxFromLabel;
  (window as any).surprisePick = surprisePick;
  (window as any).findSurpriseWalledEdges = findSurpriseWalledEdges;
  (window as any).findSurpriseDeadEnds = findSurpriseDeadEnds;
  (window as any).findSurpriseCorridorCells = findSurpriseCorridorCells;
  (window as any).findSurpriseRiverCorridors = findSurpriseRiverCorridors;
  (window as any).findSurpriseRiverSegments = findSurpriseRiverSegments;
  (window as any).surpriseHasFloor2 = surpriseHasFloor2;
  (window as any).surpriseSwarmCount = surpriseSwarmCount;
  (window as any).surpriseEventKindForFloor = surpriseEventKindForFloor;
  (window as any).findSurpriseOpenCells = findSurpriseOpenCells;
  (window as any).pickCandyWitchTypeIdx = pickCandyWitchTypeIdx;
  (window as any).foodRainDropCell = foodRainDropCell;
  (window as any).foodRainCanCollect = foodRainCanCollect;
  (window as any).chocoRiverDriftAt = chocoRiverDriftAt;
  (window as any).getChocoRiverDriftAt = getChocoRiverDriftAt;
  (window as any).chocoRiverRemoveUpstreamComponent = chocoRiverRemoveUpstreamComponent;
  (window as any).validateChocoRiverPlacement = validateChocoRiverPlacement;
  (window as any).wallMimicEyesOpen = wallMimicEyesOpen;
  // テスト・デバッグ用: 今のフロアに置かれた驚き要素の位置と状態を返す。
  (window as any).getSurpriseElementsDebug = () => ({
    wallMimics: wallMimics.map(m => ({ x: m.x, z: m.z, popped: m.popped, defeated: m.defeated })),
    pitfalls: pitfalls.map(p => ({ x: p.x, z: p.z, used: p.used })),
    chocoRivers: chocoRivers.map(r => ({ x: r.x, z: r.z, minX: r.minX, maxX: r.maxX, minZ: r.minZ, maxZ: r.maxZ, dirX: r.dirX, dirZ: r.dirZ, axis: r.axis, cells: (r.cells ?? []).map(cell => ({ r: cell.r, c: cell.c })) })),
    swarmZones: swarmZones.map(s => ({ x: s.x, z: s.z, used: s.used })),
    fakeExits: fakeExits.map(f => ({ x: f.x, z: f.z, kind: f.kind, used: f.used })),
    foodRain: foodRain ? {
      active: foodRain.active, started: foodRain.started, elapsed: foodRain.elapsed,
      spawned: foodRain.spawned, collected: foodRain.collected,
      drops: foodRain.drops.map(d => ({ x: d.x, y: d.y, z: d.z, nutrient: d.nutrient })),
      cells: foodRain.cells.map(cell => ({ r: cell.r, c: cell.c })),
    } : null,
    candyHouses: candyHouses.map(h => ({ x: h.x, z: h.z, r: h.r, c: h.c, bites: h.bites, done: h.done })),
  });
}

/* ---------------------------------------------------------
   わな4種 (2026/12/09 追加: ユーザーが4つ全部採用)
   とげ床 / 杵プレス / はちみつ粘着床 / 炭酸ふきだし。
   共通の決まり:
   - わなは見て分かる形にする(隠し要素の落とし穴とは別)。
   - 本線に置くときは、安全に通れる道かタイミングで抜けられる間を残す。
     とげ床は本線に置かず近道側だけに置き、とげを避けても
     入口→ゴールへ到達できることを validateTrapPlacement で保証する。
   - ダメージは最大HPの5%で、HP1未満にはならない(わなだけで倒れない)。
   - 配置は配置台帳の指標(本線・距離帯・外れ具合)で選び、
     beginMazePlacement が 'trap' として台帳に確保する。
   - ステージ1には置かない(チュートリアルのため)。
--------------------------------------------------------- */
/** わなを置くステージ(驚き要素と同じグリッド迷路のメインステージ) */
const TRAP_STAGES: number[] = [2, 3, 5, 6, 7, 8, 11, 13, 14, 15, 16];
/** わなのダメージ割合(最大HPに対する割合) */
const TRAP_DAMAGE_RATIO = 0.05;
/** とげ床: 踏んだ判定の半径(セル中心から)・再発動までの秒 (硬直はノックバック時間) */
const TRAP_THORN_RADIUS = 1.7;
const TRAP_THORN_COOLDOWN_SEC = 1.4;
/** 杵プレス: 周期秒・落ちる瞬間の判定半径・押し戻し距離 */
const TRAP_PRESS_PERIOD_SEC = 2.8;
const TRAP_PRESS_RADIUS = 1.8;
/** はちみつ粘着床: 移動速度の倍率(ダッシュも無効) */
const TRAP_HONEY_SPEED_MULT = 0.5;
/** 炭酸ふきだし: 周期秒 (吹き出し中は旧・押し戻しではなくノックバックで吹き飛ぶ) */
const TRAP_SODA_PERIOD_SEC = 3.2;
/** わなのダメージを受けた直後の無敵秒(連続被弾で溶けないため) */
const TRAP_DAMAGE_INVULN_SEC = 1.0;
/** ノックバック (2026/12/16 追加・ユーザー要望「当たったら吹き飛んでほしい」):
 * ダメージを受けるわな (とげ床・もちつきの杵) だけが対象。発生源から離れる
 * 向きへ、短時間で吹き飛んで減速して止まる。距離はセル幅5の半分弱で、
 * 判定半径 (とげ1.7・杵1.8) の外へ出られる長さ。時間は操作を奪いすぎない
 * 0.4秒前後で、無敵1.0秒が吹き飛び+復帰を覆う。移動は main.ts の通常移動
 * (軸別判定・0.1刻み) をドリフトとして通るため、壁・宝箱で止まる/滑る。
 * reduced-motion では距離・跳ねを小さく、時間も短くする。 */
const TRAP_KNOCKBACK_THORN_DIST = 2.3;
const TRAP_KNOCKBACK_PRESS_DIST = 2.9;
const TRAP_KNOCKBACK_THORN_SEC = 0.38;
const TRAP_KNOCKBACK_PRESS_SEC = 0.42;
/* 2026/12/16 追加(第2弾・ユーザー許可「わなは判断で吹っ飛ばせるの増やしていい」):
 * ダメージのないギミックにも吹き飛びだけを付ける (新しいダメージは足さない)。
 * 炭酸ふきだし・火柱は旧・押し戻し/押し出しを置き換え、鉄板(網)は敵寄せを
 * 残したまま跳ね、ポップコーンは着地の勢いで少し跳ねる。無敵は共通1.0秒。 */
const TRAP_KNOCKBACK_SODA_DIST = 2.6;
const TRAP_KNOCKBACK_SODA_SEC = 0.40;
const TRAP_KNOCKBACK_FLAME_DIST = 2.6;
const TRAP_KNOCKBACK_FLAME_SEC = 0.40;
const TRAP_KNOCKBACK_GRILL_DIST = 2.2;
const TRAP_KNOCKBACK_GRILL_SEC = 0.34;
const TRAP_KNOCKBACK_GRILL_HOP = 0.45;
const TRAP_KNOCKBACK_POPCORN_DIST = 1.6;
const TRAP_KNOCKBACK_POPCORN_SEC = 0.30;
const TRAP_KNOCKBACK_POPCORN_HOP = 0.4;
const TRAP_KNOCKBACK_REDUCED_DIST_MULT = 0.45;
const TRAP_KNOCKBACK_REDUCED_SEC = 0.18;
const TRAP_KNOCKBACK_HOP = 0.55;
const TRAP_KNOCKBACK_REDUCED_HOP = 0.12;

type MazeTrapKind = 'thorn' | 'press' | 'honey' | 'soda';
interface MazeTrapSpec { kind: MazeTrapKind; r: number; c: number }

/** わなのダメージ量(最大HPの5%、最低1)。純粋関数。 */
function trapDamageForMaxHp(maxHp: number): number {
  return Math.max(1, Math.ceil((typeof maxHp === 'number' && maxHp > 0 ? maxHp : 1) * TRAP_DAMAGE_RATIO));
}
/** わなのダメージ適用後のHP(1未満にはならない)。純粋関数。 */
function applyTrapDamageToHp(hp: number, maxHp: number): number {
  return Math.max(1, hp - trapDamageForMaxHp(maxHp));
}

/** ノックバックの距離・時間・跳ね高さ (純粋関数)。reduced-motion では短く静かに。 */
function trapKnockbackProfile(kind: string, reducedMotion: boolean): { distance: number; durationSec: number; hop: number } {
  const table: Record<string, { distance: number; durationSec: number; hop: number }> = {
    thorn: { distance: TRAP_KNOCKBACK_THORN_DIST, durationSec: TRAP_KNOCKBACK_THORN_SEC, hop: TRAP_KNOCKBACK_HOP },
    press: { distance: TRAP_KNOCKBACK_PRESS_DIST, durationSec: TRAP_KNOCKBACK_PRESS_SEC, hop: TRAP_KNOCKBACK_HOP },
    soda: { distance: TRAP_KNOCKBACK_SODA_DIST, durationSec: TRAP_KNOCKBACK_SODA_SEC, hop: TRAP_KNOCKBACK_HOP },
    flame: { distance: TRAP_KNOCKBACK_FLAME_DIST, durationSec: TRAP_KNOCKBACK_FLAME_SEC, hop: TRAP_KNOCKBACK_HOP },
    grill: { distance: TRAP_KNOCKBACK_GRILL_DIST, durationSec: TRAP_KNOCKBACK_GRILL_SEC, hop: TRAP_KNOCKBACK_GRILL_HOP },
    popcorn: { distance: TRAP_KNOCKBACK_POPCORN_DIST, durationSec: TRAP_KNOCKBACK_POPCORN_SEC, hop: TRAP_KNOCKBACK_POPCORN_HOP },
  };
  const base = table[kind] || table.thorn!;
  if (reducedMotion) {
    return { distance: base.distance * TRAP_KNOCKBACK_REDUCED_DIST_MULT, durationSec: TRAP_KNOCKBACK_REDUCED_SEC, hop: TRAP_KNOCKBACK_REDUCED_HOP };
  }
  return { ...base };
}
if (typeof window !== 'undefined') (window as any).trapKnockbackProfile = trapKnockbackProfile;

/** 吹き飛びの進み具合 (純粋関数)。初速が一番速く減速して止まる easeOutQuad。
 * elapsedSec 時点までに進んだ距離を返す。両端は 0 と distance に一致する。 */
function trapKnockbackOffsetAt(distance: number, durationSec: number, elapsedSec: number): number {
  if (!(distance > 0) || !(durationSec > 0)) return 0;
  const t = Math.min(1, Math.max(0, elapsedSec / durationSec));
  return distance * (1 - (1 - t) * (1 - t));
}
if (typeof window !== 'undefined') (window as any).trapKnockbackOffsetAt = trapKnockbackOffsetAt;

/** 吹き飛ぶ向き (純粋関数)。発生源から離れる向き。中心で当たって向きが
 * 決まらないときは、向いている方向の逆 (来た方向) へ戻す。 */
function trapKnockbackDirection(px: number, pz: number, sx: number, sz: number, facingY: number): { x: number; z: number } {
  const dx = px - sx;
  const dz = pz - sz;
  const len = Math.hypot(dx, dz);
  if (len >= 0.05) return { x: dx / len, z: dz / len };
  return { x: -Math.sin(facingY || 0), z: -Math.cos(facingY || 0) };
}
if (typeof window !== 'undefined') (window as any).trapKnockbackDirection = trapKnockbackDirection;

/** 落とし穴など「入ると落ちる場所」を避けて吹き飛べる距離 (純粋関数)。
 * 経路を0.2刻みで見て、危険地点の手前で止める。壁・宝箱はここでは見ない
 * (main.ts の軸別移動判定が止める/滑らせるため、滑りを残す)。 */
function trapKnockbackSafeDistance(
  startX: number, startZ: number, dirX: number, dirZ: number, distance: number,
  hazards: Array<{ x: number; z: number; radius: number }>
): number {
  if (!(distance > 0)) return 0;
  if (!hazards || hazards.length === 0) return distance;
  const step = 0.2;
  let safe = 0;
  for (let d = step; d <= distance + 1e-9; d += step) {
    const x = startX + dirX * Math.min(d, distance);
    const z = startZ + dirZ * Math.min(d, distance);
    if (hazards.some(h => Math.hypot(x - h.x, z - h.z) < h.radius)) return safe;
    safe = Math.min(d, distance);
  }
  return distance;
}
if (typeof window !== 'undefined') (window as any).trapKnockbackSafeDistance = trapKnockbackSafeDistance;

/**
 * わな配置の検証 (2026/12/09 追加)。純粋関数。
 * - 同じセルに2つ以上ない
 * - 入口・ゴール・入口の隣にない
 * - とげ床を全部避けても入口→ゴールへ到達できる(安全な道が残る)
 * - 全てのわなセルへ入口から到達できる
 */
function validateTrapPlacement(
  grid: Array<Array<{ walls: { N: boolean; S: boolean; E: boolean; W: boolean } } | null>>,
  cols: number,
  rows: number,
  startR: number,
  startC: number,
  goalR: number,
  goalC: number,
  traps: MazeTrapSpec[]
): string[] {
  const issues: string[] = [];
  if (!grid) return ['グリッドがない'];
  const keyOf = (r: number, c: number): string => `${r},${c}`;
  const seen = new Set<string>();
  for (const t of traps) {
    const k = keyOf(t.r, t.c);
    if (seen.has(k)) issues.push(`わなが同じセルに重なっている （${k}）`);
    seen.add(k);
    if (t.r === startR && t.c === startC) issues.push(`わなが入口にある （${k}）`);
    if (t.r === goalR && t.c === goalC) issues.push(`わながゴールにある （${k}）`);
    if (Math.max(Math.abs(t.r - startR), Math.abs(t.c - startC)) <= 1) issues.push(`わなが入口の隣にある （${k}）`);
  }
  const cellAt = (r: number, c: number) => {
    if (r < 0 || r >= rows || c < 0 || c >= cols) return null;
    const row = grid[r];
    return row && row[c] ? row[c]! : null;
  };
  const bfs = (blocked: Set<string>): Set<string> => {
    const reached = new Set<string>();
    const queue: Array<{ r: number; c: number }> = [{ r: startR, c: startC }];
    reached.add(keyOf(startR, startC));
    while (queue.length) {
      const cur = queue.shift()!;
      const cell = cellAt(cur.r, cur.c);
      if (!cell || !cell.walls) continue;
      const nexts: Array<{ r: number; c: number; open: boolean }> = [
        { r: cur.r - 1, c: cur.c, open: !cell.walls.N },
        { r: cur.r + 1, c: cur.c, open: !cell.walls.S },
        { r: cur.r, c: cur.c + 1, open: !cell.walls.E },
        { r: cur.r, c: cur.c - 1, open: !cell.walls.W },
      ];
      for (const n of nexts) {
        if (!n.open) continue;
        const nk = keyOf(n.r, n.c);
        if (reached.has(nk) || blocked.has(nk)) continue;
        if (!cellAt(n.r, n.c)) continue;
        reached.add(nk);
        queue.push({ r: n.r, c: n.c });
      }
    }
    return reached;
  };
  const thornKeys = new Set<string>(traps.filter(t => t.kind === 'thorn').map(t => keyOf(t.r, t.c)));
  const safeReached = bfs(thornKeys);
  if (!safeReached.has(keyOf(goalR, goalC))) {
    issues.push('とげ床を避けるとゴールへ到達できない（安全な道がない）');
  }
  const allReached = bfs(new Set<string>());
  for (const t of traps) {
    if (!allReached.has(keyOf(t.r, t.c))) issues.push(`わなへ到達できない ${t.kind} （${t.r},${t.c}）`);
  }
  return issues;
}
if (typeof window !== 'undefined') (window as any).validateTrapPlacement = validateTrapPlacement;

/**
 * わなの配置セルを選ぶ (2026/12/09 追加)。
 * 配置台帳の指標で候補を絞り、決定的な回転で選ぶ
 * (再訪しても同じ場所になる。驚き要素と同じ決め方)。
 * 台帳は beginMazePlacement が作った実物を受け取り、選んだセルは
 * 'trap' としてその台帳に確保する(後の敵・宝箱の配置が避ける)。
 */
function selectTrapCells(
  ledger: PlacementLedger,
  grid: MazeCell[][],
  cols: number,
  rows: number,
  startR: number,
  startC: number,
  goalR: number,
  goalC: number,
  stageNo: number,
  floorIdx: number
): MazeTrapSpec[] {
  if (!grid || !ledger || TRAP_STAGES.indexOf(stageNo) < 0) return [];
  const selected: MazeTrapSpec[] = [];
  const cheb = (a: { r: number; c: number }, b: { r: number; c: number }): number =>
    Math.max(Math.abs(a.r - b.r), Math.abs(a.c - b.c));
  const candidates = (pred: (r: number, c: number) => boolean): Array<{ r: number; c: number }> => {
    const out: Array<{ r: number; c: number }> = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (!ledger.walkable(r, c)) continue;
        if (ledger.isClaimed(r, c)) continue;
        if (ledger.dist[r]![c]! < 3) continue; // 入口の近くには置かない
        // 2026/12/16 修正(ステージ13〜17点検): 入口の隣セルは、壁を挟んで
        // 経路距離が3以上でも入口の隣に置かれてしまうことがあった
        // (validateTrapPlacement の「入口の隣にない」と食い違う)。
        // ゴール側と同じく幾何学的な隣接でも除く。
        if (cheb({ r, c }, { r: startR, c: startC }) < 2) continue;
        if (cheb({ r, c }, { r: goalR, c: goalC }) < 2) continue; // ゴールの近くには置かない
        if (selected.some(s => cheb(s, { r, c }) < 2)) continue; // わな同士を離す(隣り合わない)
        if (!pred(r, c)) continue;
        out.push({ r, c });
      }
    }
    return out;
  };
  const pickFrom = (list: Array<{ r: number; c: number }>, salt: number): { r: number; c: number } | null => {
    if (!list.length) return null;
    return list[(stageNo * 31 + floorIdx * 17 + salt) % list.length] ?? null;
  };
  const addTrap = (kind: MazeTrapKind, list: Array<{ r: number; c: number }>, salt: number): void => {
    const pick = pickFrom(list, salt);
    if (!pick) return;
    if (!ledger.claim(pick.r, pick.c, 'trap')) return;
    selected.push({ kind, r: pick.r, c: pick.c });
  };

  // 2階の主役(杵プレス・炭酸)は本線沿いの候補が限られるので先に置く
  if (floorIdx === 1) {
    // 杵プレス: 本線かその隣。タイミングで抜けられるので本線可。ステージ8は2つ
    const pressPred = (r: number, c: number): boolean => {
      const rt = ledger.ratio(r, c);
      return rt >= 0.3 && rt <= 0.9 && ledger.offPath[r]![c]! <= 1;
    };
    addTrap('press', candidates(pressPred), 109);
    if (stageNo === 8) addTrap('press', candidates(pressPred), 113);
    // 炭酸ふきだし: 本線かその隣。吹き出しの合間に進める
    addTrap('soda', candidates((r, c) => {
      const rt = ledger.ratio(r, c);
      return rt >= 0.3 && rt <= 0.85 && ledger.offPath[r]![c]! <= 1;
    }), 127);
  }

  // とげ床: 本線に置かず、近道側(本線から1〜4マス外れた枝)に置く
  const thornPred = (r: number, c: number): boolean => {
    const off = ledger.offPath[r]![c]!;
    const rt = ledger.ratio(r, c);
    return off >= 1 && off <= 4 && rt >= 0.25 && rt <= 0.95;
  };
  addTrap('thorn', candidates(thornPred), 101);
  addTrap('thorn', candidates(thornPred), 103);
  // とげを避けてもゴールへ行けることを保証する(行けなければ後から置いた分を外す)
  while (selected.some(s => s.kind === 'thorn')) {
    const issues = validateTrapPlacement(grid, cols, rows, startR, startC, goalR, goalC, selected);
    if (!issues.some(i => i.indexOf('安全な道がない') >= 0)) break;
    const lastThornIdx = selected.map(s => s.kind).lastIndexOf('thorn');
    if (lastThornIdx < 0) break;
    selected.splice(lastThornIdx, 1);
  }

  // はちみつ粘着床: 1階は中盤〜後半、2階も1つ
  addTrap('honey', candidates((r, c) => {
    const rt = ledger.ratio(r, c);
    return rt >= 0.4 && rt <= 0.85 && ledger.offPath[r]![c]! <= 2;
  }), 107);

  return selected;
}
if (typeof window !== 'undefined') (window as any).selectTrapCells = selectTrapCells;

interface MazeTrap {
  kind: MazeTrapKind;
  r: number;
  c: number;
  x: number;
  z: number;
  group: any;
  phaseOffset: number;   // 周期物の位相(決定的)
  cooldownUntilSec: number; // とげの再発動まで(trapClockSec 基準)
  pressHitDone: boolean; // 今周期の落下で判定済みか
  pestle: any;           // 杵プレス: 杵メッシュ
  shadow: any;           // 杵プレス: 予告の影
  bubbles: any;          // 炭酸: 泡グループ
}
let mazeTraps: MazeTrap[] = [];
// 2026/12/15 修正(夜間点検): わな(杵・炭酸)の位相は実時間ではなく dt 積算時計で進める。
// 会話・メニュー・戦闘中は updateMazeTraps が呼ばれないため位相も止まり、
// 復帰直後に杵が落ちたり炭酸が吹き出したりする位相ジャンプが起きない
// (ステージ6のベルト・潮と同じ方式)。初期値は配置時刻で、初回の位相分布は従来どおり。
let trapClockSec = 0;
// 2026/12/16 修正(モーション点検ループ13): 硬直・無敵・クールダウンの
// 期限も位相と同じ trapClockSec(dt積算)基準にする。実時間基準だと
// 会話・メニュー・戦闘・縦持ちで止まっている間に期限だけ消費されていた。
let trapStunUntilSec = 0;   // とげ・杵で動けない間(trapClockSec 基準)
let trapInvulnUntilSec = 0; // わなダメージの無敵期間(trapClockSec 基準)
/** 進行中のノックバック。移動は main.ts が advanceTrapKnockback(dt) の
 * 速度をドリフトとして通常移動判定へ通す。経過は dt 積算で、会話・
 * メニュー・戦闘中は main のフィールド移動分岐に入らないため止まる。 */
let trapKnockback: {
  kind: string; dirX: number; dirZ: number;
  distance: number; durationSec: number; hop: number; elapsedSec: number;
  fromX: number; fromZ: number;
} | null = null;
/** 直近のノックバックの記録 (撮影・検証用)。 */
let trapKnockbackLast: {
  kind: string; distance: number; durationSec: number;
  fromX: number; fromZ: number; dirX: number; dirZ: number;
} | null = null;
/** わなに近づいたときの案内を出す距離 (判定半径より手前で分かるように) */
const TRAP_NEAR_HINT_RADIUS = 5;
let trapNearHintShownKinds = new Set<string>();

/** わなに近づいたときの案内文 (種類ごと、一度だけ出す) (純粋関数) */
function trapNearHintText(kind: MazeTrapKind): string {
  if (kind === 'thorn') return 'くりのいが。当たるとダメージを受けて吹き飛ぶ';
  if (kind === 'press') return 'もちつきの杵。影が濃い場所に落ち、当たると吹き飛ぶ';
  if (kind === 'honey') return 'はちみつの床。乗ると移動が遅くなる';
  return '炭酸の吹き出し口。泡の間は近づくと吹き飛ぶ';
}
if (typeof window !== 'undefined') (window as any).trapNearHintText = trapNearHintText;

/** わなの見た目を作る。どれも「見て分かる」形にする。 */
function buildTrapMesh(kind: MazeTrapKind): { group: any; pestle: any; shadow: any; bubbles: any } {
  const group = new THREE.Group();
  let pestle: any = null;
  let shadow: any = null;
  let bubbles: any = null;
  if (kind === 'thorn') {
    // くりのいが: 丸い殻にとげを生やす
    const shell = new THREE.Mesh(
      new THREE.SphereGeometry(0.85, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0x6b4a2f, flatShading: true, roughness: 0.95 }));
    shell.scale.y = 0.45;
    shell.position.y = 0.12;
    group.add(shell);
    const spikeMat = new THREE.MeshStandardMaterial({ color: 0x8a6a3a, flatShading: true, roughness: 0.8 });
    for (let i = 0; i < 9; i++) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.55, 5), spikeMat);
      const ang = (i / 9) * Math.PI * 2;
      spike.position.set(Math.cos(ang) * 0.55, 0.42, Math.sin(ang) * 0.55);
      spike.rotation.set(Math.sin(ang) * 0.5, 0, -Math.cos(ang) * 0.5);
      group.add(spike);
    }
    const center = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.7, 5), spikeMat);
    center.position.y = 0.5;
    group.add(center);
  } else if (kind === 'press') {
    // もちつきの杵: 臼の輪＋落ちる杵＋予告の影
    const mortar = new THREE.Mesh(
      new THREE.TorusGeometry(1.15, 0.16, 8, 20),
      new THREE.MeshStandardMaterial({ color: 0x7a5a3a, flatShading: true, roughness: 0.9 }));
    mortar.rotation.x = -Math.PI / 2;
    mortar.position.y = 0.08;
    group.add(mortar);
    shadow = new THREE.Mesh(
      new THREE.CircleGeometry(1.15, 20),
      new THREE.MeshBasicMaterial({ color: 0x1a1208, transparent: true, opacity: 0.12, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.03;
    group.add(shadow);
    pestle = new THREE.Group();
    const head = new THREE.Mesh(
      new THREE.CylinderGeometry(0.85, 0.95, 0.7, 12),
      new THREE.MeshStandardMaterial({ color: 0xa87a4a, flatShading: true, roughness: 0.85 }));
    head.position.y = 0.35;
    pestle.add(head);
    const handle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.14, 2.6, 8),
      new THREE.MeshStandardMaterial({ color: 0x8a6238, flatShading: true, roughness: 0.85 }));
    handle.position.y = 1.9;
    pestle.add(handle);
    pestle.position.y = 5.2;
    group.add(pestle);
  } else if (kind === 'honey') {
    // はちみつの水たまり: 琥珀色の円盤＋滴
    const pool = new THREE.Mesh(
      new THREE.CylinderGeometry(1.7, 1.85, 0.07, 18),
      new THREE.MeshStandardMaterial({ color: 0xf2a81c, flatShading: true, roughness: 0.25, transparent: true, opacity: 0.88 }));
    pool.position.y = 0.04;
    group.add(pool);
    const dripMat = new THREE.MeshStandardMaterial({ color: 0xffc94d, flatShading: true, roughness: 0.2 });
    for (let i = 0; i < 4; i++) {
      const drip = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), dripMat);
      const ang = i * 1.7 + 0.6;
      drip.scale.y = 0.5;
      drip.position.set(Math.cos(ang) * 1.1, 0.1, Math.sin(ang) * 1.1);
      group.add(drip);
    }
  } else {
    // 炭酸の吹き出し口: 噴出口＋泡
    const vent = new THREE.Mesh(
      new THREE.CylinderGeometry(0.7, 0.95, 0.35, 12),
      new THREE.MeshStandardMaterial({ color: 0x9adbe8, flatShading: true, roughness: 0.4 }));
    vent.position.y = 0.17;
    group.add(vent);
    bubbles = new THREE.Group();
    const bubbleMat = new THREE.MeshStandardMaterial({ color: 0xe8fbff, flatShading: true, roughness: 0.15, transparent: true, opacity: 0.85 });
    for (let i = 0; i < 7; i++) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.13 + (i % 3) * 0.05, 8, 6), bubbleMat);
      const ang = (i / 7) * Math.PI * 2;
      b.position.set(Math.cos(ang) * 0.35, 0.5 + (i % 3) * 0.3, Math.sin(ang) * 0.35);
      bubbles.add(b);
    }
    bubbles.visible = false;
    group.add(bubbles);
  }
  return { group, pestle, shadow, bubbles };
}

/** 今のフロアのわなを片付ける */
function clearMazeTraps(): void {
  const scene = (typeof window !== 'undefined') ? window.scene : null;
  for (const t of mazeTraps) {
    if (scene && t.group) scene.remove(t.group);
    if (typeof disposeStageGeometry === 'function' && t.group) disposeStageGeometry(t.group);
    if (typeof stageDecorations !== 'undefined') stageDecorations = stageDecorations.filter(d => d !== t.group);
  }
  mazeTraps = [];
  trapClockSec = 0; // ループ13: 実時間ではなくdt積算の起点へ戻す(期限も下で同時リセット)
  trapStunUntilSec = 0;
  trapInvulnUntilSec = 0;
  trapKnockback = null; // 場面切替で吹き飛びを持ち越さない
  trapKnockbackLast = null;
  trapNearHintShownKinds = new Set<string>();
}
if (typeof window !== 'undefined') (window as any).clearMazeTraps = clearMazeTraps;

/**
 * わなを置く (2026/12/09 追加)。beginMazePlacement() の最後に呼ぶ。
 * 台帳が確定した後なので、先行配置(驚き要素・夜宝箱・池などの
 * 歩行不可セル)をすべて避けて置ける。階数は resetExploration が
 * 記録した currentMazeFloorIdx を使う。
 */
function spawnTrapsWithLedger(ledger: PlacementLedger, grid: MazeCell[][], cols: number, rows: number, goalCell: { r: number; c: number }): void {
  clearMazeTraps();
  const stageNo = typeof currentStageNo === 'number' ? currentStageNo : 1;
  if (TRAP_STAGES.indexOf(stageNo) < 0) return;
  if (!grid || !ledger) return;
  if (typeof isCurrentVillage !== 'undefined' && isCurrentVillage) return;
  const floorIdx = (typeof currentMazeFloorIdx !== 'undefined' && typeof currentMazeFloorIdx === 'number') ? currentMazeFloorIdx : 0;
  const specs = selectTrapCells(ledger, grid, cols, rows, 0, 0, goalCell.r, goalCell.c, stageNo, floorIdx);
  const scene = (typeof window !== 'undefined') ? window.scene : null;
  for (const spec of specs) {
    const x = cellToWorldX(spec.c);
    const z = cellToWorldZ(spec.r);
    const built = buildTrapMesh(spec.kind);
    built.group.position.set(x, 0, z);
    if (scene) scene.add(built.group);
    if (typeof stageDecorations !== 'undefined') stageDecorations.push(built.group);
    mazeTraps.push({
      kind: spec.kind, r: spec.r, c: spec.c, x, z,
      group: built.group,
      phaseOffset: ((spec.r * 7 + spec.c * 13) % 10) / 10,
      cooldownUntilSec: 0, pressHitDone: false,
      pestle: built.pestle, shadow: built.shadow, bubbles: built.bubbles,
    });
  }
}
if (typeof window !== 'undefined') (window as any).spawnTrapsWithLedger = spawnTrapsWithLedger;

/** わなのダメージをパーティ全体へ与える(HP1未満にはならない) */
function applyTrapDamage(kind: MazeTrapKind): boolean {
  if (trapClockSec < trapInvulnUntilSec) return false;
  trapInvulnUntilSec = trapClockSec + TRAP_DAMAGE_INVULN_SEC;
  if (typeof party !== 'undefined' && Array.isArray(party)) {
    for (const f of party) {
      if (f && typeof f.hp === 'number' && f.hp > 0 && typeof f.maxHp === 'number') {
        f.hp = applyTrapDamageToHp(f.hp, f.maxHp);
      }
    }
  }
  if (typeof window.updatePartyPanel === 'function') window.updatePartyPanel();
  if (typeof SFX !== 'undefined') {
    const sfx: any = SFX;
    if (typeof sfx.damage === 'function') sfx.damage();
    else if (typeof sfx.hit === 'function') sfx.hit();
  }
  if (typeof window.showToast === 'function') {
    window.showToast(kind === 'press'
      ? '杵が当たった。ダメージ'
      : 'とげが当たった。ダメージ');
  }
  // 2026/12/16 変更(ユーザー要望): わなの注意書きは一言だけ。被弾後の長い説明は出さない
  if (typeof window.saveGame === 'function') window.saveGame(false);
  return true;
}

/** 今のフロアで「入ると落ちる/滑り続ける場所」の一覧 (ノックバックの着地回避用)。
 * 驚き落とし穴・隠し落とし穴はこのファイル内、ステージ3の熟れ床は
 * maze-stage3.ts のデバッグ取得口から読む。半径は各判定半径+余白。
 * 2026/12/16 追加(ステージ1〜6点検): ゼリー/濡れた床(ステージ2の橋・
 * ステージ3)へ吹き飛ばされると、滑りがそのまま続いて滑り先の落とし穴や
 * 壁まで運ばれてしまう。落とし穴と同じく手前で止める(自分で乗る滑りは不変)。 */
function trapKnockbackHazards(): Array<{ x: number; z: number; radius: number }> {
  const hazards: Array<{ x: number; z: number; radius: number }> = [];
  if (typeof pitfalls !== 'undefined' && Array.isArray(pitfalls)) {
    for (const p of pitfalls) hazards.push({ x: p.x, z: p.z, radius: PITFALL_TRIGGER_DIST + 0.35 });
  }
  if (typeof hiddenPitfalls !== 'undefined' && Array.isArray(hiddenPitfalls)) {
    for (const p of hiddenPitfalls) {
      if (p.armed) hazards.push({ x: p.x, z: p.z, radius: 1.1 + 0.35 });
    }
  }
  const ripe = (typeof window !== 'undefined' && typeof (window as any).getStage3RipeFloorDebug === 'function')
    ? (window as any).getStage3RipeFloorDebug() : null;
  if (Array.isArray(ripe)) {
    for (const f of ripe) hazards.push({ x: f.x, z: f.z, radius: 1.3 + 0.35 });
  }
  if (typeof jellyRects !== 'undefined' && Array.isArray(jellyRects)) {
    // 矩形を1.0間隔の点+半径0.8で覆う(点の格子の隙間でも半径内に入る)
    for (const rect of jellyRects) {
      for (let x = rect.minX + 0.5; x < rect.maxX; x += 1.0) {
        for (let z = rect.minZ + 0.5; z < rect.maxZ; z += 1.0) {
          hazards.push({ x, z, radius: 0.8 });
        }
      }
    }
  }
  return hazards;
}

/** ノックバック開始。ダメージ適用が成功したときだけ呼ぶ。
 * 硬直は吹き飛び時間とそろえ、無敵 (applyTrapDamage 側で1.0秒) が
 * 吹き飛び中と直後の再被弾を防ぐ。 */
function startTrapKnockback(
  kind: string, sourceX: number, sourceZ: number,
  dirOverride?: { x: number; z: number }
): void {
  const player = (typeof window !== 'undefined') ? window.player : null;
  if (!player) return;
  const reduced = typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const profile = trapKnockbackProfile(kind, reduced);
  // dirOverride は鉄板(網)の「向いている方向へ跳ねる」用。無ければ発生源から離れる向き
  const dir = (dirOverride && Math.hypot(dirOverride.x, dirOverride.z) > 0.001)
    ? (() => { const l = Math.hypot(dirOverride.x, dirOverride.z); return { x: dirOverride.x / l, z: dirOverride.z / l }; })()
    : trapKnockbackDirection(
      player.position.x, player.position.z, sourceX, sourceZ,
      typeof player.rotation?.y === 'number' ? player.rotation.y : 0);
  const distance = trapKnockbackSafeDistance(
    player.position.x, player.position.z, dir.x, dir.z, profile.distance, trapKnockbackHazards());
  trapKnockback = {
    kind, dirX: dir.x, dirZ: dir.z,
    distance, durationSec: profile.durationSec, hop: profile.hop, elapsedSec: 0,
    fromX: player.position.x, fromZ: player.position.z,
  };
  trapKnockbackLast = {
    kind, distance, durationSec: profile.durationSec,
    fromX: player.position.x, fromZ: player.position.z, dirX: dir.x, dirZ: dir.z,
  };
  trapStunUntilSec = Math.max(trapStunUntilSec, trapClockSec + profile.durationSec);
  // 無敵1.0秒はダメージわなと共通 (吹き飛び中の連続ヒット・二重吹き飛び防止)。
  // とげ・杵は applyTrapDamage が先に同じ値を入れるため二重にはならない。
  trapInvulnUntilSec = Math.max(trapInvulnUntilSec, trapClockSec + TRAP_DAMAGE_INVULN_SEC);
}
if (typeof window !== 'undefined') (window as any).startTrapKnockback = startTrapKnockback;

/** ノックバック無敵中か (ダメージなしギミック側の発動判定用) */
function isTrapKnockbackInvulnerable(): boolean {
  return trapClockSec < trapInvulnUntilSec;
}
if (typeof window !== 'undefined') (window as any).isTrapKnockbackInvulnerable = isTrapKnockbackInvulnerable;

/** 吹き飛び中か (火柱の押し出しフォールバックと二重にしないため) */
function isTrapKnockbackActive(): boolean {
  return trapKnockback !== null;
}
if (typeof window !== 'undefined') (window as any).isTrapKnockbackActive = isTrapKnockbackActive;

/** ノックバックを dt 進めて、このフレームの速度を返す (main.ts のドリフト用)。
 * 速度は offset の差分/dt なので、壁に当たらなければ合計で distance だけ進む。
 * 壁・宝箱に当たった分は main.ts の軸別判定が止める/滑らせる。 */
function advanceTrapKnockback(dt: number): { x: number; z: number } {
  if (!trapKnockback || !(dt > 0)) return { x: 0, z: 0 };
  const kb = trapKnockback;
  const before = trapKnockbackOffsetAt(kb.distance, kb.durationSec, kb.elapsedSec);
  kb.elapsedSec = Math.min(kb.durationSec, kb.elapsedSec + dt);
  const after = trapKnockbackOffsetAt(kb.distance, kb.durationSec, kb.elapsedSec);
  const speed = (after - before) / dt;
  if (kb.elapsedSec >= kb.durationSec) trapKnockback = null;
  return { x: kb.dirX * speed, z: kb.dirZ * speed };
}
if (typeof window !== 'undefined') (window as any).advanceTrapKnockback = advanceTrapKnockback;

/** 吹き飛び中の跳ね高さ (updateStairsStepUp が接地高さへ足す) */
function trapKnockbackHopHeight(): number {
  if (!trapKnockback) return 0;
  const t = Math.min(1, Math.max(0, trapKnockback.elapsedSec / trapKnockback.durationSec));
  return Math.sin(Math.PI * t) * trapKnockback.hop;
}
if (typeof window !== 'undefined') (window as any).trapKnockbackHopHeight = trapKnockbackHopHeight;

/** はちみつ粘着床の上か(移動速度とダッシュ判定用) */
function isOnHoneyTrap(x: number, z: number): boolean {
  for (const t of mazeTraps) {
    if (t.kind !== 'honey') continue;
    if (Math.abs(x - t.x) <= 1.9 && Math.abs(z - t.z) <= 1.9) return true;
  }
  return false;
}
if (typeof window !== 'undefined') (window as any).isOnHoneyTrap = isOnHoneyTrap;

/** わなによる移動速度倍率(はちみつの上では半分) */
function getTrapMoveSpeedMult(x: number, z: number): number {
  return isOnHoneyTrap(x, z) ? TRAP_HONEY_SPEED_MULT : 1;
}
if (typeof window !== 'undefined') (window as any).getTrapMoveSpeedMult = getTrapMoveSpeedMult;

/** とげ・杵で動けない間か */
function isPlayerTrapStunned(): boolean {
  return trapClockSec < trapStunUntilSec;
}
if (typeof window !== 'undefined') (window as any).isPlayerTrapStunned = isPlayerTrapStunned;

/** 杵プレスの周期位置(0〜1)から杵の高さと影の濃さを求める */
function trapPressPose(phase01: number): { y: number; shadowOpacity: number; falling: boolean } {
  const t = phase01 * TRAP_PRESS_PERIOD_SEC;
  if (t < 1.2) return { y: 5.2, shadowOpacity: 0.12, falling: false };
  // 2026/12/16 修正(モーション点検ループ46): 予備動作と戻りが線形で、
  // 静止から速度が跳び、戻りの終端では15.5/秒から急に止まっていた。
  // 両区間だけ包絡を掛ける(区間長・両端/中間値・落下・判定は不変)。
  if (t < 1.9) {
    const k0 = (t - 1.2) / 0.7;
    const k = k0 * k0 * (3 - 2 * k0);
    return { y: 5.2 + k * 0.5, shadowOpacity: 0.12 + k * 0.45, falling: false };
  }
  if (t < 2.02) {
    const k = (t - 1.9) / 0.12;
    return { y: 5.7 - k * 5.15, shadowOpacity: 0.57, falling: true };
  }
  if (t < 2.5) return { y: 0.55, shadowOpacity: 0.57, falling: false };
  const k0 = (t - 2.5) / 0.3;
  const k = k0 * k0 * (3 - 2 * k0);
  return { y: 0.55 + k * 4.65, shadowOpacity: 0.57 - k * 0.45, falling: false };
}

/** 炭酸泡の開始・終了包絡(0..1)。吹き出し区間1.6〜2.8秒の内側で寄せる (純粋関数) */
function sodaBubbleEnvelope(phase: number): number {
  if (phase < 1.6 || phase >= 2.8) return 0;
  const k = Math.min(1, Math.min((phase - 1.6) / 0.25, (2.8 - phase) / 0.25));
  return k * k * (3 - 2 * k);
}
if (typeof window !== 'undefined') (window as any).sodaBubbleEnvelope = sodaBubbleEnvelope;

/** わなの毎フレーム更新。main.ts のフィールド探索分岐から呼ぶ。 */
function updateMazeTraps(dt: number): void {
  if (typeof currentMapMode !== 'undefined' && currentMapMode !== 'stage') return;
  if (typeof isCurrentVillage !== 'undefined' && isCurrentVillage) return;
  if (typeof battleState !== 'undefined' && battleState) return;
  if (typeof dialogueOpen !== 'undefined' && dialogueOpen) return;
  if (typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen) return;
  // 2026/12/13 追加(ステージ16刷新): トロッコ乗車中はわなを踏まない
  // (線路のセルにはわなを置かないが、隣セルのわなの範囲への保険)
  if (typeof window !== 'undefined' && (window as any).stage16TrolleyRiding) return;
  const player = (typeof window !== 'undefined') ? window.player : null;
  if (!player) return;
  // わなが無いフロアでも時計は進める (ステージ7の火柱・網・ポップコーンの
  // ノックバック硬直・無敵が trapClockSec 基準のため、止まると硬直が解けない)
  trapClockSec += Math.max(0, dt || 0);
  if (mazeTraps.length === 0) return;
  const nowSec = trapClockSec;
  const px = player.position.x;
  const pz = player.position.z;
  for (const t of mazeTraps) {
    const dist = Math.hypot(px - t.x, pz - t.z);
    // 2026/12/10 追加: わなに近づいた時点で一度だけ種類に応じた案内を出す
    // (ダメージを受けた後ではなく、触れる前に分かるように)
    if (dist < TRAP_NEAR_HINT_RADIUS && !trapNearHintShownKinds.has(t.kind)) {
      trapNearHintShownKinds.add(t.kind);
      if (typeof window.showToast === 'function') window.showToast(trapNearHintText(t.kind));
    }
    if (t.kind === 'thorn') {
      if (dist < TRAP_THORN_RADIUS && nowSec >= t.cooldownUntilSec && nowSec >= trapInvulnUntilSec) {
        t.cooldownUntilSec = nowSec + TRAP_THORN_COOLDOWN_SEC;
        if (applyTrapDamage('thorn')) {
          startTrapKnockback('thorn', t.x, t.z);
        }
      }
    } else if (t.kind === 'press') {
      const phase01 = (((nowSec + t.phaseOffset * TRAP_PRESS_PERIOD_SEC) % TRAP_PRESS_PERIOD_SEC) / TRAP_PRESS_PERIOD_SEC);
      const pose = trapPressPose(phase01);
      if (t.pestle) t.pestle.position.y = pose.y;
      if (t.shadow) t.shadow.material.opacity = pose.shadowOpacity;
      if (pose.falling) {
        if (!t.pressHitDone) {
          t.pressHitDone = true;
          if (dist < TRAP_PRESS_RADIUS && applyTrapDamage('press')) {
            // 旧: その場で2.0だけ瞬間移動する押し戻し。新: 杵の中心から
            // 外向きへ吹き飛ぶノックバック (壁・宝箱は移動判定で止まる/滑る)
            startTrapKnockback('press', t.x, t.z);
          }
        }
      } else if (phase01 * TRAP_PRESS_PERIOD_SEC < 1.2) {
        t.pressHitDone = false;
      }
    } else if (t.kind === 'soda') {
      const phase = ((nowSec + t.phaseOffset * TRAP_SODA_PERIOD_SEC) % TRAP_SODA_PERIOD_SEC);
      const blowing = phase >= 1.6 && phase < 2.8;
      // 旧・連続押し戻し (速度6.0) を置き換え: 吹き出し中に近づいたら
      // 外向きへ吹き飛ぶ。ダメージは元々なし。無敵1.0秒で連続ヒットしない
      if (blowing && dist < 2.0 && nowSec >= trapInvulnUntilSec) {
        startTrapKnockback('soda', t.x, t.z);
      }
      if (t.bubbles) {
        // 2026/12/16 修正(モーション点検ループ14): 泡が二値出現・消失していた。
        // 押し戻しの区間・速度は不変のまま、泡の大きさと濃さだけ包絡で寄せる。
        // 泡マテリアルはこのわな専用(buildTrapMeshで生成)なので濃さを触ってよい。
        const env = sodaBubbleEnvelope(phase);
        t.bubbles.visible = blowing && env > 0.01;
        if (t.bubbles.visible) {
          const bob = Math.sin(nowSec * 9 + t.phaseOffset * 20) * 0.08;
          t.bubbles.position.y = bob * env;
          const sc = 0.3 + 0.7 * env;
          t.bubbles.scale.set(sc, sc, sc);
          t.bubbles.traverse((child: any) => {
            if (child && child.material && typeof child.material.opacity === 'number') {
              child.material.opacity = 0.85 * env;
            }
          });
        }
      }
    }
  }
}
if (typeof window !== 'undefined') {
  (window as any).updateMazeTraps = updateMazeTraps;
  (window as any).getMazeTrapsDebug = () => mazeTraps.map(t => ({ kind: t.kind, r: t.r, c: t.c, x: t.x, z: t.z }));
  (window as any).getTrapKnockbackDebug = () => ({
    active: trapKnockback ? { ...trapKnockback } : null,
    last: trapKnockbackLast ? { ...trapKnockbackLast } : null,
    clockSec: trapClockSec,
    stunUntilSec: trapStunUntilSec,
    invulnUntilSec: trapInvulnUntilSec,
    invulnSec: TRAP_DAMAGE_INVULN_SEC,
  });
}

/* ---------------------------------------------------------
   ボタン(スイッチ)ギミック (2026/08/12 追加)
--------------------------------------------------------- */
let switchButtons: MazeSwitchButton[] = []; // { mesh, x, z, groupId, pressed }
let switchGates: MazeSwitchGate[]    = []; // { handle, groupId, requiredCount, opened }
let switchHintUntil: number        = 0;
let switchInteractionUntil: number = 0;
// 2026/12/26修正(周BY): スイッチ・栄養の扉・ひび割れ・ステージ秘密は
// Z押しっぱなし判定だったため、会話・メニューをZ保持で閉じると近くの
// 仕掛けが新しい押下なしで発火していた。宝箱(周AW)と同じ押下エッジにし、
// 探索以外では main.ts がキー状態を同期する(syncMazeInteractKeyState)。
let switchKeyWasDown = false;
let nutritionDoorKeyWasDown = false;
let crackedSecretKeyWasDown = false;
let stageSecretKeyWasDown = false;
function syncMazeInteractKeyState(down: boolean): void {
  switchKeyWasDown = down;
  nutritionDoorKeyWasDown = down;
  crackedSecretKeyWasDown = down;
  stageSecretKeyWasDown = down;
}
if (typeof window !== 'undefined') (window as any).syncMazeInteractKeyState = syncMazeInteractKeyState;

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

// 2026/12/16 修正(モーション点検ループ13): 押下・リセットの見た目
// (パッド高さ・色・発光・光)が二値で跳んでいた。判定は即時確定のまま、
// 見た目だけ短い dt 補間で寄せる。復元(再訪)は従来どおり即時。
const SWITCH_BUTTON_VISUAL_SEC = 0.18;
function startSwitchButtonVisualAnim(
  btn: MazeSwitchButton, toY: number, toColorHex: number, toEmissiveHex: number, toLight: number,
): void {
  const ud = btn.mesh.userData;
  ud.switchVisualAnim = {
    t: 0,
    fromY: ud.pad.position.y, toY,
    fromColor: ud.padMat.color.clone(), toColor: new THREE.Color(toColorHex),
    fromEmissive: ud.padMat.emissive.clone(), toEmissive: new THREE.Color(toEmissiveHex),
    fromLight: ud.light.intensity, toLight,
  };
}
function updateSwitchButtonVisualAnims(dt: number): void {
  for (const btn of switchButtons) {
    const ud = btn.mesh && btn.mesh.userData;
    const anim = ud && ud.switchVisualAnim;
    if (!anim) continue;
    anim.t = Math.min(1, anim.t + Math.max(0, dt || 0) / SWITCH_BUTTON_VISUAL_SEC);
    const k = anim.t * anim.t * (3 - 2 * anim.t);
    ud.pad.position.y = anim.fromY + (anim.toY - anim.fromY) * k;
    ud.padMat.color.copy(anim.fromColor).lerp(anim.toColor, k);
    ud.padMat.emissive.copy(anim.fromEmissive).lerp(anim.toEmissive, k);
    ud.light.intensity = anim.fromLight + (anim.toLight - anim.fromLight) * k;
    if (anim.t >= 1) ud.switchVisualAnim = null;
  }
}

/** ボタンの見た目を「押された状態」にする(演出込みのpressSwitchButtonと、演出無しの復元処理の共通部分) */
function applySwitchButtonPressedVisual(btn: MazeSwitchButton, animate: boolean = false): void {
  if (animate) {
    startSwitchButtonVisualAnim(btn, 0.20, 0x7ad06a, 0x1a4a10, 1.1);
    return;
  }
  btn.mesh.userData.switchVisualAnim = null;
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
      removeRemovableWallSegment(gate.handle, { instant: true });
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
  // 2026/12/09 追加(迷宮再設計 Phase 2): 順番パズルのリセットで元の色に戻すため覚えておく
  mesh.userData.baseColorHex = (typeof colorHex === 'number') ? colorHex : 0xd8a850;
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
  // 2026/12/17 修正(夜間点検・迷宮): 隠し部屋はボタン生成→ゲート登録の順のため、
  // 押下済み状態で再入場すると復元時の tryOpenSwitchGatesSilently が門未登録で
  // 効かず、壁が永久に開かなかった。登録の時点で押下数を再判定し、生成順に
  // 依存しないようにする(未押下なら何も起きない)。
  tryOpenSwitchGatesSilently(groupId);
}

/** フルーツの色の順番パズル: 次に押すべき色の番号 (0=赤 1=黄 2=緑) */
const FRUIT_COLOR_ORDER_NAMES = ['あか', 'きいろ', 'みどり'];

/**
 * 2026/12/09 追加(迷宮再設計 Phase 2): 色の順番パズルの判定 (純粋関数)。
 * pressedIndexes は既に正しく押された色の番号の並び。nextIndex が
 * 次の正解なら 'correct' (3色そろえば 'complete')、違えば 'wrong'。
 */
function fruitColorOrderVerdict(pressedIndexes: number[], nextIndex: number): 'correct' | 'wrong' | 'complete' {
  if (nextIndex !== pressedIndexes.length) return 'wrong';
  return pressedIndexes.length + 1 >= FRUIT_COLOR_ORDER_NAMES.length ? 'complete' : 'correct';
}
if (typeof window !== 'undefined') (window as any).fruitColorOrderVerdict = fruitColorOrderVerdict;

/** パンの焼き色の順番パズル (2026/12/09 追加・迷宮再設計 Phase 3 ステージ8):
 *  次に開けるべき焼き色の番号 (0=うすい 1=きつね色 2=こんがり)。順番は1階の棚の焼き色で分かる。 */
const BAKE_COLOR_ORDER_NAMES = ['うすい', 'きつね色', 'こんがり'];

/**
 * 2026/12/09 追加(迷宮再設計 Phase 3): 焼き色の順番パズルの判定 (純粋関数)。
 * 色の順番パズルと同じ形で、間違えてもリセットのみ (罰は無い)。
 */
function bakeColorOrderVerdict(pressedIndexes: number[], nextIndex: number): 'correct' | 'wrong' | 'complete' {
  if (nextIndex !== pressedIndexes.length) return 'wrong';
  return pressedIndexes.length + 1 >= BAKE_COLOR_ORDER_NAMES.length ? 'complete' : 'correct';
}
if (typeof window !== 'undefined') (window as any).bakeColorOrderVerdict = bakeColorOrderVerdict;

/** ボタンの見た目を「押されていない状態」に戻す (順番パズルのリセット用) */
function resetSwitchButtonVisual(btn: MazeSwitchButton, animate: boolean = false): void {
  const base = (typeof btn.mesh.userData.baseColorHex === 'number') ? btn.mesh.userData.baseColorHex : 0xd8a850;
  if (animate) {
    startSwitchButtonVisualAnim(btn, 0.29, base, base, 0);
    return;
  }
  btn.mesh.userData.switchVisualAnim = null;
  btn.mesh.userData.pad.position.y = 0.29;
  btn.mesh.userData.padMat.color.setHex(base);
  btn.mesh.userData.padMat.emissive.setHex(base);
  btn.mesh.userData.light.intensity = 0;
}

/** ボタンのID (stage3-f1-fruit-color-{番号}-{r}-{c}) から色の番号を取り出す */
function fruitColorIndexOfButton(btn: MazeSwitchButton): number {
  const m = /fruit-color-(\d+)-/.exec(String(btn.id || ''));
  return m ? Number(m[1]) : -1;
}

/** ボタンのID (stage8-f2-bake-color-{番号}-{r}-{c}) から焼き色の番号を取り出す */
function bakeColorIndexOfButton(btn: MazeSwitchButton): number {
  const m = /bake-color-(\d+)-/.exec(String(btn.id || ''));
  return m ? Number(m[1]) : -1;
}

function pressSwitchButton(btn: MazeSwitchButton): void {
  // 2026/12/09 変更(迷宮再設計 Phase 2): ステージ3の色スイッチは
  // 「村の歌の順 (あか→きいろ→みどり)」に押す順番パズルにした。
  // 間違えると押した色が全部リセットされるだけで、罰は無い。
  if (String(btn.groupId) === 'stage3-f1-fruit-colors') {
    const pressedIndexes = switchButtons
      .filter(b => b.groupId === btn.groupId && b.pressed)
      .map(b => fruitColorIndexOfButton(b))
      .sort((a, b) => a - b);
    const verdict = fruitColorOrderVerdict(pressedIndexes, fruitColorIndexOfButton(btn));
    if (verdict === 'wrong') {
      for (const b of switchButtons) {
        if (b.groupId !== btn.groupId || !b.pressed) continue;
        b.pressed = false;
        if (b.id) pressedSwitchIds.delete(b.id);
        resetSwitchButtonVisual(b, true);
      }
      if (typeof window.SFX !== 'undefined' && typeof window.SFX.pickup === 'function') window.SFX.pickup();
      if (typeof window.showToast === 'function') window.showToast('順番がちがうみたい……色が消えた。歌の順を思い出そう');
      return;
    }
  }
  // 2026/12/09 追加(迷宮再設計 Phase 3): ステージ8の窯スイッチは
  // 「焼き色の順 (うすい→きつね色→こんがり)」に開ける順番パズル。
  // 間違えると押した色が全部リセットされるだけで、罰は無い。
  if (String(btn.groupId) === 'stage8-f2-bake-order') {
    const pressedIndexes = switchButtons
      .filter(b => b.groupId === btn.groupId && b.pressed)
      .map(b => bakeColorIndexOfButton(b))
      .sort((a, b) => a - b);
    const verdict = bakeColorOrderVerdict(pressedIndexes, bakeColorIndexOfButton(btn));
    if (verdict === 'wrong') {
      for (const b of switchButtons) {
        if (b.groupId !== btn.groupId || !b.pressed) continue;
        b.pressed = false;
        if (b.id) pressedSwitchIds.delete(b.id);
        resetSwitchButtonVisual(b, true);
      }
      if (typeof window.SFX !== 'undefined' && typeof window.SFX.pickup === 'function') window.SFX.pickup();
      if (typeof window.showToast === 'function') window.showToast('焼き色の順番がちがうみたい……窯がとじた。1かいの棚を思い出そう');
      return;
    }
  }
  btn.pressed = true;
  applySwitchButtonPressedVisual(btn, true);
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
    // 2026/12/04 追加(SE監査): トーストが「扉が開いた音がした」と伝えるのに実際の音が
    // 無かったため、壁が動く地鳴り(chocoRumble)を鳴らして文面とそろえる。
    if (typeof window.SFX !== 'undefined' && typeof window.SFX.chocoRumble === 'function') window.SFX.chocoRumble();
    if (typeof window.showToast === 'function') {
      // 2026/12/09 追加(迷宮再設計 Phase 1): ステージ1の橋・ろうそく・近道は専用の文面にする
      const openedMessage = String(btn.groupId) === 'stage1-f1-bridge'
        ? '橋が かかった！ チョコの川を わたれる！'
        : String(btn.groupId) === 'stage1-f1-candles'
          ? 'ろうそくが 全部消えた！ どこかで チョコの壁が 溶けた音がした！'
          : String(btn.groupId) === 'stage1-f2-shortcut'
            ? '近道の 扉が開いた！'
            : String(btn.groupId) === 'stage8-f2-bake-order'
              ? '窯が いい焼き色で開いた！ 奥への近道だ！'
              : 'ゴゴゴゴ……どこかで扉が開いた音がした！';
      window.showToast(openedMessage);
    }
  } else {
    const need = (switchGates.find(g => g.groupId === btn.groupId)?.requiredCount || 0) - pressedCount;
    if (need > 0 && typeof window.showToast === 'function') {
      const message = String(btn.groupId) === 'stage3-f1-fruit-colors'
        ? `${FRUIT_COLOR_ORDER_NAMES[fruitColorIndexOfButton(btn)] || ''}の色が ともった！ つぎは ${FRUIT_COLOR_ORDER_NAMES[pressedCount] || ''} （あと ${need}色）`
        : String(btn.groupId) === 'stage8-f2-bake-order'
          ? `${BAKE_COLOR_ORDER_NAMES[bakeColorIndexOfButton(btn)] || ''}の窯が開いた！ つぎは ${BAKE_COLOR_ORDER_NAMES[pressedCount] || ''} （あと ${need}つ）`
        : String(btn.groupId) === 'stage5-f1-spirit-light'
          ? `精霊の光が ともった！ （あと ${need}つ）`
          : String(btn.groupId) === 'stage1-f1-candles'
            ? `ろうそくを 吹き消した！ （のこり ${need}本）`
            : `ボタンを押した！ （のこり ${need}こ）`;
      window.showToast(message);
    }
  }
}

/** ボタン演出とZキー押下判定(毎フレーム呼び出す) */
function updateSwitchButtons(dt: number = 0): void {
  if (currentMapMode !== 'stage' || !switchButtons.length) return;
  // 見た目の補間は会話・確認・戦闘の判定停止より前に進める(判定は止めたまま)
  updateSwitchButtonVisualAnims(dt);
  if (typeof window.dialogueOpen !== 'undefined' && window.dialogueOpen) return;
  // 2026/09/01 修正: 宝箱確認は汎用ConfirmDialogに移行したので window.confirmDialogOpen を見る。
  // 2026/09/03 修正: ゲート確認(ボスの間)も同じく汎用ConfirmDialogへ移行したため、
  // window.confirmDialogOpen 側のチェックだけで両方カバーされるようになった。
  if (typeof window.confirmDialogOpen !== 'undefined' && window.confirmDialogOpen) return;
  if (window.battleState) return;

  const player = window.player;
  const keys = window.keys || {};
  if (!player) return;
  const switchJustPressed = !!(keys['z'] || keys['enter']) && !switchKeyWasDown;
  switchKeyWasDown = !!(keys['z'] || keys['enter']);

  for (const btn of switchButtons) {
    if (btn.pressed) continue;
    const dist = Math.hypot(player.position.x - btn.x, player.position.z - btn.z);
    if (dist > 1.6) continue;
    if (switchJustPressed && performance.now() > switchInteractionUntil) {
      switchInteractionUntil = performance.now() + 900;
      pressSwitchButton(btn);
      return;
    }
    if (performance.now() > switchHintUntil) {
      switchHintUntil = performance.now() + 2200;
      if (typeof window.showToast === 'function') window.showToast(`${interactPressLabel()} ボタンをおす`);
    }
  }
}

/* ---------------------------------------------------------
   迷宮再設計 Phase 2 共通システム (2026/12/09 追加)
   栄養の扉 / 隠し基盤 (ひび割れ・音の手がかり・落とし穴の隠し) /
   ゼリーの床 / 2階改変ヘルパー / 隠し金箱の★4上限
--------------------------------------------------------- */

/** イベント解放の金箱 (装備は★4上限。星5はボス再戦・本線金箱・試練のみ) */
const EVENT_UNLOCK_GOLD_CHEST_IDS: string[] = [
  'stage2-f1-switch-treasure', 'stage3-f1-fruit-parlor',
  'stage5-f1-spirit-sanctuary', 'stage6-tide-niche-chest',
];

/** 装備の★を4までにする宝箱か (イベント解放の金箱と隠し部屋の金箱) (純粋関数) */
function isStarCappedChestId(id: string | null | undefined): boolean {
  if (!id) return false;
  if (EVENT_UNLOCK_GOLD_CHEST_IDS.includes(id)) return true;
  // 2026/12/10 追加(無限の島): 隠しの銀の宝箱も星5を入れない
  if (/^infinite-\d+-f\d+-secret-chest$/.test(id)) return true;
  // 2026/12/10 修正(再点検): 無限の島の金箱も★4上限にする。再挑戦で宝箱IDが
  // 新しくなるため無限に入手でき、金箱の★5率(有限前提の調整)と目玉枠が
  // 「星5はボス再戦・本線金箱・試練のみ」の方針をすり抜けていた。
  // 無限の島自体の星5はクリア報酬の「しんかいのくつ」(初回のみ)で別枠。
  if (/^infinite-\d+-f\d+-gold-\d+-\d+$/.test(id)) return true;
  // 隠し部屋の金箱（hidden-<ステージ>-f<階>-chest）と追加の隠し扉の金箱
  // （hidden-12-room6-chest など。2026/12/13 追加）
  return /^hidden-[\w-]+-chest$/.test(id);
}
if (typeof window !== 'undefined') (window as any).isStarCappedChestId = isStarCappedChestId;

/** 宝箱IDに応じて装備の★を上限で切る (純粋関数) */
function capChestEquipRarity(id: string | null | undefined, rarity: Rarity): Rarity {
  return isStarCappedChestId(id) ? (Math.min(rarity, 4) as Rarity) : rarity;
}
if (typeof window !== 'undefined') (window as any).capChestEquipRarity = capChestEquipRarity;

/** 栄養の扉: 栄養素ごとの扉の色 */
const NUTRIENT_DOOR_COLORS: Record<string, number> = {
  protein: 0xe85a5a, carb: 0xf6bd3d, fat: 0xf2a6c6, vitamin: 0x62c76a, mineral: 0x4a9ac9,
};

/** 栄養の扉が開くか (パーティの栄養の顔ぶれに必要な栄養素があるか) (純粋関数) */
function nutritionDoorCanOpen(nutrient: string, partyNutrients: Array<string | null>): boolean {
  return partyNutrients.includes(nutrient);
}
if (typeof window !== 'undefined') (window as any).nutritionDoorCanOpen = nutritionDoorCanOpen;

/** 今のパーティ (主人公+仲間) の栄養の顔ぶれ。編成ボーナスと同じ割り当てを使う */
function currentPartyNutrients(): Array<string | null> {
  const info = (typeof (window as any).getPartyFormationBonusInfo === 'function')
    ? (window as any).getPartyFormationBonusInfo() : null;
  if (info && Array.isArray(info.entries)) return info.entries.map((e: any) => e.nutrient || null);
  const members: any[] = [];
  if (typeof TRAINER !== 'undefined' && TRAINER) members.push(TRAINER);
  if (Array.isArray((window as any).party)) members.push(...(window as any).party);
  return members.map((f: any) => (typeof window.getNutrientOfFighter === 'function')
    ? window.getNutrientOfFighter(f) : null);
}

interface NutritionDoor {
  id: string;
  nutrient: string;
  x: number; z: number;
  handle: MazeRemovableWallHandle;
  panel: any;
  opened: boolean;
  hintUntil: number;
  onOpen: (() => void) | null;
}
let nutritionDoors: NutritionDoor[] = [];
let nutritionDoorInteractionUntil = 0;

/**
 * 栄養の扉を置く (2026/12/09 追加・迷宮再設計 Phase 2)。
 * 取り外し可能な壁に栄養素の色のパネルを付け、その栄養素を持つ仲間が
 * パーティにいるとZキーで開く。隠し部屋の入口専用で、必須路には置かない。
 * 開いた状態は storyFlags[id] に保存し、再訪では開いたままになる。
 */
function spawnNutritionDoor(cx: number, cz: number, width: number, depth: number, nutrient: string, id: string, opts: { handle?: MazeRemovableWallHandle; onOpen?: () => void } = {}): NutritionDoor {
  const handle = opts.handle || addRemovableWallSegment(cx, cz, width, depth);
  const color = NUTRIENT_DOOR_COLORS[nutrient] ?? 0xffffff;
  const panel = new THREE.Mesh(
    new THREE.BoxGeometry(Math.max(width, 0.3), 1.1, Math.max(depth, 0.3)),
    new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.25, flatShading: true, roughness: 0.6 })
  );
  panel.position.set(cx, 1.15, cz);
  panel.castShadow = true;
  if (window.scene) window.scene.add(panel);
  if (typeof stageDecorations !== 'undefined') stageDecorations.push(panel);
  const flags = (window as any).storyFlags || {};
  const door: NutritionDoor = { id, nutrient, x: cx, z: cz, handle, panel, opened: false, hintUntil: 0, onOpen: opts.onOpen || null };
  nutritionDoors.push(door);
  if (flags[id]) {
    door.opened = true;
    // 開いた状態での再訪は演出なしで即時に消す(パネルも一緒に片付ける)
    removeRemovableWallSegment(handle, { instant: true, followers: [panel] });
  }
  return door;
}
if (typeof window !== 'undefined') (window as any).spawnNutritionDoor = spawnNutritionDoor;

/** 栄養の扉の近接ヒントとZキー開錠判定 (毎フレーム呼び出す) */
function updateNutritionDoors(): void {
  if (currentMapMode !== 'stage' || !nutritionDoors.length) return;
  if (typeof window.dialogueOpen !== 'undefined' && window.dialogueOpen) return;
  if (typeof window.confirmDialogOpen !== 'undefined' && window.confirmDialogOpen) return;
  if (window.battleState) return;
  const player = window.player;
  const keys = window.keys || {};
  if (!player) return;
  const nutritionDoorJustPressed = !!(keys['z'] || keys['enter']) && !nutritionDoorKeyWasDown;
  nutritionDoorKeyWasDown = !!(keys['z'] || keys['enter']);
  for (const door of nutritionDoors) {
    if (door.opened) continue;
    const dist = Math.hypot(player.position.x - door.x, player.position.z - door.z);
    if (dist > 2.0) continue;
    const nutrientName = (typeof window.getNutritionDisplayName === 'function')
      ? window.getNutritionDisplayName(door.nutrient) : door.nutrient;
    const canOpen = nutritionDoorCanOpen(door.nutrient, currentPartyNutrients());
    if (nutritionDoorJustPressed && performance.now() > nutritionDoorInteractionUntil) {
      nutritionDoorInteractionUntil = performance.now() + 900;
      if (canOpen) {
        door.opened = true;
        const flags = (window as any).storyFlags || ((window as any).storyFlags = {});
        flags[door.id] = true;
        // パネルも壁と一緒に沈める(パネルだけ瞬時に消えていた)
        removeRemovableWallSegment(door.handle, { followers: [door.panel] });
        if (typeof window.SFX !== 'undefined' && typeof window.SFX.chocoRumble === 'function') window.SFX.chocoRumble();
        if (typeof window.showToast === 'function') window.showToast(`${nutrientName}の扉が開いた！`);
        if (door.onOpen) door.onOpen();
      } else if (typeof window.showToast === 'function') {
        window.showToast(`${nutrientName}の仲間がいると開きそうだ……（開けなくても先へ進めるよ）`);
      }
      return;
    }
    if (performance.now() > door.hintUntil) {
      door.hintUntil = performance.now() + 2400;
      if (typeof window.showToast === 'function') {
        window.showToast(canOpen
          ? `${interactPressLabel()} ${nutrientName}の扉をあける`
          : `${nutrientName}の扉だ。開けなくても先へ進めるよ。${nutrientName}の仲間がいると開きそう`);
      }
    }
  }
}
if (typeof window !== 'undefined') (window as any).updateNutritionDoors = updateNutritionDoors;

/* ----- 隠し基盤: ひび割れ・音の手がかり (3段階) ----- */

interface CrackedSecret {
  id: string;
  kind: 'stone' | 'shelf' | 'tree' | 'bamboo' | 'coal' | 'shell';
  x: number; z: number;
  mesh: any;
  crackMesh: any;
  opened: boolean;
  soundUntil: number;
  hintUntil: number;
  shakeT: number;
  // 開封姿勢への補間(0..1、1で完了。再訪復元は即時で1から始める)
  openAnimT: number;
  bodyFade01: number; // 条件付き本体の表示寄せ(0..1。開封条件は即時)
  openFrom: { x: number; y: number; rotZ: number } | null;
  openTo: { x: number; y: number; rotZ: number } | null;
  onOpen: (() => void) | null;
  visibleWhen: (() => boolean) | null;
  soundText: string;
  nearText: string;
}
let crackedSecrets: CrackedSecret[] = [];
let crackedSecretInteractionUntil = 0;

/** ひび割れの見た目 (暗い細い箱を数本)。近づいたときだけ見える (確かめる段階) */
function buildCrackOverlay(): any {
  const g = new THREE.Group();
  // 距離で濃さを寄せるため透明にする(このオーバーレイ専用マテリアル)
  const mat = new THREE.MeshBasicMaterial({ color: 0x1a0d04, transparent: true, opacity: 0 });
  const lines: Array<[number, number, number, number]> = [
    [0, 0.7, 0.06, 0.7], [0.18, 0.45, 0.05, 0.4], [-0.15, 0.5, 0.05, 0.5], [0.05, 0.25, 0.04, 0.3],
  ];
  for (const [x, y, w, h] of lines) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.03), mat);
    m.position.set(x, y, 0);
    m.rotation.z = (x * 2.2);
    g.add(m);
  }
  g.visible = false;
  g.userData.crackMat = mat;
  return g;
}

/** ひびの距離フェード(4.5で0、3.2以下で1) (純粋関数) */
function crackedSecretCrackFade(dist: number): number {
  const k = Math.max(0, Math.min(1, (4.5 - dist) / 1.3));
  return k * k * (3 - 2 * k);
}
if (typeof window !== 'undefined') (window as any).crackedSecretCrackFade = crackedSecretCrackFade;

function buildCrackedSecretMesh(kind: CrackedSecret['kind']): any {
  const g = new THREE.Group();
  if (kind === 'stone') {
    const stone = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.55, 0),
      new THREE.MeshStandardMaterial({ color: 0x8a8f96, flatShading: true, roughness: 0.9 })
    );
    stone.position.y = 0.4;
    stone.castShadow = true;
    g.add(stone);
  } else if (kind === 'shelf') {
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x8a5a2e, flatShading: true, roughness: 0.85 });
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.8, 2.0, 0.5), frameMat);
    shelf.position.y = 1.0;
    shelf.castShadow = true;
    g.add(shelf);
    const fruitColors = [0xe84f5b, 0xf6bd3d, 0x62c76a, 0xffa83a];
    for (let i = 0; i < 4; i++) {
      const fruit = new THREE.Mesh(
        new THREE.SphereGeometry(0.17, 8, 8),
        new THREE.MeshStandardMaterial({ color: fruitColors[i]!, flatShading: true, roughness: 0.6 })
      );
      fruit.position.set(-0.6 + i * 0.4, 1.45, 0.3);
      g.add(fruit);
    }
  } else if (kind === 'tree') {
    // loop8: 使用はステージ3の隠しだけ。文言「ヤシの木をゆらす」に合わせ、
    // 丸い樹冠+緑の実ではなくヤシ葉+茶色いココナッツの実にする(idは不変)。
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.17, 1.5, 6),
      new THREE.MeshStandardMaterial({ color: 0x8a6a44, flatShading: true, roughness: 0.9 })
    );
    trunk.position.y = 0.75;
    trunk.rotation.z = 0.06;
    trunk.castShadow = true;
    g.add(trunk);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x3f9e4d, flatShading: true, roughness: 0.8 });
    for (let i = 0; i < 7; i++) {
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.35, 5), leafMat);
      const ang = (i / 7) * Math.PI * 2;
      leaf.scale.set(1, 1, 0.28);
      leaf.position.set(Math.cos(ang) * 0.5, 1.78, Math.sin(ang) * 0.5);
      leaf.rotation.set(Math.sin(ang) * 1.15, -ang, -Math.cos(ang) * 1.15);
      leaf.castShadow = true;
      g.add(leaf);
    }
    for (let i = 0; i < 3; i++) {
      const nut = new THREE.Mesh(
        new THREE.SphereGeometry(0.24, 8, 8),
        new THREE.MeshStandardMaterial({ color: 0x8a5a33, flatShading: true, roughness: 0.6 })
      );
      nut.position.set(Math.cos(i * 2.1) * 0.34, 1.42, Math.sin(i * 2.1) * 0.34);
      nut.castShadow = true;
      g.add(nut);
    }
  } else if (kind === 'coal') {
    // coal: 炭の山 (黒い塊の集まりに、赤く光る炭を少し混ぜる。ステージ7の炭掘り用)
    const coalMat = new THREE.MeshStandardMaterial({ color: 0x1c1a1a, flatShading: true, roughness: 0.95 });
    const emberMat = new THREE.MeshStandardMaterial({ color: 0xff5a1e, emissive: 0xff3c00, emissiveIntensity: 0.8, flatShading: true });
    const chunks: Array<[number, number, number, number]> = [
      [0, 0.3, 0, 0.42], [0.42, 0.2, 0.18, 0.3], [-0.4, 0.2, -0.12, 0.28],
      [0.15, 0.18, -0.4, 0.26], [-0.18, 0.2, 0.38, 0.24],
    ];
    for (const [cx, cy, cz, cr] of chunks) {
      const chunk = new THREE.Mesh(new THREE.DodecahedronGeometry(cr, 0), coalMat);
      chunk.position.set(cx, cy, cz);
      chunk.castShadow = true;
      g.add(chunk);
    }
    const ember = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16, 0), emberMat);
    ember.position.set(0.1, 0.55, 0.05);
    g.add(ember);
  } else if (kind === 'shell') {
    // shell: 水面の貝殻の模様 (扇形に並んだ貝殻。ステージ6の浅い隠し)
    const shellMat = new THREE.MeshStandardMaterial({ color: 0xf6e3c8, flatShading: true, roughness: 0.45, emissive: 0x8a6a3a, emissiveIntensity: 0.25 });
    const shellMat2 = new THREE.MeshStandardMaterial({ color: 0xffc8d8, flatShading: true, roughness: 0.45, emissive: 0x8a4a5a, emissiveIntensity: 0.25 });
    for (let i = 0; i < 7; i++) {
      const a = (i / 6 - 0.5) * 1.9;
      const shell = new THREE.Mesh(new THREE.SphereGeometry(0.17, 7, 5), i % 2 === 0 ? shellMat : shellMat2);
      shell.scale.set(1, 0.35, 1.3);
      shell.position.set(Math.sin(a) * 0.75, 0.16, Math.cos(a) * 0.55);
      shell.rotation.y = a;
      g.add(shell);
    }
    const center = new THREE.Mesh(new THREE.SphereGeometry(0.2, 7, 5), shellMat2);
    center.scale.set(1, 0.35, 1.3);
    center.position.y = 0.16;
    g.add(center);
  } else {
    // bamboo: 竹の影 (細い竹を数本立て、影の模様を手がかりにする)
    const bambooMat = new THREE.MeshStandardMaterial({ color: 0x3a6a2e, flatShading: true, roughness: 0.8 });
    for (let i = 0; i < 5; i++) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.6, 5), bambooMat);
      pole.position.set(-0.7 + i * 0.35, 1.3, (i % 2) * 0.3 - 0.15);
      pole.castShadow = true;
      g.add(pole);
    }
  }
  return g;
}

/**
 * ひび割れの隠しを置く (2026/12/09 追加・迷宮再設計 Phase 2)。
 * 手がかりは3段階: 遠くでは音 (トースト) → 近づくとひびが見える → Zで開く。
 * 光るマーカーは使わない。開いた状態は storyFlags[id] に保存する。
 * visibleWhen が false の間は姿も手がかりも出ない (池底の石など)。
 */
function spawnCrackedSecret(x: number, z: number, opts: {
  id: string;
  kind: CrackedSecret['kind'];
  onOpen?: () => void;
  visibleWhen?: () => boolean;
  soundText?: string;
  nearText?: string;
}): CrackedSecret {
  const mesh = buildCrackedSecretMesh(opts.kind);
  mesh.position.set(x, 0, z);
  if (window.scene) window.scene.add(mesh);
  if (typeof stageDecorations !== 'undefined') stageDecorations.push(mesh);
  const crackMesh = buildCrackOverlay();
  crackMesh.position.set(x, 0.1, z + 0.45);
  if (window.scene) window.scene.add(crackMesh);
  if (typeof stageDecorations !== 'undefined') stageDecorations.push(crackMesh);
  const flags = (window as any).storyFlags || {};
  const secret: CrackedSecret = {
    id: opts.id, kind: opts.kind, x, z, mesh, crackMesh,
    opened: !!flags[opts.id], soundUntil: 0, hintUntil: 0, shakeT: 0,
    openAnimT: 1, bodyFade01: (!opts.visibleWhen || opts.visibleWhen()) ? 1 : 0,
    openFrom: null, openTo: null,
    onOpen: opts.onOpen || null, visibleWhen: opts.visibleWhen || null,
    soundText: opts.soundText || '……どこかで カサッと音がした',
    nearText: opts.nearText || 'ひびが入っている。調べられそうだ',
  };
  if (secret.opened) applyCrackedSecretOpenedVisual(secret);
  secret.mesh.visible = secret.bodyFade01 > 0.01;
  crackedSecrets.push(secret);
  return secret;
}
if (typeof window !== 'undefined') (window as any).spawnCrackedSecret = spawnCrackedSecret;

/**
 * 木の震えの回転量 (2026/12/16 修正・モーション点検ループ55)。
 * 従来は開始直後の shakeT≒0.6 で sin(24)≒-0.906 となり、回転が
 * 0 から約-0.054rad へ1フレームで跳んでいた。最初の0.1秒だけ
 * 振幅へ入り包絡を掛ける(震えの長さ0.6秒・最大振幅0.06・
 * 開始0.1秒以降の値・開封判定と報酬は不変)。
 */
function crackedSecretShakeRotZ(shakeT: number): number {
  const t = Math.max(0, Math.min(0.6, shakeT));
  const inK = Math.min(1, (0.6 - t) / 0.1);
  const env = inK * inK * (3 - 2 * inK);
  return Math.sin(t * 40) * 0.06 * (t / 0.6) * env;
}
if (typeof window !== 'undefined') (window as any).crackedSecretShakeRotZ = crackedSecretShakeRotZ;

/** 開いたあとの姿勢 (石は沈む・棚はずれる・竹は倒れる・貝は沈む) */
function crackedSecretOpenedPose(secret: CrackedSecret): { x: number; y: number; rotZ: number } {
  const pose = { x: secret.mesh.position.x, y: secret.mesh.position.y, rotZ: secret.mesh.rotation.z };
  if (secret.kind === 'stone' || secret.kind === 'coal') pose.y = -0.35;
  else if (secret.kind === 'shelf') pose.x = secret.x + 1.1;
  else if (secret.kind === 'bamboo') pose.rotZ = 0.5;
  else if (secret.kind === 'shell') pose.y = -0.08;
  return pose;
}

/** 開いたあとの見た目を即時適用する(再訪復元用。開封の瞬間は補間する) */
function applyCrackedSecretOpenedVisual(secret: CrackedSecret): void {
  secret.crackMesh.visible = false;
  const pose = crackedSecretOpenedPose(secret);
  secret.mesh.position.x = pose.x;
  secret.mesh.position.y = pose.y;
  secret.mesh.rotation.z = pose.rotZ;
  secret.openAnimT = 1;
  secret.openFrom = null;
  secret.openTo = null;
}

function openCrackedSecret(secret: CrackedSecret): void {
  secret.opened = true;
  const flags = (window as any).storyFlags || ((window as any).storyFlags = {});
  flags[secret.id] = true;
  // 2026/12/16 修正(モーション点検ループ13): 開封姿勢が二値で跳んでいた
  // ため、開封の瞬間だけ短い dt 補間で寄せる(判定・報酬は即時確定のまま。
  // 再訪復元は applyCrackedSecretOpenedVisual で即時のまま)。
  // ループ31: ひびは開封瞬間に二値で消さず、開く動きと一緒に薄める
  secret.openFrom = {
    x: secret.mesh.position.x, y: secret.mesh.position.y, rotZ: secret.mesh.rotation.z,
  };
  secret.openTo = crackedSecretOpenedPose(secret);
  secret.openAnimT = 0;
  if (typeof window.SFX !== 'undefined' && typeof window.SFX.chocoRumble === 'function') window.SFX.chocoRumble();
  if (secret.onOpen) secret.onOpen();
}

/** ひび割れの隠しの手がかりとZキー開錠判定 (毎フレーム呼び出す) */
function updateCrackedSecrets(dt: number = 0.016): void {
  if (currentMapMode !== 'stage' || !crackedSecrets.length) return;
  if (typeof window.dialogueOpen !== 'undefined' && window.dialogueOpen) return;
  if (typeof window.confirmDialogOpen !== 'undefined' && window.confirmDialogOpen) return;
  if (window.battleState) return;
  const player = window.player;
  const keys = window.keys || {};
  if (!player) return;
  const crackedSecretJustPressed = !!(keys['z'] || keys['enter']) && !crackedSecretKeyWasDown;
  crackedSecretKeyWasDown = !!(keys['z'] || keys['enter']);
  for (const secret of crackedSecrets) {
    const visible = !secret.visibleWhen || secret.visibleWhen();
    // 2026/12/16 修正(モーション点検ループ14): 条件付き本体(貝殻模様など)が
    // 条件の切替で二値ポップしていた。開封条件・報酬は即時のまま、本体だけ
    // 約0.35秒のスケールフェードで出し入れする。
    let bodyK = 1;
    {
      const target = visible ? 1 : 0;
      const step = Math.max(0, dt || 0) / 0.35;
      secret.bodyFade01 = target > secret.bodyFade01
        ? Math.min(target, secret.bodyFade01 + step)
        : Math.max(target, secret.bodyFade01 - step);
      const e = secret.bodyFade01;
      bodyK = e * e * (3 - 2 * e);
      secret.mesh.visible = e > 0.01;
      // loop52: e=0.01 の表示閾値で scale0.55 の本体が二値出現して
      // いた(ループ14のスケールフェードの下限が残っていた)。最初の
      // 1/4だけ包絡を掛ける(bodyK>=0.25・終端1・開封条件は不変)
      const bodyInK = Math.min(1, bodyK / 0.25);
      const sc = Math.max(0.001,
        (0.55 + 0.45 * bodyK) * (bodyInK * bodyInK * (3 - 2 * bodyInK)));
      secret.mesh.scale.set(sc, sc, sc);
    }
    if (secret.shakeT > 0) {
      secret.shakeT = Math.max(0, secret.shakeT - dt);
      secret.mesh.rotation.z = crackedSecretShakeRotZ(secret.shakeT); // loop55: 開始の跳びを包絡で消す
      if (secret.shakeT === 0) secret.mesh.rotation.z = 0;
    }
    let openK = secret.opened ? 1 : 0;
    if (secret.openAnimT < 1 && secret.openFrom && secret.openTo) {
      secret.openAnimT = Math.min(1, secret.openAnimT + Math.max(0, dt || 0) / 0.35);
      const k0 = secret.openAnimT;
      const k = k0 * k0 * (3 - 2 * k0);
      openK = k;
      secret.mesh.position.x = secret.openFrom.x + (secret.openTo.x - secret.openFrom.x) * k;
      secret.mesh.position.y = secret.openFrom.y + (secret.openTo.y - secret.openFrom.y) * k;
      if (secret.shakeT <= 0) {
        secret.mesh.rotation.z = secret.openFrom.rotZ + (secret.openTo.rotZ - secret.openFrom.rotZ) * k;
      }
      if (secret.openAnimT >= 1) { secret.openFrom = null; secret.openTo = null; }
    }
    const dist = Math.hypot(player.position.x - secret.x, player.position.z - secret.z);
    // 段階2: 近づくとひびが見える (確かめる)。距離で濃さ・大きさを寄せ、
    // 4.5の境界で二値ポップしないようにする(手がかりの段階判定は不変)。
    // ループ31: 本体の条件切替・開封でもひびだけ二値で消えていたため、
    // 本体の包絡と開く動きの残り率も掛ける(段階判定・報酬は不変)。
    {
      const fade = crackedSecretCrackFade(dist) * bodyK * (1 - openK);
      secret.crackMesh.visible = fade > 0.01;
      const crackMat = secret.crackMesh.userData && secret.crackMesh.userData.crackMat;
      if (crackMat) crackMat.opacity = fade;
      const csc = 0.85 + 0.15 * fade;
      secret.crackMesh.scale.set(csc, csc, csc);
    }
    if (!visible || secret.opened) continue;
    // 段階1: 遠くでは音だけ (気づく)
    if (dist < 7 && dist >= 2.2 && performance.now() > secret.soundUntil) {
      secret.soundUntil = performance.now() + 7000;
      if (typeof window.showToast === 'function') window.showToast(secret.soundText);
    }
    if (dist >= 2.2) continue;
    // 段階3: Zで開く
    if (crackedSecretJustPressed && performance.now() > crackedSecretInteractionUntil) {
      crackedSecretInteractionUntil = performance.now() + 900;
      if (secret.kind === 'tree') secret.shakeT = 0.6;
      openCrackedSecret(secret);
      return;
    }
    if (performance.now() > secret.hintUntil) {
      secret.hintUntil = performance.now() + 2400;
      if (typeof window.showToast === 'function') window.showToast(`${interactPressLabel()} ${secret.nearText}`);
    }
  }
}
if (typeof window !== 'undefined') (window as any).updateCrackedSecrets = updateCrackedSecrets;

/* ----- 隠し基盤: 落とし穴の隠し (落ちた先の小部屋) ----- */

interface HiddenPitfall {
  id: string;
  x: number; z: number;
  landingX: number; landingZ: number;
  fallT: number; // -1=待機中, 0..1=落下中
  armed: boolean;
  locked: boolean; // 手がかりを開くまでは、離れても再武装しない
}
let hiddenPitfalls: HiddenPitfall[] = [];
let returnLadders: Array<{ x: number; z: number; targetX: number; targetZ: number; hintUntil: number }> = [];
let returnLadderInteractionUntil = 0;

/**
 * 落とし穴の隠しを置く (2026/12/09 追加・迷宮再設計 Phase 2)。
 * 踏むと落ちて小部屋 (landingX/Z) へ着地する。ダメージは無い。
 * 戻りは spawnReturnLadder のはしごで元の場所へ戻る。
 */
function spawnHiddenPitfall(x: number, z: number, landingX: number, landingZ: number, id: string, opts: { armed?: boolean } = {}): HiddenPitfall {
  const hole = new THREE.Mesh(
    new THREE.CircleGeometry(0.85, 12),
    new THREE.MeshBasicMaterial({ color: 0x0a0603 })
  );
  hole.rotation.x = -Math.PI / 2;
  hole.position.set(x, 0.03, z);
  hole.visible = false;
  if (window.scene) window.scene.add(hole);
  if (typeof stageDecorations !== 'undefined') stageDecorations.push(hole);
  const pit: HiddenPitfall = {
    id, x, z, landingX, landingZ, fallT: -1,
    armed: opts.armed !== false,
    locked: opts.armed === false,
  };
  (pit as any).hole = hole;
  hiddenPitfalls.push(pit);
  return pit;
}
if (typeof window !== 'undefined') (window as any).spawnHiddenPitfall = spawnHiddenPitfall;

/** 落とし穴の隠しを有効化する (手がかりを調べたあとに崩れる形で使う) */
function armHiddenPitfall(id: string): void {
  const pit = hiddenPitfalls.find(p => p.id === id);
  if (pit) {
    pit.locked = false;
    pit.armed = true;
  }
}
if (typeof window !== 'undefined') (window as any).armHiddenPitfall = armHiddenPitfall;

/** 落とし穴の小部屋から戻るはしごを置く */
function spawnReturnLadder(x: number, z: number, targetX: number, targetZ: number): void {
  const ladderMat = new THREE.MeshStandardMaterial({ color: 0x8a5a2e, flatShading: true, roughness: 0.85 });
  const g = new THREE.Group();
  for (const dx of [-0.3, 0.3]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.2, 5), ladderMat);
    pole.position.set(dx, 1.1, 0);
    g.add(pole);
  }
  for (let i = 0; i < 4; i++) {
    const rung = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.07, 0.07), ladderMat);
    rung.position.set(0, 0.35 + i * 0.5, 0);
    g.add(rung);
  }
  g.position.set(x, 0, z);
  if (window.scene) window.scene.add(g);
  if (typeof stageDecorations !== 'undefined') stageDecorations.push(g);
  returnLadders.push({ x, z, targetX, targetZ, hintUntil: 0 });
}
if (typeof window !== 'undefined') (window as any).spawnReturnLadder = spawnReturnLadder;

const HIDDEN_PITFALL_TRIGGER_DIST = 1.1;
const HIDDEN_PITFALL_REARM_DIST = 3;
const RETURN_LADDER_TRIGGER_DIST = 1.8;

/**
 * 落とし穴の1フレーム分の判定: 再武装 (中心から離れたら) と落下開始。
 * locked は手がかりを開く前の状態で、主人公が最初から遠くにいても
 * 距離だけで武装してしまわない。落下後・はしご帰還後の一時無効化は
 * locked=false のままなので、従来どおり離れれば再武装する。
 */
function pitfallFrameStep(armed: boolean, dist: number, locked: boolean = false): { armed: boolean; shouldFall: boolean } {
  let nextArmed = armed;
  if (!locked && !nextArmed && dist > HIDDEN_PITFALL_REARM_DIST) nextArmed = true;
  return { armed: nextArmed, shouldFall: !locked && nextArmed && dist < HIDDEN_PITFALL_TRIGGER_DIST };
}

/**
 * はしごの戻り先が落とし穴の判定中心と重なるときの安全な着地点。
 * 判定範囲 (1.1) の外で、壁・障害物に当たらない場所を8方向から探す。
 * 見つからなければ中心を返す (戻り直後の無効化で再落下は防ぐ)。
 */
function pitfallSafeReturnSpot(pitX: number, pitZ: number, isBlocked: (x: number, z: number) => boolean): { x: number; z: number } {
  const dirs: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  for (const d of [1.7, 2.2, 1.4]) {
    for (const [dx, dz] of dirs) {
      const len = Math.hypot(dx, dz);
      const x = pitX + (dx / len) * d;
      const z = pitZ + (dz / len) * d;
      if (!isBlocked(x, z)) return { x, z };
    }
  }
  return { x: pitX, z: pitZ };
}

/**
 * はしごで戻る先を決める (2026/12/10 修正)。
 * 戻り先が落とし穴の中心と重なっていると、登った直後に再落下して往復ループになる
 * (下の小部屋で再武装されてしまうため)。その場合は落とし穴を無効化し、
 * 判定範囲の外の安全な着地点へずらす。範囲を出て入り直せば再び落ちられる。
 */
function resolveLadderReturn(
  ladder: { targetX: number; targetZ: number },
  pitfalls: Array<{ id: string; x: number; z: number }>,
  isBlocked: (x: number, z: number) => boolean,
): { x: number; z: number; disarmPitId: string | null } {
  const pit = pitfalls.find(p => Math.hypot(p.x - ladder.targetX, p.z - ladder.targetZ) < 0.01);
  if (!pit) return { x: ladder.targetX, z: ladder.targetZ, disarmPitId: null };
  const spot = pitfallSafeReturnSpot(pit.x, pit.z, isBlocked);
  return { x: spot.x, z: spot.z, disarmPitId: pit.id };
}

/** ワープ (落下・はしご・滝の裏など) で位置が跳んだか。跳んだ直後はZ押しっぱなしで反対側の判定を発火させない */
function isTeleportJump(lastX: number, lastZ: number, x: number, z: number): boolean {
  return Math.hypot(x - lastX, z - lastZ) > 2;
}

let returnLadderKeyLatch = false;
let lastPitfallPlayerX = NaN;
let lastPitfallPlayerZ = NaN;

/** ワープ直後のZ押しっぱなしで反対側の判定 (はしご・滝の裏) を発火させないためのラッチ状態 */
function returnLadderKeyLatched(): boolean {
  return returnLadderKeyLatch;
}
if (typeof window !== 'undefined') (window as any).returnLadderKeyLatched = returnLadderKeyLatched;

/** 落とし穴の隠しの落下と戻りはしごの判定 (毎フレーム呼び出す) */
function updateHiddenPitfalls(dt: number = 0.016): void {
  if (currentMapMode !== 'stage') return;
  const player = window.player;
  if (!player) return;
  const keys = window.keys || {};
  const keyHeld = !!(keys['z'] || keys['enter']);
  // ワープ直後は、キーを離すまで反対側の判定を発火させない (往復ループ防止)
  if (!keyHeld) returnLadderKeyLatch = false;
  else if (!Number.isNaN(lastPitfallPlayerX) && isTeleportJump(lastPitfallPlayerX, lastPitfallPlayerZ, player.position.x, player.position.z)) {
    returnLadderKeyLatch = true;
  }
  lastPitfallPlayerX = player.position.x;
  lastPitfallPlayerZ = player.position.z;
  for (const pit of hiddenPitfalls) {
    if (pit.fallT >= 0) {
      pit.fallT += dt / 0.55;
      player.position.y = -2.2 * pitfallFallEase01(pit.fallT);
      if ((pit as any).hole) {
        const k = pitfallHoleOpen01(pit.fallT);
        (pit as any).hole.scale.set(k, k, 1);
      }
      if (pit.fallT >= 1) {
        pit.fallT = -1;
        (window as any).surprisePitfallFalling = false;
        pit.armed = false;
        player.position.set(pit.landingX, 0, pit.landingZ);
        if (typeof (window as any).snapFieldFollowersBehindPlayer === 'function') (window as any).snapFieldFollowersBehindPlayer();
        // 着地点ははしごの判定範囲内 (1.2) のため、Z押しっぱなしで即登り直さないようラッチする
        returnLadderKeyLatch = true;
        if (typeof window.showToast === 'function') window.showToast('下に小さな部屋');
      }
      continue;
    }
    const dist = Math.hypot(player.position.x - pit.x, player.position.z - pit.z);
    const step = pitfallFrameStep(pit.armed, dist, pit.locked);
    pit.armed = step.armed;
    if (step.shouldFall && !window.battleState) {
      pit.fallT = 0;
      (window as any).surprisePitfallFalling = true; // 落下中は移動ロック+エンカウント抑止
      (pit as any).hole.visible = true;
      const holeK = pitfallHoleOpen01(0);
      (pit as any).hole.scale.set(holeK, holeK, 1);
      if (typeof window.SFX !== 'undefined' && typeof window.SFX.pitfallFall === 'function') window.SFX.pitfallFall();
      if (typeof window.showToast === 'function') window.showToast('床が抜けた');
    }
  }
  if (typeof window.dialogueOpen !== 'undefined' && window.dialogueOpen) return;
  if (typeof window.confirmDialogOpen !== 'undefined' && window.confirmDialogOpen) return;
  if (window.battleState) return;
  for (const ladder of returnLadders) {
    const dist = Math.hypot(player.position.x - ladder.x, player.position.z - ladder.z);
    if (dist > RETURN_LADDER_TRIGGER_DIST) continue;
    if (keyHeld && !returnLadderKeyLatch && performance.now() > returnLadderInteractionUntil) {
      returnLadderInteractionUntil = performance.now() + 900;
      returnLadderKeyLatch = true;
      const isBlocked = (x: number, z: number): boolean =>
        (typeof collidesWithWalls === 'function' && collidesWithWalls(x, z, 0.4)) ||
        (typeof checkCollision === 'function' && checkCollision(x, z, 0.5));
      const dest = resolveLadderReturn(ladder, hiddenPitfalls, isBlocked);
      if (dest.disarmPitId) {
        const pit = hiddenPitfalls.find(p => p.id === dest.disarmPitId);
        if (pit) pit.armed = false;
      }
      player.position.set(dest.x, 0, dest.z);
      if (typeof (window as any).snapFieldFollowersBehindPlayer === 'function') (window as any).snapFieldFollowersBehindPlayer();
      if (typeof window.showToast === 'function') window.showToast('はしごを のぼって戻った');
      return;
    }
    if (performance.now() > ladder.hintUntil) {
      ladder.hintUntil = performance.now() + 2400;
      if (typeof window.showToast === 'function') window.showToast(`${interactPressLabel()} はしごをのぼる`);
    }
  }
}
if (typeof window !== 'undefined') (window as any).updateHiddenPitfalls = updateHiddenPitfalls;

/**
 * グリッドの外の小部屋を作る (2026/12/09 追加)。
 * 4面のうち openDir の面だけ開けておき、扉 (栄養の扉など) は呼び出し側が置く。
 * 床パッチも敷く (ステージ2の西の部屋と同じ方法)。
 */
function buildMazeOutsideRoom(cx: number, cz: number, openDir: 'N' | 'S' | 'E' | 'W' | null): void {
  const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;
  const wallThick = typeof window.WALL_THICKNESS === 'number' ? window.WALL_THICKNESS : 0.5;
  if (openDir !== 'N') addWallSegment(cx, cz - cellConst / 2, cellConst, wallThick);
  if (openDir !== 'S') addWallSegment(cx, cz + cellConst / 2, cellConst, wallThick);
  if (openDir !== 'W') addWallSegment(cx - cellConst / 2, cz, wallThick, cellConst);
  if (openDir !== 'E') addWallSegment(cx + cellConst / 2, cz, wallThick, cellConst);
  if (typeof mazeFloorMat !== 'undefined' && mazeFloorMat && window.scene) {
    const patch = new THREE.Mesh(new THREE.PlaneGeometry(cellConst, cellConst), mazeFloorMat);
    patch.rotation.x = -Math.PI / 2;
    patch.position.set(cx, 0.02, cz);
    patch.receiveShadow = true;
    window.scene.add(patch);
    stageDecorations.push(patch);
  }
}
if (typeof window !== 'undefined') (window as any).buildMazeOutsideRoom = buildMazeOutsideRoom;

/* ----- ゼリーの床 (滑る床) ----- */

interface JellyRect { minX: number; maxX: number; minZ: number; maxZ: number; kind: 'jelly' | 'wet' | 'ice' }
let jellyRects: JellyRect[] = [];
let jellySlideDir: { dx: number; dz: number } | null = null;
let jellySlideLastX = 0;
let jellySlideLastZ = 0;
let jellySlideStuckT = 0;
let jellySlideSpeedNow = 0; // 2026/12/14: 滑り始めの速度の急変を和らげる
let jellyPitfallTiles: any[] = [];
let jellyHintShown = false;
const JELLY_SLIDE_SPEED = 7.5;
/** ゼリーの床の案内を出す距離 (床の縁から) */
const JELLY_HINT_DISTANCE = 3.5;

/** 滑る方向を決める (入力ベクトルを正規化。ほぼ0なら null) (純粋関数) */
function computeJellySlideDirection(vx: number, vz: number): { dx: number; dz: number } | null {
  const len = Math.hypot(vx, vz);
  if (len < 0.5) return null;
  return { dx: vx / len, dz: vz / len };
}
if (typeof window !== 'undefined') (window as any).computeJellySlideDirection = computeJellySlideDirection;

/** 座標がゼリーの床の上か (純粋関数) */
function jellyRectAt(rects: JellyRect[], x: number, z: number): JellyRect | null {
  for (const r of rects) {
    if (x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) return r;
  }
  return null;
}
if (typeof window !== 'undefined') (window as any).jellyRectAt = jellyRectAt;

/**
 * ゼリー/濡れ/氷床の上面高さ(2026/12/16 追加・モーション点検ループ13)。
 * 床板は厚さ0.08で上面が0.08、氷床の白い縁取りは厚さ0.1で上面が0.1。
 * 共通接地(stairsHeightAt)へ統合し、足が0.08〜0.1沈むのを直す。
 * 滑り判定・移動速度・当たり判定は従来どおり(jellyRectAt のまま)。
 */
const JELLY_FLOOR_TOP_Y = 0.08;
const ICE_FLOOR_EDGE_TOP_Y = 0.1;
function jellyFloorHeightAt(x: number, z: number): number {
  const rect = jellyRectAt(jellyRects, x, z);
  if (!rect) return 0;
  if (rect.kind === 'ice') {
    const edgeDist = Math.min(x - rect.minX, rect.maxX - x, z - rect.minZ, rect.maxZ - z);
    if (edgeDist < 0.16) return ICE_FLOOR_EDGE_TOP_Y;
  }
  return JELLY_FLOOR_TOP_Y;
}
if (typeof window !== 'undefined') (window as any).jellyFloorHeightAt = jellyFloorHeightAt;

/** 座標からゼリーの床の縁までの距離 (床の上なら0) (純粋関数) */
function jellyRectDistance(rect: JellyRect, x: number, z: number): number {
  const dx = Math.max(rect.minX - x, 0, x - rect.maxX);
  const dz = Math.max(rect.minZ - z, 0, z - rect.maxZ);
  return Math.hypot(dx, dz);
}
if (typeof window !== 'undefined') (window as any).jellyRectDistance = jellyRectDistance;

/** ゼリーの床に近づいたときの案内文 (純粋関数) */
function jellyNearHintText(kind: 'jelly' | 'wet' | 'ice'): string {
  if (kind === 'ice') return '凍った床。乗ると滑る。雪の岸で止まる';
  return kind === 'wet'
    ? '濡れた床。乗ると滑る'
    : 'ゼリーの床。乗ると滑る';
}
if (typeof window !== 'undefined') (window as any).jellyNearHintText = jellyNearHintText;

/**
 * ゼリーの床を敷く (2026/12/09 追加・迷宮再設計 Phase 2)。
 * 乗ると滑って止まれない。滑る向きは入ったときの移動方向で、
 * 床を出るか壁にぶつかるまで滑り続ける。ダメージは無い。
 */
function addJellyRect(cx: number, cz: number, w: number, d: number, kind: 'jelly' | 'wet' | 'ice' = 'jelly'): JellyRect {
  const rect: JellyRect = { minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, kind };
  jellyRects.push(rect);
  // 2026/12/14 変更(全ステージ点検): 凍った床(ステージ14)は通常床(#c2dfef)と
  // ほぼ同じ淡い水色で、滑る場所が一目で分からなかった。濃い青へ寄せて
  // 不透明度も上げ、白い縁取りを付けて通常床と分ける(氷の見た目のまま)。
  const color = kind === 'jelly' ? 0xff8fb3 : kind === 'ice' ? 0x2f9fd8 : 0x6ab8e8;
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(w, 0.08, d),
    new THREE.MeshStandardMaterial({
      color, transparent: true,
      opacity: kind === 'ice' ? 0.88 : 0.55,
      roughness: kind === 'ice' ? 0.12 : 0.25,
      emissive: color, emissiveIntensity: kind === 'ice' ? 0.18 : 0.12,
    })
  );
  mesh.position.set(cx, 0.04, cz);
  mesh.receiveShadow = true;
  if (window.scene) window.scene.add(mesh);
  if (typeof stageDecorations !== 'undefined') stageDecorations.push(mesh);
  if (kind === 'ice') {
    // 凍った床の縁取り(滑る範囲の境目を白い枠で示す。判定は付けない)
    const edgeMat = new THREE.MeshBasicMaterial({ color: 0xf4fbff });
    const t = 0.16;
    const edges: Array<[number, number, number, number]> = [
      [cx, cz - d / 2 + t / 2, w, t], [cx, cz + d / 2 - t / 2, w, t],
      [cx - w / 2 + t / 2, cz, t, d], [cx + w / 2 - t / 2, cz, t, d],
    ];
    for (const [ex, ez, ew, ed] of edges) {
      const edge = new THREE.Mesh(new THREE.BoxGeometry(ew, 0.1, ed), edgeMat);
      edge.position.set(ex, 0.05, ez);
      edge.userData.iceFloorEdge = true;
      if (window.scene) window.scene.add(edge);
      if (typeof stageDecorations !== 'undefined') stageDecorations.push(edge);
    }
  }
  return rect;
}
if (typeof window !== 'undefined') (window as any).addJellyRect = addJellyRect;

/** ゼリーの滑りすぎ先の落とし穴 (落ちるとふりだしに戻る既存の落とし穴を使う) */
function addJellyPitfall(x: number, z: number, r: number, c: number): void {
  if (typeof spawnPitfallTile !== 'function') return;
  const pit = spawnPitfallTile(x, z, r, c);
  if (pit) jellyPitfallTiles.push(pit);
}
if (typeof window !== 'undefined') (window as any).addJellyPitfall = addJellyPitfall;

/**
 * 移動ベクトルをゼリーの床に合わせて調整する (main.ts の移動処理から呼ぶ)。
 * 床の上では滑り方向の速度に置き換わり、入力では止まれない。
 */
function getJellySlideVelocity(x: number, z: number, velX: number, velZ: number, dt: number = 1 / 60): { x: number; z: number } {
  const rect = jellyRectAt(jellyRects, x, z) || jellyRectAt(jellyRects, x + velX * 0.016, z + velZ * 0.016);
  if (!rect) return { x: velX, z: velZ };
  if (!jellySlideDir) {
    jellySlideDir = computeJellySlideDirection(velX, velZ);
    if (!jellySlideDir) return { x: velX, z: velZ };
    jellySlideLastX = x; jellySlideLastZ = z; jellySlideStuckT = 0;
    jellySlideSpeedNow = Math.hypot(velX, velZ);
  }
  // 2026/12/14 修正(同系統点検): 乗った瞬間に速度が7.5へ跳ねていたため、
  // 入ったときの速度から滑り速度へなめらかに上げる(上限は従来どおり)。
  // 寄せ方は経過時間で決める(フレーム数で決めるとFPSで速さが変わる)。
  jellySlideSpeedNow += (JELLY_SLIDE_SPEED - jellySlideSpeedNow)
    * (1 - Math.exp(-10.5 * Math.max(0, dt)));
  return { x: jellySlideDir.dx * jellySlideSpeedNow, z: jellySlideDir.dz * jellySlideSpeedNow };
}
if (typeof window !== 'undefined') (window as any).getJellySlideVelocity = getJellySlideVelocity;

/**
 * 滑りの途中か (2026/12/25 追加・周AN)。main.ts の移動判定は入力が
 * 無いと移動処理自体を止めるため、キーを離すと入力の平滑化が切れた
 * 約0.5秒で滑りが止まり、氷床の途中でも普通に歩けてしまっていた
 * (「入力では止まれない」「雪の岸で止まる」と食い違う)。滑り方向が
 * 決まっていて床の上にいる間は、入力が無くても移動を続ける。
 */
function isJellySliding(x: number, z: number): boolean {
  return !!jellySlideDir && !!jellyRectAt(jellyRects, x, z);
}
if (typeof window !== 'undefined') (window as any).isJellySliding = isJellySliding;

/** ゼリーの滑りの終了判定と落とし穴の再武装 (毎フレーム呼び出す) */
function updateJellyFloors(dt: number = 0.016): void {
  if (currentMapMode !== 'stage') return;
  const player = window.player;
  if (!player) return;
  // 2026/12/10 追加: 床に近づいた時点で一度だけ案内を出す (乗る前に分かるように)
  if (!jellyHintShown) {
    for (const rect of jellyRects) {
      if (jellyRectDistance(rect, player.position.x, player.position.z) < JELLY_HINT_DISTANCE) {
        jellyHintShown = true;
        if (typeof window.showToast === 'function') window.showToast(jellyNearHintText(rect.kind));
        break;
      }
    }
  }
  // 落とし穴は離れたら再び落ちられるようにする
  for (const pit of jellyPitfallTiles) {
    if (pit.used && Math.hypot(player.position.x - pit.x, player.position.z - pit.z) > 3) pit.used = false;
  }
  if (!jellySlideDir) return;
  if (!jellyRectAt(jellyRects, player.position.x, player.position.z)) {
    jellySlideDir = null;
    jellySlideSpeedNow = 0;
    return;
  }
  const moved = Math.hypot(player.position.x - jellySlideLastX, player.position.z - jellySlideLastZ);
  jellySlideLastX = player.position.x;
  jellySlideLastZ = player.position.z;
  if (moved < 0.01) {
    jellySlideStuckT += dt;
    if (jellySlideStuckT > 0.2) { jellySlideDir = null; jellySlideStuckT = 0; jellySlideSpeedNow = 0; }
  } else {
    jellySlideStuckT = 0;
  }
}
if (typeof window !== 'undefined') (window as any).updateJellyFloors = updateJellyFloors;

/* ----- 2階改変ヘルパー (扉のずれ・一方通行ショートカット) ----- */

/** グリッドの深いコピー (台帳用に辺を閉じた版を作るため) */
function cloneMazeGrid(grid: MazeCell[][]): MazeCell[][] {
  return grid.map(row => row.map(cell => ({
    visited: cell.visited,
    walls: { N: cell.walls.N, S: cell.walls.S, E: cell.walls.E, W: cell.walls.W },
  })));
}
if (typeof window !== 'undefined') (window as any).cloneMazeGrid = cloneMazeGrid;

/** 辺 (r,c) から dir 方向の壁が開いているか */
function mazeEdgeOpen(grid: MazeCell[][], r: number, c: number, dir: 'E' | 'S'): boolean {
  const cell = grid[r]?.[c];
  if (!cell) return false;
  return dir === 'E' ? !cell.walls.E : !cell.walls.S;
}

/** 辺 (r,c) から dir 方向の壁を開ける/閉じる (両側そろえる) */
function setMazeEdge(grid: MazeCell[][], r: number, c: number, dir: 'E' | 'S', open: boolean): void {
  const a = grid[r]?.[c];
  const b = dir === 'E' ? grid[r]?.[c + 1] : grid[r + 1]?.[c];
  if (!a || !b) return;
  if (dir === 'E') { a.walls.E = !open; b.walls.W = !open; }
  else { a.walls.S = !open; b.walls.N = !open; }
}
if (typeof window !== 'undefined') (window as any).setMazeEdge = setMazeEdge;

/** 入口から到達できるセル数 (詰み防止の検証用) */
function mazeReachableCount(grid: MazeCell[][], cols: number, rows: number): number {
  const dist = bfsDistances(grid, cols, rows, 0, 0);
  let n = 0;
  for (const row of dist) for (const d of row) if (d >= 0) n++;
  return n;
}

/**
 * 2階改変1「扉のずれ」: 2回目以降の入場で、ゴール近くの扉が1つずれる。
 * 閉じている辺を1つ開け、近くの開いている辺を1つ閉じる交換で、
 * 到達できるセル数が減らない場合だけ適用する。ずれた状態は以後固定。
 * 戻り値: 今回の入場でずれた状態か。
 */
function applyMazeDoorShift(grid: MazeCell[][], cols: number, rows: number, goal: { r: number; c: number }, stageNo: number): boolean {
  const flags = (window as any).storyFlags || ((window as any).storyFlags = {});
  const flagKey = `stage${stageNo}F2DoorShifted`;
  const shifted = !!flags[flagKey];
  if (!shifted) { flags[flagKey] = true; return false; }
  const baseDist = bfsDistances(grid, cols, rows, 0, 0);
  const goalDist = baseDist[goal.r]![goal.c]!;
  if (goalDist <= 0) return false;
  const baseReach = mazeReachableCount(grid, cols, rows);
  // 開ける候補: ゴール側 (距離帯55〜90%) の閉じた辺
  const openCandidates: Array<{ r: number; c: number; dir: 'E' | 'S' }> = [];
  // 閉じる候補: 同じ帯の開いている辺 (入口・ゴールのセルに接する辺は除く)
  const closeCandidates: Array<{ r: number; c: number; dir: 'E' | 'S' }> = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const d = baseDist[r]![c]!;
      if (d < 0) continue;
      const band = d / goalDist;
      if (band < 0.5 || band > 0.95) continue;
      if ((r === 0 && c === 0) || (r === goal.r && c === goal.c)) continue;
      for (const dir of ['E', 'S'] as const) {
        const nr = dir === 'S' ? r + 1 : r;
        const nc = dir === 'E' ? c + 1 : c;
        if (nr >= rows || nc >= cols) continue;
        if ((nr === 0 && nc === 0) || (nr === goal.r && nc === goal.c)) continue;
        if (mazeEdgeOpen(grid, r, c, dir)) closeCandidates.push({ r, c, dir });
        else openCandidates.push({ r, c, dir });
      }
    }
  }
  for (const openEdge of openCandidates) {
    for (const closeEdge of closeCandidates) {
      if (Math.abs(openEdge.r - closeEdge.r) + Math.abs(openEdge.c - closeEdge.c) > 3) continue;
      setMazeEdge(grid, openEdge.r, openEdge.c, openEdge.dir, true);
      setMazeEdge(grid, closeEdge.r, closeEdge.c, closeEdge.dir, false);
      const ok = mazeReachableCount(grid, cols, rows) >= baseReach
        && bfsDistances(grid, cols, rows, 0, 0)[goal.r]![goal.c]! >= 0;
      if (ok) return true;
      setMazeEdge(grid, openEdge.r, openEdge.c, openEdge.dir, false);
      setMazeEdge(grid, closeEdge.r, closeEdge.c, closeEdge.dir, true);
    }
  }
  return false;
}
if (typeof window !== 'undefined') (window as any).applyMazeDoorShift = applyMazeDoorShift;

/**
 * 2階改変2「一方通行ショートカット」の辺を探す。
 * 開けると入口→ゴールの距離が最も縮む閉じた辺を返す (縮みが4未満なら null)。
 */
function findMazeShortcutEdge(grid: MazeCell[][], cols: number, rows: number, goal: { r: number; c: number }): { r: number; c: number; dir: 'E' | 'S'; saving: number } | null {
  const baseDist = bfsDistances(grid, cols, rows, 0, 0);
  const baseGoal = baseDist[goal.r]![goal.c]!;
  if (baseGoal <= 0) return null;
  let best: { r: number; c: number; dir: 'E' | 'S'; saving: number } | null = null;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (baseDist[r]![c]! < 0) continue;
      for (const dir of ['E', 'S'] as const) {
        const nr = dir === 'S' ? r + 1 : r;
        const nc = dir === 'E' ? c + 1 : c;
        if (nr >= rows || nc >= cols) continue;
        if (mazeEdgeOpen(grid, r, c, dir)) continue;
        // 両側とも到達可能な辺だけ (未到達セルへの近道は作らない)
        if (baseDist[nr]![nc]! < 0) continue;
        setMazeEdge(grid, r, c, dir, true);
        const nd = bfsDistances(grid, cols, rows, 0, 0)[goal.r]![goal.c]!;
        setMazeEdge(grid, r, c, dir, false);
        if (nd < 0) continue;
        const saving = baseGoal - nd;
        if (saving >= 4 && (!best || saving > best.saving)) best = { r, c, dir, saving };
      }
    }
  }
  return best;
}
if (typeof window !== 'undefined') (window as any).findMazeShortcutEdge = findMazeShortcutEdge;

/**
 * ショートカットの辺に取り外し壁を置き、ゴール側のスイッチで開く形にする。
 * 辺はグリッド上は開けた状態で壁を作り、取り外し壁で塞ぐ (Phase 1と同じ方法)。
 * スイッチはゴール側 (距離帯70%以上) に置くので、開くのは奥からだけ。
 */
function setupMazeShortcutGate(
  grid: MazeCell[][], cols: number, rows: number,
  edge: { r: number; c: number; dir: 'E' | 'S' },
  ledger: PlacementLedger, groupId: string, switchId: string,
): boolean {
  const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;
  const wallThick = typeof window.WALL_THICKNESS === 'number' ? window.WALL_THICKNESS : 0.5;
  const cx = edge.dir === 'E' ? cellToWorldX(edge.c) + cellConst / 2 : cellToWorldX(edge.c);
  const cz = edge.dir === 'S' ? cellToWorldZ(edge.r) + cellConst / 2 : cellToWorldZ(edge.r);
  const handle = edge.dir === 'E'
    ? addRemovableWallSegment(cx, cz, wallThick, cellConst)
    : addRemovableWallSegment(cx, cz, cellConst, wallThick);
  registerSwitchGate(handle, groupId, 1);
  const spot = ledger.pick('gimmick', { bandMin: 0.7, minSeparation: 1 });
  if (!spot) return false;
  spawnSwitchButton(cellToWorldX(spot.c), cellToWorldZ(spot.r), groupId, switchId, 0x8a5a3c);
  return true;
}
if (typeof window !== 'undefined') (window as any).setupMazeShortcutGate = setupMazeShortcutGate;

/** 指定座標(x,z)が壁コライダーと衝突しているか判定 */
/** 壁AABBへのめり込みの深さ。0以下なら当たっていない。箱の外では「半径−箱までの距離」、
 * 箱の中では「半径＋いちばん近い面までの距離」で、深いほど大きい。 */
function wallPenetrationDepth(w: any, x: number, z: number, radius: number): number {
  const cx = Math.max(w.minX, Math.min(x, w.maxX));
  const cz = Math.max(w.minZ, Math.min(z, w.maxZ));
  const dx = x - cx, dz = z - cz;
  const d2 = dx * dx + dz * dz;
  if (d2 > 0) return radius - Math.sqrt(d2);
  const face = Math.min(x - w.minX, w.maxX - x, z - w.minZ, w.maxZ - z);
  return radius + face;
}

function collidesWithWalls(x: number, z: number, radius: number, fromX?: number, fromZ?: number): boolean {
  for (const w of mazeWallColliders) {
    // 2026/12/16 軽量化: 半径ぶん広げた矩形の外にある壁は、めり込み深さが
    // 必ず0以下なので計算せず除く。矩形までの二乗距離でも除き、
    // wallPenetrationDepth の呼び出しと平方根は当たった壁だけにする。
    // 判定結果は従来と同一。
    if (x < w.minX - radius || x > w.maxX + radius || z < w.minZ - radius || z > w.maxZ + radius) continue;
    const cx = Math.max(w.minX, Math.min(x, w.maxX));
    const cz = Math.max(w.minZ, Math.min(z, w.maxZ));
    const dx = x - cx, dz = z - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 >= radius * radius) continue;
    const depth = d2 > 0 ? radius - Math.sqrt(d2)
      : radius + Math.min(x - w.minX, w.maxX - x, z - w.minZ, w.maxZ - z);
    if (depth <= 0) continue;
    // 2026/12/09 修正(詰み防止): すでに壁の中にいる(家の退出・ワープなどで入ってしまった)
    // ときは、めり込みが深くならない動きだけは許す。以前は内側から出る動きまで止めて、
    // 家を出た直後に柵の壁の中で一歩も動けなくなった(実機報告)。丸型障害物(checkCollision)
    // には前から同じ救済があり、壁側に無かった。
    if (typeof fromX === 'number' && typeof fromZ === 'number') {
      const fromDepth = wallPenetrationDepth(w, fromX, fromZ, radius);
      if (fromDepth > 0 && depth <= fromDepth + 1e-6) continue;
    }
    return true;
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
    // 2026/12/12 追加: 壁や既存の丸障害物との間に「細い隙間」(通行幅0以上0.5未満)を
    // 作る候補には当たり判定を付けない。隙間先のくぼみに入り込んで出られなくなる
    // ポケット防止(実プレイ検証で確定。詰まった柵角の通行幅は0.25だった)。
    // 通路中央の小物が作る0.5以上の両側通路は従来通り許可する。
    // 隙間が閉じている(通行幅<0)場合は従来通り下の到達確認で判定する。
    const makesSlit = mazeWallColliders.some((w) => {
      const dx = cand.x - Math.max(w.minX, Math.min(cand.x, w.maxX));
      const dz = cand.z - Math.max(w.minZ, Math.min(cand.z, w.maxZ));
      const passage = Math.hypot(dx, dz) - reach - WALL_R;
      return passage >= 0 && passage < 0.5;
    }) || obstacles.some((o) => {
      const passage = Math.hypot(cand.x - o.x, cand.z - o.z) - reach - (o.r + PLAYER_R);
      return passage >= 0 && passage < 0.5;
    });
    if (makesSlit) continue;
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
 * 迷路装飾を、通行可能性を確認してから当たり判定へ登録する。
 * setupMazeFloorから遅延実行し、各ステージが敵・宝箱・ボス門を配置し終えた後に評価する。
 * 2026/12/13 変更(宝箱と同じ系統の点検): 従来はステージ1〜13の探索中だけだったため、
 * ステージ14以降・イベント・無限の島・ボスの間の松明と飾りが通り抜けられた。
 * 到達可能性の確認機構(addSafePropObstacles)が詰みを守るため、全ステージ・
 * ボスの間でも同じ確認を通して登録する。
 * 2026/12/14 修正(ステージ9・10最終点検): 試練の祭壇(altar)だけ対象外で、
 * 祭壇の松明8本が通り抜けられていた。祭壇も同じ確認を通して登録する。
 */
function scheduleSafeStagePropObstacles(): void {
  const generation = mazeSceneGeneration;
  const stageNo = currentStageNo;
  const mapMode = currentMapMode;
  if (typeof stageNo !== 'number' || stageNo < 1) return;
  if (mapMode !== 'stage' && mapMode !== 'bossArena' && mapMode !== 'altar') return;
  setTimeout(() => {
    if (generation !== mazeSceneGeneration || currentStageNo !== stageNo || currentMapMode !== mapMode) return;
    const candidates: { x: number; z: number; r: number }[] = [];
    // 2026/12/11 修正(実機報告): 松明は torches 側に登録されるため、候補の走査に含める
    const torchList: any[] = (typeof torches !== 'undefined' && Array.isArray(torches)) ? torches : [];
    [...stageDecorations, ...torchList].filter((obj: any) => obj?.userData?.mazePropObstacleCandidate).forEach((obj: any) => {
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
    // 2026/12/14 追加(ステージ9・10最終点検): 回復の泉のそばに松明の判定が
    // 重なって泉へ近づけなくなることがないよう、泉も到達を守る地点に入れる。
    if (typeof healSpots !== 'undefined' && Array.isArray(healSpots)) {
      healSpots.forEach((spot: any) => { if (spot.mesh && !spot.gone) keyPoints.push({ x: spot.mesh.position.x, z: spot.mesh.position.z }); });
    }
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

/**
 * 2026/12/03 追加(db): この宝箱が「あほなミミック」か。ミミックの宝箱のうち、
 * ハッシュが 18 で割り切れるものだけがあほなミミックになる(ミミック全体の 1/3、
 * ふつうの宝箱全体では 1/18)。isMimicChestId と同じハッシュ・同じ範囲
 * (ステージ3〜11・ふつうの宝箱のみ)なので、あほなミミックは必ずミミックでもある。
 */
function isSillyMimicChestId(id: string | null, stageNo: number | null | undefined): boolean {
  if (!id || typeof stageNo !== 'number') return false;
  const first = (typeof MIMIC_FIRST_STAGE !== 'undefined') ? MIMIC_FIRST_STAGE : 3;
  const oneIn = (typeof SILLY_MIMIC_ONE_IN !== 'undefined') ? SILLY_MIMIC_ONE_IN : 18;
  if (stageNo < first || stageNo > 11) return false; // ステージ12は専用の偽宝箱を置いている
  if (!/-chest-\d+(-\d+)?$/.test(id)) return false;
  let h = 5381;
  for (let i = 0; i < id.length; i++) h = ((h * 33) ^ id.charCodeAt(i)) >>> 0;
  return h % oneIn === 0;
}

/**
 * 2026/12/06 追加(宝箱レア度): 宝箱のレア度を決める。配置側の呼び出しは従来どおり
 * (isGolden / isBossReward / id) で、レア度はここで一元的に導出する。
 *  ボス報酬 → ボスの金 / 金色指定 → 金 / 隠れた場所・奥の通常宝箱 → 銀 / その他 → ブロンズ。
 * 銀の対象: 奥の固定宝箱(-f2-fixed-chest)・村の家B・村の裏の隠し宝箱・夜の宝箱・
 * 秘密の宝箱(secret / memory)・紋章の隠し箱・ステージ12の部屋の宝箱・101の船長室。
 * 宝箱IDは変えないので、開封済みの宝箱が復活したり中身が変わったりはしない。
 */
function chestRarityForSpawn(isGolden: boolean, id: string | null, isBossReward: boolean): ChestRarity {
  if (isBossReward) return 'bossGold';
  if (isGolden) return 'gold';
  if (id) {
    if (/-f2-fixed-chest$/.test(id)) return 'silver';
    if (/-house-b$/.test(id)) return 'silver';
    if (/-back$/.test(id)) return 'silver';
    if (/^night-chest-/.test(id)) return 'silver';
    if (/secret|memory/.test(id)) return 'silver';
    if (id === 'stage9-crest-cache') return 'silver';
    if (id === 'stage12-room5-chest' || id === 'stage12-room6-chest') return 'silver';
    if (id === 'stage101-cabin-chest') return 'silver';
  }
  return 'bronze';
}
window.chestRarityForSpawn = chestRarityForSpawn;

/** レア度ごとの宝箱の色 (金具 trim / 木部 wood / マーカー / 発光)。buildChest の
 *  元色 (金具 0xd9a13c・木部 0x8a5a2a) を置き換える。宝石飾りはそのまま残す。 */
const CHEST_RARITY_COLORS: Record<ChestRarity, { trim: number; wood: number; marker: number; emissive: number; emissiveIntensity: number }> = {
  bronze:   { trim: 0xcd7f32, wood: 0x6e4520, marker: 0xffd9a0, emissive: 0x000000, emissiveIntensity: 0 },
  silver:   { trim: 0xdfe6f0, wood: 0x707a8a, marker: 0xe8f0ff, emissive: 0x2a3444, emissiveIntensity: 0.25 },
  gold:     { trim: 0xffd447, wood: 0xb87818, marker: 0xffe45e, emissive: 0x4a2600, emissiveIntensity: 0.35 },
  bossGold: { trim: 0xffd447, wood: 0xb87818, marker: 0xffb020, emissive: 0x4a2600, emissiveIntensity: 0.5 },
};

/**
 * 宝箱の当たり判定 (2026/12/13 追加・実機指示): 宝箱を通り抜けられない形にする。
 * 見た目は幅1.48×奥行き1.0。丸型障害物(obstacles)で半径0.62にすると、
 * 主人公の半径0.5と合わせて中心まで1.12までしか近づけない。
 * 開ける判定は中心距離1.4未満(main.ts)なので、正面・横どちらからでも
 * 開けられる距離に立てる。開けたらメッシュが消えるため判定も外す
 * (openChest)。飾り宝箱(ステージ1の空っぽ宝箱・101の船長の宝箱)は
 * 開けても残るので判定も残す。
 */
const CHEST_OBSTACLE_R = 0.62;
/**
 * 置物の判定半径を、壁や他の丸障害物との間に細い隙間(通行幅0以上0.5未満)が
 * できない大きさへ縮める (2026/12/13 追加)。隠し部屋の中央や家の隅の宝箱は
 * 壁に近く、そのままの半径だと隙間の先のくぼみに入り込んで出られなくなる
 * ポケットができる(test_flow_pockets / test_movement_invariant で確定)。
 * 縮めるのは隙間が0.5以上になる分だけで、開けられる距離は保たれる。
 */
function fitPropObstacleRadius(x: number, z: number, r: number, shrinkBelowZero: boolean = false): number {
  let fitted = r;
  const floor = shrinkBelowZero ? 0.15 : 0.25;
  const walls = (typeof mazeWallColliders !== 'undefined' && Array.isArray(mazeWallColliders)) ? mazeWallColliders : [];
  for (const w of walls) {
    const dx = x - Math.max(w.minX, Math.min(x, w.maxX));
    const dz = z - Math.max(w.minZ, Math.min(z, w.maxZ));
    const passage = Math.hypot(dx, dz) - (fitted + 0.5) - 0.4;
    if (passage < 0.5 && (shrinkBelowZero || passage >= 0)) fitted = Math.max(floor, fitted - (0.5 - passage));
  }
  const others = (typeof obstacles !== 'undefined' && Array.isArray(obstacles)) ? obstacles : [];
  for (const o of others) {
    const passage = Math.hypot(x - o.x, z - o.z) - (fitted + 0.5) - (o.r + 0.5);
    if (passage < 0.5 && (shrinkBelowZero || passage >= 0)) fitted = Math.max(floor, fitted - (0.5 - passage));
  }
  return fitted;
}
/**
 * 置物の判定半径 r で、壁・他の丸障害物との間の通行幅の一覧。
 * 通行幅0未満は、その方向の隙間を主人公が通れないことを表す。
 */
function propPassageWidths(x: number, z: number, r: number): number[] {
  const widths: number[] = [];
  const walls = (typeof mazeWallColliders !== 'undefined' && Array.isArray(mazeWallColliders)) ? mazeWallColliders : [];
  for (const w of walls) {
    const dx = x - Math.max(w.minX, Math.min(x, w.maxX));
    const dz = z - Math.max(w.minZ, Math.min(z, w.maxZ));
    widths.push(Math.hypot(dx, dz) - (r + 0.5) - 0.4);
  }
  const others = (typeof obstacles !== 'undefined' && Array.isArray(obstacles)) ? obstacles : [];
  for (const o of others) {
    widths.push(Math.hypot(x - o.x, z - o.z) - (r + 0.5) - (o.r + 0.5));
  }
  return widths;
}
/**
 * 回復の泉の当たり判定 (2026/12/13 実機指摘で修正)。
 * 細い通路の真ん中に泉があると、判定半径を最小まで縮めても両側の隙間が
 * 通れず、通路の先(ステージ12部屋6の隠し扉と金の宝箱)へ届かなくなった。
 * 泉は平たい水盤なので、縮めても両側が塞がる場所では判定を付けず、
 * 歩いて渡れる形にする。片側だけ壁に近い場所では縮めた判定を残す。
 */
function addHealSpotObstacle(x: number, z: number): any {
  const r = fitPropObstacleRadius(x, z, 0.55, true);
  const sealedSides = propPassageWidths(x, z, r).filter((w) => w < 0).length;
  if (sealedSides >= 2) return null;
  const obstacle = { x, z, r };
  if (typeof obstacles !== 'undefined' && Array.isArray(obstacles)) obstacles.push(obstacle);
  return obstacle;
}
function addChestObstacle(x: number, z: number): any {
  const obstacle = { x, z, r: fitPropObstacleRadius(x, z, CHEST_OBSTACLE_R) };
  if (typeof obstacles !== 'undefined' && Array.isArray(obstacles)) obstacles.push(obstacle);
  return obstacle;
}
if (typeof window !== 'undefined') (window as any).addChestObstacle = addChestObstacle;
function removeChestObstacle(chest: MazeChest): void {
  if (!chest || !chest.obstacle) return;
  if (typeof obstacles !== 'undefined' && Array.isArray(obstacles)) {
    const idx = obstacles.indexOf(chest.obstacle);
    if (idx >= 0) obstacles.splice(idx, 1);
  }
  chest.obstacle = undefined;
}

function spawnChest(x: number, z: number, isGolden: boolean = false, id: string | null = null, isBossReward: boolean = false, riseIn: boolean = false): boolean {
  // ボス報酬の金箱だけは従来IDがnullで、再訪時に再出現する余地があった。
  // ステージ番号を含む固定IDにして、通常の開封済み箱と同じ保存経路へ乗せる。
  if (isBossReward && !id) id = `stage${currentStageNo || 1}-boss-reward-chest`;
  const rarity = chestRarityForSpawn(isGolden, id, isBossReward);
  // 2026/12/06 変更(宝箱レア度): ボスの金の宝箱は再戦時にも出現する (初回=証のみ、
  // 再戦=装備1品)。開封済みでも出すので、開封記録による抑制はボス報酬には掛けない。
  // 初回かどうかは「このIDをまだ開けていない」で判定し、宝箱オブジェクトに持たせる。
  const isFirstClearReward = isBossReward && !(id && openedChestIds.has(id));
  // 2026/12/24修正(周P): 勝利処理が重なっても、同じIDの未開封箱を場面に
  // 二つ置かない。既にある箱が正規の報酬なので true を返し、呼び出し側の
  // 案内・帰還見張りはその箱に対して従来どおり働かせる。
  if (id && chests.some((c: any) => c.id === id && !c.opened)) return true;
  // 2026/11/10 修正: 開封済みで出さなかったときは false を返す。呼び出し側(ボス撃破処理)が
  // 「金の宝箱が出現した！」と案内して宝箱を開けるのを待ち続け、宝箱が無いのに島へ戻れなくなっていた。
  if (!isBossReward && id && openedChestIds.has(id)) return false;
  // ミミック化はブロンズだけ (銀・金・ボスの金は対象外)
  if (rarity === 'bronze' && isSillyMimicChestId(id, currentStageNo)) { spawnSillyMimicChest(x, z, id, riseIn); return true; }
  if (rarity === 'bronze' && isMimicChestId(id, currentStageNo)) { spawnMimicChest(x, z, id, riseIn); return true; }

  const mesh = (typeof window.buildChest === 'function') ? window.buildChest() : new THREE.Group();
  const colors = CHEST_RARITY_COLORS[rarity];
  mesh.traverse((child: any) => {
    if (!child.material?.color) return;
    const hex = child.material.color.getHex();
    if (hex === 0xd9a13c) child.material.color.setHex(colors.trim);
    else if (hex === 0x8a5a2a) child.material.color.setHex(colors.wood);
    else return;
    child.material.emissive?.setHex(colors.emissive);
    if (child.material.emissiveIntensity !== undefined) child.material.emissiveIntensity = colors.emissiveIntensity;
  });
  mesh.position.set(x, 0, z);
  if (window.scene) window.scene.add(mesh);
  const marker = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 8, 8),
    new THREE.MeshBasicMaterial({ color: colors.marker })
  );
  marker.position.y = 1.8;
  mesh.add(marker);
  mesh.rotation.y = (Math.random() - 0.5) * 0.4;
  chests.push({ mesh, opened: false, isGolden: rarity === 'gold' || rarity === 'bossGold', rarity, isFirstClearReward, id, isMimic: false, isBossReward, obstacle: addChestObstacle(x, z) });
  // 2026/12/16 修正(モーション点検ループ22): 場面の途中で現れる宝箱
  // (秘密・落とし穴のごほうび・紋章・記憶の扉・山掘り・炭掘り・試練報酬)が
  // 等倍で二値出現していた。riseIn のときだけ小さい姿からせり上げる
  // (判定・報酬・開封条件は従来どおり即時。初期配置の箱は従来どおり)。
  if (riseIn) beginChestSpawnRise(mesh);
  return true;
}

/**
 * 2026/12/09 追加(実機指摘): この場面に未開封のボス報酬宝箱が残っているか。
 * ボス撃破後の自動帰還とリタイア確認が、宝箱の取り逃しを防ぐために使う。
 */
function hasUnopenedBossRewardChest(): boolean {
  return chests.some((c: any) => c.isBossReward && !c.opened);
}
window.hasUnopenedBossRewardChest = hasUnopenedBossRewardChest;

function spawnMimicChest(x: number, z: number, id: string | null = null, riseIn: boolean = false): void {
  if (id && openedChestIds.has(id)) return;

  const mesh = (typeof window.buildChest === 'function') ? window.buildChest() : new THREE.Group();
  mesh.position.set(x, 0, z);
  mesh.rotation.y = (Math.random() - 0.5) * 0.4;
  if (window.scene) window.scene.add(mesh);
  const marker = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff5b75 }));
  marker.position.y = 1.8;
  mesh.add(marker);
  chests.push({ mesh, opened: false, isGolden: false, rarity: 'bronze', id, isMimic: true, isBossReward: false, obstacle: addChestObstacle(x, z) });
  if (riseIn) beginChestSpawnRise(mesh);
}

/**
 * 2026/12/03 追加(db): あほなミミックの宝箱。見た目は普通のミミックの宝箱と
 * まったく同じ(マーカーも同じピンク)にしておき、開けるまであほなミミックか
 * 分からないようにする。驚きがネタなので、見た目では区別できないのが仕様。
 */
function spawnSillyMimicChest(x: number, z: number, id: string | null = null, riseIn: boolean = false): void {
  if (id && openedChestIds.has(id)) return;

  const mesh = (typeof window.buildChest === 'function') ? window.buildChest() : new THREE.Group();
  mesh.position.set(x, 0, z);
  mesh.rotation.y = (Math.random() - 0.5) * 0.4;
  if (window.scene) window.scene.add(mesh);
  const marker = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff5b75 }));
  marker.position.y = 1.8;
  mesh.add(marker);
  chests.push({ mesh, opened: false, isGolden: false, rarity: 'bronze', id, isMimic: true, isSillyMimic: true, isBossReward: false, obstacle: addChestObstacle(x, z) });
  if (riseIn) beginChestSpawnRise(mesh);
}

/* ---------------------------------------------------------
   宝箱の報酬抽選 (2026/12/06 変更・宝箱レア度)
   「カテゴリを1つだけ引いて、1品だけ出す」方式 (一宝箱には一景品・例外なし)。
   ブロンズ: コイン / 消耗アイテム / 装備(★2まで)。
   銀: 回復薬寄りの消耗アイテム / コイン(多め) / 装備(★3まで)。
   金: 家具 / 装備(進行ティア) / 目玉 / コイン大。目玉プールが空の間は装備に合流する。
   ボスの金: 抽選なし。初回クリアは証だけ、再戦時は装備1品 (openChest 側で扱う)。

--------------------------------------------------------- */
type ChestLootCategory = 'coin' | 'item' | 'equip' | 'special' | 'furniture';

/** 金の宝箱の「目玉」プール (特技変更装備・船パーツ等の専用報酬の置き場所)。
 *  2026/12/06 (宝箱見直し Phase 4): 特技変更装備3品を投入した。
 *  2026/12/06 (船移動 Phase 4): 船パーツ7品も投入した (kind: 'shipPart'、
 *  定義と所持判定は ship-parts.ts 側。解禁ステージは定義の chestMinStage)。
 *  2026/12/08 変更: 店売りの基本船パーツ4品も投入した (全11品)。店は
 *  「買えば確実」、宝箱は「運」。未所持のみ出るため重複はない。
 *  2026/12/06 (装備拡充): 特技変更装備3品 (星5) と効果つき装備5品
 *  (kind: 'effectEquip'、定義は config.ts の EFFECT_EQUIP_DEFS) を投入した。
 *  実際に引けるかどうかは getAvailableChestSpecialEntries が
 *  「未所持・そのキャラ加入後のステージ以降」で絞る。 */
const CHEST_SPECIAL_POOL: Array<{ key: string; kind?: 'equip' | 'shipPart' | 'effectEquip' }> = [
  { key: 'bravePendant' },
  { key: 'bigGameHook' },
  { key: 'matchingRibbon' },
  { key: 'windBandana' },
  { key: 'danceHappi' },
  { key: 'hokuhokuHat' },
  { key: 'cheerMantle', kind: 'effectEquip' },
  { key: 'windSocks', kind: 'effectEquip' },
  { key: 'manpukuHat', kind: 'effectEquip' },
  { key: 'moistNecklace', kind: 'effectEquip' },
  { key: 'stickyApron', kind: 'effectEquip' },
];

/**
 * 2026/12/06 追加(宝箱見直し Phase 4): 今この宝箱から出してよい目玉プールの項目。
 * 条件: 定義がある / まだ持っていない (skillChangeKey で所持判定) /
 * ステージが定義の minStage (そのキャラ加入後のステージ) 以降。
 * イベントステージ (100番台) は消耗アイテムと同じく実効ステージ13として扱う。
 * 船パーツ (kind: 'shipPart') は ship-parts.ts の定義 (chestMinStage) と
 * 所持判定 (ownsShipPart) で同じ条件にそろえる。
 */
function getAvailableChestSpecialEntries(stageNo: number | null | undefined): Array<{ key: string; kind?: 'equip' | 'shipPart' | 'effectEquip' }> {
  if (!Array.isArray(CHEST_SPECIAL_POOL) || CHEST_SPECIAL_POOL.length === 0) return [];
  const stage = (typeof stageNo === 'number' && Number.isFinite(stageNo)) ? stageNo : 1;
  const effective = stage >= 100 ? 13 : Math.max(1, stage);
  const owned = new Set<string>();
  const ownedEffect = new Set<string>();
  if (typeof playerEquipInventory !== 'undefined' && Array.isArray(playerEquipInventory)) {
    playerEquipInventory.forEach(it => {
      if (it && typeof it.skillChangeKey === 'string') owned.add(it.skillChangeKey);
      if (it && typeof it.effectEquipKey === 'string') ownedEffect.add(it.effectEquipKey);
    });
  }
  return CHEST_SPECIAL_POOL.filter(entry => {
    if (entry.kind === 'shipPart') {
      // ship-parts.ts の API は window 経由。window が無い検証環境でも落ちないよう
      // グローバルオブジェクトを安全に引く (ブラウザでは window === globalThis)。
      const g: any = (typeof window !== 'undefined') ? window : globalThis;
      const partDef = (typeof g.getShipPartDef === 'function') ? g.getShipPartDef(entry.key) : null;
      if (!partDef || typeof partDef.chestMinStage !== 'number') return false;
      if (typeof g.ownsShipPart === 'function' && g.ownsShipPart(entry.key)) return false;
      return effective >= partDef.chestMinStage;
    }
    if (entry.kind === 'effectEquip') {
      // 2026/12/06 追加(装備拡充): 効果つき装備は EFFECT_EQUIP_DEFS の
      // minStage と effectEquipKey の所持判定で同じ条件にそろえる。
      const effectDef = (typeof getEffectEquipDef === 'function') ? getEffectEquipDef(entry.key) : null;
      if (!effectDef) return false;
      if (ownedEffect.has(effectDef.key)) return false;
      return effective >= effectDef.minStage;
    }
    const def = (typeof getSkillChangeEquipDef === 'function') ? getSkillChangeEquipDef(entry.key) : null;
    if (!def) return false;
    if (owned.has(def.key)) return false;
    return effective >= def.minStage;
  });
}
window.getAvailableChestSpecialEntries = getAvailableChestSpecialEntries;

/**
 * 2026/12/08 追加: 目玉プールから1品引く。
 * 出せる船パーツと装備系の両方があるときは、50%で船パーツ枠を引く
 * (船カスタマイズに触れる機会を増やすため。全品均等だと船パーツは
 * 解禁・所持状況で3割前後まで薄まる)。片方しか無ければそちらから引く。
 */
function pickChestSpecialEntry(
  available: Array<{ key: string; kind?: 'equip' | 'shipPart' | 'effectEquip' }>,
): { key: string; kind?: 'equip' | 'shipPart' | 'effectEquip' } | null {
  if (!Array.isArray(available) || available.length === 0) return null;
  const shipParts = available.filter(e => e.kind === 'shipPart');
  const others = available.filter(e => e.kind !== 'shipPart');
  const pool = shipParts.length && others.length
    ? (Math.random() < 0.5 ? shipParts : others)
    : (shipParts.length ? shipParts : others);
  return pool[Math.floor(Math.random() * pool.length)] ?? null;
}
window.pickChestSpecialEntry = pickChestSpecialEntry;

/** 宝箱から出る消耗アイテムの候補。minStage は村のどうぐやの解放段階
 *  (battle-commands.ts の POTION_TIERS / REVIVE_TIERS の unlockStage) に合わせる。 */
const CHEST_CONSUMABLE_POOL: Array<{ key: string; name: string; icon: string; minStage: number }> = [
  { key: 'potion',    name: 'きずぐすり',               icon: '🧪', minStage: 1 },
  { key: 'mpPotion',  name: 'MPのくすり',               icon: '💧', minStage: 1 },
  { key: 'revive',    name: 'ふっかつのくすり',         icon: '✨', minStage: 1 },
  { key: 'potionM',   name: 'いいきずぐすり',           icon: '🧪', minStage: 5 },
  { key: 'reviveM',   name: 'いいふっかつのくすり',     icon: '✨', minStage: 5 },
  { key: 'potionL',   name: 'すごいきずぐすり',         icon: '🧪', minStage: 12 },
  { key: 'reviveMax', name: 'せいなるふっかつのくすり', icon: '✨', minStage: 12 },
  { key: 'potionMax', name: 'まんたんぐすり',           icon: '🧪', minStage: 13 },
];

/** 宝箱のカテゴリを1つだけ抽選する。金の「目玉」は、出せる項目が無い間は装備に合流する。 */
function rollChestLootCategory(rarity: ChestRarity): ChestLootCategory {
  const w: any = (typeof window !== 'undefined') ? window : {};
  const weights: Record<string, number> = rarity === 'gold' || rarity === 'bossGold'
    ? w.GOLDEN_CHEST_LOOT_WEIGHTS || { furniture: 55, equip: 25, special: 15, coin: 5 }
    : rarity === 'silver'
      ? w.SILVER_CHEST_LOOT_WEIGHTS || { item: 45, coin: 35, equip: 20 }
      : w.CHEST_LOOT_WEIGHTS || { coin: 40, item: 35, equip: 25 };
  const keys = Object.keys(weights).filter(k => (weights[k] || 0) > 0);
  const total = keys.reduce((sum, k) => sum + (weights[k] || 0), 0);
  let r = Math.random() * total;
  let picked = keys[0] || 'coin';
  for (const k of keys) {
    r -= weights[k] || 0;
    if (r <= 0) { picked = k; break; }
  }
  if (picked === 'special') {
    // 2026/12/06 変更(宝箱見直し Phase 4): 目玉プールに出せる項目 (未所持・加入後ステージ)
    // があるときだけ 'special' を返す。全て所持済み・解禁前なら装備に合流する。
    const stageNo = (typeof currentStageNo !== 'undefined') ? currentStageNo : null;
    const available = (typeof getAvailableChestSpecialEntries === 'function')
      ? getAvailableChestSpecialEntries(stageNo) : [];
    if (available.length === 0) return 'equip';
    return 'special';
  }
  return picked as ChestLootCategory;
}
window.rollChestLootCategory = rollChestLootCategory;

/** そのステージで出してよい消耗アイテムを1つ抽選する (進行で上位ティアが混ざる)。
 *  銀の宝箱は回復薬寄り (きずぐすり系・ふっかつ系だけ。MPのくすりは出ない)。 */
function rollChestConsumable(stageNo: number | null | undefined, rarity: ChestRarity = 'bronze'): { key: string; name: string; icon: string } {
  const stage = (typeof stageNo === 'number' && Number.isFinite(stageNo)) ? stageNo : 1;
  const effective = stage >= 100 ? 13 : Math.max(1, stage);
  const basePool = rarity === 'silver'
    ? CHEST_CONSUMABLE_POOL.filter(it => /^(potion|revive)/.test(it.key))
    : CHEST_CONSUMABLE_POOL;
  const pool = basePool.filter(it => it.minStage <= effective);
  const list = pool.length ? pool : basePool.slice(0, 3);
  return list[Math.floor(Math.random() * list.length)] || list[0]!;
}
window.rollChestConsumable = rollChestConsumable;

/**
 * 2026/12/06 追加(宝箱レア度): 金の宝箱の家具抽選。家具の定義と所持数は
 * island-decoration.ts が持つので、抽選もそちら (rollChestFurnitureKey) に任せる。
 * 全18種が対象で、未所持の種類を優先して出す (集め切りやすくするため)。
 * 家具は複数所持できる (在庫カウント制) ので、重複しても無駄にはならない。
 * 付与できたら家具の定義を返す。できない環境では null (呼び出し側でコインに振り替える)。
 */
function grantChestFurniture(): { key: string; label: string; icon: string } | null {
  const g: any = (typeof window !== 'undefined') ? window : globalThis;
  if (typeof g.rollChestFurnitureKey !== 'function' || typeof g.grantDecorationItem !== 'function') return null;
  const key = g.rollChestFurnitureKey();
  if (!key || !g.grantDecorationItem(key)) return null;
  const def = (typeof g.getDecorationItemDef === 'function') ? g.getDecorationItemDef(key) : null;
  return { key, label: def && typeof def.label === 'string' ? def.label : key, icon: def && typeof def.icon === 'string' ? def.icon : '🪑' };
}
window.grantChestFurniture = grantChestFurniture;

/**
 * 2026/12/09 追加(迷宮再設計 Phase 1): 隠しの宝箱の固定家具を1つ渡す。
 * 抽選ではなく指定の家具を出す(深い隠しの目玉を確定させるため)。
 */
function grantSpecificFurniture(key: string): { key: string; label: string; icon: string } | null {
  const g: any = (typeof window !== 'undefined') ? window : globalThis;
  if (typeof g.grantDecorationItem !== 'function' || !g.grantDecorationItem(key)) return null;
  const def = (typeof g.getDecorationItemDef === 'function') ? g.getDecorationItemDef(key) : null;
  return { key, label: def && typeof def.label === 'string' ? def.label : key, icon: def && typeof def.icon === 'string' ? def.icon : '🪑' };
}
window.grantSpecificFurniture = grantSpecificFurniture;

/**
 * 2026/12/06 追加(宝箱レア度): その名前の装備を今持っているか (所持リスト＋装備中)。
 * 再戦ボス宝箱で「ボス固定ドロップを既に持っているか」の判定に使う。
 */
function ownsEquipNamed(name: string): boolean {
  if (!name) return false;
  // 2026/12/24 改名: ココナッツ大将軍の固定品は旧名で所持していても所持扱いにする
  // (報酬の二重取得を防ぐ。旧名の装備自体は取り上げない)。
  const EQUIP_NAME_ALIASES: Record<string, string[]> = {
    'ココナッツの兜': ['完熟メロンの兜'],
    '南国の王冠': ['完熟の王冠'],
  };
  const names = [name, ...(EQUIP_NAME_ALIASES[name] || [])];
  name = names.find(n => (typeof playerEquipInventory !== 'undefined' && Array.isArray(playerEquipInventory)
    && playerEquipInventory.some(it => it && it.name === n))) || name;
  if (typeof playerEquipInventory !== 'undefined' && Array.isArray(playerEquipInventory)
    && playerEquipInventory.some(it => it && it.name === name)) return true;
  const g: any = (typeof window !== 'undefined') ? window : globalThis;
  const fighters: any[] = (typeof g.getPlayerFighters === 'function') ? g.getPlayerFighters() : (Array.isArray(g.party) ? g.party : []);
  return fighters.some(f => f && f.equips && ['頭', '服', '足'].some(part => f.equips[part] && names.includes(f.equips[part].name)));
}
window.ownsEquipNamed = ownsEquipNamed;

/**
 * 2026/12/09 追加(星5の希少化): ボス再戦宝箱の星5抽選。
 * 確率の定数 BOSS_REMATCH_STAR5_CHANCE は config.ts に1か所だけ置く
 * (金の宝箱のレア度ティアと並べて調整できるようにするため)。
 * 星5は「本当にレア」にする方針 (2026/12/09 ユーザー決定) で、天井保証は付けず
 * 低確率の抽選だけにする。根拠は config.ts の定数コメントと
 * test/test_boss_rematch_star5.js の監査固定を参照。
 */

/**
 * 2026/12/09 追加(星5の希少化): そのボスの「ホームステージ」を引く。
 * STAGE_BOSS_TYPE_IDX の逆引き (ステージ11のおにぎりロードは専用idx 40)。
 * 星5抽選プールの解禁判定 (そのボスのステージ以降でだけ出る) に使う。
 * 引けない場合は null (呼び出し側は解禁済みとして扱う)。
 */
function bossHomeStageForStar5(bossName: string): number | null {
  if (typeof STAGE_BOSS_TYPE_IDX === 'undefined' || typeof ENEMY_TYPES === 'undefined') return null;
  let home: number | null = null;
  for (const key of Object.keys(STAGE_BOSS_TYPE_IDX)) {
    const idx = STAGE_BOSS_TYPE_IDX[Number(key)];
    const t = (typeof idx === 'number') ? ENEMY_TYPES[idx] : null;
    if (t && t.name === bossName) {
      const st = Number(key);
      if (home == null || st < home) home = st;
    }
  }
  const t11 = ENEMY_TYPES[40];
  if (t11 && t11.name === bossName) home = 11;
  const t11new = ENEMY_TYPES[95];
  if (t11new && t11new.name === bossName) home = 11;
  // 2026/12/19: 中ボスの旧ボスは元のステージをホームとして扱う
  // (星5プールの解禁がステージ1から開いてしまわないように)
  for (const [stage, idx] of Object.entries({ 2: 9, 5: 17, 6: 23, 7: 29, 8: 35, 11: 40, 15: 48, 16: 51 })) { // 旧ボスのホーム対応。海の精霊idx17は出現停止だが星5解禁ステージ(5)は変えない
    const t = ENEMY_TYPES[idx];
    if (t && t.name === bossName) { const st = Number(stage); if (home == null || st < home) home = st; }
  }
  return home;
}
window.bossHomeStageForStar5 = bossHomeStageForStar5;

/**
 * 2026/12/09 追加(星5の希少化): ボス再戦の星5抽選プール。
 * 「まだ持っていない名前つき星5」だけを集める (所持済みを除くため重複は出ない)。
 * 対象は BOSS_STAR5_DROP_TABLE の各ボスの星5 (効果品を所持済みのボスは
 * 振り替え先の素の星5) と、特技変更装備の星5 3品 (かぜのバンダナ等。
 * 金の宝箱の目玉プールだけでは集まり切らないため再戦側にも入れる)。
 * 解禁条件は金の宝箱の目玉と同じ考え方で、実効ステージ (イベント=13) が
 * そのボスのホームステージ / 定義の minStage 以降のものだけを出す。
 * 効果品の定義レア度が星5でない2品 (はげましのマント・はやてのくつした) は
 * 星5プールに入れない (入手は試練・目玉プール。所持後は振り替え先の素の星5が入る)。
 */
function getBossRematchStar5Pool(chest: MazeChest): BossFixedDropSpec[] {
  const stage = (typeof currentStageNo === 'number' && Number.isFinite(currentStageNo)) ? currentStageNo : 1;
  const effective = stage >= 100 ? 13 : Math.max(1, stage);
  const pool: BossFixedDropSpec[] = [];
  const seenStar5Names = new Set<string>();
  for (const bossName of Object.keys(BOSS_STAR5_DROP_TABLE)) {
    const home = bossHomeStageForStar5(bossName);
    const homeEff = home == null ? 1 : (home >= 100 ? 13 : home);
    if (homeEff > effective) continue;
    const spec = resolveBossStar5SpecForBoss(bossName);
    if (!spec || ownsEquipNamed(spec.name) || seenStar5Names.has(spec.name)) continue;
    seenStar5Names.add(spec.name);
    if (spec.effectEquipKey) {
      const def = (typeof getEffectEquipDef === 'function') ? getEffectEquipDef(spec.effectEquipKey) : null;
      if (def && def.rarity !== 5) continue;
    }
    pool.push(spec);
  }
  const g: any = (typeof window !== 'undefined') ? window : globalThis;
  const skillDefs: any[] = Array.isArray(g.SKILL_CHANGE_EQUIP_DEFS) ? g.SKILL_CHANGE_EQUIP_DEFS : [];
  for (const def of skillDefs) {
    if (!def || def.rarity !== 5 || typeof def.name !== 'string') continue;
    if (effective < (typeof def.minStage === 'number' ? def.minStage : 1)) continue;
    if (ownsEquipNamed(def.name)) continue;
    pool.push({ name: def.name, part: def.part, rarity: 5, skillChangeKey: def.key });
  }
  return pool;
}
window.getBossRematchStar5Pool = getBossRematchStar5Pool;

/**
 * 2026/12/09 追加(星5の希少化): ボス再戦の星5抽選を1回引く。
 * 確率 BOSS_REMATCH_STAR5_CHANCE で当たり、プールから1品を返す (景品は1品だけ)。
 * 外れ・プールが空 (全種所持済み等) のときは null で、呼び出し側は
 * 従来の固定ドロップ→ランダムへ進む。天井保証は付けない。
 */
function rollBossRematchStar5(chest: MazeChest): BossFixedDropSpec | null {
  const chance = (typeof BOSS_REMATCH_STAR5_CHANCE === 'number') ? BOSS_REMATCH_STAR5_CHANCE : 0;
  if (!(chance > 0)) return null;
  if (Math.random() >= chance) return null;
  const pool = getBossRematchStar5Pool(chest);
  if (!pool.length) return null;
  const spec = pool[Math.floor(Math.random() * pool.length)];
  return spec ? { ...spec, fromStar5Lottery: true } : null;
}
window.rollBossRematchStar5 = rollBossRematchStar5;

/**
 * 2026/12/06 追加(宝箱レア度): 再戦ボス宝箱の装備1品の解決。
 * 2026/12/09 変更(星5の希少化): 装備1品の枠の中で、まず確率
 * BOSS_REMATCH_STAR5_CHANCE の星5抽選を引く (当たれば未所持の星5プールから1品)。
 * 外れたら従来の優先順位: 再戦表 (BOSS_REMATCH_DROP_TABLE・受け口)
 * → ボス固定ドロップ (未所持なら) → null (ランダム抽選にフォールバック)。
 * 試練 (EX) の特技変更装備・船パーツの優先は従来どおり getBossFixedDropSpec /
 * getBossShipPartDrop 側で扱うため、ここは通常ボスの再戦だけを見る
 * (試練の報酬箱は確定優先のまま変えない)。
 */
function resolveBossRematchEquipSpec(chest: MazeChest): BossFixedDropSpec | null {
  const g: any = (typeof window !== 'undefined') ? window : globalThis;
  const bossName = resolveBossNameForRewardChest(chest);
  if (!bossName) return null;
  const star5 = rollBossRematchStar5(chest);
  if (star5) return star5;
  const rematchTable = g.BOSS_REMATCH_DROP_TABLE;
  if (rematchTable && typeof rematchTable === 'object' && rematchTable[bossName]) {
    const spec = rematchTable[bossName] as BossFixedDropSpec;
    if (spec && typeof spec.name === 'string' && !ownsEquipNamed(spec.name)) return spec;
  }
  const fixed = BOSS_FIXED_DROP_TABLE[bossName];
  if (fixed && !ownsEquipNamed(fixed.name)) return fixed;
  return null;
}
window.resolveBossRematchEquipSpec = resolveBossRematchEquipSpec;

/** 消耗アイテムを所持品(consumables)に1つ足す。足せたら true */
function grantChestConsumable(key: string): boolean {
  if (typeof consumables === 'undefined' || !consumables) return false;
  const c = consumables as unknown as Record<string, number>;
  if (typeof c[key] !== 'number') return false;
  c[key] += 1;
  // 2026/12/11 追加(獲得台帳): 宝箱のどうぐを入場中の獲得として記録する
  if (typeof window !== 'undefined' && typeof (window as any).recordStageRunItem === 'function') {
    const def = CHEST_CONSUMABLE_POOL.find(it => it.key === key);
    (window as any).recordStageRunItem(`consumable:${key}`, def ? def.name : key, 1, def ? def.icon : '🎒');
  }
  return true;
}

interface ChestLootEntry {
  type: 'coin' | 'equip' | 'story' | 'decoration' | 'item';
  icon: string;
  name: string;
  badgeClass: string;
  stars?: string;
  statTag?: string;
  subText?: string;
}

/**
 * 宝箱・戦利品・クリア結果モーダルの出し入れ (2026/12/16 追加・
 * モーション点検ループ44)。入りはCSSアニメーション(0.18〜0.3秒)で
 * 寄せ済みだったが、閉じる側は暗幕ごと display 切替で二値消失して
 * いた。屋台・引き上げ(loop43)と同じ0.18秒の不透明度遷移で畳む。
 * 閉じた確定(コールバック・報酬・次の画面)は従来どおり即時で、
 * 畳む待ちは縦持ち・タブ非表示では消費しない。開き直しは世代番号で
 * 旧い畳み待ちを無効化し、畳んだあとは不透明度を素へ戻す
 * (他所が display だけ切り替えても透明なまま出ない)。
 */
function fieldModalReducedMotion(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
function showFieldModalFade(modal: HTMLElement): void {
  modal.dataset.fieldModalFadeGen = String(Number(modal.dataset.fieldModalFadeGen || 0) + 1);
  modal.style.display = 'flex';
  modal.style.pointerEvents = 'auto';
  modal.style.opacity = '1';
}
function hideFieldModalFade(modal: HTMLElement | null): void {
  if (!modal || modal.style.display === 'none') return;
  const gen = Number(modal.dataset.fieldModalFadeGen || 0) + 1;
  modal.dataset.fieldModalFadeGen = String(gen);
  modal.style.opacity = '0';
  modal.style.pointerEvents = 'none';
  const fold = () => {
    if (Number(modal.dataset.fieldModalFadeGen || 0) !== gen) return;
    modal.style.display = 'none';
    modal.style.opacity = '';
    modal.style.pointerEvents = '';
  };
  if (fieldModalReducedMotion()) { fold(); return; }
  const schedule = (window as any).scheduleHeldTimeout as
    ((fn: () => void, waitMs: number) => { cancel: () => void }) | undefined;
  if (typeof schedule === 'function') schedule(fold, 180);
  else setTimeout(fold, 180);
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

  showFieldModalFade(modal);
  if (typeof window.SFX !== 'undefined' && typeof window.SFX.coin === 'function') {
    window.SFX.coin();
  }

  let closed = false;
  const handleClose = () => {
    if (closed) return;
    closed = true;
    hideFieldModalFade(modal);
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

let goldenChestFxTimer: { cancel: () => void } | null = null;

/**
 * 2026/12/24修正(周L終了後状態): 宝箱演出は報酬会話中は進めるが、
 * メニュー・確認・ステージ選択の裏では進めない。周Iで会話と一緒に
 * メニュー中も進むようになり、開封直後にメニューを開くと金箱の
 * ショーケース・発表バナー・報酬会話が裏で終わり切り、閉じたときには
 * 宝箱ごと消えていた。判定・報酬・演出長は不変。
 */
function chestPresentationHeldByMenuOnly(): boolean {
  if (typeof isFieldMenuOpen === 'function' && isFieldMenuOpen()) return true;
  if (typeof stageSelectOpen !== 'undefined' && stageSelectOpen) return true;
  return false;
}
function chestPresentationHeldByMenu(): boolean {
  if (chestPresentationHeldByMenuOnly()) return true;
  // 2026/12/26修正(周BY): 開封直後に敵と接触して戦闘が始まると、報酬付与・
  // ミミック出現・金箱発表が戦闘の裏で進んでいた。ミミックは出現と同時に
  // 開封記録が保存されるため、その戦闘で全滅・リタイアすると「記録だけ残り
  // ミミック未戦闘」で永久に消えた。戦闘中は待ち時間を消費せず、戦闘終了後に
  // 付与・出現する(場面が変わっていれば従来どおり付与は確定・ミミックは未記録)。
  if (typeof window !== 'undefined' && (window as any).battleState) return true;
  return false;
}
if (typeof window !== 'undefined') (window as any).chestPresentationHeldByMenu = chestPresentationHeldByMenu;

/**
 * 2026/12/26修正(周DA): 宝箱まわりの世代。開封の付与タイマーはメニュー・
 * 確認・設定モーダルの裏で保留されるため、開封直後に「島にもどる」→
 * 島メニュー→設定と進むと、付与が未発火のままセーブ競合控え復元・
 * ファイル読み込みに到達できる。置き換えで世代を進め、置き換え前の
 * 報酬付与・開封記録・ミミック出現・逃走コイン・会話閉じ処理を
 * 置き換え後の冒険へ持ち込まない(未付与の宝箱は置き換え後の記録で
 * 開け直せる)。抽選率・報酬・開封条件は不変。
 */
let chestStateGeneration = 0;

/**
 * 縦持ち中は待ち時間を消費しない setTimeout 代替(2026/12/16 追加・
 * モーション点検ループ13・横展開)。宝箱の報酬付与・ミミック出現・
 * あほなミミックの逃走・金箱バナーの消去が、縦持ちの裏で実時間だけで
 * 進んでいた。待ち時間そのものは従来どおりで、残り時間を保持する。
 * 2026/12/16 追加(モーション点検ループ15): holdWhile を渡すと、縦持ちに
 * 加えてその条件(メニュー・会話中など)の間も待ち時間を消費しない。
 */
function schedulePortraitHeldTimeout(fn: () => void, waitMs: number, holdWhile?: () => boolean): { cancel: () => void } {
  let remainingMs = waitMs;
  let lastAt = performance.now();
  let timer = 0;
  let cancelled = false;
  const tick = () => {
    if (cancelled) return;
    const nowAt = performance.now();
    // 2026/12/16 修正(モーション点検ループ28): 共通の保留タイマー
    // (scheduleHeldTimeout)はタブ非表示でも保留するのに、こちらは
    // 縦持ちだけで、タブを切り替えている間に宝箱報酬・ミミック出現・
    // 金箱バナー消去の待ちが実時間で消費されていた。非表示中も保留する
    // (待ち時間そのものは不変)。
    const held = !!(window as any).portraitOrientationBlocked
      || (typeof document !== 'undefined' && document.hidden)
      || (typeof holdWhile === 'function' && holdWhile());
    if (!held) remainingMs -= nowAt - lastAt;
    lastAt = nowAt;
    if (remainingMs <= 0) { fn(); return; }
    timer = window.setTimeout(tick, Math.min(remainingMs, 100));
  };
  timer = window.setTimeout(tick, Math.min(remainingMs, 100));
  return { cancel: () => { cancelled = true; window.clearTimeout(timer); } };
}
/**
 * 2026/12/03 追加: 金の宝箱だけの特別演出。中身のアイコンを画面中央に大きくポップさせる。
 * iconHtml があればそれ(SVGアイコン)を優先し、無ければ icon(絵文字)を大きく出す。
 * どちらも無い中身でも、コインのSVGアイコン+名前で「金の宝箱らしい」見せ方に落ちる。
 * 操作は止めない(要素側が pointer-events: none)。
 * 2026/12/07 変更(実機報告「ここも被ってますね。どちらか一つに絞った方がいい」):
 * 発表はこのバナー1つに絞る。名前の帯(旧 #golden-chest-fx-name)はバナーの大きな文字と
 * 重複するので廃止し、宝箱の上の名前ラベルはバナーが出るタイミングで消す。
 * 発表中は body.gold-chest-presenting でパーティパネル等の常時UIを薄くし、
 * 会話(「宝箱をあけた！」等)は story.ts のガードで発表が終わるまで待たせる。
 */
let goldenChestFxDismiss: (() => void) | null = null;
function showGoldenChestFx(icon: string, name: string, iconHtml: string = ''): void {
  const fx = document.getElementById('golden-chest-fx');
  const iconEl = document.getElementById('golden-chest-fx-icon');
  const bannerEl = document.getElementById('golden-chest-fx-banner');
  if (!fx || !iconEl) return;
  if (iconHtml) iconEl.innerHTML = iconHtml;
  else if (icon) iconEl.textContent = icon;
  else iconEl.innerHTML = '<span class="icon-coin"></span>';
  // 2026/12/06 追加: 電波人間の動画を手本に、下部へ「○○を手に入れた！」を大きく発表する
  if (bannerEl) bannerEl.textContent = `${name || 'おたから'} を手に入れた！`;
  fx.classList.remove('show');
  void fx.offsetWidth; // 連続で開けたときにアニメーションを頭から再生し直す
  fx.classList.add('show');
  // 発表中は常時UI(パーティパネル等)を薄くしてバナーと重ねない
  if (document.body) document.body.classList.add('gold-chest-presenting');
  // 宝箱の上の名前ラベルは、バナーが名前を発表するので同時に読ませず消す
  if (typeof fadeChestShowcaseLabel === 'function') fadeChestShowcaseLabel();
  if (goldenChestFxTimer) { goldenChestFxTimer.cancel(); goldenChestFxTimer = null; }
  if (goldenChestFxDismiss) window.removeEventListener('pointerdown', goldenChestFxDismiss);
  const endPresentation = () => {
    fx.classList.remove('show');
    if (document.body) document.body.classList.remove('gold-chest-presenting');
  };
  // 2026/12/26修正(周DA): 発表時点の世代を控え、セーブ置き換え後の
  // タップ・消去タイマーで置き換え後の新しい発表を消さない。
  const fxGeneration = (typeof chestStateGeneration === 'number') ? chestStateGeneration : -1;
  // タップで演出を早送り(スキップ)できるようにする。既定の動作は止めない
  const dismiss = () => {
    if (typeof chestStateGeneration === 'number' && fxGeneration !== chestStateGeneration) return;
    endPresentation();
    if (goldenChestFxTimer) { goldenChestFxTimer.cancel(); goldenChestFxTimer = null; }
    window.removeEventListener('pointerdown', dismiss);
    if (goldenChestFxDismiss === dismiss) goldenChestFxDismiss = null;
    dismissGoldenChestShowcase();
  };
  goldenChestFxDismiss = dismiss;
  window.addEventListener('pointerdown', dismiss);
  // 周BY: バナーの消去だけは戦闘中も進める(保留すると発表バナーが戦闘画面に残る)
  goldenChestFxTimer = schedulePortraitHeldTimeout(() => {
    if (typeof chestStateGeneration === 'number' && fxGeneration !== chestStateGeneration) return;
    endPresentation();
    window.removeEventListener('pointerdown', dismiss);
    if (goldenChestFxDismiss === dismiss) goldenChestFxDismiss = null;
  }, 1750, typeof chestPresentationHeldByMenuOnly === 'function' ? chestPresentationHeldByMenuOnly : undefined);
}
if (typeof window !== 'undefined') window.showGoldenChestFx = showGoldenChestFx;

/**
 * 2026/12/26修正(周DA): セーブ置き換え(競合控え復元・ファイル読み込み・
 * 引き継ぎ取り込み)で宝箱まわりを畳む。世代を進めて未発火の付与・
 * ミミック出現・逃走・会話閉じ処理を無効化し、金箱バナー・ショーケース・
 * ポップアップ・開封アニメを片付け、開封喜びモーションは向き・姿勢・
 * 高さ・待機へ戻してから畳む(腕を上げたまま・ミキサー停止のまま残さない)。
 * 開封済み記録そのものは loadGame が置き換え後の冒険のもので置き換える。
 */
function resetChestStateForSaveRestore(): void {
  chestStateGeneration++;
  if (goldenChestFxTimer) { goldenChestFxTimer.cancel(); goldenChestFxTimer = null; }
  if (goldenChestFxDismiss) {
    window.removeEventListener('pointerdown', goldenChestFxDismiss);
    goldenChestFxDismiss = null;
  }
  const fx = document.getElementById('golden-chest-fx');
  if (fx) fx.classList.remove('show');
  if (document.body) document.body.classList.remove('gold-chest-presenting');
  if (typeof dismissGoldenChestShowcase === 'function') dismissGoldenChestShowcase(true);
  const lootModal = document.getElementById('chest-loot-modal');
  if (lootModal) lootModal.style.display = 'none';
  if (typeof clearChestAnimations === 'function') clearChestAnimations();
  const player = (window as any).player;
  const anim = player && player.userData ? player.userData.chestOpenAnim : null;
  if (player && anim) {
    const u = player.userData;
    if (u.armR) { u.armR.rotation.x = anim.baseArmX; u.armR.rotation.z = anim.baseArmZ; }
    if (anim.joy) {
      if (u.armL) { u.armL.rotation.x = anim.baseArmLX; u.armL.rotation.z = anim.baseArmLZ; }
      if (u.legL) u.legL.rotation.x = anim.baseLegLX || 0;
      if (u.legR) u.legR.rotation.x = anim.baseLegRX || 0;
      if (u.headGroup) u.headGroup.rotation.x = anim.baseHeadX || 0;
      if (player.position) player.position.y = anim.basePosY || 0;
      u.blockyMixerPaused = anim.prevBlockyMixerPaused;
    }
    if (player.rotation) player.rotation.y = anim.baseY;
    if (anim.rewardMesh && anim.rewardMesh.parent) anim.rewardMesh.parent.remove(anim.rewardMesh);
    delete u.chestOpenAnim;
  }
}
if (typeof window !== 'undefined') (window as any).resetChestStateForSaveRestore = resetChestStateForSaveRestore;

/* ---------------------------------------------------------
   金の宝箱の3Dショーケース (2026/12/06 追加)
   電波人間の動画を手本に、開封した宝箱の上で「お宝が光の柱とともに
   せり上がる」一幕を3Dで出す。演出専用で、報酬の抽選・付与には触れない。
   約2.4秒で自動的に消え、タップ (showGoldenChestFx の dismiss) でも消える。
--------------------------------------------------------- */
interface GoldenChestShowcaseState {
  group: any; gem: any; light: any; pillar: any;
  ring: any; sparkles: any;
  sparkleData: Array<{ angle: number; radius: number; speed: number; yOff: number; phase: number }>;
  lidHinge: any; chestMesh: any; chestGeneration: number;
  // dt積算の経過(ms)。-1は未開始。独自RAF+実時間だと戦闘・メニュー・
  // 縦持ちの間も演出が終わってしまうため、メインループで進める。
  elapsedMs: number; fadeElapsedMs: number;
  labelSprite: any; labelFadeElapsedMs: number;
}
let goldenChestShowcase: GoldenChestShowcaseState | null = null;

function cleanupGoldenChestShowcase(sc: GoldenChestShowcaseState): void {
  if (goldenChestShowcase === sc) goldenChestShowcase = null;
  const scene: any = (window as any).scene;
  if (scene && sc.group) scene.remove(sc.group);
  // 演出中は開いた宝箱を見せ続け、片付けのときに宝箱ごと消す
  // (シーンが切り替わっていたら旧シーンの宝箱には触らない)
  if (scene && sc.chestMesh && (typeof mazeSceneGeneration !== 'number' || sc.chestGeneration === mazeSceneGeneration)) {
    scene.remove(sc.chestMesh);
  }
  if (sc.group && typeof sc.group.traverse === 'function') {
    sc.group.traverse((obj: any) => {
      if (obj.geometry && typeof obj.geometry.dispose === 'function') obj.geometry.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : (obj.material ? [obj.material] : []);
      mats.forEach((m: any) => {
        if (m.map && typeof m.map.dispose === 'function') m.map.dispose();
        if (typeof m.dispose === 'function') m.dispose();
      });
    });
  }
}

/** 演出を早送りで消す (タップ時)。immediate=true なら即座に片付ける */
function dismissGoldenChestShowcase(immediate: boolean = false): void {
  const sc = goldenChestShowcase;
  if (!sc) return;
  if (immediate) { cleanupGoldenChestShowcase(sc); return; }
  if (sc.fadeElapsedMs < 0) sc.fadeElapsedMs = 0;
}
if (typeof window !== 'undefined') window.dismissGoldenChestShowcase = dismissGoldenChestShowcase;

/**
 * 2026/12/07 追加(実機報告): 発表バナーが名前を出すので、宝箱の上の名前ラベルは
 * バナーと同時に読ませず消す。ラベル自体は演出の一部として残し、バナー表示の
 * タイミング (showGoldenChestFx) で短くフェードアウトさせる。
 */
function fadeChestShowcaseLabel(): void {
  const sc = goldenChestShowcase;
  if (!sc || !sc.labelSprite || sc.labelFadeElapsedMs >= 0) return;
  sc.labelFadeElapsedMs = 0;
}
if (typeof window !== 'undefined') window.fadeChestShowcaseLabel = fadeChestShowcaseLabel;

/**
 * 金宝箱ショーケースの浮遊 (2026/12/16 修正・モーション点検ループ48)。
 * せり上がり (easeOutBack・終端速度0) の直後に sin の浮遊が最大速度
 * (宝石0.273/秒・輪0.167/秒) で始まり、速度が跳んでいた。振幅に
 * 包絡を掛けて静止から寄せる (周期・最大振幅・演出長2400ms・報酬は
 * 不変。包絡は宝石330ms・輪300msで等倍になり、山の位置も従来どおり)。
 */
function goldenChestFloatBob(floatT: number): number {
  if (!(floatT > 0)) return 0;
  const e = Math.min(1, floatT / 330);
  const env = e * e * (3 - 2 * e);
  return Math.sin(floatT / 330) * 0.09 * env;
}
if (typeof window !== 'undefined') (window as any).goldenChestFloatBob = goldenChestFloatBob;
function goldenChestRingPulse(floatT: number): number {
  if (!(floatT > 0)) return 0;
  const e = Math.min(1, floatT / 300);
  const env = e * e * (3 - 2 * e);
  return Math.sin(floatT / 300) * 0.05 * env;
}
if (typeof window !== 'undefined') (window as any).goldenChestRingPulse = goldenChestRingPulse;

/**
 * ショーケースをdt積算で進める (2026/12/16 修正・モーション点検ループ12)。
 * 2026/12/24修正(周I): 会話中も宝箱の蓋・主人公の喜びと同じく進める
 * (金箱だけ蓋とお宝が凍結し、会話後に残りが再生されていた)。
 * 2026/12/24修正(周L): メニュー・確認・ステージ選択の裏では進めない
 * (main.ts の停止分岐が chestPresentationHeldByMenu で止める)。
 * 戦闘・縦持ちの間は従来どおり止まる。報酬・抽選・開封条件は不変。
 */
function updateGoldenChestShowcase(dt: number): void {
  const sc = goldenChestShowcase;
  if (!sc) return;
  if (typeof mazeSceneGeneration === 'number' && sc.chestGeneration !== mazeSceneGeneration) { cleanupGoldenChestShowcase(sc); return; }
  const stepMs = Math.max(0, Math.min(dt || 0, 0.1)) * 1000;
  sc.elapsedMs += stepMs;
  if (sc.fadeElapsedMs >= 0) sc.fadeElapsedMs += stepMs;
  if (sc.labelFadeElapsedMs >= 0) sc.labelFadeElapsedMs += stepMs;
  const DURATION = 2400;
  const LID_MS = 520;
  const RISE_START = 240;
  const RISE_MS = 1000;
  const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
  // loop41: 線形フェード(入り220ms/消え180・350ms/ラベル200ms)と
  // 宝石・粒子・柱の線形寄せは両端で速度が跳んでいた。包絡を掛ける
  // (演出長・終端の濃さ/大きさ・報酬は不変)
  const smooth01 = (v: number) => { const c = clamp01(v); return c * c * (3 - 2 * c); };
  const easeOutBack = (t: number) => { const c = 1.35; const u = t - 1; return 1 + (c + 1) * u * u * u + c * u * u; };
  const elapsed = sc.elapsedMs;
  // 1) 蓋が開く (少し行き過ぎてから収まる)
  if (sc.lidHinge) {
    const lidT = clamp01(elapsed / LID_MS);
    sc.lidHinge.rotation.x = -2.02 * easeOutBack(lidT);
  }
  // 2) お宝が宝箱の中からせり上がり、宝箱の上に浮かぶ
  const riseT = clamp01((elapsed - RISE_START) / RISE_MS);
  const rise = easeOutBack(riseT);
  const floatT = Math.max(0, elapsed - (RISE_START + RISE_MS));
  const bob = goldenChestFloatBob(floatT);
  sc.gem.visible = elapsed >= RISE_START;
  sc.gem.position.y = 0.78 + rise * 1.24 + bob;
  // 2026/12/16 修正(モーション点検ループ17): RISE_START で scale 0.35 の
  // 宝石が二値出現していた。せり上がりの最初の1/3で 0 から膨らませる
  // (せり上がり時間・最終の大きさ・報酬は不変)。
  sc.gem.scale.setScalar(Math.max(0.01,
    (0.35 + 0.65 * smooth01(riseT * 1.6)) * smooth01(riseT * 3)));
  sc.gem.rotation.y = elapsed * 0.0028;
  sc.gem.rotation.x = Math.sin(elapsed / 520) * 0.12;
  sc.light.position.y = sc.gem.position.y;
  const fadeIn = smooth01(elapsed / 220);
  let fadeOut = 1;
  if (sc.fadeElapsedMs >= 0) fadeOut = 1 - smooth01(sc.fadeElapsedMs / 180);
  else if (elapsed > DURATION - 350) fadeOut = 1 - smooth01((elapsed - (DURATION - 350)) / 350);
  const k = fadeIn * fadeOut;
  const riseK = smooth01(riseT);
  sc.pillar.material.opacity = 0.36 * k * (0.35 + 0.65 * riseK);
  const pillarScale = 0.55 + 0.45 * riseK;
  sc.pillar.scale.set(pillarScale, 1, pillarScale);
  sc.ring.material.opacity = 0.5 * k * (1 - riseK * 0.45);
  const ringScale = 0.75 + riseK * 0.75 + goldenChestRingPulse(floatT);
  sc.ring.scale.set(ringScale, ringScale, 1);
  sc.light.intensity = 2.0 * k;
  sc.gem.material.opacity = k;
  if (sc.labelSprite) {
    // バナーが出たら名前ラベルは短く消す (名前はバナーの大きな文字で読ませる)
    const labelFade = sc.labelFadeElapsedMs >= 0 ? 1 - smooth01(sc.labelFadeElapsedMs / 200) : 1;
    sc.labelSprite.material.opacity = k * labelFade;
    sc.labelSprite.visible = labelFade > 0;
  }
  sc.gem.traverse((obj: any) => {
    if (obj.isSprite && obj !== sc.labelSprite) obj.material.opacity = 0.9 * k;
  });
  // 3) キラキラ粒子がお宝の周りを漂う
  if (sc.sparkles && sc.sparkleData) {
    const pos = sc.sparkles.geometry.attributes.position;
    sc.sparkleData.forEach((s, i) => {
      const a = s.angle + (elapsed / 1000) * s.speed;
      pos.setXYZ(i, Math.cos(a) * s.radius, sc.gem.position.y + s.yOff + Math.sin(elapsed / 300 + s.phase) * 0.06, Math.sin(a) * s.radius);
    });
    pos.needsUpdate = true;
    sc.sparkles.material.opacity = 0.95 * k * smooth01(riseT * 2);
    sc.sparkles.visible = elapsed >= RISE_START;
  }
  if ((sc.fadeElapsedMs >= 0 && fadeOut <= 0) || elapsed >= DURATION) cleanupGoldenChestShowcase(sc);
}
if (typeof window !== 'undefined') (window as any).updateGoldenChestShowcase = updateGoldenChestShowcase;

function playGoldenChestShowcase(chest: any): void {
  if (typeof THREE === 'undefined') return;
  const scene: any = (window as any).scene;
  if (!scene || !chest || !chest.mesh) return;
  dismissGoldenChestShowcase(true);
  const group = new THREE.Group();
  group.position.copy(chest.mesh.position);
  // 蓋はショーケース側で開ける (triggerChestOpenAnimation 側の蓋アニメと二重にしない)
  const lidHinge = chest.mesh.userData ? chest.mesh.userData.lidHinge : null;
  if (lidHinge) {
    chest.mesh.userData.goldenShowcaseOwnsLid = true;
    lidHinge.rotation.x = 0;
  }
  // 宝箱の目印マーカーはお宝と重なるので演出中は隠す
  if (typeof chest.mesh.traverse === 'function') {
    chest.mesh.traverse((obj: any) => {
      if (obj && obj.isMesh && obj.position && obj.position.y > 1.5 && obj.material && obj.material.color
        && typeof obj.material.color.getHex === 'function' && obj.material.color.getHex() === 0xffe45e) obj.visible = false;
    });
  }
  // 光の柱
  const pillar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.72, 3.2, 14, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xffd76a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
  );
  pillar.position.y = 1.6;
  group.add(pillar);
  // 宝箱の口で光る輪
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.3, 0.56, 28),
    new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.9;
  group.add(ring);
  // せり上がるお宝 (蓋が開くまでは宝箱の中に隠れている)
  const gem = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.3, 0),
    new THREE.MeshStandardMaterial({ color: 0xffd447, emissive: 0xff9a1f, emissiveIntensity: 1.3, flatShading: true, transparent: true, opacity: 0 })
  );
  gem.position.y = 0.78;
  gem.visible = false;
  group.add(gem);
  // 後光 (放射グラデーションのスプライト)
  try {
    const gc = document.createElement('canvas');
    gc.width = 128; gc.height = 128;
    const gctx = gc.getContext('2d');
    if (gctx && typeof gctx.createRadialGradient === 'function') {
      const grad = gctx.createRadialGradient(64, 64, 4, 64, 64, 64);
      grad.addColorStop(0, 'rgba(255,236,170,0.95)');
      grad.addColorStop(0.45, 'rgba(255,205,90,0.45)');
      grad.addColorStop(1, 'rgba(255,205,90,0)');
      gctx.fillStyle = grad;
      gctx.fillRect(0, 0, 128, 128);
      const glowTex = new THREE.CanvasTexture(gc);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
      glow.scale.set(2.1, 2.1, 1);
      gem.add(glow);
    }
  } catch (e) { /* 後光が作れなくても演出本体は続ける */ }
  // キラキラ粒子 (お宝の周りを漂う)
  const sparkleData: Array<{ angle: number; radius: number; speed: number; yOff: number; phase: number }> = [];
  const sparklePositions = new Float32Array(22 * 3);
  for (let i = 0; i < 22; i++) {
    sparkleData.push({
      angle: (i / 22) * Math.PI * 2 + (i % 5) * 0.37,
      radius: 0.34 + (i % 7) * 0.07,
      speed: 0.7 + (i % 4) * 0.22,
      yOff: -0.3 + (i % 6) * 0.14,
      phase: i * 1.37,
    });
  }
  const sparkleGeo = new THREE.BufferGeometry();
  sparkleGeo.setAttribute('position', new THREE.BufferAttribute(sparklePositions, 3));
  const sparkles = new THREE.Points(sparkleGeo, new THREE.PointsMaterial({
    color: 0xffe9a8, size: 0.12, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
  }));
  sparkles.frustumCulled = false;
  group.add(sparkles);
  const light = new THREE.PointLight(0xffc860, 0, 9, 2);
  light.position.y = 1.1;
  group.add(light);
  scene.add(group);
  const sc: GoldenChestShowcaseState = {
    group, gem, light, pillar, ring, sparkles, sparkleData, lidHinge,
    chestMesh: chest.mesh,
    chestGeneration: (typeof mazeSceneGeneration === 'number' ? mazeSceneGeneration : -1),
    elapsedMs: 0, fadeElapsedMs: -1, labelSprite: null, labelFadeElapsedMs: -1,
  };
  goldenChestShowcase = sc;
  updateGoldenChestShowcase(0); // 初期姿勢を置く(進行はメインループのdt積算)
}
if (typeof window !== 'undefined') window.playGoldenChestShowcase = playGoldenChestShowcase;

/**
 * ショーケースのお宝に「中身の名前」ラベルを付ける (setChestRewardShowcase と同じ描き方)。
 * 中身が確定するタイミング (抽選後) に openChest から呼ばれる。
 */
function attachChestShowcaseLabel(_icon: string, name: string): void {
  const sc = goldenChestShowcase;
  if (!sc || !name || typeof THREE === 'undefined') return;
  try {
    if (sc.labelSprite) {
      // 2026/12/16 修正(モーション点検ループ30): 差し替え前のラベルは
      // 外すだけでテクスチャ・素材が破棄されずに残っていた。
      if (sc.labelSprite.parent) sc.labelSprite.parent.remove(sc.labelSprite);
      if (sc.labelSprite.material) {
        if (sc.labelSprite.material.map) sc.labelSprite.material.map.dispose();
        sc.labelSprite.material.dispose();
      }
      sc.labelSprite = null;
    }
    const canvas = document.createElement('canvas');
    canvas.width = 320; canvas.height = 88;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = 'rgba(43,28,8,0.88)';
    ctx.beginPath();
    if (typeof (ctx as any).roundRect === 'function') (ctx as any).roundRect(6, 10, 308, 66, 18);
    else ctx.rect(6, 10, 308, 66);
    ctx.fill();
    ctx.strokeStyle = '#ffd447';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = '#fff6d8';
    ctx.font = 'bold 30px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(name, 160, 45, 292);
    const tex = new THREE.CanvasTexture(canvas);
    // ループ34: 付けた直後の1フレームだけ不透明度1で二値出現していた。
    // 初期は0にし、更新側が包絡(k×ラベル消え)で濃さを決める。
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false }));
    label.position.set(0, 0.52, 0);
    label.scale.set(1.45, 0.4, 1);
    sc.gem.add(label);
    sc.labelSprite = label;
  } catch (e) { /* ラベルが付けられなくても演出本体は続ける */ }
}
if (typeof window !== 'undefined') window.attachChestShowcaseLabel = attachChestShowcaseLabel;

/* ---------------------------------------------------------
   ボス報酬箱の固定ドロップ表 (2026/12/06 追加・宝箱見直し Phase 3)
   2026/12/06 変更(宝箱レア度): ボスの金の宝箱は初回クリア=証だけ、
   再戦時=装備1品。再戦の装備は、まずこの表の固定品 (未所持なら) を出し、
   持っていればランダム抽選にフォールバックする (resolveBossRematchEquipSpec)。
   試練(EX)の箱は従来どおり特技変更装備→船パーツ→固定品の優先。
   補正値は createFixedEquipItem が getEquipStat の部位スケールから出す。
   表に無いボス (将来追加分) はランダム抽選にフォールバックする。
--------------------------------------------------------- */
interface BossFixedDropSpec { name: string; part: EquipPartKey; rarity: Rarity; specialEffect?: string; skillChangeKey?: string; effectEquipKey?: string; fromStar5Lottery?: boolean }
// 2026/12/09 変更(装備レア度の段階分け): 固定品のレア度もステージ帯に合わせた
// (ステージ1-2=☆2 / 3-9=☆3 / 10以降=☆4 / 固定☆5の4品は不変)。
// 所持済みの固定品は入手時のレア度のまま (取り上げない)。
const BOSS_FIXED_DROP_TABLE: Record<string, BossFixedDropSpec> = {
  'バースデーケーキ王':       { name: '王のろうそく冠',       part: '頭', rarity: 2 },
  '羊羹将軍':                 { name: '将軍の陣羽織',         part: '服', rarity: 2 },
  'ココナッツ大将軍':         { name: 'ココナッツの兜',       part: '頭', rarity: 3 },
  'ケガ二マン':               { name: '再生のほうたい',       part: '服', rarity: 3 },
  '海の精霊':                 { name: '潮騒の首飾り',         part: '頭', rarity: 3 },
  'うに大王':                 { name: 'ウニの王冠',           part: '頭', rarity: 3 },
  '溶岩ステーキ王':           { name: '溶岩の鉄板ブーツ',     part: '足', rarity: 3 },
  '大あくびフランスパン将軍': { name: '大あくびの軍帽',       part: '頭', rarity: 3 },
  'カニロード':               { name: 'ロードのハサミ飾り',   part: '頭', rarity: 3 },
  'おにぎりロード':           { name: '海苔のマント',         part: '服', rarity: 5 },
  'マロンライダー':           { name: 'ライダーベルト',       part: '服', rarity: 4 },
  'ダークモンブラン':         { name: '黒フリルのドレス',     part: '服', rarity: 5 },
  'キーンとひめ':             { name: '冷気のティアラ',       part: '頭', rarity: 4 },
  '高野豆腐将軍':             { name: '高野の陣笠',           part: '頭', rarity: 4 },
  '龍のひげ飴の精':           { name: 'ひげ飴の首飾り',       part: '頭', rarity: 5, specialEffect: 'nutritionEcho' },
  'のこりび菌王':             { name: 'のこりびの王冠',       part: '頭', rarity: 5 },
  'カビカビ船長':             { name: '船長の三角帽',         part: '頭', rarity: 4 },
  'たな卸し大佐':             { name: '大佐の軍靴',           part: '足', rarity: 4 },
  'ねむたげフランスパン元帥': { name: '元帥の肩章',           part: '服', rarity: 4 },
  '冷凍庫の番人':             { name: '番人の防寒ブーツ',     part: '足', rarity: 4 },
  'あおカニ大王':             { name: 'あら煮の王冠ヒレ',   part: '頭', rarity: 4 },
  // 2026/12/19: ライブラリ素材ボスは旧ボスと同じ固定品(報酬を変えない)
  'ジンジャーブレッド将軍':   { name: '将軍の陣羽織',         part: '服', rarity: 2 },
  'ぷかぷかいか':                 { name: '潮騒の首飾り',         part: '頭', rarity: 3 },
  'クラーケン大王':           { name: 'ウニの王冠',           part: '頭', rarity: 3 },
  'ブリトーファイター':         { name: '溶岩の鉄板ブーツ',     part: '足', rarity: 3 },
  'まるパンファイター':         { name: '大あくびの軍帽',       part: '頭', rarity: 3 },
  'バーガーファイター':       { name: '海苔のマント',         part: '服', rarity: 5 },
  'パンプキンナイト':         { name: '高野の陣笠',           part: '頭', rarity: 4 },
  'わたあめおばけ':           { name: 'ひげ飴の首飾り',       part: '頭', rarity: 5, specialEffect: 'nutritionEcho' },
};
window.BOSS_FIXED_DROP_TABLE = BOSS_FIXED_DROP_TABLE;

/** ボス報酬の宝箱から、そのステージのボス名を引く。
 *  試練 (EX) の宝箱は id (stage10-ex{N}-boss-reward-chest) から土台ステージを引く。
 *  ステージ11のボス (おにぎりロード) は STAGE_BOSS_TYPE_IDX に無い特別管理なので直接指定する。 */
function resolveBossNameForRewardChest(chest: MazeChest): string | null {
  let stageNo: number | null = null;
  const exMatch = /^stage10-ex(\d+)-boss-reward-chest$/.exec(chest.id || '');
  if (exMatch) {
    const ex = (typeof EX_STAGES !== 'undefined') ? EX_STAGES[parseInt(exMatch[1]!, 10)] : null;
    if (ex) stageNo = ex.baseStage;
  } else {
    // loop17: 開封遅延中に場面が変わっても、宝箱IDのステージで解決する
    const idMatch = /^stage(\d+)-/.exec(chest.id || '');
    if (idMatch) stageNo = parseInt(idMatch[1]!, 10);
    else if (typeof currentStageNo === 'number') stageNo = currentStageNo;
  }
  if (stageNo == null) return null;
  const bossIdx = stageNo === 11 ? 95
    : ((typeof STAGE_BOSS_TYPE_IDX !== 'undefined') ? STAGE_BOSS_TYPE_IDX[stageNo] : undefined);
  if (typeof bossIdx !== 'number') return null;
  const bossType = (typeof ENEMY_TYPES !== 'undefined') ? ENEMY_TYPES[bossIdx] : null;
  return bossType && typeof bossType.name === 'string' ? bossType.name : null;
}

/**
 * 2026/12/06 追加(宝箱見直し Phase 4): 試練 (EX) のボス報酬箱だけの特技変更装備ドロップ。
 * EX の宝箱は土台ボスと同じ固定品が二重に出る作りだったため、縁のあるボスの
 * EX 箱では「まだ持っていない特技変更装備」を優先して出す (持っていれば通常の固定品)。
 * 通常ステージのボス報酬箱は Phase 3 の固定表どおりで変えない。
 * キーは EX_STAGES の baseStage: 1=バースデーケーキ王 (主人公のペンダント) /
 * 5=海の精霊 (タケオの釣り針)。桜餅のリボンは EX 対象ボスが無いため目玉プールのみ。
 */
const EX_SKILL_CHANGE_DROP_BY_BASE_STAGE: Record<number, string> = {
  1: 'bravePendant',
  5: 'bigGameHook',
};

/** ボス報酬の宝箱の固定ドロップ。表に無い・解決できない場合は null (ランダムにフォールバック) */
function getBossFixedDropSpec(chest: MazeChest): BossFixedDropSpec | null {
  const bossName = resolveBossNameForRewardChest(chest);
  if (!bossName) return null;
  // 2026/12/06 追加(Phase 4): 試練の報酬箱は、未所持なら特技変更装備を優先する
  const exMatch = /^stage10-ex(\d+)-boss-reward-chest$/.exec(chest.id || '');
  if (exMatch) {
    const ex = (typeof EX_STAGES !== 'undefined') ? EX_STAGES[parseInt(exMatch[1]!, 10)] : null;
    const skillKey = ex ? EX_SKILL_CHANGE_DROP_BY_BASE_STAGE[ex.baseStage] : undefined;
    if (skillKey) {
      const def = (typeof getSkillChangeEquipDef === 'function') ? getSkillChangeEquipDef(skillKey) : null;
      const alreadyOwned = def && typeof playerEquipInventory !== 'undefined' && Array.isArray(playerEquipInventory)
        && playerEquipInventory.some(it => it && it.skillChangeKey === def.key);
      if (def && !alreadyOwned) {
        return { name: def.name, part: def.part, rarity: def.rarity, skillChangeKey: def.key };
      }
    }
    // 2026/12/06 追加(装備拡充): 試練の報酬箱は、未所持なら効果つき装備も優先する
    // (特技変更装備の次。船パーツは getBossShipPartDrop がさらに後で判定する)
    const effectKey = (ex && typeof EX_EFFECT_DROP_BY_BASE_STAGE !== 'undefined') ? EX_EFFECT_DROP_BY_BASE_STAGE[ex.baseStage] : undefined;
    if (effectKey) {
      const effectDef = (typeof getEffectEquipDef === 'function') ? getEffectEquipDef(effectKey) : null;
      const effectOwned = effectDef && typeof playerEquipInventory !== 'undefined' && Array.isArray(playerEquipInventory)
        && playerEquipInventory.some(it => it && it.effectEquipKey === effectDef.key);
      if (effectDef && !effectOwned) {
        return { name: effectDef.name, part: effectDef.part, rarity: effectDef.rarity, effectEquipKey: effectDef.key };
      }
    }
  }
  // 2026/12/08 修正(夜間監査): 固定ドロップを所持判定なしに返していたため、
  // EX再戦のたびに同じ固定品が出続けていた。所持済みならランダムへ落とす。
  const fixed = BOSS_FIXED_DROP_TABLE[bossName];
  return (fixed && !ownsEquipNamed(fixed.name)) ? fixed : null;
}
window.getBossFixedDropSpec = getBossFixedDropSpec;
window.resolveBossNameForRewardChest = resolveBossNameForRewardChest;

/* ---------------------------------------------------------
   ボス再戦の星5ドロップ表 (2026/12/06 追加・装備拡充)
   星5装備は店に置かず、宝箱側で出す方針 (2026/12/06 ユーザー決定)。
   2026/12/09 変更(星5の希少化): 再戦宝箱からは確定では出さず、
   確率 BOSS_REMATCH_STAR5_CHANCE の抽選で「未所持の星5プール」から1品が出る
   (getBossRematchStar5Pool / rollBossRematchStar5)。この表はボス→星5装備の
   対応と、プールへの解禁ステージ (そのボスのホームステージ) を定義する。
   全20ボスに星5を1品ずつ用意し、どの星5も入手可能にする。
   効果つき装備 (effectEquipKey) を割り当てた5ボスは、その効果品を既に
   持っている場合に同部位の素の星5 (plainName) へ振り替える
   (効果品は1品だけ意味があるため。振り替え先も星5なので格は落ちない)。
   初回固定品が既に星5の4ボス (おにぎりロード・ダークモンブラン・
   龍のひげ飴の精・のこりび菌王) は、再戦品を別アイテムにしてある。
--------------------------------------------------------- */
interface BossStar5DropSpec extends BossFixedDropSpec {
  /** 効果品を所持済みのときに出す素の星5の名前 (effectEquipKey がある場合のみ) */
  plainName?: string;
}
const BOSS_STAR5_DROP_TABLE: Record<string, BossStar5DropSpec> = {
  'バースデーケーキ王':       { name: '金色のろうそく冠',   part: '頭', rarity: 5 },
  '羊羹将軍':                 { name: '金箔の陣羽織',       part: '服', rarity: 5 },
  'ココナッツ大将軍':         { name: '南国の王冠',         part: '頭', rarity: 5 },
  'ケガ二マン':               { name: '再生のマント',       part: '服', rarity: 5 },
  '海の精霊':                 { name: 'うるおいの首飾り',   part: '頭', rarity: 5, effectEquipKey: 'moistNecklace', plainName: '潮騒のティアラ' },
  'うに大王':                 { name: 'ウニの黄金冠',       part: '頭', rarity: 5 },
  '溶岩ステーキ王':           { name: '溶岩の王冠',         part: '頭', rarity: 5 },
  '大あくびフランスパン将軍': { name: '大あくびの王冠',     part: '頭', rarity: 5 },
  'カニロード':               { name: 'ねばねばエプロン',   part: '服', rarity: 5, effectEquipKey: 'stickyApron', plainName: 'カニの甲羅マント' },
  'おにぎりロード':           { name: 'まんぷくの帽子',     part: '頭', rarity: 5, effectEquipKey: 'manpukuHat', plainName: 'おにぎりの冠' },
  'マロンライダー':           { name: 'マロンのライダースーツ', part: '服', rarity: 5 },
  'ダークモンブラン':         { name: 'はげましのマント',   part: '服', rarity: 5, effectEquipKey: 'cheerMantle', plainName: '黒フリルのケープ' },
  'キーンとひめ':             { name: '氷結のティアラ',     part: '頭', rarity: 5 },
  '高野豆腐将軍':             { name: '高野の黄金笠',       part: '頭', rarity: 5 },
  '龍のひげ飴の精':           { name: 'はやてのくつした',   part: '足', rarity: 5, effectEquipKey: 'windSocks', plainName: '龍のくつ' },
  'のこりび菌王':             { name: 'のこりびのマント',   part: '服', rarity: 5 },
  'カビカビ船長':             { name: '船長の黄金帽',       part: '頭', rarity: 5 },
  'たな卸し大佐':             { name: '大佐の黄金の長靴',   part: '足', rarity: 5 },
  'ねむたげフランスパン元帥': { name: '元帥の黄金肩章',     part: '服', rarity: 5 },
  '冷凍庫の番人':             { name: '番人の氷結マント',   part: '服', rarity: 5 },
  'あおカニ大王':             { name: 'あら煮の黄金ヒレ',   part: '頭', rarity: 5 },
  // 2026/12/19: ライブラリ素材ボスは旧ボスと同じ星5品(プールは名前で重複除去)
  'ジンジャーブレッド将軍':   { name: '金箔の陣羽織',       part: '服', rarity: 5 },
  'ぷかぷかいか':                 { name: 'うるおいの首飾り',   part: '頭', rarity: 5, effectEquipKey: 'moistNecklace', plainName: '潮騒のティアラ' },
  'クラーケン大王':           { name: 'ウニの黄金冠',       part: '頭', rarity: 5 },
  'ブリトーファイター':         { name: '溶岩の王冠',         part: '頭', rarity: 5 },
  'まるパンファイター':         { name: '大あくびの王冠',     part: '頭', rarity: 5 },
  'バーガーファイター':       { name: 'まんぷくの帽子',     part: '頭', rarity: 5, effectEquipKey: 'manpukuHat', plainName: 'おにぎりの冠' },
  'パンプキンナイト':         { name: '高野の黄金笠',       part: '頭', rarity: 5 },
  'わたあめおばけ':           { name: 'はやてのくつした',   part: '足', rarity: 5, effectEquipKey: 'windSocks', plainName: '龍のくつ' },
};
window.BOSS_STAR5_DROP_TABLE = BOSS_STAR5_DROP_TABLE;

/**
 * 2026/12/06 追加(装備拡充): そのボスの星5表の現在の1品を引く。
 * 効果つき装備の割り当てがあるボスは、その効果品を既に持っていれば
 * 同部位の素の星5に振り替える (所持判定は所持リストの effectEquipKey と
 * 装備中の名前の両方を見る)。表に無い場合は null。
 * 2026/12/09 変更(星5の希少化): 再戦の星5抽選プール (getBossRematchStar5Pool) が
 * 全ボス分を引くため、宝箱経由の getBossStar5DropSpec から切り出した。
 */
function resolveBossStar5SpecForBoss(bossName: string): BossFixedDropSpec | null {
  const spec = BOSS_STAR5_DROP_TABLE[bossName];
  if (!spec) return null;
  if (spec.effectEquipKey) {
    const owned = (typeof playerEquipInventory !== 'undefined' && Array.isArray(playerEquipInventory)
      && playerEquipInventory.some(it => it && it.effectEquipKey === spec.effectEquipKey))
      || ownsEquipNamed(spec.name);
    if (owned) {
      return { name: spec.plainName || spec.name, part: spec.part, rarity: 5 };
    }
    return { name: spec.name, part: spec.part, rarity: 5, effectEquipKey: spec.effectEquipKey };
  }
  return { name: spec.name, part: spec.part, rarity: 5 };
}
window.resolveBossStar5SpecForBoss = resolveBossStar5SpecForBoss;

/**
 * 2026/12/06 追加(装備拡充): ボス再戦宝箱の中身 (星5装備) を引く。
 * 通常・試練 (土台解決)・ステージ11のいずれも resolveBossNameForRewardChest で
 * 統一される。表に無い・解決できない場合は null。
 */
function getBossStar5DropSpec(chest: MazeChest): BossFixedDropSpec | null {
  const bossName = resolveBossNameForRewardChest(chest);
  if (!bossName) return null;
  return resolveBossStar5SpecForBoss(bossName);
}
window.getBossStar5DropSpec = getBossStar5DropSpec;

/**
 * 2026/12/06 追加(装備拡充): 試練 (EX) のボス報酬箱だけの効果つき装備ドロップ。
 * EX_SKILL_CHANGE_DROP_BY_BASE_STAGE と同じ「予約枠」の考え方で、縁のあるボスの
 * EX 箱では未所持の効果つき装備を出す。優先順位は 特技変更装備 → 効果つき装備 →
 * 船パーツ → 通常の固定ドロップ。キーは EX_STAGES の baseStage:
 * 3=ココナッツ大将軍 (はげましのマント) / 6=うに大王 (はやてのくつした) /
 * 8=大あくびフランスパン将軍 (まんぷくの帽子)。
 * うるおいの首飾り・ねばねばエプロンは EX 対象ボスが無いため、目玉プールと
 * ボス再戦宝箱 (海の精霊・カニロード) が入手経路になる。
 */
const EX_EFFECT_DROP_BY_BASE_STAGE: Record<number, string> = {
  3: 'cheerMantle',
  6: 'windSocks',
  8: 'manpukuHat',
};

/**
 * 2026/12/06 追加(船移動 Phase 4): 試練 (EX) のボス報酬箱だけの船パーツドロップ。
 * EX_SKILL_CHANGE_DROP_BY_BASE_STAGE と同じ「予約枠」の考え方で、土台ボスに
 * 縁のある船パーツを出す。優先順位は 特技変更装備 (未所持ならそちらが先) →
 * 船パーツ (未所持なら) → 通常の固定ドロップ。通常ステージのボス報酬箱は
 * Phase 3 の固定表どおりで変えない。
 * 海の精霊 (土台5) = 精霊の帆。タケオの釣り針を持っていれば次に帆が出る。
 */
const EX_SHIP_PART_DROP_BY_BASE_STAGE: Record<number, string> = {
  5: 'sail_spirit',
};

/** ボス報酬の宝箱 (試練のみ) から出す船パーツのキー。対象外・所持済みは null */
function getBossShipPartDrop(chest: MazeChest): string | null {
  const exMatch = /^stage10-ex(\d+)-boss-reward-chest$/.exec(chest.id || '');
  if (!exMatch) return null;
  const ex = (typeof EX_STAGES !== 'undefined') ? EX_STAGES[parseInt(exMatch[1]!, 10)] : null;
  if (!ex) return null;
  const partKey = EX_SHIP_PART_DROP_BY_BASE_STAGE[ex.baseStage];
  if (!partKey) return null;
  // 特技変更装備が未所持なら、そちらを優先する (getBossFixedDropSpec の既存仕様)
  const skillKey = EX_SKILL_CHANGE_DROP_BY_BASE_STAGE[ex.baseStage];
  if (skillKey) {
    const sdef = (typeof getSkillChangeEquipDef === 'function') ? getSkillChangeEquipDef(skillKey) : null;
    const skillOwned = sdef && typeof playerEquipInventory !== 'undefined' && Array.isArray(playerEquipInventory)
      && playerEquipInventory.some(it => it && it.skillChangeKey === sdef.key);
    if (sdef && !skillOwned) return null;
  }
  // 2026/12/06 追加(装備拡充): 効果つき装備が未所持なら、そちらも優先する
  const effectKey = (typeof EX_EFFECT_DROP_BY_BASE_STAGE !== 'undefined') ? EX_EFFECT_DROP_BY_BASE_STAGE[ex.baseStage] : undefined;
  if (effectKey) {
    const edef = (typeof getEffectEquipDef === 'function') ? getEffectEquipDef(effectKey) : null;
    const effectOwned = edef && typeof playerEquipInventory !== 'undefined' && Array.isArray(playerEquipInventory)
      && playerEquipInventory.some(it => it && it.effectEquipKey === edef.key);
    if (edef && !effectOwned) return null;
  }
  const g: any = (typeof window !== 'undefined') ? window : globalThis;
  if (typeof g.getShipPartDef !== 'function' || !g.getShipPartDef(partKey)) return null;
  if (typeof g.ownsShipPart === 'function' && g.ownsShipPart(partKey)) return null;
  return partKey;
}
window.getBossShipPartDrop = getBossShipPartDrop;

function openChest(chest: MazeChest): void {
  if (chest.opened) return;
  chest.opened = true;
  // 2026/12/13 追加: 開けたら宝箱のメッシュが消える(ミミックは姿が変わる)ため、
  // 当たり判定もここで外す。見えない壁を残さない。
  removeChestObstacle(chest);
  const chestGeneration = mazeSceneGeneration;
  // 2026/12/26修正(周BY): 付与は演出待ちの後なので、その間に場面が変わると
  // 抽選・証が遷移先のステージ基準になっていた(証は別ステージのもの/取得済みで
  // 装備に振り替わり永久に取れなくなる)。開けた時点のステージで固定する。
  const chestStageNo = (typeof currentStageNo === 'number') ? currentStageNo : null;
  // 2026/12/26修正(周DA): 開封時点の世代。付与・出現の待ちの間にセーブが
  // 置き換わったら、置き換え後の冒険へ報酬・記録・ミミックを持ち込まない。
  const chestStateGen = chestStateGeneration;
  if (chest.isMimic) {
    // 2026/12/25修正(周AW): 開封記録を出現(420ms後)より先に保存していたため、
    // その間に離脱・再読み込みすると「開封済み・ミミック未出現」で永久に消えた。
    // 通常宝箱と同じく、記録は出現と同一のコールバック内で付ける。
    const recordMimicOpened = () => {
      if (chest.id) {
        openedChestIds.add(chest.id);
        if (typeof window.saveGame === 'function') window.saveGame(false);
      }
    };
    if (chest.isSillyMimic) {
      // 2026/12/03 追加(db): あほなミミックは戦わない。開けた瞬間に逃げ出す。
      // (会話モーダルだと読んでいる間に逃げられてしまうので、セリフはトーストで出す)
      if (typeof window.SFX !== 'undefined' && typeof window.SFX.chest === 'function') window.SFX.chest();
      if (typeof window.showToast === 'function') window.showToast('あ、バレた！ あほなミミックだ！ 逃げる前に 弁当につめよう！', { duration: 4000 });
      if (typeof window.playChestOpenAnimation === 'function') window.playChestOpenAnimation(chest, false);
      if (typeof window.triggerChestOpenAnimation === 'function') window.triggerChestOpenAnimation(chest);
      schedulePortraitHeldTimeout(() => {
        if (chestStateGen !== chestStateGeneration) return;
        if (mazeSceneGeneration !== chestGeneration || currentMapMode !== 'stage') return;
        recordMimicOpened();
        if (window.scene) window.scene.remove(chest.mesh);
        if (typeof window.spawnSillyMimic === 'function') window.spawnSillyMimic(chest.mesh.position.x, chest.mesh.position.z);
      }, 420, typeof chestPresentationHeldByMenu === 'function' ? chestPresentationHeldByMenu : undefined);
      return;
    }
    if (typeof window.SFX !== 'undefined' && typeof window.SFX.hitBig === 'function') window.SFX.hitBig();
    if (typeof window.showToast === 'function') window.showToast('ギギギ……その宝箱、動いた！？ ミミックだ！');
    if (typeof window.playChestOpenAnimation === 'function') window.playChestOpenAnimation(chest, false);
    if (typeof window.triggerChestOpenAnimation === 'function') window.triggerChestOpenAnimation(chest);
    schedulePortraitHeldTimeout(() => {
      if (chestStateGen !== chestStateGeneration) return;
      if (mazeSceneGeneration !== chestGeneration || currentMapMode !== 'stage') return;
      recordMimicOpened();
      if (window.scene) window.scene.remove(chest.mesh);
      if (typeof window.spawnMimic === 'function') window.spawnMimic(chest.mesh.position.x, chest.mesh.position.z);
    }, 420, typeof chestPresentationHeldByMenu === 'function' ? chestPresentationHeldByMenu : undefined);
    return;
  }
  if (typeof window.SFX !== 'undefined' && typeof window.SFX.chest === 'function') window.SFX.chest();
  if (typeof window.playChestOpenAnimation === 'function') window.playChestOpenAnimation(chest, chest.isGolden || chest.isBossReward);
  // 2026/12/06 追加: 金の宝箱・ボス報酬箱では、宝箱の上でお宝が光とともにせり上がる3D演出も重ねる
  if (chest.isGolden || chest.isBossReward) playGoldenChestShowcase(chest);
  if (typeof window.triggerChestOpenAnimation === 'function') window.triggerChestOpenAnimation(chest);
  // 2026/12/08 修正(夜間監査): 開封記録とセーブを中身の付与より先に行っていたため、
  // 演出待ち(550/720ms)の間にタブを閉じると「開封済み・中身なし」になっていた。
  // 開封記録は付与と同一のコールバック内で行い、中断時は未開封のまま残す。
  schedulePortraitHeldTimeout(() => {
    if (chestStateGen !== chestStateGeneration) return;
    const sameScene = mazeSceneGeneration === chestGeneration;
    // 金の宝箱・ボス報酬箱は、お宝が浮かぶ間も開いた宝箱を見せるため
    // ショーケースの片付け (cleanupGoldenChestShowcase) で宝箱を消す
    const keepChestForShowcase = (chest.isGolden || chest.isBossReward) && !!goldenChestShowcase;
    if (!keepChestForShowcase && window.scene) window.scene.remove(chest.mesh);
    // 2026/12/06 変更(宝箱レア度): 報酬は「カテゴリを1つだけ引いて1品だけ」(例外なし)。
    // ブロンズ=コイン/消耗アイテム/装備(★2まで)、銀=回復薬寄り/コイン多め/装備(★3まで)、
    // 金=家具/装備(進行ティア)/目玉/コイン大。
    // ボスの金は抽選なし: 初回クリアは証だけ、再戦時は装備1品。試練(EX)の箱は証が
    // 無いので、初回も再戦も装備1品 (特技変更装備・船パーツの優先は従来どおり)。
    const chestRarity: ChestRarity = chest.rarity || (chest.isBossReward ? 'bossGold' : chest.isGolden ? 'gold' : 'bronze');
    const isExBossChest = /^stage10-ex\d+-boss-reward-chest$/.test(chest.id || '');
    const bossProofOnly = chest.isBossReward && !isExBossChest && chest.isFirstClearReward === true;
    // 2026/12/09 追加(迷宮再設計 Phase 1): ステージ1の隠し宝箱は中身を固定する
    // (深い隠し=クリームのソファ、浅い隠し=きずぐすり。どちらも1品だけ)
    // 2026/12/14 追加(隠し家具): ステージ13・15・17の隠し金箱は中身をテーマ家具に固定する
    // (抽選にせず1品だけ。★4上限の対象のまま。14はクイズ・16はレア敵の隠し部屋側で付与)
    const FIXED_FURNITURE_BY_CHEST_ID: Record<string, string> = {
      'stage1-f1-cream-sofa': 'creamsofa',
      'hidden-13-memory-door-chest': 'yakiimostall',
      'hidden-15-f0-chest': 'hoshigakinoren',
      'hidden-17-road-chest': 'hakkoukame',
    };
    const fixedFurnitureKey = (chest.id && FIXED_FURNITURE_BY_CHEST_ID[chest.id]) || null;
    const fixedConsumableKey = chest.id === 'stage1-f1-riverbank-secret' ? 'potion'
      : chest.id === 'stage6-f1-shell-secret' ? 'potion' : null;
    // 2026/12/09 追加(迷宮再設計 Phase 2): イベント解放の金箱と隠し部屋の金箱は
    // 装備★4上限。目玉 (★5の特技変更装備等) も出さない (星5はボス再戦・本線金箱・試練のみ)。
    const starCappedChest = isStarCappedChestId(chest.id);
    const rolledCategory: ChestLootCategory = chest.isBossReward ? 'equip'
      : fixedFurnitureKey ? 'furniture'
      : fixedConsumableKey ? 'item'
      : rollChestLootCategory(chestRarity);
    const lootCategory: ChestLootCategory = (starCappedChest && rolledCategory === 'special') ? 'equip' : rolledCategory;
    // 2026/12/10 追加(お宝地図): 金の宝箱とボス再戦箱には海のお宝の地図枠がある。
    // 地図が出るときはその地図が宝箱の1品になる (一宝箱には一景品)。枠の判定は sailing.ts 側。
    const treasureMapId: string | null = (!bossProofOnly && !fixedFurnitureKey && !fixedConsumableKey
      && typeof (window as any).treasureMapForChest === 'function')
      ? (window as any).treasureMapForChest({
          rarity: chestRarity,
          stageNo: chestStageNo,
          isBossReward: !!chest.isBossReward,
          isFirstClearReward: chest.isFirstClearReward === true,
          starCapped: starCappedChest,
          chestId: chest.id || null,
        })
      : null;

    let gotCoins = 0;
    const lootItems: Array<{ icon: string; label: string; iconHtml?: string }> = [];
    let showcaseIcon = '🪙';
    let showcaseName = '';
    let showcaseIconHtml = '<span class="icon-coin"></span>';
    const popupEntries: ChestLootEntry[] = [];

    // 2026/11/16 修正: 開封ダイアログ(下の chestDialogueLines)でも使うので、ブロックの外で宣言する
    // (以前はブロック内の const を外から参照しており、宝箱を開けるとエラーで止まっていた)
    let newEquip: any = null;
    let star5LotteryHit = false;
    let gotItem: any = null;
    let gotConsumableDef: { key: string; name: string; icon: string } | null = null;
    let gotFurnitureDef: { key: string; label: string; icon: string } | null = null;
    let gotShipPartDef: { name: string; effectLabel?: string } | null = null;
    // 2026/12/25修正(周AW): 目玉装備(特技変更・効果つき)は獲得行の対象から
    // 漏れ、会話が「宝箱をあけた！」だけになっていた。付与した装備を控える。
    let gotSpecialEquip: any = null;
    let treasureMapGranted = false;

    const applyCoinReward = () => {
      // コイン額はレア度で段階化 (ブロンズ10〜30 / 銀40〜80 / 金80〜140)
      gotCoins = chestRarity === 'gold' || chestRarity === 'bossGold' ? 80 + Math.floor(Math.random() * 61)
        : chestRarity === 'silver' ? 40 + Math.floor(Math.random() * 41)
        : 10 + Math.floor(Math.random() * 21);
      if (typeof window.foodPoisonRewardMult === 'number') gotCoins = Math.round(gotCoins * window.foodPoisonRewardMult);
      gotCoins = (typeof (window as any).scaleCoinReward === 'function' ? (window as any).scaleCoinReward(gotCoins) : gotCoins); // 2026/12/02: コイン全体倍率(config.ts COIN_REWARD_MULT)
      gotCoins = (typeof calcMimicFestivalCoins === 'function') ? calcMimicFestivalCoins(gotCoins) : gotCoins; // 2026/12/02: ミミック祭りの間は宝箱のコイン2倍(このステージ内だけ。ミミックは手前で return 済み)
      if (typeof window.coins === 'number') window.coins += gotCoins;
      // 2026/12/11 追加(獲得台帳): 宝箱のコインを入場中の獲得として記録する
      if (typeof window !== 'undefined' && typeof (window as any).recordStageRunCoins === 'function') (window as any).recordStageRunCoins(gotCoins);
      lootItems.push({ icon: '金', iconHtml: '<span class="icon-coin"></span>', label: `コイン +${gotCoins}` });
      popupEntries.push({
        type: 'coin',
        icon: '🪙',
        name: `コイン +${gotCoins}`,
        badgeClass: 'badge-coin',
        subText: `所持コイン： ${window.coins}`
      });
      showcaseIcon = '🪙';
      showcaseName = `コイン +${gotCoins}`;
      showcaseIconHtml = '<span class="icon-coin"></span>';
    };

    // 2026/12/06 追加(宝箱レア度): ボスの金の初回クリアは証だけを出す (1品)。
    // 証を既に持っている等の理由で渡せなかったときだけ、装備1品に振り替える。
    let bossProofGranted = false;
    if (bossProofOnly && typeof collectStoryItem === 'function') {
      gotItem = collectStoryItem(chestStageNo ?? 1);
      if (gotItem) {
        bossProofGranted = true;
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

    if (bossProofGranted) {
      // 証だけを渡したので、カテゴリ抽選の付与はしない (一宝箱には一景品)
    } else if (treasureMapId && typeof (window as any).grantTreasureMap === 'function'
      && (window as any).grantTreasureMap(treasureMapId, { silent: true })) {
      // 2026/12/10 追加(お宝地図): 地図がこの宝箱の1品
      treasureMapGranted = true;
      lootItems.push({ icon: '🗺️', iconHtml: '<span>🗺️</span>', label: 'お宝地図' });
      const mapAreaName = (typeof (window as any).treasureMapAreaName === 'function')
        ? (window as any).treasureMapAreaName(treasureMapId) : null;
      popupEntries.push({
        type: 'story',
        icon: '🗺️',
        name: 'お宝地図',
        badgeClass: 'badge-story',
        subText: mapAreaName ? `${mapAreaName}の お宝の印が 海図に ついたよ` : '海図に お宝の印が ついたよ'
      });
      showcaseIcon = '🗺️';
      showcaseName = 'お宝地図';
      showcaseIconHtml = '<span>🗺️</span>';
    } else if (lootCategory === 'coin') {
      applyCoinReward();
    } else if (lootCategory === 'furniture') {
      // 2026/12/06 追加(宝箱レア度): 金の宝箱の家具。全18種から未所持優先で1つ出す
      // 2026/12/09 追加: 隠しの固定家具の宝箱は指定の家具を出す
      const furniture = fixedFurnitureKey ? grantSpecificFurniture(fixedFurnitureKey) : grantChestFurniture();
      if (furniture) {
        gotFurnitureDef = furniture;
        lootItems.push({ icon: furniture.icon, iconHtml: `<span>${furniture.icon}</span>`, label: furniture.label });
        popupEntries.push({
          type: 'decoration',
          icon: furniture.icon,
          name: furniture.label,
          badgeClass: 'badge-item',
          subText: '家具'
        });
        showcaseIcon = furniture.icon;
        showcaseName = furniture.label;
        showcaseIconHtml = `<span>${furniture.icon}</span>`;
      } else {
        // 家具を渡せない環境では、報酬ゼロにせずコインに振り替える
        applyCoinReward();
      }
    } else if (lootCategory === 'item') {
      // 2026/12/09 追加: 隠しの固定消耗品の宝箱は指定の消耗品を出す
      const rolledItem = fixedConsumableKey
        ? (CHEST_CONSUMABLE_POOL.find(it => it.key === fixedConsumableKey) || rollChestConsumable(chestStageNo, chestRarity))
        : rollChestConsumable(chestStageNo, chestRarity);
      if (rolledItem && grantChestConsumable(rolledItem.key)) {
        gotConsumableDef = rolledItem;
        lootItems.push({ icon: rolledItem.icon, label: rolledItem.name });
        popupEntries.push({
          type: 'item',
          icon: rolledItem.icon,
          name: rolledItem.name,
          badgeClass: 'badge-item',
          subText: 'どうぐ'
        });
        showcaseIcon = rolledItem.icon;
        showcaseName = rolledItem.name;
        showcaseIconHtml = `<span>${rolledItem.icon}</span>`;
      } else {
        // 消耗アイテムを渡せない環境では、報酬ゼロにせずコインに振り替える
        applyCoinReward();
      }
    }
    // 2026/12/06 追加(船移動 Phase 4): 試練のボス報酬箱は、条件が合えば装備の代わりに
    // 船パーツを出す (1品の枠はそのまま。パーツが戦利品1品になる)。
    let bossShipPartGranted = false;
    if (!bossProofGranted && !treasureMapGranted && lootCategory === 'equip' && chest.isBossReward && typeof getBossShipPartDrop === 'function') {
      const partKey = getBossShipPartDrop(chest);
      const partDef = partKey && typeof (window as any).getShipPartDef === 'function'
        ? (window as any).getShipPartDef(partKey) : null;
      if (partKey && partDef && typeof (window as any).grantShipPart === 'function'
        && (window as any).grantShipPart(partKey)) {
        bossShipPartGranted = true;
        gotShipPartDef = partDef;
        lootItems.push({ icon: '⛵', iconHtml: '<span>⛵</span>', label: partDef.name });
        popupEntries.push({
          type: 'story',
          icon: '⛵',
          name: partDef.name,
          badgeClass: 'badge-story',
          subText: partDef.effectLabel ? `船パーツ：${partDef.effectLabel}` : '船パーツ'
        });
        showcaseIcon = '⛵';
        showcaseName = partDef.name;
        showcaseIconHtml = '<span>⛵</span>';
      }
    }
    if (!bossProofGranted && !treasureMapGranted && lootCategory === 'equip' && !bossShipPartGranted) {
      // 2026/12/06 変更(宝箱レア度): ボスの金の装備1品の選び方。
      // 試練(EX)は従来の優先 (特技変更装備→船パーツ→固定ドロップ) のまま。
      // 通常ボスの再戦は、星5抽選(確率BOSS_REMATCH_STAR5_CHANCE)→再戦表→ボス固定ドロップ(未所持なら)→ランダムの順。
      const fixedDropSpec = !chest.isBossReward ? null
        : isExBossChest
          ? (typeof getBossFixedDropSpec === 'function' ? getBossFixedDropSpec(chest) : null)
          : resolveBossRematchEquipSpec(chest);
      // 2026/12/09 追加(星5の希少化): 再戦の星5抽選に当たった品は発表で分かるようにする
      star5LotteryHit = !!(fixedDropSpec && fixedDropSpec.fromStar5Lottery);
      if (fixedDropSpec && typeof window.createFixedEquipItem === 'function') {
        newEquip = window.createFixedEquipItem(fixedDropSpec);
      }
      if (!newEquip) {
        // 装備のレア度は宝箱レア度で段階化する: ブロンズ★2まで / 銀★3まで /
        // 金・ボスの金はステージ進行ティア (★5は後半ステージで出る)。
        // 2026/12/09 変更(装備レア度の段階分け): 銀も序盤 (ステージ1〜4) は★2までにし、
        // ステージ5以降で★3まで開く (イベントステージは後半扱い)。
        const silverCap = (typeof chestStageNo === 'number' && (chestStageNo >= 100 || chestStageNo >= 5)) ? 3 : 2;
        const rolledRarityRaw = (chestRarity === 'gold' || chestRarity === 'bossGold')
          ? ((typeof window.rollGoldenChestRarity === 'function') ? window.rollGoldenChestRarity(chestStageNo) : ((typeof window.rollRarity === 'function') ? window.rollRarity() : 3))
          : ((typeof window.rollRarityCapped === 'function') ? window.rollRarityCapped(chestRarity === 'silver' ? silverCap : 2) : 2);
        // 隠し宝箱など星上限つきの宝箱は★4まで (capChestEquipRarity)
        const rolledRarity = capChestEquipRarity(chest.id, rolledRarityRaw);
        newEquip = (typeof window.createEquipItem === 'function') ? window.createEquipItem(rolledRarity) : null;
      }
      if (newEquip) {
        if (Array.isArray(window.playerEquipInventory)) window.playerEquipInventory.push(newEquip);
        const EQUIP_PART_ICON: Record<string, string> = { '頭': '👑', '服': '🛡️', '足': '👢' };
        const partIcon = EQUIP_PART_ICON[newEquip.part] || '⚔️';
        const displayRarity = newEquip.rarity || 3;
        const rarityStars = '★'.repeat(displayRarity) + '☆'.repeat(Math.max(0, 5 - displayRarity));
        // 2026/10/08 修正: 装備の実際の項目名は atkBonus / hpBonus(def・speedは存在しない)。
        // 以前は存在しない atk/def/speed/hp を見ていたため、宝箱ポップアップの数値表示が常に空になっていた。
        const statLabel = [
          newEquip.atkBonus ? `こうげきりょく+${newEquip.atkBonus}` : '',
          newEquip.hpBonus ? `HP+${newEquip.hpBonus}` : '',
        ].filter(Boolean).join(' ');
        // 2026/12/06 追加(宝箱見直し Phase 3): 特殊効果つき (固定ドロップ等) は効果名も出す
        // 2026/12/06 追加(Phase 4): 特技変更装備 (試練の固定ドロップ) は変更先の技名も出す
        // 2026/12/09 変更(装備レア度の段階分け): 星4・星5固有効果も含めて出す
        const effectLabel = [
          ...((typeof getEquipEffectLabels === 'function') ? getEquipEffectLabels(newEquip) : []),
          (typeof getEquipSkillChangeLabel === 'function') ? getEquipSkillChangeLabel(newEquip) : '',
        ].filter(Boolean).join(' / ');

        // 2026-12-02 修正: コイン・証は iconHtml (SVGアイコン) があるのに、装備だけ
        // icon が部位の漢字1文字 ('頭'/'服'/'足') のままで、入手演出とクリア一覧に
        // 文字だけ出ていた。宝箱ポップアップと同じ部位アイコン (👑/🛡️/👢) を
        // iconHtml にして、見た目をそろえる。
        lootItems.push({ icon: newEquip.part || '装', iconHtml: `<span>${partIcon}</span>`, label: newEquip.name });
        popupEntries.push({
          type: 'equip',
          icon: partIcon,
          name: newEquip.name,
          badgeClass: `badge-equip-r${Math.min(5, Math.max(1, displayRarity))}`,
          stars: rarityStars,
          statTag: [statLabel, effectLabel].filter(Boolean).join(' / ') || undefined,
          // 2026/12/09 追加(星5の希少化): 星5抽選の当たりはポップアップでも分かるようにする
          subText: [newEquip.part ? `[${newEquip.part === '頭' ? 'あたま' : newEquip.part === '服' ? 'からだ' : 'あし'}そうび]` : '', star5LotteryHit ? '★5そうび' : ''].filter(Boolean).join('・') || undefined
        });
        showcaseIcon = partIcon;
        showcaseName = newEquip.name;
        showcaseIconHtml = `<span>${partIcon}</span>`;
      }
      if (!newEquip) {
        // 装備を生成できない環境では、報酬ゼロにせずコインに振り替える
        applyCoinReward();
      }
    }
    if (lootCategory === 'special' && !treasureMapGranted) {
      // 2026/12/06 追加(宝箱見直し Phase 4): 金の宝箱の目玉 = 特技変更装備。
      // 出せる項目 (未所持・加入後ステージ) から1つ引いて渡す。
      // 2026/12/06 追加(船移動 Phase 4): 目玉には船パーツも混ざる (kind: 'shipPart')。
      const available = getAvailableChestSpecialEntries(chestStageNo);
      const entry = pickChestSpecialEntry(available);
      let specialShipPartGranted = false;
      if (entry && entry.kind === 'shipPart') {
        const partDef = typeof (window as any).getShipPartDef === 'function'
          ? (window as any).getShipPartDef(entry.key) : null;
        if (partDef && typeof (window as any).grantShipPart === 'function'
          && (window as any).grantShipPart(entry.key)) {
          specialShipPartGranted = true;
          gotShipPartDef = partDef;
          lootItems.push({ icon: '⛵', iconHtml: '<span>⛵</span>', label: partDef.name });
          popupEntries.push({
            type: 'story',
            icon: '⛵',
            name: partDef.name,
            badgeClass: 'badge-story',
            subText: partDef.effectLabel ? `船パーツ：${partDef.effectLabel}` : '船パーツ'
          });
          showcaseIcon = '⛵';
          showcaseName = partDef.name;
          showcaseIconHtml = '<span>⛵</span>';
        }
      }
      const specialEquip = (!specialShipPartGranted && entry && entry.kind !== 'shipPart'
        && typeof window.createSkillChangeEquipItem === 'function')
        ? window.createSkillChangeEquipItem(entry.key) : null;
      // 2026/12/06 追加(装備拡充): 目玉には効果つき装備も混ざる (kind: 'effectEquip')。
      const effectEquip = (!specialShipPartGranted && entry && entry.kind === 'effectEquip'
        && typeof window.createEffectEquipItem === 'function')
        ? window.createEffectEquipItem(entry.key) : null;
      if (specialShipPartGranted) {
        // 船パーツを渡したので、特技変更装備の処理はしない
      } else if (effectEquip) {
        gotSpecialEquip = effectEquip;
        if (Array.isArray(window.playerEquipInventory)) window.playerEquipInventory.push(effectEquip);
        const EFFECT_PART_ICON: Record<string, string> = { '頭': '👑', '服': '🛡️', '足': '👢' };
        const effectPartIcon = EFFECT_PART_ICON[effectEquip.part] || '⚔️';
        const effectRarity = effectEquip.rarity || 4;
        const effectStars = '★'.repeat(effectRarity) + '☆'.repeat(Math.max(0, 5 - effectRarity));
        const effectStatLabel = [
          effectEquip.atkBonus ? `こうげきりょく+${effectEquip.atkBonus}` : '',
          effectEquip.hpBonus ? `HP+${effectEquip.hpBonus}` : '',
        ].filter(Boolean).join(' ');
        const effectLabel = (typeof getEquipEffectLabels === 'function')
          ? getEquipEffectLabels(effectEquip).join(' / ')
          : ((typeof getEquipSpecialEffectLabel === 'function') ? getEquipSpecialEffectLabel(effectEquip.specialEffect) : '');
        lootItems.push({ icon: effectEquip.part || '装', iconHtml: `<span>${effectPartIcon}</span>`, label: effectEquip.name });
        popupEntries.push({
          type: 'equip',
          icon: effectPartIcon,
          name: effectEquip.name,
          badgeClass: `badge-equip-r${Math.min(5, Math.max(1, effectRarity))}`,
          stars: effectStars,
          statTag: [effectStatLabel, effectLabel].filter(Boolean).join(' / ') || undefined,
          subText: effectEquip.part ? `[${effectEquip.part === '頭' ? 'あたま' : effectEquip.part === '服' ? 'からだ' : 'あし'}そうび]` : undefined
        });
        showcaseIcon = effectPartIcon;
        showcaseName = effectEquip.name;
        showcaseIconHtml = `<span>${effectPartIcon}</span>`;
      } else if (specialEquip) {
        gotSpecialEquip = specialEquip;
        if (Array.isArray(window.playerEquipInventory)) window.playerEquipInventory.push(specialEquip);
        const EQUIP_PART_ICON: Record<string, string> = { '頭': '👑', '服': '🛡️', '足': '👢' };
        const partIcon = EQUIP_PART_ICON[specialEquip.part] || '⚔️';
        const displayRarity = specialEquip.rarity || 4;
        const rarityStars = '★'.repeat(displayRarity) + '☆'.repeat(Math.max(0, 5 - displayRarity));
        const statLabel = [
          specialEquip.atkBonus ? `こうげきりょく+${specialEquip.atkBonus}` : '',
          specialEquip.hpBonus ? `HP+${specialEquip.hpBonus}` : '',
        ].filter(Boolean).join(' ');
        const skillLabel = (typeof getEquipSkillChangeLabel === 'function') ? getEquipSkillChangeLabel(specialEquip) : '';
        lootItems.push({ icon: specialEquip.part || '装', iconHtml: `<span>${partIcon}</span>`, label: specialEquip.name });
        popupEntries.push({
          type: 'equip',
          icon: partIcon,
          name: specialEquip.name,
          badgeClass: `badge-equip-r${Math.min(5, Math.max(1, displayRarity))}`,
          stars: rarityStars,
          statTag: [statLabel, skillLabel].filter(Boolean).join(' / ') || undefined,
          subText: specialEquip.part ? `[${specialEquip.part === '頭' ? 'あたま' : specialEquip.part === '服' ? 'からだ' : 'あし'}そうび]` : undefined
        });
        showcaseIcon = partIcon;
        showcaseName = specialEquip.name;
        showcaseIconHtml = `<span>${partIcon}</span>`;
      } else {
        // 目玉を渡せない環境では、報酬ゼロにせずコインに振り替える
        applyCoinReward();
      }
    }
    // 2026/12/06 変更(宝箱レア度): 証の付与は上の bossProofOnly 分岐へ移した。
    // 以前あった「証＋装備1品」の二重付与は廃止し、どの宝箱も1品だけを出す。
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
    // 2026/12/08 修正(夜間監査・検証の残留リスク対応): 開封記録は中身の付与が
    // 終わってから付ける。付与の途中で例外が出ても「開封済み・中身なし」にならない。
    if (chest.id) openedChestIds.add(chest.id);
    if (typeof window.saveGame === 'function') window.saveGame(false);

    const exBossReturnPending = (window as any).exBossReturnPending === true;
    // 2026/12/06 変更(クリア演出): ボスアリーナの報酬箱は、その場でクリア画面を出さず、
    // 島へ戻ったあとの「仲間全員で喜ぶ一幕→リザルト」に集約する (電波人間の動画が手本)。
    // ここでは戦利品を保留ペイロードへ渡し、通常の宝箱と同じ会話表示の流れに合流させる。
    // 試練 (exBossReturnPending) の宝箱は従来どおり祭壇帰還の流れのまま。
    const isStageClearChest = sameScene && chest.isBossReward && currentMapMode === 'bossArena' && !exBossReturnPending;
    if (isStageClearChest) {
      const pendingClear = (window as any).pendingStageClearCelebration;
      // 2026/12/11 変更(獲得台帳): 宝箱の中身で上書きせず、入場中の獲得全部を台帳から集計し直す
      if (pendingClear) {
        pendingClear.loot = (typeof window !== 'undefined' && typeof (window as any).buildStageRunLootEntries === 'function'
          ? (window as any).buildStageRunLootEntries() : lootItems);
        pendingClear.hadChest = true;
      }
      // 保険: 会話を閉じ忘れても帰還できるよう長めのタイマーを張っておく
      // (会話を閉じれば onChestClosed が 1600ms に張り替える)
      if (typeof window.scheduleBossReturn === 'function') window.scheduleBossReturn(120000);
      // 2026/12/13変更(裏ボス): 赤いゲートはマロンライダー撃破時に金の宝箱と
      // 同時に出る(battle-commands.ts)。ここは撃破時に出せなかった場合の保険で、
      // 既に出ていれば spawnStoneGolemGate 側で二重出現を防ぐ。
      // ゴーレム自身の宝箱(idにgolem)では出さない(無限ループ防止)。
      // 任意の強敵なので自動帰還は長めの保険だけにし、帰還はメニューの
      // 「島にもどる」かゴーレム撃破後の通常帰還に任せる。
      // 宝箱を開けたので、ゲートへ近づけば改めて確認を出せるようにする。
      if (bossGate && (bossGate.kind === 'hidden' || bossGate.kind === 'dragon')) bossGate.promptAnswered = false;
      if (currentStageNo === 12 && !(chest.id || '').includes('golem')
          && typeof (window as any).spawnStoneGolemGate === 'function') {
        (window as any).golemGatePending = true;
        if (typeof window.scheduleBossReturn === 'function') window.scheduleBossReturn(30 * 60 * 1000);
        (window as any).spawnStoneGolemGate();
      }
      // 2026/12/13追加(裏ボス龍): ステージ16のボス宝箱を開けたら、奥に赤い
      // ゲートを出す。龍自身の宝箱(idにdragon)では出さない(無限ループ防止)。
      // 任意の強敵なので自動帰還は長めの保険だけにし、帰還はメニューの
      // 「島にもどる」か龍撃破後の通常帰還に任せる。
      if (currentStageNo === 16 && !(chest.id || '').includes('dragon')
          && typeof (window as any).spawnDragonGate === 'function') {
        (window as any).dragonGatePending = true;
        if (typeof window.scheduleBossReturn === 'function') window.scheduleBossReturn(30 * 60 * 1000);
        (window as any).spawnDragonGate();
      }
    }
    if (sameScene) {
      // 2026/11/16 変更: 宝箱の開封メッセージを中央モーダルではなく、いつもの会話ダイアログ(下部)でテンポよく表示する
      // 2026/12/06 変更(宝箱レア度): 表示は「宝箱をあけた！」＋獲得1行の2行。
      // どの宝箱も1品だけなので、獲得行は最大1行 (一宝箱には一景品)。
      const chestDialogueLines: any[] = [
        { name: '宝箱', text: '宝箱をあけた！' },
      ];
      if (gotCoins > 0) {
        chestDialogueLines.push({
          name: '宝箱',
          text: `コイン +${gotCoins} を手に入れた！\n(所持コイン： ${window.coins})`
        });
      }
      if (gotConsumableDef) {
        chestDialogueLines.push({
          name: '宝箱',
          text: `どうぐ「${gotConsumableDef.name}」を手に入れた！`
        });
      }
      if (gotFurnitureDef) {
        chestDialogueLines.push({
          name: '宝箱',
          text: `家具「${gotFurnitureDef.label}」を手に入れた！\n島をデコるときに使えるよ`
        });
      }
      if (newEquip) {
        const stars = '★'.repeat(newEquip.rarity || 1);
        const partName = newEquip.part ? `[${newEquip.part === '頭' ? 'あたま' : newEquip.part === '服' ? 'からだ' : 'あし'}] ` : '';
        const statLabel = [
          newEquip.atkBonus ? `こうげきりょく+${newEquip.atkBonus}` : '',
          newEquip.hpBonus ? `HP+${newEquip.hpBonus}` : '',
        ].filter(Boolean).join(' ');
        chestDialogueLines.push({
          name: '宝箱',
          // 2026/12/09 追加(星5の希少化): 星5抽選の当たりは獲得行でも分かるようにする
          text: `そうび品 ${partName}「${newEquip.name}」（${stars}） を手に入れた！${statLabel ? '\n' + statLabel : ''}${star5LotteryHit ? '\nごくまれな ★5そうびだ！' : ''}`
        });
      }
      if (gotItem) {
        chestDialogueLines.push({
          name: '宝箱',
          text: `だいじなもの「${gotItem.name}」を手に入れた！`
        });
      }
      if (gotSpecialEquip) {
        const stars = '★'.repeat(gotSpecialEquip.rarity || 1);
        const partName = gotSpecialEquip.part ? `[${gotSpecialEquip.part === '頭' ? 'あたま' : gotSpecialEquip.part === '服' ? 'からだ' : 'あし'}] ` : '';
        const statLabel = [
          gotSpecialEquip.atkBonus ? `こうげきりょく+${gotSpecialEquip.atkBonus}` : '',
          gotSpecialEquip.hpBonus ? `HP+${gotSpecialEquip.hpBonus}` : '',
        ].filter(Boolean).join(' ');
        chestDialogueLines.push({
          name: '宝箱',
          text: `そうび品 ${partName}「${gotSpecialEquip.name}」（${stars}） を手に入れた！${statLabel ? '\n' + statLabel : ''}`
        });
      }
      if (treasureMapGranted) {
        const mapAreaName = (typeof (window as any).treasureMapAreaName === 'function' && treasureMapId)
          ? (window as any).treasureMapAreaName(treasureMapId) : null;
        chestDialogueLines.push({
          name: '宝箱',
          text: mapAreaName
            ? `${mapAreaName}の お宝地図を手に入れた！\n海図に お宝の印が ついたよ`
            : 'お宝地図を手に入れた！\n海図に お宝の印が ついたよ'
        });
      }
      if (gotShipPartDef) {
        chestDialogueLines.push({
          name: '宝箱',
          text: `船パーツ「${gotShipPartDef.name}」を手に入れた！${gotShipPartDef.effectLabel ? '\n' + gotShipPartDef.effectLabel : ''}\nムキムキマンのところで付け替えできるよ`
        });
      }

      // 2026/12/10 削除(ユーザーの実機指摘): 金の宝箱の返事3択はテンポを止めるため外した。獲得行はそのまま。
      // 2026/12/03: 金の宝箱は専用効果音(goldChest)が鳴った直後なので、コイン音は重ねない
      if (!goldenFxPlayed && typeof window.SFX !== 'undefined' && typeof window.SFX.coin === 'function') {
        window.SFX.coin();
      }

      const onChestClosed = () => {
        // 2026/12/26修正(周DA): 置き換え前の会話を閉じても、置き換え後の
        // 冒険で帰還タイマー・装備案内を成立させない。
        if (chestStateGen !== chestStateGeneration) return;
        // 2026/12/03 追加(cn): 初めて装備を手に入れたときの案内。宝箱を閉じた直後に出す。
        // ボス報酬の宝箱は閉じた直後に帰還するため出さない(島に戻ったときに改めて出る)。
        if (!chest.isBossReward && typeof window.maybeShowEquipGuide === 'function') window.maybeShowEquipGuide();
        if (chest.isBossReward && !exBossReturnPending && ((window as any).golemGatePending || (window as any).dragonGatePending)) {
          // 裏ボス(ゴーレム/龍)のゲートが出ている間は自動で島へ戻さない(任意の強敵)。
          // 案内はゲート出現時のトーストとガイド表示で行う。
        } else if (chest.isBossReward && !exBossReturnPending && typeof window.scheduleBossReturn === 'function') {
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
  }, (chest.isGolden || chest.isBossReward) ? 720 : 550,
    typeof chestPresentationHeldByMenu === 'function' ? chestPresentationHeldByMenu : undefined);
}

function spawnMimic(x: number, z: number): void {
  // 2026/10/23 変更: ステージに合わせた強さにする(ステージ12では従来どおり HP210・こうげき32)
  const mimicStats = (typeof getMimicStatsForStage === 'function') ? getMimicStatsForStage(currentStageNo) : { hp: 210, atk: 32, rewardHp: 210 };
  const mimicType = {
    name: 'ミミック', color: 0x5d3828, build: window.buildStage12Mimic || (() => new THREE.Group()),
    baseHp: mimicStats.hp, atk: mimicStats.atk, catchMod: 0, element: 'dark' as ElementKey, uncatchable: true,
    // 2026/12/16 追加(序盤のやわらかさ調整): 報酬基準はやわらかくする前のHPで固定
    rewardBaseHp: mimicStats.rewardHp,
    fleeResistance: 1, moveName: 'かみつき',
    skillProfile: { role: 'attack', name: 'かみつき', dmgMult: 1.25, mpCost: 0, effectElement: 'dark', motion: 'smash', desc: '宝箱の口でかみつく' },
  };
  const mesh = mimicType.build();
  const mimicAccent = typeof window.getCharacterAccentColor === 'function' ? window.getCharacterAccentColor('dark', 0xff617a) : 0xff617a;
  if (typeof window.enhanceCharacterModel === 'function') window.enhanceCharacterModel(mesh, { outlineColor: 0x2d2030, accentColor: mimicAccent, accentIntensity: 0.55 });
  // 2026/12/03 追加(dg): フィールドでも戦闘と同じ手足の方針を適用する。
  applyFieldLimbPolicy(mesh, 'ミミック');
  // 2026/12/09 変更: 守りボスなのでボス級の大きさへ正規化する(従来は1.25倍指定)。
  const mimicNormalized = normalizeFieldBossMesh(mesh,
    typeof window.FIELD_GUARD_TARGET_HEIGHT === 'number' ? window.FIELD_GUARD_TARGET_HEIGHT : 3.1,
    typeof window.FIELD_GUARD_MAX_SPAN === 'number' ? window.FIELD_GUARD_MAX_SPAN : 3.5);
  mesh.position.set(x, 0, z);
  if (window.scene) window.scene.add(mesh);
  const marker = buildEnemyAlertMarker(true);
  marker.visible = true;
  mesh.add(marker);
  placeFieldBossMarker(marker, mimicNormalized.topY, mimicNormalized.scale, 2.0);
  const mimicEnemy: any = {
    mesh, type: mimicType, hp: mimicType.baseHp, maxHp: mimicType.baseHp, alive: true,
    isGuardBoss: true, isMimic: true, wasChasing: false, visionRange: 8.5,
    visionAngle: Math.cos(Math.PI * 0.34), wanderTarget: new THREE.Vector3(x, 0, z),
    wanderTimer: 0, isDiscountSticker: false, chaseSpeedMult: 0.85,
    // 宝箱を開けた瞬間に現れるので、正体は判明済みとして扱う
    mimicRevealed: true, alertMarkerOn: true,
    displayLevel: rollDisplayLevelForStage(currentStageNo, false),
    labelHeight: mimicNormalized.height + 0.5
  };
  enemies.push(mimicEnemy);
  beginEnemySpawnRise(mimicEnemy);
}

/**
 * 2026/12/03 追加(dq): 壁に化けた板チョコをフィールドに出現させる。
 * ミミックと同じくらいの強さ(getMimicStatsForStage)。ミミックと違い捕獲できる。
 * 捕獲しても removeEnemyFromBattle が alive=false にするので、抜け道の判定
 * (updateSurpriseElements の !m.enemy.alive) は倒したときと同じく動く。
 * 見た目は ENEMY_TYPES の板チョコ(buildChocoBar)。見つからないときの
 * 予備として、その場で同じ中身の型を作る。
 * 2026/12/14 変更(硬さ調整): HPだけミミックの0.7倍(getChocoBarStatsForStage)。
 * 経験値・コインの基準(rewardBaseHp)はミミック式のHPのまま固定し、
 * 柔らかくした分だけ報酬が減らないようにする。
 */
function spawnChocoBar(x: number, z: number): void {
  const mimicStats = (typeof getMimicStatsForStage === 'function') ? getMimicStatsForStage(currentStageNo) : { hp: 210, atk: 32, rewardHp: 210 };
  const chocoStats = (typeof getChocoBarStatsForStage === 'function') ? getChocoBarStatsForStage(currentStageNo) : mimicStats;
  const baseType = (typeof ENEMY_TYPES !== 'undefined')
    ? ENEMY_TYPES.find((t: any) => t && t.name === '板チョコ')
    : null;
  const chocoType: MazeEnemyType = baseType
    ? (Object.assign({}, baseType, { baseHp: chocoStats.hp, atk: chocoStats.atk, rewardBaseHp: mimicStats.rewardHp }) as MazeEnemyType)
    : {
      name: '板チョコ', color: 0x6b3a1f, build: window.buildChocoBar || (() => new THREE.Group()),
      baseHp: chocoStats.hp, atk: chocoStats.atk, rewardBaseHp: mimicStats.rewardHp, catchMod: 1.0, element: 'dark' as ElementKey,
      fleeResistance: 0.3, moveName: 'チョコパンチ',
    };
  const mesh = chocoType.build();
  const chocoAccent = typeof window.getCharacterAccentColor === 'function' ? window.getCharacterAccentColor('dark', 0xff617a) : 0xff617a;
  if (typeof window.enhanceCharacterModel === 'function') window.enhanceCharacterModel(mesh, { outlineColor: 0x2d2030, accentColor: chocoAccent, accentIntensity: 0.55 });
  // 2026/12/03 追加(dg): フィールドでも戦闘と同じ手足の方針を適用する(板チョコは手足なし)。
  applyFieldLimbPolicy(mesh, '板チョコ');
  // 2026/12/09 変更: 守りボスなのでボス級の大きさへ正規化する(従来は1.25倍指定)。
  const chocoNormalized = normalizeFieldBossMesh(mesh,
    typeof window.FIELD_GUARD_TARGET_HEIGHT === 'number' ? window.FIELD_GUARD_TARGET_HEIGHT : 3.1,
    typeof window.FIELD_GUARD_MAX_SPAN === 'number' ? window.FIELD_GUARD_MAX_SPAN : 3.5);
  mesh.position.set(x, 0, z);
  if (window.scene) window.scene.add(mesh);
  const marker = buildEnemyAlertMarker(true);
  marker.visible = true;
  mesh.add(marker);
  placeFieldBossMarker(marker, chocoNormalized.topY, chocoNormalized.scale, 2.0);
  enemies.push({
    mesh, type: chocoType, hp: chocoType.baseHp, maxHp: chocoType.baseHp, alive: true,
    isGuardBoss: true, isChocoBar: true, wasChasing: false, visionRange: 8.5,
    visionAngle: Math.cos(Math.PI * 0.34), wanderTarget: new THREE.Vector3(x, 0, z),
    wanderTimer: 0, isDiscountSticker: false, chaseSpeedMult: 0.85,
    alertMarkerOn: true,
    displayLevel: rollDisplayLevelForStage(currentStageNo, false),
    labelHeight: chocoNormalized.height + 0.5
  });
}

/**
 * 2026/12/03 追加(db): あほなミミックをフィールドに出現させる。
 * 普通のミミックと違いガードボスではなく、見つけると逃げる敵(fleeWhenSpotted)。
 * プレイヤーより遅いので追いつけば戦闘になる。HP・こうげきは普通のミミックより
 * ずっと低く、倒すとコイン 3 倍。一定時間(9秒)つかまえられなければ、自分で
 * コインをばらまいて逃げていく(逃走タイマーは scheduleSillyMimicEscape)。
 */
function spawnSillyMimic(x: number, z: number): void {
  const mimicStats = (typeof getMimicStatsForStage === 'function') ? getMimicStatsForStage(currentStageNo) : { hp: 210, atk: 32, rewardHp: 210 };
  const hpRatio = (typeof SILLY_MIMIC_HP_RATIO === 'number') ? SILLY_MIMIC_HP_RATIO : 0.4;
  const atkRatio = (typeof SILLY_MIMIC_ATK_RATIO === 'number') ? SILLY_MIMIC_ATK_RATIO : 0.3;
  const coinMult = (typeof SILLY_MIMIC_COIN_MULT === 'number') ? SILLY_MIMIC_COIN_MULT : 3;
  const sillyType = {
    name: 'あほなミミック', color: 0x5d3828, build: window.buildSillyMimic || window.buildStage12Mimic || (() => new THREE.Group()),
    baseHp: Math.max(30, Math.round(mimicStats.hp * hpRatio)), atk: Math.max(1, Math.round(mimicStats.atk * atkRatio)),
    rewardBaseHp: Math.max(30, Math.round(mimicStats.rewardHp * hpRatio)),
    catchMod: 0, element: 'dark' as ElementKey, uncatchable: true,
    fleeResistance: 1, moveName: 'あわててかみつく',
    skillProfile: { role: 'attack', name: 'あわててかみつく', dmgMult: 0.5, mpCost: 0, effectElement: 'dark', motion: 'smash', desc: 'あわててかみつく。あんまりいたくない' },
  };
  const mesh = sillyType.build();
  const mimicAccent = typeof window.getCharacterAccentColor === 'function' ? window.getCharacterAccentColor('dark', 0xff617a) : 0xff617a;
  if (typeof window.enhanceCharacterModel === 'function') window.enhanceCharacterModel(mesh, { outlineColor: 0x2d2030, accentColor: mimicAccent, accentIntensity: 0.55 });
  // 2026/12/03 追加(dg): フィールドでも戦闘と同じ手足の方針を適用する。
  applyFieldLimbPolicy(mesh, 'あほなミミック');
  mesh.scale.set(1.25, 1.25, 1.25);
  // 2026/12/24 修正: 基準倍率を控えないと共通表示が約1.0へ戻していた。
  mesh.userData.baseScale = 1.25;
  mesh.position.set(x, 0, z);
  if (window.scene) window.scene.add(mesh);
  const marker = buildEnemyAlertMarker(true, '?', 0x7dd7ff);
  marker.visible = true;
  mesh.add(marker);
  const sillyEnemy: any = {
    mesh, type: sillyType, hp: sillyType.baseHp, maxHp: sillyType.baseHp, alive: true,
    isGuardBoss: false, isMimic: true, isSillyMimic: true, wasChasing: false, visionRange: 8.5,
    visionAngle: Math.cos(Math.PI * 0.34), wanderTarget: new THREE.Vector3(x, 0, z),
    wanderTimer: 0, isDiscountSticker: false, chaseSpeedMult: 0.85,
    fleeWhenSpotted: true, fleeSpeedMult: 1.15, rewardCoinMult: coinMult,
    mimicRevealed: true, alertMarkerOn: true,
    displayLevel: rollDisplayLevelForStage(currentStageNo, false)
  };
  enemies.push(sillyEnemy);
  beginEnemySpawnRise(sillyEnemy);
  scheduleSillyMimicEscape(sillyEnemy, mazeSceneGeneration);
}

/**
 * 2026/12/03 追加(db): あほなミミックの逃走タイマー。出現から 9 秒たっても
 * つかまえられなければ、コインをばらまいて逃げていく。戦闘中は逃げない
 * (戦っている最中に消えたらおかしいので、戦闘が終わるまで 2 秒ごとに確認し直す)。
 * 2026/12/26修正(周BY): メニュー・会話の裏でも待ち時間を消費しない
 * (フィールドが止まっている間に逃げて、トーストも裏で終わっていた)。
 * ステージを離れた・倒された場合は何もしない。
 */
function scheduleSillyMimicEscape(e: any, generation: number, waitMs?: number, attemptsLeft: number = 40, chestStateGen?: number): void {
  const delay = (typeof waitMs === 'number') ? waitMs
    : ((typeof SILLY_MIMIC_ESCAPE_MS === 'number') ? SILLY_MIMIC_ESCAPE_MS : 9000);
  // 2026/12/26修正(周DA): 出現時点の宝箱世代を控える(抽出実行でも落ちない形)
  const escapeGen = (typeof chestStateGen === 'number') ? chestStateGen
    : ((typeof chestStateGeneration === 'number') ? chestStateGeneration : -1);
  schedulePortraitHeldTimeout(() => {
    // 置き換え前の逃走コインを置き換え後の冒険へ付けない
    if (typeof chestStateGeneration === 'number' && escapeGen !== chestStateGeneration) return;
    if (typeof mazeSceneGeneration === 'number' && mazeSceneGeneration !== generation) return;
    if (currentMapMode !== 'stage') return;
    if (!e || !e.alive) return;
    if (typeof (window as any).battleState !== 'undefined' && (window as any).battleState) {
      if (attemptsLeft > 0) scheduleSillyMimicEscape(e, generation, 2000, attemptsLeft - 1, escapeGen); // 戦闘が終わるまで待つ
      return;
    }
    e.alive = false;
    beginEnemyMeshFadeOut(e.mesh);
    const coins = (typeof getSillyMimicEscapeCoins === 'function')
      ? getSillyMimicEscapeCoins(currentStageNo)
      : 30 + 5 * (currentStageNo || 1);
    if (typeof window.coins === 'number') window.coins += coins;
    if (typeof window !== 'undefined' && typeof (window as any).recordStageRunCoins === 'function') (window as any).recordStageRunCoins(coins);
    if (typeof window.updateCurrencyUI === 'function') window.updateCurrencyUI();
    if (typeof window.SFX !== 'undefined' && typeof window.SFX.coin === 'function') window.SFX.coin();
    if (typeof window.showToast === 'function') window.showToast(`あほなミミックは コインを ばらまいて 逃げていった！ コイン +${coins}`);
    // 2026/12/26修正(周BY): 逃走コインだけ保存されておらず、直後に再読み込み
    // すると開封記録だけ残ってコインが消えていた。
    if (typeof window.saveGame === 'function') window.saveGame(false);
  }, delay, () => (typeof chestPresentationHeldByMenu === 'function' && chestPresentationHeldByMenu())
    || (typeof window !== 'undefined' && !!(window as any).dialogueOpen));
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
      hideFieldModalFade(box);
      if (btn) btn.onclick = null;
      onDone();
      return;
    }
    const item = queue.shift();
    if (iconEl) { if (item.iconHtml) iconEl.innerHTML = item.iconHtml; else iconEl.textContent = item.icon; }
    if (nameEl) nameEl.textContent = item.label;
    showFieldModalFade(box);
    if (typeof window.SFX !== 'undefined' && typeof window.SFX.fanfare === 'function') window.SFX.fanfare();
  };

  if (btn) {
    btn.onclick = showNext;
  }
  showNext();
}

/**
 * クリアのリザルト表示 (手に入れたもの一覧) だけを出す。
 * 2026/12/06: 島でのお祝い一幕のあとにも同じ表示を使い回すため切り出した。
 * closeLabel を変えられる (島では帰還済みなので「とじる」)。閉じると既定の文言に戻す。
 * 戦利品が空のときは「なかった」旨の1行を出す (宝箱を開けずに帰った場合など)。
 */
function showStageClearResultModal(lootQueue: any[], stageName: string, onClose?: () => void, closeLabel?: string): void {
  const modal        = document.getElementById('stage-clear-modal');
  const listEl        = document.getElementById('stage-clear-loot-list');
  const stageNameEl   = document.getElementById('stage-clear-stagename');
  if (!modal) { if (onClose) onClose(); return; }

  if (stageNameEl) stageNameEl.textContent = stageName || '';
  // 2026/12/11 追加(獲得台帳): 一覧が入場中の獲得全部であることと件数を出す
  const headingEl = document.getElementById('stage-clear-loot-heading');
  if (headingEl) headingEl.textContent = `この入場で手に入れたもの（${lootQueue ? lootQueue.length : 0}件）`;
  if (listEl) {
    listEl.innerHTML = lootQueue && lootQueue.length
      ? lootQueue.map(item =>
          `<div class="stage-clear-loot-row"><span class="stage-clear-loot-icon">${item.iconHtml || item.icon}</span><span>${item.label}</span></div>`
        ).join('')
      : '<div class="stage-clear-loot-row"><span>（この入場で手に入れたものは なかった）</span></div>';
    listEl.scrollTop = 0;
  }
  showFieldModalFade(modal);

  const btn = document.getElementById('btn-stage-clear-close');
  if (btn) {
    btn.textContent = closeLabel || 'しまへ もどる';
    btn.onclick = () => {
      hideFieldModalFade(modal);
      btn.textContent = 'しまへ もどる';
      if (onClose) onClose();
    };
  }
}
if (typeof window !== 'undefined') window.showStageClearResultModal = showStageClearResultModal;

function showStageClearScreen(lootQueue: any[], onClose?: () => void): void {
  showLootRevealQueueThen(lootQueue, () => {
    const stages: any[] = window.STAGES || [];
    const stage = (typeof currentStageNo === 'number') ? stages.find(s => s.no === currentStageNo) : null;
    showStageClearResultModal(lootQueue, stage ? stage.name : '', onClose);
  });
}

/* ---------------------------------------------------------
   宝箱を開けるモーション (2026/07/26 追加)
--------------------------------------------------------- */
let openingChestAnims: any[] = [];
let chestSparkleAnims: any[] = [];
let chestSpawnRiseAnims: any[] = [];
const CHEST_SPAWN_RISE_MS = 450;
/** 途中出現の宝箱の大きさ。両端で速度0、終わりは等倍(判定・報酬は即時) */
function chestSpawnRiseScale01(t: number): number {
  // loop56: 沈み込み0.35でも本体の天面(高さ0.084)と目印マーカー
  // (高さ0.28・半径0.056)が scale0.35 で二値出現していたため、
  // 最初の1/4だけ包絡を掛ける(t>=0.25・終端1・450ms・判定は不変)
  return Math.max(0.001,
    (0.35 + 0.65 * fieldSmooth01(t)) * fieldSmooth01(Math.max(0, t) / 0.25));
}
/** 途中出現の宝箱の沈み込み。終わりは従来の高さ0 */
function chestSpawnRiseSinkY(t: number): number {
  return -(1 - fieldSmooth01(t)) * 0.35;
}
function beginChestSpawnRise(mesh: any): void {
  if (!mesh || !mesh.scale || !mesh.position) return;
  const s0 = chestSpawnRiseScale01(0);
  mesh.scale.set(s0, s0, s0);
  mesh.position.y = chestSpawnRiseSinkY(0);
  chestSpawnRiseAnims.push({ mesh, elapsedMs: 0, duration: CHEST_SPAWN_RISE_MS });
}
/**
 * 開封きらめきの濃さ。2026/12/16 修正(モーション点検ループ21):
 * 濃さ1・等倍で二値出現していた。最初の15%で入り、頂点1と
 * 終わり0・長さ500msは従来どおり。
 */
function chestSparkleOpacity01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  const inK = fieldSmooth01(c / 0.15);
  // loop44: 土煙と同じく線形の尾を包絡にし、頂点1・中間(0.575で0.5)・
  // 終端0・500msは不変のまま両端の速度跳びを消す
  return inK * (1 - fieldSmooth01((c - 0.15) / 0.85));
}
/** 開封きらめきの大きさ。入りだけ小さくし、包絡明け以降は従来線(1+t*3.2) */
function chestSparkleScale01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  const inK = fieldSmooth01(c / 0.15);
  return (1 + c * 3.2) * (0.35 + 0.65 * inK);
}

function triggerChestOpenAnimation(chest: any): void {
  const hinge = chest.mesh.userData.lidHinge;
  // 金の宝箱・ボス報酬箱の蓋はショーケース側で開ける (二重に回さない)
  if (hinge && !chest.mesh.userData.goldenShowcaseOwnsLid) {
    openingChestAnims.push({ hinge, elapsedMs: 0, duration: 550 });
  }

  const sparkle = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0 })
  );
  sparkle.scale.setScalar(chestSparkleScale01(0));
  sparkle.position.copy(chest.mesh.position);
  sparkle.position.y += 1.3;
  if (window.scene) window.scene.add(sparkle);
  // 2026/12/16 修正(モーション点検ループ13): 蓋もきらめきも実時間・独自
  // rAFではなくメインループの dt 積算で進める。縦持ち中はメインループが
  // 止まるため、開封演出だけが裏で終わってしまうことがなくなる。
  // 長さ(蓋550ms・きらめき500ms)は従来どおり。
  chestSparkleAnims.push({ sparkle, elapsedMs: 0, duration: 500 });
}

/** 場面切替で開封アニメを片付ける。きらめきは装飾リストに無く、
 *  500ms以内に場面が変わると次の場面に浮いたまま残っていたため、
 *  除去と破棄まで行う(蓋・せり上がりは宝箱側の片付けに任せ参照だけ捨てる) */
function clearChestAnimations(): void {
  for (const a of chestSparkleAnims) {
    if (window.scene && a.sparkle) window.scene.remove(a.sparkle);
    if (a.sparkle && typeof disposeStageGeometry === 'function') disposeStageGeometry(a.sparkle);
  }
  chestSparkleAnims = [];
  openingChestAnims = [];
  chestSpawnRiseAnims = [];
}

/** 毎フレーム呼び出して、開封中の宝箱のふた・きらめきアニメを進める */
function updateChestAnimations(dt: number = 0): void {
  const stepMs = Math.max(0, Math.min(dt || 0, 0.1)) * 1000;
  if (chestSpawnRiseAnims.length) {
    chestSpawnRiseAnims = chestSpawnRiseAnims.filter(a => {
      a.elapsedMs += stepMs;
      const t = Math.min(1, a.elapsedMs / a.duration);
      const s = chestSpawnRiseScale01(t);
      if (a.mesh.scale) a.mesh.scale.set(s, s, s);
      if (a.mesh.position) a.mesh.position.y = chestSpawnRiseSinkY(t);
      return t < 1;
    });
  }
  if (openingChestAnims.length) {
    openingChestAnims = openingChestAnims.filter(a => {
      a.elapsedMs += stepMs;
      const t = Math.min(1, a.elapsedMs / a.duration);
      const eased = 1 - Math.pow(1 - t, 3);
      a.hinge.rotation.x = -eased * 2.05;
      return t < 1;
    });
  }
  if (chestSparkleAnims.length) {
    chestSparkleAnims = chestSparkleAnims.filter(a => {
      a.elapsedMs += stepMs;
      const t = a.elapsedMs / a.duration;
      if (t >= 1) {
        if (window.scene) window.scene.remove(a.sparkle);
        if (typeof window.disposeModel === 'function') window.disposeModel(a.sparkle);
        return false;
      }
      a.sparkle.scale.setScalar(chestSparkleScale01(t));
      a.sparkle.material.opacity = chestSparkleOpacity01(t);
      return true;
    });
  }
}

/**
 * 2026/12/03 追加(dc): 2かいへの階段(kind: 'stairs')の3Dモデル。
 * ボス用の門(柱2本+梁+扉)ではなく、段差のある階段+手すり+上向きの矢印。
 * 幅2.2・奥行き2.0・高さ2.5で、門と同じ場所に置ける(近づいたときの確認ダイアログの
 * 判定は位置ベースなのでそのまま使える)。向きは門と同じ(手前が+Z・奥が-Zで上がる)。
 * 2026/12/04 修正: 最上段は地面から天面まで丸ごと青い箱だったため、正面からは
 * 青い面が階段の上部を横切って見え、側面にも青い板がはみ出して見えた
 * (ユーザー報告「階段とゲートが重なっている」)。最上段も他の段と同じ色にし、
 * 青は天面に乗せる薄い板(踊り場の目印)だけに残した。
 */
function buildStairsGate(): any {
  const gate = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({ color: 0x4a3028, flatShading: true });
  const stepMat = new THREE.MeshStandardMaterial({ color: 0x6b4a35, flatShading: true });
  // 段: 5段、手前が低く奥が高い。1段の高さ0.5・奥行き0.4。
  const stepCount = 5;
  const stepDepth = 0.4;
  const stepHeight = 0.5;
  for (let i = 0; i < stepCount; i++) {
    const h = stepHeight * (i + 1);
    const step = new THREE.Mesh(new THREE.BoxGeometry(2.2, h, stepDepth), stepMat);
    step.position.set(0, h / 2, 0.8 - i * stepDepth);
    step.castShadow = true;
    gate.add(step);
  }
  // 踊り場(2026/12/08 変更): 階段とゲートを分ける。最上段の奥に木の踊り場を
  // 延ばし、その先に独立したゲート(柱+梁+光る面)を置く。青はゲート側だけ。
  const landingMat = new THREE.MeshStandardMaterial({ color: 0x7a563c, flatShading: true });
  const landing = new THREE.Mesh(new THREE.BoxGeometry(2.2, stepHeight * stepCount, 0.5), landingMat);
  landing.position.set(0, (stepHeight * stepCount) / 2, -1.25);
  landing.castShadow = true;
  gate.add(landing);
  // ゲート: 踊り場の奥に立つ門。柱2本+梁+光る面で、階段とは別の物として見せる
  const gateZ = -1.6;
  const gateBaseY = stepHeight * stepCount; // 2.5
  [-1.0, 1.0].forEach(x => {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.2, 0.22), stone);
    post.position.set(x, gateBaseY + 1.1, gateZ);
    post.castShadow = true;
    gate.add(post);
  });
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.28, 0.26), stone);
  lintel.position.set(0, gateBaseY + 2.35, gateZ);
  lintel.castShadow = true;
  gate.add(lintel);
  const portal = new THREE.Mesh(
    new THREE.PlaneGeometry(1.8, 2.2),
    new THREE.MeshBasicMaterial({ color: 0x6fd0ff, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false }),
  );
  portal.position.set(0, gateBaseY + 1.1, gateZ);
  gate.add(portal);
  // 2026/12/08 追加: 内側の明るい面を重ねて「窓」ではなく光る入口に見せる
  const portalCore = new THREE.Mesh(
    new THREE.PlaneGeometry(1.15, 1.7),
    new THREE.MeshBasicMaterial({ color: 0xcfefff, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }),
  );
  portalCore.position.set(0, gateBaseY + 1.05, gateZ + 0.02);
  gate.add(portalCore);
  // 手すり: 両側に斜めの板(手前が低く奥が高い)。角度は段の鼻先の線と同じ
  // (1段目上面0.5→5段目上面2.5、奥行き2.0で上がり幅2.0なので45°)。
  const railRise = stepHeight * (stepCount - 1); // 2.0
  const railRun = stepDepth * stepCount;         // 2.0
  const railAngle = Math.atan2(railRise, railRun);
  const railLen = Math.hypot(railRise, railRun) + 0.2;
  const railCenterY = (stepHeight + stepHeight * stepCount) / 2 + 0.9; // 段の鼻先の中間1.5 + 0.9
  [-1.15, 1.15].forEach(x => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, railLen), stone);
    rail.position.set(x, railCenterY, 0);
    rail.rotation.x = railAngle;
    rail.castShadow = true;
    gate.add(rail);
    // 手すりを支える柱(手前側・奥側)。手すりの線まで届く高さにする。
    const postFront = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.5, 0.16), stone);
    postFront.position.set(x, 0.75, 0.9);
    postFront.castShadow = true;
    gate.add(postFront);
    const postBack = new THREE.Mesh(new THREE.BoxGeometry(0.16, 3.3, 0.16), stone);
    postBack.position.set(x, 1.65, -0.9);
    postBack.castShadow = true;
    gate.add(postBack);
  });
  // 上向きの矢印(青く光る円錐): ゲートの上に浮かぶ目印。門の丸い看板の代わり。
  const arrow = new THREE.Mesh(
    new THREE.ConeGeometry(0.3, 0.6, 4),
    new THREE.MeshBasicMaterial({ color: 0x6fd0ff }),
  );
  arrow.position.set(0, gateBaseY + 3.0, gateZ);
  arrow.rotation.y = Math.PI / 4;
  gate.add(arrow);
  return gate;
}

function buildBossGate(kind: string = 'boss', warning?: string): any {
  if (kind === 'stairs') return buildStairsGate();
  // 2026/12/13追加: 裏ボスの赤いゲート(kind='hidden' / 'dragon')は扉も目印も赤く光る
  const isHiddenGate = kind === 'hidden' || kind === 'dragon';
  const gate = new THREE.Group();
  const stone  = new THREE.MeshStandardMaterial({ color: isHiddenGate ? 0x2a1418 : 0x4a3028, flatShading: true });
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
  // 2026/12/17 変更(ユーザー指示): 通常のボスゲートにあった黄色い扉と
  // 黄色い丸い看板は削除した。石の柱と梁だけの開いた門になり、
  // 「ゲートに入る→ボスのいるフィールドへ移動する」流れが見える。
  // 裏ボスの赤いゲートだけは警告の意味を持つため、赤い扉と目印を残す。
  if (isHiddenGate) {
    const red = new THREE.MeshStandardMaterial({ color: 0xc0271b, emissive: 0x7a0d05, emissiveIntensity: 0.85, flatShading: true });
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.8, 2.5, 0.18), red);
    door.position.set(0, 1.25, 0.12);
    door.castShadow = true;
    gate.add(door);
    const sign = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 10), new THREE.MeshBasicMaterial({ color: 0xff3b2a }));
    sign.position.set(0, 3.55, 0);
    gate.add(sign);
  }
  // 2026/12/13追加: 裏ボスゲートには推奨レベルを赤く表示する(警告)
  if (isHiddenGate && warning) {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 512; canvas.height = 128;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = 'rgba(40,4,4,0.88)';
        ctx.beginPath();
        if (typeof (ctx as any).roundRect === 'function') (ctx as any).roundRect(6, 14, 500, 100, 24);
        else ctx.rect(6, 14, 500, 100);
        ctx.fill();
        ctx.strokeStyle = '#ff3b2a'; ctx.lineWidth = 6; ctx.stroke();
        ctx.fillStyle = '#ff5040';
        ctx.font = 'bold 54px sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(warning, 256, 66, 480);
        const tex = new THREE.CanvasTexture(canvas);
        const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
        label.position.set(0, 4.35, 0);
        label.scale.set(3.4, 0.85, 1);
        label.name = 'hidden-gate-warning';
        gate.add(label);
      }
    } catch (e) { /* 表示が付けられなくてもゲート自体は出す */ }
  }
  return gate;
}

interface BossGateOptions {
  kind?: string;
  label?: string;
  desc?: string;
  warning?: string; // 2026/12/13追加: 裏ボスゲートの赤い警告表示(推奨レベル99など)
  appear?: boolean; // 2026/12/13追加: 地面からゴゴゴとせり上がる出現演出
  bossAhead?: boolean; // 見た目は階段でも先がボス戦(S12ボス門・S9衛兵アリーナ)なら門前警告を出す
  entryBlocked?: () => boolean;
  entryBlockedMessage?: string;
  nextAction?: () => void;
}

/**
 * 2026/12/13追加: 赤いゲート出現演出の姿勢(進行度0〜1)。
 * 地面の下から、段階的にガタガタ震えながらせり上がる。
 * 完了時は y=0・横ずれ0 にぴたりと戻る。
 */
function bossGateAppearPose(progress: number): { y: number; jitterX: number; done: boolean } {
  const p = Math.max(0, Math.min(1, progress));
  if (p >= 1) return { y: 0, jitterX: 0, done: true };
  // 3段の「ゴッ、ゴッ、ゴッ」とした上がり方にするため、緩やかな
  // イージングに段差を少し混ぜる。
  const eased = 1 - Math.pow(1 - p, 2.2);
  const stepped = Math.floor(eased * 12) / 12;
  const rise = eased * 0.72 + stepped * 0.28;
  return {
    y: -3.9 * (1 - rise),
    jitterX: Math.sin(p * 46) * 0.045 * (1 - p),
    done: false,
  };
}
(window as any).bossGateAppearPose = bossGateAppearPose;

/**
 * 赤いゲート出現の土煙の進み具合 (2026/12/16 追加・モーション点検ループ42)。
 * 広がり・高さ・大きさ・濃さが進行度に線形で、出現開始と除去の瞬間に
 * 速度が跳んでいた(濃さ-0.14/秒・大きさ+0.48/秒が急に0)。
 * 両端で速度0の包絡にする(出現時間・終端値・除去時刻は不変)。
 */
function bossGateDust01(progress: number): number {
  const p = Math.max(0, Math.min(1, progress));
  return p * p * (3 - 2 * p);
}
/**
 * 赤いゲート土煙の濃さ。2026/12/16 修正(モーション点検ループ45):
 * 従来は 0.34*(1-dustP)+0.05 で、除去の瞬間に濃さ0.05のまま
 * 二値で消えていた。開始0.39・中間(進行0.5で0.22)は従来どおりで、
 * 終端だけ0へ寄せる(出現時間・除去時刻は不変)。
 */
function bossGateDustOpacity01(progress: number): number {
  const u = 1 - bossGateDust01(progress);
  return 0.49 * u - 0.1 * u * u;
}

/**
 * 出現演出中の赤いゲートを進める(main.ts のフィールド分岐から呼ぶ)。
 * 2026/12/16 修正(モーション点検ループ12): Date.now実時間だと会話・
 * メニュー・戦闘で止まっている間にせり上がりの山場を飛ばしていた。
 * dt積算にし、中間の地鳴りも積算1100msで鳴らす(出現条件・位置・判定不変)。
 */
function updateBossGateAppearance(dt: number = 0): void {
  if (!bossGate || !bossGate.appearing || !bossGate.mesh) return;
  const gate = bossGate;
  const duration = gate.appearDurationMs || 2400;
  gate.appearElapsedMs = (gate.appearElapsedMs || 0) + Math.max(0, Math.min(dt || 0, 0.1)) * 1000;
  if (!gate.appearMidSoundPlayed && gate.appearElapsedMs >= 1100) {
    gate.appearMidSoundPlayed = true;
    if (typeof window.SFX !== 'undefined' && typeof window.SFX.collapse === 'function') window.SFX.collapse();
  }
  const progress = gate.appearElapsedMs / duration;
  const pose = bossGateAppearPose(progress);
  gate.mesh.position.set(gate.x! + pose.jitterX, pose.y, gate.z!);
  if (gate.appearDust) {
    const dustP = bossGateDust01(progress); // loop42: 線形の両端速度跳びを包絡で消す
    gate.appearDust.children.forEach((puff: any, i: number) => {
      const spread = 0.6 + dustP * 1.5;
      // 初期配置と同じくゲート座標を加える(加えないと土煙が原点付近へ跳ぶ)
      puff.position.x = gate.x! + puff.userData.baseX * spread;
      puff.position.z = gate.z! + puff.userData.baseZ * (0.5 + dustP);
      puff.position.y = 0.18 + dustP * 0.55 + (i % 3) * 0.08;
      const s = (0.55 + dustP * 1.15) * puff.userData.baseScale;
      puff.scale.set(s, s * 0.55, s);
      if (puff.material) puff.material.opacity = bossGateDustOpacity01(progress); // loop45: 除去時の濃さ0.05残りを解消
    });
  }
  if (pose.done) {
    gate.appearing = false;
    gate.mesh.position.set(gate.x!, 0, gate.z!);
    if (gate.appearDust) {
      if (window.scene) window.scene.remove(gate.appearDust);
      if (typeof disposeStageGeometry === 'function') disposeStageGeometry(gate.appearDust);
      gate.appearDust = null;
    }
    // せり上がり切った合図に低い衝撃音と小さな揺れを重ねる
    if (typeof window.SFX !== 'undefined' && typeof window.SFX.hitBig === 'function') window.SFX.hitBig();
    if (typeof (window as any).triggerFieldRumble === 'function') (window as any).triggerFieldRumble(450);
  }
}
(window as any).updateBossGateAppearance = updateBossGateAppearance;

function spawnBossGate(x: number, z: number, opts: BossGateOptions = {}): void {
  const kind = opts.kind || 'boss';
  const mesh = buildBossGate(kind, opts.warning);
  // 2026/12/13追加: 裏ボスの赤いゲートは地面の下からゴゴゴとせり上がる
  const appearing = !!opts.appear && (kind === 'hidden' || kind === 'dragon');
  mesh.position.set(x, appearing ? bossGateAppearPose(0).y : 0, z);
  if (window.scene) window.scene.add(mesh);
  stageDecorations.push(mesh);
  // 2026/12/08 修正: ゲートの面に当たり判定を置き、確認を断ったあとに
  // すり抜けて裏側へ行けないようにする (階段の裏に挟まる実機報告)
  if (typeof mazeWallColliders !== 'undefined') {
    if (kind === 'stairs') {
      mazeWallColliders.push({ minX: x - 1.3, maxX: x + 1.3, minZ: z - 1.8, maxZ: z - 1.45 });
    } else {
      mazeWallColliders.push({ minX: x - 1.1, maxX: x + 1.1, minZ: z - 0.05, maxZ: z + 0.3 });
    }
  }
  let appearDust: any = null;
  if (appearing) {
    // 足元の土煙。演出が終わったら updateBossGateAppearance が片付ける。
    appearDust = new THREE.Group();
    for (let i = 0; i < 16; i++) {
      const puff = new THREE.Mesh(
        new THREE.SphereGeometry(0.34, 10, 8),
        new THREE.MeshBasicMaterial({ color: 0x8a6a58, transparent: true, opacity: 0.36, depthWrite: false }),
      );
      const angle = (i / 16) * Math.PI * 2;
      puff.userData.baseX = Math.cos(angle) * 1.55;
      puff.userData.baseZ = Math.sin(angle) * 0.55;
      puff.userData.baseScale = 0.75 + (i % 4) * 0.16;
      puff.position.set(x + puff.userData.baseX * 0.6, 0.18, z + puff.userData.baseZ * 0.5);
      appearDust.add(puff);
    }
    if (window.scene) window.scene.add(appearDust);
    stageDecorations.push(appearDust);
    // 地鳴りの音と画面の小さな揺れ(設定の「画面のゆれ」は triggerFieldRumble 側で尊重)
    if (typeof window.SFX !== 'undefined' && typeof window.SFX.collapse === 'function') window.SFX.collapse();
    if (typeof (window as any).triggerFieldRumble === 'function') (window as any).triggerFieldRumble(2400);
    // 中間の地鳴りは updateBossGateAppearance がdt積算1100msで鳴らす
  }
  bossGate = {
    mesh, x, z, triggered: false, promptOpen: false, promptAnswered: false,
    kind,
    label: opts.label || 'ボスの間へ すすみますか？',
    desc:  opts.desc  || 'この先に入ると、たおすまで もどれません',
    warning: opts.warning,
    appearing,
    appearElapsedMs: appearing ? 0 : undefined,
    appearDurationMs: appearing ? 2400 : undefined,
    appearMidSoundPlayed: false,
    appearDust,
    bossAhead: !!opts.bossAhead,
    entryBlocked: opts.entryBlocked,
    entryBlockedMessage: opts.entryBlockedMessage,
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
    // 2026/12/03 修正(第1周QA): 追従2体目が南の壁の外に出ていた
    // (町の村: z=14.6/壁14、小さな村: z=7.1/壁6.5)。壁の内側 0.9 で止める。
    fieldPartyModels.forEach((m, i) => {
      m.position.set(startX, 0, Math.min(startZ + 1.3 * (i + 1), half - 0.9));
    });

    decorateVillageVariation(stageNo, half);
    if (typeof opts.decorateFn === 'function') opts.decorateFn(startX, startZ, half);
    if (useTown) buildVillageTown(stageNo, half);

    // 2026/12/10 修正(ステージ5から進めない実機報告): 丸い村では外周の壁
    // ブロック(1.6角)が北側でゲート中心から0.7しか離れず、階段の踊り場に
    // 立てる場所が無かった。丸い村ではゲートを少し南へ移して踊り場を確保する。
    // 村の壁メッシュは非表示で柵もゲート前は切れているため見た目の食い込みはない。
    const villageGateZ = (useTown && vtShape === 'round') ? -(half - 2.4) : -(half - 1.5);
    spawnBossGate(0, villageGateZ, {
      kind:  'stairs',
      label: 'ダンジョンへ すすみますか？',
      desc:  'この先が本来の探索エリアです',
      nextAction: opts.enterDungeon,
    });

    // 2026/12/12 追加: 壁や丸障害物との細い隙間(くぼみポケット)を作る当たり判定を外す
    pruneVillageSlitObstacles();
    // 2026/12/09 追加: 飾りが入口・宝箱・村人・ゲートへの道を塞いでいないか最終確認する
    if (useTown) ensureVillageDecorReachability(half);
  });
}

/** 村の飾り(当たり判定つき)の一覧。到達確認で塞いでいたら取り除くために保持する */
let villageVariationDecors: { group: any; obstacle: { x: number; z: number; r: number } }[] = [];

/**
 * 2026/12/09 追加(実機報告: おばばの家を出た直後に詰まる/宝箱に届かない):
 * 村の飾りが入口や宝箱への道を塞いでいないかを、実際の当たり判定で経路探索して確認する。
 * 塞いでいる飾りがあれば後ろから取り除く(飾りは見た目だけなので、無くなっても進行に影響しない)。
 * 判定は test_village_reach.js と同じ条件(障害物0.5/壁0.4、格子0.3)。
 */
function ensureVillageDecorReachability(half: number): void {
  if (!window.scene) return;
  if (typeof checkCollision !== 'function' || typeof collidesWithWalls !== 'function') return;
  const blocked = (x: number, z: number): boolean => collidesWithWalls(x, z, 0.4) || checkCollision(x, z, 0.5);
  const step = 0.3, lim = half + 0.2, N = Math.round(lim * 2 / step) + 1;
  const idx = (x: number, z: number): [number, number] => [Math.round((x + lim) / step), Math.round((z + lim) / step)];
  const computeSeen = (): Uint8Array => {
    const seen = new Uint8Array(N * N);
    const [i0, j0] = idx(0, half - 2);
    if (i0 < 0 || j0 < 0 || i0 >= N || j0 >= N) return seen;
    seen[i0 * N + j0] = 1;
    const q: [number, number][] = [[i0, j0]];
    while (q.length) {
      const [i, j] = q.pop()!;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const a = i + di, b = j + dj;
        if (a < 0 || b < 0 || a >= N || b >= N || seen[a * N + b]) continue;
        if (blocked(a * step - lim, b * step - lim)) continue;
        seen[a * N + b] = 1; q.push([a, b]);
      }
    }
    return seen;
  };
  const reach = (seen: Uint8Array, x: number, z: number, r: number): boolean => {
    for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) {
      if (seen[a * N + b] && Math.hypot(a * step - lim - x, b * step - lim - z) <= r) return true;
    }
    return false;
  };
  const allReachable = (seen: Uint8Array): boolean => {
    const targets: any[] = (typeof vtTargets !== 'undefined' && Array.isArray(vtTargets)) ? vtTargets : [];
    for (const t of targets) if (t.x < 30 && !reach(seen, t.x, t.z, t.r - 0.1)) return false;
    const chestList: any[] = (typeof chests !== 'undefined' && Array.isArray(chests)) ? chests : [];
    for (const c of chestList) if (c.mesh && c.mesh.position.x < 30 && !reach(seen, c.mesh.position.x, c.mesh.position.z, 1.3)) return false;
    const npcs: any[] = (typeof villagerNPCs !== 'undefined' && Array.isArray(villagerNPCs)) ? villagerNPCs : [];
    for (const v of npcs) if (v.mesh && v.mesh.position.x < 30 && !reach(seen, v.mesh.position.x, v.mesh.position.z, 1.6)) return false;
    if (typeof bossGate !== 'undefined' && bossGate && bossGate.x !== null && bossGate.z !== null
      && !reach(seen, bossGate.x, bossGate.z, 1.9)) return false;
    // 2026/12/10 追加: 階段ゲートは「近くまで歩ける」だけでは足りず、確認
    // ダイアログの出る上段(高さ2.0以上)まで実際に立てることが必要。
    // ゲート中心から1.9以内だけを見ていたため、丸い村の踊り場に届かない
    // 詰みを見逃していた。飾りが階段の上段を塞いでいたら取り除く。
    if (typeof bossGate !== 'undefined' && bossGate && bossGate.kind === 'stairs') {
      let topReachable = false;
      for (let a = 0; a < N && !topReachable; a++) for (let b = 0; b < N; b++) {
        if (seen[a * N + b] && stairsGateAtTop(a * step - lim, b * step - lim)) { topReachable = true; break; }
      }
      if (!topReachable) return false;
    }
    return true;
  };
  const removeDecor = (d: { group: any; obstacle: { x: number; z: number; r: number } }): void => {
    window.scene!.remove(d.group);
    const gi = stageDecorations.indexOf(d.group);
    if (gi >= 0) stageDecorations.splice(gi, 1);
    const oi = obstacles.indexOf(d.obstacle as any);
    if (oi >= 0) obstacles.splice(oi, 1);
    // ループ31: 装飾リストからも外すため場面片付けに掛からず、形状・
    // 素材(飾り専用)が残っていた。除去と同時に破棄する
    if (typeof disposeStageGeometry === 'function') disposeStageGeometry(d.group);
  };
  while (villageVariationDecors.length > 0 && !allReachable(computeSeen())) {
    removeDecor(villageVariationDecors.pop()!);
  }
}

/**
 * 2026/12/12 追加(実プレイ検証で確定: 村の柵角ポケットで脱出不能):
 * 壁や他の丸障害物との間に細い隙間(通行幅0以上0.5未満)を作る当たり判定を外す。
 * 隙間先のくぼみに入り込んで出られなくなるポケット防止。村の飾り(variation)は
 * 見た目ごと取り除き、それ以外(街灯・花だん・たる・掲示板・家の中の小物など)は
 * 当たり判定だけ外す(見た目は残る)。水たまり(r2.4)は歩けると不自然なので対象外
 * (配置側で通行幅を確保済み)。建物は飾り配置後に建つため、村の組み立て完了後に
 * setupStageVillage から呼ぶ(町の村・小さい村の両方)。
 */
function pruneVillageSlitObstacles(): void {
  if (!window.scene) return;
  const createsSlit = (ob: { x: number; z: number; r: number }): boolean => {
    for (const w of mazeWallColliders) {
      const dx = ob.x - Math.max(w.minX, Math.min(ob.x, w.maxX));
      const dz = ob.z - Math.max(w.minZ, Math.min(ob.z, w.maxZ));
      const passage = Math.hypot(dx, dz) - (ob.r + 0.5) - 0.4;
      if (passage >= 0 && passage < 0.5) return true;
    }
    for (const o of obstacles) {
      if (o === (ob as any)) continue;
      const passage = Math.hypot(ob.x - o.x, ob.z - o.z) - (ob.r + 0.5) - (o.r + 0.5);
      if (passage >= 0 && passage < 0.5) return true;
    }
    return false;
  };
  for (let i = villageVariationDecors.length - 1; i >= 0; i--) {
    if (createsSlit(villageVariationDecors[i]!.obstacle)) {
      const d = villageVariationDecors.splice(i, 1)[0]!;
      window.scene.remove(d.group);
      const gi = stageDecorations.indexOf(d.group);
      if (gi >= 0) stageDecorations.splice(gi, 1);
      const oi = obstacles.indexOf(d.obstacle as any);
      if (oi >= 0) obstacles.splice(oi, 1);
      // ループ31: 到達保証側の除去と同じく、形状・素材まで破棄する
      if (typeof disposeStageGeometry === 'function') disposeStageGeometry(d.group);
    }
  }
  for (let guard = 0; guard < 1000; guard++) {
    const idx = obstacles.findIndex((o) => o.r < 2 && createsSlit(o));
    if (idx < 0) break;
    obstacles.splice(idx, 1);
  }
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
  // 2026/12/09 修正(実機報告: おばばの家を出た直後に詰まる): 飾りの当たり判定半径と
  // プレイヤー半径(0.5)を余白に含める。従来は飾りの中心だけ見ていたため、屋台(r0.85)が
  // 入口の脇1.92に置かれて入口前のポケットを塞いだり、隠し宝箱の脇2.24で宝箱への道を
  // 塞いだりした。最終保証は setupStageVillage 末尾の到達確認(ensureVillageDecorReachability)。
  const decorBlocked = (x: number, z: number, decorR: number): boolean => {
    // 2026/12/12 追加: 壁との間に細い隙間(通行幅0以上0.5未満)を作る位置は避ける
    // (くぼみポケット防止。建物との隙間は pruneVillageSlitObstacles で最終確認)
    for (const w of mazeWallColliders) {
      const dx = x - Math.max(w.minX, Math.min(x, w.maxX));
      const dz = z - Math.max(w.minZ, Math.min(z, w.maxZ));
      const passage = Math.hypot(dx, dz) - (decorR + 0.5) - 0.4;
      if (passage >= 0 && passage < 0.5) return true;
    }
    if (Math.abs(x) < 2.2 + decorR && z > -half - 0.5 && z < -half + 3.4 + decorR) return true; // 北のゲートの前
    if (Math.hypot(x, z - (half - 2)) < 2.2 + decorR) return true;               // プレイヤーの開始位置のまわり
    for (const p of placedDecors) if (Math.hypot(x - p.x, z - p.z) < 1.6 + decorR) return true; // すでに置いた飾りのそば
    if (!vtLayout) return false;
    for (const b of vtLayout.buildings) {
      if (Math.abs(x - b.x) < b.w / 2 + 1.15 + decorR && Math.abs(z - b.z) < b.d / 2 + 1.15 + decorR) return true; // 建物(少し余裕を持たせる)
      const fz = b.z + b.d / 2;                                                  // 建物の入口前(入口〜出た先の位置)
      if (Math.abs(x - b.x) < 1.9 + decorR + 0.5 && z > fz - 0.3 - decorR && z < fz + 3.2 + decorR) return true;
    }
    const pts: [number, number][] = [vtLayout.barrel, vtLayout.hiddenChest, vtLayout.board, vtLayout.child];
    // たる・隠し宝箱・かんばん・子ども: 宝箱の到達半径1.3+プレイヤー0.5+余白0.3 を確保する
    for (const p of pts) if (Math.hypot(x - p[0], z - p[1]) < decorR + 2.1) return true;
    if (vtShapeStr === 'L' && Math.hypot(x - 11.0, z + 2.0) < 3.4) return true;  // L字の村の港の水たまり
    return false;
  };
  const placedDecors: { x: number; z: number }[] = [];
  villageVariationDecors = [];
  for (let i = 0; i < count; i++) {
    const decorR = (i + stageNo) % 3 === 0 ? 0.85 : (i + stageNo) % 3 === 1 ? 0.5 : 0.45;
    const angle = ((i + 0.5) / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.32;
    const radius = Math.max(5.2, half - 1.5 - Math.random() * 1.4);
    let placed: { x: number; z: number; a: number } | null = null;
    for (const off of [0, 0.9, -0.9, 1.8, -1.8, 2.7, -2.7]) {
      const a = angle + off;
      const px = Math.cos(a) * radius, pz = Math.sin(a) * radius;
      if (!decorBlocked(px, pz, decorR)) { placed = { x: px, z: pz, a }; break; }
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
      const ob85 = { x, z, r: 0.85 }; obstacles.push(ob85); villageVariationDecors.push({ group, obstacle: ob85 }); // 屋台は通り抜けられないようにする
    } else if ((i + stageNo) % 3 === 1) {
      // 村の目印になる木箱/植木。小さくして歩行ルートから外す。
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.58, 0.58), makeMat(colors.main));
      box.position.y = 0.29; group.add(box);
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.45, 8, 6), makeMat(colors.accent, colors.accent));
      leaf.position.y = 0.88; group.add(leaf);
      addGroup(group, x, z, ang);
      const ob50 = { x, z, r: 0.5 }; obstacles.push(ob50); villageVariationDecors.push({ group, obstacle: ob50 }); // 木箱/植木は通り抜けられないようにする
    } else {
      // 小さな食材バスケット。村に「何かを探しに来た」感じを足す。
      const basket = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.1, 8, 16), makeMat(colors.main));
      basket.rotation.x = Math.PI / 2; basket.position.y = 0.22; group.add(basket);
      [-0.18, 0.18].forEach(px => {
        const food = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), makeMat(colors.accent, colors.accent));
        food.position.set(px, 0.4, 0); group.add(food);
      });
      addGroup(group, x, z, ang);
      const ob45 = { x, z, r: 0.45 }; obstacles.push(ob45); villageVariationDecors.push({ group, obstacle: ob45 }); // かごは通り抜けられないようにする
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
  // 2026/12/11 修正(実機報告): ステージ9は手作りアリーナで迷路グリッド座標が
  // アリーナの実座標と対応しないため、ランドマークが壁の外(15,-15)に置かれていた。
  // 紋章がステージの目印を兼ねるので、ランドマークは置かない。
  if (stageNo === 9) return;

  const cell = typeof window.CELL === 'number' ? window.CELL : 4;
  // 2026/12/09 変更(Phase 0): 固定座標が配置台帳で確保済み・歩行不可なら、近くの空きセルへずらす
  let landmarkR = Math.max(1, Math.floor(rows * 0.2));
  let landmarkC = Math.max(1, cols - 2);
  if (typeof currentPlacementLedger !== 'undefined' && currentPlacementLedger) {
    const picked = currentPlacementLedger.pickNear('landmark', landmarkR, landmarkC);
    if (picked) { landmarkR = picked.r; landmarkC = picked.c; }
  }
  const x = cellToWorldX(landmarkC);
  const z = cellToWorldZ(landmarkR);
  const group = new THREE.Group();
  group.userData.isStageLandmark = true;
  group.position.set(x, 0, z);

  const baseColors: Record<number, number> = {
    1: 0xffb36b, 2: 0xe8c58a, 3: 0xf05c74, 4: 0x4fa8bd, 5: 0x9be8ff,
    6: 0x4a9eb4, 7: 0xe35b2d, 8: 0xd99a45, 9: 0xb34d5a, 11: 0x8e62d1,
    12: 0x6fc59b, 13: 0xe77d70, 14: 0x9fe3ff, 15: 0xe8a34a, 16: 0xff6a4a, 17: 0x7fe07a,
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
    case 13: { // 桜餅：焼き芋の断面
      // Three.js r128にはCapsuleGeometryがないため、球体を伸ばして代用する。
      const potato = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), new THREE.MeshStandardMaterial({ color: 0xa84b3a, flatShading: true }));
      potato.rotation.z = Math.PI / 2.3; potato.scale.set(1.5, 0.72, 0.72); potato.position.y = 0.55; potato.castShadow = true; group.add(potato);
      const glow = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshStandardMaterial({ color: 0xffc36c, emissive: 0xff6a2d, emissiveIntensity: 0.4 }));
      glow.position.set(0, 0.58, 0.2); group.add(glow); break;
    }
    case 14: { // 雪国: 大きな氷の結晶と雪だまり
      const crystal = new THREE.Mesh(new THREE.ConeGeometry(0.34, 1.25, 6), accentMat);
      crystal.position.y = 0.85; crystal.castShadow = true; group.add(crystal);
      [-0.45, 0.45].forEach(px => {
        const sub = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.75, 6), accentMat);
        sub.position.set(px, 0.58, 0.12); sub.rotation.z = px > 0 ? -0.3 : 0.3; sub.castShadow = true; group.add(sub);
      }); break;
    }
    case 15: { // 砂漠: 干し柿の串
      addMesh(new THREE.SphereGeometry(0.34, 10, 8), 0.62, 1);
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.3, 8), new THREE.MeshStandardMaterial({ color: 0x8f5d2d }));
      stick.rotation.z = 0.35; stick.position.set(0.24, 0.78, 0); group.add(stick); break;
    }
    case 16: { // 龍のひげ飴: 渦巻く飴の輪
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.13, 8, 20), accentMat);
      ring.position.y = 0.8; ring.castShadow = true; group.add(ring); break;
    }
    case 17: { // 最終決戦: カビの胞子の柱
      addMesh(new THREE.CylinderGeometry(0.2, 0.34, 1.1, 8), 0.72, 1);
      const spore = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), accentMat);
      spore.position.y = 1.38; spore.castShadow = true; group.add(spore); break;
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
    case 14: { // 雪国: 氷柱と雪だまり
      [-0.85, 0.85].forEach(px => {
        const icicle = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.95, 6), propMat(0xbfe9fa, 0x3a7ca8));
        addSideProp(icicle, px, 0.1, 0.48);
        const mound = new THREE.Mesh(new THREE.SphereGeometry(0.34, 9, 6), propMat(0xeef6fc));
        mound.scale.y = 0.42;
        addSideProp(mound, px * 0.55, 0.55, 0.14);
      });
      break;
    }
    default: break;
  }

  window.scene.add(group);
  stageDecorations.push(group);
  maybeSpawnMysteryElder(cols, rows);
}
window.spawnStageThemeLandmark = spawnStageThemeLandmark;

/**
 * 2026/12/19 追加: ライブラリ素材ボスへの置き換えで本線を譲った旧ボスを、
 * 同じステージの中ボス(ボスの間の脇の門番)として配置する。
 * 種族・名前・図鑑・捕獲個体・セーブ記録は消さず、任意で戦える形にする。
 * 強さは守りボス配置の帯(baseHp×ステージ補正)で、旧本線ボスより弱い。
 */
const OLD_BOSS_MIDBOSS_IDX: Record<number, number> = { 2: 9, 6: 23, 7: 29, 8: 35, 11: 40, 15: 48, 16: 51 }; // 2026/12/19: 海の精霊(idx17)はユーザーの「サヨナラするか」により出現停止。種族定義・図鑑・豆知識・捕獲個体・セーブ記録は残す
function spawnOldBossMidboss(stageNo: number, x: number, z: number): void {
  const idx = OLD_BOSS_MIDBOSS_IDX[stageNo];
  if (typeof idx !== 'number' || typeof spawnEnemy !== 'function') return;
  const e = spawnEnemy(x, z, [idx], { standGuard: true });
  if (e) { e.isOldBossMidboss = true; e.homeX = x; e.homeZ = z; }
}
(window as any).OLD_BOSS_MIDBOSS_IDX = OLD_BOSS_MIDBOSS_IDX;
(window as any).spawnOldBossMidboss = spawnOldBossMidboss;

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
      scene.fog.far  = 26; // 2026/12/10: 夜に主人公が霧率5割超になるため22→26(ボスの間も見通しを確保)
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
      scene.fog.far  = 26; // 2026/12/10: 夜に主人公が霧率6割超になるため20→26(ボスの間も見通しを確保)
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
  // 2026/12/19: 旧ボスは中ボスとしてボスの間の脇に残す(任意で戦える門番)。
  spawnOldBossMidboss(currentStageNo || 1, -6.5, -1);
  // 時間帯のライティングは weather-time.ts 側の経路で効いている。
  // (旧 window.applyFieldMood 呼び出しは定義が無く無動作だったため 2026/12/04 判断バッチで削除)
}

/* ---------------------------------------------------------
   回復地点 (いやしのいずみ)
--------------------------------------------------------- */
let healSpringUsedThisRun = false;
// 2026/12/13 ユーザー指示: いやしのいずみは1回の挑戦で1回だけ。次の挑戦で復活。
// 2026/12/16 ユーザー指示: 使ったらその挑戦中は泉そのものをなくす。
// 同じ場面に複数の泉があっても1回制限は場面で共通なので、使った時点で
// その場面の泉は全部消える(当たり判定・発動判定・ミニマップは即時、
// 見た目は updateHealSpots が約0.5秒で縮めて片付ける)。使用済みは
// セーブへ残さず、場面の片付け(clearStageObjects)で戻るため、
// 次に新しく挑戦するときは泉が復活する。
function markHealSpringUsed(): void {
  healSpringUsedThisRun = true;
  for (const spot of healSpots) {
    spot.gone = true;
    spot.promptOpen = false;
    spot.promptAnswered = true;
    if (spot.obstacle) {
      const idx = obstacles.indexOf(spot.obstacle);
      if (idx >= 0) obstacles.splice(idx, 1);
      spot.obstacle = undefined;
    }
  }
}
if (typeof window !== 'undefined') {
  (window as any).markHealSpringUsed = markHealSpringUsed;
  // ステージ固有の泉まわりの光・会話(ステージ5の暗転など)が、消えた泉を
  // 残っているものとして扱わないための取得口。
  (window as any).isHealSpringUsedThisRun = () => healSpringUsedThisRun;
}
function spawnHealSpot(x: number, z: number): void {
  const mesh = (typeof window.buildHealSpring === 'function') ? window.buildHealSpring() : new THREE.Group();
  mesh.position.set(x, 0, z);
  if (window.scene) window.scene.add(mesh);
  // 2026/12/13 追加(宝箱と同じ系統の点検): 水盤(半径0.7)を通り抜けられない形にする。
  // 発動判定は中心距離1.8未満なので、判定半径0.55+主人公0.5=1.05まで近づければ届く。
  // 細い通路を塞ぐ場所では判定を付けない(addHealSpotObstacle)。
  // 判定は泉に持たせ、使用後に泉ごと消すとき一緒に外す(markHealSpringUsed)。
  const obstacle = addHealSpotObstacle(x, z);
  healSpots.push({ mesh, promptOpen: false, promptAnswered: false, obstacle: obstacle || undefined, gone: false });
}

/* ---------------------------------------------------------
   プリンの床 (2026/12/09 追加・迷宮再設計 Phase 1)
   乗ると進行方向へ1セル跳ねる。着地点が川・範囲外・開口の無い
   セルの場合はその場で小さく跳ねるだけにして、壁の外や川へ
   飛び出さない。着地は安全(ダメージなし)。
--------------------------------------------------------- */
interface PuddingFloor {
  x: number;
  z: number;
  r: number;
  c: number;
  mesh: any;
  armed: boolean;
  squashT: number;
  squashBlend: number; // 潰れへの寄せ具合(0..1。入り・抜けの二値跳び防止)
  phase: number;
  hintShown: boolean;
}
let puddingFloors: PuddingFloor[] = [];
let puddingBounce: { t: number; dur: number; fromX: number; fromZ: number; toX: number; toZ: number; peak: number; pf: PuddingFloor } | null = null;
let puddingPrevPlayerPos: { x: number; z: number } | null = null;

function spawnPuddingFloor(x: number, z: number, r: number, c: number): void {
  const mesh = (typeof window.buildPuddingFloor === 'function') ? window.buildPuddingFloor() : new THREE.Group();
  mesh.position.set(x, 0, z);
  if (window.scene) window.scene.add(mesh);
  puddingFloors.push({ x, z, r, c, mesh, armed: true, squashT: 0, squashBlend: 0, phase: Math.random() * Math.PI * 2, hintShown: false });
}

/** その座標に主人公が立てるか(壁・丸障害物・立入禁止のいずれにも重ならない) */
function isStandableFieldPoint(x: number, z: number): boolean {
  if (typeof collidesWithWalls === 'function' && collidesWithWalls(x, z, 0.4)) return false;
  if (typeof checkCollision === 'function' && checkCollision(x, z, 0.5)) return false;
  if (typeof isFieldPositionAllowed === 'function' && !isFieldPositionAllowed(x, z)) return false;
  return true;
}

/** 近くで立てる場所を探す(跳躍・ワープの着地用。見つからなければ null) */
function findStandablePointNear(x: number, z: number, maxR: number): { x: number; z: number } | null {
  for (let r = 0.2; r <= maxR; r += 0.2) {
    for (let k = 0; k < 16; k++) {
      const ang = (k / 16) * Math.PI * 2;
      const tx = x + Math.cos(ang) * r, tz = z + Math.sin(ang) * r;
      if (isStandableFieldPoint(tx, tz)) return { x: tx, z: tz };
    }
  }
  return null;
}

/** 渦ワープの安全な着地点(中心が立てる場所でなければ近くの立てる場所。無ければ null=飛ばない) */
function findSafeWarpLanding(x: number, z: number): { x: number; z: number } | null {
  if (isStandableFieldPoint(x, z)) return { x, z };
  return findStandablePointNear(x, z, 1.6);
}

/** 跳ねた先のセルが安全な着地点かどうか(川・範囲外・開口なしは不可) */
function puddingLandingOk(r: number, c: number): boolean {
  const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 0;
  const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 0;
  if (r < 0 || r >= rows || c < 0 || c >= cols) return false;
  for (const river of chocoRivers) {
    if (river.cells.some(cell => cell.r === r && cell.c === c)) return false;
  }
  const grid: MazeCell[][] | null = (typeof currentMazeGrid !== 'undefined') ? currentMazeGrid : null;
  if (!mazeGridCellHasOpening(grid, r, c)) return false;
  return true;
}

function startPuddingBounce(pf: PuddingFloor, dirX: number, dirZ: number): boolean {
  const player = window.player;
  if (!player || puddingBounce) return false;
  const cell = typeof window.CELL === 'number' ? window.CELL : 4;
  const dirC = Math.abs(dirX) >= Math.abs(dirZ) ? Math.sign(dirX) : 0;
  const dirR = dirC === 0 ? Math.sign(dirZ) : 0;
  pf.squashT = 0.35;
  pf.armed = false;
  if (typeof window.SFX !== 'undefined' && typeof window.SFX.surprisePop === 'function') window.SFX.surprisePop();
  const landR = pf.r + dirR;
  const landC = pf.c + dirC;
  // 着地点は隣セルの中心より手前(プリン側へ1.2戻した位置)。中心に宝箱などが
  // あっても重ならず、壁の向こうへ確実に入る。
  // 2026/12/12 修正(詰み防止): 着地点そのものが壁・障害物にめり込む場合は
  // 近くの立てる場所へずらす。見つからなければその場の小さな跳ねにする。
  let bounceTo: { x: number; z: number } | null = null;
  if ((dirR !== 0 || dirC !== 0) && puddingLandingOk(landR, landC)) {
    const lx = pf.x + dirC * (cell - 1.2), lz = pf.z + dirR * (cell - 1.2);
    bounceTo = isStandableFieldPoint(lx, lz) ? { x: lx, z: lz } : findStandablePointNear(lx, lz, 1.4);
  }
  if (bounceTo) {
    puddingBounce = {
      t: 0, dur: 0.5,
      fromX: player.position.x, fromZ: player.position.z,
      toX: bounceTo.x, toZ: bounceTo.z,
      peak: 2.6, pf,
    };
  } else {
    // 着地点が危険な向きは、その場で小さく跳ねるだけ(川や壁の外へ出ない)
    puddingBounce = {
      t: 0, dur: 0.32,
      fromX: player.position.x, fromZ: player.position.z,
      toX: player.position.x, toZ: player.position.z,
      peak: 1.1, pf,
    };
  }
  return true;
}
if (typeof window !== 'undefined') {
  window.triggerPuddingBounce = (dirX: number, dirZ: number): boolean => {
    const player = window.player;
    if (!player) return false;
    let best: PuddingFloor | null = null;
    let bestDist = Infinity;
    for (const pf of puddingFloors) {
      const d = Math.hypot(player.position.x - pf.x, player.position.z - pf.z);
      if (d < bestDist) { bestDist = d; best = pf; }
    }
    if (!best || bestDist > 2.2) return false;
    return startPuddingBounce(best, dirX, dirZ);
  };
}

/** プリンの床の毎フレーム更新。main.ts のフィールド探索分岐から呼ぶ */
function updatePuddingFloors(dt: number): void {
  if (puddingFloors.length === 0 && !puddingBounce) { puddingPrevPlayerPos = null; return; }
  const player = window.player;
  // 2026/12/16 修正(モーション点検ループ13): 待機拡縮の位相は実時間では
  // なく環境時計で見る(旧: now*0.004 = 秒換算で envSec*4、周期・振幅は
  // 従来どおり)。潰れの入り・抜けも二値で跳んでいたため、潰れ姿勢への
  // 寄せ具合(squashBlend)を短く補間する。跳ねの dur・peak は不変。
  const envSec = (typeof fieldEnvTimeSec === 'function') ? fieldEnvTimeSec() : performance.now() / 1000;
  for (const pf of puddingFloors) {
    if (pf.mesh) {
      const idleSy = 1 + Math.sin(envSec * 4 + pf.phase) * 0.05;
      let squashSy = idleSy;
      if (pf.squashT > 0) {
        pf.squashT = Math.max(0, pf.squashT - dt);
        squashSy = 0.55 + (1 - pf.squashT / 0.35) * 0.5;
      }
      const blendTarget = pf.squashT > 0 ? 1 : 0;
      const blendStep = Math.max(0, dt || 0) / 0.08;
      pf.squashBlend = blendTarget > pf.squashBlend
        ? Math.min(blendTarget, pf.squashBlend + blendStep)
        : Math.max(blendTarget, pf.squashBlend - blendStep);
      const sy = idleSy + (squashSy - idleSy) * pf.squashBlend;
      pf.mesh.scale.set(2 - sy > 1.15 ? 1.15 : 2 - sy, sy, 2 - sy > 1.15 ? 1.15 : 2 - sy);
    }
  }
  if (!player) return;
  if (puddingBounce) {
    const b = puddingBounce;
    // 跳んでいる最中に戦闘が始まったら着地を確定させてから戦闘へ渡す
    b.t += window.battleState ? 1 : dt / b.dur;
    const t = Math.min(1, b.t);
    player.position.x = b.fromX + (b.toX - b.fromX) * t;
    player.position.z = b.fromZ + (b.toZ - b.fromZ) * t;
    player.position.y = Math.sin(Math.PI * t) * b.peak;
    if (t >= 1) {
      player.position.y = 0;
      puddingBounce = null;
    }
    puddingPrevPlayerPos = { x: player.position.x, z: player.position.z };
    return;
  }
  const prev = puddingPrevPlayerPos;
  puddingPrevPlayerPos = { x: player.position.x, z: player.position.z };
  if (currentMapMode !== 'stage') return;
  if (typeof window.dialogueOpen !== 'undefined' && window.dialogueOpen) return;
  if (typeof window.confirmDialogOpen !== 'undefined' && window.confirmDialogOpen) return;
  if (window.battleState) return;
  if (!prev || dt <= 0) return;
  const vx = (player.position.x - prev.x) / dt;
  const vz = (player.position.z - prev.z) / dt;
  const speed = Math.hypot(vx, vz);
  for (const pf of puddingFloors) {
    const dist = Math.hypot(player.position.x - pf.x, player.position.z - pf.z);
    if (dist > 1.7) pf.armed = true;
    if (!pf.hintShown && dist < 3.5) {
      pf.hintShown = true;
      if (typeof window.showToast === 'function') window.showToast('プリンの床。乗ると跳ねる');
    }
    if (pf.armed && dist < 1.15 && speed > 1.2) {
      startPuddingBounce(pf, vx, vz);
      break;
    }
  }
}
if (typeof window !== 'undefined') window.updatePuddingFloors = updatePuddingFloors;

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
        // 2026/12/09 追加(Phase 0): 配置台帳で確保済みのセルは空き扱いにしない
        if (typeof currentPlacementLedger !== 'undefined' && currentPlacementLedger && currentPlacementLedger.isClaimed(r, c)) continue;
        candidates.push({ r, c });
      }
    }
    if (candidates.length > 0) {
      return candidates[Math.floor(Math.random() * candidates.length)]!;
    }
  }
  return null;
}

let healSpotPhaseSec = 0;
let healSpotUsedBlend = 0; // 使用済み表示への寄せ具合(0=未使用/1=使用済み)
let healSpotUsedPrev = false;
/** 回復地点のふわふわアニメーション(毎フレーム呼び出す。位相はdt積算で会話・メニュー復帰時に跳ばない) */
function updateHealSpots(dt: number = 0.016): void {
  if (healSpots.length === 0) return;
  healSpotPhaseSec += Math.max(0, dt);
  const t0 = healSpotPhaseSec;
  // 2026/12/16 修正(モーション点検ループ14): 使用後に光と光の粒が二値で
  // 消えていた。使用可否の判定は即時のまま、表示だけ約0.5秒で寄せる。
  // 次の挑戦で復活したとき(使用済み→未使用)は入場時の姿として即時戻す。
  if (!healSpringUsedThisRun && healSpotUsedPrev) healSpotUsedBlend = 0;
  healSpotUsedPrev = healSpringUsedThisRun;
  {
    const target = healSpringUsedThisRun ? 1 : 0;
    const step = Math.max(0, dt) / 0.5;
    healSpotUsedBlend = target > healSpotUsedBlend
      ? Math.min(target, healSpotUsedBlend + step)
      : Math.max(target, healSpotUsedBlend - step);
  }
  const usedK = healSpotUsedBlend * healSpotUsedBlend * (3 - 2 * healSpotUsedBlend);
  for (const spot of healSpots) {
    const g = spot.mesh;
    if (!g) continue;
    // 2026/12/16 追加: 使用後は泉そのものが縮んで沈み、消える。
    // 判定・ミニマップは markHealSpringUsed の時点で既に外れている。
    if (spot.gone) {
      const remain = Math.max(0.01, 1 - usedK);
      g.scale.setScalar(remain);
      g.position.y = -0.35 * usedK;
    }
    if (!g.userData) continue;
    const phase = g.userData.phase || 0;
    if (g.userData.crystal) g.userData.crystal.rotation.y = t0 * 0.8 + phase;
    if (g.userData.light) {
      // 松明と同じく、毎フレームのゆらぎへ夜間ブーストを掛ける。
      // weather-time 側の上書きと競合しないよう印を付ける。
      g.userData.light.userData = g.userData.light.userData || {};
      g.userData.light.userData._flickerManaged = true;
      const nightBoost = (typeof (window as any).nightLightBoostFactor === 'function')
        ? (window as any).nightLightBoostFactor() : 1;
      const liveIntensity = 0.85 + Math.sin(t0 * 2 + phase) * 0.25;
      g.userData.light.intensity = liveIntensity * (1 - usedK) * nightBoost;
    }
    (g.userData.motes || []).forEach((mote: any, i: number) => {
      const moteScale = 1 - usedK;
      mote.visible = moteScale > 0.02;
      if (mote.scale) mote.scale.setScalar(Math.max(0.01, moteScale));
      const a = t0 * 0.6 + phase + (i / 5) * Math.PI * 2;
      mote.position.x = Math.cos(a) * 0.55;
      mote.position.z = Math.sin(a) * 0.55;
      mote.position.y = 0.35 + Math.sin(t0 * 2 + i) * 0.12;
    });
  }
  // 縮み終わったら泉を場面から片付ける(その挑戦中はもう出てこない)。
  // 次の挑戦では場面を作り直すときに spawnHealSpot で復活する。
  if (healSpringUsedThisRun && healSpotUsedBlend >= 1 && healSpots.some((spot) => spot.gone)) {
    for (const spot of healSpots) {
      if (spot.mesh) {
        if (window.scene) window.scene.remove(spot.mesh);
        disposeStageGeometry(spot.mesh);
      }
    }
    healSpots = [];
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
    // 2026/12/09 追加: このループはダイアログ表示中は先に return しているため、
    // promptOpen が残っていれば古い待ち状態(戦闘割り込み等)として戻す
    if (spot.promptOpen) spot.promptOpen = false;
    // 2026/12/16 追加: 使用済みの泉は消えているので案内も判定も出さない
    if (spot.gone || healSpringUsedThisRun) continue;
    if (!spot.mesh) continue;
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
   探索中ランダムイベント: ピエロ劇場ダーツ (旧ルーレット運試し)
   2026/12/09 大刷新: 謎の老人(ダブルアップ)を食べ物テーマのピエロに置き換えた。
   2026/12/18 変更(ユーザー依頼): 挑むとピエロ劇場へ入り、舞台を移動して
   回るルーレットの的へダーツを投げる。結果は大当たり40%(コイン倍増・
   上限500、従来の計算式) / 中当たり30%(きずぐすり1こ) /
   ハズレ22.5%(ピエロとおにごっこ→捕まると戦闘) /
   大外れ7.5%(悪夢ピエロとおにごっこ→捕まると戦闘)。
   登場確率65%と出現条件(ステージ2以降、村・ボスアリーナ除外)は従来どおり。
   関数名・変数名は既存テストと呼び出し側の互換のため従来のままにしている。
--------------------------------------------------------- */
let mysteryElders: any[] = [];

function spawnMysteryElder(x: number, z: number): void {
  const mesh = (typeof window.buildPopcornClown === 'function')
    ? window.buildPopcornClown()
    : ((typeof window.buildVillagerNPC === 'function')
      ? window.buildVillagerNPC({ name: 'ピエロのポップコーン' })
      : new THREE.Group());
  mesh.position.set(x, 0, z);
  const ringGeo = new THREE.RingGeometry(0.5, 0.72, 24);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffd700, side: THREE.DoubleSide, transparent: true, opacity: 0.75 });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.04;
  mesh.add(ring);
  if (window.scene) window.scene.add(mesh);
  mysteryElders.push({ mesh, ring, balls: (mesh.userData && mesh.userData.balls) || [], promptOpen: false, promptAnswered: false, completed: false });
}

/** ピエロ劇場ダーツの結果。的の面積比は従来抽選とそろえる。 */
type ClownDartResult = 'jackpot' | 'prize' | 'miss' | 'nightmare';
const CLOWN_DART_SECTORS: Array<{ result: ClownDartResult; label: string; span: number; color: string }> = [
  { result: 'jackpot', label: '大当たり', span: 0.40, color: '#ffd23f' },
  { result: 'prize', label: '中当たり', span: 0.30, color: '#59c7e8' },
  { result: 'miss', label: 'ハズレ', span: 0.225, color: '#ef7aa5' },
  { result: 'nightmare', label: '大外れ', span: 0.075, color: '#8f1420' },
];
const CLOWN_DART_RESULT_LABELS: Record<ClownDartResult, string> = {
  jackpot: '🎉 大当たり！',
  prize: '🎁 中当たり！',
  miss: '💥 ハズレ……ピエロとおにごっこ！',
  nightmare: '😱 大外れ……悪夢ピエロとおにごっこ！',
};

/** 的の角度(0〜2π)から結果を決める。面積比=大当たり40/中当たり30/ハズレ22.5/大外れ7.5%。 */
function clownDartResultAtAngle(angleRad: number): ClownDartResult {
  const turn = Math.PI * 2;
  const frac = (((angleRad % turn) + turn) % turn) / turn;
  let acc = 0;
  for (const sector of CLOWN_DART_SECTORS) {
    acc += sector.span;
    if (frac < acc) return sector.result;
  }
  return 'nightmare';
}

// 2026/12/26追加(周CU): 劇場・追跡・遅延処理を開いた時点の冒険(storyFlagsの
// 実体)。セーブ競合控え復元・ファイル読み込みで冒険が置き換わったら、
// 置き換え前の報酬・追跡・戦闘開始を置き換え後の冒険で成立させない
// (周CP回廊・周CR店と同系統。割合・時間上限・強さ・報酬は不変)。
function clownOpenedStoryFlags(): object | null {
  if (typeof window !== 'undefined' && (window as any).storyFlags) return (window as any).storyFlags;
  if (typeof storyFlags !== 'undefined' && storyFlags) return storyFlags;
  return null;
}
function clownAdventureReplaced(opened: object | null): boolean {
  return !!opened && clownOpenedStoryFlags() !== opened;
}

interface ClownTheaterState {
  elder: any;
  generation: number;
  openedStoryFlags: object | null;
  raf: number;
  lastAt: number;
  elapsed: number;
  wheelAngle: number;
  playerX: number;
  playerY: number;
  targetX: number | null;
  targetY: number | null;
  keys: Set<string>;
  phase: 'aim' | 'throw' | 'result' | 'done';
  throwAt: number;
  dartFrom: { x: number; y: number };
  dartTo: { x: number; y: number };
  result: ClownDartResult | null;
  resultAt: number;
  reduced: boolean;
  charging: boolean;
  // ため始めた入力(キー名 or pointer:<id>)。別の入力を離しても投げないため
  chargeSource: string | null;
  chargeAt: number;
  power: number;
  windSeed: number;
  cleanup: () => void;
}
let clownTheaterState: ClownTheaterState | null = null;

function clownTheaterAim(state: ClownTheaterState, w: number, h: number): { x: number; y: number; cx: number; cy: number; r: number; wind: number; interfering: boolean; telegraph: boolean } {
  const cx = w * 0.65;
  const cy = h * 0.45;
  const r = Math.min(w, h) * 0.40;
  // 風の揺れ: ゆっくり向きが変わる。リボン表示と同じ値を使うので予測できる。
  const wind = Math.sin(state.elapsed * 0.9 + state.windSeed);
  const swayAmp = state.reduced ? 0.010 : 0.045;
  let swayX = wind * r * swayAmp;
  let swayY = Math.cos(state.elapsed * 1.3 + state.windSeed) * r * swayAmp * 0.6;
  // ピエロの邪魔: 7秒周期。5.6〜6.2秒は腕を上げて予告、6.2〜6.9秒だけ狙いが震える。
  const cycle = state.elapsed % 7;
  const telegraph = cycle >= 5.6 && cycle < 6.2;
  const interfering = cycle >= 6.2 && cycle < 6.9;
  if (interfering && !state.reduced) {
    swayX += Math.sin(state.elapsed * 55) * r * 0.035;
    swayY += Math.cos(state.elapsed * 47) * r * 0.028;
  }
  let x = cx + state.playerX * r + swayX;
  let y = cy + state.playerY * r + swayY;
  const dx = x - cx;
  const dy = y - cy;
  const dist = Math.hypot(dx, dy);
  const maxDist = r * 0.88;
  if (dist > maxDist) {
    x = cx + dx / dist * maxDist;
    y = cy + dy / dist * maxDist;
  }
  return { x, y, cx, cy, r, wind, interfering, telegraph };
}

function clownDartPower(state: ClownTheaterState): number {
  if (!state.charging) return state.power;
  const t = ((state.elapsed - state.chargeAt) / 0.9) % 2;
  return (t < 1 ? t : 2 - t) * 100;
}

function drawClownTheater(state: ClownTheaterState): void {
  const canvas = document.getElementById('clown-theater-canvas') as HTMLCanvasElement | null;
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  const aim = clownTheaterAim(state, w, h);
  const power = clownDartPower(state);

  // C案「夜の劇場」: 暗い舞台にスポットライト、的が光る。プレイヤーは見せない。
  const bg = ctx.createRadialGradient(w * 0.66, h * 0.42, h * 0.1, w * 0.66, h * 0.42, w * 0.75);
  bg.addColorStop(0, '#5d1230');
  bg.addColorStop(0.55, '#2b0a1c');
  bg.addColorStop(1, '#12030c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  // スポットライトの円錐(的へ)
  ctx.save();
  ctx.globalAlpha = state.reduced ? 0.20 : 0.20 + Math.sin(state.elapsed * 2) * 0.025;
  ctx.fillStyle = '#ffedb8';
  ctx.beginPath();
  ctx.moveTo(w * 0.60, 0);
  ctx.lineTo(w * 0.72, 0);
  ctx.lineTo(aim.cx + aim.r * 1.25, h * 0.92);
  ctx.lineTo(aim.cx - aim.r * 1.25, h * 0.92);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  // 暗い舞台床
  ctx.fillStyle = 'rgba(74,42,20,0.85)';
  ctx.fillRect(0, h * 0.78, w, h * 0.22);
  ctx.strokeStyle = 'rgba(30,16,8,0.6)';
  ctx.lineWidth = 3;
  for (let i = 0; i <= 10; i++) {
    const x = (i / 10) * w;
    ctx.beginPath();
    ctx.moveTo(w * 0.5 + (x - w * 0.5) * 0.72, h * 0.78);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  // 幕(暗め)
  for (const side of [-1, 1] as const) {
    ctx.fillStyle = '#6d0f2e';
    ctx.beginPath();
    const x0 = side < 0 ? 0 : w;
    ctx.moveTo(x0, 0);
    ctx.lineTo(x0 + side * -w * 0.11, 0);
    for (let i = 0; i <= 6; i++) {
      const y = (i / 6) * h * 0.9;
      const inset = w * (0.06 + 0.03 * Math.sin(i * 1.7));
      ctx.lineTo(x0 + side * -inset, y);
    }
    ctx.lineTo(x0, h * 0.9);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = '#6d0f2e';
  ctx.fillRect(0, 0, w, h * 0.06);

  // 回るルーレットの的(光る)
  ctx.save();
  ctx.shadowColor = 'rgba(255,210,63,0.55)';
  ctx.shadowBlur = state.reduced ? 18 : 30;
  ctx.beginPath();
  ctx.arc(aim.cx, aim.cy, aim.r * 1.06, 0, Math.PI * 2);
  ctx.fillStyle = '#3a1c0c';
  ctx.fill();
  ctx.restore();
  let start = state.wheelAngle;
  for (const sector of CLOWN_DART_SECTORS) {
    const end = start + sector.span * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(aim.cx, aim.cy);
    ctx.arc(aim.cx, aim.cy, aim.r, start, end);
    ctx.closePath();
    ctx.fillStyle = sector.color;
    ctx.fill();
    ctx.strokeStyle = '#2a1218';
    ctx.lineWidth = 4;
    ctx.stroke();
    const mid = (start + end) / 2;
    const lx = aim.cx + Math.cos(mid) * aim.r * 0.66;
    const ly = aim.cy + Math.sin(mid) * aim.r * 0.66;
    ctx.save();
    ctx.translate(lx, ly);
    ctx.font = `900 ${Math.max(17, aim.r * (sector.result === 'nightmare' ? 0.13 : 0.16))}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 5;
    ctx.strokeStyle = sector.result === 'nightmare' ? 'rgba(42,18,24,0.85)' : 'rgba(255,248,231,0.75)';
    ctx.strokeText(sector.label, 0, 0);
    ctx.fillStyle = sector.result === 'nightmare' ? '#fff3f3' : '#2a1218';
    ctx.fillText(sector.label, 0, 0);
    ctx.restore();
    start = end;
  }
  // 参考画像のような外周の小分けリング: 区画を細かく刻み、金の縁で囲む(割合は不変)
  {
    let ringStart = state.wheelAngle;
    for (const sector of CLOWN_DART_SECTORS) {
      const cells = Math.max(2, Math.round(sector.span * 40));
      for (let i = 0; i < cells; i++) {
        const a0 = ringStart + sector.span * Math.PI * 2 * i / cells;
        const a1 = ringStart + sector.span * Math.PI * 2 * (i + 1) / cells;
        ctx.beginPath();
        ctx.arc(aim.cx, aim.cy, aim.r * 0.99, a0, a1);
        ctx.arc(aim.cx, aim.cy, aim.r * 0.84, a1, a0, true);
        ctx.closePath();
        ctx.fillStyle = sector.color;
        ctx.globalAlpha = i % 2 ? 0.72 : 1;
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = '#2a1218';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ringStart += sector.span * Math.PI * 2;
    }
    ctx.beginPath();
    ctx.arc(aim.cx, aim.cy, aim.r * 1.02, 0, Math.PI * 2);
    ctx.strokeStyle = '#e8b93c';
    ctx.lineWidth = aim.r * 0.055;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(aim.cx, aim.cy, aim.r * 0.84, 0, Math.PI * 2);
    ctx.strokeStyle = '#e8b93c';
    ctx.lineWidth = 3;
    ctx.stroke();
    // 上の針(止まる感じの目印)
    ctx.fillStyle = '#ffd23f';
    ctx.strokeStyle = '#2a1218';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(aim.cx, aim.cy - aim.r * 0.98);
    ctx.lineTo(aim.cx - aim.r * 0.07, aim.cy - aim.r * 1.16);
    ctx.lineTo(aim.cx + aim.r * 0.07, aim.cy - aim.r * 1.16);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  for (let i = 0; i < 24; i++) {
    const a = state.wheelAngle + i * Math.PI * 2 / 24;
    ctx.beginPath();
    ctx.arc(aim.cx + Math.cos(a) * aim.r * 1.03, aim.cy + Math.sin(a) * aim.r * 1.03, aim.r * 0.035, 0, Math.PI * 2);
    ctx.fillStyle = i % 2 ? '#fff2b0' : '#ffb703';
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(aim.cx, aim.cy, aim.r * 0.17, 0, Math.PI * 2);
  ctx.fillStyle = '#fff8e7';
  ctx.fill();
  ctx.strokeStyle = '#2a1218';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.font = `${aim.r * 0.22}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('🍿', aim.cx, aim.cy + 2);

  // ピエロ: 左で大きく立つ。Clown Ratの見た目を参考に手組み(素材は組み込まない)。
  // 丸い耳・とがった鼻先・ひげ・しっぽ・フリル襟。長い腕と爪は維持。
  const clownX = w * 0.17;
  const bob = state.reduced ? 0 : Math.sin(state.elapsed * 2.2) * h * 0.006;
  const headY = h * 0.30 + bob;
  const bodyTop = h * 0.42 + bob;
  const bodyBottom = h * 0.88;
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath(); ctx.ellipse(clownX, h * 0.90, w * 0.075, h * 0.022, 0, 0, Math.PI * 2); ctx.fill();
  // しっぽ(床を這って先がくるっと巻く)
  ctx.strokeStyle = '#c98a9b';
  ctx.lineCap = 'round';
  ctx.lineWidth = w * 0.010;
  ctx.beginPath();
  ctx.moveTo(clownX - w * 0.04, bodyBottom - h * 0.04);
  ctx.quadraticCurveTo(clownX - w * 0.13, h * 0.90, clownX - w * 0.145, h * 0.80);
  ctx.quadraticCurveTo(clownX - w * 0.15, h * 0.74, clownX - w * 0.11, h * 0.75);
  ctx.stroke();
  const raise = aim.telegraph || aim.interfering ? 1 : 0;
  const handLY = raise ? h * 0.30 : h * 0.82;
  const handRY = raise ? h * 0.24 : h * 0.78;
  ctx.strokeStyle = '#fff8e7';
  ctx.lineCap = 'round';
  ctx.lineWidth = w * 0.022;
  ctx.beginPath();
  ctx.moveTo(clownX - w * 0.045, bodyTop + h * 0.05);
  ctx.quadraticCurveTo(clownX - w * 0.11, h * 0.55, clownX - w * 0.085, handLY);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(clownX + w * 0.045, bodyTop + h * 0.05);
  ctx.quadraticCurveTo(clownX + w * 0.12, h * 0.50, clownX + w * 0.10, handRY);
  ctx.stroke();
  // 爪
  ctx.strokeStyle = '#1c1016';
  ctx.lineWidth = 5;
  for (const [hx, hy] of [[clownX - w * 0.085, handLY], [clownX + w * 0.10, handRY]] as const) {
    for (const dx of [-0.018, 0, 0.018]) {
      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.lineTo(hx + dx * w, hy + h * 0.045);
      ctx.stroke();
    }
  }
  // 体
  ctx.fillStyle = '#e8e2da';
  ctx.beginPath();
  ctx.roundRect(clownX - w * 0.052, bodyTop, w * 0.104, bodyBottom - bodyTop, 18);
  ctx.fill();
  ctx.strokeStyle = '#2a1218'; ctx.lineWidth = 4; ctx.stroke();
  // 腹の縞
  ctx.strokeStyle = 'rgba(120,105,95,0.55)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 4; i++) {
    const sy = bodyTop + h * (0.20 + i * 0.09);
    ctx.beginPath();
    ctx.moveTo(clownX - w * 0.038, sy);
    ctx.quadraticCurveTo(clownX, sy + h * 0.018, clownX + w * 0.038, sy);
    ctx.stroke();
  }
  // フリル襟
  for (let i = 0; i < 9; i++) {
    const a = Math.PI * (0.08 + i * 0.105);
    ctx.beginPath();
    ctx.arc(clownX + Math.cos(a) * w * 0.048, bodyTop + h * 0.01 + Math.sin(a) * h * 0.035, w * 0.016, 0, Math.PI * 2);
    ctx.fillStyle = i % 2 ? '#ffd23f' : '#ef476f';
    ctx.fill();
    ctx.strokeStyle = '#2a1218'; ctx.lineWidth = 2; ctx.stroke();
  }
  ctx.fillStyle = '#ef476f';
  ctx.beginPath(); ctx.moveTo(clownX, bodyTop + h * 0.045); ctx.lineTo(clownX - w * 0.04, bodyTop + h * 0.015); ctx.lineTo(clownX - w * 0.04, bodyTop + h * 0.075); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(clownX, bodyTop + h * 0.045); ctx.lineTo(clownX + w * 0.04, bodyTop + h * 0.015); ctx.lineTo(clownX + w * 0.04, bodyTop + h * 0.075); ctx.closePath(); ctx.fill();
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(clownX, bodyTop + h * (0.14 + i * 0.11), w * 0.009, 0, Math.PI * 2);
    ctx.fillStyle = ['#ffd23f', '#59c7e8', '#ef7aa5'][i] || '#ffd23f';
    ctx.fill(); ctx.stroke();
  }
  // 顔と帽子(丸い耳・とがった鼻先)
  for (const side of [-1, 1] as const) {
    ctx.beginPath();
    ctx.arc(clownX + side * w * 0.048, headY - h * 0.085, w * 0.028, 0, Math.PI * 2);
    ctx.fillStyle = '#8d8378'; ctx.fill();
    ctx.strokeStyle = '#2a1218'; ctx.lineWidth = 4; ctx.stroke();
    ctx.beginPath();
    ctx.arc(clownX + side * w * 0.048, headY - h * 0.085, w * 0.016, 0, Math.PI * 2);
    ctx.fillStyle = '#f4a7b9'; ctx.fill();
  }
  ctx.beginPath(); ctx.arc(clownX, headY, w * 0.055, 0, Math.PI * 2);
  ctx.fillStyle = '#e8e2da'; ctx.fill(); ctx.stroke();
  // 鼻先(とがった口元)
  ctx.beginPath();
  ctx.ellipse(clownX, headY + h * 0.045, w * 0.034, h * 0.040, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#f7efe4'; ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#c21847';
  ctx.beginPath();
  ctx.moveTo(clownX - w * 0.042, headY - h * 0.075);
  ctx.lineTo(clownX + w * 0.042, headY - h * 0.075);
  ctx.lineTo(clownX + w * 0.026, headY - h * 0.20);
  ctx.lineTo(clownX - w * 0.026, headY - h * 0.20);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  for (const dx of [-0.03, 0, 0.03]) {
    ctx.beginPath();
    ctx.arc(clownX + dx * w, headY - h * 0.205, w * 0.012, 0, Math.PI * 2);
    ctx.fillStyle = '#ffd23f'; ctx.fill();
  }
  ctx.fillStyle = '#1c1016';
  ctx.beginPath(); ctx.arc(clownX - w * 0.020, headY - h * 0.012, 5, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(clownX + w * 0.020, headY - h * 0.012, 5, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(clownX, headY + h * 0.028, w * 0.015, 0, Math.PI * 2);
  ctx.fillStyle = '#e63946'; ctx.fill(); ctx.stroke();
  ctx.strokeStyle = '#c21847'; ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(clownX, headY + h * 0.045, w * 0.024, Math.PI * 0.15, Math.PI * 0.85);
  ctx.stroke();
  // 前歯
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#2a1218'; ctx.lineWidth = 2;
  ctx.fillRect(clownX - w * 0.009, headY + h * 0.068, w * 0.008, h * 0.026);
  ctx.strokeRect(clownX - w * 0.009, headY + h * 0.068, w * 0.008, h * 0.026);
  ctx.fillRect(clownX + w * 0.001, headY + h * 0.068, w * 0.008, h * 0.026);
  ctx.strokeRect(clownX + w * 0.001, headY + h * 0.068, w * 0.008, h * 0.026);
  // ひげ
  ctx.strokeStyle = 'rgba(42,18,24,0.75)';
  ctx.lineWidth = 2;
  for (const side of [-1, 1] as const) {
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(clownX + side * w * 0.018, headY + h * (0.038 + i * 0.012));
      ctx.lineTo(clownX + side * w * 0.085, headY + h * (0.022 + i * 0.020));
      ctx.stroke();
    }
  }
  if (aim.telegraph) {
    ctx.fillStyle = '#ffd23f';
    ctx.font = `950 ${h * 0.09}px sans-serif`;
    ctx.fillText('！', clownX + w * 0.085, headY - h * 0.10);
  }

  // 風のリボンと向き表示
  const windDir = aim.wind >= 0 ? '→' : '←';
  const windBars = Math.abs(aim.wind) > 0.66 ? 3 : Math.abs(aim.wind) > 0.33 ? 2 : 1;
  ctx.fillStyle = 'rgba(255,248,231,0.92)';
  ctx.font = `900 ${Math.max(16, h * 0.034)}px sans-serif`;
  ctx.textAlign = 'right';
  ctx.fillText(`風 ${windDir.repeat(windBars)}`, w * 0.965, h * 0.10);
  ctx.strokeStyle = 'rgba(255,237,184,0.75)';
  ctx.lineWidth = 4;
  for (let i = 0; i < 3; i++) {
    const ry = h * (0.16 + i * 0.05);
    const rx = w * 0.86 + aim.wind * w * 0.03;
    ctx.beginPath();
    ctx.moveTo(rx, ry);
    ctx.quadraticCurveTo(rx + aim.wind * w * 0.05, ry - h * 0.018, rx + aim.wind * w * 0.10, ry);
    ctx.stroke();
  }
  ctx.textAlign = 'center';

  // 狙い(プレイヤーは見せない。一人称の照準だけ)
  if (state.phase === 'aim') {
    for (const pass of [{ color: '#2a1218', width: 9 }, { color: '#ffffff', width: 4 }]) {
      ctx.strokeStyle = pass.color;
      ctx.lineWidth = pass.width;
      ctx.beginPath(); ctx.arc(aim.x, aim.y, aim.r * 0.09, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(aim.x - aim.r * 0.15, aim.y); ctx.lineTo(aim.x + aim.r * 0.15, aim.y);
      ctx.moveTo(aim.x, aim.y - aim.r * 0.15); ctx.lineTo(aim.x, aim.y + aim.r * 0.15);
      ctx.stroke();
    }
    // 力ゲージ: 緑の帯(50〜75)で離すと狙いどおり。弱いと落ち、強いと上がる。
    const gx = w * 0.38;
    const gy = h * 0.93;
    const gw = w * 0.34;
    const gh = h * 0.032;
    ctx.fillStyle = 'rgba(18,3,12,0.85)';
    ctx.beginPath(); ctx.roundRect(gx - 8, gy - gh * 1.5, gw + 16, gh * 3.1, 12); ctx.fill();
    ctx.fillStyle = '#fff8e7';
    ctx.font = `900 ${Math.max(14, h * 0.028)}px sans-serif`;
    ctx.fillText(state.charging ? '離して投げる！' : '長押しで力をためる', gx + gw / 2, gy - gh * 0.55);
    ctx.fillStyle = '#4a2436';
    ctx.fillRect(gx, gy, gw, gh);
    ctx.fillStyle = '#57d977';
    ctx.fillRect(gx + gw * 0.50, gy, gw * 0.25, gh);
    ctx.fillStyle = power >= 50 && power <= 75 ? '#b6ffb6' : '#ffd23f';
    ctx.fillRect(gx, gy, gw * power / 100, gh);
    ctx.strokeStyle = '#fff8e7'; ctx.lineWidth = 2;
    ctx.strokeRect(gx, gy, gw, gh);
  }
  if (state.phase === 'throw' || state.phase === 'result') {
    const t = state.phase === 'result' ? 1 : Math.min(1, (state.elapsed - state.throwAt) / 0.48);
    const ease = 1 - Math.pow(1 - t, 3);
    const dx = state.dartFrom.x + (state.dartTo.x - state.dartFrom.x) * ease;
    const dy = state.dartFrom.y + (state.dartTo.y - state.dartFrom.y) * ease - Math.sin(ease * Math.PI) * h * 0.035;
    const angle = Math.atan2(state.dartTo.y - state.dartFrom.y, state.dartTo.x - state.dartFrom.x);
    ctx.save();
    ctx.translate(dx, dy);
    ctx.rotate(angle);
    ctx.strokeStyle = '#fff8e7'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(-34, 0); ctx.lineTo(8, 0); ctx.stroke();
    ctx.fillStyle = '#e63946';
    ctx.beginPath(); ctx.moveTo(-34, 0); ctx.lineTo(-52, -12); ctx.lineTo(-46, 0); ctx.lineTo(-52, 12); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#2a1218';
    ctx.beginPath(); ctx.moveTo(8, 0); ctx.lineTo(-4, -5); ctx.lineTo(-4, 5); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  if (state.phase === 'result' && state.result) {
    ctx.save();
    ctx.fillStyle = 'rgba(18,3,12,0.82)';
    ctx.beginPath(); ctx.roundRect(w * 0.24, h * 0.06, w * 0.52, h * 0.13, 18); ctx.fill();
    ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 4; ctx.stroke();
    ctx.fillStyle = '#fff8e7';
    ctx.font = `950 ${Math.max(22, h * 0.048)}px sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(CLOWN_DART_RESULT_LABELS[state.result], w * 0.5, h * 0.125);
    ctx.restore();
  }
}


function closeClownTheater(): void {
  const modal = document.getElementById('clown-theater-modal');
  if (modal) modal.style.display = 'none';
  if (clownTheaterState) {
    cancelAnimationFrame(clownTheaterState.raf);
    clownTheaterState.cleanup();
    clownTheaterState = null;
  }
  const keys = (window as any).keys;
  if (keys) Object.keys(keys).forEach((key) => { keys[key] = false; });
}
(window as any).closeClownTheater = closeClownTheater;
(window as any).cancelClownTheater = () => finishClownTheater(null);
(window as any).clownTheaterState = () => clownTheaterState ? {
  phase: clownTheaterState.phase,
  playerX: clownTheaterState.playerX,
  playerY: clownTheaterState.playerY,
  wheelAngle: clownTheaterState.wheelAngle,
  result: clownTheaterState.result,
} : null;

function finishClownTheater(result: ClownDartResult | null): void {
  const state = clownTheaterState;
  if (!state || state.phase === 'done') return;
  // 2026/12/25 修正(周AX): ダーツを投げた後(throw/result)は、Esc・
  // 「やめる」・場面遷移の一括クローズで結果を捨てられない。以前は
  // 結果表示中でもEscで取り消せ、ハズレを見てから再挑戦できた
  // (やめるボタンだけ結果表示で無効化され、キーと一括クローズが漏れていた)。
  // 投げる前(aim)のキャンセルは従来どおりイベント未消費でやめられる。
  if (!result && state.phase !== 'aim') return;
  // 2026/12/26修正(周CU): 劇場を開いた後にセーブが置き換わっていたら、
  // 置き換え前の結果(報酬・おにごっこ)を置き換え後の冒険で成立させない。
  // 投げた後ならイベントは消費済みとしてピエロを片付ける(再挑戦で
  // ハズレを回避する抜け道にしない)。投げる前なら従来どおり未消費。
  if (clownAdventureReplaced(state.openedStoryFlags)) {
    const thrown = state.phase !== 'aim';
    state.phase = 'done';
    closeClownTheater();
    state.elder.promptAnswered = true;
    if (thrown) {
      state.elder.completed = true;
      state.elder.fading = true;
      if (state.elder.mesh && typeof beginEnemyMeshFadeOut === 'function') beginEnemyMeshFadeOut(state.elder.mesh);
    }
    return;
  }
  const elder = state.elder;
  const sceneChanged = typeof mazeSceneGeneration === 'number' && state.generation >= 0
    && state.generation !== mazeSceneGeneration;
  state.phase = 'done';
  closeClownTheater();
  if (!result) {
    elder.completed = false;
    elder.promptAnswered = true;
    if (typeof window.showToast === 'function') window.showToast('ピエロ「また劇場においで！」');
    return;
  }
  elder.completed = true;
  scheduleClownFieldTimer('cleanup', 250, (changed) => {
    if (changed || sceneChanged || !elder.mesh) return;
    elder.fading = true;
    if (typeof beginEnemyMeshFadeOut === 'function') beginEnemyMeshFadeOut(elder.mesh);
    else if (window.scene) {
      window.scene.remove(elder.mesh);
      if (typeof disposeStageGeometry === 'function') disposeStageGeometry(elder.mesh);
    }
  });
  // 2026/12/26修正(周DT): 結果確定が戦闘中へ割り込んだら(協力マッチ成立等で
  // 劇場表示中に戦闘が始まった場合)、報酬・おにごっこ開始を戦闘中へ直接
  // 成立させない。遅延処理(roulette)は戦闘・会話・メニュー中は保留され、
  // セーブ置き換え・場面変化のガードも通るため、戦闘後にそちらで適用する。
  // イベント自体は消費済み(elder.completed)のままで、割合・報酬は不変。
  if ((window as any).battleState) {
    scheduleClownFieldTimer('roulette', 0,
      (changed) => applyClownRouletteResult(elder, result, changed || sceneChanged));
    return;
  }
  applyClownRouletteResult(elder, result, sceneChanged);
}

function startClownDartCharge(source: string): void {
  const state = clownTheaterState;
  if (!state || state.phase !== 'aim' || state.charging) return;
  state.charging = true;
  state.chargeSource = source;
  state.chargeAt = state.elapsed;
  state.power = 0;
}

function throwClownDart(): void {
  const state = clownTheaterState;
  if (!state || state.phase !== 'aim') return;
  const canvas = document.getElementById('clown-theater-canvas') as HTMLCanvasElement | null;
  const w = canvas ? canvas.width : 960;
  const h = canvas ? canvas.height : 540;
  const aim = clownTheaterAim(state, w, h);
  // 力ゲージ: 緑の帯(50〜75)で離すと狙いどおり。弱いと落ち、強いと上がる。
  state.power = clownDartPower(state);
  state.charging = false;
  state.chargeSource = null;
  const powerOffsetY = (62.5 - state.power) * 0.004 * aim.r;
  let hitX = aim.x;
  let hitY = aim.y + powerOffsetY;
  const hdx = hitX - aim.cx;
  const hdy = hitY - aim.cy;
  const hdist = Math.hypot(hdx, hdy);
  if (hdist > aim.r * 0.95) {
    hitX = aim.cx + hdx / hdist * aim.r * 0.95;
    hitY = aim.cy + hdy / hdist * aim.r * 0.95;
  }
  state.phase = 'throw';
  state.throwAt = state.elapsed;
  // 周AX: 投げた後は取り消せないため、ボタン表示もその場で無効化へそろえる
  const throwBtnEl = document.getElementById('clown-theater-throw') as HTMLButtonElement | null;
  if (throwBtnEl) throwBtnEl.disabled = true;
  const cancelBtnEl = document.getElementById('clown-theater-cancel') as HTMLButtonElement | null;
  if (cancelBtnEl) cancelBtnEl.disabled = true;
  state.dartFrom = { x: w * 0.5, y: h * 1.02 };
  state.dartTo = { x: hitX, y: hitY };
  const status = document.getElementById('clown-theater-status');
  if (status) status.textContent = 'ダーツが飛んだ！';
  if (typeof window.SFX !== 'undefined' && typeof window.SFX.rouletteTick === 'function') window.SFX.rouletteTick();
}

function openClownTheaterDarts(elder: any): boolean {
  const modal = document.getElementById('clown-theater-modal');
  const canvas = document.getElementById('clown-theater-canvas') as HTMLCanvasElement | null;
  if (!modal || !canvas || !canvas.getContext('2d')) return false;
  closeClownTheater();
  const reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const state: ClownTheaterState = {
    elder,
    openedStoryFlags: clownOpenedStoryFlags(),
    generation: (typeof mazeSceneGeneration === 'number' ? mazeSceneGeneration : -1),
    raf: 0,
    lastAt: performance.now(),
    elapsed: 0,
    wheelAngle: Math.random() * Math.PI * 2,
    playerX: 0.45,
    playerY: -0.20,
    targetX: null,
    targetY: null,
    keys: new Set<string>(),
    phase: 'aim',
    throwAt: 0,
    dartFrom: { x: 0, y: 0 },
    dartTo: { x: 0, y: 0 },
    result: null,
    resultAt: 0,
    reduced,
    charging: false,
    chargeSource: null,
    chargeAt: 0,
    power: 0,
    windSeed: Math.random() * Math.PI * 2,
    cleanup: () => {},
  };
  clownTheaterState = state;
  modal.style.display = 'flex';
  const status = document.getElementById('clown-theater-status');
  if (status) status.textContent = '狙いを動かして、長押しで力をためて離して投げよう';
  const throwBtn = document.getElementById('clown-theater-throw') as HTMLButtonElement | null;
  const cancelBtn = document.getElementById('clown-theater-cancel') as HTMLButtonElement | null;
  if (throwBtn) throwBtn.disabled = false;
  if (cancelBtn) cancelBtn.disabled = false;

  const onKeyDown = (event: KeyboardEvent) => {
    const key = event.key.toLowerCase();
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'z', 'enter', 'escape'].includes(key)) {
      event.preventDefault();
      event.stopPropagation();
    }
    if (key === 'escape') { finishClownTheater(null); return; }
    if ((key === 'z' || key === ' ' || key === 'enter') && !event.repeat) { startClownDartCharge(`key:${key}`); return; }
    state.keys.add(key);
    state.targetX = null;
    state.targetY = null;
  };
  const onKeyUp = (event: KeyboardEvent) => {
    const key = event.key.toLowerCase();
    state.keys.delete(key);
    // ため始めたキー自体を離したときだけ投げる(別の入力の離しでは投げない)
    if ((key === 'z' || key === ' ' || key === 'enter') && state.charging && state.chargeSource === `key:${key}`) throwClownDart();
  };
  const pointerToStage = (event: PointerEvent) => {
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX - rect.left) / Math.max(1, rect.width);
    const y = (event.clientY - rect.top) / Math.max(1, rect.height);
    // 照準は的の中心(0.65, 0.45)からのずれで持つ
    state.targetX = (x - 0.65) / 0.40 * (canvas.width / Math.max(1, canvas.height));
    state.targetY = (y - 0.45) / 0.40;
  };
  let draggingPointerId: number | null = null;
  const onPointerDown = (event: PointerEvent) => {
    if (draggingPointerId !== null) return;
    draggingPointerId = event.pointerId;
    canvas.setPointerCapture?.(event.pointerId);
    pointerToStage(event);
  };
  const onPointerMove = (event: PointerEvent) => { if (draggingPointerId === event.pointerId) pointerToStage(event); };
  const onPointerUp = (event: PointerEvent) => {
    if (draggingPointerId === event.pointerId) draggingPointerId = null;
  };
  const moveButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-clown-move]'));
  const buttonHandlers: Array<{ el: HTMLButtonElement; down: (e: PointerEvent) => void; up: () => void }> = [];
  for (const btn of moveButtons) {
    const dir = btn.dataset.clownMove || '';
    const down = (event: PointerEvent) => { event.preventDefault(); state.keys.add(dir); state.targetX = null; state.targetY = null; };
    const up = () => { state.keys.delete(dir); };
    btn.addEventListener('pointerdown', down);
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointerleave', up);
    btn.addEventListener('pointercancel', up);
    buttonHandlers.push({ el: btn, down, up });
  }
  const onThrowDown = (event: PointerEvent) => { event.preventDefault(); startClownDartCharge(`pointer:${event.pointerId}`); };
  const onThrowUp = (event: PointerEvent) => {
    if (state.charging && state.chargeSource === `pointer:${event.pointerId}`) throwClownDart();
  };
  // 2026/12/20 修正(全体バグ点検・同系統横展開): キャンセル(電話着信・
  // ジェスチャ競合等)やボタン外へ指がずれた場合は投げず、ためを解くだけにする。
  // 以前は pointercancel / pointerleave も onThrowUp で処理され、意図しない
  // 投擲が確定して結果(おにごっこ等)まで進んでいた(冷蔵庫ドラッグと同じ形)。
  const onThrowCancel = (event?: PointerEvent) => {
    if (!state.charging) return;
    // キーでためている最中にボタンから指がずれただけでは、ためを解かない
    if (event && state.chargeSource !== `pointer:${event.pointerId}`) return;
    state.charging = false;
    state.chargeSource = null;
    state.power = 0;
    const statusEl = document.getElementById('clown-theater-status');
    if (statusEl) statusEl.textContent = '狙いを動かして、長押しで力をためて離して投げよう';
  };
  // 画面を離れる(Alt+Tab・通知)と keyup / pointerup が来ないことがある。
  // 移動キーとためをキャンセル扱いで消し、戻ったときに勝手に動いたり
  // ため続けたままになったりしないようにする(投げはしない)
  const onWindowBlur = () => {
    state.keys.clear();
    draggingPointerId = null;
    onThrowCancel();
  };
  // 2026/12/26修正(周BR): 非表示の間にキーを離すと keyup を取りこぼし、
  // 戻ったあとも照準が動き続けていた。blurと同じく入力を落とす。
  const onVisibility = () => { if (document.visibilityState === 'hidden') onWindowBlur(); };
  const onCancel = () => finishClownTheater(null);
  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('keyup', onKeyUp, true);
  window.addEventListener('blur', onWindowBlur);
  document.addEventListener('visibilitychange', onVisibility);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  if (throwBtn) {
    throwBtn.addEventListener('pointerdown', onThrowDown);
    throwBtn.addEventListener('pointerup', onThrowUp);
    throwBtn.addEventListener('pointerleave', onThrowCancel);
    throwBtn.addEventListener('pointercancel', onThrowCancel);
  }
  if (cancelBtn) cancelBtn.addEventListener('click', onCancel);
  state.cleanup = () => {
    window.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('keyup', onKeyUp, true);
    window.removeEventListener('blur', onWindowBlur);
    document.removeEventListener('visibilitychange', onVisibility);
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerup', onPointerUp);
    canvas.removeEventListener('pointercancel', onPointerUp);
    if (throwBtn) {
      throwBtn.removeEventListener('pointerdown', onThrowDown);
      throwBtn.removeEventListener('pointerup', onThrowUp);
      throwBtn.removeEventListener('pointerleave', onThrowCancel);
      throwBtn.removeEventListener('pointercancel', onThrowCancel);
    }
    if (cancelBtn) cancelBtn.removeEventListener('click', onCancel);
    for (const h of buttonHandlers) {
      h.el.removeEventListener('pointerdown', h.down);
      h.el.removeEventListener('pointerup', h.up);
      h.el.removeEventListener('pointerleave', h.up);
      h.el.removeEventListener('pointercancel', h.up);
    }
  };

  const tick = (now: number) => {
    if (clownTheaterState !== state) return;
    const held = (window as any).portraitOrientationBlocked || document.visibilityState === 'hidden';
    const dt = held ? 0 : Math.max(0, Math.min(0.05, (now - state.lastAt) / 1000));
    state.lastAt = now;
    state.elapsed += dt;
    const wheelSpeed = state.reduced ? 0.45 : 0.9 + Math.sin(state.elapsed * 0.7) * 0.35;
    const spinFactor = state.phase === 'throw'
      ? Math.max(0.12, 1 - (state.elapsed - state.throwAt) * 1.6)
      // 2026/12/26修正(周CU): 結果表示中も的が回り続け、刺さったダーツが
      // 判定した区画から見た目だけずれていた。結果確定後は的を止める
      // (判定角度・割合は不変)。
      : state.phase === 'result' ? 0 : 1;
    state.wheelAngle += dt * wheelSpeed * spinFactor;
    if (state.phase === 'aim') {
      const speed = 1.15;
      let mx = 0;
      let my = 0;
      if (state.keys.has('a') || state.keys.has('arrowleft') || state.keys.has('left')) mx -= 1;
      if (state.keys.has('d') || state.keys.has('arrowright') || state.keys.has('right')) mx += 1;
      if (state.keys.has('w') || state.keys.has('arrowup') || state.keys.has('up')) my -= 1;
      if (state.keys.has('s') || state.keys.has('arrowdown') || state.keys.has('down')) my += 1;
      if (mx || my) {
        const len = Math.hypot(mx, my) || 1;
        state.playerX += mx / len * speed * dt;
        state.playerY += my / len * speed * dt;
      } else if (state.targetX !== null && state.targetY !== null) {
        const dx = state.targetX - state.playerX;
        const dy = state.targetY - state.playerY;
        const dist = Math.hypot(dx, dy);
        if (dist > 0.004) {
          const step = Math.min(dist, speed * dt);
          state.playerX += dx / dist * step;
          state.playerY += dy / dist * step;
        }
      }
      const aimDist = Math.hypot(state.playerX, state.playerY);
      if (aimDist > 0.88) {
        state.playerX = state.playerX / aimDist * 0.88;
        state.playerY = state.playerY / aimDist * 0.88;
      }
    } else if (state.phase === 'throw' && state.elapsed - state.throwAt >= 0.48) {
      const aim = clownTheaterAim(state, canvas.width, canvas.height);
      const hitAngle = Math.atan2(state.dartTo.y - aim.cy, state.dartTo.x - aim.cx) - state.wheelAngle;
      state.result = clownDartResultAtAngle(hitAngle);
      state.phase = 'result';
      state.resultAt = state.elapsed;
      if (status) status.textContent = CLOWN_DART_RESULT_LABELS[state.result];
      if (throwBtn) throwBtn.disabled = true;
      if (cancelBtn) cancelBtn.disabled = true;
      if (typeof window.SFX !== 'undefined' && typeof window.SFX.drumroll === 'function') window.SFX.drumroll();
    } else if (state.phase === 'result' && state.elapsed - state.resultAt >= 1.25) {
      finishClownTheater(state.result);
      return;
    }
    drawClownTheater(state);
    state.raf = requestAnimationFrame(tick);
  };
  drawClownTheater(state);
  state.raf = requestAnimationFrame(tick);
  if (throwBtn) throwBtn.focus({ preventScroll: true });
  return true;
}
(window as any).openClownTheaterDarts = openClownTheaterDarts;


/**
 * ピエロ系の遅延処理キュー (2026/12/16 追加・モーション点検ループ12)。
 * setTimeout実時間だとメニュー・会話・戦闘・縦持ちの間もルーレットや
 * 悪夢登場が進み、場面が変わった後にも戦闘が始まっていた。フィールド
 * dt積算にし、止まっている間は保留する。抽選率・報酬・待ち時間は不変。
 * kind: roulette=結果適用(場面変化後も報酬は渡すが戦闘/登場はしない)
 *       encounter=ハズレ戦闘(場面変化で取消) staging=悪夢登場(同取消+幕解除)
 *       cleanup=ピエロの片付け(場面変化後も実行)
 */
type ClownFieldTimerKind = 'roulette' | 'encounter' | 'staging' | 'cleanup';
interface ClownFieldTimer {
  kind: ClownFieldTimerKind;
  remainMs: number;
  generation: number;
  openedStoryFlags: object | null;
  fn: (sceneChanged: boolean) => void;
}
let clownFieldTimers: ClownFieldTimer[] = [];

function scheduleClownFieldTimer(kind: ClownFieldTimerKind, delayMs: number, fn: (sceneChanged: boolean) => void): void {
  clownFieldTimers.push({
    kind,
    openedStoryFlags: clownOpenedStoryFlags(),
    remainMs: delayMs,
    generation: (typeof mazeSceneGeneration === 'number' ? mazeSceneGeneration : -1),
    fn,
  });
}

function clownFieldTimerBlocked(kind: ClownFieldTimerKind): boolean {
  if (typeof window !== 'undefined') {
    if ((window as any).battleState) return true;
    if ((window as any).dialogueOpen) return true;
    if ((window as any).confirmDialogOpen) return true;
    if ((window as any).portraitOrientationBlocked) return true;
    if (typeof (window as any).isFieldMenuOpen === 'function' && (window as any).isFieldMenuOpen()) return true;
    // 悪夢登場そのものは停止分岐に入るので、stagingだけは自分の旗で止めない
    if (kind !== 'staging' && (window as any).nightmareStagingActive) return true;
  }
  return false;
}

function updateClownFieldTimers(dt: number): void {
  if (!clownFieldTimers.length) return;
  const stepMs = Math.max(0, Math.min(dt || 0, 0.1)) * 1000;
  const due: ClownFieldTimer[] = [];
  clownFieldTimers = clownFieldTimers.filter((t) => {
    if (clownFieldTimerBlocked(t.kind)) return true;
    t.remainMs -= stepMs;
    if (t.remainMs > 0) return true;
    due.push(t);
    return false;
  });
  for (const t of due) {
    // 2026/12/26修正(周CU): 予約後にセーブが置き換わっていたら、置き換え前の
    // 報酬・登場・追跡開始を置き換え後の冒険で成立させない。悪夢登場の
    // 幕と停止旗だけは必ず解除する。
    if (clownAdventureReplaced(t.openedStoryFlags)) {
      if (t.kind === 'staging') {
        (window as any).nightmareStagingActive = false;
        const curtain = document.getElementById('nightmare-curtain');
        if (curtain) curtain.classList.remove('open');
      }
      continue;
    }
    const sceneChanged = typeof mazeSceneGeneration === 'number' && t.generation >= 0
      && t.generation !== mazeSceneGeneration;
    if (sceneChanged && t.kind === 'encounter') continue;
    if (sceneChanged && t.kind === 'staging') {
      // 幕と停止旗を残すとフィールドが止まったままになるので必ず解除する
      (window as any).nightmareStagingActive = false;
      const curtain = document.getElementById('nightmare-curtain');
      if (curtain) curtain.classList.remove('open');
      continue;
    }
    t.fn(sceneChanged);
  }
}
if (typeof window !== 'undefined') (window as any).updateClownFieldTimers = updateClownFieldTimers;

/** ピエロ劇場で移動してダーツを投げる。DOMが無い抽出環境だけ従来割合で即時判定する。 */
function runClownRoulette(elder: any): void {
  if (openClownTheaterDarts(elder)) return;
  elder.completed = true;
  const result = clownDartResultAtAngle(Math.random() * Math.PI * 2);
  scheduleClownFieldTimer('roulette', 0, (sceneChanged) => applyClownRouletteResult(elder, result, sceneChanged));
}
function applyClownRouletteResult(elder: any, result: ClownDartResult, sceneChanged: boolean = false): void {
  if (result === 'jackpot') {
    const curCoins = typeof window.coins === 'number' ? window.coins : 0;
    const reward = Math.max(40, Math.min(500, curCoins));
    if (typeof window.coins === 'number') window.coins += reward;
    if (typeof window !== 'undefined' && typeof (window as any).recordStageRunCoins === 'function') (window as any).recordStageRunCoins(reward);
    if (typeof window.updateCurrencyUI === 'function') window.updateCurrencyUI();
    if (typeof window.SFX !== 'undefined' && typeof window.SFX.fanfare === 'function') window.SFX.fanfare();
    if (typeof window.showToast === 'function') {
      window.showToast(`🎉 大当たり！ ピエロのポップコーンから コイン +${reward} をもらった！`);
    }
    if (typeof window.saveGame === 'function') window.saveGame(false);
  } else if (result === 'prize') {
    const cons = (window as any).consumables;
    if (cons && typeof cons.potion === 'number') cons.potion += 1;
    if (typeof window !== 'undefined' && typeof (window as any).recordStageRunItem === 'function') (window as any).recordStageRunItem('consumable:potion', 'きずぐすり', 1, '🧪');
    if (typeof window.SFX !== 'undefined' && typeof window.SFX.chest === 'function') window.SFX.chest();
    if (typeof window.showToast === 'function') {
      window.showToast('🎁 中当たり！ きずぐすりを 1こ もらった！');
    }
    if (typeof window.saveGame === 'function') window.saveGame(false);
  } else {
    // 2026/12/18 変更(ユーザー依頼): ハズレ・大外れとも即時戦闘にせず、
    // フィールドへ戻ってピエロとおにごっこする。捕まった時だけ戦闘になる。
    if (sceneChanged) {
      if (typeof window.showToast === 'function') window.showToast('ピエロ「あちゃー！ ハズレだよ！」');
      return;
    }
    if (result === 'nightmare') {
      startNightmareClownStaging(elder);
      return;
    }
    startPopcornClownTag(elder);
  }
}
/* ---------------------------------------------------------
   悪夢のポップコーンピエロの登場演出と追跡 (2026/12/10 追加)
   赤い幕とタイトル→仲間の警告→フィールドで追ってくる。
   捕まると戦闘(逃走可能。逃げれば追跡再開)。次の階へ行って
   逃げ切れば消える(無限逃走防止に時間上限も残す)。倒せば豪華な報酬。
--------------------------------------------------------- */
let nightmareChaseActive = false;
let nightmareChaseEnemy: any = null;
let nightmareChaseElapsed = 0;
let clownTagKind: 'miss' | 'nightmare' = 'nightmare';
let clownTagTimeLimit = 75;
let clownTagStartFloorIdx = 0; // おにごっこ開始時の階。次の階へ行けば逃げ切り
let clownTagStartStageNo: number | null = null; // 開始時のステージ。別ステージへ移ったら追跡は終わる(周O)
const NIGHTMARE_CHASE_TIME_LIMIT = 75;
const CLOWN_TAG_TIME_LIMIT = 45;

function nightmareChaseSetVignette(on: boolean): void {
  const el = document.getElementById('chase-vignette');
  if (!el) return;
  // 2026/12/25 修正(周AX): 赤い縁はステージ11の亡霊追跡と共有のため、
  // ピエロ追跡が終わっても亡霊が追跡中なら消さない(ステージ11で両方
  // 同時に追ってくることがあり、片方の終了で縁だけ消えていた)。
  if (!on && typeof (window as any).stage11ChaseState === 'function'
    && (window as any).stage11ChaseState().active) return;
  // 2026/12/16 修正(モーション点検ループ30): 入りは包絡済み(ループ18)だが
  // 終了時は赤い縁が二値で消えていた。脈動(opacity)と競合しない filter の
  // 遷移で消し、再開時は filter を戻して滑らかに入れる。
  if (on) {
    el.style.display = 'block';
    el.style.filter = '';
  } else if (el.style.display !== 'none') {
    el.style.filter = 'opacity(0)';
  }
}

/** おにごっこの開始位置。プレイヤーの隣ではなく、2マスほど離れた空きセルにする。 */
function clownTagSpawnPosition(elder: any): { x: number; z: number } {
  const px = player.position.x;
  const pz = player.position.z;
  if (typeof worldToCell === 'function' && typeof cellToWorldX === 'function' && typeof cellToWorldZ === 'function') {
    const pc = worldToCell(px, pz);
    const used = new Set<string>();
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) used.add(`${pc.r + dr},${pc.c + dc}`);
    }
    const cell = findNearbyFreeCell(pc.r, pc.c, used);
    if (cell) return { x: cellToWorldX(cell.c), z: cellToWorldZ(cell.r) };
  }
  const ex = elder && elder.mesh ? elder.mesh.position.x : px + 10;
  const ez = elder && elder.mesh ? elder.mesh.position.z : pz;
  const dx = ex - px;
  const dz = ez - pz;
  const len = Math.hypot(dx, dz) || 1;
  return { x: px + dx / len * 10, z: pz + dz / len * 10 };
}

/** 会話を挟んだおにごっこ開始の場面世代チェック(周AX)。 */
function clownTagGenerationChanged(generation: number): boolean {
  return typeof mazeSceneGeneration === 'number' && generation >= 0
    && generation !== mazeSceneGeneration;
}

function startPopcornClownTag(elder: any): void {
  const allyName = (() => {
    const fighters = (typeof getAllFighters === 'function') ? getAllFighters() : [];
    const named = fighters.find((f: any) => f && f.name && !f.isTrainer);
    return named ? named.name : '桜餅';
  })();
  const lines = [
    { name: 'ピエロのポップコーン', text: 'あちゃー！ ハズレだよ！ ぼくとおにごっこだ！' },
    { name: allyName, text: '捕まると戦いになるよ！ 次の階まで逃げ切ろう！' },
  ];
  // 2026/12/25 修正(周AX): 会話の間に場面が変わっていたら、別場面で
  // おにごっこを始めない(周Oの追跡残留と同系統。会話が後ろに継ぎ足された
  // 場合や開始待ちの間に移動した場合に、島・別ステージで始まり得た)。
  const tagGeneration = (typeof mazeSceneGeneration === 'number') ? mazeSceneGeneration : -1;
  const tagStoryFlags = clownOpenedStoryFlags();
  const begin = () => {
    // 2026/12/26修正(周CU): 会話中にセーブが置き換わっていたら始めない
    if (clownTagGenerationChanged(tagGeneration) || clownAdventureReplaced(tagStoryFlags)) {
      if (typeof window.showToast === 'function') {
        window.showToast('逃げ切った！ ピエロは幕の向こうへ消えた……', { duration: 4200 });
      }
      return;
    }
    const pos = clownTagSpawnPosition(elder);
    spawnClownTagChaser('miss', pos.x, pos.z, elder);
  };
  if (typeof window.showDialogue === 'function') window.showDialogue(lines, begin);
  else begin();
}

function startNightmareClownStaging(elder: any): void {
  const curtain = document.getElementById('nightmare-curtain');
  (window as any).nightmareStagingActive = true;
  if (typeof SFX !== 'undefined' && SFX.bossAppear) SFX.bossAppear();
  if (curtain) curtain.classList.add('open');
  // 2026/12/18 変更: 会話明けにプレイヤーのすぐ隣から始まらないよう、
  // おにごっこの開始位置は出現の瞬間に離れた空きセルから決める。
  scheduleClownFieldTimer('staging', 2100, () => {
    if (curtain) curtain.classList.remove('open');
    scheduleClownFieldTimer('staging', 600, () => {
      (window as any).nightmareStagingActive = false;
      const allyName = (() => {
        const fighters = (typeof getAllFighters === 'function') ? getAllFighters() : [];
        const named = fighters.find((f: any) => f && f.name && !f.isTrainer);
        return named ? named.name : '桜餅';
      })();
      const lines = [
        { name: allyName, text: 'ヤバそうなヤツに出会ったよ！ あれは…サーカスの悪夢だ！' },
        { name: '悪夢のポップコーンピエロ', text: 'ヒャハハ！ ボクと遊ぼうよ！ 逃げてもいいんだよ？' },
        { name: allyName, text: 'かなり強いよ！ 次の階まで逃げ切れば大丈夫！' },
      ];
      // 周AX: 通常ハズレと同じく、会話の間に場面が変わっていたら始めない
      const tagGeneration = (typeof mazeSceneGeneration === 'number') ? mazeSceneGeneration : -1;
      const tagStoryFlags = clownOpenedStoryFlags();
      const begin = () => {
        if (clownTagGenerationChanged(tagGeneration) || clownAdventureReplaced(tagStoryFlags)) {
          if (typeof window.showToast === 'function') {
            window.showToast('逃げ切った！ 悪夢のピエロは幕の向こうへ消えた……', { duration: 4200 });
          }
          return;
        }
        const pos = clownTagSpawnPosition(elder);
        spawnClownTagChaser('nightmare', pos.x, pos.z, elder);
      };
      if (typeof window.showDialogue === 'function') window.showDialogue(lines, begin);
      else begin();
    });
  });
}

function spawnClownTagChaser(kind: 'miss' | 'nightmare', x: number, z: number, elder?: any): void {
  if (nightmareChaseActive) return;
  // 2026/12/26修正(周DT): 会話明けの開始が戦闘中へ割り込んだら(協力マッチ
  // 成立等)、追跡・赤ビネット・敵追加を戦闘中へ成立させない。遅延処理
  // (encounter)は戦闘・会話・メニュー中は保留され、場面変化・セーブ
  // 置き換えで取り消されるため、戦闘後に開始位置を取り直して始める。
  // 種類・時間上限(45秒/75秒)・強さは不変。
  if ((window as any).battleState) {
    scheduleClownFieldTimer('encounter', 0, () => {
      const pos = elder ? clownTagSpawnPosition(elder) : { x, z };
      spawnClownTagChaser(kind, pos.x, pos.z, elder);
    });
    return;
  }
  // 周AX: おにごっこは迷宮探索中だけ始める(会話明けに島・ボスの間へ
  // 移っていた場合の保険。世代ガードと二重に守る)
  if (typeof currentMapMode !== 'undefined' && currentMapMode !== 'stage') return;
  let type: any;
  let hp: number;
  if (kind === 'nightmare') {
    const stats = (typeof getNightmareClownStatsForStage === 'function')
      ? getNightmareClownStatsForStage(currentStageNo)
      : { hp: 900, atk: 400, rewardBaseHp: 900 };
    hp = stats.hp;
    type = {
      name: '悪夢のポップコーンピエロ', color: 0x8f1420,
      build: window.buildNightmareClown || window.buildPopcornClown || (() => new THREE.Group()),
      baseHp: stats.hp, atk: stats.atk, catchMod: 0, element: 'dark' as ElementKey, uncatchable: true,
      // 2026/12/13 追加: HPを下げても経験値・コインは従来基準のままにする
      rewardBaseHp: stats.rewardBaseHp,
      fleeResistance: 0.1, moveName: '悪夢ジャグリング',
      skillProfile: { role: 'attack', name: '悪夢ジャグリング', dmgMult: 0.9, aoe: true, mpCost: 0, effectElement: 'dark', motion: 'smash', desc: '爆ぜるボールを全員に投げつける' },
    };
  } else {
    // 通常ハズレは従来の「強い魔物」の数値倍率を保ち、姿と名前だけピエロにする。
    const enemyTypes = window.ENEMY_TYPES || [];
    const baseEnemy = enemies.find(e => e && e.alive && !e.isBoss && !e.clownTag)?.type
      || enemyTypes[Math.min(enemyTypes.length - 1, Math.max(0, (currentStageNo || 2) * 3 - 1))];
    if (!baseEnemy) return;
    hp = Math.round(baseEnemy.baseHp * 1.35);
    type = {
      ...baseEnemy,
      name: 'ピエロのポップコーン',
      color: 0xffd23f,
      build: window.buildPopcornClown || baseEnemy.build || (() => new THREE.Group()),
      baseHp: hp,
      atk: Math.round(baseEnemy.atk * 1.15),
      catchMod: 0,
      uncatchable: true,
      fleeResistance: 0.1,
    };
  }
  // 周AX: 追跡状態の代入は土台敵が確定してから行う。以前は通常ハズレの
  // 土台が無い場合に kind・制限時間・開始階だけ書き換えて戻っていた。
  clownTagKind = kind;
  clownTagTimeLimit = kind === 'nightmare' ? NIGHTMARE_CHASE_TIME_LIMIT : CLOWN_TAG_TIME_LIMIT;
  clownTagStartFloorIdx = (typeof currentMazeFloorIdx !== 'undefined' && typeof currentMazeFloorIdx === 'number') ? currentMazeFloorIdx : 0;
  clownTagStartStageNo = (typeof currentStageNo === 'number') ? currentStageNo : null;
  const mesh = type.build();
  if (typeof window.enhanceCharacterModel === 'function') {
    window.enhanceCharacterModel(mesh, { outlineColor: 0x2d2030, accentColor: 0xff617a, accentIntensity: 0.62 });
  }
  let labelHeight: number | undefined;
  let markerPlace: { topY: number; scale: number } | null = null;
  if (typeof normalizeFieldBossMesh === 'function') {
    const normalized = normalizeFieldBossMesh(mesh,
      kind === 'nightmare'
        ? (typeof window.FIELD_GUARD_TARGET_HEIGHT === 'number' ? window.FIELD_GUARD_TARGET_HEIGHT : 3.1)
        : 2.7,
      kind === 'nightmare'
        ? (typeof window.FIELD_GUARD_MAX_SPAN === 'number' ? window.FIELD_GUARD_MAX_SPAN : 3.5)
        : 3.1);
    labelHeight = normalized.height + 0.5;
    markerPlace = { topY: normalized.topY, scale: normalized.scale };
  } else {
    mesh.scale.set(1.6, 1.6, 1.6);
    mesh.userData.baseScale = 1.6;
  }
  mesh.position.set(x, 0, z);
  // 2026/12/25 修正(周AX): 出現直後の溜め(1.2秒)の間、向きが初期値の
  // まま背中を向けて止まっていた。出現時から主人公を向かせる。
  mesh.rotation.y = Math.atan2(player.position.x - x, player.position.z - z);
  if (window.scene) window.scene.add(mesh);
  const marker = buildEnemyAlertMarker(true);
  mesh.add(marker);
  mesh.userData.chaseMarker = marker;
  marker.visible = true;
  marker.material.color.setHex(0xff2020);
  if (markerPlace && typeof placeFieldBossMarker === 'function') {
    placeFieldBossMarker(marker, markerPlace.topY, markerPlace.scale, 2.0);
  }
  nightmareChaseEnemy = {
    mesh, type,
    hp, maxHp: hp,
    alive: true,
    clownTag: true,
    clownTagKind: kind,
    chaseStartAt: performance.now() + 1200,
    isNightmareClown: kind === 'nightmare',
    isGuardBoss: false,
    wasChasing: true,
    visionRange: 999,
    visionAngle: -1,
    wanderTarget: new THREE.Vector3(x, 0, z),
    wanderTimer: 0,
    isDiscountSticker: false,
    fleeWhenSpotted: false,
    chaseEvent: true,
    fleeableEvent: true, // 戦闘から逃げられる(逃げれば追跡が再開する)
    chasePath: [] as Array<{ r: number; c: number }>,
    chasePathTimer: 0,
    eventGroupSize: 1,
    alertMarkerOn: true,
    rewardCoinMult: kind === 'nightmare' ? 6 : 2.2,
    rewardExpMult: kind === 'nightmare' ? 3 : 1.5,
    displayLevel: rollDisplayLevelForStage(currentStageNo || 2, kind === 'nightmare'),
    labelHeight,
  };
  enemies.push(nightmareChaseEnemy);
  // 2026/12/16 修正(モーション点検ループ30): 会話明けに等倍で二値出現して
  // いた(亡霊・ミミックはせり上がり済み)。追跡速度・判定は不変。
  beginEnemySpawnRise(nightmareChaseEnemy);
  nightmareChaseActive = true;
  nightmareChaseElapsed = 0;
  nightmareChaseSetVignette(true);
  if (typeof window.showToast === 'function') {
    window.showToast(kind === 'nightmare'
      ? '悪夢のポップコーンピエロが追ってくる！ 次の階まで逃げて！'
      : 'ピエロが追ってくる！ 捕まると戦いだよ！ 次の階まで逃げて！', { duration: 4200 });
  }
}

function finishNightmareChase(clearedBy: 'escape' | 'defeat' | 'timeout'): void {
  const kind = clownTagKind;
  nightmareChaseActive = false;
  clownTagStartStageNo = null;
  nightmareChaseSetVignette(false);
  if (nightmareChaseEnemy) {
    if (clearedBy !== 'defeat') {
      nightmareChaseEnemy.alive = false;
      // 2026/12/16 修正(モーション点検ループ30): 逃げ切り・時間切れで姿が
      // 二値で消えていた(亡霊はフェード済み)。共通フェードで薄れて消し、
      // 破棄はフェード側が行う。フェードが無い抽出環境では従来どおり
      // 即時に外して破棄する(ループ15の破棄漏れ対策を維持)。
      if (nightmareChaseEnemy.mesh && typeof beginEnemyMeshFadeOut === 'function') {
        beginEnemyMeshFadeOut(nightmareChaseEnemy.mesh);
      } else {
        if (window.scene && nightmareChaseEnemy.mesh) window.scene.remove(nightmareChaseEnemy.mesh);
        if (nightmareChaseEnemy.mesh && typeof disposeStageGeometry === 'function') {
          disposeStageGeometry(nightmareChaseEnemy.mesh);
        }
      }
      const idx = enemies.indexOf(nightmareChaseEnemy);
      if (idx >= 0) enemies.splice(idx, 1);
    }
    nightmareChaseEnemy = null;
  }
  if (typeof window.showToast === 'function') {
    window.showToast(clearedBy === 'escape'
      ? (kind === 'nightmare' ? '逃げ切った！ 悪夢のピエロは幕の向こうへ消えた……' : '逃げ切った！ ピエロは幕の向こうへ消えた……')
      : clearedBy === 'timeout'
        ? 'ピエロはあきらめて、幕の向こうへ消えた……'
        : (kind === 'nightmare' ? '悪夢のピエロを倒した！' : 'ピエロを倒した！'), { duration: 4200 });
  }
}

/**
 * 2026/12/24 修正(周O): おにごっこの途中で場面が変わったら、ピエロの姿は
 * 場面片付けで消えているのに追跡フラグだけ残り、別ステージで見えない
 * 追跡が時間切れ・逃げ切りのトーストを遅れて出していた。姿のフェードは
 * せず(破棄済み)、次の階への逃げ切りだけ従来どおり知らせる。
 */
function resetNightmareChaseAfterSceneChange(escaped: boolean): void {
  const kind = clownTagKind;
  nightmareChaseActive = false;
  nightmareChaseEnemy = null;
  nightmareChaseElapsed = 0;
  clownTagStartStageNo = null;
  nightmareChaseSetVignette(false);
  if (escaped && typeof window.showToast === 'function') {
    window.showToast(kind === 'nightmare'
      ? '逃げ切った！ 悪夢のピエロは幕の向こうへ消えた……'
      : '逃げ切った！ ピエロは幕の向こうへ消えた……', { duration: 4200 });
  }
}

/**
 * 2026/12/26修正(周CU): セーブ競合控え復元・ファイル読み込みで冒険が
 * 置き換わったら、置き換え前の劇場・遅延処理・おにごっこ追跡を畳む。
 * 以前は劇場を開いたまま/ダーツを投げた直後/追跡中に復元すると、
 * 置き換え前の報酬・追跡(種類・時間上限・強さ)が置き換え後の冒険で
 * そのまま成立し、捕まれば置き換え前の強さで戦闘が始まっていた。
 * 投げた後の劇場はイベント消費済みとしてピエロを片付け、投げる前は
 * 未消費のまま閉じる。割合・時間上限(45秒/75秒)・強さ・報酬・
 * 解放条件・セーブ形式は変えない。
 */
function resetClownTheaterForSaveRestore(): void {
  if (clownTheaterState) {
    const state = clownTheaterState;
    const thrown = state.phase !== 'aim';
    state.phase = 'done';
    closeClownTheater();
    if (state.elder) {
      state.elder.promptAnswered = true;
      if (thrown) {
        state.elder.completed = true;
        state.elder.fading = true;
        if (state.elder.mesh && typeof beginEnemyMeshFadeOut === 'function') {
          beginEnemyMeshFadeOut(state.elder.mesh);
        }
      }
    }
  }
  clownFieldTimers = [];
  // 2026/12/26修正(周DT): 悪夢の幕・赤ビネット・声かけ確認は、登場/追跡
  // フラグとの組み合わせによらず必ず閉じる。以前はフラグが先に落ちた
  // 組み合わせ(場面掃除・戦闘割り込み等)で幕や赤い縁だけが置き換え後の
  // 冒険へ残り得た。ビネットはステージ11亡霊追跡中なら関数側で消さない。
  // 声かけ確認は専用idで閉じ、置き換え前の文言・選択を残さない
  // (onYes側の冒険一致ガードは従来どおり二重に守る)。
  (window as any).nightmareStagingActive = false;
  const curtain = document.getElementById('nightmare-curtain');
  if (curtain) curtain.classList.remove('open');
  if (typeof (window as any).closeConfirmDialog === 'function') {
    (window as any).closeConfirmDialog('clown-theater-confirm');
  }
  nightmareChaseElapsed = 0;
  clownTagStartStageNo = null;
  nightmareChaseSetVignette(false);
  if (nightmareChaseActive || nightmareChaseEnemy) {
    nightmareChaseActive = false;
    if (nightmareChaseEnemy) {
      nightmareChaseEnemy.alive = false;
      if (nightmareChaseEnemy.mesh && typeof beginEnemyMeshFadeOut === 'function') {
        beginEnemyMeshFadeOut(nightmareChaseEnemy.mesh);
      } else {
        if (window.scene && nightmareChaseEnemy.mesh) window.scene.remove(nightmareChaseEnemy.mesh);
        if (nightmareChaseEnemy.mesh && typeof disposeStageGeometry === 'function') {
          disposeStageGeometry(nightmareChaseEnemy.mesh);
        }
      }
      const idx = enemies.indexOf(nightmareChaseEnemy);
      if (idx >= 0) enemies.splice(idx, 1);
      nightmareChaseEnemy = null;
    }
  }
}
(window as any).resetClownTheaterForSaveRestore = resetClownTheaterForSaveRestore;

/** 悪夢ピエロ追跡の進行(毎フレーム)。ゴール到達・時間切れ・撃破を判定する。 */
function updateNightmareClownChase(dt: number): void {
  if (!nightmareChaseActive) return;
  if (typeof dialogueOpen !== 'undefined' && dialogueOpen) return;
  if (battleState) return;
  // 2026/12/18 ユーザー決定: 次の階へ行って逃げ切れたらピエロはいなくなる。
  // 階移動で敵一覧が作り直されても「倒した」扱いにしないよう先に判定する。
  const floorIdx = (typeof currentMazeFloorIdx !== 'undefined' && typeof currentMazeFloorIdx === 'number') ? currentMazeFloorIdx : clownTagStartFloorIdx;
  // 別ステージへ移ったら追跡は終わる(周O。時間切れ扱いのトーストは出さない)
  if (clownTagStartStageNo !== null && typeof currentStageNo === 'number'
    && currentStageNo !== clownTagStartStageNo) {
    resetNightmareChaseAfterSceneChange(false);
    return;
  }
  // 場面が作り直されてピエロが敵一覧から消えていたら、見えない追跡を残さない。
  // 同じステージで階が変わっていた場合だけ「逃げ切り」として知らせる。
  if (!nightmareChaseEnemy || !enemies.includes(nightmareChaseEnemy)) {
    resetNightmareChaseAfterSceneChange(floorIdx !== clownTagStartFloorIdx);
    return;
  }
  if (currentMapMode !== 'stage') { resetNightmareChaseAfterSceneChange(false); return; }
  if (floorIdx !== clownTagStartFloorIdx) { finishNightmareChase('escape'); return; }
  if (!nightmareChaseEnemy.alive) { finishNightmareChase('defeat'); return; }
  nightmareChaseElapsed += dt;
  if (nightmareChaseElapsed >= clownTagTimeLimit) { finishNightmareChase('timeout'); return; }
}
window.updateNightmareClownChase = updateNightmareClownChase;
window.nightmareClownChaseState = () => ({
  active: nightmareChaseActive,
  enemyAlive: !!(nightmareChaseEnemy && nightmareChaseEnemy.alive),
  elapsed: nightmareChaseElapsed,
  kind: clownTagKind,
  timeLimit: clownTagTimeLimit,
});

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
  // 2026/12/09 追加(Phase 0): 老人のセルを配置台帳に記録する
  if (typeof currentPlacementLedger !== 'undefined' && currentPlacementLedger) currentPlacementLedger.claim(cell.r, cell.c, 'elder');
  spawnMysteryElder(cellToWorldX(cell.c), cellToWorldZ(cell.r));
}

/**
 * 謎の老人(ピエロ)の上下動 (2026/12/16 追加・モーション点検
 * ループ57)。|sin| は接地の瞬間に速度が -0.132→+0.132 と跳ぶ
 * 尖点だった。sin の絶対値が0.25未満の間だけ包絡を掛けて速度を
 * 0へ寄せ、0.25以上・山0.06・周期は従来式と完全一致させる。
 */
function mysteryElderBobY(tSec: number): number {
  const s = Math.abs(Math.sin(tSec * 2.2));
  if (s >= 0.25) return s * 0.06;
  const e = s / 0.25;
  return s * (e * e * (3 - 2 * e)) * 0.06;
}

let mysteryElderPhaseSec = 0;
function updateMysteryElderTrigger(dt: number = 0.016): void {
  if (mysteryElders.length === 0) return;
  mysteryElderPhaseSec += Math.max(0, dt);
  const t0 = mysteryElderPhaseSec;
  for (const elder of mysteryElders) {
    if (elder.ring) elder.ring.rotation.z = t0 * 0.7;
    // お手玉のボールが体の周りを回る
    if (elder.balls && elder.balls.length) {
      elder.balls.forEach((ball: any, i: number) => {
        const a = t0 * 2.4 + (i * Math.PI * 2) / elder.balls.length;
        ball.position.set(Math.cos(a) * 0.55, 1.05 + Math.sin(t0 * 3 + i * 2.1) * 0.16, Math.sin(a) * 0.55);
      });
    }
    // ループ32: 退場フェード中は上下動でフェードの浮き上がりを上書きしない
    if (elder.mesh && !elder.fading) elder.mesh.position.y = mysteryElderBobY(t0); // loop57: 接地の速度跳びを消す
    // 2026/12/25 修正(周AX): 劇場ピエロの向きが配置時のまま固定で、
    // 北から近づくと背中を向けたまま確認ダイアログが出ていた。
    // 近づいた主人公へ滑らかに向き、離れたらその向きのまま待機する
    // (上下動・お手玉・判定は不変)。
    const elderPlayer = window.player;
    if (elder.mesh && !elder.fading && elderPlayer) {
      const edx = elderPlayer.position.x - elder.mesh.position.x;
      const edz = elderPlayer.position.z - elder.mesh.position.z;
      if (Math.hypot(edx, edz) < 8) {
        const targetYaw = Math.atan2(edx, edz);
        const yawDiff = Math.atan2(
          Math.sin(targetYaw - elder.mesh.rotation.y),
          Math.cos(targetYaw - elder.mesh.rotation.y));
        elder.mesh.rotation.y += yawDiff * (1 - Math.exp(-8 * Math.max(dt, 0)));
      }
    }
  }
  if (typeof window.confirmDialogOpen !== 'undefined' && window.confirmDialogOpen) return;
  if (typeof window.dialogueOpen !== 'undefined' && window.dialogueOpen) return;
  if (typeof window.battleLocked !== 'undefined' && window.battleLocked) return;
  const player = window.player;
  if (!player) return;

  for (const elder of mysteryElders) {
    // 2026/12/09 追加: ダイアログ表示中は先に return しているため、残った promptOpen は古い待ち状態として戻す
    if (elder.promptOpen) elder.promptOpen = false;
    if (elder.completed || !elder.mesh) continue;
    const dist = Math.hypot(player.position.x - elder.mesh.position.x, player.position.z - elder.mesh.position.z);
    if (dist < 1.9 && !elder.promptAnswered) {
      // 2026/12/26修正(周CU): 声かけ時点の冒険を覚え、確認中にセーブが
      // 置き換わっていたら置き換え後の冒険で劇場を開かない
      const offeredStoryFlags = clownOpenedStoryFlags();
      // 2026/12/03 修正(バグ修正の弾・M3): 開けたときだけ promptOpen を立てる。
      // (この更新ループは window.confirmDialogOpen で先に return しているが、順番だけは直しておく)
      if (typeof window.openConfirmDialog === 'function') {
        const opened = window.openConfirmDialog({
          id: 'clown-theater-confirm', // 周DT: セーブ置き換えの畳みで名指しで閉じるため
          message: 'ピエロのポップコーン「やっほー！ ピエロ劇場でダーツ運試し、やってくかい？ 回る的を狙って、長押しで力をためて投げるんだ。風とぼくの邪魔に気をつけてね！大当たりはコイン倍増、中当たりはきずぐすり、ハズレはぼくとおにごっこだよ！ 大外れは、とんでもないのが追ってくるから気をつけてね！」',
          yesLabel: '劇場でダーツを投げる',
          noLabel: 'やめておく',
          initialFocus: 'no',
          keyboardFollowsFocus: true, // 2026/12/10 誤タップ点検: 近づくと出る確認のため、決定キーの誤爆で強い魔物戦にならないよう安全側を初期選択にする
          onYes: () => {
            elder.promptOpen = false;
            if (clownAdventureReplaced(offeredStoryFlags)) { elder.promptAnswered = true; return; }
            if (typeof window.SFX !== 'undefined' && typeof window.SFX.drumroll === 'function') window.SFX.drumroll();
            runClownRoulette(elder);
          },          onNo: () => {
            elder.promptOpen = false;
            elder.promptAnswered = true;
          },
        });
        if (opened) elder.promptOpen = true;
        if (opened && typeof window.SFX !== 'undefined' && typeof window.SFX.drumroll === 'function') window.SFX.drumroll();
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
  // 2026/12/03 修正(バグ修正の弾・M3): 開けたときだけ promptOpen を立てる。
  const hasPendingBox = typeof (window as any).hasCorridorRewardPending === 'function'
    && (window as any).hasCorridorRewardPending(c.stageNo);
  const opened = openConfirmDialog({
    message: hasPendingBox
      ? '学びの回廊に 入場しますか？\nまだ受け取っていない ごほうび箱があるよ'
      : '学びの回廊に 入場しますか？\n鳥居をくぐって 3つの クイズに 挑戦しよう',
    onYes: () => {
      c.promptOpen = false;
      // 2026/10/07 追加: 入場の確認で出していた体験型ガイドの指を消す(次は最初のクイズで出る)
      if (typeof window.corridorGuideHide === 'function') window.corridorGuideHide();
      // 2026/12/26修正(周CP): 確認を開いたまま設定からセーブを復元すると、
      // 置き換え後の冒険では未解放のステージの回廊へ入れてしまった。
      // 確定時点の解放状態で再確認する(解放条件そのものは不変)。
      const stages: any[] = (typeof window !== 'undefined' && Array.isArray(window.STAGES)) ? window.STAGES : [];
      const stage = stages.find((s: any) => s && s.no === c.stageNo);
      if (stage && !stage.unlocked) {
        c.promptAnswered = true;
        if (typeof window.showToast === 'function') {
          window.showToast('まだ解放されていない ステージの回廊だよ');
        }
        return;
      }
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
  if (opened) c.promptOpen = true;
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
let villagerInteractLastCallMs = 0;

/**
 * 迷路内に村人NPCを1体配置する。
 */
function spawnVillagerNPC(x: number, z: number, dialogueLines: any, speakerHint?: string): void {
  const lines = Array.isArray(dialogueLines) ? dialogueLines : [dialogueLines];
  const names = Array.from(new Set(lines
    .filter((line: any) => line && typeof line === 'object' && typeof line.name === 'string')
    .map((line: any) => line.name)));
  // セリフが関数の場合も話者登録に含める(表情・会話アニメが届くように)
  if (speakerHint && !names.includes(speakerHint)) names.push(speakerHint);
  // 2026/11/04 変更: 話し手の名前で見た目を変える(以前は全員同じ老人モデルだった)。
  // セリフが関数で名前が取れない場面(ステージ2の桜餅等)は、4つ目の引数で話し手を教える。
  const lookName: string = speakerHint || (names[0] as string) || '';
  let mesh: any;
  if (lookName === '桜餅' && typeof window.buildSweetPotatoNPC === 'function') {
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
  if (typeof (window as any).registerAssetPendingModel === 'function') {
    (window as any).registerAssetPendingModel(mesh, () => {
      const fresh = (window as any).buildVillagerNPC({ name: lookName });
      if (fresh) { fresh.position.set(0, 0, 0); fresh.rotation.set(0, 0, 0); }
      return fresh;
    });
  }
  mesh.userData.dialogueSpeakerNames = names;
  const registry = ((window as any).dialogueSpeakerRegistry ||= []);
  registry.push({ mesh, names });
  villagerNPCs.push({ mesh, dialogueLines, cooldownUntil: 0 });
}

let villagerIdlePhaseSec = 0;
/** 村人の待機アニメーション(毎フレーム呼び出す。会話中も向き補間だけ進めるためmainの停止分岐からも呼ぶ) */
function updateVillagerIdle(dt: number): void {
  // 2026/12/16 追加: 素材到着後の常駐表示の作り直しは、従来 main の
  // フィールドUI再開分岐でしか呼ばれず、島や通常の迷宮探索では
  // 手組み姿のまま残ることがあった。村人更新からも進める
  // (戦闘中は refreshAssetPendingModels 側で止まる)。
  if (typeof (window as any).refreshAssetPendingModels === 'function') {
    (window as any).refreshAssetPendingModels();
  }
  const pendingKeepers: any[] = (window as any).vtPendingKeepers || [];
  if (pendingKeepers.length) { villagerNPCs.push(...pendingKeepers); (window as any).vtPendingKeepers = []; }
  // 話しかけた主人公の向きもなめらかに回す
  const pl = (window as any).player;
  if (pl && typeof pl.userData?.faceTargetYaw === 'number') {
    let diff = pl.userData.faceTargetYaw - pl.rotation.y;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    pl.rotation.y += diff * (1 - Math.exp(-8 * Math.max(0, dt)));
    if (typeof (window as any).playerAngle === 'number') (window as any).playerAngle = pl.rotation.y;
    if (Math.abs(diff) < 0.01) delete pl.userData.faceTargetYaw;
  }
  if (villagerNPCs.length === 0) return;
  villagerIdlePhaseSec += Math.max(0, dt);
  const t0 = villagerIdlePhaseSec;
  villagerNPCs.forEach((v, villagerIndex) => {
    // 2026/12/24 修正(リリース前チェック): 仲良し2人組は素材クリップ・呼吸・
    // まばたきが止まり、相方は完全静止だった。本人と相方の両方を進める
    // (傾きは下の待機処理が後から書くため競合しない)。
    if (v.mesh && typeof v.mesh.userData?.friendlyPairStageNo === 'number'
      && typeof (window as any).updateCharacterPresentation === 'function') {
      (window as any).updateCharacterPresentation(v.mesh, performance.now());
      const partner = v.mesh.userData.friendlyPairPartner;
      if (partner) (window as any).updateCharacterPresentation(partner, performance.now());
    }
    // 2026/11/19 追加: ブロックキャラの村人は、待機の動き(idle)を進める。ゆらゆらの傾きは従来モデルだけ
    if (v.mesh && v.mesh.userData.blockyMixer && typeof window.updateBlockyHeroMixer === 'function') {
      window.updateBlockyHeroMixer(v.mesh, performance.now());
    } else if (v.mesh && v.mesh.userData.kenneyMixer && typeof (window as any).updateKenneyGlbMixer === 'function') {
      // 2026/12/16 追加: Kenney Mini Characters 村人は待機クリップを進める(傾きは付けない)
      (window as any).updateKenneyGlbMixer(v.mesh, performance.now());
    } else if (v.mesh) {
      const ud = v.mesh.userData;
      // 全員が同じ位相で傾かないよう、配置座標と並び順から決定的な位相差を付ける
      // (乱数だとステージへ入り直すたびに変わるため使わない)
      if (typeof ud.villagerIdlePhaseOffset !== 'number') {
        const seed = Math.sin(v.mesh.position.x * 12.9898 + v.mesh.position.z * 78.233 + villagerIndex * 37.719) * 43758.5453;
        ud.villagerIdlePhaseOffset = (seed - Math.floor(seed)) * Math.PI * 2;
        // 出現直後も傾きが跳ばないよう、現在の傾きから待機傾きへ寄せる
        ud.villagerTiltBlendFrom = v.mesh.rotation.z;
        ud.villagerTiltBlendElapsed = 0;
      }
      if (ud.dialogueTalkAnim) {
        // 会話中はトークアニメ側が傾きを書く。終了を検知できるよう記録だけする
        ud.villagerWasTalking = true;
      } else {
        if (ud.villagerWasTalking) {
          // 会話終了直後: トークアニメの最終傾き(基準へ戻した値)から
          // 待機傾きへ直接跳ばさず、現在値を控えて短時間で寄せる
          // (以前は最大0.06rad=待機振幅0.03の2倍ぶん跳んでいた)
          ud.villagerWasTalking = false;
          ud.villagerTiltBlendFrom = v.mesh.rotation.z;
          ud.villagerTiltBlendElapsed = 0;
        }
        const idleTilt = Math.sin(t0 * 1.1 + ud.villagerIdlePhaseOffset) * 0.03;
        if (typeof ud.villagerTiltBlendElapsed === 'number' && ud.villagerTiltBlendElapsed < 0.22) {
          // フレーム落ちのdtで1フレーム完了させない
          ud.villagerTiltBlendElapsed += Math.min(Math.max(0, dt), 0.05);
          const blendRaw = Math.min(1, ud.villagerTiltBlendElapsed / 0.22);
          const blend = blendRaw * blendRaw * (3 - 2 * blendRaw);
          v.mesh.rotation.z = ud.villagerTiltBlendFrom + (idleTilt - ud.villagerTiltBlendFrom) * blend;
        } else {
          v.mesh.rotation.z = idleTilt;
        }
      }
    }
    // 2026/12/24修正(周F終了後状態): 会話が終わったら元の向きへなめらかに戻す
    if (v.mesh && typeof v.mesh.userData.villagerHomeYaw === 'number'
      && !(typeof window.dialogueOpen !== 'undefined' && window.dialogueOpen)
      && !(typeof window.battleState !== 'undefined' && window.battleState)
      && typeof v.mesh.userData.faceTargetYaw !== 'number') {
      const homeDiff = Math.atan2(
        Math.sin(v.mesh.userData.villagerHomeYaw - v.mesh.rotation.y),
        Math.cos(v.mesh.userData.villagerHomeYaw - v.mesh.rotation.y));
      if (Math.abs(homeDiff) > 0.01) v.mesh.userData.faceTargetYaw = v.mesh.userData.villagerHomeYaw;
    }
    // 話しかけられた向きへなめらかに回る(開始瞬間の跳び防止)
    if (v.mesh && typeof v.mesh.userData.faceTargetYaw === 'number') {
      let diff = v.mesh.userData.faceTargetYaw - v.mesh.rotation.y;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      v.mesh.rotation.y += diff * (1 - Math.exp(-8 * Math.max(0, dt)));
      if (Math.abs(diff) < 0.01) delete v.mesh.userData.faceTargetYaw;
    }
    // 2026/12/24修正(周L終了後状態): 仲良し2人組の相方も会話中は
    // 主人公を向き、会話・勝負が終わったら相方同士の向きへ戻す。
    // 以前は本人だけが主人公を向き、相方は背を向けた本人を見続けて
    // 掛け合いに参加していない姿のままだった(会話内容・報酬は不変)。
    const pairPartner = v.mesh?.userData?.friendlyPairPartner;
    if (pairPartner && pairPartner.userData) {
      if (typeof pairPartner.userData.friendlyPairHomeYaw === 'number'
        && !(typeof window.dialogueOpen !== 'undefined' && window.dialogueOpen)
        && !(typeof window.battleState !== 'undefined' && window.battleState)
        && typeof pairPartner.userData.faceTargetYaw !== 'number') {
        const partnerHomeDiff = Math.atan2(
          Math.sin(pairPartner.userData.friendlyPairHomeYaw - pairPartner.rotation.y),
          Math.cos(pairPartner.userData.friendlyPairHomeYaw - pairPartner.rotation.y));
        if (Math.abs(partnerHomeDiff) > 0.01) {
          pairPartner.userData.faceTargetYaw = pairPartner.userData.friendlyPairHomeYaw;
        }
      }
      if (typeof pairPartner.userData.faceTargetYaw === 'number') {
        let partnerDiff = pairPartner.userData.faceTargetYaw - pairPartner.rotation.y;
        partnerDiff = Math.atan2(Math.sin(partnerDiff), Math.cos(partnerDiff));
        pairPartner.rotation.y += partnerDiff * (1 - Math.exp(-8 * Math.max(0, dt)));
        if (Math.abs(partnerDiff) < 0.01) delete pairPartner.userData.faceTargetYaw;
      }
    }
  });
}

/** 村人への近接判定+入力処理(毎フレーム呼び出す) */
function updateVillagerProximity(): void {
  const keys = window.keys || {};
  const keyDown = !!(keys['z'] || keys['enter'] || keys[' ']);
  const nowMs = performance.now();
  const justPressed = fieldInteractJustPressed(
    keyDown, villagerInteractKeyWasDown, villagerInteractLastCallMs, nowMs);
  villagerInteractKeyWasDown = keyDown;
  villagerInteractLastCallMs = nowMs;
  // 2026/12/24修正(周S): 操作停止分岐(会話/確認/メニュー中)からも呼ばれ、
  // キー状態だけ同期してヒントを消す。以前は停止中に近接判定が止まるため
  // 「話す」ヒントがモーダルの上に残り、閉じた瞬間に押しっぱなしの決定キーで
  // 再会話ループにもなっていた(トレーナー側の同期と同系統)。
  if (villagerNPCs.length === 0) {
    if (typeof updateVillagerHint === 'function') updateVillagerHint(false);
    return;
  }
  if ((typeof window.dialogueOpen !== 'undefined' && window.dialogueOpen)
    || (typeof window.confirmDialogOpen !== 'undefined' && window.confirmDialogOpen)
    || (typeof window.battleState !== 'undefined' && window.battleState)
    || (typeof isFieldMenuOpen === 'function' && isFieldMenuOpen())
    || (typeof stageSelectOpen !== 'undefined' && stageSelectOpen)
    || (typeof fishingStartConfirmOpen !== 'undefined' && fishingStartConfirmOpen)) {
    if (typeof updateVillagerHint === 'function') updateVillagerHint(false);
    return;
  }

  const player = window.player;
  if (!player) {
    if (typeof updateVillagerHint === 'function') updateVillagerHint(false);
    return;
  }

  for (const v of villagerNPCs) {
    if (!v.mesh || (v as any).idleOnly) continue;
    const dist = Math.hypot(player.position.x - v.mesh.position.x, player.position.z - v.mesh.position.z);
    const near = dist < VILLAGER_TRIGGER_DIST;
    if (near && typeof updateVillagerHint === 'function') updateVillagerHint(true);
    if (near && justPressed && performance.now() >= v.cooldownUntil) {
      v.cooldownUntil = performance.now() + 800;
      // 2026/12/15 追加(同系統点検): 話す相手と向かい合う向きにする
      // (村人が背を向けたまま話す形を避ける。会話内容は不変)
      if (v.mesh) {
        // 2026/12/24修正(周F終了後状態): 会話前の向きを控え、会話後に戻す。
        // 控えないと話しかけた方向を向いたまま待機へ戻らなかった。
        if (typeof v.mesh.userData.villagerHomeYaw !== 'number') {
          v.mesh.userData.villagerHomeYaw = v.mesh.rotation.y;
        }
        v.mesh.userData.faceTargetYaw = Math.atan2(player.position.x - v.mesh.position.x, player.position.z - v.mesh.position.z);
        // 2026/12/24修正(周L): 仲良し2人組の相方も主人公を向く
        // (元の向きは配置時の friendlyPairHomeYaw。無ければ今の向きを控える)
        const talkPartner = v.mesh.userData.friendlyPairPartner;
        if (talkPartner && talkPartner.userData) {
          if (typeof talkPartner.userData.friendlyPairHomeYaw !== 'number') {
            talkPartner.userData.friendlyPairHomeYaw = talkPartner.rotation.y;
          }
          talkPartner.userData.faceTargetYaw = Math.atan2(
            player.position.x - talkPartner.position.x,
            player.position.z - talkPartner.position.z);
        }
        // 主人公も即時でなく、向き変数へ寄せて次の移動開始で跳ばないようにする
        const targetYaw = Math.atan2(v.mesh.position.x - player.position.x, v.mesh.position.z - player.position.z);
        player.userData.faceTargetYaw = targetYaw; // playerAngleは回転に追随させる(先に跳ばさない)
      }
      const lines = (typeof v.dialogueLines === 'function') ? v.dialogueLines() : v.dialogueLines;
      // 2026/12/03 追加(de): 仲良し2人組は会話のあとに返事の選択肢を出すため、
      // onDialogueComplete があれば showDialogue に渡す(村人には無いので従来通り)。
      const onComplete = (v as any).onDialogueComplete;
      if (typeof window.showDialogue === 'function' && lines) {
        if (typeof onComplete === 'function') window.showDialogue(lines, onComplete);
        else window.showDialogue(lines);
      }
      return;
    }
    if (near) return;
  }
  if (typeof updateVillagerHint === 'function') updateVillagerHint(false);
}

function updateVillagerHint(visible: boolean): void {
  const el = document.getElementById('villager-talk-hint');
  if (!el) return;
  // 2026/12/09 追加(実機指摘): 会話・モーダル中は「話す」ヒントを出さない
  if (visible && ((typeof dialogueOpen !== 'undefined' && dialogueOpen)
    || (typeof isAnyModalOpen === 'function' && isAnyModalOpen()))) visible = false;
  // 2026/12/05 追加(FTUE監査): 静的文面のキー表記を端末に合わせる(島NPCのヒントと同対応)
  if (visible && typeof interactKeyLabel === 'function') {
    const label = `${interactKeyLabel()} で 話す`;
    if (el.textContent !== label) el.textContent = label;
  }
  // 2026/12/16 修正(モーション点検ループ26): 入りは field-badge-in で
  // 寄せ済みだったが、離れた瞬間は display 切替で二値消失していた。
  // 無限の島表示(ループ25)と同じく display は残し、不透明度と
  // visibility の遷移で出し入れする(判定・文言は不変)。
  if (visible) {
    el.style.display = 'block';
    el.style.opacity = '1';
    el.style.visibility = 'visible';
  } else if (el.style.display !== 'none') {
    el.style.opacity = '0';
    el.style.visibility = 'hidden';
  }
}
window.updateVillagerHint = updateVillagerHint;

/* ---------------------------------------------------------
   迷宮内のモンスター会話イベント (2026/11/09 追加)
   ステージ内の行き止まりや部屋にモンスターNPCペアを配置し、
   話しかけるとモンスター同士の掛け合い／主人公とのやりとりが発生する。
   バトルにはならない「友好的なモンスター」として出現し、
   会話後に小さな回復アイテム(HP回復トースト)を贈る。
--------------------------------------------------------- */

/**
 * 会話ペアの位置が壁・扉のメッシュに食い込まないか (2026/12/09 追加: イベント刷新)。
 * 壁コライダー(取り外し可能な扉の壁を含む)を半径ぶん広げて判定し、
 * 栄養の扉のパネル中心からも距離を取る。モデル半径の目安は0.7。
 */
function pairPositionClearOfWalls(px: number, pz: number, radius: number): boolean {
  if (typeof mazeWallColliders !== 'undefined') {
    for (const col of mazeWallColliders) {
      if (px > col.minX - radius && px < col.maxX + radius && pz > col.minZ - radius && pz < col.maxZ + radius) return false;
    }
  }
  if (typeof nutritionDoors !== 'undefined') {
    for (const door of nutritionDoors) {
      if (Math.hypot(px - door.x, pz - door.z) < radius + 0.6) return false;
    }
  }
  return true;
}
window.pairPositionClearOfWalls = pairPositionClearOfWalls;

/** 仲良し2人組の相方を置く位置の上限距離 (2026/12/11 追加: 実機報告「どのステージでも離れ離れ」)。
 *  モデル半径0.7×2体が並んで見える距離に収める。 */
const FRIENDLY_PAIR_MAX_DISTANCE = 1.6;

/**
 * 仲良し2人組の相方(pairB)の置き場所を選ぶ (2026/12/11 追加)。
 * 以前は開いた隣セルの中心寄り(共有辺から1.4)に置いていたため、pairA がセル中心でも
 * 3.9離れ、固定座標のステージでは前ステージのグリッドを引いて5.0まで開いていた。
 * pairA の周り半径1.2〜1.5の輪から、壁・扉に食い込まず、同じセルか開いた辺の先の
 * セルに収まる位置を選ぶ。候補が無ければ半径を広げ、最後の保険として隣セル候補を使う。
 * grid は寸法が cols/rows と合うときだけ使う(手作りステージで古いグリッドを引かない)。
 */
function chooseFriendlyPairPartnerPosition(
  x: number, z: number,
  grid: MazeCell[][] | null,
  cols: number, rows: number, cellConst: number,
  clearOfWalls: (px: number, pz: number) => boolean,
  canUseCell: (r: number, c: number) => boolean
): { x: number; z: number; distance: number; claimCell: { r: number; c: number } | null } {
  const usableGrid = (grid && grid.length === rows && grid[0] && grid[0].length === cols) ? grid : null;
  const cellOf = (px: number, pz: number): { r: number; c: number } => ({
    c: Math.round(px / cellConst + (cols - 1) / 2),
    r: Math.round(pz / cellConst + (rows - 1) / 2),
  });
  const here = cellOf(x, z);
  const cellReachable = (cell: { r: number; c: number }): boolean => {
    if (!usableGrid) return true;
    if (cell.r === here.r && cell.c === here.c) return true;
    const dr = cell.r - here.r, dc = cell.c - here.c;
    if (Math.abs(dr) + Math.abs(dc) !== 1) return false;
    const a = usableGrid[here.r]?.[here.c];
    const b = usableGrid[cell.r]?.[cell.c];
    if (!a || !b || !a.walls || !b.walls) return false;
    if (dr === -1) return !a.walls.N && !b.walls.S;
    if (dr === 1) return !a.walls.S && !b.walls.N;
    if (dc === 1) return !a.walls.E && !b.walls.W;
    return !a.walls.W && !b.walls.E;
  };
  const accept = (px: number, pz: number): { x: number; z: number; distance: number; claimCell: { r: number; c: number } | null } | null => {
    if (!clearOfWalls(px, pz)) return null;
    const cell = cellOf(px, pz);
    if (!cellReachable(cell)) return null;
    const sameCell = cell.r === here.r && cell.c === here.c;
    if (!sameCell && !canUseCell(cell.r, cell.c)) return null;
    return {
      x: px, z: pz,
      distance: Math.hypot(px - x, pz - z),
      claimCell: sameCell ? null : cell,
    };
  };
  // 開いた方向を優先する(行き止まりでは出口側へ寄る)
  const openDirs: Array<[number, number]> = [];
  if (usableGrid) {
    const cell = usableGrid[here.r]?.[here.c];
    if (cell && cell.walls) {
      if (!cell.walls.E) openDirs.push([1, 0]);
      if (!cell.walls.S) openDirs.push([0, 1]);
      if (!cell.walls.W) openDirs.push([-1, 0]);
      if (!cell.walls.N) openDirs.push([0, -1]);
    }
  }
  if (!openDirs.length) openDirs.push([1, 0]);
  const score = (dx: number, dz: number): number => {
    let best = -Infinity;
    for (const [ox, oz] of openDirs) best = Math.max(best, dx * ox + dz * oz);
    return best;
  };
  for (const radii of [[1.2, 1.35, 1.5], [1.8, 2.1, 2.4]]) {
    const candidates: Array<{ px: number; pz: number; radius: number; s: number }> = [];
    for (const radius of radii) {
      for (let k = 0; k < 16; k++) {
        const ang = (k / 16) * Math.PI * 2;
        const dx = Math.cos(ang), dz = Math.sin(ang);
        candidates.push({ px: x + dx * radius, pz: z + dz * radius, radius, s: score(dx, dz) });
      }
    }
    candidates.sort((a, b) => (a.radius - b.radius) || (b.s - a.s));
    for (const cand of candidates) {
      const got = accept(cand.px, cand.pz);
      if (got) return got;
    }
  }
  // 最後の保険: 開いた隣セルの中心寄り(従来方式)。壁・扉チェックと台帳の空きを通ったものだけ。
  if (usableGrid) {
    const cell = usableGrid[here.r]?.[here.c];
    if (cell && cell.walls) {
      const dirs = [
        { open: !cell.walls.E, dr: 0, dc: 1 }, { open: !cell.walls.W, dr: 0, dc: -1 },
        { open: !cell.walls.S, dr: 1, dc: 0 }, { open: !cell.walls.N, dr: -1, dc: 0 },
      ];
      for (const d of dirs) {
        if (!d.open) continue;
        const nr = here.r + d.dr, nc = here.c + d.dc;
        const neighbor = usableGrid[nr]?.[nc];
        if (!neighbor || !neighbor.walls) continue;
        const candX = (nc - (cols - 1) / 2) * cellConst - d.dc * (cellConst / 2 - 1.4);
        const candZ = (nr - (rows - 1) / 2) * cellConst - d.dr * (cellConst / 2 - 1.4);
        const got = accept(candX, candZ);
        if (got) return got;
      }
    }
  }
  return { x, z, distance: 0, claimCell: null };
}
window.chooseFriendlyPairPartnerPosition = chooseFriendlyPairPartnerPosition;
window.FRIENDLY_PAIR_MAX_DISTANCE = FRIENDLY_PAIR_MAX_DISTANCE;

/** 友好的モンスターNPCペアを迷路内の指定地点に配置する。
 *  pairA / pairB それぞれにモンスター名とモデルビルダーが要る。
 *  会話は pairA が話しかけられた時に開始し、ペアのやりとりを順に表示する。 */
function spawnMonsterConvoNPCs(
  x: number, z: number,
  pairA: { name: string; buildFn: (() => any) | null },
  pairB: { name: string; buildFn: (() => any) | null } | null,
  def: any,
  stageNo: number,
  pairIdx: number
): void {
  if (typeof spawnVillagerNPC !== 'function') return;
  // 2026/12/03 変更(de): イベントの種類で頭上マーカーを変える(会話♪/勝負！/クイズ？/頼みごと★/ヒント◆)。
  const kind = (def && def.kind) || 'talk';
  const marker = PAIR_EVENT_MARKERS[kind] || PAIR_EVENT_MARKERS.talk;

  // pairA を中心(x, z)に配置
  const makeMesh = (buildFn: (() => any) | null, pairName: string): any => {
    // 素材置換キャラ(ニワトリ番長・くるくるクロワッサン・するめん等)は
    // 直接の手組み生成関数ではなく、素材差し替え済みの ENEMY_TYPES 側で作る。
    // 直接作ると素材が届いた後も手組み姿のまま会話NPCだけ食い違っていた。
    const assetType = ((window as any).ENEMY_TYPES || []).find((t: any) => t && t.name === pairName);
    const effectiveBuild = (assetType && typeof assetType.build === 'function') ? () => assetType.build() : buildFn;
    if (effectiveBuild) {
      try {
        const m = effectiveBuild();
        if (typeof window.enhanceCharacterModel === 'function') {
          window.enhanceCharacterModel(m, { outlineColor: 0x2d2030 });
        }
        // 2026/12/03 追加(dg): フィールドでも戦闘と同じ手足の方針を適用する。
        applyFieldLimbPolicy(m, pairName);
        m.scale.set(1.1, 1.1, 1.1);
        m.userData.baseScale = 1.1; // 2026/12/24: 呼吸更新で1倍へ戻らないよう基準を控える
        // 友好的モンスターはイベントの種類ごとのマーカーを頭上に表示
        const canvas = document.createElement('canvas');
        canvas.width = 64; canvas.height = 64;
        const ctx2d = canvas.getContext('2d');
        if (ctx2d) {
          ctx2d.font = 'bold 48px Arial';
          ctx2d.textAlign = 'center';
          ctx2d.textBaseline = 'middle';
          ctx2d.fillStyle = marker.color;
          ctx2d.fillText(marker.glyph, 32, 34);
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

  const meshA = makeMesh(pairA.buildFn, pairA.name);
  // 2026/12/09 追加(イベント刷新): pairA も壁・扉に食い込まない位置へ寄せる
  // (固定座標で置くステージの保険。セル中心なら通常はそのまま通る)。
  if (!pairPositionClearOfWalls(x, z, 0.7)) {
    const offsets: Array<[number, number]> = [[0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8], [0.6, 0.6], [-0.6, 0.6], [0.6, -0.6], [-0.6, -0.6], [1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2]];
    for (const [ox, oz] of offsets) {
      if (pairPositionClearOfWalls(x + ox, z + oz, 0.7)) { x += ox; z += oz; break; }
    }
  }
  meshA.position.set(x, 0, z);
  if (window.scene) window.scene.add(meshA);
  if (typeof (window as any).registerAssetPendingModel === 'function') {
    (window as any).registerAssetPendingModel(meshA, () => {
      const fresh = makeMesh(pairA.buildFn, pairA.name);
      if (fresh) { fresh.position.set(0, 0, 0); fresh.rotation.set(0, 0, 0); fresh.scale.set(1, 1, 1); }
      return fresh;
    });
  }

  if (pairB) {
    const meshB = makeMesh(pairB.buildFn, pairB.name);
    // 2026/12/11 修正(実機報告「どのステージでも離れ離れ」): 相方は隣セル中心寄りではなく、
    // pairA のすぐ隣(距離1.6以内)に置く。壁・扉に食い込まないことと、台帳で確保済みの
    // セルへ入らないことは chooseFriendlyPairPartnerPosition が保証する。
    const grid = (typeof currentMazeGrid !== 'undefined') ? currentMazeGrid : null;
    const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : 15;
    const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : 15;
    const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;
    const ledger = (typeof currentPlacementLedger !== 'undefined') ? currentPlacementLedger : null;
    const spot = chooseFriendlyPairPartnerPosition(
      x, z, grid, cols, rows, cellConst,
      (px: number, pz: number) => pairPositionClearOfWalls(px, pz, 0.7),
      (r: number, c: number) => !ledger || (ledger.walkable(r, c) && !ledger.isClaimed(r, c))
    );
    if (ledger && spot.claimCell) ledger.claim(spot.claimCell.r, spot.claimCell.c, 'dialogue-pair');
    meshB.position.set(spot.x, 0, spot.z);
    if (typeof (window as any).registerAssetPendingModel === 'function') {
      (window as any).registerAssetPendingModel(meshB, () => {
        const fresh = makeMesh(pairB.buildFn, pairB.name);
        if (fresh) { fresh.position.set(0, 0, 0); fresh.rotation.set(0, 0, 0); fresh.scale.set(1, 1, 1); }
        return fresh;
      });
    }
    // 2人組として向き合う(見た目だけ。会話は pairA への話しかけで始まる)
    meshB.rotation.y = Math.atan2(x - spot.x, z - spot.z);
    meshA.rotation.y = Math.atan2(spot.x - x, spot.z - z);
    meshA.userData.friendlyPairPartner = meshB;
    meshB.userData.friendlyPairPartner = meshA;
    // 2026/12/24修正(周L): 会話後に向き合う姿へ戻せるよう配置時の向きを控える
    meshA.userData.friendlyPairHomeYaw = meshA.rotation.y;
    meshB.userData.friendlyPairHomeYaw = meshB.rotation.y;
    meshB.userData.isFriendlyPairPartner = true;
    // pairBはセリフなし(姿だけ配置)、pairAに話しかけると両者の掛け合いが始まる
    if (window.scene) window.scene.add(meshB);
    stageDecorations.push(meshB); // クリアアップ時に回収
  }
  meshA.userData.friendlyPairStageNo = stageNo;
  meshA.userData.friendlyPairIdx = pairIdx;

  const flagKey = getPairFlagKey(stageNo, pairIdx);
  // 2026/12/03 変更(de): 返事を選べるようにする。初回は intro の会話だけを返し、会話が
  // 終わったら onDialogueComplete で選択肢モーダルを開く。2回目以降は短いセリフ。
  // 2026/12/03 変更(バグ修正の弾・M1): 2回目以降のHP回復4%は1回だけ(kani決定)。
  // 毎回回復すると無限回復になる。回復した記録は storyFlags に残す(セーブされる)。
  // 2026/12/26修正(周DW): 終了処理は話しかけるたびに、その時点の世代を
  // 控えたものを登録し直す(updateVillagerProximity は dialogueLines() の
  // 直後に onDialogueComplete を読む)。以前は完了時点で共通変数
  // pairActiveDialogueGeneration を読み直していたため、後から始まった
  // 別会話が世代を上書きすると、置き換え前の終了処理が現世代と一致して
  // 選択肢表示・報酬受け取りを持ち込み得た。
  const spawnGeneration = pairReplyGeneration;
  const npcEntry: any = {
    mesh: meshA, dialogueLines: null, cooldownUntil: 0,
    // 話しかける前でも終了処理の入口は持たせる(ペア判定・従来配線の維持)。
    // 実際に話しかけたら linesFn がその時点の世代のものへ登録し直す。
    onDialogueComplete: () => {
      handlePairDialogueComplete(stageNo, pairIdx, def, spawnGeneration);
    },
  };
  const linesFn = () => {
    // 2026/12/26修正(周CW): 話しかけた時点の世代を控える。会話中に
    // セーブが置き換わったら、終了処理で置き換え後の冒険へ選択肢表示・
    // 報酬受け取りを持ち込まない(handlePairDialogueComplete が照合)。
    pairDialogueActive = true;
    const talkGeneration = pairReplyGeneration;
    pairActiveDialogueGeneration = talkGeneration;
    npcEntry.onDialogueComplete = () => {
      handlePairDialogueComplete(stageNo, pairIdx, def, talkGeneration);
    };
    const flags = getPairStoryFlags();
    // 2026/12/25修正(周AK): 返事を選んだあと反応の途中で再読み込みしたら、
    // 未受け取り印が残っている。再訪時は選んだ返事の反応を再開し、
    // 会話の終わりに報酬を1回だけ渡す(onComplete側)。
    const pendingIdx = getPairPendingOptionIndex(stageNo, pairIdx, def);
    if (pendingIdx !== null) {
      const pendingOpt = ((def && def.options) || [])[pendingIdx];
      return [{ name: '', text: '（さっきの へんじの つづきだよ）' }, ...((pendingOpt && pendingOpt.reaction) || [])];
    }
    if (flags[flagKey]) {
      const healKey = `${flagKey}_healed`;
      if (!flags[healKey]) {
        // 2026/12/25修正(周AK): 以前は回復した記録だけ先に保存していたため、
        // 会話表示前の再読み込みで回復だけ消えた。回復→記録→保存の順にし、
        // 回復と記録を同じ保存にまとめる(回復率4%・1回だけは不変)。
        healPartyByPct(0.04);
        flags[healKey] = true;
        if (typeof saveGame === 'function') saveGame(false);
        return [...(def.repeat || []), { name: '', text: '（パーティ全員のHPが少し回復した！）' }];
      }
      return [...(def.repeat || [])];
    }
    return def.intro || [];
  };
  npcEntry.dialogueLines = linesFn;

  const registry = ((window as any).dialogueSpeakerRegistry ||= []);
  const introNames = Array.from(new Set(((def.intro || []) as any[]).map((l: any) => l.name).filter(Boolean)));
  const reactionNames = Array.from(new Set(((def.options || []) as any[]).flatMap((o: any) => (o.reaction || []).map((l: any) => l.name)).filter(Boolean)));
  const names = Array.from(new Set([...introNames, ...reactionNames]));
  meshA.userData.dialogueSpeakerNames = names;
  registry.push({ mesh: meshA, names });
  villagerNPCs.push(npcEntry);
  stageDecorations.push(meshA);
}
window.spawnMonsterConvoNPCs = spawnMonsterConvoNPCs;

/** MONSTER_DIALOGUES のペアをワールド座標(x, z)に直接置く(グリッド迷路でないステージ用) */
function spawnFriendlyPairAt(stageNo: number, pairIdx: number, x: number, z: number): void {
  const defs = MONSTER_DIALOGUES[stageNo];
  const def = defs && defs[pairIdx];
  if (!def) return;
  const getBuildFn = (key: string): (() => any) | null => {
    const fn = (window as any)[key];
    return typeof fn === 'function' ? fn : null;
  };
  spawnMonsterConvoNPCs(
    x, z,
    { name: def.pairA.name, buildFn: getBuildFn(def.pairA.buildKey) },
    def.pairB ? { name: def.pairB.name, buildFn: getBuildFn(def.pairB.buildKey) } : null,
    def, stageNo, pairIdx
  );
}
window.spawnFriendlyPairAt = spawnFriendlyPairAt;

/**
 * 2026/12/26追加(周CW): ペア返事のセーブ置き換え境界。
 * pairReplyGeneration は置き換えのたびに進み、置き換え前の会話終了・
 * 反応終了・選択肢クリック・勝負開始待ちが、置き換え後の冒険へ
 * 報酬・保留フラグ消去・選択肢表示を持ち込まないよう照合する。
 * pairDialogueActive はペア会話(紹介・反応・2回目・再開)の表示中だけ
 * 立ち、置き換え時にその会話だけを閉じるために使う。
 */
let pairReplyGeneration = 0;
let pairChoiceModalOpen = false;
let pairDialogueActive = false;
let pairActiveDialogueGeneration = 0;

/** ペア会話の終了処理。世代が替わっていたら何もしない(周CW) */
function handlePairDialogueComplete(stageNo: number, pairIdx: number, def: any, generation: number): boolean {
  if (generation !== pairReplyGeneration) return false;
  pairDialogueActive = false;
  if (getPairPendingOptionIndex(stageNo, pairIdx, def) !== null) {
    claimPairPendingReward(stageNo, pairIdx, def);
    return true;
  }
  const flags = getPairStoryFlags();
  if (flags[getPairFlagKey(stageNo, pairIdx)]) return false; // 2回目以降は選択肢を出さない
  openPairReplyChoice(stageNo, pairIdx, def);
  return true;
}
window.handlePairDialogueComplete = handlePairDialogueComplete;

/**
 * 2026/12/26修正(周CW): セーブ競合控え復元・ファイル読み込みで冒険が
 * 置き換わったら、置き換え前のペア返事を畳む。紹介・反応会話の途中で
 * 復元すると、会話終了で置き換え後の冒険に選択肢が出たり、置き換え後
 * の未受け取り印を勝手に受け取って報酬が付いたりしていた。保留フラグ
 * 自体は置き換え後の冒険のものをそのまま残し、話しかけ直せば従来
 * どおり反応再開で受け取れる(報酬量・解放条件・セーブ形式は不変)。
 */
function resetPairReplyStateForSaveRestore(): void {
  pairReplyGeneration += 1;
  pairRewardClaimInFlight.clear();
  if (pairChoiceModalOpen) {
    pairChoiceModalOpen = false;
    const modal = document.getElementById('shrine-quiz-modal');
    if (modal && modal.style.display === 'flex') modal.style.display = 'none';
    if (typeof dialogueOpen !== 'undefined') dialogueOpen = false;
    if (document.body) document.body.classList.remove('dialogue-active');
    window.dialogueOpen = false;
  }
  if (pairDialogueActive) {
    pairDialogueActive = false;
    if (typeof window.closeDialogueForSaveRestore === 'function') {
      window.closeDialogueForSaveRestore();
    }
  }
}
window.resetPairReplyStateForSaveRestore = resetPairReplyStateForSaveRestore;

/** 仲良し2人組の返事の選択肢を shrine-quiz-modal を流用して出す (2026/12/03 追加 de)。
 *  新しいDOMは作らない。会話の途中で呼ぶ(選択肢の間は入力をブロックする)。 */
function openPairReplyChoice(stageNo: number, pairIdx: number, def: any): void {
  const modal = document.getElementById('shrine-quiz-modal');
  const titleEl = document.getElementById('shrine-quiz-title');
  const qEl = document.getElementById('shrine-quiz-question');
  const optsEl = document.getElementById('shrine-quiz-options');
  const resultEl = document.getElementById('shrine-quiz-result');
  const nextBtn = document.getElementById('btn-shrine-quiz-next');
  const gateNoEl = document.getElementById('shrine-quiz-gate-no');
  // 2026/12/25修正(周AM): 選べる返事が無いまま開くと、ボタンも閉じる手段も
  // 無いモーダルで dialogueOpen ロックだけが残る。開かずに戻り、話しかけ直せる形にする
  const options = ((def && def.options) || [])
    .map((opt: any, i: number) => ({ opt, i }))
    .filter((entry: any) => entry.opt && typeof entry.opt.label === 'string' && entry.opt.label.length > 0);
  if (!modal || !titleEl || !qEl || !optsEl || !options.length) return;
  if (typeof dialogueOpen !== 'undefined') dialogueOpen = true;
  window.dialogueOpen = true;
  if (gateNoEl) gateNoEl.innerHTML = '';
  // 2026/12/16 追加(要望): ヒントボタンは豆知識クイズ用。返事の選択肢では出さない
  const triviaEl = document.getElementById('shrine-quiz-trivia');
  if (triviaEl) triviaEl.style.display = 'none';
  const hintBtnEl = document.getElementById('btn-shrine-quiz-hint');
  const hintTextEl = document.getElementById('shrine-quiz-hint');
  if (hintBtnEl) hintBtnEl.style.display = 'none';
  if (hintTextEl) hintTextEl.style.display = 'none';
  titleEl.textContent = 'へんじを えらんでね';
  // 2026/12/24修正(周S): 回廊クイズは答え合わせで問題文を消すため、
  // 共有モーダルの次の利用者で問題文が見えなくなっていた。表示を戻す。
  qEl.style.display = '';
  qEl.textContent = (def && def.prompt) || '';
  if (typeof updateVillagerHint === 'function') updateVillagerHint(false);
  if (resultEl) resultEl.style.display = 'none';
  if (nextBtn) nextBtn.style.display = 'none';
  optsEl.style.display = 'grid';
  const escape = (typeof escapeHtml === 'function')
    ? escapeHtml
    : (s: string) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  optsEl.innerHTML = options.map((entry: any) =>
    `<button class="btn quiz-option-btn" data-idx="${entry.i}">${escape(entry.opt.label)}</button>`
  ).join('');
  modal.style.display = 'flex';
  pairChoiceModalOpen = true;
  const choiceGeneration = pairReplyGeneration;
  optsEl.querySelectorAll('button[data-idx]').forEach((btn: any) => {
    btn.addEventListener('click', () => {
      // 2026/12/26修正(周CP): 閉じた後の残留選択肢で返事を確定しない
      if (modal.style.display !== 'flex') return;
      // 2026/12/26修正(周CW): セーブ置き換えで畳んだ選択肢では、
      // 置き換え後の冒険に見た記録・保留・報酬を持ち込まない
      if (choiceGeneration !== pairReplyGeneration) return;
      pairChoiceModalOpen = false;
      const idx = Number(btn.dataset.idx);
      modal.style.display = 'none';
      if (typeof dialogueOpen !== 'undefined') dialogueOpen = false;
      window.dialogueOpen = false;
      try { choosePairReply(stageNo, pairIdx, def, idx); } catch (_) { /* 選択肢が開いたまま止まらないよう握りつぶす */ }
    }, { once: true });
  });
}
window.openPairReplyChoice = openPairReplyChoice;

/** 返事の選択を確定する。反応のセリフが終わってからフラグとごほうびを確定する */
function choosePairReply(stageNo: number, pairIdx: number, def: any, optIdx: number): void {
  const opt = ((def && def.options) || [])[optIdx];
  if (!opt) return;
  const flags = getPairStoryFlags();
  // 既に返事済み(受け取り済み/未受け取りとも)は選び直せない。
  // 未受け取り分は話しかけ直したときの反応再開で渡す。
  if (flags[getPairFlagKey(stageNo, pairIdx)]) return;
  const reaction = opt.reaction || [];
  // 2026/12/25修正(周AK): 以前は見た記録だけ先に保存し、反応セリフ中の
  // 再読み込みで報酬が消えた。選んだ返事の未受け取り印を一緒に保存し、
  // 反応が終わったら印を消して報酬を渡す。途中で閉じても再訪時に
  // 反応から再開できる(学びの回廊の未受け取り復元と同系統)。
  // storyFlags のキー追加のみでセーブ形式は変えない。
  flags[getPairFlagKey(stageNo, pairIdx)] = true;
  clearPairPending(stageNo, pairIdx, def);
  flags[getPairPendingKey(stageNo, pairIdx, optIdx)] = true;
  if (typeof saveGame === 'function') saveGame(false);
  // 2026/12/26修正(周CW): 反応中にセーブが置き換わったら、置き換え後
  // の冒険の未受け取り印を勝手に受け取らない(印は話しかけ直しで受ける)
  const choiceGeneration = pairReplyGeneration;
  pairDialogueActive = true;
  pairActiveDialogueGeneration = choiceGeneration;
  const afterReaction = () => {
    if (choiceGeneration !== pairReplyGeneration) return;
    pairDialogueActive = false;
    claimPairPendingReward(stageNo, pairIdx, def);
  };
  if (typeof window.showDialogue === 'function' && reaction.length) {
    window.showDialogue(reaction, afterReaction);
  } else {
    afterReaction();
  }
}
window.choosePairReply = choosePairReply;

/** 未受け取りの返事の印のキー(選んだ選択肢ごとに分ける) */
function getPairPendingKey(stageNo: number, pairIdx: number, optIdx: number): string {
  return `${getPairFlagKey(stageNo, pairIdx)}_pending${optIdx}`;
}

/** 未受け取りの返事があれば選択肢番号を、無ければ null を返す */
function getPairPendingOptionIndex(stageNo: number, pairIdx: number, def: any): number | null {
  const flags = getPairStoryFlags();
  const count = Math.max(3, ((def && def.options) || []).length);
  for (let i = 0; i < count; i++) {
    if (flags[getPairPendingKey(stageNo, pairIdx, i)]) return i;
  }
  return null;
}
window.getPairPendingOptionIndex = getPairPendingOptionIndex;

/** 未受け取り印を全部消す(保存は呼び出し側で報酬付与とまとめて行う) */
function clearPairPending(stageNo: number, pairIdx: number, def: any): void {
  const flags = getPairStoryFlags();
  const count = Math.max(3, ((def && def.options) || []).length);
  for (let i = 0; i < count; i++) {
    delete flags[getPairPendingKey(stageNo, pairIdx, i)];
  }
}

// 勝負報酬の開始待ち中だけ立つ(開始前に話しかけ直して二重に始めない)
const pairRewardClaimInFlight = new Set<string>();

/**
 * 未受け取りの報酬を1回だけ渡す(2026/12/25 周AK)。
 * 通常報酬は印を消してから渡し、applyPairReward の保存で印の消去と
 * 報酬を同じ保存にまとめる。勝負報酬は戦闘が実際に始まった時点で
 * 印を消す(開始前の再読み込みでは未受け取りのまま再開できる)。
 */
function claimPairPendingReward(stageNo: number, pairIdx: number, def: any): boolean {
  const flagKey = getPairFlagKey(stageNo, pairIdx);
  if (pairRewardClaimInFlight.has(flagKey)) return false;
  const pendingIdx = getPairPendingOptionIndex(stageNo, pairIdx, def);
  if (pendingIdx === null) return false;
  const opt = ((def && def.options) || [])[pendingIdx];
  if (!opt) {
    clearPairPending(stageNo, pairIdx, def);
    if (typeof saveGame === 'function') saveGame(false);
    return false;
  }
  const reward = opt.reward || null;
  if (reward && reward.kind === 'battle') {
    pairRewardClaimInFlight.add(flagKey);
    // 2026/12/26修正(周CW): 開始待ち中にセーブが置き換わったら、
    // 置き換え後の冒険の未受け取り印を消さない
    const claimGeneration = pairReplyGeneration;
    const queued = applyPairReward(reward, (started: boolean) => {
      pairRewardClaimInFlight.delete(flagKey);
      if (claimGeneration !== pairReplyGeneration) return;
      if (!started) return; // 始まらなかったら未受け取りのまま残す
      clearPairPending(stageNo, pairIdx, def);
      if (typeof saveGame === 'function') saveGame(false);
    });
    if (!queued) pairRewardClaimInFlight.delete(flagKey);
    return queued;
  }
  clearPairPending(stageNo, pairIdx, def);
  if (reward) applyPairReward(reward);
  else if (typeof saveGame === 'function') saveGame(false);
  return true;
}
window.claimPairPendingReward = claimPairPendingReward;

/** 返事でもらえるごほうびを渡す。勝負の場合は1対1の戦闘を始める */
function applyPairReward(reward: any, onBattleStarted: any = null): boolean {
  if (!reward) return false;
  const toast = (msg: string) => { if (typeof window.showToast === 'function') window.showToast(msg); };
  if (reward.kind === 'hp') {
    const pct = typeof reward.pct === 'number' ? reward.pct : 0.08;
    healPartyByPct(pct);
    toast(`パーティ全員のHPが ${Math.round(pct * 100)}% 回復した！`);
  } else if (reward.kind === 'coins') {
    const min = reward.min || 50;
    const max = Math.max(min, reward.max || 100);
    const n = min + Math.floor(Math.random() * (max - min + 1));
    if (typeof window.coins === 'number') window.coins += n;
    if (typeof window.recordStageRunCoins === 'function') window.recordStageRunCoins(n);
    toast(`コイン +${n} をもらった！`);
  } else if (reward.kind === 'bait') {
    const n = reward.n || 2;
    if (typeof window.addFishingBait === 'function') window.addFishingBait(n);
    toast(`魚のえさを ${n}こ もらった！`);
  } else if (reward.kind === 'berries') {
    const n = reward.n || 2;
    if (typeof window.addCompostBerries === 'function') window.addCompostBerries(n);
    toast(`野いちごを ${n}こ もらった！`);
  } else if (reward.kind === 'nuts') {
    const n = reward.n || 2;
    if (typeof window.grantFieldHarvest === 'function') window.grantFieldHarvest('nuts', n);
    toast(`木の実を ${n}こ もらった！`);
  } else if (reward.kind === 'battle') {
    const queued = startPairBattle(reward.enemyName, onBattleStarted);
    if (typeof saveGame === 'function') saveGame(false);
    return queued;
  }
  if (typeof saveGame === 'function') saveGame(false);
  return true;
}
window.applyPairReward = applyPairReward;

/** 返事の勝負イベント: 指定した敵と1対1の戦闘を始める(ムキムキマン挑戦と同じ作り) */
function startPairBattle(enemyName: string, onStarted: any = null): boolean {
  const types: any[] = (typeof ENEMY_TYPES !== 'undefined') ? ENEMY_TYPES : (window.ENEMY_TYPES || []);
  const type = types.find((t: any) => t && t.name === enemyName);
  if (!type) {
    if (typeof window.showToast === 'function') window.showToast('勝負の相手が 見つからなかったよ');
    return false;
  }
  const hp = (typeof window.scaleEnemyHp === 'function') ? window.scaleEnemyHp(type.baseHp, (typeof currentStageNo === 'number' ? currentStageNo : null)) : type.baseHp;
  const enemy: any = {
    type, hp, maxHp: hp, alive: true, isBoss: false, mesh: null,
    eventGroupSize: 1,
    // 2026/12/10 追加(逃走フラグ棚卸し): 返事の勝負はイベント戦なので逃走不可にする
    // (逃走判定は battleFleeBlocked の isEventBattle)。リタイアは別扱いで使える。
    isEventBattle: true,
    atkDebuffMult: 1, atkDebuffTurns: 0, bound: false,
  };
  // 2026/12/26修正(周CW): ローディング待ち中にセーブが置き換わったら、
  // 置き換え後の冒険で勝負を始めない(未受け取り印は残る)
  const battleGeneration = pairReplyGeneration;
  const begin = () => {
    if (battleGeneration !== pairReplyGeneration) {
      if (typeof onStarted === 'function') onStarted(false);
      return;
    }
    if (typeof actuallyStartBattle === 'function') {
      actuallyStartBattle(enemy);
      if (typeof onStarted === 'function') onStarted(true);
    } else if (typeof onStarted === 'function') {
      onStarted(false);
    }
  };
  if (typeof window.beginBattleWithLoading === 'function') window.beginBattleWithLoading(begin);
  else begin();
  return true;
}
window.startPairBattle = startPairBattle;

/* ---------------------------------------------------------
   仲良し2人組のイベント種類と頭上マーカー (2026/12/03 追加 de)
   会話は♪、勝負は！、クイズは？、頼みごとは★、ヒントは◆。
   以前はどの会話も同じ緑の♪だったため、種類で色と文字を変える。
--------------------------------------------------------- */
const PAIR_EVENT_MARKERS: Record<string, { glyph: string; color: string }> = {
  talk:    { glyph: '♪', color: '#44dd66' },
  battle:  { glyph: '！', color: '#ff5555' },
  quiz:    { glyph: '？', color: '#ffcc44' },
  request: { glyph: '★', color: '#ff9933' },
  hint:    { glyph: '◆', color: '#55ccff' },
};

/** 仲良し2人組の「見たかどうか」フラグのキー。ペアごと・ステージごとに分ける */
function getPairFlagKey(stageNo: number, pairIdx: number): string {
  return `seenPairReply_${stageNo}_${pairIdx}`;
}

/** storyFlags を安全に取る(window.storyFlags が無ければ bare の storyFlags を見る) */
function getPairStoryFlags(): Record<string, boolean> {
  if (typeof window.storyFlags !== 'undefined' && window.storyFlags) return window.storyFlags;
  if (typeof storyFlags !== 'undefined' && storyFlags) return storyFlags;
  return {};
}

/** パーティ全員のHPを割合で回復する(仲良し2人組のごほうび用)。
 * 2026/12/03 修正(第1周QA): 戦闘不能(HP<=0)の仲間は回復しない。
 * 他の回復(healPartyOnEat・回復とくぎ・連携回復)と同じ決まりで、蘇生とくぎでもないのに
 * 蘇生してしまうのを防ぐ。生きている仲間だけ回復する。
 * 2026/12/04 修正(全面点検): 対象が window.party だけだったため、主人公(TRAINER)が
 * 「全員回復」から漏れていた(healPartyOnEat は getAllFighters() で主人公込み)。
 * あわせて、表示更新が存在しない window.updateBattleUI の呼び出しになっていて
 * 実際には何も更新されなかったため、healPartyOnEat と同じ updatePartyPanel() に直した。 */
function healPartyByPct(pct: number): void {
  const party: any[] = (typeof getAllFighters === 'function') ? getAllFighters() : (window.party || []);
  party.forEach((f: any) => {
    if (f && typeof f.hp === 'number' && typeof f.maxHp === 'number' && f.hp > 0) {
      f.hp = Math.min(f.maxHp, f.hp + Math.ceil(f.maxHp * pct));
    }
  });
  if (typeof updatePartyPanel === 'function') updatePartyPanel();
}

/* ---------------------------------------------------------
   迷宮内モンスター会話: ステージ別スクリプト (2026/11/09 追加)
   spawnStageMonsterDialogues(stageNo, grid, cols, rows) を各ステージ setup 後に呼ぶ。
   startCell({ r, c })は主人公スタート位置(通常 0,0)を除外するために使う。
--------------------------------------------------------- */
const MONSTER_DIALOGUES: Record<number, {
  pairA: { name: string; buildKey: string };
  pairB: { name: string; buildKey: string } | null;
  kind: 'talk' | 'quiz' | 'request' | 'hint' | 'battle';
  intro: { name: string; text: string }[];
  prompt: string;
  options: {
    // 2026/12/09 変更(イベント刷新): 返事は真面目→普通→面白の3トーン固定順
    tone: 'serious' | 'normal' | 'funny';
    label: string;
    correct?: boolean;
    reaction: { name: string; text: string }[];
    reward: { kind: 'hp'; pct: number } | { kind: 'coins'; min: number; max: number } | { kind: 'bait'; n: number } | { kind: 'berries'; n: number } | { kind: 'nuts'; n: number } | { kind: 'battle'; enemyName: string };
  }[];
  repeat: { name: string; text: string }[];
}[]> = {
  1: [
    {
      pairA: { name: 'チョコドロップ',   buildKey: 'buildChocoGhost' },
      pairB: { name: 'ドーナツリング', buildKey: 'buildDonutRing' },
      kind: 'talk',
      intro: [
        { name: 'チョコドロップ', text: 'ねえねえ、ケーキの迷宮って、歩くたびに甘い匂いがしない？' },
        { name: 'ドーナツリング', text: 'するね。チョコ・おばけ……あ、ごめん、名前が変わったんだよね。ボクの穴からもクリームの匂いが抜けてくよ。' },
        { name: 'チョコドロップ', text: 'ぼくなんて、チョコの川のそばで溶けそうになったことあるよ！' },
        { name: 'ドーナツリング', text: '旅人さん、川は流れが強くて泳げないから、橋をかけるんだよ。' },
      ],
      prompt: '2人に なんて返す？',
      options: [
        { tone: 'serious', label: '橋の仕掛けを探してみるよ', reaction: [
          { name: 'ドーナツリング', text: 'うん、いちごの形の重しがどこかにあるはずだよ。' },
          { name: 'チョコドロップ', text: 'がんばって！ 応援の気持ち、わけてあげる！' },
        ], reward: { kind: 'hp', pct: 0.12 } },
        { tone: 'normal', label: '甘い匂い、するね', reaction: [
          { name: 'チョコドロップ', text: 'でしょでしょ！ おなかすいちゃうよね。' },
          { name: 'ドーナツリング', text: '旅の資金に、コインを少しあげるよ。' },
        ], reward: { kind: 'coins', min: 50, max: 100 } },
        { tone: 'funny', label: '穴から匂いが抜けるって便利だね', reaction: [
          { name: 'ドーナツリング', text: 'ボクの穴は換気口じゃないよ！？ ……まあ、便利だけど。' },
          { name: 'チョコドロップ', text: 'あはは！ じゃあ、ぼくからはコインだよ！' },
        ], reward: { kind: 'coins', min: 50, max: 100 } },
      ],
      repeat: [
        { name: 'チョコドロップ', text: 'やあ！ チョコの川、わたれた？' },
        { name: 'ドーナツリング', text: '溶けないように気をつけてね。' },
      ],
    },
  ],
  2: [
    {
      pairA: { name: '大福おばけ',   buildKey: 'buildDaifukuGhost' },
      pairB: { name: 'たい焼き忍者', buildKey: 'buildTaiyakiNinja' },
      kind: 'battle',
      intro: [
        { name: '大福おばけ', text: '和菓子の里のあんこは、こしあんのなめらかさが一番だよ！' },
        { name: '大福おばけ', text: 'おまえも こしあん派だよな！' },
        { name: 'たい焼き忍者', text: 'いーや、つぶあんだ！' },
        { name: 'たい焼き忍者', text: 'ぬっ。つぶあんの粒の存在感こそ、和菓子の心意気でござる。' },
        { name: '大福おばけ', text: '旅人さん！ どっちが正しいか決めてよ！' },
        { name: 'たい焼き忍者', text: '決着は、言葉か勝負か……おぬしの返事次第でござる。' },
      ],
      prompt: 'あんこ問答に どう答える？',
      options: [
        { tone: 'serious', label: 'こしあんこそ正義だ', reaction: [
          { name: 'たい焼き忍者', text: 'なにっ！ つぶあんの誇りにかけて、勝負でござる！' },
          { name: '大福おばけ', text: 'わーい！ こしあん仲間！ ……って、戦うの！？' },
        ], reward: { kind: 'battle', enemyName: 'たい焼き忍者' } },
        { tone: 'normal', label: 'どっちもおいしいよ', reaction: [
          { name: '大福おばけ', text: '……そうだね。あんこは、どっちもおいしいんだよ。' },
          { name: 'たい焼き忍者', text: 'うむ。和の心とは、争わぬことかもしれぬ。' },
          { name: '', text: '（ふたりは、あたたかい空気をわけてくれた。）' },
        ], reward: { kind: 'hp', pct: 0.12 } },
        { tone: 'funny', label: 'つぶあんと混ぜれば最強じゃない？', reaction: [
          { name: '大福おばけ', text: 'ま、混ぜる！？ こしあんのなめらかさが台無しだよ！ 決着だ！' },
          { name: 'たい焼き忍者', text: 'ふっ……面白い発想でござる。さあ、かかってこい。' },
        ], reward: { kind: 'battle', enemyName: '大福おばけ' } },
      ],
      repeat: [
        { name: '大福おばけ', text: 'あんこ問答は休戦中だよ。お茶でもどう？' },
        { name: 'たい焼き忍者', text: 'うむ。次は抹茶の濃さで語り合おう。' },
      ],
    },
  ],
  3: [
    {
      pairA: { name: 'いちごスライム', buildKey: 'buildStrawberrySlime' },
      pairB: { name: 'パイナップル鎧武者', buildKey: 'buildPineappleWarrior' },
      kind: 'quiz',
      intro: [
        { name: 'パイナップル鎧武者', text: '旅人よ、果物の問題じゃ。果物には、とったあとに甘くなるものと、そうでないものがある。' },
        { name: 'いちごスライム', text: 'えっ、とったあとも甘くなる果物があるの？ ぼく、知らなかったなぁ。' },
        { name: 'パイナップル鎧武者', text: 'うむ、追熟というのじゃ。では、真剣に答えてみよ。' },
      ],
      prompt: 'とったあとに甘くならない果物の組み合わせは、どれでしょう？',
      options: [
        { tone: 'serious', label: 'いちごとパイナップル', correct: true, reaction: [
          { name: 'パイナップル鎧武者', text: '正解じゃ！ この二つは、収穫したときの甘さがピークなのじゃ。' },
          { name: 'いちごスライム', text: 'すごい！ 果物のこと、よく知ってるね！' },
        ], reward: { kind: 'hp', pct: 0.12 } },
        { tone: 'normal', label: 'メロンとバナナ', reaction: [
          { name: 'パイナップル鎧武者', text: '惜しい。メロンもバナナも、追熟して甘くなるのじゃ。' },
          { name: 'いちごスライム', text: 'でも、考えてくれてありがとう！' },
        ], reward: { kind: 'hp', pct: 0.04 } },
        { tone: 'funny', label: 'すいかとバナナ', reaction: [
          { name: 'いちごスライム', text: 'あはは、半分正解だね！' },
          { name: 'パイナップル鎧武者', text: 'すいかは収穫後も甘さが増えぬが、バナナは追熟するのじゃ。正解は いちごとパイナップルじゃ。' },
        ], reward: { kind: 'hp', pct: 0.04 } },
      ],
      repeat: [
        { name: 'いちごスライム', text: '果物は、とれたてが一番だね！' },
        { name: 'パイナップル鎧武者', text: 'うむ。鮮度は正義じゃ。' },
      ],
    },
  ],
  4: [
    {
      pairA: { name: 'カニマン', buildKey: 'buildCrabMan' },
      pairB: { name: 'ケガ二マン', buildKey: 'buildKeganiMan' },
      kind: 'talk',
      intro: [
        { name: 'カニマン', text: '橋の上は風が強いね。ハサミで踏ん張らないと飛ばされちゃう。' },
        { name: 'ケガ二マン', text: '毛がにの毛は、風よけにもなるんだぜ。……たぶん。' },
        { name: 'カニマン', text: '旅人さん、橋を渡るときは風の向きを見てね。' },
      ],
      prompt: 'カニたちに なんて返す？',
      options: [
        { tone: 'serious', label: '風の向き、気をつけるよ', reaction: [
          { name: 'カニマン', text: 'うん、突風のあとは少し弱まるから、その間に進むといいよ。' },
          { name: 'ケガ二マン', text: '無事に渡れるよう、元気をわけてやるぜ。' },
        ], reward: { kind: 'hp', pct: 0.12 } },
        { tone: 'normal', label: '夕日、きれいだった？', reaction: [
          { name: 'ケガ二マン', text: 'ああ、橋から見る夕日は格別だぜ。' },
          { name: 'カニマン', text: 'これ、橋のたもとで拾った野いちごだよ。' },
        ], reward: { kind: 'berries', n: 3 } },
        { tone: 'funny', label: 'ハサミで風を切ってみてよ', reaction: [
          { name: 'カニマン', text: 'ちょきちょき……風は切れないよ！？' },
          { name: 'ケガ二マン', text: 'ははは！ 面白い旅人だな。コインをやるぜ。' },
        ], reward: { kind: 'coins', min: 50, max: 100 } },
      ],
      repeat: [
        { name: 'カニマン', text: '風、今日も強いね。気をつけてね。' },
        { name: 'ケガ二マン', text: '毛は風よけ。……たぶんな。' },
      ],
    },
  ],
  5: [
    {
      pairA: { name: '水しぶきの分身', buildKey: 'buildWaterEcho' },
      pairB: null,
      kind: 'hint',
      intro: [
        { name: '水しぶきの分身', text: 'この神殿の光は、運ぶものだよ。暗い場所ほど、光が大事になる。' },
        { name: '水しぶきの分身', text: 'わたしは水の分身。神殿の水が、人の形を借りているだけだよ。' },
        { name: '水しぶきの分身', text: '聞きたいことがあれば、どうぞ。' },
      ],
      prompt: '分身に なんて聞く？',
      options: [
        { tone: 'serious', label: 'この先の進み方を教えて', reaction: [
          { name: '水しぶきの分身', text: '光を運ぶときは、消える前に次の灯りへ。暗がりで立ち止まらないことだよ。' },
          { name: '', text: '（分身の水しぶきが、体を少し癒やしてくれた。）' },
        ], reward: { kind: 'hp', pct: 0.12 } },
        { tone: 'normal', label: '分身って どういうこと？', reaction: [
          { name: '水しぶきの分身', text: '神殿の水が、人の形を借りているだけ。気にしないで。' },
          { name: '水しぶきの分身', text: 'これは、神殿のほとりで拾った野いちご。' },
        ], reward: { kind: 'berries', n: 2 } },
        { tone: 'funny', label: '水しぶき、冷たくない？', reaction: [
          { name: '水しぶきの分身', text: 'ふふ、水に冷たいも温かいもないよ。……たぶん。' },
          { name: '水しぶきの分身', text: '面白い旅人には、コインを。' },
        ], reward: { kind: 'coins', min: 50, max: 100 } },
      ],
      repeat: [
        { name: '水しぶきの分身', text: '光を大事にね。暗がりは急がないこと。' },
      ],
    },
  ],
  6: [
    {
      pairA: { name: 'さけにぎり坊や', buildKey: 'buildSakeNigiriKid' },
      pairB: { name: 'たこやき一舟ボンバー', buildKey: 'buildTakoyakiBomber' },
      kind: 'request',
      intro: [
        { name: 'さけにぎり坊や', text: 'たいへん！ ボンバーが興奮すると、たこ焼きが爆発しちゃうんだ！' },
        { name: 'たこやき一舟ボンバー', text: 'うおお！ 寿司のベルトに乗りたい！ 回りたい！' },
        { name: 'さけにぎり坊や', text: '旅人さん、ボンバーを落ち着かせる方法、ないかな？' },
      ],
      prompt: 'ボンバーに どう声をかける？',
      options: [
        { tone: 'serious', label: '深呼吸を いっしょにしよう', reaction: [
          { name: 'たこやき一舟ボンバー', text: 'すーはー……落ち着いてきた！ 爆発しなくてすんだ！' },
          { name: 'さけにぎり坊や', text: 'ありがとう！ お礼に、釣りのえさをあげるよ。' },
        ], reward: { kind: 'bait', n: 3 } },
        { tone: 'normal', label: '爆発も ボンバーの個性だよ', reaction: [
          { name: 'たこやき一舟ボンバー', text: '個性……！ そうか、爆発はボクの個性なんだ！' },
          { name: 'さけにぎり坊や', text: 'でも、周りはびっくりするからね。元気をわけてあげる。' },
        ], reward: { kind: 'hp', pct: 0.12 } },
        { tone: 'funny', label: '爆発したら お好み焼きになる？', reaction: [
          { name: 'たこやき一舟ボンバー', text: 'な、ならないよ！？ ……でも、ちょっと面白いかも！' },
          { name: 'さけにぎり坊や', text: '笑って落ち着いたみたい。コインをどうぞ。' },
        ], reward: { kind: 'coins', min: 50, max: 100 } },
      ],
      repeat: [
        { name: 'さけにぎり坊や', text: 'ボンバー、今日は落ち着いてるよ。' },
        { name: 'たこやき一舟ボンバー', text: '深呼吸、覚えたぜ！' },
      ],
    },
  ],
  7: [
    {
      pairA: { name: 'ハンバーグ小僧', buildKey: 'buildHambaguKid' },
      pairB: { name: 'ニワトリ番長', buildKey: 'buildKaraageBoss' },
      kind: 'talk',
      intro: [
        { name: 'ニワトリ番長', text: '鉄板の上じゃ、からあげの衣が一番うまいんだぜ！' },
        { name: 'ハンバーグ小僧', text: 'なにを！ ハンバーグの肉汁こそ、鉄板の主役だよ！' },
        { name: 'ニワトリ番長', text: '旅人、決めてくれ。どっちがうまい？' },
      ],
      prompt: '鉄板対決に どう答える？',
      options: [
        { tone: 'serious', label: '焼き加減次第で どっちも主役だよ', reaction: [
          { name: 'ハンバーグ小僧', text: '……たしかに。焼きすぎたら、どっちも台無しだね。' },
          { name: 'ニワトリ番長', text: 'いいこと言うじゃねえか。元気をやるぜ。' },
        ], reward: { kind: 'hp', pct: 0.12 } },
        { tone: 'normal', label: 'からあげ！', reaction: [
          { name: 'ニワトリ番長', text: 'へへっ、わかってるじゃねえか！ 野いちごをやるぜ。' },
          { name: 'ハンバーグ小僧', text: 'くやしい……次は肉汁で勝つよ！' },
        ], reward: { kind: 'berries', n: 3 } },
        { tone: 'funny', label: '鉄板ごと食べたい', reaction: [
          { name: 'ハンバーグ小僧', text: '鉄板は食べ物じゃないよ！？' },
          { name: 'ニワトリ番長', text: 'ははは！ すげえ食いしん坊だな。木の実をやるぜ。' },
        ], reward: { kind: 'nuts', n: 2 } },
      ],
      repeat: [
        { name: 'ニワトリ番長', text: '鉄板は熱いから、気をつけな。' },
        { name: 'ハンバーグ小僧', text: 'ポップコーンの弾ける音、聞こえる？' },
      ],
    },
  ],
  8: [
    {
      pairA: { name: 'くるくるクロワッサン', buildKey: 'buildCroissantSwirl' },
      pairB: { name: 'メロンパンぼうや', buildKey: 'buildMelonPanBoy' },
      kind: 'talk',
      intro: [
        { name: 'くるくるクロワッサン', text: 'パン屋さんの自慢は、このくるくるの層なんだよ！' },
        { name: 'メロンパンぼうや', text: 'ぼくの格子模様だって、焼きたての証だよ！' },
        { name: 'くるくるクロワッサン', text: '旅人さん、どっちがかっこいい？' },
      ],
      prompt: 'パン対決に どう答える？',
      options: [
        { tone: 'serious', label: '層も格子も、焼きたての証だね', reaction: [
          { name: 'メロンパンぼうや', text: '……そうだね。どっちも、焼きたてが一番だよ。' },
          { name: 'くるくるクロワッサン', text: 'ありがとう。焼きたての元気をわけてあげる。' },
        ], reward: { kind: 'hp', pct: 0.12 } },
        { tone: 'normal', label: 'くるくる！', reaction: [
          { name: 'くるくるクロワッサン', text: 'やった！ 層の美しさが伝わった！ 野いちごをどうぞ。' },
          { name: 'メロンパンぼうや', text: 'くやしい……次は格子で勝つよ。' },
        ], reward: { kind: 'berries', n: 3 } },
        { tone: 'funny', label: '格子模様で迷路ができそう', reaction: [
          { name: 'メロンパンぼうや', text: 'ぼくの頭が迷路！？ ……ちょっと面白いかも。' },
          { name: 'くるくるクロワッサン', text: 'あはは！ 木の実をあげるよ。' },
        ], reward: { kind: 'nuts', n: 2 } },
      ],
      repeat: [
        { name: 'くるくるクロワッサン', text: '発酵は待つことが大事だよ。' },
        { name: 'メロンパンぼうや', text: '焼きたての香り、する？' },
      ],
    },
  ],
  9: [
    {
      pairA: { name: 'えびフライ兵士', buildKey: 'buildEbiFrySoldier' },
      pairB: { name: 'ぎょうざ忍者', buildKey: 'buildGyozaNinja' },
      kind: 'talk',
      intro: [
        { name: 'えびフライ兵士', text: '見回り中です！ 闘技場の回廊は、油断するとてきが寄ってきますよ。' },
        { name: 'ぎょうざ忍者', text: '忍びの心得その一。衣は、はがれる前に守るべし。' },
        { name: 'えびフライ兵士', text: '旅人さんも、装備の点検を忘れずに！' },
      ],
      prompt: '見回りの2人に なんて返す？',
      options: [
        { tone: 'serious', label: '装備、点検してから進むよ', reaction: [
          { name: 'えびフライ兵士', text: '頼もしい！ その心がけが、勝敗を分けます。' },
          { name: 'ぎょうざ忍者', text: '忍びも認める姿勢でござる。元気をどうぞ。' },
        ], reward: { kind: 'hp', pct: 0.12 } },
        { tone: 'normal', label: 'がんばってください！', reaction: [
          { name: 'えびフライ兵士', text: 'ありがとうございます！ 見回りの合間に拾った野いちごです。' },
          { name: 'ぎょうざ忍者', text: '応援、しかと受け取ったでござる。' },
        ], reward: { kind: 'berries', n: 2 } },
        { tone: 'funny', label: '衣、はがれそうになってない？', reaction: [
          { name: 'えびフライ兵士', text: 'えっ！？ ……大丈夫です、しっかり付いてます！' },
          { name: 'ぎょうざ忍者', text: 'ふふ。点検の合図、ありがたい。コインをどうぞ。' },
        ], reward: { kind: 'coins', min: 50, max: 100 } },
      ],
      repeat: [
        { name: 'えびフライ兵士', text: '見回り、異常なしです！' },
        { name: 'ぎょうざ忍者', text: '忍びは静かに、でござる。' },
      ],
    },
  ],
  10: [
    {
      pairA: { name: 'あんぱん地蔵', buildKey: 'buildAnpanJizo' },
      pairB: null,
      kind: 'hint',
      intro: [
        { name: 'あんぱん地蔵', text: '試練の祭壇へようこそ。証を集める旅は、焦らず一歩ずつじゃ。' },
        { name: 'あんぱん地蔵', text: 'あんこは、詰めすぎても少なすぎてもいかん。試練も同じじゃ。' },
        { name: 'あんぱん地蔵', text: '聞きたいことがあれば、聞いてみるがよい。' },
      ],
      prompt: 'お地蔵さんに なんて聞く？',
      options: [
        { tone: 'serious', label: '試練の心得を教えて', reaction: [
          { name: 'あんぱん地蔵', text: '試練は、弱点を見極めることが肝じゃ。属性の相性を思い出すのじゃぞ。' },
          { name: '', text: '（お地蔵さんのご加護で、少し回復した。）' },
        ], reward: { kind: 'hp', pct: 0.12 } },
        { tone: 'normal', label: '証って 何？', reaction: [
          { name: 'あんぱん地蔵', text: 'ボスを倒した証じゃ。集めるほど、旅の記録になる。' },
          { name: 'あんぱん地蔵', text: 'これは、お供えの野いちごじゃ。持っていくがよい。' },
        ], reward: { kind: 'berries', n: 3 } },
        { tone: 'funny', label: 'あんぱん、おいしそうだね', reaction: [
          { name: 'あんぱん地蔵', text: 'ほほほ。わしは食べられぬが、気持ちはうれしいのう。' },
          { name: 'あんぱん地蔵', text: '面白い旅人に、コインを授けよう。' },
        ], reward: { kind: 'coins', min: 50, max: 100 } },
      ],
      repeat: [
        { name: 'あんぱん地蔵', text: '焦らず、進むのじゃぞ。' },
      ],
    },
  ],
  11: [
    {
      pairA: { name: 'まぐろ一太刀', buildKey: 'buildMaguroIttachi' },
      pairB: { name: 'えびフライ兵士', buildKey: 'buildEbiFrySoldier' },
      kind: 'talk',
      intro: [
        { name: 'まぐろ一太刀', text: '暗がりでは、灯りが命だ。消えゆく前に、次の灯りへ移るんだ。' },
        { name: 'えびフライ兵士', text: '腹ごしらえも大事です！ おなかが減ると、判断が鈍ります！' },
        { name: 'まぐろ一太刀', text: '旅人、暗い道の心得はあるか？' },
      ],
      prompt: '暗がりの2人に なんて返す？',
      options: [
        { tone: 'serious', label: '灯りを絶やさず進むよ', reaction: [
          { name: 'まぐろ一太刀', text: 'その通りだ。灯りの間隔を覚えておくといい。' },
          { name: 'えびフライ兵士', text: '元気をわけてあげます！' },
        ], reward: { kind: 'hp', pct: 0.12 } },
        { tone: 'normal', label: '腹ごしらえ、大事だよね', reaction: [
          { name: 'えびフライ兵士', text: 'そうです！ これは見回りで拾った野いちごです。' },
          { name: 'まぐろ一太刀', text: 'うむ。胃袋の管理も、戦いのうちだ。' },
        ], reward: { kind: 'berries', n: 3 } },
        { tone: 'funny', label: '一太刀で暗闇を切れる？', reaction: [
          { name: 'まぐろ一太刀', text: '暗闇は切れん。……切れたら便利なんだがな。' },
          { name: 'えびフライ兵士', text: 'ははは！ コインをどうぞ！' },
        ], reward: { kind: 'coins', min: 50, max: 100 } },
      ],
      repeat: [
        { name: 'まぐろ一太刀', text: '灯りを大事にな。' },
        { name: 'えびフライ兵士', text: '腹ごしらえも忘れずに！' },
      ],
    },
  ],
  12: [
    {
      pairA: { name: 'ぶどう妖精トリオ', buildKey: 'buildGrapeFairyTrio' },
      pairB: { name: '抹茶ロール', buildKey: 'buildMatchaRoll' },
      kind: 'talk',
      intro: [
        { name: 'ぶどう妖精トリオ', text: '森の奥は、松明の順番が鍵だよ。灯す順番を間違えると開かないの。' },
        { name: '抹茶ロール', text: 'お茶の香りがする方へ進むと、迷いにくいですよ。' },
        { name: 'ぶどう妖精トリオ', text: '旅人さん、森は慣れた？' },
      ],
      prompt: '森の2人に なんて返す？',
      options: [
        { tone: 'serious', label: '松明の順番、覚えておくよ', reaction: [
          { name: 'ぶどう妖精トリオ', text: 'うん、東・南・西・北の順だよ。覚えておいてね。' },
          { name: '抹茶ロール', text: 'お茶の元気を、どうぞ。' },
        ], reward: { kind: 'hp', pct: 0.12 } },
        { tone: 'normal', label: '森の案内を お願い！', reaction: [
          { name: '抹茶ロール', text: '香りの強い道が、奥への近道ですよ。' },
          { name: 'ぶどう妖精トリオ', text: 'これは、森で拾った釣りのえさだよ。' },
        ], reward: { kind: 'bait', n: 2 } },
        { tone: 'funny', label: 'ぶどう、3つ子なの？', reaction: [
          { name: 'ぶどう妖精トリオ', text: 'そうだよ！ 3人で1房なの！' },
          { name: '抹茶ロール', text: 'ふふ。面白い旅人さんには、コインを。' },
        ], reward: { kind: 'coins', min: 50, max: 100 } },
      ],
      repeat: [
        { name: 'ぶどう妖精トリオ', text: '森の香り、わかるようになった？' },
        { name: '抹茶ロール', text: 'お茶で一息、どうぞ。' },
      ],
    },
  ],
  13: [
    {
      pairA: { name: 'いちごタルト姫', buildKey: 'buildTartPrincess' },
      pairB: { name: 'プレッツェルの騎士', buildKey: 'buildPretzelKnight' },
      kind: 'request',
      intro: [
        { name: 'いちごタルト姫', text: 'この村には、桜餅さんの思い出が眠っているのです。' },
        { name: 'プレッツェルの騎士', text: '思い出の品を見つけたら、そっと扱ってほしいのだ。' },
        { name: 'いちごタルト姫', text: '旅人さん、お願いできますか？' },
      ],
      prompt: '2人の頼みに どう答える？',
      options: [
        { tone: 'serious', label: '見つけたら、そっと扱うよ', reaction: [
          { name: 'いちごタルト姫', text: 'ありがとうございます。思い出は、丁寧に扱うものですから。' },
          { name: 'プレッツェルの騎士', text: '騎士として礼を言う。元気をどうぞ。' },
        ], reward: { kind: 'hp', pct: 0.12 } },
        { tone: 'normal', label: '思い出の品って どんなの？', reaction: [
          { name: 'プレッツェルの騎士', text: '焼きいもの香りがする場所に、欠片が眠っているのだ。' },
          { name: 'いちごタルト姫', text: 'これは、村で摘んだ野いちごです。' },
        ], reward: { kind: 'berries', n: 3 } },
        { tone: 'funny', label: '騎士の鎧、しょっぱそうだね', reaction: [
          { name: 'プレッツェルの騎士', text: 'プレッツェルは塩が命なのだ！ ……褒め言葉として受け取る。' },
          { name: 'いちごタルト姫', text: 'ふふ。コインをどうぞ。' },
        ], reward: { kind: 'coins', min: 50, max: 100 } },
      ],
      repeat: [
        { name: 'いちごタルト姫', text: '思い出の欠片、見つかりましたか？' },
        { name: 'プレッツェルの騎士', text: '村の平和は、我らが守るのだ。' },
      ],
    },
  ],
  14: [
    {
      pairA: { name: 'いちごかき氷の精', buildKey: 'buildIceStrawberrySpirit' },
      pairB: { name: 'ソフトクリームの精', buildKey: 'buildSoftServeSlime' },
      kind: 'quiz',
      intro: [
        { name: 'いちごかき氷の精', text: '氷の宮殿の問題だよ。冷たい食べ物の安全についてだよ。' },
        { name: 'ソフトクリームの精', text: 'ぼくたち、溶けたらどうなるか知ってる？' },
        { name: 'いちごかき氷の精', text: '真剣に答えてね。' },
      ],
      prompt: 'ソフトクリームが常温で溶けてしまったら、どうするのが安全でしょう？',
      options: [
        { tone: 'serious', label: '食べない', correct: true, reaction: [
          { name: 'いちごかき氷の精', text: '正解！ 溶けたソフトクリームは、菌が増えて危険なんだよ。' },
          { name: 'ソフトクリームの精', text: 'ぼくたちも、溶けたら休むのが一番だね。' },
        ], reward: { kind: 'hp', pct: 0.12 } },
        { tone: 'normal', label: '凍らせ直して食べる', reaction: [
          { name: 'いちごかき氷の精', text: '惜しい。凍らせ直しても、増えた菌は減らないんだよ。' },
          { name: 'ソフトクリームの精', text: 'でも、考えてくれてありがとう。' },
        ], reward: { kind: 'hp', pct: 0.04 } },
        { tone: 'funny', label: '溶けた部分だけ捨てて食べる', reaction: [
          { name: 'ソフトクリームの精', text: 'ぼくの溶けたところだけ捨てても、だめなんだってー！' },
          { name: 'いちごかき氷の精', text: 'あはは。菌は全体に広がるから、それでも危険なんだよ。正解は「食べない」だよ。' },
        ], reward: { kind: 'hp', pct: 0.04 } },
      ],
      repeat: [
        { name: 'いちごかき氷の精', text: '冷たいものは、冷たいうちにね。' },
        { name: 'ソフトクリームの精', text: 'ぼくは溶けないように、陰で休むよ。' },
      ],
    },
  ],
  15: [
    {
      pairA: { name: '干し柿ゴーレム', buildKey: 'buildDriedPersimmonGolem' },
      pairB: { name: 'するめん', buildKey: 'buildSurumen' },
      kind: 'talk',
      intro: [
        { name: '干し柿ゴーレム', text: '砂漠では、干すことで長持ちする。わしは100年干されておる。' },
        { name: 'するめん', text: 'するめも同じだよ。噛むほど味が出るのが、干物の良さだね。' },
        { name: '干し柿ゴーレム', text: '旅人よ、保存の知恵はあるか？' },
      ],
      prompt: '干物の2人に なんて返す？',
      options: [
        { tone: 'serious', label: '保存の知恵、覚えておくよ', reaction: [
          { name: '干し柿ゴーレム', text: 'うむ。水分を抜けば、菌は増えにくい。覚えておくのじゃ。' },
          { name: 'するめん', text: '長持ちの元気を、どうぞ。' },
        ], reward: { kind: 'hp', pct: 0.12 } },
        { tone: 'normal', label: '干し柿って おいしいの？', reaction: [
          { name: '干し柿ゴーレム', text: '甘さが凝縮しておるぞ。' },
          { name: 'するめん', text: 'これは、砂漠で拾った木の実だよ。' },
        ], reward: { kind: 'nuts', n: 2 } },
        { tone: 'funny', label: '100年も干されて、暇じゃない？', reaction: [
          { name: '干し柿ゴーレム', text: '暇ではない。干されることが、わしの仕事じゃ。' },
          { name: 'するめん', text: 'あはは！ 面白い旅人にはコインだよ。' },
        ], reward: { kind: 'coins', min: 50, max: 100 } },
      ],
      repeat: [
        { name: '干し柿ゴーレム', text: '干すことは、待つことじゃ。' },
        { name: 'するめん', text: '噛むほど味が出るよ。' },
      ],
    },
  ],
  16: [
    {
      pairA: { name: '杏仁豆腐の精', buildKey: 'buildAlmondTofuSprite' },
      pairB: { name: '小籠包ボム', buildKey: 'buildXiaolongbaoBomb' },
      kind: 'request',
      intro: [
        { name: '杏仁豆腐の精', text: 'ボムが緊張すると、中のスープが吹き出しちゃうの。' },
        { name: '小籠包ボム', text: 'ど、ドキドキする……龍のひげ飴の谷は、高いところが多いんだ！' },
        { name: '杏仁豆腐の精', text: '旅人さん、ボムを落ち着かせる手伝いをしてくれる？' },
      ],
      prompt: 'ボムに どう声をかける？',
      options: [
        { tone: 'serious', label: '深呼吸を いっしょにしよう', reaction: [
          { name: '小籠包ボム', text: 'すーはー……落ち着いてきた。ありがとう！' },
          { name: '杏仁豆腐の精', text: '杏仁の甘い香りで、元気をどうぞ。' },
        ], reward: { kind: 'hp', pct: 0.12 } },
        { tone: 'normal', label: '杏仁豆腐の香りを かいでみて', reaction: [
          { name: '小籠包ボム', text: 'あまい香り……ちょっと落ち着いたかも。' },
          { name: '杏仁豆腐の精', text: 'これは、谷で拾った木の実よ。' },
        ], reward: { kind: 'nuts', n: 2 } },
        { tone: 'funny', label: 'ドキドキも 個性だよ', reaction: [
          { name: '小籠包ボム', text: '個性……！ スープが跳ねるのも個性かな！' },
          { name: '杏仁豆腐の精', text: 'ふふ。笑って落ち着いたみたい。コインをどうぞ。' },
        ], reward: { kind: 'coins', min: 50, max: 100 } },
      ],
      repeat: [
        { name: '杏仁豆腐の精', text: 'ボム、今日は落ち着いてるわ。' },
        { name: '小籠包ボム', text: '深呼吸、覚えたよ！' },
      ],
    },
  ],
  101: [
    {
      pairA: { name: 'カビパン海賊', buildKey: 'buildMoldyBreadPirate' },
      pairB: { name: 'カビみかん砲手', buildKey: 'buildMoldyMandarinGunner' },
      kind: 'talk',
      intro: [
        { name: 'カビパン海賊', text: '難破船の宝は、期限切れの山に眠ってるって話だぜ。' },
        { name: 'カビみかん砲手', text: 'カビはこわいけど、宝は宝だよな。' },
        { name: 'カビパン海賊', text: '旅人、宝探しの心得はあるかい？' },
      ],
      prompt: '海賊たちに なんて返す？',
      options: [
        { tone: 'serious', label: '期限切れは、食べないことだね', reaction: [
          { name: 'カビパン海賊', text: 'その通りだ。宝は見るもの、期限切れは食べるな、だぜ。' },
          { name: 'カビみかん砲手', text: '元気をやるよ。' },
        ], reward: { kind: 'hp', pct: 0.12 } },
        { tone: 'normal', label: '宝の場所、教えてくれる？', reaction: [
          { name: 'カビみかん砲手', text: '船の奥、期限切れの箱の裏だよ。' },
          { name: 'カビパン海賊', text: 'これは、船で拾った釣りのえさだ。' },
        ], reward: { kind: 'bait', n: 2 } },
        { tone: 'funny', label: '船長に 会わせてよ', reaction: [
          { name: 'カビパン海賊', text: '船長はカビカビ船長だぜ？ 会ったら大変だぞ。' },
          { name: 'カビみかん砲手', text: 'ははは！ コインをやるよ。' },
        ], reward: { kind: 'coins', min: 50, max: 100 } },
      ],
      repeat: [
        { name: 'カビパン海賊', text: '宝探しは、慎重にな。' },
        { name: 'カビみかん砲手', text: 'カビには気をつけて。' },
      ],
    },
  ],
  102: [
    {
      pairA: { name: '期限切れ缶づめ兵', buildKey: 'buildExpiredCanSoldier' },
      pairB: { name: '期限切れおべんとう兵', buildKey: 'buildExpiredBentoSoldier' },
      kind: 'quiz',
      intro: [
        { name: '期限切れ缶づめ兵', text: '期限の問題だ。缶づめの賞味期限について、知っているか？' },
        { name: '期限切れおべんとう兵', text: '消費期限と賞味期限は、意味が違うんだよ。' },
        { name: '期限切れ缶づめ兵', text: '真剣に答えてみろ。' },
      ],
      prompt: '缶づめの賞味期限は、何の目安でしょう？',
      options: [
        { tone: 'serious', label: 'おいしさの目安', correct: true, reaction: [
          { name: '期限切れ缶づめ兵', text: '正解だ。賞味期限はおいしさの目安で、安全の期限とは別だ。' },
          { name: '期限切れおべんとう兵', text: '消費期限は安全の期限。区別が大事だね。' },
        ], reward: { kind: 'hp', pct: 0.12 } },
        { tone: 'normal', label: '安全に食べられる期限', reaction: [
          { name: '期限切れおべんとう兵', text: 'それは消費期限の説明だよ。惜しいね。' },
          { name: '期限切れ缶づめ兵', text: '賞味期限は、おいしさの目安だ。覚えておけ。' },
        ], reward: { kind: 'hp', pct: 0.04 } },
        { tone: 'funny', label: '期限切れでも元気な期限', reaction: [
          { name: '期限切れ缶づめ兵', text: 'ふっ……ぼくたちは期限切れだが、元気だぞ。' },
          { name: '期限切れおべんとう兵', text: '正解は「おいしさの目安」だよ。' },
        ], reward: { kind: 'hp', pct: 0.04 } },
      ],
      repeat: [
        { name: '期限切れ缶づめ兵', text: '期限の区別、大事だぞ。' },
        { name: '期限切れおべんとう兵', text: '消費期限は守ってね。' },
      ],
    },
  ],
  // 2026/12/24 修正(リリース前チェック): ステージ104は星くず宇宙ステーションで
  // ボスは冷凍庫の番人のため、うに大王・海の文面を場所とボスへ合わせた(報酬不変)。
  104: [
    {
      pairA: { name: 'ぷかぷかいか', buildKey: 'buildSquidBoss' },
      pairB: { name: 'まぐろ一太刀', buildKey: 'buildMaguroIttachi' },
      kind: 'hint',
      intro: [
        { name: 'ぷかぷかいか', text: 'この宇宙ステーションは、星くずの流れに守られています。' },
        { name: 'まぐろ一太刀', text: '冷凍庫の番人は、冷たい風をまとって立っている。進む道を見極めるんだ。' },
        { name: 'ぷかぷかいか', text: '聞きたいことがあれば、どうぞ。' },
      ],
      prompt: '2人に なんて聞く？',
      options: [
        { tone: 'serious', label: '冷凍庫の番人の攻略を教えて', reaction: [
          { name: 'ぷかぷかいか', text: '冷凍庫の番人は、冷たい風を吹き出したあとに隙ができます。その時を狙ってください。' },
          { name: '', text: '（ぷかぷかいかの加護で、少し回復した。）' },
        ], reward: { kind: 'hp', pct: 0.12 } },
        { tone: 'normal', label: '星くずの流れって 何？', reaction: [
          { name: 'まぐろ一太刀', text: 'ステーションの周りを流れる星くずだ。逆らうと押し戻される。' },
          { name: 'ぷかぷかいか', text: 'これは、星空で摘んだ野いちごです。' },
        ], reward: { kind: 'berries', n: 3 } },
        { tone: 'funny', label: 'ぷかぷかいかって きれいだね', reaction: [
          { name: 'ぷかぷかいか', text: 'あら、ありがとうございます。' },
          { name: 'まぐろ一太刀', text: 'ふっ。面白い旅人には、コインだ。' },
        ], reward: { kind: 'coins', min: 50, max: 100 } },
      ],
      repeat: [
        { name: 'ぷかぷかいか', text: '星くずの流れに、気をつけてくださいね。' },
        { name: 'まぐろ一太刀', text: '隙を狙うんだ。' },
      ],
    },
  ],
};
window.MONSTER_DIALOGUES = MONSTER_DIALOGUES;

/** 指定ステージのモンスター会話NPCを迷路内に配置する。
 *  各ステージの setup 末尾から呼び出す。
 *  usedCells: すでに使用済みのセルキー Set<string> (スタート・ボスゲートなど) */
/** 2026/12/04 追加(全面点検): そのフロアで既に置かれた宝箱・隠し要素・回廊入口のセル。
 * NPC配置の呼び出し側が渡す usedCells にはこれらが含まれていないため、除外しないと
 * 同じセルに重なって置かれることがあった。ワールド座標からセルへ戻して返す。 */
function placedObjectCells(cols: number, rows: number, cellConst: number): Set<string> {
  const cells = new Set<string>();
  const add = (x: number, z: number) => {
    const c = Math.round(x / cellConst + (cols - 1) / 2);
    const r = Math.round(z / cellConst + (rows - 1) / 2);
    if (r >= 0 && r < rows && c >= 0 && c < cols) cells.add(`${r},${c}`);
  };
  if (typeof chests !== 'undefined') for (const ch of chests) { if (ch.mesh && ch.mesh.position) add(ch.mesh.position.x, ch.mesh.position.z); }
  if (typeof stageSecrets !== 'undefined') for (const s of stageSecrets) add(s.x, s.z);
  if (typeof corridorEntrances !== 'undefined') for (const ce of corridorEntrances) { if (ce.mesh && ce.mesh.position) add(ce.mesh.position.x, ce.mesh.position.z); }
  return cells;
}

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
  const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;
  // 2026/12/09 変更(Phase 0): 配置台帳があるフロアでは台帳からセルを確保する
  // 2026/12/09 変更(イベント刷新): ペア同士と重要物から距離3以上あけ、本線から
  // 1セル以上外れた行き止まり寄りに置く(通路の要所で窮屈にならないように)。
  if (typeof currentPlacementLedger !== 'undefined' && currentPlacementLedger) {
    defs.forEach((def, i) => {
      const spot = currentPlacementLedger!.pick('dialogue', {
        preferDeadEnd: true, minOffPath: 1, bandMin: 0.1, minSeparation: 3, minDistFromStart: 2,
      });
      if (!spot) return;
      if (usedCells) usedCells.add(`${spot.r},${spot.c}`);
      const wx = (spot.c - (cols - 1) / 2) * cellConst;
      const wz = (spot.r - (rows - 1) / 2) * cellConst;
      spawnFriendlyPairAt(stageNo, i, wx, wz);
    });
    return;
  }
  const used = usedCells ? new Set(usedCells) : new Set<string>();
  // 2026/12/04 修正(全面点検): 宝箱・隠し要素・回廊入口のセルも除外する
  for (const key of placedObjectCells(cols, rows, cellConst)) used.add(key);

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

  // 2026/12/09 変更(イベント刷新): ペア同士はチェビシェフ距離3以上あける。
  // 候補が足りない場合は距離2まで緩める(置けないよりは置く)。
  const chosenSpots: { r: number; c: number }[] = [];
  const pickSpot = (): { r: number; c: number } | undefined => {
    for (const minSep of [3, 2, 1]) {
      const found = shuffled.find(s => !used.has(`${s.r},${s.c}`)
        && chosenSpots.every(p => Math.max(Math.abs(p.r - s.r), Math.abs(p.c - s.c)) >= minSep));
      if (found) return found;
    }
    return undefined;
  };

  defs.forEach((def, i) => {
    const spot = pickSpot();
    if (!spot) return;
    chosenSpots.push(spot);
    const key = `${spot.r},${spot.c}`;
    if (used.has(key)) return;
    used.add(key);
    // 2026/12/04 修正(全面点検): 選んだセルを呼び出し側にも書き戻す(トレーナー配置と同じ)。
    // これが無いと、会話NPCのあとに置かれるトレーナーが同じセルに重なることがあった。
    if (usedCells) usedCells.add(key);
    const wx = (spot.c - (cols - 1) / 2) * cellConst;
    const wz = (spot.r - (rows - 1) / 2) * cellConst;

    spawnFriendlyPairAt(stageNo, i, wx, wz);
  });
}
window.spawnStageMonsterDialogues = spawnStageMonsterDialogues;

/* ---------------------------------------------------------
   迷宮のトレーナーNPC (2026/12/03 追加 df: 第11弾)
   ポケモンのトレーナー戦のように、迷宮の中に立っているトレーナーNPC。
   プレイヤーが視界(正面の扇形・壁越しは見えない)に入ると「！」が出て、
   トレーナーが振り向いて勝負をしかけてくる。話しかけても勝負できる。
   ・配置: グリッド迷路のステージ(2・3・5・6・7・8 は1階につき1人、
     14・15・16・101・102・104 は1人)。行き止まりに置く(仲良し2人組と同じ)。
     ステージ1はチュートリアルなので置かない。ステージ4はグリッド迷路でない、
     ステージ9〜13は手作りレイアウトのため、置く場所は今後の課題。
   ・出す敵: そのステージの STAGE_MOB_TYPE_IDX のプールから先頭順に
     partySize 体(ステージ2は1体、ほかは1階2体・2階3体、後半・イベントは2〜3体)。
     トレーナーのモンスターは捕獲できない(ポケモンと同じ決まり)。
   ・報酬: 初勝利だけ賞金(コイン 100 + ステージ×50)と野いちご2こ。
     通常の戦闘報酬(経験値・コイン)はどの勝利でももらえる。
   ・再戦: 敗北・逃走してもフラグは立たないので何度でも挑める。
     一度勝ったトレーナーには、話しかければいつでも再戦できる(賞金は初回だけ)。
     視界に入ったときの自動勝負は初回だけ(再戦は話しかける形)。
   ・勝利フラグは storyFlags に残す(defeatedTrainer_<stage>_<floor>)。
     新しいセーブ項目は要らない(旧セーブでも未設定→未勝利として扱う)。
--------------------------------------------------------- */
const TRAINER_VISION_RANGE = 6.5;
const TRAINER_VISION_ANGLE_COS = Math.cos(Math.PI * 0.34); // 敵の視界と同じ広さ
const TRAINER_CHALLENGE_DELAY_MS = 700; // 「！」を出してから勝負をしかけるまでの間

interface MazeTrainerDef {
  name: string;
  gender: 'boy' | 'girl';
  palette: 'blue' | 'red' | 'green' | 'purple';
  partySize: number;
  challenge: { name: string; text: string }[];
  win: DialogueLine[]; // 2026/12/09: 勝利後の選択肢行を入れるため DialogueLine へ拡大
  rematch: { name: string; text: string }[];
}
const MAZE_TRAINER_DEFS: Record<string, MazeTrainerDef> = {
  '2_1': { name: 'ミキ', gender: 'girl', palette: 'green', partySize: 1,
    challenge: [
      { name: 'トレーナーのミキ', text: 'あっ、旅の人だ！ わたしと 勝負して！' },
      { name: 'トレーナーのミキ', text: 'わたしの 大福おばけ、見てってよ！' },
    ],
    win: [
      { name: 'トレーナーのミキ', text: 'つ、強い……わたしの負けだよ' },
      { name: 'トレーナーのミキ', text: '勝負してくれて ありがとう！ これ、賞金だよ' },
      // 2026/12/09 追加(会話選択肢の拡大): 勝利後の返事を3トーンで選ぶ
      {
        choiceTitle: 'トレーナーのミキへの へんじ',
        choicePrompt: 'なんて返事する？',
        choice: [
        { label: 'いい勝負だった！', tone: 'serious', lines: [
          { name: 'あなた', text: 'いい勝負だった！' },
          { name: 'トレーナーのミキ', text: 'えへへ、ありがとう！ わたしも楽しかったよ！' },
        ]},
        { label: 'ありがとう！', tone: 'normal', lines: [
          { name: 'あなた', text: '勝負してくれてありがとう！' },
          { name: 'トレーナーのミキ', text: 'こちらこそ！ また勝負しようね！' },
        ]},
        { label: '大福おばけ、かわいかった', tone: 'funny', lines: [
          { name: 'あなた', text: '大福おばけ、かわいかった。' },
          { name: 'トレーナーのミキ', text: 'でしょでしょ！ わたしの自慢の子なんだ！' },
        ]},
        ],
      },
    ],
    rematch: [
      { name: 'トレーナーのミキ', text: 'もういっかい 勝負しようよ！' },
    ] },
  '2_2': { name: 'ジンタ', gender: 'boy', palette: 'red', partySize: 2,
    challenge: [
      { name: 'トレーナーのジンタ', text: 'ここは 2かいだよ。ここまで来たなら、もう一人前だね' },
      { name: 'トレーナーのジンタ', text: 'さあ、勝負だ！' },
    ],
    win: [
      { name: 'トレーナーのジンタ', text: 'やるねえ！ おれの負けだ' },
      { name: 'トレーナーのジンタ', text: '賞金だ。先へ進んでいいぜ' },
      // 2026/12/09 追加(会話選択肢の拡大): 勝利後の返事を3トーンで選ぶ
      {
        choiceTitle: 'トレーナーのジンタへの へんじ',
        choicePrompt: 'なんて返事する？',
        choice: [
        { label: '先へ進むよ。ありがとう！', tone: 'serious', lines: [
          { name: 'あなた', text: '先へ進むよ。ありがとう！' },
          { name: 'トレーナーのジンタ', text: 'おう！ 奥でも負けんなよ！' },
        ]},
        { label: 'ありがとう！', tone: 'normal', lines: [
          { name: 'あなた', text: 'ありがとう！' },
          { name: 'トレーナーのジンタ', text: 'へへっ、礼には及ばねえよ。' },
        ]},
        { label: '賞金でおやつ買うね', tone: 'funny', lines: [
          { name: 'あなた', text: '賞金でおやつ買うね。' },
          { name: 'トレーナーのジンタ', text: 'ははっ！ いい使い道だな！' },
        ]},
        ],
      },
    ],
    rematch: [
      { name: 'トレーナーのジンタ', text: 'もういちど やろうぜ！' },
    ] },
  '3_1': { name: 'ケン', gender: 'boy', palette: 'red', partySize: 2,
    challenge: [
      { name: 'トレーナーのケン', text: 'おっ、迷子の 旅人か？' },
      { name: 'トレーナーのケン', text: 'この先は 危険だぞ。まずは おれと 勝負だ！' },
    ],
    win: [
      { name: 'トレーナーのケン', text: '参った……先へ進んでいいぜ' },
      // 2026/12/09 追加(会話選択肢の拡大): 勝利後の返事を3トーンで選ぶ
      {
        choiceTitle: 'トレーナーのケンへの へんじ',
        choicePrompt: 'なんて返事する？',
        choice: [
        { label: 'この先も気をつけて進むよ', tone: 'serious', lines: [
          { name: 'あなた', text: 'この先も気をつけて進むよ。' },
          { name: 'トレーナーのケン', text: 'おう。危険な場所だから、油断するなよ。' },
        ]},
        { label: 'ありがとう！', tone: 'normal', lines: [
          { name: 'あなた', text: 'ありがとう！' },
          { name: 'トレーナーのケン', text: '礼には及ばねえ。いい勝負だった。' },
        ]},
        { label: '迷子じゃないよ', tone: 'funny', lines: [
          { name: 'あなた', text: '迷子じゃないよ。' },
          { name: 'トレーナーのケン', text: 'ははっ、そりゃ悪かった！ しっかりした旅人だな。' },
        ]},
        ],
      },
    ],
    rematch: [
      { name: 'トレーナーのケン', text: 'また 勝負しようぜ！' },
    ] },
  '3_2': { name: 'ユイ', gender: 'girl', palette: 'purple', partySize: 3,
    challenge: [
      { name: 'トレーナーのユイ', text: '2かいまで 来るなんて すごいね！' },
      { name: 'トレーナーのユイ', text: 'でも わたしは 手加減しないよ' },
    ],
    win: [
      { name: 'トレーナーのユイ', text: 'す、すごい……わたしの 3匹を たおすなんて' },
      // 2026/12/09 追加(会話選択肢の拡大): 勝利後の返事を3トーンで選ぶ
      {
        choiceTitle: 'トレーナーのユイへの へんじ',
        choicePrompt: 'なんて返事する？',
        choice: [
        { label: '3匹とも強かった！', tone: 'serious', lines: [
          { name: 'あなた', text: '3匹とも強かった！' },
          { name: 'トレーナーのユイ', text: 'えへへ……ありがとう。次はもっと強くなるからね！' },
        ]},
        { label: 'ありがとう！', tone: 'normal', lines: [
          { name: 'あなた', text: 'ありがとう！' },
          { name: 'トレーナーのユイ', text: 'こちらこそ！ また勝負しようね。' },
        ]},
        { label: '手加減してくれた？', tone: 'funny', lines: [
          { name: 'あなた', text: '手加減してくれた？' },
          { name: 'トレーナーのユイ', text: 'してないよ！ ……たぶん。' },
        ]},
        ],
      },
    ],
    rematch: [
      { name: 'トレーナーのユイ', text: '次こそ 勝つからね！' },
    ] },
  '5_1': { name: 'タク', gender: 'boy', palette: 'blue', partySize: 2,
    challenge: [
      { name: 'トレーナーのタク', text: '水の迷宮で 修行中だ！' },
      { name: 'トレーナーのタク', text: '勝負して 強くなろうぜ！' },
    ],
    win: [
      { name: 'トレーナーのタク', text: 'つよかった……修行の 成果を 見せてもらったよ' },
      // 2026/12/09 追加(会話選択肢の拡大): 勝利後の返事を3トーンで選ぶ
      {
        choiceTitle: 'トレーナーのタクへの へんじ',
        choicePrompt: 'なんて返事する？',
        choice: [
        { label: '修行、頑張って！', tone: 'serious', lines: [
          { name: 'あなた', text: '修行、頑張って！' },
          { name: 'トレーナーのタク', text: 'おう！ 次は成果を見せてやるぜ！' },
        ]},
        { label: 'ありがとう！', tone: 'normal', lines: [
          { name: 'あなた', text: 'ありがとう！' },
          { name: 'トレーナーのタク', text: 'こちらこそ！ いい修行になったよ。' },
        ]},
        { label: '水、冷たそうだね', tone: 'funny', lines: [
          { name: 'あなた', text: '水、冷たそうだね。' },
          { name: 'トレーナーのタク', text: 'ははっ、修行の水は冷たいくらいがちょうどいいんだ！' },
        ]},
        ],
      },
    ],
    rematch: [
      { name: 'トレーナーのタク', text: 'また 修行の 成果を 見せ合おう！' },
    ] },
  '5_2': { name: 'サキ', gender: 'girl', palette: 'green', partySize: 3,
    challenge: [
      { name: 'トレーナーのサキ', text: 'しぶきが 気持ちいいね' },
      { name: 'トレーナーのサキ', text: '勝負の あとは すっきりするよ。さあ、行くよ！' },
    ],
    win: [
      { name: 'トレーナーのサキ', text: '負けちゃった……でも 気持ちよかった！' },
      // 2026/12/09 追加(会話選択肢の拡大): 勝利後の返事を3トーンで選ぶ
      {
        choiceTitle: 'トレーナーのサキへの へんじ',
        choicePrompt: 'なんて返事する？',
        choice: [
        { label: 'すっきりした！', tone: 'serious', lines: [
          { name: 'あなた', text: 'すっきりした！' },
          { name: 'トレーナーのサキ', text: 'でしょでしょ！ 勝負のあとは気持ちいいよね！' },
        ]},
        { label: 'ありがとう！', tone: 'normal', lines: [
          { name: 'あなた', text: 'ありがとう！' },
          { name: 'トレーナーのサキ', text: 'こちらこそ！ また勝負しよう！' },
        ]},
        { label: 'しぶき、気持ちよかった', tone: 'funny', lines: [
          { name: 'あなた', text: 'しぶき、気持ちよかった。' },
          { name: 'トレーナーのサキ', text: 'えへへ、水の迷宮の特権だよ！' },
        ]},
        ],
      },
    ],
    rematch: [
      { name: 'トレーナーのサキ', text: 'もういちど 勝負しよう！' },
    ] },
  '6_1': { name: 'リュウ', gender: 'boy', palette: 'red', partySize: 2,
    challenge: [
      { name: 'トレーナーのリュウ', text: '海の においが するだろ？' },
      { name: 'トレーナーのリュウ', text: 'おれの 仲間たちは 海で 鍛えたんだ！' },
    ],
    win: [
      { name: 'トレーナーのリュウ', text: 'ぐっ……海より 深い 実力だな' },
      // 2026/12/09 追加(会話選択肢の拡大): 勝利後の返事を3トーンで選ぶ
      {
        choiceTitle: 'トレーナーのリュウへの へんじ',
        choicePrompt: 'なんて返事する？',
        choice: [
        { label: '海で鍛えた仲間、強かった！', tone: 'serious', lines: [
          { name: 'あなた', text: '海で鍛えた仲間、強かった！' },
          { name: 'トレーナーのリュウ', text: 'へっ、認めてくれるか。次はもっと深く鍛えてくるぜ！' },
        ]},
        { label: 'ありがとう！', tone: 'normal', lines: [
          { name: 'あなた', text: 'ありがとう！' },
          { name: 'トレーナーのリュウ', text: 'おう！ いい勝負だった！' },
        ]},
        { label: '海のにおい、するね', tone: 'funny', lines: [
          { name: 'あなた', text: '海のにおい、するね。' },
          { name: 'トレーナーのリュウ', text: 'ははっ、潮風は最高のスパイスだ！' },
        ]},
        ],
      },
    ],
    rematch: [
      { name: 'トレーナーのリュウ', text: 'リベンジだ！ もういちど！' },
    ] },
  '6_2': { name: 'ナナ', gender: 'girl', palette: 'purple', partySize: 3,
    challenge: [
      { name: 'トレーナーのナナ', text: '潮の 満ち引きみたいに、勝負も 流れがあるの' },
      { name: 'トレーナーのナナ', text: 'わたしの 流れに のれるかな？' },
    ],
    win: [
      { name: 'トレーナーのナナ', text: '流れが 変わった……あなたの 勝ちよ' },
      // 2026/12/09 追加(会話選択肢の拡大): 勝利後の返事を3トーンで選ぶ
      {
        choiceTitle: 'トレーナーのナナへの へんじ',
        choicePrompt: 'なんて返事する？',
        choice: [
        { label: '流れにのれたかな？', tone: 'serious', lines: [
          { name: 'あなた', text: '流れにのれたかな？' },
          { name: 'トレーナーのナナ', text: 'ええ、見事に。次は私が流れを変えるわ。' },
        ]},
        { label: 'ありがとう！', tone: 'normal', lines: [
          { name: 'あなた', text: 'ありがとう！' },
          { name: 'トレーナーのナナ', text: 'こちらこそ。いい勝負だったわ。' },
        ]},
        { label: '潮の流れ、読めなかった', tone: 'funny', lines: [
          { name: 'あなた', text: '潮の流れ、読めなかった。' },
          { name: 'トレーナーのナナ', text: 'ふふ、流れは読むものじゃなく、感じるものよ。' },
        ]},
        ],
      },
    ],
    rematch: [
      { name: 'トレーナーのナナ', text: '次は 流れを 変えてみせるわ' },
    ] },
  '7_1': { name: 'ジン', gender: 'boy', palette: 'green', partySize: 2,
    challenge: [
      { name: 'トレーナーのジン', text: '暑い 迷宮で 鍛えてるんだ' },
      { name: 'トレーナーのジン', text: '汗をかいたあとの 勝負は 最高だぜ！' },
    ],
    win: [
      { name: 'トレーナーのジン', text: 'あっちい……おれの 負けだ' },
      // 2026/12/09 追加(会話選択肢の拡大): 勝利後の返事を3トーンで選ぶ
      {
        choiceTitle: 'トレーナーのジンへの へんじ',
        choicePrompt: 'なんて返事する？',
        choice: [
        { label: '熱い勝負だった！', tone: 'serious', lines: [
          { name: 'あなた', text: '熱い勝負だった！' },
          { name: 'トレーナーのジン', text: 'おう！ 汗をかいた勝負は最高だぜ！' },
        ]},
        { label: 'ありがとう！', tone: 'normal', lines: [
          { name: 'あなた', text: 'ありがとう！' },
          { name: 'トレーナーのジン', text: 'こちらこそ！ また汗をかきに来いよ！' },
        ]},
        { label: '暑いね……', tone: 'funny', lines: [
          { name: 'あなた', text: '暑いね……。' },
          { name: 'トレーナーのジン', text: 'ははっ、暑さは修行の友だぜ！' },
        ]},
        ],
      },
    ],
    rematch: [
      { name: 'トレーナーのジン', text: '汗を かきに 来たか？ 勝負だ！' },
    ] },
  '7_2': { name: 'アヤ', gender: 'girl', palette: 'blue', partySize: 3,
    challenge: [
      { name: 'トレーナーのアヤ', text: '炎の 迷宮は きれいでしょう？' },
      { name: 'トレーナーのアヤ', text: 'でも 勝負は もっと 熱いよ！' },
    ],
    win: [
      { name: 'トレーナーのアヤ', text: '熱かった……あなたの 勝ち' },
      // 2026/12/09 追加(会話選択肢の拡大): 勝利後の返事を3トーンで選ぶ
      {
        choiceTitle: 'トレーナーのアヤへの へんじ',
        choicePrompt: 'なんて返事する？',
        choice: [
        { label: '熱い勝負だった！', tone: 'serious', lines: [
          { name: 'あなた', text: '熱い勝負だった！' },
          { name: 'トレーナーのアヤ', text: 'でしょ？ 炎の迷宮の勝負は、こうでなくちゃ！' },
        ]},
        { label: 'ありがとう！', tone: 'normal', lines: [
          { name: 'あなた', text: 'ありがとう！' },
          { name: 'トレーナーのアヤ', text: 'こちらこそ！ また熱い勝負をしよう！' },
        ]},
        { label: '炎、きれいだった', tone: 'funny', lines: [
          { name: 'あなた', text: '炎、きれいだった。' },
          { name: 'トレーナーのアヤ', text: 'えへへ、勝負の炎はもっときれいだったよ！' },
        ]},
        ],
      },
    ],
    rematch: [
      { name: 'トレーナーのアヤ', text: 'もういちど 熱い 勝負を しよう' },
    ] },
  '8_1': { name: 'ダイ', gender: 'boy', palette: 'red', partySize: 2,
    challenge: [
      { name: 'トレーナーのダイ', text: 'パンの においが するだろ？' },
      { name: 'トレーナーのダイ', text: 'おれの 仲間は みんな 焼きたてだ！' },
    ],
    win: [
      { name: 'トレーナーのダイ', text: '焼きたてでも 勝てないか……' },
      // 2026/12/09 追加(会話選択肢の拡大): 勝利後の返事を3トーンで選ぶ
      {
        choiceTitle: 'トレーナーのダイへの へんじ',
        choicePrompt: 'なんて返事する？',
        choice: [
        { label: '焼きたての仲間、強かった！', tone: 'serious', lines: [
          { name: 'あなた', text: '焼きたての仲間、強かった！' },
          { name: 'トレーナーのダイ', text: 'へっ、次はもっと焼きたてで勝負だ！' },
        ]},
        { label: 'ありがとう！', tone: 'normal', lines: [
          { name: 'あなた', text: 'ありがとう！' },
          { name: 'トレーナーのダイ', text: 'おう！ いい勝負だった！' },
        ]},
        { label: 'パンのにおい、お腹すいた', tone: 'funny', lines: [
          { name: 'あなた', text: 'パンのにおい、お腹すいた。' },
          { name: 'トレーナーのダイ', text: 'ははっ、勝負のあとのパンは格別だぜ！' },
        ]},
        ],
      },
    ],
    rematch: [
      { name: 'トレーナーのダイ', text: 'リベンジ！ もういちど 焼きたてで 勝負だ！' },
    ] },
  '8_2': { name: 'ミオ', gender: 'girl', palette: 'purple', partySize: 3,
    challenge: [
      { name: 'トレーナーのミオ', text: 'パンの 迷宮へ ようこそ' },
      { name: 'トレーナーのミオ', text: 'わたしの 仲間は みんな おいしそうでしょ？ でも 強いよ！' },
    ],
    win: [
      { name: 'トレーナーのミオ', text: 'おいしいだけじゃ なかった……強かった' },
      // 2026/12/09 追加(会話選択肢の拡大): 勝利後の返事を3トーンで選ぶ
      {
        choiceTitle: 'トレーナーのミオへの へんじ',
        choicePrompt: 'なんて返事する？',
        choice: [
        { label: 'おいしくて強い仲間だった！', tone: 'serious', lines: [
          { name: 'あなた', text: 'おいしくて強い仲間だった！' },
          { name: 'トレーナーのミオ', text: 'えへへ、ありがとう！ 次はもっと強くなるよ！' },
        ]},
        { label: 'ありがとう！', tone: 'normal', lines: [
          { name: 'あなた', text: 'ありがとう！' },
          { name: 'トレーナーのミオ', text: 'こちらこそ！ また勝負しましょう！' },
        ]},
        { label: '仲間、おいしそうだった', tone: 'funny', lines: [
          { name: 'あなた', text: '仲間、おいしそうだった。' },
          { name: 'トレーナーのミオ', text: '食べちゃダメだよ！ ……気持ちは分かるけど！' },
        ]},
        ],
      },
    ],
    rematch: [
      { name: 'トレーナーのミオ', text: 'もういちど 勝負しましょう' },
    ] },
  '14_1': { name: 'ソウ', gender: 'boy', palette: 'blue', partySize: 3,
    challenge: [
      { name: 'トレーナーのソウ', text: '雪の 迷宮は 寒いだろ？' },
      { name: 'トレーナーのソウ', text: '寒さに 鍛えた 仲間で 勝負だ！' },
    ],
    win: [
      { name: 'トレーナーのソウ', text: '寒さより 冷たい 敗北だ……' },
      // 2026/12/09 追加(会話選択肢の拡大): 勝利後の返事を3トーンで選ぶ
      {
        choiceTitle: 'トレーナーのソウへの へんじ',
        choicePrompt: 'なんて返事する？',
        choice: [
        { label: '寒さに鍛えた仲間、強かった！', tone: 'serious', lines: [
          { name: 'あなた', text: '寒さに鍛えた仲間、強かった！' },
          { name: 'トレーナーのソウ', text: 'へっ……次はもっと冷たく鍛えてくるぜ。' },
        ]},
        { label: 'ありがとう！', tone: 'normal', lines: [
          { name: 'あなた', text: 'ありがとう！' },
          { name: 'トレーナーのソウ', text: 'おう。いい勝負だった。' },
        ]},
        { label: '寒いね……', tone: 'funny', lines: [
          { name: 'あなた', text: '寒いね……。' },
          { name: 'トレーナーのソウ', text: 'ははっ、寒さは修行の友だ！' },
        ]},
        ],
      },
    ],
    rematch: [
      { name: 'トレーナーのソウ', text: 'リベンジだ！' },
    ] },
  '15_1': { name: 'リン', gender: 'girl', palette: 'green', partySize: 3,
    challenge: [
      { name: 'トレーナーのリン', text: '干し柿の 迷宮で 修行中' },
      { name: 'トレーナーのリン', text: 'わたしの 仲間は 渋くないよ！' },
    ],
    win: [
      { name: 'トレーナーのリン', text: '渋い 負けだ……' },
      // 2026/12/09 追加(会話選択肢の拡大): 勝利後の返事を3トーンで選ぶ
      {
        choiceTitle: 'トレーナーのリンへの へんじ',
        choicePrompt: 'なんて返事する？',
        choice: [
        { label: '渋くない勝負だった！', tone: 'serious', lines: [
          { name: 'あなた', text: '渋くない勝負だった！' },
          { name: 'トレーナーのリン', text: 'えへへ、ありがとう！ 次は甘く勝つわ！' },
        ]},
        { label: 'ありがとう！', tone: 'normal', lines: [
          { name: 'あなた', text: 'ありがとう！' },
          { name: 'トレーナーのリン', text: 'こちらこそ！ また勝負よ！' },
        ]},
        { label: '干し柿、甘そう', tone: 'funny', lines: [
          { name: 'あなた', text: '干し柿、甘そう。' },
          { name: 'トレーナーのリン', text: 'ふふ、干し柿は甘さが命よ！' },
        ]},
        ],
      },
    ],
    rematch: [
      { name: 'トレーナーのリン', text: 'もういちど 勝負よ！' },
    ] },
  '16_1': { name: 'ハル', gender: 'boy', palette: 'red', partySize: 3,
    challenge: [
      { name: 'トレーナーのハル', text: '最後の 迷宮まで 来たか' },
      { name: 'トレーナーのハル', text: 'ここまで 来た 実力、見せてもらおう！' },
    ],
    win: [
      { name: 'トレーナーのハル', text: 'すごい……おれの 負けだ' },
      // 2026/12/09 追加(会話選択肢の拡大): 勝利後の返事を3トーンで選ぶ
      {
        choiceTitle: 'トレーナーのハルへの へんじ',
        choicePrompt: 'なんて返事する？',
        choice: [
        { label: '谷の熱に負けない勝負だった！', tone: 'serious', lines: [
          { name: 'あなた', text: '谷の熱に負けない勝負だった！' },
          { name: 'トレーナーのハル', text: 'へへっ、ありがとう！ 次はもっと熱く勝負しよう！' },
        ]},
        { label: 'ありがとう！', tone: 'normal', lines: [
          { name: 'あなた', text: 'ありがとう！' },
          { name: 'トレーナーのハル', text: 'こちらこそ！ いい勝負だったよ！' },
        ]},
        { label: 'あめ、溶けそう', tone: 'funny', lines: [
          { name: 'あなた', text: 'あめ、溶けそう。' },
          { name: 'トレーナーのハル', text: 'ははっ、この谷のあめは溶けないのが自慢だよ！' },
        ]},
        ],
      },
    ],
    rematch: [
      { name: 'トレーナーのハル', text: 'もういちど 勝負だ！' },
    ] },
  '101_1': { name: 'カイ', gender: 'boy', palette: 'purple', partySize: 2,
    challenge: [
      { name: 'トレーナーのカイ', text: '難破船の 迷宮で トレーニング中だ' },
      { name: 'トレーナーのカイ', text: '海賊たちに 負けない 強さ、見せてやる！' },
    ],
    win: [
      { name: 'トレーナーのカイ', text: '海賊より 強いとは……' },
      // 2026/12/09 追加(会話選択肢の拡大): 勝利後の返事を3トーンで選ぶ
      {
        choiceTitle: 'トレーナーのカイへの へんじ',
        choicePrompt: 'なんて返事する？',
        choice: [
        { label: '船の仲間、強かった！', tone: 'serious', lines: [
          { name: 'あなた', text: '船の仲間、強かった！' },
          { name: 'トレーナーのカイ', text: 'へっ、難破船の意地ってやつだ。次は勝つぜ！' },
        ]},
        { label: 'ありがとう！', tone: 'normal', lines: [
          { name: 'あなた', text: 'ありがとう！' },
          { name: 'トレーナーのカイ', text: 'おう！ いい勝負だった！' },
        ]},
        { label: '船、かっこいいね', tone: 'funny', lines: [
          { name: 'あなた', text: '船、かっこいいね。' },
          { name: 'トレーナーのカイ', text: 'ははっ、カビてても船は船だ！' },
        ]},
        ],
      },
    ],
    rematch: [
      { name: 'トレーナーのカイ', text: 'もういちど 勝負だ！' },
    ] },
  '102_1': { name: 'モモ', gender: 'girl', palette: 'green', partySize: 2,
    challenge: [
      { name: 'トレーナーのモモ', text: '倉庫の 迷宮は 暗いけど、勝負は 明るくいこう！' },
      { name: 'トレーナーのモモ', text: 'さあ、勝負だよ！' },
    ],
    win: [
      { name: 'トレーナーのモモ', text: '負けちゃった……でも 楽しかった！' },
      // 2026/12/09 追加(会話選択肢の拡大): 勝利後の返事を3トーンで選ぶ
      {
        choiceTitle: 'トレーナーのモモへの へんじ',
        choicePrompt: 'なんて返事する？',
        choice: [
        { label: '倉庫の仲間、強かった！', tone: 'serious', lines: [
          { name: 'あなた', text: '倉庫の仲間、強かった！' },
          { name: 'トレーナーのモモ', text: 'えへへ、ありがとう！ 次はもっと強くなるよ！' },
        ]},
        { label: 'ありがとう！', tone: 'normal', lines: [
          { name: 'あなた', text: 'ありがとう！' },
          { name: 'トレーナーのモモ', text: 'こちらこそ！ また勝負しようね！' },
        ]},
        { label: '期限、気をつけるね', tone: 'funny', lines: [
          { name: 'あなた', text: '期限、気をつけるね。' },
          { name: 'トレーナーのモモ', text: 'うんうん！ 期限を見れば、むだも減るよ！' },
        ]},
        ],
      },
    ],
    rematch: [
      { name: 'トレーナーのモモ', text: 'もういちど 勝負しよう！' },
    ] },
  '104_1': { name: 'レイ', gender: 'boy', palette: 'red', partySize: 2,
    challenge: [
      { name: 'トレーナーのレイ', text: '宇宙ステーションの 迷宮で 修行中' },
      { name: 'トレーナーのレイ', text: '星の 力で 勝負だ！' },
    ],
    win: [
      { name: 'トレーナーのレイ', text: '星より 輝く 実力だ……' },
      // 2026/12/09 追加(会話選択肢の拡大): 勝利後の返事を3トーンで選ぶ
      {
        choiceTitle: 'トレーナーのレイへの へんじ',
        choicePrompt: 'なんて返事する？',
        choice: [
        { label: '冷たい勝負だった！', tone: 'serious', lines: [
          { name: 'あなた', text: '冷たい勝負だった！' },
          { name: 'トレーナーのレイ', text: 'へっ……次はもっと冷たく勝負だ。' },
        ]},
        { label: 'ありがとう！', tone: 'normal', lines: [
          { name: 'あなた', text: 'ありがとう！' },
          { name: 'トレーナーのレイ', text: 'おう。いい勝負だった。' },
        ]},
        { label: '寒いね……', tone: 'funny', lines: [
          { name: 'あなた', text: '寒いね……。' },
          { name: 'トレーナーのレイ', text: 'ははっ、冷凍庫の寒さは修行の友だ！' },
        ]},
        ],
      },
    ],
    rematch: [
      { name: 'トレーナーのレイ', text: 'リベンジだ！' },
    ] },
};
(window as any).MAZE_TRAINER_DEFS = MAZE_TRAINER_DEFS;

interface MazeTrainer {
  mesh: any;
  marker: any;
  def: MazeTrainerDef;
  stageNo: number;
  floorNo: number;
  key: string;
  spotted: boolean;       // 視界に入って自動勝負が起きた(再戦は話しかけのみ)
  inBattle: boolean;      // 勝負の会話〜戦闘中
  battleStarted: boolean; // actuallyStartBattle が呼ばれた(ローディング待ちの間の誤リセット防止)
  challengeRemainMs: number; // 自動勝負までの残り時間ms(dt積算。0=なし)
  cooldownUntil: number;  // Z話しかけの連打防止
}
let mazeTrainers: MazeTrainer[] = [];
let mazeTrainerInteractKeyWasDown = false;

/** トレーナーの定義を取る(無いステージ・階は null) */
function getMazeTrainerDef(stageNo: number, floorNo: number): MazeTrainerDef | null {
  return MAZE_TRAINER_DEFS[`${stageNo}_${floorNo}`] || null;
}
(window as any).getMazeTrainerDef = getMazeTrainerDef;

/** トレーナーの勝利フラグのキー(storyFlags に残す) */
function getTrainerFlagKey(stageNo: number, floorNo: number): string {
  return `defeatedTrainer_${stageNo}_${floorNo}`;
}

/** そのトレーナーに勝ったことがあるか */
function isTrainerBeaten(stageNo: number, floorNo: number): boolean {
  const flags = getPairStoryFlags();
  return !!flags[getTrainerFlagKey(stageNo, floorNo)];
}

/** トレーナーNPCをワールド座標(x, z)に直接置く */
function spawnTrainerAt(stageNo: number, floorNo: number, x: number, z: number): void {
  const def = getMazeTrainerDef(stageNo, floorNo);
  if (!def) return;
  const buildFn = (typeof window.buildTrainerModel === 'function') ? window.buildTrainerModel : null;
  if (!buildFn) return;
  const palettes = (window as any).TRAINER_PALETTES || {};
  const mesh = buildFn({ gender: def.gender, palette: palettes[def.palette] || undefined });
  if (typeof window.enhanceCharacterModel === 'function') {
    window.enhanceCharacterModel(mesh, { outlineColor: 0x2d2030 });
  }
  mesh.position.set(x, 0, z);
  mesh.rotation.y = Math.random() * Math.PI * 2;
  // 2026/12/24修正(周I終了後状態): 配置時の向きを控え、会話・戦闘が
  // 終わったら元の向きへ戻す(村人の villagerHomeYaw と同じ作法)。
  mesh.userData.trainerHomeYaw = mesh.rotation.y;
  if (window.scene) window.scene.add(mesh);
  // 見つかったときの赤い「！」マーカー(敵の追跡マーカーと同じ作り)。最初は隠しておく。
  const marker = (typeof buildEnemyAlertMarker === 'function') ? buildEnemyAlertMarker(false) : null;
  if (marker) {
    marker.position.y = 2.3;
    mesh.add(marker);
  }
  mesh.userData.dialogueSpeakerNames = [`トレーナーの${def.name}`];
  const registry = ((window as any).dialogueSpeakerRegistry ||= []);
  registry.push({ mesh, names: [`トレーナーの${def.name}`] });
  mazeTrainers.push({
    mesh, marker, def, stageNo, floorNo,
    key: getTrainerFlagKey(stageNo, floorNo),
    // 2026/12/03 修正(バグ修正の弾・M2): 一度勝ったトレーナーは、再訪しても視界で自動挑戦しない。
    // 旧: spotted は常に false で初期化され、再入場でリセットされていたため、勝ったあとでも
    // 視界に入るとまた自動で挑戦してきた(話しかけての再戦はできる。賞品は初回のみ)。
    spotted: isTrainerBeaten(stageNo, floorNo), inBattle: false, battleStarted: false, challengeRemainMs: 0, cooldownUntil: 0,
  });
  stageDecorations.push(mesh); // クリアアップ時に回収(仲良し2人組と同じ)
}
window.spawnTrainerAt = spawnTrainerAt;

/** グリッド迷路のステージにトレーナーを1人置く(行き止まり優先・仲良し2人組と同じ選び方) */
function spawnStageTrainers(stageNo: number, floorNo: number, grid: MazeCell[][] | null, cols: number, rows: number, usedCells?: Set<string>): void {
  if (!grid) return;
  const def = getMazeTrainerDef(stageNo, floorNo);
  if (!def) return;
  const cellConst = typeof window.CELL === 'number' ? window.CELL : 4;
  // 2026/12/09 変更(Phase 0): 配置台帳があるフロアでは、本線の関所として距離帯40〜60%から選ぶ
  if (typeof currentPlacementLedger !== 'undefined' && currentPlacementLedger) {
    const spot = currentPlacementLedger.pick('trainer', {
      bandMin: 0.4, bandMax: 0.6, preferDeadEnd: true, minSeparation: 2, minDistFromStart: 3,
    });
    if (!spot) return;
    if (usedCells) usedCells.add(`${spot.r},${spot.c}`);
    const wx = (spot.c - (cols - 1) / 2) * cellConst;
    const wz = (spot.r - (rows - 1) / 2) * cellConst;
    spawnTrainerAt(stageNo, floorNo, wx, wz);
    return;
  }
  const used = usedCells ? new Set(usedCells) : new Set<string>();
  // 2026/12/04 修正(全面点検): 宝箱・隠し要素・回廊入口のセルも除外する(会話NPC配置と同じ)
  for (const key of placedObjectCells(cols, rows, cellConst)) used.add(key);
  // 行き止まり(3方向が壁)を優先
  const deadEnds: { r: number; c: number }[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (used.has(`${r},${c}`)) continue;
      const cell = grid[r]![c]!;
      const wallCount = (['N', 'S', 'E', 'W'] as const).filter(d => cell.walls[d]).length;
      if (wallCount >= 3) deadEnds.push({ r, c });
    }
  }
  // 行き止まりが無ければ通常セルも候補にする
  const candidates = deadEnds.length ? deadEnds : (() => {
    const all: { r: number; c: number }[] = [];
    for (let r = 1; r < rows; r++) for (let c = 1; c < cols; c++) {
      if (!used.has(`${r},${c}`)) all.push({ r, c });
    }
    return all;
  })();
  if (!candidates.length) return;
  const spot = candidates[Math.floor(Math.random() * candidates.length)];
  if (!spot) return;
  if (usedCells) usedCells.add(`${spot.r},${spot.c}`);
  const wx = (spot.c - (cols - 1) / 2) * cellConst;
  const wz = (spot.r - (rows - 1) / 2) * cellConst;
  spawnTrainerAt(stageNo, floorNo, wx, wz);
}
window.spawnStageTrainers = spawnStageTrainers;

let trainerIdlePhaseSec = 0;
/** トレーナーNPCの毎フレーム更新(視界チェック・「！」・Z話しかけ)。main.ts のループから呼ぶ */
function updateMazeTrainers(dt: number = 0.016): void {
  if (typeof currentMapMode !== 'undefined' && currentMapMode !== 'stage') return;
  // 待機のゆらゆらと話しかけ向き(会話中も進める。位相はdt積算)
  trainerIdlePhaseSec += Math.max(0, dt);
  const t0 = trainerIdlePhaseSec;
  mazeTrainers.forEach((t, trainerIndex) => {
    if (!t.mesh) return;
    // 「！」の濃さ包絡は会話中も進める(発見・勝負開始の判定は即時のまま)
    if (t.marker) updateAlertMarkerFade(t.marker, !!t.marker.userData.alertWantVisible, dt);
    const tud = t.mesh.userData;
    // 村人待機と同じ同系統修正: 同フロア全員が同じ位相で傾かず、
    // 会話終了後に待機傾きへ最大0.06rad跳ばないよう位相差+ブレンド
    if (typeof tud.trainerIdlePhaseOffset !== 'number') {
      const seed = Math.sin(t.mesh.position.x * 12.9898 + t.mesh.position.z * 78.233 + trainerIndex * 37.719 + (t.floorNo || 0) * 17.17) * 43758.5453;
      tud.trainerIdlePhaseOffset = (seed - Math.floor(seed)) * Math.PI * 2;
      tud.trainerTiltBlendFrom = t.mesh.rotation.z;
      tud.trainerTiltBlendElapsed = 0;
    }
    if (tud.dialogueTalkAnim) {
      tud.trainerWasTalking = true;
    } else {
      if (tud.trainerWasTalking) {
        tud.trainerWasTalking = false;
        tud.trainerTiltBlendFrom = t.mesh.rotation.z;
        tud.trainerTiltBlendElapsed = 0;
      }
      const idleTilt = Math.sin(t0 * 1.1 + tud.trainerIdlePhaseOffset) * 0.03;
      if (typeof tud.trainerTiltBlendElapsed === 'number' && tud.trainerTiltBlendElapsed < 0.22) {
        tud.trainerTiltBlendElapsed += Math.min(Math.max(0, dt), 0.05);
        const blendRaw = Math.min(1, tud.trainerTiltBlendElapsed / 0.22);
        const blend = blendRaw * blendRaw * (3 - 2 * blendRaw);
        t.mesh.rotation.z = tud.trainerTiltBlendFrom + (idleTilt - tud.trainerTiltBlendFrom) * blend;
      } else {
        t.mesh.rotation.z = idleTilt;
      }
    }
    // 2026/12/24修正(周I終了後状態): 勝負の会話・戦闘が終わったら
    // 配置時の向きへなめらかに戻す。以前は主人公を向いたまま残り、
    // 勝った相手に話しかけた後もずっとこちらを向いて待機していた。
    // 視界で見つけて勝負待ち(challengeRemainMs)の間は戻さない。
    if (typeof tud.trainerHomeYaw === 'number' && !t.inBattle && !(t.challengeRemainMs > 0)
      && !(typeof window.dialogueOpen !== 'undefined' && window.dialogueOpen)
      && !(typeof window.battleState !== 'undefined' && window.battleState)
      && typeof t.mesh.userData.faceTargetYaw !== 'number') {
      const homeDiff = Math.atan2(
        Math.sin(tud.trainerHomeYaw - t.mesh.rotation.y),
        Math.cos(tud.trainerHomeYaw - t.mesh.rotation.y));
      if (Math.abs(homeDiff) > 0.01) t.mesh.userData.faceTargetYaw = tud.trainerHomeYaw;
    }
    if (typeof t.mesh.userData.faceTargetYaw === 'number') {
      let diff = t.mesh.userData.faceTargetYaw - t.mesh.rotation.y;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      t.mesh.rotation.y += diff * (1 - Math.exp(-8 * Math.max(0, dt)));
      if (Math.abs(diff) < 0.01) delete t.mesh.userData.faceTargetYaw;
    }
  });
  // 停止分岐でも呼ばれるため、会話・メニュー中もキー状態だけは同期する
  // (会話送りの長押しが閉じた瞬間に勝負開始へ化けないように)
  const keys = window.keys || {};
  const keyDown = !!(keys['z'] || keys['enter'] || keys[' ']);
  const justPressed = keyDown && !mazeTrainerInteractKeyWasDown;
  mazeTrainerInteractKeyWasDown = keyDown;
  if (mazeTrainers.length === 0) return;
  if (typeof window.dialogueOpen !== 'undefined' && window.dialogueOpen) return;
  if (typeof window.confirmDialogOpen !== 'undefined' && window.confirmDialogOpen) return;
  if (typeof window.battleState !== 'undefined' && window.battleState) return;
  // メニュー・ステージ選択・釣り確認中は向き補間だけ進め、視界/勝負判定はしない
  if (typeof isFieldMenuOpen === 'function' && isFieldMenuOpen()) return;
  if (typeof stageSelectOpen !== 'undefined' && stageSelectOpen) return;
  if (typeof fishingStartConfirmOpen !== 'undefined' && fishingStartConfirmOpen) return;
  const player = window.player;
  if (!player) return;

  for (const t of mazeTrainers) {
    if (!t.mesh) continue;
    // 戦闘・会話が完全に終わったら、また勝負できる状態に戻す。
    // battleStarted が立っている(戦闘が始まった)場合だけ戻す。
    // ローディング待ちの間は battleStarted がまだ立っていないので、ここでは戻さない。
    if (t.inBattle && t.battleStarted && !window.battleState
      && !(typeof window.dialogueOpen !== 'undefined' && window.dialogueOpen)) {
      t.inBattle = false;
      t.battleStarted = false;
    }
    if (t.inBattle) continue;
    const dx = player.position.x - t.mesh.position.x;
    const dz = player.position.z - t.mesh.position.z;
    const dist = Math.hypot(dx, dz);
    // 予約した自動勝負の残り時間をdt積算で減らす。メニュー・会話・戦闘中は
    // 上のreturnでここへ来ないため、停止中に予約が消費されない
    // (2026/12/16 修正・モーション点検ループ12。視界・勝負条件は不変)
    if (t.challengeRemainMs > 0) {
      t.challengeRemainMs -= Math.max(0, Math.min(dt || 0, 0.1)) * 1000;
      if (t.challengeRemainMs <= 0) {
        t.challengeRemainMs = 0;
        startTrainerChallenge(t);
      }
      continue;
    }
    // 視界に入ったら「！」を出して振り向く(初回だけ。2回目以降は話しかけのみ)
    if (!t.spotted) {
      const dirLen = dist;
      const facing = new THREE.Vector3(Math.sin(t.mesh.rotation.y), 0, Math.cos(t.mesh.rotation.y));
      const toPlayer = dirLen > 0.01
        ? new THREE.Vector3(dx / dirLen, 0, dz / dirLen)
        : new THREE.Vector3(0, 0, 0);
      const inCone = dirLen > 0.01 && facing.dot(toPlayer) >= TRAINER_VISION_ANGLE_COS;
      const losClear = (typeof isLineOfSightClear === 'function')
        ? isLineOfSightClear(t.mesh.position.x, t.mesh.position.z, player.position.x, player.position.z)
        : true;
      if (dirLen <= TRAINER_VISION_RANGE && inCone && losClear) {
        t.spotted = true;
        // プレイヤーの方へなめらかに振り向く(村人と同じfaceTargetYaw方式)
        t.mesh.userData.faceTargetYaw = Math.atan2(dx, dz);
        // ループ31: 「！」は二値出現させず、表示希望だけ立てて濃さを寄せる
        if (t.marker) t.marker.userData.alertWantVisible = true;
        if (typeof SFX !== 'undefined' && SFX.encounterJingle) SFX.encounterJingle();
        t.challengeRemainMs = TRAINER_CHALLENGE_DELAY_MS;
        continue;
      }
    }
    // 近くでZを押したら話しかけて勝負(見つかっていなくてもOK)
    const near = dist < VILLAGER_TRIGGER_DIST;
    if (near && typeof updateVillagerHint === 'function') updateVillagerHint(true);
    if (near && justPressed && performance.now() >= t.cooldownUntil) {
      t.cooldownUntil = performance.now() + 800;
      startTrainerChallenge(t);
      return;
    }
  }
}
window.updateMazeTrainers = updateMazeTrainers;

/** トレーナーの勝負をしかける(会話→戦闘)。視界で見つかったときと、話しかけたときの共通入口 */
function startTrainerChallenge(t: MazeTrainer): void {
  if (!t || t.inBattle) return;
  t.inBattle = true;
  t.challengeRemainMs = 0;
  // ループ31: 勝負開始で「！」が二値消失していた。希望だけ落として薄める
  if (t.marker) t.marker.userData.alertWantVisible = false;
  // プレイヤーの方を向く
  const player = window.player;
  if (player && t.mesh) {
    t.mesh.userData.faceTargetYaw = Math.atan2(player.position.x - t.mesh.position.x, player.position.z - t.mesh.position.z);
    // 主人公もトレーナーの方へなめらかに向いて話す(瞬間反転させない)
    player.userData.faceTargetYaw = Math.atan2(t.mesh.position.x - player.position.x, t.mesh.position.z - player.position.z);
  }
  const beaten = isTrainerBeaten(t.stageNo, t.floorNo);
  let lines = beaten ? t.def.rematch : t.def.challenge;
  // 2026/12/08 追加: 先の敵を連れているときは軽く予告して驚きを伝える(任意の演出)
  if (!beaten && lines && lines.length) {
    const partyTypes = buildTrainerPartyTypes(t.stageNo, t.def.partySize);
    if (partyTypes.some((pt: any) => pt && pt.trainerSurprise)) {
      lines = lines.concat([{ name: t.def.name, text: 'ふふ、見たことないやつも 連れてるんだ。驚くなよ？' }]);
    }
  }
  // 2026/12/08 変更: トレーナーは一度勝ったらもう戦えない (敗北・逃走のときだけ再挑戦できる)。
  // 勝った相手に話しかけたら、戦闘なしで会話だけする。
  const begin = beaten
    ? () => { t.inBattle = false; }
    : () => startTrainerBattle(t);
  if (typeof window.showDialogue === 'function' && lines && lines.length) {
    window.showDialogue(lines, begin);
  } else {
    begin();
  }
}
window.startTrainerChallenge = startTrainerChallenge;

/** トレーナーが出す敵の型を決める。そのステージの敵プールから先頭順に partySize 体。
 * 2026/12/08 変更: 2体以上の編成では最後の1体を「少し先のステージの敵」にして驚かせる。
 * 強さはその場所の敵の平均に寄せて「驚くけど勝てる」範囲に収める。捕獲は従来どおり不可。 */
function buildTrainerPartyTypes(stageNo: number, partySize: number): any[] {
  const types: any[] = (typeof ENEMY_TYPES !== 'undefined') ? ENEMY_TYPES : (window.ENEMY_TYPES || []);
  const poolOf = (n) => (typeof STAGE_MOB_TYPE_IDX !== 'undefined' && STAGE_MOB_TYPE_IDX[n])
    ? STAGE_MOB_TYPE_IDX[n] : [];
  const pool = poolOf(stageNo).length ? poolOf(stageNo) : [0, 2, 3, 4, 5];
  const picked: any[] = [];
  for (let i = 0; i < partySize; i++) {
    const idx = pool[i % pool.length];
    const base = types[idx];
    if (!base) continue;
    // トレーナーのモンスターは捕獲できない(ポケモンと同じ決まり)。型をコピーして付ける。
    picked.push(Object.assign({}, base, { uncatchable: true }));
  }
  // 驚かせ役: 2ステージ先(なければ1つ先→3つ先)のプールから、その場所にいない敵を1体
  if (partySize >= 2 && picked.length >= 2) {
    const aheadPool = [stageNo + 2, stageNo + 1, stageNo + 3]
      .map(poolOf)
      .find(p => p.some(idx => !pool.includes(idx) && types[idx] && !types[idx].isBoss)) || [];
    const surpriseIdx = aheadPool.find(idx => !pool.includes(idx) && types[idx] && !types[idx].isBoss);
    if (surpriseIdx !== undefined && types[surpriseIdx]) {
      const localTypes = pool.map(idx => types[idx]).filter(Boolean);
      const avgHp = localTypes.reduce((a, t) => a + (t.baseHp || 0), 0) / Math.max(1, localTypes.length);
      const avgAtk = localTypes.reduce((a, t) => a + (t.atk || 0), 0) / Math.max(1, localTypes.length);
      const surprise = Object.assign({}, types[surpriseIdx], {
        uncatchable: true,
        trainerSurprise: true,
        baseHp: Math.max(1, Math.round(avgHp * 1.1)),
        atk: Math.max(1, Math.round(avgAtk * 1.05)),
      });
      picked[picked.length - 1] = surprise;
    }
  }
  return picked;
}

/** トレーナー戦を始める(仲良し2人組の勝負と同じ作り: 会話のあと actuallyStartBattle) */
function startTrainerBattle(t: MazeTrainer): void {
  const partyTypes = buildTrainerPartyTypes(t.stageNo, t.def.partySize);
  if (!partyTypes.length) {
    t.inBattle = false;
    if (typeof window.showToast === 'function') window.showToast('勝負の相手が 見つからなかったよ');
    return;
  }
  const firstType = partyTypes[0];
  const hp = (typeof window.scaleEnemyHp === 'function') ? window.scaleEnemyHp(firstType.baseHp, t.stageNo) : firstType.baseHp;
  const seed: any = {
    type: firstType, hp, maxHp: hp, alive: true, isBoss: false, mesh: null,
    eventGroupSize: 1,
    trainerParty: partyTypes,
    isTrainerBattle: true,
    trainerKey: t.key,
    trainerName: t.def.name,
    // 2026/12/07 追加: 開始演出のアイコン撮影に使う見た目(性別・服の色)
    trainerGender: t.def.gender,
    trainerPalette: t.def.palette,
    trainerWinLines: t.def.win,
    atkDebuffMult: 1, atkDebuffTurns: 0, bound: false,
  };
  const begin = () => {
    t.battleStarted = true;
    if (typeof actuallyStartBattle === 'function') actuallyStartBattle(seed);
  };
  if (typeof window.beginBattleWithLoading === 'function') window.beginBattleWithLoading(begin);
  else begin();
}
window.startTrainerBattle = startTrainerBattle;

/**
 * 階段ゲートの段差 (2026/12/08 追加): 階段の上にいる間、プレイヤーの高さを
 * 段に合わせて上げる。段に沈み込んだまま歩く見た目を直す。
 */
/**
 * 橋の床面高さ(2026/12/15 追加・夜間点検): 橋の板の天面に足が乗るよう、
 * 各ステージの橋判定(ステージ1・4・5)を共通地面高さへ取り込む。
 * 主人公(updateStairsStepUp)と追従仲間(party.ts)が同じ判定を使う。
 */
function bridgeHeightAt(x: number, z: number): number {
  if (typeof window === 'undefined') return 0;
  let h = 0;
  const fns = ['stage1BridgeHeightAt', 'stage4BridgeHeightAt', 'stage5BridgeHeightAt'];
  for (const name of fns) {
    const fn = (window as any)[name];
    if (typeof fn === 'function') h = Math.max(h, fn(x, z) || 0);
  }
  return h;
}
(window as any).bridgeHeightAt = bridgeHeightAt;

/** 通常の階段ゲート(bossGate)だけの段の高さ。上段判定はこちらだけを見る */
function bossStairsHeightAt(x: number, z: number): number {
  if (!bossGate || bossGate.kind !== 'stairs' || bossGate.x === null || bossGate.z === null) return 0;
  const lx = x - bossGate.x;
  const lz = z - bossGate.z;
  if (Math.abs(lx) >= 1.15 || lz >= 1.05 || lz <= -1.45) return 0;
  if (lz <= -1.0) return 2.5;
  const stepIdx = Math.min(4, Math.max(0, Math.floor((1.0 - lz) / 0.4 + 1e-9)));
  return 0.5 * (stepIdx + 1);
}

/** 階段ゲートの上にいる場所の高さ。階段の外は橋の床面高さ(無ければ0)。仲間の追従でも使う
 * (2026/12/09 追加: 仲間だけ高さ0のままで段に埋まって見えた実機報告への対処)。 */
function stairsHeightAt(x: number, z: number): number {
  const platformY = typeof (window as any).stage15PlatformHeightAt === 'function'
    ? (window as any).stage15PlatformHeightAt(x, z) : 0;
  const stairH = bossStairsHeightAt(x, z);
  // 橋の床面(最大でも約0.41)とステージ15干し足場も地面として扱う。
  // 階段の上段判定(2.0以上)には影響しない(2026/12/16 競合解消: 両側を統合)。
  const bridgeH = (typeof bridgeHeightAt === 'function') ? bridgeHeightAt(x, z) : 0;
  // 2026/12/16 追加(モーション点検ループ12): 無限の島の帰還門(回転した
  // 階段)とステージ6ベルト上面も共通接地へ統合する(判定・速度は不変)。
  const returnGateH = typeof (window as any).infiniteReturnGateHeightAt === 'function'
    ? (window as any).infiniteReturnGateHeightAt(x, z) : 0;
  const beltH = typeof (window as any).stage6BeltHeightAt === 'function'
    ? (window as any).stage6BeltHeightAt(x, z) : 0;
  // 2026/12/16 追加(モーション点検ループ13): 102ベルト上面とゼリー/氷床
  // 上面も共通接地へ統合する(足が0.08〜0.1沈んでいた。判定・速度は不変)。
  const belt102H = typeof (window as any).warehouse102BeltHeightAt === 'function'
    ? (window as any).warehouse102BeltHeightAt(x, z) : 0;
  const jellyH = (typeof jellyFloorHeightAt === 'function') ? jellyFloorHeightAt(x, z) : 0;
  return Math.max(stairH, bridgeH, platformY, returnGateH, beltH, belt102H, jellyH);
}
(window as any).stairsHeightAt = stairsHeightAt;

/**
 * 階段ゲートの確認ダイアログを出す「上段」の判定 (2026/12/10 修正)。
 * 以前はゲート中心からの座標の閾値(北へ0.6以上)で判定していたが、丸い村
 * (ステージ5・13)では外周の壁ブロックが近く、閾値を満たす場所自体が
 * 存在せずダイアログが永遠に出なかった(ステージ5から進めない実機報告)。
 * 座標の閾値ではなく、階段の上段(高さ2.0以上=4段目以降)に立っている
 * ことで判定し、村や迷宮の幾何がずれても詰まないようにする。
 * 階段の下(高さ0)や下段では出ない従来の意図はそのまま保つ。
 */
const STAIRS_GATE_TOP_HEIGHT = 2.0;
function stairsGateAtTop(x: number, z: number): boolean {
  // 共通接地には帰還門・ベルト等も含まれるため、上段判定は通常の
  // 階段ゲートの段だけを見る(帰還門の上で下り階段の確認が出ないように)
  return bossStairsHeightAt(x, z) >= STAIRS_GATE_TOP_HEIGHT;
}
(window as any).stairsGateAtTop = stairsGateAtTop;

/**
 * 2026/12/16 修正(モーション点検ループ21): 従来の min(1, dt*10) は
 * 低FPSで係数が1に張り付いて吸着し、収束の速さがフレームレートで
 * 変わっていた。60fps時の係数(10/60)に一致する指数係数へ替える。
 * 目標高さ・判定・移動速度は不変。
 */
function fieldFrameRateLerpK(dt: number): number {
  const step = Math.max(0, dt || 0);
  return 1 - Math.exp(-10.9396 * step);
}
if (typeof window !== 'undefined') (window as any).fieldFrameRateLerpK = fieldFrameRateLerpK;

function updateStairsStepUp(dt: number): void {
  const player = (window as any).player;
  if (!player) return;
  if (typeof pitfallFallState !== 'undefined' && pitfallFallState) return; // 落下中は落下アニメ優先
  // 2026/12/15 修正(夜間点検): 跳ね・飛行・落下で高さを決めている間は補正しない。
  if (typeof puddingBounce !== 'undefined' && puddingBounce) return;
  if (typeof stage7PopcornFlight !== 'undefined' && stage7PopcornFlight) return;
  if (typeof stage3RipeFall !== 'undefined' && stage3RipeFall) return;
  if ((window as any).surprisePitfallFalling) return; // 隠し落とし穴・熟れた床・ステージ12落とし穴
  // 2026/12/16 修正(トロッコ視点かくかく再指摘): 乗車中は座席の高さ
  // (トロッコ側が毎フレーム決める)を地面へ引き戻さない。引き戻すと
  // フレーム間隔のばらつきで主人公と注視点の高さが細かく跳ねていた。
  if ((window as any).stage16TrolleyRiding) return;
  const targetY = stairsHeightAt(player.position.x, player.position.z);
  // わなノックバック中は接地高さ+跳ねへ直接合わせる (補間だと跳ねが潰れる)
  if (trapKnockback) {
    player.position.y = targetY + trapKnockbackHopHeight();
    return;
  }
  const k = fieldFrameRateLerpK(dt || 0.016);
  player.position.y += (targetY - player.position.y) * k;
  if (Math.abs(player.position.y - targetY) < 0.01) player.position.y = targetY;
}
(window as any).updateStairsStepUp = updateStairsStepUp;

function buildEnemyAlertMarker(isBoss: boolean = false, glyph: string = '!', colorHex?: number): any {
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
    ctx.fillText(glyph, 64, 65);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  const marker = new THREE.Sprite(new THREE.SpriteMaterial({
    map: texture,
    color: (typeof colorHex === 'number') ? colorHex : (isBoss ? 0xff5050 : 0xff2020),
    transparent: true,
    depthTest: false,
  }));
  marker.scale.set(isBoss ? 1.25 : 0.9, isBoss ? 1.25 : 0.9, 1);
  marker.position.y = isBoss ? 2.8 : 2.15;
  marker.visible = false;
  return marker;
}

/**
 * 「！」マーカーの出し入れ包絡 (2026/12/16 修正・モーション点検ループ31)。
 * 追跡開始/終了・視線の出入り・トレーナー発見で visible が二値切替し、
 * 赤い「！」が瞬時に現れて瞬時に消えていた。表示したいかどうか
 * (追跡・視線・発見の判定)は従来どおり即時で、濃さだけ約0.18秒で
 * 寄せる。常時表示のボス等のマーカーはこの関数を通らないため不変。
 * 初回は現在の visible から始める(最初から出ている衛兵は跳ばない)。
 */
const ALERT_MARKER_FADE_SEC = 0.18;
function updateAlertMarkerFade(marker: any, wantVisible: boolean, dt: number): void {
  if (!marker) return;
  if (typeof marker.userData.alertFade01 !== 'number') {
    marker.userData.alertFade01 = marker.visible ? 1 : 0;
  }
  const target = wantVisible ? 1 : 0;
  const step = Math.max(0, Math.min(dt || 0, 0.1)) / ALERT_MARKER_FADE_SEC;
  const cur = marker.userData.alertFade01;
  marker.userData.alertFade01 = target > cur
    ? Math.min(target, cur + step) : Math.max(target, cur - step);
  const fade = marker.userData.alertFade01;
  // loop54: 本体側の出現フェード(ステージ11亡霊)と濃さを掛け合わせる。
  // 以前は毎フレームここで濃さ1へ上書きされ、本体が透明でも「！」だけ
  // 全濃度で二値出現していた。倍率未設定の通常マーカーは従来どおり。
  const mul = typeof marker.userData.alertFadeMul01 === 'number'
    ? Math.max(0, Math.min(1, marker.userData.alertFadeMul01)) : 1;
  marker.visible = fade > 0.01 && mul > 0.01;
  if (marker.material) marker.material.opacity = fade * fade * (3 - 2 * fade) * mul;
}
if (typeof window !== 'undefined') (window as any).updateAlertMarkerFade = updateAlertMarkerFade;

/**
 * 2026/12/09 追加: フィールドのボス級モデルを目標身長へ正規化する。
 * モデル実寸(Box3)から倍率を決め、横幅は maxSpan で止める。
 * userData.baseScale にも同じ倍率を入れるのが要点: 毎フレームの
 * updateCharacterPresentation(models-common.ts)は baseScale を基準に
 * スケールを戻すため、入れないと付けた倍率が次のフレームで消える
 * (従来は巨大ボスのおにぎりロードだけが入れていて、通常ボスの
 * 正規化は実効していなかった)。
 * 戻り値: scale(付けた倍率)・height(正規化後の実効身長)・topY(素モデルの頭のy)。
 */
function normalizeFieldBossMesh(mesh: any, targetHeight: number, maxSpan: number): { scale: number; height: number; topY: number } {
  // 2026/12/24 修正: 接地影(本体幅の約1.15倍)・光輪・輪郭を含めて測ると
  // measuredSize の無いボスが約13%小さく潰れていた。本体だけの箱で測る
  // (目標寸法は不変)。
  const bounds = (typeof equipmentBodyLocalBox === 'function')
    ? equipmentBodyLocalBox(mesh)
    : new THREE.Box3().setFromObject(mesh);
  // 2026/12/19 サイズ感点検: 素材ボスは待機中の実測寸法(measuredSize)を優先する。
  // bind pose 箱基準だとジンジャーブレッド将軍がフィールド高さ1.14(主人公1.22より小さい)、
  // わたあめおばけ/パンプキンナイトが4.6/4.25と目標3.6を大きく超えていた。
  const measured = mesh.userData && mesh.userData.measuredSize;
  const rawHeight = measured ? measured.height : bounds.max.y - bounds.min.y;
  const rawSpan = measured ? Math.max(measured.width, measured.depth)
    : Math.max(bounds.max.x - bounds.min.x, bounds.max.z - bounds.min.z);
  const scale = Number.isFinite(rawHeight) && rawHeight > 0.1
    ? Math.min(targetHeight / rawHeight, rawSpan > 0.1 ? maxSpan / rawSpan : 999)
    : 2.0;
  mesh.scale.setScalar(scale);
  mesh.userData.baseScale = scale;
  return { scale, height: rawHeight * scale, topY: measured ? measured.bottom + measured.height : bounds.max.y };
}

/**
 * 2026/12/19 サイズ感点検: 横に広い素材ボスのフィールド幅上限。
 * 通常上限3.9だとクラーケン大王(触手)・まるパンファイター(グローブ)・
 * パンプキンナイト(角+剣)が高さ2.2前後に潰れるため、ボス部屋の広さの中で広げる。
 */
const LIBRARY_BOSS_FIELD_SPAN: Record<string, number> = {
  // 2026/12/20 厳し目再評価: クラーケンは会話・フィールドで小さく見えた
  // (幅上限5.0だと実効高さ約2.97で他ボスの約3.6より低い)。5.6へ広げて
  // 実効高さ約3.33にそろえる(数値・判定・報酬・セーブ形式は不変)。
  'クラーケン大王': 5.6, 'まるパンファイター': 4.8, 'パンプキンナイト': 4.8,
  'カニロード': 5.2, '真紅のカニロード': 5.2, // 2026/12/21 Animated Crab(横に広い)
};

/**
 * 2026/12/09 追加: 「！」マーカーをボスの頭の上に置き直す。
 * マーカーは拡大したメッシュの子なので、ローカル座標のままでは
 * 頭から離れすぎたり大きくなりすぎたりする。頭(topY)の少し上
 * (ワールドで0.55)に置き、見た目の大きさは worldSize にそろえる。
 */
function placeFieldBossMarker(marker: any, topY: number, scale: number, worldSize: number): void {
  if (!marker || !(scale > 0)) return;
  marker.position.y = topY + 0.55 / scale;
  const local = worldSize / scale;
  marker.scale.set(local, local, 1);
}

function applyColorVariantToMesh(mesh: any, colorHex: number = 0xffcf4d, emissiveHex: number = 0xff8a3d, intensity: number = 0.28, respectLibraryAsIs: boolean = false): void {
  // 2026/12/21 ユーザー実機指摘: 怒りのジンジャーブレッド将軍が真っピンク単色。
  // ライブラリ素材は素材そのままがユーザー決定のため、EX色違い(respectLibraryAsIs)
  // ではテクスチャ素材へ色寄せ・発光上書きをしない。未解放シルエット
  // (intensity 0.95、正体を隠す)と鮮度・第2形態の状態表示は従来どおり。
  if (respectLibraryAsIs && intensity <= 0.7) {
    const ud = mesh && mesh.userData;
    // 2026/12/23 最終点検: 判定を isLibraryModel へ一元化(ゴーレム・
    // ポセイドン・龍が将来EXに入っても単色化しない)。
    if (typeof (window as any).isLibraryModel === 'function'
      ? (window as any).isLibraryModel(mesh)
      : (ud && (ud.isFoodMonster || ud.isFoodGlb || ud.isMintMonster))) return;
  }
  const tint = new THREE.Color(colorHex);
  const emissive = new THREE.Color(emissiveHex);
  mesh.traverse((child: any) => {
    if (!child.isMesh || !child.material) return;
    // 2026/10/23 追加: 強い色づけ(EXボス)のときは、輪郭線(黒い縁取り)まで染めない。染めると縁取りが消えて輪郭がぼやける
    if (intensity > 0.4 && child.userData?.characterOutline && intensity < 0.9) return;
    // loop21: 接地影・足元輪は色変えで染めない
    if (child.userData?.isGroundShadow || child.userData?.isFootAuraRing || child.name === 'character-contact-shadow') return;
    const mats = Array.isArray(child.material) ? child.material : [child.material];
    mats.forEach((mat: any) => {
      // 2026/12/16 委任判断: ボスの金色の目・ダークモンブランのピンクの目は
      // EX/第2形態の色変えで赤へ寄せない。未解放シルエット(intensity 0.95)は
      // 正体を隠すため従来どおり真っ黒にする。
      if (intensity <= 0.7 && mat.userData?.preserveBossEyeColor) return;
      if (mat.color) mat.color.lerp(tint, intensity);
      if (mat.emissive) {
        mat.emissive.copy(emissive);
        mat.emissiveIntensity = Math.max(mat.emissiveIntensity || 0.15, 0.35);
        // 2026/12/14 夜間点検: 被弾フラッシュの復帰色も新しい発光色へ追随させる。
        // 追随しないと第2形態で被弾後に第1形態の発光色へ戻っていた。
        if (!mat.userData) mat.userData = {};
        mat.userData._origEmissiveHex = emissiveHex;
      }
      if (mat.opacity !== undefined) mat.opacity = Math.min(1, (mat.opacity || 1) + 0.02);
    });
  });
}
// 戦闘側(battle-scene/battle-effects)が window 経由で呼ぶため公開する。
// 未公開だったため戦闘用モデルのEX色違い・鮮度・第2形態の再着色が効いていなかった。
if (typeof window !== 'undefined') (window as any).applyColorVariantToMesh = applyColorVariantToMesh;

/**
 * 光らせず、スーパーの値引きシールらしさだけでレア個体を知らせる。
 * 2026/12/03 描き直し(値引きシール見直し): 赤い角丸の長方形から、送られた画像のような
 * 「赤い丸＋黄色いギザギザ(星形の爆発型)＋大きな赤文字」のデザインに変更。
 * tier '30' は3割引き(赤)、'50' は半額(青)で色と文字で見分ける。画像そのものは使わずCanvasで描く。
 */
function addDiscountStickerToMesh(mesh: any, tier: '30' | '50' = '30'): void {
  if (!mesh || typeof document === 'undefined') return;
  const isHalf = tier === '50';
  // 3割引き: 赤い丸・赤文字、半額: 青い丸・青文字。ギザギザは両方とも黄色。
  const circleColor = isHalf ? '#1d4ed8' : '#e73632';
  const canvas = document.createElement('canvas');
  canvas.width = 200; canvas.height = 200;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.save();
  ctx.translate(100, 100);
  ctx.rotate(-0.08);
  // 外側の丸
  ctx.fillStyle = circleColor;
  ctx.beginPath();
  ctx.arc(0, 0, 96, 0, Math.PI * 2);
  ctx.fill();
  // 黄色いギザギザ(星形の爆発型。14のトゲ)
  ctx.fillStyle = '#ffe14d';
  ctx.beginPath();
  const spikes = 14;
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? 84 : 62;
    const a = (Math.PI * i) / spikes - Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r + 2;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  // 文字(丸と同じ色)
  ctx.fillStyle = circleColor;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '900 15px sans-serif';
  ctx.fillText('表示価格より', 0, -44);
  ctx.font = isHalf ? '900 56px sans-serif' : '900 44px sans-serif';
  ctx.fillText(isHalf ? '半額' : '3割引き', 0, 2);
  ctx.font = '900 17px sans-serif';
  ctx.fillText(isHalf ? 'EXP 5000％' : 'EXP 3000％', 0, 44);
  ctx.restore();
  const sticker = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthTest: false }));
  sticker.name = 'discount-sticker';
  sticker.scale.set(0.95, 0.95, 1);
  sticker.position.set(0, 1.05, 0.58);
  mesh.add(sticker);
  mesh.userData.discountSticker = sticker;
  mesh.userData.discountTier = tier;
}

interface SpawnEnemyOptions {
  standGuard?: boolean;
  displayName?: string;
  eventGroupSize?: number;
  eventStoryKey?: string;
  // 2026/12/07 追加(ステージ2もち兵隊): 衛兵ボス級でも逃走できるイベント敵。
  // 逃走の可否だけを変え、ボス級の扱い(捕獲補正・演出)はそのままにする。
  fleeableEvent?: boolean;
  // 2026/12/07 追加(ステージ2もち兵隊): プレイヤーへ突進するイベント敵。
  // 突進の開始は配置側が chargeToPlayer を立てて合図する(main.ts の敵AIが動かす)。
  chargeEvent?: boolean;
}

/**
 * 2026/12/03 追加(dg): フィールドのモデルにも手足の方針を適用する。
 * これまでは戦闘シーンでしか ensureModelArmNodes を呼んでおらず、フィールドでは
 * モデルが手足なしのままだった(戦闘とフィールドで見た目が違う)。戦闘と同じ方針で
 * 腕・足を付ける。いくら・うに大王・ドーナツリング・はなみ団子・分身・するめんは
 * 方針 'none' なので何も付かない。モデル内蔵の手足(大福おばけの腕など)は
 * userData に登録済みなので重ねて付かない。battle-scene.ts が読み込まれていなくても
 * 動くよう、window 経由で呼ぶ。
 */
function applyFieldLimbPolicy(mesh: any, name: string): void {
  if (!mesh) return;
  try {
    const fn = (window as any).ensureModelArmNodes;
    if (typeof fn === 'function') fn(mesh, { name });
  } catch (e) { /* noop */ }
}

/** 天気・時間帯による敵の置き換え(2026/12/03 追加 dk)。
 *  雨の日は水属性の敵、夜は闇属性の敵が出やすくなる(置き換え率30%)。
 *  対象はそのステージのプール内の敵だけ(後半の敵が序盤に出ないよう、
 *  プール外の敵は使わない)。ボス・守りボスは spawnEnemy を通らないため対象外。 */
function weatherSubstituteEnemyPool(pool: number[]): number[] {
  if (!pool || pool.length === 0) return pool;
  const weather = (typeof getTodayWeather === 'function') ? getTodayWeather() : 'sunny';
  const slot = (typeof getGameTimeSlot === 'function') ? getGameTimeSlot() : 'day';
  const wantElement = weather === 'rainy' ? 'water' : (slot === 'evening' ? 'dark' : null);
  if (!wantElement) return pool;
  const enemyTypes = (typeof window !== 'undefined' && window.ENEMY_TYPES) ? window.ENEMY_TYPES : [];
  const matches = pool.filter(idx => enemyTypes[idx] && enemyTypes[idx].element === wantElement);
  if (matches.length === 0) return pool;
  if (Math.random() >= 0.3) return pool;
  const pick = matches[(Math.random() * matches.length) | 0];
  return (pick === undefined) ? pool : [pick];
}
window.weatherSubstituteEnemyPool = weatherSubstituteEnemyPool;

function spawnEnemy(x: number, z: number, allowedIndices: number[] = [0, 1, 2, 3, 4], opts: SpawnEnemyOptions = {}): any {
  // 2026/12/03 追加(dk): 天気・時間帯による置き換え(守りボスは対象外)。
  // typeof ガード付き(テストで spawnEnemy だけ抜き出して動かす場合もあるため)。
  const spawnPool = opts.standGuard ? allowedIndices
    : ((typeof weatherSubstituteEnemyPool === 'function') ? weatherSubstituteEnemyPool(allowedIndices) : allowedIndices);
  const randIdx = spawnPool[Math.floor(Math.random() * spawnPool.length)];
  if (randIdx === undefined) return null;
  const enemyTypes = window.ENEMY_TYPES || [];
  const baseType  = enemyTypes[randIdx];
  if (!baseType) return null;
  const type = opts.displayName ? { ...baseType, name: opts.displayName } : baseType;
  const mesh  = type.build();
  const guardAccent = typeof window.getCharacterAccentColor === 'function' ? window.getCharacterAccentColor(type.element, 0xffbd5b) : 0xffbd5b;
  if (typeof window.enhanceCharacterModel === 'function') window.enhanceCharacterModel(mesh, opts.standGuard
    ? { outlineColor: 0x2d2030, accentColor: guardAccent, accentIntensity: 0.48 }
    : { outlineColor: 0x2d2030 });
  // 2026/12/03 追加(dg): フィールドでも戦闘と同じ手足の方針を適用する。
  // 表示名(もち兵隊など)で判定すると丸い種に手足が付くため、元の種名で判定する
  applyFieldLimbPolicy(mesh, baseType.name);
  const standGuard = !!opts.standGuard;
  // 2026/12/09 変更: 守りボス(衛兵隊長など)はボス級の大きさへ正規化する。
  // 通常の敵は今まで通り 1.3 のまま(大きさは変えない)。
  let guardLabelHeight: number | undefined;
  let guardMarkerPlace: { topY: number; scale: number } | null = null;
  if (standGuard) {
    const guardTargetHeight = typeof window.FIELD_GUARD_TARGET_HEIGHT === 'number' ? window.FIELD_GUARD_TARGET_HEIGHT : 3.1;
    const guardMaxSpan = typeof window.FIELD_GUARD_MAX_SPAN === 'number' ? window.FIELD_GUARD_MAX_SPAN : 3.5;
    const normalized = normalizeFieldBossMesh(mesh, guardTargetHeight, guardMaxSpan);
    guardLabelHeight = normalized.height + 0.5;
    guardMarkerPlace = { topY: normalized.topY, scale: normalized.scale };
  } else {
    mesh.scale.set(1.3, 1.3, 1.3);
  }
  mesh.position.set(x, 0, z);
  if (window.scene) window.scene.add(mesh);

  const marker = buildEnemyAlertMarker(standGuard);
  mesh.add(marker);
  mesh.userData.chaseMarker = marker;
  if (standGuard) {
    marker.visible = true;
    marker.material.color.setHex(0xff2020);
    if (guardMarkerPlace) placeFieldBossMarker(marker, guardMarkerPlace.topY, guardMarkerPlace.scale, 2.0);
  }

  // 2026/12/03 変更(値引きシール見直し): 半額シールも追加。半額は2%で3割引きは8%(変わらず)。
  // どちらもボスにはつけない。3割引きより半額のほうがレア。
  const stickerChance = typeof window.DISCOUNT_STICKER_CHANCE === 'number' ? window.DISCOUNT_STICKER_CHANCE : 0.08;
  const halfPriceChance = typeof window.HALF_PRICE_STICKER_CHANCE === 'number' ? window.HALF_PRICE_STICKER_CHANCE : 0.02;
  let discountTier: '30' | '50' | null = null;
  if (!standGuard) {
    const stickerRoll = Math.random();
    if (stickerRoll < halfPriceChance) discountTier = '50';
    else if (stickerRoll < halfPriceChance + stickerChance) discountTier = '30';
  }
  const isDiscountSticker = discountTier !== null;
  if (isDiscountSticker) addDiscountStickerToMesh(mesh, discountTier as '30' | '50');

  const chaseSpeedMult = Math.max(0.58, Math.min(1.55,
    (1.5 - type.baseHp / 150) * (0.78 + Math.random() * 0.45)));
  // 2026/12/03 変更(値引きシール見直し): 値引きシールの敵は全部逃げる(以前は55%だけ)。
  // 逃げ速度は今のまま(追跡速度×1.05〜1.5)で、プレイヤーが追いつける範囲にする。
  const fleeWhenSpotted = isDiscountSticker;
  const fleeSpeedMult = fleeWhenSpotted ? 1.05 + Math.random() * 0.45 : 1;

  // 2026/12/02(タスクC): 雑魚のHPは ENEMY_HP_MULT(1.3倍)でまとめて調整する。ボスは
  // spawnBoss 側で BOSS_HP_MULT をかけた baseHp を持つので、ここは通らない。
  const fieldHp = (typeof window.scaleEnemyHp === 'function') ? window.scaleEnemyHp(type.baseHp, (typeof currentStageNo === 'number' ? currentStageNo : null)) : type.baseHp;
  const spawnedEnemy: any = {
    mesh, type,
    // 素材到着後にフィールド姿を作り直すための控え(表示名で手足方針を誤らない)
    baseTypeName: baseType.name,
    assetEnhanceOpts: standGuard
      ? { outlineColor: 0x2d2030, accentColor: guardAccent, accentIntensity: 0.48 }
      : { outlineColor: 0x2d2030 },
    assetNormalize: standGuard ? {
      height: typeof window.FIELD_GUARD_TARGET_HEIGHT === 'number' ? window.FIELD_GUARD_TARGET_HEIGHT : 3.1,
      span: typeof window.FIELD_GUARD_MAX_SPAN === 'number' ? window.FIELD_GUARD_MAX_SPAN : 3.5,
      markerScale: 2.0,
    } : null,
    hp: fieldHp, maxHp: fieldHp,
    alive: true,
    isGuardBoss: standGuard,
    wasChasing: false,
    visionRange: 8.5,
    visionAngle: Math.cos(Math.PI * 0.34),
    wanderTarget: new THREE.Vector3(x, 0, z),
    wanderTimer: 0,
    // 2026/12/09 追加(敵の離れすぎ対策): 配置位置をホームとして記録する
    homeX: x,
    homeZ: z,
    isDiscountSticker,
    discountTier: discountTier ?? undefined,
    fleeWhenSpotted,
    fleeSpeedMult,
    eventGroupSize: opts.eventGroupSize,
    eventStoryKey: opts.eventStoryKey,
    // 2026/12/07 追加(ステージ2もち兵隊): 逃走できるイベント敵と突進イベントの印。
    fleeableEvent: !!opts.fleeableEvent,
    chargeEvent: !!opts.chargeEvent,
    chargeToPlayer: false,
    chargeStartedAt: 0,
    chaseSpeedMult,
    // 2026/12/09 追加: 「！」マーカーの表示希望(最終表示は視線判定で決める)
    alertMarkerOn: standGuard,
    displayLevel: rollDisplayLevelForStage(currentStageNo, standGuard),
    // 2026/12/09 追加: Lv表示を頭の上に出すための高さ(守りボスだけ。main.ts が読む)
    labelHeight: guardLabelHeight,
  };
  enemies.push(spawnedEnemy);
  return spawnedEnemy;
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

/**
 * 2026/12/16 修正(実機指摘「この卵と島の卵が違う」横展開): 素材読み込み前に
 * 出現したフィールド敵・ボスは、素材が届いた後も手組み姿のまま歩き続け、
 * 戦闘・カードの素材姿と食い違っていた。素材到着で姿だけ作り直す。
 * 位置・向き・大きさ・「！」マーカー・値引きシール・Lv表示高さは引き継ぎ、
 * 数値・判定・追跡状態は変えない。戦闘中は呼ばれない(敵AIは探索中のみ)。
 */
function refreshFieldEnemyAssetModel(e: any): void {
  if (!e || !e.mesh || !e.type || typeof e.type.build !== 'function') return;
  if (typeof (window as any).assetFallbackNowReady !== 'function') return;
  if (!(window as any).assetFallbackNowReady(e.mesh)) return;
  const old = e.mesh;
  const mesh = e.type.build();
  if (typeof window.enhanceCharacterModel === 'function') {
    window.enhanceCharacterModel(mesh, e.assetEnhanceOpts || { outlineColor: 0x2d2030 });
  }
  applyFieldLimbPolicy(mesh, e.baseTypeName || e.type.name);
  let markerPlace: { topY: number; scale: number } | null = null;
  if (e.assetNormalize) {
    const normalized = normalizeFieldBossMesh(mesh, e.assetNormalize.height, e.assetNormalize.span);
    e.labelHeight = normalized.height + 0.5;
    markerPlace = { topY: normalized.topY, scale: normalized.scale };
  } else {
    mesh.scale.copy(old.scale);
  }
  mesh.position.copy(old.position);
  mesh.rotation.copy(old.rotation);
  const marker = old.userData && old.userData.chaseMarker;
  if (marker) {
    old.remove(marker);
    mesh.add(marker);
    mesh.userData.chaseMarker = marker;
    if (markerPlace) placeFieldBossMarker(marker, markerPlace.topY, markerPlace.scale, e.assetNormalize.markerScale);
  }
  if (e.isDiscountSticker && e.discountTier) addDiscountStickerToMesh(mesh, e.discountTier);
  if (window.scene) {
    window.scene.remove(old);
    window.scene.add(mesh);
  }
  if (typeof disposeStageGeometry === 'function') disposeStageGeometry(old);
  e.mesh = mesh;
}
(window as any).refreshFieldEnemyAssetModel = refreshFieldEnemyAssetModel;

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
  // 2026/12/03 追加(dg): フィールドでも戦闘と同じ手足の方針を適用する。
  // タケオはトレーナーモデルで手足を内蔵しているので、実質なにも付かない。
  applyFieldLimbPolicy(mesh, 'タケオ');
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

/**
 * 2026/12/15 追加(ボスのフィールド会話): ステージ番号から、そのステージの
 * ボスの敵タイプ番号を引く。ステージ11のおにぎりロードだけは
 * STAGE_BOSS_TYPE_IDX に載っていない専用管理(idx40)なので名前で引く。
 * 見つからなければ null(会話演出は出さず、従来どおり会話だけ流す)。
 */
function bossDialogueTypeIdxForStage(stageNo: number): number | null {
  // 2026/12/24 修正(リリース前チェック): ステージ17のフィールド配置は仮の姿
  // 寄生虫ビブリオ(idx68)だが、STAGE_BOSS_TYPE_IDX[17] は最終形態のこりび菌王
  // (idx54)のため、向かい合う会話の相手が見つからず出ていなかった。
  if (stageNo === 17) return 68;
  const map = (typeof window !== 'undefined' && window.STAGE_BOSS_TYPE_IDX) ? window.STAGE_BOSS_TYPE_IDX : null;
  if (map && typeof map[stageNo] === 'number') return map[stageNo];
  if (stageNo === 11 && typeof window !== 'undefined' && Array.isArray(window.ENEMY_TYPES)) {
    const idx = window.ENEMY_TYPES.findIndex((t: any) => t && t.name === 'バーガーファイター');
    return idx >= 0 ? idx : null;
  }
  return null;
}
if (typeof window !== 'undefined') (window as any).bossDialogueTypeIdxForStage = bossDialogueTypeIdxForStage;

/**
 * 2026/12/15 追加(ボスのフィールド会話): 門の前で主人公と向かい合って話す
 * ための、戦闘にはならないボス本体の演出モデルを作る。
 * 見た目は spawnBoss() のフィールド配置と同じ作法(輪郭・手足方針・
 * 目標身長への正規化)にそろえ、大きさも戦闘突入時と落差が出ないようにする。
 * 敵リスト(enemies)には入れないので、接触・追跡・エンカウントは起きない。
 * 素材は呼び出し側(main.ts の会話演出)が片付ける。
 */
function buildBossDialoguePreviewMesh(stageNo: number): { mesh: any; name: string; height: number; span: number } | null {
  const idx = bossDialogueTypeIdxForStage(stageNo);
  if (idx === null) return null;
  const enemyTypes = (typeof window !== 'undefined' && window.ENEMY_TYPES) || [];
  const baseType = enemyTypes[idx];
  if (!baseType || typeof baseType.build !== 'function') return null;
  let mesh: any = null;
  try {
    mesh = baseType.build();
    const bossAccent = typeof window.getCharacterAccentColor === 'function' ? window.getCharacterAccentColor(baseType.element, 0xff617a) : 0xff617a;
    if (typeof window.enhanceCharacterModel === 'function') window.enhanceCharacterModel(mesh, { outlineColor: 0x2d2030, outlineScale: 1.02, accentColor: bossAccent, accentIntensity: 0.68 });
    applyFieldLimbPolicy(mesh, baseType.name);
    // 大きさは spawnBoss() と同じ決まり(おにぎりロード・おこげ龍は巨大なまま)
    const isFieldGiantBoss = baseType.name === 'おにぎりロード' || baseType.name === 'バーガーファイター';
    const isFieldDragonBoss = baseType.name === ((window as any).DRAGON_TYPE_NAME || 'おこげ龍');
    const targetHeight = isFieldDragonBoss ? 4.0 // 2026/12/24: spawnBoss と同じ決まりへそろえた(旧4.6)
      : isFieldGiantBoss ? (typeof window.ONIGIRI_LORD_GIANT_HEIGHT === 'number' ? window.ONIGIRI_LORD_GIANT_HEIGHT : 4.3)
      : (typeof window.FIELD_BOSS_TARGET_HEIGHT === 'number' ? window.FIELD_BOSS_TARGET_HEIGHT : 3.6);
    // 2026/12/19 サイズ感点検: バーガーは腕の幅が大きいため幅上限5.6(おにぎりロード7.6より控えめ)。
    // 横に広い素材ボスは LIBRARY_BOSS_FIELD_SPAN で広げる。spawnBoss と同じ決まりにする。
    const maxSpan = isFieldDragonBoss ? 5.2 // 2026/12/24: spawnBoss と同じ決まりへそろえた(旧6.2)
      : baseType.name === 'バーガーファイター' ? 5.6
      : isFieldGiantBoss ? (typeof window.ONIGIRI_LORD_GIANT_SPAN === 'number' ? window.ONIGIRI_LORD_GIANT_SPAN : 7.6)
      : LIBRARY_BOSS_FIELD_SPAN[baseType.name]
        || (typeof window.FIELD_BOSS_MAX_SPAN === 'number' ? window.FIELD_BOSS_MAX_SPAN : 3.9);
    const normalized = normalizeFieldBossMesh(mesh, targetHeight, maxSpan);
    const measuredSpan = mesh.userData.measuredSize
      ? Math.max(mesh.userData.measuredSize.width, mesh.userData.measuredSize.depth) * normalized.scale
      : null;
    const bounds = new THREE.Box3().setFromObject(mesh);
    const span = measuredSpan !== null ? measuredSpan
      : Math.max(bounds.max.x - bounds.min.x, bounds.max.z - bounds.min.z);
    mesh.userData.bossDialoguePreview = true;
    // 2026/12/16 追加(ユーザー決定): 会話は地上で向かい合って止まる場面。
    // おこげ龍は飛行待機ではなく Idle_loop(地上待機)を全編使う。
    // 正規化(大きさ測定)の後に付けるため、測定値には影響しない。
    if (typeof (window as any).setDragonGroundIdle === 'function') (window as any).setDragonGroundIdle(mesh, true);
    return { mesh, name: baseType.name, height: normalized.height, span: Number.isFinite(span) ? span : maxSpan };
  } catch (e) {
    // モデル生成に失敗しても会話自体は止めない(演出なしで従来どおり流す)
    if (mesh && typeof disposeStageGeometry === 'function') disposeStageGeometry(mesh);
    return null;
  }
}
if (typeof window !== 'undefined') (window as any).buildBossDialoguePreviewMesh = buildBossDialoguePreviewMesh;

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
  const bossHpMultStage4 = typeof window.BOSS_HP_MULT_STAGE4 !== 'undefined' ? window.BOSS_HP_MULT_STAGE4 : 6.5;
  const hpMult = currentStageNo === 1 ? bossHpMultStage1
    : currentStageNo === 2 ? bossHpMultStage2
    : currentStageNo === 3 ? bossHpMultStage3
    : currentStageNo === 4 ? bossHpMultStage4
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
  // 2026/12/12 追加(敵バランス調整): メインステージのボスHPに ENEMY_STAGE_SCALE の
  // bossHp倍率を掛ける。boost指定(ボスラッシュ・無限の島)は専用調整のため対象外。
  // ステージ10(EX)・11(おにぎりロード)・イベントは表に無い/1倍で従来どおり。
  const stageBossHpMult = (!boost && typeof window.getEnemyStageScale === 'function')
    ? window.getEnemyStageScale((typeof currentStageNo === 'number' ? currentStageNo : null)).bossHp : 1;
  const bossType = Object.assign({}, baseType, {
    baseHp:      Math.round(baseType.baseHp * hpMult * hpBoost * stageBossHpMult),
    atk:         Math.round(baseType.atk * atkMult * atkBoost),
    battleScale: bossScale,
    // 2026/12/12 追加(敵バランス調整): 経験値・コインの基準は倍率適用前のHPでそろえる
    // (報酬の仕様は変えない。捕獲時の強さは captureBaseHp 側で従来どおり)
    ...(stageBossHpMult !== 1
      ? { rewardBaseHp: Math.round(baseType.baseHp * hpMult * hpBoost) }
      : {}),
  });
  const mesh = baseType.build();
  const bossAccent = typeof window.getCharacterAccentColor === 'function' ? window.getCharacterAccentColor(baseType.element, 0xff617a) : 0xff617a;
  if (typeof window.enhanceCharacterModel === 'function') window.enhanceCharacterModel(mesh, { outlineColor: 0x2d2030, outlineScale: 1.02, accentColor: bossAccent, accentIntensity: 0.68 });
  // 2026/12/03 追加(dg): フィールドでも戦闘と同じ手足の方針を適用する。
  applyFieldLimbPolicy(mesh, baseType.name);
  // モデルごとの元サイズをそろえ、探索中でも通常の敵よりひと目で大きく見せる。
  // 2026/12/09 変更(ユーザー要望): 目標身長 2.4 → 3.6(FIELD_BOSS_TARGET_HEIGHT)、
  // 横幅上限 2.6 → 3.9(FIELD_BOSS_MAX_SPAN)。あわせて、従来は巨大ボスだけに
  // 入れていた userData.baseScale を全ボスに入れるようにした。入れないと
  // 毎フレームの updateCharacterPresentation が enhance 時点の倍率(1)へ
  // 戻してしまい、正規化が実効していなかった(normalizeFieldBossMesh 参照)。
  const fieldBossTargetHeight = typeof window.FIELD_BOSS_TARGET_HEIGHT === 'number'
    ? window.FIELD_BOSS_TARGET_HEIGHT
    : 3.6;
  const fieldBossMaxSpan = typeof window.FIELD_BOSS_MAX_SPAN === 'number'
    ? window.FIELD_BOSS_MAX_SPAN
    : 3.9;
  // 2026/12/03 追加: ステージ11のおにぎりロードだけは、戦闘側の巨大化(battle-scene.ts の
  // ONIGIRI_LORD_GIANT_HEIGHT / ONIGIRI_LORD_GIANT_SPAN)とそろえて、フィールドでも
  // 巨大なまま立たせる。通常の決まりだと、金の槌の横幅に引っかかって小さく潰れてしまい、
  // 戦闘で巨大化した姿との落差が大きかったため。判定は戦闘側と同じ「名前がおにぎりロード」。
  // 2026/12/19 サイズ感点検: バーガーファイターも会話・戦闘と同じ巨大化にそろえる
  // (従来は会話だけ巨大で、フィールド配置は通常ボス扱いだった)。幅上限は5.6。
  const isFieldGiantBoss = !!baseType && (baseType.name === 'おにぎりロード' || baseType.name === 'バーガーファイター');
  // 2026/12/13追加: 裏ボスおこげ龍はフィールドでも戦闘と同じ巨大さで立たせる
  // 2026/12/15 修正(実機感想): 戦闘側の縮小(高さ5.0→3.4)に合わせ、
  // フィールドも高さ4.6→4.0・幅6.2→5.2へ。通常ボス(3.6)よりは大きい。
  const isFieldDragonBoss = !!baseType && baseType.name === ((window as any).DRAGON_TYPE_NAME || 'おこげ龍');
  const fieldGiantTargetHeight = typeof window.ONIGIRI_LORD_GIANT_HEIGHT === 'number'
    ? window.ONIGIRI_LORD_GIANT_HEIGHT
    : 4.3;
  const fieldGiantMaxSpan = typeof window.ONIGIRI_LORD_GIANT_SPAN === 'number'
    ? window.ONIGIRI_LORD_GIANT_SPAN
    : 7.6;
  const effectiveFieldTargetHeight = isFieldDragonBoss ? 4.0 : isFieldGiantBoss ? fieldGiantTargetHeight : fieldBossTargetHeight;
  const effectiveFieldMaxSpan = isFieldDragonBoss ? 5.2 :
    baseType.name === 'バーガーファイター' ? 5.6
    : isFieldGiantBoss ? fieldGiantMaxSpan
    : LIBRARY_BOSS_FIELD_SPAN[baseType.name] || fieldBossMaxSpan;
  const fieldBossNormalized = normalizeFieldBossMesh(mesh, effectiveFieldTargetHeight, effectiveFieldMaxSpan);
  mesh.position.set(x, 0, z);
  if (window.scene) window.scene.add(mesh);

  const marker = buildEnemyAlertMarker(true);
  marker.visible = true;
  mesh.add(marker);
  placeFieldBossMarker(marker, fieldBossNormalized.topY, fieldBossNormalized.scale, 2.3);

  enemies.push({
    mesh, type: bossType,
    baseTypeName: baseType.name,
    assetEnhanceOpts: { outlineColor: 0x2d2030, outlineScale: 1.02, accentColor: bossAccent, accentIntensity: 0.68 },
    assetNormalize: { height: effectiveFieldTargetHeight, span: effectiveFieldMaxSpan, markerScale: 2.3 },
    // 2026/12/24: ココナッツ大将軍は第1形態HPを最大HPの80%から始める。
    // 最大HP自体は現行569のままにし、HP0後の25%復帰と合わせて総HP約105%にする。
    // boost付き(ボスラッシュ・無限の島)やステージ3以外では第2形態を出さないため満タン。
    hp: (enemyTypeIdx === 13 && currentStageNo === 3 && !boost)
      ? Math.max(1, Math.round(bossType.baseHp * 0.8)) : bossType.baseHp,
    maxHp: bossType.baseHp,
    alive: true, isBoss: true, isGuardBoss: true,
    enemyTypeIdx,
    wasChasing: false,
    visionRange: 10.5,
    visionAngle: Math.cos(Math.PI * 0.42),
    wanderTarget: new THREE.Vector3(x, 0, z),
    wanderTimer: 0,
    // 2026/12/16 修正(判断待ち対応): 裏ボス龍の頭上Lvはゲート警告・図鑑と同じ99固定
    displayLevel: isFieldDragonBoss ? 99 : rollDisplayLevelForStage(currentStageNo, true),
    // 2026/12/09 追加: Lv表示を頭の上に出すための高さ(main.ts が読む)
    labelHeight: fieldBossNormalized.height + 0.5,
  });
}

/* ---------------------------------------------------------
   ステージオブジェクトの一括削除
--------------------------------------------------------- */
function clearStageObjects(): void {
  // 2026/12/15 追加(ボスのフィールド会話): 場面が変わったら、門前で話していた
  // ボスの演出モデルと会話カメラを必ず片付ける(ボスの間へ入った直後など)。
  if (typeof window !== 'undefined' && typeof (window as any).endBossDialogueStaging === 'function') {
    (window as any).endBossDialogueStaging(true);
  }
  // 2026/12/25修正(周AM): 登場演出(桜餅など)のモデル・ロックも場面ごと片付ける
  if (typeof window !== 'undefined' && typeof (window as any).cancelDialogueEntrance === 'function') {
    (window as any).cancelDialogueEntrance();
  }
  // 2026/12/09 追加(Phase 0): 前フロアの配置台帳を持ち越さない
  currentPlacementLedger = null;
  // 2026/12/25 修正(周AN・迷宮の状態遷移): グリッド迷宮の壁情報と探索状況も
  // 場面切替で捨てる。手作りマップ(4・9・10・12)・村・ボスの間・回廊は
  // resetExploration を通らないため、前ステージのグリッドが残り、敵Lv/「！」の
  // 壁越し判定・追跡/帰宅の経路探索・探索更新が前の迷宮の壁で判定されていた。
  // グリッドのあるステージはこの後の resetExploration で置き直される。
  if (typeof currentMazeGrid !== 'undefined') currentMazeGrid = null;
  if (typeof exploredCells !== 'undefined') { exploredCells = []; exploredCellsVersion++; }
  if (typeof currentMazeFloorIdx !== 'undefined') currentMazeFloorIdx = 0;
  if (typeof mazeSceneGeneration === 'number') { mazeSceneGeneration++; window.mazeSceneGeneration = mazeSceneGeneration; }
  // 2026/12/07 追加(ステージ2もち兵隊): 突進イベントの入力ロックは場面切替で必ず解く
  // (イベントの途中で場面が変わっても、移動できないまま残らないように)。
  (window as any).fieldEventLock = false;
  if (typeof (window as any).disposeLateStageEventMechanic === 'function') (window as any).disposeLateStageEventMechanic();
  // 2026/12/03 追加(dh): 動くチョコ壁も片付ける
  if (typeof clearMovingChocolateWalls === 'function') clearMovingChocolateWalls();
  // 2026/12/03 追加(dj): 驚き要素5つも片付ける
  if (typeof clearSurpriseElements === 'function') clearSurpriseElements();
  // 2026/12/03 追加(dm): 隠し部屋も片付ける（壊した記録 brokenCrackedWalls は残る）
  if (typeof clearHiddenRooms === 'function') clearHiddenRooms();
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
  removableWallAnims = []; // 沈み/せり上がり途中の壁も場面ごと片付ける
  dismissGoldenChestShowcase(true); // 宝箱ショーケースの光・粒子も場面ごと片付ける(dt駆動化で残り得るため)
  clearChestAnimations(); // loop53: 開封きらめきが次の場面に残らないように
  enemyMeshFades = [];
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
  // 使用済みはセーブへ残さない。次の挑戦(場面の作り直し)で泉は復活する
  healSpringUsedThisRun = false;
  healSpotUsedBlend = 0;
  healSpotUsedPrev = false;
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
  // 2026/12/03 追加(df): 迷宮のトレーナーNPCも片付ける(村人と同じ)
  mazeTrainers.forEach(t => { if (t.mesh) { if (scene) scene.remove(t.mesh); disposeStageGeometry(t.mesh); } });
  const trainerRegistry = (window as any).dialogueSpeakerRegistry;
  if (Array.isArray(trainerRegistry)) {
    const liveTrainers = new Set(mazeTrainers.map(t => t.mesh));
    (window as any).dialogueSpeakerRegistry = trainerRegistry.filter((entry: any) => !liveTrainers.has(entry.mesh));
  }
  mazeTrainers = [];
  mazeTrainerInteractKeyWasDown = false;
  bossGate = null;
  // 2026/12/13追加(裏ボス): 場面切替でゴーレムのゲート待ち・戦闘中フラグを消す
  // (ゴーレムアリーナのセットアップはこの後に golemBossActive を立て直す)
  (window as any).golemGatePending = false;
  (window as any).golemBossActive = false;
  // 2026/12/13追加(裏ボス龍): 場面が変わったら龍ゲート/龍戦の目印を残さない
  // (龍アリーナのセットアップはこの後に dragonBossActive を立て直す)
  (window as any).dragonGatePending = false;
  (window as any).dragonBossActive = false;
  obstacles.length = 0;
  if (typeof resetVillageTown === 'function') resetVillageTown(); // 2026/10/01 追加: 村の刷新(village-town.ts)の状態・画面部品を片付ける
  // 2026/12/03 削除(バグ修正の弾): resetStageRandomEvents の呼び出しを消した。
  // ランダムイベントは未実装のまま残っていた(定義が無い)。謎の老人は別系統で生きている。

  if (mazeFishingGate && mazeFishingGate.marker) { if (scene) scene.remove(mazeFishingGate.marker); disposeStageGeometry(mazeFishingGate.marker); }
  mazeFishingGate = null;
  mazeFishingState = 'idle';
  mazeFishingCastUntil = 0;
  if (typeof (window as any).resetMazeFishingCameraFocus === 'function') {
    (window as any).resetMazeFishingCameraFocus();
  }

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
  // loop54: 本殿の光アニメ参照を場面切替で捨てる(破棄済みの扉素材・
  // 光源を次の場面でも書き続けていた。光り方は従来どおり)
  shrineShineAnim = null;
  // 2026/12/17: ごほうび箱と扉アニメの参照も場面切替で捨てる
  // (メッシュ自体は stageDecorations の片付けで消える)
  shrineDoorAnim = null;
  corridorRewardBoxMeshes = [];
  window.corridorRewardBoxMeshes = corridorRewardBoxMeshes;
  (window as any).corridorChosenBoxSize = undefined;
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
  // 2026/12/09 追加(迷宮再設計 Phase 2): 共通システムの状態を片付ける
  // (メッシュ自体は stageDecorations / mazeWallMeshes の片付けで消える)
  if (typeof nutritionDoors !== 'undefined') nutritionDoors = [];
  if (typeof crackedSecrets !== 'undefined') crackedSecrets = [];
  if (typeof hiddenPitfalls !== 'undefined') hiddenPitfalls = [];
  if (typeof returnLadders !== 'undefined') returnLadders = [];
  if (typeof jellyRects !== 'undefined') { jellyRects = []; jellySlideDir = null; jellySlideSpeedNow = 0; jellySlideStuckT = 0; jellyPitfallTiles = []; jellyHintShown = false; }

  // 2026/09/18追加: ステージ6の干潮/満潮バッジ(#stage6-tide-badge)がstopStage6TideCycle()
  // を呼ぶ場所が無く、一度表示されると島マップ等に戻っても最後の表示("満潮"等)が
  // 残り続けてしまうバグがあったため、ステージ離脱の共通処理であるここで必ず片付ける。
  if (typeof window.stopStage6TideCycle === 'function') window.stopStage6TideCycle();

  // 2026/12/24 修正(周A・ギミックの終わったあと): わなは配置台帳を使う
  // ステージでしか作り直されず、ここでは見た目(stageDecorations)だけが
  // 消えていた。そのため、わなのあるステージから台帳を使わないステージ
  // (4・9・11・12・17・イベント101〜105等)へ移ると、前のステージの
  // わなが見えないまま残り、とげ・杵のダメージと吹き飛び、炭酸の
  // 吹き飛び、はちみつの減速が発動していた。場面切替で判定・吹き飛び・
  // 硬直・無敵・時計まで解く(台帳のあるステージはこの後に置き直される)。
  clearMazeTraps();
  // 同系統: 飛行・落下の途中状態も場面を跨いで残さない。残ると別場面で
  // 接地補正が止まったり、落下が完了して位置が跳んだりする。
  // 熟れた床の着地予約(stage3FallLandingPending)は落下完了→1階セット
  // アップの中で読まれるため、ここでは消さない。
  if (typeof resetStage7Gimmicks === 'function') resetStage7Gimmicks();
  if (typeof clearStage12PitfallTimer === 'function') clearStage12PitfallTimer();
  if (typeof stage3RipeFall !== 'undefined') stage3RipeFall = null;
  if (typeof stage3RipeFloors !== 'undefined') stage3RipeFloors = [];
  // 渦ワープのクールダウンとトロッコ乗車フラグも次の場面へ持ち越さない
  mazeWarpCooldownUntil = 0;
  (window as any).stage16TrolleyRiding = false;
  // 2026/12/24 修正(周O・ギミックの終わったあと): ステージ12の松明・人魂・
  // 沼地は部屋セットアップでしか作り直されず、別ステージへ移ると見えない
  // まま判定だけ残っていた。場面切替で参照を捨てる(部屋セットアップは
  // この後に置き直す。stage12ActiveRoom は部屋側が先に立てるため触らない)。
  if (typeof stage12Torches !== 'undefined') stage12Torches = [];
  if (typeof stage12Room4Torches !== 'undefined') stage12Room4Torches = [];
  if (typeof stage12Wisps !== 'undefined') stage12Wisps = [];
  if (typeof stage12BogZones !== 'undefined') stage12BogZones = [];
  // 同系統: ステージ11の暗転・残り時間バッジと追跡の赤い縁は、島帰還と
  // ボスの間以外(学びの回廊・別ステージ直接遷移)で残っていた。場面切替で
  // 必ず消す(ステージ11入場は片付けの後に表示し直す)。
  const stage11VignetteEl = document.getElementById('stage11-vignette');
  if (stage11VignetteEl) stage11VignetteEl.style.display = 'none';
  const stage11TimerBadgeEl = document.getElementById('stage11-timer-badge');
  if (stage11TimerBadgeEl) stage11TimerBadgeEl.style.display = 'none';
  const chaseVignetteEl = document.getElementById('chase-vignette');
  if (chaseVignetteEl && chaseVignetteEl.style.display !== 'none') {
    chaseVignetteEl.style.filter = 'opacity(0)';
  }
  // 2026/12/25 修正(周U・ギミック持ち越し): ステージ15の干し場(湿砂減速・
  // 足場高さ・案内)は部屋セットアップでしか作り直されず、村・別ステージへ
  // 移ると見えないまま判定だけ残っていた。場面切替で参照を捨てる
  // (ステージ12松明・沼地の周O修正と同系統。セットアップはこの後に置き直す)。
  if (typeof stage15RunStates !== 'undefined') stage15RunStates = [];
  if (typeof stage15SandParticles !== 'undefined') stage15SandParticles = [];
  if (typeof stage15SandPoints !== 'undefined') stage15SandPoints = null;
  if (typeof stage15WetHintShown !== 'undefined') stage15WetHintShown = false;
  // 同系統: ステージ5の光運び(台座・碑文・暗転・霧目標)も階セットアップで
  // しか片付かず、村へ持ち越されていた。場面切替で台座へ戻す。
  if (typeof resetStage5SpiritLight === 'function') resetStage5SpiritLight();
  // 同系統: ミニマップ拡大表示は島帰還と航行でしか閉じず、台本遷移
  // (ピエロ登場など)で場面が変わっても前の地図が残り得た。場面切替で閉じる。
  if (typeof minimapZoomOpen !== 'undefined' && minimapZoomOpen) {
    minimapZoomOpen = false;
    const minimapZoomEl = document.getElementById('minimap-zoom-overlay');
    if (minimapZoomEl) minimapZoomEl.style.display = 'none';
  }
  // 2026/12/25 修正(周BN・ギミック遷移残留2巡目): 入口アリーナだけの
  // ステージ9紋章は決戦アリーナ1〜4でも判定が残り、見えない紋章を
  // 調べて隠し宝箱をアリーナへ出現させられた。場面切替で捨てる
  // (入口アリーナは片付けの後に buildStage9Crests で置き直す。
  // 宝箱ID・順番・報酬は不変)。
  if (typeof stage9Crests !== 'undefined') stage9Crests = [];
  if (typeof stage9CrestProgress !== 'undefined') stage9CrestProgress = 0;
  if (typeof stage9CrestChestSpawned !== 'undefined') stage9CrestChestSpawned = false;
  // 同系統: ステージ16トロッコは乗車フラグだけ下ろし、乗車本体・経路・
  // 粒子が残っていたため、村へ入り直すと旧線路へ主人公が同期され
  // 続けていた。乗車ごと解いて参照を捨てる(迷宮セットアップは
  // この後に stage16SetupTrolley で置き直す)。
  if (typeof stage16Ride !== 'undefined') stage16Ride = null;
  if (typeof stage16Nodes !== 'undefined') stage16Nodes = [];
  if (typeof stage16Edges !== 'undefined') stage16Edges = [];
  if (typeof stage16Carts !== 'undefined') stage16Carts = [];
  if (typeof stage16SignArrows !== 'undefined') stage16SignArrows = [];
  if (typeof stage16WalkZones !== 'undefined') stage16WalkZones = [];
  if (typeof stage16ThreadPoints !== 'undefined') stage16ThreadPoints = null;
  if (typeof stage16ThreadParticles !== 'undefined') stage16ThreadParticles = [];
  if (typeof stage16WindPoints !== 'undefined') stage16WindPoints = null;
  if (typeof stage16WindParticles !== 'undefined') stage16WindParticles = [];
  // 同系統: ステージ17封印の松明・発酵は決戦ロードとボスの間では
  // 片付いていたが村では残り、村で見えない松明が点火して霧・色が
  // 発酵演出へ引かれていた。場面切替で捨てる(決戦ロードは片付けの
  // 後に置き直す。点火順・判定距離は不変)。
  if (typeof stage17SealingTorches !== 'undefined') stage17SealingTorches = [];
  if (typeof resetStage17Fermentation === 'function') resetStage17Fermentation();
  // 同系統の残り: ステージ1橋・ろうそくの炎、ステージ13香り粒子・
  // 記憶の扉板は参照が捨てられず、村・別場面で破棄済みメッシュを
  // 書き続けていた(周Uの干し場・光運びと同じ形で参照だけ捨てる。
  // スイッチ記録 pressedSwitchIds はセーブ側の記録なので触らない)。
  if (typeof stage1BridgeGroup !== 'undefined') stage1BridgeGroup = null;
  if (typeof stage1CandleFlames !== 'undefined') stage1CandleFlames = [];
  if (typeof stage13ScentPoints !== 'undefined') stage13ScentPoints = null;
  if (typeof stage13ScentParticles !== 'undefined') stage13ScentParticles = [];
  if (typeof stage13MemoryDoorPanel !== 'undefined') stage13MemoryDoorPanel = null;
  if (typeof stage13MemoryDoorPanelAnim !== 'undefined') stage13MemoryDoorPanelAnim = null;
  if (typeof stage13MemoryDoorSockets !== 'undefined') stage13MemoryDoorSockets = [];
  // 悪夢ピエロ登場の幕と停止旗も場面を跨いで残さない
  // (遅延タイマーの世代不一致でも解除されるが、幕が開いたままの間を作らない)。
  (window as any).nightmareStagingActive = false;
  const nightmareCurtainEl = document.getElementById('nightmare-curtain');
  if (nightmareCurtainEl) nightmareCurtainEl.classList.remove('open');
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
  // 2026/12/09 追加(迷宮再設計 Phase 1): メモ等の会話は読み直せるよう解決済みにしない
  if (secret.kind === 'dialogue') {
    const lines = (secret as any).lines;
    // 2026/12/13 追加(ステージ13刷新): 会話のあとに一度だけ後処理を走らせる
    // (記憶のかけらの収集記録など)。onReveal が無い従来のメモは読み直せるまま。
    const onReveal = (secret as any).onReveal;
    if (Array.isArray(lines) && typeof window.showDialogue === 'function') {
      window.showDialogue(lines, typeof onReveal === 'function' ? () => onReveal(secret) : undefined);
    } else if (typeof window.showToast === 'function') {
      window.showToast(String(secret.message || 'メモが ある'));
      if (typeof onReveal === 'function') onReveal(secret);
    }
    return;
  }
  secret.resolved = true;
  // 空っぽ宝箱は開いた宝箱の見た目を残すので、メッシュを取り除かない
  if (secret.mesh && secret.kind !== 'emptyChest') {
    // 2026/12/16 修正(モーション点検ループ30): 隠しマーカーが二値で消え、
    // 装飾リストからも外れるため破棄されずに残っていた(かけら・山は
    // ループ21でフェード済み)。共通フェードで消し、破棄はフェード側。
    // 中身の出現・報酬・判定は従来どおり即時。
    beginEnemyMeshFadeOut(secret.mesh);
  }
  if (secret.kind === 'chest') {
    spawnChest(secret.x, secret.z, false, secret.id, false, true);
    if (typeof window.showToast === 'function') window.showToast(String(secret.message || 'ひみつの たからばこを みつけた！'));
  } else if (secret.kind === 'enemy') {
    const secretEnemy = spawnEnemy(secret.x, secret.z, secret.allowedIndices || [0, 2, 4, 5]);
    // 2026/12/16 修正(モーション点検ループ22): 隠れた敵が等倍で二値出現
    // していた。追加出現と同じせり上がりにする(強さ・判定は不変)。
    if (secretEnemy) beginEnemySpawnRise(secretEnemy);
    if (typeof window.showToast === 'function') window.showToast('どこからか かくれたモンスターが あらわれた！');
  } else if (secret.kind === 'emptyChest') {
    // 2026/12/09 追加(迷宮再設計 Phase 1): ステージ1の最初の宝箱は空っぽで、
    // モンスターが飛び出して会話→戦闘チュートリアルへつなぐ
    if (typeof window.SFX !== 'undefined' && typeof window.SFX.chest === 'function') window.SFX.chest();
    if (typeof triggerChestOpenAnimation === 'function') triggerChestOpenAnimation({ mesh: secret.mesh });
    const spawnTutorialFromChest = (): void => {
      const tutorialSpawned = spawnEnemy(secret.x, secret.z, [0]);
      if (tutorialSpawned) beginEnemySpawnRise(tutorialSpawned);
      const tutorialEnemy = enemies[enemies.length - 1];
      if (tutorialEnemy) {
        tutorialEnemy.isTutorialEnemy = true;
        tutorialEnemy.maxHp = Math.round(tutorialEnemy.maxHp * 2.2);
        tutorialEnemy.hp = tutorialEnemy.maxHp;
      }
      if (typeof window.showToast === 'function') window.showToast('宝箱から モンスターが とびだした！');
    };
    if (typeof window.showDialogueOnce === 'function' && typeof window.STORY !== 'undefined' && window.STORY.stage1EmptyChest) {
      window.showDialogueOnce('seenStage1EmptyChest', window.STORY.stage1EmptyChest, spawnTutorialFromChest);
    } else {
      spawnTutorialFromChest();
    }
  }
}

function updateStageInteractables(dt: number = 0.016): void {
  if (currentMapMode !== 'stage' || !stageSecrets.length) return;

  for (const secret of stageSecrets) {
    if (secret.resolved || !secret.mesh || !secret.mesh.userData.sparkle) continue;
    const u = secret.mesh.userData;
    u.bobTime += dt;
    // 2026/12/14 修正(ステージ14見直し): 高い場所のきらめき(かき氷の山の
    // てっぺん)は sparkleBaseY を基準にする。未指定は従来どおり0.72。
    u.sparkle.position.y = (typeof u.sparkleBaseY === 'number' ? u.sparkleBaseY : 0.72)
      + Math.sin(u.bobTime * 1.8) * 0.08;
    u.sparkle.rotation.y += dt * 1.4;
    const pulse = 0.55 + Math.sin(u.bobTime * 2.2) * 0.35;
    if (u.glowLight) u.glowLight.intensity = 0.35 + pulse * 0.4;
    // 2026/12/16 修正(ステージ13〜17点検): 基準の発光が強いマーカー
    // (記憶のかけら 0.85)まで共通の弱い値で上書きされ、暗くなっていた。
    // markerEmissiveBase があるものは、その基準のまわりで脈打たせる。
    if (u.marker) {
      u.marker.material.emissiveIntensity = typeof u.markerEmissiveBase === 'number'
        ? u.markerEmissiveBase * (0.7 + pulse * 0.45)
        : 0.12 + pulse * 0.18;
    }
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
  const stageSecretJustPressed = !!(keys['z'] || keys['enter']) && !stageSecretKeyWasDown;
  stageSecretKeyWasDown = !!(keys['z'] || keys['enter']);

  for (const secret of stageSecrets) {
    if (secret.resolved) continue;
    const dist = Math.hypot(player.position.x - secret.x, player.position.z - secret.z);
    if (dist > 1.7) continue;
    if (stageSecretJustPressed && performance.now() > stageSecretInteractionUntil) {
      stageSecretInteractionUntil = performance.now() + 900;
      revealStageSecret(secret);
      return;
    }
    if (performance.now() > stageSecretHintUntil) {
      stageSecretHintUntil = performance.now() + 2200;
      if (typeof window.showToast === 'function') window.showToast(`${interactPressLabel()} しらべる`);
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
  // 時間帯のライティングは weather-time.ts 側の経路で効いている。
  // (旧 window.applyFieldMood 呼び出しは定義が無く無動作だったため 2026/12/04 判断バッチで削除)
}

/* ---------------------------------------------------------
   釣りゲート (2026/08/04 追加: ステージ4・6・7の釣りゲート用)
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
// loop39: 放物線側(animateFishingCastArc)は縦持ち・非表示中進まないのに
// この期限だけ実時間で切れ、横復帰後にマーカーの上下動が放物線のYを
// 上書きして山なりが消えていた。止まっていた分だけ期限も繰り延べる
// (main.ts の noteFieldMotionFrozenMs から呼ばれる。550ms自体は不変)。
if (typeof window !== 'undefined') {
  (window as any).noteMazeFishingFrozenMs = (frozenMs: number) => {
    if (frozenMs > 0 && mazeFishingCastUntil > 0) mazeFishingCastUntil += frozenMs;
  };
}
let mazeFishingInteractKeyWasDown: boolean = false;
let mazeFishingHintUntil: number = 0;
// 2026/12/03 追加: 釣りの挑戦ごとの通し番号。古い挑戦のタイマー(戦闘・会話待ちのリトライ含む)が
// 新しい挑戦を巻き込んで止めないようにする。
let mazeFishingAttemptId: number = 0;

/** 迷路の釣りを中断する (2026/12/03 追加)。アタリ中のリングも片付ける。えさは戻さない */
function cancelMazeFishing(): void {
  // 2026/12/25修正(周AP): 中断した投げのとくせいえさ倍率を次へ持ち越さない
  if (typeof (window as any).clearLastCastPremiumBait === 'function') (window as any).clearLastCastPremiumBait();
  if (mazeFishingState === 'idle') return;
  if (mazeFishingState === 'bite') {
    const modal = document.getElementById('fishing-ring-modal');
    if (modal) modal.style.display = 'none';
    if (typeof window.disposeFishingRing === 'function') window.disposeFishingRing();
  }
  mazeFishingState = 'idle';
}

/**
 * 2026/12/26修正(周CZ): セーブ置き換えで冒険が替わったら迷路の釣りも畳む。
 * 迷路では設定入口が無いため復元には現状到達しにくいが、入口が増えても
 * 置き換え前のアタリで置き換え後の冒険のゲート解決・釣果が成立しないよう
 * 島・海と同じ系統で防御する。ゲート自体(壁・目印)は場面のものなので
 * 残し、挑戦だけを無効化する。クールダウンも持ち越さない。
 */
function resetMazeFishingForSaveRestore(): void {
  mazeFishingAttemptId++;
  cancelMazeFishing();
  mazeFishingState = 'idle';
  mazeFishingCooldownUntil = 0;
}
(window as any).resetMazeFishingForSaveRestore = resetMazeFishingForSaveRestore;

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

/** 釣りゲートが未解決でマーカーが動き続けているか (main.ts の影マップ更新判定用。
 *  マーカーは会話中も毎フレーム上下するため、ゲートがある間は影を止めない) */
function isMazeFishingGateActive(): boolean {
  return !!mazeFishingGate && !mazeFishingGate.resolved;
}
(window as any).isMazeFishingGateActive = isMazeFishingGateActive;

/**
 * 釣りカメラ用に、投げた先の目印を返す (2026/12/17 追加)。
 * 待機・アタリ中だけ有効で、決着・中断・解決後は main.ts 側が
 * 元のフィールド構図へ戻す。判定・抽選・報酬には触れない。
 */
function getMazeFishingCameraFocus(): { active: boolean; x: number; y: number; z: number } | null {
  if (!mazeFishingGate || mazeFishingGate.resolved) return null;
  return {
    active: mazeFishingState === 'waiting' || mazeFishingState === 'bite',
    x: mazeFishingGate.x,
    y: 1.4,
    z: mazeFishingGate.z,
  };
}
(window as any).getMazeFishingCameraFocus = getMazeFishingCameraFocus;

function updateMazeFishingGate(): void {
  // ゲートが無い間もキー状態だけは同期する(出現直後の長押しで開始させない)
  const earlyKeys = window.keys || {};
  const earlyKeyDown = !!(earlyKeys['z'] || earlyKeys['enter'] || earlyKeys[' ']);
  if (!mazeFishingGate || mazeFishingGate.resolved) {
    mazeFishingInteractKeyWasDown = earlyKeyDown;
    return;
  }
  // 2026/12/03 修正: キャスト中(放物線アニメーションの550ms)はマーカーのYを書かない。
  // animateFishingCastArc は rAF 経由で描画の後に走るため、以前はこの上下動が毎フレーム
  // 描画直前に勝ち、放物線の高さ(+0.9)が一度も画面に出ず、マーカーがプレイヤーの位置へ
  // 瞬間移動してから水平に滑って見えていた(釣り中の「画面が変」の一因)。
  if (mazeFishingGate.marker && performance.now() >= mazeFishingCastUntil) {
    const markerEnvSec = (typeof fieldEnvTimeSec === 'function') ? fieldEnvTimeSec() : performance.now() / 1000;
    mazeFishingGate.marker.position.y = 1.4 + Math.sin(markerEnvSec * 1.4) * 0.08;
  }
  // 分岐外で毎フレーム呼ばれるため、会話・確認中もキー状態だけは同期する
  // (確認を閉じた長押しがそのまま釣り開始へ化けないように)
  const keys = window.keys || {};
  const keyDown = !!(keys['z'] || keys['enter'] || keys[' ']);
  const justPressed = keyDown && !mazeFishingInteractKeyWasDown;
  mazeFishingInteractKeyWasDown = keyDown;
  if (typeof window.dialogueOpen !== 'undefined' && window.dialogueOpen) return;
  // 2026/09/01 修正: 宝箱確認は汎用ConfirmDialogに移行したので window.confirmDialogOpen を見る。
  // 2026/09/03 修正: ゲート確認(ボスの間)も同じく汎用ConfirmDialogへ移行したため、
  // window.confirmDialogOpen 側のチェックだけで両方カバーされるようになった。
  if (typeof window.confirmDialogOpen !== 'undefined' && window.confirmDialogOpen) return;
  if (typeof window.fishingStartConfirmOpen !== 'undefined' && window.fishingStartConfirmOpen) return;
  if (window.battleState) return;

  const player = window.player;
  if (!player) return;

  const dist = Math.hypot(player.position.x - mazeFishingGate.x, player.position.z - mazeFishingGate.z);
  const near = dist <= 1.9;
  // 2026/12/03 追加: 待機・アタリ中にゲートから離れたら釣りを中断する（島の桟橋と同じ）。
  // 島側の updateFishingProximity にはあったのに、迷路側には無かった穴。
  if ((mazeFishingState === 'waiting' || mazeFishingState === 'bite') && dist > 2.5) {
    cancelMazeFishing();
    if (typeof window.showToast === 'function') window.showToast('ゲートから 離れたので 釣りを やめた……');
    return;
  }

  if (near && mazeFishingState === 'idle' && performance.now() > mazeFishingHintUntil) {
    mazeFishingHintUntil = performance.now() + 2200;
    if (typeof window.fishingRodTier === 'undefined' || window.fishingRodTier <= 0) {
      if (typeof window.showToast === 'function') window.showToast('つりざおがない……島のタケオに 相談してみよう');
    } else if (!(typeof window.hasAnyFishingBait === 'function' ? window.hasAnyFishingBait() : (typeof window.baitCount === 'number' && window.baitCount > 0))) {
      if (typeof window.showToast === 'function') window.showToast('えさがない……どうぐやで買ってこよう');
    } else {
      if (typeof window.showToast === 'function') window.showToast(`${interactKeyDeLabel()} つりを する（魚を釣らないと この先へ進めない）`);
    }
  }

  if (mazeFishingState === 'bite') {
    if (justPressed && typeof fishingRingCtrl !== 'undefined' && fishingRingCtrl) fishingRingCtrl.press();
    return;
  }

  if (!near || !justPressed) return;

  if (mazeFishingState === 'idle') {
    // 2026/12/03 追加: クールダウン中にZを押しても何も起きず、壊れたように見えていたので一言出す(島と同じ)
    if (performance.now() < mazeFishingCooldownUntil) {
      if (typeof window.showToast === 'function') window.showToast('つりの じゅんびちゅう…… もうすこし まってね');
      return;
    }
    requestStartMazeFishing();
  }
}

function requestStartMazeFishing(): void {
  if (mazeFishingState !== 'idle') return;
  if (typeof window.fishingRodTier === 'undefined' || window.fishingRodTier <= 0) {
    if (typeof window.showToast === 'function') window.showToast('つりざおを 持っていないよ。島の タケオに 相談してみよう！');
    return;
  }
  if (!(typeof window.hasAnyFishingBait === 'function' ? window.hasAnyFishingBait() : (typeof window.baitCount === 'number' && window.baitCount > 0))) {
    if (typeof window.showToast === 'function') window.showToast('えさが ない！ どうぐやで えさを 買ってこよう！');
    return;
  }
  startMazeFishing(); // 確認ダイアログなしでそのまま投げる
}

function startMazeFishing(): void {
  if (mazeFishingState !== 'idle') return;
  if (typeof window.fishingRodTier === 'undefined' || window.fishingRodTier <= 0) {
    if (typeof window.showToast === 'function') window.showToast('つりざおを 持っていないよ。島の タケオに 相談してみよう！');
    return;
  }
  if (!(typeof window.hasAnyFishingBait === 'function' ? window.hasAnyFishingBait() : (typeof window.baitCount === 'number' && window.baitCount > 0))) {
    if (typeof window.showToast === 'function') window.showToast('えさが ない！ どうぐやで えさを 買ってこよう！');
    return;
  }
  // 2026/12/03 修正: えさの消費は spendFishingBait にまとめた。以前は window.baitCount だけを
  // 減らしており、let の baitCount が古いままになって次に島で釣ったときに消えていた(えさ無料バグ)。
  if (typeof window.spendFishingBait === 'function') {
    if (!window.spendFishingBait(1)) {
      if (typeof window.showToast === 'function') window.showToast('えさが ない！ どうぐやで えさを 買ってこよう！');
      return;
    }
  } else if (typeof window.baitCount === 'number') {
    window.baitCount--;
    if (typeof window.saveGame === 'function') window.saveGame(false);
  }

  const rodTiers = window.FISHING_ROD_TIERS || [];
  const rodTierIdx = typeof window.fishingRodTier === 'number' ? window.fishingRodTier : 1;
  const rod = rodTiers[rodTierIdx] || { waitMin: 1200, waitMax: 3000 };
  mazeFishingState = 'waiting';
  // 2026/12/03 追加: 挑戦の通し番号を進める(古い挑戦のタイマーが新しい挑戦を止めないようにする)。
  const attemptId = ++mazeFishingAttemptId;
  if (typeof window.showToast === 'function') window.showToast('つりざおを なげた……');
  const player = window.player;
  if (mazeFishingGate && mazeFishingGate.marker && player && typeof window.animateFishingCastArc === 'function') {
    mazeFishingCastUntil = performance.now() + 550; // animateFishingCastArc の既定の長さ(550ms)と同じ
    window.animateFishingCastArc(mazeFishingGate.marker, player.position.x, player.position.z, mazeFishingGate.x, mazeFishingGate.z);
  }
  const waitMs = rod.waitMin + Math.random() * (rod.waitMax - rod.waitMin);
  const biteGeneration = (typeof mazeSceneGeneration === 'number') ? mazeSceneGeneration : null;
  scheduleMazeFishingBite(rod, biteGeneration, attemptId, waitMs);
}

/**
 * アタリまでの待ちを刻む。2026/12/16 修正(モーション点検ループ13):
 * 縦持ち中は待ち時間を消費しない(残り時間を保持して保留する)。
 * 待ち時間そのもの(waitMin〜waitMaxの抽選)は従来どおり。
 */
function scheduleMazeFishingBite(
  rod: MazeFishingRod, biteGeneration: number | null, attemptId: number, waitMs: number,
): void {
  let remainingMs = waitMs;
  let lastAt = performance.now();
  const tick = () => {
    if (attemptId !== mazeFishingAttemptId || mazeFishingState !== 'waiting') return;
    const nowAt = performance.now();
    // ループ28: タブ非表示中もアタリ待ちを消費しない
    if (!(window as any).portraitOrientationBlocked
      && !(typeof document !== 'undefined' && document.hidden)) remainingMs -= nowAt - lastAt;
    lastAt = nowAt;
    if (remainingMs <= 0) {
      triggerMazeFishingBite(rod, biteGeneration, attemptId);
      return;
    }
    setTimeout(tick, Math.min(remainingMs, 100));
  };
  setTimeout(tick, Math.min(remainingMs, 100));
}

function triggerMazeFishingBite(rod: MazeFishingRod, biteGeneration: number | null, attemptId?: number): void {
  // 2026/12/03 追加: 古い挑戦のタイマーは何もしない(新しい挑戦を巻き込まない)。
  if (typeof attemptId === 'number' && attemptId !== mazeFishingAttemptId) return;
  if (mazeFishingState !== 'waiting') return;
  const sceneChanged = (biteGeneration !== null)
    && (typeof mazeSceneGeneration === 'number')
    && mazeSceneGeneration !== biteGeneration;
  if (sceneChanged) {
    // 2026/12/25修正(周AP): 場面切替で諦めた投げの倍率も持ち越さない
    if (typeof (window as any).clearLastCastPremiumBait === 'function') (window as any).clearLastCastPremiumBait();
    mazeFishingState = 'idle';
    return;
  }
  // 2026/12/03 追加: 戦闘中・会話中はアタリを出さない。リングが戦闘画面・会話の上に
  // 割り込む事故を防ぐ(島側は isIslandMenuOpen で待つが、迷路側は戦闘・会話を別に見ていた)。
  // 終わるまで300msごとに再チェックする(メニュー待ちと同じやり方)。
  if (typeof window.battleState !== 'undefined' && window.battleState) {
    setTimeout(() => triggerMazeFishingBite(rod, biteGeneration, attemptId), 300);
    return;
  }
  if (typeof window.dialogueOpen !== 'undefined' && window.dialogueOpen) {
    setTimeout(() => triggerMazeFishingBite(rod, biteGeneration, attemptId), 300);
    return;
  }
  if (typeof window.isFieldMenuOpen === 'function' && window.isFieldMenuOpen()) {
    setTimeout(() => triggerMazeFishingBite(rod, biteGeneration, attemptId), 300);
    return;
  }
  // 縦持ち中もアタリを出さない(待ちの刻み側でも保留するが、保険として)
  // ループ36: タブ非表示も同じ。再チェック待ちの間に非表示へ移ると
  // 裏でリングが開いていた(海の釣りと同じ横展開)
  if ((window as any).portraitOrientationBlocked
    || (typeof document !== 'undefined' && document.hidden)) {
    setTimeout(() => triggerMazeFishingBite(rod, biteGeneration, attemptId), 300);
    return;
  }
  mazeFishingState = 'bite';
  // 2026/12/03 変更: 魚種をあわせの前に抽選し、リングに渡す（島と同じ。レア魚ほど難しい）。
  const pendingCatch = (typeof window.pickFishCatch === 'function')
    ? window.pickFishCatch(typeof window.fishingRodTier === 'number' ? window.fishingRodTier : 1)
    : null;
  if (typeof window.openFishingRingUI === 'function') {
    window.openFishingRingUI(rod, (success: boolean) => landMazeFish(success, pendingCatch), pendingCatch);
  } else {
    if (typeof window.showToast === 'function') window.showToast(`！！ なにか かかった！ ${interactKeyDeLabel()} あわせろ！`);
    landMazeFish(true, pendingCatch);
  }
}

function landMazeFish(success: boolean, catchInfo?: { name: string; sizeCm: number } | null): void {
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
    // 2026/12/16 修正(モーション点検ループ32): 釣れた瞬間にウキの目印が
    // 二値で消えていた(壁は沈下包絡済み)。共通フェードで浮き上がって
    // 薄れて消し、破棄はフェード側が行う。ゲート解決・報酬は即時のまま。
    // 場面片付け側の二重破棄を避けるため参照はここで外す
    // (フェードが装飾リストへ登録するので場面切替時も片付く)。
    if (typeof beginEnemyMeshFadeOut === 'function') {
      beginEnemyMeshFadeOut(gate.marker);
    } else {
      if (window.scene) window.scene.remove(gate.marker);
      stageDecorations = stageDecorations.filter(d => d !== gate.marker);
      if (typeof disposeStageGeometry === 'function') disposeStageGeometry(gate.marker);
    }
    gate.marker = null;
  }
  // 2026/12/03 修正: 釣った魚を在庫に入れる。以前は window.fishCount++ だけで、
  // fishStock に入らずカットインも出ず、セーブもローカル fishCount のため
  // 次に島で釣ると迷路分が消えていた。道を開く役割はそのまま残す。
  const caught = catchInfo || ((typeof window.pickFishCatch === 'function')
    ? window.pickFishCatch(typeof window.fishingRodTier === 'number' ? window.fishingRodTier : 1)
    : null);
  if (caught && typeof window.addCaughtFishToStock === 'function') {
    window.addCaughtFishToStock(caught);
  }
  // 2026/12/03 削除(小バグA-8): 旧フォールバック window.fishCount++ は消す。
  // window.fishCount は let fishCount のコピー(数値)なので、増やしても直後の
  // saveGame(let を読む)に反映されず消えていた。addCaughtFishToStock 経由が本筋。
  if (typeof window.saveGame === 'function') window.saveGame(false);
  // 2026/12/09 修正(実機動画の順序バグ): レシピ通知は addCaughtFishToStock が待ち行列に入れ、
  // 結果ダイアログを閉じた後に出る。道が開く通知もダイアログの後に出す。
  const gateOpenedNotice = () => {
    if (typeof window.showToast === 'function') window.showToast('魚が つれた！ 道が ひらけた！');
    if (typeof window.SFX !== 'undefined' && typeof window.SFX.levelUp === 'function') window.SFX.levelUp();
  };
  if (caught && typeof window.showFishCatchCutin === 'function') {
    window.showFishCatchCutin(caught, gateOpenedNotice);
  } else {
    gateOpenedNotice();
  }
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
  // 2026/12/05 底上げ: 床色が暗めで合計 1.04 は低めだったため、森の色味はそのままに
  // 光だけ少し引き上げた(合計 1.04→1.12)。
  if (hemi) hemi.intensity = 0.74;
  if (sun) sun.intensity  = 0.38; // 旧: hemi 0.55 / sun 0.3 → 2026/12/05 前: hemi 0.69 / sun 0.35
  // 時間帯のライティングは weather-time.ts 側の経路で効いている。
  // (旧 window.applyFieldMood 呼び出しは定義が無く無動作だったため 2026/12/04 判断バッチで削除)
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
  // 時間帯のライティングは weather-time.ts 側の経路で効いている。
  // (旧 window.applyFieldMood 呼び出しは定義が無く無動作だったため 2026/12/04 判断バッチで削除)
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
  // 時間帯のライティングは weather-time.ts 側の経路で効いている。
  // (旧 window.applyFieldMood 呼び出しは定義が無く無動作だったため 2026/12/04 判断バッチで削除)
}

/** ステージ4用: 地面をゆらゆら揺れる海面風に見せるための小さな変形を与える */
function updateSeaStageFloor(): void {
  if (currentStageNo !== 4 || !mazeFloorMesh) return;
  // 環境時計(dt積算)。実時間だと停止復帰で位相が跳ぶ(振幅・周期は不変)
  const t = (typeof fieldEnvTimeSec === 'function') ? fieldEnvTimeSec() : performance.now() * 0.001;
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
  // 時間帯のライティングは weather-time.ts 側の経路で効いている。
  // (旧 window.applyFieldMood 呼び出しは定義が無く無動作だったため 2026/12/04 判断バッチで削除)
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
      const raft = m.userData.raftMesh;
      m.remove(raft);
      m.userData.raftMesh = null;
      // loop52: 外すだけで形状・専用素材が残っていた(再表示のたびに
      // 作り直すため蓄積する)。除去と同時に破棄する(表示は不変)
      if (typeof disposeStageGeometry === 'function') disposeStageGeometry(raft);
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

  // 2026/12/17 追加(学びの回廊): 全問正解で扉が横へ滑って開くときの
  // 奥の光。扉の箱の中に隠しておき、扉がずれた分だけ見える。
  const openingMat = new THREE.MeshBasicMaterial({ color: 0xffd98a });
  const opening = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 2.2), openingMat);
  opening.position.set(0, 1.6, 2.02);
  group.add(opening);
  group.userData.opening = opening;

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
      scene.fog.far  = 26; // 2026/12/10: 夜に主人公が霧率5割超になるため22→26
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
  // 2026/12/17: 前回のごほうび箱の進行が残っていたら捨てる
  if (typeof (window as any).resetCorridorRewardState === 'function') {
    (window as any).resetCorridorRewardState();
  }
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
  // 2026/12/14 修正(全ステージ点検): 2・3体目が南壁(z=15)の外に出ていた。
  // 壁の内側0.9で止め、重ならないよう横にもずらす。
  fieldPartyModels.forEach((m, i) => {
    m.position.set((i - 1) * 0.7, 0, Math.min(13 + 1.2 * (i + 1), pathLen / 2 - 0.9));
    // 入場時は仲間も奥(本殿)を向いた待機姿勢へそろえる
    m.rotation.x = 0;
    m.rotation.y = Math.PI;
  });

  if (typeof window.initShrineQuizzes === 'function') {
    window.initShrineQuizzes(stageNo);
  }
  // 2026/12/25修正(周AJ): 全問正解後に箱を選ぶ前に離脱・再読み込みした場合、
  // 同じ回廊へ入り直したら扉と箱を復元する(クイズのやり直しは不要)
  if (typeof (window as any).restoreCorridorRewardPending === 'function') {
    (window as any).restoreCorridorRewardPending(stageNo);
  }
}
window.setupShrineArena = setupShrineArena;

/**
 * 本殿の扉が光る包絡(2026/12/16 追加・モーション点検ループ23)。
 * 以前は発光強度0.8・点光源1.5が瞬時に付いていた。最終値・色は
 * 従来どおりで、環境時計(fieldEnvTimeSec)で約0.6秒かけて育てる
 * (会話・結果モーダル・縦持ちの間は環境時計が止まるため消費しない)。
 */
const SHRINE_SHINE_SEC = 0.6;
function shrineShine01(elapsedSec: number): number {
  const c = Math.max(0, Math.min(1, Math.max(0, elapsedSec) / SHRINE_SHINE_SEC));
  return c * c * (3 - 2 * c);
}
let shrineShineAnim: { startEnvSec: number; doorMat: any; fromIntensity: number; light: any } | null = null;
function shineShrineHonden(): void {
  if (!window.shrineHonden) return;
  // loop54: 同じ本殿へ重ねて呼ばれると点光源が積み重なって明るさが
  // 倍化し、光量も0から育て直して落ち込んでいた。光り済み・進行中は
  // 何もしない(0.6秒・最終の発光0.8/光量1.5は従来どおり)
  if (window.shrineHonden.userData.shineLight) return;
  const door = window.shrineHonden.userData.door;
  let doorMat: any = null;
  let fromIntensity = 0;
  if (door) {
    door.material.emissive.setHex(0xffaa00);
    doorMat = door.material;
    fromIntensity = typeof doorMat.emissiveIntensity === 'number' ? doorMat.emissiveIntensity : 0;
  }
  const light = new THREE.PointLight(0xffaa00, 0, 10);
  light.position.set(0, 2, 3);
  window.shrineHonden.add(light);
  window.shrineHonden.userData.shineLight = light;
  const envSec = (typeof fieldEnvTimeSec === 'function') ? fieldEnvTimeSec() : performance.now() / 1000;
  shrineShineAnim = { startEnvSec: envSec, doorMat, fromIntensity, light };
  updateShrineShine();
}
window.shineShrineHonden = shineShrineHonden;

function updateShrineShine(): void {
  if (!shrineShineAnim) return;
  const envSec = (typeof fieldEnvTimeSec === 'function') ? fieldEnvTimeSec() : performance.now() / 1000;
  const k = shrineShine01(envSec - shrineShineAnim.startEnvSec);
  if (shrineShineAnim.doorMat) {
    shrineShineAnim.doorMat.emissiveIntensity =
      shrineShineAnim.fromIntensity + (0.8 - shrineShineAnim.fromIntensity) * k;
  }
  if (shrineShineAnim.light) shrineShineAnim.light.intensity = 1.5 * k;
  if (k >= 1) shrineShineAnim = null;
}

/* ---------------------------------------------------------
   学びの回廊のごほうび箱 (2026/12/17 追加)
   全問正解で本殿の扉が横へ滑って開き、前に大きい箱・
   中くらいの箱・小さい箱が並ぶ。まっすぐ進んで近づくと
   選択モーダル(island-corridor.ts)が開く。
--------------------------------------------------------- */
let shrineDoorAnim: { startEnvSec: number; door: any } | null = null;
let corridorRewardBoxMeshes: any[] = [];

function openShrineDoor(): void {
  const honden = window.shrineHonden;
  if (!honden || !honden.userData.door || honden.userData.doorOpened) return;
  honden.userData.doorOpened = true;
  const door = honden.userData.door;
  const reduced = !!(window.matchMedia
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  if (reduced) { door.position.x = 1.5; return; }
  // 環境時計(fieldEnvTimeSec)は会話・縦持ちで止まるため、扉は実時間の
  // rAFで進める(結果モーダルを閉じた直後でも確実に開き切る)
  const start = performance.now();
  const tick = () => {
    if (!window.shrineHonden || window.shrineHonden.userData.door !== door) return;
    const k = Math.max(0, Math.min(1, (performance.now() - start) / 1100));
    door.position.x = 1.5 * (k * k * (3 - 2 * k));
    if (k < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
window.openShrineDoor = openShrineDoor;

function buildCorridorRewardChest(scale: number): any {
  const group = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x8a5a2b, roughness: 0.75, flatShading: true });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x5d3a17, roughness: 0.85, flatShading: true });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xd9a441, roughness: 0.35, metalness: 0.55,
    emissive: 0x664400, emissiveIntensity: 0.35, flatShading: true,
  });
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.62, 0.78), woodMat);
  base.position.y = 0.31;
  base.castShadow = true; base.receiveShadow = true;
  group.add(base);
  const lid = new THREE.Group();
  lid.position.set(0, 0.62, -0.39);
  const lidMesh = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.3, 0.84), darkMat);
  lidMesh.position.set(0, 0.15, 0.39);
  lidMesh.castShadow = true;
  lid.add(lidMesh);
  const lidBand = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.34, 0.88), goldMat);
  lidBand.position.set(0, 0.15, 0.39);
  lid.add(lidBand);
  group.add(lid);
  const band = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.66, 0.82), goldMat);
  band.position.y = 0.31;
  group.add(band);
  const lock = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.3, 0.1), goldMat);
  lock.position.set(0, 0.58, 0.43);
  group.add(lock);
  const glow = new THREE.PointLight(0xffc966, 0.55, 3.2);
  glow.position.set(0, 1.0, 0.4);
  group.add(glow);
  group.scale.setScalar(scale);
  group.userData.lid = lid;
  group.userData.glow = glow;
  group.userData.baseY = 0;
  return group;
}

function spawnCorridorRewardBoxes(): void {
  if (corridorRewardBoxMeshes.length) return;
  const defs = [
    { size: 'large', x: -1.95, z: -8.55, scale: 1.3 },
    { size: 'medium', x: 0, z: -8.85, scale: 1.0 },
    { size: 'small', x: 1.95, z: -8.55, scale: 0.72 },
  ];
  corridorRewardBoxMeshes = defs.map((d, i) => {
    const chest = buildCorridorRewardChest(d.scale);
    chest.position.set(d.x, 0, d.z);
    chest.userData.boxSize = d.size;
    chest.userData.phase = i * 1.7;
    if (window.scene) window.scene.add(chest);
    stageDecorations.push(chest);
    return chest;
  });
  window.corridorRewardBoxMeshes = corridorRewardBoxMeshes;
}
window.spawnCorridorRewardBoxes = spawnCorridorRewardBoxes;

/** 選んだ箱のふたを開ける(星5演出の間も見えるよう実時間rAFで進める) */
function openCorridorRewardBoxLid(size: string): void {
  const chest = corridorRewardBoxMeshes.find((c) => c.userData.boxSize === size);
  if (!chest || !chest.userData.lid) return;
  if (chest.userData.glow) chest.userData.glow.intensity = 1.6;
  const reduced = !!(window.matchMedia
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  if (reduced) { chest.userData.lid.rotation.x = -1.85; return; }
  const start = performance.now();
  const tick = () => {
    const k = Math.max(0, Math.min(1, (performance.now() - start) / 650));
    chest.userData.lid.rotation.x = -1.85 * (1 - Math.pow(1 - k, 3));
    if (k < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
window.openCorridorRewardBoxLid = openCorridorRewardBoxLid;

function updateCorridorRewardFx(): void {
  const envSec = (typeof fieldEnvTimeSec === 'function') ? fieldEnvTimeSec() : performance.now() / 1000;
  const chosen = (window as any).corridorChosenBoxSize as string | undefined;
  for (const chest of corridorRewardBoxMeshes) {
    const phase = chest.userData.phase || 0;
    chest.position.y = Math.max(0, Math.sin(envSec * 1.6 + phase)) * 0.045;
    if (chest.userData.glow) {
      chest.userData.glow.intensity = 0.45 + Math.sin(envSec * 2.4 + phase) * 0.18;
    }
    if (chosen && chest.userData.boxSize === chosen && chest.userData.lid) {
      const target = -1.85;
      chest.userData.lid.rotation.x += (target - chest.userData.lid.rotation.x) * 0.12;
      if (chest.userData.glow) chest.userData.glow.intensity = 1.6;
    }
  }
}

function updateShrineGateProximity(): void {
  updateShrineShine();
  updateCorridorRewardFx();
  if (currentMapMode !== 'corridor' || !shrineGates || shrineGates.length === 0) return;
  if (typeof window.dialogueOpen !== 'undefined' && window.dialogueOpen) return;

  // 2026/12/17: 全問正解後はまっすぐ進んで箱に近づくと選択が開く
  if (typeof (window as any).corridorRewardPending === 'function'
    && (window as any).corridorRewardPending()) {
    const p = window.player;
    if (p && p.position.z <= -7.3 && Math.abs(p.position.x) <= 3.2
      && typeof (window as any).openCorridorRewardBoxes === 'function') {
      (window as any).openCorridorRewardBoxes();
    }
    return;
  }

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
    console.warn('[reloadCurrentStage] setupStage' + stageNo + '（Floor1） が見つかりません。フィールドの雰囲気だけ復元します。');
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
  // 2026/12/13 修正(実機指摘): 東端・南端を素の定数 MAZE_COLS/MAZE_ROWS(常に9)で
  // 計算していたため、11x11等のステージでは東側・南側の部屋が「グリッド外」と判定され、
  // 渦の上に立ってもワープしなかった(ステージ13で再現)。cellToWorldX/Z と同じく
  // window.MAZE_COLS/MAZE_ROWS(ステージ別サイズ)で計算する。
  const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : MAZE_COLS;
  const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : MAZE_ROWS;
  const minX = cellToWorldX(0) - margin, maxX = cellToWorldX(cols - 1) + margin;
  const minZ = cellToWorldZ(0) - margin, maxZ = cellToWorldZ(rows - 1) + margin;
  return x >= minX && x <= maxX && z >= minZ && z <= maxZ;
}

/** 2026/11/11 追加: ゲート(ボスの間・階段)や回廊の入口に近い座標か。渦の設置/着地の候補から外す。 */
function isNearWarpKeepout(x: number, z: number, r: number = 3.0): boolean {
  if (bossGate && bossGate.x !== null && bossGate.z !== null && Math.hypot(x - bossGate.x, z - bossGate.z) < r) return true;
  return corridorEntrances.some(c => c.mesh && Math.hypot(x - c.mesh.position.x, z - c.mesh.position.z) < r);
}

/**
 * 2026/12/13 追加: 渦の行き先として実際に飛べる部屋の一覧。
 * 自分が今いる部屋・ゲート/回廊入口の近くの部屋を除き、安全な着地点が
 * 迷宮グリッド内にある部屋だけを返す。設置時と発火時で同じ判定を使うことで、
 * 「渦は見えるのに行き先が無くて一生発火しない」形を作らない。
 */
function mazeWarpDestinationRooms(fromX: number, fromZ: number): { room: MazeRoom; landing: { x: number; z: number } }[] {
  if (!currentMazeRooms) return [];
  const result: { room: MazeRoom; landing: { x: number; z: number } }[] = [];
  for (const rm of currentMazeRooms) {
    const wx = cellToWorldX(rm.centerC), wz = cellToWorldZ(rm.centerR);
    if (Math.hypot(wx - fromX, wz - fromZ) <= 1.0) continue;
    if (isNearWarpKeepout(wx, wz)) continue;
    const landing = findSafeWarpLanding(wx, wz);
    if (!landing || !isInsideMazeGrid(landing.x, landing.z)) continue;
    result.push({ room: rm, landing });
  }
  return result;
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
  const pool = currentMazeRooms.filter(rm => {
    if (rm === nearestStartRoom) return false;
    const wx = cellToWorldX(rm.centerC), wz = cellToWorldZ(rm.centerR);
    if (isNearWarpKeepout(wx, wz)) return false;
    // 2026/12/09 追加(Phase 0): 宝箱・敵などが確保済みの部屋中心には渦を置かない
    if (typeof currentPlacementLedger !== 'undefined' && currentPlacementLedger && currentPlacementLedger.isClaimed(rm.centerR, rm.centerC)) return false;
    // 2026/12/13 追加: 渦の判定範囲(r=1.1)の中に立てる場所があり、実際に飛べる行き先が
    // ある部屋にだけ置く(見えるのに踏めない/飛べない渦を作らない)。
    if (!isInsideMazeGrid(wx, wz)) return false;
    if (!isStandableFieldPoint(wx, wz) && !findStandablePointNear(wx, wz, 1.0)) return false;
    return mazeWarpDestinationRooms(wx, wz).length > 0;
  });
  if (!pool.length) return;
  const room = pool[Math.floor(Math.random() * pool.length)]!;
  if (typeof currentPlacementLedger !== 'undefined' && currentPlacementLedger) currentPlacementLedger.claim(room.centerR, room.centerC, 'warp');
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
  // 2026/12/13 変更: 安全な着地点がグリッド内にある部屋だけを候補にする
  // (以前は抽選後に着地チェックで落ちるとそのフレームは飛ばず、候補が全滅していると
  // 渦の上に立っても一生ワープしなかった)。
  const candidates = mazeWarpDestinationRooms(fromZone.x, fromZone.z);
  if (!candidates.length) return; // 安全な行き先が無ければ飛ばない
  const dest = candidates[Math.floor(Math.random() * candidates.length)]!;
  const dx = dest.landing.x;
  const dz = dest.landing.z;

  mazeWarpCooldownUntil = performance.now() + 1200;
  if (typeof window.showToast === 'function') window.showToast('渦に吸い込まれた');
  if (typeof SFX !== 'undefined' && SFX.warp) SFX.warp();
  player.position.set(dx, 0, dz);
  if (typeof fieldPartyModels !== 'undefined' && fieldPartyModels) {
    fieldPartyModels.forEach((m: any, i: number) => {
      // 2026/12/14 修正(全ステージ点検): 南へ最大2.2ずれると着地セルの
      // 南壁に食い込むことがあった。横並びで着地点のすぐ南にそろえる。
      m.position.set(dx + (i - 1) * 0.7, 0, dz + 1.0);
    });
  }
}

/** 渦のアニメーション更新+プレイヤーとの接触判定(毎フレーム呼び出す) */
function updateMazeWarpZones(dt: number = 0.016): void {
  if (currentMapMode !== 'stage' || isCurrentVillage) {
    if (mazeWarpZones.length) {
      // loop52: 村・場面切替で外すだけだと形状・素材が場面片付けまで
      // 残っていた。装飾リストからも外して同時に破棄する(判定は不変)
      mazeWarpZones.forEach(z => {
        if (!z.mesh) return;
        if (window.scene) window.scene.remove(z.mesh);
        if (typeof stageDecorations !== 'undefined') {
          stageDecorations = stageDecorations.filter(d => d !== z.mesh);
        }
        if (typeof disposeStageGeometry === 'function') disposeStageGeometry(z.mesh);
      });
      mazeWarpZones = [];
    }
    return;
  }
  trySpawnMazeWarpPortal();
  if (!mazeWarpZones.length) return;

  // 環境時計(dt積算)。実時間だと停止復帰で脈動の位相が跳ぶ(判定は不変)
  const t0 = (typeof fieldEnvTimeSec === 'function') ? fieldEnvTimeSec() : performance.now() / 1000;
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
  // 2026/12/13 追加(ステージ16刷新): トロッコ乗車中は渦で飛ばされない
  if ((window as any).stage16TrolleyRiding) return;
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
