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
  var party: any[];
  var box: any[];
  var player: any;
  var playerEquipInventory: any;
  var TRAINER: any;
  var takeoFighter: any;
  var sweetPotatoFighter: any;
  var takeoGuestActive: boolean;
  var sweetPotatoGuestActive: boolean;
  var takeoRecruited: boolean;
  var takeoAffinity: number;
  var stamina: number;
  var fishCount: number;
  var fishFoodCount: number;
  var baitCount: number;
  var fishingRodTier: number;
  var coins: number;
  var diamonds: number;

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
  var showToast: LegacyFn;
  // FRESHNESS_TABLE / FRESHNESS_STATUS / tickFreshness系 / SFX は
  // config.ts・audio.ts・freshness.ts で実型定義済み(下記NOTE参照)。
  // getStomachDepletedHelpMessage / requestEatFish / requestEatFromBox / updateMealCountBadge
  // は stomach.ts で実型定義済み(下記NOTEも参照)。
  var regenStamina: LegacyFn;
  var consumeStamina: LegacyFn;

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
  var addFieldFollower: LegacyFn;
  var addAuraRing: LegacyFn;
  var addOutline: LegacyFn;
  var attachEquipmentVisuals: LegacyFn;
  var buildTrainerModel: LegacyFn;
  var buildVillagerNPC: LegacyFn;
  var buildTakeoNPC: LegacyFn;
  var buildSweetPotatoNPC: LegacyFn;
  var buildSquidMerchantNPC: LegacyFn;
  var rebuildTrainerVisual: LegacyFn;
  var updateWalkAnimation: LegacyFn;
  var updateFieldFollowers: LegacyFn;
  var updatePartyPanel: LegacyFn;
  var updateInventoryUI: LegacyFn;
  var updateCurrencyUI: LegacyFn;
  var updateFishUI: LegacyFn;
  var updateStaminaUI: LegacyFn;
  // updateMealCountBadge は stomach.ts で実型定義済み。
  var renderPartyRoster: LegacyFn;
  var renderBoxRoster: LegacyFn;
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
  var lastStaminaTick: number;
  var fieldPartyModels: any[];
  var OFFLINE_DECAY_CAP_MS: number;
  var normalizeEquipmentOwners: LegacyFn;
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
  var dailyQuizCount: number;
  var dailyQuizResetAt: number;
}
