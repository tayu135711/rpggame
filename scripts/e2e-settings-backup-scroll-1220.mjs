#!/usr/bin/env node
/* 控え(もうひとつの続き)がある状態で設定セーブタブが
   740x360 / 740x300 / 1280x720 でスクロールなしに収まるかの撮影と計測 (2026/12/20)
   使い方: npm run build && SETTINGS_E2E_OUT=<出力先> node scripts/e2e-settings-backup-scroll-1220.mjs
   外部通信は遮断し、テスト用プロファイルの localStorage にだけ控えを作る。
   本番書き込み・引き継ぎコード発行はしない。 */
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const OUT = process.env.SETTINGS_E2E_OUT || path.join(ROOT, 'e2e-report', 'settings-backup-scroll-1220');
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
async function ev(page, fn, arg) {
  for (let i = 0; i < 20; i++) {
    try { return arg === undefined ? await page.evaluate(fn) : await page.evaluate(fn, arg); }
    catch { await sleep(1500); }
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
const ctx = await browser.newContext({ viewport: { width: 740, height: 360 } });
const page = await ctx.newPage();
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
for (let i = 0; i < 40; i++) {
  if (await ev(page, () => typeof window.CloudSave === 'object')) break;
  await sleep(1500);
}
// 控えがある状態をテスト用プロファイル内にだけ作る(今の続きと実質差がある控え)
await ev(page, () => {
  const base = {
    version: 8, trainer: { level: 100 }, party: [{}, {}, {}, {}, {}, {}],
    stages: [{ no: 17, unlocked: true }], stageProofs: 17,
    savedAt: Date.now() - 86400000,
  };
  localStorage.setItem('capture_rpg_save_v1', JSON.stringify({ ...base, coins: 54321 }));
  localStorage.setItem('capture_rpg_save_v1_conflictBackup', JSON.stringify({ ...base, coins: 1234567 }));
  if (typeof window.refreshConflictBackupEntry === 'function') window.refreshConflictBackupEntry();
});
const report = [];
for (const vp of VIEWPORTS) {
  await page.setViewportSize({ width: vp.width, height: vp.height });
  await sleep(500);
  await ev(page, () => {
    const m = document.getElementById('audio-settings-modal');
    if (m && !m.classList.contains('show')) { m.classList.add('show'); m.setAttribute('aria-hidden', 'false'); }
    document.querySelector('#settings-tabs .cooking-tab[data-settings-tab="save"]')?.click();
    if (typeof window.refreshConflictBackupEntry === 'function') window.refreshConflictBackupEntry();
  });
  await sleep(600);
  const m = await ev(page, () => {
    const box = document.getElementById('audio-settings-box');
    const scroll = box?.querySelector('.settings-scroll');
    const entry = document.getElementById('conflict-backup-entry');
    const smallTargets = [...box.querySelectorAll('button, summary')]
      .filter(el => el.getClientRects().length)
      .map(el => ({ label: (el.textContent || el.id || '').trim().slice(0, 24), h: Math.round(el.getBoundingClientRect().height) }))
      .filter(x => x.h > 0 && x.h < 40);
    const overflowX = [...box.querySelectorAll('*')]
      .filter(el => el.getClientRects().length)
      .filter(el => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX === 'visible')
      .map(el => ({ label: (el.id || el.className || el.tagName).toString().slice(0, 40), sw: el.scrollWidth, cw: el.clientWidth }))
      .slice(0, 10);
    const children = [...box.querySelectorAll('.settings-save-grid > *, #cloud-settings-section > *')]
      .filter(el => el.getClientRects().length)
      .map(el => ({ label: (el.id || el.className || el.tagName).toString().slice(0, 40), h: Math.round(el.getBoundingClientRect().height), bottom: Math.round(el.getBoundingClientRect().bottom) }));
    return {
      entryShown: !!entry && entry.getClientRects().length > 0,
      summary: document.getElementById('conflict-backup-summary')?.textContent || '',
      boxH: box ? Math.round(box.getBoundingClientRect().height) : null,
      scrollClientH: scroll ? scroll.clientHeight : null,
      scrollH: scroll ? scroll.scrollHeight : null,
      scrollOverflow: scroll ? scroll.scrollHeight - scroll.clientHeight : null,
      needsScroll: scroll ? scroll.scrollHeight > scroll.clientHeight + 1 : null,
      smallTargets, overflowX, children,
      viewportH: window.innerHeight,
    };
  });
  await ev(page, () => {
    document.querySelectorAll('canvas').forEach(c => { c.style.visibility = 'hidden'; });
    for (const id of ['loading-overlay', 'boot-loading-screen', 'title-screen', 'scene-transition-loading']) {
      const el = document.getElementById(id);
      if (el) el.style.display = 'none';
    }
    const modal = document.getElementById('audio-settings-modal');
    if (modal) modal.style.zIndex = '99999';
  }).catch(() => {});
  await page.screenshot({ path: path.join(OUT, `${vp.name}-save-backup.png`), animations: 'disabled', timeout: 20000 }).catch(e => console.log('shot fail', String(e).slice(0, 120)));
  report.push({ viewport: vp.name, ...m });
  console.log(vp.name, JSON.stringify(m));
}
await writeFile(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
await browser.close();
server.close();
const bad = report.filter(r => !r.entryShown || r.needsScroll || (r.smallTargets || []).length);
console.log(bad.length ? `RESULT: FAIL (${bad.map(r => r.viewport).join(',')})` : 'RESULT: PASS');
process.exit(bad.length ? 1 : 0);
