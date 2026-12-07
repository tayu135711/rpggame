#!/usr/bin/env node
/* =========================================================
   ステージ5の敵刷新の確認 (2026/12/07 追加)

   実ブラウザ (playwright-core + swiftshader) でステージ5の1階・2階を
   実際に生成し、フィールドに配置された敵の種類を確認する。
   あわせて敵に接触して戦闘に入り、増援を含めた編成も確認する。
   使い方:
     npm run build
     node scripts/e2e-stage5-enemies.mjs
   出力: e2e-report/stage5-enemies/ に report.json とスクリーンショット。
   npm test には含めない (ブラウザが必要なため、他の e2e と同じ扱い)。
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'stage5-enemies');

let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch { console.error('playwright-core が見つかりません。'); process.exit(2); }
if (!existsSync(path.join(DIST, 'index.html'))) { console.error('dist/ がありません。先に npm run build を実行してください。'); process.exit(2); }

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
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
async function safeEval(page, fn, arg) {
  let lastErr;
  for (let i = 0; i < 6; i++) {
    try {
      return await Promise.race([
        page.evaluate(fn, arg),
        sleep(180000).then(() => { throw new Error('evaluate timeout'); }),
      ]);
    }
    catch (e) { lastErr = e; await sleep(900); }
  }
  throw lastErr;
}
const progress = (m) => console.log(`  [progress] ${m}`);
const results = [];
function record(id, ok, detail) {
  results.push({ id, ok, detail });
  console.log(`${ok ? '  [OK]  ' : '  [NG]  '} ${id}: ${detail}`);
}

const browser = await chromium.launch({
  headless: !process.env.E2E_HEADED,
  executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
  args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });

const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', e => console.log('  [pageerror]', String(e && e.message || e).slice(0, 200)));
await page.goto(BASE, { waitUntil: 'commit', timeout: 300000 });

// タイトルを進めて島に着くまで待つ(e2e-sea-enemies と同じ導線)
async function tapTitleToMenu() {
  const t0 = Date.now();
  for (;;) {
    const st = await safeEval(page, () => {
      const tap = document.getElementById('title-tap-start');
      const menuOpen = document.getElementById('title-screen')?.classList.contains('title-menu-open')
        || document.querySelector('.title-menu-open') !== null;
      return { tapVisible: !!tap && tap.getClientRects().length > 0 && getComputedStyle(tap).display !== 'none', menuOpen };
    }).catch(() => null);
    if (st && st.menuOpen) return;
    if (st && st.tapVisible) await safeEval(page, () => document.getElementById('title-tap-start').click()).catch(() => {});
    if (Date.now() - t0 > 180000) return;
    await sleep(800);
  }
}
async function waitIslandControllable(timeoutMs = 300000) {
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > timeoutMs) throw new Error('島で動けるようにならない');
    const s = await safeEval(page, () => ({
      cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
      overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
    }));
    if (s.dlg) {
      await safeEval(page, () => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
      await sleep(120);
      continue;
    }
    if (!s.cut && s.island && s.overlay) break;
    await sleep(400);
  }
  await sleep(800);
}
progress('goto done, tap title');
await tapTitleToMenu();
progress('menu open');
{
  const t0 = Date.now();
  for (;;) {
    const ok = await safeEval(page, () => { const b = document.getElementById('btn-title-new'); return !!b && b.getClientRects().length > 0 && getComputedStyle(b).display !== 'none'; }).catch(() => false);
    if (ok) break;
    if (Date.now() - t0 > 300000) throw new Error('タイトルの新規ボタンが出ない');
    await sleep(1000);
  }
}
await safeEval(page, () => document.getElementById('btn-title-new').click());
{
  const t0 = Date.now();
  let lastClick = Date.now();
  for (;;) {
    const st = await safeEval(page, () => ({
      confirm: window.confirmDialogOpen === true,
      appearance: document.getElementById('appearance-modal')?.classList.contains('show'),
    })).catch(() => null);
    if (st && st.appearance) break;
    if (st && st.confirm) await safeEval(page, () => document.getElementById('btn-generic-confirm-yes').click()).catch(() => {});
    else if (Date.now() - lastClick > 15000) {
      lastClick = Date.now();
      await safeEval(page, () => { const b = document.getElementById('btn-title-new'); if (b) b.click(); }).catch(() => {});
    }
    if (Date.now() - t0 > 400000) throw new Error('見た目モーダルが開かない');
    await sleep(1000);
  }
}
{
  const t0 = Date.now();
  for (;;) {
    const ok = await safeEval(page, () => !!document.getElementById('btn-appearance-start')).catch(() => false);
    if (ok) break;
    if (Date.now() - t0 > 180000) throw new Error('見た目の開始ボタンが無い');
    await sleep(1000);
  }
}
await safeEval(page, () => {
  const b = document.getElementById('btn-appearance-start');
  b.scrollIntoView({ block: 'center' });
  b.click();
});
progress('appearance done');
await waitIslandControllable();
progress('island controllable');
// タイトルプレビューでも islandPlayer は存在するため、タイトル画面が消えたことも確認する
{
  const t0 = Date.now();
  for (;;) {
    const st = await safeEval(page, () => {
      const t = document.getElementById('title-screen');
      return {
        titleDisplay: t ? t.style.display : 'no-el',
        bodyTitleActive: document.body.classList.contains('title-screen-active'),
        setupFn: typeof window.setupStage5Floor1,
        enemiesType: typeof enemies,
        fullyLoaded: typeof window.isGameFullyLoaded === 'function' ? window.isGameFullyLoaded() : 'n/a',
      };
    }).catch((e) => ({ err: String(e && e.message).slice(0, 80) }));
    progress(`title-check ${JSON.stringify(st)}`);
    const gone = st && !st.bodyTitleActive && st.setupFn === 'function' && st.enemiesType !== 'undefined';
    if (gone) break;
    if (Date.now() - t0 > 300000) throw new Error('タイトル画面が消えない');
    await sleep(800);
  }
}
record('boot', true, 'タイトルから島に到達');

// ステージ5の1階を生成してフィールド敵の種類を読む
async function readFieldEnemies(setupFn) {
  await safeEval(page, (fn) => { window[fn](); }, setupFn);
  const t0 = Date.now();
  for (;;) {
    const names = await safeEval(page, () => {
      const list = (typeof enemies !== 'undefined' && Array.isArray(enemies)) ? enemies : [];
      return list.filter(e => e && e.type).map(e => e.type.name);
    }).catch(() => []);
    if (names.length > 0) return names;
    if (Date.now() - t0 > 120000) return names;
    await sleep(1000);
  }
}

progress('setup floor1');
const f1 = await readFieldEnemies('setupStage5Floor1');
const f1Kinds = [...new Set(f1)];
record('floor1-kinds', f1Kinds.length >= 3, `1階の敵 ${f1.length}体 / ${f1Kinds.length}種: ${f1.join(', ')}`);
await page.screenshot({ path: path.join(OUT, 'floor1.png') });

// プレイヤーを少し歩かせて画面が動くことを確認する
await page.keyboard.down('w').catch(() => {});
await sleep(1200);
await page.keyboard.up('w').catch(() => {});
await page.screenshot({ path: path.join(OUT, 'floor1-walk.png') });

// 敵に接触して戦闘に入り、増援込みの編成を読む
const battleNames = await safeEval(page, async () => {
  const list = (typeof enemies !== 'undefined' && Array.isArray(enemies)) ? enemies : [];
  const target = list.find(e => e && e.type && e.mesh);
  if (!target) return null;
  const p = window.player;
  if (p && target.mesh) p.position.set(target.mesh.position.x, 0, target.mesh.position.z);
  return target.type.name;
});
await sleep(4000);
const battleInfo = await safeEval(page, () => ({
  inBattle: typeof battleState !== 'undefined' && !!battleState,
  names: (typeof battleState !== 'undefined' && battleState) ? battleState.enemies.map(e => e.type.name) : [],
}));
record('battle-group', battleInfo.inBattle && battleInfo.names.length >= 1,
  `接触した敵=${battleNames} 戦闘編成=${battleInfo.names.join(', ') || '(戦闘に入っていない)'}`);
await page.screenshot({ path: path.join(OUT, 'battle.png') });

// 戦闘から抜けて2階も確認する
await safeEval(page, () => { if (typeof window.endBattle === 'function') window.endBattle(); }).catch(() => {});
await sleep(1500);
progress('setup floor2');
const f2 = await readFieldEnemies('setupStage5Floor2');
const f2Kinds = [...new Set(f2)];
record('floor2-kinds', f2Kinds.length >= 3, `2階の敵 ${f2.length}体 / ${f2Kinds.length}種: ${f2.join(', ')}`);
await page.screenshot({ path: path.join(OUT, 'floor2.png') });

const allKinds = [...new Set([...f1Kinds, ...f2Kinds])];
record('all-kinds', allKinds.length >= 4, `1階+2階で ${allKinds.length}種: ${allKinds.join(', ')}`);
record('spirit-present', allKinds.includes('水しぶきの分身'), '目玉の水しぶきの分身が出現している');

const okCount = results.filter(r => r.ok).length;
await writeFile(path.join(OUT, 'report.json'), JSON.stringify({ results, f1, f2, battle: battleInfo }, null, 2));
console.log(`\n結果: ${okCount}/${results.length} OK`);
await browser.close();
server.close();
process.exit(results.every(r => r.ok) ? 0 : 1);
