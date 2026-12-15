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
window.requestAnimationFrame = (fn) => setTimeout(() => fn(performance.now()), 16); // 2026/12/16 追随: rAFは時刻引数を渡す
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
      const fx0 = x, fz0 = z;
      if (canStep(x + vx * dt, z, x, z)) x += vx * dt;
      if (canStep(x, z + vz * dt, x, z)) z += vz * dt;
      // 実ゲームと同じ斜め合算フォールバック(軸が両方止まっても斜め先が空いていれば進む)
      if (x === fx0 && z === fz0 && vx !== 0 && vz !== 0 && canStep(fx0 + vx * dt, fz0 + vz * dt, fx0, fz0)) { x = fx0 + vx * dt; z = fz0 + vz * dt; }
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
  // --- G: めり込みデッドロック(壁端点またぎ)からの脱出 ---
  const penAt = (x, z) => {
    let m = -Infinity;
    for (const w of (typeof mazeWallColliders !== 'undefined' ? mazeWallColliders : [])) m = Math.max(m, wallPenetrationDepth(w, x, z, 0.4));
    for (const o of (typeof obstacles !== 'undefined' ? obstacles : [])) m = Math.max(m, 0.5 + o.r - Math.hypot(x - o.x, z - o.z));
    return m;
  };
  // 実ゲームと同じ順序で救済を回す: 毎フレーム押し出し → 立てなければ安全装置
  const rescueSim = (sx, sz) => {
    const player = window.player;
    player.position.set(sx, 0, sz);
    for (let f = 0; f < 240; f++) {
      if (typeof depenetrateFieldPosition === 'function') depenetrateFieldPosition();
      if (canStandStrict(player.position.x, player.position.z)) break;
      if (f % 30 === 29 && typeof recoverFieldWedgeIfNeeded === 'function') recoverFieldWedgeIfNeeded(0.6, true, 0);
    }
    return { x: player.position.x, z: player.position.z, standable: canStandStrict(player.position.x, player.position.z) };
  };
  const escapeMax = (x, z) => {
    let best = 0;
    for (const [dx, dz] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]) {
      const q = frameSim(x, z, dx, dz, 1.5, 1);
      best = Math.max(best, Math.hypot(q.x - x, q.z - z));
    }
    return best;
  };
  // 壁の角・端点と丸障害物の周囲を走査し、めり込み位置から必ず脱出できるか調べる
  const scanOverlap = (maxTested) => {
    const cand = new Set();
    const add = (x, z) => cand.add(x.toFixed(2) + ',' + z.toFixed(2));
    for (const w of (typeof mazeWallColliders !== 'undefined' ? mazeWallColliders : [])) {
      for (const cx of [w.minX, w.maxX]) for (const cz of [w.minZ, w.maxZ]) {
        for (let dx = -0.6; dx <= 0.61; dx += 0.1) for (let dz = -0.6; dz <= 0.61; dz += 0.1) add(cx + dx, cz + dz);
      }
      const mx = (w.minX + w.maxX) / 2, mz = (w.minZ + w.maxZ) / 2;
      for (let d = -0.6; d <= 0.61; d += 0.1) { add(w.minX + d, mz); add(w.maxX + d, mz); add(mx, w.minZ + d); add(mx, w.maxZ + d); }
    }
    for (const o of (typeof obstacles !== 'undefined' ? obstacles : [])) {
      for (let a = 0; a < 16; a++) for (const rr of [0.3, 0.5, 0.7, 0.9]) add(o.x + Math.cos(a / 16 * Math.PI * 2) * rr, o.z + Math.sin(a / 16 * Math.PI * 2) * rr);
    }
    const pts = [...cand].map(k => k.split(',').map(Number)).filter(([x, z]) => penAt(x, z) > 0);
    const stride = Math.max(1, Math.floor(pts.length / (maxTested || 3000)));
    let tested = 0, failures = 0;
    const samples = [];
    for (let i = 0; i < pts.length; i += stride) {
      const [x, z] = pts[i];
      tested++;
      const r = rescueSim(x, z);
      const esc = r.standable ? escapeMax(r.x, r.z) : 0;
      if (!r.standable || esc < 1.0) {
        failures++;
        if (samples.length < 6) samples.push('(' + x.toFixed(2) + ',' + z.toFixed(2) + ') pen=' + penAt(x, z).toFixed(2) + ' stand=' + r.standable + ' esc=' + esc.toFixed(2));
      }
    }
    return { tested, failures, samples };
  };
  // 実ゲームの1フレーム(サブステップ+斜め合算+押し出し+安全装置)を再現する移動シミュレーション
  const stuckSim = (sx, sz, dirX, dirZ, seconds) => {
    const player = window.player;
    player.position.set(sx, 0, sz);
    const dt = 1 / 60, SPEED = 4.8;
    const l = Math.hypot(dirX, dirZ) || 1;
    const mx = (dirX / l) * SPEED * dt, mz = (dirZ / l) * SPEED * dt;
    const frames = Math.round(seconds / dt);
    for (let f = 0; f < frames; f++) {
      const prevX = player.position.x, prevZ = player.position.z;
      let nx = prevX, nz = prevZ;
      const subSteps = Math.max(1, Math.ceil(Math.max(Math.abs(mx), Math.abs(mz)) / 0.1));
      const subX = mx / subSteps, subZ = mz / subSteps;
      for (let s = 0; s < subSteps; s++) {
        const fromX = nx, fromZ = nz;
        if (canStep(nx + subX, nz, nx, nz)) nx += subX;
        if (canStep(nx, nz + subZ, nx, nz)) nz += subZ;
        if (nx === fromX && nz === fromZ && subX !== 0 && subZ !== 0 && canStep(fromX + subX, fromZ + subZ, fromX, fromZ)) { nx = fromX + subX; nz = fromZ + subZ; }
      }
      player.position.x = nx; player.position.z = nz;
      if (typeof depenetrateFieldPosition === 'function') depenetrateFieldPosition();
      if (typeof recoverFieldWedgeIfNeeded === 'function') recoverFieldWedgeIfNeeded(dt, true, Math.hypot(player.position.x - prevX, player.position.z - prevZ));
    }
    return { x: player.position.x, z: player.position.z, dist: Math.hypot(player.position.x - sx, player.position.z - sz) };
  };
  const bestEscape = (x, z) => {
    let best = 0;
    for (const [dx, dz] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]) {
      best = Math.max(best, stuckSim(x, z, dx, dz, 1.5).dist);
    }
    return best;
  };
  // 不変条件(不具合5再発型): 立てる到達可能地点では、少なくとも1方向は実際に移動できる
  const scanMobile = (maxTested) => {
    const cand = new Set();
    const add = (x, z) => cand.add(x.toFixed(2) + ',' + z.toFixed(2));
    for (const w of (typeof mazeWallColliders !== 'undefined' ? mazeWallColliders : [])) {
      for (const cx of [w.minX, w.maxX]) for (const cz of [w.minZ, w.maxZ]) {
        for (let dx = -0.7; dx <= 0.71; dx += 0.05) for (let dz = -0.7; dz <= 0.71; dz += 0.05) add(cx + dx, cz + dz);
      }
      const mx = (w.minX + w.maxX) / 2, mz = (w.minZ + w.maxZ) / 2;
      for (let d = -0.7; d <= 0.71; d += 0.05) { add(w.minX + d, mz); add(w.maxX + d, mz); add(mx, w.minZ + d); add(mx, w.maxZ + d); }
    }
    for (const o of (typeof obstacles !== 'undefined' ? obstacles : [])) {
      for (let a = 0; a < 24; a++) for (const rr of [0.7, 0.8, 0.9, 1.0]) add(o.x + Math.cos(a / 24 * Math.PI * 2) * rr, o.z + Math.sin(a / 24 * Math.PI * 2) * rr);
    }
    const pts = [...cand].map(k => k.split(',').map(Number)).filter(([x, z]) => canStandStrict(x, z));
    const stride = Math.max(1, Math.floor(pts.length / (maxTested || 1200)));
    let tested = 0, failures = 0;
    const samples = [];
    for (let i = 0; i < pts.length; i += stride) {
      const [x, z] = pts[i];
      tested++;
      const best = bestEscape(x, z);
      if (best < 0.5) {
        failures++;
        if (samples.length < 6) samples.push('(' + x.toFixed(2) + ',' + z.toFixed(2) + ') best=' + best.toFixed(2));
      }
    }
    return { tested, failures, samples };
  };
  return { auditArea, frameSim, gateClearance, bridgeReach, puddingCheck, warpCheck, colliderSnapshot, canStandStrict, penAt, rescueSim, escapeMax, scanOverlap, stuckSim, bestEscape, scanMobile };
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

  // --- G: めり込みデッドロック(不具合4)からの脱出 ---
  console.log('[めり込みデッドロック脱出]');
  ev('openedChestIds.clear(); setupStage1Floor1();');
  await sleep(30);
  const dep4 = ev(`(() => {
    const out = { exists: typeof depenetrateFieldPosition === 'function' };
    if (!out.exists) return out;
    const player = window.player;
    // 立てる場所では押し出しが発動しない
    player.position.set(-5, 0, 0);
    out.noopMoved = depenetrateFieldPosition();
    out.noopPos = { x: player.position.x, z: player.position.z };
    // 橋ゲート西壁に西側からめり込んだ状態: 西側へ押し戻される(壁抜けしない)
    player.position.set(-2.9, 0, 0);
    depenetrateFieldPosition();
    out.westSide = { x: player.position.x, stand: window.__mi.canStandStrict(player.position.x, player.position.z) };
    // 東側からめり込んだ状態: 東側へ押し戻される
    player.position.set(-2.1, 0, 0);
    depenetrateFieldPosition();
    out.eastSide = { x: player.position.x, stand: window.__mi.canStandStrict(player.position.x, player.position.z) };
    // 壁の中(中心)からでも立てる場所へ出られる
    const r = window.__mi.rescueSim(-2.5, 0);
    out.centerRescue = r;
    // スキャンで見つかったデッドロック地点(壁の角の内側)
    const r2 = window.__mi.rescueSim(27.35, 7.5);
    out.deadlockRescue = { standable: r2.standable, esc: r2.standable ? window.__mi.escapeMax(r2.x, r2.z) : 0, pen0: window.__mi.penAt(27.35, 7.5) };
    return out;
  })()`);
  check('めり込み押し出しが存在する', dep4.exists === true, JSON.stringify(dep4));
  if (dep4.exists) {
    check('立てる場所では押し出しが発動しない', dep4.noopMoved === false && Math.abs(dep4.noopPos.x + 5) < 0.01, JSON.stringify(dep4));
    check('壁の西側のめり込みは西側へ押し戻される(壁抜けしない)', dep4.westSide.stand === true && dep4.westSide.x < -2.75, JSON.stringify(dep4.westSide));
    check('壁の東側のめり込みは東側へ押し戻される(壁抜けしない)', dep4.eastSide.stand === true && dep4.eastSide.x > -2.25, JSON.stringify(dep4.eastSide));
    check('壁の中心からでも立てる場所へ出られる', dep4.centerRescue.standable === true, JSON.stringify(dep4.centerRescue));
    // 2026/12/12 追加(壁の穴の横展開): 救済(押し出し+安全装置)の移動先が
    // 壁の向こう側・マップ外にならないこと。壁の西半分にめり込んだら西側へ、
    // 東半分なら東側へ戻る(壁抜け・近道にならない)。
    const rescueSides = ev(`(() => {
      const west = window.__mi.rescueSim(-2.65, 0);
      const east = window.__mi.rescueSim(-2.35, 0);
      const player = window.player;
      player.position.set(-2.65, 0, 0);
      const movedW = recoverFieldWedgeIfNeeded(0.6, true, 0);
      const directWest = { x: player.position.x, moved: movedW, stand: window.__mi.canStandStrict(player.position.x, player.position.z) };
      player.position.set(-2.35, 0, 0);
      const movedE = recoverFieldWedgeIfNeeded(0.6, true, 0);
      const directEast = { x: player.position.x, moved: movedE, stand: window.__mi.canStandStrict(player.position.x, player.position.z) };
      return { west, east, directWest, directEast };
    })()`);
    check('救済: 壁の西半分のめり込みは西側へ戻る(壁抜けしない)', rescueSides.west.standable === true && rescueSides.west.x < -2.75, JSON.stringify(rescueSides.west));
    check('救済: 壁の東半分のめり込みは東側へ戻る(壁抜けしない)', rescueSides.east.standable === true && rescueSides.east.x > -2.25, JSON.stringify(rescueSides.east));
    check('救済: 安全装置だけでも西半分は西側へ戻る', rescueSides.directWest.stand === true && rescueSides.directWest.x < -2.75, JSON.stringify(rescueSides.directWest));
    check('救済: 安全装置だけでも東半分は東側へ戻る', rescueSides.directEast.stand === true && rescueSides.directEast.x > -2.25, JSON.stringify(rescueSides.directEast));
    check('デッドロック地点(27.35,7.5)から脱出して移動できる', dep4.deadlockRescue.standable === true && dep4.deadlockRescue.esc >= 1.0, JSON.stringify(dep4.deadlockRescue));
  }
  // --- 不具合5: 仲間の追従重なり(主人公の移動は仲間で塞がれない) ---
  ev(`window.__mi.followerSim = (sx, sz, fx, fz, dx, dz, sec) => {
    const saved = fieldPartyModels.slice();
    fieldPartyModels.length = 0;
    fieldPartyModels.push({ position: { x: fx, y: 0, z: fz }, rotation: { y: 0 }, userData: {}, id: 999001 });
    player.position.x = sx; player.position.z = sz;
    const frames = Math.round(sec * 60); const dt = 1 / 60;
    const canStepF = (x, z, fx2, fz2) => !checkCollision(x, z, 0.5, fx2, fz2) && !collidesWithWalls(x, z, 0.4, fx2, fz2);
    for (let i = 0; i < frames; i++) {
      updateFieldFollowers(dt);
      const prevX = player.position.x, prevZ = player.position.z;
      const l = Math.hypot(dx, dz) || 1;
      const mx = (dx / l) * PLAYER_SPEED * dt, mz = (dz / l) * PLAYER_SPEED * dt;
      const steps = Math.max(1, Math.ceil(Math.max(Math.abs(mx), Math.abs(mz)) / 0.1));
      const subX = mx / steps, subZ = mz / steps;
      let nx = prevX, nz = prevZ;
      for (let s = 0; s < steps; s++) {
        const fromX = nx, fromZ = nz;
        if (canStepF(nx + subX, nz, nx, nz)) nx += subX;
        if (canStepF(nx, nz + subZ, nx, nz)) nz += subZ;
        if (nx === fromX && nz === fromZ && subX !== 0 && subZ !== 0 && canStepF(fromX + subX, fromZ + subZ, fromX, fromZ)) { nx = fromX + subX; nz = fromZ + subZ; }
      }
      player.position.x = nx; player.position.z = nz;
      if (typeof depenetrateFieldPosition === 'function') depenetrateFieldPosition();
      if (typeof recoverFieldWedgeIfNeeded === 'function') recoverFieldWedgeIfNeeded(dt, (dx !== 0 || dz !== 0), Math.hypot(player.position.x - prevX, player.position.z - prevZ));
    }
    const f = fieldPartyModels[0];
    const out = { x: player.position.x, z: player.position.z, fx: f.position.x, fz: f.position.z, dist: Math.hypot(f.position.x - player.position.x, f.position.z - player.position.z) };
    fieldPartyModels.length = 0; for (const m of saved) fieldPartyModels.push(m);
    return out;
  };`);
  {
    const r = ev('window.__mi.followerSim(27.35, 7.5, 28.6, 7.5, -1, 0, 1.5)');
    const rEsc = ev(`window.__mi.escapeMax(${r.x}, ${r.z})`);
    const rStand = ev(`window.__mi.canStandStrict(${r.x}, ${r.z})`);
    check('不具合5再現: デッドロック地点で仲間が追従していても脱出して移動できる', rStand === true && rEsc >= 1.0, JSON.stringify(r) + ' esc=' + rEsc);
    check('不具合5: 脱出後に仲間が主人公と重なっていない', r.dist >= 0.4, JSON.stringify(r));
    const r2 = ev('window.__mi.followerSim(-5, 0, -5, 0, 0, 0, 0.5)');
    check('不具合5: 仲間が主人公にちょうど重なっても譲って離れる', r2.dist >= 0.4, JSON.stringify(r2));
    const east = ev('window.__mi.followerSim(-10, 0, -11.3, 0, 1, 0, 1)');
    const west = ev(`window.__mi.followerSim(${east.x}, ${east.z}, ${east.fx}, ${east.fz}, -1, 0, 1.5)`);
    check('不具合5: 通路で反転しても仲間が主人公の移動を塞がない', west.x <= east.x - 2.0, JSON.stringify({ east, west }));
    check('不具合5: 反転後も仲間が主人公と重なっていない', west.dist >= 0.4, JSON.stringify(west));
  }
  // --- 不具合5再発型: 立てるが移動先判定と接触条件で全方向止まるシール ---
  {
    const seal = ev(`(() => {
      const savedWalls = mazeWallColliders.slice();
      const savedObs = obstacles.slice();
      // 主人公(0,0)は立てるが、東・北は壁面まで0.01、西・南は丸障害物まで0.01のシール
      // (0.02刻みの移動でも全方向止まる幅。脱出は南西の隙間を通る救済経路のみ)
      mazeWallColliders.push({ minX: 0.41, maxX: 0.91, minZ: -2, maxZ: 2 });
      mazeWallColliders.push({ minX: -2, maxX: 2, minZ: -0.91, maxZ: -0.41 });
      obstacles.push({ x: -0.91, z: 0, r: 0.4 });
      obstacles.push({ x: 0, z: 0.91, r: 0.4 });
      const stand = window.__mi.canStandStrict(0, 0);
      const pen = window.__mi.penAt(0, 0);
      const best = window.__mi.bestEscape(0, 0);
      const fol = window.__mi.followerSim(0, 0, -0.55, 0, 1, 0, 2);
      mazeWallColliders.length = 0; for (const w of savedWalls) mazeWallColliders.push(w);
      obstacles.length = 0; for (const o of savedObs) obstacles.push(o);
      return { stand, pen, best, folDist: Math.hypot(fol.x, fol.z), folSep: fol.dist };
    })()`);
    check('不具合5再発型: シール地点は立てる(めり込みなし)', seal.stand === true && seal.pen <= 0, JSON.stringify(seal));
    check('不具合5再発型: 全方向シールでも1方向へ実際に移動できる', seal.best >= 0.5, JSON.stringify(seal));
    check('不具合5再発型: 仲間が西を塞ぐ形でも脱出できる', seal.folDist >= 0.5, JSON.stringify(seal));
    check('不具合5再発型: 脱出後に仲間が主人公と重なっていない', seal.folSep >= 0.4, JSON.stringify(seal));
  }
  const scanAreas = [
    ['S1F1', 'setupStage1Floor1();'], ['S1F2', 'setupStage1Floor2();'],
    ['S3F1', 'setupStage3Floor1();'], ['S6F1', 'setupStage6Floor1();'],
    ['S6F2', 'setupStage6Floor2();'], ['S1村', 'setupStage1();'],
  ];
  for (const [label, setup] of scanAreas) {
    try {
      ev('openedChestIds.clear(); ' + setup);
      await sleep(30);
      const sc = ev('window.__mi.scanOverlap(3000)');
      check(label + ': 壁端点・角まわりのめり込み位置から全て脱出できる', sc.failures === 0,
        'tested=' + sc.tested + ' failures=' + sc.failures + ' ' + (sc.samples || []).join(' '));
    } catch (e) { check(label + ': 壁端点・角まわりのめり込み位置から全て脱出できる', false, 'ERROR ' + e.message); }
  }

  // --- ステージ3: 壁面に沿った滑りで食い込まない/食い込んでも脱出できる ---
  {
    ev('openedChestIds.clear(); setupStage3Floor1();');
    await sleep(30);
    const s3 = ev(`(() => {
      const walls = mazeWallColliders.filter(w => (w.maxZ - w.minZ) >= 4 && (w.maxX - w.minX) <= 0.6);
      if (!walls.length) return { found: false };
      const w = walls[0];
      const mz = (w.minZ + w.maxZ) / 2;
      // 西面の西0.5から南東へ滑る(壁面に沿って南へ)
      const slideSE = window.__mi.stuckSim(w.minX - 0.5, mz - 1.5, 1, 1, 2);
      const penSE = window.__mi.penAt(slideSE.x, slideSE.z);
      // 西面の西0.5から北東へ滑る
      const slideNE = window.__mi.stuckSim(w.minX - 0.5, mz + 1.5, 1, -1, 2);
      const penNE = window.__mi.penAt(slideNE.x, slideNE.z);
      // 壁面へ0.2食い込んだ状態からでも脱出できる
      const rescue = window.__mi.rescueSim(w.minX - 0.2, mz);
      const esc = rescue.standable ? window.__mi.bestEscape(rescue.x, rescue.z) : 0;
      return { found: true, penSE, penNE, slidSE: slideSE.z - (mz - 1.5), slidNE: (mz + 1.5) - slideNE.z, rescueStand: rescue.standable, esc };
    })()`);
    check('ステージ3: 壁面沿いの滑り(南東)で食い込まない', s3.found && s3.penSE <= 0.01 && s3.slidSE >= 1.0, JSON.stringify(s3));
    check('ステージ3: 壁面沿いの滑り(北東)で食い込まない', s3.found && s3.penNE <= 0.01 && s3.slidNE >= 1.0, JSON.stringify(s3));
    check('ステージ3: 壁面へ食い込んでも脱出して移動できる', s3.found && s3.rescueStand === true && s3.esc >= 0.5, JSON.stringify(s3));
  }
  // --- 戦闘復帰・再配置直後の仲間重なり(ステージ3 (2,2) 再現) ---
  {
    const br = ev(`(() => {
      const walls = mazeWallColliders.filter(w => (w.maxZ - w.minZ) >= 4 && (w.maxX - w.minX) <= 0.6);
      const w = walls[0];
      const mz = (w.minZ + w.maxZ) / 2;
      const px = w.minX - 0.5;
      // 戦闘復帰直後: 仲間が主人公の西0.2に重なって再配置された状態から東へ
      const east = window.__mi.followerSim(px - 2, mz, px - 2.2, mz, 1, 0, 1.5);
      // 重なりを減らす斜め移動(南西)が通る
      const diag = window.__mi.followerSim(px, mz, px - 0.2, mz, -1, 1, 1.5);
      // ワープ着地で壁へ食い込み+仲間がちょうど重なった状態から脱出できる
      const warp = window.__mi.followerSim(w.minX - 0.2, mz, w.minX - 0.2, mz, -1, 0, 2);
      return { eastDist: Math.hypot(east.x - (px - 2), east.z - mz), eastSep: east.dist,
               diagDist: Math.hypot(diag.x - px, diag.z - mz), diagSep: diag.dist,
               warpDist: Math.hypot(warp.x - (w.minX - 0.2), warp.z - mz), warpSep: warp.dist,
               warpStand: window.__mi.canStandStrict(warp.x, warp.z) };
    })()`);
    check('戦闘復帰直後: 仲間が重なっていても移動できる', br.eastDist >= 1.0, JSON.stringify(br));
    check('戦闘復帰直後: 仲間が重なったまま残らない', br.eastSep >= 0.4, JSON.stringify(br));
    check('戦闘復帰直後: 重なりを減らす斜め移動が通る', br.diagDist >= 0.5 && br.diagSep >= 0.4, JSON.stringify(br));
    check('再配置直後: 食い込み+仲間重なりでも脱出できる', br.warpStand === true && br.warpDist >= 0.5 && br.warpSep >= 0.4, JSON.stringify(br));
  }

  // --- 不具合5再発型: 立てる地点で全方向停止にならないこと ---
  for (const [label, setup] of scanAreas) {
    try {
      ev('openedChestIds.clear(); ' + setup);
      await sleep(30);
      const sc = ev('window.__mi.scanMobile(1200)');
      check(label + ': 立てる地点では少なくとも1方向へ実際に移動できる', sc.failures === 0,
        'tested=' + sc.tested + ' failures=' + sc.failures + ' ' + (sc.samples || []).join(' '));
    } catch (e) { check(label + ': 立てる地点では少なくとも1方向へ実際に移動できる', false, 'ERROR ' + e.message); }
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

  // --- 出現直後: 全ステージの出現地点で仲間が重なっていても動ける ---
  {
    const spawnSetups = [
      ['S1F1', 'setupStage1Floor1();'], ['S1F2', 'setupStage1Floor2();'],
      ['S2F1', 'setupStage2Floor1();'], ['S3F1', 'setupStage3Floor1();'],
      ['S3F2', 'setupStage3Floor2();'], ['S4村', 'setupStage4();'],
      ['S5F1', 'setupStage5Floor1();'], ['S6F1', 'setupStage6Floor1();'],
      ['S6F2', 'setupStage6Floor2();'], ['S7F1', 'setupStage7Floor1();'],
      ['S8F1', 'setupStage8Floor1();'], ['S9村', 'setupStage9();'],
      ['S10村', 'setupStage10();'], ['S11村', 'setupStage11();'],
      ['S12部屋1', 'setupStage12Room1();'], ['S13F1', 'setupStage13Floor1();'],
      ['S14F1', 'setupStage14Floor1();'], ['S15F1', 'setupStage15Floor1();'],
      ['S16F1', 'setupStage16Floor1();'], ['S1村', 'setupStage1();'],
    ];
    for (const [label, setup] of spawnSetups) {
      try {
        ev('openedChestIds.clear(); ' + setup);
        await sleep(30);
        const r = ev(`(() => {
          const px = player.position.x, pz = player.position.z;
          let best = 0, sepOk = true;
          for (const [dx, dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
            const out = window.__mi.followerSim(px, pz, px - 0.2, pz, dx, dz, 1.5);
            best = Math.max(best, Math.hypot(out.x - px, out.z - pz));
            if (out.dist < 0.4) sepOk = false;
          }
          return { best, sepOk, stand: window.__mi.canStandStrict(px, pz) };
        })()`);
        check(label + ': 出現直後に仲間が重なっていても1方向へ移動できる', r.best >= 0.5 && r.sepOk, JSON.stringify(r));
      } catch (e) { check(label + ': 出現直後に仲間が重なっていても1方向へ移動できる', false, 'ERROR ' + e.message); }
    }
  }



  console.log('\n結果: ' + passed + ' passed / ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
})();
