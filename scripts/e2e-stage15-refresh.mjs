// ステージ15刷新「干し場の迷宮」確認 (2026/12/13 追加)
//   日陰の湿った砂で遅くなること、日よけを開けると干し足場が浮いて
//   通常速度に戻ること、砂の薄い場所を掘ると通常宝箱が出ることを実ブラウザで確認する。
// 使い方: npm run build のあと node scripts/e2e-stage15-refresh.mjs
// 証拠は e2e-report/stage15-refresh/ に残る。
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'stage15-refresh');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8985;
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
      const fn = eval('setupStage15Floor1');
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
    const debug = (typeof window.getStage15Debug === 'function') ? window.getStage15Debug() : null;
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
      buried: Array.isArray(secrets)
        ? secrets.filter((x) => x.id === 'stage15-buried-chest').map((x) => ({ x: x.x, z: x.z, resolved: !!x.resolved }))
        : [],
      guide: guide ? guide.textContent : null,
      player: window.player ? { x: window.player.position.x, z: window.player.position.z } : null,
    };
  });

  let st = await state();
  check('ステージ15・1階に入った', st && st.stage === 15 && st.mode === 'stage', JSON.stringify(st && st.debug));
  check('案内文が干し場と日よけを指す', !!(st && st.guide && st.guide.includes('干し場の迷宮')), st && st.guide);
  check('湿った砂の区間がある', !!(st && st.debug && st.debug.wetRuns.length >= 1), JSON.stringify(st && st.debug));
  check('砂粒子の流れが出ている', !!(st && st.debug && st.debug.sandParticles > 0), 'sand=' + (st && st.debug && st.debug.sandParticles));
  check('点光源が増えていない(迷路16以下)', !!(st && st.pointLights <= 16), 'pointLights=' + (st && st.pointLights));
  logLine('  [measure] meshes=' + (st && st.meshes) + ' pointLights=' + (st && st.pointLights) + ' wetRuns=' + (st && st.debug && st.debug.wetRuns.length));
  check('砂の薄い場所(埋まった箱の目印)がある', !!(st && st.buried.length === 1), JSON.stringify(st && st.buried));
  check('宝箱はまだ出ていない(砂の下)',
    !!(st && st.debug && !st.debug.chestIds.some((id) => /^stage15-secret-\d+-\d+$/.test(id || ''))),
    JSON.stringify(st && st.debug && st.debug.chestIds));
  await shot('01-floor1-entrance.png');

  // 湿った砂の上では遅くなり、日よけを開けると干し上がって通常速度に戻る
  const run0 = st && st.debug && st.debug.wetRuns[0];
  if (run0) {
    const wet = await safeEv(() => {
      const d = window.getStage15Debug();
      const [r, c] = d.wetRuns[0].wetCells[0].split(',').map(Number);
      const x = (c - 5) * 5, z = (r - 5) * 5;
      window.player.position.set(x, 0, z);
      return { x, z, mult: window.getStage15MoveSpeedMult(x, z), dried: d.wetRuns[0].dried };
    });
    check('日陰の湿った砂では速度0.45倍', !!(wet && wet.mult === 0.45 && wet.dried === false), JSON.stringify(wet));
    await sleep(900);
    await shot('02-wet-sand.png');

    // 日よけのそばでZを押して開ける
    await drainDialogues(20000);
    await safeEv(() => {
      const d = window.getStage15Debug();
      window.player.position.set(d.wetRuns[0].switchX, 0, d.wetRuns[0].switchZ + 1.0);
    });
    await sleep(700);
    let dried = false;
    for (let k = 0; k < 8 && !dried; k++) {
      await page.keyboard.down('z');
      await sleep(400);
      await page.keyboard.up('z');
      await sleep(800);
      dried = await safeEv(() => window.getStage15Debug().wetRuns[0].dried);
    }
    check('日よけを開けると干し上がる', dried === true);
    const after = await safeEv(() => {
      const d = window.getStage15Debug();
      const [r, c] = d.wetRuns[0].wetCells[0].split(',').map(Number);
      const x = (c - 5) * 5, z = (r - 5) * 5;
      return { mult: window.getStage15MoveSpeedMult(x, z), platformY: d.wetRuns[0].platformY };
    });
    check('干し上がると通常速度に戻る', !!(after && after.mult === 1), JSON.stringify(after));
    // 干し足場が浮き上がるまで待つ(ソフトウェア描画ではフレームが遅い)
    let platformY = after && after.platformY;
    for (let i = 0; i < 30 && !(platformY > -0.05); i++) {
      await sleep(1000);
      platformY = await safeEv(() => window.getStage15Debug().wetRuns[0].platformY);
    }
    check('干し足場が浮き上がった', platformY > -0.05, 'platformY=' + platformY);
    await safeEv(() => {
      const d = window.getStage15Debug();
      const [r, c] = d.wetRuns[0].wetCells[0].split(',').map(Number);
      window.player.position.set((c - 5) * 5, 0, (r - 5) * 5);
    });
    await sleep(900);
    await shot('03-dried-platform.png');

    // 閉め直すと日陰に戻る
    await safeEv(() => {
      const d = window.getStage15Debug();
      window.player.position.set(d.wetRuns[0].switchX, 0, d.wetRuns[0].switchZ + 1.0);
    });
    await sleep(700);
    let closed = false;
    for (let k = 0; k < 8 && !closed; k++) {
      await page.keyboard.down('z');
      await sleep(400);
      await page.keyboard.up('z');
      await sleep(800);
      closed = await safeEv(() => window.getStage15Debug().wetRuns[0].dried === false);
    }
    check('日よけを閉めると日陰に戻る', closed === true);
  }

  // 砂の薄い場所を掘ると宝箱が出る
  st = await state();
  const mound = st && st.buried[0];
  if (mound) {
    await drainDialogues(20000);
    await safeEv((m) => { window.player.position.set(m.x, 0, m.z + 1.2); }, mound);
    await sleep(700);
    await shot('04-buried-mound.png');
    for (let k = 0; k < 6; k++) {
      await page.keyboard.down('z');
      await sleep(400);
      await page.keyboard.up('z');
      await sleep(700);
      await drainDialogues(12000);
      const s2 = await state();
      if (s2 && s2.debug && s2.debug.chestIds.some((id) => /^stage15-secret-\d+-\d+$/.test(id || ''))) break;
    }
    await drainDialogues(15000);
    st = await state();
    check('砂の薄い場所を掘ると通常宝箱が出た',
      !!(st && st.debug && st.debug.chestIds.filter((id) => /^stage15-secret-\d+-\d+$/.test(id || '')).length === 1),
      JSON.stringify(st && st.debug && st.debug.chestIds));
    await shot('05-buried-chest.png');
  }

  logLine(`\n結果: ${passed} passed, ${failed} failed`);
} catch (e) {
  logLine('[fatal] ' + String(e && e.stack || e).slice(0, 800));
  failed++;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
process.exit(failed ? 1 : 0);
