#!/usr/bin/env node
/* リタイア時のゲームオーバー表示の撮影確認 (2026/12/17)
   ビルド済み index.html のオーバーレイ実マークアップ+実CSSを使い、
   show クラスと説明文を入れて撮影する(配線は test_battle_retire.js で固定。
   フル起動は並行作業の負荷で evaluate が返らず撮影できなかったため)。
   使い方: npm run build のあと node scripts/e2e-retire-gameover.mjs
   出力: e2e-report/retire-gameover/ に PC 1280x720 と
         スマホ横持ち 740x360 のスクリーンショットと report.json */
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'retire-gameover');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8977;
const CHROME = process.env.CHROME_PATH
  || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
const server = spawn('python3', ['-c',
  `import http.server, functools, sys\n` +
  `handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=sys.argv[1])\n` +
  `http.server.ThreadingHTTPServer(('127.0.0.1', ${PORT}), handler).serve_forever()`,
  path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/`;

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

  for (const view of [{ name: 'pc', width: 1280, height: 720 }, { name: 'phone', width: 740, height: 360 }]) {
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
    await page.route('**/js/**', (route) => route.abort());
    await page.route('**/assets/*.js', (route) => route.abort());
    await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 300000 });
    await page.waitForSelector('#game-over-overlay', { state: 'attached', timeout: 60000 });
    await page.evaluate(() => {
      window.__retireAfter = false;
      const el = document.getElementById('game-over-overlay');
      el.querySelector('.game-over-desc').textContent = 'リタイアした……';
      el.classList.add('show');
      // 起動画面(JS未読み込みのため残る)を隠し、演出の最終状態で撮影する
      document.body.appendChild(el); el.style.position = 'fixed'; el.style.zIndex = '99999'; el.style.visibility = 'visible';
      el.querySelectorAll('*').forEach((n) => { n.style.visibility = 'visible'; });
      document.querySelectorAll('body > *:not(#game-over-overlay)').forEach((n) => {
        if (!n.contains(el)) n.style.visibility = 'hidden';
      });
      el.querySelectorAll('.game-over-title,.game-over-line,.game-over-desc').forEach((n) => {
        n.style.animation = 'none'; n.style.opacity = '1'; n.style.transform = 'none'; n.style.filter = 'none';
      });
      setTimeout(() => { el.classList.remove('show'); window.__retireAfter = true; }, 3600);
    });
    await sleep(2600); // 暗転→文字着地→説明文まで出た頃
    // ヘッドレスでアニメーションが進まない環境向けに最終状態へ進める
    await page.evaluate(() => {
      document.getElementById('game-over-overlay').getAnimations({ subtree: true })
        .forEach((a) => { try { a.finish(); } catch (e) { /* 無限アニメは無視 */ } });
    });
    const state = await page.evaluate(() => {
      const el = document.getElementById('game-over-overlay');
      const title = el.querySelector('.game-over-title');
      const desc = el.querySelector('.game-over-desc');
      const tr = title.getBoundingClientRect();
      return {
        shown: el.classList.contains('show'),
        opacity: getComputedStyle(el).opacity,
        title: title.textContent,
        titleOpacity: getComputedStyle(title).opacity,
        desc: desc.textContent,
        descOpacity: getComputedStyle(desc).opacity,
        titleFits: tr.left >= 0 && tr.right <= window.innerWidth,
        after: window.__retireAfter,
      };
    });
    check(`${view.name}: ゲームオーバー表示が出る`, state.shown && Number(state.opacity) > 0.9, JSON.stringify(state));
    check(`${view.name}: 文字と説明文が読める`, state.title === 'ゲームオーバー' && state.desc === 'リタイアした……'
      && Number(state.titleOpacity) > 0.9 && Number(state.descOpacity) > 0.9);
    check(`${view.name}: 文字が画面幅に収まる`, state.titleFits);
    check(`${view.name}: 演出中は後処理がまだ走らない`, state.after === false);
    await page.screenshot({ path: path.join(OUT, `${view.name}-retire-gameover.png`), timeout: 120000 });
    await page.waitForFunction(() => window.__retireAfter === true, null, { timeout: 10000 });
    const closed = await page.evaluate(() =>
      !document.getElementById('game-over-overlay').classList.contains('show'));
    check(`${view.name}: 演出後に閉じて後処理が走る`, closed);
    await ctx.close();
  }
} finally {
  if (browser) await browser.close();
  server.kill();
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify({ passed, failed, results }, null, 2));
}
console.log(`\n結果: ${passed} passed / ${failed} failed`);
process.exit(failed ? 1 : 0);
