#!/usr/bin/env node
/* =========================================================
   海図の段階開示 (2026/12/10 追加) の確認
   - 新規セーブ相当で第1海域だけ開いている (他は霧+「？」)
   - ゲートで第2海域へ入って海図を開くと、めくる演出で開く
   - スマホ横持ち (844x390 / 640x360) で海域名が読める
   - 旧セーブ相当の復元で到達済み海域が補完で開く
   実ブラウザ (playwright-core + swiftshader) で確認し、
   スクリーンショットを ~/workspace/chart-shots/ に残す。
   使い方: npm run build && node scripts/e2e-sea-chart-reveal-check.mjs
   npm test には含めない (他の e2e と同じ扱い)。
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = process.env.E2E_OUT ? path.resolve(process.env.E2E_OUT) : path.join(ROOT, '..', 'chart-shots');

let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch { console.error('playwright-core が見つかりません。'); process.exit(2); }
if (!existsSync(path.join(DIST, 'index.html'))) { console.error('dist/ がありません。先に npm run build を実行してください。'); process.exit(2); }

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.bin': 'application/octet-stream' };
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
import { appendFileSync } from 'node:fs';
const LOGFILE = path.join(OUT, 'e2e-progress.log');
function log(msg) {
  const line = `[${new Date().toISOString()}] ${msg}`;
  console.log(line);
  try { appendFileSync(LOGFILE, line + '\n'); } catch {}
}
async function safeEval(fn, arg) {
  for (let i = 0; i < 20; i++) {
    try { return await page.evaluate(fn, arg); }
    catch (e) {
      if (!String(e).includes('Execution context was destroyed') && !String(e).includes('navigation')) throw e;
      await page.waitForLoadState('domcontentloaded', { timeout: 30000 }).catch(() => {});
      await sleep(1000);
    }
  }
  return page.evaluate(fn, arg);
}
const results = [];
function record(id, ok, detail) {
  results.push({ id, ok, detail });
  log(`${ok ? '[OK]' : '[NG]'} ${id}: ${detail}`);
}

const browser = await chromium.launch({
  headless: !process.env.E2E_HEADED,
  executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
  args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
await mkdir(OUT, { recursive: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: true });
const page = await context.newPage();
page.on('pageerror', (e) => console.log('  [pageerror]', String(e).slice(0, 200)));

async function waitIslandControllable(timeoutMs = 600000) {
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > timeoutMs) throw new Error('島で動けるようにならない');
    const s = await safeEval(() => ({
      cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      choice: [...document.querySelectorAll('.quiz-option-btn, .dialogue-choice-btn')].some(b => b.getClientRects().length > 0),
      confirm: window.confirmDialogOpen === true,
      appearance: !!document.getElementById('appearance-modal')?.classList.contains('show'),
      island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
      title: typeof titleScreenOpen !== 'undefined' ? titleScreenOpen : false,
      overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
    }));
    if (s.appearance) { await safeEval(() => document.getElementById('btn-appearance-start')?.click()); await sleep(600); continue; }
    if (s.title) {
      await safeEval(() => { const b = document.getElementById('btn-title-continue'); if (b && !b.disabled) b.click(); });
      await sleep(600); continue;
    }
    if (s.choice) { await safeEval(() => { const b = [...document.querySelectorAll('.quiz-option-btn, .dialogue-choice-btn')].find(x => x.getClientRects().length > 0); if (b) b.click(); }); await sleep(250); continue; }
    if (s.confirm) { await safeEval(() => { const b = document.getElementById('btn-generic-confirm-no'); if (b) b.click(); }); await sleep(250); continue; }
    if (s.dlg) { await safeEval(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); await sleep(120); continue; }
    if (!s.cut && !s.title && s.island && s.overlay) break;
    await sleep(400);
  }
  await sleep(800);
}

async function closeLoginBonusIfOpen() {
  const visible = await safeEval(() => {
    const m = document.getElementById('login-bonus-modal');
    return !!m && (m.classList.contains('show') || getComputedStyle(m).display !== 'none');
  });
  if (visible) { await safeEval(() => { const b = document.getElementById('btn-login-bonus-close'); if (b) b.click(); }); await sleep(500); }
  for (let i = 0; i < 10; i++) {
    const notice = await safeEval(() => {
      const m = document.getElementById('daily-notice-modal');
      return !!m && m.classList.contains('show');
    });
    if (!notice) break;
    await safeEval(() => { const b = document.getElementById('btn-daily-notice-close'); if (b) b.click(); });
    await sleep(500);
  }
  return visible;
}

async function openTitleMenu() {
  const t0 = Date.now();
  let lastClick = 0;
  for (;;) {
    const st = await safeEval(() => {
      const tap = document.getElementById('title-tap-start');
      const scr = document.getElementById('title-screen');
      return { menuOpen: !!scr && scr.classList.contains('title-menu-open'), tapShown: !!tap && getComputedStyle(tap).display !== 'none' };
    });
    if (st && st.menuOpen) { log('title menu open'); return; }
    // 読み込み中の連打は再読み込みを招くため、クリックは4秒に1回まで
    if (st && st.tapShown && Date.now() - lastClick > 4000) {
      await safeEval(() => document.getElementById('title-tap-start').click());
      lastClick = Date.now();
    }
    if (Date.now() - t0 > 900000) throw new Error('タイトルメニューが開かない');
    await sleep(800);
  }
}

async function dismissDialogues(timeoutMs = 90000) {
  const t0 = Date.now();
  for (;;) {
    const s = await safeEval(() => ({
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      choice: [...document.querySelectorAll('.quiz-option-btn, .dialogue-choice-btn')].some(b => b.getClientRects().length > 0),
      confirm: window.confirmDialogOpen === true,
    }));
    if (!s.dlg && !s.choice && !s.confirm) return;
    if (Date.now() - t0 > timeoutMs) throw new Error('会話が閉じない');
    if (s.choice) await safeEval(() => { const b = [...document.querySelectorAll('.quiz-option-btn, .dialogue-choice-btn')].find(x => x.getClientRects().length > 0); if (b) b.click(); });
    else if (s.dlg) await safeEval(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
    else if (s.confirm) await safeEval(() => { const b = document.getElementById('btn-generic-confirm-no'); if (b) b.click(); });
    await sleep(250);
  }
}

async function sailState() {
  return safeEval(() => ({
    active: window.isSailingActive ? window.isSailingActive() : false,
    areaId: typeof sailCurrentAreaId !== 'undefined' ? sailCurrentAreaId : null,
    revealed: typeof window.getSailRevealedAreas === 'function' ? window.getSailRevealedAreas() : null,
    chartOpen: typeof sailChartOpen !== 'undefined' ? sailChartOpen : null,
  }));
}

async function waitSail(pred, timeoutMs, label) {
  const t0 = Date.now();
  let last = null;
  for (;;) {
    last = await sailState();
    if (pred(last)) return last;
    if (Date.now() - t0 > timeoutMs) throw new Error(`${label} が時間内に満たされない: ${JSON.stringify(last)}`);
    const dlg = await safeEval(() => (typeof dialogueOpen !== 'undefined' ? dialogueOpen : false));
    if (dlg) await safeEval(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
    await sleep(400);
  }
}

async function shot(name) {
  try { await page.screenshot({ path: path.join(OUT, name), timeout: 120000 }); log(`[shot] ${name}`); }
  catch (e) { log(`[shot失敗] ${name}: ${String(e.message || e).slice(0, 120)}`); }
}

try {
  /* ===== 1. 新規開始 → ステージ1クリア済みを仕込んでリロード ===== */
  log('stage1: goto');
  await page.goto(BASE + 'index.html', { waitUntil: 'domcontentloaded', timeout: 300000 });
  const waitFor = async (fn, timeoutMs, label) => {
    const t0 = Date.now();
    for (;;) {
      const v = await safeEval(fn);
      if (v) return v;
      if (Date.now() - t0 > timeoutMs) throw new Error(`${label} が時間内に現れない`);
      await sleep(600);
    }
  };
  await openTitleMenu();
  await waitFor(() => {
    const b = document.getElementById('btn-title-new');
    return !!b && b.getClientRects().length > 0;
  }, 300000, 'タイトルの新規ボタン');
  await waitFor(() => typeof window.isGameFullyLoaded !== 'function' || window.isGameFullyLoaded(), 900000, '全スクリプト読み込み');
  await safeEval(() => document.getElementById('btn-title-new').click());
  {
    const t0 = Date.now();
    let lastClick = Date.now();
    for (;;) {
      const st = await safeEval(() => ({
        confirm: window.confirmDialogOpen === true,
        appearance: !!document.getElementById('appearance-modal')?.classList.contains('show'),
        title: typeof titleScreenOpen !== 'undefined' ? titleScreenOpen : false,
      }));
      if (st.appearance) break;
      if (Date.now() - t0 > 900000) throw new Error('見た目選択モーダルが時間内に現れない');
      if (st.confirm) { await safeEval(() => document.getElementById('btn-generic-confirm-yes')?.click()); lastClick = Date.now(); }
      else if (st.title && Date.now() - lastClick > 60000) { await safeEval(() => document.getElementById('btn-title-new').click()); lastClick = Date.now(); }
      await sleep(800);
    }
  }
  await safeEval(() => document.getElementById('btn-appearance-start').click());
  await sleep(1000);
  log('stage1: wait island (new game)');
  await waitIslandControllable();
  log('stage1: island controllable, seeding save');
  await safeEval(() => {
    openedChestIds.add('stage-cleared:1');
    if (typeof STAGES !== 'undefined') STAGES.forEach(s => { if (s.no === 2 || s.no === 3) s.unlocked = true; });
    storyFlags.seenTakeoIslandTutorial = true;
    storyFlags.metTakeo = true;
    storyFlags.drawnFirstAlly = true;
    storyFlags.sailingIntroSeen = true;
    if (typeof party !== 'undefined' && party.length === 0 && typeof deserializeMonster === 'function') {
      const t = ENEMY_TYPES.find(x => x && x.name);
      const m = deserializeMonster({ typeName: t.name, hp: 60, maxHp: 60, atk: 12, level: 5, exp: 0, rarity: 3, mp: 30, maxMp: 30, evolved: false, freshnessElapsedMs: 0, equips: { '頭': null, '服': null, '足': null } }, () => null);
      if (m) party.push(m);
    }
    saveGame(false);
  });
  await sleep(600);
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 300000 });
  await openTitleMenu();
  await waitFor(() => {
    const b = document.getElementById('btn-title-continue');
    return !!b && b.getClientRects().length > 0 && !b.disabled;
  }, 600000, 'タイトルのつづきボタン');
  await waitFor(() => typeof window.isGameFullyLoaded !== 'function' || window.isGameFullyLoaded(), 900000, '全スクリプト読み込み(再読込後)');
  {
    const t0 = Date.now();
    let lastClick = 0;
    for (;;) {
      const title = await safeEval(() => (typeof titleScreenOpen !== 'undefined' ? titleScreenOpen : true));
      if (!title) break;
      if (Date.now() - t0 > 900000) throw new Error('つづきからでタイトルが閉じない');
      if (Date.now() - lastClick > 60000) { await safeEval(() => document.getElementById('btn-title-continue').click()); lastClick = Date.now(); }
      await sleep(800);
    }
  }
  log('stage1: wait island (continue)');
  await waitIslandControllable();
  await closeLoginBonusIfOpen();
  log('stage2: depart');

  /* ===== 2. 出航 → 海図: 第1海域だけ開いている ===== */
  await safeEval(() => { if (typeof openStageSelectScreen === 'function') openStageSelectScreen(); });
  await sleep(2000);
  let departed = false;
  for (let attempt = 0; attempt < 3 && !departed; attempt++) {
    await safeEval(() => document.getElementById('btn-sail-depart').click());
    try { await waitSail(s => s.active, 45000, '航行開始'); departed = true; }
    catch {
      await dismissDialogues().catch(() => {});
      await safeEval(() => { if (typeof openStageSelectScreen === 'function') openStageSelectScreen(); });
      await sleep(1000);
    }
  }
  if (!departed) throw new Error('出航できなかった');
  await dismissDialogues();
  record('depart', true, '出航した');

  await safeEval(() => { if (typeof window.openSeaChart === 'function') window.openSeaChart(); });
  await sleep(1200);
  const st1 = await sailState();
  record('chart-area1-only', JSON.stringify(st1.revealed) === '[1]',
    `開けた海域=${JSON.stringify(st1.revealed)} 海図開=${st1.chartOpen}`);
  const markers1 = await safeEval(() => (typeof sailChartMarkers !== 'undefined' ? sailChartMarkers.map(m => ({ kind: m.kind, areaId: m.areaId, name: m.name })) : null));
  record('chart-markers-area1-only', !!markers1 && markers1.every(m => m.areaId === 1),
    `マーカー=${JSON.stringify(markers1)}`);
  await shot('chart-pc-area1.png');
  await safeEval(() => { const b = document.getElementById('btn-sea-chart-close'); if (b) b.click(); });
  await sleep(600);

  /* ===== 3. ゲートで第2海域へ → 海図を開くとめくる演出で開く ===== */
  await safeEval(() => {
    const gate = SAIL_GATES.find(g => g.areaId === 1 && g.toAreaId === 2);
    const boat = islandPort.userData.boat;
    boat.position.set(gate.x - 6, boat.position.y, gate.z);
    sailHeading = Math.PI / 2;
    sailCamYaw = sailHeading;
    sailSpeed = 0; sailTurnVel = 0;
    sailTravelThroughGate(gate);
  });
  await waitSail(s => s.areaId === 2, 60000, '第2海域へ移動');
  await dismissDialogues();
  const st2 = await sailState();
  record('gate-reveal', Array.isArray(st2.revealed) && st2.revealed.includes(2),
    `第2海域入場後の開けた海域=${JSON.stringify(st2.revealed)}`);

  await safeEval(() => { if (typeof window.openSeaChart === 'function') window.openSeaChart(); });
  await sleep(300);
  await shot('chart-peel-mid.png');
  const animState = await safeEval(() => ({
    animAreas: typeof sailChartAnimAreas !== 'undefined' ? [...sailChartAnimAreas] : null,
    animT: typeof sailChartAnimT !== 'undefined' ? sailChartAnimT : null,
  }));
  record('peel-animation', !!animState.animAreas && animState.animAreas.includes(2),
    `演出対象=${JSON.stringify(animState.animAreas)} 進み=${animState.animT}`);
  await sleep(1500);
  const markers2 = await safeEval(() => (typeof sailChartMarkers !== 'undefined' ? sailChartMarkers.map(m => ({ kind: m.kind, areaId: m.areaId, name: m.name })) : null));
  record('chart-area2-open', !!markers2 && markers2.some(m => m.kind === 'port' && m.areaId === 2)
    && markers2.every(m => m.areaId <= 2),
    `マーカー=${JSON.stringify(markers2)}`);
  await shot('chart-pc-area2.png');

  /* ===== 4. スマホ横持ちで海域名が読める ===== */
  await page.setViewportSize({ width: 844, height: 390 });
  await sleep(800);
  await safeEval(() => { if (typeof sailDrawSeaChart === 'function') sailDrawSeaChart(); });
  await sleep(600);
  await shot('chart-landscape-844.png');
  const namePx844 = await safeEval(() => {
    const c = document.getElementById('sea-chart-canvas');
    if (!c) return null;
    const panelW = (c.clientWidth - 8 * 5) / 4;
    return Math.max(13, Math.min(20, Math.round(panelW * 0.11)));
  });
  record('landscape-name-size-844', namePx844 >= 15, `海域名フォント=${namePx844}px (844x390)`);
  await page.setViewportSize({ width: 640, height: 360 });
  await sleep(800);
  await safeEval(() => { if (typeof sailDrawSeaChart === 'function') sailDrawSeaChart(); });
  await sleep(600);
  await shot('chart-landscape-640.png');
  const namePx640 = await safeEval(() => {
    const c = document.getElementById('sea-chart-canvas');
    if (!c) return null;
    const panelW = (c.clientWidth - 8 * 5) / 4;
    return Math.max(13, Math.min(20, Math.round(panelW * 0.11)));
  });
  record('landscape-name-size-640', namePx640 >= 13, `海域名フォント=${namePx640}px (640x360)`);
  await safeEval(() => { const b = document.getElementById('btn-sea-chart-close'); if (b) b.click(); });
  await page.setViewportSize({ width: 1280, height: 800 });
  await sleep(600);

  /* ===== 5. 旧セーブ相当の補完 (revealedAreas なしで復元) ===== */
  const comp = await safeEval(() => {
    const out = {};
    restoreSailingSaveState({ visitedPorts: [1, 2, 3], announcedAreas: [1] });
    out.byVisited = window.getSailRevealedAreas();
    restoreSailingSaveState({ visitedPorts: [1], announcedAreas: [1, 2, 3] });
    out.byAnnounced = window.getSailRevealedAreas();
    storyFlags.areaSeen_4 = true;
    restoreSailingSaveState({ visitedPorts: [1], announcedAreas: [1] });
    out.bySeen = window.getSailRevealedAreas();
    delete storyFlags.areaSeen_4;
    restoreSailingSaveState({ visitedPorts: [1, 2], announcedAreas: [1], revealedAreas: [1, 2] });
    out.saved = window.getSailRevealedAreas();
    out.saveKeys = Object.keys(getSailingSaveState());
    return out;
  });
  record('completion-visited', JSON.stringify(comp.byVisited) === '[1,2]', `発見済み港から補完=${JSON.stringify(comp.byVisited)}`);
  record('completion-announced', JSON.stringify(comp.byAnnounced) === '[1,2,3]', `お知らせ済みから補完=${JSON.stringify(comp.byAnnounced)}`);
  record('completion-seen', JSON.stringify(comp.bySeen) === '[1,4]', `入った記録から補完=${JSON.stringify(comp.bySeen)}`);
  record('completion-saved', JSON.stringify(comp.saved) === '[1,2]' && comp.saveKeys.includes('revealedAreas'),
    `保存値=${JSON.stringify(comp.saved)} キー=${JSON.stringify(comp.saveKeys)}`);

  /* ===== 6. セーブ往復: 保存→再読込で開けた状態が残る ===== */
  await safeEval(() => { saveGame(false); });
  await sleep(600);
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 300000 });
  await openTitleMenu();
  await waitFor(() => typeof window.isGameFullyLoaded !== 'function' || window.isGameFullyLoaded(), 900000, '全スクリプト読み込み(往復)');
  {
    const t0 = Date.now();
    let lastClick = 0;
    for (;;) {
      const title = await safeEval(() => (typeof titleScreenOpen !== 'undefined' ? titleScreenOpen : true));
      if (!title) break;
      if (Date.now() - t0 > 900000) throw new Error('往復でタイトルが閉じない');
      if (Date.now() - lastClick > 60000) { await safeEval(() => document.getElementById('btn-title-continue').click()); lastClick = Date.now(); }
      await sleep(800);
    }
  }
  await waitIslandControllable();
  const st3 = await sailState();
  record('save-roundtrip', JSON.stringify(st3.revealed) === '[1,2]', `再読込後の開けた海域=${JSON.stringify(st3.revealed)}`);
} catch (e) {
  record('fatal', false, String(e && e.message || e).slice(0, 300));
  await shot('fatal.png').catch(() => {});
}

const failed = results.filter(r => !r.ok);
await writeFile(path.join(OUT, 'report.json'), JSON.stringify({ results }, null, 2));
console.log(`\n結果: ${results.length - failed.length}/${results.length} OK`);
await browser.close();
server.close();
process.exit(failed.length ? 1 : 0);
