#!/usr/bin/env node
/* =========================================================
   戦闘クリック修正の確認 (2026/12/09 追加)

   ユーザー実機指摘「戦闘時に背景とかクリックすると普通の攻撃になる」
   への対応確認。実ブラウザ (playwright-core + swiftshader) で次を確認する。
   A. 背景クリック → 攻撃がキューされない
   B. 敵モデルクリック → ロックだけ変わり、攻撃はキューされない
   C. 敵チップクリック → ロックだけ変わり、攻撃はキューされない
   D. とくぎパネル表示中の背景クリック → 攻撃がキューされない
   E. アイテムパネル表示中の背景クリック → 攻撃がキューされない
   F. 行動中キャラカードのクリック → 攻撃がキューされない
   G. 「こうげき」ボタン → 攻撃がキューされる(正規経路が生きている)
   H. ロックした敵へボタン攻撃が当たる(ロック仕様が壊れていない)

   使い方:
     npm run build
     node scripts/e2e-battle-click-check.mjs            (PC 1280x720)
     E2E_VIEWPORT=844x390 node scripts/e2e-battle-click-check.mjs
   出力: e2e-report/battle-click/ に report.json とスクリーンショット。
   npm test には含めない (ブラウザが必要なため、他の e2e と同じ扱い)。
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const [VW, VH] = (process.env.E2E_VIEWPORT || '1280x720').split('x').map(Number);
const OUT = path.join(ROOT, 'e2e-report', 'battle-click', `${VW}x${VH}`);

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

const browser = await chromium.launch({
  timeout: 600000,
  headless: !process.env.E2E_HEADED,
  executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
  args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage', '--js-flags=--max-old-space-size=768'],
});
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
const page = await browser.newPage({ viewport: { width: VW, height: VH } });
const saveDump = JSON.parse(await readFile(path.join(ROOT, '..', '..', 'playthrough-run', 'save-ending.json'), 'utf8'));
await page.addInitScript((dump) => {
  for (const [k, v] of Object.entries(dump)) {
    try { localStorage.setItem(k, v); } catch (e) { /* noop */ }
  }
  try {
    if (navigator.serviceWorker) {
      navigator.serviceWorker.register = () => Promise.resolve({
        scope: location.href, addEventListener() {}, removeEventListener() {},
        unregister: () => Promise.resolve(true), update: () => Promise.resolve(),
      });
      navigator.serviceWorker.getRegistrations = () => Promise.resolve([]);
      navigator.serviceWorker.getRegistration = () => Promise.resolve(undefined);
    }
  } catch (e) { /* noop */ }
}, saveDump);
page.on('pageerror', (e) => console.log('  [pageerror]', String(e.message || e).slice(0, 160)));
const ev = async (fn, arg) => {
  for (let attempt = 0; ; attempt++) {
    try { return await page.evaluate(fn, arg); }
    catch (e) {
      if (String(e.message || e).includes('Execution context was destroyed') && attempt < 10) {
        await sleep(2000);
        continue;
      }
      throw e;
    }
  }
};
async function shot(name) {
  try { await page.screenshot({ path: path.join(OUT, name), timeout: 12000 }); }
  catch (e) { console.log(`  [shot失敗] ${name}: ${String(e.message || e).slice(0, 120)}`); }
}

