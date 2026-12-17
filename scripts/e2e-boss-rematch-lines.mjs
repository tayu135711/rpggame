#!/usr/bin/env node
/* ボス再戦セリフの実ブラウザ確認 (2026/12/17 追加)。
   使い方: npm run build && node scripts/e2e-boss-rematch-lines.mjs [URL]
   E2E_VIEWPORT=740x360 でスマホ横持ち相当。npm test には含めない。 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const [VW, VH] = (process.env.E2E_VIEWPORT || '1280x720').split('x').map(Number);
const OUT = path.join(ROOT, 'e2e-report', `boss-rematch-lines-${VW}x${VH}`);
const BASE = process.argv[2] || 'http://localhost:8933/';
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
const ctx = await browser.newContext({ viewport: { width: VW, height: VH }, serviceWorkers: 'block', reducedMotion: 'reduce' });
await ctx.addInitScript(() => {
  try {
    localStorage.removeItem('capture-rpg_save_v1');
    localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({ renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 30 }));
  } catch (e) {}
});
const page = await ctx.newPage();
const shot = async (name) => { try { await page.screenshot({ path: path.join(OUT, name + '.png'), timeout: 90000 }); } catch (e) { console.log(`(screenshot ${name} skipped)`); } };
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
const dialogueState = () => safeEval(() => ({
  open: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
  name: document.getElementById('dialogue-name')?.textContent || '',
  text: document.getElementById('dialogue-text')?.textContent || '',
  confirm: window.confirmDialogOpen === true,
  battle: typeof battleState !== 'undefined' && !!battleState,
  view: window.__bossDialogueStaging ? window.__bossDialogueStaging.view : null,
}));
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
  await safeEval(() => {
    const input = document.querySelector('#appearance-modal input[type="text"], #player-name-input');
    if (input) { input.value = 'てすと'; input.dispatchEvent(new Event('input', { bubbles: true })); }
  });
  await page.evaluate(() => document.getElementById('btn-appearance-start').click());
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > 300000) throw new Error('導入が終わらない');
    const s = await safeEval(() => ({
      cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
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
  // 一度倒した状態にしてステージ1の2階へ
  const prepared = await safeEval(() => {
    storyFlags.seenTakeoIslandTutorial = true;
    storyFlags.metTakeo = true;
    storyFlags.drawnFirstAlly = true;
    storyFlags.seenBossIntro_stage1 = true;
    loreBossDefeatCounts['バースデーケーキ王'] = 1;
    if (typeof closeIslandOverlay === 'function') closeIslandOverlay();
    setupStage1Floor2();
    return typeof bossGate !== 'undefined' && !!bossGate;
  });
  check('prepared-stage1-floor2', prepared === true);
  await sleep(1500);
  await safeEval(() => {
    for (let i = 0; i < 30 && typeof dialogueOpen !== 'undefined' && dialogueOpen; i++) {
      if (typeof dialogueQueue !== 'undefined') dialogueQueue.length = 0;
      if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
    }
    document.querySelectorAll('.modal-overlay, .game-modal').forEach((el) => { if (el instanceof HTMLElement) el.style.display = 'none'; });
    if (typeof enemies !== 'undefined') enemies.forEach((e) => { if (!e.isBoss) { e.alive = false; if (e.mesh) e.mesh.visible = false; } });
    if (typeof bossGate !== 'undefined' && bossGate && bossGate.x !== null) {
      bossGate.promptAnswered = false;
      player.position.set(bossGate.x, 0, bossGate.z + 1.7);
      player.rotation.y = Math.PI;
    }
  });
  // ゲート確認で「はい」→ボスのフィールドへ
  for (let i = 0; i < 60; i++) {
    const st0 = await dialogueState();
    if (st0.confirm) break;
    if (st0.open) await safeEval(() => window.advanceDialogue());
    await sleep(500);
  }
  await safeEval(() => document.getElementById('btn-generic-confirm-yes')?.click());
  await sleep(2500);
  // ボスの近くへ寄って再戦セリフを開く
  await safeEval(() => {
    const b = (typeof enemies !== 'undefined') ? enemies.find((e) => e.isBoss && e.alive) : null;
    if (b && b.mesh) player.position.set(b.mesh.position.x, 0, b.mesh.position.z + 3.2);
  });
  let st = null;
  for (let i = 0; i < 120; i++) {
    st = await dialogueState();
    if (st.open && st.name === 'バースデーケーキ王' && st.text.includes('また来たのか')) break;
    // ステージ開始の独り言など、再戦セリフ以外の会話は送る
    // (ボスの行は文字送りが終わるまで送らない)
    if (st.open && st.name !== 'バースデーケーキ王') await safeEval(() => window.advanceDialogue());
    await sleep(500);
  }
  check('rematch-boss-line', !!st && st.open && st.name === 'バースデーケーキ王' && st.text.includes('また来たのか'), JSON.stringify(st));
  await sleep(1600);
  await shot('01-rematch-boss-line');
  await safeEval(() => window.advanceDialogue());
  await sleep(1200);
  st = await dialogueState();
  check('rematch-player-line', !!st && st.name === 'あなた', JSON.stringify(st));
  await shot('02-rematch-player-line');
  await safeEval(() => window.advanceDialogue());
  for (let i = 0; i < 40; i++) {
    st = await dialogueState();
    if (st.battle) break;
    if (st.open) await safeEval(() => window.advanceDialogue());
    await sleep(500);
  }
  check('battle-after-rematch', !!st && st.battle === true, JSON.stringify(st));
  await sleep(800);
  await shot('03-battle');
} catch (e) {
  check('script-completed', false, String(e && e.message || e));
  await shot('error').catch(() => {});
} finally {
  await writeFile(path.join(OUT, 'report.json'), JSON.stringify(results, null, 2));
  await browser.close().catch(() => {});
  const failed = results.filter(r => !r.ok).length;
  console.log(`\n結果: ${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
