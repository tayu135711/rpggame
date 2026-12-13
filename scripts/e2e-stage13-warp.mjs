#!/usr/bin/env node
/* ステージ13「記憶の回廊」ふしぎな渦ワープ不発の再現・確認 (2026/12/13)
   使い方:
     npm run build
     WARP_PHASE=before node scripts/e2e-stage13-warp.mjs
     WARP_PHASE=after  node scripts/e2e-stage13-warp.mjs
   出力: ~/workspace/stage13-warp-evidence/<phase>/ にスクリーンショットと result.json
   起動手順は scripts/e2e-stage9-guard-dialogue.mjs に合わせる。 */
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const PHASE = process.env.WARP_PHASE || 'after';
const OUT = path.join(os.homedir(), 'workspace', 'stage13-warp-evidence', PHASE);

let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch { console.error('playwright-core が見つかりません。'); process.exit(2); }
if (!existsSync(path.join(DIST, 'index.html'))) { console.error('dist/ がありません。先に npm run build を実行してください。'); process.exit(2); }

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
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
await mkdir(OUT, { recursive: true });

let browser = null;
for (let attempt = 0; attempt < 4 && !browser; attempt++) {
  try {
    browser = await chromium.launch({
      timeout: 600000,
      args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
    });
  } catch (e) {
    console.error(`chromium launch failed (attempt ${attempt + 1}): ${String(e.message || e).slice(0, 200)}`);
    await sleep(10000);
  }
}
if (!browser) { console.error('chromium を起動できませんでした'); process.exit(2); }
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', e => console.log('[pageerror]', String(e).slice(0, 200)));
function evT(fn, arg, ms = 240000) {
  return Promise.race([
    page.evaluate(fn, arg),
    sleep(ms).then(() => { throw new Error(`evaluate timeout (${ms}ms)`); }),
  ]);
}
const ev = (fn, arg) => evT(fn, arg);

await page.route('https://fonts.googleapis.com/**', (r) => r.abort()).catch(() => {});
await page.route('https://fonts.gstatic.com/**', (r) => r.abort()).catch(() => {});
await page.addInitScript(() => {
  try {
    localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({
      renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 0,
    }));
  } catch (e) { /* noop */ }
});
let gotoErr = null;
for (let attempt = 0; attempt < 3; attempt++) {
  try {
    await page.goto(BASE + 'index.html', { waitUntil: 'domcontentloaded', timeout: 300000 });
    gotoErr = null;
    break;
  } catch (e) { gotoErr = e; await sleep(3000); }
}
if (gotoErr) throw gotoErr;
await page.waitForFunction(() => typeof window.renderPartyRoster === 'function' && typeof ENEMY_TYPES !== 'undefined', null, { timeout: 900000 });
console.log('[boot] scripts ready');
await sleep(1200);
for (let attempt = 0; attempt < 5; attempt++) {
  try {
    await page.waitForFunction(() => typeof window.renderPartyRoster === 'function' && typeof ENEMY_TYPES !== 'undefined', null, { timeout: 120000 });
    await ev(() => document.getElementById('btn-title-new')?.click());
    break;
  } catch (e) {
    console.log('title click retry', attempt, String(e.message || e).slice(0, 120));
    await sleep(3000);
  }
}
for (let i = 0; i < 1200; i++) {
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
for (let attempt = 0; attempt < 5; attempt++) {
  try {
    await ev(() => document.getElementById('btn-appearance-start')?.click());
    break;
  } catch (e) {
    console.log('appearance click retry', attempt, String(e.message || e).slice(0, 120));
    await page.waitForFunction(() => typeof window.renderPartyRoster === 'function' && typeof ENEMY_TYPES !== 'undefined', null, { timeout: 120000 }).catch(() => {});
    await ev(() => document.getElementById('btn-title-new')?.click()).catch(() => {});
    await sleep(3000);
  }
}
{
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
    if (!s.cut && s.island && s.overlay) break;
    await sleep(400);
  }
}
await sleep(900);
await ev(() => { document.querySelector('#login-bonus-modal .modal-close, #btn-login-bonus-close')?.click(); }).catch(() => {});
await ev(() => {
  for (const k in SFX) { if (typeof SFX[k] === 'function') SFX[k] = () => {}; }
  try { loginBonusLastDate = '2999-01-01'; loginBonusDismissedDate = '2999-01-01'; } catch (e) {}
  STAGES.forEach(s => { if (s.no <= 13) s.unlocked = true; });
  storyFlags.metTakeo = true; storyFlags.seenTakeoIslandTutorial = true; storyFlags.drawnFirstAlly = true;
  storyFlags.seenTakeoBattlePractice = true; storyFlags.seenTakeoFirstBattleAdvice = true; storyFlags.seenNutritionTutorial = true;
  storyFlags.seenTakeoAdviceAllOut = true; storyFlags.seenIslandWelcome = true;
  storyFlags.stage13Intro = true; storyFlags.stage13FloorIntro = true; storyFlags.stage13Midpoint = true;
  const mk = (typeName) => deserializeMonster({ typeName, level: 65, hp: 4000, maxHp: 4000, atk: 400, mp: 99, maxMp: 99, rarity: 4, exp: 0, evolved: false }, () => null);
  party.push(mk('抹茶ロール'), mk('いちごスライム'), mk('ダークモンブラン'));
  saveGame(false);
});

