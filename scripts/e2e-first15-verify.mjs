#!/usr/bin/env node
/* 最初の15分点検の修正確認 (2026/12/11)
   1) 島の目的地案内がチュートリアル中だけ表示されること
   2) 捕獲案内が敵HP半分以下で先に出ること
   3) 初回戦闘の実習が始まること
   使い方: npm run build のあと node scripts/e2e-first15-verify.mjs */
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'first15-verify');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8991;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
const SAVE = fs.readFileSync(path.join(root, '..', 'playthrough-run', 'save-ending.json'), 'utf8');
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', process.env.DIST_DIR || path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/index.html`;
const results = [];
const check = (name, ok, detail) => { results.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + detail : ''}`); try { fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2)); } catch {} };

let browser = null;
try {
  const probe = () => new Promise((resolve) => {
    const req = http.get(BASE, (res) => { res.resume(); resolve(res.statusCode === 200); });
    req.on('error', () => resolve(false));
    req.setTimeout(3000, () => { req.destroy(); resolve(false); });
  });
  const t0 = Date.now();
  for (;;) { if (await probe()) break; if (Date.now() - t0 > 60000) throw new Error('server'); await sleep(500); }
  browser = await chromium.launch({
    executablePath: CHROME, timeout: 180000,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'],
  });
  const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  const shot = async (name) => {
    try {
      const shotPromise = cdp.send('Page.captureScreenshot', { format: 'png' });
      const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('screenshot timeout')), 15000));
      const { data } = await Promise.race([shotPromise, timeoutPromise]);
      fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(data, 'base64'));
    }
    catch (e) { console.log('shot fail ' + name + ': ' + String(e).slice(0, 120)); }
  };
  page.on('pageerror', (e) => console.log('[pageerror] ' + String(e).slice(0, 200)));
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
  console.log('loaded');
  await page.waitForFunction(() => { const b = document.getElementById('btn-title-continue'); return b && !b.disabled; }, null, { timeout: 300000, polling: 500 });
  await page.evaluate(() => document.getElementById('btn-title-continue')?.click());
  await sleep(4000);
  // 会話を閉じる
  for (let i = 0; i < 30; i++) {
    const open = await page.evaluate(() => !!window.dialogueOpen).catch(() => false);
    if (!open) break;
    await page.evaluate(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {});
    await sleep(400);
  }

  const guideState = () => page.evaluate(() => {
    const el = document.getElementById('island-guide-hint');
    return el ? { display: getComputedStyle(el).display, text: el.textContent, cls: el.className } : null;
  });

  // 状態A: チュートリアル前（タケオの説明前）
  await page.evaluate(() => {
    window.storyFlags.seenTakeoIslandTutorial = false;
    window.storyFlags.drawnFirstAlly = false;
    if (typeof refreshIslandTutorialGuide === 'function') refreshIslandTutorialGuide();
  });
  await sleep(600);
  let g = await guideState();
  check('A チュートリアル前は目的地案内が見える', g && g.display !== 'none', JSON.stringify(g));
  await shot('A-guide-before-tutorial');

  // 状態B: 説明済み・仲間未描画（ツアー〜港）
  await page.evaluate(() => {
    window.storyFlags.seenTakeoIslandTutorial = true;
    window.storyFlags.drawnFirstAlly = false;
    if (typeof refreshIslandTutorialGuide === 'function') refreshIslandTutorialGuide();
  });
  await sleep(600);
  g = await guideState();
  check('B 説明済み・仲間未描画でも目的地案内が見える', g && g.display !== 'none', JSON.stringify(g));

  // 状態C: 通常プレイ（説明済み・描画済み・ステージ出発済み）
  const departed = await page.evaluate(() => typeof window.hasSailDepartedOnce === 'function' ? window.hasSailDepartedOnce() : null);
  const stage1Cleared = await page.evaluate(() => typeof window.isStageCleared === 'function' ? window.isStageCleared(1) : null);
  await page.evaluate(() => {
    window.storyFlags.seenTakeoIslandTutorial = true;
    window.storyFlags.drawnFirstAlly = true;
    window.storyFlags.departureCutsceneSeen = true;
    if (typeof refreshIslandTutorialGuide === 'function') refreshIslandTutorialGuide();
  });
  await sleep(600);
  g = await guideState();
  check('C 通常プレイでは目的地案内が出ない', g && g.display === 'none', `sailDeparted=${departed} stage1Cleared=${stage1Cleared} ${JSON.stringify(g)}`);
  await shot('C-guide-normal-play');

  // 戦闘: 実習開始と捕獲案内の先出し
  await page.evaluate(() => {
    window.storyFlags.seenTakeoBattlePractice = false;
    window.storyFlags.seenTakeoFirstBattleAdvice = false;
    window.storyFlags.seenTakeoAdviceCapture = false;
    window.storyFlags.seenNutritionTutorial = true; // 栄養実習は切り分けて対象外にする
    reloadCurrentStage(1);
  });
  await sleep(3000);
  const started = await page.evaluate(() => {
    const e = (typeof enemies !== 'undefined' ? enemies : []).find(x => x && x.alive && !x.isBoss);
    if (!e) return null;
    if (typeof closeIslandOverlay === 'function') closeIslandOverlay();
    startBattle(e);
    return { name: e.type && e.type.name, hp: e.hp, maxHp: e.maxHp };
  });
  check('戦闘開始', !!started, JSON.stringify(started));
  // 会話を送ってコマンド待ちにする
  for (let i = 0; i < 60; i++) {
    const s = await page.evaluate(() => ({
      dlg: !!window.dialogueOpen,
      hint: (() => { const h = document.getElementById('battle-tutorial-hint'); return h ? { text: h.textContent, display: getComputedStyle(h).display } : null; })(),
      atkReady: (() => { const b = document.getElementById('btn-normal-atk'); return !!b && !b.disabled; })(),
    })).catch(() => ({ dlg: false, hint: null, atkReady: false }));
    if (s.hint && s.hint.display !== 'none') { check('初回戦闘の実習が始まる', true, s.hint.text); break; }
    if (s.dlg) await page.evaluate(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {});
    if (i === 59) check('初回戦闘の実習が始まる', false, JSON.stringify(s));
    await sleep(500);
  }
  await shot('D-battle-practice');
  // 実習を進める: こうげき→とくぎ→アイテム→ぼうぎょ
  for (const sel of ['#btn-normal-atk', '#btn-skill', '#btn-item', '#btn-defend']) {
    await page.evaluate((s) => { const b = document.querySelector(s); if (b && !b.disabled) b.click(); }, sel).catch(() => {});
    await sleep(1200);
    await page.evaluate(() => {
      document.querySelectorAll('button').forEach(b => { if (b.offsetParent !== null && /もどる/.test(b.textContent)) b.click(); });
    }).catch(() => {});
    await sleep(800);
  }
  // 敵HPを40%にして捕獲案内を確認
  await page.evaluate(() => {
    if (window.battleState && window.battleState.enemies) {
      window.battleState.enemies.forEach(e => { if (e.hp > 0) e.hp = Math.max(1, Math.floor(e.maxHp * 0.4)); });
    }
    if (typeof window.updateCommandUI === 'function') window.updateCommandUI();
  });
  await sleep(1000);
  const cap = await page.evaluate(() => {
    const t = document.querySelector('.toast, #toast');
    return { toast: t ? t.textContent.trim().slice(0, 160) : null, flag: !!(window.storyFlags && window.storyFlags.seenTakeoAdviceCapture) };
  });
  check('敵が弱ると捕獲案内が先に出る', cap.flag === true, JSON.stringify(cap));
  await shot('E-capture-hint');

  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2));
  console.log('DONE');
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
