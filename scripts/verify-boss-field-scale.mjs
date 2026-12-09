// フィールドのボス拡大の確認 (2026/12/09 追加)
// 使い方: npm run build のあと node scripts/verify-boss-field-scale.mjs
// ステージ1のボス(バースデーケーキ王)の前に立ってスクリーンショットを撮り、
// ボスの実効身長・マーカー位置・Lv表示の高さを測る。
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'shots');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8987;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
const server = spawn('python3', ['-c', `import http.server,functools; h=functools.partial(http.server.SimpleHTTPRequestHandler, directory='${path.join(root, 'dist')}'); http.server.ThreadingHTTPServer(('127.0.0.1', ${PORT}), h).serve_forever()`], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/`;

let passed = 0, failed = 0;
const logLine = (s) => console.log(s);
function check(name, ok, detail) {
  if (ok) { passed++; console.log('  [PASS] ' + name); }
  else { failed++; console.log('  [FAIL] ' + name + (detail ? ' — ' + detail : '')); }
}

let browser = null;
try {
  for (;;) {
    const ok = await new Promise((resolve) => {
      const req = http.get(BASE, (res) => { res.resume(); resolve(res.statusCode === 200); });
      req.on('error', () => resolve(false));
      req.setTimeout(3000, () => { req.destroy(); resolve(false); });
    });
    if (ok) break;
    await sleep(500);
  }
  browser = await chromium.launch({
    executablePath: CHROME,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
  });
  const ctx = await browser.newContext({ viewport: { width: 800, height: 450 } });
  const page = await ctx.newPage();
  await page.route('**/*.mp3', (route) => route.abort());
  page.on('pageerror', (e) => console.log('[pageerror] ' + String(e).slice(0, 200)));
  const ev = async (fn, arg) => {
    for (let i = 0; i < 12; i++) {
      try { return await page.evaluate(fn, arg); }
      catch (e) { await sleep(1500); }
    }
    return null;
  };
  const evT = (fn, arg, ms = 40000) => Promise.race([page.evaluate(fn, arg).catch(() => null), sleep(ms).then(() => null)]);

  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 });

  // タイトル→新規開始→島まで進める(e2e-chase-probe と同じ手順)
  const bootInPage = (budgetMs) => page.evaluate(async (budget) => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const t0 = Date.now();
    // let 宣言のグローバルは初期化前だと typeof でも TDZ エラーになるため、
    // 個別に try/catch で読む (読み込み途中のポーリング対策)。
    const g = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    const state = () => {
      const tap = document.getElementById('title-tap-start');
      const o = document.getElementById('island-overlay');
      const cut = g('openingCutscenePlaying');
      const dlg = g('dialogueOpen');
      const islandPlayerV = g('islandPlayer');
      const titleOpen = g('titleScreenOpen');
      return {
        confirm: window.confirmDialogOpen === true,
        appearance: document.getElementById('appearance-modal')?.classList.contains('show'),
        notice: document.getElementById('daily-notice-modal')?.classList.contains('show'),
        titleBtn: !!document.getElementById('btn-title-new'),
        tapVisible: !!tap && tap.getClientRects().length > 0 && getComputedStyle(tap).display !== 'none',
        menuOpen: document.getElementById('title-screen')?.classList.contains('title-menu-open') || document.querySelector('.title-menu-open') !== null,
        cut: cut === undefined ? null : cut,
        dlg: dlg === undefined ? false : dlg,
        island: !!islandPlayerV,
        overlay: !!o && o.style.display !== 'none',
        titleClosed: titleOpen === undefined || titleOpen === false,
      };
    };
    let appearanceStarted = false;
    for (;;) {
      const s = state();
      // titleClosed は島到達後も true のまま残ることがあるため条件に入れない
      // (islandPlayer と島オーバーレイの両方が出ていれば島にいる)
      if (!s.cut && s.island && s.overlay && !s.dlg) return 'island';
      if (Date.now() - t0 > budget) return s.cut ? 'cutscene' : JSON.stringify(s);
      if (s.dlg) {
        const b = document.querySelector('.quiz-option-btn');
        if (b) b.click(); else if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
        await sleep(250); continue;
      }
      if (s.appearance && !appearanceStarted) {
        const b = document.getElementById('btn-appearance-start');
        if (b) { b.click(); appearanceStarted = true; }
        await sleep(500); continue;
      }
      if (s.confirm) { document.getElementById('btn-generic-confirm-yes')?.click(); await sleep(500); continue; }
      if (s.notice) { document.getElementById('btn-daily-notice-ok')?.click(); await sleep(500); continue; }
      if (s.tapVisible && !s.menuOpen) { document.getElementById('title-tap-start')?.click(); await sleep(700); continue; }
      if (s.titleBtn && s.menuOpen) { document.getElementById('btn-title-new')?.click(); await sleep(700); continue; }
      if (s.cut) return 'cutscene';
      await sleep(700);
    }
  }, budgetMs).catch((e) => 'eval-error:' + String(e).slice(0, 120));
  {
    const t0 = Date.now();
    for (;;) {
      if (Date.now() - t0 > 1800000) throw new Error('島で動けるようにならない');
      const status = await bootInPage(90000);
      logLine('  [boot] ' + status);
      if (status === 'island') break;
      if (status === 'cutscene') await page.mouse.click(480, 300).catch(() => {});
      await sleep(500);
    }
  }
  await page.evaluate(() => { const b = document.getElementById('btn-login-bonus-close'); if (b) b.click(); }).catch(() => {});

  /* ===== 共通: ステージへ入り、落とし穴に入って遷移先を測る ===== */
  // SW再読込で実行コンテキストが切れることがあるため、evaluate は再試行し、
  // ステージから外れていたら島経由で入り直す。

  {
    const t0 = Date.now();
    for (;;) {
      if (Date.now() - t0 > 600000) throw new Error('島で動けるようにならない');
      const status = await bootInPage(90000);
      console.log('  [boot] ' + status);
      if (status === 'island') break;
      if (status === 'cutscene') await page.mouse.click(640, 360).catch(() => {});
      await sleep(500);
    }
  }
  await ev(() => { const b = document.getElementById('btn-login-bonus-close'); if (b) b.click(); });

  // 入場・測定までページ内の1回の evaluate で完結させる (CDP往復を減らす)。
  // 島到達後にページ再読み込みが起きることがあるため、失敗したら起動からやり直す。
  const measureOnce = () => page.evaluate(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    const drain = async (budgetMs) => {
      const t0 = Date.now();
      while (Date.now() - t0 < budgetMs) {
        const notice = document.getElementById('daily-notice-modal');
        if (notice && notice.classList.contains('show')) { document.getElementById('btn-daily-notice-ok')?.click(); await sleep(250); continue; }
        const lb = document.getElementById('btn-login-bonus-close');
        if (lb && lb.getClientRects().length > 0) { lb.click(); await sleep(250); continue; }
        if (G('confirmDialogOpen') === true) { document.getElementById('btn-generic-confirm-no')?.click(); await sleep(250); continue; }
        if (G('dialogueChoiceOpen') === true) { const b = document.querySelector('.quiz-option-btn'); if (b) { b.click(); await sleep(300); continue; } }
        if (G('dialogueOpen') === true) { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); await sleep(200); continue; }
        return true;
      }
      return false;
    };
    // スクリプト読み込み完了待ち
    {
      const t0 = Date.now();
      while (typeof window.setupStage1Floor2 !== 'function' || typeof window.reloadCurrentStage !== 'function') {
        if (Date.now() - t0 > 600000) return { error: 'stage scripts not loaded' };
        await sleep(1000);
      }
    }
    // 2階へ入る (ボスが出るまで繰り返す)
    let boss = null;
    {
      const t0 = Date.now();
      while (Date.now() - t0 < 600000) {
        const es = G('enemies');
        if (Array.isArray(es)) { boss = es.find((e) => e && e.alive && e.isBoss) || null; }
        if (boss && window.player) break;
        try { if (typeof window.closeIslandOverlay === 'function') window.closeIslandOverlay(); } catch (e) {}
        try { window.reloadCurrentStage(1); } catch (e) { return { error: 'reload: ' + String(e && e.stack || e).slice(0, 400) }; }
        await sleep(2500);
        await drain(60000);
        try { window.setupStage1Floor2(); } catch (e) { return { error: 'setup: ' + String(e && e.stack || e).slice(0, 400) }; }
        await sleep(2500);
        await drain(60000);
        // ボスはゲート先のボスアリーナにいる
        try { const arena = G('setupBossArena'); if (typeof arena === 'function') arena(); } catch (e) { return { error: 'arena: ' + String(e && e.stack || e).slice(0, 400) }; }
        await sleep(2500);
        await drain(60000);
        if (typeof window.closeAllVisibleOverlays === 'function') window.closeAllVisibleOverlays();
      }
    }
    if (!boss) return { error: 'boss not found', stage: G('currentStageNo') };
    const es = G('enemies') || [];
    const THREE = window.THREE;
    const meshOnlyBounds = (obj) => {
      const detached = [];
      obj.traverse((o) => { if (o.isSprite && o.parent) detached.push(o); });
      detached.forEach((o) => o.parent.remove(o));
      const b = new THREE.Box3().setFromObject(obj);
      detached.forEach((o) => obj.add(o));
      return b;
    };
    const bounds = meshOnlyBounds(boss.mesh);
    const height = bounds.max.y - bounds.min.y;
    const span = Math.max(bounds.max.x - bounds.min.x, bounds.max.z - bounds.min.z);
    let markerWorldY = null, markerWorldSize = null;
    boss.mesh.traverse((o) => {
      if (o.isSprite && o.material && o.material.map) {
        const wp = new THREE.Vector3(); o.getWorldPosition(wp); markerWorldY = wp.y;
        const ws = new THREE.Vector3(); o.getWorldScale(ws); markerWorldSize = ws.x;
      }
    });
    const normal = es.find((e) => e && e.alive && !e.isBoss && !e.isGuardBoss);
    let normalHeight = null;
    if (normal) { const nb = meshOnlyBounds(normal.mesh); normalHeight = nb.max.y - nb.min.y; }
    const bp = boss.mesh.position;
    window.player.position.set(bp.x, 0, bp.z + 5.2);
    window.player.rotation.y = Math.PI;
    if (typeof window.followFieldCamera === 'function') window.followFieldCamera(true);
    await sleep(1500);
    return {
      bossName: boss.type && boss.type.name,
      height, span,
      scale: boss.mesh.scale.x,
      baseScale: boss.mesh.userData.baseScale,
      labelHeight: boss.labelHeight,
      markerWorldY, markerWorldSize,
      normalHeight,
      playerHeight: (() => { const pb = meshOnlyBounds(window.player); return pb.max.y - pb.min.y; })(),
    };
  }).catch((e) => ({ error: 'evaluate: ' + String(e).slice(0, 300) }));
  let measure = null;
  for (let attempt = 0; attempt < 6; attempt++) {
    measure = await measureOnce();
    if (measure && !measure.error) break;
    console.log('  [retry] ' + attempt + ' ' + (measure && measure.error));
    // 再読み込み後はタイトルから進め直す
    const t0 = Date.now();
    for (;;) {
      if (Date.now() - t0 > 600000) break;
      const status = await bootInPage(90000);
      console.log('  [reboot] ' + status);
      if (status === 'island') break;
      if (status === 'cutscene') await page.mouse.click(480, 270).catch(() => {});
      await sleep(500);
    }
  }
  check('ステージ1に入った', !!measure && !measure.error, measure && measure.error);
  console.log('  [measure] ' + JSON.stringify(measure));
  check('ボスが見つかった', !!measure && !measure.error, measure && measure.error);
  if (measure && !measure.error) {
    check('ボスの実効身長が2.8以上で主人公の2倍超', measure.height > 2.8 && measure.height > measure.playerHeight * 2, `height=${measure.height} player=${measure.playerHeight}`);
    check('ボスの横幅が上限3.9以内', measure.span <= 3.95, `span=${measure.span}`);
    check('baseScale に倍率が入っている', typeof measure.baseScale === 'number' && Math.abs(measure.baseScale - measure.scale) < 0.01, `baseScale=${measure.baseScale} scale=${measure.scale}`);
    check('Lv表示の高さが頭の上(身長+0.2〜0.9)', measure.labelHeight > measure.height + 0.2 && measure.labelHeight < measure.height + 0.9, `labelHeight=${measure.labelHeight} height=${measure.height}`);
    check('「！」が頭の少し上(身長+0.2〜0.9)', measure.markerWorldY > measure.height + 0.2 && measure.markerWorldY < measure.height + 0.9, `markerWorldY=${measure.markerWorldY} height=${measure.height}`);
    check('「！」の見た目の大きさが約2.3', Math.abs(measure.markerWorldSize - 2.3) < 0.15, `size=${measure.markerWorldSize}`);
    check('通常の敵はボスより小さい', measure.normalHeight === null || measure.normalHeight < measure.height * 0.6, `normal=${measure.normalHeight}`);
  }
  let shotOk = false;
  for (let s = 0; s < 6 && !shotOk; s++) {
    // 島・タイトルのオーバーレイを確実に閉じ、描画が進んでからCDPで直接撮る
    await ev(async () => {
      try { if (typeof window.closeIslandOverlay === 'function') window.closeIslandOverlay(); } catch (e) {}
      try { if (typeof window.closeAllVisibleOverlays === 'function') window.closeAllVisibleOverlays(); } catch (e) {}
      const ts = document.getElementById('title-screen'); if (ts) ts.style.display = 'none';
      const io = document.getElementById('island-overlay'); if (io) io.style.display = 'none';
      if (typeof window.followFieldCamera === 'function') window.followFieldCamera(true);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      await new Promise((r) => setTimeout(r, 4000));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    });
    {
      const cdp = await ctx.newCDPSession(page);
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
      fs.writeFileSync(path.join(OUT, 'boss-field-scale-stage1.png'), Buffer.from(data, 'base64'));
      await cdp.detach().catch(() => {});
    }
    const still = await ev(() => {
      const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
      const es = G('enemies');
      return Array.isArray(es) && es.some((e) => e && e.alive && e.isBoss) && G('currentStageNo') === 1;
    });
    shotOk = still === true;
    console.log('  [shot] attempt ' + s + ' stillInArena=' + still);
    if (!shotOk) {
      const t0 = Date.now();
      for (;;) {
        if (Date.now() - t0 > 600000) break;
        const status = await bootInPage(90000);
        if (status === 'island') break;
        if (status === 'cutscene') await page.mouse.click(480, 270).catch(() => {});
        await sleep(500);
      }
      measure = await measureOnce();
      console.log('  [remeasure] ' + JSON.stringify(measure));
    }
  }
  check('スクリーンショットがボスアリーナで撮れた', shotOk);
  console.log('  [shot] shots/boss-field-scale-stage1.png');
} catch (e) {
  failed++;
  console.log('[FAIL] 例外: ' + String(e).slice(0, 300));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
console.log(`\nPassed: ${passed}, Failed: ${failed}`);
process.exit(failed ? 1 : 0);
