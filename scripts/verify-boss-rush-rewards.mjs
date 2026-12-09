// ボスラッシュ20連戦の報酬系ブラウザ確認:
// 勝利→次戦の遷移、5連勝の節目コイン(一度だけ)、20連勝の制覇報酬(船首像・マント・手紙)、
// 二重付与防止、全滅時の記録、旧セーブ互換を実画面と状態で確認する。
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const OUT = '/home/hatch/workspace/kuutabi-work/boss-rush/shots';
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8982;
const CHROME = process.env.CHROME_PATH || '/opt/meta-chromium/chrome';
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', '/home/hatch/workspace/kuutabi-work/boss-rush/dist'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/`;
const log = (...a) => console.log(...a);
const results = { steps: {}, errors: [] };

function mockBody(method, url) {
  if (url.includes('/api/v1/version')) return [200, { apiVersion: 1, minClientVersion: '1.0.0', latestClientVersion: '1.0.0', forceUpdateBelow: '1.0.0', updateMessage: '', cloudSaveEnabled: true }];
  if (url.includes('/api/v1/announcements')) return [200, { announcements: [] }];
  if (url.includes('/api/v1/presents')) return [200, { presents: [] }];
  if (url.includes('/api/v1/saves/me')) return method === 'PUT' ? [200, { revision: 5 }] : [404, { errorCode: 'not_found', message: 'no save' }];
  if (url.includes('/api/v1/players/me')) return [200, { playerId: 'p-1', displayName: 'テスト' }];
  if (url.includes('/api/v1/presence')) return [200, { ok: true }];
  if (url.includes('/api/v1/saves/bootstrap')) return [200, { deviceId: 'test-device', playerId: 'p-1' }];
  if (url.includes('/api/v1/devices/confirm')) return [200, { revision: 1 }];
  return [200, { ok: true }];
}

