#!/usr/bin/env node
/* 設定・引き継ぎ案内・スマホ横持ち 夜のバグ点検 (2026/12/20)
   使い方: npm run build && SETTINGS_E2E_OUT=<出力先> node scripts/e2e-settings-night-1220.mjs
   APIは全てモックし、本物の引き継ぎコードの発行・確定はしない。 */
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const OUT = process.env.SETTINGS_E2E_OUT || path.join(ROOT, 'e2e-report', 'settings-night-1220');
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
  for (let i = 0; i < 10; i++) {
    try { return arg === undefined ? await page.evaluate(fn) : await page.evaluate(fn, arg); }
    catch { await sleep(800); }
  }
  return null;
}
const browser = await chromium.launch({
  headless: true,
  args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage', '--no-sandbox'],
});
const report = [];
function note(id, ok, detail) {
  report.push({ id, ok, detail });
  console.log(`${ok ? 'OK ' : 'NG '} ${id}: ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`);
}
const SAVE = JSON.stringify({
  version: 8, trainer: { level: 100 }, party: [{}, {}, {}, {}, {}, {}],
  stages: [{ no: 17, unlocked: true }], stageProofs: 17, coins: 54321,
  savedAt: Date.now() - 86400000,
});
const BACKUP = JSON.stringify({
  version: 8, trainer: { level: 100 }, party: [{}, {}, {}, {}, {}, {}],
  stages: [{ no: 17, unlocked: true }], stageProofs: 17, coins: 1234567,
  savedAt: Date.now() - 2 * 86400000,
});
const counters = { displayNamePut: 0, issue: 0, redeem: 0 };

