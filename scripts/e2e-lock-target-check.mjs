#!/usr/bin/env node
/* =========================================================
   ロック仕様変更と総攻撃のずれ修正の確認 (2026/12/07 追加)

   実ブラウザ (playwright-core + swiftshader) で、いちごスライム2体
   (いちごA / いちごB) と主人公＋カニマンで次を確認する。
   ① 主人公はいちごAをロックして攻撃を選ぶ → ロックをいちごBに変えて
      カニマンが攻撃を選ぶ → 主人公はA、カニマンはBを攻撃する。
   ② 総攻撃のあともロックが開始時点の敵に残る
      (ロックなし総攻撃では選択中の敵へ戻り、ロック中総攻撃ではロックが保たれる)。
   ③ 控えた対象が先に倒れたら、空振りせず次の生存敵へ流れる。

   使い方:
     npm run build
     node scripts/e2e-lock-target-check.mjs
   出力: e2e-report/lock-target/ に report.json とスクリーンショット。
   npm test には含めない (ブラウザが必要なため、他の e2e と同じ扱い)。
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'lock-target');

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
const page = await browser.newPage({ viewport: { width: 844, height: 390 } });
// 起動を軽くするため、通しプレイの終盤セーブを入れて「つづきから」で島へ入る
// (新規開始のオープニング一式を踏まない。パーティは後で主人公＋カニマンに絞る)
const saveDump = JSON.parse(await readFile(path.join(ROOT, '..', 'playthrough-run', 'save-ending.json'), 'utf8'));
await page.addInitScript((dump) => {
  for (const [k, v] of Object.entries(dump)) {
    try { localStorage.setItem(k, v); } catch (e) { /* noop */ }
  }
  // Service Worker の更新でページが再読み込みされると戦闘が消えるため、登録を無効化する
  // (配信はこのスクリプトのサーバーが担うので SW は不要)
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
  // ページ遷移(更新バナーの再読み込み等)で実行コンテキストが壊れたら、落ち着くまで再試行する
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
  try { await page.screenshot({ path: path.join(OUT, name), timeout: 90000 }); }
  catch (e) { console.log(`  [shot失敗] ${name}: ${String(e.message || e).slice(0, 120)}`); }
}

/* ---------- 共通の駆動部品 ---------- */
const battleStateOf = () => ev(() => {
  if (typeof battleState === 'undefined' || !battleState) return null;
  return {
    enemies: battleState.enemies.map((e) => ({ name: e.type.name, hp: Math.ceil(e.hp), maxHp: Math.ceil(e.maxHp) })),
    fighters: (typeof window.getAllFighters === 'function') ? window.getAllFighters().map((f) => f.name) : [],
    targetIdx: battleState.targetIdx,
    isLockedOn: !!battleState.isLockedOn,
    resolving: !!window.isBattleResolving,
    active: (typeof activeFighter !== 'undefined' && activeFighter) ? activeFighter.name : null,
    atkReady: (() => { const b = document.getElementById('btn-normal-atk'); return !!b && b.offsetParent !== null && !b.disabled; })(),
    allOutReady: (() => { const b = document.getElementById('btn-all-out'); return !!b && b.offsetParent !== null && !b.disabled; })(),
    dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
    dlgText: (document.getElementById('dialogue-box')?.textContent || '').replace(/\s+/g, ' ').slice(0, 100),
    victoryClose: (() => { const x = document.getElementById('btn-battle-victory-close'); return !!x && x.offsetParent !== null; })(),
    denpaNext: (() => { const x = document.getElementById('btn-denpa-status-next'); return !!x && x.offsetParent !== null; })(),
    notice: (() => { const x = document.getElementById('daily-notice-modal'); return !!x && x.getAttribute('aria-hidden') !== 'true' && getComputedStyle(x).display !== 'none'; })(),
    loginBonus: (() => { const x = document.getElementById('login-bonus-modal'); return !!x && getComputedStyle(x).display !== 'none'; })(),
  };
}).catch(() => ({ error: true }));

/** 島到着時のポップアップ(ログインボーナス→今日のお知らせ)を閉じる */
async function dismissPopups() {
  await ev(() => {
    const lb = document.getElementById('login-bonus-modal');
    if (lb && getComputedStyle(lb).display !== 'none') document.getElementById('btn-login-bonus-claim')?.click();
    const dn = document.getElementById('daily-notice-modal');
    if (dn && dn.getAttribute('aria-hidden') !== 'true' && getComputedStyle(dn).display !== 'none') document.getElementById('btn-daily-notice-ok')?.click();
  }).catch(() => {});
}

