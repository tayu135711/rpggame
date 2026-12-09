#!/usr/bin/env node
/* =========================================================
   迷宮1階 歩行時のフレーム時間計測 (2026/12/09 追加)

   実機報告「迷宮1階から処理が重くて、歩いているとカクカクする」の
   切り分け用。ステージ1の1階(迷宮再設計 Phase 1 の新レイアウト)で
   条件を分けてフレーム時間を測る:
     ・静止時(入口)
     ・通常の床を歩行(敵から離れた開けた場所で四角く歩く)
     ・チョコの川の中に立つ(流される)
     ・チョコの川を上流へ歩く
     ・プリンの床の近くを歩く(跳ねる床を踏む)
     ・比較: ステージ2の1階(旧レイアウト)を歩行
   あわせて毎フレーム呼ばれる更新関数へ計時ラッパーを付け、
   関数ごとの合計時間・呼び出し回数と、ドローコール/三角形数を出す。
   swiftshader 実行のため絶対値は実機より重く出る。条件間の差と
   修正前後の差を見るための相対計測。
   使い方:
     npm run build
     CHROME_PATH=... node scripts/perf-maze-floor1-walk.mjs [label]
   出力: 標準出力に条件ごとの要約(JSON) + perf-report/ へ保存。
   ========================================================= */
