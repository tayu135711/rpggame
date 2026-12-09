#!/usr/bin/env node
/* =========================================================
   全図鑑達成報酬の実機相当チェック (2026/12/08 追加)
   使い方: npm run build && node scripts/e2e-dex-complete-check.mjs
   内容: 新規開始→島到達後、捕獲可能種を全部集めた状態を仕込み、
     1) コンプリート判定・図鑑台付与・達成日
     2) 図鑑画面の金枠バナー・称号・捕獲分母(満タン表示)
     3) 島に図鑑台を飾って調べる→BGMジュークボックス再生→島の曲へ復帰
     4) お祝いシーン(3トーン選択肢つき)を最後まで送る
   出力: e2e-report/dex-complete/ にスクリーンショットと report.json
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'dex-complete');
let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch { console.error('playwright-core が見つかりません。'); process.exit(2); }
if (!existsSync(path.join(DIST, 'index.html'))) { console.error('dist/ がありません。先に npm run build を実行してください。'); process.exit(2); }

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.bin': 'application/octet-stream', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.normalize(path.join(DIST, p));
    if (!file.startsWith(DIST)) { res.writeHead(403).end(); return; }
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' }).end(data);
  } catch { res.writeHead(404).end('not found'); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/`;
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
    localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({ renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 30 }));
  } catch (e) { /* 保存できない環境では既定のまま */ }
});
const page = await ctx.newPage();
const shot = async (name) => { await page.screenshot({ path: path.join(OUT, name + '.png') }); };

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

