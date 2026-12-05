#!/usr/bin/env node
/* =========================================================
   モバイル性能の構造計測 (2026/12/05 追加)

   目的: 実機の代わりに「構造的な重さ」を測る。
     ・各レンダラーの 1フレームあたりドローコール数 / 三角形数
       (renderer.info を autoReset=false にして複数フレーム分を積算し、平均化)
     ・シーン内のオブジェクト数、ジオメトリ/テクスチャの保持数
     ・場面遷移を繰り返したときの保持数の増え方 (破棄漏れの検出)
     ・毎フレーム走る DOM 判定 (isAnyOverlayVisible 等) の単体コスト
   swiftshader 実行のため FPS の絶対値は意味を持たない。相対比較専用。
   使い方:
     npm run build
     node scripts/perf-audit.mjs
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

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.webp': 'image/webp' };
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

const out = {};

/* 指定レンダラーの「1フレーム平均ドローコール/三角形」と保持数を測る
   フィールド用レンダラーは window に載っていない素のグローバル let なので、
   名前を eval で解決する (window[名前] では取れない)。 */
const MEASURE_RENDERER = ({ rendererName, sceneName, frames }) => new Promise((resolve) => {
  const renderer = (0, eval)(rendererName);
  const scene = sceneName ? (0, eval)(sceneName) : null;
  if (!renderer) { resolve({ error: 'no renderer ' + rendererName }); return; }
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
        programs: renderer.info.programs ? renderer.info.programs.length : null,
      };
      renderer.info.autoReset = true;
      if (scene) {
        let objects = 0, meshes = 0, points = 0;
        const geos = new Set(), mats = new Set();
        scene.traverse((o) => {
          objects++;
          if (o.isMesh) { meshes++; if (o.geometry) geos.add(o.geometry); if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => mats.add(m)); }
          if (o.isPoints) points++;
        });
        info.scene = { objects, meshes, points, distinctGeometries: geos.size, distinctMaterials: mats.size };
      }
      resolve(info);
    } else requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
});

await page.goto(BASE + 'index.html', { waitUntil: 'load', timeout: 120000 });
await page.waitForSelector('#btn-title-new', { state: 'visible', timeout: 60000 });
/* 「はじめから」は1回だけ押す。まず確認ダイアログが出るので「はい」系を押してから、
   見た目選択モーダルが出るまで待つ。 */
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
/* タイトルが実際に閉じるまで待つ (animate の分岐が切り替わる条件) */
for (let i = 0; i < 60; i++) {
  const closed = await page.evaluate(() => typeof titleScreenOpen !== 'undefined' && !titleScreenOpen);
  if (closed) break;
  await sleep(500);
}
await sleep(1000);

/* 導入を送り切る */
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
/* ログインボーナス等が開いていたら閉じる */
await page.evaluate(() => { if (typeof closeAllVisibleOverlays === 'function') closeAllVisibleOverlays(); });
await sleep(600);

/* 全ステージ解放を仕込む */
await page.evaluate(() => {
  if (typeof STAGES !== 'undefined' && Array.isArray(STAGES)) STAGES.forEach(s => { s.unlocked = true; });
});

/* ---- 島 ---- */
console.error("[perf] island..."); out.island = await page.evaluate(MEASURE_RENDERER, { rendererName: 'islandRenderer', sceneName: 'islandScene', frames: 30 });

/* ---- 毎フレーム DOM 判定の単体コスト ---- */
console.error("[perf] cpu..."); out.cpu = await page.evaluate(() => {
  const bench = (fn, n) => {
    if (typeof fn !== 'function') return null;
    fn(); // warmup
    const t0 = performance.now();
    for (let i = 0; i < n; i++) fn();
    return +(((performance.now() - t0) / n) * 1000).toFixed(1); // µs/call
  };
  return {
    isAnyOverlayVisible_us: bench(window.isAnyOverlayVisible, 2000),
    isFieldMenuOpen_us: bench(window.isFieldMenuOpen, 2000),
    domOverlayCount: document.querySelectorAll('.modal-overlay, .pvp-overlay, #dex-new-registration').length,
    domTotalElements: document.querySelectorAll('*').length,
  };
});

