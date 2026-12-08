/**
 * Phase 2: ambient declarations for the legacy classic-script runtime.
 *
 * These declarations describe the current cross-file global contract. They
 * are intentionally loose; tightening individual types belongs to the file's
 * TypeScript migration phase. No runtime value is created by this file.
 */
export {};

declare global {
  type LegacyAny = any;
  type LegacyFn = (...args: any[]) => any;

  interface HTMLElement {
    _lootRevealBound?: boolean;
  }


  interface Window {
    [key: string]: any;
    // 主要なクロスファイルAPIの明示宣言
    openIslandOverlay?: () => void;
    closeIslandOverlay?: () => void;
    saveGame?: (showMsg?: boolean) => boolean;
    loadGame?: (showMsg?: boolean) => boolean;
    showToast?: (msg: string) => void;
    setBattleTimeout?: (fn: () => void, ms: number) => number;
    clearAllBattleTimeouts?: () => void;
  }

  // Three.js r128 and vendor post-processing addons.
  var THREE: any;

  // Core game state.
  // NOTE (2026/08/24): party / box / TRAINER / takeoFighter / sweetPotatoFighter /
  // takeoGuestActive / sweetPotatoGuestActive / fieldPartyModels は party.ts で
  // 実型定義済みのため削除。
  // NOTE (2026/08/25): player は main.ts で実型定義済みのため削除。
  var coins: number;
  var diamonds: number;
  // NOTE (2026/08/24): playerEquipInventory / takeoRecruited / takeoAffinity /
  // stamina / lastStaminaTick / fishCount / fishFoodCount / baitCount /
  // fishingRodTier / dailyQuizCount / dailyQuizResetAt / updateCurrencyUI /
  // updateFishUI / updateStaminaUI / regenStamina / consumeStamina /
  // renderPartyRoster / renderBoxRoster / updateInventoryUI は island-*.ts で
  // 実型定義済みのため削除。

  // Scene and battle state.
  // NOTE (2026/08/25): scene / camera / renderer / sun は main.ts で実型定義済みのため削除。
  // NOTE (2026/08/25): battleScene / battleCamera / battleRenderer / battleState / allyModels / currentEnemy は
  // battle-scene.ts で実型定義済みのため削除。
  // NOTE (2026/08/25): activeFighter / turnQueue / queuedFighters / pendingActions / nextActor は
  // battle-ui.ts で実型定義済みのため削除。
  // NOTE (2026/08/25): enemies は maze-render.ts で実型定義済みのため削除。

  // H-5: プレゼント付与済みIDの集合。実体は online-hub.ts の let 宣言で、
  // save.ts は保存・読み込みで参照する(online-hub.ts は tsconfig 未収録のためここで宣言)。
  var claimedPresentIds: Set<string>;

  // Save, story, freshness, and stomach APIs.
  // NOTE (2026/08/24): saveGame / loadGame / migrateSaveData は save.ts で実型定義済み。
  // NOTE (2026/08/25): storyFlags / STORY / showDialogue / showDialogueOnce / scopedStoryTimeout
  // は story.ts で実型定義済みのため削除。
  // NOTE (2026/08/24): showToast は party.ts で実型定義済みのため削除。
  // FRESHNESS_TABLE / FRESHNESS_STATUS / tickFreshness系 / SFX は
  // config.ts・audio.ts・freshness.ts で実型定義済み(下記NOTE参照)。
  // getStomachDepletedHelpMessage / requestEatFish / requestEatFromBox / updateMealCountBadge
  // は stomach.ts で実型定義済み(下記NOTEも参照)。
  // regenStamina / consumeStamina は island-*.ts で実型定義済みのため削除。

  // Shared configuration and data tables.
  // NOTE (2026/08/24): config.ts / audio.ts / freshness.ts の項目
  // (MAX_PARTY, MAX_LEVEL, MAX_STAMINA, SKILL_MP_MAX, EVOLVE_LEVEL, SAVE_KEY,
  // SAVE_VERSION, BGM_PATHS, STAGES, ELEMENT_*, ALLY_*, EVOLUTION_ALLOWED_NAMES,
  // EVOLVED_SKILL_PROFILES, FRESHNESS_TABLE, FRESHNESS_STATUS, SFX,
  // tickFreshness/getFreshnessStatus等の鮮度系関数一式)はフェーズ2で実際の型を
  // 持つようになり、各ファイル自身が唯一の定義元になった(tsconfig.json の
  // include に追加済み)。ここに any として残すと二重宣言エラー(TS2300/TS2451)に
  // なるため削除している。他ファイルがこれらの具体的な型を直接参照できるように
  // なるのは、それらのファイルも tsconfig の include に追加された時点から。
  // NOTE (2026/08/25): ENEMY_TYPES は models-enemy-types.ts で実型定義済みのため削除。
  // NOTE (2026/10/21): EMERGENCY_FOOD_COOLDOWN_MS / OFFLINE_DECAY_CAP_MS は
  // js/config.ts に実型定義があるため、ここでは重複宣言しない。

  // Maze state and operations.
  // NOTE (2026/08/25): obstacles / stageDecorations / bossGate / torches / openedChestIds /
  // stageSecrets / currentStageNo / mazeSceneGeneration / currentMazeGrid / exploredCells /
  // setupMazeFloor / setupStageVillage / setupBossArena / spawnEnemy / spawnBoss /
  // reloadCurrentStage / renderMinimap / updateExploration / updateStageInteractables は
  // maze-render.ts / maze-generate.ts で実型定義済みのため削除。

  // Cross-file party, model, UI, and battle functions.
  // NOTE (2026/08/24): addFieldFollower / updateFieldFollowers / updatePartyPanel /
  // normalizeEquipmentOwners は party.ts で実型定義済みのため削除。
  // NOTE (2026/08/25): addAuraRing / addOutline / attachEquipmentVisuals / buildPalmTree は
  // models-common.ts で実型定義済みのため削除。
  // NOTE (2026/08/25): buildTrainerModel / buildVillagerNPC / buildTakeoNPC / buildSweetPotatoNPC /
  // buildSquidMerchantNPC / buildFusionMerchantNPC / rebuildTrainerVisual / updateWalkAnimation は
  // models-trainer.ts で実型定義済みのため削除。
  // NOTE (2026/08/25): log / updateAllyHpList / startBattle / actuallyStartBattle / resolveRound /
  // queueAction / setActionButtons / updateCommandUI / updateHpBar / performEnemyAction / performBossUltimate は
  // battle-ui.ts で実型定義済みのため削除。
  // NOTE (2026/08/25): triggerScreenFlashGlobal は main.ts で実型定義済みのため削除。
  // updateMealCountBadge は stomach.ts で実型定義済み。
  // updateInventoryUI / updateCurrencyUI / updateFishUI / updateStaminaUI /
  // renderPartyRoster / renderBoxRoster は island-*.ts で実型定義済みのため削除。
  // NOTE (2026/08/25): buildIslandFountain / buildShopBuilding / buildHouseBuilding /
  // buildDiamondShopBuilding / buildLamppost / buildBench / buildPortDock / buildFishingDock は
  // models-scenery.ts で実型定義済みのため削除。
  // NOTE (2026/08/25): showDamagePopup / showSkillBanner / placeBattleModels は battle-scene.ts で実型定義済み。
  // NOTE (2026/08/25): showAllyModel / setBattleCameraMode / triggerBattleFlash / triggerCameraShake は battle-camera.ts で実型定義済み。
  // NOTE (2026/08/25): triggerAttackMotion / updateAttackMotions / spawnElementEffect / spawnHealEffect / spawnReviveEffect は battle-effects.ts で実型定義済み。

  // Dynamically named stage setup functions remain loose until stage files are
  // converted to modules.
  // NOTE (2026/08/25): setupStage1 〜 setupStage8 は maze-stage1.ts 〜 maze-stage8.ts で実型定義済みのため削除。
  // NOTE (2026/08/25): setupStage9〜13 は maze-stage9.ts〜maze-stage13.ts で実型定義済みのため削除。

  // save.ts で参照するグローバル変数 (2026/08/24 フェーズ2 save.ts 型付けに伴い追加)
  var stageProofs: number;
  // storyItems は maze-render.ts で実型定義済み。
  // lastStaminaTick は island-*.ts で実型定義済みのため削除。
  // exStageState: EX_STAGESのmap結果。EX_STAGES自体は config.ts で定義済み。
  var exStageState: { unlocked: boolean; cleared: boolean }[];
  function setDecorationMode(active: boolean): void;
  function openHelpBook(): void;
  function updateTodoAttentionBadge(): void;
  // consumables / POTION_HEAL / REVIVE_HEAL_PCT は battle-commands.ts で定義・実型定義済み。
  // escapeHtml は runtime-lifecycle.ts で定義・実型定義済み (2026/12/04 B-1 で battle-ui.ts から共通化)。
  // bossReturnTimeoutId / bossReturnScheduled は battle-ui.ts で定義・実型定義済み。
  // NOTE: EX_STAGES / discoveredMonsters / caughtMonsters / seenEvolvedMonsters /
  //        caughtCounts / clearedCorridors は config.ts で実型定義済みのため削除。
  // NOTE: isFreshnessTarget は freshness.ts で実型定義済みのため削除。
  // NOTE: updateMealCountBadge / dailyEatCount / dailyEatWindowStart / pendingFoodPoisons は
  //        stomach.ts で実型定義済みのため削除。
  // dailyQuizCount / dailyQuizResetAt は island-*.ts で実型定義済みのため削除。

  // NOTE (2026/08/25): keys / triggerFieldRumble / resetFieldAtmosphere は main.ts で実型定義済みのため削除。
  // story.ts (dialogueOpen は story.ts で実型定義済み)
  // maze-*.ts (回廊・祭壇・ボス帰還・EXステージ関連の状態とAPI。各stageファイルが定義元)
  // NOTE (2026/08/25): altarGates / altarReturnTimeoutId / enterExArena / unlockExStage は
  // maze-stage10.ts で実型定義済みのため削除。
  // NOTE (2026/08/25): gateConfirmOpen / chestConfirmOpen / healSpotConfirmOpen は
  // main.ts で実型定義済みのため削除。
  // island-*.ts が window.openEquipManager として定義する自ファイル内グローバル。
  // 他ファイルの onclick="" 文字列から参照されるため、bare identifier での
  // 呼び出しに備えてここでも宣言しておく。
  var openEquipManager: LegacyFn;

  // monster-lore.ts (図鑑「設定」の段階解放。定義元は monster-lore.ts で、
  // save.ts / battle-commands.ts / party.ts 等から bare identifier で参照される)
  var recordLoreMaxLevel: LegacyFn;
  var recordLoreBossDefeat: LegacyFn;
  var foldLegacyLoreBossDefeats: LegacyFn;
  var sanitizeLoreCountRecord: LegacyFn;
}

