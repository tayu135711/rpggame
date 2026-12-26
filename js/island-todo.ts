/* =========================================================
   island-todo.ts — 島の「やること帳」
   既存のセーブ状態を読み取り、次に遊べる内容を一覧表示する。
   目標達成で報酬を受け取れる。
   報酬受取・既読状態は openedChestIds に相乗り保存するため、
   新しいトップレベルのセーブ項目は追加しない。

   2026/12/09 変更(報酬刷新・案A): 報酬を段階制にした。
   - 報酬はダイヤ専用をやめ、コイン・薬・えさ・素材・家具も渡せる
   - ダイヤ総量は135個→80個に減らし、「20個貯めて買う目玉」の希少さに戻す
   - 段階ごとの受取キーは todo-reward:<目標>:<段>。旧形式 todo-reward:<目標> は
     「最終段のダイヤだけ受取済み」と読み替える(取り上げ・二重付与なし)
   - 宝箱の数は開封記録だけを数える(相乗り記録を数えていた水増しを修正)
========================================================= */

type TodoRewardGrantKind = 'diamond' | 'coins' | 'item' | 'bait' | 'berry' | 'nuts' | 'shopFurniture' | 'chestFurniture' | 'trophy' | 'treasureMap';

interface TodoRewardGrant {
  kind: TodoRewardGrantKind;
  amount: number;
  /** kind==='item' のときの consumables のキー */
  itemKey?: string;
}

interface TodoReward {
  grants: TodoRewardGrant[];
  label: string;
}

interface TodoTier {
  id: string;
  /** 達成条件の表示 (例: 「ステージ4クリア」) */
  label: string;
  achieved: boolean;
  reward: TodoReward;
}

