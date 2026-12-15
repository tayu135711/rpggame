/*
  島をデコる 配置プレビューのポインタ追従 (2026/12/07 実機報告の回帰テスト)

  不具合: マウスだけ「押していなくても」プレビューが追従していたため、
  置ける場所を決めたあと確定ボタンへマウスを運ぶ途中でプレビューがずれ、
  置けない判定に変わって確定できなかった(噴水・街灯・ベンチ・外周の岩で再現)。
  修正後は、どのポインタでも「押している間(ドラッグ中)」だけ追従し、
  場所の指定はクリック(pointerdown)でもできる。
*/
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const deco = fs.readFileSync(path.join(root, 'js/island-decoration.ts'), 'utf8');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

function extractFunction(src, name) {
  const start = src.indexOf(`function ${name}(`);
  if (start < 0) return '';
  let depth = 0;
  for (let i = src.indexOf('{', start); i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  return '';
}

console.log('\n[deco-placement-pointer] ドラッグ中だけ追従する');
const moveFn = extractFunction(deco, 'handleDecorationPointerMove');
check('handleDecorationPointerMove がある', moveFn.length > 0);
check('マウスだけ追従を免除する分岐が無い',
  !moveFn.includes("pointerType !== 'mouse'") && !moveFn.includes('pointerType === \'mouse\''),
  moveFn.slice(0, 300));
check('押下中のポインタIDと一致するときだけ場所を更新する',
  moveFn.includes('decorationPlacementPointerId !== event.pointerId'));

const downFn = extractFunction(deco, 'selectDecorationSlotAtPointer');
check('pointerdown で場所を指定できる(クリック指定)',
  downFn.includes('decorationPlacementPointerId = event.pointerId') && downFn.includes('setDecorationPlacementPoint(hit.x, hit.z)'));

const upFn = extractFunction(deco, 'handleDecorationPointerUp');
check('pointerup で追従を止める',
  upFn.includes('decorationPlacementPointerId = null'));

console.log('\n[deco-placement-pointer] プレビュー可否と確定可否の一致');
check('確定はプレビュー可否(decorationPlacementValid)で門を閉じる',
  deco.includes('if (!decorationPlacementActive || !decorationPlacementValid) return;'));
check('可動装飾の確定は moveIslandDecoration を呼ぶ',
  deco.includes('move(source.movableId, point.x, point.z, rotation)'));
check('置けない理由の文言がある(赤表示+理由)',
  deco.includes('getMovablePlacementIssue') && deco.includes('ほかの飾りと重なってしまうよ'));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
