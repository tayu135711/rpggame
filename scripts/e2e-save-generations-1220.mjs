#!/usr/bin/env node
/* 設定セーブタブ(入口配置変更後)と「前の続きに戻す」一覧・図鑑バナーの撮影 (2026/12/20)
   使い方: npm run build && SAVE_GEN_E2E_OUT=<出力先> node scripts/e2e-save-generations-1220.mjs
   外部通信は遮断し、保存先はモック応答に差し替える。本番への書き込みはしない。
   控え(もうひとつの続き)と前の続きの一覧が見える状態を仕込んで撮る。 */
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const OUT = process.env.SAVE_GEN_E2E_OUT || path.join(ROOT, 'e2e-report', 'save-generations-1220');
const { chromium } = await import('playwright-core');
if (!existsSync(path.join(DIST, 'index.html'))) { console.error('dist/ がありません。先に npm run build'); process.exit(2); }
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

const currentSave = JSON.stringify({
  version: 8, coins: 500, diamonds: 0, stageProofs: 2, savedAt: Date.now(),
  trainer: { name: 'テスト', level: 8 },
  party: [{ name: 'テストもん', level: 8, maxHp: 80, hp: 80, atk: 30, maxMp: 20, mp: 20, exp: 0 }],
  box: [], consumables: { potion: 4 },
  stages: [{ no: 1, unlocked: true }, { no: 3, unlocked: true }],
});
const backupSave = JSON.stringify({
  version: 8, coins: 100, diamonds: 0, stageProofs: 2, savedAt: Date.now() - 86400000,
  trainer: { name: 'テスト', level: 10 },
  party: [
    { name: 'a', level: 10, maxHp: 90, hp: 90, atk: 35, maxMp: 20, mp: 20, exp: 0 },
    { name: 'b', level: 9, maxHp: 80, hp: 80, atk: 30, maxMp: 20, mp: 20, exp: 0 },
    { name: 'c', level: 9, maxHp: 80, hp: 80, atk: 30, maxMp: 20, mp: 20, exp: 0 },
  ],
  box: [], consumables: { potion: 4 },
  stages: [{ no: 1, unlocked: true }, { no: 3, unlocked: true }],
});
const checksum = createHash('sha256').update(currentSave).digest('hex');
const generations = [
  { generationId: '00000000-0000-4000-8000-000000000001', revision: 9, kind: 'interval', createdAt: new Date(Date.now() - 3600000).toISOString(), checksum: 'a'.repeat(64), sizeBytes: 1000, isConflictBackup: false },
  { generationId: '00000000-0000-4000-8000-000000000002', revision: 7, kind: 'conflict_local', createdAt: new Date(Date.now() - 86400000).toISOString(), checksum: 'b'.repeat(64), sizeBytes: 1000, isConflictBackup: true },
  { generationId: '00000000-0000-4000-8000-000000000003', revision: 10, kind: 'initial', createdAt: new Date(Date.now() - 172800000).toISOString(), checksum, sizeBytes: 1000, isConflictBackup: false },
];

const browser = await chromium.launch({
  headless: true,
  args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage', '--no-sandbox'],
});
const report = [];
const VIEWPORTS = [
  { name: 'pc1280x720', width: 1280, height: 720 },
  { name: 'phone740x360', width: 740, height: 360 },
];

async function shot(page, file) {
  await page.evaluate(() => {
    // GPUなし環境で3D描画に撮影を邪魔されないよう、canvasを隠してモーダルだけを撮る。
    // 直前に開いたモーダルが描かれるよう、撮影前に一度だけ描画を戻す
    if (window.__origRaf) window.requestAnimationFrame = window.__origRaf;
    else window.__origRaf = window.requestAnimationFrame;
    document.querySelectorAll('canvas').forEach(c => { c.style.visibility = 'hidden'; });
    for (const id of ['loading-overlay', 'boot-loading-screen', 'title-screen', 'scene-transition-loading']) {
      const el = document.getElementById(id);
      if (el) el.style.display = 'none';
    }
  }).catch(() => {});
  await sleep(700);
  await page.evaluate(() => { window.requestAnimationFrame = () => 0; }).catch(() => {});
  for (let i = 0; i < 3; i++) {
    try {
      const cdp = await page.context().newCDPSession(page);
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
      await writeFile(file, Buffer.from(data, 'base64'));
      await cdp.detach().catch(() => {});
      return true;
    } catch (e) { console.log('screenshot retry', file, String(e).slice(0, 120)); await sleep(1000); }
  }
  console.log('screenshot FAILED', file);
  return false;
}

