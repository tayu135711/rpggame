#!/usr/bin/env node
/* =========================================================
   長時間セッション安定性 (ソーク) 計測 (2026/12/05 追加)

   目的: 「白い画面」問題の残りの切り分けとして、長時間遊び続けると
   メモリやリソースが増え続けないかを実測する。
     ・自動プレイで「島 → ステージ → 戦闘 → 島」の往復、メニュー開閉、
       セーブ/ロードを多数回繰り返す
     ・各サイクル後に GC を強制してから保持量を測る
       (JSヒープ / WebGLコンテキスト / ジオメトリ・テクスチャ・マテリアル
        保持数 / DOM要素数 / イベントリスナ数 / 生存タイマ数 / rAFループ数)
     ・初回だけ増えて頭打ちになるものは正常。反復に比例して増え続ける
       ものだけを「リーク疑い」として報告する
   swiftshader (ソフトウェア描画) 環境のため FPS の絶対値は意味を持たない。
   保持量の推移だけを見る。
   使い方:
     npm run build
     node scripts/soak-test.mjs [--cycles 25] [--out /tmp/soak.json]
   npm test のチェーンには入れない (重いため)。手動実行専用。
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');

const args = process.argv.slice(2);
const argVal = (name, dflt) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : dflt;
};
const CYCLES = Math.max(3, parseInt(argVal('--cycles', '25'), 10) || 25);
const OUT_FILE = argVal('--out', '/tmp/soak-last.json');
const RUN_LABEL = argVal('--label', 'unlabeled'); // 例: before-shadow-map / after-shadow-map
const RETIRE_EARLY = args.includes('--retire-early'); // 戦闘解決ではなく場面遷移と保持量を測る場合
/* 往復するステージ (場面ごとに確保/破棄の経路が違うので複数を回す)。
   ステージ1は入口が「村」で敵が出ないため、戦闘ありサイクルからは外し、
   5サイクルに1回、村の出入りだけの訪問サイクルとして回す。 */
const STAGE_ROTATION = [2, 3, 4];
const VILLAGE_EVERY = 5;

let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch { console.error('playwright-core が見つかりません。'); process.exit(2); }
if (!existsSync(path.join(DIST, 'index.html'))) { console.error('dist/ がありません。先に npm run build を実行してください。'); process.exit(2); }

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.webp': 'image/webp' };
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
const log = (...a) => console.error('[soak]', ...a);

/* 混雑環境ではブラウザ起動自体が180秒を超えることがあるため、長めの
   タイムアウトで数回試す (2026/12/07) */
let browser = null;
for (let attempt = 1; attempt <= 4 && !browser; attempt++) {
  try {
    browser = await chromium.launch({
      headless: true,
      timeout: 420000,
      executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
      args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--enable-precise-memory-info'],
    });
  } catch (e) {
    log(`browser launch failed (attempt ${attempt}): ${String(e).slice(0, 160)}`);
    await sleep(5000);
  }
}
if (!browser) throw new Error('ブラウザを起動できない');
/* Service Worker を止める (e2e-first-five-minutes.mjs と同じ)。
   SW 経由だと後読みスクリプトの読み込み完了 (gameFullyLoaded) が
   環境依存で不安定になり、新規開始の流れ自体が始まらないことがある。 */
