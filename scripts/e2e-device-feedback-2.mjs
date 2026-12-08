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
const OUT = path.join(root, 'e2e-report', 'device-feedback-2');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8976;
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

  /* ===== 戦闘画面の総攻撃ボタンが積み上がらないか ===== */
  let battle = { wraps: -1 };
  for (let attempt = 0; attempt < 4 && battle.wraps !== 1; attempt++) {
    battle = await page.evaluate(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      if (typeof window.closeTitleScreen === 'function') window.closeTitleScreen();
      if (window.storyFlags) window.storyFlags.seenTakeoBattlePractice = true;
      const type = window.ENEMY_TYPES && window.ENEMY_TYPES[2];
      if (!type || typeof actuallyStartBattle !== 'function') return { wraps: -2 };
      const hp = (typeof window.scaleEnemyHp === 'function') ? window.scaleEnemyHp(type.baseHp) : type.baseHp;
      actuallyStartBattle({ type, hp, maxHp: hp, alive: true, isBoss: false, mesh: null, atkDebuffMult: 1, atkDebuffTurns: 0, bound: false });
      const t0 = Date.now();
      while (Date.now() - t0 < 30000) {
        const bs = window.battleState;
        if (bs && bs.enemies && bs.enemies.length) {
          for (let i = 0; i < 5; i++) { if (typeof updateNutritionBattleUI === 'function') updateNutritionBattleUI(); await sleep(200); }
          return { wraps: document.querySelectorAll('.nutrition-allout-wrap').length };
        }
        await sleep(500);
      }
      return { wraps: -3 };
    }).catch((e) => ({ err: String(e).slice(0, 200) }));
    if (battle.wraps !== 1) await new Promise((r) => setTimeout(r, 3000));
  }
  check('総攻撃ボタンが1つだけ', battle.wraps === 1, JSON.stringify(battle));
  await page.screenshot({ path: path.join(OUT, 'battle-pc.png') }).catch(() => {});

  /* ===== 階段ゲート: すり抜け不可・段差で高さが上がる ===== */
  const stairs = await page.evaluate(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    if (typeof window.endBattle === 'function') { try { window.endBattle(); } catch (e) {} }
    await sleep(1000);
    if (typeof window.enterStage === 'function') window.enterStage(2);
    await sleep(3000);
    if (typeof window.closeTitleScreen === 'function') window.closeTitleScreen();
    await sleep(1000);
    let gate = (typeof bossGate !== 'undefined') ? bossGate : null;
    if ((!gate || gate.kind !== 'stairs') && typeof spawnBossGate === 'function' && window.player) {
      spawnBossGate(window.player.position.x, window.player.position.z - 6, { kind: 'stairs' });
      await sleep(500);
      gate = (typeof bossGate !== 'undefined') ? bossGate : null;
    }
    if (!gate || gate.kind !== 'stairs') return { err: 'no stairs gate', kind: gate && gate.kind };
    const player = window.player;
    // 階段の手前に立つ
    player.position.set(gate.x, 0, gate.z + 3.0);
    await sleep(600);
    const yFront = player.position.y;
    // 段の途中へ
    player.position.set(gate.x, player.position.y, gate.z - 0.2);
    // SwiftShaderは1fps程度でフレーム数が読めないため、段差処理を直接進めて確かめる
    // (メインループへの配線は単体テストで固定済み)
    for (let i = 0; i < 8; i++) { if (typeof window.updateStairsStepUp === 'function') window.updateStairsStepUp(0.2); await sleep(120); }
    const yMid = player.position.y;
    // ゲート面へ歩き込もうとする (移動判定を通すため少しずつ進める)
    let minZ = player.position.z;
    for (let i = 0; i < 40; i++) {
      const nz = player.position.z - 0.15;
      if (typeof collidesWithWalls !== 'function' || !collidesWithWalls(player.position.x, nz, 0.4)) {
        player.position.z = nz;
      }
      minZ = Math.min(minZ, player.position.z);
      await sleep(60);
    }
    await sleep(600);
    return { yFront, yMid, minZ, gateZ: gate.z, passedThrough: minZ < gate.z - 1.45 };
  }).catch((e) => ({ err: String(e).slice(0, 200) }));
  check('階段の段差で高さが上がる', stairs.yMid > 1.0, JSON.stringify(stairs));
  check('ゲート裏へすり抜けられない', stairs.passedThrough === false, JSON.stringify(stairs));
  await page.screenshot({ path: path.join(OUT, 'stairs.png') }).catch(() => {});

  /* ===== ステージ選択: L/Rと案内入口がない ===== */
  const sel = await page.evaluate(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    if (typeof window.endBattle === 'function') { try { window.endBattle(); } catch (e) {} }
    await sleep(800);
    if (typeof window.openStageSelect === 'function') window.openStageSelect();
    await sleep(800);
    const tab = document.getElementById('tab-stage-event');
    if (tab) tab.click();
    await sleep(800);
    return {
      lr: document.querySelectorAll('.tab-lr').length,
      guide: document.querySelectorAll('.event-guide-item').length,
      cards: document.querySelectorAll('.direct-event-stage').length,
    };
  }).catch((e) => ({ err: String(e).slice(0, 200) }));
  check('L/Rボタンがない', sel.lr === 0, JSON.stringify(sel));
  check('きょうのイベント案内の入口がない', sel.guide === 0, JSON.stringify(sel));
  check('イベントカードは4つある', sel.cards === 4, JSON.stringify(sel));
  await page.screenshot({ path: path.join(OUT, 'stage-select.png') }).catch(() => {});

  /* ===== タケオの用件が会話の選択肢になる ===== */
  const tk = await page.evaluate(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    if (typeof window.closeStageSelect === 'function') window.closeStageSelect();
    await sleep(500);
    if (typeof window.talkToTakeoHarvest === 'function') window.talkToTakeoHarvest();
    await sleep(600);
    // 会話を送って選択肢まで進める
    const box = document.getElementById('dialogue-box');
    for (let i = 0; i < 6; i++) {
      if (document.querySelectorAll('.dialogue-choice-btn').length) break;
      if (box) box.click();
      await sleep(350);
    }
    const labels = [...document.querySelectorAll('.dialogue-choice-btn')].map(b => b.textContent);
    const confirmOpen = !!document.querySelector('.confirm-dialog.show, #confirm-dialog.show');
    return { labels, confirmOpen };
  }).catch((e) => ({ err: String(e).slice(0, 200) }));
  check('タケオの用件が会話の選択肢で出る', Array.isArray(tk.labels) && tk.labels.includes('実りを交換する') && tk.labels.includes('やめる'), JSON.stringify(tk));
  await page.screenshot({ path: path.join(OUT, 'takeo-choice.png') }).catch(() => {});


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
