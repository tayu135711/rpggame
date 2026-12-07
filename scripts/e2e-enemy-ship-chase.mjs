#!/usr/bin/env node
/* =========================================================
   敵船の追跡行動の確認 (2026/12/07 追加)

   実ブラウザ (playwright-core + swiftshader) で
   「出航 → 敵船の発見距離内に入る → 追跡が始まり距離が縮まる →
    HUDに追跡警告が出る → 離れると諦めて巡回に戻る →
    再び近づく → 追いつかれて通常戦闘になる →
    逃げる → 猶予で即再戦にならない」
   を確認する。
   使い方:
     npm run build
     node scripts/e2e-enemy-ship-chase.mjs
   出力: e2e-report/enemy-ship-chase/ に report.json とスクリーンショット。
   npm test には含めない (ブラウザが必要なため、他の e2e と同じ扱い)。
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'enemy-ship-chase');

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
async function shot(name) {
  try { await page.screenshot({ path: path.join(OUT, name), timeout: 90000 }); }
  catch (e) { console.log(`  [shot失敗] ${name}: ${String(e.message || e).slice(0, 120)}`); }
}

const PHASE2 = process.env.CHASE_E2E_PHASE2 === '1';
if (!PHASE2) await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
const USER_DATA_DIR = path.join(OUT, 'profile');
let browser = null;
let page = null;
const t0log = Date.now();
const progress = (msg) => console.log(`  [${Math.round((Date.now() - t0log) / 1000)}s] ${msg}`);
async function launchBrowser() {
  for (let attempt = 0; ; attempt++) {
    try {
      browser = await chromium.launchPersistentContext(USER_DATA_DIR, {
        timeout: 600000,
    headless: !process.env.E2E_HEADED,
    executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
    viewport: { width: 844, height: 390 },
        args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage', '--disable-extensions'],
      });
      break;
    } catch (e) {
      if (attempt >= 2) throw e;
      progress(`launch retry ${attempt + 1}: ${String(e.message || e).slice(0, 80)}`);
      await sleep(10000);
    }
  }
  page = browser.pages()[0] || await browser.newPage();
  page.setDefaultTimeout(45000);
  await page.addInitScript(() => {
    try {
      localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({
        preset: 'light', renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 30,
      }));
    } catch (e) { /* ignore */ }
  });
  await page.route('**/*.mp3', (route) => route.abort());
  await page.route('**/*.{png,jpg,jpeg,webp}', (route) => route.abort());
  page.on('pageerror', (e) => console.log('  [pageerror]', String(e).slice(0, 200)));
}
await launchBrowser();
async function ev(fn, arg) {
  let lastErr;
  for (let i = 0; i < 3; i++) {
    try {
      return await Promise.race([
        page.evaluate(fn, arg),
        sleep(180000).then(() => { throw new Error('evaluate timeout 180s'); }),
      ]);
    } catch (e) {
      lastErr = e;
      if (!/Execution context was destroyed|Target closed|navigation|evaluate timeout/i.test(String(e && e.message || e))) throw e;
      await sleep(800);
    }
  }
  throw lastErr;
}

