#!/usr/bin/env node
/* レベルアップ画面のぼうぎょ表示確認 (2026/12/17)
   使い方: npm run build && node scripts/e2e-levelup-defense-display.mjs
   出力: e2e-report/levelup-defense-display/ に PC 1280x720 と
         スマホ横持ち 740x360 (Pixel 8a横持ち相当) のスクリーンショット */
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'levelup-defense-display');
const { chromium } = await import('playwright-core');
if (!existsSync(path.join(DIST, 'index.html'))) { console.error('dist/ がありません。先に npm run build'); process.exit(2); }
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
const check = (id, ok, detail = '') => { results.push({ id, ok: !!ok, detail: String(detail) }); console.log(`${ok ? '[PASS]' : '[FAIL]'} ${id} ${detail}`); };

const template = JSON.parse(await readFile(path.join(ROOT, '..', 'present-growth-save.json'), 'utf8'));
const save = structuredClone(template);
save.party = [{ typeName: '毒きのこ', evolved: false, hp: 106, maxHp: 106, atk: 29, level: 11, exp: 4, rarity: 2, mp: 20, maxMp: 45, equips: { '頭': null, '服': null, '足': null }, freshnessElapsedMs: 3600000, freshnessDecayMult: 1 }];
save.box = [];

const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
const browser = await chromium.launch({ executablePath: existsSync(CHROME) ? CHROME : undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });

