#!/usr/bin/env node
// 周DQ: 探索プレビュー・ステージ選択・航行HUD 状態遷移3巡目 (2026/12/26)
//  - ステージ選択/試練選択/イベント選択の畳み処理が共通入口
//    resetTransientStateForSaveReplacement に無く、セーブ置き換え
//    (競合控え復元・ファイル読み込み・はじめから・つづきから)の後も
//    置き換え前の選択・タブ・プレビュー(ボスの姿・名前札・敵名)・
//    出発確定印が残っていた。開き直しで描き直される分は隠れていたが、
//    隠れた画面のDOMと選択状態そのものは置き換え後の冒険へ漏れていた
//  - 出発ボタンだけ周CNのガード(選択画面表示中だけ・会話/確認中は
//    受け付けない)が無く、閉じた後や見送り会話中の焦点連打で
//    置き換え前の選択のまま出発処理が走り得た(タイル選択も同じ)
//  - ボス素材待ちの再撮影タイマーが置き換えを跨いで残り、置き換え後に
//    開き直した選択画面を置き換え前のステージへ選び直し得た
//  - 回帰: 未解放/未発見の一覧非表示・ジオラマ/ボス札の伏せ・
//    航行HUDの？？？表記・ワープはクリア済みのみ(従来どおり)
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const islandStage = fs.readFileSync(path.join(root, 'js', 'island-stage.ts'), 'utf8');
const save = fs.readFileSync(path.join(root, 'js', 'save.ts'), 'utf8');
const sailing = fs.readFileSync(path.join(root, 'js', 'sailing.ts'), 'utf8');
let passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log('  [PASS] ' + name); }
  else { failed++; console.log('  [FAIL] ' + name + (detail ? ' — ' + detail : '')); }
}
function fnBody(src, marker, len = 4000) {
  const i = src.indexOf(marker);
  return i < 0 ? '' : src.slice(i, i + len);
}

// 畳み処理の定義と共通入口への配線
const reset = fnBody(islandStage, 'function resetStageSelectStateForSaveRestore', 6000);
check('選択画面の畳み処理が定義される', reset.length > 0);
check('畳み処理がwindowへ公開される',
  islandStage.includes('(window as any).resetStageSelectStateForSaveRestore = resetStageSelectStateForSaveRestore;'));
const helper = fnBody(save, 'function resetTransientStateForSaveReplacement', 12000);
check('共通入口から選択画面の畳みが呼ばれる',
  helper.includes('resetStageSelectStateForSaveRestore'));

// 畳みの中身: 画面・選択・タブ・出発印・プレビューDOM
check('ステージ選択と試練選択の両画面を閉じる',
  reset.includes('stageSelectOpen = false') && reset.includes('exStageSelectOpen = false')
  && reset.includes("stageSelectScreenEl.style.display = 'none'")
  && reset.includes("exStageSelectScreenEl.style.display = 'none'"));
check('選択(メイン/イベント/試練)と初期選択指定を捨てる',
  reset.includes('selectedStage = null')
  && reset.includes('selectedEventStage = false')
  && reset.includes('selectedEventStageNo = null')
  && reset.includes('selectedExIdx = null')
  && reset.includes('stageSelectPreselectNo = null'));
check('タブをメインへ戻し出発確定印を解く',
  reset.includes("stageSelectTab = 'main'")
  && reset.includes('stageDepartureLaunchInProgress = false'));
check('プレビュー(名前・ボス札・敵名・ジオラマ)を空にする',
  reset.includes("'stage-detail-name'")
  && reset.includes("'stage-detail-boss-name'")
  && reset.includes("'stage-preview-enemy-list'")
  && reset.includes('stage-detail-scene-preview')
  && reset.includes("removeProperty('--stage-diorama')"));
check('一覧グリッド(旧解放状態のタイル)を空にする',
  reset.includes("stageSelectGridEl.innerHTML = ''")
  && reset.includes("exStageSelectGridEl.innerHTML = ''"));
check('設定モーダル等を巻き添えで閉じない(closeAllVisibleOverlaysを呼ばない)',
  !reset.includes('closeAllVisibleOverlays'));
check('隠れた選択画面の中に焦点を残さない',
  reset.includes('document.activeElement') && reset.includes('.blur()'));

// ボス素材待ち再撮影タイマーは置き換えを跨がない
const retry = fnBody(islandStage, 'function scheduleStagePreviewBossRetry', 900);
check('再撮影タイマーが置き換え世代を見る',
  retry.includes('stageSelectSaveEpoch'));
check('畳みで世代を進め素材待ち印を捨てる',
  reset.includes('stageSelectSaveEpoch++')
  && reset.includes('__stagePreviewBossPending'));

// 出発ボタンとタイル選択のガード(周CNの横展開漏れ)
const depart = fnBody(islandStage, 'btnDepart.addEventListener', 600);
check('出発は選択画面表示中だけ・会話/確認中は受け付けない',
  depart.includes('if (!stageSelectOpen || isSelectScreenActionBlocked()) return;'));
check('メインのタイル選択は会話/確認中は受け付けない',
  islandStage.includes("item.addEventListener('click', () => {\n      if (!stageSelectOpen || isSelectScreenActionBlocked()) return;"));
check('イベントカード選択は会話/確認中は受け付けない',
  islandStage.includes("card.addEventListener('click', () => {\n      if (!stageSelectOpen || isSelectScreenActionBlocked()) return;"));
check('試練タイル選択は会話/確認中は受け付けない',
  islandStage.includes("tile.addEventListener('click', () => {\n      if (!exStageSelectOpen || isSelectScreenActionBlocked()) return;"));

// 回帰: 伏せ・非表示・HUD・ワープ(従来どおり)
check('未解放・未発見ステージは一覧に出さない(従来どおり)',
  islandStage.includes('if (!st.unlocked) return;')
  && islandStage.includes('if (discoveryBlocked) return;'));
check('未解放・未発見・106ではジオラマとボス札を伏せる(従来どおり)',
  islandStage.includes('st.unlocked && !sailDiscoveryBlocked ? getStagePreviewDioramaUrl(st.no) : null')
  && islandStage.includes('renderStagePreviewBossPlate(stageNo, unlocked && stageNo !== 106)')
  && islandStage.includes('renderStagePreviewBossPlate(st.no, !!st.unlocked && !sailDiscoveryBlocked)'));
check('ジオラマキャッシュキーは姿/シルエットで分ける(置き換え後も未クリアへ実姿を出さない)',
  islandStage.includes("`${stageNo}:${revealBoss ? 'real' : 'silhouette'}`"));
check('航行HUDの目的は未発見を「？？？の島（ステージN）」で伏せる(従来どおり)',
  sailing.includes('`？？？の島（ステージ${port.stageNo}）`'));
check('航行の行き先は置き換えで畳まれる(周DL回帰)',
  helper.includes('resetSailingStateForSaveRestore'));
check('ワープはクリア済みのみ(従来どおり)',
  sailing.includes('ワープの条件はそのステージをクリア済みのみ'));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
