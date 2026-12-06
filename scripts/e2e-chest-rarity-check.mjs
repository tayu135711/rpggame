// 宝箱レア度 (ブロンズ/銀/金/ボスの金) の実ブラウザ確認 (2026/12/06)
//   ① 4種の宝箱を並べて見た目 (色分け) を撮影し、rarity フィールドを確認する
//   ② ブロンズ=コイン / 銀=回復薬 / 金=家具 を重み固定で開け、「一宝箱には一景品」を確認する
//   ③ ボスの金: 初回は証だけ、再戦 (再出現) は装備1品 (王のろうそく冠)
//   ④ 開封済みの通常宝箱は復活せず、ボス宝箱だけ再出現する。セーブ→再読込後も同じ
// 足場としてステージ1のフィールドに検証用の宝箱を置く (配置そのものは単体テストが担保)。
// 使い方: npm run build のあと node scripts/e2e-chest-rarity-check.mjs
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'chest-rarity');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8966;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`;
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/`;

let passed = 0, failed = 0;
const LOG_FILE = path.join(OUT, 'check-progress.log');
fs.writeFileSync(LOG_FILE, '');
function logLine(s) { console.log(s); try { fs.appendFileSync(LOG_FILE, s + '\n'); } catch (e) {} }
function check(name, ok, detail) {
  if (ok) { passed++; logLine('  [PASS] ' + name); }
  else { failed++; logLine('  [FAIL] ' + name + (detail ? ' — ' + detail : '')); }
}

