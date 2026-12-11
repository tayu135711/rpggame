// みはらし台と朝の拾い物の撤去の確認 (2026/12/11 ユーザーの決定)
//   v5 セーブ(みはらし台を所持・設置・自由配置)を読み込み、移行で取り除かれて
//   返金されること、家具の定義・宝箱抽選・採集ポイントから消えていること、
//   固定のみはらし台の跡地が普通の地面になっていることを実測する。
// 使い方: npm run build のあと node scripts/e2e-remove-lookout-morning.mjs <出力先>
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.argv[2] || path.join(root, 'e2e-report', 'island-slope-height');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8981;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/`;

let browser = null;
const report = {};
try {
  {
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
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage', '--renderer-process-limit=1', '--js-flags=--max-old-space-size=512', '--disable-extensions', '--mute-audio'],
  });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('[pageerror] ' + String(e).slice(0, 160)));
  let browserDead = false;
  const ev = (fn, arg) => Promise.race([
    page.evaluate(fn, arg).catch((e) => {
      if (String(e).includes('has been closed') || String(e).includes('crashed')) browserDead = true;
      console.log('[eval-error] ' + String(e).slice(0, 160)); return null;
    }),
    sleep(300000).then(() => null),
  ]);

  const saveDump = JSON.parse(fs.readFileSync(path.join(root, '..', '..', 'playthrough-run', 'save-ending.json'), 'utf8'));
  // v5 セーブ相当に書き換える: みはらし台を在庫1・スポット1・自由配置1持たせ、朝露ハーブ取得済みにする
  const saveKey = Object.keys(saveDump).find((k) => k.includes('save')) || 'capture_rpg_save_v1';
  const saveData = JSON.parse(saveDump[saveKey]);
  report.beforeCoins = saveData.coins || 0;
  saveData.version = 5;
  saveData.decorationInventory = { ...(saveData.decorationInventory || {}), lookout: 1 };
  saveData.placedDecorations = { ...(saveData.placedDecorations || {}), decoB1: 'lookout' };
  saveData.freeDecorations = [...(saveData.freeDecorations || []), { id: 'free-lookout-test', itemKey: 'lookout', x: 2, z: 2, rotation: 0 }];
  saveData.storyFlags = { ...(saveData.storyFlags || {}), foundIslandDiscovery_morningHerb: true };
  saveDump[saveKey] = JSON.stringify(saveData);
  report.injected = { saveKey, beforeCoins: report.beforeCoins };
  await page.addInitScript((dump) => {
    for (const [k, v] of Object.entries(dump)) { try { localStorage.setItem(k, v); } catch (e) {} }
    try { localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({ renderScale: '0.5', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 0 })); } catch (e) {}
    if (navigator.serviceWorker) {
      navigator.serviceWorker.register = () => Promise.resolve({ scope: location.href, addEventListener() {}, removeEventListener() {}, unregister: () => Promise.resolve(true), update: () => Promise.resolve() });
    }
  }, saveDump);

  await page.goto(BASE, { waitUntil: 'commit', timeout: 300000 }).catch((e) => console.log('[goto] ' + String(e).slice(0, 120)));
  {
    let tries = 0;
    for (;;) {
      const ready = await ev(() => typeof openIslandOverlay === 'function' && typeof updateIslandPlayer === 'function');
      if (ready) break;
      if (browserDead) throw new Error('ブラウザが終了した');
      if (++tries > 200) throw new Error('ゲームが読み込めない');
      if (tries % 10 === 0) console.log('[load] waiting tries=' + tries);
      await sleep(1500);
    }
    console.log('[load] ready');
  }
  // セーブを読み込んで島の半径(フェーズC)を反映させるため「つづきから」で開始する
  await ev(() => { document.getElementById('title-tap-start')?.click(); });
  await sleep(1500);
  await ev(() => { document.getElementById('btn-title-continue')?.click(); });
  {
    let tries = 0;
    for (;;) {
      const state = await ev(() => ({
        radius: typeof getCurrentIslandRadius === 'function' ? getCurrentIslandRadius() : null,
        islandOpen: typeof islandOverlayOpen !== 'undefined' ? !!islandOverlayOpen : false,
      }));
      if (state && state.radius >= 13.4) break;
      if (browserDead) throw new Error('ブラウザが終了した');
      if (++tries > 120) throw new Error('セーブ読み込みで島が広がらない: ' + JSON.stringify(state));
      if (tries % 10 === 0) console.log('[start] waiting tries=' + tries + ' ' + JSON.stringify(state));
      await sleep(1500);
    }
    console.log('[start] island radius ready');
  }
  await sleep(1500);

  const cdp = await ctx.newCDPSession(page);
  const shot = async (name) => {
    try {
      await ev(() => { document.getAnimations().forEach((a) => { try { a.finish(); } catch (e) {} }); });
      await sleep(2500);
      const { data } = await Promise.race([
        cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: false }),
        sleep(300000).then(() => { throw new Error('capture timeout'); }),
      ]);
      fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(data, 'base64'));
    } catch (e) { console.log('  [shot-skip] ' + name + ': ' + String(e).slice(0, 120)); }
  };

  const closeDialogue = async () => {
    for (let i = 0; i < 240; i++) {
      const done = await ev(() => {
        const choice = document.querySelector('.dialogue-choice-btn');
        if (choice) { choice.click(); return false; }
        if (typeof dialogueOpen !== 'undefined' && dialogueOpen && typeof advanceDialogue === 'function') { advanceDialogue(); return false; }
        const modalBtn = [...document.querySelectorAll('.modal-overlay button, .modal-box button')]
          .find((b) => b.offsetParent !== null && /うけとる|とじる|OK|はい/.test(b.textContent || ''));
        if (modalBtn) { modalBtn.click(); return false; }
        const queueLen = (typeof dialogueQueue !== 'undefined' && dialogueQueue) ? dialogueQueue.length : 0;
        return queueLen === 0;
      });
      if (done) break;
      await sleep(150);
    }
  };

  await sleep(2000);
  await closeDialogue();
  // 残った会話・モーダルを閉じ切って歩ける状態にする
  await ev(() => {
    try { dialogueQueue.length = 0; } catch (e) {}
    if (typeof dialogueOpen !== 'undefined') dialogueOpen = false;
    const b = document.getElementById('dialogue-box'); if (b) b.style.display = 'none';
    document.querySelectorAll('.modal-overlay').forEach((m) => { m.style.display = 'none'; m.classList.remove('show'); });
    if (typeof closeConfirmDialog === 'function') closeConfirmDialog();
  });
  await sleep(2000);
  await closeDialogue();
  await ev(() => {
    try { dialogueQueue.length = 0; } catch (e) {}
    if (typeof dialogueOpen !== 'undefined') dialogueOpen = false;
    const b = document.getElementById('dialogue-box'); if (b) b.style.display = 'none';
    document.querySelectorAll('.modal-overlay').forEach((m) => { m.style.display = 'none'; m.classList.remove('show'); });
  });
  await sleep(1000);
  report.state = await ev(() => ({
    menuOpen: typeof isIslandMenuOpen === 'function' ? isIslandMenuOpen() : null,
    dialogueOpen: typeof dialogueOpen !== 'undefined' ? dialogueOpen : null,
    cutscene: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
    overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
  }));
  console.log('state: ' + JSON.stringify(report.state));

  // 移行の結果: みはらし台が消え、3個ぶん360コインが返金されている
  report.migration = await ev(() => ({
    coins: typeof coins !== 'undefined' ? coins : null,
    inventoryLookout: (typeof decorationInventory !== 'undefined') ? (decorationInventory.lookout || 0) : null,
    placedLookout: (typeof placedDecorations !== 'undefined') ? Object.values(placedDecorations).filter((v) => v === 'lookout').length : null,
    freeLookout: (typeof freeDecorations !== 'undefined') ? freeDecorations.filter((r) => r.itemKey === 'lookout').length : null,
    morningFlag: (typeof storyFlags !== 'undefined') ? !!storyFlags.foundIslandDiscovery_morningHerb : null,
    version: (() => { try { return JSON.parse(localStorage.getItem('capture_rpg_save_v1')).version; } catch (e) { return null; } })(),
  }));
  report.migration.refund = (report.migration.coins ?? 0) - report.beforeCoins;
  console.log('migration: ' + JSON.stringify(report.migration));

  // 家具の定義・宝箱抽選・採集ポイント
  report.defs = await ev(() => {
    const defs = window.DECORATION_ITEM_DEFS || [];
    const rolls = new Set();
    for (let i = 0; i < 300; i++) { const k = window.rollChestFurnitureKey && window.rollChestFurnitureKey(); if (k) rolls.add(k); }
    return {
      defCount: defs.length,
      hasLookoutDef: defs.some((d) => d.key === 'lookout'),
      shopLookout: defs.some((d) => d.key === 'lookout' && d.source === 'shop'),
      chestRollLookout: rolls.has('lookout'),
      chestRollKinds: rolls.size,
      discoveries: (() => { try { return ISLAND_DISCOVERIES.map((d) => d.id + (d.time ? ':' + d.time : '')); } catch (e) { return null; } })(),
      timeSlot: (() => { try { return islandDiscoveryTimeSlot(); } catch (e) { return null; } })(),
      lookoutSurfaceFn: typeof window.registerIslandLookoutSurface,
      plazaHeight: window.getIslandGroundHeightAt ? window.getIslandGroundHeightAt(0, 12.6) : null,
      formerLookoutHeight: window.getIslandGroundHeightAt ? window.getIslandGroundHeightAt(-12.8, 0) : null,
    };
  });
  console.log('defs: ' + JSON.stringify(report.defs));

  const walk = (setup) => ev((s) => {
    const p = islandPlayer;
    p.position.set(s.x, 0, s.z);
    p.rotation.y = s.rotY || 0;
    smoothIslandMoveX = 0; smoothIslandMoveZ = 0;
    for (const k of ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright']) keys[k] = false;
    if (s.key) keys[s.key] = true;
    let maxY = 0;
    for (let i = 0; i < (s.frames || 240); i++) {
      updateIslandPlayer(1 / 30);
      if (p.position.y > maxY) maxY = p.position.y;
    }
    if (s.key) keys[s.key] = false;
    smoothIslandMoveX = 0; smoothIslandMoveZ = 0;
    for (let i = 0; i < 30; i++) updateIslandPlayer(1 / 30);
    if (typeof followIslandCamera === 'function') followIslandCamera(true);
    return { x: p.position.x, y: p.position.y, z: p.position.z, maxY };
  }, setup);

  // 固定のみはらし台の跡地(-12.8, 0): 構造物が無く地面の高さで立てる
  report.formerLookoutStand = await walk({ x: -12.8, z: 0, key: null, frames: 10, rotY: -Math.PI / 2 });
  console.log('formerLookoutStand: ' + JSON.stringify(report.formerLookoutStand));
  await shot('former-lookout-site');

  // 感謝の広場の台座は残っている
  report.plazaStand = await walk({ x: 0.8, z: 12.6, key: null, frames: 10, rotY: Math.PI });
  console.log('plazaStand: ' + JSON.stringify(report.plazaStand));
  await shot('plaza-on-base');

  // 家具ピッカーにみはらし台が出ない(島エディタを開いて一覧を数える)
  report.picker = await ev(() => {
    if (typeof openIslandOverlay === 'function') openIslandOverlay();
    if (typeof setDecorationMode === 'function') setDecorationMode(true);
    const list = document.getElementById('decoration-picker-list');
    return { textHasLookout: list ? (list.textContent || '').includes('みはらし台') : null };
  });
  console.log('picker: ' + JSON.stringify(report.picker));

  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
  console.log('DONE');
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
