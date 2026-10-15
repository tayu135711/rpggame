/* =========================================================
   island-todo.ts — 島の「やること帳」
   既存のセーブ状態を読み取り、次に遊べる内容を一覧表示する。
   新しいセーブ項目は追加しない。
========================================================= */

interface TodoEntry {
  title: string;
  detail: string;
  state: 'active' | 'done' | 'locked';
  /** 通知バッジに数えるか。常設の遊び要素は false にする。 */
  attention?: boolean;
}

const todoModal = document.getElementById('todo-modal');
const todoSummary = document.getElementById('todo-summary');
const todoList = document.getElementById('todo-list');
const todoOpenButton = document.getElementById('btn-open-todo');
const todoCloseButton = document.getElementById('btn-todo-close');
const todoAttentionBadge = document.getElementById('todo-attention-badge');

function todoStageCount(): number {
  return typeof getIslandGrowthStageCount === 'function' ? getIslandGrowthStageCount() : 0;
}

function todoEntries(): TodoEntry[] {
  const stages: any[] = (typeof STAGES !== 'undefined' && STAGES) ? STAGES : [];
  // STAGES[].unlocked は「挑戦できる」の意味なので、全ステージが解放された直後は
  // 最終ステージが未クリアでも nextStage が見つからない。クリア記録があるセーブでは
  // stage-cleared:* を優先し、古いセーブでは従来の解放数をフォールバックに使う。
  const mainStages = stages.filter(s => s.no !== 10);
  const clearedStageIds = typeof openedChestIds !== 'undefined'
    ? mainStages.filter(s => openedChestIds.has(`stage-cleared:${s.no}`))
    : [];
  const hasClearRecords = clearedStageIds.length > 0;
  const cleared = hasClearRecords
    ? clearedStageIds.length
    : Math.min(todoStageCount(), Math.max(0, mainStages.length - 1));
  const nextStage = hasClearRecords
    ? mainStages.find(s => !openedChestIds.has(`stage-cleared:${s.no}`))
    : mainStages.find(s => s.no > cleared);
  const entries: TodoEntry[] = [];

  if (nextStage) {
    entries.push({
      title: `ステージ${nextStage.no}へ進む`,
      detail: `${nextStage.name}を めざそう`,
      state: 'active',
    });
  } else {
    entries.push({ title: 'メインステージを すべて攻略', detail: `${cleared}/${mainStages.length} ステージクリア`, state: 'done' });
  }

  const openedChestCount = typeof openedChestIds !== 'undefined' ? openedChestIds.size : 0;
  entries.push({
    title: '宝箱を さがす',
    detail: `これまでに ${openedChestCount}個を 開けた`,
    state: openedChestCount > 0 ? 'active' : 'locked',
    attention: false,
  });

  const corridorCount = typeof clearedCorridors !== 'undefined' ? clearedCorridors.size : 0;
  entries.push({
    title: '学びの回廊を クリアする',
    detail: `${corridorCount}ステージ分を クリア済み`,
    state: corridorCount > 0 ? 'active' : 'locked',
    attention: false,
  });

  const exStates: any[] = (typeof exStageState !== 'undefined' && Array.isArray(exStageState)) ? exStageState : [];
  const exUnlocked = exStates.filter(s => s.unlocked).length;
  const exCleared = exStates.filter(s => s.cleared).length;
  const exAvailable = stages.some(s => s.no === 10 && s.unlocked);
  entries.push({
    title: '証の祭壇に 挑戦する',
    detail: exAvailable ? `EXステージ 解放 ${exUnlocked}/${exStates.length}・クリア ${exCleared}/${exStates.length}` : 'ステージ10解放後に 挑戦できる',
    state: exAvailable ? (exCleared === exStates.length && exStates.length > 0 ? 'done' : 'active') : 'locked',
  });

  const rodTier = typeof fishingRodTier === 'number' ? fishingRodTier : 0;
  const bait = typeof baitCount === 'number' ? baitCount : 0;
  // 2026/10/13 変更: 傷んだ魚は「食べられる魚」に数えない
  const fishFood = typeof getEdibleFishCount === 'function' ? getEdibleFishCount() : (typeof fishFoodCount === 'number' ? fishFoodCount : 0);
  entries.push({
    title: '釣りを 楽しむ',
    detail: `竿: ${rodTier > 0 ? `${rodTier}段階目` : 'なし'}・えさ ${bait}こ・食べられる魚 ${fishFood}ひき`,
    state: rodTier > 0 ? 'active' : 'locked',
  });

  const slots = typeof DECORATION_SLOTS !== 'undefined' ? DECORATION_SLOTS : [];
  const placed = typeof placedDecorations !== 'undefined' ? Object.keys(placedDecorations).length : 0;
  const decorationUnlocked = cleared >= (typeof DECORATION_UNLOCK_MILESTONE_B !== 'undefined' ? DECORATION_UNLOCK_MILESTONE_B : 1);
  entries.push({
    title: '島を かざる',
    detail: decorationUnlocked ? `${placed}/${slots.length} スポットに 設置済み` : 'ステージ1クリア後に 解放',
    state: decorationUnlocked ? (placed === slots.length && slots.length > 0 ? 'done' : 'active') : 'locked',
  });

  const takeoAftermathSeen = typeof storyFlags !== 'undefined' && !!storyFlags.seenTakeoCurseAftermath;
  const sweetPotatoGuideSeen = typeof storyFlags !== 'undefined' && !!storyFlags.seenStage5SweetPotatoGuide;
  entries.push({
    title: '島の物語を 進める',
    detail: sweetPotatoGuideSeen
      ? 'スイートポテトが 案内役を 引きついだ'
      : takeoAftermathSeen
        ? 'スイートポテトの 話を聞いてみよう'
        : '島のみんなの 話を聞いてみよう',
    state: sweetPotatoGuideSeen ? 'done' : 'active',
  });

  return entries;
}

function updateTodoAttentionBadge(): void {
  if (!todoAttentionBadge) return;
  const active = todoEntries().filter(entry => entry.state === 'active' && entry.attention !== false).length;
  todoAttentionBadge.textContent = String(active);
  todoAttentionBadge.classList.toggle('empty', active === 0);
}

function renderTodoBook(): void {
  if (!todoSummary || !todoList) return;
  const entries = todoEntries();
  const done = entries.filter(entry => entry.state === 'done').length;
  const active = entries.filter(entry => entry.state === 'active').length;
  updateTodoAttentionBadge();
  todoSummary.textContent = `いまの目標 ${active}件　・　達成 ${done}件`;
  todoList.innerHTML = entries.map(entry => {
    const icon = entry.state === 'done' ? '✓' : entry.state === 'locked' ? '🔒' : '！';
    const className = `todo-entry ${entry.state}`;
    return `<div class="${className}">
      <span class="todo-entry-icon">${icon}</span>
      <span class="todo-entry-body"><strong>${entry.title}</strong><small>${entry.detail}</small></span>
    </div>`;
  }).join('');
}

function openTodoBook(): void {
  if (!todoModal) return;
  renderTodoBook();
  todoModal.style.display = 'flex';
}

function closeTodoBook(): void {
  if (todoModal) todoModal.style.display = 'none';
}

todoOpenButton?.addEventListener('click', (event) => {
  event.stopPropagation();
  openTodoBook();
});
todoCloseButton?.addEventListener('click', closeTodoBook);
todoModal?.addEventListener('click', (event) => {
  if (event.target === todoModal) closeTodoBook();
});

window.openTodoBook = openTodoBook;
window.updateTodoAttentionBadge = updateTodoAttentionBadge;
updateTodoAttentionBadge();