import { mkdir, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import http from 'node:http';
import { appendFileSync } from 'node:fs';
const LOGF = '/tmp/perf-floor1-progress.log';
const log = (...a) => { const line = new Date().toISOString() + ' ' + a.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' '); process.stdout.write(line + '\n'); try { appendFileSync(LOGF, line + '\n'); } catch {} };
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'perf-report', 'maze-floor1-walk');
const LABEL = process.argv[2] || 'run';
const PORT = 8991;
const server = spawn('python3', ['-c', `
import http.server, functools, sys
handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=sys.argv[1])
http.server.ThreadingHTTPServer(('127.0.0.1', ${PORT}), handler).serve_forever()
`, DIST], { stdio: 'ignore' });
const BASE = `http://127.0.0.1:${PORT}/`;
await new Promise((resolve, reject) => {
  const t0 = Date.now();
  const tick = () => {
    const req = http.get(BASE, (res) => { res.resume(); resolve(); });
    req.on('error', () => { if (Date.now() - t0 > 60000) reject(new Error('server timeout')); else setTimeout(tick, 300); });
  };
  tick();
});
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let chromium;
({ chromium } = await import('playwright-core'));
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`;
const browser = await chromium.launch({
  headless: true,
  timeout: 600000,
  executablePath: CHROME,
  args: [
    '--use-gl=swiftshader', '--enable-unsafe-swiftshader',
    '--disable-dev-shm-usage', '--no-sandbox', '--disable-extensions', '--mute-audio',
    '--js-flags=--max-old-space-size=768',
  ],
});
await mkdir(OUT, { recursive: true });
const context = await browser.newContext({ viewport: { width: 740, height: 360 }, serviceWorkers: 'block' });
const page = await context.newPage();
await page.route('https://fonts.googleapis.com/**', (r) => r.abort());
await page.route('https://fonts.gstatic.com/**', (r) => r.abort());
await page.addInitScript(() => {
  try {
    // 実機の標準寄り(影あり・FPS制限なし)。解像度だけ swiftshader 向けに半分。
    localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({
      renderScale: '0.5', shadow: 'normal', bloom: 'off', look: 'off', fpsLimit: 0,
    }));
  } catch (e) { /* noop */ }
});
page.on('pageerror', e => log('[pageerror]', String(e).slice(0, 200)));
page.on('crash', () => log('[page crash]'));
let evSeq = 0;
const ev = async (fn, arg) => {
  const seq = ++evSeq; log('ev start', seq);
  try {
    const r = await Promise.race([
      page.evaluate(fn, arg),
      sleep(180000).then(() => { throw new Error('evaluate timeout'); }),
    ]);
    log('ev done', seq, typeof r, r === undefined ? 'undef' : 'val');
    return r;
  } catch (e) { log('[ev]', seq, String(e).slice(0, 120)); return undefined; }
};
async function evRetry(fn, arg, tries = 8) {
  for (let i = 0; i < tries; i++) {
    const r = await ev(fn, arg);
    if (r !== undefined) return r;
    await sleep(2000);
  }
  return undefined;
}

/* 起動: タイトル→はじめから→見た目→島 (e2e-choco-river-check.mjs と同じ) */
log('goto', BASE);
await page.goto(BASE + 'index.html', { waitUntil: 'domcontentloaded', timeout: 600000 });
{
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > 2400000) throw new Error('タイトルが操作可能にならない');
    const s = await ev(() => {
      const btn = document.getElementById('btn-title-new');
      return { btn: !!btn, scripts: typeof showDialogue === 'function' };
    });
    if (s && s.btn && s.scripts) break;
    log('title wait', Math.round((Date.now() - t0) / 1000), JSON.stringify(s));
    await sleep(2000);
  }
}
// 導入カットシーンを飛ばす: タイトル時点でセーブを書いて「つづきから」で島へ入る
let saveDiag = null;
for (let i = 0; i < 40; i++) {
  saveDiag = await ev(() => {
    let ret = null;
    try { ret = (typeof saveGame === 'function') ? saveGame(false) : 'no-saveGame'; } catch (e) { ret = 'err:' + e.message; }
    return { ret, has: !!localStorage.getItem('capture_rpg_save_v1'), full: typeof setupStage1Floor1 === 'function' };
  });
  log('save shortcut try', i, JSON.stringify(saveDiag));
  if (saveDiag && saveDiag.has) break;
  await sleep(3000);
}
if (!saveDiag || !saveDiag.has) throw new Error('セーブを作成できない');
await ev(() => { if (typeof startContinueGame === 'function') startContinueGame(); return true; });
{
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > 900000) throw new Error('島に入れない');
    const s = await ev(() => {
      const g = (n) => { try { return (0, eval)(n); } catch { return undefined; } };
      const isl = g('islandPlayer');
      const prt = g('party');
      return {
        title: g('titleScreenOpen') ?? null,
        island: !!isl,
        dlg: !!g('dialogueOpen'),
        party: Array.isArray(prt) ? prt.length : null,
      };
    });
    log('island wait', Math.round((Date.now() - t0) / 1000), JSON.stringify(s ?? null));
    if (s && s.dlg) { await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); await sleep(300); continue; }
    if (s && s.island && s.title === false && Date.now() - t0 > 3000) break;
    await sleep(1000);
  }
}
await sleep(1500);
await ev(() => { if (typeof closeAllVisibleOverlays === 'function') closeAllVisibleOverlays(); });
await sleep(600);
log('boot ok');

async function enterStageFloor(floorFn) {
  await ev(() => { if (typeof startContinueGame === 'function') startContinueGame(); });
  for (let i = 0; i < 120; i++) {
    const closed = await ev(() => typeof titleScreenOpen === 'undefined' || titleScreenOpen === false).catch(() => false);
    if (closed) break;
    await sleep(500);
  }
  await ev((fn) => { window[fn](); return true; }, floorFn);
  await ev(() => { if (typeof window.closeIslandOverlay === 'function') window.closeIslandOverlay(); });
  await sleep(3000);
  for (let i = 0; i < 40; i++) {
    const dlg = await ev(() => typeof dialogueOpen !== 'undefined' ? dialogueOpen : false);
    if (!dlg) break;
    await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
    await sleep(150);
  }
  await ev(() => { if (typeof closeAllVisibleOverlays === 'function') closeAllVisibleOverlays(); });
  await sleep(800);
  const diag = await ev(() => ({
    mode: typeof currentMapMode !== 'undefined' ? currentMapMode : null,
    stage: typeof currentStageNo !== 'undefined' ? currentStageNo : null,
    battle: typeof battleState !== 'undefined' ? !!battleState : null,
    player: window.player ? { x: +window.player.position.x.toFixed(2), z: +window.player.position.z.toFixed(2) } : null,
  })).catch(() => null);
  log(`enterStageFloor ${floorFn}: ${JSON.stringify(diag)}`);
}

/* ---- 計測の仕掛け ---- */
const WRAP_NAMES = [
  'updateSurpriseElements', 'updatePuddingFloors', 'updateStage1FieldObjects',
  'updateMovingChocolateWalls', 'updateMazeWaterSurfaces', 'updateExploration',
  'renderMinimap', 'drawMinimapOn', 'updateFieldFollowers', 'updateTorches',
  'updateMazeTrainers', 'updateHiddenRooms', 'updateStageInteractables',
  'updateWalkAnimation', 'updateCharacterPresentation', 'checkCollision',
  'collidesWithWalls', 'isLineOfSightClear', 'updateWeatherTime',
  'updateChestAnimations', 'updateHealSpots', 'updateCorridorEntrances',
  'updateSwitchButtons', 'updateVillagerIdle', 'updateVillageTown',
  'updateMazeWarpZones', 'getChocoRiverDriftAt', 'chocoRiverRemoveUpstreamComponent',
  'updateCamera', 'updateFieldShadowMapState', 'regenStamina',
  'updateSeaStageFloor', 'updateDialogueEntrance', 'updateStage11Darkness',
];

async function installInstrumentation() {
  return evRetry((names) => {
    const g = (n) => { try { return (0, eval)(n); } catch { return undefined; } };
    window.__perf = {
      deltas: [], lastT: 0, running: false,
      fn: {}, // name -> {calls, total, max}
      battleSeen: false,
    };
    const P = window.__perf;
    // rAF 差分コレクタ
    const loop = (t) => {
      if (P.running) {
        if (P.lastT) P.deltas.push(t - P.lastT);
        P.lastT = t;
        if (typeof battleState !== 'undefined' && battleState) P.battleSeen = true;
      } else {
        P.lastT = t;
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    // 関数ラッパー(グローバル束縛を差し替える。素の呼び出しもこちらを通る)
    const wrapped = [];
    for (const name of names) {
      const orig = g(name);
      if (typeof orig !== 'function') continue;
      if (orig.__perfWrapped) { wrapped.push(name); continue; }
      const w = function (...args) {
        const t0 = performance.now();
        const r = orig.apply(this, args);
        const dt = performance.now() - t0;
        const rec = P.fn[name] || (P.fn[name] = { calls: 0, total: 0, max: 0 });
        rec.calls++; rec.total += dt; if (dt > rec.max) rec.max = dt;
        return r;
      };
      w.__perfWrapped = true;
      try { window[name] = w; wrapped.push(name); } catch { /* 差し替え不可は諦める */ }
    }
    // composer.render も計時する(影+本描画+ポスト)
    const composer = g('composer');
    if (composer && typeof composer.render === 'function' && !composer.render.__perfWrapped) {
      const origRender = composer.render.bind(composer);
      const w = function (...args) {
        const t0 = performance.now();
        const r = origRender(...args);
        const dt = performance.now() - t0;
        const rec = P.fn['composer.render'] || (P.fn['composer.render'] = { calls: 0, total: 0, max: 0 });
        rec.calls++; rec.total += dt; if (dt > rec.max) rec.max = dt;
        return r;
      };
      w.__perfWrapped = true;
      composer.render = w;
      wrapped.push('composer.render');
    }
    return wrapped;
  }, WRAP_NAMES);
}

async function sceneStats() {
  return evRetry(() => {
    const g = (n) => { try { return (0, eval)(n); } catch { return undefined; } };
    const scene = g('scene');
    const renderer = g('renderer');
    let objects = 0, meshes = 0, casters = 0, points = 0, lines = 0;
    const geos = new Set(), mats = new Set();
    if (scene) scene.traverse((o) => {
      objects++;
      if (o.isMesh) {
        meshes++;
        if (o.castShadow) casters++;
        if (o.geometry) geos.add(o.geometry);
        if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => mats.add(m));
      }
      if (o.isPoints) points++;
      if (o.isLine) lines++;
    });
    const colliders = g('mazeWallColliders');
    const obstacles = g('obstacles');
    const enemies = g('enemies');
    const puddings = g('puddingFloors');
    const rivers = g('chocoRivers');
    const dbg = typeof window.getSurpriseElementsDebug === 'function' ? window.getSurpriseElementsDebug() : null;
    let lights = 0, pointLights = 0;
    if (scene) scene.traverse((o) => { if (o.isLight) { lights++; if (o.isPointLight) pointLights++; } });
    return {
      objects, meshes, casters, points, lines, lights, pointLights,
      distinctGeometries: geos.size, distinctMaterials: mats.size,
      geometries: renderer ? renderer.info.memory.geometries : null,
      textures: renderer ? renderer.info.memory.textures : null,
      wallColliders: Array.isArray(colliders) ? colliders.length : null,
      obstacles: Array.isArray(obstacles) ? obstacles.length : null,
      enemies: Array.isArray(enemies) ? enemies.filter(e => e.alive).length : null,
      puddingFloors: Array.isArray(puddings) ? puddings.length : null,
      chocoRivers: Array.isArray(rivers) ? rivers.length : null,
      riverStripes: Array.isArray(rivers) ? rivers.reduce((n, r) => n + (r.stripes ? r.stripes.length : 0), 0) : null,
      surprise: dbg ? {
        wallMimics: dbg.wallMimics.length, pitfalls: dbg.pitfalls.length,
        rivers: dbg.chocoRivers.length, swarmZones: dbg.swarmZones.length, fakeExits: dbg.fakeExits.length,
      } : null,
      shadowAutoUpdate: renderer ? renderer.shadowMap.autoUpdate : null,
      pixelRatio: renderer ? renderer.getPixelRatio() : null,
    };
  });
}

async function startMeasure() {
  await evRetry(() => {
    const P = window.__perf;
    P.deltas = []; P.fn = {}; P.battleSeen = false; P.lastT = 0; P.running = true;
    const renderer = (0, eval)('renderer');
    renderer.info.autoReset = false;
    renderer.info.reset();
  });
}
async function stopMeasure() {
  return evRetry(() => {
    const P = window.__perf;
    P.running = false;
    const renderer = (0, eval)('renderer');
    const frames = Math.max(1, P.deltas.length);
    const info = {
      callsPerFrame: +(renderer.info.render.calls / frames).toFixed(1),
      trianglesPerFrame: Math.round(renderer.info.render.triangles / frames),
    };
    renderer.info.autoReset = true;
    const d = [...P.deltas].sort((a, b) => a - b);
    const pick = (q) => d.length ? d[Math.min(d.length - 1, Math.floor(q * d.length))] : 0;
    const avg = d.length ? d.reduce((a, b) => a + b, 0) / d.length : 0;
    const fn = Object.entries(P.fn)
      .map(([name, r]) => ({
        name, calls: r.calls,
        totalMs: +r.total.toFixed(1),
        perFrameMs: +(r.total / frames).toFixed(3),
        perCallMs: +(r.total / Math.max(1, r.calls)).toFixed(4),
        maxMs: +r.max.toFixed(2),
      }))
      .sort((a, b) => b.totalMs - a.totalMs);
    return {
      frames: d.length,
      avgMs: +avg.toFixed(2),
      p50Ms: +pick(0.5).toFixed(2),
      p95Ms: +pick(0.95).toFixed(2),
      maxMs: d.length ? +d[d.length - 1].toFixed(2) : 0,
      over34ms: d.filter(x => x > 34).length,
      over50ms: d.filter(x => x > 50).length,
      over100ms: d.filter(x => x > 100).length,
      battleSeen: P.battleSeen,
      render: info,
      fnTop: fn.slice(0, 14),
      fnAll: fn,
    };
  });
}

async function holdKey(key, ms) {
  await page.keyboard.down(key);
  await sleep(ms);
  await page.keyboard.up(key);
}
async function walkSquare(rounds = 2, legMs = 1200) {
  const legs = ['d', 's', 'a', 'w'];
  for (let r = 0; r < rounds; r++) {
    for (const k of legs) await holdKey(k, legMs);
  }
}
async function teleportToOpenCell() {
  return evRetry(() => {
    const g = (n) => { try { return (0, eval)(n); } catch { return undefined; } };
    const grid = g('currentMazeGrid');
    const cols = window.MAZE_COLS, rows = window.MAZE_ROWS;
    const cx = (c) => (0, eval)('cellToWorldX')(c);
    const cz = (r) => (0, eval)('cellToWorldZ')(r);
    const collides = (0, eval)('collidesWithWalls');
    const enemies = (g('enemies') || []).filter(e => e.alive);
    let best = null, bestScore = -1;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const x = cx(c), z = cz(r);
      if (collides(x, z, 0.6)) continue;
      // 四方へ少し歩ける広さがあること
      if (collides(x + 3, z, 0.5) || collides(x - 3, z, 0.5) || collides(x, z + 3, 0.5) || collides(x, z - 3, 0.5)) continue;
      let minD = Infinity;
      for (const e of enemies) minD = Math.min(minD, Math.hypot(x - e.mesh.position.x, z - e.mesh.position.z));
      if (minD > bestScore) { bestScore = minD; best = { x, z, r, c, minEnemyDist: +minD.toFixed(1) }; }
    }
    if (best) window.player.position.set(best.x, 0, best.z);
    return best;
  });
}

const results = { label: LABEL, conditions: {} };

await enterStageFloor('setupStage1Floor1');
const wrapped = await installInstrumentation();
log('wrapped:', (wrapped || []).join(','));
results.stage1Stats = await sceneStats();
log('stage1 stats:', JSON.stringify(results.stage1Stats));

async function framesSoFar() {
  const n = await ev(() => window.__perf ? window.__perf.deltas.length : 0);
  return typeof n === 'number' ? n : 0;
}
async function condition(name, setup, act, settleMs = 1500, targetFrames = 240, maxMs = 120000) {
  if (setup) await setup();
  await sleep(settleMs);
  await startMeasure();
  const t0 = Date.now();
  // act は1巡ぶんの動き。フレーム数が目標に達するまで繰り返す
  // (高負荷環境では実時間で切ると数フレームしか測れないため)。
  for (;;) {
    await act();
    if (await framesSoFar() >= targetFrames) break;
    if (Date.now() - t0 > maxMs) break;
    const battled = await ev(() => window.__perf ? window.__perf.battleSeen : false);
    if (battled) break;
  }
  const m = await stopMeasure();
  results.conditions[name] = m;
  log(`\n[${name}] frames=${m.frames} avg=${m.avgMs}ms p50=${m.p50Ms} p95=${m.p95Ms} max=${m.maxMs} >34ms:${m.over34ms} >50ms:${m.over50ms} >100ms:${m.over100ms} battle=${m.battleSeen}`);
  log(`  render calls/frame=${m.render.callsPerFrame} tris/frame=${m.render.trianglesPerFrame}`);
  for (const f of m.fnTop.slice(0, 8)) {
    log(`  ${f.name}: total=${f.totalMs}ms perFrame=${f.perFrameMs}ms calls=${f.calls} perCall=${f.perCallMs}ms max=${f.maxMs}ms`);
  }
  return m;
}



/* ---- 影キャスターの内訳と、小さいキャスターを外した場合の効果 ---- */
const spot = await teleportToOpenCell();
log('caster spot:', JSON.stringify(spot));
await sleep(2000);

const breakdown = await evRetry(() => {
  const g = (n) => { try { return (0, eval)(n); } catch { return undefined; } };
  const scene = g('scene');
  const buckets = [
    { name: 'r<0.15', max: 0.15, count: 0, tris: 0 },
    { name: '0.15-0.3', max: 0.3, count: 0, tris: 0 },
    { name: '0.3-0.6', max: 0.6, count: 0, tris: 0 },
    { name: '0.6-1.2', max: 1.2, count: 0, tris: 0 },
    { name: 'r>1.2', max: Infinity, count: 0, tris: 0 },
  ];
  const flat = { count: 0, tris: 0 }; // 高さ0.12未満(床の飾り等)
  let total = 0, totalTris = 0;
  const byParent = {};
  scene.traverse((o) => {
    if (!o.isMesh || !o.castShadow || !o.geometry) return;
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    const bs = o.geometry.boundingSphere;
    const bb = o.geometry.boundingBox;
    const ws = new (Object.getPrototypeOf(o.position).constructor)();
    o.getWorldScale(ws);
    const r = bs.radius * Math.max(ws.x, ws.y, ws.z);
    const h = (bb.max.y - bb.min.y) * ws.y;
    const idx = o.geometry.index;
    const tris = Math.round((idx ? idx.count : o.geometry.attributes.position.count) / 3);
    total++; totalTris += tris;
    for (const b of buckets) { if (r < b.max) { b.count++; b.tris += tris; break; } }
    if (h < 0.12) { flat.count++; flat.tris += tris; }
    const pn = o.parent ? (o.parent.name || o.parent.type || '?') : '?';
    const rec = byParent[pn] || (byParent[pn] = { count: 0, tris: 0 });
    rec.count++; rec.tris += tris;
  });
  const parents = Object.entries(byParent).map(([name, r]) => ({ name, ...r })).sort((a, b) => b.count - a.count).slice(0, 15);
  return { total, totalTris, buckets, flat, parents };
});
results.casterBreakdown = breakdown;
log('caster breakdown:', JSON.stringify(breakdown));

async function manualRender(label, setupCode) {
  const r = await evRetry((code) => {
    const g = (n) => { try { return (0, eval)(n); } catch { return undefined; } };
    const renderer = g('renderer'), scene = g('scene'), camera = g('camera'), sun = g('sun');
    const gl = renderer.getContext();
    // 元の castShadow を控えてから適用し、計測後に戻す
    const saved = [];
    scene.traverse((o) => { if (o.isMesh) saved.push([o, o.castShadow]); });
    new Function('renderer', 'scene', 'sun', code)(renderer, scene, sun);
    for (let i = 0; i < 3; i++) { renderer.render(scene, camera); gl.finish(); }
    renderer.info.autoReset = false;
    const times = [];
    let calls = 0, tris = 0;
    for (let i = 0; i < 20; i++) {
      renderer.info.reset();
      const t0 = performance.now();
      renderer.render(scene, camera);
      gl.finish();
      times.push(performance.now() - t0);
      calls = renderer.info.render.calls; tris = renderer.info.render.triangles;
    }
    renderer.info.autoReset = true;
    for (const [o, v] of saved) o.castShadow = v;
    renderer.shadowMap.autoUpdate = true;
    times.sort((a, b) => a - b);
    return {
      medianMs: +times[Math.floor(times.length / 2)].toFixed(2),
      avgMs: +(times.reduce((a, b) => a + b, 0) / times.length).toFixed(2),
      minMs: +times[0].toFixed(2),
      calls, tris,
    };
  }, setupCode);
  results.conditions[label] = r;
  log(`[manual:${label}] median=${r.medianMs}ms avg=${r.avgMs}ms min=${r.minMs}ms calls=${r.calls} tris=${r.tris}`);
  return r;
}

const CULL = (rMax, hMax) => `
  renderer.shadowMap.autoUpdate = true; if (sun) sun.castShadow = true;
  scene.traverse((o) => {
    if (!o.isMesh || !o.castShadow || !o.geometry) return;
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    const ws = o.getWorldScale(new THREE.Vector3());
    const r = o.geometry.boundingSphere.radius * Math.max(ws.x, ws.y, ws.z);
    const h = (o.geometry.boundingBox.max.y - o.geometry.boundingBox.min.y) * ws.y;
    if (r < ${rMax} || h < ${hMax}) o.castShadow = false;
  });`;

await manualRender('render-auto', `renderer.shadowMap.autoUpdate = true; if (sun) sun.castShadow = true;`);
await manualRender('render-cull-r0.2-h0.12', CULL(0.2, 0.12));
await manualRender('render-cull-r0.35-h0.2', CULL(0.35, 0.2));
await manualRender('render-cull-r0.6-h0.3', CULL(0.6, 0.3));
await manualRender('render-frozen', `renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true; if (sun) sun.castShadow = true;`);

const outPath = path.join(OUT, `${LABEL}.json`);
await writeFile(outPath, JSON.stringify(results, null, 2));
log('\nwrote', outPath);
await browser.close().catch(() => {});
server.kill();