/* ---------- 状態読み取り ---------- */
const stateOf = () => ev(() => {
  if (typeof battleState === 'undefined' || !battleState) return null;
  const panelOpen = (id) => {
    const el = document.getElementById(id);
    return !!el && getComputedStyle(el).display !== 'none';
  };
  return {
    enemies: battleState.enemies.map((e) => ({ name: e.type.name, hp: Math.ceil(e.hp) })),
    targetIdx: battleState.targetIdx,
    isLockedOn: !!battleState.isLockedOn,
    resolving: !!window.isBattleResolving,
    active: (typeof activeFighter !== 'undefined' && activeFighter) ? activeFighter.name : null,
    queued: (typeof queuedFighters !== 'undefined') ? queuedFighters.map((f) => f.name) : [],
    pending: (typeof pendingActions !== 'undefined') ? pendingActions.length : -1,
    atkReady: (() => { const b = document.getElementById('btn-normal-atk'); return !!b && b.offsetParent !== null && !b.disabled; })(),
    skillPanel: panelOpen('skill-panel'),
    itemPanel: panelOpen('item-panel'),
    dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
    dlgText: (() => { const b = document.getElementById('dialogue-text'); return b ? b.textContent.slice(0, 40) : ''; })(),
    choiceOpen: typeof dialogueChoiceOpen !== 'undefined' ? !!dialogueChoiceOpen : false,
    queueLen: (typeof dialogueQueue !== 'undefined' && dialogueQueue) ? dialogueQueue.length : -1,
    victoryClose: (() => { const x = document.getElementById('btn-battle-victory-close'); return !!x && x.offsetParent !== null; })(),
    notice: (() => { const x = document.getElementById('daily-notice-modal'); return !!x && x.getAttribute('aria-hidden') !== 'true' && getComputedStyle(x).display !== 'none'; })(),
    loginBonus: (() => { const x = document.getElementById('login-bonus-modal'); return !!x && getComputedStyle(x).display !== 'none'; })(),
  };
}).catch(() => ({ error: true }));

async function dismissPopups() {
  await ev(() => {
    const lb = document.getElementById('login-bonus-modal');
    if (lb && getComputedStyle(lb).display !== 'none') document.getElementById('btn-login-bonus-claim')?.click();
    const dn = document.getElementById('daily-notice-modal');
    if (dn && dn.getAttribute('aria-hidden') !== 'true' && getComputedStyle(dn).display !== 'none') document.getElementById('btn-daily-notice-ok')?.click();
  }).catch(() => {});
}
async function advanceAnyDialogue() {
  // DOM操作だけで進める(実マウスクリックは負荷時にCDP入力が詰まるため使わない)。
  // 負荷時は evaluate 1往復に時間がかかるため、1回の evaluate で会話が閉じるまで送る。
  await ev(() => {
    for (let i = 0; i < 40; i++) {
      if (typeof dialogueOpen === 'undefined' || !dialogueOpen) return 'closed';
      // 選択肢が出ている間は advanceDialogue が素通りするので、先に選択肢を選ぶ。
      // 戦闘開始で会話ボックスが隠れていても DOM クリックは効くため、表示判定はしない。
      // (querySelector のカンマ列挙は文書順で拾うため、優先順に個別に探す)
      const choice = document.querySelector('#dialogue-choice-options .dialogue-choice-btn')
        || document.querySelector('.dialogue-choice-btn');
      if (choice) { choice.click(); continue; }
      // 神社クイズ等のモーダルは表示されているときだけ押す(隠れたボタンを押すと会話が進まない)
      const modalBtn = document.querySelector('#shrine-quiz-modal button, [data-choice]');
      if (modalBtn && modalBtn.getClientRects().length > 0) { modalBtn.click(); continue; }
      if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
      else {
        const box = document.getElementById('dialogue-box');
        if (box) box.click();
      }
    }
    return 'burst-done';
  }).catch(() => null);
}

/** コマンド選択できる状態(activeFighter がいてボタン有効)まで待つ */
async function waitCommandReady(maxMs = 600000) {
  const t0 = Date.now();
  let lastDiagAt = 0;
  while (Date.now() - t0 < maxMs) {
    const s = await stateOf();
    if (Date.now() - lastDiagAt > 20000) {
      lastDiagAt = Date.now();
      console.log(`  [diag waitCommand] ${JSON.stringify(s)}`);
    }
    if (s && s.dlg) { await advanceAnyDialogue(); await sleep(250); continue; }
    if (s && (s.notice || s.loginBonus)) { await dismissPopups(); await sleep(400); continue; }
    if (s && s.victoryClose) { await ev(() => document.getElementById('btn-battle-victory-close')?.click()); await sleep(400); continue; }
    if (s && !s.error && s.atkReady && s.active && !s.resolving) return s;
    await sleep(400);
  }
  throw new Error('コマンド選択状態にならない');
}

