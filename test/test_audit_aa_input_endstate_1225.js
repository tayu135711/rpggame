// test_audit_aa_input_endstate_1225.js — 規律全体チェック周AA(2026/12/25)
// 入力・設定・画面遷移・フォーカスの「終わったあと」:
// 1) 決定/キャンセルキー押しっぱなしの自動連射(repeat)が、確認を閉じたあとの
//    次の確認・会話・後ろのメニューへ漏れて誤発火/再会話ループ/選択ずれになる
// 2) タイトルの「設定」だけ共通の開閉処理を通らず、タブ・折りたたみ・
//    フォーカス・セーブ表示が前回の終了状態のまま残る
// 3) 縦持ち案内へフォーカスを移したあと横に戻しても元の選択へ戻らず、
//    確認の「いいえ」選択などが初期選択へ倒れる
// 4) blur/非表示/マウスを離したあともジョイスティック・押しっぱなしダッシュが残る
// 5) 島メニュー/会話中に主人公が歩行姿勢のまま凍る(フィールド周Iの同系統)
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

// ---- 1) キー連射ガード + 汎用確認を実コードで動かす ----
const dom = new JSDOM(`<!doctype html><body>
  <button id="opener">ひらく</button>
  <input id="name-input" type="text">
  <div id="generic-confirm-panel" style="display:none;">
    <div id="generic-confirm-message"></div>
    <button id="btn-generic-confirm-no">いいえ</button>
    <button id="btn-generic-confirm-alt" style="display:none;"></button>
    <button id="btn-generic-confirm-yes">はい</button>
  </div></body>`, { url: 'https://example.invalid/', runScripts: 'dangerously', pretendToBeVisual: true });
const { window } = dom;
const { document } = window;
const { transformSync } = require('rolldown/experimental');
const runTs = (file, code) => {
  const el = document.createElement('script');
  el.textContent = transformSync(path.join(root, file), code).code;
  document.head.appendChild(el);
};
const config = read('js/config.ts');
const guardStart = config.indexOf('// [input-repeat-guard:start]');
const guardEnd = config.indexOf('// [input-repeat-guard:end]');
check('連射ガードがconfig(全画面より先)に置かれている', guardStart >= 0 && guardEnd > guardStart);
if (guardStart >= 0 && guardEnd > guardStart) {
  runTs('js/config.ts', config.slice(guardStart, guardEnd));
}
runTs('js/confirm-dialog.ts', read('js/confirm-dialog.ts'));

const key = (k, opts = {}) => {
  const ev = new window.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...opts });
  (document.activeElement || document.body).dispatchEvent(ev);
  return ev;
};

console.log('--- 押しっぱなし: 連射が次の画面へ漏れない ---');
{
  // 確認AをEnterで閉じ、コールバックが確認Bを開く。押しっぱなしの連射で
  // Bまで勝手に決定されないこと。離して押し直せばBを決定できること。
  const got = [];
  document.getElementById('opener').focus();
  window.openConfirmDialog({
    message: 'A?', onYes: () => {
      got.push('A-yes');
      window.openConfirmDialog({ message: 'B?', onYes: () => got.push('B-yes'), onNo: () => got.push('B-no') });
    }, onNo: () => got.push('A-no'),
  });
  key('Enter');
  check('1回目のEnterで確認Aだけが閉じる', got.join() === 'A-yes' && window.confirmDialogOpen === true, got.join());
  key('Enter', { repeat: true });
  key('Enter', { repeat: true });
  check('押しっぱなし連射で確認Bは決定されない', got.join() === 'A-yes' && window.confirmDialogOpen === true, got.join());
  key('Enter');
  check('押し直せば確認Bを決定できる(入力復帰)', got.join() === 'A-yes,B-yes' && window.confirmDialogOpen === false, got.join());
}
{
  // Escape押しっぱなし: 確認を閉じたあとの連射が後ろの画面の
  // Escape処理(メニュー/設定を閉じる等)へ届かないこと。
  const got = [];
  const behind = (e) => { if (e.key === 'Escape') got.push('behind-escape'); };
  window.addEventListener('keydown', behind);
  window.openConfirmDialog({ message: 'C?', onYes: () => got.push('yes'), onNo: () => got.push('no') });
  key('Escape');
  key('Escape', { repeat: true });
  key('Escape', { repeat: true });
  window.removeEventListener('keydown', behind);
  check('Escape連射は後ろの画面へ漏れない', got.join() === 'no', got.join());
}
{
  // Z/Space/Tab/X の連射も後ろへ届かない。Spaceはボタン上の
  // keyupクリック(1回だけの決定)を潰さないよう preventDefault しない。
  const got = [];
  const behind = (e) => got.push(e.key);
  window.addEventListener('keydown', behind);
  document.getElementById('opener').focus();
  key('z', { repeat: true });
  const spaceEv = key(' ', { repeat: true });
  key('Tab', { repeat: true });
  key('x', { repeat: true });
  window.removeEventListener('keydown', behind);
  check('Z/Space/Tab/X連射は後ろへ届かない', got.length === 0, got.join());
  check('ボタン上のSpace連射はkeyup決定を潰さない', spaceEv.defaultPrevented === false);
}
{
  // 入力欄・矢印キーは対象外: 文字入力の連射とメニュー/移動の矢印連射は従来どおり。
  const got = [];
  const behind = (e) => got.push(e.key);
  window.addEventListener('keydown', behind);
  document.getElementById('name-input').focus();
  key('z', { repeat: true });
  key(' ', { repeat: true });
  document.getElementById('opener').focus();
  key('ArrowDown', { repeat: true });
  key('w', { repeat: true });
  window.removeEventListener('keydown', behind);
  check('入力欄の連射・矢印/WASD連射は止めない', got.join() === 'z, ,ArrowDown,w', got.join());
}

