#!/usr/bin/env node
/* =========================================================
   初回出発の見送り会話(3トーン返事)実ブラウザ確認 (2026/12/10 追加)
   使い方: node scripts/e2e-departure-sendoff-check.mjs [URL]
   内容: 公開版で新規開始→島到達後、出発演出を直接起動し、
     1) 見送り会話が開く
     2) 3トーンの選択肢が実クリックできる
     3) 選んだあと会話が進み、出発演出が完走してセットアップが呼ばれる
   出力: e2e-report/departure-sendoff/ にスクリーンショットと report.json
   ========================================================= */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'e2e-report', 'departure-sendoff');
const BASE = process.argv[2] || 'https://tayu135711.github.io/kuutabi/';
let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch { console.error('playwright-core が見つかりません。'); process.exit(2); }
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
await mkdir(OUT, { recursive: true });

const results = [];
const check = (id, ok, detail = '') => { results.push({ id, ok, detail }); console.log(`${ok ? '[PASS]' : '[FAIL]'} ${id} ${detail}`); };

const browser = await chromium.launch({
  headless: !process.env.E2E_HEADED,
  executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
  args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
await ctx.addInitScript(() => {
  try {
    localStorage.removeItem('capture_rpg_save_v1');
    localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({ renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 30 }));
  } catch (e) { /* 保存できない環境では既定のまま */ }
});
const page = await ctx.newPage();
const shot = async (name) => { try { await page.screenshot({ path: path.join(OUT, name + '.png'), timeout: 90000 }); } catch (e) { console.log(`(screenshot ${name} skipped: ${String(e && e.message || e).slice(0, 80)})`); } };
const safeEval = async (fn, arg) => {
  for (let i = 0; i < 30; i++) {
    try { return await page.evaluate(fn, arg); }
    catch (e) {
      if (!/destroyed|navigation|context/i.test(String(e && e.message || e))) throw e;
      await sleep(1000);
    }
  }
  throw new Error('evaluate が繰り返し失敗');
};
const clickCenter = async (selector) => {
  const box = await safeEval((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return null;
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }, selector);
  if (!box) return false;
  await page.mouse.click(box.x, box.y).catch(() => {});
  return true;
};

try {
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 120000 });
  const waitShown = async (id, ms = 180000) => {
    await page.waitForFunction((elId) => {
      const el = document.getElementById(elId);
      if (!el) return false;
      const c = getComputedStyle(el); const r = el.getBoundingClientRect();
      return c.display !== 'none' && c.visibility !== 'hidden' && r.width > 0 && r.height > 0;
    }, id, { timeout: ms, polling: 500 });
  };
  await waitShown('title-tap-start');
  {
    const t0 = Date.now();
    for (;;) {
      await clickCenter('#title-tap-start');
      await sleep(800);
      const shown = await safeEval(() => {
        const el = document.getElementById('btn-title-new');
        return !!el && el.offsetParent !== null;
      });
      if (shown) break;
      if (Date.now() - t0 > 120000) throw new Error('タイトルメニューが開かない');
    }
  }
  await page.evaluate(() => document.getElementById('btn-title-new')?.click());
  await waitShown('btn-appearance-start');
  await page.evaluate(() => document.getElementById('btn-appearance-start').click());
  // 導入を送り切る
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > 300000) throw new Error('導入が終わらない');
    const s = await safeEval(() => ({
      cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : (window.dialogueOpen || false),
      island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
    }));
    if (s.dlg) { await safeEval(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); await sleep(120); continue; }
    if (!s.cut && s.island && Date.now() - t0 > 5000) break;
    await sleep(400);
  }
  await sleep(1200);
  for (let i = 0; i < 10; i++) {
    const closed = await page.evaluate(() => {
      let acted = false;
      const lb = document.getElementById('btn-login-bonus-close'); if (lb && lb.offsetParent !== null) { lb.click(); acted = true; }
      const dn = document.getElementById('btn-daily-notice-ok'); const dnm = document.getElementById('daily-notice-modal');
      if (dn && dnm && dnm.classList.contains('show')) { dn.click(); acted = true; }
      return acted;
    });
    if (!closed) break;
    await sleep(600);
  }
  // 島チュートリアル中でも出発演出だけを検証するため、見送り未見の状態で直接起動する
  await safeEval(() => {
    if (typeof dialogueOpen !== 'undefined' && dialogueOpen && typeof window.advanceDialogue === 'function') window.advanceDialogue();
  });
  await sleep(600);
  const started = await safeEval(() => {
    delete storyFlags.sendoff_stage1;
    window.__sendoffSetupCalled = false;
    window.playDepartureCutscene(() => { window.__sendoffSetupCalled = true; }, 1);
    return true;
  });
  check('departure-started', started === true);

  // 見送り会話が開くまで待つ
  let dlgOpened = false;
  for (let i = 0; i < 60; i++) {
    dlgOpened = await safeEval(() => typeof dialogueOpen !== 'undefined' && dialogueOpen === true);
    if (dlgOpened) break;
    await sleep(500);
  }
  check('sendoff-dialogue-opens', dlgOpened);
  await shot('sendoff-dialogue');

  // 会話を実クリックで送り、選択肢が出たら実クリックで選ぶ
  let choiceClicked = false;
  let sawReaction = false;
  const t1 = Date.now();
  while (Date.now() - t1 < 180000) {
    const s = await safeEval(() => ({
      setup: window.__sendoffSetupCalled === true,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      choice: window.dialogueChoiceOpen === true,
      text: (document.getElementById('dialogue-text')?.textContent || ''),
      name: (document.getElementById('dialogue-name')?.textContent || ''),
    }));
    if (s.setup) break;
    if (s.text.includes('無事に帰ってきてね')) sawReaction = true;
    if (s.choice) {
      await shot('sendoff-choices');
      const ok = await clickCenter('#dialogue-choice-options button[data-idx="0"]');
      if (ok) choiceClicked = true;
      await sleep(600);
      continue;
    }
    if (s.dlg) {
      await clickCenter('#dialogue-box');
      await sleep(350);
      continue;
    }
    await sleep(400);
  }
  // 出発演出(乗船+パン)は低fps環境では実時間より長くかかるため、完了まで追加で待つ
  for (let i = 0; i < 120; i++) {
    const done = await safeEval(() => window.__sendoffSetupCalled === true);
    if (done) break;
    await sleep(2000);
  }
  const finalState = await safeEval(() => ({
    setup: window.__sendoffSetupCalled === true,
    flag: storyFlags.sendoff_stage1 === true,
  }));
  check('choice-clicked', choiceClicked);
  check('reaction-shown', sawReaction);
  check('departure-completes', finalState.setup, JSON.stringify(finalState));
  check('sendoff-flag-set', finalState.flag);
  await shot('sendoff-done');
} catch (e) {
  check('script-completed', false, String(e && e.message || e));
  await shot('sendoff-error').catch(() => {});
} finally {
  await writeFile(path.join(OUT, 'report.json'), JSON.stringify(results, null, 2));
  await browser.close().catch(() => {});
}
const failed = results.filter(r => !r.ok).length;
console.log(`\n結果: ${results.length - failed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
