// タイトル作り込みの目視確認 (2026/12/06): 横画面で
//  ① 起動→スプラッシュ(ロゴ組み上がり+ステータス)→タイトル
//  ② タイトル: キービジュアル+ロゴ+「タップしてスタート」+読み込みステータス
//  ③ タップ→メニュー表示
//  ④ はじめから→見た目選択→島
//  ⑤ お知らせの順次表示(ログインボーナス→今日のお知らせカード)
//  ⑥ ローディング画面(LOADING+豆知識+進捗)
// をスクリーンショットする。dist/ を配信して playwright で開く。
// 使い方: npm run build のあと node scripts/e2e-title-screen.mjs
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'e2e-report', 'title-screen');
fs.mkdirSync(outDir, { recursive: true });
const PORT = 8953;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`;
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
function check(label, ok, detail = '') {
  if (ok) console.log(`[ok] ${label}`);
  else { console.error(`[NG] ${label} ${detail}`); failures++; }
}

async function runViewport(browser, name, viewport) {
  console.log(`\n===== ${name} (${viewport.width}x${viewport.height}) =====`);
  const ctx = await browser.newContext({ viewport, serviceWorkers: 'block', hasTouch: viewport.width < 900 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 300)));
  page.on('console', (m) => { if (m.type() === 'error') console.log('[console.error]', m.text().slice(0, 300)); });
  const shot = async (file) => {
    try {
      // swiftshader 環境では描画が遅く古いフレームを撮りやすいので、2フレーム待ってから撮る
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))).catch(() => {});
      await page.screenshot({ path: path.join(outDir, `${name}-${file}.png`), timeout: 120000 });
    } catch (e) { console.log(`[warn] スクリーンショット失敗(${file}):`, String(e).slice(0, 120)); }
  };

  await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'domcontentloaded', timeout: 120000 });

  /* ① スプラッシュ */
  await page.waitForSelector('#boot-loading-screen', { state: 'attached', timeout: 60000 }).catch(() => {});
  const splash = await page.evaluate(() => {
    const el = document.getElementById('boot-loading-screen');
    return {
      exists: !!el,
      status: document.getElementById('boot-loading-status')?.textContent || '',
      letters: document.querySelectorAll('#boot-loading-logo span').length,
      foods: document.querySelectorAll('.boot-food').length,
    };
  }).catch(() => ({ exists: false, status: '', letters: 0, foods: 0 }));
  if (splash.exists) {
    await shot('01-splash');
    check('スプラッシュ: ロゴ4文字+キャラ5体', splash.letters === 4 && splash.foods === 5, JSON.stringify(splash));
    check('スプラッシュ: ステータス文言がある', splash.status.includes('データを確認しています') || splash.status.includes('読み込みが完了しました'), splash.status);
  } else {
    console.log('[info] スプラッシュは撮影前に消えていた(読み込みが速い)');
  }

  /* ② タイトル表示 */
  // 状態ログ付きでタイトル到達を待つ(swiftshader環境は極端に遅いため診断を出す)
  {
    const t0 = Date.now();
    for (;;) {
      const st = await page.evaluate(() => {
        const boot = document.getElementById('boot-loading-screen');
        const tap = document.getElementById('title-tap-start');
        const prog = (typeof window.getGameScriptLoadProgress === 'function') ? window.getGameScriptLoadProgress() : null;
        const tapRect = tap ? tap.getBoundingClientRect() : null;
        return {
          boot: !!boot,
          bootDone: boot ? boot.classList.contains('boot-loading-done') : null,
          bootError: !!document.getElementById('boot-loading-error'),
          tapDisplay: tap ? getComputedStyle(tap).display : null,
          tapRect: tapRect ? `${Math.round(tapRect.width)}x${Math.round(tapRect.height)}` : null,
          progress: prog ? `${prog.settled}/${prog.total}` : null,
          fullyLoaded: (typeof window.isGameFullyLoaded === 'function') ? window.isGameFullyLoaded() : null,
        };
      }).catch((e) => ({ error: String(e).slice(0, 120) }));
      console.log(`[wait ${Math.round((Date.now() - t0) / 1000)}s]`, JSON.stringify(st));
      if (st && st.boot === false && st.tapDisplay === 'block') break;
      if (Date.now() - t0 > 300000) throw new Error('タイトルに到達しない: ' + JSON.stringify(st));
      await sleep(5000);
    }
  }
  await sleep(2500); // キービジュアルのカメラが落ち着くのを待つ
  await shot('02-title');
  const titleState = await page.evaluate(() => ({
    tapVisible: getComputedStyle(document.getElementById('title-tap-start')).display !== 'none',
    menuOpacity: getComputedStyle(document.getElementById('title-menu')).opacity,
    loadStatus: document.getElementById('title-load-status')?.textContent || '',
    version: document.querySelector('.title-version-corner')?.textContent || '',
  }));
  check('タイトル: 「タップしてスタート」が出ている', titleState.tapVisible);
  check('タイトル: メニューはまだ隠れている', titleState.menuOpacity === '0', titleState.menuOpacity);
  check('タイトル: バージョン表記がある', titleState.version.includes('ver.'));
  console.log(`[info] 読み込みステータス: ${titleState.loadStatus}`);

  /* ③ タップ→メニュー */
  await page.click('#title-tap-start');
  await sleep(700);
  await shot('03-menu');
  const menuState = await page.evaluate(() => ({
    open: document.getElementById('title-screen').classList.contains('title-menu-open'),
    tapGone: getComputedStyle(document.getElementById('title-tap-start')).display === 'none',
    continueDisabled: document.getElementById('btn-title-continue').disabled,
  }));
  check('タップでメニューが開く', menuState.open && menuState.tapGone);
  check('セーブ無しでは「つづきから」が無効', menuState.continueDisabled === true);

  /* ④ はじめから→島 */
  await page.evaluate(() => document.getElementById('btn-title-new').click());
  await page.waitForSelector('#btn-appearance-start', { state: 'visible', timeout: 90000 });
  await shot('04-appearance');
  await page.evaluate(() => document.getElementById('btn-appearance-start').click());
  // 漂着カットシーンを進める
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > 240000) throw new Error('島で動けるようにならない');
    const s = await page.evaluate(() => ({
      cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
      overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
    }));
    if (s.dlg) { await page.evaluate(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); await sleep(120); continue; }
    if (!s.cut && s.island && s.overlay) break;
    await sleep(400);
  }
  await sleep(1000);
  await shot('05-island');
  check('はじめから→島に入れる', true);

  /* ⑤ お知らせの順次表示 */
  await page.evaluate(() => {
    // チュートリアル完了済みの状態にして、ログインボーナスとカードを積む
    if (typeof storyFlags !== 'undefined') storyFlags.seenTakeoIslandTutorial = true;
    if (typeof window.checkLoginBonus === 'function') window.checkLoginBonus();
    if (typeof window.queueDailyNoticeCardLine === 'function') {
      window.queueDailyNoticeCardLine('🎣 <strong>きょうは釣り大会の日！</strong> 釣った魚が大会の記録に入るよ');
      window.queueDailyNoticeCardLine('🍞 きょうは水曜！ 実りのオアシスで「おかし工房の市場」が開いてるよ');
    }
  });
  await sleep(1200);
  await shot('06-notice-login-bonus');
  const notice1 = await page.evaluate(() => ({
    bonus: document.getElementById('login-bonus-modal')?.style.display,
    card: document.getElementById('daily-notice-modal')?.classList.contains('show'),
  }));
  check('お知らせ: ログインボーナスが先に出る', notice1.bonus === 'flex' && notice1.card === false, JSON.stringify(notice1));
  await page.evaluate(() => document.getElementById('btn-login-bonus-close').click());
  await sleep(900);
  const notice2 = await page.evaluate(() => ({
    card: document.getElementById('daily-notice-modal')?.classList.contains('show'),
    items: document.querySelectorAll('#daily-notice-body .daily-notice-item').length,
    text: document.getElementById('daily-notice-body')?.textContent || '',
  }));
  await sleep(600);
  await shot('07-notice-card');
  check('お知らせ: 閉じると今日のお知らせカードが出る', notice2.card === true);
  check('お知らせ: カードに2件まとまっている', notice2.items === 2 && notice2.text.includes('釣り大会') && notice2.text.includes('おかし工房の市場'), notice2.text);
  await page.evaluate(() => document.getElementById('btn-daily-notice-close').click());
  await sleep(600);
  const notice3 = await page.evaluate(() => document.getElementById('daily-notice-modal')?.classList.contains('show'));
  check('お知らせ: ×で閉じられる', notice3 === false);

  /* ⑥ ローディング画面 */
  await page.evaluate(() => { if (typeof window.showTransitionLoading === 'function') window.showTransitionLoading('start'); });
  await sleep(900);
  await shot('08-loading-start');
  const loading = await page.evaluate(() => ({
    loadingText: document.getElementById('scene-transition-loading')?.textContent || '',
    progress: document.getElementById('scene-transition-progress')?.textContent || '',
    caption: document.getElementById('scene-transition-caption')?.textContent || '',
  }));
  check('ローディング: LOADING表示がある', loading.loadingText.includes('LOADING'));
  check('ローディング: 進捗％が出る', /%/.test(loading.progress), loading.progress);
  check('ローディング: 豆知識が出る', loading.caption.includes('豆知識') || loading.caption.length > 0, loading.caption);
  await page.evaluate(() => { if (typeof window.hideTransitionLoading === 'function') window.hideTransitionLoading(); });

  await ctx.close();
}

try {
  await sleep(800);
  // 配信中の dist が最新ビルドであることを確認する(古いサーバーの残骸対策)
  {
    let text = '';
    for (let i = 0; i < 30; i++) {
      try {
        const res = await fetch(`http://127.0.0.1:${PORT}/index.html`);
        text = await res.text();
        break;
      } catch (e) { await sleep(500); }
    }
    if (!text.includes('title-tap-start')) throw new Error('dist が古い(title-tap-start が無い)。ビルドし直すこと');
    console.log('[ok] dist は最新ビルド');
  }
  const browser = await chromium.launch({
    executablePath: CHROME,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
  });
  await runViewport(browser, 'pc', { width: 1280, height: 720 });
  await runViewport(browser, 'phone-landscape', { width: 844, height: 390 });
  await browser.close();
} finally {
  server.kill();
}
console.log(failures === 0 ? '\n結果: 全件合格' : `\n結果: ${failures} 件失敗`);
process.exit(failures === 0 ? 0 : 1);
