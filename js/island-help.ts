/* =========================================================
   island-help.ts — いつでも見返せる操作・ルール説明
========================================================= */

const helpModal = document.getElementById('help-modal');
const helpOpenButton = document.getElementById('btn-open-help');
const helpCloseButton = document.getElementById('btn-help-close');

function openHelpBook(): void {
  if (helpModal) helpModal.style.display = 'flex';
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

window.openHelpBook = openHelpBook;
