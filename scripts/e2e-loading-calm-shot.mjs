/**
 * e2e-loading-calm-shot.mjs — ロード画面の背景を落ち着かせる前後の証拠撮影。
 * 起動画面と遷移ロード(battle/stage/cooking/stairs)を PC 1280x720 /
 * スマホ横持ち 844x390 で撮り、背景の柄・色・装飾の強さを比べる。
 * 実行: npm run build のあと node scripts/e2e-loading-calm-shot.mjs [出力先]
 */
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = process.argv[2] ? path.resolve(process.argv[2]) : path.join(root, 'e2e-report', 'loading-calm');
await mkdir(outDir, { recursive: true });

const PORT = 8971;
const server = spawn('python3', ['-m', 'http.server', String(PORT)], { cwd: path.join(root, 'dist'), stdio: 'ignore' });
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function shot(page, file) {
  const cdp = await page.context().newCDPSession(page);
  const res = await Promise.race([
    cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: false }),
    sleep(90000).then(() => null),
  ]);
  if (!res) { console.log(`[screenshot NG] ${file}: timeout`); return false; }
  await writeFile(path.join(outDir, file), Buffer.from(res.data, 'base64'));
  console.log(`[screenshot] ${file}`);
  await cdp.detach().catch(() => {});
  return true;
}

async function ev(page, fn, arg, timeoutMs = 45000) {
  return Promise.race([
    page.evaluate(fn, arg).catch((e) => { console.log(`[eval-error] ${String(e.message || e).slice(0, 140)}`); return null; }),
    sleep(timeoutMs).then(() => null),
  ]);
}

async function waitReady(page) {
  const t0 = Date.now();
  while (Date.now() - t0 < 600000) {
    const st = await ev(page, () => ({
      showTL: typeof window.showTransitionLoading,
      fullyLoaded: typeof window.isGameFullyLoaded === 'function' ? window.isGameFullyLoaded() : false,
      title: !!document.getElementById('title-tap-start'),
    }), undefined, 30000);
    if (st && st.showTL === 'function' && st.fullyLoaded) return true;
    await sleep(2000);
  }
  return false;
}

async function captureScenes(page, prefix) {
  const scenes = [
    ['battle', { stageId: 1 }],
    ['stage', { stageId: 2 }],
    ['cooking', undefined],
    ['stairs', { stageId: 3 }],
  ];
  for (const [scene, opts] of scenes) {
    await ev(page, ({ scene, opts }) => { window.showTransitionLoading(scene, opts); }, { scene, opts });
    await sleep(1000);
    await shot(page, `${prefix}-${scene}.png`);
    await ev(page, () => { window.hideTransitionLoading(); });
    await sleep(3200);
  }
}

let browser;
let failed = 0;
try {
  browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, serviceWorkers: 'block' });
  const page = await context.newPage();
  page.on('pageerror', (err) => console.log('[pageerror]', String(err.message || err).slice(0, 140)));
  await page.route('**/*.mp3', (route) => route.abort());
  await page.route('**/*.{png,jpg,jpeg,webp}', (route) => route.abort());
  await page.route('https://fonts.googleapis.com/**', (route) => route.abort());
  await page.route('https://fonts.gstatic.com/**', (route) => route.abort());
  await page.addInitScript(() => {
    try {
      localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({
        renderScale: '0.5', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 30,
        showFps: false, shake: 'off', flash: 'off', hitStop: 'off', cinema: 'off',
        textSpeed: 'fast', textSize: 'normal', cameraDistance: 'normal',
      }));
    } catch (e) { /* noop */ }
  });
  await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'commit', timeout: 180000 });
  await sleep(2200);
  if (!await shot(page, 'pc-boot.png')) failed++;
  const ready = await waitReady(page);
  console.log(`[ready] ${ready}`);
  if (!ready) failed++;
  if (ready) {
    await captureScenes(page, 'pc');
    await page.setViewportSize({ width: 844, height: 390 });
    await sleep(800);
    await captureScenes(page, 'phone');
  }
  const emojiLeft = await ev(page, () => {
    const boot = document.getElementById('boot-loading-screen');
    const scene = document.getElementById('scene-transition-screen');
    const text = (boot ? boot.textContent : '') + (scene ? scene.textContent : '');
    return ['🍙', '🥕', '🐟', '🍓', '🍰', '📖', '🧭'].filter((e) => text.includes(e));
  });
  console.log('emoji remaining in loading screens:', JSON.stringify(emojiLeft));
  if (!emojiLeft || emojiLeft.length !== 0) failed++;
} catch (e) {
  console.error('LOADING CALM SHOT FAILED:', e && e.message ? e.message : e);
  failed++;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
console.log(failed === 0 ? 'LOADING CALM SHOT: OK' : `LOADING CALM SHOT: ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
