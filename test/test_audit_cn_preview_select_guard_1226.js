#!/usr/bin/env node
// 周CN: 探索プレビュー・ステージ選択・航行HUD 2巡目 (2026/12/26)
//  - プレビュージオラマのキャッシュが selectStage 関数内のローカルで
//    毎回作り直され、選択のたびに3D撮影(WebGL生成/破棄)が走っていた
//  - 見送り会話中(初回出発は選択画面が開いたまま会話が出る)や確認
//    ダイアログ表示中に、裏の選択画面ボタン(船で出航/島にもどる/
//    タブ/試練入口)が押せて、会話完了後の出発と二重遷移になっていた
//  - 閉じた画面のボタンが焦点連打で再発火する経路(周BIの横展開漏れ)
//  - 回帰: ボス札/シルエット伏せ・航行HUDの？？？・ワープはクリア済みのみ
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const islandStage = fs.readFileSync(path.join(root, 'js', 'island-stage.ts'), 'utf8');
const sailing = fs.readFileSync(path.join(root, 'js', 'sailing.ts'), 'utf8');
let passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log('  [PASS] ' + name); }
  else { failed++; console.log('  [FAIL] ' + name + (detail ? ' — ' + detail : '')); }
}
function handlerBody(src, marker, len = 700) {
  const i = src.indexOf(marker);
  return i < 0 ? '' : src.slice(i, i + len);
}

// ジオラマキャッシュはモジュールスコープ(選択のたびに作り直さない)
const cacheDecl = islandStage.indexOf('const stageDioramaUrlCache');
const selectStageAt = islandStage.indexOf('function selectStage(');
check('ジオラマキャッシュがselectStageの外で宣言される',
  cacheDecl >= 0 && selectStageAt >= 0 && cacheDecl < selectStageAt,
  `cacheDecl=${cacheDecl} selectStage=${selectStageAt}`);
check('キャッシュ宣言は1つだけ',
  (islandStage.match(/const stageDioramaUrlCache/g) || []).length === 1);
check('素材未着の仮姿はキャッシュに固定しない(従来どおり)',
  islandStage.includes('if (!hasAssetFallback) stageDioramaUrlCache[cacheKey] = dataUrl;'));
check('キャッシュキーは姿/シルエットで分ける(従来どおり)',
  islandStage.includes("`${stageNo}:${revealBoss ? 'real' : 'silhouette'}`"));

// 会話・確認表示中は裏の選択画面を操作しない共通ガード
check('共通ガード関数がある(会話/確認)',
  islandStage.includes('function isSelectScreenActionBlocked()')
  && handlerBody(islandStage, 'function isSelectScreenActionBlocked()', 400).includes('dialogueOpen')
  && handlerBody(islandStage, 'function isSelectScreenActionBlocked()', 400).includes('confirmDialogOpen'));

const sailDepart = handlerBody(islandStage, 'btnSailDepartEl.addEventListener');
check('船で出航は選択画面表示中だけ・会話/確認中は出航しない',
  sailDepart.includes('stageSelectOpen') && sailDepart.includes('isSelectScreenActionBlocked()'),
  '見送り会話中に船で出航すると会話完了後の出発と二重遷移になる');

const exitBtn = handlerBody(islandStage, 'btnStageSelectExit.addEventListener', 400);
check('島にもどるは選択画面表示中だけ・会話/確認中は閉じない',
  exitBtn.includes('stageSelectOpen') && exitBtn.includes('isSelectScreenActionBlocked()'));

for (const [name, marker] of [
  ['メインタブ', 'tabStageMainEl.addEventListener'],
  ['試練タブ', 'tabStageExEl.addEventListener'],
  ['イベントタブ', 'tabStageEventEl.addEventListener'],
]) {
  const body = handlerBody(islandStage, marker, 500);
  check(`${name}は選択画面表示中だけ・会話/確認中は切り替えない`,
    body.includes('stageSelectOpen') && body.includes('isSelectScreenActionBlocked()'));
}

const exOpen = handlerBody(islandStage, 'btnOpenExStageSelect.addEventListener', 400);
check('試練への近道は選択画面表示中だけ・会話/確認中は開かない',
  exOpen.includes('stageSelectOpen') && exOpen.includes('isSelectScreenActionBlocked()'));
const exExit = handlerBody(islandStage, 'btnExStageSelectExit.addEventListener', 400);
check('試練画面のもどるは試練画面表示中だけ・会話/確認中は閉じない',
  exExit.includes('exStageSelectOpen') && exExit.includes('isSelectScreenActionBlocked()'));
const exAction = handlerBody(islandStage, 'btnExStageAction.addEventListener', 700);
check('試練のいどむ/解放は会話/確認中は受け付けない(周BI回帰含む)',
  exAction.includes('if (!exStageSelectOpen) return;')
  && exAction.includes('isSelectScreenActionBlocked()'));

// Esc/X は会話表示中も後ろの選択画面を閉じない(確認中は周Bで対応済み)
const escAt = islandStage.lastIndexOf("if (key !== 'escape' && key !== 'x') return;");
const escBlock = escAt >= 0 ? islandStage.slice(escAt, escAt + 700) : '';
check('Esc/Xが会話・確認表示中は選択画面を閉じない',
  escBlock.includes('isSelectScreenActionBlocked()'),
  '見送り会話中にEscで閉じると島表示のまま出発演出が始まる');

// 回帰: プレビュー伏せ・HUD表記・ワープ条件・試練の未解放名伏せ
check('未解放・未発見・106ではジオラマとボス札を伏せる(従来どおり)',
  islandStage.includes('st.unlocked && !sailDiscoveryBlocked ? getStagePreviewDioramaUrl(st.no) : null')
  && islandStage.includes('renderStagePreviewBossPlate(stageNo, unlocked && stageNo !== 106)'));
check('航行HUDの目的は未発見を「？？？の島（ステージN）」で伏せる(従来どおり)',
  sailing.includes('`？？？の島（ステージ${port.stageNo}）`'));
check('ワープはクリア済みのみ(従来どおり)',
  sailing.includes('ワープの条件はそのステージをクリア済みのみ'));
check('試練の未解放タイルは名前を伏せる(従来どおり)',
  islandStage.includes("st.unlocked ? ex.name : '？？？'"));
check('未解放ステージは一覧に出さない(従来どおり)',
  islandStage.includes('if (!st.unlocked) return;')
  && islandStage.includes('if (discoveryBlocked) return;'));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
