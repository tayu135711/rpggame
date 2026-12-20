#!/usr/bin/env node
/* わたあめおばけ(ステージ16ボス)実画面撮影 2026/12/19。
   フィールド/ボス会話/戦闘を PC 1280x720・スマホ横持ち 740x360/740x300 で撮る。
   使い方: npm run build && OUT_DIR=... node scripts/e2e-wataame-scene-1219.mjs [before|after]
   npm test には含めない(ブラウザが必要なため)。起動手順は e2e-boss-dialogue-view と同じ。 */
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const PHASE = process.argv[2] || 'after';
const OUT = process.env.OUT_DIR ? path.resolve(process.env.OUT_DIR)
  : path.join(ROOT, 'e2e-report', 'wataame-scene-1219', PHASE);

let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch { console.error('playwright-core が見つかりません。'); process.exit(2); }
if (!existsSync(path.join(DIST, 'index.html'))) { console.error('dist/ がありません。先に npm run build を実行してください。'); process.exit(2); }

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.bin': 'application/octet-stream' };
const server = createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.normalize(path.join(DIST, p));
    if (!file.startsWith(DIST)) { res.writeHead(403).end(); return; }
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' }).end(data);
  } catch { res.writeHead(404).end('not found'); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/`;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
function evT(page, fn, arg, ms = 300000) {
  return Promise.race([page.evaluate(fn, arg), sleep(ms).then(() => { throw new Error(`evaluate timeout (${ms}ms)`); })]);
}
const metrics = { phase: PHASE, runs: [] };
await mkdir(OUT, { recursive: true });

let browser = null;
for (let attempt = 0; attempt < 4 && !browser; attempt++) {
  try {
    browser = await chromium.launch({
      headless: !process.env.E2E_HEADED,
      executablePath: process.env.E2E_CHROMIUM_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`,
      timeout: 600000,
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage', '--renderer-process-limit=1', '--autoplay-policy=no-user-gesture-required'],
    });
  } catch (e) { console.error(`chromium launch failed (${attempt + 1}): ${String(e.message || e).slice(0, 200)}`); await sleep(10000); }
}
if (!browser) { console.error('chromium を起動できませんでした'); process.exit(2); }