const context = await browser.newContext({ viewport: { width: 914, height: 412 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
const page = await context.newPage();
page.on('pageerror', e => console.error('[pageerror]', String(e).slice(0, 200)));

/* ---- 計測用の仕掛け (ページ読み込み前に差し込む) ----
   ・rAF: 実行されたコールバック総数と、自前の計測ループの tick 数を数える。
     (コールバック数 / tick 数 - 1) が「常駐ループ数の目安」になる。
   ・タイマ: setTimeout/setInterval の生存数を数える (付けっぱなし検出)。
   ・WebGL: getContext で作られた webgl コンテキストの生成/喪失数を数える。 */
await page.addInitScript(() => {
  const S = {
    rafExecuted: 0, rafTicks: 0,
    timeouts: new Set(), intervals: new Set(),
    glCreated: 0, glLost: 0,
  };
  window.__soak = S;
  const origRaf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => origRaf((t) => { S.rafExecuted++; return cb(t); });
  const tick = () => { S.rafTicks++; origRaf(tick); };
  origRaf(tick);

  const origST = window.setTimeout.bind(window);
  const origSI = window.setInterval.bind(window);
  const origCT = window.clearTimeout.bind(window);
  const origCI = window.clearInterval.bind(window);
  window.setTimeout = function (cb, ms, ...rest) {
    if (typeof cb !== 'function') return origST(cb, ms, ...rest);
    let id;
    id = origST((...a) => { S.timeouts.delete(id); return cb(...a); }, ms, ...rest);
    S.timeouts.add(id);
    return id;
  };
  window.setInterval = function (cb, ms, ...rest) {
    if (typeof cb !== 'function') return origSI(cb, ms, ...rest);
    const id = origSI(cb, ms, ...rest);
    S.intervals.add(id);
    return id;
  };
  window.clearTimeout = function (id) { S.timeouts.delete(id); S.intervals.delete(id); return origCT(id); };
  window.clearInterval = function (id) { S.timeouts.delete(id); S.intervals.delete(id); return origCI(id); };

  const origGetContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
    const ctx = origGetContext.call(this, type, ...rest);
    if (ctx && typeof type === 'string' && type.indexOf('webgl') === 0) {
      S.glCreated++;
      try { ctx.canvas.addEventListener('webglcontextlost', () => { S.glLost++; }, { once: true }); } catch (e) { /* noop */ }
    }
    return ctx;
  };
});

const cdp = await context.newCDPSession(page);
await cdp.send('HeapProfiler.enable').catch(() => {});
await cdp.send('Performance.enable').catch(() => {});

/* ---- 起動〜島到着 (perf-audit.mjs と同じ手順) ---- */
/* 2026/12/07: 'load' は全リソース完了まで待つため混雑環境で300秒を超えた。
   後段のタイトル到達ポーリングが本当の起動確認なので、DOM構築完了で進める */
await page.goto(BASE + 'index.html', { waitUntil: 'domcontentloaded', timeout: 300000 });
/* 2026/12/07: 新タイトル導線 (タップしてスタート→メニュー) に対応し、
   混雑環境でも進めるようタイムアウトを延ばした */
{
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > 300000) throw new Error('タイトルメニューが開かない');
    const st = await page.evaluate(() => {
      const tap = document.getElementById('title-tap-start');
      return {
        tapVisible: !!tap && tap.getClientRects().length > 0 && getComputedStyle(tap).display !== 'none',
        menuOpen: document.getElementById('title-screen')?.classList.contains('title-menu-open') || document.querySelector('.title-menu-open') !== null,
        newVisible: (() => { const b = document.getElementById('btn-title-new'); return !!b && b.getClientRects().length > 0; })(),
      };
    }).catch(() => null);
    if (st && st.newVisible) break;
    if (st && st.tapVisible && !st.menuOpen) await page.evaluate(() => document.getElementById('title-tap-start')?.click()).catch(() => {});
    await sleep(800);
  }
}
/* 「はじめから」は実クリック優先、混雑で可視判定が通らない場合は
   DOMクリックへフォールバックしながら見た目選択が出るまで繰り返す */
{
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > 300000) throw new Error('「はじめから」を押せない');
    const shown = await page.evaluate(() => {
      const m = document.getElementById('appearance-modal');
      return !!m && (m.classList.contains('show') || m.style.display === 'flex' || m.style.display === 'block');
    }).catch(() => false);
    if (shown) break;
    await page.click('#btn-title-new', { timeout: 15000 }).catch(async () => {
      await page.evaluate(() => document.getElementById('btn-title-new')?.click()).catch(() => {});
    });
    await sleep(1500);
  }
}
/* 見た目選択モーダルが出るまで待つ。後読みスクリプトの読み込み待ち
   (waitForFullGameScripts) を挟むため、環境によっては時間がかかる。
   ここで焦って開始ボタンを空押しすると、タイトル画面が開いたまま
   (titleScreenOpen=true) になり、メインループがタイトル分岐から
   抜けられずフィールドが一切進まなくなるので、必ず状態で待つ。 */
{
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > 420000) throw new Error('見た目選択モーダルが出ない');
    const shown = await page.evaluate(() => {
      const m = document.getElementById('appearance-modal');
      return !!m && (m.classList.contains('show') || m.style.display === 'flex' || m.style.display === 'block');
    });
    if (shown) break;
    await page.evaluate(() => {
      if (typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen) {
        const btns = Array.from(document.querySelectorAll('#confirm-dialog button, .confirm-dialog button'));
        const yes = btns.find(b => /はい|OK|はじめる|すすむ/.test(b.textContent || '')) || btns[0];
        if (yes) yes.click();
      }
    });
    await sleep(500);
  }
}
await sleep(500);
/* 名前必須化後も新規開始できるよう、空なら計測用名前を入れる */
await page.evaluate(() => {
  const input = document.getElementById('appearance-name-input');
  if (input && !input.value) {
    input.value = 'そーく';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }
});
/* 実クリック優先、混雑で可視判定が通らない場合は DOMクリックへ
   フォールバックしながら、タイトルが閉じるまで繰り返す (2026/12/07) */
{
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > 300000) throw new Error('「この見た目ではじめる」を押せない');
    const closed = await page.evaluate(() => typeof titleScreenOpen !== 'undefined' && !titleScreenOpen).catch(() => false);
    if (closed) break;
    await page.click('#btn-appearance-start', { timeout: 15000 }).catch(async () => {
      await page.evaluate(() => document.getElementById('btn-appearance-start')?.click()).catch(() => {});
    });
    await sleep(1500);
  }
}
/* タイトルが実際に閉じる (titleScreenOpen=false) まで待つ。これが本当の開始条件。 */
{
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > 300000) throw new Error('タイトル画面が閉じない (titleScreenOpen が true のまま)');
    const closed = await page.evaluate(() => typeof titleScreenOpen !== 'undefined' && !titleScreenOpen);
    if (closed) break;
    await sleep(500);
  }
}
await sleep(1000);
{
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > 600000) throw new Error('導入が終わらない');
    const s = await page.evaluate(() => ({
      cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : (window.dialogueOpen || false),
      island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
      title: typeof titleScreenOpen !== 'undefined' ? titleScreenOpen : null,
    }));
    if (s.title) throw new Error('導入中にタイトル画面へ戻ってしまった');
    if (s.dlg) { await page.evaluate(() => { const c = document.querySelector('#dialogue-choice-options .dialogue-choice-btn'); if (c && c.getClientRects().length > 0) { c.click(); return; } if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); await sleep(120); continue; }
    if (!s.cut && s.island && Date.now() - t0 > 5000) break;
    await sleep(400);
  }
}
await sleep(1500);
await page.evaluate(() => { if (typeof closeAllVisibleOverlays === 'function') closeAllVisibleOverlays(); });
await sleep(600);

const unlockStages = () => page.evaluate(() => {
  if (typeof STAGES !== 'undefined' && Array.isArray(STAGES)) STAGES.forEach(s => { s.unlocked = true; });
  /* 2026/12/07: 船移動の発見ゲート (未発見ステージは船で到達するまで出発できない) を
     往復計測の前提として全港「発見済み」にする (メニュー出発の経路はそのまま使う) */
  try {
    (0, eval)('if (typeof sailVisitedPorts !== "undefined" && typeof SAIL_PORT_NOS !== "undefined") SAIL_PORT_NOS.forEach(n => sailVisitedPorts.add(n));');
  } catch (e) { /* noop */ }
});
await unlockStages();
/* 以後のロードの復元元になる、素の状態で1回セーブしておく */
await page.evaluate(() => { if (typeof saveGame === 'function') saveGame(false); });
await sleep(400);