interface TodoEntry {
  id: string;
  title: string;
  detail: string;
  state: 'active' | 'done' | 'locked';
  /** 通知バッジに数えるか。常設の遊び要素は false にする。 */
  attention?: boolean;
  /** 段階報酬 (2026/12/09 段階制へ変更) */
  tiers: TodoTier[];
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

/** 宝箱の開封記録かどうか。openedChestIds には宝箱以外にも
 *  stage-cleared:* / todo-* / tutorial:* / vshop:* / harvest-festival:*（いずれも ':' を含む）と
 *  仲間加入マーカー（-joined 終わり）が相乗りしている。宝箱IDに ':' は含まれないため、
 *  それらを除いたものだけを宝箱として数える (2026/12/09 水増し修正)。 */
function isOpenedChestRecord(id: string): boolean {
  return !id.includes(':') && !id.endsWith('-joined');
}

function countOpenedChests(): number {
  if (typeof openedChestIds === 'undefined') return 0;
  let count = 0;
  openedChestIds.forEach(id => { if (isOpenedChestRecord(id)) count++; });
  return count;
}

function todoTierClaimKey(entryId: string, tierId: string): string {
  return `todo-reward:${entryId}:${tierId}`;
}

/** 旧形式（段階なし）の受取済み記録があるか */
function hasLegacyTodoReward(entryId: string): boolean {
  return typeof openedChestIds !== 'undefined' && openedChestIds.has(`todo-reward:${entryId}`);
}

function todoTierIsFinal(entry: TodoEntry, tier: TodoTier): boolean {
  return entry.tiers.length > 0 && entry.tiers[entry.tiers.length - 1] === tier;
}

/**
 * その段の報酬をすべて受け取り済みか (2026/12/09 段階制対応)。
 * 旧形式の受取済みは「最終段のダイヤだけ受取済み」と読み替えるため、
 * 最終段にダイヤ以外の報酬（家具・薬など）が残っていれば未受取として扱う。
 */
function isTodoRewardClaimed(entry: TodoEntry, tier: TodoTier): boolean {
  if (typeof openedChestIds === 'undefined') return false;
  if (openedChestIds.has(todoTierClaimKey(entry.id, tier.id))) return true;
  if (todoTierIsFinal(entry, tier) && hasLegacyTodoReward(entry.id)) {
    return tier.reward.grants.every(g => g.kind === 'diamond');
  }
  return false;
}

function isTodoTierClaimable(entry: TodoEntry, tier: TodoTier): boolean {
  return tier.achieved && !isTodoRewardClaimed(entry, tier);
}

/** 全段を受け取り済みか（ヘッダーの「達成」の定義） */
function isTodoEntryComplete(entry: TodoEntry): boolean {
  return entry.tiers.length > 0 && entry.tiers.every(tier => isTodoRewardClaimed(entry, tier));
}

function isTodoStateSeen(id: string, state: string): boolean {
  return typeof openedChestIds !== 'undefined' && openedChestIds.has(`todo-seen:${id}:${state}`);
}

function markTodoStateSeen(id: string, state: string): void {
  if (typeof openedChestIds !== 'undefined') {
    openedChestIds.add(`todo-seen:${id}:${state}`);
  }
}

// ---- 報酬の組み立て ----

const TODO_ITEM_NAMES: Record<string, string> = {
  potion: 'きずぐすり',
  mpPotion: 'MPのくすり',
  revive: 'ふっかつのくすり',
  potionMax: 'まんたんぐすり',
};

function todoGrantLabel(grant: TodoRewardGrant): string {
  switch (grant.kind) {
    case 'diamond': return `ダイヤ×${grant.amount}`;
    case 'coins': return `コイン${grant.amount}`;
    case 'item': return `${TODO_ITEM_NAMES[grant.itemKey || ''] || 'どうぐ'}×${grant.amount}`;
    case 'bait': return `えさ×${grant.amount}`;
    case 'berry': return `野いちご×${grant.amount}`;
    case 'nuts': return `木の実×${grant.amount}`;
    case 'shopFurniture': return '店売り家具1つ';
    case 'chestFurniture': return '宝箱家具1つ';
    case 'trophy': return 'トロフィー';
    case 'treasureMap': {
      // 海域が開いていれば名前つきで見せる (受け取る前から報酬が分かるように)
      const areaName = (typeof (window as any).treasureMapAreaName === 'function')
        ? (window as any).treasureMapAreaName('t1a') : null;
      return areaName ? `お宝地図（${areaName}）` : 'お宝地図';
    }
  }
}

function todoReward(...grants: TodoRewardGrant[]): TodoReward {
  return { grants, label: grants.map(todoGrantLabel).join('・') };
}

const todoDiamond = (amount: number): TodoRewardGrant => ({ kind: 'diamond', amount });
const todoCoins = (amount: number): TodoRewardGrant => ({ kind: 'coins', amount });
const todoItem = (itemKey: string, amount: number): TodoRewardGrant => ({ kind: 'item', amount, itemKey });
const todoBait = (amount: number): TodoRewardGrant => ({ kind: 'bait', amount });
const todoBerry = (amount: number): TodoRewardGrant => ({ kind: 'berry', amount });
const todoNuts = (amount: number): TodoRewardGrant => ({ kind: 'nuts', amount });
const todoShopFurniture = (): TodoRewardGrant => ({ kind: 'shopFurniture', amount: 1 });
const todoChestFurniture = (): TodoRewardGrant => ({ kind: 'chestFurniture', amount: 1 });
const todoTrophy = (): TodoRewardGrant => ({ kind: 'trophy', amount: 1 });
const todoTreasureMap = (): TodoRewardGrant => ({ kind: 'treasureMap', amount: 1 });

/** 未所持の家具を1つ選ぶ（定義順の先頭）。全部所持なら undefined */
function pickTodoFurniture(source: 'shop' | 'chest'): { key: string; label: string } | undefined {
  if (typeof DECORATION_ITEM_DEFS === 'undefined') return undefined;
  // 2026/12/11 変更(入手経路監査): 節目家具 (unlockStage 付き) は店・金箱と同じく
  // その節目に着くまでは渡さない。先行する shop 家具を所持済みだと節目家具を
  // 先取り付与してしまうため、到達判定 (isStageReachedNo) をここでも見る。
  return DECORATION_ITEM_DEFS.find(d => d.source === source
    && (!d.unlockStage || (typeof isStageReachedNo === 'function' && isStageReachedNo(d.unlockStage)))
    && (typeof hasDecorationKind !== 'function' || !hasDecorationKind(d.key)));
}

function grantTodoCoins(amount: number): string {
  if (typeof coins !== 'undefined') coins += amount;
  return `コイン${amount}`;
}

/** 報酬1件を実際に渡し、受け取ったものの表示名を返す */
function applyTodoGrant(grant: TodoRewardGrant): string {
  switch (grant.kind) {
    case 'diamond':
      if (typeof diamonds !== 'undefined') diamonds += grant.amount;
      return todoGrantLabel(grant);
    case 'coins':
      return grantTodoCoins(grant.amount);
    case 'item':
      if (typeof consumables !== 'undefined' && grant.itemKey) {
        const stock = consumables as Record<string, number>;
        stock[grant.itemKey] = (stock[grant.itemKey] || 0) + grant.amount;
      }
      return todoGrantLabel(grant);
    case 'bait':
      if (typeof baitCount === 'number') {
        baitCount += grant.amount;
        window.baitCount = baitCount;
      }
      return todoGrantLabel(grant);
    case 'berry':
      if (typeof addCompostBerries === 'function') addCompostBerries(grant.amount);
      return todoGrantLabel(grant);
    case 'nuts':
      if (typeof grantFieldHarvest === 'function') grantFieldHarvest('nuts', grant.amount);
      return todoGrantLabel(grant);
    case 'shopFurniture': {
      const def = pickTodoFurniture('shop');
      if (def && typeof grantDecorationItem === 'function' && grantDecorationItem(def.key, 1)) {
        return `家具「${def.label}」`;
      }
      return grantTodoCoins(200);
    }
    case 'chestFurniture': {
      const def = pickTodoFurniture('chest');
      if (def && typeof grantDecorationItem === 'function' && grantDecorationItem(def.key, 1)) {
        return `家具「${def.label}」`;
      }
      return grantTodoCoins(300);
    }
    case 'trophy':
      if (typeof hasDecorationKind === 'function' && hasDecorationKind('trophy')) {
        return grantTodoCoins(300);
      }
      if (typeof grantDecorationItem === 'function' && grantDecorationItem('trophy', 1)) {
        return 'トロフィー';
      }
      return grantTodoCoins(300);
    case 'treasureMap': {
      // 海のお宝 t1a の地図 (付与は sailing.ts 側)。入手済みなら正直にそう出す
      const granted = typeof (window as any).grantTreasureMap === 'function'
        && (window as any).grantTreasureMap('t1a', { silent: true });
      return granted ? todoGrantLabel(grant) : 'お宝地図（入手済み）';
    }
  }
}

// ---- 目標の組み立て ----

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
  const stageClearedNo = (no: number): boolean => hasClearRecords
    ? openedChestIds.has(`stage-cleared:${no}`)
    : mainStages.findIndex(s => s.no === no) < cleared;

