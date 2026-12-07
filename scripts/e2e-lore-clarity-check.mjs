// 豆知識・図鑑設定の書き直しと表示場所の変更 (2026/12/07) の実ブラウザ確認
//   ① 図鑑詳細に新しい豆知識の見出しと設定文が出る (旧見出し「ブルーム現象」等が残っていない)
//   ② 捕獲時の豆知識行が新しい文言になる
//   ③ ローディングの豆知識が全て1文40字以内
//   ④ 捕獲の発表画面 (図鑑登録ポップアップ) に豆知識・栄養の行・新しく開いた設定断片が出る
//   ⑤ 勝利リザルトには豆知識が出ず、倒して開いた設定断片の知らせだけが出る
// 使い方: npm run build のあと node scripts/e2e-lore-clarity-check.mjs
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'lore-clarity');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8971;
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

  /* ===== 1. タイトル → 新規開始 → 島 ===== */
  for (let attempt = 0; attempt < 3; attempt++) {
    try { await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 }); break; }
    catch (e) { if (attempt === 2) throw e; logLine('  [retry] goto: ' + String(e).slice(0, 120)); await sleep(3000); }
  }
  {
    const t0 = Date.now();
    let nullStreak = 0;
    for (;;) {
      if (Date.now() - t0 > 1200000) throw new Error('タイトルから新規開始に進めない');
      const st = await evT(() => {
        const tap = document.getElementById('title-tap-start');
        return {
          confirm: window.confirmDialogOpen === true,
          appearance: document.getElementById('appearance-modal')?.classList.contains('show'),
          notice: document.getElementById('daily-notice-modal')?.classList.contains('show'),
          titleBtn: !!document.getElementById('btn-title-new'),
          tapVisible: !!tap && tap.getClientRects().length > 0 && getComputedStyle(tap).display !== 'none',
          menuOpen: document.getElementById('title-screen')?.classList.contains('title-menu-open') || document.querySelector('.title-menu-open') !== null,
          loaded: (typeof window.isGameFullyLoaded === 'function') ? window.isGameFullyLoaded() : null,
        };
      });
      if (st && st.appearance) break;
      if (!st) {
        nullStreak++;
        if (nullStreak >= 24) {
          logLine('  [title] 状態が取れないため再読込する');
          await page.reload({ waitUntil: 'domcontentloaded', timeout: 180000 }).catch(() => {});
          nullStreak = 0;
        }
      } else {
        nullStreak = 0;
        if (st.confirm) { await evT(() => document.getElementById('btn-generic-confirm-yes')?.click()); }
        else if (st.notice) { await evT(() => document.getElementById('btn-daily-notice-ok')?.click()); }
        else if (st.tapVisible && !st.menuOpen) { await evT(() => document.getElementById('title-tap-start')?.click()); }
        else if (st.titleBtn) { await evT(() => document.getElementById('btn-title-new')?.click()); }
      }
      await sleep(3000);
    }
  }
  // タイトル画面の豆知識表示を撮影 (メニューを開いた状態のタイトル)
  const titleTip = await evT(() => {
    const el = document.getElementById('title-tip');
    return el ? el.textContent : null;
  });
  logLine('  [title-tip] ' + JSON.stringify(titleTip));
  await page.screenshot({ timeout: 180000, path: path.join(OUT, '01-title.png') }).catch(() => {});

  await page.waitForSelector('#btn-appearance-start', { state: 'attached', timeout: 240000 });
  await ev(() => document.getElementById('btn-appearance-start').click());
  {
    const t0 = Date.now();
    let iter = 0;
    for (;;) {
      if (Date.now() - t0 > 900000) throw new Error('島で動けるようにならない');
      const s = await evT(() => ({
        cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
        overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
        titleClosed: typeof titleScreenOpen === 'undefined' || titleScreenOpen === false,
      }));
      if (iter % 10 === 0) logLine('  [island] ' + JSON.stringify(s));
      iter++;
      if (s && s.dlg) {
        const picked = await evT(() => { const b = document.querySelector('.quiz-option-btn'); if (b) { b.click(); return true; } return false; });
        if (!picked) await evT(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
        await sleep(200); continue;
      }
      // titleScreenOpen はフェードの都合で遅れることがあるため、島に入れていれば進める
      if (s && !s.cut && s.island && s.overlay) break;
      if (s && s.cut) await page.mouse.click(480, 300).catch(() => {});
      await sleep(600);
    }
  }
  await ev(() => { const b = document.getElementById('btn-login-bonus-close'); if (b) b.click(); });
  await drainDialogues(30000);
  check('島に入れた', await ev(() => typeof islandPlayer !== 'undefined' && !!islandPlayer));

  /* ===== 2. 図鑑詳細の豆知識と設定 ===== */
  const setup = await ev(() => {
    caughtMonsters.add('チョコドロップ');
    caughtMonsters.add('抹茶ロール');
    if (typeof discoveredMonsters !== 'undefined') {
      discoveredMonsters.add('チョコドロップ');
      discoveredMonsters.add('抹茶ロール');
    }
    loreMaxLevels['チョコドロップ'] = 30;
    loreMaxLevels['抹茶ロール'] = 30;
    openDexModal();
    const idx = ENEMY_TYPES.findIndex((t) => t.name === 'チョコドロップ');
    renderDexDetailContent(ENEMY_TYPES[idx], idx, false);
    const detail = document.getElementById('dex-detail-box');
    return { idx, text: detail ? detail.textContent.replace(/\s+/g, ' ') : '' };
  });
  logLine('  [dex] ' + setup.text.slice(0, 400));
  check('図鑑詳細に新しい豆知識の見出しが出る', setup.text.includes('チョコが白くなるのはカビじゃない'));
  check('図鑑詳細に旧見出し「ブルーム現象」が残っていない', !setup.text.includes('ブルーム現象'));
  check('図鑑詳細に設定文が出る', setup.text.includes('チョコの 詰め合わせから はぐれた ひと粒'));
  check('図鑑詳細に栄養メモが残っている', setup.text.includes('主な栄養'));
  await sleep(800);
  await page.screenshot({ timeout: 180000, path: path.join(OUT, '02-dex-choco.png') });
  logLine('[ok] 図鑑詳細 (チョコドロップ) を撮影');

  const matcha = await ev(() => {
    const idx = ENEMY_TYPES.findIndex((t) => t.name === '抹茶ロール');
    renderDexDetailContent(ENEMY_TYPES[idx], idx, false);
    const detail = document.getElementById('dex-detail-box');
    return detail ? detail.textContent.replace(/\s+/g, ' ') : '';
  });
  check('抹茶ロールの豆知識が新しい見出しになっている', matcha.includes('抹茶は長持ち、クリームは足が早い'));
  check('抹茶ロールの旧見出し「素材と組み合わせの落差」が残っていない', !matcha.includes('素材と組み合わせの落差'));
  await sleep(800);
  await page.screenshot({ timeout: 180000, path: path.join(OUT, '03-dex-matcha.png') });
  logLine('[ok] 図鑑詳細 (抹茶ロール) を撮影');

  /* ===== 3. 捕獲時の豆知識行 ===== */
  const lines = await ev(() => ({
    choco: window.getMonsterKnowledgeLine('チョコドロップ', 'capture'),
    matcha: window.getMonsterKnowledgeLine('抹茶ロール', 'capture'),
    kaniLore: window.getMonsterLoreState('カニロード').lore[2],
  }));
  logLine('  [capture choco] ' + lines.choco);
  logLine('  [capture matcha] ' + lines.matcha);
  check('捕獲時の豆知識 (チョコ) が新しい文言', lines.choco.includes('チョコが白くなるのはカビじゃない') && !lines.choco.includes('ブルーム現象'));
  check('捕獲時の豆知識 (抹茶) が新しい文言', lines.matcha.includes('抹茶は長持ち、クリームは足が早い'));
  check('カニロード設定3が書き直し後の文', lines.kaniLore.includes('ヤドカリに 近い 仲間で、脚も 見た目より 少ない'));

  /* ===== 4. ローディングの豆知識 ===== */
  const tips = await ev(() => {
    const entries = window.getKnowledgeEntries({ usage: 'ロード画面tips' });
    const bad = [];
    entries.forEach((e) => {
      e.content.split(/[。？]/).filter((s) => s.trim().length > 40).forEach((s) => bad.push(e.id + ':' + s.trim().length));
    });
    return { count: entries.length, bad };
  });
  check('ローディングの豆知識が全て1文40字以内', tips.bad.length === 0, tips.bad.join(','));
  logLine('  [tips] 件数=' + tips.count);

  /* ===== 5. スマホ横持ちで図鑑を撮影 ===== */
  await page.setViewportSize({ width: 844, height: 390 });
  await ev(() => {
    const idx = ENEMY_TYPES.findIndex((t) => t.name === 'チョコドロップ');
    renderDexDetailContent(ENEMY_TYPES[idx], idx, false);
  });
  await sleep(800);
  await page.screenshot({ timeout: 180000, path: path.join(OUT, '04-dex-phone.png') });
  logLine('[ok] スマホ横持ちの図鑑を撮影');

  /* ===== 6. 捕獲の発表画面 (図鑑登録ポップアップ) ===== */
  await page.setViewportSize({ width: 960, height: 600 });
  const popup = await ev(() => {
    const name = '大福おばけ';
    const before = window.snapshotLoreUnlocks(name);
    window.markMonsterCaught(name);
    window.recordLoreMaxLevel(name, 16); // Lv15到達ぶんも開く想定
    window.queueNewLoreUnlocks(name, before);
    const type = ENEMY_TYPES.find((t) => t.name === name);
    showDexNewRegistration(type);
    const trivia = document.getElementById('dex-new-registration-trivia');
    const lore = document.getElementById('dex-new-registration-lore');
    const loreTexts = window.getMonsterLore(name);
    return {
      display: document.getElementById('dex-new-registration').style.display,
      trivia: trivia ? trivia.textContent.replace(/\s+/g, ' ') : '',
      lore: lore ? lore.textContent.replace(/\s+/g, ' ') : '',
      lore1: loreTexts[0].replace(/\s+/g, ' '),
      lore2: loreTexts[1].replace(/\s+/g, ' '),
      queueLeft: window.peekLoreUnlocks().filter((u) => u.name === name).length,
    };
  });
  logLine('  [popup trivia] ' + popup.trivia.slice(0, 200));
  logLine('  [popup lore] ' + popup.lore.slice(0, 200));
  check('発表画面が表示される', popup.display === 'flex');
  check('発表画面に新しい豆知識が出る', popup.trivia.includes('豆知識:') && !popup.trivia.includes('デンプンの老化'));
  check('発表画面に栄養の行が出る', popup.trivia.includes('この子を食べると'));
  check('発表画面に設定断片の1つ目が出る', popup.lore.includes(popup.lore1.slice(0, 12)));
  check('発表画面に設定断片の2つ目 (Lv15) も出る', popup.lore.includes(popup.lore2.slice(0, 12)));
  check('発表画面で知らせ待ちが消費される', popup.queueLeft === 0);
  await sleep(800);
  await page.screenshot({ timeout: 180000, path: path.join(OUT, '05-popup.png') });
  logLine('[ok] 発表画面 (PC) を撮影');
  await page.setViewportSize({ width: 844, height: 390 });
  await sleep(800);
  await page.screenshot({ timeout: 180000, path: path.join(OUT, '06-popup-phone.png') });
  logLine('[ok] 発表画面 (スマホ横持ち) を撮影');
  await ev(() => document.getElementById('btn-dex-new-registration-close')?.click());

  /* ===== 7. 勝利リザルト: 豆知識は出ず、設定解放の知らせだけ ===== */
  await page.setViewportSize({ width: 960, height: 600 });
  const victory = await ev(() => {
    battleLoreSnapshot = {};
    battleLoreSnapshot['水しぶきの分身'] = window.snapshotLoreUnlocks('水しぶきの分身');
    openedChestIds.add('stage-cleared:5');
    showBattleVictoryResults(() => {});
    const el = document.getElementById('battle-victory-knowledge');
    const lore1 = window.getMonsterLore('水しぶきの分身')[0].replace(/\s+/g, ' ');
    return {
      text: el ? el.textContent.replace(/\s+/g, ' ') : '',
      lore1Head: lore1.slice(0, 12),
      modalDisplay: document.getElementById('battle-victory-modal').style.display,
    };
  });
  logLine('  [victory] ' + victory.text.slice(0, 200));
  check('リザルトに豆知識は出ない', !victory.text.includes('豆知識:'));
  check('リザルトに倒して開いた設定断片の知らせが出る', victory.text.includes('設定が開いた') && victory.text.includes(victory.lore1Head));
  await sleep(800);
  await page.screenshot({ timeout: 180000, path: path.join(OUT, '07-victory.png') });
  logLine('[ok] 勝利リザルトを撮影');
  await ev(() => document.getElementById('btn-battle-victory-close')?.click());

  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify({ passed, failed, lines, tips, popup, victory }, null, 2));
  logLine(`\n結果: ${passed} passed, ${failed} failed`);
} catch (e) {
  logLine('[fatal] ' + String(e && e.stack || e).slice(0, 800));
  failed++;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
  process.exit(failed > 0 ? 1 : 0);
}
