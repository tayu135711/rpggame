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
    // let 宣言のグローバルは初期化前だと typeof でも TDZ エラーになるため、
    // 個別に try/catch で読む (読み込み途中のポーリング対策)。
    const g = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    const state = () => {
      const tap = document.getElementById('title-tap-start');
      const o = document.getElementById('island-overlay');
      const cut = g('openingCutscenePlaying');
      const dlg = g('dialogueOpen');
      const islandPlayerV = g('islandPlayer');
      const titleOpen = g('titleScreenOpen');
      return {
        confirm: window.confirmDialogOpen === true,
        appearance: document.getElementById('appearance-modal')?.classList.contains('show'),
        notice: document.getElementById('daily-notice-modal')?.classList.contains('show'),
        titleBtn: !!document.getElementById('btn-title-new'),
        tapVisible: !!tap && tap.getClientRects().length > 0 && getComputedStyle(tap).display !== 'none',
        menuOpen: document.getElementById('title-screen')?.classList.contains('title-menu-open') || document.querySelector('.title-menu-open') !== null,
        cut: cut === undefined ? null : cut,
        dlg: dlg === undefined ? false : dlg,
        island: !!islandPlayerV,
        overlay: !!o && o.style.display !== 'none',
        titleClosed: titleOpen === undefined || titleOpen === false,
      };
    };
    let appearanceStarted = false;
    for (;;) {
      const s = state();
      // titleClosed は島到達後も true のまま残ることがあるため条件に入れない
      // (islandPlayer と島オーバーレイの両方が出ていれば島にいる)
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
  await page.evaluate(() => { const b = document.getElementById('btn-login-bonus-close'); if (b) b.click(); }).catch(() => {});

  /* ===== 共通: ステージへ入り、落とし穴に入って遷移先を測る ===== */
  // SW再読込で実行コンテキストが切れることがあるため、evaluate は再試行し、
  // ステージから外れていたら島経由で入り直す。
  const safeEv = async (fn, arg) => {
    for (let i = 0; i < 10; i++) {
      try { return await page.evaluate(fn, arg); }
      catch (e) { await sleep(1000); }
    }
    return null;
  };
  const readStageState = () => safeEv(() => {
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    return {
      stage: G('currentStageNo'),
      hasPlayer: !!window.player,
      island: !!G('islandPlayer'),
    };
  });
  async function enterStageRaw(stageNo) {
    await safeEv((n) => { closeIslandOverlay(); reloadCurrentStage(n); }, stageNo);
    await sleep(2500);
    await drainDialogues(15000);
    // エンカウント回避のためフィールドの敵を取り除く
    await safeEv(() => { const G = (name) => { try { return eval(name); } catch (e) { return undefined; } }; const es = G('enemies'); if (Array.isArray(es)) es.length = 0; });
  }
  async function ensureInStage(stageNo) {
    for (let attempt = 0; attempt < 4; attempt++) {
      // ステージ入場もページ内で完結させる (外側の evaluate 往復を減らす)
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
        while (Date.now() - t0 < 480000) {
          if (G('currentStageNo') === n && window.player) {
            clearEnemies();
            // 残ったオーバーレイがあるとフィールド更新が止まるため掃除する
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
      }, stageNo).catch(() => false);
      if (ok) return true;
      const status = await bootInPage(90000);
      logLine('  [reboot] ' + status);
      if (status === 'cutscene') await page.mouse.click(480, 300).catch(() => {});
      await sleep(500);
    }
    const s = await readStageState();
    return !!(s && s.stage === stageNo && s.hasPlayer);
  }
  const enterStage = ensureInStage;

  async function fallIntoPitfall(stageNo) {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (!(await ensureInStage(stageNo))) return { ok: false, reason: 'ステージに入れない' };
      // 会話送り→落下→遷移完了までをページ内で完結させる
      // (外側からの1手ずつの操作は、混雑環境では会話を送り切れないため)。
      const result = await page.evaluate(async (n) => {
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
        const pl = window.player;
        if (!pl || typeof window.getSurpriseElementsDebug !== 'function') return { ok: false, reason: 'player/デバッグ取得不可' };
        // Floor2 セットアップの呼び出しを数える (落とし穴が呼んだら不具合)
        window.__pitfallFloor2Calls = 0;
        window.__pitfallToasts = [];
        const origToast = window.showToast;
        window.__origShowToast = origToast;
        window.showToast = function (msg) { window.__pitfallToasts.push(String(msg)); return origToast && origToast.apply(this, arguments); };
        const key = 'setupStage' + n + 'Floor2';
        if (typeof window[key] === 'function' && !window[key].__pitfallWrapped) {
          const orig = window[key];
          const wrappedFn = function () { window.__pitfallFloor2Calls++; return orig.apply(this, arguments); };
          wrappedFn.__pitfallWrapped = true;
          window[key] = wrappedFn;
        }
        const drainDialogue = async (budgetMs) => {
          const t0 = Date.now();
          while (Date.now() - t0 < budgetMs) {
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
        await drainDialogue(120000);
        const dbg = window.getSurpriseElementsDebug();
        if (!dbg.pitfalls.length) return { ok: false, reason: '落とし穴が無い' };
        const p = dbg.pitfalls[0];
        const startX = pl.position.x, startZ = pl.position.z;
        // フレーム計測: 混雑環境では rAF がほぼ止まり、フィールド更新が進まないことがある。
        // その場合は驚き要素の更新を手動で駆動し、afterTwoFrames も setTimeout 版に差し替える
        // (ゲーム側にも rAF 無し環境向けの setTimeout 代替がある)。
        window.__pitfallFrames = 0;
        const countFrame = () => { window.__pitfallFrames++; requestAnimationFrame(countFrame); };
        requestAnimationFrame(countFrame);
        const origAfterTwoFrames = window.afterTwoFrames;
        window.afterTwoFrames = (cb) => setTimeout(cb, 32);
        pl.position.set(p.x, 0, p.z);
        const readState = () => {
          const cs = G('chests');
          const vis = [];
          document.querySelectorAll('.modal-overlay, [id$="-screen"], [id$="-modal"]').forEach((el) => {
            const e = el;
            if (e.style.display === 'flex' || e.style.display === 'block' || e.classList.contains('show')) vis.push(e.id || e.className);
          });
          return {
            floor2Calls: window.__pitfallFloor2Calls || 0,
            toasts: window.__pitfallToasts || [],
            x: pl.position.x, z: pl.position.z, y: pl.position.y,
            distFromStart: Math.hypot(pl.position.x - startX, pl.position.z - startZ),
            falling: window.surprisePitfallFalling === true,
            dlg: G('dialogueOpen') === true,
            battle: !!G('battleState'),
            overlay: typeof window.isAnyOverlayVisible === 'function' ? window.isAnyOverlayVisible() : null,
            mapMode: G('currentMapMode'),
            islandDisplay: document.getElementById('island-overlay')?.style.display,
            visOverlays: vis.slice(0, 8),
            frames: window.__pitfallFrames || 0,
            manual: window.__pitfallManual === true,
            confirm: G('confirmDialogOpen') === true,
            modalOpen: typeof window.isAnyModalOpen === 'function' ? window.isAnyModalOpen() : null,
            treasure: Array.isArray(cs)
              ? cs.filter((c) => c && c.id && String(c.id).includes('pitfall-treasure')).map((c) => ({ id: c.id, x: c.mesh ? c.mesh.position.x : c.x, z: c.mesh ? c.mesh.position.z : c.z }))
              : [],
          };
        };
        const t0 = Date.now();
        let state = readState();
        while (Date.now() - t0 < 240000) {
          state = readState();
          if (state.floor2Calls > 0) break;
          if (!state.falling && state.toasts.some((t) => t.includes('ふりだし') || t.includes('おちた'))) break;
          if (!state.falling) {
            const es = G('enemies'); if (Array.isArray(es)) es.length = 0;
            if (state.overlay && typeof window.closeAllVisibleOverlays === 'function') window.closeAllVisibleOverlays();
            if (state.dlg) await drainDialogue(30000);
          }
          // フレームが進まない環境では、驚き要素の更新を手動で駆動する
          // (落下アニメの進行も同じ更新で進む)。
          if (Date.now() - t0 > 15000 && typeof window.updateSurpriseElements === 'function') {
            window.__pitfallManual = true;
            try { window.updateSurpriseElements(0.05); } catch (e) {}
          }
          await sleep(250);
        }
        await sleep(800);
        state = readState();
        if (window.__origShowToast) window.showToast = window.__origShowToast;
        if (origAfterTwoFrames) window.afterTwoFrames = origAfterTwoFrames;
        return { ok: true, info: { pitfalls: dbg.pitfalls, startX, startZ }, state };
      }, stageNo).catch((e) => ({ ok: false, reason: 'evaluate失敗: ' + String(e).slice(0, 160) }));
      if (result && result.ok) return result;
      logLine('  [retry] fallIntoPitfall: ' + JSON.stringify(result));
    }
    return { ok: false, reason: '落とし穴の確認を完了できない' };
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
      await page.screenshot({ path: path.join(OUT, 'stage2-pitfall-after.png'), timeout: 120000 }).catch(() => {});
    }
  }

  /* ===== 3. ステージ2の階段は2かいへ上がる ===== */
  check('ステージ2に入り直した', await enterStage(2));
  {
    const stairs = await page.evaluate(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
      const drainDialogue = async (budgetMs) => {
        const t0 = Date.now();
        while (Date.now() - t0 < budgetMs) {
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
      await drainDialogue(120000);
      window.__stairsFloor2Calls = 0;
      const orig = window.setupStage2Floor2;
      window.setupStage2Floor2 = function () { window.__stairsFloor2Calls++; return orig.apply(this, arguments); };
      const origAfterTwoFrames = window.afterTwoFrames;
      window.afterTwoFrames = (cb) => setTimeout(cb, 32);
      window.__stairsFrames = 0;
      const countFrame = () => { window.__stairsFrames++; requestAnimationFrame(countFrame); };
      requestAnimationFrame(countFrame);
      const bg = G('bossGate');
      const gate = bg ? { x: bg.x, z: bg.z, kind: bg.kind } : null;
      if (!gate || !window.player) return { gate, calls: 0 };
      window.player.position.set(gate.x, 0, gate.z);
      const t0 = Date.now();
      let calls = 0;
      let manualGate = false;
      while (Date.now() - t0 < 240000) {
        calls = window.__stairsFloor2Calls || 0;
        if (calls > 0) break;
        const es = G('enemies'); if (Array.isArray(es)) es.length = 0;
        if (G('confirmDialogOpen') === true) document.getElementById('btn-generic-confirm-yes')?.click();
        else {
          if (typeof window.isAnyOverlayVisible === 'function' && window.isAnyOverlayVisible()
            && typeof window.closeAllVisibleOverlays === 'function') window.closeAllVisibleOverlays();
          if (G('dialogueOpen') === true) await drainDialogue(30000);
          // フレームが進まない環境ではゲート確認を直接開く (近接判定はメインループ内)
          if (Date.now() - t0 > 20000 && typeof window.showGateConfirm === 'function') {
            manualGate = true;
            try { window.showGateConfirm(); } catch (e) {}
          }
        }
        await sleep(250);
      }
      if (origAfterTwoFrames) window.afterTwoFrames = origAfterTwoFrames;
      return { gate, calls, manualGate, frames: window.__stairsFrames || 0, battle: !!G('battleState'), overlay: typeof window.isAnyOverlayVisible === 'function' ? window.isAnyOverlayVisible() : null };
    }).catch((e) => ({ gate: null, calls: 0, error: String(e).slice(0, 160) }));
    check('ステージ2: 階段ゲートがある', !!stairs.gate && stairs.gate.kind === 'stairs', JSON.stringify(stairs.gate));
    check('ステージ2: 階段で2かいへ上がる', stairs.calls > 0, 'calls=' + stairs.calls + (stairs.error ? ' ' + stairs.error : ''));
    await page.screenshot({ path: path.join(OUT, 'stage2-stairs-after.png'), timeout: 120000 }).catch(() => {});
  }

  /* ===== 4. ステージ11の落とし穴 (2かいなし) ===== */
  check('ステージ11に入った', await enterStage(11));
  {
    const r = await fallIntoPitfall(11);
    check('ステージ11: 落とし穴がある', r.ok, r.reason);
    if (r.ok) {
      logLine('  [info] stage11 pitfall state: ' + JSON.stringify(r.state));
      check('ステージ11: 落とし穴でふりだしに戻る', r.state.distFromStart < 0.6, 'dist=' + r.state.distFromStart.toFixed(2));
      await page.screenshot({ path: path.join(OUT, 'stage11-pitfall-after.png'), timeout: 120000 }).catch(() => {});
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
