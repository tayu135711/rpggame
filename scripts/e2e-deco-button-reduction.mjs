#!/usr/bin/env node
/* =========================================================
   島デコ画面のボタン削減の撮影確認 (2026/12/17 追加)

   常時見せるボタンが「家具をえらぶ」「しまう」「おわる」の3つで、
   「動かす」「まわす」「やめる」「元に戻す」は必要な場面だけ小さく出ることを
   PC横画面(1280x720)とPixel 8a横持ち相当(740x360)で撮影確認する。
   使い方:
     npm run build
     node scripts/e2e-deco-button-reduction.mjs
   出力: e2e-report/deco-button-reduction/
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'deco-button-reduction');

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
  await page.goto(BASE + 'index.html', { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForSelector('#btn-title-new', { state: 'visible', timeout: 600000 });
  await page.evaluate(() => document.getElementById('btn-title-new').click());
  for (let i = 0; i < 720; i++) {
    const st = await page.evaluate(() => {
      const start = document.getElementById('btn-appearance-start');
      const rect = start?.getBoundingClientRect();
      return {
        confirm: window.confirmDialogOpen === true,
        startReady: !!start && !!rect && rect.width > 0 && rect.height > 0 && getComputedStyle(start).display !== 'none',
      };
    });
    if (st.startReady) break;
    if (st.confirm) await page.evaluate(() => document.getElementById('btn-generic-confirm-yes')?.click());
    await sleep(500);
  }
  await page.waitForSelector('#btn-appearance-start', { state: 'attached', timeout: 180000 });
  await page.evaluate(() => document.getElementById('btn-appearance-start').click());
  await waitIslandControllable(page);
  await page.evaluate(() => {
    openedChestIds.add('stage-cleared:1');
    if (typeof STAGES !== 'undefined') STAGES.forEach(s => { if (s.no === 2) s.unlocked = true; });
    storyFlags.seenTakeoIslandTutorial = true;
    storyFlags.metTakeo = true;
    storyFlags.drawnFirstAlly = true;
    storyFlags.seenDecorationRefreshGuide = true;
    decorationInventory.bench = 2;
    decorationInventory.lantern = 1;
    decorationInventory.flowerbed = 1;
    freeDecorations.length = 0;
    freeDecorations.push({ id: 'free-900', itemKey: 'bench', x: -2.5, z: -3.5, rotation: 0.4 });
    if (typeof refreshIslandBoundary === 'function') refreshIslandBoundary();
    if (typeof rebuildIslandDecorationsFromState === 'function') rebuildIslandDecorationsFromState();
    saveGame(false);
  });
  await sleep(700);
  await closeLoginBonusIfOpen(page);
}

async function buttonState(page) {
  return page.evaluate(() => {
    const info = (id) => {
      const el = document.getElementById(id);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        visible: getComputedStyle(el).display !== 'none' && el.getClientRects().length > 0,
        disabled: !!el.disabled,
        text: el.textContent.trim(),
        w: Math.round(r.width), h: Math.round(r.height),
        x: Math.round(r.x), y: Math.round(r.y),
      };
    };
    const actions = document.querySelector('.decoration-editor-actions');
    return {
      pick: info('btn-decoration-editor-pick'),
      remove: info('btn-decoration-editor-remove'),
      close: info('btn-decoration-editor-close'),
      move: info('btn-decoration-editor-move'),
      rotate: info('btn-decoration-editor-rotate'),
      deselect: info('btn-decoration-editor-deselect'),
      undo: info('btn-decoration-editor-undo'),
      actionsScroll: actions ? { scrollWidth: actions.scrollWidth, clientWidth: actions.clientWidth } : null,
      toolbarText: document.getElementById('decoration-editor-toolbar')?.innerText?.replace(/\s+/g, ' ').trim() || '',
    };
  });
}

async function project(page, x, z) {
  return page.evaluate(({ x, z }) => {
    const canvas = document.getElementById('island-canvas');
    const rect = canvas.getBoundingClientRect();
    const v = new THREE.Vector3(x, 0, z).project(islandCamera);
    return {
      x: rect.left + (v.x + 1) / 2 * rect.width,
      y: rect.top + (1 - v.y) / 2 * rect.height,
    };
  }, { x, z });
}

async function runViewport(label, viewport) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, isMobile: viewport.width < 1000, hasTouch: viewport.width < 1000, serviceWorkers: 'block' });
  const page = await context.newPage();
  page.on('pageerror', e => console.log('  [pageerror]', String(e).slice(0, 220)));
  await bootSeededIsland(page);

  // 島デコモードを開く
  await page.evaluate(() => document.getElementById('btn-decoration-mode')?.click());
  await sleep(1500);
  await closeLoginBonusIfOpen(page);

  // 1. 通常時: 常時ボタン3つだけ
  let st = await buttonState(page);
  console.log(`  [${label}] 通常時:`, JSON.stringify(st));
  record(`${label} 通常時は常時ボタン3つが見える`,
    st.pick?.visible && st.remove?.visible && st.close?.visible,
    `pick=${st.pick?.visible} remove=${st.remove?.visible} close=${st.close?.visible}`);
  record(`${label} 通常時はしまうが無効`,
    st.remove?.disabled === true, `disabled=${st.remove?.disabled}`);
  record(`${label} 通常時は動かす・まわす・やめる・元に戻すが出ない`,
    !st.move?.visible && !st.rotate?.visible && !st.deselect?.visible && !st.undo?.visible,
    `move=${st.move?.visible} rotate=${st.rotate?.visible} deselect=${st.deselect?.visible} undo=${st.undo?.visible}`);
  record(`${label} ボタン行が横スクロールしない`,
    st.actionsScroll && st.actionsScroll.scrollWidth <= st.actionsScroll.clientWidth + 1,
    `scrollWidth=${st.actionsScroll?.scrollWidth} clientWidth=${st.actionsScroll?.clientWidth}`);
  await page.screenshot({ timeout: 120000, path: path.join(OUT, `${label}-01-normal.png`) });

  // 2. 家具選択時: 家具を配置してから、その場所をタップして選択
  await page.evaluate(() => document.getElementById('btn-decoration-editor-pick')?.click());
  await sleep(1500);
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('#decoration-picker-list button')].find(b => b.textContent.includes('ベンチ') && b.textContent.includes('のこり'));
    btn?.click();
  });
  await sleep(1500);
  const placeP = await project(page, 2.5, 2.5);
  await page.mouse.click(placeP.x, placeP.y);
  await sleep(1200);
  await page.evaluate(() => document.getElementById('btn-decoration-rotate-confirm')?.click());
  await sleep(1500);
  const placed = await page.evaluate(() => freeDecorations.find(r => r.id !== 'free-900') || null);
  console.log(`  [${label}] 配置した家具:`, JSON.stringify(placed));
  const p = await project(page, placed ? placed.x : 2.5, placed ? placed.z : 2.5);
  await page.mouse.click(p.x, p.y);
  await sleep(1200);
  st = await buttonState(page);
  console.log(`  [${label}] 家具選択時:`, JSON.stringify(st));
  record(`${label} 家具選択時はしまうが押せる`,
    st.remove?.visible && st.remove?.disabled === false, `disabled=${st.remove?.disabled}`);
  record(`${label} 家具選択時は動かす・まわす・やめるが小さく出る`,
    st.move?.visible && st.rotate?.visible && st.deselect?.visible &&
    st.move.h < st.pick.h && st.rotate.h < st.pick.h,
    `move h=${st.move?.h} rotate h=${st.rotate?.h} pick h=${st.pick?.h}`);
  await page.screenshot({ timeout: 120000, path: path.join(OUT, `${label}-02-selected.png`) });

  // 3. 回転が必要な場面: まわすを押して配置プレビュー
  await page.evaluate(() => document.getElementById('btn-decoration-editor-rotate')?.click());
  await sleep(1500);
  const placement = await page.evaluate(() => {
    const panel = document.getElementById('decoration-rotate-panel');
    return {
      visible: !!panel && getComputedStyle(panel).display !== 'none',
      text: panel?.innerText?.replace(/\s+/g, ' ').trim() || '',
    };
  });
  console.log(`  [${label}] 回転場面:`, JSON.stringify(placement));
  record(`${label} 回転場面で配置パネルが出る`, placement.visible, placement.text);
  await page.screenshot({ timeout: 120000, path: path.join(OUT, `${label}-03-rotate.png`) });

  // 回転を確定して元に戻す場面を作る
  await page.evaluate(() => document.getElementById('btn-decoration-rotate-confirm')?.click());
  await sleep(1500);
  st = await buttonState(page);
  console.log(`  [${label}] 元に戻す場面:`, JSON.stringify(st));
  record(`${label} 元に戻す場面で元に戻すが小さく出る`,
    st.undo?.visible && st.undo.h < st.pick.h,
    `undo visible=${st.undo?.visible} h=${st.undo?.h} pick h=${st.pick?.h} text=${st.undo?.text}`);
  await page.screenshot({ timeout: 120000, path: path.join(OUT, `${label}-04-undo.png`) });

  await context.close();
}

await runViewport('pc', { width: 1280, height: 720 });
await runViewport('pixel8a', { width: 740, height: 360 });

await browser.close();
server.close();
const failed = results.filter(r => !r.ok);
console.log(`\n結果: ${results.length - failed.length}/${results.length} 合格`);
console.log(`スクリーンショット: ${OUT}`);
process.exit(failed.length ? 1 : 0);
