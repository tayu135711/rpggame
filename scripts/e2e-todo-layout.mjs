#!/usr/bin/env node
/* やること帳カードのはみ出し確認 (2026/12/10)
   PC広画面(1280x720)とスマホ横持ち(960x540)でやること帳を開き、箱を撮影する。
   使い方: npm run build のあと node scripts/e2e-todo-layout.mjs <before|after> */
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const label = process.argv[2] || 'after';
const OUT = path.join(root, 'e2e-report', 'todo-layout');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8985;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
const SAVE = fs.readFileSync(path.join(root, '..', 'playthrough-run', 'save-ending.json'), 'utf8');
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', process.env.DIST_DIR || path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/index.html`;

let browser = null;
try {
  const probe = () => new Promise((resolve) => {
    const req = http.get(BASE, (res) => { res.resume(); resolve(res.statusCode === 200); });
    req.on('error', () => resolve(false));
    req.setTimeout(3000, () => { req.destroy(); resolve(false); });
  });
  const t0 = Date.now();
  for (;;) {
    if (await probe()) break;
    if (Date.now() - t0 > 60000) throw new Error('配信サーバーが起動しない');
    await sleep(500);
  }
  browser = await chromium.launch({
    executablePath: CHROME,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'],
  });
  for (const vp of [{ name: 'pc', width: 1280, height: 720 }, { name: 'phone', width: 960, height: 540 }]) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => console.log('[pageerror] ' + String(e).slice(0, 160)));
    // フォント取得の待ちとタイトル3Dの重さで起動が詰まるのを避ける(e2e-battle-visuals と同じ手当て)
    await page.route('https://fonts.googleapis.com/**', (r) => r.abort()).catch(() => {});
    await page.route('https://fonts.gstatic.com/**', (r) => r.abort()).catch(() => {});
    await page.addInitScript((save) => {
      try {
        localStorage.setItem('capture_rpg_save_v1', save);
        localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({
          renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 0,
        }));
      } catch (e) { /* noop */ }
      // SW の controllerchange リロードで二重起動→クラッシュするのを防ぐ
      try {
        Object.defineProperty(navigator, 'serviceWorker', {
          value: {
            register: () => Promise.resolve({ update: () => Promise.resolve(), addEventListener: () => {} }),
            addEventListener: () => {},
            controller: null,
          },
        });
      } catch (e) { /* noop */ }
    }, SAVE);
    await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 });
    await page.waitForFunction(() => typeof window.isGameFullyLoaded === 'function' && window.isGameFullyLoaded() && typeof window.openTodoBook === 'function', null, { timeout: 900000, polling: 500 });
    // つづきから → 島(やること帳の中身はセーブ適用後の状態で出す)
    await page.waitForFunction(() => {
      const b = document.getElementById('btn-title-continue');
      return b && !b.disabled;
    }, null, { timeout: 300000, polling: 500 });
    await page.evaluate(() => document.getElementById('btn-title-continue')?.click());
    await sleep(4000);
    await page.evaluate(() => {
      try {
        if (typeof dialogueQueue !== 'undefined') dialogueQueue.length = 0;
        if (typeof dialogueOnComplete !== 'undefined') dialogueOnComplete = null;
        if (typeof advanceDialogue === 'function') advanceDialogue();
      } catch (e) { /* noop */ }
    }).catch(() => {});
    await sleep(1000);
    await page.evaluate(() => window.openTodoBook());
    await sleep(1200);
    const box = await page.evaluate(() => {
      const el = document.getElementById('todo-box');
      const r = el.getBoundingClientRect();
      // はみ出し検査: 各カードの内容がカードの枠内に収まっているか
      let overflow = 0;
      document.querySelectorAll('.todo-entry').forEach((card) => {
        const cr = card.getBoundingClientRect();
        card.querySelectorAll('.todo-tier-row, .todo-entry-body').forEach((row) => {
          const rr = row.getBoundingClientRect();
          if (rr.bottom > cr.bottom + 1) overflow++;
        });
      });
      return { x: r.x, y: r.y, width: r.width, height: r.height, overflow, cards: document.querySelectorAll('.todo-entry').length };
    });
    console.log(`${vp.name}: cards=${box.cards} overflowRows=${box.overflow}`);
    try {
      await page.screenshot({ path: path.join(OUT, `todo-${vp.name}-${label}.png`), clip: { x: Math.max(0, box.x), y: Math.max(0, box.y), width: box.width, height: box.height }, timeout: 120000, animations: 'disabled' });
    } catch (e) {
      console.log(`${vp.name}: screenshot failed: ` + String(e).slice(0, 120));
    }
    await ctx.close();
  }
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