/** 会話を進める: 送り関数・会話ボックスのクリック・選択肢の先頭クリックを試す */
async function advanceAnyDialogue() {
  await ev(() => {
    if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
    const box = document.getElementById('dialogue-box');
    if (box) box.click();
    const choice = document.querySelector('#shrine-quiz-modal button, .dialogue-choice-btn, [data-choice]');
    if (choice && choice.getClientRects().length > 0) choice.click();
  }).catch(() => {});
  await page.mouse.click(640, 640).catch(() => {});
}

async function drainDialogues(maxMs = 30000) {
  const t0 = Date.now();
  while (Date.now() - t0 < maxMs) {
    const s = await ev(() => ({
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      victoryClose: (() => { const x = document.getElementById('btn-battle-victory-close'); return !!x && x.offsetParent !== null; })(),
      denpaNext: (() => { const x = document.getElementById('btn-denpa-status-next'); return !!x && x.offsetParent !== null; })(),
      notice: (() => { const x = document.getElementById('daily-notice-modal'); return !!x && x.getAttribute('aria-hidden') !== 'true' && getComputedStyle(x).display !== 'none'; })(),
      loginBonus: (() => { const x = document.getElementById('login-bonus-modal'); return !!x && getComputedStyle(x).display !== 'none'; })(),
    })).catch(() => null);
    if (!s) { await sleep(400); continue; }
    if (s.dlg) { await advanceAnyDialogue(); await sleep(250); continue; }
    if (s.notice || s.loginBonus) { await dismissPopups(); await sleep(400); continue; }
    if (s.victoryClose) { await ev(() => document.getElementById('btn-battle-victory-close')?.click()); await sleep(400); continue; }
    if (s.denpaNext) { await ev(() => document.getElementById('btn-denpa-status-next')?.click()); await sleep(400); continue; }
    return true;
  }
  return false;
}

/**
 * 1ラウンドを駆動する。actions = { hero: async () => {...}, kani: async () => {...} }。
 * 誰の番が先に来ても、その味方の行動を実行する(選択順に依存しない)。
 * 全員の選択が終わって実行に入ったら、ラウンド終了まで待って状態を返す。
 */
async function runRound(actions, maxMs = 900000) {
  const done = new Set();
  const t0 = Date.now();
  let lastState = null;
  while (Date.now() - t0 < maxMs) {
    const s = await battleStateOf();
    if (s) lastState = s;
    if (s && s.error) { await sleep(800); continue; }
    if (!s) { await drainDialogues(20000); return null; }
    if (s.dlg) { await advanceAnyDialogue(); await sleep(250); continue; }
    if (s.notice || s.loginBonus) { await dismissPopups(); await sleep(400); continue; }
    if (s.victoryClose) { await ev(() => document.getElementById('btn-battle-victory-close')?.click()); await sleep(400); continue; }
    if (s.denpaNext) { await ev(() => document.getElementById('btn-denpa-status-next')?.click()); await sleep(400); continue; }
    if (s.resolving) return waitRoundEnd();
    if (s.atkReady && s.active) {
      const who = s.active.includes('カニマン') ? 'kani' : 'hero';
      if (actions[who] && !done.has(who)) {
        const beforeActive = s.active;
        // クリックが効かなかった場合に備え、選択が進むまで最大3回試す
        for (let attempt = 0; attempt < 3; attempt++) {
          await actions[who]();
          let progressed = false;
          for (let i = 0; i < 20; i++) {
            await sleep(300);
            const s2 = await battleStateOf().catch(() => null);
            if (!s2 || s2.resolving || s2.active !== beforeActive || !s2.atkReady) { progressed = true; break; }
          }
          if (progressed) break;
        }
        done.add(who);
        continue;
      }
    }
    await sleep(400);
  }
  throw new Error(`ラウンドを駆動できない lastState=${JSON.stringify(lastState)}`);
}