async function drain() {
  for (let i = 0; i < 80; i++) {
    const state = await ev(() => {
      const btn = document.querySelector('#dialogue-choice-options .dialogue-choice-btn');
      if (btn) { btn.click(); return 'choice'; }
      if (typeof dialogueOpen !== 'undefined' && dialogueOpen) { advanceDialogue(); return 'adv'; }
      if (window.confirmDialogOpen) { document.getElementById('btn-generic-confirm-no')?.click(); return 'confirm-no'; }
      return 'done';
    }).catch(() => 'done');
    if (state === 'done') return;
    await sleep(150);
  }
}
await drain();

/* ---- ステージ13 村 → 記憶の回廊(1階) ---- */
await ev(() => {
  stamina = MAX_STAMINA;
  storyFlags.sendoff_stage13 = true;
  storyFlags.departureCutsceneSeen = true;
  commitStageEntryDeparture({ kind: 'main', stageNo: 13 });
  playDepartureCutscene(window.setupStage13, 13);
});
{
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > 600000) throw new Error('ステージ13に入れない');
    const s = await ev(() => ({
      stage: typeof currentStageNo !== 'undefined' ? currentStageNo : null,
      village: typeof isCurrentVillage !== 'undefined' ? isCurrentVillage : null,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      confirm: window.confirmDialogOpen === true,
    })).catch(() => null);
    if (s && s.stage === 13 && s.village) break;
    if (s && s.confirm) { await ev(() => document.getElementById('btn-generic-confirm-yes')?.click()).catch(() => {}); }
    if (s && s.dlg) { await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {}); }
    await page.mouse.click(640, 360).catch(() => {});
    await sleep(400);
  }
}
console.log('[boot] stage13 village entered');
await drain();

/* 渦の出現判定(50%)と設置部屋の抽選を固定してから1階へ入る。
   WARP_RAND の値で pool の何番目の部屋に置かれるかが決まる。 */
const WARP_RAND = Number(process.env.WARP_RAND || '0.1');
await ev((randVal) => {
  window.__origRandom = Math.random;
  Math.random = () => randVal;
  window.setupStage13Floor1();
}, WARP_RAND);
{
  // 出現判定はフィールド更新のフレームで走る。判定が消費されるまで乱数固定を維持する
  const t0 = Date.now();
  for (;;) {
    const s = await ev(() => ({
      generation: mazeSceneGeneration,
      spawnedForGeneration: mazeWarpSpawnedForGeneration,
      zones: mazeWarpZones.length,
    })).catch(() => null);
    if (s && s.spawnedForGeneration === s.generation) { console.log('[warp] spawn check consumed', JSON.stringify(s)); break; }
    if (Date.now() - t0 > 900000) throw new Error('渦の出現判定が走らない');
    await drain();
    await sleep(500);
  }
}
await ev(() => { if (window.__origRandom) Math.random = window.__origRandom; });
await drain();
await sleep(500);

