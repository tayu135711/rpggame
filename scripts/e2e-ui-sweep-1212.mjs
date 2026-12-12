// e2e-ui-sweep-1212.mjs — 全クリ前夜の画面点検 (2026/12/12)
// ステージ選択・店・料理・図鑑・パーティを PC/スマホ横持ちで開き、
// 横はみ出しと「とじる」到達性、直近公開分の目印を実測する。
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.join(root, '..', 'dist');
const outDir = path.join(root, '..', 'e2e-report', 'ui-sweep-1212');
fs.mkdirSync(outDir, { recursive: true });
const save = JSON.parse(fs.readFileSync('/home/hatch/workspace/playthrough-run/save-ending.json', 'utf8'));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.bin': 'application/octet-stream', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  const f = path.join(distDir, p);
  fs.readFile(f, (err, data) => {
    if (err) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
    res.end(data);
  });
});
await new Promise(r => server.listen(0, r));
const base = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({
  executablePath: process.env.HOME + '/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell',
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage', '--renderer-process-limit=1'],
});
const results = { checks: {} };
let failures = 0;
const check = (name, ok, extra) => { results.checks[name] = { ok, extra }; if (!ok) failures++; console.log(name, ok ? 'OK' : 'NG', JSON.stringify(extra)); };

async function boot(viewport) {
  const page = await browser.newPage({ viewport });
  await page.route('**fonts.googleapis.com**', r => r.abort());
  await page.route('**fonts.gstatic.com**', r => r.abort());
  await page.addInitScript((inner) => {
    localStorage.setItem('capture-rpg-graphics-v1', 'low');
    localStorage.setItem('capture_rpg_save_v1', inner);
    Object.defineProperty(navigator, 'serviceWorker', { value: { register: () => Promise.resolve({}), addEventListener: () => {}, getRegistration: () => Promise.resolve(undefined) } });
  }, save.capture_rpg_save_v1);
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof isGameFullyLoaded === 'function' && isGameFullyLoaded(), null, { timeout: 300000, polling: 500 });
  await page.evaluate(() => document.getElementById('btn-title-continue').click());
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    if (typeof dialogueQueue !== 'undefined') dialogueQueue.length = 0;
    dialogueOpen = false;
    const dlg = document.getElementById('dialogue-box');
    if (dlg) dlg.style.display = 'none';
  });
  return page;
}

const measure = () => {
  const vw = window.innerWidth, vh = window.innerHeight;
  const bad = [];
  document.querySelectorAll('button, .modal-box, .game-screen > *').forEach(el => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return;
    const st = getComputedStyle(el);
    if (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0') return;
    if (r.left < -2 || r.right > vw + 2) bad.push({ id: el.id || el.className.toString().slice(0, 40), left: Math.round(r.left), right: Math.round(r.right) });
  });
  const closeBtns = [...document.querySelectorAll('button')].filter(b => /とじる|閉じる|もどる|でる/.test(b.textContent) && b.getBoundingClientRect().width > 0 && getComputedStyle(b).display !== 'none');
  const closeInView = closeBtns.some(b => { const r = b.getBoundingClientRect(); return r.top >= 0 && r.bottom <= vh && r.left >= 0 && r.right <= vw; });
  return { vw, vh, overflow: bad.slice(0, 5), overflowCount: bad.length, closeInView };
};

for (const [label, viewport] of [['pc', { width: 1280, height: 720 }], ['phone', { width: 740, height: 360 }]]) {
  const page = await boot(viewport);
  const screens = [
    ['stage-select', () => { openStageSelectScreen(); }],
    ['party', () => { document.getElementById('btn-open-party').click(); }],
    ['dex', () => { document.getElementById('btn-open-dex').click(); }],
    ['cooking', () => { document.getElementById('btn-open-cooking').click(); }],
    ['shop', () => { renderItemShopList(); shopScreenEl.style.display = 'block'; }],
  ];
  for (const [name, open] of screens) {
    await page.evaluate(open).catch(e => console.log(label, name, 'open-error', String(e).slice(0, 120)));
    await page.waitForTimeout(900);
    const m = await page.evaluate(measure);
    check(`${label}-${name}`, m.overflowCount === 0 && m.closeInView, m);
    // 次の画面へ行く前に閉じる系を押す/隠す
    await page.evaluate(() => {
      document.querySelectorAll('.modal-overlay, .game-screen').forEach(el => { if (el.id !== 'island-screen') el.style.display = 'none'; });
      const isl = document.getElementById('island-screen');
      if (isl) isl.style.display = 'block';
    });
    await page.waitForTimeout(400);
  }
  if (label === 'pc') {
    const markers = await page.evaluate(() => {
      const out = {};
      // 村の店・対戦画面の重なり順
      out.pvpZ = getComputedStyle(document.getElementById('pvp-room-overlay')).zIndex;
      // 会話ボックスの中央寄せ指定
      const dlg = document.getElementById('dialogue-box');
      out.dialogueTranslate = getComputedStyle(dlg).translate;
      // みはらし台が家具一覧に残っていない
      out.lookoutInFurniture = (typeof FURNITURE_DEFS !== 'undefined' ? FURNITURE_DEFS : []).some(f => /みはらし/.test(f.name || ''));
      out.furnitureCount = (typeof FURNITURE_DEFS !== 'undefined' ? FURNITURE_DEFS : []).length;
      // つぎの目的バナーの要素
      out.objectiveBanner = !!document.querySelector('[id*="objective"], [class*="objective"]');
      return out;
    });
    check('markers', markers.pvpZ === '52' && markers.dialogueTranslate.includes('-50%') && !markers.lookoutInFurniture, markers);
  }
  await page.close();
}

fs.writeFileSync(path.join(outDir, 'results.json'), JSON.stringify(results, null, 2));
console.log(`DONE failures=${failures}`);
await browser.close();
server.close();
process.exit(failures ? 1 : 0);
