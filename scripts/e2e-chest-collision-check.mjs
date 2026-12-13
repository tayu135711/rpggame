// 宝箱の当たり判定の実ブラウザ確認 (2026/12/13)
// ① 宝箱へ向かって歩き続けても通り抜けられず、手前で止まる
// ② 止まった位置からZキーで開けられる
// ③ 開けたら当たり判定が外れる
// ④ 全ステージ(1〜17・101〜105)の1階/2階で、飾り判定の登録後も
//    出現位置からゲート・宝箱(開けられる距離)・回復の泉へ歩ける
// 使い方: npm run build のあと node scripts/e2e-chest-collision-check.mjs
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(process.env.HOME, 'workspace', 'chest-collision-evidence');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8971;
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

  /* ===== ①〜③ 宝箱へ歩いて止まる・開ける・判定が外れる ===== */
  await ev(() => { closeIslandOverlay(); openedChestIds.clear(); setupStage1Floor2(); });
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
    // 南からまっすぐ歩ける宝箱を選ぶ(壁・障害物が間に入らないもの)
    const clear = (c) => {
      for (let d = 1.3; d <= 2.6; d += 0.2) {
        const x = c.mesh.position.x, z = c.mesh.position.z + d;
        if (collidesWithWalls(x, z, 0.4) || checkCollision(x, z, 0.5)) return false;
      }
      return true;
    };
    const chest = chests.find((c) => !c.opened && !c.isMimic && clear(c));
    if (!chest) return null;
    window.__chestId = chest.id;
    player.position.set(chest.mesh.position.x, 0, chest.mesh.position.z + 2.6);
    return { id: chest.id, x: chest.mesh.position.x, z: chest.mesh.position.z, obstacles: obstacles.length, hasObstacle: !!chest.obstacle };
  });
  await drain();
  check('宝箱に当たり判定が登録されている', !!setup && setup.hasObstacle, JSON.stringify(setup));
  await page.screenshot({ path: path.join(OUT, '01-before-walk.png'), timeout: 180000 });
  // 北(W)へ歩き続ける(キー入力は keys へ直接入れる)
  await drain();
  const gateState = await ev(() => ({
    dialogueOpen: typeof dialogueOpen !== 'undefined' ? dialogueOpen : null,
    battleState: typeof battleState !== 'undefined' ? !!battleState : null,
    confirmDialogOpen: typeof confirmDialogOpen !== 'undefined' ? confirmDialogOpen : null,
    stageSelectOpen: typeof stageSelectOpen !== 'undefined' ? stageSelectOpen : null,
    fieldEventLock: !!window.fieldEventLock,
    islandVisible: typeof islandVisible !== 'undefined' ? islandVisible : null,
    mapMode: typeof currentMapMode !== 'undefined' ? currentMapMode : null,
  }));
  console.log('[gate]', JSON.stringify(gateState));
  await ev(() => { window.fieldEventLock = false; window.keys['w'] = true; });
  // swiftshader ではフレームが極端に遅いため、近づくまで待つ
  for (let i = 0; i < 90; i++) {
    await sleep(1000);
    const d = await ev(() => {
      const chest = chests.find((c) => c.id === window.__chestId);
      return chest ? Math.hypot(player.position.x - chest.mesh.position.x, player.position.z - chest.mesh.position.z) : 99;
    });
    if (d < 1.4) break;
  }
  await sleep(3000);
  await ev(() => { window.keys['w'] = false; });
  const stopped = await ev(() => {
    const chest = chests.find((c) => c.id === window.__chestId);
    return {
      dist: Math.hypot(player.position.x - chest.mesh.position.x, player.position.z - chest.mesh.position.z),
      pz: player.position.z, cz: chest.mesh.position.z,
    };
  });
  check('宝箱を通り抜けられず手前で止まる', stopped.pz > stopped.cz && stopped.dist >= 1.0 && stopped.dist < 1.4, JSON.stringify(stopped));
  await page.screenshot({ path: path.join(OUT, '02-stopped-at-chest.png'), timeout: 180000 });
  // Zキーで開ける(キーイベント経由でラッチを立てる)
  for (let i = 0; i < 60; i++) {
    await ev(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keyup', { key: 'z', code: 'KeyZ', bubbles: true }));
    });
    await sleep(1000);
    const done = await ev(() => {
      const chest = chests.find((c) => c.id === window.__chestId);
      return !!chest && chest.opened;
    });
    if (done) break;
  }
  await sleep(2500);
  const opened = await ev(() => {
    const chest = chests.find((c) => c.id === window.__chestId && c.opened);
    return chest ? { id: chest.id, obstacleGone: !chest.obstacle } : null;
  });
  check('止まった位置から開けられ、判定が外れる', !!opened && opened.obstacleGone, JSON.stringify(opened));
  await page.screenshot({ path: path.join(OUT, '03-after-open.png'), timeout: 180000 });

  /* ===== ④ 全ステージ到達可能性(飾り判定の登録後) ===== */
  const audit = async (tag) => ev((tag) => {
    const sx = window.player.position.x, sz = window.player.position.z;
    const blocked = (x, z) => collidesWithWalls(x, z, 0.4) || checkCollision(x, z, 0.5);
    const pts = [[sx, sz]];
    obstacles.forEach((o) => pts.push([o.x, o.z]));
    mazeWallColliders.forEach((w) => { pts.push([w.minX, w.minZ]); pts.push([w.maxX, w.maxZ]); });
    chests.forEach((c) => pts.push([c.mesh.position.x, c.mesh.position.z]));
    healSpots.forEach((s) => pts.push([s.mesh.position.x, s.mesh.position.z]));
    if (bossGate) pts.push([bossGate.x, bossGate.z]);
    let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
    pts.forEach(([x, z]) => { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); });
    minX -= 3; maxX += 3; minZ -= 3; maxZ += 3;
    const step = 0.25;
    const NX = Math.min(800, Math.round((maxX - minX) / step) + 1);
    const NZ = Math.min(800, Math.round((maxZ - minZ) / step) + 1);
    const idx = (x, z) => [Math.round((x - minX) / step), Math.round((z - minZ) / step)];
    const seen = new Uint8Array(NX * NZ);
    const [i0, j0] = idx(sx, sz);
    const q = [[i0, j0]]; seen[i0 * NZ + j0] = 1;
    while (q.length) {
      const [i, j] = q.pop();
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const a = i + di, b = j + dj;
        if (a < 0 || b < 0 || a >= NX || b >= NZ || seen[a * NZ + b]) continue;
        if (blocked(minX + a * step, minZ + b * step)) continue;
        seen[a * NZ + b] = 1; q.push([a, b]);
      }
    }
    const reach = (x, z, r) => {
      const [ci, cj] = idx(x, z);
      const rad = Math.ceil(r / step);
      for (let a = Math.max(0, ci - rad); a <= Math.min(NX - 1, ci + rad); a++)
        for (let b = Math.max(0, cj - rad); b <= Math.min(NZ - 1, cj + rad); b++)
          if (seen[a * NZ + b] && Math.hypot(minX + a * step - x, minZ + b * step - z) <= r) return true;
      return false;
    };
    const probs = [];
    if (blocked(sx, sz)) probs.push('出現位置が障害物の中');
    // ステージ6・2階の門は金の皿が来たときだけ開く仕様のため、閉じた状態では届かなくて正しい
    if (tag !== 'S6F2' && bossGate && bossGate.x !== null && !reach(bossGate.x, bossGate.z, 1.9)) probs.push('ゲートへ歩けない');
    chests.forEach((c) => {
      if (String(c.id).startsWith('hidden-')) return; // 隠し部屋はひび割れ壁経由
      if (c.mesh.position.x >= 60) return; // 家の中は入口ワープの別室
      if (!reach(c.mesh.position.x, c.mesh.position.z, 1.35)) probs.push('宝箱の開けられる距離へ歩けない: ' + c.id);
    });
    healSpots.forEach((s, k) => {
      if (s.mesh.position.x >= 60) return;
      if (!reach(s.mesh.position.x, s.mesh.position.z, 1.75)) probs.push('回復の泉' + k + 'の発動距離へ歩けない');
    });
    return { tag, probs, chests: chests.length, healSpots: healSpots.length, obstacles: obstacles.length };
  }, tag);

  for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 101, 102, 103, 104, 105]) {
    await ev((n) => {
      openedChestIds.clear();
      if (typeof window['setupStage' + n] === 'function') window['setupStage' + n]();
      else setupLateStageFloor1(n);
    }, n);
    await sleep(600); // 飾り判定の遅延登録(setTimeout 0)を待つ
    if (n === 101) {
      await ev(() => { if (ship101DoorHandle) removeRemovableWallSegment(ship101DoorHandle); if (ship101BarricadeHandle) removeRemovableWallSegment(ship101BarricadeHandle); });
    }
    const r1 = await audit('S' + n + 'F1');
    check(`ステージ${n} 1階: ゲート・宝箱・回復の泉へ歩ける(宝箱${r1.chests}・泉${r1.healSpots}・障害物${r1.obstacles})`, r1.probs.length === 0, r1.probs.slice(0, 4).join(' / '));
    const hasF2 = await ev((n) => typeof window['setupStage' + n + 'Floor2'] === 'function', n);
    if (hasF2) {
      await ev((n) => window['setupStage' + n + 'Floor2'](), n);
      await sleep(600);
      const r2 = await audit('S' + n + 'F2');
      check(`ステージ${n} 2階: ゲート・宝箱・回復の泉へ歩ける(宝箱${r2.chests}・泉${r2.healSpots}・障害物${r2.obstacles})`, r2.probs.length === 0, r2.probs.slice(0, 4).join(' / '));
    }
  }
} catch (e) {
  console.error(e);
  failed++;
} finally {
  fs.writeFileSync(path.join(OUT, 'result.json'), JSON.stringify({ passed, failed, results }, null, 2));
  console.log(`宝箱の当たり判定 e2e: ${passed} passed, ${failed} failed`);
  if (browser) await browser.close();
  server.kill();
  process.exitCode = failed ? 1 : 0;
}
