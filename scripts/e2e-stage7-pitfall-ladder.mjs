#!/usr/bin/env node
/* ステージ7・2階 落とし穴＋戻りはしごの往復確認 (2026/12/10 進行不能バグ修正の証拠)
   使い方: npm run build のあと node scripts/e2e-stage7-pitfall-ladder.mjs [出力先]
   確認すること:
   - 落とし穴に落ちて小部屋へ着地する
   - 着地直後にZを押しっぱなしにしても、はしごで即登り直さない
   - Zを押してはしごを登ると、落とし穴の判定範囲の外へ戻り、再落下しない
   - 登ったあとZを押しっぱなしにしても再落下しない
   - 離れて入り直すと再び落ちられる */
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const OUT = process.argv[2] ? path.resolve(process.argv[2]) : path.join(ROOT, 'e2e-report', 'stage7-pitfall-ladder');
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
  for (let i = 0; i < 6; i++) {
    try { return await Promise.race([page.evaluate(fn, arg), sleep(120000).then(() => { throw new Error('evaluate timeout'); })]); }
    catch (e) { lastErr = e; await sleep(900); }
  }
  throw lastErr;
}
async function shot(page, file) {
  await safeEval(page, () => {
    try { dialogueQueue.length = 0; } catch {}
    if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
    const b = document.getElementById('dialogue-box'); if (b) b.style.display = 'none';
    window.getGameJstHour = () => 12;
    window.getTodayWeather = () => 'sunny';
  }).catch(() => {});
  await sleep(1200);
  const cdp = await page.context().newCDPSession(page);
  const r = await Promise.race([cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: false }), sleep(120000).then(() => null)]);
  if (!r) throw new Error(`screenshot timeout ${file}`);
  await writeFile(path.join(OUT, file), Buffer.from(r.data, 'base64'));
  console.log(`[screenshot] ${file}`);
  await cdp.detach().catch(() => {});
}

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}: ${name}${detail ? ' — ' + detail : ''}`);
}

const browser = await chromium.launch({ headless: true, executablePath: process.env.E2E_CHROMIUM_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`, args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
await mkdir(OUT, { recursive: true });
const page = await browser.newPage({ viewport: { width: 800, height: 450 } });
await page.addInitScript(() => {
  try { localStorage.setItem('kuutabi-graphics-settings-v1', JSON.stringify({ renderScale: 0.5, fpsLimit: 30, antialias: false, shadowMode: 'none' })); } catch {}
});
page.on('pageerror', e => console.log('[pageerror]', String(e && e.message || e).slice(0, 200)));
await page.goto(BASE, { waitUntil: 'commit', timeout: 300000 });

