// クイズの「？」形式・現実の食べ物化 (2026/12/09) の実ブラウザ確認
//   ① まなびの鳥居: 問題文そのものが「？」で終わり、問いかけ行が出ない
//   ② 選択肢4つにゲームのキャラ名が混ざらない。正解を実クリックすると「せいかい！」
//   ③ 掲示板の栄養クイズ: 問題文が直接聞く「？」形式で、豆知識本文は答え合わせで出る
//   ④ 出題関数を50回引いても全問「？」形式・キャラ名なし
// 使い方: npm run build のあと node scripts/e2e-quiz-real-food-check.mjs
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'quiz-real-food');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8997;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`;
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
      typeof window.getRandomQuizQuestion,
      typeof window.openShrineQuiz,
      typeof window.vtOpenBoardNutritionQuiz,
      Array.isArray(window.KNOWLEDGE_BANK),
      !!document.getElementById('shrine-quiz-modal'),
      document.readyState,
    ].join('/'));
    if (st && st !== lastState) { lastState = st; logLine('  読み込み状態: ' + st); }
    return st === 'function/function/function/true/true/complete' || (st && st.startsWith('function/function/function/true/true/'));
  }, 'クイズまわりの読み込み', 600000);
  await ev(() => {
    const t = document.getElementById('title-screen'); if (t) t.style.display = 'none';
    document.body.classList.remove('title-screen-active');
  });
  await sleep(500);

  // ④ 出題関数を50回引く
  const sample = await ev(() => {
    const monsters = new Set(window.KNOWLEDGE_BANK.filter((e) => e.category === 'モンスター別').map((e) => e.target));
    const seen = new Set();
    let bad = '';
    for (let i = 0; i < 50; i++) {
      const q = window.getRandomQuizQuestion();
      if (!q) { bad = 'null'; break; }
      seen.add(q.correctAnswer);
      if (!q.question.endsWith('？')) bad = 'not-question: ' + q.question;
      if (q.options.length !== 4 || new Set(q.options).size !== 4) bad = 'options: ' + q.options.join('/');
      if (q.options.some((o) => monsters.has(o))) bad = 'monster-option: ' + q.options.join('/');
      if (bad) break;
    }
    return { bad, kinds: seen.size };
  });
  check('出題50回が全て「？」形式・4択・キャラ名なし', sample.bad === '', sample.bad);
  logLine('  (50回で出た正解の種類: ' + sample.kinds + ')');

  // ①② まなびの鳥居を開く
  const shrine = await ev(() => {
    window.initShrineQuizzes(1);
    window.openShrineQuiz(0);
    const qEl = document.getElementById('shrine-quiz-question');
    const opts = [...document.querySelectorAll('#shrine-quiz-options button')].map((b) => b.textContent.trim());
    const monsters = new Set(window.KNOWLEDGE_BANK.filter((e) => e.category === 'モンスター別').map((e) => e.target));
    return {
      text: qEl.textContent.trim(),
      html: qEl.innerHTML,
      opts,
      monsterOpt: opts.filter((o) => monsters.has(o)),
      correct: shrineQuizzes[0].correctAnswer,
    };
  });
  check('鳥居の問題文が「？」で終わる', shrine.text.endsWith('？'), shrine.text);
  check('鳥居に問いかけ行が出ない', !shrine.html.includes('quiz-prompt') && !shrine.text.includes('何についての話'), shrine.html.slice(0, 120));
  check('鳥居の選択肢が4つでキャラ名なし', shrine.opts.length === 4 && shrine.monsterOpt.length === 0, shrine.opts.join('/'));
  await shot(path.join(OUT, 'shrine-quiz.png'));
  // 正解を実クリック
  await page.click(`#shrine-quiz-options button:has-text("${shrine.correct}")`, { timeout: 30000 });
  await sleep(600);
  const result = await ev(() => document.getElementById('shrine-quiz-result').textContent.trim());
  check('正解クリックで「せいかい！」と豆知識が出る', result.includes('せいかい！') && result.length > 20, result.slice(0, 80));
  await shot(path.join(OUT, 'shrine-quiz-result.png'));
  await ev(() => { document.getElementById('shrine-quiz-modal').style.display = 'none'; });

  // ③ 掲示板の栄養クイズ
  const board = await ev(() => {
    window.vtOpenBoardNutritionQuiz();
    const qEl = document.getElementById('shrine-quiz-question');
    const opts = [...document.querySelectorAll('#shrine-quiz-options button')].map((b) => b.textContent.trim());
    return { text: qEl.textContent.trim(), html: qEl.innerHTML, opts };
  });
  check('掲示板の問題文が「？」で終わる', board.text.endsWith('？'), board.text);
  check('掲示板に問いかけ行が出ない', !board.html.includes('quiz-prompt') && !board.text.includes('何についての話'), board.html.slice(0, 120));
  check('掲示板の選択肢が3つ', board.opts.length === 3, board.opts.join('/'));
  await shot(path.join(OUT, 'board-quiz.png'));

  // ④ 掲示板を8問ぶん回して難しさ点検の是正を確認する
  const boardAll = await ev(() => {
    const rows = [];
    for (let i = 0; i < 8; i++) {
      window.vtOpenBoardNutritionQuiz();
      const qEl = document.getElementById('shrine-quiz-question');
      const opts = [...document.querySelectorAll('#shrine-quiz-options button')].map((b) => b.textContent.trim());
      rows.push({ text: qEl.textContent.trim(), opts });
    }
    return rows;
  });
  const balance = boardAll.find((r) => r.text.includes('かたよらない'));
  check('掲示板「バランスのよい食事」に専用の間違い選択肢が出る',
    !!balance && balance.opts.includes('主食だけの食事') && balance.opts.includes('好きなものだけの食事') && balance.opts.includes('バランスのよい食事'),
    balance ? balance.opts.join('/') : '見つからない');
  const vitamin = boardAll.find((r) => r.text.includes('肌や歯ぐき'));
  check('掲示板ビタミンの問題文にミネラルと区別できる手がかりがある', !!vitamin, boardAll.map((r) => r.text.slice(0, 20)).join(' | '));

  logLine(`\nクイズ実ブラウザ確認: ${passed} passed / ${failed} failed`);
  process.exitCode = failed === 0 ? 0 : 1;
} catch (e) {
  console.error('ERROR', e && e.message || e);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
