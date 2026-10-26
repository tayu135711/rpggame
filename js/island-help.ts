/* =========================================================
   island-help.ts — いつでも見返せる操作・ルール説明
========================================================= */

const helpModal = document.getElementById('help-modal');
const helpOpenButton = document.getElementById('btn-open-help');
const helpCloseButton = document.getElementById('btn-help-close');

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
  if (helpModal) helpModal.style.display = 'flex';
  (helpCloseButton as HTMLButtonElement | null)?.focus();
}

function closeHelpBook(): void {
  if (helpModal) helpModal.style.display = 'none';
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
  const key = event.key.toLowerCase();
  if (key !== 'escape' && key !== 'x') return;
  event.preventDefault();
  event.stopPropagation();
  closeHelpBook();
}, true);

window.openHelpBook = openHelpBook;
