/**
 * ライブラリ素材はそのまま(2026/12/21 ユーザー指示)。
 * GLB素材姿には名前記号・進化記号・色寄せ・オーラ輪・顔パーツを後付けしない。
 * 手組みフォールバック姿の記号定義は残す。数値・判定・報酬・解放・
 * セーブ形式は不変。抹茶ロールの太い渦とダークモンブランのピンク目は維持。
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
let passed = 0, failed = 0;
function check(label, ok, detail) {
  if (ok) { passed++; console.log(`  [PASS] ${label}`); }
  else { failed++; console.log(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); }
}
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const common = read('js/models-common.ts');
const small = read('js/models-name-fix.ts');
const big = read('js/models-name-fix-big.ts');

console.log('== ライブラリ素材はそのまま ==');
check('素材モデル判定が一元化されている',
  common.includes('function isLibraryModel(model: any): boolean')
  && ['isFoodMonster', 'isFoodGlb', 'isMintMonster', 'isStoneGolem', 'isBehemoth']
    .every((flag) => common.includes(`ud.${flag}`))
  && common.includes('ud.isDragonKing && ud.dragonFallback === false'));
check('小修正レイヤーは素材姿を飛ばす',
  small.includes('const library = typeof isLibraryModel === \'function\' && isLibraryModel(model);')
  && small.includes('if (model && model.isObject3D && !library) fix('));
check('大きな作り直しは素材姿を飛ばす',
  big.includes('if (typeof isLibraryModel === \'function\' && isLibraryModel(model)) return model;'));
check('決意顔の後付け処理自体がない',
  !common.includes('addDeterminedFaceParts') && !common.includes('determinedFacePart'));
check('足元アクセント輪は素材姿へ後付けしない',
  common.includes('options?.accentColor !== undefined && !isLibraryModel(model)'));
for (const file of ['js/models-food-monsters.ts', 'js/models-food-glb.ts', 'js/models-mint-monsters.ts']) {
  check(`${file} の進化形にオーラ輪を足さない`,
    !read(file).includes('addAuraRing(model, 0xffd9a0'));
}
check('手組みフォールバック用の記号定義は残る',
  small.includes("'cottonStick'") && small.includes("'rainbowArc'"));
// かがみもちの餅スタックは全キャラ点検(2026/12/21)で二重付けとして外した
check('かがみもちに餅スタックを重ねない', !big.includes("'mochiBase'"));
// 2026/12/21 ユーザー指示: かがみもちさまは元のライブラリのまま(顔付けなし)
check('かがみもちさまに顔を後付けしない',
  !read('js/models-food-glb.ts').includes("key === 'kagamiMochi') {\n    // 台(三方)の前面に顔"));
check('抹茶ロールの太い渦を維持',
  small.includes("'matchaSwirl', Math.min(b.w, b.h) * (fr as number), 0.038"));
check('ダークモンブランの目はピンク0xff5c8aを維持',
  read('js/models-stage14-16.ts').includes('const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff5c8a })'));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
