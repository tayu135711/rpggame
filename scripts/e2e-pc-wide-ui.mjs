// PCの広い画面を活かすUI (2026/12/07) の実ブラウザ確認
//   PC 1280×720 / 1920×1080: 主要モーダルが広がり、一覧が複数列になり、
//     料理のレシピ名が折り返さないこと
//   スマホ横持ち 844×390: 現行レイアウト (細い列・1列) が維持されること
// ゲームは1回だけ読み込み、ビューポートを切り替えて測る (読み込み負荷を抑える)。
// 使い方: npm run build のあと node scripts/e2e-pc-wide-ui.mjs
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'pc-wide-ui');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8973;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`;
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/`;

let passed = 0, failed = 0;
const results = [];
function check(name, ok, detail) {
  results.push({ name, ok: !!ok, detail: detail || '' });
  if (ok) { passed++; console.log('  [PASS] ' + name); }
  else { failed++; console.log('  [FAIL] ' + name + (detail ? ' — ' + detail : '')); }
}

let browser = null;
try {
  {
    const probe = () => new Promise((resolve) => {
      const req = http.get(BASE, (res) => { res.resume(); resolve(res.statusCode === 200); });
      req.on('error', () => resolve(false));
      req.setTimeout(3000, () => { req.destroy(); resolve(false); });
    });
    const t0 = Date.now();
    for (;;) {
      if (await probe()) break;
      if (Date.now() - t0 > 60000) throw new Error('配信サーバーが起動しない');
      await sleep(500);
    }
  }
  browser = await chromium.launch({
    executablePath: CHROME,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage', '--renderer-process-limit=1', '--js-flags=--max-old-space-size=384', '--disable-extensions', '--mute-audio'],
  });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('[pageerror] ' + String(e).slice(0, 200)));
  let browserDead = false;
  const ev = (fn, arg) => Promise.race([
    page.evaluate(fn, arg).catch((e) => {
      if (String(e).includes('has been closed')) browserDead = true;
      console.log('[eval-error] ' + String(e).slice(0, 200)); return null;
    }),
    sleep(20000).then(() => null),
  ]);

  await page.goto(BASE, { waitUntil: 'commit', timeout: 300000 }).catch((e) => console.log('[goto] ' + String(e).slice(0, 120)));
  {
    let tries = 0;
    for (;;) {
      const ready = await ev(() => typeof openCookingModal === 'function' && typeof openDexModal === 'function' && typeof openInventoryModal === 'function');
      if (ready) break;
      if (browserDead) throw new Error('ブラウザが終了した');
      if (++tries > 160) throw new Error('ゲームが読み込めない');
      if (tries % 10 === 0) console.log('[load] waiting tries=' + tries);
      await sleep(1500);
    }
    console.log('[load] ready');
  }
  // 3D描画ループを止めてCPUを空ける (モーダルのレイアウト計測には不要)
  await ev(() => { window.requestAnimationFrame = () => 0; });
  await sleep(1500);

  const measure = (sel) => ev((s) => {
    const el = document.querySelector(s);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { w: Math.round(r.width), h: Math.round(r.height) };
  }, sel);
  // 占有率: 箱の幅が画面幅の何%か (報告用)
  const occ = (box, vp) => (box ? `幅${box.w}px=画面幅の${Math.round((box.w / vp.width) * 100)}%` : '測定不可');
  const gridCols = (sel) => ev((s) => {
    const el = document.querySelector(s);
    if (!el) return null;
    const cols = getComputedStyle(el).gridTemplateColumns;
    return cols ? cols.trim().split(/\s+/).length : null;
  }, sel);
  const hideAll = () => ev(() => {
    document.querySelectorAll('.modal-overlay').forEach((m) => { m.style.display = 'none'; m.classList.remove('show'); });
    ['shop-screen', 'diamond-shop-screen', 'fusion-shop-screen', 'stage-select-screen', 'ex-stage-select-screen'].forEach((id) => {
      const el = document.getElementById(id); if (el) el.style.display = 'none';
    });
    const cm = document.getElementById('cooking-modal'); if (cm) cm.style.display = 'none';
    const pm = document.getElementById('party-modal'); if (pm) pm.style.display = 'none';
  });
  const shot = async (name) => {
    try { await page.screenshot({ path: path.join(OUT, name + '.png'), timeout: 120000, animations: 'disabled' }); }
    catch (e) { console.log('  [shot-skip] ' + name + ': ' + String(e).slice(0, 120)); }
  };

  async function runViewport(vp, full) {
    console.log(`\n== ${vp.name} (${vp.width}×${vp.height}) ==`);
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await sleep(1200);
    const isPc = vp.width >= 1024;

    // 料理・おべんとう
    await ev(() => { if (typeof openCookingModal === 'function') openCookingModal(); });
    await sleep(900);
    {
      const box = await measure('#cooking-box');
      const cols = await gridCols('#cooking-list');
      const nameInfo = await ev(() => {
        const n = document.querySelector('.cooking-recipe-name');
        if (!n) return null;
        const r = n.getBoundingClientRect();
        return { h: Math.round(r.height), text: n.textContent.trim().slice(0, 30) };
      });
      await shot(`${vp.name}-cooking`);
      console.log(`  [占有率] 料理 ${occ(box, vp)}`);
      if (isPc) {
        check(`${vp.name} 料理の箱が広い`, box && box.w >= 900, JSON.stringify(box));
        check(`${vp.name} 料理一覧が複数列`, cols >= 2, 'cols=' + cols);
        check(`${vp.name} レシピ名が折り返さない`, nameInfo && nameInfo.h <= 26, JSON.stringify(nameInfo));
        if (vp.width >= 1600) check(`${vp.name} 料理一覧が3列`, cols === 3, 'cols=' + cols);
      } else {
        check(`${vp.name} 料理の箱は現行幅`, box && box.w <= 430, JSON.stringify(box));
        check(`${vp.name} 料理一覧は1列`, cols === 1, 'cols=' + cols);
      }
    }
    await hideAll();

    // 図鑑
    await ev(() => { if (typeof openDexModal === 'function') openDexModal(); });
    await sleep(900);
    {
      const box = await measure('#dex-box');
      const cols = await gridCols('#dex-grid');
      await shot(`${vp.name}-dex`);
      console.log(`  [占有率] 図鑑 ${occ(box, vp)}`);
      if (isPc) {
        check(`${vp.name} 図鑑の箱が広い`, box && box.w >= 900, JSON.stringify(box));
        check(`${vp.name} 図鑑グリッドが多列`, cols >= 8, 'cols=' + cols);
      } else {
        check(`${vp.name} 図鑑の箱は現行幅`, box && box.w <= 580, JSON.stringify(box));
      }
    }
    await hideAll();

    // もちもの
    await ev(() => { if (typeof openInventoryModal === 'function') openInventoryModal(); });
    await sleep(900);
    {
      const box = await measure('#inventory-box');
      const cols = await gridCols('#inventory-list');
      await shot(`${vp.name}-inventory`);
      console.log(`  [占有率] もちもの ${occ(box, vp)}`);
      if (isPc) {
        check(`${vp.name} もちものの箱が広い`, box && box.w >= 1000, JSON.stringify(box));
        check(`${vp.name} もちもの一覧が3列`, cols === 3, 'cols=' + cols);
      } else {
        check(`${vp.name} もちもの一覧は現行列数`, cols >= 1 && cols <= 2, 'cols=' + cols);
      }
    }
    await hideAll();

    if (!full) return;

    // パーティ編成
    await ev(() => { document.getElementById('btn-open-party')?.click(); });
    await sleep(1100);
    {
      const box = await measure('#party-box');
      await shot(`${vp.name}-party`);
      console.log(`  [占有率] パーティ ${occ(box, vp)}`);
      if (isPc) check(`${vp.name} パーティの箱が広い`, box && box.w >= 950, JSON.stringify(box));
      else check(`${vp.name} パーティの箱は画面内`, box && box.w <= vp.width, JSON.stringify(box));
    }
    await hideAll();

    // ステージ選択
    await ev(() => { if (typeof openStageSelectScreen === 'function') openStageSelectScreen(); });
    await sleep(1100);
    {
      const board = await measure('#stage-select-book-board');
      await shot(`${vp.name}-stage-select`);
      console.log(`  [占有率] ステージ選択 ${occ(board, vp)}`);
      if (isPc) check(`${vp.name} ステージ選択ボードが広い`, board && board.w >= 1150, JSON.stringify(board));
      else check(`${vp.name} ステージ選択ボードは画面内`, board && board.w <= vp.width, JSON.stringify(board));
    }
    await hideAll();

    // どうぐや (島の店)
    await ev(() => { if (typeof openItemShop === 'function') openItemShop(); });
    await sleep(1100);
    {
      const panel = await measure('#shop-list-panel');
      const cols = await gridCols('#item-shop-list');
      await shot(`${vp.name}-shop`);
      console.log(`  [占有率] 店 ${occ(panel, vp)}`);
      if (isPc) {
        check(`${vp.name} 店パネルが広い`, panel && panel.w >= 800, JSON.stringify(panel));
        check(`${vp.name} 店一覧が2列`, cols === 2, 'cols=' + cols);
      } else {
        check(`${vp.name} 店パネルは画面内`, panel && panel.w <= vp.width, JSON.stringify(panel));
      }
    }
    await hideAll();

    // 設定 (音量)
    await ev(() => { if (typeof gfxOpenSettings === 'function') gfxOpenSettings(); });
    await sleep(700);
    {
      const box = await measure('#audio-settings-box');
      await shot(`${vp.name}-settings`);
      console.log(`  [占有率] 設定 ${occ(box, vp)}`);
      if (isPc) check(`${vp.name} 設定の箱が広い`, box && box.w >= 800, JSON.stringify(box));
      else check(`${vp.name} 設定の箱は画面内`, box && box.w <= vp.width, JSON.stringify(box));
    }
    await hideAll();

    // やることリスト
    await ev(() => { if (typeof openTodoBook === 'function') openTodoBook(); });
    await sleep(700);
    {
      const box = await measure('#todo-box');
      const cols = await gridCols('#todo-list');
      await shot(`${vp.name}-todo`);
      console.log(`  [占有率] やること ${occ(box, vp)}`);
      if (isPc) {
        check(`${vp.name} やることの箱が広い`, box && box.w >= 700, JSON.stringify(box));
        check(`${vp.name} やること一覧が2列`, cols === 2, 'cols=' + cols);
      }
    }
    await hideAll();

    // 船パーツ (カスタマイズ)
    await ev(() => { if (typeof openShipPartsUI === 'function') openShipPartsUI(); });
    await sleep(900);
    {
      const box = await measure('#ship-parts-box');
      await shot(`${vp.name}-ship-parts`);
      console.log(`  [占有率] 船パーツ ${occ(box, vp)}`);
      if (isPc) check(`${vp.name} 船パーツの箱が広い`, box && box.w >= 780, JSON.stringify(box));
      else check(`${vp.name} 船パーツの箱は画面内`, box && box.w <= vp.width, JSON.stringify(box));
    }
    await hideAll();

    // ミニマップ拡大 (オーバーレイを直接出してキャンバス寸法を測る)
    await ev(() => {
      const ov = document.getElementById('minimap-zoom-overlay');
      if (ov) { ov.style.display = 'flex'; ov.classList.add('show'); }
    });
    await sleep(500);
    {
      const canvas = await measure('#minimap-zoom-canvas');
      await shot(`${vp.name}-minimap-zoom`);
      console.log(`  [占有率] ミニマップ拡大 ${occ(canvas, vp)}`);
      if (isPc) check(`${vp.name} ミニマップ拡大が大きい`, canvas && canvas.w >= 420, JSON.stringify(canvas));
      else check(`${vp.name} ミニマップ拡大は現行サイズ`, canvas && canvas.w <= 340, JSON.stringify(canvas));
    }
    await ev(() => {
      const ov = document.getElementById('minimap-zoom-overlay');
      if (ov) { ov.style.display = 'none'; ov.classList.remove('show'); }
    });
    await hideAll();
  }

  await runViewport({ name: 'pc1280', width: 1280, height: 720 }, true);
  await runViewport({ name: 'pc1920', width: 1920, height: 1080 }, false);
  await runViewport({ name: 'phone844', width: 844, height: 390 }, true);
} catch (e) {
  console.error('FATAL: ' + String(e && e.stack || e).slice(0, 2000));
  failed++;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify({ passed, failed, results }, null, 2));
  console.log(`\n結果: ${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}
