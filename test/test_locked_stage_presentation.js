// 未解放ステージの見せ方 (2026/12/06 実機指摘):
// ・未解放カードは敵名を出さず、目的1行と解放条件だけにする
// ・詳細の敵欄は「？？？」だけにし、カード側と食い違わせない
// ・敵編成プレビューは暗転＋大きな鍵でロックらしく見せる
// ・解放済み・発見済みの表示は従来どおりにする
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const stage = fs.readFileSync(path.join(root, 'js/island-stage.ts'), 'utf8');
const css = fs.readFileSync(path.join(root, 'css/style.css'), 'utf8');
const config = fs.readFileSync(path.join(root, 'js/config.ts'), 'utf8');

let passed = 0;
let failed = 0;
function check(name, ok, detail = '') {
  if (ok) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.log(`  ✗ ${name}${detail ? ` (${detail})` : ''}`);
  }
}

console.log('--- イベントカード ---');
check('未解放カードは？？？と解放条件だけを出す(実名・目的文も伏せる)',
  stage.includes('<div class="stage-item-text">？？？</div><small>🔒 ${getEventStageUnlockHint(event.no)}</small>'));
check('未解放カードに敵名を出さない',
  !stage.includes('出現: ${event.enemies}'));
check('解放済みカードは目的1行だけにする(敵名は詳細で出す)',
  stage.includes('<small>${event.desc}</small>') && !stage.includes('<small>${event.enemies}</small>'));
check('曜日で閉まっているカードは短い休み表示にする',
  stage.includes('🌙 きょうはお休み・つぎは${getEventNextOpenLabel(event.no)}'));

console.log('--- イベント詳細 ---');
const directStart = stage.indexOf('function selectDirectEventStage(');
const directEnd = stage.indexOf('/**\n * ステージをクリア済みかどうか', directStart);
const direct = stage.slice(directStart, directEnd);
check('イベント詳細はプレビュー前に解放状態を判定する',
  direct.indexOf('const unlocked = isEventStageUnlocked(stageNo);') < direct.indexOf("const scenePreview = document.getElementById('stage-detail-scene-preview');"));
check('未解放プレビューは鍵と？？？表示になる',
  direct.includes("'<span>🔒 ？？？</span>'") && direct.includes("previewHero?.classList.toggle('stage-preview-locked', !unlocked)"));
check('未解放の敵名欄は？？？だけになる',
  direct.includes("setText('stage-detail-monsterlv', !unlocked ? '？？？'"));
check('推奨Lvは相当ステージ番号ではなく実レベル帯で出す',
  direct.includes('getStageLevelInfo(stageNo)')
  && direct.includes('`イベント / 推奨 Lv.${levelInfo.recommended}〜`')
  && direct.includes('`登場モンスター： Lv.${levelInfo.minLv}〜${levelInfo.maxLv}`')
  && !direct.includes('推奨 Lv.9〜') && !direct.includes('推奨 Lv.11〜')
  && !direct.includes('推奨 Lv.8〜') && !direct.includes('推奨 Lv.12〜'));
check('オアシス(99)の表示は残っていない (2026/12/07 削除)',
  !stage.includes('getStageLevelInfo(99)') && !stage.includes('stage-item-text">実りのオアシス'));
check('未解放の敵欄とマップ名は？？？だけになる',
  direct.includes("mapLabelEl.textContent = unlocked ? (names[stageNo] ?? '探索マップ') : '？？？'")
  && direct.includes("'<span class=\"stage-preview-enemy-locked\">？？？</span>'"));
check('解放済みイベントは敵チップを出す',
  direct.includes("(monsterLabels[stageNo] ?? '').split(' / ')") && direct.includes('stage-preview-enemy-chip'));
check('未解放の解放条件説明は長文を付けない',
  !direct.includes('条件を満たすとイベントタブから出発できるようになります'));
check('未解放ではジオラマを生成しない (暗転でもシルエットが読めるため)',
  direct.includes('const diorama = unlocked && stageNo !== 106 && typeof (window as any).getStagePreviewDioramaUrl'));
check('未解放では推奨Lvの数値を出さない',
  direct.includes("!unlocked ? 'イベント / ？？？' : stageNo === 106 ? 'イベント / 戦闘なし' : levelInfo"));
// 2026/12/25追随(周Y): 目的1行にはボス名が入っており、カードの？？？と
// 食い違っていた。未解放の説明はメイン詳細と同じく解放条件だけにする。
check('未解放の説明は解放条件だけにする(目的文・ボス名を出さない)',
  !direct.includes('const purposes: Record<number, string>')
  && direct.includes('unlocked')
  && direct.includes('`🔒 ${getEventStageUnlockHint(stageNo)}`'));

console.log('--- イベントのレベル帯 ---');
{
  const base1 = Number(config.match(/CAPTURE_LEVEL_BASE_STAGE1\s*=\s*(\d+)/)?.[1]);
  const per = Number(config.match(/CAPTURE_LEVEL_PER_STAGE\s*=\s*(\d+)/)?.[1]);
  const bonus = Number(config.match(/CAPTURE_LEVEL_BOSS_BONUS\s*=\s*(\d+)/)?.[1]);
  const alias = { 101: 9, 102: 11, 103: 8, 104: 12 };
  const expected = { 101: [41, 35, 60], 102: [51, 43, 71], 103: [36, 31, 54], 104: [56, 48, 77] };
  const ok = [101, 102, 103, 104].every(no => {
    const base = base1 + per * (alias[no] - 1);
    const got = [base, Math.round(base * 0.85), Math.round((base + bonus) * 1.15)];
    return JSON.stringify(got) === JSON.stringify(expected[no]);
  });
  check('101〜104の推奨・登場Lv帯が実レベルと一致する', ok);
}