let browser = null;
try {
  {
    // fetch (undici) は接続直後の切断でプロセスごと落ちることがあるため http で確認する
    const probe = () => new Promise((resolve) => {
      const req = http.get(BASE, (res) => { res.resume(); resolve(res.statusCode === 200); });
      req.on('error', () => resolve(false));
      req.setTimeout(3000, () => { req.destroy(); resolve(false); });
    });
    const t0 = Date.now();
    for (;;) {
      if (await probe()) break;
      if (Date.now() - t0 > 60000) throw new Error('配信サーバーが起動しない');
      await sleep(500);
    }
  }
  browser = await chromium.launch({
    executablePath: CHROME,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
  });
  // Service Worker は止めない (初回ロード後の SW リロードを経ないと
  // タイトルが操作可能にならないため。main側E2Eの知見)
  const ctx = await browser.newContext({ viewport: { width: 960, height: 600 } });
  const page = await ctx.newPage();
  // 音声・画像は検証対象外なので読み込まず、メモリと時間を節約する
  await page.route('**/*.mp3', (route) => route.abort());
  await page.route('**/*.{png,jpg,jpeg,webp}', (route) => route.abort());
  page.on('pageerror', (e) => logLine('[pageerror] ' + String(e).slice(0, 300)));
  page.on('crash', () => logLine('[crash] renderer crashed'));
  const ev = (fn, arg) => page.evaluate(fn, arg);
  // 混雑環境では evaluate が長く返らないことがある。タイムアウト付きで回す
  const evT = (fn, arg, ms = 40000) => Promise.race([
    page.evaluate(fn, arg).catch(() => null),
    sleep(ms).then(() => null),
  ]);

  const drainDialogues = async (maxMs = 20000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < maxMs) {
      // お知らせ・ログインボーナスのモーダルが会話送りを塞ぐため先に閉じる
      const closedModal = await evT(() => {
        const notice = document.getElementById('daily-notice-modal');
        if (notice && notice.classList.contains('show')) {
          document.getElementById('btn-daily-notice-ok')?.click();
          return true;
        }
        const lb = document.getElementById('btn-login-bonus-close');
        if (lb && lb.getClientRects().length > 0) { lb.click(); return true; }
        return false;
      });
      if (closedModal) { await sleep(300); continue; }
      const dlg = await evT(() => (typeof dialogueOpen !== 'undefined' ? dialogueOpen : false));
      if (dlg === false) return true;
      if (dlg) {
        // クイズ等の選択肢が出ていたら先頭を選ぶ (advanceDialogue では進まない)
        const picked = await evT(() => {
          const b = document.querySelector('.quiz-option-btn');
          if (b) { b.click(); return true; }
          return false;
        });
        if (!picked) await evT(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
      }
      await sleep(250);
    }
    return false;
  };

  // 新タイトル導線: 「タップしてスタート」を押してメニューを開く
  const tapTitleToMenu = async () => {
    const t0 = Date.now();
    for (;;) {
      const st = await evT(() => {
        const tap = document.getElementById('title-tap-start');
        const menuOpen = document.getElementById('title-screen')?.classList.contains('title-menu-open')
          || document.querySelector('.title-menu-open') !== null;
        return { tapVisible: !!tap && tap.getClientRects().length > 0 && getComputedStyle(tap).display !== 'none', menuOpen };
      });
      if (st && st.menuOpen) return;
      if (st && st.tapVisible) await evT(() => document.getElementById('title-tap-start')?.click());
      if (Date.now() - t0 > 180000) return; // 旧導線では何もしない
      await sleep(800);
    }
  };

  /* ===== 1. 新規開始 → 島 → ステージ1フィールド ===== */
  for (let attempt = 0; attempt < 3; attempt++) {
    try { await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 }); break; }
    catch (e) { if (attempt === 2) throw e; logLine('  [retry] goto: ' + String(e).slice(0, 120)); await sleep(3000); }
  }
  await tapTitleToMenu();
  // タイトル画面刷新 (スプラッシュ→タイトル) と混雑環境に合わせ、
  // main側E2Eと同じポーリング+DOMクリック方式で進める。
  // 後読みスクリプトの完了 (gameFullyLoaded) を待つ関所があるため、
  // 混雑時は数分かかる。状態を記録しながら長めに待つ。
  {
    const t0 = Date.now();
    let nullStreak = 0;
    for (;;) {
      if (Date.now() - t0 > 1200000) throw new Error('タイトルから新規開始に進めない');
      const st = await evT(() => {
        const tap = document.getElementById('title-tap-start');
        return {
          confirm: window.confirmDialogOpen === true,
          appearance: document.getElementById('appearance-modal')?.classList.contains('show'),
          notice: document.getElementById('daily-notice-modal')?.classList.contains('show'),
          titleBtn: !!document.getElementById('btn-title-new'),
          tapVisible: !!tap && tap.getClientRects().length > 0 && getComputedStyle(tap).display !== 'none',
          menuOpen: document.getElementById('title-screen')?.classList.contains('title-menu-open') || document.querySelector('.title-menu-open') !== null,
          loaded: (typeof window.isGameFullyLoaded === 'function') ? window.isGameFullyLoaded() : null,
        };
      });
      logLine('  [title] ' + JSON.stringify(st));
      if (st && st.appearance) break;
      if (!st) {
        nullStreak++;
        // 再読込はスクリプト実行を最初からやり直させるため、十分待ってからにする
        if (nullStreak >= 24) {
          logLine('  [title] 状態が取れないため再読込する');
          await page.reload({ waitUntil: 'domcontentloaded', timeout: 180000 }).catch(() => {});
          nullStreak = 0;
        }
      } else {
        nullStreak = 0;
        if (st.confirm) { await evT(() => document.getElementById('btn-generic-confirm-yes')?.click()); }
        else if (st.notice) { await evT(() => document.getElementById('btn-daily-notice-ok')?.click()); }
        else if (st.tapVisible && !st.menuOpen) { await evT(() => document.getElementById('title-tap-start')?.click()); }
        else if (st.titleBtn) { await evT(() => document.getElementById('btn-title-new')?.click()); }
      }
      await sleep(3000);
    }
  }
  await page.waitForSelector('#btn-appearance-start', { state: 'attached', timeout: 240000 });
  await ev(() => document.getElementById('btn-appearance-start').click());
  {
    const t0 = Date.now();
    let iter = 0;
    for (;;) {
      if (Date.now() - t0 > 900000) throw new Error('島で動けるようにならない');
      const s = await evT(() => ({
        cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
        overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
        // SW再読込でタイトルに戻った状態を「島に入れた」と誤認しない
        titleClosed: typeof titleScreenOpen === 'undefined' || titleScreenOpen === false,
      }));
      if (iter % 10 === 0) logLine('  [island] ' + JSON.stringify(s));
      iter++;
      if (s && s.dlg) {
        const picked = await evT(() => { const b = document.querySelector('.quiz-option-btn'); if (b) { b.click(); return true; } return false; });
        if (!picked) await evT(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
        await sleep(200); continue;
      }
      if (s && !s.cut && s.island && s.overlay && s.titleClosed) break;
      // カットシーンの場面送り (タップで進む場面があるため画面中央を押す)
      if (s && s.cut) await page.mouse.click(480, 300).catch(() => {});
      await sleep(600);
    }
  }
  await ev(() => { const b = document.getElementById('btn-login-bonus-close'); if (b) b.click(); });
  await ev(() => { closeIslandOverlay(); reloadCurrentStage(1); });
  await sleep(2500);
  await drainDialogues(15000);
  check('ステージ1に入った', await ev(() => typeof currentStageNo === 'number' && currentStageNo === 1 && !!player));
  // 宝箱確認に集中するため、フィールドの敵は取り除く (エンカウント回避)
  await ev(() => { if (typeof enemies !== 'undefined' && Array.isArray(enemies)) enemies.length = 0; });

  /* ===== 2. 4種の宝箱を並べる ===== */
  const spawned = await ev(() => {
    const px = player.position.x, pz = player.position.z;
    const results = {};
    results.bronze = window.spawnChest(px - 4.5, pz - 2, false, 'e2e-bronze-chest');
    results.silver = window.spawnChest(px - 1.5, pz - 2, false, 'e2e-silver-secret-chest');
    results.gold = window.spawnChest(px + 1.5, pz - 2, true, 'e2e-gold-chest');
    results.boss = window.spawnChest(px + 4.5, pz - 2, true, 'stage1-boss-reward-chest', true);
    const byId = {};
    for (const c of chests) byId[c.id] = { rarity: c.rarity, isGolden: c.isGolden, isFirstClearReward: c.isFirstClearReward };
    return { results, byId };
  });
  check('4種とも出現した', spawned.results.bronze && spawned.results.silver && spawned.results.gold && spawned.results.boss, JSON.stringify(spawned.results));
  check('rarity が正しい (bronze/silver/gold/bossGold)',
    spawned.byId['e2e-bronze-chest']?.rarity === 'bronze'
    && spawned.byId['e2e-silver-secret-chest']?.rarity === 'silver'
    && spawned.byId['e2e-gold-chest']?.rarity === 'gold'
    && spawned.byId['stage1-boss-reward-chest']?.rarity === 'bossGold',
    JSON.stringify(spawned.byId));
  check('ボス宝箱は初回扱い (isFirstClearReward)', spawned.byId['stage1-boss-reward-chest']?.isFirstClearReward === true);
  // 撮影用に会話を閉じ、宝箱の列が画角に入る位置へ下がる
  await drainDialogues(60000);
  await ev(() => { if (typeof closeTitleScreen === 'function') closeTitleScreen(); player.position.z += 3; });
  await sleep(1500);
  await page.screenshot({ timeout: 180000, path: path.join(OUT, '01-four-rarities.png') });
  logLine('[ok] 4種の宝箱を撮影');

  /* ===== 状態スナップショット ===== */
  const snapshot = async () => ev(() => ({
    coins: typeof coins !== 'undefined' ? coins : -1,
    consumables: Object.assign({}, consumables),
    equips: (playerEquipInventory || []).map((e) => e.name),
    decorations: Object.assign({}, decorationInventory),
    proofs: (typeof storyItems !== 'undefined' && storyItems) ? storyItems.size : -1,
    proofIds: (typeof storyItems !== 'undefined' && storyItems) ? [...storyItems] : [],
  }));
  const sumObj = (o) => Object.values(o || {}).reduce((a, b) => a + (typeof b === 'number' ? b : 0), 0);
  const shotAt = async (name) => {
    await drainDialogues(60000);
    await ev(() => { if (typeof closeTitleScreen === 'function') closeTitleScreen(); }).catch(() => {});
    await sleep(800);
    await page.screenshot({ timeout: 180000, path: path.join(OUT, name) });
  };
  const openById = async (id) => {
    await ev((cid) => {
      // 再出現したボス宝箱は開封済みの同IDと並ぶため、未開封の方を開ける
      const c = chests.find((x) => x.id === cid && !x.opened) || chests.find((x) => x.id === cid);
      if (c) window.openChest(c);
    }, id);
    await sleep(2600); // 金の演出 (1750ms) が終わるのを待つ
    await drainDialogues(20000);
    await sleep(400);
  };

  /* ===== 3. ブロンズ=コイン / 銀=回復薬 / 金=家具 (重み固定) ===== */
  await ev(() => {
    window.__savedWeights = {
      bronze: window.CHEST_LOOT_WEIGHTS, silver: window.SILVER_CHEST_LOOT_WEIGHTS, gold: window.GOLDEN_CHEST_LOOT_WEIGHTS,
    };
    window.CHEST_LOOT_WEIGHTS = { coin: 100, item: 0, equip: 0 };
    window.SILVER_CHEST_LOOT_WEIGHTS = { item: 100, coin: 0, equip: 0 };
    window.GOLDEN_CHEST_LOOT_WEIGHTS = { furniture: 100, equip: 0, special: 0, coin: 0 };
  });
  {
    const before = await snapshot();
    await openById('e2e-bronze-chest');
    const after = await snapshot();
    const coinDelta = after.coins - before.coins;
    // ブロンズ素額10〜30に全体倍率0.6が掛かるため実額は6〜18
    check('ブロンズ: コインが1品だけ増えた (10〜30系×0.6)', coinDelta >= 6 && coinDelta <= 30, `delta=${coinDelta}`);
    check('ブロンズ: 他の景品は増えていない (一景品)',
      sumObj(after.consumables) === sumObj(before.consumables)
      && after.equips.length === before.equips.length
      && sumObj(after.decorations) === sumObj(before.decorations)
      && after.proofs === before.proofs);
  }
  {
    const before = await snapshot();
    await openById('e2e-silver-secret-chest');
    const after = await snapshot();
    const changed = Object.keys(after.consumables).filter((k) => (after.consumables[k] || 0) !== (before.consumables[k] || 0));
    check('銀: 回復薬が1品だけ増えた', changed.length === 1 && /^(potion|revive)/.test(changed[0]) && after.consumables[changed[0]] === (before.consumables[changed[0]] || 0) + 1,
      JSON.stringify(changed));
    check('銀: 他の景品は増えていない (一景品)',
      after.coins === before.coins && after.equips.length === before.equips.length
      && sumObj(after.decorations) === sumObj(before.decorations) && after.proofs === before.proofs);
  }
  {
    const before = await snapshot();
    await openById('e2e-gold-chest');
    const after = await snapshot();
    check('金: 家具が1品だけ増えた', sumObj(after.decorations) === sumObj(before.decorations) + 1,
      JSON.stringify(after.decorations));
    check('金: 他の景品は増えていない (一景品)',
      after.coins === before.coins && sumObj(after.consumables) === sumObj(before.consumables)
      && after.equips.length === before.equips.length && after.proofs === before.proofs);
    await shotAt('02-gold-furniture-opened.png');
  }
  await ev(() => {
    window.CHEST_LOOT_WEIGHTS = window.__savedWeights.bronze;
    window.SILVER_CHEST_LOOT_WEIGHTS = window.__savedWeights.silver;
    window.GOLDEN_CHEST_LOOT_WEIGHTS = window.__savedWeights.gold;
  });

  /* ===== 4. ボスの金: 初回=証のみ / 再戦=装備1品 ===== */
  {
    const before = await snapshot();
    await openById('stage1-boss-reward-chest');
    const after = await snapshot();
    check('ボスの金・初回: 証だけ増えた', after.proofs === before.proofs + 1 && after.proofIds.includes('holecake-fragment'),
      JSON.stringify(after.proofIds));
    check('ボスの金・初回: 装備・コイン・家具は増えていない (一景品)',
      after.equips.length === before.equips.length && after.coins === before.coins
      && sumObj(after.decorations) === sumObj(before.decorations)
      && sumObj(after.consumables) === sumObj(before.consumables));
    await shotAt('03-boss-gold-first-proof.png');
  }
  {
    const respawn = await ev(() => {
      const px = player.position.x, pz = player.position.z;
      const ok = window.spawnChest(px + 4.5, pz - 2, true, 'stage1-boss-reward-chest', true);
      const c = chests.find((x) => x.id === 'stage1-boss-reward-chest' && !x.opened);
      return { ok, isFirstClearReward: c ? c.isFirstClearReward : null };
    });
    check('ボス宝箱は再戦でも出現する (初回扱いではない)', respawn.ok === true && respawn.isFirstClearReward === false, JSON.stringify(respawn));
    const before = await snapshot();
    await openById('stage1-boss-reward-chest');
    const after = await snapshot();
    const newEquips = after.equips.filter((n) => !before.equips.includes(n));
    check('ボスの金・再戦: 装備が1品だけ増えた (王のろうそく冠)',
      after.equips.length === before.equips.length + 1 && newEquips.includes('王のろうそく冠'),
      JSON.stringify(newEquips));
    check('ボスの金・再戦: 証・コイン・家具は増えていない (一景品)',
      after.proofs === before.proofs && after.coins === before.coins
      && sumObj(after.decorations) === sumObj(before.decorations));
    await shotAt('04-boss-gold-rematch-equip.png');
  }

  /* ===== 5. 開封済みの通常宝箱は復活しない ===== */
  {
    const again = await ev(() => {
      const px = player.position.x, pz = player.position.z;
      return {
        bronze: window.spawnChest(px - 4.5, pz - 2, false, 'e2e-bronze-chest'),
        silver: window.spawnChest(px - 1.5, pz - 2, false, 'e2e-silver-secret-chest'),
        gold: window.spawnChest(px + 1.5, pz - 2, true, 'e2e-gold-chest'),
        boss: window.spawnChest(px + 4.5, pz - 2, true, 'stage1-boss-reward-chest', true),
      };
    });
    check('開封済みのブロンズ/銀/金は復活しない', again.bronze === false && again.silver === false && again.gold === false, JSON.stringify(again));
    check('ボス宝箱だけは再出現する', again.boss === true, JSON.stringify(again));
  }

  /* ===== 6. セーブ→再読込後も開封記録が保たれる ===== */
  await ev(() => { saveGame(false); });
  await sleep(600);
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 180000 });
  await tapTitleToMenu();
  {
    const t0 = Date.now();
    for (;;) {
      if (Date.now() - t0 > 900000) throw new Error('つづきからを押せない');
      const st = await evT(() => {
        const tap = document.getElementById('title-tap-start');
        const o = document.getElementById('island-overlay');
        return {
          cont: !!document.getElementById('btn-title-continue'),
          notice: document.getElementById('daily-notice-modal')?.classList.contains('show'),
          tapVisible: !!tap && tap.getClientRects().length > 0 && getComputedStyle(tap).display !== 'none',
          menuOpen: document.getElementById('title-screen')?.classList.contains('title-menu-open') || document.querySelector('.title-menu-open') !== null,
          // overlay の inline display や islandPlayer はタイトル画面でも真になるため、
          // タイトルが閉じたことを「島に戻れた」条件にする
          island: !!o && o.style.display !== 'none'
            && (typeof titleScreenOpen === 'undefined' || titleScreenOpen === false),
        };
      });
      logLine('  [continue] ' + JSON.stringify(st));
      if (st && st.island) break;
      if (st && st.notice) { await evT(() => document.getElementById('btn-daily-notice-ok')?.click()); }
      else if (st && st.tapVisible && !st.menuOpen) { await evT(() => document.getElementById('title-tap-start')?.click()); }
      else if (st && st.cont) { await evT(() => document.getElementById('btn-title-continue')?.click()); }
      await sleep(3000);
    }
  }
  {
    const t0 = Date.now();
    for (;;) {
      if (Date.now() - t0 > 180000) throw new Error('つづきからで島に戻れない');
      const s = await evT(() => ({
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        island: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none' && (typeof titleScreenOpen === 'undefined' || titleScreenOpen === false); })(),
      }));
      if (s && s.dlg) { await evT(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); await sleep(200); continue; }
      if (s && s.island) break;
      await sleep(500);
    }
  }
  await ev(() => { const b = document.getElementById('btn-login-bonus-close'); if (b) b.click(); });
  const persisted = await ev(() => ({
    bronzeOpened: openedChestIds.has('e2e-bronze-chest'),
    bossOpened: openedChestIds.has('stage1-boss-reward-chest'),
    proofs: (typeof storyItems !== 'undefined' && storyItems) ? [...storyItems] : [],
    equips: (playerEquipInventory || []).map((e) => e.name),
    decorations: Object.assign({}, decorationInventory),
  }));
  check('再読込後も開封記録が残る (ブロンズ・ボス)', persisted.bronzeOpened === true && persisted.bossOpened === true, JSON.stringify(persisted));
  check('再読込後も証・装備・家具が残る',
    persisted.proofs.includes('holecake-fragment')
    && persisted.equips.includes('王のろうそく冠')
    && sumObj(persisted.decorations) >= 1,
    JSON.stringify(persisted));
  await ev(() => { closeIslandOverlay(); reloadCurrentStage(1); });
  await sleep(2500);
  await drainDialogues(15000);
  await ev(() => { if (typeof enemies !== 'undefined' && Array.isArray(enemies)) enemies.length = 0; });
  {
    const again = await ev(() => {
      const px = player.position.x, pz = player.position.z;
      return {
        bronze: window.spawnChest(px - 4.5, pz - 2, false, 'e2e-bronze-chest'),
        boss: window.spawnChest(px + 4.5, pz - 2, true, 'stage1-boss-reward-chest', true),
      };
    });
    check('再読込後もブロンズは復活せず、ボス宝箱は再出現する', again.bronze === false && again.boss === true, JSON.stringify(again));
    await sleep(1200);
    await page.screenshot({ timeout: 180000, path: path.join(OUT, '05-after-reload.png') });
  }

  logLine(`\n結果: ${passed} passed, ${failed} failed`);
  fs.writeFileSync(path.join(OUT, 'result.json'), JSON.stringify({ passed, failed }, null, 2));
  if (failed > 0) process.exitCode = 1;
} catch (err) {
  console.error('[fatal]', err);
  logLine('[fatal] ' + String(err && err.stack || err));
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
