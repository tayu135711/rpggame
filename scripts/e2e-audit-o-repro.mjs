// 周O 再現・確認: ステージ遷移後の残留状態
//  1) ステージ12部屋1の松明が、別ステージへ移った後も見えないまま反応しないこと
//  2) ステージ12部屋2の落とし穴が、別ステージで発動しないこと
//  3) ピエロおにごっこが、別ステージへ移ったら残らないこと(不可視追跡・遅延トーストなし)
//  4) 亡霊追跡が、別ステージへ移ったら赤い縁と一緒に終わること
// 使い方: npm run build のあと node scripts/e2e-audit-o-repro.mjs [outDir]
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.argv[2] || path.join(root, 'e2e-report', 'audit-o');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8981;
const CHROME = process.env.CHROME_PATH
  || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-linux64/chrome-headless-shell`;
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/`;
let passed = 0, failed = 0;
const lines = [];
function log(s) { console.log(s); lines.push(s); }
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
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  await page.route('**/*.mp3', (route) => route.abort());
  page.on('pageerror', (e) => log('[pageerror] ' + String(e).slice(0, 300)));
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 120000 });

  // 起動して島まで進める(既存e2eと同じページ内ポーリング)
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
        document.getElementById('btn-daily-notice-ok')?.click(); await sleep2(500); continue;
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
  // ステージへ入り、会話を流してフィールド更新が動く状態にする
  const enterStage = async (stageNo) => {
    await ev((n) => {
      if (typeof window.closeTitleScreen === 'function') window.closeTitleScreen();
      try { closeIslandOverlay(); } catch (e) {}
      reloadCurrentStage(n);
    }, stageNo);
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

  // ===== 1) ステージ12部屋1 → ステージ1: 見えない松明が反応しない =====
  check('ステージ12に入った', await enterStage(12));
  await ev(() => { eval('setupStage12Room1')(); });
  await sleep(1500); await drain(); await clearEnemies();
  const room1 = await ev(() => window.getStage12Debug());
  log('  [room1] ' + JSON.stringify(room1));
  check('部屋1の松明が4本ある', room1 && room1.room === 'room1' && room1.torches.length === 4);

  check('ステージ1へ移った', await enterStage(1));
  await clearEnemies();
  // 東の松明(9,0)の位置に立ち、Zを押し続ける
  await ev(() => {
    window.player.position.set(9, 0, 0);
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    const keys = G('keys'); if (keys) keys['z'] = true;
  });
  await sleep(3500);
  const afterTorch = await ev(() => {
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    const keys = G('keys'); if (keys) keys['z'] = false;
    const es = G('enemies') || [];
    return {
      stage: G('currentStageNo'),
      debug: window.getStage12Debug(),
      enemies: es.filter((e) => e.alive).length,
      toast: document.querySelector('.toast, #toast')?.textContent || '',
      pos: { x: window.player.position.x, z: window.player.position.z },
      dlg: G('dialogueOpen') === true, mode: G('currentMapMode'),
    };
  });
  log('  [after-torch] ' + JSON.stringify(afterTorch));
  check('別ステージで松明が点火しない',
    afterTorch.debug.torches.every((t) => !t.lit),
    JSON.stringify(afterTorch.debug.torches));
  check('別ステージで松明の敵が湧かない', afterTorch.enemies === 0, 'enemies=' + afterTorch.enemies);
  check('別ステージで松明の案内が出ない', !afterTorch.toast.includes('松明'), afterTorch.toast);

  // ===== 2) ステージ12部屋2 → ステージ1: 見えない落とし穴が発動しない =====
  check('ステージ12へ戻った', await enterStage(12));
  await ev(() => { eval('setupStage12Room2')(); });
  await sleep(1500); await drain(); await clearEnemies();
  const traps = await ev(() => {
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    return G('STAGE12_PITFALL_TRAPS');
  });
  log('  [traps] ' + JSON.stringify(traps));
  check('ステージ1へ移った(2)', await enterStage(1));
  await clearEnemies();
  const trap0 = (traps && traps[0]) || { x: 0, z: 0 };
  await ev((t) => { window.player.position.set(t.x, 0, t.z); }, trap0);
  await sleep(3000);
  const afterPit = await ev(() => ({
    x: window.player.position.x, y: window.player.position.y, z: window.player.position.z,
    falling: !!window.surprisePitfallFalling,
  }));
  log('  [after-pitfall] ' + JSON.stringify(afterPit) + ' trap=' + JSON.stringify(trap0));
  check('別ステージで落とし穴が発動しない(位置・高さ不変)',
    Math.abs(afterPit.x - trap0.x) < 0.6 && Math.abs(afterPit.z - trap0.z) < 0.6
      && afterPit.y > -0.05 && !afterPit.falling,
    JSON.stringify(afterPit));

  // ===== 3) ピエロおにごっこ → 別ステージ: 残らない =====
  check('ステージ1にいる(ピエロ開始)', await ev(() => { const G=(n)=>{try{return eval(n)}catch(e){return undefined}}; return G('currentStageNo')===1; }));
  await clearEnemies();
  const clownStart = await ev(() => {
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    const spawn = G('spawnClownTagChaser');
    if (typeof spawn !== 'function') return { ok: false, reason: 'spawnなし' };
    spawn('miss', window.player.position.x + 8, window.player.position.z);
    return { ok: true, state: window.nightmareClownChaseState() };
  });
  log('  [clown-start] ' + JSON.stringify(clownStart));
  check('ピエロおにごっこが始まった', !!(clownStart.ok && clownStart.state.active));
  check('ステージ11へ移った(3)', await enterStage(11));
  await sleep(2500);
  const clownAfter = await ev(() => ({
    state: window.nightmareClownChaseState(),
    vignette: (() => { const el = document.getElementById('chase-vignette');
      return el ? { display: el.style.display, filter: el.style.filter } : null; })(),
  }));
  log('  [clown-after] ' + JSON.stringify(clownAfter));
  check('別ステージでピエロ追跡が残らない', clownAfter.state.active === false,
    JSON.stringify(clownAfter.state));
  check('追跡の赤い縁が消えている',
    !clownAfter.vignette || clownAfter.vignette.display === 'none'
      || clownAfter.vignette.filter === 'opacity(0)',
    JSON.stringify(clownAfter.vignette));

  // ===== 4) 亡霊追跡 → 別ステージ: 残らない =====
  await clearEnemies();
  const ghostStart = await ev(() => {
    if (typeof window.stage11ChaseSpawnNow === 'function') window.stage11ChaseSpawnNow();
    return window.stage11ChaseState();
  });
  log('  [ghost-start] ' + JSON.stringify(ghostStart));
  check('亡霊追跡が始まった', !!(ghostStart && ghostStart.active));
  check('ステージ1へ移った(4)', await enterStage(1));
  await sleep(2500);
  const ghostAfter = await ev(() => ({
    state: window.stage11ChaseState(),
    vignette: (() => { const el = document.getElementById('chase-vignette');
      return el ? { display: el.style.display, filter: el.style.filter } : null; })(),
    stage11Vignette: document.getElementById('stage11-vignette')?.style.display,
    timerBadge: document.getElementById('stage11-timer-badge')?.style.display,
  }));
  log('  [ghost-after] ' + JSON.stringify(ghostAfter));
  check('別ステージで亡霊追跡が残らない', ghostAfter.state.active === false,
    JSON.stringify(ghostAfter.state));
  check('亡霊の赤い縁・暗転・タイマーが残らない',
    (!ghostAfter.vignette || ghostAfter.vignette.display === 'none'
      || ghostAfter.vignette.filter === 'opacity(0)')
      && ghostAfter.stage11Vignette === 'none' && ghostAfter.timerBadge === 'none',
    JSON.stringify(ghostAfter));
  await page.screenshot({ timeout: 60000, path: path.join(OUT, 'stage1-after-ghost-1280x720.png') }).catch((e) => log('[screenshot-failed] ' + String(e).slice(0, 120)));

  // スマホ横 740x360
  await page.setViewportSize({ width: 740, height: 360 });
  await sleep(1200);
  await page.screenshot({ timeout: 60000, path: path.join(OUT, 'stage1-after-ghost-740x360.png') }).catch((e) => log('[screenshot-failed] ' + String(e).slice(0, 120)));
} catch (e) {
  failed++;
  log('[ERROR] ' + String(e && e.stack || e).slice(0, 800));
} finally {
  log(`結果: PASS ${passed} / FAIL ${failed}`);
  fs.writeFileSync(path.join(OUT, 'repro-result.txt'), lines.join('\n') + '\n');
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
process.exit(failed ? 1 : 0);
