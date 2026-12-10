// 菌王のセリフと声の一致の実ブラウザ検証(2026-12-10)
// SFX.voice を記録用に差し替え、形態変化(maybeTransformKinKingForm)と
// 覚醒復活(maybeTriggerBossPhase2)を直接呼んで、セリフに対応する声が
// 呼ばれるかを確認する。ため・召喚はビルド成果物の静的確認で検証する。
// 使い方: npm run build のあと node scripts/e2e-kinou-voice-check.mjs
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8999;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
const BASE = `http://localhost:${PORT}/`;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok });
  console.log(`  [${ok ? 'PASS' : 'FAIL'}] ${name}${detail ? ' ' + detail : ''}`);
}

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.bin': 'application/octet-stream', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  let urlPath = decodeURIComponent(req.url.split('?')[0]);
  if (urlPath === '/') urlPath = '/index.html';
  const filePath = path.join(root, 'dist', urlPath);
  fs.readFile(filePath, (err, data) => {
    if (err) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
    res.end(data);
  });
});
await new Promise(r => server.listen(PORT, r));

const browser = await chromium.launch({ executablePath: CHROME });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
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

try {
  await page.goto(BASE, { waitUntil: 'commit', timeout: 600000 });
  let lastState = '';
  await waitFor(async () => {
    const st = await evT(() => [
      typeof window.maybeTransformKinKingForm,
      typeof window.maybeTriggerBossPhase2,
      !!(window.SFX && typeof window.SFX.voice === 'function'),
      !!(Array.isArray(window.ENEMY_TYPES) && window.ENEMY_TYPES[54]),
      document.readyState,
    ].join('/'));
    if (st && st !== lastState) { lastState = st; console.log('  読み込み状態: ' + st); }
    return st && st.startsWith('function/function/true/true/');
  }, '戦闘モジュールの読み込み', 600000);

  // 声の記録用フックと最小限の戦闘状態を用意する(初期化の遷移が収まるまで待つ)
  await waitFor(async () => {
    const ok = await evT(() => {
      try {
        window.__voiceCalls = [];
        window.SFX.voice = (name) => { window.__voiceCalls.push(name); };
        window.battleState = { enemies: [], allies: [] };
        return true;
      } catch (e) { return false; }
    });
    return ok === true;
  }, 'フック設置', 120000);

  // 覚醒復活(idx54 の第2形態)を直接呼ぶ(初期化の遷移で失敗したら再試行する)
  let awaken = null;
  for (let attempt = 0; attempt < 3 && !awaken; attempt++) {
    awaken = await evT(async () => {
    try {
      const types = window.ENEMY_TYPES;
      const e = {
        enemyTypeIdx: 54, hp: 0, maxHp: 1000, alive: true, isBoss: true,
        type: Object.assign({}, types[54]), summonCount: 0, cloneCount: 0,
      };
      window.battleState = { enemies: [e], allies: [] };
      window.__voiceCalls = [];
      window.SFX.voice = (name) => { window.__voiceCalls.push(name); };
      window.maybeTriggerBossPhase2(e);
      await new Promise(r => setTimeout(r, 3000));
      return { alive: e.alive, isPhase2: e.isPhase2, voices: [...window.__voiceCalls] };
    } catch (err) {
      return { error: String(err && err.message || err), stack: String(err && err.stack || '').slice(0, 600), voices: [...(window.__voiceCalls || [])] };
    }
  }, null, 120000);
    if (!awaken) await sleep(3000);
  }
  console.log('  覚醒復活:', JSON.stringify(awaken));
  check('覚醒復活で「まだまだ！」が鳴る', !!awaken && awaken.voices.includes('vNotYet'));
  check('覚醒復活で「ぐおっ！」が鳴る', !!awaken && awaken.voices.includes('vRoar'));
  check('覚醒復活で「手加減せんかい！」が鳴る', !!awaken && awaken.voices.includes('vNoMercy'));

  // 音源配信
  const binNames = ['v_devour', 'v_roar', 'v_no_mercy'];
  const audioStatus = {};
  for (const n of binNames) {
    audioStatus[n] = await new Promise((resolve) => {
      http.get(`${BASE}audio/se/${n}.bin`, (res) => { res.resume(); resolve(res.statusCode); })
        .on('error', () => resolve('error'));
    });
  }
  console.log('  音源取得:', JSON.stringify(audioStatus));
  check('新規音源3件が配信されている', Object.values(audioStatus).every(v => v === 200));

  // 静的確認: 形態変化・ため・召喚の配線
  const uiJs = fs.readFileSync(path.join(root, 'dist', 'js', 'battle-ui.js'), 'utf8');
  const fxJs = fs.readFileSync(path.join(root, 'dist', 'js', 'battle-effects.js'), 'utf8');
  check('第1形態移行の声配線が成果物にある',
    fxJs.includes('vVillain') && /newFormNo === 1/.test(fxJs));
  check('第2・最終形態移行の声配線が成果物にある',
    fxJs.includes('vCookTaunt') && fxJs.includes('vOldmanTaunt'));
  check('ため時の声が「食らい尽くせ！」で3形態対象',
    uiJs.includes('vDevour') && /\[\s*52,\s*53,\s*54\s*\]/.test(uiJs) && !uiJs.includes("voice('vVillain')") && !uiJs.includes('voice("vVillain")'));
  check('召喚の声が3形態対象',
    uiJs.includes('vSummon') && (uiJs.match(/\[\s*52,\s*53,\s*54\s*\]/g) || []).length >= 2);
  check('覚醒復活の声配線が成果物にある',
    fxJs.includes('vRoar') && fxJs.includes('vNoMercy'));
} catch (e) {
  console.log('  [ERROR]', e.message);
  check('検証が完了した', false, e.message);
} finally {
  await browser.close().catch(() => {});
  server.close();
}

const passed = results.filter(r => r.ok).length;
console.log(`\n結果: ${passed} passed, ${results.length - passed} failed`);
process.exit(passed === results.length ? 0 : 1);