/** ラウンド実行が終わって次のコマンド選択(または戦闘終了)になるまで待つ */
async function waitRoundEnd(maxMs = 900000) {
  const t0 = Date.now();
  let sawResolving = false;
  while (Date.now() - t0 < maxMs) {
    const s = await stateOf();
    if (s && s.dlg) { await advanceAnyDialogue(); await sleep(250); continue; }
    if (s && (s.notice || s.loginBonus)) { await dismissPopups(); await sleep(400); continue; }
    if (s && s.victoryClose) { await ev(() => document.getElementById('btn-battle-victory-close')?.click()); await sleep(400); continue; }
    if (!s || s.error) { await sleep(500); continue; }
    if (s.resolving) sawResolving = true;
    if (sawResolving && !s.resolving && s.atkReady) return s;
    if (!sawResolving && s.atkReady && s.queued.length === 0) return s;
    await sleep(500);
  }
  throw new Error('ラウンドが終わらない');
}

/** クリック後に攻撃がキューされたか(行動中キャラが進んだ/キューに入った)を見る */
async function attackQueuedSince(before) {
  await sleep(900);
  const s = await stateOf();
  if (!s || s.error) return { queued: false, s };
  const queued = s.resolving || s.active !== before.active || s.queued.length > before.queued.length || s.pending > before.pending;
  return { queued, s };
}

/** 背景クリック用の座標: ステージ内のキャンバスに実際に当たる点(ボタン・パネル・敵に当たらない点)を探す */
async function backgroundPoint() {
  return ev(() => {
    const wrap = document.getElementById('battle-stage-wrap');
    const canvas = document.querySelector('#battle-stage-wrap canvas');
    if (!wrap || !canvas) return null;
    const r = canvas.getBoundingClientRect();
    // 敵の投影位置から十分離れた点を優先する(ロック判定の閾値に入らないため)
    const enemyPts = (window.enemyBattleModels || []).map((m) => {
      if (!m || typeof battleCamera === 'undefined') return null;
      const v = m.position.clone(); v.project(battleCamera);
      return { x: r.left + (v.x * 0.5 + 0.5) * r.width, y: r.top + (-v.y * 0.5 + 0.5) * r.height };
    }).filter(Boolean);
    const minSide = Math.min(r.width, r.height);
    const threshold = Math.max(24, minSide * 0.06);
    const seen = {};
    for (let gy = 0.06; gy < 0.75; gy += 0.06) {
      for (let gx = 0.04; gx < 0.98; gx += 0.04) {
        const x = r.left + r.width * gx;
        const y = r.top + r.height * gy;
        const el = document.elementFromPoint(x, y);
        if (!el) continue;
        const key = el.id || el.className || el.tagName;
        seen[key] = (seen[key] || 0) + 1;
        // ステージ内(キャンバスまたはその上の演出レイヤー)に当たり、除外対象でない点
        if (!el.closest('#battle-stage-wrap')) continue;
        if (el.closest('button, .btn, .enemy-target-chip, .ally-card, #item-panel, #skill-panel, #battle-nutrition-feedback, #dialogue-box, #battle-top-row, #battle-top-bonus, #enemy-hp-float')) continue;
        if (enemyPts.some((p) => Math.hypot(p.x - x, p.y - y) < threshold + 30)) continue;
        return { x, y, tag: key };
      }
    }
    return { diag: seen, canvasRect: { w: r.width, h: r.height } };
  });
}

