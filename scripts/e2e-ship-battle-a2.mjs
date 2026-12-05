#!/usr/bin/env node
/* =========================================================
   船バトル Phase A2 の実ブラウザ通し確認 (2026/12/06 追加)

   目的: 大砲フェーズ → 接舷 → 甲板戦 (カビカビ船長戦) → フィナーレ
         (報酬・仲間・記録) → 文脈復元までを、実際のブラウザで1周する。
   手順:
     新規ゲーム → 島 → 仲間を1体シード (弾と甲板戦の戦力) →
     startShipBattleEvent101() で大砲フェーズ開始 →
     finishShipBattle(state, 'sunk') で接舷を発生させる (大砲の腕前は
     A1 のテストと目視の範囲。ここでは接続の通し確認に絞る) →
     接舷演出のあと甲板戦が始まること、文脈が 101/bossArena に
     切り替わっていること、開幕斉射が予約されていないことを確認 →
     敵HPを1にして通常攻撃で倒し、勝利後に wreckClears が増えること、
     船バトルの記録が1回だけ付くこと、文脈が元に戻ることを確認。
   使い方:
     npm run build && node scripts/e2e-ship-battle-a2.mjs
   出力: e2e-report/ship-battle-a2/ にスクリーンショット。
   npm test には含めない (ブラウザが必要なため、他の e2e と同じ扱い)。
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'ship-battle-a2');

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
let passed = 0, failed = 0;
function check(name, cond, extra = '') {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name} ${extra}`); }
}

const browser = await chromium.launch({
  headless: true,
  args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
await ctx.addInitScript(() => {
  try { localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({ renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 30 })); } catch (e) { /* noop */ }
});
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('  [pageerror]', String(e).slice(0, 300)));
const ev = (fn) => page.evaluate(fn);

async function waitForIsland(timeoutMs = 300000) {
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > timeoutMs) throw new Error('島への到着がタイムアウト');
    const s = await ev(() => ({
      cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : (window.dialogueOpen || false),
      island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
    }));
    if (s.dlg) { await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); await sleep(120); continue; }
    if (!s.cut && s.island && Date.now() - t0 > 4000) break;
    await sleep(400);
  }
  await sleep(1000);
  await ev(() => {
    const m = document.getElementById('login-bonus-modal');
    if (m && m.offsetParent !== null) {
      const b = document.getElementById('btn-login-bonus-close') || m.querySelector('.btn');
      if (b) b.click();
    }
  }).catch(() => {});
  await sleep(400);
}

/** 会話を送りながら、条件が真になるまで待つ */
async function advanceUntil(pred, timeoutMs, label) {
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > timeoutMs) throw new Error(`タイムアウト: ${label}`);
    const dlg = await ev(() => (typeof dialogueOpen !== 'undefined' ? dialogueOpen : (window.dialogueOpen || false)));
    if (dlg) { await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); await sleep(150); continue; }
    if (await pred()) return;
    await sleep(350);
  }
}

