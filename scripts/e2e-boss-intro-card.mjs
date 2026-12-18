#!/usr/bin/env node
/* ボス登場カードの実ブラウザ確認 (2026/12/18 追加)。
   使い方: npm run build && (dist配信) node scripts/e2e-boss-intro-card.mjs [URL]
   E2E_VIEWPORT=740x360 でスマホ横持ち相当。
   E2E_SCENARIO=flow-first|card-short-skip|card-reduced。npm test には含めない。 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const [VW, VH] = (process.env.E2E_VIEWPORT || '1280x720').split('x').map(Number);
const SCENARIO = process.env.E2E_SCENARIO || 'flow-first';
const OUT = path.join(ROOT, 'e2e-report', `boss-intro-card-${SCENARIO}-${VW}x${VH}`);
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
  args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage', '--no-sandbox'],
});
const ctx = await browser.newContext({
  viewport: { width: VW, height: VH }, serviceWorkers: 'block',
  reducedMotion: SCENARIO === 'card-reduced' ? 'reduce' : 'no-preference',
});
await ctx.addInitScript(() => {
  try {
    localStorage.removeItem('capture-rpg_save_v1');
    localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({ renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 30 }));
  } catch (e) {}
});
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('[pageerror]', String(e && e.message || e).slice(0, 300)));
page.on('crash', () => console.log('[page crash]'));
const shot = async (name) => { try { await page.screenshot({ path: path.join(OUT, name + '.png'), timeout: 45000 }); } catch (e) { console.log(`(screenshot ${name} skipped)`); } };
const safeEval = async (fn, arg) => {
  for (let i = 0; i < 30; i++) {
    try { return await page.evaluate(fn, arg); }
    catch (e) {
      console.log('[eval retry]', String(e && e.message || e).slice(0, 200)); if (!/destroyed|navigation|context/i.test(String(e && e.message || e))) throw e;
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
const cardState = () => safeEval(() => {
  const el = document.getElementById('boss-intro-card');
  const op = (id) => {
    const e = document.getElementById(id);
    return e ? Number(getComputedStyle(e).opacity) : -1;
  };
  return {
    show: !!el && el.classList.contains('show'),
    short: !!el && el.classList.contains('short'),
    reduced: !!el && el.classList.contains('reduced'),
    name: document.getElementById('boss-intro-card-name')?.textContent || '',
    title: document.getElementById('boss-intro-card-title')?.textContent || '',
    quote: document.getElementById('boss-intro-card-quote')?.textContent || '',
    nameOpacity: op('boss-intro-card-name'),
    titleOpacity: op('boss-intro-card-title'),
    quoteOpacity: op('boss-intro-card-quote'),
    faceOpacity: op('boss-intro-card-face'),
    faceShown: !!el && !el.classList.contains('no-face')
      && (document.getElementById('boss-intro-card-face-img')?.getAttribute('src') || '').startsWith('data:image'),
    dialogue: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
    battle: typeof battleState !== 'undefined' && !!battleState,
  };
});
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

  if (SCENARIO === 'card-short-skip' || SCENARIO === 'card-reduced') {
    // カード単体: 再戦(短い)+タップで飛ばす / 動きを減らす設定
    await safeEval(() => {
      window.__cardDone = false;
      const text = window.getBossIntroCard(11);
      const bossType = (window.ENEMY_TYPES || []).find((t) => t.name === 'おにぎりロード');
      const iconUrl = bossType && typeof window.getMonsterTypeIconUrl === 'function'
        ? window.getMonsterTypeIconUrl(bossType, false) : '';
      window.showBossIntroCard(
        { name: 'おにぎりロード', title: text.title, quote: text.quote, iconUrl },
        { short: true },
        () => { window.__cardDone = true; });
    });
    await sleep(700);
    let st = await cardState();
    check('card-shown', st.show && st.name === 'おにぎりロード' && st.title.length > 0 && st.quote.length > 0, JSON.stringify(st));
    check('card-short', st.short === true, JSON.stringify(st));
    check('card-face-icon', st.faceShown === true && st.faceOpacity > 0.9, JSON.stringify(st));
    if (SCENARIO === 'card-reduced') {
      check('card-reduced-class', st.reduced === true, JSON.stringify(st));
      check('card-reduced-visible', st.nameOpacity === 1 && st.titleOpacity === 1 && st.quoteOpacity === 1, JSON.stringify(st));
    }
    await shot('01-card');
    // タップで飛ばす
    await page.mouse.click(VW / 2, VH / 2).catch(() => {});
    await sleep(500);
    st = await cardState();
    const done = await safeEval(() => window.__cardDone === true);
    check('card-tap-skip', done === true, JSON.stringify(st));
    await shot('02-after-skip');
  } else {
    // 実フロー: 初回会話(フィールド)→登場カード→戦闘開始
    const prepared = await safeEval(() => {
      storyFlags.seenTakeoIslandTutorial = true;
      storyFlags.metTakeo = true;
      storyFlags.drawnFirstAlly = true;
      delete storyFlags.seenBossIntro_stage1;
      if (typeof closeIslandOverlay === 'function') closeIslandOverlay();
      setupStage1Floor2();
      return typeof bossGate !== 'undefined' && !!bossGate;
    });
    check('prepared-stage1-floor2', prepared === true); console.log('prepared');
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
    for (let i = 0; i < 60; i++) {
      const s = await safeEval(() => ({
        confirm: window.confirmDialogOpen === true,
        open: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      }));
      if (s.confirm) break;
      if (s.open) await safeEval(() => window.advanceDialogue());
      await sleep(500);
    }
    console.log('gate confirm loop done'); await safeEval(() => document.getElementById('btn-generic-confirm-yes')?.click()); console.log('clicked yes');
    await sleep(2500);
    await safeEval(() => {
      const b = (typeof enemies !== 'undefined') ? enemies.find((e) => e.isBoss && e.alive) : null;
      if (b && b.mesh) player.position.set(b.mesh.position.x, 0, b.mesh.position.z + 3.2);
    });
    // 初回会話を送り切る(選択肢は先頭を選ぶ)。カードが出たら止める
    let st = null;
    let sawDialogue = false; console.log('approached boss, advancing dialogue');
    for (let i = 0; i < 240; i++) {
      st = await cardState();
      if (st.show) break;
      if (st.dialogue) {
        sawDialogue = true;
        const clicked = await safeEval(() => {
          const btns = [...document.querySelectorAll('#dialogue-choices button, .dialogue-choice-btn')]
            .filter((b) => b.offsetParent !== null);
          if (btns.length) { btns[0].click(); return true; }
          return false;
        });
        if (!clicked) await safeEval(() => window.advanceDialogue());
      }
      await sleep(350);
    }
    check('first-dialogue-happened', sawDialogue === true);
    check('card-after-dialogue', !!st && st.show && st.name === 'バースデーケーキ王', JSON.stringify(st));
    check('card-first-not-short', !!st && st.short === false, JSON.stringify(st));
    check('card-title-quote', !!st && st.title === '祝われなかった誕生日の主役' && st.quote.includes('余の眠りを妨げる'), JSON.stringify(st));
    await sleep(900);
    st = await cardState();
    check('card-all-visible', !!st && st.nameOpacity > 0.9 && st.titleOpacity > 0.9 && st.quoteOpacity > 0.9, JSON.stringify(st));
    check('card-face-icon', !!st && st.faceShown === true && st.faceOpacity > 0.9, JSON.stringify(st));
    await shot('01-card-first');
    // カードが終わって戦闘が始まる(キーで飛ばしてもよいが、自然終了を待つ)
    for (let i = 0; i < 60; i++) {
      st = await cardState();
      if (!st.show && st.battle) break;
      await sleep(500);
    }
    check('battle-after-card', !!st && !st.show && st.battle === true, JSON.stringify(st));
    await sleep(1500);
    await shot('02-battle');
  }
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
