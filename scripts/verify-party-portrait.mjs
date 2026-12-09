#!/usr/bin/env node
/* =========================================================
   横展開チェック(2026/12/09 レベルアップカード統一の続き)
   パーティ画面の大型ポートレート(getPartyPortraitUrl)と
   アイコン(getFighterIconUrl)が、全キャラ同じ見かけの大きさで
   切れずに写るかを実測する。パーティ画面のスクリーンショットも撮る。
   使い方: npm run build && node scripts/verify-party-portrait.mjs
   出力: e2e-report/party-portrait/
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'party-portrait');
let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch { console.error('playwright-core が見つかりません。'); process.exit(2); }
if (!existsSync(path.join(DIST, 'index.html'))) { console.error('dist/ がありません。先に npm run build を実行してください。'); process.exit(2); }

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.bin': 'application/octet-stream', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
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
await mkdir(OUT, { recursive: true });

const results = [];
const check = (id, ok, detail = '') => { results.push({ id, ok, detail }); console.log(`${ok ? '[PASS]' : '[FAIL]'} ${id} ${detail}`); };

const template = JSON.parse(await readFile(path.join(ROOT, '..', 'present-growth-save.json'), 'utf8'));
const mkFighter = (typeName, level, extra = {}) => ({
  typeName, evolved: false, hp: 50, maxHp: 106, atk: 29, level, exp: 4, rarity: 2,
  mp: 20, maxMp: 45, equips: { '頭': null, '服': null, '足': null },
  freshnessElapsedMs: 3600000, freshnessDecayMult: 1, ...extra,
});
const save = structuredClone(template);
save.party = [
  mkFighter('もりのぬし', 11, {}),
  mkFighter('チョコドロップ', 13, {}),
  mkFighter('いちごスライム', 8, {}),
];
save.box = [mkFighter('バースデーケーキ王', 20, { maxHp: 300, atk: 60 })];

const browser = await chromium.launch({
  headless: !process.env.E2E_HEADED,
  executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
  args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
await ctx.addInitScript((saveJson) => {
  try {
    localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({ renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 30 }));
    localStorage.setItem('capture_rpg_save_v1', saveJson);
  } catch (e) { /* noop */ }
}, JSON.stringify(save));
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 200)));
await page.goto(BASE + 'index.html', { waitUntil: 'domcontentloaded', timeout: 120000 });
const waitShown = async (id, ms = 180000) => {
  await page.waitForFunction((elId) => {
    const el = document.getElementById(elId);
    if (!el) return false;
    if (el.offsetParent !== null) return true;
    const c = getComputedStyle(el); const r = el.getBoundingClientRect();
    return c.display !== 'none' && c.visibility !== 'hidden' && r.width > 0 && r.height > 0;
  }, id, { timeout: ms, polling: 500 });
};
try { await waitShown('title-tap-start'); }
catch (e) { await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 }); await waitShown('title-tap-start'); }
{
  const t0 = Date.now();
  for (;;) {
    const box = await page.evaluate(() => {
      const el = document.getElementById('title-tap-start');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    }).catch(() => null);
    if (box) await page.mouse.click(box.x, box.y).catch(() => {});
    await sleep(800);
    const shown = await page.evaluate(() => {
      const el = document.getElementById('btn-title-continue');
      return !!el && el.offsetParent !== null;
    }).catch(() => false);
    if (shown) break;
    if (Date.now() - t0 > 120000) throw new Error('タイトルメニューが開かない');
  }
}
{
  const cb = await page.evaluate(() => {
    const el = document.getElementById('btn-title-continue');
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
  await page.mouse.click(cb.x, cb.y);
}
{
  const t0 = Date.now();
  for (;;) {
    const st = await page.evaluate(() => ({
      fighters: (typeof window.getAllFighters === 'function') ? window.getAllFighters().length : -1,
      portraitFn: typeof window.getPartyPortraitUrl === 'function',
      titleShown: (() => { const el = document.getElementById('btn-title-continue'); return !!el && el.offsetParent !== null; })(),
    })).catch(() => ({ fighters: -2, portraitFn: false, titleShown: false }));
    if (st.fighters > 1 && st.portraitFn) break;
    if (st.titleShown) {
      const cb2 = await page.evaluate(() => {
        const el = document.getElementById('btn-title-continue');
        const r = el.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      }).catch(() => null);
      if (cb2) await page.mouse.click(cb2.x, cb2.y).catch(() => {});
    }
    if (Date.now() - t0 > 300000) throw new Error(`ゲーム開始待ちタイムアウト: ${JSON.stringify(st)}`);
    await sleep(3000);
  }
}
await sleep(2500);
for (let i = 0; i < 10; i++) {
  const closed = await page.evaluate(() => {
    let acted = false;
    const lb = document.getElementById('btn-login-bonus-close'); if (lb && lb.offsetParent !== null) { lb.click(); acted = true; }
    const dn = document.getElementById('btn-daily-notice-ok'); const dnm = document.getElementById('daily-notice-modal');
    if (dn && dnm && dnm.classList.contains('show')) { dn.click(); acted = true; }
    return acted;
  }).catch(() => false);
  if (!closed) break;
  await sleep(600);
}

const names = ['もりのぬし', 'チョコドロップ', 'いちごスライム', 'バースデーケーキ王'];
const measured = await page.evaluate(async (names) => {
  const measure = async (url) => {
    if (!url || !url.startsWith('data:')) return null;
    const im = new Image();
    await new Promise(res => { im.onload = res; im.onerror = res; im.src = url; });
    const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
    const g = c.getContext('2d'); g.drawImage(im, 0, 0);
    const data = g.getImageData(0, 0, c.width, c.height).data;
    let minX = 1e9, minY = 1e9, maxX = -1, maxY = -1;
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
      if (data[(y * c.width + x) * 4 + 3] > 16) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
    }
    if (maxX < 0) return null;
    return { w: c.width, h: c.height, minX, minY, maxX, maxY, cw: maxX - minX + 1, ch: maxY - minY + 1 };
  };
  const all = [...window.getAllFighters(), ...(typeof box !== 'undefined' ? box : [])];
  const out = [];
  for (const n of names) {
    const f = all.find(x => x && (x.name === n || (x.typeRef && x.typeRef.name === n)));
    if (!f) { out.push({ name: n, error: 'not found' }); continue; }
    f._portraitUrl = null; f._iconUrl = null; f._statusPreviewUrl = null;
    const portrait = await measure(window.getPartyPortraitUrl(f));
    const icon = await measure(window.getFighterIconUrl(f));
    out.push({ name: n, portrait, icon });
  }
  return out;
}, names);

for (const kind of ['portrait', 'icon']) {
  const fills = [];
  for (const m of measured) {
    const c = m[kind];
    if (!c) { check(`${kind}: ${m.name} 実測`, false, m.error || 'null'); continue; }
    const clipped = c.minX <= 1 || c.minY <= 1 || c.maxX >= c.w - 2 || c.maxY >= c.h - 2;
    const fill = Math.max(c.cw / c.w, c.ch / c.h);
    fills.push(fill);
    const target = kind === 'portrait' ? 0.88 : 0.9;
    check(`${kind}: ${m.name} 切れていない`, !clipped, `content ${c.cw}x${c.ch} in ${c.w}x${c.h} min(${c.minX},${c.minY}) max(${c.maxX},${c.maxY})`);
    check(`${kind}: ${m.name} 見かけの大きさが基準(${target})`, Math.abs(fill - target) < 0.05, `fill=${fill.toFixed(3)}`);
  }
  if (fills.length === 4) {
    const spread = Math.max(...fills) - Math.min(...fills);
    check(`${kind}: 4体のばらつきが小さい`, spread < 0.06, `fills=${fills.map(f => f.toFixed(3)).join(',')} spread=${spread.toFixed(3)}`);
  }
}

// パーティ画面を開いてスクリーンショット
await page.evaluate(() => { if (typeof window.togglePartyBoxScreen === 'function') window.togglePartyBoxScreen(); });
await sleep(1500);
try {
  await page.screenshot({ path: path.join(OUT, 'party-screen.png'), timeout: 300000 });
  check('パーティ画面のスクリーンショット', true, 'party-screen.png');
} catch (e) {
  check('パーティ画面のスクリーンショット', false, String(e).slice(0, 120));
}

await writeFile(path.join(OUT, 'report.json'), JSON.stringify({ results, measured }, null, 2));
const failed = results.filter(r => !r.ok);
console.log(`\n結果: ${results.length - failed.length} passed / ${failed.length} failed`);
await browser.close();
server.close();
process.exit(failed.length ? 1 : 0);