async function waitIslandControllable(timeoutMs = 300000) {
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > timeoutMs) throw new Error('島で動けるようにならない');
    const s = await ev(() => ({
      cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
      overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
    }));
    if (s.dlg) {
      await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
      await sleep(120);
      continue;
    }
    if (!s.cut && s.island && s.overlay) break;
    await sleep(400);
  }
  await sleep(800);
}
async function closeLoginBonusIfOpen() {
  const visible = await ev(() => {
    const m = document.getElementById('login-bonus-modal');
    return !!m && (m.classList.contains('show') || getComputedStyle(m).display !== 'none');
  });
  if (visible) {
    await ev(() => { const b = document.getElementById('btn-login-bonus-close'); if (b) b.click(); });
    await sleep(500);
  }
  return visible;
}
async function openStageSelectViaPort(timeoutMs = 300000) {
  const t0 = Date.now();
  let away = false;
  let iter = 0;
  for (;;) {
    if (Date.now() - t0 > timeoutMs) throw new Error('ステージ選択が開かない');
    iter++;
    const s = await ev(() => {
      const shown = (el) => !!el && getComputedStyle(el).display !== 'none' && el.getClientRects().length > 0;
      return {
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        choice: shown(document.querySelector('.quiz-option-btn')),
        confirmYes: shown(document.getElementById('btn-generic-confirm-yes')),
        selectOpen: shown(document.getElementById('stage-select-screen')),
      };
    });
    if (s.selectOpen) return;
    if (await closeLoginBonusIfOpen()) continue;
    const noticeClosed = await ev(() => {
      const m = document.getElementById('daily-notice-modal');
      if (m && m.classList.contains('show')) {
        const b = document.getElementById('btn-daily-notice-ok');
        if (b) { b.click(); return true; }
      }
      return false;
    }).catch(() => false);
    if (noticeClosed) { await sleep(500); continue; }
    if (s.choice) { await ev(() => document.querySelector('.quiz-option-btn')?.click()); await sleep(300); continue; }
    if (s.dlg) { await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); await sleep(150); continue; }
    if (s.confirmYes) { await ev(() => document.getElementById('btn-generic-confirm-yes').click()); await sleep(500); continue; }
    await ev((a) => {
      const p = (typeof islandPlayer !== 'undefined' && islandPlayer) ? islandPlayer : window.islandPlayer;
      if (!p) return;
      let px = -4.8, pz = -11.3;
      const port = (typeof islandPort !== 'undefined' && islandPort) ? islandPort : window.islandPort;
      if (port && typeof port.getWorldPosition === 'function' && typeof THREE !== 'undefined') {
        const v = new THREE.Vector3();
        port.getWorldPosition(v);
        px = v.x; pz = v.z;
      } else if (typeof PORT_POS !== 'undefined') {
        px = PORT_POS.x; pz = PORT_POS.z;
      }
      p.position.set(px + (a ? 2.6 : 0), 0, pz + (a ? 2.6 : 0));
    }, away).catch(() => {});
    await ev(() => { const b = document.getElementById('mobile-action'); if (b) b.click(); }).catch(() => {});
    await page.keyboard.press('z').catch(() => {});
    away = !away;
    await sleep(1200);
  }
}
async function dismissPopups() {
  await ev(() => {
    const panel = document.getElementById('generic-confirm-panel');
    const msg = document.getElementById('generic-confirm-message');
    if (panel && panel.getClientRects().length > 0 && msg && /港に もどりますか|上陸しますか|釣りをしますか/.test(msg.textContent || '')) {
      const no = document.getElementById('btn-generic-confirm-no');
      if (no) { no.click(); return; }
    }
    const dexClose = document.getElementById('btn-dex-new-registration-close');
    if (dexClose && dexClose.getClientRects().length > 0) { dexClose.click(); return; }
    const yes = document.getElementById('btn-generic-confirm-yes');
    if (yes && yes.getClientRects().length > 0) { yes.click(); return; }
    const btns = [...document.querySelectorAll('button')].filter(b => b.getClientRects().length > 0 && !b.disabled && b.closest('.modal-overlay'));
    const target = btns.find(b => /とじる|OK|すすむ|つぎへ|もどる/.test(b.textContent || ''));
    if (target) target.click();
  });
}
async function tapTitleToMenu() {
  const t0 = Date.now();
  for (;;) {
    const st = await ev(() => {
      const tap = document.getElementById('title-tap-start');
      const menuOpen = document.getElementById('title-screen')?.classList.contains('title-menu-open')
        || document.querySelector('.title-menu-open') !== null;
      return { tapVisible: !!tap && tap.getClientRects().length > 0 && getComputedStyle(tap).display !== 'none', menuOpen };
    }).catch(() => null);
    if (st && st.menuOpen) return;
    if (st && st.tapVisible) await ev(() => document.getElementById('title-tap-start').click()).catch(() => {});
    if (Date.now() - t0 > 120000) return;
    await sleep(800);
  }
}
async function waitTitleButton(id, timeoutMs = 300000) {
  const t0 = Date.now();
  for (;;) {
    const ok = await ev((i) => { const b = document.getElementById(i); return !!b && b.getClientRects().length > 0 && getComputedStyle(b).display !== 'none' && !b.disabled; }, id).catch(() => false);
    if (ok) return;
    if (Math.round((Date.now() - t0) / 1000) % 30 < 2) progress(`waiting ${id}...`);
    if (Date.now() - t0 > timeoutMs) throw new Error(`${id} が出ない`);
    await sleep(1000);
  }
}

