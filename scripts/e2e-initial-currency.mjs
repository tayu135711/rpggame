#!/usr/bin/env node
/* =========================================================
   新規開始時の初期通貨(コイン0・ダイヤ0) 実ブラウザ通し確認 (2026/12/06 追加)

   確認すること:
     - はじめからで島に着いた時点でコイン0・ダイヤ0(チップ表示も0)
     - 前回の所持が残っている状態ではじめから(deleteSave)を呼ぶと0へ戻る
     - 既存セーブ(コイン50・ダイヤ3)はつづきからでそのまま復元される
     - コイン0のままステージ1の村チュートリアルが進む
       (どうぐやは開くだけで課題完了+きずぐすり3個、宝箱課題後はゲートが開く)
   使い方:
     npm run build
     node scripts/e2e-initial-currency.mjs
   出力: e2e-report/initial-currency/ に report.json とスクリーンショット。
   npm test には含めない (ブラウザが必要なため、他の e2e と同じ扱い)。
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'initial-currency');

let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch { console.error('playwright-core が見つかりません。'); process.exit(2); }
if (!existsSync(path.join(DIST, 'index.html'))) { console.error('dist/ がありません。先に npm run build を実行してください。'); process.exit(2); }

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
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
const results = [];
function record(id, ok, detail) {
  results.push({ id, ok, detail });
  console.log(`${ok ? '  [OK]  ' : '  [NG]  '} ${id}: ${detail}`);
}

const browser = await chromium.launch({
  headless: !process.env.E2E_HEADED,
  executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
  args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });

const page = await browser.newPage({ viewport: { width: 844, height: 390 } });
page.on('pageerror', (e) => console.log('  [pageerror]', String(e).slice(0, 200)));

async function shot(name) {
  await page.screenshot({ path: path.join(OUT, name) }).catch(() => {});
}
async function waitFor(fn, timeoutMs, label) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const ok = await page.evaluate(fn).catch(() => false);
    if (ok) return true;
    await sleep(400);
  }
  console.log(`  [timeout] ${label}`);
  return false;
}
async function currency() {
  return page.evaluate(() => ({
    coins: typeof coins !== 'undefined' ? coins : null,
    diamonds: typeof diamonds !== 'undefined' ? diamonds : null,
    coinChip: document.getElementById('coin-count')?.textContent ?? null,
    diamondChip: document.getElementById('diamond-count')?.textContent ?? null,
  })).catch(() => ({ coins: null, diamonds: null, coinChip: null, diamondChip: null }));
}
async function dismissLoginBonus() {
  await page.evaluate(() => {
    const m = document.getElementById('login-bonus-modal');
    if (m && getComputedStyle(m).display !== 'none') document.getElementById('btn-login-bonus-close')?.click();
  }).catch(() => {});
}
async function walkDialogue(maxSteps = 60) {
  for (let i = 0; i < maxSteps; i++) {
    const open = await page.evaluate(() => typeof dialogueOpen !== 'undefined' && !!dialogueOpen).catch(() => false);
    if (!open) return true;
    await page.evaluate(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {});
    await sleep(350);
  }
  return page.evaluate(() => typeof dialogueOpen === 'undefined' || !dialogueOpen).catch(() => false);
}
async function startNewGameToIsland() {
  console.log('  [info] タイトルへ移動');
  await page.goto(BASE, { waitUntil: 'commit', timeout: 120000 }).catch(() => {});
  console.log('  [info] タイトル表示待ち');
  // Service Worker の更新で一度リロードが入るため、ボタンが安定して存在するまで
  // evaluate でポーリングしてからクリックする(waitForSelector は負荷環境で詰まる)。
  let clicked = false;
  for (let attempt = 0; attempt < 40 && !clicked; attempt++) {
    const ready = await page.evaluate(() => document.readyState === 'complete' && !!document.getElementById('btn-title-new')).catch(() => false);
    if (ready) {
      await sleep(2000); // SWリロードをやり過ごす
      const still = await page.evaluate(() => !!document.getElementById('btn-title-new')).catch(() => false);
      if (still) {
        clicked = await page.evaluate(() => { document.getElementById('btn-title-new').click(); return true; }).catch(() => false);
      }
    }
    if (!clicked) await sleep(3000);
  }
  if (!clicked) { await shot('00-title-timeout.png'); return false; }
  console.log('  [info] はじめからを押した');
  // セーブがある場合は確認ダイアログが出る
  for (let i = 0; i < 40; i++) {
    const st = await page.evaluate(() => ({
      confirm: !!document.querySelector('#confirm-dialog:not([hidden]) .confirm-yes, .confirm-dialog .confirm-yes'),
      appearance: !!document.getElementById('appearance-modal')?.classList.contains('show'),
    })).catch(() => ({ confirm: false, appearance: false }));
    if (st.appearance) break;
    if (st.confirm) {
      await page.evaluate(() => document.querySelector('.confirm-yes')?.click()).catch(() => {});
    }
    await sleep(400);
  }
  const shown = await waitFor(() => !!document.getElementById('appearance-modal')?.classList.contains('show'), 300000, 'appearance');
  console.log(`  [info] 見た目選択 shown=${shown}`);
  if (!shown) { await shot('00-appearance-timeout.png'); return false; }
  await page.evaluate(() => document.getElementById('btn-appearance-start').click());
  console.log('  [info] 島へ出発');
  // 漂着カットシーン→島。会話を送りながら操作可能になるまで待つ
  const onIsland = await waitFor(() => {
    const el = document.getElementById('island-overlay') || document.getElementById('island-canvas');
    return !!el && getComputedStyle(el).display !== 'none';
  }, 300000, 'island');
  await sleep(1500);
  await walkDialogue(80);
  await dismissLoginBonus();
  await sleep(500);
  return onIsland;
}

// --- 1. はじめから → 島到着時点で 0/0 ---
const onIsland = await startNewGameToIsland();
record('new-game-island', onIsland, 'タイトル→見た目選択→島へ到達');
await dismissLoginBonus();
await walkDialogue(40);
const c1 = await currency();
record('initial-zero', c1.coins === 0 && c1.diamonds === 0, `島到着直後の所持 (coins=${c1.coins}, diamonds=${c1.diamonds})`);
record('initial-zero-chips', c1.coinChip === '0' && c1.diamondChip === '0', `チップ表示 (coin=${c1.coinChip}, diamond=${c1.diamondChip})`);
await shot('01-island-initial-zero.png');

// --- 2. 前回の所持が残っていても deleteSave で 0 へ戻る ---
const c2 = await page.evaluate(() => {
  coins = 78; diamonds = 5;
  if (typeof updateCurrencyUI === 'function') updateCurrencyUI();
  const before = { coins, diamonds };
  deleteSave();
  return { before, after: { coins, diamonds }, chip: document.getElementById('coin-count')?.textContent };
});
record('delete-save-resets', c2.after.coins === 0 && c2.after.diamonds === 0 && c2.chip === '0',
  `所持あり(${c2.before.coins}/${c2.before.diamonds})→deleteSave→(${c2.after.coins}/${c2.after.diamonds}, chip=${c2.chip})`);

// --- 3. 既存セーブの所持はつづきからでそのまま復元される ---
await page.evaluate(() => {
  coins = 50; diamonds = 3;
  if (typeof saveGame === 'function') saveGame(false);
});
await sleep(500);
await page.reload({ waitUntil: 'commit', timeout: 120000 }).catch(() => {});
for (let attempt = 0; attempt < 40; attempt++) {
  const ready = await page.evaluate(() => document.readyState === 'complete' && !!document.getElementById('btn-title-continue')).catch(() => false);
  if (ready) {
    await sleep(2000);
    const ok = await page.evaluate(() => { const b = document.getElementById('btn-title-continue'); if (b && !b.disabled) { b.click(); return true; } return false; }).catch(() => false);
    if (ok) break;
  }
  await sleep(3000);
}
await waitFor(() => typeof coins !== 'undefined' && coins === 50, 120000, 'continue-load');
await sleep(1500);
await dismissLoginBonus();
await walkDialogue(40);
const c3 = await currency();
record('existing-save-kept', c3.coins === 50 && c3.diamonds === 3, `つづきからの復元 (coins=${c3.coins}, diamonds=${c3.diamonds})`);
await shot('02-continue-kept.png');

// --- 4. コイン0でステージ1の村チュートリアルが進む ---
await page.evaluate(() => {
  coins = 0; diamonds = 0;
  if (typeof updateCurrencyUI === 'function') updateCurrencyUI();
  if (typeof window.FEATURE_FLAGS !== 'undefined') window.FEATURE_FLAGS.sailing = false;
  if (typeof storyFlags !== 'undefined') { storyFlags.seenTakeoIslandTutorial = true; storyFlags.metTakeo = true; storyFlags.drawnFirstAlly = true; }
  if (typeof islandTutorialWaypoints !== 'undefined') islandTutorialWaypoints = null;
  if (typeof islandTutorialAwaitingDialogue !== 'undefined') islandTutorialAwaitingDialogue = false;
  if (typeof openedChestIds !== 'undefined') {
    openedChestIds.delete('tutorial:village1:shop');
    openedChestIds.delete('tutorial:village1:done');
    openedChestIds.delete('village-1-house-a');
  }
  if (typeof openStageSelectScreen === 'function') openStageSelectScreen();
});
await sleep(1000);
await page.evaluate(() => document.getElementById('btn-depart')?.click());
const inStage1 = await waitFor(() => typeof currentStageNo !== 'undefined' && currentStageNo === 1, 90000, 'stage1');
record('stage1-enter', inStage1, 'コイン0でステージ1へ入場');
await sleep(1500);
await walkDialogue(60);
const gateBefore = await page.evaluate(() => (typeof villageGateBlocked === 'function' ? villageGateBlocked() : null));
record('gate-blocked-before', gateBefore === true, `課題前はゲートが閉じている (blocked=${gateBefore})`);
await walkDialogue(20);
const shopResult = await page.evaluate(() => {
  const potionBefore = (typeof consumables !== 'undefined' && consumables) ? consumables.potion : null;
  vtOpenShop('item', VILLAGE_THEMES[1]);
  const modal = document.getElementById('village-shop-modal');
  return {
    modalVisible: !!modal && modal.style.display === 'flex',
    shopTaskDone: openedChestIds.has('tutorial:village1:shop'),
    potionBefore,
    potionAfter: consumables.potion,
    coins,
  };
});
record('shop-open-completes-task', shopResult.modalVisible && shopResult.shopTaskDone,
  `どうぐやを開くだけで課題完了 (modal=${shopResult.modalVisible}, task=${shopResult.shopTaskDone})`);
record('shop-welcome-potions', shopResult.potionAfter === shopResult.potionBefore + 3 && shopResult.coins === 0,
  `きずぐすり+3・コイン消費なし (potion ${shopResult.potionBefore}→${shopResult.potionAfter}, coins=${shopResult.coins})`);
await shot('03-village-shop-zero-coins.png');
await page.evaluate(() => { if (typeof vtCloseShop === 'function') vtCloseShop(); });
const gateAfter = await page.evaluate(() => {
  openedChestIds.add('village-1-house-a'); // 宝箱を開けた状態(宝箱自体にコイン費用はない)
  if (typeof vtTutorialRefresh === 'function') vtTutorialRefresh();
  return {
    blocked: villageGateBlocked(),
    done: openedChestIds.has('tutorial:village1:done'),
    coins,
  };
});
record('gate-opens-zero-coins', gateAfter.blocked === false && gateAfter.done && gateAfter.coins === 0,
  `宝箱課題後ゲートが開く (blocked=${gateAfter.blocked}, done=${gateAfter.done}, coins=${gateAfter.coins})`);
await shot('04-village-gate-open.png');

const failed = results.filter(r => !r.ok);
await writeFile(path.join(OUT, 'report.json'), JSON.stringify({ base: BASE, results }, null, 2));
console.log(`\n結果: ${results.length - failed.length}/${results.length} OK`);
await browser.close();
server.close();
process.exit(failed.length ? 1 : 0);
