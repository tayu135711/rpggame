#!/usr/bin/env node
/* =========================================================
   イベント106「証拠で解く栄養村」実ブラウザ確認 (2026/12/17 追加)
   使い方: node scripts/e2e-event-nutrition-trial.mjs [URL]
           E2E_VIEWPORT=740x360 でスマホ横持ち相当
   内容: 新規開始→島到達後、ステージ7クリア状態にしてイベントタブから
     106へ出発し、証言→証拠集め→間違い→正解→報酬まで実クリックで進める。
     各画面がスクロールなしで画面内に収まることも確認する。
   出力: e2e-report/event-nutrition-trial-<viewport>/ にスクリーンショットと report.json
   ========================================================= */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const [VW, VH] = (process.env.E2E_VIEWPORT || '1280x720').split('x').map(Number);
const OUT = path.join(ROOT, 'e2e-report', `event-nutrition-trial-${VW}x${VH}`);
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
const ctx = await browser.newContext({ viewport: { width: VW, height: VH }, serviceWorkers: 'block', reducedMotion: 'reduce' });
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
// 2026/12/25追随(周Y): 証拠集めは3D探索になり、旧2Dの場所要素
// ([data-nt-spot] / .nt-field-hall)は無くなった。移動はフィールドの
// タップ(行きたい場所の%座標)で行う現行操作に合わせ、証拠の配置
// (event-stage.ts FIELD_SPOTS)と集会所前の座標をタップする。
const clickFieldAt = async (xPct, yPct) => {
  const box = await safeEval(() => {
    const el = document.querySelector('[data-nt-field]');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return null;
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  });
  if (!box) return false;
  await page.mouse.click(box.x + (box.w * xPct) / 100, box.y + (box.h * yPct) / 100).catch(() => {});
  return true;
};
const FIELD_SPOTS = [{ x: 16, y: 34 }, { x: 84, y: 34 }, { x: 16, y: 76 }];
const overlayState = () => safeEval(() => {
  const box = document.querySelector('.nutrition-trial-box');
  if (!box) return null;
  const r = box.getBoundingClientRect();
  return {
    text: box.textContent || '',
    fits: r.top >= -1 && r.left >= -1 && r.bottom <= window.innerHeight + 1 && r.right <= window.innerWidth + 1,
    noScroll: box.scrollHeight <= box.clientHeight + 1,
  };
});

