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

console.log(`[duo-distance] ${legacyScripts.length}本のスクリプトを読み込んで、仲良し2人組の距離を点検します...\n`);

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
   仲良し2人組の距離点検 (2026/12/11 追加・実機報告「どのステージでも離れ離れ」)
   原因: 相方(pairB)を開いた隣セルの中心寄りに置いていたため、通常でも3.9離れ、
   固定座標ステージでは前ステージのグリッドを引いて5.0まで開いていた。
   2人組は静止NPC(待機アニメは傾きだけ)で、徘徊・追跡では離れない。
   ここでは全ステージ・全階の実セットアップで、配置直後と待機更新を
   600フレーム回した後の距離が1.6以内であること、相方が壁・扉に
   食い込んでいないこと、相方へ歩いて近づけることを見る。
========================================================= */
const { loadActualFunction } = require('./actual_logic_loader');
const ev = (c) => window.eval(c);
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

// ---------- 配置ヘルパーの単体確認(実コード抽出) ----------
console.log('[配置ヘルパー]');
{
  const CELL = 5;
  const cell = (walls) => ({ visited: true, walls });
  const open = { N: false, S: false, E: false, W: false };
  const mkGrid = (wallsAt) => {
    const g = [];
    for (let r = 0; r < 3; r++) { g.push([]); for (let c = 0; c < 3; c++) g[r].push(cell({ ...open })); }
    g[1][1] = cell(wallsAt);
    return g;
  };
  const collidersFor = (walls) => {
    const cols = [];
    if (walls.E) cols.push({ minX: 2.25, maxX: 2.75, minZ: -2.5, maxZ: 2.5 });
    if (walls.W) cols.push({ minX: -2.75, maxX: -2.25, minZ: -2.5, maxZ: 2.5 });
    if (walls.S) cols.push({ minX: -2.5, maxX: 2.5, minZ: 2.25, maxZ: 2.75 });
    if (walls.N) cols.push({ minX: -2.5, maxX: 2.5, minZ: -2.75, maxZ: -2.25 });
    return cols;
  };
  const runCase = (label, walls, doors, ax = 0, az = 0, canUseCell = () => true, gridOverride = null) => {
    const clear = loadActualFunction('js/maze-generate.ts', 'pairPositionClearOfWalls', {
      mazeWallColliders: collidersFor(walls), nutritionDoors: doors,
    }).invoke;
    const choose = loadActualFunction('js/maze-generate.ts', 'chooseFriendlyPairPartnerPosition', {}).invoke;
    const grid = gridOverride || mkGrid(walls);
    const got = choose(ax, az, grid, 3, 3, CELL, (px, pz) => clear(px, pz, 0.7), canUseCell);
    check(`${label}: 距離1.6以内`, got.distance > 0 && got.distance <= 1.6, JSON.stringify(got));
    check(`${label}: 壁・扉に食い込まない`, clear(got.x, got.z, 0.7), JSON.stringify(got));
    return got;
  };
  runCase('東だけ開いた行き止まり', { N: true, S: true, E: false, W: true }, []);
  runCase('東の扉つき行き止まり', { N: true, S: true, E: false, W: true }, [{ x: 2.5, z: 0 }]);
  runCase('南北廊下', { N: false, S: false, E: true, W: true }, []);
  runCase('南東の角', { N: true, S: false, E: false, W: true }, []);
  runCase('全方向開いた部屋', { N: false, S: false, E: false, W: false }, []);
  runCase('隣セルが確保済みでも同じセルに並ぶ', { N: true, S: true, E: false, W: true }, [], 0, 0, () => false);
  runCase('セル端寄りの pairA', { N: false, S: false, E: false, W: false }, [], 1.8, 0);
  // 寸法の合わない古いグリッドは引かない(ステージ9で5.0開いた再現)
  const stale = mkGrid({ N: true, S: true, E: false, W: true });
  runCase('古いグリッド(寸法不一致)を引かない', { N: false, S: false, E: false, W: false }, [], -6, 4, () => true, stale);
  // 旧方式(隣セル中心寄り)との比較: 3.9離れていた
  const oldDist = Math.abs((5 - (CELL / 2 - 1.4)) - 0);
  check('旧方式は3.9離れていた(回帰の記録)', Math.abs(oldDist - 3.9) < 1e-9, String(oldDist));
  // どこにも置けない場合は壁に埋めず pairA の位置を返す
  {
    const choose = loadActualFunction('js/maze-generate.ts', 'chooseFriendlyPairPartnerPosition', {}).invoke;
    const got = choose(0, 0, mkGrid({ N: true, S: true, E: true, W: true }), 3, 3, CELL, () => false, () => true);
    check('置けない場合は壁に埋めない', got.x === 0 && got.z === 0 && got.distance === 0, JSON.stringify(got));
  }
}