  const entries: TodoEntry[] = [];
  const pushEntry = (entry: TodoEntry, locked: boolean): void => {
    entry.state = locked ? 'locked' : (isTodoEntryComplete(entry) ? 'done' : 'active');
    entries.push(entry);
  };

  // 未解放ステージは総数も島名も明かさない (ステージ選択に出さない方針とそろえる)。
  // 解放済みでも船で未発見の島は名前を伏せ、探す案内にする。
  const nextStageConcealed = !!nextStage && (!nextStage.unlocked
    || (typeof (window as any).isSailDiscoveryBlocked === 'function'
      && (window as any).isSailDiscoveryBlocked(nextStage.no)));
  // 2026/12/20修正: 試練ゲート中(ステージ10解放済み・11未解放)は、船で探す島では
  // なく試練の進捗が目的。ステージ選択・航行HUDと共通判定を使う。
  const trialGate = (typeof getTrialGateObjectiveInfo === 'function')
    ? getTrialGateObjectiveInfo() : null;
  pushEntry({
    id: 'main-stage',
    title: trialGate ? trialGate.label
      : nextStage ? `ステージ${nextStage.no}へ進む` : 'メインステージを すべて攻略',
    detail: trialGate
      ? `${cleared} ステージクリア・試練をあと${trialGate.needed - trialGate.cleared}つ乗り越えると ステージ11が開く`
      : nextStage
        ? (nextStageConcealed
          ? `${cleared} ステージクリア・つぎの島を船で探そう`
          : `${cleared} ステージクリア・${nextStage.name}を めざそう`)
        : `${cleared} ステージクリア`,
    state: 'active',
    tiers: [
      { id: 's4', label: 'ステージ4クリア', achieved: stageClearedNo(4), reward: todoReward(todoDiamond(5), todoItem('potion', 3)) },
      { id: 's8', label: 'ステージ8クリア', achieved: stageClearedNo(8), reward: todoReward(todoCoins(300), todoItem('revive', 2)) },
      { id: 's12', label: 'ステージ12クリア', achieved: stageClearedNo(12), reward: todoReward(todoDiamond(5), todoItem('mpPotion', 3)) },
      { id: 'all', label: '全ステージ攻略', achieved: !nextStage, reward: todoReward(todoDiamond(15)) },
    ],
  }, false);