let browser = null;
try {
  for (;;) {
    const ok = await new Promise((resolve) => {
      const req = http.get(BASE, (res) => { res.resume(); resolve(res.statusCode === 200); });
      req.on('error', () => resolve(false));
      req.setTimeout(3000, () => { req.destroy(); resolve(false); });
    });
    if (ok) break;
    await sleep(500);
  }
  browser = await chromium.launch({ executablePath: CHROME, args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage', '--no-sandbox', '--mute-audio'] });
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, serviceWorkers: 'block' });
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('kuutabi_cloud_v1', JSON.stringify({ deviceId: 'test-device', playerId: 'p-1', lastRevision: 1, lastSyncAt: Date.now(), dirty: false, pending: null, transferred: false, codePromptedFirstSave: true, codePromptedProgress: true, setupDismissedAt: Date.now() }));
    } catch (e) {}
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => { results.errors.push(String(e).slice(0, 200)); log('[pageerror]', String(e).slice(0, 160)); });
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') { await route.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': '*', 'Access-Control-Allow-Headers': '*' } }); return; }
    const [status, body] = mockBody(req.method(), req.url());
    await route.fulfill({ status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(body) });
  });
  const ev = async (fn, arg) => { try { return await Promise.race([page.evaluate(fn, arg), sleep(25000).then(() => null)]); } catch (e) { log('[eval-error]', String(e).slice(0, 160)); return null; } };
  const waitFor = async (label, fn, arg, timeoutMs = 90000) => {
    const t0 = Date.now();
    for (;;) { if (await ev(fn, arg)) return true; if (Date.now() - t0 > timeoutMs) throw new Error(`timeout: ${label}`); await sleep(400); }
  };
  let cdp = null;
  const shot = async (name) => {
    const file = path.join(OUT, name + '.png');
    try {
      if (!cdp) cdp = await ctx.newCDPSession(page);
      const res = await Promise.race([cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true }), sleep(30000).then(() => null)]);
      if (res && res.data) { fs.writeFileSync(file, Buffer.from(res.data, 'base64')); log('[shot]', name); return; }
    } catch (e) { cdp = null; }
    await page.screenshot({ path: file, timeout: 45000 }).catch((e) => log('[shot-skip]', name, String(e).slice(0, 100)));
    log('[shot]', name);
  };
  const click = async (sel, label) => {
    const box = await ev((s) => { const el = document.querySelector(s); if (!el) return null; el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null; }, sel);
    if (box) { await page.mouse.click(box.x, box.y).catch(() => {}); log('[click]', label || sel); return true; }
    const done = await ev((s) => { const el = document.querySelector(s); if (!el) return false; el.click(); return true; }, sel);
    log('[click-fallback]', sel, done ? 'ok' : 'missing'); return !!done;
  };
  const dismissAll = async () => {
    await ev(async () => {
      const t0 = Date.now();
      while (Date.now() - t0 < 45000) {
        const dn = document.getElementById('daily-notice-modal');
        if (dn && dn.classList.contains('show')) { document.getElementById('btn-daily-notice-ok')?.click(); await new Promise((r) => setTimeout(r, 300)); continue; }
        const lb = document.getElementById('login-bonus-modal');
        if (lb && getComputedStyle(lb).display !== 'none' && lb.getBoundingClientRect().height > 0) { const c = document.getElementById('btn-login-bonus-claim'); const x = document.getElementById('btn-login-bonus-close'); if (c && !c.disabled && c.getBoundingClientRect().height > 0) c.click(); else if (x) x.click(); await new Promise((r) => setTimeout(r, 300)); continue; }
        const dlg = typeof dialogueOpen !== 'undefined' && dialogueOpen;
        if (dlg) { const b = document.querySelector('#dialogue-choice-options .dialogue-choice-btn'); if (b && b.getBoundingClientRect().height > 0) b.click(); else if (typeof advanceDialogue === 'function') { if (typeof finishDialogueLine === 'function') finishDialogueLine(); advanceDialogue(); } await new Promise((r) => setTimeout(r, 250)); continue; }
        break;
      }
      return true;
    });
    await sleep(800);
  };

  // 起動して新規開始
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await waitFor('タイトル表示', () => { const tap = document.getElementById('title-tap-start'); return tap && tap.getBoundingClientRect().width > 0; }, null, 240000).catch(() => {});
  await sleep(1500);
  await click('#title-tap-start', 'タップしてスタート');
  await sleep(1200);
  const hasContinue = await ev(() => { const b = document.getElementById('btn-title-continue'); return b && !b.hidden && !b.disabled && b.getBoundingClientRect().width > 0; });
  if (hasContinue) { await click('#btn-title-continue', 'つづきから'); }
  else { await click('#btn-title-new', 'はじめから'); }
  await sleep(2000);
  for (let i = 0; i < 40; i++) {
    const st = await ev(() => {
      const ts = document.getElementById('title-screen');
      const titleGone = !ts || ts.style.display === 'none' || getComputedStyle(ts).display === 'none';
      const menu = document.getElementById('btn-island-menu-toggle');
      return { titleGone, onIsland: titleGone && menu && menu.getBoundingClientRect().width > 0 };
    });
    if (st && st.onIsland) break;
    const appBtn = await ev(() => { const b = document.getElementById('btn-appearance-start'); return b && b.getBoundingClientRect().width > 0; });
    if (appBtn) { await click('#btn-appearance-start', 'この見た目ではじめる'); await sleep(1500); continue; }
    await dismissAll();
    await sleep(1200);
  }
  results.steps.boot = true;
  log('[step] boot ok');

  // ステージ17クリア済みの状態を作る
  const seeded = await ev(() => {
    try {
      for (let n = 1; n <= 17; n++) openedChestIds.add(`stage-cleared:${n}`);
      if (typeof stamina !== 'undefined') stamina = 100;
      saveGame(false);
      return { cleared17: isStageCleared(17), unlocked: window.isBossRushUnlocked() };
    } catch (e) { return { error: String(e) }; }
  });
  results.steps.seed = seeded;
  log('[step] seed', JSON.stringify(seeded));

  // 旧セーブ互換: bossRushGate 項目なしで復元しても落ちず初期値になる
  const oldSave = await ev(() => {
    try {
      window.restoreBossRushSaveState(undefined);
      const a = window.getBossRushRecord();
      window.restoreBossRushSaveState({ bestStreak: 99, claimedMilestones: [5, 999, 'x'], cleared: 'yes' });
      const b = window.getBossRushRecord();
      window.restoreBossRushSaveState({});
      const c = window.getBossRushRecord();
      return { a, b, c };
    } catch (e) { return { error: String(e) }; }
  });
  results.steps.oldSave = oldSave;
  log('[step] oldSave', JSON.stringify(oldSave));

  // 挑戦開始(航行を省略して直接開始。ゲート経由は verify-boss-rush.mjs で確認済み)
  await ev(() => { window.beginBossRushRun(); });
  await waitFor('1戦目開始', () => typeof battleState !== 'undefined' && !!battleState && battleState.enemies && battleState.enemies.some((e) => e.isBossRush), null, 120000);
  await sleep(2500);
  const fight1 = await ev(() => {
    const ind = document.getElementById('boss-rush-indicator');
    const en = battleState.enemies.find((e) => e.isBossRush);
    const runBtn = document.getElementById('btn-run');
    const capBtn = document.getElementById('btn-capture');
    return {
      indicator: ind ? ind.textContent : null,
      indicatorShown: ind ? ind.style.display !== 'none' : false,
      enemyHp: en ? en.hp : null, enemyMaxHp: en ? en.maxHp : null,
      fleeBlocked: typeof battleFleeBlocked === 'function' ? battleFleeBlocked() : null,
      runDisabled: runBtn ? runBtn.disabled : null,
      captureDisabled: capBtn ? capBtn.disabled : null,
      coins: window.coins,
    };
  });
  results.steps.fight1 = fight1;
  log('[step] fight1', JSON.stringify(fight1));
  await shot('br-08-rewards-fight1');

  // 勝利を積み重ねる: 実戦闘の勝利分岐と同じ onBossRushVictory を、戦闘が始まるたびに呼ぶ
  const coinsBefore = fight1 && typeof fight1.coins === 'number' ? fight1.coins : 0;
  let milestoneState = null;
  for (let w = 1; w <= 20; w++) {
    await waitFor(`戦闘開始(${w}戦目)`, () => typeof battleState !== 'undefined' && !!battleState && battleState.enemies && battleState.enemies.some((e) => e.isBossRush && e.hp > 0), null, 120000);
    await sleep(800);
    await ev(() => {
      const en = battleState.enemies.find((e) => e.isBossRush);
      // 勝利分岐が読む最小限の状態を整えてから、実分岐と同じ関数を呼ぶ
      en.hp = 0;
      window.onBossRushVictory(en);
    });
    if (w === 5) {
      await sleep(2500);
      milestoneState = await ev(() => ({
        coins: window.coins,
        record: window.getBossRushRecord(),
        indicator: (document.getElementById('boss-rush-indicator') || {}).textContent || null,
      }));
      log('[step] milestone5', JSON.stringify(milestoneState));
      await shot('br-09-milestone5');
    }
    await sleep(1600);
  }
  results.steps.milestone5 = milestoneState;
  results.steps.coinsBefore = coinsBefore;

  // 制覇後: 島へ戻り、記録と報酬を確認
  await sleep(3000);
  await dismissAll();
  await sleep(1500);
  const cleared = await ev(() => {
    const inv = Array.isArray(window.playerEquipInventory) ? window.playerEquipInventory : [];
    const mantles = inv.filter((it) => it && (it.key === 'gateMantle' || it.defKey === 'gateMantle' || (it.name && it.name.includes('ゲートマント'))));
    return {
      record: window.getBossRushRecord(),
      coins: window.coins,
      shipPartOwned: typeof shipPartsOwned !== 'undefined' ? shipPartsOwned.has('figurehead_gate') : null,
      mantleCount: mantles.length,
      runActive: window.isBossRushBattleActive(),
      dexLine: window.bossRushDexRecordLine(),
    };
  });
  results.steps.cleared = cleared;
  log('[step] cleared', JSON.stringify(cleared));
  await shot('br-10-cleared-island');

  // 二重付与防止: 制覇報酬と節目をもう一度呼んでも増えない
  const doubleGrant = await ev(() => {
    const before = {
      coins: window.coins,
      mantles: (window.playerEquipInventory || []).filter((it) => it && it.name && it.name.includes('ゲートマント')).length,
    };
    const again = window.bossRushGrantClearRewards();
    const milestoneAgain = window.bossRushGrantMilestone(5);
    const after = {
      coins: window.coins,
      mantles: (window.playerEquipInventory || []).filter((it) => it && it.name && it.name.includes('ゲートマント')).length,
    };
    return { before, again, milestoneAgain, after };
  });
  results.steps.doubleGrant = doubleGrant;
  log('[step] doubleGrant', JSON.stringify(doubleGrant));

  // 全滅時の締め: 2回目の挑戦を始めて全滅処理を呼ぶと、記録が残って挑戦が終わる
  await ev(() => { window.beginBossRushRun(); });
  await waitFor('2回目1戦目開始', () => typeof battleState !== 'undefined' && !!battleState && battleState.enemies && battleState.enemies.some((e) => e.isBossRush), null, 120000);
  await sleep(1200);
  await ev(() => {
    const en = battleState.enemies.find((e) => e.isBossRush);
    en.hp = 0;
    window.onBossRushVictory(en);
  });
  await waitFor('2回目2戦目開始', () => typeof battleState !== 'undefined' && !!battleState && battleState.enemies && battleState.enemies.some((e) => e.isBossRush && e.bossRushFight === 2), null, 120000);
  await sleep(800);
  await ev(() => { window.onBossRushWipe(); });
  await sleep(800);
  const wipeState = await ev(() => ({
    runActive: window.isBossRushBattleActive(),
    record: window.getBossRushRecord(),
    indicatorShown: (() => { const el = document.getElementById('boss-rush-indicator'); return el ? el.style.display !== 'none' : null; })(),
  }));
  results.steps.wipe = wipeState;
  log('[step] wipe', JSON.stringify(wipeState));
  await ev(() => { if (typeof endBattle === 'function') endBattle(); if (typeof openIslandOverlay === 'function') openIslandOverlay(); });
  await sleep(1500);
  await shot('br-11-after-wipe');

  results.ok = true;
} catch (e) {
  results.ok = false;
  results.fatal = String(e && e.stack ? e.stack : e).slice(0, 1000);
  log('[fatal]', results.fatal);
} finally {
  fs.writeFileSync(path.join(OUT, 'report-rewards.json'), JSON.stringify(results, null, 2));
  if (browser) await browser.close().catch(() => {});
  server.kill();
  log('[done]', JSON.stringify(results.steps, null, 2));
  process.exit(results.ok ? 0 : 1);
}
