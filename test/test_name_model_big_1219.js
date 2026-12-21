// 名前と見た目の不一致(村人の姿+大きな作り直し) 2026/12/19
// 村人4人+先代・炭焼き・女将が名前どおりの手組み姿になり、
// 対象モンスター(idxで引く)に名前の記号が付くことを固定する。
const fs = require('fs'), path = require('path'), vm = require('vm');
const { transformSync } = require('rolldown/experimental');
const root = path.join(__dirname, '..');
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
// 対象idxだけの偽ENEMY_TYPES(箱モデル)で飾り付けを検証する
run('fake-types', `
  ENEMY_TYPES = Array.from({length: 102}, () => ({
    build: () => { const g = new THREE.Group();
      const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1.2, 0.8),
        new THREE.MeshStandardMaterial({ color: 0xfffaf0, name: 'mat12' }));
      m.position.y = 0.6; g.add(m); return g; },
    evolvedBuild: () => { const g = new THREE.Group();
      const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1.2, 0.8),
        new THREE.MeshStandardMaterial({ color: 0xfffaf0 }));
      m.position.y = 0.6; g.add(m); return g; },
  }));
`);
{
  const file = path.join(root, 'js/models-name-fix-big.ts');
  const out = transformSync(file, fs.readFileSync(file, 'utf8'));
  if (out.errors.length) throw new Error(out.errors.map(e => e.message).join('\n'));
  run('models-name-fix-big', out.code);
}
let passed = 0, failed = 0;
function check(name, ok) { console.log(`  [${ok ? 'PASS' : 'FAIL'}] ${name}`); ok ? passed++ : failed++; }
const V = (code) => run('t', code);

console.log('=== 村人の姿(名前と見た目) ===');
const look = (n) => JSON.parse(V(`JSON.stringify(resolveVillagerLook(${JSON.stringify(n)}))`));
check('パン屋のおじいさん: 白髪・コック帽・エプロン・白ひげ',
  look('パン屋のおじいさん').hat === 'baker' && look('パン屋のおじいさん').apron != null &&
  look('パン屋のおじいさん').beard === 'white' && look('パン屋のおじいさん').kind === 'elder');
check('村の老人: 頭巾・白ひげ・杖',
  look('村の老人').hat === 'hood' && look('村の老人').beard === 'white' && look('村の老人').prop === 'cane');
check('年老いた漁師: 麦わら・白ひげ・釣り竿(眼帯海賊ではない)',
  look('年老いた漁師').hat === 'straw' && look('年老いた漁師').beard === 'white' && look('年老いた漁師').prop === 'rod');
check('わがし屋の女将: 結い上げ髪・着物色・エプロン',
  look('わがし屋の女将').hat === 'bun' && look('わがし屋の女将').apron != null && look('わがし屋の女将').robe === 0x6a4a7a);
check('先代の修行者: 黒装束・鉢巻', look('先代の修行者').hat === 'headband' && look('先代の修行者').robe === 0x33303a);
check('炭焼き職人: 顔の汚れなし・前掛け', !look('炭焼き職人').soot && look('炭焼き職人').apron != null);
check('名前つき村人はブロック/Mini素材で上書きされない',
  V(`['村の老人','パン屋のおじいさん','先代の修行者','年老いた漁師','炭焼き職人'].every(n => villagerBlockySkin(n, resolveVillagerLook(n)) === null)`) &&
  !fs.readFileSync(path.join(root, 'js/models-villagers.ts'), 'utf8').includes("'わがし屋の女将': 'female-c'"));
check('村人モデルが実際に作れる(4人)',
  V(`['パン屋のおじいさん','村の老人','年老いた漁師','わがし屋の女将'].every(n => { const m = buildVillagerNPC({name:n}); let c=0; m.traverse(o=>{if(o.isMesh)c++}); return c > 8 && !m.userData.isBlockyVillager && !m.userData.isKenneyMiniVillager; })`));

