#!/usr/bin/env node
/* =========================================================
   実機指摘2件の確認 (2026/12/10)
   1. ステージ選択でステージ4を選び「船で出航する」→ ステージ4の港から
      始まり、停泊港 (セーブ sailing.shipDock) も 4 になること。
      イベントタブ選択時は従来どおり停泊港から始まること。
   2. 航行中に見える島の看板 (海の精霊の修行の場) が、通常のカメラ距離と
      少し引いた距離、スマホ横持ち解像度で読めること (スクリーンショット)。
   使い方: npm run build && node scripts/e2e-dock-sign-check.mjs
   出力: ~/workspace/dockfix-shots/ に report.json とスクリーンショット。
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = process.env.E2E_OUT ? path.resolve(process.env.E2E_OUT) : path.join(ROOT, '..', 'dockfix-shots');

let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch { console.error('playwright-core が見つかりません。'); process.exit(2); }
if (!existsSync(path.join(DIST, 'index.html'))) { console.error('dist/ がありません。'); process.exit(2); }

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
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
    try { return await page.evaluate(fn, arg); }
    catch (e) { lastErr = e; await sleep(900); }
  }
  throw lastErr;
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
await mkdir(OUT, { recursive: true });

async function waitIslandControllable(page, timeoutMs = 600000) {
  const t0 = Date.now();
  for (;;) {
    const s = await safeEval(page, () => ({
      cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
      overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
      cont: (() => { const b = document.getElementById('btn-title-continue'); return !!b && !b.disabled && b.getClientRects().length > 0; })(),
    })).catch(() => null);
    if (s && !s.cut && s.island && s.overlay) break;
    if (Date.now() - t0 > timeoutMs) throw new Error(`島で動けるようにならない 状態=${JSON.stringify(s)}`);
    if (s && s.dlg) {
      await safeEval(page, () => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {});
      await sleep(150); continue;
    }
    if (s && s.cont && !s.island) {
      await safeEval(page, () => document.getElementById('btn-title-continue').click()).catch(() => {});
      await sleep(1500); continue;
    }
    await sleep(400);
  }
  await sleep(800);
}
async function waitFullyLoaded(page, timeoutMs = 600000) {
  const t0 = Date.now();
  for (;;) {
    const ok = await safeEval(page, () => typeof window.isGameFullyLoaded !== 'function' || window.isGameFullyLoaded()).catch(() => false);
    if (ok) return;
    if (Date.now() - t0 > timeoutMs) throw new Error('後読みスクリプトがそろわない');
    await sleep(1000);
  }
}
async function waitVisible(page, selector, timeoutMs = 240000) {
  const t0 = Date.now();
  for (;;) {
    const ok = await safeEval(page, (sel) => {
      const el = document.querySelector(sel);
      if (!el) return false;
      const cs = getComputedStyle(el);
      return cs.display !== 'none' && cs.visibility !== 'hidden' && el.getClientRects().length > 0;
    }, selector).catch(() => false);
    if (ok) return;
    if (Date.now() - t0 > timeoutMs) throw new Error(`表示されない: ${selector}`);
    await sleep(800);
  }
}
async function drainDialogue(page, timeoutMs = 60000) {
  const t0 = Date.now();
  for (;;) {
    const dlg = await safeEval(page, () => typeof dialogueOpen !== 'undefined' ? dialogueOpen : false).catch(() => false);
    if (!dlg) return;
    if (Date.now() - t0 > timeoutMs) return;
    // 3択が出ている間は選択肢を押す (advanceDialogue では進まない)
    const clicked = await safeEval(page, () => {
      const area = document.getElementById('dialogue-choice-area');
      if (area && area.style.display !== 'none') {
        const btn = area.querySelector('#dialogue-choice-options button, #dialogue-choice-options .btn');
        if (btn) { btn.click(); return true; }
      }
      return false;
    }).catch(() => false);
    if (!clicked) {
      await safeEval(page, () => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {});
    }
    await sleep(250);
  }
}
async function hideUpdateHint(page) {
  await safeEval(page, () => {
    const el = document.getElementById('app-update-hint');
    if (el) el.style.display = 'none';
  }).catch(() => {});
}
async function boatState(page) {
  return safeEval(page, () => window.getSailBoatState ? window.getSailBoatState() : null);
}
async function waitBoat(page, pred, timeoutMs = 120000) {
  const t0 = Date.now();
  for (;;) {
    const s = await boatState(page).catch(() => null);
    if (s && pred(s)) return s;
    if (Date.now() - t0 > timeoutMs) throw new Error(`船の状態が期待どおりにならない: ${JSON.stringify(s)}`);
    await sleep(500);
  }
}

const SEED_SAVE_PATH = process.env.E2E_SAVE_SEED || path.join(ROOT, '..', 'playthrough-run', 'save-after-stage-2.json');
let seedEntries = null;
try {
  const raw = JSON.parse(await readFile(SEED_SAVE_PATH, 'utf8'));
  seedEntries = Object.entries(raw).filter(([, v]) => typeof v === 'string');
  console.log(`セーブ仕込み: ${SEED_SAVE_PATH} (${seedEntries.length}キー)`);
} catch (e) {
  console.log(`セーブ仕込みなし: ${e.message}`);
}


async function shot(page, name) {
  for (let i = 0; i < 3; i++) {
    try { await page.screenshot({ path: path.join(OUT, name), timeout: 120000 }); return; }
    catch (e) { if (i === 2) throw e; await sleep(2000); }
  }
}

async function boot(page) {
  await page.route('**/sw.js', (r) => r.abort()).catch(() => {});
  await page.addInitScript((entries) => {
    try {
      if (sessionStorage.getItem('e2e-dock-seeded') === '1') return;
      sessionStorage.setItem('e2e-dock-seeded', '1');
    } catch (e) { /* noop */ }
    for (const [k, v] of entries) { try { localStorage.setItem(k, v); } catch (e) { /* noop */ } }
    try {
      localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({
        renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 30,
        showFps: false, shake: 'off', flash: 'off', hitStop: 'off', cinema: 'off',
        textSpeed: 'instant', textSize: 'normal', cameraDistance: 'normal',
      }));
    } catch (e) { /* noop */ }
  }, seedEntries || []);
  await page.goto(BASE + 'index.html', { waitUntil: 'domcontentloaded', timeout: 180000 });
  await waitFullyLoaded(page);
  const canContinue = await safeEval(page, () => {
    const b = document.getElementById('btn-title-continue');
    return !!b && !b.disabled;
  });
  if (canContinue) {
    await safeEval(page, () => document.getElementById('btn-title-continue').click());
  } else {
    await waitVisible(page, '#btn-title-new');
    await safeEval(page, () => document.getElementById('btn-title-new').click());
    const t0 = Date.now();
    for (;;) {
      const st = await safeEval(page, () => ({
        confirm: window.confirmDialogOpen === true,
        appearance: document.getElementById('appearance-modal')?.classList.contains('show'),
      }));
      if (st.appearance) break;
      if (st.confirm) await safeEval(page, () => document.getElementById('btn-generic-confirm-yes').click());
      if (Date.now() - t0 > 300000) throw new Error('見た目選択が出ない');
      await sleep(700);
    }
    await waitVisible(page, '#btn-appearance-start', 300000);
    await safeEval(page, () => document.getElementById('btn-appearance-start').click());
  }
  await waitIslandControllable(page);
  page.on('pageerror', (e) => console.log(`  [pageerror] ${String(e && e.message || e).slice(0, 200)}`));
}