async function makePage({ practiceSeen = true, backup = false, cloud = {} } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 740, height: 360 }, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('pageerror', String(e).slice(0, 160)));
  await page.addInitScript(({ save, backupSave, seen, cloudExtra }) => {
    window.showToast = (msg) => { const t = document.getElementById('toast'); if (t) t.textContent = String(msg); window.__lastToast = String(msg); };
    window.showLoadingOverlay = () => {};
    window.hideLoadingOverlay = () => {};
    window.withLoadingOverlay = async (_msg, fn) => fn();
    try {
      localStorage.setItem('capture_rpg_save_v1', save);
      if (backupSave) localStorage.setItem('capture_rpg_save_v1_conflictBackup', backupSave);
      localStorage.setItem('kuutabi_cloud_v1', JSON.stringify({
        deviceId: 'test-device-night', playerId: 'test-player', lastRevision: 1,
        lastSyncAt: Date.now(), dirty: false, pending: null, transferred: false,
        codePromptedFirstSave: true, codePromptedProgress: true, setupDismissedAt: Date.now(),
        displayName: 'てすと', pendingDisplayName: '', redeemAdoptPending: false,
        serverAdoptPending: false, serverAdoptRevision: 0, serverAdoptStaleHash: '',
        serverAdoptSaveHash: '', bootstrapWanted: false, ...cloudExtra,
      }));
      if (seen) localStorage.setItem('kuutabi-transfer-practice-seen', '1');
    } catch (e) { /* noop */ }
  }, { save: SAVE, backupSave: backup ? BACKUP : null, seen: practiceSeen, cloudExtra: cloud });
  const KEEP_JS = /(config|confirm-dialog|modal-manager|graphics-settings|cloud-save|save|audio|voice|runtime-lifecycle)\.(ts|js)(\?|$)/;
  await page.route('**/*', async (route) => {
    const url = route.request().url();
    const method = route.request().method();
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.includes('/api/v1/version')) return json(200, { forceUpdateBelow: '', minClientVersion: '', maintenanceEnabled: false, cloudSaveEnabled: true });
    if (url.includes('/api/v1/transfer-codes/redeem')) { counters.redeem++; return json(400, { errorCode: 'invalid_code' }); }
    if (url.includes('/api/v1/transfer-codes')) { counters.issue++; return json(200, { code: 'TEST-CODE-1234-5678' }); }
    if (url.includes('/api/v1/saves/me/generations')) {
      return json(200, { generations: [
        { generationId: 'g1', createdAt: new Date(Date.now() - 3600000).toISOString(), kind: 'interval', checksum: 'same' },
        { generationId: 'g2', createdAt: new Date(Date.now() - 7200000).toISOString(), kind: 'conflict_local', checksum: 'other' },
        { generationId: 'g3', createdAt: new Date(Date.now() - 10800000).toISOString(), kind: 'pre_restore', checksum: 'other2' },
        { generationId: 'g4', createdAt: new Date(Date.now() - 14400000).toISOString(), kind: 'transfer', checksum: 'other3' },
      ] });
    }
    if (url.includes('/api/v1/saves/me')) return json(200, { revision: 1, checksum: 'same', saveData: SAVE });
    if (url.includes('/api/v1/players/me/display-name')) {
      counters.displayNamePut++;
      await sleep(1500);
      return json(200, {});
    }
    if (url.includes('/api/v1/players/me')) return json(200, { displayName: 'てすと' });
    if (url.includes('/api/v1/')) return json(200, {});
    if (/\.(glb|mp3|wav|png|jpg|jpeg|webp)(\?|$)/.test(url)) return route.abort();
    if (/\/js\/.*\.(ts|js)(\?|$)/.test(url) && !KEEP_JS.test(url)) return route.abort();
    if (url.startsWith(BASE) || url.startsWith('data:') || url.startsWith('blob:')) return route.continue();
    return route.abort();
  });
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => {});
  for (let i = 0; i < 30; i++) {
    if (await ev(page, () => typeof window.CloudSave === 'object')) break;
    await sleep(800);
  }
  await sleep(500);
  return { ctx, page };
}
async function openSettings(page, tab) {
  await ev(page, () => {
    const m = document.getElementById('audio-settings-modal');
    if (m && !m.classList.contains('show')) {
      if (typeof window.CloudSave?.wireSettings === 'function') window.CloudSave.wireSettings();
      if (typeof window.CloudSave?.renderSettings === 'function') window.CloudSave.renderSettings();
      m.querySelectorAll('details[open]').forEach((d) => d.removeAttribute('open'));
      m.classList.add('show'); m.setAttribute('aria-hidden', 'false');
    }
  });
  if (tab) await ev(page, (t) => document.querySelector(`#settings-tabs .cooking-tab[data-settings-tab="${t}"]`)?.click(), tab);
  await sleep(400);
}
async function shot(page, file) {
  if (process.env.SKIP_SHOTS) return;
  await page.evaluate(() => {
    document.querySelectorAll('canvas').forEach(c => { c.style.visibility = 'hidden'; });
    for (const id of ['loading-overlay', 'boot-loading-screen', 'title-screen', 'scene-transition-loading']) {
      const el = document.getElementById(id);
      if (el) el.style.display = 'none';
    }
  }).catch(() => {});
  await sleep(300);
  try { await page.screenshot({ path: path.join(OUT, file), animations: 'disabled', timeout: 15000 }); }
  catch (e) { console.log('shot FAILED', file, String(e).slice(0, 80)); }
}
const measureSettings = () => {
  const box = document.getElementById('audio-settings-box');
  const scroll = box?.querySelector('.settings-scroll');
  const vis = (el) => el.getClientRects().length > 0;
  const smallTargets = [...box.querySelectorAll('button, summary, input[type="range"], input[type="checkbox"]')]
    .filter(vis)
    .map(el => ({ label: (el.textContent || el.id || el.type || '').trim().slice(0, 24), h: el.offsetHeight, w: el.offsetWidth }))
    .filter(x => x.h > 0 && x.h < 40);
  const smallFonts = [...box.querySelectorAll('*')].filter(vis)
    .filter(el => el.children.length === 0 && (el.textContent || '').trim())
    .map(el => ({ label: el.textContent.trim().slice(0, 20), fs: parseFloat(getComputedStyle(el).fontSize) }))
    .filter(x => x.fs < 12);
  const overflowX = [...box.querySelectorAll('*')].filter(vis)
    .filter(el => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX === 'visible')
    .map(el => ({ label: (el.id || el.className || el.tagName).toString().slice(0, 36), sw: el.scrollWidth, cw: el.clientWidth }))
    .slice(0, 8);
  const close = document.getElementById('btn-audio-settings-close');
  const cr = close?.getBoundingClientRect();
  return {
    boxH: Math.round(box.getBoundingClientRect().height),
    scrollClientH: scroll.clientHeight, scrollH: scroll.scrollHeight,
    needsScroll: scroll.scrollHeight > scroll.clientHeight + 1,
    smallTargets, smallFonts: smallFonts.slice(0, 6), overflowX,
    closeVisible: !!cr && cr.bottom <= window.innerHeight + 1 && cr.top >= 0,
  };
};

