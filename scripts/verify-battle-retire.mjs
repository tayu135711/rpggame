// 戦闘リタイアの実画面確認 (2026/12/09 追加)
// 使い方: npm run build のあと node scripts/verify-battle-retire.mjs
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'battle-retire');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8977;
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
    const run = document.getElementById('btn-run');
    const r = b?.getBoundingClientRect();
    const rr = run?.getBoundingClientRect();
    const overlap = (a, c) => !!a && !!c && a.left < c.right && c.left < a.right && a.top < c.bottom && c.top < a.bottom;
    const cards = Array.from(document.querySelectorAll('.ally-card')).map((el) => el.getBoundingClientRect());
    // 2026/12/10 追加(配置変更): コマンドボタン全件との距離を測り、誤タップしにくい分離を数値で示す。
    // 距離は矩形同士の最短距離(重なっていれば0)。あわせて「リタイアは画面左側・コマンドは右側」の
    // 左右分離と、コマンド欄の外にあることも確認する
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
    const minGap = gaps.length ? Math.min(...gaps.map((g) => g.gap)) : null;
    const actions = document.getElementById('battle-actions');
    const actionsRect = actions?.getBoundingClientRect();
    return {
      visible: !!r && r.width > 0 && r.height > 0,
      disabled: !!b?.disabled,
      runDisabled: !!run?.disabled,
      label: b?.textContent?.trim(),
      inViewport: !!r && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
      overlapsCard: cards.some((c) => overlap(r, c)),
      outsideActions: !!b && !!actions && !actions.contains(b),
      overlapsCommand: cmdRects.some((x) => overlap(r, x.rect)),
      minGapToCommand: minGap,
      gaps,
      retireCenterX: r ? Math.round(r.left + r.width / 2) : null,
      actionsLeft: actionsRect ? Math.round(actionsRect.left) : null,
      viewportW: innerWidth,
      rect: r ? { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } : null,
      runRect: rr ? { x: Math.round(rr.x), y: Math.round(rr.y) } : null,
    };
  });

  const doRetire = async () => {
    await clickSel('#btn-battle-retire-cmd');
    const opened = await waitInPage(`() => window.confirmDialogOpen === true`, 60000);
    if (!opened) return false;
    await clickSel('#btn-generic-confirm-yes');
    return waitInPage(`() => { const g=(n)=>{try{return eval(n)}catch(e){return undefined}}; const o=document.getElementById('island-overlay'); return !g('battleState') && !!o && o.style.display !== 'none'; }`, 120000);
  };

  // ================= PC広画面 =================
  await launchPage({ width: 640, height: 400 });
  for (let attempt = 0; attempt < 3; attempt++) {
    try { await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 }); break; }
    catch (e) { if (attempt === 2) throw e; await sleep(3000); }
  }
  await ensureIsland({ width: 1280, height: 720 });
  logLine('PC: 島に到達');

  const startBattleRetry = async (kind) => {
    for (let i = 0; i < 3; i++) {
      const st = await startBattleWait(kind);
      logLine('  [battle] ' + st);
      if (st === 'ready') return st;
      // リロード等で文脈が壊れたら島へ戻して再試行する
      await ensureIsland(null).catch(() => {});
    }
    return 'failed';
  };

  const readCoins = () => ev(() => {
    try { const c = eval('coins'); if (typeof c === 'number') return c; } catch (e) { /* noop */ }
    try { const s = JSON.parse(localStorage.getItem('capture_rpg_save_v1') || '{}'); return typeof s.coins === 'number' ? s.coins : null; } catch (e) { return null; }
  });
  const coins0 = await readCoins();
  const st1 = await startBattleRetry('normal');
  logLine('  [battle] ' + st1);
  check('PC: 通常戦闘が始まりコマンド選択になる', st1 === 'ready');
  // コマンドが有効になりレイアウトが確定する瞬間を待つ(敵ターン中は無効になるため)
  for (let i = 0; i < 60; i++) {
    const en = await ev(() => { const b = document.getElementById('btn-battle-retire-cmd'); if (!b || b.disabled) return false; const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
    if (en) break;
    await sleep(1000);
  }
  const m1 = await measureRetire();
  logLine('  measure: ' + JSON.stringify(m1));
  check('PC: リタイアボタンが見えて押せる', m1?.visible && !m1.disabled && m1.label === 'リタイア');
  check('PC: リタイアボタンが画面内にある', m1?.inViewport === true);
  check('PC: リタイアボタンが味方カードと重ならない', m1?.overlapsCard === false);
  // 2026/12/10 追加(配置変更): 誤タップ防止の分離を数値で固定する。コマンドボタンとの最短距離が
  // 十分に離れていること(隣接グリッドの間隔6pxとは桁違い)、左右で分かれていることを見る
  check('PC: リタイアはコマンド欄の外にある', m1?.outsideActions === true);
  check('PC: リタイアがコマンドボタンと重ならない', m1?.overlapsCommand === false);
  check('PC: リタイアとコマンドボタンの最短距離が100px以上ある', typeof m1?.minGapToCommand === 'number' && m1.minGapToCommand >= 100, 'minGap=' + m1?.minGapToCommand);
  check('PC: リタイアは画面左側・コマンド欄は右側にある', m1?.retireCenterX < m1?.viewportW / 2 && m1?.actionsLeft > m1?.viewportW / 2);
  await shot('retire-pc-battle.png');

  await clickSel('#battle-menu-button');
  await sleep(600);
  const menuInfo = await ev(() => {
    const p = document.getElementById('battle-menu-panel');
    const r = p?.getBoundingClientRect();
    return { open: !!p && p.style.display !== 'none', text: p?.textContent || '', h: r ? Math.round(r.height) : 0 };
  });
  check('PC: 戦闘メニューに長い説明がない', menuInfo?.open && !menuInfo.text.includes('たたかいかた') && !menuInfo.text.includes('コマンドの意味'));
  check('PC: 戦闘メニューにリタイアボタンがある', menuInfo?.text.includes('リタイア'));
  await shot('retire-pc-menu.png');
  await clickSel('#btn-battle-menu-close');
  await sleep(400);

  await clickSel('#btn-battle-retire-cmd');
  const confOpen = await waitInPage(`() => window.confirmDialogOpen === true`, 60000);
  const conf1 = await ev(() => ({
    msg: document.getElementById('generic-confirm-message')?.textContent || '',
    yes: document.getElementById('btn-generic-confirm-yes')?.textContent,
  }));
  check('PC: リタイア確認ダイアログが出る', confOpen === true && conf1?.yes === 'リタイアする');
  check('PC: 確認文に報酬なしが書いてある', conf1?.msg.includes('報酬は もらえません'));
  await shot('retire-pc-confirm.png');
  await clickSel('#btn-generic-confirm-no');
  await sleep(600);
  check('PC: やめると戦闘が続く', await ev(() => !!eval('battleState')) === true);

  check('PC: リタイアで戦闘が終わり島へ戻る', await doRetire() === true);
  const coins1 = await readCoins();
  check('PC: リタイアでコインが減らない', coins1 === coins0, `before=${coins0} after=${coins1}`);
  await shot('retire-pc-island.png');

  // ボス戦(逃走不可)でもリタイアできる
  const st2 = await startBattleRetry('boss');
  check('PC: ボス戦が始まる', st2 === 'ready');
  await sleep(800);
  const mBoss = await measureRetire();
  check('PC: ボス戦では「にげる」が押せない', mBoss?.runDisabled === true);
  check('PC: ボス戦でもリタイアは押せる', mBoss?.visible && mBoss.disabled === false);
  await shot('retire-pc-boss.png');
  check('PC: ボス戦リタイアで島へ戻る', await doRetire() === true);

  // 協力(1人挑戦)のリタイア
  await ensureIsland(null).catch(() => {});
  await ev(() => { window.CoopBattle._startSolo('easy', 'party'); });
  // ロビーで「準備OK」→「戦闘開始！」を押す
  for (let i = 0; i < 60; i++) {
    const st = await ev(() => {
      const atk = document.getElementById('btn-normal-atk');
      if (atk && atk.getClientRects().length > 0 && !atk.disabled) return 'battle';
      const start = document.querySelector('.coop-start-btn');
      if (start && !start.disabled) { start.click(); return 'start-clicked'; }
      const ready = document.querySelector('.coop-ready-btn');
      if (ready && !ready.disabled && !ready.textContent.includes('済み')) { ready.click(); return 'ready-clicked'; }
      return 'waiting';
    });
    if (st === 'battle' || st === 'start-clicked') break;
    await sleep(1000);
  }
  const coopReady = await waitInPage(`() => { const b=document.getElementById('btn-normal-atk'); return !!b && b.getClientRects().length>0 && !b.disabled; }`, 420000);
  check('PC: 協力戦闘が始まる', coopReady === true);
  await sleep(800);
  const mCoop = await measureRetire();
  check('PC: 協力戦闘でもリタイアが押せる', mCoop?.visible && !mCoop.disabled);
  await shot('retire-pc-coop.png');

  // 2人分の表示で離脱バッジを確認(表示シミュレーション)
  await ev(() => {
    const cb = window.CoopBattle;
    const mk = (name, typeName, el, owner) => cb._snapshot({ name, typeRef: { name: typeName, element: el }, element: el, level: 20, maxHp: 400, hp: 400, atk: 50, maxMp: 30, mp: 30 }, owner);
    const st = cb._initialState('easy', [mk('あかり', 'チョコドロップ', 'dark', 'm1'), mk('ぼたん', 'ドーナツリング', 'fire', 'm2')]);
    cb._setupDisplay(st, 'm1', 'm1');
    const s = cb._session();
    battleState = { enemies: [s.bossEnemy], targetIdx: 0, forkUsesRemaining: 0, faintedEnemies: [] };
    window.battleState = battleState;
    cb._sync();
    if (typeof placeBattleModels === 'function') placeBattleModels();
    if (typeof updateAllyHpList === 'function') updateAllyHpList();
    if (typeof updateEnemyTargetRow === 'function') updateEnemyTargetRow();
  });
  await sleep(800);
  await ev(() => { window.CoopBattle._hostMarkRetired('m2'); });
  await sleep(800);
  const leaveInfo = await ev(() => {
    const cards = Array.from(document.querySelectorAll('.ally-card'));
    return {
      badge: cards.some((c) => c.textContent.includes('離脱')),
      retiredClass: cards.some((c) => c.classList.contains('coop-retired')),
      stillFighting: !!eval('battleState') && !window.CoopBattle._session().state.finished,
    };
  });
  check('PC: 協力で離脱した人のカードに「離脱」が出る', leaveInfo?.badge === true && leaveInfo.retiredClass === true);
  check('PC: 1人離脱しても戦闘は続く', leaveInfo?.stillFighting === true);
  await shot('retire-pc-coop-leave.png');
  await ev(() => { window.CoopBattle._retireBattle(); });
  await sleep(1500);
  const coopAfter = await ev(() => {
    const o = document.getElementById('island-overlay');
    return { island: !!o && o.style.display !== 'none', coopActive: window.coopBattleActive === true };
  });
  check('PC: 協力リタイアで島へ戻り協力画面が閉じる', coopAfter?.island === true && coopAfter.coopActive === false);
  await shot('retire-pc-coop-island.png');

  // ================= スマホ横持ち =================
  await page.setViewportSize({ width: 844, height: 390 }).catch(() => {});
  await sleep(1200);
  const st3 = await startBattleRetry('normal');
  check('SP: 通常戦闘が始まる', st3 === 'ready');
  for (let i = 0; i < 60; i++) {
    const en = await ev(() => { const b = document.getElementById('btn-battle-retire-cmd'); if (!b || b.disabled) return false; const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
    if (en) break;
    await sleep(1000);
  }
  const mSp = await measureRetire();
  logLine('  measure: ' + JSON.stringify(mSp));
  check('SP: リタイアボタンが見えて押せる', mSp?.visible && !mSp.disabled);
  check('SP: リタイアボタンが画面内にある', mSp?.inViewport === true);
  check('SP: リタイアボタンが味方カードと重ならない', mSp?.overlapsCard === false);
  // 2026/12/10 追加(配置変更): スマホ横持ちでも誤タップしにくい分離であることを数値で固定する
  check('SP: リタイアはコマンド欄の外にある', mSp?.outsideActions === true);
  check('SP: リタイアがコマンドボタンと重ならない', mSp?.overlapsCommand === false);
  check('SP: リタイアとコマンドボタンの最短距離が100px以上ある', typeof mSp?.minGapToCommand === 'number' && mSp.minGapToCommand >= 100, 'minGap=' + mSp?.minGapToCommand);
  check('SP: リタイアは画面左側・コマンド欄は右側にある', mSp?.retireCenterX < mSp?.viewportW / 2 && mSp?.actionsLeft > mSp?.viewportW / 2);
  await shot('retire-sp-battle.png');
  // 2026/12/10 追加(配置変更): もう1つのスマホ横持ちサイズ(915×412)でも分離を測る
  await page.setViewportSize({ width: 915, height: 412 }).catch(() => {});
  await sleep(1200);
  const mSp2 = await measureRetire();
  logLine('  measure(915x412): ' + JSON.stringify(mSp2));
  check('SP2: リタイアボタンが画面内にある', mSp2?.inViewport === true);
  check('SP2: リタイアがコマンドボタン・味方カードと重ならない', mSp2?.overlapsCommand === false && mSp2?.overlapsCard === false);
  check('SP2: リタイアとコマンドボタンの最短距離が100px以上ある', typeof mSp2?.minGapToCommand === 'number' && mSp2.minGapToCommand >= 100, 'minGap=' + mSp2?.minGapToCommand);
  await shot('retire-sp2-battle.png');
  await page.setViewportSize({ width: 844, height: 390 }).catch(() => {});
  await sleep(800);
  await clickSel('#battle-menu-button');
  await sleep(600);
  await shot('retire-sp-menu.png');
  await clickSel('#btn-battle-menu-close');
  await sleep(400);
  await clickSel('#btn-battle-retire-cmd');
  await waitInPage(`() => window.confirmDialogOpen === true`, 60000);
  await shot('retire-sp-confirm.png');
  check('SP: リタイアで島へ戻る', await doRetire() === true);
  await shot('retire-sp-island.png');

  logLine(`\n結果: ${passed} passed / ${failed} failed`);
} catch (err) {
  logLine('[FATAL] ' + String(err && err.stack || err).slice(0, 1000));
  failed++;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
process.exit(failed ? 1 : 0);
