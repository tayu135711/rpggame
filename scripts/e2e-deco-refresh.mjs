#!/usr/bin/env node
/* =========================================================
   島をデコる UI刷新の通し確認 (2026/12/06 追加)

   実ブラウザで「家具をえらぶ→置く場所をプレビュー→確定→
   置いた家具を回す・動かす・しまう→元に戻す→おわる→
   再読込しても配置が残る」を確認する。
   DECO_E2E_MODE=before を付けると、刷新前の操作経路を記録する。
   使い方:
     npm run build
     node scripts/e2e-deco-refresh.mjs
   出力: e2e-report/deco-refresh/
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const MODE = process.env.DECO_E2E_MODE === 'before' ? 'before' : 'after';
const OUT = path.join(ROOT, 'e2e-report', 'deco-refresh', MODE);

let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch { console.error('playwright-core が見つかりません。'); process.exit(2); }
if (!existsSync(path.join(DIST, 'index.html'))) { console.error('dist/ がありません。先に npm run build を実行してください。'); process.exit(2); }

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.webp': 'image/webp' };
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
  results.push({ id, ok: !!ok, detail: String(detail) });
  console.log(`${ok ? '  [OK]  ' : '  [NG]  '} ${id}: ${detail}`);
}

const fullChrome = `${process.env.HOME}/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`;
async function launchBrowser() {
  return chromium.launch({
    headless: !process.env.E2E_HEADED,
    executablePath: process.env.E2E_CHROMIUM_PATH || (existsSync(fullChrome) ? fullChrome : undefined),
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'],
  });
}
let browser = await launchBrowser();
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });

let currentPage = null;
async function makePage(viewport) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: viewport.width >= 1000 ? 0.5 : 1, isMobile: viewport.width < 1000, hasTouch: viewport.width < 1000, serviceWorkers: 'block' });
  const page = await context.newPage();
  currentPage = page;
  page.on('pageerror', e => console.log('  [pageerror]', String(e).slice(0, 220)));
  return { context, page };
}

async function waitIslandControllable(page, timeoutMs = 900000) {
  const t0 = Date.now();
  let lastLog = 0;
  for (;;) {
    if (Date.now() - t0 > timeoutMs) throw new Error('島で動けるようにならない');
    const s = await page.evaluate(() => ({
      cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
      overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
      dlgText: document.getElementById('dialogue-text')?.textContent?.slice(0, 60) || '',
    }));
    if (Date.now() - lastLog > 30000) {
      lastLog = Date.now();
      console.log(`  [boot] wait island ${Math.round((Date.now() - t0) / 1000)}s cut=${s.cut} dlg=${s.dlg} island=${s.island} overlay=${s.overlay} text=${s.dlgText}`);
    }
    if (s.dlg) {
      await page.evaluate(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
      await sleep(120);
      continue;
    }
    if (!s.cut && s.island && s.overlay) break;
    await sleep(400);
  }
  await sleep(900);
}

async function closeLoginBonusIfOpen(page) {
  // ログインボーナスの次に「今日のお知らせ」が出るため、どちらも閉じるまで繰り返す。
  for (let i = 0; i < 12; i++) {
    const target = await page.evaluate(() => {
      const visible = (id) => {
        const m = document.getElementById(id);
        return !!m && (m.classList.contains('show') || getComputedStyle(m).display !== 'none');
      };
      if (visible('login-bonus-modal')) return 'btn-login-bonus-close';
      if (visible('daily-notice-modal')) return 'btn-daily-notice-ok';
      return null;
    }).catch(() => null);
    if (!target) break;
    await page.evaluate((id) => document.getElementById(id)?.click(), target);
    await sleep(600);
  }
}

async function bootSeededIsland(page) {
  console.log('  [boot] goto title');
  await page.goto(BASE + 'index.html', { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForSelector('#btn-title-new', { state: 'visible', timeout: 600000 });
  console.log('  [boot] title ready; new game');
  await page.evaluate(() => document.getElementById('btn-title-new').click());
  for (let i = 0; i < 720; i++) {
    const st = await page.evaluate(() => {
      const start = document.getElementById('btn-appearance-start');
      const rect = start?.getBoundingClientRect();
      return {
        confirm: window.confirmDialogOpen === true,
        appearance: document.getElementById('appearance-modal')?.classList.contains('show'),
        startReady: !!start && !!rect && rect.width > 0 && rect.height > 0 && getComputedStyle(start).display !== 'none',
      };
    });
    if (st.startReady) break;
    if (st.confirm) await page.evaluate(() => document.getElementById('btn-generic-confirm-yes')?.click());
    await sleep(500);
  }
  await page.waitForSelector('#btn-appearance-start', { state: 'attached', timeout: 180000 });
  console.log('  [boot] appearance ready; start');
  await page.evaluate(() => document.getElementById('btn-appearance-start').click());
  await waitIslandControllable(page);
  console.log('  [boot] island ready; seed save');
  await page.evaluate(() => {
    openedChestIds.add('stage-cleared:1');
    if (typeof STAGES !== 'undefined') STAGES.forEach(s => { if (s.no === 2) s.unlocked = true; });
    storyFlags.seenTakeoIslandTutorial = true;
    storyFlags.metTakeo = true;
    storyFlags.drawnFirstAlly = true;
    delete storyFlags.seenDecorationRefreshGuide;
    decorationInventory.bench = 2;
    decorationInventory.lantern = 1;
    decorationInventory.flowerbed = 1;
    freeDecorations.length = 0;
    freeDecorations.push({ id: 'free-900', itemKey: 'bench', x: -2.5, z: -3.5, rotation: 0.4 });
    if (typeof refreshIslandBoundary === 'function') refreshIslandBoundary();
    if (typeof rebuildIslandDecorationsFromState === 'function') rebuildIslandDecorationsFromState();
    saveGame(false);
  });
  await sleep(700);
  await closeLoginBonusIfOpen(page);
  console.log('  [boot] seeded island ready');
}

async function project(page, x, z) {
  return page.evaluate(({ x, z }) => {
    const canvas = document.getElementById('island-canvas');
    const rect = canvas.getBoundingClientRect();
    const v = new THREE.Vector3(x, 0, z).project(islandCamera);
    return {
      x: rect.left + (v.x + 1) / 2 * rect.width,
      y: rect.top + (1 - v.y) / 2 * rect.height,
      rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
    };
  }, { x, z });
}

async function tapWorld(page, x, z) {
  await closeLoginBonusIfOpen(page);
  const p = await project(page, x, z);
  const hit = await page.evaluate(({ px, py }) => {
    const el = document.elementFromPoint(px, py);
    return el ? `${el.tagName}#${el.id}.${String(el.className).slice(0, 40)}` : 'none';
  }, { px: p.x, py: p.y }).catch(() => '?');
  console.log(`  [tap] world(${x},${z}) -> screen(${Math.round(p.x)},${Math.round(p.y)}) hit=${hit}`);
  await page.mouse.click(p.x, p.y);
  await sleep(500);
  return p;
}

async function state(page) {
  return page.evaluate(() => {
    const visible = (id) => {
      const el = document.getElementById(id);
      return !!el && getComputedStyle(el).display !== 'none' && el.getClientRects().length > 0;
    };
    const rect = (id) => {
      const el = document.getElementById(id);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
    };
    const raw = localStorage.getItem('capture_rpg_save_v1');
    const saved = raw ? JSON.parse(raw) : null;
    return {
      mode: typeof decorationModeActive !== 'undefined' ? decorationModeActive : null,
      pickerOpen: typeof decorationPickerOpen !== 'undefined' ? decorationPickerOpen : null,
      previewActive: typeof decorationPreviewActive !== 'undefined' ? decorationPreviewActive : null,
      placementActive: typeof decorationPlacementActive !== 'undefined' ? decorationPlacementActive : null,
      placementValid: typeof decorationPlacementValid !== 'undefined' ? decorationPlacementValid : null,
      placementMode: typeof decorationPlacementMode !== 'undefined' ? decorationPlacementMode : null,
      placementPoint: typeof decorationPlacementPoint !== 'undefined' ? decorationPlacementPoint : null,
      selectedFreeId: typeof decorationSelectedFreeId !== 'undefined' ? decorationSelectedFreeId : null,
      selectedSlotId: typeof decorationSelectedSlotId !== 'undefined' ? decorationSelectedSlotId : null,
      undoCount: typeof decorationUndoStack !== 'undefined' ? decorationUndoStack.length : null,
      inventory: { ...decorationInventory },
      placed: { ...placedDecorations },
      rotations: { ...placedDecorationRotations },
      free: freeDecorations.map(r => ({ ...r })),
      savedFree: saved?.freeDecorations || null,
      toolbarText: document.getElementById('decoration-editor-toolbar')?.innerText?.replace(/\s+/g, ' ').trim() || '',
      statusText: document.getElementById('decoration-editor-status')?.textContent || document.getElementById('decoration-editor-selection')?.textContent || '',
      placementText: document.getElementById('decoration-rotate-panel')?.innerText?.replace(/\s+/g, ' ').trim() || '',
      guideVisible: visible('decoration-guide'),
      pickerVisible: visible('decoration-picker-panel'),
      placementVisible: visible('decoration-rotate-panel'),
      toolbarRect: rect('decoration-editor-toolbar'),
      pickerRect: rect('decoration-picker-panel'),
      placementRect: rect('decoration-rotate-panel'),
      buttons: [...document.querySelectorAll('#decoration-editor-toolbar button, #decoration-picker-panel button, #decoration-rotate-panel button')]
        .filter(el => getComputedStyle(el).display !== 'none' && el.getClientRects().length)
        .map(el => ({ id: el.id || '', text: el.textContent.trim().replace(/\s+/g, ' '), h: Math.round(el.getBoundingClientRect().height), disabled: !!el.disabled })),
    };
  });
}

async function enterDeco(page) {
  await closeLoginBonusIfOpen(page);
  await page.evaluate(() => {
    const panel = document.getElementById('island-menu-dropdown-panel');
    const toggle = document.getElementById('btn-island-menu-toggle');
    if (panel && !panel.classList.contains('open') && toggle) toggle.click();
  });
  await sleep(500);
  await page.evaluate(() => document.getElementById('btn-decoration-mode')?.click());
  await sleep(3500);
}

async function shot(page, name) {
  const file = path.join(OUT, name + '.png');
  await page.evaluate(() => Promise.race([
    new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))),
    new Promise(r => setTimeout(r, 15000)),
  ])).catch(() => {});
  await sleep(600);
  try {
    await page.screenshot({ path: file, timeout: 180000 });
  } catch (e) {
    console.log(`  [shot-retry] ${name}: ${String(e).split('\n')[0]}`);
    await sleep(3000);
    await page.screenshot({ path: file, timeout: 180000 });
  }
  console.log(`  [shot] ${name}.png`);
}

async function runBefore(page, label) {
  await enterDeco(page);
  let s = await state(page);
  record(`${label}-enter`, s.mode, `mode=${s.mode} toolbar=${s.toolbarText}`);
  await shot(page, `${label}-01-editor`);
  await tapWorld(page, 2.5, 2.5);
  s = await state(page);
  record(`${label}-picker-by-place`, s.pickerOpen, `picker=${s.pickerOpen} rect=${JSON.stringify(s.pickerRect)} buttons=${s.buttons.length}`);
  await shot(page, `${label}-02-picker`);
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('#decoration-picker-list button')].find(b => b.textContent.includes('ベンチ') && b.textContent.includes('のこり'));
    btn?.click();
  });
  await sleep(700);
  s = await state(page);
  record(`${label}-preview`, s.previewActive, `preview=${s.previewActive} panel=${s.placementText}`);
  await shot(page, `${label}-03-preview`);
  await page.evaluate(() => document.getElementById('btn-decoration-rotate-confirm')?.click());
  await sleep(700);
  s = await state(page);
  record(`${label}-place`, s.free.length === 2, `free=${JSON.stringify(s.free)} bench=${s.inventory.bench}`);
  await tapWorld(page, 2.5, 2.5);
  s = await state(page);
  record(`${label}-select-placed`, !!s.selectedFreeId, `selected=${s.selectedFreeId} toolbar=${s.toolbarText} hasRotate=${s.buttons.some(b => b.text.includes('まわ'))} hasUndo=${s.buttons.some(b => b.text.includes('元に戻'))}`);
  await shot(page, `${label}-04-selected`);
  await page.evaluate(() => document.getElementById('btn-decoration-editor-move')?.click());
  await sleep(300);
  await tapWorld(page, 3.4, 1.2);
  s = await state(page);
  const moved = s.free.find(r => r.id !== 'free-900');
  record(`${label}-move`, !!moved && Math.abs(moved.x - 3.4) < 0.25, `moved=${JSON.stringify(moved)}`);
  await page.evaluate(() => document.getElementById('btn-decoration-editor-close')?.click());
  await sleep(700);
  s = await state(page);
  record(`${label}-exit`, !s.mode, `mode=${s.mode}`);
  return s;
}

async function runAfter(page, label, full) {
  await enterDeco(page);
  let s = await state(page);
  record(`${label}-enter-guide`, s.mode && s.guideVisible, `mode=${s.mode} guide=${s.guideVisible} status=${s.statusText}`);
  await shot(page, `${label}-01-guide`);
  await page.evaluate(() => document.getElementById('btn-decoration-guide-ok')?.click());
  await sleep(300);
  await page.evaluate(() => document.getElementById('btn-decoration-editor-pick')?.click());
  await sleep(600);
  s = await state(page);
  const ownedCards = s.buttons.filter(b => b.text.includes('ベンチ') || b.text.includes('とうろう') || b.text.includes('花だん'));
  record(`${label}-picker`, s.pickerVisible && ownedCards.length >= 3, `picker=${s.pickerVisible} ownedCards=${ownedCards.length} rect=${JSON.stringify(s.pickerRect)}`);
  await shot(page, `${label}-02-picker`);
  await page.evaluate(() => document.querySelector('[data-decoration-item="bench"]')?.click());
  await sleep(700);
  s = await state(page);
  record(`${label}-placement-start`, s.placementActive && s.placementVisible, `active=${s.placementActive} mode=${s.placementMode} point=${JSON.stringify(s.placementPoint)}`);
  await tapWorld(page, 0, 0);
  s = await state(page);
  const confirmDisabled = s.buttons.find(b => b.id === 'btn-decoration-rotate-confirm')?.disabled;
  record(`${label}-invalid-preview`, s.placementValid === false && confirmDisabled, `valid=${s.placementValid} confirmDisabled=${confirmDisabled} text=${s.placementText}`);
  await shot(page, `${label}-03-invalid`);
  await tapWorld(page, 3.0, -1.5);
  s = await state(page);
  record(`${label}-valid-preview`, s.placementValid === true, `valid=${s.placementValid} point=${JSON.stringify(s.placementPoint)} text=${s.placementText}`);
  await shot(page, `${label}-04-valid`);
  const rotBefore = await page.evaluate(() => decorationPlacementRotation);
  await page.evaluate(() => document.getElementById('btn-decoration-rotate-right')?.click());
  await sleep(250);
  const rotAfter = await page.evaluate(() => decorationPlacementRotation);
  record(`${label}-rotate-preview`, Math.abs(rotAfter - rotBefore) > 0.1, `rotation ${rotBefore} -> ${rotAfter}`);
  const benchBeforePlace = s.inventory.bench;
  await page.evaluate(() => document.getElementById('btn-decoration-rotate-confirm')?.click());
  await sleep(800);
  s = await state(page);
  const placed = s.free.find(r => r.id !== 'free-900');
  record(`${label}-place-save`, !!placed && s.inventory.bench === benchBeforePlace - 1 && Array.isArray(s.savedFree) && s.savedFree.length === 2,
    `placed=${JSON.stringify(placed)} bench=${benchBeforePlace}->${s.inventory.bench} savedFree=${s.savedFree?.length}`);
  await shot(page, `${label}-05-placed`);
  if (!placed) return s;
  if (!full) {
    await page.evaluate(() => document.getElementById('btn-decoration-editor-close')?.click());
    await sleep(600);
    return s;
  }

  await tapWorld(page, placed.x, placed.z);
  s = await state(page);
  record(`${label}-select-actions`, s.selectedFreeId === placed.id && s.buttons.some(b => b.id === 'btn-decoration-editor-rotate'),
    `selected=${s.selectedFreeId} buttons=${s.buttons.map(b => b.text).join('/')}`);
  await shot(page, `${label}-06-selected`);
  const placedRotBefore = placed.rotation;
  await page.evaluate(() => document.getElementById('btn-decoration-editor-rotate')?.click());
  await sleep(400);
  await page.evaluate(() => document.getElementById('btn-decoration-rotate-left')?.click());
  await sleep(250);
  await page.evaluate(() => document.getElementById('btn-decoration-rotate-confirm')?.click());
  await sleep(700);
  s = await state(page);
  const rotated = s.free.find(r => r.id === placed.id);
  record(`${label}-rotate-placed`, !!rotated && Math.abs(rotated.rotation - placedRotBefore) > 0.1, `rotation ${placedRotBefore} -> ${rotated?.rotation}`);

  await tapWorld(page, rotated.x, rotated.z);
  await page.evaluate(() => document.getElementById('btn-decoration-editor-move')?.click());
  await sleep(400);
  await tapWorld(page, -3.2, -1.8);
  s = await state(page);
  record(`${label}-move-preview`, s.placementActive && s.placementValid, `active=${s.placementActive} valid=${s.placementValid} point=${JSON.stringify(s.placementPoint)}`);
  await shot(page, `${label}-07-move-preview`);
  await page.evaluate(() => document.getElementById('btn-decoration-rotate-confirm')?.click());
  await sleep(700);
  s = await state(page);
  const moved = s.free.find(r => r.id === placed.id);
  record(`${label}-move`, !!moved && Math.abs(moved.x - (-3.2)) < 0.3, `moved=${JSON.stringify(moved)} undo=${s.undoCount}`);

  await page.evaluate(() => document.getElementById('btn-decoration-editor-undo')?.click());
  await sleep(700);
  s = await state(page);
  const undone = s.free.find(r => r.id === placed.id);
  record(`${label}-undo-move`, !!undone && Math.abs(undone.x - rotated.x) < 0.3, `undone=${JSON.stringify(undone)}`);

  await tapWorld(page, undone.x, undone.z);
  await page.evaluate(() => document.getElementById('btn-decoration-editor-remove')?.click());
  await sleep(400);
  await page.evaluate(() => document.getElementById('btn-generic-confirm-yes')?.click());
  await sleep(700);
  s = await state(page);
  record(`${label}-remove`, !s.free.some(r => r.id === placed.id) && s.inventory.bench === benchBeforePlace, `free=${s.free.length} bench=${s.inventory.bench}`);
  await page.evaluate(() => document.getElementById('btn-decoration-editor-undo')?.click());
  await sleep(700);
  s = await state(page);
  record(`${label}-undo-remove`, s.free.some(r => r.id === placed.id) && s.inventory.bench === benchBeforePlace - 1, `free=${JSON.stringify(s.free)} bench=${s.inventory.bench}`);

  await page.evaluate(() => document.getElementById('btn-decoration-editor-close')?.click());
  await sleep(800);
  s = await state(page);
  record(`${label}-finish`, !s.mode, `mode=${s.mode} savedFree=${s.savedFree?.length}`);
  await shot(page, `${label}-08-finished`);

  await page.reload({ waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForSelector('#btn-title-continue', { state: 'attached', timeout: 600000 });
  // タイトルは「タップしてスタート」でメニューを開いてから「つづきから」を押す。
  // 島のキー画面だけでも islandPlayer が存在するため、タイトルが閉じて
  // セーブが読み込まれるまで待たないと未ロード状態を測ってしまう。
  await page.evaluate(() => document.getElementById('title-tap-start')?.click());
  await page.waitForFunction(() => {
    const b = document.getElementById('btn-title-continue');
    const menu = document.getElementById('title-screen')?.classList.contains('title-menu-open');
    return !!b && !b.disabled && menu;
  }, null, { timeout: 600000 });
  await page.evaluate(() => document.getElementById('btn-title-continue').click());
  {
    const deadline = Date.now() + 600000;
    for (;;) {
      const loaded = await page.evaluate(({ id, bench }) => {
        if (document.body.classList.contains('title-screen-active')) return false;
        if (typeof dialogueOpen !== 'undefined' && dialogueOpen) {
          if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
          return false;
        }
        return typeof freeDecorations !== 'undefined'
          && freeDecorations.some(r => r.id === id)
          && typeof decorationInventory !== 'undefined'
          && decorationInventory.bench === bench;
      }, { id: placed.id, bench: benchBeforePlace - 1 }).catch(() => false);
      if (loaded) break;
      if (Date.now() > deadline) break;
      await closeLoginBonusIfOpen(page);
      await sleep(500);
    }
  }
  await waitIslandControllable(page);
  await closeLoginBonusIfOpen(page);
  s = await state(page);
  record(`${label}-reload-persist`, s.free.some(r => r.id === placed.id) && s.inventory.bench === benchBeforePlace - 1,
    `free=${JSON.stringify(s.free)} bench=${s.inventory.bench}`);
  await enterDeco(page);
  await shot(page, `${label}-09-reloaded-editor`);
  return s;
}

async function runViewport(viewport, label, runner) {
  let lastError = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    let context = null;
    try {
      if (!browser || !browser.isConnected()) browser = await launchBrowser();
      const made = await makePage(viewport);
      context = made.context;
      await bootSeededIsland(made.page);
      const state = await runner(made.page, label);
      await context.close().catch(() => {});
      return state;
    } catch (e) {
      lastError = e;
      if (context) await context.close().catch(() => {});
      if (!/Target page|has been closed|browser has been closed|page\.screenshot: Timeout/i.test(String(e))) throw e;
      console.log(`  [retry] ${label} attempt ${attempt} browser closed; retrying`);
      await browser.close().catch(() => {});
      browser = null;
    }
  }
  throw lastError;
}

try {
  const phoneState = await runViewport(
    { width: 844, height: 390 },
    'phone',
    (page, label) => MODE === 'before' ? runBefore(page, label) : runAfter(page, label, true),
  );
  const pcState = await runViewport(
    { width: 1280, height: 800 },
    'pc',
    (page, label) => MODE === 'before' ? runBefore(page, label) : runAfter(page, label, false),
  );

  const failed = results.filter(r => !r.ok);
  await writeFile(path.join(OUT, 'report.json'), JSON.stringify({ mode: MODE, results, phoneState, pcState }, null, 2));
  console.log(failed.length ? `\nNG: ${failed.length} 件` : '\n全項目 OK');
  process.exitCode = failed.length ? 1 : 0;
} catch (e) {
  console.error('E2E 失敗:', e);
  if (currentPage) await currentPage.screenshot({ path: path.join(OUT, 'failure.png') }).catch(() => {});
  await writeFile(path.join(OUT, 'report.json'), JSON.stringify({ mode: MODE, results, error: String(e && e.stack || e) }, null, 2)).catch(() => {});
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.close();
}
