// タケオ追加録音(42行)の組み込み確認。
// 実行: node scripts/e2e-takeo-voice-extra-check.mjs
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const CHROME = process.env.CHROME_PATH
  || path.join(process.env.HOME, '.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell');
const PORT = 8998;

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.mp3': 'audio/mpeg', '.bin': 'application/octet-stream', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent(req.url.split('?')[0]);
  const file = path.join(dist, urlPath === '/' ? 'index.html' : urlPath);
  if (!file.startsWith(dist) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise(r => server.listen(PORT, r));

let passed = 0, failed = 0;
function check(name, ok, detail = '') {
  if (ok) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? ' — ' + detail : ''}`); }
}
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.on('pageerror', () => {});
await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});

async function evT(fn, arg = null, timeout = 30000) {
  return Promise.race([
    page.evaluate(fn, arg).catch(() => null),
    sleep(timeout).then(() => null),
  ]);
}
async function waitFor(fn, label, timeout = 120000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if (await fn()) return true;
    await sleep(1500);
  }
  throw new Error('待機タイムアウト: ' + label);
}

await waitFor(async () => {
  const st = await evT(() => typeof window.playTakeoVoice + '/' + document.readyState);
  return st && st.startsWith('function/');
}, '読み込み', 180000);

// 新規行の再生確認(代表: 005撮り直し、147オープニング、151クイズ、166つりざお、176ボスラッシュ)
for (const id of ['takeo_005', 'takeo_147', 'takeo_151', 'takeo_166', 'takeo_176', 'takeo_075']) {
  let r = null;
  for (let attempt = 0; attempt < 3 && !r; attempt++) {
  r = await evT(async (tid) => {
    window.playTakeoVoice(tid);
    await new Promise(r => setTimeout(r, 600));
    const st = window.__takeoVoiceState || null;
    return st ? { playing: st.playing, currentId: st.currentId } : { playing: null };
  }, id, 30000);
  if (!r) await sleep(2000);
  }
  console.log(`  ${id}:`, JSON.stringify(r));
  check(`${id} が再生される`, !!r && r.playing === true && r.currentId === id);
  await evT(() => { if (window.stopTakeoVoice) window.stopTakeoVoice(); });
}

// 除外行(084)は無音のまま
const ex = await evT(async () => {
  window.playTakeoVoice('takeo_084');
  await new Promise(r => setTimeout(r, 400));
  const st = window.__takeoVoiceState || null;
  return st ? { playing: st.playing, currentId: st.currentId } : null;
}, null, 30000);
check('除外行(takeo_084)は無音のまま', !!ex && ex.playing === false);

// 音声ファイルの配信確認
const ids = ['takeo_005','takeo_006','takeo_011','takeo_012','takeo_048','takeo_054','takeo_065','takeo_066','takeo_072','takeo_075','takeo_110','takeo_126'];
for (let i = 147; i <= 176; i++) ids.push('takeo_' + i);
const statuses = {};
for (const id of ids) {
  const res = await fetch(`http://localhost:${PORT}/audio/voice/takeo/${id}.mp3`, { method: 'HEAD' }).catch(() => null);
  statuses[id] = res ? res.status : 0;
}
const bad = ids.filter(id => statuses[id] !== 200);
check('追加録音42行の音声ファイルが配信されている', bad.length === 0, 'NG: ' + bad.join(','));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
await browser.close();
server.close();
process.exit(failed > 0 ? 1 : 0);
