/*
  周BP: 島デコ・家具・着せ替えの状態遷移と終了後復帰
  - 家具カード/動かす/まわすをEnterで選んだ押下が、そのまま配置確定に
    化けない(配置開始時点で決定キーの押下済み状態を引き継ぐ)
  - 撤去確認を開いたままデコを終えたら確認も閉じ、終了後に家具が
    かたづけられない(確認にidを付け、終了時にその確認だけ閉じる)
  - ピッカー/配置/終了後に隠れたボタンへ焦点が残っても、Enter再押しで
    配置が始まり直したり選択が消えたりしない(操作側の状態ガード+焦点解除)
  - 常時ボタン2つ・undoボタンなし・家具99上限・ボーナス表示は回帰確認
  - 着せ替えは島では名前欄を出さず、確定でプレビューを止めて閉じる
  実行方法: node test/test_audit_bp_deco_dress_1225.js
*/
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const deco = read('js/island-decoration.ts');
const shop = read('js/island-shop.ts');
const appearance = read('js/appearance-chooser.ts');
const html = read('index.html');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
function slice(src, start, end) {
  const i = src.indexOf(start);
  if (i < 0) return '';
  const j = end ? src.indexOf(end, i + start.length) : -1;
  return src.slice(i, j < 0 ? undefined : j);
}

console.log('\n[配置開始の入力残留]');
const start = slice(deco, 'function startDecorationPlacement', 'function teardownDecorationPlacement');
check('配置開始時に決定キーの押下済み状態を引き継ぐ(開いたEnterで即確定しない)',
  start.includes("decorationInteractKeyWasDown = !!(typeof keys !== 'undefined' && keys && (keys['z'] || keys['enter'] || keys[' ']));"));
const proximity = slice(deco, 'function updateDecorationProximity', 'window.updateDecorationProximity');
check('配置確定は決定キーの押し直し(エッジ)でのみ起きる',
  proximity.includes('if (interactDown && !decorationInteractKeyWasDown && decorationPlacementValid) confirmDecorationPlacement();'));

console.log('\n[撤去確認とデコ終了]');
const removeSlot = slice(deco, 'function openDecorationRemoveConfirm', 'function getFreeDecorationPlacementIssue');
const removeFree = slice(deco, 'function openDecorationFreeRemoveConfirm', '/**\n * セーブデータのロード後');
check('スポット撤去確認にidがある', removeSlot.includes("id: 'decoration-remove',"));
check('じゆう配置撤去確認にidがある', removeFree.includes("id: 'decoration-free-remove',"));
const setMode = slice(deco, 'function setDecorationMode', '/**\n * セーブデータのロード後');
check('デコ終了で撤去確認だけを閉じる(他の確認は閉じない)',
  setMode.includes("closeConfirmDialog('decoration-remove')")
  && setMode.includes("closeConfirmDialog('decoration-free-remove')")
  && !setMode.includes('closeConfirmDialog();'));
check('デコ終了で隠れる画面の中の焦点を外す',
  setMode.includes("'decoration-editor-toolbar', 'decoration-picker-panel', 'decoration-rotate-panel'")
  && setMode.includes('.blur()'));

console.log('\n[隠れたボタンの再押しガード]');
check('家具をえらぶは配置中・ピッカー表示中・終了後に効かない',
  deco.includes('if (!decorationModeActive || decorationPlacementActive || decorationPickerOpen) return;\n  openDecorationPicker();'));
const moveBtn = slice(deco, 'if (btnDecorationEditorMove)', 'const btnDecorationEditorRotate');
check('動かすは配置中・ピッカー表示中・終了後に効かない',
  moveBtn.includes('if (!decorationModeActive || decorationPlacementActive || decorationPickerOpen) return;'));
const rotateBtn = slice(deco, 'if (btnDecorationEditorRotate)', 'if (btnDecorationEditorRemove)');
check('まわすは配置中・ピッカー表示中・終了後に効かない',
  rotateBtn.includes('if (!decorationModeActive || decorationPlacementActive || decorationPickerOpen) return;'));
const removeBtn = slice(deco, 'if (btnDecorationEditorRemove)', 'const btnDecorationEditorDeselect');
check('しまうは配置中・ピッカー表示中・終了後に効かない',
  removeBtn.includes('if (!decorationModeActive || decorationPlacementActive || decorationPickerOpen) return;'));
const card = slice(deco, 'function createDecorationPickerCard', 'function renderDecorationPickerList');
check('家具カードはピッカーを閉じた後の再押しで配置を始まり直さない',
  card.includes('if (!decorationModeActive || !decorationPickerOpen || decorationPlacementActive) return;'));

console.log('\n[回帰: 常時ボタン・99上限・ボーナス]');
check('常時ボタンは「家具をえらぶ」「おわる」の2つでundoボタンはない',
  html.includes('id="btn-decoration-editor-pick">家具をえらぶ</button>')
  && html.includes('id="btn-decoration-editor-close">おわる</button>')
  && !html.includes('btn-decoration-editor-undo'));
check('家具購入99上限は表示と購入側で同じ判定(在庫数・配置済みを除く)',
  shop.includes('shopPurchaseCapNote(owned, 1)')
  && shop.includes('shopPurchaseCapNote(decorationInventory[itemKey] || 0, 1)'));
check('家具ボーナス表示と実判定は同じ計算(種類ごと1回・上限つき)',
  deco.includes('function computeDecorationBonuses')
  && deco.includes('const desired = computeDecorationBonuses();')
  && deco.includes('getDecorationBonusSummaryText()'));

console.log('\n[着せ替え終了後復帰]');
check('島での着せ替えでは名前欄を出さない',
  appearance.includes('if (nameGroupEl) nameGroupEl.hidden = !!opts?.fromIsland;'));
check('確定でプレビューを止めてモーダルを閉じ、完了を1回だけ呼ぶ',
  appearance.includes('appearanceStopPreview();')
  && appearance.includes('const done = appearancePendingDone;\n    appearancePendingDone = null;'));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
