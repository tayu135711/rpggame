#!/usr/bin/env node
/* =========================================================
   ステージ2 もち兵隊の突進イベント通し確認 (2026/12/07 追加)

   実ブラウザ (playwright-core + swiftshader) で
   「1階の階段から2階へ → 会話 → もち兵隊3体が突進 → 強制戦闘 (3体編成) →
    逃走できる → 兵隊が残り勝利フラグは立たない → ボスの間へ通れない →
    2階へ入り直すと再び突進 → 勝利でフラグが立つ →
    入り直しても再発生しない → ボスの間が開く」
   を通しで確認する。
   使い方:
     npm run build
     node scripts/e2e-stage2-mochi-charge.mjs
   出力: e2e-report/stage2-mochi-charge/ に report.json とスクリーンショット。
   npm test には含めない (ブラウザが必要なため、他の e2e と同じ扱い)。
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'stage2-mochi-charge');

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
const results = [];
function record(id, ok, detail) {
  results.push({ id, ok, detail });
  console.log(`${ok ? '  [OK]  ' : '  [NG]  '} ${id}: ${detail}`);
}
async function shot(name) {
  try { await page.screenshot({ path: path.join(OUT, name), timeout: 90000 }); }
  catch (e) { console.log(`  [shot失敗] ${name}: ${String(e.message || e).slice(0, 120)}`); }
}

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
// プロファイルは再実行で再利用する (起動が重い環境向けの再開対応)。消すときは手動で。
const USER_DATA_DIR = path.join(ROOT, 'e2e-report', 'stage2-mochi-charge-profile');
// 旧プロファイルのService Workerが更新リロードを起こすため毎回作り直す
await rm(USER_DATA_DIR, { recursive: true, force: true });
await mkdir(USER_DATA_DIR, { recursive: true });
let browser = null;
let page = null;
const t0log = Date.now();
const progress = (msg) => console.log(`  [${Math.round((Date.now() - t0log) / 1000)}s] ${msg}`);
async function launchBrowser() {
  browser = await chromium.launchPersistentContext(USER_DATA_DIR, {
    serviceWorkers: 'block',
    timeout: 600000,
    headless: !process.env.E2E_HEADED,
    executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
    viewport: { width: 960, height: 600 },
    args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage', '--disable-extensions'],
  });
  page = browser.pages()[0] || await browser.newPage();
  page.setDefaultTimeout(45000);
  await page.route('**/*.mp3', (route) => route.abort());
  await page.route('**/*.{png,jpg,jpeg,webp}', (route) => route.abort());
  page.on('pageerror', (e) => console.log('  [pageerror]', String(e).slice(0, 200)));
  page.on('framenavigated', (f) => { if (f === page.mainFrame()) console.log('  [navigated]', f.url().slice(0, 80)); });
  await page.addInitScript(() => {
    try {
      const prev = sessionStorage.getItem('e2e-reload-trace');
      if (prev) { window.__e2eReloadTrace = prev; }
      window.addEventListener('beforeunload', () => {
        try { sessionStorage.setItem('e2e-reload-trace', new Error('beforeunload').stack || 'no-stack'); } catch {}
      });
    } catch {}
  });
}
await launchBrowser();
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
async function waitFor(label, fn, timeoutMs = 180000, intervalMs = 400) {
  const t0 = Date.now();
  for (;;) {
    const v = await ev(fn).catch(() => null);
    if (v) return v;
    if (Date.now() - t0 > timeoutMs) throw new Error(`${label} が時間内に満たされない`);
    await sleep(intervalMs);
  }
}
async function closeLoginBonusIfOpen() {
  return ev(() => {
    const m = document.getElementById('login-bonus-modal');
    if (m && m.classList.contains('show')) { document.getElementById('btn-login-bonus-close')?.click(); return true; }
    return false;
  }).catch(() => false);
}
async function waitIslandControllable(timeoutMs = 900000) {
  const t0 = Date.now();
  let lastLog = 0;
  for (;;) {
    if (Date.now() - t0 > timeoutMs) throw new Error('島で動けるようにならない');
    const s = await ev(() => ({
      cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
      overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
      loading: (() => { const l = document.getElementById('loading-overlay'); return !!l && l.getClientRects().length > 0; })(),
      modals: [...document.querySelectorAll('.modal-overlay.show, .modal.show')].map(m => m.id).slice(0, 4),
    })).catch(() => null);
    if (Date.now() - lastLog > 30000) { lastLog = Date.now(); progress(`island wait: ${JSON.stringify(s)}`); }
    if (s && s.dlg) { await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {}); await sleep(150); continue; }
    if (s && !s.cut && s.island && s.overlay) break;
    await sleep(400);
  }
  await sleep(800);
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
async function dismissPopups() {
  await ev(() => {
    const dexClose = document.getElementById('btn-dex-new-registration-close');
    if (dexClose && dexClose.getClientRects().length > 0) { dexClose.click(); return; }
    const btns = [...document.querySelectorAll('button')].filter(b => b.getClientRects().length > 0 && !b.disabled && b.closest('.modal-overlay'));
    const target = btns.find(b => /とじる|OK|すすむ|つぎへ|もどる/.test(b.textContent || ''));
    if (target) target.click();
  }).catch(() => {});
}
async function advancePostBattle() {
  await ev(() => {
    const ids = ['btn-battle-victory-close', 'btn-denpa-status-next'];
    for (const id of ids) {
      const b = document.getElementById(id);
      if (b && !b.disabled && b.getClientRects().length > 0) { b.click(); return; }
    }
  }).catch(() => {});
  await dismissPopups();
}
async function fieldState() {
  return ev(() => ({
    battle: typeof battleState !== 'undefined' && !!battleState,
    dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
    stage: typeof currentStageNo !== 'undefined' ? currentStageNo : null,
    mode: typeof currentMapMode !== 'undefined' ? currentMapMode : null,
    lock: !!(window.fieldEventLock),
    flag: !!(typeof storyFlags !== 'undefined' && storyFlags.defeatedStage2MochiGuard),
    guards: (typeof enemies !== 'undefined' && Array.isArray(enemies))
      ? enemies.filter(e => e && e.alive && e.eventStoryKey === 'defeatedStage2MochiGuard')
        .map(e => ({ x: e.mesh.position.x, z: e.mesh.position.z, charging: !!e.chargeToPlayer }))
      : [],
    px: (typeof player !== 'undefined' && player) ? player.position.x : null,
    pz: (typeof player !== 'undefined' && player) ? player.position.z : null,
    gate: (typeof bossGate !== 'undefined' && bossGate) ? { x: bossGate.x, z: bossGate.z, kind: bossGate.kind || null } : null,
    confirm: window.confirmDialogOpen === true,
  }));
}
async function advanceDialogueUntilClosed(timeoutMs = 120000) {
  const t0 = Date.now();
  let saw = false;
  for (;;) {
    const s = await fieldState().catch(() => null);
    if (s && s.dlg) {
      saw = true;
      await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {});
      await sleep(250);
      continue;
    }
    if (s && !s.dlg && saw) return true;
    if (Date.now() - t0 > timeoutMs) return saw;
    await sleep(300);
  }
}
async function battleLoop(mode, timeoutMs = 600000) {
  // mode: 'attack' | 'run'
  const t0 = Date.now();
  if (mode === 'attack') {
    await ev(() => {
      if (typeof battleState !== 'undefined' && battleState) battleState.enemies.forEach(e => { e.hp = 1; });
    }).catch(() => {});
  }
  let iter = 0;
  for (;;) {
    if (Date.now() - t0 > timeoutMs) return { ended: false };
    iter++;
    const s = await ev(() => ({
      battle: typeof battleState !== 'undefined' && !!battleState,
      enemies: (typeof battleState !== 'undefined' && battleState) ? battleState.enemies.filter(e => e.alive).length : 0,
      atkReady: (() => { const b = document.getElementById('btn-normal-atk'); return !!b && !b.disabled && b.getClientRects().length > 0; })(),
      runReady: (() => { const b = document.getElementById('btn-run'); return !!b && !b.disabled && b.getClientRects().length > 0; })(),
      victoryModal: (() => { const m = document.getElementById('battle-victory-modal'); return !!m && m.getClientRects().length > 0; })(),
      denpaModal: (() => { const m = document.getElementById('denpa-status-modal'); return !!m && m.getClientRects().length > 0; })(),
    })).catch(() => null);
    if (!s) { await sleep(400); continue; }
    if (iter % 25 === 0) progress(`battle ${mode} iter=${iter} enemies=${s.enemies} atk=${s.atkReady} run=${s.runReady} victory=${s.victoryModal}`);
    if (!s.battle) {
      await dismissPopups();
      await sleep(600);
      const s2 = await fieldState().catch(() => null);
      if (s2 && !s2.battle && s2.mode === 'stage') return { ended: true };
      continue;
    }
    if (mode === 'run' && s.runReady) {
      await ev(() => document.getElementById('btn-run').click()).catch(() => {});
      await sleep(900);
      continue;
    }
    if (s.atkReady) {
      await ev(() => document.getElementById('btn-normal-atk').click()).catch(() => {});
      await sleep(500);
      continue;
    }
    await advancePostBattle();
    await sleep(350);
  }
}
async function enterFloor2ViaStairs() {
  // ステージ系スクリプトは遅延読み込みのため、そろうまで待つ
  await waitFor('ステージ2スクリプト', () => typeof window.setupStage2Floor1 === 'function' && typeof window.setupStage2Floor2 === 'function', 600000, 1000);
  // 島オーバーレイを閉じて1階を作り、階段ゲートの前へ移動して確認ダイアログで「はい」を選ぶ (実際の入場経路)
  await ev(() => {
    if (typeof window.setupStage2Floor1 === 'function') window.setupStage2Floor1();
    if (typeof window.closeIslandOverlay === 'function') window.closeIslandOverlay();
  });
  await sleep(1500);
  // 高負荷時は1階の構築完了まで時間がかかるため、階段ゲートが立つまで待つ
  await waitFor('階段ゲート生成', () => typeof bossGate !== 'undefined' && bossGate && bossGate.x !== null, 180000, 1000);
  await advanceDialogueUntilClosed(30000);
  // フィールドメニューが開いていると探索更新が止まるため閉じる
  await closeLoginBonusIfOpen();
  await dismissPopups();
  await waitFor('フィールドメニュー閉鎖', () => {
    if (typeof isFieldMenuOpen !== 'function') return true;
    if (!isFieldMenuOpen()) return true;
    const lb = document.getElementById('btn-login-bonus-close');
    if (lb && lb.getClientRects().length > 0) lb.click();
    return false;
  }, 120000, 500);
  await ev(() => {
    if (typeof bossGate !== 'undefined' && bossGate && typeof player !== 'undefined' && player) {
      // 会話送りの途中でゲート確認に「やめる」と答えた扱いになっている場合に備え、
      // 新鮮に近づいた状態に戻す (promptAnswered は 3.2 以上離れないとリセットされない)
      bossGate.promptAnswered = false;
      bossGate.promptOpen = false;
      player.position.set(bossGate.x, 0, bossGate.z + 1.2);
    }
  });
  const stairsOk = await waitFor('階段の確認ダイアログ', () => window.confirmDialogOpen === true, 90000).then(() => true).catch(() => false);
  if (!stairsOk) {
    const diag = await fieldState().catch(() => null);
    progress(`stairs diag: ${JSON.stringify(diag)}`);
    const extra = await ev(() => ({
      gate: (typeof bossGate !== 'undefined' && bossGate) ? { x: bossGate.x, z: bossGate.z, triggered: bossGate.triggered, promptOpen: bossGate.promptOpen, promptAnswered: bossGate.promptAnswered } : null,
      player: (typeof player !== 'undefined' && player) ? { x: player.position.x, z: player.position.z } : null,
      confirm: typeof window.confirmDialogOpen !== 'undefined' ? window.confirmDialogOpen : null,
      mapMode: typeof currentMapMode !== 'undefined' ? currentMapMode : null,
      dlgOpen: typeof window.dialogueOpen !== 'undefined' ? window.dialogueOpen : null,
      paused: typeof window.gamePaused !== 'undefined' ? window.gamePaused : null,
      battle: typeof battleState !== 'undefined' ? !!battleState : null,
      showGate: typeof showGateConfirm !== 'undefined' ? typeof showGateConfirm : null,
      openConfirm: typeof openConfirmDialog !== 'undefined' ? typeof openConfirmDialog : null,
      mochiBlocked: typeof window.stage2MochiGateBlocked === 'function' ? window.stage2MochiGateBlocked() : null,
      stageSelectOpen: typeof stageSelectOpen !== 'undefined' ? stageSelectOpen : null,
      fishingConfirm: typeof fishingStartConfirmOpen !== 'undefined' ? fishingStartConfirmOpen : null,
      fieldMenu: typeof isFieldMenuOpen === 'function' ? isFieldMenuOpen() : null,
      overlays: [...document.querySelectorAll('.modal-overlay, .modal, [id$="-modal"], [id$="-overlay"]')].filter(el => { const r = el.getClientRects(); return r.length > 0 && getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden'; }).map(el => el.id || el.className).slice(0, 10),
      shopVisible: typeof shopVisible !== 'undefined' ? shopVisible : null,
      islandMode: typeof currentMapMode !== 'undefined' ? currentMapMode : null,
      titleOpen: typeof titleScreenOpen !== 'undefined' ? titleScreenOpen : null,
      portraitBlocked: typeof portraitOrientationBlocked !== 'undefined' ? portraitOrientationBlocked : null,
      islandOverlayDisplay: document.getElementById('island-overlay')?.style.display ?? null,
      roomBattle: typeof roomBattleActive !== 'undefined' ? roomBattleActive : null,
      diamondShop: typeof diamondShopVisible !== 'undefined' ? diamondShopVisible : null,
      fusionShop: typeof fusionShopVisible !== 'undefined' ? fusionShopVisible : null,
      titleDisplay: (document.getElementById('title-screen') || {}).style?.display || null,
    })).catch((e) => ({ err: String(e).slice(0, 200) }));
    progress(`stairs extra: ${JSON.stringify(extra)}`);
    const frames = await ev(() => new Promise((r) => {
      let n = 0; const t = performance.now();
      const f = () => { n++; if (performance.now() - t < 3000) requestAnimationFrame(f); else r({ frames: n, vis: document.visibilityState }); };
      requestAnimationFrame(f);
      setTimeout(() => r({ frames: n, vis: document.visibilityState, timeout: true }), 8000);
    })).catch((e) => ({ err: String(e).slice(0, 200) }));
    progress(`frames: ${JSON.stringify(frames)}`);
    const manual = await ev(() => {
      const out = {};
      try { showGateConfirm(); out.afterShow = typeof window.confirmDialogOpen !== 'undefined' ? window.confirmDialogOpen : null; } catch (e) { out.showErr = String(e).slice(0, 200); }
      try { if (typeof updateSurpriseElements === 'function') { updateSurpriseElements(0.016); out.surprise = 'ok'; } } catch (e) { out.surpriseErr = String(e).slice(0, 200); }
      try { if (typeof updateMazeTrainers === 'function') { updateMazeTrainers(0.016); out.trainers = 'ok'; } } catch (e) { out.trainersErr = String(e).slice(0, 200); }
      try { updateExploration(); out.explore = 'ok'; } catch (e) { out.exploreErr = String(e).slice(0, 200); }
      return out;
    }).catch((e) => ({ err: String(e).slice(0, 200) }));
    progress(`manual: ${JSON.stringify(manual)}`);
    const trace = await ev(() => window.__e2eReloadTrace || null).catch(() => null);
    progress(`reload-trace: ${trace ? String(trace).slice(0, 600) : 'none'}`);
    await shot('stairs-fail.png').catch(() => {});
    throw new Error('階段の確認ダイアログ が時間内に満たされない');
  }
  await ev(() => document.getElementById('btn-generic-confirm-yes').click());
  await waitFor('2階入場', () => typeof currentStageNo !== 'undefined' && currentStageNo === 2
    && typeof currentMapMode !== 'undefined' && currentMapMode === 'stage'
    && typeof enemies !== 'undefined' && enemies.some(e => e && e.alive && e.eventStoryKey === 'defeatedStage2MochiGuard'), 120000);
}
async function runChargeToBattle(label) {
  // 会話が出る → 進める → 突進 → 戦闘開始、までを確認する
  const dlgSaw = await waitFor('突進イベントの会話', () => typeof dialogueOpen !== 'undefined' && dialogueOpen === true, 90000).then(() => true).catch(() => false);
  record(`${label}-dialogue`, dlgSaw, dlgSaw ? '2階入場で会話が出た' : '会話が出ない');
  await shot(`${label}-01-dialogue.png`);
  await advanceDialogueUntilClosed();
  // 突進中: ロックが立ち、兵隊がプレイヤーへ近づく
  const s1 = await fieldState();
  const d1 = s1.guards.length ? Math.min(...s1.guards.map(g => Math.hypot(g.x - s1.px, g.z - s1.pz))) : null;
  await page.keyboard.down('d').catch(() => {});
  await sleep(700);
  const s2 = await fieldState();
  await page.keyboard.up('d').catch(() => {});
  const d2 = s2.guards.length ? Math.min(...s2.guards.map(g => Math.hypot(g.x - s2.px, g.z - s2.pz))) : null;
  const playerMoved = (s1.px !== null && s2.px !== null) ? Math.hypot(s2.px - s1.px, s2.pz - s1.pz) : null;
  record(`${label}-charge`, s1.lock && d1 !== null && d2 !== null && d2 < d1,
    `lock=${s1.lock} 距離 ${d1 && d1.toFixed(1)}→${d2 && d2.toFixed(1)}`);
  record(`${label}-input-lock`, playerMoved !== null && playerMoved < 0.3,
    `キー入力中の移動量=${playerMoved !== null ? playerMoved.toFixed(2) : '不明'}`);
  await shot(`${label}-02-charge.png`);
  const battle = await waitFor('強制戦闘の開始', () => typeof battleState !== 'undefined' && !!battleState && battleState.enemies.length > 0, 120000).then(() => true).catch(() => false);
  const info = await ev(() => (typeof battleState !== 'undefined' && battleState)
    ? battleState.enemies.map(e => ({ name: e.type && e.type.name, guard: !!e.isGuardBoss, fleeable: !!e.fleeableEvent }))
    : []).catch(() => []);
  record(`${label}-battle`, battle && info.length === 3 && info.every(e => e.name === 'もち兵隊'),
    `編成=${JSON.stringify(info)}`);
  await shot(`${label}-03-battle.png`);
  return battle;
}

try {
  /* ===== 1. 島へ (ゲーム自身の関数でセーブを仕込んで「つづきから」の経路で入る) =====
     新規開始の見た目選択→漂着カットシーン→島ツアーは、この確認の対象外のため
     deleteSave→仕込み→saveGame→startContinueGame で島に入る (他の e2e の仕込みと同方式)。
     セーブの読み込み経路 (loadGame) 自体は実物を通る。 */
  progress('goto');
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 300000 });
  await tapTitleToMenu();
  await waitFor('ゲーム関数の用意', () => typeof startContinueGame === 'function' && typeof saveGame === 'function' && typeof deleteSave === 'function', 600000, 1000);
  await ev(() => {
    deleteSave();
    storyFlags = {};
    window.storyFlags = storyFlags;
    openedChestIds.add('stage-cleared:1');
    if (typeof STAGES !== 'undefined') STAGES.forEach(s => { if (s.no === 2) s.unlocked = true; });
    storyFlags.seenTakeoIslandTutorial = true;
    storyFlags.metTakeo = true;
    storyFlags.drawnFirstAlly = true;
    storyFlags.seenTakeoBattlePractice = true;
    delete storyFlags.defeatedStage2MochiGuard;
    if (typeof party !== 'undefined' && typeof deserializeMonster === 'function') {
      const names = ['カニマン', 'たい焼き忍者', 'いちごタルト姫'];
      for (const nm of names) {
        if (party.some(p => p && p.type && p.type.name === nm)) continue;
        const t = ENEMY_TYPES.find(x => x && x.name === nm);
        if (!t) continue;
        const m = deserializeMonster({ typeName: t.name, hp: 400, maxHp: 400, atk: 60, level: 30, exp: 0, rarity: 3, mp: 60, maxMp: 60, evolved: false, freshnessElapsedMs: 0, equips: { '頭': null, '服': null, '足': null } }, () => null);
        if (m) party.push(m);
      }
    }
    if (typeof window.markSailPortVisited === 'function') window.markSailPortVisited(1);
    saveGame(false);
    startContinueGame();
  });
  await waitIslandControllable();
  // 後読みスクリプトがそろうまでタイトルが閉じないため、閉じるまで待つ
  await waitFor('タイトル終了', () => typeof titleScreenOpen !== 'undefined' && titleScreenOpen === false, 300000, 1000);
  await closeLoginBonusIfOpen();
  const bootTitle = await ev(() => typeof titleScreenOpen !== 'undefined' ? titleScreenOpen : null).catch(() => null);
  progress(`boot titleOpen=${bootTitle}`);
  record('boot', true, '仕込みセーブから島に到着 (ステージ2解放+強いパーティ)');

  /* ===== 3. 階段から2階へ → 突進 → 強制戦闘 → 逃走 ===== */
  await enterFloor2ViaStairs();
  record('stairs-entry', true, '1階の階段から2階へ入った');
  await runChargeToBattle('first');
  const fled = await battleLoop('run');
  await sleep(800);
  const afterFlee = await fieldState();
  record('flee-works', fled.ended && !afterFlee.battle && afterFlee.mode === 'stage',
    `ended=${fled.ended} battle=${afterFlee.battle} mode=${afterFlee.mode}`);
  record('flee-keeps-event', !afterFlee.flag && afterFlee.guards.length >= 1,
    `flag=${afterFlee.flag} 残った兵隊=${afterFlee.guards.length}体`);
  await shot('04-after-flee.png');

  /* ===== 4. 未勝利ではボスの間へ通れない ===== */
  await ev(() => {
    if (typeof bossGate !== 'undefined' && bossGate && typeof player !== 'undefined' && player) {
      bossGate.promptAnswered = false;
      bossGate.promptOpen = false;
      player.position.set(bossGate.x, 0, bossGate.z + 1.2);
    }
  });
  const gateDlg = await waitFor('ゲート封鎖の会話', () => typeof dialogueOpen !== 'undefined' && dialogueOpen === true, 60000).then(() => true).catch(() => false);
  await shot('05-gate-blocked.png');
  await advanceDialogueUntilClosed();
  await sleep(600);
  const gateState = await fieldState();
  record('gate-blocked', gateDlg && !gateState.battle && !gateState.confirm,
    `会話=${gateDlg} battle=${gateState.battle} confirm=${gateState.confirm}`);

  /* ===== 5. 2階へ入り直す → 再び突進 → 勝利 ===== */
  await ev(() => { if (typeof window.setupStage2Floor2 === 'function') window.setupStage2Floor2(); });
  await sleep(1200);
  await runChargeToBattle('reentry');
  const won = await battleLoop('attack');
  await sleep(800);
  const afterWin = await fieldState();
  record('victory-flag', won.ended && afterWin.flag && afterWin.guards.length === 0,
    `ended=${won.ended} flag=${afterWin.flag} 残った兵隊=${afterWin.guards.length}体`);
  await shot('06-after-victory.png');

  /* ===== 6. 勝利後は再発生せず、ボスの間が開く ===== */
  await ev(() => { if (typeof window.setupStage2Floor2 === 'function') window.setupStage2Floor2(); });
  await sleep(3500);
  const afterReentry = await fieldState();
  record('no-retrigger', !afterReentry.dlg && !afterReentry.battle && afterReentry.guards.length === 0 && !afterReentry.lock,
    `dlg=${afterReentry.dlg} battle=${afterReentry.battle} 兵隊=${afterReentry.guards.length}体 lock=${afterReentry.lock}`);
  await ev(() => {
    if (typeof bossGate !== 'undefined' && bossGate && typeof player !== 'undefined' && player) {
      bossGate.promptAnswered = false;
      bossGate.promptOpen = false;
      player.position.set(bossGate.x, 0, bossGate.z + 1.2);
    }
  });
  const gateOpen = await waitFor('ボスの間の確認ダイアログ', () => window.confirmDialogOpen === true, 60000).then(() => true).catch(() => false);
  record('gate-opens', gateOpen, gateOpen ? '勝利後はボスの間の確認が出る' : '確認ダイアログが出ない');
  await shot('07-gate-open.png');
  await ev(() => document.getElementById('btn-generic-confirm-no')?.click()).catch(() => {});

  /* ===== 7. スマホ横持ちでも突進が見える (フラグを戻して再入場) ===== */
  await page.setViewportSize({ width: 844, height: 390 });
  await ev(() => {
    if (typeof storyFlags !== 'undefined') delete storyFlags.defeatedStage2MochiGuard;
    if (typeof window.setupStage2Floor2 === 'function') window.setupStage2Floor2();
  });
  await sleep(1200);
  await advanceDialogueUntilClosed();
  await sleep(500);
  const phoneState = await fieldState();
  record('phone-charge', phoneState.guards.length === 3,
    `兵隊=${phoneState.guards.length}体 lock=${phoneState.lock}`);
  await shot('08-phone-charge.png');
  const phoneBattle = await waitFor('スマホ横持ちの戦闘開始', () => typeof battleState !== 'undefined' && !!battleState, 120000).then(() => true).catch(() => false);
  record('phone-battle', phoneBattle, phoneBattle ? 'スマホ横持ちでも強制戦闘が始まる' : '戦闘が始まらない');
  await shot('09-phone-battle.png');
} catch (e) {
  record('fatal', false, String(e && e.message || e).slice(0, 300));
  await shot('fatal.png').catch(() => {});
}

const failed = results.filter(r => !r.ok);
await writeFile(path.join(OUT, 'report.json'), JSON.stringify({ results, failed: failed.length }, null, 2));
console.log(`\n結果: ${results.length - failed.length}/${results.length} OK`);
try { await browser.close(); } catch {}
server.close();
process.exit(failed.length ? 1 : 0);
