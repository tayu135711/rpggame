/*
  全体バグ点検(2026/12/20): 設定・引き継ぎ案内・実習ダイアログの回帰テスト
  - ダイアログが手前にあるときEscapeで後ろの設定だけが閉じない
  - コード表示はEscapeでも「控えた」確認を飛ばせない
  - 実習をせずに閉じただけで「済み」にならない
  - 入力欄のEnterで確定できる
  - 前の続きの読み込み中に閉じて開き直しても無反応にならない
  - 設定を開くたびに折りたたみが閉じた状態から始まる
*/
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const cloud = fs.readFileSync(path.join(root, 'js', 'cloud-save.ts'), 'utf8');
const gfx = fs.readFileSync(path.join(root, 'js', 'graphics-settings.ts'), 'utf8');

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log('  [PASS] ' + name);
}

check('引き継ぎ系ダイアログはEscapeを手前で受け止める', () => {
  assert.match(cloud, /overlay\.className = 'modal-overlay cloud-dialog-overlay'/);
  assert.match(cloud, /window\.addEventListener\('keydown', onKeydown, true\)/);
  assert.match(cloud, /if \(event\.key === 'Escape'\) \{[\s\S]{0,200}event\.stopPropagation\(\);/);
});

check('Tabフォーカスがダイアログの外へ抜けない', () => {
  assert.match(cloud, /if \(event\.key === 'Tab'\) \{/);
  assert.match(cloud, /focusables\[idx <= 0 \? focusables\.length - 1 : idx - 1\]/);
});

check('コード表示はEscapeでもチェックを飛ばせない', () => {
  assert.match(cloud, /modal\.setEscapeHandler\(\(\) => \{\s*if \(savedCheck\.checked\) modal\.remove\(\);/);
  assert.match(cloud, /コードをコピーした／メモしたにチェックしてから閉じてください/);
});

check('実習をせずに閉じても済みにならない', () => {
  assert.match(cloud, /let completed = false;/);
  assert.match(cloud, /const finish = \(markSeen: boolean, proceed: boolean\)/);
  assert.match(cloud, /modal\.setEscapeHandler\(\(\) => finish\(completed, false\)\)/);
  assert.ok(!cloud.includes('const finish = () => { cloudMarkPracticeSeen();'));
});

check('実習・引き継ぎ・表示名の入力欄はEnterで確定できる', () => {
  const enterHandlers = cloud.match(/event\.key === 'Enter' && !event\.isComposing/g) || [];
  assert.equal(enterHandlers.length, 3);
});

check('前の続きは読み込み中に閉じて開き直せる', () => {
  assert.match(cloud, /if \(cloudGenerationsInFlight && document\.getElementById\('cloud-generations-dialog'\)\) return;/);
  assert.match(cloud, /if \(token === cloudGenerationsToken\) cloudGenerationsInFlight = false;/);
});

check('表示名ボタン連打でダイアログが重ならない', () => {
  assert.match(cloud, /if \(displayNameOpening\) return;/);
});

check('設定のEscapeは手前のダイアログがある間は閉じない', () => {
  assert.match(gfx, /const front = \[\.\.\.document\.querySelectorAll\('body > \.modal-overlay'\)\]/);
  assert.match(gfx, /if \(!front\) gfxCloseSettings\(\);/);
});

check('設定を開くたびに折りたたみが閉じた状態から始まる', () => {
  assert.match(gfx, /modal\.querySelectorAll\('details\[open\]'\)\.forEach\(\(d\) => d\.removeAttribute\('open'\)\);/);
});

console.log(`設定・引き継ぎ点検のテスト: ${passed}件 合格 / 0件 不合格`);
