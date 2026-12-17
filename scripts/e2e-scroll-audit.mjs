#!/usr/bin/env node
/* =========================================================
   スクロールしないと全部見れない画面がないかの点検 (2026/12/17 追加)

   PC横画面(1280x720)とPixel 8a横持ち相当(740x360)で主要画面を開き、
   表示中のパネルにスクロールが必要な状態かどうかを計測する。
   使い方:
     npm run build
     node scripts/e2e-scroll-audit.mjs
   出力: e2e-report/scroll-audit/
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'scroll-audit');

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
  // 見た目選択画面自体も点検対象なので、開始前に計測する
  await auditScroll(page, page.__label || 'boot', '00-appearance');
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
    if (typeof refreshIslandBoundary === 'function') refreshIslandBoundary();
    saveGame(false);
  });
  await sleep(700);
  await closeLoginBonusIfOpen(page);
}

// 表示中のスクロール可能な要素を洗い出す
async function auditScroll(page, label, screen) {
  const items = await page.evaluate(() => {
    const out = [];
    const els = document.querySelectorAll('div, section, ul, ol');
    for (const el of els) {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (r.width < 40 || r.height < 40) continue;
      if (r.bottom < 0 || r.top > window.innerHeight) continue;
      const scrollableY = (cs.overflowY === 'auto' || cs.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 4;
      const scrollableX = (cs.overflowX === 'auto' || cs.overflowX === 'scroll') && el.scrollWidth > el.clientWidth + 4;
      if (scrollableY || scrollableX) {
        out.push({
          id: el.id || '',
          cls: String(el.className).slice(0, 60),
          scrollH: el.scrollHeight, clientH: el.clientHeight,
          scrollW: el.scrollWidth, clientW: el.clientWidth,
          text: (el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 60),
        });
      }
    }
    // 画面外にはみ出している表示要素
    const overflow = [];
    for (const el of document.querySelectorAll('button, .modal-box, [id$="-panel"], [id$="-box"]')) {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.bottom > window.innerHeight + 2 || r.top < -2 || r.right > window.innerWidth + 2 || r.left < -2) {
        overflow.push({ id: el.id || '', cls: String(el.className).slice(0, 40), top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), text: (el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 40) });
      }
    }
    return { scrollable: out, overflow, vw: window.innerWidth, vh: window.innerHeight };
  });
  console.log(`  [${label}] ${screen}: スクロール要素${items.scrollable.length}件 画面外${items.overflow.length}件 (${items.vw}x${items.vh})`);
  for (const it of items.scrollable) {
    console.log(`    scroll #${it.id} .${it.cls} h=${it.scrollH}/${it.clientH} w=${it.scrollW}/${it.clientW} "${it.text}"`);
  }
  for (const it of items.overflow) {
    console.log(`    overflow #${it.id} .${it.cls} top=${it.top} bottom=${it.bottom} left=${it.left} right=${it.right} "${it.text}"`);
  }
  await page.screenshot({ path: path.join(OUT, `${label}-${screen}.png`), timeout: 120000 }).catch(e => console.log('  [shot-fail]', String(e).split('\n')[0]));
  return items;
}

async function clickIfExists(page, id) {
  const ok = await page.evaluate((id) => {
    const el = document.getElementById(id);
    if (!el) return false;
    el.click();
    return true;
  }, id);
  await sleep(1500);
  return ok;
}

async function runViewport(label, viewport) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, isMobile: viewport.width < 1000, hasTouch: viewport.width < 1000, serviceWorkers: 'block' });
  const page = await context.newPage();
  page.__label = label;
  page.on('pageerror', e => console.log('  [pageerror]', String(e).slice(0, 200)));
  await bootSeededIsland(page);

  await auditScroll(page, label, '01-island');

  // メニューまわり
  if (await clickIfExists(page, 'btn-island-menu-toggle')) {
    await auditScroll(page, label, '02-menu');
  }

  // 島デコ
  if (await clickIfExists(page, 'btn-decoration-mode')) {
    await auditScroll(page, label, '03-deco');
    await clickIfExists(page, 'btn-decoration-editor-pick');
    await auditScroll(page, label, '04-deco-picker');
    await clickIfExists(page, 'btn-decoration-cancel');
    await clickIfExists(page, 'btn-decoration-editor-close');
  }

  // 設定
  if (await clickIfExists(page, 'btn-settings')) {
    await auditScroll(page, label, '05-settings');
    await page.keyboard.press('Escape');
    await sleep(800);
  }

  await context.close();
}

await runViewport('pc', { width: 1280, height: 720 });
await runViewport('pixel8a', { width: 740, height: 360 });

await browser.close();
server.close();
console.log(`スクリーンショット: ${OUT}`);
