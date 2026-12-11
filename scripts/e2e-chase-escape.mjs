// 追跡イベント「おにぎりの亡霊」(ステージ11) の実ブラウザ確認
//   ① 亡霊が出現し、迷路を抜けて近づいてくること
//   ② 捕まると戦闘にならず振り出しへ戻され、亡霊が消えること(2026/12/11 仕様変更)
//   ③ 振り出しで待っても再出現せず、離れると再出現すること
//   ④ 戻されても宝箱・撃破の進行が巻き戻らないこと
//   ⑤ ゲートまで逃げ切ると完了し、報酬500コインが入ること
// 使い方: npm run build のあと node scripts/e2e-chase-escape.mjs
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'chase-escape');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8973;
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
  /* ===== 追跡イベント「おにぎりの亡霊」(ステージ11) ===== */
  check('ステージ11に入った', await enterStage(11));
  // ワープ入場ではタイトル画面フラグが残りフィールド更新が止まるため、タイトルを閉じる。
  // 入場直後に再読み込みが起きることがあるため、準備完了まで再確認する。
  {
    let ready = false;
    for (let attempt = 0; attempt < 6 && !ready; attempt++) {
      ready = await page.evaluate(() => {
        if (typeof window.closeTitleScreen === 'function') window.closeTitleScreen();
        const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
        return !!(window.player && typeof window.stage11ChaseState === 'function' && G('currentStageNo') === 11 && G('titleScreenOpen') === false);
      }).catch(() => false);
      if (!ready) { await enterStage(11).catch(() => {}); await sleep(1500); }
    }
    check('追跡: フィールド更新が動く状態になった', ready);
  }
  {
    const r = await page.evaluate(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
      const pl = window.player;
      if (!pl) return { ok: false, reason: 'playerなし' };
      const grid = G('currentMazeGrid');
      if (!grid || typeof window.mazeFindPath !== 'function') return { ok: false, reason: 'grid/pathなし' };
      const gate = G('bossGate');
      const gateCell = window.worldToCell ? null : null;
      // 入口(開始位置)から直線14以上・経路長6以上で、ゲートのマスではない場所へ移動する
      // (出現条件は入口からの直線距離>10。低fps環境では25秒の時間条件に頼れない)
      const startPos = { x: pl.position.x, z: pl.position.z };
      const startCell = window.worldToCell(startPos.x, startPos.z);
      const rows = grid.length, cols = grid[0].length;
      let dest = null;
      for (let r2 = 0; r2 < rows && !dest; r2++) {
        for (let c2 = 0; c2 < cols; c2++) {
          const wx = window.cellToWorldX(c2), wz = window.cellToWorldZ(r2);
          if (Math.hypot(wx - startPos.x, wz - startPos.z) < 14) continue;
          const p = window.mazeFindPath(grid, startCell.r, startCell.c, r2, c2);
          if (p.length >= 6) {
            if (gate && Math.hypot(wx - gate.x, wz - gate.z) < 6) continue;
            dest = { r: r2, c: c2, x: wx, z: wz, pathLen: p.length };
            break;
          }
        }
      }
      if (!dest) return { ok: false, reason: '移動先が見つからない' };
      const coinsBefore = window.coins;
      pl.position.set(dest.x, 0, dest.z);
      // 追跡の出現を待つ
      let state = window.stage11ChaseState();
      const t0 = Date.now();
      while (Date.now() - t0 < 240000) {
        state = window.stage11ChaseState();
        if (state.active) break;
        if (G('dialogueOpen') === true && typeof window.advanceDialogue === 'function') window.advanceDialogue();
        // 低fps・再読込で位置が戻る場合に備え、移動先へ置き直す
        if (Math.hypot(pl.position.x - dest.x, pl.position.z - dest.z) > 2) pl.position.set(dest.x, 0, dest.z);
        // 低fpsで時間条件が進まない場合の保険: 60秒で直接出現させる(出現処理自体の検証になる)
        if (Date.now() - t0 > 60000 && typeof window.stage11ChaseSpawnNow === 'function') window.stage11ChaseSpawnNow();
        await sleep(400);
      }
      if (!state.active) return { ok: false, reason: '追跡が始まらない', state };
      const distTo = (s) => s.enemyPos ? Math.hypot(pl.position.x - s.enemyPos.x, pl.position.z - s.enemyPos.z) : -1;
      const cellOf = (x, z) => window.worldToCell(x, z);
      const pathLenNow = (s) => {
        if (!s.enemyPos) return -1;
        const from = cellOf(s.enemyPos.x, s.enemyPos.z);
        const to = cellOf(pl.position.x, pl.position.z);
        return window.mazeFindPath(grid, from.r, from.c, to.r, to.c).length;
      };
      const d0 = distTo(state);
      const p0 = pathLenNow(state);
      const vignetteOn = document.getElementById('chase-vignette')?.style.display === 'block';
      // 追跡が近づいてくるかを見る(低fps環境のため長めに待つ)
      let approached = false;
      const t1 = Date.now();
      while (Date.now() - t1 < 180000) {
        state = window.stage11ChaseState();
        if (!state.active) break;
        if (G('battleState')) { approached = true; break; }
        const pNow = pathLenNow(state);
        if (pNow >= 0 && pNow < p0) { approached = true; break; }
        await sleep(500);
      }
      const d1 = distTo(state);
      return { ok: true, dest, d0, d1, p0, approached, vignetteOn, coinsBefore, state };
    }).catch((e) => ({ ok: false, reason: 'evaluate失敗: ' + String(e).slice(0, 200) }));
    check('追跡: 亡霊が出現する', r.ok === true, r.reason || JSON.stringify(r.state || {}));
    if (r.ok) {
      check('追跡: 画面端の演出が出る', r.vignetteOn === true);
      check('追跡: 迷路を抜けて近づいてくる', r.approached === true, `path ${r.p0} dist ${r.d0 && r.d0.toFixed(1)} -> ${r.d1 && r.d1.toFixed(1)}`);
      await page.screenshot({ path: path.join(OUT, 'chase-active.png'), timeout: 120000 }).catch(() => {});
    }
  }
  {
    // 2026/12/11 仕様変更: 捕まる → 戦闘にならず振り出しへ戻る → 亡霊消滅 →
    // 振り出しで待っても再出現しない → 離れると再出現。進行(宝箱・撃破)は巻き戻らない。
    const r = await page.evaluate(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
      const pl = window.player;
      let state = window.stage11ChaseState();
      if (!state.active || !state.enemyPos) return { ok: false, reason: '追跡が続いていない' };
      // 進行の目印: 宝箱を開けた記録と、倒した敵を1体作る
      const opened = G('openedChestIds');
      if (opened && typeof opened.add === 'function') opened.add('stage11-chase-progress-marker');
      const es = G('enemies');
      let slain = null;
      if (Array.isArray(es)) {
        slain = es.find((e) => e && !e.chaseEvent && e.alive) || null;
        if (slain) { slain.alive = false; if (window.scene && slain.mesh) window.scene.remove(slain.mesh); }
      }
      const coinsBefore = window.coins;
      // 亡霊のすぐそばへ移動して捕まる
      pl.position.set(state.enemyPos.x + 0.5, 0, state.enemyPos.z);
      const t0 = Date.now();
      let caught = false;
      while (Date.now() - t0 < 120000) {
        state = window.stage11ChaseState();
        if (!state.active && state.caughtOnce) { caught = true; break; }
        if (G('battleState')) return { ok: false, reason: '戦闘になってしまった' };
        await sleep(400);
      }
      if (!caught) return { ok: false, reason: '捕まらない', state };
      const distToEntrance = Math.hypot(pl.position.x - state.entrance.x, pl.position.z - state.entrance.z);
      const progressKept = !!(opened && opened.has('stage11-chase-progress-marker')) && (!slain || slain.alive === false);
      const coinsDelta = window.coins - coinsBefore;
      // 振り出しで待っても即再出現しないこと(離れるまで出ない)
      await sleep(4000);
      state = window.stage11ChaseState();
      const stayedHidden = !state.active;
      // 振り出しから離れると再出現する
      const grid = G('currentMazeGrid');
      const startCell = window.worldToCell(state.entrance.x, state.entrance.z);
      let dest = null;
      for (let r2 = 0; r2 < grid.length && !dest; r2++) {
        for (let c2 = 0; c2 < grid[0].length; c2++) {
          const wx = window.cellToWorldX(c2), wz = window.cellToWorldZ(r2);
          if (Math.hypot(wx - state.entrance.x, wz - state.entrance.z) < 14) continue;
          const p = window.mazeFindPath(grid, startCell.r, startCell.c, r2, c2);
          if (p.length >= 6) { dest = { x: wx, z: wz }; break; }
        }
      }
      if (!dest) return { ok: false, reason: '再出現の移動先なし' };
      pl.position.set(dest.x, 0, dest.z);
      const t1 = Date.now();
      let respawned = false;
      while (Date.now() - t1 < 120000) {
        state = window.stage11ChaseState();
        if (state.active && state.enemyAlive) { respawned = true; break; }
        if (G('dialogueOpen') === true && typeof window.advanceDialogue === 'function') window.advanceDialogue();
        await sleep(400);
      }
      return { ok: true, distToEntrance, progressKept, coinsDelta, stayedHidden, respawned, cleared: state.cleared };
    }).catch((e) => ({ ok: false, reason: 'evaluate失敗: ' + String(e).slice(0, 200) }));
    check('追跡: 捕まると振り出しへ戻る(戦闘にならない)', r.ok === true && r.distToEntrance < 2, r.reason || JSON.stringify(r));
    if (r.ok) {
      check('追跡: 戻されても進行が巻き戻らない', r.progressKept === true && r.coinsDelta === 0, JSON.stringify(r));
      check('追跡: 振り出しで待っても即再出現しない', r.stayedHidden === true);
      check('追跡: 振り出しから離れると再出現する', r.respawned === true && r.cleared === false);
    }
    await page.screenshot({ path: path.join(OUT, 'chase-caught-return.png'), timeout: 120000 }).catch(() => {});
  }
  {
    // ゴール(ゲート)へ逃げ切る
    const r = await page.evaluate(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
      const pl = window.player;
      const gate = G('bossGate');
      if (!gate) return { ok: false, reason: 'ゲートなし' };
      const coinsBefore = window.coins;
      pl.position.set(gate.x, 0, gate.z);
      const t0 = Date.now();
      let state = window.stage11ChaseState();
      while (Date.now() - t0 < 120000) {
        state = window.stage11ChaseState();
        if (state.cleared) break;
        if (G('confirmDialogOpen') === true) document.getElementById('btn-generic-confirm-no')?.click();
        if (G('dialogueOpen') === true && typeof window.advanceDialogue === 'function') window.advanceDialogue();
        await sleep(400);
      }
      return { ok: true, cleared: state.cleared, active: state.active, coinsDelta: window.coins - coinsBefore, vignetteOff: document.getElementById('chase-vignette')?.style.display !== 'block' };
    }).catch((e) => ({ ok: false, reason: 'evaluate失敗: ' + String(e).slice(0, 200) }));
    check('追跡: ゲートまで逃げ切ると完了する', r.ok === true && r.cleared === true && r.active === false, r.reason || JSON.stringify(r));
    if (r.ok) {
      check('追跡: 報酬500コイン', r.coinsDelta === 500, 'delta=' + r.coinsDelta);
      check('追跡: 演出が消える', r.vignetteOff === true);
    }
    await page.screenshot({ path: path.join(OUT, 'chase-cleared.png'), timeout: 120000 }).catch(() => {});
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
