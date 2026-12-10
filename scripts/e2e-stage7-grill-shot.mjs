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

// --- ステージ7・1階: 網 ---
await enterFloor('setupStage7Floor1');
const grillInfo = await safeEval(page, () => {
  const d = (typeof window.getStage7GrillDebug === 'function') ? window.getStage7GrillDebug() : { cells: [] };
  return d.cells;
});
console.log('[grill]', JSON.stringify(grillInfo));
result.grillCells = grillInfo;
// 大群ゾーンの近くでは戦闘が始まってしまうため、離れた網を選ぶ
const surprise = await safeEval(page, () => (typeof window.getSurpriseElementsDebug === 'function') ? window.getSurpriseElementsDebug() : null).catch(() => null);
result.surprise = surprise;
console.log('[surprise]', JSON.stringify(surprise?.swarmZones || []));
const swarmZones = (surprise?.swarmZones || []).filter(s => !s.used);
const hazards = [...swarmZones, ...(surprise?.wallMimics || []).filter(m => !m.popped), ...(surprise?.pitfalls || []).filter(p => !p.used)];
const grillScore = (g) => hazards.length ? Math.min(...hazards.map(s => Math.hypot(g.x - s.x, g.z - s.z))) : 999;
const g0 = [...grillInfo].sort((a, b) => grillScore(b) - grillScore(a))[0];
console.log('[grill-pick]', JSON.stringify(g0), 'swarmDist', g0 ? grillScore(g0) : null);
// 撮影中に敵とぶつかって戦闘にならないよう、全敵を網から遠い隅へ退避させる
if (g0) {
  const corners = [[25, 25], [-25, 25], [25, -25], [-25, -25]];
  const corner = corners.sort((a, b) => Math.hypot(b[0] - g0.x, b[1] - g0.z) - Math.hypot(a[0] - g0.x, a[1] - g0.z))[0];
  const relocated = await safeEval(page, ({ cx, cz }) => {
    const d = window.getStage7GrillDebug();
    if (!d.enemies) return 'no-enemies';
    let moved = 0;
    d.enemies.forEach((e, i) => {
      if (window.stage7DebugMoveEnemy(i, cx - Math.sign(cx) * (i % 3) * 2, cz - Math.sign(cz) * Math.floor(i / 3) * 2)) moved++;
    });
    return moved;
  }, { cx: corner[0], cz: corner[1] });
  console.log('[relocate]', relocated, 'corner', JSON.stringify(corner));
}
if (g0) {
  // 近づいた見え方 (網が見える立ち位置に立つ。南側優先で網を画面中央へ)
  const viewSpot = await safeEval(page, ({ x, z }) => {
    const collides = (0, eval)('typeof collidesWithWalls === "function" ? collidesWithWalls : null');
    const allowedFn = (0, eval)('typeof isFieldPositionAllowed === "function" ? isFieldPositionAllowed : null');
    const cands = [[0, 4.5], [-3.2, 3.2], [3.2, 3.2], [-4.5, 0], [4.5, 0], [0, -4.5], [-3.2, -3.2], [3.2, -3.2]];
    for (const [dx, dz] of cands) {
      const px = x + dx, pz = z + dz;
      if (collides && collides(px, pz, 0.65)) continue;
      if (allowedFn && !allowedFn(px, pz)) continue;
      let clear = true;
      for (let t = 0.15; t < 0.9; t += 0.15) {
        if (collides && collides(px + (x - px) * t, pz + (z - pz) * t, 0.3)) { clear = false; break; }
      }
      if (clear) return { x: px, z: pz };
    }
    return { x, z: z + 4.5 };
  }, g0);
  console.log('[view-spot]', JSON.stringify(viewSpot));
  await safeEval(page, ({ x, z }) => {
    const p = window.player;
    p.position.set(x, 0, z);
    p.rotation.y = Math.PI;
    (window.fieldPartyModels || []).forEach((m, i) => m.position.set(x + (i - 1) * 0.8, 0, z + 1.5));
  }, viewSpot);
  await sleep(2500);
  await clearDialogue();
  await shot(page, 'grill-approach.png');
  result.approachToast = await safeEval(page, () => document.getElementById('toast')?.textContent || '');

  // 敵を網の近くへ寄せてから踏む (寄せの「！」が見えるように)
  const movedTarget = await safeEval(page, ({ x, z }) => {
    const d = window.getStage7GrillDebug();
    if (!d.enemies) return 'no-enemies';
    const target = d.enemies.find(e => !e.guard) || d.enemies[0];
    if (!target) return 'no-target';
    const collides = (0, eval)('typeof collidesWithWalls === "function" ? collidesWithWalls : null');
    const allowedFn = (0, eval)('typeof isFieldPositionAllowed === "function" ? isFieldPositionAllowed : null');
    const spots = [[0, -13], [13, 0], [-13, 0], [0, 13], [9, -9], [-9, -9], [9, 9], [-9, 9]];
    for (const [dx, dz] of spots) {
      const nx = x + dx, nz = z + dz;
      const blocked = collides && collides(nx, nz, 0.65);
      const allowed = !allowedFn || allowedFn(nx, nz);
      if (!blocked && allowed) { window.stage7DebugMoveEnemy(target.i, nx, nz); return { i: target.i, x: nx, z: nz }; }
    }
    return 'no-spot';
  }, g0);
  console.log('[target]', JSON.stringify(movedTarget));
  await safeEval(page, ({ x, z }) => {
    const p = window.player;
    p.position.set(x, 0, z);
    p.rotation.y = Math.PI;
  }, g0);
  // 寄せが始まったらすぐ撮る (戦闘に入る前に「！」と湯気を写す。旧仕様は3秒後)
  result.luredCount = -1;
  const lureT0 = Date.now();
  for (let i = 0; i < 240; i++) {
    const st = await page.evaluate(({ tx, tz, ti }) => {
      // 寄せが始まるまで対象敵を定位置に戻し続け、接触戦闘を防ぐ
      const d0 = window.getStage7GrillDebug();
      if (d0.luredCount < 1 && ti >= 0) window.stage7DebugMoveEnemy(ti, tx, tz);
      const d = window.getStage7GrillDebug();
      const p = window.player;
      return {
        lured: d.luredCount,
        grillTimer: d.grillTimer,
        toast: document.getElementById('toast')?.textContent || '',
        px: p?.position?.x, pz: p?.position?.z, py: p?.position?.y,
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : null,
        battle: (0, eval)('typeof battleState !== "undefined" ? !!battleState : null'),
        enemies: d.enemies ? d.enemies.filter(e => e.lured).length : null,
      };
    }, { tx: (movedTarget && typeof movedTarget === 'object') ? movedTarget.x : 0, tz: (movedTarget && typeof movedTarget === 'object') ? movedTarget.z : 0, ti: (movedTarget && typeof movedTarget === 'object') ? movedTarget.i : -1 }).catch(() => null);
    if (st) result.luredCount = st.lured;
    if (i % 10 === 0) console.log('[lure-poll]', i, JSON.stringify(st));
    if (result.luredCount >= 1) break;
    if (st && st.battle) { console.log('[lure-poll] battle started'); break; }
    if (st && st.dlg) {
      await page.evaluate(() => {
        const choice = document.querySelector('.dialogue-choice-btn');
        if (choice) choice.click();
        else { try { dialogueQueue.length = 0; } catch {} if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }
      }).catch(() => {});
    }
    await sleep(400);
  }
  result.lureWaitMs = Date.now() - lureT0;
  result.steppedToast = await safeEval(page, () => document.getElementById('toast')?.textContent || '');
  // 戦闘に入る前に見える位置へ下がり、寄せた敵も見える位置へ戻して両方写す
  const backSpot = await pickViewSpot(g0.x, g0.z, 3.5);
  await safeEval(page, ({ x, z, bx, bz }) => {
    const p = window.player;
    p.position.set(bx, 0, bz);
    p.rotation.y = Math.PI;
    const collides = (0, eval)('typeof collidesWithWalls === "function" ? collidesWithWalls : null');
    const d = window.getStage7GrillDebug();
    // 敵は網の周りで、プレイヤーから見える場所へ置く
    const cands = [[-6, -3], [-3, -6], [0, -6], [3, -6], [-6, 0], [-6, 3], [0, 6], [6, -3]];
    let spot = null;
    for (const [dx, dz] of cands) {
      const ex = x + dx, ez = z + dz;
      if (collides && collides(ex, ez, 0.65)) continue;
      let clear = true;
      for (let t = 0.15; t < 0.9; t += 0.15) {
        if (collides && collides(bx + (ex - bx) * t, bz + (ez - bz) * t, 0.3)) { clear = false; break; }
      }
      if (clear) { spot = { x: ex, z: ez }; break; }
    }
    if (!spot) spot = { x: x - 6, z: z - 3 };
    (d.enemies || []).filter(e => e.lured).forEach((e, i) => { window.stage7DebugMoveEnemy(e.i, spot.x + (i - 1) * 1.5, spot.z); });
  }, { x: g0.x, z: g0.z, bx: backSpot.x, bz: backSpot.z });
  await shot(page, 'grill-stepped.png');
  console.log('[lured]', result.luredCount, JSON.stringify(result.steppedToast));
}