/* ---- ステージ1へ出発 ---- */
async function departToStage1() {
  await page.evaluate(() => { if (typeof openStageSelectScreen === 'function') openStageSelectScreen(); });
  await sleep(900);
  /* ステージ1のタイルをクリック (一覧は .stage-list-item、文言は「1. ケーキのしま」形式) */
  const clicked = await page.evaluate(() => {
    const tiles = Array.from(document.querySelectorAll('#stage-select-grid .stage-list-item'));
    const t = tiles.find(el => /1\. /.test(el.textContent || ''));
    if (t) { t.click(); return true; }
    return false;
  });
  if (!clicked) console.error('[perf] stage1 tile not found');
  await sleep(700);
  await page.evaluate(() => { const b = document.getElementById('btn-depart'); if (b && !b.disabled) b.click(); });
  /* 確認ダイアログが出たら「はい」系を押す */
  for (let i = 0; i < 40; i++) {
    await sleep(500);
    const st = await page.evaluate(() => ({
      island: document.getElementById('island-overlay')?.style.display !== 'none',
      confirm: typeof confirmDialogOpen !== 'undefined' ? confirmDialogOpen : false,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
    }));
    if (st.confirm) {
      await page.evaluate(() => {
        const btns = Array.from(document.querySelectorAll('#confirm-dialog button, .confirm-dialog button'));
        const yes = btns.find(b => /はい|OK|出発|すすむ/.test(b.textContent || '')) || btns[0];
        if (yes) yes.click();
      });
      continue;
    }
    if (st.dlg) { await page.evaluate(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); continue; }
    if (!st.island) break;
  }
  /* 敵がスポーンするまで待つ (フィールド分岐が回り始めた証拠) */
  for (let i = 0; i < 60; i++) {
    const n = await page.evaluate(() => typeof enemies !== 'undefined' ? enemies.length : 0);
    if (n > 0) break;
    await sleep(500);
  }
  await sleep(1500);
}
console.error("[perf] depart..."); await departToStage1();
console.error("[perf] field..."); out.fieldStage1 = await page.evaluate(MEASURE_RENDERER, { rendererName: 'renderer', sceneName: 'scene', frames: 30 });
/* ループ経由で測れなかった場合は composer を手動で回して1描画分を測る (村など場面はそのまま) */
if (!out.fieldStage1 || !out.fieldStage1.callsPerFrame) {
  out.fieldStage1Manual = await page.evaluate(() => {
    renderer.info.autoReset = false; renderer.info.reset();
    const N = 10;
    for (let i = 0; i < N; i++) composer.render();
    const r = { callsPerRender: +(renderer.info.render.calls / N).toFixed(1), trianglesPerRender: Math.round(renderer.info.render.triangles / N), geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures };
    renderer.info.autoReset = true;
    return r;
  });
}
out.fieldState = await page.evaluate(() => ({
  islandOverlayDisplay: document.getElementById('island-overlay')?.style.display,
  enemies: typeof enemies !== 'undefined' ? enemies.length : null,
  currentStageNo: typeof currentStageNo !== 'undefined' ? currentStageNo : null,
}));

/* ---- 戦闘 (ステージ1の敵とエンカウント相当) ---- */
await page.evaluate(() => {
  if (typeof enemies !== 'undefined' && enemies.length && typeof startBattle === 'function') {
    startBattle(enemies[0]);
  }
});
await sleep(3500);
console.error("[perf] battle..."); out.battle = await page.evaluate(MEASURE_RENDERER, { rendererName: 'battleRenderer', sceneName: 'battleScene', frames: 30 });
out.battleState = await page.evaluate(() => ({
  inBattle: typeof battleState !== 'undefined' && !!battleState,
  enemyModels: typeof enemyBattleModels !== 'undefined' ? enemyBattleModels.length : null,
}));

