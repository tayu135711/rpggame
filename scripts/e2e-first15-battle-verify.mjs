#!/usr/bin/env node
/* 最初の15分点検の戦闘確認 (2026/12/11)
   - 島の目的地案内: チュートリアル中は表示、通常プレイでは非表示
   - 初回戦闘の実習が始まる
   - 敵HPが半分以下になった時点で捕獲案内が先に出る
   使い方: npm run build のあと node scripts/e2e-first15-battle-verify.mjs */
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'first15-battle-verify');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8992;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
const SAVE = fs.readFileSync(path.join(root, '..', 'playthrough-run', 'save-ending.json'), 'utf8');
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', process.env.DIST_DIR || path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/index.html`;
const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + detail : ''}`);
  try { fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2)); } catch {}
};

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
  const ctx = await browser.newContext({ viewport: { width: 960, height: 540 }, serviceWorkers: 'block' });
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
  console.log('loaded');
  await page.waitForFunction(() => { const b = document.getElementById('btn-title-continue'); return b && !b.disabled; }, null, { timeout: 300000, polling: 500 });
  await page.evaluate(() => document.getElementById('btn-title-continue')?.click());
  await sleep(3000);
  for (let i = 0; i < 40; i++) {
    const open = await page.evaluate(() => !!window.dialogueOpen).catch(() => false);
    if (!open) break;
    await page.evaluate(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {});
    await sleep(300);
  }

  const guideState = () => page.evaluate(() => {
    const el = document.getElementById('island-guide-hint');
    return el ? { display: getComputedStyle(el).display, text: el.textContent, cls: el.className } : null;
  });

  await page.evaluate(() => {
    window.storyFlags.seenTakeoIslandTutorial = false;
    window.storyFlags.drawnFirstAlly = false;
    window.storyFlags.departureCutsceneSeen = false;
    if (typeof refreshIslandTutorialGuide === 'function') refreshIslandTutorialGuide();
  });
  await sleep(500);
  let g = await guideState();
  check('A チュートリアル前は目的地案内が見える', g && g.display !== 'none', JSON.stringify(g));

  await page.evaluate(() => {
    window.storyFlags.seenTakeoIslandTutorial = true;
    window.storyFlags.drawnFirstAlly = false;
    window.storyFlags.departureCutsceneSeen = false;
    if (typeof refreshIslandTutorialGuide === 'function') refreshIslandTutorialGuide();
  });
  await sleep(500);
  g = await guideState();
  check('B 説明済み・仲間未描画でも目的地案内が見える', g && g.display !== 'none', JSON.stringify(g));

  const cInfo = await page.evaluate(() => ({
    sailDeparted: typeof window.hasSailDepartedOnce === 'function' ? window.hasSailDepartedOnce() : null,
    stage1Cleared: typeof window.isStageCleared === 'function' ? window.isStageCleared(1) : null,
  }));
  await page.evaluate(() => {
    window.storyFlags.seenTakeoIslandTutorial = true;
    window.storyFlags.drawnFirstAlly = true;
    window.storyFlags.departureCutsceneSeen = true;
    if (typeof refreshIslandTutorialGuide === 'function') refreshIslandTutorialGuide();
  });
  await sleep(500);
  g = await guideState();
  check('C 通常プレイでは目的地案内が出ない', g && g.display === 'none', `${JSON.stringify(cInfo)} ${JSON.stringify(g)}`);

  await page.evaluate(() => {
    window.storyFlags.seenTakeoBattlePractice = false;
    window.storyFlags.seenTakeoFirstBattleAdvice = false;
    window.storyFlags.seenTakeoAdviceCapture = false;
    window.storyFlags.seenNutritionTutorial = true;
    if (typeof closeIslandOverlay === 'function') closeIslandOverlay();
    reloadCurrentStage(1);
  });
  await sleep(2500);
  const started = await page.evaluate(() => {
    const stageOk = typeof currentStageNo === 'number' && currentStageNo === 1 && !!player;
    if (!stageOk) return { stageOk, currentStageNo: typeof currentStageNo !== 'undefined' ? currentStageNo : null };
    spawnEnemy(player.position.x + 2.5, player.position.z, [0]);
    const e = (typeof enemies !== 'undefined' ? enemies : []).find(x => x && x.alive && !x.isBoss);
    if (!e) return { stageOk, enemy: null };
    startBattle(e);
    return { stageOk, enemy: { name: e.type && e.type.name, hp: e.hp, maxHp: e.maxHp } };
  });
  check('戦闘開始', !!(started && started.enemy), JSON.stringify(started));

  let practice = null;
  for (let i = 0; i < 120; i++) {
    const s = await page.evaluate(() => ({
      dlg: !!window.dialogueOpen,
      hint: (() => { const h = document.getElementById('battle-tutorial-hint'); return h ? { text: h.textContent, display: getComputedStyle(h).display } : null; })(),
      active: (() => { try { return activeFighter ? { name: activeFighter.name, isTrainer: !!activeFighter.isTrainer } : null; } catch { return null; } })(),
      inBattle: !!(window.battleState && window.battleState.enemies),
    })).catch(() => ({ dlg: false, hint: null, active: null, inBattle: false }));
    if (s.hint && s.hint.display !== 'none' && /実習 1\/4/.test(s.hint.text)) { practice = s; break; }
    if (s.dlg) await page.evaluate(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {});
    await sleep(400);
  }
  check('初回戦闘の実習が始まる', !!practice, JSON.stringify(practice));

  const capSetup = await page.evaluate(() => {
    const fighters = typeof window.getAllFighters === 'function' ? window.getAllFighters() : [];
    const trainer = fighters.find(f => f && f.isTrainer && f.hp > 0) || null;
    let activeBefore = null;
    try { activeBefore = activeFighter ? { name: activeFighter.name, isTrainer: !!activeFighter.isTrainer } : null; } catch {}
    if (trainer) {
      try { activeFighter = trainer; } catch {}
    }
    const target = typeof window.currentEnemy === 'function' ? window.currentEnemy() : null;
    if (target) target.hp = Math.max(1, Math.floor(target.maxHp * 0.4));
    if (typeof window.updateCommandUI === 'function') window.updateCommandUI();
    else if (typeof updateCommandUI === 'function') updateCommandUI();
    let activeAfter = null;
    try { activeAfter = activeFighter ? { name: activeFighter.name, isTrainer: !!activeFighter.isTrainer } : null; } catch {}
    return {
      activeBefore,
      activeAfter,
      trainerFound: !!trainer,
      target: target ? { name: target.type && target.type.name, hp: target.hp, maxHp: target.maxHp, ratio: target.hp / target.maxHp } : null,
      captureUses: typeof captureUsesLeft !== 'undefined' ? captureUsesLeft : null,
      toastText: window.STORY && window.STORY.takeoAdviceCaptureToast,
    };
  });
  await sleep(700);
  const cap = await page.evaluate(() => {
    const t = document.getElementById('toast');
    return {
      toast: t ? t.textContent.trim().slice(0, 200) : null,
      toastDisplay: t ? getComputedStyle(t).display : null,
      flag: !!(window.storyFlags && window.storyFlags.seenTakeoAdviceCapture),
    };
  });
  check('敵が弱ると捕獲案内が先に出る', cap.flag === true && !!cap.toast && /弁当|弱らせ/.test(cap.toast), `${JSON.stringify(capSetup)} ${JSON.stringify(cap)}`);

  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2));
  console.log('DONE');
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
