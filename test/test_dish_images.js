/*
  料理の画像(2026/12/04)の回帰テスト
  ・プレイヤーが作る/受け取る料理ぜんぶ (基本レシピ・組み合わせ料理・おまつり屋台の限定おべんとう) に
    DISH_IMAGE_FILES の対応があり、画像ファイルが実在する
  ・画像は WebP 512x512 で、1枚あたり軽い (一覧で遅延読み込みする前提)
  ・Service Worker のプリキャッシュには入れない (必要な画面を開いたときだけ読む)
  ・料理モーダル/おまつり屋台への配線 (結果画像の要素・一覧の画像タグ・屋台の画像) がある
  ゲーム本体は起動せず、ソースとファイルの静的チェックだけを行う。
*/
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

const islandLife = read('js/island-life.ts');

/** DISH_IMAGE_FILES の対応表を抜き出す */
const dishMap = {};
{
  const block = islandLife.match(/const DISH_IMAGE_FILES[^=]*= \{([\s\S]*?)\};/);
  check('DISH_IMAGE_FILES が定義されている', !!block);
  if (block) {
    for (const m of block[1].matchAll(/'([^']+)':\s*'([^']+)'/g)) dishMap[m[1]] = m[2];
  }
}

/** 料理名を全部集める: 基本レシピ / 組み合わせ料理 / おまつり屋台 (通常・特別) */
const dishNames = new Set();
{
  const recipes = islandLife.match(/const MEAL_RECIPES[^=]*= \[([\s\S]*?)\];/);
  if (recipes) for (const m of recipes[1].matchAll(/name:\s*'([^']+)'/g)) dishNames.add(m[1]);
  const combo = islandLife.match(/const COMBO_MEAL_NAMES[^=]*= \{([\s\S]*?)\};/);
  if (combo) for (const m of combo[1].matchAll(/:\s*'([^']+)'/g)) dishNames.add(m[1]);
  // 旧おまつり限定メニュー3品は新規入手できないが、所持分の表示用に対応表に残る
  for (const name of ['おまつりやきとり', 'まつりのかき氷', 'まつりフルコース']) dishNames.add(name);
}
check('料理が13品ひろえた', dishNames.size === 13, `実際は ${dishNames.size} 品: ${[...dishNames].join(' / ')}`);

for (const name of dishNames) {
  const file = dishMap[name];
  check(`「${name}」に画像の対応がある`, !!file);
  if (!file) continue;
  const abs = path.join(root, 'images', 'dishes', file);
  check(`「${name}」の画像ファイルが実在する (${file})`, fs.existsSync(abs));
  if (!fs.existsSync(abs)) continue;
  const buf = fs.readFileSync(abs);
  const isWebp = buf.length > 16 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP';
  check(`「${name}」の画像が WebP 形式`, isWebp);
  // VP8 (lossy) の寸法: フレームヘッダ後の 14bit 幅/高さ
  let dims = '';
  if (isWebp && buf.toString('ascii', 12, 16) === 'VP8 ') {
    const w = (buf.readUInt16LE(26) & 0x3fff), h = (buf.readUInt16LE(28) & 0x3fff);
    dims = `${w}x${h}`;
    check(`「${name}」の画像が 512x512`, w === 512 && h === 512, dims);
  }
  check(`「${name}」の画像が 60KB 以下 (${(buf.length / 1024).toFixed(1)}KB)`, buf.length <= 60 * 1024);
}

/** 対応表に料理でない名前が混ざっていないか */
for (const name of Object.keys(dishMap)) {
  check(`対応表の「${name}」は実在の料理`, dishNames.has(name));
}

/** プリキャッシュに入れていないこと */
const sw = read('sw.js');
check('sw.js のプリキャッシュに料理画像が含まれていない', !sw.includes('images/dishes'));

/** 配線の確認 */
const indexHtml = read('index.html');
check('調理結果の画像要素 (#cooking-result-img) がある', indexHtml.includes('id="cooking-result-img"'));
check('料理一覧に画像タグを出す dishImageHtml がある', islandLife.includes('function dishImageHtml('));
check('できあがりに結果画像を出す', islandLife.includes('getDishImagePath(recipe.name)'));
check('おべんとう一覧・レシピ一覧・組み合わせ材料に料理画像が出る',
  islandLife.includes("dishImageHtml(m.name, 'cooking-dish-img')")
  && islandLife.includes("dishImageHtml(r.name, 'cooking-dish-img')")
  && islandLife.includes("dishImageHtml(getComboMealName(c.kind), 'cooking-dish-img')"));
const css = read('css/style.css');
check('料理画像の CSS (.cooking-dish-img / #cooking-result-img) がある',
  css.includes('.cooking-dish-img') && css.includes('#cooking-result-img'));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
