// e2e-village-shop-confirm.mjs — 村のぶきや購入確認が店の手前に出るか実測する (2026/12/11 実機動画の再現)
// 使い方: node scripts/e2e-village-shop-confirm.mjs <label> [distDir]
//   label: before / after (出力先 e2e-report/village-shop-confirm/<label>/)
// 確認: 350コインの品を押す→購入確認が最前面に見える→「買う」でコイン減算+装備入手+店は開いたまま。
//       別の品で確認を開き「とじる」→確認も店も閉じ、購入は成立しない。
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const label = process.argv[2] || 'after';
const distDir = process.argv[3] || path.join(root, '..', 'dist');
const outDir = path.join(root, '..', 'e2e-report', 'village-shop-confirm', label);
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
await page.evaluate(() => { window.__hide = () => { document.querySelectorAll('canvas').forEach(c => c.style.display = 'none'); }; });
const shot = async (name) => {
  await page.evaluate(() => window.__hide());
  const cdp = await page.context().newCDPSession(page);
  for (let i = 0; i < 5; i++) {
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
    const buf = Buffer.from(data, 'base64');
    if (buf.length > 8000) { fs.writeFileSync(path.join(outDir, name), buf); return; }
    await page.waitForTimeout(400);
  }
  console.log('shot failed', name);
};

// ステージ11へ入り、村のぶきやを開く
await page.evaluate(() => { if (typeof enterStage === 'function') enterStage(11); });
await page.waitForTimeout(2500);
const opened = await page.evaluate(() => {
  const th = (typeof VILLAGE_THEMES !== 'undefined' && (Object.values(VILLAGE_THEMES).find(t => t.rarity >= 4) || VILLAGE_THEMES[11] || VILLAGE_THEMES[1])) || null;
  if (typeof vtOpenShop !== 'function' || !th) return { ok: false, vtStageNo: typeof vtStageNo !== 'undefined' ? vtStageNo : null };
  vtStageNo = 11; // ステージ11の村(★4・350コイン)として開く
  vtOpenShop('arms', th);
  return { ok: true, vtStageNo, coins };
});
check('shop-open', opened.ok, opened);

// 頭の品(once・350コイン級)を押す
await page.evaluate(() => document.querySelector('#village-shop-modal button[data-vt="head"]').click());
await page.waitForTimeout(600);
const confirmState = await page.evaluate(() => {
  const panel = document.getElementById('generic-confirm-panel');
  const shop = document.getElementById('village-shop-modal');
  const r = panel.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const top = document.elementFromPoint(cx, cy);
  return {
    panelDisplay: panel.style.display,
    rect: { left: r.left, top: r.top, width: r.width, height: r.height },
    confirmOpen: !!window.confirmDialogOpen,
    panelZ: getComputedStyle(panel).zIndex,
    shopZ: getComputedStyle(shop).zIndex,
    topIsConfirm: !!top && (top === panel || panel.contains(top)),
    topDesc: top ? (top.id || top.className || top.tagName) : null,
    msg: document.getElementById('generic-confirm-message').textContent,
  };
});
check('confirm-visible-on-top', confirmState.confirmOpen && confirmState.topIsConfirm, confirmState);
await shot('confirm-open.png');

// 「買う」を押す → 購入成立(コイン減算・装備入手)、店は開いたまま
const before = await page.evaluate(() => ({ coins, equips: playerEquipInventory.length }));
await page.evaluate(() => document.getElementById('btn-generic-confirm-yes').click());
await page.waitForTimeout(600);
const afterBuy = await page.evaluate(() => ({
  coins, equips: playerEquipInventory.length,
  shopDisplay: document.getElementById('village-shop-modal').style.display,
  confirmOpen: !!window.confirmDialogOpen,
  shopText: document.querySelector('#village-shop-modal .vt-shop-box').textContent.slice(0, 80),
}));
check('buy-applied', afterBuy.coins === before.coins - 350 && afterBuy.equips === before.equips + 1 && afterBuy.shopDisplay === 'flex' && !afterBuy.confirmOpen, { before, afterBuy });
await shot('after-buy.png');

// 別の品で確認を開き「とじる」→ 確認も店も閉じ、購入は成立しない
await page.evaluate(() => document.querySelector('#village-shop-modal button[data-vt="body"]').click());
await page.waitForTimeout(500);
const reopened = await page.evaluate(() => !!window.confirmDialogOpen);
await page.evaluate(() => document.querySelector('#village-shop-modal button[data-vt="close"]').click());
await page.waitForTimeout(500);
const afterClose = await page.evaluate(() => ({
  coins, equips: playerEquipInventory.length,
  shopDisplay: document.getElementById('village-shop-modal').style.display,
  confirmOpen: !!window.confirmDialogOpen,
  panelDisplay: document.getElementById('generic-confirm-panel').style.display,
}));
check('close-cancels-confirm', reopened && afterClose.shopDisplay === 'none' && !afterClose.confirmOpen && afterClose.panelDisplay === 'none' && afterClose.coins === afterBuy.coins && afterClose.equips === afterBuy.equips, { reopened, afterClose });
await shot('after-close.png');

fs.writeFileSync(path.join(outDir, 'results.json'), JSON.stringify(results, null, 2));
console.log(`DONE failures=${failures}/4`);
await browser.close();
server.close();
process.exit(failures ? 1 : 0);
