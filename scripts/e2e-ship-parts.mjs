#!/usr/bin/env node
/* =========================================================
   船移動 Phase 4 (船パーツ) の通し確認 (2026/12/06 追加)

   実ブラウザ (playwright-core + swiftshader) で
   「セーブ補完 → 出航 → 素の船で航行 (撮影+描画コール計測) →
    パーツ全装着で航行 (撮影+描画コール計測) → カスタマイズ画面を開く →
    セーブに shipParts が残ること」
   を確認する。
   使い方:
     npm run build
     node scripts/e2e-ship-parts.mjs
   出力: e2e-report/ship-parts/ に report.json とスクリーンショット。
   npm test には含めない (ブラウザが必要なため、他の e2e と同じ扱い)。
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'ship-parts');

let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch { console.error('playwright-core が見つかりません。'); process.exit(2); }
if (!existsSync(path.join(DIST, 'index.html'))) { console.error('dist/ がありません。先に npm run build を実行してください。'); process.exit(2); }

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
const results = [];
function record(id, ok, detail) {
  results.push({ id, ok, detail });
  console.log(`${ok ? '  [OK]  ' : '  [NG]  '} ${id}: ${detail}`);
}

const browser = await chromium.launch({
  headless: !process.env.E2E_HEADED,
  executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
  args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.on('pageerror', (e) => console.log('  [pageerror]', String(e).slice(0, 200)));

async function waitIslandControllable(timeoutMs = 300000) {
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > timeoutMs) throw new Error('島で動けるようにならない');
    const s = await page.evaluate(() => ({
      cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
      overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
    }));
    if (s.dlg) {
      await page.evaluate(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
      await sleep(120);
      continue;
    }
    if (!s.cut && s.island && s.overlay) break;
    await sleep(400);
  }
  await sleep(800);
}

async function closeLoginBonusIfOpen() {
  const visible = await page.evaluate(() => {
    const m = document.getElementById('login-bonus-modal');
    return !!m && (m.classList.contains('show') || getComputedStyle(m).display !== 'none');
  });
  if (visible) {
    await page.evaluate(() => { const b = document.getElementById('btn-login-bonus-close'); if (b) b.click(); });
    await sleep(500);
  }
  return visible;
}

// 島シーンは EffectComposer で描くため、autoReset を止めて2秒分を積算しフレームあたりに直す
async function measureDrawCalls() {
  return page.evaluate(async () => {
    islandRenderer.info.autoReset = false;
    islandRenderer.info.reset();
    const t0 = performance.now();
    let frames = 0;
    await new Promise((resolve) => {
      const tick = () => { frames++; if (performance.now() - t0 < 2000) requestAnimationFrame(tick); else resolve(); };
      requestAnimationFrame(tick);
    });
    const callsPerFrame = frames > 0 ? Math.round(islandRenderer.info.render.calls / frames) : 0;
    islandRenderer.info.autoReset = true;
    islandRenderer.info.reset();
    return { callsPerFrame, fps: Math.round(frames / 2) };
  });
}

try {
  /* ===== 1. 新規開始 → 島 ===== */
  await page.goto(BASE + 'index.html', { waitUntil: 'load', timeout: 120000 });
  await page.waitForSelector('#btn-title-new', { state: 'visible', timeout: 60000 });
  await page.evaluate(() => document.getElementById('btn-title-new').click());
  for (let i = 0; i < 20; i++) {
    const st = await page.evaluate(() => ({
      confirm: window.confirmDialogOpen === true,
      appearance: document.getElementById('appearance-modal')?.classList.contains('show'),
    }));
    if (st.appearance) break;
    if (st.confirm) {
      await page.evaluate(() => document.getElementById('btn-generic-confirm-yes').click());
      break;
    }
    await sleep(500);
  }
  await page.waitForSelector('#btn-appearance-start', { state: 'visible', timeout: 60000 });
  await page.evaluate(() => document.getElementById('btn-appearance-start').click());
  await waitIslandControllable();
  record('boot', true, '新規開始→島に到着');

  /* ===== 2. ステージ1クリア済みを仕込んで保存 → リロード ===== */
  await page.evaluate(() => {
    openedChestIds.add('stage-cleared:1');
    if (typeof STAGES !== 'undefined') STAGES.forEach(s => { if (s.no === 2) s.unlocked = true; });
    storyFlags.seenTakeoIslandTutorial = true;
    storyFlags.metTakeo = true;
    storyFlags.drawnFirstAlly = true;
    if (typeof party !== 'undefined' && party.length === 0 && typeof deserializeMonster === 'function') {
      const t = ENEMY_TYPES.find(x => x && x.name);
      const m = deserializeMonster({ typeName: t.name, hp: 60, maxHp: 60, atk: 12, level: 5, exp: 0, rarity: 3, mp: 30, maxMp: 30, evolved: false, freshnessElapsedMs: 0, equips: { '頭': null, '服': null, '足': null } }, () => null);
      if (m) party.push(m);
    }
    saveGame(false);
  });
  await sleep(600);
  await page.reload({ waitUntil: 'load', timeout: 120000 });
  await page.waitForSelector('#btn-title-continue', { state: 'visible', timeout: 60000 });
  await page.evaluate(() => document.getElementById('btn-title-continue').click());
  await waitIslandControllable();
  await closeLoginBonusIfOpen();
  const apiReady = await page.evaluate(() => ({
    sailing: typeof window.startSailing === 'function',
    parts: typeof window.grantShipPart === 'function' && typeof window.openShipPartsUI === 'function',
    unlocked: typeof window.isSailingUnlocked === 'function' ? window.isSailingUnlocked() : false,
  }));
  record('api', apiReady.sailing && apiReady.parts && apiReady.unlocked,
    `startSailing=${apiReady.sailing} shipParts API=${apiReady.parts} 航行解放=${apiReady.unlocked}`);

  /* ===== 3. 素の船で出航 → 撮影と描画コール ===== */
  await page.evaluate(() => { window.startSailing(); });
  await sleep(2500);
  const activePlain = await page.evaluate(() => window.isSailingActive ? window.isSailingActive() : false);
  record('depart', activePlain, `航行中=${activePlain}`);
  const perfPlain = await measureDrawCalls();
  await page.screenshot({ path: path.join(OUT, 'sailing-plain.png') });
  record('perf-plain', perfPlain.callsPerFrame > 0,
    `素の船: draw calls/フレーム≈${perfPlain.callsPerFrame} / FPS(swiftshader参考)=${perfPlain.fps}`);

  /* ===== 4. パーツ全装着 → 撮影と描画コール ===== */
  const grantResult = await page.evaluate(() => {
    const keys = ['hull_gold', 'cannon_gold', 'sail_big', 'figurehead_star'];
    const granted = keys.map(k => window.grantShipPart(k));
    return { granted, equipped: window.getEquippedShipParts() };
  });
  const allEquipped = grantResult.granted.every(Boolean)
    && grantResult.equipped.hull === 'hull_gold'
    && grantResult.equipped.cannon === 'cannon_gold'
    && grantResult.equipped.sail === 'sail_big'
    && grantResult.equipped.figurehead === 'figurehead_star';
  record('grant', allEquipped, `入手と自動装着: ${JSON.stringify(grantResult.equipped)}`);
  await sleep(1200);
  const perfParts = await measureDrawCalls();
  await page.screenshot({ path: path.join(OUT, 'sailing-parts.png') });
  record('perf-parts', perfParts.callsPerFrame > 0,
    `全装着: draw calls/フレーム≈${perfParts.callsPerFrame} (素との差 ${perfParts.callsPerFrame - perfPlain.callsPerFrame}) / FPS=${perfParts.fps}`);

  /* ===== 5. 帰還 → カスタマイズ画面とセーブ確認 ===== */
  await page.evaluate(() => { if (window.endSailingMode) window.endSailingMode(true); });
  await sleep(1500);
  await page.evaluate(() => { window.coins = 5000; window.openShipPartsUI(); });
  await sleep(800);
  const uiState = await page.evaluate(() => {
    const m = document.getElementById('ship-parts-modal');
    const shown = !!m && getComputedStyle(m).display !== 'none' && m.getClientRects().length > 0;
    // 2026/12/07 刷新: スロット選択式になったため、一覧は選択中の部位だけが出る
    const slots = document.querySelectorAll('#ship-parts-slots .ship-slot-btn').length;
    const rows = document.querySelectorAll('#ship-parts-list .ship-part-row').length;
    const buyBtns = document.querySelectorAll('#ship-parts-list button[data-action="buy"]').length;
    const perfRows = document.querySelectorAll('#ship-parts-perf .ship-perf-row').length;
    return { shown, slots, rows, buyBtns, perfRows };
  });
  record('ui', uiState.shown && uiState.slots === 5 && uiState.rows >= 4 && uiState.perfRows === 4,
    `カスタマイズ画面 表示=${uiState.shown} スロット=${uiState.slots} 行数=${uiState.rows} 購入ボタン=${uiState.buyBtns} 性能行=${uiState.perfRows}`);
  await page.screenshot({ path: path.join(OUT, 'parts-ui.png') });
  await page.evaluate(() => window.closeShipPartsUI());
  await sleep(400);
  const saveCheck = await page.evaluate(() => {
    saveGame(false);
    const raw = localStorage.getItem('capture_rpg_save_v1');
    const data = raw ? JSON.parse(raw) : null;
    const sp = data && data.sailing && data.sailing.shipParts;
    return { owned: sp ? sp.owned : null, equipped: sp ? sp.equipped : null };
  });
  record('save', Array.isArray(saveCheck.owned) && saveCheck.owned.includes('hull_gold')
    && saveCheck.equipped && saveCheck.equipped.sail === 'sail_big',
    `セーブの shipParts: owned=${JSON.stringify(saveCheck.owned)}`);

  const failed = results.filter(r => !r.ok);
  await writeFile(path.join(OUT, 'report.json'), JSON.stringify({ results, perfPlain, perfParts }, null, 2));
  console.log(failed.length ? `\nNG: ${failed.length} 件` : '\n全項目 OK');
  process.exitCode = failed.length ? 1 : 0;
} catch (e) {
  console.error('E2E 失敗:', e);
  try { await page.screenshot({ path: path.join(OUT, 'error.png') }); } catch { /* ignore */ }
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
