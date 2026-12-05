#!/usr/bin/env node
/* =========================================================
   静的プロップの「見た目シグネチャ」採取 (2026/12/05 追加)

   mergeStaticPropMeshes の適用前後で、対象ビルダーが作る3D形状が
   頂点単位で完全一致することを担保するための決定的検証。
   各ビルダーを固定シードで作り、ワールド空間に焼いた三角形ソープ
   (頂点座標・法線・マテリアル特性・影フラグ・描画順) を正規化して
   ハッシュ化する。変更前後で同じ JSON を取り、diff が無いこと
   (メッシュ数の減少だけが差分) を確認する。

   使い方:
     npm run build
     node scripts/perf-prop-signature.mjs > before.json
     (コード変更・再ビルド後) node scripts/perf-prop-signature.mjs > after.json
     diff before.json after.json   # meshCount 以外が一致すること
   ========================================================= */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');

let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch { console.error('playwright-core が見つかりません。'); process.exit(2); }
if (!existsSync(path.join(DIST, 'index.html'))) { console.error('dist/ がありません。先に npm run build を実行してください。'); process.exit(2); }

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mp3', '.wav': 'audio/wav', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.webmanifest': 'application/json', '.webp': 'image/webp' };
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

const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
  args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage({ viewport: { width: 914, height: 412 }, isMobile: true, hasTouch: true });
page.on('pageerror', e => console.error('[pageerror]', String(e).slice(0, 200)));
await page.goto(BASE + 'index.html', { waitUntil: 'load', timeout: 120000 });
await page.waitForSelector('#btn-title-new', { state: 'visible', timeout: 60000 });
await sleep(1500);

const SIGN = () => {
  /* three.js は UUID 生成 (Object3D/Geometry/Material のコンストラクタ内) に
     Math.random を使うため、ビルダー内部のオブジェクト数が変わると後続の
     乱数ドローがずれて配置が変わってしまう。呼び出し元が three.min.js の
     ときは UUID 用の別ストリームを返し、ゲーム側のドローだけをシード付き
     ストリームにそろえることで、構造変更の前後でも同じ配置を再現する。 */
  const callerAwareRandom = (semantic) => {
    let uuidSeed = 999;
    const uuidNext = () => {
      uuidSeed = (uuidSeed * 1103515245 + 12345) & 0x7fffffff;
      return uuidSeed / 0x80000000;
    };
    return () => {
      const st = new Error().stack || '';
      return st.includes('three.min.js') ? uuidNext() : semantic();
    };
  };
  /* 決定的乱数 (mulberry32) */
  const mulberry32 = (seed) => function () {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
  const realRandom = Math.random;
  const r4 = (v) => Math.round(v * 10000) / 10000;
  const matSig = (m) => {
    if (!m) return 'nomat';
    const parts = [m.type];
    if (m.color) parts.push('c' + m.color.getHexString());
    if (m.emissive) parts.push('e' + m.emissive.getHexString());
    if (typeof m.emissiveIntensity === 'number') parts.push('ei' + r4(m.emissiveIntensity));
    if (typeof m.roughness === 'number') parts.push('r' + r4(m.roughness));
    if (typeof m.metalness === 'number') parts.push('mt' + r4(m.metalness));
    parts.push('fs' + (m.flatShading ? 1 : 0));
    parts.push('tr' + (m.transparent ? 1 : 0));
    parts.push('op' + r4(typeof m.opacity === 'number' ? m.opacity : 1));
    parts.push('sd' + m.side);
    if (m.map) parts.push('map' + (m.map.image ? (m.map.image.width + 'x' + m.map.image.height) : 'img'));
    return parts.join('/');
  };
  const sigOf = (root) => {
    root.updateWorldMatrix(true, true);
    const tris = [];
    const lights = [];
    let meshCount = 0;
    root.traverse((o) => {
      if (o.isLight) {
        const p = new THREE.Vector3();
        o.getWorldPosition(p);
        lights.push([o.type, o.color ? o.color.getHexString() : '', r4(o.intensity || 0), r4(o.distance || 0), r4(p.x), r4(p.y), r4(p.z)].join('/'));
        return;
      }
      if (!o.isMesh || !o.geometry) return;
      meshCount++;
      const geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry;
      const pos = geo.attributes.position;
      const nor = geo.attributes.normal;
      const nm = new THREE.Matrix3().getNormalMatrix(o.matrixWorld);
      const v = new THREE.Vector3(), nv = new THREE.Vector3();
      const ms = matSig(o.material);
      const flags = (o.castShadow ? 'C' : '-') + (o.receiveShadow ? 'R' : '-') + '@' + o.renderOrder;
      for (let i = 0; i < pos.count; i += 3) {
        const tri = [];
        for (let k = 0; k < 3; k++) {
          v.fromBufferAttribute(pos, i + k).applyMatrix4(o.matrixWorld);
          tri.push(r4(v.x), r4(v.y), r4(v.z));
          if (nor) { nv.fromBufferAttribute(nor, i + k).applyMatrix3(nm).normalize(); tri.push(r4(nv.x), r4(nv.y), r4(nv.z)); }
        }
        tris.push(tri.join(',') + '|' + ms + '|' + flags);
      }
      if (geo !== o.geometry) geo.dispose();
    });
    tris.sort();
    lights.sort();
    /* 簡易ハッシュ (FNV-1a) */
    const s = tris.join(';') + '#' + lights.join(';');
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return { triangles: tris.length, meshCount, lights, hash: (h >>> 0).toString(16) };
  };
  const targets = [
    ['buildPineTreeProp', [0x3a6a2e, 0x4a3624]],
    ['buildPineTreeProp', [0x223a24, 0x2a2018]],
    ['buildLeafyTreeProp', [0x4a8a3a, 0x5a4028]],
    ['buildLeafyTreeProp', [0xbfe0e8, 0xd8e8ec]],
    ['buildBerryBushProp', [0x5a7a2a, 0xffa83a]],
    ['buildBerryBushProp', [0x7a8a3a, 0xf0d888]],
    ['buildCupcakeProp', []],
    ['buildCandyCaneProp', []],
    ['buildFallenLogProp', []],
    ['buildRockClusterProp', [0x7a7266]],
    ['buildGlowMushroomClusterProp', [0xd86a80]],
    ['buildGlowMushroomClusterProp', [0x6fc8a0]],
    ['buildChest', []],
    ['buildShellProp', []],
    ['buildTidePoolProp', []],
  ];
  const out = {};
  for (const [name, args] of targets) {
    const fn = window[name];
    if (typeof fn !== 'function') { out[name + JSON.stringify(args)] = { error: 'missing' }; continue; }
    Math.random = callerAwareRandom(mulberry32(12345));
    try {
      const obj = fn(...args);
      out[name + JSON.stringify(args)] = sigOf(obj);
    } catch (e) {
      out[name + JSON.stringify(args)] = { error: String(e && e.message || e) };
    } finally {
      Math.random = realRandom;
    }
  }
  return out;
};

const sig = await page.evaluate(SIGN);
console.log(JSON.stringify(sig, null, 2));
await browser.close();
server.close();
