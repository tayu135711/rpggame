// 周BN 確認: 紋章(9)・トロッコ(16)・封印の松明(17)が場面遷移で残らないこと。
//  PC 1280x720 / スマホ横持ち 740x360 で撮影する。
// 使い方: npm run build のあと node scripts/e2e-audit-bn-gimmick-transition.mjs <出力先>
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.argv[2] || path.join(root, 'e2e-report', 'audit-bn');
fs.mkdirSync(OUT, { recursive: true });
const CHROME = process.env.CHROME_PATH
  || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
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
  page.on('pageerror', (e) => console.log('[pageerror] ' + String(e).slice(0, 200)));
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
    if (await ev(() => typeof reloadCurrentStage === 'function' && !!window.player)) break;
    if (tries > 200) throw new Error('ゲームが読み込めない');
    await sleep(1500);
  }
  const settle = async () => {
    for (let i = 0; i < 30; i++) {
      const st = await ev(() => {
        const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
        const choice = document.querySelector('.quiz-option-btn, .dialogue-choice-btn');
        if (choice && choice.getClientRects().length > 0) choice.click();
        else if (G('dialogueOpen') === true && typeof window.advanceDialogue === 'function') window.advanceDialogue();
        if (G('confirmDialogOpen') === true) document.getElementById('btn-generic-confirm-no')?.click();
        const lb = document.getElementById('btn-login-bonus-close');
        if (lb && lb.getClientRects().length > 0) lb.click();
        if (document.getElementById('daily-notice-modal')?.classList.contains('show')) {
          document.getElementById('btn-daily-notice-ok')?.click();
        }
        return { dlg: G('dialogueOpen') === true, player: !!window.player };
      });
      if (st && st.player && !st.dlg) return true;
      await sleep(600);
    }
    return false;
  };
  const enterStage = async (stageNo) => {
    await ev((n) => {
      const t = document.getElementById('title-screen'); if (t) t.style.display = 'none';
      document.body.classList.remove('title-screen-active');
      if (typeof window.closeTitleScreen === 'function') window.closeTitleScreen();
      try { closeIslandOverlay(); } catch (e) {}
      reloadCurrentStage(n);
    }, stageNo);
    return settle();
  };
  const G = (expr) => ev((e) => { try { return eval(e); } catch (err) { return 'ERR:' + String(err).slice(0, 120); } }, expr);

  // A) ステージ9: 入口アリーナの紋章が決戦アリーナへ残らない
  check('ステージ9に入った', await enterStage(9));
  check('入口アリーナに紋章が3つある', (await G('stage9Crests.length')) === 3);
  await ev(() => { eval('setupStage9Arena')(1); });
  await settle();
  check('決戦アリーナでは紋章が残らない', (await G('stage9Crests.length')) === 0,
    'stage9Crests=' + String(await G('stage9Crests.length')));
  await page.screenshot({ path: path.join(OUT, 'pc-1280x720-stage9-arena.png'), timeout: 180000 });
  await page.setViewportSize({ width: 740, height: 360 });
  await sleep(3000);
  await page.screenshot({ path: path.join(OUT, 'phone-740x360-stage9-arena.png'), timeout: 180000 });
  await page.setViewportSize({ width: 1280, height: 720 });

  // B) ステージ16: 迷宮のトロッコが村へ残らない
  check('ステージ16村に入った', await enterStage(16));
  await ev(() => { eval('setupLateStageFloor1')(16); });
  await settle();
  const nodesInMaze = await G('stage16Nodes.length');
  check('迷宮ではトロッコ経路がある', typeof nodesInMaze === 'number' && nodesInMaze > 0,
    'nodes=' + String(nodesInMaze));
  await ev(() => { eval('setupLateStage')(16); });
  await settle();
  check('村では乗車が解けている', (await G('stage16Ride')) === null);
  check('村では経路・カートが残らない',
    (await G('stage16Nodes.length')) === 0 && (await G('stage16Carts.length')) === 0);
  const posBefore = await ev(() => ({ x: window.player.position.x, z: window.player.position.z }));
  await sleep(3000);
  const posAfter = await ev(() => ({ x: window.player.position.x, z: window.player.position.z }));
  check('村で主人公が旧線路へ同期されない',
    !!posBefore && !!posAfter && Math.hypot(posAfter.x - posBefore.x, posAfter.z - posBefore.z) < 0.5,
    JSON.stringify({ posBefore, posAfter }));
  await page.screenshot({ path: path.join(OUT, 'pc-1280x720-stage16-village.png'), timeout: 180000 });

  // C) ステージ17: 決戦ロードの封印の松明が村へ残らない
  check('ステージ17村に入った', await enterStage(17));
  await ev(() => { eval('setupLateStageFloor1')(17); });
  await settle();
  const torchesOnRoad = await G('stage17SealingTorches.length');
  check('決戦ロードでは封印の松明がある', typeof torchesOnRoad === 'number' && torchesOnRoad > 0,
    'torches=' + String(torchesOnRoad));
  await ev(() => { eval('setupLateStage')(17); });
  await settle();
  check('村では封印の松明が残らない', (await G('stage17SealingTorches.length')) === 0,
    'torches=' + String(await G('stage17SealingTorches.length')));
  await page.screenshot({ path: path.join(OUT, 'pc-1280x720-stage17-village.png'), timeout: 180000 });
  await page.setViewportSize({ width: 740, height: 360 });
  await sleep(3000);
  await page.screenshot({ path: path.join(OUT, 'phone-740x360-stage17-village.png'), timeout: 180000 });
  console.log('  [screenshots] ' + OUT);
} finally {
  if (browser) await browser.close().catch(() => {});
  server.close();
}
console.log(`\n周BN e2e: ${passed} PASS / ${failed} FAIL`);
process.exit(failed ? 1 : 0);
