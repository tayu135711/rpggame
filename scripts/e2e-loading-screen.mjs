/**
 * e2e-loading-screen.mjs — ロード画面の見直し検証 (2026/12/07)
 * 確認すること:
 *  - 起動画面(スプラッシュ)に豆知識カードと景色が出て、表示時間が約2.6秒ある
 *  - 実際のステージ入場(ステージ選択→出発する→ロード画面)で行き先と最低表示を実測する
 *  - 遷移ロード(battle/stairs/start/cooking)が最低表示時間ぶん表示される
 *  - 行き先表示と状況別の豆知識が出る(未発見は「？？？」)
 *  - 進捗バーが非表示開始時に 100% になる
 *  - 最低表示中のタップで二重遷移しない(表示状態が保たれる)
 *  - PC横画面とスマホ横持ち(844×390)でスクリーンショットを撮る
 * 実行: npm run build のあと node scripts/e2e-loading-screen.mjs
 */
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'e2e-report', 'loading-screen');
await mkdir(outDir, { recursive: true });

const PORT = 8961;
const server = spawn('python3', ['-m', 'http.server', String(PORT)], { cwd: path.join(root, 'dist'), stdio: 'ignore' });
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-linux64/chrome-headless-shell`;

let failed = 0;
function check(label, ok, detail = '') {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? ` — ${detail}` : ''}`); failed++; }
}

// スクリーンショットはCDP経由で撮る。page.screenshot はフォント読み込み完了を
// 待つため、混雑環境では240秒でも終わらないことがあった(2026/12/07 実測)。
// フォントは最大10秒だけ待ってから撮る(間に合わなければ代替フォントで写る)。
async function shot(page, file) {
  try {
    const cdp = await page.context().newCDPSession(page);
    const shotResult = await Promise.race([
      cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: false }),
      new Promise((r) => setTimeout(() => r(null), 180000)),
    ]);
    if (!shotResult) { console.log(`  [screenshot NG] ${file}: capture timeout`); return; }
    const { data } = shotResult;
    const { writeFile } = await import('node:fs/promises');
    await writeFile(path.join(outDir, file), Buffer.from(data, 'base64'));
    console.log(`  [screenshot] ${file}`);
    await Promise.race([cdp.detach().catch(() => {}), new Promise((r) => setTimeout(r, 10000))]);
  } catch (e) {
    console.log(`  [screenshot NG] ${file}: ${String(e.message || e).slice(0, 120)}`);
  }
}

// evaluate がページの忙しさで返らない環境でも固まらないよう、制限時間つきで呼ぶ
async function ev(page, fn, arg, timeoutMs = 90000) {
  return Promise.race([
    page.evaluate(fn, arg).catch((e) => { console.log(`  [eval-error] ${String(e.message || e).slice(0, 160)}`); return null; }),
    new Promise((r) => setTimeout(() => r(null), timeoutMs)),
  ]);
}

async function measureLoading(page, scene, opts, expectedMinMs) {
  const result = await Promise.race([
    page.evaluate(async ({ scene, opts, expectedMinMs }) => {
    const screen = document.getElementById('scene-transition-screen');
    const t0 = performance.now();
    window.showTransitionLoading(scene, opts);
    // 処理がすぐ終わった想定で hide を呼ぶ(最低表示が効くはず)
    window.hideTransitionLoading();
    const visibleAtStart = window.isTransitionLoadingVisible();
    const title = document.getElementById('scene-transition-title')?.textContent ?? '';
    const destination = document.getElementById('scene-transition-destination')?.textContent ?? '';
    const tipTitle = document.getElementById('scene-transition-tip-title')?.textContent ?? '';
    const tipBody = document.getElementById('scene-transition-caption')?.textContent ?? '';
    await new Promise((resolve) => {
      const tick = () => {
        if (!screen.classList.contains('is-active')) resolve();
        else setTimeout(tick, 50);
      };
      tick();
    });
    const totalMs = performance.now() - t0;
    const barWidth = document.getElementById('scene-transition-bar')?.style.width ?? '';
    return { visibleAtStart, title, destination, tipTitle, tipBody, totalMs, barWidth, expectedMinMs };
    }, { scene, opts, expectedMinMs }).catch((e) => { console.log(`  [eval-error] measureLoading ${scene}: ${String(e.message || e).slice(0, 160)}`); return null; }),
    new Promise((r) => setTimeout(() => r(null), 240000)),
  ]);
  return result || { visibleAtStart: false, title: '', destination: '', tipTitle: '', tipBody: '', totalMs: 0, barWidth: '', expectedMinMs };
}

