// e2e-depart-button.mjs — ステージ選択の出発ボタンが見える・押せるか実測 (2026/12/12 実機指摘)
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const label = process.argv[2] || 'after';
const distDir = process.argv[3] || path.join(root, '..', 'dist');
const outDir = path.join(root, '..', 'e2e-report', 'depart-button', label);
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

async function boot(viewport) {
  const page = await browser.newPage({ viewport });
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
  await page.evaluate(() => {
    if (typeof dialogueQueue !== 'undefined') dialogueQueue.length = 0;
    dialogueOpen = false;
    const dlg = document.getElementById('dialogue-box');
    if (dlg) dlg.style.display = 'none';
    openStageSelectScreen();
  });
  await page.waitForTimeout(1200);
  return page;
}

const measure = () => {
  const btn = document.getElementById('btn-depart');
  const sail = document.getElementById('btn-sail-depart');
  const footer = document.getElementById('stage-preview-footer');
  const pane = document.getElementById('stage-detail-pane');
  const r = btn.getBoundingClientRect();
  const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return {
    vw: window.innerWidth, vh: window.innerHeight,
    btn: { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), w: Math.round(r.width), h: Math.round(r.height) },
    sailDisplay: sail ? getComputedStyle(sail).display : null,
    footerBottom: Math.round(footer.getBoundingClientRect().bottom),
    paneBottom: Math.round(pane.getBoundingClientRect().bottom),
    topIsBtn: top === btn,
    topDesc: top ? (top.id || top.className.toString().slice(0, 40)) : null,
  };
};

for (const [name, viewport] of [
  ['pc-1280x720', { width: 1280, height: 720 }],
  ['pc-1536x864', { width: 1536, height: 864 }],
  ['pc-1920x1080', { width: 1920, height: 1080 }],
  ['pc-1366x768', { width: 1366, height: 768 }],
  ['phone-740x360', { width: 740, height: 360 }],
  ['phone-844x390', { width: 844, height: 390 }],
]) {
  const page = await boot(viewport);
  // ステージ12を選択（実機指摘と同じ状態。船ボタンも表示される）
  await page.evaluate(() => {
    const items = [...document.querySelectorAll('.stage-list-item')];
    const t = items.find(el => /^12\./.test(el.textContent.trim()));
    if (t) t.click();
  });
  await page.waitForTimeout(900);
  await page.evaluate(() => {
    if (typeof dialogueQueue !== 'undefined') dialogueQueue.length = 0;
    dialogueOpen = false;
    const dlg = document.getElementById('dialogue-box');
    if (dlg) dlg.style.display = 'none';
  });
  const m = await page.evaluate(measure);
  const inView = m.btn.bottom <= m.vh && m.btn.top >= 0 && m.btn.right <= m.vw && m.btn.left >= 0 && m.btn.h > 0;
  check(name, inView && m.topIsBtn, m);
  await page.evaluate(() => document.querySelectorAll('canvas').forEach(c => c.style.display = 'none'));
  const cdp = await page.context().newCDPSession(page);
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(outDir, name + '.png'), Buffer.from(data, 'base64'));
  await page.close();
}

fs.writeFileSync(path.join(outDir, 'results.json'), JSON.stringify(results, null, 2));
console.log(`DONE failures=${failures}/6`);
await browser.close();
server.close();
process.exit(failures ? 1 : 0);