  const openedChestCount = countOpenedChests();
  const chestThresholds = [10, 30, 60];
  const nextChestThreshold = chestThresholds.find(t => openedChestCount < t);
  pushEntry({
    id: 'chests',
    title: '宝箱を さがす',
    detail: nextChestThreshold
      ? `これまでに ${openedChestCount}個を 開けた・つぎは ${nextChestThreshold}個`
      : `これまでに ${openedChestCount}個を 開けた`,
    state: 'active',
    attention: false,
    tiers: [
      { id: 'c10', label: '10個 開ける', achieved: openedChestCount >= 10, reward: todoReward(todoCoins(150)) },
      { id: 'c30', label: '30個 開ける', achieved: openedChestCount >= 30, reward: todoReward(todoItem('potion', 3), todoItem('mpPotion', 2)) },
      { id: 'c60', label: '60個 開ける', achieved: openedChestCount >= 60, reward: todoReward(todoDiamond(5)) },
    ],
  }, false);

  const corridorStageNos: number[] = (typeof CORRIDOR_STAGE_NOS !== 'undefined' && Array.isArray(CORRIDOR_STAGE_NOS)) ? CORRIDOR_STAGE_NOS : [];
  const corridorTotal = corridorStageNos.length;
  const corridorCount = corridorStageNos.filter(no => typeof clearedCorridors !== 'undefined' && clearedCorridors.has(no)).length;
  const corridorPlayable = corridorStageNos.some(no => stages.some(s => s.no === no && s.unlocked));
  pushEntry({
    id: 'corridor',
    title: '学びの回廊を クリアする',
    // 回廊の総数も伏せる (未解放のうちから総数が分かってしまうため)。
    detail: `${corridorCount}ステージ分を クリア済み`,
    state: 'active',
    attention: false,
    tiers: [
      { id: 'k1', label: '1ステージ分クリア', achieved: corridorCount >= 1, reward: todoReward(todoBait(5), todoCoins(100)) },
      { id: 'k5', label: '5ステージ分クリア', achieved: corridorCount >= 5, reward: todoReward(todoBerry(3), todoNuts(3)) },
      { id: 'kall', label: '全ステージ分クリア', achieved: corridorTotal > 0 && corridorCount >= corridorTotal, reward: todoReward(todoDiamond(5)) },
    ],
  }, !corridorPlayable);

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
      state: 'active',
      tiers: [
        { id: 'x1', label: '試練を1つクリア', achieved: exCleared >= 1, reward: todoReward(todoDiamond(5)) },
        { id: 'xall', label: '試練を全部クリア', achieved: exStates.length > 0 && exCleared >= exStates.length, reward: todoReward(todoDiamond(15), todoTrophy()) },
      ],
    });
    const exEntry = entries[entries.length - 1]!;
    exEntry.state = !exAvailable ? 'locked' : (isTodoEntryComplete(exEntry) ? 'done' : 'active');
  }

  const rodTier = typeof fishingRodTier === 'number' ? fishingRodTier : 0;
  const rod3Name = (typeof FISHING_ROD_TIERS !== 'undefined' && FISHING_ROD_TIERS[3]?.name) || 'でんせつの つりざお';
  pushEntry({
    id: 'fishing',
    title: '釣りを 楽しむ',
    detail: rodTier >= 3
      ? `${rod3Name}を 手に入れた！`
      : rodTier > 0
        ? `つりざお ${rodTier}段階目・${rodTier + 1}段階目を めざそう`
        : 'つりざおはタケオにもらえるよ。島のつり場へ行ってみよう',
    state: 'active',
    tiers: [
      { id: 'r2', label: 'つりざお2段階目', achieved: rodTier >= 2, reward: todoReward(todoBait(10), todoTreasureMap()) },
      { id: 'r3', label: 'つりざお3段階目', achieved: rodTier >= 3, reward: todoReward(todoDiamond(5), todoBait(10)) },
    ],
  }, false);

  const slots = typeof DECORATION_SLOTS !== 'undefined' ? DECORATION_SLOTS : [];
  const placed = typeof placedDecorations !== 'undefined' ? Object.keys(placedDecorations).length : 0;
  const decorationUnlocked = cleared >= (typeof DECORATION_UNLOCK_MILESTONE_B !== 'undefined' ? DECORATION_UNLOCK_MILESTONE_B : 1);
  pushEntry({
    id: 'decoration',
    title: '島を かざる',
    detail: decorationUnlocked ? `${placed}/${slots.length} スポットに 設置済み` : 'ステージ1クリア後に 解放',
    state: 'active',
    tiers: [
      { id: 'd4', label: '4スポットに かざる', achieved: placed >= 4, reward: todoReward(todoShopFurniture()) },
      { id: 'd8', label: '8スポットに かざる', achieved: placed >= 8, reward: todoReward(todoDiamond(5)) },
      { id: 'dall', label: `${slots.length}スポット全部に かざる`, achieved: slots.length > 0 && placed >= slots.length, reward: todoReward(todoDiamond(10), todoChestFurniture()) },
    ],
  }, !decorationUnlocked);

  const sweetPotatoGuideSeen = typeof storyFlags !== 'undefined' && !!storyFlags.seenStage5SweetPotatoGuide;
  const takeoAftermathSeen = typeof storyFlags !== 'undefined' && !!storyFlags.seenTakeoCurseAftermath;
  pushEntry({
    id: 'island-story',
    title: '島の物語を 進める',
    detail: sweetPotatoGuideSeen
      ? '桜餅が 案内役を 引きついだ'
      : takeoAftermathSeen
        ? '桜餅の 話を聞いてみよう'
        : '島のみんなの 話を聞いてみよう',
    state: 'active',
    tiers: [
      { id: 'story', label: '案内役の話を聞く', achieved: sweetPotatoGuideSeen, reward: todoReward(todoDiamond(5), todoItem('potionMax', 1)) },
    ],
  }, false);

  return entries;
}

