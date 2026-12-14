// ステージ17見直し「発酵の参道」確認 (2026/12/14 追加)
//   封印の松明を灯すと発酵が進むこと、石像の回想会話、通常宝箱、
//   台座の陰のひび割れ壁を壊して隠しの金箱へ届くことを実ブラウザで確認する。
// 使い方: npm run build のあと node scripts/e2e-stage17-refresh.mjs
// 証拠は e2e-report/stage15-refresh/ に残る。
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'stage17-review');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8993;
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

  const enterFloor1 = async () => {
    await safeEv(() => {
      const G0 = (name) => { try { return eval(name); } catch (e) { return undefined; } };
      try { closeIslandOverlay(); } catch (e) {}
      if (typeof window.closeAllVisibleOverlays === 'function') window.closeAllVisibleOverlays();
    });
    await sleep(1000);
    await safeEv(() => {
      if (typeof window.closeTitleScreen === 'function') window.closeTitleScreen();
      const fn = eval('setupStage17Floor1');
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
  await enterFloor1();

  const state = () => safeEv(() => {
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    const debug = (typeof window.getStage17Debug === 'function') ? window.getStage17Debug() : null;
    let pointLights = 0, meshes = 0;
    const sc = G('scene');
    if (sc) sc.traverse((o) => {
      if (o && o.isPointLight) pointLights++;
      if (o && o.isMesh) meshes++;
    });
    const guide = document.getElementById('stage-guide-hint');
    return {
      stage: G('currentStageNo'), mode: G('currentMapMode'),
      debug, pointLights, meshes,
      guide: guide ? guide.textContent : null,
      player: window.player ? { x: window.player.position.x, z: window.player.position.z } : null,
    };
  });

  let st = await state();
  check('ステージ17・発酵の参道に入った', st && st.stage === 17 && st.mode === 'stage', JSON.stringify(st && st.debug));
  check('案内文が発酵の参道を指す', !!(st && st.guide && st.guide.includes('発酵の参道')), st && st.guide);
  check('胞子の粒子が出ている', !!(st && st.debug && st.debug.sporeParticles > 300), 'spore=' + (st && st.debug && st.debug.sporeParticles));
  check('石像は14体', !!(st && st.debug && st.debug.statueTotal === 14), JSON.stringify(st && st.debug));
  check('通常宝箱と隠しの金箱がある',
    !!(st && st.debug && st.debug.chestIds.includes('stage17-road-chest')
      && st.debug.chestIds.includes('hidden-17-road-chest')),
    JSON.stringify(st && st.debug && st.debug.chestIds));
  logLine('  [measure] meshes=' + (st && st.meshes) + ' pointLights=' + (st && st.pointLights));
  await shot('01-road-entrance.png');
  // 案内文のはみ出し確認(PC 1280x720 / スマホ横持ち 740x360)
  await page.setViewportSize({ width: 1280, height: 720 });
  await sleep(700);
  await shot('01b-road-1280x720.png');
  await page.setViewportSize({ width: 740, height: 360 });
  await sleep(700);
  await shot('01c-road-740x360.png');
  const guideBox = await safeEv(() => {
    const el = document.getElementById('stage-guide-hint');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, vw: window.innerWidth };
  });
  check('案内文が画面からはみ出さない(740x360)',
    !!(guideBox && guideBox.left >= 0 && guideBox.right <= guideBox.vw), JSON.stringify(guideBox));
  await page.setViewportSize({ width: 800, height: 500 });
  await sleep(500);


  // 石像の回想会話(最初の石像: 西側 z=26)
  await drainDialogues(20000);
  await safeEv(() => { window.player.position.set(-2.3, 0, 26); });
  await sleep(700);
  await shot('02-statue.png');
  for (let k = 0; k < 12; k++) {
    await page.keyboard.down('z');
    await sleep(400);
    await page.keyboard.up('z');
    await safeEv(() => {
      const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
      if (window.keys) window.keys['z'] = true;
      const fn = G('updateStageInteractables');
      if (typeof fn === 'function') fn();
      if (window.keys) window.keys['z'] = false;
    });
    await sleep(700);
    await drainDialogues(15000);
    const s2 = await state();
    if (s2 && s2.debug && s2.debug.statueRead >= 1) break;
  }
  st = await state();
  check('石像の回想会話を読めた', !!(st && st.debug && st.debug.statueRead >= 1), JSON.stringify(st && st.debug));

  // 封印の松明: 道の真ん中(x=0)を入口から門まで歩くだけで全部灯ること
  // (2026/12/14 見直し: 旧判定半径3.6 < 松明の横位置3.8 で、真ん中を
  //  歩いても1本も灯らず発酵が始まらなかった回帰確認)
  await drainDialogues(20000);
  await safeEv(() => {
    for (let z = 33; z >= -33; z -= 0.5) {
      window.player.position.set(0, 0, z);
      window.updateStage17SealingTorches();
    }
  });
  await sleep(500);
  // 場の色の移行(shown)も更新を回して進める
  await safeEv(() => { for (let i = 0; i < 200; i++) window.updateStage17SealingTorches(); });
  st = await state();
  check('封印の松明が全部灯った', !!(st && st.debug && st.debug.litTorches === st.debug.totalTorches && st.debug.totalTorches === 16),
    JSON.stringify(st && st.debug));
  check('発酵が最後まで進んだ(progress=1)', !!(st && st.debug && st.debug.progress === 1), JSON.stringify(st && st.debug));
  let shown = st && st.debug && st.debug.shownProgress;
  for (let i = 0; i < 40 && !(shown > 0.9); i++) {
    await sleep(1000);
    const s3 = await state();
    shown = s3 && s3.debug && s3.debug.shownProgress;
  }
  check('場の色も発酵側へ移った(shown>0.9)', shown > 0.9, 'shown=' + shown);
  await safeEv(() => { window.player.position.set(0, 0, -20); });
  await sleep(900);
  await shot('03-fermented.png');
  const flameScale = await safeEv(() => {
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    const torches = G('stage17SealingTorches') || [];
    window.updateStage17SealingTorches();
    const u = torches[0] && torches[0].group.userData;
    return u && u.flameOuter ? u.flameOuter.scale.x : null;
  });
  check('点火した炎の大きさ(1.3倍基準)がゆらぎで戻らない', flameScale !== null && flameScale > 1.05, 'scale=' + flameScale);
  const torchObstacle = await safeEv(() => {
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    const obs = G('obstacles') || [];
    return obs.some((o) => Math.hypot(o.x - (-3.8), o.z - 28) < 0.6);
  });
  check('封印の松明の柱に当たり判定がある', torchObstacle === true, 'obstacle=' + torchObstacle);


  // 台座の陰のひび割れ壁を壊す
  await drainDialogues(20000);
  await safeEv(() => { window.player.position.set(3.4, 0, -9.6); });
  await sleep(700);
  await shot('04-hidden-wall.png');
  for (let k = 0; k < 8; k++) {
    await page.keyboard.down('z');
    await sleep(400);
    await page.keyboard.up('z');
    await safeEv(() => {
      const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
      if (window.keys) window.keys['z'] = true;
      const fn = G('updateHiddenRooms');
      if (typeof fn === 'function') fn();
      if (window.keys) window.keys['z'] = false;
    });
    await sleep(800);
    await drainDialogues(10000);
    const s4 = await state();
    if (s4 && s4.debug && s4.debug.hiddenBroken) break;
  }
  st = await state();
  check('ひび割れ壁を壊して隠し部屋が開いた', !!(st && st.debug && st.debug.hiddenBroken === true), JSON.stringify(st && st.debug));
  await safeEv(() => { window.player.position.set(6.2, 0, -9.6); });
  await sleep(900);
  await shot('05-hidden-room.png');

  logLine(`\n結果: ${passed} passed, ${failed} failed`);
} catch (e) {
  logLine('[fatal] ' + String(e && e.stack || e).slice(0, 800));
  failed++;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
process.exit(failed ? 1 : 0);
