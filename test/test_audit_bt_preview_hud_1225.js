#!/usr/bin/env node
// 周BT: 探索プレビュー・ステージ選択・航行HUDの表示一致(2巡目) (2026/12/26)
//  - イベント(101〜105)の門前警告が表示と同じ相当ステージ基準で
//    平均Lv・仲間不足を伝える(推奨Lv表示と食い違わない)
//  - イベントプレビューの素材到着再撮影は選択画面表示中だけ
//  - 初期選択の項目が一覧の見える範囲へ入る
//  - 試練画面を閉じてステージ選択へ戻ると焦点が下の画面へ移る
//  - 回帰: ジンジャー顔正面の早い撮影時点・未解放/未発見/106の伏せ・
//    航行HUDの未発見表記とステージ17案内
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const main = fs.readFileSync(path.join(root, 'js', 'main.ts'), 'utf8');
const islandStage = fs.readFileSync(path.join(root, 'js', 'island-stage.ts'), 'utf8');
const sailing = fs.readFileSync(path.join(root, 'js', 'sailing.ts'), 'utf8');
const modal = fs.readFileSync(path.join(root, 'js', 'modal-manager.ts'), 'utf8');
const config = fs.readFileSync(path.join(root, 'js', 'config.ts'), 'utf8');
let passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log('  [PASS] ' + name); }
  else { failed++; console.log('  [FAIL] ' + name + (detail ? ' — ' + detail : '')); }
}

// イベント門前警告
check('相当ステージをSTAGE_LEVEL_ALIASから取る',
  main.includes('const prepAliasStageNo = prepStageNo === null ? null')
  && main.includes('STAGE_LEVEL_ALIAS || {})[prepStageNo]'));
check('平均Lv警告がイベント101〜105にも出る',
  main.includes('prepStageNo >= 101 && prepStageNo <= 105')
  && main.includes('getStageLevelInfo(prepStageNo).recommended'));
check('仲間不足が相当ステージ4以上で出る(104含む)',
  main.includes('prepAliasStageNo >= 4')
  && main.includes('prepAliasStageNo <= 11'));
check('編成門番はメイン12〜17のまま(イベントへ断定を広げない)',
  main.includes('prepStageNo >= 12 && prepStageNo <= 17'));
check('推奨Lv表示の数値は変えていない',
  config.includes('17: 90,') && islandStage.includes('`推奨 Lv.${lv.recommended}`'));

// イベント再撮影ガード
check('イベント再撮影は選択画面表示中だけ',
  /selectedEventStage && selectedEventStageNo === stageNo\s*\n\s*&& document\.getElementById\('stage-select-screen'\)\?\.style\.display === 'block'/.test(islandStage));
check('メイン再撮影の表示ガードも残る',
  islandStage.includes("document.getElementById('stage-select-screen')?.style.display === 'block') {\n      selectStage(st, tileEl);"));

// 選択位置
check('選択項目を見える範囲へ入れる関数がある',
  islandStage.includes('function scrollSelectedStageItemIntoView()')
  && islandStage.includes("document.getElementById('stage-list-pane')")
  && islandStage.includes("grid.querySelector('.stage-list-item.selected')"));
check('開いた直後にも寄せる(表示前は測れない)',
  islandStage.includes("stageSelectOpen = true;\n  scrollSelectedStageItemIntoView();"));
check('一覧描画後にも寄せる(タブ切替)',
  (islandStage.match(/scrollSelectedStageItemIntoView\(\);/g) || []).length >= 3);

// 焦点戻し
check('下に画面がある閉じ方では焦点を下の入れ物へ移す',
  modal.includes('const underScreen = topmostVisibleFocusScope();')
  && modal.includes('focusScopeContainer(underScreen);'));
check('下が無ければ従来どおり焦点を外す',
  modal.includes('if (active && scope.contains(active)) active.blur();'));

// 回帰: プレビュー伏せ・ジンジャー・航行HUD
check('ジンジャーは顔が正面の早い時点で撮る(0.36秒)',
  islandStage.includes("ud.foodMonsterKey === 'gingerbreadMan'")
  && islandStage.includes('isGinger ? 6 : 10'));
check('未解放・未発見・106ではジオラマとボス札を伏せる',
  islandStage.includes('st.unlocked && !sailDiscoveryBlocked ? getStagePreviewDioramaUrl(st.no) : null')
  && islandStage.includes('renderStagePreviewBossPlate(stageNo, unlocked && stageNo !== 106)'));
check('ボス名札と単独ボス無しステージ10の扱いは現状維持(判断待ち)',
  islandStage.includes("el.textContent = '試練：証をささげて、強くなったボスたちに挑む'"));
check('航行HUDの目的は未発見を「？？？の島（ステージN）」で伏せる',
  sailing.includes('`？？？の島（ステージ${port.stageNo}）`'));
check('ステージ17が目的のとき島へ戻る案内が出る',
  sailing.includes('function sailIslandObjectiveLabel()')
  && sailing.includes('sailIsStageUnlocked(17) && !cleared17'));
check('未解放ステージ・試練・イベントのタブは解放まで出さない',
  islandStage.includes('if (!st.unlocked) return;')
  && islandStage.includes("exTab.style.display = flags.exStages && exUnlocked ? '' : 'none'"));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
