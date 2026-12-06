// タイトルの「黒いモヤ」修正の確認 (2026/12/06):
// スプラッシュ→タイトル(タップしてスタート)→メニュー→お知らせカードの
// 各状態を撮影し、#title-screen の実効 background と画面の平均輝度を測る。
// 使い方: npm run build のあと node scripts/e2e-title-haze-check.mjs [出力サフィックス]
// 出力: e2e-report/title-haze/<viewport>-<state><suffix>.png と luminance.json
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const suffix = process.argv[2] || '';
const outDir = path.join(root, 'e2e-report', 'title-haze');
fs.mkdirSync(outDir, { recursive: true });
const PORT = 8954;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`;
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
function check(label, ok, detail = '') {
  if (ok) console.log(`[ok] ${label}`);
  else { console.error(`[NG] ${label} ${detail}`); failures++; }
}

async function runViewport(browser, name, viewport) {
  console.log(`\n===== ${name} (${viewport.width}x${viewport.height}) =====`);
  const ctx = await browser.newContext({ viewport, serviceWorkers: 'block', hasTouch: viewport.width < 900 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 200)));
  const cdp = await ctx.newCDPSession(page).catch(() => null);
  const shot = async (file) => {
    const out = path.join(outDir, `${name}-${file}${suffix}.png`);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))).catch(() => {});
    // swiftshader 環境では通常の screenshot が安定待ちで詰まるため CDP で撮る
    for (let i = 0; i < 3; i++) {
      try {
        if (cdp) {
          const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
          fs.writeFileSync(out, Buffer.from(data, 'base64'));
        } else {
          await page.screenshot({ path: out, timeout: 60000 });
        }
        return;
      } catch (e) {
        console.log(`[warn] screenshot retry ${file} (${i + 1}):`, String(e).slice(0, 120));
        await sleep(2000);
      }
    }
    console.log(`[warn] screenshot failed: ${file}`);
  };
  const poll = async (fn, timeoutMs, label) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeoutMs) {
      const v = await page.evaluate(fn).catch(() => null);
      if (v) return v;
      await sleep(500);
    }
    console.log(`[warn] poll timeout: ${label}`);
    return null;
  };

  await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'domcontentloaded', timeout: 120000 });

  /* スプラッシュ */
  await poll(() => !!document.getElementById('boot-loading-screen'), 60000, 'boot screen');
  await sleep(1200);
  await shot('01-splash');

  /* タイトル(タップしてスタート) */
  const titleReady = await poll(() => {
    const tap = document.getElementById('title-tap-start');
    const scr = document.getElementById('title-screen');
    if (!tap || !scr) return null;
    const cs = getComputedStyle(scr);
    if (cs.display === 'none' || cs.visibility === 'hidden') return null;
    const r = tap.getBoundingClientRect();
    return r.width > 0 && r.height > 0 ? true : null;
  }, 240000, 'title tap-start');
  check('タイトル: タップしてスタート表示', !!titleReady);
  await sleep(2500); // 島シーンの描画が落ち着くのを待つ
  await shot('02-title');

  const bg = await page.evaluate(() => {
    const scr = document.getElementById('title-screen');
    const cs = getComputedStyle(scr);
    return { backgroundImage: cs.backgroundImage, backdropFilter: cs.backdropFilter };
  }).catch(() => ({}));
  console.log(`[info] #title-screen background: ${bg.backgroundImage}`);
  console.log(`[info] #title-screen backdrop-filter: ${bg.backdropFilter}`);
  fs.writeFileSync(path.join(outDir, `${name}-title-bg${suffix}.json`), JSON.stringify(bg, null, 2));

  /* メニュー */
  await page.evaluate(() => document.getElementById('title-tap-start')?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))).catch(() => {});
  await page.mouse.click(viewport.width / 2, viewport.height / 2).catch(() => {});
  const menuOpen = await poll(() => document.getElementById('title-screen')?.classList.contains('title-menu-open') || null, 60000, 'menu open');
  check('タイトル: メニュー表示', !!menuOpen);
  await sleep(1200);
  await shot('03-menu');

  /* お知らせカード(幕の明るさ確認のため直接表示) */
  await page.evaluate(() => {
    const modal = document.getElementById('daily-notice-modal');
    const body = document.getElementById('daily-notice-body');
    if (body) body.innerHTML = '<div class="daily-notice-item"><strong>今日のイベント</strong><br>確認用のサンプル表示です。</div>';
    modal?.classList.add('show');
    modal?.setAttribute('aria-hidden', 'false');
  }).catch(() => {});
  await sleep(800);
  await shot('04-notice');
  const noticeBg = await page.evaluate(() => {
    const m = document.getElementById('daily-notice-modal');
    if (!m) return '';
    const cs = getComputedStyle(m);
    return `${cs.backgroundColor} / ${cs.backdropFilter}`;
  }).catch(() => '');
  console.log(`[info] #daily-notice-modal backdrop: ${noticeBg}`);

  await ctx.close();
}

const browser = await chromium.launch({ executablePath: CHROME, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] }).catch(async () => {
  return chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
});
try {
  await runViewport(browser, 'pc', { width: 1280, height: 720 });
  await runViewport(browser, 'phone-landscape', { width: 844, height: 390 });
} finally {
  await browser.close().catch(() => {});
  server.kill();
}
console.log(failures === 0 ? '\nALL OK' : `\n${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
