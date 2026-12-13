// ステージ12・部屋6の隠し扉確認 (2026/12/13 追加・実機指摘)
//   回復スポットの行き止まりの蓋壁がひび割れた壁になっていて、
//   Zで壊すと向こう側の金の宝箱（★4上限）の隠し部屋へ行って戻れること、
//   再入場では開いたままであることを実ブラウザで確認する。
// 使い方: npm run build のあと node scripts/e2e-stage12-hidden-door.mjs
// 証拠は e2e-report/stage12-hidden-door/ に残る。
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'stage12-hidden-door');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8981;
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
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
  });
  const ctx = await browser.newContext({ viewport: { width: 800, height: 500 } });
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
          const b = document.querySelector('.quiz-option-btn');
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
        const b = document.querySelector('.quiz-option-btn');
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

  // ステージ12へ入り、部屋6を直接セットアップする
  // 入場は e2e-chase-escape.mjs の ensureInStage と同じ形（島から入り直しを繰り返す）
  const ensureInStage12 = async () => {
    for (let attempt = 0; attempt < 4; attempt++) {
      const ok = await page.evaluate(async (n) => {
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
        const clearEnemies = () => { const es = G('enemies'); if (Array.isArray(es)) es.length = 0; };
        const drainDialogue = async (budgetMs) => {
          const t0 = Date.now();
          while (Date.now() - t0 < budgetMs) {
            clearEnemies();
            const notice = document.getElementById('daily-notice-modal');
            if (notice && notice.classList.contains('show')) { document.getElementById('btn-daily-notice-ok')?.click(); await sleep(250); continue; }
            const lb = document.getElementById('btn-login-bonus-close');
            if (lb && lb.getClientRects().length > 0) { lb.click(); await sleep(250); continue; }
            if (G('confirmDialogOpen') === true) { document.getElementById('btn-generic-confirm-no')?.click(); await sleep(250); continue; }
            if (G('dialogueChoiceOpen') === true) {
              const b = document.querySelector('.quiz-option-btn');
              if (b) { b.click(); await sleep(300); continue; }
            }
            if (G('dialogueOpen') === true) {
              if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
              await sleep(200); continue;
            }
            return true;
          }
          return false;
        };
        const t0 = Date.now();
        while (Date.now() - t0 < 240000) {
          // ステージ12は村から始まるため currentMapMode は 'stage' ではない。部屋6のセットアップで 'stage' になる
          if (G('currentStageNo') === n && window.player) {
            clearEnemies();
            if (typeof window.closeTitleScreen === 'function') window.closeTitleScreen();
            if (typeof window.closeAllVisibleOverlays === 'function') window.closeAllVisibleOverlays();
            return true;
          }
          if (G('islandPlayer')) {
            try { closeIslandOverlay(); } catch (e) {}
            try { reloadCurrentStage(n); } catch (e) {}
            await sleep(2500);
            await drainDialogue(60000);
            clearEnemies();
            if (typeof window.closeAllVisibleOverlays === 'function') window.closeAllVisibleOverlays();
            continue;
          }
          await sleep(500);
        }
        return G('currentStageNo') === n && !!window.player;
      }, 12).catch(() => false);
      if (ok) return true;
      const status = await bootInPage(90000);
      logLine('  [reboot] ' + status);
      if (status === 'cutscene') await page.mouse.click(480, 300).catch(() => {});
      await sleep(500);
    }
    return false;
  };
  const enterRoom6 = async () => {
    await ensureInStage12();
    await safeEv(() => {
      if (typeof window.closeTitleScreen === 'function') window.closeTitleScreen();
      const fn = eval('setupStage12Room6');
      fn();
      const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
      const es = G('enemies'); if (Array.isArray(es)) es.length = 0;
      if (typeof window.closeAllVisibleOverlays === 'function') window.closeAllVisibleOverlays();
    });
    await sleep(1500);
    await drainDialogues(30000);
    await safeEv(() => {
      const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
      const es = G('enemies'); if (Array.isArray(es)) es.length = 0;
      if (typeof window.closeTitleScreen === 'function') window.closeTitleScreen();
      if (typeof window.closeAllVisibleOverlays === 'function') window.closeAllVisibleOverlays();
    });
    await sleep(800);
  };
  await enterRoom6();

  const doorState = () => safeEv(() => {
    const rooms = typeof window.getHiddenRoomsDebug === 'function' ? window.getHiddenRoomsDebug() : [];
    const door = rooms.find((r) => r.id === 'hidden-12-room6') || null;
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    const chests = G('chests');
    const chest = Array.isArray(chests) ? chests.find((c) => c && c.id === 'hidden-12-room6-chest') : null;
    return {
      door,
      chest: chest ? { x: chest.mesh?.position?.x, z: chest.mesh?.position?.z, isGolden: !!chest.isGolden } : null,
      chestIds: Array.isArray(chests) ? chests.map((c) => c && c.id) : null,
      mode: G('currentMapMode'),
      dialogueOpen: G('dialogueOpen') ?? null,
      brokenFlags: typeof window.getBrokenCrackedWallsDebug === 'function' ? window.getBrokenCrackedWallsDebug() : [],
      player: window.player ? { x: window.player.position.x, z: window.player.position.z } : null,
      stage: G('currentStageNo'),
      room: G('stage12ActiveRoom'),
    };
  });

  let st = await doorState();
  check('部屋6に入った', st && st.stage === 12 && st.room === 'room6', JSON.stringify(st));
  check('隠し扉がある（未破壊）', !!(st && st.door && st.door.broken === false), JSON.stringify(st && st.door));
  check('向こう側に金の宝箱がある（種類chest・未開封）', !!(st && st.door && st.door.kind === 'chest'), JSON.stringify(st && st.door));
  await shot('01-room6-hub.png');

  // 回復スポットの手前まで進み、ひびが見える位置で撮影
  await safeEv(() => { window.player.position.set(1.05, 0, 2.2); window.player.rotation.y = Math.PI; });
  await sleep(1200);
  await shot('02-cracks.png');

  // 回復スポットの位置でZを押して壊す
  await safeEv(() => { window.player.position.set(1.05, 0, 0.4); });
  await sleep(600);
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('z');
    await sleep(800);
    const s2 = await doorState();
    if (s2 && s2.door && s2.door.broken) break;
  }
  await sleep(600);
  st = await doorState();
  check('Zで隠し扉が壊れた', !!(st && st.door && st.door.broken === true), JSON.stringify(st && st.door));
  check('壊した記録がセーブ項目に入った', !!(st && st.brokenFlags.includes('hidden-12-room6')), JSON.stringify(st && st.brokenFlags));
  await shot('03-opened.png');

  // 北へ歩いて宝箱の前まで行く（実移動で通れることを確認）
  await drainDialogues(15000);
  await page.keyboard.down('ArrowUp');
  {
    const t0 = Date.now();
    for (;;) {
      const p = await evT(() => window.player ? { x: window.player.position.x, z: window.player.position.z } : null);
      if (p && p.z < -5.0) break;
      const dlg = await evT(() => { try { return eval('dialogueOpen') === true; } catch (e) { return false; } });
      if (dlg) await page.keyboard.press('z');
      if (Date.now() - t0 > 20000) break;
      await sleep(400);
    }
  }
  await page.keyboard.up('ArrowUp');
  await sleep(600);
  st = await doorState();
  check('隠し部屋の中まで歩いて入れた', !!(st && st.player && st.player.z < -3), JSON.stringify(st && st.player));
  await shot('04-hidden-room.png');

  // 宝箱を開ける
  await safeEv(() => { window.player.position.set(1.05, 0, -5.3); });
  await sleep(600);
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('z');
    await sleep(900);
    await drainDialogues(6000);
    const o2 = await safeEv(() => { const G=(n)=>{try{return eval(n)}catch(e){return undefined}}; const ids=G('openedChestIds'); return ids&&ids.has?ids.has('hidden-12-room6-chest'):null; });
    if (o2 === true) break;
  }
  await sleep(600);
  await drainDialogues(20000);
  const opened = await safeEv(() => {
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    const ids = G('openedChestIds');
    return ids && typeof ids.has === 'function' ? ids.has('hidden-12-room6-chest') : null;
  });
  check('金の宝箱を開けられた', opened === true, `opened=${opened}`);
  await shot('05-chest-opened.png');

  // 南へ歩いてひろばへ戻る（詰まないこと）
  await drainDialogues(15000);
  await page.keyboard.down('ArrowDown');
  {
    const t0 = Date.now();
    for (;;) {
      const p = await evT(() => window.player ? { x: window.player.position.x, z: window.player.position.z } : null);
      if (p && p.z > 1.5) break;
      const dlg = await evT(() => { try { return eval('dialogueOpen') === true; } catch (e) { return false; } });
      if (dlg) await page.keyboard.press('z');
      if (Date.now() - t0 > 20000) break;
      await sleep(400);
    }
  }
  await page.keyboard.up('ArrowDown');
  await sleep(600);
  st = await doorState();
  check('隠し部屋からひろばへ戻れた', !!(st && st.player && st.player.z > 0), JSON.stringify(st && st.player));

  // 再入場: 開いたままであること
  await enterRoom6();
  st = await doorState();
  check('再入場でも隠し扉は開いたまま', !!(st && st.door && st.door.broken === true), JSON.stringify(st && st.door));
  await safeEv(() => { window.player.position.set(1.05, 0, 0.4); window.player.rotation.y = Math.PI; });
  await sleep(1000);
  await shot('06-revisit-open.png');

  logLine(`\n結果: ${passed} passed, ${failed} failed`);
  fs.writeFileSync(path.join(OUT, 'result.json'), JSON.stringify({ passed, failed }, null, 2));
  if (failed > 0) process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
