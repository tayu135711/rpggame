#!/usr/bin/env node
/* ステージ選択 下部バーの表示検証 (2026/12/11 実機指摘)
   出発パーティ表示の切れ、栄養表示、推奨Lvとの関係を確認する。
   使い方: npm run build のあと node scripts/e2e-stage-select-footer.mjs before|after */
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const phase = process.argv[2] || 'after';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'stage-select-footer', phase);
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8993;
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
    const r = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
    logLine('shot ok: ' + path.basename(file));
    await page.evaluate(() => { document.querySelectorAll('canvas').forEach((c) => { c.style.visibility = ''; }); });
    return true;
  } catch (e) { logLine('shot fail: ' + String(e).slice(0, 200)); return false; }
}

function logLine(s) { console.log(s); try { fs.appendFileSync(LOG_FILE, s + '\n'); } catch (e) {} }
function note(s) { logLine('  [note] ' + s); }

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
        localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({ renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 0 }));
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
    await page.evaluate(() => {
      const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
      try { if (typeof dialogueQueue !== 'undefined') dialogueQueue.length = 0; } catch (e) {}
      try { if (typeof dialogueOnComplete !== 'undefined') dialogueOnComplete = null; } catch (e) {}
      try { if (typeof advanceDialogue === 'function') advanceDialogue(); } catch (e) {}
      document.querySelectorAll('.modal-overlay, .game-modal').forEach((el) => { if (el instanceof HTMLElement) el.style.display = 'none'; });
      const trainer = G('TRAINER');
      const partyArr = G('party') || [];
      [trainer, ...partyArr].forEach((f) => { if (f) { f.level = 35; f.hp = f.maxHp; if (typeof f.maxMp === 'number') f.mp = f.maxMp; } });
      try { eval('stamina = 3'); } catch (e) {}
      try { eval('nutrientBuffer = ["protein"]'); } catch (e) {}
      if (typeof openStageSelectScreen === 'function') openStageSelectScreen();
    });
    await sleep(1500);
    await page.evaluate(() => {
      const st = (typeof STAGES !== 'undefined') ? STAGES.find((s) => s.no === 8) : null;
      if (st && typeof selectStage === 'function') selectStage(st, null);
    });
    await sleep(1800);
    await page.evaluate(() => { document.getElementById('stage-preview-footer')?.scrollIntoView({ block: 'end' }); });
    await sleep(700);
    await page.evaluate(() => {
      try { if (typeof dialogueQueue !== 'undefined') dialogueQueue.length = 0; } catch (e) {}
      ['dialogue-box','takeo-tutorial-cursor','takeo-tutorial-ring','takeo-tutorial-lock','island-guide-hint','stage-guide-hint','island-hint'].forEach((id) => { const el = document.getElementById(id); if (el) el.style.display = 'none'; });
      try { window.dialogueOpen = false; } catch (e) {}
    });
    const info = await page.evaluate(() => {
      const rect = (el) => el ? { left: el.getBoundingClientRect().left, right: el.getBoundingClientRect().right, top: el.getBoundingClientRect().top, bottom: el.getBoundingClientRect().bottom, width: el.getBoundingClientRect().width, height: el.getBoundingClientRect().height } : null;
      const footer = document.getElementById('stage-preview-footer');
      const readiness = document.getElementById('stage-detail-readiness');
      const partyWrap = document.getElementById('stage-detail-party-wrap');
      const party = document.getElementById('stage-detail-party');
      const slots = Array.from(document.querySelectorAll('.stage-detail-party-slot')).map((el) => rect(el));
      const depart = document.getElementById('btn-depart');
      const label = document.querySelector('#stage-detail-party-wrap .party-label');
      const nutrition = document.querySelector('.readiness-nutrition');
      return {
        viewport: { width: innerWidth, height: innerHeight },
        footer: rect(footer),
        readiness: rect(readiness),
        readinessText: readiness ? readiness.innerText.replace(/\s+/g, ' ').trim() : '',
        partyWrap: rect(partyWrap),
        party: rect(party),
        partyLabel: label ? label.textContent : '',
        partyLabelDisplay: label ? getComputedStyle(label).display : '',
        slots,
        depart: rect(depart),
        departText: depart ? depart.textContent : '',
        nutritionDisplay: nutrition ? getComputedStyle(nutrition).display : '',
        nutritionText: nutrition ? nutrition.textContent : '',
        horizontalOverflow: document.documentElement.scrollWidth > innerWidth + 1,
      };
    });
    note(`${c.name}: ` + JSON.stringify(info));
    results.push({ case: c.name, info });
    await shot(page, path.join(OUT, `${c.name}-full.png`));
    fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2));
    try { await ctx.close(); } catch (e) { logLine('ctx close fail: ' + String(e).slice(0, 120)); }
  }
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2));
  logLine(`DONE ${phase}`);
} catch (e) {
  logLine('[fatal] ' + String(e && e.stack || e).slice(0, 1600));
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
