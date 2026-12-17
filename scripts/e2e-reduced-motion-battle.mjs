#!/usr/bin/env node
/* 動きを減らす設定の線引きの実ブラウザ確認 (2026/12/18)
   reduced-motion ON: 画面全体のゆれ・フラッシュ倍率が0、星5の光が消える。
   ただし主人公の吹っ飛び・粒子・支援モーションの振幅は残る。
   OFF: ゆれ・フラッシュ倍率1、星5の光が出る。
   使い方: npm run build のあと node scripts/e2e-reduced-motion-battle.mjs
   出力: e2e-report/reduced-motion-battle/ (PC 1280x720 / スマホ横持ち 740x360) */
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'reduced-motion-battle');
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
  ];
  for (const view of views) {
    const ctx = await browser.newContext({
      viewport: { width: view.width, height: view.height },
      serviceWorkers: 'block',
      reducedMotion: 'no-preference',
    });
    const page = await ctx.newPage();
      page.on('pageerror', (e) => console.log('[pageerror] ' + String(e).slice(0, 200)));
      await page.route('**/*.mp3', (route) => route.abort());
      await page.route('https://fonts.googleapis.com/**', (r) => r.abort());
      await page.route('https://fonts.gstatic.com/**', (r) => r.abort());
      await page.addInitScript(() => {
        try {
          localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({
            renderScale: '0.5', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 0,
            shake: 'normal', flash: 'normal',
          }));
          if (navigator.serviceWorker) {
            navigator.serviceWorker.register = () => Promise.reject(new Error('stub'));
          }
        } catch (e) { /* 既定のまま */ }
      });
    await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 600000 });
      const start = Date.now();
      for (;;) {
        const ready = await page.evaluate(() =>
          typeof window.getScreenShakeScale === 'function'
          && typeof window.getFlashScale === 'function'
          && typeof window.playCorridorStar5Effect === 'function'
          && typeof window.triggerBattleFlash === 'function').catch(() => false);
        if (ready) break;
        if (Date.now() - start > 300000) throw new Error('読み込みタイムアウト');
        await sleep(500);
      }
    for (const reduced of [false, true]) {
      const label = `${view.name}-${reduced ? 'reduced-on' : 'reduced-off'}`;
      console.log(`== ${label} ${view.width}x${view.height}`);
      await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
      await sleep(300);

      const scales = await page.evaluate(() => ({
        reduced: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        shake: window.getScreenShakeScale(),
        flash: window.getFlashScale(),
      }));
      check(`${label} ゆれ・フラッシュ倍率`, reduced
        ? (scales.reduced && scales.shake === 0 && scales.flash === 0)
        : (!scales.reduced && scales.shake === 1 && scales.flash === 1),
        JSON.stringify(scales));

      // 戦闘フラッシュ: ONでは光らず、OFFでは光る
      const flashOpacity = await page.evaluate(() => {
        const el = document.getElementById('battle-flash');
        if (el) { el.style.opacity = '0'; }
        window.triggerBattleFlash('#ffffff', 0.8);
        return el ? Number(el.style.opacity || 0) : -1;
      });
      check(`${label} 戦闘フラッシュ`, reduced ? flashOpacity === 0 : flashOpacity > 0.5,
        `opacity=${flashOpacity}`);

      // 星5演出: 吹っ飛びと粒子は両方で残り、光量だけONで0
      const star5 = await page.evaluate(async () => {
        window.player = {
          position: { x: 0, y: 0, z: 0 },
          rotation: { x: 0, y: 0, z: 0 },
        };
        let maxZ = -Infinity, maxY = -Infinity, done = false;
        window.playCorridorStar5Effect(() => { done = true; });
        const fx = document.getElementById('corridor-star5-effect');
        const flashVar = fx ? fx.style.getPropertyValue('--corridor-flash') : '';
        const particles = document.querySelectorAll('.corridor-star5-particles span').length;
        const t0 = performance.now();
        await new Promise((resolve) => {
          const sample = () => {
            maxZ = Math.max(maxZ, window.player.position.z);
            maxY = Math.max(maxY, window.player.position.y);
            if (done || performance.now() - t0 > 6000) resolve();
            else requestAnimationFrame(sample);
          };
          requestAnimationFrame(sample);
        });
        return { flashVar, particles, maxZ, maxY, done };
      });
      check(`${label} 星5の吹っ飛びと粒子が残る`,
        star5.done && star5.particles === 42 && star5.maxZ > 2,
        JSON.stringify(star5));
      check(`${label} 星5の光量`, reduced
        ? Number(star5.flashVar) === 0
        : Number(star5.flashVar) === 1,
        `flash=${star5.flashVar}`);

      // 撮影用にもう一度出して途中を撮る
      await page.evaluate(() => {
        window.player = { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 } };
        window.playCorridorStar5Effect(() => {});
      });
      await sleep(300);
      // 撮影が遅い環境でも演出の途中を撮れるよう時計とCSSを止める
      await page.evaluate(() => {
        const st = document.createElement('style');
        st.textContent = '#corridor-star5-effect.show { opacity: 1 !important; animation: none !important; } #corridor-star5-effect.show * { animation-play-state: paused !important; animation-delay: -0.9s !important; }';
        document.head.appendChild(st);
      });
      await page.screenshot({ path: path.join(OUT, `${label}-star5.png`), timeout: 240000 });
    }
    await ctx.close();
  }
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
  fs.writeFileSync(path.join(OUT, 'report.json'),
    JSON.stringify({ passed, failed, results }, null, 2));
}
console.log(`\nreduced-motion-battle e2e: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
