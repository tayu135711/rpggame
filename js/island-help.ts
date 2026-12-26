/* =========================================================
   island-help.ts — いつでも見返せる操作・ルール説明
========================================================= */

const helpModal = document.getElementById('help-modal');
const helpOpenButton = document.getElementById('btn-open-help');
const helpCloseButton = document.getElementById('btn-help-close');

// 2026/12/05 追加(FTUEフォローアップ): 「デコモード」節の静的文面はPC前提
// (クリック/A/Dキー)なので、タッチ端末では実際の操作に読み替える。
// 島NPCのヒント書き換え(2026/12/05 FTUE監査)と同じ流儀。
const helpDecoModeText = document.getElementById('help-deco-mode-text');
if (helpDecoModeText && typeof isCoarsePointerDevice === 'function' && isCoarsePointerDevice()) {
  helpDecoModeText.textContent = '島メニューの「島をデコる」を押すと上空から島を見下ろします。「家具をえらぶ」で家具を選び、置く場所をタップして、緑の輪が出たら「ここに置く」で設置します。向きは↺↻ボタンで変えられます。置いた家具をタップすると移動・回転・片付けができます。「おわる」で通常視点に戻ります。';
}

function openHelpBook(): void {
  const guide = document.getElementById('help-current-guide-text');
  if (guide) {
    const cleared = typeof getIslandGrowthStageCount === 'function' ? getIslandGrowthStageCount() : 0;
    guide.textContent = cleared <= 0
      ? 'パーティを確認して、島の外へ出よう。'
      : cleared === 1
        ? 'もちものを見て、食べものを準備して出発しよう。'
        : cleared === 2
          ? '料理・おべんとうで、栄養をそろえて出発しよう。'
          : cleared < 5
            ? '栄養の組み合わせを試しながら、次の島を目指そう。'
            : 'やること帳を確認して、未体験の機能を1つ試してみよう。';
  }
  if (helpModal) openModal('help-modal');
  (helpCloseButton as HTMLButtonElement | null)?.focus();
}

function closeHelpBook(): void {
  if (helpModal) closeModal('help-modal');
  // 2026/12/25修正(周AA): 開いたボタンは閉じたメニューの中にあるため、
  // 閉じたあとのフォーカスは見えているメニュートグルへ戻す
  // (bodyへ落ちると次のTabが画面先頭から始まって選択がずれる)。
  const toggle = document.getElementById('btn-island-menu-toggle');
  const islandOverlay = document.getElementById('island-overlay');
  if (toggle && islandOverlay && islandOverlay.style.display !== 'none') toggle.focus();
}

helpOpenButton?.addEventListener('click', (event) => {
  event.stopPropagation();
  openHelpBook();
});
helpCloseButton?.addEventListener('click', closeHelpBook);
helpModal?.addEventListener('click', (event) => {
  if (event.target === helpModal) closeHelpBook();
});
window.addEventListener('keydown', (event: KeyboardEvent) => {
  if (helpModal?.style.display !== 'flex') return;
  // 2026/12/26修正(周BZ): 実習(捕獲/ラッピング/期限探し)を見直し表示中は、
  // Escapeは実習のキャンセル専用。背後のあそびかたまで一緒に閉じない
  // (同じwindowのcapture登録順でこちらが先に走るため、ここで止める)。
  if (document.querySelector('.fridge-practice-overlay')) return;
  const key = event.key.toLowerCase();
  if (key !== 'escape' && key !== 'x') return;
  event.preventDefault();
  event.stopPropagation();
  closeHelpBook();
}, true);

window.openHelpBook = openHelpBook;

/**
 * 2026/12/26追加(周DB): セーブ置き換え(競合控え復元・ファイル読み込み・
 * はじめから)で、開いたままのあそびかたを畳む。「いまのおすすめ」は
 * 開いた時点の冒険で組み立てられるため、残すと置き換え後の冒険と
 * 食い違う案内が出続けた。設定の中から呼ばれるため、焦点は動かさない
 * (closeHelpBook のメニュートグルへの焦点戻しは使わない)。
 */
function resetHelpBookForSaveRestore(): void {
  if (helpModal && helpModal.style.display === 'flex') closeModal('help-modal');
}
window.resetHelpBookForSaveRestore = resetHelpBookForSaveRestore;