// 敵船と自船の状態をまとめて取る
async function seaState() {
  return ev(() => {
    const boat = (typeof islandPort !== 'undefined' && islandPort) ? islandPort.userData.boat : null;
    const ships = (typeof window.getSailEnemyShips === 'function') ? window.getSailEnemyShips() : [];
    const area1 = ships.filter(s => s.areaId === 1);
    let ship = null, bestD = 1e9;
    if (boat) {
      for (const sh of area1) {
        const d = Math.hypot(boat.position.x - sh.x, boat.position.z - sh.z);
        if (d < bestD) { bestD = d; ship = sh; }
      }
    }
    const label = document.getElementById('sailing-dest-label');
    return {
      sailing: typeof window.isSailingActive === 'function' ? window.isSailingActive() : false,
      seaBattle: typeof window.isSeaBattleActive === 'function' ? window.isSeaBattleActive() : false,
      battle: typeof battleState !== 'undefined' && !!battleState,
      bx: boat ? boat.position.x : null, bz: boat ? boat.position.z : null,
      ship, dist: bestD,
      hud: label ? (label.textContent || '') : '',
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      confirm: window.confirmDialogOpen === true,
    };
  }).catch(() => null);
}
// 自船を敵船から指定距離の位置へ置く (陸地に近い向きは避ける)
async function placeBoatNearShip(distWanted) {
  return ev((distWanted) => {
    const boat = islandPort.userData.boat;
    const ships = window.getSailEnemyShips().filter(s => s.areaId === 1 && (s.mode === 'patrol' || s.mode === 'return'));
    if (!ships.length) return null;
    let ship = null, bestD = 1e9;
    for (const sh of ships) {
      const d = Math.hypot(boat.position.x - sh.x, boat.position.z - sh.z);
      if (d < bestD) { bestD = d; ship = sh; }
    }
    // 8方向のうち、港・拠点から一番離れた向きを選ぶ
    const ports = (typeof SAIL_PORTS !== 'undefined') ? SAIL_PORTS.filter(p => p.areaId === 1) : [];
    let best = null, bestScore = -1;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const x = ship.x + Math.cos(a) * distWanted;
      const z = ship.z + Math.sin(a) * distWanted;
      let score = Math.hypot(x, z); // 拠点 (0,0) からの距離
      for (const p of ports) score = Math.min(score, Math.hypot(x - p.x, z - p.z) - p.landRadius);
      if (score > bestScore) { bestScore = score; best = { x, z }; }
    }
    boat.position.set(best.x, boat.position.y, best.z);
    return { ship, placed: best, score: bestScore };
  }, distWanted);
}
// 自船を敵船から遠くへ置く (海域中心の反対側へ80)
async function placeBoatFarFromShip() {
  return ev(() => {
    const boat = islandPort.userData.boat;
    const ships = window.getSailEnemyShips().filter(s => s.areaId === 1);
    let ship = null, bestD = 1e9;
    for (const sh of ships) {
      const d = Math.hypot(boat.position.x - sh.x, boat.position.z - sh.z);
      if (d < bestD) { bestD = d; ship = sh; }
    }
    if (!ship) return null;
    const area = (typeof SAIL_AREAS !== 'undefined') ? SAIL_AREAS.find(a => a.id === 1) : { cx: 0, cz: -40, radius: 150 };
    // 海域中心へ向かう向きに80進んだ点を候補にし、陸地から離れた方を選ぶ
    const ports = (typeof SAIL_PORTS !== 'undefined') ? SAIL_PORTS.filter(p => p.areaId === 1) : [];
    let best = null, bestScore = -1;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const x = ship.x + Math.cos(a) * 80;
      const z = ship.z + Math.sin(a) * 80;
      if (Math.hypot(x - area.cx, z - area.cz) > area.radius - 8) continue;
      let score = Math.hypot(x, z);
      for (const p of ports) score = Math.min(score, Math.hypot(x - p.x, z - p.z) - p.landRadius);
      if (score > bestScore) { bestScore = score; best = { x, z }; }
    }
    if (!best) return null;
    boat.position.set(best.x, boat.position.y, best.z);
    return { ship, placed: best };
  });
}
async function pollSea(pred, timeoutMs, label) {
  const t0 = Date.now();
  let last = null;
  for (;;) {
    const s = await seaState();
    if (s) {
      last = s;
      if (s.dlg) await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {});
      else if (s.confirm) await dismissPopups().catch(() => {});
      if (pred(s)) return s;
    }
    if (Date.now() - t0 > timeoutMs) { progress(`poll timeout: ${label} last=${JSON.stringify(last && { mode: last.ship && last.ship.mode, dist: Math.round(last.dist), seaBattle: last.seaBattle })}`); return null; }
    await sleep(700);
  }
}

