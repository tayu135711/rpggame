// test_audit_d_input_focus_1224.js — 規律全体チェック周D(2026/12/24)
// 入力・フォーカス・オーバーレイの「終わったあと」:
// 1) 汎用確認: Tab/矢印で「いいえ」へ移しても決定キーが「はい」を実行していた
//    (初期選択が「はい」の通常確認23件。#760は警告=keyboardFollowsFocus側だけ修正)
// 2) ダイヤ使用確認・仲間を食べる確認: 初期選択「やめる」なのに、パネル背景
//    クリック等でフォーカスが外れると決定キーが実行側(つかう/食べる)になっていた
// 3) 会話選択肢: Tabで選択肢へ焦点を当てても、会話送りの決定キーが
//    preventDefault してボタンのクリックを潰し、キーボードで選べなかった
// 数値・判定・報酬・解放条件・セーブ形式は変えない。
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

let passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
}

// ---- 汎用確認ダイアログを実コードで動かす ----
const dom = new JSDOM(`<!doctype html><body>
  <button id="opener">ひらく</button>
  <div id="generic-confirm-panel" style="display:none;">
    <div id="generic-confirm-message"></div>
    <button id="btn-generic-confirm-no">いいえ</button>
    <button id="btn-generic-confirm-alt" style="display:none;"></button>
    <button id="btn-generic-confirm-yes">はい</button>
  </div></body>`, { url: 'https://example.invalid/', runScripts: 'dangerously', pretendToBeVisual: true });
const { window } = dom;
const { document } = window;
const { transformSync } = require('rolldown/experimental');
const src = read('js/confirm-dialog.ts');
const scriptEl = document.createElement('script');
scriptEl.textContent = transformSync(path.join(root, 'js/confirm-dialog.ts'), src).code;
document.head.appendChild(scriptEl);

const opener = document.getElementById('opener');
const btnYes = document.getElementById('btn-generic-confirm-yes');
const btnNo = document.getElementById('btn-generic-confirm-no');
const btnAlt = document.getElementById('btn-generic-confirm-alt');
const key = (k, opts = {}) => {
  const ev = new window.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...opts });
  (document.activeElement || document.body).dispatchEvent(ev);
  return ev;
};
function openAndRecord(opts = {}) {
  const got = [];
  const opened = window.openConfirmDialog({
    message: 'すすみますか？',
    onYes: () => got.push('yes'),
    onNo: () => got.push('no'),
    ...(opts.alt ? { altLabel: 'べつの道', onAlt: () => got.push('alt') } : {}),
    ...opts.extra,
  });
  return { got, opened };
}

console.log('--- 汎用確認: 決定キーは見えている選択と一致する ---');
{
  opener.focus();
  const { got } = openAndRecord();
  check('初期選択は「はい」', document.activeElement === btnYes);
  key('Tab'); // yes -> no (循環の順序は yes,no,alt)
  check('Tabで「いいえ」へ移る', document.activeElement === btnNo, document.activeElement.id);
  key('Enter');
  check('「いいえ」選択中のEnterは「いいえ」を実行', got.join() === 'no', got.join());
  check('閉じたあとフォーカスが開いたボタンへ戻る', document.activeElement === opener, document.activeElement.id);
  check('閉じたあと確認フラグが下りる', window.confirmDialogOpen === false);
}
{
  const { got } = openAndRecord();
  key('ArrowRight'); // yes -> no
  check('矢印キーでも選択を移せる(通常確認)', document.activeElement === btnNo, document.activeElement.id);
  key('z');
  check('「いいえ」選択中のZは「いいえ」を実行', got.join() === 'no', got.join());
}
{
  const { got } = openAndRecord();
  document.activeElement.blur();
  key('Enter');
  check('通常確認はフォーカスが外れても初期選択「はい」のまま', got.join() === 'yes', got.join());
}
{
  const { got } = openAndRecord({ extra: { initialFocus: 'no', keyboardFollowsFocus: true } });
  check('警告確認の初期選択は「いいえ」', document.activeElement === btnNo);
  document.activeElement.blur();
  key('Enter');
  check('警告確認はフォーカスが外れたら安全側「いいえ」(#760回帰)', got.join() === 'no', got.join());
}
{
  const { got } = openAndRecord({ alt: true });
  btnAlt.focus();
  key('Enter');
  check('3つ目選択中のEnterは3つ目を実行', got.join() === 'alt', got.join());
}
{
  const { got } = openAndRecord({ alt: true });
  btnNo.focus();
  key(' ');
  check('3択でも「いいえ」選択中のSpaceは「いいえ」', got.join() === 'no', got.join());
}
{
  // 二重オープン: 先の確認が上書きされず、Escapeの戻り先は1つ
  const first = openAndRecord();
  const second = openAndRecord();
  check('二重オープンは開かない', second.opened === false);
  key('Escape');
  check('Escapeは先の確認の「いいえ」だけを実行', first.got.join() === 'no' && second.got.length === 0,
    `${first.got.join()}/${second.got.join()}`);
  const third = openAndRecord();
  key('Enter');
  check('閉じたあと再び開いて決定できる(入力復帰)', third.got.join() === 'yes', third.got.join());
}

console.log('--- ダイヤ使用確認・食べる確認: フォーカスが外れたら安全側 ---');
{
  const battleUi = read('js/battle-ui.ts');
  const seg = battleUi.slice(battleUi.indexOf("if (!diamondConfirmResolve"), battleUi.indexOf('function endBattle'));
  check('ダイヤ確認: 決定キーは「つかう」に焦点があるときだけ実行',
    /activeElement === btnDiamondConfirmYes \? btnDiamondConfirmYes : btnDiamondConfirmNo/.test(seg));
  check('ダイヤ確認: Tabは確認ボタンの中で循環する', /key === 'tab'/.test(seg));
  const stomach = read('js/stomach.ts');
  const eatSeg = stomach.slice(stomach.indexOf('if (!eatConfirmOpen) return;'));
  const eatHandler = eatSeg.slice(0, eatSeg.indexOf('}, true);'));
  check('食べる確認: 決定キーは「食べる」に焦点があるときだけ実行',
    /activeElement === btnEatYes \? btnEatYes : btnEatNo/.test(eatHandler));
  check('食べる確認: Tabは確認ボタンの中で循環する', /key === 'tab'/.test(eatHandler));
}

console.log('--- 会話選択肢: キーボードで選べる ---');
{
  const story = read('js/story.ts');
  const handler = story.slice(story.indexOf('会話中は決定キーでも読み進められる'));
  const seg = handler.slice(0, handler.indexOf('});') + 3);
  check('選択肢表示中は決定キーが選択肢ボタンを潰さない',
    /dialogueChoiceOpen/.test(seg) && /dialogue-choice-btn/.test(seg));
  check('選択肢は矢印キーで移れる', /ArrowUp|ArrowDown|arrowup|arrowdown/.test(seg));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