/** 敵モデルの画面座標: 投影位置の近傍でキャンバスに当たり、ロック判定に入る点を探す */
async function enemyPoint(idx) {
  return ev((i) => {
    const m = window.enemyBattleModels && window.enemyBattleModels[i];
    const canvas = document.querySelector('#battle-stage-wrap canvas');
    if (!m || !canvas || typeof battleCamera === 'undefined') return null;
    const r = canvas.getBoundingClientRect();
    const proj = (mm) => {
      const v = mm.position.clone(); v.project(battleCamera);
      return { x: r.left + (v.x * 0.5 + 0.5) * r.width, y: r.top + (-v.y * 0.5 + 0.5) * r.height };
    };
    const p = proj(m);
    const minSide = Math.min(r.width, r.height);
    const threshold = Math.max(24, minSide * 0.06);
    // 投影位置を中心に、ステージ内に当たる点を近い順に探す(キャンバス優先)
    const offsets = [[0, 0], [0, -20], [0, -40], [-20, -20], [20, -20], [0, 20], [-30, 0], [30, 0], [0, -60], [-40, -40], [40, -40]];
    let fallback = null;
    for (const [dx, dy] of offsets) {
      const x = p.x + dx, y = p.y + dy;
      if (Math.hypot(dx, dy) >= threshold) continue;
      const el = document.elementFromPoint(x, y);
      if (!el) continue;
      if (el === canvas) return { x, y, tag: 'canvas' };
      if (!fallback && el.closest('#battle-stage-wrap')
        && !el.closest('button, .btn, .enemy-target-chip, .ally-card, #item-panel, #skill-panel, #battle-nutrition-feedback, #dialogue-box, #battle-top-row, #battle-top-bonus, #enemy-hp-float')) {
        fallback = { x, y, tag: el.id || el.tagName };
      }
    }
    return fallback;
  }, idx);
}

async function clickBtn(id) {
  for (let i = 0; i < 100; i++) {
    const ok = await ev((bid) => {
      const b = document.getElementById(bid);
      if (!b || b.disabled) return false;
      const cs = getComputedStyle(b);
      if (cs.display === 'none' || cs.visibility === 'hidden') return false;
      b.click();
      return true;
    }, id).catch(() => false);
    if (ok) return true;
    const s = await stateOf().catch(() => null);
    if (s && s.dlg) { await advanceAnyDialogue(); }
    await sleep(300);
  }
  return false;
}

/* ===== 1. つづきから → 島 ===== */
for (let attempt = 0; ; attempt++) {
  try { await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 240000 }); break; }
  catch (e) { if (attempt >= 4) throw e; console.log(`[goto再試行 ${attempt + 1}] ${String(e.message || e).slice(0, 80)}`); await sleep(5000); }
}
{
  const t0 = Date.now();
  for (;;) {
    const visible = await ev(() => {
      const b = document.getElementById('btn-title-continue');
      return !!b && b.offsetParent !== null && !b.disabled;
    }).catch(() => false);
    if (visible) break;
    if (Date.now() - t0 > 600000) throw new Error('タイトルメニューが出ない');
    await page.mouse.click(VW / 2, VH / 2).catch(() => {});
    await sleep(1500);
  }
}
await ev(() => document.getElementById('btn-title-continue').click());
{
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > 900000) throw new Error('島で動けるようにならない');
    const s = await ev(() => ({
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
      overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
      titleHidden: (() => { const t = document.getElementById('title-screen'); return !!t && getComputedStyle(t).display === 'none'; })(),
      loading: (() => { const l = document.getElementById('loading-overlay'); return !!l && getComputedStyle(l).display !== 'none'; })(),
    })).catch(() => null);
    if (!s) { await sleep(1000); continue; }
    if (s.dlg) { await advanceAnyDialogue(); await sleep(200); continue; }
    if (!s.titleHidden && !s.loading) {
      // 読み込み中オーバーレイで空振りした場合に備え、タイトルが閉じるまで押し直す
      await ev(() => { const b = document.getElementById('btn-title-continue'); if (b && !b.disabled) b.click(); }).catch(() => {});
      await sleep(800);
      continue;
    }
    if (s.island && s.overlay && s.titleHidden) break;
    await sleep(500);
  }
}
await ev(() => { const b = document.getElementById('btn-login-bonus-close'); if (b) b.click(); });
console.log('[ok] 島に到着');

