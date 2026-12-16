// test_motion_loop57_island_1216.js — モーション点検ループ57 島系統(2026/12/16)の回帰固定
// 1. 編成一覧のスクロール容器は再生成のため、選択・入れ替え・ステータス復帰で先頭へ戻っていた。
// 2. 装備一覧も再生成のため、試着・決定・おまかせで先頭へ戻っていた。
// 3. 料理の段替えは一覧要素を使い回すため、前段のスクロール位置が残り先頭が隠れていた。
// 4. 飾り付けの手順ステップ・配置可否・選択時ボタンが二値で替わっていた。
// 5. 冷蔵庫の歩行と図鑑ビューアの待機モーションが reduced-motion でも動き続けていた。
// 6. 一覧再描画で冷蔵庫の歩行位相が0へ戻り、全員が跳んでいた。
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
const life = read('js/island-life.ts');
const deco = read('js/island-decoration.ts');
const at = css.indexOf('/* loop57島:');
const block = at > 0 ? css.slice(at) : '';

// 1. 編成一覧スクロール保持(数値: 旧300px→新ノード0pxだった跳びをなくす)
{
  check('1 数値: 再生成容器の旧位置を控えて新容器へ戻す(跳び300px→0px)',
    dex.includes("const prevRosterScrollTop = (justChangedFighter || preserveScroll)")
    && dex.includes("? (el.querySelector('.denpa-roster-scroll') as HTMLElement | null)?.scrollTop || 0 : 0;")
    && dex.includes('if (rosterScrollEl) rosterScrollEl.scrollTop = prevRosterScrollTop; // loop57島'));
  check('1 選択・入れ替えと同タブ再描画だけ保ち、開く・タブ・ページでは保たない',
    dex.includes('preserveScroll = false')
    && (dex.match(/renderDenpaRosterView\(undefined, false, false, true\);/g) || []).length >= 4
    && dex.includes('renderDenpaRosterView(undefined, denpaRosterPage !== prevPage);') // ページめくりは先頭のまま
    && dex.includes('renderDenpaRosterView(undefined, false, justSwitched);')); // タブ切替は先頭のまま
}

// 2. 装備一覧スクロール保持(数値: 旧240px→0pxだった跳びをなくす)
{
  check('2 数値: 再生成一覧の旧位置を控えて新一覧へ戻す(跳び240px→0px)',
    dex.includes("const prevEquipListScrollTop = (justChanged || preserveListScroll)")
    && dex.includes("? (el.querySelector('.denpa-equip-item-list') as HTMLElement | null)?.scrollTop || 0 : 0;")
    && dex.includes('if (equipListEl) equipListEl.scrollTop = prevEquipListScrollTop; // loop57島'));
  check('2 試着・決定・おまかせだけ保ち、開く・メンバー/部位切替では保たない',
    dex.includes('openEquipManager(fighterIdx, false, changed, true); // loop57島: 試着で一覧位置を保つ')
    && dex.includes('openEquipManager(fighterIdx, autoChanged, false, true);')
    && dex.includes('onclick="openEquipManager(${index}, false, ${index !== fighterIdx})"') // メンバー切替は先頭
    && dex.includes('openEquipManager(fighterIdx, false, changed);\n};')); // 部位切替は先頭
}

// 3. 料理段替えスクロール(数値: 前段400px→clamp後200px開始だったのを0px開始に)
{
  const stepped = life.split('function markCookingListStepped')[1].split('\n}')[0];
  check('3 数値: 段替えのたび一覧を先頭(0px)から出す',
    stepped.includes('list.scrollTop = 0;')
    && (life.match(/^  markCookingListStepped\(list\);/gm) || []).length === 4);
  check('3 おべんとう選択の位置保持(loop56)は段替えでないため不変',
    life.includes('if (justSelectedBentoIndex !== undefined) list.scrollTop = prevCookingScrollTop;')
    && !life.includes('renderCookingModal(Number(b.dataset.bento), true)'));
}

// 4. 飾り付け二値切替(数値: 0ms→ステップ/可否.14秒遷移・ボタン.18秒入り)
{
  check('4 数値: ステップと可否バッジは.14秒遷移、ボタン入りは.18秒',
    block.includes('.decoration-step {')
    && block.includes('transition: background .14s ease, color .14s ease, border-color .14s ease, opacity .14s ease;')
    && block.includes('.decoration-placement-validity {')
    && block.includes('.decoration-editor-actions .btn.decoration-action-just-shown {')
    && block.includes('animation: field-badge-in .18s ease-out;'));
  check('4 ボタンは隠れていた状態から出るときだけ印を付ける',
    deco.includes('const wasHidden = btn.style.display === \'none\';')
    && deco.includes("if (show && wasHidden) { void btn.offsetWidth; btn.classList.add('decoration-action-just-shown'); }")
    && deco.includes('setDecorationActionBtn(moveBtn, showSelectionActions);')
    && deco.includes('setDecorationActionBtn(pickBtn, !placementActive);'));
}

// 5. reduced-motion漏れ(数値: fridge仮想時計+1.0秒/秒→0、viewer自動回転0.36rad/秒→0)
{
  check('5 冷蔵庫はreducedで仮想時計を止め、選択リングは目標値(0/0.95)へ即時反映',
    dex.includes('let boxFridgeReducedMotion = false;')
    && dex.includes('|| boxFridgeReducedMotion)')
    && dex.includes('if (boxFridgeReducedMotion) actor.ringOpacity = ringTarget;'));
  check('5 ビューアはreducedで待機時計と自動回転を止め、押したアクションだけ進める',
    dex.includes('let _viewerReducedMotion = false;')
    && dex.includes("|| (_viewerReducedMotion && _viewerAction === 'idle'))")
    && dex.includes('if (_viewerAutoRotate && !_isDragging && !_viewerReducedMotion) {')
    && dex.includes('delete (_viewerModelWrapper as any).userData.viewerBlendFrom;'));
}

// 6. 冷蔵庫位相の再描画跳び(数値: 仮想秒10→0で歩行位相が跳んでいたのを保持)
{
  check('6 一覧再描画でも保持仮想秒を渡し、歩行位相を0へ戻さない',
    dex.includes('if (fridgeCanvas) initBoxFridgeScene(fridgeCanvas, boxFridgeVirtualSec);')
    && dex.includes('boxFridgeVirtualSec = restoreVirtualSec ?? 0;'));
}

// 横展開: reduced / 縦持ち + loop43〜56再発確認
{
  check('横展開 reducedは静止・縦持ちはpaused(loop57セレクタ列挙)',
    block.includes('@media (prefers-reduced-motion: reduce)')
    && block.includes('.decoration-step, .decoration-placement-validity { transition: none; }')
    && block.includes('.decoration-editor-actions .btn.decoration-action-just-shown { animation: none; }')
    && block.includes('body.portrait-orientation-blocked .decoration-editor-actions .btn.decoration-action-just-shown {')
    && block.includes('animation-play-state: paused !important;'));
  check('横展開 loop43〜56島の印は維持',
    css.includes('#shrine-quiz-result, #shop-quiz-result,')
    && css.includes('.denpa-roster-grid.just-paged,')
    && css.includes('.denpa-roster-view.just-switched,')
    && css.includes('#dex-grid.just-filtered,')
    && css.includes('[data-settings-panel].just-switched,')
    && css.includes('.todo-tier-row.just-claimed,'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