/* ---- 計測 ---- */
async function sample(tag) {
  await cdp.send('HeapProfiler.collectGarbage').catch(() => {});
  await sleep(150);
  let cdpMetrics = {};
  try {
    const { metrics } = await cdp.send('Performance.getMetrics');
    for (const m of metrics) cdpMetrics[m.name] = m.value;
  } catch (e) { /* noop */ }
  /* rAF ループ数も含め、ページ側の指標をまとめて取る。
     ループ数は 1.2 秒の窓で「実行コールバック数 / 自前 tick 数 - 1」として推定する。 */
  const pageMetrics = await page.evaluate(() => new Promise((resolve) => {
    const res = {};
    const ev = (expr) => { try { return (0, eval)(expr); } catch (e) { return undefined; } };
    res.heapMB = (performance.memory && performance.memory.usedJSHeapSize)
      ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null;
    let geo = 0, tex = 0, prog = 0, rendOk = 0;
    for (const name of ['renderer', 'islandRenderer', 'battleRenderer']) {
      const r = ev(name);
      if (r && r.info && r.info.memory) {
        rendOk++;
        geo += r.info.memory.geometries || 0;
        tex += r.info.memory.textures || 0;
        prog += r.info.programs ? r.info.programs.length : 0;
      }
    }
    res.renderersSeen = rendOk;
    res.geoTotal = geo; res.texTotal = tex; res.progTotal = prog;
    let objects = 0, meshes = 0;
    const mats = new Set();
    for (const name of ['scene', 'islandScene', 'battleScene']) {
      const sc = ev(name);
      if (sc && sc.traverse) sc.traverse((o) => {
        objects++;
        if (o.isMesh) {
          meshes++;
          if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => mats.add(m));
        }
      });
    }
    res.sceneObjects = objects; res.sceneMeshes = meshes; res.distinctMaterials = mats.size;
    res.domElements = document.getElementsByTagName('*').length;
    res.canvases = document.querySelectorAll('canvas').length;
    const S = window.__soak;
    res.timersLive = S ? (S.timeouts.size + S.intervals.size) : null;
    res.timeoutsLive = S ? S.timeouts.size : null;
    res.intervalsLive = S ? S.intervals.size : null;
    res.glCreated = S ? S.glCreated : null;
    res.glLost = S ? S.glLost : null;
    res.inBattle = typeof window.battleState !== 'undefined' && !!window.battleState;
    try {
      const diag = window.gameRuntime?.getWhiteScreenDiagnostics?.();
      res.diagnosticsSummary = diag?.summary || null;
      res.diagnosticsEvents = diag?.events?.length ?? null;
    } catch (e) { res.diagnosticsSummary = null; res.diagnosticsEvents = null; }
    res.islandShown = document.getElementById('island-overlay')?.style.display !== 'none';
    const S2 = window.__soak;
    if (!S2) { res.rafLoops = null; resolve(res); return; }
    const e0 = S2.rafExecuted, t0 = S2.rafTicks;
    setTimeout(() => {
      const dt = S2.rafTicks - t0;
      /* 自前 tick は元の rAF を直接使うので数に入らない。実行数/tick数 が常駐ループ数そのもの */
      res.rafLoops = dt > 0 ? +((S2.rafExecuted - e0) / dt).toFixed(2) : null;
      resolve(res);
    }, 1200);
  }));
  const s = {
    tag,
    glLive: (typeof pageMetrics.glCreated === 'number' && typeof pageMetrics.glLost === 'number')
      ? pageMetrics.glCreated - pageMetrics.glLost : null,
    heapMB: pageMetrics.heapMB,
    heapCDPMB: cdpMetrics.JSHeapUsedSize ? +(cdpMetrics.JSHeapUsedSize / 1048576).toFixed(1) : null,
    listeners: cdpMetrics.JSEventListeners ?? null,
    domNodesCDP: cdpMetrics.Nodes ?? null,
    ...pageMetrics,
  };
  log(`sample[${tag}] heap=${s.heapMB}MB listeners=${s.listeners} dom=${s.domElements} geo=${s.geoTotal} tex=${s.texTotal} prog=${s.progTotal} mat=${s.distinctMaterials} timers=${s.timersLive} glLive=${s.glLive} (created=${s.glCreated}/lost=${s.glLost}) raf=${s.rafLoops}`);
  return s;
}

/* ---- 運転部品 ---- */
async function clickConfirmYes(patterns) {
  /* 汎用確認ダイアログ (confirm-dialog.ts) の「はい」側は常に
     #btn-generic-confirm-yes (ラベルは呼び出し側で変わる)。まず id で押す。 */
  return page.evaluate((pats) => {
    const yesById = document.getElementById('btn-generic-confirm-yes');
    if (yesById) { yesById.click(); return true; }
    const btns = Array.from(document.querySelectorAll('#generic-confirm-panel button, #confirm-dialog button, .confirm-dialog button'));
    const yes = btns.find(b => pats.some(p => (b.textContent || '').includes(p)));
    if (yes) { yes.click(); return true; }
    return false;
  }, patterns);
}

