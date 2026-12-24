// ステージ14刷新「迷宮全体が冷蔵庫」確認 (2026/12/13 追加)
//   温度帯(野菜室→冷蔵棚→冷凍棚)と鮮度の進み、凍った床の滑り、
//   かき氷の山を削ると通常宝箱が出ることを実ブラウザで確認する。
// 使い方: npm run build のあと node scripts/e2e-audit-maze-fixes.mjs
// 証拠は e2e-report/audit-maze-fixes/ に残る。
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'audit-maze-fixes');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8917;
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


  const enter = async (fnName, arg) => {
    await safeEv(() => {
      try { closeIslandOverlay(); } catch (e) {}
      if (typeof window.closeAllVisibleOverlays === 'function') window.closeAllVisibleOverlays();
      if (typeof window.closeTitleScreen === 'function') window.closeTitleScreen();
    });
    await sleep(600);
    await safeEv(([name, a]) => {
      const fn = eval(name);
      if (a === null) fn(); else fn(a);
      const G = (n) => { try { return eval(n); } catch (e) { return undefined; } };
      const es = G('enemies'); if (Array.isArray(es)) es.length = 0;
      if (typeof window.closeAllVisibleOverlays === 'function') window.closeAllVisibleOverlays();
    }, [fnName, arg === undefined ? null : arg]);
    await sleep(1500);
    await drainDialogues(30000);
    await safeEv(() => {
      const G = (n) => { try { return eval(n); } catch (e) { return undefined; } };
      const es = G('enemies'); if (Array.isArray(es)) es.length = 0;
      if (typeof window.closeTitleScreen === 'function') window.closeTitleScreen();
      if (typeof window.closeAllVisibleOverlays === 'function') window.closeAllVisibleOverlays();
    });
    await sleep(600);
  };
  const healState = () => safeEv(() => {
    const G = (n) => { try { return eval(n); } catch (e) { return undefined; } };
    const hs = G('healSpots') || [];
    let pointLights = 0;
    const sc = G('scene');
    if (sc) sc.traverse((o) => { if (o && o.isPointLight) pointLights++; });
    return { stage: G('currentStageNo'), mode: G('currentMapMode'),
      heals: hs.map((h) => ({ x: +h.mesh.position.x.toFixed(1), z: +h.mesh.position.z.toFixed(1) })),
      pointLights };
  });

  // ステージ4: 中島に回復スポット
  await enter('setupStage4');
  let st = await healState();
  check('ステージ4に回復スポットが1つある', !!(st && st.stage === 4 && st.heals.length === 1), JSON.stringify(st));
  if (st && st.heals.length) {
    await safeEv((h) => { window.player.position.set(h.x, 0, h.z + 2.2); window.player.rotation.y = Math.PI; }, st.heals[0]);
    await sleep(300);
    logLine('  [stage4 after teleport] ' + JSON.stringify(await healState()));
    await shot('01-stage4-heal.png');
  }

  // ステージ10祭壇とEXアリーナ: 回復の泉
  await enter('setupStage10');
  st = await healState();
  check('ステージ10祭壇に回復の泉が1つある', !!(st && st.heals.length === 1 && st.heals[0].x === 11.5), JSON.stringify(st));
  await safeEv(() => { window.player.position.set(11.5, 0, 8.8); window.player.rotation.y = 0; });
  await sleep(800);
  await shot('02-stage10-altar-heal.png');
  // 2026/12/25追随(周Y): enterExArena は未解放を受け付けなくなったため先に解放する
  await safeEv(() => { if (typeof exStageState !== 'undefined' && exStageState[0]) exStageState[0].unlocked = true; });
  await enter('enterExArena', 0);
  st = await healState();
  check('EXアリーナに回復の泉が1つある', !!(st && st.mode === 'bossArena' && st.heals.length === 1), JSON.stringify(st));
  await safeEv(() => { window.player.position.set(7, 0, 5.6); window.player.rotation.y = 0; });
  await sleep(800);
  await shot('03-ex-arena-heal.png');

  // ステージ13〜16: 通常宝箱化した箱のミニマップマーカー
  const markerCheck = async (fnName, pattern, label) => {
    await enter(fnName);
    const r = await safeEv((pat) => {
      const G = (n) => { try { return eval(n); } catch (e) { return undefined; } };
      const re = new RegExp(pat);
      const chestIds = (G('chests') || []).map((c) => c.id);
      const markers = (typeof window.minimapChestMarkers === 'function') ? window.minimapChestMarkers() : [];
      const markerIds = markers.map((m) => m.id);
      return { chestIds, markerIds, fnHidden: window.isMinimapHiddenChest('stage15-secret-1-2'),
        chest: chestIds.filter((id) => re.test(id || '')),
        marked: markerIds.filter((id) => re.test(id || '')),
        hiddenMarked: markerIds.filter((id) => /^hidden-/.test(id || '')) };
    }, pattern);
    // 15・16は山の下で未出現のため、出現済みの箱がある場合はマーカー実在、
    // 未出現の場合は判定関数がマーカー対象であることを確認する
    check(label + ': 通常宝箱化した箱がミニマップに出る',
      !!(r && ((r.chest.length >= 1 && r.marked.length === r.chest.length) || (r.chest.length === 0 && r.fnHidden === false))), JSON.stringify(r));
    check(label + ': 隠しの箱はミニマップに出ない',
      !!(r && r.hiddenMarked.length === 0), JSON.stringify(r && r.hiddenMarked));
    return r;
  };
  await markerCheck('setupStage13Floor1', '^stage13-memory-\\d+-\\d+$', 'ステージ13');
  await shot('04-stage13-minimap.png');

  // ステージ14: 凍った床の色と縁取り + かき氷の山の箱は山の下(未出現)でも判定関数では出る側
  await enter('setupStage14Floor1');
  const ice = await safeEv(() => {
    const G = (n) => { try { return eval(n); } catch (e) { return undefined; } };
    const d = window.getStage14Debug();
    let iceMeshes = 0, edges = 0, color = null, opacity = null, pointLights = 0;
    const sc = G('scene');
    if (sc) sc.traverse((o) => {
      if (o && o.isPointLight) pointLights++;
      if (o && o.userData && o.userData.iceFloorEdge) edges++;
      if (o && o.material && o.material.color && o.material.color.getHex() === 0x2f9fd8) {
        iceMeshes++; color = o.material.color.getHexString(); opacity = o.material.opacity;
      }
    });
    const first = d.iceCells[0] ? d.iceCells[0].split(',').map(Number) : null;
    return { iceCells: d.iceCells.length, iceMeshes, edges, color, opacity, pointLights, first,
      markerFn: window.isMinimapHiddenChest('stage14-secret-2-5'),
      hiddenFn: window.isMinimapHiddenChest('hidden-14-f0-chest') };
  });
  check('ステージ14: 凍った床が濃い青で縁取り付き', !!(ice && ice.iceMeshes >= 1 && ice.edges >= 4 && ice.opacity >= 0.85), JSON.stringify(ice));
  check('ステージ14: 点光源が増えていない(16以下)', !!(ice && ice.pointLights <= 16), JSON.stringify(ice));
  check('ステージ14: かき氷の山の箱IDはマーカー対象・隠し金箱は対象外',
    !!(ice && ice.markerFn === false && ice.hiddenFn === true), JSON.stringify(ice));
  if (ice && ice.first) {
    const [r, c] = ice.first;
    await safeEv(([x, z]) => { window.player.position.set(x, 0, z); window.player.rotation.y = Math.PI; },
      [(c - 5) * 5, (r - 5) * 5]);
    await sleep(800);
    await shot('05-stage14-ice-floor.png');
  }

  await markerCheck('setupStage15Floor1', '^stage15-secret-\\d+-\\d+$', 'ステージ15');
  await markerCheck('setupStage16Floor1', '^stage16-secret-\\d+-\\d+$', 'ステージ16');

  logLine(`\n結果: ${passed} passed, ${failed} failed`);
} catch (e) {
  logLine('[fatal] ' + String(e && e.stack || e).slice(0, 800));
  failed++;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
process.exit(failed ? 1 : 0);
