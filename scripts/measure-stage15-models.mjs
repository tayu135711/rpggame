// ステージ15の敵モデル (するめん・干し柿ゴーレム) の重さ計測 (2026/12/07)
// メッシュ数・三角形数・ジオメトリ数・マテリアル数を数え、見た目確認用のスクリーンショットも撮る。
// 使い方: npm run build のあと node scripts/measure-stage15-models.mjs [outSuffix]
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const suffix = process.argv[2] || 'run';
const OUT = path.join(root, 'e2e-report', 'stage15-models');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8973;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`;
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/`;
let browser = null;
try {
  for (;;) {
    const ok = await new Promise((resolve) => { const req = http.get(BASE, (res) => { res.resume(); resolve(res.statusCode === 200); }); req.on('error', () => resolve(false)); req.setTimeout(3000, () => { req.destroy(); resolve(false); }); });
    if (ok) break; await sleep(500);
  }
  browser = await chromium.launch({ executablePath: CHROME, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 960, height: 600 } });
  const page = await ctx.newPage();
  await page.route('**/*.mp3', (route) => route.abort());
  await page.route('**/*.{png,jpg,jpeg,webp}', (route) => route.abort());
  page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 200)));
  const evT = (fn, arg, ms = 40000) => Promise.race([
    page.evaluate(fn, arg).catch(() => null),
    sleep(ms).then(() => null),
  ]);
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 });
  // タイトル → 新規開始 → 島まで進める (後読みスクリプト完了の関所を通るため)
  {
    const t0 = Date.now();
    for (;;) {
      if (Date.now() - t0 > 900000) throw new Error('島に到達できない');
      const st = await evT(() => ({
        confirm: window.confirmDialogOpen === true,
        appearance: document.getElementById('appearance-modal')?.classList.contains('show'),
        notice: document.getElementById('daily-notice-modal')?.classList.contains('show'),
        titleBtn: !!document.getElementById('btn-title-new'),
        tapVisible: (() => { const tap = document.getElementById('title-tap-start'); return !!tap && tap.getClientRects().length > 0 && getComputedStyle(tap).display !== 'none'; })(),
        menuOpen: document.getElementById('title-screen')?.classList.contains('title-menu-open') || document.querySelector('.title-menu-open') !== null,
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
        overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
        titleClosed: typeof titleScreenOpen === 'undefined' || titleScreenOpen === false,
        loaded: (typeof window.isGameFullyLoaded === 'function') ? window.isGameFullyLoaded() : null,
        builders: typeof window.buildSurumen === 'function',
      }));
      if (st && st.builders && st.island && st.overlay && st.titleClosed && !st.dlg) break;
      if (st) {
        if (st.confirm) await evT(() => document.getElementById('btn-generic-confirm-yes')?.click());
        else if (st.notice) await evT(() => document.getElementById('btn-daily-notice-ok')?.click());
        else if (st.appearance) await evT(() => document.getElementById('btn-appearance-start')?.click());
        else if (st.dlg) {
          const picked = await evT(() => { const b = document.querySelector('.quiz-option-btn'); if (b) { b.click(); return true; } return false; });
          if (!picked) await evT(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
        }
        else if (st.tapVisible && !st.menuOpen) await evT(() => document.getElementById('title-tap-start')?.click());
        else if (st.titleBtn) await evT(() => document.getElementById('btn-title-new')?.click());
      }
      await sleep(1200);
    }
  }
  const measure = await page.evaluate(() => {
    const countModel = (g) => {
      let meshes = 0, tris = 0, casters = 0;
      const geos = new Set(), mats = new Set();
      g.traverse((o) => {
        if (!o.isMesh) return;
        meshes++;
        if (o.castShadow) casters++;
        geos.add(o.geometry.uuid);
        (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => mats.add(m.uuid));
        const geo = o.geometry;
        tris += geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3;
      });
      return { meshes, tris: Math.round(tris), casters, geometries: geos.size, materials: mats.size };
    };
    return {
      surumen: countModel(window.buildSurumen()),
      surumenAlly: countModel(window.buildSurumen({ ally: true })),
      golem: countModel(window.buildDriedPersimmonGolem()),
      golemAlly: countModel(window.buildDriedPersimmonGolem({ ally: true })),
      // 参考: 他ステージの雑魚1体 (チョコドロップ) とボス級 (カニロード)
      chocodrop: countModel(window.buildChocoGhost()),
      crabLord: countModel(window.buildCrabLord()),
    };
  });
  console.log(JSON.stringify(measure, null, 1));
  fs.writeFileSync(path.join(OUT, `measure-${suffix}.json`), JSON.stringify(measure, null, 1));
  // 見た目確認: 独自シーンで2体を並べて撮影
  await page.evaluate(() => {
    const T = window.THREE;
    const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(960, 600);
    renderer.shadowMap.enabled = true;
    document.body.replaceChildren(renderer.domElement);
    const scene = new T.Scene();
    scene.background = new T.Color(0x87b5d9);
    const camera = new T.PerspectiveCamera(40, 960 / 600, 0.1, 100);
    camera.position.set(0, 1.6, 5.2);
    camera.lookAt(0, 0.7, 0);
    scene.add(new T.HemisphereLight(0xffffff, 0x445566, 0.9));
    const sun = new T.DirectionalLight(0xffffff, 1.1);
    sun.position.set(3, 6, 4); sun.castShadow = true;
    scene.add(sun);
    const ground = new T.Mesh(new T.PlaneGeometry(20, 20), new T.MeshStandardMaterial({ color: 0xd9c9a3 }));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
    scene.add(ground);
    const surumen = window.buildSurumen();
    surumen.position.set(-1.1, 0, 0);
    scene.add(surumen);
    const golem = window.buildDriedPersimmonGolem();
    golem.position.set(1.1, 0, 0);
    scene.add(golem);
    renderer.render(scene, camera);
    window.__stage15Shot = renderer.domElement.toDataURL('image/png');
  });
  const dataUrl = await page.evaluate(() => window.__stage15Shot);
  fs.writeFileSync(path.join(OUT, `models-${suffix}.png`), Buffer.from(dataUrl.split(',')[1], 'base64'));
  console.log('screenshot saved');
  await browser.close();
} finally { server.kill(); if (browser) await browser.close().catch(() => {}); }
