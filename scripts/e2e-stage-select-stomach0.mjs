#!/usr/bin/env node
/* ステージ選択の胃袋0表示検証 (2026/12/11)
   胃袋(stamina)0のセーブでステージ選択を開き、
   「胃袋が空っぽ。出発を押すと非常食の案内が出るよ」(#stage-depart-stomach-note)と
   出発ボタンの薄表示(.stomach-empty)が出ること、出発ボタンが押せて
   非常食の流れに入ることを確認する。
   使い方: npm run build のあと node scripts/e2e-stage-select-stomach0.mjs */
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'stage-select-stomach0');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8989;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;

// 胃袋0のセーブを作る(stamina=0、回復tickは現在時刻にして自然回復で戻らないようにする)
// 注意: localStorage へは内側のセーブJSON文字列をそのまま入れる(外側の包みごと入れると
// ゲームが stamina 等を読めず初期値になる。2026/12/11 検証で確認)
const rawSave = JSON.parse(fs.readFileSync(path.join(root, '..', 'playthrough-run', 'save-ending.json'), 'utf8'));
const inner = typeof rawSave.capture_rpg_save_v1 === 'string' ? JSON.parse(rawSave.capture_rpg_save_v1) : rawSave.capture_rpg_save_v1;
const staminaBefore = inner.stamina;
inner.stamina = 0;
inner.lastStaminaTick = Date.now();
const SAVE0 = JSON.stringify(inner);

