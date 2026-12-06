#!/usr/bin/env node
/* =========================================================
   海賊101「影ルート」の実ブラウザ通し確認 (2026/12/06 追加・船バトル撤廃)

   船バトル撤廃後の確認:
     - ステージ選択に船バトルボタンが無い / 詳細の説明が影中心
     - 船バトル用オーバーレイや開始関数が存在しない
     - オアシス到着時点で船長の影が源泉に常駐している
     - 体当たり3回で影を倒すと難破船が現れる
     - 難破船に入り (ステージ101)、フィナーレでクリア加算 (wreckClears) と
       ブルーチーズの精の加入が付く
   使い方:
     npm run build
     node scripts/e2e-pirate-shadow-route.mjs
   出力: e2e-report/pirate-shadow-route/ に report.json とスクリーンショット。
   npm test には含めない (ブラウザが必要なため、他の e2e と同じ扱い)。
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'pirate-shadow-route');

let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch { console.error('playwright-core が見つかりません。'); process.exit(2); }
if (!existsSync(path.join(DIST, 'index.html'))) { console.error('dist/ がありません。先に npm run build を実行してください。'); process.exit(2); }
if (existsSync(path.join(DIST, 'js', 'ship-battle.js'))) { console.error('dist/js/ship-battle.js が残っています。'); process.exit(2); }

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
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const pageErrors = [];
page.on('pageerror', (e) => { pageErrors.push(String(e).slice(0, 200)); console.log('  [pageerror]', String(e).slice(0, 200)); });
const ev = (fn, arg) => page.evaluate(fn, arg);
async function shot(name) {
  // スクリーンショットは記録用。混雑環境でタイムアウトしても確認自体は止めない
  try { await page.screenshot({ path: path.join(OUT, name), timeout: 15000 }); }
  catch (e) { console.log('  [info] screenshot skipped:', name); }
}

async function advanceDialogues(maxRounds = 40) {
  for (let i = 0; i < maxRounds; i++) {
    const open = await ev(() => typeof dialogueOpen !== 'undefined' ? !!dialogueOpen : false).catch(() => false);
    if (!open) return true;
    await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {});
    await sleep(350);
  }
  return false;
}
async function waitFor(fn, timeoutMs, label) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await ev(fn).catch(() => false)) return true;
    await advanceDialogues(2);
    await sleep(600);
  }
  console.log('  [timeout]', label);
  return false;
}
async function waitIslandControllable(timeoutMs = 180000) {
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > timeoutMs) return false;
    const s = await ev(() => ({
      cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
      dlg: typeof dialogueOpen !== 'undefined' ? !!dialogueOpen : false,
      island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
      overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
    })).catch(() => ({ cut: null, dlg: false, island: false, overlay: false }));
    if (s.dlg) {
      await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {});
      await sleep(150);
      continue;
    }
    if (!s.cut && s.island && s.overlay) break;
    await sleep(400);
  }
  await sleep(800);
  return true;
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

try {
  await page.goto(BASE + 'index.html', { waitUntil: 'load', timeout: 120000 });
  await page.waitForSelector('#btn-title-new', { state: 'visible', timeout: 180000 });
  await ev(() => document.getElementById('btn-title-new').click());
  // 起動時点で初期セーブがあると「けして はじめから」の確認が先に出ることがある。
  // 確認を処理しながら、見た目モーダルが出るまで粘る (低FPS環境では遷移が遅い)。
  let appearanceShown = false;
  for (let i = 0; i < 120 && !appearanceShown; i++) {
    const st = await ev(() => ({
      confirm: window.confirmDialogOpen === true,
      appearance: !!document.getElementById('appearance-modal')?.classList.contains('show'),
    })).catch(() => ({ confirm: false, appearance: false }));
    if (st.appearance) { appearanceShown = true; break; }
    if (st.confirm) {
      await ev(() => document.getElementById('btn-generic-confirm-yes')?.click()).catch(() => {});
    }
    await sleep(500);
  }
  if (!appearanceShown) throw new Error('見た目モーダルが出なかった');
  await ev(() => document.getElementById('btn-appearance-start').click());
  const onIsland = await waitIslandControllable();
  record('boot', onIsland, 'タイトル→見た目選択→島へ到達');
  await closeLoginBonusIfOpen();

  // 進行済み状態を仕込む (101解放・全ステージ解放)。航行の発見ゲートは切って従来フローにする。
  await ev(() => {
    if (typeof STAGES !== 'undefined' && Array.isArray(STAGES)) STAGES.forEach(s => { s.unlocked = true; });
    if (typeof openedChestIds !== 'undefined') {
      for (let n = 1; n <= 17; n++) openedChestIds.add(`stage-cleared:${n}`);
      openedChestIds.add('stage6-tide-niche-chest');
      openedChestIds.add('tutorial:village1:done');
    }
    if (typeof window.FEATURE_FLAGS !== 'undefined') window.FEATURE_FLAGS.sailing = false;
    // 島チュートリアルを終えたプレイヤーの状態にする (ツアー中は港から出発できないため)
    if (typeof storyFlags !== 'undefined') {
      storyFlags.seenTakeoIslandTutorial = true;
      storyFlags.metTakeo = true;
      storyFlags.drawnFirstAlly = true;
    }
    if (typeof party !== 'undefined' && party.length === 0 && typeof deserializeMonster === 'function') {
      const t = ENEMY_TYPES.find(x => x && x.name);
      const m = deserializeMonster({ typeName: t.name, hp: 60, maxHp: 60, atk: 12, level: 5, exp: 0, rarity: 3, mp: 30, maxMp: 30, evolved: false, freshnessElapsedMs: 0, equips: { '頭': null, '服': null, '足': null } }, () => null);
      if (m) party.push(m);
    }
  });

  // ステージ選択 (イベントタブ)
  await ev(() => { if (typeof openStageSelectScreen === 'function') openStageSelectScreen(); });
  await sleep(800);
  await ev(() => document.getElementById('tab-stage-event')?.click());
  await sleep(1200);
  const selectInfo = await ev(() => ({
    hasShipBtn: !!document.getElementById('btn-ship-battle'),
    hasOverlay: !!document.getElementById('ship-battle-overlay'),
    hasStartFn: typeof window.startShipBattleEvent101 === 'function',
    desc: document.getElementById('stage-detail-desc')?.textContent || '',
    weekday: typeof getEventWeekdayFromDate === 'function' ? getEventWeekdayFromDate(new Date()) : null,
    open101: typeof isEventStageOpenOnWeekday === 'function' ? isEventStageOpenOnWeekday(101, getEventWeekdayFromDate(new Date())) : null,
  }));
  record('no-ship-button', !selectInfo.hasShipBtn, 'ステージ選択に船バトルボタンが無い');
  record('no-ship-overlay', !selectInfo.hasOverlay && !selectInfo.hasStartFn, '船バトル用オーバーレイ・開始関数が無い');
  record('desc-shadow', selectInfo.desc.includes('船長の影'), `101詳細の説明: ${selectInfo.desc}`);
  console.log('  [info] weekday(Asia/Tokyo)=', selectInfo.weekday, ' 101 open=', selectInfo.open101);
  await shot('01-stage-select-101.png');

  // オアシスへ出発
  await ev(() => document.getElementById('btn-depart')?.click());
  let inGarden = await waitFor(() => typeof currentMapMode !== 'undefined' && currentMapMode === 'eventGarden', 60000, 'eventGarden');
  if (!inGarden) {
    // 出発ガードに引っかかった場合はセットアップ関数を直接呼んで以降を確認する
    console.log('  [info] 出発ボタン経由で入れなかったため setupEventStageGarden を直接呼ぶ');
    await ev(() => { if (typeof window.setupEventStageGarden === 'function') window.setupEventStageGarden(); });
    inGarden = await waitFor(() => typeof currentMapMode !== 'undefined' && currentMapMode === 'eventGarden', 20000, 'eventGarden-direct');
  }
  record('garden', inGarden, '実りのオアシスに到着');
  await advanceDialogues(60);
  await sleep(1000);
  // 「今日の案内」カードが自動表示されていたら閉じる (表示中は背後の操作を受けないため)
  await ev(() => {
    const m = document.getElementById('oasis-guide-modal');
    if (m && (m.classList.contains('show') || getComputedStyle(m).display !== 'none')) {
      document.getElementById('btn-oasis-guide-close')?.click();
    }
  }).catch(() => {});
  await sleep(600);

  const gardenInfo = await ev(() => ({
    bossVisible: typeof eventGardenBoss !== 'undefined' && !!eventGardenBoss && !!eventGardenBoss.visible,
    bossHp: typeof eventGardenBossHp !== 'undefined' ? eventGardenBossHp : null,
    summary: document.querySelector('#event-garden-quest-summary')?.textContent || '',
  }));
  record('shadow-resident', gardenInfo.bossVisible && gardenInfo.bossHp === 3, `到着時点で影が常駐 (visible=${gardenInfo.bossVisible}, hp=${gardenInfo.bossHp})`);
  record('summary-shadow', gardenInfo.summary.includes('船長の影'), `パネル要約: ${gardenInfo.summary}`);
  await shot('02-garden-shadow.png');

  // 体当たり3回: プレイヤーを影の位置へ寄せて当たり判定を踏む
  let cleared = false;
  for (let i = 0; i < 40 && !cleared; i++) {
    await advanceDialogues(3);
    const st = await ev(() => {
      if (typeof eventGardenBoss === 'undefined' || !eventGardenBoss || !player) return null;
      player.position.set(eventGardenBoss.position.x, 0, eventGardenBoss.position.z);
      return { hp: eventGardenBossHp, cleared: getEventGardenSaveState().bossCleared };
    }).catch(() => null);
    if (st && st.cleared) { cleared = true; break; }
    await sleep(1700);
    cleared = await ev(() => getEventGardenSaveState().bossCleared === true).catch(() => false);
  }
  record('shadow-defeated', cleared, '体当たりで船長の影を撃破');
  await advanceDialogues(60);
  const wreckBuilt = await ev(() => typeof eventGardenWreckBuilt !== 'undefined' ? !!eventGardenWreckBuilt : false).catch(() => false);
  record('wreck-appears', wreckBuilt, '難破船が島の奥に出現');
  await shot('03-garden-wreck.png');

  // 難破船へ乗りこむ (近づいてインタラクト→確認ダイアログ)
  await ev(() => { if (player) player.position.set(8.5, 0, -8.5); });
  await sleep(600);
  await page.keyboard.down('z');
  await sleep(150);
  await page.keyboard.up('z');
  await sleep(1200);
  const confirmClicked = await ev(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    const yes = btns.find(b => b.textContent && b.textContent.includes('乗りこむ') && b.offsetParent !== null);
    if (yes) { yes.click(); return true; }
    return false;
  });
  if (!confirmClicked) console.log('  [info] 確認ダイアログの「乗りこむ」が見つからなかった');
  const inWreck = await waitFor(() => typeof currentStageNo !== 'undefined' && currentStageNo === 101 && typeof currentMapMode !== 'undefined' && currentMapMode === 'stage', 45000, 'stage101');
  record('enter-wreck', inWreck, '難破船 (ステージ101) に入った');
  await shot('04-wreck.png');

  if (inWreck) {
    // 難破船の入場会話が開いたままフィナーレを呼ぶと会話が競合するので、先に送り切る
    await advanceDialogues(80);
    const before = await ev(() => getEventGardenSaveState().wreckClears || 0);
    await ev(() => { window.__finaleNext = false; window.runEventWreckFinale(() => { window.__finaleNext = true; }); });
    const finaleDone = await waitFor(() => window.__finaleNext === true, 60000, 'finale');
    const after = await ev(() => {
      // 加入は pendingRecruits に積まれ、戦闘終了時の flush で party/box へ移る (実フローと同じ)
      if (typeof flushPendingRecruits === 'function') flushPendingRecruits();
      return {
        clears: getEventGardenSaveState().wreckClears || 0,
        hasCheese: [...(typeof party !== 'undefined' ? party : []), ...(typeof box !== 'undefined' ? box : [])].some(m => m && m.name === 'ブルーチーズの精'),
      };
    });
    record('finale-clear', finaleDone && after.clears === before + 1, `クリア加算 wreckClears ${before} → ${after.clears}`);
    record('finale-recruit', after.hasCheese, 'ブルーチーズの精が仲間になっている');
  }
  record('no-page-errors', pageErrors.length === 0, pageErrors.length ? pageErrors.join(' | ') : 'ページエラーなし');
} catch (e) {
  record('script-error', false, String(e && e.message || e).slice(0, 300));
} finally {
  const failed = results.filter(r => !r.ok);
  await writeFile(path.join(OUT, 'report.json'), JSON.stringify({ results, pageErrors, failed: failed.length }, null, 2));
  await browser.close();
  server.close();
  console.log(failed.length === 0 ? '\n全項目 OK' : `\n${failed.length} 件 NG`);
  process.exit(failed.length === 0 ? 0 : 1);
}
