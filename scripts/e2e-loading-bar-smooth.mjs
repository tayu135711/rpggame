#!/usr/bin/env node
/* ロードバーの動きを実測する (2026/12/10「バーをもう少し丁寧に動かして」対応)
   使い方: node scripts/e2e-loading-bar-smooth.mjs [出力先]
   遷移ロード(battle)は仮想時計で33ms刻みに進め、バーの表示値(style.width)を
   記録して飛び・後戻り・100%到達のタイミングを数値で出す。
   起動画面のバーは実時間でNode側から定期取得する。 */
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.argv[2] ? path.resolve(process.argv[2]) : path.join(ROOT, 'e2e-report', 'loading-bar-smooth');
let chromium;
try { ({ chromium } = await import('playwright-core')); } catch { console.error('playwright-core が見つかりません'); process.exit(2); }
const DIST = path.join(ROOT, 'dist');
if (!existsSync(path.join(DIST, 'index.html'))) { console.error('dist/ がありません'); process.exit(2); }
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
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
async function safeEval(page, fn, arg) {
  let lastErr;
  for (let i = 0; i < 6; i++) {
    try { return await Promise.race([page.evaluate(fn, arg), sleep(120000).then(() => { throw new Error('evaluate timeout'); })]); }
    catch (e) { lastErr = e; await sleep(800); }
  }
  throw lastErr;
}
function stats(samples) {
  let maxJump = 0, backward = 0, prev = null, maxJumpAt = null;
  for (const s of samples) {
    if (prev !== null) {
      const dt = Math.max(1, s.t - prev.t);
      const d = (s.w - prev.w) * (33 / dt); // 33msあたりの進みに換算
      if (d > maxJump) { maxJump = d; maxJumpAt = s.t; }
      if (s.w - prev.w < -0.01) backward++;
    }
    prev = s;
  }
  const first100 = samples.find(s => s.w >= 99.5);
  const exiting = samples.find(s => s.exiting);
  return {
    count: samples.length,
    maxJump: +maxJump.toFixed(2), maxJumpAt,
    backward,
    first100At: first100 ? first100.t : null,
    exitingAt: exiting ? exiting.t : null,
    holdAt100Ms: (first100 && exiting) ? exiting.t - first100.t : null,
    lastWidth: samples.length ? samples[samples.length - 1].w : null,
  };
}

