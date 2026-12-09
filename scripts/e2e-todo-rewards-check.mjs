// やること帳の段階報酬 (2026/12/09 案A) の実ブラウザ確認
//   ① やること帳を開くと段階の行(18行)とヘッダー件数が出る
//   ② 宝箱10個分の開封記録を入れると受取ボタンが出て、実クリックでコイン150が入り受取済みになる
//   ③ 旧形式で受取済みの島の物語は「ダイヤは受取済み」表示で、まんたんぐすりだけ受け取れる(ダイヤ二重付与なし)
//   ④ 報酬表のダイヤ総量が80個
// 使い方: npm run build のあと node scripts/e2e-todo-rewards-check.mjs
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'todo-rewards');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8998;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
const server = spawn('python3', ['-c',
  `import http.server, functools, sys\n` +
  `handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=sys.argv[1])\n` +
  `http.server.ThreadingHTTPServer(('127.0.0.1', ${PORT}), handler).serve_forever()`,
  path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/`;

let passed = 0, failed = 0;
function logLine(s) { console.log(s); }
function check(name, ok, detail) {
  if (ok) { passed++; logLine('  [PASS] ' + name); }
  else { failed++; logLine('  [FAIL] ' + name + (detail ? ' — ' + detail : '')); }
}

let browser = null;
try {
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
  browser = await chromium.launch({
    executablePath: CHROME,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
    timeout: 600000,
  });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    const origRaf = window.requestAnimationFrame.bind(window);
    let last = 0;
    window.requestAnimationFrame = (cb) => {
      const now = performance.now();
      const wait = Math.max(0, 200 - (now - last));
      return setTimeout(() => { last = performance.now(); origRaf(cb); }, wait);
    };
  });
  await page.route('**/*.mp3', (route) => route.abort());
  await page.route('**/*.{png,jpg,jpeg,webp}', (route) => route.abort());
  page.on('pageerror', (e) => logLine('[pageerror] ' + String(e).slice(0, 300)));
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const evT = (fn, arg, ms = 40000) => Promise.race([
    page.evaluate(fn, arg).catch(() => null),
    sleep(ms).then(() => null),
  ]);
  const cdp = await ctx.newCDPSession(page);
  async function shot(file) {
    await evT(() => new Promise((r) => {
      requestAnimationFrame(() => requestAnimationFrame(r));
      setTimeout(r, 3000);
    }), null, 15000);
    const res = await Promise.race([
      cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: false }).catch((e) => ({ error: String(e && e.message || e).slice(0, 160) })),
      sleep(120000).then(() => ({ error: 'captureScreenshot timeout' })),
    ]);
    if (res && res.data) fs.writeFileSync(file, Buffer.from(res.data, 'base64'));
    else logLine('  [FAIL] スクリーンショット取得: ' + path.basename(file) + ' — ' + (res && res.error));
  }
  async function waitFor(condFn, desc, timeoutMs = 300000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (await condFn()) return true;
      await sleep(300);
    }
    throw new Error('タイムアウト: ' + desc);
  }

  await page.goto(BASE, { waitUntil: 'commit', timeout: 600000 });
  let lastState = '';
  await waitFor(async () => {
    const st = await evT(() => [
      typeof window.openTodoBook,
      typeof window.todoEntries,
      typeof window.claimTodoReward,
      !!document.getElementById('todo-modal'),
      document.readyState,
    ].join('/'));
    if (st && st !== lastState) { lastState = st; logLine('  読み込み状態: ' + st); }
    return st && st.startsWith('function/function/function/true/');
  }, 'やること帳まわりの読み込み', 900000);
  await ev(() => {
    const t = document.getElementById('title-screen'); if (t) t.style.display = 'none';
    document.body.classList.remove('title-screen-active');
    window.FEATURE_FLAGS.exStages = true;
  });
  await sleep(500);

  // ④ ダイヤ総量
  const diamondTotal = await ev(() => window.todoEntries()
    .reduce((sum, e) => sum + e.tiers.reduce((s, t) => s + t.reward.grants.filter(g => g.kind === 'diamond').reduce((a, g) => a + g.amount, 0), 0), 0));
  check('報酬表のダイヤ総量が80個', diamondTotal === 80, String(diamondTotal));

  // ① やること帳を開く
  await ev(() => window.openTodoBook());
  await sleep(600);
  const initial = await ev(() => ({
    summary: document.getElementById('todo-summary').textContent,
    rows: document.querySelectorAll('#todo-list .todo-tier-row').length,
    badges: document.querySelectorAll('#todo-list .todo-reward-badge').length,
    modalShown: document.getElementById('todo-modal').style.display,
  }));
  check('やること帳が開いて段階の行が18行出る', initial.modalShown === 'flex' && initial.rows === 18, JSON.stringify(initial));
  check('ヘッダーに目標と達成の件数が出る', /いまの目標 \d+件/.test(initial.summary) && initial.summary.includes('達成'), initial.summary);
  check('未達成の段に報酬バッジが出る', initial.badges > 0, String(initial.badges));
  await shot(path.join(OUT, 'todo-book.png'));

  // ② 宝箱10個 → 受取ボタンを実クリック
  await ev(() => {
    for (let i = 0; i < 10; i++) openedChestIds.add('stage1-f1-chest-' + i + '-0');
    window.openTodoBook();
  });
  await sleep(600);
  const beforeCoins = await ev(() => coins);
  const claimVisible = await ev(() => {
    const btn = document.querySelector('#todo-list .btn-todo-claim[data-claim-id="chests"][data-tier-id="c10"]');
    return {
      hasBtn: !!btn,
      summary: document.getElementById('todo-summary').textContent,
      detail: [...document.querySelectorAll('#todo-list .todo-entry-body small')].map(e => e.textContent).join(' / '),
    };
  });
  check('宝箱10個で受取ボタンが出て、ヘッダーに受取できる報酬の件数が出る',
    claimVisible.hasBtn && claimVisible.summary.includes('受取できる報酬 1件'), JSON.stringify(claimVisible).slice(0, 200));
  // 3D描画と並行負荷で Playwright の安定待ちが終わらないため、実DOMの click() で押す
  await page.evaluate(() => { document.querySelector('#todo-list .btn-todo-claim[data-claim-id="chests"][data-tier-id="c10"]')?.click(); });
  await sleep(600);
  const afterClaim = await ev(() => ({
    coins,
    claimedShown: !!document.querySelector('#todo-list .todo-tier-row.claimed .todo-reward-claimed'),
    btnGone: !document.querySelector('#todo-list .btn-todo-claim[data-claim-id="chests"][data-tier-id="c10"]'),
  }));
  check('受取クリックでコイン150が入り、受取済み表示になる',
    afterClaim.coins === beforeCoins + 150 && afterClaim.claimedShown && afterClaim.btnGone,
    JSON.stringify(afterClaim));
  await shot(path.join(OUT, 'todo-claimed.png'));

  // ③ 旧形式で受取済みの島の物語
  await ev(() => {
    openedChestIds.add('todo-reward:island-story');
    storyFlags.seenStage5SweetPotatoGuide = true;
    window.openTodoBook();
  });
  await sleep(600);
  const legacy = await ev(() => {
    const row = [...document.querySelectorAll('#todo-list .todo-tier-row')]
      .find(r => r.querySelector('.btn-todo-claim[data-claim-id="island-story"]'));
    return {
      hasBtn: !!row,
      note: row ? row.textContent.includes('ダイヤは受取済み') : false,
      diamonds,
      potionMax: consumables.potionMax,
    };
  });
  check('旧受取済みの島の物語は「ダイヤは受取済み」表示で受取ボタンが出る', legacy.hasBtn && legacy.note, JSON.stringify(legacy));
  await page.evaluate(() => { document.querySelector('#todo-list .btn-todo-claim[data-claim-id="island-story"][data-tier-id="story"]')?.click(); });
  await sleep(600);
  const legacyAfter = await ev(() => ({ diamonds, potionMax: consumables.potionMax }));
  check('まんたんぐすり1が入り、ダイヤは増えない',
    legacyAfter.potionMax === legacy.potionMax + 1 && legacyAfter.diamonds === legacy.diamonds,
    JSON.stringify(legacyAfter));

  logLine(`\nやること帳 実ブラウザ確認: ${passed} passed / ${failed} failed`);
  process.exitCode = failed > 0 ? 1 : 0;
} catch (e) {
  logLine('ERROR: ' + (e && e.stack || e));
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
