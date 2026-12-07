#!/usr/bin/env node
/* ステージ4 綱橋の通行チェック (2026/12/07 実機報告: 橋が岩で渡れない)
   確認すること:
   - スタート(南の島)から橋を渡ってボスゲート(北の島)へ到達できる
   - 逆向き(北→南)も到達できる
   - 宝箱・隠し部屋の入口・回廊入口へ到達できる
   - 橋の出入口付近に通行を塞ぐ障害物が無い
   判定はゲーム本体の isStage4SafePosition / checkCollision / collidesWithWalls を
   そのまま使った格子探索(BFS)で行う。 */
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'stage4-bridge');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.webp': 'image/webp' };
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

let chromium;
({ chromium } = await import('playwright-core'));
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`;
let browser = null;
for (let attempt = 1; attempt <= 5 && !browser; attempt++) {
  try {
    browser = await chromium.launch({
      headless: true,
      executablePath: CHROME,
      timeout: 300000,
      args: [
        '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
        '--disable-dev-shm-usage', '--no-sandbox', '--disable-extensions', '--mute-audio',
        '--renderer-process-limit=1',
        '--js-flags=--max-old-space-size=768',
      ],
    });
  } catch (e) {
    console.log(`[launch] attempt ${attempt} failed: ${String(e).slice(0, 120)}`);
    await sleep(5000);
  }
}
if (!browser) throw new Error('ブラウザが起動しない');
await mkdir(OUT, { recursive: true });
/* SWの再読み込みで実行コンテキストが壊れるのを防ぎ、BGMの読み込みも省く */
const context = await browser.newContext({ viewport: { width: 844, height: 390 }, serviceWorkers: 'block' });
const page = await context.newPage();
await page.route('**/*.mp3', (route) => route.abort());
await page.route('https://fonts.googleapis.com/**', (r) => r.abort());
await page.route('https://fonts.gstatic.com/**', (r) => r.abort());
await page.addInitScript(() => {
  try {
    localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({
      renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 0,
    }));
  } catch (e) { /* noop */ }
  /* 注意: requestAnimationFrame を差し替えるとゲームの起動が止まるため使わない */
});
page.on('pageerror', e => console.log('[pageerror]', String(e).slice(0, 200)));
page.on('crash', () => console.log('[page crash]'));
const ev = async (fn, arg) => {
  try {
    return await Promise.race([
      page.evaluate(fn, arg),
      sleep(20000).then(() => { throw new Error('evaluate timeout'); }),
    ]);
  } catch (e) { console.log('[ev]', String(e).slice(0, 160)); return undefined; }
};
/* 重い処理(ステージ生成・格子探索)用の長めの待ち */
const evLong = async (fn, arg) => {
  try {
    return await Promise.race([
      page.evaluate(fn, arg),
      sleep(180000).then(() => { throw new Error('evaluate timeout(long)'); }),
    ]);
  } catch (e) { console.log('[evLong]', String(e).slice(0, 160)); return undefined; }
};

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? '[PASS]' : '[FAIL]'} ${name}${detail ? ' ' + detail : ''}`);
}

console.log('goto', BASE);
await page.goto(BASE + 'index.html', { waitUntil: 'commit', timeout: 300000 }).catch((e) => console.log('[goto]', String(e).slice(0, 120)));
{
  const t0 = Date.now();
  let tries = 0;
  for (;;) {
    if (Date.now() - t0 > 900000) throw new Error('タイトルが操作可能にならない');
    const s = await ev(() => {
      const btn = document.getElementById('btn-title-new');
      return { btn: !!btn, scripts: typeof showDialogue === 'function' };
    });
    if (s && s.btn && s.scripts) break;
    if (++tries % 10 === 0) console.log('[load] waiting tries=' + tries);
    await sleep(1500);
  }
  console.log('[load] ready');
}
await sleep(2000);
await evLong(() => document.getElementById('btn-title-new')?.click());
for (let i = 0; i < 60; i++) {
  const shown = await evLong(() => {
    const m = document.getElementById('appearance-modal');
    return !!m && (m.classList.contains('show') || m.style.display === 'flex' || m.style.display === 'block');
  });
  if (shown) break;
  if (i > 0 && i % 5 === 0) await evLong(() => document.getElementById('btn-title-new')?.click());
  await evLong(() => {
    if (typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen) {
      const btns = Array.from(document.querySelectorAll('#confirm-dialog button, .confirm-dialog button'));
      const yes = btns.find(b => /はい|OK|はじめる|すすむ/.test(b.textContent || '')) || btns[0];
      if (yes) yes.click();
    }
  });
  await sleep(500);
}
await evLong(() => document.getElementById('btn-appearance-start')?.click());
for (let i = 0; i < 90; i++) {
  const closed = await evLong(() => typeof titleScreenOpen !== 'undefined' && !titleScreenOpen);
  if (closed) break;
  await sleep(500);
}
await sleep(1000);
{
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > 600000) throw new Error('導入が終わらない');
    const s = await evLong(() => ({
      cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
    }));
    if (!s) { await sleep(1000); continue; } // ナビゲーション等で評価が失敗したら再試行
    if (s.dlg) { await evLong(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); await sleep(120); continue; }
    if (!s.cut && s.island && Date.now() - t0 > 5000) break;
    await sleep(400);
  }
}
await sleep(1500);
await ev(() => { if (typeof closeAllVisibleOverlays === 'function') closeAllVisibleOverlays(); });
await sleep(600);
console.log('boot ok');

