#!/usr/bin/env node
/* ステージ6 読み取りやすさの証拠撮影 (2026/12/10)
   潮の扉(満潮の水パネル/干潮の砂色の道筋)・潮の橋・2階ベルトの筋と金の門を撮る。
   DIST_DIR で配信元を切り替える(変更前=origin/mainのビルド、変更後=このworktreeのdist)。 */
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.DIST_DIR || path.join(ROOT, 'dist');
const OUT = process.env.OUT_DIR || path.join(ROOT, 'e2e-report', 'stage6-tide-clarity');
let chromium;
try { ({ chromium } = await import('playwright-core')); } catch { console.error('playwright-core が見つかりません'); process.exit(2); }
if (!existsSync(path.join(DIST, 'index.html'))) { console.error('dist/ がありません: ' + DIST); process.exit(2); }

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.bin': 'application/octet-stream' };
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
    try { return await Promise.race([page.evaluate(fn, arg), sleep(180000).then(() => { throw new Error('evaluate timeout'); })]); }
    catch (e) { lastErr = e; await sleep(900); }
  }
  throw lastErr;
}
async function shot(page, file) {
  await page.evaluate(() => {
    try { dialogueQueue.length = 0; } catch {}
    if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
    const b = document.getElementById('dialogue-box'); if (b) b.style.display = 'none';
    window.getGameJstHour = () => 12;
    window.getTodayWeather = () => 'sunny';
    if (window.hemi) { window.hemi.color.setHex(0xffffff); window.hemi.groundColor.setHex(0x556b2f); window.hemi.intensity = 0.7; }
    if (window.sun) { window.sun.color.setHex(0xfff6e0); window.sun.intensity = 0.5; }
    if (typeof window.invalidateFieldAtmosphereBase === 'function') window.invalidateFieldAtmosphereBase();
    if (typeof window.applyFieldAtmosphere === 'function') window.applyFieldAtmosphere();
    if (typeof window.setHarborAtmosphere === 'function') window.setHarborAtmosphere();
    // ソフトウェア描画の負荷を下げる(証拠の読み取りには十分な解像度を保つ)
    if (window.renderer) { window.renderer.setPixelRatio(0.6); window.renderer.shadowMap.enabled = false; }
  }).catch((e) => console.log('[atmo]', String(e).slice(0, 120)));
  await sleep(3500);
  let buf = null;
  for (let i = 0; i < 3 && !buf; i++) {
    try { buf = await Promise.race([page.screenshot({ type: 'png', timeout: 180000 }), sleep(200000).then(() => null)]); }
    catch (e) { console.log('[shot retry]', String(e).slice(0, 120)); await sleep(2000); }
  }
  if (!buf) {
    const cdp = await page.context().newCDPSession(page);
    const r = await Promise.race([cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true }), sleep(120000).then(() => null)]).catch(() => null);
    if (r) buf = Buffer.from(r.data, 'base64');
    await cdp.detach().catch(() => {});
  }
  if (!buf) throw new Error(`screenshot timeout ${file}`);
  await writeFile(path.join(OUT, file), buf);
  console.log(`[screenshot] ${file}`);
}

