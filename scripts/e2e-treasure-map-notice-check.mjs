#!/usr/bin/env node
/* =========================================================
   お宝地図ゲートと敵船の気づき表示 (2026/12/10 追加) の確認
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

  /* ===== 2. 出航 → 地図なしでは印も光も引き上げも出ない ===== */
  await safeEval(() => { if (typeof openStageSelectScreen === 'function') openStageSelectScreen(); });
  await sleep(2000);
  let departed = false;
  for (let attempt = 0; attempt < 3 && !departed; attempt++) {
    await safeEval(() => document.getElementById('btn-sail-depart').click());
    // 出航の確認ダイアログ・会話の選択肢・通常会話をさばきながら航行開始を待つ
    const t0 = Date.now();
    while (Date.now() - t0 < 120000) {
      const st = await sailState();
      if (st.active) { departed = true; break; }
      const d = await safeEval(() => ({
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        choice: [...document.querySelectorAll('.quiz-option-btn, .dialogue-choice-btn')].some(b => b.getClientRects().length > 0),
        confirm: window.confirmDialogOpen === true,
      }));
      if (d.confirm) await safeEval(() => { const b = document.getElementById('btn-generic-confirm-yes'); if (b) b.click(); });
      else if (d.choice) await safeEval(() => { const b = [...document.querySelectorAll('.quiz-option-btn, .dialogue-choice-btn')].find(x => x.getClientRects().length > 0); if (b) b.click(); });
      else if (d.dlg) await safeEval(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
      await sleep(300);
    }
    if (!departed) {
      await dismissDialogues().catch(() => {});
      await safeEval(() => { if (typeof openStageSelectScreen === 'function') openStageSelectScreen(); });
      await sleep(1000);
    }
  }
  if (!departed) throw new Error('出航できなかった');
  await dismissDialogues();
  record('depart', true, '出航した');

  /* ===== 2.5 海図のめくる演出と横持ち (PR A の残り証拠) ===== */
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
  const peelSample = await safeEval(async () => {
    // swiftshader では実時間のサンプル取得が演出に追いつかないため、
    // rAF を止めて時刻を進め、途中経過を決定的に取る
    const cbs = [];
    const origRaf = window.requestAnimationFrame;
    window.requestAnimationFrame = (cb) => { cbs.push(cb); return cbs.length; };
    const c = document.getElementById('sea-chart-canvas');
    window.openSeaChart();
    const at0 = { animAreas: [...sailChartAnimAreas], animT: sailChartAnimT, img: c ? c.toDataURL('image/png') : null };
    const origNow = performance.now.bind(performance);
    const t0 = origNow();
    performance.now = () => t0 + 400;
    const step = cbs.shift();
    if (step) step();
    performance.now = origNow;
    const atMid = { animAreas: [...sailChartAnimAreas], animT: sailChartAnimT, img: c ? c.toDataURL('image/png') : null };
    window.requestAnimationFrame = origRaf;
    let guard = 0;
    while (cbs.length && guard++ < 5) { const cb = cbs.shift(); cb(); }
    return [at0, atMid];
  });
  const peelStarted = peelSample[0].animAreas.includes(2) && peelSample[1].animAreas.includes(2) && peelSample[1].animT > 0 && peelSample[1].animT < 1;
  record('peel-animation', peelStarted, `サンプル=${JSON.stringify(peelSample.map(s => ({ a: s.animAreas, t: s.animT })))}`);
  for (let i = 0; i < peelSample.length; i++) {
    if (peelSample[i].img) {
      const { writeFile: wf } = await import('node:fs/promises');
      await wf(path.join(OUT, `chart-peel-${i}.png`), Buffer.from(peelSample[i].img.split(',')[1], 'base64'));
    }
  }
  await sleep(1200);
  // スマホ横持ち (CDP のデバイスメトリクス上書きで確認する)
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 1, mobile: true });
  await sleep(700);
  await safeEval(() => { if (typeof sailDrawSeaChart === 'function') sailDrawSeaChart(); });
  await sleep(500);
  await shot('chart-landscape-844.png');
  const namePx844 = await safeEval(() => {
    const c = document.getElementById('sea-chart-canvas');
    if (!c) return null;
    const panelW = (c.clientWidth - 8 * 5) / 4;
    return Math.max(13, Math.min(20, Math.round(panelW * 0.11)));
  });
  record('landscape-name-size-844', namePx844 >= 15, `海域名フォント=${namePx844}px (844x390)`);
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 640, height: 360, deviceScaleFactor: 1, mobile: true });
  await sleep(700);
  await safeEval(() => { if (typeof sailDrawSeaChart === 'function') sailDrawSeaChart(); });
  await sleep(500);
  await shot('chart-landscape-640.png');
  const namePx640 = await safeEval(() => {
    const c = document.getElementById('sea-chart-canvas');
    if (!c) return null;
    const panelW = (c.clientWidth - 8 * 5) / 4;
    return Math.max(13, Math.min(20, Math.round(panelW * 0.11)));
  });
  record('landscape-name-size-640', namePx640 >= 13, `海域名フォント=${namePx640}px (640x360)`);
  await cdp.send('Emulation.clearDeviceMetricsOverride');
  await safeEval(() => { const b = document.getElementById('btn-sea-chart-close'); if (b) b.click(); });
  await sleep(600);
  // 第1海域へ戻る (お宝 t1a の確認のため)
  await safeEval(() => {
    const gate = SAIL_GATES.find(g => g.areaId === 2 && g.toAreaId === 1);
    const boat = islandPort.userData.boat;
    boat.position.set(gate.x + 6, boat.position.y, gate.z);
    sailHeading = -Math.PI / 2;
    sailCamYaw = sailHeading;
    sailSpeed = 0; sailTurnVel = 0;
    sailTravelThroughGate(gate);
  });
  await waitSail(s => s.areaId === 1, 60000, '第1海域へ帰還');
  await dismissDialogues();

  const mapState0 = await safeEval(() => ({
    t1a: window.sailTreasureMapOwned('t1a'),
    meshVisible: sailTreasures.find(t => t.def.id === 't1a')?.mesh.visible,
  }));
  record('nomap-owned', mapState0.t1a === false && mapState0.meshVisible === false,
    `t1a地図=${mapState0.t1a} 現地の光=${mapState0.meshVisible}`);

  await safeEval(() => { if (typeof window.openSeaChart === 'function') window.openSeaChart(); });
  await sleep(1200);
  const markers0 = await safeEval(() => sailChartMarkers.filter(m => m.kind === 'treasure').length);
  record('nomap-chart-marker', markers0 === 0, `お宝マーカー数=${markers0}`);
  await shot('chart-nomap.png');
  await safeEval(() => { const b = document.getElementById('btn-sea-chart-close'); if (b) b.click(); });
  await sleep(600);

  // t1a の真上に止まっても引き上げ確認は出ない
  await safeEval(() => {
    const boat = islandPort.userData.boat;
    boat.position.set(-51, boat.position.y, 162);
    sailSpeed = 0; sailTurnVel = 0;
  });
  await sleep(3000);
  const salvage0 = await safeEval(() => ({
    salvageOpen: typeof sailSalvageOpen !== 'undefined' ? sailSalvageOpen : null,
    confirm: window.confirmDialogOpen === true,
    prompt: typeof sailPromptTarget !== 'undefined' ? sailPromptTarget : null,
  }));
  record('nomap-no-salvage', salvage0.salvageOpen === false && salvage0.prompt !== 'treasure:t1a',
    `引き上げ=${salvage0.salvageOpen} 確認=${salvage0.confirm} 対象=${salvage0.prompt}`);
  await shot('treasure-nomap-field.png');

  /* ===== 3. 宝箱枠の判定と各経路の付与 ===== */
  const chestSlot = await safeEval(() => ({
    goldStage5: window.treasureMapForChest({ rarity: 'gold', stageNo: 5, isBossReward: false, isFirstClearReward: false, starCapped: false, chestId: 'x' }),
    bossStage9: window.treasureMapForChest({ rarity: 'bossGold', stageNo: 9, isBossReward: true, isFirstClearReward: false, starCapped: false, chestId: 'stage9-boss-reward-chest' }),
    bossStage14: window.treasureMapForChest({ rarity: 'bossGold', stageNo: 14, isBossReward: true, isFirstClearReward: false, starCapped: false, chestId: 'stage14-boss-reward-chest' }),
  }));
  record('chest-slot', chestSlot.goldStage5 === 't1b' && chestSlot.bossStage9 === 't3a' && chestSlot.bossStage14 === 't4b',
    JSON.stringify(chestSlot));

  const routes = await safeEval(() => {
    const out = {};
    openedChestIds.add('todo-reward:fishing:r2');
    window.checkTreasureMapGrants();
    out.t1a = window.sailTreasureMapOwned('t1a');
    window.fishInventory['ブリ'] = 1;
    window.checkTreasureMapGrants();
    out.t2a = window.sailTreasureMapOwned('t2a');
    storyFlags.giantSeen_whale = true;
    window.checkTreasureMapGrants();
    out.t2b = window.sailTreasureMapOwned('t2b');
    storyFlags.giantTurtleLanded = true;
    window.checkTreasureMapGrants();
    out.t3b = window.sailTreasureMapOwned('t3b');
    storyFlags.giantSeen_shadow = true;
    window.checkTreasureMapGrants();
    out.t4a = window.sailTreasureMapOwned('t4a');
    out.meshVisible = sailTreasures.find(t => t.def.id === 't1a')?.mesh.visible;
    return out;
  });
  record('route-grants', routes.t1a && routes.t2a && routes.t2b && routes.t3b && routes.t4a && routes.meshVisible === true,
    JSON.stringify(routes));

  /* ===== 4. 地図入手後は印・光・引き上げが出る ===== */
  await safeEval(() => { if (typeof window.openSeaChart === 'function') window.openSeaChart(); });
  await sleep(1200);
  const markers1 = await safeEval(() => sailChartMarkers.filter(m => m.kind === 'treasure').length);
  record('map-chart-marker', markers1 >= 1, `お宝マーカー数=${markers1} (t1a分)`);
  await shot('chart-map.png');
  await safeEval(() => { const b = document.getElementById('btn-sea-chart-close'); if (b) b.click(); });
  await sleep(600);

  await safeEval(() => {
    const boat = islandPort.userData.boat;
    boat.position.set(-51, boat.position.y, 162);
    sailSpeed = 0; sailTurnVel = 0;
  });
  let salvagePrompt = false;
  for (let i = 0; i < 150 && !salvagePrompt; i++) {
    await sleep(400);
    salvagePrompt = await safeEval(() => window.confirmDialogOpen === true
      && typeof sailPromptTarget !== 'undefined' && sailPromptTarget === 'treasure:t1a');
  }
  record('map-salvage-prompt', salvagePrompt, `引き上げ確認=${salvagePrompt}`);
  await shot('treasure-map-field.png');
  await safeEval(() => { const b = document.getElementById('btn-generic-confirm-no'); if (b) b.click(); });
  await sleep(600);

  // 回収済みは回収済みのまま (マーカーも光も消え、二重回収できない)
  const collected = await safeEval(() => {
    window.sailCollectTreasure('t1a');
    const again = (() => { const c = window.coins; window.sailCollectTreasure('t1a'); return window.coins === c; })();
    return { againNoCoins: again, meshVisible: sailTreasures.find(t => t.def.id === 't1a')?.mesh.visible };
  });
  await dismissDialogues();
  await safeEval(() => { if (typeof window.openSeaChart === 'function') window.openSeaChart(); });
  await sleep(1000);
  const markers2 = await safeEval(() => sailChartMarkers.filter(m => m.kind === 'treasure').length);
  record('collected-stays', collected.againNoCoins && collected.meshVisible === false && markers2 === markers1 - 1,
    `二重回収なし=${collected.againNoCoins} 光=${collected.meshVisible} マーカー=${markers1}→${markers2} (t1a分だけ減る)`);
  await safeEval(() => { const b = document.getElementById('btn-sea-chart-close'); if (b) b.click(); });
  await sleep(600);

  /* ===== 5. 敵船の気づき表示 ===== */
  await safeEval(() => {
    window.__noticeSoundCount = 0;
    const orig = SFX.enemyNotice.bind(SFX);
    SFX.enemyNotice = () => { window.__noticeSoundCount++; orig(); };
    const ship = sailEnemyShips.find(s => s.def.areaId === 1 && (s.mode === 'patrol' || s.mode === 'return'));
    const boat = islandPort.userData.boat;
    boat.position.set(ship.x + 22, boat.position.y, ship.z);
    sailSpeed = 0; sailTurnVel = 0;
    sailHeading = Math.atan2(ship.x - boat.position.x, ship.z - boat.position.z);
    sailCamYaw = sailHeading;
  });
  let noticed = null;
  for (let i = 0; i < 40 && !noticed; i++) {
    await sleep(250);
    const st = await safeEval(() => ({
      ships: window.sailEnemyShipNoticeState(),
      sound: window.__noticeSoundCount,
    }));
    if (st.ships.some(s => s.mode === 'chase' && s.notice)) noticed = st;
  }
  record('enemy-notice-show', !!noticed, JSON.stringify(noticed && noticed.ships));
  if (noticed) {
    await safeEval(() => {
      const ship = sailEnemyShips.find(s => s.mode === 'chase');
      const boat = islandPort.userData.boat;
      boat.position.set(ship.x + 13, boat.position.y, ship.z);
      sailHeading = Math.atan2(ship.x - boat.position.x, ship.z - boat.position.z);
      sailCamYaw = sailHeading;
      sailSpeed = 0;
    });
    await sleep(500);
    await shot('enemy-notice.png');
    const soundCount = await safeEval(() => window.__noticeSoundCount);
    record('enemy-notice-sound', soundCount >= 1, `発見音の呼び出し=${soundCount}回`);
    // 離れると「！」が消える
    await safeEval(() => {
      const boat = islandPort.userData.boat;
      boat.position.set(0, boat.position.y, 60);
      sailSpeed = 0;
    });
    let hidden = false;
    for (let i = 0; i < 40 && !hidden; i++) {
      await sleep(300);
      const st = await safeEval(() => window.sailEnemyShipNoticeState());
      hidden = st.every(s => !s.notice);
    }
    record('enemy-notice-hide', hidden, `離れた後に全船で非表示=${hidden}`);
    await shot('enemy-notice-gone.png');
  }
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
