#!/usr/bin/env node
/* ステージ選択プレビュー(ジオラマ)の霧・明るさ確認 (2026/12/10)
   dist のタイトル画面から getStagePreviewDioramaUrl を呼び、指定ステージの
   プレビュー画像を保存する。変更前後の比較用。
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
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
  });
  const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('[pageerror] ' + String(e).slice(0, 200)));
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForFunction(
    () => typeof window.getStagePreviewDioramaUrl === 'function',
    null, { timeout: 900000 },
  );
  console.log('diorama ready');
  for (const stageNo of stages) {
    const dataUrl = await page.evaluate((no) => window.getStagePreviewDioramaUrl(no), stageNo);
    if (!dataUrl) { console.log(`stage ${stageNo}: no diorama`); continue; }
    const file = path.join(OUT, `stage${stageNo}-${label}.png`);
    fs.writeFileSync(file, Buffer.from(dataUrl.split(',')[1], 'base64'));
    console.log(`stage ${stageNo}: saved ${file}`);
  }
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
