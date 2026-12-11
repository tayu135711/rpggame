#!/usr/bin/env node
/* ステージ7の鉄板 (火加減の網) と案内表示の見え方を撮る (2026/12/10 実機指摘対応)
   使い方:
     変更前: BASE_URL=https://tayu135711.github.io/kuutabi/ node scripts/e2e-stage7-grill-shot.mjs <出力先>
     変更後: npm run build のあと node scripts/e2e-stage7-grill-shot.mjs <出力先>
   出力: grill-approach.png / grill-stepped.png / popcorn.png / jelly-hint.png / trap-hint.png / result.json */
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const OUT = process.argv[2] ? path.resolve(process.argv[2]) : path.join(ROOT, 'e2e-report', 'stage7-grill');
let chromium;
try { ({ chromium } = await import('playwright-core')); } catch { console.error('playwright-core が見つかりません'); process.exit(2); }

let BASE = process.env.BASE_URL || '';
let server = null;
if (!BASE) {
  if (!existsSync(path.join(DIST, 'index.html'))) { console.error('dist/ がありません'); process.exit(2); }
  const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
  server = createServer(async (req, res) => {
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
  BASE = `http://127.0.0.1:${server.address().port}/`;
}
console.log('[base]', BASE);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function safeEval(page, fn, arg) {
  let lastErr;
  for (let i = 0; i < 6; i++) {
    try { return await Promise.race([page.evaluate(fn, arg), sleep(180000).then(() => { throw new Error('evaluate timeout'); })]); }
    catch (e) { lastErr = e; await sleep(900); }
  }
  throw lastErr;
}
async function quickEval(page, fn, arg) {
  return Promise.race([page.evaluate(fn, arg), sleep(8000).then(() => { throw new Error('quick evaluate timeout'); })]);
}
async function shot(page, file) {
  await safeEval(page, () => {
    try { dialogueQueue.length = 0; } catch {}
    if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
    const b = document.getElementById('dialogue-box'); if (b) b.style.display = 'none';
  }).catch(() => {});
  await sleep(600);
  // バージョン更新バナーは証拠写真の邪魔になるため隠す
  await page.evaluate(() => {
    document.querySelectorAll('button').forEach(b => {
      if (b.textContent && b.textContent.includes('更新する')) {
        let el = b;
        while (el.parentElement && el.parentElement !== document.body && el.parentElement.children.length === 1) el = el.parentElement;
        el.style.display = 'none';
      }
    });
  }).catch(() => {});
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      await page.bringToFront().catch(() => {});
      const cdp = await page.context().newCDPSession(page);
      const r = await Promise.race([cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: attempt % 2 === 0 }), sleep(30000).then(() => null)]);
      await cdp.detach().catch(() => {});
      if (r) {
        const buf = Buffer.from(r.data, 'base64');
        if (buf.length > 10000) {
          await writeFile(path.join(OUT, file), buf);
          console.log(`[screenshot] ${file}`);
          return;
        }
        console.log(`[screenshot-retry] ${file} attempt ${attempt}: blank (${buf.length} bytes)`);
      } else {
        console.log(`[screenshot-retry] ${file} attempt ${attempt}: timeout`);
      }
    } catch (e) {
      console.log(`[screenshot-retry] ${file} attempt ${attempt}: ${String(e).slice(0, 120)}`);
    }
    await sleep(1500);
  }
  throw new Error(`screenshot failed ${file}`);
}

