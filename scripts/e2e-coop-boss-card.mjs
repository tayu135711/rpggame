// e2e-coop-boss-card.mjs — 協力ボスカード説明文の実測 (2026/12/13 実機指摘)
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const label = process.argv[2] || 'after';
const outDir = path.join(root, '..', 'e2e-report', 'coop-boss-card', label);
fs.mkdirSync(outDir, { recursive: true });
const css = fs.readFileSync(path.join(root, '..', 'css', 'style.css'), 'utf8');
const card = (name, el, diff, stars, coins, mini, chips, cls = '', extra = '') => `
<button type="button" class="coop-boss-card ${cls}">
  <canvas class="coop-boss-canvas" width="220" height="170"></canvas>
  <div class="coop-boss-info">
    <div class="coop-boss-name-row"><span class="coop-boss-name">${name}</span><span class="coop-element-chip element-${el}">${el === 'light' ? '光' : el === 'water' ? '水' : '闇'}属性</span></div>
    <div class="coop-boss-meta"><span class="coop-boss-difficulty">${diff}</span><span class="coop-boss-stars">${stars}</span><span class="coop-boss-reward">報酬 コイン ${coins}</span></div>
    <div class="coop-boss-mini">初回クリアで「${mini}」が仲間に</div>
    <div class="coop-boss-gimmicks">${chips.map(c => `<span class="coop-gimmick-chip"><span>${c}</span></span>`).join('')}</div>
  </div>${extra}
</button>`;
const html = `<!doctype html><html lang="ja"><head><meta charset="utf-8"><style>${css}</style></head>
<body style="margin:0;background:var(--night);font-family:sans-serif">
<div style="margin:16px auto;background:var(--paper);border-radius:14px;padding:16px;max-width:1100px">
<div class="coop-boss-grid">
${card('でかプリン', 'light', 'かんたん', '★☆☆☆', 300, 'でかプリン', ['⚡ ためて全体大技'], '', '<div class="coop-boss-cleared">クリア済み</div>')}
${card('カビ寿司職人', 'dark', 'ふつう', '★★☆☆', 600, 'カビ寿司', ['しもべを呼ぶ', '◎ 弱点属性が変わる'])}
${card('れいぞうこの魔神', 'water', 'むずかしい', '★★★☆', 1000, 'れいぞうこ', ['弱点で割れるシールド', '◎ 弱点属性が変わる', '⚡ ためて全体大技'], 'selected')}
${card('カビの皇帝', 'dark', '最強', '★★★★', 2000, 'カビの皇帝', ['⚡ ためて全体大技', 'しもべを呼ぶ', '◎ 弱点属性が変わる', '1人を狙い続ける', '☆ HP半分で本気になる'], 'locked', '<div class="coop-boss-lock">むずかしいクリアで解放</div>')}
</div></div></body></html>`;

const browser = await chromium.launch({
  executablePath: process.env.HOME + '/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell',
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
let failures = 0;
for (const [name, w, h] of [['pc-1280x720', 1280, 720], ['phone-740x360', 740, 360]]) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.setContent(html, { waitUntil: 'load' });
  const m = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('.coop-boss-card')].map(c => {
      const mini = c.querySelector('.coop-boss-mini');
      const gim = c.querySelector('.coop-boss-gimmicks');
      const lock = c.querySelector('.coop-boss-lock');
      const mr = mini.getBoundingClientRect(), gr = gim.getBoundingClientRect(), cr = c.getBoundingClientRect();
      return {
        miniH: Math.round(mr.height), miniScrollH: mini.scrollHeight,
        overlap: mr.bottom > gr.top + 1,
        lockOverlap: lock ? (() => { const lr = lock.getBoundingClientRect(); return lr.top < gr.bottom && lr.bottom > gr.top && lr.left < gr.right && lr.right > gr.left; })() : false,
        cardH: Math.round(cr.height),
      };
    });
    return { overflowX: document.documentElement.scrollWidth > innerWidth, cards };
  });
  const bad = m.cards.filter(c => c.overlap || c.lockOverlap || c.miniScrollH > c.miniH + 2);
  const ok = !m.overflowX && bad.length === 0;
  if (!ok) failures++;
  console.log(name, ok ? 'OK' : 'NG', JSON.stringify(m));
  await page.screenshot({ path: path.join(outDir, name + '.png'), fullPage: true });
  await page.close();
}
console.log(`DONE failures=${failures}/2`);
await browser.close();
process.exit(failures ? 1 : 0);
