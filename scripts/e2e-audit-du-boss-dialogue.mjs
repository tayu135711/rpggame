// 周DU 確認: ボス会話・門前確認・開始待ち会話がセーブ置き換えの共通入口で畳まれるか
// 使い方: 作業コピーで npm run build のあと node e2e-audit-du.mjs <作業コピー>
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

import { fileURLToPath } from 'node:url';
const root = process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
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
const CHROME = process.env.CHROME_PATH
  || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
const browser = await chromium.launch({
  executablePath: CHROME,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage', '--mute-audio'],
});
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('[pageerror] ' + String(e).slice(0, 200)));
  await page.addInitScript(() => {
    try { localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({ renderScale: '0.5', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 0 })); } catch (e) {}
    if (navigator.serviceWorker) {
      navigator.serviceWorker.register = () => Promise.resolve({ scope: location.href, addEventListener() {}, removeEventListener() {}, unregister: () => Promise.resolve(true), update: () => Promise.resolve() });
    }
  });
  await page.goto(BASE, { waitUntil: 'commit', timeout: 120000 }).catch((e) => console.log('[goto] ' + String(e).slice(0, 120)));
  const ev = (fn, arg) => page.evaluate(fn, arg).catch((e) => { console.log('[eval-error] ' + String(e).slice(0, 300)); return null; });
  for (let tries = 0; ; tries++) {
    if (await ev(() => typeof window.resetBossDialogueStateForSaveRestore === 'function'
      && typeof window.resetTransientStateForSaveReplacement === 'function'
      && typeof window.showDialogue === 'function')) break;
    if (tries > 200) throw new Error('ゲームが読み込めない');
    await sleep(1500);
  }
  // 勝利会話相当: boss-talk窓 + 勝利印 + 終了処理(宝箱相当)
  const r1 = await ev(() => {
    window.__duCompleted = 0;
    window.__bossVictorySequenceActive = true;
    document.getElementById('dialogue-box').classList.add('boss-talk');
    window.showDialogue([{ name: 'テストボス', text: 'ぐぬぬ……' }], () => { window.__duCompleted++; });
    return { open: !!window.dialogueOpen };
  });
  check('ボス勝利会話が開く', r1 && r1.open === true, JSON.stringify(r1));
  await ev(() => window.resetTransientStateForSaveReplacement());
  await sleep(400);
  const r2 = await ev(() => ({
    open: !!window.dialogueOpen,
    bossTalk: document.getElementById('dialogue-box').classList.contains('boss-talk'),
    victoryActive: !!window.__bossVictorySequenceActive,
    completed: window.__duCompleted,
  }));
  check('置き換えでボス会話が閉じ、終了処理が成立しない',
    r2 && r2.open === false && r2.bossTalk === false && r2.victoryActive === false && r2.completed === 0,
    JSON.stringify(r2));
  // 門前確認相当
  const r3 = await ev(() => {
    window.__duGateYes = 0;
    const opened = window.openConfirmDialog({
      id: 'boss-gate-confirm', message: 'ボスの間へ すすみますか？',
      onYes: () => { window.__duGateYes++; },
    });
    return { opened, open: !!window.confirmDialogOpen };
  });
  check('門前確認が開く', r3 && r3.opened === true && r3.open === true, JSON.stringify(r3));
  await ev(() => window.resetTransientStateForSaveReplacement());
  const r4 = await ev(() => ({ open: !!window.confirmDialogOpen, yes: window.__duGateYes }));
  check('置き換えで門前確認が閉じ、はいの続きが成立しない',
    r4 && r4.open === false && r4.yes === 0, JSON.stringify(r4));
  // 開始待ち会話: 結果モーダル表示中に予約し、置き換え後にモーダルを閉じても開かない
  await ev(() => {
    window.__duPendingCompleted = 0;
    const modal = document.getElementById('battle-victory-modal');
    if (modal) modal.style.display = 'flex';
    window.showDialogue([{ name: 'テストボス', text: '開始待ち' }], () => { window.__duPendingCompleted++; });
  });
  await sleep(100);
  await ev(() => window.resetTransientStateForSaveReplacement());
  await sleep(900);
  const r5 = await ev(() => ({ open: !!window.dialogueOpen, completed: window.__duPendingCompleted }));
  check('開始待ちの旧会話は置き換え後に開かない',
    r5 && r5.open === false && r5.completed === 0, JSON.stringify(r5));
  console.log(`\ne2e-audit-du: ${passed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
} finally {
  await browser.close();
  server.close();
}
