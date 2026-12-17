#!/usr/bin/env node
/* 魔法のフォーク「なぞり」案内線の実ブラウザ撮影 (2026/12/17)
   7文字すべての案内線を PC 1280x720 とスマホ横持ち 740x360 で撮影し、
   プロンプト文の文字と一致すること・キャンバスが画面内に収まることを確認する。
   使い方: npm run build のあと node scripts/e2e-finisher-draw-guide.mjs
   出力: e2e-report/finisher-draw-guide/ */
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'finisher-draw-guide');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8998;
const CHROME = process.env.CHROME_PATH
  || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
const server = spawn('python3', ['-c',
  `import http.server, functools, sys\n` +
  `handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=sys.argv[1])\n` +
  `http.server.ThreadingHTTPServer(('127.0.0.1', ${PORT}), handler).serve_forever()`,
  path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/`;
const CHARS = ['く', 'し', 'つ', 'へ', 'て', 'ん', 'ろ'];

let passed = 0, failed = 0;
const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail: String(detail) });
  if (ok) { passed++; console.log('  [PASS] ' + name); }
  else { failed++; console.log('  [FAIL] ' + name + (detail ? ' — ' + detail : '')); }
}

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
    timeout: 600000,
  });

  const views = [
    { name: 'pc', width: 1280, height: 720 },
    { name: 'phone', width: 740, height: 360 },
  ].filter((v) => !process.env.E2E_ONLY || v.name === process.env.E2E_ONLY);

  for (const view of views) {
    console.log(`== ${view.name} ${view.width}x${view.height}`);
    const ctx = await browser.newContext({
      viewport: { width: view.width, height: view.height },
      serviceWorkers: 'block',
    });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => console.log('[pageerror] ' + String(e).slice(0, 300)));
    await page.route('**/*.mp3', (route) => route.abort());
    await page.route('https://fonts.googleapis.com/**', (r) => r.abort());
    await page.route('https://fonts.gstatic.com/**', (r) => r.abort());
    await page.route('**/*.{png,jpg,jpeg,webp}', (route) => route.abort());
    await page.addInitScript(() => {
      try {
        localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({
          renderScale: '0.5', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 0,
        }));
        if (navigator.serviceWorker) {
          navigator.serviceWorker.register = () => Promise.reject(new Error('stub'));
        }
      } catch (e) { /* 既定のまま */ }
    });

    await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 600000 });
    // ミニゲーム関数が読み込まれるまで待つ
    let ready = false;
    for (let i = 0; i < 300 && !ready; i++) {
      ready = await page.evaluate(() =>
        typeof window.showFinisherDrawMinigame === 'function'
        && !!document.getElementById('finisher-draw-canvas')).catch(() => false);
      if (!ready) await sleep(400);
    }
    check(`${view.name} 読み込み`, ready);
    if (!ready) { await ctx.close(); continue; }

    for (let ci = 0; ci < CHARS.length; ci++) {
      const char = CHARS[ci];
      // 乱数を固定して対象文字を選ばせる
      const info = await page.evaluate((idx) => {
        // 戦闘画面の外(タイトル)から開くため、オーバーレイを body 直下へ移して表示する
        const ov = document.getElementById('finisher-draw-overlay');
        if (ov.parentElement !== document.body) {
          document.body.appendChild(ov);
          ov.style.position = 'fixed';
          ov.style.inset = '0';
        }
        // 背景の3D描画を止めて撮影を軽くする(案内線キャンバスは残す)
        document.querySelectorAll('canvas').forEach((c) => {
          if (c.id !== 'finisher-draw-canvas') c.style.display = 'none';
        });
        document.body.style.background = '#140a28';
        const orig = Math.random;
        Math.random = () => (idx + 0.5) / 7;
        try { window.showFinisherDrawMinigame(() => {}); } finally { Math.random = orig; }
        const prompt = document.getElementById('finisher-draw-prompt')?.textContent || '';
        const canvas = document.getElementById('finisher-draw-canvas');
        const r = canvas.getBoundingClientRect();
        const overlay = document.getElementById('finisher-draw-overlay');
        return {
          prompt,
          shown: overlay.classList.contains('show'),
          rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height },
          vw: window.innerWidth, vh: window.innerHeight,
        };
      }, ci);
      check(`${view.name} 「${char}」プロンプト一致`, info.prompt.includes(`「${char}」`), info.prompt);
      check(`${view.name} 「${char}」キャンバスが画面内`,
        info.shown && info.rect.left >= 0 && info.rect.top >= 0
        && info.rect.right <= info.vw + 1 && info.rect.bottom <= info.vh + 1
        && info.rect.width > 100,
        JSON.stringify(info.rect));
      await sleep(350);
      // 変更した「て」「ん」「ろ」だけ、案内線まわりを切り取って撮影する
      if (ci >= 4) {
        const clip = {
          x: Math.max(0, info.rect.left - 90),
          y: Math.max(0, info.rect.top - 70),
          width: Math.min(info.vw, info.rect.width + 180),
          height: Math.min(info.vh, info.rect.height + 90),
        };
        clip.width = Math.min(clip.width, info.vw - clip.x);
        clip.height = Math.min(clip.height, info.vh - clip.y);
        await page.screenshot({ path: path.join(OUT, `${view.name}-${ci}-${char}.png`), clip, timeout: 240000 });
      }
      // 制限時間切れ→飛行→結果表示が終わってオーバーレイが閉じるまで待つ
      let closed = false;
      for (let i = 0; i < 60 && !closed; i++) {
        closed = await page.evaluate(() =>
          !document.getElementById('finisher-draw-overlay').classList.contains('show')).catch(() => false);
        if (!closed) await sleep(400);
      }
      check(`${view.name} 「${char}」終了後に閉じる`, closed);
    }
    await ctx.close();
  }
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify({ passed, failed, results }, null, 2));
console.log(`\n結果: ${passed} PASS / ${failed} FAIL`);
process.exit(failed ? 1 : 0);
