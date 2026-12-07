#!/usr/bin/env node
/* =========================================================
   実りのオアシス完全削除の確認 (2026/12/07 ユーザー決定)

   実ブラウザで次を確認する:
   1. ステージ選択のイベントタブに101〜104があり、オアシス(99)の
      カード・文言がどこにも無い
   2. 本拠地の島に旅のひろい屋が戻っている
   3. 海図・港一覧に99が無い (SAIL_PORT_NOS)
   4. 海域3の敵船戦でカビ系が出て、捕獲ボタンが捕獲不可表示になる
   5. 旧セーブ項目 (piratesDefeated 等) を含む進行復元で壊れない

   使い方:
     npm run build
     node scripts/e2e-oasis-removed-check.mjs
   出力: e2e-report/oasis-removed/ に report.json と写真。
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'oasis-removed');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  } catch { res.writeHead(404).end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const PORT = server.address().port;
await mkdir(OUT, { recursive: true });

const results = [];
async function shot(page, file) {
  try { await page.screenshot({ path: file, timeout: 20000 }); console.log('[shot]', path.basename(file)); }
  catch (e) { console.log('[shot skip]', path.basename(file), String(e.message || e).slice(0, 60)); }
}
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail });
  console.log(`  [${ok ? 'PASS' : 'FAIL'}] ${name}${detail ? ` :: ${detail}` : ''}`);
}

const browser = await chromium.launch({
  executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'],
});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, serviceWorkers: 'block' });
const page = await ctx.newPage();
page.setDefaultTimeout(60000);
await page.route('**/*.mp3', (route) => route.abort());
page.on('pageerror', (e) => console.log('  [pageerror]', String(e).slice(0, 200)));

async function ev(fn, arg) {
  let lastErr;
  for (let i = 0; i < 3; i++) {
    try { return await page.evaluate(fn, arg); }
    catch (e) {
      lastErr = e;
      if (!/Execution context was destroyed|Target closed|navigation/i.test(String(e && e.message || e))) throw e;
      await sleep(800);
    }
  }
  throw lastErr;
}

async function waitIslandControllable(timeoutMs = 300000) {
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > timeoutMs) throw new Error('島で動けるようにならない');
    const s = await ev(() => ({
      cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
      overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
    }));
    if (s.dlg) {
      await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
      await sleep(120);
      continue;
    }
    if (!s.cut && s.island && s.overlay) break;
    await sleep(400);
  }
  await sleep(800);
}