for (const view of [{ name: 'pc', width: 1280, height: 720 }, { name: 'phone', width: 740, height: 360 }].filter(v => !process.env.E2E_ONLY || v.name === process.env.E2E_ONLY)) {
  const ctx = await browser.newContext({ viewport: view, serviceWorkers: 'block', reducedMotion: 'reduce' });
  await ctx.addInitScript((saveJson) => {
    try {
      localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({ renderScale: '0.5', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 30 }));
      localStorage.setItem('capture_rpg_save_v1', saveJson);
      if (navigator.serviceWorker) navigator.serviceWorker.register = () => Promise.reject(new Error('stub'));
    } catch (e) { /* noop */ }
  }, JSON.stringify(save));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log(`[pageerror:${view.name}]`, String(e).slice(0, 200)));
  await page.route('**/*.mp3', (r) => r.abort());
  await page.goto(BASE + 'index.html', { waitUntil: 'domcontentloaded', timeout: 240000, animations: 'disabled' });
  const clickCenter = async (id) => {
    const box = await page.evaluate((elId) => { const el = document.getElementById(elId); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, id).catch(() => null);
    if (box) await page.mouse.click(box.x, box.y).catch(() => {});
  };
  // タイトル→つづきから→島
  {
    const t0 = Date.now();
    for (;;) {
      const st = await page.evaluate(() => ({
        fighters: (typeof window.getAllFighters === 'function') ? window.getAllFighters().length : -1,
        modalFn: typeof window.showDenpaStatusModal === 'function',
        cont: (() => { const el = document.getElementById('btn-title-continue'); return !!el && el.offsetParent !== null; })(),
        tap: (() => { const el = document.getElementById('title-tap-start'); return !!el && el.offsetParent !== null; })(),
      })).catch(() => ({ fighters: -2, modalFn: false, cont: false, tap: false }));
      if (st.fighters > 1 && st.modalFn) break;
      if (st.cont) await clickCenter('btn-title-continue');
      else if (st.tap) await clickCenter('title-tap-start');
      if (Date.now() - t0 > 300000) throw new Error(`${view.name} ゲーム開始待ちタイムアウト ${JSON.stringify(st)}`);
      await sleep(1500);
    }
  }
  await sleep(2000);
  for (let i = 0; i < 10; i++) {
    const acted = await page.evaluate(() => {
      let a = false;
      const lb = document.getElementById('btn-login-bonus-close'); if (lb && lb.offsetParent !== null) { lb.click(); a = true; }
      const dn = document.getElementById('btn-daily-notice-ok'); const dnm = document.getElementById('daily-notice-modal');
      if (dn && dnm && dnm.classList.contains('show')) { dn.click(); a = true; }
      return a;
    }).catch(() => false);
    if (!acted) break;
    await sleep(500);
  }
  const openCard = (isLevelUp) => page.evaluate((lv) => {
    const all = window.getAllFighters();
    const f = all.find(x => x && (x.name === '毒きのこ' || (x.typeRef && x.typeRef.name === '毒きのこ'))) || all[1] || all[0];
    if (!f) return { ok: false };
    const result = { fighter: f, startLevel: (f.level || 1) - 1, hpGrow: 4, mpGrow: 2, atkGrow: 1, evolved: false, skillUnlocked: false, learnedSkill: null };
    window.showDenpaStatusModal(f, lv
      ? { levelUpResult: result, isLevelUp: true, pageIndex: 0, totalCount: 1, onDone: () => {} }
      : { isLevelUp: false, onDone: () => {} });
    return { ok: true, maxHp: f.maxHp, atk: f.atk, expected: window.getDefenseStat(f) };
  }, isLevelUp);
  const measure = () => page.evaluate(() => {
    const txt = (id) => (document.getElementById(id)?.textContent || '').trim();
    const rows = [...document.querySelectorAll('.denpa-stat-row')].map(r => r.textContent.replace(/\s+/g, ' ').trim());
    const defRow = [...document.querySelectorAll('.denpa-stat-row')].find(r => r.textContent.includes('ぼうぎょ'));
    const box = document.querySelector('.denpa-status-box')?.getBoundingClientRect();
    return {
      def: txt('denpa-val-def'), before: txt('denpa-before-def'), gain: txt('denpa-gain-def'), note: txt('denpa-def-note'),
      rows, defRowOverflow: defRow ? defRow.scrollWidth > defRow.clientWidth + 1 : true,
      boxInView: !!box && box.left >= -1 && box.top >= -1 && box.right <= innerWidth + 1 && box.bottom <= innerHeight + 1,
    };
  });

  let opened = await openCard(true);
  await sleep(1200);
  let m = await measure();
  check(`${view.name} レベルアップ: ぼうぎょが数値ステータス`, opened.ok && m.def === String(opened.expected), JSON.stringify({ opened, m }));
  check(`${view.name} レベルアップ: 変化前→変化後と上昇値`, /→/.test(m.before) && /^\+\d+$/.test(m.gain), JSON.stringify(m));
  check(`${view.name} レベルアップ: 割合の注記は出さない`, m.note === '', m.note);
  check(`${view.name} レベルアップ: 行のはみ出しなし・カード収まり`, !m.defRowOverflow && m.boxInView, JSON.stringify(m));
  await page.screenshot({ path: path.join(OUT, `${view.name}-levelup-defense.png`), timeout: 240000, animations: 'disabled' });

  await page.evaluate(() => { document.getElementById('denpa-status-modal').style.display = 'none'; });
  opened = await openCard(false);
  await sleep(1000);
  m = await measure();
  check(`${view.name} ステータス: ぼうぎょ数値＋短い割合注記`, m.def === String(opened.expected) && m.note === '（うけるダメージ100%）', JSON.stringify(m));
  check(`${view.name} ステータス: 行のはみ出しなし・カード収まり`, !m.defRowOverflow && m.boxInView, JSON.stringify(m));
  await page.screenshot({ path: path.join(OUT, `${view.name}-status-defense.png`), timeout: 240000, animations: 'disabled' });
  await ctx.close();
}
await browser.close();
server.close();
await writeFile(path.join(OUT, 'report.json'), JSON.stringify(results, null, 2));
const failed = results.filter(r => !r.ok).length;
console.log(`結果: ${results.length - failed} passed / ${failed} failed`);
process.exit(failed ? 1 : 0);
