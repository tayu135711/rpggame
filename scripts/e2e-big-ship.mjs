#!/usr/bin/env node
/* =========================================================
   大きな強敵船と気配の演出の通し確認 (2026/12/07 追加)

   実ブラウザ (playwright-core + swiftshader) で
   「出航 → ゲートをくぐってあらなみ海へ →
    大きな強敵船に近づく → 気配の演出 (暗転・主人公のセリフ) →
    接触して戦闘 (海の精霊が中心・でかい船のタイトル) →
    勝利 → 沈没＋追加コイン → 離れると雰囲気が戻る」
   を通しで確認する。
   使い方:
     npm run build
     node scripts/e2e-big-ship.mjs
   出力: e2e-report/big-ship/ に report.json とスクリーンショット。
   npm test には含めない (ブラウザが必要なため、他の e2e と同じ扱い)。
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'big-ship');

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
// 固定ポート: 再実行時にオリジンが変わるとlocalStorageのセーブが見えなくなるため
await new Promise(r => server.listen(8947, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/`;

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const results = [];
function record(id, ok, detail) {
  const prev = results.findIndex(r => r.id === id);
  if (prev >= 0) results.splice(prev, 1);
  results.push({ id, ok, detail });
  console.log(`${ok ? '  [OK]  ' : '  [NG]  '} ${id}: ${detail}`);
}
async function shot(name) {
  try { await page.screenshot({ path: path.join(OUT, name), timeout: 90000 }); }
  catch (e) { console.log(`  [shot失敗] ${name}: ${String(e.message || e).slice(0, 120)}`); }
}
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
const USER_DATA_DIR = path.join(OUT, 'profile');
let browser = null;
let page = null;
const t0log = Date.now();
const progress = (msg) => console.log(`  [${Math.round((Date.now() - t0log) / 1000)}s] ${msg}`);
async function launchBrowser() {
  browser = await chromium.launchPersistentContext(USER_DATA_DIR, {
    headless: !process.env.E2E_HEADED,
    executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
    viewport: { width: 960, height: 600 },
    args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage', '--disable-extensions'],
  });
  page = browser.pages()[0] || await browser.newPage();
  page.setDefaultTimeout(45000);
  page.on('pageerror', (e) => console.log('  [pageerror]', String(e.message || e).slice(0, 200)));
}
async function ev(fn, arg) {
  // SW再読み込みなどで実行が壊れたら少し待って再試行する
  let lastErr = null;
  for (let i = 0; i < 6; i++) {
    try { return await page.evaluate(fn, arg); }
    catch (e) { lastErr = e; await sleep(1500); }
  }
  throw lastErr;
}
async function waitIslandControllable(timeoutMs = 900000) {
  const t0 = Date.now();
  let iter = 0;
  for (;;) {
    if (Date.now() - t0 > timeoutMs) throw new Error('島で動けるようにならない');
    iter++;
    const s = await ev(() => ({
      cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
      overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
      areaNotice: (() => { const m = document.getElementById('sea-area-notice-modal'); return !!m && m.classList.contains('show'); })(),
      dailyNotice: (() => { const m = document.getElementById('daily-notice-modal'); return !!m && m.classList.contains('show'); })(),
      loginBonus: (() => { const m = document.getElementById('login-bonus-modal'); return !!m && m.classList.contains('show'); })(),
    })).catch(() => null);
    if (!s) { await sleep(1000); continue; }
    if (iter % 5 === 0) progress(`island wait ${iter}: cut=${s.cut} dlg=${s.dlg} island=${s.island} overlay=${s.overlay} areaNotice=${s.areaNotice} daily=${s.dailyNotice} login=${s.loginBonus}`);
    if (s.areaNotice) { await ev(() => document.getElementById('btn-sea-area-notice-close')?.click()).catch(() => {}); await sleep(400); continue; }
    if (s.dailyNotice) { await ev(() => document.getElementById('btn-daily-notice-ok')?.click()).catch(() => {}); await sleep(400); continue; }
    if (s.loginBonus) { await closeLoginBonusIfOpen(); continue; }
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
    const notice = document.getElementById('daily-notice-modal');
    if (notice && notice.classList.contains('show')) {
      const b = document.getElementById('btn-daily-notice-ok');
      if (b) { b.click(); return; }
    }
    const areaNoticeClose = document.getElementById('btn-sea-area-notice-close');
    if (areaNoticeClose && areaNoticeClose.getClientRects().length > 0) { areaNoticeClose.click(); return; }
    const yes = document.getElementById('btn-generic-confirm-yes');
    if (yes && yes.getClientRects().length > 0) { yes.click(); return; }
    const btns = [...document.querySelectorAll('button')].filter(b => b.getClientRects().length > 0 && !b.disabled && b.closest('.modal-overlay'));
    const target = btns.find(b => /とじる|OK|すすむ|つぎへ|もどる/.test(b.textContent || ''));
    if (target) target.click();
  }).catch(() => {});
}
async function openStageSelectViaPort(timeoutMs = 600000) {
  const t0 = Date.now();
  let away = false;
  for (;;) {
    if (Date.now() - t0 > timeoutMs) throw new Error('ステージ選択が開かない');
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
      }
      p.position.set(px + (a ? 2.6 : 0), 0, pz + (a ? 2.6 : 0));
    }, away).catch(() => {});
    await ev(() => { const b = document.getElementById('mobile-action'); if (b) b.click(); }).catch(() => {});
    await page.keyboard.press('z').catch(() => {});
    away = !away;
    await sleep(1200);
  }
}
// 操船 (e2e-sea-enemies と同じ作法: カメラ相対の8方向)
const held = new Set();
async function setKeys(want) {
  for (const k of [...held]) if (!want.includes(k)) { await page.keyboard.up(k); held.delete(k); }
  for (const k of want) if (!held.has(k)) { await page.keyboard.down(k); held.add(k); }
}
const COMBOS = [
  { keys: ['w'], phi: 0 }, { keys: ['s'], phi: Math.PI },
  { keys: ['d'], phi: Math.PI / 2 }, { keys: ['a'], phi: -Math.PI / 2 },
  { keys: ['w', 'd'], phi: Math.PI * 0.25 }, { keys: ['w', 'a'], phi: -Math.PI * 0.25 },
  { keys: ['s', 'd'], phi: Math.PI * 0.75 }, { keys: ['s', 'a'], phi: -Math.PI * 0.75 },
];
const norm = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
// 目標 (tx,tz) へ操船する。stopWhen(s) が true になったら止まる。
async function steerTo(tx, tz, timeoutMs, stopWhen) {
  const t0 = Date.now();
  let iter = 0;
  for (;;) {
    if (Date.now() - t0 > timeoutMs) { await setKeys([]); return false; }
    iter++;
    const s = await ev(() => {
      const boat = islandPort.userData.boat;
      return {
        x: boat.position.x, z: boat.position.z,
        camYaw: (typeof sailCamYaw === 'number') ? sailCamYaw : (typeof sailHeading === 'number' ? sailHeading : 0),
        areaId: (typeof sailCurrentAreaId === 'number') ? sailCurrentAreaId : null,
        battle: typeof battleState !== 'undefined' && !!battleState,
        seaBattle: typeof window.isSeaBattleActive === 'function' ? window.isSeaBattleActive() : false,
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        confirm: window.confirmDialogOpen === true,
        choice: (() => { const b = document.querySelector('.quiz-option-btn'); return !!b && b.getClientRects().length > 0; })(),
        presence: (typeof window.getSailBigPresence === 'function') ? window.getSailBigPresence() : null,
        bigShip: (typeof window.getSailEnemyShips === 'function')
          ? (window.getSailEnemyShips().find(x => x.big && x.mode === 'patrol') || null) : null,
      };
    });
    if (stopWhen && stopWhen(s)) { await setKeys([]); return true; }
    if (s.battle || s.seaBattle) { await setKeys([]); return true; }
    if (s.choice) { await ev(() => document.querySelector('.quiz-option-btn')?.click()).catch(() => {}); await sleep(400); continue; }
    if (s.dlg) { await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {}); await sleep(300); continue; }
    if (s.confirm) { await dismissPopups(); await sleep(500); continue; }
    const dx = tx - s.x, dz = tz - s.z;
    const dist = Math.hypot(dx, dz);
    if (iter % 6 === 0) progress(`steer ${iter}: dist=${Math.round(dist)} area=${s.areaId} presence=${s.presence ? Math.round(s.presence.presence * 100) / 100 : '-'}`);
    if (dist < 3) { await setKeys([]); await sleep(400); continue; }
    const want = Math.atan2(dx, dz);
    const phi = norm(s.camYaw - want);
    let best = COMBOS[0], bestDiff = 1e9;
    for (const c of COMBOS) { const d = Math.abs(norm(c.phi - phi)); if (d < bestDiff) { bestDiff = d; best = c; } }
    await setKeys(best.keys);
    if (dist < 14) { await sleep(300); await setKeys([]); await sleep(250); }
    else await sleep(600);
  }
}
async function advancePostBattle() {
  await ev(() => {
    const ids = ['btn-battle-victory-close', 'btn-denpa-status-next'];
    for (const id of ids) {
      const b = document.getElementById(id);
      if (b && !b.disabled && b.getClientRects().length > 0) { b.click(); return; }
    }
  }).catch(() => {});
  await dismissPopups();
}
async function battleLoopAttack(timeoutMs = 700000) {
  const t0 = Date.now();
  await ev(() => {
    if (typeof battleState !== 'undefined' && battleState) battleState.enemies.forEach(e => { e.hp = 1; });
  }).catch(() => {});
  let iter = 0;
  for (;;) {
    if (Date.now() - t0 > timeoutMs) return { ended: false };
    iter++;
    const s = await ev(() => ({
      battle: typeof battleState !== 'undefined' && !!battleState,
      enemies: (typeof battleState !== 'undefined' && battleState) ? battleState.enemies.filter(e => e.alive).length : 0,
      atkReady: (() => { const b = document.getElementById('btn-normal-atk'); return !!b && !b.disabled && b.getClientRects().length > 0; })(),
      victoryModal: (() => { const m = document.getElementById('battle-victory-modal'); return !!m && m.getClientRects().length > 0; })(),
      denpaModal: (() => { const m = document.getElementById('denpa-status-modal'); return !!m && m.getClientRects().length > 0; })(),
      sailing: typeof window.isSailingActive === 'function' ? window.isSailingActive() : false,
      islandVisible: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
    }));
    if (iter % 25 === 0) progress(`battle iter=${iter} enemies=${s.enemies} atk=${s.atkReady} victory=${s.victoryModal}`);
    if (!s.battle) {
      await dismissPopups();
      await sleep(600);
      const s2 = await ev(() => ({
        battle: typeof battleState !== 'undefined' && !!battleState,
        sailing: typeof window.isSailingActive === 'function' ? window.isSailingActive() : false,
        islandVisible: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
      }));
      if (!s2.battle && s2.sailing && s2.islandVisible) return { ended: true };
      if (!s2.battle && !s2.sailing) return { ended: true, sailingEnded: true };
      continue;
    }
    if (s.atkReady) {
      await ev(() => document.getElementById('btn-normal-atk').click());
      await sleep(500);
      continue;
    }
    await advancePostBattle();
    await sleep(350);
  }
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
async function waitTitleButton(id, timeoutMs = 600000) {
  const t0 = Date.now();
  for (;;) {
    const ok = await ev((bid) => { const b = document.getElementById(bid); return !!b && b.getClientRects().length > 0 && getComputedStyle(b).display !== 'none' && !b.disabled; }, id).catch(() => false);
    if (ok) return;
    if (Date.now() - t0 > timeoutMs) throw new Error(`${id} が出ない`);
    await sleep(1000);
  }
}

const SEED_MARKER = path.join(OUT, 'seeded.json');

async function phaseSeed() {
  /* ===== 1. 新規開始 → 島 ===== */
  await launchBrowser();
  progress('goto');
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 });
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
      if (Date.now() - t0 > 600000) throw new Error('見た目モーダルが開かない');
      await sleep(1000);
    }
  }
  {
    const t0 = Date.now();
    for (;;) {
      const ok = await ev(() => !!document.getElementById('btn-appearance-start')).catch(() => false);
      if (ok) break;
      if (Date.now() - t0 > 300000) throw new Error('見た目の開始ボタンが無い');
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

  /* ===== 2. ステージ6までクリア済み (あらなみ海が開く) +強いパーティを仕込んでリロード ===== */
  await ev(() => {
    for (let n = 1; n <= 6; n++) openedChestIds.add(`stage-cleared:${n}`);
    if (typeof STAGES !== 'undefined') STAGES.forEach(s => { if (s.no <= 7) s.unlocked = true; });
    storyFlags.seenTakeoIslandTutorial = true;
    storyFlags.metTakeo = true;
    storyFlags.drawnFirstAlly = true;
    storyFlags.seenTakeoBattlePractice = true;
    if (typeof party !== 'undefined' && party[0]) {
      party[0].level = 60; party[0].hp = 900; party[0].maxHp = 900; party[0].atk = 130;
    }
    if (typeof party !== 'undefined' && typeof deserializeMonster === 'function') {
      const names = ['カニマン', 'たい焼き忍者', 'いちごタルト姫'];
      for (const nm of names) {
        const t = ENEMY_TYPES.find(x => x && x.name === nm);
        if (!t) continue;
        const m = deserializeMonster({ typeName: t.name, hp: 900, maxHp: 900, atk: 130, level: 60, exp: 0, rarity: 4, mp: 120, maxMp: 120, evolved: false, freshnessElapsedMs: 0, equips: { '頭': null, '服': null, '足': null } }, () => null);
        if (m) party.push(m);
      }
    }
    if (typeof window.markSailPortVisited === 'function') {
      for (const n of [1, 2, 3, 4, 5, 6]) window.markSailPortVisited(n);
    }
    saveGame(false);
  });
  await sleep(600);
  await writeFile(SEED_MARKER, JSON.stringify({ seededAt: new Date().toISOString() }));
  await browser.close();
}

async function phaseVerify() {
  await launchBrowser();
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await tapTitleToMenu();
  await waitTitleButton('btn-title-continue');
  await ev(() => document.getElementById('btn-title-continue').click());
  await waitIslandControllable();
  await closeLoginBonusIfOpen();
  record('seed', true, 'ステージ6までクリア済みのセーブで再開');

  /* ===== 3. 出航 ===== */
  await openStageSelectViaPort();
  {
    const t0 = Date.now();
    for (;;) {
      const st = await ev(() => ({
        active: window.isSailingActive ? window.isSailingActive() : false,
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        confirm: window.confirmDialogOpen === true,
      })).catch(() => null);
      if (st && st.active) break;
      if (st && st.dlg) await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {});
      else if (st && st.confirm) await ev(() => document.getElementById('btn-generic-confirm-yes').click()).catch(() => {});
      else await ev(() => { const b = document.getElementById('btn-sail-depart'); if (b) b.click(); }).catch(() => {});
      if (Date.now() - t0 > 180000) break;
      await sleep(1200);
    }
  }
  const sailingOn = await ev(() => window.isSailingActive ? window.isSailingActive() : false);
  record('depart', sailingOn, `航行開始=${sailingOn}`);
  await dismissPopups();
  await sleep(800);

  /* ===== 4. ゲートをくぐってあらなみ海 (海域3) へ ===== */
  const shipsAll = await ev(() => window.getSailEnemyShips ? window.getSailEnemyShips() : []);
  record('big-ships-exist',
    shipsAll.filter(s => s.big).length === 2 && shipsAll.filter(s => s.big && s.areaId === 3).length === 1 && shipsAll.filter(s => s.big && s.areaId === 4).length === 1,
    `大船=${shipsAll.filter(s => s.big).map(s => `海域${s.areaId}:${s.mode}`).join(',')} 全敵船=${shipsAll.length}隻`);
  // ゲート1 (126,-24) の手前へ寄せて操船でくぐる
  await ev(() => { const boat = islandPort.userData.boat; boat.position.set(100, boat.position.y, -24); });
  await sleep(500);
  const toArea2 = await steerTo(140, -24, 300000, (s) => s.areaId === 2);
  record('gate-to-area2', toArea2, 'うみかぜ海へ入った');
  await ev(() => { const boat = islandPort.userData.boat; boat.position.set(1100, boat.position.y, 16); });
  await sleep(500);
  const toArea3 = await steerTo(1140, 16, 300000, (s) => s.areaId === 3);
  record('gate-to-area3', toArea3, 'あらなみ海へ入った');
  await dismissPopups();
  await sleep(800);

  /* ===== 5. 大きな強敵船へ近づく (気配の演出) ===== */
  const big0 = await ev(() => window.getSailEnemyShips().find(s => s.big && s.areaId === 3 && s.mode === 'patrol'));
  record('big-ship-patrol', !!big0, big0 ? `大船の位置=(${Math.round(big0.x)},${Math.round(big0.z)}) 編成=${big0.partyIdx.join(',')}` : '大船が見つからない');
  // 気配の範囲 (58) の外側 85 へ寄せる
  await ev((t) => { const boat = islandPort.userData.boat; boat.position.set(t.x - 85, boat.position.y, t.z); }, big0);
  await sleep(1500);
  const farPresence = await ev(() => window.getSailBigPresence());
  record('presence-far', farPresence.presence === 0 && !farPresence.present,
    `遠方では気配なし (presence=${farPresence.presence})`);
  await shot('big-ship-far.png');
  // 大船へ操船し、気配が立ち上がるのを確認する (セリフは数秒で消えるため
  // 「気配が強い」と「セリフが見えた」を別々に記録して両方そろったら止める)
  let presenceHighSeen = false;
  let lineSeen = false;
  let veilSeen = 0;
  const tPresence = Date.now();
  for (;;) {
    const bigNow = await ev(() => window.getSailEnemyShips().find(s => s.big && s.areaId === 3 && s.mode === 'patrol'));
    if (!bigNow) break;
    const done = await steerTo(bigNow.x, bigNow.z, 60000, (s) => {
      if (s.presence) {
        if (s.presence.presence > 0.5) presenceHighSeen = true;
        if (s.presence.lineVisible) lineSeen = true;
        veilSeen = Math.max(veilSeen, s.presence.veilOpacity || 0);
      }
      if (presenceHighSeen && lineSeen) return true;
      return s.battle || s.seaBattle;
    });
    if ((presenceHighSeen && lineSeen) || done) break;
    if (Date.now() - tPresence > 420000) break;
  }
  const presenceNow = await ev(() => window.getSailBigPresence());
  record('presence-approach',
    presenceHighSeen && lineSeen && veilSeen > 0,
    `気配が強い=${presenceHighSeen} セリフが見えた=${lineSeen} ベール最大=${veilSeen} 現在の気配=${Math.round(presenceNow.presence * 100) / 100}`);
  const lineText = await ev(() => document.getElementById('sailing-hero-line-text')?.textContent || '');
  record('presence-line-text', lineText.includes('大気があれている'), `セリフ=「${lineText}」`);
  await shot('big-ship-presence.png');
  await page.setViewportSize({ width: 844, height: 390 });
  await sleep(1200);
  await shot('big-ship-presence-phone.png');
  await page.setViewportSize({ width: 1280, height: 800 });
  await sleep(800);

  /* ===== 6. 接触して戦闘 ===== */
  const coinsBefore = await ev(() => (typeof window.coins === 'number' ? window.coins : -1));
  let encountered = false;
  const tEnc = Date.now();
  for (;;) {
    const bigNow = await ev(() => window.getSailEnemyShips().find(s => s.big && s.areaId === 3 && s.mode === 'patrol'));
    if (!bigNow) break;
    encountered = await steerTo(bigNow.x, bigNow.z, 120000, (s) => s.battle || s.seaBattle);
    if (encountered) break;
    if (Date.now() - tEnc > 420000) break;
  }
  record('encounter', encountered, encountered ? 'でかい船に接触して戦闘が始まった' : '接触できなかった');
  {
    const t0 = Date.now();
    for (;;) {
      const ready = await ev(() => typeof battleState !== 'undefined' && !!battleState && battleState.enemies.length > 0).catch(() => false);
      if (ready) break;
      if (Date.now() - t0 > 240000) break;
      await sleep(1000);
    }
  }
  const battleInfo = await ev(() => ({
    title: document.getElementById('battle-title')?.textContent || '',
    enemies: (typeof battleState !== 'undefined' && battleState) ? battleState.enemies.map(e => ({ name: e.type.name, sea: !!e.isSeaEncounter, uncatchable: !!e.type.uncatchable })) : [],
    seaBg: window.__seaBattleBg === true,
    stageNo: typeof currentStageNo !== 'undefined' ? currentStageNo : null,
  }));
  record('battle-start',
    battleInfo.title.includes('でかい船') && battleInfo.enemies.length === 3
    && battleInfo.enemies[0].name === '海の精霊' && battleInfo.enemies.every(e => e.sea)
    && battleInfo.seaBg && battleInfo.stageNo === 11,
    `タイトル=「${battleInfo.title}」 敵=${battleInfo.enemies.map(e => e.name).join(',')} 海背景=${battleInfo.seaBg} 代表ステージ=${battleInfo.stageNo}`);
  record('spirit-uncatchable', battleInfo.enemies.length > 0 && battleInfo.enemies[0].uncatchable === true
    && battleInfo.enemies.slice(1).every(e => !e.uncatchable),
    `海の精霊は捕獲不可・取り巻きは捕獲可=${battleInfo.enemies.map(e => `${e.name}:${e.uncatchable ? '不可' : '可'}`).join(',')}`);
  await shot('big-ship-battle.png');

  /* ===== 7. 勝利 → 沈没＋追加コイン ===== */
  const win = await battleLoopAttack();
  const afterWin = await ev(() => ({
    sailing: window.isSailingActive ? window.isSailingActive() : false,
    seaBg: window.__seaBattleBg === true,
    coins: typeof window.coins === 'number' ? window.coins : -1,
    bigMode: (window.getSailEnemyShips().find(s => s.big && s.areaId === 3) || {}).mode || 'none',
  }));
  record('victory-resume', win.ended && afterWin.sailing && !afterWin.seaBg,
    `勝利後に航行再開=${afterWin.sailing} 海背景OFF=${!afterWin.seaBg}`);
  record('big-ship-sinking', afterWin.bigMode === 'sinking' || afterWin.bigMode === 'gone',
    `大船の状態=${afterWin.bigMode}`);
  record('bonus-coins', afterWin.coins - coinsBefore >= 300,
    `コイン ${coinsBefore} → ${afterWin.coins} (差=${afterWin.coins - coinsBefore}、追加300を含む)`);
  await sleep(1500);
  await shot('big-ship-sinking.png');

  /* ===== 8. 離れると雰囲気が戻る ===== */
  await ev(() => { const boat = islandPort.userData.boat; boat.position.set(1950, boat.position.y, -100); });
  {
    const t0 = Date.now();
    let p = null;
    for (;;) {
      p = await ev(() => window.getSailBigPresence());
      if (p.presence === 0 && !p.present && !p.lineVisible) break;
      if (Date.now() - t0 > 60000) break;
      await sleep(800);
    }
    record('presence-clears', p.presence === 0 && !p.present && !p.lineVisible,
      `離れた後の気配=${p.presence} セリフ表示=${p.lineVisible} ベール=${p.veilOpacity}`);
  }
  await shot('big-ship-after.png');
}

try {
  let lastErr = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      progress(`attempt ${attempt}`);
      if (!existsSync(SEED_MARKER)) await phaseSeed();
      await phaseVerify();
      lastErr = null;
      break;
    } catch (e) {
      lastErr = e;
      progress(`attempt ${attempt} 失敗: ${String(e && e.message || e).slice(0, 160)}`);
      try { await browser?.close(); } catch {}
      browser = null; page = null;
      await sleep(5000);
    }
  }
  if (lastErr) throw lastErr;
} catch (e) {
  record('fatal', false, String(e && e.message || e).slice(0, 300));
  await shot('fatal.png').catch(() => {});
} finally {
  const failed = results.filter(r => !r.ok);
  await writeFile(path.join(OUT, 'report.json'), JSON.stringify({ results, failed: failed.length }, null, 2));
  console.log(`\n結果: ${results.length - failed.length}/${results.length} OK`);
  try { await browser?.close(); } catch {}
  server.close();
  process.exit(failed.length ? 1 : 0);
}
