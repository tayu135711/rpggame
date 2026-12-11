#!/usr/bin/env node
/* 変更前キャプチャ (2026/12/11): 旧 dist のまま
   - ステージ選択フッター (PC/スマホ横持ち)
   - ステージクリア結果 (ボス宝箱の中身だけ)
   を1セッションで撮る。手順ごとにログを残し、失敗しても部分証拠を残す。 */
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const FOOTER_OUT = path.join(root, 'e2e-report', 'stage-select-footer', 'before');
const CLEAR_OUT = path.join(root, 'e2e-report', 'stage-clear-loot', 'before');
fs.mkdirSync(FOOTER_OUT, { recursive: true });
fs.mkdirSync(CLEAR_OUT, { recursive: true });
const PORT = 8996;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;

const rawSave = JSON.parse(fs.readFileSync(path.join(root, '..', 'playthrough-run', 'save-ending.json'), 'utf8'));
const inner = typeof rawSave.capture_rpg_save_v1 === 'string' ? JSON.parse(rawSave.capture_rpg_save_v1) : rawSave.capture_rpg_save_v1;
inner.stamina = 3;
inner.lastStaminaTick = Date.now();
const SAVE = JSON.stringify(inner);

const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', path.join(root, 'dist-before')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/index.html`;
const LOG_FILE = path.join(FOOTER_OUT, 'check-progress.log');
fs.writeFileSync(LOG_FILE, '');
function logLine(s) { console.log(s); try { fs.appendFileSync(LOG_FILE, s + '\n'); } catch (e) {} }

async function shot(page, file, clip) {
  // WebGLキャンバスの合成で落ちるのを避けるため、撮影直前にキャンバスを隠してCDPで切り取る
  try {
    await page.evaluate(() => { document.querySelectorAll('canvas').forEach((c) => { c.style.visibility = 'hidden'; }); });
    await sleep(300);
    const cdp = await page.context().newCDPSession(page);
    const params = { format: 'png', captureBeyondViewport: false };
    if (clip) params.clip = { x: clip.x, y: clip.y, width: clip.width, height: clip.height, scale: 1 };
    const r = await cdp.send('Page.captureScreenshot', params);
    fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
    logLine('shot ok (cdp): ' + path.basename(file));
    await page.evaluate(() => { document.querySelectorAll('canvas').forEach((c) => { c.style.visibility = ''; }); });
    return true;
  } catch (e) {
    logLine('shot fail (cdp): ' + String(e).slice(0, 200));
    return false;
  }
}
async function rectOf(page, selector) {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: Math.max(0, r.left), y: Math.max(0, r.top), width: Math.min(r.width, innerWidth), height: Math.min(r.height, innerHeight) };
  }, selector);
}

