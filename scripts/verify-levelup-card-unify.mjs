#!/usr/bin/env node
/* =========================================================
   レベルアップカード統一(2026/12/09)の実画面チェック
   使い方: npm run build && node scripts/verify-levelup-card-unify.mjs
   内容: もりのぬし・チョコドロップ・いちごスライム・バースデーケーキ王の
     レベルアップカードを開き、
     1) プレビュー画像の中でキャラが切れず、全キャラ同じ見かけの大きさか
        (不透明ピクセルの範囲を実測)
     2) カード外枠・プレゼント欄の位置がキャラによらずそろっているか
     3) プレゼント説明がアイテムごとの行になっているか
   を PC広画面(1280x720) と スマホ横持ち(844x390) で確認する。
   出力: e2e-report/levelup-card-unify/ にスクリーンショットと report.json
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'levelup-card-unify');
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

// 検証用セーブ: 既存の育成検証セーブを土台に、対象4体を入れる
const template = JSON.parse(await readFile(path.join(ROOT, '..', 'present-growth-save.json'), 'utf8'));
const mkFighter = (typeName, level, extra = {}) => ({
  typeName, evolved: false, hp: 50, maxHp: 106, atk: 29, level, exp: 4, rarity: 2,
  mp: 20, maxMp: 45, equips: { '頭': null, '服': null, '足': null },
  freshnessElapsedMs: 3600000, freshnessDecayMult: 1, ...extra,
});
const save = structuredClone(template);
save.party = [
  mkFighter('もりのぬし', 11, { presentBonusHp: 0 }),
  mkFighter('チョコドロップ', 13, { presentBonusHp: 4, presentBonusAtk: 2 }),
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
  const ctx = await browser.newContext({ viewport, serviceWorkers: 'block', reducedMotion: 'reduce' });
  await ctx.addInitScript((saveJson) => {
    try {
      localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({ renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 30 }));
      localStorage.setItem('capture_rpg_save_v1', saveJson);
    } catch (e) { /* noop */ }
  }, JSON.stringify(save));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log(`[pageerror:${label}]`, String(e).slice(0, 200)));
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
  try {
    await waitShown('title-tap-start');
  } catch (e) {
    // 負荷で初回読み込みが間に合わないことがあるため、一度だけ読み直す
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 });
    await waitShown('title-tap-start');
  }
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
  // 島(またはどこか)へ入るまで待つ(負荷で遅いことがあるため状態を見ながら待つ)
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
  // ログインボーナス・お知らせを閉じる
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
  const measured = [];
  for (const name of names) {
    const opened = await page.evaluate((n) => {
      const all = [...window.getAllFighters(), ...(typeof box !== 'undefined' ? box : [])];
      const f = all.find(x => x && (x.name === n || (x.typeRef && x.typeRef.name === n)));
      if (!f) return { ok: false, why: 'fighter not found: ' + all.map(x => x && x.name).join(',') };
      const result = { fighter: f, startLevel: (f.level || 1) - 1, hpGrow: 4, mpGrow: 2, atkGrow: 1, evolved: false, skillUnlocked: false, learnedSkill: null };
      window.showDenpaStatusModal(f, { levelUpResult: result, isLevelUp: true, pageIndex: 0, totalCount: 1, onDone: () => {} });
      return { ok: true };
    }, name);
    check(`${label}: ${name} のカードを開ける`, opened.ok, opened.why || '');
    if (!opened.ok) continue;
    await sleep(900);
    // 浮遊アニメーションで枠位置が数px揺れるため、計測前に止めてレイアウト位置を測る
    await page.evaluate(() => { const img = document.getElementById('denpa-char-art'); if (img) img.style.animation = 'none'; });
    await sleep(150);
    const m = await page.evaluate(async () => {
      const rect = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; };
      const img = document.getElementById('denpa-char-art');
      // プレビュー画像の不透明ピクセル範囲を実測する
      let content = null;
      if (img && img.src && img.src.startsWith('data:')) {
        const im = new Image();
        await new Promise(res => { im.onload = res; im.onerror = res; im.src = img.src; });
        const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
        const g = c.getContext('2d'); g.drawImage(im, 0, 0);
        const data = g.getImageData(0, 0, c.width, c.height).data;
        let minX = 1e9, minY = 1e9, maxX = -1, maxY = -1;
        for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
          if (data[(y * c.width + x) * 4 + 3] > 16) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
        }
        if (maxX >= 0) content = { w: c.width, h: c.height, minX, minY, maxX, maxY, cw: maxX - minX + 1, ch: maxY - minY + 1 };
      }
      const rows = [...document.querySelectorAll('.denpa-present-growth-row')].map(r => r.textContent.replace(/\s+/g, ' ').trim());
      return {
        card: rect(document.querySelector('.denpa-status-box')),
        left: rect(document.querySelector('.denpa-status-left')),
        art: rect(img),
        present: rect(document.getElementById('denpa-status-present-box')),
        signatureVisible: (() => { const b = document.getElementById('denpa-signature-box'); return !!b && b.style.display !== 'none'; })(),
        content, rows,
        headline: (document.getElementById('denpa-status-headline') || {}).textContent,
      };
    });
    measured.push({ name, ...m });
    await page.screenshot({ path: path.join(OUT, `${label}-${name}.png`), timeout: 120000 });
    // 閉じる
    await page.evaluate(() => { const b = document.getElementById('btn-denpa-status-next'); if (b) b.click(); });
    await sleep(500);
  }

  // 判定
  const fills = measured.filter(m => m.content).map(m => Math.max(m.content.cw / m.content.w, m.content.ch / m.content.h));
  for (const m of measured) {
    if (!m.content) { check(`${label}: ${m.name} プレビュー実測`, false, 'content null'); continue; }
    const c = m.content;
    const clipped = c.minX <= 1 || c.minY <= 1 || c.maxX >= c.w - 2 || c.maxY >= c.h - 2;
    check(`${label}: ${m.name} プレビューが切れていない`, !clipped, `content ${c.cw}x${c.ch} in ${c.w}x${c.h} min(${c.minX},${c.minY}) max(${c.maxX},${c.maxY})`);
    check(`${label}: ${m.name} プレビューの見かけの大きさが基準(0.90)`, Math.abs(Math.max(c.cw / c.w, c.ch / c.h) - 0.9) < 0.05, `fill=${(Math.max(c.cw / c.w, c.ch / c.h)).toFixed(3)}`);
    check(`${label}: ${m.name} プレゼント説明が3行`, m.rows.length === 3, m.rows.join(' | '));
  }
  if (fills.length === 4) {
    const spread = Math.max(...fills) - Math.min(...fills);
    check(`${label}: 4体の見かけの大きさのばらつきが小さい`, spread < 0.06, `fills=${fills.map(f => f.toFixed(3)).join(',')}`);
  }
  const cardHs = measured.map(m => m.card && m.card.h);
  check(`${label}: カードの高さが全キャラ同じ`, cardHs.every(h => h === cardHs[0]), `heights=${cardHs.join(',')}`);
  const presentYs = measured.map(m => m.present && m.present.y);
  check(`${label}: プレゼント欄の位置が全キャラ同じ`, presentYs.every(y => Math.abs(y - presentYs[0]) <= 2), `y=${presentYs.join(',')}`);
  const artRects = measured.map(m => m.art && `${m.art.w}x${m.art.h}@${m.art.x},${m.art.y}`);
  check(`${label}: プレビュー枠の大きさと位置が全キャラ同じ`, artRects.every(r => r === artRects[0]), artRects.join(' / '));
  await ctx.close();
  return measured;
}

const only = process.env.LU_ONLY || '';
const pc = only === 'phone' ? null : await runViewport('pc', { width: 1280, height: 720 });
const phone = only === 'pc' ? null : await runViewport('phone-landscape', { width: 844, height: 390 });

await writeFile(path.join(OUT, `report${only ? '-' + only : ''}.json`), JSON.stringify({ results, pc, phone }, null, 2));
const failed = results.filter(r => !r.ok);
console.log(`\n結果: ${results.length - failed.length} passed / ${failed.length} failed`);
await browser.close();
server.close();
process.exit(failed.length ? 1 : 0);
