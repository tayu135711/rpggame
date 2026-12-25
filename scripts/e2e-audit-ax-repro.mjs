// 周AX 再現・確認: ピエロ劇場・おにごっこの状態遷移
//  1) 劇場ピエロが近づいた主人公へ向く(背中向け待機でない)
//  2) ダーツ投擲後はEsc・一括クローズで結果を捨てられない(結果が確定する)
//  3) 追跡ピエロは出現時から主人公を向く
//  4) ステージ11で亡霊とピエロが同時追跡中、片方が終わっても赤い縁が残る
// 使い方: npm run build のあと node scripts/e2e-audit-ax-repro.mjs [outDir]
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.argv[2] || path.join(root, 'e2e-report', 'audit-ax');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8993;
const CHROME = process.env.CHROME_PATH
  || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-linux64/chrome-headless-shell`;
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/`;
let passed = 0, failed = 0;
function log(s) { console.log(s); }
function check(name, ok, detail) {
  if (ok) { passed++; log('  [PASS] ' + name); }
  else { failed++; log('  [FAIL] ' + name + (detail ? ' — ' + detail : '')); }
}
let browser = null;
try {
  for (;;) {
    const ok = await new Promise((resolve) => {
      const req = http.get(BASE, (res) => { res.resume(); resolve(res.statusCode === 200); });
      req.on('error', () => resolve(false));
      req.setTimeout(3000, () => { req.destroy(); resolve(false); });
    });
    if (ok) break;
    await sleep(500);
  }
  browser = await chromium.launch({
    executablePath: CHROME,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
  });
  const ctx = await browser.newContext({ viewport: { width: 740, height: 360 } });
  const page = await ctx.newPage();
  await page.route('**/*.mp3', (route) => route.abort());
  // 外部通信(フォント・バックエンド確認等)で起動が止まらないようローカル以外は遮断
  await page.route('**/*', (route) => {
    const u = route.request().url();
    if (u.endsWith('.mp3')) route.abort();
    else if (u.startsWith('http://127.0.0.1') || u.startsWith('data:') || u.startsWith('blob:')) route.continue();
    else route.abort();
  });
  await page.addInitScript(() => {
    try {
      localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({
        renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 30,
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
  });
  page.on('pageerror', (e) => log('[pageerror] ' + String(e).slice(0, 300)));
  page.on('framenavigated', (f) => { if (f === page.mainFrame()) log('[nav] ' + f.url()); });
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 120000 });

  const boot = async (budgetMs) => page.evaluate(async (budget) => {
    const sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));
    const g = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    const t0 = Date.now();
    for (;;) {
      const tap = document.getElementById('title-tap-start');
      const o = document.getElementById('island-overlay');
      const cut = g('openingCutscenePlaying');
      const dlg = g('dialogueOpen');
      const island = !!g('islandPlayer');
      const overlay = !!o && o.style.display !== 'none';
      if (!cut && island && overlay && !dlg) return 'island';
      if (Date.now() - t0 > budget) return cut ? 'cutscene' : 'timeout';
      if (dlg) {
        const b = document.querySelector('.quiz-option-btn');
        if (b) b.click(); else if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
        await sleep2(250); continue;
      }
      const appearance = document.getElementById('appearance-modal')?.classList.contains('show');
      if (appearance) { document.getElementById('btn-appearance-start')?.click(); await sleep2(500); continue; }
      if (window.confirmDialogOpen) { document.getElementById('btn-generic-confirm-yes')?.click(); await sleep2(500); continue; }
      if (document.getElementById('daily-notice-modal')?.classList.contains('show')) {
        document.getElementById('btn-daily-notice-ok')?.click();
      }
      const menuOpen = document.getElementById('title-screen')?.classList.contains('title-menu-open');
      if (tap && tap.getClientRects().length > 0 && !menuOpen) { tap.click(); await sleep2(700); continue; }
      if (menuOpen && document.getElementById('btn-title-new')) {
        document.getElementById('btn-title-new').click(); await sleep2(700); continue;
      }
      if (cut) return 'cutscene';
      await sleep2(700);
    }
  }, budgetMs).catch((e) => 'eval-error:' + String(e).slice(0, 120));
  {
    const t0 = Date.now();
    for (;;) {
      if (Date.now() - t0 > 600000) throw new Error('島に到達しない');
      const status = await boot(60000);
      log('  [boot] ' + status);
      if (status === 'island') break;
      if (status === 'cutscene') await page.mouse.click(640, 360).catch(() => {});
      await sleep(500);
    }
  }
  await page.evaluate(() => { document.getElementById('btn-login-bonus-close')?.click(); }).catch(() => {});
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const enterStage = async (stageNo) => {
    await ev((n) => {
      if (typeof window.closeTitleScreen === 'function') window.closeTitleScreen();
      try { closeIslandOverlay(); } catch (e) {}
      reloadCurrentStage(n);
    }, stageNo).catch((e) => log('[enterStage-eval] ' + String(e).slice(0, 160)));
    for (let i = 0; i < 40; i++) {
      const st = await ev(() => {
        const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
        const choice = document.querySelector('.quiz-option-btn, .dialogue-choice-btn');
        if (choice && choice.getClientRects().length > 0) choice.click();
        else if (G('dialogueOpen') === true && typeof window.advanceDialogue === 'function') window.advanceDialogue();
        if (G('confirmDialogOpen') === true) document.getElementById('btn-generic-confirm-no')?.click();
        const lb = document.getElementById('btn-login-bonus-close');
        if (lb && lb.getClientRects().length > 0) lb.click();
        if (document.getElementById('daily-notice-modal')?.classList.contains('show')) {
          document.getElementById('btn-daily-notice-ok')?.click();
        }
        return { stage: G('currentStageNo'), dlg: G('dialogueOpen') === true, player: !!window.player,
          title: G('titleScreenOpen') === true };
      }).catch(() => null);
      log('  [enterStage ' + stageNo + '] ' + JSON.stringify(st));
      if (st && st.stage === stageNo && st.player && !st.dlg && !st.title) return true;
      await sleep(600);
    }
    return false;
  };
  const drain = async () => {
    for (let i = 0; i < 30; i++) {
      const dlg = await ev(() => {
        const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
        const choice = document.querySelector('.quiz-option-btn, .dialogue-choice-btn');
        if (choice && choice.getClientRects().length > 0) choice.click();
        else if (G('dialogueOpen') === true && typeof window.advanceDialogue === 'function') window.advanceDialogue();
        if (G('confirmDialogOpen') === true) document.getElementById('btn-generic-confirm-no')?.click();
        return G('dialogueOpen') === true;
      }).catch(() => false);
      if (!dlg) return;
      await sleep(400);
    }
  };
  const clearEnemies = () => ev(() => {
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    const es = G('enemies'); if (Array.isArray(es)) es.length = 0;
  }).catch(() => {});
  const shot = async (name) => {
    const big = name.includes('1280x720');
    await page.setViewportSize(big ? { width: 1280, height: 720 } : { width: 740, height: 360 });
    await sleep(700);
    try {
      const cdp = await ctx.newCDPSession(page);
      const r = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      fs.writeFileSync(path.join(OUT, name), Buffer.from(r.data, 'base64'));
    } catch (e) { log('[screenshot-failed] ' + String(e).slice(0, 120)); }
    await page.setViewportSize({ width: 740, height: 360 });
    await sleep(300);
  };

  // ===== 1) 劇場ピエロの向き =====
  check('ステージ2に入った', await enterStage(2));
  await drain(); await clearEnemies();
  const elderYaw = await ev(async () => {
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    const elders = G('mysteryElders');
    if (Array.isArray(elders)) {
      elders.forEach((e) => { if (e.mesh && window.scene) window.scene.remove(e.mesh); });
      elders.length = 0;
    }
    // 主人公の南(奥)に置く。初期の向き(+z)では主人公に背を向ける配置
    window.spawnMysteryElder(window.player.position.x, window.player.position.z + 5);
    const elder = elders[elders.length - 1];
    const yaw0 = elder.mesh.rotation.y;
    await new Promise((r) => setTimeout(r, 6000));
    return { yaw0, yaw1: elder.mesh.rotation.y, count: elders.length };
  });
  log('  [elder-yaw] ' + JSON.stringify(elderYaw));
  check('劇場ピエロが主人公へ向き直る(背中向けで止まらない)',
    Math.abs(Math.abs(elderYaw.yaw1) - Math.PI) < 0.35, JSON.stringify(elderYaw));
  await shot('elder-facing-1280x720.png');

  // ===== 2) 投擲後のEsc・一括クローズで結果を捨てられない =====
  const theaterOpen = await ev(() => {
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    const elders = G('mysteryElders');
    const elder = elders[elders.length - 1];
    elder.promptAnswered = true; // 近接確認を出さない
    return window.openClownTheaterDarts(elder);
  });
  check('劇場が開いた', theaterOpen === true);
  await sleep(800);
  await shot('theater-1280x720.png');
  await shot('theater-740x360.png');
  // 長押しでためて離して投げる
  await page.keyboard.down('Space');
  await sleep(550);
  await page.keyboard.up('Space');
  await sleep(150);
  const afterThrow = await ev(() => window.clownTheaterState());
  log('  [after-throw] ' + JSON.stringify(afterThrow));
  check('ダーツを投げた(throw/result)', !!afterThrow && afterThrow.phase !== 'aim');
  // 投げた直後にEscと一括クローズを試みる
  await page.keyboard.press('Escape');
  await ev(() => { if (typeof window.closeAllVisibleOverlays === 'function') window.closeAllVisibleOverlays(); });
  await sleep(300);
  const afterCancelTry = await ev(() => ({
    state: window.clownTheaterState(),
    modal: document.getElementById('clown-theater-modal')?.style.display,
  }));
  log('  [after-cancel-try] ' + JSON.stringify(afterCancelTry));
  check('投擲後のEsc・一括クローズで劇場が閉じない(結果を捨てられない)',
    !!afterCancelTry.state && afterCancelTry.modal !== 'none',
    JSON.stringify(afterCancelTry));
  // 結果が確定して劇場が閉じるまで待つ(会話が出たら流す)
  for (let i = 0; i < 300; i++) {
    const st = await ev(() => window.clownTheaterState()).catch(() => null);
    if (!st) break;
    await sleep(400);
  }
  const afterResult = await ev(() => {
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    const elders = G('mysteryElders');
    const elder = elders[elders.length - 1];
    return { state: window.clownTheaterState(), completed: elder ? elder.completed : null,
      modal: document.getElementById('clown-theater-modal')?.style.display };
  });
  log('  [after-result] ' + JSON.stringify(afterResult));
  check('結果が確定して劇場が閉じ、イベントが消費された',
    afterResult.state === null && afterResult.completed === true && afterResult.modal === 'none',
    JSON.stringify(afterResult));
  await drain();
  // ハズレ系ならおにごっこが始まっている。終わらせてから次へ
  await ev(() => {
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    const es = G('enemies');
    if (Array.isArray(es)) {
      const clown = es.find((e) => e.clownTag);
      if (clown) clown.alive = false;
    }
  });
  await sleep(1500); await drain(); await clearEnemies();

  // ===== 3) 追跡ピエロは出現時から主人公を向く =====
  const chaserYaw = await ev(() => {
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    // 主人公の南に出現させる(初期向き+zでは背を向ける配置)
    G('spawnClownTagChaser')('miss', window.player.position.x, window.player.position.z + 8);
    const es = G('enemies');
    const clown = es.find((e) => e.clownTag);
    return { yaw: clown ? clown.mesh.rotation.y : null, state: window.nightmareClownChaseState() };
  });
  log('  [chaser-yaw] ' + JSON.stringify(chaserYaw));
  check('追跡ピエロが出現時から主人公を向く',
    chaserYaw.state.active && Math.abs(Math.abs(chaserYaw.yaw) - Math.PI) < 0.35,
    JSON.stringify(chaserYaw));
  await shot('chaser-facing-1280x720.png');
  await shot('chaser-facing-740x360.png');

  // ===== 4) ステージ11: 亡霊とピエロ同時追跡で赤い縁が残る =====
  check('ステージ11へ移った', await enterStage(11));
  await sleep(2000); await drain(); await clearEnemies();
  const both = await ev(() => {
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    if (typeof window.stage11ChaseSpawnNow === 'function') window.stage11ChaseSpawnNow();
    G('spawnClownTagChaser')('miss', window.player.position.x + 8, window.player.position.z);
    const es = G('enemies');
    const ghost = es.find((e) => e.ghostReturnOnCatch);
    if (ghost) { ghost.mesh.position.x += 12; ghost.chaseStartAt = performance.now() + 60000; }
    const el = document.getElementById('chase-vignette');
    return { ghost: window.stage11ChaseState(), clown: window.nightmareClownChaseState(),
      vignette: el ? { display: el.style.display, filter: el.style.filter } : null };
  });
  log('  [both-chase] ' + JSON.stringify(both));
  check('亡霊とピエロが同時に追跡中', both.ghost.active && both.clown.active, JSON.stringify(both));
  // ピエロだけ倒して終わらせる → 亡霊追跡中なので赤い縁は残るはず
  await ev(() => {
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    const es = G('enemies');
    const clown = es.find((e) => e.clownTag);
    if (clown) clown.alive = false;
  });
  await sleep(2000); await drain();
  const afterClownEnd = await ev(() => {
    const el = document.getElementById('chase-vignette');
    return { ghost: window.stage11ChaseState(), clown: window.nightmareClownChaseState(),
      vignette: el ? { display: el.style.display, filter: el.style.filter } : null };
  });
  log('  [after-clown-end] ' + JSON.stringify(afterClownEnd));
  check('ピエロ終了後も亡霊追跡中は赤い縁が残る',
    afterClownEnd.clown.active === false && afterClownEnd.ghost.active === true
      && afterClownEnd.vignette.display !== 'none'
      && afterClownEnd.vignette.filter !== 'opacity(0)',
    JSON.stringify(afterClownEnd));
  await shot('stage11-ghost-vignette-1280x720.png');

  log(`\n結果: PASS ${passed} / FAIL ${failed}`);
  process.exitCode = failed ? 1 : 0;
} catch (e) {
  log('[fatal] ' + String(e && e.stack || e).slice(0, 600));
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
