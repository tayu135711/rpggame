import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8984;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', process.env.DIST_DIR || path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/index.html`;
const probe = () => new Promise((resolve) => {
  const req = http.get(BASE, (res) => { res.resume(); resolve(res.statusCode === 200); });
  req.on('error', () => resolve(false));
  req.setTimeout(3000, () => { req.destroy(); resolve(false); });
});
for (let i = 0; i < 120; i++) { if (await probe()) break; await sleep(500); }
const browser = await chromium.launch({
  executablePath: CHROME,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage', '--js-flags=--max-old-space-size=512'],
});
const ctx = await browser.newContext({ viewport: { width: 800, height: 450 } });
const page = await ctx.newPage();
page.on('crash', () => console.log('[crash] renderer crashed'));
page.on('close', () => console.log('[close] page closed'));
page.on('pageerror', (e) => console.log('[pageerror] ' + String(e).slice(0, 300)));
page.on('console', (m) => { if (m.type() === 'error') console.log('[console.error] ' + m.text().slice(0, 300)); });
page.on('requestfailed', (r) => console.log('[reqfail] ' + r.url().slice(0, 160) + ' ' + (r.failure()?.errorText || '')));
await page.route('https://fonts.googleapis.com/**', (r) => r.abort()).catch(() => {});
await page.route('https://fonts.gstatic.com/**', (r) => r.abort()).catch(() => {});
await page.addInitScript(() => {
  try {
    localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({
      renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 0,
    }));
  } catch (e) { /* noop */ }
  try {
    Object.defineProperty(navigator, 'serviceWorker', {
      value: {
        register: () => Promise.resolve({ update: () => Promise.resolve(), addEventListener: () => {} }),
        addEventListener: () => {},
        controller: null,
      },
    });
  } catch (e) { /* noop */ }
});
await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 });
console.log('goto done');
for (let i = 0; i < 12; i++) {
  await sleep(10000);
  const info = await page.evaluate(() => ({
    readyState: document.readyState,
    diorama: typeof window.getStagePreviewDioramaUrl,
    roster: typeof window.renderPartyRoster,
    fullyLoaded: typeof window.isGameFullyLoaded === 'function' ? window.isGameFullyLoaded() : 'n/a',
    progress: typeof window.getGameScriptLoadProgress === 'function' ? window.getGameScriptLoadProgress() : 'n/a',
    loadError: typeof window.getGameScriptLoadError === 'function' ? String(window.getGameScriptLoadError()) : 'n/a',
  })).catch((e) => ({ err: String(e).slice(0, 200) }));
  console.log(`t=${(i + 1) * 10}s`, JSON.stringify(info));
  if (info.diorama === 'function') break;
}
await browser.close();
server.kill();
