// e2e-todo-cards.mjs — やること帳カード重なりの実測 (2026/12/13 実機指摘)
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const label = process.argv[2] || 'after';
const outDir = path.join(root, '..', 'e2e-report', 'todo-cards', label);
fs.mkdirSync(outDir, { recursive: true });
const css = fs.readFileSync(path.join(root, '..', 'css', 'style.css'), 'utf8');
const entry = (title, sub, tiers, cls = 'active') => `
<div class="todo-entry ${cls}">
  <div class="todo-entry-head"><span class="todo-entry-icon">!</span>
  <div class="todo-entry-body"><strong>${title}</strong><small>${sub}</small></div></div>
  <div class="todo-tier-list">${tiers.map(([l, r, btn]) => `
    <div class="todo-tier-row"><span class="todo-tier-label">${l}</span><span class="todo-tier-reward">${r}</span>${btn ? '<button class="btn-todo-claim">受取</button>' : ''}</div>`).join('')}
  </div>
</div>`;
const html = `<!doctype html><html lang="ja"><head><meta charset="utf-8"><style>${css}</style></head>
<body style="margin:0;background:var(--night);font-family:sans-serif">
<div id="todo-box" class="modal-box" style="margin:16px auto;background:var(--paper);padding:16px">
<h2 class="modal-title" style="text-align:center">やること帳</h2>
<div id="todo-summary">いまの目標 6件 ・ 達成 1件 ・ 受取できる報酬 5件</div>
<div id="todo-list">
${entry('ステージ12へ進む', '10 ステージクリア・不気味な森を めざそう', [['✓ ステージ4クリア', 'ダイヤ×5・きずぐすり×3 受取済'], ['✓ ステージ8クリア', 'コイン300・ふっかつのくすり×2', 1]])}
${entry('宝箱を さがす', 'これまでに 62個を 開けた', [['✓ 10個 開ける', 'コイン150 受取済'], ['✓ 30個 開ける', 'きずぐすり×3・MPのくすり×2', 1]])}
${entry('学びの回廊を クリアする', '1ステージ分を クリア済み', [['✓ 1ステージ分クリア', 'えさ×5・コイン100 受取済'], ['・5ステージ分クリア', '野いちご×3・木の実×3'], ['・全ステージ分クリア', 'ダイヤ×5']])}
${entry('試練の祭壇に 挑戦する', '試練ステージ 解放 9/9・クリア 7/9', [['✓ 試練を1つクリア', 'ダイヤ×5', 1], ['・試練を全部クリア', 'ダイヤ×15・トロフィー']])}
${entry('釣りを 楽しむ', 'つりざお 2段階目・3段階目を めざそう', [['✓ つりざお2段階目', 'えさ×10・お宝地図（ひだまり海）', 1], ['・つりざお3段階目', 'ダイヤ×5・えさ×10']])}
${entry('島を かざる', '0/16 スポットに 設置済み', [['・4スポットに かざる', '店売り家具1つ'], ['・8スポットに かざる', 'ダイヤ×5'], ['・16スポット全部に かざる', 'ダイヤ×10・宝箱家具1つ']])}
${entry('島の物語を 進める', 'スイートポテトが 案内役を 引きついだ', [['✓ 案内役の話を聞く', 'ダイヤ×5・まんたんぐすり×1 受取済']], 'done')}
</div>
<button id="btn-todo-close" class="btn">とじる</button>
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
    const cards = [...document.querySelectorAll('.todo-entry')].map(c => c.getBoundingClientRect());
    let overlaps = 0;
    for (let i = 0; i < cards.length; i++) for (let j = i + 1; j < cards.length; j++) {
      const a = cards[i], b = cards[j];
      if (a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1) overlaps++;
    }
    const clipped = [...document.querySelectorAll('.todo-entry')].filter(c => c.scrollHeight > c.clientHeight + 2).length;
    return { overflowX: document.documentElement.scrollWidth > innerWidth, overlaps, clipped, heights: cards.map(c => Math.round(c.height)) };
  });
  const ok = !m.overflowX && m.overlaps === 0 && m.clipped === 0;
  if (!ok) failures++;
  console.log(name, ok ? 'OK' : 'NG', JSON.stringify(m));
  await page.screenshot({ path: path.join(outDir, name + '.png') });
  await page.close();
}
console.log(`DONE failures=${failures}/2`);
await browser.close();
process.exit(failures ? 1 : 0);