/* ===== 2. 足場: パーティを主人公＋カニマンに絞る ===== */
const seed = await ev(() => {
  const m = deserializeMonster({ typeName: 'カニマン', hp: 9999, maxHp: 9999, atk: 30, level: 20, exp: 0, rarity: 3, mp: 60, maxMp: 60, evolved: false, freshnessElapsedMs: 0, equips: { '頭': null, '服': null, '足': null } }, () => null);
  if (!m) return { ok: false };
  party.length = 0;
  party.push(m);
  const fighters = window.getPlayerFighters();
  fighters.forEach((f) => { f.maxHp = 9999; f.hp = 9999; f.atk = 30; });
  storyFlags.seenTakeoIslandTutorial = true;
  storyFlags.seenTakeoBattlePractice = true;
  storyFlags.seenNutritionTutorial = true;
  // 島の出迎え会話(選択肢つき)が戦闘中に残らないよう、出迎え済みにしておく
  for (let i = 1; i <= 20; i++) storyFlags[`welcomed_stage${i}`] = true;
  saveGame(false);
  return { ok: true, fighters: fighters.map((f) => f.name) };
});
record('seed', seed.ok, JSON.stringify(seed));

await ev(() => { closeIslandOverlay(); reloadCurrentStage(1); });
await sleep(2500);
console.log('[ok] ステージ1へ移動');
// ステージ入場の会話を先に流し切る(戦闘開始後に会話が残るとコマンド選択に入れない)
{
  const t0 = Date.now();
  let lastDiagAt = 0;
  while (Date.now() - t0 < 240000) {
    const s = await ev(() => ({
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      notice: (() => { const x = document.getElementById('daily-notice-modal'); return !!x && x.getAttribute('aria-hidden') !== 'true' && getComputedStyle(x).display !== 'none'; })(),
      loginBonus: (() => { const x = document.getElementById('login-bonus-modal'); return !!x && getComputedStyle(x).display !== 'none'; })(),
      dlgText: (() => { const b = document.getElementById('dialogue-text'); return b ? b.textContent.slice(0, 60) : ''; })(),
    })).catch(() => null);
    if (Date.now() - lastDiagAt > 15000) {
      lastDiagAt = Date.now();
      console.log(`  [diag flush] ${JSON.stringify(s)}`);
    }
    if (!s) { await sleep(500); continue; }
    if (s.dlg) { await advanceAnyDialogue(); await sleep(300); continue; }
    if (s.notice || s.loginBonus) { await dismissPopups(); await sleep(400); continue; }
    break;
  }
  await shot('00a-after-stage-entry.png');
  console.log('[ok] ステージ入場の会話を流し切った');
}