async function seed(page) {
  // ステージ1〜3クリア済み・4と5解放済み、港1〜5発見済み、停泊港は拠点 (0)
  const seeded = await safeEval(page, () => {
    if (typeof islandTutorialWaypoints !== 'undefined') islandTutorialWaypoints = null;
    if (typeof islandTutorialAwaitingDialogue !== 'undefined') islandTutorialAwaitingDialogue = false;
    for (let n = 1; n <= 3; n++) openedChestIds.add('stage-cleared:' + n);
    if (typeof STAGES !== 'undefined') STAGES.forEach(s => { if (s.no <= 5) s.unlocked = true; });
    storyFlags.seenTakeoIslandTutorial = true;
    storyFlags.metTakeo = true;
    storyFlags.drawnFirstAlly = true;
    if (typeof party !== 'undefined' && party.length === 0 && typeof deserializeMonster === 'function') {
      const t = ENEMY_TYPES.find(x => x && x.name);
      const m = deserializeMonster({ typeName: t.name, hp: 60, maxHp: 60, atk: 12, level: 5, exp: 0, rarity: 3, mp: 30, maxMp: 30, evolved: false, freshnessElapsedMs: 0, equips: { '頭': null, '服': null, '足': null } }, () => null);
      if (m) party.push(m);
    }
    window.restoreSailingSaveState({ visitedPorts: [1, 2, 3, 4, 5], announcedAreas: [1, 2], revealedAreas: [1, 2], shipDock: 0 });
    saveGame(false);
    return { dock: window.getSailShipDockStageNo(), unlocked: window.isSailingUnlocked() };
  });
  console.log(`  仕込み後の状態: ${JSON.stringify(seeded)}`);
}

