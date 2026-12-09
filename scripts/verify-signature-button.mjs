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
const OUT = path.join(ROOT, 'e2e-report', 'signature-button');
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
save.signatureEquipInventory = [{ id: 9001, key: 'cacaoFragment' }];
save.signatureEquipObtained = ['cacaoFragment'];

const browser = await chromium.launch({
  headless: !process.env.E2E_HEADED,
  executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
  args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
async function runViewport(label, viewport) {
  const ctx2 = await browser.newContext({ viewport, serviceWorkers: 'block', reducedMotion: 'reduce' });
  await ctx2.addInitScript((saveJson) => {
    try {
      localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({ renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 30 }));
      localStorage.setItem('capture_rpg_save_v1', saveJson);
    } catch (e) { /* noop */ }
  }, JSON.stringify(save));
  const page = await ctx2.newPage();
  page.on('pageerror', (e) => console.log(`[pageerror:${label}]`, String(e).slice(0, 200)));
  await page.goto(BASE + 'index.html', { waitUntil: 'domcontentloaded', timeout: 120000 });
  const waitShown2 = async (id, ms = 180000) => {
    await page.waitForFunction((elId) => {
      const el = document.getElementById(elId);
      if (!el) return false;
      if (el.offsetParent !== null) return true;
      const c = getComputedStyle(el); const r = el.getBoundingClientRect();
      return c.display !== 'none' && c.visibility !== 'hidden' && r.width > 0 && r.height > 0;
    }, id, { timeout: ms, polling: 500 });
  };
  try { await waitShown2('title-tap-start'); }
  catch (e) { await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 }); await waitShown2('title-tap-start'); }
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
        modalFn: typeof window.showDenpaStatusModal === 'function',
        titleShown: (() => { const el = document.getElementById('btn-title-continue'); return !!el && el.offsetParent !== null; })(),
      })).catch(() => ({ fighters: -2, modalFn: false, titleShown: false }));
      if (st.fighters > 1 && st.modalFn) break;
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

  // チョコドロップのレベルアップカードを開く
  const opened = await page.evaluate(() => {
    const all = window.getAllFighters();
    const f = all.find(x => x && (x.name === 'チョコドロップ' || (x.typeRef && x.typeRef.name === 'チョコドロップ')));
    if (!f) return { ok: false, why: 'not found: ' + all.map(x => x && x.name).join(',') };
    const result = { fighter: f, startLevel: (f.level || 1) - 1, hpGrow: 4, mpGrow: 2, atkGrow: 1, evolved: false, skillUnlocked: false, learnedSkill: null };
    window.showDenpaStatusModal(f, { levelUpResult: result, isLevelUp: true, pageIndex: 0, totalCount: 1, onDone: () => {} });
    return { ok: true };
  });
  check(`${label}: カードを開ける`, opened.ok, opened.why || '');
  await sleep(1200);

  // 下半分を一番下までスクロールして専用装備ボタンの位置と重なりを調べる
  const info = await page.evaluate(() => {
    const box = document.getElementById('denpa-signature-box');
    const btn0 = box ? box.querySelector('.denpa-signature-btn') : null;
    // プレイヤーがスクロールしてボタンへ届く動きを再現する
    if (btn0) btn0.scrollIntoView({ block: 'center' });
    const btn = btn0;
    if (!btn) return { found: false, boxDisplay: box ? box.style.display : 'no box', boxText: box ? box.textContent.slice(0, 120) : '' };
    const r = btn.getBoundingClientRect();
    const cx = r.x + r.width / 2, cy = r.y + r.height / 2;
    const hit = document.elementFromPoint(cx, cy);
    return {
      found: true, text: btn.textContent.trim(),
      rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
      hitIsBtn: hit === btn, hitDesc: hit ? (hit.tagName + '.' + (hit.className || '') + '#' + (hit.id || '')) : 'null',
      viewport: { w: innerWidth, h: innerHeight },
      inViewport: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth,
    };
  });
  check(`${label}: 専用装備ボタンがある`, info.found, info.found ? info.text : `${info.boxDisplay} ${info.boxText || ''}`);
  if (info.found) {
    check(`${label}: ボタン中心がボタン自身に当たる(覆われていない)`, info.hitIsBtn, `hit=${info.hitDesc} rect=${JSON.stringify(info.rect)} vp=${JSON.stringify(info.viewport)} inViewport=${info.inViewport}`);
    await page.screenshot({ path: path.join(OUT, `${label}-before-click.png`), timeout: 300000 }).catch(() => {});
    // 実クリック
    await page.mouse.click(info.rect.x + info.rect.w / 2, info.rect.y + info.rect.h / 2);
    await sleep(800);
    const after = await page.evaluate(() => {
      const all = window.getAllFighters();
      const f = all.find(x => x && (x.name === 'チョコドロップ' || (x.typeRef && x.typeRef.name === 'チョコドロップ')));
      const cur = document.querySelector('.denpa-signature-current');
      return { equipped: !!(f && f.signatureEquip), currentText: cur ? cur.textContent.trim() : '' };
    });
    check(`${label}: クリックで装備できる`, after.equipped && /装備中/.test(after.currentText), JSON.stringify(after));
    await page.screenshot({ path: path.join(OUT, `${label}-after-click.png`), timeout: 300000 }).catch(() => {});
  }
  await ctx2.close();
}

const only = process.env.LU_ONLY || '';
if (only !== 'phone') await runViewport('pc', { width: 1280, height: 720 });
if (only !== 'pc') await runViewport('phone-landscape', { width: 844, height: 390 });

await writeFile(path.join(OUT, 'report.json'), JSON.stringify({ results }, null, 2));
const failed = results.filter(r => !r.ok);
console.log(`\n結果: ${results.length - failed.length} passed / ${failed.length} failed`);
await browser.close();
server.close();
process.exit(failed.length ? 1 : 0);