/* ===== 3. いちごスライム2体との戦闘を開始 ===== */
async function startBattle2() {
  await ev(() => {
    const type = ENEMY_TYPES.find((t) => t.name === 'いちごスライム');
    if (!type) throw new Error('いちごスライムが見つからない');
    const seedEnemy = {
      type, hp: 99999, maxHp: 99999, alive: true, isBoss: false, mesh: null,
      eventGroupSize: 2, atkDebuffMult: 1, atkDebuffTurns: 0, bound: false,
    };
    startBattle(seedEnemy);
    const tune = () => {
      if (window.__clickTuneStop) return true;
      if (typeof battleState !== 'undefined' && battleState && battleState.enemies.length === 2) {
        battleState.enemies.forEach((e) => { e.hp = 99999; e.maxHp = 99999; e.atk = 1; e.mp = 0; e.maxMp = 0; e.spd = 1; });
        const fs = window.getAllFighters();
        fs.forEach((f) => { f.hp = f.maxHp = 9999; f.atk = 500; });
        const hero = fs.find((f) => f.isTrainer) || fs[0];
        const kani = fs.find((f) => f.name && f.name.includes('カニマン'));
        if (hero) hero.spd = 60;
        if (kani) kani.spd = 40;
        return true;
      }
      return false;
    };
    window.__clickTuneStop = false;
    if (!tune()) {
      const iv = setInterval(() => { if (tune()) clearInterval(iv); }, 100);
      window.__clickTuneIv = iv;
      setTimeout(() => clearInterval(iv), 30000);
    }
  });
  // 戦闘セットアップで敵が組み直される場合があるため、HPがそろうまで毎回そろえ直す
  const t0 = Date.now();
  let lastDiagAt = 0;
  while (Date.now() - t0 < 600000) {
    const s = await stateOf();
    if (Date.now() - lastDiagAt > 20000) {
      lastDiagAt = Date.now();
      console.log(`  [diag startBattle] ${JSON.stringify(s)}`);
    }
    if (s && s.enemies && s.enemies.length === 2) {
      const tuned = await ev(() => {
        if (typeof battleState === 'undefined' || !battleState || battleState.enemies.length !== 2) return false;
        battleState.enemies.forEach((e) => { e.hp = 99999; e.maxHp = 99999; e.atk = 1; e.mp = 0; e.maxMp = 0; e.spd = 1; });
        const fs = window.getAllFighters();
        fs.forEach((f) => { f.hp = f.maxHp = 9999; f.atk = 500; });
        const hero = fs.find((f) => f.isTrainer) || fs[0];
        const kani = fs.find((f) => f.name && f.name.includes('カニマン'));
        if (hero) hero.spd = 60;
        if (kani) kani.spd = 40;
        return battleState.enemies.every((e) => e.hp === 99999);
      }).catch(() => false);
      if (tuned && s.atkReady) {
        const s2 = await stateOf();
        if (s2 && s2.enemies.every((e) => e.hp === 99999)) {
          await ev(() => { window.__clickTuneStop = true; if (window.__clickTuneIv) clearInterval(window.__clickTuneIv); }).catch(() => {});
          return s2;
        }
      }
    }
    if (s && s.dlg) { await advanceAnyDialogue(); }
    await sleep(500);
  }
  throw new Error('戦闘が始まらない');
}

let s = await startBattle2();
record('battle-start', s.enemies.length === 2, `enemies=${JSON.stringify(s.enemies)} active=${s.active}`);
await shot('00-battle-start.png');

/* ===== A. 背景クリック → 攻撃がキューされない ===== */
{
  const before = await waitCommandReady();
  const pt = await backgroundPoint();
  if (!pt || pt.diag) { record('A 背景クリック', false, `背景のクリック点が見つからない diag=${JSON.stringify(pt && pt.diag)} canvas=${JSON.stringify(pt && pt.canvasRect)}`); }
  else {
    await page.mouse.click(pt.x, pt.y);
    const { queued, s: after } = await attackQueuedSince(before);
    record('A 背景クリックで攻撃が出ない', !queued,
      `point=(${Math.round(pt.x)},${Math.round(pt.y)}) target=${pt.tag} before.active=${before.active} after.active=${after && after.active} queued=${after && JSON.stringify(after.queued)} resolving=${after && after.resolving}`);
    await shot('01-after-background-click.png');
    if (queued) { // 再現時はラウンドを終わらせて次のケースへ進める
      await clickBtn('btn-defend');
      await waitRoundEnd();
    }
  }
}

/* ===== B. 敵モデルクリック → ロックだけ ===== */
{
  const before = await waitCommandReady();
  const pt = await enemyPoint(1);
  if (!pt) { record('B 敵モデルクリック', false, '敵モデルの座標が取れない'); }
  else {
    await page.mouse.click(pt.x, pt.y);
    const { queued, s: after } = await attackQueuedSince(before);
    record('B 敵モデルクリックはロックだけ', !queued && after && after.targetIdx === 1 && after.isLockedOn,
      `point=(${Math.round(pt.x)},${Math.round(pt.y)}) targetIdx=${after && after.targetIdx} locked=${after && after.isLockedOn} queued=${queued} after.active=${after && after.active}`);
    await shot('02-after-enemy-model-click.png');
    if (queued) { await clickBtn('btn-defend'); await waitRoundEnd(); }
  }
}

