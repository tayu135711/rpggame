// Focused verify: buy / catch-up x2 / tutorial / rod visual / legendary / catch order.
import { createRequire } from 'node:module';
const require = createRequire('/home/hatch/workspace/kuutabi-work/maze-phase2/node_modules/playwright-core/package.json');
const { chromium } = require('playwright-core');
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'e2e-report', 'fishing-rod-gift');
fs.mkdirSync(outDir, { recursive: true });
const logFile = path.join(outDir, 'verify-focus.log');
fs.writeFileSync(logFile, '');
const log = (s) => { fs.appendFileSync(logFile, s + '\n'); console.log(s); };
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) { pass++; log(`  [PASS] ${name}`); } else { fail++; log(`  [FAIL] ${name} — ${detail}`); } };

const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.mp3': 'audio/mpeg', '.bin': 'application/octet-stream', '.wasm': 'application/wasm' };
const distDir = path.join(root, 'dist');
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
  const file = path.join(distDir, p);
  if (!file.startsWith(distDir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('nf'); return; }
  res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(8983, '127.0.0.1', r));
const BASE = 'http://127.0.0.1:8983/';
const stage5Save = fs.readFileSync(path.join(root, '..', 'stage5-save.json'), 'utf8');

let browser = null, page = null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function launchPage() {
  if (browser) { try { await browser.close(); } catch {} }
  browser = await chromium.launch({ headless: true, executablePath: CHROME, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'] });
  page = await browser.newPage({ viewport: { width: 640, height: 400 } });
  page.on('pageerror', (e) => log(`  [pageerror] ${String(e).slice(0, 160)}`));
}
async function ev(fn, arg) {
  for (let i = 0; i < 3; i++) {
    try {
      const v = await Promise.race([page.evaluate(fn, arg), sleep(60000).then(() => '__timeout__')]);
      if (v !== '__timeout__') return v;
      log('  [ev timeout, retry]');
    } catch (e) {
      log(`  [ev error] ${String(e).slice(0, 120)}`);
      if (String(e).includes('closed') || String(e).includes('Target')) { await launchPage(); await bootIsland(); }
    }
    await sleep(2000);
  }
  return null;
}
async function waitFor(fn, arg, timeoutMs = 120000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) { const v = await ev(fn, arg); if (v) return v; await sleep(1500); }
  return null;
}
async function shot(name) {
  const ok = await Promise.race([page.screenshot({ path: path.join(outDir, name) }).then(() => true).catch(() => false), sleep(25000).then(() => false)]);
  log(`  [shot] ${name} ${ok && fs.existsSync(path.join(outDir, name)) ? 'saved' : 'FAILED'}`);
}
async function bootIsland() {
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
  await waitFor(() => !!document.querySelector('#title-start-btn'), null, 120000);
  await ev(() => { const b = document.querySelector('#title-start-btn'); if (b) b.click(); });
  await waitFor(() => typeof window.openIslandOverlay === 'function', null, 120000);
  await ev(() => window.openIslandOverlay());
  await waitFor(() => { try { return eval('islandOverlayOpen') === true; } catch { return false; } }, null, 120000);
  await ev(() => { const m = document.querySelector('#login-bonus-modal'); if (m && m.style.display !== 'none') { const c = m.querySelector('button'); if (c) c.click(); } });
  await sleep(2500);
}
async function ensureIsland() {
  const ok = await ev(() => { try { return eval('islandOverlayOpen') === true && typeof window.grantTakeoRodGift === 'function'; } catch { return false; } });
  if (!ok) { await bootIsland(); }
}
const diagState = () => ev(() => {
  const G = (name) => { try { return eval(name); } catch (e) { return 'ERR:' + String(e).slice(0, 60); } };
  const lb = document.getElementById('login-bonus-modal');
  return {
    tier: G('fishingRodTier'), bait: G('baitCount'),
    gifted: !!(G('storyFlags') && G('storyFlags').takeoRodGifted),
    ready: typeof window.isTakeoRodGiftCatchUpReady === 'function' ? window.isTakeoRodGiftCatchUpReady() : 'nofn',
    dlg: G('dialogueOpen'), dlgName: document.getElementById('dialogue-name')?.textContent || '',
    dlgText: (document.getElementById('dialogue-text')?.textContent || '').slice(0, 40),
    cut: G('openingCutscenePlaying'),
    overlay: G('islandOverlayOpen'),
    lbFlex: !!lb && lb.style.display === 'flex',
    pending: G('dialogueStartPendingCount'),
  };
});
async function runCatchUp(label, timeoutMs = 150000) {
  const t0 = Date.now();
  let sawDialogue = false, sawName = '';
  while (Date.now() - t0 < timeoutMs) {
    const d = await diagState();
    log(`  [diag:${label}] ` + JSON.stringify(d));
    if (d && d.gifted && d.tier === 1) return { sawDialogue, sawName, done: true, d };
    if (d && d.dlg) {
      sawDialogue = true; if (d.dlgName) sawName = d.dlgName;
      await ev(() => {
        const b = document.querySelector('.quiz-option-btn');
        if (b) { b.click(); return; }
        if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
      });
    }
    await sleep(1200);
  }
  return { sawDialogue, sawName, done: false, d: await diagState() };
}

await launchPage();
await ev((s) => localStorage.setItem('capture_rpg_save_v1', s), stage5Save).catch(() => {});
await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
await ev((s) => localStorage.setItem('capture_rpg_save_v1', s), stage5Save);
await bootIsland();
const shotLong = async (name) => {
  const ok = await Promise.race([page.screenshot({ path: path.join(outDir, name), timeout: 60000 }).then(() => true).catch(() => false), sleep(70000).then(() => false)]);
  log(`  [shot] ${name} ${ok ? 'saved' : 'FAILED'}`);
};
const freezeCutin = () => ev(() => {
  const G = (n) => eval(n);
  G('fishingRodTier = 3'); window.fishingRodTier = 3;
  const origRandom = Math.random; Math.random = () => 0.05;
  window.addCaughtFishToStock({ name: 'タイ', sizeCm: 30 });
  Math.random = origRandom;
  const origST = window.setTimeout;
  window.setTimeout = (fn, ms, ...a) => origST(fn, ms === 2200 ? 120000 : ms, ...a);
  window.showFishCatchCutin({ name: 'タイ', sizeCm: 30 });
  window.setTimeout = origST;
  const box = document.getElementById('fish-catch-box');
  const count = document.getElementById('fish-catch-food-count');
  const r = box ? box.getBoundingClientRect() : null;
  return { legendary: box ? box.classList.contains('fish-legendary-rod') : false, countText: count ? count.textContent : null, rect: r ? { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), vw: window.innerWidth, vh: window.innerHeight, inView: r.left >= 0 && r.top >= 0 && r.right <= window.innerWidth + 1 && r.bottom <= window.innerHeight + 1 } : null };
});
await launchPage();
await ev((s) => localStorage.setItem('capture_rpg_save_v1', s), stage5Save).catch(() => {});
await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
await ev((s) => localStorage.setItem('capture_rpg_save_v1', s), stage5Save);
await bootIsland();
log('[boot] island ready (640x400)');
const info1 = await freezeCutin();
log('[cutin 640x400] ' + JSON.stringify(info1));
await ev(() => { const m = document.getElementById('fish-catch-modal'); const b = document.getElementById('fish-catch-box'); if (m) { m.style.animation = 'none'; m.style.opacity = '1'; } if (b) { b.style.animation = 'none'; b.style.opacity = '1'; b.style.transform = 'none'; } });
await sleep(600);
await shotLong('rod-legendary-cutin.png');
await page.setViewportSize({ width: 1280, height: 720 });
await sleep(800);
log('[cutin pc rect] ' + JSON.stringify(await ev(() => { const r = document.getElementById('fish-catch-box').getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), vw: window.innerWidth, vh: window.innerHeight, inView: r.left >= 0 && r.top >= 0 && r.right <= window.innerWidth + 1 && r.bottom <= window.innerHeight + 1 }; })));
await shotLong('rod-legendary-cutin-pc.png');
await ev(() => { const m = document.getElementById('fish-catch-modal'); if (m) m.style.display = 'none'; });
const rows = await ev(() => {
  const G = (n) => eval(n);
  G('fishingRodTier = 1'); window.fishingRodTier = 1;
  G('baitCount = 5'); window.baitCount = 5;
  G('coins = 5000');
  if (typeof openedChestIds !== 'undefined') openedChestIds.add('stage-cleared:9');
  return renderFishingGearShopRows();
});
await ev((html) => {
  let box = document.getElementById('rod-verify-box');
  if (!box) { box = document.createElement('div'); box.id = 'rod-verify-box'; box.style.cssText = 'position:fixed;left:50%;top:40%;transform:translate(-50%,-50%);z-index:99999;background:#fff8ea;color:#222;padding:16px;border:2px solid #b08968;border-radius:10px;width:560px;'; document.body.appendChild(box); }
  box.innerHTML = '<div style="font-weight:bold;margin-bottom:8px;">つりざお購入欄（PC広画面・ステージ9クリア後）</div>' + html;
}, rows);
await sleep(500);
await shotLong('rod-shop-row-pc.png');
await browser.close().catch(() => {});
server.close();
log('DONE');