// タイトル→島 (e2e-stage5-village-ground-shot と同じ導線)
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
for (let t0 = Date.now(), lastClick = Date.now();;) {
  const st = await safeEval(page, () => ({ confirm: window.confirmDialogOpen === true, appearance: document.getElementById('appearance-modal')?.classList.contains('show') })).catch(() => null);
  if (st && st.appearance) break;
  if (st && st.confirm) await safeEval(page, () => document.getElementById('btn-generic-confirm-yes').click()).catch(() => {});
  else if (Date.now() - lastClick > 15000) { lastClick = Date.now(); await safeEval(page, () => { const b = document.getElementById('btn-title-new'); if (b) b.click(); }).catch(() => {}); }
  if (Date.now() - t0 > 400000) throw new Error('見た目モーダルが開かない');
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
for (let t0 = Date.now();;) {
  const st = await safeEval(page, () => ({ bodyTitleActive: document.body.classList.contains('title-screen-active'), setupFn: typeof window.setupStage7Floor2, fullyLoaded: typeof window.isGameFullyLoaded === 'function' ? window.isGameFullyLoaded() : false })).catch(() => null);
  if (st && !st.bodyTitleActive && st.setupFn === 'function' && st.fullyLoaded) break;
  if (Date.now() - t0 > 300000) throw new Error('ステージ7の準備が整わない');
  await sleep(800);
}
console.log('[ready] island');

// ステージ7・2階を生成し、導入会話を閉じ切る
await safeEval(page, () => { if (typeof window.closeIslandOverlay === 'function') window.closeIslandOverlay(); });
await safeEval(page, () => { window.setupStage7Floor2(); });
for (let t0 = Date.now();;) {
  const s = await safeEval(page, () => ({
    player: !!window.player,
    pit: typeof hiddenPitfalls !== 'undefined' && hiddenPitfalls.some(p => p.id === 'stage7-f2-cold-pitfall'),
    ladder: typeof returnLadders !== 'undefined' && returnLadders.length > 0,
  })).catch(() => null);
  if (s && s.player && s.pit && s.ladder) break;
  if (Date.now() - t0 > 180000) throw new Error('ステージ7・2階に入れない');
  await sleep(500);
}
for (let i = 0; i < 30; i++) {
  const st = await safeEval(page, () => ({ dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false, choice: !!document.querySelector('.dialogue-choice-btn') })).catch(() => null);
  if (!st || !st.dlg) break;
  if (st.choice) await safeEval(page, () => document.querySelector('.dialogue-choice-btn')?.click()).catch(() => {});
  else await safeEval(page, () => { try { dialogueQueue.length = 0; } catch {} if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {});
  await sleep(500);
}
await sleep(1500);

const geo = await safeEval(page, () => {
  const pit = hiddenPitfalls.find(p => p.id === 'stage7-f2-cold-pitfall');
  const ladder = returnLadders[0];
  return { pitX: pit.x, pitZ: pit.z, landingX: pit.landingX, landingZ: pit.landingZ, ladderX: ladder.x, ladderZ: ladder.z, targetX: ladder.targetX, targetZ: ladder.targetZ };
});
console.log('[geo]', JSON.stringify(geo));
check('はしごの戻り先は落とし穴の中心と一致している (修正対象の形)',
  Math.hypot(geo.targetX - geo.pitX, geo.targetZ - geo.pitZ) < 0.01);

async function playerPos() {
  return safeEval(page, () => {
    try { encounterLocked = true; } catch {}
    const p = window.player.position;
    const pit = hiddenPitfalls.find(q => q.id === 'stage7-f2-cold-pitfall');
    return {
      x: p.x, y: p.y, z: p.z, armed: pit.armed, fallT: pit.fallT, battle: !!window.battleState,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : null,
      confirm: window.confirmDialogOpen === true,
      mode: typeof currentMapMode !== 'undefined' ? currentMapMode : null,
      menu: typeof isFieldMenuOpen === 'function' ? isFieldMenuOpen() : null,
      gate: typeof window.graphicsFrameGate === 'function' ? window.graphicsFrameGate() : null,
      frames: window.__frames ?? null, pitCalls: window.__pitCalls ?? null,
      portrait: typeof portraitOrientationBlocked !== 'undefined' ? portraitOrientationBlocked : null,
    };
  });
}
async function waitPos(pred, timeoutMs, label) {
  const t0 = Date.now();
  let lastFrames = -1, stallPolls = 0;
  for (;;) {
    const s = await playerPos();
    if (pred(s)) return s;
    if (Date.now() - t0 > timeoutMs) throw new Error(`timeout: ${label} last=${JSON.stringify(s)}`);
    // headless では rAF がほぼ止まるため、更新を手で進める (rAF と二重でも判定は同じ)
    await safeEval(page, () => { for (let i = 0; i < 5; i++) window.updateHiddenPitfalls(0.05); });
    await sleep(200);
  }
}
const distToPit = (s) => Math.hypot(s.x - geo.pitX, s.z - geo.pitZ);
const distToLanding = (s) => Math.hypot(s.x - geo.landingX, s.z - geo.landingZ);

// 落とし穴を有効化して中心に立つ → 落ちる (落下中に撮影を挟むと進行が止まるため撮影は着地後)
await safeEval(page, () => {
  window.__frames = 0; window.__pitCalls = 0;
  const loop = () => { window.__frames++; requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
  const orig = window.updateHiddenPitfalls;
  window.updateHiddenPitfalls = (dt) => { window.__pitCalls++; return orig(dt); };
});
await safeEval(page, () => { window.armHiddenPitfall('stage7-f2-cold-pitfall'); });
// 落下前からZを押しっぱなしにする (着地直後の登り直し防止の確認)
await page.keyboard.down('z');
await safeEval(page, (g) => { window.player.position.set(g.pitX, 0, g.pitZ); }, geo);
const fell = await waitPos(s => distToLanding(s) < 0.5 && s.fallT < 0, 90000, '落下して小部屋へ着地');
check('落とし穴に落ちて小部屋へ着地する', true, `pos=${fell.x.toFixed(2)},${fell.z.toFixed(2)}`);
await shot(page, '02-small-room.png');

// Zを押しっぱなしのまま待っても登り直さない
await sleep(2500);
await safeEval(page, () => { for (let i = 0; i < 10; i++) window.updateHiddenPitfalls(0.05); });
const heldAfterFall = await playerPos();
check('着地直後にZ押しっぱなしでも登り直さない', distToLanding(heldAfterFall) < 2.5,
  `pos=${heldAfterFall.x.toFixed(2)},${heldAfterFall.z.toFixed(2)}`);
await page.keyboard.up('z');
await sleep(400);
await safeEval(page, () => { for (let i = 0; i < 5; i++) window.updateHiddenPitfalls(0.05); });

// はしごの前に立ってZを押す → 登って判定範囲の外へ戻る
await safeEval(page, (g) => { window.player.position.set(g.ladderX, 0, g.ladderZ); }, geo);
await sleep(300);
await page.keyboard.down('z');
const returned = await waitPos(s => distToLanding(s) > 5, 90000, 'はしごを登って戻る');
check('はしごを登って2階へ戻る', true, `pos=${returned.x.toFixed(2)},${returned.z.toFixed(2)}`);
check('着地点は落とし穴の判定範囲の外', distToPit(returned) > 1.1, `dist=${distToPit(returned).toFixed(2)}`);
check('戻った直後は落とし穴が無効化されている', returned.armed === false, `armed=${returned.armed}`);
// Zを押しっぱなしのまま待っても再落下しない
await sleep(3000);
const heldAfterReturn = await playerPos();
check('登ったあとZ押しっぱなしでも再落下しない', distToLanding(heldAfterReturn) > 5 && heldAfterReturn.fallT < 0,
  `pos=${heldAfterReturn.x.toFixed(2)},${heldAfterReturn.z.toFixed(2)} fallT=${heldAfterReturn.fallT}`);
await page.keyboard.up('z');
await sleep(400);
await shot(page, '03-returned.png');

// 中心へ歩いても、離れて再武装するまでは落ちない
await safeEval(page, (g) => { window.player.position.set(g.pitX, 0, g.pitZ); }, geo);
await sleep(1500);
await safeEval(page, () => { for (let i = 0; i < 10; i++) window.updateHiddenPitfalls(0.05); });
const onCenter = await playerPos();
check('戻った直後に中心へ立っても落ちない', onCenter.fallT < 0 && Math.abs(onCenter.y) < 0.01 && onCenter.armed === false,
  `pos=${onCenter.x.toFixed(2)},${onCenter.z.toFixed(2)} armed=${onCenter.armed}`);

// 離れて入り直すと再び落ちられる
await safeEval(page, (g) => { window.player.position.set(g.pitX + 6, 0, g.pitZ); }, geo);
await sleep(800);
await safeEval(page, () => { for (let i = 0; i < 10; i++) window.updateHiddenPitfalls(0.05); });
const rearmed = await playerPos();
check('離れると再武装する', rearmed.armed === true, `armed=${rearmed.armed}`);
await safeEval(page, (g) => { window.player.position.set(g.pitX, 0, g.pitZ); }, geo);
const refell = await waitPos(s => distToLanding(s) < 0.5 && s.fallT < 0, 90000, '入り直して再び落ちる');
check('入り直すと再び落ちられる', true, `pos=${refell.x.toFixed(2)},${refell.z.toFixed(2)}`);
await shot(page, '04-refall.png');

await writeFile(path.join(OUT, 'result.json'), JSON.stringify({ geo, results }, null, 2));
const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length} passed, ${failed.length} failed`);
await browser.close().catch(() => {});
server.close();
process.exit(failed.length > 0 ? 1 : 0);
