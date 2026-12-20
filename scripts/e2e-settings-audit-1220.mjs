#!/usr/bin/env node
/* 設定・引き継ぎ案内・実習・コード表示/入力の全体バグ点検 (2026/12/20)
   使い方: npm run build && SETTINGS_E2E_OUT=<出力先> node scripts/e2e-settings-audit-1220.mjs
   APIは全てモックし、本物の引き継ぎコードの発行・確定はしない。
   テスト用プロファイルのlocalStorageだけを使う。 */
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const OUT = process.env.SETTINGS_E2E_OUT || path.join(ROOT, 'e2e-report', 'settings-audit-1220');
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
    catch { await sleep(1200); }
  }
  return null;
}
const browser = await chromium.launch({
  headless: true,
  args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage', '--no-sandbox'],
});
const report = [];
const findings = [];
function note(id, ok, detail) {
  report.push({ id, ok, detail });
  console.log(`${ok ? 'OK ' : 'NG '} ${id}: ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`);
  if (!ok) findings.push(id);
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

async function makePage({ practiceSeen = true, backup = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 740, height: 360 }, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('pageerror', String(e).slice(0, 160)));
  await page.addInitScript(({ save, backupSave, seen }) => {
    // 検証環境では party.ts 等を読み込まないため、トースト/読み込み表示だけ補う
    window.showToast = (msg) => { const t = document.getElementById('toast'); if (t) t.textContent = String(msg); };
    window.showLoadingOverlay = () => {};
    window.hideLoadingOverlay = () => {};
    window.withLoadingOverlay = async (_msg, fn) => fn();
    try {
      localStorage.setItem('capture_rpg_save_v1', save);
      if (backupSave) localStorage.setItem('capture_rpg_save_v1_conflictBackup', backupSave);
      localStorage.setItem('kuutabi_cloud_v1', JSON.stringify({
        deviceId: 'test-device-audit', playerId: 'test-player', lastRevision: 1,
        lastSyncAt: Date.now(), dirty: false, pending: null, transferred: false,
        codePromptedFirstSave: true, codePromptedProgress: true, setupDismissedAt: Date.now(),
        displayName: 'てすと', pendingDisplayName: '', redeemAdoptPending: false,
        serverAdoptPending: false, serverAdoptRevision: 0, serverAdoptStaleHash: '',
        serverAdoptSaveHash: '', bootstrapWanted: false,
      }));
      if (seen) localStorage.setItem('kuutabi-transfer-practice-seen', '1');
    } catch (e) { /* noop */ }
  }, { save: SAVE, backupSave: backup ? BACKUP : null, seen: practiceSeen });
  const KEEP_JS = /(config|confirm-dialog|modal-manager|graphics-settings|cloud-save|save|audio|voice)\.(ts|js)(\?|$)/;
  await page.route('**/*', async (route) => {
    const url = route.request().url();
    const method = route.request().method();
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.includes('/api/v1/version')) return json(200, { forceUpdateBelow: '', minClientVersion: '', maintenanceEnabled: false, cloudSaveEnabled: true });
    if (url.includes('/api/v1/transfer-codes/redeem')) return json(400, { errorCode: 'invalid_code' });
    if (url.includes('/api/v1/transfer-codes')) return json(200, { code: 'TEST-CODE-1234-5678' });
    if (url.includes('/api/v1/saves/me/generations')) {
      await sleep(1800);
      return json(200, { generations: [
        { generationId: 'g1', createdAt: new Date(Date.now() - 3600000).toISOString(), kind: 'interval', checksum: 'same' },
        { generationId: 'g2', createdAt: new Date(Date.now() - 7200000).toISOString(), kind: 'conflict_local', checksum: 'other' },
        { generationId: 'g3', createdAt: new Date(Date.now() - 10800000).toISOString(), kind: 'pre_restore', checksum: 'other2' },
        { generationId: 'g4', createdAt: new Date(Date.now() - 14400000).toISOString(), kind: 'transfer', checksum: 'other3' },
      ] });
    }
    if (url.includes('/api/v1/saves/me')) return json(200, { revision: 1, checksum: 'same', saveData: SAVE });
    if (url.includes('/api/v1/players/me/display-name')) return json(400, { errorCode: 'invalid_name' });
    if (url.includes('/api/v1/players/me')) return json(200, { displayName: 'てすと' });
    if (url.includes('/api/v1/')) return json(200, {});
    if (/\.(glb|mp3|wav|png|jpg|jpeg|webp)(\?|$)/.test(url)) return route.abort();
    if (/\/js\/.*\.(ts|js)(\?|$)/.test(url) && !KEEP_JS.test(url)) return route.abort();
    if (url.startsWith(BASE) || url.startsWith('data:') || url.startsWith('blob:')) return route.continue();
    return route.abort();
  });
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => {});
  for (let i = 0; i < 40; i++) {
    if (await ev(page, () => typeof window.CloudSave === 'object')) break;
    await sleep(1200);
  }
  await sleep(800);
  return { ctx, page };
}

