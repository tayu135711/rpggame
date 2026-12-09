// とくぎパネルのスクロールバーちらつき確認 (2026/12/09 実機指摘)
// ビルド済みHTML/CSSのとくぎパネルに、短い説明と長い説明を交互に入れて測る。
// 確認: 内容の高さが変わってもスクロール領域の横幅が変わらず、横スクロールバーが出ない。
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const outDir = path.join(root, 'e2e-report', 'skill-panel-scrollbar');
fs.mkdirSync(outDir, { recursive: true });

const PORT = 8995;
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.bin': 'application/octet-stream' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  const file = path.join(dist, p);
  if (!file.startsWith(dist) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(PORT, r));

let html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
if (!html.includes('skill-panel-scroll')) throw new Error('配信HTMLにとくぎパネルがありません (別作業の配信の可能性)');
html = html.replace(/<script[\s\S]*?<\/script>/g, '');
html = html.replace(/<link[^>]*rel="stylesheet"[^>]*>/g, (m) => m);

let passed = 0, failed = 0;
const check = (name, cond, detail) => {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
};

const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
for (const vp of [{ name: 'pc1280', width: 1280, height: 720 }, { name: 'phone740', width: 740, height: 360 }]) {
  const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
  await page.route(`http://localhost:${PORT}/`, (route) => route.fulfill({ contentType: 'text/html', body: html }));
  await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(300);

  const measure = async (desc) => page.evaluate((d) => {
    const panel = document.getElementById('skill-panel');
    const overlay = document.getElementById('battle-overlay');
    overlay.style.display = 'flex'; overlay.style.position = 'fixed'; overlay.style.inset = '0';
    const bar = document.getElementById('battle-bottom-bar');
    bar.style.position = 'fixed'; bar.style.left = '0'; bar.style.right = '0'; bar.style.bottom = '0'; bar.style.height = '120px';
    panel.style.display = 'flex';
    document.getElementById('skill-panel-list').style.display = 'flex';
    document.getElementById('skill-panel-list').innerHTML =
      '<button class="skill-choice-btn selected">▶ つよいほのお</button><button class="skill-choice-btn">あわのはどう</button>';
    document.getElementById('skill-panel-name').textContent = 'つよいほのお';
    document.getElementById('skill-panel-desc').textContent = d;
    document.getElementById('skill-panel-mp').textContent = 'MP 12';
    const sc = document.getElementById('skill-panel-scroll');
    const btn = document.querySelector('.skill-choice-btn');
    return {
      clientW: sc.clientWidth, scrollW: sc.scrollWidth, clientH: sc.clientHeight, scrollH: sc.scrollHeight,
      overflowY: getComputedStyle(sc).overflowY,
      btnW: btn.getBoundingClientRect().width, panelW: panel.getBoundingClientRect().width,
    };
  }, desc);

  const short = await measure('ほのおで こうげきする。');
  const long = await measure('ほのおで こうげきする。'.repeat(24));
  console.log(`[${vp.name}] short=${JSON.stringify(short)} long=${JSON.stringify(long)}`);
  check(`${vp.name}: パネルが表示されている`, short.panelW > 0, `panelW=${short.panelW}`);
  check(`${vp.name}: 横スクロールバーが出ない (短い説明)`, short.scrollW <= short.clientW, `scrollW=${short.scrollW} clientW=${short.clientW}`);
  check(`${vp.name}: 横スクロールバーが出ない (長い説明)`, long.scrollW <= long.clientW, `scrollW=${long.scrollW} clientW=${long.clientW}`);
  check(`${vp.name}: 内容の高さが変わっても横幅が変わらない`, short.clientW === long.clientW, `short=${short.clientW} long=${long.clientW}`);
  // 2026/12/09 統合: パネルを画面ほぼ全高まで使える形にしたため、PCでは長い説明も
  // スクロールなしで収まる。収まるか、収まらない場合は縦スクロールで届くこと
  check(`${vp.name}: 長い説明が収まるか縦スクロールで届く`, long.scrollH <= long.clientH || long.overflowY === 'auto', `scrollH=${long.scrollH} clientH=${long.clientH} overflowY=${long.overflowY}`);
  await page.screenshot({ path: path.join(outDir, `${vp.name}.png`) });
  await page.close();
}
await browser.close();
server.close();
console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
