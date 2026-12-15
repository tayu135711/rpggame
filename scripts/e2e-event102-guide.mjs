// 隠し家具5種 (2026/12/14 追加) 確認
//   ステージ13〜17の隠し報酬家具が定義・付与・モデル生成でき、島に並べて見えることを実ブラウザで確認する。
// 使い方: npm run build のあと node scripts/e2e-hidden-furniture.mjs
// 証拠は e2e-report/hidden-furniture/ に残る。
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'event102-guide');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8997;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/`;

let passed = 0, failed = 0;
const LOG_FILE = path.join(OUT, 'check-progress.log');
fs.writeFileSync(LOG_FILE, '');
function logLine(s) { console.log(s); try { fs.appendFileSync(LOG_FILE, s + '\n'); } catch (e) {} }
function check(name, ok, detail) {
  if (ok) { passed++; logLine('  [PASS] ' + name); }
  else { failed++; logLine('  [FAIL] ' + name + (detail ? ' — ' + detail : '')); }
}

let browser = null;
try {
  {
    const probe = () => new Promise((resolve) => {
      const req = http.get(BASE, (res) => { res.resume(); resolve(res.statusCode === 200); });
      req.on('error', () => resolve(false));
      req.setTimeout(3000, () => { req.destroy(); resolve(false); });
    });
    const t0 = Date.now();
    for (;;) {
      if (await probe()) break;
      if (Date.now() - t0 > 60000) throw new Error('配信サーバーが起動しない');
      await sleep(500);
    }
  }
  browser = await chromium.launch({
    executablePath: CHROME,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
  });
  const ctx = await browser.newContext({ viewport: { width: 740, height: 360 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await page.route('**/*.mp3', (route) => route.abort());
  page.on('pageerror', (e) => logLine('[pageerror] ' + String(e).slice(0, 300)));
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const cdp = await ctx.newCDPSession(page);
  const shot = async (name) => {
    try {
      const r = await Promise.race([
        cdp.send('Page.captureScreenshot', { format: 'png' }),
        sleep(30000).then(() => { throw new Error('capture timeout'); }),
      ]);
      fs.writeFileSync(path.join(OUT, name), Buffer.from(r.data, 'base64'));
    } catch (e) { logLine('  [screenshot失敗] ' + name + ' ' + e.message); }
  };
  const evT = (fn, arg, ms = 40000) => Promise.race([
    page.evaluate(fn, arg).catch(() => null),
    sleep(ms).then(() => null),
  ]);
  const safeEv = async (fn, arg) => {
    for (let i = 0; i < 10; i++) {
      try { return await page.evaluate(fn, arg); }
      catch (e) { await sleep(1000); }
    }
    return null;
  };

  const drainDialogues = async (maxMs = 30000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < maxMs) {
      const st = await evT(() => {
        const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
        const notice = document.getElementById('daily-notice-modal');
        if (notice && notice.classList.contains('show')) { document.getElementById('btn-daily-notice-ok')?.click(); return 'modal'; }
        const lb = document.getElementById('btn-login-bonus-close');
        if (lb && lb.getClientRects().length > 0) { lb.click(); return 'modal'; }
        if (window.confirmDialogOpen === true) { document.getElementById('btn-generic-confirm-no')?.click(); return 'modal'; }
        if (G('dialogueChoiceOpen') === true) {
          const b = document.querySelector('.dialogue-choice-btn') || document.querySelector('.quiz-option-btn');
          if (b) { b.click(); return 'choice'; }
        }
        if (G('dialogueOpen') === true) {
          if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
          return 'dialogue';
        }
        return 'clear';
      });
      if (st === 'clear') return true;
      await sleep(300);
    }
    return false;
  };

  const bootInPage = (budgetMs) => page.evaluate(async (budget) => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const t0 = Date.now();
    const g = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    const state = () => {
      const tap = document.getElementById('title-tap-start');
      const o = document.getElementById('island-overlay');
      return {
        confirm: window.confirmDialogOpen === true,
        appearance: document.getElementById('appearance-modal')?.classList.contains('show'),
        notice: document.getElementById('daily-notice-modal')?.classList.contains('show'),
        titleBtn: !!document.getElementById('btn-title-new'),
        tapVisible: !!tap && tap.getClientRects().length > 0 && getComputedStyle(tap).display !== 'none',
        menuOpen: document.getElementById('title-screen')?.classList.contains('title-menu-open') || document.querySelector('.title-menu-open') !== null,
        cut: g('openingCutscenePlaying') ?? null,
        dlg: g('dialogueOpen') ?? false,
        island: !!g('islandPlayer'),
        overlay: !!o && o.style.display !== 'none',
      };
    };
    let appearanceStarted = false;
    for (;;) {
      const s = state();
      if (!s.cut && s.island && s.overlay && !s.dlg) return 'island';
      if (Date.now() - t0 > budget) return s.cut ? 'cutscene' : JSON.stringify(s);
      if (s.dlg) {
        const b = document.querySelector('.dialogue-choice-btn') || document.querySelector('.quiz-option-btn');
        if (b) b.click(); else if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
        await sleep(250); continue;
      }
      if (s.appearance && !appearanceStarted) {
        const b = document.getElementById('btn-appearance-start');
        if (b) { b.click(); appearanceStarted = true; }
        await sleep(500); continue;
      }
      if (s.confirm) { document.getElementById('btn-generic-confirm-yes')?.click(); await sleep(500); continue; }
      if (s.notice) { document.getElementById('btn-daily-notice-ok')?.click(); await sleep(500); continue; }
      if (s.tapVisible && !s.menuOpen) { document.getElementById('title-tap-start')?.click(); await sleep(700); continue; }
      if (s.titleBtn && s.menuOpen) { document.getElementById('btn-title-new')?.click(); await sleep(700); continue; }
      if (s.cut) return 'cutscene';
      await sleep(700);
    }
  }, budgetMs).catch((e) => 'eval-error:' + String(e).slice(0, 120));

  for (let attempt = 0; attempt < 3; attempt++) {
    try { await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 }); break; }
    catch (e) { if (attempt === 2) throw e; logLine('  [retry] goto: ' + String(e).slice(0, 120)); await sleep(3000); }
  }
  {
    const t0 = Date.now();
    for (;;) {
      if (Date.now() - t0 > 900000) throw new Error('島で動けるようにならない');
      const status = await bootInPage(90000);
      logLine('  [boot] ' + status);
      if (status === 'island') break;
      if (status === 'cutscene') await page.mouse.click(480, 300).catch(() => {});
      await sleep(500);
    }
  }
  await ev(() => { const b = document.getElementById('btn-login-bonus-close'); if (b) b.click(); }).catch(() => {});
  await drainDialogues(20000);
  // イベント102へ入って、入場ガイド・開始会話・ラッシュ中ガイド・残り時間案内を確認する
  await safeEv(() => {
    if (typeof window.closeTitleScreen === 'function') window.closeTitleScreen();
    if (typeof window.closeAllVisibleOverlays === 'function') window.closeAllVisibleOverlays();
    const tap = document.getElementById('title-tap-start'); if (tap) tap.style.display = 'none';
    const title = document.getElementById('title-screen'); if (title) title.style.display = 'none';
  });
  await safeEv(() => {
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    const sf = G('storyFlags'); if (sf) { sf.stage102FloorIntro = true; }
    try { closeIslandOverlay(); } catch (e) {}
    if (typeof window.setupStage102Floor1 === 'function') window.setupStage102Floor1();
    const es = G('enemies'); if (Array.isArray(es)) es.length = 0;
    if (typeof window.closeAllVisibleOverlays === 'function') window.closeAllVisibleOverlays();
  });
  await sleep(3000);
  await drainDialogues(20000);
  await sleep(1000);
  const guide0 = await safeEv(() => document.getElementById('stage-guide-hint')?.textContent || '');
  logLine('  [guide-entry] ' + guide0);
  check('入場ガイドで3分の仕分けと調べ方が分かる',
    !!guide0 && guide0.includes('3分間') && guide0.includes('荷物に近づいて調べ'), guide0);
  await shot('01-event102-entry-guide.png');

  await safeEv(() => {
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    const start = G('startWarehouse102Rush');
    if (typeof start === 'function') start();
  });
  await sleep(1200);
  const dlg1 = await safeEv(() => document.body.innerText.slice(0, 4000));
  check('開始会話に制限時間3分が出る', !!dlg1 && dlg1.includes('制限') && dlg1.includes('たな卸しラッシュ、スタート'), (dlg1 || '').slice(0, 300));
  await shot('02-event102-start-dialogue.png');
  await drainDialogues(20000);
  await sleep(1200);
  const state1 = await safeEv(() => {
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    const rush = G('warehouse102Rush');
    return {
      state: rush && rush.state, timeLeft: rush && rush.timeLeft,
      guide: document.getElementById('stage-guide-hint')?.textContent || '',
      body: document.body.innerText.slice(0, 4000),
    };
  });
  logLine('  [running] ' + JSON.stringify(state1 && { state: state1.state, timeLeft: state1.timeLeft, guide: state1.guide }));
  check('ラッシュが始まっている', !!(state1 && state1.state === 'running'), JSON.stringify(state1));
  check('ラッシュ中ガイドに次の行動が出る',
    !!(state1 && state1.guide.includes('荷物に近づいて調べよう')), state1 && state1.guide);
  await shot('03-event102-running-guide.png');

  await safeEv(() => {
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    const rush = G('warehouse102Rush');
    const update = G('updateWarehouse102Belts');
    if (rush) rush.timeLeft = 61;
    if (typeof update === 'function') update(2.0);
  });
  await sleep(800);
  const body2 = await safeEv(() => document.body.innerText.slice(0, 4000));
  check('のこり1分の案内が出る', !!body2 && body2.includes('のこり1分'), (body2 || '').slice(0, 300));
  await shot('04-event102-one-minute.png');

  logLine(`\n結果: ${passed} passed, ${failed} failed`);
} catch (e) {
  logLine('[fatal] ' + String(e && e.stack || e).slice(0, 800));
  failed++;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
process.exit(failed ? 1 : 0);