async function openStageSelect(page) {
  await drainDialogue(page);
  await safeEval(page, () => { if (typeof openStageSelectScreen === 'function') openStageSelectScreen(); });
  await waitVisible(page, '#btn-sail-depart', 120000);
  await sleep(600);
}
async function sailDepartLabel(page) {
  return safeEval(page, () => {
    const b = document.getElementById('btn-sail-depart');
    return b ? b.textContent : null;
  });
}
async function selectStageTile(page, namePart) {
  const ok = await safeEval(page, (part) => {
    const items = [...document.querySelectorAll('.stage-list-item')];
    const el = items.find(d => (d.textContent || '').includes(part));
    if (!el) return false;
    el.click();
    return true;
  }, namePart);
  await sleep(700);
  return ok;
}

const PORT4 = { x: 1136, z: -85 };
const PORT2 = { x: 146, z: -122 };
const PORT5 = { x: 973, z: -197 };

try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  await boot(page);
  await seed(page);
  await drainDialogue(page);
  await hideUpdateHint(page);

  /* ===== 1. ステージ4を選んで「船で出航する」 ===== */
  await openStageSelect(page);
  const picked = await selectStageTile(page, 'カニ軍団');
  record('select-stage4', picked, 'ステージ選択で「カニ軍団のしま」を選べた');
  const label4 = await sailDepartLabel(page);
  record('depart-label-stage4', !!label4 && label4.includes('カニ軍団のしまの港から'),
    `ボタン表示: ${label4}`);
  await shot(page, 'stage-select-stage4.png');
  await safeEval(page, () => document.getElementById('btn-sail-depart').click());
  const s4 = await waitBoat(page, (b) => b.active && !b.transitioning, 180000);
  const d4 = Math.hypot(s4.x - PORT4.x, s4.z - PORT4.z);
  record('depart-from-stage4', s4.dockStageNo === 4 && s4.areaId === 2 && d4 < 30,
    `出航直後 dock=${s4.dockStageNo} area=${s4.areaId} pos=(${Math.round(s4.x)},${Math.round(s4.z)}) ステージ4島まで${d4.toFixed(1)}`);
  const savedDock = await safeEval(page, () => {
    saveGame(false);
    const raw = localStorage.getItem('capture_rpg_save_v1');
    try { const j = JSON.parse(raw); return j && j.sailing ? j.sailing.shipDock : null; } catch (e) { return 'parse-error'; }
  }).catch(() => null);
  record('saved-dock-stage4', savedDock === 4, `セーブ sailing.shipDock=${savedDock}`);
  await sleep(1500);
  const depConfirm = await safeEval(page, () => {
    const yes = document.getElementById('btn-generic-confirm-yes');
    return !!yes && yes.getClientRects().length > 0;
  });
  record('no-landing-prompt-at-departure', !depConfirm, `出航直後の上陸確認=${depConfirm}`);
  await shot(page, 'depart-stage4.png');

  /* ===== 1b. 上陸確認の範囲 (ステージ5の島・桟橋の反対側) ===== */
  await drainDialogue(page);
  const placeBoat = async (x, z, heading) => {
    await safeEval(page, ([bx, bz, h]) => {
      const boat = islandPort.userData.boat;
      boat.position.set(bx, boat.position.y, bz);
      sailHeading = h;
      sailCamYaw = h;
      sailSpeed = 0; sailTurnVel = 0;
      sailInputVecX = 0; sailInputVecZ = 0;
      if (typeof sailSnapCameraToFrame === 'function') sailSnapCameraToFrame();
    }, [x, z, heading]);
    await sleep(1200);
  };
  const confirmState = async () => safeEval(page, () => {
    const yes = document.getElementById('btn-generic-confirm-yes');
    const msg = document.getElementById('generic-confirm-message');
    const hud = document.getElementById('sailing-dest-label');
    return {
      shown: !!yes && yes.getClientRects().length > 0,
      msg: msg ? msg.textContent : null,
      hud: hud ? hud.textContent : null,
    };
  });
  // 岸から20m (桟橋の反対側): 確認は出ず「あと20m」
  await placeBoat(PORT5.x, PORT5.z - 35, 0);
  const c20 = await confirmState();
  record('prompt-shore20', !c20.shown && !!c20.hud && c20.hud.includes('あと20m'),
    `岸20m: 確認=${c20.shown} HUD=${c20.hud}`);
  // 岸から12m (桟橋の反対側): 上陸確認が出て、HUDは到着表示
  await placeBoat(PORT5.x, PORT5.z - 27, 0);
  let c12 = await confirmState();
  for (let i = 0; i < 10 && !c12.shown; i++) { await sleep(600); c12 = await confirmState(); }
  record('prompt-shore12-farside', c12.shown && !!c12.msg && c12.msg.includes('海の精霊の修行の場') && c12.msg.includes('上陸しますか')
    && !!c12.hud && c12.hud.includes('に着いた') && !c12.hud.includes('あと'),
    `岸12m(反対側): 確認=${c12.shown} msg=${c12.msg} HUD=${c12.hud}`);
  await shot(page, 'landing-prompt-shore12.png');
  await safeEval(page, () => document.getElementById('btn-generic-confirm-no')?.click());
  await sleep(600);

  /* ===== 1c. 渦潮ブーストの演出 (通常時との比較) ===== */
  await drainDialogue(page);
  await hideUpdateHint(page);
  const fxState = async () => safeEval(page, () => ({
    fx: typeof sailBoostFx !== 'undefined' ? sailBoostFx : null,
    fov: typeof islandCamera !== 'undefined' ? islandCamera.fov : null,
    speed: typeof sailSpeed !== 'undefined' ? sailSpeed : null,
    lines: (() => { const el = document.getElementById('sailing-speed-lines'); return el ? Number(el.style.opacity || 0) : null; })(),
    wake: typeof sailWakeMesh !== 'undefined' && sailWakeMesh ? sailWakeMesh.visible : null,
  }));
  // 通常航行 (ブーストなし) で全速のスクリーンショット
  await placeBoat(1000, 120, Math.PI / 2);
  await page.keyboard.down('w');
  let normal = await fxState();
  for (let i = 0; i < 40 && !(normal.speed > 8); i++) { await sleep(500); normal = await fxState(); }
  await shot(page, 'boost-normal.png');
  record('boost-normal-state', normal.fx < 0.05 && normal.lines === 0 && normal.wake === false,
    `通常時 fx=${normal.fx?.toFixed(2)} fov=${normal.fov?.toFixed(1)} speed=${normal.speed?.toFixed(1)} lines=${normal.lines} wake=${normal.wake}`);
  await page.keyboard.up('w');
  // 渦潮 w2a (936,-82) を通ってブーストが実際に発動するか (有機確認・短時間)
  await placeBoat(928, -82, Math.PI / 2);
  await safeEval(page, () => { sailSpeed = 9; });
  await page.keyboard.down('w');
  let organic = await fxState();
  let maxFx = 0;
  let maxSpeed = 0;
  for (let i = 0; i < 60; i++) {
    await sleep(500); organic = await fxState();
    maxFx = Math.max(maxFx, organic.fx || 0);
    maxSpeed = Math.max(maxSpeed, organic.speed || 0);
    if (maxSpeed > 10.5 && maxFx > 0.3) break;
  }
  record('boost-organic-trigger', maxSpeed > 10.5 && maxFx > 0.3,
    `渦潮通過で速度=${maxSpeed.toFixed(1)} (通常最高速10.5超) 演出の強さ最大=${maxFx.toFixed(2)}`);
  await page.keyboard.up('w');
  // 演出の全要素は、ゲーム自身の関数を決定的に進めて確認する
  // (swiftshader の低fpsでは実時間のポーリングが不安定なため)
  await placeBoat(1000, 120, Math.PI / 2);
  const driven = await safeEval(page, (baseFov) => {
    sailWhirlpoolState = { boostUntil: sailTime + 3600, insideId: 'w2a', cooldownUntil: {} };
    sailSpeed = 16;
    const boat = islandPort.userData.boat;
    const t0 = performance.now();
    for (let i = 0; i < 180; i++) {
      sailBoostFx = sailBoostFxStep(sailBoostFx, true, 1 / 60);
      boat.position.x += 16 / 60;
      sailUpdateWake(t0 + i * 100);
      sailUpdateBoostSpray(1 / 60, t0 + i * 100);
    }
    sailApplyBoostSpeedLines();
    islandCamera.fov = sailBoostFov(baseFov, sailBoostFx);
    islandCamera.updateProjectionMatrix();
    const el = document.getElementById('sailing-speed-lines');
    return {
      fx: sailBoostFx,
      fov: islandCamera.fov,
      lines: el ? Number(el.style.opacity || 0) : null,
      wake: sailWakeMesh ? sailWakeMesh.visible : null,
      spray: sailBoostSpray ? sailBoostSpray.visible : null,
    };
  }, normal.fov);
  await shot(page, 'boost-active.png');
  record('boost-active-state', driven.fx > 0.95 && driven.lines > 0.3
    && driven.fov > normal.fov + 6 && driven.wake === true && driven.spray === true,
    `ブースト中 fx=${driven.fx?.toFixed(2)} fov=${driven.fov?.toFixed(1)} (通常${normal.fov?.toFixed(1)}) lines=${driven.lines?.toFixed(2)} wake=${driven.wake} spray=${driven.spray}`);
  // ブースト終了後は演出が消える
  const decayed = await safeEval(page, (baseFov) => {
    sailWhirlpoolState = { boostUntil: 0, insideId: null, cooldownUntil: {} };
    const t0 = performance.now();
    for (let i = 0; i < 300; i++) {
      sailBoostFx = sailBoostFxStep(sailBoostFx, false, 1 / 60);
      sailUpdateWake(t0 + i * 100);
      sailUpdateBoostSpray(1 / 60, t0 + i * 100);
    }
    sailApplyBoostSpeedLines();
    islandCamera.fov = sailBoostFov(baseFov, sailBoostFx);
    islandCamera.updateProjectionMatrix();
    const el = document.getElementById('sailing-speed-lines');
    return {
      fx: sailBoostFx,
      fov: islandCamera.fov,
      lines: el ? Number(el.style.opacity || 0) : null,
      wake: sailWakeMesh ? sailWakeMesh.visible : null,
    };
  }, normal.fov);
  record('boost-fx-decays', decayed.fx < 0.02 && decayed.lines === 0 && decayed.wake === false
    && Math.abs(decayed.fov - normal.fov) < 0.5,
    `終了後 fx=${decayed.fx?.toFixed(3)} fov=${decayed.fov?.toFixed(1)} lines=${decayed.lines} wake=${decayed.wake}`);

  /* ===== 2. 看板のスクリーンショット (ステージ5の島) ===== */
  await drainDialogue(page);
  await hideUpdateHint(page);
  // 桟橋側 (看板の正面) から通常のカメラ距離で見る
  await safeEval(page, ([px, pz]) => {
    const boat = islandPort.userData.boat;
    boat.position.set(px, boat.position.y, pz + 34);
    sailHeading = Math.PI; // -z 方向 (島のほう)
    sailCamYaw = sailHeading;
    sailCamZoomTarget = 1; sailCamZoom = 1;
    sailSpeed = 0; sailTurnVel = 0;
    if (typeof sailSnapCameraToFrame === 'function') sailSnapCameraToFrame();
  }, [PORT5.x, PORT5.z]);
  await sleep(1500);
  await shot(page, 'sign-stage5-front.png');
  record('sign-shot-front', true, 'sign-stage5-front.png (桟橋側・ズーム1倍)');
  // 少し引いた距離
  await safeEval(page, () => { sailCamZoomTarget = 2.0; sailCamZoom = 2.0; if (typeof sailSnapCameraToFrame === 'function') sailSnapCameraToFrame(); });
  await sleep(1200);
  await shot(page, 'sign-stage5-zoomout.png');
  record('sign-shot-zoomout', true, 'sign-stage5-zoomout.png (桟橋側・ズーム2倍)');
  // 斜め横から (結晶と重なりやすい角度)
  await safeEval(page, ([px, pz]) => {
    const boat = islandPort.userData.boat;
    boat.position.set(px + 30, boat.position.y, pz + 18);
    sailHeading = Math.atan2(-30, -18);
    sailCamYaw = sailHeading;
    sailCamZoomTarget = 1; sailCamZoom = 1;
    sailSpeed = 0; sailTurnVel = 0;
    if (typeof sailSnapCameraToFrame === 'function') sailSnapCameraToFrame();
  }, [PORT5.x, PORT5.z]);
  await sleep(1500);
  await shot(page, 'sign-stage5-side.png');
  record('sign-shot-side', true, 'sign-stage5-side.png (斜め横・ズーム1倍)');

  /* ===== 3. スマホ横持ちでも看板 ===== */
  const ctx2 = await browser.newContext({ viewport: { width: 844, height: 390 } });
  const page2 = await ctx2.newPage();
  await boot(page2);
  await seed(page2);
  await drainDialogue(page2);
  await hideUpdateHint(page2);
  await openStageSelect(page2);
  await selectStageTile(page2, 'カニ軍団');
  await safeEval(page2, () => document.getElementById('btn-sail-depart').click());
  await waitBoat(page2, (b) => b.active && !b.transitioning, 180000);
  await drainDialogue(page2);
  await drainDialogue(page2);
  await safeEval(page2, ([px, pz]) => {
    const boat = islandPort.userData.boat;
    boat.position.set(px, boat.position.y, pz + 34);
    sailHeading = Math.PI;
    sailCamYaw = sailHeading;
    sailSpeed = 0; sailTurnVel = 0;
    if (typeof sailSnapCameraToFrame === 'function') sailSnapCameraToFrame();
  }, [PORT5.x, PORT5.z]);
  await sleep(1500);
  await shot(page2, 'sign-stage5-landscape844.png');
  record('sign-shot-landscape', true, 'sign-stage5-landscape844.png (844x390・桟橋側)');

  /* ===== 4. イベントタブ選択時は停泊港から ===== */
  await safeEval(page, () => { if (typeof window.sailReturnToPort === 'function') window.sailReturnToPort(); });
  await waitIslandControllable(page, 180000);
  await safeEval(page, () => {
    window.restoreSailingSaveState({ visitedPorts: [1, 2, 3, 4, 5], announcedAreas: [1, 2], revealedAreas: [1, 2], shipDock: 2 });
    saveGame(false);
  });
  await openStageSelect(page);
  await safeEval(page, () => document.getElementById('tab-stage-event')?.click());
  await sleep(700);
  const labelEv = await sailDepartLabel(page);
  record('depart-label-event', !!labelEv && labelEv.includes('わがしのしまの港から'),
    `イベントタブのボタン表示: ${labelEv}`);
  await safeEval(page, () => document.getElementById('btn-sail-depart').click());
  const sEv = await waitBoat(page, (b) => b.active && !b.transitioning, 180000);
  const d2 = Math.hypot(sEv.x - PORT2.x, sEv.z - PORT2.z);
  record('depart-event-from-dock', sEv.dockStageNo === 2 && sEv.areaId === 1 && d2 < 30,
    `イベントタブ出航 dock=${sEv.dockStageNo} area=${sEv.areaId} pos=(${Math.round(sEv.x)},${Math.round(sEv.z)}) ステージ2島まで${d2.toFixed(1)}`);
} catch (e) {
  record('fatal', false, String(e && e.message || e).slice(0, 500));
}

await writeFile(path.join(OUT, 'report.json'), JSON.stringify(results, null, 2));
const failed = results.filter(r => !r.ok).length;
console.log(`\n結果: ${results.length - failed} OK, ${failed} NG`);
await browser.close().catch(() => {});
server.close();
process.exit(failed ? 1 : 0);
