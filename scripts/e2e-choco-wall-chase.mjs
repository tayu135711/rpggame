// チョコのかべ(壁ミミック)の追跡確認 (2026/12/13 追加)
//   ユーザー指示「姿が出たらすぐ戦闘に入るのではなく、プレイヤーは移動できるけれど
//   追いつけないほど速く向かってくる形」の実ブラウザ確認。
//   ① ステージ2で壁ミミックに近づく → 剥がれても即戦闘にならない
//   ② プレイヤーはダッシュで移動できるが、板チョコが追いついて戦闘になる
//   ③ 壁際(エンカウント距離内)で剥がれても溜め中は戦闘にならず、その後捕まる
// 使い方: npm run build のあと node scripts/e2e-choco-wall-chase.mjs
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'choco-wall-chase');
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
  const ctx = await browser.newContext({ viewport: { width: 960, height: 600 }, serviceWorkers: 'block' });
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

  /* ===== 共通: ステージへ入り、落とし穴に入って遷移先を測る ===== */
  // SW再読込で実行コンテキストが切れることがあるため、evaluate は再試行し、
  // ステージから外れていたら島経由で入り直す。
  const safeEv = async (fn, arg) => {
    for (let i = 0; i < 10; i++) {
      try { return await page.evaluate(fn, arg); }
      catch (e) { await sleep(1000); }
    }
    return null;
  };
  const readStageState = () => safeEv(() => {
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    return {
      stage: G('currentStageNo'),
      hasPlayer: !!window.player,
      island: !!G('islandPlayer'),
    };
  });
  async function enterStageRaw(stageNo) {
    await safeEv((n) => { closeIslandOverlay(); reloadCurrentStage(n); }, stageNo);
    await sleep(2500);
    await drainDialogues(15000);
    // エンカウント回避のためフィールドの敵を取り除く
    await safeEv(() => { const G = (name) => { try { return eval(name); } catch (e) { return undefined; } }; const es = G('enemies'); if (Array.isArray(es)) es.length = 0; });
  }
  async function ensureInStage(stageNo) {
    for (let attempt = 0; attempt < 4; attempt++) {
      // ステージ入場もページ内で完結させる (外側の evaluate 往復を減らす)
      const ok = await Promise.race([page.evaluate(async (n) => {
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
        const clearEnemies = () => { const es = G('enemies'); if (Array.isArray(es)) es.length = 0; };
        const drainDialogue = async (budgetMs) => {
          const t0 = Date.now();
          while (Date.now() - t0 < budgetMs) {
            clearEnemies();
            const notice = document.getElementById('daily-notice-modal');
            if (notice && notice.classList.contains('show')) { document.getElementById('btn-daily-notice-ok')?.click(); await sleep(250); continue; }
            const lb = document.getElementById('btn-login-bonus-close');
            if (lb && lb.getClientRects().length > 0) { lb.click(); await sleep(250); continue; }
            if (G('confirmDialogOpen') === true) { document.getElementById('btn-generic-confirm-no')?.click(); await sleep(250); continue; }
            if (G('dialogueChoiceOpen') === true) {
              const b = document.querySelector('.quiz-option-btn');
              if (b) { b.click(); await sleep(300); continue; }
            }
            if (G('dialogueOpen') === true) {
              if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
              await sleep(200); continue;
            }
            return true;
          }
          return false;
        };
        const t0 = Date.now();
        while (Date.now() - t0 < 480000) {
          if (G('currentStageNo') === n && window.player) {
            clearEnemies();
            // 残ったオーバーレイがあるとフィールド更新が止まるため掃除する
            if (typeof window.closeAllVisibleOverlays === 'function') window.closeAllVisibleOverlays();
            return true;
          }
          if (G('islandPlayer')) {
            try { closeIslandOverlay(); } catch (e) {}
            try { reloadCurrentStage(n); } catch (e) {}
            await sleep(2500);
            await drainDialogue(60000);
            clearEnemies();
            if (typeof window.closeAllVisibleOverlays === 'function') window.closeAllVisibleOverlays();
            continue;
          }
          await sleep(500);
        }
        return G('currentStageNo') === n && !!window.player;
      }, stageNo).catch(() => false), sleep(240000).then(() => false)]);
      if (ok) return true;
      const status = await bootInPage(90000);
      logLine('  [reboot] ' + status);
      if (status === 'cutscene') await page.mouse.click(480, 300).catch(() => {});
      await sleep(500);
    }
    const s = await readStageState();
    return !!(s && s.stage === stageNo && s.hasPlayer);
  }
  const enterStage = ensureInStage;
  /* ===== チョコのかべ(壁ミミック)の追跡(ステージ2) ===== */
  const readChoco = () => safeEv(() => {
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    const es = G('enemies') || [];
    const choco = es.find((e) => e && e.isChocoBar && e.alive);
    const mimics = typeof window.getWallMimics === 'function' ? window.getWallMimics() : [];
    const bs = G('battleState');
    return {
      stage: G('currentStageNo'),
      titleOpen: G('titleScreenOpen'),
      player: window.player ? { x: window.player.position.x, z: window.player.position.z } : null,
      mimic: mimics.length ? { x: mimics[0].x, z: mimics[0].z, axis: mimics[0].axis, popped: mimics[0].popped } : null,
      choco: choco ? {
        x: choco.mesh.position.x, z: choco.mesh.position.z,
        chaseEvent: !!choco.chaseEvent, speed: choco.chaseEventSpeed || null,
      } : null,
      inBattle: !!bs,
      battleEnemyNames: bs && Array.isArray(bs.enemies) ? bs.enemies.map((e) => e.type && e.type.name) : [],
    };
  });
  const waitFor = async (fn, timeoutMs, label) => {
    const t0 = Date.now();
    for (;;) {
      const v = await fn();
      if (v) return v;
      if (Date.now() - t0 > timeoutMs) { logLine('  [timeout] ' + label); return null; }
      await sleep(250);
    }
  };
  async function readyInStage2() {
    check('ステージ2に入った', await enterStage(2));
    let ready = false;
    for (let attempt = 0; attempt < 6 && !ready; attempt++) {
      ready = await page.evaluate(() => {
        if (typeof window.closeTitleScreen === 'function') window.closeTitleScreen();
        const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
        return !!(window.player && typeof window.getWallMimics === 'function'
          && window.getWallMimics().length > 0 && G('currentStageNo') === 2 && G('titleScreenOpen') === false);
      }).catch(() => false);
      if (!ready) { await enterStage(2).catch(() => {}); await sleep(1500); }
    }
    check('壁ミミックのあるフロアでフィールド更新が動く', ready);
    // 入場時の会話が開いたままだとサプライズ更新が止まるので閉じ切る
    for (let i = 0; i < 3; i++) { if (await drainDialogues(120000)) break; }
    // 他の敵を取り除いて板チョコだけにする
    await safeEv(() => { const G = (name) => { try { return eval(name); } catch (e) { return undefined; } }; const es = G('enemies'); if (Array.isArray(es)) es.length = 0; });
    return ready;
  }
  // 壁の面に垂直な方向で、プレイヤーが立てる側(壁に重ならない側)を選ぶ
  async function pickSide(mimic, dist) {
    return safeEv(({ m, d }) => {
      const tries = m.axis === 'x'
        ? [{ x: m.x + d, z: m.z }, { x: m.x - d, z: m.z }]
        : [{ x: m.x, z: m.z + d }, { x: m.x, z: m.z - d }];
      for (const t of tries) {
        const blocked = typeof collidesWithWalls === 'function' && collidesWithWalls(t.x, t.z, 0.4);
        const allowed = typeof isFieldPositionAllowed !== 'function' || isFieldPositionAllowed(t.x, t.z);
        if (!blocked && allowed) return t;
      }
      return tries[0];
    }, { m: mimic, d: dist });
  }

  /* --- ①② 剥がれても即戦闘にならず、ダッシュで逃げても追いつかれる --- */
  if (await readyInStage2()) {
    const st0 = await readChoco();
    check('壁ミミックが配置されている', !!st0.mimic && !st0.mimic.popped, JSON.stringify(st0.mimic));
    const spot = await pickSide(st0.mimic, 2.2);
    // 逃げる向きは、壁に当たらず進めて壁ミミックから離れる方向を選ぶ
    const key = await safeEv(({ p, m }) => {
      const dirs = [
        { k: 'w', x: 0, z: -1 }, { k: 's', x: 0, z: 1 },
        { k: 'a', x: -1, z: 0 }, { k: 'd', x: 1, z: 0 },
      ];
      let best = 's'; let bestScore = -Infinity;
      for (const d of dirs) {
        let free = 0;
        for (let t = 0.5; t <= 3.0; t += 0.5) {
          const tx = p.x + d.x * t; const tz = p.z + d.z * t;
          const blocked = (typeof collidesWithWalls === 'function' && collidesWithWalls(tx, tz, 0.4))
            || (typeof checkCollision === 'function' && checkCollision(tx, tz, 0.5));
          if (blocked) break;
          free = t;
        }
        const gain = Math.hypot(p.x + d.x * free - m.x, p.z + d.z * free - m.z)
          - Math.hypot(p.x - m.x, p.z - m.z);
        const score = free + gain;
        if (score > bestScore) { bestScore = score; best = d.k; }
      }
      return best;
    }, { p: spot, m: st0.mimic });
    await safeEv((p) => { window.player.position.set(p.x, 0, p.z); }, spot);
    await page.keyboard.down('Shift');
    await page.keyboard.down(key);
    const popped = await waitFor(async () => {
      const s = await readChoco();
      return s && s.choco ? s : null;
    }, 30000, '板チョコの出現');
    check('近づくと板チョコが現れる', !!popped);
    if (popped) {
      check('現れた直後は戦闘になっていない', popped.inBattle === false);
      check('板チョコは追跡状態で逃げ切れない速さ(8.8)',
        popped.choco.chaseEvent === true && popped.choco.speed === 8.8, JSON.stringify(popped.choco));
      // 低FPS環境でも測れるよう、戦闘に入るまでの最大移動量を追う(撮影は後)
      let moved = 0;
      const moveT0 = Date.now();
      while (Date.now() - moveT0 < 30000) {
        const mid = await readChoco();
        if (mid && mid.player) {
          moved = Math.max(moved, Math.hypot(mid.player.x - spot.x, mid.player.z - spot.z));
        }
        if (moved > 0.3 || (mid && mid.inBattle)) break;
        await sleep(300);
      }
      // 低FPSでは溜め700msの間に数フレームしか進めないため、移動できたこと自体を見る
      check('姿が出たあとプレイヤーは移動できる', moved > 0.3, 'moved=' + moved.toFixed(2));
      await page.screenshot({ path: path.join(OUT, 'choco-popped.png'), timeout: 120000 }).catch(() => {});
      await page.screenshot({ path: path.join(OUT, 'choco-chasing.png'), timeout: 120000 }).catch(() => {});
      // 逃げ続けても追いつかれて戦闘になる(壁に当たって止まっても捕まる)
      const caught = await waitFor(async () => {
        const s = await readChoco();
        return s && s.inBattle ? s : null;
      }, 60000, '追いつかれて戦闘');
      await page.keyboard.up(key).catch(() => {});
      await page.keyboard.up('Shift').catch(() => {});
      check('ダッシュで逃げても追いつかれて戦闘になる', !!caught);
      if (caught) {
        check('戦闘相手は板チョコ', caught.battleEnemyNames.includes('板チョコ'),
          JSON.stringify(caught.battleEnemyNames));
      }
      await page.screenshot({ path: path.join(OUT, 'choco-caught-battle.png'), timeout: 120000 }).catch(() => {});
    } else {
      await page.keyboard.up(key).catch(() => {});
      await page.keyboard.up('Shift').catch(() => {});
    }
  }

  /* --- ③ 壁際(エンカウント距離内)で剥がれても溜め中は戦闘にならない --- */
  // 戦闘を終えてから入り直す(ページ再読込で新規開始し直すのが確実)
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 180000 }).catch(() => {});
  {
    const t0 = Date.now();
    for (;;) {
      if (Date.now() - t0 > 900000) break;
      const status = await bootInPage(90000);
      logLine('  [boot2] ' + status);
      if (status === 'island') break;
      if (status === 'cutscene') await page.mouse.click(480, 300).catch(() => {});
      await sleep(500);
    }
  }
  if (await readyInStage2()) {
    const st0 = await readChoco();
    const spot = await pickSide(st0.mimic, 1.0);
    await safeEv((p) => { window.player.position.set(p.x, 0, p.z); }, spot);
    const popped = await waitFor(async () => {
      const s = await readChoco();
      return s && s.choco ? s : null;
    }, 30000, '壁際での出現');
    check('壁際でも板チョコが現れる', !!popped);
    if (popped) {
      // 溜め(0.7秒)の間は接触していても戦闘にならない
      await sleep(300);
      const during = await readChoco();
      check('壁際で接触していても溜め中は戦闘にならない', !!during && during.inBattle === false);
      await page.screenshot({ path: path.join(OUT, 'choco-wallside-popped.png'), timeout: 120000 }).catch(() => {});
      const caught = await waitFor(async () => {
        const s = await readChoco();
        return s && s.inBattle ? s : null;
      }, 30000, '壁際で捕まる');
      check('立ち止まっていると捕まって戦闘になる(詰まない)', !!caught);
      await page.screenshot({ path: path.join(OUT, 'choco-wallside-battle.png'), timeout: 120000 }).catch(() => {});
    }
  }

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