async function openSettings(page, tab) {
  await ev(page, () => {
    const m = document.getElementById('audio-settings-modal');
    if (m && !m.classList.contains('show')) {
      if (typeof window.CloudSave?.wireSettings === 'function') window.CloudSave.wireSettings();
      m.classList.add('show'); m.setAttribute('aria-hidden', 'false');
    }
  });
  if (tab) await ev(page, (t) => document.querySelector(`#settings-tabs .cooking-tab[data-settings-tab="${t}"]`)?.click(), tab);
  await sleep(800);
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
  for (let i = 0; i < 3; i++) {
    try { await page.screenshot({ path: path.join(OUT, file), animations: 'disabled', timeout: 20000 }); return; }
    catch (e) { console.log('shot retry', file, String(e).slice(0, 80)); await sleep(1000); }
  }
  console.log('shot FAILED', file);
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
    closeBottom: cr ? Math.round(cr.bottom) : null, viewportH: window.innerHeight,
    closeVisible: !!cr && cr.bottom <= window.innerHeight + 1 && cr.top >= 0,
  };
};

// ===== A. 全タブ計測 (控えなし) =====
{
  const { ctx, page } = await makePage();
  for (const vp of [{ n: '740x360', w: 740, h: 360 }, { n: '740x300', w: 740, h: 300 }]) {
    await page.setViewportSize({ width: vp.w, height: vp.h });
    for (const tab of ['play', 'gfx', 'save']) {
      await openSettings(page, tab);
      const m = await ev(page, measureSettings);
      note(`A-${vp.n}-${tab}`, !!m && m.boxH > 100 && !m.needsScroll && !m.smallTargets.length && !m.smallFonts.length && !m.overflowX.length && m.closeVisible, m);
      await shot(page, `${vp.n}-${tab}.png`);
    }
  }
  // B. 折りたたみ展開状態
  await page.setViewportSize({ width: 740, height: 360 });
  const detailsCases = [
    ['gfx', '.gfx-details', 'gfx-details-open'],
    ['save', '#cloud-settings-section details', 'about-open'],
    ['save', '#file-backup-details', 'file-backup-open'],
    ['save', '#white-screen-diagnostics-details', 'white-open'],
  ];
  for (const [tab, sel, name] of detailsCases) {
    for (const vp of [{ n: '740x360', w: 740, h: 360 }, { n: '740x300', w: 740, h: 300 }]) {
      await page.setViewportSize({ width: vp.w, height: vp.h });
      await openSettings(page, tab);
      await ev(page, (s) => { const d = document.querySelector(s); if (d) d.open = true; }, sel);
      await sleep(300);
      const m = await ev(page, measureSettings);
      const extra = await ev(page, (s) => {
        const d = document.querySelector(s);
        const scroll = document.querySelector('#audio-settings-box .settings-scroll');
        // 展開した中身の最後の要素までスクロールで届くか
        scroll.scrollTop = scroll.scrollHeight;
        const last = d?.lastElementChild?.getBoundingClientRect();
        const sr = scroll.getBoundingClientRect();
        return { lastBottom: last ? Math.round(last.bottom) : null, scrollBottom: Math.round(sr.bottom), reachable: !!last && last.bottom <= sr.bottom + 2 };
      }, sel);
      note(`B-${name}-${vp.n}`, !!m && m.closeVisible && extra.reachable && !m.smallTargets.length, { ...m, ...extra });
      await shot(page, `${vp.n}-${name}.png`);
      await ev(page, (s) => { const d = document.querySelector(s); if (d) d.open = false; }, sel);
    }
  }
  // I. 設定を開き直したときのタブ・折りたたみ状態
  await page.setViewportSize({ width: 740, height: 360 });
  await openSettings(page, 'save');
  await ev(page, () => { const d = document.querySelector('#file-backup-details'); if (d) d.open = true; });
  await ev(page, () => document.getElementById('btn-audio-settings-close')?.click());
  await sleep(300);
  await ev(page, () => document.getElementById('btn-open-settings')?.click());
  await sleep(400);
  const reopen = await ev(page, () => ({
    activeTab: document.querySelector('#settings-tabs .cooking-tab.active')?.dataset.settingsTab,
    fileBackupOpen: document.querySelector('#file-backup-details')?.open,
    shown: document.getElementById('audio-settings-modal')?.classList.contains('show'),
  }));
  note('I-reopen-state', reopen.shown && reopen.activeTab === 'play', reopen);
  await shot(page, '740x360-reopen.png');
  await ctx.close();
}

