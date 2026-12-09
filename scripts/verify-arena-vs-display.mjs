// みんなと対戦 VS画面の表示修正の目視確認 (2026/12/09)
//  ① 相手カードのHPが「HP 現在/最大」の形で自分側とそろう
//  ② 表示名が空の相手は「なまえのないプレイヤーの編成」と出る(名前ありはその名前)
//  ③ PC広画面・スマホ横持ちで重なりがない
// 使い方: npm run build のあと node scripts/verify-arena-vs-display.mjs
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'arena-vs-display');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8971;
const CHROME = process.env.CHROME_PATH || [
  `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`,
  `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-linux64/chrome-headless-shell`,
  `${process.env.HOME}/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`,
].find((p) => fs.existsSync(p));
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

// 検証用セーブ: ステージ5解放済み + パーティ3体(1体はHPが減った状態)
const save = JSON.parse(fs.readFileSync(path.join(process.env.HOME, 'workspace/kuutabi-work/stage5-save.json'), 'utf8'));
const member = (typeName, hp, maxHp, atk, level, mp, maxMp) => ({
  typeName, evolved: false, hp, maxHp, atk, level, exp: 0, rarity: 2, mp, maxMp,
  equips: { '頭': null, '服': null, '足': null }, freshnessElapsedMs: 0, freshnessDecayMult: 1,
});
save.party = [
  member('チョコドロップ', 141, 141, 30, 18, 40, 51),
  member('いちごおばけ', 88, 120, 26, 16, 30, 44),
  member('もちもち', 97, 97, 22, 15, 25, 38),
];
save.trainer = { ...save.trainer, hp: 120, maxHp: 120, atk: 20, level: 15, mp: 30, maxMp: 30 };
save.loginBonusDismissedDate = new Date().toISOString().slice(0, 10);
const SAVE_JSON = JSON.stringify(save);

