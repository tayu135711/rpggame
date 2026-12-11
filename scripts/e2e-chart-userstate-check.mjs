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
try {
  const seedUser = async (page) => {
    const seeded = await safeEval(page, () => {
      if (typeof islandTutorialWaypoints !== 'undefined') islandTutorialWaypoints = null;
      if (typeof islandTutorialAwaitingDialogue !== 'undefined') islandTutorialAwaitingDialogue = false;
      for (let n = 1; n <= 10; n++) openedChestIds.add('stage-cleared:' + n);
      if (typeof STAGES !== 'undefined') STAGES.forEach(s => { s.unlocked = s.stageNo <= 11; });
      storyFlags.seenTakeoIslandTutorial = true;
      storyFlags.metTakeo = true;
      storyFlags.drawnFirstAlly = true;
      ['t1a', 't1b', 't2a', 't2b', 't3a'].forEach(id => { storyFlags['treasure_map_' + id] = true; });
      if (typeof party !== 'undefined' && party.length === 0 && typeof deserializeMonster === 'function') {
        const t = ENEMY_TYPES.find(x => x && x.name);
        const m = deserializeMonster({ typeName: t.name, hp: 60, maxHp: 60, atk: 12, level: 5, exp: 0, rarity: 3, mp: 30, maxMp: 30, evolved: false, freshnessElapsedMs: 0, equips: { '頭': null, '服': null, '足': null } }, () => null);
        if (m) party.push(m);
      }
      window.restoreSailingSaveState({ visitedPorts: [1, 2, 3, 4, 5, 6, 7, 8, 9], announcedAreas: [1, 2, 3], revealedAreas: [1, 2, 3], shipDock: 0, departedOnce: true });
      saveGame(false);
      return { dock: window.getSailShipDockStageNo() };
    });
    console.log(`  仕込み後の状態: ${JSON.stringify(seeded)}`);
  };
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage(); attachErrors(page);
  await boot(page);
  await dismissInterrupts(page);
  await seedUser(page);
  await drainDialogue(page);
  await hideUpdateHint(page);
  await departFromHome(page, seedUser);
  await dismissInterrupts(page);
  await drainDialogue(page);
  // 船を海域3（焼肉のしま付近）へ置く
  await safeEval(page, () => {
    sailCurrentAreaId = 3;
    const b = sailBoat(); if (b) b.position.set(1985, 0, 40);
    sailApplyAreaVisibility();
  });
  await sleep(1500);

  const analyze = async () => safeEval(page, () => {
    const boxes = window.getSailChartLabelPlacements();
    const markers = window.getSailChartMarkers();
    const cvs = document.getElementById('sea-chart-canvas') || document.querySelector('canvas');
    const ctx2 = cvs ? cvs.getContext('2d') : null;
    let overlaps = 0; const pairs = [];
    let iconHits = 0; const iconPairs = [];
    let glyphExcess = 0; const glyphPairs = [];
    for (let i = 0; i < boxes.length; i++) {
      const a = boxes[i];
      for (let j = i + 1; j < boxes.length; j++) {
        const b = boxes[j];
        if (a.areaId !== b.areaId) continue;
        const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        if (ox > 0.5 && oy > 0.5) { overlaps++; pairs.push(`${a.text}×${b.text}`); }
      }
      for (const m of markers) {
        if (m.areaId !== a.areaId) continue;
        if (Math.abs(m.x - a.markerX) < 0.01 && Math.abs(m.y - a.markerY) < 0.01) continue;
        const ox = Math.min(a.x + a.w, m.x + m.r) - Math.max(a.x, m.x - m.r);
        const oy = Math.min(a.y + a.h, m.y + m.r) - Math.max(a.y, m.y - m.r);
        if (ox > 1 && oy > 1) { iconHits++; iconPairs.push(`${a.text}×icon:${m.kind}`); }
      }
      if (ctx2) {
        ctx2.font = `bold ${a.fontPx}px "M PLUS Rounded 1c", sans-serif`;
        const lines = a.lines && a.lines.length ? a.lines : [a.text];
        for (const ln of lines) {
          const w = ctx2.measureText(ln).width + 3;
          if (w > a.w + 0.5) { glyphExcess++; glyphPairs.push(`${ln}: 実測${w.toFixed(1)} > 枠${a.w}`); }
        }
      }
    }
    return { count: boxes.length, overlaps, pairs: pairs.slice(0, 8), iconHits, iconPairs: iconPairs.slice(0, 8), glyphExcess, glyphPairs: glyphPairs.slice(0, 8) };
  });

  for (const [name, w, h] of [['pc', 1280, 720], ['844x390', 844, 390], ['640x360', 640, 360]]) {
    await page.setViewportSize({ width: w, height: h });
    await sleep(600);
    await safeEval(page, () => { window.closeSeaChart && window.closeSeaChart(); });
    await sleep(300);
    await safeEval(page, () => window.openSeaChart());
    await sleep(2500);
    await shot(page, `userstate-${name}.png`);
    const r = await analyze();
    record(`userstate-${name}`, r.overlaps === 0 && r.iconHits === 0,
      `ラベル${r.count}件 重なり${r.overlaps}件 ${r.pairs.join(' / ')} アイコン重なり${r.iconHits}件 ${r.iconPairs.join(' / ')} 文字幅超過${r.glyphExcess}件 ${r.glyphPairs.join(' / ')}`);
  }
  await ctx.close();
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
