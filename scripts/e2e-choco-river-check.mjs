#!/usr/bin/env node
/* チョコの川の抜け道・逆流チェック (2026/12/07、2026/12/09 更新)
   不具合: 川沿いの壁際の細い帯を歩くと流れが効かず、川を避けて通れた。
   2026/12/09 変更: 川の中では上流成分を打ち消して逆らえなくし、流れは
   入口→ゴール向きで、下流端から入口へ戻るループがある場所にだけ置く。
   ステージ6(渓谷の一本道)は戻りループが無いため川を置かない。
   確認すること:
   - ステージ6: 川が置かれていないこと、橋を渡って東側へ行ける/戻れること
   - ステージ3: 川の両側の壁際の帯でも流れで運ばれる(抜け道封鎖)
   - ステージ3: ダッシュで上流へ進もうとしても上流へ進めない
   - 壁判定の格子探索で、歩けないセルへの漏れがない・橋とボスと宝箱へ届く */
import { mkdir, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'choco-river');
const PORT = 8987;
const server = spawn('python3', ['-c', `
import http.server, functools, sys
handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=sys.argv[1])
http.server.ThreadingHTTPServer(('127.0.0.1', ${PORT}), handler).serve_forever()
`, DIST], { stdio: 'ignore' });
const BASE = `http://127.0.0.1:${PORT}/`;
await new Promise((resolve, reject) => {
  const t0 = Date.now();
  const tick = () => {
    const req = http.get(BASE, (res) => { res.resume(); resolve(); });
    req.on('error', () => { if (Date.now() - t0 > 60000) reject(new Error('server timeout')); else setTimeout(tick, 300); });
  };
  tick();
});
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let chromium;
({ chromium } = await import('playwright-core'));
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`;
const browser = await chromium.launch({
  headless: true,
  timeout: 600000,
  executablePath: CHROME,
  args: [
    '--use-gl=swiftshader', '--enable-unsafe-swiftshader',
    '--disable-dev-shm-usage', '--no-sandbox', '--disable-extensions', '--mute-audio',
    '--js-flags=--max-old-space-size=768',
  ],
});
await mkdir(OUT, { recursive: true });
const page = await browser.newPage({ viewport: { width: 740, height: 360 } });
// 外部フォントの取得待ちで起動が詰まらないよう遮断し、画質設定を軽く先行投入する
// (e2e-gold-chest-overlap.mjs と同じ高負荷環境対策)
await page.route('https://fonts.googleapis.com/**', (r) => r.abort());
await page.route('https://fonts.gstatic.com/**', (r) => r.abort());
await page.addInitScript(() => {
  try {
    localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({
      renderScale: '0.5', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 15,
    }));
  } catch (e) { /* noop */ }
});
page.on('pageerror', e => console.log('[pageerror]', String(e).slice(0, 200)));
page.on('crash', () => console.log('[page crash]'));
page.on('console', m => { if (m.type() === 'error') console.log('[console]', m.text().slice(0, 160)); });
const ev = async (fn, arg) => {
  try {
    return await Promise.race([
      page.evaluate(fn, arg),
      sleep(120000).then(() => { throw new Error('evaluate timeout'); }),
    ]);
  } catch (e) { console.log('[ev]', String(e).slice(0, 120)); return undefined; }
};

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? '[PASS]' : '[FAIL]'} ${name}${detail ? ' ' + detail : ''}`);
}

