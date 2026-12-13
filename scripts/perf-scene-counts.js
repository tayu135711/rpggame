#!/usr/bin/env node
/*
  ステージ13〜16の重さの構造計測 (2026/12/13)
  test/test_e2e_smoke.js と同じ jsdom ハーネスでゲーム全本を読み込み、
  各ステージの村/1階/ボスの間を直接構築して scene を走査し、
  メッシュ数・点光源数・三角形数・ジオメトリ/マテリアル/テクスチャ数などを数える。
  WebGL描画はしないためフレーム時間は測れない。構造的な重さの比較専用。
  使い方: node scripts/perf-scene-counts.js > perf-out/counts-before.json
*/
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

window.requestAnimationFrame = (fn) => setTimeout(fn, 16);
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

const COUNT_FN = `(() => {
  const THREE = window.THREE;
  const sc = (typeof scene !== 'undefined') ? scene : window.scene;
  if (!sc) return { error: 'scene not found' };
  let objects = 0, meshes = 0, points = 0, sprites = 0, casters = 0, receivers = 0;
  let pointLights = 0, dirLights = 0, hemiLights = 0, ambientLights = 0, spotLights = 0;
  let triangles = 0, transparentMeshes = 0;
  const geos = new Set(), mats = new Set(), texs = new Set();
  sc.traverse((o) => {
    objects++;
    if (o.isPointLight) pointLights++;
    else if (o.isDirectionalLight) dirLights++;
    else if (o.isHemisphereLight) hemiLights++;
    else if (o.isAmbientLight) ambientLights++;
    else if (o.isSpotLight) spotLights++;
    if (o.isPoints) points++;
    if (o.isSprite) sprites++;
    if (o.isMesh) {
      meshes++;
      if (o.castShadow) casters++;
      if (o.receiveShadow) receivers++;
      const g = o.geometry;
      if (g) {
        geos.add(g.uuid);
        const idx = g.index ? g.index.count : (g.attributes && g.attributes.position ? g.attributes.position.count : 0);
        triangles += Math.floor(idx / 3);
      }
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of ms) {
        if (!m) continue;
        mats.add(m.uuid);
        if (m.transparent) transparentMeshes++;
        for (const k of ['map', 'emissiveMap', 'normalMap', 'roughnessMap', 'metalnessMap', 'alphaMap']) {
          if (m[k]) texs.add(m[k].uuid);
        }
      }
    }
  });
  const geoKinds = {};
  sc.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    const g = o.geometry;
    const idx = g.index ? g.index.count : (g.attributes && g.attributes.position ? g.attributes.position.count : 0);
    const kind = g.type || 'BufferGeometry';
    geoKinds[kind] = geoKinds[kind] || { meshes: 0, triangles: 0 };
    geoKinds[kind].meshes++;
    geoKinds[kind].triangles += Math.floor(idx / 3);
  });
  return {
    objects, meshes, points, sprites, casters, receivers, geoKinds,
    pointLights, dirLights, hemiLights, ambientLights, spotLights,
    triangles, transparentMeshes,
    distinctGeometries: geos.size, distinctMaterials: mats.size, distinctTextures: texs.size,
    state: {
      stage: (typeof currentStageNo !== 'undefined') ? currentStageNo : null,
      mode: (typeof currentMapMode !== 'undefined') ? currentMapMode : null,
      enemies: (typeof enemies !== 'undefined' && Array.isArray(enemies)) ? enemies.length : null,
      torches: (typeof torches !== 'undefined' && Array.isArray(torches)) ? torches.length : null,
      decorations: (typeof mazeDecorations !== 'undefined' && Array.isArray(mazeDecorations)) ? mazeDecorations.length : null,
      wallMeshes: (typeof mazeWallMeshes !== 'undefined' && Array.isArray(mazeWallMeshes)) ? mazeWallMeshes.length : null,
      chests: (typeof chests !== 'undefined' && Array.isArray(chests)) ? chests.length : null,
      colliders: (typeof mazeColliders !== 'undefined' && Array.isArray(mazeColliders)) ? mazeColliders.length : null,
    },
  };
})()`;

async function measure(key, setupExpr) {
  if (typeof ONLY !== 'undefined' && ONLY && !ONLY.includes(key)) return { skipped: true };
  console.error(`[counts] ${key} ...`);
  const t0 = Date.now();
  try {
    ev(setupExpr);
  } catch (e) {
    console.error(`[counts] ${key} setup error: ${e && e.message}`);
    return { error: String(e && e.message || e) };
  }
  await sleep(300);
  // 会話が開いていたら閉じる(構築自体には影響しない)
  try { ev(`if (typeof dialogueOpen !== 'undefined' && dialogueOpen && typeof closeDialogue === 'function') closeDialogue();`); } catch (e) {}
  const r = ev(COUNT_FN);
  r.setupMs = Date.now() - t0;
  console.error(`[counts] ${key}: meshes=${r.meshes} pointLights=${r.pointLights} triangles=${r.triangles} casters=${r.casters}`);
  return r;
}

(async () => {
  await sleep(500);
  // 島の初期化(プレイヤーモデル等)を済ませる。タイトル経由の通常起動を試みる
  try {
    ev(`document.getElementById('btn-title-new')?.click();`);
    await sleep(800);
    ev(`document.getElementById('btn-generic-confirm-yes')?.click();`);
    await sleep(800);
    ev(`document.getElementById('btn-appearance-start')?.click();`);
    await sleep(1500);
  } catch (e) {
    console.error('[boot] title flow error', e && e.message);
  }
  // 会話を読み進める
  for (let i = 0; i < 80; i++) {
    let open = false;
    try { open = !!ev(`typeof dialogueOpen !== 'undefined' && dialogueOpen`); } catch (e) {}
    if (!open) break;
    try { ev(`advanceDialogue();`); } catch (e) { break; }
    await sleep(60);
  }
  try {
    ev(`if (typeof STAGES !== 'undefined' && Array.isArray(STAGES)) STAGES.forEach(s => { s.unlocked = true; });`);
    ev(`if (typeof storyFlags !== 'undefined') storyFlags.departureCutsceneSeen = true;`);
  } catch (e) {}

  try { ev(`for (const k in SFX) { if (typeof SFX[k] === 'function') SFX[k] = () => {}; }`); } catch (e) {}
  const only = process.env.SCENES ? process.env.SCENES.split(',') : null;
  const out = {};
  // 比較対象(軽いステージ)
  out['stage1-village'] = await measure('stage1-village', `setupStage1()`);
  out['stage1-f1'] = await measure('stage1-f1', `setupStage1Floor1()`);
  out['stage3-f1'] = await measure('stage3-f1', `(typeof setupStage3Floor1 === 'function' ? setupStage3Floor1 : setupStage3)()`);
  for (const no of [13, 14, 15, 16, 17]) {
    out[`stage${no}-village`] = await measure(`stage${no}-village`, `setupStage${no}()`);
    out[`stage${no}-f1`] = await measure(`stage${no}-f1`, `setupStage${no}Floor1()`);
    const arenaExpr = no === 13
      ? `(typeof setupStage13BossArena === 'function' ? setupStage13BossArena : window.setupStage13BossArena)()`
      : `(typeof setupLateStageBossArena === 'function' ? setupLateStageBossArena : window.setupLateStageBossArena)(${no})`;
    out[`stage${no}-boss`] = await measure(`stage${no}-boss`, arenaExpr);
  }
  console.log(JSON.stringify(out, null, 2));
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