// ===== A. 全タブ計測 =====
{
  const { ctx, page } = await makePage();
  for (const vp of [{ n: '740x360', w: 740, h: 360 }, { n: '740x300', w: 740, h: 300 }]) {
    await page.setViewportSize({ width: vp.w, height: vp.h });
    for (const tab of ['play', 'gfx', 'save']) {
      await openSettings(page, tab);
      let m = await ev(page, measureSettings);
      if (!m || m.boxH === 0) { await openSettings(page, tab); m = await ev(page, measureSettings); }
      note(`A-${vp.n}-${tab}`, !!m && m.boxH > 100 && !m.needsScroll && !m.smallTargets.length && !m.smallFonts.length && !m.overflowX.length && m.closeVisible, m);
      await shot(page, `${vp.n}-${tab}.png`);
    }
  }
  // B. 設定モーダルのTabフォーカスが後ろへ抜けないか
  await page.setViewportSize({ width: 740, height: 360 });
  await openSettings(page, 'play');
  await ev(page, () => document.getElementById('btn-audio-settings-close')?.focus());
  const focusTrail = [];
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('Tab');
    await sleep(60);
    focusTrail.push(await ev(page, () => {
      const a = document.activeElement;
      const inSettings = !!a?.closest?.('#audio-settings-modal');
      return { id: a?.id || a?.className?.toString().slice(0, 30) || a?.tagName, inSettings };
    }));
  }
  // 先頭タブからShift+Tabでも外へ抜けないか
  await ev(page, () => document.querySelector('#settings-tabs .cooking-tab')?.focus());
  await page.keyboard.press('Shift+Tab');
  await sleep(60);
  focusTrail.push(await ev(page, () => {
    const a = document.activeElement;
    return { id: a?.id || a?.className?.toString().slice(0, 30) || a?.tagName, inSettings: !!a?.closest?.('#audio-settings-modal') };
  }));
  const escaped = focusTrail.filter(f => f && !f.inSettings);
  const frontDebug = await ev(page, () => ({
    overlays: [...document.querySelectorAll('body > .modal-overlay')].map(el => `${el.id || el.className}:${getComputedStyle(el).display}`),
    confirmOpen: !!window.confirmDialogOpen,
    settingsShown: document.getElementById('audio-settings-modal')?.classList.contains('show'),
  }));
  note('B-settings-tab-trap', escaped.length === 0, { escaped: escaped.slice(0, 5), trail: focusTrail.slice(0, 8), frontDebug });
  // C. 設定を閉じたときのフォーカス復帰
  await ev(page, () => {
    const b = document.getElementById('btn-open-settings');
    if (b) { b.focus(); }
  });
  await page.keyboard.press('Escape');
  await sleep(300);
  const afterEsc = await ev(page, () => ({
    shown: document.getElementById('audio-settings-modal')?.classList.contains('show'),
    focusId: document.activeElement?.id || document.activeElement?.tagName,
  }));
  note('C-settings-escape-close', afterEsc.shown === false, afterEsc);
  await ctx.close();
}

