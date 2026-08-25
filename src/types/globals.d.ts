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

  interface Window {
    [key: string]: any;
  }

  // Three.js r128 and vendor post-processing addons.
  var THREE: any;

  // Core game state.
  // NOTE (2026/08/24): party / box / TRAINER / takeoFighter / sweetPotatoFighter /
  // takeoGuestActive / sweetPotatoGuestActive / fieldPartyModels は party.ts で
  // 実型定義済みのため削除。
  var player: any;
  var coins: number;
  var diamonds: number;
  // NOTE (2026/08/24): playerEquipInventory / takeoRecruited / takeoAffinity /
  // stamina / lastStaminaTick / fishCount / fishFoodCount / baitCount /
  // fishingRodTier / dailyQuizCount / dailyQuizResetAt / updateCurrencyUI /
  // updateFishUI / updateStaminaUI / regenStamina / consumeStamina /
  // renderPartyRoster / renderBoxRoster / updateInventoryUI は island.ts で
  // 実型定義済みのため削除。

  // Scene and battle state.
  var scene: any;
  var camera: any;
  var renderer: any;
  var sun: any;
  // NOTE (2026/08/25): battleScene / battleCamera / battleRenderer / battleState / allyModels / currentEnemy は
  // battle-scene.ts で実型定義済みのため削除。
  // NOTE (2026/08/25): activeFighter / turnQueue / queuedFighters / pendingActions / nextActor は
  // battle-ui.ts で実型定義済みのため削除。
  // NOTE (2026/08/25): enemies は maze-render.ts で実型定義済みのため削除。

  // Save, story, freshness, and stomach APIs.
  // NOTE (2026/08/24): saveGame / loadGame / migrateSaveData は save.ts で実型定義済み。
  // NOTE (2026/08/25): storyFlags / STORY / showDialogue / showDialogueOnce / scopedStoryTimeout
  // は story.ts で実型定義済みのため削除。
  // NOTE (2026/08/24): showToast は party.ts で実型定義済みのため削除。
  // FRESHNESS_TABLE / FRESHNESS_STATUS / tickFreshness系 / SFX は
  // config.ts・audio.ts・freshness.ts で実型定義済み(下記NOTE参照)。
  // getStomachDepletedHelpMessage / requestEatFish / requestEatFromBox / updateMealCountBadge
  // は stomach.ts で実型定義済み(下記NOTEも参照)。
  // regenStamina / consumeStamina は island.ts で実型定義済みのため削除。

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
  var ENEMY_TYPES: any[];
  // NOTE (2026/08/24 フェーズ2作業中の発見): EMERGENCY_FOOD_COOLDOWN_MS は
  // stomach.ts の2箇所で `typeof EMERGENCY_FOOD_COOLDOWN_MS === 'number' ? ... : HOUR_MS`
  // という防御的な参照のされ方をしているが、実際にはコード全体のどこにも
  // このグローバル定数は定義されていない(config.ts にも存在しない)。
  // つまり現状は常にHOUR_MS(1時間)にフォールバックしている。
  // コメントには「EMERGENCY_FOOD_COOLDOWN_MS = ゲーム内1日ぶん」という
  // 意図が書かれているため、本来はDAY_MS等を使った専用定数を用意する
  // 予定だったのが実装漏れになっている可能性が高い(既存の挙動なので、
  // このフェーズ2の型付け作業では動作を変えずambient宣言だけ足している)。
  var EMERGENCY_FOOD_COOLDOWN_MS: number | undefined;

  // Maze state and operations.
  // NOTE (2026/08/25): obstacles / stageDecorations / bossGate / torches / openedChestIds /
  // stageSecrets / currentStageNo / mazeSceneGeneration / currentMazeGrid / exploredCells /
  // setupMazeFloor / setupStageVillage / setupBossArena / spawnEnemy / spawnBoss /
  // reloadCurrentStage / renderMinimap / updateExploration / updateStageInteractables は
  // maze-render.ts / maze-generate.ts で実型定義済みのため削除。

  // Cross-file party, model, UI, and battle functions.
  // NOTE (2026/08/24): addFieldFollower / updateFieldFollowers / updatePartyPanel /
  // normalizeEquipmentOwners は party.ts で実型定義済みのため削除。
  var addAuraRing: LegacyFn;
  var addOutline: LegacyFn;
  var attachEquipmentVisuals: LegacyFn;
  var buildTrainerModel: LegacyFn;
  var buildVillagerNPC: LegacyFn;
  var buildTakeoNPC: LegacyFn;
  var buildSweetPotatoNPC: LegacyFn;
  var buildSquidMerchantNPC: LegacyFn;
  var buildFusionMerchantNPC: LegacyFn;
  var rebuildTrainerVisual: LegacyFn;
  var updateWalkAnimation: LegacyFn;
  // NOTE (2026/08/25): log / updateAllyHpList / startBattle / actuallyStartBattle / resolveRound /
  // queueAction / setActionButtons / updateCommandUI / updateHpBar / performEnemyAction / performBossUltimate は
  // battle-ui.ts で実型定義済みのため削除。
  var triggerScreenFlashGlobal: LegacyFn;
  // updateMealCountBadge は stomach.ts で実型定義済み。
  // updateInventoryUI / updateCurrencyUI / updateFishUI / updateStaminaUI /
  // renderPartyRoster / renderBoxRoster は island.ts で実型定義済みのため削除。
  // models-scenery.ts の島の建物・小物ビルダー群 (island.ts から参照)
  var buildIslandFountain: LegacyFn;
  var buildShopBuilding: LegacyFn;
  var buildHouseBuilding: LegacyFn;
  var buildDiamondShopBuilding: LegacyFn;
  var buildLamppost: LegacyFn;
  var buildBench: LegacyFn;
  var buildPalmTree: LegacyFn;
  var buildPortDock: LegacyFn;
  var buildFishingDock: LegacyFn;
  // NOTE (2026/08/25): showDamagePopup / showSkillBanner / placeBattleModels は battle-scene.ts で実型定義済み。
  // NOTE (2026/08/25): showAllyModel / setBattleCameraMode / triggerBattleFlash / triggerCameraShake は battle-camera.ts で実型定義済み。
  // NOTE (2026/08/25): triggerAttackMotion / updateAttackMotions / spawnElementEffect / spawnHealEffect / spawnReviveEffect は battle-effects.ts で実型定義済み。

  // Dynamically named stage setup functions remain loose until stage files are
  // converted to modules.
  // NOTE (2026/08/25): setupStage1 〜 setupStage5 は maze-stage1.ts 〜 maze-stage5.ts で実型定義済みのため削除。
  var setupStage6: LegacyFn;
  var setupStage7: LegacyFn;
  var setupStage8: LegacyFn;
  var setupStage9: LegacyFn;
  var setupStage10: LegacyFn;
  var setupStage11: LegacyFn;
  var setupStage12: LegacyFn;
  var setupStage13: LegacyFn;

  // save.ts で参照するグローバル変数 (2026/08/24 フェーズ2 save.ts 型付けに伴い追加)
  var stageProofs: number;
  // storyItems は maze-render.ts で実型定義済み。
  // lastStaminaTick は island.ts で実型定義済みのため削除。
  var OFFLINE_DECAY_CAP_MS: number;
  // exStageState: EX_STAGESのmap結果。EX_STAGES自体は config.ts で定義済み。
  var exStageState: { unlocked: boolean; cleared: boolean }[];
  // consumables / POTION_HEAL / REVIVE_HEAL_PCT は battle-commands.ts で定義・実型定義済み。
  // escapeHtml / bossReturnTimeoutId / bossReturnScheduled は battle-ui.ts で定義・実型定義済み。
  // NOTE: EX_STAGES / discoveredMonsters / caughtMonsters / seenEvolvedMonsters /
  //        caughtCounts / clearedCorridors は config.ts で実型定義済みのため削除。
  // NOTE: isFreshnessTarget は freshness.ts で実型定義済みのため削除。
  // NOTE: updateMealCountBadge / dailyEatCount / dailyEatWindowStart / pendingFoodPoisons は
  //        stomach.ts で実型定義済みのため削除。
  // dailyQuizCount / dailyQuizResetAt は island.ts で実型定義済みのため削除。

  // island.ts 型付け (2026/08/25 フェーズ2) に伴い追加。
  // 以下はまだ tsconfig include 対象外の他ファイルが定義元のグローバル。
  // main.ts
  var keys: Record<string, boolean>;
  // story.ts (dialogueOpen は story.ts で実型定義済み)
  // models-trainer.ts
  var buildFusionMerchantNPC: LegacyFn;
  // main.ts / maze-generate.ts の演出系
  var triggerFieldRumble: LegacyFn;
  var resetFieldAtmosphere: LegacyFn;
  // maze-*.ts (回廊・祭壇・ボス帰還・EXステージ関連の状態とAPI。各stageファイルが定義元)
  var altarGates: any[];
  var altarReturnTimeoutId: ReturnType<typeof setTimeout> | null;
  var gateConfirmOpen: boolean;
  var chestConfirmOpen: boolean;
  var healSpotConfirmOpen: boolean;
  var enterExArena: LegacyFn;
  var unlockExStage: LegacyFn;
  // island.ts が window.openEquipManager として定義する自ファイル内グローバル。
  // 他ファイルの onclick="" 文字列から参照されるため、bare identifier での
  // 呼び出しに備えてここでも宣言しておく。
  var openEquipManager: LegacyFn;
}

