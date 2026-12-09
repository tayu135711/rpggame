#!/usr/bin/env node
/* =========================================================
   航行カメラのズームと岩礁の拡大の確認 (2026/12/09 追加)
   - マウススクロールでカメラを引く/寄る (目標へ滑らかに追従し、
     最大まで引いても船が画面内に収まる)
   - 海図を開いている間はスクロールでズームしない
   - 2本指ピンチでも視野が変わり、ピンチ中は操船入力を受けない
   - 大きくなった岩礁に近づいて見た目の大きさと衝突 (船体ダメージ・
     押し出し) を確認する
   - PC (1280x800) とスマホ横持ち (844x390) の両方で確認する
   実ブラウザ (playwright-core + swiftshader) で通し確認し、
   スクリーンショットを e2e-report/sailing-zoom-rocks/ に残す。
   使い方: npm run build && node scripts/e2e-sailing-zoom-rocks-check.mjs
   npm test には含めない (他の e2e と同じ扱い)。
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'sailing-zoom-rocks');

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

async function waitIslandControllable(timeoutMs = 600000) {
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
      // タイトル画面の背景プレビューでも islandPlayer は存在するため、タイトルが閉じたことも必須にする
      title: typeof titleScreenOpen !== 'undefined' ? titleScreenOpen : false,
      overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
    }));
    if (Date.now() - lastLog > 30000) {
      lastLog = Date.now();
      console.log('  [waitIsland]', JSON.stringify(s));
    }
    if (s.appearance) {
      await safeEval(() => document.getElementById('btn-appearance-start')?.click());
      await sleep(600);
      continue;
    }
    if (s.title) {
      // 再読込直後はタイトルが開いている。「つづきから」が押せるなら押して島へ進む
      await safeEval(() => {
        const b = document.getElementById('btn-title-continue');
        if (b && !b.disabled) b.click();
      });
      await sleep(600);
      continue;
    }
    if (s.choice) {
      await safeEval(() => { const b = [...document.querySelectorAll('.quiz-option-btn, .dialogue-choice-btn')].find(x => x.getClientRects().length > 0); if (b) b.click(); });
      await sleep(250);
      continue;
    }
    if (s.confirm) {
      await safeEval(() => { const b = document.getElementById('btn-generic-confirm-no'); if (b) b.click(); });
      await sleep(250);
      continue;
    }
    if (s.dlg) {
      await safeEval(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
      await sleep(120);
      continue;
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
  if (visible) {
    await safeEval(() => { const b = document.getElementById('btn-login-bonus-close'); if (b) b.click(); });
    await sleep(500);
  }
  // ログインボーナスの後に今日のお知らせカードが出る (新タイトル導線)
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

// 新タイトル導線: 「タップしてスタート」→メニューを開く
async function openTitleMenu() {
  const t0 = Date.now();
  for (;;) {
    const st = await safeEval(() => {
      const tap = document.getElementById('title-tap-start');
      const scr = document.getElementById('title-screen');
      return {
        menuOpen: !!scr && scr.classList.contains('title-menu-open'),
        tapShown: !!tap && getComputedStyle(tap).display !== 'none',
      };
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
    if (s.choice) {
      await safeEval(() => { const b = [...document.querySelectorAll('.quiz-option-btn, .dialogue-choice-btn')].find(x => x.getClientRects().length > 0); if (b) b.click(); });
    } else if (s.dlg) {
      await safeEval(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
    } else if (s.confirm) {
      await safeEval(() => { const b = document.getElementById('btn-generic-confirm-no'); if (b) b.click(); });
    }
    await sleep(250);
  }
}

async function sailState() {
  return safeEval(() => ({
    active: window.isSailingActive ? window.isSailingActive() : false,
    heading: typeof sailHeading !== 'undefined' ? sailHeading : null,
    speed: typeof sailSpeed !== 'undefined' ? sailSpeed : null,
    turnVel: typeof sailTurnVel !== 'undefined' ? sailTurnVel : null,
    x: islandPort && islandPort.userData.boat ? islandPort.userData.boat.position.x : null,
    z: islandPort && islandPort.userData.boat ? islandPort.userData.boat.position.z : null,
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

async function waitConfirm(textPart, timeoutMs, label) {
  const t0 = Date.now();
  for (;;) {
    const shown = await safeEval(() => {
      const yes = document.getElementById('btn-generic-confirm-yes');
      const msg = document.querySelector('#generic-confirm-modal .confirm-message, #generic-confirm-message');
      return {
        yes: !!yes && yes.getClientRects().length > 0,
        text: msg ? msg.textContent : '',
      };
    });
    if (shown.yes && shown.text.includes(textPart)) return shown;
    if (Date.now() - t0 > timeoutMs) throw new Error(`${label} が時間内に出ない: ${JSON.stringify(shown)}`);
    await sleep(300);
  }
}

async function clickConfirmNo() {
  await safeEval(() => { const b = document.getElementById('btn-generic-confirm-no'); if (b) b.click(); });
  await sleep(600);
}

// カメラと船の画面内位置を数値で確かめる (船のバウンディングボックスを投影する)
async function cameraMetrics() {
  return safeEval(() => {
    const boat = islandPort.userData.boat;
    const cam = islandCamera;
    const dist = Math.hypot(cam.position.x - boat.position.x, cam.position.z - boat.position.z);
    const box = new THREE.Box3().setFromObject(boat);
    box.min.y = Math.max(box.min.y, 0); // 水面より下は見えないので、水面との境目で測る
    const corners = [];
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
      const v = new THREE.Vector3(x, y, z).project(cam);
      corners.push({ x: v.x, y: v.y, z: v.z });
    }
    const xs = corners.map(c => c.x), ys = corners.map(c => c.y);
    return {
      dist, camY: cam.position.y, fov: cam.fov,
      heroVisible: (typeof islandPlayer !== 'undefined' && islandPlayer) ? islandPlayer.visible : null,
      minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys),
      allInFront: corners.every(c => c.z < 1),
      growth: boat.userData.growthLevel,
      equipped: window.getEquippedShipParts ? window.getEquippedShipParts() : null,
    };
  });
}

function checkFraming(id, m, expectedFov = 55) {
  const spanY = (m.maxY - m.minY) / 2;
  // 船尾の水面際は従来構図でも画面下端を少し下回る (追従の遅れ量で変わる)。
  // zoom=1 のフレーム自体が従来と完全一致することは単体テストで固定済みなので、
  // ここでは下端の許容を -1.3 までとし、距離・高さ・FOV・左右の収まりで見る
  record(id,
    m.dist > 5.0 && m.dist < 6.8 && Math.abs(m.camY - 3.0) < 0.15 && Math.abs(m.fov - expectedFov) < 1.5
    && m.heroVisible === false && m.allInFront
    && m.minX > -1.02 && m.maxX < 1.02 && m.minY > -1.3 && m.maxY < 0.95 && spanY > 0.45,
    `距離=${m.dist.toFixed(2)} 高さ=${m.camY.toFixed(2)} FOV=${m.fov.toFixed(1)} 主人公表示=${m.heroVisible} 船の画面内 x[${m.minX.toFixed(2)},${m.maxX.toFixed(2)}] y[${m.minY.toFixed(2)},${m.maxY.toFixed(2)}] 縦占有=${spanY.toFixed(2)}`);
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
  await waitFor(() => {
    const b = document.getElementById('btn-title-new');
    return !!b && b.getClientRects().length > 0;
  }, 300000, 'タイトルの新規ボタン');
  // 後読みスクリプトがそろうまで待ってから押す (関所の待ちで詰まらないように)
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
      if (st.confirm) {
        await safeEval(() => document.getElementById('btn-generic-confirm-yes')?.click());
        lastClick = Date.now();
      } else if (st.title && Date.now() - lastClick > 60000) {
        // 高負荷でクリックが効いていない場合に備え、タイトル表示中は押し直す
        await safeEval(() => document.getElementById('btn-title-new').click());
        lastClick = Date.now();
      }
      await sleep(800);
    }
  }
  await safeEval(() => document.getElementById('btn-appearance-start').click());
  await sleep(1000);
  console.log('  [after-appearance-start]', JSON.stringify(await safeEval(() => ({
    title: typeof titleScreenOpen !== 'undefined' ? titleScreenOpen : null,
    appearance: !!document.getElementById('appearance-modal')?.classList.contains('show'),
    cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
  }))));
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
  await waitFor(() => {
    const b = document.getElementById('btn-title-continue');
    return !!b && b.getClientRects().length > 0 && !b.disabled;
  }, 600000, 'タイトルのつづきボタン');
  await waitFor(() => typeof window.isGameFullyLoaded !== 'function' || window.isGameFullyLoaded(), 900000, '全スクリプト読み込み(再読込後)');
  {
    const t0 = Date.now();
    let lastClick = 0;
    for (;;) {
      // スクリプト読み込み前は titleScreenOpen が未定義になるため、未定義は「まだタイトル」として扱う
      const title = await safeEval(() => (typeof titleScreenOpen !== 'undefined' ? titleScreenOpen : true));
      if (!title) break;
      if (Date.now() - t0 > 900000) throw new Error('つづきからでタイトルが閉じない');
      if (Date.now() - lastClick > 60000) {
        await safeEval(() => document.getElementById('btn-title-continue').click());
        lastClick = Date.now();
      }
      await sleep(800);
    }
  }
  await waitIslandControllable();
  await closeLoginBonusIfOpen();

  // 船を成長最大 (段階3) + パーツ全装着にして、最も大きい姿で構図を見る
  const shipSetup = await safeEval(() => {
    const boat = islandPort.userData.boat;
    applyBoatGrowthTier(boat, 3);
    ['hull_gold', 'cannon_gold', 'sail_big', 'figurehead_whale'].forEach(k => window.grantShipPart(k));
    window.equipShipPart('hull', 'hull_gold');
    window.equipShipPart('cannon', 'cannon_gold');
    window.equipShipPart('sail', 'sail_big');
    window.equipShipPart('figurehead', 'figurehead_whale');
    return { growth: boat.userData.growthLevel, equipped: window.getEquippedShipParts() };
  });
  record('ship-setup', shipSetup.growth === 3 && shipSetup.equipped.sail === 'sail_big' && shipSetup.equipped.cannon === 'cannon_gold',
    `成長段階=${shipSetup.growth} 装着=${JSON.stringify(shipSetup.equipped)}`);

  /* ===== 2. 出航 ===== */
  await safeEval(() => { if (typeof openStageSelectScreen === 'function') openStageSelectScreen(); });
  await sleep(2000);
  console.log('  [depart-state]', JSON.stringify(await safeEval(() => {
    const b = document.getElementById('btn-sail-depart');
    const scr = document.getElementById('stage-select-screen');
    return {
      btn: !!b, btnDisplay: b ? b.style.display : null,
      btnRects: b ? b.getClientRects().length : 0,
      screen: scr ? scr.style.display : null,
      unlocked: typeof isSailingUnlocked === 'function' ? isSailingUnlocked() : null,
    };
  })));
  let departed = false;
  for (let attempt = 0; attempt < 3 && !departed; attempt++) {
    await safeEval(() => document.getElementById('btn-sail-depart').click());
    try {
      await waitSail(s => s.active, 45000, '航行開始');
      departed = true;
    } catch {
      await dismissDialogues().catch(() => {});
      await safeEval(() => { if (typeof openStageSelectScreen === 'function') openStageSelectScreen(); });
      await sleep(1000);
    }
  }
  if (!departed) throw new Error('出航できなかった');
  await dismissDialogues();
  record('depart', true, '出航した');

  /* ===== 3. ズームの土台: 海の真ん中へ置いて従来構図を確認 ===== */
  await safeEval(() => { const b = document.getElementById('btn-sea-chart-close'); if (b) b.click(); });
  await sleep(600);
  await safeEval(() => {
    const boat = islandPort.userData.boat;
    boat.position.set(-30, boat.position.y, -38);
    sailHeading = Math.PI; // -z 方向 (ステージ1方面)
    sailCamYaw = sailHeading;
    sailSpeed = 0; sailTurnVel = 0;
    sailSnapCameraToFrame();
  });
  // 従来構図の確認は既存の航行カメラE2Eと同じく直進中に測る
  // (静止時は追従の遅れが無く、船尾下端が画面下へ少し出るのが従来の見え方)
  await page.keyboard.down('w');
  await waitSail(s => s.speed > 6, 180000, '直進で加速');
  await sleep(800);
  checkFraming('framing-pc-zoom1', await cameraMetrics());
  await page.keyboard.up('w');
  await safeEval(() => {
    const boat = islandPort.userData.boat;
    boat.position.set(-30, boat.position.y, -38);
    sailHeading = Math.PI;
    sailCamYaw = sailHeading;
    sailSpeed = 0; sailTurnVel = 0;
    sailSnapCameraToFrame();
  });
  await sleep(800);
  const zoomState = async () => safeEval(() => window.getSailCameraZoom ? window.getSailCameraZoom() : null);
  const z0 = await zoomState();
  record('zoom-initial', !!z0 && Math.abs(z0.current - 1) < 0.05 && Math.abs(z0.target - 1) < 0.05,
    `初期ズーム current=${z0 && z0.current.toFixed(2)} target=${z0 && z0.target.toFixed(2)}`);

  /* ===== 4. スクロールで引く: 最大まで引いても船が画面内に収まる ===== */
  await page.mouse.move(640, 400);
  for (let i = 0; i < 10; i++) { await page.mouse.wheel(0, 600); await sleep(120); }
  await sleep(2500); // 現在のズームが目標へ追いつくのを待つ
  const zOut = await zoomState();
  const mOut = await cameraMetrics();
  record('zoom-out-target', !!zOut && zOut.target > 2.5 && zOut.current > 2.3,
    `引いた後 current=${zOut && zOut.current.toFixed(2)} target=${zOut && zOut.target.toFixed(2)}`);
  record('zoom-out-framing',
    mOut.dist > 14 && mOut.dist < 17.5 && mOut.camY > 4.4 && mOut.camY < 5.9
    && mOut.allInFront && mOut.minX > -1 && mOut.maxX < 1 && mOut.minY > -1 && mOut.maxY < 1,
    `距離=${mOut.dist.toFixed(2)} 高さ=${mOut.camY.toFixed(2)} 船の画面内 x[${mOut.minX.toFixed(2)},${mOut.maxX.toFixed(2)}] y[${mOut.minY.toFixed(2)},${mOut.maxY.toFixed(2)}]`);
  await page.screenshot({ path: path.join(OUT, 'pc-zoom-out.png'), timeout: 120000 });

  /* ===== 5. スクロールで寄る: 最小まで寄っても船の中心が見える ===== */
  for (let i = 0; i < 12; i++) { await page.mouse.wheel(0, -600); await sleep(120); }
  await sleep(2500);
  const zIn = await zoomState();
  const mIn = await cameraMetrics();
  record('zoom-in-target', !!zIn && zIn.target < 0.75 && zIn.current < 0.85,
    `寄った後 current=${zIn && zIn.current.toFixed(2)} target=${zIn && zIn.target.toFixed(2)}`);
  // 最も寄った状態は船の寄り構図で、オールやマストの先が画面外へ出るのは想定内。
  // 船の中心が画面中央付近にあり、カメラが船にめり込んでいないことを見る
  record('zoom-in-framing',
    mIn.dist > 3.4 && mIn.dist < 5.2 && mIn.allInFront
    && Math.abs((mIn.minX + mIn.maxX) / 2) < 0.5 && mIn.minY < 0 && mIn.maxY > 0,
    `距離=${mIn.dist.toFixed(2)} 高さ=${mIn.camY.toFixed(2)} 船の画面内 x[${mIn.minX.toFixed(2)},${mIn.maxX.toFixed(2)}] y[${mIn.minY.toFixed(2)},${mIn.maxY.toFixed(2)}]`);
  await page.screenshot({ path: path.join(OUT, 'pc-zoom-in.png'), timeout: 120000 });

  /* ===== 6. 海図を開いている間はスクロールでズームしない ===== */
  await safeEval(() => { if (typeof window.openSeaChart === 'function') window.openSeaChart(); });
  await sleep(600);
  const zChartBefore = await zoomState();
  await page.mouse.wheel(0, 600);
  await sleep(400);
  const zChartAfter = await zoomState();
  record('zoom-blocked-on-chart',
    !!zChartBefore && !!zChartAfter && Math.abs(zChartAfter.target - zChartBefore.target) < 0.01,
    `海図中の目標ズーム ${zChartBefore && zChartBefore.target.toFixed(2)} -> ${zChartAfter && zChartAfter.target.toFixed(2)}`);
  await safeEval(() => { if (typeof window.closeSeaChart === 'function') window.closeSeaChart(); });
  await sleep(600);

  /* ===== 7. ピンチ: 指を狭めると引き、ピンチ中は操船入力を受けない ===== */
  await safeEval(() => {
    const mk = (id, x, y) => new Touch({ identifier: id, target: document.body, clientX: x, clientY: y });
    const start = new TouchEvent('touchstart', { touches: [mk(1, 400, 400), mk(2, 600, 400)], bubbles: true, cancelable: true });
    window.dispatchEvent(start);
    const move = new TouchEvent('touchmove', { touches: [mk(1, 450, 400), mk(2, 550, 400)], bubbles: true, cancelable: true });
    window.dispatchEvent(move);
  });
  await sleep(300);
  const zPinch = await zoomState();
  record('pinch-zoom', !!zPinch && zPinch.pinch === true && zPinch.target > 1.2,
    `ピンチ中 pinch=${zPinch && zPinch.pinch} target=${zPinch && zPinch.target.toFixed(2)} (指間200->100で引く)`);
  const pinchInput = await safeEval(() => ({
    vecX: typeof sailInputVecX !== 'undefined' ? sailInputVecX : null,
    vecZ: typeof sailInputVecZ !== 'undefined' ? sailInputVecZ : null,
  }));
  record('pinch-no-steer', pinchInput.vecX === 0 && pinchInput.vecZ === 0,
    `ピンチ中の操船入力 vec=(${pinchInput.vecX},${pinchInput.vecZ})`);
  await safeEval(() => {
    const end = new TouchEvent('touchend', { touches: [], bubbles: true, cancelable: true });
    window.dispatchEvent(end);
  });
  await sleep(300);
  const zPinchEnd = await zoomState();
  record('pinch-end', !!zPinchEnd && zPinchEnd.pinch === false, `ピンチ終了後 pinch=${zPinchEnd && zPinchEnd.pinch}`);
  // 岩の確認は従来構図 (zoom=1) へ戻してから行う
  await page.mouse.move(640, 400);
  for (let i = 0; i < 3; i++) { await page.mouse.wheel(0, -600); await sleep(100); }
  await sleep(2000);

  /* ===== 8. 岩礁: 近づいて大きさを見て、ぶつかって船体が傷む ===== */
  const rockInfo = await safeEval(() => {
    const rock = SAIL_ROCKS.find(r => r.areaId === 1 && r.x === -82 && r.z === -150);
    const boat = islandPort.userData.boat;
    boat.position.set(rock.x, boat.position.y, rock.z + rock.r + 10);
    sailHeading = Math.PI; sailCamYaw = sailHeading;
    sailSpeed = 0; sailTurnVel = 0;
    sailSnapCameraToFrame();
    return { x: rock.x, z: rock.z, r: rock.r, hull: window.sailHullState ? window.sailHullState().hull : null };
  });
  await sleep(800);
  await page.screenshot({ path: path.join(OUT, 'pc-rock-approach.png'), timeout: 120000 });
  record('rock-size', rockInfo.r >= 7.4, `対象の岩 r=${rockInfo.r} (旧4.4の1.7倍)`);
  await page.keyboard.down('w');
  const hit = await waitSail((s) => {
    return s.speed > 3;
  }, 120000, '岩へ向けて加速');
  // 衝突で船体が傷み、岩の外へ押し出されるまで待つ
  const t0 = Date.now();
  let hitState = null;
  for (;;) {
    hitState = await safeEval((rock) => {
      const boat = islandPort.userData.boat;
      const dx = rock.x - boat.position.x;
      const dz = rock.z - boat.position.z;
      const dist = Math.hypot(dx, dz);
      // 低fps環境で減速・逸れても衝突まで届くよう、岩の中心へ向け直し速度を保つ
      if (dist > rock.r + 1.3 + 0.3 && typeof sailSpeed !== 'undefined' && sailSpeed < 4) {
        sailHeading = Math.atan2(dx, dz);
        sailSpeed = 5;
      }
      return {
        hull: window.sailHullState ? window.sailHullState().hull : null,
        dist,
        speed: typeof sailSpeed !== 'undefined' ? sailSpeed : null,
      };
    }, rockInfo);
    if (hitState.hull !== null && hitState.hull < 100) break;
    if (Date.now() - t0 > 240000) break;
    await sleep(300);
  }
  await page.keyboard.up('w');
  record('rock-hit-damage', hitState && hitState.hull < 100,
    `衝突後の船体=${hitState && hitState.hull}% 岩中心までの距離=${hitState && hitState.dist.toFixed(2)} (判定半径+余白=${(rockInfo.r + 1.3).toFixed(1)})`);
  record('rock-pushout', hitState && hitState.dist >= rockInfo.r + 1.3 - 0.05,
    `押し出し後の距離=${hitState && hitState.dist.toFixed(2)}`);
  await page.screenshot({ path: path.join(OUT, 'pc-rock-hit.png'), timeout: 120000 });

  /* ===== 9. スマホ横持ち (844x390): 引いた構図 ===== */
  // ゲームが全画面化しているため setViewportSize は使えない。CDPの画面エミュレーションで切り替える
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 1, mobile: false });
  await sleep(1500);
  await safeEval(() => {
    const boat = islandPort.userData.boat;
    boat.position.set(-30, boat.position.y, -38);
    sailHeading = Math.PI; sailCamYaw = sailHeading;
    sailSpeed = 0; sailTurnVel = 0;
    sailSnapCameraToFrame();
  });
  await page.mouse.move(422, 195);
  for (let i = 0; i < 10; i++) { await page.mouse.wheel(0, 600); await sleep(120); }
  await sleep(2500);
  const mPhone = await cameraMetrics();
  record('zoom-out-phone',
    mPhone.dist > 14 && Math.abs(mPhone.fov - 60) < 1.5
    && mPhone.allInFront && mPhone.minX > -1 && mPhone.maxX < 1 && mPhone.minY > -1 && mPhone.maxY < 1,
    `距離=${mPhone.dist.toFixed(2)} 高さ=${mPhone.camY.toFixed(2)} FOV=${mPhone.fov.toFixed(1)} 船の画面内 x[${mPhone.minX.toFixed(2)},${mPhone.maxX.toFixed(2)}] y[${mPhone.minY.toFixed(2)},${mPhone.maxY.toFixed(2)}]`);
  await page.screenshot({ path: path.join(OUT, 'phone-zoom-out.png'), timeout: 120000 });

} catch (e) {
  record('fatal', false, String(e && e.message || e).slice(0, 300));
  try { await page.screenshot({ path: path.join(OUT, 'fatal.png'), timeout: 120000 }); } catch {}
}

const okCount = results.filter(r => r.ok).length;
console.log(`\n結果: ${okCount}/${results.length} OK`);
await writeFile(path.join(OUT, 'report.json'), JSON.stringify({ at: new Date().toISOString(), results }, null, 2));
await browser.close();
server.close();
process.exit(results.every(r => r.ok) ? 0 : 1);
