#!/usr/bin/env node
/* 設定残件(実習撮影・740x300スクロール・ボタン縦折れ)の撮影と計測 (2026/12/20)
   使い方: npm run build && SETTINGS_E2E_OUT=<出力先> node scripts/e2e-settings-residual-1220.mjs
   外部通信は遮断し、テスト用プロファイルで開く。コードの発行・確定はしない。 */
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const OUT = process.env.SETTINGS_E2E_OUT || path.join(ROOT, 'e2e-report', 'settings-residual-1220');
const { chromium } = await import('playwright-core');
if (!existsSync(path.join(DIST, 'index.html'))) { console.error('dist/ がありません'); process.exit(2); }
await mkdir(OUT, { recursive: true });

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.bin': 'application/octet-stream' };
const server = createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.normalize(path.join(DIST, p.replace(/\.ts$/, '.js')));
    if (!file.startsWith(DIST)) { res.writeHead(403).end(); return; }
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' }).end(data);
  } catch { res.writeHead(404).end('not found'); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/`;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
// ページ再読み込みで実行文脈が壊れても、落ちずに再試行する
async function ev(page, fn, arg) {
  for (let i = 0; i < 20; i++) {
    try { return arg === undefined ? await page.evaluate(fn) : await page.evaluate(fn, arg); }
    catch (e) { await sleep(1500); }
  }
  return null;
}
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
    // 練習ダイアログは設定モーダルより上に出して撮る
    const practice = document.getElementById('cloud-practice-dialog');
    if (practice && practice.parentElement && practice.parentElement.parentElement) {
      practice.parentElement.parentElement.style.zIndex = '100000';
    }
  }).catch(() => {});
  for (let i = 0; i < 3; i++) {
    try { await page.screenshot({ path: file, animations: 'disabled', timeout: 20000 }); return; }
    catch (e) { console.log('screenshot retry', file, String(e).slice(0, 120)); await sleep(1000); }
  }
  console.log('screenshot FAILED', file);
}

const ctx = await browser.newContext({ viewport: { width: 740, height: 360 } });
const page = await ctx.newPage();
page.on('framenavigated', (f) => { if (f === page.mainFrame()) console.log('navigated', f.url()); });
page.on('pageerror', (e) => console.log('pageerror', String(e).slice(0, 160)));
const KEEP_JS = /(config|confirm-dialog|modal-manager|graphics-settings|cloud-save|save|audio|voice)\.(ts|js)(\?|$)/;
await page.route('**/*', (route) => {
  const url = route.request().url();
  if (/\.(glb|mp3|wav|png|jpg|jpeg|webp)(\?|$)/.test(url)) route.abort();
  else if (/\/js\/.*\.(ts|js)(\?|$)/.test(url) && !KEEP_JS.test(url)) route.abort();
  else if (url.startsWith(BASE) || url.startsWith('data:') || url.startsWith('blob:')) route.continue();
  else route.abort();
});
await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => {});

// CloudSave の読み込み完了まで待つ(再読み込みが起きても粘る)
async function waitCloudSave() {
  for (let i = 0; i < 40; i++) {
    const has = await ev(page, () => typeof window.CloudSave === 'object');
    if (has) return true;
    await sleep(1500);
  }
  return false;
}
async function ensureSettingsOpen() {
  for (let i = 0; i < 20; i++) {
    const shown = await ev(page, () => document.getElementById('audio-settings-modal')?.classList.contains('show'));
    if (shown) return true;
    await ev(page, () => { document.getElementById('btn-open-settings')?.click(); const m=document.getElementById('audio-settings-modal'); if (m && !m.classList.contains('show')) { m.classList.add('show'); m.setAttribute('aria-hidden','false'); } });
    await sleep(1200);
  }
  return false;
}
console.log('cloudSave ready:', await waitCloudSave());
for (const vp of VIEWPORTS) {
  await page.setViewportSize({ width: vp.width, height: vp.height });
  await sleep(500);
  await ensureSettingsOpen();
  const tabs = await ev(page, () =>
    [...document.querySelectorAll('#settings-tabs .cooking-tab')].map(t => ({
      id: t.dataset.settingsTab, label: t.textContent.trim(),
    }))) || [];
  for (const tab of tabs) {
    await ev(page, (id) => {
      document.querySelector(`#settings-tabs .cooking-tab[data-settings-tab="${id}"]`)?.click();
    }, tab.id);
    await sleep(400);
    await ensureSettingsOpen();
    await ev(page, (id) => document.querySelector(`#settings-tabs .cooking-tab[data-settings-tab="${id}"]`)?.click(), tab.id);
    await sleep(300);
    // 計測が空(boxH=0)なら開き直して測り直す。空のまま合格にしない
    let m = null;
    for (let attempt = 0; attempt < 4 && (!m || !m.boxH); attempt++) {
      if (attempt > 0) {
        await ensureSettingsOpen();
        await ev(page, (id) => document.querySelector(`#settings-tabs .cooking-tab[data-settings-tab="${id}"]`)?.click(), tab.id);
        await sleep(600);
      }
      m = await ev(page, () => {
      const box = document.getElementById('audio-settings-box');
      const scroll = box?.querySelector('.settings-scroll');
      const smallTargets = [...box.querySelectorAll('button, summary, input[type="range"]')]
        .filter(el => el.getClientRects().length)
        .map(el => ({ label: (el.textContent || el.id || '').trim().slice(0, 24), h: Math.round(el.getBoundingClientRect().height) }))
        .filter(x => x.h > 0 && x.h < 40);
      // ボタン文字の縦折れ・はみ出し検出。どの設定のボタンか分かるよう
      // gfxKey を付け、同系統の全ボタンのはみ出し量(segButtons)も残す
      const segButtons = [...box.querySelectorAll('.settings-grid .gfx-seg button')]
        .filter(el => el.getClientRects().length)
        .map(el => ({ key: el.closest('.gfx-seg')?.dataset.gfxKey || '', label: el.textContent.trim(), h: Math.round(el.getBoundingClientRect().height), w: Math.round(el.getBoundingClientRect().width), sw: el.scrollWidth, cw: el.clientWidth, overflow: el.scrollWidth - el.clientWidth }));
      const wrappedButtons = segButtons.filter(x => x.h > 44 || x.overflow > 0);
      const issue = document.getElementById('btn-cloud-issue-code');
      const issueRect = issue && issue.getClientRects().length ? issue.getBoundingClientRect() : null;
      const saveChildren = [...box.querySelectorAll('.settings-save-grid > *, #cloud-settings-section > *')]
        .filter(el => el.getClientRects().length)
        .map(el => ({ label: (el.id || el.className || el.tagName).toString().slice(0, 40), h: Math.round(el.getBoundingClientRect().height) }));
      return {
        boxH: box ? Math.round(box.getBoundingClientRect().height) : null,
        boxW: box ? Math.round(box.getBoundingClientRect().width) : null,
        scrollClientH: scroll ? scroll.clientHeight : null,
        scrollH: scroll ? scroll.scrollHeight : null,
        needsScroll: scroll ? scroll.scrollHeight > scroll.clientHeight + 1 : null,
        smallTargets,
        wrappedButtons,
        segButtons,
        issueBtnBottom: issueRect ? Math.round(issueRect.bottom) : null,
        saveChildren,
        viewportH: window.innerHeight,
      };
      });
    }
    await shot(page, path.join(OUT, `${vp.name}-${tab.id}.png`));
    report.push({ viewport: vp.name, tab: tab.id, label: tab.label, ...m });
    console.log(vp.name, tab.id, JSON.stringify(m));
  }
  // 実習ダイアログ: 配線を確実にしてから開き、表示を待って撮影する
  await ev(page, () => {
    document.querySelector('#settings-tabs .cooking-tab[data-settings-tab="save"]')?.click();
    if (window.CloudSave && typeof window.CloudSave.wireSettings === 'function') window.CloudSave.wireSettings();
  });
  await sleep(300);
  await ev(page, () => document.getElementById('btn-cloud-practice')?.click());
  let dialog = false;
  for (let i = 0; i < 20 && !dialog; i++) {
    await sleep(500);
    dialog = await ev(page, () => !!document.getElementById('cloud-practice-dialog'));
  }
  if (dialog) {
    await shot(page, path.join(OUT, `${vp.name}-practice.png`));
    await ev(page, () => {
      const input = document.getElementById('cloud-practice-input');
      if (input) input.value = 'renshuu012345678';
      document.getElementById('cloud-practice-check')?.click();
    });
    await sleep(400);
    await shot(page, path.join(OUT, `${vp.name}-practice-done.png`));
  }
  const pm = await ev(page, () => ({
    dialog: !!document.getElementById('cloud-practice-dialog'),
    practiceCodeShown: !!document.getElementById('cloud-practice-code'),
    result: document.getElementById('cloud-practice-result')?.textContent || '',
    seen: localStorage.getItem('kuutabi-transfer-practice-seen'),
  }));
  report.push({ viewport: vp.name, practice: pm });
  console.log(vp.name, 'practice', JSON.stringify(pm));
  await ev(page, () => document.getElementById('cloud-practice-close')?.click());
  await sleep(300);
}
await ctx.close();

await writeFile(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
await browser.close();
server.close();
console.log('done ->', OUT);
// 回帰ゲート: はみ出し・スクロール・小さいタップ対象・計測不能があれば失敗にする
const failures = report.filter(r => r.tab && (!r.boxH || r.needsScroll || r.wrappedButtons?.length || r.smallTargets?.length));
if (failures.length) {
  console.error('FAIL', JSON.stringify(failures.map(r => ({ viewport: r.viewport, tab: r.tab, boxH: r.boxH, needsScroll: r.needsScroll, wrappedButtons: r.wrappedButtons, smallTargets: r.smallTargets })), null, 2));
  process.exit(1);
}
console.log('PASS: 全タブではみ出し0・スクロールなし・タップ対象40px以上');
