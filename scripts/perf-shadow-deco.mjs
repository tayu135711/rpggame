#!/usr/bin/env node
/* =========================================================
   影マップ更新の間引きの計測 (デコモード編) (2026/12/05 追加)

   島のデコモードに入ると影マップの更新が止まること (autoUpdate=false)、
   描画コールが影パスの分だけ減ること、抜けると通常更新に戻ることを測る。
   使い方:
     npm run build
     SHOT_DIR=/tmp/shadow-shots-deco node scripts/perf-shadow-deco.mjs
   ========================================================= */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');

let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch { console.error('playwright-core が見つかりません。'); process.exit(2); }
if (!existsSync(path.join(DIST, 'index.html'))) { console.error('dist/ がありません。先に npm run build を実行してください。'); process.exit(2); }

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.webp': 'image/webp' };
const server = createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.normalize(path.join(DIST, p));
    if (!file.startsWith(DIST)) { res.writeHead(403).end(); return; }
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' }).end(data);
  } catch { res.writeHead(404).end('not found'); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/`;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
  args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage({ viewport: { width: 914, height: 412 }, isMobile: true, hasTouch: true });
page.on('pageerror', e => console.error('[pageerror]', String(e).slice(0, 200)));

const out = {};

/* 指定レンダラーの「1フレーム平均ドローコール/三角形」と保持数を測る
   フィールド用レンダラーは window に載っていない素のグローバル let なので、
   名前を eval で解決する (window[名前] では取れない)。 */
const MEASURE_RENDERER = ({ rendererName, sceneName, frames }) => new Promise((resolve) => {
  const renderer = (0, eval)(rendererName);
  const scene = sceneName ? (0, eval)(sceneName) : null;
  if (!renderer) { resolve({ error: 'no renderer ' + rendererName }); return; }
  renderer.info.autoReset = false;
  renderer.info.reset();
  let n = 0;
  const step = () => {
    n++;
    if (n >= frames) {
      const info = {
        callsPerFrame: +(renderer.info.render.calls / frames).toFixed(1),
        trianglesPerFrame: Math.round(renderer.info.render.triangles / frames),
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures,
        programs: renderer.info.programs ? renderer.info.programs.length : null,
      };
      renderer.info.autoReset = true;
      if (scene) {
        let objects = 0, meshes = 0, points = 0;
        const geos = new Set(), mats = new Set();
        scene.traverse((o) => {
          objects++;
          if (o.isMesh) { meshes++; if (o.geometry) geos.add(o.geometry); if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => mats.add(m)); }
          if (o.isPoints) points++;
        });
        info.scene = { objects, meshes, points, distinctGeometries: geos.size, distinctMaterials: mats.size };
      }
      resolve(info);
    } else requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
});


/* 影マップ再描画の有無で 1フレーム平均ドローコール/三角形の差分を測る。
   off = autoUpdate=false (初回だけ needsUpdate で1回描き、その後は使い回し) */
const MEASURE_SHADOW_AB = ({ rendererName, frames }) => new Promise((resolve) => {
  const renderer = (0, eval)(rendererName);
  if (!renderer) { resolve({ error: 'no renderer ' + rendererName }); return; }
  const measure = (mode) => new Promise((res) => {
    if (mode === 'off') { renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true; }
    else { renderer.shadowMap.autoUpdate = true; }
    requestAnimationFrame(() => {
      renderer.info.autoReset = false; renderer.info.reset();
      let n = 0;
      const step = () => {
        n++;
        if (n >= frames) {
          res({ callsPerFrame: +(renderer.info.render.calls / frames).toFixed(1), trianglesPerFrame: Math.round(renderer.info.render.triangles / frames) });
          renderer.info.autoReset = true;
        } else requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  });
  (async () => {
    const on = await measure('on');
    const off = await measure('off');
    renderer.shadowMap.autoUpdate = true;
    resolve({ shadowEveryFrame: on, shadowFrozen: off,
      shadowPassCalls: +(on.callsPerFrame - off.callsPerFrame).toFixed(1),
      shadowPassTriangles: on.trianglesPerFrame - off.trianglesPerFrame });
  })();
});

/* ---- 状態駆動のタイトル遷移: 今の状態に必要な操作だけを繰り返す ---- */
await page.goto(BASE + 'index.html', { waitUntil: 'load', timeout: 120000 });
await page.waitForSelector('#btn-title-new', { state: 'visible', timeout: 60000 });
await page.evaluate(() => document.getElementById('btn-title-new')?.click());
{
  const t0 = Date.now();
  let lastLog = '';
  for (;;) {
    if (Date.now() - t0 > 420000) throw new Error('タイトルを抜けられない');
    const s = await page.evaluate(() => {
      const vis = (el) => { if (!el) return false; const st = getComputedStyle(el); return st.display !== 'none' && st.visibility !== 'hidden'; };
      return {
        title: typeof titleScreenOpen !== 'undefined' ? titleScreenOpen : null,
        confirm: vis(document.getElementById('generic-confirm-panel')),
        appearance: vis(document.getElementById('appearance-modal')),
        cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        islandOverlay: (() => { const o = document.getElementById('island-overlay'); return o ? o.style.display !== 'none' : null; })(),
      };
    });
    const key = JSON.stringify(s);
    if (key !== lastLog) { console.error('[probe] title-flow', key, Math.round((Date.now() - t0) / 1000) + 's'); lastLog = key; }
    if (!s.title && s.islandOverlay) {
      if (s.dlg) { await page.evaluate(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); await sleep(150); continue; }
      if (!s.cut) break;
      await sleep(500); continue;
    }
    if (s.confirm) {
      await page.evaluate(() => document.getElementById('btn-generic-confirm-yes')?.click());
      await sleep(400); continue;
    }
    if (s.appearance) {
      await page.evaluate(() => document.getElementById('btn-appearance-start')?.click());
      await sleep(600); continue;
    }
    if (s.dlg) { await page.evaluate(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); await sleep(150); continue; }
    /* どの状態でもなければ「はじめから」の押し直し (ハンドラ登録前のクリック落ち対策) */
    if (s.title && !s.cut) {
      await page.evaluate(() => document.getElementById('btn-title-new')?.click());
    }
    await sleep(800);
  }
}
await sleep(1500);
await page.evaluate(() => { if (typeof closeAllVisibleOverlays === 'function') closeAllVisibleOverlays(); });
await sleep(600);
await page.evaluate(() => {
  if (typeof STAGES !== 'undefined' && Array.isArray(STAGES)) STAGES.forEach(s => { s.unlocked = true; });
});


/* ==== デコモード検証 ==== */
const fs = await import('node:fs');
const SHOT_DIR = process.env.SHOT_DIR || '/tmp/shadow-shots-deco';
fs.mkdirSync(SHOT_DIR, { recursive: true });
const shot = async (name) => { await page.screenshot({ path: path.join(SHOT_DIR, name + '.png') }).catch(() => {}); };
const MEASURE_TOTAL = ({ rendererName, frames }) => new Promise((resolve) => {
  const renderer = (0, eval)(rendererName);
  if (!renderer) { resolve({ error: 'no renderer ' + rendererName }); return; }
  renderer.info.autoReset = false; renderer.info.reset();
  let n = 0;
  const step = () => {
    n++;
    if (n >= frames) {
      const r = { callsPerFrame: +(renderer.info.render.calls / frames).toFixed(1), trianglesPerFrame: Math.round(renderer.info.render.triangles / frames), autoUpdate: renderer.shadowMap.autoUpdate };
      renderer.info.autoReset = true; resolve(r);
    } else requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
});

console.error('[probe] island normal...');
out.islandNormal = await page.evaluate(MEASURE_TOTAL, { rendererName: 'islandRenderer', frames: 30 });

console.error('[probe] enter deco...');
await page.evaluate(() => { if (typeof window.setDecorationMode === 'function') window.setDecorationMode(true); });
await sleep(1500);
out.decoState = await page.evaluate(() => ({
  decorationModeActive: typeof decorationModeActive !== 'undefined' ? decorationModeActive : null,
  autoUpdate: islandRenderer.shadowMap.autoUpdate,
}));
out.islandDeco = await page.evaluate(MEASURE_TOTAL, { rendererName: 'islandRenderer', frames: 60 });
await shot('deco-frozen');
/* 凍結を強制解除した見た目と比較する (同じデコ状態で影だけ通常更新) */
await page.evaluate(() => { islandRenderer.shadowMap.autoUpdate = true; });
await sleep(600);
await shot('deco-live');
out.afterForceLive = await page.evaluate(() => ({ autoUpdate: islandRenderer.shadowMap.autoUpdate }));
/* 飾りの作り直しがエラーなく通り、凍結が維持/復帰すること */
await page.evaluate(() => { if (typeof window.rebuildIslandDecorationsFromState === 'function') window.rebuildIslandDecorationsFromState(); });
await sleep(800);
out.afterRebuild = await page.evaluate(() => ({ autoUpdate: islandRenderer.shadowMap.autoUpdate }));

console.error('[probe] exit deco...');
await page.evaluate(() => { if (typeof window.setDecorationMode === 'function') window.setDecorationMode(false); });
await sleep(800);
out.afterExit = await page.evaluate(() => ({
  decorationModeActive: typeof decorationModeActive !== 'undefined' ? decorationModeActive : null,
  autoUpdate: islandRenderer.shadowMap.autoUpdate,
}));
out.islandAfterDeco = await page.evaluate(MEASURE_TOTAL, { rendererName: 'islandRenderer', frames: 30 });

console.log(JSON.stringify(out, null, 2));
await browser.close();
server.close();