async function bootToIsland(page) {
  // 実績のある起動手順(e2e-allout-scope-ui と同じ): SWを止め、描画を軽くし、
  // 後読みスクリプトがそろってからタイトルを操作する
  const ev = (fn, arg) => evT(page, fn, arg);
  await page.route('**/sw.js', (r) => r.abort()).catch(() => {});
  await page.route('https://fonts.googleapis.com/**', (r) => r.abort()).catch(() => {});
  await page.route('https://fonts.gstatic.com/**', (r) => r.abort()).catch(() => {});
  await page.addInitScript(() => {
    try {
      localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({
        renderScale: '0.5', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 30,
        showFps: false, shake: 'off', flash: 'off', hitStop: 'off', cinema: 'off',
        textSpeed: 'instant', textSize: 'normal', cameraDistance: 'normal',
      }));
    } catch (e) {}
    try {
      Object.defineProperty(navigator, 'serviceWorker', {
        value: { register: () => Promise.resolve({ update: () => Promise.resolve(), addEventListener: () => {} }), addEventListener: () => {}, controller: null },
      });
    } catch (e) {}
  });
  console.log('  [boot] goto title');
  await page.goto(BASE + 'index.html', { waitUntil: 'domcontentloaded', timeout: 180000 });
  {
    const t0 = Date.now();
    for (;;) {
      const ok = await ev(() => typeof window.isGameFullyLoaded !== 'function' || window.isGameFullyLoaded()).catch(() => false);
      if (ok) break;
      if (Date.now() - t0 > 600000) throw new Error('後読みスクリプトがそろわない');
      await sleep(1000);
    }
  }
  console.log('  [boot] fully loaded');
  // タイトルは「タップしてスタート」のあとにメニューが出る
  {
    const t0 = Date.now();
    for (;;) {
      const st = await ev(() => {
        const b = document.getElementById('btn-title-new');
        const r = b?.getBoundingClientRect();
        return { ready: !!b && !!r && r.width > 0 && r.height > 0 && getComputedStyle(b).display !== 'none' && getComputedStyle(b).visibility !== 'hidden' };
      }).catch(() => ({ ready: false }));
      if (st.ready) break;
      if (Date.now() - t0 > 300000) throw new Error('#btn-title-new が出ない');
      const vp = page.viewportSize() || { width: 1280, height: 720 };
      await page.mouse.click(vp.width / 2, vp.height / 2).catch(() => {});
      await sleep(700);
    }
  }
  console.log('  [boot] title menu ready, click new');
  await ev(() => document.getElementById('btn-title-new').click());
  for (let i = 0; i < 720; i++) {
    const st = await ev(() => {
      const start = document.getElementById('btn-appearance-start');
      const rect = start?.getBoundingClientRect();
      return {
        confirm: window.confirmDialogOpen === true,
        startReady: !!start && !!rect && rect.width > 0 && rect.height > 0 && getComputedStyle(start).display !== 'none',
      };
    }).catch(() => ({ confirm: false, startReady: false }));
    if (st.startReady) break;
    if (st.confirm) await ev(() => document.getElementById('btn-generic-confirm-yes')?.click()).catch(() => {});
    await sleep(500);
  }
  console.log('  [boot] appearance ready, click start');
  await ev(() => {
    const input = document.getElementById('appearance-name-input');
    if (input) input.value = 'てすと';
    document.getElementById('btn-appearance-start').click();
  });
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > 900000) throw new Error('島で動けるようにならない');
    const s = await ev(() => ({
      cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
      overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
      nameModal: (() => { const el = document.getElementById('name-input-modal'); return !!el && (el.classList.contains('show') || getComputedStyle(el).display !== 'none'); })(),
      confirm: window.confirmDialogOpen === true,
      quiz: (() => { const q = document.getElementById('shrine-quiz-modal'); return !!q && getComputedStyle(q).display !== 'none'; })(),
      title: typeof titleScreenOpen !== 'undefined' ? titleScreenOpen : null,
    })).catch(() => null);
    if (!s) { await sleep(500); continue; }
    if (s.confirm) { await ev(() => document.getElementById('btn-generic-confirm-yes')?.click()).catch(() => {}); await sleep(400); continue; }
    if (s.quiz) {
      await ev(() => {
        const next = document.getElementById('btn-shrine-quiz-next');
        if (next && next.style.display !== 'none') { next.click(); return; }
        document.querySelector('#shrine-quiz-options button')?.click();
      }).catch(() => {});
      await sleep(400); continue;
    }
    if (s.nameModal) {
      await ev(() => { const i = document.getElementById('player-name-input'); if (i) i.value = 'てすと'; document.getElementById('name-confirm-btn')?.click(); }).catch(() => {});
      await sleep(400); continue;
    }
    if (s.dlg) { await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {}); await sleep(150); continue; }
    if (!s.cut && s.island && s.overlay && s.title === false) break;
    await sleep(400);
  }
  await sleep(900);
  await ev(() => { document.querySelector('#login-bonus-modal .modal-close, #btn-login-bonus-close')?.click(); }).catch(() => {});
  await sleep(400);
  console.log('  [boot] island ready');
}

async function shot(page, file) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const cdp = await page.context().newCDPSession(page);
      const r = await Promise.race([
        cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }),
        sleep(240000).then(() => { throw new Error('cdp screenshot timeout'); }),
      ]);
      const buf = Buffer.from(r.data, 'base64');
      if (buf.length > 8000) { await writeFile(file, buf); return true; }
    } catch (e) { console.log(`shot fail (${attempt + 1}): ${String(e.message || e).slice(0, 160)}`); }
    await sleep(1000);
  }
  return false;
}