console.log('--- 設定: タイトルも共通の開閉処理を通る ---');
{
  const main = read('js/main.ts');
  const gfx = read('js/graphics-settings.ts');
  check('設定の開閉をwindowへ公開している',
    gfx.includes('window.gfxOpenSettings = gfxOpenSettings')
    && gfx.includes('window.gfxCloseSettings = gfxCloseSettings'));
  const segStart = main.indexOf('const settingsModal =');
  const seg = main.slice(segStart, main.indexOf('let titleMenuOpen', segStart));
  check('タイトル設定ボタンが共通処理(gfxOpenSettings)を使う', seg.includes('gfxOpenSettings'));
  check('とじるボタンが共通処理(gfxCloseSettings)+タイトル再表示を使う',
    seg.includes('gfxCloseSettings') && seg.includes('refreshTitleSaveButtons'));
}

console.log('--- 縦持ち: 横に戻したら元の選択へフォーカスが戻る ---');
{
  const main = read('js/main.ts');
  const seg = main.slice(main.indexOf('function syncPortraitOrientationGate'),
    main.indexOf('function setupOrientationHint'));
  check('縦持ち前にフォーカス位置を控える', /portrait\w*PreviouslyFocused|orientation\w*PreviouslyFocused/i.test(seg));
  check('横に戻ったら控えた場所へ戻す', seg.includes('prev.focus(') && seg.includes('portraitPreviouslyFocused = null'));
}

console.log('--- blur/非表示: スティックと押しっぱなしダッシュが残らない ---');
{
  const main = read('js/main.ts');
  const joy = main.slice(main.indexOf('setupVirtualJoystick'), main.indexOf('スマホ向け「はなす」ボタン'));
  check('ジョイスティックはblur/非表示で待機へ戻る',
    joy.includes("addEventListener('blur'") && joy.includes('visibilitychange') && joy.includes('resetStick()'));
  check('マウスを離したあとの移動でスティックが付いてこない', joy.includes('e.buttons'));
  const cfg = read('js/config.ts');
  const dashStart = cfg.indexOf('pointerDashPointerIds');
  const dash = cfg.slice(dashStart, cfg.indexOf('ダッシュゲージ', dashStart));
  check('押しっぱなしダッシュは非表示でも解除される', dash.includes('visibilitychange'));
  check('押しっぱなしダッシュは指ごとの解除(マルチタッチで消えない)',
    dash.includes('pointerId') && /Set|Map/.test(dash));
}

console.log('--- 終了後の姿勢: 島メニュー/会話中も待機へ戻る ---');
{
  const island = read('js/island-stage.ts');
  const seg = island.slice(island.indexOf('if (isIslandMenuOpen()) {', island.indexOf('refreshIslandTutorialGuide')),
    island.indexOf('島住民もメニュー・会話中は止める'));
  check('島メニュー/会話中に主人公が待機姿勢へ戻る',
    seg.includes('updateWalkAnimation(islandPlayer, dt, false)'));
  check('島メニュー/会話中も主人公の表示(呼吸等)が進む',
    seg.includes('updateCharacterPresentation(islandPlayer'));
}

console.log('--- メニュー開閉: Escapeで閉じてトグルへ戻る/あそびかた・やること帳の戻り先 ---');
{
  const shop = read('js/island-shop.ts');
  const seg = shop.slice(shop.indexOf('プルダウンメニューの開閉'), shop.indexOf('ガチャ削除'));
  check('島メニューはEscapeで閉じられる', seg.includes('Escape') && seg.includes('closeMenu()'));
  check('島メニューをEscapeで閉じたらトグルへフォーカスが戻る', seg.includes('toggleBtn.focus()'));
  const help = read('js/island-help.ts');
  const todo = read('js/island-todo.ts');
  check('あそびかたを閉じたらメニュートグルへ戻る', help.includes('btn-island-menu-toggle'));
  check('やること帳を閉じたらメニュートグルへ戻る', todo.includes('btn-island-menu-toggle'));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
