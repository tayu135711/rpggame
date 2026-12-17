// 協力ボスのスタンプ型定型文の実画面確認 (2026/12/17 追加)
// 使い方: npm run build のあと node scripts/e2e-coop-stamp-art.mjs
// PC横画面1280x720とPixel 8a横持ち相当740x360で、開いたスタンプ欄と届いた表示を撮る
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.env.COOP_STAMP_OUT || path.join(root, 'e2e-report', 'coop-stamp-art');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8981;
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
      args: ['--disable-gpu', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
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
          renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 30,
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
        sleep(90000).then(() => null),
      ]);
      if (!res || !res.data) {
        res = await Promise.race([
          cdpSession.send('Page.captureScreenshot', { format: 'png', fromSurface: false }),
          sleep(90000).then(() => null),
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


  // ================= 協力16体/8体/4体の画面崩れ検証 =================
  const LABEL = process.env.COOP_UI_LABEL || 'stamp';
  const setupCoop = async (count, bossKey) => ev(({ count, bossKey }) => {
    const cb = window.CoopBattle;
    const types = [
      ['チョコドロップ', 'dark'], ['ドーナツリング', 'fire'], ['まぐろ一太刀', 'water'], ['プリンスライム', 'light'],
      ['いちごおばけ', 'nature'], ['たこやき', 'fire'], ['ハンバーグ', 'dark'], ['メロンパン', 'light'],
    ];
    const owners = ['m1', 'm2', 'bot:b1', 'bot:b2'];
    const fighters = [];
    for (let i = 0; i < count; i++) {
      const owner = owners[Math.floor(i / 4) % owners.length];
      const [typeName, el] = types[i % types.length];
      const snap = cb._snapshot({
        name: typeName, typeRef: { name: typeName, element: el }, element: el,
        level: 30 + i, maxHp: 500 + i * 37, hp: Math.round((500 + i * 37) * (i % 5 === 3 ? 0.32 : i % 5 === 1 ? 0.68 : 1)),
        atk: 60, maxMp: 40, mp: 12 + (i % 20), isTrainer: i % 4 === 0,
      }, owner);
      if (owner.startsWith('bot:')) { snap.isBot = true; snap.botName = owner === 'bot:b1' ? 'れんしゅう相手40' : 'れんしゅう相手60'; }
      fighters.push(snap);
    }
    const st = cb._initialState(bossKey, fighters);
    st.botOwners = owners.filter((o) => o.startsWith('bot:'));
    st.botNames = { 'bot:b1': 'れんしゅう相手40', 'bot:b2': 'れんしゅう相手60' };
    st.turn = 3;
    if (bossKey === 'hard') { st.shield = 640; st.shieldMax = 1000; st.chargeTurns = 1; st.minions = [{ hp: 120, maxHp: 200, atk: 20 }, { hp: 40, maxHp: 200, atk: 20 }]; }
    cb._setupDisplay(st, 'm1', 'm1');
    const s = cb._session();
    s.displayNames = { m1: 'かけ', m2: 'ともだち', 'bot:b1': 'れんしゅう相手40', 'bot:b2': 'れんしゅう相手60' };
    s.submittedOwnersAll = new Set(['m2']);
    // 戦闘画面を開く(通常の協力開始と同じ入口を通す)
    const islandEl = document.getElementById('island-overlay');
    if (islandEl) islandEl.style.display = 'none';
    if (typeof window.startBattle === 'function') window.startBattle(s.bossEnemy);
    return { fighters: s.battleFighters ? s.battleFighters.length : 0 };
  }, { count, bossKey });
  const syncCoop = async () => ev(() => {
    const cb = window.CoopBattle;
    const s = cb._session();
    cb._sync(s.state);
    if (typeof placeBattleModels === 'function') placeBattleModels();
    if (typeof updateHpBar === 'function') updateHpBar();
    if (typeof updateAllyHpList === 'function') updateAllyHpList();
    if (typeof updateEnemyTargetRow === 'function') updateEnemyTargetRow();
    if (typeof window.updateBattleCamera === 'function') window.updateBattleCamera();
    return { enemies: (window.battleState && window.battleState.enemies || []).length, fighters: s.battleFighters.length };
  });
  const measure = async () => ev(() => {
    const rect = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom, visible: r.width > 0 && r.height > 0 && getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden' }; };
    const overlap = (a, b) => !!a && !!b && a.visible && b.visible && a.x < b.right && b.x < a.right && a.y < b.bottom && b.y < a.bottom;
    const cards = Array.from(document.querySelectorAll('.ally-card')).map((c) => {
      const r = rect(c);
      const nameEl = c.querySelector('.ally-card-name');
      const hpNum = c.querySelector('.hp-num');
      const apVal = c.querySelector('.ap-val');
      const clipped = (el) => !!el && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1);
      return {
        name: c.dataset.name, r,
        nameClipped: clipped(nameEl), hpClipped: clipped(hpNum), mpClipped: clipped(apVal),
        nameText: nameEl ? nameEl.textContent : '', hpText: hpNum ? hpNum.textContent : '', mpText: apVal ? apVal.textContent : '',
        compact: c.classList.contains('compact'),
      };
    });
    const list = rect(document.getElementById('ally-hp-list'));
    const bar = rect(document.getElementById('battle-bottom-bar'));
    const actions = rect(document.getElementById('battle-actions'));
    const retire = rect(document.getElementById('btn-battle-retire-cmd'));
    const stampBarEl = document.getElementById('coop-stamp-bar');
    const stampBar = rect(stampBarEl);
    const stampToggle = rect(document.getElementById('coop-stamp-toggle'));
    const infoBar = rect(document.getElementById('coop-info-bar'));
    const enemyFloat = rect(document.getElementById('enemy-hp-float'));
    const targetStack = rect(document.getElementById('enemy-target-stack'));
    const chips = Array.from(document.querySelectorAll('.enemy-target-chip')).map((c) => rect(c));
    const allOutWrap = rect(document.querySelector('#battle-actions .nutrition-allout-wrap'));
    const vw = window.innerWidth, vh = window.innerHeight;
    const cardOverflow = cards.filter((c) => !c.r || c.r.x < -1 || c.r.right > vw + 1 || c.r.y < -1 || c.r.bottom > vh + 1);
    const cardActionOverlap = cards.filter((c) => overlap(c.r, actions));
    const stampRetireOverlap = overlap(stampBar, retire) || overlap(stampToggle, retire);
    const stampActionOverlap = overlap(stampBar, actions) || overlap(stampToggle, actions);
    const topOverlap = overlap(infoBar, enemyFloat) || overlap(infoBar, targetStack) || overlap(enemyFloat, targetStack);
    const topOverflow = [infoBar, enemyFloat, targetStack].filter((r) => r && r.visible && (r.x < -1 || r.right > vw + 1 || r.y < -1));
    const models = (window.allyModels || []).map((m) => ({ x: m.position.x, z: m.position.z, baseX: m.userData.baseX, baseZ: m.userData.baseZ, visible: m.visible !== false }));
    const zs = [...new Set(models.map((m) => Math.round(m.baseZ * 100) / 100))];
    let minGap = Infinity;
    const vis = models.filter((m) => m.visible);
    for (let i = 0; i < vis.length; i++) for (let j = i + 1; j < vis.length; j++) {
      const d = Math.hypot(vis[i].baseX - vis[j].baseX, vis[i].baseZ - vis[j].baseZ);
      if (d < minGap) minGap = d;
    }
    return {
      vw, vh, cards: cards.length, compactCards: cards.filter((c) => c.compact).length,
      nameClipped: cards.filter((c) => c.nameClipped).map((c) => c.name),
      hpClipped: cards.filter((c) => c.hpClipped).length, mpClipped: cards.filter((c) => c.mpClipped).length,
      cardOverflow: cardOverflow.length, cardActionOverlap: cardActionOverlap.length,
      list, bar, actions, retire, stampBar, stampToggle, stampBarHidden: stampBarEl ? stampBarEl.hidden : null,
      stampRetireOverlap, stampActionOverlap, infoBar, enemyFloat, targetStack, chips: chips.length,
      topOverlap, topOverflow: topOverflow.length, allOutWrap,
      groups: document.querySelectorAll('.ally-group').length,
      groupHeads: Array.from(document.querySelectorAll('.ally-group-head')).map((h) => h.textContent.trim()),
      summary: (document.querySelector('.coop-member-summary') || {}).textContent || '',
      shieldText: (document.querySelector('.coop-shield-chip') || {}).textContent || '',
      chargeText: (document.querySelector('.coop-charge-chip') || {}).textContent || '',
      bossName: (document.getElementById('enemy-name') || {}).textContent || '',
      modelRows: zs, minModelGap: Math.round(minGap * 100) / 100,
    };
  });
  const runCase = async (tag, viewport, count, bossKey) => {
    await page.setViewportSize(viewport).catch(() => {});
    await sleep(700);
    const setup = await setupCoop(count, bossKey);
    await sleep(2500);
    const sync = await syncCoop();
    // セーブ由来の会話(つりざお受け渡し等)が残っていると画面を覆うため進めて閉じる。
    // 行動再生中ではなくコマンド選択の画面で測るため、こうげきボタンが有効になるまで待つ。
    const dismissDialogue = async () => {
      for (let i = 0; i < 240; i++) {
        const dlg = await ev(() => {
          const g = (n) => { try { return eval(n); } catch (e) { return undefined; } };
          if (g('dialogueOpen') !== true) return false;
          const b = document.querySelector('.dialogue-choice-btn') || document.querySelector('.quiz-option-btn');
          if (b) b.click(); else if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
          return true;
        });
        if (!dlg) break;
        await sleep(150);
      }
    };
    await dismissDialogue();
    for (let i = 0; i < 60; i++) {
      const ready = await ev(() => {
        const b = document.getElementById('btn-normal-atk');
        return !!b && b.getClientRects().length > 0 && !b.disabled;
      });
      if (ready) break;
      await dismissDialogue();
      await sleep(1000);
    }
    await dismissDialogue();
    await sleep(1200);
    const m = await measure();
    logLine(`[${tag}] setup=${JSON.stringify(setup)} sync=${JSON.stringify(sync)}`);
    logLine(`[${tag}] measure=${JSON.stringify(m)}`);
    await dismissDialogue();
    await sleep(300);
    await shot(`${LABEL}-${tag}.png`);
    check(`${tag}: 味方カード${count}枚が出る`, m && m.cards === count, m && `cards=${m.cards}`);
    check(`${tag}: カードが画面からはみ出さない`, m && m.cardOverflow === 0, m && `overflow=${m.cardOverflow}`);
    check(`${tag}: カードとコマンド欄が重ならない`, m && m.cardActionOverlap === 0, m && `overlap=${m.cardActionOverlap}`);
    check(`${tag}: HP/MP数値が切れない`, m && m.hpClipped === 0 && m.mpClipped === 0, m && `hp=${m.hpClipped} mp=${m.mpClipped}`);
    check(`${tag}: 名前が切れない`, m && m.nameClipped.length === 0, m && JSON.stringify(m.nameClipped));
    if (m && m.vh >= 500) check(`${tag}: 下部バーが画面の62%未満`, m.bar && m.bar.h < m.vh * 0.62, `barH=${m.bar && Math.round(m.bar.h)} vh=${m.vh}`);
    check(`${tag}: ボスゲージが見える`, m && m.enemyFloat && m.enemyFloat.visible, m && JSON.stringify(m.enemyFloat));
    check(`${tag}: 上部の敵表示が重ならない・切れない`, m && !m.topOverlap && m.topOverflow === 0, m && `overlap=${m.topOverlap} overflow=${m.topOverflow}`);
    check(`${tag}: スタンプとリタイア/コマンドが重ならない`, m && !m.stampRetireOverlap && !m.stampActionOverlap, m && `retire=${m.stampRetireOverlap} actions=${m.stampActionOverlap}`);
    if (count > 4) {
      check(`${tag}: プレイヤーごとに束ねられている`, m && m.groups >= 2, m && `groups=${m.groups}`);
      check(`${tag}: モデルが2列配置`, m && m.modelRows.length >= 2, m && JSON.stringify(m.modelRows));
      check(`${tag}: モデル同士の距離が確保される`, m && m.minModelGap >= 0.45, m && `gap=${m.minModelGap}`);
    }
    // スタンプ開閉(絵柄スタンプ: 開いた画面と届いた表示を撮る)
    const stampOpen = await ev(() => {
      const toggle = document.getElementById('coop-stamp-toggle');
      const bar = document.getElementById('coop-stamp-bar');
      if (!toggle || !bar) return { ok: false, reason: 'toggle/barなし' };
      if (bar.hidden) toggle.click();
      const btns = Array.from(bar.querySelectorAll('.coop-stamp-btn'));
      const rect = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom }; };
      const overlap = (a, b) => !!a && !!b && a.x < b.right && b.x < a.right && a.y < b.bottom && b.y < a.bottom;
      const barRect = rect(bar);
      return {
        ok: true, opened: !bar.hidden && toggle.getAttribute('aria-expanded') === 'true',
        labels: btns.map((b) => (b.querySelector('.coop-stamp-label') || {}).textContent || ''),
        stamps: btns.map((b) => b.dataset.stamp || ''),
        artCount: btns.filter((b) => b.querySelector('.coop-stamp-art svg')).length,
        minHeight: Math.min(...btns.map((b) => b.getBoundingClientRect().height)),
        minWidth: Math.min(...btns.map((b) => b.getBoundingClientRect().width)),
        barRect, inViewport: !!barRect && barRect.x >= 0 && barRect.y >= 0 && barRect.right <= innerWidth && barRect.bottom <= innerHeight,
        scrollable: bar.scrollHeight > bar.clientHeight + 1 || bar.scrollWidth > bar.clientWidth + 1,
        overlapRetire: overlap(barRect, rect(document.getElementById('btn-battle-retire-cmd'))),
        overlapActions: overlap(barRect, rect(document.getElementById('battle-actions'))),
      };
    });
    logLine(`[${tag}] stampOpen=${JSON.stringify(stampOpen)}`);
    check(`${tag}: スタンプ8種が絵柄+文字で一画面に出る`, stampOpen && stampOpen.ok && stampOpen.opened && stampOpen.labels.length === 8 && stampOpen.artCount === 8 && stampOpen.inViewport && !stampOpen.scrollable, JSON.stringify(stampOpen));
    check(`${tag}: スタンプが押しやすい大きさ`, stampOpen && stampOpen.minHeight >= 56 && stampOpen.minWidth >= 56, JSON.stringify(stampOpen));
    check(`${tag}: 開いたスタンプ欄がリタイア/コマンドと重ならない`, stampOpen && !stampOpen.overlapRetire && !stampOpen.overlapActions, JSON.stringify(stampOpen));
    await sleep(350);
    await shot(`${tag}-stamp-panel.png`);
    const stampSend = await ev(() => {
      const bar = document.getElementById('coop-stamp-bar');
      const toggle = document.getElementById('coop-stamp-toggle');
      const btns = Array.from(bar.querySelectorAll('.coop-stamp-btn'));
      const target = btns.find((b) => b.dataset.stamp === 'がんばろう') || btns[0];
      target.click();
      const bubble = document.getElementById('coop-stamp-bubble');
      const art = bubble ? bubble.querySelector('.coop-stamp-bubble-art svg') : null;
      const r = bubble ? bubble.getBoundingClientRect() : null;
      return {
        closedAfterSend: bar.hidden && toggle.getAttribute('aria-expanded') === 'false',
        bubbleText: bubble ? bubble.textContent : '',
        bubbleArt: !!art,
        bubbleVisible: !!r && r.width > 0 && r.height > 0 && getComputedStyle(bubble).display !== 'none',
        bubbleInViewport: !!r && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
        stamp: window.CoopBattle._currentStamp ? window.CoopBattle._currentStamp(window.CoopBattle._session()) : null,
      };
    });
    logLine(`[${tag}] stampSend=${JSON.stringify(stampSend)}`);
    check(`${tag}: 押すと閉じて同じ絵柄が大きく出る`, stampSend && stampSend.closedAfterSend && stampSend.bubbleArt && stampSend.bubbleVisible && stampSend.bubbleInViewport && stampSend.bubbleText.includes('がんばろう'), JSON.stringify(stampSend));
    await sleep(350);
    await shot(`${tag}-stamp-received.png`);
    return m;
  };

  await launchPage({ width: 640, height: 400 });
  for (let attempt = 0; attempt < 3; attempt++) {
    try { await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 }); break; }
    catch (e) { if (attempt === 2) throw e; await sleep(3000); }
  }
  await ensureIsland({ width: 1280, height: 720 });
  logLine('PC: 島に到達');
  // 協力戦闘へ入る土台を作る(1人挑戦で戦闘画面を開いてから表示シミュレーションへ差し替える)
  await ev(() => { window.CoopBattle._startSolo('easy', 'party'); });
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
  check('協力戦闘が始まる', coopReady === true);
  await sleep(800);

  const ONLY = process.env.COOP_UI_ONLY || '';
  if (!ONLY || ONLY === 'cases') {
  await runCase('pc', { width: 1280, height: 720 }, 8, 'normal');
  await runCase('phone', { width: 740, height: 360 }, 8, 'normal');
  }

  // 通常戦闘(4体)が壊れていないこと
  await ev(() => { window.CoopBattle._retireBattle(); });
  await sleep(1800);
  await ensureIsland({ width: 1280, height: 720 }).catch(() => {});
  const startNormal = async () => ev(async () => {
    const g = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    const types = g('ENEMY_TYPES');
    if (typeof g('startBattle') !== 'function' || !Array.isArray(types) || !types.length) return 'no-start';
    // 通常戦闘の4体表示を見るため、パーティを主人公+3体にそろえる
    const dm = g('deserializeMonster');
    const partyArr = g('party');
    if (typeof dm === 'function' && Array.isArray(partyArr)) {
      partyArr.length = 0;
      for (const name of ['チョコドロップ', 'ドーナツリング', 'まぐろ一太刀']) {
        const m = dm({ typeName: name, hp: 500, maxHp: 500, atk: 30, level: 30, exp: 0, rarity: 3, mp: 40, maxMp: 40, evolved: false, freshnessElapsedMs: 0, equips: { '頭': null, '服': null, '足': null } }, () => null);
        if (m) partyArr.push(m);
      }
    }
    const type = types.find((t) => t.name === 'いちごスライム') || types[0];
    const e = { type, hp: 600, maxHp: 600, alive: true, isBoss: false, mesh: null, atkDebuffMult: 1, atkDebuffTurns: 0, bound: false };
    if (window.storyFlags) { window.storyFlags.seenTakeoBattlePractice = true; window.storyFlags.seenTakeoFirstBattleAdvice = true; }
    if (typeof window.closeIslandOverlay === 'function') window.closeIslandOverlay();
    g('startBattle')(e);
    return 'started party=' + (Array.isArray(partyArr) ? partyArr.length : 'none');
  });
  // 解放モーダル等が残っていると戦闘画面を覆うため閉じる
  await ev(() => {
    document.querySelectorAll('button').forEach((b) => {
      if (b.getClientRects().length && /とじる|閉じる/.test(b.textContent || '')) b.click();
    });
  });
  await sleep(600);
  logLine(`[normal-start] ${JSON.stringify(await startNormal())}`);
  for (let i = 0; i < 30; i++) {
    const st = await ev(() => {
      document.querySelectorAll('button').forEach((b) => {
        if (b.getClientRects().length && /とじる|閉じる/.test(b.textContent || '')) b.click();
      });
      const ov = document.getElementById('battle-overlay');
      const atk = document.getElementById('btn-normal-atk');
      const g = (n) => { try { return eval(n); } catch (e) { return undefined; } };
      return { battle: !!g('battleState') && !!ov && ov.getClientRects().length > 0, atk: !!atk && atk.getClientRects().length > 0 && !atk.disabled };
    });
    if (st && st.battle && st.atk) break;
    await sleep(1000);
  }
  await sleep(800);
  const normalMeasure = await ev(() => {
    const cards = document.querySelectorAll('.ally-card').length;
    const grouped = !!document.querySelector('#ally-hp-list.ally-list-grouped');
    const float = document.getElementById('enemy-hp-float');
    const r = float ? float.getBoundingClientRect() : null;
    return { cards, grouped, floatVisible: !!r && r.width > 0 && getComputedStyle(float).display !== 'none', coopActive: window.coopBattleActive === true };
  });
  logLine(`[normal] ${JSON.stringify(normalMeasure)}`);
  check('通常戦闘: カード4枚・グループ化なし', normalMeasure && normalMeasure.cards === 4 && normalMeasure.grouped === false, JSON.stringify(normalMeasure));
  for (let i = 0; i < 120; i++) {
    const dlg = await ev(() => {
      const g = (n) => { try { return eval(n); } catch (e) { return undefined; } };
      if (g('dialogueOpen') !== true) return false;
      const b = document.querySelector('.dialogue-choice-btn') || document.querySelector('.quiz-option-btn');
      if (b) b.click(); else if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
      return true;
    });
    if (!dlg) break;
    await sleep(150);
  }
  await sleep(400);
  await shot(`${LABEL}-normal-pc.png`);
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
process.exit(failed ? 1 : 0);
