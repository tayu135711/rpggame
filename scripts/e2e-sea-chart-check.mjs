#!/usr/bin/env node
/* =========================================================
   海域解放の目印と海図の確認 (2026/12/07 追加)

   実ブラウザ (playwright-core + swiftshader) で
   「海域解放のお知らせ → 海図 → 出航 → ゲートの光の柱とHUD案内 →
    海図で行き先を選ぶ → ゲートをくぐる → 閉じたゲートの案内 →
    帰港 → 島メニューから海図」を PC (1280x800) と
   スマホ横持ち (844x390) で通す。
   使い方:
     npm run build
     node scripts/e2e-sea-chart-check.mjs
   出力: e2e-report/sea-chart/ に report.json とスクリーンショット。
   npm test には含めない (ブラウザが必要なため、他の e2e と同じ扱い)。
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'sea-chart');

let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch { console.error('playwright-core が見つかりません。'); process.exit(2); }
if (!existsSync(path.join(DIST, 'index.html'))) { console.error('dist/ がありません。先に npm run build を実行してください。'); process.exit(2); }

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
async function safeEval(page, fn, arg) {
  let lastErr;
  for (let i = 0; i < 6; i++) {
    try { return await page.evaluate(fn, arg); }
    catch (e) { lastErr = e; await sleep(900); }
  }
  throw lastErr;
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
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });

/* ---------- 共通の進行ヘルパー (e2e-sailing-hud-check と同系) ---------- */
async function waitIslandControllable(page, timeoutMs = 300000) {
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > timeoutMs) throw new Error('島で動けるようにならない');
    const s = await safeEval(page, () => ({
      cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
      overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
    }));
    if (s.dlg) {
      await safeEval(page, () => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
      await sleep(120);
      continue;
    }
    if (!s.cut && s.island && s.overlay) break;
    await sleep(400);
  }
  await sleep(800);
}

async function waitFullyLoaded(page, timeoutMs = 600000) {
  const t0 = Date.now();
  for (;;) {
    const ok = await safeEval(page, () => typeof window.isGameFullyLoaded !== 'function' || window.isGameFullyLoaded()).catch(() => false);
    if (ok) return;
    if (Date.now() - t0 > timeoutMs) throw new Error('後読みスクリプトがそろわない');
    await sleep(1000);
  }
}

async function waitVisible(page, selector, timeoutMs = 240000) {
  const t0 = Date.now();
  for (;;) {
    const ok = await safeEval(page, (sel) => {
      const el = document.querySelector(sel);
      if (!el) return false;
      const cs = getComputedStyle(el);
      return cs.display !== 'none' && cs.visibility !== 'hidden' && el.getClientRects().length > 0;
    }, selector).catch(() => false);
    if (ok) return;
    if (Date.now() - t0 > timeoutMs) throw new Error(`表示されない: ${selector}`);
    await sleep(800);
  }
}

const SEED_SAVE_PATH = process.env.E2E_SAVE_SEED || path.join(ROOT, '..', 'playthrough-run', 'save-after-stage-2.json');
let seedEntries = null;
try {
  const raw = JSON.parse(await readFile(SEED_SAVE_PATH, 'utf8'));
  seedEntries = Object.entries(raw).filter(([, v]) => typeof v === 'string');
  console.log(`セーブ仕込み: ${SEED_SAVE_PATH} (${seedEntries.length}キー)`);
} catch (e) {
  console.log(`セーブ仕込みなし (新規開始で進める): ${e.message}`);
}

