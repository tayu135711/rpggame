// test_motion_loop58_island_1216.js — モーション点検ループ58 島系統(2026/12/16)の回帰固定
// 1. 会話の選択肢エリアが display 切替で二値出現していた(実測 animation:none)。
// 2. 飾り付けの選択・状態・保存の文言だけ二値で替わっていた(ボタンはloop57で.18秒)。
// 3. 店の所持コイン/ダイヤ・クイズ残り回数だけ二値で替わっていた(買った行はloop52で.25秒)。
// 4. 図鑑の絞り込み select を再描画ごとに作り直し、変更の瞬間にフォーカスが落ちていた。
// 5. 図鑑コンプリートの金バナーが inline のまま改行+上下paddingを持ち、2行が重なっていた。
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
const shop = read('js/island-shop.ts');
const deco = read('js/island-decoration.ts');
const at = css.indexOf('/* loop58島:');
const block = at > 0 ? css.slice(at) : '';

// 1. 会話選択肢(数値: 入り0ms→.18秒。display:none→blockで再生される)
{
  check('1 数値: 選択肢エリアは.18秒で入る',
    block.includes('#dialogue-choice-area {')
    && block.includes('animation: field-badge-in .18s ease-out;'));
}

// 2. 飾り付け文言(数値: 文の切替0ms→.18秒。配置中の状態文は即時のまま)
{
  check('2 数値: 選択・状態・保存の文言は替わったときだけ.18秒で入る',
    block.includes('#decoration-editor-selection.decoration-text-just-changed,')
    && block.includes('#decoration-editor-status.decoration-text-just-changed,')
    && block.includes('#decoration-save-state.decoration-text-just-changed {')
    && deco.includes('if (!el || el.textContent === text) return;')
    && deco.includes("el.classList.add('decoration-text-just-changed');"));
  check('2 配置中の状態文は頻繁な即時フィードバックのため印を付けない',
    deco.includes(": placementReason || `置ける場所を${decorationTapVerb()}してね`, false);")
    && deco.includes('const setEditorText = (el: HTMLElement | null, text: string, fade = true): void => {'));
}

// 3. 店ウォレット(数値: 残高の切替0ms→.25秒。買った行loop52と同じ長さ)
{
  check('3 数値: 所持コイン/ダイヤ・残り回数は.25秒で入る',
    block.includes('.shop-wallet-note.wallet-just-changed,')
    && block.includes('.diamond-wallet-bar.wallet-just-changed {')
    && block.includes('animation: field-badge-in .25s ease-out;'));
  check('3 購入直後とダイヤクイズ終了直後だけ印を付け、入店・タブ切替では付けない',
    shop.includes("const listEl = btn?.closest('#item-shop-list, #diamond-shop-list');")
    && shop.includes('if (listEl) markShopWalletChanged(listEl as HTMLElement);')
    && shop.includes('renderDiamondShopList(undefined, false, true);')
    && shop.includes('if (justWalletChanged) markShopWalletChanged(diamondShopListEl); // loop58島')
    && !shop.includes('renderItemShopList(undefined, changed, true)')
    && !shop.includes('renderDiamondShopList(undefined, changed, true)'));
}

// 4. 図鑑フィルターのフォーカス残留(数値: 再生成でfocus→bodyだったのを同一要素で保持)
{
  check('4 絞り込みselectは初回だけ作り、以後は値だけ同期する',
    dex.includes("const existingSelect = document.getElementById('dex-filter-select') as HTMLSelectElement | null;")
    && dex.includes('if (existingSelect.value !== dexFilter) existingSelect.value = dexFilter;')
    && (dex.match(/dexFilterBarEl\.innerHTML =/g) || []).length === 1
    && (dex.match(/addEventListener\('change'/g) || []).length >= 1);
}

// 5. コンプリートバナー(数値: inlineで2行の背景が重なっていたのをinline-block+行高1.5に)
{
  check('5 金バナーはinline-blockで行の高さを確保する',
    block.includes('#dex-reward-banner .dex-complete-banner {')
    && block.includes('display: inline-block;')
    && block.includes('line-height: 1.5;'));
}

// 横展開: reduced / 縦持ち + loop43〜57再発確認
{
  check('横展開 reducedは静止・縦持ちはpaused(loop58セレクタ列挙)',
    block.includes('@media (prefers-reduced-motion: reduce)')
    && block.includes('#dialogue-choice-area,')
    && block.includes('.diamond-wallet-bar.wallet-just-changed { animation: none; }')
    && block.includes('body.portrait-orientation-blocked #dialogue-choice-area,')
    && block.includes('body.portrait-orientation-blocked .diamond-wallet-bar.wallet-just-changed {')
    && block.includes('animation-play-state: paused !important;'));
  check('横展開 loop43〜57島の印は維持',
    css.includes('#shrine-quiz-result, #shop-quiz-result,')
    && css.includes('.denpa-roster-grid.just-paged,')
    && css.includes('.denpa-roster-view.just-switched,')
    && css.includes('#dex-grid.just-filtered,')
    && css.includes('[data-settings-panel].just-switched,')
    && css.includes('.todo-tier-row.just-claimed,')
    && css.includes('.decoration-editor-actions .btn.decoration-action-just-shown {'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
