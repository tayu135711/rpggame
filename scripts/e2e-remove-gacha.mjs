#!/usr/bin/env node
/* =========================================================
   ガチャ削除 実ブラウザ通し確認 (2026/12/06 追加)

   確認すること:
     - ガチャモーダル・ガチャへの入口が存在しない
     - ダイヤショップで栄養の余韻つき星4装備を直接購入できる(確認→ダイヤ20減算)
     - ダイヤ不足では買えない
     - 直接購入(もういっかい！)が従来どおり動く
     - 融合ショップ(食材合成屋)が開く
     - 学びの回廊のクイズ報酬が確定コイン(全問正解=120)
   使い方:
     npm run build
     node scripts/e2e-remove-gacha.mjs
   出力: e2e-report/remove-gacha/ に report.json とスクリーンショット。
   npm test には含めない (ブラウザが必要なため、他の e2e と同じ扱い)。
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'remove-gacha');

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

// SW更新のリロードで検証が不安定になるため、機能検証ではSWを止める(precache同期は単体テストで担保)
const context = await browser.newContext({ viewport: { width: 844, height: 390 }, serviceWorkers: 'block' });
const page = await context.newPage();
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
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 120000 }).catch((e) => console.log('  [warn] goto:', String(e).slice(0, 120)));
  // スプラッシュ終了→「タップしてスタート」表示まで待つ(SwiftShader環境は遅い)
  {
    const t0 = Date.now();
    for (;;) {
      const st = await page.evaluate(() => {
        const boot = document.getElementById('boot-loading-screen');
        const tap = document.getElementById('title-tap-start');
        return { boot: !!boot, tapDisplay: tap ? getComputedStyle(tap).display : null };
      }).catch((e) => ({ error: String(e).slice(0, 120) }));
      console.log(`  [wait ${Math.round((Date.now() - t0) / 1000)}s]`, JSON.stringify(st));
      if (st && st.boot === false && st.tapDisplay === 'block') break;
      if (Date.now() - t0 > 900000) { await shot('00-title-timeout.png'); return false; }
      await sleep(5000);
    }
  }
  // page.click は低fps環境で actionability 待ちに詰まるため evaluate クリックで開く
  for (let attempt = 0; attempt < 10; attempt++) {
    const opened = await page.evaluate(() => {
      const ts = document.getElementById('title-screen');
      if (ts && ts.classList.contains('title-menu-open')) return true;
      document.getElementById('title-tap-start')?.click();
      return false;
    }).catch(() => false);
    console.log(`  [info] タップ→メニュー attempt=${attempt} opened=${opened}`);
    if (opened) break;
    await sleep(1500);
  }
  // SW更新のリロードで evaluate が落ちることがあるため、見た目選択か確認が出るまで押し直す
  for (let attempt = 0; attempt < 20; attempt++) {
    const st = await page.evaluate(() => {
      const startBtn = document.getElementById('btn-appearance-start');
      const appearance = !!startBtn && startBtn.getClientRects().length > 0;
      const confirm = !!document.querySelector('#confirm-dialog:not([hidden]) .confirm-yes, .confirm-dialog .confirm-yes');
      if (!appearance && !confirm) document.getElementById('btn-title-new')?.click();
      return { appearance, confirm };
    }).catch(() => ({ appearance: false, confirm: false }));
    console.log(`  [info] はじめから attempt=${attempt} appearance=${st.appearance} confirm=${st.confirm}`);
    if (st.appearance || st.confirm) break;
    await sleep(5000);
  }
  // セーブがある場合は確認ダイアログが出る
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
  console.log(`  [info] 見た目選択 shown=${shown}`);
  if (!shown) { await shot('00-appearance-timeout.png'); return false; }
  await page.evaluate(() => document.getElementById('btn-appearance-start')?.click());
  console.log('  [info] 島へ出発');
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > 600000) { await shot('00-island-timeout.png'); return false; }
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
  await page.evaluate(() => document.getElementById('btn-daily-notice-close')?.click()).catch(() => {});
  await walkDialogue(40);
  return true;
}

// --- 1. 島到達 + ガチャの入口が無い ---
const onIsland = await startNewGameToIsland();
record('new-game-island', onIsland, 'タイトル→見た目選択→島へ到達');
await dismissLoginBonus();
await walkDialogue(40);
await shot('01-island.png');
const gachaDom = await page.evaluate(() => ({
  modal: !!document.getElementById('gacha-modal'),
  pullBtn: !!document.getElementById('btn-gacha-pull'),
  gachaText: [...document.querySelectorAll('button')].some(b => /ガチャ/.test(b.textContent || '')),
  openFn: typeof window.openPremiumEquipGacha === 'function',
}));
record('no-gacha-entry', !gachaDom.modal && !gachaDom.pullBtn && !gachaDom.gachaText && !gachaDom.openFn,
  `ガチャモーダル=${gachaDom.modal} ひくボタン=${gachaDom.pullBtn} ガチャ文言ボタン=${gachaDom.gachaText} 入口関数=${gachaDom.openFn}`);

// --- 2. ダイヤショップ: 栄養装備の直接購入 ---
await page.evaluate(() => { diamonds = 50; if (typeof updateCurrencyUI === 'function') updateCurrencyUI(); });
await page.evaluate(() => { if (typeof openDiamondShop === 'function') openDiamondShop(); });
await sleep(1200);
await shot('02-diamond-shop.png');
const shopDom = await page.evaluate(() => {
  const list = document.getElementById('diamond-shop-list');
  return {
    visible: document.getElementById('diamond-shop-screen')?.style.display !== 'none',
    headBtn: !!document.getElementById('btn-buy-nutrition-equip-head'),
    gachaText: list ? /ガチャ/.test(list.textContent || '') : true,
    equipBefore: playerEquipInventory.length,
  };
});
record('diamond-shop-nutrition-rows', shopDom.visible && shopDom.headBtn && !shopDom.gachaText,
  `ダイヤショップ表示=${shopDom.visible} 栄養装備ボタン=${shopDom.headBtn} ガチャ文言=${shopDom.gachaText}`);
await page.evaluate(() => document.getElementById('btn-buy-nutrition-equip-head')?.click());
await sleep(600);
const confirmShown = await page.evaluate(() => typeof confirmDialogOpen !== 'undefined' && !!confirmDialogOpen);
record('nutrition-confirm', confirmShown, '栄養装備の購入で確認ダイアログが出る');
await page.evaluate(() => document.getElementById('btn-generic-confirm-yes')?.click());
await sleep(800);
const afterBuy = await page.evaluate(() => {
  const last = playerEquipInventory[playerEquipInventory.length - 1];
  return { diamonds, count: playerEquipInventory.length, last: last ? { name: last.name, rarity: last.rarity, part: last.part, specialEffect: last.specialEffect } : null };
});
record('nutrition-buy', afterBuy.diamonds === 30 && afterBuy.count === shopDom.equipBefore + 1
  && afterBuy.last?.rarity === 4 && afterBuy.last?.specialEffect === 'nutritionEcho' && afterBuy.last?.part === '頭',
  `ダイヤ=${afterBuy.diamonds} 装備数=${afterBuy.count} 入手=${JSON.stringify(afterBuy.last)}`);
await shot('03-after-nutrition-buy.png');

// --- 3. ダイヤ不足では買えない ---
await page.evaluate(() => { diamonds = 10; if (typeof renderDiamondShopList === 'function') renderDiamondShopList(); });
await sleep(400);
await page.evaluate(() => document.getElementById('btn-buy-nutrition-equip-feet')?.click());
await sleep(400);
await page.evaluate(() => document.getElementById('btn-generic-confirm-yes')?.click());
await sleep(600);
const afterShort = await page.evaluate(() => ({ diamonds, count: playerEquipInventory.length }));
record('nutrition-short', afterShort.diamonds === 10 && afterShort.count === afterBuy.count,
  `ダイヤ不足時: ダイヤ=${afterShort.diamonds} 装備数=${afterShort.count}`);

// --- 4. 直接購入(もういっかい！)が従来どおり動く ---
await page.evaluate(() => { diamonds = 20; if (typeof renderDiamondShopList === 'function') renderDiamondShopList(); });
await sleep(400);
await page.evaluate(() => document.getElementById('btn-buy-catch-insurance')?.click());
await sleep(400);
await page.evaluate(() => document.getElementById('btn-generic-confirm-yes')?.click());
await sleep(600);
const afterInsurance = await page.evaluate(() => ({ diamonds }));
record('direct-purchase-insurance', afterInsurance.diamonds === 17,
  `もういっかい！購入後のダイヤ=${afterInsurance.diamonds} (20→17)`);
await shot('04-diamond-shop-after.png');

// --- 5. 融合ショップが開く ---
await page.evaluate(() => {
  const exit = document.getElementById('btn-diamond-shop-exit') || document.querySelector('#diamond-shop-screen .shop-exit-btn');
  if (exit) exit.click();
});
await sleep(800);
await page.evaluate(() => { if (typeof openFusionShop === 'function') openFusionShop(); });
await sleep(1200);
const fusionDom = await page.evaluate(() => ({
  visible: document.getElementById('fusion-shop-screen')?.style.display !== 'none',
  title: document.getElementById('fusion-shop-title')?.textContent || '',
  gachaBtn: !!document.getElementById('btn-gacha-pull'),
}));
record('fusion-shop-open', fusionDom.visible && !fusionDom.gachaBtn,
  `食材合成屋表示=${fusionDom.visible} タイトル=${fusionDom.title} ガチャボタン=${fusionDom.gachaBtn}`);
await shot('05-fusion-shop.png');
await page.evaluate(() => {
  const exit = document.getElementById('btn-fusion-shop-exit') || document.querySelector('#fusion-shop-screen .shop-exit-btn');
  if (exit) exit.click();
});
await sleep(800);

// --- 6. 学びの回廊: 全問正解で確定120コイン ---
const coinsBefore = await page.evaluate(() => coins);
await page.evaluate(() => { if (typeof initShrineQuizzes === 'function') initShrineQuizzes(1); });
for (let q = 0; q < 3; q++) {
  await page.evaluate((idx) => { if (typeof openShrineQuiz === 'function') openShrineQuiz(idx); }, q);
  await sleep(600);
  await page.evaluate(() => {
    const opts = [...document.querySelectorAll('#shrine-quiz-options button[data-idx]')];
    const correct = (typeof shrineQuizzes !== 'undefined' && shrineQuizzes[shrineAnswers.length])
      ? shrineQuizzes[shrineAnswers.length].correctAnswer : null;
    const target = opts.find(b => b.textContent === correct) || opts[0];
    target?.click();
  });
  await sleep(500);
  if (q === 0) await shot('06-corridor-quiz.png');
  await page.evaluate(() => document.getElementById('btn-shrine-quiz-next')?.click());
  await sleep(600);
}
const corridorResult = await page.evaluate(() => ({
  coins,
  title: document.getElementById('shrine-result-title')?.textContent || '',
  modalVisible: document.getElementById('shrine-result-modal')?.style.display !== 'none',
}));
record('corridor-deterministic-reward', corridorResult.coins === coinsBefore + 120 && corridorResult.modalVisible,
  `回廊全問正解: コイン ${coinsBefore}→${corridorResult.coins} 結果=${corridorResult.title}`);
await shot('07-corridor-result.png');

const failed = results.filter(r => !r.ok);
await writeFile(path.join(OUT, 'report.json'), JSON.stringify({ results, failed: failed.length }, null, 2));
console.log(`\nガチャ削除E2E: ${results.length - failed.length}件 合格 / ${failed.length}件 不合格`);
await browser.close().catch(() => {});
server.close();
process.exit(failed.length > 0 ? 1 : 0);