// ===== D. 控えあり + 任意ボタン同時表示 =====
{
  const { ctx, page } = await makePage({ backup: true, cloud: { redeemAdoptPending: true } });
  for (const vp of [{ n: '740x360', w: 740, h: 360 }, { n: '740x300', w: 740, h: 300 }]) {
    await page.setViewportSize({ width: vp.w, height: vp.h });
    await openSettings(page, 'save');
    await ev(page, () => { window.refreshConflictBackupEntry?.(); window.CloudSave?.renderSettings?.(); });
    await sleep(300);
    const m = await ev(page, measureSettings);
    const entry = await ev(page, () => {
      const e = document.getElementById('conflict-backup-entry');
      const keep = document.getElementById('btn-cloud-keep-local');
      const issue = document.getElementById('btn-cloud-issue-code')?.getBoundingClientRect();
      return {
        backupShown: !!e && e.getClientRects().length > 0,
        keepShown: !!keep && keep.getClientRects().length > 0,
        issueBottom: issue ? Math.round(issue.bottom) : null,
      };
    });
    note(`D-backup-keeplocal-${vp.n}`, entry.backupShown && entry.keepShown && !!m && !m.needsScroll && m.closeVisible, { ...entry, ...m });
    await shot(page, `${vp.n}-save-backup-keeplocal.png`);
  }
  await ctx.close();
}

// ===== E. 実習・コード表示・表示名・前の続き =====
{
  const { ctx, page } = await makePage({ practiceSeen: false });
  await page.setViewportSize({ width: 740, height: 360 });
  await openSettings(page, 'save');
  // 実習を開いて正解→Escape（発行へ進まない・済みになるか）
  await ev(page, () => document.getElementById('btn-cloud-practice')?.click());
  await sleep(400);
  const practiceOpen = await ev(page, () => !!document.getElementById('cloud-practice-dialog'));
  await ev(page, () => {
    const input = document.getElementById('cloud-practice-input');
    input.value = 'ＲＥＮＳＨＵＵ０１２３４５６７８';
    document.getElementById('cloud-practice-check')?.click();
  });
  await sleep(300);
  const practiceResult = await ev(page, () => ({
    result: document.getElementById('cloud-practice-result')?.textContent || '',
    checkLabel: document.getElementById('cloud-practice-check')?.textContent || '',
    skipLabel: document.getElementById('cloud-practice-close')?.textContent || '',
  }));
  await shot(page, '740x360-practice-done.png');
  await page.keyboard.press('Escape');
  await sleep(300);
  const afterPracticeEsc = await ev(page, () => ({
    dialogGone: !document.getElementById('cloud-practice-dialog'),
    seen: localStorage.getItem('kuutabi-transfer-practice-seen'),
    settingsShown: document.getElementById('audio-settings-modal')?.classList.contains('show'),
  }));
  note('E-practice-complete-escape', practiceOpen && practiceResult.result.includes('できました') && afterPracticeEsc.dialogGone && afterPracticeEsc.settingsShown, { practiceResult, afterPracticeEsc });

  // 表示名: 保存連打でPUTが何回飛ぶか / 保存中に「やめる」で閉じたあとの表示
  counters.displayNamePut = 0;
  await ev(page, () => document.getElementById('btn-cloud-display-name')?.click());
  for (let i = 0; i < 20; i++) {
    if (await ev(page, () => [...document.querySelectorAll('body > .cloud-dialog-overlay')].length > 0)) break;
    await sleep(500);
  }
  const nameOpen = await ev(page, () => [...document.querySelectorAll('body > .cloud-dialog-overlay')].length);
  await ev(page, () => {
    const overlays = [...document.querySelectorAll('body > .cloud-dialog-overlay')];
    const box = overlays[overlays.length - 1];
    const input = box?.querySelector('input[type="text"]');
    if (input) input.value = 'てすと2';
    const btns = [...(box?.querySelectorAll('button') || [])];
    const ok = btns.find(b => b.textContent === '保存する');
    ok?.click(); ok?.click(); ok?.click();
  });
  await sleep(2200);
  const afterNameSave = await ev(page, () => ({
    overlays: [...document.querySelectorAll('body > .cloud-dialog-overlay')].length,
    toast: window.__lastToast || '',
    nameText: document.getElementById('cloud-display-name')?.textContent || '',
  }));
  note('E-displayname-double-save', counters.displayNamePut === 1, { puts: counters.displayNamePut, nameOpen, afterNameSave });

  // 前の続き: 740x300で一覧4件・とじる到達
  await page.setViewportSize({ width: 740, height: 300 });
  await ev(page, () => document.getElementById('btn-cloud-generations')?.click());
  await sleep(800);
  const gen = await ev(page, () => {
    const dlg = document.getElementById('cloud-generations-dialog');
    const box = dlg?.closest('.modal-box');
    const close = document.getElementById('cloud-generations-close')?.getBoundingClientRect();
    const btns = [...(dlg?.querySelectorAll('.cloud-generation-btn') || [])];
    return {
      open: !!dlg,
      count: btns.length,
      disabled: btns.filter(b => b.disabled).length,
      boxH: box ? Math.round(box.getBoundingClientRect().height) : null,
      boxScrollH: box ? box.scrollHeight : null,
      boxClientH: box ? box.clientHeight : null,
      closeBottom: close ? Math.round(close.bottom) : null,
      viewportH: window.innerHeight,
    };
  });
  await shot(page, '740x300-generations.png');
  note('E-generations-740x300', gen.open && gen.count === 4 && gen.closeBottom !== null && gen.closeBottom <= gen.viewportH + 1, gen);
  await page.keyboard.press('Escape');
  await sleep(300);
  const genClosed = await ev(page, () => !document.getElementById('cloud-generations-dialog'));
  note('E-generations-escape', genClosed, { genClosed });
  await ctx.close();
}

