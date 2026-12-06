// スプラッシュの見た目撮影 (2026/12/06)。読み込みが速い環境では一瞬で消えるため、
// タイトル到達後にスプラッシュ要素を差し戻して静止状態で撮る(見た目の確認専用)。
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'e2e-report', 'title-screen');
const PORT = 8959;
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
    await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await page.waitForFunction(() => !document.getElementById('boot-loading-screen'), { timeout: 240000 }).catch(() => {});
    // スプラッシュを差し戻して、演出の途中(ロゴ組み上がり直後)の状態で止める
    await page.evaluate(() => {
      const html = `<div id="boot-loading-screen" class="effect-overlay boot-splash-skip" role="status" aria-label="読み込み中">
        <div class="boot-splash-motes" aria-hidden="true"></div>
        <div id="boot-splash-stage" aria-hidden="true">
          <div id="boot-loading-logo" class="display"><span>く</span><span>う</span><span>た</span><span>び</span></div>
          <div class="boot-splash-foods">
            <span class="boot-food boot-food-rice">🍙</span>
            <span class="boot-food boot-food-carrot">🥕</span>
            <span class="boot-food boot-food-fish">🐟</span>
            <span class="boot-food boot-food-berry">🍓</span>
            <span class="boot-food boot-food-cake">🍰</span>
          </div>
        </div>
        <div id="boot-loading-sub">〜 食べて、集めて、強くなる 〜</div>
        <div id="boot-loading-status">ゲームに必要なデータを確認しています 68%</div>
        <div id="boot-loading-bar-outer"><div id="boot-loading-bar" style="width:68%"></div></div>
        <div id="boot-splash-skip-hint">タップでスキップ</div>
      </div>`;
      document.body.insertAdjacentHTML('afterbegin', html);
    });
    await sleep(800);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))).catch(() => {});
    await page.screenshot({ path: path.join(outDir, `${name}-01-splash.png`), timeout: 120000 });
    console.log(`[shot] ${name}-01-splash.png`);
    await ctx.close();
  }
  await browser.close();
  console.log('完了');
} finally {
  server.kill();
}
