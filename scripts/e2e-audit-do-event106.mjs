// 周DO 確認: イベント106「証拠で解く栄養村」状態遷移3巡目
//  - 未解放106の詳細見出しが内容の種類を漏らさないか(PC/スマホ横持ち撮影)
//  - 証拠探索中に縦持ちへ回しても歩き続けず、横に戻すと同じ場所で待機か
//  - セーブ置き換えの共通入口で探索画面と獲得台帳が畳まれ、再び開けるか
// 使い方: npm run build のあと node scripts/e2e-audit-do-event106.mjs <出力先>
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.argv[2] || path.join(root, 'e2e-report', 'audit-do');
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
const shot = async (pg, name) => { try { await pg.screenshot({ path: path.join(OUT, name), timeout: 180000 }); } catch (e) { console.log('[shot-error] ' + name + ' ' + String(e).slice(0, 120)); } };

let browser = null;
try {
  browser = await chromium.launch({
    executablePath: CHROME,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage', '--mute-audio'],
  });
  const saveDump = JSON.parse(fs.readFileSync(path.join(root, '..', '..', 'playthrough-run', 'save-ending.json'), 'utf8'));
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('[pageerror] ' + String(e).slice(0, 200)));
  await page.addInitScript((dump) => {
    for (const [k, v] of Object.entries(dump)) { try { localStorage.setItem(k, v); } catch (e) {} }
    try { localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({ renderScale: '0.5', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 0 })); } catch (e) {}
    try { Element.prototype.requestFullscreen = () => Promise.resolve(); } catch (e) {}
    if (navigator.serviceWorker) {
      navigator.serviceWorker.register = () => Promise.resolve({ scope: location.href, addEventListener() {}, removeEventListener() {}, unregister: () => Promise.resolve(true), update: () => Promise.resolve() });
    }
  }, saveDump);
  await page.goto(BASE, { waitUntil: 'commit', timeout: 120000 }).catch((e) => console.log('[goto] ' + String(e).slice(0, 120)));
  const ev = (fn, arg) => page.evaluate(fn, arg).catch((e) => { console.log('[eval-error] ' + String(e).slice(0, 300)); return null; });
  for (let tries = 0; ; tries++) {
    if (await ev(() => typeof window.openNutritionTrialEvent === 'function' && !!document.getElementById('btn-title-continue'))) break;
    if (tries > 200) throw new Error('ゲームが読み込めない');
    await sleep(1500);
  }
  await sleep(2500);
  await ev(() => document.getElementById('btn-title-continue')?.click());
  await sleep(3500);
  // 島入場時の会話が残っているとステージ選択のタブ操作が止まるため送る
  for (let i = 0; i < 40; i++) {
    const open = await ev(() => !!window.dialogueOpen);
    if (!open) break;
    await ev(() => document.getElementById('dialogue-box')?.click());
    await sleep(500);
  }

  // ---- 未解放106の詳細見出し ----
  const locked = await ev(() => {
    const g = window.getEventGardenSaveState();
    g.nutritionTrialClears = 0;
    window.restoreEventGardenSaveState(g);
    openedChestIds.delete('stage-cleared:7');
    const st8 = STAGES.find((s) => s.no === 8);
    if (st8) st8.unlocked = false;
    window.openStageSelectScreen();
    document.getElementById('tab-stage-event')?.click();
    const cards = [...document.querySelectorAll('.direct-event-stage')];
    cards[cards.length - 1]?.click();
    return {
      heading: document.getElementById('stage-preview-enemies-heading-text')?.textContent,
      name: document.getElementById('stage-detail-name')?.textContent,
      desc: document.getElementById('stage-detail-desc')?.textContent,
      card: cards[cards.length - 1]?.textContent?.trim(),
    };
  });
  await sleep(800);
  // 今日のお知らせカードが重なっていたら閉じてから撮影する
  for (let i = 0; i < 10; i++) {
    const closed = await ev(() => {
      const b = document.getElementById('btn-daily-notice-ok');
      if (b && b.getClientRects().length > 0) { b.click(); return false; }
      return true;
    });
    if (closed) break;
    await sleep(500);
  }
  check('未解放106の見出しが調査イベントと漏らさない',
    locked && locked.heading === 'このステージに出現', JSON.stringify(locked));
  check('未解放106の名前・説明は？？？と解放条件だけ',
    locked && locked.name === '？？？' && locked.desc.includes('ステージ7をクリアすると解放されます'),
    JSON.stringify(locked));
  await shot(page, 'do-01-locked106-pc.png');
  await page.setViewportSize({ width: 740, height: 360 });
  await sleep(800);
  await shot(page, 'do-02-locked106-740.png');
  await page.setViewportSize({ width: 1280, height: 720 });
  await sleep(500);

  // ---- 解放へ戻して探索開始 ----
  await ev(() => {
    openedChestIds.add('stage-cleared:7');
    const st8 = STAGES.find((s) => s.no === 8);
    if (st8) st8.unlocked = true;
    const g = window.getEventGardenSaveState();
    g.nutritionTrialClears = 1;
    window.restoreEventGardenSaveState(g);
    document.getElementById('btn-stage-select-exit')?.click();
    window.openNutritionTrialEvent();
    document.querySelector('[data-nt-action="to-evidence"]')?.click();
  });
  await sleep(1200);
  check('証拠探索が開く', await ev(() => !!document.querySelector('[data-nt-field]')));
  await shot(page, 'do-03-field-pc.png');

  // タップで遠くへ歩かせ、途中で縦持ちへ回す
  await ev(() => {
    const f = document.querySelector('[data-nt-field]');
    const r = f.getBoundingClientRect();
    f.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: r.left + r.width * 0.16, clientY: r.top + r.height * 0.34 }));
  });
  let walkingBefore = false;
  for (let i = 0; i < 20 && !walkingBefore; i++) {
    await sleep(500);
    walkingBefore = await ev(() => document.querySelector('[data-nt-player]')?.classList.contains('walking'));
  }
  check('タップ移動で歩行中になる(前提)', walkingBefore === true, String(walkingBefore));
  await page.setViewportSize({ width: 720, height: 1280 });
  for (let i = 0; i < 20; i++) {
    await sleep(500);
    const w = await ev(() => document.querySelector('[data-nt-player]')?.classList.contains('walking'));
    if (!w) break;
  }
  const pos1 = await ev(() => {
    const p = document.querySelector('[data-nt-player]');
    return { left: p?.style.left, top: p?.style.top, walking: p?.classList.contains('walking') };
  });
  await sleep(2500);
  const pos2 = await ev(() => {
    const p = document.querySelector('[data-nt-player]');
    return { left: p?.style.left, top: p?.style.top, walking: p?.classList.contains('walking') };
  });
  check('縦持ち中は歩行ポーズが解ける', pos1 && pos1.walking === false, JSON.stringify(pos1));
  check('縦持ち中は位置が進まない',
    pos1 && pos2 && pos1.left === pos2.left && pos1.top === pos2.top,
    JSON.stringify({ pos1, pos2 }));
  await shot(page, 'do-04-portrait-gate.png');
  await page.setViewportSize({ width: 1280, height: 720 });
  await sleep(1500);
  const pos3 = await ev(() => {
    const p = document.querySelector('[data-nt-player]');
    return { left: p?.style.left, top: p?.style.top, walking: p?.classList.contains('walking') };
  });
  check('横に戻しても勝手に歩き出さない(同じ場所で待機)',
    pos3 && pos3.walking === false && pos3.left === pos2.left && pos3.top === pos2.top,
    JSON.stringify({ pos2, pos3 }));
  await shot(page, 'do-05-field-resumed-pc.png');

  // ---- セーブ置き換えの共通入口で畳まれる ----
  const folded = await ev(() => {
    if (typeof window.beginStageRunLedger === 'function') {
      window.beginStageRunLedger({ kind: 'event', stageNo: 106 });
    }
    const ledgerBefore = typeof window.isStageRunLedgerActive === 'function'
      ? window.isStageRunLedgerActive() : null;
    window.resetTransientStateForSaveReplacement();
    return {
      ledgerBefore,
      overlay: !!document.getElementById('nutrition-trial-overlay'),
      ledgerAfter: typeof window.isStageRunLedgerActive === 'function'
        ? window.isStageRunLedgerActive() : null,
    };
  });
  await sleep(600);
  check('置き換えで探索画面が閉じる', folded && folded.overlay === false, JSON.stringify(folded));
  check('置き換えで獲得台帳が捨てられる',
    folded && folded.ledgerBefore === true && folded.ledgerAfter === false,
    JSON.stringify(folded));
  await shot(page, 'do-06-after-fold-pc.png');
  const reopened = await ev(() => {
    window.openNutritionTrialEvent();
    const open = !!document.getElementById('nutrition-trial-overlay');
    document.querySelector('[data-nt-action="quit"]')?.click();
    return { open, closed: !document.getElementById('nutrition-trial-overlay') };
  });
  check('畳んだあと再び開けて、やめて島にもどれる',
    reopened && reopened.open && reopened.closed, JSON.stringify(reopened));

  await ctx.close();
} finally {
  if (browser) await browser.close();
  server.close();
}
console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
