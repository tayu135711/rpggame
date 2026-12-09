// みんなと対戦 VS画面の表示修正の目視確認 (2026/12/09)
//  ① 相手カードのHPが「HP 現在/最大」の形で自分側とそろう
//  ② 表示名が空の相手は「なまえのないプレイヤーの編成」と出る(名前ありはその名前)
//  ③ PC広画面・スマホ横持ちで重なりがない
// 使い方: npm run build のあと node scripts/verify-arena-vs-display.mjs
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'arena-vs-display');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8972;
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
  member('いちごスライム', 88, 120, 26, 16, 30, 44),
  member('大福おばけ', 97, 97, 22, 15, 25, 38),
];
save.trainer = { ...save.trainer, hp: 120, maxHp: 120, atk: 20, level: 15, mp: 30, maxMp: 30 };
save.loginBonusDismissedDate = new Date().toISOString().slice(0, 10);
save.storyFlags = { ...(save.storyFlags || {}), arenaFirstGuideChoice: true, coopFirstGuideChoice: true };
const SAVE_JSON = JSON.stringify(save);

// ページ内で一括実行するフロー。段階は window.__vsStage に出し、
// スクリーンショットのタイミングで window.__vsResume を待つ。
const FLOW_SRC = `(() => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (pred, timeout) => {
    const t0 = Date.now();
    for (;;) {
      let ok = false;
      try { ok = !!pred(); } catch (e) {}
      if (ok) return true;
      if (Date.now() - t0 > timeout) return false;
      await sleep(250);
    }
  };
  const visible = (el) => {
    if (!el) return false;
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0;
  };
  const drain = async (maxMs) => {
    const t0 = Date.now();
    while (Date.now() - t0 < maxMs) {
      const notice = document.getElementById('daily-notice-modal');
      if (notice && notice.classList.contains('show')) { document.getElementById('btn-daily-notice-ok')?.click(); await sleep(300); continue; }
      const lb = document.getElementById('btn-login-bonus-close');
      if (lb && lb.getClientRects().length > 0) { lb.click(); await sleep(300); continue; }
      const dlg = (typeof dialogueOpen !== 'undefined' ? dialogueOpen : false);
      if (!dlg) return true;
      const choice = document.querySelector('.dialogue-choice-btn');
      if (choice) { choice.click(); await sleep(300); continue; }
      const opt = document.querySelector('.quiz-option-btn');
      if (opt) { opt.click(); await sleep(300); continue; }
      if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
      await sleep(250);
    }
    return false;
  };
  const findBtn = () => [...document.querySelectorAll('#arena-modal button')].find(b => b.textContent === '対戦相手を探す');
  window.__vsStage = 'boot';
  window.__vsResult = null;
  window.__vsFlow = (async () => {
    const out = {};
    const okTitle = await waitFor(() => visible(document.getElementById('btn-title-continue')), 300000);
    out.title = okTitle;
    if (!okTitle) { window.__vsStage = 'fail-title'; return out; }
    // main.ts のボタン配線が済む前に押すと無反応になるため、全スクリプト完了を待ってから押す
    out.fullyLoaded = await waitFor(() => typeof window.isGameFullyLoaded === 'function' && window.isGameFullyLoaded(), 1200000);
    window.__vsStage = 'to-island';
    // 島オーバーレイはタイトルの背後にも存在するため、タイトルが閉じたことも合わせて待つ
    // (セーブ適用=loadGame完了の合図。タイトル表示中はステージ解放が未適用でアリーナがロック表示になる)
    const islandReady = () => {
      const title = document.getElementById('title-screen');
      const titleClosed = !title || !visible(title) || title.classList.contains('hidden') || title.style.display === 'none';
      return titleClosed && visible(document.getElementById('island-overlay'));
    };
    let okIsland = false;
    for (let attempt = 0; attempt < 5 && !okIsland; attempt++) {
      document.getElementById('btn-title-continue')?.click();
      okIsland = await waitFor(islandReady, 180000);
      out.continueAttempts = attempt + 1;
    }
    out.island = okIsland;
    if (!okIsland) {
      out.diag = {
        fullyLoaded: typeof window.isGameFullyLoaded === 'function' ? window.isGameFullyLoaded() : 'n/a',
        progress: typeof window.getGameScriptLoadProgress === 'function' ? window.getGameScriptLoadProgress() : 'n/a',
        loadError: typeof window.getGameScriptLoadError === 'function' ? String(window.getGameScriptLoadError() || '') : 'n/a',
        titleDisplay: document.getElementById('title-screen')?.style.display || '',
        bootStatus: (document.getElementById('boot-loading-status')?.textContent || '').slice(0, 200),
      };
      window.__vsStage = 'fail-island'; return out;
    }
    window.__vsStage = 'island';
    await drain(30000);
    // 遅延読み込みのスクリプト(online-hub / cloud-save)が揃うまで待つ
    const okScripts = await waitFor(() => typeof window.onlineOpenArena === 'function' && !!window.CloudSave, 300000);
    window.__vsStage = 'scripts';
    out.scriptsReady = okScripts;
    if (!okScripts) { window.__vsStage = 'fail-scripts'; return out; }
    await drain(20000);
    // クラウドAPIモック
    window.__mockOpponentName = 'ライバル';
    const cs = window.CloudSave;
    out.hasCloudSave = !!cs;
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
    out.cloudReady = cs ? cs.isReady() : false;
    // セーブのステージ解放が適用されるまで待つ(適用前だとロック表示になる)
    out.versusUnlocked = await waitFor(() => typeof window.isVersusUnlocked === 'function' && window.isVersusUnlocked(), 240000);
    try {
      const ls = JSON.parse(localStorage.getItem('capture_rpg_save_v1') || '{}');
      out.lsStage5 = (ls.stages || []).find(s => s.no === 5) || null;
    } catch (e) { out.lsStage5 = 'parse-error'; }
    // 会話中はアリーナが開かないため、開く直前に会話を閉じ切る
    await drain(180000);
    let okHome = false;
    for (let attempt = 0; attempt < 3 && !okHome; attempt++) {
      if (typeof window.onlineOpenArena === 'function') window.onlineOpenArena();
      okHome = await waitFor(() => !!findBtn(), 120000);
      if (!okHome) await drain(60000);
    }
    out.home = okHome;
    if (!okHome) {
      out.arenaBody = (document.getElementById('arena-body')?.textContent || '').slice(0, 300);
      out.dialogueOpen = (typeof dialogueOpen !== 'undefined' ? dialogueOpen : 'n/a');
      out.dialogueText = (document.getElementById('dialogue-text')?.textContent || document.querySelector('#dialogue-box')?.textContent || '').slice(0, 200);
      window.__vsStage = 'fail-home';
      return out;
    }
    window.__vsStage = 'home';
    await waitFor(() => window.__vsResume === 'home', 120000);
    // ① 名前ありVS
    findBtn().click();
    const okVs1 = await waitFor(() => !!document.querySelector('.arena-vs-opponent .arena-vs-name'), 120000);
    out.vsNamed = okVs1;
    if (!okVs1) { window.__vsStage = 'fail-vs1'; return out; }
    await sleep(800);
    await drain(30000);
    out.named = {
      heading: document.querySelector('.arena-vs-opponent .arena-vs-name')?.textContent || '',
      opp: [...document.querySelectorAll('.arena-vs-opponent .arena-fighter-stats')].map(el => el.textContent),
      mine: [...document.querySelectorAll('.arena-vs-mine .arena-fighter-stats')].map(el => el.textContent),
    };
    window.__vsStage = 'vs-named';
    await waitFor(() => window.__vsResume === 'vs-named', 120000);
    // ② 名前なしVS
    const back = [...document.querySelectorAll('#arena-modal button')].find(b => b.textContent === 'やめる');
    if (back) back.click();
    await waitFor(() => !!findBtn(), 60000);
    window.__mockOpponentName = '';
    findBtn().click();
    const okVs2 = await waitFor(() => (document.querySelector('.arena-vs-opponent .arena-vs-name')?.textContent || '').includes('なまえのない'), 120000);
    out.vsNoname = okVs2;
    if (!okVs2) { window.__vsStage = 'fail-vs2'; return out; }
    await sleep(800);
    await drain(30000);
    const vs = document.querySelector('.arena-vs');
    const vr = vs ? vs.getBoundingClientRect() : null;
    // モーダル内スクロールでボタンに届くことを確認する(低背画面では初期表示で下端が切れる)
    const box = document.querySelector('.arena-box');
    if (box) box.scrollTop = box.scrollHeight;
    await sleep(300);
    const btns = [...document.querySelectorAll('.arena-actions button')].map(b => b.getBoundingClientRect());
    if (box) box.scrollTop = 0;
    await sleep(300);
    out.noname = {
      heading: document.querySelector('.arena-vs-opponent .arena-vs-name')?.textContent || '',
      hasAite: document.body.textContent.includes('あいての編成'),
      vsIn: vr ? (vr.left >= -1 && vr.right <= window.innerWidth + 1 && vr.top >= -1) : false,
      btnsIn: btns.every(b => b.left >= -1 && b.right <= window.innerWidth + 1 && b.bottom <= window.innerHeight + 1),
    };
    window.__vsStage = 'vs-noname';
    await waitFor(() => window.__vsResume === 'vs-noname', 120000);
    window.__vsStage = 'done';
    return out;
  })().then((out) => { window.__vsResult = out; }).catch((e) => {
    window.__vsResult = { error: String(e && e.stack || e).slice(0, 400) };
    window.__vsStage = 'error';
  });
})()`;

