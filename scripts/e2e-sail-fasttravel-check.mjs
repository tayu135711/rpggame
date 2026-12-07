#!/usr/bin/env node
/* =========================================================
   船の停泊港と港への直接移動の確認 (2026/12/07 追加)

   実ブラウザ (playwright-core + swiftshader) で
   「停泊港 (ステージ8) から出航 → 上陸で停泊港が保存される →
    再読み込み後もその港から出航 → 海図から発見済み港へ直接移動 →
    拠点の島へ直接移動 (帰港) → 島の海図から直接移動で出航 →
    未発見の港は直接移動できない」を PC (1280x720) と
   スマホ横持ち (844x390) で通す。
   使い方:
     npm run build
     node scripts/e2e-sail-fasttravel-check.mjs
   出力: e2e-report/sail-fasttravel/ に report.json とスクリーンショット。
   npm test には含めない (ブラウザが必要なため、他の e2e と同じ扱い)。
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'sail-fasttravel');

let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch { console.error('playwright-core が見つかりません。'); process.exit(2); }
if (!existsSync(path.join(DIST, 'index.html'))) { console.error('dist/ がありません。先に npm run build を実行してください。'); process.exit(2); }

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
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

async function waitIslandControllable(page, timeoutMs = 300000) {
  const t0 = Date.now();
  let lastLog = 0;
  for (;;) {
    const s = await safeEval(page, () => ({
      cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
      overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
      cont: (() => { const b = document.getElementById('btn-title-continue'); return !!b && !b.disabled && b.getClientRects().length > 0; })(),
      err: (() => { const e = document.getElementById('error-overlay'); return e && e.style.display !== 'none' ? (e.textContent || '').slice(0, 200) : null; })(),
    })).catch(() => null);
    if (s && !s.cut && s.island && s.overlay) break;
    if (Date.now() - t0 > timeoutMs) throw new Error(`島で動けるようにならない 状態=${JSON.stringify(s)}`);
    if (Date.now() - lastLog > 30000) {
      lastLog = Date.now();
      console.log(`  [島待ち ${Math.round((Date.now() - t0) / 1000)}s] ${JSON.stringify(s)}`);
    }
    if (s && s.dlg) {
      await safeEval(page, () => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {});
      await sleep(120);
      continue;
    }
    // タイトルで止まっていたら「つづきから」を押し直す (再読み込み直後の取りこぼし対策)
    if (s && s.cont && !s.island) {
      await safeEval(page, () => document.getElementById('btn-title-continue').click()).catch(() => {});
      await sleep(1500);
      continue;
    }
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

async function bootToIsland(page, seedSailing) {
  await page.route('**/sw.js', (r) => r.abort()).catch(() => {});
  await page.addInitScript((entries) => {
    // 再読み込み (page.reload) のたびに初期セーブで上書きしないよう、仕込みは初回だけにする
    try {
      if (sessionStorage.getItem('e2e-sail-seeded') === '1') return;
      sessionStorage.setItem('e2e-sail-seeded', '1');
    } catch (e) { /* noop */ }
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
  if (seedSailing) {
    // ステージ8まで解放・クリア済みにし、第3海域まで開いた状態にする。
    // 船の停泊港はステージ8 (パン屋さんの島)、発見済みは 1・2・3・8。
    const seeded = await safeEval(page, () => {
      if (typeof islandTutorialWaypoints !== 'undefined') islandTutorialWaypoints = null;
      if (typeof islandTutorialAwaitingDialogue !== 'undefined') islandTutorialAwaitingDialogue = false;
      for (let n = 1; n <= 7; n++) openedChestIds.add('stage-cleared:' + n);
      if (typeof STAGES !== 'undefined') STAGES.forEach(s => { if (s.no <= 8) s.unlocked = true; });
      storyFlags.seenTakeoIslandTutorial = true;
      storyFlags.metTakeo = true;
      storyFlags.drawnFirstAlly = true;
      if (typeof party !== 'undefined' && party.length === 0 && typeof deserializeMonster === 'function') {
        const t = ENEMY_TYPES.find(x => x && x.name);
        const m = deserializeMonster({ typeName: t.name, hp: 60, maxHp: 60, atk: 12, level: 5, exp: 0, rarity: 3, mp: 30, maxMp: 30, evolved: false, freshnessElapsedMs: 0, equips: { '頭': null, '服': null, '足': null } }, () => null);
        if (m) party.push(m);
      }
      window.restoreSailingSaveState({ visitedPorts: [1, 2, 3, 8], announcedAreas: [1, 2, 3], shipDock: 8 });
      saveGame(false);
      return { dock: window.getSailShipDockStageNo(), unlocked: window.isSailingUnlocked() };
    });
    console.log(`  仕込み後の状態: ${JSON.stringify(seeded)}`);
  }
  page.on('pageerror', (e) => console.log(`  [pageerror] ${String(e && e.message || e).slice(0, 200)}`));
  await sleep(600);
}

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

async function boatState(page) {
  return safeEval(page, () => window.getSailBoatState ? window.getSailBoatState() : null);
}

async function waitBoat(page, pred, timeoutMs = 120000) {
  const t0 = Date.now();
  for (;;) {
    const s = await boatState(page).catch(() => null);
    if (s && pred(s)) return s;
    if (Date.now() - t0 > timeoutMs) return s;
    await sleep(700);
  }
}

async function confirmYes(page) {
  await waitVisible(page, '#btn-generic-confirm-yes', 60000);
  await safeEval(page, () => document.getElementById('btn-generic-confirm-yes').click());
}
async function confirmNo(page) {
  await waitVisible(page, '#btn-generic-confirm-no', 60000);
  await safeEval(page, () => document.getElementById('btn-generic-confirm-no').click());
}

async function openStageSelectAndDepart(page) {
  await safeEval(page, () => { if (typeof openStageSelectScreen === 'function') openStageSelectScreen(); });
  // 高負荷環境ではステージ選択の描画が遅れるため、出航ボタンが表示され
  // 文言が停泊港入りに更新されるまで待ってから読む (2026/12/07 堅牢化)
  const t0 = Date.now();
  let label = null;
  for (;;) {
    label = await safeEval(page, () => {
      const b = document.getElementById('btn-sail-depart');
      return b ? { text: b.textContent, shown: b.style.display !== 'none' } : null;
    }).catch(() => null);
    if (label && label.shown) break;
    if (Date.now() - t0 > 180000) break;
    await sleep(1000);
  }
  await safeEval(page, () => document.getElementById('btn-sail-depart').click());
  const s = await waitBoat(page, (b) => b.active, 90000);
  return { label, state: s };
}

async function openChart(page) {
  await drainDialogue(page);
  await safeEval(page, () => { if (typeof window.openSeaChart === 'function') window.openSeaChart(); });
  await waitVisible(page, '#sea-chart-canvas', 60000);
  await sleep(800);
}

async function drainDialogue(page, timeoutMs = 30000) {
  const t0 = Date.now();
  for (;;) {
    const dlg = await safeEval(page, () => typeof dialogueOpen !== 'undefined' ? dialogueOpen : false).catch(() => false);
    if (!dlg) return;
    if (Date.now() - t0 > timeoutMs) return;
    await safeEval(page, () => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {});
    await sleep(150);
  }
}

async function tapChartMarker(page, kind, stageNo) {
  // 会話ボックスが残っていると海図のタップが吸われることがあるため、
  // 会話を送り切ってからタップし、行き先が選ばれるまで数回試す
  let pt = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    await drainDialogue(page);
    // 上陸確認が海図に重なっていたら「やめる」で閉じてからタップする
    await safeEval(page, () => {
      const no = document.getElementById('btn-generic-confirm-no');
      if (no && no.getClientRects().length > 0) no.click();
    }).catch(() => {});
    await sleep(300);
    pt = await safeEval(page, ([k, no]) => {
      const canvas = document.getElementById('sea-chart-canvas');
      const markers = window.getSailChartMarkers ? window.getSailChartMarkers() : [];
      const m = markers.find(mm => mm.kind === k && (k === 'home' || mm.stageNo === no));
      if (!canvas || !m) return null;
      const r = canvas.getBoundingClientRect();
      return { x: r.left + m.x, y: r.top + m.y, name: m.name, visited: m.visited };
    }, [kind, stageNo]);
    if (!pt) throw new Error(`海図マーカーが見つからない: ${kind}/${stageNo}`);
    await page.mouse.click(pt.x, pt.y);
    await sleep(600);
    const target = await safeEval(page, () => window.getSailChartTarget ? window.getSailChartTarget() : null).catch(() => null);
    const wantStage = kind === 'home' ? 0 : stageNo;
    const hit = !!target && target.stageNo === wantStage && (kind === 'gate' ? target.kind === 'gate' : target.kind === 'port');
    if (hit) return pt;
    console.log(`  [海図タップ再試行 ${attempt + 1}] target=${JSON.stringify(target)} pt=${JSON.stringify(pt)}`);
    await sleep(800);
  }
  return pt;
}