/* 起動: タイトル→はじめから→見た目→島 (perf-field-stages.mjs と同じ) */
console.log('goto', BASE);
await page.goto(BASE + 'index.html', { waitUntil: 'domcontentloaded', timeout: 600000 });
console.log('goto done');
{
  const t0 = Date.now();
  let lastLog = 0;
  for (;;) {
    if (Date.now() - t0 > 2400000) throw new Error('タイトルが操作可能にならない');
    const s = await ev(() => {
      const btn = document.getElementById('btn-title-new');
      return { btn: !!btn, scripts: typeof showDialogue === 'function' };
    });
    if (s && s.btn && s.scripts) break;
    if (Date.now() - lastLog > 60000) { lastLog = Date.now(); console.log('タイトル待ち', JSON.stringify(s)); }
    await sleep(2000);
  }
}
await sleep(2000);
await ev(() => document.getElementById('btn-title-new')?.click());
for (let i = 0; i < 60; i++) {
  const shown = await ev(() => {
    const m = document.getElementById('appearance-modal');
    return !!m && (m.classList.contains('show') || m.style.display === 'flex' || m.style.display === 'block');
  });
  if (shown) break;
  await ev(() => {
    if (typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen) {
      const btns = Array.from(document.querySelectorAll('#confirm-dialog button, .confirm-dialog button'));
      const yes = btns.find(b => /はい|OK|はじめる|すすむ/.test(b.textContent || '')) || btns[0];
      if (yes) yes.click();
    }
  });
  await sleep(500);
}
await ev(() => document.getElementById('btn-appearance-start')?.click());
for (let i = 0; i < 90; i++) {
  const closed = await ev(() => typeof titleScreenOpen !== 'undefined' && !titleScreenOpen);
  if (closed) break;
  await sleep(500);
}
await sleep(1000);
{
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > 1200000) throw new Error('導入が終わらない');
    const s = await ev(() => ({
      cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
    }));
    if (!s) { await sleep(1000); continue; }
    if (s.dlg) { await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); await sleep(120); continue; }
    if (!s.cut && s.island && Date.now() - t0 > 5000) break;
    await sleep(400);
  }
}
await sleep(1500);
await ev(() => { if (typeof closeAllVisibleOverlays === 'function') closeAllVisibleOverlays(); });
await sleep(600);
console.log('boot ok');

async function enterStageFloor(floorFn) {
  // 新規開始フローはページを再読込するため、タイトルが残っているとフィールド更新が止まる
  await ev(() => { if (typeof startContinueGame === 'function') startContinueGame(); });
  for (let i = 0; i < 120; i++) {
    const closed = await ev(() => typeof titleScreenOpen === 'undefined' || titleScreenOpen === false).catch(() => false);
    if (closed) break;
    await sleep(500);
  }
  await ev((fn) => { window[fn](); }, floorFn);
  await ev(() => { if (typeof window.closeIslandOverlay === 'function') window.closeIslandOverlay(); });
  await sleep(3000);
  for (let i = 0; i < 40; i++) {
    const dlg = await ev(() => typeof dialogueOpen !== 'undefined' ? dialogueOpen : false);
    if (!dlg) break;
    await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
    await sleep(150);
  }
  await ev(() => { if (typeof closeAllVisibleOverlays === 'function') closeAllVisibleOverlays(); });
  await sleep(800);
  const diag = await ev(() => ({
    title: typeof titleScreenOpen !== 'undefined' ? titleScreenOpen : null,
    mode: typeof currentMapMode !== 'undefined' ? currentMapMode : null,
    dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : null,
    fieldMenu: typeof isFieldMenuOpen === 'function' ? isFieldMenuOpen() : null,
    islandDisplay: document.getElementById('island-overlay')?.style.display ?? null,
    battle: typeof battleState !== 'undefined' ? !!battleState : null,
    overlays: [...document.querySelectorAll('.modal-overlay, .modal, [id$="-modal"]')].filter(el => el.getClientRects().length > 0 && getComputedStyle(el).display !== 'none').map(el => el.id).slice(0, 8),
  })).catch(() => null);
  console.log(`enterStageFloor diag: ${JSON.stringify(diag)}`);
}

async function evRetry(fn, arg, tries = 8) {
  for (let i = 0; i < tries; i++) {
    const r = await ev(fn, arg);
    if (r !== undefined) return r;
    await sleep(2000);
  }
  return undefined;
}

async function getRiver() {
  return evRetry(() => {
    const dbg = window.getSurpriseElementsDebug();
    return dbg.chocoRivers[0] || null;
  });
}

