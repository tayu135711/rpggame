// Kenney Mini Characters / Cube Pets 置き換え・配置 (2026/12/16)
// 無料CC0のみ。村人(女性・おばあさん・子ども・一般の男性)の置き換えと
// 猫=釣り桟橋の付け根脇・犬=島ベンチ脇の配置。読み込み前は手組み姿+assetFallbackPending。
const fs = require('fs'), path = require('path'), vm = require('vm');
const { transformSync } = require('rolldown/experimental');
const root = path.join(__dirname, '..');
let passed = 0, failed = 0;
function check(name, ok) { console.log(`  [${ok ? 'PASS' : 'FAIL'}] ${name}`); ok ? passed++ : failed++; }

console.log('=== Kenney Mini Characters / Cube Pets ===');

// 素材ファイルとクリップ
function glbInfo(rel) {
  const buf = fs.readFileSync(path.join(root, rel));
  if (buf.toString('ascii', 0, 4) !== 'glTF') return null;
  const len = buf.readUInt32LE(12);
  const json = JSON.parse(buf.toString('utf8', 20, 20 + len));
  return { size: buf.length, clips: (json.animations || []).map(a => a.name), images: json.images || [] };
}
const miniKeys = ['female-a', 'female-b', 'female-c', 'female-d', 'male-a', 'male-b'];
for (const k of miniKeys) {
  const info = glbInfo(`images/models/kenney-mini/character-${k}.glb`);
  check(`Mini ${k}: GLBがあり idle/walk/emote-yes を保持`, !!info && ['idle', 'walk', 'emote-yes'].every(c => info.clips.includes(c)));
  check(`Mini ${k}: 不要クリップを除いて軽量化済み(<160KB)`, !!info && info.size < 160 * 1024);
}
for (const [k, clip] of [['cat', 'eat'], ['dog', 'dance']]) {
  const info = glbInfo(`images/models/kenney-cube-pets/animal-${k}.glb`);
  check(`Cube Pets ${k}: GLBがあり idle/${clip} を保持`, !!info && info.clips.includes('idle') && info.clips.includes(clip));
}
check('Mini/Cube Pets の colormap テクスチャがある',
  fs.existsSync(path.join(root, 'images/models/kenney-mini/Textures/colormap.png')) &&
  fs.existsSync(path.join(root, 'images/models/kenney-cube-pets/Textures/colormap.png')));
check('同梱ライセンス文(CC0)がある',
  /Creative Commons Zero, CC0/.test(fs.readFileSync(path.join(root, 'images/models/kenney-mini/License-Kenney-MiniCharacters.txt'), 'utf8')) &&
  /Creative Commons Zero, CC0/.test(fs.readFileSync(path.join(root, 'images/models/kenney-cube-pets/License-Kenney-CubePets.txt'), 'utf8')));

// クレジット同期(台帳・README・公開用README・あそびかた・スタッフロール)
const credit = 'Mini Characters / Cube Pets by Kenney';
for (const f of ['LICENSES.md', 'README.md', 'public/README.md', 'index.html', 'js/ending.ts']) {
  check(`${f} に Mini Characters / Cube Pets のクレジットがある`,
    fs.readFileSync(path.join(root, f), 'utf8').includes(credit));
}

// 村人の置き換え判定(素材未読み込み環境では手組み+pending)
const ctx = { console, performance, setTimeout, Math, document: { createElement: () => ({ getContext: () => null, style: {} }), getElementById: () => null } };
ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx; vm.createContext(ctx);
const run = (f, s) => vm.runInContext(s, ctx, { filename: f });
run('three', fs.readFileSync(path.join(root, 'js/vendor/three.min.js'), 'utf8'));
for (const f of ['config', 'models-common', 'models-trainer', 'models-villagers']) {
  const file = path.join(root, `js/${f}.ts`);
  const out = transformSync(file, fs.readFileSync(file, 'utf8'));
  if (out.errors.length) throw new Error(out.errors.map(e => e.message).join('\n'));
  run(f, out.code);
}
const V = (code) => run('t', code);
const pending = (n) => V(`buildVillagerNPC({name:${JSON.stringify(n)}}).userData.assetFallbackPending || ''`);
check('名前つき女性村人は Mini 素材待ちになる(港のおかみさん=female-b)', pending('港のおかみさん') === 'kenney-mini:female-b');
check('南国のおばあは female-d', pending('南国のおばあ') === 'kenney-mini:female-d');
check('一般の子ども・おばあさん・男性も Mini 素材待ちになる',
  /^kenney-mini:female-/.test(pending('漁師の子')) &&
  /^kenney-mini:female-/.test(pending('森のおばあさん')) &&
  /^kenney-mini:male-/.test(pending('港の船乗り')));
check('老人は従来どおり Mini 化しない', pending('網元のじいさん') === '');
check('名前なしは従来の村の老人のまま', pending('') === '' && V(`buildVillagerNPC().userData.villagerKind`) === 'elder');
check('同じ名前は同じ Mini 見た目になる', pending('森のおばあさん') === pending('森のおばあさん'));

// 島ペット配置(素材未読み込みでも手組み代替が置かれる)
const pets = V(`(function(){const added=[];const scene={add:(o)=>added.push(o)};placeKenneyIslandPets(scene);placeKenneyIslandPets(scene);return JSON.stringify({count:added.length,spots:added.map(o=>({key:o.userData.kenneyPetKey,spot:o.userData.kenneyPetSpot,x:o.position.x,z:o.position.z})),children:added.map(o=>o.children.length)});})()`);
const petsInfo = JSON.parse(pets);
check('島に猫・犬の2体だけ配置される(二重配置しない)', petsInfo.count === 2 && petsInfo.children.every(c => c >= 1));
const catSpot = petsInfo.spots.find(s => s.key === 'cat');
const dogSpot = petsInfo.spots.find(s => s.key === 'dog');
// 釣り桟橋レーン: 付け根(-9.5,8.5)→先端(-13.5,12.0)。猫は付け根脇でレーン幅±0.9の外
const laneDist = (() => { const ax=-9.5,az=8.5,bx=-13.5,bz=12.0; const abx=bx-ax,abz=bz-az;
  const t=Math.max(0,Math.min(1,((catSpot.x-ax)*abx+(catSpot.z-az)*abz)/(abx*abx+abz*abz)));
  return Math.hypot(catSpot.x-(ax+abx*t), catSpot.z-(az+abz*t)); })();
check('猫は釣り桟橋の付け根脇にいて通路をふさがない',
  catSpot.spot === 'fishing-dock' && Math.hypot(catSpot.x + 9.5, catSpot.z - 8.5) < 2.0 && laneDist > 0.9);
check('犬はベンチ(2.6,4.2)脇のまま',
  dogSpot.spot === 'bench' && Math.hypot(dogSpot.x - 2.6, dogSpot.z - 4.2) < 1.6);

// 配線(素材到着後の作り直し・待機更新・島更新)
check('party.ts が kenney-mini の到着判定を持つ',
  fs.readFileSync(path.join(root, 'js/party.ts'), 'utf8').includes("kind === 'kenney-mini'"));
check('村人待機が Mini ミキサーを進める',
  fs.readFileSync(path.join(root, 'js/maze-generate.ts'), 'utf8').includes('updateKenneyGlbMixer'));
check('島更新がペットミキサーを進める',
  fs.readFileSync(path.join(root, 'js/island-life.ts'), 'utf8').includes('updateKenneyIslandPets'));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
