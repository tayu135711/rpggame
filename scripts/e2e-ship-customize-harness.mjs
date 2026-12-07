// 船カスタマイズ画面の軽量確認ハーネス (2026/12/07)
// ゲーム全体を起動せず、実物の css/style.css と index.html のモーダル構造、
// three.min.js と js/ship-parts.ts (rolldown で変換) だけを読み込んで
// レイアウト・スロット配置・プレビュー描画・付け替え反映を確認する。
// 本編E2E (scripts/e2e-ship-customize-ui.mjs) の補助。VM高負荷時の確認用。
// 使い方: node scripts/e2e-ship-customize-harness.mjs
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { transformSync } from 'rolldown/experimental';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'ship-customize-ui');
fs.mkdirSync(OUT, { recursive: true });
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// --- ハーネスHTMLを組み立てる (実物のモーダル構造とCSSを使う) ---
const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const modalMatch = indexHtml.match(/<div id="ship-parts-modal"[\s\S]*?<button class="btn" id="btn-ship-parts-close">とじる<\/button>\s*<\/div>\s*<\/div>/);
if (!modalMatch) { console.error('ship-parts-modal が index.html に見つからない'); process.exit(2); }
const css = fs.readFileSync(path.join(root, 'css/style.css'), 'utf8');
const shipPartsTs = fs.readFileSync(path.join(root, 'js/ship-parts.ts'), 'utf8');
const transformed = transformSync(path.join(root, 'js/ship-parts.ts'), shipPartsTs);
if (transformed.errors.length) { console.error(transformed.errors); process.exit(2); }
const shipPartsJs = transformed.code;
const threeJs = fs.readFileSync(path.join(root, 'js/vendor/three.min.js'), 'utf8');

const harnessHtml = `<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>${css}</style>
<style>body { margin: 0; background: #20303c; }</style>
</head><body>
${modalMatch[0]}
<script>${threeJs}</script>
<script>
// ship-parts.ts が参照する最小限の土台 (本編では各モジュールが用意する)
window.FEATURE_FLAGS = { sailing: true };
window.coins = 9000;
window.saveGame = function () {};
window.openModal = function (id) { const m = document.getElementById(id); if (m) m.style.display = 'flex'; return true; };
window.closeModal = function (id) { const m = document.getElementById(id); if (m) m.style.display = 'none'; return true; };
window.ENEMY_TYPES = [
  { name: 'いちごスライム', color: 0xff5c8a },
  { name: 'カニ衛兵隊長', color: 0x4a90d9 },
];
window.caughtMonsters = new Set(['いちごスライム', 'カニ衛兵隊長']);
window.getMonsterTypeIconUrl = function (species) {
  const c = document.createElement('canvas'); c.width = 48; c.height = 48;
  const g = c.getContext('2d');
  g.fillStyle = '#' + (species.color >>> 0).toString(16).padStart(6, '0');
  g.beginPath(); g.arc(24, 24, 18, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#fff'; g.beginPath(); g.arc(18, 20, 4, 0, Math.PI * 2); g.arc(30, 20, 4, 0, Math.PI * 2); g.fill();
  return c.toDataURL();
};
</script>
<script>${shipPartsJs}</script>
<script>
['hull_candy', 'cannon_silver', 'sail_stripe', 'figurehead_moon', 'sail_big', 'hull_gold'].forEach(function (k) { window.grantShipPart(k); });
window.openShipPartsUI();
</script>
</body></html>`;