/**
 * 通知バッジの更新 (2026/10/15 改良、2026/12/09 段階制対応):
 * 1. 受け取れる報酬の段数 (達成済みで未受取の段)
 * 2. 新着目標 (state === 'active' かつ attention !== false かつ未確認)
 */
function updateTodoAttentionBadge(): void {
  if (!todoAttentionBadge) return;
  const entries = todoEntries();
  let count = 0;
  for (const entry of entries) {
    count += entry.tiers.filter(tier => isTodoTierClaimable(entry, tier)).length;
    if (entry.state === 'active' && entry.attention !== false && !isTodoStateSeen(entry.id, 'active')) {
      count++;
    }
  }
  todoAttentionBadge.textContent = String(count);
  todoAttentionBadge.classList.toggle('empty', count === 0);
}

/** 報酬受け取り処理 (2026/10/15 追加、2026/12/09 段階制対応)。tierId 省略時は受け取れる最初の段 */
function claimTodoReward(id: string, tierId?: string): void {
  const entry = todoEntries().find(e => e.id === id);
  if (!entry) return;
  const tier = tierId
    ? entry.tiers.find(t => t.id === tierId)
    : entry.tiers.find(t => isTodoTierClaimable(entry, t));
  if (!tier || !isTodoTierClaimable(entry, tier)) return;

  // 旧形式で受取済みの最終段は、ダイヤ以外の分だけを渡す（二重付与防止）
  const legacyFinal = todoTierIsFinal(entry, tier) && hasLegacyTodoReward(entry.id);
  const grants = legacyFinal ? tier.reward.grants.filter(g => g.kind !== 'diamond') : tier.reward.grants;
  // 2026/12/25修正(周AP): 受取記録を付与より先に残す。野いちご付与や
  // 家具の節目判定は途中で保存するため、記録が後だとその保存に
  // 「報酬あり・未受取」が入り、再読み込みで二重に受け取れる余地があった。
  if (typeof openedChestIds !== 'undefined') {
    openedChestIds.add(todoTierClaimKey(entry.id, tier.id));
  }
  const grantedLabels = grants.map(applyTodoGrant);
  // お宝地図は報酬の1つとして grants に入っている (受け取る前から表示される)
  if (typeof updateCurrencyUI === 'function') updateCurrencyUI();

  if (typeof SFX !== 'undefined' && typeof SFX.fanfare === 'function') {
    SFX.fanfare();
  } else if (typeof SFX !== 'undefined' && typeof SFX.victory === 'function') {
    SFX.victory();
  }

  if (typeof showToast === 'function') {
    showToast(`目標達成！ ${grantedLabels.join('・')} を手に入れた！`, { duration: 3000 });
  }

  if (typeof saveGame === 'function') saveGame(false);
  // loop49島: 受け取った段だけ印を付け、受取済表示の入りを寄せる
  renderTodoBook(`${entry.id}:${tier.id}`);
}

