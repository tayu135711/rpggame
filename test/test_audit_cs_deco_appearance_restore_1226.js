/*
  周CS: 島デコ・家具・着せ替えの状態遷移 2巡目
  - デコ中(家具選択・配置/移動/回転・撤去確認)にセーブ競合控え復元・
    ファイル読み込みで冒険が置き換わったら、置き換え前の配置確定・
    撤去・選択・ピッカー表示が置き換え後の冒険へ漏れないか
  - 着せ替え中に置き換わったら、置き換え前の見た目・名前・完了処理が
    置き換え後の冒険へ混ざらないか。閉じた後の残留ボタンで再確定しないか
  - 家具項目が無い旧セーブを読み込んだとき、前の冒険の所持・配置が残らないか
  - 家具効果・上限・常時ボタンの回帰
  実行方法: node test/test_audit_cs_deco_appearance_restore_1226.js
*/
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const deco = read('js/island-decoration.ts');
const appearance = read('js/appearance-chooser.ts');
const save = read('js/save.ts');
const shop = read('js/island-shop.ts');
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

console.log('\n[デコ中のセーブ置き換え: 配置・選択・確認を畳む]');
{
  const resetCode = slice(deco, 'function resetDecorationStateForSaveRestore',
    'window.resetDecorationStateForSaveRestore')
    .replace('(): void', '()');
  check('デコ状態のリセット関数がある', resetCode.length > 0);

  if (resetCode) {
    const runReset = (modeActive) => {
      const state = { setMode: [], guideHidden: 0 };
      const fn = new Function('state', `
        let decorationModeActive = ${modeActive};
        let decorationPlacementActive = ${modeActive};
        let decorationPickerOpen = ${modeActive};
        let decorationSessionChanged = true;
        let decorationLastSaveOk = false;
        let decorationGuideHideTimer = { cancel: () => {} };
        let decorationSelectedSlotId = null;
        let decorationSelectedMovableId = null;
        let decorationSelectedFreeId = null;
        const teardownDecorationPlacement = () => { decorationPlacementActive = false; };
        const closeDecorationPicker = () => { decorationPickerOpen = false; };
        const closeConfirmDialog = () => {};
        const clearDecorationSelection = () => {};
        const document = { getElementById: (id) => id === 'decoration-guide'
          ? { style: { set display(v) { if (v === 'none') state.guideHidden++; } } } : null };
        const setDecorationMode = (active) => {
          state.setMode.push({ active, sessionChanged: decorationSessionChanged });
          decorationModeActive = active;
          decorationPlacementActive = false;
          decorationPickerOpen = false;
        };
        ${resetCode}
        resetDecorationStateForSaveRestore();
        return { decorationModeActive, decorationPlacementActive, decorationPickerOpen,
                 decorationSessionChanged, decorationLastSaveOk };
      `);
      const result = fn(state);
      return { ...state, ...result };
    };
    const during = runReset(true);
    check('デコ中はモードごと畳み、置き換え前の変更扱いを持ち込まない',
      during.decorationModeActive === false && during.decorationPlacementActive === false
      && during.decorationPickerOpen === false && during.decorationSessionChanged === false
      && during.decorationLastSaveOk === true
      && during.setMode.length === 1 && during.setMode[0].active === false
      && during.setMode[0].sessionChanged === false,
      JSON.stringify(during));
    const idle = runReset(false);
    check('デコ中でないときは島カメラ等へ触らない(モード終了を呼ばない)',
      idle.setMode.length === 0 && idle.decorationSessionChanged === false,
      JSON.stringify(idle));
  }
  check('セーブ置き換え成功時にデコリセットを呼ぶ(回廊リセットと同列)',
    save.includes('resetDecorationStateForSaveRestore')
    && save.indexOf('resetDecorationStateForSaveRestore') > save.indexOf('resetCorridorStateForSaveRestore'));
  // 配置確定・撤去の入口が、置き換え後に残った状態では成立しないことの前提:
  // リセットは setDecorationMode(false) 経由で配置破棄・ピッカー・撤去確認・
  // 選択解除・焦点外しをまとめて行う(周BPで整えた終了処理を再利用する)。
  const setModeCode = slice(deco, 'function setDecorationMode', 'window.setDecorationMode');
  check('モード終了で配置破棄・ピッカー・撤去確認・選択・焦点を片付ける',
    setModeCode.includes('teardownDecorationPlacement()')
    && setModeCode.includes('closeDecorationPicker()')
    && setModeCode.includes("closeConfirmDialog('decoration-remove')")
    && setModeCode.includes("closeConfirmDialog('decoration-free-remove')")
    && setModeCode.includes('clearDecorationSelection()')
    && setModeCode.includes('activeEl.blur()'));
}

