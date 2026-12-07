/**
 * e2e-loading-screen-lean.mjs — ロード画面の軽量実測 (2026/12/07)
 * フルE2E(e2e-loading-screen.mjs)の起動→島→ステージ入場フローは高負荷環境で
 * 長引くため、表示時間の実測とスクリーンショットだけを切り出した版。
 *  - 起動スプラッシュ: 豆知識カードの有無と、タイトル到達までの実測時間
 *  - 遷移ロード(battle/stairs/start/cooking/stage): 最低表示2600msの実測
 *  - 行き先表示と状況別の豆知識(未発見は「？？？」)
 * 実行: npm run build のあと node scripts/e2e-loading-screen-lean.mjs
 */
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'e2e-report', 'loading-screen');
await mkdir(outDir, { recursive: true });

const PORT = 8963;
const server = spawn('python3', ['-m', 'http.server', String(PORT)], { cwd: path.join(root, 'dist'), stdio: 'ignore' });
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-linux64/chrome-headless-shell`;

let failed = 0;
function check(label, ok, detail = '') {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? ` — ${detail}` : ''}`); failed++; }
}

async function shot(page, file) {
  try {
    const cdp = await page.context().newCDPSession(page);
    const shotResult = await Promise.race([
      cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: false }),
      new Promise((r) => setTimeout(() => r(null), 120000)),
    ]);
    if (!shotResult) { console.log(`  [screenshot NG] ${file}: capture timeout`); return; }
    await writeFile(path.join(outDir, file), Buffer.from(shotResult.data, 'base64'));
    console.log(`  [screenshot] ${file}`);
    await Promise.race([cdp.detach().catch(() => {}), new Promise((r) => setTimeout(r, 10000))]);
  } catch (e) {
    console.log(`  [screenshot NG] ${file}: ${String(e.message || e).slice(0, 120)}`);
  }
}

async function ev(page, fn, arg, timeoutMs = 60000) {
  return Promise.race([
    page.evaluate(fn, arg).catch((e) => { console.log(`  [eval-error] ${String(e.message || e).slice(0, 160)}`); return null; }),
    new Promise((r) => setTimeout(() => r(null), timeoutMs)),
  ]);
}

