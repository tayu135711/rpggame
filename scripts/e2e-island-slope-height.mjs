// 島のみはらし台スロープの高さ追従の確認 (2026/12/11 実機指摘: 斜めの板に主人公がめり込む)
//   固定のみはらし台(中心 (-12.8, 0)、スロープは島の中心側=+x)で、
//   スロープを登って床に立てること、板の横からは入れないこと、床の縁からは落ちないことを実測する。
// 使い方: npm run build のあと node scripts/e2e-island-slope-height.mjs <出力先>
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.argv[2] || path.join(root, 'e2e-report', 'island-slope-height');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8979;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/`;

let browser = null;
const report = {};
try {
  {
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
  }
  browser = await chromium.launch({
    executablePath: CHROME,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage', '--renderer-process-limit=1', '--js-flags=--max-old-space-size=512', '--disable-extensions', '--mute-audio'],
  });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('[pageerror] ' + String(e).slice(0, 160)));
  let browserDead = false;
  const ev = (fn, arg) => Promise.race([
    page.evaluate(fn, arg).catch((e) => {
      if (String(e).includes('has been closed') || String(e).includes('crashed')) browserDead = true;
      console.log('[eval-error] ' + String(e).slice(0, 160)); return null;
    }),
    sleep(300000).then(() => null),
  ]);

  const saveDump = JSON.parse(fs.readFileSync(path.join(root, '..', '..', 'playthrough-run', 'save-ending.json'), 'utf8'));
  await page.addInitScript((dump) => {
    for (const [k, v] of Object.entries(dump)) { try { localStorage.setItem(k, v); } catch (e) {} }
    try { localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({ renderScale: '0.5', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 0 })); } catch (e) {}
    if (navigator.serviceWorker) {
      navigator.serviceWorker.register = () => Promise.resolve({ scope: location.href, addEventListener() {}, removeEventListener() {}, unregister: () => Promise.resolve(true), update: () => Promise.resolve() });
    }
  }, saveDump);

  await page.goto(BASE, { waitUntil: 'commit', timeout: 300000 }).catch((e) => console.log('[goto] ' + String(e).slice(0, 120)));
  {
    let tries = 0;
    for (;;) {
      const ready = await ev(() => typeof openIslandOverlay === 'function' && typeof updateIslandPlayer === 'function');
      if (ready) break;
      if (browserDead) throw new Error('ブラウザが終了した');
      if (++tries > 200) throw new Error('ゲームが読み込めない');
      if (tries % 10 === 0) console.log('[load] waiting tries=' + tries);
      await sleep(1500);
    }
    console.log('[load] ready');
  }
  // セーブを読み込んで島の半径(フェーズC)を反映させるため「つづきから」で開始する
  await ev(() => { document.getElementById('title-tap-start')?.click(); });
  await sleep(1500);
  await ev(() => { document.getElementById('btn-title-continue')?.click(); });
  {
    let tries = 0;
    for (;;) {
      const state = await ev(() => ({
        radius: typeof getCurrentIslandRadius === 'function' ? getCurrentIslandRadius() : null,
        islandOpen: typeof islandOverlayOpen !== 'undefined' ? !!islandOverlayOpen : false,
      }));
      if (state && state.radius >= 13.4) break;
      if (browserDead) throw new Error('ブラウザが終了した');
      if (++tries > 120) throw new Error('セーブ読み込みで島が広がらない: ' + JSON.stringify(state));
      if (tries % 10 === 0) console.log('[start] waiting tries=' + tries + ' ' + JSON.stringify(state));
      await sleep(1500);
    }
    console.log('[start] island radius ready');
  }
  await sleep(1500);

  const cdp = await ctx.newCDPSession(page);
  const shot = async (name) => {
    try {
      await ev(() => { document.getAnimations().forEach((a) => { try { a.finish(); } catch (e) {} }); });
      await sleep(2500);
      const { data } = await Promise.race([
        cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: false }),
        sleep(300000).then(() => { throw new Error('capture timeout'); }),
      ]);
      fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(data, 'base64'));
    } catch (e) { console.log('  [shot-skip] ' + name + ': ' + String(e).slice(0, 120)); }
  };

  const closeDialogue = async () => {
    for (let i = 0; i < 240; i++) {
      const done = await ev(() => {
        const choice = document.querySelector('.dialogue-choice-btn');
        if (choice) { choice.click(); return false; }
        if (typeof dialogueOpen !== 'undefined' && dialogueOpen && typeof advanceDialogue === 'function') { advanceDialogue(); return false; }
        const modalBtn = [...document.querySelectorAll('.modal-overlay button, .modal-box button')]
          .find((b) => b.offsetParent !== null && /うけとる|とじる|OK|はい/.test(b.textContent || ''));
        if (modalBtn) { modalBtn.click(); return false; }
        const queueLen = (typeof dialogueQueue !== 'undefined' && dialogueQueue) ? dialogueQueue.length : 0;
        return queueLen === 0;
      });
      if (done) break;
      await sleep(150);
    }
  };

  await sleep(2000);
  await closeDialogue();
  // 残った会話・モーダルを閉じ切って歩ける状態にする
  await ev(() => {
    try { dialogueQueue.length = 0; } catch (e) {}
    if (typeof dialogueOpen !== 'undefined') dialogueOpen = false;
    const b = document.getElementById('dialogue-box'); if (b) b.style.display = 'none';
    document.querySelectorAll('.modal-overlay').forEach((m) => { m.style.display = 'none'; m.classList.remove('show'); });
    if (typeof closeConfirmDialog === 'function') closeConfirmDialog();
  });
  await sleep(2000);
  await closeDialogue();
  await ev(() => {
    try { dialogueQueue.length = 0; } catch (e) {}
    if (typeof dialogueOpen !== 'undefined') dialogueOpen = false;
    const b = document.getElementById('dialogue-box'); if (b) b.style.display = 'none';
    document.querySelectorAll('.modal-overlay').forEach((m) => { m.style.display = 'none'; m.classList.remove('show'); });
  });
  await sleep(1000);
  report.state = await ev(() => ({
    menuOpen: typeof isIslandMenuOpen === 'function' ? isIslandMenuOpen() : null,
    dialogueOpen: typeof dialogueOpen !== 'undefined' ? dialogueOpen : null,
    cutscene: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
    overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
  }));
  console.log('state: ' + JSON.stringify(report.state));

  // 歩ける面の登録状態と高さの実測
  report.heights = await ev(() => {
    const h = (x, z) => (typeof window.getIslandGroundHeightAt === 'function' ? window.getIslandGroundHeightAt(x, z) : null);
    return {
      floorCenter: h(-12.8, 0),
      slopeMid: h(-12.8 + 2.3, 0),
      slopeBottom: h(-12.8 + 3.25, 0),
      besideSlope: h(-12.8 + 2.3, -1.2),
      plaza: h(0, 12.6),
      ground: h(0, 3.6),
      radius: typeof getCurrentIslandRadius === 'function' ? getCurrentIslandRadius() : null,
    };
  });
  console.log('heights: ' + JSON.stringify(report.heights));

  const walk = (setup) => ev((s) => {
    const p = islandPlayer;
    p.position.set(s.x, 0, s.z);
    p.rotation.y = s.rotY || 0;
    smoothIslandMoveX = 0; smoothIslandMoveZ = 0;
    for (const k of ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright']) keys[k] = false;
    if (s.key) keys[s.key] = true;
    let maxY = 0;
    for (let i = 0; i < (s.frames || 240); i++) {
      updateIslandPlayer(1 / 30);
      if (p.position.y > maxY) maxY = p.position.y;
    }
    if (s.key) keys[s.key] = false;
    smoothIslandMoveX = 0; smoothIslandMoveZ = 0;
    for (let i = 0; i < 30; i++) updateIslandPlayer(1 / 30);
    if (typeof followIslandCamera === 'function') followIslandCamera(true);
    return { x: p.position.x, y: p.position.y, z: p.position.z, maxY };
  }, setup);

  // 1) スロープ下(-9.45, 0)から床向き(-x = aキー)へ登る
  report.climb = await walk({ x: -9.45, z: 0, key: 'a', frames: 300, rotY: -Math.PI / 2 });
  console.log('climb: ' + JSON.stringify(report.climb));
  await shot('lookout-on-floor');

  // 2) スロープ中ほどに立たせる(めり込みの見え方)
  report.slopeStand = await walk({ x: -12.8 + 2.3, z: 0, key: null, frames: 10, rotY: -Math.PI / 2 });
  console.log('slopeStand: ' + JSON.stringify(report.slopeStand));
  await shot('lookout-on-slope');

  // 3) 板の横(local lx=1.2, lz=2.0 → world (-10.8, -1.2))から板へ歩く(+z = sキー)
  report.sideEntry = await walk({ x: -10.8, z: -1.2, key: 's', frames: 240, rotY: 0 });
  console.log('sideEntry: ' + JSON.stringify(report.sideEntry));

  // 4) 床の上から海側(-x = aキー)へ歩く(手すりで止まるか)
  report.floorEdge = await walk({ x: -12.8, z: 0, key: 'a', frames: 240, rotY: -Math.PI / 2 });
  console.log('floorEdge: ' + JSON.stringify(report.floorEdge));

  // 5) 感謝の広場の台座の上
  report.plazaStand = await walk({ x: 0.8, z: 12.6, key: null, frames: 10, rotY: Math.PI });
  console.log('plazaStand: ' + JSON.stringify(report.plazaStand));
  await shot('plaza-on-base');

  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
  console.log('DONE');
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