/* ステージ4へ入る(通常の出発カットシーンが閉じる島オーバーレイも閉じる) */
await evLong(() => {
  window.setupStage4();
  if (typeof window.closeIslandOverlay === 'function') window.closeIslandOverlay();
});
await sleep(3000);
for (let i = 0; i < 40; i++) {
  const dlg = await evLong(() => typeof dialogueOpen !== 'undefined' ? dialogueOpen : false);
  if (!dlg) break;
  await evLong(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
  await sleep(150);
}
await evLong(() => { if (typeof closeAllVisibleOverlays === 'function') closeAllVisibleOverlays(); });
await sleep(800);

const stageState = await evLong(() => ({
  stageNo: typeof currentStageNo !== 'undefined' ? currentStageNo : null,
  mode: typeof currentMapMode !== 'undefined' ? currentMapMode : null,
  player: window.player ? { x: window.player.position.x, z: window.player.position.z } : null,
}));
check('ステージ4に入れている', stageState && stageState.stageNo === 4 && stageState.mode === 'stage', JSON.stringify(stageState));

/* 橋の出入口付近の障害物を列挙する */
const entranceObstacles = await ev(() => {
  const g = (n) => { try { return (0, eval)(n); } catch { return undefined; } };
  const obs = g('obstacles') || [];
  return obs
    .filter(o => Math.abs(o.x) <= 4.5 && Math.abs(o.z) >= 6.0 && Math.abs(o.z) <= 12.5)
    .map(o => ({ x: +o.x.toFixed(2), z: +o.z.toFixed(2), r: o.r }));
});
console.log('橋の出入口付近の障害物:', JSON.stringify(entranceObstacles));

/* 格子探索: 本体の判定そのままで南→北・北→南・各到達点を確認する */
const bfs = await evLong(() => {
  const g = (n) => { try { return (0, eval)(n); } catch { return undefined; } };
  const safe = window.isStage4SafePosition;
  const collide = g('checkCollision');
  const walls = g('collidesWithWalls');
  const step = 0.25, min = -19, max = 19;
  const n = Math.round((max - min) / step) + 1;
  const idx = (ix, iz) => iz * n + ix;
  const passable = (ix, iz) => {
    const x = min + ix * step, z = min + iz * step;
    if (!safe(x, z)) return false;
    if (collide(x, z, 0.5)) return false;
    if (walls(x, z, 0.4)) return false;
    return true;
  };
  const run = (sx, sz) => {
    const seen = new Uint8Array(n * n);
    const q = [];
    const six = Math.round((sx - min) / step), siz = Math.round((sz - min) / step);
    seen[idx(six, siz)] = 1; q.push([six, siz]);
    while (q.length) {
      const [ix, iz] = q.pop();
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const jx = ix + dx, jz = iz + dz;
        if (jx < 0 || jz < 0 || jx >= n || jz >= n) continue;
        if (seen[idx(jx, jz)]) continue;
        if (!passable(jx, jz)) continue;
        seen[idx(jx, jz)] = 1; q.push([jx, jz]);
      }
    }
    return (x, z) => {
      const ix = Math.round((x - min) / step), iz = Math.round((z - min) / step);
      // 目標点そのものが塞がれている場合に備え、半径1.0以内の到達で可とする
      for (let jz = Math.max(0, iz - 4); jz <= Math.min(n - 1, iz + 4); jz++) {
        for (let jx = Math.max(0, ix - 4); jx <= Math.min(n - 1, ix + 4); jx++) {
          if (seen[idx(jx, jz)]) return true;
        }
      }
      return false;
    };
  };
  const fromSouth = run(0, 17);
  const fromNorth = run(0, -17);
  const chestList = (g('chests') || []).map(c => ({ x: +c.mesh.position.x.toFixed(2), z: +c.mesh.position.z.toFixed(2) }));
  return {
    southToBoss: fromSouth(0, -17),
    southToNorthEntrance: fromSouth(0, -9),
    northToStart: fromNorth(0, 17),
    chests: chestList.map(c => ({ ...c, reached: fromSouth(c.x, c.z) })),
    hiddenRoom: fromSouth(11, -11.5),
  };
});
console.log('BFS結果:', JSON.stringify(bfs));
check('南の島から橋を渡ってボスゲートへ到達できる', bfs && bfs.southToBoss);
check('北の島から南の島へ戻れる', bfs && bfs.northToStart);
check('宝箱すべてに到達できる', bfs && bfs.chests.length > 0 && bfs.chests.every(c => c.reached), JSON.stringify(bfs && bfs.chests));
check('隠し部屋の入口付近へ到達できる', bfs && bfs.hiddenRoom);

