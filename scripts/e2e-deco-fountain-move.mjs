#!/usr/bin/env node
/* =========================================================
   島をデコる: 噴水など可動装飾の「移動確定」の確認
   (2026/12/07 追加。実機報告「置ける表示なのに置けない」の再現と回帰確認)

   PCマウスで「置ける場所を指す → 確定ボタンへマウスを運ぶ → 押す」
   の実操作を再現し、噴水・木・街灯・ベンチ・外周の岩が
   実際に動くことを確認する。スマホ横持ち(タップ)でも噴水を確認する。
   使い方:
     npm run build
     node scripts/e2e-deco-fountain-move.mjs
   出力: e2e-report/deco-fountain-move/
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'deco-fountain-move');

let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch { console.error('playwright-core が見つかりません。'); process.exit(2); }
if (!existsSync(path.join(DIST, 'index.html'))) { console.error('dist/ がありません。先に npm run build を実行してください。'); process.exit(2); }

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
const results = [];
function record(id, ok, detail) {
  results.push({ id, ok: !!ok, detail: String(detail) });
  console.log(`${ok ? '  [OK]  ' : '  [NG]  '} ${id}: ${detail}`);
}

const fullChrome = `${process.env.HOME}/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`;
const browser = await chromium.launch({
  headless: !process.env.E2E_HEADED,
  executablePath: process.env.E2E_CHROMIUM_PATH || (existsSync(fullChrome) ? fullChrome : undefined),
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'],
});
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });

async function makePage(viewport) {
  const mobile = viewport.width < 1000;
  const context = await browser.newContext({ viewport, deviceScaleFactor: mobile ? 1 : 0.5, isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block' });
  const page = await context.newPage();
  page.on('pageerror', e => console.log('  [pageerror]', String(e).slice(0, 220)));
  return { context, page };
}

async function waitIslandControllable(page, timeoutMs = 900000) {
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > timeoutMs) throw new Error('島で動けるようにならない');
    const s = await page.evaluate(() => ({
      cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
      overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
    }));
    if (s.dlg) {
      await page.evaluate(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
      await sleep(120);
      continue;
    }
    if (!s.cut && s.island && s.overlay) break;
    await sleep(400);
  }
  await sleep(900);
}

async function closeLoginBonusIfOpen(page) {
  for (let i = 0; i < 12; i++) {
    const target = await page.evaluate(() => {
      const visible = (id) => {
        const m = document.getElementById(id);
        return !!m && (m.classList.contains('show') || getComputedStyle(m).display !== 'none');
      };
      if (visible('login-bonus-modal')) return 'btn-login-bonus-close';
      if (visible('daily-notice-modal')) return 'btn-daily-notice-ok';
      return null;
    }).catch(() => null);
    if (!target) break;
    await page.evaluate((id) => document.getElementById(id)?.click(), target);
    await sleep(600);
  }
}

async function bootSeededIsland(page) {
  console.log('  [boot] goto title');
  await page.goto(BASE + 'index.html', { waitUntil: 'domcontentloaded', timeout: 180000 });
  // 起動画面が消えてメニューが押せるようになるまで待つ(低速環境向けに evaluate で輪询)
  for (let i = 0; i < 900; i++) {
    const st = await page.evaluate(() => {
      const el = (id) => document.getElementById(id);
      const shown = (id) => { const e = el(id); return !!e && getComputedStyle(e).display !== 'none' && e.getClientRects().length > 0; };
      const boot = el('boot-loading-screen');
      const bootGone = !boot || getComputedStyle(boot).display === 'none' || boot.classList.contains('done') || Number(getComputedStyle(boot).opacity) === 0;
      return { bootGone, menu: shown('btn-title-new'), tapStart: shown('title-tap-start') };
    }).catch(() => ({ bootGone: false, menu: false, tapStart: false }));
    if (st.bootGone && st.menu) break;
    if (st.bootGone && st.tapStart) await page.evaluate(() => document.getElementById('title-tap-start')?.click()).catch(() => {});
    await sleep(1000);
  }
  await page.evaluate(() => document.getElementById('btn-title-new').click());
  // 見た目選択の開始ボタンが押せるようになるまで待つ(低速環境向けに長めに輪询)
  for (let i = 0; i < 2400; i++) {
    const st = await page.evaluate(() => {
      const start = document.getElementById('btn-appearance-start');
      const rect = start?.getBoundingClientRect();
      return {
        confirm: window.confirmDialogOpen === true,
        startReady: !!start && !!rect && rect.width > 0 && rect.height > 0 && getComputedStyle(start).display !== 'none',
      };
    }).catch(() => ({ confirm: false, startReady: false }));
    if (st.startReady) break;
    if (st.confirm) await page.evaluate(() => document.getElementById('btn-generic-confirm-yes')?.click()).catch(() => {});
    await sleep(500);
  }
  await page.evaluate(() => document.getElementById('btn-appearance-start').click());
  await waitIslandControllable(page);
  await page.evaluate(() => {
    openedChestIds.add('stage-cleared:1');
    if (typeof STAGES !== 'undefined') STAGES.forEach(s => { if (s.no === 2) s.unlocked = true; });
    storyFlags.seenTakeoIslandTutorial = true;
    storyFlags.metTakeo = true;
    storyFlags.drawnFirstAlly = true;
    storyFlags.seenDecorationRefreshGuide = true;
    if (typeof refreshIslandBoundary === 'function') refreshIslandBoundary();
    saveGame(false);
  });
  await sleep(700);
  await closeLoginBonusIfOpen(page);
  console.log('  [boot] seeded island ready');
}

async function project(page, x, z) {
  return page.evaluate(({ x, z }) => {
    const canvas = document.getElementById('island-canvas');
    const rect = canvas.getBoundingClientRect();
    const v = new THREE.Vector3(x, 0, z).project(islandCamera);
    return { x: rect.left + (v.x + 1) / 2 * rect.width, y: rect.top + (1 - v.y) / 2 * rect.height };
  }, { x, z });
}

async function placementState(page) {
  return page.evaluate(() => {
    const btn = document.getElementById('btn-decoration-rotate-confirm');
    const r = btn?.getBoundingClientRect();
    const targets = typeof window.getIslandMovableDecorationTargets === 'function'
      ? window.getIslandMovableDecorationTargets() : [];
    return {
      mode: typeof decorationModeActive !== 'undefined' ? decorationModeActive : null,
      placementActive: typeof decorationPlacementActive !== 'undefined' ? decorationPlacementActive : null,
      placementValid: typeof decorationPlacementValid !== 'undefined' ? decorationPlacementValid : null,
      placementPoint: typeof decorationPlacementPoint !== 'undefined' ? { ...decorationPlacementPoint } : null,
      placementReason: typeof decorationPlacementReason !== 'undefined' ? decorationPlacementReason : null,
      selectedMovableId: typeof decorationSelectedMovableId !== 'undefined' ? decorationSelectedMovableId : null,
      confirmDisabled: btn ? !!btn.disabled : null,
      confirmRect: r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null,
      targets: targets.map(t => ({ id: t.id, x: t.x, z: t.z })),
    };
  });
}

async function enterDeco(page) {
  await closeLoginBonusIfOpen(page);
  await page.evaluate(() => {
    const panel = document.getElementById('island-menu-dropdown-panel');
    const toggle = document.getElementById('btn-island-menu-toggle');
    if (panel && !panel.classList.contains('open') && toggle) toggle.click();
  });
  await sleep(500);
  await page.evaluate(() => document.getElementById('btn-decoration-mode')?.click());
  await sleep(3500);
  // ガイドが出ていたら閉じる
  await page.evaluate(() => {
    const g = document.getElementById('decoration-guide');
    if (g && getComputedStyle(g).display !== 'none') document.getElementById('btn-decoration-guide-ok')?.click();
  });
  await sleep(600);
}

async function shot(page, name) {
  await page.evaluate(() => Promise.race([
    new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))),
    new Promise(r => setTimeout(r, 15000)),
  ])).catch(() => {});
  await sleep(600);
  try { await page.screenshot({ path: path.join(OUT, name + '.png'), timeout: 180000 }); }
  catch { await sleep(3000); await page.screenshot({ path: path.join(OUT, name + '.png'), timeout: 180000 }); }
  console.log(`  [shot] ${name}.png`);
}

// 対象を選択して移動モードに入る
async function startMove(page, targetId) {
  const st = await placementState(page);
  const target = st.targets.find(t => t.id === targetId);
  if (!target) throw new Error(`target ${targetId} not found`);
  const p = await project(page, target.x, target.z);
  await page.mouse.click(p.x, p.y);
  await sleep(700);
  const sel = await placementState(page);
  if (sel.selectedMovableId !== targetId) {
    // 直接選択関数で補う(画面位置の都合で掴めない場合)
    await page.evaluate((id) => { if (typeof setDecorationMovableSelection === 'function') setDecorationMovableSelection(id); }, targetId);
    await sleep(400);
  }
  await page.evaluate(() => document.getElementById('btn-decoration-editor-move')?.click());
  await sleep(900);
  return target;
}

// マウスを段階的に運ぶ(実操作の再現)
async function moveMouseInSteps(page, from, to, steps = 24) {
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(from.x + (to.x - from.x) * i / steps, from.y + (to.y - from.y) * i / steps);
    await sleep(30);
  }
  await sleep(400);
}

async function pcScenario() {
  const { context, page } = await makePage({ width: 1280, height: 720 });
  await bootSeededIsland(page);
  await enterDeco(page);

  // ---- 噴水: 置ける場所を指してから確定ボタンへ運んで押す ----
  const fountainBefore = await startMove(page, 'fountain');
  let st = await placementState(page);
  record('pc-fountain-move-start', st.placementActive === true, `placementActive=${st.placementActive} point=${JSON.stringify(st.placementPoint)}`);

  // 置ける場所(噴水の左どなり)をクリックで指定
  const dest = { x: fountainBefore.x - 3.2, z: fountainBefore.z + 0.4 };
  const destScreen = await project(page, dest.x, dest.z);
  await page.mouse.click(destScreen.x, destScreen.y);
  await sleep(600);
  st = await placementState(page);
  record('pc-fountain-point-valid', st.placementValid === true && Math.hypot(st.placementPoint.x - dest.x, st.placementPoint.z - dest.z) < 0.6,
    `valid=${st.placementValid} point=${JSON.stringify(st.placementPoint)} reason=${st.placementReason}`);
  await shot(page, 'pc-01-fountain-valid');

  // 確定ボタンへマウスを運ぶ(ここでプレビューがずれないかを見る)
  const btnCenter = { x: st.confirmRect.x + st.confirmRect.w / 2, y: st.confirmRect.y + st.confirmRect.h / 2 };
  await moveMouseInSteps(page, destScreen, btnCenter);
  st = await placementState(page);
  record('pc-fountain-point-kept-to-button', st.placementValid === true && Math.hypot(st.placementPoint.x - dest.x, st.placementPoint.z - dest.z) < 0.6,
    `valid=${st.placementValid} point=${JSON.stringify(st.placementPoint)} reason=${st.placementReason} disabled=${st.confirmDisabled}`);
  await shot(page, 'pc-02-fountain-at-button');

  await page.mouse.click(btnCenter.x, btnCenter.y);
  await sleep(900);
  st = await placementState(page);
  const fountainAfter = st.targets.find(t => t.id === 'fountain');
  record('pc-fountain-moved', st.placementActive === false && Math.hypot(fountainAfter.x - dest.x, fountainAfter.z - dest.z) < 0.6,
    `placementActive=${st.placementActive} fountain=(${fountainAfter.x.toFixed(2)},${fountainAfter.z.toFixed(2)}) dest=(${dest.x},${dest.z})`);
  await shot(page, 'pc-03-fountain-moved');

  // ---- 他の可動装飾でも同じ経路で確定できるか ----
  for (const id of ['tree-0', 'lamp-0', 'bench-0', 'boundary-rock-0']) {
    const before = await startMove(page, id);
    // 置ける場所を探す: 現在位置から少しずらした候補を順に試す
    let placed = false;
    let lastState = null;
    for (const d of [{ x: 1.8, z: 0.6 }, { x: -1.8, z: 0.6 }, { x: 0.6, z: -1.8 }, { x: -0.6, z: 1.8 }, { x: 2.6, z: -1.2 }]) {
      const cand = { x: before.x + d.x, z: before.z + d.z };
      const cs = await project(page, cand.x, cand.z);
      await page.mouse.click(cs.x, cs.y);
      await sleep(450);
      lastState = await placementState(page);
      if (lastState.placementValid) {
        const bc = { x: lastState.confirmRect.x + lastState.confirmRect.w / 2, y: lastState.confirmRect.y + lastState.confirmRect.h / 2 };
        await moveMouseInSteps(page, cs, bc);
        await page.mouse.click(bc.x, bc.y);
        await sleep(800);
        const after = await placementState(page);
        const t = after.targets.find(tt => tt.id === id);
        placed = after.placementActive === false && Math.hypot(t.x - before.x, t.z - before.z) > 0.5;
        lastState = after;
        break;
      }
    }
    record(`pc-${id}-moved`, placed, `placementActive=${lastState?.placementActive} valid=${lastState?.placementValid} reason=${lastState?.placementReason}`);
    if (!placed) {
      await page.evaluate(() => document.getElementById('btn-decoration-rotate-cancel')?.click());
      await sleep(500);
    }
  }

  await shot(page, 'pc-04-others-done');
  await context.close();
}

async function phoneScenario() {
  const { context, page } = await makePage({ width: 844, height: 390 });
  await bootSeededIsland(page);
  await enterDeco(page);
  const before = await startMove(page, 'fountain');
  const dest = { x: before.x + 3.0, z: before.z + 0.5 };
  const ds = await project(page, dest.x, dest.z);
  await page.touchscreen.tap(ds.x, ds.y);
  await sleep(700);
  let st = await placementState(page);
  record('phone-fountain-point-valid', st.placementValid === true, `valid=${st.placementValid} point=${JSON.stringify(st.placementPoint)} reason=${st.placementReason}`);
  await shot(page, 'phone-01-fountain-valid');
  const bc = { x: st.confirmRect.x + st.confirmRect.w / 2, y: st.confirmRect.y + st.confirmRect.h / 2 };
  await page.touchscreen.tap(bc.x, bc.y);
  await sleep(900);
  st = await placementState(page);
  const after = st.targets.find(t => t.id === 'fountain');
  record('phone-fountain-moved', st.placementActive === false && Math.hypot(after.x - dest.x, after.z - dest.z) < 0.8,
    `placementActive=${st.placementActive} fountain=(${after.x.toFixed(2)},${after.z.toFixed(2)}) dest=(${dest.x},${dest.z})`);
  await shot(page, 'phone-02-fountain-moved');
  await context.close();
}

const ONLY = process.env.DECO_E2E_ONLY || '';
try {
  if (ONLY !== 'phone') await pcScenario();
  if (ONLY !== 'pc') await phoneScenario();
} catch (e) {
  record('scenario-error', false, String(e).slice(0, 400));
}

await writeFile(path.join(OUT, 'report.json'), JSON.stringify(results, null, 2));
const failed = results.filter(r => !r.ok);
console.log(`\n結果: ${results.length - failed.length}/${results.length} OK`);
await browser.close();
server.close();
process.exit(failed.length ? 1 : 0);
