#!/usr/bin/env node
/* ステージ選択プレビュー(ジオラマ)の霧・明るさ確認 (2026/12/10)
   セーブを入れて島→ステージ選択→ステージを選ぶと window.getStagePreviewDioramaUrl が
   定義される(selectStage 内で代入)。指定ステージのプレビュー画像とステージ選択画面を保存する。
   使い方: npm run build のあと node scripts/e2e-stage-preview-fog.mjs <before|after> [stage...] */
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const label = process.argv[2] || 'after';
const stages = (process.argv[3] ? process.argv.slice(3) : ['5', '1', '7']).map(Number);
const OUT = path.join(root, 'e2e-report', 'stage-preview-fog');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8983;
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
  const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('[pageerror] ' + String(e).slice(0, 200)));
  page.on('crash', () => console.log('[crash] renderer crashed'));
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
  await page.waitForFunction(
    () => typeof window.isGameFullyLoaded === 'function' && window.isGameFullyLoaded(),
    null, { timeout: 900000, polling: 500 },
  );
  console.log('loaded');
  // つづきから → 島
  await page.waitForFunction(() => {
    const b = document.getElementById('btn-title-continue');
    return b && !b.disabled;
  }, null, { timeout: 300000, polling: 500 });
  await page.evaluate(() => document.getElementById('btn-title-continue')?.click());
  await sleep(4000);
  // 島の会話・案内を閉じる
  await page.evaluate(() => {
    try {
      if (typeof dialogueQueue !== 'undefined') dialogueQueue.length = 0;
      if (typeof dialogueOnComplete !== 'undefined') dialogueOnComplete = null;
      if (typeof advanceDialogue === 'function') advanceDialogue();
    } catch (e) { /* noop */ }
    document.querySelectorAll('.modal-overlay, .game-modal').forEach((el) => {
      if (el instanceof HTMLElement) el.style.display = 'none';
    });
  }).catch(() => {});
  await sleep(1000);
  // ステージ選択を開いてステージ5を選ぶ(getStagePreviewDioramaUrl が定義される)
  await page.evaluate(() => { if (typeof openStageSelectScreen === 'function') openStageSelectScreen(); });
  await sleep(1500);
  await page.evaluate(() => {
    const st = (typeof STAGES !== 'undefined') ? STAGES.find((s) => s.no === 5) : null;
    if (st && typeof selectStage === 'function') selectStage(st, null);
  });
  await page.waitForFunction(
    () => typeof window.getStagePreviewDioramaUrl === 'function',
    null, { timeout: 300000, polling: 500 },
  );
  console.log('diorama ready');
  for (const stageNo of stages) {
    const dataUrl = await page.evaluate((no) => window.getStagePreviewDioramaUrl(no), stageNo);
    if (!dataUrl) { console.log(`stage ${stageNo}: null`); continue; }
    const buf = Buffer.from(dataUrl.split(',')[1], 'base64');
    const file = path.join(OUT, `${label}-stage${stageNo}.png`);
    fs.writeFileSync(file, buf);
    console.log(`saved ${file} (${buf.length} bytes)`);
  }
  // ステージ選択画面の撮影(アニメーションで固まることがあるので最後に・失敗しても続行)
  try {
    await sleep(1000);
    await page.screenshot({ path: path.join(OUT, `${label}-stage-select.png`), timeout: 120000, animations: 'disabled' });
    console.log('stage-select screenshot saved');
  } catch (e) {
    console.log('stage-select screenshot failed: ' + String(e).slice(0, 160));
  }
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
