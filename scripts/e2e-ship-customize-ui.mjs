// 船カスタマイズ画面の刷新 (2026/12/07) の実ブラウザ確認
//   PC 1280×720 / スマホ横持ち 844×390:
//     - 船の3Dプレビューが大きく表示され、付け替えで即変わること
//     - 部位スロット (旗/帆/船首像/大砲/船体) が船の周りに置かれること
//     - 性能表示とムキムキマンのひとことが構成で変わること
//     - スロットボタンが44px以上で、モーダルが画面内に収まること
// 使い方: npm run build のあと node scripts/e2e-ship-customize-ui.mjs
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'ship-customize-ui');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8991;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`;
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/`;

let passed = 0, failed = 0;
const results = [];
function check(name, ok, detail) {
  results.push({ name, ok: !!ok, detail: detail || '' });
  if (ok) { passed++; console.log('  [PASS] ' + name + (detail ? ' — ' + detail : '')); }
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
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage', '--js-flags=--max-old-space-size=768', '--disable-extensions', '--mute-audio'],
  });
  // reducedMotion でモーダルの入場アニメーションを止め、寸法計測を安定させる。
  // serviceWorkers は止めて、SW更新による再読込で計測が壊れないようにする。
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
  // 高負荷環境でも読み込めるよう、描画を軽くし音声ファイルの読み込みを止める
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({
        preset: 'light', renderScale: '0.5', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 30,
      }));
    } catch (e) { /* ignore */ }
    // 描画ループのCPU占有を抑える (確認用途では低fpsで十分)
    const origRaf = window.requestAnimationFrame.bind(window);
    let lastRun = 0;
    window.requestAnimationFrame = (cb) => origRaf((t) => {
      if (t - lastRun < 150) { window.requestAnimationFrame(cb); return; }
      lastRun = t;
      cb(t);
    });
  });
  await ctx.route(/\.(mp3|wav|ogg)(\?|$)/, (route) => route.abort());
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('[pageerror] ' + String(e).slice(0, 200)));
  let browserDead = false;
  // VM負荷が高い環境では evaluate が30秒を超えるため、長めに待つ
  const ev = (fn, arg) => Promise.race([
    page.evaluate(fn, arg).catch((e) => {
      if (String(e).includes('has been closed')) browserDead = true;
      console.log('[eval-error] ' + String(e).slice(0, 200)); return null;
    }),
    sleep(180000).then(() => null),
  ]);

  await page.goto(BASE, { waitUntil: 'commit', timeout: 300000 }).catch((e) => console.log('[goto] ' + String(e).slice(0, 120)));
  {
    let tries = 0;
    for (;;) {
      const ready = await ev(() => typeof window.openShipPartsUI === 'function' && typeof window.grantShipPart === 'function');
      if (ready) break;
      if (browserDead) throw new Error('ブラウザが終了した');
      if (++tries > 160) throw new Error('ゲームが読み込めない');
      if (tries % 5 === 0) console.log('[load] waiting tries=' + tries);
      await sleep(3000);
    }
    console.log('[load] ready');
  }

  // 状態を用意する: コインと数点のパーツ、旗の候補 (図鑑登録済みキャラ)
  await ev(() => {
    window.coins = 9000;
    ['hull_candy', 'cannon_silver', 'sail_stripe', 'figurehead_moon', 'sail_big', 'hull_gold'].forEach(k => window.grantShipPart(k));
    if (typeof caughtMonsters !== 'undefined' && caughtMonsters && typeof caughtMonsters.add === 'function') {
      caughtMonsters.add('いちごスライム');
    }
  });

  // プレビュー canvas の描画をサンプルする (描画直後のフレームで2Dへ写して読む)
  const samplePreview = () => ev(() => new Promise((resolve) => {
    const src = document.getElementById('ship-parts-preview-canvas');
    if (!src) { resolve(null); return; }
    requestAnimationFrame(() => requestAnimationFrame(() => {
      try {
        const c = document.createElement('canvas');
        c.width = 64; c.height = 48;
        const g = c.getContext('2d');
        g.drawImage(src, 0, 0, 64, 48);
        const d = g.getImageData(0, 0, 64, 48).data;
        const colors = new Set();
        for (let i = 0; i < d.length; i += 4) {
          colors.add((d[i] >> 4) + ',' + (d[i + 1] >> 4) + ',' + (d[i + 2] >> 4));
        }
        // 不透明率は船のいる中央領域で測る (舞台が横に広いと全体比が下がるため)
        let opaque = 0;
        for (let y = 10; y < 38; y++) for (let x = 16; x < 48; x++) {
          if (d[(y * 64 + x) * 4 + 3] > 40) opaque++;
        }
        resolve({ opaqueRatio: opaque / (32 * 28), colorCount: colors.size, hash: Array.from(d.slice(0, 4000)).join(',') });
      } catch (e) { resolve(null); }
    }));
  }));

  // モーダルの入場アニメーション (pop-in 0.2s) が終わってから測る
  const settleLayout = () => page.waitForFunction(() => {
    const s = document.querySelector('#ship-parts-slots .ship-slot-btn');
    return s && s.getBoundingClientRect().height >= 43.5;
  }, null, { timeout: 30000 }).catch(() => {});

  const measureLayout = () => ev(() => {
    const box = document.getElementById('ship-parts-box');
    const stage = document.getElementById('ship-parts-stage');
    const slots = Array.from(document.querySelectorAll('#ship-parts-slots .ship-slot-btn'));
    const boxRect = box ? box.getBoundingClientRect() : null;
    const stageRect = stage ? stage.getBoundingClientRect() : null;
    return {
      shown: !!boxRect && boxRect.width > 0,
      boxInView: !!boxRect && boxRect.left >= -1 && boxRect.right <= innerWidth + 1,
      stageW: stageRect ? Math.round(stageRect.width) : 0,
      stageH: stageRect ? Math.round(stageRect.height) : 0,
      slotCount: slots.length,
      slotMinH: slots.length ? Math.min(...slots.map(s => s.getBoundingClientRect().height)) : 0,
      slotsInStage: slots.every(s => {
        const r = s.getBoundingClientRect();
        return stageRect && r.left >= stageRect.left - 1 && r.right <= stageRect.right + 1
          && r.top >= stageRect.top - 1 && r.bottom <= stageRect.bottom + 1;
      }),
      perfRows: document.querySelectorAll('#ship-parts-perf .ship-perf-row').length,
      comment: (document.getElementById('ship-parts-comment') || {}).textContent || '',
      listTitle: (document.querySelector('#ship-parts-list .ship-part-slot-title') || {}).textContent || '',
      rows: document.querySelectorAll('#ship-parts-list .ship-part-row').length,
    };
  });

  /* ===== PC 1280×720 ===== */
  await ev(() => window.openShipPartsUI());
  await sleep(2500);
  await settleLayout();
  const pc1 = await measureLayout();
  console.log('[pc] ' + JSON.stringify(pc1));
  check('PC: モーダルが表示され画面幅に収まる', pc1 && pc1.shown && pc1.boxInView);
  check('PC: プレビューの舞台が大きく出る', pc1 && pc1.stageW >= 400 && pc1.stageH >= 200, `stage=${pc1 && pc1.stageW}x${pc1 && pc1.stageH}`);
  check('PC: スロットは5つで舞台内に収まる', pc1 && pc1.slotCount === 5 && pc1.slotsInStage);
  check('PC: スロットボタンは44px以上', pc1 && pc1.slotMinH >= 44, `minH=${pc1 && pc1.slotMinH}`);
  check('PC: 性能表示は4行', pc1 && pc1.perfRows === 4);
  check('PC: ムキムキマンのひとことが出る', pc1 && pc1.comment.includes('ムキムキマン'));
  const sample1 = await samplePreview();
  check('PC: プレビューが描画されている', sample1 && sample1.opaqueRatio > 0.3 && sample1.colorCount > 8,
    sample1 ? `不透明率=${sample1.opaqueRatio.toFixed(2)} 色数=${sample1.colorCount}` : 'サンプル失敗');
  await page.screenshot({ timeout: 120000, path: path.join(OUT, 'pc-hull.png') });

  // 帆スロットへ切り替え → パーツ一覧が帆になり、付け替えでプレビューと性能が変わる
  await ev(() => document.querySelector('#ship-parts-slots .ship-slot-btn[data-slot="sail"]').click());
  await sleep(600);
  await settleLayout();
  const pc2 = await measureLayout();
  check('PC: 帆スロットで一覧が帆のパーツになる', pc2 && pc2.listTitle.includes('帆のパーツ') && pc2.rows >= 4, `title=${pc2 && pc2.listTitle} rows=${pc2 && pc2.rows}`);
  await ev(() => document.querySelector('#ship-parts-list button[data-action="equip"][data-key="sail_big"]').click());
  await sleep(900);
  const perfAfter = await ev(() => {
    const rows = Array.from(document.querySelectorAll('#ship-parts-perf .ship-perf-row'));
    return rows.map(r => r.textContent.trim());
  });
  check('PC: おおきな帆で性能表示が +10% になる', perfAfter && perfAfter[0].includes('+10%'), JSON.stringify(perfAfter));
  const sample2 = await samplePreview();
  check('PC: 付け替えでプレビューが変わる', sample1 && sample2 && sample1.hash !== sample2.hash);
  await page.screenshot({ timeout: 120000, path: path.join(OUT, 'pc-sail.png') });

  // 旗スロット → 候補が出て選べる
  await ev(() => document.querySelector('#ship-parts-slots .ship-slot-btn[data-slot="flag"]').click());
  await sleep(600);
  const flagCells = await ev(() => document.querySelectorAll('#ship-parts-list .ship-flag-cell').length);
  check('PC: 旗スロットで図鑑登録キャラの候補が出る', flagCells >= 1, `候補=${flagCells}`);
  await page.screenshot({ timeout: 120000, path: path.join(OUT, 'pc-flag.png') });

  // 未所持パーツ: 買うボタンで購入でき、装着とセーブに反映される
  await ev(() => document.querySelector('#ship-parts-slots .ship-slot-btn[data-slot="cannon"]').click());
  await sleep(500);
  const buyState = await ev(() => {
    const btn = document.querySelector('#ship-parts-list button[data-action="buy"][data-key="cannon_bronze"]');
    if (!btn) return { found: false };
    const before = window.coins;
    btn.click();
    return { found: true, before, after: window.coins, equipped: window.getEquippedShipParts().cannon };
  });
  check('PC: 未所持の大砲を買える', buyState && buyState.found && buyState.after < buyState.before, JSON.stringify(buyState));
  await ev(() => document.querySelector('#ship-parts-list button[data-action="equip"][data-key="cannon_bronze"]').click());
  await sleep(500);
  const saveState = await ev(() => {
    window.closeShipPartsUI();
    const raw = localStorage.getItem('capture_rpg_save_v1');
    const data = raw ? JSON.parse(raw) : null;
    const sp = data && data.sailing && data.sailing.shipParts;
    return sp ? { owned: sp.owned, equipped: sp.equipped, flagChar: sp.flagChar } : null;
  });
  check('PC: セーブに購入と装着が反映される',
    saveState && saveState.owned.includes('cannon_bronze') && saveState.equipped.cannon === 'cannon_bronze',
    JSON.stringify(saveState && saveState.equipped));

  /* ===== スマホ横持ち 844×390 ===== */
  await page.setViewportSize({ width: 844, height: 390 });
  await ev(() => window.openShipPartsUI());
  await sleep(2500);
  await settleLayout();
  const ph1 = await measureLayout();
  console.log('[phone] ' + JSON.stringify(ph1));
  check('スマホ: モーダルが画面幅に収まる', ph1 && ph1.shown && ph1.boxInView);
  check('スマホ: スロットは5つで舞台内に収まる', ph1 && ph1.slotCount === 5 && ph1.slotsInStage);
  check('スマホ: スロットボタンは44px以上', ph1 && ph1.slotMinH >= 44, `minH=${ph1 && ph1.slotMinH}`);
  check('スマホ: プレビューの舞台が出る', ph1 && ph1.stageW >= 300 && ph1.stageH >= 140, `stage=${ph1 && ph1.stageW}x${ph1 && ph1.stageH}`);
  const samplePh = await samplePreview();
  check('スマホ: プレビューが描画されている', samplePh && samplePh.opaqueRatio > 0.3 && samplePh.colorCount > 8,
    samplePh ? `不透明率=${samplePh.opaqueRatio.toFixed(2)} 色数=${samplePh.colorCount}` : 'サンプル失敗');
  await page.screenshot({ timeout: 120000, path: path.join(OUT, 'phone-844x390.png') });

  // 閉じて開き直してもプレビューが復旧する (canvas 取り替え対策の確認)
  await ev(() => window.closeShipPartsUI());
  await sleep(500);
  await ev(() => window.openShipPartsUI());
  await sleep(2000);
  const sampleRe = await samplePreview();
  check('再オープンでもプレビューが描画される', sampleRe && sampleRe.opaqueRatio > 0.3 && sampleRe.colorCount > 8,
    sampleRe ? `不透明率=${sampleRe.opaqueRatio.toFixed(2)} 色数=${sampleRe.colorCount}` : 'サンプル失敗');
  await page.screenshot({ timeout: 120000, path: path.join(OUT, 'phone-reopen.png') });

  /* ===== スマホ横持ち 740×360 (小さい画面でも収まること) ===== */
  await page.setViewportSize({ width: 740, height: 360 });
  await ev(() => window.openShipPartsUI());
  await sleep(2500);
  await settleLayout();
  const sm1 = await measureLayout();
  console.log('[phone740] ' + JSON.stringify(sm1));
  check('スマホ740: モーダルが画面幅に収まる', sm1 && sm1.shown && sm1.boxInView);
  check('スマホ740: スロットは5つで舞台内に収まる', sm1 && sm1.slotCount === 5 && sm1.slotsInStage);
  check('スマホ740: スロットボタンは44px以上', sm1 && sm1.slotMinH >= 44, `minH=${sm1 && sm1.slotMinH}`);
  check('スマホ740: プレビューの舞台が出る', sm1 && sm1.stageW >= 300 && sm1.stageH >= 140, `stage=${sm1 && sm1.stageW}x${sm1 && sm1.stageH}`);
  const sampleSm = await samplePreview();
  check('スマホ740: プレビューが描画されている', sampleSm && sampleSm.opaqueRatio > 0.3 && sampleSm.colorCount > 8,
    sampleSm ? `不透明率=${sampleSm.opaqueRatio.toFixed(2)} 色数=${sampleSm.colorCount}` : 'サンプル失敗');
  await page.screenshot({ timeout: 120000, path: path.join(OUT, 'phone-740x360.png') });

  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify({ results }, null, 2));
  console.log(failed ? `\nNG: ${failed} 件` : '\n全項目 OK');
  process.exitCode = failed ? 1 : 0;
} catch (e) {
  console.error('E2E 失敗:', e);
  try { await page.screenshot({ timeout: 120000, path: path.join(OUT, 'error.png') }); } catch { /* ignore */ }
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
