// チョコの川・村の柵角ポケット詰み防止テスト(2026/12/12)
// 不具合1: ステージ1・1階チョコの川の北側ポケットで脱出不能(実プレイ検証で確定)。
//   川セル(1,5)/(5,5)は同行に西出口が無く、脱出が下流端の南壁沿いを橋ゲート角まで
//   滑る経路だけに依存していた。対策として全川セルに同行の出口を持たせる。
// 不具合2: ステージ1村の北東の柵角で脱出不能(同検証で確定)。
//   松の木(12,-12)等と柵の間の通行幅が0.25しかなく、角のくぼみに入ると出られない。
//   対策として「壁・丸障害物との間に0以上0.5未満の細い隙間を作らない」配置規則を入れ、
//   柵際の木は通行幅0.9以上を確保できる位置まで内側へ寄せる。
// 本テストは (A)川セルの同行出口 (B)川の有向脱出解析 (C)村・迷宮の隙間幅監査
// (D)村の有向ポケット解析 を検証する。修正前は A と C が FAIL する。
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
  let seedState = 20261210 >>> 0;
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

// 共通ヘルパ(ウィンドウ内に定義)
ev(`
window.__fp = (() => {
  const allowed = (x, z) => typeof isFieldPositionAllowed !== 'function' || isFieldPositionAllowed(x, z);
  const canStandStrict = (x, z) => allowed(x, z) && !checkCollision(x, z, 0.5) && !collidesWithWalls(x, z, 0.4);
  const canStep = (x, z, fx, fz) => allowed(x, z) && !checkCollision(x, z, 0.5, fx, fz) && !collidesWithWalls(x, z, 0.4, fx, fz);
  const driftAt = (x, z) => window.getChocoRiverDriftAt(x, z) ?? (typeof window.getStage6BeltDriftAt === 'function' ? window.getStage6BeltDriftAt(x, z) : null);
  // 川セルの同行出口: セル中心から西/東へ直進して陸(川の外)へ出られるか
  const sameRowExit = (cx, cz) => {
    for (const dir of [-1, 1]) {
      let ok = true;
      for (let d = 0; d <= 6.0; d += 0.1) {
        const x = cx + dir * d;
        if (!canStandStrict(x, cz)) { ok = false; break; }
        if (d > 0 && !driftAt(x, cz)) return true;
      }
      if (ok) return true;
    }
    return false;
  };
  // 有向脱出解析: 流れ(上流成分除去+漂流)を踏まえた細格子グラフで詰み地点を数える
  const flowEscape = (rect) => {
    const STEP = 0.25, SPEED = 4.8, DRIFT = 2.2, DT = STEP / SPEED, pad = 22;
    const minX = rect.minX - pad, maxX = rect.maxX + pad, minZ = rect.minZ - pad, maxZ = rect.maxZ + pad;
    const nx = Math.floor((maxX - minX) / STEP) + 1, nz = Math.floor((maxZ - minZ) / STEP) + 1;
    const idx = (i, j) => j * nx + i;
    const px = (i) => minX + i * STEP, pz = (j) => minZ + j * STEP;
    const stand = new Uint8Array(nx * nz), isFlow = new Uint8Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      if (canStandStrict(px(i), pz(j))) { stand[idx(i, j)] = 1; if (driftAt(px(i), pz(j))) isFlow[idx(i, j)] = 1; }
    }
    const dirs = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
    const edges = new Map(), rev = new Map();
    const addEdge = (a, b) => { if (!edges.has(a)) edges.set(a, []); edges.get(a).push(b); if (!rev.has(b)) rev.set(b, []); rev.get(b).push(a); };
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const a = idx(i, j); if (!stand[a]) continue;
      const x = px(i), z = pz(j);
      for (const [dx, dz] of dirs) {
        let vx = dx, vz = dz; const l = Math.hypot(vx, vz); vx /= l; vz /= l;
        let velX = vx * SPEED, velZ = vz * SPEED;
        const rd = driftAt(x, z) ?? driftAt(x + velX * DT, z + velZ * DT);
        if (rd) { const adj = window.chocoRiverRemoveUpstreamComponent(velX, velZ, rd); velX = adj.x; velZ = adj.z; }
        let mx = x, mz = z;
        if (canStep(mx + velX * DT, mz, mx, mz)) mx += velX * DT;
        if (canStep(mx, mz + velZ * DT, mx, mz)) mz += velZ * DT;
        const drift = driftAt(mx, mz);
        if (drift) {
          let dnx = mx, dnz = mz;
          if (canStep(dnx + drift.dx * DRIFT * DT, dnz, dnx, dnz)) dnx += drift.dx * DRIFT * DT;
          if (canStep(dnx, dnz + drift.dz * DRIFT * DT, dnx, dnz)) dnz += drift.dz * DRIFT * DT;
          mx = dnx; mz = dnz;
        }
        const ti = Math.round((mx - minX) / STEP), tj = Math.round((mz - minZ) / STEP);
        if (ti < 0 || tj < 0 || ti >= nx || tj >= nz) continue;
        const b = idx(ti, tj);
        if (stand[b]) addEdge(a, b);
      }
    }
    const land = [];
    for (let k = 0; k < nx * nz; k++) if (stand[k] && !isFlow[k]) land.push(k);
    const bfs = (starts, graph) => { const seen = new Set(starts); const q = [...starts]; let qi = 0; while (qi < q.length) { const cur = q[qi++]; for (const nb of graph.get(cur) || []) if (!seen.has(nb)) { seen.add(nb); q.push(nb); } } return seen; };
    const fwd = bfs(land, edges), esc = bfs(land, rev);
    let trapped = 0; const cells = new Set();
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const k = idx(i, j);
      if (isFlow[k] && fwd.has(k) && !esc.has(k)) { trapped++; const c = worldToCell(px(i), pz(j)); cells.add(c.r + ',' + c.c); }
    }
    return { trapped, cells: [...cells].slice(0, 6) };
  };
  // 隙間幅監査: 丸障害物と壁/丸障害物の間の通行幅が [0, 0.5) の細い隙間を数える
  const gapAudit = () => {
    const bad = [];
    const obs = (typeof obstacles !== 'undefined' ? obstacles : []);
    const walls = (typeof mazeWallColliders !== 'undefined' ? mazeWallColliders : []);
    for (const o of obs) {
      for (const w of walls) {
        const dx = o.x - Math.max(w.minX, Math.min(o.x, w.maxX));
        const dz = o.z - Math.max(w.minZ, Math.min(o.z, w.maxZ));
        const passage = Math.hypot(dx, dz) - (o.r + 0.5) - 0.4;
        if (passage >= 0 && passage < 0.5) bad.push('壁隙間' + passage.toFixed(2) + '@(' + o.x.toFixed(1) + ',' + o.z.toFixed(1) + ')');
      }
    }
    for (let i = 0; i < obs.length; i++) for (let j = i + 1; j < obs.length; j++) {
      const a = obs[i], b = obs[j];
      const passage = Math.hypot(a.x - b.x, a.z - b.z) - (a.r + 0.5) - (b.r + 0.5);
      if (passage >= 0 && passage < 0.5) bad.push('障害物隙間' + passage.toFixed(2) + '@(' + a.x.toFixed(1) + ',' + a.z.toFixed(1) + ')');
    }
    return bad;
  };
  // 村の有向ポケット解析: 軸ステップ(緩和つき)の有向グラフで到達可能かつ戻れない地点を数える
  const pocketAudit = (bounds) => {
    const STEP = 0.1;
    const { minX, maxX, minZ, maxZ } = bounds;
    const nx = Math.floor((maxX - minX) / STEP) + 1, nz = Math.floor((maxZ - minZ) / STEP) + 1;
    const idx = (i, j) => j * nx + i;
    const px = (i) => minX + i * STEP, pz = (j) => minZ + j * STEP;
    const stand = new Uint8Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) if (canStandStrict(px(i), pz(j))) stand[idx(i, j)] = 1;
    const edges = new Map(), rev = new Map();
    const addEdge = (a, b) => { if (!edges.has(a)) edges.set(a, []); edges.get(a).push(b); if (!rev.has(b)) rev.set(b, []); rev.get(b).push(a); };
    const dirs = [[1,0],[-1,0],[0,1],[0,-1]];
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const a = idx(i, j); if (!stand[a]) continue;
      const x = px(i), z = pz(j);
      for (const [dx, dz] of dirs) {
        const ti = i + dx, tj = j + dz;
        if (ti < 0 || tj < 0 || ti >= nx || tj >= nz) continue;
        const b = idx(ti, tj);
        if (stand[b] && canStep(px(ti), pz(tj), x, z)) addEdge(a, b);
      }
    }
    const si = Math.round((window.player.position.x - minX) / STEP), sj = Math.round((window.player.position.z - minZ) / STEP);
    const start = idx(si, sj);
    const bfs = (starts, graph) => { const seen = new Set(starts); const q = [...starts]; let qi = 0; while (qi < q.length) { const cur = q[qi++]; for (const nb of graph.get(cur) || []) if (!seen.has(nb)) { seen.add(nb); q.push(nb); } } return seen; };
    const fwd = bfs([start], edges), esc = bfs([start], rev);
    let trapped = 0;
    for (let k = 0; k < nx * nz; k++) if (stand[k] && fwd.has(k) && !esc.has(k)) trapped++;
    return trapped;
  };
  // 局所ポケット窓: 各丸障害物の周囲±6で「入れるが戻れない」地点がないか
  const localPocketAudit = () => {
    const obs = (typeof obstacles !== 'undefined' ? obstacles : []);
    let trapped = 0; const spots = [];
    for (const o of obs) {
      const STEP = 0.1, R = 6;
      const minX = o.x - R, maxX = o.x + R, minZ = o.z - R, maxZ = o.z + R;
      const nx = Math.floor((maxX - minX) / STEP) + 1, nz = Math.floor((maxZ - minZ) / STEP) + 1;
      const idx = (i, j) => j * nx + i;
      const px = (i) => minX + i * STEP, pz = (j) => minZ + j * STEP;
      const stand = new Uint8Array(nx * nz);
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) if (canStandStrict(px(i), pz(j))) stand[idx(i, j)] = 1;
      const edges = new Map(), rev = new Map();
      const addEdge = (a, b) => { if (!edges.has(a)) edges.set(a, []); edges.get(a).push(b); if (!rev.has(b)) rev.set(b, []); rev.get(b).push(a); };
      const dirs = [[1,0],[-1,0],[0,1],[0,-1]];
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const a = idx(i, j); if (!stand[a]) continue;
        const x = px(i), z = pz(j);
        for (const [dx, dz] of dirs) {
          const ti = i + dx, tj = j + dz;
          if (ti < 0 || tj < 0 || ti >= nx || tj >= nz) continue;
          const b = idx(ti, tj);
          if (stand[b] && canStep(px(ti), pz(tj), x, z)) addEdge(a, b);
        }
      }
      const boundary = [];
      for (let i = 0; i < nx; i++) { if (stand[idx(i, 0)]) boundary.push(idx(i, 0)); if (stand[idx(i, nz - 1)]) boundary.push(idx(i, nz - 1)); }
      for (let j = 0; j < nz; j++) { if (stand[idx(0, j)]) boundary.push(idx(0, j)); if (stand[idx(nx - 1, j)]) boundary.push(idx(nx - 1, j)); }
      const bfs = (starts, graph) => { const seen = new Set(starts); const q = [...starts]; let qi = 0; while (qi < q.length) { const cur = q[qi++]; for (const nb of graph.get(cur) || []) if (!seen.has(nb)) { seen.add(nb); q.push(nb); } } return seen; };
      const fwd = bfs(boundary, edges), esc = bfs(boundary, rev);
      let t = 0;
      for (let k = 0; k < nx * nz; k++) if (stand[k] && fwd.has(k) && !esc.has(k)) t++;
      if (t > 0) { trapped += t; spots.push('(' + o.x.toFixed(1) + ',' + o.z.toFixed(1) + '):' + t); }
    }
    return { trapped, spots: spots.slice(0, 4) };
  };
  return { sameRowExit, flowEscape, gapAudit, pocketAudit, localPocketAudit, driftAt };
})();
`);

