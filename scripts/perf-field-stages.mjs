#!/usr/bin/env node
/* =========================================================
   フィールド(迷宮)全ステージの描画コスト計測 (2026/12/05 追加)

   perf-audit.mjs の起動フロー(タイトル→導入→島)を流用し、
   ステージ1〜17・イベント101〜104へ順番に出発して、
   フィールドレンダラー(renderer/scene)の構造的な重さを測る。
     ・入口視点での 1フレーム平均ドローコール/三角形 (実測)
     ・フラスタムカリングを切った全描画ドローコール (シーン全体の上限)
     ・シーン走査: メッシュ数/ジオメトリ種/マテリアル数と内訳
   試練(EX)はステージ10内のアリーナ戦で独立フィールドが無いため対象外
   (ステージ10のフィールド計測に含まれる)。
   swiftshader 実行のため FPS の絶対値は意味を持たない。相対比較専用。
   使い方:
     npm run build
     node scripts/perf-field-stages.mjs [stageNo,...]   (省略時は全ステージ)
   出力: 標準出力に JSON。
   ========================================================= */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');

let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch { console.error('playwright-core が見つかりません。'); process.exit(2); }
if (!existsSync(path.join(DIST, 'index.html'))) { console.error('dist/ がありません。先に npm run build を実行してください。'); process.exit(2); }

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mp3', '.wav': 'audio/wav', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.webmanifest': 'application/json', '.webp': 'image/webp' };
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

const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
  args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage({ viewport: { width: 914, height: 412 }, isMobile: true, hasTouch: true });
page.on('pageerror', e => console.error('[pageerror]', String(e).slice(0, 200)));

/* ---- 起動: タイトル→はじめから→見た目選択→導入送り→島 (perf-audit.mjs と同じ) ---- */
await page.goto(BASE + 'index.html', { waitUntil: 'load', timeout: 120000 });
await page.waitForSelector('#btn-title-new', { state: 'visible', timeout: 60000 });
await page.evaluate(() => document.getElementById('btn-title-new')?.click());
for (let i = 0; i < 40; i++) {
  const shown = await page.evaluate(() => {
    const m = document.getElementById('appearance-modal');
    return !!m && (m.classList.contains('show') || m.style.display === 'flex' || m.style.display === 'block');
  });
  if (shown) break;
  await page.evaluate(() => {
    if (typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen) {
      const btns = Array.from(document.querySelectorAll('#confirm-dialog button, .confirm-dialog button'));
      const yes = btns.find(b => /はい|OK|はじめる|すすむ/.test(b.textContent || '')) || btns[0];
      if (yes) yes.click();
    }
  });
  await sleep(500);
}
await page.evaluate(() => document.getElementById('btn-appearance-start')?.click());
for (let i = 0; i < 60; i++) {
  const closed = await page.evaluate(() => typeof titleScreenOpen !== 'undefined' && !titleScreenOpen);
  if (closed) break;
  await sleep(500);
}
await sleep(1000);
{
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > 300000) throw new Error('導入が終わらない');
    const s = await page.evaluate(() => ({
      cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : (window.dialogueOpen || false),
      island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
    }));
    if (s.dlg) { await page.evaluate(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); await sleep(120); continue; }
    if (!s.cut && s.island && Date.now() - t0 > 5000) break;
    await sleep(400);
  }
}
await sleep(1500);
await page.evaluate(() => { if (typeof closeAllVisibleOverlays === 'function') closeAllVisibleOverlays(); });
await sleep(600);

/* 全ステージ解放＋出発カットシーンをスキップ可能にしておく */
await page.evaluate(() => {
  if (typeof STAGES !== 'undefined' && Array.isArray(STAGES)) STAGES.forEach(s => { s.unlocked = true; });
  if (typeof storyFlags !== 'undefined') storyFlags.departureCutsceneSeen = true;
});

