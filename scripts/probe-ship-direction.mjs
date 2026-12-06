#!/usr/bin/env node
/* 船の操作方向プローブ: 各方位でキーを押したとき、船が画面上で
   どちらへ曲がるかを実測する (修正前後の比較用)。npm test には含めない。 */
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'ship-feel');
const TAG = process.env.PROBE_TAG || 'probe';

let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch { console.error('playwright-core が見つかりません。'); process.exit(2); }
if (!existsSync(path.join(DIST, 'index.html'))) { console.error('dist/ がありません。'); process.exit(2); }

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.normalize(path.join(DIST, p));
    if (!file.startsWith(DIST)) { res.writeHead(403).end(); return; }
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' }).end(data);
  } catch { res.writeHead(404).end('not found'); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/`;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function safeEval(fn, arg) {
  for (let i = 0; i < 20; i++) {
    try { return await page.evaluate(fn, arg); }
    catch (e) {
      if (!String(e).includes('Execution context was destroyed') && !String(e).includes('navigation')) throw e;
      await page.waitForLoadState('domcontentloaded', { timeout: 30000 }).catch(() => {});
      await sleep(1000);
    }
  }
  return page.evaluate(fn, arg);
}
const results = [];
function record(id, ok, detail) {
  results.push({ id, ok, detail });
  console.log(`${ok ? '  [OK]  ' : '  [NG]  '} ${id}: ${detail}`);
}
const browser = await chromium.launch({
  headless: !process.env.E2E_HEADED,
  executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
  args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
await mkdir(OUT, { recursive: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: true });
const page = await context.newPage();
page.on('pageerror', (e) => console.log('  [pageerror]', String(e).slice(0, 200)));

async function waitIslandControllable(timeoutMs = 600000) {
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > timeoutMs) throw new Error('島で動けるようにならない');
    const s = await safeEval(() => ({
      cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
      overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
    }));
    if (s.dlg) { await safeEval(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); await sleep(120); continue; }
    if (!s.cut && s.island && s.overlay) break;
    await sleep(400);
  }
  await sleep(800);
}
async function closeLoginBonusIfOpen() {
  const visible = await safeEval(() => {
    const m = document.getElementById('login-bonus-modal');
    return !!m && (m.classList.contains('show') || getComputedStyle(m).display !== 'none');
  });
  if (visible) { await safeEval(() => { const b = document.getElementById('btn-login-bonus-close'); if (b) b.click(); }); await sleep(500); }
}
async function dismissDialogues(timeoutMs = 90000) {
  const t0 = Date.now();
  for (;;) {
    const s = await safeEval(() => ({
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      choice: !!document.querySelector('.quiz-option-btn')?.getClientRects().length,
      confirm: window.confirmDialogOpen === true,
    }));
    if (!s.dlg && !s.choice && !s.confirm) return;
    if (Date.now() - t0 > timeoutMs) throw new Error('会話が閉じない');
    if (s.choice) await safeEval(() => document.querySelector('.quiz-option-btn')?.click());
    else if (s.dlg) await safeEval(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
    else if (s.confirm) await safeEval(() => { const b = document.getElementById('btn-generic-confirm-no'); if (b) b.click(); });
    await sleep(250);
  }
}
async function sailState() {
  return safeEval(() => ({
    active: window.isSailingActive ? window.isSailingActive() : false,
    heading: typeof sailHeading !== 'undefined' ? sailHeading : null,
    camYaw: typeof sailCamYaw !== 'undefined' ? sailCamYaw : null,
    speed: typeof sailSpeed !== 'undefined' ? sailSpeed : null,
    x: islandPort?.userData?.boat?.position.x ?? null,
    z: islandPort?.userData?.boat?.position.z ?? null,
    scale: islandPort?.userData?.boat?.scale.x ?? null,
  }));
}
const angDiff = (a, b) => { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
// 画面右方向 (ワールドXZ)。カメラは船の後ろから前方 (sin h, cos h) を見る
const screenRight = (h) => [-Math.cos(h), Math.sin(h)];
const dirOf = (h) => [Math.sin(h), Math.cos(h)];

async function measureTurn(h0, key, label, expect) {
  await safeEval((h) => {
    const boat = islandPort.userData.boat;
    boat.position.set(-45, boat.position.y, -25);
    sailHeading = h; sailCamYaw = h; sailTurnVel = 0; sailSpeed = 5;
    sailInputVecX = 0; sailInputVecZ = 0;
  }, h0);
  await sleep(800);
  const before = await sailState();
  await page.keyboard.down(key);
  let after = before;
  const t0 = Date.now();
  while (Date.now() - t0 < 120000) {
    after = await sailState();
    if (Math.abs(angDiff(before.heading, after.heading)) > 0.35) break;
    await sleep(300);
  }
  await page.keyboard.up(key);
  const d0 = dirOf(before.heading), d1 = dirOf(after.heading), r = screenRight(before.heading);
  const dotR = (d1[0] - d0[0]) * r[0] + (d1[1] - d0[1]) * r[1];
  const dotF = (d1[0] - d0[0]) * d0[0] + (d1[1] - d0[1]) * d0[1];
  const turned = Math.abs(dotR) < 0.05 ? 'ほぼ直進/反転' : (dotR > 0 ? '画面右へ旋回' : '画面左へ旋回');
  const ok = expect === 'right' ? dotR > 0.05 : expect === 'left' ? dotR < -0.05 : Math.abs(angDiff(before.heading, after.heading)) < 0.35;
  record(label, ok, `heading ${(before.heading * 180 / Math.PI).toFixed(0)}°→${(after.heading * 180 / Math.PI).toFixed(0)}° / ${turned} (dotR=${dotR.toFixed(2)}, dotF=${dotF.toFixed(2)})`);
  return { before, after, dotR, dotF };
}

try {
  await page.goto(BASE + 'index.html', { waitUntil: 'domcontentloaded', timeout: 300000 });
  const waitFor = async (fn, timeoutMs, label) => {
    const t0 = Date.now();
    for (;;) {
      const v = await safeEval(fn);
      if (v) return v;
      if (Date.now() - t0 > timeoutMs) throw new Error(`${label} が時間内に現れない`);
      await sleep(600);
    }
  };
  await waitFor(() => {
    const b = document.getElementById('btn-title-new');
    return !!b && b.getClientRects().length > 0;
  }, 300000, 'タイトルの新規ボタン');
  await waitFor(() => typeof window.isGameFullyLoaded !== 'function' || window.isGameFullyLoaded(), 900000, '全スクリプト読み込み');
  await safeEval(() => document.getElementById('btn-title-new').click());
  {
    const t0 = Date.now();
    let lastClick = Date.now();
    for (;;) {
      const st = await safeEval(() => ({
        confirm: window.confirmDialogOpen === true,
        appearance: !!document.getElementById('appearance-modal')?.classList.contains('show'),
        title: typeof titleScreenOpen !== 'undefined' ? titleScreenOpen : false,
      }));
      if (st.appearance) break;
      if (Date.now() - t0 > 900000) throw new Error('見た目選択モーダル が時間内に現れない');
      if (st.confirm) {
        await safeEval(() => document.getElementById('btn-generic-confirm-yes')?.click());
        lastClick = Date.now();
      } else if (st.title && Date.now() - lastClick > 60000) {
        await safeEval(() => document.getElementById('btn-title-new').click());
        lastClick = Date.now();
      }
      await sleep(800);
    }
  }
  await safeEval(() => document.getElementById('btn-appearance-start').click());
  await waitIslandControllable();
  await safeEval(() => {
    openedChestIds.add('stage-cleared:1');
    if (typeof STAGES !== 'undefined') STAGES.forEach(s => { if (s.no === 2) s.unlocked = true; });
    storyFlags.seenTakeoIslandTutorial = true;
    storyFlags.metTakeo = true;
    storyFlags.drawnFirstAlly = true;
    storyFlags.sailingIntroSeen = true;
    if (typeof party !== 'undefined' && party.length === 0 && typeof deserializeMonster === 'function') {
      const t = ENEMY_TYPES.find(x => x && x.name);
      const m = deserializeMonster({ typeName: t.name, hp: 60, maxHp: 60, atk: 12, level: 5, exp: 0, rarity: 3, mp: 30, maxMp: 30, evolved: false, freshnessElapsedMs: 0, equips: { '頭': null, '服': null, '足': null } }, () => null);
      if (m) party.push(m);
    }
    saveGame(false);
  });
  await sleep(600);
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 300000 });
  await waitFor(() => {
    const b = document.getElementById('btn-title-continue');
    return !!b && b.getClientRects().length > 0 && !b.disabled;
  }, 600000, 'タイトルのつづきボタン');
  await waitFor(() => typeof window.isGameFullyLoaded !== 'function' || window.isGameFullyLoaded(), 900000, '全スクリプト読み込み(再読込後)');
  {
    const t0 = Date.now();
    let lastClick = 0;
    for (;;) {
      const title = await safeEval(() => (typeof titleScreenOpen !== 'undefined' ? titleScreenOpen : true));
      if (!title) break;
      if (Date.now() - t0 > 900000) throw new Error('つづきからでタイトルが閉じない');
      if (Date.now() - lastClick > 60000) {
        await safeEval(() => document.getElementById('btn-title-continue').click());
        lastClick = Date.now();
      }
      await sleep(800);
    }
  }
  await waitIslandControllable();
  await closeLoginBonusIfOpen();
  record('boot', true, '島に到着');

  await safeEval(() => { if (typeof window.openStageSelect === 'function') window.openStageSelect(); });
  await sleep(1500);
  await safeEval(() => document.getElementById('btn-sail-depart').click());
  {
    const t0 = Date.now();
    for (;;) {
      const s = await sailState();
      if (s.active) break;
      if (Date.now() - t0 > 60000) throw new Error('航行開始しない');
      await sleep(400);
    }
  }
  await dismissDialogues();
  record('depart', true, '出航した');

  // 方位π (画面上=-z) で D: 直感では画面右
  await measureTurn(Math.PI, 'd', `${TAG}: 方位πでD(右)`, 'right');
  // 方位0 (画面上=+z、船は画面上向きに進む) で D: 直感では画面右
  await measureTurn(0, 'd', `${TAG}: 方位0でD(右)`, 'right');
  // 方位0 で A: 直感では画面左
  await measureTurn(0, 'a', `${TAG}: 方位0でA(左)`, 'left');
  // 方位0 で W: 直感では前進 (方位が大きく変わらない)
  await measureTurn(0, 'w', `${TAG}: 方位0でW(前進)`, 'forward');
  // 方位π/2 で W: 直感では前進
  await measureTurn(Math.PI / 2, 'w', `${TAG}: 方位π/2でW(前進)`, 'forward');
  // 方位π/2 で D: 直感では画面右
  await measureTurn(Math.PI / 2, 'd', `${TAG}: 方位π/2でD(右)`, 'right');

  const st = await sailState();
  record(`${TAG}: 船スケール`, true, `boat.scale.x=${st.scale}`);
  await page.screenshot({ path: path.join(OUT, `${TAG}-pc.png`), timeout: 120000 });

  if (process.env.PROBE_FULL) {
    /* ===== 揺れとオールの記録 ===== */
    await safeEval(() => {
      const boat = islandPort.userData.boat;
      boat.position.set(-45, boat.position.y, -25);
      sailHeading = Math.PI; sailCamYaw = sailHeading; sailTurnVel = 0; sailSpeed = 0;
    });
    await page.keyboard.down('w');
    await sleep(3000);
    const samples = [];
    const tS = Date.now();
    while (Date.now() - tS < 20000) {
      const sm = await safeEval(() => {
        const boat = islandPort.userData.boat;
        const oar = boat.userData.oars && boat.userData.oars[1];
        return {
          t: sailTime, y: boat.position.y, pitch: boat.rotation.x, roll: boat.rotation.z,
          speed: sailSpeed, oarPhase: sailOarPhase, oarAmp: sailOarAmp,
          oarSwing: oar ? oar.pivot.rotation.y : null, oarDip: oar ? oar.pivot.rotation.z : null,
          oarCount: boat.userData.oars ? boat.userData.oars.length : 0,
        };
      });
      samples.push(sm);
      await sleep(400);
    }
    const ys = samples.map(s => s.y), ps = samples.map(s => s.pitch), rs = samples.map(s => s.roll);
    const span = (a) => (Math.max(...a) - Math.min(...a)).toFixed(3);
    record(`${TAG}: 船体の揺れ`, samples.length > 10,
      `上下の幅=${span(ys)} ピッチの幅=${span(ps)} ロールの幅=${span(rs)} 速度=${samples[samples.length - 1].speed.toFixed(2)}`);
    record(`${TAG}: オール`, samples[0].oarCount === 6 && samples[samples.length - 1].oarAmp > 0.5,
      `本数=${samples[0].oarCount} 漕ぎ強さ=${samples[samples.length - 1].oarAmp.toFixed(2)} 位相=${samples[samples.length - 1].oarPhase.toFixed(2)}`);
    await writeFile(path.join(OUT, `${TAG}-sway-samples.json`), JSON.stringify(samples, null, 2));
    // オールの周期に合わせた連続撮影 (キャッチ→引く→リリース→戻し)
    for (const [name, target] of [['catch', 0], ['pull', Math.PI / 2], ['release', Math.PI], ['recovery', Math.PI * 1.5]]) {
      const t0 = Date.now();
      for (;;) {
        const ph = await safeEval(() => sailOarPhase % (Math.PI * 2));
        if (Math.abs(ph - target) < 0.35 || Date.now() - t0 > 30000) break;
        await sleep(150);
      }
      await page.screenshot({ path: path.join(OUT, `${TAG}-oar-${name}.png`), timeout: 120000 });
    }
    record(`${TAG}: オール連続撮影`, true, 'catch/pull/release/recovery の4枚');
    await page.keyboard.up('w');
    // スマホ横持ち
    await page.setViewportSize({ width: 844, height: 390 });
    await sleep(2000);
    await page.screenshot({ path: path.join(OUT, `${TAG}-phone.png`), timeout: 120000 });
    await page.setViewportSize({ width: 1280, height: 800 });
    await sleep(1000);
    // 帰港して停泊中の船 (オールの休止姿勢・大きさが戻ること) を見る
    await safeEval(() => { if (typeof window.sailReturnToPort === 'function') window.sailReturnToPort(); });
    await sleep(1000);
    await dismissDialogues().catch(() => {});
    const portState = await sailState();
    record(`${TAG}: 帰港後の船`, !portState.active && Math.abs(portState.scale - 1) < 0.01,
      `航行=${portState.active} 船スケール=${portState.scale}`);
    await page.screenshot({ path: path.join(OUT, `${TAG}-port.png`), timeout: 120000 });
  }
} catch (e) {
  record('fatal', false, String(e && e.message || e).slice(0, 300));
} finally {
  await writeFile(path.join(OUT, `${TAG}-results.json`), JSON.stringify(results, null, 2)).catch(() => {});
  await browser.close().catch(() => {});
  server.close();
}
const failed = results.filter(r => !r.ok).length;
console.log(`\n結果: ${results.length - failed}/${results.length} OK`);
process.exit(failed ? 1 : 0);
