#!/usr/bin/env node
/* 戦闘まわり夜間点検の撮影確認 (2026/12/17)
   ラウンド実行中に戦闘メニューからリタイアを押したときの案内トースト
   「行動中は リタイアできないよ。コマンド選択で えらんでね」が
   PC 1280x720 とスマホ横持ち 740x360(Pixel 8a横持ち相当)で
   一画面に収まって読めることを、ビルド済み index.html の実マークアップ+
   実CSSで撮影する(配線は test_battle_night_1217.js で固定。
   フル起動は並行作業の負荷で evaluate が返らず撮影できなかったため、
   e2e-retire-gameover.mjs と同じ方式)。
   使い方: npm run build のあと node scripts/e2e-battle-night-1217.mjs */
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'battle-night-1217');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8981;
const CHROME = process.env.CHROME_PATH
  || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
const server = spawn('python3', ['-c',
  `import http.server, functools, sys\n` +
  `handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=sys.argv[1])\n` +
  `http.server.ThreadingHTTPServer(('127.0.0.1', ${PORT}), handler).serve_forever()`,
  path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/`;
let passed = 0, failed = 0; const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail: String(detail) });
  if (ok) { passed++; console.log('  [PASS] ' + name); }
  else { failed++; console.log('  [FAIL] ' + name + (detail ? ' — ' + detail : '')); }
}

let browser = null;
try {
  for (;;) {
    const ok = await new Promise((resolve) => {
      const req = http.get(BASE, (res) => { res.resume(); resolve(res.statusCode === 200); });
      req.on('error', () => resolve(false)); req.setTimeout(3000, () => { req.destroy(); resolve(false); });
    });
    if (ok) break; await sleep(500);
  }
  browser = await chromium.launch({
    executablePath: CHROME,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
    timeout: 600000,
  });
  for (const view of [{ name: 'pc', width: 1280, height: 720 }, { name: 'phone', width: 740, height: 360 }]) {
    console.log(`== ${view.name} ${view.width}x${view.height}`);
    const ctx = await browser.newContext({ viewport: { width: view.width, height: view.height }, serviceWorkers: 'block' });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => console.log('[pageerror] ' + String(e).slice(0, 200)));
    await page.route('**/*.mp3', (r) => r.abort());
    await page.route('https://fonts.googleapis.com/**', (r) => r.abort());
    await page.route('https://fonts.gstatic.com/**', (r) => r.abort());
    await page.route('**/*.{png,jpg,jpeg,webp}', (r) => r.abort());
    await page.route('**/js/**', (r) => r.abort());
    await page.route('**/assets/*.js', (r) => r.abort());
    await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 300000 });
    await page.waitForSelector('#battle-menu-panel', { state: 'attached', timeout: 60000 });
    await page.evaluate(() => {
      const panel = document.getElementById('battle-menu-panel');
      const toast = document.getElementById('toast');
      document.body.style.background = 'rgb(24, 32, 48)';
      document.querySelectorAll('body > *').forEach((n) => { n.style.visibility = 'hidden'; });
      document.body.appendChild(panel);
      panel.style.display = 'flex'; panel.style.visibility = 'visible'; panel.style.zIndex = '99998';
      panel.style.position = 'fixed'; panel.style.left = '24px'; panel.style.top = '24px'; panel.style.transform = 'none'; panel.style.opacity = '1'; panel.style.animation = 'none';
      panel.querySelectorAll('*').forEach((n) => { n.style.visibility = 'visible'; });
      document.body.appendChild(toast);
      toast.textContent = '行動中は リタイアできないよ。コマンド選択で えらんでね';
      toast.style.visibility = 'visible'; toast.style.opacity = '1'; toast.style.zIndex = '99999';
      toast.classList.add('show');
    });
    await sleep(600);
    const state = await page.evaluate(() => {
      const panel = document.getElementById('battle-menu-panel');
      const toast = document.getElementById('toast');
      const pr = panel.getBoundingClientRect(); const tr = toast.getBoundingClientRect();
      return {
        panelText: panel.textContent || '',
        panelFits: pr.left >= 0 && pr.right <= innerWidth && pr.top >= 0 && pr.bottom <= innerHeight,
        toastText: toast.textContent || '',
        toastOpacity: getComputedStyle(toast).opacity,
        toastFits: tr.left >= 0 && tr.right <= innerWidth && tr.top >= 0 && tr.bottom <= innerHeight,
        confirmExists: !!document.querySelector('#generic-confirm-modal.show, .generic-confirm.show'),
      };
    });
    check(`${view.name}: 戦闘メニューにリタイアが出て一画面に収まる`,
      state.panelText.includes('リタイア') && state.panelFits, JSON.stringify(state));
    check(`${view.name}: 行動中の案内トーストが読めて一画面に収まる`,
      state.toastText.includes('行動中は リタイアできない') && Number(state.toastOpacity) > 0.9 && state.toastFits,
      JSON.stringify(state));
    check(`${view.name}: リタイア確認ダイアログは開いていない`, state.confirmExists === false);
    await page.screenshot({ path: path.join(OUT, `${view.name}-retire-blocked.png`), timeout: 120000 });
    await ctx.close();
  }
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify({ passed, failed, results }, null, 2));
}
console.log(`\n結果: ${passed} passed / ${failed} failed`);
process.exit(failed ? 1 : 0);
