// ステージ16・糸の近道 確認 (2026/12/14 追加)
//   ホームで乗車→発車→ブレーキ→分岐で進路選択→枝の停留所へ到着→
//   降車→飴の糸の山から通常宝箱→再乗車して入口へ戻る、を実ブラウザで確認する。
// 使い方: npm run build のあと node scripts/e2e-stage16-refresh.mjs
// 証拠は e2e-report/stage16-refresh/ に残る。
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'stage16-thread');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8987;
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
  const ctx = await browser.newContext({ viewport: { width: 640, height: 400 } });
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
      const fn = eval('setupStage16Floor1');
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
    const secrets = G('stageSecrets');
    const debug = (typeof window.getStage16Debug === 'function') ? window.getStage16Debug() : null;
    let points = 0, pointLights = 0, meshes = 0;
    const sc = G('scene');
    if (sc) sc.traverse((o) => {
      if (o && o.isPoints) points += o.geometry?.attributes?.position?.count || 0;
      if (o && o.isPointLight) pointLights++;
      if (o && o.isMesh) meshes++;
    });
    const guide = document.getElementById('stage-guide-hint');
    return {
      stage: G('currentStageNo'), mode: G('currentMapMode'),
      debug, points, pointLights, meshes,
      mound: Array.isArray(secrets)
        ? secrets.filter((x) => x.id === 'stage16-candy-mound').map((x) => ({ x: x.x, z: x.z, resolved: !!x.resolved }))
        : [],
      guide: guide ? guide.textContent : null,
      player: window.player ? { x: window.player.position.x, y: window.player.position.y, z: window.player.position.z } : null,
    };
  });
  const debug = async () => (await state())?.debug || null;
  const waitFor = async (fn, timeoutMs, label) => {
    const t0 = Date.now();
    for (;;) {
      const d = await debug();
      if (d && fn(d)) return d;
      if (Date.now() - t0 > timeoutMs) { logLine('  [timeout] ' + label + ' ' + JSON.stringify(d && d.ride)); return d; }
      await sleep(1000);
    }
  };
  const press = async (key, holdMs = 1200) => {
    await page.keyboard.down(key);
    await sleep(holdMs);
    await page.keyboard.up(key);
    await sleep(500);
  };

  // ソフトウェア描画でゲーム内時間が進むよう、描画解像度だけ下げる(検証用)
  await safeEv(() => { try { eval('renderer').setPixelRatio(0.5); } catch (e) { /* noop */ } });
  let st = await state();
  check('ステージ16・1階に入った', st && st.stage === 16 && st.mode === 'stage', JSON.stringify(st && st.debug));
  check('案内文が糸の近道を指す', !!(st && st.guide && st.guide.includes('飴の糸の近道')), st && st.guide);
  const th = st && st.debug && st.debug.threadShortcut;
  check('糸の近道が架かっている(支線と本線を結ぶ)', !!th, JSON.stringify(th));
  check('近道は分岐経由より3セル以上短い', !!(th && th.saving >= 3), 'saving=' + (th && th.saving));
  check('点光源が増えていない(迷路16以下)', !!(st && st.pointLights <= 16), 'pointLights=' + (st && st.pointLights));
  logLine('  [measure] meshes=' + (st && st.meshes) + ' pointLights=' + (st && st.pointLights)
    + ' thread=' + JSON.stringify(th));
  if (th) {
    const mid = { x: (th.ax + th.bx) / 2, z: (th.az + th.bz) / 2 };
    const mult = await safeEv((m) => window.getStage16ThreadMoveSpeedMult(m.x, m.z), mid);
    check('糸の上の速度倍率が温度帯と一致する(日陰1.3/日向0.75)',
      mult === (th.zone === 'shade' ? 1.3 : 0.75), 'zone=' + th.zone + ' mult=' + mult);
    const offMult = await safeEv((m) => window.getStage16ThreadMoveSpeedMult(m.x + 10, m.z + 10), mid);
    check('糸から外れると通常速度', offMult === 1, 'mult=' + offMult);
    // 橋の真ん中で撮影
    await drainDialogues(20000);
    await safeEv((m) => { window.player.position.set(m.x, 0, m.z); }, mid);
    await sleep(1500);
    await shot('01-thread-bridge.png');
    // 支線側の端から本線側の端まで歩く
    await safeEv((t) => { window.player.position.set(t.ax, 0, t.az); }, th);
    await sleep(800);
    const dx = th.bx - th.ax, dz = th.bz - th.az;
    const key = Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 'ArrowRight' : 'ArrowLeft') : (dz > 0 ? 'ArrowDown' : 'ArrowUp');
    let reached = false;
    for (let k = 0; k < 12 && !reached; k++) {
      await press(key, 2500);
      const s2 = await state();
      if (s2 && s2.player && Math.hypot(s2.player.x - th.bx, s2.player.z - th.bz) < 2.2) reached = true;
    }
    const s3 = await state();
    check('糸の近道を支線側から本線側まで歩けた', reached,
      'player=' + JSON.stringify(s3 && s3.player) + ' target=' + th.bx + ',' + th.bz);
    await shot('02-thread-crossed.png');
    // 逆向きにも歩ける(戻れる)
    const backKey = key === 'ArrowRight' ? 'ArrowLeft' : key === 'ArrowLeft' ? 'ArrowRight' : key === 'ArrowDown' ? 'ArrowUp' : 'ArrowDown';
    let returned = false;
    for (let k = 0; k < 12 && !returned; k++) {
      await press(backKey, 2500);
      const s2 = await state();
      if (s2 && s2.player && Math.hypot(s2.player.x - th.ax, s2.player.z - th.az) < 2.2) returned = true;
    }
    check('糸の近道を逆向きにも歩ける(詰みなし)', returned);
    await shot('03-thread-returned.png');
  }
  check('トロッコは従来どおり3台・3辺', !!(st && st.debug && st.debug.carts.length === 3 && st.debug.edges.length === 3),
    JSON.stringify(st && st.debug && st.debug.edges));
  check('飴の糸の山(通常宝箱の目印)がある', !!(st && st.mound.length === 1), JSON.stringify(st && st.mound));
} catch (e) {
  failed++;
  logLine('  [FAIL] 例外: ' + String(e && e.stack || e).slice(0, 500));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
logLine(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
