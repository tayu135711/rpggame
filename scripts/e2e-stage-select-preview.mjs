// ステージ選択画面: プレビュー拡大・説明3行・下部の工夫 (2026/12/09 実機指摘) の実ブラウザ確認
//   PC 1280×720 / 1920×1080、スマホ横持ち 844×390 / 740×360
//   - プレビューが大きく、キャラが見えること
//   - 説明文が3行程度で表示されること
//   - 出発前チェックとパーティが下部に見え、出発ボタンが画面内にあること
//   - 本文とフッターの間の大きな空白がないこと
// 使い方: npm run build のあと node scripts/e2e-stage-select-preview.mjs
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'stage-select-preview');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8999;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`;
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/`;

let passed = 0, failed = 0;
function check(name, ok, detail) {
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
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage', '--renderer-process-limit=1', '--js-flags=--max-old-space-size=256', '--disable-extensions', '--mute-audio'],
  });
  const ctx = await browser.newContext({ viewport: { width: 1024, height: 600 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('[pageerror] ' + String(e).slice(0, 200)));
  page.on('crash', () => console.log('[crash] renderer crashed'));
  // 読み込み中の3D描画負荷を落とす (フレームを間引く。止めると起動が進まないため間引きにする)
  await page.addInitScript(() => {
    const orig = window.requestAnimationFrame.bind(window);
    let last = 0;
    window.requestAnimationFrame = (cb) => orig((t) => { if (t - last >= 120) { last = t; cb(t); } else { window.requestAnimationFrame(cb); } });
  });
  let browserDead = false;
  const ev = (fn, arg) => Promise.race([
    page.evaluate(fn, arg).catch((e) => {
      if (String(e).includes('has been closed')) browserDead = true;
      console.log('[eval-error] ' + String(e).slice(0, 200)); return null;
    }),
    sleep(12000).then(() => null),
  ]);

  console.log('[goto] start'); await page.goto(BASE, { waitUntil: 'commit', timeout: 120000 }).catch((e) => console.log('[goto] ' + String(e).slice(0, 120)));
  {
    let tries = 0;
    for (;;) {
      const ready = await ev(() => typeof openStageSelectScreen === 'function' && typeof STAGES !== 'undefined');
      if (ready) break;
      if (browserDead) throw new Error('ブラウザが終了した');
      if (++tries > 160) throw new Error('ゲームが読み込めない');
      if (tries % 5 === 0) console.log('[load] waiting tries=' + tries);
      await sleep(1500);
    }
    console.log('[load] ready');
  }
  await ev(() => { window.requestAnimationFrame = () => 0; });
  await sleep(1200);

  // 全ステージ解放して一覧と選択を実物で見る (発見ゲートは船の状態で決まるため、
  // 一覧に出ないステージは selectStage を直接呼んで詳細だけ確認する)
  await ev(() => { try { STAGES.forEach((s) => { s.unlocked = true; }); } catch (e) {} });
  await ev(() => { if (typeof openStageSelectScreen === 'function') openStageSelectScreen(); });
  await sleep(2500);

  const shot = async (name) => {
    try { await page.screenshot({ path: path.join(OUT, name + '.png'), timeout: 120000, animations: 'disabled' }); }
    catch (e) { console.log('  [shot-skip] ' + name + ': ' + String(e).slice(0, 120)); }
  };

  const measureAll = () => ev(() => {
    const rect = (sel) => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), bottom: Math.round(r.bottom) }; };
    const desc = document.getElementById('stage-detail-desc');
    const descStyle = desc ? getComputedStyle(desc) : null;
    const descLines = desc && descStyle ? Math.round((desc.getBoundingClientRect().height - 16) / parseFloat(descStyle.lineHeight)) : null;
    const body = rect('#stage-preview-body');
    const footer = rect('#stage-preview-footer');
    const readiness = document.getElementById('stage-detail-readiness');
    const partySlots = document.querySelectorAll('#stage-detail-party .stage-detail-party-slot').length;
    const heroBg = (() => { const el = document.getElementById('stage-detail-scene-preview'); return el ? (el.style.background || '').slice(0, 60) : ''; })();
    return {
      hero: rect('#stage-preview-hero'),
      desc: rect('#stage-detail-desc'),
      descText: desc ? desc.textContent.trim().slice(0, 60) : '',
      descLines,
      body, footer,
      gapBodyFooter: body && footer ? footer.y - body.bottom : null,
      depart: rect('#btn-depart'),
      readinessVisible: readiness ? readiness.getBoundingClientRect().height > 0 && getComputedStyle(readiness).display !== 'none' : false,
      readinessText: readiness ? readiness.textContent.trim().slice(0, 60) : '',
      partySlots,
      heroBg,
      listCount: document.querySelectorAll('.stage-list-item').length,
      vh: window.innerHeight,
    };
  });

  async function runViewport(vp) {
    console.log(`\n== ${vp.name} (${vp.width}×${vp.height}) ==`);
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await sleep(1500);
    const m = await measureAll();
    console.log('  [measure] ' + JSON.stringify(m));
    await shot(`${vp.name}-stage1`);
    const isPc = vp.width >= 1024;
    check(`${vp.name} プレビューが表示される`, m && m.hero && m.hero.h >= (isPc ? 240 : 90), JSON.stringify(m && m.hero));
    if (isPc) check(`${vp.name} プレビューが旧215pxより高い`, m && m.hero && m.hero.h > 215, JSON.stringify(m && m.hero));
    check(`${vp.name} 説明文がある`, m && m.descText.length >= 20, m && m.descText);
    check(`${vp.name} 説明が2〜4行`, m && m.descLines >= 2 && m.descLines <= 4, 'lines=' + (m && m.descLines));
    check(`${vp.name} 出発ボタンが画面内`, m && m.depart && m.depart.bottom <= m.vh + 2 && m.depart.h >= 40, JSON.stringify(m && m.depart));
    check(`${vp.name} 出発前チェックが見える`, m && m.readinessVisible, m && m.readinessText);
    check(`${vp.name} パーティ枠が出る`, m && m.partySlots >= 1, 'slots=' + (m && m.partySlots));
    check(`${vp.name} 本文とフッターの空白が小さい`, m && m.gapBodyFooter !== null && m.gapBodyFooter <= 30, 'gap=' + (m && m.gapBodyFooter));
    check(`${vp.name} ジオラマ画像が入っている`, m && /url\(/.test(m.heroBg), m && m.heroBg);
  }

  await runViewport({ name: 'pc1280', width: 1280, height: 720 });

  // 詳細を開いた状態 (PC)
  await ev(() => { const d = document.getElementById('stage-select-extra-details'); if (d) d.setAttribute('open', ''); });
  await sleep(800);
  await shot('pc1280-details-open');
  {
    const m = await measureAll();
    console.log('  [measure details-open] ' + JSON.stringify(m));
    check('詳細を開いても出発ボタンが画面内', m && m.depart && m.depart.bottom <= m.vh + 2, JSON.stringify(m && m.depart));
    check('詳細を開いてもプレビューが残る', m && m.hero && m.hero.h >= 150, JSON.stringify(m && m.hero));
  }
  await ev(() => { const d = document.getElementById('stage-select-extra-details'); if (d) d.removeAttribute('open'); });

  // 別ステージ (ステージ6) の詳細
  await ev(() => { try { const st = STAGES.find((s) => s.no === 6); if (st && typeof selectStage === 'function') selectStage(st, null); } catch (e) {} });
  await sleep(2000);
  await shot('pc1280-stage6');
  {
    const m = await measureAll();
    console.log('  [measure stage6] ' + JSON.stringify(m));
    check('ステージ6の説明が表示される', m && m.descText.includes('みなと'), m && m.descText);
  }

  // イベントタブ
  await ev(() => { const t = document.getElementById('tab-stage-event'); if (t) t.click(); });
  await sleep(2000);
  await shot('pc1280-event');
  {
    const m = await measureAll();
    console.log('  [measure event] ' + JSON.stringify(m));
    check('イベント詳細でも出発ボタンが画面内', m && m.depart && m.depart.bottom <= m.vh + 2, JSON.stringify(m && m.depart));
    check('イベント詳細でもパーティ枠が出る', m && m.partySlots >= 1, 'slots=' + (m && m.partySlots));
  }
  await ev(() => { const t = document.getElementById('tab-stage-main'); if (t) t.click(); });
  await sleep(1500);
  await ev(() => { try { const st = STAGES.find((s) => s.no === 1); if (st && typeof selectStage === 'function') selectStage(st, null); } catch (e) {} });
  await sleep(1200);

  await runViewport({ name: 'pc1920', width: 1920, height: 1080 });
  await runViewport({ name: 'phone844', width: 844, height: 390 });
  await runViewport({ name: 'phone740', width: 740, height: 360 });

  console.log(`\n結果: ${passed} passed, ${failed} failed`);
  console.log('スクリーンショット: ' + OUT);
  process.exitCode = failed > 0 ? 1 : 0;
} catch (e) {
  console.error('[fatal] ' + String(e && e.stack || e).slice(0, 600));
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
