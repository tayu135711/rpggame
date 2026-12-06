// 金の宝箱の開封演出 + ステージクリアの流れの目視確認 (2026/12/06)
// 電波人間の動画をお手本にした演出を、実ブラウザ (headless Chromium) で通して確認する:
//   ① ステージ2のボスを倒す → クリア保存 (解放・ダイヤ・証が1回だけ)
//   ② ボス報酬の金の宝箱を開ける → 3Dショーケース (お宝がせり上がる) + 喜びモーション
//      + 「○○を手に入れた！」バナーが出る。戦利品が保留データへ渡る
//   ③ 島へ戻る → 仲間全員で喜ぶ一幕 (CLEAR!!) → リザルト表示
//   ④ 一幕のスキップ (タップ) が効き、リザルトが1回だけ出る
//   ⑤ 横持ちで金の宝箱バナーが崩れない
// 足場として仲間の強化とステージ2解放だけを仕込み、戦闘・宝箱・帰還・演出は実物を通す。
// 使い方: npm run build のあと node scripts/e2e-chest-clear-check.mjs
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'chest-clear');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8965;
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
  // 配信サーバーが応答するまで待つ (負荷時に起動が遅れることがある)
  {
    const t0 = Date.now();
    for (;;) {
      try {
        const res = await fetch(BASE);
        if (res.ok) break;
      } catch (e) { /* まだ起動していない */ }
      if (Date.now() - t0 > 60000) throw new Error('配信サーバーが起動しない');
      await sleep(500);
    }
  }
  browser = await chromium.launch({
    executablePath: CHROME,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
  });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 300)));
  const ev = (fn, arg) => page.evaluate(fn, arg);

  const drainDialogues = async (maxMs = 20000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < maxMs) {
      const dlg = await ev(() => (typeof dialogueOpen !== 'undefined' ? dialogueOpen : false));
      if (!dlg) return true;
      await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
      await sleep(160);
    }
    return false;
  };
  // 汎用ポンプ: 会話・勝利リザルト・レベルアップ表示などを送り切る
  const pumpUi = async (maxMs = 60000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < maxMs) {
      const s = await ev(() => ({
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        victoryClose: (() => { const b = document.getElementById('btn-battle-victory-close'); return !!b && b.offsetParent !== null; })(),
        denpaNext: (() => { const b = document.getElementById('btn-denpa-status-next'); return !!b && b.offsetParent !== null; })(),
        statOverlay: (() => { const o = document.getElementById('stat-change-overlay'); return !!o && o.style.display !== 'none' && o.offsetParent !== null; })(),
      })).catch(() => null);
      if (!s) { await sleep(500); continue; }
      if (s.dlg) { await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); await sleep(150); continue; }
      if (s.victoryClose) { await ev(() => document.getElementById('btn-battle-victory-close')?.click()); await sleep(400); continue; }
      if (s.denpaNext) { await ev(() => document.getElementById('btn-denpa-status-next')?.click()); await sleep(400); continue; }
      if (s.statOverlay) { await page.mouse.click(195, 700); await sleep(400); continue; }
      return true;
    }
    return false;
  };

  /* ===== 1. 新規開始 → 島 ===== */
  await page.goto(BASE, { waitUntil: 'load', timeout: 120000 });
  await page.waitForSelector('#btn-title-new', { state: 'visible', timeout: 60000 });
  await ev(() => document.getElementById('btn-title-new').click());
  for (let i = 0; i < 20; i++) {
    const st = await ev(() => ({
      confirm: window.confirmDialogOpen === true,
      appearance: document.getElementById('appearance-modal')?.classList.contains('show'),
    }));
    if (st.appearance) break;
    if (st.confirm) { await ev(() => document.getElementById('btn-generic-confirm-yes').click()); break; }
    await sleep(500);
  }
  await page.waitForSelector('#btn-appearance-start', { state: 'visible', timeout: 60000 });
  await ev(() => document.getElementById('btn-appearance-start').click());
  // 島で動けるようになるまで会話を送る
  {
    const t0 = Date.now();
    for (;;) {
      if (Date.now() - t0 > 300000) throw new Error('島で動けるようにならない');
      const s = await ev(() => ({
        cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
        overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
      }));
      if (s.dlg) { await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); await sleep(120); continue; }
      if (!s.cut && s.island && s.overlay) break;
      await sleep(400);
    }
  }
  await ev(() => { const b = document.getElementById('btn-login-bonus-close'); if (b) b.click(); });
  logLine('[ok] 島に到着');

  /* ===== 2. 足場: 強い仲間 + ステージ2解放 ===== */
  const seed = await ev(() => {
    const m = deserializeMonster({ typeName: 'カニマン', hp: 300, maxHp: 300, atk: 60, level: 20, exp: 0, rarity: 3, mp: 60, maxMp: 60, evolved: false, freshnessElapsedMs: 0, equips: { '頭': null, '服': null, '足': null } }, () => null);
    if (!m) return { ok: false };
    party.push(m);
    window.getPlayerFighters().forEach((f) => { f.maxHp = Math.max(f.maxHp, 500); f.hp = f.maxHp; });
    const s2 = STAGES.find((s) => s.no === 2);
    if (s2) s2.unlocked = true;
    openedChestIds.add('stage-cleared:1');
    storyFlags.seenTakeoIslandTutorial = true;
    saveGame(false);
    return { ok: true, diamonds, proofs: stageProofs, stage2Name: s2 ? s2.name : '' };
  });
  check('足場を仕込めた', seed.ok, JSON.stringify(seed));
  const diamondsBefore = seed.diamonds;

  /* ===== 3. ステージ2へ入り、ゲートを進んでボスの間へ ===== */
  await ev(() => { closeIslandOverlay(); reloadCurrentStage(2); });
  await sleep(2500);
  check('ステージ2に入った', await ev(() => typeof currentStageNo === 'number' && currentStageNo === 2 && !!player));
  // 戦闘を1つ終わらせる (ゲート待ちの途中でエンカウントした場合用)
  const driveBattleQuick = async (maxMs = 180000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < maxMs) {
      const s = await ev(() => {
        const b = document.getElementById('btn-normal-atk');
        return {
          battle: typeof battleState !== 'undefined' && !!battleState,
          btnReady: !!b && b.offsetParent !== null && !b.disabled,
          dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
          victoryClose: (() => { const x = document.getElementById('btn-battle-victory-close'); return !!x && x.offsetParent !== null; })(),
          denpaNext: (() => { const x = document.getElementById('btn-denpa-status-next'); return !!x && x.offsetParent !== null; })(),
        };
      }).catch(() => null);
      if (!s) { await sleep(600); continue; }
      if (!s.battle) return true;
      if (s.dlg) { await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); await sleep(150); continue; }
      if (s.victoryClose) { await ev(() => document.getElementById('btn-battle-victory-close')?.click()); await sleep(400); continue; }
      if (s.denpaNext) { await ev(() => document.getElementById('btn-denpa-status-next')?.click()); await sleep(400); continue; }
      await ev(() => {
        if (typeof battleState !== 'undefined' && battleState) battleState.enemies.forEach((e) => { e.hp = 1; });
        window.getPlayerFighters().forEach((f) => { if (f.hp < f.maxHp) f.hp = f.maxHp; });
      }).catch(() => {});
      if (s.btnReady) await ev(() => document.getElementById('btn-normal-atk')?.click()).catch(() => {});
      await sleep(650);
    }
    return false;
  };
  // ゲートの近接判定は低FPS環境で不安定なため、ゲート自身の進行関数 (nextAction) を
  // 直接呼んで階層を進める (確認ダイアログの経路自体は jsdom の E2E が担保している)
  for (let g = 0; g < 8; g++) {
    const mode = await ev(() => (typeof currentMapMode !== 'undefined' ? currentMapMode : ''));
    if (mode === 'bossArena') break;
    const gate = await ev(() => (typeof bossGate !== 'undefined' && bossGate) ? { kind: bossGate.kind } : null);
    if (!gate) { await drainDialogues(8000); continue; }
    await ev(() => { if (typeof battleState !== 'undefined' && battleState) return; bossGate.nextAction(); });
    await sleep(1800);
    await drainDialogues(12000);
    if (await ev(() => typeof battleState !== 'undefined' && !!battleState)) await driveBattleQuick();
  }
  check('ボスの間に入った', await ev(() => typeof currentMapMode !== 'undefined' && currentMapMode === 'bossArena'));

  /* ===== 4. ボス戦に勝つ ===== */
  await ev(() => {
    const b = enemies.find((e) => e.isBoss);
    if (b) player.position.set(b.mesh.position.x, 0, b.mesh.position.z);
  });
  {
    const t0 = Date.now();
    let started = false;
    while (Date.now() - t0 < 60000) {
      const inBattle = await ev(() => typeof battleState !== 'undefined' && !!battleState);
      if (inBattle) { started = true; break; }
      await drainDialogues(1500);
      await sleep(400);
    }
    check('ボス戦が始まった', started);
  }
  await ev(() => { if (typeof battleState !== 'undefined' && battleState) battleState.enemies.forEach((e) => { e.hp = 1; }); });
  check('ボスを倒した', await driveBattleQuick(300000));
  // 勝利会話・リザルト・レベルアップ表示を送り切る。低速環境では宝箱待ちの
  // 帰還タイマー (15秒) が先に切れてしまうため、クリア処理が走った時点で
  // 帰還を延ばしておく (タイマー自体の仕様は jsdom の E2E が担保している)
  {
    let rearmed = false;
    const t0 = Date.now();
    while (Date.now() - t0 < 120000) {
      const done = await pumpUi(4000);
      if (!rearmed && await ev(() => !!window.pendingStageClearCelebration)) {
        rearmed = true;
        await ev(() => { if (typeof window.scheduleBossReturn === 'function') window.scheduleBossReturn(180000); });
      }
      if (done && rearmed) break;
      if (done && !rearmed) {
        // クリア処理がまだなら少し待って再確認
        await sleep(500);
        if (await ev(() => !!window.pendingStageClearCelebration)) continue;
        break;
      }
    }
  }
  await drainDialogues(30000);

  /* ===== 5. クリア保存と保留データの確認 ===== */
  const clearState = await ev(() => ({
    stage3: STAGES.find((s) => s.no === 3)?.unlocked === true,
    clearedMark: openedChestIds.has('stage-cleared:2'),
    diamonds, proofs: stageProofs,
    pending: (window.pendingStageClearCelebration || null) && {
      stageName: window.pendingStageClearCelebration.stageName,
      lootCount: (window.pendingStageClearCelebration.loot || []).length,
    },
    chest: (() => { const c = chests.find((c) => c.isGolden && !c.opened); return c ? { x: c.mesh.position.x, z: c.mesh.position.z } : null; })(),
  }));
  logLine('クリア後の状態: ' + JSON.stringify(clearState));
  check('ステージ3が解放された (クリア保存が1回走った)', clearState.stage3 && clearState.clearedMark);
  check('ダイヤが+1だけ増えた', clearState.diamonds === diamondsBefore + 1, `before=${diamondsBefore} after=${clearState.diamonds}`);
  check('保留データがある (ステージ名つき)', !!clearState.pending && clearState.pending.stageName === seed.stage2Name, JSON.stringify(clearState.pending));
  check('ボス報酬の金の宝箱が出ている', !!clearState.chest);

  /* ===== 6. 金の宝箱を開ける → 演出の目視 ===== */
  if (clearState.chest) {
    // 宝箱のすぐ南に立ち、宝箱の方を向く (近接判定が届く位置)
    const standAtChest = async () => {
      await ev((c) => {
        player.position.set(c.x, 0, c.z + 0.9);
        player.rotation.y = Math.atan2(c.x - player.position.x, c.z - player.position.z);
      }, clearState.chest);
      await sleep(500);
    };
    // 演出 (1.75秒) を取り逃がさないよう、ページ側で出現を観測して記録する
    await ev(() => {
      window.__fxProbe = { shown: false, bannerInView: false, showcase: false, bannerText: '', calls: 0, mutations: [], installedAt: performance.now() };
      const fxEl = document.getElementById('golden-chest-fx');
      const origShow = window.showGoldenChestFx;
      window.showGoldenChestFx = function (...args) {
        window.__fxProbe.calls++;
        window.__fxProbe.mutations.push({ t: Math.round(performance.now() - window.__fxProbe.installedAt), ev: 'call' });
        return origShow.apply(this, args);
      };
      // 3Dショーケースは低FPS環境だと1フレームで終わることがあるため、
      // 呼び出し直後 (同期的にシーンへ追加された時点) に存在を記録する
      const origShowcase = window.playGoldenChestShowcase;
      window.playGoldenChestShowcase = function (...args) {
        const r = origShowcase.apply(this, args);
        let found = false;
        if (window.scene) window.scene.traverse((o) => { if (o.isPointLight && o.color && o.color.getHex() === 0xffc860) found = true; });
        window.__fxProbe.showcase = found;
        window.__fxProbe.mutations.push({ t: Math.round(performance.now() - window.__fxProbe.installedAt), ev: 'showcase=' + found });
        return r;
      };
      const obs = new MutationObserver(() => {
        window.__fxProbe.mutations.push({ t: Math.round(performance.now() - window.__fxProbe.installedAt), ev: 'class=' + fxEl.className });
        if (fxEl.classList.contains('show') && !window.__fxProbe.shown) {
          window.__fxProbe.shown = true;
          setTimeout(() => {
            const b = document.getElementById('golden-chest-fx-banner');
            if (!b) { window.__fxProbe.mutations.push({ t: Math.round(performance.now() - window.__fxProbe.installedAt), ev: 'banner-null' }); return; }
            const r = b.getBoundingClientRect();
            window.__fxProbe.bannerInView = r.left >= 0 && r.right <= window.innerWidth && r.top >= 0 && r.bottom <= window.innerHeight && r.width > 0;
            window.__fxProbe.bannerText = b.textContent || '';
            if (window.scene) window.scene.traverse((o) => { if (o.isPointLight && o.color && o.color.getHex() === 0xffc860) window.__fxProbe.showcase = true; });
          }, 300);
        }
      });
      obs.observe(fxEl, { attributes: true, attributeFilter: ['class'] });
      window.__fxObs = obs;
    });
    await standAtChest();
    await page.keyboard.press('z');
    let fxSeen = false;
    {
      const t0 = Date.now();
      let retried = false;
      while (Date.now() - t0 < 12000) {
        fxSeen = await ev(() => !!(window.__fxProbe && window.__fxProbe.shown));
        if (fxSeen) break;
        if (!retried && Date.now() - t0 > 3500) {
          retried = true;
          await standAtChest();
          await page.keyboard.press('z');
        }
        await sleep(150);
      }
    }
    let fxProbe = null;
    if (fxSeen) {
      await sleep(600); // ページ側の記録 (300ms後) が済むまで待つ
      fxProbe = await ev(() => window.__fxProbe || null);
      await page.screenshot({ path: path.join(OUT, '01-golden-chest.png') });
    } else {
      fxProbe = await ev(() => window.__fxProbe || null);
      logLine('  [debug] fx probe on miss: ' + JSON.stringify(fxProbe));
      fxSeen = !!(fxProbe && fxProbe.shown);
    }
    await ev(() => { if (window.__fxObs) window.__fxObs.disconnect(); });
    const fx = await ev(() => ({
      banner: document.getElementById('golden-chest-fx-banner')?.textContent || '',
      name: document.getElementById('golden-chest-fx-name')?.textContent || '',
      pendingLoot: (window.pendingStageClearCelebration?.loot || []).length,
    }));
    fx.fxShown = fxSeen;
    logLine('金の宝箱の演出: ' + JSON.stringify(fx) + ' probe=' + JSON.stringify(fxProbe));
    check('金の宝箱の特別演出が出た', fx.fxShown === true);
    check('「○○を手に入れた！」バナーが出た', /を手に入れた！$/.test(fx.banner), fx.banner);
    check('縦持ちでもバナーが画面内に収まる', !!fxProbe && fxProbe.bannerInView === true);
    check('3Dショーケース (光の柱+お宝) が宝箱の上に出た', !!fxProbe && fxProbe.showcase === true);
    check('戦利品が保留データへ渡った (初回クリアは証1品だけ)', fx.pendingLoot === 1, `loot=${fx.pendingLoot}`);
    check('初回クリアのバナーは証 (羊羹将軍のしるし)', fx.banner.includes('羊羹将軍のしるし'), fx.banner);
    await drainDialogues(20000); // 宝箱の会話を閉じる → 帰還タイマー (1600ms)
  }

  /* ===== 7. 島へ戻る → お祝いの一幕 → リザルト ===== */
  {
    const t0 = Date.now();
    let celebSeen = false;
    let lastDump = null;
    while (Date.now() - t0 < 60000) {
      const s = await ev(() => ({
        island: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
        celeb: document.getElementById('stage-clear-celebration')?.classList.contains('show'),
        result: (() => { const m = document.getElementById('stage-clear-modal'); return !!m && m.style.display === 'flex'; })(),
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        loginBonus: (() => { const m = document.getElementById('login-bonus-modal'); return !!m && m.style.display === 'flex'; })(),
        pending: window.pendingStageClearCelebration || null,
      }));
      lastDump = s;
      if (s.celeb && !celebSeen) {
        celebSeen = true;
        await sleep(500);
        await page.screenshot({ path: path.join(OUT, '02-celebration.png') });
      }
      if (s.island && s.result) break;
      // 帰還直後に出るログインボーナスや案内会話は、実プレイと同じく閉じてから一幕を待つ
      if (s.loginBonus) { await ev(() => document.getElementById('btn-login-bonus-close')?.click()); await sleep(500); continue; }
      if (s.dlg) { await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); await sleep(150); continue; }
      await sleep(300);
    }
    if (!celebSeen) logLine('  [debug] step7 last state: ' + JSON.stringify(lastDump));
    check('島でお祝いの一幕 (CLEAR!!) が出た', celebSeen);
  }
  {
    const t0 = Date.now();
    let resultSeen = false;
    while (Date.now() - t0 < 60000) {
      const s = await ev(() => {
        const m = document.getElementById('stage-clear-modal');
        return !!m && m.style.display === 'flex';
      });
      if (s) { resultSeen = true; break; }
      await sleep(300);
    }
    check('一幕のあとにリザルトが出た', resultSeen);
    if (resultSeen) {
      await sleep(400);
      await page.screenshot({ path: path.join(OUT, '03-result.png') });
      const res = await ev(() => ({
        stageName: document.getElementById('stage-clear-stagename')?.textContent || '',
        rows: document.querySelectorAll('#stage-clear-loot-list .stage-clear-loot-row').length,
        closeLabel: document.getElementById('btn-stage-clear-close')?.textContent || '',
        pending: window.pendingStageClearCelebration || null,
        celeb: document.getElementById('stage-clear-celebration')?.classList.contains('show'),
      }));
      logLine('リザルト: ' + JSON.stringify(res));
      check('リザルトにステージ名と戦利品1品 (証) が出る', res.stageName === seed.stage2Name && res.rows === 1, JSON.stringify(res));
      check('リザルトのボタンは「とじる」', res.closeLabel === 'とじる', res.closeLabel);
      check('保留データは消費済み (二重に走らない)', res.pending === null);
      check('一幕の表示は消えている', res.celeb === false);
      await ev(() => document.getElementById('btn-stage-clear-close')?.click());
      await sleep(600);
      check('リザルトを閉じられる', await ev(() => document.getElementById('stage-clear-modal')?.style.display !== 'flex'));
    }
  }

  /* ===== 8. スキップ動作: 一幕をタップで飛ばしてリザルトへ ===== */
  {
    await ev(() => { const b = document.getElementById('btn-login-bonus-close'); if (b) b.click(); });
    await drainDialogues(8000);
    await sleep(500);
    await ev(() => {
      window.pendingStageClearCelebration = { stageNo: 2, stageName: 'スキップ確認用', loot: [{ icon: '🎁', label: 'テストアイテム' }], hadChest: false };
      window.playStageClearCelebrationIfPending();
    });
    const t0 = Date.now();
    let shown = false;
    let lastState = null;
    while (Date.now() - t0 < 45000) {
      const s = await ev(() => ({
        shown: document.getElementById('stage-clear-celebration')?.classList.contains('show'),
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        loginBonus: (() => { const m = document.getElementById('login-bonus-modal'); return !!m && m.style.display === 'flex'; })(),
        pending: window.pendingStageClearCelebration || null,
      }));
      lastState = s;
      if (s.shown) { shown = true; break; }
      if (s.loginBonus) { await ev(() => document.getElementById('btn-login-bonus-close')?.click()); await sleep(500); continue; }
      if (s.dlg) { await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); await sleep(150); continue; }
      await sleep(250);
    }
    if (!shown) logLine('  [debug] step8 last state: ' + JSON.stringify(lastState));
    check('保留データを置くと一幕が始まる', shown);
    if (shown) {
      await sleep(700);
      await page.mouse.click(195, 500); // タップでスキップ
      await sleep(800);
      const s = await ev(() => ({
        celeb: document.getElementById('stage-clear-celebration')?.classList.contains('show'),
        result: (() => { const m = document.getElementById('stage-clear-modal'); return !!m && m.style.display === 'flex'; })(),
        pending: window.pendingStageClearCelebration || null,
      }));
      check('タップで一幕をスキップしてリザルトへ進む', s.celeb === false && s.result === true && s.pending === null, JSON.stringify(s));
      await page.screenshot({ path: path.join(OUT, '04-skip-result.png') });
      await ev(() => document.getElementById('btn-stage-clear-close')?.click());
    }
  }
  await ctx.close();

  /* ===== 9. 横持ちで金の宝箱バナーが崩れない ===== */
  const ctx2 = await browser.newContext({ viewport: { width: 844, height: 390 }, serviceWorkers: 'block' });
  const page2 = await ctx2.newPage();
  await page2.goto(BASE, { waitUntil: 'load', timeout: 120000 });
  await page2.waitForSelector('#btn-title-new', { state: 'visible', timeout: 60000 });
  await page2.evaluate(() => window.showGoldenChestFx('👑', 'ひだまりの王冠', ''));
  await sleep(500);
  await page2.screenshot({ path: path.join(OUT, '05-fx-landscape.png') });
  const land = await page2.evaluate(() => {
    const b = document.getElementById('golden-chest-fx-banner');
    const r = b.getBoundingClientRect();
    return { text: b.textContent || '', left: r.left, right: r.right, top: r.top, bottom: r.bottom, vw: window.innerWidth, vh: window.innerHeight };
  });
  check('横持ちでもバナーが画面内に収まる',
    land.left >= 0 && land.right <= land.vw && land.top >= 0 && land.bottom <= land.vh && /を手に入れた！$/.test(land.text),
    JSON.stringify(land));
  await ctx2.close();

  /* ===== 10. 縦持ちで金の宝箱バナーが崩れない (軽い画面で撮影) ===== */
  const ctx3 = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const page3 = await ctx3.newPage();
  await page3.goto(BASE, { waitUntil: 'load', timeout: 120000 });
  await page3.waitForSelector('#btn-title-new', { state: 'visible', timeout: 60000 });
  await page3.evaluate(() => window.showGoldenChestFx('👑', 'ひだまりの王冠', ''));
  await sleep(500);
  await page3.screenshot({ path: path.join(OUT, '05b-fx-portrait.png') });
  const port = await page3.evaluate(() => {
    const b = document.getElementById('golden-chest-fx-banner');
    const r = b.getBoundingClientRect();
    return { text: b.textContent || '', left: r.left, right: r.right, top: r.top, bottom: r.bottom, vw: window.innerWidth, vh: window.innerHeight };
  });
  check('縦持ちでもバナーが画面内に収まる (タイトル画面で再確認)',
    port.left >= 0 && port.right <= port.vw && port.top >= 0 && port.bottom <= port.vh && /を手に入れた！$/.test(port.text),
    JSON.stringify(port));
  await ctx3.close();
} catch (err) {
  failed++;
  console.log('  [FAIL] 例外:', String(err).slice(0, 500));
} finally {
  if (browser) await browser.close();
  server.kill();
}

console.log(`\n[e2e-chest-clear-check] ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
