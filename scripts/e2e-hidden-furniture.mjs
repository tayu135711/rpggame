// 隠し家具5種 (2026/12/14 追加) 確認
//   ステージ13〜17の隠し報酬家具が定義・付与・モデル生成でき、島に並べて見えることを実ブラウザで確認する。
// 使い方: npm run build のあと node scripts/e2e-hidden-furniture.mjs
// 証拠は e2e-report/hidden-furniture/ に残る。
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'hidden-furniture');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8991;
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
      const r = await Promise.race([
        cdp.send('Page.captureScreenshot', { format: 'png' }),
        sleep(30000).then(() => { throw new Error('capture timeout'); }),
      ]);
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
  await drainDialogues(20000);
  // 家具定義が読み込まれるまで待つ(島到達直後は未読み込みのことがある)
  for (let i = 0; i < 60; i++) {
    const n = await safeEv(() => (window.DECORATION_ITEM_DEFS || []).length);
    if (n === 39) break;
    await sleep(1000);
  }

  const KEYS = ['yakiimostall', 'kakigorimachine', 'hoshigakinoren', 'ameitotrolley', 'hakkoukame'];
  const result = await safeEv((keys) => {
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    const defs = window.DECORATION_ITEM_DEFS || G('DECORATION_ITEM_DEFS') || [];
    const out = { total: defs.length, items: [] };
    for (const key of keys) {
      const def = defs.find((d) => d.key === key);
      const before = (typeof window.getDecorationOwnedCount === 'function') ? window.getDecorationOwnedCount(key) : -1;
      const granted = (typeof window.grantDecorationItem === 'function') ? window.grantDecorationItem(key, 1) : false;
      const after = (typeof window.getDecorationOwnedCount === 'function') ? window.getDecorationOwnedCount(key) : -1;
      let meshCount = 0, pointLights = 0;
      try {
        const model = def ? def.build() : null;
        if (model) model.traverse((o) => { if (o.isMesh) meshCount++; if (o.isPointLight) pointLights++; });
      } catch (e) { meshCount = -1; }
      out.items.push({
        key, label: def ? def.label : null, source: def ? def.source : null,
        effect: def ? def.effect : null, before, granted, after, meshCount, pointLights,
      });
    }
    const allKeys = defs.map((d) => d.key);
    out.totals = (typeof window.computeDecorationBonuses === 'function')
      ? window.computeDecorationBonuses(allKeys) : null;
    // 島に5種を並べて撮影する(プレイヤーの南側に一列)
    const scene = G('islandScene');
    const player = G('islandPlayer');
    out.placed = 0;
    if (scene && player) {
      const px = player.position.x, pz = player.position.z;
      keys.forEach((key, i) => {
        const def = defs.find((d) => d.key === key);
        if (!def) return;
        const model = def.build();
        model.position.set(px - 3.2 + i * 1.6, 0, pz - 3.0);
        scene.add(model);
        out.placed++;
      });
      out.player = { x: px, z: pz };
    }
    return out;
  }, KEYS);
  logLine('  [measure] ' + JSON.stringify(result));
  check('家具は39種', !!(result && result.total === 39), JSON.stringify(result && result.total));
  for (const item of (result ? result.items : [])) {
    check(`${item.label}(${item.key})は隠し家具で付与できモデルが作れる`,
      item.source === 'hidden' && item.granted === true && item.after === item.before + 1 && item.meshCount > 3,
      JSON.stringify(item));
  }
  check('全置き合計は上限内で HP+70/攻撃+11/MP+25',
    !!(result && result.totals && result.totals.hp === 70 && result.totals.atk === 11 && result.totals.mp === 25),
    JSON.stringify(result && result.totals));
  check('島に5種を並べられた', !!(result && result.placed === 5), JSON.stringify(result && result.placed));
  await safeEv((pos) => {
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    const player = G('islandPlayer');
    if (player && pos) player.position.set(pos.x, 0, pos.z + 5.5);
  }, result && result.player);
  await sleep(1500);
  await safeEv(() => {
    if (typeof window.closeTitleScreen === 'function') window.closeTitleScreen();
    if (typeof window.closeAllVisibleOverlays === 'function') window.closeAllVisibleOverlays();
    const tap = document.getElementById('title-tap-start');
    if (tap) tap.style.display = 'none';
    const title = document.getElementById('title-screen');
    if (title) title.style.display = 'none';
  });
  await sleep(2500);
  await shot('01-hidden-furniture.png');

  logLine(`\n結果: ${passed} passed, ${failed} failed`);
} catch (e) {
  logLine('[fatal] ' + String(e && e.stack || e).slice(0, 800));
  failed++;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
process.exit(failed ? 1 : 0);