async function dumpState(tag) {
  const st = await page.evaluate(() => {
    const g = (expr) => { try { return (0, eval)(expr); } catch (e) { return '<err>'; } };
    return {
      islandDisplay: document.getElementById('island-overlay')?.style.display,
      stageSelectDisplay: document.getElementById('stage-select-screen')?.style.display,
      confirmOpen: g('typeof confirmDialogOpen !== "undefined" ? confirmDialogOpen : null'),
      dialogueOpen: g('typeof dialogueOpen !== "undefined" ? dialogueOpen : null'),
      currentStageNo: g('typeof currentStageNo !== "undefined" ? currentStageNo : null'),
      currentMapMode: g('typeof currentMapMode !== "undefined" ? currentMapMode : null'),
      selectedStage: g('typeof selectedStage !== "undefined" && selectedStage ? selectedStage.no : null'),
      departDisabled: document.getElementById('btn-depart')?.disabled,
      tourReady: g('typeof window.isIslandTutorialReadyToDepart === "function" ? window.isIslandTutorialReadyToDepart() : null'),
      tourActive: g('typeof islandTutorialTourActive !== "undefined" ? islandTutorialTourActive : (typeof window.islandTutorialTourActive !== "undefined" ? window.islandTutorialTourActive : null)'),
      enemies: g('typeof enemies !== "undefined" ? enemies.length : null'),
      visibleModals: Array.from(document.querySelectorAll('.modal-overlay, .modal, [id$="-modal"], [id$="-overlay"]'))
        .filter(el => { const cs = getComputedStyle(el); return cs.display !== 'none' && cs.visibility !== 'hidden' && el.offsetParent !== null; })
        .map(el => el.id).slice(0, 12),
    };
  }).catch(e => ({ error: String(e) }));
  log(`state[${tag}]`, JSON.stringify(st));
  return st;
}

async function departToStage(stageNo) {
  /* 島チュートリアルツアーが残っていると出発が止まる (実習バトルを
     リタイアで抜けた場合など)。ソークは長時間プレイの再現が目的なので、
     ツアー状態を完了扱いにしてから出発する (2026/12/08) */
  await page.evaluate(() => {
    try { islandTutorialWaypoints = null; } catch (e) {}
    try { islandTutorialAwaitingDialogue = false; } catch (e) {}
    if (typeof refreshIslandTutorialGuide === 'function') refreshIslandTutorialGuide();
  }).catch(() => {});
  await page.evaluate(() => { if (typeof openStageSelectScreen === 'function') openStageSelectScreen(); });
  await sleep(900);
  const clicked = await page.evaluate((n) => {
    const tiles = Array.from(document.querySelectorAll('#stage-select-grid .stage-list-item'));
    /* 項目の textContent 先頭はチェック欄の番号なので、本文 (.stage-item-text) で照合する */
    const t = tiles.find(el => {
      const txt = (el.querySelector('.stage-item-text')?.textContent || '').trim();
      return txt.startsWith(n + '. ');
    }) || tiles.find(el => new RegExp('(^|\\s)' + n + '\\. ').test(el.textContent || ''));
    if (t) { t.click(); return true; }
    return false;
  }, stageNo);
  if (!clicked) throw new Error(`ステージ${stageNo}のタイルが見つからない`);
  await sleep(700);
  await page.evaluate(() => { const b = document.getElementById('btn-depart'); if (b && !b.disabled) b.click(); });
  const t0 = Date.now();
  let dlgSince = 0;
  let lastDepartClick = Date.now();
  for (;;) {
    if (Date.now() - t0 > 600000) { await dumpState('depart-timeout'); throw new Error(`ステージ${stageNo}への出発が終わらない`); }
    await sleep(500);
    /* 会話が10秒以上続いたら中身を出す (何の会話で詰まっているか分かるように) */
    if (dlgSince && Date.now() - dlgSince > 10000) {
      dlgSince = Date.now();
      const dinfo = await page.evaluate(() => {
        const g = (expr) => { try { return (0, eval)(expr); } catch (e) { return null; } };
        return {
          queueLen: g('typeof dialogueQueue !== "undefined" ? dialogueQueue.length : null'),
          text: (document.getElementById('dialogue-text')?.textContent || '').slice(0, 80),
          name: (document.getElementById('dialogue-name')?.textContent || ''),
          village: g('typeof isCurrentVillage !== "undefined" ? isCurrentVillage : null'),
          stamina: g('typeof stamina !== "undefined" ? stamina : null'),
        };
      }).catch(() => null);
      log('depart: dialogue stuck?', JSON.stringify(dinfo));
    }
    const st = await page.evaluate(() => ({
      island: document.getElementById('island-overlay')?.style.display !== 'none',
      confirm: typeof confirmDialogOpen !== 'undefined' ? confirmDialogOpen : false,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      enemies: typeof enemies !== 'undefined' ? enemies.length : 0,
      stageNo: typeof currentStageNo !== 'undefined' ? currentStageNo : null,
      village: (typeof isCurrentVillage !== 'undefined' ? !!isCurrentVillage : false)
        || (typeof vtActive !== 'undefined' ? !!vtActive : false),
    }));
    if (st.confirm) { dlgSince = 0; await clickConfirmYes(['はい', 'OK', '出発', 'すすむ', 'もどる']); continue; }
    if (st.dlg) {
      if (!dlgSince) dlgSince = Date.now();
      /* 文字送りは1回目の送りで全文表示、2回目で次行へ進むため、
         混雑時でも会話が進むようページ内でまとめて送る (2026/12/07) */
      await page.evaluate(() => {
        /* 会話の選択肢 (3トーン) が出ていたら最初の選択肢を押す。
           advanceDialogue だけでは選択待ちで止まる (2026/12/07) */
        const choice = document.querySelector('#dialogue-choice-options .dialogue-choice-btn');
        if (choice && choice.getClientRects().length > 0) { choice.click(); return; }
        if (typeof window.advanceDialogue !== 'function') return;
        for (let i = 0; i < 30; i++) {
          if (typeof dialogueOpen !== 'undefined' && !dialogueOpen) break;
          const c = document.querySelector('#dialogue-choice-options .dialogue-choice-btn');
          if (c && c.getClientRects().length > 0) { c.click(); break; }
          window.advanceDialogue();
        }
      });
      /* 会話が開いていても、すでに目的地の村/フィールドに着いているなら完了として扱う */
      if (!st.island && st.stageNo === stageNo && (st.enemies > 0 || st.village)) break;
      continue;
    }
    dlgSince = 0;
    if (!st.island && st.stageNo === stageNo && (st.enemies > 0 || st.village)) break;
    /* 出発ボタンが一回で通らないことがある (胃袋が空で非常食の会話が挟まる等、
       ゲーム側の仕様で「もう一度押す」前提の分岐)。ステージ選択が開いたまま
       進んでいなければ、数秒おきに出発を押し直す。 */
    if (Date.now() - lastDepartClick > 6000) {
      lastDepartClick = Date.now();
      await page.evaluate((n) => {
        /* ツアー状態が復活していたら再度完了扱いにし、ステージ選択も開き直す */
        try { islandTutorialWaypoints = null; } catch (e) {}
        try { islandTutorialAwaitingDialogue = false; } catch (e) {}
        const ss = document.getElementById('stage-select-screen');
        if ((!ss || ss.style.display === 'none') && typeof openStageSelectScreen === 'function') openStageSelectScreen();
        const sel = (0, eval)('typeof selectedStage !== "undefined" ? selectedStage : null');
        if (!sel || sel.no !== n) {
          const tiles = Array.from(document.querySelectorAll('#stage-select-grid .stage-list-item'));
          const t = tiles.find(el => (el.querySelector('.stage-item-text')?.textContent || '').trim().startsWith(n + '. '));
          if (t) t.click();
        }
        const b = document.getElementById('btn-depart');
        if (b && !b.disabled) b.click();
      }, stageNo);
    }
  }
  await sleep(1200);
}

