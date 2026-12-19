#!/usr/bin/env node
/* わたあめおばけ中心ずれ・深海系/真夜中系の暗さ実測 (2026/12/19)
   使い方: npm run build && (dist配信) node scripts/e2e-wataame-dark-1219.mjs [URL] [outdir]
   各モデルを戦闘ライティング相当(hemi0.73+sun0.51)で単体描画し、
   ピクセル外接箱の中心ずれと平均輝度を測る。npm test には含めない。 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
const BASE = process.argv[2] || 'http://localhost:8933/';
const OUT = process.argv[3] || 'e2e-report/wataame-dark-1219';
let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch { console.error('playwright-core が見つかりません。'); process.exit(2); }
await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
  args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage', '--no-sandbox'],
});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, serviceWorkers: 'block' });
await ctx.addInitScript(() => {
  try {
    localStorage.removeItem('capture-rpg_save_v1');
    localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({ renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 30 }));
  } catch (e) {}
});
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('[pageerror]', String(e && e.message || e).slice(0, 200)));
await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 });
await page.waitForFunction(() => window.ENEMY_TYPES && window.loadFoodMonsterAsset, null, { timeout: 180000 });
await page.evaluate(async () => {
  await Promise.all(['cuteGhost', 'squidBoss', 'kraken'].map((k) => window.loadFoodMonsterAsset(k)));
});
await page.waitForTimeout(1500);

const CASES = [
  { idx: 97, ev: false, label: 'wataame' },
  { idx: 97, ev: true, label: 'wataame-evo' },
  { idx: 17, ev: false, label: 'sea-spirit' },
  { idx: 17, ev: true, label: 'deepsea-spirit' },
  { idx: 23, ev: false, label: 'uni' },
  { idx: 23, ev: true, label: 'deepsea-uni' },
  { idx: 42, ev: false, label: 'dark-montblanc' },
  { idx: 42, ev: true, label: 'midnight-montblanc' },
  { idx: 91, ev: false, label: 'squid' },
  { idx: 91, ev: true, label: 'deepsea-squid' },
  { idx: 92, ev: false, label: 'kraken' },
  { idx: 92, ev: true, label: 'deepsea-kraken' },
  { idx: 80, ev: false, label: 'ao-kani' },
  { idx: 80, ev: true, label: 'deepsea-ao-kani' },
  { idx: 90, ev: false, label: 'gingerbread-ref' },
];

const results = await page.evaluate(async (cases) => {
  const W = 640, H = 640;
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(W, H);
  renderer.outputEncoding = THREE.LinearEncoding;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.domElement.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;background:#808080';
  document.body.appendChild(renderer.domElement);
  const out = [];
  for (const c of cases) {
    const t = window.ENEMY_TYPES[c.idx];
    const model = c.ev ? t.evolvedBuild() : t.build();
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x808080);
    scene.add(new THREE.HemisphereLight(0xffffff, 0xffd9ec, 0.73));
    const sun = new THREE.DirectionalLight(0xffffff, 0.51);
    sun.position.set(3, 6, 5);
    scene.add(sun);
    scene.add(model);
    // 待機クリップを少し進めて実ポーズにする
    if (model.userData && model.userData.foodMixer) model.userData.foodMixer.update(0.4);
    model.updateMatrixWorld(true);
    const bindBox = new THREE.Box3().setFromObject(model);
    // スキニング後の実頂点で外接箱を測る
    const skinBox = new THREE.Box3();
    let skinVerts = 0;
    const v = new THREE.Vector3(), tmp = new THREE.Vector3();
    model.traverse((o) => {
      if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
      if (o.userData && o.userData.nameFixProp) return;
      const pos = o.geometry.attributes.position;
      const si = o.geometry.attributes.skinIndex, sw = o.geometry.attributes.skinWeight;
      if (o.isSkinnedMesh && o.boneTransform) {
        for (let i = 0; i < pos.count; i++) {
          const vv = new THREE.Vector3();
          o.boneTransform(i, vv);
          vv.applyMatrix4(o.matrixWorld);
          skinBox.expandByPoint(vv); skinVerts++;
        }
      } else {
        for (let i = 0; i < pos.count; i += 3) {
          v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
          skinBox.expandByPoint(v); skinVerts++;
        }
      }
    });
    const cam = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
    cam.position.set(0, 1.0, 6.2);
    cam.lookAt(0, 0.95, 0);
    renderer.render(scene, cam);
    const data = renderer.domElement.toDataURL('image/png');
    // ピクセル計測(背景 #808080 と違う画素)
    const c2 = document.createElement('canvas'); c2.width = W; c2.height = H;
    const g2 = c2.getContext('2d');
    g2.drawImage(renderer.domElement, 0, 0);
    const px = g2.getImageData(0, 0, W, H).data;
    let minX = W, maxX = -1, minY = H, maxY = -1, n = 0, lumSum = 0, darkN = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const r = px[i], gg = px[i + 1], b = px[i + 2];
      if (Math.abs(r - 128) < 6 && Math.abs(gg - 128) < 6 && Math.abs(b - 128) < 6) continue;
      n++; if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
      const lum = (0.2126 * r + 0.7152 * gg + 0.0722 * b) / 255;
      lumSum += lum; if (lum < 0.12) darkN++;
    }
    const f = (n2) => Math.round(n2 * 1000) / 1000;
    out.push({
      label: c.label, name: c.ev ? (t.evolvedName || t.name) : t.name,
      bindBox: { min: bindBox.min.toArray().map(f), max: bindBox.max.toArray().map(f) },
      skinBox: skinVerts ? { min: skinBox.min.toArray().map(f), max: skinBox.max.toArray().map(f),
        centerX: f((skinBox.min.x + skinBox.max.x) / 2), centerZ: f((skinBox.min.z + skinBox.max.z) / 2),
        width: f(skinBox.max.x - skinBox.min.x), height: f(skinBox.max.y - skinBox.min.y) } : null,
      pixels: n ? { minX, maxX, minY, maxY, centerX: Math.round((minX + maxX) / 2), offsetFromCenter: Math.round((minX + maxX) / 2 - W / 2),
        width: maxX - minX + 1, height: maxY - minY + 1, meanLum: f(lumSum / n), darkRatio: f(darkN / n) } : null,
      png: data,
    });
    scene.remove(model);
  }
  // 実画面相当の構図: PC横画面・スマホ横持ち(740x360/740x300)で、
  // ステージ背景に近い暗い色の前で代表3体を撮る
  const comps = [
    { idx: 97, ev: false, label: 'wataame', bg: 0x2a0f14 },
    { idx: 92, ev: true, label: 'deepsea-kraken', bg: 0x0a1a33 },
    { idx: 42, ev: true, label: 'midnight-montblanc', bg: 0x14102e },
  ];
  const views = [
    { name: 'pc', w: 1280, h: 720 },
    { name: 'phone', w: 740, h: 360 },
    { name: 'phone300', w: 740, h: 300 },
  ];
  for (const c of comps) {
    const t = window.ENEMY_TYPES[c.idx];
    for (const view of views) {
      const model = c.ev ? t.evolvedBuild() : t.build();
      const scene = new THREE.Scene();
      scene.background = new THREE.Color(c.bg);
      scene.add(new THREE.HemisphereLight(0xffffff, 0xffd9ec, 0.73));
      const sun = new THREE.DirectionalLight(0xffffff, 0.51);
      sun.position.set(3, 6, 5);
      scene.add(sun);
      scene.add(model);
      if (model.userData && model.userData.foodMixer) model.userData.foodMixer.update(0.4);
      renderer.setSize(view.w, view.h);
      const cam = new THREE.PerspectiveCamera(35, view.w / view.h, 0.1, 100);
      cam.position.set(0, 1.0, 4.6);
      cam.lookAt(0, 0.85, 0);
      renderer.render(scene, cam);
      out.push({ label: `${c.label}-comp-${view.name}`, name: c.ev ? (t.evolvedName || t.name) : t.name,
        bindBox: null, skinBox: null, pixels: null, png: renderer.domElement.toDataURL('image/png') });
      scene.remove(model);
    }
  }
  renderer.domElement.remove();
  return out;
}, CASES);

for (const r of results) {
  const { png, ...rest } = r;
  console.log(JSON.stringify(rest));
  await writeFile(path.join(OUT, r.label + '.png'), Buffer.from(png.split(',')[1], 'base64'));
}
await writeFile(path.join(OUT, 'metrics.json'), JSON.stringify(results.map(({ png, ...r }) => r), null, 2));
await browser.close();
