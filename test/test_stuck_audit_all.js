const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { transformSync } = require('rolldown/experimental');

const repoRoot = path.join(__dirname, '..');
const htmlContent = fs.readFileSync(path.join(repoRoot, 'index.html'), 'utf8');

// src/main.ts から legacyScripts の一覧を抽出 (コメントを除去)
const mainTs = fs.readFileSync(path.join(repoRoot, 'src/main.ts'), 'utf8');
const scriptListMatch = mainTs.match(/const legacyScripts = \[([\s\S]*?)\];/);
if (!scriptListMatch) {
  console.error('legacyScripts not found in src/main.ts');
  process.exit(1);
}

const cleanedListStr = scriptListMatch[1].replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
const legacyScripts = cleanedListStr
  .split(',')
  .map(s => s.trim().replace(/['"]/g, ''))
  .filter(Boolean);

console.log(`[stuck-audit] ${legacyScripts.length}本のスクリプトを読み込んで、全ステージの詰みを点検します...\n`);

const dom = new JSDOM(htmlContent, {
  url: 'http://localhost:5173/',
  runScripts: 'dangerously',
  pretendToBeVisual: true,
});

const { window } = dom;

// 2026/12/10 追加: 配置の乱数を固定シードにして、実行ごとに結果が変わらないようにする。
// 村の飾りや迷宮生成は Math.random を使うため、無固定だと「たまに落ちる/再現できない」
// 形になる。シードは環境変数 STUCK_AUDIT_SEED で変えられる(別の配置でも点検できる)。
{
  let seedState = (Number(process.env.STUCK_AUDIT_SEED) || 20261210) >>> 0;
  window.Math.random = () => {
    seedState = (seedState + 0x6D2B79F5) >>> 0;
    let t = seedState;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ブラウザ環境モック
window.requestAnimationFrame = (fn) => setTimeout(() => fn(performance.now()), 16); // 2026/12/16 追随: rAFは時刻引数を渡す
window.cancelAnimationFrame = (id) => clearTimeout(id);
window.performance = performance;

// matchMedia モック
window.matchMedia = (query) => ({
  matches: false,
  media: query,
  onchange: null,
  addListener: () => {},
  removeListener: () => {},
  addEventListener: () => {},
  removeEventListener: () => {},
  dispatchEvent: () => false,
});

// AudioContext & HTMLMediaElement モック
const mockAudioParam = {
  value: 1,
  setValueAtTime: () => {},
  linearRampToValueAtTime: () => {},
  exponentialRampToValueAtTime: () => {},
};

window.AudioContext = class {
  createGain() { return { gain: mockAudioParam, connect: () => {} }; }
  createOscillator() { return { start: () => {}, stop: () => {}, connect: () => {}, frequency: mockAudioParam }; }
  createBufferSource() { return { start: () => {}, stop: () => {}, connect: () => {} }; }
};
window.webkitAudioContext = window.AudioContext;

window.HTMLMediaElement.prototype.play = () => Promise.resolve();
window.HTMLMediaElement.prototype.pause = () => {};
window.HTMLMediaElement.prototype.load = () => {};

// Image モック
window.Image = class {
  constructor() {
    this.src = '';
    setTimeout(() => { if (this.onload) this.onload(); }, 1);
  }
};

// Canvas 2D コンテキストの安全なスタブ
const originalGetContext = window.HTMLCanvasElement.prototype.getContext;
window.HTMLCanvasElement.prototype.getContext = function (type, ...args) {
  if (type === '2d') {
    return new Proxy({
      fillRect: () => {},
      clearRect: () => {},
      strokeRect: () => {},
      getImageData: () => ({ data: new Uint8ClampedArray(4) }),
      putImageData: () => {},
      createImageData: () => [],
      setTransform: () => {},
      drawImage: () => {},
      save: () => {},
      fillText: () => {},
      restore: () => {},
      beginPath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      closePath: () => {},
      stroke: () => {},
      fill: () => {},
      arc: () => {},
      measureText: () => ({ width: 10 }),
      transform: () => {},
      rect: () => {},
      clip: () => {},
    }, { get: (t, k) => (k in t ? t[k] : (typeof k === 'string' ? () => ({ addColorStop: () => {} }) : undefined)), set: (t, k, v) => { t[k] = v; return true; } });
  }
  return null;
};

let loadedCount = 0;
let errors = [];

// jsdom内のエラーを捕捉
window.addEventListener('error', (event) => {
  errors.push({ script: 'window.onerror', error: event.error || event.message });
  console.error(`  [WINDOW ERROR] ${event.message}`);
});

for (const relPath of legacyScripts) {
  const fullPath = path.join(repoRoot, relPath);
  if (!fs.existsSync(fullPath)) {
    errors.push({ script: relPath, error: 'File does not exist' });
    console.error(`  [MISSING] ${relPath}`);
    continue;
  }

  const rawCode = fs.readFileSync(fullPath, 'utf8');
  let jsCode = rawCode;
  if (relPath.endsWith('.ts')) {
    try {
      jsCode = transformSync(fullPath, rawCode).code;
    } catch (e) {
      errors.push({ script: relPath, error: `Transpile error: ${e.message}` });
      console.error(`  [TRANSPILE FAIL] ${relPath}: ${e.message}`);
      continue;
    }
  }

  try {
    const scriptEl = window.document.createElement('script');
    scriptEl.textContent = jsCode;
    window.document.head.appendChild(scriptEl);

    // Three.js 読み込み直後に WebGLRenderer を安全なモックに差し替える
    if (relPath.includes('three.min.js') && window.THREE) {
      window.THREE.WebGLRenderer = function(opts) {
        return {
          domElement: (opts && opts.canvas) || window.document.createElement('canvas'),
          setSize: () => {},
          setPixelRatio: () => {},
          getPixelRatio: () => 1,
          setClearColor: () => {},
          getClearColor: () => new window.THREE.Color(0),
          getClearAlpha: () => 1,
          render: () => {},
          dispose: () => {},
          shadowMap: { enabled: false },
          outputEncoding: 3001,
          capabilities: { isWebGL2: false },
          getSize: (target) => {
            if (target) { target.x = 800; target.y = 600; return target; }
            return { width: 800, height: 600 };
          },
          getDrawingBufferSize: (target) => {
            if (target) { target.x = 800; target.y = 600; return target; }
            return { width: 800, height: 600 };
          },
          setRenderTarget: () => {},
          getRenderTarget: () => null,
          clear: () => {},
          getContext: () => ({}),
        };
      };
    }

    loadedCount++;
  } catch (err) {
    errors.push({ script: relPath, error: err });
    console.error(`  [RUNTIME ERROR] ${relPath}`);
    console.error(`    ${err.stack || err.message}`);
  }
}




/* =========================================================
   全ステージ詰み点検 (2026/12/10 追加・ユーザーの実機指摘)
   「ステージ5以外にも村の配置しだいで詰むとかあるかもしれないね」への点検。
   既存の点検との分担:
   - 村の到達可能性: test_village_reach.js (村1回分の配置)
   - 家の退出・階段の高さ: test_house_stairs_stuck.js
   - 島スポーンと家具: test_placement_stuck_audit.js
   - 迷路の配置台帳: test_maze_placement.js
   ここでは未点検だった観点を足す:
   - 全ステージ(1〜17・101〜105)の1階と2階で、出現位置から
     ゲート・宝箱・調べる場所へ実際の当たり判定で歩けるか
   - 村の飾りはランダム配置のため、村ステージを複数回組み直して毎回歩けるか
   - 全ての村の家の中(入口→出口・カウンター・宝箱・村人)
   - 仲間(追従モデル)がプレイヤーの移動を塞がないこと
========================================================= */
const ev = (c) => window.eval(c);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
// 条件が満たされるまで状態を読み直して待つ(固定待ちの置き換え)。
// 上限を過ぎたら最後に読んだ状態を返し、呼び出し側の判定で失敗になる。
const waitFor = async (condFn, timeoutMs = 30000, intervalMs = 50) => {
  const t0 = Date.now();
  let last = condFn();
  while (!last.ok && Date.now() - t0 < timeoutMs) {
    await sleep(intervalMs);
    last = condFn();
  }
  return { ...last, waitedMs: Date.now() - t0 };
};
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

(async () => {
  ev('window.startOpeningSequence = function () {};');
  ev("for (const k in SFX) { if (typeof SFX[k] === 'function') SFX[k] = () => {}; }");
  ev('window.keys = window.keys || {};');
  ev('window.__blocked = (x, z) => collidesWithWalls(x, z, 0.4) || checkCollision(x, z, 0.5);');

  // 出現位置からBFSし、ゲート・宝箱・調べる場所・村人へ歩けるか調べる
  const auditField = (tag) => ev(`(() => {
    const sx = window.player.position.x, sz = window.player.position.z;
    const pts = [[sx, sz]];
    obstacles.forEach(o => pts.push([o.x, o.z]));
    (typeof mazeWallColliders !== 'undefined' ? mazeWallColliders : []).forEach(w => { pts.push([w.minX, w.minZ]); pts.push([w.maxX, w.maxZ]); });
    (typeof chests !== 'undefined' ? chests : []).forEach(c => pts.push([c.mesh.position.x, c.mesh.position.z]));
    (typeof vtTargets !== 'undefined' ? vtTargets : []).forEach(t => pts.push([t.x, t.z]));
    if (typeof bossGate !== 'undefined' && bossGate) pts.push([bossGate.x, bossGate.z]);
    let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
    pts.forEach(([x, z]) => { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); });
    minX -= 3; maxX += 3; minZ -= 3; maxZ += 3;
    const step = 0.3;
    const NX = Math.min(640, Math.round((maxX - minX) / step) + 1);
    const NZ = Math.min(640, Math.round((maxZ - minZ) / step) + 1);
    const idx = (x, z) => [Math.round((x - minX) / step), Math.round((z - minZ) / step)];
    const seen = new Uint8Array(NX * NZ);
    const [i0, j0] = idx(sx, sz);
    const q = [[i0, j0]]; seen[i0 * NZ + j0] = 1;
    while (q.length) {
      const [i, j] = q.pop();
      for (const [di, dj] of [[1,0],[-1,0],[0,1],[0,-1]]) {
        const a = i + di, b = j + dj;
        if (a < 0 || b < 0 || a >= NX || b >= NZ || seen[a * NZ + b]) continue;
        if (window.__blocked(minX + a * step, minZ + b * step)) continue;
        seen[a * NZ + b] = 1; q.push([a, b]);
      }
    }
    const reach = (x, z, r) => {
      const [ci, cj] = idx(x, z);
      const rad = Math.ceil(r / step);
      for (let a = Math.max(0, ci - rad); a <= Math.min(NX - 1, ci + rad); a++)
        for (let b = Math.max(0, cj - rad); b <= Math.min(NZ - 1, cj + rad); b++)
          if (seen[a * NZ + b] && Math.hypot(minX + a * step - x, minZ + b * step - z) <= r) return true;
      return false;
    };
    const probs = [];
    if (window.__blocked(sx, sz)) probs.push('出現位置が障害物の中');
    if (typeof bossGate !== 'undefined' && bossGate && !reach(bossGate.x, bossGate.z, 1.9)) probs.push('ゲートへ歩けない');
    // 2026/12/10 追加: 階段ゲートは確認ダイアログの出る上段(高さ2.0以上)まで
    // 立てることも見る。近くまで歩けるだけでは、丸い村で踊り場に届かず
    // ダイアログが出ない詰み(ステージ5実機報告)を見逃す。
    if (typeof bossGate !== 'undefined' && bossGate && bossGate.kind === 'stairs') {
      let topOk = false;
      for (let a = 0; a < NX && !topOk; a++) for (let b = 0; b < NZ; b++) {
        if (seen[a * NZ + b] && typeof window.stairsGateAtTop === 'function'
          && window.stairsGateAtTop(minX + a * step, minZ + b * step)) { topOk = true; break; }
      }
      if (!topOk) probs.push('階段の上段(確認が出る位置)へ歩けない');
    }
    // 家の中は入口からワープで入る別室なので、フィールド側の点検からは除く(家の中は別途点検)
    const roomCxs = [...new Set((typeof vtTargets !== 'undefined' ? vtTargets : []).filter(t => t.label === 'そとへ でる').map(t => t.x))];
    const inRoom = (x) => roomCxs.some(cx => Math.abs(x - cx) < 6);
    (typeof chests !== 'undefined' ? chests : []).forEach(c => {
      if (inRoom(c.mesh.position.x)) return;
      if (String(c.id).startsWith('hidden-')) return; // 隠し部屋はひび割れ壁経由(配置台帳側で検証済み)
      if (!reach(c.mesh.position.x, c.mesh.position.z, 1.3)) probs.push('宝箱へ歩けない: ' + c.id);
    });
    (typeof vtTargets !== 'undefined' ? vtTargets : []).forEach(t => { if (!inRoom(t.x) && !reach(t.x, t.z, Math.max(0.6, t.r - 0.1))) probs.push('調べる場所へ歩けない: ' + t.label); });
    (typeof villagerNPCs !== 'undefined' ? villagerNPCs : []).forEach((v, k) => { if (!inRoom(v.mesh.position.x) && !reach(v.mesh.position.x, v.mesh.position.z, 1.6)) probs.push('村人' + k + 'へ歩けない'); });
    return probs;
  })()`);

  // 2階は格子BFS(壁だけ)で入口→ゲート・宝箱・村人のセル到達を見る。
  // ボタン扉などの動的ギミックは配置台帳側(test_maze_placement)で検証済みのため、
  // ここでは「階段の先の配置自体が切り離されていないか」を見る。
  const auditFloor2Grid = () => ev(`(() => {
    const probs = [];
    const sx = window.player.position.x, sz = window.player.position.z;
    if (window.__blocked(sx, sz)) probs.push('階段の着地が障害物の中');
    const grid = (typeof currentMazeGrid !== 'undefined') ? currentMazeGrid : null;
    if (!grid || !grid.length) return probs.concat(['格子が取得できない']);
    const rows = grid.length, cols = grid[0].length;
    const start = worldToCell(sx, sz);
    const seen = new Set([start.r + ',' + start.c]);
    const q = [[start.r, start.c]];
    const DIRS = [[-1, 0, 'N', 'S'], [1, 0, 'S', 'N'], [0, -1, 'W', 'E'], [0, 1, 'E', 'W']];
    while (q.length) {
      const [r, c] = q.pop();
      for (const [dr, dc, w, ow] of DIRS) {
        const nr = r + dr, nc = c + dc;
        if (nr < 0 || nc < 0 || nr >= rows || nc >= cols || seen.has(nr + ',' + nc)) continue;
        if (grid[r][c].walls[w] || grid[nr][nc].walls[ow]) continue;
        seen.add(nr + ',' + nc); q.push([nr, nc]);
      }
    }
    const cellOk = (x, z) => { const cell = worldToCell(x, z); return seen.has(cell.r + ',' + cell.c); };
    if (typeof bossGate !== 'undefined' && bossGate && !cellOk(bossGate.x, bossGate.z)) probs.push('ゲートのセルへ到達できない');
    (typeof chests !== 'undefined' ? chests : []).forEach(c => { if (!String(c.id).startsWith('hidden-') && !cellOk(c.mesh.position.x, c.mesh.position.z)) probs.push('宝箱のセルへ到達できない: ' + c.id); });
    (typeof villagerNPCs !== 'undefined' ? villagerNPCs : []).forEach((v, k) => { if (!cellOk(v.mesh.position.x, v.mesh.position.z)) probs.push('村人' + k + 'のセルへ到達できない'); });
    return probs;
  })()`);

  // 2026/12/12 追加(実機指摘・壁の穴): 隠し部屋を壊した状態で、部屋の中から
  // 部屋外の帯(本体の壁の向こう側で部屋の外)へ歩けないかを見る。
  // 手作りマップ(9・10・12)は脇壁が本体の壁まで届かず幅2のすき間があった。
  // ステージ4の自立式は開けたフィールドに立つため帯の概念が無く対象外
  // (壁を越えられないことは test_hidden_rooms で固定)。
  const auditHiddenRoomBand = () => ev(`(() => {
    const probs = [];
    const rooms = (typeof window.getHiddenRoomsDebug === 'function') ? window.getHiddenRoomsDebug() : [];
    for (const room of rooms) {
      if (room.id === 'hidden-4-f0') continue;
      const dx = room.roomX - room.wallX, dz = room.roomZ - room.wallZ;
      const alongX = Math.abs(dx) >= Math.abs(dz);
      const dirSign = alongX ? Math.sign(dx) : Math.sign(dz);
      const entrance = alongX ? room.wallX : room.wallZ;
      const back = (alongX ? room.roomX : room.roomZ) + dirSign * 2;
      const lateralCenter = alongX ? room.roomZ : room.roomX;
      // ひび割れた壁のコライダーを一時的に外す(壊した状態)
      const colliders = (typeof mazeWallColliders !== 'undefined') ? mazeWallColliders : [];
      const idx = colliders.findIndex(c => room.wallX >= c.minX - 0.01 && room.wallX <= c.maxX + 0.01
        && room.wallZ >= c.minZ - 0.01 && room.wallZ <= c.maxZ + 0.01
        && (c.maxX - c.minX) <= 6.1 && (c.maxZ - c.minZ) <= 6.1
        && Math.min(c.maxX - c.minX, c.maxZ - c.minZ) <= 0.6);
      const removed = idx >= 0 ? colliders.splice(idx, 1)[0] : null;
      const step = 0.25;
      const minX = room.roomX - 8, maxX = room.roomX + 8, minZ = room.roomZ - 8, maxZ = room.roomZ + 8;
      const key = (x, z) => Math.round(x / step) + ',' + Math.round(z / step);
      const seen = new Set();
      const q = [];
      // 部屋の中央は宝箱・敵・回復スポットの障害物で塞がれていることがあるため、
      // 部屋の中で立てる点をすべて開始点にする
      for (let ox = -1.5; ox <= 1.51; ox += step) for (let oz = -1.5; oz <= 1.51; oz += step) {
        const x = room.roomX + ox, z = room.roomZ + oz;
        if (window.__blocked(x, z)) continue;
        const k = key(x, z);
        if (seen.has(k)) continue;
        seen.add(k); q.push([x, z]);
      }
      let leak = null, entranceOk = false;
      while (q.length) {
        const [x, z] = q.pop();
        const along = (alongX ? x : z) * dirSign;
        const entranceA = entrance * dirSign, backA = back * dirSign;
        const lateral = Math.abs((alongX ? z : x) - lateralCenter);
        if (along < entranceA - 1 && lateral < 2) entranceOk = true;
        if (!leak && along > entranceA + 0.6 && along < backA + 2 && (lateral > 2.6 || along > backA + 0.6)) {
          leak = '(' + x.toFixed(2) + ',' + z.toFixed(2) + ')';
        }
        for (const [ox, oz] of [[step, 0], [-step, 0], [0, step], [0, -step]]) {
          const nx = x + ox, nz = z + oz;
          if (nx < minX || nx > maxX || nz < minZ || nz > maxZ) continue;
          const k = key(nx, nz);
          if (seen.has(k) || window.__blocked(nx, nz)) continue;
          seen.add(k); q.push([nx, nz]);
        }
      }
      if (removed) colliders.splice(idx, 0, removed);
      if (leak) probs.push(room.id + ' 部屋外の帯へ出られる ' + leak);
      if (!entranceOk) probs.push(room.id + ' 入口から迷路側へ戻れない');
    }
    return probs;
  })()`);

  // 囲まれた迷路(2階・無限島)で、外周の壁の切れ目から外へ漏れないかを見る。
  // 出現位置からBFSし、壁コライダーの外接矩形+2の境界へ届いたら漏れ。
  const auditBoundaryLeak = () => ev(`(() => {
    const colliders = (typeof mazeWallColliders !== 'undefined') ? mazeWallColliders : [];
    if (!colliders.length) return ['壁コライダーが無い'];
    let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
    colliders.forEach(w => { minX = Math.min(minX, w.minX); maxX = Math.max(maxX, w.maxX); minZ = Math.min(minZ, w.minZ); maxZ = Math.max(maxZ, w.maxZ); });
    minX -= 2; maxX += 2; minZ -= 2; maxZ += 2;
    const sx = window.player.position.x, sz = window.player.position.z;
    const step = 0.3;
    const NX = Math.round((maxX - minX) / step) + 1, NZ = Math.round((maxZ - minZ) / step) + 1;
    const idx = (x, z) => [Math.round((x - minX) / step), Math.round((z - minZ) / step)];
    const seen = new Uint8Array(NX * NZ);
    const [i0, j0] = idx(sx, sz);
    const q = [[i0, j0]]; seen[i0 * NZ + j0] = 1;
    let leak = null;
    while (q.length) {
      const [i, j] = q.pop();
      if (i <= 1 || j <= 1 || i >= NX - 2 || j >= NZ - 2) { leak = '(' + (minX + i * step).toFixed(1) + ',' + (minZ + j * step).toFixed(1) + ')'; break; }
      for (const [di, dj] of [[1,0],[-1,0],[0,1],[0,-1]]) {
        const a = i + di, b = j + dj;
        if (a < 0 || b < 0 || a >= NX || b >= NZ || seen[a * NZ + b]) continue;
        if (window.__blocked(minX + a * step, minZ + b * step)) continue;
        seen[a * NZ + b] = 1; q.push([a, b]);
      }
    }
    return leak ? ['外周から漏れる ' + leak] : [];
  })()`);

  console.log('[全ステージ 1階]');
  for (const n of [1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,101,102,103,104,105]) {
    ev(`openedChestIds.clear(); if (typeof setupStage${n} === 'function') setupStage${n}(); else setupLateStageFloor1(${n});`);
    if (n === 101) {
      // 101の船は扉とバリケード(開閉できる壁)で区切られている。
      // 閉じた状態で扉・バリケードへ近づけることと、開けた状態で全域へ歩けることを分けて見る。
      const closed = auditField('S101-closed');
      const doorReach = ev(`(() => {
        const sx = window.player.position.x, sz = window.player.position.z;
        // 扉(0,12.5)とバリケード(-11,30)の手前まで歩けるか、簡易BFSで見る
        const step = 0.3, minX = -20, maxX = 20, minZ = -35, maxZ = 35;
        const NX = Math.round((maxX - minX) / step) + 1, NZ = Math.round((maxZ - minZ) / step) + 1;
        const idx = (x, z) => [Math.round((x - minX) / step), Math.round((z - minZ) / step)];
        const seen = new Uint8Array(NX * NZ);
        const [i0, j0] = idx(sx, sz); seen[i0 * NZ + j0] = 1;
        const q = [[i0, j0]];
        while (q.length) {
          const [i, j] = q.pop();
          for (const [di, dj] of [[1,0],[-1,0],[0,1],[0,-1]]) {
            const a = i + di, b = j + dj;
            if (a < 0 || b < 0 || a >= NX || b >= NZ || seen[a * NZ + b]) continue;
            if (window.__blocked(minX + a * step, minZ + b * step)) continue;
            seen[a * NZ + b] = 1; q.push([a, b]);
          }
        }
        const reach = (x, z, r) => { for (let a = 0; a < NX; a++) for (let b = 0; b < NZ; b++) { if (seen[a * NZ + b] && Math.hypot(minX + a * step - x, minZ + b * step - z) <= r) return true; } return false; };
        return { door: reach(0, 12.5, 2.2), barricade: reach(-11, 30, 2.2), spawnBlocked: window.__blocked(sx, sz) };
      })()`);
      check('ステージ101 船: 閉じた扉とバリケードへ近づける', doorReach.door && doorReach.barricade && !doorReach.spawnBlocked, JSON.stringify(doorReach));
      ev('if (typeof removeRemovableWallSegment === "function") { if (ship101DoorHandle) removeRemovableWallSegment(ship101DoorHandle); if (ship101BarricadeHandle) removeRemovableWallSegment(ship101BarricadeHandle); }');
    }
    const probs = auditField(`S${n}`);
    check(`ステージ${n} 1階: 出現位置から詰まずに歩ける`, probs.length === 0, probs.slice(0, 4).join(' / '));
    const hasF2 = ev(`typeof window.setupStage${n}Floor2 === 'function'`);
    if (hasF2) {
      ev(`setupStage${n}Floor2();`);
      const probs2 = auditFloor2Grid();
      check(`ステージ${n} 2階(階段の先): 配置が切り離されていない`, probs2.length === 0, probs2.slice(0, 4).join(' / '));
      const leak2 = auditBoundaryLeak();
      check(`ステージ${n} 2階: 壁の切れ目からマップ外へ出られない`, leak2.length === 0, leak2.join(' / '));
    }
  }

  console.log('[隠し部屋の壁の穴(全ステージ)]');
  // 隠し部屋がある全ステージの迷宮側を組み立て、壊した状態で帯へ出られないか見る
  for (const n of [1, 2, 3, 5, 6, 7, 8, 13]) {
    ev(`openedChestIds.clear(); setupStage${n}Floor1();`);
    const probs = auditHiddenRoomBand();
    check(`ステージ${n} 隠し部屋: 壊したあと部屋外の帯へ出られない`, probs.length === 0, probs.join(' / '));
  }
  for (const n of [9, 10, 11, 12]) {
    ev(`openedChestIds.clear(); setupStage${n}();`);
    const probs = auditHiddenRoomBand();
    check(`ステージ${n} 隠し部屋: 壊したあと部屋外の帯へ出られない`, probs.length === 0, probs.join(' / '));
  }
  for (const n of [14, 15, 16, 101, 102, 104]) {
    ev(`openedChestIds.clear(); setupLateStageFloor1(${n});`);
    const probs = auditHiddenRoomBand();
    check(`ステージ${n} 隠し部屋: 壊したあと部屋外の帯へ出られない`, probs.length === 0, probs.join(' / '));
  }

  console.log('[無限島の外周]');
  ev(`openedChestIds.add('stage-cleared:17'); beginInfiniteIslandRun(1);`);
  for (const floor of [1, 10, 20, 30]) {
    ev(`setupInfiniteFloor(${floor});`);
    const leak = auditBoundaryLeak();
    check(`無限島 ${floor}F: 壁の切れ目からマップ外へ出られない`, leak.length === 0, leak.join(' / '));
  }

  console.log('[村のランダム配置 ×8回]');
  for (const n of [1, 5, 6, 12, 13]) {
    let allOk = true; const details = [];
    for (let k = 0; k < 8; k++) {
      ev(`openedChestIds.clear(); setupStage${n}();`);
      const probs = auditField(`S${n}#${k}`);
      if (probs.length) { allOk = false; details.push(`#${k}: ${probs[0]}`); }
    }
    check(`ステージ${n} 村: 飾りの配置が変わっても詰まない`, allOk, details.join(' / '));
  }

  console.log('[丸い村の階段ゲート通過(ステージ5・13)]');
  // 2026/12/10 追加(ステージ5から進めない実機報告): 出現位置から実際の移動判定
  // (軸別移動・壁0.4/障害物0.5)で階段の上段まで歩き、確認ダイアログを開いて
  // 「はい」でダンジョンへ遷移できることまで通しで見る。
  for (const n of [5, 13]) {
    ev(`openedChestIds.clear(); setupStage${n}();`);
    const walk = ev(`(() => {
      const sx = window.player.position.x, sz = window.player.position.z;
      const step = 0.3, lim = 14.2, N = Math.round(lim * 2 / step) + 1;
      const idx = (x, z) => [Math.round((x + lim) / step), Math.round((z + lim) / step)];
      const seen = new Uint8Array(N * N);
      const parent = new Map();
      const [i0, j0] = idx(sx, sz); seen[i0 * N + j0] = 1;
      const q = [[i0, j0]];
      let topKey = null;
      while (q.length) {
        const [i, j] = q.shift();
        const x = i * step - lim, z = j * step - lim;
        if (window.stairsGateAtTop(x, z)) { topKey = i + ',' + j; break; }
        for (const [di, dj] of [[1,0],[-1,0],[0,1],[0,-1]]) {
          const a = i + di, b = j + dj;
          if (a < 0 || b < 0 || a >= N || b >= N || seen[a * N + b]) continue;
          if (window.__blocked(a * step - lim, b * step - lim)) continue;
          seen[a * N + b] = 1; parent.set(a + ',' + b, i + ',' + j); q.push([a, b]);
        }
      }
      if (!topKey) return { ok: false, why: '上段への経路が無い' };
      const pathPts = [];
      let key = topKey;
      while (key) { const [a, b] = key.split(',').map(Number); pathPts.push([a * step - lim, b * step - lim]); key = parent.get(key); }
      pathPts.reverse();
      // 経路に沿って実際の軸別移動で歩く
      let x = sx, z = sz;
      const canStand = (tx, tz, fx, fz) => !checkCollision(tx, tz, 0.5, fx, fz) && !collidesWithWalls(tx, tz, 0.4, fx, fz);
      for (const [tx, tz] of pathPts) {
        for (let guard = 0; guard < 40; guard++) {
          const dx = tx - x, dz = tz - z;
          if (Math.hypot(dx, dz) < 0.02) break;
          const mx = Math.max(-0.08, Math.min(0.08, dx));
          const mz = Math.max(-0.08, Math.min(0.08, dz));
          if (canStand(x + mx, z, x, z)) x += mx;
          if (canStand(x, z + mz, x, z)) z += mz;
        }
      }
      window.player.position.set(x, 0, z);
      const gateDist = Math.hypot(x - bossGate.x, z - bossGate.z);
      return {
        ok: window.stairsGateAtTop(x, z) && gateDist < 2.0,
        x, z, gateDist, height: window.stairsHeightAt(x, z),
        gateX: bossGate.x, gateZ: bossGate.z, gateKind: bossGate.kind,
      };
    })()`);
    check(`ステージ${n}: 出現位置から階段の上段まで実際に歩ける`, walk.ok, JSON.stringify(walk));
    const gateRef = ev(`(() => { window.__gateRef = bossGate; showGateConfirm(); return { promptOpen: bossGate.promptOpen, dialogOpen: window.confirmDialogOpen, message: document.getElementById('generic-confirm-message').textContent }; })()`);
    check(`ステージ${n}: 上段で確認ダイアログが開く`, gateRef.promptOpen && gateRef.dialogOpen && gateRef.message.includes('ダンジョンへ'), JSON.stringify(gateRef));
    ev(`document.getElementById('btn-generic-confirm-yes').click();`);
    // 2026/12/10 修正: 固定900ms待ちをやめ、遷移完了の条件が満たされるまで待つ。
    // 遷移は setTimeout(300ms)→rAF×2→1階の同期構築で、負荷時は完了まで
    // 0.9〜1.6秒かかる実測があり、固定待ちでは遷移前の状態を読んで落ちていた。
    // 待ち上限を過ぎても完了しなければ失敗として報告する(検証内容は不変)。
    const after = await waitFor(() => {
      const s = ev(`(() => ({ triggered: window.__gateRef.triggered, isVillage: window.isCurrentVillage, gateChanged: bossGate !== window.__gateRef, playerX: window.player.position.x, playerZ: window.player.position.z }))()`);
      return { ok: s.triggered && s.isVillage === false && s.gateChanged, ...s };
    }, 30000);
    check(`ステージ${n}: 「はい」で門を通過してダンジョンへ遷移する`, after.ok, JSON.stringify(after));
  }

  console.log('[全ての村の家の中]');
  for (const n of [1, 5, 6, 12, 13]) {
    ev(`openedChestIds.clear(); setupStage${n}();`);
    const interiors = ev(`(() => {
      const out = [];
      const step = 0.25;
      const rooms = [...new Set((typeof vtTargets !== 'undefined' ? vtTargets : []).filter(t => t.label === 'そとへ でる').map(t => t.x))];
      rooms.forEach(cx => {
        const sx = cx, sz = 1.6, lim = 6;
        const N = Math.round(lim * 2 / step) + 1;
        const seen = new Uint8Array(N * N), q = [];
        const idx = (x, z) => [Math.round((x - cx + lim) / step), Math.round((z + lim) / step)];
        const [i0, j0] = idx(sx, sz); seen[i0 * N + j0] = 1; q.push([i0, j0]);
        while (q.length) {
          const [i, j] = q.pop();
          for (const [di, dj] of [[1,0],[-1,0],[0,1],[0,-1]]) {
            const a = i + di, b = j + dj;
            if (a < 0 || b < 0 || a >= N || b >= N || seen[a * N + b]) continue;
            if (window.__blocked(a * step - lim + cx, b * step - lim)) continue;
            seen[a * N + b] = 1; q.push([a, b]);
          }
        }
        const reach = (x, z, r) => { for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) { if (seen[a * N + b] && Math.hypot(a * step - lim + cx - x, b * step - lim - z) <= r) return true; } return false; };
        (typeof vtTargets !== 'undefined' ? vtTargets : []).filter(t => Math.abs(t.x - cx) < 0.1 && t.x > 30).forEach(t => out.push({ what: t.label, ok: reach(t.x, t.z, t.r - 0.1) }));
        (typeof chests !== 'undefined' ? chests : []).filter(c => Math.abs(c.mesh.position.x - cx) < 6).forEach(c => out.push({ what: '宝箱:' + c.id, ok: reach(c.mesh.position.x, c.mesh.position.z, 1.3) }));
        (typeof villagerNPCs !== 'undefined' ? villagerNPCs : []).filter(v => Math.abs(v.mesh.position.x - cx) < 6).forEach(v => out.push({ what: '室内の人', ok: reach(v.mesh.position.x, v.mesh.position.z, 1.6) }));
      });
      return out;
    })()`);
    const bad = interiors.filter(i => !i.ok);
    check(`ステージ${n} 家の中: 入口から出口・宝箱・人へ歩ける`, bad.length === 0, bad.map(i => i.what).join(' / '));
  }

  console.log('[ステージ9 決戦アリーナ]');
  for (const n of [1, 2, 3, 4]) {
    ev(`setupStage9Arena(${n});`);
    const probs = auditField(`S9A${n}`);
    check(`ステージ9 アリーナ${n}: 出現位置から詰まずに歩ける`, probs.length === 0, probs.slice(0, 3).join(' / '));
  }

  console.log('[仲間の追従が塞がないか]');
  ev('openedChestIds.clear(); setupStage1();');
  const followerBlock = ev(`(() => {
    const sx = window.player.position.x, sz = window.player.position.z;
    const before = window.__blocked(sx + 1, sz);
    const models = (typeof fieldPartyModels !== 'undefined' ? fieldPartyModels : []);
    models.forEach(m => { if (m) { m.position.x = sx + 1; m.position.z = sz; } });
    const after = window.__blocked(sx + 1, sz);
    return { count: models.length, before, after };
  })()`);
  check('仲間が立っていても移動判定は変わらない(塞がない)', followerBlock.before === followerBlock.after, JSON.stringify(followerBlock));
  const mainSrc = fs.readFileSync(path.join(repoRoot, 'js', 'main.ts'), 'utf8');
  const cc = mainSrc.slice(mainSrc.indexOf('function checkCollision'), mainSrc.indexOf('function checkCollision') + 700);
  check('移動判定は障害物だけを見る(仲間・村人は対象外)', !cc.includes('fieldPartyModels') && !cc.includes('villagerNPCs'));
  check('敵は障害物に登録されない(狭い通路を塞ぎ続けない)', !/obstacles\.push\(\{[^}]*enemy/i.test(mainSrc) && !fs.readFileSync(path.join(repoRoot, 'js', 'maze-generate.ts'), 'utf8').includes('obstacles.push({ x: enemy'));

  console.log(`\n結果: ${passed} passed / ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
})();
