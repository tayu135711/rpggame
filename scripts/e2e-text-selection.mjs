#!/usr/bin/env node
/* ゲーム画面の文字選択無効化の確認 (2026/12/11 実機指摘)
   - 戦闘・メニュー・ステージ選択でドラッグ/長押し相当でも文字が選択されない
   - 名前・部屋コードなどの入力欄だけは選択・編集できる
   使い方: npm run build のあと node scripts/e2e-text-selection.mjs */
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'text-selection');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8994;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
const rawSave = JSON.parse(fs.readFileSync(path.join(root, '..', 'playthrough-run', 'save-ending.json'), 'utf8'));
const inner = typeof rawSave.capture_rpg_save_v1 === 'string' ? JSON.parse(rawSave.capture_rpg_save_v1) : rawSave.capture_rpg_save_v1;
inner.stamina = 3;
inner.lastStaminaTick = Date.now();
const SAVE = JSON.stringify(inner);
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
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
      await sleep(1200);
    }
    fs.writeFileSync(file, buf);
    await page.evaluate(() => { document.querySelectorAll('canvas').forEach((c) => { c.style.visibility = ''; }); });
    return true;
  } catch (e) { console.log('[shot fail] ' + String(e).slice(0, 200)); return false; }
}

const BASE = `http://127.0.0.1:${PORT}/index.html`;
const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + detail : ''}`);
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2));
}

let browser = null;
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
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('[pageerror] ' + String(e).slice(0, 240)));
  await page.route('https://fonts.googleapis.com/**', (r) => r.abort()).catch(() => {});
  await page.route('https://fonts.gstatic.com/**', (r) => r.abort()).catch(() => {});
  await page.addInitScript((save) => {
    try {
      localStorage.setItem('capture_rpg_save_v1', save);
      localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({ renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 0 }));
    } catch (e) {}
    try {
      Object.defineProperty(navigator, 'serviceWorker', { value: { register: () => Promise.resolve({ update: () => Promise.resolve(), addEventListener: () => {} }), addEventListener: () => {}, controller: null } });
    } catch (e) {}
  }, SAVE);
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForFunction(() => typeof window.isGameFullyLoaded === 'function' && window.isGameFullyLoaded(), null, { timeout: 900000, polling: 500 });
  await page.waitForFunction(() => { const b = document.getElementById('btn-title-continue'); return b && !b.disabled; }, null, { timeout: 300000, polling: 500 });
  await page.evaluate(() => document.getElementById('btn-title-continue')?.click());
  await sleep(3000);
  for (let i = 0; i < 40; i++) {
    const open = await page.evaluate(() => !!window.dialogueOpen).catch(() => false);
    if (!open) break;
    await page.evaluate(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {});
    await sleep(250);
  }

  const selectionProbe = (selector) => page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return { exists: false };
    const cs = getComputedStyle(el);
    const fire = (type) => {
      const ev = new Event(type, { bubbles: true, cancelable: true });
      el.dispatchEvent(ev);
      return ev.defaultPrevented;
    };
    return {
      exists: true,
      text: (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80),
      userSelect: cs.userSelect,
      webkitUserSelect: cs.webkitUserSelect,
      touchCallout: cs.getPropertyValue('-webkit-touch-callout'),
      selectstartPrevented: fire('selectstart'),
      dragstartPrevented: fire('dragstart'),
      contextmenuPrevented: fire('contextmenu'),
      rect: (() => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; })(),
    };
  }, selector);

  const dragAcross = async (selector) => {
    const box = await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x1: Math.max(1, r.left + 2), y1: Math.max(1, r.top + r.height / 2), x2: Math.min(innerWidth - 2, r.right - 2), y2: Math.min(innerHeight - 2, r.top + r.height / 2) };
    }, selector);
    if (!box) return null;
    await page.evaluate(() => { const s = window.getSelection(); if (s) s.removeAllRanges(); });
    await page.mouse.move(box.x1, box.y1);
    await page.mouse.down();
    await page.mouse.move(box.x2, box.y2, { steps: 12 });
    await page.mouse.up();
    await sleep(150);
    return page.evaluate(() => {
      const s = window.getSelection();
      return s ? { text: s.toString(), rangeCount: s.rangeCount } : { text: '', rangeCount: 0 };
    });
  };

  const bodyProbe = await selectionProbe('body');
  check('bodyは文字選択なし・長押しメニューなし', bodyProbe.exists && bodyProbe.userSelect === 'none' && (bodyProbe.touchCallout === 'none' || bodyProbe.touchCallout === '') && bodyProbe.selectstartPrevented && bodyProbe.contextmenuPrevented, JSON.stringify(bodyProbe));

  const menuProbe = await selectionProbe('#island-menu-buttons button, #island-menu-buttons .btn, #hud');
  const menuDrag = await dragAcross('#island-menu-buttons button, #island-menu-buttons .btn, #hud');
  check('メニュー文字はドラッグでも選択されない', menuProbe.exists && menuProbe.userSelect === 'none' && menuProbe.selectstartPrevented && menuProbe.dragstartPrevented && menuProbe.contextmenuPrevented && menuDrag && menuDrag.text === '', JSON.stringify({ menuProbe, menuDrag }));

  const inputProbe = await page.evaluate(() => {
    const ids = ['appearance-name-input', 'pvp-room-code', 'ally-draw-name-input'];
    return ids.map((id) => {
      const el = document.getElementById(id);
      if (!el) return { id, exists: false };
      const cs = getComputedStyle(el);
      el.value = id === 'pvp-room-code' ? 'K7QX2M' : 'テスト';
      try { el.focus(); el.setSelectionRange(0, 3); } catch (e) {}
      const fire = (type) => { const ev = new Event(type, { bubbles: true, cancelable: true }); el.dispatchEvent(ev); return ev.defaultPrevented; };
      return {
        id,
        exists: true,
        userSelect: cs.userSelect,
        webkitUserSelect: cs.webkitUserSelect,
        touchCallout: cs.webkitTouchCallout,
        selectionStart: el.selectionStart,
        selectionEnd: el.selectionEnd,
        selectedText: el.value.slice(el.selectionStart || 0, el.selectionEnd || 0),
        selectstartPrevented: fire('selectstart'),
        contextmenuPrevented: fire('contextmenu'),
      };
    });
  });
  check('名前・部屋コード入力欄は選択できる', inputProbe.every((p) => p.exists && p.userSelect === 'text' && p.selectionStart === 0 && p.selectionEnd === 3 && p.selectedText.length === 3 && !p.selectstartPrevented && !p.contextmenuPrevented), JSON.stringify(inputProbe));

  await page.evaluate(() => { if (typeof openStageSelectScreen === 'function') openStageSelectScreen(); });
  await sleep(1500);
  await page.evaluate(() => {
    const st = (typeof STAGES !== 'undefined') ? STAGES.find((s) => s.no === 8) : null;
    if (st && typeof selectStage === 'function') selectStage(st, null);
  });
  await sleep(1500);
  const stageProbe = await selectionProbe('#stage-detail-readiness');
  const stageDrag = await dragAcross('#stage-detail-readiness');
  check('ステージ選択の文字はドラッグでも選択されない', stageProbe.exists && stageProbe.userSelect === 'none' && stageProbe.selectstartPrevented && stageProbe.dragstartPrevented && stageProbe.contextmenuPrevented && stageDrag && stageDrag.text === '', JSON.stringify({ stageProbe, stageDrag }));
  await shot(page, path.join(OUT, 'stage-select-after-drag.png'));

  await page.evaluate(() => {
    try { if (typeof closeStageSelectScreen === 'function') closeStageSelectScreen(); } catch (e) {}
    document.querySelectorAll('.modal-overlay, .game-modal').forEach((el) => { if (el instanceof HTMLElement) el.style.display = 'none'; });
    if (typeof closeIslandOverlay === 'function') closeIslandOverlay();
    reloadCurrentStage(1);
  });
  await sleep(2500);
  const battleStarted = await page.evaluate(() => {
    const stageOk = typeof currentStageNo === 'number' && currentStageNo === 1 && !!player;
    if (!stageOk) return { stageOk, currentStageNo: typeof currentStageNo !== 'undefined' ? currentStageNo : null };
    spawnEnemy(player.position.x + 2.5, player.position.z, [0]);
    const e = (typeof enemies !== 'undefined' ? enemies : []).find((x) => x && x.alive && !x.isBoss);
    if (!e) return { stageOk, enemy: null };
    startBattle(e);
    return { stageOk, enemy: { name: e.type && e.type.name, hp: e.hp, maxHp: e.maxHp } };
  });
  check('戦闘を開始できる', !!(battleStarted && battleStarted.enemy), JSON.stringify(battleStarted));
  await page.waitForFunction(() => {
    const ov = document.getElementById('battle-overlay');
    const acts = document.getElementById('battle-actions');
    return ov && getComputedStyle(ov).display !== 'none' && acts && acts.getBoundingClientRect().width > 0;
  }, null, { timeout: 120000, polling: 500 });
  await sleep(1200);
  const battleProbe = await selectionProbe('#battle-actions .btn.cmd span:not(.cmd-icon), #battle-actions .btn.cmd, .ally-card-name');
  const allyProbe = await selectionProbe('.ally-card-name, .ally-card');
  const battleDrag = await dragAcross('.ally-card-name, .ally-card, #battle-action-status');
  check('戦闘コマンド・味方表示はドラッグでも選択されない', battleProbe.exists && battleProbe.userSelect === 'none' && battleProbe.selectstartPrevented && battleProbe.dragstartPrevented && battleProbe.contextmenuPrevented && allyProbe.exists && allyProbe.userSelect === 'none' && battleDrag && battleDrag.text === '', JSON.stringify({ battleProbe, allyProbe, battleDrag }));
  await shot(page, path.join(OUT, 'battle-after-drag.png'));

  const failed = results.filter((r) => !r.ok).length;
  console.log(`DONE ${results.length - failed} passed / ${failed} failed`);
  if (failed) process.exitCode = 1;
} catch (e) {
  console.log('[fatal] ' + String(e && e.stack || e).slice(0, 1600));
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