/** ラウンド実行が終わり、次のコマンド選択か戦闘終了になるまで待つ */
async function waitRoundEnd(maxMs = 1500000) {
  const t0 = Date.now();
  let sawResolving = false;
  let lastState = null;
  while (Date.now() - t0 < maxMs) {
    const s = await battleStateOf();
    if (s) lastState = s;
    if (s && s.error) { await sleep(800); continue; }
    if (!s) { await drainDialogues(20000); return null; } // 戦闘終了
    if (s.dlg) { await advanceAnyDialogue(); await sleep(250); continue; }
    if (s.notice || s.loginBonus) { await dismissPopups(); await sleep(400); continue; }
    if (s.victoryClose) { await ev(() => document.getElementById('btn-battle-victory-close')?.click()); await sleep(400); continue; }
    if (s.denpaNext) { await ev(() => document.getElementById('btn-denpa-status-next')?.click()); await sleep(400); continue; }
    if (s.resolving) sawResolving = true;
    if (sawResolving && !s.resolving && s.atkReady) return s;
    if (!sawResolving && s.atkReady) { await sleep(400); continue; }
    await sleep(500);
  }
  throw new Error(`ラウンドが終わらない lastState=${JSON.stringify(lastState)}`);
}

const clickChip = (idx) => ev((i) => {
  const chip = document.querySelector(`.enemy-target-chip[data-idx="${i}"]`);
  if (!chip) throw new Error(`敵チップ ${i} が無い`);
  chip.click();
}, idx);
async function clickBattleBtn(id) {
  // ボタンが有効になるまで待ってから押す(disabled のうちに押すと空振りする)。
  // 会話が残っているとボタンが無効のままになるので、待つ間に会話も送る。
  for (let i = 0; i < 200; i++) {
    const s = await battleStateOf().catch(() => null);
    if (s && s.dlg) { await advanceAnyDialogue(); await sleep(250); continue; }
    if (s && (s.notice || s.loginBonus)) { await dismissPopups(); await sleep(400); continue; }
    const ok = await ev((bid) => {
      const b = document.getElementById(bid);
      if (!b || b.disabled) return false;
      const cs = getComputedStyle(b);
      if (cs.display === 'none' || cs.visibility === 'hidden') return false;
      b.click();
      return true;
    }, id).catch(() => false);
    if (ok) return;
    if (i % 20 === 19) {
      const diag = await ev((bid) => {
        const b = document.getElementById(bid);
        return {
          btn: b ? { disabled: b.disabled, display: getComputedStyle(b).display } : null,
          active: (typeof activeFighter !== 'undefined' && activeFighter) ? activeFighter.name : null,
          turnQueue: (typeof turnQueue !== 'undefined') ? turnQueue.map((f) => f.name) : null,
          queued: (typeof queuedFighters !== 'undefined') ? queuedFighters.map((f) => f.name) : null,
          resolving: !!window.isBattleResolving,
          dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : null,
          dlgText: (document.getElementById('dialogue-box')?.textContent || '').replace(/\s+/g, ' ').slice(0, 80),
        };
      }, id).catch((e) => ({ error: String(e.message || e).slice(0, 100) }));
      console.log(`  [diag click ${id}] ${JSON.stringify(diag)}`);
    }
    await sleep(300);
  }
  throw new Error(`${id} が押せない`);
}
const clickAtk = () => clickBattleBtn('btn-normal-atk');
// 総攻撃の実ボタンは胃袋パネルの btn-normal-all-out(btn-all-out は非表示の判定用)
async function clickAllOut() {
  try { await clickBattleBtn('btn-normal-all-out'); return; } catch (e) { /* フォールバックへ */ }
  await ev(() => { const b = document.getElementById('btn-all-out'); if (b && !b.disabled) b.click(); });
}

