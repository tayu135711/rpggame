// タイトル作り込みの見た目撮影だけを行う短い確認 (2026/12/06)。
// スプラッシュ/タイトル/お知らせカード/ローディングを撮る。
// 使い方: npm run build のあと node scripts/e2e-title-shots.mjs
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'e2e-report', 'title-screen');
fs.mkdirSync(outDir, { recursive: true });
const PORT = 8957;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`;
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

try {
  for (let i = 0; i < 30; i++) {
    try { const r = await fetch(`http://127.0.0.1:${PORT}/index.html`); if (r.ok) break; } catch (e) { await sleep(400); }
  }
  const browser = await chromium.launch({
    executablePath: CHROME,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
  });
  for (const [name, viewport] of [['pc', { width: 1280, height: 720 }], ['phone-landscape', { width: 844, height: 390 }]]) {
    const ctx = await browser.newContext({ viewport, serviceWorkers: 'block', hasTouch: viewport.width < 900 });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 200)));
    const shot = async (file) => {
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))).catch(() => {});
      await page.screenshot({ path: path.join(outDir, `${name}-${file}.png`), timeout: 120000 });
      console.log(`[shot] ${name}-${file}.png`);
    };
    await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'domcontentloaded', timeout: 120000 });
    // スプラッシュ(読み込み中を狙う)
    await page.waitForSelector('#boot-loading-screen', { state: 'attached', timeout: 60000 }).catch(() => {});
    await sleep(900);
    await shot('01-splash');
    // タイトル到達
    await page.waitForFunction(() => !document.getElementById('boot-loading-screen'), { timeout: 240000 }).catch(() => {});
    await page.waitForSelector('#title-tap-start', { state: 'visible', timeout: 240000 });
    await sleep(3000);
    await shot('02-title');
    // お知らせカードの見た目(DOMへ直接文面を入れて表示する。表示の流れ自体は e2e-title-screen で確認済み)
    await page.evaluate(() => {
      const modal = document.getElementById('daily-notice-modal');
      const body = document.getElementById('daily-notice-body');
      body.innerHTML = [
        '<div class="daily-notice-item">🎣 <strong>きょうは釣り大会の日！</strong> 釣った魚が大会の記録に入るよ</div>',
        '<div class="daily-notice-item">🍞 きょうは水曜！ 実りのオアシスで「おかし工房の市場」が開いてるよ</div>',
      ].join('');
      modal.classList.add('show');
      modal.setAttribute('aria-hidden', 'false');
    });
    await sleep(700);
    await shot('07-notice-card');
    await page.evaluate(() => {
      const modal = document.getElementById('daily-notice-modal');
      modal.classList.remove('show');
      modal.setAttribute('aria-hidden', 'true');
      if (typeof window.showTransitionLoading === 'function') window.showTransitionLoading('battle');
    });
    await sleep(900);
    await shot('08-loading-battle');
    await ctx.close();
  }
  await browser.close();
  console.log('完了');
} finally {
  server.kill();
}
