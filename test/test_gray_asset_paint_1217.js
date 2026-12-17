/*
  ライセンス素材キャラの鼠色点検・塗り替え (2026/12/17)
  ・全素材姿(ニワトリ番長/毒きのこ/カビきのこ航海士/ギョロリ大王/するめん/
    Mint4点/おこげ龍/ロックチョコゴーレム/海苔塩ポセイドン/Mini村人/猫・犬)を
    PC横・スマホ横持ち相当で撮影し、UVで実際に使われる色も数値確認した。
  ・鼠色のままだったのは2体だけ:
    1. ニワトリ番長(chicken-blob): 体が鼠色 #a2a3a1(頂点の約40%)。
       手組み代替は唐揚げ色 0xc98a3f なので、体を唐揚げ色へ塗り替えた。
    2. 猫(animal-cat): 毛が青鼠色。手組み代替は茶色 0xe8a860 なので、
       茶トラ色の colormap-cat.png へ差し替えた(犬は従来どおり)。
  ・卵の白・ゴーレムの岩・龍/ポセイドン/魚/きのこ等は色付きで問題なし。
  ・丸い球状キャラへの手足追加なし。ダークモンブランの目はピンク
    0xff5c8a のまま。数値・判定・報酬・セーブ形式は不変。
  実行方法: node test/test_gray_asset_paint_1217.js
*/
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const root = path.join(__dirname, '..');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

// 8bit RGB/RGBA 非インターレースPNGの最小デコーダ
function decodePng(buf) {
  let off = 8, width = 0, height = 0, colorType = 0;
  const idat = [];
  while (off + 8 <= buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0); height = data.readUInt32BE(4);
      colorType = data[9];
    } else if (type === 'IDAT') idat.push(data);
    off += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  const out = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const prev = y > 0 ? out.subarray((y - 1) * stride, y * stride) : null;
    const cur = out.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? cur[x - bpp] : 0;
      const b = prev ? prev[x] : 0;
      const c = prev && x >= bpp ? prev[x - bpp] : 0;
      let v = row[x];
      if (filter === 1) v = (v + a) & 255;
      else if (filter === 2) v = (v + b) & 255;
      else if (filter === 3) v = (v + ((a + b) >> 1)) & 255;
      else if (filter === 4) {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v = (v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
      }
      cur[x] = v;
    }
  }
  const pixels = [];
  for (let i = 0; i < width * height; i++) {
    pixels.push([out[i * bpp], out[i * bpp + 1], out[i * bpp + 2]]);
  }
  return { width, height, pixels };
}

function readGlb(rel) {
  const buf = fs.readFileSync(path.join(root, rel));
  if (buf.toString('ascii', 0, 4) !== 'glTF') return null;
  const len = buf.readUInt32LE(12);
  const json = JSON.parse(buf.toString('utf8', 20, 20 + len));
  const binOff = 20 + len;
  const binLen = buf.readUInt32LE(binOff);
  return { json, bin: buf.subarray(binOff + 8, binOff + 8 + binLen), size: buf.length };
}

console.log('\nニワトリ番長(chicken-blob):');
{
  const glb = readGlb('images/models/food-monsters/chicken-blob.glb');
  check('GLBが読める', !!glb);
  const img = glb.json.images[0];
  const bv = glb.json.bufferViews[img.bufferView];
  const png = glb.bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength);
  const { pixels } = decodePng(png);
  const has = (r, g, b) => pixels.some(p => p[0] === r && p[1] === g && p[2] === b);
  check('体の唐揚げ色 #e9bd72 がある', has(233, 189, 114));
  check('鼠色 #a2a3a1 が残っていない', !has(162, 163, 161));
  check('青鼠色 #8f92a0 が残っていない', !has(143, 146, 160));
  check('とさかの赤とくちばしの橙は残っている', has(150, 33, 24) && has(204, 145, 41));
  check('アニメーションが残っている', (glb.json.animations || []).length >= 4);
}

console.log('\n猫(animal-cat):');
{
  const cat = readGlb('images/models/kenney-cube-pets/animal-cat.glb');
  const dog = readGlb('images/models/kenney-cube-pets/animal-dog.glb');
  check('猫GLBが茶トラ用テクスチャを指す',
    !!cat && cat.json.images.some(i => i.uri === 'Textures/colormap-cat.png'));
  check('犬GLBは従来の colormap のまま',
    !!dog && dog.json.images.some(i => i.uri === 'Textures/colormap.png'));
  const catPng = decodePng(fs.readFileSync(
    path.join(root, 'images/models/kenney-cube-pets/Textures/colormap-cat.png')));
  const origPng = decodePng(fs.readFileSync(
    path.join(root, 'images/models/kenney-cube-pets/Textures/colormap.png')));
  const blueGray = px => px.filter(([r, g, b]) =>
    b >= r && b - r > 8 && Math.max(r, g, b) - Math.min(r, g, b) < 70 &&
    Math.max(r, g, b) > 40 && Math.max(r, g, b) < 210).length;
  check('青鼠色の画素がほぼ無くなった',
    blueGray(catPng.pixels) < blueGray(origPng.pixels) * 0.05,
    `cat=${blueGray(catPng.pixels)} orig=${blueGray(origPng.pixels)}`);
  const warm = catPng.pixels.filter(([r, g, b]) => r > g && g > b && r > 90).length;
  check('茶トラ色の画素がある', warm > 10000, `warm=${warm}`);
  check('猫の eat/idle クリップが残っている',
    ['idle', 'eat'].every(c => (cat.json.animations || []).some(a => a.name === c)));
}

console.log('\n台帳と境界:');
{
  const lic = fs.readFileSync(path.join(root, 'LICENSES.md'), 'utf8');
  check('LICENSES.md にニワトリの塗り替えが記録されている',
    lic.includes('ニワトリ番長（chicken-blob）は鼠色だった体を唐揚げ色へ塗り替えた'));
  check('LICENSES.md に猫の塗り替えが記録されている',
    lic.includes('猫（animal-cat）は鼠色だった毛を茶トラ色へ塗り替えた'));
  const allSrc = fs.readdirSync(path.join(root, 'js'))
    .filter(f => f.endsWith('.ts'))
    .map(f => fs.readFileSync(path.join(root, 'js', f), 'utf8')).join('\n');
  check('ダークモンブランの目はピンク 0xff5c8a のまま', allSrc.includes('0xff5c8a'));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
