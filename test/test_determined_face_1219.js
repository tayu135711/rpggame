/*
  決意顔の全廃(2026/12/21 ユーザー決定)
  緩和ではなく、全キャラから決意顔の後付けを外す。
  ・共通仕上げで怒り眉・ω口を足す処理自体を残さない
  ・ライブラリ素材は素材そのまま、手組みキャラも決意顔なし
  ・アボカドのω口も元の笑い口へ戻す
  ・抹茶ロールの太い渦、ダークモンブランのピンク目0xff5c8aは維持
  ・数値・判定・報酬・解放条件・セーブ形式は不変
  実行方法: node test/test_determined_face_1219.js
*/
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const common = read('js/models-common.ts');
const mint = read('js/models-mint-monsters.ts');

console.log('\n決意顔の後付け全廃:');
{
  check('共通の決意顔追加関数がない', !common.includes('addDeterminedFaceParts'));
  check('決意顔の設定値がない', !common.includes('DETERMINED_FACE'));
  check('determined-brow / determined-mouth を作らない',
    !common.includes('determined-brow') && !common.includes('determined-mouth')
    && !common.includes('determinedFacePart'));
  check('素材の目から眉・口を置く経路がない',
    !common.includes('mintEyes || model.userData?.foodGlbEyes'));
  check('円板の目・球の目のまばたき対象化は残る',
    common.includes('findDiscEyeSets(model, modelInverse)')
    && common.includes('character-eye-highlight'));
}

console.log('\nアボカドの顔:');
{
  const seg = mint.slice(mint.indexOf("key === 'avocado'"));
  check('ω口生成関数がない', !mint.includes('makeMintOmegaMouth'));
  check('元の笑い口へ戻っている',
    seg.includes('makeMintMouth(0.095, 0xffe9c9), 0, h * 0.34, d * 0.48'));
  check('目の下のω口は残っていない', !seg.includes('h * 0.575'));
}

console.log('\n境界の維持:');
{
  const dark = read('js/models-stage14-16.ts');
  check('ダークモンブランの目はピンク0xff5c8aのまま',
    dark.includes('const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff5c8a })')
    && common.includes('if (hex === 0xff5c8a) return;'));
  const matcha = read('js/models-name-fix.ts');
  check('抹茶ロールの太い渦を維持',
    matcha.includes('matchaSwirl') && matcha.includes('.038'));
  check('ライブラリ素材は素材そのまま判定を維持',
    common.includes('function isLibraryModel(model: any): boolean'));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
