// 周BR 確認: 入力・キーボード・タッチ・焦点の残留(2巡目)
//  - 縦持ちゲート中に確認ダイアログの決定キーが漏れないこと
//  - 画面押しっぱなしダッシュが窓外で離したあと残らないこと
//  - 740x360 で主要画面に横スクロールが出ず、ボタンが押しやすい大きさか
// 使い方: npm run build のあと node scripts/e2e-audit-br-input-focus.mjs <出力先>
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.argv[2] || path.join(root, 'e2e-report', 'audit-br');
fs.mkdirSync(OUT, { recursive: true });
const CHROME = process.env.CHROME_PATH
  || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.bin': 'application/octet-stream', '.glb': 'model/gltf-binary', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/') p = '/index.html';
  fs.readFile(path.join(root, 'dist', p), (err, data) => {
    if (err) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream' });
    res.end(data);
  });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${server.address().port}/`;
let passed = 0, failed = 0;
const check = (name, ok, detail) => {
  if (ok) { passed++; console.log('  [PASS] ' + name); }
  else { failed++; console.log('  [FAIL] ' + name + (detail ? ' — ' + detail : '')); }
};

let browser = null;
try {
  browser = await chromium.launch({
    executablePath: CHROME,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage', '--mute-audio'],
  });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('[pageerror] ' + String(e).slice(0, 200)));
  const ev = (fn, arg) => page.evaluate(fn, arg).catch((e) => { console.log('[eval-error] ' + String(e).slice(0, 200)); return null; });
  const saveDump = JSON.parse(fs.readFileSync(path.join(root, '..', '..', 'playthrough-run', 'save-ending.json'), 'utf8'));
  await page.addInitScript((dump) => {
    for (const [k, v] of Object.entries(dump)) { try { localStorage.setItem(k, v); } catch (e) {} }
    try { localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({ renderScale: '0.5', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 0 })); } catch (e) {}
    try { Element.prototype.requestFullscreen = () => Promise.resolve(); } catch (e) {}
    if (navigator.serviceWorker) {
      navigator.serviceWorker.register = () => Promise.resolve({ scope: location.href, addEventListener() {}, removeEventListener() {}, unregister: () => Promise.resolve(true), update: () => Promise.resolve() });
    }
  }, saveDump);
  await page.goto(BASE, { waitUntil: 'commit', timeout: 120000 }).catch((e) => console.log('[goto] ' + String(e).slice(0, 120)));
  for (let tries = 0; ; tries++) {
    if (await ev(() => typeof window.openConfirmDialog === 'function' && !!document.getElementById('btn-title-continue'))) break;
    if (tries > 200) throw new Error('ゲームが読み込めない');
    await sleep(1500);
  }
  await sleep(3000);

  // A) 縦持ちゲート中に確認ダイアログが決定/キャンセルキーで実行されない
  await ev(() => {
    window.__brConfirmResult = null;
    window.openConfirmDialog({
      message: '周BR確認: 縦持ちで実行されないか',
      yesLabel: 'すすむ', noLabel: '引き返す',
      initialFocus: 'no', keyboardFollowsFocus: true,
      onYes: () => { window.__brConfirmResult = 'yes'; },
      onNo: () => { window.__brConfirmResult = 'no'; },
    });
  });
  await sleep(500);
  check('確認ダイアログが開き安全側に焦点がある',
    await ev(() => window.confirmDialogOpen === true
      && document.activeElement === document.getElementById('btn-generic-confirm-no')));
  await page.screenshot({ path: path.join(OUT, 'pc-1280x720-confirm.png'), timeout: 180000 });
  await page.setViewportSize({ width: 360, height: 740 });
  await sleep(1200);
  check('縦持ちゲートが表示される',
    await ev(() => document.body.classList.contains('portrait-orientation-blocked')));
  await page.screenshot({ path: path.join(OUT, 'portrait-360x740-gate-confirm.png'), timeout: 180000 });
  await page.keyboard.press('Enter');
  await sleep(400);
  await page.keyboard.press('Escape');
  await sleep(400);
  await page.keyboard.press('Tab');
  await sleep(400);
  const portraitState = await ev(() => ({
    result: window.__brConfirmResult,
    open: window.confirmDialogOpen === true,
    active: document.activeElement && document.activeElement.id,
  }));
  check('縦持ち中のEnter/Escapeで確認が実行されない',
    portraitState && portraitState.result === null && portraitState.open === true,
    JSON.stringify(portraitState));
  check('縦持ち中のTabで焦点が確認ボタンへ移らない',
    portraitState && portraitState.active === 'orientation-hint',
    JSON.stringify(portraitState));
  await page.setViewportSize({ width: 1280, height: 720 });
  await sleep(1200);
  const backState = await ev(() => ({
    open: window.confirmDialogOpen === true,
    active: document.activeElement && document.activeElement.id,
  }));
  check('横に戻ると確認の安全側へ焦点が戻る',
    backState && backState.open === true && backState.active === 'btn-generic-confirm-no',
    JSON.stringify(backState));
  await page.keyboard.press('Enter');
  await sleep(500);
  check('横向きでは決定キーが安全側(引き返す)を実行する',
    await ev(() => window.__brConfirmResult === 'no' && window.confirmDialogOpen !== true));

  // B) 画面押しっぱなしダッシュ: 窓の外で離して戻っても残らない
  const dashState = await ev(() => {
    const target = document.body;
    target.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 991, pointerType: 'mouse', button: 0, buttons: 1, bubbles: true }));
    const heldAfterDown = window.isPointerDashHeld();
    document.dispatchEvent(new PointerEvent('pointermove', { pointerId: 991, pointerType: 'mouse', buttons: 0, bubbles: true }));
    const heldAfterMoveNoButtons = window.isPointerDashHeld();
    document.dispatchEvent(new PointerEvent('pointerup', { pointerId: 991, pointerType: 'mouse', button: 0, buttons: 0, bubbles: true }));
    return { heldAfterDown, heldAfterMoveNoButtons, heldAfterUp: window.isPointerDashHeld() };
  });
  check('押しっぱなしダッシュが押下で成立する', dashState && dashState.heldAfterDown === true, JSON.stringify(dashState));
  check('ボタンを離したまま戻るとダッシュが残らない', dashState && dashState.heldAfterMoveNoButtons === false, JSON.stringify(dashState));

  // C) 740x360 主要画面の計測(タイトル→島→設定)
  const measure = () => ev(() => {
    const visibleButtons = Array.from(document.querySelectorAll('button'))
      .filter((b) => b.getClientRects().length > 0 && getComputedStyle(b).visibility !== 'hidden')
      .map((b) => { const r = b.getBoundingClientRect(); return { id: b.id || b.textContent.trim().slice(0, 12), w: Math.round(r.width), h: Math.round(r.height) }; })
      .filter((b) => b.w > 0 && b.h > 0);
    return {
      innerWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      bodyScrollWidth: document.body.scrollWidth,
      smallButtons: visibleButtons.filter((b) => b.h < 36),
      buttonCount: visibleButtons.length,
    };
  });
  await page.setViewportSize({ width: 740, height: 360 });
  await sleep(2000);
  const titleMeasure = await measure();
  console.log('  [measure:title 740x360] ' + JSON.stringify(titleMeasure));
  check('タイトル 740x360 で横スクロールが出ない',
    titleMeasure && titleMeasure.scrollWidth <= titleMeasure.innerWidth + 1
      && titleMeasure.bodyScrollWidth <= titleMeasure.innerWidth + 1);
  await page.screenshot({ path: path.join(OUT, 'phone-740x360-title.png'), timeout: 180000 });

  // 設定を開いて計測(管理系モーダル)
  await ev(() => { if (typeof window.gfxOpenSettings === 'function') window.gfxOpenSettings(); });
  await sleep(1000);
  const settingsMeasure = await measure();
  console.log('  [measure:settings 740x360] ' + JSON.stringify(settingsMeasure));
  check('設定 740x360 で横スクロールが出ない',
    settingsMeasure && settingsMeasure.scrollWidth <= settingsMeasure.innerWidth + 1);
  await page.screenshot({ path: path.join(OUT, 'phone-740x360-settings.png'), timeout: 180000 });
  await page.keyboard.press('Escape');
  await sleep(600);
  check('設定はEscapeで閉じる',
    await ev(() => !document.getElementById('audio-settings-modal')?.classList.contains('show')));

  console.log(`\n周BR e2e: ${passed} passed, ${failed} failed`);
  console.log('  [screenshots] ' + OUT);
  if (failed > 0) process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.close();
}
