#!/usr/bin/env node
/* マロンライダー第2形態(剥けた姿)モデルの見た目確認 (2026/12/10)
   character-check.html 上で通常形態と剥けた姿を並べて描画し撮影する。
   使い方: npm run build のあと node scripts/e2e-marron-peeled-model.mjs */
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'boss-phase2-marron');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8981;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/character-check.html`;

let browser = null;
try {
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
  browser = await chromium.launch({
    executablePath: CHROME,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
  });
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 700 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('[pageerror] ' + String(e).slice(0, 200)));
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForFunction(() => typeof window.buildChestnutRiderBossPeeled === 'function' && typeof THREE !== 'undefined', null, { timeout: 300000 });
  console.log('builders ready');
  const info = await page.evaluate(() => {
    const normal = window.buildChestnutRiderBoss();
    const peeled = window.buildChestnutRiderBossPeeled();
    const count = (m) => { let n = 0; m.traverse(() => { n++; }); return n; };
    const box = (m) => { const b = new THREE.Box3().setFromObject(m); const s = new THREE.Vector3(); b.getSize(s); return { x: +s.x.toFixed(2), y: +s.y.toFixed(2), z: +s.z.toFixed(2) }; };
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x2a3550);
    const cam = new THREE.PerspectiveCamera(40, 1200 / 700, 0.1, 100);
    cam.position.set(3.2, 2.6, 6.5);
    cam.lookAt(0, 0.9, 0);
    scene.add(new THREE.AmbientLight(0xffffff, 0.55));
    const dir = new THREE.DirectionalLight(0xffffff, 0.75);
    dir.position.set(3, 6, 4);
    scene.add(dir);
    normal.position.set(-2.0, 0, 0);
    peeled.position.set(2.0, 0, 0);
    normal.rotation.y = 0.6;
    peeled.rotation.y = 0.6;
    scene.add(normal); scene.add(peeled);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshBasicMaterial({ color: 0x3d4a6b }));
    ground.rotation.x = -Math.PI / 2;
    scene.add(ground);
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(1200, 700);
    renderer.domElement.id = 'peeled-check-canvas';
    renderer.domElement.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#2a3550;';
    document.body.appendChild(renderer.domElement);
    renderer.render(scene, cam);
    return {
      normalParts: count(normal), peeledParts: count(peeled),
      normalBox: box(normal), peeledBox: box(peeled),
      peeledIsBuilder: typeof window.buildChestnutRiderBossPeeled === 'function',
    };
  });
  console.log(JSON.stringify(info));
  const dataUrl = await page.evaluate(() => document.getElementById('peeled-check-canvas').toDataURL('image/png'));
  fs.writeFileSync(path.join(OUT, 'marron-normal-vs-peeled.png'), Buffer.from(dataUrl.split(',')[1], 'base64'));
  console.log('screenshot saved');
  fs.writeFileSync(path.join(OUT, 'peeled-model-info.json'), JSON.stringify(info, null, 2));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
