// トレーナー戦の開始演出の確認 (2026/12/07 実機フィードバック)
// 「トレーナーが戦闘時トレーナのアイコンを出してバトル！演出とかあってもいい」への対応を確認する:
//   ① トレーナー戦の開始時にアイコン+名前+「バトル！」が出る
//   ② そのまま待つと自動で消えて戦闘画面になる
//   ③ 通常エンカウントでは出ない
//   ④ タップで短縮できる
// PC横画面 (1280x720)・スマホ横持ち (844x390) で確認する。
// 使い方: npm run build のあと node scripts/e2e-trainer-battle-intro.mjs [pc|phone844]
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'trainer-battle-intro');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8983;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`;
const server = spawn('python3', ['-c', `
import http.server, functools, sys
handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=sys.argv[1])
http.server.ThreadingHTTPServer(('127.0.0.1', ${PORT}), handler).serve_forever()
`, path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const logPath = path.join(OUT, 'check-progress.log');
fs.appendFileSync(logPath, `\n--- run ${process.argv[2] || 'all'} ${new Date().toISOString()} ---\n`);
async function log(msg) {
  const line = `[${new Date().toISOString()}] ${msg}`;
  console.log(line);
  try { fs.appendFileSync(logPath, line + '\n'); } catch {}
}
let passed = 0, failed = 0;
const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail });
  if (ok) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? ' — ' + detail : ''}`); }
}
function waitServer() {
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    const tick = () => {
      const req = http.get(`http://127.0.0.1:${PORT}/`, (res) => { res.resume(); resolve(); });
      req.on('error', () => { if (Date.now() - t0 > 30000) reject(new Error('server timeout')); else setTimeout(tick, 300); });
    };
    tick();
  });
}

const VIEWPORTS = {
  pc: [{ label: 'pc', viewport: { width: 1280, height: 720 } }],
  phone844: [{ label: 'phone844', viewport: { width: 844, height: 390 } }],
};
const selected = VIEWPORTS[process.argv[2]] || [
  { label: 'pc', viewport: { width: 1280, height: 720 } },
  { label: 'phone844', viewport: { width: 844, height: 390 } },
];
const reportName = process.argv[2] ? `report-${process.argv[2]}.json` : 'report.json';