function renderTodoBook(justClaimedKey?: string): void {
  if (!todoSummary || !todoList) return;
  // loop56島: 受け取りの再描画で一覧のスクロールが先頭へ戻っていたため保つ(開くときは付けない)
  const prevTodoScrollTop = justClaimedKey ? todoList.scrollTop : 0;
  const entries = todoEntries();
  const done = entries.filter(entry => entry.state === 'done').length;
  const active = entries.filter(entry => entry.state === 'active').length;
  const claimable = entries.reduce((sum, entry) => sum + entry.tiers.filter(tier => isTodoTierClaimable(entry, tier)).length, 0);
  updateTodoAttentionBadge();
  // 「いまの目標」= ロックでなく全段受取済みでない目標、「達成」= 全段受取済みの目標 (2026/12/09 定義)
  todoSummary.textContent = `いまの目標 ${active}件 ・ 達成 ${done}件` + (claimable > 0 ? ` ・ 受取できる報酬 ${claimable}件` : '');
  // loop56島: 受け取りで件数が二値で替わっていたため、受け取った直後だけ入りを再生する
  todoSummary.classList.remove('just-claimed');
  if (justClaimedKey) { void todoSummary.offsetWidth; todoSummary.classList.add('just-claimed'); }
  todoList.innerHTML = entries.map(entry => {
    const icon = entry.state === 'done' ? '✓' : entry.state === 'locked' ? '🔒' : '！';
    const className = `todo-entry ${entry.state}`;
    const tierRows = entry.tiers.map(tier => {
      const claimed = isTodoRewardClaimed(entry, tier);
      const claimableTier = isTodoTierClaimable(entry, tier);
      // 2026/12/24修正(周H・表示一致): 未解放(locked)の目標は、解放条件
      // (detail)だけを見せ、段階の条件・報酬の全文は伏せる。受取済み・
      // 受取可能な段だけは例外として残す(報酬を受け取れなくしない)。
      if (entry.state === 'locked' && !claimed && !claimableTier) return '';
      const legacyNote = claimableTier && todoTierIsFinal(entry, tier) && hasLegacyTodoReward(entry.id)
        ? '<small class="todo-tier-note">ダイヤは受取済み</small>'
        : '';
      let actionHtml = '';
      if (claimed) {
        actionHtml = `<span class="todo-tier-reward">${tier.reward.label}</span><span class="todo-entry-action"><span class="todo-reward-claimed">受取済 ✓</span></span>`;
      } else if (claimableTier) {
        actionHtml = `<span class="todo-tier-reward">${tier.reward.label}${legacyNote}</span><span class="todo-entry-action"><button class="btn-todo-claim" data-claim-id="${entry.id}" data-tier-id="${tier.id}">受取</button></span>`;
      } else {
        actionHtml = `<span class="todo-entry-action"><span class="todo-reward-badge">${tier.reward.label}</span></span>`;
      }
      return `<div class="todo-tier-row${claimed ? ' claimed' : ''}${claimableTier ? ' claimable' : ''}${justClaimedKey === `${entry.id}:${tier.id}` ? ' just-claimed' : ''}">
        <span class="todo-tier-label">${tier.achieved ? '✓' : '・'} ${tier.label}</span>
        ${actionHtml}
      </div>`;
    }).join('');

    return `<div class="${className}">
      <div class="todo-entry-head">
        <span class="todo-entry-icon">${icon}</span>
        <span class="todo-entry-body">
          <strong>${entry.title}</strong>
          <small>${entry.detail}</small>
        </span>
      </div>
      <div class="todo-tier-list">${tierRows}</div>
    </div>`;
  }).join('');

  // 受取ボタンのイベントリスナー設定
  todoList.querySelectorAll('.btn-todo-claim').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const el = btn as HTMLElement;
      const id = el.dataset.claimId;
      const tierId = el.dataset.tierId;
      if (id) claimTodoReward(id, tierId);
    });
  });
  if (justClaimedKey) todoList.scrollTop = prevTodoScrollTop; // loop56島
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
  // 2026/12/25修正(周AA): あそびかたと同じく、閉じたあとは見えている
  // メニュートグルへフォーカスを戻す(bodyへ落とさない)。
  const toggle = document.getElementById('btn-island-menu-toggle');
  const islandOverlay = document.getElementById('island-overlay');
  if (toggle && islandOverlay && islandOverlay.style.display !== 'none') toggle.focus();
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
  // 2026/12/26修正(周BZ): 実習オーバーレイ表示中は背後のやること帳を
  // Escape/Xで閉じない(あそびかたと同じ)。
  if (document.querySelector('.fridge-practice-overlay')) return;
  const key = event.key.toLowerCase();
  if (key !== 'escape' && key !== 'x') return;
  event.preventDefault();
  event.stopPropagation();
  closeTodoBook();
}, true);

/**
 * 2026/12/26追加(周DB): セーブ置き換え(競合控え復元・ファイル読み込み・
 * はじめから)で、開いたままのやること帳を畳み、バッジを数え直す。
 * 一覧は開いた時点の冒険の目標・報酬・島名で組み立てられるため、残すと
 * 置き換え後の冒険では未解放の島名や受け取れない報酬が表示され続けた
 * (受取自体は押した時点で再判定される)。バッジも置き換え前の件数の
 * まま残っていた。設定の中から呼ばれるため、焦点は動かさない。
 */
function resetTodoBookForSaveRestore(): void {
  if (todoModal) todoModal.style.display = 'none';
  updateTodoAttentionBadge();
}
window.resetTodoBookForSaveRestore = resetTodoBookForSaveRestore;

window.openTodoBook = openTodoBook;
window.updateTodoAttentionBadge = updateTodoAttentionBadge;
window.claimTodoReward = claimTodoReward;
window.todoEntries = todoEntries;
updateTodoAttentionBadge();
