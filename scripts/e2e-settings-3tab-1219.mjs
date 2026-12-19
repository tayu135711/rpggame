#!/usr/bin/env node
/* 設定3タブ化・引き継ぎ実習・コード表示確認の撮影と計測 (2026/12/19)
   使い方: npm run build && SETTINGS_E2E_OUT=<出力先> node scripts/e2e-settings-3tab-1219.mjs
   外部通信は遮断し、テスト用プロファイルで開く。コードの発行・確定はしない。 */
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const OUT = process.env.SETTINGS_E2E_OUT || path.join(ROOT, 'e2e-report', 'settings-3tab-1219');
const { chromium } = await import('playwright-core');
if (!existsSync(path.join(DIST, 'index.html'))) { console.error('dist/ がありません'); process.exit(2); }
await mkdir(OUT, { recursive: true });

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.bin': 'application/octet-stream' };
const server = createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.normalize(path.join(DIST, p));
    if (!file.startsWith(DIST)) { res.writeHead(403).end(); return; }
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' }).end(data);
  } catch { res.writeHead(404).end('not found'); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/`;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const browser = await chromium.launch({
  headless: true,
  args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage', '--no-sandbox'],
});

const VIEWPORTS = [
  { name: 'phone740x360', width: 740, height: 360 },
  { name: 'phone740x300', width: 740, height: 300 },
  { name: 'pc1280x720', width: 1280, height: 720 },
];
const report = [];
async function shot(page, file) {
  // 読み込み表示や3D描画に撮影を邪魔されないよう、モーダルだけを撮る
  await page.evaluate(() => {
    document.querySelectorAll('canvas').forEach(c => { c.style.visibility = 'hidden'; });
    for (const id of ['loading-overlay', 'boot-loading-screen', 'title-screen', 'scene-transition-loading']) {
      const el = document.getElementById(id);
      if (el) el.style.display = 'none';
    }
    const modal = document.getElementById('audio-settings-modal');
    if (modal) modal.style.zIndex = '99999';
  }).catch(() => {});
  for (let i = 0; i < 3; i++) {
    try { await page.screenshot({ path: file, animations: 'disabled', timeout: 60000 }); return; }
    catch (e) { console.log('screenshot retry', file, String(e).slice(0, 120)); await sleep(1000); }
  }
  console.log('screenshot FAILED', file);
}

const ctx = await browser.newContext({ viewport: { width: 740, height: 360 } });
const page = await ctx.newPage();
page.on('framenavigated', (f) => { if (f === page.mainFrame()) console.log('navigated', f.url()); });
page.on('pageerror', (e) => console.log('pageerror', String(e).slice(0, 160)));
await page.route('**/*', (route) => {
  const url = route.request().url();
  if (/\.(glb|mp3|wav|png|jpg|jpeg|webp)(\?|$)/.test(url)) route.abort();
  else if (url.startsWith(BASE) || url.startsWith('data:') || url.startsWith('blob:')) route.continue();
  else route.abort();
});
await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 60000 });
for (let i = 0; i < 6; i++) {
  await sleep(2500);
  try {
    const ready = await page.evaluate(() => !!document.getElementById('btn-title-settings'));
    if (ready) break;
  } catch { /* 再読み込み中 */ }
}
await sleep(1500);
for (let i = 0; i < 10; i++) {
  try {
    await page.evaluate(() => document.getElementById('btn-title-settings')?.click());
    await sleep(800);
    const shown = await page.evaluate(() => document.getElementById('audio-settings-modal')?.classList.contains('show'));
    if (shown) break;
  } catch { await sleep(1500); }
}

async function ensureSettingsOpen() {
  for (let i = 0; i < 12; i++) {
    try {
      const shown = await page.evaluate(() => document.getElementById('audio-settings-modal')?.classList.contains('show'));
      if (shown) return;
      await page.evaluate(() => document.getElementById('btn-title-settings')?.click());
    } catch { /* 再読み込み中 */ }
    await sleep(1500);
  }
}
for (const vp of VIEWPORTS) {
  await page.setViewportSize({ width: vp.width, height: vp.height });
  await sleep(500);
  await ensureSettingsOpen();
  let tabs = null;
  for (let i = 0; i < 8 && !tabs; i++) {
    try {
      tabs = await page.evaluate(() =>
        [...document.querySelectorAll('#settings-tabs .cooking-tab')].map(t => ({
          id: t.dataset.settingsTab, label: t.textContent.trim(),
        })));
    } catch { await sleep(2000); await ensureSettingsOpen(); }
  }
  if (!tabs) throw new Error('設定タブを取得できませんでした');
  for (const tab of tabs) {
    await page.evaluate((id) => {
      document.querySelector(`#settings-tabs .cooking-tab[data-settings-tab="${id}"]`)?.click();
    }, tab.id);
    await sleep(400);
    const m = await page.evaluate(() => {
      const box = document.getElementById('audio-settings-box');
      const scroll = box?.querySelector('.settings-scroll');
      const visible = [...box.querySelectorAll('[data-settings-panel]')]
        .filter(p => p.style.display !== 'none' && p.getClientRects().length)
        .map(p => p.getAttribute('aria-label') || p.className);
      const smallTargets = [...box.querySelectorAll('button, summary, input[type="range"]')]
        .filter(el => el.getClientRects().length)
        .map(el => ({ label: (el.textContent || el.id || '').trim().slice(0, 24), h: Math.round(el.getBoundingClientRect().height) }))
        .filter(x => x.h > 0 && x.h < 40);
      const issue = document.getElementById('btn-cloud-issue-code');
      const issueRect = issue && issue.getClientRects().length ? issue.getBoundingClientRect() : null;
      return {
        boxH: box ? Math.round(box.getBoundingClientRect().height) : null,
        boxW: box ? Math.round(box.getBoundingClientRect().width) : null,
        scrollClientH: scroll ? scroll.clientHeight : null,
        scrollH: scroll ? scroll.scrollHeight : null,
        needsScroll: scroll ? scroll.scrollHeight > scroll.clientHeight + 1 : null,
        visiblePanels: visible,
        smallTargets,
        issueBtnBottom: issueRect ? Math.round(issueRect.bottom) : null,
        rowHeights: [...box.querySelectorAll('.settings-grid > *')]
          .filter(el => el.getClientRects().length)
          .map(el => Math.round(el.getBoundingClientRect().height)),
        viewportH: window.innerHeight,
      };
    });
    if (!m.boxH || m.boxH > vp.height + 2) {
      await ensureSettingsOpen();
      await page.evaluate((id) => document.querySelector(`#settings-tabs .cooking-tab[data-settings-tab="${id}"]`)?.click(), tab.id).catch(() => {});
      await sleep(600);
    }
    await shot(page, path.join(OUT, `${vp.name}-${tab.id}.png`));
    report.push({ viewport: vp.name, tab: tab.id, label: tab.label, ...m });
    console.log(vp.name, tab.id, JSON.stringify(m));
  }
  for (let i = 0; i < 15; i++) {
    const has = await page.evaluate(() => typeof window.CloudSave === 'object').catch(() => false);
    if (has) break;
    await page.evaluate(() => document.getElementById('title-tap-start')?.click()).catch(() => {});
    await sleep(2000);
    await ensureSettingsOpen();
  }
  const practice = await page.evaluate(() => {
    document.querySelector('#settings-tabs .cooking-tab[data-settings-tab="save"]')?.click();
    const btn = document.getElementById('btn-cloud-practice');
    if (!btn) return false;
    btn.click();
    return true;
  });
  if (practice) {
    await sleep(500);
    // 練習コードを実際に打って確かめる(サーバーへは送られない)
    await page.evaluate(() => {
      const input = document.getElementById('cloud-practice-input');
      if (input) input.value = 'renshuu012345678';
      document.getElementById('cloud-practice-check')?.click();
    });
    await sleep(400);
    await shot(page, path.join(OUT, `${vp.name}-practice.png`));
    const pm = await page.evaluate(() => ({
      dialog: !!document.getElementById('cloud-practice-dialog'),
      practiceCodeShown: !!document.getElementById('cloud-practice-code'),
      result: document.getElementById('cloud-practice-result')?.textContent || '',
      seen: localStorage.getItem('kuutabi-transfer-practice-seen'),
    }));
    report.push({ viewport: vp.name, practice: pm });
    console.log(vp.name, 'practice', JSON.stringify(pm));
    await page.evaluate(() => document.getElementById('cloud-practice-close')?.click());
    await sleep(300);
  }
}
await ctx.close();

await writeFile(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
await browser.close();
server.close();
console.log('done ->', OUT);
