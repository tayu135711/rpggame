// 魚の冷蔵庫カードのはみ出し確認 (2026/12/09 実機指摘)
// ビルド済みHTML/CSSのもちもの一覧に実データ相当の行を入れて測る。
// 確認: 冷蔵庫カードの文字とボタンがカード内に収まり、見出しが1行で出る。
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const outDir = path.join(root, 'e2e-report', 'fridge-card');
fs.mkdirSync(outDir, { recursive: true });

const PORT = 8994;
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
if (!html.includes('inventory-list')) throw new Error('配信HTMLにもちもの一覧がありません (別作業の配信の可能性)');
html = html.replace(/<script[\s\S]*?<\/script>/g, '');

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

  const m = await page.evaluate(() => {
    const modal = document.getElementById('inventory-modal');
    modal.style.display = 'flex';
    modal.style.position = 'fixed'; modal.style.inset = '0'; modal.style.zIndex = '99999';
    const boot = document.getElementById('boot-loading-screen');
    if (boot) boot.style.display = 'none';
    const list = document.getElementById('inventory-list');
    list.innerHTML = `
      <div class="inventory-section-title">食事・つり</div>
      <div class="inventory-row"><div class="inventory-row-label"><span class="icon-kanji-badge">竿</span><span>つりざお</span></div><div class="inventory-row-value">さんぼん目</div></div>
      <div class="inventory-row"><div class="inventory-row-label"><span class="icon-kanji-badge">餌</span><span>えさ</span></div><div class="inventory-row-value">41</div></div>
      <div class="inventory-row"><div class="inventory-row-label"><span class="icon-kanji-badge">期</span><span>魚の消費期限</span></div><div class="inventory-row-value">いちばん近い アジ：あと8分</div></div>
      <div class="inventory-row inventory-row-fridge"><div class="inventory-row-label"><span class="icon-kanji-badge">冷</span><span>魚の冷蔵庫</span></div><div class="inventory-row-value"><span>0ひき入り（外に 5ひき）</span><button class="btn" style="font-size:var(--fs-xs); padding:3px 7px; margin-left:5px; background:#4a9ac0;">ぜんぶ入れる</button></div></div>
      <div class="inventory-row"><div class="inventory-row-label"><span class="icon-fish"></span><span>釣った累計</span></div><div class="inventory-row-value">3ひき</div></div>`;
    const card = document.querySelector('.inventory-row-fridge');
    card.scrollIntoView({ block: 'center' });
    const cr = card.getBoundingClientRect();
    const btn = card.querySelector('.btn').getBoundingClientRect();
    const count = card.querySelector('.inventory-row-value span').getBoundingClientRect();
    const label = card.querySelector('.inventory-row-label > span:last-child').getBoundingClientRect();
    const labelEl = card.querySelector('.inventory-row-label > span:last-child');
    return {
      card: { top: cr.top, bottom: cr.bottom, left: cr.left, right: cr.right, h: cr.height },
      btn: { top: btn.top, bottom: btn.bottom, left: btn.left, right: btn.right },
      count: { top: count.top, bottom: count.bottom, left: count.left, right: count.right },
      labelH: label.height, labelLines: Math.round(label.height / parseFloat(getComputedStyle(labelEl).lineHeight || '20')),
      cardScrollH: card.scrollHeight, cardClientH: card.clientHeight,
    };
  });
  console.log(`[${vp.name}] ${JSON.stringify(m)}`);
  check(`${vp.name}: ボタンがカード内に収まる`, m.btn.top >= m.card.top && m.btn.bottom <= m.card.bottom + 1 && m.btn.right <= m.card.right + 1,
    `btn=${JSON.stringify(m.btn)} card=${JSON.stringify(m.card)}`);
  check(`${vp.name}: 数の文字がカード内に収まる`, m.count.top >= m.card.top && m.count.bottom <= m.card.bottom + 1 && m.count.right <= m.card.right + 1,
    `count=${JSON.stringify(m.count)} card=${JSON.stringify(m.card)}`);
  check(`${vp.name}: 見出しが1行`, m.labelH <= 24, `labelH=${m.labelH}`);
  await page.screenshot({ path: path.join(outDir, `${vp.name}.png`) });
  await page.close();
}
await browser.close();
server.close();
console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
