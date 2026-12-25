// 周AN 確認: 滑りの継続・向き / グリッド持ち越し / 動く壁のミニマップ矩形
//  PC 1280x720 / スマホ横持ち 740x360 で迷宮画面を撮影する。
// 使い方: npm run build のあと node scripts/e2e-audit-an-maze-transition.mjs <出力先>
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.argv[2] || path.join(root, 'e2e-report', 'audit-an');
fs.mkdirSync(OUT, { recursive: true });
const CHROME = process.env.CHROME_PATH
  || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.bin': 'application/octet-stream', '.glb': 'model/gltf-binary', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/') p = '/index.html';
  fs.readFile(path.join(root, 'dist', p), (err, data) => {
    if (err) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream' });
    res.end(data);
  });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${server.address().port}/`;
let passed = 0, failed = 0;
const check = (name, ok, detail) => {
  if (ok) { passed++; console.log('  [PASS] ' + name); }
  else { failed++; console.log('  [FAIL] ' + name + (detail ? ' — ' + detail : '')); }
};

let browser = null;
try {
  browser = await chromium.launch({
    executablePath: CHROME,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage', '--mute-audio'],
  });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('[pageerror] ' + String(e).slice(0, 200)));
  const ev = (fn, arg) => page.evaluate(fn, arg).catch((e) => { console.log('[eval-error] ' + String(e).slice(0, 200)); return null; });
  const saveDump = JSON.parse(fs.readFileSync(path.join(root, '..', '..', 'playthrough-run', 'save-ending.json'), 'utf8'));
  await page.addInitScript((dump) => {
    for (const [k, v] of Object.entries(dump)) { try { localStorage.setItem(k, v); } catch (e) {} }
    try { localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({ renderScale: '0.5', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 0 })); } catch (e) {}
    if (navigator.serviceWorker) {
      navigator.serviceWorker.register = () => Promise.resolve({ scope: location.href, addEventListener() {}, removeEventListener() {}, unregister: () => Promise.resolve(true), update: () => Promise.resolve() });
    }
  }, saveDump);
  await page.goto(BASE, { waitUntil: 'commit', timeout: 120000 }).catch((e) => console.log('[goto] ' + String(e).slice(0, 120)));
  for (let tries = 0; ; tries++) {
    if (await ev(() => typeof reloadCurrentStage === 'function' && !!window.player)) break;
    if (tries > 200) throw new Error('ゲームが読み込めない');
    await sleep(1500);
  }
  const enterStage = async (stageNo) => {
    await ev((n) => {
      const t = document.getElementById('title-screen'); if (t) t.style.display = 'none';
      document.body.classList.remove('title-screen-active');
      if (typeof window.closeTitleScreen === 'function') window.closeTitleScreen();
      try { closeIslandOverlay(); } catch (e) {}
      reloadCurrentStage(n);
    }, stageNo);
    for (let i = 0; i < 40; i++) {
      const st = await ev(() => {
        const G = (name) => { try { return eval(name); } catch (e) { return undefined; } };
        const choice = document.querySelector('.quiz-option-btn, .dialogue-choice-btn');
        if (choice && choice.getClientRects().length > 0) choice.click();
        else if (G('dialogueOpen') === true && typeof window.advanceDialogue === 'function') window.advanceDialogue();
        if (G('confirmDialogOpen') === true) document.getElementById('btn-generic-confirm-no')?.click();
        const lb = document.getElementById('btn-login-bonus-close');
        if (lb && lb.getClientRects().length > 0) lb.click();
        if (document.getElementById('daily-notice-modal')?.classList.contains('show')) {
          document.getElementById('btn-daily-notice-ok')?.click();
        }
        return { stage: G('currentStageNo'), dlg: G('dialogueOpen') === true, player: !!window.player };
      });
      if (st && st.stage === stageNo && st.player && !st.dlg) return true;
      await sleep(600);
    }
    return false;
  };

  // 1) グリッド迷宮 → 手作りマップ(12)で前フロアのグリッドを持ち越さない
  check('ステージ1に入った', await enterStage(1));
  await ev(() => { const es = eval('enemies'); if (Array.isArray(es)) es.length = 0; });
  const gridInStage1 = await ev(() => !!eval('currentMazeGrid'));
  check('ステージ1ではグリッドがある', gridInStage1 === true);
  check('ステージ12に入った', await enterStage(12));
  const gridInStage12 = await ev(() => eval('currentMazeGrid'));
  check('手作りマップでは前フロアのグリッドが残らない', gridInStage12 === null,
    'currentMazeGrid=' + String(gridInStage12 && '残っている'));
  check('ステージ1へ戻った', await enterStage(1));
  await ev(() => { const es = eval('enemies'); if (Array.isArray(es)) es.length = 0; });
  check('戻るとグリッドが置き直される', (await ev(() => !!eval('currentMazeGrid'))) === true);

  // 2) 氷床の滑り: キーを離しても滑り続け、向きは滑る方向
  const slideSetup = await ev(() => {
    const p = window.player.position;
    const dirs = [
      { key: 'd', dx: 1, dz: 0 }, { key: 'a', dx: -1, dz: 0 },
      { key: 's', dx: 0, dz: 1 }, { key: 'w', dx: 0, dz: -1 },
    ];
    let best = null;
    for (const d of dirs) {
      let clear = 0;
      for (let s = 0.5; s <= 16; s += 0.5) {
        const x = p.x + d.dx * s, z = p.z + d.dz * s;
        if (eval('collidesWithWalls')(x, z, 0.4, p.x, p.z) || eval('checkCollision')(x, z, 0.5, p.x, p.z)) break;
        clear = s;
      }
      if (!best || clear > best.clear) best = { ...d, clear };
    }
    if (!best || best.clear < 6) return { ok: false, best };
    const cx = p.x + best.dx * (best.clear / 2);
    const cz = p.z + best.dz * (best.clear / 2);
    const w = best.dx !== 0 ? best.clear + 2 : 3;
    const dep = best.dz !== 0 ? best.clear + 2 : 3;
    window.addJellyRect(cx, cz, w, dep, 'ice');
    return { ok: true, ...best, startX: p.x, startZ: p.z };
  });
  console.log('  [slideSetup] ' + JSON.stringify(slideSetup));
  check('滑り確認用の氷床を置けた', !!slideSetup && slideSetup.ok === true);
  if (slideSetup && slideSetup.ok) {
    const pos = () => ev(() => ({ x: window.player.position.x, z: window.player.position.z, rot: window.player.rotation.y }));
    const along = (a, b) => (a.x - b.x) * slideSetup.dx + (a.z - b.z) * slideSetup.dz;
    const startPos = await pos();
    await ev((k) => { window.fieldEventLock = false; window.keys[k] = true; }, slideSetup.key);
    let cur = startPos;
    for (let i = 0; i < 60 && along(cur, startPos) < 1.0; i++) { await sleep(1000); cur = await pos(); }
    await ev((k) => { window.keys[k] = false; }, slideSetup.key);
    const atRelease = await pos();
    let after = atRelease;
    let stillPolls = 0;
    for (let i = 0; i < 90; i++) {
      await sleep(1000);
      const next = await pos();
      // 低fps環境では1秒間隔でも止まって見えるため、3回続けて不動で終了
      if (Math.hypot(next.x - after.x, next.z - after.z) < 0.01) stillPolls++;
      else stillPolls = 0;
      after = next;
      if (stillPolls >= 3 && i > 2) break;
    }
    const movedAfterRelease = along(after, atRelease);
    const wantRot = Math.atan2(slideSetup.dx, slideSetup.dz);
    let rotDiff = Math.abs(Math.atan2(Math.sin(after.rot - wantRot), Math.cos(after.rot - wantRot)));
    console.log(`  [slide] start=${JSON.stringify(startPos)} release=${JSON.stringify(atRelease)} after=${JSON.stringify(after)} moved=${movedAfterRelease.toFixed(2)} rotDiff=${rotDiff.toFixed(3)}`);
    check('キーを離した後も滑り続ける(1.5以上)', movedAfterRelease > 1.5, 'moved=' + movedAfterRelease.toFixed(2));
    check('滑った後の向きが滑る方向', rotDiff < 0.35, 'rotDiff=' + rotDiff.toFixed(3));
  }

  // 3) 撮影: スマホ横 740x360 / PC 1280x720(ステージ1ミニマップ)
  await page.setViewportSize({ width: 740, height: 360 });
  await sleep(4000);
  await page.screenshot({ path: path.join(OUT, 'phone-740x360-stage1.png'), timeout: 180000 });
  await page.setViewportSize({ width: 1280, height: 720 });
  await sleep(4000);
  await page.screenshot({ path: path.join(OUT, 'pc-1280x720-stage1.png'), timeout: 180000 });

  // 4) 動く壁(ステージ14)
  check('ステージ14に入った', await enterStage(14));
  await ev(() => { const es = eval('enemies'); if (Array.isArray(es)) es.length = 0; });
  const movingWall = await ev(() => {
    const walls = eval('movingChocolateWalls');
    if (!Array.isArray(walls) || !walls.length) return { count: 0 };
    const w = walls[0];
    const before = w.colliderActive;
    w.colliderActive = true;
    const rects = window.minimapGateWallRects();
    const included = rects.includes(w.collider);
    w.colliderActive = before;
    return { count: walls.length, included };
  });
  console.log('  [movingWall] ' + JSON.stringify(movingWall));
  check('上がった動くチョコ壁がミニマップ壁矩形に入る',
    !!movingWall && movingWall.count > 0 && movingWall.included === true);
  console.log('  [screenshots] ' + OUT);
} finally {
  if (browser) await browser.close().catch(() => {});
  server.close();
}
console.log(`\n周AN e2e: ${passed} PASS / ${failed} FAIL`);
process.exit(failed ? 1 : 0);