const browser = await chromium.launch({ headless: true, executablePath: process.env.E2E_CHROMIUM_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`, args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
await mkdir(OUT, { recursive: true });
const page = await browser.newPage({ viewport: { width: 800, height: 450 } });
await page.addInitScript(() => {
  try {
    localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({ renderScale: '0.5', shadow: 'normal', bloom: 'off', look: 'off', fpsLimit: 0 }));
  } catch (e) { /* noop */ }
});
page.on('pageerror', e => console.log('[pageerror]', String(e && e.message || e).slice(0, 200)));
await page.goto(BASE, { waitUntil: 'commit', timeout: 300000 });

async function mouseClickId(id) {
  const c = await safeEval(page, (i) => {
    const e = document.getElementById(i);
    if (!e) return null;
    e.scrollIntoView({ block: 'center' });
    const r = e.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, id).catch(() => null);
  if (c) await page.mouse.click(c.x, c.y).catch(() => {});
  return !!c;
}

// 起動: タイトル時点でセーブを書いて「つづきから」で島へ入る (perf-maze-floor1-walk と同じ近道)
for (let t0 = Date.now(), lastLog = 0;;) {
  const s = await safeEval(page, () => ({ btn: !!document.getElementById('btn-title-new'), scripts: typeof showDialogue === 'function' })).catch(() => null);
  if (s && s.btn && s.scripts) break;
  if (Date.now() - lastLog > 30000) { lastLog = Date.now(); console.log('[title-wait]', JSON.stringify(s)); }
  if (Date.now() - t0 > 900000) throw new Error('タイトルが操作可能にならない');
  await sleep(1000);
}
console.log('[title] ready');
let saveOk = false;
for (let i = 0; i < 60 && !saveOk; i++) {
  const d = await safeEval(page, () => {
    let ret = null;
    try { ret = (typeof saveGame === 'function') ? saveGame(false) : 'no-saveGame'; } catch (e) { ret = 'err:' + String(e).slice(0, 120); }
    return { ret, has: !!localStorage.getItem('capture_rpg_save_v1') };
  }).catch(() => null);
  console.log('[save]', i, JSON.stringify(d));
  saveOk = !!(d && d.has);
  if (!saveOk) await sleep(3000);
}
if (!saveOk) throw new Error('セーブを作成できない');
await safeEval(page, () => { if (typeof startContinueGame === 'function') startContinueGame(); }).catch(() => {});
for (let t0 = Date.now(), lastLog = 0;;) {
  const s = await safeEval(page, () => ({
    dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
    island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
    titleOpen: (0, eval)('typeof titleScreenOpen !== "undefined" ? titleScreenOpen : true'),
    setupFn: typeof window.setupStage7Floor1,
    fullyLoaded: typeof window.isGameFullyLoaded === 'function' ? window.isGameFullyLoaded() : false,
  })).catch(() => null);
  if (s && s.island && !s.titleOpen && s.setupFn === 'function' && s.fullyLoaded) break;
  if (s && s.dlg) await safeEval(page, () => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {});
  else if (s && s.titleOpen) await safeEval(page, () => { if (typeof startContinueGame === 'function') startContinueGame(); }).catch(() => {});
  if (Date.now() - lastLog > 30000) { lastLog = Date.now(); console.log('[island-wait]', JSON.stringify(s)); }
  if (Date.now() - t0 > 900000) throw new Error('島に入れない');
  await sleep(800);
}
console.log('[ready] island');
await safeEval(page, () => { if (typeof closeAllVisibleOverlays === 'function') closeAllVisibleOverlays(); if (typeof window.closeIslandOverlay === 'function') window.closeIslandOverlay(); }).catch(() => {});
await sleep(1000);

const result = { base: BASE };

async function clearDialogue() {  for (let i = 0; i < 30; i++) {
    const st = await page.evaluate(() => ({ dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false, choice: !!document.querySelector('.dialogue-choice-btn') })).catch(() => null);
    if (!st || !st.dlg) break;
    await page.evaluate(() => {
      const choice = document.querySelector('.dialogue-choice-btn');
      if (choice) choice.click();
      else { try { dialogueQueue.length = 0; } catch {} if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }
    }).catch(() => {});
    await sleep(400);
  }
}
// 対象が見える立ち位置を探す (壁に遮られない向きを選ぶ)
async function pickViewSpot(tx, tz, dist) {
  return safeEval(page, ({ tx, tz, dist }) => {
    const collides = (0, eval)('typeof collidesWithWalls === "function" ? collidesWithWalls : null');
    const allowedFn = (0, eval)('typeof isFieldPositionAllowed === "function" ? isFieldPositionAllowed : null');
    const dirs = [[0, -1], [-1, -1], [1, -1], [-1, 0], [1, 0], [0, 1], [-1, 1], [1, 1]];
    for (const d of [dist, dist + 1, dist - 1]) {
      for (const [dx, dz] of dirs) {
        const len = Math.hypot(dx, dz);
        const x = tx + (dx / len) * d, z = tz + (dz / len) * d;
        if (collides && collides(x, z, 0.65)) continue;
        if (allowedFn && !allowedFn(x, z)) continue;
        let clear = true;
        for (let t = 0.15; t < 0.9; t += 0.15) {
          const sx = x + (tx - x) * t, sz = z + (tz - z) * t;
          if (collides && collides(sx, sz, 0.3)) { clear = false; break; }
        }
        if (clear) return { x, z };
      }
    }
    return { x: tx, z: tz + dist };
  }, { tx, tz, dist });
}
// 撮影中に戦闘にならないよう敵を遠い隅へ退避させる
async function relocateEnemiesFar(tx, tz) {
  return safeEval(page, ({ tx, tz }) => {
    if (typeof window.getStage7GrillDebug !== 'function') return 'no-debug';
    const d = window.getStage7GrillDebug();
    if (!d.enemies) return 'no-enemies';
    const corners = [[25, 25], [-25, 25], [25, -25], [-25, -25]];
    const corner = corners.sort((a, b) => Math.hypot(b[0] - tx, b[1] - tz) - Math.hypot(a[0] - tx, a[1] - tz))[0];
    let moved = 0;
    d.enemies.forEach((e, i) => { if (window.stage7DebugMoveEnemy(i, corner[0] - Math.sign(corner[0]) * (i % 3) * 2, corner[1] - Math.sign(corner[1]) * Math.floor(i / 3) * 2)) moved++; });
    return moved;
  }, { tx, tz });
}
async function enterFloor(setupName) {
  // タイトルが残っているとフィールド更新が止まるため、毎回つづきからで閉じる
  for (let t0 = Date.now();;) {
    const closed = await safeEval(page, () => (0, eval)('typeof titleScreenOpen === "undefined" || titleScreenOpen === false')).catch(() => false);
    if (closed) break;
    const confirm = await safeEval(page, () => window.confirmDialogOpen === true).catch(() => false);
    if (confirm) await mouseClickId('btn-generic-confirm-yes');
    else await safeEval(page, () => { if (typeof startContinueGame === 'function') startContinueGame(); }).catch(() => {});
    if (Date.now() - t0 > 300000) throw new Error('タイトルが閉じない');
    await sleep(1000);
  }
  for (let t0 = Date.now(), lastLog = 0;;) {
    const st = await safeEval(page, (name) => ({
      fn: typeof window[name],
      appearance: document.getElementById('appearance-modal')?.classList.contains('show') || false,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      titleNew: !!document.getElementById('btn-title-new'),
    }), setupName).catch(() => null);
    if (st && st.fn === 'function') break;
    await safeEval(page, () => { if (typeof startContinueGame === 'function') startContinueGame(); }).catch(() => {});
    if (st && st.appearance) await safeEval(page, () => { const b = document.getElementById('btn-appearance-start'); if (b) { b.scrollIntoView({ block: 'center' }); b.click(); } }).catch(() => {});
    else if (st && st.dlg) await safeEval(page, () => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {});
    if (Date.now() - lastLog > 30000) { lastLog = Date.now(); console.log('[enter-wait]', setupName, JSON.stringify(st)); }
    if (Date.now() - t0 > 600000) throw new Error(`${setupName} が読み込まれない`);
    await sleep(800);
  }
  await safeEval(page, (name) => { window[name](); }, setupName);
  await safeEval(page, () => { if (typeof window.closeIslandOverlay === 'function') window.closeIslandOverlay(); if (typeof closeAllVisibleOverlays === 'function') closeAllVisibleOverlays(); }).catch(() => {});
  for (let t0 = Date.now();;) {
    const s = await safeEval(page, () => ({ stage: typeof currentStageNo !== 'undefined' ? currentStageNo : null, player: !!window.player, mode: typeof currentMapMode !== 'undefined' ? currentMapMode : null })).catch(() => null);
    if (s && s.player && s.mode === 'stage') break;
    if (Date.now() - t0 > 180000) throw new Error(`${setupName} に入れない`);
    await sleep(500);
  }
  for (let i = 0; i < 20; i++) {
    const st = await safeEval(page, () => ({ dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false, choice: !!document.querySelector('.dialogue-choice-btn') })).catch(() => null);
    if (!st || !st.dlg) break;
    if (st.choice) await safeEval(page, () => document.querySelector('.dialogue-choice-btn')?.click()).catch(() => {});
    else await safeEval(page, () => { try { dialogueQueue.length = 0; } catch {} if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {});
    await sleep(500);
  }
  await sleep(2000);
}

// --- ステージ7・2階: ボス門と冷蔵室まわり ---
async function dumpLayout() {
  return safeEval(page, () => {
    const out = {};
    try { out.bossGate = bossGate ? { x: bossGate.x, z: bossGate.z, kind: bossGate.kind } : null; } catch (e) { out.bossGate = 'err'; }
    try { out.coldRoom = (typeof stage7ColdRoom !== 'undefined') ? stage7ColdRoom : null; } catch (e) { out.coldRoom = 'err'; }
    try { out.ironTableRoom = (typeof stage7IronTableRoom !== 'undefined') ? stage7IronTableRoom : null; } catch (e) { out.ironTableRoom = 'err'; }
    try { out.enemies = enemies.filter(e => e.alive).map(e => ({ x: +e.mesh.position.x.toFixed(1), z: +e.mesh.position.z.toFixed(1), boss: !!e.isBoss, name: e.type && e.type.name })); } catch (e) { out.enemies = 'err'; }
    try { out.chests = chests.map(c => ({ x: +c.mesh.position.x.toFixed(1), z: +c.mesh.position.z.toFixed(1), id: c.id })); } catch (e) { out.chests = 'err'; }
    try { out.fakeExits = (typeof fakeExits !== 'undefined') ? fakeExits.map(f => ({ x: f.x, z: f.z, kind: f.kind })) : null; } catch (e) { out.fakeExits = 'err'; }
    try { out.candyHouses = (typeof candyHouses !== 'undefined') ? candyHouses.map(h => ({ x: h.x, z: h.z, r: h.r, c: h.c })) : null; } catch (e) { out.candyHouses = 'err'; }
    try { out.traps = (typeof mazeTraps !== 'undefined') ? mazeTraps.map(t => ({ kind: t.kind, r: t.r, c: t.c, x: t.x, z: t.z })) : null; } catch (e) { out.traps = 'err'; }
    try { out.wallMimics = (typeof wallMimics !== 'undefined') ? wallMimics.map(m => ({ x: m.x, z: m.z, axis: m.axis, edge: m.edge })) : null; } catch (e) { out.wallMimics = 'err'; }
    try { out.chocoWalls = (typeof movingChocolateWalls !== 'undefined') ? movingChocolateWalls.map(w => ({ x: w.x, z: w.z })) : null; } catch (e) { out.chocoWalls = 'err'; }
    try { out.swarmZones = (typeof swarmZones !== 'undefined') ? swarmZones.map(s => ({ x: s.x, z: s.z, r: s.r, c: s.c })) : null; } catch (e) { out.swarmZones = 'err'; }
    try { out.ledgerClaims = (typeof getPlacementLedger === 'function' && getPlacementLedger()) ? getPlacementLedger().claimsList().map(cl => ({ r: cl.r, c: cl.c, owner: cl.owner })) : null; } catch (e) { out.ledgerClaims = 'err'; }
    try {
      out.decors = stageDecorations.map(d => {
        let bb = null;
        try { const b = new THREE.Box3().setFromObject(d); bb = { minX: +b.min.x.toFixed(1), maxX: +b.max.x.toFixed(1), minY: +b.min.y.toFixed(1), maxY: +b.max.y.toFixed(1), minZ: +b.min.z.toFixed(1), maxZ: +b.max.z.toFixed(1) }; } catch (e) {}
        return { x: +d.position.x.toFixed(1), z: +d.position.z.toFixed(1), bb };
      });
    } catch (e) { out.decors = 'err'; }
    return out;
  });
}
async function teleport(x, z) {
  await safeEval(page, ({ x, z }) => { if (window.player) { window.player.position.set(x, 0, z); window.player.rotation.y = Math.PI; } }, { x, z });
  await sleep(1200);
  await clearDialogue();
}
await enterFloor('setupStage7Floor2');
const layout2 = await dumpLayout();
console.log('[layout-f2]', JSON.stringify(layout2));
result.layoutF2 = layout2;
if (layout2.bossGate) {
  const spot = await pickViewSpot(layout2.bossGate.x, layout2.bossGate.z, 7);
  console.log('[gate-view]', JSON.stringify(spot));
  await teleport(spot.x, spot.z);
  await shot(page, 'f2-boss-gate.png');
  // 実機スクリーンショット再現: 門の南から北向きに見る(門が画面に入る近さ)
  await teleport(layout2.bossGate.x, layout2.bossGate.z + 4.5);
  await shot(page, 'f2-gate-south.png');
  await teleport(layout2.bossGate.x + 5, layout2.bossGate.z + 6);
  await shot(page, 'f2-gate-southeast.png');
}
if (layout2.candyHouses && layout2.candyHouses[0]) {
  const h = layout2.candyHouses[0];
  await teleport(h.x, h.z + 7);
  await shot(page, 'f2-candy-house.png');
}
if (layout2.traps) {
  for (const t of layout2.traps) {
    await teleport(t.x, t.z + 6);
    await shot(page, `f2-trap-${t.kind}-${t.r}-${t.c}.png`);
  }
}
if (layout2.coldRoom) {
  const spot = await pickViewSpot(layout2.coldRoom.x, layout2.coldRoom.z, 7);
  await teleport(spot.x, spot.z);
  await shot(page, 'f2-cold-room.png');
}
if (layout2.ironTableRoom) {
  await teleport(layout2.ironTableRoom.x, layout2.ironTableRoom.z + 3.4);
  await shot(page, 'f2-iron-table.png');
}
// --- ステージ7・1階: 階段ゲート ---
await enterFloor('setupStage7Floor1');
const layout1 = await dumpLayout();
console.log('[layout-f1]', JSON.stringify(layout1));
result.layoutF1 = layout1;
if (layout1.bossGate) {
  const spot = await pickViewSpot(layout1.bossGate.x, layout1.bossGate.z, 7);
  await teleport(spot.x, spot.z);
  await shot(page, 'f1-stairs-gate.png');
}
await writeFile(path.join(OUT, 'result.json'), JSON.stringify(result, null, 2));
console.log('[done]', OUT);
await browser.close().catch(() => {});
if (server) server.close();