/* 村の入口ゲート (bossGate) までプレイヤーを寄せ、確認に「はい」で答えて
   ダンジョン階層へ進む。敵が湧いたら完了。ステージ1の村はチュートリアルで
   ゲートが塞がっているので、この関数はステージ1には使わない。 */
async function enterDungeonViaGate(stageNo) {
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > 300000) { await dumpState('gate-timeout'); throw new Error(`ステージ${stageNo}のダンジョンへ入れない`); }
    const st = await page.evaluate(() => {
      const g = (expr) => { try { return (0, eval)(expr); } catch (e) { return null; } };
      const gate = g('typeof bossGate !== "undefined" ? bossGate : null');
      const player = g('typeof player !== "undefined" ? player : null');
      if (gate && player && gate.x !== null && gate.z !== null) {
        /* promptAnswered が立つとゲートから離れるまで再提示されないため、
           毎回リセットしてから寄る (2026/12/08) */
        gate.promptAnswered = false;
        gate.promptOpen = false;
        player.position.set(gate.x, 0, gate.z);
        // 現行仕様ではステージ2等で前提イベント完了までゲート確認が出ない。
        // ソークは場面遷移と保持量の計測が目的なので、確認表示だけ直接出す。
        if (typeof showGateConfirm === 'function' && !(typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen)) showGateConfirm();
      }
      return {
        confirm: typeof confirmDialogOpen !== 'undefined' ? confirmDialogOpen : false,
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        enemies: typeof enemies !== 'undefined' ? enemies.length : 0,
        village: (typeof isCurrentVillage !== 'undefined' ? !!isCurrentVillage : false),
        hasGate: !!gate,
      };
    });
    if (st.enemies > 0 && !st.village) break;
    if (st.confirm) { await clickConfirmYes(['はい', 'すすむ', 'OK']); await sleep(600); continue; }
    if (st.dlg) { await page.evaluate(() => { const c = document.querySelector('#dialogue-choice-options .dialogue-choice-btn'); if (c && c.getClientRects().length > 0) { c.click(); return; } if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); await sleep(200); continue; }
    await sleep(500);
  }
  await sleep(1000);
}

