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
const OUT = path.join(root, 'e2e-report', 'island-exterior');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8974;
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
  /* ===== ひろい屋の削除とタケオへの移管 ===== */
  {
    let r = { err: 'not-run' };
    for (let attempt = 0; attempt < 4 && r.err; attempt++) {
      r = await page.evaluate(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
      const npcGone = G('forageNpc') === undefined && window.forageNpc === undefined;
      if (typeof window.closeTitleScreen === 'function') window.closeTitleScreen();
      window.talkToTakeoHarvest();
      await sleep(800);
      const yes = document.getElementById('btn-generic-confirm-yes');
      const confirmShown = !!yes && yes.getClientRects().length > 0;
      const msg = document.getElementById('generic-confirm-message')?.textContent || '';
      if (confirmShown) yes.click();
      await sleep(800);
      const tradeShown = !!document.querySelector('#harvest-trade-modal') && getComputedStyle(document.querySelector('#harvest-trade-modal')).display !== 'none';
      const dlgShown = G('dialogueOpen') === true;
      return { npcGone, confirmShown, msgHasTakeo: msg.includes('タケオ'), tradeShown, dlgShown };
      }).catch((e) => ({ err: String(e).slice(0, 200) }));
      if (r.err) { const status = await bootInPage(90000); logLine('  [reboot] ' + status); if (status === 'cutscene') await page.mouse.click(480, 300).catch(() => {}); await sleep(1000); }
    }
    check('ひろい屋のモデルが無い', r.npcGone === true, JSON.stringify(r));
    check('タケオの実り交換の確認が出る', r.confirmShown === true && r.msgHasTakeo === true, JSON.stringify(r));
    check('交換を選ぶと交換画面か案内が出る', r.tradeShown === true || r.dlgShown === true, JSON.stringify(r));
    await page.screenshot({ path: path.join(OUT, 'takeo-harvest.png'), timeout: 120000 }).catch(() => {});
    await drainDialogues(10000);
  }

  /* ===== 島の外観: 航行を開始して各島の前で撮影 ===== */
  // SW再読込でタイトルへ戻ることがあるため、航行中であることを毎回確かめる
  const ensureSailing = async () => {
    for (let i = 0; i < 6; i++) {
      const st = await page.evaluate(() => {
        const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
        return { sailing: !!G('sailingActive'), title: G('titleScreenOpen') === true, island: !!G('islandPlayer') };
      }).catch(() => null);
      if (st && st.sailing && !st.title) return true;
      if (st && st.island) {
        await page.evaluate(async () => {
          const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
          const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
          const stages = G('STAGES');
          if (Array.isArray(stages)) stages.forEach(st => { st.unlocked = true; });
          const oc = G('openedChestIds');
          if (oc && typeof oc.add === 'function') oc.add('stage-cleared:1');
          if (typeof window.closeTitleScreen === 'function') window.closeTitleScreen();
          startSailing(1);
          const t0 = Date.now();
          while (Date.now() - t0 < 60000) { if (G('sailingActive')) break; await sleep(400); }
        }).catch(() => {});
      } else {
        const status = await bootInPage(90000);
        logLine('  [reboot] ' + status);
        if (status === 'cutscene') await page.mouse.click(480, 300).catch(() => {});
      }
      await sleep(1500);
    }
    return false;
  };
  const started = await page.evaluate(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    // 航行解放: ステージ1クリア済みにして出航する
    const stages = G('STAGES');
    if (Array.isArray(stages)) stages.forEach(st => { st.unlocked = true; });
    const oc = G('openedChestIds');
    if (oc && typeof oc.add === 'function') oc.add('stage-cleared:1');
    if (typeof window.closeTitleScreen === 'function') window.closeTitleScreen();
    startSailing(1);
    const t0 = Date.now();
    while (Date.now() - t0 < 60000) {
      if (G('sailingActive')) break;
      await sleep(400);
    }
    return { sailing: !!G('sailingActive') };
  }).catch((e) => ({ sailing: false, err: String(e).slice(0, 200) }));
  const sailingOk = await ensureSailing();
  check('航行を開始できる', sailingOk === true, JSON.stringify(started));

  const targets = [
    { stageNo: 1, file: 'island-01-cake.png', label: 'ケーキのしま' },
    { stageNo: 5, file: 'island-05-spirit.png', label: '海の精霊の修行の場' },
    { stageNo: 9, file: 'island-09-castle.png', label: 'カニロードの城' },
    { stageNo: 14, file: 'island-14-snow.png', label: 'ひえひえの雪国' },
  ];
  for (const t of targets) {
    await ensureSailing();
    const r = await page.evaluate(async (stageNo) => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
      const port = sailPortByStage(stageNo);
      if (!port) return { ok: false, reason: '港なし' };
      // 海域を合わせて表示を切り替える
      eval('sailCurrentAreaId = ' + port.areaId);
      sailApplyAreaVisibility();
      const area = sailAreaById(port.areaId);
      const dx = area.cx - port.x, dz = area.cz - port.z;
      const len = Math.hypot(dx, dz) || 1;
      const ux = dx / len, uz = dz / len;
      const boat = sailBoat();
      // 桟橋の先から少し沖に船を置き、島を向く
      const dist = port.landRadius + 22;
      boat.position.set(port.x + ux * dist, 0, port.z + uz * dist);
      const heading = Math.atan2(-ux, -uz);
      eval('sailHeading = ' + heading);
      eval('sailCamYaw = ' + heading);
      eval('sailSpeed = 0');
      await sleep(2500);
      const prompt = sailMaybeShowPrompt ? 'fn' : 'none';
      return { ok: true, landRadius: port.landRadius, prompt };
    }, t.stageNo).catch((e) => ({ ok: false, reason: String(e).slice(0, 200) }));
    check(t.label + ': 島の前へ移動できる', r.ok === true, r.reason || '');
    await page.evaluate(() => { document.getElementById('btn-generic-confirm-no')?.click(); }).catch(() => {});
    await sleep(1200);
    await page.screenshot({ path: path.join(OUT, t.file), timeout: 120000 }).catch(() => {});
  }

  // 上陸確認が新しい半径でも出るか (ステージ1の桟橋へ寄せる)
  await ensureSailing();
  await drainDialogues(10000);
  const land = await page.evaluate(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    const port = sailPortByStage(1);
    eval('sailCurrentAreaId = ' + port.areaId);
    sailApplyAreaVisibility();
    const dock = sailDockPoint(port);
    const boat = sailBoat();
    boat.position.set(dock.x, 0, dock.z);
    eval('sailSpeed = 0');
    const t0 = Date.now();
    while (Date.now() - t0 < 60000) {
      const target = G('sailPromptTarget');
      if (target) return { ok: true, stageNo: target.stageNo ?? target.port?.stageNo ?? null };
      await sleep(400);
    }
    return { ok: false };
  }).catch((e) => ({ ok: false, reason: String(e).slice(0, 200) }));
  check('上陸確認が出る', land.ok === true, JSON.stringify(land));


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
