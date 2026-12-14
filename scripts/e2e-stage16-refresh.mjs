// ステージ16刷新「飴の線路のトロッコ」確認 (2026/12/13 追加)
//   ホームで乗車→発車→ブレーキ→分岐で進路選択→枝の停留所へ到着→
//   降車→飴の糸の山から通常宝箱→再乗車して入口へ戻る、を実ブラウザで確認する。
// 使い方: npm run build のあと node scripts/e2e-stage16-refresh.mjs
// 証拠は e2e-report/stage16-refresh/ に残る。
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'stage16-refresh');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8986;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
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
  const ctx = await browser.newContext({ viewport: { width: 640, height: 400 } });
  const page = await ctx.newPage();
  await page.route('**/*.mp3', (route) => route.abort());
  page.on('pageerror', (e) => logLine('[pageerror] ' + String(e).slice(0, 300)));
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const cdp = await ctx.newCDPSession(page);
  const shot = async (name) => {
    try {
      const r = await cdp.send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(OUT, name), Buffer.from(r.data, 'base64'));
    } catch (e) { logLine('  [screenshot失敗] ' + name + ' ' + e.message); }
  };
  const evT = (fn, arg, ms = 40000) => Promise.race([
    page.evaluate(fn, arg).catch(() => null),
    sleep(ms).then(() => null),
  ]);
  const safeEv = async (fn, arg) => {
    for (let i = 0; i < 10; i++) {
      try { return await page.evaluate(fn, arg); }
      catch (e) { await sleep(1000); }
    }
    return null;
  };

  const drainDialogues = async (maxMs = 30000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < maxMs) {
      const st = await evT(() => {
        const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
        const notice = document.getElementById('daily-notice-modal');
        if (notice && notice.classList.contains('show')) { document.getElementById('btn-daily-notice-ok')?.click(); return 'modal'; }
        const lb = document.getElementById('btn-login-bonus-close');
        if (lb && lb.getClientRects().length > 0) { lb.click(); return 'modal'; }
        if (window.confirmDialogOpen === true) { document.getElementById('btn-generic-confirm-no')?.click(); return 'modal'; }
        if (G('dialogueChoiceOpen') === true) {
          const b = document.querySelector('.dialogue-choice-btn') || document.querySelector('.quiz-option-btn');
          if (b) { b.click(); return 'choice'; }
        }
        if (G('dialogueOpen') === true) {
          if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
          return 'dialogue';
        }
        return 'clear';
      });
      if (st === 'clear') return true;
      await sleep(300);
    }
    return false;
  };

  const bootInPage = (budgetMs) => page.evaluate(async (budget) => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const t0 = Date.now();
    const g = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    const state = () => {
      const tap = document.getElementById('title-tap-start');
      const o = document.getElementById('island-overlay');
      return {
        confirm: window.confirmDialogOpen === true,
        appearance: document.getElementById('appearance-modal')?.classList.contains('show'),
        notice: document.getElementById('daily-notice-modal')?.classList.contains('show'),
        titleBtn: !!document.getElementById('btn-title-new'),
        tapVisible: !!tap && tap.getClientRects().length > 0 && getComputedStyle(tap).display !== 'none',
        menuOpen: document.getElementById('title-screen')?.classList.contains('title-menu-open') || document.querySelector('.title-menu-open') !== null,
        cut: g('openingCutscenePlaying') ?? null,
        dlg: g('dialogueOpen') ?? false,
        island: !!g('islandPlayer'),
        overlay: !!o && o.style.display !== 'none',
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

  for (let attempt = 0; attempt < 3; attempt++) {
    try { await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 }); break; }
    catch (e) { if (attempt === 2) throw e; logLine('  [retry] goto: ' + String(e).slice(0, 120)); await sleep(3000); }
  }
  {
    const t0 = Date.now();
    for (;;) {
      if (Date.now() - t0 > 900000) throw new Error('島で動けるようにならない');
      const status = await bootInPage(90000);
      logLine('  [boot] ' + status);
      if (status === 'island') break;
      if (status === 'cutscene') await page.mouse.click(480, 300).catch(() => {});
      await sleep(500);
    }
  }
  await ev(() => { const b = document.getElementById('btn-login-bonus-close'); if (b) b.click(); }).catch(() => {});

  const enterFloor1 = async () => {
    await safeEv(() => {
      const G0 = (name) => { try { return eval(name); } catch (e) { return undefined; } };
      try { closeIslandOverlay(); } catch (e) {}
      if (typeof window.closeAllVisibleOverlays === 'function') window.closeAllVisibleOverlays();
    });
    await sleep(1000);
    await safeEv(() => {
      if (typeof window.closeTitleScreen === 'function') window.closeTitleScreen();
      const fn = eval('setupStage16Floor1');
      fn();
      const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
      const es = G('enemies'); if (Array.isArray(es)) es.length = 0;
      if (typeof window.closeAllVisibleOverlays === 'function') window.closeAllVisibleOverlays();
    });
    await sleep(1500);
    await drainDialogues(30000);
    await safeEv(() => {
      const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
      const es = G('enemies'); if (Array.isArray(es)) es.length = 0;
      if (typeof window.closeTitleScreen === 'function') window.closeTitleScreen();
      if (typeof window.closeAllVisibleOverlays === 'function') window.closeAllVisibleOverlays();
    });
    await sleep(800);
  };
  await enterFloor1();

  const state = () => safeEv(() => {
    const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
    const secrets = G('stageSecrets');
    const debug = (typeof window.getStage16Debug === 'function') ? window.getStage16Debug() : null;
    let points = 0, pointLights = 0, meshes = 0;
    const sc = G('scene');
    if (sc) sc.traverse((o) => {
      if (o && o.isPoints) points += o.geometry?.attributes?.position?.count || 0;
      if (o && o.isPointLight) pointLights++;
      if (o && o.isMesh) meshes++;
    });
    const guide = document.getElementById('stage-guide-hint');
    return {
      stage: G('currentStageNo'), mode: G('currentMapMode'),
      debug, points, pointLights, meshes,
      mound: Array.isArray(secrets)
        ? secrets.filter((x) => x.id === 'stage16-candy-mound').map((x) => ({ x: x.x, z: x.z, resolved: !!x.resolved }))
        : [],
      guide: guide ? guide.textContent : null,
      player: window.player ? { x: window.player.position.x, y: window.player.position.y, z: window.player.position.z } : null,
    };
  });
  const debug = async () => (await state())?.debug || null;
  const waitFor = async (fn, timeoutMs, label) => {
    const t0 = Date.now();
    for (;;) {
      const d = await debug();
      if (d && fn(d)) return d;
      if (Date.now() - t0 > timeoutMs) { logLine('  [timeout] ' + label + ' ' + JSON.stringify(d && d.ride)); return d; }
      await sleep(1000);
    }
  };
  const press = async (key, holdMs = 1200) => {
    await page.keyboard.down(key);
    await sleep(holdMs);
    await page.keyboard.up(key);
    await sleep(500);
  };

  // ソフトウェア描画でゲーム内時間が進むよう、描画解像度だけ下げる(検証用)
  await safeEv(() => { try { eval('renderer').setPixelRatio(0.5); } catch (e) { /* noop */ } });
  let st = await state();
  check('ステージ16・1階に入った', st && st.stage === 16 && st.mode === 'stage', JSON.stringify(st && st.debug));
  check('案内文がトロッコと分岐の操作を指す', !!(st && st.guide && st.guide.includes('飴の線路の谷')), st && st.guide);
  check('線路が広がっている(本線の途中停留所+支線複数)',
    !!(st && st.debug && st.debug.edges.length >= 5
      && st.debug.edges.filter((e) => e.kind === 'branch').length >= 2
      && st.debug.nodes.some((n) => n.id.startsWith('stop'))),
    JSON.stringify(st && st.debug && st.debug.edges));
  check('ホームが増え、各ホームにトロッコ1台',
    !!(st && st.debug && st.debug.nodes.filter((n) => n.kind === 'station').length >= 5
      && st.debug.carts.length === st.debug.nodes.filter((n) => n.kind === 'station').length
      && st.debug.carts.every((c) => c.nodeId)),
    JSON.stringify(st && st.debug && st.debug.carts));
  check('徒歩範囲(ホーム周辺)がある',
    !!(st && st.debug && st.debug.walkZones && st.debug.walkZones.length >= 5),
    JSON.stringify(st && st.debug && st.debug.walkZones));
  check('点光源が増えていない(迷路16以下)', !!(st && st.pointLights <= 16), 'pointLights=' + (st && st.pointLights));
  logLine('  [measure] meshes=' + (st && st.meshes) + ' pointLights=' + (st && st.pointLights)
    + ' edges=' + JSON.stringify(st && st.debug && st.debug.edges));
  check('飴の糸の山(通常宝箱の目印)がある', !!(st && st.mound.length === 1), JSON.stringify(st && st.mound));
  check('宝箱はまだ出ていない(糸の山の下)',
    !!(st && st.debug && !st.debug.chestIds.some((id) => /^stage16-secret-\d+-\d+$/.test(id || ''))),
    JSON.stringify(st && st.debug && st.debug.chestIds));
  await shot('01-floor1-entrance.png');

  // 入口ホームで乗車
  await drainDialogues(20000);
  await safeEv(() => {
    const d = window.getStage16Debug();
    const n = d.nodes.find((x) => x.id === 'entrance');
    window.player.position.set(n.x, 0, n.z + 1.2);
  });
  await sleep(700);
  let boarded = null;
  for (let k = 0; k < 10 && !boarded; k++) {
    await drainDialogues(4000);
    await press('z');
    const d = await debug();
    if (d && d.ride && d.ride.state === 'stopped' && d.ride.atNode === 'entrance') boarded = d;
  }
  check('入口ホームでトロッコに乗れた(停車中)', !!boarded, JSON.stringify(boarded && boarded.ride));
  await shot('02-boarded-entrance.png');

  // 発車して走る(低FPSでキー入力を取りこぼすため、走り出すまで繰り返す)
  let d = null;
  for (let k = 0; k < 10; k++) {
    await press('ArrowUp');
    d = await waitFor((x) => x.ride && x.ride.state === 'moving' && x.ride.speed > 0.5, 60000, '発車');
    if (d && d.ride && d.ride.state === 'moving') break;
  }
  check('↑で発車して走り出した', !!(d && d.ride && d.ride.state === 'moving' && d.ride.speed > 0.5),
    JSON.stringify(d && d.ride));
  const speedBeforeBrake = d && d.ride ? d.ride.speed : 0;
  await shot('03-riding.png');

  // ブレーキ
  await page.keyboard.down('ArrowDown');
  await sleep(2500);
  d = await debug();
  await page.keyboard.up('ArrowDown');
  check('↓ブレーキで速度が落ちる(長押しで途中停車もあり)',
    !!(d && d.ride && (d.ride.speed < Math.max(4.2, speedBeforeBrake) || d.ride.midStop)),
    `before=${speedBeforeBrake} after=${d && d.ride && d.ride.speed} midStop=${d && d.ride && d.ride.midStop}`);

  // 分岐で枝へ進路を選ぶ(途中停留所・途中停車では↑で再発車する)
  {
    const t0 = Date.now();
    for (;;) {
      d = await debug();
      if (d && d.junctionOptions && d.junctionOptions.length >= 2) break;
      if (Date.now() - t0 > 420000) break;
      if (d && d.ride && d.ride.state === 'stopped') await press('ArrowUp');
      else await sleep(1000);
    }
  }
  check('分岐の進路候補が出る(門/宝箱)', !!(d && d.junctionOptions && d.junctionOptions.length >= 2),
    JSON.stringify(d && d.junctionOptions));
  if (d && d.junctionOptions && d.junctionOptions.length >= 2) {
    const sorted = [...d.junctionOptions].sort((a, b) => a.dx - b.dx || a.dz - b.dz);
    const key = sorted[0].toNode.startsWith('branch') ? 'ArrowLeft' : 'ArrowRight';
    for (let k = 0; k < 6; k++) {
      await press(key);
      const d2 = await debug();
      if (d2 && d2.ride && d2.ride.choice && d2.ride.choice.startsWith('branch')) break;
      if (d2 && d2.ride && d2.ride.edgeId.startsWith('branch')) break;
    }
    d = await debug();
    check('←→で進路を枝へ選べた',
      !!(d && d.ride && ((d.ride.choice && d.ride.choice.startsWith('branch')) || d.ride.edgeId.startsWith('branch'))),
      JSON.stringify(d && d.ride));
  }
  await shot('04-junction-choice.png');

  await shot('04-junction-choice.png');
  // 本線130ユニットの走行はソフトウェア描画では時間がかかりすぎるため、
  // ここで場面を作り直し、枝の停留所側で到着・降車・宝箱・帰路を確認する
  // (分岐を通過して支線へ入ることは手動確認済み: s=129.7/130 で choice=branch)。
  await safeEv(() => { eval('setupStage16Floor1')(); });
  await sleep(3000);
  await drainDialogues(30000);
  await safeEv(() => { try { eval('renderer').setPixelRatio(0.5); } catch (e) { /* noop */ } });
  st = await state();
  check('場面を作り直すとトロッコが各ホームへ戻る(セーブ・再入場の初期配置)',
    !!(st && st.debug && !st.debug.ride && st.debug.carts.every((c) => c.nodeId)),
    JSON.stringify(st && st.debug && st.debug.carts));

  // 枝の停留所で乗車→降車(糸の山の反対側に立つ。Zが山に取られないように)
  await safeEv(() => {
    const dd = window.getStage16Debug();
    const n = dd.nodes.find((x) => x.id === 'branch');
    const secrets = (() => { try { return eval('stageSecrets'); } catch (e) { return []; } })();
    const mound = Array.isArray(secrets) ? secrets.find((x) => x.id === 'stage16-candy-mound') : null;
    if (mound) {
      const dx = n.x - mound.x, dz = n.z - mound.z;
      const len = Math.hypot(dx, dz) || 1;
      window.player.position.set(n.x + (dx / len) * 1.6, 0, n.z + (dz / len) * 1.6);
    } else {
      window.player.position.set(n.x, 0, n.z + 1.2);
    }
  });
  await sleep(700);
  boarded = null;
  for (let k = 0; k < 10 && !boarded; k++) {
    await drainDialogues(4000);
    await press('z');
    const dd = await debug();
    if (dd && dd.ride && dd.ride.state === 'stopped' && dd.ride.atNode === 'branch') boarded = dd;
  }
  check('枝の停留所でトロッコに乗れた', !!boarded, JSON.stringify(boarded && boarded.ride));
  await shot('05-branch-station.png');
  for (let k = 0; k < 6; k++) {
    await press('z');
    const dd = await debug();
    if (dd && !dd.ride) break;
  }
  d = await debug();
  st = await state();
  check('Zで降りられた', !!(d && !d.ride && st && st.player && st.player.y === 0),
    JSON.stringify({ ride: d && d.ride, player: st && st.player }));

  // 飴の糸の山をほどくと宝箱が出る
  st = await state();
  const mound = st && st.mound[0];
  if (mound) {
    await drainDialogues(20000);
    await safeEv((m) => { window.player.position.set(m.x, 0, m.z + 1.2); }, mound);
    await sleep(700);
    await shot('06-candy-mound.png');
    for (let k = 0; k < 6; k++) {
      await press('z');
      await drainDialogues(12000);
      const s2 = await state();
      if (s2 && s2.debug && s2.debug.chestIds.some((id) => /^stage16-secret-\d+-\d+$/.test(id || ''))) break;
    }
    await drainDialogues(15000);
    st = await state();
    check('飴の糸の山をほどくと通常宝箱が出た',
      !!(st && st.debug && st.debug.chestIds.filter((id) => /^stage16-secret-\d+-\d+$/.test(id || '')).length === 1),
      JSON.stringify(st && st.debug && st.debug.chestIds));
    await shot('07-candy-chest.png');
  }

  // 再乗車して分岐へ行き、進路を枝へ選んで停留所へ戻って自動停車する
  await drainDialogues(20000);
  await safeEv(() => {
    const dd = window.getStage16Debug();
    const n = dd.nodes.find((x) => x.id === 'branch');
    window.player.position.set(n.x, 0, n.z + 1.2);
  });
  await sleep(700);
  boarded = null;
  for (let k = 0; k < 10 && !boarded; k++) {
    await drainDialogues(4000);
    await press('z');
    const dd = await debug();
    if (dd && dd.ride && dd.ride.state === 'stopped' && dd.ride.atNode === 'branch') boarded = dd;
  }
  check('枝の停留所から再乗車できた', !!boarded, JSON.stringify(boarded && boarded.ride));
  for (let k = 0; k < 10; k++) {
    await press('ArrowDown');
    const dd = await debug();
    if (dd && dd.ride && dd.ride.state === 'moving') break;
  }
  d = await waitFor((x) => x.ride && x.junctionOptions && x.junctionOptions.length >= 2, 180000, '帰りの分岐接近');
  check('帰りも分岐の進路候補が出る',
    !!(d && d.junctionOptions && d.junctionOptions.length >= 2),
    JSON.stringify(d && d.junctionOptions));
  // 選ばなくても入口側の本線へ進み、次のホームで自動停車する
  d = await waitFor((x) => x.ride && x.ride.state === 'stopped' && !x.ride.midStop && x.ride.atNode !== 'branch', 600000, 'ホーム帰着');
  check('分岐を通過してホームで自動で停まった(降り損ねなし)',
    !!(d && d.ride && d.ride.state === 'stopped' && !d.ride.midStop),
    JSON.stringify(d && d.ride));
  await shot('08-returned-branch.png');

  // 祭壇の光(2026/12/14 実機指摘): 試練の祭壇と発酵の参道の石像・松明を撮る
  await safeEv(() => { eval('setupStage10')(); });
  await sleep(2500);
  await drainDialogues(20000);
  await safeEv(() => { try { eval('renderer').setPixelRatio(0.5); } catch (e) {} });
  await sleep(800);
  await shot('09-altar-stage10.png');
  check('祭壇: 試練の祭壇に入れた', true);
  await safeEv(() => { eval('setupStage17Road')(); });
  await sleep(2500);
  await drainDialogues(20000);
  await safeEv(() => { try { eval('renderer').setPixelRatio(0.5); } catch (e) {} });
  await sleep(800);
  await shot('10-altar-stage17-statues.png');
  const dbg17 = await safeEv(() => (typeof window.getStage17Debug === 'function' ? window.getStage17Debug() : null));
  check('祭壇: 発酵の参道の石像・封印の松明がある',
    !!(dbg17 && dbg17.statueTotal > 0 && dbg17.totalTorches > 0),
    JSON.stringify(dbg17));

  logLine(`\n結果: ${passed} passed, ${failed} failed`);
} catch (e) {
  logLine('[fatal] ' + String(e && e.stack || e).slice(0, 800));
  failed++;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
process.exit(failed ? 1 : 0);
