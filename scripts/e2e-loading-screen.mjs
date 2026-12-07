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
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`;

let failed = 0;
function check(label, ok, detail = '') {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? ` — ${detail}` : ''}`); failed++; }
}

async function measureLoading(page, scene, opts, expectedMinMs) {
  return page.evaluate(async ({ scene, opts, expectedMinMs }) => {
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
  }, { scene, opts, expectedMinMs });
}

async function runViewport(browser, name, viewport, isMobile) {
  console.log(`\n== ${name} (${viewport.width}×${viewport.height}) ==`);
  const context = await browser.newContext({ viewport, isMobile, hasTouch: isMobile });
  const page = await context.newPage();
  page.on('pageerror', (err) => console.error('  [pageerror]', err.message));

  const bootStart = Date.now();
  await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(outDir, `${name}-01-boot.png`) });
  const bootTip = await page.evaluate(() => {
    const card = document.getElementById('boot-loading-tip-card');
    return {
      hasTip: !!card?.classList.contains('has-tip'),
      title: document.getElementById('boot-loading-tip-title')?.textContent ?? '',
      body: document.getElementById('boot-loading-tip-body')?.textContent ?? '',
    };
  });
  check('起動画面に豆知識カードが出る', bootTip.hasTip && bootTip.title.length > 0, JSON.stringify(bootTip));

  await page.waitForSelector('#title-tap-start', { state: 'visible', timeout: 120000 });
  const bootMs = Date.now() - bootStart;
  check('起動画面は約2.6秒以上表示される(スキップなし)', bootMs >= 2500, `${bootMs}ms`);
  console.log(`  [実測] 起動スプラッシュ表示時間: ${bootMs}ms`);

  // タイトルから島へ。見た目選択〜漂着演出は検証対象外のため、島を開くところまで
  // 直接セットアップする(ステージ入場そのものは実UIを通す)。
  await page.tap('#title-tap-start').catch(() => page.click('#title-tap-start'));
  await page.waitForSelector('#btn-title-new', { state: 'visible', timeout: 60000 });
  await page.evaluate(() => {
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
  await page.evaluate(() => {
    document.getElementById('btn-login-bonus-close')?.click();
    document.querySelector('#daily-notice-box .modal-close-x')?.click();
  });
  await page.waitForTimeout(600);

  /* ===== 実際のステージ入場: ステージ選択 → 出発する → ロード画面 ===== */
  await page.evaluate(() => { openStageSelectScreen(); });
  await page.waitForTimeout(1000);
  await page.evaluate(() => {
    const item = [...document.querySelectorAll('#stage-select-screen .stage-list-item')]
      .find((el) => (el.querySelector('.stage-item-text')?.textContent || '').trim().startsWith('1.'));
    item?.click();
  });
  await page.waitForTimeout(800);
  // ロード画面の表示開始・終了をページ側で精密に記録する
  await page.evaluate(() => {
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
  await page.evaluate(() => document.getElementById('btn-depart')?.click());
  await page.waitForTimeout(700);
  // 出発演出は見たことになっているのでタップでスキップし、ロード画面へ進める
  await page.mouse.click(viewport.width / 2, viewport.height / 2).catch(() => {});
  let probe = null;
  for (let i = 0; i < 120; i++) {
    probe = await page.evaluate(() => window.__loadingProbe).catch(() => null);
    if (probe && probe.start) break;
    await page.waitForTimeout(250);
  }
  check('ステージ入場でロード画面が出る', !!(probe && probe.start), JSON.stringify(probe));
  if (probe && probe.start) {
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(outDir, `${name}-02-stage-entry-loading.png`) });
    for (let i = 0; i < 120; i++) {
      probe = await page.evaluate(() => window.__loadingProbe).catch(() => null);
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
  const inStage = await page.evaluate(() => typeof currentStageNo === 'number' && currentStageNo === 1 && !!player).catch(() => false);
  check('ロード画面のあとステージ1に入っている', inStage);
  await page.screenshot({ path: path.join(outDir, `${name}-03-stage1.png`) });

  // battle: 行き先=ステージ名、豆知識=種族/栄養、最低2600ms
  const battle = await measureLoading(page, 'battle',
    { destination: 'ケーキのしま', tipContext: { kind: 'battle', species: ['チョコドロップ'] } }, 2600);
  await page.screenshot({ path: path.join(outDir, `${name}-04-after-battle-loading.png`) });
  check('battle ロードは最低表示(2600ms)ぶん表示される', battle.totalMs >= 2500, `${Math.round(battle.totalMs)}ms`);
  check('battle ロードに行き先が出る', battle.destination.includes('ケーキのしま'), battle.destination);
  check('battle ロードの豆知識は種族のもの', battle.tipBody.includes('チョコ') || battle.tipTitle.includes('チョコ'), `${battle.tipTitle}/${battle.tipBody}`);
  check('battle ロードのバーは最後に 100%', battle.barWidth === '100%', battle.barWidth);
  console.log(`  [実測] battle ロード表示時間: ${Math.round(battle.totalMs)}ms`);

  // 表示中のスクリーンショット(最低表示の途中で撮る)
  await page.evaluate(() => {
    window.showTransitionLoading('battle', { destination: 'ケーキのしま', tipContext: { kind: 'battle', species: ['チョコドロップ'] } });
  });
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(outDir, `${name}-05-battle-loading.png`) });
  const midState = await page.evaluate(() => ({
    visible: window.isTransitionLoadingVisible(),
    overlay: window.isAnyOverlayVisible(),
    bar: document.getElementById('scene-transition-bar')?.style.width ?? '',
  }));
  check('ロード表示中はオーバーレイ扱いでフィールドが止まる', midState.visible && midState.overlay, JSON.stringify(midState));
  // 最低表示中のタップで二重遷移しない
  await page.mouse.click(viewport.width / 2, viewport.height / 2).catch(() => {});
  await page.waitForTimeout(300);
  const afterTap = await page.evaluate(() => window.isTransitionLoadingVisible());
  check('最低表示中のタップで消えない・二重遷移しない', afterTap === true);
  await page.evaluate(() => window.hideTransitionLoading());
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

const browser = await chromium.launch({ executablePath: CHROME, args: ['--use-gl=swiftshader'] });
try {
  await runViewport(browser, 'pc', { width: 1280, height: 720 }, false);
  await runViewport(browser, 'phone', { width: 844, height: 390 }, true);
} finally {
  await browser.close();
  server.kill();
}
console.log(failed === 0 ? '\nロード画面E2E: all passed' : `\nロード画面E2E: ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