async function driftTest(river, offset, label) {
  // offset: 川の中心から流れと直角方向のずれ(壁際の帯は±1.3前後)
  const start = await evRetry(({ river, offset }) => {
    const axisX = river.dirX !== 0;
    const x = axisX ? river.x : river.x + offset;
    const z = axisX ? river.z + offset : river.z;
    window.player.position.set(x, 0, z);
    return { x, z };
  }, { river, offset });
  // 低フレームレート環境では実時間待ちだと数フレームしか進まないため、更新を直接駆動して流され量を測る
  const end = await evRetry(() => {
    if (typeof updateSurpriseElements === 'function') {
      for (let i = 0; i < 40; i++) updateSurpriseElements(0.05);
    }
    return { x: window.player.position.x, z: window.player.position.z };
  });
  const moved = (end.x - start.x) * river.dirX + (end.z - start.z) * river.dirZ;
  check(label, moved > 2.5, `moved=${moved.toFixed(2)} start=(${start.x.toFixed(2)},${start.z.toFixed(2)}) end=(${end.x.toFixed(2)},${end.z.toFixed(2)})`);
  return end;
}

async function upstreamDashTest(river, label) {
  // 川の中心に立ち、ダッシュしながら上流方向へ進もうとする。
  // 上流成分が打ち消されるため、上流へは進めず下流へ運ばれるはず。
  const start = await evRetry(({ river }) => {
    window.player.position.set(river.x, 0, river.z);
    return { x: river.x, z: river.z };
  }, { river });
  const upstreamKeys = river.dirX === 1 ? ['a'] : river.dirX === -1 ? ['d'] : river.dirZ === 1 ? ['w'] : ['s'];
  await page.keyboard.down('Shift');
  for (const k of upstreamKeys) await page.keyboard.down(k);
  let end = await evRetry(() => ({ x: window.player.position.x, z: window.player.position.z }));
  for (let i = 0; i < 30; i++) {
    await sleep(500);
    end = await evRetry(() => ({ x: window.player.position.x, z: window.player.position.z }));
    const along = (end.x - start.x) * river.dirX + (end.z - start.z) * river.dirZ;
    if (along > 1.5) break;
  }
  for (const k of upstreamKeys) await page.keyboard.up(k);
  await page.keyboard.up('Shift');
  const along = (end.x - start.x) * river.dirX + (end.z - start.z) * river.dirZ;
  check(label, along >= -0.3, `along=${along.toFixed(2)} start=(${start.x.toFixed(2)},${start.z.toFixed(2)}) end=(${end.x.toFixed(2)},${end.z.toFixed(2)})`);
}

async function floodFill() {
  return evRetry(() => {
    const g = (n) => { try { return (0, eval)(n); } catch { return undefined; } };
    const grid = g('currentMazeGrid');
    const cols = window.MAZE_COLS, rows = window.MAZE_ROWS, cell = window.CELL;
    const cx = (c) => (0, eval)('cellToWorldX')(c);
    const cz = (r) => (0, eval)('cellToWorldZ')(r);
    const collides = (0, eval)('collidesWithWalls');
    const intended = new Set();
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const w = grid[r][c].walls;
      if (!(w.N && w.S && w.E && w.W)) intended.add(r + ',' + c);
    }
    const step = 0.25;
    const minX = cx(0) - cell / 2 - cell, maxX = cx(cols - 1) + cell / 2 + cell;
    const minZ = cz(0) - cell / 2 - cell, maxZ = cz(rows - 1) + cell / 2 + cell;
    const nx = Math.round((maxX - minX) / step) + 1;
    const nz = Math.round((maxZ - minZ) / step) + 1;
    const seen = new Uint8Array(nx * nz);
    const idx = (ix, iz) => iz * nx + ix;
    const passable = (ix, iz) => !collides(minX + ix * step, minZ + iz * step, 0.4);
    // スタート(0,0)は釣り門、(0,2)は潮の小部屋の扉で囲まれる(どちらも開く仕掛け)。
    // 開いた状態として門の両側と小部屋の中を種にする
    const seeds = [[cx(0), cz(0)], [cx(0), cz(1)], [cx(1), cz(0)], [cx(2) - 1, cz(0)]];
    const reachedCells = new Set();
    const outsidePoints = [];
    // 動くチョコ壁は位相で通路を開閉するため、更新を駆動しながら複数位相で探索し到達セルを合算する
    for (let phase = 0; phase < 40; phase++) {
      if (phase > 0 && typeof updateSurpriseElements === 'function') {
        for (let i = 0; i < 50; i++) updateSurpriseElements(0.05);
      }
      seen.fill(0);
      const queue = [];
      for (const [px, pz] of seeds) {
        const ix = Math.round((px - minX) / step), iz = Math.round((pz - minZ) / step);
        if (!seen[idx(ix, iz)]) { seen[idx(ix, iz)] = 1; queue.push([ix, iz]); }
      }
      while (queue.length) {
        const [ix, iz] = queue.pop();
        const x = minX + ix * step, z = minZ + iz * step;
        const c = Math.floor((x - (cx(0) - cell / 2)) / cell), r = Math.floor((z - (cz(0) - cell / 2)) / cell);
        if (r >= 0 && r < rows && c >= 0 && c < cols) reachedCells.add(r + ',' + c);
        else if (outsidePoints.length < 60) outsidePoints.push({ x: +x.toFixed(2), z: +z.toFixed(2) });
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const jx = ix + dx, jz = iz + dz;
          if (jx < 0 || jz < 0 || jx >= nx || jz >= nz) continue;
          if (seen[idx(jx, jz)]) continue;
          if (!passable(jx, jz)) continue;
          seen[idx(jx, jz)] = 1;
          queue.push([jx, jz]);
        }
      }
    }
    // (0,2)は潮の小部屋(仕掛けで入る部屋)なので漏れから除く
    const leakedCells = [...reachedCells].filter(k => !intended.has(k) && k !== '0,2');
    const chestCells = (g('chests') || []).map(ch => {
      const p = ch.mesh.position;
      const c = Math.floor((p.x - (cx(0) - cell / 2)) / cell), r = Math.floor((p.z - (cz(0) - cell / 2)) / cell);
      return r + ',' + c;
    });
    return {
      intendedCount: intended.size, reachedCount: reachedCells.size,
      leakedCells, outsidePoints,
      bridges: ['2,6', '4,6', '6,6'].map(k => ({ cell: k, reached: reachedCells.has(k) })),
      eastSide: ['2,7', '6,14', '0,1', '6,3'].map(k => ({ cell: k, reached: reachedCells.has(k) })),
      chestCells, chestsReached: chestCells.filter(k => reachedCells.has(k)).length,
    };
  });
}