async function bootToIsland(page) {
  await page.route('**/sw.js', (r) => r.abort()).catch(() => {});
  await page.addInitScript((entries) => {
    for (const [k, v] of entries) { try { localStorage.setItem(k, v); } catch (e) { /* noop */ } }
    try {
      localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({
        renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 30,
        showFps: false, shake: 'off', flash: 'off', hitStop: 'off', cinema: 'off',
        textSpeed: 'instant', textSize: 'normal', cameraDistance: 'normal',
      }));
    } catch (e) { /* noop */ }
  }, seedEntries || []);
  await page.goto(BASE + 'index.html', { waitUntil: 'domcontentloaded', timeout: 180000 });
  await waitFullyLoaded(page);
  const canContinue = await safeEval(page, () => {
    const b = document.getElementById('btn-title-continue');
    return !!b && !b.disabled;
  });
  if (canContinue) {
    await safeEval(page, () => document.getElementById('btn-title-continue').click());
  } else {
    await waitVisible(page, '#btn-title-new');
    await safeEval(page, () => document.getElementById('btn-title-new').click());
    const t0 = Date.now();
    for (;;) {
      const st = await safeEval(page, () => ({
        confirm: window.confirmDialogOpen === true,
        appearance: document.getElementById('appearance-modal')?.classList.contains('show'),
      }));
      if (st.appearance) break;
      if (st.confirm) await safeEval(page, () => document.getElementById('btn-generic-confirm-yes').click());
      if (Date.now() - t0 > 300000) throw new Error('見た目選択が出ない');
      await sleep(700);
    }
    await waitVisible(page, '#btn-appearance-start', 300000);
    await safeEval(page, () => document.getElementById('btn-appearance-start').click());
  }
  await waitIslandControllable(page, 600000);
  // ステージ3解放 (うみかぜ海が開いた状態) + お知らせ未通知の状態を作る
  const seeded = await safeEval(page, () => {
    if (typeof islandTutorialWaypoints !== 'undefined') islandTutorialWaypoints = null;
    if (typeof islandTutorialAwaitingDialogue !== 'undefined') islandTutorialAwaitingDialogue = false;
    openedChestIds.add('stage-cleared:1');
    openedChestIds.add('stage-cleared:2');
    if (typeof STAGES !== 'undefined') STAGES.forEach(s => { if (s.no <= 3) s.unlocked = true; });
    storyFlags.seenTakeoIslandTutorial = true;
    storyFlags.metTakeo = true;
    storyFlags.drawnFirstAlly = true;
    if (typeof party !== 'undefined' && party.length === 0 && typeof deserializeMonster === 'function') {
      const t = ENEMY_TYPES.find(x => x && x.name);
      const m = deserializeMonster({ typeName: t.name, hp: 60, maxHp: 60, atk: 12, level: 5, exp: 0, rarity: 3, mp: 30, maxMp: 30, evolved: false, freshnessElapsedMs: 0, equips: { '頭': null, '服': null, '足': null } }, () => null);
      if (m) party.push(m);
    }
    // 海域2は開いているが、お知らせはまだ出ていない状態にする
    window.restoreSailingSaveState({ visitedPorts: [1, 2, 99], announcedAreas: [1] });
    saveGame(false);
    return { unlocked: window.isSailingUnlocked(), area2: window.getSailLayout ? 'ok' : 'n/a' };
  });
  console.log(`  仕込み後の状態: ${JSON.stringify(seeded)}`);
  page.on('pageerror', (e) => console.log(`  [pageerror] ${String(e && e.message || e).slice(0, 200)}`));
  await sleep(600);
}

/** ログインボーナスや今日のお知らせが前に出たら閉じる */
async function closeFrontNotices(page) {
  return safeEval(page, () => {
    let closed = [];
    const login = document.getElementById('login-bonus-modal');
    if (login && getComputedStyle(login).display !== 'none') {
      document.getElementById('btn-login-bonus-close')?.click();
      closed.push('login');
    }
    const daily = document.getElementById('daily-notice-modal');
    if (daily && getComputedStyle(daily).display !== 'none') {
      const btn = daily.querySelector('button');
      if (btn) { btn.click(); closed.push('daily'); }
    }
    return closed;
  });
}

