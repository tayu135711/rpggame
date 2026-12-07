#!/usr/bin/env node
/* =========================================================
   あそぶ・つくる削減 実ブラウザ通し確認 (2026/12/07 追加)

   確認すること:
     - 島メニューにおまつり・畑・釣り大会・ボスラッシュの入口が無い
     - 部屋コード対戦と島をデコるが開ける
     - どうぐやで素材(やさい)を買えて、やさいスープのレシピが解放される
     - 組み合わせ料理が作れる(魚1匹+素材1つ)
     - イベント102/103に入れる(日曜に日付を固定して曜日ガードを通す)
     - 図鑑設定: ボスを2回倒す記録で設定2が開く(ボスラッシュ付け替え)
     - 旧セーブ(まつりの実り・釣り大会・ボスラッシュ・畑の項目入り)が
       壊れずに読み込め、まつりの実りがコインへ換金される
   使い方:
     npm run build
     node scripts/e2e-remove-play.mjs
   出力: e2e-report/remove-play/ に report.json とスクリーンショット。
   npm test には含めない (ブラウザが必要なため、他の e2e と同じ扱い)。
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'remove-play');

let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch { console.error('playwright-core が見つかりません。'); process.exit(2); }
if (!existsSync(path.join(DIST, 'index.html'))) { console.error('dist/ がありません。先に npm run build を実行してください。'); process.exit(2); }

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.webp': 'image/webp' };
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

const context = await browser.newContext({ viewport: { width: 844, height: 390 }, serviceWorkers: 'block' });
const page = await context.newPage();
const pageErrors = [];
page.on('pageerror', (e) => { pageErrors.push(String(e).slice(0, 200)); console.log('  [pageerror]', String(e).slice(0, 200)); });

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
async function dismissLoginBonus() {
  await page.evaluate(() => {
    const m = document.getElementById('login-bonus-modal');
    if (m && getComputedStyle(m).display !== 'none') document.getElementById('btn-login-bonus-close')?.click();
    document.getElementById('btn-daily-notice-close')?.click();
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
async function waitTitleTap() {
  const t0 = Date.now();
  for (;;) {
    const st = await page.evaluate(() => {
      const boot = document.getElementById('boot-loading-screen');
      const tap = document.getElementById('title-tap-start');
      return { boot: !!boot, tapDisplay: tap ? getComputedStyle(tap).display : null };
    }).catch(() => ({}));
    if (st && st.boot === false && st.tapDisplay === 'block') return true;
    if (Date.now() - t0 > 900000) return false;
    await sleep(3000);
  }
}
async function openTitleMenu() {
  for (let attempt = 0; attempt < 12; attempt++) {
    const opened = await page.evaluate(() => {
      const ts = document.getElementById('title-screen');
      if (ts && ts.classList.contains('title-menu-open')) return true;
      document.getElementById('title-tap-start')?.click();
      return false;
    }).catch(() => false);
    if (opened) return true;
    await sleep(1500);
  }
  return false;
}
async function waitIsland() {
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > 600000) return false;
    const s = await page.evaluate(() => ({
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
      overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
    })).catch(() => ({ dlg: false, island: false, overlay: false }));
    if (s.dlg) { await page.evaluate(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {}); await sleep(200); continue; }
    if (s.island && s.overlay) break;
    await sleep(600);
  }
  await sleep(1200);
  await dismissLoginBonus();
  await walkDialogue(40);
  return true;
}
async function startNewGameToIsland() {
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 120000 }).catch(() => {});
  if (!(await waitTitleTap())) { await shot('00-title-timeout.png'); return false; }
  if (!(await openTitleMenu())) return false;
  for (let attempt = 0; attempt < 20; attempt++) {
    const st = await page.evaluate(() => {
      const startBtn = document.getElementById('btn-appearance-start');
      const appearance = !!startBtn && startBtn.getClientRects().length > 0;
      const confirm = !!document.querySelector('#confirm-dialog:not([hidden]) .confirm-yes, .confirm-dialog .confirm-yes');
      if (!appearance && !confirm) document.getElementById('btn-title-new')?.click();
      return { appearance, confirm };
    }).catch(() => ({ appearance: false, confirm: false }));
    if (st.appearance || st.confirm) break;
    await sleep(3000);
  }
  for (let i = 0; i < 40; i++) {
    const st = await page.evaluate(() => ({
      confirm: !!document.querySelector('#confirm-dialog:not([hidden]) .confirm-yes, .confirm-dialog .confirm-yes'),
      appearance: (() => { const b = document.getElementById('btn-appearance-start'); return !!b && b.getClientRects().length > 0; })(),
    })).catch(() => ({ confirm: false, appearance: false }));
    if (st.appearance) break;
    if (st.confirm) await page.evaluate(() => document.querySelector('.confirm-yes')?.click()).catch(() => {});
    await sleep(400);
  }
  const shown = await waitFor(() => { const b = document.getElementById('btn-appearance-start'); return !!b && b.getClientRects().length > 0; }, 180000, 'appearance');
  if (!shown) { await shot('00-appearance-timeout.png'); return false; }
  await page.evaluate(() => document.getElementById('btn-appearance-start')?.click());
  return waitIsland();
}
async function continueToIsland() {
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 120000 }).catch(() => {});
  if (!(await waitTitleTap())) return false;
  if (!(await openTitleMenu())) return false;
  for (let attempt = 0; attempt < 20; attempt++) {
    const clicked = await page.evaluate(() => {
      const b = document.getElementById('btn-title-continue');
      if (b && !b.disabled) { b.click(); return true; }
      return false;
    }).catch(() => false);
    if (clicked) break;
    await sleep(2000);
  }
  return waitIsland();
}
async function stubSunday() {
  await page.evaluate(() => {
    const RealDate = window.__RealDate || Date;
    window.__RealDate = RealDate;
    const fixed = new RealDate('2026-12-13T10:00:00+09:00').getTime(); // 日曜日(全部開く)
    class FakeDate extends RealDate {
      constructor(...a) { super(...(a.length ? a : [fixed])); }
      static now() { return fixed; }
    }
    window.Date = FakeDate;
  });
}

// --- 1. 島到達 + 4機能の入口が無い ---
const onIsland = await startNewGameToIsland();
record('new-game-island', onIsland, 'タイトル→見た目選択→島へ到達');
await dismissLoginBonus();
await walkDialogue(40);
await shot('01-island.png');
const menuDom = await page.evaluate(() => ({
  festivalBtn: !!document.getElementById('btn-open-festival'),
  fieldBtn: !!document.getElementById('btn-open-field'),
  tournamentBtn: !!document.getElementById('btn-open-fishing-tournament'),
  bossRushBtn: !!document.getElementById('btn-open-boss-rush'),
  festivalModal: !!document.getElementById('festival-modal'),
  fieldModal: !!document.getElementById('field-modal'),
  tournamentModal: !!document.getElementById('fishing-tournament-modal'),
  bossRushModal: !!document.getElementById('boss-rush-modal'),
  pvpBtn: !!document.getElementById('btn-open-pvp'),
  decoBtn: !!document.getElementById('btn-decoration-mode'),
  removedText: [...document.querySelectorAll('#island-menu-dropdown-panel button')].some(b => /おまつり|釣り大会|ボスラッシュ/.test(b.textContent || '')),
  festivalFn: typeof window.openFestival === 'function',
  tournamentFn: typeof window.openFishingTournamentModal === 'function',
  bossRushFn: typeof window.openBossRush === 'function',
}));
record('no-removed-entries',
  !menuDom.festivalBtn && !menuDom.fieldBtn && !menuDom.tournamentBtn && !menuDom.bossRushBtn
  && !menuDom.festivalModal && !menuDom.fieldModal && !menuDom.tournamentModal && !menuDom.bossRushModal
  && !menuDom.removedText && !menuDom.festivalFn && !menuDom.tournamentFn && !menuDom.bossRushFn,
  JSON.stringify(menuDom));
record('pvp-deco-entries', menuDom.pvpBtn && menuDom.decoBtn, `PvPボタン=${menuDom.pvpBtn} デコボタン=${menuDom.decoBtn}`);

// --- 2. 部屋コード対戦が開ける ---
await page.evaluate(() => document.getElementById('btn-open-pvp')?.click());
const pvpOpened = await waitFor(() => {
  const m = document.getElementById('pvp-room-overlay');
  return !!m && !m.hidden;
}, 30000, 'pvp modal');
await shot('02-pvp.png');
record('pvp-opens', pvpOpened, '部屋コード対戦のモーダルが開く');
await page.evaluate(() => document.getElementById('pvp-close')?.click());
await sleep(800);

// --- 3. 島をデコるが開ける ---
await page.evaluate(() => document.getElementById('btn-decoration-mode')?.click());
await sleep(1000);
await page.evaluate(() => {
  const g = document.getElementById('decoration-guide');
  if (g && getComputedStyle(g).display !== 'none') document.getElementById('btn-decoration-guide-ok')?.click();
});
const decoOpened = await waitFor(() => {
  const bar = document.getElementById('decoration-editor-toolbar');
  const picker = document.getElementById('decoration-picker-panel');
  return (!!bar && getComputedStyle(bar).display !== 'none') || (!!picker && getComputedStyle(picker).display !== 'none');
}, 30000, 'deco editor');
await shot('03-deco.png');
record('deco-opens', decoOpened, '島をデコるの編集画面が開く');
await page.evaluate(() => {
  document.getElementById('btn-decoration-cancel')?.click();
  document.getElementById('btn-decoration-editor-close')?.click();
});
await sleep(800);

// --- 4. どうぐやでやさいを買う → やさいスープ解放 ---
// どうぐや・料理の解放条件(ステージ1・2クリア)を満たした状態にする(検証用の仕込み)
await page.evaluate(() => {
  openedChestIds.add('stage-cleared:1');
  openedChestIds.add('stage-cleared:2');
  coins = 500;
  if (typeof updateCurrencyUI === 'function') updateCurrencyUI();
  if (typeof saveGame === 'function') saveGame(false);
});
await page.evaluate(() => { if (typeof openItemShop === 'function') openItemShop(); });
await sleep(1200);
await page.evaluate(() => document.querySelector('[data-category="material"]')?.click());
await sleep(600);
await shot('04-shop-material.png');
const buyBtnExists = await page.evaluate(() => !!document.getElementById('btn-buy-material-vegetable'));
await page.evaluate(() => document.getElementById('btn-buy-material-vegetable')?.click());
await sleep(600);
await page.evaluate(() => document.getElementById('btn-generic-confirm-yes')?.click());
await sleep(800);
const afterBuy = await page.evaluate(() => {
  const counts = (typeof window.getFieldHarvestCounts === 'function') ? window.getFieldHarvestCounts() : {};
  return {
    vegetable: counts.vegetable || 0,
    coins,
    soupUnlocked: typeof window.isRecipeUnlocked === 'function' ? window.isRecipeUnlocked('やさいスープ') : false,
  };
});
record('buy-vegetable', buyBtnExists && afterBuy.vegetable >= 1 && afterBuy.coins === 470,
  `購入ボタン=${buyBtnExists} やさい=${afterBuy.vegetable} コイン=${afterBuy.coins}`);
record('soup-recipe-unlock', afterBuy.soupUnlocked, 'やさい入手でやさいスープのレシピが解放される');
await page.evaluate(() => document.getElementById('btn-shop-exit')?.click());
await sleep(600);

// --- 5. 組み合わせ料理が作れる ---
await page.evaluate(() => { if (typeof window.addCaughtFishToStock === 'function') window.addCaughtFishToStock({ name: 'アジ', sizeCm: 25 }); });
await page.evaluate(() => { if (typeof openCookingModal === 'function') openCookingModal(); });
await sleep(1000);
const mealsBefore = await page.evaluate(() => (typeof cookedMeals !== 'undefined' ? cookedMeals.length : -1));
await page.evaluate(() => document.querySelector('.cooking-combo-btn')?.click());
await sleep(600);
await page.evaluate(() => document.querySelector('.cooking-fish-pick')?.click());
await sleep(600);
await shot('05-cooking.png');
await page.evaluate(() => document.querySelector('.cooking-combo-ingredient[data-ingredient="vegetable"]')?.click());
// 料理は演出が終わってから在庫に入るので、増えるまで待つ
await waitFor(() => typeof cookedMeals !== 'undefined' && cookedMeals.length > 0, 60000, 'cooking animation');
const afterCook = await page.evaluate(() => {
  const counts = (typeof window.getFieldHarvestCounts === 'function') ? window.getFieldHarvestCounts() : {};
  return {
    meals: (typeof cookedMeals !== 'undefined' ? cookedMeals.length : -1),
    lastMeal: (typeof cookedMeals !== 'undefined' && cookedMeals.length) ? cookedMeals[cookedMeals.length - 1].name : null,
    vegetable: counts.vegetable || 0,
  };
});
record('cook-combo', afterCook.meals === mealsBefore + 1 && afterCook.vegetable === 0,
  `料理数 ${mealsBefore}→${afterCook.meals} (${afterCook.lastMeal}) やさい残=${afterCook.vegetable}`);
await page.evaluate(() => document.getElementById('btn-cooking-close')?.click());
await sleep(600);

// --- 6. 図鑑設定: ボス2回撃破で設定2が開く ---
const loreResult = await page.evaluate(() => {
  // 海の精霊は捕獲できない種族(ステージ5のボス)。設定1=倒す、設定2=もう一度倒す(通算2回)
  openedChestIds.add('stage-cleared:5');
  const before = (typeof window.getMonsterLoreState === 'function') ? window.getMonsterLoreState('海の精霊') : null;
  if (typeof window.recordLoreBossDefeat === 'function') {
    window.recordLoreBossDefeat('海の精霊');
    window.recordLoreBossDefeat('海の精霊');
  }
  const after = (typeof window.getMonsterLoreState === 'function') ? window.getMonsterLoreState('海の精霊') : null;
  return { before, after };
});
record('lore-tier2',
  !!loreResult.after && loreResult.after.unlocks[0] === true && loreResult.after.unlocks[1] === true
  && !!loreResult.before && loreResult.before.unlocks[1] === false,
  `海の精霊 設定 unlocks: 前=${JSON.stringify(loreResult.before?.unlocks)} 後=${JSON.stringify(loreResult.after?.unlocks)}`);

// --- 7. イベント102/103に入れる(日曜固定) ---
await page.evaluate(() => {
  openedChestIds.add('stage-cleared:8');
  openedChestIds.add('stage-cleared:11');
  if (typeof saveGame === 'function') saveGame(false);
});
await stubSunday();
const unlocked = await page.evaluate(() => ({
  e102: typeof window.isEventStageUnlocked === 'function' ? window.isEventStageUnlocked(102) : null,
  e103: typeof window.isEventStageUnlocked === 'function' ? window.isEventStageUnlocked(103) : null,
  open102: typeof window.isEventStageOpenOnWeekday === 'function' ? window.isEventStageOpenOnWeekday(102) : null,
  open103: typeof window.isEventStageOpenOnWeekday === 'function' ? window.isEventStageOpenOnWeekday(103) : null,
}));
record('event-unlocked', unlocked.e102 === true && unlocked.e103 === true && unlocked.open102 === true && unlocked.open103 === true,
  JSON.stringify(unlocked));
await page.evaluate(() => { if (typeof window.enterEventWarehouse === 'function') window.enterEventWarehouse(); });
await sleep(800);
await page.evaluate(() => document.querySelector('.confirm-yes, #btn-generic-confirm-yes')?.click());
const in102 = await waitFor(() => typeof currentStageNo !== 'undefined' && currentStageNo === 102, 60000, 'stage 102');
await sleep(1500);
await shot('06-event102.png');
record('enter-102', in102, 'イベント102(忘れられた倉庫)に入れる');
const back1 = await continueToIsland();
record('return-from-102', back1, '再読み込みで島へ戻れる');
await stubSunday();
await page.evaluate(() => { if (typeof window.enterEventMarket === 'function') window.enterEventMarket(); });
await sleep(800);
await page.evaluate(() => document.querySelector('.confirm-yes, #btn-generic-confirm-yes')?.click());
const in103 = await waitFor(() => typeof currentStageNo !== 'undefined' && currentStageNo === 103, 60000, 'stage 103');
await sleep(1500);
await shot('07-event103.png');
record('enter-103', in103, 'イベント103(おかし工房の市場)に入れる');

// --- 8. 旧セーブの読み込み(まつりの実り換金・削除項目の読み捨て) ---
await page.evaluate(() => { if (typeof saveGame === 'function') saveGame(false); });
await sleep(600);
const oldSaveSetup = await page.evaluate(() => {
  const raw = localStorage.getItem('capture_rpg_save_v1');
  if (!raw) return { ok: false };
  const data = JSON.parse(raw);
  data.version = 3;
  delete data.festivalFruitsConverted;
  data.coins = 1000;
  data.compost = Object.assign({}, data.compost, { festivalFruits: 5 });
  data.fishingTournament = { trophies: ['big-catch'], bestSizeCm: 88, bestSizeName: 'マグロ', bestCount: 12, daysJoined: 3, lastDay: '2026-12-04', todayCount: 0, todayBestCm: 0, todayBestName: '', todayRare: false, noticeDay: '' };
  data.bossRush = { bestStreak: 5, bestScore: 9999, totalRuns: 7, totalWins: 2, titles: [], claimedMilestones: [] };
  data.bossRushDefeatedCounts = { 'バースデーケーキ王': 3 };
  data.festival = { day: '2026-12-05', servedToday: [], totalServed: 40, claimedStamps: [10, 20], migratedHarvest: true };
  data.field = Object.assign({}, data.field, { crop: 'vegetable' });
  localStorage.setItem('capture_rpg_save_v1', JSON.stringify(data));
  // 離脱時オートセーブ(beforeunload)が仕込んだ旧セーブを上書きしないよう止める
  window.saveGame = () => {};
  return { ok: true };
});
record('old-save-setup', oldSaveSetup.ok, '旧セーブ(v3+削除機能の項目)を用意');
const errorsBefore = pageErrors.length;
const back2 = await continueToIsland();
const afterLoad = await page.evaluate(() => ({
  coins,
  vegetable: (typeof window.getFieldHarvestCounts === 'function') ? (window.getFieldHarvestCounts().vegetable || 0) : -1,
  loreCount: (typeof loreBossDefeatCounts !== 'undefined' && loreBossDefeatCounts) ? (loreBossDefeatCounts['バースデーケーキ王'] || 0) : -1,
}));
await shot('08-old-save-island.png');
record('old-save-loads', back2 && pageErrors.length === errorsBefore,
  `島到達=${back2} 新規pageerror=${pageErrors.length - errorsBefore}`);
record('fruits-converted', afterLoad.coins === 1150, `コイン 1000→${afterLoad.coins} (まつりの実り5個×30=150)`);
record('legacy-lore-folded', afterLoad.loreCount >= 3, `ボスラッシュ時代の撃破記録が図鑑設定へ折り込まれる (count=${afterLoad.loreCount})`);

await writeFile(path.join(OUT, 'report.json'), JSON.stringify({ results, pageErrors }, null, 2));
const failed = results.filter(r => !r.ok);
console.log(`\n結果: ${results.length - failed.length}/${results.length} OK`);
await browser.close();
server.close();
process.exit(failed.length > 0 ? 1 : 0);
