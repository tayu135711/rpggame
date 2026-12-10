#!/usr/bin/env node
/* =========================================================
   e2e-locked-stage-audit.mjs — 未解放ステージの見せ方の実ブラウザ確認

   未解放状態のセーブ (初期 / ステージ1クリア直後 / 中盤) で
   ステージ選択 (メイン・イベント・試練タブ) とやること帳を開き、
   「未解放ステージは一覧に出ない」「未解放イベントの詳細で敵の正体・
   推奨Lv・風景ジオラマが漏れない」「やること帳でステージ総数と
   未発見の島名が漏れない」を確認する。

   使い方:
     npm run build
     node scripts/e2e-locked-stage-audit.mjs
   出力: e2e-report/locked-stage-audit/ に report.json とスクリーンショット。
   npm test には含めない (ブラウザが必要なため、他の e2e と同じ扱い)。
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'locked-stage-audit');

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
await new Promise(r => server.listen(8949, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/`;

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const results = [];
function record(id, ok, detail) {
  const prev = results.findIndex(r => r.id === id);
  if (prev >= 0) results.splice(prev, 1);
  results.push({ id, ok, detail });
  console.log(`${ok ? '  [OK]  ' : '  [NG]  '} ${id}: ${detail}`);
}
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
const USER_DATA_DIR = path.join(OUT, 'profile');
let browser = null;
let page = null;
const t0log = Date.now();
const progress = (msg) => console.log(`  [${Math.round((Date.now() - t0log) / 1000)}s] ${msg}`);
async function shot(name) {
  try { await page.screenshot({ path: path.join(OUT, name), timeout: 90000 }); }
  catch (e) { console.log(`  [shot失敗] ${name}: ${String(e.message || e).slice(0, 120)}`); }
}
async function launchBrowser() {
  // Service Worker の controllerchange リロードが検証途中で走るとページが
  // 閉じてしまうため、検証では SW を止める (e2e-locked-stage-check と同じ作法)。
  // セーブは同一オリジンの localStorage に残るので、goto し直しで継続できる。
  browser = await chromium.launch({
    headless: !process.env.E2E_HEADED,
    executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
    args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage', '--disable-extensions'],
  });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, serviceWorkers: 'block' });
  page = await context.newPage();
  page.setDefaultTimeout(45000);
  page.on('pageerror', (e) => console.log('  [pageerror]', String(e.message || e).slice(0, 200)));
}
async function ev(fn, arg) {
  let lastErr = null;
  for (let i = 0; i < 3; i++) {
    try {
      return await Promise.race([
        page.evaluate(fn, arg),
        sleep(60000).then(() => { throw new Error('evaluate timeout'); }),
      ]);
    } catch (e) { lastErr = e; await sleep(700); }
  }
  throw lastErr;
}
async function closeLoginBonusIfOpen() {
  const visible = await ev(() => {
    const m = document.getElementById('login-bonus-modal');
    return !!m && (m.classList.contains('show') || getComputedStyle(m).display !== 'none');
  }).catch(() => false);
  if (visible) {
    await ev(() => { const b = document.getElementById('btn-login-bonus-close'); if (b) b.click(); }).catch(() => {});
    await sleep(500);
  }
  return visible;
}
async function waitIslandControllable(timeoutMs = 900000) {
  const t0 = Date.now();
  let iter = 0;
  for (;;) {
    if (Date.now() - t0 > timeoutMs) throw new Error('島で動けるようにならない');
    iter++;
    const s = await ev(() => ({
      cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
      overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
      areaNotice: (() => { const m = document.getElementById('sea-area-notice-modal'); return !!m && m.classList.contains('show'); })(),
      dailyNotice: (() => { const m = document.getElementById('daily-notice-modal'); return !!m && m.classList.contains('show'); })(),
      loginBonus: (() => { const m = document.getElementById('login-bonus-modal'); return !!m && m.classList.contains('show'); })(),
    })).catch(() => null);
    if (!s) { await sleep(1000); continue; }
    if (iter % 5 === 0) progress(`island wait ${iter}: cut=${s.cut} dlg=${s.dlg} island=${s.island} overlay=${s.overlay}`);
    // 会話の選択肢 (3トーン・クイズ) が出ていたら先頭を選ぶ。advanceDialogue だけでは進まない。
    const choiceClicked = await ev(() => {
      const b = document.querySelector('.dialogue-choice-btn, .quiz-option-btn');
      if (b && b.getClientRects().length > 0) { b.click(); return true; }
      return false;
    }).catch(() => false);
    if (choiceClicked) { await sleep(400); continue; }
    if (s.areaNotice) { await ev(() => document.getElementById('btn-sea-area-notice-close')?.click()).catch(() => {}); await sleep(400); continue; }
    if (s.dailyNotice) { await ev(() => document.getElementById('btn-daily-notice-ok')?.click()).catch(() => {}); await sleep(400); continue; }
    if (s.loginBonus) { await closeLoginBonusIfOpen(); continue; }
    // ステージクリア演出・解放演出が出ていたら閉じる (手でクリア記録を足したセーブで出る)
    const celebClosed = await ev(() => {
      for (const id of ['btn-stage-clear-close', 'btn-stage-unlock-reveal-close']) {
        const b = document.getElementById(id);
        if (b && b.getClientRects().length > 0) { b.click(); return true; }
      }
      return false;
    }).catch(() => false);
    if (celebClosed) { await sleep(500); continue; }
    if (s.dlg) {
      await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {});
      await sleep(120);
      continue;
    }
    if (!s.cut && s.island && s.overlay) break;
    await sleep(400);
  }
  await sleep(800);
}
async function openStageSelectViaPort(timeoutMs = 900000) {
  const t0 = Date.now();
  let away = false;
  let iter = 0;
  for (;;) {
    if (Date.now() - t0 > timeoutMs) throw new Error('ステージ選択が開かない');
    iter++;
    const s = await ev(() => {
      const shown = (el) => !!el && getComputedStyle(el).display !== 'none' && el.getClientRects().length > 0;
      const sel = document.getElementById('stage-select-screen');
      return {
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        choice: shown(document.querySelector('.quiz-option-btn, .dialogue-choice-btn')),
        confirmYes: shown(document.getElementById('btn-generic-confirm-yes')),
        selectOpen: (!!sel && sel.style.display === 'block') || shown(sel),
      };
    }).catch(() => null);
    if (iter % 5 === 0) progress(`port wait ${iter}: s=${JSON.stringify(s)}`);
    if (!s) { await sleep(800); continue; }
    if (s.selectOpen) return;
    if (await closeLoginBonusIfOpen()) continue;
    const noticeClosed = await ev(() => {
      const m = document.getElementById('daily-notice-modal');
      if (m && m.classList.contains('show')) {
        const b = document.getElementById('btn-daily-notice-ok');
        if (b) { b.click(); return true; }
      }
      return false;
    }).catch(() => false);
    if (noticeClosed) { await sleep(500); continue; }
    if (s.choice) { await ev(() => document.querySelector('.quiz-option-btn, .dialogue-choice-btn')?.click()).catch(() => {}); await sleep(300); continue; }
    const celebClosed = await ev(() => {
      for (const id of ['btn-stage-clear-close', 'btn-stage-unlock-reveal-close']) {
        const b = document.getElementById(id);
        if (b && b.getClientRects().length > 0) { b.click(); return true; }
      }
      return false;
    }).catch(() => false);
    if (celebClosed) { await sleep(500); continue; }
    if (s.dlg) { await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {}); await sleep(150); continue; }
    if (s.confirmYes) { await ev(() => document.getElementById('btn-generic-confirm-yes').click()).catch(() => {}); await sleep(500); continue; }
    await ev((a) => {
      const p = (typeof islandPlayer !== 'undefined' && islandPlayer) ? islandPlayer : window.islandPlayer;
      if (!p) return;
      let px = -4.8, pz = -11.3;
      const port = (typeof islandPort !== 'undefined' && islandPort) ? islandPort : window.islandPort;
      if (port && typeof port.getWorldPosition === 'function' && typeof THREE !== 'undefined') {
        const v = new THREE.Vector3();
        port.getWorldPosition(v);
        px = v.x; pz = v.z;
      }
      p.position.set(px + (a ? 2.6 : 0), 0, pz + (a ? 2.6 : 0));
    }, away).catch(() => {});
    await ev(() => { const b = document.getElementById('mobile-action'); if (b) b.click(); }).catch(() => {});
    await page.keyboard.press('z').catch(() => {});
    away = !away;
    await sleep(1200);
  }
}
async function tapTitleToMenu() {
  const t0 = Date.now();
  for (;;) {
    const st = await ev(() => {
      const tap = document.getElementById('title-tap-start');
      const menuOpen = document.getElementById('title-screen')?.classList.contains('title-menu-open')
        || document.querySelector('.title-menu-open') !== null;
      return { tapVisible: !!tap && tap.getClientRects().length > 0 && getComputedStyle(tap).display !== 'none', menuOpen };
    }).catch(() => null);
    if (st && st.menuOpen) return;
    if (st && st.tapVisible) await ev(() => document.getElementById('title-tap-start').click()).catch(() => {});
    if (Date.now() - t0 > 120000) return;
    await sleep(800);
  }
}
async function waitTitleButton(id, timeoutMs = 600000) {
  const t0 = Date.now();
  for (;;) {
    const ok = await ev((bid) => { const b = document.getElementById(bid); return !!b && b.getClientRects().length > 0 && getComputedStyle(b).display !== 'none' && !b.disabled; }, id).catch(() => false);
    if (ok) return;
    if (Date.now() - t0 > timeoutMs) throw new Error(`${id} が出ない`);
    await sleep(1000);
  }
}
async function newGameToIsland() {
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await tapTitleToMenu();
  await shot('00-title.png');
  await waitTitleButton('btn-title-new');
  await ev(() => document.getElementById('btn-title-new').click());
  {
    const t0 = Date.now();
    let lastClick = Date.now();
    for (;;) {
      const st = await ev(() => ({
        confirm: window.confirmDialogOpen === true,
        appearance: document.getElementById('appearance-modal')?.classList.contains('show'),
      })).catch(() => null);
      if (st && st.appearance) break;
      if (st && st.confirm) await ev(() => document.getElementById('btn-generic-confirm-yes').click()).catch(() => {});
      else if (Date.now() - lastClick > 15000) {
        lastClick = Date.now();
        await ev(() => { const b = document.getElementById('btn-title-new'); if (b) b.click(); }).catch(() => {});
      }
      if (Date.now() - t0 > 600000) throw new Error('見た目モーダルが開かない');
      await sleep(1000);
    }
  }
  {
    const t0 = Date.now();
    for (;;) {
      const ok = await ev(() => !!document.getElementById('btn-appearance-start')).catch(() => false);
      if (ok) break;
      if (Date.now() - t0 > 300000) throw new Error('見た目の開始ボタンが無い');
      await sleep(1000);
    }
  }
  await shot('00-appearance.png');
  await ev(() => {
    const b = document.getElementById('btn-appearance-start');
    b.scrollIntoView({ block: 'center' });
    b.click();
  });
  await waitIslandControllable();
  await shot('00-island.png');
}
async function continueToIsland() {
  progress('continue: goto');
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 });
  progress('continue: title');
  await tapTitleToMenu();
  await waitTitleButton('btn-title-continue');
  progress('continue: click');
  await ev(() => document.getElementById('btn-title-continue').click());
  await waitIslandControllable();
  await closeLoginBonusIfOpen();
  progress('continue: island ready');
}
async function readMainGrid() {
  return ev(() => [...document.querySelectorAll('#stage-select-grid .stage-list-item .stage-item-text')].map(e => e.textContent.trim()));
}
async function readEventDetail() {
  return ev(() => {
    const t = (id) => document.getElementById(id)?.textContent?.trim() ?? '';
    const preview = document.getElementById('stage-detail-scene-preview');
    const depart = document.getElementById('btn-stage-depart') || [...document.querySelectorAll('button')].find(b => /出発|未解放|お休み/.test(b.textContent || '') && b.closest('#stage-select-screen'));
    return {
      name: t('stage-detail-name'),
      lvBadge: t('stage-detail-lv-badge'),
      monsterLv: t('stage-detail-monsterlv'),
      desc: t('stage-detail-desc'),
      enemyList: document.getElementById('stage-preview-enemy-list')?.textContent?.trim() ?? '',
      mapLabel: t('stage-preview-map-label'),
      previewHasImage: !!preview && preview.classList.contains('has-image'),
      previewBgHasData: !!preview && /data:image/.test(preview.style.background || ''),
      previewLabel: preview?.querySelector('span')?.textContent?.trim() ?? '',
      departText: depart?.textContent?.trim() ?? '',
      departDisabled: depart ? !!depart.disabled : null,
      cards: [...document.querySelectorAll('#stage-select-grid .stage-list-item')].map(c => c.textContent.replace(/\s+/g, ' ').trim()),
    };
  });
}
async function readTodoMainDetail() {
  return ev(() => {
    if (typeof window.openTodoBook === 'function') window.openTodoBook();
    const entries = [...document.querySelectorAll('.todo-entry')];
    const main = entries.find(e => /ステージ\d+へ進む|メインステージを/.test(e.textContent || ''));
    const corridor = entries.find(e => /学びの回廊/.test(e.textContent || ''));
    return {
      main: main ? main.textContent.replace(/\s+/g, ' ').trim() : '',
      corridor: corridor ? corridor.textContent.replace(/\s+/g, ' ').trim() : '',
    };
  });
}
async function closeTodo() {
  await ev(() => {
    const m = document.getElementById('todo-modal');
    if (m) m.style.display = 'none';
    const b = document.getElementById('btn-todo-close');
    if (b) b.click();
  }).catch(() => {});
  await sleep(400);
}
async function closeStageSelect() {
  await ev(() => document.getElementById('btn-stage-select-exit')?.click()).catch(() => {});
  await sleep(600);
  await waitIslandControllable(120000).catch(() => {});
}

const ENEMY_NAMES = ['カビパン海賊', 'カビみかん砲手', '期限切れ缶づめ兵', '期限切れおべんとう兵', 'シュークリームぼうず', 'キャンディツイスト', 'いちごかき氷の精', 'ソフトクリームスライム', 'さけにぎり坊や', 'まぐろ一太刀', 'くるくるクロワッサン', 'メロンパンぼうや'];

try {
  await launchBrowser();
  await newGameToIsland();
  record('boot', true, '新規開始→島に到着');
  // 港のチュートリアルガード (つり場案内まで出発不可) だけを済ませる。
  // ステージ解放状態は初期のままにする。
  await ev(() => {
    storyFlags.seenTakeoIslandTutorial = true;
    storyFlags.metTakeo = true;
    storyFlags.drawnFirstAlly = true;
    storyFlags.seenTakeoBattlePractice = true;
    saveGame(false);
  });
  await sleep(600);
  // ツアーの進行状態はメモリ上にあるため、リロードしてツアーを畳む
  // (drawnFirstAlly 済みなので再開もされない)
  await continueToIsland();

  /* ===== シナリオ1: 初期セーブ ===== */
  await openStageSelectViaPort();
  const grid1 = await readMainGrid();
  record('fresh-main-grid', grid1.length === 1 && /1\. ケーキのしま/.test(grid1[0] || ''),
    `メイン一覧=${JSON.stringify(grid1)}`);
  await shot('01-fresh-main.png');

  await ev(() => document.getElementById('tab-stage-event')?.click());
  await sleep(1200);
  const ev1 = await readEventDetail();
  const cardEnemyLeak = ev1.cards.some(c => ENEMY_NAMES.some(n => c.includes(n)));
  record('fresh-event-cards', ev1.cards.length === 5 && !cardEnemyLeak && ev1.cards.every(c => c.includes('🔒')),
    `カード数=${ev1.cards.length} 敵名漏れ=${cardEnemyLeak} 先頭=${ev1.cards[0] || ''}`);
  record('fresh-event-detail-locked',
    ev1.monsterLv === '？？？' && ev1.mapLabel === '？？？' && ev1.previewLabel.includes('？？？')
    && !/推奨 Lv\.\d/.test(ev1.lvBadge) && !ev1.previewBgHasData && ev1.departDisabled === true
    && !ENEMY_NAMES.some(n => ev1.desc.includes(n)),
    `lvBadge=${ev1.lvBadge} monsterLv=${ev1.monsterLv} desc=${ev1.desc.slice(0, 60)} diorama=${ev1.previewBgHasData} depart=${ev1.departText}/${ev1.departDisabled}`);
  await shot('02-fresh-event.png');

  // 試練タブ: ステージ9未クリアでは開かず理由トースト
  await ev(() => document.getElementById('tab-stage-ex')?.click());
  await sleep(800);
  const exState = await ev(() => {
    const ex = document.getElementById('ex-stage-select-screen');
    const toast = document.getElementById('toast')?.textContent?.trim() || document.querySelector('.toast')?.textContent?.trim() || '';
    return { exOpen: !!ex && getComputedStyle(ex).display !== 'none' && ex.getClientRects().length > 0, toast };
  });
  record('fresh-ex-tab-blocked', !exState.exOpen, `EX画面open=${exState.exOpen} toast=${exState.toast.slice(0, 60)}`);
  await shot('03-fresh-ex-tab.png');
  await closeStageSelect();

  const todo1 = await readTodoMainDetail();
  record('fresh-todo-no-total', !/\/16|\/17/.test(todo1.main) && !/\/\d+ステージ分/.test(todo1.corridor),
    `main=${todo1.main.slice(0, 80)} corridor=${todo1.corridor.slice(0, 60)}`);
  await shot('04-fresh-todo.png');
  await closeTodo();

  /* ===== シナリオ2: ステージ1クリア直後 (ステージ2は解放済み・未発見) ===== */
  await ev(() => {
    openedChestIds.add('stage-cleared:1');
    if (typeof STAGES !== 'undefined') STAGES.forEach(s => { if (s.no <= 2) s.unlocked = true; });
    storyFlags.seenTakeoIslandTutorial = true;
    storyFlags.metTakeo = true;
    saveGame(false);
  });
  await sleep(600);
  await continueToIsland();
  await openStageSelectViaPort();
  const grid2 = await readMainGrid();
  record('s1cleared-main-grid-hides-undiscovered', !grid2.some(t => /わがしのしま|2\./.test(t)),
    `メイン一覧=${JSON.stringify(grid2)}`);
  await shot('05-s1cleared-main.png');
  await closeStageSelect();
  const todo2 = await readTodoMainDetail();
  record('s1cleared-todo-no-name-leak', !todo2.main.includes('わがしのしま') && !/\/16|\/17/.test(todo2.main),
    `main=${todo2.main.slice(0, 100)}`);
  await shot('06-s1cleared-todo.png');
  await closeTodo();

  /* ===== シナリオ3: 中盤 (ステージ4までクリア・港1〜4発見済み、イベントは未解放) ===== */
  await ev(() => {
    for (let n = 1; n <= 4; n++) openedChestIds.add(`stage-cleared:${n}`);
    if (typeof STAGES !== 'undefined') STAGES.forEach(s => { if (s.no <= 5) s.unlocked = true; });
    if (typeof window.markSailPortVisited === 'function') for (const n of [1, 2, 3, 4]) window.markSailPortVisited(n);
    saveGame(false);
  });
  await sleep(600);
  await continueToIsland();
  await openStageSelectViaPort();
  const grid3 = await readMainGrid();
  record('mid-main-grid', grid3.length === 4 && !grid3.some(t => /海の精霊|5\./.test(t)),
    `メイン一覧=${JSON.stringify(grid3)}`);
  await ev(() => document.getElementById('tab-stage-event')?.click());
  await sleep(1200);
  // 104 (解放条件ステージ12) を選んで詳細を見る
  await ev(() => {
    const cards = [...document.querySelectorAll('#stage-select-grid .stage-list-item')];
    const target = cards.find(c => /星くず宇宙ステーション/.test(c.textContent || ''));
    if (target) target.click();
  });
  await sleep(1200);
  const ev3 = await readEventDetail();
  record('mid-event104-detail-locked',
    ev3.monsterLv === '？？？' && !/推奨 Lv\.\d/.test(ev3.lvBadge) && !ev3.previewBgHasData
    && ev3.departDisabled === true && !ENEMY_NAMES.some(n => ev3.desc.includes(n))
    && !/冷凍庫の番人を倒そう。冷凍食材が漂う回廊では/.test(ev3.desc),
    `name=${ev3.name} lvBadge=${ev3.lvBadge} desc=${ev3.desc.slice(0, 80)} diorama=${ev3.previewBgHasData}`);
  await shot('07-mid-event104.png');
  await closeStageSelect();
  const todo3 = await readTodoMainDetail();
  record('mid-todo-no-name-leak', !todo3.main.includes('海の精霊の修行の場') && !/\/16|\/17/.test(todo3.main),
    `main=${todo3.main.slice(0, 100)}`);
  await shot('08-mid-todo.png');
  await closeTodo();
} catch (e) {
  record('fatal', false, String(e && e.message || e).slice(0, 300));
  await shot('99-fatal.png').catch(() => {});
} finally {
  const failed = results.filter(r => !r.ok).length;
  await writeFile(path.join(OUT, 'report.json'), JSON.stringify({ base: BASE, results, failed }, null, 2));
  console.log(`\n結果: ${results.length - failed} passed, ${failed} failed`);
  if (browser) await browser.close().catch(() => {});
  server.close();
  process.exit(failed ? 1 : 0);
}
