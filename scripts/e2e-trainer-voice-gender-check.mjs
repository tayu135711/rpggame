// トレーナーの声が性別と一致するかを確認する実ブラウザ検証 (2026/12/10)
// SFX.voice を記録用に差し替え、勝利処理(runTrainerVictory)を直接呼んで
// 性別ごとに選ばれる声キーを確認する。勝利の声は trainerWinVoiceName の分岐を
// ビルド成果物の静的確認と合わせて検証する。
// 使い方: npm run build のあと node scripts/e2e-trainer-voice-gender-check.mjs
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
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
function check(name, ok, detail) {
  if (ok) { passed++; console.log('  [PASS] ' + name); }
  else { failed++; console.log('  [FAIL] ' + name + (detail ? ' — ' + detail : '')); }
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
  page.on('pageerror', (e) => console.log('[pageerror] ' + String(e).slice(0, 200)));
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const evT = (fn, arg, ms = 40000) => Promise.race([
    page.evaluate(fn, arg).catch(() => null),
    sleep(ms).then(() => null),
  ]);
  async function waitFor(condFn, desc, timeoutMs = 300000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (await condFn()) return true;
      await sleep(500);
    }
    throw new Error('タイムアウト: ' + desc);
  }

  await page.goto(BASE, { waitUntil: 'commit', timeout: 600000 });
  let lastState = '';
  await waitFor(async () => {
    const st = await evT(() => [
      typeof window.runTrainerVictory,
      !!(window.SFX && typeof window.SFX.voice === 'function'),
      document.readyState,
    ].join('/'));
    if (st && st !== lastState) { lastState = st; console.log('  読み込み状態: ' + st); }
    return st && st.startsWith('function/true/');
  }, '戦闘モジュールの読み込み', 600000);

  // 敗北の声: runTrainerVictory を性別×キー長で呼ぶ
  const defeat = await ev(() => {
    const calls = [];
    const orig = window.SFX.voice;
    window.SFX.voice = (name) => { calls.push(name); };
    const cases = [
      { gender: 'girl', key: 'defeatedTrainer_2_1' },    // 長さ20 → 20%3=2 → vGirlDefeat
      { gender: 'girl', key: 'defeatedTrainer_3_2x' },   // 長さ21 → 0 → vFrustrated
      { gender: 'girl', key: 'defeatedTrainer_5_2xx' },  // 長さ22 → 1 → vLadyDefeat
      { gender: 'boy', key: 'defeatedTrainer_2_2' },     // 長さ20 → 0 → vBoyDefeat1
      { gender: 'boy', key: 'defeatedTrainer_3_1x' },    // 長さ21 → 1 → vBoyDefeat2
    ];
    const out = cases.map((c) => {
      calls.length = 0;
      window.runTrainerVictory({ trainerGender: c.gender, trainerKey: c.key });
      return { gender: c.gender, keyLen: c.key.length, voice: calls[0] || null };
    });
    window.SFX.voice = orig;
    return out;
  });
  console.log('  敗北の声:', JSON.stringify(defeat));
  const girlVoices = new Set(['vFrustrated', 'vLadyDefeat', 'vGirlDefeat']);
  const boyVoices = new Set(['vBoyDefeat1', 'vBoyDefeat2']);
  check('女性トレーナーの敗北は女性の声3種から選ばれる',
    defeat.filter((d) => d.gender === 'girl').every((d) => girlVoices.has(d.voice)) &&
    new Set(defeat.filter((d) => d.gender === 'girl').map((d) => d.voice)).size === 3);
  check('男性トレーナーの敗北は男性の声2種から選ばれる',
    defeat.filter((d) => d.gender === 'boy').every((d) => boyVoices.has(d.voice)) &&
    new Set(defeat.filter((d) => d.gender === 'boy').map((d) => d.voice)).size === 2);

  // 勝利の声: 付け替え後の音源7件が配信されていることを Node 側の HTTP で確認する
  // (runTrainerVictory の副作用でページ遷移が起きるため、ブラウザ外で確認する)
  const binNames = ['v_girl_win', 'v_boy_win1', 'v_boy_win2', 'v_girl_defeat', 'v_boy_defeat1', 'v_boy_defeat2', 'v_greet_boy'];
  const winLoad = {};
  for (const n of binNames) {
    winLoad[n] = await new Promise((resolve) => {
      http.get(`${BASE}audio/se/${n}.bin`, (res) => { res.resume(); resolve(res.statusCode); })
        .on('error', () => resolve('error'));
    });
  }
  console.log('  音源取得:', JSON.stringify(winLoad));
  check('付け替え後の声素材7件が配信されている', Object.values(winLoad).every((v) => v === 200));

  // 静的確認: ビルド成果物に性別分岐と新キーが入っている
  const uiJs = fs.readFileSync(path.join(root, 'dist', 'js', 'battle-ui.js'), 'utf8');
  const cmdJs = fs.readFileSync(path.join(root, 'dist', 'js', 'battle-commands.js'), 'utf8');
  check('勝利の声が性別分岐(trainerWinVoiceName)で選ばれる',
    uiJs.includes('trainerWinVoiceName') && uiJs.includes('vGirlWin') && uiJs.includes('vBoyWin1') && uiJs.includes('vBoyWin2') &&
    /trainerGender\s*===\s*["']girl["']/.test(uiJs));
  check('旧キー(vTrainerWin/vDefeat)がビルド成果物に残っていない',
    !uiJs.includes('vTrainerWin') && !cmdJs.includes('vPirateDefeat') && !cmdJs.includes('vBossDefeat') &&
    !/["']vDefeat["']/.test(cmdJs));

  console.log(`\n結果: ${passed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
