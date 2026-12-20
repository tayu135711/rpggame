// シャッフルさん・いか商人の撤去確認 (2026/12/20)
//   PC 1280x720 / スマホ横持ち 740x360 でダイヤショップ・食材合成屋を開き、
//   店主がムキムキマンであること・店が使えること・2人の名前が出ないことを実測する。
// 使い方: npm run build のあと node scripts/e2e-remove-shuffle-squid.mjs <出力先>
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.argv[2] || path.join(root, 'e2e-report', 'remove-shuffle-squid');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8979;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.bin': 'application/octet-stream', '.glb': 'model/gltf-binary', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.md': 'text/plain' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/') p = '/index.html';
  const file = path.join(root, 'dist', p);
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/`;
const VPS = [{ name: 'pc', width: 1280, height: 720 }, { name: 'phone', width: 740, height: 360 }];

let browser = null;
const report = {};
try {
  browser = await chromium.launch({
    executablePath: CHROME,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage', '--renderer-process-limit=1', '--js-flags=--max-old-space-size=512', '--disable-extensions', '--mute-audio'],
  });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('[pageerror] ' + String(e).slice(0, 160)));
  const ev = (fn, arg) => page.evaluate(fn, arg).catch((e) => { console.log('[eval-error] ' + String(e).slice(0, 160)); return null; });

  const saveDump = process.env.NO_SAVE ? {} : JSON.parse(fs.readFileSync(path.join(root, '..', '..', 'playthrough-run', 'save-ending.json'), 'utf8'));
  await page.addInitScript((dump) => {
    for (const [k, v] of Object.entries(dump)) { try { localStorage.setItem(k, v); } catch (e) {} }
    try { localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({ renderScale: '0.5', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 0 })); } catch (e) {}
    if (navigator.serviceWorker) {
      navigator.serviceWorker.register = () => Promise.resolve({ scope: location.href, addEventListener() {}, removeEventListener() {}, unregister: () => Promise.resolve(true), update: () => Promise.resolve() });
    }
  }, saveDump);

  await page.goto(BASE, { waitUntil: 'commit', timeout: 120000 }).catch((e) => console.log('[goto] ' + String(e).slice(0, 120)));
  for (let tries = 0; ; tries++) {
    const ready = await ev(() => typeof openDiamondShop === 'function' && typeof openFusionShop === 'function');
    if (ready) break;
    if (tries > 200) throw new Error('ゲームが読み込めない');
    await sleep(1500);
  }
  console.log('[load] ready');
  await ev(() => { window.__origRaf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = () => 0; });
  await ev(() => {
    const t = document.getElementById('title-screen'); if (t) t.style.display = 'none';
    document.body.classList.remove('title-screen-active');
    const b = document.getElementById('boot-loading-screen'); if (b) b.style.display = 'none';
    // 初回紹介・クイズ声かけで止まらないよう既読扱いにし、旧セーブの記録キーも入れて互換を見る
    try {
      storyFlags.seenDiamondShopMerchantIntro = true;
      storyFlags.seenFusionShopMerchantIntro = true;
      storyFlags.squidChatQuizOfferedDay = (typeof getGameDayKey === 'function') ? getGameDayKey() : '9999-12-31';
    } catch (e) {}
  });
  await sleep(1000);

  const closeDialogue = async () => {
    for (let i = 0; i < 20; i++) {
      const done = await ev(() => {
        const choice = document.querySelector('.dialogue-choice-btn');
        if (choice) { choice.click(); return false; }
        if (typeof dialogueOpen !== 'undefined' && dialogueOpen && typeof advanceDialogue === 'function') { advanceDialogue(); return false; }
        return true;
      });
      if (done) break;
      await sleep(300);
    }
  };

  for (const vp of VPS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await sleep(600);

    // ダイヤショップ
    await ev(() => { try { openDiamondShop(); } catch (e) {} });
    await closeDialogue();
    await sleep(1200);
    const diamond = await ev(() => {
      const screen = document.getElementById('diamond-shop-screen');
      const npc = (typeof shopScene !== 'undefined' && shopScene)
        ? shopScene.children.find((c) => c.userData && c.userData.isMukimukiMan) : null;
      const text = document.body.innerText || '';
      return {
        display: screen?.style.display,
        dialogue: document.getElementById('diamond-shop-dialogue')?.textContent || '',
        portraitAlt: document.getElementById('diamond-shop-npc-portrait-img')?.alt || '',
        portraitShown: !!document.getElementById('diamond-shop-npc-portrait-img')?.src,
        mukimukiInScene: !!npc,
        buyButtons: document.querySelectorAll('#diamond-shop-list button').length,
        bannedNameShown: text.includes('シャッフル') || text.includes('イカ商人'),
      };
    });
    console.log(vp.name, 'diamond', JSON.stringify(diamond));
    report[`${vp.name}-diamond`] = diamond;
    await ev(() => { if (window.__origRaf) window.requestAnimationFrame = window.__origRaf; }); await sleep(3500); await page.screenshot({ path: path.join(OUT, `${vp.name}-diamond-shop.png`) }); await ev(() => { window.requestAnimationFrame = () => 0; });
    await ev(() => { try { closeDiamondShop(); } catch (e) {} });
    await sleep(500);

    // 食材合成屋(候補を入れて選べる状態にする)
    await ev(() => {
      try {
        if (typeof box !== 'undefined' && Array.isArray(box) && !box.some((f) => f && f.__auditFake)) {
          const px = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=';
          for (let i = 0; i < 12; i++) box.push({ __auditFake: true, name: '計測なかま' + (i + 1), level: 10 + i, rarity: (i % 5) + 1, equips: {}, _iconUrl: px });
        }
      } catch (e) {}
      try { openFusionShop(); } catch (e) {}
    });
    await closeDialogue();
    await sleep(1200);
    const fusion = await ev(async () => {
      const cells = [...document.querySelectorAll('#fusion-shop-list .fusion-cell')];
      cells[0]?.click();
      await new Promise((r) => setTimeout(r, 300));
      const cells2 = [...document.querySelectorAll('#fusion-shop-list .fusion-cell')];
      cells2[1]?.click();
      await new Promise((r) => setTimeout(r, 300));
      const btn = document.getElementById('btn-fusion-execute');
      const npc = (typeof shopScene !== 'undefined' && shopScene)
        ? shopScene.children.find((c) => c.userData && c.userData.isMukimukiMan) : null;
      const text = document.body.innerText || '';
      return {
        display: document.getElementById('fusion-shop-screen')?.style.display,
        dialogue: document.getElementById('fusion-shop-dialogue')?.textContent || '',
        portraitAlt: document.getElementById('fusion-shop-npc-portrait-img')?.alt || '',
        portraitShown: !!document.getElementById('fusion-shop-npc-portrait-img')?.src,
        mukimukiInScene: !!npc,
        candidateCount: cells.length,
        executeButton: btn?.textContent || '',
        executeDisabled: !!btn?.disabled,
        bannedNameShown: text.includes('シャッフル') || text.includes('イカ商人'),
      };
    });
    console.log(vp.name, 'fusion', JSON.stringify(fusion));
    report[`${vp.name}-fusion`] = fusion;
    await ev(() => { if (window.__origRaf) window.requestAnimationFrame = window.__origRaf; }); await sleep(3500); await page.screenshot({ path: path.join(OUT, `${vp.name}-fusion-shop.png`) }); await ev(() => { window.requestAnimationFrame = () => 0; });
    await ev(() => { try { closeFusionShop(); } catch (e) {} });
    await sleep(500);
  }
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
  console.log('done', OUT);
} finally {
  if (browser) await browser.close().catch(() => {});
  server.close();
}