/* ---- 計測本体 ---- */
const MEASURE_VIEW = ({ frames }) => new Promise((resolve) => {
  const renderer = (0, eval)('renderer');
  const scene = (0, eval)('scene');
  if (!renderer) { resolve({ error: 'no renderer' }); return; }
  renderer.info.autoReset = false;
  renderer.info.reset();
  let n = 0;
  const step = () => {
    n++;
    if (n >= frames) {
      const info = {
        callsPerFrame: +(renderer.info.render.calls / frames).toFixed(1),
        trianglesPerFrame: Math.round(renderer.info.render.triangles / frames),
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures,
      };
      renderer.info.autoReset = true;
      resolve(info);
    } else requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
});

/* 手動描画で測る (ループが止まっている場面用) 。full=true でフラスタムカリングを切って全描画 */
const MEASURE_MANUAL = ({ full }) => {
  const renderer = (0, eval)('renderer');
  const scene = (0, eval)('scene');
  const composer = (0, eval)('composer');
  const saved = [];
  if (full) scene.traverse(o => { if ('frustumCulled' in o) { saved.push([o, o.frustumCulled]); o.frustumCulled = false; } });
  renderer.info.autoReset = false; renderer.info.reset();
  const N = 5;
  for (let i = 0; i < N; i++) composer.render();
  const r = {
    callsPerRender: +(renderer.info.render.calls / N).toFixed(1),
    trianglesPerRender: Math.round(renderer.info.render.triangles / N),
  };
  renderer.info.autoReset = true;
  saved.forEach(([o, v]) => { o.frustumCulled = v; });
  return r;
};

/* シーン内訳: メッシュ総数、ジオメトリ種別、名前付き祖先グループ別、マテリアル共有状況 */
const SCAN_SCENE = () => {
  const scene = (0, eval)('scene');
  let objects = 0, meshes = 0, points = 0, lines = 0, casters = 0;
  const geos = new Set(), mats = new Set();
  const geoTypeCount = {};
  const groupCount = {};
  const matCount = {};
  const shadowCombo = {};
  scene.traverse((o) => {
    objects++;
    if (o.isPoints) points++;
    if (o.isLine) lines++;
    if (!o.isMesh) return;
    meshes++;
    if (o.castShadow) casters++;
    if (o.geometry) {
      geos.add(o.geometry);
      const t = o.geometry.type || o.geometry.constructor.name;
      geoTypeCount[t] = (geoTypeCount[t] || 0) + 1;
    }
    const ms = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
    ms.forEach(m => { mats.add(m); matCount[m.uuid] = (matCount[m.uuid] || 0) + 1; });
    /* 名前付きの最も近い祖先 (無ければ自分自身の名前、それも無ければ root) */
    let g = o, label = '';
    while (g && g !== scene) { if (g.name) { label = g.name; break; } g = g.parent; }
    if (!label) label = '(unnamed)';
    groupCount[label] = (groupCount[label] || 0) + 1;
    const sc = (o.castShadow ? 'C' : '-') + (o.receiveShadow ? 'R' : '-');
    shadowCombo[sc] = (shadowCombo[sc] || 0) + 1;
  });
  const top = (obj, n) => Object.entries(obj).sort((a, b) => b[1] - a[1]).slice(0, n);
  /* カテゴリ別内訳: 既知のグローバル配列配下のメッシュ数を数える */
  const countUnder = (roots) => {
    let n = 0;
    (roots || []).forEach(r => { if (r && r.traverse) r.traverse(o => { if (o.isMesh) n++; }); });
    return n;
  };
  const g = (name) => { try { return (0, eval)(name); } catch { return undefined; } };
  const wallMeshes = g('mazeWallMeshes') || [];
  const wallPosKeys = new Set(wallMeshes.map(m => {
    if (m.geometry && !m.geometry.boundingBox) m.geometry.computeBoundingBox();
    const bb = m.geometry && m.geometry.boundingBox;
    const gs = bb ? [Math.round((bb.max.x - bb.min.x) * 100) / 100, Math.round((bb.max.y - bb.min.y) * 100) / 100, Math.round((bb.max.z - bb.min.z) * 100) / 100].join('x') : '?';
    return [Math.round(m.position.x * 100) / 100, Math.round(m.position.z * 100) / 100, Math.round((m.rotation.y || 0) * 100) / 100, gs].join(',');
  }));
  const wallGeoSet = new Set(wallMeshes.map(m => m.geometry));
  const categories = {
    wallMeshes: wallMeshes.length,
    wallUniquePositions: wallPosKeys.size,
    wallDistinctGeometries: wallGeoSet.size,
    wallColliders: (g('mazeWallColliders') || []).length,
    decorationMeshes: countUnder(g('stageDecorations')),
    enemyMeshes: countUnder((g('enemies') || []).map(e => e.mesh)),
    chestMeshes: countUnder((g('chests') || []).map(c => c.mesh)),
    torchMeshes: countUnder(g('torches')),
    healSpotMeshes: countUnder((g('healSpots') || []).map(h => h.mesh)),
    villagerMeshes: countUnder((g('villagerNPCs') || []).map(v => v.mesh)),
  };
  return {
    objects, meshes, points, lines, casters,
    distinctGeometries: geos.size, distinctMaterials: mats.size,
    topGeoTypes: top(geoTypeCount, 10),
    topGroups: top(groupCount, 15),
    topMaterialMeshCounts: top(matCount, 10).map(([, c]) => c),
    shadowCombos: shadowCombo,
    categories,
  };
};

async function departTo(no) {
  const isEvent = no >= 100;
  await page.evaluate(({ n, ev }) => {
    const fn = ev ? window['setupStage' + n + 'Floor1'] : window['setupStage' + n];
    if (typeof fn !== 'function') throw new Error('setup fn missing for ' + n);
    playDepartureCutscene(fn);
  }, { n: no, ev: isEvent });
  /* カットシーンをスキップ (2回目以降扱い) */
  await sleep(600);
  await page.evaluate(() => window.dispatchEvent(new PointerEvent('pointerdown')));
  /* 入場完了待ち: currentStageNo が一致し、島オーバーレイが閉じていること */
  const t0 = Date.now();
  while (Date.now() - t0 < 45000) {
    const s = await page.evaluate(() => ({
      no: typeof currentStageNo !== 'undefined' ? currentStageNo : null,
      island: document.getElementById('island-overlay')?.style.display !== 'none',
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : false,
    }));
    if (s.dlg) { await page.evaluate(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); await sleep(150); continue; }
    if (!s.cut && !s.island && s.no !== null) break;
    await sleep(400);
  }
  await sleep(1800);
  /* 入場直後の会話が残っていれば送る */
  for (let i = 0; i < 30; i++) {
    const dlg = await page.evaluate(() => typeof dialogueOpen !== 'undefined' ? dialogueOpen : false);
    if (!dlg) break;
    await page.evaluate(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
    await sleep(150);
  }
  await page.evaluate(() => { if (typeof closeAllVisibleOverlays === 'function') closeAllVisibleOverlays(); });
  await sleep(400);
}

async function backToIsland() {
  await page.evaluate(() => {
    const b = document.getElementById('btn-back-to-island') || Array.from(document.querySelectorAll('button')).find(x => /島にもどる|島へもどる/.test(x.textContent || ''));
    if (b) b.click();
  });
  const t0 = Date.now();
  while (Date.now() - t0 < 30000) {
    const s = await page.evaluate(() => ({
      island: document.getElementById('island-overlay')?.style.display !== 'none',
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
    }));
    if (s.dlg) { await page.evaluate(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); await sleep(150); continue; }
    if (s.island) break;
    await sleep(400);
  }
  await sleep(800);
  await page.evaluate(() => { if (typeof closeAllVisibleOverlays === 'function') closeAllVisibleOverlays(); });
  await sleep(400);
}

const ALL = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 101, 102, 103, 104];
const targets = process.argv[2] ? process.argv[2].split(',').map(Number) : ALL;
const out = {};

/* 村経由でしか入れない迷路フロアを直接呼んで測る (ステージ1・13の1階) */
async function measureDirectFloor(key, fnName) {
  console.error(`[fieldperf] floor ${key}...`);
  try {
    await page.evaluate((fn) => {
      const f = window[fn] || (0, eval)(fn);
      if (typeof f !== 'function') throw new Error('floor fn missing: ' + fn);
      f();
    }, fnName);
    await sleep(2500);
    for (let i = 0; i < 20; i++) {
      const dlg = await page.evaluate(() => typeof dialogueOpen !== 'undefined' ? dialogueOpen : false);
      if (!dlg) break;
      await page.evaluate(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
      await sleep(150);
    }
    await page.evaluate(() => { if (typeof closeAllVisibleOverlays === 'function') closeAllVisibleOverlays(); });
    await sleep(400);
    const viewManual = await page.evaluate(MEASURE_MANUAL, { full: false });
    const fullManual = await page.evaluate(MEASURE_MANUAL, { full: true });
    const scan = await page.evaluate(SCAN_SCENE);
    const state = await page.evaluate(() => ({
      currentStageNo: typeof currentStageNo !== 'undefined' ? currentStageNo : null,
      enemies: typeof enemies !== 'undefined' ? enemies.length : null,
    }));
    out[key] = { viewManual, fullManual, scan, state };
  } catch (e) {
    out[key] = { error: String(e && e.message || e) };
  }
}

for (const no of targets) {
  console.error(`[fieldperf] stage ${no}...`);
  try {
    await departTo(no);
    const view = await page.evaluate(MEASURE_VIEW, { frames: 30 });
    const viewManual = await page.evaluate(MEASURE_MANUAL, { full: false });
    const fullManual = await page.evaluate(MEASURE_MANUAL, { full: true });
    const scan = await page.evaluate(SCAN_SCENE);
    const state = await page.evaluate(() => ({
      currentStageNo: typeof currentStageNo !== 'undefined' ? currentStageNo : null,
      enemies: typeof enemies !== 'undefined' ? enemies.length : null,
    }));
    out[no] = { view, viewManual, fullManual, scan, state };
  } catch (e) {
    out[no] = { error: String(e && e.message || e) };
  }
  if (no === 1) await measureDirectFloor('1F1', 'setupStage1Floor1');
  if (no === 13) await measureDirectFloor('13F1', 'setupStage13Floor1');
  try { await backToIsland(); } catch (e) { console.error('[fieldperf] backToIsland failed', e); }
}
console.log(JSON.stringify(out, null, 2));
await browser.close();
server.close();