/* ---- ステージ6・1階(Phase 3 で戻りループができ、行2に川が置かれる) ---- */
await enterStageFloor('setupStage6Floor1');
const river1 = await getRiver();
check('ステージ6・1階: 行2に東向きのチョコの川がある(ベルトも東向きで逆流しない)',
  !!river1 && river1.dirX === 1 && river1.dirZ === 0, JSON.stringify(river1));
if (river1) {
  await driftTest(river1, -1.3, 'ステージ6・1階: 川の北側の壁際の帯でも流される');
  await driftTest(river1, 1.3, 'ステージ6・1階: 川の南側の壁際の帯でも流される');
  await driftTest(river1, 0, 'ステージ6・1階: 川の中央でも流される');
}

/* 正規ルート: 川の西側から歩いて橋を渡る(キーボード。東へはS+D) */
{
  const start = await evRetry(() => {
    const cx = (0, eval)('cellToWorldX'), cz = (0, eval)('cellToWorldZ');
    const x = cx(5), z = cz(2);
    window.player.position.set(x, 0, z);
    return { x, z };
  });
  const bridgeX = await evRetry(() => (0, eval)('cellToWorldX')(6));
  // 低フレームレート環境では実時間待ちだと数歩しか進まないため、渡り切るまで位置を見ながら押し続ける
  await page.keyboard.down('s');
  await page.keyboard.down('d');
  let end = await evRetry(() => ({ x: window.player.position.x, z: window.player.position.z }));
  for (let i = 0; i < 90 && end.x <= bridgeX; i++) {
    await sleep(2000);
    end = await evRetry(() => ({ x: window.player.position.x, z: window.player.position.z }));
  }
  await page.keyboard.up('d');
  await page.keyboard.up('s');
  check('1階: 川の西側から歩いて橋(列6)を渡れる', end.x > bridgeX, `start.x=${start.x.toFixed(2)} end=(${end.x.toFixed(2)},${end.z.toFixed(2)}) bridgeX=${bridgeX}`);
  await page.screenshot({ path: path.join(OUT, 'f1-after-crossing.png') });
  // 戻る: 西へはW+A
  await page.keyboard.down('w');
  await page.keyboard.down('a');
  let back = await evRetry(() => ({ x: window.player.position.x, z: window.player.position.z }));
  for (let i = 0; i < 90 && back.x >= bridgeX; i++) {
    await sleep(2000);
    back = await evRetry(() => ({ x: window.player.position.x, z: window.player.position.z }));
  }
  await page.keyboard.up('a');
  await page.keyboard.up('w');
  check('1階: 橋を渡った先から西側へ戻れる', back.x < bridgeX, `back=(${back.x.toFixed(2)},${back.z.toFixed(2)})`);
}