/** いちごスライム2体との戦闘を始める。hpA/hpB で各個体のHPを指定する */
async function startStrawberryBattle(hpA, hpB) {
  await ev(({ hpA, hpB }) => {
    const type = ENEMY_TYPES.find((t) => t.name === 'いちごスライム');
    if (!type) throw new Error('いちごスライムが見つからない');
    const seed = {
      type, hp: hpA, maxHp: hpA, alive: true, isBoss: false, mesh: null,
      eventGroupSize: 2, atkDebuffMult: 1, atkDebuffTurns: 0, bound: false,
    };
    startBattle(seed);
    // 2体目(いちごB)のHPは戦闘開始直後にそろえる
    const tune = () => {
      if (window.__lockTuneStop) return true;
      if (typeof battleState !== 'undefined' && battleState && battleState.enemies.length === 2) {
        battleState.enemies[0].hp = hpA; battleState.enemies[0].maxHp = Math.max(hpA, 600);
        battleState.enemies[1].hp = hpB; battleState.enemies[1].maxHp = Math.max(hpB, 600);
        battleState.enemies.forEach((e) => { e.atk = 1; e.mp = 0; e.maxMp = 0; }); // 回復とくぎでHPが戻らないようMPを封じる
        // 戦闘用に組み直された味方の数値をそろえる(主人公が先に行動し、ダメージは30前後)
        const fs = window.getAllFighters();
        fs.forEach((f) => { f.hp = f.maxHp = 9999; f.atk = 30; });
        const hero = fs.find((f) => f.isTrainer) || fs[0];
        const kani = fs.find((f) => f.name && f.name.includes('カニマン'));
        if (hero) hero.spd = 60;
        if (kani) kani.spd = 40;
        return true;
      }
      return false;
    };
    window.__lockTuneStop = false;
    if (!tune()) {
      const iv = setInterval(() => { if (tune()) clearInterval(iv); }, 100);
      window.__lockTuneIv = iv;
      setTimeout(() => clearInterval(iv), 30000);
    }
  }, { hpA, hpB });
  const t0 = Date.now();
  let lastDiagAt = 0;
  while (Date.now() - t0 < 300000) {
    const s = await battleStateOf();
    if (Date.now() - lastDiagAt > 15000) {
      lastDiagAt = Date.now();
      console.log(`  [diag startBattle] ${JSON.stringify(s)}`);
    }
    if (s && s.enemies && s.enemies.length === 2) {
      // 戦闘セットアップで敵が組み直される場合があるため、HPがそろうまで毎回そろえ直す
      const tuned = await ev(({ hpA, hpB }) => {
        if (typeof battleState === 'undefined' || !battleState || battleState.enemies.length !== 2) return false;
        battleState.enemies[0].hp = hpA; battleState.enemies[0].maxHp = Math.max(hpA, 600);
        battleState.enemies[1].hp = hpB; battleState.enemies[1].maxHp = Math.max(hpB, 600);
        battleState.enemies.forEach((e) => { e.atk = 1; e.mp = 0; e.maxMp = 0; }); // 回復とくぎでHPが戻らないようMPを封じる
        const fs = window.getAllFighters();
        fs.forEach((f) => { f.hp = f.maxHp = 9999; f.atk = 30; });
        const hero = fs.find((f) => f.isTrainer) || fs[0];
        const kani = fs.find((f) => f.name && f.name.includes('カニマン'));
        if (hero) hero.spd = 60;
        if (kani) kani.spd = 40;
        return battleState.enemies[0].hp === hpA && battleState.enemies[1].hp === hpB;
      }, { hpA, hpB }).catch(() => false);
      if (tuned && s.atkReady) {
        const s2 = await battleStateOf();
        if (s2 && s2.enemies[0].hp === hpA && s2.enemies[1].hp === hpB) {
          // 以後のHP調整を止める(戦闘中のダメージを上書きしないため)
          await ev(() => { window.__lockTuneStop = true; if (window.__lockTuneIv) clearInterval(window.__lockTuneIv); }).catch(() => {});
          return s2;
        }
      }
    }
    if (s && s.dlg) { await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); }
    await sleep(500);
  }
  throw new Error('戦闘が始まらない');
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
    await page.mouse.click(422, 195).catch(() => {});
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
    })).catch(() => null);
    if (!s) { await sleep(1000); continue; }
    if (s.dlg) { await advanceAnyDialogue(); await sleep(200); continue; }
    if (s.island && s.overlay) break;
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
  saveGame(false);
  return { ok: true, fighters: fighters.map((f) => f.name) };
});
record('seed', seed.ok, JSON.stringify(seed));

/* ステージ1のフィールドへ入る(戦闘の背景・進行の前提をそろえる) */
await ev(() => { closeIslandOverlay(); reloadCurrentStage(1); });
await sleep(2500);
await drainDialogues(60000);

/* ===== 3. 戦闘1: ②(ロックなし総攻撃) → ①(いちごA/B) → ②(ロック中総攻撃) ===== */
// 敵HPは終盤セーブの装備込みダメージでも戦闘が終わらないよう大きくする
let s = await startStrawberryBattle(99999, 99999);
record('battle1-start', s.enemies.length === 2 && s.targetIdx === 0 && s.isLockedOn === false,
  `enemies=${JSON.stringify(s.enemies)} targetIdx=${s.targetIdx} locked=${s.isLockedOn}`);
await shot('00-battle1-start.png');

