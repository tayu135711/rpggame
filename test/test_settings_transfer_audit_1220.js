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

check('引き継ぎ入力のやめるは初期設定案内から開いた場合だけ7日間抑制する', () => {
  // 起動時の初期設定案内だけが抑制対象として引き継ぎ入力へ渡る。
  assert.match(cloud, /cloudShowSetupDialog\(!hasLocal, true\)/);
  assert.match(cloud, /function cloudShowSetupDialog\(isNewPlayer: boolean, dismissSetupOnCancel = false\)/);
  assert.match(cloud, /cloudOpenRedeemDialog\(dismissSetupOnCancel\)/);
  // 設定の「自動保存を始める」経由と設定の引き継ぎボタンは既定値（抑制なし）。
  assert.match(cloud, /cloudShowSetupDialog\(!cloudLocalSaveData\(\)\)/);
  assert.match(cloud, /redeemBtn\.addEventListener\('click', \(\) => cloudOpenRedeemDialog\(\)\)/);
  assert.match(cloud, /function cloudOpenRedeemDialog\(dismissSetupOnCancel = false\)/);
  assert.match(cloud, /if \(dismissSetupOnCancel\) \{\s*cloudState\.setupDismissedAt = Date\.now\(\);/);
  // Escapeも「やめる」と同じ経路を通る。
  assert.match(cloud, /modal\.setEscapeHandler\(\(\) => cancelBtn\.click\(\)\);/);
});

check('実習・コード表示・表示名を閉じても初期設定案内を抑制しない', () => {
  const codeDialog = cloud.slice(
    cloud.indexOf('function cloudShowCodeDialog'),
    cloud.indexOf('function cloudOpenPracticeDialog'),
  );
  const practiceDialog = cloud.slice(
    cloud.indexOf('function cloudOpenPracticeDialog'),
    cloud.indexOf('function cloudOpenRedeemDialog'),
  );
  const displayNameDialog = cloud.slice(
    cloud.indexOf('function cloudOpenDisplayNameDialog'),
    cloud.indexOf('async function cloudSaveDisplayName'),
  );
  for (const block of [codeDialog, practiceDialog, displayNameDialog]) {
    assert.ok(block.length > 0);
    assert.ok(!block.includes('setupDismissedAt'));
  }
});

check('初期設定案内のあとで・Escapeは起動時に出た場合だけ7日間抑制する', () => {
  const setupDialog = cloud.slice(
    cloud.indexOf('function cloudShowSetupDialog'),
    cloud.indexOf('// メンテナンス画面'),
  );
  assert.ok(setupDialog.length > 0);
  // 抑制の記録は経路フラグが立っているときだけ行う。
  assert.match(setupDialog, /const dismissSetup = \(\) => \{\s*if \(dismissSetupOnCancel\) \{\s*cloudState\.setupDismissedAt = Date\.now\(\);/);
  // 「あとで」ボタンとEscapeは同じ閉じ方を通る（経路がそろう）。
  assert.match(setupDialog, /cloudModalButton\('あとで', dismissSetup\)/);
  assert.match(setupDialog, /modal\.setEscapeHandler\(dismissSetup\)/);
  // 起動時だけフラグを立て、設定の「自動保存を始める」経由は既定値（抑制なし）。
  assert.match(cloud, /cloudShowSetupDialog\(!hasLocal, true\)/);
  assert.match(cloud, /cloudShowSetupDialog\(!cloudLocalSaveData\(\)\)/);
});

console.log(`設定・引き継ぎ点検のテスト: ${passed}件 合格 / 0件 不合格`);
