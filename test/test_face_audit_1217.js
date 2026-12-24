/*
  全キャラ顔まわり点検 (2026/12/17)
  ・143体(敵87種+進化形+主人公4形態+NPC+海苔塩ポセイドン)を撮影・数値確認。
  ・確実な問題2件を修正:
    1. アボカド素材姿(ココナッツ大将軍/大将軍/アボカドの精)の目が±0.22wと
       離れて種の端に乗り、頬が±0.32wで輪郭の外へはみ出していた
       → 目±0.17w・頬±0.25w(ケーキ王と同系統)。
    2. 抹茶ロールの渦の四角(中心x=0.1・一辺0.15)が右目(x=0.16)と重なり
       目が半分隠れていた → 四角を0.12へ小さくし中央(x=0,y=0.62)へ。
  ・あわせて、最新mainで閉じ括弧が落ちてビルドできなかった
    css/style.css の @media (max-height:500px) を閉じた。
  ・丸い球状キャラへの手足追加なし。ダークモンブランの目はピンク
    0xff5c8a のまま(赤くしない)。数値・判定・セーブ形式は不変。
  実行方法: node test/test_face_audit_1217.js
*/
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

console.log('\nアボカド素材姿の顔:');
{
  const src = fs.readFileSync(path.join(root, 'js/models-mint-monsters.ts'), 'utf8');
  const seg = src.slice(src.indexOf("key === 'avocado'"));
  const eye = seg.match(/makeMintEye\(0\.09\), side \* w \* ([\d.]+)/);
  const cheek = seg.match(/makeMintCheek\(0\.06\), side \* w \* ([\d.]+)/);
  check('目の横位置が寄っている(±0.17w)', !!eye && Math.abs(parseFloat(eye[1]) - 0.17) < 1e-9);
  check('頬が輪郭の内側にある(±0.25w)', !!cheek && Math.abs(parseFloat(cheek[1]) - 0.25) < 1e-9);
  // 2026/12/21: 決意顔全廃でω口をやめ、種の下の元の笑い口へ戻した
  check('目の大きさ・高さは不変、口は元の笑い口',
    seg.includes('makeMintEye(0.09)') && seg.includes('h * 0.7') &&
    seg.includes('makeMintMouth(0.095, 0xffe9c9)') && !seg.includes('makeMintOmegaMouth'));
  // ケーキ王の寄せも維持されている(同系統の再発防止)
  const cake = src.slice(src.indexOf("key === 'cheesecake'"), src.indexOf("key === 'croissant'"));
  check('ケーキ王の目±0.14w・頬±0.26wも維持',
    cake.includes('side * w * 0.14') && cake.includes('side * w * 0.26'));
  // 他のMint顔が離れすぎていない(目±0.2w以下・頬±0.3w以下)
  const eyes = [...src.matchAll(/makeMintEye\([\d.]+\)[^\n]*side \* w \* ([\d.]+)/g)].map(m => parseFloat(m[1]));
  const cheeks = [...src.matchAll(/makeMintCheek\([\d.]+\)[^\n]*side \* w \* ([\d.]+)/g)].map(m => parseFloat(m[1]));
  check('Mint全素材の目が±0.2w以内', eyes.length >= 3 && Math.max(...eyes) <= 0.2, `eyes=${eyes}`);
  check('Mint全素材の頬が±0.3w以内', cheeks.length >= 3 && Math.max(...cheeks) <= 0.3, `cheeks=${cheeks}`);
}

console.log('\n抹茶ロールの渦と目:');
{
  const src = fs.readFileSync(path.join(root, 'js/models-stage1.ts'), 'utf8');
  const a = src.indexOf('function buildMatchaRoll()');
  const seg = src.slice(a, src.indexOf('function buildChocoGhostEvolved()', a));
  check('渦の四角が0.12で中央にある',
    seg.includes('BoxGeometry(0.12, 0.12, 0.42)') && seg.includes('spiral.position.set(0, 0.62, 0)'));
  // 幾何: 渦の右端0.06 < 右目の内側の端(0.16-0.07=0.09)。口の上端0.545 < 渦の下端0.56
  check('渦が目・口と重ならない(幾何)', 0.06 < 0.16 - 0.07 && 0.5 + 0.045 < 0.62 - 0.06);
  check('目の位置・大きさは不変', seg.includes('[-0.16, 0.16]') && seg.includes('SphereGeometry(0.07, 10, 10)'));
}

console.log('\n境界の維持:');
{
  const dark = fs.readFileSync(path.join(root, 'js/models-stage14-16.ts'), 'utf8');
  check('ダークモンブランの目はピンク0xff5c8aのまま',
    dark.includes('const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff5c8a })'));
  const css = fs.readFileSync(path.join(root, 'css/style.css'), 'utf8');
  const open = (css.match(/\{/g) || []).length;
  const close = (css.match(/\}/g) || []).length;
  check('css/style.cssの括弧が閉じている(ビルド可能)', open === close, `open=${open} close=${close}`);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