// ===== C. 控えあり =====
{
  const { ctx, page } = await makePage({ backup: true });
  for (const vp of [{ n: '740x360', w: 740, h: 360 }, { n: '740x300', w: 740, h: 300 }]) {
    await page.setViewportSize({ width: vp.w, height: vp.h });
    await openSettings(page, 'save');
    await ev(page, () => window.refreshConflictBackupEntry?.());
    await sleep(300);
    const m = await ev(page, measureSettings);
    const entry = await ev(page, () => {
      const e = document.getElementById('conflict-backup-entry');
      const issue = document.getElementById('btn-cloud-issue-code')?.getBoundingClientRect();
      return { shown: !!e && e.getClientRects().length > 0, summary: document.getElementById('conflict-backup-summary')?.textContent || '', issueBottom: issue ? Math.round(issue.bottom) : null };
    });
    note(`C-backup-${vp.n}`, entry.shown && !!m && !m.needsScroll && !m.smallTargets.length && m.closeVisible, { ...entry, ...m });
    await shot(page, `${vp.n}-save-backup.png`);
  }
  await ctx.close();
}

// ===== D〜H. ダイアログ群 =====
{
  const { ctx, page } = await makePage({ practiceSeen: false });
  await page.setViewportSize({ width: 740, height: 360 });
  await openSettings(page, 'save');

  // D. 実習: 開く→間違い→全角正解→Enter
  await ev(page, () => document.getElementById('btn-cloud-practice')?.click());
  await sleep(400);
  let d = await ev(page, () => ({ dialog: !!document.getElementById('cloud-practice-dialog'), focused: document.activeElement?.id }));
  note('D-practice-open', d.dialog, d);
  await shot(page, '740x360-practice.png');
  await ev(page, () => { const i = document.getElementById('cloud-practice-input'); i.value = 'XXXX'; document.getElementById('cloud-practice-check')?.click(); });
  await sleep(250);
  d = await ev(page, () => document.getElementById('cloud-practice-result')?.textContent || '');
  note('D-practice-wrong', d.includes('違います'), d);
  await page.keyboard.press('Enter');
  await sleep(250);
  d = await ev(page, () => document.getElementById('cloud-practice-result')?.textContent || '');
  note('D-practice-enter-key', d.includes('できました') || d.includes('違います'), `Enter後の結果表示: ${d.slice(0, 40)}`);
  await ev(page, () => { const i = document.getElementById('cloud-practice-input'); i.value = 'ｒｅｎｓ－ｈｕｕ０－１２３４－５６７８'; document.getElementById('cloud-practice-check')?.click(); });
  await sleep(250);
  d = await ev(page, () => document.getElementById('cloud-practice-result')?.textContent || '');
  note('D-practice-fullwidth', d.includes('できました'), d.slice(0, 60));
  await shot(page, '740x360-practice-done.png');
  // Escapeで設定が裏で閉じないか
  await page.keyboard.press('Escape');
  await sleep(300);
  d = await ev(page, () => ({
    settingsShown: document.getElementById('audio-settings-modal')?.classList.contains('show'),
    dialog: !!document.getElementById('cloud-practice-dialog'),
  }));
  // Escapeは手前の実習ダイアログだけを閉じ、設定は残るのが正しい
  note('D-escape-keeps-settings', d.settingsShown && !d.dialog, d);
  await ev(page, () => document.getElementById('cloud-practice-close')?.click());
  await sleep(300);
  d = await ev(page, () => ({ dialog: !!document.getElementById('cloud-practice-dialog'), seen: localStorage.getItem('kuutabi-transfer-practice-seen') }));
  note('D-practice-close', !d.dialog, d);

  // E. 引き継ぎ入力: 空・短い・モック400・Escape
  await openSettings(page, 'save');
  await ev(page, () => document.getElementById('btn-cloud-redeem')?.click());
  await sleep(400);
  await shot(page, '740x360-redeem.png');
  const redeemState = await ev(page, () => {
    const inputs = [...document.querySelectorAll('.modal-overlay input[type="text"]')].filter(el => el.getClientRects().length);
    return { inputs: inputs.length, focused: document.activeElement?.placeholder || document.activeElement?.id };
  });
  note('E-redeem-open', redeemState.inputs >= 1, redeemState);
  await page.keyboard.press('Escape');
  await sleep(300);
  d = await ev(page, () => ({
    settingsShown: document.getElementById('audio-settings-modal')?.classList.contains('show'),
    overlays: [...document.querySelectorAll('body > .modal-overlay')].filter(el => el.getClientRects().length).length,
  }));
  note('E-escape-keeps-settings', d.settingsShown, d);
  // 空のまま「引き継ぐ」
  await ev(page, () => {
    const btns = [...document.querySelectorAll('body > .modal-overlay button')].filter(el => el.getClientRects().length);
    btns.find(b => b.textContent.trim() === '引き継ぐ')?.click();
  });
  await sleep(300);
  d = await ev(page, () => document.getElementById('toast')?.textContent || '');
  note('E-redeem-empty-toast', d.includes('入力してください'), d);
  // 短いコード
  await ev(page, () => {
    const i = [...document.querySelectorAll('body > .modal-overlay input')].find(el => el.getClientRects().length);
    if (i) i.value = 'ABC123';
    [...document.querySelectorAll('body > .modal-overlay button')].find(b => b.textContent.trim() === '引き継ぐ')?.click();
  });
  await sleep(400);
  d = await ev(page, () => document.getElementById('toast')?.textContent || '');
  note('E-redeem-short-toast', d.includes('16文字'), d);
  // 16文字だがモック400
  await openSettings(page, 'save');
  await ev(page, () => document.getElementById('btn-cloud-redeem')?.click());
  await sleep(400);
  await ev(page, () => {
    const i = [...document.querySelectorAll('body > .modal-overlay input')].find(el => el.getClientRects().length);
    if (i) i.value = 'abcd-efgh-ijkl-mnop';
    [...document.querySelectorAll('body > .modal-overlay button')].find(b => b.textContent.trim() === '引き継ぐ')?.click();
  });
  await sleep(800);
  d = await ev(page, () => document.getElementById('toast')?.textContent || '');
  note('E-redeem-400-toast', d.includes('正しくありません'), d.slice(0, 80));

  // F. コード表示 (モック発行): チェック前は閉じられない/Escape・外側クリックで抜けられない
  await openSettings(page, 'save');
  await ev(page, () => document.getElementById('btn-cloud-issue-code')?.click());
  await sleep(600);
  // 確認ダイアログ「発行する」(練習済みでない場合は実習が先に出る)
  let phase = await ev(page, () => ({
    practice: !!document.getElementById('cloud-practice-dialog'),
    confirm: [...document.querySelectorAll('button')].some(b => b.textContent.trim() === '発行する' && b.getClientRects().length),
  }));
  if (phase.practice) {
    await ev(page, () => document.getElementById('cloud-practice-close')?.click());
    await sleep(600);
  }
  await ev(page, () => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === '発行する' && b.getClientRects().length)?.click());
  await sleep(900);
  d = await ev(page, () => ({
    codeShown: [...document.querySelectorAll('body > .modal-overlay div')].some(el => el.textContent.includes('TEST-CODE')),
    closeDisabled: document.getElementById('cloud-code-close')?.disabled,
  }));
  note('F-code-dialog-gate', d.codeShown && d.closeDisabled === true, d);
  await shot(page, '740x360-code-dialog.png');
  await page.keyboard.press('Escape');
  await sleep(300);
  d = await ev(page, () => ({
    codeShown: [...document.querySelectorAll('body > .modal-overlay div')].some(el => el.textContent.includes('TEST-CODE')),
    settingsShown: document.getElementById('audio-settings-modal')?.classList.contains('show'),
  }));
  note('F-code-escape-no-bypass', d.codeShown && d.settingsShown, d);
  await page.mouse.click(8, 8);
  await sleep(300);
  d = await ev(page, () => [...document.querySelectorAll('body > .modal-overlay div')].some(el => el.textContent.includes('TEST-CODE')));
  note('F-code-outside-click-no-bypass', d === true, `codeShown=${d}`);
  await ev(page, () => {
    const btns = [...document.querySelectorAll('body > .modal-overlay button')].filter(el => el.getClientRects().length);
    btns.find(b => b.textContent.trim() === 'コピーする')?.click();
  });
  await sleep(500);
  d = await ev(page, () => ({
    checked: document.getElementById('cloud-code-saved-check')?.checked,
    closeDisabled: document.getElementById('cloud-code-close')?.disabled,
    toast: document.getElementById('toast')?.textContent || '',
  }));
  note('F-code-copy-checks', d.checked === true && d.closeDisabled === false, d);
  await ev(page, () => document.getElementById('cloud-code-close')?.click());
  await sleep(300);

  // G. 表示名: 二重クリックで重ならないか/空/記号/キーボード縮小
  await openSettings(page, 'save');
  await ev(page, () => { const b = document.getElementById('btn-cloud-display-name'); b?.click(); b?.click(); });
  await sleep(900);
  d = await ev(page, () => [...document.querySelectorAll('body > .modal-overlay:not(#audio-settings-modal)')].filter(el => el.getClientRects().length).length);
  note('G-displayname-double-click', d === 1, `overlays=${d}`);
  await shot(page, '740x360-displayname.png');
  await ev(page, () => {
    const i = [...document.querySelectorAll('body > .modal-overlay input')].find(el => el.getClientRects().length);
    if (i) i.value = '   ';
    [...document.querySelectorAll('body > .modal-overlay button')].find(b => b.textContent.trim() === '保存する')?.click();
  });
  await sleep(300);
  d = await ev(page, () => document.getElementById('toast')?.textContent || '');
  note('G-displayname-empty-toast', d.includes('名前を入れて'), d);
  await ev(page, () => {
    const i = [...document.querySelectorAll('body > .modal-overlay input')].find(el => el.getClientRects().length);
    if (i) i.value = 'abc!';
    [...document.querySelectorAll('body > .modal-overlay button')].find(b => b.textContent.trim() === '保存する')?.click();
  });
  await sleep(700);
  d = await ev(page, () => document.getElementById('toast')?.textContent || '');
  note('G-displayname-symbol-toast', d.includes('使えません'), d);
  // キーボード表示相当: 高さ200/160に縮めて入力欄とボタンが届くか
  for (const h of [200, 160]) {
    await page.setViewportSize({ width: 740, height: h });
    await sleep(400);
    const m = await ev(page, () => {
      const overlay = [...document.querySelectorAll('body > .modal-overlay')].find(el => el.getClientRects().length);
      const box = overlay?.querySelector('.modal-box');
      const input = overlay?.querySelector('input');
      const btns = [...(overlay?.querySelectorAll('button') || [])].filter(el => el.getClientRects().length);
      const br = box?.getBoundingClientRect();
      return {
        boxTop: br ? Math.round(br.top) : null, boxBottom: br ? Math.round(br.bottom) : null,
        viewportH: window.innerHeight,
        boxScrollable: box ? box.scrollHeight > box.clientHeight + 1 : null,
        inputVisible: !!input && input.getBoundingClientRect().bottom <= window.innerHeight + 1 && input.getBoundingClientRect().top >= 0,
        buttons: btns.map(b => ({ label: b.textContent.trim(), bottom: Math.round(b.getBoundingClientRect().bottom) })),
      };
    });
    note(`G-keyboard-shrink-${h}`, !!m && m.boxTop >= 0 && m.boxBottom <= m.viewportH + 1 && m.inputVisible, m);
    await shot(page, `740x${h}-displayname-keyboard.png`);
  }
  await page.setViewportSize({ width: 740, height: 360 });
  await ev(page, () => [...document.querySelectorAll('body > .modal-overlay button')].find(b => b.textContent.trim() === 'やめる')?.click());
  await sleep(300);

  // H. 前の続き: 読み込み中に閉じて開き直す
  await openSettings(page, 'save');
  await ev(page, () => document.getElementById('btn-cloud-generations')?.click());
  await sleep(400);
  d = await ev(page, () => !!document.getElementById('cloud-generations-dialog'));
  note('H-generations-open', d === true, `dialog=${d}`);
  await ev(page, () => document.getElementById('cloud-generations-close')?.click());
  await sleep(200);
  await ev(page, () => document.getElementById('btn-cloud-generations')?.click());
  await sleep(500);
  d = await ev(page, () => ({
    dialog: !!document.getElementById('cloud-generations-dialog'),
    toast: document.getElementById('toast')?.textContent || '',
  }));
  note('H-generations-reopen-during-load', d.dialog === true, d);
  await sleep(2500);
  d = await ev(page, () => ({
    dialog: !!document.getElementById('cloud-generations-dialog'),
    buttons: [...document.querySelectorAll('.cloud-generation-btn')].map(b => ({ label: b.textContent.trim().slice(0, 30), disabled: b.disabled, h: Math.round(b.getBoundingClientRect().height) })),
  }));
  note('H-generations-list', d.dialog && d.buttons.length === 4 && d.buttons[0].disabled === true, d);
  await shot(page, '740x360-generations.png');
  await page.setViewportSize({ width: 740, height: 300 });
  await sleep(400);
  d = await ev(page, () => {
    const overlay = document.getElementById('cloud-generations-dialog')?.closest('.modal-overlay');
    const box = overlay?.querySelector('.modal-box');
    if (!box) return null;
    const close = document.getElementById('cloud-generations-close');
    box.scrollTop = box.scrollHeight;
    return {
      boxBottom: Math.round(box.getBoundingClientRect().bottom), viewportH: window.innerHeight,
      closeBottom: Math.round(close.getBoundingClientRect().bottom),
      closeReachable: close.getBoundingClientRect().bottom <= window.innerHeight + 1,
    };
  });
  note('H-generations-740x300', !!d && d.closeReachable && d.boxBottom <= d.viewportH + 1, d);
  await shot(page, '740x300-generations.png');
  await ctx.close();
}

