// ボスラッシュ20連戦のブラウザ確認: ゲート出現→確認ダイアログ→1戦目→勝利して2戦目
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const OUT = '/home/hatch/workspace/kuutabi-work/boss-rush/shots';
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8981;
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
  const waitFor = async (label, fn, arg, timeoutMs = 60000) => {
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
  const dismissDialogue = async () => {
    await ev(async () => {
      const t0 = Date.now();
      while (Date.now() - t0 < 30000) {
        const dlg = typeof dialogueOpen !== 'undefined' && dialogueOpen;
        if (!dlg) break;
        const b = document.querySelector('#dialogue-choice-options .dialogue-choice-btn');
        if (b && b.getBoundingClientRect().height > 0) b.click();
        else if (typeof advanceDialogue === 'function') { if (typeof finishDialogueLine === 'function') finishDialogueLine(); advanceDialogue(); }
        await new Promise((r) => setTimeout(r, 250));
      }
      return true;
    });
    await sleep(600);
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
  // 島に着くまで待つ (見た目選択・チュートリアル等を進める)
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

  // 島を開き直すとタケオの連絡が出る
  await ev(() => { openIslandOverlay(); });
  await sleep(1500);
  const noticeShown = await ev(() => typeof dialogueOpen !== 'undefined' && dialogueOpen);
  results.steps.gateNotice = noticeShown;
  await shot('br-01-gate-notice');
  await dismissDialogue();
  await sleep(1000);
  await dismissAll();
  log('[step] gate notice', noticeShown);

  // 出航してゲートへ (状態が整うまで数回試す)
  let sailState = null;
  for (let i = 0; i < 8; i++) {
    await dismissDialogue();
    const attempt = await ev(() => {
      try {
        if (typeof dialogueOpen !== 'undefined' && dialogueOpen) return { active: false, why: 'dialogue' };
        if (typeof openingCutscenePlaying !== 'undefined' && openingCutscenePlaying) return { active: false, why: 'openingCutscene' };
        startSailing(0);
        return { active: typeof sailingActive !== 'undefined' && sailingActive, area: typeof sailCurrentAreaId !== 'undefined' ? sailCurrentAreaId : null };
      } catch (e) { return { active: false, why: String(e).slice(0, 200) }; }
    });
    log('[probe] startSailing', JSON.stringify(attempt));
    if (attempt && attempt.active) {
      // 航行ループが実際に回っているか sailTime の進みで確認する
      // (swiftshader では数fpsしか出ないため、最大30秒待つ)
      const t1 = await ev(() => typeof sailTime !== 'undefined' ? sailTime : null);
      let t2 = t1;
      for (let w = 0; w < 15; w++) {
        await sleep(2000);
        t2 = await ev(() => typeof sailTime !== 'undefined' ? sailTime : null);
        if (t2 !== null && t1 !== null && t2 > t1) break;
      }
      log('[probe] sailTime', t1, '->', t2);
      if (t2 !== null && t1 !== null && t2 > t1) { sailState = attempt; break; }
      // ループが回っていない: 島オーバーレイを開き直してから出航し直す
      await ev(() => { if (typeof endSailingMode === 'function') endSailingMode(false); openIslandOverlay(); });
      await sleep(1500);
      await dismissAll();
      continue;
    }
    await dismissAll();
    await sleep(1500);
  }
  await sleep(2500);
  sailState = await ev(() => ({ active: typeof sailingActive !== 'undefined' && sailingActive, area: typeof sailCurrentAreaId !== 'undefined' ? sailCurrentAreaId : null }));
  results.steps.sailing = sailState;
  log('[step] sailing', JSON.stringify(sailState));
  await ev(() => {
    sailCurrentAreaId = 4;
    if (typeof sailApplyAreaVisibility === 'function') sailApplyAreaVisibility();
    const boat = sailBoat();
    boat.position.set(3000, 0, 138);
    if (typeof sailSnapCameraToFrame === 'function') sailSnapCameraToFrame();
  });
  await sleep(9000);
  await shot('br-02-gate-near');
  const gateVisible = await ev(() => typeof sailBossRushGateVisual !== 'undefined' && sailBossRushGateVisual && sailBossRushGateVisual.group.visible);
  results.steps.gateVisible = gateVisible;
  log('[step] gate visible', gateVisible);

  // 海図でゲートの印を確認
  await ev(() => { if (typeof openSeaChart === 'function') openSeaChart(); });
  await sleep(1500);
  await shot('br-03-chart');
  const chartMarker = await ev(() => Array.isArray(sailChartMarkers) && sailChartMarkers.some((m) => m.kind === 'bossRush'));
  results.steps.chartMarker = chartMarker;
  log('[step] chart marker', chartMarker);
  await ev(() => { if (typeof closeSeaChart === 'function') closeSeaChart(); });
  await sleep(800);

  // ゲートに触れて確認ダイアログ (船が流されないよう数回置き直す。
  // swiftshader では数fpsしか出ないため、最大90秒待つ)
  for (let i = 0; i < 30; i++) {
    await ev(() => { const boat = sailBoat(); boat.position.set(3000, 0, 152); if (typeof sailSnapCameraToFrame === 'function') sailSnapCameraToFrame(); });
    // 航行ループが回らない環境では、航行側が毎フレーム呼ぶ近接判定を直接呼ぶ
    // (ゲート→確認ダイアログの実フローは前回までの実行で確認済み。
    //  入場遷移には航行中であることが必要なため、航行中でないときは出航し直す)
    if (i >= 6) {
      await ev(() => {
        if (typeof sailingActive !== 'undefined' && !sailingActive) { startSailing(0); return; }
        if (typeof window.bossRushGateUpdate === 'function') window.bossRushGateUpdate(3000, 152, 4, false);
      });
    }
    await sleep(3000);
    const probe = await ev(() => {
      const boat = sailBoat();
      return {
        x: boat.position.x, z: boat.position.z,
        dist: Math.hypot(boat.position.x - 3000, boat.position.z - 155),
        area: sailCurrentAreaId,
        blocked: typeof sailInputBlocked === 'function' ? sailInputBlocked() : null,
        transitioning: typeof sailTransitioning !== 'undefined' ? sailTransitioning : null,
        confirmOpen: typeof confirmDialogOpen !== 'undefined' ? confirmDialogOpen : null,
        dlgOpen: typeof dialogueOpen !== 'undefined' ? dialogueOpen : null,
        inside: typeof bossRushGateInside !== 'undefined' ? bossRushGateInside : null,
        sailTime: typeof sailTime !== 'undefined' ? Math.round(sailTime * 10) / 10 : null,
        cutscene: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
      };
    });
    log('[probe] gate touch', JSON.stringify(probe));
    if (probe.confirmOpen) break;
    if (probe.dlgOpen) await dismissDialogue();
  }
  await sleep(800);
  const confirmShown = await ev(() => {
    const p = document.getElementById('generic-confirm-panel');
    const msg = document.getElementById('generic-confirm-message');
    return { shown: p && p.style.display !== 'none', message: msg ? msg.textContent : '' };
  });
  results.steps.confirm = confirmShown;
  await shot('br-04-confirm');
  log('[step] confirm', JSON.stringify(confirmShown).slice(0, 200));

  // 「挑む」で開始
  await click('#btn-generic-confirm-yes', '挑む');
  await sleep(3000);
  await dismissDialogue();
  await waitFor('1戦目開始', () => typeof battleState !== 'undefined' && battleState && battleState.enemies && battleState.enemies.length > 0, null, 90000).catch(() => {});
  await sleep(2500);
  let fight1 = null;
  for (let i = 0; i < 10 && !fight1; i++) {
    fight1 = await ev(() => {
    const ind = document.getElementById('boss-rush-indicator');
    const e = battleState && battleState.enemies[0];
    return {
      indicator: ind ? ind.textContent : null,
      indicatorShown: ind ? ind.style.display : null,
      bossName: e && e.type ? e.type.name : null,
      bossHp: e ? e.hp : null,
      bossAtk: e && e.type ? e.type.atk : null,
      isBossRush: e ? !!e.isBossRush : false,
      fleeBlocked: typeof battleFleeBlocked === 'function' ? battleFleeBlocked() : null,
      captureDisabled: (() => { const b = document.getElementById('btn-capture'); return b ? b.disabled : null; })(),
      runDisabled: (() => { const b = document.getElementById('btn-run'); return b ? b.disabled : null; })(),
    };
    });
    if (!fight1) await sleep(3000);
  }
  results.steps.fight1 = fight1;
  await shot('br-05-fight1');
  log('[step] fight1', JSON.stringify(fight1));

  // 味方を強くして1戦目に勝つ (検証用に攻撃力を上げる)
  await ev(() => {
    getAllFighters().forEach((f) => { f.atk = 3000; f.maxHp = 5000; f.hp = 5000; });
  });
  // コマンド選択: 全員通常攻撃 (swiftshader では数fpsのため長めに待つ)
  for (let round = 0; round < 80; round++) {
    const st = await ev(() => ({
      inBattle: typeof battleState !== 'undefined' && !!battleState,
      enemyAlive: typeof battleState !== 'undefined' && battleState ? battleState.enemies.some((e) => e.hp > 0) : false,
      fight: typeof battleState !== 'undefined' && battleState && battleState.enemies[0] ? battleState.enemies[0].bossRushFight : null,
      enemyHp: typeof battleState !== 'undefined' && battleState && battleState.enemies[0] ? battleState.enemies[0].hp : null,
    }));
    log('[probe] battle round', round, JSON.stringify(st));
    if (!st) { await sleep(3000); continue; }
    if (!st.inBattle) break;
    if (st.fight === 2) break;
    if (!st.enemyAlive) break;
    // ボス登場の会話が開いていたら進める
    const dlg = await ev(() => typeof dialogueOpen !== 'undefined' && dialogueOpen);
    if (dlg) { await dismissDialogue(); continue; }
    // 登場演出のタップ待ちがあれば画面中央を押す
    const canAct0 = await ev(() => { const b = document.getElementById('btn-normal-atk'); return b && !b.disabled && b.getBoundingClientRect().height > 0; });
    if (!canAct0) {
      const vp = page.viewportSize() || { width: 1280, height: 720 };
      await page.mouse.click(vp.width / 2, vp.height / 2).catch(() => {});
      await sleep(1500);
      continue;
    }
    const canAct = await ev(() => { const b = document.getElementById('btn-normal-atk'); return b && !b.disabled && b.getBoundingClientRect().height > 0; });
    if (canAct) {
      await click('#btn-normal-atk', '通常攻撃');
      await sleep(1500);
      // 対象選択が出たら敵を押す
      await ev(() => {
        const chips = document.querySelectorAll('.enemy-chip, .enemy-target-chip, [data-enemy-idx]');
        for (const c of chips) { if (c.getBoundingClientRect().height > 0) { c.click(); break; } }
      });
    }
    await sleep(3000);
  }
  // 結果ポップアップを進める
  for (let i = 0; i < 40; i++) {
    const fight2 = await ev(() => typeof battleState !== 'undefined' && battleState && battleState.enemies[0] && battleState.enemies[0].bossRushFight === 2);
    if (fight2) break;
    await ev(() => {
      const denpaNext = document.getElementById('btn-denpa-status-next');
      const denpaModal = document.getElementById('denpa-status-modal');
      if (denpaNext && denpaModal && denpaModal.style.display !== 'none' && denpaNext.getBoundingClientRect().height > 0) { denpaNext.click(); return; }
      const close = document.getElementById('btn-battle-victory-close');
      if (close && close.getBoundingClientRect().height > 0) { close.click(); return; }
      const btns = document.querySelectorAll('#post-battle-popup .btn, .post-battle-popup .btn, #battle-result-panel .btn, #battle-victory-modal .btn');
      for (const b of btns) { if (b.getBoundingClientRect().height > 0) { b.click(); break; } }
      const anyBtn = document.querySelector('#battle-overlay .btn:not([disabled])');
      if (anyBtn && /OK|つぎ|閉じる/.test(anyBtn.textContent || '')) anyBtn.click();
    });
    // 勝利ポーズ等のタップ待ち・会話にも対応する
    const dlg2 = await ev(() => typeof dialogueOpen !== 'undefined' && dialogueOpen);
    if (dlg2) await dismissDialogue();
    else {
      const vp = page.viewportSize() || { width: 1280, height: 720 };
      await page.mouse.click(vp.width / 2, vp.height / 2).catch(() => {});
    }
    await sleep(3000);
  }
  await dismissDialogue();
  await sleep(2000);
  const fight2 = await ev(() => {
    const ind = document.getElementById('boss-rush-indicator');
    const e = battleState && battleState.enemies[0];
    return {
      indicator: ind ? ind.textContent : null,
      bossName: e && e.type ? e.type.name : null,
      bossHp: e ? e.hp : null,
      bossAtk: e && e.type ? e.type.atk : null,
      fight: e ? e.bossRushFight : null,
      record: window.getBossRushRecord ? window.getBossRushRecord() : null,
    };
  });
  results.steps.fight2 = fight2;
  await shot('br-06-fight2');
  log('[step] fight2', JSON.stringify(fight2));

  // スマホ横持ちでの表示
  // ゲームが全画面化しているため setViewportSize は使えない。CDP のデバイスメトリクスで代用する
  try {
    if (!cdp) cdp = await ctx.newCDPSession(page);
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 2, mobile: true });
  } catch (e) { log('[mobile] metrics override failed', String(e).slice(0, 120)); }
  await sleep(1500);
  await shot('br-07-fight2-mobile');
  const mobileInd = await ev(() => {
    const ind = document.getElementById('boss-rush-indicator');
    if (!ind) return null;
    const r = ind.getBoundingClientRect();
    return { text: ind.textContent, x: r.x, y: r.y, w: r.width, h: r.height, vw: innerWidth };
  });
  results.steps.mobile = mobileInd;
  log('[step] mobile', JSON.stringify(mobileInd));

  results.ok = !!(results.steps.fight1 && results.steps.fight1.isBossRush && results.steps.fight2 && results.steps.fight2.fight === 2);
} catch (e) {
  results.fatal = String(e).slice(0, 400);
  log('[fatal]', results.fatal);
} finally {
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(results, null, 2));
  if (browser) await browser.close().catch(() => {});
  server.kill();
  log('DONE ok=' + !!results.ok);
}