const server = createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(harnessHtml);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/`;

let passed = 0, failed = 0;
const results = [];
function check(name, ok, detail) {
  results.push({ name, ok: !!ok, detail: detail || '' });
  if (ok) { passed++; console.log('  [PASS] ' + name + (detail ? ' — ' + detail : '')); }
  else { failed++; console.log('  [FAIL] ' + name + (detail ? ' — ' + detail : '')); }
}

let browser = null;
try {
  browser = await chromium.launch({
    executablePath: CHROME,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage', '--mute-audio'],
  });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('[pageerror] ' + String(e).slice(0, 200)));
  await page.goto(BASE, { waitUntil: 'load', timeout: 240000 });
  await page.waitForFunction(() => typeof window.openShipPartsUI === 'function'
    && document.querySelectorAll('#ship-parts-slots .ship-slot-btn').length === 5, null, { timeout: 240000 });

  const measureLayout = () => page.evaluate(() => {
    const box = document.getElementById('ship-parts-box');
    const stage = document.getElementById('ship-parts-stage');
    const slots = Array.from(document.querySelectorAll('#ship-parts-slots .ship-slot-btn'));
    const boxRect = box ? box.getBoundingClientRect() : null;
    const stageRect = stage ? stage.getBoundingClientRect() : null;
    const slotRects = {};
    slots.forEach((s) => {
      const r = s.getBoundingClientRect();
      slotRects[s.dataset.slot] = { cx: Math.round(r.left + r.width / 2), cy: Math.round(r.top + r.height / 2), h: Math.round(r.height) };
    });
    return {
      shown: !!boxRect && boxRect.width > 0,
      boxInView: !!boxRect && boxRect.left >= -1 && boxRect.right <= innerWidth + 1,
      stageW: stageRect ? Math.round(stageRect.width) : 0,
      stageH: stageRect ? Math.round(stageRect.height) : 0,
      stageCx: stageRect ? Math.round(stageRect.left + stageRect.width / 2) : 0,
      stageCy: stageRect ? Math.round(stageRect.top + stageRect.height / 2) : 0,
      slotCount: slots.length,
      slotMinH: slots.length ? Math.min(...slots.map((s) => s.getBoundingClientRect().height)) : 0,
      slotsInStage: slots.every((s) => {
        const r = s.getBoundingClientRect();
        return stageRect && r.left >= stageRect.left - 1 && r.right <= stageRect.right + 1
          && r.top >= stageRect.top - 1 && r.bottom <= stageRect.bottom + 1;
      }),
      slotRects,
      perfRows: document.querySelectorAll('#ship-parts-perf .ship-perf-row').length,
      perfText: Array.from(document.querySelectorAll('#ship-parts-perf .ship-perf-row')).map((r) => r.textContent.trim()),
      comment: (document.getElementById('ship-parts-comment') || {}).textContent || '',
      listTitle: (document.querySelector('#ship-parts-list .ship-part-slot-title') || {}).textContent || '',
      rows: document.querySelectorAll('#ship-parts-list .ship-part-row').length,
    };
  });

  // WebGLキャンバスの直接読み取りは描画バッファの都合で空になることがあるため、
  // 舞台のスクリーンショットを撮って画素を数える(見た目の確認として確実な方法)
  const samplePreview = async () => {
    const box = await page.evaluate(() => {
      const el = document.getElementById('ship-parts-stage');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    });
    if (!box) return null;
    const shot = await page.screenshot({ clip: box });
    return page.evaluate(async (b64) => {
      const img = new Image();
      await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = 'data:image/png;base64,' + b64; });
      const c = document.createElement('canvas');
      c.width = 64; c.height = 48;
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0, 64, 48);
      const d = g.getImageData(0, 0, 64, 48).data;
      const colors = new Set();
      for (let i = 0; i < d.length; i += 4) {
        colors.add((d[i] >> 4) + ',' + (d[i + 1] >> 4) + ',' + (d[i + 2] >> 4));
      }
      // 船のいる中央領域で、空や海の単色でない画素の割合を測る
      let varied = 0;
      for (let y = 10; y < 38; y++) for (let x = 16; x < 48; x++) {
        const i = (y * 64 + x) * 4;
        const key = (d[i] >> 4) + ',' + (d[i + 1] >> 4) + ',' + (d[i + 2] >> 4);
        if (key !== '13,15,15' && key !== '15,15,15' && key !== '3,9,13' && key !== '4,10,14') varied++;
      }
      return { opaqueRatio: varied / (32 * 28), colorCount: colors.size, hash: Array.from(d.slice(0, 4000)).join(',') };
    }, shot.toString('base64'));
  };

  /* ===== PC 1280×720 ===== */
  await sleep(1500);
  const pc1 = await measureLayout();
  console.log('[pc] ' + JSON.stringify(pc1));
  check('PC: モーダルが表示され画面幅に収まる', pc1.shown && pc1.boxInView);
  check('PC: プレビューの舞台が大きく出る', pc1.stageW >= 400 && pc1.stageH >= 200, `stage=${pc1.stageW}x${pc1.stageH}`);
  check('PC: スロットは5つで舞台内に収まる', pc1.slotCount === 5 && pc1.slotsInStage);
  check('PC: スロットボタンは44px以上', pc1.slotMinH >= 44, `minH=${pc1.slotMinH}`);
  check('PC: 旗スロットは舞台の左上 (マスト頂上を隠さない)', pc1.slotRects.flag && pc1.slotRects.flag.cx < pc1.stageCx - 60 && pc1.slotRects.flag.cy < pc1.stageCy,
    JSON.stringify(pc1.slotRects.flag));
  check('PC: 船首像スロットは左側', pc1.slotRects.figurehead && pc1.slotRects.figurehead.cx < pc1.stageCx, JSON.stringify(pc1.slotRects.figurehead));
  check('PC: 船体スロットは下側中央', pc1.slotRects.hull && Math.abs(pc1.slotRects.hull.cx - pc1.stageCx) <= 30 && pc1.slotRects.hull.cy > pc1.stageCy,
    JSON.stringify(pc1.slotRects.hull));
  check('PC: 性能表示は4行', pc1.perfRows === 4);
  check('PC: ムキムキマンのひとことが出る', pc1.comment.includes('ムキムキマン'));
  const sample1 = await samplePreview();
  check('PC: プレビューが描画されている', sample1 && sample1.opaqueRatio > 0.3 && sample1.colorCount > 8,
    sample1 ? `不透明率=${sample1.opaqueRatio.toFixed(2)} 色数=${sample1.colorCount}` : 'サンプル失敗');
  await page.screenshot({ timeout: 120000, path: path.join(OUT, 'harness-pc-hull.png') });

  await page.evaluate(() => document.querySelector('#ship-parts-slots .ship-slot-btn[data-slot="sail"]').click());
  await sleep(400);
  const pc2 = await measureLayout();
  check('PC: 帆スロットで一覧が帆のパーツになる', pc2.listTitle.includes('帆のパーツ') && pc2.rows >= 4, `title=${pc2.listTitle} rows=${pc2.rows}`);
  await page.evaluate(() => document.querySelector('#ship-parts-list button[data-action="equip"][data-key="sail_big"]').click());
  await sleep(600);
  const pc3 = await measureLayout();
  check('PC: おおきな帆で性能表示が +10% になる', pc3.perfText[0] && pc3.perfText[0].includes('+10%'), JSON.stringify(pc3.perfText));
  const sample2 = await samplePreview();
  check('PC: 付け替えでプレビューが変わる', sample1 && sample2 && sample1.hash !== sample2.hash);
  await page.screenshot({ timeout: 120000, path: path.join(OUT, 'harness-pc-sail.png') });

  await page.evaluate(() => document.querySelector('#ship-parts-slots .ship-slot-btn[data-slot="flag"]').click());
  await sleep(400);
  const flagCells = await page.evaluate(() => document.querySelectorAll('#ship-parts-list .ship-flag-cell').length);
  check('PC: 旗スロットで図鑑登録キャラの候補が出る', flagCells >= 2, `候補=${flagCells}`);
  await page.evaluate(() => document.querySelector('#ship-parts-list button[data-action="flag"][data-key="いちごスライム"]').click());
  await sleep(600);
  const sample3 = await samplePreview();
  check('PC: 旗の変更でプレビューが変わる', sample2 && sample3 && sample2.hash !== sample3.hash);
  await page.screenshot({ timeout: 120000, path: path.join(OUT, 'harness-pc-flag.png') });

  await page.evaluate(() => document.querySelector('#ship-parts-slots .ship-slot-btn[data-slot="cannon"]').click());
  await sleep(400);
  const buyState = await page.evaluate(() => {
    const btn = document.querySelector('#ship-parts-list button[data-action="buy"][data-key="cannon_bronze"]');
    if (!btn) return { found: false };
    const before = window.coins;
    btn.click();
    return { found: true, before, after: window.coins };
  });
  check('PC: 未所持の大砲を買える', buyState.found && buyState.after < buyState.before, JSON.stringify(buyState));
  await page.evaluate(() => document.querySelector('#ship-parts-list button[data-action="equip"][data-key="cannon_bronze"]').click());
  await sleep(500);
  const saveState = await page.evaluate(() => window.getShipPartsSaveState());
  check('PC: セーブ状態に購入と装着が反映される',
    saveState && saveState.owned.includes('cannon_bronze') && saveState.equipped.cannon === 'cannon_bronze' && saveState.flagChar === 'いちごスライム',
    JSON.stringify(saveState && saveState.equipped));
  await page.screenshot({ timeout: 120000, path: path.join(OUT, 'harness-pc-cannon.png') });

  /* ===== スマホ横持ち ===== */
  for (const [w, h, tag] of [[844, 390, '844x390'], [740, 360, '740x360']]) {
    await page.setViewportSize({ width: w, height: h });
    await page.evaluate(() => { window.closeShipPartsUI(); window.openShipPartsUI(); });
    await sleep(1500);
    const ph = await measureLayout();
    console.log(`[phone${tag}] ` + JSON.stringify(ph));
    check(`スマホ${tag}: モーダルが画面幅に収まる`, ph.shown && ph.boxInView);
    check(`スマホ${tag}: スロットは5つで舞台内に収まる`, ph.slotCount === 5 && ph.slotsInStage);
    check(`スマホ${tag}: スロットボタンは44px以上`, ph.slotMinH >= 44, `minH=${ph.slotMinH}`);
    check(`スマホ${tag}: プレビューの舞台が出る`, ph.stageW >= 300 && ph.stageH >= 140, `stage=${ph.stageW}x${ph.stageH}`);
    const samplePh = await samplePreview();
    check(`スマホ${tag}: プレビューが描画されている`, samplePh && samplePh.opaqueRatio > 0.3 && samplePh.colorCount > 8,
      samplePh ? `不透明率=${samplePh.opaqueRatio.toFixed(2)} 色数=${samplePh.colorCount}` : 'サンプル失敗');
    await page.screenshot({ timeout: 120000, path: path.join(OUT, `harness-phone-${tag}.png`) });
  }

  // 閉じて開き直してもプレビューが復旧する
  await page.evaluate(() => window.closeShipPartsUI());
  await sleep(400);
  await page.evaluate(() => window.openShipPartsUI());
  await sleep(1200);
  const sampleRe = await samplePreview();
  check('再オープンでもプレビューが描画される', sampleRe && sampleRe.opaqueRatio > 0.3 && sampleRe.colorCount > 8,
    sampleRe ? `不透明率=${sampleRe.opaqueRatio.toFixed(2)} 色数=${sampleRe.colorCount}` : 'サンプル失敗');

  fs.writeFileSync(path.join(OUT, 'harness-report.json'), JSON.stringify({ results }, null, 2));
  console.log(failed ? `\nNG: ${failed} 件` : '\n全項目 OK');
  process.exitCode = failed ? 1 : 0;
} catch (e) {
  console.error('ハーネスE2E 失敗:', e);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.close();
}