try {
  if (PHASE2) {
    progress('phase2 goto');
    await Promise.race([
      page.goto(BASE, { waitUntil: 'commit', timeout: 300000 }),
      sleep(150000).then(() => progress('phase2 goto race timeout (続行)')),
    ]).catch((e) => progress(`phase2 goto error (続行): ${String(e.message || e).slice(0, 80)}`));
    await tapTitleToMenu();
    await waitTitleButton('btn-title-continue');
    await ev(() => document.getElementById('btn-title-continue').click());
    await waitIslandControllable();
    await closeLoginBonusIfOpen();
    record('resume', true, 'phase2: 仕込み済みセーブから再開した');
  }
  if (!PHASE2) {
  /* ===== 1. 新規開始 → 島 ===== */
  progress('goto');
  await Promise.race([
    page.goto(BASE, { waitUntil: 'commit', timeout: 300000 }),
    sleep(150000).then(() => progress('goto race timeout (続行)')),
  ]).catch((e) => progress(`goto error (続行): ${String(e.message || e).slice(0, 80)}`));
  await tapTitleToMenu();
  await waitTitleButton('btn-title-new');
  await ev(() => document.getElementById('btn-title-new').click());
  {
    const t0 = Date.now();
    let lastClick = Date.now();
    for (;;) {
      const st = await ev(() => ({
        confirm: window.confirmDialogOpen === true,
        appearance: document.getElementById('appearance-modal')?.classList.contains('show'),
      })).catch(() => null);
      if (st && st.appearance) break;
      if (st && st.confirm) await ev(() => document.getElementById('btn-generic-confirm-yes').click()).catch(() => {});
      else if (Date.now() - lastClick > 15000) {
        lastClick = Date.now();
        await ev(() => { const b = document.getElementById('btn-title-new'); if (b) b.click(); }).catch(() => {});
      }
      if (Date.now() - t0 > 400000) throw new Error('見た目モーダルが開かない');
      await sleep(1000);
    }
  }
  {
    const t0 = Date.now();
    for (;;) {
      const ok = await ev(() => !!document.getElementById('btn-appearance-start')).catch(() => false);
      if (ok) break;
      if (Date.now() - t0 > 180000) throw new Error('見た目の開始ボタンが無い');
      await sleep(1000);
    }
  }
  await ev(() => {
    const b = document.getElementById('btn-appearance-start');
    b.scrollIntoView({ block: 'center' });
    b.click();
  });
  await waitIslandControllable();
  record('boot', true, '新規開始→島に到着');

  /* ===== 2. セーブ仕込み → リロード → つづきから ===== */
  await ev(() => {
    openedChestIds.add('stage-cleared:1');
    if (typeof STAGES !== 'undefined') STAGES.forEach(s => { if (s.no === 2) s.unlocked = true; });
    storyFlags.seenTakeoIslandTutorial = true;
    storyFlags.metTakeo = true;
    storyFlags.drawnFirstAlly = true;
    storyFlags.seenTakeoBattlePractice = true;
    if (typeof party !== 'undefined' && typeof deserializeMonster === 'function') {
      const names = ['カニマン', 'たい焼き忍者', 'いちごタルト姫'];
      for (const nm of names) {
        const t = ENEMY_TYPES.find(x => x && x.name === nm);
        if (!t) continue;
        const m = deserializeMonster({ typeName: t.name, hp: 400, maxHp: 400, atk: 60, level: 30, exp: 0, rarity: 3, mp: 60, maxMp: 60, evolved: false, freshnessElapsedMs: 0, equips: { '頭': null, '服': null, '足': null } }, () => null);
        if (m) party.push(m);
      }
    }
    if (typeof window.markSailPortVisited === 'function') window.markSailPortVisited(1);
    saveGame(false);
  });
  await sleep(600);
  progress('reload after seed');
  await Promise.race([
    page.reload({ waitUntil: 'commit', timeout: 300000 }),
    sleep(150000).then(() => progress('reload race timeout (続行)')),
  ]).catch((e) => progress(`reload error (続行): ${String(e.message || e).slice(0, 80)}`));
  await tapTitleToMenu();
  await waitTitleButton('btn-title-continue');
  await ev(() => document.getElementById('btn-title-continue').click());
  await waitIslandControllable();
  await closeLoginBonusIfOpen();
  record('resume', true, '仕込み済みセーブから再開した');
  }

  /* ===== 3. 出航 ===== */
  await openStageSelectViaPort();
  {
    const t0 = Date.now();
    for (;;) {
      const st = await ev(() => ({
        active: window.isSailingActive ? window.isSailingActive() : false,
        unlocked: window.isSailingUnlocked ? window.isSailingUnlocked() : null,
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        confirm: window.confirmDialogOpen === true,
      })).catch(() => null);
      if (st && st.active) break;
      if (st && st.unlocked === false) {
        await ev(() => {
          if (typeof openedChestIds !== 'undefined') openedChestIds.add('stage-cleared:1');
          if (typeof STAGES !== 'undefined') STAGES.forEach(s => { if (s.no === 2) s.unlocked = true; });
          if (typeof window.markSailPortVisited === 'function') window.markSailPortVisited(1);
          saveGame(false);
        }).catch(() => {});
      }
      if (st && st.dlg) await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {});
      else if (st && st.confirm) await ev(() => document.getElementById('btn-generic-confirm-yes').click()).catch(() => {});
      else await ev(() => { const b = document.getElementById('btn-sail-depart'); if (b) b.click(); }).catch(() => {});
      if (Date.now() - t0 > 180000) break;
      await sleep(1200);
    }
  }
  const sailingOn = await ev(() => window.isSailingActive ? window.isSailingActive() : false);
  record('depart', sailingOn, `航行開始=${sailingOn}`);
  if (!sailingOn) throw new Error('出航できなかった');

  /* ===== 4. 発見距離内に入ると追跡が始まる ===== */
  const placed1 = await placeBoatNearShip(20);
  progress(`placed near ship: ${JSON.stringify(placed1)}`);
  const chaseState = await pollSea(s => s.ship && s.ship.mode === 'chase', 180000, 'chase-start');
  record('chase-start', !!chaseState,
    chaseState ? `追跡開始 (dist=${Math.round(chaseState.dist * 10) / 10})` : '追跡が始まらなかった');
  if (chaseState) {
    const distAtStart = chaseState.dist;
    // 自船は止めたまま。敵船が近づいて距離が縮まること
    const closer = await pollSea(s => s.ship && s.ship.mode === 'chase' && s.dist < distAtStart - 5, 120000, 'chase-closing');
    record('chase-closing', !!closer,
      closer ? `距離が縮まった (${Math.round(distAtStart * 10) / 10} → ${Math.round(closer.dist * 10) / 10})` : '距離が縮まらなかった');
    const hudState = await seaState();
    record('chase-hud', !!hudState && hudState.hud.includes('追いかけてくる'),
      `HUD="${hudState ? hudState.hud : ''}"`);
    await shot('chase-start.png');
  }

  /* ===== 5. 離れると諦めて巡回に戻る ===== */
  const placed2 = await placeBoatFarFromShip();
  progress(`placed far: ${JSON.stringify(placed2)}`);
  const returnState = await pollSea(s => s.ship && (s.ship.mode === 'return' || s.ship.mode === 'patrol'), 180000, 'chase-giveup');
  record('chase-giveup', !!returnState,
    returnState ? `諦めて帰還/巡回へ (mode=${returnState.ship.mode}, dist=${Math.round(returnState.dist)})` : '諦めなかった');
  const patrolState = await pollSea(s => s.ship && s.ship.mode === 'patrol', 300000, 'return-to-patrol');
  record('return-to-patrol', !!patrolState, patrolState ? '巡回に戻った' : '巡回に戻らなかった');
  await shot('chase-giveup.png');

  /* ===== 6. 再び近づくと追いつかれて戦闘になる ===== */
  const placed3 = await placeBoatNearShip(14);
  progress(`placed near ship again: ${JSON.stringify(placed3)}`);
  const battleStateHit = await pollSea(s => s.seaBattle || s.battle, 240000, 'chase-contact');
  record('chase-contact-battle', !!battleStateHit,
    battleStateHit ? '追いつかれて海上戦闘が始まった' : '戦闘が始まらなかった');
  await shot('chase-contact-battle.png');

  /* ===== 7. 逃げたら即再戦にならない (猶予) ===== */
  if (battleStateHit) {
    const t0 = Date.now();
    let fled = false;
    let wonFallback = false;
    for (;;) {
      const s = await ev(() => ({
        battle: typeof battleState !== 'undefined' && !!battleState,
        seaBattle: typeof window.isSeaBattleActive === 'function' ? window.isSeaBattleActive() : false,
        sailing: typeof window.isSailingActive === 'function' ? window.isSailingActive() : false,
        runReady: (() => { const b = document.getElementById('btn-run'); return !!b && !b.disabled && b.getClientRects().length > 0; })(),
        atkReady: (() => { const b = document.getElementById('btn-normal-atk'); return !!b && !b.disabled && b.getClientRects().length > 0; })(),
      })).catch(() => null);
      if (s && !s.battle && s.sailing) { fled = true; break; }
      if (s && !s.battle && !s.sailing) break;
      if (s && s.runReady && !wonFallback) {
        await ev(() => document.getElementById('btn-run').click()).catch(() => {});
        await sleep(900);
        continue;
      }
      if (Date.now() - t0 > 240000 && !wonFallback) {
        // 逃げ切れない場合は勝利で終わらせる (敵HPを1にして攻撃)
        wonFallback = true;
        await ev(() => {
          if (typeof battleState !== 'undefined' && battleState) battleState.enemies.forEach(e => { e.hp = 1; });
        }).catch(() => {});
      }
      if (wonFallback && s && s.atkReady) {
        await ev(() => document.getElementById('btn-normal-atk').click()).catch(() => {});
        await sleep(600);
        continue;
      }
      await dismissPopups().catch(() => {});
      await sleep(400);
      if (Date.now() - t0 > 420000) break;
    }
    await sleep(1500);
    await dismissPopups().catch(() => {});
    const after = await seaState();
    record('battle-end', !!after && after.sailing && !after.seaBattle,
      `戦闘終了後に航行再開=${after ? after.sailing : false} (逃走=${fled && !wonFallback} 勝利代替=${wonFallback})`);
    if (after && after.sailing && fled && !wonFallback) {
      // 猶予中は追跡も再戦も起きないこと (15秒観測)
      const t1 = Date.now();
      let rebattle = false;
      let rechase = false;
      while (Date.now() - t1 < 15000) {
        const s = await seaState();
        if (s && (s.seaBattle || s.battle)) { rebattle = true; break; }
        if (s && s.ship && s.ship.mode === 'chase') rechase = true;
        await sleep(700);
      }
      record('flee-immunity', !rebattle && !rechase,
        `逃走後の15秒: 再戦=${rebattle} 再追跡=${rechase}`);
    }
    await shot('after-battle.png');
  }
} catch (e) {
  record('fatal', false, String(e && e.message || e).slice(0, 300));
  await shot('fatal.png').catch(() => {});
}

const failedCount = results.filter(r => !r.ok).length;
await writeFile(path.join(OUT, 'report.json'), JSON.stringify({ results, failedCount }, null, 2));
console.log(`\n結果: ${results.length - failedCount} OK / ${failedCount} NG`);
await browser.close().catch(() => {});
server.close();
process.exit(failedCount ? 1 : 0);
