// 落とし穴の遷移先確認 (2026/12/07 追加)
//   実機報告「1階の床が抜けたところに入ると2階に上がることがある」の再現と修正確認。
//   ① ステージ2(2かいあり)の1階の落とし穴に入る → 2かいへ上がらず、ふりだしに戻ること
//   ② 落とし穴の宝箱(落ちたごほうび)が着地点の近くに出ること
//   ③ ステージ2の階段は従来どおり2かいへ上がること
//   ④ ステージ11(2かいなし)の落とし穴もふりだしに戻ること
// 使い方: npm run build のあと node scripts/e2e-pitfall-transition-check.mjs
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'pitfall-transition');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8971;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`;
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
  const ctx = await browser.newContext({ viewport: { width: 960, height: 600 } });
  const page = await ctx.newPage();
  await page.route('**/*.mp3', (route) => route.abort());
  await page.route('**/*.{png,jpg,jpeg,webp}', (route) => route.abort());
  page.on('pageerror', (e) => logLine('[pageerror] ' + String(e).slice(0, 300)));
  page.on('crash', () => logLine('[crash] renderer crashed'));
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const evT = (fn, arg, ms = 40000) => Promise.race([
    page.evaluate(fn, arg).catch(() => null),
    sleep(ms).then(() => null),
  ]);

  const drainDialogues = async (maxMs = 20000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < maxMs) {
      const closedModal = await evT(() => {
        const notice = document.getElementById('daily-notice-modal');
        if (notice && notice.classList.contains('show')) {
          document.getElementById('btn-daily-notice-ok')?.click();
          return true;
        }
        const lb = document.getElementById('btn-login-bonus-close');
        if (lb && lb.getClientRects().length > 0) { lb.click(); return true; }
        return false;
      });
      if (closedModal) { await sleep(300); continue; }
      const dlg = await evT(() => (typeof dialogueOpen !== 'undefined' ? dialogueOpen : false));
      if (dlg === false) return true;
      if (dlg) {
        const picked = await evT(() => {
          const b = document.querySelector('.quiz-option-btn');
          if (b) { b.click(); return true; }
          return false;
        });
        if (!picked) await evT(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
      }
      await sleep(250);
    }
    return false;
  };

  const tapTitleToMenu = async () => {
    const t0 = Date.now();
    for (;;) {
      const st = await evT(() => {
        const tap = document.getElementById('title-tap-start');
        const menuOpen = document.getElementById('title-screen')?.classList.contains('title-menu-open')
          || document.querySelector('.title-menu-open') !== null;
        return { tapVisible: !!tap && tap.getClientRects().length > 0 && getComputedStyle(tap).display !== 'none', menuOpen };
      });
      if (st && st.menuOpen) return;
      if (st && st.tapVisible) await evT(() => document.getElementById('title-tap-start')?.click());
      if (Date.now() - t0 > 180000) return;
      await sleep(800);
    }
  };

  /* ===== 1. 新規開始 → 島 ===== */
  for (let attempt = 0; attempt < 3; attempt++) {
    try { await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 }); break; }
    catch (e) { if (attempt === 2) throw e; logLine('  [retry] goto: ' + String(e).slice(0, 120)); await sleep(3000); }
  }
  // 起動はページ内ポーリングで進める (混雑環境では CDP 往復が遅く、
  // 外側から1手ずつ押す方式だと進まないため)。カットシーンの場面送りだけ
  // 外側の実クリックで行う。
  const bootInPage = (budgetMs) => page.evaluate(async (budget) => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const t0 = Date.now();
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
        cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
        overlay: !!o && o.style.display !== 'none',
        titleClosed: typeof titleScreenOpen === 'undefined' || titleScreenOpen === false,
      };
    };
    let appearanceStarted = false;
    for (;;) {
      const s = state();
      if (!s.cut && s.island && s.overlay && s.titleClosed && !s.dlg) return 'island';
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
  {
    const t0 = Date.now();
    for (;;) {
      if (Date.now() - t0 > 1800000) throw new Error('島で動けるようにならない');
      const status = await bootInPage(90000);
      logLine('  [boot] ' + status);
      if (status === 'island') break;
      if (status === 'cutscene') await page.mouse.click(480, 300).catch(() => {});
      await sleep(500);
    }
  }
  await ev(() => { const b = document.getElementById('btn-login-bonus-close'); if (b) b.click(); });

  /* ===== 共通: ステージへ入り、落とし穴に入って遷移先を測る ===== */
  async function enterStage(stageNo) {
    await ev((n) => { closeIslandOverlay(); reloadCurrentStage(n); }, stageNo);
    await sleep(2500);
    await drainDialogues(15000);
    // エンカウント回避のためフィールドの敵を取り除く
    await ev(() => { if (typeof enemies !== 'undefined' && Array.isArray(enemies)) enemies.length = 0; });
    return ev((n) => typeof currentStageNo === 'number' && currentStageNo === n && !!player, stageNo);
  }

  async function fallIntoPitfall(stageNo) {
    // Floor2 セットアップの呼び出しを数える (落とし穴が呼んだら不具合)
    await ev((n) => {
      window.__pitfallFloor2Calls = 0;
      window.__pitfallToasts = [];
      const origToast = window.showToast;
      window.__origShowToast = origToast;
      window.showToast = function (msg) { window.__pitfallToasts.push(String(msg)); return origToast && origToast.apply(this, arguments); };
      const key = 'setupStage' + n + 'Floor2';
      if (typeof window[key] === 'function') {
        const orig = window[key];
        window[key] = function () { window.__pitfallFloor2Calls++; return orig.apply(this, arguments); };
      }
    }, stageNo);
    const info = await ev(() => {
      const dbg = window.getSurpriseElementsDebug();
      return {
        pitfalls: dbg.pitfalls,
        startX: player.position.x, startZ: player.position.z,
      };
    });
    if (!info.pitfalls.length) return { ok: false, reason: '落とし穴が無い' };
    const p = info.pitfalls[0];
    // 落とし穴の上に立つ (落下判定は距離で発火する)
    await ev((pt) => { player.position.set(pt.x, 0, pt.z); }, p);
    // 遷移完了まで待つ: Floor2呼び出し or ふりだし復帰 or トースト
    const t0 = Date.now();
    let state = null;
    while (Date.now() - t0 < 60000) {
      state = await ev((inf) => ({
        floor2Calls: window.__pitfallFloor2Calls || 0,
        toasts: window.__pitfallToasts || [],
        x: player.position.x, z: player.position.z, y: player.position.y,
        distFromStart: Math.hypot(player.position.x - inf.startX, player.position.z - inf.startZ),
        falling: window.surprisePitfallFalling === true,
        treasure: (typeof chests !== 'undefined' && Array.isArray(chests))
          ? chests.filter((c) => c && c.id && String(c.id).includes('pitfall-treasure')).map((c) => ({ id: c.id, x: c.mesh ? c.mesh.position.x : c.x, z: c.mesh ? c.mesh.position.z : c.z }))
          : [],
      }), info);
      if (state.floor2Calls > 0) break;
      if (!state.falling && state.toasts.some((t) => t.includes('ふりだし') || t.includes('おちた'))) break;
      await sleep(400);
    }
    await sleep(800);
    state = await ev((inf) => ({
      floor2Calls: window.__pitfallFloor2Calls || 0,
      toasts: window.__pitfallToasts || [],
      x: player.position.x, z: player.position.z, y: player.position.y,
      distFromStart: Math.hypot(player.position.x - inf.startX, player.position.z - inf.startZ),
      treasure: (typeof chests !== 'undefined' && Array.isArray(chests))
        ? chests.filter((c) => c && c.id && String(c.id).includes('pitfall-treasure')).map((c) => ({ id: c.id, x: c.mesh ? c.mesh.position.x : c.x, z: c.mesh ? c.mesh.position.z : c.z }))
        : [],
    }), info);
    await ev(() => { if (window.__origShowToast) window.showToast = window.__origShowToast; });
    return { ok: true, info, state };
  }

  /* ===== 2. ステージ2の落とし穴 ===== */
  check('ステージ2に入った', await enterStage(2));
  {
    const r = await fallIntoPitfall(2);
    check('ステージ2: 落とし穴がある', r.ok, r.reason);
    if (r.ok) {
      logLine('  [info] stage2 pitfall state: ' + JSON.stringify(r.state));
      check('ステージ2: 落とし穴で2かいへ上がらない', r.state.floor2Calls === 0, 'floor2Calls=' + r.state.floor2Calls);
      check('ステージ2: 落とし穴でふりだしに戻る', r.state.distFromStart < 0.6, 'dist=' + r.state.distFromStart.toFixed(2));
      check('ステージ2: 落ちた先に宝箱が出る', r.state.treasure.length >= 1, JSON.stringify(r.state.treasure));
      await page.screenshot({ path: path.join(OUT, 'stage2-pitfall-after.png') });
    }
  }

  /* ===== 3. ステージ2の階段は2かいへ上がる ===== */
  check('ステージ2に入り直した', await enterStage(2));
  {
    await ev(() => {
      window.__stairsFloor2Calls = 0;
      const orig = window.setupStage2Floor2;
      window.setupStage2Floor2 = function () { window.__stairsFloor2Calls++; return orig.apply(this, arguments); };
    });
    const gate = await ev(() => (typeof bossGate !== 'undefined' && bossGate)
      ? { x: bossGate.x, z: bossGate.z, kind: bossGate.kind } : null);
    check('ステージ2: 階段ゲートがある', !!gate && gate.kind === 'stairs', JSON.stringify(gate));
    if (gate) {
      await ev((g) => { player.position.set(g.x, 0, g.z); }, gate);
      const t0 = Date.now();
      let calls = 0;
      while (Date.now() - t0 < 60000) {
        const st = await ev(() => ({
          confirm: window.confirmDialogOpen === true,
          calls: window.__stairsFloor2Calls || 0,
        }));
        calls = st.calls;
        if (calls > 0) break;
        if (st.confirm) await ev(() => document.getElementById('btn-generic-confirm-yes')?.click());
        await sleep(400);
      }
      check('ステージ2: 階段で2かいへ上がる', calls > 0, 'calls=' + calls);
      await page.screenshot({ path: path.join(OUT, 'stage2-stairs-after.png') });
    }
  }

  /* ===== 4. ステージ11の落とし穴 (2かいなし) ===== */
  check('ステージ11に入った', await enterStage(11));
  {
    const r = await fallIntoPitfall(11);
    check('ステージ11: 落とし穴がある', r.ok, r.reason);
    if (r.ok) {
      logLine('  [info] stage11 pitfall state: ' + JSON.stringify(r.state));
      check('ステージ11: 落とし穴でふりだしに戻る', r.state.distFromStart < 0.6, 'dist=' + r.state.distFromStart.toFixed(2));
      await page.screenshot({ path: path.join(OUT, 'stage11-pitfall-after.png') });
    }
  }

  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify({ passed, failed }, null, 2));
  logLine(`結果: ${passed} passed, ${failed} failed`);
} catch (e) {
  logLine('[fatal] ' + String(e && e.stack || e).slice(0, 1000));
  failed++;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
process.exit(failed > 0 ? 1 : 0);