const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log(`[pageerror] ${String(e).slice(0, 240)}`));
await bootToIsland(page);
console.log('booted');
await evT(page, () => {
  storyFlags.seenTakeoIslandTutorial = true;
  storyFlags.metTakeo = true;
  storyFlags.drawnFirstAlly = true;
  if (typeof closeIslandOverlay === 'function') closeIslandOverlay();
  document.querySelectorAll('.modal-overlay, .game-modal').forEach((el) => { if (el instanceof HTMLElement) el.style.display = 'none'; });
});
await sleep(600);
// ステージ16ボスの間(わたあめおばけ)。素材読み込みを待つ
await evT(page, async () => {
  if (window.loadFoodMonsterAsset) await window.loadFoodMonsterAsset('cuteGhost');
  delete storyFlags.seenBossIntro_stage16;
  setupLateStageBossArena(16);
});
await sleep(2500);
async function drain(maxMs = 30000) {
  const t0 = Date.now();
  while (Date.now() - t0 < maxMs) {
    const st = await evT(page, () => ({
      dlg: (typeof dialogueOpen !== 'undefined' && dialogueOpen) || false,
      choice: !!document.querySelector('.dialogue-choice-btn'),
    })).catch(() => null);
    if (!st || (!st.dlg && !st.choice)) return;
    if (st.choice) await evT(page, () => document.querySelector('.dialogue-choice-btn')?.click()).catch(() => {});
    else await evT(page, () => { if (typeof advanceDialogue === 'function') advanceDialogue(); }).catch(() => {});
    await sleep(300);
  }
}
await drain();
await evT(page, () => { const d = document.getElementById('dialogue-box'); if (d) d.style.display = 'none'; });
await sleep(1000);
await shot(page, path.join(OUT, `${PHASE}-field-pc.png`));
console.log('field-pc');
// ボスへ近づいて会話を開く
await evT(page, () => {
  const boss = (typeof enemies !== 'undefined') ? enemies.find((e) => e.isBoss && e.alive) || enemies[0] : null;
  if (boss && boss.mesh && typeof player !== 'undefined' && player) {
    player.position.set(boss.mesh.position.x, 0, boss.mesh.position.z + 2.2);
    player.rotation.y = Math.PI;
  }
});
await sleep(3000);
await shot(page, path.join(OUT, `${PHASE}-dialogue-pc.png`));
console.log('dialogue-pc');
await page.setViewportSize({ width: 740, height: 360 });
await sleep(1500);
await shot(page, path.join(OUT, `${PHASE}-dialogue-phone.png`));
await page.setViewportSize({ width: 740, height: 300 });
await sleep(1200);
await shot(page, path.join(OUT, `${PHASE}-dialogue-phone300.png`));
console.log('dialogue-phone');
// 会話を送って戦闘へ
for (let i = 0; i < 80; i++) {
  const st = await evT(page, () => ({
    dlg: (typeof dialogueOpen !== 'undefined' && dialogueOpen) || false,
    battle: (typeof battleState !== 'undefined' && !!battleState),
    choice: !!document.querySelector('.dialogue-choice-btn'),
    ready: (() => { const b = document.getElementById('btn-normal-atk'); return !!b && b.offsetParent !== null && !b.disabled; })(),
  })).catch(() => null);
  if (st && st.battle && !st.dlg && st.ready) break;
  if (st && st.choice) await evT(page, () => document.querySelector('.dialogue-choice-btn')?.click()).catch(() => {});
  else if (st && st.dlg) await evT(page, () => { if (typeof advanceDialogue === 'function') advanceDialogue(); }).catch(() => {});
  else if (st && !st.battle) {
    await evT(page, () => {
      const boss = (typeof enemies !== 'undefined') ? enemies.find((e) => e.isBoss && e.alive) || enemies[0] : null;
      if (boss && typeof startBattle === 'function') startBattle(boss);
    }).catch(() => {});
  }
  await sleep(600);
}
await page.setViewportSize({ width: 1280, height: 720 });
await sleep(3000);
await shot(page, path.join(OUT, `${PHASE}-battle-pc.png`));
console.log('battle-pc');
await page.setViewportSize({ width: 740, height: 360 });
await sleep(1800);
await shot(page, path.join(OUT, `${PHASE}-battle-phone.png`));
await page.setViewportSize({ width: 740, height: 300 });
await sleep(1200);
await shot(page, path.join(OUT, `${PHASE}-battle-phone300.png`));
console.log('DONE', PHASE);
await browser.close();
server.close();
