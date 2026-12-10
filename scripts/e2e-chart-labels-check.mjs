#!/usr/bin/env node
/* =========================================================
   実機指摘3件の確認 (2026/12/10)
   1. 海図のラベルが重ならないこと (PC・スマホ横持ち2サイズ・未開封状態)
   2. 上陸ダイアログ: 前進を押し続けて接岸しても出ること (桟橋側・反対側・
      未発見港・出航直後の抑止と再接近)
   3. 港の看板: 接岸時に視界を塞がず、通常距離で島名が読めること
   使い方: npm run build && node scripts/e2e-chart-labels-check.mjs
   出力: E2E_OUT (既定 ~/workspace/chartlabels-shots/) に report.json と画像。
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = process.env.E2E_OUT ? path.resolve(process.env.E2E_OUT) : path.join(ROOT, '..', 'chartlabels-shots');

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
// タイトル画面が残っていると島・航行の更新が止まるため、つづきからで閉じる
async function ensureTitleClosed(page) {
  await safeEval(page, () => {
    if (!document.body.classList.contains('title-screen-active')) return;
    const cont = document.getElementById('btn-title-continue');
    if (cont && !cont.disabled && cont.getClientRects().length > 0) { cont.click(); return; }
    const tap = document.getElementById('title-tap-start');
    if (tap && tap.getClientRects().length > 0) tap.click();
  }).catch(() => {});
  await sleep(600);
}
// 航行入力が遮断されていない状態まで待つ (会話・割り込みモーダルを片付ける)
async function waitSailingInputReady(page, timeoutMs = 120000) {
  const t0 = Date.now();
  for (;;) {
    await ensureTitleClosed(page);
    await dismissInterrupts(page);
    await drainDialogue(page, 5000).catch(() => {});
    const st = await safeEval(page, () => ({
      blocked: typeof sailInputBlocked === 'function' ? sailInputBlocked() : null,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : null,
      chart: typeof sailChartOpen !== 'undefined' ? sailChartOpen : null,
      confirm: typeof confirmDialogOpen !== 'undefined' ? confirmDialogOpen : null,
      islandMenu: typeof isIslandMenuOpen === 'function' ? isIslandMenuOpen() : null,
      loading: typeof window.isTransitionLoadingVisible === 'function' ? window.isTransitionLoadingVisible() : null,
      salvage: typeof sailSalvageOpen !== 'undefined' ? sailSalvageOpen : null,
      transitioning: typeof sailTransitioning !== 'undefined' ? sailTransitioning : null,
      active: typeof sailingActive !== 'undefined' ? sailingActive : null,
      visibleOverlays: Array.from(document.querySelectorAll('.modal-overlay, .online-feature-overlay, .pvp-overlay'))
        .filter(e => e.style.display === 'flex' || e.style.display === 'block' || e.classList.contains('show'))
        .map(e => `${e.id || e.className}:${e.style.display}`),
      anyModal: typeof isAnyModalOpen === 'function' ? isAnyModalOpen() : null,
      anyOverlay: typeof isAnyOverlayVisible === 'function' ? isAnyOverlayVisible() : null,
      dropdown: !!document.getElementById('island-menu-dropdown-panel')?.classList.contains('open'),
      eatConfirm: typeof eatConfirmOpen !== 'undefined' ? eatConfirmOpen : null,
      decoPreview: typeof decorationPreviewActive !== 'undefined' ? decorationPreviewActive : null,
      settingsShow: !!document.getElementById('audio-settings-modal')?.classList.contains('show'),
      titleActive: document.body.classList.contains('title-screen-active'),
    })).catch(() => null);
    if (st && !st.blocked && !st.dlg && !st.chart && !st.titleActive) return;
    if (Date.now() - t0 > timeoutMs) throw new Error(`航行入力が遮断されたまま: ${JSON.stringify(st)}`);
    await sleep(800);
  }
}

// ログインボーナス等の割り込みモーダルを閉じる (航行中の入力を邪魔しないため)
async function dismissInterrupts(page) {
  await safeEval(page, () => {
    const close = document.getElementById('btn-login-bonus-close');
    const modal = document.getElementById('login-bonus-modal');
    if (close && modal && modal.style.display !== 'none') close.click();
    const noticeClose = document.getElementById('btn-notice-close') || document.getElementById('btn-announcement-close');
    if (noticeClose && noticeClose.getClientRects().length > 0) noticeClose.click();
    const daily = document.getElementById('daily-notice-modal');
    if (daily && daily.classList.contains('show')) {
      (document.getElementById('btn-daily-notice-ok') || document.getElementById('btn-daily-notice-close'))?.click();
    }
  }).catch(() => {});
  await sleep(400);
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
async function shot(page, name) {
  for (let i = 0; i < 3; i++) {
    try { await page.screenshot({ path: path.join(OUT, name), timeout: 120000 }); return; }
    catch (e) { if (i === 2) throw e; await sleep(2000); }
  }
}

async function boot(page) {
  await page.route('**/sw.js', (r) => r.abort()).catch(() => {});
  await page.addInitScript(() => {
    try {
      localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({
        renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 30,
        showFps: false, shake: 'off', flash: 'off', hitStop: 'off', cinema: 'off',
        textSpeed: 'instant', textSize: 'normal', cameraDistance: 'normal',
      }));
    } catch (e) { /* noop */ }
  });
  await page.goto(BASE + 'index.html', { waitUntil: 'domcontentloaded', timeout: 180000 });
  await waitFullyLoaded(page);
  // タイトル→見た目選択→島へ。途中で再読み込みが起きても続けられるよう状態を見て進める
  {
    const t0 = Date.now();
    for (;;) {
      const st = await safeEval(page, () => ({
        island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
        overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
        confirm: window.confirmDialogOpen === true,
        appearance: document.getElementById('appearance-modal')?.classList.contains('show'),
        startRects: document.getElementById('btn-appearance-start')?.getClientRects().length || 0,
        contEnabled: (() => { const b = document.getElementById('btn-title-continue'); return !!b && !b.disabled && b.getClientRects().length > 0; })(),
        newVisible: (() => { const b = document.getElementById('btn-title-new'); return !!b && b.getClientRects().length > 0; })(),
        titleActive: document.body.classList.contains('title-screen-active'),
      })).catch(() => null);
      if (st && st.island && st.overlay && !st.titleActive) break;
      if (Date.now() - t0 > 600000) throw new Error(`島へ入れない 状態=${JSON.stringify(st)}`);
      if (!st) { await sleep(1000); continue; }
      if (st.appearance && st.startRects > 0) {
        await safeEval(page, () => document.getElementById('btn-appearance-start').click()).catch(() => {});
      } else if (st.confirm) {
        await safeEval(page, () => document.getElementById('btn-generic-confirm-yes').click()).catch(() => {});
      } else if (st.contEnabled) {
        await safeEval(page, () => document.getElementById('btn-title-continue').click()).catch(() => {});
      } else if (st.newVisible) {
        await safeEval(page, () => document.getElementById('btn-title-new').click()).catch(() => {});
      }
      await sleep(900);
    }
  }
  await waitIslandControllable(page);
  page.on('pageerror', (e) => console.log(`  [pageerror] ${String(e && e.message || e).slice(0, 200)}`));
}