try {
  await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'commit', timeout: 300000 }).catch((e) => console.log('[goto timeout 続行]', String(e.message || e).slice(0, 80)));

  /* ===== 新規開始 → 島 ===== */
  for (let i = 0; i < 120; i++) {
    const ready = await ev(() => {
      const b = document.getElementById('btn-title-new');
      const t = document.getElementById('title-screen');
      return !!b && !!t && getComputedStyle(t).display !== 'none' && b.getClientRects().length > 0;
    }).catch(() => false);
    if (ready) break;
    await sleep(1000);
  }
  await ev(() => document.getElementById('btn-title-new').click());
  for (let i = 0; i < 30; i++) {
    const st = await ev(() => ({
      confirm: window.confirmDialogOpen === true,
      appearance: document.getElementById('appearance-modal')?.classList.contains('show'),
    }));
    if (st.appearance) break;
    if (st.confirm) { await ev(() => document.getElementById('btn-generic-confirm-yes').click()); break; }
    await sleep(500);
  }
  for (let i = 0; i < 60; i++) {
    const ready = await ev(() => {
      const b = document.getElementById('btn-appearance-start');
      return !!b && b.getClientRects().length > 0;
    }).catch(() => false);
    if (ready) break;
    await sleep(1000);
  }
  await ev(() => document.getElementById('btn-appearance-start').click());
  // ゲームが実際に始まったこと(titleScreenOpen=false)を確認する。
  // タイトル背景の島でも overlay/player は見えるため、そちらでは判定しない。
  // 始まっていなければ、見た目選択が開いている間は開始ボタンを押し直す。
  for (let i = 0; i < 120; i++) {
    const started = await ev(() => typeof titleScreenOpen !== 'undefined' && titleScreenOpen === false).catch(() => false);
    if (started) break;
    const modalShown = await ev(() => document.getElementById('appearance-modal')?.classList.contains('show')).catch(() => false);
    if (modalShown) await ev(() => document.getElementById('btn-appearance-start').click()).catch(() => {});
    await sleep(1000);
  }
  await waitIslandControllable();
  await ev(() => { const b = document.getElementById('btn-login-bonus-close'); if (b) b.click(); });
  await sleep(500);
  console.log('[ok] 島に到着');

  /* ===== 進行を仕込む: ステージ1〜12クリア・旧オアシス項目入り ===== */
  const injected = await ev(() => {
    storyFlags.seenTakeoIslandTutorial = true;
    storyFlags.metTakeo = true;
    storyFlags.drawnFirstAlly = true;
    for (let n = 1; n <= 12; n++) openedChestIds.add(`stage-cleared:${n}`);
    if (typeof party !== 'undefined' && party.length === 0 && typeof deserializeMonster === 'function') {
      const t = ENEMY_TYPES.find((x) => x && x.name);
      const m = deserializeMonster({ typeName: t.name, hp: 400, maxHp: 400, atk: 60, level: 50, exp: 0, rarity: 3, mp: 80, maxMp: 80, evolved: false, freshnessElapsedMs: 0, equips: { '頭': null, '服': null, '足': null } }, () => null);
      if (m) party.push(m);
    }
    // 旧セーブ互換: 削除済み項目 (piratesDefeated 等) を含めて復元しても壊れない
    window.restoreEventGardenSaveState({
      bossCleared: true, wreckClears: 1,
      piratesDefeated: 8, claimedMilestones: [8], dailyDate: '2026-12-06', dailyDefeats: 3, dailyGoalClaimed: true,
    });
    const st = window.getEventGardenSaveState();
    saveGame(false);
    return { wreckClears: st.wreckClears, bossCleared: st.bossCleared, hasPirates: 'piratesDefeated' in st };
  });
  check('旧セーブ項目入りでも進行復元が壊れない', injected.wreckClears === 1 && injected.bossCleared === true, JSON.stringify(injected));

  /* ===== 島: 旅のひろい屋が戻っている ===== */
  const forage = await ev(() => ({
    visible: !!(window.forageNpc && window.forageNpc.visible),
    talkFn: typeof window.talkToForageNpc === 'function',
  }));
  check('旅のひろい屋が本拠地の島に戻っている', forage.visible && forage.talkFn, JSON.stringify(forage));
  await ev(() => {
    const p = window.islandPlayer || islandPlayer;
    if (p && window.FORAGE_NPC_POS) p.position.set(window.FORAGE_NPC_POS.x + 2.2, 0, window.FORAGE_NPC_POS.z + 2.2);
  });
  await sleep(1000);
  await shot(page, path.join(OUT, '01-island-forage-npc.png'));

  /* ===== グローバル: 港・関数・カビ系 ===== */
  const globals = await ev(() => ({
    ports: (typeof SAIL_PORT_NOS !== 'undefined') ? [...SAIL_PORT_NOS] : null,
    gardenFn: typeof setupEventStageGarden,
    moldUncatchable: [56, 57, 58, 59].map((i) => ENEMY_TYPES[i] && ENEMY_TYPES[i].uncatchable === true),
    area3: (() => { const out = []; for (let k = 0; k < 60; k++) out.push(...sailPickSeaParty(3, Math.random)); return out; })(),
    area4Lead: (() => { const out = []; for (let k = 0; k < 60; k++) out.push(sailPickSeaParty(4, Math.random)[0]); return out; })(),
  }));
  check('港一覧に99が無い (15港)', Array.isArray(globals.ports) && globals.ports.length === 15 && !globals.ports.includes(99), JSON.stringify(globals.ports));
  check('オアシスのセットアップ関数が無い', globals.gardenFn === 'undefined');
  check('カビ系(56〜59)は捕獲不可', globals.moldUncatchable.every(Boolean), JSON.stringify(globals.moldUncatchable));
  check('海域3の敵船編成にカビ系が出る', globals.area3.some((i) => [56, 57, 58].includes(i)));
  check('海域4の先頭にカビカビ船長(59)が出ることがある', globals.area4Lead.includes(59));

  /* ===== ステージ選択: イベントタブ ===== */
  await ev(() => { if (typeof window.openStageSelectScreen === 'function') window.openStageSelectScreen(); });
  await sleep(800);
  const tabs = await ev(() => {
    const btns = [...document.querySelectorAll('button, .stage-select-tab, [data-tab]')];
    const evBtn = btns.find((b) => /イベント/.test(b.textContent || ''));
    if (evBtn) { evBtn.click(); return true; }
    return false;
  });
  await sleep(800);
  const selectState = await ev(() => {
    const screen = document.getElementById('stage-select-screen');
    const text = screen ? screen.textContent.replace(/\s+/g, ' ') : '';
    return {
      open: !!screen && getComputedStyle(screen).display !== 'none',
      hasOasis: text.includes('実りのオアシス'),
      has101: text.includes('難破船'),
      has102: text.includes('倉庫'),
      has103: text.includes('市場'),
      has104: text.includes('宇宙ステーション') || text.includes('星くず'),
    };
  });
  check('ステージ選択が開く', selectState.open);
  check('イベントタブに101〜104がある', selectState.has101 && selectState.has102 && selectState.has103 && selectState.has104, JSON.stringify(selectState));
  check('ステージ選択にオアシスの文言が無い', !selectState.hasOasis);
  await shot(page, path.join(OUT, '02-stage-select-event.png'));
  await ev(() => { if (typeof window.closeStageSelectScreen === 'function') window.closeStageSelectScreen(); });
  await sleep(500);

  /* ===== 船移動: 海域3で敵船戦 ===== */
  // 仕込んだクリア記録で解放演出・海域お知らせが割り込むと入力が塞がれるため、
  // 発表済みにしてから出航する (2026/12/08 最終確認で判明)
  await ev(() => {
    try { for (let n = 1; n <= 17; n++) sailAnnouncedStageReveals.add(n); } catch (e) { /* 到達できない環境では無視 */ }
    try { [1, 2, 3, 4].forEach((a) => sailAnnouncedAreas.add(a)); } catch (e) { /* 同上 */ }
    if (typeof closeModal === 'function') { closeModal('stage-unlock-reveal-modal'); closeModal('sea-area-notice-modal'); }
  });
  await ev(() => { if (typeof startSailing === 'function') startSailing(); });
  await sleep(2500);
  const sailing = await ev(() => typeof sailingActive !== 'undefined' && sailingActive === true);
  check('船移動が始まる', sailing);
  // 海域3へ移し、敵船の近くへ船を置く。巡回で離れないよう毎回寄せ直し、
  // 塞がっている場合はモーダル・会話を掃除してから再試行する。
  let battle = null;
  let lastDiag = null;
  for (let attempt = 0; attempt < 6 && !battle; attempt++) {
    for (let i = 0; i < 40 && !battle; i++) {
      await sleep(500);
      const s = await ev(() => {
        // 割り込みモーダル・会話の掃除
        if (typeof dialogueOpen !== 'undefined' && dialogueOpen && typeof window.advanceDialogue === 'function') window.advanceDialogue();
        if (typeof closeModal === 'function') { closeModal('stage-unlock-reveal-modal'); closeModal('sea-area-notice-modal'); }
        const ships = (typeof sailEnemyShips !== 'undefined') ? sailEnemyShips.filter((x) => x.def && x.def.areaId === 3 && x.mode !== 'gone' && x.mode !== 'sinking') : [];
        const ship = ships[0];
        const boat = (typeof sailBoat === 'function') ? sailBoat() : null;
        let dist = null;
        if (ship && boat) {
          sailCurrentAreaId = 3;
          if (typeof sailApplyAreaVisibility === 'function') sailApplyAreaVisibility();
          boat.position.set(ship.x + 1.2, boat.position.y, ship.z + 1.2);
          dist = Math.hypot(boat.position.x - ship.x, boat.position.z - ship.z);
        }
        // このVMでは rAF がほぼ止まるため、航行更新を手動で進める
        // (実ゲームの updateSailing をそのまま呼ぶ。接触判定は本体コード)
        if (typeof window.updateSailing === 'function') {
          for (let k = 0; k < 12; k++) window.updateSailing(0.05);
        }
        const bs = (typeof battleState !== 'undefined') ? battleState : null;
        return {
          mode: window.currentMapMode,
          battle: typeof inBattle !== 'undefined' ? inBattle : null,
          enemies: (bs && Array.isArray(bs.enemies)) ? bs.enemies.map((e) => e.type && e.type.name) : [],
          diag: {
            ships: ships.length,
            shipMode: ship ? ship.mode : null,
            dist,
            blocked: (typeof sailInputBlocked === 'function') ? sailInputBlocked() : null,
            transitioning: typeof sailTransitioning !== 'undefined' ? sailTransitioning : null,
            immunityLeftMs: ship ? Math.max(0, Math.round(ship.immunityUntil - performance.now())) : null,
            sailTime: typeof sailTime !== 'undefined' ? Math.round(sailTime * 10) / 10 : null,
            seaPending: typeof seaBattlePending !== 'undefined' ? seaBattlePending : null,
            seaActive: typeof seaBattleActive !== 'undefined' ? seaBattleActive : null,
            fishState: typeof seaFishState !== 'undefined' ? seaFishState : null,
            mapMode: window.currentMapMode,
            cutscene: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
            portraitBlocked: typeof window.isPortraitOrientationBlocked === 'function' ? window.isPortraitOrientationBlocked() : null,
            titleOpen: typeof titleScreenOpen !== 'undefined' ? titleScreenOpen : null,
            areaId: typeof sailCurrentAreaId !== 'undefined' ? sailCurrentAreaId : null,
            battleOverlay: (() => { const o = document.getElementById('battle-overlay'); return o ? o.style.display : null; })(),
          },
        };
      });
      lastDiag = s.diag;
      if (s.enemies.length > 0 && (s.mode === 'battle' || s.battle || s.diag.battleOverlay === 'flex' || s.diag.seaActive)) { battle = s; break; }
    }
    if (!battle) console.log(`  [diag attempt ${attempt}]`, JSON.stringify(lastDiag));
  }
  check('海域3で敵船戦が始まる', !!battle, battle ? JSON.stringify(battle.enemies) : 'battle not started');
  if (battle) {
    const moldNames = ['カビパン海賊', 'カビみかん砲手', 'カビハム見張り', 'カビカビ船長'];
    check('敵船戦にカビ系が出る', battle.enemies.some((n) => moldNames.includes(n)), JSON.stringify(battle.enemies));
    await sleep(1500);
    await shot(page, path.join(OUT, '03-sea-battle-mold.png'));
    // カビ系を対象にしたとき捕獲ボタンが捕獲不可表示になる
    const cap = await ev(() => {
      const btn = document.getElementById('btn-capture') || [...document.querySelectorAll('button')].find((b) => /弁当につめる/.test(b.textContent || ''));
      const bs = (typeof battleState !== 'undefined') ? battleState : null;
      const idx = (bs && Array.isArray(bs.enemies)) ? bs.enemies.findIndex((e) => e.type && e.type.uncatchable) : -1;
      return { hasBtn: !!btn, uncatchableClass: !!btn && btn.classList.contains('capture-uncatchable'), moldIdx: idx,
        isUncatchableFn: (typeof isCurrentEnemyUncatchable === 'function') ? isCurrentEnemyUncatchable() : null };
    });
    check('捕獲ボタンが存在する', cap.hasBtn, JSON.stringify(cap));
    check('カビ系対象で捕獲不可表示になる', cap.uncatchableClass || cap.isUncatchableFn === true, JSON.stringify(cap));
    await shot(page, path.join(OUT, '04-sea-battle-capture.png'));
  }
} catch (e) {
  check('例外なく完了する', false, String(e && e.stack || e).slice(0, 500));
} finally {
  const failed = results.filter((r) => !r.ok).length;
  await writeFile(path.join(OUT, 'report.json'), JSON.stringify({ results, failed }, null, 2));
  console.log(`\n結果: ${results.length - failed} passed / ${failed} failed -> ${OUT}`);
  await browser.close().catch(() => {});
  server.close();
  process.exit(failed ? 1 : 0);
}
