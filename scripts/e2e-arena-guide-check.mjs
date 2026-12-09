#!/usr/bin/env node
/* =========================================================
   アリーナ初回案内(3トーン返事)実ブラウザ確認 (2026/12/10 追加)
   使い方: node scripts/e2e-arena-guide-check.mjs [URL]
   内容: 新規開始→島到達後、ステージ5解放状態にして「みんなと対戦」を開き、
     1) 初回案内会話が開く
     2) 3トーンの選択肢が実クリックできる
     3) 返事を選んだあとアリーナ画面が開く
     4) 既読フラグが立つ
   クラウド通信はスタブ化する(案内→画面遷移の確認が目的のため)。
   出力: e2e-report/arena-guide/ にスクリーンショットと report.json
   ========================================================= */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'e2e-report', 'arena-guide');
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
  // ステージ5解放+クラウド準備済みの状態にして、初回案内未見でアリーナを開く
  const prepared = await safeEval(() => {
    const st = (window.STAGES || []).find(s => s.no === 5);
    if (st) st.unlocked = true;
    window.CloudSave = {
      isReady: () => true,
      deviceId: () => 'e2e-arena-guide-device',
      api: async () => ({ status: 200, body: {} }),
    };
    if (typeof storyFlags !== 'undefined') delete storyFlags.arenaFirstGuideChoice;
    return !!st && st.unlocked === true;
  });
  check('arena-prepared', prepared === true);
  await safeEval(() => { document.getElementById('btn-open-arena')?.click(); });

  // 案内会話が開くまで待つ
  let dlgOpened = false;
  for (let i = 0; i < 60; i++) {
    dlgOpened = await safeEval(() => typeof dialogueOpen !== 'undefined' && dialogueOpen === true);
    if (dlgOpened) break;
    await sleep(500);
  }
  check('guide-dialogue-opens', dlgOpened);
  await shot('arena-guide-dialogue');

  // 会話を実クリックで送り、選択肢が出たら実クリックで選ぶ
  let choiceClicked = false;
  let sawGuideText = false;
  const t1 = Date.now();
  while (Date.now() - t1 < 180000) {
    const s = await safeEval(() => ({
      arenaOpen: (() => { const m = document.getElementById('arena-modal'); return !!m && m.hidden === false; })(),
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      choice: window.dialogueChoiceOpen === true,
      text: (document.getElementById('dialogue-text')?.textContent || ''),
    }));
    if (s.text.includes('みんなと対戦')) sawGuideText = true;
    if (s.arenaOpen) break;
    if (s.choice) {
      await shot('arena-guide-choices');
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
  // アリーナ画面が開くまで追加で待つ
  for (let i = 0; i < 60; i++) {
    const done = await safeEval(() => { const m = document.getElementById('arena-modal'); return !!m && m.hidden === false; });
    if (done) break;
    await sleep(1000);
  }
  const finalState = await safeEval(() => ({
    arenaOpen: (() => { const m = document.getElementById('arena-modal'); return !!m && m.hidden === false; })(),
    flag: typeof storyFlags !== 'undefined' && storyFlags.arenaFirstGuideChoice === true,
  }));
  check('guide-text-shown', sawGuideText);
  check('choice-clicked', choiceClicked);
  check('arena-opens-after-guide', finalState.arenaOpen, JSON.stringify(finalState));
  check('guide-flag-set', finalState.flag);
  await shot('arena-open');
} catch (e) {
  check('script-completed', false, String(e && e.message || e));
  await shot('arena-guide-error').catch(() => {});
} finally {
  await writeFile(path.join(OUT, 'report.json'), JSON.stringify(results, null, 2));
  await browser.close().catch(() => {});
}
const failed = results.filter(r => !r.ok).length;
console.log(`\n結果: ${results.length - failed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
