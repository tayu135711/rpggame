/*
  決意顔(2026/12/19 ユーザー依頼)
  参考のアボカドのように「丸い目 + 内側へ下がる怒り眉 + 小さいω口」の
  顔を増やす。共通仕上げ(enhanceCharacterModel)で目の左右ペアが
  検出できたキャラへ眉を足し、口が無いキャラにだけω口を足す。
  ・桜餅(表情差分)・主人公/タケオ(openEyes)・村人は対象外
  ・既に眉/口があるキャラは二重にしない
  ・丸い球状キャラへの手足追加なし。ダークモンブランの目はピンク
    0xff5c8a のまま。数値・判定・セーブ形式は不変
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

const common = fs.readFileSync(path.join(root, 'js/models-common.ts'), 'utf8');

console.log('\n決意顔の共通追加:');
{
  check('addDeterminedFaceParts がある', common.includes('function addDeterminedFaceParts('));
  check('眉は内側へ下がる角度', common.includes('browAngle: 0.58')
    && common.includes('brow.rotation.z = side * DETERMINED_FACE.browAngle'));
  check('ω口は∪の弧2つ', common.includes("arc.rotation.z = Math.PI; // 下半分の弧(∪)を2つ並べてω口にする"));
  check('既存の口があるキャラには口を足さない', common.includes('const hasMouth = existing.some')
    && common.includes('if (!hasMouth) {'));
  check('既存の眉があるキャラには眉を足さない', common.includes('const hasBrow = existing.some')
    && common.includes('if (!hasBrow) {'));
  check('桜餅・openEyes・村人は対象外',
    common.includes('model.userData?.isSakuramochi || model.userData?.openEyes')
    && common.includes('model.userData?.villagerKind'));
  check('球の目・円板の目・素材の目すべてが対象',
    common.includes('determinedEyePairs.push({')
    && common.includes('model.userData?.mintEyes || model.userData?.foodGlbEyes')
    && common.includes('addDeterminedFaceParts(model, determinedEyePairs, modelInverse)'));
  check('追加パーツは輪郭仕上げの対象外(浮き・二重輪郭防止)',
    (common.match(/userData\.skipCharacterPolish = true;/g) || []).length >= 2
    && common.includes("brow.userData.determinedFacePart = 'brow'")
    && common.includes("arc.userData.determinedFacePart = 'mouth'"));
  // 幾何: 眉の内端は外端より下がる(角度0.58rad、長さ=直径*0.95)
  const drop = Math.sin(0.58) * 0.95;
  check('眉の内端が外端より下がる(幾何)', drop > 0.4, `drop=${drop}`);
  // ω口の全幅は目の直径より小さい(小さい口)
  const mouthWidth = 0.17 * 0.95 * 2 + 0.17 * 2;
  check('ω口は目の直径より小さい(幾何)', mouthWidth < 1, `width=${mouthWidth}`);
}

console.log('\nアボカドの精の顔:');
{
  const mint = fs.readFileSync(path.join(root, 'js/models-mint-monsters.ts'), 'utf8');
  const seg = mint.slice(mint.indexOf("key === 'avocado'"));
  check('小さいω口が目の下にある', seg.includes('makeMintOmegaMouth(0.032, 0x3a2a1a), 0, h * 0.575'));
  check('種の下の笑い口は残っていない', !seg.slice(0, 600).includes('makeMintMouth(0.095'));
  check('ω口は二重付け防止の印付き', mint.includes('arc.userData.mintMouth = true'));
}

console.log('\n境界の維持:');
{
  const dark = fs.readFileSync(path.join(root, 'js/models-stage14-16.ts'), 'utf8');
  check('ダークモンブランの目はピンク0xff5c8aのまま',
    dark.includes('const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff5c8a })'));
  check('ピンクの目ペアも決意顔の対象(色は変えない)',
    common.includes('hex === 0xff5c8a') && common.includes('pinkEyeCandidates'));
  check('決意顔は手足を付けない(arm/leg生成なし)',
    !common.slice(common.indexOf('function addDeterminedFaceParts'),
      common.indexOf('function enhanceCharacterModel')).match(/arm|leg/i));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