const browser = await chromium.launch({ headless: true, executablePath: process.env.E2E_CHROMIUM_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`, args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
await mkdir(OUT, { recursive: true });
const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
page.on('pageerror', e => console.log('[pageerror]', String(e && e.message || e).slice(0, 160)));
await page.addInitScript(() => {
  try { localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({ renderScale: '0.5', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 0 })); } catch (e) {}
  if (navigator.serviceWorker) {
    navigator.serviceWorker.register = () => Promise.resolve({ scope: location.href, addEventListener() {}, removeEventListener() {}, unregister: () => Promise.resolve(true), update: () => Promise.resolve() });
  }
  // 仮想時計(e2e-motion-evidence と同じ方式): stepMode 中は __advance(ms) で進める
  const origNow = performance.now.bind(performance);
  const realSetTimeout = window.setTimeout.bind(window);
  const realClearTimeout = window.clearTimeout.bind(window);
  const realSetInterval = window.setInterval.bind(window);
  const realClearInterval = window.clearInterval.bind(window);
  const realRaf = window.requestAnimationFrame.bind(window);
  let stepMode = false;
  let lastReal = origNow();
  let vnow = lastReal;
  let rafQueue = [];
  let vtimers = [];
  let nextTimerId = 1000000; // 実タイマーのIDと衝突させない
  performance.now = () => {
    if (!stepMode) { const r = origNow(); vnow += (r - lastReal); lastReal = r; }
    return vnow;
  };
  window.requestAnimationFrame = (cb) => {
    if (stepMode) { rafQueue.push(cb); return rafQueue.length; }
    return realRaf(cb);
  };
  window.setTimeout = (cb, delay, ...args) => {
    if (stepMode) { const id = nextTimerId++; vtimers.push({ id, due: vnow + (delay || 0), cb, args, interval: 0 }); return id; }
    return realSetTimeout(cb, delay, ...args);
  };
  window.setInterval = (cb, delay, ...args) => {
    if (stepMode) { const id = nextTimerId++; vtimers.push({ id, due: vnow + (delay || 0), cb, args, interval: delay || 0 }); return id; }
    return realSetInterval(cb, delay, ...args);
  };
  window.clearTimeout = (id) => { vtimers = vtimers.filter(t => t.id !== id); return realClearTimeout(id); };
  window.clearInterval = (id) => { vtimers = vtimers.filter(t => t.id !== id); return realClearInterval(id); };
  window.__setStepMode = (on) => {
    if (on && !stepMode) { const r = origNow(); vnow += (r - lastReal); lastReal = r; }
    if (!on && stepMode) { lastReal = origNow(); }
    stepMode = on;
  };
  window.__advance = (ms) => {
    vnow += ms;
    for (let guard = 0; guard < 500; guard++) {
      const due = vtimers.filter(t => t.due <= vnow).sort((a, b) => a.due - b.due);
      if (!due.length) break;
      for (const t of due) {
        if (t.interval > 0) { t.due = vnow + t.interval; } else { vtimers = vtimers.filter(x => x.id !== t.id); }
        try { t.cb(...t.args); } catch (e) {}
      }
    }
    const q = rafQueue; rafQueue = [];
    for (const cb of q) { try { cb(vnow); } catch (e) {} }
    return vnow;
  };
});
await page.goto(BASE, { waitUntil: 'commit', timeout: 300000 });

// 起動画面バー: Node側から定期取得(実時間)
const bootSamples = [];
const bootT0 = Date.now();
for (;;) {
  const s = await safeEval(page, () => {
    const bar = document.getElementById('boot-loading-bar');
    const screen = document.getElementById('boot-loading-screen');
    const prog = (typeof window.getGameScriptLoadProgress === 'function') ? window.getGameScriptLoadProgress() : null;
    return { w: bar ? parseFloat(bar.style.width || '0') : null, gone: !screen, real: prog ? prog.percent : null, ready: typeof window.showTransitionLoading === 'function' && (typeof window.isGameFullyLoaded !== 'function' || window.isGameFullyLoaded()) };
  }).catch(() => null);
  if (s && s.w !== null) bootSamples.push({ t: Date.now() - bootT0, w: s.w, real: s.real, exiting: false });
  if ((s && s.ready) || Date.now() - bootT0 > 240000) break;
  await sleep(150);
}
console.log('[boot]', JSON.stringify(stats(bootSamples)), 'realLast=', bootSamples.length ? bootSamples[bootSamples.length - 1].real : null);

// 遷移ロード(battle): 仮想時計で33ms刻みに進めて記録
await safeEval(page, () => { window.__setStepMode(true); window.showTransitionLoading('battle'); });
const samples = [];
const stepAndRead = () => safeEval(page, () => {
  window.__advance(33);
  const bar = document.getElementById('scene-transition-bar');
  const screen = document.getElementById('scene-transition-screen');
  const prog = document.getElementById('scene-transition-progress');
  return { w: bar ? parseFloat(bar.style.width || '0') : 0, text: prog ? prog.textContent : '', exiting: !!(screen && screen.classList.contains('is-exiting')), active: !!(screen && screen.classList.contains('is-active')) };
});
let t = 0;
for (let i = 0; i < 150; i++) {
  const s = await stepAndRead();
  t += 33;
  samples.push({ t, ...s });
  if (t === 1188) await safeEval(page, () => window.hideTransitionLoading());
  if (s.exiting && t > 2700) break;
}
await safeEval(page, () => window.__setStepMode(false)).catch(() => {});
const st = stats(samples);
console.log('[battle]', JSON.stringify(st));
await writeFile(path.join(OUT, 'samples.json'), JSON.stringify({ boot: bootSamples, battle: samples, battleStats: st, bootStats: stats(bootSamples) }, null, 2));
const pass = st.backward === 0 && st.maxJump < 6 && st.first100At !== null && st.exitingAt !== null && st.holdAt100Ms >= 0 && st.holdAt100Ms < 700;
console.log(pass ? 'LOADING BAR SMOOTH: PASS' : 'LOADING BAR SMOOTH: CHECK');
await browser.close();
server.close();
process.exit(pass ? 0 : 1);