// --- ポップコーン ---
const popInfo = await safeEval(page, () => {
  const d = (typeof window.getStage7GrillDebug === 'function') ? window.getStage7GrillDebug() : { popcorns: [] };
  return d.popcorns;
});
result.popcorns = popInfo;
if (popInfo[0]) {
  const popSpot = await safeEval(page, ({ x, z }) => {
    const collides = (0, eval)('typeof collidesWithWalls === "function" ? collidesWithWalls : null');
    const allowedFn = (0, eval)('typeof isFieldPositionAllowed === "function" ? isFieldPositionAllowed : null');
    const cands = [[0, 3.2], [-2.3, 2.3], [2.3, 2.3], [-3.2, 0], [3.2, 0], [0, 4.2], [0, -3.2]];
    for (const [dx, dz] of cands) {
      const px = x + dx, pz = z + dz;
      if (collides && collides(px, pz, 0.65)) continue;
      if (allowedFn && !allowedFn(px, pz)) continue;
      return { x: px, z: pz };
    }
    return { x, z: z + 3.2 };
  }, popInfo[0]);
  await safeEval(page, ({ x, z }) => {
    const p = window.player;
    p.position.set(x, 0, z);
    p.rotation.y = Math.PI;
  }, popSpot);
  await sleep(2500);
  await shot(page, 'popcorn.png');
}

