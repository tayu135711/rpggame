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
const OUT = path.join(root, 'e2e-report', 'stage13-refresh');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8983;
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
  const ensureInStage13 = async () => {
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
      const fn = eval('setupStage13Floor1');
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
    const chests = G('chests');
    const flags = G('storyFlags') || {};
    let points = 0;
    const sc = G('scene');
    if (sc) sc.traverse((o) => { if (o && o.isPoints) points += o.geometry?.attributes?.position?.count || 0; });
    return {
      stage: G('currentStageNo'), mode: G('currentMapMode'),
      fragments: Array.isArray(secrets) ? secrets.filter((s) => String(s.id || '').startsWith('stage13-memory-fragment')).map((s) => ({ id: s.id, x: s.x, z: s.z, resolved: !!s.resolved })) : [],
      chestIds: (typeof window.getStage13Debug === 'function') ? window.getStage13Debug().chestIds : [],
      flags: [1, 2, 3].map((i) => !!flags['stage13MemoryFragment' + i]),
      scentParticles: points,
      player: window.player ? { x: window.player.position.x, z: window.player.position.z } : null,
      dialogueOpen: window.dialogueOpen === true,
      claims: (typeof window.getPlacementLedger === 'function' && window.getPlacementLedger())
        ? window.getPlacementLedger().claimsList().map((c) => c.owner + '@' + c.r + ',' + c.c) : null,
      opened: (() => { const ids = G('openedChestIds'); return ids && ids.size !== undefined ? [...ids] : null; })(),
    };
  });

  let st = await state();
  check('ステージ13・1階に入った', st && st.stage === 13 && st.mode === 'stage', JSON.stringify(st));
  check('香りの粒子が出ている', !!(st && st.scentParticles > 50), 'particles=' + (st && st.scentParticles));
  check('記憶のかけらが3つある', !!(st && st.fragments.length === 3), JSON.stringify(st && st.fragments));
  logLine('  [debug] claims=' + JSON.stringify(st && st.claims) + ' opened=' + JSON.stringify(st && st.opened) + ' dialogue=' + (st && st.dialogueOpen));
  check('通常宝箱(思い出の箱)が1つある',
    !!(st && st.chestIds.filter((id) => /^stage13-memory-\d+-\d+$/.test(id || '')).length === 1),
    JSON.stringify(st && st.chestIds));
  check('記憶の扉の金箱はまだ出ていない',
    !!(st && !st.chestIds.includes('hidden-13-memory-door-chest')), JSON.stringify(st && st.chestIds));
  await shot('01-floor1-entrance.png');

  // かけらを1つずつ調べて集める
  for (let i = 0; i < 3; i++) {
    st = await state();
    const frag = st.fragments.find((f) => !f.resolved);
    if (!frag) break;
    await drainDialogues(20000);
    await safeEv((f) => { window.player.position.set(f.x, 0, f.z + 0.8); }, frag);
    await sleep(700);
    if (i === 0) await shot('02-fragment.png');
    for (let k = 0; k < 6; k++) {
      await page.keyboard.down('z');
      await sleep(400);
      await page.keyboard.up('z');
      await sleep(700);
      await drainDialogues(12000);
      const s2 = await state();
      if (s2 && s2.flags.filter(Boolean).length > i) break;
    }
    await drainDialogues(15000);
    st = await state();
    check(`かけら${i + 1}つ目を集めた`, !!(st && st.flags.filter(Boolean).length >= i + 1), JSON.stringify(st && st.flags));
  }

  st = await state();
  check('かけら3つで記憶の扉の金箱が出た',
    !!(st && st.chestIds.includes('hidden-13-memory-door-chest')), JSON.stringify(st && st.chestIds));

  // 扉の前で撮影
  const doorChest = await safeEv(() => {
    const d = (typeof window.getStage13Debug === 'function') ? window.getStage13Debug() : null;
    return d && d.doorCell ? { x: (d.doorCell.c - 5) * 5, z: (d.doorCell.r - 5) * 5 } : null;
  });
  if (doorChest) {
    await safeEv((p) => { window.player.position.set(p.x, 0, p.z + 2.2); }, doorChest);
    await sleep(1000);
    await shot('03-memory-door.png');
  }

  // 再入場: かけらは出ず、扉は開いたまま金箱がある
  await enterFloor1();
  st = await state();
  check('再入場: 集めたかけらは出ない', !!(st && st.fragments.length === 0), JSON.stringify(st && st.fragments));
  check('再入場: 扉が開いて金箱がある',
    !!(st && st.chestIds.includes('hidden-13-memory-door-chest')), JSON.stringify(st && st.chestIds));
  check('再入場: 香りの粒子が出ている', !!(st && st.scentParticles > 50), 'particles=' + (st && st.scentParticles));

  logLine(`\n結果: ${passed} passed, ${failed} failed`);
} catch (e) {
  logLine('[fatal] ' + String(e && e.stack || e).slice(0, 800));
  failed++;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
process.exit(failed ? 1 : 0);