for (const vp of VIEWPORTS.filter(v => !process.env.SAVE_GEN_E2E_ONLY || v.name === process.env.SAVE_GEN_E2E_ONLY)) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, serviceWorkers: 'block', reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('pageerror', String(e).slice(0, 160)));
  await page.route('**/*', async (route) => {
    const url = route.request().url();
    const u = new URL(url);
    if (u.pathname.startsWith('/api/v1/')) {
      const json = (body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
      if (u.pathname === '/api/v1/version') return json({ apiVersion: 1, minClientVersion: '1.0.0', latestClientVersion: '1.0.0', forceUpdateBelow: '1.0.0', updateMessage: '', cloudSaveEnabled: true });
      if (u.pathname === '/api/v1/saves/me' && route.request().method() === 'GET') {
        return json({ saveData: currentSave, revision: 10, checksum, saveSchemaVersion: 8, updatedAt: new Date().toISOString() });
      }
      if (u.pathname === '/api/v1/saves/me' && route.request().method() === 'PUT') {
        return json({ revision: 11, checksum, updatedAt: new Date().toISOString() });
      }
      if (u.pathname === '/api/v1/saves/me/generations') return json({ generations, serverTime: new Date().toISOString() });
      if (u.pathname === '/api/v1/players/me') return json({ playerId: 'test-player', displayName: 'テスト' });
      return json({});
    }
    if (/\.(glb|mp3|wav|bin|png|jpg|jpeg|webp)(\?|$)/.test(url)) return route.abort();
    if (url.startsWith(BASE) || url.startsWith('data:') || url.startsWith('blob:')) return route.continue();
    return route.abort();
  });
  await page.addInitScript(({ currentSave, backupSave }) => {
    try {
      localStorage.setItem('capture_rpg_save_v1', currentSave);
      localStorage.setItem('capture_rpg_save_v1_conflictBackup', backupSave);
      localStorage.setItem('capture_rpg_save_v1_savedAt', String(Date.now()));
      localStorage.setItem('kuutabi_cloud_v1', JSON.stringify({
        deviceId: 'test-device', playerId: 'test-player', lastRevision: 10, lastSyncAt: Date.now(),
        dirty: false, pending: null, transferred: false,
        codePromptedFirstSave: true, codePromptedProgress: true, setupDismissedAt: Date.now(),
        displayName: 'テスト', pendingDisplayName: '', redeemAdoptPending: false,
        serverAdoptPending: false, serverAdoptRevision: 0, serverAdoptStaleHash: '', serverAdoptSaveHash: '',
        bootstrapWanted: false,
      }));
      localStorage.setItem('kuutabi-transfer-practice-seen', '1');
      localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({ renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 30 }));
    } catch (e) { /* noop */ }
  }, { currentSave, backupSave });
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 60000 });
  // 設定を開く(タイトル設定ボタン。読み込み中は再試行)
  let opened = false;
  for (let i = 0; i < 40 && !opened; i++) {
    await sleep(1500);
    opened = await page.evaluate(() => {
      if (!window.CloudSave || typeof gfxSetSettingsTab !== 'function') return false;
      document.getElementById('btn-title-settings')?.click();
      document.querySelector('#settings-tabs .cooking-tab[data-settings-tab="save"]')?.click();
      const issue = document.getElementById('btn-cloud-issue-code');
      const r = issue?.getBoundingClientRect();
      return !!r && r.top >= 0 && r.bottom <= window.innerHeight;
    }).catch(() => false);
  }
  console.log(vp.name, 'settings-opened', opened);
  await page.evaluate(() => {
    document.querySelector('#settings-tabs .cooking-tab[data-settings-tab="save"]')?.click();
    if (typeof window.refreshConflictBackupEntry === 'function') window.refreshConflictBackupEntry();
    if (window.CloudSave) { window.CloudSave.wireSettings(); window.CloudSave.renderSettings(); }
  }).catch(() => {});
  await sleep(600);
  const m = await page.evaluate(() => {
    const box = document.getElementById('audio-settings-box');
    const scroll = box?.querySelector('.settings-scroll');
    const rect = (id) => {
      const el = document.getElementById(id);
      if (!el || !el.getClientRects().length) return null;
      const r = el.getBoundingClientRect();
      return { top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height) };
    };
    return {
      settingsOpen: document.getElementById('audio-settings-modal')?.classList.contains('show') || false,
      needsScroll: scroll ? scroll.scrollHeight > scroll.clientHeight + 1 : null,
      scrollH: scroll?.scrollHeight, scrollClientH: scroll?.clientHeight,
      issue: rect('btn-cloud-issue-code'), practice: rect('btn-cloud-practice'),
      generations: rect('btn-cloud-generations'), conflict: rect('btn-restore-conflict-backup'),
      conflictSummary: document.getElementById('conflict-backup-summary')?.textContent || '',
      viewportH: window.innerHeight,
    };
  }).catch((e) => ({ error: String(e).slice(0, 200) }));
  console.log(vp.name, 'settings-save', JSON.stringify(m));
  report.push({ viewport: vp.name, screen: 'settings-save', ...m });
  await shot(page, path.join(OUT, `settings-save-${vp.name}.png`));

  // 前の続きの一覧
  await page.evaluate(() => document.getElementById('btn-cloud-generations')?.click()).catch(() => {});
  await sleep(1200);
  const gm = await page.evaluate(() => {
    const dialog = document.getElementById('cloud-generations-dialog');
    const btns = [...document.querySelectorAll('.cloud-generation-btn')].map(b => ({
      text: b.textContent.trim().replace(/\s+/g, ' '), disabled: b.disabled,
      height: Math.round(b.getBoundingClientRect().height),
      bottom: Math.round(b.getBoundingClientRect().bottom),
    }));
    return { dialog: !!dialog, text: dialog?.textContent?.trim().replace(/\s+/g, ' ').slice(0, 300) || '', btns, viewportH: window.innerHeight };
  }).catch((e) => ({ error: String(e).slice(0, 200) }));
  console.log(vp.name, 'generations', JSON.stringify(gm));
  report.push({ viewport: vp.name, screen: 'generations', ...gm });
  await shot(page, path.join(OUT, `generations-${vp.name}.png`));
  await page.evaluate(() => document.getElementById('cloud-generations-close')?.click()).catch(() => {});
  await sleep(300);

  // 図鑑バナー
  const dex = await page.evaluate(() => {
    document.getElementById('btn-audio-settings-close')?.click();
    if (typeof window.openDexModal === 'function') window.openDexModal();
    else if (typeof openDexModal === 'function') openDexModal();
    const banner = document.getElementById('dex-reward-banner');
    const modal = document.getElementById('dex-modal');
    return {
      modalDisplay: modal ? getComputedStyle(modal).display : null,
      bannerText: banner?.textContent?.trim().replace(/\s+/g, ' ') || '',
      bannerRect: banner ? (() => { const r = banner.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height) }; })() : null,
      progress: document.getElementById('dex-progress-count')?.textContent || '',
    };
  }).catch((e) => ({ error: String(e).slice(0, 200) }));
  await sleep(600);
  console.log(vp.name, 'dex-banner', JSON.stringify(dex));
  report.push({ viewport: vp.name, screen: 'dex-banner', ...dex });
  await shot(page, path.join(OUT, `dex-banner-${vp.name}.png`));
  await ctx.close();
}

await writeFile(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
await browser.close();
server.close();
console.log('done ->', OUT);