/* PC横画面でも川の見え方を撮る */
await page.setViewportSize({ width: 1280, height: 720 });
await ev(() => { const cx = (0, eval)('cellToWorldX'), cz = (0, eval)('cellToWorldZ'); window.player.position.set(cx(6), 0, cz(2)); });
await sleep(2500);
await page.screenshot({ path: path.join(OUT, 'f1-river-pc.png') });
await page.setViewportSize({ width: 740, height: 360 });

const ff1 = await floodFill();
check('1階: 歩けないセルへの漏れがない', ff1.leakedCells.length === 0, JSON.stringify(ff1.leakedCells));
check('1階: 橋3か所に届く', ff1.bridges.every(b => b.reached), JSON.stringify(ff1.bridges));
check('1階: 川の東側とボスセルに届く', ff1.eastSide.every(b => b.reached), JSON.stringify(ff1.eastSide));
check('1階: 宝箱のセルに届く', ff1.chestsReached === ff1.chestCells.length, `${ff1.chestsReached}/${ff1.chestCells.length} ${JSON.stringify(ff1.chestCells)}`);
console.log('F1 outside points (hidden room area expected):', JSON.stringify(ff1.outsidePoints.slice(0, 8)));

/* ---- ステージ6・2階 ---- */
await enterStageFloor('setupStage6Floor2');
const river2 = await getRiver();
check('ステージ6・2階: 回転寿司の輪に川を重ねない(ベルト反転で逆流するため)',
  river2 === null || !(river2.cells || []).some(cell => cell.r >= 3 && cell.r <= 7 && cell.c >= 3 && cell.c <= 7 && (cell.r === 3 || cell.r === 7 || cell.c === 3 || cell.c === 7)),
  JSON.stringify(river2));
if (river2) {
  await driftTest(river2, -1.3, 'ステージ6・2階: 川の北側の壁際の帯でも流される');
  await page.screenshot({ path: path.join(OUT, 'f2-river-north-strip.png') });
  await driftTest(river2, 1.3, 'ステージ6・2階: 川の南側の壁際の帯でも流される');
}

const ff2 = await floodFill();
check('2階: 歩けないセルへの漏れがない', ff2.leakedCells.length === 0, JSON.stringify(ff2.leakedCells));
check('2階: 橋3か所に届く', ff2.bridges.every(b => b.reached), JSON.stringify(ff2.bridges));
check('2階: 川の東側とボスセルに届く', ff2.eastSide.every(b => b.reached), JSON.stringify(ff2.eastSide));
check('2階: 宝箱のセルに届く', ff2.chestsReached === ff2.chestCells.length, `${ff2.chestsReached}/${ff2.chestCells.length} ${JSON.stringify(ff2.chestCells)}`);

/* ---- ステージ3・1階(川があるフロアで壁際と逆流を確認) ---- */
await enterStageFloor('setupStage3Floor1');
const river3 = await getRiver();
check('ステージ3・1階: チョコの川がある', !!river3, JSON.stringify(river3));
if (river3) {
  await driftTest(river3, -1.3, 'ステージ3: 川の片側の壁際の帯でも流される');
  await page.screenshot({ path: path.join(OUT, 's3-river-strip.png') });
  await driftTest(river3, 1.3, 'ステージ3: 川の反対側の壁際の帯でも流される');
  await driftTest(river3, 0, 'ステージ3: 川の中央でも流される');
  await upstreamDashTest(river3, 'ステージ3: ダッシュでも上流へ進めない');
}

await writeFile(path.join(OUT, 'report.json'), JSON.stringify({ results, ff1, ff2, river1, river2, river3 }, null, 2));
const failed = results.filter(r => !r.ok);
console.log(`\n合計 ${results.length}件中 失敗 ${failed.length}件`);
await browser.close();
server.kill();
process.exit(failed.length ? 1 : 0);
