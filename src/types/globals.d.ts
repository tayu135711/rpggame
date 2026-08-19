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
  var saveGame: LegacyFn;
  var loadGame: LegacyFn;
  var migrateSaveData: LegacyFn;
  var storyFlags: Record<string, boolean>;
  var STORY: any;
  var showDialogue: LegacyFn;
  var showDialogueOnce: LegacyFn;
  var scopedStoryTimeout: LegacyFn;
  var showToast: LegacyFn;
  var FRESHNESS_TABLE: any;
  var FRESHNESS_STATUS: any;
  var tickFreshness: LegacyFn;
  var tickAllFreshness: LegacyFn;
  var getFreshnessStatus: LegacyFn;
  var getFreshnessEffects: LegacyFn;
  var getFreshnessAtkMult: LegacyFn;
  var isFreshnessTarget: LegacyFn;
  var getFoodCategory: LegacyFn;
  var getStomachDepletedHelpMessage: LegacyFn;
  var requestEatFish: LegacyFn;
  var requestEatFromBox: LegacyFn;
  var regenStamina: LegacyFn;
  var consumeStamina: LegacyFn;

  // Shared configuration and data tables.
  var SFX: any;
  var BGM_PATHS: any;
  var ENEMY_TYPES: any[];
  var STAGES: any[];
  var ELEMENT_AFFINITY: any;
  var ELEMENT_COLORS: any;
  var ELEMENT_NAMES: any;
  var ELEMENT_SKILLS: any;
  var ALLY_DEX_PROFILES: any;
  var ALLY_SKILL_PROFILES: any;
  var EVOLUTION_ALLOWED_NAMES: Set<string>;
  var EVOLVED_SKILL_PROFILES: any;
  var MAX_PARTY: number;
  var MAX_LEVEL: number;
  var MAX_STAMINA: number;
  var SKILL_MP_MAX: number;
  var EVOLVE_LEVEL: number;
  var SAVE_KEY: string;
  var SAVE_VERSION: number;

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
  var updateMealCountBadge: LegacyFn;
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
}
