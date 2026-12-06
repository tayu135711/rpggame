// オアシス案内刷新の目視確認 (2026/12/06): 縦持ちで
//  ① 新規開始→島→出航カットシーン経由でオアシス到着→「今日の案内」が自動で開く
//  ② フィールドに光の柱の目印が立つ
//  ③ 入口看板の近くで目的と状態が読める
// をスクリーンショットする。dist/ を配信して playwright で開く。
// 使い方: npm run build のあと node scripts/e2e-oasis-guide.mjs
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'e2e-report', 'oasis-guide');
fs.mkdirSync(outDir, { recursive: true });
const PORT = 8931;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`;
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitIslandControllable(page, timeoutMs = 300000) {
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > timeoutMs) throw new Error('島で動けるようにならない');
    const s = await page.evaluate(() => ({
      cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
      overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
    }));
    if (s.dlg) {
      await page.evaluate(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
      await sleep(120);
      continue;
    }
    if (!s.cut && s.island && s.overlay) break;
    await sleep(400);
  }
  await sleep(800);
}

try {
  await sleep(800);
  const browser = await chromium.launch({
    executablePath: CHROME,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
  });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 300)));
  page.on('console', (m) => { if (m.type() === 'error') console.log('[console.error]', m.text().slice(0, 300)); });
  await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'load', timeout: 120000 });

  /* ===== 1. 新規開始 → 島 ===== */
  await page.waitForSelector('#btn-title-new', { state: 'visible', timeout: 60000 });
  await page.evaluate(() => document.getElementById('btn-title-new').click());
  for (let i = 0; i < 20; i++) {
    const st = await page.evaluate(() => ({
      confirm: window.confirmDialogOpen === true,
      appearance: document.getElementById('appearance-modal')?.classList.contains('show'),
    }));
    if (st.appearance) break;
    if (st.confirm) { await page.evaluate(() => document.getElementById('btn-generic-confirm-yes').click()); break; }
    await sleep(500);
  }
  await page.waitForSelector('#btn-appearance-start', { state: 'visible', timeout: 60000 });
  await page.evaluate(() => document.getElementById('btn-appearance-start').click());
  await waitIslandControllable(page);
  console.log('[ok] 島に到着');

  // ログインボーナスが開いていれば閉じる
  await page.evaluate(() => { const b = document.getElementById('btn-login-bonus-close'); if (b) b.click(); });
  await sleep(500);

  /* ===== 2. 進行状態を仕込む (全イベント解放済みの状態) ===== */
  await page.evaluate(() => {
    storyFlags.seenTakeoIslandTutorial = true;
    storyFlags.metTakeo = true;
    storyFlags.drawnFirstAlly = true;
    if (typeof party !== 'undefined' && party.length === 0 && typeof deserializeMonster === 'function') {
      const t = ENEMY_TYPES.find((x) => x && x.name);
      const m = deserializeMonster({ typeName: t.name, hp: 60, maxHp: 60, atk: 12, level: 5, exp: 0, rarity: 3, mp: 30, maxMp: 30, evolved: false, freshnessElapsedMs: 0, equips: { '頭': null, '服': null, '足': null } }, () => null);
      if (m) party.push(m);
    }
    window.restoreEventGardenSaveState({
      bossCleared: true, wreckClears: 1, warehouseClears: 1,
      piratesDefeated: 8, claimedMilestones: [8],
    });
    saveGame(false);
  });
  await sleep(400);

  /* ===== 3. 出航カットシーン経由でオアシスへ ===== */
  await page.evaluate(() => window.playDepartureCutscene(window.setupEventStageGarden));
  // 初回会話を送り切る
  for (let i = 0; i < 120; i++) {
    const s = await page.evaluate(() => ({
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      guide: (() => { const m = document.getElementById('oasis-guide-modal'); return !!m && m.style.display !== 'none'; })(),
    }));
    if (s.guide) break;
    if (s.dlg) await page.evaluate(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
    await sleep(250);
  }
  const guideShown = await page.evaluate(() => {
    const m = document.getElementById('oasis-guide-modal');
    return !!m && m.style.display !== 'none';
  });
  console.log('[guide] 自動表示:', guideShown);
  await sleep(600);
  await page.screenshot({ path: path.join(outDir, '01-guide-card.png') });
  console.log('[shot] 01-guide-card.png');

  /* ===== 4. カードを閉じてフィールド (光の柱) ===== */
  await page.evaluate(() => document.getElementById('btn-oasis-guide-close').click());
  await sleep(400);
  // 場面が安定するまで状態を観察する (タイトル画面に戻っていないことの確認込み)
  for (let i = 0; i < 8; i++) {
    const st = await page.evaluate(() => ({
      mode: window.currentMapMode,
      title: (() => { const t = document.getElementById('title-screen'); return !!t && getComputedStyle(t).display !== 'none'; })(),
      cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
    }));
    console.log('[state]', JSON.stringify(st));
    if (st.mode === 'eventGarden' && !st.title && !st.cut) break;
    await sleep(1000);
  }
  await page.evaluate(() => { if (window.player) window.player.position.set(0, 0, 8.8); });
  await sleep(1200);
  await page.screenshot({ path: path.join(outDir, '02-field-markers.png') });
  console.log('[shot] 02-field-markers.png');

  /* ===== 5. 入口看板の近く (難破船は右奥) ===== */
  await page.evaluate(() => { if (window.player) window.player.position.set(8.3, 0, -5.2); });
  await sleep(1200);
  await page.screenshot({ path: path.join(outDir, '03-entrance-sign.png') });
  console.log('[shot] 03-entrance-sign.png');

  /* ===== 6. 看板から開き直したカードの中身 ===== */
  const reopened = await page.evaluate(() => {
    window.openOasisGuideCard();
    const m = document.getElementById('oasis-guide-modal');
    const list = document.getElementById('oasis-guide-list');
    return { shown: !!m && m.style.display !== 'none', items: list ? list.children.length : 0,
      text: list ? list.textContent.replace(/\s+/g, ' ').slice(0, 500) : '' };
  });
  console.log('[guide] 再表示:', JSON.stringify(reopened));
  await browser.close();
} finally {
  server.kill();
}
console.log('done ->', outDir);
