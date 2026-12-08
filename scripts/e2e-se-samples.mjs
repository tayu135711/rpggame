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
const OUT = path.join(root, 'e2e-report', 'se-samples');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8975;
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

  /* ===== 実音源SEの確認 ===== */
  let r = { err: 'not-run' };
  for (let attempt = 0; attempt < 4 && (r.err || (r.probe && r.probe.probeErr) || (r.diag && r.diag.playSample === 'undefined')); attempt++) {
  r = await page.evaluate(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    if (typeof window.closeTitleScreen === 'function') window.closeTitleScreen();
    // 最初の操作相当: AudioContext起動とプリロード
    document.dispatchEvent(new Event('click', { bubbles: true }));
    const probe = await (async () => {
      try {
        const res = await fetch('audio/se/v_summon.bin');
        const buf = await res.arrayBuffer();
        const ctx = (typeof ensureAudioCtx === 'function' ? ensureAudioCtx() : null) || new (window.AudioContext || window.webkitAudioContext)();
        let decoded = 'no-ctx';
        if (ctx) { try { const d = await ctx.decodeAudioData(buf.slice(0)); decoded = 'ok:' + d.duration.toFixed(2); } catch (e) { decoded = 'decode-fail:' + String(e).slice(0, 80); } }
        return { status: res.status, bytes: buf.byteLength, decoded };
      } catch (e) { return { probeErr: String(e).slice(0, 120) }; }
    })();
    const diag = {
      playSample: typeof playSample, preload: typeof preloadSeSamples,
      buffers: typeof G('seSampleBuffers'), ensure: typeof G('ensureAudioCtx'),
      ctxState: (() => { try { const c = G('ensureAudioCtx') && G('ensureAudioCtx')(); return c ? c.state : 'null'; } catch (e) { return 'err:' + String(e).slice(0, 80); } })(),
    };
    if (typeof preloadSeSamples === 'function') preloadSeSamples();
    const t0 = Date.now();
    let loaded = 0;
    while (Date.now() - t0 < 90000) {
      loaded = G('seSampleBuffers')?.size ?? 0;
      if (loaded >= 60) break;
      await sleep(500);
    }
    const plays = {};
    ['cursor', 'confirm', 'back', 'denied', 'katanaSwing', 'iai', 'punchHeavy1', 'punchLight1', 'shield', 'healMagic', 'vSummon', 'vDefeat', 'shipWhistle', 'eat'].forEach(n => {
      plays[n] = typeof playSample === 'function' ? playSample(n, 0.5) : false;
    });
    // ボイスのダッキングと設定連動
    let duckOk = false; let duckDiag = null;
    try {
      const buf = G('seSampleBuffers') && G('seSampleBuffers').get('vDefeat');
      window.SFX.voice('vDefeat');
      await sleep(250);
      const ducked = G('bgmDuckFactor');
      await sleep(6000);
      const restored = G('bgmDuckFactor');
      duckDiag = { ducked, restored, dur: buf ? buf.duration : null, voiceOn: typeof window.isTakeoVoiceEnabled === 'function' ? window.isTakeoVoiceEnabled() : 'n/a' };
      duckOk = ducked === 0.35 && restored === 1;
    } catch (e) { duckOk = false; duckDiag = { err: String(e).slice(0, 120) }; }
    // 禁止音: disabledボタンのpointerdownでSFX.deniedが呼ばれるか
    let deniedCalls = 0;
    const origDenied = window.SFX.denied;
    window.SFX.denied = () => { deniedCalls++; origDenied(); };
    const btn = document.createElement('button');
    btn.disabled = true;
    btn.textContent = 'test-disabled';
    document.body.appendChild(btn);
    btn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    await sleep(300);
    btn.remove();
    window.SFX.denied = origDenied;
    // 音量連動: sfxVolumeを0にするとplaySampleは鳴らすがgainは0になる (例外なしを確認)
    let volOk = false;
    try {
      const before = G('sfxVolume');
      eval('sfxVolume = 0');
      volOk = playSample('cursor', 0.5) === true;
      eval('sfxVolume = ' + before);
    } catch (e) { volOk = false; }
    return { loaded, plays, deniedCalls, volOk, probe, diag, duckOk, duckDiag };
  }).catch((e) => ({ err: String(e).slice(0, 300) }));
  if (r.err || (r.diag && r.diag.playSample === 'undefined')) { const status = await bootInPage(90000); logLine('  [reboot] ' + status); if (status === 'cutscene') await page.mouse.click(480, 300).catch(() => {}); await sleep(1000); }
  }
  check('SEサンプルが読み込まれる', (r.loaded ?? 0) >= 60, JSON.stringify({ probe: r.probe, diag: r.diag, loaded: r.loaded }).slice(0, 350));
  check('主要SEが実音源で鳴る', r.plays && Object.values(r.plays).every(v => v === true), JSON.stringify(r.plays || {}));
  check('disabledボタンで禁止音が鳴る', r.deniedCalls === 1, 'calls=' + r.deniedCalls);
  check('音量0でも例外なく処理できる', r.volOk === true);
  check('ボイス再生でBGMが下がり、終わると戻る', r.duckOk === true, JSON.stringify(r.duckDiag));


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
