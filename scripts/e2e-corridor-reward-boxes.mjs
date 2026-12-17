#!/usr/bin/env node
/* 学びの回廊ごほうび箱の実ブラウザ確認 (2026/12/17)
   全問正解→奥の扉が開く→まっすぐ進む→大・中・小の箱から1つ選ぶ→
   星5当選演出(光+吹っ飛び)と通常報酬(きずぐすり)を確認する。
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
    await page.addInitScript(() => {
      try {
        localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({
          renderScale: '0.5', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 30,
        }));
      } catch (e) { /* 保存できない環境では既定のまま */ }
    });
    const ev = (fn, arg) => page.evaluate(fn, arg);
    const cdp = await ctx.newCDPSession(page);
    async function shot(file) {
      await sleep(350);
      const res = await Promise.race([
        cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: false })
          .catch((e) => ({ error: String(e && e.message || e).slice(0, 160) })),
        sleep(120000).then(() => ({ error: 'captureScreenshot timeout' })),
      ]);
      if (res && res.data) fs.writeFileSync(file, Buffer.from(res.data, 'base64'));
      else check('スクリーンショット ' + path.basename(file), false, res && res.error);
    }
    async function waitFor(condFn, desc, timeoutMs = 300000) {
      const start = Date.now();
      while (Date.now() - start < timeoutMs) {
        if (await condFn().catch(() => false)) return true;
        await sleep(400);
      }
      throw new Error('タイムアウト: ' + desc);
    }

    // 正規の開始手順: タイトル→はじめから→見た目選択→島→ステージ1
    // (タイトル状態のまま回廊だけ呼ぶと島画面のままになり近接判定も動かない)
    await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 600000 });
    await page.waitForSelector('#btn-title-new', { state: 'visible', timeout: 600000 });
    await sleep(3000);
    for (let i = 0; i < 10; i++) {
      try { await ev(() => { localStorage.clear(); sessionStorage.clear(); }); break; }
      catch (e) { await sleep(2000); }
    }
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 600000 });
    await page.waitForSelector('#btn-title-new', { state: 'visible', timeout: 600000 });
    await waitFor(async () => ev(() =>
      typeof window.setupShrineArena === 'function'
      && typeof window.finishShrineQuiz === 'function'
      && !!document.getElementById('corridor-box-modal')).catch(() => false),
    '回廊まわりの読み込み');
    console.log('  .. タイトル到達');
    await ev(() => document.getElementById('btn-title-new').click());
    for (let i = 0; i < 160; i++) {
      const st = await ev(() => ({
        confirm: window.confirmDialogOpen === true,
        appearance: document.getElementById('appearance-modal')?.classList.contains('show'),
      })).catch(() => ({}));
      if (st.appearance) break;
      if (st.confirm) { await ev(() => document.getElementById('btn-generic-confirm-yes').click()); break; }
      await sleep(500);
    }
    await page.waitForSelector('#btn-appearance-start', { state: 'visible', timeout: 180000 });
    await ev(() => document.getElementById('btn-appearance-start').click());
    {
      const t0 = Date.now();
      for (;;) {
        if (Date.now() - t0 > 600000) throw new Error('島で動けるようにならない');
        const s = await ev(() => ({
          cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
          dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
          island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
          overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
          nameModal: (() => { const el = document.getElementById('name-input-modal'); return !!el && (el.classList.contains('show') || getComputedStyle(el).display !== 'none'); })(),
          confirm: window.confirmDialogOpen === true,
        })).catch(() => null);
        if (!s) { await sleep(500); continue; }
        if (s.confirm) { await ev(() => document.getElementById('btn-generic-confirm-yes')?.click()); await sleep(400); continue; }
        if (s.nameModal) {
          await ev(() => { const i = document.getElementById('player-name-input'); if (i) i.value = 'てすと'; document.getElementById('name-confirm-btn')?.click(); });
          await sleep(400); continue;
        }
        if (s.dlg) {
          await ev(() => {
            if (typeof dialogueChoiceOpen !== 'undefined' && dialogueChoiceOpen) {
              document.querySelector('#dialogue-choice-options button')?.click(); return;
            }
            if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
          });
          await sleep(150); continue;
        }
        if (!s.cut && s.island && s.overlay) break;
        await sleep(400);
      }
    }
    console.log('  .. 島に到着');
    await ev(() => {
      const b = document.getElementById('btn-login-bonus-close'); if (b) b.click();
      if (typeof closeIslandOverlay === 'function') closeIslandOverlay();
      window.reloadCurrentStage(1);
    });
    await sleep(2500);
    // ステージ入場の会話が残っていたら進めて閉じる
    for (let i = 0; i < 60; i++) {
      const dlg = await ev(() => typeof dialogueOpen !== 'undefined' && dialogueOpen).catch(() => false);
      if (!dlg) break;
      await ev(() => {
        if (typeof dialogueChoiceOpen !== 'undefined' && dialogueChoiceOpen) {
          document.querySelector('#dialogue-choice-options button')?.click(); return;
        }
        if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
      }).catch(() => {});
      await sleep(200);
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
    await sleep(1600); // 扉が滑って開く(1.1秒)
    const door = await ev(() => ({
      pending: window.corridorRewardPending(),
      boxes: (window.corridorRewardBoxMeshes || []).map((b) => b.userData.boxSize),
      doorX: window.shrineHonden ? window.shrineHonden.userData.door.position.x : null,
    }));
    check(`${view.name} 扉が開いて大・中・小の箱が3つ並ぶ`,
      door.pending === true && door.boxes.join(',') === 'large,medium,small'
      && door.doorX > 1.2, JSON.stringify(door));
    await ev(() => {
      if (window.player) { window.player.position.set(0, 0, -3.6); window.player.rotation.y = Math.PI; }
      if (typeof updateShrineGateProximity === 'function') updateShrineGateProximity();
    });
    await sleep(900);
    await shot(path.join(OUT, `${view.name}-door-boxes.png`));

    // まっすぐ進んで箱に近づく → 選択モーダル
    await ev(() => {
      if (window.player) window.player.position.set(0, 0, -7.0);
      if (typeof updateShrineGateProximity === 'function') updateShrineGateProximity();
    });
    await sleep(600);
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
    await page.click('#corridor-box-modal button[data-box-size="medium"]', { timeout: 30000 });
    await sleep(750);
    const fx = await ev(() => ({
      shown: document.getElementById('corridor-star5-effect').classList.contains('show'),
      particles: document.querySelectorAll('.corridor-star5-particles span').length,
      playerZ: window.player ? window.player.position.z : null,
      playerY: window.player ? window.player.position.y : null,
    }));
    check(`${view.name} 星5で光の演出が出て主人公が吹っ飛ぶ`,
      fx.shown && fx.particles > 0 && fx.playerZ > before.z + 0.5,
      JSON.stringify(fx));
    await shot(path.join(OUT, `${view.name}-star5-effect.png`));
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

    // 通常報酬(きずぐすり)を引く
    await ev(() => {
      window.setupShrineArena(1);
      shrineAnswers = [true, true, true];
      window.finishShrineQuiz();
    });
    await sleep(400);
    await ev(() => document.getElementById('btn-shrine-result-close').click());
    await sleep(1400);
    const potionBefore = await ev(() => consumables.potion);
    await ev(() => {
      if (window.player) window.player.position.set(0, 0, -7.0);
      if (typeof updateShrineGateProximity === 'function') updateShrineGateProximity();
      window.__origRandom = Math.random; Math.random = () => 0.9;
    });
    await sleep(500);
    await page.click('#corridor-box-modal button[data-box-size="small"]', { timeout: 30000 });
    await sleep(700);
    await ev(() => { Math.random = window.__origRandom; });
    const potion = await ev(() => ({
      count: consumables.potion,
      title: document.getElementById('shrine-result-title').textContent,
      shown: document.getElementById('shrine-result-modal').style.display,
    }));
    check(`${view.name} 通常報酬(きずぐすり)が渡って発表される`,
      potion.count === potionBefore + 1 && potion.shown === 'flex'
      && potion.title.includes('きずぐすり'), JSON.stringify(potion));
    await shot(path.join(OUT, `${view.name}-normal-reward.png`));
    await ev(() => document.getElementById('btn-shrine-result-close').click());
    await sleep(800);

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
