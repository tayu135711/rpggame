#!/usr/bin/env node
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = process.argv[2] || 'dist-before';
const PORT = 8997;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
const rawSave = JSON.parse(fs.readFileSync(path.join(root, '..', 'playthrough-run', 'save-ending.json'), 'utf8'));
const inner = typeof rawSave.capture_rpg_save_v1 === 'string' ? JSON.parse(rawSave.capture_rpg_save_v1) : rawSave.capture_rpg_save_v1;
const SAVE = JSON.stringify(inner);
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', path.join(root, dir)], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/index.html`;
let browser;
try {
  for (;;) { const ok = await new Promise((res) => { const q = http.get(BASE, (r) => { r.resume(); res(r.statusCode === 200); }); q.on('error', () => res(false)); q.setTimeout(3000, () => { q.destroy(); res(false); }); }); if (ok) break; await sleep(500); }
  browser = await chromium.launch({ executablePath: CHROME, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage', '--renderer-process-limit=1'] });
  const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 300)));
  page.on('console', (m) => { if (m.type() === 'error') console.log('[console]', m.text().slice(0, 300)); });
  page.on('requestfailed', (r) => console.log('[reqfail]', r.url().slice(-80), r.failure()?.errorText));
  await page.route('https://fonts.googleapis.com/**', (r) => r.abort()).catch(() => {});
  await page.route('https://fonts.gstatic.com/**', (r) => r.abort()).catch(() => {});
  await page.addInitScript((save) => {
    try { localStorage.setItem('capture_rpg_save_v1', save); localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({ renderScale: '0.5', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 0 })); } catch (e) {}
    try { Object.defineProperty(navigator, 'serviceWorker', { value: { register: () => Promise.resolve({ update: () => Promise.resolve(), addEventListener: () => {} }), addEventListener: () => {}, controller: null } }); } catch (e) {}
  }, SAVE);
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 });
  console.log('goto done');
  for (let i = 0; i < 24; i++) {
    const st = await page.evaluate(() => ({
      loaded: typeof window.isGameFullyLoaded === 'function' ? window.isGameFullyLoaded() : 'no-fn',
      progress: typeof window.getGameScriptLoadProgress === 'function' ? window.getGameScriptLoadProgress() : null,
      err: typeof window.getGameScriptLoadError === 'function' ? String(window.getGameScriptLoadError()) : null,
      boot: document.getElementById('boot-loading-status')?.textContent || '',
      cont: (() => { const b = document.getElementById('btn-title-continue'); return b ? !b.disabled : null; })(),
    })).catch((e) => ({ evalErr: String(e).slice(0, 200) }));
    console.log(new Date().toISOString(), JSON.stringify(st));
    if (st.loaded === true) break;
    await sleep(10000);
  }
} catch (e) { console.log('[fatal]', String(e && e.stack || e).slice(0, 1500)); }
finally { try { if (browser) await browser.close(); } catch (e) {} try { server.kill(); } catch (e) {} }
