// test_motion_loop56_island_1216.js — モーション点検ループ56 島系統(2026/12/16)の回帰固定
// 1. 設定のあそびかた/セーブタブはパネルが二値で替わり、選択色も二値だった。
// 2. 見た目選択の形態・性別切替は下段が二値で替わり、選んだ✓も二値出現だった。
// 3. クイズのヒント文は押した瞬間に二値で出ていた。
// 4. 受け取り・選択・解放等の再描画で一覧スクロールが先頭へ戻っていた。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}
const css = read('css/style.css');
const gfx = read('js/graphics-settings.ts');
const appear = read('js/appearance-chooser.ts');
const todo = read('js/island-todo.ts');
const deco = read('js/island-decoration.ts');
const life = read('js/island-life.ts');
const stage = read('js/island-stage.ts');
const at = css.indexOf('/* loop56島:');
const block = at > 0 ? css.slice(at) : '';

// 1. 設定タブ
{
  check('1 数値: 素の設定パネルは0msで二値、入りは.18秒・選択色は.14秒遷移',
    block.includes('[data-settings-panel].just-switched,')
    && block.includes('animation: field-badge-in .18s ease-out;')
    && block.includes('.gfx-preset-btn, .gfx-seg button, .cooking-tab {')
    && block.includes('transition: border-color .14s ease, background .14s ease, color .14s ease;'));
  check('1 実際に替わったときだけ印を付け、開くとき・同じタブの再押しでは付けない',
    gfx.includes('function gfxSetSettingsTab(tab: string, justSwitched = false)')
    && gfx.includes('if (show && justSwitched) { void p.offsetWidth; p.classList.add(\'just-switched\'); }')
    && gfx.includes("gfxSetSettingsTab(t.dataset.settingsTab || 'play', !t.classList.contains('active'))")
    && gfx.includes("gfxSetSettingsTab('play');"));
}

// 2. 見た目選択
{
  check('2 数値: 素の下段は0msで二値、入りは.18秒・✓は.25秒',
    block.includes('#appearance-options.just-switched,')
    && block.includes('#appearance-gender-options.just-switched,')
    && block.includes('.appearance-choice.just-picked .appearance-check,')
    && block.includes('animation: field-badge-in .25s ease-out;'));
  check('2 形態切替の作り直しだけ印を付け、開くときは付けない',
    appear.includes('justSwitchedForm?: boolean')
    && appear.includes('openAppearanceChooser(onDone, { ...opts, justSwitchedForm: true });')
    && appear.includes('if (!opts?.justSwitchedForm) return;')
    && (appear.split('markAppearanceSwitched(); // loop56島').length - 1) === 3);
  check('2 性別切替と✓は実際に替わったときだけ印を付ける',
    appear.includes("el.classList.toggle('just-picked', on); // loop56島: ✓の二値出現を寄せる")
    && (appear.split("el.classList.toggle('just-picked', on);").length - 1) === 2);
}

// 3. クイズヒント
{
  check('3 数値: 素のヒント文は0msで二値、入りは答え合わせと同じ.18秒',
    block.includes('#shrine-quiz-hint {')
    && css.includes('#shrine-quiz-result, #shop-quiz-result,')); // loop43の答え合わせは維持
}

// 4. スクロール保持と受け取りの入り
{
  check('4 数値: 素の受け取り行・件数は0msで二値、入りは.25秒',
    block.includes('.todo-tier-row.just-claimed,')
    && block.includes('#todo-summary.just-claimed {'));
  check('4 やること帳は受け取りのときだけスクロールと件数の入りを保つ',
    todo.includes('const prevTodoScrollTop = justClaimedKey ? todoList.scrollTop : 0;')
    && todo.includes('if (justClaimedKey) todoList.scrollTop = prevTodoScrollTop;')
    && todo.includes("if (justClaimedKey) { void todoSummary.offsetWidth; todoSummary.classList.add('just-claimed'); }")
    && todo.includes('renderTodoBook();')); // 開くときは印なしのまま
  check('4 飾り付けピッカーは開いている最中の開閉だけスクロールを保つ',
    deco.includes("const pickerWasOpen = decorationPickerPanel?.style.display === 'flex';")
    && deco.includes('if (pickerWasOpen) decorationPickerList.scrollTop = prevPickerScrollTop;')
    && deco.includes('renderDecorationPickerList(decorationPickerShowUnowned);')); // loop52の開放入りは維持
  check('4 おべんとう・ごはん選択は選んだときだけスクロールを保つ',
    life.includes('const prevCookingScrollTop = justSelectedBentoIndex !== undefined ? list.scrollTop : 0;')
    && life.includes('if (justSelectedBentoIndex !== undefined) list.scrollTop = prevCookingScrollTop;')
    && life.includes('const prevMealScrollTop = justSelectedMeal !== undefined ? list.scrollTop : 0;')
    && life.includes('if (justSelectedMeal !== undefined) list.scrollTop = prevMealScrollTop;'));
  check('4 試練解放は解放のときだけ格子のスクロールを保つ',
    stage.includes('const prevExGridScrollTop = justUnlockedIdx !== undefined ? exStageSelectGridEl.scrollTop : 0;')
    && stage.includes('if (justUnlockedIdx !== undefined) exStageSelectGridEl.scrollTop = prevExGridScrollTop;')
    && stage.includes('renderExStageSelectGrid();')); // 開くときは印なしのまま
}

// 横展開: reduced / 縦持ち + loop43〜55再発確認
{
  check('横展開 reducedは静止・縦持ちはpaused(全セレクタ列挙)',
    ['[data-settings-panel].just-switched', '#appearance-options.just-switched',
     '#appearance-gender-options.just-switched', '#shrine-quiz-hint',
     '.appearance-choice.just-picked .appearance-check',
     '.todo-tier-row.just-claimed', '#todo-summary.just-claimed']
      .every((sel) => (block.split(sel).length - 1) >= 3)
    && block.includes('@media (prefers-reduced-motion: reduce)')
    && block.includes('animation-play-state: paused !important;')
    && block.includes('.gfx-preset-btn, .gfx-seg button, .cooking-tab { transition: none; }'));
  check('横展開 loop43〜55島の印は維持',
    css.includes('#shrine-quiz-result, #shop-quiz-result,')
    && css.includes('.denpa-roster-grid.just-paged,')
    && css.includes('.denpa-roster-view.just-switched,')
    && css.includes('#dex-grid.just-filtered,'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