async function runViewport(browser, label, viewport) {
  const ctx = await browser.newContext({ viewport, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => logLine('[pageerror] ' + String(e).slice(0, 200)));
  await page.route('**kuutabi-backend.onrender.com**', (route) => route.abort());
  await page.route('**/*.mp3', (route) => route.abort());
  await page.addInitScript((saveJson) => {
    try { localStorage.setItem('capture_rpg_save_v1', saveJson); } catch (e) {}
    // Three.js の描画でメインスレッドが埋まるとタイマーと評価が進まないため、
    // rAF を約5fpsに間引いて検証用スクリプトが動けるようにする(UIはDOM駆動)。
    const origRaf = window.requestAnimationFrame.bind(window);
    let last = 0;
    window.requestAnimationFrame = (cb) => {
      const now = performance.now();
      const wait = Math.max(0, 100 - (now - last));
      return setTimeout(() => { last = performance.now(); origRaf(cb); }, wait);
    };
  }, SAVE_JSON);
  const evT = (fn, arg, ms = 40000) => Promise.race([
    page.evaluate(fn, arg).catch(() => null),
    sleep(ms).then(() => null),
  ]);
  const cdp = await ctx.newCDPSession(page);
  const shot = async (name) => {
    try {
      // WebGLキャンバスがDOMモーダルを覆って写ることがあるため、撮影時だけ隠す
      await evT(() => { document.querySelectorAll('canvas').forEach(c => { c.dataset.vsPrevVis = c.style.visibility; c.style.visibility = 'hidden'; }); }, undefined, 30000);
      await sleep(500);
      // page.screenshot はフォント読み込み待ちで止まることがあるため CDP で直接撮る
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(OUT, name), Buffer.from(data, 'base64'));
      await evT(() => { document.querySelectorAll('canvas').forEach(c => { c.style.visibility = c.dataset.vsPrevVis || ''; }); }, undefined, 30000);
      logLine(`[${label}] shot ${name}`);
    } catch (e) {
      logLine(`[${label}] shot failed ${name}: ${String(e).slice(0, 120)}`);
    }
  };

  logLine(`[${label}] goto`);
  await page.goto(BASE, { waitUntil: 'commit', timeout: 120000 });
  logLine(`[${label}] goto committed`);
  await evT(FLOW_SRC, undefined, 60000);

  const shotAt = { home: `arena-home-${label}.png`, 'vs-named': `arena-vs-named-${label}.png`, 'vs-noname': `arena-vs-noname-${label}.png` };
  const seen = new Set();
  const t0 = Date.now();
  let result = null;
  let lastProgress = '';
  for (;;) {
    const stage = await evT(() => window.__vsStage || null, undefined, 30000);
    const prog = await evT(() => (typeof window.getGameScriptLoadProgress === 'function' ? window.getGameScriptLoadProgress() : null), undefined, 15000);
    if (prog) {
      const key = `${prog.settled}/${prog.total} core=${prog.coreDone}`;
      if (key !== lastProgress) { lastProgress = key; logLine(`[${label}] scripts ${key} (${Math.round((Date.now() - t0) / 1000)}s)`); }
    }
    if (stage && !seen.has(stage)) {
      seen.add(stage);
      logLine(`[${label}] stage=${stage} (${Math.round((Date.now() - t0) / 1000)}s)`);
      if (shotAt[stage]) {
        await shot(shotAt[stage]);
        await evT((s) => { window.__vsResume = s; }, stage, 30000);
      }
    }
    if (stage === 'done' || (stage && stage.startsWith('fail')) || stage === 'error') {
      result = await evT(() => window.__vsResult, undefined, 30000);
      break;
    }
    if (Date.now() - t0 > 3000000) { logLine(`[${label}] flow timeout`); break; }
    await sleep(2000);
  }
  await shot(`arena-final-${label}.png`);
  logLine(`[${label}] result=${JSON.stringify(result).slice(0, 600)}`);

  const named = result && result.named;
  const noname = result && result.noname;
  check(`[${label}] 相手名があるときは「ライバルの編成」`, !!named && named.heading === 'ライバルの編成', named && named.heading);
  check(`[${label}] 相手カードHPが現在/最大の形`,
    !!named && named.opp.length === 2 && named.opp.every(t => /HP \d+\/\d+/.test(t)) && named.opp.some(t => t.includes('HP 45/45')),
    named && named.opp.join(' | '));
  check(`[${label}] 自分カードHPも現在/最大の形でそろう`,
    !!named && named.mine.length > 0 && named.mine.every(t => /HP \d+\/\d+/.test(t)),
    named && named.mine.join(' | '));
  check(`[${label}] 名前が空の相手は「なまえのないプレイヤーの編成」`,
    !!noname && noname.heading === 'なまえのないプレイヤーの編成' && !noname.hasAite, noname && noname.heading);
  check(`[${label}] VS画面が画面内に収まる`, !!noname && noname.vsIn && noname.btnsIn, JSON.stringify(noname));
  await ctx.close();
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
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'],
  });
  const only = process.env.ONLY_LABEL || '';
  if (!only || only === 'pc') await runViewport(browser, 'pc', { width: 1280, height: 720 });
  if (!only || only === 'mobile-landscape') await runViewport(browser, 'mobile-landscape', { width: 844, height: 390 });
} catch (err) {
  logLine('[ERROR] ' + String(err && err.stack || err).slice(0, 500));
  failed++;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
logLine(`結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
