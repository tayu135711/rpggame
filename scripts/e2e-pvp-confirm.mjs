// e2e-pvp-confirm.mjs — 部屋コード対戦の画面で確認ダイアログが手前に出るか実測する (2026/12/11 夜間点検)
// 使い方: node scripts/e2e-pvp-confirm.mjs <label> [distDir]
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const label = process.argv[2] || 'after';
const distDir = process.argv[3] || path.join(root, '..', 'dist');
const outDir = path.join(root, '..', 'e2e-report', 'pvp-confirm', label);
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
const shot = async (name) => {
  await page.evaluate(() => document.querySelectorAll('canvas').forEach(c => c.style.display = 'none'));
  const cdp = await page.context().newCDPSession(page);
  for (let i = 0; i < 5; i++) {
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
    const buf = Buffer.from(data, 'base64');
    if (buf.length > 8000) { fs.writeFileSync(path.join(outDir, name), buf); return; }
    await page.waitForTimeout(400);
  }
};

// 部屋コード対戦を開き、接続中の「とじる」確認と同じ確認ダイアログを開く
const opened = await page.evaluate(() => {
  if (typeof pvpOpen !== 'function') return { ok: false };
  // 起動直後の会話が開いていると pvpOpen が止まるため、会話を片付けてから開く
  if (typeof dialogueQueue !== 'undefined') dialogueQueue.length = 0;
  dialogueOpen = false;
  window.dialogueOpen = false;
  const dlg = document.getElementById('dialogue-box');
  if (dlg) dlg.style.display = 'none';
  pvpOpen();
  const ov = document.getElementById('pvp-room-overlay');
  return { ok: !!ov && !ov.hidden, overlayZ: ov ? getComputedStyle(ov).zIndex : null };
});
check('pvp-open', opened.ok, opened);
await page.evaluate(() => {
  window.openConfirmDialog({
    id: 'pvp-close-confirm',
    message: '対戦の途中です。画面をとじると あなたの負けになります。\n本当に 閉じますか？',
    yesLabel: 'とじる', noLabel: 'やめる', initialFocus: 'no', keyboardFollowsFocus: true,
    onYes: () => { window.__pvpYes = true; },
  });
});
await page.waitForTimeout(500);
const state = await page.evaluate(() => {
  const panel = document.getElementById('generic-confirm-panel');
  const r = panel.getBoundingClientRect();
  const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return {
    confirmOpen: !!window.confirmDialogOpen,
    panelZ: getComputedStyle(panel).zIndex,
    topIsConfirm: !!top && (top === panel || panel.contains(top)),
    topDesc: top ? (top.id || top.className || top.tagName) : null,
  };
});
check('confirm-visible-on-top', state.confirmOpen && state.topIsConfirm, state);
await shot('confirm-open.png');

// 「やめる」で確認だけ閉じ、対戦画面は開いたまま
await page.evaluate(() => document.getElementById('btn-generic-confirm-no').click());
await page.waitForTimeout(400);
const afterNo = await page.evaluate(() => ({
  confirmOpen: !!window.confirmDialogOpen,
  overlayHidden: document.getElementById('pvp-room-overlay').hidden,
  yes: !!window.__pvpYes,
}));
check('no-keeps-pvp-open', !afterNo.confirmOpen && !afterNo.overlayHidden && !afterNo.yes, afterNo);

fs.writeFileSync(path.join(outDir, 'results.json'), JSON.stringify(results, null, 2));
console.log(`DONE failures=${failures}/3`);
await browser.close();
server.close();
process.exit(failures ? 1 : 0);
