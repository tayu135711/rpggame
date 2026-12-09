/* =========================================================
   island-todo.ts — 島の「やること帳」
   既存のセーブ状態を読み取り、次に遊べる内容を一覧表示する。
   目標達成で報酬（ダイヤ等）を受け取れる。
   報酬受取・既読状態は openedChestIds に相乗り保存するため、
   新しいトップレベルのセーブ項目は追加しない。
========================================================= */

interface TodoReward {
  type: 'diamond';
  amount: number;
  label: string;
}

interface TodoEntry {
  id: string;
  title: string;
  detail: string;
  state: 'active' | 'done' | 'locked';
  /** 通知バッジに数えるか。常設の遊び要素は false にする。 */
  attention?: boolean;
  /** 達成時の報酬 (2026/10/15 追加) */
  reward?: TodoReward;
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

function isTodoRewardClaimed(id: string): boolean {
  return typeof openedChestIds !== 'undefined' && openedChestIds.has(`todo-reward:${id}`);
}

function isTodoStateSeen(id: string, state: string): boolean {
  return typeof openedChestIds !== 'undefined' && openedChestIds.has(`todo-seen:${id}:${state}`);
}

function markTodoStateSeen(id: string, state: string): void {
  if (typeof openedChestIds !== 'undefined') {
    openedChestIds.add(`todo-seen:${id}:${state}`);
  }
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
      id: 'main-stage',
      title: `ステージ${nextStage.no}へ進む`,
      detail: `${nextStage.name}を めざそう`,
      state: 'active',
      reward: { type: 'diamond', amount: 30, label: 'ダイヤ×30' },
    });
  } else {
    entries.push({
      id: 'main-stage',
      title: 'メインステージを すべて攻略',
      detail: `${cleared}/${mainStages.length} ステージクリア`,
      state: 'done',
      reward: { type: 'diamond', amount: 30, label: 'ダイヤ×30' },
    });
  }

  const openedChestCount = typeof openedChestIds !== 'undefined' ? openedChestIds.size : 0;
  entries.push({
    id: 'chests',
    title: '宝箱を さがす',
    detail: `これまでに ${openedChestCount}個を 開けた`,
    state: openedChestCount > 0 ? 'active' : 'locked',
    attention: false,
  });

  const corridorCount = typeof clearedCorridors !== 'undefined' ? clearedCorridors.size : 0;
  entries.push({
    id: 'corridor',
    title: '学びの回廊を クリアする',
    detail: `${corridorCount}ステージ分を クリア済み`,
    state: corridorCount > 0 ? 'active' : 'locked',
    attention: false,
  });

  const exStates: any[] = (typeof exStageState !== 'undefined' && Array.isArray(exStageState)) ? exStageState : [];
  const exUnlocked = exStates.filter(s => s.unlocked).length;
  const exCleared = exStates.filter(s => s.cleared).length;
  const exAvailable = stages.some(s => s.no === 10 && s.unlocked);
  // 2026/11/19 変更: EXを隠している間(FEATURE_FLAGS.exStages=false)は、やること帳にも出さない
  if (window.FEATURE_FLAGS?.exStages) {
    entries.push({
      id: 'ex-stage',
      title: '試練の祭壇に 挑戦する',
      detail: exAvailable ? `試練ステージ 解放 ${exUnlocked}/${exStates.length}・クリア ${exCleared}/${exStates.length}` : 'ステージ10解放後に 挑戦できる',
      state: exAvailable ? (exCleared === exStates.length && exStates.length > 0 ? 'done' : 'active') : 'locked',
      reward: { type: 'diamond', amount: 50, label: 'ダイヤ×50' },
    });
  }

  const rodTier = typeof fishingRodTier === 'number' ? fishingRodTier : 0;
  const bait = typeof baitCount === 'number' ? baitCount : 0;
  const fishFood = typeof getEdibleFishCount === 'function' ? getEdibleFishCount() : (typeof fishFoodCount === 'number' ? fishFoodCount : 0);
  const fishingDone = rodTier >= 3;
  entries.push({
    id: 'fishing',
    title: '釣りを 楽しむ',
    detail: fishingDone
      ? `名人の竿を手に入れた！ 食べられる魚 ${fishFood}ひき`
      : (rodTier > 0
        ? `竿: ${rodTier}段階目・えさ ${bait}こ・食べられる魚 ${fishFood}ひき`
        : 'つりざおはタケオにもらえるよ。島のつり場へ行ってみよう'),
    // 2026/12/09 変更: 最初のつりざおはタケオのプレゼントで序盤から入手できるため、竿なしでも active
    state: fishingDone ? 'done' : 'active',
    reward: { type: 'diamond', amount: 15, label: 'ダイヤ×15' },
  });

  const slots = typeof DECORATION_SLOTS !== 'undefined' ? DECORATION_SLOTS : [];
  const placed = typeof placedDecorations !== 'undefined' ? Object.keys(placedDecorations).length : 0;
  const decorationUnlocked = cleared >= (typeof DECORATION_UNLOCK_MILESTONE_B !== 'undefined' ? DECORATION_UNLOCK_MILESTONE_B : 1);
  entries.push({
    id: 'decoration',
    title: '島を かざる',
    detail: decorationUnlocked ? `${placed}/${slots.length} スポットに 設置済み` : 'ステージ1クリア後に 解放',
    state: decorationUnlocked ? (placed === slots.length && slots.length > 0 ? 'done' : 'active') : 'locked',
    reward: { type: 'diamond', amount: 20, label: 'ダイヤ×20' },
  });

  const sweetPotatoGuideSeen = typeof storyFlags !== 'undefined' && !!storyFlags.seenStage5SweetPotatoGuide;
  const takeoAftermathSeen = typeof storyFlags !== 'undefined' && !!storyFlags.seenTakeoCurseAftermath;
  entries.push({
    id: 'island-story',
    title: '島の物語を 進める',
    detail: sweetPotatoGuideSeen
      ? 'スイートポテトが 案内役を 引きついだ'
      : takeoAftermathSeen
        ? 'スイートポテトの 話を聞いてみよう'
        : '島のみんなの 話を聞いてみよう',
    state: sweetPotatoGuideSeen ? 'done' : 'active',
    reward: { type: 'diamond', amount: 20, label: 'ダイヤ×20' },
  });

  return entries;
}