// ===== J. 追加: 実習をせず閉じた場合/Enter/フォーカス/キーボード縮小 =====
{
  const { ctx, page } = await makePage({ practiceSeen: false });
  await page.setViewportSize({ width: 740, height: 360 });
  await openSettings(page, 'save');
  await ev(page, () => document.getElementById('btn-cloud-practice')?.click());
  await sleep(500);
  await ev(page, () => document.getElementById('cloud-practice-close')?.click());
  await sleep(300);
  let d = await ev(page, () => localStorage.getItem('kuutabi-transfer-practice-seen'));
  note('J-practice-close-without-doing-marks-seen', d !== '1', `seen=${d}`);
  // Enterキー: 引き継ぎ入力
  await openSettings(page, 'save');
  await ev(page, () => document.getElementById('btn-cloud-redeem')?.click());
  await sleep(500);
  await ev(page, () => {
    const i = [...document.querySelectorAll('body > .modal-overlay input')].find(el => el.getClientRects().length);
    if (i) { i.value = 'abcd-efgh-ijkl-mnop'; i.focus(); }
  });
  await page.keyboard.press('Enter');
  await sleep(800);
  d = await ev(page, () => ({
    toast: document.getElementById('toast')?.textContent || '',
    dialogOpen: [...document.querySelectorAll('body > .modal-overlay:not(#audio-settings-modal)')].some(el => el.getClientRects().length),
  }));
  note('J-redeem-enter-submits', d.toast.includes('正しくありません') && !d.dialogOpen, d);
  // キーボード縮小: 実習ダイアログ
  await openSettings(page, 'save');
  await ev(page, () => document.getElementById('btn-cloud-practice')?.click());
  await sleep(500);
  for (const h of [200, 160]) {
    await page.setViewportSize({ width: 740, height: h });
    await sleep(400);
    const m = await ev(page, () => {
      const dlg = document.getElementById('cloud-practice-dialog');
      const box = dlg?.closest('.modal-box');
      const input = document.getElementById('cloud-practice-input');
      const check = document.getElementById('cloud-practice-check');
      if (box) box.scrollTop = box.scrollHeight;
      return {
        boxTop: box ? Math.round(box.getBoundingClientRect().top) : null,
        boxBottom: box ? Math.round(box.getBoundingClientRect().bottom) : null,
        viewportH: window.innerHeight,
        inputBottom: input ? Math.round(input.getBoundingClientRect().bottom) : null,
        checkBottom: check ? Math.round(check.getBoundingClientRect().bottom) : null,
        checkReachable: !!check && check.getBoundingClientRect().bottom <= window.innerHeight + 1,
      };
    });
    note(`J-practice-keyboard-shrink-${h}`, !!m && m.boxTop >= 0 && m.boxBottom <= m.viewportH + 1 && m.checkReachable, m);
    await shot(page, `740x${h}-practice-keyboard.png`);
  }
  await page.setViewportSize({ width: 740, height: 360 });
  await ev(page, () => document.getElementById('cloud-practice-close')?.click());
  await sleep(300);
  // フォーカスがダイアログ外へ抜けるか (Tab連打)
  await openSettings(page, 'save');
  await ev(page, () => document.getElementById('btn-cloud-redeem')?.click());
  await sleep(500);
  const focusTrail = [];
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab');
    await sleep(120);
    focusTrail.push(await ev(page, () => {
      const a = document.activeElement;
      const inDialog = !!a?.closest?.('body > .modal-overlay');
      return `${a?.tagName || '?'}:${(a?.textContent || a?.placeholder || a?.id || '').trim().slice(0, 16)}:${inDialog ? 'in' : 'OUT'}`;
    }));
  }
  note('J-dialog-focus-trap', focusTrail.every(x => x.endsWith(':in')), focusTrail);
  await ctx.close();
}

await writeFile(path.join(OUT, 'report.json'), JSON.stringify({ report, findings }, null, 2));
await browser.close();
server.close();
console.log(findings.length ? `FINDINGS: ${findings.join(', ')}` : 'FINDINGS: none');