async function waitAreaNotice(page, timeoutMs = 120000) {
  const t0 = Date.now();
  for (;;) {
    const s = await safeEval(page, () => {
      const m = document.getElementById('sea-area-notice-modal');
      const body = document.getElementById('sea-area-notice-body');
      return {
        shown: !!m && getComputedStyle(m).display !== 'none' && m.getClientRects().length > 0,
        body: body ? body.textContent : '',
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      };
    });
    if (s.shown) return s;
    if (s.dlg) await safeEval(page, () => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
    await closeFrontNotices(page);
    if (Date.now() - t0 > timeoutMs) return s;
    await sleep(700);
  }
}

async function depart(page) {
  // 港経由の導線は e2e-sailing-check が確認済みのため、ステージ選択を直接開く
  await safeEval(page, () => { if (typeof openStageSelectScreen === 'function') openStageSelectScreen(); });
  await sleep(1200);
  const t0 = Date.now();
  for (;;) {
    const ready = await safeEval(page, () => ({
      unlocked: window.isSailingUnlocked ? window.isSailingUnlocked() : false,
      boat: typeof islandPort !== 'undefined' && !!islandPort && !!islandPort.userData.boat,
      btnShown: (() => { const b = document.getElementById('btn-sail-depart'); return !!b && b.style.display !== 'none'; })(),
    }));
    if (ready.unlocked && ready.boat && ready.btnShown) break;
    if (Date.now() - t0 > 120000) break;
    await sleep(1000);
  }
  await safeEval(page, () => document.getElementById('btn-sail-depart').click());
  const t1 = Date.now();
  for (;;) {
    const s = await safeEval(page, () => ({
      active: window.isSailingActive ? window.isSailingActive() : false,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
    }));
    if (s.active) return s;
    if (s.dlg) await safeEval(page, () => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
    else if (Date.now() - t1 > 10000) await safeEval(page, () => document.getElementById('btn-sail-depart')?.click());
    if (Date.now() - t1 > 90000) return s;
    await sleep(800);
  }
}

async function placeBoat(page, x, z, heading) {
  await safeEval(page, ([bx, bz, h]) => {
    const boat = islandPort.userData.boat;
    boat.position.set(bx, boat.position.y, bz);
    if (typeof sailSpeed !== 'undefined') sailSpeed = 0;
    if (typeof sailHeading !== 'undefined') sailHeading = h;
    if (typeof sailCamYaw !== 'undefined') sailCamYaw = h;
  }, [x, z, heading]);
  await sleep(1800);
}

async function guidanceText(page) {
  const g = await safeEval(page, () => window.getSailHudGuidance ? window.getSailHudGuidance() : null);
  const label = await safeEval(page, () => {
    const el = document.getElementById('sailing-dest-label');
    return el ? el.textContent : '';
  });
  return { g, label };
}

async function runFlow(page, tag) {
  await bootToIsland(page);

  // 1. 海域解放のお知らせ
  const notice = await waitAreaNotice(page);
  record(`${tag}-area-notice`, notice.shown && notice.body.includes('うみかぜ海'),
    `お知らせ表示=${notice.shown} 本文=「${notice.body.slice(0, 60)}」`);
  await page.screenshot({ timeout: 120000, animations: 'disabled', path: path.join(OUT, `${tag}-01-area-notice.png`) });

  // 2. お知らせから海図を開く
  await safeEval(page, () => document.getElementById('btn-sea-area-notice-chart').click());
  await sleep(1200);
  const chart1 = await safeEval(page, () => {
    const m = document.getElementById('sea-chart-modal');
    const c = document.getElementById('sea-chart-canvas');
    return {
      shown: !!m && getComputedStyle(m).display !== 'none',
      canvasW: c ? c.width : 0,
      markers: window.getSailChartMarkers ? window.getSailChartMarkers().length : 0,
    };
  });
  record(`${tag}-chart-from-notice`, chart1.shown && chart1.canvasW > 0 && chart1.markers > 0,
    `海図表示=${chart1.shown} canvas=${chart1.canvasW}px マーカー=${chart1.markers}件`);
  await page.screenshot({ timeout: 120000, animations: 'disabled', path: path.join(OUT, `${tag}-02-chart.png`) });
  await safeEval(page, () => document.getElementById('btn-sea-chart-close').click());
  await sleep(600);

  // 3. 出航してゲートの光の柱を見る
  const dep = await depart(page);
  record(`${tag}-depart`, dep.active, `航行開始=${dep.active}`);
  await placeBoat(page, 100, -24, Math.PI / 2);
  const g1 = await guidanceText(page);
  record(`${tag}-hud-gate-guidance`, !!g1.g && g1.g.text.includes('うみかぜ海へのゲート'),
    `HUD案内=「${g1.g ? g1.g.text : ''}」 ラベル=「${g1.label}」`);
  await page.screenshot({ timeout: 120000, animations: 'disabled', path: path.join(OUT, `${tag}-03-gate-pillar.png`) });

  // 4. 航行中に海図を開いて行き先を選ぶ
  await safeEval(page, () => document.getElementById('btn-sail-chart').click());
  await sleep(1200);
  const tap = await safeEval(page, () => {
    const markers = window.getSailChartMarkers();
    const m = markers.find(mm => mm.kind === 'port' && mm.stageNo === 2);
    const gate = markers.find(mm => mm.kind === 'gate' && mm.areaId === 1 && mm.toAreaId === 2);
    return m ? { x: m.x, y: m.y, gateDist: gate ? Math.round(Math.hypot(m.x - gate.x, m.y - gate.y)) : -1 } : null;
  });
  console.log(`  タップ対象マーカー: ${JSON.stringify(tap)}`);
  if (tap) await page.locator('#sea-chart-canvas').click({ position: { x: tap.x, y: tap.y }, timeout: 30000 });
  await sleep(800);
  const target = await safeEval(page, () => window.getSailChartTarget());
  record(`${tag}-chart-target`, !!target && target.stageNo === 2,
    `行き先=${target ? JSON.stringify(target) : 'なし'}`);
  await page.screenshot({ timeout: 120000, animations: 'disabled', path: path.join(OUT, `${tag}-04-chart-target.png`) });
  await safeEval(page, () => document.getElementById('btn-sea-chart-close').click());
  await sleep(600);
  const resumed = await safeEval(page, () => ({
    active: window.isSailingActive ? window.isSailingActive() : false,
    chartHidden: (() => { const m = document.getElementById('sea-chart-modal'); return !!m && getComputedStyle(m).display === 'none'; })(),
  }));
  const g2 = await guidanceText(page);
  record(`${tag}-chart-resume`, resumed.active && resumed.chartHidden && !!g2.g && g2.g.text.includes('わがしのしま'),
    `航行継続=${resumed.active} 海図非表示=${resumed.chartHidden} HUD=「${g2.g ? g2.g.text : ''}」`);

  // 5. ゲートをくぐって第2海域へ
  await placeBoat(page, 126, -24, Math.PI / 2);
  const tGate = Date.now();
  let inArea2 = false;
  for (;;) {
    const bx = await safeEval(page, () => islandPort.userData.boat.position.x);
    if (bx > 800) { inArea2 = true; break; }
    if (Date.now() - tGate > 60000) break;
    await sleep(700);
  }
  record(`${tag}-gate-travel`, inArea2, `ゲート通過=${inArea2}`);

  // 6. 閉じたゲートの案内 (バリア + HUDの鍵表示 + トースト)
  // 海図の行き先 (第1海域の島) が残っているとそちらの案内が優先されるため、先に消す
  await safeEval(page, () => { if (typeof sailChartTarget !== 'undefined') sailChartTarget = null; });
  await placeBoat(page, 1114, 16, Math.PI / 2);
  let toastText = '';
  const tToast = Date.now();
  for (;;) {
    toastText = await safeEval(page, () => {
      const t = document.getElementById('toast');
      return t ? t.textContent.trim() : '';
    });
    if (toastText.includes('まだ開いていない')) break;
    if (Date.now() - tToast > 20000) break;
    await sleep(500);
  }
  const g3 = await guidanceText(page);
  record(`${tag}-closed-gate`, !!g3.g && g3.g.text.includes('🔒') && g3.g.text.includes('ステージ7で開く'),
    `HUD=「${g3.g ? g3.g.text : ''}」 トースト=「${toastText.slice(0, 60)}」`);
  await page.screenshot({ timeout: 120000, animations: 'disabled', path: path.join(OUT, `${tag}-05-closed-gate.png`) });

  // 7. 帰港して島メニューから海図を開く
  await safeEval(page, () => document.getElementById('btn-sail-return').click());
  const tRet = Date.now();
  for (;;) {
    const s = await safeEval(page, () => ({
      active: window.isSailingActive ? window.isSailingActive() : false,
      confirm: (() => { const y = document.getElementById('btn-generic-confirm-yes'); return !!y && y.getClientRects().length > 0; })(),
    }));
    if (!s.active) break;
    if (s.confirm) await safeEval(page, () => document.getElementById('btn-generic-confirm-yes').click());
    if (Date.now() - tRet > 60000) break;
    await sleep(600);
  }
  await sleep(800);
  const menuChart = await safeEval(page, () => {
    const menuBtn = document.getElementById('btn-island-menu-toggle');
    if (menuBtn) menuBtn.click();
    const b = document.getElementById('btn-open-sea-chart');
    return { exists: !!b, visible: !!b && getComputedStyle(b).display !== 'none' && b.getClientRects().length > 0 };
  });
  await sleep(600);
  await safeEval(page, () => document.getElementById('btn-open-sea-chart').click());
  await sleep(1200);
  const chart2 = await safeEval(page, () => {
    const m = document.getElementById('sea-chart-modal');
    return !!m && getComputedStyle(m).display !== 'none';
  });
  record(`${tag}-chart-from-menu`, menuChart.exists && menuChart.visible && chart2,
    `メニューボタン=${menuChart.exists}/${menuChart.visible} 海図表示=${chart2}`);
  await page.screenshot({ timeout: 120000, animations: 'disabled', path: path.join(OUT, `${tag}-06-chart-island.png`) });
  await safeEval(page, () => document.getElementById('btn-sea-chart-close').click());
}

const ONLY = process.env.E2E_ONLY || '';
try {
  if (ONLY !== 'phone') {
    const pcCtx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
    const pc = await pcCtx.newPage();
    await runFlow(pc, 'pc');
    await pcCtx.close();
  }
  if (ONLY !== 'pc') {
    const phoneCtx = await browser.newContext({
      viewport: { width: 844, height: 390 },
      hasTouch: true,
      isMobile: true,
      deviceScaleFactor: 1,
      serviceWorkers: 'block',
      userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8a) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36',
    });
    const phone = await phoneCtx.newPage();
    await runFlow(phone, 'phone');
    await phoneCtx.close();
  }
} catch (e) {
  record('fatal', false, String(e && e.message || e).slice(0, 300));
}

await writeFile(path.join(OUT, 'report.json'), JSON.stringify({ results }, null, 2));
const ng = results.filter(r => !r.ok).length;
console.log(`\n結果: ${results.length - ng}/${results.length} OK (NG=${ng})`);
await browser.close();
server.close();
process.exit(ng > 0 ? 1 : 0);
