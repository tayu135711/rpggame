// 食材合成屋の見え方とステージ7熱ゲージ残留の確認 (2026/12/11 実機指摘2件)
//   PC 1280x720 / スマホ横持ち 740x360 で合成屋を開き、候補が全部選べるか実測する。
//   熱ゲージはステージ7探索中の状態から島へ戻し、残らないか確認する。
// 使い方: npm run build のあと node scripts/e2e-fusion-gauge-fix.mjs <出力先>
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.argv[2] || path.join(root, 'e2e-report', 'fusion-gauge-fix');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8977;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/`;
const VPS = process.env.AUDIT_VP === 'phone'
  ? [{ name: 'phone', width: 740, height: 360 }]
  : process.env.AUDIT_VP === 'pc'
    ? [{ name: 'pc', width: 1280, height: 720 }]
    : [{ name: 'pc', width: 1280, height: 720 }, { name: 'phone', width: 740, height: 360 }];

let browser = null;
const report = {};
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
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage', '--renderer-process-limit=1', '--js-flags=--max-old-space-size=512', '--disable-extensions', '--mute-audio'],
  });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('[pageerror] ' + String(e).slice(0, 160)));
  let browserDead = false;
  const ev = (fn, arg) => Promise.race([
    page.evaluate(fn, arg).catch((e) => {
      if (String(e).includes('has been closed') || String(e).includes('crashed')) browserDead = true;
      console.log('[eval-error] ' + String(e).slice(0, 160)); return null;
    }),
    sleep(300000).then(() => null),
  ]);

  const saveDump = JSON.parse(fs.readFileSync(path.join(root, '..', '..', 'playthrough-run', 'save-ending.json'), 'utf8'));
  await page.addInitScript((dump) => {
    for (const [k, v] of Object.entries(dump)) { try { localStorage.setItem(k, v); } catch (e) {} }
    try { localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({ renderScale: '0.5', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 0 })); } catch (e) {}
    if (navigator.serviceWorker) {
      navigator.serviceWorker.register = () => Promise.resolve({ scope: location.href, addEventListener() {}, removeEventListener() {}, unregister: () => Promise.resolve(true), update: () => Promise.resolve() });
    }
  }, saveDump);

  await page.goto(BASE, { waitUntil: 'commit', timeout: 300000 }).catch((e) => console.log('[goto] ' + String(e).slice(0, 120)));
  {
    let tries = 0;
    for (;;) {
      const ready = await ev(() => typeof openFusionShop === 'function' && typeof renderFusionShopList === 'function' && typeof updateStage7HeatGauge === 'function');
      if (ready) break;
      if (browserDead) throw new Error('ブラウザが終了した');
      if (++tries > 200) throw new Error('ゲームが読み込めない');
      if (tries % 10 === 0) console.log('[load] waiting tries=' + tries);
      await sleep(1500);
    }
    console.log('[load] ready');
  }
  await ev(() => {
    const t = document.getElementById('title-screen');
    if (t) t.style.display = 'none';
    document.body.classList.remove('title-screen-active');
    const b = document.getElementById('boot-loading-screen');
    if (b) b.style.display = 'none';
  });
  await ev(() => { window.__origRaf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = () => 0; });
  await sleep(1500);

  const cdp = await ctx.newCDPSession(page);
  const shot = async (name, keepCanvas) => {
    try {
      await ev((keep) => { if (window.__origRaf) window.requestAnimationFrame = window.__origRaf; document.getAnimations().forEach((a) => { try { a.finish(); } catch (e) {} }); if (!keep) { document.querySelectorAll('canvas').forEach((c) => { c.dataset.prevDisplay = c.style.display; c.style.display = 'none'; }); document.body.style.background = '#e8d9b0'; } }, !!keepCanvas);
      await sleep(4000);
      const { data } = await Promise.race([
        cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: false }),
        sleep(120000).then(() => { throw new Error('capture timeout'); }),
      ]);
      fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(data, 'base64'));
      await ev(() => { document.querySelectorAll('canvas').forEach((c) => { c.style.display = c.dataset.prevDisplay || ''; }); });
    } catch (e) { console.log('  [shot-skip] ' + name + ': ' + String(e).slice(0, 120)); }
    await ev(() => { window.requestAnimationFrame = () => 0; });
  };

  const closeDialogue = async () => {
    for (let i = 0; i < 20; i++) {
      const done = await ev(() => {
        const choice = document.querySelector('.dialogue-choice-btn');
        if (choice) { choice.click(); return false; }
        if (typeof dialogueOpen !== 'undefined' && dialogueOpen && typeof advanceDialogue === 'function') { advanceDialogue(); return false; }
        return true;
      });
      if (done) break;
      await sleep(300);
    }
  };

  for (const vp of VPS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await sleep(800);
    console.log(`== ${vp.name} fusion ==`);
    // 候補が並ぶ状態を作る (エンディングセーブの手持ちだけでは候補0体のため、計測用の仲間をボックスへ入れる)
    await ev(() => {
      try {
        if (typeof box !== 'undefined' && Array.isArray(box) && !box.some((f) => f && f.__auditFake)) {
          const px = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=';
          for (let i = 0; i < 12; i++) box.push({ __auditFake: true, name: '計測なかま' + (i + 1), level: 10 + i, rarity: (i % 5) + 1, equips: {}, _iconUrl: px });
        }
      } catch (e) {}
    });
    const opened = await ev(() => {
      try { openFusionShop(); return document.getElementById('fusion-shop-screen')?.style.display; } catch (e) { return 'error:' + String(e).slice(0, 120); }
    });
    console.log('opened:', opened);
    await closeDialogue();
    await sleep(500);
    const m = await ev(() => {
      document.getAnimations().forEach((a) => { try { a.finish(); } catch (e) {} });
      const panel = document.getElementById('fusion-shop-list-panel');
      const grid = document.querySelector('#fusion-shop-list .fusion-grid');
      const cells = [...document.querySelectorAll('#fusion-shop-list .fusion-cell')];
      const exitBtn = document.getElementById('btn-fusion-shop-exit');
      const dialogue = document.getElementById('fusion-shop-dialogue');
      const pr = panel.getBoundingClientRect();
      const vh = window.innerHeight, vw = window.innerWidth;
      // 全候補が「グリッドをスクロールすれば全部見える」か: グリッド内の各セルを順に表示位置へ送り、中心がグリッド枠内に入るか
      let reachable = 0;
      const gr = grid.getBoundingClientRect();
      for (const c of cells) {
        c.scrollIntoView({ block: 'center' });
        const r = c.getBoundingClientRect();
        const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        if (cx >= gr.left && cx <= gr.right && cy >= gr.top && cy <= gr.bottom && cy >= 0 && cy <= vh) reachable++;
      }
      if (grid) grid.scrollTop = 0;
      const firstCell = cells[0]?.getBoundingClientRect();
      return {
        dialogueText: dialogue?.textContent || '',
        candidateCount: cells.length,
        reachable,
        panel: { top: Math.round(pr.top), bottom: Math.round(pr.bottom), height: Math.round(pr.height), vh, scrollH: panel.scrollHeight, clientH: panel.clientHeight, panelScrolls: panel.scrollHeight > panel.clientHeight + 2 },
        grid: grid ? { top: Math.round(gr.top), bottom: Math.round(gr.bottom), scrollH: grid.scrollHeight, clientH: grid.clientHeight, scrolls: grid.scrollHeight > grid.clientHeight + 2 } : null,
        exitInView: (() => { const r = exitBtn.getBoundingClientRect(); return r.top >= 0 && r.bottom <= vh; })(),
        firstCellInView: firstCell ? (firstCell.top >= 0 && firstCell.bottom <= vh) : null,
        panelWithinScreen: pr.top >= 0 && pr.bottom <= vh && pr.left >= 0 && pr.right <= vw,
      };
    });
    console.log(JSON.stringify(m));
    report[`${vp.name}-fusion`] = m;
    await shot(`${vp.name}-fusion`, true);
    // 2体選んだ状態: 合成ボタンの文言と、A/B枠・候補の見え方を確認する
    const sel = await ev(async () => {
      const cells = [...document.querySelectorAll('#fusion-shop-list .fusion-cell')];
      cells[0]?.click();
      await new Promise((r) => setTimeout(r, 300));
      const cells2 = [...document.querySelectorAll('#fusion-shop-list .fusion-cell')];
      cells2[1]?.click();
      await new Promise((r) => setTimeout(r, 300));
      const btn = document.getElementById('btn-fusion-execute');
      const grid = document.querySelector('#fusion-shop-list .fusion-grid');
      const firstCell = document.querySelector('#fusion-shop-list .fusion-cell')?.getBoundingClientRect();
      return {
        buttonText: btn?.textContent || '',
        buttonDisabled: !!btn?.disabled,
        gridClientH: grid?.clientHeight ?? null,
        firstCellInView: firstCell ? (firstCell.top >= 0 && firstCell.bottom <= window.innerHeight) : null,
      };
    });
    console.log('selected:', JSON.stringify(sel));
    report[`${vp.name}-fusion-selected`] = sel;
    await shot(`${vp.name}-fusion-selected`, true);
    await ev(() => { try { closeFusionShop(); } catch (e) {} });
    await sleep(500);
  }

  // 熱ゲージ: ステージ7探索中の表示状態から島へ戻し、残らないか見る
  await page.setViewportSize({ width: 1280, height: 720 });
  console.log('== gauge ==');
  const gauge = await ev(async () => {
    const gaugeEl = document.getElementById('stage7-heat-gauge');
    // ステージ7探索中を再現: 島オーバーレイ非表示・ステージ7・ゲージ表示中
    document.getElementById('island-overlay').style.display = 'none';
    try { islandOverlayOpen = false; } catch (e) {}
    try { currentStageNo = 7; } catch (e) {}
    try { currentMapMode = 'stage'; } catch (e) {}
    gaugeEl.textContent = '熱で 傷みが はやまってる かも……';
    gaugeEl.style.background = '#a06600';
    gaugeEl.style.display = 'block';
    try { stage7HeatGaugeTier = 1; } catch (e) {}
    const beforeReturn = gaugeEl.style.display;
    // 島へ戻る (openIslandOverlay が島帰還の片付けを行う)
    try { openIslandOverlay(); } catch (e) {}
    const afterReturnCall = gaugeEl.style.display;
    // 描画ループを数秒回して、毎フレームの判定でも消えるか見る
    if (window.__origRaf) window.requestAnimationFrame = window.__origRaf;
    await new Promise((r) => setTimeout(r, 3000));
    const afterFrames = gaugeEl.style.display;
    const visible = (() => { const r = gaugeEl.getBoundingClientRect(); const cs = getComputedStyle(gaugeEl); return cs.display !== 'none' && r.width > 0; })();
    window.requestAnimationFrame = () => 0;
    return { beforeReturn, afterReturnCall, afterFrames, visibleOnIsland: visible };
  });
  console.log(JSON.stringify(gauge));
  report.gauge = gauge;
  await shot('gauge-island', true);

  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
  console.log('DONE');
} finally {
  try { if (browser) await browser.close(); } catch (e) {}
  try { server.kill(); } catch (e) {}
}
