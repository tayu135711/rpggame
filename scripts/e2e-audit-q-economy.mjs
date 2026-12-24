// 周Q 確認: ダイヤショップ説明のモード例外と購入上限99こ
//  PC 1280x720 / スマホ横持ち 740x360 でダイヤショップを開き、
//  上限近い在庫では購入ボタンが理由つきで無効化され、直接呼んでも課金されないこと。
// 使い方: npm run build のあと node scripts/e2e-audit-q-economy.mjs <出力先>
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.argv[2] || path.join(root, 'e2e-report', 'audit-q');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8987;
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
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/`;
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
    if (await ev(() => typeof openDiamondShop === 'function')) break;
    if (tries > 200) throw new Error('ゲームが読み込めない');
    await sleep(1500);
  }
  await ev(() => {
    const t = document.getElementById('title-screen'); if (t) t.style.display = 'none';
    document.body.classList.remove('title-screen-active');
    const b = document.getElementById('boot-loading-screen'); if (b) b.style.display = 'none';
    try {
      storyFlags.seenDiamondShopMerchantIntro = true;
      storyFlags.squidChatQuizOfferedDay = (typeof getGameDayKey === 'function') ? getGameDayKey() : '9999-12-31';
      // 上限近い在庫: ブースト97戦ぶん(+3で超過)・保険99こ・香り99回ぶん
      consumables.expBoostBattles = 97;
      consumables.catchInsurance = 99;
      consumables.sweetScent = 99;
      diamonds = 50;
    } catch (e) { console.log(e); }
  });
  await sleep(800);

  for (const vp of [{ name: 'pc', width: 1280, height: 720 }, { name: 'phone', width: 740, height: 360 }]) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await sleep(500);
    await ev(() => { try { openDiamondShop(); } catch (e) {} });
    await sleep(1200);
    const info = await ev(() => {
      const list = document.getElementById('diamond-shop-list');
      const btn = (id) => { const b = document.getElementById(id); return b ? { disabled: b.disabled, text: b.textContent.trim() } : null; };
      return {
        display: document.getElementById('diamond-shop-screen')?.style.display,
        text: list?.innerText || '',
        expBoost: btn('btn-buy-exp-boost'),
        insurance: btn('btn-buy-catch-insurance'),
        scent: btn('btn-buy-sweet-scent'),
      };
    });
    console.log(vp.name, JSON.stringify({ expBoost: info?.expBoost, insurance: info?.insurance, scent: info?.scent }));
    check(`${vp.name}: ダイヤショップが開く`, info?.display === 'block');
    check(`${vp.name}: ブースト説明にモード例外`, (info?.text || '').includes('協力・アリーナ・対戦では減らない'));
    check(`${vp.name}: 保険・香り説明に例外`, (info?.text || '').includes('弁当につめられる戦闘だけ'));
    check(`${vp.name}: 上限近いブーストは理由つき無効`, !!info?.expBoost?.disabled && info.expBoost.text.includes('上限99こまで'), JSON.stringify(info?.expBoost));
    check(`${vp.name}: 上限の保険は理由つき無効`, !!info?.insurance?.disabled && info.insurance.text.includes('上限99こまで'), JSON.stringify(info?.insurance));
    check(`${vp.name}: 上限の香りは理由つき無効`, !!info?.scent?.disabled && info.scent.text.includes('上限99こまで'), JSON.stringify(info?.scent));
    await page.screenshot({ path: path.join(OUT, `${vp.name}-diamond-shop.png`), timeout: 120000, animations: 'disabled' });
    // 直接呼んでも課金・増加しない
    const after = await ev(() => {
      const before = { d: diamonds, exp: consumables.expBoostBattles, ins: consumables.catchInsurance, scent: consumables.sweetScent };
      try { buyExpBoost(); buyCatchInsurance(); buySweetScent(); } catch (e) {}
      return { before, after: { d: diamonds, exp: consumables.expBoostBattles, ins: consumables.catchInsurance, scent: consumables.sweetScent } };
    });
    check(`${vp.name}: 上限購入を直接呼んでも課金・増加なし`,
      JSON.stringify(after?.before) === JSON.stringify(after?.after), JSON.stringify(after));
    await ev(() => { try { closeDiamondShop(); } catch (e) {} });
    await sleep(500);
  }
} finally {
  if (browser) await browser.close();
  server.close();
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