console.log('--- メイン詳細 ---');
const selectStart = stage.indexOf('function selectStage(');
const selectEnd = stage.indexOf('// ポップアップを閉じる', selectStart);
const select = stage.slice(selectStart, selectEnd);
check('未解放プレビューは鍵と？？？表示になる',
  select.includes("!st.unlocked ? '🔒 ？？？'") && select.includes("classList.toggle('stage-preview-locked', !st.unlocked)"));
check('未解放・未発見のマップ名は？？？になる',
  select.includes("!st.unlocked || sailDiscoveryBlocked ? '？？？'"));
check('敵欄の未解放表示は？？？だけになる',
  select.includes("'<span class=\"stage-preview-enemy-locked\">？？？</span>'")
  && !select.includes('船で見つけると出現する敵が分かります')
  && !select.includes('解放すると出現する敵が分かります'));
check('未解放では風景モチーフも出さない',
  select.includes('if (dioramaUrl || sailDiscoveryBlocked || !st.unlocked)'));
check('未解放の説明は解放条件だけにする',
  select.includes('`🔒 ${getStageUnlockHint(st.no)}`') && !select.includes('まだ たんけんできない'));
check('解放済み・発見済みは従来どおり敵チップを出す',
  select.includes('st.unlocked && !sailDiscoveryBlocked && uniqueIndices.length'));

console.log('--- 試練ステージ ---');
check('未解放の試練アイコンは灰色になる',
  stage.includes("'linear-gradient(150deg, #4a4a58, #23232d)'"));
check('未解放の試練タイルは選択中でも暗いまま',
  css.includes('.ex-stage-locked-tile.selected { filter: saturate(0.18) brightness(0.68); }')
  && !css.includes('.ex-stage-locked-tile.selected { filter: none; }'));

console.log('--- CSS ---');
check('未解放プレビューは暗転する',
  css.includes('#stage-preview-hero.stage-preview-locked #stage-detail-scene-preview')
  && css.includes('filter: brightness(.3) saturate(.12) contrast(1.18);'));
check('未解放プレビューに大きな鍵が出る',
  css.includes("#stage-preview-hero.stage-preview-locked::after") && css.includes("content: '🔒';"));
check('未解放イベントカードは暗い見た目になる',
  css.includes('.stage-list-item.event-stage-item.locked')
  && css.includes('background: linear-gradient(135deg, rgb(100,116,139), rgb(51,65,85));'));
check('未解放カードは選択中もロックらしく見える',
  css.includes('.stage-list-item.locked.selected') && css.includes('.stage-list-item.event-stage-item.locked.selected'));

console.log('--- メイン一覧・港・ファストトラベル ---');
const gridStart = stage.indexOf('function renderStageSelectGrid(');
const gridEnd = stage.indexOf('function selectStage(', gridStart);
const grid = stage.slice(gridStart, gridEnd);
check('メイン一覧は未解放ステージを出さない',
  grid.includes('if (!st.unlocked) return;'));
check('メイン一覧は解放済みでも未発見の島を出さない',
  grid.includes('if (discoveryBlocked) return;'));
const sailing = fs.readFileSync(path.join(root, 'js/sailing.ts'), 'utf8');
check('上陸は発見登録より前に未解放港で止める',
  sailing.indexOf('if (!sailIsPortLandable(port.stageNo))') >= 0
  && sailing.indexOf('if (!sailIsPortLandable(port.stageNo))') < sailing.indexOf('markSailPortVisited(port.stageNo);'));
check('未解放港の理由表示がある',
  sailing.includes('まだ行けない。${sailLockedPortReason(port.stageNo)}'));

console.log('--- やること帳 ---');
const todo = fs.readFileSync(path.join(root, 'js/island-todo.ts'), 'utf8').replace(/\r\n/g, '\n');
check('やること帳はステージ総数を出さない',
  !todo.includes('${cleared}/${mainStages.length}') && todo.includes('${cleared} ステージクリア'));
check('やること帳は未解放・未発見の島名を伏せる',
  todo.includes('const nextStageConcealed') && todo.includes('つぎの島を船で探そう')
  && todo.includes('nextStageConcealed\n          ? `${cleared} ステージクリア・つぎの島を船で探そう`')
  // 2026/12/20: 試練ゲート中だけは船で探す島ではなく試練の進捗を出す
  && todo.includes('getTrialGateObjectiveInfo'));
check('やること帳は回廊の総数を出さない',
  !todo.includes('${corridorCount}/${corridorTotal}') && todo.includes('${corridorCount}ステージ分を クリア済み'));

console.log('--- ロード画面情報 ---');
const modal = fs.readFileSync(path.join(root, 'js/modal-manager.ts'), 'utf8');
check('未解放・未発見のロード情報は名前も種族も伏せる',
  modal.includes("if (concealed) return { name: '？？？', species: [] };")
  && modal.includes('found.unlocked === false')
  && modal.includes('w.isSailDiscoveryBlocked(stageNo)'));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