try {
  await page.goto(BASE, { waitUntil: 'load', timeout: 120000 });
  await page.waitForSelector('#btn-title-new', { state: 'visible', timeout: 60000 });
  await ev(() => document.getElementById('btn-title-new').click());
  await page.waitForSelector('#btn-appearance-start', { state: 'visible', timeout: 30000 });
  await ev(() => document.getElementById('btn-appearance-start').click());
  await waitForIsland();
  console.log('島に到着');

  /* 仲間を1体シードして、パーティを戦える状態にする (テスト用の足場) */
  const seed = await ev(() => {
    const t = ENEMY_TYPES.find(x => x.name === 'カニマン');
    if (!t) return { ok: false, why: 'カニマン not found' };
    let m = null;
    if (typeof deserializeMonster === 'function') {
      m = deserializeMonster({ typeName: 'カニマン', hp: 300, maxHp: 300, atk: 60, level: 20, exp: 0, rarity: 3, mp: 60, maxMp: 60, evolved: false, freshnessElapsedMs: 0, equips: { '頭': null, '服': null, '足': null } }, () => null);
    }
    if (!m) return { ok: false, why: 'deserialize failed' };
    party.push(m);
    // 主人公側も落とされないよう底上げ (接続の確認が目的のため)
    if (typeof window.getPlayerFighters === 'function') {
      window.getPlayerFighters().forEach(f => { f.maxHp = Math.max(f.maxHp, 500); f.hp = f.maxHp; });
    }
    return { ok: true, party: party.length };
  });
  check('仲間をシードできた', seed.ok && seed.party >= 1, JSON.stringify(seed));

  const before = await ev(() => ({
    stageNo: window.currentStageNo ?? null,
    mapMode: window.currentMapMode ?? null,
    wreckClears: (typeof eventGardenProgress !== 'undefined' && eventGardenProgress) ? (eventGardenProgress.wreckClears || 0) : null,
    plays: typeof window.getShipBattleRecord === 'function' ? window.getShipBattleRecord().plays : null,
    coins: typeof window.coins === 'number' ? window.coins : null,
  }));
  console.log('開始前の状態:', JSON.stringify(before));

  /* 大砲フェーズ開始 */
  const started = await ev(() => window.startShipBattleEvent101());
  check('船バトルが始まる', started === true);
  await sleep(1200);
  const cannon = await ev(() => ({
    active: window.isShipBattleActive(),
    overlay: document.getElementById('ship-battle-overlay')?.style.display,
  }));
  check('大砲フェーズの画面が出る', cannon.active === true && cannon.overlay === 'flex', JSON.stringify(cannon));
  await page.screenshot({ path: path.join(OUT, '01-cannon.png') });

  /* 接舷を発生させる (大砲フェーズの決着を直接呼ぶ) */
  await ev(() => { finishShipBattle(shipBattle, 'sunk'); });
  await sleep(600);
  const boarding = await ev(() => ({ phase: typeof shipBattle !== 'undefined' && shipBattle ? shipBattle.phase : null }));
  check('接舷演出に入る', boarding.phase === 'boarding', JSON.stringify(boarding));
  await page.screenshot({ path: path.join(OUT, '02-boarding.png') });

  /* 接舷演出のあと、甲板戦が始まる */
  await advanceUntil(async () => {
    const s = await ev(() => ({
      battle: typeof battleState !== 'undefined' && !!battleState,
      shipActive: window.isShipBattleActive(),
    }));
    return s.battle && !s.shipActive;
  }, 60000, '甲板戦の開始');
  const deck = await ev(() => ({
    deckCtx: window.isShipBattleDeckBattle(),
    stageNo: window.currentStageNo ?? null,
    mapMode: window.currentMapMode ?? null,
    enemyName: (typeof battleState !== 'undefined' && battleState && battleState.enemies && battleState.enemies[0]) ? battleState.enemies[0].type.name : null,
    enemyCount: (typeof battleState !== 'undefined' && battleState) ? battleState.enemies.length : 0,
    barrage: typeof captainBarragePending !== 'undefined' ? captainBarragePending : null,
  }));
  check('甲板戦の文脈が立っている', deck.deckCtx === true, JSON.stringify(deck));
  check('文脈が 101 / bossArena に切り替わっている', deck.stageNo === 101 && deck.mapMode === 'bossArena', JSON.stringify(deck));
  check('敵はカビカビ船長1体', deck.enemyName === 'カビカビ船長' && deck.enemyCount === 1, JSON.stringify(deck));
  check('開幕斉射は予約されていない', deck.barrage === false, JSON.stringify(deck));
  await page.screenshot({ path: path.join(OUT, '03-deck-battle.png') });

  /* 甲板戦に勝つ: 敵HPを1にして、コマンドが有効な間「こうげき」を押し続ける */
  await advanceUntil(async () => {
    const s = await ev(() => {
      const b = document.getElementById('btn-normal-atk');
      return { ready: !!b && b.offsetParent !== null && !b.disabled, battle: typeof battleState !== 'undefined' && !!battleState };
    });
    return s.ready;
  }, 90000, '甲板戦のコマンド有効化');
  await ev(() => {
    if (typeof battleState !== 'undefined' && battleState) {
      battleState.enemies.forEach(e => { e.hp = 1; });
    }
    if (typeof window.getPlayerFighters === 'function') {
      window.getPlayerFighters().forEach(f => { f.hp = f.maxHp; });
    }
  });
  const t0 = Date.now();
  let battleEnded = false;
  const dumps = [];
  while (Date.now() - t0 < 300000) {
    const s = await ev(() => {
      const b = document.getElementById('btn-normal-atk');
      return {
        battle: typeof battleState !== 'undefined' && !!battleState,
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : (window.dialogueOpen || false),
        denpaNext: (() => { const x = document.getElementById('btn-denpa-status-next'); return !!x && x.offsetParent !== null; })(),
        victoryClose: (() => { const x = document.getElementById('btn-battle-victory-close'); return !!x && x.offsetParent !== null; })(),
        btnReady: !!b && b.offsetParent !== null && !b.disabled,
        enemies: (typeof battleState !== 'undefined' && battleState) ? battleState.enemies.map(e => `${e.name}:${Math.ceil(e.hp)}/${e.maxHp}`) : [],
        fighters: (typeof window.getPlayerFighters === 'function') ? window.getPlayerFighters().map(f => `${f.name}:${Math.ceil(f.hp)}${f.statusAilment ? '(' + f.statusAilment + ')' : ''}`) : [],
      };
    }).catch(() => null);
    if (!s) { await sleep(1000); continue; }
    if (!s.battle) { battleEnded = true; break; }
    dumps.push(JSON.stringify(s));
    if (dumps.length > 40) dumps.shift();
    if (s.dlg) { await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); await sleep(150); continue; }
    if (s.denpaNext) { await ev(() => { const b = document.getElementById('btn-denpa-status-next'); if (b) b.click(); }).catch(() => {}); await sleep(400); continue; }
    if (s.victoryClose) { await ev(() => { const b = document.getElementById('btn-battle-victory-close'); if (b) b.click(); }).catch(() => {}); await sleep(400); continue; }
    // テスト用の下支え: 敵は瀕死を維持し、味方は落とさない (勝敗の検証はフィナーレ側で行う)
    await ev(() => {
      if (typeof battleState !== 'undefined' && battleState) battleState.enemies.forEach(e => { e.hp = 1; });
      if (typeof window.getPlayerFighters === 'function') window.getPlayerFighters().forEach(f => { if (f.hp < f.maxHp) f.hp = f.maxHp; });
    }).catch(() => {});
    if (s.btnReady) {
      await ev(() => { const b = document.getElementById('btn-normal-atk'); if (b) b.click(); }).catch(() => {});
    }
    await sleep(800);
  }
  if (!battleEnded) console.log('  [win-loop dumps]\n' + dumps.slice(-12).join('\n'));
  check('甲板戦が決着する', battleEnded);
  await page.screenshot({ path: path.join(OUT, '04-after-victory.png') });

  /* 戦闘終了まで、レベルアップ表示と勝利リザルトを送り続ける */
  {
    const t1 = Date.now();
    let ended = false;
    while (Date.now() - t1 < 180000) {
      const s = await ev(() => ({
        battle: typeof battleState !== 'undefined' && !!battleState,
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : (window.dialogueOpen || false),
        denpaNext: (() => { const b = document.getElementById('btn-denpa-status-next'); return !!b && b.offsetParent !== null; })(),
        victoryClose: (() => { const b = document.getElementById('btn-battle-victory-close'); return !!b && b.offsetParent !== null; })(),
      }));
      if (!s.battle) { ended = true; break; }
      if (s.dlg) { await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); await sleep(150); continue; }
      if (s.denpaNext) { await ev(() => { const b = document.getElementById('btn-denpa-status-next'); if (b) b.click(); }).catch(() => {}); await sleep(400); continue; }
      if (s.victoryClose) { await ev(() => { const b = document.getElementById('btn-battle-victory-close'); if (b) b.click(); }).catch(() => {}); await sleep(400); continue; }
      await sleep(500);
    }
    check('戦闘が終了する', ended);
  }
  await sleep(1500);
  const after = await ev(() => ({
    stageNo: window.currentStageNo ?? null,
    mapMode: window.currentMapMode ?? null,
    deckCtx: window.isShipBattleDeckBattle(),
    wreckClears: (typeof eventGardenProgress !== 'undefined' && eventGardenProgress) ? (eventGardenProgress.wreckClears || 0) : null,
    record: typeof window.getShipBattleRecord === 'function' ? window.getShipBattleRecord() : null,
    coins: typeof window.coins === 'number' ? window.coins : null,
    hasCheese: (() => {
      const all = [];
      if (typeof party !== 'undefined') all.push(...party);
      if (typeof box !== 'undefined') all.push(...box);
      return all.some(f => f && (f.name === 'ブルーチーズの精' || (f.typeRef && f.typeRef.name === 'ブルーチーズの精')));
    })(),
  }));
  console.log('終了後の状態:', JSON.stringify(after));
  check('文脈が元に戻る', after.stageNo === before.stageNo && after.mapMode === before.mapMode, JSON.stringify(after));
  check('甲板戦の文脈が片付いている', after.deckCtx === false);
  check('クリア回数が1回だけ増える', after.wreckClears === (before.wreckClears || 0) + 1, JSON.stringify(after));
  check('船バトルの記録は1回だけ付く', after.record && after.record.plays === (before.plays || 0) + 1, JSON.stringify(after.record));
  check('ベストランクが記録される', !!after.record && ['S', 'A', 'B'].includes(after.record.bestRank), JSON.stringify(after.record));
  check('ブルーチーズの精が仲間になる', after.hasCheese === true);
  check('コインが増える (クリア報酬+ランク報酬)', typeof after.coins === 'number' && typeof before.coins === 'number' && after.coins > before.coins, `before=${before.coins} after=${after.coins}`);
  await page.screenshot({ path: path.join(OUT, '05-restored.png') });
} catch (err) {
  failed++;
  console.log('  [FAIL] 例外:', String(err).slice(0, 400));
  await page.screenshot({ path: path.join(OUT, 'error.png') }).catch(() => {});
} finally {
  await browser.close();
  server.close();
}

console.log(`\n[e2e-ship-battle-a2] ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
