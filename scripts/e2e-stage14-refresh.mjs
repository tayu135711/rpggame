// ステージ14刷新「迷宮全体が冷蔵庫」確認 (2026/12/13 追加)
//   温度帯(野菜室→冷蔵棚→冷凍棚)と鮮度の進み、凍った床の滑り、
//   かき氷の山を削ると通常宝箱が出ることを実ブラウザで確認する。
// 使い方: npm run build のあと node scripts/e2e-stage14-refresh.mjs
// 証拠は e2e-report/stage14-refresh/ に残る。
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'stage14-refresh');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8984;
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

  // ステージ12へ入り、部屋6を直接セットアップする
  // 入場は e2e-chase-escape.mjs の ensureInStage と同じ形（島から入り直しを繰り返す）
  const ensureInStage14 = async () => {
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
              const b = document.querySelector('.dialogue-choice-btn') || document.querySelector('.quiz-option-btn');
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
      }, 13).catch(() => false);
      if (ok) return true;
      const status = await bootInPage(90000);
      logLine('  [reboot] ' + status);
      if (status === 'cutscene') await page.mouse.click(480, 300).catch(() => {});
      await sleep(500);
    }
    return false;
  };

  const enterFloor1 = async () => {
    await safeEv(() => {
      const G0 = (name) => { try { return eval(name); } catch (e) { return undefined; } };
      try { closeIslandOverlay(); } catch (e) {}
      if (typeof window.closeAllVisibleOverlays === 'function') window.closeAllVisibleOverlays();
    });
    await sleep(1000);
    await safeEv(() => {
      if (typeof window.closeTitleScreen === 'function') window.closeTitleScreen();
      const fn = eval('setupStage14Floor1');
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
    const debug = (typeof window.getStage14Debug === 'function') ? window.getStage14Debug() : null;
    let points = 0, pointLights = 0;
    const sc = G('scene');
    if (sc) sc.traverse((o) => {
      if (o && o.isPoints) points += o.geometry?.attributes?.position?.count || 0;
      if (o && o.isPointLight) pointLights++;
    });
    const ledger = (typeof window.getPlacementLedger === 'function') ? window.getPlacementLedger() : null;
    const guide = document.getElementById('stage-guide-hint');
    return {
      stage: G('currentStageNo'), mode: G('currentMapMode'),
      debug, points, pointLights,
      kakigori: Array.isArray(secrets)
        ? secrets.filter((x) => x.id === 'stage14-kakigori-mound').map((x) => ({ x: x.x, z: x.z, resolved: !!x.resolved }))
        : [],
      goal: ledger ? { r: ledger.goalR, c: ledger.goalC } : null,
      guide: guide ? guide.textContent : null,
      player: window.player ? { x: window.player.position.x, z: window.player.position.z } : null,
    };
  });

  let st = await state();
  check('ステージ14・1階に入った', st && st.stage === 14 && st.mode === 'stage', JSON.stringify(st && st.debug));
  check('案内文が冷蔵庫の棚と雪の岸を指す', !!(st && st.guide && st.guide.includes('冷蔵庫の棚')), st && st.guide);
  check('凍った床が敷かれている', !!(st && st.debug && st.debug.iceCells.length >= 1), JSON.stringify(st && st.debug));
  check('冷気の霧の粒子が出ている', !!(st && st.debug && st.debug.mistParticles > 0), 'mist=' + (st && st.debug && st.debug.mistParticles));
  check('点光源が増えていない(迷路16以下)', !!(st && st.pointLights <= 16), 'pointLights=' + (st && st.pointLights));
  check('かき氷の山がある', !!(st && st.kakigori.length === 1), JSON.stringify(st && st.kakigori));
  check('宝箱はまだ出ていない(山の下)',
    !!(st && st.debug && !st.debug.chestIds.some((id) => /^stage14-secret-\d+-\d+$/.test(id || ''))),
    JSON.stringify(st && st.debug && st.debug.chestIds));
  await sleep(800);
  st = await state();
  check('入口は野菜室で鮮度は通常どおり',
    !!(st && st.debug && st.debug.zone === 'veggie' && st.debug.freshnessMult === 1),
    JSON.stringify(st && st.debug));
  await shot('01-floor1-entrance.png');

  // 凍った床の滑り判定(氷のセル中心で滑り速度になる)
  const slide = await safeEv(() => {
    const d = window.getStage14Debug();
    if (!d.iceCells.length) return null;
    const [r, c] = d.iceCells[0].split(',').map(Number);
    const x = (c - 5) * 5, z = (r - 5) * 5;
    window.player.position.set(x, 0, z);
    // 2026/12/14 追随: 滑り始めをなめらかにしたため、初回は入った速度から
    // 少し上がるだけ(5.232)。呼び続けて滑り速度の上限へ寄ることを確認する。
    const first = window.getJellySlideVelocity(x, z, 4.8, 0);
    let v = first;
    for (let i = 0; i < 30; i++) v = window.getJellySlideVelocity(x, z, 4.8, 0);
    return { x, z, firstSpeed: Math.hypot(first.x, first.z), speed: Math.hypot(v.x, v.z) };
  });
  check('凍った床の上では滑り始めがなめらかで上限へ寄る',
    !!(slide && slide.firstSpeed > 4.8 && slide.firstSpeed < 7 && slide.speed > 7), JSON.stringify(slide));
  await sleep(900);
  await shot('02-ice-floor.png');

  // 奥(冷凍棚のセル)へ行くと鮮度がほとんど進まない。
  // ボスの門のセルは門の判定で押し戻されるため、門以外の冷凍棚セルへ移る。
  if (st && st.goal) {
    const teleportFreezer = () => safeEv(() => {
      const ledger = window.getPlacementLedger();
      const ice = new Set(window.getStage14Debug().iceCells);
      let best = null;
      for (let r = 0; r < ledger.dist.length; r++) {
        for (let c = 0; c < ledger.dist[r].length; c++) {
          const band = ledger.goalDist > 0 ? ledger.dist[r][c] / ledger.goalDist : 0;
          if (band >= 0.8 && band < 1 && !ice.has(r + ',' + c)
            && Math.max(Math.abs(r - ledger.goalR), Math.abs(c - ledger.goalC)) >= 2
            && (!best || band > best.band)) best = { r, c, band };
        }
      }
      if (best) window.player.position.set((best.c - 5) * 5, 0, (best.r - 5) * 5);
      return best;
    });
    // ソフトウェア描画ではフレームが数秒に1回まで落ちるため、温度帯が
    // 冷凍棚に切り替わるまで再配置しながら待つ(上限30秒)
    for (let i = 0; i < 30; i++) {
      await teleportFreezer();
      await sleep(1000);
      const z = await safeEv(() => window.getStage14Debug && window.getStage14Debug().zone);
      if (z === 'freezer') break;
    }
    st = await state();
    check('奥は冷凍棚で鮮度の進みが冷蔵庫の半分',
      !!(st && st.debug && st.debug.zone === 'freezer' && st.debug.freshnessMult === 0.05),
      JSON.stringify({ debug: st && st.debug, player: st && st.player, goal: st && st.goal }));
    await shot('03-freezer-zone.png');
  }

  // かき氷の山を調べて削ると宝箱が出る
  st = await state();
  const mound = st && st.kakigori[0];
  if (mound) {
    await drainDialogues(20000);
    await safeEv((m) => { window.player.position.set(m.x, 0, m.z + 1.2); }, mound);
    await sleep(700);
    await shot('04-kakigori-mound.png');
    for (let k = 0; k < 6; k++) {
      await page.keyboard.down('z');
      await sleep(400);
      await page.keyboard.up('z');
      await sleep(700);
      await drainDialogues(12000);
      const s2 = await state();
      if (s2 && s2.debug && s2.debug.chestIds.some((id) => /^stage14-secret-\d+-\d+$/.test(id || ''))) break;
    }
    await drainDialogues(15000);
    st = await state();
    check('かき氷の山を削ると通常宝箱が出た',
      !!(st && st.debug && st.debug.chestIds.filter((id) => /^stage14-secret-\d+-\d+$/.test(id || '')).length === 1),
      JSON.stringify(st && st.debug && st.debug.chestIds));
    await shot('05-kakigori-chest.png');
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