/* ===== C. 敵チップクリック → ロックだけ ===== */
{
  const before = await waitCommandReady();
  await ev(() => {
    const chip = document.querySelector('.enemy-target-chip[data-idx="0"]');
    if (!chip) throw new Error('敵チップ0が無い');
    chip.click();
  });
  const { queued, s: after } = await attackQueuedSince(before);
  record('C 敵チップクリックはロックだけ', !queued && after && after.targetIdx === 0 && after.isLockedOn,
    `targetIdx=${after && after.targetIdx} locked=${after && after.isLockedOn} queued=${queued}`);
  if (queued) { await clickBtn('btn-defend'); await waitRoundEnd(); }
}

/* ===== D. とくぎパネル表示中の背景クリック ===== */
{
  await waitCommandReady();
  const opened = await clickBtn('btn-skill');
  await sleep(600);
  const before = await stateOf();
  const pt = await backgroundPoint();
  if (!opened || !before.skillPanel) {
    record('D とくぎパネル中の背景クリック', false, `パネルが開かない opened=${opened} skillPanel=${before && before.skillPanel}`);
  } else if (!pt || pt.diag) {
    record('D とくぎパネル中の背景クリック', false, '背景のクリック点が見つからない');
  } else {
    await page.mouse.click(pt.x, pt.y);
    const { queued, s: after } = await attackQueuedSince(before);
    record('D とくぎパネル中の背景クリックで攻撃が出ない', !queued,
      `queued=${queued} skillPanel(after)=${after && after.skillPanel} active=${after && after.active}`);
    await shot('03-skill-panel-background-click.png');
    if (queued) { await clickBtn('btn-defend'); await waitRoundEnd(); }
    else { await clickBtn('btn-skill-close'); await sleep(400); }
  }
}

/* ===== E. アイテムパネル表示中の背景クリック ===== */
{
  await waitCommandReady();
  const opened = await clickBtn('btn-item');
  await sleep(600);
  const before = await stateOf();
  const pt = await backgroundPoint();
  if (!opened || !before.itemPanel) {
    record('E アイテムパネル中の背景クリック', false, `パネルが開かない opened=${opened} itemPanel=${before && before.itemPanel}`);
  } else if (!pt || pt.diag) {
    record('E アイテムパネル中の背景クリック', false, '背景のクリック点が見つからない');
  } else {
    await page.mouse.click(pt.x, pt.y);
    const { queued, s: after } = await attackQueuedSince(before);
    record('E アイテムパネル中の背景クリックで攻撃が出ない', !queued,
      `queued=${queued} itemPanel(after)=${after && after.itemPanel} active=${after && after.active}`);
    await shot('04-item-panel-background-click.png');
    if (queued) { await clickBtn('btn-defend'); await waitRoundEnd(); }
    else { await clickBtn('btn-item-close'); await sleep(400); }
  }
}