const ALL_PORTS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14, 15, 16];
const TREASURES = ['t1a', 't1b', 't2a', 't2b', 't3a', 't3b', 't4a', 't4b'];

// 全海域開封・全港発見・お宝地図あり・ステージ17クリア済み (ラベル最大状態)
async function seedFull(page) {
  const seeded = await safeEval(page, ([ports, treasures]) => {
    if (typeof islandTutorialWaypoints !== 'undefined') islandTutorialWaypoints = null;
    if (typeof islandTutorialAwaitingDialogue !== 'undefined') islandTutorialAwaitingDialogue = false;
    for (let n = 1; n <= 17; n++) openedChestIds.add('stage-cleared:' + n);
    if (typeof STAGES !== 'undefined') STAGES.forEach(s => { s.unlocked = true; });
    storyFlags.seenTakeoIslandTutorial = true;
    storyFlags.metTakeo = true;
    storyFlags.drawnFirstAlly = true;
    treasures.forEach(id => { storyFlags['treasure_map_' + id] = true; });
    if (typeof party !== 'undefined' && party.length === 0 && typeof deserializeMonster === 'function') {
      const t = ENEMY_TYPES.find(x => x && x.name);
      const m = deserializeMonster({ typeName: t.name, hp: 60, maxHp: 60, atk: 12, level: 5, exp: 0, rarity: 3, mp: 30, maxMp: 30, evolved: false, freshnessElapsedMs: 0, equips: { '頭': null, '服': null, '足': null } }, () => null);
      if (m) party.push(m);
    }
    window.restoreSailingSaveState({ visitedPorts: ports, announcedAreas: [1, 2, 3, 4], revealedAreas: [1, 2, 3, 4], shipDock: 0, departedOnce: true });
    saveGame(false);
    return { dock: window.getSailShipDockStageNo(), unlocked: window.isSailingUnlocked() };
  }, [ALL_PORTS, TREASURES]);
  console.log(`  仕込み後の状態: ${JSON.stringify(seeded)}`);
}

async function departFromHome(page, reseed) {
  for (let attempt = 0; attempt < 4; attempt++) {
    await drainDialogue(page);
    await safeEval(page, () => { if (typeof openStageSelectScreen === 'function') openStageSelectScreen(); }).catch(() => {});
    const shown = await waitVisible(page, '#btn-sail-depart', 15000).then(() => true).catch(() => false);
    if (shown) {
      await sleep(500);
      // ステージを選んでから出航する (未選択だと出航しない)
      await safeEval(page, () => {
        const items = [...document.querySelectorAll('.stage-list-item')];
        const el = items.find(d => (d.textContent || '').includes('ケーキのしま')) || items[0];
        if (el) el.click();
      }).catch(() => {});
      await sleep(700);
      await safeEval(page, () => document.getElementById('btn-sail-depart').click());
      await waitBoat(page, (b) => b.active && !b.transitioning, 180000);
      await sleep(800);
      return;
    }
    // 再読み込みでタイトルへ戻っていたら、つづきから島へ戻って仕込み直す
    const st = await safeEval(page, () => ({
      cont: (() => { const b = document.getElementById('btn-title-continue'); return !!b && !b.disabled && b.getClientRects().length > 0; })(),
      island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
    })).catch(() => null);
    if (st && st.cont) {
      await safeEval(page, () => document.getElementById('btn-title-continue').click()).catch(() => {});
      await waitIslandControllable(page);
      if (reseed) await reseed(page);
    } else {
      await sleep(2000);
    }
  }
  throw new Error('出航できない');
}