// ②-1: ロックなしで総攻撃。終わったあと選択中の敵(いちごA=idx0)へ戻ること。
// 総攻撃は単体集中(公開済み仕様)なので、ダメージはAだけに入る。
s = await runRound({ hero: async () => { await clickAllOut(); }, kani: async () => { await clickAllOut(); } });
record('② ロックなし総攻撃のあと選択中の敵へ戻る',
  !!s && s.targetIdx === 0 && s.isLockedOn === false && s.enemies[0].hp < 99999 && s.enemies[1].hp === 99999,
  `targetIdx=${s?.targetIdx} locked=${s?.isLockedOn} hp=${JSON.stringify(s?.enemies)} fighters=${JSON.stringify(s?.fighters)}`);
if (!s) throw new Error('②-1 のあと戦闘が終わっていた(想定外)');
await shot('01-after-allout-unlocked.png');

// ①: 主人公はいちごAをロックして攻撃 → ロックをBに変えてカニマンが攻撃
const before1 = s.enemies.map((e) => e.hp);
s = await runRound({
  hero: async () => { await clickChip(0); await clickAtk(); },
  kani: async () => { await clickChip(1); await clickAtk(); },
});
const dmgA = before1[0] - s.enemies[0].hp;
const dmgB = before1[1] - s.enemies[1].hp;
// 旧仕様(実行時対象)では主人公もBを攻撃し、Aへのダメージは0になる。Aにダメージが入ることが固定の証拠。
record('① 主人公はA、カニマンはBを攻撃する',
  dmgA > 0 && dmgB > 0,
  `Aへのダメージ=${dmgA} Bへのダメージ=${dmgB} hp=${JSON.stringify(s.enemies)} fighters=${JSON.stringify(s.fighters)}`);
record('① ラウンド終了時点でもロックが生きている敵に残る', s.isLockedOn === true && (s.targetIdx === 0 || s.targetIdx === 1),
  `targetIdx=${s.targetIdx} locked=${s.isLockedOn}`);
await shot('02-after-split-targets.png');

// ②-2: いちごBをロックしたまま総攻撃。終わったあともBのロックが残ること
s = await runRound({
  hero: async () => { await clickChip(1); await clickAllOut(); },
  kani: async () => { await clickChip(1); await clickAllOut(); },
});
record('② ロック中総攻撃のあともロックが残る',
  !!s && s.targetIdx === 1 && s.isLockedOn === true && s.enemies[1].hp > 0,
  `targetIdx=${s?.targetIdx} locked=${s?.isLockedOn} hp=${JSON.stringify(s?.enemies)}`);
await shot('03-after-allout-locked.png');

/* 戦闘1を終わらせる */
await ev(() => { if (typeof battleState !== 'undefined' && battleState) battleState.enemies.forEach((e) => { e.hp = 1; }); });
await runRound({ hero: async () => { await clickAllOut(); }, kani: async () => { await clickAllOut(); } });
await drainDialogues(60000);
record('battle1-end', (await battleStateOf()) === null, '戦闘1が終わった');

/* ===== 4. 戦闘2: ③ 控えた対象が先に倒れたら次の敵へ流れる ===== */
s = await startStrawberryBattle(5, 99999);
// 主人公・カニマンともいちごAを対象に攻撃を選ぶ。実行は主人公が先(速さ60>40)でAを倒し、
// カニマンの控えた対象(A)は実行前に倒れているため、Bへ流れるはず。
s = await runRound({
  hero: async () => { await clickChip(0); await clickAtk(); },
  kani: async () => { await clickChip(0); await clickAtk(); },
});
record('③ 対象が先に倒れたら次の敵へ流れる(空振りしない)',
  !!s && s.enemies.length === 1 && s.enemies[0].hp < 99999,
  `enemies=${JSON.stringify(s?.enemies)} targetIdx=${s?.targetIdx} locked=${s?.isLockedOn}`);
record('③ 倒れた敵へのロックは外れ、次の敵を指す',
  !!s && s.targetIdx === 0 && s.isLockedOn === false,
  `targetIdx=${s?.targetIdx} locked=${s?.isLockedOn}`);
await shot('04-after-retarget.png');

await writeFile(path.join(OUT, 'report.json'), JSON.stringify({ results }, null, 2));
const ng = results.filter((r) => !r.ok);
console.log(`\n結果: ${results.length - ng.length}/${results.length} OK`);
await browser.close();
server.close();
process.exit(ng.length ? 1 : 0);
