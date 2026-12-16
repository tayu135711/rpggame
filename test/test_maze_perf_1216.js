#!/usr/bin/env node
/* ミニマップとフィールドの一致テスト (2026/12/14 追加)
   ハーネスは test_village_maze_hints.js と同じ jsdom 方式。 */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { transformSync } = require('rolldown/experimental');

const repoRoot = path.join(__dirname, '..');
const htmlContent = fs.readFileSync(path.join(repoRoot, 'index.html'), 'utf8');
const mainTs = fs.readFileSync(path.join(repoRoot, 'src/main.ts'), 'utf8');
const scriptListMatch = mainTs.match(/const legacyScripts = \[([\s\S]*?)\];/);
if (!scriptListMatch) { console.error('legacyScripts not found'); process.exit(1); }
const legacyScripts = scriptListMatch[1]
  .replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')
  .split(',').map(s => s.trim().replace(/['"]/g, '')).filter(Boolean);

const dom = new JSDOM(htmlContent, {
  url: 'http://localhost:5173/',
  runScripts: 'dangerously',
  pretendToBeVisual: true,
});
const { window } = dom;
const document = window.document;

window.requestAnimationFrame = (fn) => setTimeout(() => fn(performance.now()), 16); // 2026/12/16 追随: rAFは時刻引数を渡す
window.cancelAnimationFrame = (id) => clearTimeout(id);
window.performance = performance;
window.matchMedia = (query) => ({
  matches: false, media: query, onchange: null,
  addListener: () => {}, removeListener: () => {},
  addEventListener: () => {}, removeEventListener: () => {},
  dispatchEvent: () => false,
});
const mockAudioParam = {
  value: 1, setValueAtTime: () => {},
  linearRampToValueAtTime: () => {}, exponentialRampToValueAtTime: () => {},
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
window.Image = class {
  constructor() { this.src = ''; setTimeout(() => { if (this.onload) this.onload(); }, 1); }
};
window.HTMLCanvasElement.prototype.getContext = function (type) {
  if (type === '2d') {
    return new Proxy({
      fillRect: () => {}, clearRect: () => {}, strokeRect: () => {},
      getImageData: (x, y, w, h) => ({
        data: new Uint8ClampedArray(Math.max(4, (w | 0) * (h | 0) * 4)),
        width: w, height: h,
      }),
      putImageData: () => {}, createImageData: (w, h) => ({ data: new Uint8ClampedArray(Math.max(4, (w | 0) * (h | 0) * 4)), width: w, height: h }),
      setTransform: () => {}, drawImage: () => {}, save: () => {}, fillText: () => {}, restore: () => {},
      beginPath: () => {}, moveTo: () => {}, lineTo: () => {}, closePath: () => {}, stroke: () => {}, fill: () => {},
      arc: () => {}, measureText: () => ({ width: 10 }), transform: () => {}, rect: () => {}, clip: () => {},
    }, { get: (t, k) => (k in t ? t[k] : (typeof k === 'string' ? () => ({ addColorStop: () => {} }) : undefined)), set: (t, k, v) => { t[k] = v; return true; } });
  }
  return null;
};

const loadErrors = [];
for (const relPath of legacyScripts) {
  const fullPath = path.join(repoRoot, relPath);
  if (!fs.existsSync(fullPath)) { loadErrors.push(`${relPath}: ファイルが無い`); continue; }
  const rawCode = fs.readFileSync(fullPath, 'utf8');
  let jsCode = rawCode;
  if (relPath.endsWith('.ts')) {
    try { jsCode = transformSync(fullPath, rawCode).code; }
    catch (e) { loadErrors.push(`${relPath}: transpile失敗 ${e.message}`); continue; }
  }
  try {
    const scriptEl = document.createElement('script');
    scriptEl.textContent = jsCode;
    document.head.appendChild(scriptEl);
    if (relPath.includes('three.min.js') && window.THREE) {
      window.THREE.WebGLRenderer = function (opts) {
        return {
          domElement: (opts && opts.canvas) || document.createElement('canvas'),
          setSize: () => {}, setPixelRatio: () => {}, getPixelRatio: () => 1,
          setClearColor: () => {}, getClearColor: () => new window.THREE.Color(0),
          getClearAlpha: () => 1, render: () => {}, dispose: () => {},
          shadowMap: { enabled: false }, outputEncoding: 3001,
          capabilities: { isWebGL2: false },
          getSize: (t) => { if (t) { t.x = 800; t.y = 600; return t; } return { width: 800, height: 600 }; },
          getDrawingBufferSize: (t) => { if (t) { t.x = 800; t.y = 600; return t; } return { width: 800, height: 600 }; },
          setRenderTarget: () => {}, getRenderTarget: () => null, clear: () => {}, getContext: () => ({}),
        };
      };
    }
  } catch (err) {
    loadErrors.push(`${relPath}: ${err && err.message}`);
  }
}
if (loadErrors.length) console.error('[load errors]', loadErrors.slice(0, 10));

const ev = (code) => window.eval(code);
const ONLY = process.env.SCENES ? process.env.SCENES.split(',') : null;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// 乱数を固定して再現性を持たせる
ev(`(() => {
  let s = 123456789;
  Math.random = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
})()`);


/* 軽量化 (2026/12/16):
   - ミニマップ静的レイヤーは変化が無ければ使い回し、探索・開封で描き直す
   - 当たり判定/視界判定の早期除外が、従来の全走査と結果が一致する
   - 影キャスター間引きは一度判定したメッシュを再判定しない */
let passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log('  [PASS] ' + name); }
  else { failed++; console.log('  [FAIL] ' + name + (detail ? ' — ' + detail : '')); }
}

(async () => {
  ev(`setupStage15Floor1();`);
  await sleep(300);
  try { ev(`if (typeof dialogueOpen !== 'undefined' && dialogueOpen && typeof closeDialogue === 'function') closeDialogue();`); } catch (e) {}

  const cache = JSON.parse(ev(`(() => {
    renderMinimap();
    const a = window.minimapStaticCacheStats();
    renderMinimap(); renderMinimap(); renderMinimap();
    const b = window.minimapStaticCacheStats();
    // 探索マスを新しく開くと描き直す
    window.player.position.set(cellToWorldX(5), 0, cellToWorldZ(5));
    updateExploration();
    const c = window.minimapStaticCacheStats();
    renderMinimap();
    const d = window.minimapStaticCacheStats();
    return JSON.stringify({ a, b, c, d });
  })()`));
  check('ミニマップ静的レイヤーは変化が無ければ使い回す',
    cache.b.misses === cache.a.misses && cache.b.hits >= cache.a.hits + 3, JSON.stringify(cache));
  check('探索マスが開くと静的レイヤーを描き直す',
    cache.c.misses > cache.b.misses, JSON.stringify(cache));
  check('描き直した後は再び使い回す',
    cache.d.misses === cache.c.misses && cache.d.hits > cache.c.hits, JSON.stringify(cache));

  const chestCache = JSON.parse(ev(`(() => {
    const before = window.minimapStaticCacheStats();
    if (Array.isArray(chests) && chests.length) chests[0].opened = !chests[0].opened;
    renderMinimap();
    const after = window.minimapStaticCacheStats();
    if (Array.isArray(chests) && chests.length) chests[0].opened = !chests[0].opened;
    renderMinimap();
    return JSON.stringify({ before, after, chestTotal: Array.isArray(chests) ? chests.length : 0 });
  })()`));
  check('宝箱の開封状態が変わると静的レイヤーを描き直す',
    chestCache.chestTotal === 0 || chestCache.after.misses > chestCache.before.misses,
    JSON.stringify(chestCache));

  // 当たり判定・視界判定の等価性(従来の全走査を参照実装として比較)
  const equiv = JSON.parse(ev(`(() => {
    let seed = 987654321;
    const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    const refCollision = (x, z, radius, fromX, fromZ) => {
      for (const o of obstacles) {
        const dist = Math.hypot(x - o.x, z - o.z);
        if (dist < radius + o.r) {
          if (typeof fromX === 'number' && typeof fromZ === 'number'
            && dist > Math.hypot(fromX - o.x, fromZ - o.z) + 1e-6) continue;
          return true;
        }
      }
      return false;
    };
    const refWalls = (x, z, radius, fromX, fromZ) => {
      for (const w of mazeWallColliders) {
        const depth = wallPenetrationDepth(w, x, z, radius);
        if (depth <= 0) continue;
        if (typeof fromX === 'number' && typeof fromZ === 'number') {
          const fromDepth = wallPenetrationDepth(w, fromX, fromZ, radius);
          if (fromDepth > 0 && depth <= fromDepth + 1e-6) continue;
        }
        return true;
      }
      return false;
    };
    const refLos = (x1, z1, x2, z2) => {
      for (const w of mazeWallColliders) {
        if (lineIntersectsAABB(x1, z1, x2, z2, w.minX, w.maxX, w.minZ, w.maxZ)) return false;
      }
      return true;
    };
    let bad = 0, trials = 0, hits = 0;
    for (let i = 0; i < 4000; i++) {
      const x = (rnd() - 0.5) * 60, z = (rnd() - 0.5) * 60;
      const fx = x + (rnd() - 0.5) * 2, fz = z + (rnd() - 0.5) * 2;
      trials++;
      if (checkCollision(x, z, 0.5, fx, fz) !== refCollision(x, z, 0.5, fx, fz)) bad++;
      if (collidesWithWalls(x, z, 0.4, fx, fz) !== refWalls(x, z, 0.4, fx, fz)) bad++;
      if (collidesWithWalls(x, z, 0.4)) hits++;
      const x2 = (rnd() - 0.5) * 60, z2 = (rnd() - 0.5) * 60;
      if (isLineOfSightClear(x, z, x2, z2) !== refLos(x, z, x2, z2)) bad++;
    }
    return JSON.stringify({ bad, trials, hits,
      obstacles: obstacles.length, walls: mazeWallColliders.length });
  })()`));
  check('当たり判定・視界判定の早期除外が従来の全走査と一致する',
    equiv.bad === 0 && equiv.hits > 0, JSON.stringify(equiv));

  const shadow = JSON.parse(ev(`(() => {
    cullTinyFieldShadowCasters();
    let marked = 0, casters = 0;
    scene.traverse((o) => {
      if (o.isMesh && o.userData && o.userData.__shadowCullChecked) marked++;
      if (o.isMesh && o.castShadow) casters++;
    });
    // 2回目は印のあるメッシュを再判定しない(印の数は増えない)
    cullTinyFieldShadowCasters();
    let marked2 = 0;
    scene.traverse((o) => {
      if (o.isMesh && o.userData && o.userData.__shadowCullChecked) marked2++;
    });
    return JSON.stringify({ marked, marked2, casters });
  })()`));
  check('影キャスター間引きは判定済みメッシュに印を付けて再判定しない',
    shadow.marked > 0 && shadow.marked2 === shadow.marked, JSON.stringify(shadow));

  console.log(`\n結果: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
