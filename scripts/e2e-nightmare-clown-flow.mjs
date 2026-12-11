#!/usr/bin/env node
/* 悪夢のポップコーンピエロ 通しフロー検証 (2026/12/11)
   ルーレット経由の確率を避け、実物の startNightmareClownStaging から
   幕→警告会話→追跡→捕獲戦闘→逃走→追跡再開→ゲート逃げ切り までを通す。
   使い方: npm run build のあと node scripts/e2e-nightmare-clown-flow.mjs */
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'nightmare-clown-flow');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8987;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
const SAVE = fs.readFileSync(path.join(root, '..', 'playthrough-run', 'save-ending.json'), 'utf8');
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/index.html`;

let passed = 0, failed = 0;
const LOG_FILE = path.join(OUT, 'check-progress.log');
fs.writeFileSync(LOG_FILE, '');

async function shot(page, file) {
  try {
    await page.evaluate(() => { document.querySelectorAll('canvas').forEach((c) => { c.style.visibility = 'hidden'; }); });
    await sleep(300);
    const cdp = await page.context().newCDPSession(page);
    let buf = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      const r = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      buf = Buffer.from(r.data, 'base64');
      if (buf.length > 8000) break;
      await sleep(1200);
    }
    fs.writeFileSync(file, buf);
    await page.evaluate(() => { document.querySelectorAll('canvas').forEach((c) => { c.style.visibility = ''; }); });
    return true;
  } catch (e) { console.log('[shot fail] ' + String(e).slice(0, 200)); return false; }
}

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
  }, SAVE);
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const evSafe = async (fn, arg) => { try { return await page.evaluate(fn, arg); } catch (e) { return null; } };
  const shot = async (name) => {
    try {
      await shot(page, path.join(OUT, name));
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

  /* ===== ステージ3の迷宮へ入る ===== */
  const entered = await ev(async () => {
    const sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    const drain = async (budgetMs) => {
      const t0 = Date.now();
      while (Date.now() - t0 < budgetMs) {
        const notice = document.getElementById('daily-notice-modal');
        if (notice && notice.classList.contains('show')) { document.getElementById('btn-daily-notice-ok')?.click(); await sleep2(250); continue; }
        const lb = document.getElementById('btn-login-bonus-close');
        if (lb && lb.getClientRects().length > 0) { lb.click(); await sleep2(250); continue; }
        if (G('confirmDialogOpen') === true) { document.getElementById('btn-generic-confirm-no')?.click(); await sleep2(250); continue; }
        if (G('dialogueOpen') === true) {
          const b = document.querySelector('.quiz-option-btn');
          if (b) b.click(); else if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
          await sleep2(200); continue;
        }
        return true;
      }
      return false;
    };
    const t0 = Date.now();
    while (Date.now() - t0 < 480000) {
      if (G('currentStageNo') === 3 && window.player && G('bossGate')) {
        const es = G('enemies'); if (Array.isArray(es)) es.length = 0;
        if (typeof window.closeTitleScreen === 'function') window.closeTitleScreen();
        if (typeof window.closeAllVisibleOverlays === 'function') window.closeAllVisibleOverlays();
        return { ok: true, mapMode: G('currentMapMode'), gateKind: G('bossGate')?.kind, floor: G('currentMazeFloor') };
      }
      if (G('islandPlayer')) {
        try { closeIslandOverlay(); } catch (e) {}
        try { reloadCurrentStage(3); } catch (e) {}
        await sleep2(2500);
        await drain(60000);
        continue;
      }
      await sleep2(500);
    }
    return { ok: false, stage: G('currentStageNo'), mapMode: G('currentMapMode'), hasGate: !!G('bossGate') };
  }).catch((e) => ({ ok: false, reason: String(e).slice(0, 200) }));
  check('ステージ3の迷宮に入った', entered.ok === true, JSON.stringify(entered));
  note('入場状態: ' + JSON.stringify(entered));
  if (!entered.ok) throw new Error('ステージに入れない');

  const pre = await evSafe(() => {
    // 戦闘実習(初回戦闘のチュートリアル)が走ると「にげる」が無効化されるため、
    // 実プレイで実習を終えた状態にしておく(e2e-chase-escape と同じ手当て)。
    // 終了セーブには実習済みフラグが無いため、ここで立てる。
    if (window.storyFlags) {
      window.storyFlags.seenTakeoBattlePractice = true;
      window.storyFlags.seenTakeoAdviceRun = true;
    }
    return {
    stagingFn: typeof startNightmareClownStaging,
    chaseStateFn: typeof window.nightmareClownChaseState,
    chase: window.nightmareClownChaseState ? window.nightmareClownChaseState() : null,
    curtainExists: !!document.getElementById('nightmare-curtain'),
    vignette: document.getElementById('chase-vignette')?.style.display,
    enemies: (typeof enemies !== 'undefined' && Array.isArray(enemies)) ? enemies.length : -1,
    };
  });
  note('事前状態: ' + JSON.stringify(pre));
  check('登場演出の入口関数がある', pre && pre.stagingFn === 'function' && pre.curtainExists === true);

  /* ===== 登場演出: 幕 → 警告会話 → 追跡開始 ===== */
  await ev(() => { startNightmareClownStaging(null); });
  let curtainSeen = null;
  {
    const t0 = Date.now();
    while (Date.now() - t0 < 30000) {
      const st = await evSafe(() => {
        const c = document.getElementById('nightmare-curtain');
        if (!c) return null;
        const cs = getComputedStyle(c);
        return { open: c.classList.contains('open'), opacity: cs.opacity, visibility: cs.visibility, text: (c.innerText || '').slice(0, 120), staging: window.nightmareStagingActive === true };
      });
      if (st && st.open) { curtainSeen = st; break; }
      await sleep(60);
    }
  }
  check('赤い幕が開く', !!curtainSeen, JSON.stringify(curtainSeen));
  if (curtainSeen) note('幕の状態: ' + JSON.stringify(curtainSeen));
  await shot('01-curtain.png');

  // 警告会話を読み進め、行を回収する(タイプライター表示が終わってから記録する)
  const dlgLines = [];
  {
    const t0 = Date.now();
    let lastText = '';
    let stableCount = 0;
    let shotDone = false;
    while (Date.now() - t0 < 240000) {
      const st = await evSafe(() => {
        const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
        const box = document.getElementById('dialogue-box');
        return {
          open: G('dialogueOpen') === true,
          text: box ? (box.innerText || '').replace(/\s+/g, ' ').slice(0, 240) : '',
          chase: window.nightmareClownChaseState ? window.nightmareClownChaseState() : null,
        };
      });
      if (!st) { await sleep(200); continue; }
      if (st.chase && st.chase.active) break;
      if (st.open) {
        if (st.text === lastText) stableCount++;
        else { stableCount = 0; lastText = st.text; }
        if (stableCount >= 2) {
          if (st.text && !dlgLines.includes(st.text)) dlgLines.push(st.text);
          if (!shotDone) { await shot('02-warning-dialogue.png'); shotDone = true; }
          await evSafe(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
          stableCount = 0; lastText = '';
          await sleep(300);
        } else {
          await sleep(250);
        }
      } else {
        await sleep(200);
      }
    }
  }
  note('警告会話の行: ' + JSON.stringify(dlgLines));
  check('仲間の警告会話が出る', dlgLines.some((t) => t.includes('サーカスの悪夢')), JSON.stringify(dlgLines));
  check('ピエロのセリフが出る', dlgLines.some((t) => t.includes('ボクと遊ぼうよ') || t.includes('ヒャハハ')), JSON.stringify(dlgLines));

  const chase0 = await evSafe(() => {
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    const es = G('enemies') || [];
    const clown = es.find((e) => e && e.isNightmareClown);
    return {
      state: window.nightmareClownChaseState(),
      vignette: document.getElementById('chase-vignette')?.style.display,
      clown: clown ? { name: clown.type?.name, hp: clown.hp, maxHp: clown.maxHp, alive: clown.alive, chaseEvent: clown.chaseEvent, fleeableEvent: clown.fleeableEvent, uncatchable: clown.type?.uncatchable, pos: clown.mesh ? { x: clown.mesh.position.x, z: clown.mesh.position.z } : null } : null,
      player: window.player ? { x: window.player.position.x, z: window.player.position.z } : null,
    };
  });
  note('追跡開始状態: ' + JSON.stringify(chase0));
  check('追跡が始まる', !!(chase0 && chase0.state.active && chase0.clown));
  check('追跡の画面端演出が出る', chase0 && chase0.vignette === 'block');
  check('ピエロは捕獲不可・逃走可の追跡敵', !!(chase0 && chase0.clown && chase0.clown.uncatchable === true && chase0.clown.fleeableEvent === true && chase0.clown.chaseEvent === true));
  await sleep(800);
  await shot('03-chase.png');

  /* ===== 追跡が近づく → 捕まって戦闘 ===== */
  const battle = await ev(async () => {
    const sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    const pl = window.player;
    const clownOf = () => (G('enemies') || []).find((e) => e && e.isNightmareClown);
    const dist = () => {
      const c = clownOf();
      return c && c.mesh ? Math.hypot(pl.position.x - c.mesh.position.x, pl.position.z - c.mesh.position.z) : -1;
    };
    const pathLen = () => {
      const c = clownOf();
      const grid = G('currentMazeGrid');
      if (!c || !c.mesh || !grid || typeof window.mazeFindPath !== 'function') return -1;
      const from = window.worldToCell(c.mesh.position.x, c.mesh.position.z);
      const to = window.worldToCell(pl.position.x, pl.position.z);
      return window.mazeFindPath(grid, from.r, from.c, to.r, to.c).length;
    };
    // 接近を測れるよう、プレイヤーをピエロから離れた場所へ移す
    let movedFar = false;
    {
      const grid = G('currentMazeGrid');
      const gate = G('bossGate');
      const c = clownOf();
      if (grid && c && c.mesh) {
        const startCell = window.worldToCell(pl.position.x, pl.position.z);
        const rows = grid.length, cols = grid[0].length;
        outer:
        for (let r2 = 0; r2 < rows; r2++) {
          for (let c2 = 0; c2 < cols; c2++) {
            const wx = window.cellToWorldX(c2), wz = window.cellToWorldZ(r2);
            if (Math.hypot(wx - c.mesh.position.x, wz - c.mesh.position.z) < 14) continue;
            if (gate && Math.hypot(wx - gate.x, wz - gate.z) < 6) continue;
            const p = window.mazeFindPath(grid, startCell.r, startCell.c, r2, c2);
            if (p.length >= 6) { pl.position.set(wx, 0, wz); movedFar = true; break outer; }
          }
        }
      }
    }
    const d0 = dist();
    const p0 = pathLen();
    let approached = false;
    let teleported = false;
    const t0 = Date.now();
    while (Date.now() - t0 < 300000) {
      if (G('battleState')) break;
      const pNow = pathLen();
      const dNow = dist();
      if ((pNow >= 0 && p0 >= 0 && pNow < p0) || (dNow >= 0 && d0 >= 0 && dNow < d0 - 1)) approached = true;
      if (Date.now() - t0 > 120000 && !teleported) {
        const c = clownOf();
        if (c && c.mesh) { pl.position.set(c.mesh.position.x + 0.5, 0, c.mesh.position.z); teleported = true; }
      }
      if (G('dialogueOpen') === true && typeof window.advanceDialogue === 'function') window.advanceDialogue();
      if (G('confirmDialogOpen') === true) document.getElementById('btn-generic-confirm-no')?.click();
      await sleep2(400);
    }
    const bs = G('battleState');
    return {
      started: !!bs,
      approached,
      teleported,
      movedFar,
      d0,
      p0,
      enemies: bs ? bs.enemies.map((e) => ({ name: e.type?.name, isNightmareClown: !!e.isNightmareClown, uncatchable: e.type?.uncatchable, hp: Math.round(e.hp), maxHp: Math.round(e.maxHp) })) : [],
    };
  }).catch((e) => ({ started: false, reason: String(e).slice(0, 200) }));
  note('戦闘開始: ' + JSON.stringify(battle));
  check('ピエロが近づいてくる', battle.approached === true || (battle.started === true && battle.teleported === false), `d0=${battle.d0} p0=${battle.p0} teleported=${battle.teleported}`);
  check('捕まると戦闘になる', battle.started === true && (battle.enemies || []).some((e) => e.isNightmareClown), JSON.stringify(battle.enemies || []));

  /* ===== 戦闘を進める: 主人公の番でUI確認+撮影、その後逃走 ===== */
  const drive = await ev(async () => {
    const sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    if (typeof window.getAllFighters === 'function') {
      window.getAllFighters().forEach((f) => { f.level = 99; f.hp = f.maxHp; });
    }
    let uiAtTrainer = null;
    let attempts = 0;
    let fled = false;
    const diag = [];
    const t0 = Date.now();
    let lastDiag = 0;
    while (Date.now() - t0 < 600000) {
      if (!G('battleState')) { fled = true; break; }
      if (typeof window.getAllFighters === 'function') {
        window.getAllFighters().forEach((f) => { if (f.hp < f.maxHp * 0.5) f.hp = f.maxHp; });
      }
      if (G('dialogueOpen') === true && typeof window.advanceDialogue === 'function') { window.advanceDialogue(); await sleep2(300); continue; }
      const af = G('activeFighter');
      const run = document.getElementById('btn-run');
      const cap = document.getElementById('btn-capture');
      const atk = document.getElementById('btn-normal-atk');
      if (af && af.isTrainer) {
        if (!uiAtTrainer) {
          const models = window.enemyBattleModels || [];
          let modelH = -1;
          if (models[0] && typeof THREE !== 'undefined') {
            const box = new THREE.Box3().setFromObject(models[0]);
            modelH = Math.round((box.max.y - box.min.y) * 100) / 100;
          }
          uiAtTrainer = {
            runDisabled: run ? run.disabled : null,
            runVisible: run ? run.getClientRects().length > 0 : false,
            captureDisabled: cap ? cap.disabled : null,
            captureText: document.getElementById('capture-text')?.textContent || '',
            enemyName: document.getElementById('enemy-name')?.textContent || '',
            modelH,
            modelCount: models.length,
          };
          return { phase: 'trainer-ui', uiAtTrainer };
        }
        if (run && !run.disabled && run.getClientRects().length > 0) { run.click(); attempts++; await sleep2(1200); continue; }
      } else if (af) {
        if (atk && !atk.disabled && atk.getClientRects().length > 0) {
          atk.click();
          await sleep2(700);
          // 対象選択が必要な場合は先頭の敵チップを選ぶ
          const chip = document.querySelector('.enemy-target-chip');
          const afAfter = G('activeFighter');
          if (chip && afAfter === af) chip.click();
          await sleep2(500);
          continue;
        }
      }
      if (Date.now() - lastDiag > 30000) {
        lastDiag = Date.now();
        diag.push({
          t: Math.round((Date.now() - t0) / 1000),
          activeFighter: af ? (af.name || af.type?.name || 'yes') : null,
          isTrainer: af ? !!af.isTrainer : null,
          runDisabled: run ? run.disabled : null,
          atkDisabled: atk ? atk.disabled : null,
          status: document.getElementById('battle-action-status')?.textContent?.slice(0, 60),
        });
      }
      await sleep2(600);
    }
    return { phase: 'done', fled, attempts, uiAtTrainer, diag: diag.slice(-6) };
  }).catch((e) => ({ phase: 'error', reason: String(e).slice(0, 200) }));
  let battleUi = drive.uiAtTrainer || null;
  note('戦闘UI(主人公の番): ' + JSON.stringify(battleUi));
  check('戦闘で逃走ボタンが押せる', !!(battleUi && battleUi.runVisible && battleUi.runDisabled === false), JSON.stringify(battleUi));
  check('戦闘で捕獲ボタンが無効', !!(battleUi && battleUi.captureDisabled === true), JSON.stringify(battleUi));
  check('捕獲ボタンに「弁当につめられない」表示', !!(battleUi && battleUi.captureText.includes('弁当につめられない')), battleUi && battleUi.captureText);
  check('ピエロが大きく表示される(モデル高さ2以上)', !!(battleUi && battleUi.modelH >= 2), 'modelH=' + (battleUi && battleUi.modelH));
  await shot('04-battle.png');

  /* ===== 逃走 → 追跡再開 ===== */
  const flee = await ev(async () => {
    const sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    let attempts = 0;
    let fled = false;
    const diag = [];
    const t0 = Date.now();
    let lastDiag = 0;
    while (Date.now() - t0 < 600000) {
      if (!G('battleState')) { fled = true; break; }
      if (typeof window.getAllFighters === 'function') {
        window.getAllFighters().forEach((f) => { if (f.hp < f.maxHp * 0.5) f.hp = f.maxHp; });
      }
      if (G('dialogueOpen') === true && typeof window.advanceDialogue === 'function') { window.advanceDialogue(); await sleep2(300); continue; }
      const af = G('activeFighter');
      const run = document.getElementById('btn-run');
      const atk = document.getElementById('btn-normal-atk');
      if (af && af.isTrainer) {
        if (run && !run.disabled && run.getClientRects().length > 0) { run.click(); attempts++; await sleep2(1200); continue; }
      } else if (af) {
        if (atk && !atk.disabled && atk.getClientRects().length > 0) {
          atk.click();
          await sleep2(700);
          const chip = document.querySelector('.enemy-target-chip');
          if (chip && G('activeFighter') === af) chip.click();
          await sleep2(500);
          continue;
        }
      }
      if (Date.now() - lastDiag > 30000) {
        lastDiag = Date.now();
        diag.push({
          t: Math.round((Date.now() - t0) / 1000),
          activeFighter: af ? (af.name || af.type?.name || 'yes') : null,
          isTrainer: af ? !!af.isTrainer : null,
          runDisabled: run ? run.disabled : null,
          atkDisabled: atk ? atk.disabled : null,
          enemyHp: (G('battleState')?.enemies || []).map((e) => Math.round(e.hp)),
        });
      }
      await sleep2(600);
    }
    await sleep2(2000);
    const es = G('enemies') || [];
    const clown = es.find((e) => e && e.isNightmareClown);
    return {
      fled,
      attempts,
      diag: diag.slice(-6),
      chase: window.nightmareClownChaseState(),
      vignette: document.getElementById('chase-vignette')?.style.display,
      clownHp: clown ? Math.round(clown.hp) : null,
      clownInField: !!clown,
    };
  }).catch((e) => ({ fled: false, reason: String(e).slice(0, 200) }));
  note('逃走結果: ' + JSON.stringify(flee));
  check('戦闘から逃げられる', flee.fled === true, JSON.stringify(flee));
  check('逃げると追跡が再開する', !!(flee.chase && flee.chase.active && flee.chase.enemyAlive && flee.vignette === 'block'), JSON.stringify(flee));
  await shot('05-chase-resumed.png');

  /* ===== ゲートまで逃げ切る ===== */
  const escape = await ev(async () => {
    const sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    const pl = window.player;
    const gate = G('bossGate');
    if (!gate) return { ok: false, reason: 'ゲートなし' };
    const toasts = [];
    pl.position.set(gate.x, 0, gate.z + 1.5);
    const t0 = Date.now();
    let state = window.nightmareClownChaseState();
    while (Date.now() - t0 < 180000) {
      state = window.nightmareClownChaseState();
      const toastText = document.body.innerText || '';
      const m = toastText.match(/逃げ切った！[^\n]*/);
      if (m && !toasts.includes(m[0])) toasts.push(m[0]);
      if (!state.active) break;
      if (G('confirmDialogOpen') === true) document.getElementById('btn-generic-confirm-no')?.click();
      if (G('dialogueOpen') === true && typeof window.advanceDialogue === 'function') window.advanceDialogue();
      if (G('battleState')) break;
      // ゲート判定距離(3.4)の中に留まる
      const d = Math.hypot(pl.position.x - gate.x, pl.position.z - gate.z);
      if (d >= 3.4) pl.position.set(gate.x, 0, gate.z + 1.5);
      await sleep2(300);
    }
    await sleep2(1000);
    const es = G('enemies') || [];
    return {
      ok: true,
      active: state.active,
      inBattle: !!G('battleState'),
      clownInField: es.some((e) => e && e.isNightmareClown),
      vignette: document.getElementById('chase-vignette')?.style.display,
      toasts,
      gateKind: gate.kind,
    };
  }).catch((e) => ({ ok: false, reason: String(e).slice(0, 200) }));
  note('逃げ切り結果: ' + JSON.stringify(escape));
  check('ゲートまで逃げ切ると追跡が終わる', escape.ok === true && escape.active === false && escape.inBattle === false, JSON.stringify(escape));
  check('逃げ切るとピエロが消え演出も消える', escape.clownInField === false && escape.vignette !== 'block', JSON.stringify(escape));
  check('「逃げ切った」表示が出る', (escape.toasts || []).length > 0, JSON.stringify(escape.toasts || []));
  await shot('06-after-escape.png');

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
