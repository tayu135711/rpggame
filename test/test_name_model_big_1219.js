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
check('バースデーケーキ王(idx1): ろうそく+王冠', has(1, false, 'candle', 'candleFlame', 'crownBand'));
check('羊羹将軍(idx9): 顔+将軍の記号', has(9, false, 'faceEye', 'generalCap', 'epaulette', 'medal') && !props(9, false).includes('yokanCutFace'));
check('マスクメロン将軍(idx13): 顔+将軍の記号', has(13, false, 'faceEye', 'generalCap'));
check('ケガ二マン(idx15): big側の大きな包帯なし', props(15, false).length === 0);
check('水しぶきの分身(idx16): 飛沫+顔', has(16, false, 'droplet', 'faceEye', 'splashRing'));
check('海の精霊(idx17): 顔だけ', has(17, false, 'faceEye') && !props(17, false).includes('waveCrest'));
check('うでぐるぐるソーセージ(idx27): 連結した輪', has(27, false, 'sausageLink'));
check('溶岩ステーキ王(idx29): 焼き目+王冠', has(29, false, 'grillMark', 'crownBand') && !props(29, false).includes('lavaCrack'));
check('くるくるクロワッサン(idx30): 渦巻き', has(30, false, 'croissantSwirl'));
check('くいしんぼうバゲット(idx33): 切り込み+大きな口', has(33, false, 'baguetteSlash', 'bigMouth'));
check('フランスパン将軍(idx35): 眠い目+あくび+将軍の記号', has(35, false, 'sleepyEye', 'yawnMouth', 'zzz', 'generalCap'));
check('目覚めのフランスパン将軍(idx35進化): 眠気なし+顔', has(35, true, 'faceEye', 'generalCap') && !props(35, true).includes('zzz') && !props(35, true).includes('awakeSun'));
check('カニ衛兵隊長(idx36-38): 爪・脚・目玉', [36, 37, 38].every(i => has(i, false, 'crabClaw', 'crabLeg', 'crabEye') && !props(i, false).includes('generalCap')));
check('カニロード(idx39): 爪+王冠', has(39, false, 'crabClaw', 'crownBand'));
check('おにぎりロード(idx40): 王冠だけ', has(40, false, 'crownBand') && !props(40, false).includes('onigiriTriangle'));
check('高野豆腐将軍(idx48): 豆腐の面+将軍の記号', has(48, false, 'tofuFace', 'generalCap'));
check('龍のひげ飴の精(idx51): 細い束のひげ+角+顔', has(51, false, 'beardCandyStrand', 'dragonHorn', 'faceEye'));
check('寄生虫ビブリオ(idx68): コンマ型+鞭毛', has(68, false, 'vibrioComma', 'flagellum'));
check('フランスパン元帥(idx73): 将軍の記号(星3つ)', has(73, false, 'generalCap', 'generalStar') &&
  V(`(function(){const m=ENEMY_TYPES[73].build();let c=0;m.traverse(o=>{if(o.userData&&o.userData.nameFixProp==='generalStar')c++});return c})()`) === 3);
check('冷凍庫の番人(idx75): 扉・取っ手・霜', has(75, false, 'freezerDoor', 'freezerHandle', 'frostCrystal'));
check('チーズケーキの精(idx84): ミントの葉(王冠なし)', has(84, false, 'mintLeaf') && !props(84, false).includes('crownBand'));
check('バタークロワッサンぼうや(idx85): バター', has(85, false, 'butterBlock'));
check('かがみもちさま(idx87): 餅の重なり+橙', has(87, false, 'mochiLower', 'mochiUpper', 'mochiOrange'));
check('ジンジャーブレッド将軍(idx90): big側の二重飾りなし', props(90, false).length === 0);
check('ぷかぷかいか(idx91)は改名に合わせ大将の飾りを付けない', props(91, false).length === 0);
check('対象外の種族(idx0)には飾りが付かない', props(0, false).length === 0);
check('名前文字列に依存しない(idxで引く)',
  !/ENEMY_TYPES\.find|BY_NAME\[|types\[idx\]\.name/.test(fs.readFileSync(path.join(root, 'js/models-name-fix-big.ts'), 'utf8')));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
