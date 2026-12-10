// 戦闘リタイアボタンの配置計測 (2026/12/10 追加: コマンド欄から離した配置の実測)
// 使い方: npm run build のあと node scripts/verify-retire-placement.mjs
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'battle-retire-placement');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8979;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/`;

let passed = 0, failed = 0;
const LOG_FILE = path.join(OUT, 'verify.log');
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
  let page = null;
  const launchPage = async (viewport) => {
    if (browser) { await browser.close().catch(() => {}); browser = null; }
    browser = await chromium.launch({
      executablePath: CHROME,
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'],
    });
    const ctx = await browser.newContext({ viewport, serviceWorkers: 'block', deviceScaleFactor: 0.5 });
    page = await ctx.newPage();
    await page.route('**/*.mp3', (route) => route.abort());
    await page.route('**/*.{png,jpg,jpeg,webp}', (route) => route.abort());
    await page.route('https://fonts.googleapis.com/**', (r) => r.abort()).catch(() => {});
    await page.route('https://fonts.gstatic.com/**', (r) => r.abort()).catch(() => {});
    // クラウドセーブの取り込みリロードで文脈が壊れるのを防ぐ(オフライン扱いで進める)
    await page.route('**kuutabi-backend.onrender.com/**', (r) => r.abort()).catch(() => {});
    page.on('pageerror', (e) => logLine('[pageerror] ' + String(e).slice(0, 300)));
    page.on('crash', () => logLine('[pagecrash] renderer crashed'));
    page.on('framenavigated', (f) => { if (f === page.mainFrame()) logLine('[nav] ' + f.url()); });
    page.on('console', (m) => { if (m.type() === 'error') logLine('[console] ' + m.text().slice(0, 200)); });
    await page.addInitScript(() => {
      try {
        localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({
          renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 0,
        }));
      } catch (e) { /* noop */ }
    });
    // ステージ5解放済みセーブを入れる(協力・対戦の解放ゲートを通すため)
    try {
      const saveJson = fs.readFileSync(path.join(root, '..', 'stage5-save.json'), 'utf8');
      await page.addInitScript((json) => {
        try { localStorage.setItem('capture_rpg_save_v1', json); } catch (e) { /* noop */ }
      }, saveJson);
    } catch (e) { logLine('[save] stage5-save.json を読めない: ' + String(e).slice(0, 120)); }
    return page;
  };
  // evaluate は文脈破壊(リロード等)で落ちても null を返して続行する
  const ev = (fn, arg) => page.evaluate(fn, arg).catch(() => null);
  let cdpSession = null;
  const shot = async (name) => {
    try {
      if (!cdpSession) cdpSession = await page.context().newCDPSession(page);
      let res = await Promise.race([
        cdpSession.send('Page.captureScreenshot', { format: 'png', fromSurface: true }),
        sleep(45000).then(() => null),
      ]);
      if (!res || !res.data) {
        res = await Promise.race([
          cdpSession.send('Page.captureScreenshot', { format: 'png', fromSurface: false }),
          sleep(45000).then(() => null),
        ]);
      }
      if (!res || !res.data) { logLine('  [shot-fail] ' + name + ' timeout'); return; }
      fs.writeFileSync(path.join(OUT, name), Buffer.from(res.data, 'base64'));
      logLine('  [shot] ' + name);
    } catch (e) {
      logLine('  [shot-fail] ' + name + ' ' + String(e).slice(0, 120));
    }
  };

  const bootInPage = (budgetMs) => page.evaluate(async (budget) => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const t0 = Date.now();
    const g = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    const state = () => {
      const tap = document.getElementById('title-tap-start');
      const o = document.getElementById('island-overlay');
      const cut = g('openingCutscenePlaying');
      const dlg = g('dialogueOpen');
      const cont = document.getElementById('btn-title-continue');
      return {
        confirm: window.confirmDialogOpen === true,
        appearance: document.getElementById('appearance-modal')?.classList.contains('show'),
        notice: document.getElementById('daily-notice-modal')?.classList.contains('show'),
        titleBtn: !!document.getElementById('btn-title-new'),
        contVisible: !!cont && cont.getClientRects().length > 0,
        tapVisible: !!tap && tap.getClientRects().length > 0 && getComputedStyle(tap).display !== 'none',
        menuOpen: document.getElementById('title-screen')?.classList.contains('title-menu-open') || document.querySelector('.title-menu-open') !== null,
        cut: cut === undefined ? null : cut,
        dlg: dlg === undefined ? false : dlg,
        island: !!g('islandPlayer') && !document.body.classList.contains('title-screen-active'),
        overlay: !!o && o.style.display !== 'none',
        battle: !!g('battleState'),
        nameModal: (() => { const el = document.getElementById('name-input-modal'); return !!el && (el.classList.contains('show') || getComputedStyle(el).display !== 'none'); })(),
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
      if (s.nameModal) {
        const inp = document.getElementById('name-input-field');
        if (inp) inp.value = 'テスト';
        document.getElementById('btn-name-input-ok')?.click();
        await sleep(500); continue;
      }
      if (s.appearance && !appearanceStarted) {
        const b = document.getElementById('btn-appearance-start');
        if (b) { b.click(); appearanceStarted = true; }
        await sleep(500); continue;
      }
      if (s.confirm) { document.getElementById('btn-generic-confirm-yes')?.click(); await sleep(500); continue; }
      if (s.notice) { document.getElementById('btn-daily-notice-ok')?.click(); await sleep(500); continue; }
      if (s.tapVisible && !s.menuOpen) { document.getElementById('title-tap-start')?.click(); await sleep(700); continue; }
      if (s.titleBtn && s.menuOpen) {
        // セーブがあれば「つづきから」、無ければ「はじめから」。
        // セーブがあるのに「つづきから」がまだ出ていない間は、ボタンの
        // 出し分け(main.ts の refreshTitleSaveButtons)を待つ(誤って新規開始しない)
        let hasSave = false;
        try { hasSave = !!localStorage.getItem('capture_rpg_save_v1'); } catch (e) { /* noop */ }
        if (s.contVisible) document.getElementById('btn-title-continue')?.click();
        else if (hasSave) { await sleep(700); continue; }
        else document.getElementById('btn-title-new')?.click();
        await sleep(700); continue;
      }
      if (s.cut) return 'cutscene';
      await sleep(700);
    }
  }, budgetMs).catch((e) => 'eval-error:' + String(e).slice(0, 120));

  const ensureIsland = async (viewport) => {
    const t0 = Date.now();
    for (;;) {
      if (Date.now() - t0 > 1800000) throw new Error('島で動けるようにならない');
      const status = await bootInPage(90000);
      logLine('  [boot] ' + status);
      if (status === 'island') {
        // クラウド取り込み等の一度きりのリロードを吸収する
        await sleep(8000);
        const quick = await ev(() => {
          const g = (n) => { try { return eval(n); } catch (e) { return undefined; } };
          const o = document.getElementById('island-overlay');
          return !!g('islandPlayer') && !!o && o.style.display !== 'none' && g('dialogueOpen') !== true;
        });
        logLine('  [boot] recheck quick=' + quick);
        if (quick === true) break;
        const again = await bootInPage(60000);
        logLine('  [boot] recheck ' + again);
        if (again === 'island') break;
        continue;
      }
      if (status === 'cutscene') await page.mouse.click(320, 200).catch(() => {});
      await sleep(500);
    }
    await ev(() => { const b = document.getElementById('btn-login-bonus-close'); if (b) b.click(); });
    if (viewport) { await page.setViewportSize(viewport).catch(() => {}); await sleep(1500); }
  };

  // 戦闘開始からコマンド選択までをページ内ループで進める(重い環境でも evaluate が詰まらない)
  const startBattleWait = async (kind) => {
    // 小さいevaluateを繰り返す(長いevaluateは高負荷時に返らなくなるため)
    for (let i = 0; i < 120; i++) {
      const st = await ev((kindArg) => {
        const g = (name) => { try { return eval(name); } catch (e) { return undefined; } };
        if (g('dialogueOpen') === true) {
          const b = document.querySelector('.dialogue-choice-btn') || document.querySelector('.quiz-option-btn');
          if (b) b.click(); else if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
          return 'dialogue';
        }
        const bs = g('battleState');
        if (!bs) {
          const types = g('ENEMY_TYPES');
          if (typeof g('startBattle') !== 'function' || !Array.isArray(types) || !types.length) {
            // 戦闘スクリプトはステージ入場で後読みされるため、ステージ1へ入って読み込ませる
            if (typeof window.reloadCurrentStage === 'function') { window.reloadCurrentStage(1); return 'stage-enter'; }
            return 'no-scripts';
          }
          const type = kindArg === 'boss'
            ? (types.find((t) => t && t.name === 'バースデーケーキ王') || types[0])
            : (types.find((t) => t && t.name === 'いちごスライム') || types[0]);
          const hp = kindArg === 'boss' ? 500 : 60;
          const e = { type, hp, maxHp: hp, alive: true, isBoss: kindArg === 'boss', mesh: null, atkDebuffMult: 1, atkDebuffTurns: 0, bound: false };
          if (window.storyFlags) { window.storyFlags.seenTakeoBattlePractice = true; window.storyFlags.seenTakeoFirstBattleAdvice = true; }
          if (typeof window.closeIslandOverlay === 'function') window.closeIslandOverlay();
          g('startBattle')(e);
          return 'started';
        }
        const b = document.getElementById('btn-normal-atk');
        if (b && b.getClientRects().length > 0 && !b.disabled) return 'ready';
        return 'waiting';
      }, kind);
      if (st === 'ready') return 'ready';
      if (i % 10 === 0) logLine('  [battle] ' + kind + ' ' + st);
      await sleep(1000);
    }
    return 'timeout';
  };

  const clickSel = (sel) => ev((s) => { document.querySelector(s)?.click(); return true; }, sel);

  const waitInPage = (fnSrc, budgetMs = 120000) => page.evaluate(async ({ src, budget }) => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const t0 = Date.now();
    const fn = eval(src);
    for (;;) {
      try { if (fn()) return true; } catch (e) { /* noop */ }
      if (Date.now() - t0 > budget) return false;
      await sleep(400);
    }
  }, { src: fnSrc, budget: budgetMs }).catch(() => false);


  const measureRetire = () => ev(() => {
    const b = document.getElementById('btn-battle-retire-cmd');
    const r = b?.getBoundingClientRect();
    const overlap = (a, c) => !!a && !!c && a.left < c.right && c.left < a.right && a.top < c.bottom && c.top < a.bottom;
    const cards = Array.from(document.querySelectorAll('.ally-card')).map((el) => el.getBoundingClientRect());
    const cmdIds = ['btn-normal-atk', 'btn-skill', 'btn-all-out', 'btn-magic-fork', 'btn-item', 'btn-defend', 'btn-capture', 'btn-run', 'btn-cmd-back'];
    const gapTo = (a, c) => {
      if (!a || !c) return null;
      const dx = Math.max(c.left - a.right, a.left - c.right, 0);
      const dy = Math.max(c.top - a.bottom, a.top - c.bottom, 0);
      return Math.round(Math.hypot(dx, dy));
    };
    const cmdRects = cmdIds.map((id) => {
      const el = document.getElementById(id);
      const cr = el?.getBoundingClientRect();
      return { id, rect: cr && cr.width > 0 && cr.height > 0 ? cr : null };
    }).filter((x) => x.rect);
    const gaps = cmdRects.map((x) => ({ id: x.id, gap: gapTo(r, x.rect) }));
    const actions = document.getElementById('battle-actions');
    const actionsRect = actions?.getBoundingClientRect();
    const status = document.getElementById('battle-action-status')?.getBoundingClientRect();
    const menuBtn = document.getElementById('battle-menu-button')?.getBoundingClientRect();
    const elementAtCenter = (() => {
      if (!r) return null;
      const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return el ? (el.id || el.className || el.tagName) : null;
    })();
    return {
      visible: !!r && r.width > 0 && r.height > 0,
      disabled: !!b?.disabled,
      inViewport: !!r && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
      outsideActions: !!b && !!actions && !actions.contains(b),
      overlapsCommand: cmdRects.some((x) => overlap(r, x.rect)),
      overlapsCard: cards.some((c) => overlap(r, c)),
      overlapsStatus: overlap(r, status),
      overlapsMenuBtn: overlap(r, menuBtn),
      minGapToCommand: gaps.length ? Math.min(...gaps.map((g) => g.gap)) : null,
      gaps,
      retireCenterX: r ? Math.round(r.left + r.width / 2) : null,
      actionsLeft: actionsRect ? Math.round(actionsRect.left) : null,
      viewportW: innerWidth,
      viewportH: innerHeight,
      centerHit: elementAtCenter,
      rect: r ? { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } : null,
      actionsRect: actionsRect ? { x: Math.round(actionsRect.x), y: Math.round(actionsRect.y), w: Math.round(actionsRect.width), h: Math.round(actionsRect.height) } : null,
    };
  });

  const measureAt = async (label, viewport) => {
    await page.setViewportSize(viewport).catch(() => {});
    await sleep(1500);
    for (let i = 0; i < 60; i++) {
      const en = await ev(() => { const b = document.getElementById('btn-battle-retire-cmd'); if (!b || b.disabled) return false; const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
      if (en) break;
      await sleep(1000);
    }
    const m = await measureRetire();
    logLine('  measure[' + label + ']: ' + JSON.stringify(m));
    check(label + ': リタイアが見えて押せる', m?.visible && !m.disabled);
    check(label + ': リタイアが画面内にある', m?.inViewport === true);
    check(label + ': リタイアはコマンド欄の外にある', m?.outsideActions === true);
    check(label + ': リタイアがコマンドボタン・味方カード・ステータス帯・メニューボタンと重ならない',
      m?.overlapsCommand === false && m?.overlapsCard === false && m?.overlapsStatus === false && m?.overlapsMenuBtn === false);
    check(label + ': リタイアとコマンドボタンの最短距離が100px以上ある', typeof m?.minGapToCommand === 'number' && m.minGapToCommand >= 100, 'minGap=' + m?.minGapToCommand);
    check(label + ': リタイアは画面左側・コマンド欄は右側にある', m?.retireCenterX < m?.viewportW / 2 && m?.actionsLeft > m?.viewportW / 2);
    check(label + ': リタイアの中心がボタン自身に当たる(覆われていない)', typeof m?.centerHit === 'string' && (m.centerHit.includes('btn-battle-retire-cmd') || m.centerHit.includes('cmd-icon') || m.centerHit.includes('SPAN')), 'centerHit=' + m?.centerHit);
    await shot('retire-placement-' + label + '.png');
    return m;
  };

  await launchPage({ width: 640, height: 400 });
  for (let attempt = 0; attempt < 3; attempt++) {
    try { await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 }); break; }
    catch (e) { if (attempt === 2) throw e; await sleep(3000); }
  }
  await ensureIsland({ width: 1280, height: 720 });
  logLine('島に到達');
  const startBattleRetry = async (kind) => {
    for (let i = 0; i < 3; i++) {
      const st = await startBattleWait(kind);
      logLine('  [battle] ' + st);
      if (st === 'ready') return st;
      await ensureIsland(null).catch(() => {});
    }
    return 'failed';
  };
  const st1 = await startBattleRetry('normal');
  check('通常戦闘が始まりコマンド選択になる', st1 === 'ready');
  await measureAt('pc1280x720', { width: 1280, height: 720 });
  await measureAt('sp844x390', { width: 844, height: 390 });
  await measureAt('sp915x412', { width: 915, height: 412 });

  logLine(`\n結果: ${passed} passed / ${failed} failed`);
} catch (err) {
  logLine('[FATAL] ' + String(err && err.stack || err).slice(0, 1000));
  failed++;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
process.exit(failed ? 1 : 0);
