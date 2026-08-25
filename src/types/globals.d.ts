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
  var battleScene: any;
  var battleCamera: any;
  var battleRenderer: any;
  var battleState: any;
  var activeFighter: any;
  var turnQueue: any[];
  var queuedFighters: any[];
  var pendingActions: any[];
  var nextActor: LegacyFn;
  var enemies: any[];
  var allyModels: any[];
  var currentEnemy: LegacyFn;

  // Save, story, freshness, and stomach APIs.
  // NOTE (2026/08/24): saveGame / loadGame / migrateSaveData は save.ts で実型定義済み。
  // ここに残すと TS2300(Duplicate identifier) になるため削除。
  var storyFlags: Record<string, boolean>;
  var STORY: any;
  var showDialogue: LegacyFn;
  var showDialogueOnce: LegacyFn;
  var scopedStoryTimeout: LegacyFn;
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
  var obstacles: any[];
  var stageDecorations: any[];
  var bossGate: any;
  var torches: any[];
  var openedChestIds: Set<string>;
  var stageSecrets: any[];
  var currentStageNo: number | null;
  var mazeSceneGeneration: number;
  var currentMazeGrid: any;
  var exploredCells: any[];
  var setupMazeFloor: LegacyFn;
  var setupStageVillage: LegacyFn;
  var setupBossArena: LegacyFn;
  var spawnEnemy: LegacyFn;
  var spawnBoss: LegacyFn;
  var reloadCurrentStage: LegacyFn;
  var renderMinimap: LegacyFn;
  var updateExploration: LegacyFn;
  var updateStageInteractables: LegacyFn;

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
  var log: LegacyFn;
  var updateAllyHpList: LegacyFn;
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
  var startBattle: LegacyFn;
  var actuallyStartBattle: LegacyFn;
  var resolveRound: LegacyFn;
  var queueAction: LegacyFn;
  var setActionButtons: LegacyFn;
  var updateCommandUI: LegacyFn;
  var updateHpBar: LegacyFn;
  var showDamagePopup: LegacyFn;
  var showSkillBanner: LegacyFn;
  var placeBattleModels: LegacyFn;
  var showAllyModel: LegacyFn;
  var setBattleCameraMode: LegacyFn;
  var triggerBattleFlash: LegacyFn;
  var triggerCameraShake: LegacyFn;
  var triggerAttackMotion: LegacyFn;
  var updateAttackMotions: LegacyFn;
  var spawnElementEffect: LegacyFn;
  var spawnHealEffect: LegacyFn;
  var spawnReviveEffect: LegacyFn;
  var performEnemyAction: LegacyFn;
  var performBossUltimate: LegacyFn;

  // Dynamically named stage setup functions remain loose until stage files are
  // converted to modules.
  var setupStage1: LegacyFn;
  var setupStage2: LegacyFn;
  var setupStage3: LegacyFn;
  var setupStage4: LegacyFn;
  var setupStage5: LegacyFn;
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
  var storyItems: Set<string>;
  // lastStaminaTick は island.ts で実型定義済みのため削除。
  var OFFLINE_DECAY_CAP_MS: number;
  // exStageState: EX_STAGESのmap結果。EX_STAGES自体は config.ts で定義済み。
  var exStageState: { unlocked: boolean; cleared: boolean }[];
  // consumables は battle-commands.ts で定義。battle-commands.ts が tsconfig include に
  // 追加されるまでの間はここで宣言する。
  var consumables: { potion: number; revive: number; catchInsurance: number; mpPotion: number };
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
  // story.ts
  var dialogueOpen: boolean;
  // battle-commands.ts
  var POTION_HEAL: number;
  var REVIVE_HEAL_PCT: number;
  // battle-scene.ts
  var STAGE_BG_IMAGES: Record<string, string>;
  // timing-ring.ts (tsconfig include 対象外のため export された実体を直接は見えない)
  var createTimingRing: LegacyFn;
  // models-trainer.ts
  var buildFusionMerchantNPC: LegacyFn;
  // knowledge.ts
  var getMonsterKnowledgeEntries: LegacyFn;
  var getMonsterKnowledgeLine: LegacyFn;
  var getFoodSafetyKnowledgeEntries: LegacyFn;
  var getRandomQuizQuestion: LegacyFn;
  // story-entrance.ts / story.ts (タケオ・シャッフルさんのセリフ取得)
  var getTakeoFishGiftLines: LegacyFn;
  var getTakeoLines: LegacyFn;
  var getFusionShopExplainLines: LegacyFn;
  var getFusionShopMerchantIntroLines: LegacyFn;
  var showTakeoIslandTutorial: LegacyFn;
  // main.ts / maze-generate.ts の演出系
  var triggerFieldRumble: LegacyFn;
  var resetFieldAtmosphere: LegacyFn;
  var escapeHtml: LegacyFn;
  // maze-*.ts (回廊・祭壇・ボス帰還・EXステージ関連の状態とAPI。各stageファイルが定義元)
  var currentMapMode: string | null;
  var shrineGates: any[];
  var altarGates: any[];
  var corridorReturnState: any;
  var corridorUsedForStage: any;
  var altarReturnTimeoutId: ReturnType<typeof setTimeout> | null;
  var bossReturnTimeoutId: ReturnType<typeof setTimeout> | null;
  var bossReturnScheduled: boolean;
  var gateConfirmOpen: boolean;
  var corridorGateConfirmOpen: boolean;
  var chestConfirmOpen: boolean;
  var healSpotConfirmOpen: boolean;
  var minimapZoomOpen: boolean;
  var enterExArena: LegacyFn;
  var unlockExStage: LegacyFn;
  var shineShrineHonden: LegacyFn;
  // island.ts が window.openEquipManager として定義する自ファイル内グローバル。
  // 他ファイルの onclick="" 文字列から参照されるため、bare identifier での
  // 呼び出しに備えてここでも宣言しておく。
  var openEquipManager: LegacyFn;
}