let browser = null;
let failures = 0;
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
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage', '--renderer-process-limit=1'],
  });
  logLine('browser launched');

  const cases = [
    { name: 'pc', viewport: { width: 1280, height: 720 } },
    { name: 'phone-landscape', viewport: { width: 844, height: 390 } },
  ];
  const footerResults = [];
  const clearResults = [];
  for (const c of cases) {
    logLine(`case start: ${c.name}`);
    if (!browser || !browser.isConnected()) {
      browser = await chromium.launch({
        executablePath: CHROME,
        args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage', '--renderer-process-limit=1'],
      });
      logLine('browser relaunched');
    }
    const ctx = await browser.newContext({ viewport: c.viewport });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => logLine(`[${c.name} pageerror] ` + String(e).slice(0, 200)));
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
    logLine(`${c.name}: goto done`);
    await page.waitForFunction(() => typeof window.isGameFullyLoaded === 'function' && window.isGameFullyLoaded(), null, { timeout: 600000, polling: 500 });
    logLine(`${c.name}: game loaded`);
    await page.waitForFunction(() => { const b = document.getElementById('btn-title-continue'); return b && !b.disabled; }, null, { timeout: 300000, polling: 500 });
    await page.evaluate(() => document.getElementById('btn-title-continue')?.click());
    await sleep(3500);
    await page.evaluate(() => {
      try { if (typeof dialogueQueue !== 'undefined') dialogueQueue.length = 0; } catch (e) {}
      try { if (typeof dialogueOnComplete !== 'undefined') dialogueOnComplete = null; } catch (e) {}
      document.querySelectorAll('.modal-overlay, .game-modal').forEach((el) => { if (el instanceof HTMLElement) el.style.display = 'none'; });
      const db = document.getElementById('dialogue-box'); if (db) db.style.display = 'none';
      try { window.dialogueOpen = false; } catch (e) {}
      const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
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
    await page.evaluate(() => {
      try { if (typeof dialogueQueue !== 'undefined') dialogueQueue.length = 0; } catch (e) {}
      const db = document.getElementById('dialogue-box'); if (db) db.style.display = 'none';
      try { window.dialogueOpen = false; } catch (e) {}
      document.getElementById('stage-preview-footer')?.scrollIntoView({ block: 'end' });
    });
    await sleep(700);
    const finfo = await page.evaluate(() => {
      const rect = (el) => el ? { left: el.getBoundingClientRect().left, right: el.getBoundingClientRect().right, top: el.getBoundingClientRect().top, bottom: el.getBoundingClientRect().bottom, width: el.getBoundingClientRect().width, height: el.getBoundingClientRect().height } : null;
      const readiness = document.getElementById('stage-detail-readiness');
      const slots = Array.from(document.querySelectorAll('.stage-detail-party-slot')).map((el) => rect(el));
      const nutrition = document.querySelector('.readiness-nutrition');
      return {
        viewport: { width: innerWidth, height: innerHeight },
        footer: rect(document.getElementById('stage-preview-footer')),
        readinessText: readiness ? readiness.innerText.replace(/\s+/g, ' ').trim() : '',
        partyLabel: document.querySelector('#stage-detail-party-wrap .party-label')?.textContent || '',
        slots,
        depart: rect(document.getElementById('btn-depart')),
        nutritionDisplay: nutrition ? getComputedStyle(nutrition).display : '',
        horizontalOverflow: document.documentElement.scrollWidth > innerWidth + 1,
      };
    });
    logLine(`${c.name} footer: ` + JSON.stringify(finfo));
    footerResults.push({ case: c.name, info: finfo });
    await shot(page, path.join(FOOTER_OUT, `${c.name}-full.png`));

    // ステージクリア結果 (旧表示: ボス宝箱の中身だけ)
    await page.evaluate(() => {
      document.querySelectorAll('.modal-overlay, .game-modal').forEach((el) => { if (el instanceof HTMLElement) el.style.display = 'none'; });
      const db = document.getElementById('dialogue-box'); if (db) db.style.display = 'none';
      try { window.dialogueOpen = false; } catch (e) {}
      window.showStageClearResultModal(
        [{ icon: '証', iconHtml: '<span class="icon-proof"></span>', label: 'いちごの証' }],
        'ステージ1', undefined, 'とじる');
    });
    await sleep(600);
    const cinfo = await page.evaluate(() => {
      const list = document.getElementById('stage-clear-loot-list');
      return {
        labels: list ? Array.from(list.querySelectorAll('.stage-clear-loot-row')).map((el) => el.textContent.trim()) : [],
        modalVisible: (() => { const m = document.getElementById('stage-clear-modal'); return !!m && getComputedStyle(m).display !== 'none'; })(),
      };
    });
    logLine(`${c.name} clear: ` + JSON.stringify(cinfo));
    clearResults.push({ case: c.name, info: cinfo });
    await shot(page, path.join(CLEAR_OUT, `${c.name}-full.png`));

    fs.writeFileSync(path.join(FOOTER_OUT, 'results.json'), JSON.stringify({ phase: 'before', results: footerResults }, null, 2));
    fs.writeFileSync(path.join(CLEAR_OUT, 'results.json'), JSON.stringify({ phase: 'before', results: clearResults }, null, 2));
    try { await ctx.close(); } catch (e) { logLine('ctx close fail: ' + String(e).slice(0, 120)); }
    logLine(`case done: ${c.name}`);
  }

  fs.writeFileSync(path.join(FOOTER_OUT, 'results.json'), JSON.stringify({ phase: 'before', results: footerResults }, null, 2));
  fs.writeFileSync(path.join(CLEAR_OUT, 'results.json'), JSON.stringify({ phase: 'before', results: clearResults }, null, 2));
  logLine('all done');
} catch (e) {
  logLine('[fatal] ' + String(e && e.stack || e).slice(0, 2000));
  failures++;
} finally {
  try { if (browser) await browser.close(); } catch (e) {}
  try { server.kill(); } catch (e) {}
}
process.exit(failures ? 1 : 0);
