// 周AI 確認: 店の閉店後確認残留・再会話ループ・99こ/ツケ理由・非常食案内
//  PC 1280x720 / スマホ横持ち 740x360 でダイヤショップ・どうぐや・非常食確認を開く。
// 使い方: npm run build のあと node scripts/e2e-audit-ai-economy.mjs <出力先>
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.argv[2] || path.join(root, 'e2e-report', 'audit-ai');
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.PORT || 0); // 並行点検と衝突しないよう空きポートを使う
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
    if (await ev(() => typeof openDiamondShop === 'function' && typeof openItemShop === 'function')) break;
    if (tries > 200) throw new Error('ゲームが読み込めない');
    await sleep(1500);
  }
  await ev(() => {
    const t = document.getElementById('title-screen'); if (t) t.style.display = 'none';
    document.body.classList.remove('title-screen-active');
    const b = document.getElementById('boot-loading-screen'); if (b) b.style.display = 'none';
    try {
      storyFlags.seenDiamondShopMerchantIntro = true;
      storyFlags.seenItemShopMerchantIntro = true;
      storyFlags.seenSweetPotatoIslandAfterJoin = true;
      storyFlags.squidChatQuizOfferedDay = (typeof getGameDayKey === 'function') ? getGameDayKey() : '9999-12-31';
    } catch (e) { console.log(e); }
  });
  await sleep(800);

  for (const vp of [{ name: 'pc', width: 1280, height: 720 }, { name: 'phone', width: 740, height: 360 }]) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await sleep(500);
    // --- ダイヤショップ: ゴールド優先・香り非消費の説明 + 購入確認を開いたまま閉店 ---
    await ev(() => {
      diamonds = 50; coins = 1000;
      try { STAGES.forEach((s) => { s.unlocked = true; }); } catch (e) {}
      consumables.expBoostBattles = 0; consumables.expBoostGoldBattles = 0;
      consumables.catchInsurance = 0; consumables.catchInsuranceGold = 0; consumables.sweetScent = 0;
      openDiamondShop();
    });
    await sleep(1000);
    const dtext = await ev(() => document.getElementById('diamond-shop-list')?.textContent || '');
    check(`${vp.name}: ゴールド優先の説明`, dtext.includes('ゴールドが先に減る') && dtext.includes('ゴールドがあるときは先にゴールドを聞く'));
    check(`${vp.name}: あまい香りの投げなおし非消費の説明`, dtext.includes('もういっかい！の投げなおしでは減らない'));
    await page.screenshot({ path: path.join(OUT, `${vp.name}-diamond-shop.png`), timeout: 120000, animations: 'disabled' });
    await ev(() => document.getElementById('btn-buy-exp-boost')?.click());
    await sleep(400);
    const confirmShown = await ev(() => document.getElementById('generic-confirm-panel')?.style.display);
    check(`${vp.name}: ダイヤ購入確認が開く`, confirmShown === 'block', String(confirmShown));
    await page.click('#btn-diamond-shop-exit', { timeout: 10000 }).catch((e) => console.log('[exit-click] ' + String(e).slice(0, 120)));
    await sleep(600);
    const afterClose = await ev(() => ({
      confirm: document.getElementById('generic-confirm-panel')?.style.display,
      shop: document.getElementById('diamond-shop-screen')?.style.display,
      diamonds,
      exp: consumables.expBoostBattles,
    }));
    check(`${vp.name}: 閉店で購入確認が消え課金・増加なし`,
      afterClose?.confirm === 'none' && afterClose?.shop === 'none'
      && afterClose?.diamonds === 50 && afterClose?.exp === 0, JSON.stringify(afterClose));

    // --- どうぐや: きずぐすり99こ+借金で理由は上限99こ / 閉店後に再会話しない ---
    await ev(() => {
      coins = -100; consumables.potion = 99;
      if (typeof islandPlayer !== 'undefined' && islandPlayer?.position) {
        islandPlayer.position.x = 6.5; islandPlayer.position.z = -2.6;
      }
      openItemShop();
    });
    await sleep(800);
    await ev(() => document.getElementById('btn-item-shop-entry-buy')?.click());
    await sleep(600);
    const itext = await ev(() => document.getElementById('item-shop-list')?.textContent || '');
    check(`${vp.name}: 99こ+借金の理由は上限99こ`, itext.includes('上限99こ') && !itext.includes('ツケ上限'), itext.slice(0, 200));
    const geom = await ev(() => {
      const r = (el) => el ? { x: Math.round(el.getBoundingClientRect().x), y: Math.round(el.getBoundingClientRect().y), w: Math.round(el.getBoundingClientRect().width), h: Math.round(el.getBoundingClientRect().height) } : null;
      return { panel: r(document.getElementById('shop-list-panel')), list: r(document.getElementById('item-shop-list')),
        split: r(document.querySelector('.shop-split-layout')), rows: r(document.querySelector('.shop-rows')),
        firstRow: r(document.querySelector('.shop-rows .shop-item-row')), pager: r(document.querySelector('.shop-pager')) };
    });
    console.log(vp.name, 'item-shop geometry', JSON.stringify(geom));
    check(`${vp.name}: どうぐや一覧が全幅で商品名が潰れない`,
      !!geom && geom.split.w > geom.panel.w * 0.8 && geom.firstRow.w > 180 && geom.firstRow.h < 160 && geom.pager.y + geom.pager.h <= geom.panel.y + geom.panel.h + 2, JSON.stringify(geom));
    await page.screenshot({ path: path.join(OUT, `${vp.name}-item-shop.png`), timeout: 120000, animations: 'disabled' });
    await page.click('#btn-shop-exit', { timeout: 10000 }).catch((e) => console.log('[exit-click] ' + String(e).slice(0, 120)));
    await sleep(2200); // 閉店クールダウン1.5秒を過ぎても入店確認が出直さない
    const reopened = await ev(() => document.getElementById('generic-confirm-panel')?.style.display);
    check(`${vp.name}: 閉店後にその場で入店確認が出直さない`, reopened === 'none', String(reopened));

    // --- 非常食: 借金時の悪循環案内 ---
    await ev(() => {
      coins = -100;
      try { box = []; } catch (e) { if (Array.isArray(box)) box.length = 0; }
      if (typeof startStomachEmptyGuidance === 'function') startStomachEmptyGuidance();
    });
    await sleep(600);
    const etext = await ev(() => document.getElementById('generic-confirm-message')?.innerText || '');
    check(`${vp.name}: 非常食確認に薬ツケ上限の案内`,
      etext.includes('借金が増えると、きずぐすりのツケも上限で買えなくなるよ'), etext);
    await page.screenshot({ path: path.join(OUT, `${vp.name}-emergency-food.png`), timeout: 120000, animations: 'disabled' });
    await ev(() => document.getElementById('btn-generic-confirm-no')?.click());
    await sleep(400);
  }
} finally {
  if (browser) await browser.close();
  server.close();
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
