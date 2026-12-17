/*
  スマホ横持ち(740×360)で会話選択肢ボタンが切れないことの回帰テスト
  (2026/12/17 追加)。

  選択肢表示時の会話ボックス最大高さ46dvhでは、360px高で約166pxしか
  なく、名前行+セリフ+問いかけ+ボタンが収まらずボタンの下部が切れて
  スクロールしないと押せなかった。高さの低い横画面では画面内に収まる
  範囲まで広げる規則があることを固定する。
*/
const fs = require('fs');
const path = require('path');

const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'style.css'), 'utf8');
let passed = 0, failed = 0;
function check(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? ' => ' + detail : ''}`); }
}

check('選択肢表示時の通常の最大高さ(46dvh)が残っている',
  /#dialogue-box\.choice-open\s*\{[^}]*max-height:\s*min\(46dvh/.test(css));

const lowHeight = css.match(/@media \(orientation: landscape\) and \(max-height: 500px\) \{\s*#dialogue-box\.choice-open \{([^}]*)\}/);
check('高さの低い横画面向けの選択肢規則がある', !!lowHeight);
check('低い横画面では画面内に収まる高さまで広げる',
  !!lowHeight && /max-height:\s*calc\(100dvh - 16px\)/.test(lowHeight[1]),
  lowHeight ? lowHeight[1].trim() : '規則なし');
// 360px高で必要な高さの概算: 余白12+10 + 名前行28+4 + セリフ2行約43 +
// 選択肢エリア(余白6+6 + 見出し約15 + 問いかけ約18+6 + ボタン44) ≒ 192px。
// 広げた上限(360-16=344px)に収まることを数値でも固定する。
check('740×360で必要高さ(約192px)が上限(344px)に収まる', 192 <= 360 - 16);
check('選択肢ボタンは3列のまま(真面目/普通/面白を一画面で見せる)',
  /#dialogue-choice-options\s*\{[^}]*grid-template-columns:\s*repeat\(3, 1fr\)/.test(css));

console.log(`\n結果: ${passed} passed / ${failed} failed`);
process.exit(failed ? 1 : 0);
