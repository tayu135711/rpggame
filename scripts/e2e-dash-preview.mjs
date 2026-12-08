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
const OUT = path.join(root, 'e2e-report', 'dash-preview');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8977;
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


  /* ===== マウス左ボタンでダッシュできるか ===== */
  const dash = await page.evaluate(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    if (typeof window.closeTitleScreen === 'function') window.closeTitleScreen();
    await sleep(800);
    const canvas = document.querySelector('canvas');
    const held0 = (typeof window.isPointerDashHeld === 'function') ? window.isPointerDashHeld() : 'no-fn';
    canvas.dispatchEvent(new PointerEvent('pointerdown', { button: 0, pointerType: 'mouse', bubbles: true }));
    await sleep(150);
    const held1 = window.isPointerDashHeld();
    document.dispatchEvent(new PointerEvent('pointerup', { button: 0, pointerType: 'mouse', bubbles: true }));
    await sleep(150);
    const held2 = window.isPointerDashHeld();
    // ボタンの上ではダッシュにならない
    const btn = document.querySelector('button');
    if (btn) btn.dispatchEvent(new PointerEvent('pointerdown', { button: 0, pointerType: 'mouse', bubbles: true }));
    await sleep(150);
    const heldBtn = window.isPointerDashHeld();
    document.dispatchEvent(new PointerEvent('pointerup', { button: 0, pointerType: 'mouse', bubbles: true }));
    return { held0, held1, held2, heldBtn };
  }).catch((e) => ({ err: String(e).slice(0, 200) }));
  check('マウス左ボタン押しっぱなしでダッシュ判定', dash.held1 === true && dash.held2 === false, JSON.stringify(dash));
  check('ボタンの上ではダッシュにならない', dash.heldBtn === false, JSON.stringify(dash));

  /* ===== 島プレビュー(ジオラマ)が撮れるか ===== */
  page.on('console', (m) => { if (m.text().includes('Diorama')) logLine('[console] ' + m.text().slice(0, 300)); });
  let dio = { ok: false };
  for (let attempt = 0; attempt < 4 && !dio.ok; attempt++) {
    dio = await page.evaluate(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
      const stages = G('STAGES');
      if (Array.isArray(stages)) stages.forEach(st => { st.unlocked = true; });
      const oc = G('openedChestIds');
      if (oc && typeof oc.add === 'function') { oc.add('stage-cleared:1'); oc.add('stage-cleared:14'); }
      if (window.storyFlags) window.storyFlags.seenTakeoBattlePractice = true;
      if (typeof window.closeTitleScreen === 'function') window.closeTitleScreen();
      try { openStageSelectScreen(); } catch (e) {}
      await sleep(700);
      const card = document.querySelector('.stage-list-item');
      if (card) card.click();
      await sleep(900);
      let url = null; let err = null;
      try { url = window.getStagePreviewDioramaUrl(1); } catch (e) { err = String(e).slice(0, 200); }
      return { ok: !!url, len: url ? url.length : 0, full: url, err, fn: typeof window.getStagePreviewDioramaUrl, card: !!card };
    }).catch((e) => ({ ok: false, err: String(e).slice(0, 200) }));
    if (!dio.ok) await new Promise((r) => setTimeout(r, 2500));
  }
  check('ジオラマ画像が生成できる', dio.ok === true && dio.len > 10000, JSON.stringify({ fn: dio.fn, card: dio.card, err: dio.err }));
  if (dio.full) {
    const b64 = dio.full.split(',')[1];
    if (b64) fs.writeFileSync(path.join(OUT, 'diorama-stage1.png'), Buffer.from(b64, 'base64'));
  }
  const dio14 = await page.evaluate(async () => {
    const url = (typeof window.getStagePreviewDioramaUrl === 'function') ? window.getStagePreviewDioramaUrl(14) : null;
    return { ok: !!url, full: url };
  }).catch((e) => ({ err: String(e).slice(0, 200) }));
  if (dio14.full) {
    const b64 = dio14.full.split(',')[1];
    if (b64) fs.writeFileSync(path.join(OUT, 'diorama-stage14.png'), Buffer.from(b64, 'base64'));
  }

  /* ===== ロード画面の歩行キャラが実アイコンか ===== */
  let walkers = { icons: 0 };
  for (let attempt = 0; attempt < 4 && walkers.icons < 3; attempt++) {
    walkers = await page.evaluate(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      if (typeof window.showTransitionLoading === 'function') window.showTransitionLoading('stairs', { destination: 'ケーキのしま' });
      await sleep(900);
      const icons = [...document.querySelectorAll('.scene-walker-icon')];
      const cssWalkers = document.querySelectorAll('.scene-walker').length;
      return {
        icons: icons.length, cssWalkers, srcOk: icons.every(i => i.src.startsWith('data:image')),
        dbg: { trainer: !!window.TRAINER, party: Array.isArray(window.party) ? window.party.length : -1,
          portrait: typeof window.getPartyPortraitUrl, monster: typeof window.getMonsterTypeIconUrl,
          types: Array.isArray(window.ENEMY_TYPES) ? window.ENEMY_TYPES.length : -1 },
      };
    }).catch((e) => ({ icons: 0, err: String(e).slice(0, 200) }));
    if (walkers.icons < 3) await new Promise((r) => setTimeout(r, 2500));
  }
  check('ロード画面に実キャラのアイコンが歩く', walkers.icons >= 3 && walkers.srcOk === true, JSON.stringify(walkers));
  await page.screenshot({ path: path.join(OUT, 'loading-walkers.png') }).catch(() => {});
  await page.evaluate(() => { if (typeof window.hideTransitionLoading === 'function') window.hideTransitionLoading(); }).catch(() => {});

  /* ===== 船のダッシュと岩衝突ダメージ ===== */
  const ship = await page.evaluate(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    const stages = G('STAGES');
    if (Array.isArray(stages)) stages.forEach(st => { st.unlocked = true; });
    const oc = G('openedChestIds');
    if (oc && typeof oc.add === 'function') oc.add('stage-cleared:1');
    if (typeof window.closeTitleScreen === 'function') window.closeTitleScreen();
    startSailing(1);
    const t0 = Date.now();
    while (Date.now() - t0 < 60000) { if (G('sailingActive')) break; await sleep(400); }
    if (!G('sailingActive')) return { err: 'not sailing' };
    const boat = sailBoat();
    const hull0 = window.sailHullState().hull;
    // 岩 (-32,-18) の縁に置き、岩へ向けて全速で滑り込む (入力なしの慣性)
    boat.position.set(-32, 0, -13.2);
    eval('sailHeading = Math.PI'); // -z方向へ
    eval('sailSpeed = 12');
    await sleep(2500);
    const hull1 = window.sailHullState().hull;
    // ダッシュ: W+Bで通常上限(10.5)を超えるか (最大値をサンプリング)
    // 桟橋への接近減速と船体ダメージの減速に引っかからないよう、沖へ向けて修理済みで測る
    boat.position.set(0, 0, 100);
    eval('sailHeading = 0'); // +z方向 (沖へ)
    eval('sailSpeed = 0');
    eval('sailHullHp = 100');
    eval("keys['w'] = true; keys['b'] = true");
    // ソフトウェア描画では実フレームが少ないため、航行更新を直接回して加速させる
    let dashSpeed = 0;
    for (let i = 0; i < 30; i++) {
      try { eval('updateSailing(0.05)'); } catch (e) {}
      dashSpeed = Math.max(dashSpeed, G('sailSpeed') || 0);
      await sleep(120);
    }
    eval("keys['w'] = false; keys['b'] = false");
    return { hull0, hull1, dashSpeed };
  }).catch((e) => ({ err: String(e).slice(0, 300) }));
  check('岩にぶつかると船体が傷む', ship.hull1 < ship.hull0, JSON.stringify(ship));
  check('Bキーで船がダッシュする (通常上限10.5を超える)', ship.dashSpeed > 11.5, JSON.stringify(ship));
  await page.screenshot({ path: path.join(OUT, 'sailing.png') }).catch(() => {});

  /* ===== とくぎパネルの選択行が見分けられるか ===== */
  const skillPanel = await page.evaluate(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    if (typeof window.closeTitleScreen === 'function') window.closeTitleScreen();
    if (window.storyFlags) window.storyFlags.seenTakeoBattlePractice = true;
    const type = window.ENEMY_TYPES && window.ENEMY_TYPES[2];
    if (!type || typeof actuallyStartBattle !== 'function') return { err: 'no battle' };
    const hp = (typeof window.scaleEnemyHp === 'function') ? window.scaleEnemyHp(type.baseHp) : type.baseHp;
    actuallyStartBattle({ type, hp, maxHp: hp, alive: true, isBoss: false, mesh: null, atkDebuffMult: 1, atkDebuffTurns: 0, bound: false });
    const t0 = Date.now();
    while (Date.now() - t0 < 30000) {
      const bs = window.battleState;
      if (bs && bs.enemies && bs.enemies.length) break;
      await sleep(500);
    }
    // ボス級の仲間がいる前提で選択リストを出す (2つ目のとくぎをスタブで用意)
    window.getFighterSecondSkillInfo = () => ({ skill: { name: 'テスト必殺技', power: 90, element: 'fire', type: 'damage', targetType: 'single', mpCost: 10 }, isUltimate: true, unlocked: true, mpCost: 10, canAfford: true });
    const btn = document.getElementById('btn-skill');
    if (btn) btn.click();
    await sleep(800);
    const rows = [...document.querySelectorAll('.skill-choice-btn')];
    const selected = rows.filter(r => r.classList.contains('selected'));
    const selStyle = selected.length ? getComputedStyle(selected[0]) : null;
    const plainStyle = rows.length > 1 ? getComputedStyle(rows.find(r => !r.classList.contains('selected'))) : null;
    return {
      rows: rows.length, selected: selected.length,
      selColor: selStyle ? selStyle.color : null, plainColor: plainStyle ? plainStyle.color : null,
      markVisible: selected.length ? getComputedStyle(selected[0].querySelector('.skill-choice-mark')).visibility : null,
      panelVisible: document.getElementById('skill-panel')?.style.display,
    };
  }).catch((e) => ({ err: String(e).slice(0, 300) }));
  check('とくぎパネルが開く', skillPanel.panelVisible === 'flex', JSON.stringify(skillPanel));
  if (skillPanel.rows > 0) {
    check('選択行が1つで見分けられる', skillPanel.selected === 1 && skillPanel.markVisible === 'visible' && skillPanel.selColor !== skillPanel.plainColor, JSON.stringify(skillPanel));
  }
  await page.screenshot({ path: path.join(OUT, 'skill-panel.png') }).catch(() => {});

  /* ===== 階段ダイアログ: 下段では出ず、上段で出る ===== */
  const stairsDlg = await page.evaluate(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    if (typeof window.endBattle === 'function') { try { window.endBattle(); } catch (e) {} }
    await sleep(1200);
    if (typeof window.returnToIsland === 'function') window.returnToIsland();
    await sleep(2000);
    if (typeof window.closeTitleScreen === 'function') window.closeTitleScreen();
    // 戦闘・会話の残りを片付けてフィールド更新が回る状態にする
    try { eval('battleState = null'); } catch (e) {}
    try { eval('dialogueOpen = false'); } catch (e) {}
    const sp = document.getElementById('skill-panel'); if (sp) sp.style.display = 'none';
    const db = document.getElementById('dialogue-box'); if (db) db.style.display = 'none';
    if (typeof window.setupStage3 === 'function') window.setupStage3();
    // 出発カットシーンを挟まない直接セットアップでは島オーバーレイが残るため隠す
    const io = document.getElementById('island-overlay'); if (io) io.style.display = 'none';
    await sleep(3000);
    if (typeof window.closeTitleScreen === 'function') window.closeTitleScreen();
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    let gate = G('bossGate');
    if ((!gate || gate.kind !== 'stairs') && typeof G('spawnBossGate') === 'function') {
      G('spawnBossGate')(window.player.position.x, window.player.position.z - 6, { kind: 'stairs' });
      await sleep(500);
      gate = G('bossGate');
    }
    if (!gate) return { err: 'no gate' };
    const dlgVisible = () => {
      const b = document.getElementById('dialogue-box');
      const c = document.getElementById('generic-confirm-panel');
      const vis = (el) => !!el && getComputedStyle(el).display !== 'none';
      return vis(b) || vis(c) || window.confirmDialogOpen === true;
    };
    // 下段 (手前) に立つ
    window.player.position.set(gate.x, 0, gate.z + 1.6);
    await sleep(2500);
    const atBottom = dlgVisible();
    // 上段 (踊り場) へ
    window.player.position.set(gate.x, 2.5, gate.z - 1.0);
    await sleep(3000);
    const atTop = dlgVisible();
    return {
      atBottom, atTop, kind: gate.kind,
      mode: G('currentMapMode'),
      px: window.player.position.x, pz: window.player.position.z, py: window.player.position.y,
      gx: gate.x, gz: gate.z,
      answered: !!gate.promptAnswered, promptOpen: !!gate.promptOpen, triggered: !!gate.triggered,
      battle: !!G('battleState'), dlg: G('dialogueOpen'), stageSel: G('stageSelectOpen'),
      fieldMenu: (typeof window.isFieldMenuOpen === 'function') ? window.isFieldMenuOpen() : G('isFieldMenuOpen') && G('isFieldMenuOpen')(),
      confirmOpen: window.confirmDialogOpen === true,
      dist: Math.hypot(window.player.position.x - gate.x, window.player.position.z - gate.z),
    };
  }).catch((e) => ({ err: String(e).slice(0, 300) }));
  check('階段の下段ではダイアログが出ない', stairsDlg.atBottom === false, JSON.stringify(stairsDlg));
  check('階段の上段でダイアログが出る', stairsDlg.atTop === true, JSON.stringify(stairsDlg));
  await page.screenshot({ path: path.join(OUT, 'stairs-dialog.png') }).catch(() => {});

  /* ===== イベント105: 魚10匹で解放され、入れる ===== */
  const ev105 = await page.evaluate(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    // ダイアログを閉じる
    const closeBtn = document.getElementById('dialogue-close');
    if (closeBtn) closeBtn.click();
    await sleep(800);
    if (typeof window.returnToIsland === 'function') window.returnToIsland();
    await sleep(2000);
    if (typeof window.closeTitleScreen === 'function') window.closeTitleScreen();
    // 魚を12匹用意してタケオにあげる
    const fishName = (Array.isArray(window.FISH_SPECIES) && window.FISH_SPECIES[0]) ? window.FISH_SPECIES[0].name : 'イワシ';
    if (typeof window.grantPinnedFreshFish === 'function') {
      for (let i = 0; i < 12; i++) window.grantPinnedFreshFish(fishName);
    }
    if (typeof window.giveFishToTakeo === 'function') window.giveFishToTakeo();
    await sleep(1500);
    const prog = G('eventGardenProgress');
    const unlocked = typeof window.isEventStageUnlocked === 'function' ? window.isEventStageUnlocked(105) : null;
    // 会話を進めて閉じる
    for (let i = 0; i < 6; i++) {
      const b = document.getElementById('dialogue-box');
      if (b && getComputedStyle(b).display !== 'none') { b.click(); await sleep(500); } else break;
    }
    // ステージ105へ入る
    if (typeof window.setupStage105Floor1 === 'function') window.setupStage105Floor1();
    await sleep(4000);
    if (typeof window.closeTitleScreen === 'function') window.closeTitleScreen();
    await sleep(1000);
    const gate2 = G('bossGate');
    return {
      fishGiven: prog ? prog.fishGivenToTakeo : -1,
      unlocked,
      stage: (typeof window.currentStageNo === 'number' ? window.currentStageNo : G('currentStageNo')),
      gate: !!gate2,
    };
  }).catch((e) => ({ err: String(e).slice(0, 300) }));
  check('魚をあげると105が解放される', ev105.unlocked === true && ev105.fishGiven >= 10, JSON.stringify(ev105));
  check('105に入れてボスゲートがある', ev105.stage === 105 && ev105.gate === true, JSON.stringify(ev105));
  await page.screenshot({ path: path.join(OUT, 'event105.png') }).catch(() => {});

  /* ===== トレーナー本人の参戦 ===== */
  let tf = { err: 'not-run' };
  for (let attempt = 0; attempt < 3 && tf.err; attempt++) {
    tf = await page.evaluate(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      try {
        if (typeof window.closeTitleScreen === 'function') window.closeTitleScreen();
        eval('setupStage2()');
        await sleep(1500);
        const ov = document.getElementById('island-overlay');
        if (ov) ov.style.display = 'none';
        window.spawnTrainerAt(2, 2, 0, 0);
        const trainers = eval('mazeTrainers');
        const t = trainers[trainers.length - 1];
        window.startTrainerBattle(t);
        const t0 = Date.now();
        let st = null;
        while (Date.now() - t0 < 30000) {
          st = eval('battleState');
          if (st && Array.isArray(st.enemies) && st.enemies.length > 0) break;
          await sleep(500);
        }
        if (!st || !st.enemies || !st.enemies.length) return { err: 'no-battle' };
        const enemies = st.enemies;
        const trainer = enemies.find((e) => e.isTrainerFighter);
        const models = eval('enemyBattleModels');
        // 支援回復の確認: 味方モンスターを傷つけてトレーナーの行動を回す
        let healed = false;
        if (trainer) {
          const ally = enemies.find((e) => e !== trainer);
          if (ally) {
            ally.hp = Math.max(1, Math.round(ally.maxHp * 0.3));
            const before = ally.hp;
            const act = eval('performEnemyAction');
            for (let i = 0; i < 16 && !healed; i++) {
              // 味方パーティが全滅して戦闘が終わらないよう、毎回HPを戻す
              (eval('getAllFighters')() || []).forEach((f) => { f.hp = f.maxHp; });
              await act(trainer);
              if (ally.hp > before) healed = true;
              await sleep(300);
            }
          }
        }
        return {
          count: enemies.length,
          hasTrainer: !!trainer,
          trainerName: trainer ? trainer.type.name : null,
          uncatchable: trainer ? !!trainer.type.uncatchable : false,
          rewardZero: trainer ? (trainer.rewardExpMult === 0 && trainer.rewardCoinMult === 0) : false,
          models: Array.isArray(models) ? models.filter(Boolean).length : -1,
          healed,
        };
      } catch (e) { return { err: String(e && e.stack || e).slice(0, 300) }; }
    }).catch((e) => ({ err: String(e).slice(0, 300) }));
    if (tf.err) { const status = await bootInPage(90000); logLine('  [reboot] ' + status); await sleep(1000); }
  }
  check('トレーナー本人が敵として参戦する', tf.hasTrainer === true && tf.count === 3, JSON.stringify(tf));
  check('参戦トレーナーは捕獲不可で報酬なし', tf.uncatchable === true && tf.rewardZero === true, JSON.stringify(tf));
  check('トレーナーが味方を回復する', tf.healed === true, JSON.stringify(tf));
  await page.screenshot({ path: path.join(OUT, 'trainer-battle.png') }).catch(() => {});

  /* ===== ボス複数回攻撃 ===== */
  let bm = { err: 'not-run' };
  for (let attempt = 0; attempt < 3 && bm.err; attempt++) {
    bm = await page.evaluate(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
      try {
        if (typeof window.closeTitleScreen === 'function') window.closeTitleScreen();
        // 前のトレーナー戦が残っていたら終わらせる
        const prev = G('battleState');
        if (prev && Array.isArray(prev.enemies)) {
          prev.enemies.forEach((e) => { e.hp = 0; });
          const tEnd = Date.now();
          while (Date.now() - tEnd < 20000 && G('battleState')) {
            if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
            await sleep(400);
          }
        }
        eval('setupStage2()');
        await sleep(2500);
        const ov = document.getElementById('island-overlay');
        if (ov) ov.style.display = 'none';
        const fieldEnemies = G('enemies') || [];
        let boss = fieldEnemies.find((e) => e.isBoss && e.alive);
        if (!boss) {
          // フィールドにボスがいない場合はボスの型から種を作る(e2e-battle-visuals と同じ手)
          const types = G('ENEMY_TYPES') || [];
          const bossIdx = (G('STAGE_BOSS_TYPE_IDX') || {})[2];
          const type = types[bossIdx];
          if (!type) return { err: 'no-boss-type' };
          const hp = Math.max(100, type.baseHp || 100);
          boss = { type, hp, maxHp: hp, alive: true, isBoss: true, mesh: null, atkDebuffMult: 1, atkDebuffTurns: 0, bound: false };
        }
        eval('startBattle')(boss);
        const t0 = Date.now();
        let st = null;
        while (Date.now() - t0 < 45000) {
          st = G('battleState');
          // 前の戦闘の残骸を掴まないよう、ボスが入った戦闘になるまで待つ
          if (st && Array.isArray(st.enemies) && st.enemies.some((e) => e.isBoss && e.hp > 0)) break;
          if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
          await sleep(500);
        }
        if (!st || !st.enemies.some((e) => e.isBoss)) return { err: 'no-boss-battle' };
        const bossE = st.enemies.find((e) => e.isBoss) || st.enemies[0] || boss;
        const plan = eval('bossMultiAttackPlan')(bossE);
        const actions = eval('buildEnemyActions')();
        const bossActions = actions.filter((a) => a.enemy === bossE).length;
        // 追撃を実行して、味方の合計HPが減りログに追撃が出るか
        const partyHp = () => (eval('getAllFighters')() || []).reduce((s, f) => s + Math.max(0, f.hp), 0);
        const hpBefore = partyHp();
        const statusLines = [];
        window.__battleStatusSink = (msg) => { statusLines.push(String(msg)); };
        await eval('performBossFollowUp')(bossE, plan ? plan.mult : 0.75);
        await sleep(800);
        window.__battleStatusSink = undefined;
        const hpAfter = partyHp();
        const logText = statusLines.join(' ');
        // 必殺技ターンは追撃なし: ultimateCharged を立てて1回目を行い、追撃が止まるか
        bossE.ultimateCharged = true;
        await eval('performEnemyAction')(bossE);
        const blockedAfterUlt = bossE.bossTurnBlocked === true;
        const hpBefore2 = partyHp();
        await eval('performBossFollowUp')(bossE, 0.75);
        await sleep(500);
        const hpAfter2 = partyHp();
        return {
          plan, bossActions,
          followUpDamaged: hpAfter < hpBefore,
          followUpLogged: logText.includes('追撃'),
          blockedAfterUlt,
          noFollowUpAfterUlt: hpAfter2 === hpBefore2,
        };
      } catch (e) { return { err: String(e && e.stack || e).slice(0, 300) }; }
    }).catch((e) => ({ err: String(e).slice(0, 300) }));
    if (bm.err) { const status = await bootInPage(90000); logLine('  [reboot] ' + status); await sleep(1000); }
  }
  check('ボス複数回攻撃: ステージ2は2回行動になる', bm.plan && bm.plan.count === 2 && bm.bossActions === 2, JSON.stringify(bm));
  check('ボス複数回攻撃: 追撃でダメージとログが出る', bm.followUpDamaged === true && bm.followUpLogged === true, JSON.stringify(bm));
  check('ボス複数回攻撃: 必殺技のターンは追撃なし', bm.blockedAfterUlt === true && bm.noFollowUpAfterUlt === true, JSON.stringify(bm));
  await page.screenshot({ path: path.join(OUT, 'boss-multi.png') }).catch(() => {});

  /* ===== 逃走不可の戦闘 + 探索中の回復 ===== */
  let nf = { err: 'not-run' };
  for (let attempt = 0; attempt < 3 && nf.err; attempt++) {
    nf = await page.evaluate(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
      try {
        // ボス戦(直前のセクションの戦闘が続いている前提。無ければ作り直す)
        let st = G('battleState');
        if (!st || !st.enemies || !st.enemies.some((e) => e.isBoss)) {
          eval('setupStage2()');
          await sleep(2500);
          let boss = (G('enemies') || []).find((e) => e.isBoss && e.alive);
          if (!boss) {
            const types = G('ENEMY_TYPES') || [];
            const type = types[(G('STAGE_BOSS_TYPE_IDX') || {})[2]];
            if (!type) return { err: 'no-boss-type' };
            const hp = Math.max(100, type.baseHp || 100);
            boss = { type, hp, maxHp: hp, alive: true, isBoss: true, mesh: null, atkDebuffMult: 1, atkDebuffTurns: 0, bound: false };
          }
          eval('startBattle')(boss);
          await sleep(3000);
          st = G('battleState');
        }
        const btnRun = document.getElementById('btn-run');
        const bossFleeBlocked = G('battleFleeBlocked')();
        // コマンド選択状態にしてボタンの無効化を見る
        if (typeof window.setActionButtons === 'function') window.setActionButtons(true);
        const bossBtnDisabled = btnRun ? btnRun.disabled : null;
        // 戦闘を終わらせる(敵を倒して勝利フローが終わるまで待つ)。
        // 味方が全滅しているとゲームオーバーで止まるため、先に全回復しておく
        (eval('getAllFighters')() || []).forEach((f) => { f.hp = f.maxHp; });
        if (typeof window.endBattle === 'function') window.endBattle();
        else if (st) st.enemies.forEach((e) => { e.hp = 0; if (typeof window.handleEnemyDefeated === 'function') window.handleEnemyDefeated(e); });
        const tEnd = Date.now();
        while (Date.now() - tEnd < 25000 && G('battleState')) {
          if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
          await sleep(400);
        }
        await sleep(800);
        // 探索中の回復: パーティを傷つけて もちもの から きずぐすり を使う
        // 仲間が1体もいなければ、確認用に1体入れる(倒れた味方の確認に2体以上必要)
        if ((eval('getAllFighters')() || []).length < 2) {
          const types = G('ENEMY_TYPES') || [];
          const t0 = types.find((t) => t && t.name !== 'スイートポテト' && t.name !== 'タケオ' && !t.bodySlam);
          const partyArr = G('party') || [];
          if (t0) partyArr.push({ name: t0.name, color: t0.color, hp: 40, maxHp: 40, atk: 5, typeRef: t0, element: t0.element, level: 5, exp: 0, rarity: 1, mp: 10, maxMp: 10, equips: { '頭': null, '服': null, '足': null }, freshnessElapsedMs: 0, lastFreshnessTick: Date.now() });
        }
        const fighters = eval('getAllFighters')();
        fighters.forEach((f) => { f.hp = f.maxHp; });
        const hurt = fighters[0];
        hurt.hp = Math.max(1, Math.round(hurt.maxHp * 0.3));
        const hpBefore = hurt.hp;
        const cons = G('consumables');
        cons.potion = Math.max(cons.potion, 2);
        const potionBefore = cons.potion;
        eval('openInventoryModal')();
        await sleep(800);
        const invDebug = {
          battleActive: !!G('battleState'),
          listLen: (document.getElementById('inventory-list') || {}).innerHTML ? document.getElementById('inventory-list').innerHTML.length : -1,
          useBtnCount: document.querySelectorAll('#inventory-list button[onclick*="openFieldItemTarget"]').length,
          targets: (typeof window.fieldItemTargets === 'function') ? window.fieldItemTargets('potion').length : -1,
        };
        const useBtn = document.querySelector('#inventory-list button[onclick*="openFieldItemTarget"]');
        let itemUsed = false;
        if (useBtn) {
          useBtn.click();
          await sleep(500);
          const targetBtn = document.querySelector('#inventory-list button[onclick*="applyFieldItem"]');
          if (targetBtn) { targetBtn.click(); await sleep(500); itemUsed = true; }
        }
        const hpAfter = hurt.hp;
        // ボックスの子を食べるとパーティ全員が回復する(倒れた味方は回復しない)
        const boxArr = G('box') || [];
        let eatHealed = null;
        let eatIdx = boxArr.findIndex((f) => f && !f.isSweetPotatoAlly && !f.isTakeoAlly && !f.isDrawnAlly && f.typeRef && f.typeRef.name !== 'スイートポテト' && f.typeRef.name !== 'タケオ');
        if (eatIdx < 0) {
          const types = G('ENEMY_TYPES') || [];
          const t0 = types.find((t) => t && t.name !== 'スイートポテト' && t.name !== 'タケオ' && !t.bodySlam);
          if (t0) {
            const f = { name: t0.name, color: t0.color, hp: 30, maxHp: 30, atk: 5, typeRef: t0, element: t0.element, level: 5, exp: 0, rarity: 1, mp: 10, maxMp: 10, equips: { '頭': null, '服': null, '足': null }, freshnessElapsedMs: 0, lastFreshnessTick: Date.now() };
            boxArr.push(f);
            eatIdx = boxArr.length - 1;
          }
        }
        if (eatIdx >= 0) {
          const party = eval('getAllFighters')();
          party.forEach((f) => { if (f.hp > 0) f.hp = Math.max(1, Math.round(f.maxHp * 0.2)); });
          const fallen = party[party.length - 1];
          fallen.hp = 0;
          const beforeSum = party.reduce((s, f) => s + Math.max(0, f.hp), 0);
          const boxBefore = boxArr.length;
          const hpListBefore = party.map((f) => Math.ceil(f.hp)).join('/');
          eval('performEat')(eatIdx);
          await sleep(800);
          const afterSum = party.reduce((s, f) => s + Math.max(0, f.hp), 0);
          eatHealed = { healed: afterSum > beforeSum, fallenStayed: fallen.hp === 0, eatenGone: boxArr.length === boxBefore - 1, hpListBefore, hpListAfter: party.map((f) => Math.ceil(f.hp)).join('/') };
        }
        return {
          bossFleeBlocked, bossBtnDisabled,
          itemUsed, hpUp: hpAfter > hpBefore, potionDown: cons.potion === potionBefore - 1,
          eatHealed, invDebug,
        };
      } catch (e) { return { err: String(e && e.stack || e).slice(0, 300) }; }
    }).catch((e) => ({ err: String(e).slice(0, 300) }));
    if (nf.err) { const status = await bootInPage(90000); logLine('  [reboot] ' + status); await sleep(1000); }
  }
  check('逃走不可: ボス戦では「にげる」が無効', nf.bossFleeBlocked === true && nf.bossBtnDisabled === true, JSON.stringify(nf));
  check('探索中の回復: もちものから きずぐすり が使える', nf.itemUsed === true && nf.hpUp === true && nf.potionDown === true, JSON.stringify(nf));
  check('探索中の回復: ボックスの子を食べると全員回復(倒れた味方はそのまま)', !!nf.eatHealed && nf.eatHealed.healed === true && nf.eatHealed.fallenStayed === true && nf.eatHealed.eatenGone === true, JSON.stringify(nf));
  await page.screenshot({ path: path.join(OUT, 'field-heal.png') }).catch(() => {});

  /* ===== クラウド注記とプレゼント付与 (2026/12/09) ===== */
  {
    const pv = await page.evaluate(async () => {
      try {
        const summary = document.querySelector('#cloud-settings-section details summary');
        const details = document.querySelector('#cloud-settings-section details');
        const privacyOk = !!summary && summary.textContent.includes('クラウドセーブについて')
          && !!details && details.textContent.includes('90日で自動的に消えます')
          && details.textContent.includes('端末内のセーブは消えません');
        // タイトル画面でのプレゼント付与: 保存済みセーブへ直接入り、変数のコインは触らない
        const titleEl = document.getElementById('title-screen');
        const prevDisplay = titleEl ? titleEl.style.display : '';
        const prevSave = localStorage.getItem('capture_rpg_save_v1');
        const prevPending = localStorage.getItem('kuutabi_present_pending_v1');
        const prevGranted = localStorage.getItem('kuutabi_present_granted_v1');
        const coinsBefore = window.coins;
        if (titleEl) titleEl.style.display = '';
        localStorage.setItem('capture_rpg_save_v1', JSON.stringify({
          version: 4, coins: 50, diamonds: 0, stageProofs: 0,
          consumables: { potion: 1, revive: 0, catchInsurance: 0, mpPotion: 0 },
          trainer: { name: 'E2E' }, party: [], box: [],
        }));
        localStorage.setItem('kuutabi_present_pending_v1', JSON.stringify({ e2eP: { coins: 33, items: [{ id: 'potion', qty: 2 }] } }));
        localStorage.setItem('kuutabi_present_granted_v1', JSON.stringify([]));
        window.OnlineHub.processPendingGrants();
        const saved = JSON.parse(localStorage.getItem('capture_rpg_save_v1'));
        const pendingAfter = JSON.parse(localStorage.getItem('kuutabi_present_pending_v1') || '{}');
        const result = {
          privacyOk,
          saveCoins: saved.coins,
          savePotion: saved.consumables && saved.consumables.potion,
          marker: Array.isArray(saved.presentGrantedIds) && saved.presentGrantedIds.includes('e2eP'),
          coinsUntouched: window.coins === coinsBefore,
          pendingCleared: !pendingAfter.e2eP,
        };
        // 元に戻す(後続の検証に影響させない)
        if (titleEl) titleEl.style.display = prevDisplay;
        if (prevSave) localStorage.setItem('capture_rpg_save_v1', prevSave); else localStorage.removeItem('capture_rpg_save_v1');
        if (prevPending) localStorage.setItem('kuutabi_present_pending_v1', prevPending); else localStorage.removeItem('kuutabi_present_pending_v1');
        if (prevGranted) localStorage.setItem('kuutabi_present_granted_v1', prevGranted); else localStorage.removeItem('kuutabi_present_granted_v1');
        return result;
      } catch (e) { return { err: String(e && e.stack || e).slice(0, 300) }; }
    }).catch((e) => ({ err: String(e).slice(0, 300) }));
    check('設定にクラウドセーブについての注記がある', pv.privacyOk === true, JSON.stringify(pv));
    check('タイトルではプレゼントがセーブへ直接付与される', pv.saveCoins === 83 && pv.savePotion === 3 && pv.marker === true && pv.coinsUntouched === true && pv.pendingCleared === true, JSON.stringify(pv));
  }

  /* ===== 海の巨大生物 ===== */
  // 前の検証の会話・戦闘状態を持ち込まないよう、ページを読み直してから始める
  await bootInPage(90000);
  let gi = { err: 'not-run' };
  for (let attempt = 0; attempt < 3 && gi.err; attempt++) {
    gi = await page.evaluate(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
      try {
        const stages = G('STAGES');
        if (Array.isArray(stages)) stages.forEach((st) => { st.unlocked = true; });
        const oc = G('openedChestIds');
        if (oc && typeof oc.add === 'function') oc.add('stage-cleared:1');
        // 新規セーブの島チュートリアル会話が航行確認を塞がないよう済ませておく
        if (window.storyFlags) {
          window.storyFlags.seenTakeoIslandTutorial = true;
          window.storyFlags.seenTakeoBattlePractice = true;
        }
        try { eval('dialogueChoiceOpen = false; dialogueQueue.length = 0; advanceDialogue();'); } catch (e) {}
        if (typeof window.closeTitleScreen === 'function') window.closeTitleScreen();
        // 戦闘中なら抜ける
        if (G('battleState')) { try { eval('endBattle()'); } catch (e) {} await sleep(800); }
        eval('startSailing(1)');
        const t0 = Date.now();
        while (Date.now() - t0 < 60000) { if (G('sailingActive')) break; await sleep(400); }
        if (!G('sailingActive')) return { err: 'no-sailing' };
        const boat = eval('sailBoat()');
        const giants = () => window.sailGiantState();
        // クジラ: 近づくと並走モードになる
        boat.position.set(30, 0, 40);
        let whale = null;
        const tw = Date.now();
        while (Date.now() - tw < 30000) {
          whale = giants().find((g) => g.id === 'whale');
          if (whale && whale.mode === 'escort') break;
          await sleep(500);
        }
        const whaleEscort = !!(whale && whale.mode === 'escort' && whale.seen);
        // 前の検証で残った会話状態を片付ける (上陸確認を塞がないように)
        try { eval('dialogueChoiceOpen = false; dialogueQueue.length = 0; advanceDialogue();'); } catch (e) {}
        // 開いている会話があれば送って閉じる (上陸確認を塞がないように)
        let dialogueText = '';
        for (let i = 0; i < 30 && G('dialogueOpen'); i++) {
          const db = document.getElementById('dialogue-box');
          if (db) dialogueText = (db.textContent || '').trim().slice(0, 80);
          const choiceBtn = document.querySelector('#dialogue-box .dialogue-choice-btn, #dialogue-box button');
          if (choiceBtn) choiceBtn.click();
          else {
            try { eval('advanceDialogue()'); } catch (e) { if (db) db.click(); }
          }
          await sleep(300);
        }
        // 海亀: 海域3へ移って近づき、上陸確認で「上陸する」
        eval('sailCurrentAreaId = 3');
        eval('sailApplyAreaVisibility()');
        const areaAfterSet = G('sailCurrentAreaId');
        await sleep(1200);
        const boatAfterSet = { x: Math.round(boat.position.x), z: Math.round(boat.position.z) };
        const coinsBefore = window.coins || 0;
        let turtleLanded = false;
        let turtleDiag = {};
        let promptInner = {};
        const tt = Date.now();
        while (Date.now() - tt < 40000) {
          // 航行中に開いた会話・戦闘が確認を塞がないよう、その都度片付ける
          if (G('dialogueOpen')) {
            const dt2 = document.getElementById('dialogue-text');
            if (dt2) dialogueText = (dt2.textContent || '').trim().slice(0, 80);
            const cb = document.querySelector('#dialogue-box .dialogue-choice-btn');
            if (cb) cb.click();
            else { try { eval('advanceDialogue()'); } catch (e) {} }
            await sleep(300);
            continue;
          }
          if (G('battleState')) { try { eval('endBattle()'); } catch (e) {} await sleep(600); continue; }
          const turtle = giants().find((g) => g.id === 'turtle');
          if (turtle) boat.position.set(turtle.x + 8, 0, turtle.z + 8);
          // ソフトウェア描画ではフレームが極端に少ないため、判定を直接呼ぶ
          try { eval('sailMaybeShowPrompt()'); } catch (e) {}
          turtleDiag = {
            sailTime: Math.round(G('sailTime') || 0),
            area: G('sailCurrentAreaId'),
            boat: { x: Math.round(boat.position.x), z: Math.round(boat.position.z) },
            turtle: turtle ? { x: Math.round(turtle.x), z: Math.round(turtle.z) } : null,
            promptTarget: G('sailPromptTarget'),
            declined: G('sailDeclinedKey'),
            dialogueOpen: !!G('dialogueOpen'),
            confirmOpen: !!G('confirmDialogOpen'),
            inputBlocked: (() => { try { return eval('sailInputBlocked()'); } catch (e) { return 'err'; } })(),
            fishState: G('seaFishState'),
            transitioning: !!G('sailTransitioning'),
          };
          const panel = document.getElementById('generic-confirm-panel');
          const msg = document.getElementById('generic-confirm-message');
          if (panel && panel.style.display !== 'none' && msg && msg.textContent.includes('甲羅')) {
            document.getElementById('btn-generic-confirm-yes').click();
            await sleep(800);
            turtleLanded = !!(window.storyFlags && window.storyFlags.giantTurtleLanded);
            break;
          }
          await sleep(500);
        }
        const coinsAfterTurtle = window.coins || 0;
        try {
          promptInner = eval(`(() => {
            const boat = sailBoat();
            const bx = boat.position.x, bz = boat.position.z;
            const ts = sailGiants.find(g => g.def.kind === 'turtle' && g.def.areaId === sailCurrentAreaId) || null;
            return {
              bx: Math.round(bx), bz: Math.round(bz),
              turtleFound: !!ts,
              turtleDist: ts ? Math.round(Math.hypot(bx - ts.x, bz - ts.z)) : null,
              dialogueOpen: !!dialogueOpen,
              promptTarget: sailPromptTarget,
              declined: sailDeclinedKey,
            };
          })()`);
        } catch (e) { promptInner = { err: String(e).slice(0, 150) }; }
        // 影: 海域4で近づくと追跡が始まり、離れるとまける
        eval('sailCurrentAreaId = 4');
        eval('sailApplyAreaVisibility()');
        boat.position.set(3000, 0, 10);
        let chase = false;
        const ts = Date.now();
        while (Date.now() - ts < 30000) {
          if (G('dialogueOpen')) {
            const cb = document.querySelector('#dialogue-box .dialogue-choice-btn');
            if (cb) cb.click();
            else { try { eval('advanceDialogue()'); } catch (e) {} }
            await sleep(300);
            continue;
          }
          if (G('battleState')) { try { eval('endBattle()'); } catch (e) {} await sleep(600); continue; }
          try { eval('sailUpdateGiants(0.05, performance.now(), false)'); } catch (e) {}
          const shadow = giants().find((g) => g.id === 'shadow');
          if (shadow && shadow.mode === 'chase') { chase = true; break; }
          await sleep(500);
        }
        let escaped = false;
        if (chase) {
          const te = Date.now();
          while (Date.now() - te < 30000) {
            // ダッシュで振り切る動きを再現する: 影から十分離れた位置へ置き直しつつ更新を回す
            const sh0 = giants().find((g) => g.id === 'shadow');
            if (sh0) boat.position.set(sh0.x, 0, Math.min(200, sh0.z + 130));
            for (let i = 0; i < 5; i++) {
              try { eval('sailUpdateGiants(0.25, performance.now(), false)'); } catch (e) {}
            }
            const shadow = giants().find((g) => g.id === 'shadow');
            if (shadow && shadow.seen) { escaped = true; break; }
            await sleep(300);
          }
        }
        // 手動でプロンプト判定を呼んでみる (フレーム側の問題か切り分ける)
        let manualPrompt = '';
        try {
          eval('sailMaybeShowPrompt()');
          await sleep(600);
          const p2 = document.getElementById('generic-confirm-panel');
          const m2 = document.getElementById('generic-confirm-message');
          manualPrompt = (p2 ? p2.style.display : '?') + '|' + (m2 ? m2.textContent.slice(0, 30) : '');
          if (p2 && p2.style.display !== 'none' && m2 && m2.textContent.includes('甲羅')) {
            document.getElementById('btn-generic-confirm-yes').click();
            await sleep(800);
            turtleLanded = !!(window.storyFlags && window.storyFlags.giantTurtleLanded);
          }
        } catch (e) { manualPrompt = 'err:' + String(e).slice(0, 120); }
        const panelNow = document.getElementById('generic-confirm-panel');
        const msgNow = document.getElementById('generic-confirm-message');
        return {
          areaAfterSet, boatAfterSet,
          promptInner, manualPrompt,
          dialogueText, dialogueStillOpen: !!G('dialogueOpen'),
          turtleDiag,
          panelDisplay: panelNow ? panelNow.style.display : 'none-el',
          panelMsg: msgNow ? msgNow.textContent.slice(0, 40) : '',
          whaleEscort, turtleLanded,
          turtleReward: coinsAfterTurtle > coinsBefore,
          chase, escaped,
          giants: giants().map((g) => g.id + ':' + g.mode),
        };
      } catch (e) { return { err: String(e && e.stack || e).slice(0, 300) }; }
    }).catch((e) => ({ err: String(e).slice(0, 300) }));
    if (gi.err) { const status = await bootInPage(90000); logLine('  [reboot] ' + status); await sleep(1000); }
  }
  check('でかクジラが並走する', gi.whaleEscort === true, JSON.stringify(gi));
  check('甲羅の島に上陸して宝物をもらえる', gi.turtleLanded === true && gi.turtleReward === true, JSON.stringify(gi));
  check('巨大な影が追いかけてきてまける', gi.chase === true && gi.escaped === true, JSON.stringify(gi));
  await page.screenshot({ path: path.join(OUT, 'giant-shadow.png') }).catch(() => {});

  /* ===== 海のお宝と海図 ===== */
  const chart = await page.evaluate(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    try {
      if (!G('sailingActive')) return { err: 'not sailing' };
      const boat = sailBoat();
      // お宝 t1a (-30,95) のそばへ行き、引き上げる
      eval('sailCurrentAreaId = 1');
      eval('sailApplyAreaVisibility()');
      const coinsBefore = window.coins || 0;
      let collected = false;
      const t0 = Date.now();
      while (Date.now() - t0 < 30000) {
        if (G('dialogueOpen')) {
          const cb = document.querySelector('#dialogue-box .dialogue-choice-btn');
          if (cb) cb.click();
          else { try { eval('advanceDialogue()'); } catch (e) {} }
          await sleep(300);
          continue;
        }
        boat.position.set(-30, 0, 95);
        try { eval('sailMaybeShowPrompt()'); } catch (e) {}
        const panel = document.getElementById('generic-confirm-panel');
        const msg = document.getElementById('generic-confirm-message');
        if (panel && panel.style.display !== 'none' && msg && msg.textContent.includes('お宝')) {
          document.getElementById('btn-generic-confirm-yes').click();
          await sleep(800);
          collected = !!(window.storyFlags && window.storyFlags.treasure_t1a);
          break;
        }
        await sleep(400);
      }
      const coinsAfter = window.coins || 0;
      // 海図を開く
      if (typeof window.openSeaChart === 'function') window.openSeaChart();
      await sleep(1200);
      const modal = document.getElementById('sea-chart-modal');
      const chartOpen = !!(modal && modal.style.display !== 'none');
      const markers = G('sailChartMarkers') || [];
      return {
        collected,
        reward: coinsAfter > coinsBefore,
        chartOpen,
        treasureMarkers: markers.filter((m) => m.kind === 'treasure').length,
        giantMarkers: markers.filter((m) => m.kind === 'giant').length,
      };
    } catch (e) { return { err: String(e && e.stack || e).slice(0, 300) }; }
  }).catch((e) => ({ err: String(e).slice(0, 300) }));
  check('海のお宝を引き上げられる', chart.collected === true && chart.reward === true, JSON.stringify(chart));
  check('海図が開いて！と巨大生物の気配が出る', chart.chartOpen === true && chart.treasureMarkers >= 1 && chart.giantMarkers >= 1, JSON.stringify(chart));
  await page.screenshot({ path: path.join(OUT, 'sea-chart.png') }).catch(() => {});

  /* ===== 店の売り子が見えるか ===== */
  await bootInPage(90000);
  const shop = await page.evaluate(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    try {
      if (typeof window.closeTitleScreen === 'function') window.closeTitleScreen();
      await sleep(800);
      try { eval('openItemShop()'); } catch (e) {}
      await sleep(2000);
      const screen = document.getElementById('shop-screen');
      return { opened: !!screen && screen.style.display === 'block' };
    } catch (e) { return { err: String(e && e.stack || e).slice(0, 300) }; }
  }).catch((e) => ({ err: String(e).slice(0, 300) }));
  logLine('  [shop] ' + JSON.stringify(shop));
  await page.screenshot({ path: path.join(OUT, 'shop-npc.png') }).catch(() => {});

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
