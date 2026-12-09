// タケオのつりざおプレゼント＋段階アップ制限の確認 (2026/12/09 追加)
// 使い方: npm run build のあと node scripts/verify-fishing-rod-gift.mjs
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'fishing-rod-gift');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8974;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/`;

let passed = 0, failed = 0;
const LOG_FILE = path.join(OUT, 'verify2.log');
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
  const launchPage = async () => {
    if (browser) { await browser.close().catch(() => {}); browser = null; }
    browser = await chromium.launch({
      executablePath: CHROME,
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'],
    });
    const ctx = await browser.newContext({ viewport: { width: 640, height: 400 } });
    page = await ctx.newPage();
    await page.route('**/*.mp3', (route) => route.abort());
    await page.route('**/*.{png,jpg,jpeg,webp}', (route) => route.abort());
    page.on('pageerror', (e) => logLine('[pageerror] ' + String(e).slice(0, 300)));
    page.on('crash', () => logLine('[pagecrash] renderer crashed'));
    return page;
  };
  await launchPage();
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const evT = (fn, arg, ms = 40000) => Promise.race([
    page.evaluate(fn, arg).catch(() => null),
    sleep(ms).then(() => null),
  ]);
  const safeEv = async (fn, arg) => {
    for (let i = 0; i < 10; i++) {
      try {
        return await Promise.race([
          page.evaluate(fn, arg),
          sleep(30000).then(() => { throw new Error('evaluate-timeout'); }),
        ]);
      } catch (e) { await sleep(1000); }
    }
    return null;
  };
  // メインスレッドが止まっていないか、定期的に生存確認を出す
  const heartbeat = setInterval(() => { logLine('  [hb] ' + new Date().toISOString()); }, 30000);
  // スクリーンショットはレンダラを落とすことがあるため、時間切れで打ち切って続行する
  const shot = async (name) => {
    await Promise.race([
      page.screenshot({ path: path.join(OUT, name) }).catch(() => {}),
      sleep(20000),
    ]);
  };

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

  for (let attempt = 0; attempt < 3; attempt++) {
    try { await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 }); break; }
    catch (e) { if (attempt === 2) throw e; logLine('  [retry] goto: ' + String(e).slice(0, 120)); await sleep(3000); }
  }
  const bootInPage = (budgetMs) => page.evaluate(async (budget) => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const t0 = Date.now();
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
      if (status === 'cutscene') await page.mouse.click(320, 200).catch(() => {});
      await sleep(500);
    }
  }
  await evT(() => { const b = document.getElementById('btn-login-bonus-close'); if (b) b.click(); });
  logLine('  [boot] login-bonus close done');
  await drainDialogues(15000);
  logLine('  [boot] drain done');

  // ページが落ちていたら再起動して島まで戻す(各セクションの冒頭で呼ぶ)
  const ensureIsland = async () => {
    const alive = (!page || page.isClosed()) ? false : await safeEv(() => {
      const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
      return !!G('islandPlayer');
    });
    if (alive) return;
    logLine('  [recover] ページを再起動して島へ戻る');
    for (let round = 0; round < 3; round++) {
      try {
        if (!page || page.isClosed()) await launchPage();
        await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 });
        break;
      } catch (e) {
        logLine('  [recover] goto失敗: ' + String(e).slice(0, 120));
        if (round === 2) throw e;
        await launchPage().catch(() => {});
        await sleep(3000);
      }
    }
    const t0 = Date.now();
    for (;;) {
      if (Date.now() - t0 > 600000) throw new Error('復旧: 島で動けるようにならない');
      const status = await bootInPage(90000);
      logLine('  [recover-boot] ' + status);
      if (status === 'island') break;
      if (status === 'cutscene') await page.mouse.click(320, 200).catch(() => {});
      await sleep(500);
    }
    await drainDialogues(15000);
  };

  const readState = () => safeEv(() => {
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    return {
      tier: G('fishingRodTier'),
      bait: G('baitCount'),
      gifted: !!(G('storyFlags') && G('storyFlags').takeoRodGifted),
      dialogueOpen: G('dialogueOpen') === true,
      dialogueText: document.getElementById('dialogue-text')?.textContent || '',
      dialogueName: document.getElementById('dialogue-name')?.textContent || '',
    };
  });

  /* ===== 1. プレゼント本体 ===== */
  logLine('== 1. プレゼント本体 ==');
  await safeEv(() => {
    const G = (name) => eval(name);
    G('fishingRodTier = 0'); window.fishingRodTier = 0;
    G('baitCount = 0'); window.baitCount = 0;
    storyFlags.takeoRodGifted = false;
  });
  const grantResult = await safeEv(() => window.grantTakeoRodGift());
  let st = await readState();
  check('grantTakeoRodGift で tier=1・えさ5・フラグ', grantResult === true && st.tier === 1 && st.bait === 5 && st.gifted, JSON.stringify(st));
  const grant2 = await safeEv(() => window.grantTakeoRodGift());
  st = await readState();
  check('2回目は渡らない', grant2 === false && st.bait === 5, JSON.stringify(st));

  /* ===== 2. 店の段階アップ表示＋ランクアップ演出 ===== */
  logLine('== 2. 店の段階アップ表示＋ランクアップ演出 ==');
  await ensureIsland();
  const rowsLocked = await safeEv(() => {
    const G = (name) => eval(name);
    G('fishingRodTier = 1'); window.fishingRodTier = 1;
    G('baitCount = 5'); window.baitCount = 5;
    G('coins = 5000');
    const s10 = STAGES.find(s => s.no === 10); if (s10) s10.unlocked = false;
    if (typeof openedChestIds !== 'undefined') openedChestIds.delete('stage-cleared:9');
    return renderFishingGearShopRows();
  });
  check('ステージ9未クリア: 条件表示＋無効ボタン', !!rowsLocked && rowsLocked.includes('ステージ9クリア後に買えるよ') && rowsLocked.includes('disabled'), String(rowsLocked).slice(0, 200));
  check('未解放行にも効果が数値で書かれている', !!rowsLocked && rowsLocked.includes('レア魚（ブリ・マグロ）1.5倍') && rowsLocked.includes('サイズ+4cm'), String(rowsLocked).slice(0, 300));
  const rowsUnlocked = await safeEv(() => {
    if (typeof openedChestIds !== 'undefined') openedChestIds.add('stage-cleared:9');
    return renderFishingGearShopRows();
  });
  check('ステージ9クリア後: 600コインで買える', !!rowsUnlocked && rowsUnlocked.includes('600コインで買う') && !rowsUnlocked.includes('disabled'), String(rowsUnlocked).slice(0, 200));
  check('購入行に効果が数値で書かれている', !!rowsUnlocked && rowsUnlocked.includes('成功ゾーン85°') && rowsUnlocked.includes('あわせ猶予2.1秒'), String(rowsUnlocked).slice(0, 300));
  await safeEv((html) => {
    let box = document.getElementById('rod-verify-box');
    if (!box) {
      box = document.createElement('div');
      box.id = 'rod-verify-box';
      box.style.cssText = 'position:fixed;left:50%;top:40%;transform:translate(-50%,-50%);z-index:99999;background:#fff8ea;color:#222;padding:16px;border:2px solid #b08968;border-radius:10px;width:460px;';
      document.body.appendChild(box);
    }
    box.innerHTML = '<div style="font-weight:bold;margin-bottom:8px;">つりざお購入欄（ステージ9クリア後）</div>' + html;
  }, rowsUnlocked);
  await sleep(400);
  await shot('rod-shop-row.png');
  await safeEv(() => { document.getElementById('rod-verify-box')?.remove(); });
  const buyResult = await safeEv(() => {
    window.__fanfareCount = 0;
    if (typeof SFX !== 'undefined') { const orig = SFX.fanfare; SFX.fanfare = () => { window.__fanfareCount++; if (orig) orig(); }; }
    buyFishingRod();
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    const toasts = Array.from(document.querySelectorAll('#toast, .toast, [id*=toast]')).map(e => e.textContent).join(' | ');
    return { tier: G('fishingRodTier'), coins: G('coins'), bait: G('baitCount'), fanfare: window.__fanfareCount, toasts: toasts.slice(0, 300) };
  });
  check('購入で tier=2・600コイン減・えさ+5', !!buyResult && buyResult.tier === 2 && buyResult.coins === 4400 && buyResult.bait === 10, JSON.stringify(buyResult));
  check('購入成功でファンファーレが鳴る', !!buyResult && buyResult.fanfare >= 1, JSON.stringify(buyResult));
  await sleep(300);
  await shot('rod-rankup.png');

  /* ===== 3. 追いつき導線(タケオ) ===== */
  logLine('== 3. 追いつき導線(タケオ) ==');
  await ensureIsland();
  const diagState = () => safeEv(() => {
    const G = (name) => { try { return eval(name); } catch (e) { return 'ERR:' + String(e).slice(0, 60); } };
    const lb = document.getElementById('login-bonus-modal');
    return {
      tier: G('fishingRodTier'), winTier: window.fishingRodTier, bait: G('baitCount'),
      gifted: !!(G('storyFlags') && G('storyFlags').takeoRodGifted),
      ready: typeof window.isTakeoRodGiftCatchUpReady === 'function' ? window.isTakeoRodGiftCatchUpReady() : 'nofn',
      dlg: G('dialogueOpen'), dlgName: document.getElementById('dialogue-name')?.textContent || '',
      dlgText: (document.getElementById('dialogue-text')?.textContent || '').slice(0, 40),
      cut: G('openingCutscenePlaying'),
      menu: typeof window.isIslandMenuOpen === 'function' ? window.isIslandMenuOpen() : 'nofn',
      overlay: G('islandOverlayOpen'),
      lbFlex: !!lb && lb.style.display === 'flex',
      pending: G('dialogueStartPendingCount'),
    };
  });
  const runCatchUp = async (label, expectName) => {
    const t0 = Date.now();
    let sawDialogue = false;
    while (Date.now() - t0 < 90000) {
      const d = await diagState();
      logLine(`  [diag:${label}] ` + JSON.stringify(d));
      if (d && d.gifted && d.tier === 1) return { sawDialogue, done: true, d };
      if (d && d.dlg) {
        sawDialogue = true;
        await evT(() => {
          const b = document.querySelector('.quiz-option-btn');
          if (b) { b.click(); return; }
          if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
        });
      }
      await sleep(1000);
    }
    return { sawDialogue, done: false, d: await diagState() };
  };
  await safeEv(() => {
    const G = (name) => eval(name);
    G('fishingRodTier = 0'); window.fishingRodTier = 0;
    G('baitCount = 0'); window.baitCount = 0;
    storyFlags.takeoRodGifted = false;
    storyFlags.seenTakeoCurseAftermath = false;
    const s4 = STAGES.find(s => s.no === 4); if (s4) s4.unlocked = true;
    window.checkTakeoRodGiftCatchUp();
  });
  {
    const r = await runCatchUp('takeo', 'タケオ');
    check('追いつき会話が出る(タケオ)', r.sawDialogue, JSON.stringify(r.d));
    check('会話後に竿とえさを受け取る', r.done && r.d.bait === 5, JSON.stringify(r.d));
  }

  /* ===== 4. 追いつき導線(スイートポテト) ===== */
  logLine('== 4. 追いつき導線(スイートポテト) ==');
  await ensureIsland();
  await safeEv(() => {
    const G = (name) => eval(name);
    G('fishingRodTier = 0'); window.fishingRodTier = 0;
    G('baitCount = 0'); window.baitCount = 0;
    storyFlags.takeoRodGifted = false;
    storyFlags.seenTakeoCurseAftermath = true;
    window.checkTakeoRodGiftCatchUp();
  });
  {
    const r = await runCatchUp('sweet', 'スイートポテト');
    check('タケオ不在時はスイートポテトが渡す', r.sawDialogue, JSON.stringify(r.d));
    check('スイートポテト経由でも受け取れる', r.done && r.d.bait === 5, JSON.stringify(r.d));
  }

  /* ===== 5. 釣り画面の竿効果表示＋竿の見た目 ===== */
  logLine('== 5. 釣り画面の竿効果表示＋竿の見た目 ==');
  await ensureIsland();
  const rodFx = await safeEv(() => {
    const G = (name) => eval(name);
    G('fishingRodTier = 3'); window.fishingRodTier = 3;
    if (typeof window.updateFishUI === 'function') window.updateFishUI();
    const modal = document.getElementById('fishing-ring-modal');
    if (modal) modal.style.display = 'flex';
    const el = document.getElementById('fishing-rod-effect');
    let colors = null;
    try {
      window.applyFishingRodTierVisual(3);
      colors = {
        shaft: fishingRod.userData.shaftMat.color.getHexString(),
        reel: fishingRod.userData.reelMat.color.getHexString(),
        line: fishingLine.material.color.getHexString(),
      };
      window.applyFishingRodTierVisual(2);
      colors.shaft2 = fishingRod.userData.shaftMat.color.getHexString();
      colors.reel2 = fishingRod.userData.reelMat.color.getHexString();
      window.applyFishingRodTierVisual(3);
    } catch (e) { colors = 'ERR:' + String(e).slice(0, 120); }
    return { text: el ? el.textContent : null, colors };
  });
  check('釣り画面に竿の効果が数値で出る', !!rodFx && !!rodFx.text && rodFx.text.includes('レア魚（ブリ・マグロ）2.5倍') && rodFx.text.includes('10%で2匹連釣'), JSON.stringify(rodFx));
  check('竿の見た目: 3段階目は金色・2段階目は青', !!rodFx && rodFx.colors && rodFx.colors.shaft === 'f2c230' && rodFx.colors.shaft2 === '3a7bd5' && rodFx.colors.reel2 === 'dfe6ee' && rodFx.colors.line === 'ffe98a', JSON.stringify(rodFx && rodFx.colors));
  await sleep(400);
  await shot('rod-fishing-screen.png');
  await safeEv(() => { const m = document.getElementById('fishing-ring-modal'); if (m) m.style.display = 'none'; });

  /* ===== 6. でんせつの竿: 連釣＋虹色カットイン ===== */
  logLine('== 6. でんせつの竿: 連釣＋虹色カットイン ==');
  await ensureIsland();
  const dbl = await safeEv(() => {
    const G = (name) => eval(name);
    G('fishingRodTier = 3'); window.fishingRodTier = 3;
    const origRandom = Math.random;
    Math.random = () => 0.05; // 連釣抽選(0.05<0.10)を通す
    const before = (typeof fishStock !== 'undefined') ? fishStock.length : -1;
    window.addCaughtFishToStock({ name: 'タイ', sizeCm: 30 });
    Math.random = origRandom;
    window.showFishCatchCutin({ name: 'タイ', sizeCm: 30 });
    const box = document.getElementById('fish-catch-box');
    const count = document.getElementById('fish-catch-food-count');
    return {
      added: (typeof fishStock !== 'undefined') ? fishStock.length - before : -1,
      countText: count ? count.textContent : null,
      legendary: box ? box.classList.contains('fish-legendary-rod') : false,
    };
  });
  check('連釣で魚が2匹増える', !!dbl && dbl.added === 2, JSON.stringify(dbl));
  check('カットインに連釣表示が出る', !!dbl && !!dbl.countText && dbl.countText.includes('2匹連釣'), JSON.stringify(dbl));
  check('カットインに虹色の光が付く', !!dbl && dbl.legendary === true, JSON.stringify(dbl));
  await sleep(400);
  await shot('rod-legendary-cutin.png');
  await safeEv(() => { const m = document.getElementById('fish-catch-modal'); if (m) m.style.display = 'none'; });

  /* ===== 7. チュートリアル相当: プレゼント会話→付与 ===== */
  logLine('== 7. プレゼント会話→付与(チュートリアル相当) ==');
  await ensureIsland();
  const tut = await safeEv(() => {
    const G = (name) => eval(name);
    G('fishingRodTier = 0'); window.fishingRodTier = 0;
    G('baitCount = 0'); window.baitCount = 0;
    storyFlags.takeoRodGifted = false;
    const lines = window.getTakeoRodGiftLines();
    showDialogue(lines, () => { window.grantTakeoRodGift(); });
    return { lineCount: Array.isArray(lines) ? lines.length : -1, firstName: lines && lines[0] ? lines[0].name : null };
  });
  check('プレゼント会話はタケオの3行', !!tut && tut.lineCount === 3 && tut.firstName === 'タケオ', JSON.stringify(tut));
  {
    const t0 = Date.now();
    let done = false;
    while (Date.now() - t0 < 60000) {
      const d = await diagState();
      if (d && d.gifted && d.tier === 1 && d.bait === 5) { done = true; break; }
      if (d && d.dlg) await evT(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
      await sleep(800);
    }
    check('プレゼント会話のあと竿とえさを受け取る', done);
  }

  /* ===== 8. 実機動画バグ: 釣果の順序・あたり表示・竿名 ===== */
  logLine('== 8. 実機動画バグ: 釣果の順序・あたり表示・竿名 ==');
  await ensureIsland();
  const orderSetup = await safeEv(() => {
    const G = (name) => eval(name);
    G('fishingRodTier = 3'); window.fishingRodTier = 3;
    window.__recipeCalls = [];
    window.onFishCaughtForRecipes = (name, size) => { window.__recipeCalls.push([name, size, performance.now()]); };
    if (typeof window.updateFishUI === 'function') window.updateFishUI();
    const rodStatus = document.getElementById('fishing-rod-status')?.textContent || '';
    // 釣果を発生させる(飛翔演出→結果ダイアログ)
    G('landFish')(true, { name: 'タイ', sizeCm: 48 });
    return { rodStatus };
  });
  check('確認パネルの竿名が段階名で分かる', !!orderSetup && orderSetup.rodStatus === 'つりざお（でんせつの）', JSON.stringify(orderSetup));
  {
    // 演出中: 待機プロンプトが出ず、レシピ通知もまだ出ていないこと
    let sawCutin = false, recipeBeforeClose = null, hintDuring = null;
    const t0 = Date.now();
    while (Date.now() - t0 < 30000) {
      const s = await safeEv(() => ({
        cutin: document.getElementById('fish-catch-modal')?.style.display === 'flex',
        recipes: (window.__recipeCalls || []).length,
        hint: document.getElementById('fishing-talk-hint')?.style.display || '',
      }));
      if (s && s.cutin) { sawCutin = true; recipeBeforeClose = s.recipes; hintDuring = s.hint; break; }
      if (s && s.hint === 'block') hintDuring = 'block';
      await sleep(400);
    }
    check('結果ダイアログが出る', sawCutin);
    check('ダイアログ表示中はレシピ通知がまだ出ていない', recipeBeforeClose === 0, `recipes=${recipeBeforeClose}`);
    check('演出中は待機プロンプトが出ていない', hintDuring !== 'block', `hint=${hintDuring}`);
    await shot('rod-catch-order.png');
    await safeEv(() => { document.getElementById('btn-fish-catch-close')?.click(); });
    await sleep(800);
    const after = await safeEv(() => ({ recipes: (window.__recipeCalls || []).length, first: (window.__recipeCalls || [])[0] || null }));
    check('ダイアログを閉じた後にレシピ通知が出る', !!after && after.recipes >= 1 && after.first && after.first[0] === 'タイ', JSON.stringify(after));
  }
  {
    // あたりのゲージ表示で古いトーストが消える
    const biteToast = await safeEv(() => {
      showToast('つりざおを なげた……');
      const before = document.getElementById('toast')?.style.opacity;
      const rod = FISHING_ROD_TIERS[3];
      openFishingRingUI(rod, () => {}, { name: 'アジ', sizeCm: 20 });
      const after = document.getElementById('toast')?.style.opacity;
      const ringVisible = document.getElementById('fishing-ring-modal')?.style.display;
      if (typeof cancelFishing === 'function') cancelFishing();
      return { before, after, ringVisible };
    });
    check('あたりのゲージ表示で古いトーストが消える', !!biteToast && biteToast.before === '1' && biteToast.after === '0', JSON.stringify(biteToast));
  }

  logLine(`\n${passed} passed, ${failed} failed`);
  process.exitCode = failed > 0 ? 1 : 0;
} catch (e) {
  logLine('[fatal] ' + String(e && e.stack || e).slice(0, 800));
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
