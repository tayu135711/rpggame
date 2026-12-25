/*
  周BR: 入力・キーボード・タッチ・焦点の残留(2巡目)
  - 縦持ちゲート中のキー入力が、main.tsより前にcapture登録された
    確認ダイアログ等へ漏れない(configで早期遮断)
  - 画面押しっぱなしダッシュが窓外で離したあと残らない
  - イベント106のE/Enter連射で次のプロンプトまで実行されない
  - 非表示/blurで歩行・長押し・スティック入力が残らない
    (イベント106・引き上げ・ピエロ劇場・カビ追跡・フィールドバトル)
  - 安全側初期選択・連射ガードの回帰
  実行方法: node test/test_audit_br_input_focus_1225.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const config = read('js/config.ts');
const eventStage = read('js/event-stage.ts');
const sailing = read('js/sailing.ts');
const maze = read('js/maze-generate.ts');
const mold = read('js/mold-chase.ts');
const fieldBattle = read('js/field-battle.ts');
const confirmDialog = read('js/confirm-dialog.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
function extract(src, start, end) {
  const i = src.indexOf(start);
  if (i < 0) return '';
  const j = src.indexOf(end, i + start.length);
  return j < 0 ? '' : src.slice(i + start.length, j);
}

console.log('\n[縦持ちゲートの早期遮断]');
const block = extract(config, '// [portrait-keyboard-block:start]', '// [portrait-keyboard-block:end]');
check('configに縦持ち遮断ブロックがある', block.length > 0);
{
  // configはconfirm-dialogより前に読み込まれる(src/main.tsの順序)
  const entry = read('src/main.ts');
  check('configはconfirm-dialog/modal-managerより前に読み込まれる',
    entry.indexOf("'js/config.ts'") >= 0
    && entry.indexOf("'js/config.ts'") < entry.indexOf("'js/confirm-dialog.ts'")
    && entry.indexOf("'js/config.ts'") < entry.indexOf("'js/modal-manager.ts'"));

  const listeners = {};
  const fakeWindow = {
    addEventListener: (type, fn, capture) => { (listeners[type] = listeners[type] || []).push({ fn, capture }); },
    matchMedia: () => ({ matches: true }), // 縦持ち
  };
  const fakeDocument = { body: { classList: { contains: () => false } } };
  const ctx = vm.createContext({ window: fakeWindow, document: fakeDocument, console });
  vm.runInContext(block
    .replace(/: KeyboardEvent/g, '')
    .replace(/\): boolean/g, ')')
    .replace(/\(window as any\)/g, 'window'), ctx);
  check('keydown/keyupともcaptureで登録される',
    (listeners.keydown || []).some((l) => l.capture === true)
    && (listeners.keyup || []).some((l) => l.capture === true));
  let prevented = 0, stopped = 0;
  const ev = { key: 'Enter', preventDefault: () => prevented++, stopImmediatePropagation: () => stopped++ };
  listeners.keydown.forEach((l) => l.fn(ev));
  check('縦持ち中はEnterを止める(後ろの確認へ届かない)', prevented === 1 && stopped === 1);
  fakeWindow.matchMedia = () => ({ matches: false });
  prevented = 0; stopped = 0;
  listeners.keydown.forEach((l) => l.fn(ev));
  check('横向きではEnterを止めない', prevented === 0 && stopped === 0);
  // bodyクラス同期済みでも止まる
  fakeDocument.body.classList.contains = (c) => c === 'portrait-orientation-blocked';
  prevented = 0; stopped = 0;
  listeners.keydown.forEach((l) => l.fn(ev));
  check('bodyクラスが縦持ちなら止める', prevented === 1 && stopped === 1);
}

console.log('\n[押しっぱなしダッシュの残留]');
check('マウスのボタンが離れた移動でダッシュを落とす',
  config.includes("if (e.pointerType === 'mouse' && (e.buttons & 1) === 0) releasePointerDash(e);"));
check('blur/非表示でもダッシュを落とす(周AA回帰)',
  config.includes("window.addEventListener('blur', clearPointerDash);")
  && config.includes("if (document.visibilityState === 'hidden') clearPointerDash();"));

console.log('\n[イベント106の入力残留]');
check('E/Enterの連射ではプロンプトを実行しない',
  eventStage.includes('if (e.repeat) { e.preventDefault(); return; }'));
check('非表示で歩行入力と歩行ポーズを落とし、後片付けで外す',
  eventStage.includes("document.addEventListener('visibilitychange', onVisibility);")
  && eventStage.includes("document.removeEventListener('visibilitychange', onVisibility);")
  && eventStage.includes("playerEl.classList.remove('walking');"));

console.log('\n[長押し・スティックの残留(横展開)]');
check('引き上げはblur/非表示で長押しを解く',
  sailing.includes('sailSalvageReleaseHoldOnAway')
  && sailing.includes("window.addEventListener('blur', sailSalvageReleaseHoldOnAway);"));
check('ピエロ劇場は非表示で移動キーとためを落とし、後片付けで外す',
  maze.includes("document.addEventListener('visibilitychange', onVisibility);")
  && maze.includes("document.removeEventListener('visibilitychange', onVisibility);"));
check('カビ追跡はblur/非表示でキーと指を落とし、終了時に外す',
  mold.includes("window.addEventListener('blur', onAway);")
  && mold.includes("document.removeEventListener('visibilitychange', onVisibility);"));
check('フィールドバトルのスティックはblur/非表示で待機へ戻る',
  fieldBattle.includes('const stickAway = () => {')
  && fieldBattle.includes("window.addEventListener('blur', stickAway);"));

console.log('\n[回帰: 連射ガード・安全側初期選択]');
const guard = extract(config, '// [input-repeat-guard:start]', '// [input-repeat-guard:end]');
check('決定/キャンセル連射ガードが残っている',
  guard.includes("['enter', 'z', ' ', 'escape', 'x', 'tab']") && guard.includes('if (!event.repeat) return;'));
check('確認ダイアログは初期選択のボタンを実行し、警告確認は安全側へ倒す',
  confirmDialog.includes("opts.initialFocus === 'no' ? btnConfirmDialogNo : btnConfirmDialogYes")
  && confirmDialog.includes('confirmDialogKeyboardFollowsFocus ? confirmDialogNoCallback : confirmDialogYesCallback'));
check('確認ダイアログのTabは中で循環する',
  confirmDialog.includes("if (key === 'tab') {") && confirmDialog.includes('next.focus();'));

console.log(`\n周BRテスト: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