/* ===== F. 行動中キャラカードのクリック ===== */
{
  const before = await waitCommandReady();
  const pt = await ev(() => {
    const cards = [...document.querySelectorAll('.ally-card')];
    const name = (typeof activeFighter !== 'undefined' && activeFighter) ? activeFighter.name : null;
    const card = cards.find((c) => name && c.textContent.includes(name))
      || cards.find((c) => c.classList.contains('active'))
      || cards[0];
    if (!card) return null;
    const r = card.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  if (!pt) { record('F キャラカードクリック', false, 'カード座標が取れない'); }
  else {
    await page.mouse.click(pt.x, pt.y);
    const { queued, s: after } = await attackQueuedSince(before);
    record('F キャラカードクリックで攻撃が出ない', !queued,
      `queued=${queued} skillPanel(after)=${after && after.skillPanel} active=${after && after.active}`);
    await shot('05-ally-card-click.png');
    if (queued) { await clickBtn('btn-defend'); await waitRoundEnd(); }
    else if (after && after.skillPanel) { await clickBtn('btn-skill-close'); await sleep(400); }
  }
}

/* ===== G/H. ロックして「こうげき」ボタン → ロック先に当たる ===== */
{
  await waitCommandReady();
  const hpBefore = (await stateOf()).enemies.map((e) => e.hp);
  // 敵B(idx1)をロック
  await ev(() => {
    const chip = document.querySelector('.enemy-target-chip[data-idx="1"]');
    if (chip) chip.click();
  });
  await sleep(400);
  const locked = await stateOf();
  // 主人公: こうげきボタン / カニマン: ぼうぎょ
  // 負荷でクリックが空振りしたりラウンドが空回りしたりした場合に備え、最大3ラウンド試す
  let after = null;
  let attemptLog = [];
  for (let attempt = 0; attempt < 3 && !after; attempt++) {
    const t0 = Date.now();
    const acted = new Set();
    while (Date.now() - t0 < 600000) {
      const st = await stateOf();
      if (!st || st.error) { await sleep(400); continue; }
      if (st.dlg) { await advanceAnyDialogue(); await sleep(250); continue; }
      if (st.resolving) break;
      if (st.atkReady && st.active && !acted.has(st.active)) {
        const okClick = st.active.includes('カニマン')
          ? await clickBtn('btn-defend')
          : await clickBtn('btn-normal-atk');
        attemptLog.push(`${st.active}:${okClick ? 'clicked' : 'click-failed'}`);
        if (okClick) acted.add(st.active);
      }
      await sleep(300);
    }
    // ラウンド実行が終わるまで待つ(HP変化か、実行完了後のコマンド選択復帰で判定)
    const t1 = Date.now();
    let sawResolving = false;
    while (Date.now() - t1 < 900000) {
      const st = await stateOf();
      if (!st || st.error) { await sleep(400); continue; }
      if (st.dlg) { await advanceAnyDialogue(); await sleep(250); continue; }
      if (st.victoryClose) { await ev(() => document.getElementById('btn-battle-victory-close')?.click()); await sleep(400); continue; }
      if (st.resolving) sawResolving = true;
      const hpChanged = st.enemies[1].hp < hpBefore[1] || st.enemies[0].hp < hpBefore[0];
      if (hpChanged && !st.resolving && st.atkReady) { after = st; break; }
      if (sawResolving && !st.resolving && st.atkReady && st.queued.length === 0) break;
      await sleep(500);
    }
    attemptLog.push(`attempt${attempt}: hp=${JSON.stringify((await stateOf())?.enemies?.map((e) => e.hp))}`);
    if (!after) {
      const st = await stateOf();
      if (st && (st.enemies[1].hp < hpBefore[1] || st.enemies[0].hp < hpBefore[0])) after = st;
    }
  }
  const battleLogText = await ev(() => {
    const el = document.getElementById('battle-action-status');
    return el ? el.textContent.slice(-400) : '';
  }).catch(() => '');
  record('G こうげきボタンで攻撃が出る', !!after && after.enemies[1].hp < hpBefore[1],
    `lockedTargetIdx=${locked.targetIdx} hpBefore=${JSON.stringify(hpBefore)} hpAfter=${JSON.stringify(after && after.enemies.map((e) => e.hp))} attempts=${attemptLog.join(' ')} log=${JSON.stringify(battleLogText)}`);
  record('H ロック先(B)だけに当たる', !!after && after.enemies[0].hp === hpBefore[0] && after.enemies[1].hp < hpBefore[1],
    `hpAfter=${JSON.stringify(after && after.enemies.map((e) => e.hp))}`);
  await shot('06-after-button-attack.png');
}

const ng = results.filter((r) => !r.ok);
await writeFile(path.join(OUT, 'report.json'), JSON.stringify({ viewport: `${VW}x${VH}`, results }, null, 2));
console.log(`\n結果: ${results.length - ng.length}/${results.length} OK${ng.length ? ` / NG: ${ng.map((r) => r.id).join(', ')}` : ''}`);
await browser.close();
server.close();
process.exit(ng.length ? 1 : 0);
