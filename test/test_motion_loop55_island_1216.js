// test_motion_loop55_island_1216.js — モーション点検ループ55 島系統(2026/12/16)の回帰固定
// 1. ステージ選択の詳細本文はタイル切替で二値で替わっていた(風景は入り済み)。
// 2. 試練詳細はタイル切替・解放直後の再選択で二値で替わっていた。
// 3. なかま一覧/パーティ/ボックス・パーティ/そうびのタブ切替は画面全体が二値だった。
// 4. そうびのメンバー・部位・試着の切替は画面全体が二値だった。
// 5. 編成のカード/枠選択・入れ替えで詳細バーが二値で出る/替わっていた。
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
const at = css.indexOf('/* loop55島:');
const block = at > 0 ? css.slice(at) : '';

// 1. ステージ詳細
{
  check('1 数値: 素の詳細本文は0msで二値、入りは.18秒',
    block.includes('#stage-detail-name.just-switched,')
    && block.includes('#stage-preview-enemies.just-switched,')
    && block.includes('animation: field-badge-in .18s ease-out;'));
  check('1 メイン/イベントとも実際に替わったときだけ印を付ける',
    stage.includes('function markStageDetailSwitched(key: string)')
    && stage.includes('if (prev === key) return;')
    && stage.includes('if (prev !== null) { void el.offsetWidth; el.classList.add(\'just-switched\'); }')
    && stage.includes('markStageDetailSwitched(`stage:${st.no}:${st.unlocked}:${sailDiscoveryBlocked}`);')
    && stage.includes('markStageDetailSwitched(`event:${stageNo}:${unlocked}:${openToday}`);'));
  check('1 開いた直後の初期選択では再生せず、風景の入りは維持',
    stage.includes('stageDetailShownKey = null; // loop55島')
    && stage.includes('restartStagePreviewReveal(scenePreviewEl, `stage:${st.no}`, !!activeBg);'));
}

// 2. 試練詳細
{
  check('2 数値: 素の試練詳細は0msで二値、入りは.18秒',
    block.includes('#ex-stage-detail-icon.just-switched,')
    && block.includes('#ex-stage-detail-desc.just-switched,'));
  check('2 切替・解放直後だけ印を付け、開いた直後は付けない',
    stage.includes('function markExStageDetailSwitched(key: string)')
    && stage.includes('markExStageDetailSwitched(`ex:${exIdx}:${st.unlocked}:${st.cleared}`);')
    && stage.includes('exStageDetailShownKey = null; // loop55島')
    && stage.includes('renderExStageSelectGrid(selectedExIdx);')); // loop54の解放入りは維持
}

// 3. 編成タブ切替
{
  check('3 数値: 素の編成画面は0msで二値、入りは.18秒',
    block.includes('.denpa-roster-view.just-switched,')
    && dex.includes("denpa-roster-view denpa-tab-${denpaRosterTab}${justSwitched ? ' just-switched' : ''}"));
  check('3 一覧/パーティ/ボックスは実際に替わったときだけ印を付ける',
    dex.includes("renderBoxRoster(denpaRosterTab !== 'box')")
    && dex.includes("justSwitched: denpaRosterTab !== 'party'")
    && dex.includes("const justSwitchedAll = denpaRosterTab !== 'all';")
    && dex.includes('onclick="renderBoxRoster(true)"')
    && dex.includes('justSwitched: true })">← パーティへ戻る</button>'));
  check('3 パーティ/そうびタブは画面が替わるときだけ印を付け、開くときは付けない',
    dex.includes("const inEquipMode = !!document.getElementById('party-box')?.classList.contains('equipment-mode');")
    && dex.includes('justSwitched: inEquipMode')
    && dex.includes('openEquipManager(idx, false, !inEquipMode);')
    && dex.includes('renderPartyRoster({ locked: false });')
    && dex.includes('renderBoxRoster();')); // 開く側(ボックス案内)は印なしのまま
}

// 4. そうび切替
{
  check('4 数値: 素のそうび画面は0msで二値、入りは.18秒',
    block.includes('.denpa-equip-view.just-switched {')
    && dex.includes("denpa-equip-view${justSwitched ? ' just-switched' : ''}"));
  check('4 メンバー・部位・試着は実際に替わったときだけ印を付ける',
    dex.includes('onclick="openEquipManager(${index}, false, ${index !== fighterIdx})"')
    && dex.includes('const changed = equipmentSelectedPart !== part || equipmentPreviewItemId !== null;')
    && dex.includes('const changed = equipmentSelectedPart !== part || equipmentPreviewItemId !== itemId;')
    && dex.includes('onclick="openEquipManager(${partyIdx}, false, true)">そうび変更'));
  check('4 付け替え直後の現在行(loop51)は維持し、画面の入りは付けない',
    dex.includes('openEquipManager(fighterIdx, true);')
    && dex.includes('openEquipManager(fighterIdx, !!item);')
    && dex.includes('openEquipManager(fighterIdx, autoChanged, false, true);')); // loop57島追随: 一覧位置保持の引数追加(画面の入りは付けないまま)
}

// 5. 詳細バー
{
  check('5 数値: 素の詳細バーは0msで二値、入りは.18秒',
    block.includes('.denpa-detail-bar.just-changed,')
    && dex.includes("denpa-detail-bar${justChangedFighter === sel ? ' just-changed' : ''}"));
  check('5 カード選択は替わる/開くときだけ、同じカードの再押しでは付けない',
    dex.includes('const changed = denpaSelectedFighter !== f || (denpaRosterTab === \'party\' && !partyDetailOpen);')
    && dex.includes('renderDenpaRosterView(changed ? f : undefined);')
    && dex.includes('window.closePartyCardDetail')); // 閉じる側は従来どおり
}

// 横展開: reduced / 縦持ち + loop53/54再発確認
{
  check('横展開 reducedは静止・縦持ちはpaused(全セレクタ列挙)',
    ['.denpa-detail-bar.just-changed', '#stage-detail-name.just-switched',
     '#stage-detail-lv-badge.just-switched', '#stage-preview-enemies.just-switched',
     '#stage-detail-desc.just-switched', '#stage-detail-monsterlv.just-switched',
     '#stage-detail-discovery.just-switched', '#stage-detail-caution.just-switched',
     '#ex-stage-detail-icon.just-switched', '#ex-stage-detail-name.just-switched',
     '#ex-stage-detail-desc.just-switched', '.denpa-roster-view.just-switched',
     '.denpa-equip-view.just-switched']
      .every((sel) => (block.split(sel).length - 1) >= 3)
    && block.includes('@media (prefers-reduced-motion: reduce)')
    && block.includes('animation-play-state: paused !important;'));
  check('横展開 loop53/54島の印は維持',
    css.includes('#dex-grid.just-filtered,')
    && css.includes('.denpa-roster-grid.just-paged,')
    && css.includes('.stage-tile.just-unlocked,'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