(async () => {
  // --- A/B: ステージ1・1階 チョコの川 ---
  console.log('[ステージ1 1階 チョコの川]');
  ev('openedChestIds.clear(); setupStage1Floor1();');
  const riverCells = ev(`(() => {
    const cells = [];
    for (const r of chocoRivers) {
      const cx = (r.minX + r.maxX) / 2;
      for (let z = r.minZ + 1; z <= r.maxZ - 1; z += 2.5) {
        const c = worldToCell(cx, z);
        cells.push({ r: c.r, c: c.c, x: cellToWorldX(c.c), z: cellToWorldZ(c.r) });
      }
    }
    return cells;
  })()`);
  const noExit = riverCells.filter(cell => !ev(`window.__fp.sameRowExit(${cell.x}, ${cell.z})`));
  check('全川セルに同行の出口がある(下流端の壁滑りに依存しない)', noExit.length === 0,
    '出口なし: ' + noExit.map(c => '(' + c.r + ',' + c.c + ')').join(' '));
  const esc1 = ev(`window.__fp.flowEscape({ minX: -2, maxX: 2, minZ: -17.5, maxZ: 17.5 })`);
  check('川に入っても脱出できる(有向解析で詰み地点なし)', esc1.trapped === 0, '詰み=' + esc1.trapped + ' cells=' + JSON.stringify(esc1.cells));

  // --- C/D: ステージ1 村 ---
  console.log('[ステージ1 村]');
  ev('setupStage1();');
  const gaps1 = ev('window.__fp.gapAudit()');
  check('村に細い隙間(0以上0.5未満)がない', gaps1.length === 0, gaps1.slice(0, 5).join(' / '));
  const pocket1 = ev('window.__fp.pocketAudit({ minX: -14, maxX: 14, minZ: -14, maxZ: 14 })');
  check('村に到達可能で戻れないポケットがない', pocket1 === 0, '詰み=' + pocket1);

  // --- 横展開: 他の村の隙間監査 ---
  console.log('[横展開 村]');
  for (const [label, fn] of [['S2村', 'setupStage2'], ['S3村', 'setupStage3'], ['S4村', 'setupStage4'], ['S5村', 'setupStage5'], ['S6村', 'setupStage6'], ['S7村', 'setupStage7'], ['S8村', 'setupStage8'], ['S9村', 'setupStage9'], ['S10村', 'setupStage10'], ['S12村', 'setupStage12'], ['S13村', 'setupStage13'], ['S17村', 'setupStage17']]) {
    try {
      ev(fn + '();');
      if (label === 'S4村') {
        // ステージ4は村ではなく海の島フィールド。岩は配置側の設計物なので
        // 隙間幅ではなくポケット有無で判定する
        const lp = ev('window.__fp.localPocketAudit()');
        check(label + ': 障害物周囲にポケットがない', lp.trapped === 0, '詰み=' + lp.trapped + ' ' + lp.spots.join(' '));
      } else {
        const gaps = ev('window.__fp.gapAudit()');
        check(label + ': 細い隙間がない', gaps.length === 0, gaps.slice(0, 3).join(' / '));
      }
    } catch (e) { check(label + ': 細い隙間がない', false, 'ERROR ' + e.message); }
  }

  // --- 小物の当たり判定登録: 壁との細い隙間を作る候補は登録されない ---
  console.log('[小物の当たり判定登録]');
  ev('openedChestIds.clear(); setupStage1Floor1();');
  const propUnit = ev(`(() => {
    // 東壁(x=2.25..2.75)の西0.3に置く候補: 通行幅 = (2.25-1.55) - (0.5+0.5) - 0.4 <0 ではなく
    // 中心x=0.9, r=0.5: 壁までの距離1.35, 通行幅=1.35-1.0-0.4=-0.05(閉じる)。
    // 中心x=0.6: 距離1.65, 通行幅=0.25(細い隙間) → 登録されてはいけない。
    // 中心x=-0.5: 距離2.75, 通行幅=1.35 → 登録されてよい。
    const before = obstacles.length;
    const added = window.addSafePropObstacles(
      [{ x: 0.6, z: -10, r: 0.5 }, { x: -0.5, z: -10, r: 0.5 }],
      [{ x: window.player.position.x, z: window.player.position.z }, { x: 0, z: -15 }, { x: 0, z: 15 }]
    );
    const hasSlit = obstacles.some(o => Math.abs(o.x - 0.6) < 0.01 && Math.abs(o.z + 10) < 0.01);
    const hasWide = obstacles.some(o => Math.abs(o.x + 0.5) < 0.01 && Math.abs(o.z + 10) < 0.01);
    return { added, hasSlit, hasWide, before };
  })()`);
  check('細い隙間を作る小物候補は当たり判定に登録されない', propUnit.hasSlit === false, JSON.stringify(propUnit));
  check('十分な幅のある小物候補は登録される', propUnit.hasWide === true, JSON.stringify(propUnit));

  // --- 横展開: 川のある迷宮フロアの脱出解析+ポケット監査 ---
  console.log('[横展開 迷宮]');
  const floors = [
    ['S2F1', 'setupStage2Floor1'], ['S2F2', 'setupStage2Floor2'],
    ['S3F1', 'setupStage3Floor1'], ['S3F2', 'setupStage3Floor2'],
    ['S5F2', 'setupStage5Floor2'], ['S6F1', 'setupStage6Floor1'], ['S6F2', 'setupStage6Floor2'],
    ['S7F2', 'setupStage7Floor2'], ['S8F1', 'setupStage8Floor1'], ['S8F2', 'setupStage8Floor2'],
    ['S11', 'setupStage11'], ['S13F1', 'setupStage13Floor1'],
    ['S14F1', 'setupStage14Floor1'], ['S15F1', 'setupStage15Floor1'],
  ];
  for (const [label, fn] of floors) {
    try {
      ev('openedChestIds.clear(); ' + fn + '();');
      await sleep(30); // 遅延登録される小物の当たり判定を待つ
      const rect = ev(`(() => {
        const rs = (typeof chocoRivers !== 'undefined' ? chocoRivers : []);
        if (!rs.length) return null;
        return { minX: Math.min(...rs.map(r => r.minX)), maxX: Math.max(...rs.map(r => r.maxX)), minZ: Math.min(...rs.map(r => r.minZ)), maxZ: Math.max(...rs.map(r => r.maxZ)) };
      })()`);
      if (rect) {
        const esc = ev(`window.__fp.flowEscape(${JSON.stringify(rect)})`);
        check(label + ': 川から脱出できる', esc.trapped === 0, '詰み=' + esc.trapped + ' cells=' + JSON.stringify(esc.cells));
      }
      const lp = ev('window.__fp.localPocketAudit()');
      check(label + ': 障害物周囲にポケットがない', lp.trapped === 0, '詰み=' + lp.trapped + ' ' + lp.spots.join(' '));
    } catch (e) { check(label, false, 'ERROR ' + e.message); }
  }

  console.log('\n結果: ' + passed + ' passed / ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
})();
