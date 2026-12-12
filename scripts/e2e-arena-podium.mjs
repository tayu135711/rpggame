// e2e-arena-podium.mjs — 表彰台の見た目実測 (2026/12/13 格上げ)
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const label = process.argv[2] || 'after';
const outDir = path.join(root, '..', 'e2e-report', 'arena-podium', label);
fs.mkdirSync(outDir, { recursive: true });
const css = fs.readFileSync(path.join(root, '..', 'css', 'style.css'), 'utf8');
const place = (rank, name, rec, mine) => `
  <div class="arena-podium-place rank-${rank}${mine ? ' mine' : ''}">
    <div class="arena-podium-card">
      <span class="arena-ranking-rank">${rank}位</span>
      <span class="arena-ranking-name">${name}</span>
      ${mine ? '<span class="arena-ranking-you">あなた</span>' : ''}
      <span class="arena-ranking-record">${rec}</span>
    </div>
    <div class="arena-podium-step"><span class="arena-podium-step-num">${rank}</span></div>
  </div>`;
const html = `<!doctype html><html lang="ja"><head><meta charset="utf-8"><style>${css}</style></head>
<body style="margin:0;background:var(--night);font-family:sans-serif">
<div class="arena-box" style="margin:16px auto;background:var(--paper);border-radius:14px;padding:16px;max-width:900px">
  <h3 class="arena-section-title">ランキング</h3>
  <div class="arena-ranking"><div class="arena-ranking-podium">
    ${place(1, 'かけ', '勝ち3／負け1', true)}
    ${place(2, 'れんしゅう相手30', '勝ち1／負け0', false)}
    ${place(3, 'れんしゅう相手20', '勝ち0／負け1', false)}
  </div><p class="arena-ranking-mine">あなたは 1位です（勝ち3／負け1）</p></div>
</div></body></html>`;

const browser = await chromium.launch({
  executablePath: process.env.HOME + '/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell',
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
let failures = 0;
for (const [name, w, h] of [['pc-1280x720', 1280, 720], ['phone-740x360', 740, 360]]) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.setContent(html, { waitUntil: 'load' });
  const m = await page.evaluate(() => {
    const podium = document.querySelector('.arena-ranking-podium');
    const r = podium.getBoundingClientRect();
    const heights = [1, 2, 3].map(i => document.querySelector(`.rank-${i} .arena-podium-step`).getBoundingClientRect().height);
    return { overflowX: document.documentElement.scrollWidth > innerWidth, podiumW: r.width, heights };
  });
  const ok = !m.overflowX && m.heights[0] > m.heights[1] && m.heights[1] > m.heights[2];
  if (!ok) failures++;
  console.log(name, ok ? 'OK' : 'NG', JSON.stringify(m));
  await page.screenshot({ path: path.join(outDir, name + '.png') });
  await page.close();
}
console.log(`DONE failures=${failures}/2`);
await browser.close();
process.exit(failures ? 1 : 0);