let browser;
try {
  await waitServer();
  browser = await chromium.launch({
    executablePath: CHROME,
    timeout: 300000,
    args: [
      '--use-gl=swiftshader', '--enable-unsafe-swiftshader',
      '--disable-dev-shm-usage', '--no-sandbox', '--disable-extensions', '--mute-audio',
      '--js-flags=--max-old-space-size=768',
    ],
  });

  function evT(page, fn, arg, ms = 240000) {
    return Promise.race([
      page.evaluate(fn, arg),
      sleep(ms).then(() => { throw new Error(`evaluate timeout (${ms}ms)`); }),
    ]);
  }
  const ev = (page, fn, arg) => evT(page, fn, arg);

  async function drainDialogues(page, timeoutMs) {
    const t0 = Date.now();
    let stable = 0;
    while (Date.now() - t0 < timeoutMs) {
      const state = await ev(page, () => {
        if (typeof dialogueOpen !== 'undefined' && dialogueOpen) {
          if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
          return 'dialogue';
        }
        return 'clear';
      }).catch(() => 'error');
      if (state === 'clear') { stable++; if (stable >= 3) return true; }
      else stable = 0;
      await sleep(400);
    }
    return false;
  }

  // 会話を進めながら戦闘開始(battleState)を待つ
  async function advanceUntilBattle(page, timeoutMs) {
    const t0 = Date.now();
    while (Date.now() - t0 < timeoutMs) {
      const s = await ev(page, () => {
        const inBattle = typeof battleState !== 'undefined' && !!battleState;
        if (!inBattle && typeof dialogueOpen !== 'undefined' && dialogueOpen) {
          if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
        }
        return { inBattle };
      }).catch(() => null);
      if (s && s.inBattle) return true;
      await sleep(250);
    }
    return false;
  }

  function readIntro(page) {
    return ev(page, () => {
      const el = document.getElementById('trainer-battle-intro');
      const art = document.getElementById('trainer-battle-intro-art');
      const name = document.getElementById('trainer-battle-intro-name');
      const call = document.getElementById('trainer-battle-intro-call');
      const rect = el ? el.getBoundingClientRect() : null;
      const artRect = art ? art.getBoundingClientRect() : null;
      const callRect = call ? call.getBoundingClientRect() : null;
      const inView = (r) => !!r && r.width > 0 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
      return {
        shown: !!(el && el.classList.contains('show')),
        leaving: !!(el && el.classList.contains('leaving')),
        visibleFn: typeof window.isTrainerBattleIntroVisible === 'function' ? window.isTrainerBattleIntroVisible() : null,
        name: name ? name.textContent : '',
        call: call ? call.textContent : '',
        artBg: art ? art.style.backgroundImage : '',
        artInView: inView(artRect),
        callInView: inView(callRect),
        overlayInView: inView(rect),
        inBattle: typeof battleState !== 'undefined' && !!battleState,
        battleTitle: document.getElementById('battle-title')?.textContent || '',
      };
    }).catch(() => null);
  }

  async function waitIntroVisible(page, timeoutMs) {
    const t0 = Date.now();
    while (Date.now() - t0 < timeoutMs) {
      const s = await readIntro(page);
      if (s && s.shown) return { state: s, waitedMs: Date.now() - t0 };
      await sleep(100);
    }
    return null;
  }

  async function waitIntroHidden(page, timeoutMs) {
    const t0 = Date.now();
    while (Date.now() - t0 < timeoutMs) {
      const s = await readIntro(page);
      if (s && !s.shown) return { state: s, waitedMs: Date.now() - t0 };
      await sleep(100);
    }
    return null;
  }

  async function bootToStage2(page) {
    await page.route('https://fonts.googleapis.com/**', (r) => r.abort());
    await page.route('https://fonts.gstatic.com/**', (r) => r.abort());
    await page.addInitScript(() => {
      try {
        localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({
          renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 0,
        }));
      } catch (e) { /* noop */ }
    });
    page.on('pageerror', (e) => log('pageerror: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error') log('console.error: ' + m.text().slice(0, 300)); });
    async function waitTitleReady() {
      const t0 = Date.now();
      let lastLog = 0;
      for (;;) {
        if (Date.now() - t0 > 1800000) throw new Error('タイトルが操作可能にならない');
        const s = await ev(page, () => {
          const btn = document.getElementById('btn-title-new');
          const title = document.getElementById('title-screen');
          return {
            btn: !!btn,
            btnBox: !!btn && btn.getBoundingClientRect().width > 0,
            titleDisplay: title ? getComputedStyle(title).display : null,
            scripts: typeof showDialogue === 'function',
            readyState: document.readyState,
          };
        }).catch(() => null);
        if (s && s.btn && s.scripts) break;
        if (Date.now() - lastLog > 30000) {
          lastLog = Date.now();
          await log(`タイトル待ち: ${JSON.stringify(s)} (${Math.round((Date.now() - t0) / 1000)}s)`);
        }
        await sleep(2000);
      }
    }
    await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'domcontentloaded', timeout: 600000 });
    await log('goto完了、タイトル待ち1');
    await waitTitleReady();
    await log('タイトル到達1、セーブ消去');
    await sleep(3000);
    for (let i = 0; i < 10; i++) {
      try { await ev(page, () => { localStorage.clear(); sessionStorage.clear(); }); break; }
      catch (e) { await sleep(2000); }
    }
    for (let i = 0; i < 5; i++) {
      try { await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 }); break; }
      catch (e) { await log('reload再試行: ' + e.message); await sleep(3000); }
    }
    await log('リロード完了、タイトル待ち2');
    await waitTitleReady();
    await log('タイトル到達2、はじめから');
    await ev(page, () => document.getElementById('btn-title-new').click());
    for (let i = 0; i < 160; i++) {
      const st = await ev(page, () => ({
        confirm: window.confirmDialogOpen === true,
        appearance: document.getElementById('appearance-modal')?.classList.contains('show'),
      })).catch(() => ({}));
      if (st.appearance) break;
      if (st.confirm) { await ev(page, () => document.getElementById('btn-generic-confirm-yes').click()); break; }
      await sleep(500);
    }
    {
      const t0 = Date.now();
      for (;;) {
        if (Date.now() - t0 > 600000) throw new Error('見た目選択が出ない');
        const ok = await ev(page, () => {
          const b = document.getElementById('btn-appearance-start');
          return !!b && b.getBoundingClientRect().width > 0;
        }).catch(() => false);
        if (ok) break;
        await sleep(2000);
      }
    }
    await ev(page, () => document.getElementById('btn-appearance-start').click());
    await log('見た目選択を確定、島到達待ち');
    {
      const t0 = Date.now();
      let lastLog = 0;
      for (;;) {
        if (Date.now() - t0 > 1800000) throw new Error('島で動けるようにならない');
        if (Date.now() - lastLog > 30000) { lastLog = Date.now(); await log(`島到達待ち ${Math.round((Date.now() - t0) / 1000)}秒`); }
        const s = await ev(page, () => ({
          cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
          dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
          island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
          overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
          nameModal: (() => { const el = document.getElementById('name-input-modal'); return !!el && (el.classList.contains('show') || getComputedStyle(el).display !== 'none'); })(),
          confirm: window.confirmDialogOpen === true,
          quiz: (() => { const q = document.getElementById('shrine-quiz-modal'); return !!q && getComputedStyle(q).display !== 'none'; })(),
        })).catch(() => null);
        if (!s) { await sleep(500); continue; }
        if (s.confirm) { await ev(page, () => document.getElementById('btn-generic-confirm-yes')?.click()); await sleep(400); continue; }
        if (s.quiz) {
          await ev(page, () => {
            const next = document.getElementById('btn-shrine-quiz-next');
            if (next && next.style.display !== 'none') { next.click(); return; }
            document.querySelector('#shrine-quiz-options button')?.click();
          });
          await sleep(400); continue;
        }
        if (s.nameModal) {
          await ev(page, () => { const i = document.getElementById('player-name-input'); if (i) i.value = 'てすと'; document.getElementById('name-confirm-btn')?.click(); });
          await sleep(400); continue;
        }
        if (s.dlg) { await ev(page, () => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); await sleep(150); continue; }
        if (!s.cut && s.island && s.overlay) break;
        await sleep(400);
      }
    }
    await ev(page, () => { const b = document.getElementById('btn-login-bonus-close'); if (b) b.click(); });
    await drainDialogues(page, 60000);
    await log('島に到達、ステージ2へ');
    await ev(page, () => { if (typeof closeIslandOverlay === 'function') closeIslandOverlay(); window.reloadCurrentStage(2); });
    {
      const t0 = Date.now();
      let entered = false;
      while (Date.now() - t0 < 300000) {
        const s = await ev(page, () => ({
          stageNo: typeof currentStageNo !== 'undefined' ? currentStageNo : null,
          player: typeof player !== 'undefined' && !!player,
          trainer: (() => { try { return typeof mazeTrainers !== 'undefined' && mazeTrainers.length > 0; } catch (e) { return false; } })(),
          dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        })).catch(() => null);
        if (s && s.stageNo === 2 && s.player && s.trainer) { entered = true; break; }
        if (s && s.dlg) await ev(page, () => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {});
        await sleep(800);
      }
      if (!entered) throw new Error('ステージ2のトレーナーが見つからない');
    }
    await ev(page, () => {
      try { gfxChangeSettings({ renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 0 }); } catch (e) { /* noop */ }
      try { renderer.setPixelRatio(0.3); window.dispatchEvent(new Event('resize')); } catch (e) { /* noop */ }
    });
    await drainDialogues(page, 120000);
  }

  async function startTrainerBattleViaChallenge(page) {
    await ev(page, () => { window.startTrainerChallenge(mazeTrainers[0]); });
    return advanceUntilBattle(page, 180000);
  }

  async function endCurrentBattle(page) {
    await ev(page, () => { if (typeof window.endBattle === 'function') window.endBattle(); }).catch(() => {});
    const t0 = Date.now();
    while (Date.now() - t0 < 120000) {
      const s = await ev(page, () => ({
        inBattle: typeof battleState !== 'undefined' && !!battleState,
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      })).catch(() => null);
      if (s && s.dlg) await ev(page, () => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {});
      if (s && !s.inBattle && !s.dlg) return true;
      await sleep(400);
    }
    return false;
  }

  for (const { label, viewport } of selected) {
    await log(`=== ${label} ${viewport.width}x${viewport.height} ===`);
    const page = await browser.newPage({ viewport });
    try {
      await bootToStage2(page);
      check(`[${label}] ステージ2のトレーナーに到達`, true);

      // ①② トレーナー戦: 演出が出て、自動で消える
      const battleStarted = await startTrainerBattleViaChallenge(page);
      check(`[${label}] トレーナー戦が始まる`, battleStarted);
      const shown = await waitIntroVisible(page, 30000);
      check(`[${label}] 開始演出が表示される`, !!shown);
      if (shown) {
        const s = shown.state;
        check(`[${label}] トレーナーの名前が出る`, s.name === 'トレーナーのミキ', s.name);
        check(`[${label}] 「バトル！」が出る`, s.call === 'バトル！', s.call);
        check(`[${label}] アイコン画像が貼られている`, s.artBg.includes('data:image'), s.artBg.slice(0, 40));
        check(`[${label}] アイコンと文字が画面内に収まる`, s.artInView && s.callInView && s.overlayInView,
          `art=${s.artInView} call=${s.callInView} overlay=${s.overlayInView}`);
        await page.screenshot({ path: path.join(OUT, `trainer-intro-${label}.png`) });
        const shotState = await readIntro(page);
        check(`[${label}] 撮影時点で演出が見えている`, !!(shotState && shotState.shown),
          shotState ? `shown=${shotState.shown} leaving=${shotState.leaving}` : 'no state');
        const hidden = await waitIntroHidden(page, 30000);
        check(`[${label}] 自動で消えて戦闘画面になる`, !!hidden && hidden.state.inBattle,
          hidden ? `waited=${hidden.waitedMs}ms title=${hidden.state.battleTitle}` : 'timeout');
        await page.screenshot({ path: path.join(OUT, `trainer-battle-after-${label}.png`) });
      }
      check(`[${label}] 戦闘を終えられる`, await endCurrentBattle(page));

      // ③ 通常エンカウントでは出ない
      await ev(page, () => {
        const pool = (typeof STAGE_MOB_TYPE_IDX !== 'undefined' && STAGE_MOB_TYPE_IDX[2]) || [0, 2, 3, 4, 5];
        const type = ENEMY_TYPES[pool[0]];
        const hp = (typeof window.scaleEnemyHp === 'function') ? window.scaleEnemyHp(type.baseHp) : type.baseHp;
        actuallyStartBattle({ type, hp, maxHp: hp, alive: true, isBoss: false, mesh: null, atkDebuffMult: 1, atkDebuffTurns: 0, bound: false });
      });
      let normalShown = false;
      {
        const t0 = Date.now();
        while (Date.now() - t0 < 4000) {
          const s = await readIntro(page);
          if (s && s.shown) { normalShown = true; break; }
          await sleep(150);
        }
      }
      check(`[${label}] 通常エンカウントでは演出が出ない`, !normalShown);
      await page.screenshot({ path: path.join(OUT, `normal-battle-${label}.png`) });
      check(`[${label}] 通常戦闘を終えられる`, await endCurrentBattle(page));

      // ④ タップで短縮できる(再戦)
      {
        const t0 = Date.now();
        let ready = false;
        while (Date.now() - t0 < 60000) {
          const s = await ev(page, () => {
            try { return typeof mazeTrainers !== 'undefined' && mazeTrainers[0] && !mazeTrainers[0].inBattle; } catch (e) { return false; }
          }).catch(() => false);
          if (s) { ready = true; break; }
          await sleep(400);
        }
        check(`[${label}] トレーナーが再戦できる状態に戻る`, ready);
      }
      const rematchStarted = await startTrainerBattleViaChallenge(page);
      check(`[${label}] 再戦が始まる`, rematchStarted);
      const shown2 = await waitIntroVisible(page, 30000);
      check(`[${label}] 再戦でも演出が出る`, !!shown2);
      if (shown2) {
        await sleep(500); // タップガード(250ms)を過ぎる
        const tapAt = Date.now();
        await page.mouse.click(viewport.width / 2, viewport.height / 2);
        const hidden2 = await waitIntroHidden(page, 10000);
        check(`[${label}] タップで短縮できる`, !!hidden2 && hidden2.waitedMs < 5000,
          hidden2 ? `tap→hidden ${hidden2.waitedMs}ms (tapAt+${Date.now() - tapAt}ms)` : 'timeout');
        await page.screenshot({ path: path.join(OUT, `trainer-intro-skip-${label}.png`) });
      }
      check(`[${label}] 再戦を終えられる`, await endCurrentBattle(page));
    } catch (e) {
      check(`[${label}] シナリオ完走`, false, e.message);
      await page.screenshot({ path: path.join(OUT, `error-${label}.png`) }).catch(() => {});
    } finally {
      await page.close().catch(() => {});
    }
  }
} catch (e) {
  check('E2E実行', false, e.message);
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
  fs.writeFileSync(path.join(OUT, reportName), JSON.stringify({ passed, failed, results }, null, 2));
  console.log(`\n結果: ${passed} pass / ${failed} fail`);
  process.exit(failed > 0 ? 1 : 0);
}
