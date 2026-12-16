// test_motion_loop54_island_1216.js — モーション点検ループ54 島系統(2026/12/16)の回帰固定
// 1. ボックスのページめくりは格子15枠が二値で替わっていた。
// 2. レベルアップ連続表示は同一フレームの閉→開で2人目以降が二値だった。
// 3. 試練の解放はタイル・証の数・進捗が二値で替わっていた。
// 4. プレゼント成功は育成行と鮮度の印が二値で替わっていた。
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
const dex = read('js/island-dex.ts');
const stage = read('js/island-stage.ts');
const at = css.indexOf('/* loop54島:');
const block = at > 0 ? css.slice(at) : '';

// 1. ボックスのページめくり
{
  check('1 数値: 素の格子は0msで二値、入りは.18秒',
    block.includes('.denpa-roster-grid.just-paged,')
    && block.includes('animation: field-badge-in .18s ease-out;'));
  check('1 実際に替わったときだけ印を付け、端で同じページなら外す',
    dex.includes('function renderDenpaRosterView(justChangedFighter?: Fighter, justPaged = false, justSwitched = false, preserveScroll = false)') // loop57島: スクロール保持引数の追加に追随(ページ印はjustPagedのまま)
    && dex.includes("denpa-roster-grid${justPaged ? ' just-paged' : ''}")
    && dex.includes('renderDenpaRosterView(undefined, denpaRosterPage !== prevPage);')
    && dex.includes("document.querySelector('.denpa-roster-grid.just-paged')?.classList.remove('just-paged');"));
  check('1 開く・タブ切替では再生せず、編成判定は不変',
    (dex.match(/renderDenpaRosterView\(undefined, false, false, true\);/g) || []).length >= 4 // loop57島追随: 同じタブ再描画はスクロール保持引数付きになった(ページ印は付けないまま)
    && dex.includes('denpaRosterPage = 0;'));
}

// 2. レベルアップ連続表示のページ替え
{
  check('2 数値: 同一フレーム閉→開で2人目以降は0ms、入りは.18秒',
    block.includes('.denpa-status-box.just-paged {')
    && dex.includes('showDenpaLevelUpSequence(results, index + 1, onDone);'));
  check('2 ページ替えのときだけ印を付け、初回・確認では付けない',
    dex.includes("elBox.classList.remove('just-paged');")
    && dex.includes('if ((options.pageIndex ?? 0) > 0) {')
    && dex.includes("elBox.classList.add('just-paged');"));
}

// 3. 試練の解放
{
  check('3 数値: 素のタイルは0msで二値、入りは.25秒',
    block.includes('.stage-tile.just-unlocked,')
    && block.includes('animation: field-badge-in .25s ease-out;'));
  check('3 解放したタイル・証・進捗だけ印を付ける',
    stage.includes('function renderExStageSelectGrid(justUnlockedIdx?: number)')
    && stage.includes("(i === justUnlockedIdx ? ' just-unlocked' : '')")
    && stage.includes('renderExStageSelectGrid(selectedExIdx);')
    && stage.includes('updateExStageSelectProofUI(true);')
    && stage.includes('updateExStageSelectProgressUI(true);'));
  check('3 開く・復元時では再生せず、解放判定は不変',
    stage.includes('renderExStageSelectGrid();')
    && stage.includes('updateExStageSelectProofUI();')
    && stage.includes('updateExStageSelectProgressUI();')
    && stage.includes('if (typeof unlockExStage === \'function\') unlockExStage(selectedExIdx);'));
}

// 4. プレゼント成功
{
  check('4 数値: 素の育成行・鮮度の印は0msで二値、入りは.25秒',
    block.includes('#denpa-present-growth-line.just-presented,')
    && block.includes('.denpa-freshness-box-pill.just-presented {'));
  check('4 成功した直後だけ印を付け、開くときは前回の印を外す',
    dex.includes("growthLineEl.classList.add('just-presented');")
    && dex.includes("freshPill.classList.add('just-presented');")
    && dex.includes("document.getElementById('denpa-present-growth-line')?.classList.remove('just-presented');")
    && dex.includes("freshPill?.classList.remove('just-presented');"));
  check('4 失敗時は育成行の再描画だけで印を付けない',
    dex.includes('refreshDenpaPresentCounts();\n            }'));
}

// 横展開: reduced / 縦持ち + loop53再発確認
{
  check('横展開 reducedは静止・縦持ちはpaused(全セレクタ列挙)',
    ['.denpa-roster-grid.just-paged', '.denpa-status-box.just-paged',
     '.stage-tile.just-unlocked', '#ex-stage-select-proof-count.just-unlocked',
     '#ex-stage-select-progress.just-unlocked',
     '#denpa-present-growth-line.just-presented',
     '.denpa-freshness-box-pill.just-presented']
      .every((sel) => (block.split(sel).length - 1) >= 3)
    && block.includes('@media (prefers-reduced-motion: reduce)')
    && block.includes('animation-play-state: paused !important;'));
  check('横展開 loop53島の印は維持',
    css.includes('#dex-grid.just-filtered,')
    && css.includes('.dexstand-track-btn.just-changed'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
