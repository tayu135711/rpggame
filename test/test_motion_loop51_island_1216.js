// test_motion_loop51_island_1216.js — モーション点検ループ51 島系統(2026/12/16)の回帰固定
// 1. 出発前のごはん選択は料理側(loop50)と同じタグなのに再描画で二値だった。
// 2. ボックス/全員の「えらび中」と役割タグは再描画で二値だった。
// 3. そうび変更の「いまのそうび」行は決定/はずす/おまかせで二値だった。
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
const life = read('js/island-life.ts');
const dex = read('js/island-dex.ts');
const at = css.indexOf('/* loop51島:');
const block = at > 0 ? css.slice(at) : '';

// 1. ごはん選択タグ(loop50横展開漏れ)
{
  // 数値プローブ: タグ素の姿勢はアニメーションなし=0ms、料理側は.25秒
  check('1 数値: タグは0msで二値、料理側入りは.25秒だった',
    css.includes('.cooking-next-tag { margin-left: 8px;')
    && css.includes('.cooking-bento.just-selected .cooking-next-tag {\n  animation: field-badge-in .25s ease-out;'));
  check('1 選んだ段/食べない段だけ印を付け既存.25秒入りを使う',
    life.includes("function renderMealSelectModal(justSelectedMeal?: number | 'skip')")
    && life.includes("${i === justSelectedMeal ? ' just-selected' : ''}")
    && life.includes("${justSelectedMeal === 'skip' ? ' just-selected' : ''}")
    && life.includes('renderMealSelectModal(Number(b.dataset.meal));')
    && life.includes("renderMealSelectModal('skip');"));
  check('1 開き直しでは再生せず、選択・在庫・文言は不変',
    life.includes('function openMealSelectModal(): void {\n  renderMealSelectModal();')
    && life.includes('activeIslandMeal = meal; mealSkipNext = false;')
    && life.includes('つぎは食べない'));
}

// 2. えらび中/役割タグ
{
  // 数値プローブ: 両タグ素の姿勢は0ms、右下チェックだけ.2秒ポップ
  check('2 数値: 両タグは0msで二値、チェックは.2秒ポップだった',
    css.includes('.denpa-slot-selected-tag {')
    && css.includes('.denpa-slot-role-tag {')
    && css.includes('animation: denpa-check-pop 0.2s'));
  check('2 選んだ/入れ替えた仲間のタグだけ.25秒で入れる',
    dex.includes('function renderDenpaRosterView(justChangedFighter?: Fighter') // loop54島: ページめくり印の引数追加に追随
    && dex.includes("const justCls = item.f === justChangedFighter ? ' just-changed' : '';")
    && dex.includes('denpa-slot-role-tag party${justCls}')
    && dex.includes('denpa-slot-role-tag box${justCls}')
    && dex.includes('denpa-slot-selected-tag${justCls}')
    && dex.includes('renderDenpaRosterView(entry.f);')
    && dex.includes('renderDenpaRosterView(f);')
    && block.includes('.denpa-slot-selected-tag.just-changed,\n.denpa-slot-role-tag.just-changed,'));
  check('2 タブ切替・開き直しでは再生せず、編成判定は不変',
    (dex.match(/renderDenpaRosterView\(undefined, false, false, true\);/g) || []).length >= 4 // loop57島追随: 同じタブ再描画はスクロール保持引数付きになった(タグの印justChangedFighterは付けないまま)
    && dex.includes('window.togglePartyMembership'));
}

// 3. いまのそうび行
{
  check('3 数値: 装備行は再描画で0msに替わっていた',
    css.includes('.denpa-equip-current-line {')
    && dex.includes('いまのそうび:'));
  check('3 実際に替わった直後だけ印を付け.25秒で入れる',
    dex.includes('window.openEquipManager = function(fighterIdx: number, justChanged = false, justSwitched = false, preserveListScroll = false)') // loop57島: 一覧スクロール保持引数の追加に追随(現在行の印はjustChangedのまま)
    && dex.includes("denpa-equip-current-line${justChanged ? ' just-changed' : ''}")
    && dex.includes('openEquipManager(fighterIdx, true);')
    && dex.includes('openEquipManager(fighterIdx, !!item);')
    && dex.includes('openEquipManager(fighterIdx, autoChanged, false, true);') // loop57島追随: 一覧位置保持の引数追加(印はautoChangedのまま)
    && dex.includes('autoChanged = count > 0;')
    && block.includes('.denpa-equip-current-line.just-changed {\n  animation: field-badge-in .25s ease-out;'));
  // loop55島追随: 部位/試着/メンバー切替は画面の入り(justSwitched)を付ける形に
  // なったが、現在行の印(justChanged)は付けないまま(第2引数はfalse)
  check('3 部位/試着/メンバー切替では現在行を再生せず、装備判定・数値は不変',
    dex.includes('window.selectEquipPart')
    && dex.includes('window.selectEquipPreview')
    && ((dex.match(/openEquipManager\(fighterIdx, false, changed\);/g) || []).length + (dex.match(/openEquipManager\(fighterIdx, false, changed, true\);/g) || []).length) >= 2 // loop57島追随: 試着は一覧位置保持付き(現在行の印は付けないまま)
    && dex.includes('onclick="openEquipManager(${index}, false, ${index !== fighterIdx})"'));
  check('3 reduced静止・縦持ちpaused(新規2・3、1はloop50分を流用)',
    block.includes('.denpa-slot-selected-tag.just-changed,\n  .denpa-slot-role-tag.just-changed,\n  .denpa-equip-current-line.just-changed { animation: none; }')
    && block.includes('body.portrait-orientation-blocked .denpa-slot-selected-tag.just-changed,')
    && block.includes('body.portrait-orientation-blocked .denpa-slot-role-tag.just-changed,')
    && block.includes('body.portrait-orientation-blocked .denpa-equip-current-line.just-changed {')
    && css.includes('body.portrait-orientation-blocked .cooking-bento.just-selected .cooking-next-tag,'));
  // 横展開確認: ループ50の島系統修正は維持(再発なし)
  check('3 横展開: おべんとうタグ・装備中行・記念撮影撮り直しは維持',
    css.includes('.cooking-bento.just-selected .cooking-next-tag')
    && css.includes('.denpa-signature-current.just-changed')
    && css.includes('.feast-photo-img.feast-photo-retake'));
}

console.log(`\n結果: ${pass} passed / ${fail} failed`);
process.exit(fail ? 1 : 0);