// ===== F. 発行確認ダイアログ（confirm）のEscape/Tab =====
{
  const { ctx, page } = await makePage();
  await page.setViewportSize({ width: 740, height: 360 });
  await openSettings(page, 'save');
  counters.issue = 0;
  await ev(page, () => document.getElementById('btn-cloud-issue-code')?.click());
  await sleep(600);
  const confirmState = await ev(page, () => ({
    confirmOpen: !!window.confirmDialogOpen,
    settingsShown: document.getElementById('audio-settings-modal')?.classList.contains('show'),
    focusText: document.activeElement?.textContent?.trim().slice(0, 20) || '',
  }));
  await shot(page, '740x360-issue-confirm.png');
  const trail = [];
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('Tab');
    await sleep(60);
    trail.push(await ev(page, () => {
      const a = document.activeElement;
      return { text: a?.textContent?.trim().slice(0, 16) || a?.id || a?.tagName, inSettings: !!a?.closest?.('#audio-settings-modal') };
    }));
  }
  await page.keyboard.press('Escape');
  await sleep(400);
  const afterEsc = await ev(page, () => ({
    confirmOpen: !!window.confirmDialogOpen,
    settingsShown: document.getElementById('audio-settings-modal')?.classList.contains('show'),
  }));
  const confirmLabels = ['発行する', 'あとで'];
  const tabContained = trail.every(t => t && confirmLabels.includes(t.text));
  note('F-issue-confirm-escape-tab', confirmState.confirmOpen && afterEsc.settingsShown && counters.issue === 0 && tabContained, { confirmState, trail: trail.slice(0, 6), afterEsc, issueCalls: counters.issue });
  await ctx.close();
}

await writeFile(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
const ng = report.filter(r => !r.ok);
console.log(`\n=== ${report.length - ng.length}/${report.length} OK, NG: ${ng.map(r => r.id).join(', ') || 'なし'}`);
await browser.close();
server.close();
