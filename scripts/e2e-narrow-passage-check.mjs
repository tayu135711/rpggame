// 細い通路の実ブラウザ確認 (2026/12/13 実機指摘)
// ステージ12部屋6で、回復スポットのある細いレーンを通って
// 隠し壁の手前まで歩け、南へ戻れることを確かめる。
// 使い方: npm run build のあと node scripts/e2e-narrow-passage-check.mjs
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(process.env.HOME, 'workspace', 'narrow-passage-evidence');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8972;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`;
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/`;

let passed = 0, failed = 0;
const results = [];
function check(name, ok, detail) {
  if (ok) { passed++; console.log('  [PASS] ' + name); }
  else { failed++; console.log('  [FAIL] ' + name + (detail ? ' — ' + detail : '')); }
  results.push({ name, ok, detail: detail || '' });
}

let browser = null;
try {
  {
    const t0 = Date.now();
    for (;;) {
      try { const res = await fetch(BASE); if (res.ok) break; } catch (e) { /* 起動待ち */ }
      if (Date.now() - t0 > 60000) throw new Error('配信サーバーが起動しない');
      await sleep(500);
    }
  }
  browser = await chromium.launch({
    executablePath: CHROME,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
  });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 300)));
  const ev = (fn, arg) => page.evaluate(fn, arg);

  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 });
  for (let i = 0; i < 120; i++) { if (await ev(() => !!document.getElementById('btn-title-new'))) break; await sleep(1000); }
  await sleep(3000);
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
  for (let i = 0; i < 120; i++) { if (await ev(() => !!document.getElementById('btn-appearance-start'))) break; await sleep(1000); }
  await sleep(2000);
  await ev(() => document.getElementById('btn-appearance-start').click());
  {
    const t0 = Date.now();
    for (;;) {
      if (Date.now() - t0 > 900000) throw new Error('島で動けるようにならない');
      const s = await ev(() => ({
        cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
        overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
      }));
      if (s.dlg) { await ev(() => { const b = document.querySelector('.dialogue-choice-btn'); if (b) { b.click(); return; } if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); await sleep(120); continue; }
      if (!s.cut && s.island && s.overlay) break;
      await sleep(400);
    }
  }
  await ev(() => { const b = document.getElementById('btn-login-bonus-close'); if (b) b.click(); });
  console.log('[ok] 島に到着');

  /* ===== ステージ12部屋6: 回復スポットの細いレーンを通って隠し壁へ届き、戻れる ===== */
  await ev(() => { closeIslandOverlay(); openedChestIds.clear(); setupStage12Room6(); });
  await sleep(2500);
  const drain = async () => {
    for (let i = 0; i < 40; i++) {
      const open = await ev(() => typeof dialogueOpen !== 'undefined' && dialogueOpen);
      if (!open) return;
      await ev(() => {
        const btn = document.querySelector('.dialogue-choice-btn');
        if (btn) { btn.click(); return; }
        if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
      });
      await sleep(300);
    }
  };
  await drain();
  const setup = await ev(() => {
    enemies.forEach((e) => { if (e.mesh) e.mesh.position.set(200, 0, 200); });
    const heal = healSpots[0];
    const hx = heal.mesh.position.x, hz = heal.mesh.position.z;
    player.position.set(hx, 0, hz + 2.4);
    player.rotation.y = Math.PI;
    return { hx, hz, obstacles: obstacles.map((o) => ({ x: o.x, z: o.z, r: o.r })) };
  });
  console.log('[setup]', JSON.stringify(setup));
  check('泉のレーンに判定が残っていない', !setup.obstacles.some((o) => Math.hypot(o.x - setup.hx, o.z - setup.hz) < 0.1), JSON.stringify(setup.obstacles));
  await page.screenshot({ path: path.join(OUT, '01-before-lane.png'), timeout: 180000 });

  const walkUntil = async (key, cond, label) => {
    await ev((k) => { window.fieldEventLock = false; window.keys[k] = true; }, key);
    let ok = false;
    for (let i = 0; i < 120; i++) {
      await sleep(1000);
      const s = await ev(() => ({
        x: player.position.x, z: player.position.z,
        confirm: window.confirmDialogOpen === true,
        dialogue: typeof dialogueOpen !== 'undefined' && dialogueOpen,
      }));
      if (s.confirm) await ev(() => { const b = document.getElementById('btn-generic-confirm-no'); if (b) b.click(); });
      if (s.dialogue) await drain();
      await ev((k) => { window.keys[k] = true; }, key);
      if (cond(s)) { ok = true; break; }
    }
    await ev((k) => { window.keys[k] = false; }, key);
    const end = await ev(() => ({ x: player.position.x, z: player.position.z }));
    console.log('[' + label + ']', JSON.stringify(end));
    return { ok, end };
  };

  // 北(W)へ歩き、泉を越えて蓋壁(隠し壁 z=-1、壁面 z=-0.75)の手前まで届く。
  // 主人公の壁判定半径0.4のため、北端は z=-0.35 付近で止まる。
  const north = await walkUntil('w', (s) => s.z < setup.hz - 0.7, 'north');
  check('泉のある細いレーンを通って隠し壁の手前まで歩ける', north.ok, JSON.stringify(north.end));
  await page.screenshot({ path: path.join(OUT, '02-past-spring.png'), timeout: 180000 });

  // 南(S)へ戻れる(ポケットに閉じ込められない)
  const south = await walkUntil('s', (s) => s.z > setup.hz + 1.8, 'south');
  check('レーンから南へ戻れる', south.ok, JSON.stringify(south.end));
  await page.screenshot({ path: path.join(OUT, '03-back-south.png'), timeout: 180000 });
} catch (e) {
  console.error(e);
  failed++;
} finally {
  fs.writeFileSync(path.join(OUT, 'result.json'), JSON.stringify({ passed, failed, results }, null, 2));
  console.log(`細い通路 e2e: ${passed} passed, ${failed} failed`);
  if (browser) await browser.close();
  server.kill();
  process.exitCode = failed ? 1 : 0;
}