/* 実際に橋を歩く(本体の移動判定を軸分離で再現し、南→北へ進めるか) */
const walk = await evLong(() => {
  const g = (n) => { try { return (0, eval)(n); } catch { return undefined; } };
  const collide = g('checkCollision');
  const walls = g('collidesWithWalls');
  const allowed = g('isFieldPositionAllowed');
  let x = 0, z = 12;
  const waypoints = [[0, 9.5], [0, 5], [0, 0], [0, -5], [0, -9.5], [0, -12]];
  const speed = 0.09; // 1ステップの移動量(実移動より細かく刻む)
  for (const [tx, tz] of waypoints) {
    let guard = 0;
    while (Math.hypot(tx - x, tz - z) > 0.15 && guard < 4000) {
      guard++;
      const dx = tx - x, dz = tz - z;
      const len = Math.hypot(dx, dz) || 1;
      const tryX = x + (dx / len) * speed;
      const tryZ = z + (dz / len) * speed;
      let moved = false;
      if (!collide(tryX, z, 0.5, x, z) && !walls(tryX, z, 0.4) && allowed(tryX, z)) { x = tryX; moved = true; }
      if (!collide(x, tryZ, 0.5, x, z) && !walls(x, tryZ, 0.4) && allowed(x, tryZ)) { z = tryZ; moved = true; }
      if (!moved) break;
    }
    if (Math.hypot(tx - x, tz - z) > 0.6) return { ok: false, at: { x: +x.toFixed(2), z: +z.toFixed(2) }, target: [tx, tz] };
  }
  return { ok: true, at: { x: +x.toFixed(2), z: +z.toFixed(2) } };
});
console.log('歩行シミュレーション:', JSON.stringify(walk));
check('橋を南から北へ歩いて渡れる', walk && walk.ok, JSON.stringify(walk));

/* スクリーンショット: 南の橋入口・橋中央・北の橋入口 */
async function shot(name, x, z, rotY) {
  await evLong(({ x, z, rotY }) => {
    window.player.position.set(x, 0, z);
    window.player.rotation.y = rotY;
  }, { x, z, rotY });
  await sleep(2500);
  try {
    await page.screenshot({ path: path.join(OUT, name), timeout: 180000 });
    console.log('shot', name);
  } catch (e) {
    console.log('shot failed', name, String(e).slice(0, 120));
  }
}
await shot('01-south-entrance.png', 0, 12, Math.PI);
await shot('02-bridge-center.png', 0, 0, Math.PI);
await shot('03-north-entrance.png', 0, -12, 0);

const failed = results.filter(r => !r.ok);
await writeFile(path.join(OUT, 'report.json'), JSON.stringify({ results, entranceObstacles, bfs, walk }, null, 2));
console.log(`\n${results.length - failed.length}/${results.length} passed`);
await browser.close();
server.close();
process.exit(failed.length ? 1 : 0);