console.log('\n[着せ替え中のセーブ置き換え: 見た目・名前・完了処理を混ぜない]');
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
                 form: appearancePreviewForm, shown: classes.has('show') };
      `);
      const result = fn(state);
      return { ...state, ...result };
    };
    const during = runReset(true);
    check('着せ替え中は画面を閉じ、完了処理を呼ばず、プレビュー状態を戻す',
      during.shown === false && during.doneCalled === 0 && during.pending === null
      && during.skin === null && during.form === 'human'
      && during.previewStopped === 1 && during.blurred === 1,
      JSON.stringify(during));
    const idle = runReset(false);
    // 周DS: 表示だけ消された後でもプレビュー・完了処理が残らないよう、
    // 非表示でも同じ畳みを通す(完了処理自体は呼ばない)
    check('着せ替えが非表示でも完了処理を呼ばずに畳む',
      idle.doneCalled === 0 && idle.previewStopped === 1 && idle.pending === null,
      JSON.stringify(idle));
  }
  check('セーブ置き換え成功時に着せ替えリセットを呼ぶ',
    save.includes('resetAppearanceStateForSaveRestore'));
  check('並行周のリセット呼び出しと混ざっても各ブロックが閉じている',
    save.includes("(window as any).resetAppearanceStateForSaveRestore();\n  }")); // 周DC: 共通入口へ集約し字下げが変わった
  check('閉じた後の残留「この見た目にする」で再確定しない(3形態とも)',
    (appearance.match(/startBtn\.onclick = \(\) => \{[^}]*?if \(!modal\.classList\.contains\('show'\)\) return;/g) || []).length >= 3,
    `件数=${(appearance.match(/startBtn\.onclick = \(\) => \{[^}]*?if \(!modal\.classList\.contains\('show'\)\) return;/g) || []).length}`);
}

console.log('\n[家具項目が無い旧セーブ: 前の冒険の所持・配置を残さない]');
{
  const loadDeco = slice(save, '// --- 島のデコレーションモード', 'updateCurrencyUI();');
  check('所持が無い・壊れている場合は空へ戻す',
    /decorationInventory = clean;[\s\S]{0,400}else \{[\s\S]{0,300}decorationInventory = \{\};/.test(loadDeco));
  check('配置が無い・壊れている場合は空へ戻す',
    /placedDecorations = clean;[\s\S]{0,200}else \{[\s\S]{0,200}placedDecorations = \{\};/.test(loadDeco));
  check('じゆう配置・向きは従来どおり空へ戻す(回帰)',
    loadDeco.includes(': [];') && loadDeco.includes('placedDecorationRotations = {};'));
}

console.log('\n[家具効果・上限・常時ボタンの回帰]');
check('家具効果の合計上限は変えない(HP70・攻撃12・MP25)',
  deco.includes('const DECORATION_BONUS_CAPS: DecorationBonuses = { hp: 70, atk: 12, mp: 25 };'));
check('じゆう配置の上限25は変えない', deco.includes('const FREE_DECORATION_MAX = 25;'));
check('家具購入の所持上限99(配置中を除く在庫)は変えない',
  shop.includes('shopPurchaseCapNote(decorationInventory[itemKey] || 0, 1)')
  && shop.includes('const SHOP_ITEM_CAP = 99;'));
check('配置は所持数を消費し、未所持では置けない(スロット・じゆうとも)',
  (deco.match(/if \(\(decorationInventory\[itemKey\] \|\| 0\) <= 0\) return;/g) || []).length >= 2);
check('島デコの常時ボタンは「家具をえらぶ」「おわる」の2つだけ(undo復活なし)',
  indexHtml.includes('btn-decoration-editor-pick') && indexHtml.includes('btn-decoration-editor-close')
  && !indexHtml.includes('btn-decoration-editor-undo'));
check('撤去で家具効果を合わせ直す(最大HP等の整合)',
  slice(deco, 'function removeDecoration', 'function nextFreeDecorationId').includes('reconcileDecorationBonuses();')
  && slice(deco, 'function removeFreeDecoration', 'function openDecorationFreeRemoveConfirm').includes('reconcileDecorationBonuses();'));

console.log(`\ntest_audit_cs_deco_appearance_restore_1226: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
