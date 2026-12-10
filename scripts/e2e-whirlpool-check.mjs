#!/usr/bin/env node
/* =========================================================
   渦潮ブーストと岩の近道水道の確認 (2026/12/10 追加)
   - 海流が消えている (レイアウト・関数とも)
   - 渦に入ると加速し (通常最高速10.5を超える)、離れて8秒は
     再発動せず、明けたら再発動する
   - 岩の水道を中心線沿いに通れて船体が傷まない
   - 海図に渦潮マーカーが出る
   実ブラウザ (playwright-core + swiftshader) で通し確認し、
   スクリーンショットを e2e-report/whirlpool/ に残す。
   使い方: npm run build && node scripts/e2e-whirlpool-check.mjs
   npm test には含めない (他の e2e と同じ扱い)。
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'whirlpool');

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
  console.log(`${ok ? '  [OK]  ' : '  [NG]  '} ${id}: ${detail}`);
}

const browser = await chromium.launch({
  headless: !process.env.E2E_HEADED,
  executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
  args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: true });
const page = await context.newPage();
page.on('pageerror', (e) => console.log('  [pageerror]', String(e).slice(0, 200)));

async function waitIslandControllable(timeoutMs = 1200000) {
  const t0 = Date.now();
  let lastLog = 0;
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
    if (Date.now() - lastLog > 30000) { lastLog = Date.now(); console.log('  [waitIsland]', JSON.stringify(s)); }
    if (s.appearance) { await safeEval(() => document.getElementById('btn-appearance-start')?.click()); await sleep(600); continue; }
    if (s.title) {
      await safeEval(() => { const b = document.getElementById('btn-title-continue'); if (b && !b.disabled) b.click(); });
      await sleep(600); continue;
    }
    if (s.choice) {
      await safeEval(() => { const b = [...document.querySelectorAll('.quiz-option-btn, .dialogue-choice-btn')].find(x => x.getClientRects().length > 0); if (b) b.click(); });
      await sleep(250); continue;
    }
    if (s.confirm) { await safeEval(() => { const b = document.getElementById('btn-generic-confirm-no'); if (b) b.click(); }); await sleep(250); continue; }
    if (s.dlg) {
      // 高負荷時は往復が遅いので、ページ内でまとめて会話を進める
      await safeEval(async () => {
        for (let i = 0; i < 40; i++) {
          if (typeof dialogueOpen === 'undefined' || !dialogueOpen) break;
          const b = [...document.querySelectorAll('.quiz-option-btn, .dialogue-choice-btn')].find(x => x.getClientRects().length > 0);
          if (b) { b.click(); } else if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
          await new Promise(r => setTimeout(r, 60));
        }
      });
      await sleep(120); continue;
    }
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
    const notice = await safeEval(() => { const m = document.getElementById('daily-notice-modal'); return !!m && m.classList.contains('show'); });
    if (!notice) break;
    await safeEval(() => { const b = document.getElementById('btn-daily-notice-close'); if (b) b.click(); }); await sleep(500);
  }
  return visible;
}

async function openTitleMenu() {
  const t0 = Date.now();
  for (;;) {
    const st = await safeEval(() => {
      const tap = document.getElementById('title-tap-start');
      const scr = document.getElementById('title-screen');
      return { menuOpen: !!scr && scr.classList.contains('title-menu-open'), tapShown: !!tap && getComputedStyle(tap).display !== 'none' };
    });
    if (st && st.menuOpen) return;
    if (st && st.tapShown) await safeEval(() => document.getElementById('title-tap-start').click());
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
    speed: typeof sailSpeed !== 'undefined' ? sailSpeed : null,
    x: islandPort && islandPort.userData.boat ? islandPort.userData.boat.position.x : null,
    z: islandPort && islandPort.userData.boat ? islandPort.userData.boat.position.z : null,
    sailTime: typeof sailTime !== 'undefined' ? sailTime : null,
    boostUntil: typeof sailWhirlpoolState !== 'undefined' ? sailWhirlpoolState.boostUntil : null,
    insideId: typeof sailWhirlpoolState !== 'undefined' ? sailWhirlpoolState.insideId : null,
    cooldown: typeof sailWhirlpoolState !== 'undefined' ? (sailWhirlpoolState.cooldownUntil.w1a || 0) : null,
    hull: window.sailHullState ? window.sailHullState().hull : null,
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
    await sleep(300);
  }
}

// 船を指定地点へ置き、目標点へ船首を向ける
async function placeBoat(x, z, tx, tz) {
  await safeEval(([x, z, tx, tz]) => {
    const boat = islandPort.userData.boat;
    boat.position.set(x, boat.position.y, z);
    sailHeading = Math.atan2(tx - x, tz - z);
    sailCamYaw = sailHeading;
    sailSpeed = 0; sailTurnVel = 0;
    sailSnapCameraToFrame();
  }, [x, z, tx, tz]);
  await sleep(300);
}
// 目標へ向き直しながら前進する (低fpsでも到達させる)
async function sailToward(tx, tz, timeoutMs, label, onTick) {
  const t0 = Date.now();
  await page.keyboard.down('w');
  try {
    for (;;) {
      const s = await sailState();
      if (onTick) onTick(s);
      if (Math.hypot(s.x - tx, s.z - tz) < 6) return s;
      if (Date.now() - t0 > timeoutMs) throw new Error(`${label} へ時間内に着かない: ${JSON.stringify(s)}`);
      await safeEval(([tx, tz]) => {
        const boat = islandPort.userData.boat;
        sailHeading = Math.atan2(tx - boat.position.x, tz - boat.position.z);
      }, [tx, tz]);
      await sleep(300);
    }
  } finally { await page.keyboard.up('w'); }
}

try {
  /* ===== 1. 新規開始 → ステージ1クリア済みを仕込んでリロード ===== */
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
  await waitFor(() => { const b = document.getElementById('btn-title-new'); return !!b && b.getClientRects().length > 0; }, 300000, 'タイトルの新規ボタン');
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
      if (Date.now() - t0 > 900000) throw new Error('見た目選択モーダル が時間内に現れない');
      if (st.confirm) { await safeEval(() => document.getElementById('btn-generic-confirm-yes')?.click()); lastClick = Date.now(); }
      else if (st.title && Date.now() - lastClick > 60000) { await safeEval(() => document.getElementById('btn-title-new').click()); lastClick = Date.now(); }
      await sleep(800);
    }
  }
  await safeEval(() => document.getElementById('btn-appearance-start').click());
  await sleep(1000);
  await waitIslandControllable();
  await safeEval(() => {
    openedChestIds.add('stage-cleared:1');
    if (typeof STAGES !== 'undefined') STAGES.forEach(s => { if (s.no === 2) s.unlocked = true; });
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
  await waitFor(() => { const b = document.getElementById('btn-title-continue'); return !!b && b.getClientRects().length > 0 && !b.disabled; }, 600000, 'タイトルのつづきボタン');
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
  await waitIslandControllable();
  await closeLoginBonusIfOpen();

  /* ===== 2. 出航 ===== */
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

  /* ===== 3. 海流が消え、渦潮と水道のデータがある ===== */
  const layout = await safeEval(() => {
    const l = window.getSailLayout();
    return {
      currents: typeof l.currents,
      whirlpools: l.whirlpools ? l.whirlpools.length : null,
      channels: l.channels ? l.channels.length : null,
      pushFn: typeof sailCurrentPushAt,
      driftAtChannelExit: l.driftSpots.some(d => d.areaId === 1 && d.x === 200 && d.z === -85),
    };
  });
  record('currents-removed', layout.currents === 'undefined' && layout.pushFn === 'undefined',
    `layout.currents=${layout.currents} sailCurrentPushAt=${layout.pushFn}`);
  record('whirlpool-data', layout.whirlpools === 12 && layout.channels === 4 && layout.driftAtChannelExit,
    `渦=${layout.whirlpools} 水道=${layout.channels} 水道出口の漂流物=${layout.driftAtChannelExit}`);

  /* ===== 4. 渦に入って加速する (w1a: -73,-90) ===== */
  await placeBoat(-73, -70, -73, -110);
  await page.screenshot({ path: path.join(OUT, 'pc-whirlpool-approach.png'), timeout: 120000 });
  let maxSpeed = 0;
  let boosted = false;
  await sailToward(-73, -115, 420000, '渦を通過', (s) => {
    if (s.speed > maxSpeed) maxSpeed = s.speed;
    if (s.boostUntil > s.sailTime) boosted = true;
  });
  record('whirlpool-boost', boosted && maxSpeed > 12,
    `ブースト発動=${boosted} 最大速度=${maxSpeed.toFixed(2)} (通常最高速10.5)`);
  await page.screenshot({ path: path.join(OUT, 'pc-whirlpool-boost.png'), timeout: 120000 });

  /* ===== 5. クールダウン中は再発動しない ===== */
  const afterExit = await waitSail(s => s.insideId === null && s.cooldown > s.sailTime, 60000, 'クールダウン開始');
  await placeBoat(-73, -70, -73, -110);
  let retriggered = false;
  await sailToward(-73, -115, 420000, 'クールダウン中の再入場', (s) => {
    if (s.insideId === 'w1a' && s.boostUntil > s.sailTime) retriggered = true;
  });
  record('whirlpool-cooldown', !retriggered,
    `クールダウン中の再発動=${retriggered} (開始時刻=${afterExit.sailTime.toFixed(1)} 明け=${afterExit.cooldown.toFixed(1)})`);

  /* ===== 6. クールダウンが明けたら再発動する ===== */
  await placeBoat(-73, -60, -73, -110);
  // 低fps環境ではゲーム内時間の進みが実時間より遅いため、余裕を持って待つ
  await waitSail(s => s.sailTime >= s.cooldown && s.insideId === null, 420000, 'クールダウン明け');
  let retriggered2 = false;
  await sailToward(-73, -115, 600000, 'クールダウン明けの再入場', (s) => {
    if (s.insideId === 'w1a' && s.boostUntil > s.sailTime) retriggered2 = true;
  });
  record('whirlpool-retrigger', retriggered2, `明けた後の再発動=${retriggered2}`);

  /* ===== 7. 岩の水道を通る (海域1: 中心線 (157,-101)→(213,-81)) ===== */
  const hullBefore = (await sailState()).hull;
  await placeBoat(140, -106, 230, -76);
  await sailToward(185, -91, 420000, '水道の隙間');
  await page.screenshot({ path: path.join(OUT, 'pc-channel-gap.png'), timeout: 120000 });
  const through = await sailToward(230, -76, 420000, '水道の出口');
  record('channel-pass', through.hull === hullBefore && Math.hypot(through.x - 230, through.z + 76) < 6,
    `通過後=(${through.x.toFixed(1)},${through.z.toFixed(1)}) 船体=${through.hull} (通過前=${hullBefore})`);

  /* ===== 8. 海図に渦潮が出る ===== */
  await safeEval(() => { if (typeof window.openSeaChart === 'function') window.openSeaChart(); });
  await sleep(800);
  const chart = await safeEval(() => ({
    whirls: typeof sailChartMarkers !== 'undefined' ? sailChartMarkers.filter(m => m.kind === 'whirlpool').length : null,
  }));
  record('chart-whirlpool', chart.whirls === 3, `海図の渦潮マーカー=${chart.whirls} (開いている海域1の3個)`);
  await page.screenshot({ path: path.join(OUT, 'pc-chart.png'), timeout: 120000 });
  await safeEval(() => { if (typeof window.closeSeaChart === 'function') window.closeSeaChart(); });
  await sleep(600);

  /* ===== 9. 引きのカメラで渦が見える (w1c: 106,-2) ===== */
  await placeBoat(106, 22, 106, -2);
  await page.mouse.move(640, 400);
  for (let i = 0; i < 10; i++) { await page.mouse.wheel(0, 600); await sleep(120); }
  await sleep(2500);
  const zoom = await safeEval(() => window.getSailCameraZoom ? window.getSailCameraZoom() : null);
  record('whirlpool-zoom-view', !!zoom && zoom.current > 2.3, `ズーム=${zoom && zoom.current.toFixed(2)} で渦を撮影`);
  await page.screenshot({ path: path.join(OUT, 'pc-whirlpool-zoom-out.png'), timeout: 120000 });
} catch (e) {
  record('fatal', false, String(e && e.message || e).slice(0, 300));
} finally {
  const passed = results.filter(r => r.ok).length;
  console.log(`\n結果: ${passed}/${results.length} OK`);
  await writeFile(path.join(OUT, 'report.json'), JSON.stringify(results, null, 2));
  await browser.close().catch(() => {});
  server.close();
  process.exit(results.every(r => r.ok) ? 0 : 1);
}