async function measureLoading(page, scene, opts) {
  // ページ遷移直後などはスクリプトが揃うまで待ってから測る
  for (let i = 0; i < 60; i++) {
    const ok = await ev(page, () => typeof window.showTransitionLoading === 'function'
      && (typeof window.isGameFullyLoaded !== 'function' || window.isGameFullyLoaded()), undefined, 30000);
    if (ok) break;
    await page.waitForTimeout(2000);
  }
  const result = await Promise.race([
    page.evaluate(async ({ scene, opts }) => {
      const screen = document.getElementById('scene-transition-screen');
      const t0 = performance.now();
      window.showTransitionLoading(scene, opts);
      window.hideTransitionLoading();
      const visibleAtStart = window.isTransitionLoadingVisible();
      const title = document.getElementById('scene-transition-title')?.textContent ?? '';
      const destination = document.getElementById('scene-transition-destination')?.textContent ?? '';
      const tipTitle = document.getElementById('scene-transition-tip-title')?.textContent ?? '';
      const tipBody = document.getElementById('scene-transition-caption')?.textContent ?? '';
      // is-active は rAF で付くため、先に付くのを待ってから消えるのを待つ
      // (待たないと rAF 前に「消えた」と誤判定して実測が極端に短くなる)
      await new Promise((resolve) => {
        const tA = performance.now();
        const tick = () => {
          if (screen.classList.contains('is-active') || performance.now() - tA > 5000) resolve();
          else setTimeout(tick, 30);
        };
        tick();
      });
      await new Promise((resolve) => {
        const tick = () => {
          if (!screen.classList.contains('is-active')) resolve();
          else setTimeout(tick, 50);
        };
        tick();
      });
      const totalMs = performance.now() - t0;
      const barWidth = document.getElementById('scene-transition-bar')?.style.width ?? '';
      return { visibleAtStart, title, destination, tipTitle, tipBody, totalMs, barWidth };
    }, { scene, opts }).catch((e) => { console.log(`  [eval-error] measureLoading ${scene}: ${String(e.message || e).slice(0, 160)}`); return null; }),
    new Promise((r) => setTimeout(() => r(null), 120000)),
  ]);
  if (result && result.totalMs > 0) return result;
  // 遷移などで測れなかった場合は一度だけ測り直す
  console.log(`  [retry] measureLoading ${scene}`);
  await page.waitForTimeout(3000);
  for (let i = 0; i < 60; i++) {
    const ok = await ev(page, () => typeof window.showTransitionLoading === 'function'
      && (typeof window.isGameFullyLoaded !== 'function' || window.isGameFullyLoaded()), undefined, 30000);
    if (ok) break;
    await page.waitForTimeout(2000);
  }
  const retry = await Promise.race([
    page.evaluate(async ({ scene, opts }) => {
      const screen = document.getElementById('scene-transition-screen');
      const t0 = performance.now();
      window.showTransitionLoading(scene, opts);
      window.hideTransitionLoading();
      const visibleAtStart = window.isTransitionLoadingVisible();
      const title = document.getElementById('scene-transition-title')?.textContent ?? '';
      const destination = document.getElementById('scene-transition-destination')?.textContent ?? '';
      const tipTitle = document.getElementById('scene-transition-tip-title')?.textContent ?? '';
      const tipBody = document.getElementById('scene-transition-caption')?.textContent ?? '';
      await new Promise((resolve) => {
        const tA = performance.now();
        const tick = () => {
          if (screen.classList.contains('is-active') || performance.now() - tA > 5000) resolve();
          else setTimeout(tick, 30);
        };
        tick();
      });
      await new Promise((resolve) => {
        const tick = () => {
          if (!screen.classList.contains('is-active')) resolve();
          else setTimeout(tick, 50);
        };
        tick();
      });
      const totalMs = performance.now() - t0;
      const barWidth = document.getElementById('scene-transition-bar')?.style.width ?? '';
      return { visibleAtStart, title, destination, tipTitle, tipBody, totalMs, barWidth };
    }, { scene, opts }).catch(() => null),
    new Promise((r) => setTimeout(() => r(null), 120000)),
  ]);
  return retry || result || { visibleAtStart: false, title: '', destination: '', tipTitle: '', tipBody: '', totalMs: 0, barWidth: '' };
}

