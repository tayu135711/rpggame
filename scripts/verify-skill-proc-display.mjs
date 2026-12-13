// 確率で効く技の確率%表示の実画面確認 (2026/12/11 ユーザー要望)
// 2026/12/13 更新: 会心は合計+内訳、状態異常は実効確率の表示に合わせた
// 使い方: npm run build のあと node scripts/verify-skill-proc-display.mjs [before|after]
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const MODE = process.argv[2] === 'before' ? 'before' : 'after';
const OUT = path.join(root, 'e2e-report', 'skill-proc-display', MODE);
fs.mkdirSync(OUT, { recursive: true });
const PORT = MODE === 'before' ? 8981 : 8980;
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

// 撮影用セーブ: ステージ5解放済み + 確率技の持ち主3体
function buildSave() {
  const base = JSON.parse(fs.readFileSync(path.join(root, '..', 'stage5-save.json'), 'utf8'));
  const mk = (typeName, level, evolved) => ({
    typeName, evolved: !!evolved, freshnessElapsedMs: 0, freshnessDecayMult: 1,
    hp: 300, maxHp: 300, atk: 40, level, exp: 0, rarity: 3, mp: 60, maxMp: 60,
    equips: { '頭': null, '服': null, '足': null },
  });
  base.party = [
    mk('ぎょうざ忍者', 20, false),       // にんにく煙幕・大 【対象ごとに 85%】【どく 対象ごとに 34%】(85%×40%)
    mk('カニロード', 30, false),         // 必殺 【会心率 対象ごとに 50%】+ 選択リスト
    mk('まぐろ一太刀', 25, true),        // 大トロいっせん 【にらみ 25%】【会心率 30%（通常0%＋30%）】
  ];
  base.trainer = { ...base.trainer, hp: 200, maxHp: 200, atk: 30, level: 20, mp: 50, maxMp: 50 };
  // 島の初回会話 (タケオの案内・出迎え等) で撮影が止まらないよう既読フラグを立てる
  base.storyFlags = {
    ...(base.storyFlags || {}),
    metTakeo: true, seenTakeoIslandTutorial: true, seenTakeoBattlePractice: true,
    seenTakeoFirstBattleAdvice: true, sweetPotatoJoined: true,
    seenSweetPotatoIslandAfterJoin: true, metSweetPotatoStage: true, metKinako: true,
    departureCutsceneSeen: true, sailingIntroSeen: true, seenBoxTutorial: true,
    takeoRodGifted: true, seenEquipManager: true, seenTakeoEquipGuide: true,
  };
  return JSON.stringify(base);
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
  const saveJson = buildSave();
  const launchPage = async (viewport) => {
    if (browser) { await browser.close().catch(() => {}); browser = null; }
    browser = await chromium.launch({
      executablePath: CHROME,
      args: ['--disable-gpu', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--mute-audio'],
    });
    const ctx = await browser.newContext({ viewport, serviceWorkers: 'block', deviceScaleFactor: 0.5 });
    page = await ctx.newPage();
    await page.route('**/*.mp3', (route) => route.abort());
    await page.route('**/*.{png,jpg,jpeg,webp}', (route) => route.abort());
    await page.route('https://fonts.googleapis.com/**', (r) => r.abort()).catch(() => {});
    await page.route('https://fonts.gstatic.com/**', (r) => r.abort()).catch(() => {});
    await page.route('**kuutabi-backend.onrender.com/**', (r) => r.abort()).catch(() => {});
    page.on('pageerror', (e) => logLine('[pageerror] ' + String(e).slice(0, 300)));
    page.on('crash', () => logLine('[pagecrash] renderer crashed'));
    await page.addInitScript(() => {
      try {
        localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({
          renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 30,
        }));
      } catch (e) { /* noop */ }
    });
    await page.addInitScript((json) => {
      try { localStorage.setItem('capture_rpg_save_v1', json); } catch (e) { /* noop */ }
    }, saveJson);
    return page;
  };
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
    let dlgStuck = 0;
    for (;;) {
      const s = state();
      if (!s.cut && s.island && s.overlay) return 'island';
      if (Date.now() - t0 > budget) return s.cut ? 'cutscene' : JSON.stringify(s);
      if (s.dlg) {
        dlgStuck++;
        const b = document.querySelector('.dialogue-choice-btn') || document.querySelector('.quiz-option-btn');
        if (b) b.click();
        else {
          document.getElementById('dialogue-box')?.click();
          if (typeof window.advanceDialogue === 'function') {
            for (let k = 0; k < 20; k++) window.advanceDialogue();
          }
        }
        // 会話が進まないときはキューを空にして閉じる (撮影用)
        if (dlgStuck > 40) {
          try { eval('dialogueQueue.length = 0'); } catch (e) { /* noop */ }
          if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
          dlgStuck = 0;
        }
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
    let relaunches = 0;
    for (;;) {
      if (Date.now() - t0 > 900000) throw new Error('島で動けるようにならない');
      const status = await bootInPage(90000);
      // ブラウザが落ちたら作り直して読み込み直す (並行作業の負荷で落ちることがある)
      if (typeof status === 'string' && status.includes('has been closed')) {
        relaunches++;
        if (relaunches > 5) throw new Error('ブラウザが繰り返し落ちる');
        logLine('  [boot] ブラウザ再起動 ' + relaunches + ' 回目');
        await launchPage(viewport);
        cdpSession = null;
        await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch((e) => logLine('[goto] ' + String(e).slice(0, 120)));
        continue;
      }
      logLine('  [boot] ' + status);
      if (status === 'island') {
        await sleep(8000);
        const quick = await ev(() => {
          const g = (n) => { try { return eval(n); } catch (e) { return undefined; } };
          const o = document.getElementById('island-overlay');
          return !!g('islandPlayer') && !!o && o.style.display !== 'none';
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

  const startBattleWait = async () => {
    for (let i = 0; i < 120; i++) {
      const st = await ev(() => {
        const g = (name) => { try { return eval(name); } catch (e) { return undefined; } };
        if (g('dialogueOpen') === true) {
          const b = document.querySelector('.dialogue-choice-btn') || document.querySelector('.quiz-option-btn');
          if (b) { b.click(); return 'dialogue'; }
          if (typeof window.advanceDialogue === 'function') {
            for (let k = 0; k < 100; k++) window.advanceDialogue();
          }
          if (g('dialogueOpen') === true) {
            // 送り切れない会話は箱を隠して戦闘へ進む (撮影用。会話の進行自体は対象外)
            const box = document.getElementById('dialogue-box');
            if (box) box.style.display = 'none';
            document.body.classList.remove('dialogue-active');
          } else {
            return 'dialogue';
          }
        }
        const bs = g('battleState');
        if (!bs) {
          const types = g('ENEMY_TYPES');
          if (typeof g('startBattle') !== 'function' || !Array.isArray(types) || !types.length) {
            if (typeof window.reloadCurrentStage === 'function') { window.reloadCurrentStage(1); return 'stage-enter'; }
            return 'no-scripts';
          }
          const type = types.find((t) => t && t.name === 'いちごスライム') || types[0];
          const e = { type, hp: 500, maxHp: 500, alive: true, isBoss: false, mesh: null, atkDebuffMult: 1, atkDebuffTurns: 0, bound: false };
          if (window.storyFlags) { window.storyFlags.seenTakeoBattlePractice = true; window.storyFlags.seenTakeoFirstBattleAdvice = true; }
          window.__battleStatusSink = (msg) => {
            const m = String(msg).replace(/<[^>]*>/g, '').match(/^(.+)の番です$/);
            if (m) window.__lastTurnName = m[1];
          };
          if (typeof window.closeIslandOverlay === 'function') window.closeIslandOverlay();
          g('startBattle')(e);
          return 'started';
        }
        const b = document.getElementById('btn-normal-atk');
        if (b && b.getClientRects().length > 0 && !b.disabled) return 'ready';
        return 'waiting';
      });
      if (st === 'ready') return 'ready';
      if (i % 10 === 0) logLine('  [battle] ' + st);
      await sleep(1000);
    }
    return 'timeout';
  };

  // 指定した味方のとくぎパネルを実操作で開いて測る。
  // コマンドは順番制のため、前の味方は「ぼうぎょ」で進めて対象の番にする
  const activeCardName = () => ev(() => {
    // 番の表示 (「○○の番です」) をフックで受けて対象を判定する
    if (window.__lastTurnName) return window.__lastTurnName;
    const c = document.querySelector('.ally-card.active');
    return c ? (c.dataset.name || '') : '';
  });
  const openPanelFor = async (allyName) => {
    for (let i = 0; i < 40; i++) {
      const cur = await activeCardName();
      logLine(`  [panel-wait] active=${cur} target=${allyName}`);
      if (cur === allyName) break;
      await ev(() => { const b = document.getElementById('btn-defend'); if (b && !b.disabled) b.click(); });
      await sleep(900);
    }
    for (let i = 0; i < 30; i++) {
      const st = await ev(() => {
        const panel = document.getElementById('skill-panel');
        const nameEl = document.getElementById('skill-panel-name');
        if (panel && panel.getClientRects().length > 0 && nameEl && nameEl.textContent) return 'open';
        const skillBtn = document.getElementById('btn-skill');
        if (skillBtn && !skillBtn.disabled) skillBtn.click();
        return 'clicked';
      });
      if (st === 'open') break;
      await sleep(800);
    }
    await sleep(800);
    return ev(() => {
      const nameEl = document.getElementById('skill-panel-name');
      const descEl = document.getElementById('skill-panel-desc');
      const listEl = document.getElementById('skill-panel-list');
      const panel = document.getElementById('skill-panel');
      const pr = panel ? panel.getBoundingClientRect() : null;
      return {
        name: nameEl ? nameEl.textContent : '',
        descHtml: descEl ? descEl.innerHTML : '',
        listHtml: listEl ? listEl.innerHTML : '',
        panelVisible: !!pr && pr.width > 0 && pr.height > 0,
        panelInView: !!pr && pr.left >= -1 && pr.top >= -1 && pr.right <= window.innerWidth + 1 && pr.bottom <= window.innerHeight + 1,
        choiceNames: Array.from(document.querySelectorAll('.skill-choice-name')).map((el) => ({
          text: el.textContent, crushed: el.scrollWidth > el.clientWidth + 1,
        })),
        procTagRects: Array.from(document.querySelectorAll('.skill-proc-tag')).map((el) => {
          const r = el.getBoundingClientRect();
          return { w: Math.round(r.width), h: Math.round(r.height), inView: r.left >= -1 && r.right <= window.innerWidth + 1 };
        }),
      };
    });
  };

  const scenarios = [
    { viewport: { width: 1280, height: 720 }, tag: 'pc' },
    { viewport: { width: 740, height: 360 }, tag: 'phone740' },
    { viewport: { width: 844, height: 390 }, tag: 'phone844' },
    { viewport: { width: 915, height: 412 }, tag: 'phone915' },
  ];
  for (const sc of scenarios) {
    logLine(`--- ${sc.tag} (${sc.viewport.width}x${sc.viewport.height}) mode=${MODE} ---`);
    let scenarioDone = false;
    const passedAtStart = passed;
    const failedAtStart = failed;
    for (let attempt = 1; attempt <= 3 && !scenarioDone; attempt++) {
    if (attempt > 1) { logLine(`  [retry] ${sc.tag} attempt ${attempt}`); passed = passedAtStart; failed = failedAtStart; }
    await launchPage(sc.viewport);
    cdpSession = null;
    await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch((e) => logLine('[goto] ' + String(e).slice(0, 120)));
    await ensureIsland(sc.viewport);
    const st = await startBattleWait();
    check(`${sc.tag}: 戦闘コマンドまで到達`, st === 'ready', String(st));
    // allies: [主人公, ぎょうざ忍者, カニロード, まぐろ一太刀(進化)]
    const cases = [
      { ally: 'ぎょうざ忍者', file: 'gyoza-smoke', expect: '【対象ごとに 85%】【どく 対象ごとに 34%】', listExpect: null },
      { ally: 'カニロード', file: 'crab-ultimate', expect: '【会心率 対象ごとに 50%】', listExpect: '【会心率 対象ごとに 50%】' },
      { ally: '本まぐろ一太刀', file: 'maguro-evolved', expect: '【にらみ 25%】【会心率 30%（通常0%＋30%）】', listExpect: null },
    ];
    for (const c of cases) {
      const m = await openPanelFor(c.ally);
      logLine(`  [panel] ${c.file} name=${m ? m.name : '(null)'}`);
      if (MODE === 'after') {
        check(`${sc.tag} ${c.file}: 詳細に ${c.expect} が出る`, !!m && m.descHtml.includes(c.expect), m ? m.descHtml.slice(0, 200) : 'null');
        if (c.listExpect) check(`${sc.tag} ${c.file}: 選択リストにも ${c.listExpect} が出る`, !!m && m.listHtml.includes('skill-choice-proc') && m.listHtml.includes(c.listExpect), m ? m.listHtml.slice(0, 200) : 'null');
        if (c.listExpect) check(`${sc.tag} ${c.file}: 選択リストの技名が潰れていない`, !!m && m.choiceNames.length > 0 && m.choiceNames.every((n) => !n.crushed), JSON.stringify(m ? m.choiceNames : null));
        check(`${sc.tag} ${c.file}: 確率タグが画面内に収まる`, !!m && m.procTagRects.length > 0 && m.procTagRects.every((r) => r.inView && r.w > 0), JSON.stringify(m ? m.procTagRects : null));
      } else {
        check(`${sc.tag} ${c.file}: 変更前は確率タグが無い`, !!m && !m.descHtml.includes('skill-proc-tag'), m ? m.descHtml.slice(0, 200) : 'null');
      }
      check(`${sc.tag} ${c.file}: パネルが画面内に収まる`, !!m && m.panelVisible && m.panelInView, JSON.stringify(m));
      await shot(`${sc.tag}-${c.file}.png`);
      await ev(() => {
        const btns = Array.from(document.querySelectorAll('#skill-panel-buttons button'));
        const close = btns.find((b) => /とじる|もどる/.test(b.textContent || ''));
        if (close) close.click();
        else document.getElementById('btn-cmd-back')?.click();
      });
      await sleep(600);
    }
    // ブラウザが生きていればシナリオ完了。落ちていたら再試行する
    const alive = await ev(() => true);
    scenarioDone = alive === true;
    }
  }

  logLine(`\n結果 (${MODE}): ${passed} 件成功 / ${failed} 件失敗`);
  if (browser) await browser.close().catch(() => {});
  server.kill();
  process.exit(failed ? 1 : 0);
} catch (e) {
  logLine('[fatal] ' + String(e && e.stack || e).slice(0, 600));
  if (browser) await browser.close().catch(() => {});
  server.kill();
  process.exit(1);
}
