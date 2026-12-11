#!/usr/bin/env node
/* ステージクリア結果の獲得一覧 検証 (2026/12/11 ユーザー要望)
   before: 旧表示 (ボスの宝箱の中身だけ) を再現して撮る
   after : 獲得台帳で入場中の獲得全部を集計し、同じモーダルで撮る
   使い方: node scripts/e2e-stage-clear-loot.mjs before|after */
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const phase = process.argv[2] || 'after';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'stage-clear-loot', phase);
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8995;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;

const rawSave = JSON.parse(fs.readFileSync(path.join(root, '..', 'playthrough-run', 'save-ending.json'), 'utf8'));
const inner = typeof rawSave.capture_rpg_save_v1 === 'string' ? JSON.parse(rawSave.capture_rpg_save_v1) : rawSave.capture_rpg_save_v1;
inner.stamina = 3;
inner.lastStaminaTick = Date.now();
const SAVE = JSON.stringify(inner);

const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/index.html`;
const LOG_FILE = path.join(OUT, 'check-progress.log');
fs.writeFileSync(LOG_FILE, '');

async function shot(page, file) {
  try {
    await page.evaluate(() => { document.querySelectorAll('canvas').forEach((c) => { c.style.visibility = 'hidden'; }); });
    await sleep(300);
    const cdp = await page.context().newCDPSession(page);
    let buf = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      const r = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      buf = Buffer.from(r.data, 'base64');
      if (buf.length > 8000) break;
      logLine('shot too small, retry: ' + buf.length);
      await sleep(1200);
    }
    fs.writeFileSync(file, buf);
    logLine('shot ok: ' + path.basename(file));
    await page.evaluate(() => { document.querySelectorAll('canvas').forEach((c) => { c.style.visibility = ''; }); });
    return true;
  } catch (e) { logLine('shot fail: ' + String(e).slice(0, 200)); return false; }
}

function logLine(s) { console.log(s); try { fs.appendFileSync(LOG_FILE, s + '\n'); } catch (e) {} }

let browser = null;
let failures = 0;
function check(name, cond, detail = '') {
  logLine(`${cond ? 'PASS' : 'FAIL'}: ${name}${detail ? ' — ' + detail : ''}`);
  if (!cond) failures++;
}

try {
  for (;;) {
    const ok = await new Promise((resolve) => {
      const req = http.get(BASE, (res) => { res.resume(); resolve(res.statusCode === 200); });
      req.on('error', () => resolve(false));
      req.setTimeout(3000, () => { req.destroy(); resolve(false); });
    });
    if (ok) break;
    await sleep(500);
  }
  browser = await chromium.launch({
    executablePath: CHROME,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'],
  });

  const cases = [
    { name: 'pc', viewport: { width: 1280, height: 720 } },
    { name: 'phone-landscape', viewport: { width: 844, height: 390 } },
  ];
  const results = [];
  for (const c of cases) {
    if (!browser || !browser.isConnected()) {
      browser = await chromium.launch({ executablePath: CHROME, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage', '--renderer-process-limit=1'] });
      logLine('browser relaunched');
    }
    const ctx = await browser.newContext({ viewport: c.viewport });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => logLine(`[${c.name} pageerror] ` + String(e).slice(0, 240)));
    await page.route('https://fonts.googleapis.com/**', (r) => r.abort()).catch(() => {});
    await page.route('https://fonts.gstatic.com/**', (r) => r.abort()).catch(() => {});
    await page.addInitScript((save) => {
      try {
        localStorage.setItem('capture_rpg_save_v1', save);
        localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({ renderScale: '0.5', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 0 }));
      } catch (e) { /* noop */ }
      try {
        Object.defineProperty(navigator, 'serviceWorker', {
          value: { register: () => Promise.resolve({ update: () => Promise.resolve(), addEventListener: () => {} }), addEventListener: () => {}, controller: null },
        });
      } catch (e) { /* noop */ }
    }, SAVE);
    await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 });
    await page.waitForFunction(() => typeof window.isGameFullyLoaded === 'function' && window.isGameFullyLoaded(), null, { timeout: 900000, polling: 500 });
    await page.waitForFunction(() => { const b = document.getElementById('btn-title-continue'); return b && !b.disabled; }, null, { timeout: 300000, polling: 500 });
    await page.evaluate(() => document.getElementById('btn-title-continue')?.click());
    await sleep(3500);
    await sleep(900);
    await page.evaluate(() => {
      try { if (typeof dialogueQueue !== 'undefined') dialogueQueue.length = 0; } catch (e) {}
      try { if (typeof dialogueOnComplete !== 'undefined') dialogueOnComplete = null; } catch (e) {}
      document.querySelectorAll('.modal-overlay, .game-modal').forEach((el) => { if (el instanceof HTMLElement) el.style.display = 'none'; });
    });
    await sleep(800);

    const info = await page.evaluate((ph) => {
      const out = { phase: ph, labels: [], heading: '', scrollable: false, closeVisible: false, modalVisible: false };
      if (ph === 'before') {
        // 旧表示の再現: finishClear の保留データにボス宝箱の中身だけが入る
        window.showStageClearResultModal(
          [{ icon: '証', iconHtml: '<span class="icon-proof"></span>', label: 'いちごの証' }],
          'ステージ1', undefined, 'とじる');
      } else {
        window.beginStageRunLedger({ kind: 'main', stageNo: 1 });
        // 戦闘・初回クリア相当 (フック自体は単体テストで固定)
        window.coins = (window.coins || 0) + 150;
        window.recordStageRunCoins(150);
        window.recordStageRunExp(200);
        window.recordStageRunDiamonds(1);
        window.recordStageRunProofs(1);
        // 実際の付与関数を通す分
        if (typeof window.addCompostBerries === 'function') window.addCompostBerries(3);
        if (typeof window.grantFieldHarvest === 'function') window.grantFieldHarvest('nuts', 2);
        if (typeof window.addFishingBait === 'function') window.addFishingBait(2);
        if (typeof window.grantPinnedFreshFish === 'function') window.grantPinnedFreshFish('アジ');
        // 宝箱のどうぐ相当 + スクロール確認用の追加行
        window.recordStageRunItem('consumable:potion', 'きずぐすり', 2, '🧪');
        for (let i = 1; i <= 10; i++) window.recordStageRunItem(`test:${i}`, `テストどうぐ${i}`, 1, '🎒');
        // 装備 (実状態の差分で出る)
        if (typeof window.createEquipItem === 'function' && Array.isArray(window.playerEquipInventory)) {
          const eq = window.createEquipItem(4);
          if (eq) window.playerEquipInventory.push(eq);
        }
        // 家具・船パーツ・お宝地図 (実状態の差分で出る)
        if (typeof window.grantDecorationItem === 'function' && Array.isArray(window.DECORATION_ITEM_DEFS)) {
          window.grantDecorationItem(window.DECORATION_ITEM_DEFS[0].key, 1);
        }
        if (typeof window.grantShipPart === 'function' && Array.isArray(window.SHIP_PART_DEFS)) {
          const unowned = window.SHIP_PART_DEFS.find((d) => typeof window.ownsShipPart === 'function' && !window.ownsShipPart(d.key));
          if (unowned) window.grantShipPart(unowned.key);
        }
        if (typeof window.grantTreasureMap === 'function') window.grantTreasureMap('t3a', { silent: true });
        // レベルアップ (実コードの gainExp)
        const fighters = (typeof window.getAllFighters === 'function') ? window.getAllFighters() : [];
        const target = fighters.find((f) => f && !f.isTrainer) || fighters[0];
        if (target && typeof window.gainExp === 'function') { target.hp = target.maxHp; window.gainExp(target, 5000); }
        // 捕獲の合流相当 (ボックスへ入る)
        if (Array.isArray(window.box) && target) {
          const joined = JSON.parse(JSON.stringify({ name: 'テストなかま', level: 5, rarity: 2 }));
          joined.equips = { '頭': null, '服': null, '足': null };
          window.box.push(joined);
        }
        const loot = window.finishStageRunLedger();
        window.showStageClearResultModal(loot, 'ステージ1', undefined, 'とじる');
      }
      const modal = document.getElementById('stage-clear-modal');
      const list = document.getElementById('stage-clear-loot-list');
      const heading = document.getElementById('stage-clear-loot-heading');
      const btn = document.getElementById('btn-stage-clear-close');
      out.modalVisible = !!modal && getComputedStyle(modal).display !== 'none';
      out.heading = heading ? heading.textContent : '';
      out.labels = list ? Array.from(list.querySelectorAll('.stage-clear-loot-row')).map((el) => el.textContent.trim()) : [];
      out.scrollable = !!list && list.scrollHeight > list.clientHeight + 1;
      if (btn) {
        const r = btn.getBoundingClientRect();
        out.closeVisible = r.top >= 0 && r.bottom <= innerHeight + 1 && r.left >= 0 && r.right <= innerWidth + 1;
        out.closeRect = { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
      }
      out.viewport = { width: innerWidth, height: innerHeight };
      return out;
    }, phase);
    logLine(`[${c.name}] ` + JSON.stringify(info));
    results.push({ case: c.name, info });

    if (phase === 'before') {
      check(`${c.name}: 旧表示はボス宝箱の中身だけ`, info.labels.length === 1 && info.labels[0].includes('いちごの証'));
    } else {
      const text = info.labels.join(' / ');
      check(`${c.name}: モーダルが出る`, info.modalVisible);
      check(`${c.name}: 見出しに件数が出る`, info.heading.includes('この入場で手に入れたもの'), info.heading);
      check(`${c.name}: コインが出る`, text.includes('コイン +150'));
      check(`${c.name}: 経験値が出る`, text.includes('けいけんち +200'));
      check(`${c.name}: ダイヤ・証が出る`, text.includes('ダイヤ +1') && text.includes('証 +1'));
      check(`${c.name}: どうぐ・実り・魚・えさが出る`, text.includes('きずぐすり') && text.includes('野いちご') && text.includes('木の実') && text.includes('アジ') && text.includes('魚のえさ'));
      check(`${c.name}: 装備・家具が出る`, text.includes('★') && text.includes('家具：'));
      check(`${c.name}: 仲間が出る`, text.includes('なかま：テストなかま'));
      check(`${c.name}: レベルアップが出る`, /Lv\.\d+ → Lv\.\d+/.test(text));
      check(`${c.name}: 一覧がスクロールする`, info.scrollable);
      check(`${c.name}: とじるボタンが画面内にある`, info.closeVisible, JSON.stringify(info.closeRect || {}));
    }

    await sleep(900);
    await page.evaluate(() => {
      try { if (typeof dialogueQueue !== 'undefined') dialogueQueue.length = 0; } catch (e) {}
      ['dialogue-box','takeo-tutorial-cursor','takeo-tutorial-ring','takeo-tutorial-lock','island-guide-hint','stage-guide-hint','island-hint','toast','stat-change-overlay'].forEach((id) => { const el = document.getElementById(id); if (el) el.style.display = 'none'; });
      try { window.dialogueOpen = false; } catch (e) {}
    });
    await shot(page, path.join(OUT, `${c.name}-full.png`));
    fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2));
    await ctx.close();
  }

  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ phase, failures, results }, null, 2));
  logLine(`done phase=${phase} failures=${failures}`);
} catch (e) {
  logLine('[fatal] ' + String(e && e.stack || e).slice(0, 2000));
  failures++;
} finally {
  try { if (browser) await browser.close(); } catch (e) {}
  try { server.kill(); } catch (e) {}
}
process.exit(failures ? 1 : 0);
