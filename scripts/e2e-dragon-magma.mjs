// 裏ボス龍のマグママップ見た目確認 (2026/12/16): 赤いゲートの先(フィールド)と
// 龍戦の戦闘背景を PC 1280x720 / スマホ横持ち 740x360 で撮影し、描画負荷を測る。
// 使い方: npm run build 後、OUT_DIR=... LABEL=after node scripts/e2e-dragon-magma.mjs
// npm test には含めない(ブラウザが必要なため)。
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8997;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
const OUT = process.env.OUT_DIR || `${process.env.HOME}/workspace/dragon-magma-evidence`;
const LABEL = process.env.LABEL || 'shot';
fs.mkdirSync(OUT, { recursive: true });
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/index.html`;
const probe = () => new Promise((resolve) => {
  const req = http.get(BASE, (res) => { res.resume(); resolve(res.statusCode === 200); });
  req.on('error', () => resolve(false));
  req.setTimeout(3000, () => { req.destroy(); resolve(false); });
});
for (let i = 0; i < 120; i++) { if (await probe()) break; await sleep(500); }
const browser = await chromium.launch({ headless: true, executablePath: CHROME, args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', (e) => console.log('[pageerror] ' + String(e).slice(0, 300)));
await page.addInitScript(() => {
  try {
    localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({
      renderScale: '0.5', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 30,
      showFps: false, shake: 'off', flash: 'off', hitStop: 'off', cinema: 'off',
      textSpeed: 'instant', textSize: 'normal', cameraDistance: 'normal',
    }));
  } catch (e) {}
});
await page.goto(BASE, { waitUntil: 'commit', timeout: 300000 });

async function ev(fn, arg) {
  for (let i = 0; i < 5; i++) {
    try {
      return await Promise.race([
        page.evaluate(fn, arg),
        sleep(240000).then(() => { throw new Error('evaluate timeout'); }),
      ]);
    } catch (e) {
      if (String(e).includes('Execution context was destroyed') || String(e).includes('navigation')) { await sleep(1500); continue; }
      throw e;
    }
  }
  throw new Error('evaluate failed after retries');
}
async function waitFor(label, fn, timeoutMs = 180000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const ok = await ev(fn).catch(() => false);
    if (ok) return true;
    await sleep(500);
  }
  throw new Error('timeout: ' + label);
}
async function drainDialogues(maxMs = 60000) {
  const t0 = Date.now();
  while (Date.now() - t0 < maxMs) {
    const st = await ev(() => ({
      dlg: (typeof dialogueOpen !== 'undefined' && dialogueOpen) || false,
      choice: !!document.querySelector('.dialogue-choice-btn'),
    })).catch(() => null);
    if (!st || (!st.dlg && !st.choice)) return;
    if (st.choice) await ev(() => document.querySelector('.dialogue-choice-btn')?.click()).catch(() => {});
    else await ev(() => { if (typeof advanceDialogue === 'function') advanceDialogue(); }).catch(() => {});
    await sleep(250);
  }
}

// 新規ゲーム開始 (e2e-altar-return-repro と同じ導線)
for (let t0 = Date.now();;) {
  const st = await ev(() => {
    const tap = document.getElementById('title-tap-start');
    return {
      tapVisible: !!tap && tap.getClientRects().length > 0 && getComputedStyle(tap).display !== 'none',
      menuOpen: document.querySelector('.title-menu-open') !== null,
    };
  }).catch((e) => ({ err: String(e).slice(0, 200) }));
  if (st && st.menuOpen) break;
  if (st && st.tapVisible) await ev(() => document.getElementById('title-tap-start').click()).catch(() => {});
  if (Date.now() - t0 > 600000) throw new Error('タイトルメニューが開かない ' + JSON.stringify(st));
  await sleep(800);
}
await waitFor('new button', () => { const b = document.getElementById('btn-title-new'); return !!b && b.getClientRects().length > 0; }, 300000);
await ev(() => document.getElementById('btn-title-new')?.click()).catch(() => {});
for (let t0 = Date.now(), lastClick = Date.now();;) {
  const st = await ev(() => ({ confirm: window.confirmDialogOpen === true, appearance: document.getElementById('appearance-modal')?.classList.contains('show'), yesVisible: (() => { const b = document.getElementById('btn-generic-confirm-yes'); return !!b && b.getClientRects().length > 0; })() })).catch(() => null);
  if (st && st.appearance) break;
  if (st && (st.confirm || st.yesVisible)) await ev(() => document.getElementById('btn-generic-confirm-yes')?.click()).catch(() => {});
  else if (Date.now() - lastClick > 15000) { lastClick = Date.now(); await ev(() => { const b = document.getElementById('btn-title-new'); if (b) b.click(); }).catch(() => {}); }
  if (Date.now() - t0 > 900000) throw new Error('見た目モーダルが開かない');
  await sleep(1000);
}
await waitFor('appearance start', () => !!document.getElementById('btn-appearance-start'), 180000);
await ev(() => { const input = document.getElementById('appearance-name-input'); if (input) input.value = 'てすと'; const b = document.getElementById('btn-appearance-start'); b.scrollIntoView({ block: 'center' }); b.click(); });
for (let t0 = Date.now();;) {
  const s = await ev(() => ({ cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null, dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false, island: typeof islandPlayer !== 'undefined' && !!islandPlayer, overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })() })).catch(() => null);
  if (s && s.dlg) { await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {}); await sleep(120); continue; }
  if (s && !s.cut && s.island && s.overlay) break;
  if (Date.now() - t0 > 300000) throw new Error('島で動けるようにならない');
  await sleep(400);
}
await waitFor('setupStage16 ready', () => !document.body.classList.contains('title-screen-active') && typeof window.setupStage16 === 'function', 300000);
await ev(() => { if (typeof window.closeIslandOverlay === 'function') window.closeIslandOverlay(); });
await drainDialogues(90000);

const metrics = () => ev(() => {
  let meshes = 0, pointLights = 0, lights = 0, triangles = 0;
  if (typeof scene !== 'undefined' && scene) {
    scene.traverse((o) => {
      if (o.isMesh) { meshes++; const g = o.geometry; if (g) triangles += (g.index ? g.index.count : (g.attributes.position ? g.attributes.position.count : 0)) / 3; }
      if (o.isPointLight) pointLights++;
      if (o.isLight) lights++;
    });
  }
  return {
    mode: typeof currentMapMode !== 'undefined' ? currentMapMode : null,
    stage: typeof currentStageNo !== 'undefined' ? currentStageNo : null,
    guide: document.getElementById('stage-guide-hint')?.textContent || null,
    meshes, pointLights, lights, triangles: Math.round(triangles),
    renderCalls: (typeof renderer !== 'undefined' && renderer.info) ? renderer.info.render.calls : null,
    renderTriangles: (typeof renderer !== 'undefined' && renderer.info) ? renderer.info.render.triangles : null,
    wallColor: (typeof wallMat !== 'undefined') ? '#' + wallMat.color.getHexString() : null,
    floorColor: (typeof mazeFloorMat !== 'undefined') ? '#' + mazeFloorMat.color.getHexString() : null,
    wallRoughness: (typeof wallMat !== 'undefined') ? wallMat.roughness : null,
    floorRoughness: (typeof mazeFloorMat !== 'undefined') ? mazeFloorMat.roughness : null,
    fog: (typeof scene !== 'undefined' && scene.fog) ? '#' + scene.fog.color.getHexString() : null,
    bg: (typeof scene !== 'undefined' && scene.background && scene.background.getHexString) ? '#' + scene.background.getHexString() : null,
    theme14: (window.MAZE_VISUAL_THEMES && window.MAZE_VISUAL_THEMES[14]) || null,
    torches: (typeof torches !== 'undefined') ? torches.length : null,
    enemies: (typeof enemies !== 'undefined') ? enemies.length : null,
    colliders: (typeof mazeWallColliders !== 'undefined') ? mazeWallColliders.length : null,
    dragonBossActive: window.dragonBossActive === true,
    magma: (() => { const g = (typeof scene !== 'undefined' && scene) ? scene.getObjectByName('dragon-magma-arena') : null;
      if (!g) return null;
      const count = (name) => { let n = 0; g.traverse((o) => { if (o.name === name) n++; }); return n; };
      return { pools: count('dragon-magma-pool'), falls: count('dragon-magma-fall'),
        spires: count('dragon-magma-rock-spire'), floor: !!g.getObjectByName('dragon-magma-floor'),
        userData: g.userData }; })(),
    battleMagma: (() => { const g = window.battleBgGroup || null;
      if (!g) return null;
      const bd = g.getObjectByName ? g.getObjectByName('dragon-magma-battle-backdrop') : null;
      if (!bd) return { backdrop: false };
      const count = (name) => { let n = 0; bd.traverse((o) => { if (o.name === name) n++; }); return n; };
      return { backdrop: true, pools: count('dragon-magma-battle-pool'),
        falls: count('dragon-magma-battle-fall'), rocks: count('dragon-magma-battle-rock') }; })(),
    battleState: (typeof battleState !== 'undefined' && battleState)
      ? { enemies: battleState.enemies.map((e) => e.type && e.type.name) } : null,
  };
});
const frameMs = () => ev(() => new Promise((resolve) => {
  const times = [];
  let last = performance.now();
  const step = (now) => {
    times.push(now - last); last = now;
    if (times.length >= 90) { times.shift(); resolve(Math.round((times.reduce((a, b) => a + b, 0) / times.length) * 10) / 10); }
    else requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}));

const results = {};
async function shot(name, setupFn) {
  await ev(setupFn);
  await sleep(2500);
  await drainDialogues(30000);
  await ev(() => { const d = document.getElementById('dialogue-box'); if (d) d.style.display = 'none'; });
  await sleep(1500);
  results[name] = { ...(await metrics()), frameMsAvg: await Promise.race([frameMs(), sleep(20000).then(() => null)]) };
  fs.writeFileSync(path.join(OUT, `${LABEL}-metrics.json`), JSON.stringify(results, null, 2));
  // page.screenshot は swiftshader で極端に遅いため CDP で撮る(e2e-boss-dialogue-facing と同じ)
  const cdp = await page.context().newCDPSession(page);
  const r = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.writeFileSync(path.join(OUT, `${LABEL}-${name}.png`), Buffer.from(r.data, 'base64'));
  console.log(name, JSON.stringify(results[name]));
}

// 龍アリーナ(フィールド): 入口から龍とマグマ全体を見る
async function dragonArena() {
  await ev(() => { if (typeof setupLateStageBossArena === 'function') setupLateStageBossArena(16, { dragon: true }); });
  await sleep(3500); // 龍GLBの読み込み待ち(間に合わなければ手組みモデル)
  await drainDialogues(30000);
  await ev(() => { const d = document.getElementById('dialogue-box'); if (d) d.style.display = 'none'; });
  await sleep(1500);
}
async function record(name) {
  results[name] = { ...(await metrics()), frameMsAvg: await Promise.race([frameMs(), sleep(20000).then(() => null)]) };
  fs.writeFileSync(path.join(OUT, `${LABEL}-metrics.json`), JSON.stringify(results, null, 2));
  // page.screenshot は swiftshader で極端に遅いため CDP で撮る(e2e-boss-dialogue-facing と同じ)
  const cdp = await page.context().newCDPSession(page);
  const r = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.writeFileSync(path.join(OUT, `${LABEL}-${name}.png`), Buffer.from(r.data, 'base64'));
  console.log(name, JSON.stringify(results[name]));
}

await page.setViewportSize({ width: 1280, height: 720 });
await dragonArena();
await record('field-pc');
// 龍へ近づいた構図(会話距離の見え方)
await ev(() => { if (typeof player !== 'undefined' && player) { player.position.set(0, 0, -1.2); player.rotation.y = Math.PI; } });
await sleep(1800);
await record('field-close-pc');
await page.setViewportSize({ width: 740, height: 360 });
await sleep(1200);
await record('field-close-phone');
await ev(() => { if (typeof player !== 'undefined' && player) { player.position.set(0, 0, 7); player.rotation.y = Math.PI; } });
await sleep(1500);
await record('field-phone');

// 戦闘背景: アリーナの龍で戦闘を開始し、登場会話を送ってコマンド画面で撮る
await page.setViewportSize({ width: 1280, height: 720 });
await dragonArena();
await ev(() => {
  const boss = (typeof enemies !== 'undefined') ? enemies.find((e) => e.isBoss && e.alive) || enemies[0] : null;
  if (boss && typeof startBattle === 'function') startBattle(boss);
});
for (let i = 0; i < 80; i++) {
  const st = await ev(() => ({
    dlg: (typeof dialogueOpen !== 'undefined' && dialogueOpen) || false,
    battle: (typeof battleState !== 'undefined' && !!battleState),
    choice: !!document.querySelector('.dialogue-choice-btn'),
    ready: (() => { const b = document.getElementById('btn-normal-atk'); return !!b && b.offsetParent !== null && !b.disabled; })(),
  })).catch(() => null);
  if (st && st.battle && !st.dlg && st.ready) break;
  if (st && st.choice) await ev(() => document.querySelector('.dialogue-choice-btn')?.click()).catch(() => {});
  else if (st && st.dlg) await ev(() => { if (typeof advanceDialogue === 'function') advanceDialogue(); }).catch(() => {});
  await sleep(600);
}
await sleep(3500);
await record('battle-pc');
await page.setViewportSize({ width: 740, height: 360 });
await sleep(1800);
await record('battle-phone');

fs.writeFileSync(path.join(OUT, `${LABEL}-metrics.json`), JSON.stringify(results, null, 2));
console.log('DONE', LABEL);
await browser.close();
server.kill();