const browser = await chromium.launch({ headless: true, executablePath: process.env.E2E_CHROMIUM_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`, args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
await mkdir(OUT, { recursive: true });
const page = await browser.newPage({ viewport: { width: 800, height: 450 } });
page.on('pageerror', e => console.log('[pageerror]', String(e && e.message || e).slice(0, 200)));
await page.goto(BASE, { waitUntil: 'commit', timeout: 300000 });

// タイトル→島 (e2e-stage5-village-ground-shot と同じ導線)
for (let t0 = Date.now();;) {
  const st = await safeEval(page, () => {
    const tap = document.getElementById('title-tap-start');
    return { tapVisible: !!tap && tap.getClientRects().length > 0 && getComputedStyle(tap).display !== 'none', menuOpen: document.querySelector('.title-menu-open') !== null };
  }).catch(() => null);
  if (st && st.menuOpen) break;
  if (st && st.tapVisible) await safeEval(page, () => document.getElementById('title-tap-start').click()).catch(() => {});
  if (Date.now() - t0 > 300000) throw new Error('タイトルメニューが開かない');
  await sleep(800);
}
for (let t0 = Date.now();;) {
  const ok = await safeEval(page, () => { const b = document.getElementById('btn-title-new'); return !!b && b.getClientRects().length > 0; }).catch(() => false);
  if (ok) break;
  if (Date.now() - t0 > 300000) throw new Error('新規ボタンが出ない');
  await sleep(1000);
}
await safeEval(page, () => document.getElementById('btn-title-new').click());
for (let t0 = Date.now(), lastClick = Date.now();;) {
  const st = await safeEval(page, () => ({ confirm: window.confirmDialogOpen === true, appearance: document.getElementById('appearance-modal')?.classList.contains('show') })).catch(() => null);
  if (st && st.appearance) break;
  if (st && st.confirm) await safeEval(page, () => document.getElementById('btn-generic-confirm-yes').click()).catch(() => {});
  else if (Date.now() - lastClick > 15000) { lastClick = Date.now(); await safeEval(page, () => { const b = document.getElementById('btn-title-new'); if (b) b.click(); }).catch(() => {}); }
  if (Date.now() - t0 > 900000) throw new Error('見た目モーダルが開かない');
  await sleep(1000);
}
for (let t0 = Date.now();;) {
  const ok = await safeEval(page, () => !!document.getElementById('btn-appearance-start')).catch(() => false);
  if (ok) break;
  if (Date.now() - t0 > 180000) throw new Error('開始ボタンが無い');
  await sleep(1000);
}
await safeEval(page, () => { const b = document.getElementById('btn-appearance-start'); b.scrollIntoView({ block: 'center' }); b.click(); });
for (let t0 = Date.now();;) {
  const s = await safeEval(page, () => ({ cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null, dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false, island: typeof islandPlayer !== 'undefined' && !!islandPlayer, overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })() })).catch(() => null);
  if (s && s.dlg) { await safeEval(page, () => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {}); await sleep(120); continue; }
  if (s && !s.cut && s.island && s.overlay) break;
  if (Date.now() - t0 > 300000) throw new Error('島で動けるようにならない');
  await sleep(400);
}
for (let t0 = Date.now();;) {
  const st = await safeEval(page, () => ({ bodyTitleActive: document.body.classList.contains('title-screen-active'), setupFn: typeof window.setupStage6Floor1, fullyLoaded: typeof window.isGameFullyLoaded === 'function' ? window.isGameFullyLoaded() : false })).catch(() => null);
  if (st && !st.bodyTitleActive && st.setupFn === 'function' && st.fullyLoaded) break;
  if (Date.now() - t0 > 300000) throw new Error('ステージ6の準備が整わない');
  await sleep(800);
}
console.log('[ready] island');

async function closeDialogues() {
  for (let i = 0; i < 20; i++) {
    const st = await safeEval(page, () => ({ dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false, choice: !!document.querySelector('.dialogue-choice-btn') })).catch(() => null);
    if (!st || !st.dlg) break;
    if (st.choice) await safeEval(page, () => document.querySelector('.dialogue-choice-btn')?.click()).catch(() => {});
    else await safeEval(page, () => { try { dialogueQueue.length = 0; } catch {} if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {});
    await sleep(600);
  }
}
async function enterFloor(fnName) {
  await safeEval(page, () => { if (typeof window.closeIslandOverlay === 'function') window.closeIslandOverlay(); });
  await safeEval(page, (fn) => { window[fn](); }, fnName);
  for (let t0 = Date.now();;) {
    const s = await safeEval(page, () => ({ stage: typeof currentStageNo !== 'undefined' ? currentStageNo : null, player: !!window.player })).catch(() => null);
    if (s && s.stage === 6 && s.player) break;
    if (Date.now() - t0 > 180000) throw new Error('ステージ6に入れない: ' + fnName);
    await sleep(500);
  }
  await closeDialogues();
  await sleep(1500);
}
async function moveTo(c, r, dx = 0, dz = 0, rotY = Math.PI) {
  await safeEval(page, () => { try { dialogueQueue.length = 0; } catch {} if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {});
  await safeEval(page, ({ c, r, dx, dz, rotY }) => {
    const X = (0, eval)('cellToWorldX'), Z = (0, eval)('cellToWorldZ');
    const p = window.player;
    if (p) { p.position.set(X(c) + dx, 0, Z(r) + dz); p.rotation.y = rotY; }
    (window.fieldPartyModels || []).forEach((m, i) => m.position.set(X(c) + dx, 0, Z(r) + dz + 1.3 * (i + 1)));
  }, { c, r, dx, dz, rotY });
  await sleep(2500);
}
async function badgeText() {
  return safeEval(page, () => document.getElementById('stage6-tide-badge')?.textContent || '').catch(() => '');
}

/* ---- 1階: 潮の時刻を固定して満潮/干潮を確実に撮る ---- */
await enterFloor('setupStage6Floor1');
// updateStage6Tide は Date.now() 基準。入場直後の時刻に固定すると満潮のままになる
await safeEval(page, () => {
  const base = Date.now();
  window.__s6DateBase = base;
  Date.now = () => window.__s6DateBase;
});
await sleep(3000);
for (let i = 0; i < 4; i++) {
  const t = await badgeText();
  if (t && t.includes('満潮')) break;
  await safeEval(page, () => { window.__s6DateBase += 45000; });
  await sleep(3000);
}
console.log('[badge high]', await badgeText());
const river1 = await safeEval(page, () => {
  const dbg = window.getSurpriseElementsDebug ? window.getSurpriseElementsDebug() : null;
  return dbg ? dbg.chocoRivers : null;
}).catch(() => null);
console.log('[f1 chocoRivers]', JSON.stringify(river1));
await moveTo(0, 0, 1.2, 0); // 小部屋の扉の手前
await shot(page, 'f1-niche-high.png');
await moveTo(5, 2, 0, 0); // 潮の橋の北側
await shot(page, 'f1-bridge-high.png');

/* ---- 1階: 干潮へ進める ---- */
await safeEval(page, () => { window.__s6DateBase += 45000; });
for (let t0 = Date.now();;) {
  const t = await badgeText();
  if (t && t.includes('干潮')) break;
  if (Date.now() - t0 > 180000) throw new Error('干潮にならない: ' + t);
  await sleep(2000);
}
console.log('[badge low]', await badgeText());
await moveTo(0, 0, 1.2, 0);
await shot(page, 'f1-niche-low.png');
await moveTo(5, 2, 0, 0);
await shot(page, 'f1-bridge-low.png');

/* ---- 2階: ベルトの筋と金の門 ---- */
await enterFloor('setupStage6Floor2');
const river2 = await safeEval(page, () => {
  const dbg = window.getSurpriseElementsDebug ? window.getSurpriseElementsDebug() : null;
  return dbg ? dbg.chocoRivers : null;
}).catch(() => null);
console.log('[f2 chocoRivers]', JSON.stringify(river2));
await moveTo(5, 7, 0, 1.2); // 金の門の前(南の輪)
await shot(page, 'f2-gate-a.png');
await sleep(1800);
await shot(page, 'f2-gate-b.png');
await moveTo(7, 5, 0, 0); // 東の輪
await shot(page, 'f2-belt-a.png');
await sleep(1800);
await shot(page, 'f2-belt-b.png');

console.log('STAGE6 TIDE CLARITY SHOT: OK');
await browser.close();
server.close();