const info = await ev(() => {
  const rooms = (window.currentMazeRooms || []).map(rm => ({
    r: rm.r, c: rm.c, w: rm.w, h: rm.h, centerR: rm.centerR, centerC: rm.centerC,
    x: cellToWorldX(rm.centerC), z: cellToWorldZ(rm.centerR),
    inside: (typeof isInsideMazeGrid === 'function') ? isInsideMazeGrid(cellToWorldX(rm.centerC), cellToWorldZ(rm.centerR)) : null,
  }));
  let zones = null;
  try { zones = mazeWarpZones.map(z => ({ x: z.x, z: z.z, r: z.r })); } catch (e) { zones = 'unavailable: ' + e.message; }
  let debug = null;
  try {
    debug = {
      mapMode: currentMapMode,
      isVillage: isCurrentVillage,
      dialogueOpen: typeof dialogueOpen !== 'undefined' ? dialogueOpen : null,
      confirmOpen: window.confirmDialogOpen === true,
      battle: !!battleState,
      fieldMenuOpen: (typeof isFieldMenuOpen === 'function') ? isFieldMenuOpen() : null,
      islandOverlay: document.getElementById('island-overlay')?.style.display,
      generation: mazeSceneGeneration,
      spawnedForGeneration: mazeWarpSpawnedForGeneration,
      bossGate: bossGate ? { x: bossGate.x, z: bossGate.z } : null,
      corridorEntrances: corridorEntrances.map(c => c.mesh ? { x: c.mesh.position.x, z: c.mesh.position.z } : null),
      roomChecks: rooms.map(rm => ({
        center: [rm.centerR, rm.centerC],
        nearKeepout: isNearWarpKeepout(rm.x, rm.z),
        ledgerClaimed: (typeof currentPlacementLedger !== 'undefined' && currentPlacementLedger)
          ? currentPlacementLedger.isClaimed(rm.centerR, rm.centerC) : null,
      })),
    };
  } catch (e) { debug = 'unavailable: ' + e.message; }
  return {
    cols: window.MAZE_COLS, rows: window.MAZE_ROWS,
    guide: document.getElementById('stage-guide-hint')?.textContent || null,
    rooms, zones, debug,
    player: { x: player.position.x, z: player.position.z },
    corners: {
      nw: isInsideMazeGrid(cellToWorldX(0), cellToWorldZ(0)),
      ne: isInsideMazeGrid(cellToWorldX(window.MAZE_COLS - 1), cellToWorldZ(0)),
      sw: isInsideMazeGrid(cellToWorldX(0), cellToWorldZ(window.MAZE_ROWS - 1)),
      se: isInsideMazeGrid(cellToWorldX(window.MAZE_COLS - 1), cellToWorldZ(window.MAZE_ROWS - 1)),
    },
  };
});
console.log('[info]', JSON.stringify(info, null, 1));

const results = [];
function record(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? '[PASS]' : '[FAIL]'} ${name} ${detail}`);
}

record('渦が出現している', Array.isArray(info.zones) && info.zones.length >= 1, JSON.stringify(info.zones));
record('迷宮の四隅セル中心がグリッド内判定になる',
  info.corners.nw && info.corners.ne && info.corners.sw && info.corners.se, JSON.stringify(info.corners));
record('全部屋の中心がグリッド内判定になる(行き先候補が判定で消えない)',
  info.rooms.every(rm => rm.inside === true),
  'outside=' + JSON.stringify(info.rooms.filter(rm => rm.inside !== true)));

if (Array.isArray(info.zones) && info.zones.length >= 1) {
  const zone = info.zones[0];
  // 渦の上へ歩いて乗る(テレポートで位置を合わせ、エンカウントは猶予で止める)
  await ev((z) => {
    try { encounterGraceUntil = performance.now() + 60000; } catch (e) {}
    player.position.set(z.x, 0, z.z);
    fieldPartyModels.forEach((m, i) => m.position.set(z.x, 0, z.z + 1.3 * (i + 1)));
  }, zone);
  await sleep(600);
  await page.screenshot({ path: path.join(OUT, '01-on-portal.png'), timeout: 180000 }).catch(e => console.log('[shot] 01 failed', String(e.message||e).slice(0,120)));
  const before = await ev(() => ({ x: player.position.x, z: player.position.z }));
  // ワープ発火を待つ(クールダウン1.2秒+フレーム)
  let after = before;
  const t0 = Date.now();
  while (Date.now() - t0 < 8000) {
    await sleep(400);
    await drain();
    after = await ev(() => ({ x: player.position.x, z: player.position.z, battle: !!battleState }));
    if (Math.hypot(after.x - zone.x, after.z - zone.z) > 2.5) break;
  }
  await page.screenshot({ path: path.join(OUT, '02-after-warp.png'), timeout: 180000 }).catch(e => console.log('[shot] 02 failed', String(e.message||e).slice(0,120)));
  const moved = Math.hypot(after.x - zone.x, after.z - zone.z);
  record('渦の上に立つとワープする', moved > 2.5,
    `zone=(${zone.x},${zone.z}) before=(${before.x.toFixed(1)},${before.z.toFixed(1)}) after=(${after.x.toFixed(1)},${after.z.toFixed(1)}) moved=${moved.toFixed(1)}`);
  record('ワープ先が迷宮グリッド内', await ev(() => isInsideMazeGrid(player.position.x, player.position.z)));
}

await writeFile(path.join(OUT, 'result.json'), JSON.stringify({ phase: PHASE, warpRand: WARP_RAND, info, results }, null, 2));
const failed = results.filter(r => !r.ok).length;
console.log(`[done] phase=${PHASE} ${results.length - failed}/${results.length} passed`);
await browser.close();
server.close();
process.exit(failed ? 1 : 0);