async function runViewport(browser, name, viewport, isMobile, full) {
  console.log(`\n== ${name} (${viewport.width}×${viewport.height}) ==`);
  // Service Worker の更新でページが再読み込みされると実測が壊れるため止める
  const context = await browser.newContext({ viewport, isMobile, hasTouch: isMobile, serviceWorkers: 'block' });
  const page = await context.newPage();
  page.on('pageerror', (err) => console.error('  [pageerror]', err.message));
  await page.route('**/*.mp3', (route) => route.abort());
  await page.route('**/*.{png,jpg,jpeg,webp}', (route) => route.abort());
  await page.route('https://fonts.googleapis.com/**', (route) => route.abort());
  await page.route('https://fonts.gstatic.com/**', (route) => route.abort());
  await page.addInitScript(() => {
    try {
      localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({
        renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 60,
        showFps: false, shake: 'off', flash: 'off', hitStop: 'off', cinema: 'off',
        textSpeed: 'fast', textSize: 'normal', cameraDistance: 'normal',
      }));
    } catch (e) { /* noop */ }
  });

  const bootStart = Date.now();
  await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'commit', timeout: 180000 });
  await shot(page, `${name}-01-boot.png`);
  let bootTipSeen = { hasTip: false, title: '', body: '' };
  let ready = false;
  const t0 = Date.now();
  while (Date.now() - t0 < 900000) {
    const st = await ev(page, () => {
      const el = document.getElementById('title-tap-start');
      const visible = !!el && el.offsetParent !== null && getComputedStyle(el).visibility !== 'hidden' && getComputedStyle(el).display !== 'none';
      const card = document.getElementById('boot-loading-tip-card');
      return {
        visible,
        // タイトル表示はコア完了時点。modal-manager等の後読みが終わるまで待つ
        fullyLoaded: typeof window.isGameFullyLoaded === 'function' ? window.isGameFullyLoaded() : false,
        showTL: typeof window.showTransitionLoading,
        tip: {
          hasTip: !!card?.classList.contains('has-tip'),
          title: document.getElementById('boot-loading-tip-title')?.textContent ?? '',
          body: document.getElementById('boot-loading-tip-body')?.textContent ?? '',
        },
      };
    }, undefined, 60000);
    if (st && st.tip && st.tip.hasTip) bootTipSeen = st.tip;
    if (st && st.visible && st.fullyLoaded && st.showTL === 'function') { ready = true; break; }
    await page.waitForTimeout(2000);
  }
  if (!ready) throw new Error('タイトル画面に到達しない');
  const bootMs = Date.now() - bootStart;
  check('起動画面に豆知識カードが出る', bootTipSeen.hasTip && bootTipSeen.title.length > 0, JSON.stringify(bootTipSeen));
  check('起動画面は約2.6秒以上表示される(スキップなし)', bootMs >= 2500, `${bootMs}ms`);
  console.log(`  [実測] 起動スプラッシュ表示時間(読み込み込み): ${bootMs}ms / 豆知識「${bootTipSeen.title}」`);

  if (!full) { await context.close(); return; }

  // 遷移ロードの実測(処理がすぐ終わった想定で hide を即呼ぶ)
  const battle = await measureLoading(page, 'battle', { stageId: 1 });
  check('battle ロードは最低表示(2600ms)ぶん表示される', battle.totalMs >= 2500, `${Math.round(battle.totalMs)}ms`);
  check('battle ロードに豆知識が出る', battle.tipTitle.length > 0, battle.tipTitle);
  console.log(`  [実測] battle: ${Math.round(battle.totalMs)}ms / 行き先「${battle.destination}」/ 豆知識「${battle.tipTitle}」/ バー ${battle.barWidth}`);

  // battle の見た目を撮る(表示中に撮影)
  await ev(page, () => { window.showTransitionLoading('battle', { stageId: 1 }); });
  await page.waitForTimeout(900);
  await shot(page, `${name}-02-battle.png`);
  await ev(page, () => { window.hideTransitionLoading(); });
  await page.waitForTimeout(3000);

  const stage = await measureLoading(page, 'stage', { stageId: 11 });
  check('stage ロードは最低表示(2600ms)ぶん表示される', stage.totalMs >= 2500, `${Math.round(stage.totalMs)}ms`);
  console.log(`  [実測] stage(未発見想定): ${Math.round(stage.totalMs)}ms / 行き先「${stage.destination}」/ 豆知識「${stage.tipTitle}」`);

  await ev(page, () => { window.showTransitionLoading('stage', { stageId: 11 }); });
  await page.waitForTimeout(900);
  await shot(page, `${name}-03-stage.png`);
  await ev(page, () => { window.hideTransitionLoading(); });
  await page.waitForTimeout(3000);

  for (const scene of ['stairs', 'start', 'cooking']) {
    const r = await measureLoading(page, scene, undefined);
    check(`${scene} ロードは最低表示(2600ms)ぶん表示される`, r.totalMs >= 2500, `${Math.round(r.totalMs)}ms`);
    console.log(`  [実測] ${scene}: ${Math.round(r.totalMs)}ms / 豆知識「${r.tipTitle}」`);
  }

  await context.close();
}

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
try {
  await runViewport(browser, 'pc', { width: 1280, height: 720 }, false, true);
  await runViewport(browser, 'phone', { width: 844, height: 390 }, true, false);
} catch (e) {
  console.error(`[error] ${String(e.message || e).slice(0, 200)}`);
  failed++;
} finally {
  await browser.close().catch(() => {});
  server.kill();
}
console.log(failed === 0 ? '\nlean e2e: all passed' : `\nlean e2e: ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
