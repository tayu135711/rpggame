/*
  周DS: 島デコ・家具・着せ替え・島メニュー導線の状態遷移 3巡目
  - 場面遷移の掃除(closeAllVisibleOverlays: 戦闘開始・ステージ選択・
    タイトル戻り)で、デコ編集中・着せ替え中が表示だけ消されて
    配置確定・プレビューrAF・完了処理が残らないか
  - セーブ置き換え境界で、モーダルが既に隠れている着せ替えや、
    モードだけ落ちた配置/ピッカー残留も畳めるか
  - デコ編集中の主人公の歩行姿勢が待機へ戻るか(周AAのメニュー分岐と同系統)
  - 着せ替えの非同期テクスチャ読み込みが、畳んだ後の冒険へ
    モデル作り直しを持ち込まないか
  実行方法: node test/test_audit_ds_deco_appearance_transition_1226.js
*/
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const deco = read('js/island-decoration.ts');
const appearance = read('js/appearance-chooser.ts');
const modal = read('js/modal-manager.ts');
const islandStage = read('js/island-stage.ts');
const save = read('js/save.ts');
const indexHtml = read('index.html');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
const slice = (src, startMark, endMark) => {
  const s = src.indexOf(startMark);
  const e = src.indexOf(endMark, s);
  return s >= 0 && e > s ? src.slice(s, e) : '';
};