// 2026/12/25(周Y): DOMに文字があるだけでは不十分。全画面3Dの裏に
// 隠れていないことを、要素中心の最前面要素で確かめる。
const isOnTopInViewport = (selector) => safeEval((sel) => {
  const el = document.querySelector(sel);
  if (!el) return false;
  const r = el.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return false;
  if (r.top < 0 || r.left < 0 || r.bottom > window.innerHeight || r.right > window.innerWidth) return false;
  const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return !!top && (top === el || el.contains(top));
}, selector);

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
  // 名前必須のため入力してから開始する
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

  // ステージ7クリア状態にして、イベントタブを開く
  const prepared = await safeEval(() => {
    const st8 = (window.STAGES || []).find(s => s.no === 8);
    if (st8) st8.unlocked = true;
    if (typeof openedChestIds !== 'undefined') openedChestIds.add('stage-cleared:7');
    if (typeof stamina !== 'undefined' && stamina < 1) stamina = 3;
    if (typeof openStageSelectScreen === 'function') openStageSelectScreen();
    return !!st8;
  });
  check('prepared', prepared === true);
  await sleep(800);
  await clickCenter('#tab-stage-event');
  await sleep(800);
  await shot('01-event-tab');
  const cardClicked = await safeEval(() => {
    const cards = [...document.querySelectorAll('.direct-event-stage')];
    const card = cards.find(c => (c.textContent || '').includes('証拠で解く栄養村'));
    if (!card) return false;
    card.click();
    return true;
  });
  check('card-106-exists', cardClicked === true);
  await sleep(600);
  await shot('02-event-detail');
  const depart = await safeEval(() => {
    const btn = document.getElementById('btn-depart');
    return btn ? { disabled: btn.disabled, text: btn.textContent } : null;
  });
  check('depart-enabled', !!depart && depart.disabled === false, JSON.stringify(depart));
  const coinsBefore = await safeEval(() => (typeof coins !== 'undefined' ? coins : window.coins));
  await clickCenter('#btn-depart');
  await sleep(1000);

  let state = await overlayState();
  check('intro-opens', !!state && state.text.includes('プリンが冷蔵庫の前で倒れていた'), state ? '' : 'no overlay');
  check('intro-fits-no-scroll', !!state && state.fits && state.noScroll, JSON.stringify(state && { fits: state.fits, noScroll: state.noScroll }));
  // 夜間点検: イベント表示中は裏の島が歩かないこと(オーバーレイ検出に載ること)
  const islandBefore = await safeEval(() => (typeof islandPlayer !== 'undefined' && islandPlayer)
    ? { x: islandPlayer.position.x, z: islandPlayer.position.z } : null);
  check('overlay-detected-as-modal', await safeEval(() =>
    typeof window.isAnyOverlayVisible === 'function' && window.isAnyOverlayVisible()) === true);
  await page.keyboard.down('w');
  await sleep(1500);
  await page.keyboard.up('w');
  await sleep(300);
  const islandDuring = await safeEval(() => (typeof islandPlayer !== 'undefined' && islandPlayer)
    ? { x: islandPlayer.position.x, z: islandPlayer.position.z } : null);
  check('island-does-not-move-behind-event',
    !!islandBefore && !!islandDuring
      && Math.hypot(islandDuring.x - islandBefore.x, islandDuring.z - islandBefore.z) < 0.05,
    JSON.stringify({ islandBefore, islandDuring }));
  await shot('03-intro');
  await clickCenter('[data-nt-action="to-testimonies"]');
  await sleep(500);
  state = await overlayState();
  check('act1-testimony-opens', !!state && state.text.includes('第1幕') && state.text.includes('賞味期限'));
  check('testimony-fits-no-scroll', !!state && state.fits && state.noScroll, JSON.stringify(state && { fits: state.fits, noScroll: state.noScroll }));
  await clickCenter('[data-nt-action="detail"][data-nt-id="2"]');
  await sleep(400);
  state = await overlayState();
  check('detail-hearing', !!state && state.text.includes('すぐ食中毒になるんでしょ'));
  await shot('03-testimony');

  const actsFlow = [
    { evidence: ['label', 'fridge', 'trivia'], wrong: 'fridge', wrongText: '冷蔵庫の話', correct: 'label', shotPrefix: 'act1' },
    { evidence: ['temp', 'packed', 'dex'], wrong: 'packed', wrongText: '詰め込みは気になる', correct: 'temp', shotPrefix: 'act2' },
    { evidence: ['opened', 'forgotten', 'fridge'], wrong: 'forgotten', wrongText: '忘れものは見つけた', correct: 'opened', shotPrefix: 'act3' },
  ];
  for (let actIdx = 0; actIdx < actsFlow.length; actIdx++) {
    const flow = actsFlow[actIdx];
    await clickCenter('[data-nt-action="to-evidence"]');
    await sleep(500);
    for (let evIdx = 0; evIdx < flow.evidence.length; evIdx++) {
      const id = flow.evidence[evIdx];
      // フィールドを歩いて証拠の場所へ行き、近づいたら調べる
      const spot = FIELD_SPOTS[evIdx % FIELD_SPOTS.length];
      await clickFieldAt(spot.x, spot.y);
      let promptReady = false;
      for (let wait = 0; wait < 80 && !promptReady; wait++) {
        await sleep(300);
        promptReady = await safeEval((spotId) =>
          !!document.querySelector(`[data-nt-prompt] [data-nt-action="collect"][data-nt-id="${spotId}"]`), id);
      }
      check(`${flow.shotPrefix}-walk-to-${id}`, promptReady === true);
      await clickCenter(`[data-nt-prompt] [data-nt-action="collect"][data-nt-id="${id}"]`);
      await sleep(400);
      // 証拠発見画面から探索へ戻る(現行の「つづける」ボタン)
      await clickCenter('[data-nt-action="to-evidence"]');
      await sleep(400);
    }
    state = await overlayState();
    check(`${flow.shotPrefix}-evidence-collected`, !!state && state.text.includes('3/3'));
    check(`${flow.shotPrefix}-evidence-fits-no-scroll`, !!state && state.fits && state.noScroll, JSON.stringify(state && { fits: state.fits, noScroll: state.noScroll }));
    if (actIdx === 0) await shot('04-evidence');
    await shot(`${flow.shotPrefix}-evidence`);

    // 集会所へ歩いて戻る(集会所の前=フィールド中央上部をタップ)
    await clickFieldAt(50, 26);
    let hallReady = false;
    for (let wait = 0; wait < 80 && !hallReady; wait++) {
      await sleep(300);
      hallReady = await safeEval(() =>
        !!document.querySelector('[data-nt-prompt] [data-nt-action="to-confront"]'));
    }
    check(`${flow.shotPrefix}-walk-back-to-hall`, hallReady === true);
    await clickCenter('[data-nt-prompt] [data-nt-action="to-confront"]');
    await sleep(500);
    state = await overlayState();
    check(`${flow.shotPrefix}-confront-opens`, !!state && state.text.includes('証拠と合わない'));
    if (actIdx === 0) await shot('05-confront');
    await shot(`${flow.shotPrefix}-confront`);

    await clickCenter(`[data-nt-action="present"][data-nt-id="${flow.wrong}"]`);
    await sleep(500);
    state = await overlayState();
    check(`${flow.shotPrefix}-wrong-reaction-and-retry`, !!state && state.text.includes(flow.wrongText) && state.text.includes('どの証拠を突きつける'));
    check(`${flow.shotPrefix}-confront-fits-no-scroll`, !!state && state.fits && state.noScroll, JSON.stringify(state && { fits: state.fits, noScroll: state.noScroll }));
    if (actIdx === 0) await shot('06-confront-wrong');

    await clickCenter(`[data-nt-action="present"][data-nt-id="${flow.correct}"]`);
    await sleep(700);
    state = await overlayState();
    if (actIdx < actsFlow.length - 1) {
      check(`${flow.shotPrefix}-testimony-rewritten`, !!state && state.text.includes('証言が書き換わった'));
      check(`${flow.shotPrefix}-rewrite-note-visible`, await isOnTopInViewport('.nt-fullscreen .nutrition-trial-body > .nutrition-trial-note'));
      check(`${flow.shotPrefix}-actclear-fits-no-scroll`, !!state && state.fits && state.noScroll, JSON.stringify(state && { fits: state.fits, noScroll: state.noScroll }));
      await shot(`${flow.shotPrefix}-actclear`);
      await clickCenter('[data-nt-action="next-act"]');
      await sleep(500);
      state = await overlayState();
      check(`act${actIdx + 2}-testimony-opens`, !!state && state.text.includes(`第${actIdx + 2}幕`));
      await shot(`act${actIdx + 2}-testimony`);
    } else {
      check('resolved-with-reward', !!state && state.text.includes('事件解決') && state.text.includes('コイン'));
      check('resolved-rewards-visible', await isOnTopInViewport('.nt-fullscreen .nutrition-trial-body > .nutrition-trial-rewards'));
      check('resolved-fits-no-scroll', !!state && state.fits && state.noScroll, JSON.stringify(state && { fits: state.fits, noScroll: state.noScroll }));
      await shot('07-resolved-reward');
    }
  }

  const after = await safeEval(() => ({
    coins: typeof coins !== 'undefined' ? coins : window.coins,
    clears: typeof getEventGardenSaveState === 'function' ? getEventGardenSaveState().nutritionTrialClears : null,
  }));
  check('coins-granted', after.coins > coinsBefore, `${coinsBefore} -> ${after.coins}`);
  check('clear-recorded', after.clears === 1, JSON.stringify(after));

  await clickCenter('[data-nt-action="finish"]');
  await sleep(600);
  state = await overlayState();
  check('overlay-closes-to-island', state === null);
  await shot('08-back-to-island');
} catch (e) {
  check('script-completed', false, String(e && e.message || e));
  await shot('error').catch(() => {});
} finally {
  await writeFile(path.join(OUT, 'report.json'), JSON.stringify(results, null, 2));
  await browser.close().catch(() => {});
}
const failed = results.filter(r => !r.ok).length;
console.log(`\n結果: ${results.length - failed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