// ---------- 実セットアップでの全ステージ・全階点検 ----------
console.log('[実セットアップ]');
ev('window.startOpeningSequence = function () {};');
ev("for (const k in SFX) { if (typeof SFX[k] === 'function') SFX[k] = () => {}; }");
ev('window.keys = window.keys || {};');
ev('window.__blocked = (x, z) => collidesWithWalls(x, z, 0.4) || checkCollision(x, z, 0.5);');

const readPairs = (stageNo) => ev(`(() => {
  const defs = (typeof MONSTER_DIALOGUES !== 'undefined') ? MONSTER_DIALOGUES[${stageNo}] : null;
  const pairs = (typeof villagerNPCs !== 'undefined' ? villagerNPCs : []).filter(v => typeof v.onDialogueComplete === 'function');
  return pairs.map((v, i) => {
    const def = defs && defs[i];
    const b = v.mesh.userData.friendlyPairPartner || null;
    return {
      aName: def ? def.pairA.name : '?', bName: def && def.pairB ? def.pairB.name : null,
      ax: v.mesh.position.x, az: v.mesh.position.z,
      bx: b ? b.position.x : null, bz: b ? b.position.z : null,
      dist: b ? Math.hypot(v.mesh.position.x - b.position.x, v.mesh.position.z - b.position.z) : null,
      bClear: b ? window.pairPositionClearOfWalls(b.position.x, b.position.z, 0.7) : null,
      bBlocked: b ? window.__blocked(b.position.x, b.position.z) : null,
    };
  });
})()`);

const reachPair = () => ev(`(() => {
  // グリッド迷路では格子BFSで見る(潮の橋など時間で開く仕掛けは格子上は開いている。
  // 台帳の到達保証と同じ基準)。手作りステージは当たり判定BFSで見る。
  const grid = (typeof currentMazeGrid !== 'undefined') ? currentMazeGrid : null;
  const cols = window.MAZE_COLS, rows = window.MAZE_ROWS;
  if (grid && grid.length === rows && grid[0] && grid[0].length === cols && typeof worldToCell === 'function') {
    const pairs0 = (typeof villagerNPCs !== 'undefined' ? villagerNPCs : []).filter(v => typeof v.onDialogueComplete === 'function');
    if (!pairs0.length) return { ok: false, why: 'ペアが無い' };
    const start = worldToCell(window.player.position.x, window.player.position.z);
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
    const v0 = pairs0[0];
    const b0 = v0.mesh.userData.friendlyPairPartner;
    return {
      ok: cellOk(v0.mesh.position.x, v0.mesh.position.z) && (!b0 || cellOk(b0.position.x, b0.position.z)),
      aReach: cellOk(v0.mesh.position.x, v0.mesh.position.z),
      bReach: b0 ? cellOk(b0.position.x, b0.position.z) : null,
      via: 'grid',
    };
  }
  const sx = window.player.position.x, sz = window.player.position.z;
  const pairs = (typeof villagerNPCs !== 'undefined' ? villagerNPCs : []).filter(v => typeof v.onDialogueComplete === 'function');
  if (!pairs.length) return { ok: false, why: 'ペアが無い' };
  const pts = [[sx, sz]];
  (typeof mazeWallColliders !== 'undefined' ? mazeWallColliders : []).forEach(w => { pts.push([w.minX, w.minZ]); pts.push([w.maxX, w.maxZ]); });
  pairs.forEach(v => { pts.push([v.mesh.position.x, v.mesh.position.z]); const b = v.mesh.userData.friendlyPairPartner; if (b) pts.push([b.position.x, b.position.z]); });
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
  const v = pairs[0];
  const b = v.mesh.userData.friendlyPairPartner;
  return {
    ok: reach(v.mesh.position.x, v.mesh.position.z, 1.6) && (!b || reach(b.position.x, b.position.z, 1.6)),
    aReach: reach(v.mesh.position.x, v.mesh.position.z, 1.6),
    bReach: b ? reach(b.position.x, b.position.z, 1.6) : null,
  };
})()`);