console.log('=== 大きな作り直し(idxで引く飾り) ===');
const props = (idx, evolved) => JSON.parse(V(`(function(){const m=ENEMY_TYPES[${idx}].${evolved ? 'evolvedBuild' : 'build'}();const s=new Set();m.traverse(o=>{if(o.userData&&o.userData.nameFixProp)s.add(o.userData.nameFixProp)});return JSON.stringify([...s])})()`));
const has = (idx, evolved, ...names) => names.every(n => props(idx, evolved).includes(n));
check('バースデーケーキ王(idx1): 本体の王冠・ろうそくと二重にしない', props(1, false).length === 0);
check('羊羹将軍(idx9): 軍帽だけ(顔は本体、肩章・勲章は2026/12/21に除去)', has(9, false, 'generalCap') && !props(9, false).includes('faceEye'));
check('マスクメロン将軍(idx13): 将軍の記号だけ(顔は本体)', has(13, false, 'generalCap') && !props(13, false).includes('faceEye'));
check('ケガ二マン(idx15): big側の大きな包帯なし', props(15, false).length === 0);
check('水しぶきの分身(idx16): 水輪だけ(顔は本体、浮くしずくは2026/12/21に除去)', has(16, false, 'splashRing') && !props(16, false).includes('faceEye'));
check('海の精霊(idx17): big記号なし(顔は本体)', props(17, false).length === 0);
check('うでぐるぐるソーセージ(idx27): 二重付けなし(2026/12/21)', !props(27, false).includes('sausageLink'));
check('溶岩ステーキ王(idx29): big記号なし(帽子・焼き目は本体)', props(29, false).length === 0);
check('くるくるクロワッサン(idx30): 顔を覆う渦なし(2026/12/21)', !props(30, false).includes('croissantSwirl'));
check('くいしんぼうバゲット(idx33): 切り込み+大きな口', has(33, false, 'baguetteSlash', 'bigMouth'));
check('フランスパン将軍(idx35): 軍帽だけ(二重の顔とZzzは2026/12/21に除去)', has(35, false, 'generalCap') && !props(35, false).includes('zzz'));
check('目覚めのフランスパン将軍(idx35進化): 眠気なし・big顔なし', has(35, true, 'generalCap') && !props(35, true).includes('faceEye') && !props(35, true).includes('zzz'));
check('カニ衛兵隊長(idx36-38): big記号なし(爪・脚・目は本体)', [36, 37, 38].every(i => props(i, false).length === 0));
check('カニロード(idx39): big記号なし(爪・王冠は本体)', props(39, false).length === 0);
check('おにぎりロード(idx40): big王冠なし(金兜は本体)', props(40, false).length === 0);
check('高野豆腐将軍(idx48): 軍帽だけ(豆腐の板は2026/12/21に除去)', has(48, false, 'generalCap') && !props(48, false).includes('tofuFace'));
check('龍のひげ飴の精(idx51): 細い束のひげ+顔(角は2026/12/21に除去)', has(51, false, 'beardCandyStrand', 'faceEye') && !props(51, false).includes('dragonHorn'));
check('寄生虫ビブリオ(idx68): 二重付けなし(2026/12/21)', !props(68, false).includes('vibrioComma'));
check('フランスパン元帥(idx73): 将軍の記号(星3つ)', has(73, false, 'generalCap', 'generalStar') &&
  V(`(function(){const m=ENEMY_TYPES[73].build();let c=0;m.traverse(o=>{if(o.userData&&o.userData.nameFixProp==='generalStar')c++});return c})()`) === 3);
check('冷凍庫の番人(idx75): 扉・取っ手(霜は2026/12/21に除去)', has(75, false, 'freezerDoor', 'freezerHandle') && !props(75, false).includes('frostCrystal'));
check('チーズケーキの精(idx84): ミントの葉なし・王冠なし(2026/12/21)', !props(84, false).includes('mintLeaf') && !props(84, false).includes('crownBand'));
check('バタークロワッサンぼうや(idx85): 浮くバターの板なし(2026/12/21)', !props(85, false).includes('butterBlock'));
check('かがみもちさま(idx87): GLB素材そのまま(餅の後付けは2026/12/21に除去)', !props(87, false).includes('mochiLower'));
check('ジンジャーブレッド将軍(idx90): big側の二重飾りなし', props(90, false).length === 0);
check('ぷかぷかいか(idx91)は改名に合わせ大将の飾りを付けない', props(91, false).length === 0);
check('対象外の種族(idx0)には飾りが付かない', props(0, false).length === 0);
check('名前文字列に依存しない(idxで引く)',
  !/ENEMY_TYPES\.find|BY_NAME\[|types\[idx\]\.name/.test(fs.readFileSync(path.join(root, 'js/models-name-fix-big.ts'), 'utf8')));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