async function runBattle() {
  await page.evaluate(() => {
    if (typeof window.storyFlags !== 'undefined') window.storyFlags.seenTakeoBattlePractice = true;
  });
  await page.evaluate(() => {
    if (typeof enemies !== 'undefined' && enemies.length && typeof startBattle === 'function') {
      const e = enemies.find(x => x && !x.isBoss) || enemies[0];
      /* 戦闘後の復帰位置がゲート近くだと、終了直後にゲート確認が開いてしまう。
         敵のそば (ゲートから離れた場所) へ寄ってから戦闘に入る。 */
      const p = (typeof player !== 'undefined') ? player : null;
      if (p && e && e.mesh) p.position.set(e.mesh.position.x + 2.5, 0, e.mesh.position.z + 2.5);
      startBattle(e);
    }
  });
  /* 戦闘が実際に始まるまで待つ */
  for (let i = 0; i < 40; i++) {
    const inB = await page.evaluate(() => typeof window.battleState !== 'undefined' && !!window.battleState);
    if (inB) break;
    await sleep(500);
  }
  await sleep(1500);
  /* 実習は計測対象ではないため終えた扱いにし、通常コマンドで戦う */
  await page.evaluate(() => {
    try { (0, eval)('battleTutorialPracticeActive = false;'); } catch (e) {}
    const hint = document.getElementById('battle-tutorial-hint');
    if (hint) hint.style.display = 'none';
    try { if (typeof setActionButtons === 'function') setActionButtons(true); } catch (e) {}
  });
  /* 味方を強くして短い戦闘にする (この場限りのメモリ上の変更。セーブは戦闘前に済ませてある)。
     実習中は敵が倒れない作りでラウンドが長引くため、HPも大きくして全滅で流れが
     壊れないようにする。getAllFighters は味方だけを返す (party.ts)。 */
  await page.evaluate(() => {
    if (typeof window.getAllFighters === 'function') {
      window.getAllFighters().forEach((f) => {
        if (f && !f.isEnemy) { f.atk = Math.max(f.atk || 0, 300); f.maxHp = Math.max(f.maxHp || 0, 9999); f.hp = f.maxHp; }
      });
    }
  });
  if (RETIRE_EARLY) {
    await page.evaluate(() => { if (typeof openRetireConfirmDialog === 'function') openRetireConfirmDialog(); });
    await sleep(700);
    await clickConfirmYes(['もどる', 'はい']);
    await sleep(2500);
    return 'retired-early';
  }
  /* 戦闘メニューの開閉を1回 */
  await page.evaluate(() => {
    if (typeof openBattleMenu === 'function') openBattleMenu();
  });
  await sleep(400);
  await page.evaluate(() => {
    if (typeof closeBattleMenu === 'function') closeBattleMenu();
  });
  const t0 = Date.now();
  let lastLogAt = 0;
  for (;;) {
    if (Date.now() - lastLogAt > 15000) {
      lastLogAt = Date.now();
      const dbg = await page.evaluate(() => {
        const g = (expr) => { try { return (0, eval)(expr); } catch (e) { return null; } };
        const atk = document.getElementById('btn-normal-atk');
        const overlay = document.getElementById('battle-overlay');
        return {
          inBattle: typeof window.battleState !== 'undefined' && !!window.battleState,
          resolving: g('typeof window.isBattleResolving !== "undefined" ? window.isBattleResolving : null'),
          atk: atk ? { disabled: atk.disabled, display: atk.style.display, offsetParent: !!atk.offsetParent } : null,
          overlayDisplay: overlay?.style.display,
          dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : null,
          confirm: typeof confirmDialogOpen !== 'undefined' ? confirmDialogOpen : null,
          fighters: g('typeof window.getAllFighters === "function" ? window.getAllFighters().map(f => ({ n: f.name, hp: f.hp, e: !!f.isEnemy })) : null'),
          confirmMsg: (document.getElementById('generic-confirm-message')?.textContent || '').slice(0, 60) || null,
          tutorialHint: (() => { const h = document.getElementById('battle-tutorial-hint'); return h ? { display: h.style.display, text: (h.textContent || '').slice(0, 60) } : null; })(),
        };
      }).catch(e => ({ error: String(e) }));
      log('battle state', JSON.stringify(dbg));
    }
    if (Date.now() - t0 > 240000) {
      log('battle timeout -> retire');
      await dumpState('battle-timeout');
      await page.evaluate(() => { if (typeof openRetireConfirmDialog === 'function') openRetireConfirmDialog(); });
      await sleep(600);
      await clickConfirmYes(['もどる']);
      await sleep(2500);
      return 'retired';
    }
    const st = await page.evaluate(() => {
      const g = (expr) => { try { return (0, eval)(expr); } catch (e) { return null; } };
      /* パネル類は position:fixed のものがあり offsetParent が null になるため、
         computed style だけで判定する (閉じているものは display:none のはず) */
      const shown = (id) => { const m = document.getElementById(id); if (!m) return false; const cs = getComputedStyle(m); return cs.display !== 'none' && cs.visibility !== 'hidden'; };
      const btn = (id) => document.getElementById(id);
      const hint = document.getElementById('battle-tutorial-hint');
      return {
        inBattle: typeof window.battleState !== 'undefined' && !!window.battleState,
        victory: shown('battle-victory-modal'),
        evolution: shown('evolution-modal'),
        dexPop: shown('dex-new-registration'),
        skillPanel: shown('skill-panel'),
        itemPanel: shown('item-panel'),
        drawOverlay: shown('finisher-draw-overlay'),
        hintText: (hint && hint.style.display !== 'none') ? (hint.textContent || '') : '',
        practice: g('typeof battleTutorialPracticeActive !== "undefined" ? battleTutorialPracticeActive : null'),
        practiceStep: g('typeof battleTutorialStepIndex !== "undefined" ? battleTutorialStepIndex : null'),
        atkReady: (() => { const b = btn('btn-normal-atk'); return !!b && !b.disabled && b.offsetParent !== null; })(),
        skillUseReady: (() => { const b = btn('btn-skill-use'); return !!b && !b.disabled; })(),
        finisherReady: (() => { const b = btn('btn-nutrition-all-out'); return !!b && !b.disabled && b.offsetParent !== null; })(),
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        confirm: typeof confirmDialogOpen !== 'undefined' ? confirmDialogOpen : false,
      };
    });
    /* 戦闘終了直後に確認ダイアログが出ていることがある。
       ゲート系の確認 (〜へ すすみますか？) は階層移動が目的ではないので「いいえ」、
       それ以外は「はい」で進めてから終了判定をする。 */
    if (st.confirm) {
      const msg = await page.evaluate(() => document.getElementById('generic-confirm-message')?.textContent || '');
      if (/すすみますか/.test(msg) && !st.inBattle) {
        await page.evaluate(() => document.getElementById('btn-generic-confirm-no')?.click());
      } else {
        await clickConfirmYes(['はい', 'OK', 'もどる', 'すすむ']);
      }
      await sleep(900);
      continue;
    }
    if (!st.inBattle && !st.victory && !st.evolution) {
      /* 図鑑登録ポップが残っていたら閉じてから終わる */
      if (st.dexPop) {
        await page.evaluate(() => {
          const m = document.getElementById('dex-new-registration');
          const b = m && m.querySelector('button');
          if (b) b.click();
        });
        await sleep(600);
        continue;
      }
      return 'won';
    }
    if (st.victory) {
      await page.evaluate(() => document.getElementById('btn-battle-victory-close')?.click());
      await sleep(800);
      continue;
    }
    if (st.evolution) {
      await page.evaluate(() => document.getElementById('btn-evolution-close')?.click());
      await sleep(800);
      continue;
    }
    if (st.dlg) {
      await page.evaluate(() => { const c = document.querySelector('#dialogue-choice-options .dialogue-choice-btn'); if (c && c.getClientRects().length > 0) { c.click(); return; } if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
      await sleep(200);
      continue;
    }
    if (st.drawOverlay) { await sleep(600); continue; }
    /* とくぎパネルが開いていたら「つかう」で確定 (ダメなら閉じる) */
    if (st.skillPanel) {
      await page.evaluate((useReady) => {
        if (useReady) document.getElementById('btn-skill-use')?.click();
        else document.getElementById('btn-skill-close')?.click();
      }, st.skillUseReady);
      await sleep(700);
      continue;
    }
    /* アイテムパネルが開いていたら先頭のアイテムを使う (無ければ閉じて攻撃へ) */
    if (st.itemPanel) {
      const used = await page.evaluate(() => {
        const list = document.getElementById('item-panel-list');
        const b = list && Array.from(list.querySelectorAll('button')).find(x => !x.disabled);
        if (b) { b.click(); return true; }
        document.getElementById('btn-item-close')?.click();
        return false;
      });
      await sleep(used ? 900 : 400);
      continue;
    }
    /* 栄養の誘導実習: 特殊必殺技ボタンを押す */
    if (st.hintText.includes('特殊必殺技') && st.finisherReady) {
      await page.evaluate(() => document.getElementById('btn-nutrition-all-out')?.click());
      await sleep(900);
      continue;
    }
    /* 基本実習: ステップ対象のボタンを押す (こうげき→とくぎ→アイテム→ぼうぎょ) */
    if (st.practice && typeof st.practiceStep === 'number') {
      const sel = ['#btn-normal-atk', '#btn-skill', '#btn-item', '#btn-defend'][st.practiceStep];
      if (sel) {
        const clicked = await page.evaluate((s) => {
          const b = document.querySelector(s);
          if (b && !b.disabled) { b.click(); return true; }
          return false;
        }, sel);
        await sleep(clicked ? 800 : 400);
        continue;
      }
    }
    if (st.atkReady) {
      await page.evaluate(() => document.getElementById('btn-normal-atk')?.click());
      await sleep(700);
      continue;
    }
    await sleep(400);
  }
}

async function backToIsland() {
  /* 既に別の確認ダイアログが開いていたら、先にそれを片付けてからリタイア確認を開く
     (開いたまま呼ぶと確認が競合して帰島できないことがあった) */
  for (let k = 0; k < 3; k++) {
    const already = await page.evaluate(() => typeof confirmDialogOpen !== 'undefined' ? confirmDialogOpen : false);
    if (!already) break;
    await clickConfirmYes(['はい', 'OK', 'もどる', 'すすむ']);
    await sleep(900);
  }
  const opened = await page.evaluate(() => {
    if (typeof openRetireConfirmDialog === 'function') { openRetireConfirmDialog(); return true; }
    return false;
  });
  await sleep(700);
  const confirmSeen = await page.evaluate(() => typeof confirmDialogOpen !== 'undefined' ? confirmDialogOpen : null);
  log(`backToIsland: retireFn=${opened} confirmOpen=${confirmSeen}`);
  if (!confirmSeen) {
    /* リタイア確認が開かなかった場合は、理由を残してから直接の帰島関数で代替する */
    await dumpState('retire-not-opened');
    await page.evaluate(() => { if (typeof openIslandOverlay === 'function') openIslandOverlay(); });
    await sleep(1000);
  } else {
    await clickConfirmYes(['もどる']);
  }
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > 60000) { await dumpState('back-timeout'); throw new Error('島へ戻れない'); }
    await sleep(500);
    const st = await page.evaluate(() => ({
      island: document.getElementById('island-overlay')?.style.display !== 'none',
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
    }));
    /* 島が見えていれば帰島完了。島側で会話が開いていても (ツアー等) 完了として扱う */
    if (st.island) break;
    if (st.dlg) { await page.evaluate(() => { const c = document.querySelector('#dialogue-choice-options .dialogue-choice-btn'); if (c && c.getClientRects().length > 0) { c.click(); return; } if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); continue; }
  }
  await sleep(1000);
  await page.evaluate(() => { if (typeof closeAllVisibleOverlays === 'function') closeAllVisibleOverlays(); });
  await sleep(500);
}

/* ---- 本編: サイクル反復 ---- */
const samples = [];
samples.push(await sample('baseline'));
const battleResults = [];
for (let i = 1; i <= CYCLES; i++) {
  const stageNo = STAGE_ROTATION[(i - 1) % STAGE_ROTATION.length];
  log(`cycle ${i}/${CYCLES} stage=${stageNo}`);
  /* 島: セーブ/ロード (ロードで状態を素に戻してからセーブし直す。戦闘での強化が保存されない順序) */
  await page.evaluate(() => {
    if (typeof loadGame === 'function') loadGame(false);
  });
  await sleep(800);
  await page.evaluate(() => { if (typeof closeAllVisibleOverlays === 'function') closeAllVisibleOverlays(); });
  await unlockStages();
  /* 胃袋 (stamina) が空だと出発できず、非常食にもクールダウンがあるため、
     プレイヤーが普通に食べながら遊ぶ状態に寄せて満タンにしておく (メモリ上のみ) */
  await page.evaluate(() => {
    try { (0, eval)('if (typeof stamina !== "undefined" && typeof MAX_STAMINA !== "undefined") stamina = MAX_STAMINA;'); } catch (e) { /* noop */ }
  });
  await page.evaluate(() => { if (typeof saveGame === 'function') saveGame(false); });
  await sleep(300);
  if (i === 1) await dumpState('after-load');
  /* 島: メニュー開閉 (図鑑) */
  await page.evaluate(() => { if (typeof openDexModal === 'function') openDexModal(); });
  await sleep(500);
  await page.evaluate(() => { if (typeof closeDexModal === 'function') closeDexModal(); });
  await sleep(300);
  /* 出発 → 戦闘 → 帰島 (VILLAGE_EVERY 回に1回はステージ1の村訪問のみ) */
  if (i % VILLAGE_EVERY === 0) {
    await departToStage(1);
    await sleep(1500);
    battleResults.push('village-visit');
  } else {
    await departToStage(stageNo);
    await enterDungeonViaGate(stageNo);
    battleResults.push(await runBattle());
  }
  await backToIsland();
  samples.push(await sample(`cycle${i}`));
  /* 2026/12/07: 途中で止まっても計測が残るよう、サイクルごとに書き出す */
  await writeFile(OUT_FILE, JSON.stringify({ label: RUN_LABEL, cycles: CYCLES, stageRotation: STAGE_ROTATION, battleResults, samples, partial: i < CYCLES }, null, 2)).catch(() => {});
}

/* ---- 判定 ---- */
const METRICS = [
  { key: 'heapMB', label: 'JSヒープ (MB)', kind: 'heap' },
  { key: 'listeners', label: 'イベントリスナ数 (CDP)', kind: 'count', tol: 5 },
  /* DOMは初回オープン時の遅延構築 (ステージ選択・図鑑・各種パネル) で序盤に数十個増え、
     その後は ±10 程度で振動して頭打ちになるのが実測上の正常形 (2026/12/05 の2ランで確認)。
     tol を 5 のままにすると中央値ウィンドウの取り方で誤検知するため 60 に置く。
     判定は delta>tol かつ 増加ステップ比率>=0.6 の AND なので、単調増加型の本物の
     リーク (例: +3/サイクルが続く) は比率側で引き続き検出できる。 */
  { key: 'domElements', label: 'DOM要素数', kind: 'count', tol: 60 },
  { key: 'geoTotal', label: 'ジオメトリ保持数 (3レンダラー合計)', kind: 'count', tol: 3 },
  { key: 'texTotal', label: 'テクスチャ保持数 (3レンダラー合計)', kind: 'count', tol: 2 },
  { key: 'progTotal', label: 'シェーダプログラム数', kind: 'count', tol: 1 },
  { key: 'distinctMaterials', label: 'マテリアル種類数 (全シーン走査)', kind: 'count', tol: 3 },
  { key: 'sceneObjects', label: 'シーン内オブジェクト数', kind: 'count', tol: 10 },
  { key: 'timersLive', label: '生存タイマ数 (timeout+interval)', kind: 'count', tol: 3 },
  { key: 'intervalsLive', label: '生存interval数', kind: 'count', tol: 1 },
  { key: 'glLive', label: 'WebGLコンテキスト生存数 (生成-喪失)', kind: 'count', tol: 0 },
  { key: 'canvases', label: 'canvas要素数', kind: 'count', tol: 0 },
  { key: 'rafLoops', label: 'rAF常駐ループ数の目安', kind: 'count', tol: 1 },
];
const median = (arr) => {
  const a = arr.filter(v => typeof v === 'number').slice().sort((x, y) => x - y);
  if (!a.length) return null;
  return a[Math.floor(a.length / 2)];
};
const analysis = [];
/* ウォームアップ (baseline + 最初の2サイクル) を除いた系列で判定する */
const kept = samples.slice(3);
for (const m of METRICS) {
  const series = kept.map(s => s[m.key]).filter(v => typeof v === 'number');
  if (series.length < 4) { analysis.push({ ...m, verdict: '計測不足', series }); continue; }
  const first = median(series.slice(0, 3));
  const last = median(series.slice(-3));
  let increases = 0, steps = 0;
  for (let i = 1; i < series.length; i++) { steps++; if (series[i] > series[i - 1]) increases++; }
  const delta = +(last - first).toFixed(2);
  let leak = false;
  if (m.kind === 'heap') leak = delta > Math.max(5, first * 0.10) && increases / steps >= 0.6;
  else leak = delta > (m.tol ?? 3) && increases / steps >= 0.6;
  analysis.push({
    key: m.key, label: m.label, first, last, delta,
    increaseRatio: +(increases / steps).toFixed(2),
    verdict: leak ? '増加し続けた (リーク疑い)' : '頭打ち',
    series,
  });
}

const diagnostics = await page.evaluate(() => {
  try { return window.gameRuntime?.getWhiteScreenDiagnostics?.() || null; } catch (e) { return null; }
}).catch(() => null);
const firstSample = samples[0] || {};
const lastSample = samples[samples.length - 1] || {};
const transitionSummary = {
  label: RUN_LABEL,
  cycles: CYCLES,
  // 1サイクルは島→ステージ→戦闘/村→島の往復。診断ログ側の実測遷移数も併記する。
  plannedRoundTrips: CYCLES,
  diagnosticsSceneTransitions: diagnostics?.summary?.sceneTransitionCount ?? null,
  contextLostCount: diagnostics?.summary?.contextLostCount ?? null,
  contextRestoredCount: diagnostics?.summary?.contextRestoredCount ?? null,
  heapFirstMB: firstSample.heapMB ?? null,
  heapLastMB: lastSample.heapMB ?? null,
  heapDeltaMB: typeof firstSample.heapMB === 'number' && typeof lastSample.heapMB === 'number'
    ? +(lastSample.heapMB - firstSample.heapMB).toFixed(1) : null,
  diagnosticsMemoryFirstMB: diagnostics?.summary?.firstMemoryMB ?? null,
  diagnosticsMemoryLastMB: diagnostics?.summary?.lastMemoryMB ?? null,
  diagnosticsMemoryDeltaMB: diagnostics?.summary?.memoryDeltaMB ?? null,
  diagnosticsMemoryMaxMB: diagnostics?.summary?.maxMemoryMB ?? null,
  note: '自動テストの結果だけでスマホの context-lost が直ったとは断定しない。影マップ修正の前後は --label を変えて同じ cycles で比べる。',
};
log('transitionSummary', JSON.stringify(transitionSummary));
const report = {
  label: RUN_LABEL,
  transitionSummary,
  diagnostics,
  cycles: CYCLES,
  stageRotation: STAGE_ROTATION,
  battleResults,
  samples,
  analysis,
  leaks: analysis.filter(a => a.verdict.startsWith('増加')),
};
await writeFile(OUT_FILE, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
log(`done. leaks=${report.leaks.length} -> ${OUT_FILE}`);
await browser.close();
server.close();
process.exit(report.leaks.length ? 1 : 0);
