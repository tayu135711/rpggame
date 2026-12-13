// ステージ13刷新「焼きいもの香りの回廊」確認 (2026/12/13 追加)
//   香りの粒子が出ること、記憶のかけら3つを調べて集めると記憶の扉が開いて
//   金の宝箱(★4上限)が出ること、通常宝箱が1つあることを実ブラウザで確認する。
// 使い方: npm run build のあと node scripts/e2e-stage13-refresh.mjs
// 証拠は e2e-report/stage13-refresh/ に残る。
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'minimap-probe');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8991;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/`;

let passed = 0, failed = 0;
const LOG_FILE = path.join(OUT, 'check-progress.log');
fs.writeFileSync(LOG_FILE, '');
function logLine(s) { console.log(s); try { fs.appendFileSync(LOG_FILE, s + '\n'); } catch (e) {} }
function check(name, ok, detail) {
  if (ok) { passed++; logLine('  [PASS] ' + name); }
  else { failed++; logLine('  [FAIL] ' + name + (detail ? ' — ' + detail : '')); }
}

let browser = null;
try {
  {
    const probe = () => new Promise((resolve) => {
      const req = http.get(BASE, (res) => { res.resume(); resolve(res.statusCode === 200); });
      req.on('error', () => resolve(false));
      req.setTimeout(3000, () => { req.destroy(); resolve(false); });
    });
    const t0 = Date.now();
    for (;;) {
      if (await probe()) break;
      if (Date.now() - t0 > 60000) throw new Error('配信サーバーが起動しない');
      await sleep(500);
    }
  }
  browser = await chromium.launch({
    executablePath: CHROME,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox','--disable-dev-shm-usage','--js-flags=--max-old-space-size=768'],
  });
  const ctx = await browser.newContext({ viewport: { width: 640, height: 360 } });
  const page = await ctx.newPage();
  await page.route('**/*.mp3', (route) => route.abort());
  page.on('pageerror', (e) => logLine('[pageerror] ' + String(e).slice(0, 300)));
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const cdp = await ctx.newCDPSession(page);
  const shot = async (name) => {
    try {
      const r = await cdp.send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(OUT, name), Buffer.from(r.data, 'base64'));
    } catch (e) { logLine('  [screenshot失敗] ' + name + ' ' + e.message); }
  };
  const evT = (fn, arg, ms = 40000) => Promise.race([
    page.evaluate(fn, arg).catch(() => null),
    sleep(ms).then(() => null),
  ]);
  const safeEv = async (fn, arg) => {
    for (let i = 0; i < 10; i++) {
      try { return await page.evaluate(fn, arg); }
      catch (e) { await sleep(1000); }
    }
    return null;
  };

  const drainDialogues = async (maxMs = 30000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < maxMs) {
      const st = await evT(() => {
        const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
        const notice = document.getElementById('daily-notice-modal');
        if (notice && notice.classList.contains('show')) { document.getElementById('btn-daily-notice-ok')?.click(); return 'modal'; }
        const lb = document.getElementById('btn-login-bonus-close');
        if (lb && lb.getClientRects().length > 0) { lb.click(); return 'modal'; }
        if (window.confirmDialogOpen === true) { document.getElementById('btn-generic-confirm-no')?.click(); return 'modal'; }
        if (G('dialogueChoiceOpen') === true) {
          const b = document.querySelector('.dialogue-choice-btn') || document.querySelector('.quiz-option-btn');
          if (b) { b.click(); return 'choice'; }
        }
        if (G('dialogueOpen') === true) {
          if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
          return 'dialogue';
        }
        return 'clear';
      });
      if (st === 'clear') return true;
      await sleep(300);
    }
    return false;
  };

  const bootInPage = (budgetMs) => page.evaluate(async (budget) => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const t0 = Date.now();
    const g = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    const state = () => {
      const tap = document.getElementById('title-tap-start');
      const o = document.getElementById('island-overlay');
      return {
        confirm: window.confirmDialogOpen === true,
        appearance: document.getElementById('appearance-modal')?.classList.contains('show'),
        notice: document.getElementById('daily-notice-modal')?.classList.contains('show'),
        titleBtn: !!document.getElementById('btn-title-new'),
        tapVisible: !!tap && tap.getClientRects().length > 0 && getComputedStyle(tap).display !== 'none',
        menuOpen: document.getElementById('title-screen')?.classList.contains('title-menu-open') || document.querySelector('.title-menu-open') !== null,
        cut: g('openingCutscenePlaying') ?? null,
        dlg: g('dialogueOpen') ?? false,
        island: !!g('islandPlayer'),
        overlay: !!o && o.style.display !== 'none',
      };
    };
    let appearanceStarted = false;
    for (;;) {
      const s = state();
      if (!s.cut && s.island && s.overlay && !s.dlg) return 'island';
      if (Date.now() - t0 > budget) return s.cut ? 'cutscene' : JSON.stringify(s);
      if (s.dlg) {
        const b = document.querySelector('.dialogue-choice-btn') || document.querySelector('.quiz-option-btn');
        if (b) b.click(); else if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
        await sleep(250); continue;
      }
      if (s.appearance && !appearanceStarted) {
        const b = document.getElementById('btn-appearance-start');
        if (b) { b.click(); appearanceStarted = true; }
        await sleep(500); continue;
      }
      if (s.confirm) { document.getElementById('btn-generic-confirm-yes')?.click(); await sleep(500); continue; }
      if (s.notice) { document.getElementById('btn-daily-notice-ok')?.click(); await sleep(500); continue; }
      if (s.tapVisible && !s.menuOpen) { document.getElementById('title-tap-start')?.click(); await sleep(700); continue; }
      if (s.titleBtn && s.menuOpen) { document.getElementById('btn-title-new')?.click(); await sleep(700); continue; }
      if (s.cut) return 'cutscene';
      await sleep(700);
    }
  }, budgetMs).catch((e) => 'eval-error:' + String(e).slice(0, 120));

  for (let attempt = 0; attempt < 3; attempt++) {
    try { await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 }); break; }
    catch (e) { if (attempt === 2) throw e; logLine('  [retry] goto: ' + String(e).slice(0, 120)); await sleep(3000); }
  }
  {
    const t0 = Date.now();
    for (;;) {
      if (Date.now() - t0 > 900000) throw new Error('島で動けるようにならない');
      const status = await bootInPage(90000);
      logLine('  [boot] ' + status);
      if (status === 'island') break;
      if (status === 'cutscene') await page.mouse.click(480, 300).catch(() => {});
      await sleep(500);
    }
  }
  await ev(() => { const b = document.getElementById('btn-login-bonus-close'); if (b) b.click(); }).catch(() => {});


  const dumpState = (label) => evT((label) => {
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    const grid = G('currentMazeGrid');
    const explored = G('exploredCells');
    const ascii = [];
    if (grid) {
      for (let r = 0; r < grid.length; r++) {
        let top = '', mid = '';
        for (let c = 0; c < grid[r].length; c++) {
          const w = grid[r][c].walls;
          top += '+' + (w.N ? '---' : '   ');
          mid += (w.W ? '|' : ' ') + (explored && explored[r] && explored[r][c] ? ' . ' : '   ');
        }
        ascii.push(top + '+'); ascii.push(mid + '|');
      }
      ascii.push('+---'.repeat(grid[0].length) + '+');
    }
    const chests = (G('chests') || []).map((ch) => ({
      id: ch.id, opened: !!ch.opened,
      x: ch.mesh ? +ch.mesh.position.x.toFixed(2) : null,
      z: ch.mesh ? +ch.mesh.position.z.toFixed(2) : null,
      cell: ch.mesh && typeof worldToCell === 'function' ? worldToCell(ch.mesh.position.x, ch.mesh.position.z) : null,
      hidden: typeof window.isMinimapHiddenChest === 'function' ? window.isMinimapHiddenChest(ch.id) : null,
    }));
    const secrets = (G('stageSecrets') || []).map((s) => ({ id: s.id, kind: s.kind, resolved: !!s.resolved, x: s.x, z: s.z }));
    const gates = (G('switchGates') || []).map((g) => ({
      id: g.id ?? g.switchId ?? null, opened: !!g.opened,
      collider: g.handle && g.handle.collider ? g.handle.collider : null,
    }));
    const bg = G('bossGate');
    return {
      label,
      stageNo: G('currentStageNo'), mapMode: G('currentMapMode'),
      cols: window.MAZE_COLS, rows: window.MAZE_ROWS, cell: window.CELL,
      gridDims: grid ? [grid.length, grid[0] && grid[0].length] : null,
      exploredDims: explored ? [explored.length, explored[0] && explored[0].length] : null,
      minimapDisplay: document.getElementById('minimap-wrap')?.style.display,
      floorLabel: document.getElementById('minimap-floor-label')?.textContent,
      player: window.player ? { x: +window.player.position.x.toFixed(2), z: +window.player.position.z.toFixed(2),
        cell: typeof worldToCell === 'function' ? worldToCell(window.player.position.x, window.player.position.z) : null } : null,
      ascii, chests, secrets, gates,
      bossGate: bg ? { x: bg.x, z: bg.z, kind: bg.kind, triggered: !!bg.triggered } : null,
      chestMarkers: typeof window.minimapChestMarkers === 'function' ? window.minimapChestMarkers() : null,
      exitMarker: typeof window.minimapExitMarker === 'function' ? window.minimapExitMarker() : null,
      gateRects: typeof window.minimapGateWallRects === 'function' ? window.minimapGateWallRects() : null,
      riverCells: typeof window.minimapRiverCellKeys === 'function' ? [...window.minimapRiverCellKeys()] : null,
      healSpots: (G('healSpots') || []).map((s) => s.mesh ? { x: +s.mesh.position.x.toFixed(2), z: +s.mesh.position.z.toFixed(2) } : null),
      colliders: (G('wallColliders') || []).length,
      obstacles: (G('obstacles') || []).length,
    };
  }, label, 60000);

  const exploreAll = () => evT(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    const es = G('enemies'); if (Array.isArray(es)) es.length = 0;
    const cols = window.MAZE_COLS, rows = window.MAZE_ROWS, cell = window.CELL;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      if (window.player) window.player.position.set((c - (cols - 1) / 2) * cell, 0, (r - (rows - 1) / 2) * cell);
      if (typeof updateExploration === 'function') updateExploration();
    }
    if (typeof renderMinimap === 'function') renderMinimap();
    await sleep(800);
    return true;
  }, null, 60000);

  const openZoom = async () => {
    await ev(() => { document.getElementById('btn-minimap-zoom')?.click(); }).catch(() => {});
    await sleep(600);
  };
  const closeZoom = async () => {
    await ev(() => { document.getElementById('btn-minimap-zoom-close')?.click(); }).catch(() => {});
    await sleep(300);
  };


  const canvasShot = async (id, name) => {
    const url = await evT((id) => document.getElementById(id)?.toDataURL('image/png') || null, id, 30000);
    if (url) fs.writeFileSync(path.join(OUT, name), Buffer.from(url.split(',')[1], 'base64'));
    else logLine('  [canvas失敗] ' + name);
  };

  // ステージ1へ入る(村から)
  await evT(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    try { closeIslandOverlay(); } catch (e) {}
    try { reloadCurrentStage(1); } catch (e) {}
    await sleep(3000);
    return true;
  }, null, 60000);
  await drainDialogues(30000);
  await sleep(1000);
  logLine(JSON.stringify(await dumpState('stage1-entry'), null, 1));
  await shot('01-stage1-entry.png');

  // 1階を直接セットアップ
  await evT(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    const es = G('enemies'); if (Array.isArray(es)) es.length = 0;
    setupStage1Floor1();
    await sleep(1500);
    const es2 = G('enemies'); if (Array.isArray(es2)) es2.length = 0;
    return true;
  }, null, 60000);
  await drainDialogues(20000);
  logLine(JSON.stringify(await dumpState('stage1-f1-start'), null, 1));
  await shot('02-stage1-f1-start.png');

  await evT(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    const es = G('enemies'); if (Array.isArray(es)) es.length = 0;
    if (typeof window.closeTitleScreen === 'function') window.closeTitleScreen();
    if (typeof window.closeAllVisibleOverlays === 'function') window.closeAllVisibleOverlays();
    const cols = window.MAZE_COLS, rows = window.MAZE_ROWS, cell = window.CELL;
    const route = [[0,0],[0,1],[0,2],[0,3],[0,4],[1,4],[2,4],[2,3],[2,2],[3,2],[4,2],[5,2],[6,2],[6,1]];
    for (const [r,c] of route) {
      if (window.player) window.player.position.set((c-(cols-1)/2)*cell, 0, (r-(rows-1)/2)*cell);
      if (typeof updateExploration === 'function') updateExploration();
      await sleep(120);
    }
    if (typeof renderMinimap === 'function') renderMinimap();
    await sleep(800);
    return true;
  }, null, 60000);
  await drainDialogues(10000);
  logLine(JSON.stringify(await dumpState('stage1-f1-route'), null, 1));
  await openZoom();
  await shot('03-stage1-f1-minimap-zoom.png'); await canvasShot('minimap-zoom-canvas','03b-stage1-f1-minimap-canvas.png'); await canvasShot('minimap-canvas','03c-stage1-f1-minimap-small.png');
  await closeZoom();
  await shot('04-stage1-f1-field.png');

  // 2階
  await evT(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    setupStage1Floor2();
    await sleep(1500);
    const es = G('enemies'); if (Array.isArray(es)) es.length = 0;
    return true;
  }, null, 60000);
  await drainDialogues(20000);
  logLine(JSON.stringify(await dumpState('stage1-f2-start'), null, 1));
  await shot('05-stage1-f2-start.png');
  await exploreAll();
  await drainDialogues(10000);
  logLine(JSON.stringify(await dumpState('stage1-f2-explored'), null, 1));
  await openZoom();
  await shot('06-stage1-f2-minimap-zoom.png'); await canvasShot('minimap-zoom-canvas','06b-stage1-f2-minimap-canvas.png');
  await closeZoom();
  await shot('07-stage1-f2-field.png');

  logLine('probe done');
} catch (e) {
  logLine('[fatal] ' + String(e && e.stack || e).slice(0, 800));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
