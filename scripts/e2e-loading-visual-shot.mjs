/**
 * e2e-loading-visual-shot.mjs — ロード画面の見た目だけを撮る最小スクリプト (2026/12/07)
 * 絵文字→CSS図形・豆知識カード控えめ化の目視確認用。
 * 起動スプラッシュと遷移ロード(battle)を PC 1280x720 / スマホ横持ち 844x390 で撮る。
 * 実行: npm run build のあと node scripts/e2e-loading-visual-shot.mjs
 */
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'e2e-report', 'loading-screen');
await mkdir(outDir, { recursive: true });

const PORT = 8964;
const server = spawn('python3', ['-m', 'http.server', String(PORT)], { cwd: path.join(root, 'dist'), stdio: 'ignore' });
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-linux64/chrome-headless-shell`;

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

let browser;
try {
  browser = await chromium.launch({ executablePath: CHROME, args: ['--disable-gpu', '--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  // 起動スプラッシュが出ているうちに撮る(ロゴと食べ物図形の組み上がり後)
  await page.waitForSelector('#boot-loading-screen', { state: 'attached', timeout: 120000 });
  await sleep(2500);
  await shot(page, 'visual-pc-boot.png');
  // 遷移ロード(battle)を強制表示して撮る
  await page.evaluate(() => {
    if (typeof window.showTransitionLoading === 'function') {
      window.showTransitionLoading('battle', { destination: 'ケーキのしま', tipContext: { kind: 'battle', species: ['チョコドロップ'] } });
    }
  });
  await sleep(1500);
  await shot(page, 'visual-pc-battle.png');
  // スマホ横持ち
  await page.setViewportSize({ width: 844, height: 390 });
  await sleep(800);
  await shot(page, 'visual-phone-battle.png');
  const emojiLeft = await page.evaluate(() => {
    const boot = document.getElementById('boot-loading-screen');
    const scene = document.getElementById('scene-transition-screen');
    const text = (boot ? boot.textContent : '') + (scene ? scene.textContent : '');
    return ['🍙', '🥕', '🐟', '🍓', '🍰', '📖', '🧭'].filter((e) => text.includes(e));
  });
  console.log('emoji remaining in loading screens:', JSON.stringify(emojiLeft));
  console.log(emojiLeft.length === 0 ? 'VISUAL CHECK: emoji-free OK' : 'VISUAL CHECK: emoji remains');
} catch (e) {
  console.error('VISUAL CHECK FAILED:', e && e.message ? e.message : e);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