try {
  await page.goto(BASE + 'index.html', { waitUntil: 'domcontentloaded', timeout: 120000 });
  const waitShown = async (id, ms = 180000) => {
    await page.waitForFunction((elId) => {
      const el = document.getElementById(elId);
      if (!el) return false;
      const c = getComputedStyle(el); const r = el.getBoundingClientRect();
      return c.display !== 'none' && c.visibility !== 'hidden' && r.width > 0 && r.height > 0;
    }, id, { timeout: ms, polling: 500 });
  };
  await waitShown('title-tap-start');
  // evaluate の click() では反応しないことがあるため、実マウスクリックを繰り返す
  {
    const t0 = Date.now();
    for (;;) {
      const box = await safeEval(() => {
        const el = document.getElementById('title-tap-start');
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      });
      if (box) await page.mouse.click(box.x, box.y).catch(() => {});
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
  // ログインボーナス・お知らせを閉じる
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

  // 捕獲可能種を全部集めた状態を仕込む
  const seed = await page.evaluate(() => {
    ENEMY_TYPES.filter(t => t && t.name).forEach(t => discoveredMonsters.add(t.name));
    ENEMY_TYPES.filter(t => t && t.name && !t.uncatchable).forEach(t => caughtMonsters.add(t.name));
    storyFlags.sweetPotatoJoined = true;
    checkDexMilestones();
    return {
      total: getDexCapturableTotal(),
      caught: getDexCaughtCapturableCount(),
      complete: isDexComplete(),
      completedAt: dexCompletedAt,
      standOwned: (decorationInventory.dexstand || 0),
      pending: !!storyFlags.dexCompleteCelebrationPending,
    };
  });
  check('seed-complete', seed.complete && seed.caught === seed.total, JSON.stringify(seed));
  check('seed-stand-granted', seed.standOwned === 1, `standOwned=${seed.standOwned}`);
  check('seed-date', /^\d{4}-\d{2}-\d{2}$/.test(seed.completedAt || ''), seed.completedAt);
  check('seed-celebration-pending', seed.pending === true);

  // 図鑑画面
  await page.evaluate(() => openDexModal());
  await sleep(800);
  const dexUi = await page.evaluate(() => ({
    progress: document.getElementById('dex-progress-count')?.textContent || '',
    banner: document.getElementById('dex-reward-banner')?.textContent || '',
    goldFrame: document.getElementById('dex-box')?.classList.contains('dex-complete-frame') || false,
  }));
  const caughtMatch = dexUi.progress.match(/弁当につめた (\d+)\/(\d+)/);
  check('dex-progress-full', !!caughtMatch && caughtMatch[1] === caughtMatch[2] && Number(caughtMatch[2]) > 0, dexUi.progress);
  check('dex-banner', dexUi.banner.includes('ずかんコンプリート') && dexUi.banner.includes('図鑑マスター'), dexUi.banner.slice(0, 80));
  check('dex-gold-frame', dexUi.goldFrame === true);
  await shot('dex-complete');
  await page.evaluate(() => document.getElementById('btn-dex-close')?.click());
  await sleep(400);

  // 図鑑台を飾って近づく
  await page.evaluate(() => {
    // じゆう配置でプレイヤーの近くに置く(固定スポットは島フェーズ解放が要るため)
    freeDecorations.push({ id: 'e2e-dexstand', itemKey: 'dexstand', x: 1.6, z: 5.2, rotation: 0 });
    decorationInventory.dexstand = 0;
    if (typeof rebuildIslandDecorationsFromState === 'function') rebuildIslandDecorationsFromState();
    islandPlayer.position.set(0.4, 0, 5.2);
    islandPlayer.rotation.y = Math.PI / 2;
  });
  await sleep(1500);
  const hintVisible = await page.evaluate(() => {
    const h = document.getElementById('dexstand-talk-hint');
    return !!h && getComputedStyle(h).display !== 'none';
  });
  check('dexstand-hint', hintVisible === true);
  await shot('island-dexstand');

  // 調べる→ジュークボックス
  await page.keyboard.press('z');
  await sleep(800);
  const modalOpen = await page.evaluate(() => {
    const m = document.getElementById('dexstand-modal');
    return !!m && getComputedStyle(m).display !== 'none';
  });
  check('dexstand-modal-open', modalOpen === true);
  await shot('dexstand-jukebox');
  const played = await page.evaluate(() => {
    const btns = [...document.querySelectorAll('.dexstand-track-btn')];
    const target = btns.find(b => b.textContent.includes('ボス戦・その1')) || btns[0];
    target?.click();
    return { count: btns.length, label: target?.textContent || '' };
  });
  await sleep(1500);
  const playing = await page.evaluate(() => ({
    marked: !!document.querySelector('.dexstand-track-btn.is-playing'),
    anyPlaying: ['bgm-player', 'bgm-player-2'].some(id => { const el = document.getElementById(id); return el && !el.paused; }),
  }));
  check('jukebox-play', playing.marked && playing.anyPlaying, JSON.stringify({ ...played, ...playing }));
  await page.evaluate(() => document.getElementById('btn-dexstand-close')?.click());
  await sleep(800);
  const closed = await page.evaluate(() => {
    const m = document.getElementById('dexstand-modal');
    return !!m && getComputedStyle(m).display === 'none';
  });
  check('dexstand-modal-close', closed === true);

  // お祝いシーン
  // 2026/12/09: JSから advanceDialogue() を呼ぶ方式では会話が進まない事象があったため、
  // 実プレイと同じ実入力(会話ボックスのクリック/決定キー)で送る方式に変更した。
  // 公開版での実入力確認では13回の送りで選択肢→終了まで進むことを確認済み。
  await page.evaluate(() => { if (typeof window.checkDexCompleteCelebration === 'function') window.checkDexCompleteCelebration(); });
  await sleep(2000);
  let sawChoice = false;
  const sceneLog = [];
  const t1 = Date.now();
  for (let iter = 0;; iter++) {
    if (Date.now() - t1 > 120000) break;
    const s = await page.evaluate(() => {
      const choiceBtns = [...document.querySelectorAll('.dialogue-choice-btn')];
      const box = document.getElementById('dialogue-box');
      const r = box ? box.getBoundingClientRect() : null;
      return {
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : (window.dialogueOpen || false),
        choiceLabels: choiceBtns.map(b => b.textContent),
        name: document.getElementById('dialogue-name')?.textContent || '',
        text: (document.getElementById('dialogue-text')?.textContent || '').slice(0, 40),
        boxCenter: r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null,
      };
    });
    if (iter % 10 === 0 || s.choiceLabels.length) sceneLog.push({ iter, ...s });
    if (!s.dlg) break;
    if (s.choiceLabels.length) {
      sawChoice = true;
      await shot('celebration-choice');
      const target = page.locator('.dialogue-choice-btn', { hasText: 'まだまだ' }).first();
      if (await target.count()) await target.click();
      else await page.locator('.dialogue-choice-btn').first().click();
      await sleep(400);
      continue;
    }
    if (s.boxCenter) await page.mouse.click(s.boxCenter.x, s.boxCenter.y);
    else await page.keyboard.press('z');
    await sleep(250);
  }
  const afterScene = await page.evaluate(() => ({
    dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : (window.dialogueOpen || false),
    pending: !!storyFlags.dexCompleteCelebrationPending,
    seen: !!storyFlags.seenDexCompleteCelebration,
  }));
  check('celebration-choice-shown', sawChoice === true, JSON.stringify(sceneLog.slice(-6)));
  check('celebration-finished', afterScene.dlg === false && afterScene.pending === false && afterScene.seen === true, JSON.stringify({ ...afterScene, sceneLog: sceneLog.slice(-6) }));
  await shot('island-after-celebration');
} catch (e) {
  check('exception', false, String(e && e.message || e).slice(0, 300));
  await shot('error').catch(() => {});
} finally {
  await writeFile(path.join(OUT, 'report.json'), JSON.stringify(results, null, 2));
  await browser.close();
  server.close();
}
const failed = results.filter(r => !r.ok);
console.log(`\n結果: ${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
