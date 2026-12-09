// ギョロリ大王(イベント105新ボス)の見た目確認用スクリーンショット (2026/12/09)
// character-check.html で idx80 のカードを撮る。使い方: npm run build のあと node scripts/e2e-gyoro-check.mjs
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'dash-preview');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8978;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`;
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/character-check.html`;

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
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
  });
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 800 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('[pageerror] ' + String(e).slice(0, 200)));
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 120000 });
  // カード生成を待つ
  const ready = await page.waitForFunction(() => {
    const cards = document.querySelectorAll('.card, [class*="card"]');
    return cards.length > 80;
  }, null, { timeout: 120000 }).then(() => true).catch(() => false);
  console.log('cards ready:', ready);
  await sleep(3000);
  const info = await page.evaluate(() => {
    const types = window.ENEMY_TYPES || [];
    const t = types[80];
    return { count: types.length, name80: t ? t.name : null, boss105: (window.STAGE_BOSS_TYPE_IDX || {})[105] };
  });
  console.log(JSON.stringify(info));
  // ギョロリ大王のカードを探して撮る
  const handle = await page.evaluateHandle(() => {
    const els = [...document.querySelectorAll('*')];
    const label = els.find((e) => e.children.length === 0 && e.textContent && e.textContent.trim() === 'ギョロリ大王');
    if (!label) return null;
    let card = label;
    for (let i = 0; i < 6 && card.parentElement; i++) {
      card = card.parentElement;
      if (card.querySelector('canvas')) break;
    }
    return card;
  });
  const el = handle.asElement();
  if (el) {
    await el.scrollIntoViewIfNeeded();
    await sleep(2000);
    await el.screenshot({ path: path.join(OUT, 'gyoro-king.png') });
    console.log('screenshot saved');
  } else {
    await page.screenshot({ path: path.join(OUT, 'gyoro-king-full.png') });
    console.log('card not found; full screenshot saved');
  }
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