// --- ステージ3: ゼリーの床の案内 ---
try {
  await enterFloor('setupStage3Floor1');
  const jellyInfo = await safeEval(page, () => {
    const rects = (0, eval)('typeof jellyRects !== "undefined" ? jellyRects : []');
    return rects.map(r => ({ minX: r.minX, maxX: r.maxX, minZ: r.minZ, maxZ: r.maxZ, kind: r.kind }));
  });
  result.jellyRects = jellyInfo;
  if (jellyInfo[0]) {
    const r0 = jellyInfo[0];
    await sleep(3500); // 入場時のトースト (夜の宝箱など) が消えるのを待つ
    result.jellyEntryToast = await safeEval(page, () => document.getElementById('toast')?.textContent || '');
    await safeEval(page, () => { const t = document.getElementById('toast'); if (t) t.textContent = ''; });
    await relocateEnemiesFar((r0.minX + r0.maxX) / 2, (r0.minZ + r0.maxZ) / 2);
    const jellySpot = await safeEval(page, ({ r0 }) => {      const cx = (r0.minX + r0.maxX) / 2, cz = (r0.minZ + r0.maxZ) / 2;
      const collides = (0, eval)('typeof collidesWithWalls === "function" ? collidesWithWalls : null');
      const allowedFn = (0, eval)('typeof isFieldPositionAllowed === "function" ? isFieldPositionAllowed : null');
      const cands = [[cx, r0.minZ - 2.5], [r0.minX - 2.5, cz], [r0.maxX + 2.5, cz], [cx, r0.maxZ + 2.5], [cx, r0.minZ - 4], [r0.minX - 4, cz]];
      for (const [x, z] of cands) {
        if (collides && collides(x, z, 0.65)) continue;
        if (allowedFn && !allowedFn(x, z)) continue;
        return { x, z };
      }
      return { x: cx, z: r0.maxZ + 2.5 };
    }, { r0 });
    await safeEval(page, ({ x, z }) => {
      const p = window.player;
      p.position.set(x, 0, z);
      p.rotation.y = Math.PI;
    }, jellySpot);
    await sleep(1200);
    result.jellyToast = '';
    for (let i = 0; i < 25 && !result.jellyToast; i++) {
      const st = await safeEval(page, () => ({
        toast: document.getElementById('toast')?.textContent || '',
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : null,
        px: window.player?.position?.x, pz: window.player?.position?.z,
        rects: (0, eval)('typeof jellyRects !== "undefined" ? jellyRects.length : -1'),
      }));
      result.jellyDiag = st;
      result.jellyToast = st.toast;
      if (!result.jellyToast) {
        if (st.dlg) {
          await page.evaluate(() => {
            const choice = document.querySelector('.dialogue-choice-btn');
            if (choice) choice.click();
            else { try { dialogueQueue.length = 0; } catch {} if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }
          }).catch(() => {});
        }
        await sleep(600);
      }
    }
    await shot(page, 'jelly-hint.png');
    console.log('[jelly]', JSON.stringify(result.jellyToast));
  }
} catch (e) { result.jellyError = String(e).slice(0, 200); console.log('[jelly-error]', result.jellyError); }

