import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(__dirname, '..', 'dist');
const OUT = path.join(__dirname, '..', 'e2e-report', 'ship-preview-probe');
fs.mkdirSync(OUT, { recursive: true });
const MIME = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.json':'application/json', '.png':'image/png', '.jpg':'image/jpeg', '.webp':'image/webp', '.mp3':'audio/mpeg', '.bin':'application/octet-stream', '.svg':'image/svg+xml' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  const f = path.join(DIST, p);
  fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); res.end(d); } });
});
await new Promise(r => server.listen(0, r));
const port = server.address().port;
const CHROME = `${process.env.HOME}/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`;
const browser = await chromium.launch({ executablePath: CHROME, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 2 });
const log = [];
page.on('pageerror', e => log.push('pageerror: ' + String(e).slice(0, 200)));
await page.goto(`http://localhost:${port}/`, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(16000);
let info = { err: 'not run' };
for (let attempt = 0; attempt < 4 && !(info.box && info.box.w > 0); attempt++) {
info = await page.evaluate(async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  if (typeof window.closeTitleScreen === 'function') window.closeTitleScreen();
  await sleep(500);
  const fn = window.openShipPartsUI || (typeof openShipPartsUI === 'function' ? openShipPartsUI : null);
  if (fn) fn();
  await sleep(3000);
  const canvas = document.getElementById('ship-parts-preview-canvas');
  const box = canvas ? canvas.getBoundingClientRect() : null;
  const modal = document.getElementById('ship-parts-modal');
  if (typeof window.closeTitleScreen === 'function') window.closeTitleScreen();
  await sleep(800);
  return { fn: typeof fn, box: box && { x: box.x, y: box.y, w: box.width, h: box.height }, modalDisplay: modal && getComputedStyle(modal).display };
}).catch(e => ({ err: String(e).slice(0, 300) }));
if (!(info.box && info.box.w > 0)) await page.waitForTimeout(3000);
}
log.push(JSON.stringify(info));
const graph = await page.evaluate(() => {
  try {
    const st = eval('shipPreview');
    if (!st) return 'no shipPreview';
    const rows = [];
    st.scene.traverse(o => {
      if (o.isMesh) {
        const c = o.material && o.material.color ? o.material.color.getHexString() : '?';
        const p = new THREE.Vector3(); o.getWorldPosition(p);
        rows.push(`${o.geometry.type} color=${c} pos=${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)} parent=${o.parent && o.parent.name || o.parent && o.parent.type}`);
      }
    });
    return rows.join('\n');
  } catch (e) { return 'ERR ' + String(e).slice(0, 200); }
}).catch(e => 'ERR2 ' + String(e).slice(0, 200));
console.log(graph);
console.log(log.join('\n'));
if (info.box && info.box.w > 0) {
  await page.screenshot({ path: path.join(OUT, 'ship-customize-full.png') });
  await page.screenshot({ path: path.join(OUT, 'ship-preview-closeup.png'), clip: { x: info.box.x, y: info.box.y, width: info.box.w, height: info.box.h } });
}
await browser.close();
server.close();