async function chartFooterState(page) {
  return safeEval(page, () => {
    const btn = document.getElementById('btn-sea-chart-fasttravel');
    const label = document.getElementById('sea-chart-target-label');
    const r = btn ? btn.getBoundingClientRect() : null;
    return {
      label: label ? label.textContent : '',
      fastShown: !!btn && btn.style.display !== 'none' && btn.getClientRects().length > 0,
      fastDisabled: !!btn && btn.disabled,
      fastHeight: r ? Math.round(r.height) : 0,
      target: window.getSailChartTarget ? window.getSailChartTarget() : null,
    };
  });
}

async function shot(page, name) {
  const p = path.join(OUT, name);
  try {
    await page.screenshot({ path: p, timeout: 60000 });
  } catch (e) {
    // 高負荷環境のフォント待ち等で撮れないことがある。フローは止めない
    console.log(`  [shot失敗] ${name}: ${String(e && e.message || e).slice(0, 120)}`);
  }
  return p;
}

async function runFlow(viewport, tag) {
  console.log(`\n=== ${tag} (${viewport.width}x${viewport.height}) ===`);
  // Service Worker の更新リロード (controllerchange) が検証中に割り込まないよう止める
  const context = await browser.newContext({ viewport, hasTouch: tag === 'phone', isMobile: tag === 'phone', serviceWorkers: 'block' });
  const page = await context.newPage();
  try {
    await bootToIsland(page, true);
    await closeFrontNotices(page);

    const dock0 = await safeEval(page, () => window.getSailShipDockStageNo());
    record(`${tag}-dock-seeded`, dock0 === 8, `停泊港=${dock0} (期待 8)`);

    // 1) 停泊港 (ステージ8) から出航する
    const dep = await openStageSelectAndDepart(page);
    record(`${tag}-depart-label`, !!dep.label && dep.label.text.includes('パン屋さんの島の港から'),
      `出航ボタン文言: ${dep.label ? dep.label.text : '(なし)'}`);
    const near8 = dep.state && dep.state.areaId === 3 && Math.hypot(dep.state.x - 2074, dep.state.z - (-66)) < 25;
    record(`${tag}-depart-from-dock`, !!near8,
      `出航直後: area=${dep.state?.areaId} pos=(${dep.state?.x?.toFixed(1)}, ${dep.state?.z?.toFixed(1)}) dock=${dep.state?.dockStageNo}`);
    await shot(page, `${tag}-01-depart-from-stage8.png`);

    // 2) 上陸確認で「上陸する」→ 停泊港が保存される (入場の成否によらず港に着いた事実が残る)
    await sleep(1500);
    const promptShown = await safeEval(page, () => {
      const y = document.getElementById('btn-generic-confirm-yes');
      return !!y && y.getClientRects().length > 0;
    }).catch(() => false);
    if (promptShown) {
      await confirmYes(page);
      await sleep(2500);
    }
    const dockAfterLand = await safeEval(page, () => window.getSailShipDockStageNo()).catch(() => null);
    record(`${tag}-landing-keeps-dock`, dockAfterLand === 8, `上陸後の停泊港=${dockAfterLand}`);

    // 3) 再読み込みしても停泊港から出航できる (セーブ永続化)
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 180000 });
    await waitFullyLoaded(page);
    const canContinue = await safeEval(page, () => {
      const b = document.getElementById('btn-title-continue');
      return !!b && !b.disabled;
    });
    if (canContinue) await safeEval(page, () => document.getElementById('btn-title-continue').click());
    await waitIslandControllable(page, 600000);
    await closeFrontNotices(page);
    const dockReload = await safeEval(page, () => window.getSailShipDockStageNo());
    record(`${tag}-dock-persists`, dockReload === 8, `再読み込み後の停泊港=${dockReload}`);
    const dep2 = await openStageSelectAndDepart(page);
    record(`${tag}-redepart-from-dock`, !!dep2.state && dep2.state.areaId === 3,
      `再出航直後: area=${dep2.state?.areaId} pos=(${dep2.state?.x?.toFixed(1)}, ${dep2.state?.z?.toFixed(1)})`);
    await sleep(1200);
    const prompt2 = await safeEval(page, () => {
      const y = document.getElementById('btn-generic-confirm-yes');
      return !!y && y.getClientRects().length > 0;
    }).catch(() => false);
    if (prompt2) await confirmNo(page);
    await sleep(500);

    // 4) 海図から発見済み港 (ステージ3) へ直接移動する
    await openChart(page);
    await tapChartMarker(page, 'port', 3);
    const foot1 = await chartFooterState(page);
    record(`${tag}-chart-fasttravel-shown`, foot1.fastShown && !foot1.fastDisabled,
      `ボタン表示=${foot1.fastShown} 高さ=${foot1.fastHeight}px ラベル=${foot1.label}`);
    if (tag === 'phone') {
      record(`${tag}-fasttravel-tap-44px`, foot1.fastHeight >= 44, `ボタン高さ=${foot1.fastHeight}px`);
    }
    await shot(page, `${tag}-02-chart-fasttravel.png`);
    await safeEval(page, () => document.getElementById('btn-sea-chart-fasttravel').click());
    await confirmYes(page);
    const arrived3 = await waitBoat(page, (b) => b.active && b.areaId === 2 && b.dockStageNo === 3 && !b.transitioning, 90000);
    const near3 = arrived3 && Math.hypot(arrived3.x - 930, arrived3.z - (-58)) < 25;
    record(`${tag}-fasttravel-to-stage3`, !!near3,
      `到着後: area=${arrived3?.areaId} pos=(${arrived3?.x?.toFixed(1)}, ${arrived3?.z?.toFixed(1)}) dock=${arrived3?.dockStageNo}`);
    await sleep(1200);
    await shot(page, `${tag}-03-arrived-stage3.png`);
    const prompt3 = await safeEval(page, () => {
      const y = document.getElementById('btn-generic-confirm-yes');
      return !!y && y.getClientRects().length > 0;
    }).catch(() => false);
    if (prompt3) await confirmNo(page);
    await sleep(500);

    // 5) 海図から拠点の島へ直接移動する (帰港)
    await openChart(page);
    await tapChartMarker(page, 'home', 0);
    const foot2 = await chartFooterState(page);
    record(`${tag}-chart-home-fasttravel`, foot2.fastShown, `ボタン表示=${foot2.fastShown} ラベル=${foot2.label}`);
    await safeEval(page, () => document.getElementById('btn-sea-chart-fasttravel').click());
    await confirmYes(page);
    const home = await waitBoat(page, (b) => !b.active && b.dockStageNo === 0, 90000);
    record(`${tag}-fasttravel-home`, !!home, `帰港後: active=${home?.active} dock=${home?.dockStageNo}`);
    await sleep(1000);
    await shot(page, `${tag}-04-returned-home.png`);

    // 6) 島の海図からステージ8へ直接移動すると、その港から出航する
    await openChart(page);
    await tapChartMarker(page, 'port', 8);
    const foot3 = await chartFooterState(page);
    record(`${tag}-chart-from-island`, foot3.fastShown && !foot3.fastDisabled,
      `ボタン表示=${foot3.fastShown} ラベル=${foot3.label}`);
    await safeEval(page, () => document.getElementById('btn-sea-chart-fasttravel').click());
    await confirmYes(page);
    const arrived8 = await waitBoat(page, (b) => b.active && b.areaId === 3 && b.dockStageNo === 8 && !b.transitioning, 90000);
    record(`${tag}-fasttravel-from-island`, !!arrived8,
      `到着後: area=${arrived8?.areaId} pos=(${arrived8?.x?.toFixed(1)}, ${arrived8?.z?.toFixed(1)}) dock=${arrived8?.dockStageNo}`);
    await sleep(1200);
    const prompt4 = await safeEval(page, () => {
      const y = document.getElementById('btn-generic-confirm-yes');
      return !!y && y.getClientRects().length > 0;
    }).catch(() => false);
    if (prompt4) await confirmNo(page);
    await sleep(500);

    // 7) 未発見の港 (ステージ9: クリア記録が無く発見扱いにならない) は直接移動できない
    await openChart(page);
    await tapChartMarker(page, 'port', 9);
    const foot4 = await chartFooterState(page);
    record(`${tag}-unvisited-no-fasttravel`, !foot4.fastShown && foot4.label.includes('直接移動できない'),
      `ボタン表示=${foot4.fastShown} ラベル=${foot4.label}`);
    await shot(page, `${tag}-05-chart-unvisited.png`);
    await safeEval(page, () => document.getElementById('btn-sea-chart-close').click());
  } catch (e) {
    record(`${tag}-flow`, false, `例外: ${String(e && e.message || e).slice(0, 300)}`);
    await shot(page, `${tag}-99-error.png`).catch(() => {});
  } finally {
    await context.close().catch(() => {});
  }
}

await runFlow({ width: 1280, height: 720 }, 'pc');
await runFlow({ width: 844, height: 390 }, 'phone');

const failed = results.filter(r => !r.ok);
await writeFile(path.join(OUT, 'report.json'), JSON.stringify({ results }, null, 2));
console.log(`\n結果: ${results.length - failed.length}/${results.length} OK`);
await browser.close();
server.close();
process.exit(failed.length ? 1 : 0);