// --- ステージ7・2階: わなの案内 ---
try {
  await enterFloor('setupStage7Floor2');
  const traps = await safeEval(page, () => (typeof window.getMazeTrapsDebug === 'function') ? window.getMazeTrapsDebug() : []);
  result.traps = traps;
  const press = traps.find(t => t.kind === 'thorn') || traps.find(t => t.kind === 'press') || traps[0];
  if (press) {
    await sleep(3500);
    await safeEval(page, () => { const t = document.getElementById('toast'); if (t) t.textContent = ''; });
    await relocateEnemiesFar(press.x, press.z);
    const trapSpot = await safeEval(page, ({ x, z }) => {
      const collides = (0, eval)('typeof collidesWithWalls === "function" ? collidesWithWalls : null');
      const allowedFn = (0, eval)('typeof isFieldPositionAllowed === "function" ? isFieldPositionAllowed : null');
      const cands = [[0, 4], [2.8, 2.8], [-2.8, 2.8], [4, 0], [-4, 0], [0, -4], [0, 3]];
      for (const [dx, dz] of cands) {
        const px = x + dx, pz = z + dz;
        if (collides && collides(px, pz, 0.65)) continue;
        if (allowedFn && !allowedFn(px, pz)) continue;
        let clear = true;
        for (let t = 0.15; t < 0.9; t += 0.15) {
          if (collides && collides(px + (x - px) * t, pz + (z - pz) * t, 0.3)) { clear = false; break; }
        }
        if (clear) return { x: px, z: pz };
      }
      return { x, z: z + 4 };
    }, press);
    await safeEval(page, ({ x, z }) => {
      const p = window.player;
      p.position.set(x, 0, z);
      p.rotation.y = Math.PI;
    }, trapSpot);
    await sleep(1200);
    result.trapToast = '';
    for (let i = 0; i < 25 && !result.trapToast; i++) {
      result.trapToast = await safeEval(page, () => document.getElementById('toast')?.textContent || '');
      if (!result.trapToast) await sleep(600);
    }
    await shot(page, 'trap-hint.png');
    console.log('[trap]', JSON.stringify(result.trapToast));
  }
} catch (e) { result.trapError = String(e).slice(0, 200); console.log('[trap-error]', result.trapError); }

await writeFile(path.join(OUT, 'result.json'), JSON.stringify(result, null, 2));
console.log('[done]', OUT);
await browser.close();
if (server) server.close();
