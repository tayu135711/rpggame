// Retry 3 screenshots that timed out earlier: shop row / fishing screen / legendary cutin.
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'e2e-report', 'fishing-rod-gift');
fs.mkdirSync(outDir, { recursive: true });
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.mp3': 'audio/mpeg', '.bin': 'application/octet-stream', '.wasm': 'application/wasm' };
const distDir = path.join(root, 'dist');
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
  const file = path.join(distDir, p);
  if (!file.startsWith(distDir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('nf'); return; }
  res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(8976, '127.0.0.1', r));
const BASE = 'http://127.0.0.1:8976/';
const stage5Save = fs.readFileSync(path.join(root, '..', 'stage5-save.json'), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch({ headless: true, executablePath: CHROME, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'] });
const page = await browser.newPage({ viewport: { width: 640, height: 400 } });
async function ev(fn, arg) {
  for (let i = 0; i < 3; i++) {
    try {
      const v = await Promise.race([page.evaluate(fn, arg), sleep(60000).then(() => '__timeout__')]);
      if (v !== '__timeout__') return v;
    } catch {}
    await sleep(2000);
  }
  return null;
}
async function waitFor(fn, timeoutMs = 120000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) { const v = await ev(fn); if (v) return v; await sleep(1500); }
  return null;
}
async function shot(name) {
  for (let i = 0; i < 3; i++) {
    const ok = await Promise.race([page.screenshot({ path: path.join(outDir, name) }).then(() => true).catch(() => false), sleep(40000).then(() => false)]);
    if (ok && fs.existsSync(path.join(outDir, name))) { console.log(`[shot] ${name} saved`); return; }
    await sleep(3000);
  }
  console.log(`[shot] ${name} FAILED`);
}
await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
await ev((s) => localStorage.setItem('capture_rpg_save_v1', s), stage5Save);
await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
await waitFor(() => !!document.querySelector('#title-start-btn'));
await ev(() => document.querySelector('#title-start-btn')?.click());
await waitFor(() => typeof window.openIslandOverlay === 'function');
await ev(() => window.openIslandOverlay());
await waitFor(() => { try { return eval('islandOverlayOpen') === true; } catch { return false; } });
await ev(() => { const m = document.querySelector('#login-bonus-modal'); if (m && m.style.display !== 'none') m.querySelector('button')?.click(); });
await sleep(2500);
console.log('[boot] island ready');

// shop row (stage9 cleared)
const rows = await ev(() => {
  const G = (name) => eval(name);
  G('fishingRodTier = 1'); window.fishingRodTier = 1;
  G('baitCount = 5'); window.baitCount = 5;
  G('coins = 5000');
  if (typeof openedChestIds !== 'undefined') openedChestIds.add('stage-cleared:9');
  return renderFishingGearShopRows();
});
await ev((html) => {
  let box = document.getElementById('rod-verify-box');
  if (!box) {
    box = document.createElement('div');
    box.id = 'rod-verify-box';
    box.style.cssText = 'position:fixed;left:50%;top:40%;transform:translate(-50%,-50%);z-index:99999;background:#fff8ea;color:#222;padding:16px;border:2px solid #b08968;border-radius:10px;width:460px;';
    document.body.appendChild(box);
  }
  box.innerHTML = '<div style="font-weight:bold;margin-bottom:8px;">つりざお購入欄（ステージ9クリア後）</div>' + html;
}, rows);
await sleep(800);
await shot('rod-shop-row.png');
await ev(() => document.getElementById('rod-verify-box')?.remove());

// fishing screen (tier3 effect text + ring modal)
await ev(() => {
  const G = (name) => eval(name);
  G('fishingRodTier = 3'); window.fishingRodTier = 3;
  if (typeof window.updateFishUI === 'function') window.updateFishUI();
  const modal = document.getElementById('fishing-ring-modal');
  if (modal) modal.style.display = 'flex';
  try { window.applyFishingRodTierVisual(3); } catch {}
});
await sleep(800);
await shot('rod-fishing-screen.png');
await ev(() => { const m = document.getElementById('fishing-ring-modal'); if (m) m.style.display = 'none'; });

// legendary double-catch cutin
await ev(() => {
  const origRandom = Math.random;
  Math.random = () => 0.05;
  window.addCaughtFishToStock({ name: 'タイ', sizeCm: 30 });
  Math.random = origRandom;
  window.showFishCatchCutin({ name: 'タイ', sizeCm: 30 });
});
await sleep(800);
await shot('rod-legendary-cutin.png');
try { await browser.close(); } catch {}
server.close();
console.log('done');
