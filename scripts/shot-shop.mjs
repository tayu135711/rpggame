// 店画面のスクリーンショット専用 (売り子の見え方確認)
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'dash-preview');
const PORT = 8979;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`;
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/`;

let browser = null;
try {
  for (;;) {
    const ok = await new Promise((resolve) => {
      const req = http.get(BASE, (res) => { res.resume(); resolve(res.statusCode === 200); });
      req.on('error', () => resolve(false));
      req.setTimeout(3000, () => { req.destroy(); resolve(false); });
    });
    if (ok) break;
    await sleep(500);
  }
  browser = await chromium.launch({
    executablePath: CHROME,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
  });
  const ctx = await browser.newContext({ viewport: { width: 960, height: 600 } });
  const page = await ctx.newPage();
  await page.route('**/*.mp3', (route) => route.abort());
  await page.route('**/*.{png,jpg,jpeg,webp}', (route) => route.abort());
  page.on('pageerror', (e) => console.log('[pageerror] ' + String(e).slice(0, 200)));
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 });

  const boot = () => page.evaluate(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const g = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    const t0 = Date.now();
    let appearanceStarted = false;
    for (;;) {
      const tap = document.getElementById('title-tap-start');
      const o = document.getElementById('island-overlay');
      const cut = g('openingCutscenePlaying');
      const dlg = g('dialogueOpen');
      const island = !!g('islandPlayer');
      const overlay = !!o && o.style.display !== 'none';
      if (!cut && island && overlay && !dlg) return 'island';
      if (Date.now() - t0 > 120000) return 'timeout';
      if (dlg) {
        const b = document.querySelector('.quiz-option-btn');
        if (b) b.click(); else if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
        await sleep(250); continue;
      }
      const appearance = document.getElementById('appearance-modal')?.classList.contains('show');
      if (appearance && !appearanceStarted) {
        document.getElementById('btn-appearance-start')?.click();
        appearanceStarted = true;
        await sleep(500); continue;
      }
      if (window.confirmDialogOpen === true) { document.getElementById('btn-generic-confirm-yes')?.click(); await sleep(500); continue; }
      if (document.getElementById('daily-notice-modal')?.classList.contains('show')) { document.getElementById('btn-daily-notice-ok')?.click(); await sleep(500); continue; }
      const menuOpen = document.getElementById('title-screen')?.classList.contains('title-menu-open') || document.querySelector('.title-menu-open') !== null;
      const tapVisible = !!tap && tap.getClientRects().length > 0 && getComputedStyle(tap).display !== 'none';
      if (tapVisible && !menuOpen) { tap.click(); await sleep(700); continue; }
      if (menuOpen) { document.getElementById('btn-title-new')?.click(); await sleep(700); continue; }
      if (cut) return 'cutscene';
      await sleep(700);
    }
  }).catch((e) => 'eval-error:' + String(e).slice(0, 120));

  for (let i = 0; i < 10; i++) {
    const st = await boot();
    console.log('[boot] ' + st);
    if (st === 'island') break;
    await sleep(1000);
  }

  const shop = await page.evaluate(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const g = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    if (typeof window.closeTitleScreen === 'function') window.closeTitleScreen();
    const ts = document.getElementById('title-screen');
    if (ts) ts.style.display = 'none';
    try { eval('openItemShop()'); } catch (e) { return { err: String(e).slice(0, 200) }; }
    await sleep(6000);
    // 挨拶の会話を送って店の画面を見せる
    for (let i = 0; i < 6 && g('dialogueOpen'); i++) {
      try { eval('advanceDialogue()'); } catch (e) {}
      await sleep(400);
    }
    await sleep(1500);
    const screen = document.getElementById('shop-screen');
    return { opened: !!screen && screen.style.display === 'block' };
  }).catch((e) => ({ err: String(e).slice(0, 200) }));
  console.log('[shop] ' + JSON.stringify(shop));
  await page.screenshot({ path: path.join(OUT, 'shop-npc2.png') }).catch(() => {});
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
