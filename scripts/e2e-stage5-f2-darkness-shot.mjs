#!/usr/bin/env node
/* ステージ5村の地面の見え方を撮る (2026/12/10 実機指摘対応)
   使い方: npm run build のあと node scripts/e2e-stage5-village-ground-shot.mjs [出力先]
   出力: village-spawn.png / village-plaza.png / village-west.png */
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const OUT = process.argv[2] ? path.resolve(process.argv[2]) : path.join(ROOT, 'e2e-report', 'stage5-village-ground');
let chromium;
try { ({ chromium } = await import('playwright-core')); } catch { console.error('playwright-core が見つかりません'); process.exit(2); }
if (!existsSync(path.join(DIST, 'index.html'))) { console.error('dist/ がありません'); process.exit(2); }

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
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
async function safeEval(page, fn, arg) {
  let lastErr;
  for (let i = 0; i < 4; i++) {
    try { return await Promise.race([page.evaluate(fn, arg), sleep(45000).then(() => { throw new Error('evaluate timeout'); })]); }
    catch (e) { lastErr = e; await sleep(900); }
  }
  throw lastErr;
}
async function shot(page, file) {
  // 撮影直前に会話ボックスを閉じる(連鎖会話が再び開いても地面の比較を邪魔しないため)
  // あわせて村の昼の雰囲気に固定する(時間帯の上書きで明るさが変わると変更前後を比べられないため)
  const atmo = await page.evaluate(() => {
    try { dialogueQueue.length = 0; } catch {}
    if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
    const b = document.getElementById('dialogue-box'); if (b) b.style.display = 'none';
    // 昼・晴れに固定する(時間帯で明るさが変わると変更前後を比べられないため)
    // 光の色も昼の初期値へ戻してから「元」を取り直す(夜の色が元に残ると昼でも暗く見えるため)
    window.getGameJstHour = () => (window.__shotHour ?? 12);
    window.getTodayWeather = () => 'sunny';
    // 迷宮の明るさ自体を比べるため、hemi/sun の強さは触らない(色だけ昼の初期値へ戻す)
    if (window.hemi) { window.hemi.color.setHex(0xffffff); window.hemi.groundColor.setHex(0x556b2f); }
    if (window.sun) { window.sun.color.setHex(0xfff6e0); }
    // 元の取り直しは階の切り替え(mazeSceneGeneration)で自動で行われるため、ここでは無効化しない(二重に夜補正がかかるため)
    if (typeof window.applyFieldAtmosphere === 'function') window.applyFieldAtmosphere();
    return { hour: window.getGameJstHour(), hemi: window.hemi?.intensity, sun: window.sun?.intensity, sunColor: window.sun?.color?.getHex(), bg: window.scene?.background?.getHex() };
  }).catch((e) => ({ err: String(e).slice(0, 120) }));
  console.log('[atmo]', JSON.stringify(atmo));
  await sleep(3500);
  // page.screenshot はフォント待ちで固まるため CDP で撮る (フレームが来るまで長く待つ)
  await safeEval(page, () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => res('frame'))))).catch(() => {});
  let lastErr;
  for (let i = 0; i < 3; i++) {
    try {
      const cdp = await page.context().newCDPSession(page);
      const r = await Promise.race([cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true }), sleep(300000).then(() => null)]);
      await cdp.detach().catch(() => {});
      if (!r) throw new Error('cdp capture timeout');
      await writeFile(path.join(OUT, file), Buffer.from(r.data, 'base64'));
      lastErr = null; break;
    } catch (e) { lastErr = e; console.log(`[screenshot-retry] ${file} ${i}`, String(e).slice(0, 120)); await sleep(3000); }
  }
  if (lastErr) throw new Error(`screenshot timeout ${file}`);
  console.log(`[screenshot] ${file}`);
}

