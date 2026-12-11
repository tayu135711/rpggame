// 移動の不変条件テスト(2026/12/12)
// 不具合3件(チョコの川北側ポケット/村の柵角/(3,2)滑り込み)の共通根として
// 「移動で入れるタイルは、移動で出られる」ことを全フィールド・全迷宮で保証する。
// 本テストは (A)全エリアの有向到達可能性(到達可能な全地点から出発点へ戻れる)
// (B)3件の再現地点のフレームシミュレーション脱出 (C)橋ゲート角の通行余裕
// (D)壁抜け・近道・上流移動が起きないこと (E)プリン跳躍・渦ワープの着地安全性
// (F)めり込み状態からの脱出救済(移動規則側の不変条件)を検証する。
// 修正前は C と F(救済関数なし)が FAIL する。
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { transformSync } = require('rolldown/experimental');
const repoRoot = path.resolve(__dirname, '..');
const htmlContent = fs.readFileSync(path.join(repoRoot, 'index.html'), 'utf8');
const mainTs = fs.readFileSync(path.join(repoRoot, 'src/main.ts'), 'utf8');
const m = mainTs.match(/const legacyScripts = \[([\s\S]*?)\];/);
const legacyScripts = m[1].replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '').split(',').map(s => s.trim().replace(/['"]/g, '')).filter(Boolean);
const dom = new JSDOM(htmlContent, { url: 'http://localhost:5173/', runScripts: 'dangerously', pretendToBeVisual: true });
const { window } = dom;
{
  let seedState = 20261212 >>> 0;
  window.Math.random = () => { seedState = (seedState + 0x6D2B79F5) >>> 0; let t = seedState; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
window.requestAnimationFrame = (fn) => setTimeout(fn, 16);
window.cancelAnimationFrame = (id) => clearTimeout(id);
window.performance = performance;
window.matchMedia = (q) => ({ matches: false, media: q, onchange: null, addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false });
const p = { value: 1, setValueAtTime: () => {}, linearRampToValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} };
window.AudioContext = class { createGain() { return { gain: p, connect: () => {} }; } createOscillator() { return { start: () => {}, stop: () => {}, connect: () => {}, frequency: p }; } createBufferSource() { return { start: () => {}, stop: () => {}, connect: () => {} }; } };
window.webkitAudioContext = window.AudioContext;
window.HTMLMediaElement.prototype.play = () => Promise.resolve();
window.HTMLMediaElement.prototype.pause = () => {};
window.HTMLMediaElement.prototype.load = () => {};
window.Image = class { constructor() { this.src = ''; setTimeout(() => { if (this.onload) this.onload(); }, 1); } };
window.HTMLCanvasElement.prototype.getContext = function (type) {
  if (type === '2d') return new Proxy({ fillRect: () => {}, clearRect: () => {}, strokeRect: () => {}, getImageData: () => ({ data: new Uint8ClampedArray(4) }), putImageData: () => {}, createImageData: () => [], setTransform: () => {}, drawImage: () => {}, save: () => {}, fillText: () => {}, restore: () => {}, beginPath: () => {}, moveTo: () => {}, lineTo: () => {}, closePath: () => {}, stroke: () => {}, fill: () => {}, arc: () => {}, measureText: () => ({ width: 10 }), transform: () => {}, rect: () => {}, clip: () => {} }, { get: (t, k) => (k in t ? t[k] : (typeof k === 'string' ? () => ({ addColorStop: () => {} }) : undefined)), set: (t, k, v) => { t[k] = v; return true; } });
  return null;
};
for (const relPath of legacyScripts) {
  const fullPath = path.join(repoRoot, relPath);
  if (!fs.existsSync(fullPath)) continue;
  const rawCode = fs.readFileSync(fullPath, 'utf8');
  let jsCode = rawCode;
  if (relPath.endsWith('.ts')) { try { jsCode = transformSync(fullPath, rawCode).code; } catch (e) { continue; } }
  try {
    const s = window.document.createElement('script'); s.textContent = jsCode; window.document.head.appendChild(s);
    if (relPath.includes('three.min.js') && window.THREE) {
      window.THREE.WebGLRenderer = function(opts) { return { domElement: (opts && opts.canvas) || window.document.createElement('canvas'), setSize: () => {}, setPixelRatio: () => {}, getPixelRatio: () => 1, setClearColor: () => {}, getClearColor: () => new window.THREE.Color(0), getClearAlpha: () => 1, render: () => {}, dispose: () => {}, shadowMap: { enabled: false }, outputEncoding: 3001, capabilities: { isWebGL2: false }, getSize: (t) => t ? (t.x = 800, t.y = 600, t) : { width: 800, height: 600 }, getDrawingBufferSize: (t) => t ? (t.x = 800, t.y = 600, t) : { width: 800, height: 600 }, setRenderTarget: () => {}, getRenderTarget: () => null, clear: () => {}, getContext: () => ({}) }; };
    }
  } catch (e) {}
}
const ev = (c) => window.eval(c);
ev('window.startOpeningSequence = function () {};');
ev("for (const k in SFX) { if (typeof SFX[k] === 'function') SFX[k] = () => {}; }");
ev('window.keys = window.keys || {};');

let passed = 0, failed = 0;
const check = (name, cond, detail) => {
  if (cond) { passed++; console.log('  [PASS] ' + name); }
  else { failed++; console.log('  [FAIL] ' + name + (detail ? ' — ' + detail : '')); }
};
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

ev(`
window.__mi = (() => {
  const allowed = (x, z) => typeof isFieldPositionAllowed !== 'function' || isFieldPositionAllowed(x, z);
  const canStandStrict = (x, z) => allowed(x, z) && !checkCollision(x, z, 0.5) && !collidesWithWalls(x, z, 0.4);
  const canStep = (x, z, fx, fz) => allowed(x, z) && !checkCollision(x, z, 0.5, fx, fz) && !collidesWithWalls(x, z, 0.4, fx, fz);
  const riverDriftAt = (x, z) => (typeof window.getChocoRiverDriftAt === 'function' ? window.getChocoRiverDriftAt(x, z) : null);
  const beltDriftAt = (x, z) => (typeof window.getStage6BeltDriftAt === 'function' ? window.getStage6BeltDriftAt(x, z) : null);
  const driftAt = (x, z, beltSign) => {
    const r = riverDriftAt(x, z);
    if (r) return r;
    const b = beltDriftAt(x, z);
    if (b) return beltSign < 0 ? { dx: -b.dx, dz: -b.dz } : b;
    return null;
  };
  const areaBounds = () => {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    const eat = (x, z) => { if (x < minX) minX = x; if (x > maxX) maxX = x; if (z < minZ) minZ = z; if (z > maxZ) maxZ = z; };
    for (const w of (typeof mazeWallColliders !== 'undefined' ? mazeWallColliders : [])) { eat(w.minX, w.minZ); eat(w.maxX, w.maxZ); }
    for (const o of (typeof obstacles !== 'undefined' ? obstacles : [])) { eat(o.x - o.r, o.z - o.r); eat(o.x + o.r, o.z + o.r); }
    if (window.player) eat(window.player.position.x, window.player.position.z);
    if (!isFinite(minX)) { minX = -16; maxX = 16; minZ = -16; maxZ = 16; }
    const pad = 1.2;
    return { minX: minX - pad, maxX: maxX + pad, minZ: minZ - pad, maxZ: maxZ + pad };
  };
  // 有向到達可能性監査: フレーム単位の軸ステップ+流れ(上流成分除去+漂流)で
  // 出発点から到達可能な全地点が、出発点(または落とし穴等の脱出口)へ戻れるか
  const auditArea = (step, beltSign) => {
    const STEP = step || 0.2;
    const b = areaBounds();
    const nx = Math.floor((b.maxX - b.minX) / STEP) + 1, nz = Math.floor((b.maxZ - b.minZ) / STEP) + 1;
    const idx = (i, j) => j * nx + i;
    const px = (i) => b.minX + i * STEP, pz = (j) => b.minZ + j * STEP;
    const stand = new Uint8Array(nx * nz);
    const fdx = new Float32Array(nx * nz), fdz = new Float32Array(nx * nz);
    const hasFlow = new Uint8Array(nx * nz);
    let hasBelt = false;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const x = px(i), z = pz(j), k = idx(i, j);
      if (!canStandStrict(x, z)) continue;
      stand[k] = 1;
      const d = driftAt(x, z, beltSign);
      if (d) { hasFlow[k] = 1; fdx[k] = d.dx; fdz[k] = d.dz; }
      if (beltDriftAt(x, z)) hasBelt = true;
    }
    const nearestStand = (x, z) => {
      const ci = Math.round((x - b.minX) / STEP), cj = Math.round((z - b.minZ) / STEP);
      for (let r = 0; r <= Math.ceil(2.0 / STEP); r++) {
        for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
          if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
          const i = ci + di, j = cj + dj;
          if (i < 0 || j < 0 || i >= nx || j >= nz) continue;
          if (stand[idx(i, j)]) return idx(i, j);
        }
      }
      return -1;
    };
    const spawnExact = window.player ? canStandStrict(window.player.position.x, window.player.position.z) : false;
    const spawn = window.player ? nearestStand(window.player.position.x, window.player.position.z) : -1;
    if (spawn < 0) return { trapped: -1, spawnOk: false, spawnExact, hasBelt, samples: [] };
    const edges = new Map(), rev = new Map();
    const addEdge = (a, c) => {
      if (a === c) return;
      if (!edges.has(a)) edges.set(a, []);
      edges.get(a).push(c);
      if (!rev.has(c)) rev.set(c, []);
      rev.get(c).push(a);
    };
    const dirs = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const a = idx(i, j); if (!stand[a]) continue;
      for (const [dx, dz] of dirs) {
        let vx = dx, vz = dz;
        let rd = null;
        if (hasFlow[a]) rd = { dx: fdx[a], dz: fdz[a] };
        else {
          const ti = i + dx, tj = j + dz;
          if (ti >= 0 && tj >= 0 && ti < nx && tj < nz && hasFlow[idx(ti, tj)]) rd = { dx: fdx[idx(ti, tj)], dz: fdz[idx(ti, tj)] };
        }
        if (rd) {
          const dot = vx * rd.dx + vz * rd.dz;
          if (dot < 0) { vx -= dot * rd.dx; vz -= dot * rd.dz; }
        }
        const sx = vx > 0.01 ? 1 : (vx < -0.01 ? -1 : 0);
        const sz = vz > 0.01 ? 1 : (vz < -0.01 ? -1 : 0);
        let ni = i, nj = j;
        if (sx !== 0 && ni + sx >= 0 && ni + sx < nx && stand[idx(ni + sx, nj)]) ni += sx;
        if (sz !== 0 && nj + sz >= 0 && nj + sz < nz && stand[idx(ni, nj + sz)]) nj += sz;
        // 漂流は入力移動より遅い(2.2対4.8)ため、入力辺には漂流の強制移動を
        // 含めない(下流端に張り付いた状態でも横移動で出られることが脱出条件)。
        // 漂流そのものは下の純漂流辺で到達可能性に含める。
        addEdge(a, idx(ni, nj));
      }
      if (hasFlow[a]) {
        const di = Math.abs(fdx[a]) >= Math.abs(fdz[a]) ? Math.sign(fdx[a]) : 0;
        const dj = di !== 0 ? 0 : Math.sign(fdz[a]);
        if (i + di >= 0 && i + di < nx && j + dj >= 0 && j + dj < nz && stand[idx(i + di, j + dj)]) addEdge(a, idx(i + di, j + dj));
      }
    }
    // 脱出口: 出発点 + 落とし穴(ふりだしへ戻る) + 隠し落とし穴⇔はしご(往復)
    const seeds = [spawn];
    const pitList = (typeof pitfalls !== 'undefined' ? pitfalls : []);
    for (const p of pitList) { const n = nearestStand(p.x, p.z); if (n >= 0) { seeds.push(n); addEdge(n, spawn); } }
    const hiddenList = (typeof hiddenPitfalls !== 'undefined' ? hiddenPitfalls : []);
    for (const p of hiddenList) {
      const n1 = nearestStand(p.x, p.z), n2 = nearestStand(p.landingX, p.landingZ);
      if (n1 >= 0 && n2 >= 0) { addEdge(n1, n2); addEdge(n2, n1); }
    }
    const ladderList = (typeof returnLadders !== 'undefined' ? returnLadders : []);
    for (const l of ladderList) {
      const n1 = nearestStand(l.x, l.z);
      const tx = (typeof l.targetX === 'number' ? l.targetX : l.x), tz = (typeof l.targetZ === 'number' ? l.targetZ : l.z);
      const n2 = nearestStand(tx, tz);
      if (n1 >= 0 && n2 >= 0) { addEdge(n1, n2); addEdge(n2, n1); }
    }
    const bfs = (starts, graph) => {
      const seen = new Uint8Array(nx * nz);
      const q = new Int32Array(nx * nz); let qh = 0, qt = 0;
      for (const s of starts) if (!seen[s]) { seen[s] = 1; q[qt++] = s; }
      while (qh < qt) { const cur = q[qh++]; const nbs = graph.get(cur); if (!nbs) continue; for (const nb of nbs) if (!seen[nb]) { seen[nb] = 1; q[qt++] = nb; } }
      return seen;
    };
    // スイッチゲート・扉: 到達可能なスイッチを押せば開く扉として扱う。
    // 開いた扉は開いたままになるため、開ける順序を固定点で求めてから脱出判定する。
    const gateEdgesPending = [];
    const collectGate = (collider, groupId, requiredCount) => {
      const cx = (collider.minX + collider.maxX) / 2, cz = (collider.minZ + collider.maxZ) / 2;
      const w = collider.maxX - collider.minX, d = collider.maxZ - collider.minZ;
      const n1 = w < d ? nearestStand(cx - 0.6, cz) : nearestStand(cx, cz - 0.6);
      const n2 = w < d ? nearestStand(cx + 0.6, cz) : nearestStand(cx, cz + 0.6);
      if (n1 >= 0 && n2 >= 0 && n1 !== n2) gateEdgesPending.push({ n1, n2, groupId, requiredCount });
    };
    const switchGateColliders = new Set();
    for (const g of (typeof switchGates !== 'undefined' ? switchGates : [])) {
      if (!g.handle || !g.handle.collider) continue;
      if (!mazeWallColliders.includes(g.handle.collider)) continue; // 開いている扉
      switchGateColliders.add(g.handle.collider);
      collectGate(g.handle.collider, g.groupId, g.requiredCount || 1);
    }
    // グリッド上は開いているのに壁がある辺 = パズル扉など(スイッチ登録なし)。
    // 扉の面まで到達できれば開けられるものとして扱う。
    if (typeof currentMazeGrid !== 'undefined' && currentMazeGrid && typeof worldToCell === 'function') {
      for (const w of mazeWallColliders) {
        if (switchGateColliders.has(w)) continue;
        const ww = w.maxX - w.minX, dd = w.maxZ - w.minZ;
        if (!(Math.abs(Math.min(ww, dd) - 0.5) < 0.01 && Math.abs(Math.max(ww, dd) - 5) < 0.01)) continue;
        const cx = (w.minX + w.maxX) / 2, cz = (w.minZ + w.maxZ) / 2;
        const p1 = ww < dd ? { x: cx - 0.6, z: cz } : { x: cx, z: cz - 0.6 };
        const p2 = ww < dd ? { x: cx + 0.6, z: cz } : { x: cx, z: cz + 0.6 };
        const c1 = worldToCell(p1.x, p1.z), c2 = worldToCell(p2.x, p2.z);
        if (!c1 || !c2 || (c1.r === c2.r && c1.c === c2.c)) continue;
        if (Math.abs(c1.r - c2.r) + Math.abs(c1.c - c2.c) !== 1) continue;
        const a = currentMazeGrid[c1.r] && currentMazeGrid[c1.r][c1.c];
        const b = currentMazeGrid[c2.r] && currentMazeGrid[c2.r][c2.c];
        if (!a || !b) continue;
        let open = false;
        if (c2.r === c1.r - 1) open = !a.walls.N && !b.walls.S;
        else if (c2.r === c1.r + 1) open = !a.walls.S && !b.walls.N;
        else if (c2.c === c1.c - 1) open = !a.walls.W && !b.walls.E;
        else if (c2.c === c1.c + 1) open = !a.walls.E && !b.walls.W;
        if (open) collectGate(w, null, 1);
      }
    }
    const buttons = (typeof switchButtons !== 'undefined' ? switchButtons : []).map(b => ({ node: nearestStand(b.x, b.z), groupId: b.groupId, pressed: !!b.pressed }));
    let fwd = bfs([spawn], edges);
    const openedGateIdx = new Set();
    let gateChanged = true;
    while (gateChanged) {
      gateChanged = false;
      const byGroup = new Map();
      gateEdgesPending.forEach((g, i) => {
        if (openedGateIdx.has(i)) return;
        const key = g.groupId === null ? ('solo' + i) : String(g.groupId);
        if (!byGroup.has(key)) byGroup.set(key, []);
        byGroup.get(key).push(i);
      });
      for (const [key, idxs] of byGroup) {
        const g0 = gateEdgesPending[idxs[0]];
        let canOpen = false;
        if (g0.groupId === null) {
          canOpen = idxs.some(i => fwd[gateEdgesPending[i].n1] || fwd[gateEdgesPending[i].n2]);
        } else {
          const reach = buttons.filter(b => String(b.groupId) === key && (b.pressed || (b.node >= 0 && fwd[b.node]))).length;
          canOpen = reach >= (g0.requiredCount || 1);
        }
        if (canOpen) {
          for (const i of idxs) {
            const g = gateEdgesPending[i];
            addEdge(g.n1, g.n2); addEdge(g.n2, g.n1);
            openedGateIdx.add(i);
          }
          gateChanged = true;
        }
      }
      if (gateChanged) fwd = bfs([spawn], edges);
    }
    const esc = bfs(seeds, rev);
    let trapped = 0; const samples = [];
    let fwdCount = 0, escCount = 0;
    for (let k = 0; k < nx * nz; k++) { if (fwd[k]) fwdCount++; if (esc[k]) escCount++; }
    const cuts = [];
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const k = idx(i, j);
      if (stand[k] && fwd[k] && !esc[k]) {
        trapped++;
        if (samples.length < 6) samples.push('(' + px(i).toFixed(1) + ',' + pz(j).toFixed(1) + ')');
        if (cuts.length < 8 && cuts.every(c0 => Math.abs(c0.i - i) > 12 || Math.abs(c0.j - j) > 12)) {
          for (const [dx, dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
            const ni = i + dx, nj = j + dz;
            if (ni < 0 || nj < 0 || ni >= nx || nj >= nz) continue;
            const n = idx(ni, nj);
            if (stand[n] && esc[n]) {
              const hasEdge = (edges.get(k) || []).includes(n);
              const outs = (edges.get(k) || []).map(e => '(' + px(e % nx).toFixed(1) + ',' + pz(Math.floor(e / nx)).toFixed(1) + ')').join(' ');
              cuts.push({ i, j, text: 'cut: trapped(' + px(i).toFixed(1) + ',' + pz(j).toFixed(1) + ',flow=' + hasFlow[k] + ') -> esc(' + px(ni).toFixed(1) + ',' + pz(nj).toFixed(1) + ',flow=' + hasFlow[n] + ') edge=' + hasEdge + ' outs=[' + outs + ']' });
              break;
            }
          }
        }
      }
    }
    const cut = cuts.map(c0 => c0.text).join(' ;; ');
    return { trapped, spawnOk: true, spawnExact, hasBelt, samples, fwdCount, escCount, cut, spawnXY: '(' + px(spawn % nx).toFixed(1) + ',' + pz(Math.floor(spawn / nx)).toFixed(1) + ')' };
  };
  // フレームシミュレーション: 入力を押し続けたときの実移動(軸ステップ+流れ)
  const frameSim = (sx, sz, dirX, dirZ, seconds, beltSign) => {
    const dt = 1 / 60, SPEED = 4.8, DRIFT = 2.2;
    let x = sx, z = sz;
    const l = Math.hypot(dirX, dirZ) || 1;
    const ix = dirX / l, iz = dirZ / l;
    const frames = Math.round(seconds / dt);
    for (let f = 0; f < frames; f++) {
      let vx = ix * SPEED, vz = iz * SPEED;
      const rd = driftAt(x, z, beltSign) ?? driftAt(x + vx * dt, z + vz * dt, beltSign);
      if (rd && typeof window.chocoRiverRemoveUpstreamComponent === 'function') {
        const adj = window.chocoRiverRemoveUpstreamComponent(vx, vz, rd); vx = adj.x; vz = adj.z;
      }
      if (canStep(x + vx * dt, z, x, z)) x += vx * dt;
      if (canStep(x, z + vz * dt, x, z)) z += vz * dt;
      const drift = driftAt(x, z, beltSign);
      if (drift) {
        if (canStep(x + drift.dx * DRIFT * dt, z, x, z)) x += drift.dx * DRIFT * dt;
        if (canStep(x, z + drift.dz * DRIFT * dt, x, z)) z += drift.dz * DRIFT * dt;
      }
    }
    return { x, z };
  };
  const distToAABB = (x, z, w) => {
    const cx = Math.max(w.minX, Math.min(x, w.maxX));
    const cz = Math.max(w.minZ, Math.min(z, w.maxZ));
    return Math.hypot(x - cx, z - cz);
  };
  const gateClearance = () => {
    const walls = (typeof mazeWallColliders !== 'undefined' ? mazeWallColliders : []);
    const gate = walls.find(w => Math.abs(w.minX + 2.75) < 0.01 && Math.abs(w.maxX + 2.25) < 0.01 && w.minZ > -2.6 && w.minZ < -1.9 && w.maxZ > 2.4 && w.maxZ < 2.6);
    if (!gate) return { found: false, clearance: -1 };
    let minD = Infinity;
    for (let x = -3; x <= 0; x += 0.01) minD = Math.min(minD, distToAABB(x, -3.15, gate));
    return { found: true, clearance: minD - 0.4, minZ: gate.minZ, maxZ: gate.maxZ };
  };
  const bridgeReach = (openGates) => {
    let removed = [];
    if (openGates) {
      removed = mazeWallColliders.filter(w => (Math.abs(w.minX + 2.75) < 0.01 && Math.abs(w.maxX + 2.25) < 0.01) || (Math.abs(w.minX - 2.25) < 0.01 && Math.abs(w.maxX - 2.75) < 0.01));
      mazeWallColliders = mazeWallColliders.filter(w => !removed.includes(w));
    }
    try {
      const STEP = 0.2, minX = -10, maxX = 10, minZ = -5, maxZ = 5;
      const nx = Math.floor((maxX - minX) / STEP) + 1, nz = Math.floor((maxZ - minZ) / STEP) + 1;
      const idx = (i, j) => j * nx + i;
      const px = (i) => minX + i * STEP, pz = (j) => minZ + j * STEP;
      const stand = new Uint8Array(nx * nz);
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) if (canStandStrict(px(i), pz(j))) stand[idx(i, j)] = 1;
      const si = Math.round((-5 - minX) / STEP), sj = Math.round((0 - minZ) / STEP);
      const ti = Math.round((5 - minX) / STEP), tj = sj;
      const seen = new Uint8Array(nx * nz); const q = [idx(si, sj)]; seen[idx(si, sj)] = 1;
      let qi = 0;
      while (qi < q.length) {
        const cur = q[qi++]; const ci = cur % nx, cj = Math.floor(cur / nx);
        for (const [dx, dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
          const ni = ci + dx, nj = cj + dz;
          if (ni < 0 || nj < 0 || ni >= nx || nj >= nz) continue;
          const n = idx(ni, nj);
          if (stand[n] && !seen[n]) { seen[n] = 1; q.push(n); }
        }
      }
      return !!seen[idx(ti, tj)];
    } finally {
      if (removed.length) mazeWallColliders = mazeWallColliders.concat(removed);
    }
  };
  const puddingCheck = () => {
    const list = (typeof puddingFloors !== 'undefined' ? puddingFloors : []);
    if (!list.length) return { count: 0, bad: [] };
    const bad = [];
    const player = window.player;
    const ox = player.position.x, oz = player.position.z;
    for (const pf of list) {
      for (const [dx, dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
        pf.armed = true;
        player.position.set(pf.x, 0, pf.z);
        const ok = window.triggerPuddingBounce(dx, dz);
        if (!ok) { bad.push('bounce不発(' + dx + ',' + dz + ')'); continue; }
        updatePuddingFloors(1);
        if (!canStandStrict(player.position.x, player.position.z)) bad.push('着地が立たない(' + dx + ',' + dz + ')@(' + player.position.x.toFixed(1) + ',' + player.position.z.toFixed(1) + ')');
      }
    }
    player.position.set(ox, 0, oz);
    return { count: list.length, bad };
  };
  const warpCheck = () => {
    const rooms = (typeof currentMazeRooms !== 'undefined' && currentMazeRooms) ? currentMazeRooms : [];
    if (rooms.length < 2) return { count: 0, bad: [] };
    if (typeof findSafeWarpLanding !== 'function') return { count: rooms.length, bad: ['findSafeWarpLandingなし'] };
    const bad = [];
    for (const rm of rooms) {
      const x = cellToWorldX(rm.centerC), z = cellToWorldZ(rm.centerR);
      const dest = findSafeWarpLanding(x, z);
      if (dest && !canStandStrict(dest.x, dest.z)) bad.push('着地が立たない@(' + dest.x.toFixed(1) + ',' + dest.z.toFixed(1) + ')');
    }
    return { count: rooms.length, bad };
  };
  const colliderSnapshot = () => (typeof mazeWallColliders !== 'undefined' ? mazeWallColliders : []).map(w => w.minX.toFixed(2) + ',' + w.minZ.toFixed(2)).join('|');
  return { auditArea, frameSim, gateClearance, bridgeReach, puddingCheck, warpCheck, colliderSnapshot, canStandStrict };
})();
`);

(async () => {
  // --- F: めり込み脱出救済(移動規則側の不変条件) ---
  console.log('[めり込み脱出救済]');
  ev('openedChestIds.clear(); setupStage1Floor1();');
  await sleep(30);
  const safeguard = ev(`(() => {
    if (typeof recoverFieldWedgeIfNeeded !== 'function') return { exists: false };
    const player = window.player;
    // 橋ゲート西壁の中(x=-2.5,z=0)にめり込んだ状態
    player.position.set(-2.5, 0, 0);
    const moved1 = recoverFieldWedgeIfNeeded(0.6, true, 0);
    const stand1 = window.__mi.canStandStrict(player.position.x, player.position.z);
    const pos1 = { x: player.position.x, z: player.position.z };
    // 立てる場所では発動しない
    player.position.set(-5, 0, 0);
    const moved2 = recoverFieldWedgeIfNeeded(0.6, true, 0);
    const pos2 = { x: player.position.x, z: player.position.z };
    // 入力なしでは発動しない
    player.position.set(-2.5, 0, 0);
    const moved3 = recoverFieldWedgeIfNeeded(0.6, false, 0);
    // 動けている間は発動しない
    const moved4 = recoverFieldWedgeIfNeeded(0.6, true, 0.05);
    return { exists: true, moved1, stand1, pos1, moved2, pos2, moved3, moved4 };
  })()`);
  check('めり込み脱出救済が存在する', safeguard.exists === true, JSON.stringify(safeguard));
  if (safeguard.exists) {
    check('壁にめり込んで入力しても動けない状態から立てる場所へ戻る', safeguard.moved1 === true && safeguard.stand1 === true, JSON.stringify(safeguard));
    check('立てる場所では救済が発動しない', safeguard.moved2 === false && Math.abs(safeguard.pos2.x + 5) < 0.01, JSON.stringify(safeguard));
    check('入力なし・移動中は救済が発動しない', safeguard.moved3 === false && safeguard.moved4 === false, JSON.stringify(safeguard));
  }

  // --- B/C/D: ステージ1・1階の再現地点 ---
  console.log('[ステージ1 1階 再現地点]');
  ev('openedChestIds.clear(); setupStage1Floor1();');
  await sleep(30);
  const gate = ev('window.__mi.gateClearance()');
  check('橋ゲート角の西脱出に0.5以上の余裕がある', gate.found && gate.clearance >= 0.5, JSON.stringify(gate));
  const riverEsc = ev('window.__mi.frameSim(1.85, -3.15, -1, 0, 5, 1)');
  check('再現1: 川(2,5)南東隅から西入力で脱出できる', riverEsc.x < -3.5, JSON.stringify(riverEsc));
  const riverUp = ev('window.__mi.frameSim(0, -3.15, 0, -1, 3, 1)');
  check('川では上流(北)へ進めない(設計意図の維持)', riverUp.z >= -3.2, JSON.stringify(riverUp));
  const cornerEsc = ev('window.__mi.frameSim(-3.15, -2.5, -1, -1, 2, 1)');
  check('再現3: 橋ゲート北西角から北西入力で脱出できる', cornerEsc.x < -4 || cornerEsc.z < -4, JSON.stringify(cornerEsc));
  const gateBlock = ev('window.__mi.frameSim(-5, 0, 1, 0, 3, 1)');
  check('スイッチ前は橋ゲートを壁抜けできない', gateBlock.x < -2.7, JSON.stringify(gateBlock));
  const reachClosed = ev('window.__mi.bridgeReach(false)');
  const reachOpen = ev('window.__mi.bridgeReach(true)');
  check('スイッチ前は橋を渡れない/開けば渡れる', reachClosed === false && reachOpen === true, 'closed=' + reachClosed + ' open=' + reachOpen);
  const pud = ev('window.__mi.puddingCheck()');
  check('プリンの床の跳躍着地が全方向で立てる', pud.count > 0 && pud.bad.length === 0, JSON.stringify(pud));

  // --- B: ステージ1村の再現地点 ---
  console.log('[ステージ1 村 再現地点]');
  ev('setupStage1();');
  await sleep(30);
  const villageEsc = ev('window.__mi.frameSim(13.29, -13.30, 0, 1, 3, 1)');
  check('再現2: 村の北東柵角から南入力で脱出できる', villageEsc.z > -5, JSON.stringify(villageEsc));

  // --- A: 全エリアの有向到達可能性 ---
  console.log('[全エリア到達可能性]');
  const areas = [
    ['S1村', 'setupStage1();', 0.1], ['S2村', 'setupStage2();', 0.1], ['S3村', 'setupStage3();', 0.1],
    ['S4フィールド', 'setupStage4();', 0.2], ['S5村', 'setupStage5();', 0.1], ['S6村', 'setupStage6();', 0.1],
    ['S7村', 'setupStage7();', 0.1], ['S8村', 'setupStage8();', 0.1],
    ['S9城', 'setupStage9();', 0.2], ['S9アリーナ', 'setupStage9Arena(1);', 0.2],
    ['S10祭壇', 'setupStage10();', 0.2], ['S11', 'setupStage11();', 0.2],
    ['S12村', 'setupStage12();', 0.1],
    ['S12部屋1', 'setupStage12Room1();', 0.2], ['S12部屋2', 'setupStage12Room2();', 0.2],
    ['S12部屋3', 'setupStage12Room3();', 0.2], ['S12部屋4', 'setupStage12Room4();', 0.2],
    ['S12部屋5', 'setupStage12Room5();', 0.2], ['S12部屋6', 'setupStage12Room6();', 0.2],
    ['S12ボス部屋', 'setupStage12BossArena();', 0.2],
    ['S13村', 'setupStage13();', 0.1], ['S14村', 'setupStage14();', 0.1],
    ['S15村', 'setupStage15();', 0.1], ['S16村', 'setupStage16();', 0.1], ['S17村', 'setupStage17();', 0.1],
    ['S1F1', 'setupStage1Floor1();', 0.2], ['S1F2', 'setupStage1Floor2();', 0.2],
    ['S2F1', 'setupStage2Floor1();', 0.2], ['S2F2', 'setupStage2Floor2();', 0.2],
    ['S3F1', 'setupStage3Floor1();', 0.2], ['S3F2', 'setupStage3Floor2();', 0.2],
    ['S5F1', 'setupStage5Floor1();', 0.2], ['S5F2', 'setupStage5Floor2();', 0.2],
    ['S6F1', 'setupStage6Floor1();', 0.2], ['S6F2', 'setupStage6Floor2();', 0.2],
    ['S7F1', 'setupStage7Floor1();', 0.2], ['S7F2', 'setupStage7Floor2();', 0.2],
    ['S8F1', 'setupStage8Floor1();', 0.2], ['S8F2', 'setupStage8Floor2();', 0.2],
    ['S13F1', 'setupStage13Floor1();', 0.2],
    ['S14F1', 'setupStage14Floor1();', 0.2], ['S15F1', 'setupStage15Floor1();', 0.2],
    ['S16F1', 'setupStage16Floor1();', 0.2], ['S17決戦ロード', 'setupStage17Floor1();', 0.2],
    ['S101難破船', 'setupStage101Floor1();', 0.2], ['S102倉庫', 'setupStage102Floor1();', 0.2],
    ['S103市場', 'setupStage103Floor1();', 0.2], ['S104宇宙', 'setupStage104Floor1();', 0.2],
    ['S105魚のうらみ', 'setupStage105Floor1();', 0.2],
    ['無限島1階', 'setupInfiniteFloor(1);', 0.2], ['無限島15階', 'setupInfiniteFloor(15);', 0.2],
    ['無限島30階', 'setupInfiniteFloor(30);', 0.2],
  ];
  for (const [label, setup, step] of areas) {
    try {
      ev('openedChestIds.clear(); ' + setup);
      await sleep(30);
      const a1 = ev(`window.__mi.auditArea(${step}, 1)`);
      check(label + ': 到達可能な全地点から戻れる', a1.spawnOk && a1.trapped === 0,
        'trapped=' + a1.trapped + ' spawnOk=' + a1.spawnOk + ' spawnExact=' + a1.spawnExact + ' spawn=' + a1.spawnXY + ' fwd=' + a1.fwdCount + ' esc=' + a1.escCount + ' ' + (a1.samples || []).join(' ') + ' ' + (a1.cut || ''));
      if (a1.hasBelt) {
        const a2 = ev(`window.__mi.auditArea(${step}, -1)`);
        check(label + ': ベルト逆回転でも戻れる', a2.spawnOk && a2.trapped === 0,
          'trapped=' + a2.trapped + ' ' + (a2.samples || []).join(' '));
      }
      // 動く壁があるフロアは壁を動かした状態でも確認する
      const snap1 = ev('window.__mi.colliderSnapshot()');
      ev('if (typeof updateMovingChocolateWalls === "function") updateMovingChocolateWalls(3);');
      const snap2 = ev('window.__mi.colliderSnapshot()');
      if (snap1 !== snap2) {
        const a3 = ev(`window.__mi.auditArea(${step}, 1)`);
        check(label + ': 動く壁の移動後も戻れる', a3.spawnOk && a3.trapped === 0,
          'trapped=' + a3.trapped + ' ' + (a3.samples || []).join(' '));
      }
      const warp = ev('window.__mi.warpCheck()');
      if (warp.count > 0) {
        check(label + ': 渦ワープの着地が立てる', warp.bad.length === 0, warp.bad.slice(0, 3).join(' / '));
      }
    } catch (e) { check(label + ': 到達可能な全地点から戻れる', false, 'ERROR ' + e.message); }
  }

  console.log('\n結果: ' + passed + ' passed / ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
})();