/**
 * 通知バッジの更新 (2026/10/15 改良):
 * 1. 報酬受取可能な目標 (state === 'done' かつ未受取) -> 優先カウント
 * 2. 新着目標 (state === 'active' かつ attention !== false かつ未確認) -> カウント
 */
function updateTodoAttentionBadge(): void {
  if (!todoAttentionBadge) return;
  const entries = todoEntries();
  let count = 0;
  for (const entry of entries) {
    if (entry.state === 'done' && entry.reward && !isTodoRewardClaimed(entry.id)) {
      count++;
    } else if (entry.state === 'active' && entry.attention !== false && !isTodoStateSeen(entry.id, 'active')) {
      count++;
    }
  }
  todoAttentionBadge.textContent = String(count);
  todoAttentionBadge.classList.toggle('empty', count === 0);
}

/** 報酬受け取り処理 (2026/10/15 追加) */
function claimTodoReward(id: string): void {
  const entry = todoEntries().find(e => e.id === id);
  if (!entry || entry.state !== 'done' || !entry.reward || isTodoRewardClaimed(id)) return;

  if (entry.reward.type === 'diamond') {
    if (typeof diamonds !== 'undefined') {
      diamonds += entry.reward.amount;
      if (typeof updateCurrencyUI === 'function') updateCurrencyUI();
    }
  }

  if (typeof openedChestIds !== 'undefined') {
    openedChestIds.add(`todo-reward:${id}`);
  }

  if (typeof SFX !== 'undefined' && typeof SFX.fanfare === 'function') {
    SFX.fanfare();
  } else if (typeof SFX !== 'undefined' && typeof SFX.victory === 'function') {
    SFX.victory();
  }

  if (typeof showToast === 'function') {
    showToast(`目標達成！ ${entry.reward.label} を手に入れた！`, { duration: 3000 });
  }

  if (typeof saveGame === 'function') saveGame(false);
  renderTodoBook();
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
    let actionHtml = '';

    if (entry.reward) {
      if (entry.state === 'done') {
        const claimed = isTodoRewardClaimed(entry.id);
        if (claimed) {
          actionHtml = `<div class="todo-entry-action"><span class="todo-reward-claimed">受取済 ✓</span></div>`;
        } else {
          actionHtml = `<div class="todo-entry-action"><button class="btn-todo-claim" data-claim-id="${entry.id}">受取</button></div>`;
        }
      } else {
        actionHtml = `<div class="todo-entry-action"><span class="todo-reward-badge">${entry.reward.label}</span></div>`;
      }
    }

    return `<div class="${className}">
      <span class="todo-entry-icon">${icon}</span>
      <span class="todo-entry-body">
        <strong>${entry.title}</strong>
        <small>${entry.detail}</small>
      </span>
      ${actionHtml}
    </div>`;
  }).join('');

  // 受取ボタンのイベントリスナー設定
  todoList.querySelectorAll('.btn-todo-claim').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = (btn as HTMLElement).dataset.claimId;
      if (id) claimTodoReward(id);
    });
  });
}

function openTodoBook(): void {
  if (!todoModal) return;
  // 開いた時点で現在の active / done な目標を「確認済み」としてマークする
  const entries = todoEntries();
  let changed = false;
  for (const entry of entries) {
    if ((entry.state === 'active' || entry.state === 'done') && !isTodoStateSeen(entry.id, entry.state)) {
      markTodoStateSeen(entry.id, entry.state);
      changed = true;
    }
  }
  if (changed && typeof saveGame === 'function') {
    saveGame(false);
  }
  renderTodoBook();
  todoModal.style.display = 'flex';
  (todoCloseButton as HTMLButtonElement | null)?.focus();
}

function closeTodoBook(): void {
  if (todoModal) todoModal.style.display = 'none';
  updateTodoAttentionBadge();
}

todoOpenButton?.addEventListener('click', (event) => {
  event.stopPropagation();
  openTodoBook();
});
todoCloseButton?.addEventListener('click', closeTodoBook);
todoModal?.addEventListener('click', (event) => {
  if (event.target === todoModal) closeTodoBook();
});
window.addEventListener('keydown', (event: KeyboardEvent) => {
  if (todoModal?.style.display !== 'flex') return;
  const key = event.key.toLowerCase();
  if (key !== 'escape' && key !== 'x') return;
  event.preventDefault();
  event.stopPropagation();
  closeTodoBook();
}, true);

window.openTodoBook = openTodoBook;
window.updateTodoAttentionBadge = updateTodoAttentionBadge;
window.claimTodoReward = claimTodoReward;
updateTodoAttentionBadge();