const seq = [
  ['S1F1', 1, 'setupStage1Floor1()'], ['S1F2', 1, 'setupStage1Floor2()', 'none'],
  ['S2F1', 2, 'setupStage2Floor1()'], ['S2F2', 2, 'setupStage2Floor2()', 'none'],
  ['S3F1', 3, 'setupStage3Floor1()'], ['S3F2', 3, 'setupStage3Floor2()'],
  ['S4', 4, 'setupStage4()'],
  ['S5F1', 5, 'setupStage5Floor1()', 'solo'], ['S5F2', 5, 'setupStage5Floor2()', 'solo'],
  ['S6F1', 6, 'setupStage6Floor1()'], ['S6F2', 6, 'setupStage6Floor2()'],
  ['S7F1', 7, 'setupStage7Floor1()'], ['S7F2', 7, 'setupStage7Floor2()'],
  ['S8F1', 8, 'setupStage8Floor1()'], ['S8F2', 8, 'setupStage8Floor2()'],
  ['S9A1', 9, 'setupStage9Arena(1)'],
  ['S10', 10, 'setupStage10()', 'solo'], ['S11', 11, 'setupStage11()'],
  ['S12R1', 12, 'setupStage12Room1()'], ['S13F1', 13, 'setupStage13Floor1()'],
  ['S14', 14, 'setupLateStageFloor1(14)'], ['S15', 15, 'setupLateStageFloor1(15)'], ['S16', 16, 'setupLateStageFloor1(16)'],
  ['S101', 101, 'setupLateStageFloor1(101)'], ['S102', 102, 'setupLateStageFloor1(102)'], ['S104', 104, 'setupLateStageFloor1(104)'],
];
for (const [label, st, call, kind] of seq) {
  ev(`openedChestIds.clear(); ${call}`);
  const pairs = readPairs(st);
  if (kind === 'none') {
    check(`${label}: ペア配置なしの階である(従来どおり)`, pairs.length === 0, JSON.stringify(pairs));
    continue;
  }
  check(`${label}: ペアが1組いる`, pairs.length === 1, JSON.stringify(pairs));
  if (pairs.length !== 1) continue;
  const p = pairs[0];
  if (kind === 'solo') {
    check(`${label}: 1人NPC(相方なし)である`, p.bName === null && p.dist === null, JSON.stringify(p));
  } else {
    check(`${label}: 配置直後の距離が1.6以内`, p.dist !== null && p.dist <= 1.6, JSON.stringify(p));
    check(`${label}: 相方が壁・扉に食い込んでいない`, p.bClear === true && p.bBlocked === false, JSON.stringify(p));
  }
  let reach = reachPair();
  if (!reach.ok && st === 101) {
    // 船室の扉は甲板の敵を倒すと開く。開けた状態で近づけることを見る
    ev('if (typeof removeRemovableWallSegment === "function" && ship101DoorHandle) removeRemovableWallSegment(ship101DoorHandle);');
    reach = reachPair();
  }
  check(`${label}: ペアへ歩いて近づける`, reach.ok, JSON.stringify(reach));
  // 待機更新を600フレーム回しても離れない(2人組は静止NPC)
  ev('for (let i = 0; i < 600; i++) { if (typeof updateVillagerIdle === "function") updateVillagerIdle(1 / 60); if (typeof updateVillagerProximity === "function") updateVillagerProximity(); }');
  const after = readPairs(st)[0];
  if (kind === 'solo') {
    check(`${label}: 待機更新後も位置が変わらない`, after.ax === p.ax && after.az === p.az, JSON.stringify(after));
  } else {
    check(`${label}: 待機更新後も距離1.6以内で位置不変`,
      after.dist !== null && after.dist <= 1.6 && after.ax === p.ax && after.az === p.az && after.bx === p.bx && after.bz === p.bz,
      JSON.stringify(after));
  }
}

// ---------- 配線の静的確認 ----------
console.log('[配線]');
{
  const genSrc = fs.readFileSync(path.join(repoRoot, 'js', 'maze-generate.ts'), 'utf8');
  check('相方配置は chooseFriendlyPairPartnerPosition を使う',
    genSrc.includes('const spot = chooseFriendlyPairPartnerPosition('));
  check('上限距離の定数がある', genSrc.includes('FRIENDLY_PAIR_MAX_DISTANCE = 1.6'));
  // 2026/12/16 追随: 話しかけ向きの補間が入り関数が長くなったため、関数全体を切り取る
  const idleStart = genSrc.indexOf('function updateVillagerIdle');
  const idle = genSrc.slice(idleStart, genSrc.indexOf('\nfunction ', idleStart + 10));
  // 2026/12/16 追随: 位相差の種として position.x/z を読むようになったため、
  // 「位置への代入が無いこと」で動かさないことを固定する(読み取りは可)
  check('待機更新は傾きだけで位置を動かさない', idle.includes('rotation.z') && !/\.position\.[xz]\s*[+\-*/]?=/.test(idle));
  check('勝負は isEventBattle のまま(逃走不可を維持)',
    /function startPairBattle/.test(genSrc) && genSrc.includes('isEventBattle: true'));
  const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8'));
  check('package.json の test に組み込まれている', pkg.scripts.test.includes('node test/test_friendly_duo_distance.js'));
}

console.log(`\n結果: ${passed} passed / ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