/* ---- 最終形態 (のこりび菌王) の炎まわり: モデル単体を戦闘シーンに足して差分を測る ---- */
console.error("[perf] ember..."); out.ember = await page.evaluate(() => new Promise((resolve) => {
  const res = {};
  try {
    const model = buildKinKingEmber();
    model.position.set(0, 0, -2);
    battleScene.add(model);
    /* 火の粉プールを発生させる */
    for (let i = 0; i < 5; i++) updateEmberKingFx(model, 0);
    let sparkMeshes = 0, sparkGeos = new Set();
    model.traverse(o => { if (o.isMesh) { sparkMeshes++; if (o.geometry) sparkGeos.add(o.geometry); } });
    res.modelMeshes = sparkMeshes;
    res.modelDistinctGeometries = sparkGeos.size;
    /* 戦闘シーンは battleState が無いとループ描画されないため、composer を手動で回して測る */
    const manualRender = () => {
      battleRenderer.info.autoReset = false; battleRenderer.info.reset();
      const N = 10;
      for (let i = 0; i < N; i++) { updateEmberKingFx(model, 0); battleComposer.render(); }
      const r = { callsPerRender: +(battleRenderer.info.render.calls / N).toFixed(1), trianglesPerRender: Math.round(battleRenderer.info.render.triangles / N) };
      battleRenderer.info.autoReset = true;
      return r;
    };
    res.manualWithModel = manualRender();
    battleRenderer.info.autoReset = false;
    battleRenderer.info.reset();
    let n = 0; const frames = 20;
    const step = () => {
      updateEmberKingFx(model, 0);
      n++;
      if (n >= frames) {
        res.withModel = { callsPerFrame: +(battleRenderer.info.render.calls / frames).toFixed(1), trianglesPerFrame: Math.round(battleRenderer.info.render.triangles / frames) };
        battleScene.remove(model);
        /* モデル無しでも手動描画で測る */
        battleRenderer.info.autoReset = false; battleRenderer.info.reset();
        { const N = 10; for (let i = 0; i < N; i++) battleComposer.render();
          res.manualWithoutModel = { callsPerRender: +(battleRenderer.info.render.calls / N).toFixed(1), trianglesPerRender: Math.round(battleRenderer.info.render.triangles / N) }; }
        battleRenderer.info.reset();
        let m = 0;
        const step2 = () => {
          m++;
          if (m >= frames) {
            res.withoutModel = { callsPerFrame: +(battleRenderer.info.render.calls / frames).toFixed(1), trianglesPerFrame: Math.round(battleRenderer.info.render.triangles / frames) };
            battleRenderer.info.autoReset = true;
            resolve(res);
          } else requestAnimationFrame(step2);
        };
        requestAnimationFrame(step2);
      } else requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  } catch (e) { res.error = String(e && e.message || e); resolve(res); }
}));

/* ---- 遷移の繰り返しで保持数が増えるか (島→ステージ→島 を2往復) ---- */
async function backToIsland() {
  await page.evaluate(() => {
    /* 戦闘中なら終わらせる代わりに、島へ戻る既存の導線を使う */
    const b = document.getElementById('btn-back-to-island') || Array.from(document.querySelectorAll('button')).find(x => /島にもどる|島へもどる/.test(x.textContent || ''));
    if (b) b.click();
  });
  await sleep(2500);
  await page.evaluate(() => { if (typeof closeAllVisibleOverlays === 'function') closeAllVisibleOverlays(); });
  await sleep(800);
}
const memSnapshot = () => page.evaluate(() => ({
  field: { geo: renderer.info.memory.geometries, tex: renderer.info.memory.textures },
  island: { geo: islandRenderer.info.memory.geometries, tex: islandRenderer.info.memory.textures },
  battle: { geo: battleRenderer.info.memory.geometries, tex: battleRenderer.info.memory.textures },
}));
console.error("[perf] cycles..."); out.memBeforeCycles = await memSnapshot();
await backToIsland();
console.error("[perf] depart..."); await departToStage1();
await backToIsland();
out.memAfterCycles = await memSnapshot();
out.islandAfterCycles = await page.evaluate(MEASURE_RENDERER, { rendererName: 'islandRenderer', sceneName: 'islandScene', frames: 30 });

console.log(JSON.stringify(out, null, 2));
await browser.close();
server.close();