const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/index.html`;

let passed = 0, failed = 0;
const LOG_FILE = path.join(OUT, 'check-progress.log');
fs.writeFileSync(LOG_FILE, '');
function logLine(s) { console.log(s); try { fs.appendFileSync(LOG_FILE, s + '\n'); } catch (e) {} }
function check(name, ok, detail) {
  if (ok) { passed++; logLine('  [PASS] ' + name); }
  else { failed++; logLine('  [FAIL] ' + name + (detail ? ' — ' + detail : '')); }
}
function note(s) { logLine('  [note] ' + s); }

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
  note(`セーブの stamina: ${staminaBefore} -> 0 に書き換え`);
  browser = await chromium.launch({
    executablePath: CHROME,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'],
  });
  const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => logLine('[pageerror] ' + String(e).slice(0, 240)));
  page.on('crash', () => logLine('[crash] renderer crashed'));
  await page.route('https://fonts.googleapis.com/**', (r) => r.abort()).catch(() => {});
  await page.route('https://fonts.gstatic.com/**', (r) => r.abort()).catch(() => {});
  await page.addInitScript((save) => {
    try {
      localStorage.setItem('capture_rpg_save_v1', save);
      localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({
        renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 0,
      }));
    } catch (e) { /* noop */ }
    try {
      Object.defineProperty(navigator, 'serviceWorker', {
        value: {
          register: () => Promise.resolve({ update: () => Promise.resolve(), addEventListener: () => {} }),
          addEventListener: () => {},
          controller: null,
        },
      });
    } catch (e) { /* noop */ }
  }, SAVE0);
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const evSafe = async (fn, arg) => { try { return await page.evaluate(fn, arg); } catch (e) { return null; } };
  const shot = async (name) => {
    try {
      await page.screenshot({ path: path.join(OUT, name), timeout: 120000, animations: 'disabled' });
      logLine('  [shot] ' + name);
      return true;
    } catch (e) { logLine('  [shot-fail] ' + name + ': ' + String(e).slice(0, 140)); return false; }
  };

  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForFunction(
    () => typeof window.isGameFullyLoaded === 'function' && window.isGameFullyLoaded(),
    null, { timeout: 900000, polling: 500 },
  );
  logLine('loaded');
  await page.waitForFunction(() => {
    const b = document.getElementById('btn-title-continue');
    return b && !b.disabled;
  }, null, { timeout: 300000, polling: 500 });
  await ev(() => document.getElementById('btn-title-continue')?.click());
  await sleep(4000);
  await evSafe(() => {
    try {
      if (typeof dialogueQueue !== 'undefined') dialogueQueue.length = 0;
      if (typeof dialogueOnComplete !== 'undefined') dialogueOnComplete = null;
      if (typeof advanceDialogue === 'function') advanceDialogue();
    } catch (e) { /* noop */ }
    document.querySelectorAll('.modal-overlay, .game-modal').forEach((el) => {
      if (el instanceof HTMLElement) el.style.display = 'none';
    });
  });
  await sleep(1000);

  const staminaNow = await evSafe(() => (typeof stamina !== 'undefined' ? stamina : null));
  const partyInfo = await evSafe(() => (typeof window.getAllFighters === 'function')
    ? window.getAllFighters().map((f) => ({ name: f.name || f.typeRef?.name || '?', level: f.level }))
    : null);
  note('読み込み後の stamina: ' + staminaNow + ' / パーティ: ' + JSON.stringify(partyInfo));
  check('胃袋0で読み込まれている', staminaNow === 0, 'stamina=' + staminaNow);
  check('終了セーブのパーティが読み込まれている', !!(partyInfo && partyInfo.length >= 3), JSON.stringify(partyInfo));

  /* ===== ステージ選択を開いてステージを選ぶ ===== */
  await ev(() => { if (typeof openStageSelectScreen === 'function') openStageSelectScreen(); });
  await sleep(1500);
  await ev(() => {
    const st = (typeof STAGES !== 'undefined') ? STAGES.find((s) => s.no === 5) : null;
    if (st && typeof selectStage === 'function') selectStage(st, null);
  });
  await sleep(1500);
  // 終了セーブでは未読の物語会話が割り込むことがある。撮影と出発クリックの前に会話を流し切る
  // (会話中は胃袋0案内が重ならない仕様のため、会話が開いたままだと確認が出ない)
  const drained = await ev(async () => {
    const sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    const lines = [];
    let lastText = '';
    let stable = 0;
    const t0 = Date.now();
    while (Date.now() - t0 < 300000) {
      if (G('confirmDialogOpen') === true) { document.getElementById('btn-generic-confirm-no')?.click(); await sleep2(400); continue; }
      if (G('dialogueOpen') !== true) return { drained: true, lines };
      const box = document.getElementById('dialogue-box');
      const txt = box ? (box.innerText || '').replace(/\s+/g, ' ').slice(0, 240) : '';
      if (txt === lastText) stable++; else { stable = 0; lastText = txt; }
      if (stable >= 2) {
        if (txt && !lines.includes(txt)) lines.push(txt);
        if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
        stable = 0; lastText = '';
        await sleep2(300);
      } else await sleep2(250);
    }
    return { drained: false, lines };
  }).catch((e) => ({ drained: false, reason: String(e).slice(0, 160) }));
  note('会話の流し切り: ' + JSON.stringify(drained));
  await sleep(800);

  const ui = await evSafe(() => {
    const noteEl = document.getElementById('stage-depart-stomach-note');
    const btn = document.getElementById('btn-depart');
    const cs = btn ? getComputedStyle(btn) : null;
    return {
      stamina: (typeof stamina !== 'undefined' ? stamina : null),
      noteDisplay: noteEl ? noteEl.style.display : null,
      noteVisible: noteEl ? noteEl.getClientRects().length > 0 : false,
      noteText: noteEl ? noteEl.textContent : '',
      btnExists: !!btn,
      btnDisabled: btn ? btn.disabled : null,
      btnClass: btn ? btn.className : '',
      btnOpacity: cs ? cs.opacity : null,
      btnFilter: cs ? cs.filter : null,
      btnText: btn ? (btn.textContent || '').replace(/\s+/g, ' ').trim() : '',
    };
  });
  note('ステージ選択UI: ' + JSON.stringify(ui));
  check('胃袋0の案内文が表示される', !!(ui && ui.noteVisible && ui.noteText.includes('胃袋が空っぽ。出発を押すと非常食の案内が出るよ')), JSON.stringify(ui));
  check('出発ボタンに薄表示クラスが付く', !!(ui && ui.btnClass.includes('stomach-empty')), ui && ui.btnClass);
  check('出発ボタンが薄く表示される(opacity<1)', !!(ui && parseFloat(ui.btnOpacity) < 1), 'opacity=' + (ui && ui.btnOpacity) + ' filter=' + (ui && ui.btnFilter));
  check('出発ボタン自体は押せる(disabledでない)', !!(ui && ui.btnExists && ui.btnDisabled === false), JSON.stringify(ui));
  // 右パネルはスクロールするので、出発ボタンと案内文が見える位置へ寄せてから撮る
  await evSafe(() => { document.getElementById('btn-depart')?.scrollIntoView({ block: 'center' }); });
  await sleep(700);
  await shot('01-stage-select-stomach0.png');

  /* ===== 出発を押す → 非常食の流れに入る ===== */
  await ev(() => document.getElementById('btn-depart')?.click());
  const flow = await ev(async () => {
    const sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    const confirmMsg = () => document.getElementById('generic-confirm-message')?.textContent || '';
    const seen = [];
    // 1つ目の確認(冷蔵庫の仲間を食べる案内、または非常食の購入確認)を待つ
    const waitConfirm = async (budgetMs) => {
      const t0 = Date.now();
      while (Date.now() - t0 < budgetMs) {
        if (G('confirmDialogOpen') === true) return confirmMsg();
        if (G('dialogueOpen') === true && typeof window.advanceDialogue === 'function') { window.advanceDialogue(); await sleep2(300); continue; }
        await sleep2(300);
      }
      return null;
    };
    const first = await waitConfirm(180000);
    if (first) seen.push(first);
    let second = null;
    if (first && first.includes('冷蔵庫')) {
      document.getElementById('btn-generic-confirm-no')?.click();
      second = await waitConfirm(120000);
      if (second) seen.push(second);
    }
    return {
      first,
      second,
      seen,
      confirmOpen: G('confirmDialogOpen') === true,
      inStage: G('currentStageNo') != null && !!window.player && !G('islandPlayer'),
      stageNo: G('currentStageNo'),
      stamina: G('stamina'),
    };
  }).catch((e) => ({ reason: String(e).slice(0, 200) }));
  note('非常食の流れ: ' + JSON.stringify(flow));
  await shot('02-emergency-food-flow.png');
  check('出発を押すと胃袋0の案内確認が出る', !!(flow && flow.first), JSON.stringify(flow));
  check('非常食の購入確認(300コイン)まで進む',
    !!(flow && ((flow.second || '').includes('非常食') || (flow.first || '').includes('非常食')) && (flow.seen || []).some((t) => t.includes('300コイン'))),
    JSON.stringify(flow));
  check('確認の間はステージへ入っていない', !!(flow && flow.inStage === false), JSON.stringify(flow));

  // 確認を「いいえ」で閉じて後始末(非常食は買わない)
  await evSafe(() => { document.getElementById('btn-generic-confirm-no')?.click(); });
  await sleep(800);
  const after = await evSafe(() => {
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    return { confirmOpen: G('confirmDialogOpen') === true, stamina: G('stamina') };
  });
  note('後始末後: ' + JSON.stringify(after));

  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify({ passed, failed }, null, 2));
  logLine(`結果: ${passed} passed, ${failed} failed`);
} catch (e) {
  logLine('[fatal] ' + String(e && e.stack || e).slice(0, 1200));
  failed++;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
process.exit(failed > 0 ? 1 : 0);