const pageErrors = [];
function attachErrors(page) {
  page.on('pageerror', e => pageErrors.push(String(e && e.message || e).slice(0, 300)));
  page.on('console', m => { if (m.type() === 'error') pageErrors.push('console: ' + m.text().slice(0, 300)); });
}
const promptDiag = async (page) => safeEval(page, () => {
  const before = document.getElementById('btn-sail-action')?.style.display;
  let callErr = null;
  try { sailMaybeShowPrompt(); } catch (e) { callErr = String(e && e.message || e); }
  return {
    btnBefore: before,
    btnAfter: document.getElementById('btn-sail-action')?.style.display,
    btnText: document.getElementById('btn-sail-action')?.textContent,
    callErr,
    ctx: typeof sailPromptContext !== 'undefined' ? sailPromptContext.forceKey : null,
    hasInput: typeof sailHasInputNow !== 'undefined' ? sailHasInputNow : null,
    turtleWalk: typeof sailTurtleWalkActive !== 'undefined' ? sailTurtleWalkActive : null,
    homeArmed: typeof sailHomeArmed !== 'undefined' ? sailHomeArmed : null,
    inputVec: [typeof sailInputVecX !== 'undefined' ? sailInputVecX : null, typeof sailInputVecZ !== 'undefined' ? sailInputVecZ : null],
    keys: typeof sailKeys !== 'undefined' ? Array.from(sailKeys) : null,
  };
}).catch(e => ({ err: String(e) }));
const confirmState = async (page) => safeEval(page, () => {
  const yes = document.getElementById('btn-generic-confirm-yes');
  const msg = document.getElementById('generic-confirm-message');
  const hud = document.getElementById('sailing-dest-label');
  return {
    shown: !!yes && yes.getClientRects().length > 0,
    msg: msg ? msg.textContent : null,
    hud: hud ? hud.textContent : null,
    speed: typeof sailSpeed !== 'undefined' ? sailSpeed : null,
  };
});
const actionButtonState = async (page) => safeEval(page, () => {
  const b = document.getElementById('btn-sail-action');
  return {
    shown: !!b && b.getClientRects().length > 0,
    text: b ? b.textContent : null,
  };
});
// 開いている確認ダイアログを「やめる」で閉じる (撮影用の配置で開いた上陸確認の後片付け)
async function closeConfirm(page) {
  await safeEval(page, () => {
    const no = document.getElementById('btn-generic-confirm-no');
    if (no && no.getClientRects().length > 0) no.click();
  }).catch(() => {});
  await sleep(500);
}
async function waitConfirm(page, timeoutMs = 30000) {
  const t0 = Date.now();
  for (;;) {
    const c = await confirmState(page);
    if (c.shown) return { ...c, waitedMs: Date.now() - t0 };
    if (Date.now() - t0 > timeoutMs) return { ...c, waitedMs: Date.now() - t0 };
    await sleep(400);
  }
}
const diagState = async (page) => safeEval(page, () => {
  const boat = islandPort.userData.boat;
  return {
    x: boat.position.x, z: boat.position.z, area: sailCurrentAreaId,
    speed: sailSpeed, ema: typeof sailActualSpeedEma !== 'undefined' ? sailActualSpeedEma : null,
    blocked: typeof sailInputBlocked === 'function' ? sailInputBlocked() : null,
    transitioning: typeof sailTransitioning !== 'undefined' ? sailTransitioning : null,
    battlePending: typeof seaBattlePending !== 'undefined' ? seaBattlePending : null,
    battleActive: typeof seaBattleActive !== 'undefined' ? seaBattleActive : null,
    dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : null,
    confirm: typeof confirmDialogOpen !== 'undefined' ? confirmDialogOpen : null,
    chart: typeof sailChartOpen !== 'undefined' ? sailChartOpen : null,
    islandMenu: typeof isIslandMenuOpen === 'function' ? isIslandMenuOpen() : null,
    loading: typeof window.isTransitionLoadingVisible === 'function' ? window.isTransitionLoadingVisible() : null,
    fish: typeof seaFishState !== 'undefined' ? seaFishState : null,
    salvage: typeof sailSalvageOpen !== 'undefined' ? sailSalvageOpen : null,
    sailTime: typeof sailTime !== 'undefined' ? sailTime : null,
    keysW: typeof keys !== 'undefined' ? !!keys['w'] : null,
    pinch: typeof sailPinchActive !== 'undefined' ? sailPinchActive : null,
    inputVec: [typeof sailInputVecX !== 'undefined' ? sailInputVecX : null, typeof sailInputVecZ !== 'undefined' ? sailInputVecZ : null],
    turtle: typeof window.getSailGiantStates === 'function'
      ? (window.getSailGiantStates().find(g => g.kind === 'turtle') || null) : null,
    hasFocus: document.hasFocus(),
    activeEl: document.activeElement ? (document.activeElement.id || document.activeElement.tagName) : null,
  };
}).catch(e => ({ err: String(e) }));
// 前進を押し続けながら船の状態を監視し、条件を満たすか時間切れまで待つ
// (swiftshader では実時間よりゲーム時間が遅いため固定待ちにしない)
async function holdForwardUntil(page, predicate, timeoutMs = 90000) {
  await page.keyboard.down('w');
  const t0 = Date.now();
  let last = null;
  try {
    for (;;) {
      last = await diagState(page);
      if (last && !last.err && predicate(last)) return last;
      if (Date.now() - t0 > timeoutMs) return last;
      // 航行中に会話が割り込んだら片付けてから押し直す (実機では読み進める操作に相当)
      if (last && last.dlg) {
        await page.keyboard.up('w');
        await drainDialogue(page, 20000).catch(() => {});
        await dismissInterrupts(page);
        await page.keyboard.down('w');
      }
      await sleep(500);
    }
  } finally {
    // 呼び出し側で離す場合があるため、ここでは離さない
  }
}
// 前進を押し続けながら、海亀の現在位置へ向きを合わせ続ける (亀が動いてすれ違わないように)
async function holdForwardToTurtle(page, timeoutMs = 90000) {
  await page.keyboard.down('w');
  const t0 = Date.now();
  let last = null;
  try {
    for (;;) {
      last = await diagState(page);
      if (last && !last.err && last.turtle
        && Math.hypot(last.x - last.turtle.x, last.z - last.turtle.z) <= 11
        && last.ema !== null && last.ema < 0.8) return last;
      if (Date.now() - t0 > timeoutMs) return last;
      if (last && last.dlg) {
        await page.keyboard.up('w');
        await drainDialogue(page, 20000).catch(() => {});
        await dismissInterrupts(page);
        await page.keyboard.down('w');
      } else if (last && last.turtle) {
        await safeEval(page, ([tx, tz]) => {
          const boat = islandPort.userData.boat;
          sailHeading = Math.atan2(tx - boat.position.x, tz - boat.position.z);
        }, [last.turtle.x, last.turtle.z]).catch(() => {});
      }
      await sleep(500);
    }
  } finally {
    // 呼び出し側で離す
  }
}
async function placeBoat(page, x, z, heading) {
  await safeEval(page, ([bx, bz, h]) => {
    const boat = islandPort.userData.boat;
    boat.position.set(bx, boat.position.y, bz);
    // 座標だけ移すと現在海域の境界へ引き戻されるため、配置先の海域へ切り替える
    sailCurrentAreaId = bx < 500 ? 1 : bx < 1500 ? 2 : bx < 2500 ? 3 : 4;
    if (typeof sailApplyAreaVisibility === 'function') sailApplyAreaVisibility();
    sailHeading = h;
    sailCamYaw = h;
    sailSpeed = 0; sailTurnVel = 0;
    sailInputVecX = 0; sailInputVecZ = 0;
    if (typeof sailSnapCameraToFrame === 'function') sailSnapCameraToFrame();
  }, [x, z, heading]);
  await sleep(1000);
}

