#!/usr/bin/env node
/* 学びの回廊ごほうび箱の実ブラウザ確認 (2026/12/17)
   全問正解→奥の扉が開く→まっすぐ進む→大・中・小の箱から1つ選ぶ→
   星5当選演出(光+吹っ飛び)と一番ハズレ(金ぴかの完全な復活の薬)を確認する。
   使い方: npm run build のあと node scripts/e2e-corridor-reward-boxes.mjs
   出力: e2e-report/corridor-reward-boxes/ に PC 1280x720 と
         スマホ横持ち 740x360 のスクリーンショットと report.json */
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'corridor-reward-boxes');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8999;
const CHROME = process.env.CHROME_PATH
  || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
const server = spawn('python3', ['-c',
  `import http.server, functools, sys\n` +
  `handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=sys.argv[1])\n` +
  `http.server.ThreadingHTTPServer(('127.0.0.1', ${PORT}), handler).serve_forever()`,
  path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/`;

let passed = 0, failed = 0;
const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail: String(detail) });
  if (ok) { passed++; console.log('  [PASS] ' + name); }
  else { failed++; console.log('  [FAIL] ' + name + (detail ? ' — ' + detail : '')); }
}

let browser = null;
try {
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
  browser = await chromium.launch({
    executablePath: CHROME,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
    timeout: 600000,
  });

  const views = [
    { name: 'pc', width: 1280, height: 720 },
    { name: 'phone', width: 740, height: 360 },
  ].filter((v) => !process.env.E2E_ONLY || v.name === process.env.E2E_ONLY);
  for (const view of views) {
    console.log(`== ${view.name} ${view.width}x${view.height}`);
    const ctx = await browser.newContext({
      viewport: { width: view.width, height: view.height },
      serviceWorkers: 'block',
    });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => console.log('[pageerror] ' + String(e).slice(0, 300)));
    await page.route('**/*.mp3', (route) => route.abort());
    await page.route('https://fonts.googleapis.com/**', (r) => r.abort());
    await page.route('https://fonts.gstatic.com/**', (r) => r.abort());
    await page.route('**/*.{png,jpg,jpeg,webp}', (route) => route.abort());
    const saveRaw = fs.readFileSync(
      path.join(process.env.HOME, 'workspace/playthrough-run/save-ending.json'), 'utf8');
    await page.addInitScript((save) => {
      try {
        const obj = JSON.parse(save);
        for (const [k, v] of Object.entries(obj)) {
          localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
        }
        localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({
          renderScale: '0.5', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 0,
        }));
        if (navigator.serviceWorker) {
          navigator.serviceWorker.register = () => Promise.reject(new Error('stub'));
        }
      } catch (e) { /* 保存できない環境では既定のまま */ }
    }, saveRaw);
    const ev = (fn, arg) => page.evaluate(fn, arg);
    async function shot(file) {
      await sleep(350);
      try {
        await page.screenshot({ path: file, timeout: 240000 });
      } catch (e) {
        check('スクリーンショット ' + path.basename(file), false, String(e && e.message || e).slice(0, 160));
      }
    }
    async function dismissPopups() {
      await ev(() => {
        for (const id of ['btn-daily-notice-ok', 'btn-daily-notice-close', 'btn-login-bonus-close']) {
          const b = document.getElementById(id);
          const m = b && b.closest('.modal-overlay');
          if (b && m && (m.classList.contains('show') || getComputedStyle(m).display !== 'none')) b.click();
        }
      }).catch(() => {});
      await sleep(400);
    }
    async function waitFor(condFn, desc, timeoutMs = 300000) {
      const start = Date.now();
      while (Date.now() - start < timeoutMs) {
        if (await condFn().catch(() => false)) return true;
        await sleep(400);
      }
      throw new Error('タイムアウト: ' + desc);
    }

    // クリア済みセーブで「つづきから」→島→ステージ1→回廊
    await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 600000 });
    await waitFor(async () => ev(() =>
      typeof window.setupShrineArena === 'function'
      && typeof window.finishShrineQuiz === 'function'
      && !!document.getElementById('corridor-box-modal')).catch(() => false),
    '回廊まわりの読み込み');
    console.log('  .. タイトル到達');
    await ev(() => document.getElementById('title-tap-start')?.click());
    await sleep(1500);
    await ev(() => document.getElementById('btn-title-continue')?.click());
    await sleep(6000);
    for (let round = 0; round < 2; round++) {
      for (let i = 0; i < 240; i++) {
        const open = await ev(() => {
          const c = document.querySelector('#dialogue-choice-options button');
          if (c) { c.click(); return true; }
          if (window.dialogueOpen && typeof window.advanceDialogue === 'function') {
            window.advanceDialogue(); return true;
          }
          return false;
        }).catch(() => false);
        if (!open) break;
        await sleep(60);
      }
      await sleep(1200);
    }
    await dismissPopups();
    console.log('  .. 島に到着');
    await ev(() => {
      const b = document.getElementById('btn-login-bonus-close'); if (b) b.click();
      if (typeof closeIslandOverlay === 'function') closeIslandOverlay();
      window.reloadCurrentStage(1);
    });
    await sleep(3000);
    for (let i = 0; i < 120; i++) {
      const open = await ev(() => {
        const c = document.querySelector('#dialogue-choice-options button');
        if (c) { c.click(); return true; }
        if (window.dialogueOpen && typeof window.advanceDialogue === 'function') {
          window.advanceDialogue(); return true;
        }
        return false;
      }).catch(() => false);
      if (!open) break;
      await sleep(100);
    }

    // 全問正解 → 結果モーダル → 閉じると扉が開いて箱が並ぶ
    const setup = await ev(() => {
      window.setupShrineArena(1);
      shrineAnswers = [true, true, true];
      window.finishShrineQuiz();
      return {
        resultShown: document.getElementById('shrine-result-modal').style.display,
        body: document.getElementById('shrine-result-body').textContent,
      };
    });
    check(`${view.name} 全問正解で扉と箱の案内が出る`,
      setup.resultShown === 'flex' && setup.body.includes('奥の扉が開いた')
      && setup.body.includes('大きい箱'), setup.body.slice(0, 80));
    await ev(() => document.getElementById('btn-shrine-result-close').click());
    // 扉が滑って開く(1.1秒)。負荷の高い環境ではフレームが遅れるため待つ
    await waitFor(async () => ev(() =>
      window.shrineHonden && window.shrineHonden.userData.door.position.x > 1.2
    ).catch(() => false), '扉が開く', 90000).catch(() => {});
    const door = await ev(() => ({
      pending: window.corridorRewardPending(),
      boxes: (window.corridorRewardBoxMeshes || []).map((b) => b.userData.boxSize),
      doorX: window.shrineHonden ? window.shrineHonden.userData.door.position.x : null,
    }));
    check(`${view.name} 扉が開いて大・中・小の箱が3つ並ぶ`,
      door.pending === true && door.boxes.join(',') === 'large,medium,small'
      && door.doorX > 1.2, JSON.stringify(door));
    await ev(() => {
      if (window.player) { window.player.position.set(0, 0, -5.0); window.player.rotation.y = Math.PI; }
      if (typeof updateShrineGateProximity === 'function') updateShrineGateProximity();
    });
    await sleep(900);
    await dismissPopups();
    await shot(path.join(OUT, `${view.name}-door-boxes.png`));

    // まっすぐ進んで箱に近づく → 選択モーダル
    await ev(() => {
      if (window.player) window.player.position.set(0, 0, -7.6);
      if (typeof updateShrineGateProximity === 'function') updateShrineGateProximity();
    });
    await waitFor(async () => ev(() =>
      document.getElementById('corridor-box-modal').style.display === 'flex'
    ).catch(() => false), '箱選択が開く', 60000).catch(async () => {
      const dbg = await ev(() => ({
        dialogueOpen: window.dialogueOpen,
        mapMode: typeof currentMapMode !== 'undefined' ? currentMapMode : null,
        pending: window.corridorRewardPending(),
        player: window.player ? [window.player.position.x, window.player.position.z] : null,
        proxType: typeof updateShrineGateProximity,
      })).catch((e) => String(e));
      console.log('  .. 箱選択デバッグ ' + JSON.stringify(dbg));
    });
    const modal = await ev(() => {
      const m = document.getElementById('corridor-box-modal');
      const btns = [...m.querySelectorAll('button[data-box-size]')];
      return {
        shown: m.style.display,
        labels: btns.map((b) => b.textContent.trim()),
        fits: btns.every((b) => {
          const r = b.getBoundingClientRect();
          return r.left >= 0 && r.right <= window.innerWidth && r.height >= 44;
        }),
      };
    });
    check(`${view.name} 箱に近づくと大・中・小の選択が開く`,
      modal.shown === 'flex' && modal.labels.length === 3 && modal.fits,
      JSON.stringify(modal));
    await shot(path.join(OUT, `${view.name}-box-choice.png`));

    // 星5を引く(乱数を固定) → 光の演出+吹っ飛び → 発表
    const before = await ev(() => ({
      equip: (window.playerEquipInventory || []).length,
      z: window.player ? window.player.position.z : null,
    }));
    await ev(() => { window.__origRandom = Math.random; Math.random = () => 0.01; });
    await ev(() => {
      window.__blowMax = { z: -Infinity, y: -Infinity };
      const t0 = performance.now();
      const sample = () => {
        if (window.player) {
          window.__blowMax.z = Math.max(window.__blowMax.z, window.player.position.z);
          window.__blowMax.y = Math.max(window.__blowMax.y, window.player.position.y);
        }
        if (performance.now() - t0 < 9000) requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });
    await ev(() => document.querySelector('#corridor-box-modal button[data-box-size="medium"]').click());
    await sleep(500);
    const fxShown = await ev(() => ({
      shown: document.getElementById('corridor-star5-effect').classList.contains('show'),
      particles: document.querySelectorAll('.corridor-star5-particles span').length,
    }));
    // 撮影が遅い環境でも演出の途中を撮れるよう、演出の時計を止めてから撮る
    await ev(() => {
      const st = document.createElement('style');
      st.id = 'e2e-freeze-fx';
      st.textContent = '#corridor-star5-effect.show { opacity: 1 !important; animation: none !important; } #corridor-star5-effect.show * { animation-play-state: paused !important; animation-delay: -0.9s !important; }';
      document.head.appendChild(st);
      window.__origNow = performance.now.bind(performance);
      const frozen = window.__origNow();
      performance.now = () => frozen;
    });
    await shot(path.join(OUT, `${view.name}-star5-effect.png`));
    await ev(() => {
      document.getElementById('e2e-freeze-fx')?.remove();
      if (window.__origNow) performance.now = window.__origNow;
    });
    await sleep(1200);
    const fx = await ev((shown) => ({
      ...shown,
      playerZ: window.__blowMax ? window.__blowMax.z : null,
      playerY: window.__blowMax ? window.__blowMax.y : null,
    }), fxShown);
    check(`${view.name} 星5で光の演出が出て主人公が吹っ飛ぶ`,
      fx.shown && fx.particles > 0 && (fx.playerZ > before.z + 0.3 || fx.playerY > 0.2),
      JSON.stringify(fx));
    await ev(() => { Math.random = window.__origRandom; });
    await waitFor(async () => ev(() =>
      document.getElementById('shrine-result-modal').style.display === 'flex'
      && document.getElementById('shrine-result-title').textContent.includes('星5')),
    '星5の発表', 30000);
    const granted = await ev(() => ({
      equip: (window.playerEquipInventory || []).length,
      last: (window.playerEquipInventory || []).slice(-1)[0] || null,
      title: document.getElementById('shrine-result-title').textContent,
      body: document.getElementById('shrine-result-body').textContent,
    }));
    check(`${view.name} 星5装備が所持品に入って発表される`,
      granted.equip === before.equip + 1 && granted.last
      && granted.last.rarity === 5 && ['頭', '服', '足'].includes(granted.last.part),
      JSON.stringify(granted));
    await shot(path.join(OUT, `${view.name}-star5-result.png`));
    await ev(() => document.getElementById('btn-shrine-result-close').click());
    await sleep(1200);

    // 一番ハズレ(金ぴかの完全な復活の薬)を引く。引く前に全員を傷つけ、1人をたおしておく
    await ev(() => {
      window.setupShrineArena(1);
      shrineAnswers = [true, true, true];
      window.finishShrineQuiz();
    });
    await sleep(400);
    await ev(() => document.getElementById('btn-shrine-result-close').click());
    await sleep(1400);
    const reviveBefore = await ev(() => {
      const fighters = getAllFighters();
      fighters.forEach((f, i) => { f.hp = i === 1 ? 0 : 1; f.mp = 0; });
      return {
        potion: consumables.potion,
        fullRevivePotion: consumables.fullRevivePotion || 0,
        states: fighters.map((f) => ({ hp: f.hp, maxHp: f.maxHp, mp: f.mp, maxMp: f.maxMp })),
      };
    });
    await ev(() => {
      if (window.player) window.player.position.set(0, 0, -7.6);
      if (typeof updateShrineGateProximity === 'function') updateShrineGateProximity();
      window.__origRandom = Math.random; Math.random = () => 0.9;
    });
    await waitFor(async () => ev(() =>
      document.getElementById('corridor-box-modal').style.display === 'flex'
    ).catch(() => false), '通常報酬の箱選択が開く', 60000).catch(() => {});
    await page.click('#corridor-box-modal button[data-box-size="small"]', { timeout: 60000 });
    await sleep(700);
    await ev(() => { Math.random = window.__origRandom; });
    const revive = await ev(() => ({
      potion: consumables.potion,
      fullRevivePotion: consumables.fullRevivePotion || 0,
      iconClass: document.getElementById('shrine-result-icon').className,
      states: getAllFighters().map((f) => ({ hp: f.hp, maxHp: f.maxHp, mp: f.mp, maxMp: f.maxMp })),
      title: document.getElementById('shrine-result-title').textContent,
      body: document.getElementById('shrine-result-body').textContent,
      shown: document.getElementById('shrine-result-modal').style.display,
    }));
    check(`${view.name} 一番ハズレで金ぴかの完全な復活の薬を持ち帰れる(その場では回復しない)`,
      revive.potion === reviveBefore.potion && revive.shown === 'flex'
      && revive.fullRevivePotion === reviveBefore.fullRevivePotion + 1
      && revive.title.includes('金ぴかの 完全な復活の薬')
      && revive.iconClass.includes('golden-potion-icon')
      && revive.body.includes('HPとMPが まんたん')
      && revive.states.length > 1
      && revive.states.every((f, i) => f.hp === reviveBefore.states[i].hp && f.mp === reviveBefore.states[i].mp),
      JSON.stringify({ before: reviveBefore, after: revive }));
    await shot(path.join(OUT, `${view.name}-normal-reward.png`));
    await ev(() => document.getElementById('btn-shrine-result-close').click());
    await sleep(800);

    // もちもの画面に金ぴか表示で出て、使うと全員復活+HP・MPまんたん
    await ev(() => {
      if (typeof window.openInventoryModal === 'function') window.openInventoryModal();
    });
    await sleep(600);
    const inv = await ev(() => {
      const list = document.getElementById('inventory-list');
      const row = [...list.querySelectorAll('.inventory-row')].find((r) => r.textContent.includes('金ぴかの完全な復活の薬'));
      return {
        found: !!row,
        golden: !!(row && row.querySelector('.golden-potion-badge')),
        text: row ? row.textContent.trim().slice(0, 80) : '',
      };
    });
    await ev(() => {
      const row = [...document.querySelectorAll('#inventory-list .inventory-row')]
        .find((r) => r.textContent.includes('金ぴかの完全な復活の薬'));
      if (row) row.scrollIntoView({ block: 'center' });
    });
    await shot(path.join(OUT, `${view.name}-inventory-potion.png`));
    await ev(() => {
      const btn = [...document.querySelectorAll('#inventory-list button')]
        .find((b) => (b.getAttribute('onclick') || '').includes("fullRevivePotion"));
      if (btn) btn.click();
    });
    await sleep(700);
    const used = await ev(() => ({
      fullRevivePotion: consumables.fullRevivePotion || 0,
      states: getAllFighters().map((f) => ({ hp: f.hp, maxHp: f.maxHp, mp: f.mp, maxMp: f.maxMp })),
    }));
    check(`${view.name} もちものから使うと全員復活+HP・MPまんたん`,
      inv.found && inv.golden
      && used.fullRevivePotion === reviveBefore.fullRevivePotion
      && used.states.length > 1
      && used.states.every((f) => f.hp === f.maxHp && f.mp === f.maxMp),
      JSON.stringify({ inv, used }));
    await shot(path.join(OUT, `${view.name}-inventory-used.png`));
    await ev(() => { document.getElementById('inventory-modal').style.display = 'none'; });
    await sleep(400);

    // 2問以下は扉が開かずコイン報酬
    const partial = await ev(() => {
      window.setupShrineArena(1);
      const coinsBefore = coins;
      shrineAnswers = [true, true, false];
      window.finishShrineQuiz();
      return {
        coinsDelta: coins - coinsBefore,
        body: document.getElementById('shrine-result-body').textContent,
        pending: window.corridorRewardPending(),
      };
    });
    check(`${view.name} 2問正解は扉が開かずコイン報酬`,
      partial.coinsDelta === 100 && partial.pending === false
      && partial.body.includes('100コイン'), JSON.stringify(partial));
    await shot(path.join(OUT, `${view.name}-partial-coins.png`));

    await ctx.close();
  }

  fs.writeFileSync(path.join(OUT, 'report.json'),
    JSON.stringify({ passed, failed, results }, null, 2));
  console.log(`\n学びの回廊ごほうび箱 実ブラウザ確認: ${passed} passed / ${failed} failed`);
  process.exitCode = failed === 0 ? 0 : 1;
} catch (e) {
  console.error('ERROR', e && e.message || e);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
