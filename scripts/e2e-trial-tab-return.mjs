// e2e-trial-tab-return.mjs — 試練タブ往復で真っ黒にならないか実測 (2026/12/12 実機指摘)
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const label = process.argv[2] || 'after';
const distDir = process.argv[3] || path.join(root, '..', 'dist');
const outDir = path.join(root, '..', 'e2e-report', 'trial-tab-return', label);
fs.mkdirSync(outDir, { recursive: true });
const save = JSON.parse(fs.readFileSync('/home/hatch/workspace/playthrough-run/save-ending.json', 'utf8'));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.bin': 'application/octet-stream', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  const f = path.join(distDir, p);
  fs.readFile(f, (err, data) => {
    if (err) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
    res.end(data);
  });
});
await new Promise(r => server.listen(0, r));
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({
  executablePath: process.env.HOME + '/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell',
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage', '--renderer-process-limit=1'],
});
const results = { label, checks: {} };
let failures = 0;
const check = (name, ok, extra) => { results.checks[name] = { ok, extra }; if (!ok) failures++; console.log(name, ok ? 'OK' : 'NG', JSON.stringify(extra)); };

const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.route('**fonts.googleapis.com**', r => r.abort());
await page.route('**fonts.gstatic.com**', r => r.abort());
await page.addInitScript((inner) => {
  localStorage.setItem('capture-rpg-graphics-v1', 'low');
  localStorage.setItem('capture_rpg_save_v1', inner);
  Object.defineProperty(navigator, 'serviceWorker', { value: { register: () => Promise.resolve({}), addEventListener: () => {}, getRegistration: () => Promise.resolve(undefined) } });
}, save.capture_rpg_save_v1);
await page.goto(base, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => typeof isGameFullyLoaded === 'function' && isGameFullyLoaded(), null, { timeout: 300000, polling: 500 });
await page.evaluate(() => document.getElementById('btn-title-continue').click());
await page.waitForTimeout(1500);
const clearDlg = () => page.evaluate(() => {
  if (typeof dialogueQueue !== 'undefined') dialogueQueue.length = 0;
  dialogueOpen = false;
  const dlg = document.getElementById('dialogue-box');
  if (dlg) dlg.style.display = 'none';
});
await clearDlg();

const state = () => page.evaluate(() => {
  const vis = (id) => { const el = document.getElementById(id); return el ? getComputedStyle(el).display : null; };
  return {
    stageSelect: vis('stage-select-screen'),
    exSelect: vis('ex-stage-select-screen'),
    islandOverlay: vis('island-overlay'),
  };
});
const shot = async (name) => {
  await page.evaluate(() => document.querySelectorAll('canvas').forEach(c => c.style.display = 'none'));
  const cdp = await page.context().newCDPSession(page);
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(outDir, name + '.png'), Buffer.from(data, 'base64'));
  await page.evaluate(() => document.querySelectorAll('canvas').forEach(c => c.style.display = ''));
};

// 1) ステージ選択 → 試練タブ → もどる
await page.evaluate(() => openStageSelectScreen());
await page.waitForTimeout(900);
await clearDlg();
await page.evaluate(() => document.getElementById('tab-stage-ex').click());
await page.waitForTimeout(900);
let s = await state();
check('trial-tab-opens-ex', s.exSelect === 'block', s);
await shot('ex-open');
await page.evaluate(() => document.getElementById('btn-ex-stage-select-exit').click());
await page.waitForTimeout(900);
s = await state();
check('trial-back-returns', s.stageSelect === 'block' && s.exSelect === 'none', s);
await shot('after-back');

// 2) イベントタブ往復 → メインタブ
await page.evaluate(() => document.getElementById('tab-stage-event').click());
await page.waitForTimeout(700);
s = await state();
check('event-tab', s.stageSelect === 'block', s);
await page.evaluate(() => document.getElementById('tab-stage-main').click());
await page.waitForTimeout(700);
s = await state();
check('main-tab', s.stageSelect === 'block', s);

// 3) 島にもどる
await page.evaluate(() => document.getElementById('btn-stage-select-exit').click());
await page.waitForTimeout(700);
s = await state();
check('exit-to-island', s.stageSelect === 'none' && s.islandOverlay === 'block', s);

// 4) 近道ボタン経由の試練往復
await page.evaluate(() => openStageSelectScreen());
await page.waitForTimeout(900);
await clearDlg();
await page.evaluate(() => document.getElementById('btn-open-ex-stage-select').click());
await page.waitForTimeout(700);
await page.evaluate(() => document.getElementById('btn-ex-stage-select-exit').click());
await page.waitForTimeout(700);
s = await state();
check('shortcut-back-returns', s.stageSelect === 'block' && s.exSelect === 'none', s);

fs.writeFileSync(path.join(outDir, 'results.json'), JSON.stringify(results, null, 2));
console.log(`DONE failures=${failures}/6`);
await browser.close();
server.close();
process.exit(failures ? 1 : 0);
