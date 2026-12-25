// 周AK 確認: ペア返事の未受け取り再開(反応再開→報酬1回だけ)を実ビルドで確かめる。
//  PC 1280x720 / スマホ横持ち 740x360 で再開セリフを撮影する。
// 使い方: npm run build のあと node scripts/e2e-audit-ak-pair-pending.mjs <出力先>
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.argv[2] || path.join(root, 'e2e-report', 'audit-ak');
fs.mkdirSync(OUT, { recursive: true });
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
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
  page.on('pageerror', (e) => console.log('[pageerror] ' + String(e).slice(0, 160)));
  const ev = (fn, arg) => page.evaluate(fn, arg).catch((e) => { console.log('[eval-error] ' + String(e).slice(0, 200)); return null; });
  const saveDump = JSON.parse(fs.readFileSync(path.join(root, '..', '..', 'playthrough-run', 'save-ending.json'), 'utf8'));
  await page.addInitScript((dump) => {
    for (const [k, v] of Object.entries(dump)) { try { localStorage.setItem(k, v); } catch (e) {} }
    try { localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({ renderScale: '0.5', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 0 })); } catch (e) {}
    if (navigator.serviceWorker) {
      navigator.serviceWorker.register = () => Promise.resolve({ scope: location.href, addEventListener() {}, removeEventListener() {}, unregister: () => Promise.resolve(true), update: () => Promise.resolve() });
    }
  }, saveDump);
  await page.goto(BASE, { waitUntil: 'commit', timeout: 120000 }).catch((e) => console.log('[goto] ' + String(e).slice(0, 120)));
  for (let tries = 0; ; tries++) {
    if (await ev(() => typeof claimPairPendingReward === 'function' && typeof showDialogue === 'function')) break;
    if (tries > 200) throw new Error('ゲームが読み込めない');
    await sleep(1500);
  }
  await ev(() => {
    const t = document.getElementById('title-screen'); if (t) t.style.display = 'none';
    document.body.classList.remove('title-screen-active');
    const b = document.getElementById('boot-loading-screen'); if (b) b.style.display = 'none';
  });
  await sleep(800);

  for (const vp of [{ name: 'pc', width: 1280, height: 720 }, { name: 'phone', width: 740, height: 360 }]) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await sleep(500);
    // 再読み込み直後を模す: 見た記録+未受け取り印だけが残っている状態
    await ev(() => {
      window.__akDef = {
        options: [
          { label: 'a', reaction: [{ name: 'チョコドロップ', text: 'でしょでしょ！ おなかすいちゃうよね。' }], reward: { kind: 'hp', pct: 0.12 } },
          { label: 'b', reaction: [
            { name: 'チョコドロップ', text: 'でしょでしょ！ おなかすいちゃうよね。' },
            { name: 'ドーナツリング', text: '旅の資金に、コインを少しあげるよ。' },
          ], reward: { kind: 'coins', min: 50, max: 100 } },
          { label: 'c', reaction: [{ name: 'チョコドロップ', text: 'あはは！' }], reward: { kind: 'coins', min: 50, max: 100 } },
        ],
        repeat: [{ name: 'チョコドロップ', text: 'やあ！' }],
      };
      storyFlags.seenPairReply_1_0 = true;
      storyFlags.seenPairReply_1_0_pending1 = true;
      coins = 0;
      showDialogue(
        [{ name: '', text: '（さっきの へんじの つづきだよ）' }, ...window.__akDef.options[1].reaction],
        () => { window.__akClaimed = claimPairPendingReward(1, 0, window.__akDef); });
    });
    await sleep(1200);
    await page.screenshot({ path: path.join(OUT, `pair-resume-${vp.name}.png`), timeout: 120000, animations: 'disabled' });
    // 会話を最後まで送る(タイプ表示→送り)
    for (let i = 0; i < 8; i++) {
      await ev(() => { if (typeof advanceDialogue === 'function') advanceDialogue(); });
      await sleep(350);
      if (await ev(() => !window.dialogueOpen)) break;
    }
    await sleep(600);
    const state = await ev(() => ({
      coins: window.coins,
      pending: !!storyFlags.seenPairReply_1_0_pending1,
      claimed: window.__akClaimed,
      dialogueOpen: !!window.dialogueOpen,
    }));
    check(`${vp.name}: 反応再開後にコイン50〜100を受け取る`,
      state && state.coins >= 50 && state.coins <= 100, JSON.stringify(state));
    check(`${vp.name}: 受け取り後は未受け取り印が消え会話も閉じている`,
      state && state.pending === false && state.dialogueOpen === false, JSON.stringify(state));
    const again = await ev(() => claimPairPendingReward(1, 0, window.__akDef));
    const coinsAfter = await ev(() => window.coins);
    check(`${vp.name}: 二重に受け取れない`, again === false && coinsAfter === state.coins,
      `again=${again} coins=${coinsAfter}`);
    await page.screenshot({ path: path.join(OUT, `pair-claimed-${vp.name}.png`), timeout: 120000, animations: 'disabled' });
  }
} finally {
  if (browser) await browser.close().catch(() => {});
  server.close();
}
console.log(`\ne2e-audit-ak-pair-pending: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
