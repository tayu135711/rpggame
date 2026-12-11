#!/usr/bin/env node
/* ボス戦の会話ボックスが画面内に収まるかの検証 (2026/12/11 実機指摘)
   ステージ11ボス戦の会話で、会話ボックス左端が画面外へ切れる問題の再現・確認。
   使い方: npm run build のあと node scripts/e2e-dialogue-box.mjs before|after */
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const phase = process.argv[2] || 'after';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'dialogue-box', phase);
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8997;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;

const rawSave = JSON.parse(fs.readFileSync(path.join(root, '..', 'playthrough-run', 'save-ending.json'), 'utf8'));
const inner = typeof rawSave.capture_rpg_save_v1 === 'string' ? JSON.parse(rawSave.capture_rpg_save_v1) : rawSave.capture_rpg_save_v1;
inner.stamina = 3;
inner.lastStaminaTick = Date.now();
if (inner.storyFlags) { delete inner.storyFlags.seenBossIntro_stage11; }
const SAVE = JSON.stringify(inner);

const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/index.html`;
const LOG_FILE = path.join(OUT, 'check-progress.log');
fs.writeFileSync(LOG_FILE, '');
function logLine(s) { console.log(s); try { fs.appendFileSync(LOG_FILE, s + '\n'); } catch (e) {} }

async function shot(page, file) {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      await page.evaluate(() => { document.querySelectorAll('canvas').forEach((c) => { c.style.visibility = 'hidden'; }); });
      await sleep(300);
      const cdp = await page.context().newCDPSession(page);
      const r = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      const buf = Buffer.from(r.data, 'base64');
      await page.evaluate(() => { document.querySelectorAll('canvas').forEach((c) => { c.style.visibility = ''; }); });
      if (buf.length > 8000) { fs.writeFileSync(file, buf); logLine('shot ok: ' + path.basename(file)); return true; }
    } catch (e) { logLine('shot fail: ' + String(e).slice(0, 200)); }
    await sleep(500);
  }
  return false;
}

async function measure(page) {
  return page.evaluate(() => {
    const el = document.getElementById('dialogue-box');
    const name = document.getElementById('dialogue-name');
    const text = document.getElementById('dialogue-text');
    if (!el) return { exists: false };
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const nr = name ? name.getBoundingClientRect() : null;
    const tr = text ? text.getBoundingClientRect() : null;
    return {
      exists: true,
      display: cs.display,
      viewport: { width: innerWidth, height: innerHeight },
      rect: { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height },
      computed: { left: cs.left, width: cs.width, transform: cs.transform, position: cs.position, animationName: cs.animationName },
      classes: el.className,
      nameRect: nr ? { left: nr.left, right: nr.right } : null,
      textRect: tr ? { left: tr.left, right: tr.right } : null,
      nameText: name ? name.textContent : '',
      insideViewport: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight + 1,
    };
  });
}

let browser = null;
const results = [];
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
  const cases = [
    { name: 'phone-915', viewport: { width: 915, height: 412 } },
    { name: 'phone-740', viewport: { width: 740, height: 360 } },
    { name: 'pc', viewport: { width: 1280, height: 720 } },
  ];
  for (const c of cases) {
    if (!browser || !browser.isConnected()) {
      browser = await chromium.launch({ executablePath: CHROME, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage', '--renderer-process-limit=1'] });
      logLine('browser launched');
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
    const started = await page.evaluate(() => {
      try { if (typeof dialogueQueue !== 'undefined') dialogueQueue.length = 0; } catch (e) {}
      try { if (typeof advanceDialogue === 'function') advanceDialogue(); } catch (e) {}
      document.querySelectorAll('.modal-overlay, .game-modal').forEach((el) => { if (el instanceof HTMLElement) el.style.display = 'none'; });
      if (typeof closeIslandOverlay === 'function') closeIslandOverlay();
      reloadCurrentStage(11);
      return { stage: typeof currentStageNo !== 'undefined' ? currentStageNo : null };
    });
    await sleep(2500);
    const battle = await page.evaluate(() => {
      try { if (typeof dialogueQueue !== 'undefined') dialogueQueue.length = 0; } catch (e) {}
      try { if (typeof advanceDialogue === 'function') advanceDialogue(); } catch (e) {}
      const bossIdx = (typeof ENEMY_TYPES !== 'undefined') ? ENEMY_TYPES.findIndex((t) => t && t.name === 'おにぎりロード') : -1;
      spawnBoss(player.position.x + 3, player.position.z, bossIdx >= 0 ? bossIdx : 1);
      const e = (typeof enemies !== 'undefined' ? enemies : []).find((x) => x && x.alive && x.isBoss);
      if (!e) return { boss: null, bossIdx };
      startBattle(e);
      return { boss: { name: e.type && e.type.name, hp: e.hp }, bossIdx };
    });
    logLine(`[${c.name}] started ${JSON.stringify(started)} battle ${JSON.stringify(battle)}`);
    // ボス登場演出→会話が出るまで待つ
    let m = null;
    for (let i = 0; i < 40; i++) {
      await sleep(1500);
      m = await measure(page).catch(() => null);
      if (m && m.exists && m.display !== 'none' && m.nameText) break;
    }
    logLine(`[${c.name}] intro-dialogue ${JSON.stringify(m)}`);
    await shot(page, path.join(OUT, `${c.name}-boss-intro.png`));
    results.push({ case: c.name, scene: 'boss-intro', measure: m });
    // 戦闘中の会話(ボスのセリフ)も同じ形で確認する
    await page.evaluate(() => {
      try { if (typeof dialogueQueue !== 'undefined') dialogueQueue.length = 0; } catch (e) {}
      try { if (typeof advanceDialogue === 'function') advanceDialogue(); } catch (e) {}
    });
    await sleep(1000);
    await page.evaluate(() => {
      const el = document.getElementById('dialogue-box');
      if (el) el.classList.add('boss-talk');
      showDialogue([{ name: 'おにぎりロード', text: 'カニロードが 食べ物の独占をやめたと聞いた。ならば、わしが独占だな。' }]);
    });
    await sleep(150);
    const mEarly = await measure(page).catch(() => null);
    logLine(`[${c.name}] mid-battle-early ${JSON.stringify(mEarly)}`);
    results.push({ case: c.name, scene: 'mid-battle-early', measure: mEarly });
    await sleep(2500);
    const m2 = await measure(page).catch(() => null);
    logLine(`[${c.name}] mid-battle-dialogue ${JSON.stringify(m2)}`);
    await shot(page, path.join(OUT, `${c.name}-mid-battle.png`));
    results.push({ case: c.name, scene: 'mid-battle', measure: m2 });
    // 通常会話(boss-talkなし)も確認する
    await page.evaluate(() => {
      const el = document.getElementById('dialogue-box');
      if (el) el.classList.remove('boss-talk');
      showDialogue([{ name: 'スイートポテト', text: 'ふつうの会話も、画面のまん中に収まっているか確認するよ。' }]);
    });
    await sleep(2000);
    const m3 = await measure(page).catch(() => null);
    logLine(`[${c.name}] normal-dialogue ${JSON.stringify(m3)}`);
    results.push({ case: c.name, scene: 'normal', measure: m3 });
    // 出現アニメが transform を上書きしても中央寄せが外れないこと(ui-modal-pop の fill both を強制)
    await page.evaluate(() => {
      const el = document.getElementById('dialogue-box');
      if (el) { el.classList.add('boss-talk'); el.style.animation = 'ui-modal-pop 200ms both'; }
    });
    await sleep(600);
    const m4 = await measure(page).catch(() => null);
    logLine(`[${c.name}] transform-override ${JSON.stringify(m4)}`);
    await shot(page, path.join(OUT, `${c.name}-transform-override.png`));
    results.push({ case: c.name, scene: 'transform-override', measure: m4 });
    await ctx.close().catch(() => {});
    fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2));
  }
  const failed = results.filter((r) => !(r.measure && r.measure.insideViewport));
  logLine(`DONE failures=${failed.length}/${results.length}`);
  process.exitCode = failed.length ? 1 : 0;
} catch (e) {
  logLine('[fatal] ' + String(e).slice(0, 500));
  process.exitCode = 1;
} finally {
  try { if (browser) await browser.close(); } catch (e) {}
  server.kill();
}