console.log('\n[着せ替え: モーダルが既に隠れていても畳む]');
{
  const resetCode = slice(appearance, 'function resetAppearanceStateForSaveRestore',
    'window.resetAppearanceStateForSaveRestore')
    .replace('(): void', '()')
    .replace(' as HTMLElement | null', '');
  check('着せ替え状態のリセット関数がある', resetCode.length > 0);
  if (resetCode) {
    const runReset = (open) => {
      const state = { doneCalled: 0, previewStopped: 0, blurred: 0 };
      const fn = new Function('state', `
        let appearancePendingDone = () => { state.doneCalled++; };
        let appearancePreviewSkin = 'b';
        let appearancePreviewForm = 'slime';
        let appearanceChooserGeneration = 0;
        const classes = new Set(${open ? "['show']" : '[]'});
        const modal = {
          classList: { contains: (c) => classes.has(c), remove: (c) => classes.delete(c) },
          setAttribute: () => {},
          contains: () => true,
        };
        const document = {
          getElementById: () => modal,
          activeElement: { blur: () => { state.blurred++; } },
        };
        const appearanceStopPreview = () => { state.previewStopped++; };
        ${resetCode}
        resetAppearanceStateForSaveRestore();
        return { pending: appearancePendingDone, skin: appearancePreviewSkin,
                 form: appearancePreviewForm, shown: classes.has('show'),
                 generation: appearanceChooserGeneration };
      `);
      const result = fn(state);
      return { ...state, ...result };
    };
    const during = runReset(true);
    check('表示中は画面を閉じ、完了処理を呼ばず、プレビューを止める',
      during.shown === false && during.doneCalled === 0 && during.pending === null
      && during.skin === null && during.form === 'human'
      && during.previewStopped === 1 && during.blurred === 1,
      JSON.stringify(during));
    // 場面遷移の掃除が表示だけ消した後でも、プレビューrAF/WebGLと
    // 完了処理が残らないよう、非表示でも同じ畳みを通す(周DS)
    const hidden = runReset(false);
    check('非表示でもプレビュー停止・完了処理破棄・状態初期化を行う',
      hidden.doneCalled === 0 && hidden.pending === null
      && hidden.skin === null && hidden.form === 'human'
      && hidden.previewStopped === 1 && hidden.generation === 1,
      JSON.stringify(hidden));
  }
  check('非同期テクスチャ反映は畳み世代が変わっていたら行わない',
    /const generation = appearanceChooserGeneration;[\s\S]{0,400}loadBlockySkinTexture\(picked\)\.then\(\(\) => \{[\s\S]{0,300}generation !== appearanceChooserGeneration/.test(appearance));
}

console.log('\n[デコ: モードだけ落ちた配置/ピッカー残留も畳む]');
{
  const resetCode = slice(deco, 'function resetDecorationStateForSaveRestore',
    'window.resetDecorationStateForSaveRestore')
    .replace('(): void', '()');
  check('デコ状態のリセット関数がある', resetCode.length > 0);
  if (resetCode) {
    const runReset = ({ mode, placement, picker }) => {
      const state = { setMode: [], teardown: 0, closePicker: 0, closeConfirm: [], clearSelection: 0 };
      const fn = new Function('state', `
        let decorationModeActive = ${mode};
        let decorationPlacementActive = ${placement};
        let decorationPickerOpen = ${picker};
        let decorationSessionChanged = true;
        let decorationLastSaveOk = false;
        let decorationSelectedSlotId = null;
        let decorationSelectedMovableId = null;
        let decorationSelectedFreeId = null;
        let decorationGuideHideTimer = { cancel: () => {} };
        const document = { getElementById: () => ({ style: {} }) };
        const teardownDecorationPlacement = () => { state.teardown++; decorationPlacementActive = false; };
        const closeDecorationPicker = () => { state.closePicker++; decorationPickerOpen = false; };
        const closeConfirmDialog = (id) => { state.closeConfirm.push(id); };
        const clearDecorationSelection = () => { state.clearSelection++; };
        const setDecorationMode = (active) => {
          state.setMode.push(active);
          // 実物の setDecorationMode は wasActive のときだけ配置破棄・
          // ピッカー・撤去確認を片付ける。残留状態では効かないことを再現する
          if (!active && decorationModeActive) {
            teardownDecorationPlacement();
            closeDecorationPicker();
          }
          decorationModeActive = active;
        };
        ${resetCode}
        resetDecorationStateForSaveRestore();
        return { decorationModeActive, decorationPlacementActive, decorationPickerOpen,
                 decorationSessionChanged };
      `);
      const result = fn(state);
      return { ...state, ...result };
    };
    const during = runReset({ mode: true, placement: true, picker: false });
    check('デコ中はモードごと畳み、配置も破棄する',
      during.decorationModeActive === false && during.decorationPlacementActive === false
      && during.teardown >= 1 && during.decorationSessionChanged === false,
      JSON.stringify(during));
    const residual = runReset({ mode: false, placement: true, picker: true });
    check('モードが落ちていても配置破棄・ピッカー・撤去確認を畳む',
      residual.decorationPlacementActive === false && residual.decorationPickerOpen === false
      && residual.teardown >= 1 && residual.closePicker >= 1
      && residual.closeConfirm.includes('decoration-remove')
      && residual.closeConfirm.includes('decoration-free-remove'),
      JSON.stringify(residual));
    const idle = runReset({ mode: false, placement: false, picker: false });
    check('何も開いていないときはモード終了・配置破棄を呼ばない',
      idle.setMode.length === 0 && idle.teardown === 0 && idle.closePicker === 0,
      JSON.stringify(idle));
  }
}

console.log('\n[場面遷移の掃除: デコ・着せ替えを自身の閉じ経路へ回す]');
{
  const closeAll = slice(modal, 'function closeAllVisibleOverlays', '(window as any).closeAllVisibleOverlays');
  check('掃除で着せ替えは表示消しでなく畳み処理を通す',
    closeAll.includes("e.id === 'appearance-modal'")
    && closeAll.includes('resetAppearanceStateForSaveRestore'));
  check('掃除でデコ編集中ならモードを終了する(配置UIを戦闘・選択画面へ残さない)',
    /decorationModeActive[\s\S]{0,200}setDecorationMode\(false\)/.test(closeAll));
  check('デコ終了の保存完了トーストは掃除のトースト消去より前に出す',
    closeAll.indexOf('setDecorationMode(false)') >= 0
    && closeAll.indexOf('setDecorationMode(false)') < closeAll.indexOf("document.getElementById('toast')"));
}

console.log('\n[デコ編集中の主人公・住民の待機復帰]');
{
  const decoBranch = slice(islandStage, 'if (decorationModeActive) {', 'refreshIslandTutorialGuide();');
  check('デコ中も主人公の歩行姿勢を待機へ戻す(足を上げたまま凍らない)',
    decoBranch.includes('updateWalkAnimation(islandPlayer, dt, false)'));
  check('デコ中も住民・タケオ・ムキムキマンの待機更新を続ける(回帰)',
    decoBranch.includes('updateIslandLife(dt)')
    && decoBranch.includes('updateTakeoIdle(dt)')
    && decoBranch.includes('updateMukimukiIdle(dt)'));
}

console.log('\n[セーブ置き換え境界・常時ボタンの回帰]');
check('共通入口にデコ・着せ替えの畳みが登録されている',
  save.includes('resetDecorationStateForSaveRestore')
  && save.includes('resetAppearanceStateForSaveRestore')
  && save.indexOf('resetDecorationStateForSaveRestore') < save.indexOf('resetVillageShopForSaveRestore'));
check('島デコの常時ボタンは「家具をえらぶ」「おわる」の2つだけ(undo復活なし)',
  indexHtml.includes('btn-decoration-editor-pick') && indexHtml.includes('btn-decoration-editor-close')
  && !indexHtml.includes('btn-decoration-editor-undo'));
check('家具効果の合計上限は変えない(HP70・攻撃12・MP25)',
  deco.includes('const DECORATION_BONUS_CAPS: DecorationBonuses = { hp: 70, atk: 12, mp: 25 };'));
check('閉じた後の残留「この見た目にする」で再確定しない(3形態とも)',
  (appearance.match(/startBtn\.onclick = \(\) => \{[^}]*?if \(!modal\.classList\.contains\('show'\)\) return;/g) || []).length >= 3);

console.log(`\ntest_audit_ds_deco_appearance_transition_1226: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
