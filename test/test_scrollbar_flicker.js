/*
  スクロールバーのちらつき修正 (2026/12/09 実機指摘) の回帰テスト
  - とくぎパネルのスクロール領域は、スクロールバーの場所を常に確保する
  - 横スクロールバーは出さない (縦スクロールは使えるまま)
  - とくぎ選択ボタンは枠込みの幅で、横にはみ出さない
  - アイテム/対象選択リストはスクロール自体を無くす方針 (2026/12/09 統合):
    2列グリッドで全項目を収め、確保指定 (scrollbar-gutter) は付けない
  実行方法: node test/test_scrollbar_flicker.js
*/
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const css = read('css/style.css');
const pkg = JSON.parse(read('package.json'));

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

function ruleBody(selector) {
  const at = css.indexOf(selector + ' {');
  if (at < 0) return '';
  const brace = css.indexOf('{', at);
  let depth = 0;
  for (let i = brace; i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}') { depth--; if (depth === 0) return css.slice(brace, i + 1); }
  }
  return '';
}

console.log('[静的チェック]');
const skillScroll = ruleBody('#skill-panel-scroll');
check('とくぎパネル: スクロールバーの場所を常に確保', /scrollbar-gutter: stable/.test(skillScroll));
check('とくぎパネル: 横スクロールを出さない', /overflow-x: hidden/.test(skillScroll));
check('とくぎパネル: 縦スクロールは使える', /overflow-y: auto/.test(skillScroll));
const itemList = ruleBody('#item-panel-list');
check('アイテムパネル: スクロールさせない (overflow: visible)', /overflow: visible/.test(itemList));
check('アイテムパネル: 確保指定は付けない (スクロール自体が無い)', !/scrollbar-gutter\s*:/.test(itemList));
check('アイテムパネル: 2列グリッドで全項目を収める', /grid-template-columns: repeat\(2/.test(itemList));
const choiceBtn = ruleBody('.skill-choice-btn');
check('とくぎ選択ボタンは枠込みの幅', /box-sizing: border-box/.test(choiceBtn));
check('このテストが npm test に入っている',
  (pkg.scripts.test || '').includes('test/test_scrollbar_flicker.js'));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