// 港データ (SAIL_PORTS と同じ値)
const PORTS = {
  1: { x: -136, z: -99, areaId: 1 }, 4: { x: 1136, z: -85, areaId: 2 }, 5: { x: 973, z: -197, areaId: 2 },
};
const AREA_C = { 1: [0, 0], 2: [1000, 0] };
function dockOf(port) {
  const [cx, cz] = AREA_C[port.areaId];
  const dx = cx - port.x, dz = cz - port.z;
  const len = Math.hypot(dx, dz) || 1;
  const ux = dx / len, uz = dz / len;
  return { ux, uz, x: port.x + ux * 17.5, z: port.z + uz * 17.5 };
}

try {
  /* ===== 海図ラベル (PC・スマホ横持ち・未開封) ===== */
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage(); attachErrors(page);
    await boot(page);
    await dismissInterrupts(page);
    await seedFull(page);
    await drainDialogue(page);
    await hideUpdateHint(page);
    await departFromHome(page, seedFull);
    await dismissInterrupts(page);
    await drainDialogue(page);

    const labelOverlap = async () => safeEval(page, () => {
      const hook = window.getSailChartLabelPlacements;
      if (typeof hook !== 'function') return { hook: false };
      const boxes = hook();
      let overlaps = 0;
      const pairs = [];
      for (let i = 0; i < boxes.length; i++) {
        for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i], b = boxes[j];
          if (a.areaId !== b.areaId) continue;
          const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
          const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
          if (ox > 0.5 && oy > 0.5) { overlaps++; pairs.push(`${a.text}×${b.text}`); }
        }
      }
      return { hook: true, count: boxes.length, overlaps, pairs: pairs.slice(0, 6) };
    });

    await safeEval(page, () => window.openSeaChart());
    await sleep(2500);
    await shot(page, 'chart-pc.png');
    const pc = await labelOverlap();
    record('chart-labels-pc', pc.hook ? pc.overlaps === 0 : true,
      pc.hook ? `ラベル${pc.count}件 重なり${pc.overlaps}件 ${pc.pairs.join(' / ')}` : '配置フックなし (画像で確認)');

    await page.setViewportSize({ width: 844, height: 390 });
    await sleep(800);
    await safeEval(page, () => { window.closeSeaChart && window.closeSeaChart(); });
    await sleep(400);
    await safeEval(page, () => window.openSeaChart());
    await sleep(2000);
    await shot(page, 'chart-landscape844.png');
    const l844 = await labelOverlap();
    record('chart-labels-844x390', l844.hook ? l844.overlaps === 0 : true,
      l844.hook ? `ラベル${l844.count}件 重なり${l844.overlaps}件 ${l844.pairs.join(' / ')}` : '配置フックなし (画像で確認)');

    await page.setViewportSize({ width: 640, height: 360 });
    await sleep(800);
    await safeEval(page, () => { window.closeSeaChart && window.closeSeaChart(); });
    await sleep(400);
    await safeEval(page, () => window.openSeaChart());
    await sleep(2000);
    await shot(page, 'chart-landscape640.png');
    const l640 = await labelOverlap();
    record('chart-labels-640x360', l640.hook ? l640.overlaps === 0 : true,
      l640.hook ? `ラベル${l640.count}件 重なり${l640.overlaps}件 ${l640.pairs.join(' / ')}` : '配置フックなし (画像で確認)');

    // 未開封 (海域3・4が霧) でも重ならないこと
    await page.setViewportSize({ width: 1280, height: 720 });
    await safeEval(page, (ports) => {
      window.restoreSailingSaveState({ visitedPorts: ports, announcedAreas: [1, 2], revealedAreas: [1, 2], shipDock: 0, departedOnce: true });
    }, ALL_PORTS);
    await sleep(400);
    await safeEval(page, () => { window.closeSeaChart && window.closeSeaChart(); });
    await sleep(400);
    await safeEval(page, () => window.openSeaChart());
    await sleep(2000);
    await shot(page, 'chart-unrevealed.png');
    const un = await labelOverlap();
    record('chart-labels-unrevealed', un.hook ? un.overlaps === 0 : true,
      un.hook ? `ラベル${un.count}件 重なり${un.overlaps}件 ${un.pairs.join(' / ')}` : '配置フックなし (画像で確認)');
    await safeEval(page, () => { window.closeSeaChart && window.closeSeaChart(); });

    /* ===== 上陸ダイアログ: 前進を押し続けて接岸 ===== */
    await safeEval(page, (ports) => {
      window.restoreSailingSaveState({ visitedPorts: ports, announcedAreas: [1, 2, 3, 4], revealedAreas: [1, 2, 3, 4], shipDock: 0, departedOnce: true });
    }, ALL_PORTS);
    await drainDialogue(page);
    await shot(page, 'before-landing.png');
    const preDiag = await safeEval(page, () => ({
      boat: window.getSailBoatState ? window.getSailBoatState() : null,
      titleTap: (() => { const el = document.getElementById('title-tap-start'); return el ? { display: el.style.display, rects: el.getClientRects().length } : null; })(),
      titleScreen: (() => { const el = document.getElementById('title-screen'); return el ? { display: el.style.display, rects: el.getClientRects().length } : null; })(),
      islandOverlay: (() => { const el = document.getElementById('island-overlay'); return el ? el.style.display : null; })(),
      sailingHud: (() => { const el = document.getElementById('sailing-hud'); return el ? { display: el.style.display, rects: el.getClientRects().length } : null; })(),
    })).catch(e => ({ err: String(e) }));
    console.log(`  上陸確認前の状態: ${JSON.stringify(preDiag)}`);
    const p1 = PORTS[1];
    const d1 = dockOf(p1);
    const headingToPort = Math.atan2(-d1.ux, -d1.uz);
    // 桟橋の沖30mから前進を押し続ける: 押し続け中は案内ボタンだけ出て、離すと確認が出る
    await placeBoat(page, d1.x + d1.ux * 30, d1.z + d1.uz * 30, headingToPort);
    await waitSailingInputReady(page);
    // 岸に着く (岸からの距離がほぼ0で実速度が落ちる) まで押し続ける
    const shoreDistOf = (st) => Math.hypot(st.x - p1.x, st.z - p1.z) - 15;
    const held = await holdForwardUntil(page, st => shoreDistOf(st) <= 2.5 && st.ema !== null && st.ema < 0.8, 120000);
    const pDiag = await promptDiag(page);
    const holdBtn = await actionButtonState(page);
    const holdDlg = await confirmState(page);
    await shot(page, 'landing-hold-forward.png');
    record('landing-button-while-holding', holdBtn.shown && !!holdBtn.text && holdBtn.text.includes('上陸する') && !holdDlg.shown,
      `前進押し続け中: 案内ボタン=${holdBtn.shown} (${holdBtn.text}) 確認=${holdDlg.shown} speed=${holdDlg.speed?.toFixed(2)} diag=${JSON.stringify(held)} prompt=${JSON.stringify(pDiag)} errors=${JSON.stringify(pageErrors.slice(0, 5))}`);
    await page.keyboard.up('w');
    const hold = await waitConfirm(page, 15000);
    record('landing-release-opens', hold.shown && !!hold.msg && hold.msg.includes('上陸しますか'),
      `入力を離した後: 確認=${hold.shown} 待機${(hold.waitedMs / 1000).toFixed(1)}秒 msg=${hold.msg}`);
    // 「やめる」のあとは自動で再表示しないが、案内ボタンは残り、押せば開く
    if (hold.shown) {
      await safeEval(page, () => document.getElementById('btn-generic-confirm-no')?.click());
      await sleep(3000);
      const again = await confirmState(page);
      const againBtn = await actionButtonState(page);
      record('landing-declined-stays', !again.shown && againBtn.shown,
        `やめる後3秒: 確認=${again.shown} 案内ボタン=${againBtn.shown}`);
      await dismissInterrupts(page);
    await page.keyboard.down('w');
      await sleep(1200);
      await safeEval(page, () => document.getElementById('btn-sail-action')?.click());
      const viaBtn = await waitConfirm(page, 10000);
      record('landing-button-opens-while-holding', viaBtn.shown && !!viaBtn.msg && viaBtn.msg.includes('上陸しますか'),
        `押し続け中にボタン: 確認=${viaBtn.shown} msg=${viaBtn.msg}`);
      await page.keyboard.up('w');
      if (viaBtn.shown) await safeEval(page, () => document.getElementById('btn-generic-confirm-no')?.click());
      await sleep(600);
    }
    // 圏外では画面のどこを押しても開かない
    await placeBoat(page, d1.x + d1.ux * 80, d1.z + d1.uz * 80, headingToPort);
    await sleep(1200);
    await page.mouse.click(640, 360);
    await dismissInterrupts(page);
    await page.keyboard.down('w');
    await sleep(2500);
    const outside = await confirmState(page);
    const outsideBtn = await actionButtonState(page);
    record('landing-outside-range', !outside.shown && !outsideBtn.shown,
      `圏外で押下: 確認=${outside.shown} 案内ボタン=${outsideBtn.shown}`);
    await page.keyboard.up('w');
    // 離れて戻ればまた出る
    await placeBoat(page, d1.x + d1.ux * 60, d1.z + d1.uz * 60, headingToPort);
    await sleep(1500);
    await placeBoat(page, d1.x, d1.z, headingToPort);
    const re = await waitConfirm(page, 40000);
    const reDiag = re.shown ? null : await diagState(page);
    record('landing-reapproach', re.shown && !!re.msg && re.msg.includes('上陸しますか'),
      `離れて再接近: 確認=${re.shown} msg=${re.msg} diag=${JSON.stringify(reDiag)}`);
    if (re.shown) await safeEval(page, () => document.getElementById('btn-generic-confirm-no')?.click());
    await sleep(600);

    // 反対側 (桟橋のない側) から前進を押し続けて接岸し、離すと確認が出る
    await placeBoat(page, p1.x - d1.ux * 45, p1.z - d1.uz * 45, Math.atan2(d1.ux, d1.uz));
    await waitSailingInputReady(page);
    await dismissInterrupts(page);
    const backHeld = await holdForwardUntil(page, st => shoreDistOf(st) <= 2.5 && st.ema !== null && st.ema < 0.8, 120000);
    const backBtn = await actionButtonState(page);
    await page.keyboard.up('w');
    const back = await waitConfirm(page, 30000);
    await shot(page, 'landing-backside.png');
    record('landing-backside-hold', backBtn.shown && back.shown && !!back.msg && back.msg.includes('上陸しますか'),
      `反対側から接岸: 押し続け中ボタン=${backBtn.shown} 離した後確認=${back.shown} msg=${back.msg} diag=${JSON.stringify(backHeld)}`);
    if (back.shown) await safeEval(page, () => document.getElementById('btn-generic-confirm-no')?.click());
    await sleep(600);

    /* ===== 看板: 接岸時と通常距離 ===== */
    await placeBoat(page, d1.x, d1.z, headingToPort);
    await sleep(1500);
    await shot(page, 'sign-at-pier.png');
    const signAtPier = await safeEval(page, () => {
      // 看板の中心が画面中央付近を塞いでいるか (投影で判定)
      const found = [];
      islandScene.traverse(o => { if (o.userData && o.userData.sailSignStageNo === 1) found.push(o); });
      if (!found.length) return { found: false };
      const v = new THREE.Vector3();
      found[0].getWorldPosition(v);
      v.project(islandCamera);
      return { found: true, ndcX: v.x, ndcY: v.y };
    });
    record('sign-not-center', signAtPier.found && Math.abs(signAtPier.ndcX) > 0.35,
      `接岸時の看板中心 NDC x=${signAtPier.ndcX?.toFixed(2)} y=${signAtPier.ndcY?.toFixed(2)} (中央=0)`);
    await closeConfirm(page);
    await placeBoat(page, d1.x + d1.ux * 45, d1.z + d1.uz * 45, headingToPort);
    await sleep(1500);
    await shot(page, 'sign-distance.png');
    // ステージ5 (結晶のある島) の看板も通常距離で
    const p5 = PORTS[5];
    const d5 = dockOf(p5);
    await placeBoat(page, d5.x + d5.ux * 45, d5.z + d5.uz * 45, Math.atan2(-d5.ux, -d5.uz));
    await sleep(1500);
    await shot(page, 'sign-stage5-distance.png');
    await placeBoat(page, d5.x, d5.z, Math.atan2(-d5.ux, -d5.uz));
    await sleep(1500);
    await closeConfirm(page);
    await shot(page, 'sign-stage5-pier.png');

    /* ===== 敵船の表示名 (海賊団風) ===== */
    const enemyLabels = await safeEval(page, () => (typeof window.getSailEnemyShipLabels === 'function' ? window.getSailEnemyShipLabels() : null));
    record('enemy-ship-names', !!enemyLabels && enemyLabels.length >= 12
      && enemyLabels.every(s => /(一家|海賊団)$/.test(s.name)),
      enemyLabels ? enemyLabels.map(s => `海域${s.areaId}:${s.name}`).join(' / ') : 'フックなし');
    if (enemyLabels && enemyLabels.length) {
      const target = enemyLabels.find(s => s.areaId === 3) || enemyLabels[0];
      const headingToShip = Math.atan2(target.x - (target.x + 30), target.z - target.z);
      await placeBoat(page, target.x + 30, target.z, headingToShip);
      await sleep(2500);
      await shot(page, 'enemy-ship-label.png');
      await closeConfirm(page);
    }

    /* ===== 甲羅の島 (海亀): めり込まない・上陸・歩行・再出航・報酬 ===== */
    // 接近中に敵船と戦闘に入ると案内ボタンが隠れるため、敵船は遠ざけて猶予を張る
    await safeEval(page, () => {
      if (typeof sailEnemyShips !== 'undefined') {
        sailEnemyShips.forEach(s => {
          s.immunityUntil = performance.now() + 600000;
          if (s.mode === 'chase') s.mode = 'return';
          if (s.def.areaId === 3) { s.x = 1700; s.z = 260; }
        });
      }
    }).catch(() => {});
    const turtle0 = await safeEval(page, () => {
      if (typeof window.getSailGiantStates !== 'function') return null;
      const gs = window.getSailGiantStates();
      return gs.find(g => g.kind === 'turtle') || null;
    });
    record('turtle-exists', !!turtle0, turtle0 ? `海亀 (${turtle0.x.toFixed(0)}, ${turtle0.z.toFixed(0)})` : '見つからない');
    if (turtle0) {
      const coinsBefore = await safeEval(page, () => window.coins);
      // 四方から接近して押し続けても甲羅の外で止まる (中心距離 >= 8.4+1.3-0.05)
      let minDist = Infinity;
      for (const ang of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
        const t = await safeEval(page, () => window.getSailGiantStates().find(g => g.kind === 'turtle'));
        const sx = t.x + Math.cos(ang) * 25, sz = t.z + Math.sin(ang) * 25;
        await placeBoat(page, sx, sz, Math.atan2(t.x - sx, t.z - sz));
        await closeConfirm(page);
        await dismissInterrupts(page);
        await holdForwardToTurtle(page, 90000);
        await page.keyboard.up('w');
        const st = await safeEval(page, () => {
          const boat = islandPort.userData.boat;
          const tt = window.getSailGiantStates().find(g => g.kind === 'turtle');
          return { dist: Math.hypot(boat.position.x - tt.x, boat.position.z - tt.z) };
        });
        minDist = Math.min(minDist, st.dist);
      }
      record('turtle-no-clip', minDist >= 9.6, `四方接近での最小中心距離=${minDist.toFixed(2)} (下限9.7)`);
      await shot(page, 'turtle-approach.png');
      // 上陸用に改めて近づく (亀が動いてすれ違った場合に備え、近くへ置いて押し付ける)
      {
        const t = await safeEval(page, () => window.getSailGiantStates().find(g => g.kind === 'turtle'));
        await placeBoat(page, t.x + 14, t.z, Math.atan2(t.x - (t.x + 14), t.z - t.z));
        await closeConfirm(page);
        await dismissInterrupts(page);
        await holdForwardToTurtle(page, 60000);
        await page.keyboard.up('w');
        await sleep(1200);
      }
      // 上陸: 案内ボタン → 確認 → 上陸
      const tBtn = await actionButtonState(page);
      const tDiag = await diagState(page);
      record('turtle-button', tBtn.shown && !!tBtn.text && tBtn.text.includes('甲羅の島'),
        `案内ボタン=${tBtn.shown} (${tBtn.text}) diag=${JSON.stringify(tDiag)}`);
      let tDlg = await waitConfirm(page, 6000);
      if (!tDlg.shown && tBtn.shown) {
        await safeEval(page, () => document.getElementById('btn-sail-action')?.click());
        tDlg = await waitConfirm(page, 10000);
      }
      record('turtle-dialog', tDlg.shown && !!tDlg.msg && tDlg.msg.includes('甲羅の島に 上陸しますか'),
        `確認=${tDlg.shown} msg=${tDlg.msg}`);
      if (tDlg.shown) {
        await safeEval(page, () => document.getElementById('btn-generic-confirm-yes')?.click());
        await sleep(2500);
        const walk1 = await safeEval(page, () => ({ ...window.getSailTurtleWalkState(), coins: window.coins }));
        const expectedReward = await safeEval(page, () => (typeof window.scaleCoinReward === 'function' ? window.scaleCoinReward(1500) : 1500));
        record('turtle-land-reward', walk1.active && walk1.coins === coinsBefore + expectedReward,
          `歩行中=${walk1.active} コイン ${coinsBefore}→${walk1.coins} (期待 +${expectedReward})`);
        await shot(page, 'turtle-on-island.png');
        // 歩行: 前進で位置が変わり、桟橋側へ戻ると「船にもどる」が出る
        await dismissInterrupts(page);
        await page.keyboard.down('w');
        let walk2 = walk1;
        for (let i = 0; i < 120; i++) {
          await sleep(500);
          walk2 = await safeEval(page, () => window.getSailTurtleWalkState());
          if (Math.hypot(walk2.lx - walk1.lx, walk2.lz - walk1.lz) > 0.5) break;
        }
        await page.keyboard.up('w');
        record('turtle-walk', Math.hypot(walk2.lx - walk1.lx, walk2.lz - walk1.lz) > 0.5,
          `歩行 (${walk1.lx.toFixed(1)},${walk1.lz.toFixed(1)})→(${walk2.lx.toFixed(1)},${walk2.lz.toFixed(1)})`);
        await page.keyboard.down('s');
        let pierBtn = await actionButtonState(page);
        for (let i = 0; i < 120; i++) {
          await sleep(500);
          pierBtn = await actionButtonState(page);
          if (pierBtn.shown && pierBtn.text && pierBtn.text.includes('船にもどる')) break;
        }
        await page.keyboard.up('s');
        record('turtle-pier-button', pierBtn.shown && !!pierBtn.text && pierBtn.text.includes('船にもどる'),
          `桟橋ボタン=${pierBtn.shown} (${pierBtn.text})`);
        if (pierBtn.shown) {
          await safeEval(page, () => document.getElementById('btn-sail-action')?.click());
          await sleep(1500);
          const walk3 = await safeEval(page, () => ({ ...window.getSailTurtleWalkState(), coins: window.coins }));
          record('turtle-reboard', !walk3.active, `船にもどった=${!walk3.active}`);
          await shot(page, 'turtle-reboard.png');
          // 再上陸しても報酬は二重に渡らない
          const tBtn2 = await actionButtonState(page);
          if (tBtn2.shown) {
            await safeEval(page, () => document.getElementById('btn-sail-action')?.click());
            const tDlg2 = await waitConfirm(page, 10000);
            if (tDlg2.shown) {
              await safeEval(page, () => document.getElementById('btn-generic-confirm-yes')?.click());
              await sleep(2000);
              const walk4 = await safeEval(page, () => ({ ...window.getSailTurtleWalkState(), coins: window.coins }));
              record('turtle-no-double-reward', walk4.active && walk4.coins === walk3.coins,
                `再上陸: 歩行中=${walk4.active} コイン ${walk3.coins}→${walk4.coins}`);
            } else {
              record('turtle-no-double-reward', false, '再上陸の確認が出ない');
            }
          } else {
            record('turtle-no-double-reward', false, '再上陸の案内ボタンが出ない');
          }
        }
      }
    }

    await ctx.close();
  }

  /* ===== 未発見港 + 出航直後の抑止 ===== */
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage(); attachErrors(page);
    await boot(page);
    await dismissInterrupts(page);
    const seedUndiscovered = async (p) => {
      await safeEval(p, () => {
        if (typeof islandTutorialWaypoints !== 'undefined') islandTutorialWaypoints = null;
        if (typeof islandTutorialAwaitingDialogue !== 'undefined') islandTutorialAwaitingDialogue = false;
        for (let n = 1; n <= 3; n++) openedChestIds.add('stage-cleared:' + n);
        // 解放は4まで (5を解放すると「4クリア済み」扱いになり未発見にならない)
        if (typeof STAGES !== 'undefined') STAGES.forEach(s => { if (s.no <= 4) s.unlocked = true; });
        storyFlags.seenTakeoIslandTutorial = true;
        storyFlags.metTakeo = true;
        storyFlags.drawnFirstAlly = true;
        if (typeof party !== 'undefined' && party.length === 0 && typeof deserializeMonster === 'function') {
          const t = ENEMY_TYPES.find(x => x && x.name);
          const m = deserializeMonster({ typeName: t.name, hp: 60, maxHp: 60, atk: 12, level: 5, exp: 0, rarity: 3, mp: 30, maxMp: 30, evolved: false, freshnessElapsedMs: 0, equips: { '頭': null, '服': null, '足': null } }, () => null);
          if (m) party.push(m);
        }
        // カニ軍団のしま (4) は未発見 (クリア済み1〜3の港は進行で発見済み扱いになるため4を使う)
        window.restoreSailingSaveState({ visitedPorts: [1], announcedAreas: [1], revealedAreas: [1], shipDock: 0, departedOnce: true });
        saveGame(false);
      });
    };
    await seedUndiscovered(page);
    await drainDialogue(page);
    await hideUpdateHint(page);
    await departFromHome(page, seedUndiscovered);
    await dismissInterrupts(page);
    await drainDialogue(page);
    const p1 = PORTS[4];
    const d1 = dockOf(p1);
    const headingToPort = Math.atan2(-d1.ux, -d1.uz);
    await placeBoat(page, d1.x + d1.ux * 30, d1.z + d1.uz * 30, headingToPort);
    await safeEval(page, () => {
      if (typeof sailEnemyShips !== 'undefined') sailEnemyShips.forEach(s => { s.immunityUntil = performance.now() + 600000; });
    }).catch(() => {});
    await waitSailingInputReady(page);
    const undisHeld = await holdForwardUntil(page, st => Math.hypot(st.x - p1.x, st.z - p1.z) - 15 <= 2.5 && st.ema !== null && st.ema < 0.8, 120000);
    const undisBtn = await actionButtonState(page);
    await page.keyboard.up('w');
    const undis = await waitConfirm(page, 30000);
    await shot(page, 'landing-undiscovered.png');
    record('landing-undiscovered-hold', undisBtn.shown && undis.shown && !!undis.msg && undis.msg.includes('島を見つけた'),
      `未発見港へ接岸: 押し続け中ボタン=${undisBtn.shown} 離した後確認=${undis.shown} msg=${undis.msg} diag=${JSON.stringify(undisHeld)}`);
    if (undis.shown) {
      await safeEval(page, () => document.getElementById('btn-generic-confirm-yes')?.click());
      const landed = await waitBoat(page, (b) => !b.active, 60000).catch(() => null);
      record('landing-undiscovered-land', !!landed, `上陸できた=${!!landed}`);
    }
    await ctx.close();
  }
} catch (e) {
  record('fatal', false, String(e && e.stack || e).slice(0, 500));
} finally {
  await writeFile(path.join(OUT, 'report.json'), JSON.stringify(results, null, 2));
  const ng = results.filter(r => !r.ok).length;
  console.log(`\n結果: ${results.length - ng} OK / ${ng} NG (出力: ${OUT})`);
  await browser.close().catch(() => {});
  server.close();
  process.exit(ng ? 1 : 0);
}