const browser = await chromium.launch({ headless: true, executablePath: process.env.E2E_CHROMIUM_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`, args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
await mkdir(OUT, { recursive: true });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
page.on('pageerror', e => console.log('[pageerror]', String(e && e.message || e).slice(0, 200)));
await page.goto(BASE, { waitUntil: 'commit', timeout: 300000 });

// タイトル→島 (e2e-stage5-enemies と同じ導線)
for (let t0 = Date.now();;) {
  const st = await safeEval(page, () => {
    const tap = document.getElementById('title-tap-start');
    return { tapVisible: !!tap && tap.getClientRects().length > 0 && getComputedStyle(tap).display !== 'none', menuOpen: document.querySelector('.title-menu-open') !== null };
  }).catch(() => null);
  if (st && st.menuOpen) break;
  if (st && st.tapVisible) await safeEval(page, () => document.getElementById('title-tap-start').click()).catch(() => {});
  if (Date.now() - t0 > 300000) throw new Error('タイトルメニューが開かない');
  await sleep(800);
}
for (let t0 = Date.now();;) {
  const ok = await safeEval(page, () => { const b = document.getElementById('btn-title-new'); return !!b && b.getClientRects().length > 0; }).catch(() => false);
  if (ok) break;
  if (Date.now() - t0 > 300000) throw new Error('新規ボタンが出ない');
  await sleep(1000);
}
await safeEval(page, () => document.getElementById('btn-title-new').click());
for (let t0 = Date.now(), lastClick = Date.now(), lastLog = 0;;) {
  const st = await safeEval(page, () => ({ confirm: window.confirmDialogOpen === true, appearance: document.getElementById('appearance-modal')?.classList.contains('show'), newVisible: (() => { const b = document.getElementById('btn-title-new'); return !!b && b.getClientRects().length > 0; })(), yesVisible: (() => { const b = document.getElementById('btn-generic-confirm-yes'); return !!b && b.getClientRects().length > 0; })() })).catch(() => null);
  if (Date.now() - lastLog > 20000) { lastLog = Date.now(); console.log('[wait-appearance]', JSON.stringify(st)); }
  if (st && st.appearance) break;
  if (st && (st.confirm || st.yesVisible)) await safeEval(page, () => document.getElementById('btn-generic-confirm-yes')?.click()).catch(() => {});
  else if (Date.now() - lastClick > 15000) { lastClick = Date.now(); await safeEval(page, () => { const b = document.getElementById('btn-title-new'); if (b) b.click(); }).catch(() => {}); }
  if (Date.now() - t0 > 900000) throw new Error('見た目モーダルが開かない');
  await sleep(1000);
}
for (let t0 = Date.now();;) {
  const ok = await safeEval(page, () => !!document.getElementById('btn-appearance-start')).catch(() => false);
  if (ok) break;
  if (Date.now() - t0 > 180000) throw new Error('開始ボタンが無い');
  await sleep(1000);
}
await safeEval(page, () => { const b = document.getElementById('btn-appearance-start'); b.scrollIntoView({ block: 'center' }); b.click(); });
for (let t0 = Date.now();;) {
  const s = await safeEval(page, () => ({ cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null, dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false, island: typeof islandPlayer !== 'undefined' && !!islandPlayer, overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })() })).catch(() => null);
  if (s && s.dlg) { await safeEval(page, () => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {}); await sleep(120); continue; }
  if (s && !s.cut && s.island && s.overlay) break;
  if (Date.now() - t0 > 300000) throw new Error('島で動けるようにならない');
  await sleep(400);
}
for (let t0 = Date.now(), lastLog = 0;;) {
  const st = await safeEval(page, () => ({ bodyTitleActive: document.body.classList.contains('title-screen-active'), setupFn: typeof window.setupStage5Floor2, fullyLoaded: typeof window.isGameFullyLoaded === 'function' ? window.isGameFullyLoaded() : 'n/a' })).catch(() => null);
  if (Date.now() - lastLog > 15000) { lastLog = Date.now(); console.log('[wait-ready]', JSON.stringify(st)); }
  if (st && !st.bodyTitleActive && st.setupFn === 'function') break;
  if (Date.now() - t0 > 300000) throw new Error('ステージ5の準備が整わない');
  await sleep(800);
}
console.log('[ready] island');


// ステージ5・2階の暗さを撮る: 2階入口(昼/夜)・2階中央・1階入口
await safeEval(page, () => { if (typeof window.closeIslandOverlay === 'function') window.closeIslandOverlay(); });
await safeEval(page, () => { window.__shotHour = 12; window.getGameJstHour = () => window.__shotHour; window.getTodayWeather = () => 'sunny'; });
async function closeDialogues() {
  for (let i = 0; i < 20; i++) {
    const st = await safeEval(page, () => ({ dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false, choice: !!document.querySelector('.dialogue-choice-btn') })).catch(() => null);
    if (!st || !st.dlg) break;
    if (st.choice) await safeEval(page, () => document.querySelector('.dialogue-choice-btn')?.click()).catch(() => {});
    else await safeEval(page, () => { try { dialogueQueue.length = 0; } catch {} if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {});
    await sleep(500);
  }
}
async function enterFloor(setupName) {
  console.log('[enter]', setupName);
  // 構築が同期で重いため、evaluate は即返し、状態ポーリングで完了を待つ
  await safeEval(page, (n) => { setTimeout(() => { try { window[n](); window.__setupDone = n; } catch (e) { window.__setupErr = String(e && e.message || e); } }, 0); return 'queued'; }, setupName).catch((e) => console.log('[enter-queue-err]', String(e).slice(0, 120)));
  for (let t0 = Date.now(), lastLog = 0;;) {
    const s = await safeEval(page, () => ({ done: window.__setupDone || null, err: window.__setupErr || null, stage: window.currentStageNo ?? (typeof currentStageNo !== 'undefined' ? currentStageNo : null), player: !!window.player, fogFar: window.scene?.fog?.far, minimap: (() => { const m = document.getElementById('minimap-wrap'); return !!m && m.style.display !== 'none'; })() })).catch(() => null);
    if (Date.now() - lastLog > 20000) { lastLog = Date.now(); console.log('[wait-floor]', setupName, JSON.stringify(s)); }
    if (s && s.err) throw new Error(setupName + ' 構築エラー: ' + s.err);
    if (s && s.done === setupName && s.player) break;
    if (Date.now() - t0 > 600000) throw new Error(setupName + ' に入れない');
    await sleep(1000);
  }
  await closeDialogues();
  await sleep(2000);
}
async function readAtmo(label) {
  const a = await safeEval(page, () => {
    // 元の取り直しは階の切り替え(mazeSceneGeneration)で自動で行われるため、ここでは無効化しない(二重に夜補正がかかるため)
    if (typeof window.applyFieldAtmosphere === 'function') window.applyFieldAtmosphere();
    const f = window.scene?.fog;
    return { hour: window.__shotHour, fogNear: f?.near, fogFar: f?.far, fog: f?.color?.getHex()?.toString(16), bg: window.scene?.background?.getHex?.()?.toString(16), hemi: window.hemi?.intensity, sun: window.sun?.intensity, px: window.player?.position?.x, pz: window.player?.position?.z };
  }).catch((e) => ({ err: String(e).slice(0, 120) }));
  console.log('[atmo]', label, JSON.stringify(a));
  return a;
}
async function teleportCell(c, r) {
  // 敵とぶつかって戦闘にならないよう、敵から最も遠いセルを選ぶ
  const picked = await safeEval(page, ({ c, r }) => {
    const cols = window.MAZE_COLS || 15, rows = window.MAZE_ROWS || 15, cell = window.CELL || 4;
    const toX = (cc) => (cc - (cols - 1) / 2) * cell, toZ = (rr) => (rr - (rows - 1) / 2) * cell;
    const foes = (typeof enemies !== 'undefined' ? enemies : []).map(e => e.mesh?.position || e.position).filter(Boolean);
    let best = { c, r }, bestD = -1;
    for (let rr = 2; rr < rows - 2; rr++) for (let cc = 2; cc < cols - 2; cc++) {
      const x = toX(cc), z = toZ(rr);
      const d = foes.length ? Math.min(...foes.map(f => Math.hypot(f.x - x, f.z - z))) : 99;
      if (d > bestD) { bestD = d; best = { c: cc, r: rr }; }
    }
    const x = toX(best.c), z = toZ(best.r);
    const p = window.player;
    if (p) { p.position.set(x, 0, z); p.rotation.y = 0; }
    (window.fieldPartyModels || []).forEach((m, i) => m.position.set(x + (i - 1) * 0.7, 0, z + 1.3));
    return { ...best, foeDist: bestD, foeCount: foes.length };
  }, { c, r });
  console.log('[teleport]', JSON.stringify(picked));
  await sleep(2500);
  const inBattle = await safeEval(page, () => !!window.battleState).catch(() => false);
  if (inBattle) console.log('[warn] battle started after teleport');
}
await enterFloor('setupStage5Floor2');
await readAtmo('f2-entrance-day');
await shot(page, 'f2-entrance-day.png');
await safeEval(page, () => { window.__shotHour = 21; });
await readAtmo('f2-entrance-night');
await shot(page, 'f2-entrance-night.png');
await teleportCell(7, 7);
await readAtmo('f2-mid-night');
await shot(page, 'f2-mid-night.png');
await safeEval(page, () => { window.__shotHour = 12; });
await readAtmo('f2-mid-day');
await shot(page, 'f2-mid-day.png');
await enterFloor('setupStage5Floor1');
await readAtmo('f1-entrance-day');
await shot(page, 'f1-entrance-day.png');
await safeEval(page, () => { window.__shotHour = 21; });
await readAtmo('f1-entrance-night');
await shot(page, 'f1-entrance-night.png');
console.log('STAGE5 F2 DARKNESS SHOT: OK');
await browser.close();
server.close();