async function runViewport(browser, label, viewport) {
  const ctx = await browser.newContext({ viewport, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 200)));
  await page.route('**kuutabi-backend.onrender.com**', (route) => route.abort());
  await page.addInitScript((saveJson) => {
    try { localStorage.setItem('capture_rpg_save_v1', saveJson); } catch (e) {}
  }, SAVE_JSON);
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const waitFor = async (name, fn, timeout = 30000) => {
    const t0 = Date.now();
    for (;;) {
      const ok = await ev(fn).catch(() => false);
      if (ok) return true;
      if (Date.now() - t0 > timeout) { logLine(`  [TIMEOUT] ${name}`); return false; }
      await sleep(300);
    }
  };

  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await waitFor('タイトル表示', () => {
    const b = document.getElementById('btn-title-continue');
    return !!b && b.offsetParent !== null;
  });
  await ev(() => document.getElementById('btn-title-continue')?.click());
  const islandOk = await waitFor('島表示', () => {
    const el = document.getElementById('island-overlay');
    if (!el) return false;
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0;
  }, 90000);
  if (!islandOk) {
    await page.screenshot({ path: path.join(OUT, `debug-island-${label}.png`) }).catch(() => {});
    const st = await ev(() => ({
      title: document.title,
      island: (() => { const el = document.getElementById('island-overlay'); return el ? { display: getComputedStyle(el).display, rect: el.getBoundingClientRect().toJSON() } : null; })(),
      visibleButtons: [...document.querySelectorAll('button')].filter(b => b.getBoundingClientRect().width > 0).map(b => b.id || b.textContent.trim().slice(0, 20)).slice(0, 20),
    })).catch((e) => ({ err: String(e).slice(0, 200) }));
    logLine('[DEBUG island] ' + JSON.stringify(st).slice(0, 800));
    throw new Error('島画面に到達できない');
  }
  // 会話が出たら送る
  for (let i = 0; i < 20; i++) {
    const dlg = await ev(() => (typeof dialogueOpen !== 'undefined' ? dialogueOpen : false)).catch(() => false);
    if (!dlg) break;
    await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
    await sleep(200);
  }

  // クラウドAPIをモックしてアリーナを開ける状態にする
  await ev(() => {
    window.__mockOpponentName = 'ライバル';
    const cs = window.CloudSave;
    if (cs) {
      cs.isReady = () => true;
      cs.deviceId = () => 'dev-verify';
      cs.playerId = () => 'p-verify';
      cs.api = async (method, path) => {
        const ok = (body) => ({ status: 200, body });
        if (path.includes('/arena/me')) return ok({ wins: 3, losses: 1, rating: 1010, hasParty: true });
        if (path.includes('/arena/party')) return ok({});
        if (path.includes('/arena/opponent')) return ok({
          matchId: 'm-verify', opponentName: window.__mockOpponentName,
          partyJson: JSON.stringify([
            { typeName: 'チョコドロップ', name: 'チョコ', element: 'dark', level: 20, maxHp: 45, hp: 45, atk: 40, maxMp: 40, mp: 40, spd: 5 },
            { typeName: 'チョコドロップ', name: 'チョコ2', element: 'dark', level: 22, maxHp: 320, hp: 320, atk: 42, maxMp: 40, mp: 40, spd: 6 },
          ]),
        });
        if (path.includes('/arena/history')) return ok({ history: [
          { defender: true, opponentName: 'ライバル', won: true, reportedAt: '2026-12-09T00:00:00Z' },
          { defender: false, opponentName: '', won: false, reportedAt: '2026-12-08T00:00:00Z' },
        ] });
        if (path.includes('/arena/ranking')) return ok({ ranking: [
          { playerId: 'other-1', displayName: '', wins: 9, losses: 1 },
          { playerId: 'p-verify', displayName: 'あなた', wins: 3, losses: 1 },
        ] });
        if (path.includes('/arena/results')) return ok({ wins: 4, losses: 1, rewardCoins: 50 });
        return ok({});
      };
    }
  });

  await ev(() => { if (typeof window.onlineOpenArena === 'function') window.onlineOpenArena(); });
  await waitFor('アリーナホーム', () => document.body.textContent.includes('対戦相手を探す'));
  // 初回案内が出たら閉じる
  await ev(() => {
    const btns = [...document.querySelectorAll('button')];
    const okBtn = btns.find(b => b.textContent.trim() === 'わかった' && b.offsetParent !== null);
    if (okBtn) okBtn.click();
  });
  await sleep(400);
  await page.screenshot({ path: path.join(OUT, `arena-home-${label}.png`) });

  const clickFind = async () => {
    await ev(() => {
      const btn = [...document.querySelectorAll('#arena-modal button')].find(b => b.textContent === '対戦相手を探す');
      if (btn) btn.click();
    });
  };

  // ① 名前ありのVS
  await clickFind();
  await waitFor('VS画面(名前あり)', () => document.body.textContent.includes('ライバルの編成'));
  await sleep(600);
  await page.screenshot({ path: path.join(OUT, `arena-vs-named-${label}.png`) });
  const named = await ev(() => ({
    opp: [...document.querySelectorAll('.arena-vs-opponent .arena-fighter-stats')].map(el => el.textContent),
    mine: [...document.querySelectorAll('.arena-vs-mine .arena-fighter-stats')].map(el => el.textContent),
    heading: document.querySelector('.arena-vs-opponent .arena-vs-name')?.textContent || '',
  }));
  check(`[${label}] 相手名があるときは「ライバルの編成」`, named.heading === 'ライバルの編成', named.heading);
  check(`[${label}] 相手カードHPが現在/最大の形`,
    named.opp.length === 2 && named.opp.every(t => /HP \d+\/\d+/.test(t)) && named.opp.some(t => t.includes('HP 45/45')),
    named.opp.join(' | '));
  check(`[${label}] 自分カードHPも現在/最大の形でそろう`,
    named.mine.length > 0 && named.mine.every(t => /HP \d+\/\d+/.test(t)),
    named.mine.join(' | '));

  // ② 名前なしのVS
  await ev(() => {
    const btn = [...document.querySelectorAll('#arena-modal button')].find(b => b.textContent === 'やめる');
    if (btn) btn.click();
  });
  await waitFor('ホームへ戻る', () => document.body.textContent.includes('対戦相手を探す'));
  await ev(() => { window.__mockOpponentName = ''; });
  await clickFind();
  await waitFor('VS画面(名前なし)', () => document.body.textContent.includes('なまえのないプレイヤーの編成'));
  await sleep(600);
  await page.screenshot({ path: path.join(OUT, `arena-vs-noname-${label}.png`) });
  const noname = await ev(() => ({
    heading: document.querySelector('.arena-vs-opponent .arena-vs-name')?.textContent || '',
    hasAite: document.body.textContent.includes('あいての編成'),
  }));
  check(`[${label}] 名前が空の相手は「なまえのないプレイヤーの編成」`,
    noname.heading === 'なまえのないプレイヤーの編成' && !noname.hasAite, noname.heading);

  // 重なり点検: VSの両サイドと中央が画面内に収まる
  const layout = await ev(() => {
    const vs = document.querySelector('.arena-vs');
    if (!vs) return null;
    const r = vs.getBoundingClientRect();
    const btns = [...document.querySelectorAll('.arena-actions button')].map(b => b.getBoundingClientRect());
    return {
      vsIn: r.left >= -1 && r.right <= window.innerWidth + 1 && r.top >= -1,
      btnsIn: btns.every(b => b.left >= -1 && b.right <= window.innerWidth + 1 && b.bottom <= window.innerHeight + 1),
    };
  });
  check(`[${label}] VS画面が画面内に収まる`, !!layout && layout.vsIn && layout.btnsIn, JSON.stringify(layout));

  await ctx.close();
}

let browser = null;
try {
  {
    const t0 = Date.now();
    for (;;) {
      try { const res = await fetch(BASE); if (res.ok) break; } catch (e) {}
      if (Date.now() - t0 > 60000) throw new Error('配信サーバーが起動しない');
      await sleep(500);
    }
  }
  browser = await chromium.launch({
    executablePath: CHROME,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
  });
  await runViewport(browser, 'pc', { width: 1280, height: 720 });
  await runViewport(browser, 'mobile-landscape', { width: 844, height: 390 });
} catch (err) {
  logLine('[ERROR] ' + String(err && err.stack || err).slice(0, 500));
  failed++;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
logLine(`結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