async function runViewport(browser, name, viewport, isMobile) {
  console.log(`\n== ${name} (${viewport.width}×${viewport.height}) ==`);
  const context = await browser.newContext({ viewport, isMobile, hasTouch: isMobile });
  const page = await context.newPage();
  page.on('pageerror', (err) => console.error('  [pageerror]', err.message));
  // ロード画面の検証に音声・画像ファイルは要らない。読み込みを切って起動を速くする
  await page.route('**/*.mp3', (route) => route.abort());
  await page.route('**/*.{png,jpg,jpeg,webp}', (route) => route.abort());
  // WebフォントのCSSはスクリプト実行を止めるため、検証では読み込みを切る(代替フォントで写る)
  await page.route('https://fonts.googleapis.com/**', (route) => route.abort());
  await page.route('https://fonts.gstatic.com/**', (route) => route.abort());
  // 画質は軽量プリセットを先行投入する(タイトル3Dの描画負荷を下げ、起動を速くする)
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
  // 同期スクリプト95本の実行が終わるまで domcontentloaded は来ないため、commit で先に進む
  await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'commit', timeout: 180000 });
  await shot(page, `${name}-01-boot.png`);
  // タイトル到達は evaluate ポーリングで待つ。途中で起動画面の豆知識カードも記録する
  let bootTipSeen = { hasTip: false, title: '', body: '' };
  {
    const t0 = Date.now();
    let ready = false;
    while (Date.now() - t0 < 3600000) {
      const st = await ev(page, () => {
        const el = document.getElementById('title-tap-start');
        const visible = !!el && el.offsetParent !== null && getComputedStyle(el).visibility !== 'hidden' && getComputedStyle(el).display !== 'none';
        const prog = typeof window.getGameScriptLoadProgress === 'function' ? window.getGameScriptLoadProgress() : null;
        const card = document.getElementById('boot-loading-tip-card');
        return {
          visible,
          percent: prog ? prog.percent : null,
          loaded: typeof window.isGameFullyLoaded === 'function' ? window.isGameFullyLoaded() : null,
          tip: {
            hasTip: !!card?.classList.contains('has-tip'),
            title: document.getElementById('boot-loading-tip-title')?.textContent ?? '',
            body: document.getElementById('boot-loading-tip-body')?.textContent ?? '',
          },
        };
      }, undefined, 180000);
      console.log(`  [起動待ち] ${JSON.stringify(st)} (${Math.round((Date.now() - t0) / 1000)}s)`);
      if (st && st.tip && st.tip.hasTip) bootTipSeen = st.tip;
      if (st && st.visible) { ready = true; break; }
      await page.waitForTimeout(3000);
    }
    if (!ready) throw new Error('タイトル画面に到達しない');
  }
  check('起動画面に豆知識カードが出る', bootTipSeen.hasTip && bootTipSeen.title.length > 0, JSON.stringify(bootTipSeen));

  const bootMs = Date.now() - bootStart;
  check('起動画面は約2.6秒以上表示される(スキップなし)', bootMs >= 2500, `${bootMs}ms`);
  console.log(`  [実測] 起動スプラッシュ表示時間: ${bootMs}ms`);

  // タイトルから島へ。見た目選択〜漂着演出は検証対象外のため、島を開くところまで
  // 直接セットアップする(ステージ入場そのものは実UIを通す)。
  // タップでスタート: Playwrightのclickは要素が入れ替わると再試行で固まるため、DOM経由で押す
  await ev(page, () => { document.getElementById('title-tap-start')?.click(); }, undefined, 60000);
  {
    const t0 = Date.now();
    let menuReady = false;
    while (Date.now() - t0 < 600000) {
      const st = await ev(page, () => {
        const el = document.getElementById('btn-title-new');
        return { visible: !!el && el.offsetParent !== null };
      }, undefined, 60000);
      if (st && st.visible) { menuReady = true; break; }
      await page.waitForTimeout(2000);
    }
    if (!menuReady) throw new Error('タイトルメニューが出ない');
  }
  await ev(page, () => {
    storyFlags.seenTakeoIslandTutorial = true;
    storyFlags.metTakeo = true;
    storyFlags.drawnFirstAlly = true;
    storyFlags.departureCutsceneSeen = true; // 出発演出をスキップ可能にする
    if (typeof party !== 'undefined' && party.length === 0 && typeof deserializeMonster === 'function') {
      const t = ENEMY_TYPES.find((x) => x && x.name);
      const m = deserializeMonster({ typeName: t.name, hp: 60, maxHp: 60, atk: 12, level: 5, exp: 0, rarity: 3, mp: 30, maxMp: 30, evolved: false, freshnessElapsedMs: 0, equips: { '頭': null, '服': null, '足': null } }, () => null);
      if (m) party.push(m);
    }
    saveGame(false);
    if (typeof closeTitleScreen === 'function') closeTitleScreen();
    if (typeof openIslandOverlay === 'function') openIslandOverlay();
    try { islandTutorialWaypoints = null; } catch (e) { /* noop */ }
    try { islandTutorialAwaitingDialogue = false; } catch (e) { /* noop */ }
  });
  await page.waitForTimeout(1200);
  await ev(page, () => {
    document.getElementById('btn-login-bonus-close')?.click();
    document.querySelector('#daily-notice-box .modal-close-x')?.click();
  });
  await page.waitForTimeout(600);

  /* ===== 実際のステージ入場: ステージ選択 → 出発する → ロード画面 ===== */
  await ev(page, () => { openStageSelectScreen(); });
  await page.waitForTimeout(1000);
  await ev(page, () => {
    const item = [...document.querySelectorAll('#stage-select-screen .stage-list-item')]
      .find((el) => (el.querySelector('.stage-item-text')?.textContent || '').trim().startsWith('1.'));
    item?.click();
  });
  await page.waitForTimeout(800);
  // ロード画面の表示開始・終了をページ側で精密に記録する
  await ev(page, () => {
    const screen = document.getElementById('scene-transition-screen');
    window.__loadingProbe = { start: 0, end: 0, title: '', tipTitle: '', tipBody: '' };
    const iv = setInterval(() => {
      const p = window.__loadingProbe;
      if (!p.start && screen.classList.contains('is-active')) {
        p.start = performance.now();
        p.title = document.getElementById('scene-transition-title')?.textContent ?? '';
        p.tipTitle = document.getElementById('scene-transition-tip-title')?.textContent ?? '';
        p.tipBody = document.getElementById('scene-transition-caption')?.textContent ?? '';
      } else if (p.start && !p.end && !screen.classList.contains('is-active')) {
        p.end = performance.now();
        clearInterval(iv);
      }
    }, 10);
  });
  await ev(page, () => document.getElementById('btn-depart')?.click());
  await page.waitForTimeout(700);
  // 出発演出は見たことになっているのでタップでスキップし、ロード画面へ進める
  await page.mouse.click(viewport.width / 2, viewport.height / 2).catch(() => {});
  let probe = null;
  for (let i = 0; i < 120; i++) {
    probe = await ev(page, () => window.__loadingProbe, undefined, 60000);
    if (probe && probe.start) break;
    await page.waitForTimeout(250);
  }
  check('ステージ入場でロード画面が出る', !!(probe && probe.start), JSON.stringify(probe));
  if (probe && probe.start) {
    await page.waitForTimeout(600);
    await shot(page, `${name}-02-stage-entry-loading.png`);
    for (let i = 0; i < 120; i++) {
      probe = await ev(page, () => window.__loadingProbe, undefined, 60000);
      if (probe && probe.end) break;
      await page.waitForTimeout(250);
    }
    const entryMs = probe && probe.end ? probe.end - probe.start : 0;
    check('ステージ入場ロードは最低表示(2600ms)ぶん表示される', entryMs >= 2500, `${Math.round(entryMs)}ms`);
    check('ステージ入場ロードの行き先はステージ名', (probe?.title || '').includes('ケーキのしま'), probe?.title);
    check('ステージ入場ロードに豆知識が出る', !!(probe?.tipBody || probe?.tipTitle), `${probe?.tipTitle}/${probe?.tipBody}`);
    console.log(`  [実測] ステージ入場ロード表示時間: ${Math.round(entryMs)}ms / 行き先「${probe?.title}」/ 豆知識「${probe?.tipTitle}」`);
  }
  await page.waitForTimeout(800);
  const inStage = await ev(page, () => typeof currentStageNo === 'number' && currentStageNo === 1 && !!player, undefined, 60000);
  check('ロード画面のあとステージ1に入っている', inStage);
  await shot(page, `${name}-03-stage1.png`);

  // battle: 行き先=ステージ名、豆知識=種族/栄養、最低2600ms
  const battle = await measureLoading(page, 'battle',
    { destination: 'ケーキのしま', tipContext: { kind: 'battle', species: ['チョコドロップ'] } }, 2600);
  await shot(page, `${name}-04-after-battle-loading.png`);
  check('battle ロードは最低表示(2600ms)ぶん表示される', battle.totalMs >= 2500, `${Math.round(battle.totalMs)}ms`);
  check('battle ロードに行き先が出る', battle.destination.includes('ケーキのしま'), battle.destination);
  check('battle ロードの豆知識は種族のもの', battle.tipBody.includes('チョコ') || battle.tipTitle.includes('チョコ'), `${battle.tipTitle}/${battle.tipBody}`);
  check('battle ロードのバーは最後に 100%', battle.barWidth === '100%', battle.barWidth);
  console.log(`  [実測] battle ロード表示時間: ${Math.round(battle.totalMs)}ms`);

  // 表示中のスクリーンショット(最低表示の途中で撮る)
  await ev(page, () => {
    window.showTransitionLoading('battle', { destination: 'ケーキのしま', tipContext: { kind: 'battle', species: ['チョコドロップ'] } });
  });
  await page.waitForTimeout(900);
  await shot(page, `${name}-05-battle-loading.png`);
  const midState = await ev(page, () => ({
    visible: window.isTransitionLoadingVisible(),
    overlay: window.isAnyOverlayVisible(),
    bar: document.getElementById('scene-transition-bar')?.style.width ?? '',
  }));
  check('ロード表示中はオーバーレイ扱いでフィールドが止まる', !!(midState && midState.visible && midState.overlay), JSON.stringify(midState));
  // 最低表示中のタップで二重遷移しない
  await page.mouse.click(viewport.width / 2, viewport.height / 2).catch(() => {});
  await page.waitForTimeout(300);
  const afterTap = await ev(page, () => window.isTransitionLoadingVisible(), undefined, 60000);
  check('最低表示中のタップで消えない・二重遷移しない', afterTap === true);
  await ev(page, () => window.hideTransitionLoading(), undefined, 60000);
  await page.waitForTimeout(2200);

  // stage: 未発見の行き先は「？？？」、海の豆知識
  const stage = await measureLoading(page, 'stage',
    { title: '？？？へ移動中…', tipContext: { kind: 'sea', species: [] } }, 2600);
  check('stage ロードは最低表示(2600ms)ぶん表示される', stage.totalMs >= 2500, `${Math.round(stage.totalMs)}ms`);
  check('未発見の行き先は「？？？」で島名を明かさない', stage.title === '？？？へ移動中…', stage.title);
  check('海の文脈では魚・魚介の豆知識が出る',
    /魚|ビブリオ|菌/.test(stage.tipTitle + stage.tipBody), `${stage.tipTitle}/${stage.tipBody}`);

  console.log(`  [実測] stage(海) ロード表示時間: ${Math.round(stage.totalMs)}ms`);

  // stairs / start の最低表示
  const stairs = await measureLoading(page, 'stairs',
    { destination: 'ケーキのしま', tipContext: { kind: 'stairs', species: ['チョコドロップ'] } }, 2600);
  check('stairs ロードは最低表示(2600ms)ぶん表示される', stairs.totalMs >= 2500, `${Math.round(stairs.totalMs)}ms`);
  console.log(`  [実測] stairs ロード表示時間: ${Math.round(stairs.totalMs)}ms`);
  const start = await measureLoading(page, 'start', undefined, 2600);
  check('start ロードは最低表示(2600ms)ぶん表示される', start.totalMs >= 2500, `${Math.round(start.totalMs)}ms`);
  console.log(`  [実測] start ロード表示時間: ${Math.round(start.totalMs)}ms`);

  // cooking の文脈
  const cooking = await measureLoading(page, 'cooking', { tipContext: { kind: 'cooking' } }, 2600);
  check('cooking ロードは最低表示(2600ms)ぶん表示される', cooking.totalMs >= 2500, `${Math.round(cooking.totalMs)}ms`);
  check('料理の文脈では保存・冷蔵庫・期限の豆知識が出る',
    /冷蔵|冷凍|期限|塩|酢|乾燥|ドアポケット|野菜室/.test(cooking.tipTitle + cooking.tipBody),
    `${cooking.tipTitle}/${cooking.tipBody}`);

  await context.close();
}

async function launchBrowser() {
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      return await chromium.launch({
        executablePath: CHROME,
        timeout: 600000,
        args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'],
      });
    } catch (e) {
      console.log(`  [launch retry ${attempt}] ${String(e.message || e).slice(0, 120)}`);
      if (attempt === 4) throw e;
      await new Promise((r) => setTimeout(r, 20000));
    }
  }
}
const browser = await launchBrowser();
try {
  const only = process.env.E2E_ONLY || '';
  if (!only || only === 'pc') await runViewport(browser, 'pc', { width: 1280, height: 720 }, false);
  if (!only || only === 'phone') await runViewport(browser, 'phone', { width: 844, height: 390 }, true);
} finally {
  await browser.close();
  server.kill();
}
console.log(failed === 0 ? '\nロード画面E2E: all passed' : `\nロード画面E2E: ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
