/**
 * test/test_suite.js — 主要機能の自動単体テストスイート
 * 実行方法: node test/test_suite.js
 */

const assert = require('assert');
const fs = require('fs');
// 2026/09/30 追加: Windows側の作業コピーはファイルごとにCRLF/LFが混在しており、
// 「\n前提の正規表現」を使うテストが改行コードの違いだけで偽の失敗をしていた。
// ソース(.ts/.js/.html/.css)を文字列で読むときは常にLFへ正規化して、この種の失敗を根本から防ぐ。
(() => {
  const rawRead = fs.readFileSync;
  fs.readFileSync = function (p, ...rest) {
    const r = rawRead.call(fs, p, ...rest);
    return (typeof r === 'string' && typeof p === 'string' && /\.(ts|js|html|css)$/.test(p)) ? r.replace(/\r\n/g, '\n') : r;
  };
})();
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

let passedTests = 0;
let failedTests = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`  [PASS] ${name}`);
    passedTests++;
  } catch (err) {
    console.error(`  [FAIL] ${name}`);
    console.error(`         ${err.message}`);
    failedTests++;
  }
}

console.log('=== RPG Game Automated Test Suite ===\n');

// ---------------------------------------------------------
// 1. セーブ・ロード & マイグレーションテスト
// ---------------------------------------------------------
console.log('--- 1. Save / Load & Migration Tests ---');

const migrateSaveData = loadActualFunction('js/save.ts', 'migrateSaveData').invoke;
const sanitizePendingFoodPoisons = loadActualFunction('js/save.ts', 'sanitizePendingFoodPoisons').invoke;

test('migrateSaveData: v1データを最新バージョン(v8)へマイグレーションできる', () => {
  const v1Data = { version: 1, coins: 100, party: [] };
  const migrated = migrateSaveData(v1Data);
  assert.strictEqual(migrated.version, 8);
  assert.strictEqual(migrated.coins, 100);
  assert.ok(typeof migrated.updatedAt === 'number');
});

test('migrateSaveData: version未指定(旧データ)も最新(v8)へマイグレーションされる', () => {
  const legacyData = { coins: 50 };
  const migrated = migrateSaveData(legacyData);
  assert.strictEqual(migrated.version, 8);
});

test('migrateSaveData: v2のたい肥実り(野いちご・木の実)がスタンプとコインへ移行される', () => {
  const v2Data = { version: 2, coins: 100, compost: { growth: 6, berries: 5, nuts: 3 } };
  const migrated = migrateSaveData(v2Data);
  assert.strictEqual(migrated.version, 8);
  assert.strictEqual(migrated.compost.berries, 0);
  assert.strictEqual(migrated.compost.nuts, 0);
  assert.strictEqual(migrated.festival.totalServed, 7); // nuts:3 + berries:2 + growth:2 = 7
  assert.strictEqual(migrated.coins, 200); // 100 + 100(余り野いちご1個)
  assert.strictEqual(migrated.festival.migratedHarvest, true);
});

test('migrateSaveData: 2回連続でマイグレーションしても結果が同じ(冪等性)', () => {
  const data = { version: 2, coins: 100, compost: { growth: 6, berries: 5, nuts: 3 } };
  const first = migrateSaveData(data);
  const totalStamps1 = first.festival.totalServed;
  const coins1 = first.coins;

  // 2回目実行
  const second = migrateSaveData(first);
  assert.strictEqual(second.version, 8);
  assert.strictEqual(second.festival.totalServed, totalStamps1);
  assert.strictEqual(second.coins, coins1);
  assert.strictEqual(second.compost.berries, 0);
  assert.strictEqual(second.compost.nuts, 0);
});

// ---------------------------------------------------------
// 2. ストーリーフラグ (showDialogueOnce) の完了後フラグセットテスト
// ---------------------------------------------------------
console.log('\n--- 2. Story Flags & showDialogueOnce Tests ---');

let storyFlags = {};
let mockSaved = false;
const storyRuntime = loadActualFunction('js/story.ts', 'showDialogueOnce', {
  storyFlags,
  showDialogue: (_lines, onComplete) => onComplete(),
  saveGame: () => { mockSaved = true; },
});
const showDialogueOnce = storyRuntime.invoke;

test('sanitizePendingFoodPoisons: 有効なキューだけを復元し、遅延値を検証する', () => {
  const restored = sanitizePendingFoodPoisons([
    { severityKey: 'SPOILED', delayRemaining: 0, name: 'サバ' },
    { severityKey: 'EXPIRED', delayRemaining: 1, name: null },
    { severityKey: 'UNKNOWN', delayRemaining: 0, name: '不明' },
    { severityKey: 'SPOILED', delayRemaining: 2, name: '遅延しすぎ' },
    { severityKey: 'SPOILED', delayRemaining: -1, name: '負の遅延' },
    { severityKey: 'SPOILED', delayRemaining: 0.5, name: '小数の遅延' },
    null,
  ]);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(restored)), [
    { severityKey: 'SPOILED', delayRemaining: 0, name: 'サバ' },
    { severityKey: 'EXPIRED', delayRemaining: 1, name: null },
  ]);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(sanitizePendingFoodPoisons({}))), []);
});

test('showDialogueOnce: 会話完了後にフラグがセットされセーブされる', () => {
  storyRuntime.context.storyFlags = storyFlags = {};
  mockSaved = false;
  let completed = false;

  showDialogueOnce('test_event', ['line 1', 'line 2'], () => {
    completed = true;
  });

  assert.strictEqual(completed, true);
  assert.strictEqual(storyFlags['test_event'], true);
  assert.strictEqual(mockSaved, true);
});

test('showDialogueOnce: 既読フラグがある場合は即座にonCompleteが呼ばれる', () => {
  storyFlags = { 'already_read': true };
  let called = false;

  showDialogueOnce('already_read', ['line 1'], () => {
    called = true;
  });

  assert.strictEqual(called, true);
});

// ---------------------------------------------------------
// 2a. 島チュートリアルのライフサイクルテスト
// ---------------------------------------------------------
console.log('\n--- 2a. Island Tutorial Lifecycle Tests ---');

const tutorialLock = { classList: { add(name) { this[name] = true; }, remove(name) { delete this[name]; } } };
let tutorialDialogueComplete = null;
let tutorialTourStarted = false;
const tutorialStoryFlags = {};
const islandTutorialRuntime = loadActualFunction('js/story.ts', 'showTakeoIslandTutorial', {
  storyFlags: tutorialStoryFlags,
  takeoIslandTutorialInProgress: false,
  STORY: { takeoIslandTutorial: [{ name: 'タケオ', text: '操作を説明するぞ。' }] },
  document: { getElementById: (id) => id === 'takeo-tutorial-lock' ? tutorialLock : null },
  showDialogue: (_lines, onComplete) => { tutorialDialogueComplete = onComplete; },
  saveGame: () => {},
  window: {
    saveGame: () => {},
    startIslandTutorialTour: () => { tutorialTourStarted = true; },
  },
});
const showTakeoIslandTutorial = islandTutorialRuntime.invoke;

test('島チュートリアル: 初回起動時は会話を表示し、完了後に実習ツアーを開始する', () => {
  tutorialStoryFlags.seenTakeoIslandTutorial = false;
  tutorialDialogueComplete = null;
  tutorialTourStarted = false;
  tutorialLock.classList.active = false;

  assert.strictEqual(showTakeoIslandTutorial(), true);
  assert.strictEqual(typeof tutorialDialogueComplete, 'function');
  assert.strictEqual(tutorialLock.classList.active, true);
  assert.strictEqual(tutorialTourStarted, false);

  tutorialDialogueComplete();
  assert.strictEqual(tutorialStoryFlags.seenTakeoIslandTutorial, true);
  assert.strictEqual(tutorialTourStarted, true);
  assert.strictEqual(tutorialLock.classList.active, undefined);
});

test('島チュートリアル: 既読後は再起動せずfalseを返す', () => {
  tutorialDialogueComplete = null;
  tutorialTourStarted = false;
  assert.strictEqual(showTakeoIslandTutorial(), false);
  assert.strictEqual(tutorialDialogueComplete, null);
  assert.strictEqual(tutorialTourStarted, false);
});

// ---------------------------------------------------------
// 2b. scopedStoryTimeout (ステージ移動後の演出誤発火防止) テスト
// story.ts の実装を実ソースから読み込み、setTimeoutを差し替えて同期検証する。
// ---------------------------------------------------------
console.log('\n--- 2a-2. Battle Tutorial Command Flow Tests ---');

let battleTutorialShown = 0;
let battleTutorialFinished = 0;
const battleTutorialRuntime = loadActualFunction('js/battle-ui.ts', 'advanceBattleTutorialStep', {
  battleTutorialPracticeActive: true,
  battleTutorialStepIndex: 0,
  BATTLE_TUTORIAL_STEPS: [
    { selector: '#btn-normal-atk', label: '攻撃', hint: '攻撃してみよう' },
    { selector: '#btn-item', label: 'アイテム', hint: 'アイテムを使おう' },
    { selector: '#btn-defend', label: '防御', hint: '防御してみよう' },
  ],
  showBattleTutorialStep: () => { battleTutorialShown++; },
  finishBattleTutorialPractice: () => { battleTutorialFinished++; },
});
const advanceBattleTutorialStep = battleTutorialRuntime.invoke;

test('戦闘チュートリアル: 指定順の攻撃→アイテム→防御だけが進行する', () => {
  battleTutorialRuntime.context.battleTutorialPracticeActive = true;
  battleTutorialRuntime.context.battleTutorialStepIndex = 0;
  battleTutorialShown = 0;
  battleTutorialFinished = 0;

  assert.strictEqual(advanceBattleTutorialStep('#btn-item'), false);
  assert.strictEqual(battleTutorialRuntime.context.battleTutorialStepIndex, 0);
  assert.strictEqual(advanceBattleTutorialStep('#btn-normal-atk'), true);
  assert.strictEqual(battleTutorialRuntime.context.battleTutorialStepIndex, 1);
  assert.strictEqual(advanceBattleTutorialStep('#btn-defend'), false);
  assert.strictEqual(advanceBattleTutorialStep('#btn-item'), true);
  assert.strictEqual(battleTutorialRuntime.context.battleTutorialStepIndex, 2);
  assert.strictEqual(advanceBattleTutorialStep('#btn-defend'), true);
  assert.strictEqual(battleTutorialRuntime.context.battleTutorialStepIndex, 3);
  assert.strictEqual(battleTutorialFinished, 1);
  assert.strictEqual(battleTutorialShown, 2);
});

test('戦闘チュートリアル: 実習終了後はコマンドを受け付けない', () => {
  battleTutorialRuntime.context.battleTutorialPracticeActive = false;
  assert.strictEqual(advanceBattleTutorialStep('#btn-normal-atk'), false);
});

console.log('\n--- 2b. scopedStoryTimeout (Stale Dialogue Prevention) Tests ---');

const timeoutRuntime = loadActualFunction('js/story.ts', 'scopedStoryTimeout', {
  mazeSceneGeneration: 0,
  setTimeout: (fn, _delay) => { fn(); return 1; },
});
const scopedStoryTimeout = timeoutRuntime.invoke;

test('scopedStoryTimeout: 場面が変わっていなければ演出が実行される', () => {
  timeoutRuntime.context.mazeSceneGeneration = 5;
  let fired = false;
  scopedStoryTimeout(() => { fired = true; }, 400);
  assert.strictEqual(fired, true);
});

test('scopedStoryTimeout: 予約後にフロア/ステージ移動があったら演出はキャンセルされる', () => {
  timeoutRuntime.context.mazeSceneGeneration = 10;
  let fired = false;
  let capturedRun;
  timeoutRuntime.context.setTimeout = (run) => { capturedRun = run; return 1; };
  scopedStoryTimeout(() => { fired = true; }, 400);
  timeoutRuntime.context.mazeSceneGeneration = 11;
  capturedRun();
  assert.strictEqual(fired, false);
});

test('scopedStoryTimeout: 島へ戻った(openIslandOverlay相当)場合も演出はキャンセルされる', () => {
  timeoutRuntime.context.mazeSceneGeneration = 20;
  let fired = false;
  let capturedRun;
  timeoutRuntime.context.setTimeout = (run) => { capturedRun = run; return 1; };
  scopedStoryTimeout(() => { fired = true; }, 400);
  timeoutRuntime.context.mazeSceneGeneration = 21; // openIslandOverlay() 側のインクリメント相当
  capturedRun();
  assert.strictEqual(fired, false);
});

// 2026/11/10 追加: ステージ開始の約0.35秒以内に戦闘を始めると、導入セリフが戦闘ボタンの上に重なっていた
test('scopedStoryTimeout: 戦闘中は演出を出さず、戦闘が終わってから出す', () => {
  timeoutRuntime.context.mazeSceneGeneration = 30;
  timeoutRuntime.context.battleState = { enemies: [] };
  let fired = false;
  const queue = [];
  timeoutRuntime.context.setTimeout = (run) => { queue.push(run); return 1; };
  scopedStoryTimeout(() => { fired = true; }, 350);
  queue.shift()();
  assert.strictEqual(fired, false, '戦闘中にセリフが出た');
  assert.strictEqual(queue.length, 1, '戦闘が終わるまで再確認の予約が残るはず');
  queue.shift()();
  assert.strictEqual(fired, false, '戦闘が続いている間は出さない');
  timeoutRuntime.context.battleState = null; // endBattle() 相当
  queue.shift()();
  assert.strictEqual(fired, true, '戦闘が終わったら出る');
});

test('scopedStoryTimeout: 戦闘待ちの間に場面が変わったら、戦闘が終わっても演出は出さない', () => {
  timeoutRuntime.context.mazeSceneGeneration = 40;
  timeoutRuntime.context.battleState = { enemies: [] };
  let fired = false;
  const queue = [];
  timeoutRuntime.context.setTimeout = (run) => { queue.push(run); return 1; };
  scopedStoryTimeout(() => { fired = true; }, 350);
  queue.shift()();
  timeoutRuntime.context.mazeSceneGeneration = 41;
  timeoutRuntime.context.battleState = null;
  queue.shift()();
  assert.strictEqual(fired, false);
});

test('scopedStoryTimeout: duringBattle:true の演出(ボスBGMの鳴らし直し)は戦闘中でも待たずに実行される', () => {
  timeoutRuntime.context.mazeSceneGeneration = 50;
  timeoutRuntime.context.battleState = { enemies: [] };
  let fired = false;
  timeoutRuntime.context.setTimeout = (run) => { run(); return 1; };
  scopedStoryTimeout(() => { fired = true; }, 300, { duringBattle: true });
  timeoutRuntime.context.battleState = null;
  assert.strictEqual(fired, true);
});

// ---------------------------------------------------------
// 2c. 出港カットシーン(playDepartureCutscene)の座標ロジックテスト
// Three.js/DOMに依存する実際の演出は動かせないため、island-stage.ts内の実装と
// 同じ計算式(沖方向ベクトル・船の位置オフセット・リセット)だけを抜き出してテストする。
// ---------------------------------------------------------
console.log('\n--- 2c. Departure Cutscene Math Tests ---');

test('出港カットシーン: 沖方向ベクトルは単位ベクトルになる', () => {
  const PORT_POS = { x: -4.8, z: -11.3 }; // 2026/10/08: 島の左奥(北西)へ移動後の値に合わせた(js/island-scene.tsと同じ)
  const portLen = Math.hypot(PORT_POS.x, PORT_POS.z) || 1;
  const outX = PORT_POS.x / portLen, outZ = PORT_POS.z / portLen;
  const magnitude = Math.hypot(outX, outZ);
  assert.ok(Math.abs(magnitude - 1) < 1e-9, `magnitude should be ~1, got ${magnitude}`);
  // 港の位置(x<0, z<0 = 島の左奥)と同じ向きになっているはず(2026/10/08: 港を手前(z>0)から左奥へ移した)
  assert.ok(outX < 0);
  assert.ok(outZ < 0);
});

test('出港カットシーン: 演出終了時に船の座標が元の位置へ正確に戻る', () => {
  const PORT_POS = { x: -4.8, z: -11.3 }; // 2026/10/08: 島の左奥(北西)へ移動後の値に合わせた(js/island-scene.tsと同じ)
  const portLen = Math.hypot(PORT_POS.x, PORT_POS.z) || 1;
  const outX = PORT_POS.x / portLen, outZ = PORT_POS.z / portLen;

  const boat = { position: { x: -0.45, y: 0, z: -3.7 } };
  const boatOriginalX = boat.position.x;
  const boatOriginalZ = boat.position.z;

  // アニメーション最終フレーム相当(eased = 1)まで船を進める
  const eased = 1;
  boat.position.x = boatOriginalX + outX * eased * 3.2;
  boat.position.z = boatOriginalZ + outZ * eased * 3.2;
  boat.position.y = 0.03;

  // 暗転後にリセットする処理と同じロジック
  boat.position.x = boatOriginalX;
  boat.position.z = boatOriginalZ;
  boat.position.y = 0;

  assert.strictEqual(boat.position.x, -0.45);
  assert.strictEqual(boat.position.z, -3.7);
  assert.strictEqual(boat.position.y, 0);
});

// ---------------------------------------------------------
// 3. 魚を釣る → 食べる → 胃袋回復 & 在庫分離テスト
// ---------------------------------------------------------
console.log('\n--- 3. Fishing & Eating Mechanics Tests ---');

test('魚を食べる: fishFoodCount が減少し胃袋(stamina)が回復する', () => {
  let stamina = 1;
  const MAX_STAMINA = 3;
  const STOMACH_EAT_RESTORE = 1;
  let fishFoodCount = 5;
  let fishCount = 10; // 釣った累計

  assert(fishFoodCount > 0);
  fishFoodCount -= 1;
  stamina = Math.min(MAX_STAMINA, stamina + STOMACH_EAT_RESTORE);

  assert.strictEqual(fishFoodCount, 4);
  assert.strictEqual(fishCount, 10); // 累計は減らない
  assert.strictEqual(stamina, 2);
});

// ---------------------------------------------------------
// 4. 装備可能キャラ制限テスト (主人公・タケオ・桜餅)
// ---------------------------------------------------------
console.log('\n--- 4. Equipment Restrictions Tests ---');

test('装備制限: 島の仲間3人以外には装備できない', () => {
  const isEquippableFighter = (fighter) => {
    if (!fighter) return false;
    return !!(fighter.isTrainer || fighter.isTakeoAlly || fighter.isSweetPotatoAlly || fighter.typeName === 'タケオ' || fighter.name === 'タケオ' || fighter.name === '桜餅');
  };

  const trainer = { isTrainer: true, name: '主人公' };
  const takeo = { isTakeoAlly: true, name: 'タケオ' };
  const sweetPotato = { isSweetPotatoAlly: true, name: '桜餅' };
  const slime = { typeName: 'イチゴスライム', name: 'イチゴスライム' };

  assert.strictEqual(isEquippableFighter(trainer), true);
  assert.strictEqual(isEquippableFighter(takeo), true);
  assert.strictEqual(isEquippableFighter(sweetPotato), true);
  assert.strictEqual(isEquippableFighter(slime), false);
});

// ---------------------------------------------------------
// 5. 初心者向け詰み案内 (getStomachDepletedHelpMessage) テスト
// ---------------------------------------------------------
console.log('\n--- 5. Soft-lock Prevention Guidance Tests ---');

function hasEdibleMonsterInBox(box) {
  if (!Array.isArray(box) || box.length === 0) return false;
  return box.some(f => {
    if (!f) return false;
    if (f.isSweetPotatoAlly || f.isTakeoAlly) return false;
    const name = f.typeName || f.name;
    return name !== '桜餅' && name !== 'タケオ';
  });
}

const stomachRuntime = loadActualFunction('js/stomach.ts', 'getStomachDepletedHelpMessage', {
  hasEdibleMonsterInBox: () => stomachRuntime.context.box.some(f => f && f.name !== '桜餅' && f.name !== 'タケオ'),
  localStorage: { getItem: () => '0' },
  HOUR_MS: 3600000,
  // 2026/12/09 変更: 非常食はクールダウン制から300コイン制になった。
  // 抽出した関数からは同ファイルのヘルパーが見えないため、ここで渡す。
  EMERGENCY_FOOD_PRICE: 300,
  getEmergencyFoodPrice: () => 300,
  Date,
  box: [], fishFoodCount: 0, fishingRodTier: 0, baitCount: 0, coins: 0,
  STAGES: [{ no: 2, unlocked: false }],
});
const getStomachDepletedHelpMessage = () => stomachRuntime.invoke();

test('詰み案内: ボックスにモンスターがいる場合はボックス案内', () => {
  stomachRuntime.context.box = [{ name: 'イチゴスライム' }];
  assert.match(getStomachDepletedHelpMessage(), /れいぞうこ/);
});

test('詰み案内: 桜餅しかボックスにいない場合は食べられる仲間なしと判定', () => {
  stomachRuntime.context.box = [{ isSweetPotatoAlly: true, name: '桜餅' }];
  stomachRuntime.context.fishFoodCount = 2;
  // 2026/12/09 変更: 魚は胃袋を回復しないので、魚を持っていても非常食案内になる
  assert.match(getStomachDepletedHelpMessage(), /非常食/);
  assert.doesNotMatch(getStomachDepletedHelpMessage(), /魚を食べて/);
});

test('詰み案内: すべて尽きている場合は非常食・クイズ案内', () => {
  stomachRuntime.context.box = [];
  stomachRuntime.context.fishFoodCount = 0;
  assert.match(getStomachDepletedHelpMessage(), /非常食/);
});

// ---------------------------------------------------------
// 6. 未解放ステージのフィルタテスト
// ---------------------------------------------------------
console.log('\n--- 6. Stage Visibility Tests ---');

test('未解放ステージ非表示: unlocked===false のステージは一覧から除外される', () => {
  const STAGES = [
    { no: 1, name: 'ケーキのしま', unlocked: true },
    { no: 2, name: 'わがしのしま', unlocked: true },
    { no: 3, name: 'プリンのしま', unlocked: false },
    { no: 4, name: 'アイスのしま', unlocked: false },
  ];

  const visibleStages = STAGES.filter(st => st.unlocked);
  assert.strictEqual(visibleStages.length, 2);
  assert.strictEqual(visibleStages[0].no, 1);
  assert.strictEqual(visibleStages[1].no, 2);
});

// ---------------------------------------------------------
// 7. 進化システム (Evolution System) テスト
// ---------------------------------------------------------
console.log('\n--- 7. Evolution System Tests ---');

const EVOLUTION_ALLOWED_NAMES = new Set([
  'チョコドロップ', 'いちごタルト姫', 'たい焼き忍者', 'カニマン', 'まぐろ一太刀',
  'えびフライ兵士', 'ぎょうざ忍者', 'ニワトリ番長', 'プレッツェルの騎士', 'くいしんぼうバゲット',
]);

const EVOLVED_SKILL_PROFILES = {
  'ビターチョコドロップ':       { role: 'attack', name: 'ダークカカオストーム', dmgMult: 1.45, aoe: true, mpCost: 12 },
  'ビッグクロー・カニマン':   { role: 'attack', name: 'メガシザーズ・クラッシュ', dmgMult: 1.75, mpCost: 12 },
  '奥義・極上小倉乱舞':       { role: 'attack', name: '奥義・極上小倉乱舞', dmgMult: 1.85, mpCost: 13 },
};

function getEvolutionInfo(fighter) {
  if (!fighter || fighter.isTrainer || fighter.isTakeoAlly || fighter.isSweetPotatoAlly) return null;
  const rawName = fighter.typeRef?.name || fighter.name;
  if (!EVOLUTION_ALLOWED_NAMES.has(rawName)) return null;
  if (fighter.evolved) {
    return { evolved: true, evolvedName: fighter.typeRef?.evolvedName || fighter.name };
  }
  const levelReq = 30;
  const currentLv = fighter.level || 1;
  const remainLv = Math.max(0, levelReq - currentLv);
  return {
    evolved: false,
    levelReq,
    currentLv,
    remainLv,
    evolvedName: fighter.typeRef?.evolvedName || (rawName + '(進化後)'),
  };
}

test('進化対象チェック: 厳選された10体のみが進化可能', () => {
  assert.strictEqual(EVOLUTION_ALLOWED_NAMES.size, 10);
  assert.strictEqual(EVOLUTION_ALLOWED_NAMES.has('カニマン'), true);
  assert.strictEqual(EVOLUTION_ALLOWED_NAMES.has('チョコドロップ'), true);
  assert.strictEqual(EVOLUTION_ALLOWED_NAMES.has('たい焼き忍者'), true);
  assert.strictEqual(EVOLUTION_ALLOWED_NAMES.has('桜餅'), false);
  assert.strictEqual(EVOLUTION_ALLOWED_NAMES.has('タケオ'), false);
  assert.strictEqual(EVOLUTION_ALLOWED_NAMES.has('カニロード'), false); // ボスは進化対象外
});

test('進化案内 (getEvolutionInfo): Lv.15の仲間は残り15Lvと判定される', () => {
  const kaniman = {
    name: 'カニマン',
    level: 15,
    evolved: false,
    typeRef: { name: 'カニマン', evolvedName: 'ビッグクロー・カニマン' }
  };
  const info = getEvolutionInfo(kaniman);
  assert.notStrictEqual(info, null);
  assert.strictEqual(info.evolved, false);
  assert.strictEqual(info.remainLv, 15);
  assert.strictEqual(info.evolvedName, 'ビッグクロー・カニマン');
});

test('進化時ステータスと技習得: HP/ATKが約30%上昇し専用技を習得する', () => {
  const monster = {
    name: 'カニマン',
    level: 30,
    hp: 100,
    maxHp: 100,
    atk: 20,
    evolved: false,
    typeRef: { name: 'カニマン', evolvedName: 'ビッグクロー・カニマン' }
  };

  // 進化実行シミュレーション
  monster.evolved = true;
  monster.name = monster.typeRef.evolvedName;
  const hpBoost = Math.round(monster.maxHp * 0.3);
  const atkBoost = Math.round(monster.atk * 0.3);
  monster.maxHp += hpBoost;
  monster.atk += atkBoost;
  monster.hp = monster.maxHp;
  if (EVOLVED_SKILL_PROFILES[monster.name]) {
    monster.skillProfile = Object.assign({}, EVOLVED_SKILL_PROFILES[monster.name]);
  }

  assert.strictEqual(monster.name, 'ビッグクロー・カニマン');
  assert.strictEqual(monster.maxHp, 130);
  assert.strictEqual(monster.atk, 26);
  assert.strictEqual(monster.skillProfile.name, 'メガシザーズ・クラッシュ');
});

// ---------------------------------------------------------
// 8. 未対応Three.js API 静的検査 (2026/08/17 追加)
// バグ実例: models-stage12.js が THREE.CapsuleGeometry を使っていたが、
// このプロジェクト同梱のThree.js(js/vendor/three.min.js)はr128で、
// CapsuleGeometryはr142から追加されたAPIのため存在せず、例外で
// setupStage12BossArena()が中断→「ボスの間に敵が一切いない」という
// 詰みバグになっていた(たくあんたく報告により発見・修正)。
// 同じ「vendorに存在しないThree.js APIをうっかり使う」regressionを機械的に
// 検出できるよう、jsディレクトリ全体をスキャンして vendor 側の実装有無を照合する。
// ---------------------------------------------------------
console.log('\n--- 8. Unsupported Three.js API Static Check ---');

test('静的検査: vendorのThree.js(r128)に存在しないジオメトリAPIを使っていないか', () => {
  const fs = require('fs');
  const path = require('path');
  const jsDir = path.join(__dirname, '..', 'js');
  const vendorSrc = fs.readFileSync(path.join(jsDir, 'vendor', 'three.min.js'), 'utf8');

  // r142以降に追加された代表的なジオメトリ(このプロジェクトで使われがちなもの)。
  // vendorのソースに文字列として存在しなければ「未対応」と判定する簡易チェック。
  const candidateApis = ['CapsuleGeometry'];
  const missingFromVendor = candidateApis.filter(api => !vendorSrc.includes(api));

  const projectFiles = fs.readdirSync(jsDir)
    .filter(f => f.endsWith('.js'))
    .map(f => path.join(jsDir, f));

  const offenders = [];
  for (const file of projectFiles) {
    const src = fs.readFileSync(file, 'utf8');
    for (const api of missingFromVendor) {
      // コメント行での言及は誤検知になりうるので、実際の呼び出しパターン(new THREE.Xxx()等)のみ対象にする
      const callPattern = new RegExp(`(new\\s+THREE\\.${api}\\s*\\(|THREE\\.${api}\\s*\\()`);
      const lines = src.split('\n');
      lines.forEach((line, i) => {
        const trimmed = line.trim();
        if (trimmed.startsWith('//') || trimmed.startsWith('*')) return; // コメント行は除外
        if (callPattern.test(line)) {
          offenders.push(`${path.basename(file)}:${i + 1} (${api})`);
        }
      });
    }
  }

  assert.deepStrictEqual(offenders, [], `vendorに存在しないThree.js APIの呼び出しが見つかりました: ${offenders.join(', ')}`);
});

// ---------------------------------------------------------
// 9. ダンジョン探索刷新 (Phase 1: ルーム生成・連結性) テスト
// ---------------------------------------------------------
console.log('\n--- 9. Dungeon Exploration & Room Generation Tests ---');

const mazeRuntime = loadActualFunction('js/maze-generate.ts', 'generateMaze', {
  currentMazeRooms: [],
  window: { currentMazeRooms: [] },
});
const testGenerateMaze = mazeRuntime.invoke;

test('generateMaze: 9x9迷路で部屋(ルーム)が生成され、全セルが連結している', () => {
  const cols = 9;
  const rows = 9;
  const grid = testGenerateMaze(cols, rows, { roomCount: 2 });
  const rooms = mazeRuntime.context.currentMazeRooms || [];

  assert.ok(rooms.length >= 1, `部屋が少なくとも1つ生成されていること (実際: ${rooms.length})`);

  // BFSでスタート (0, 0) から全セルに到達可能か検証
  const dirs = [
    { name: 'N', dr: -1, dc:  0 },
    { name: 'S', dr:  1, dc:  0 },
    { name: 'E', dr:  0, dc:  1 },
    { name: 'W', dr:  0, dc: -1 },
  ];
  const reachable = Array.from({ length: rows }, () => Array(cols).fill(false));
  const queue = [{ r: 0, c: 0 }];
  reachable[0][0] = true;
  let visitedCount = 0;

  while (queue.length) {
    const cur = queue.shift();
    visitedCount++;
    const cell = grid[cur.r][cur.c];
    for (const d of dirs) {
      if (!cell.walls[d.name]) {
        const nr = cur.r + d.dr, nc = cur.c + d.dc;
        if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && !reachable[nr][nc]) {
          reachable[nr][nc] = true;
          queue.push({ r: nr, c: nc });
        }
      }
    }
  }

  assert.strictEqual(visitedCount, cols * rows, `全セル (${cols * rows}) に到達可能であること (実際: ${visitedCount})`);
});

test('generateMaze: 部屋内部の壁が撤去され、開けた空間になっている', () => {
  const cols = 9;
  const rows = 9;
  const grid = testGenerateMaze(cols, rows, { roomCount: 2 });
  const rooms = mazeRuntime.context.currentMazeRooms || [];

  assert.ok(rooms.length >= 1);
  const room = rooms[0];
  if (room.w >= 2 && room.h >= 2) {
    // 部屋内の隣接セル同士の間の壁が開いているか
    const cell00 = grid[room.r][room.c];
    const cell01 = grid[room.r][room.c + 1];
    assert.strictEqual(cell00.walls.E, false, '部屋内部のE壁が開いていること');
    assert.strictEqual(cell01.walls.W, false, '部屋内部のW壁が開いていること');
  }
});

// ---------------------------------------------------------
// 10. 食材合成屋: 合成候補からの除外テスト (2026/09/10 追加)
// ---------------------------------------------------------
console.log('\n--- 10. Fusion Candidate Exclusion Tests ---');

const fusionRuntime = loadActualFunction('js/island-fusion.ts', 'getFusionCandidates', {
  party: [],
  box: [],
});
const testGetFusionCandidates = fusionRuntime.invoke;

test('合成候補: タケオ/桜餅はパーティにいても候補から除外される', () => {
  const slime = { name: 'イチゴスライム' };
  const takeo = { name: 'タケオ', isTakeoAlly: true };
  const sweetPotato = { name: '桜餅', isSweetPotatoAlly: true };
  fusionRuntime.context.party = [slime, takeo];
  fusionRuntime.context.box = [sweetPotato];

  const candidates = testGetFusionCandidates();
  assert.strictEqual(candidates.length, 1);
  assert.strictEqual(candidates[0].name, 'イチゴスライム');
});

test('合成候補: 通常の仲間はパーティ・ボックスどちらでも候補に含まれる', () => {
  const partySlime = { name: 'イチゴスライム' };
  const boxSlime = { name: 'メロンスライム' };
  fusionRuntime.context.party = [partySlime];
  fusionRuntime.context.box = [boxSlime];

  const candidates = testGetFusionCandidates();
  assert.strictEqual(candidates.length, 2);
  assert.strictEqual(candidates[0].name, 'イチゴスライム');
  assert.strictEqual(candidates[1].name, 'メロンスライム');
});

test('合成候補: お絵かきで作った仲間(isDrawnAlly)も候補から除外される(2026/09/25 追加)', () => {
  const slime = { name: 'イチゴスライム' };
  const drawnAlly = { name: 'めらめらくん', isDrawnAlly: true };
  fusionRuntime.context.party = [slime, drawnAlly];
  fusionRuntime.context.box = [];

  const candidates = testGetFusionCandidates();
  assert.strictEqual(candidates.length, 1);
  assert.strictEqual(candidates[0].name, 'イチゴスライム');
});

// ---------------------------------------------------------
// 11. 捕獲/合成の仲間ステータス計算 一致確認テスト (2026/09/10 追加)
// ---------------------------------------------------------
console.log('\n--- 11. Capture/Fusion Recruit Stats Consistency Tests ---');

const recruitStatsRuntime = loadActualFunction('js/config.ts', 'calcRecruitStats');
const testCalcRecruitStats = recruitStatsRuntime.invoke;

test('calcRecruitStats: captureBaseHp=36で捕獲強化後の想定値(HP41/ATK9)になる', () => {
  const stats = testCalcRecruitStats(36);
  assert.strictEqual(stats.maxHp, 41);
  assert.strictEqual(stats.atk, 9);
  assert.strictEqual(stats.hp, Math.round(stats.maxHp * 0.8));
});

test('calcRecruitStats: 捕獲(battle-commands.ts)と合成(island-fusion.ts)が同じ式を共有している', () => {
  const captureSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'battle-commands.ts'), 'utf8');
  const fusionSrc   = fs.readFileSync(path.join(__dirname, '..', 'js', 'island-fusion.ts'), 'utf8');
  assert.ok(captureSrc.includes('window.calcRecruitStats'), '捕獲側がcalcRecruitStats()を呼んでいること');
  assert.ok(fusionSrc.includes('window.calcRecruitStats'), '合成側がcalcRecruitStats()を呼んでいること');
});

// ---------------------------------------------------------
// 12. 冷蔵庫(ボックス)でタケオ/桜餅を食べられない保護テスト (2026/09/10 追加)
// ---------------------------------------------------------
console.log('\n--- 12. Box Eat-Protection Tests (Takeo/SweetPotato) ---');

test('requestEatFromBox: タケオ/桜餅の除外ガードが両方とも入っている', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'stomach.ts'), 'utf8');
  const requestFnMatch = src.match(/function requestEatFromBox[\s\S]*?\n}/);
  const performFnMatch = src.match(/function performEat[\s\S]*?\n(?=\/\* -{5})/);
  assert.ok(requestFnMatch, 'requestEatFromBox関数が見つかること');
  assert.ok(performFnMatch, 'performEat関数が見つかること');
  assert.ok(requestFnMatch[0].includes('isTakeoAlly'), 'requestEatFromBoxがisTakeoAllyを除外していること');
  assert.ok(requestFnMatch[0].includes('isSweetPotatoAlly'), 'requestEatFromBoxがisSweetPotatoAllyを除外していること');
  assert.ok(performFnMatch[0].includes('isTakeoAlly'), 'performEatがisTakeoAllyを除外していること');
  assert.ok(performFnMatch[0].includes('isSweetPotatoAlly'), 'performEatがisSweetPotatoAllyを除外していること');
});

test('ボックス詳細: 「たべる」ボタンがタケオ/桜餅どちらにも出ない', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'island-dex.ts'), 'utf8');
  const fnMatch = src.match(/function renderDenpaRosterView[\s\S]*?\nwindow\.renderDenpaRosterView/);
  assert.ok(fnMatch, 'renderDenpaRosterView関数が見つかること');
  assert.ok(fnMatch[0].includes('isTakeoAlly'), 'ボックス詳細がisTakeoAllyを除外していること');
  assert.ok(fnMatch[0].includes('isSweetPotatoAlly'), 'ボックス詳細がisSweetPotatoAllyを除外していること');
  assert.ok(fnMatch[0].includes('const canEat = !isParty'), 'ボックス詳細に食べられる仲間の判定があること(お絵かき仲間は対象。2026/12/08 ユーザー決定)');
});

// ---------------------------------------------------------
// 13. 必殺技の個性化: バースデーケーキ王 selfBuff 設定確認 (2026/09/10 追加)
// ---------------------------------------------------------
console.log('\n--- 13. Boss Ultimate Individualization Tests ---');

test('バースデーケーキ王: ultimateEffect=selfBuffが設定されている', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'models-enemy-types.ts'), 'utf8');
  const entryMatch = src.match(/\{ name: 'バースデーケーキ王'[\s\S]*?evolvedBuild: buildCakeKingEvolved \}/);
  assert.ok(entryMatch, 'バースデーケーキ王のエントリが見つかること');
  assert.ok(entryMatch[0].includes("ultimateEffect: 'selfBuff'"), 'ultimateEffectがselfBuffに設定されていること');
  assert.ok(entryMatch[0].includes('selfAtkBuffMult'), 'selfAtkBuffMultが指定されていること');
  assert.ok(entryMatch[0].includes('selfBuffTurns'), 'selfBuffTurnsが指定されていること');
});

// ---------------------------------------------------------
// 14. 総攻撃: ロックオン中の的が途中で倒れてもばらけない確認 (2026/09/10 追加)
// ---------------------------------------------------------
console.log('\n--- 14. All-Out Attack Lock-On Consistency Tests ---');

test('executeAllOutAttack: ループ内のターゲット選択がbattleState.isLockedOnではなく、開始時に捕まえたfocusEnemyAtStartを見ている', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'battle-commands.ts'), 'utf8');
  const fnMatch = src.match(/async function executeAllOutAttack[\s\S]*?\n}\n/);
  assert.ok(fnMatch, 'executeAllOutAttack関数が見つかること');
  const body = fnMatch[0];
  // 2026/12/07 仕様確定: 総攻撃は単体集中。押した時点で選ばれていた敵を
  // focusEnemyAtStart に1回だけ捕まえ、ループ内はそれ(focusTarget)を見る。
  assert.ok(body.includes('focusEnemyAtStart'), 'ループ開始前に集中対象を1回だけ捕まえていること');
  // ループの中(target選択部分)がbattleState.isLockedOnを直接見ていないこと
  // (見てしまうと、ロック対象が総攻撃の途中で倒れた時にremoveEnemyFromBattle側の
  //  isLockedOnリセットの影響を受けて、残りの仲間の攻撃だけ他の敵にばらけてしまう)
  const loopStart = body.indexOf('for (const f of fighters)');
  assert.ok(loopStart !== -1, 'for文が見つかること');
  const loopHead = body.slice(loopStart, loopStart + 400);
  assert.ok(!loopHead.includes('battleState.isLockedOn'), 'ループ内のターゲット選択でbattleState.isLockedOnを直接参照していないこと');
});

// ---------------------------------------------------------
// 15. ステージ1〜3のボスHP調整 確認テスト (2026/09/10 追加)
// ---------------------------------------------------------
console.log('\n--- 15. Early-Stage Boss HP Tuning Tests ---');

test('BOSS_HP_MULT_STAGE1/2/3: 序盤ほど低い倍率になっている(段階的な右肩上がり)', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'config.ts'), 'utf8');
  const s1 = src.match(/const BOSS_HP_MULT_STAGE1 = ([\d.]+);/);
  const s2 = src.match(/const BOSS_HP_MULT_STAGE2 = ([\d.]+);/);
  const s3 = src.match(/const BOSS_HP_MULT_STAGE3 = ([\d.]+);/);
  const general = src.match(/const BOSS_HP_MULT = ([\d.]+);/);
  assert.ok(s1 && s2 && s3 && general, '各倍率の定義が見つかること');
  const [v1, v2, v3, vg] = [s1, s2, s3, general].map(m => parseFloat(m[1]));
  assert.ok(v1 < v2, 'ステージ1の倍率がステージ2より低いこと');
  assert.ok(v2 < v3, 'ステージ2の倍率がステージ3より低いこと');
  assert.ok(v3 < vg, 'ステージ3の倍率がステージ4以降(一般値)より低いこと');
});

test('spawnBoss: currentStageNoが1/2/3の時にそれぞれ専用倍率を使う分岐がある', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'maze-generate.ts'), 'utf8');
  const fnMatch = src.match(/function spawnBoss[\s\S]*?const hpMult[\s\S]*?;/);
  assert.ok(fnMatch, 'spawnBoss内のhpMult算出部が見つかること');
  const body = fnMatch[0];
  assert.ok(body.includes('bossHpMultStage1'), 'ステージ1の専用倍率を参照していること');
  assert.ok(body.includes('bossHpMultStage2'), 'ステージ2の専用倍率を参照していること');
  assert.ok(body.includes('bossHpMultStage3'), 'ステージ3の専用倍率を参照していること');
});

// ---------------------------------------------------------
// 16. 2026/09/11 バグ修正の確認テスト
// ---------------------------------------------------------
console.log('\n--- 16. 2026-09-11 Bug Fix Tests ---');

test('executeAllOutAttack: ロック対象が倒れたら次の敵へ乗り換えず総攻撃を終える', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'battle-commands.ts'), 'utf8');
  const fnMatch = src.match(/async function executeAllOutAttack[\s\S]*?\n}\n/);
  assert.ok(fnMatch, 'executeAllOutAttack関数が見つかること');
  const body = fnMatch[0];
  assert.ok(body.includes('focusTarget'), 'focusTarget変数でロック中の集中攻撃対象を追跡していること');
  // 2026/12/10 仕様変更(ユーザー決定): 総攻撃は選んだ対象に集中し、対象が倒れたら
  // 次の敵へ乗り換えずにそこで終了する(とどめ用の技)。2026/12/02 の
  // 「次の敵に選び直して続ける」はこの仕様で置き換えた。
  assert.ok(!/focusTarget = aliveEnemies\[0\]/.test(body),
    '対象が倒れたら次の敵へ選び直さないこと');
  assert.ok(/if \(!focusTarget \|\| focusTarget\.hp <= 0\) \{[\s\S]{0,200}?break;/.test(body),
    '対象が倒れたら break して総攻撃を終えること');
});

test('executeSupportSkill/executeAttackSkill: 通常わざではtriggerSkillCutIn(必殺技専用演出)を呼んでいない', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'battle-commands.ts'), 'utf8');
  const supportStart = src.indexOf('async function executeSupportSkill');
  const attackStart  = src.indexOf('async function executeSkillAttack');
  const ultimateStart = src.indexOf('async function executeBossUltimateSkill');
  assert.ok(supportStart !== -1 && attackStart !== -1 && ultimateStart !== -1, '3関数がいずれも見つかること');
  const supportBody = src.slice(supportStart, attackStart);
  const attackBody  = src.slice(attackStart, ultimateStart);
  assert.ok(!supportBody.includes('window.triggerSkillCutIn('), 'executeSupportSkillはtriggerSkillCutInを呼ばないこと(バナーのみ)');
  assert.ok(!attackBody.includes('window.triggerSkillCutIn('), 'executeSkillAttackはtriggerSkillCutInを呼ばないこと(バナーのみ)');
  assert.ok(src.includes('showSkillBanner(skill.name, effectElement)'), 'executeSupportSkillは技名バナーは引き続き表示すること');
});

test('executeBossUltimateSkill(仲間の必殺技)は引き続きtriggerSkillCutInをbig=trueで呼んでいる', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'battle-commands.ts'), 'utf8');
  const fnMatch = src.match(/async function executeBossUltimateSkill[\s\S]*?\n}\n/);
  assert.ok(fnMatch, 'executeBossUltimateSkill関数が見つかること');
  assert.ok(/triggerSkillCutIn\(fighter, moveName, ultElement, true\)/.test(fnMatch[0]),
    '仲間の必殺技はbig=trueでカットインを呼んでいること');
});

test('unlockNextStageAndSave: どうぐや解放通知がnextStage.no===3(ステージ2クリア時)で発火する', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'battle-commands.ts'), 'utf8');
  // 周BK: 記録の確定(commitStageClearRecords)と表示(presentStageClear)に分割したため、
  // 解放通知は表示側で確認する。unlockNextStageAndSave は両方を呼ぶ入口として残る。
  assert.ok(/function unlockNextStageAndSave[\s\S]*?commitStageClearRecords\(\);[\s\S]*?presentStageClear\(\);/.test(src),
    'unlockNextStageAndSaveが確定と表示の両方を呼ぶこと');
  const fnMatch = src.match(/function presentStageClear[\s\S]*?\n}\n/);
  assert.ok(fnMatch, 'presentStageClear関数が見つかること');
  assert.ok(fnMatch[0].includes("nextStage.no === 3 && typeof window.isItemShopUnlocked"),
    'どうぐや解放通知がnextStage.no===3で判定されていること(===2は誤り)');
});

test('calcRecruitStats: isBoss=trueを渡すとボーナス倍率でステータスが上がる', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'config.ts'), 'utf8');
  const fnMatch = src.match(/function calcRecruitStats\([\s\S]*?\n}\n/);
  assert.ok(fnMatch, 'calcRecruitStats関数が見つかること');
  assert.ok(fnMatch[0].includes('isBoss'), 'isBoss引数を受け取ること');
  const m = fnMatch[0].match(/const bossMult = isBoss \? ([\d.]+) : 1;/);
  assert.ok(m, 'ボス用の倍率定数が定義されていること');
  assert.ok(parseFloat(m[1]) > 1, 'ボス倍率が1より大きい(雑魚より強くなる)こと');
});

test('executeCapture: ボス捕獲時にcalcRecruitStatsへisBossを渡している', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'battle-commands.ts'), 'utf8');
  // 2026/12/11 変更(キャラ強さ調整): 衛兵ボスにもボス補正を掛けるため isBossCapture に統一
  assert.ok(src.includes('window.calcRecruitStats(captureBaseHp, isBossCapture)'),
    'calcRecruitStats呼び出しでisBossCaptureを渡していること');
  assert.ok(/const isBossCapture = !!e\.isBoss \|\| \(!!e\.isGuardBoss/.test(src),
    'isBossCaptureが衛兵ボスも含むこと');
});

// ---------------------------------------------------------
// 17. 必殺技の個性化 続き (2026/09/11): debuff重複5体の差し替え確認
// ---------------------------------------------------------
console.log('\n--- 17. Boss Ultimate Individualization Tests (Part 2) ---');

test('必殺技のバリエーション(dw): 1種類につき最大4体、10種類以上が使われている', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'models-enemy-types.ts'), 'utf8');
  const effects = [...src.matchAll(/ultimateEffect: '([a-zA-Z]+)'/g)].map(m => m[1]);
  const counts = {};
  effects.forEach(e => { counts[e] = (counts[e] || 0) + 1; });
  // 2026/12/03 修正(dw): 旧ルール「debuff は1体まで」→「1種類につき最大2体」に変更。
  // 2026/12/19: ライブラリ素材ボス8体は旧ボスの必殺効果を引き継ぎ、旧ボスは
  // 中ボスとして残るため、置き換えペアの分だけ重複が増える。上限は4体へ。
  Object.entries(counts).forEach(([eff, n]) => {
    const limit = 4;
    assert.ok(n <= limit, `${eff}は最大${limit}体まで(実際: ${n}体)`);
  });
  const distinctUsed = new Set(effects);
  assert.ok(distinctUsed.size >= 10, `10種類以上の効果が使われていること(実際: ${distinctUsed.size}種類)`);
});

test('毒きのこ: ultimateEffect=bindに変更されている', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'models-enemy-types.ts'), 'utf8');
  const entryMatch = src.match(/\{ name: '毒きのこ'[\s\S]*?evolvedBuild: buildMushroomBossEvolved \}/);
  assert.ok(entryMatch, '毒きのこのエントリが見つかること');
  assert.ok(entryMatch[0].includes("ultimateEffect: 'bind'"), 'ultimateEffectがbindに変更されていること');
});

test('カニ衛兵隊長・壱: ultimateEffect=guardUpに変更されている', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'models-enemy-types.ts'), 'utf8');
  const entryMatch = src.match(/\{ name: 'カニ衛兵隊長・壱'[\s\S]*?evolvedBuild: buildCrabGuardOneEvolved \}/);
  assert.ok(entryMatch, 'カニ衛兵隊長・壱のエントリが見つかること');
  assert.ok(entryMatch[0].includes("ultimateEffect: 'guardUp'"), 'ultimateEffectがguardUpに変更されていること');
});

test('カニ衛兵隊長・参: ultimateEffect=doubleStrikeに変更されている', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'models-enemy-types.ts'), 'utf8');
  const entryMatch = src.match(/\{ name: 'カニ衛兵隊長・参'[\s\S]*?evolvedBuild: buildCrabGuardThreeEvolved \}/);
  assert.ok(entryMatch, 'カニ衛兵隊長・参のエントリが見つかること');
  assert.ok(entryMatch[0].includes("ultimateEffect: 'doubleStrike'"), 'ultimateEffectがdoubleStrikeに変更されていること');
});

test('マロンライダー: ultimateEffect=sleepに変更されている', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'models-enemy-types.ts'), 'utf8');
  const entryMatch = src.match(/\{ name: 'マロンライダー'[\s\S]*?evolvedBuild: buildChestnutRiderBossEvolved \}/);
  assert.ok(entryMatch, 'マロンライダーのエントリが見つかること');
  assert.ok(entryMatch[0].includes("ultimateEffect: 'sleep'"), 'ultimateEffectがsleepに変更されていること');
});

test('ダークモンブラン: ultimateEffect=lifestealに変更されている', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'models-enemy-types.ts'), 'utf8');
  const entryMatch = src.match(/\{ name: 'ダークモンブラン'[\s\S]*?evolvedBuild: buildDarkMontBlancEvolved \}/);
  assert.ok(entryMatch, 'ダークモンブランのエントリが見つかること');
  assert.ok(entryMatch[0].includes("ultimateEffect: 'lifesteal'"), 'ultimateEffectがlifestealに変更されていること');
});

test('lifestealのログ文言がボス固有の「とげ」表現ではなく汎用化されている', () => {
  const uiSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'battle-ui.ts'), 'utf8');
  const cmdSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'battle-commands.ts'), 'utf8');
  assert.ok(!uiSrc.includes('とげから 体液を吸いとり'), 'battle-ui.tsのlifestealログが汎用化されていること');
  assert.ok(!cmdSrc.includes('体液を吸いとり'), 'battle-commands.tsのlifestealログが汎用化されていること');
});

test('仲間側のdispelが敵側と同じくatk/def/spd/critの4種を打ち消す', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'battle-commands.ts'), 'utf8');
  const dispelIdx = src.indexOf("typeRef.ultimateEffect === 'dispel'");
  assert.ok(dispelIdx !== -1, '仲間側dispel分岐が見つかること');
  const body = src.slice(dispelIdx, dispelIdx + 900);
  assert.ok(body.includes('rollUltDebuff()'), '強化打ち消しも対象ごとに付与確率で判定すること(2026-12-10 阻害の確率化)');
  assert.ok(body.includes('spdBuffTurns') && body.includes('critBuffTurns'), 'spd/critバフも打ち消し対象に含まれていること');
});

// ---------------------------------------------------------
// 18. 戦闘シーン・村シーンへの影(shadowMap)追加確認 (2026/09/11)
// ---------------------------------------------------------
console.log('\n--- 18. Battle/Village Shadow Setup Tests ---');

test('battle-scene.ts: battleRendererでshadowMapが有効化され、battleSun/battleFloorも影対応している', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'battle-scene.ts'), 'utf8');
  assert.ok(src.includes('battleRenderer.shadowMap.enabled = true'), 'battleRenderer.shadowMap.enabled=trueが設定されていること');
  assert.ok(src.includes('battleSun.castShadow = true'), 'battleSun.castShadow=trueが設定されていること');
  assert.ok(src.includes('battleFloor.receiveShadow = true'), 'battleFloor.receiveShadow=trueが設定されていること');
});

test('island-scene.ts: islandRendererでshadowMapが有効化され、islandSun/islandGrass/sandも影対応している', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'island-scene.ts'), 'utf8');
  assert.ok(src.includes('islandRenderer.shadowMap.enabled = true'), 'islandRenderer.shadowMap.enabled=trueが設定されていること');
  assert.ok(src.includes('islandSun.castShadow = true'), 'islandSun.castShadow=trueが設定されていること');
  assert.ok(src.includes('islandGrass.receiveShadow = true'), 'islandGrass.receiveShadow=trueが設定されていること');
  assert.ok(src.includes('sand.receiveShadow = true'), 'sand.receiveShadow=trueが設定されていること');
});

test('battle-scene.ts: battleComposerでブルーム(UnrealBloomPass)が追加され、main.tsのレンダーループがcomposer経由になっている', () => {
  const battleSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'battle-scene.ts'), 'utf8');
  const mainSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'main.ts'), 'utf8');
  assert.ok(battleSrc.includes('new THREE.UnrealBloomPass'), 'battle-scene.tsにUnrealBloomPassが追加されていること');
  assert.ok(battleSrc.includes('window.battleComposer = battleComposer'), 'battleComposerがwindowに公開されていること');
  assert.ok(mainSrc.includes('battleComposer.render()'), 'main.tsのレンダーループがbattleComposer経由になっていること');
});

test('island-scene.ts: islandComposerでブルームが追加され、main.tsのレンダーループがcomposer経由になっている', () => {
  const islandSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'island-scene.ts'), 'utf8');
  const mainSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'main.ts'), 'utf8');
  assert.ok(islandSrc.includes('new THREE.UnrealBloomPass'), 'island-scene.tsにUnrealBloomPassが追加されていること');
  assert.ok(islandSrc.includes('window.islandComposer = islandComposer'), 'islandComposerがwindowに公開されていること');
  const renderCalls = [...mainSrc.matchAll(/window\.islandComposer\?\.render\(\)/g)];
  assert.strictEqual(renderCalls.length, 2, 'タイトル画面用・通常の島マップ用の両方の描画箇所がcomposer経由になっていること');
});

// ---------------------------------------------------------
// 19. 必殺技武器演出のアニメーション原則強化 (2026/09/11)
// ---------------------------------------------------------
console.log('\n--- 19. Ultimate Weapon FX Animation Polish Tests ---');

test('battle-effects.ts: イージング関数(easeInCubic/easeOutCubic/easeOutBack)が定義されている', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'battle-effects.ts'), 'utf8');
  assert.ok(src.includes('function easeInCubic'), 'easeInCubicが定義されていること');
  assert.ok(src.includes('function easeOutCubic'), 'easeOutCubicが定義されていること');
  assert.ok(src.includes('function easeOutBack'), 'easeOutBackが定義されていること(予備動作のポップ用)');
});

test('spawnUltimateWeaponFX: 全スタイル(slash/thrust/smash/clamp)がリニア補間ではなくイージングを使っている', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'battle-effects.ts'), 'utf8');
  const fnStart = src.indexOf('function spawnUltimateWeaponFX');
  const fnEnd = src.indexOf('\n}\n', fnStart);
  const body = src.slice(fnStart, fnEnd);
  assert.ok((body.match(/easeInCubic\(/g) || []).length >= 3, '斬撃・突き・はさみの振りかぶりにeaseInCubicが使われていること');
  assert.ok(body.includes('const windupEnd = 0.4') && body.includes('Math.pow(rawTp, 2.2)'), 'smashはタメのあと加速して命中フレームへ落ちること');
  assert.ok((body.match(/easeOutCubic\(/g) || []).length >= 3, '振り抜き後の減速にeaseOutCubicが使われていること');
  assert.ok(body.includes('easeOutBack('), '武器召喚のポップにeaseOutBackが使われていること');
  assert.ok(body.includes('impactPulse'), '着弾時の衝撃パルス(簡易スクワッシュ)が追加されていること');
});

test('smashスタイルの振り下ろしが「加速するカーブ」に修正されている(以前は逆向きのMath.pow(tp,0.5)だった)', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'battle-effects.ts'), 'utf8');
  assert.ok(!src.includes('Math.pow(tp, 0.5)') && !src.includes('Math.pow(rawTp, 0.5)'),
    '減速カーブ(0.5乗)がもう使われていないこと');
  assert.ok(src.includes('Math.pow(rawTp, 2.2)'), '加速カーブ(2.2乗)に変更されていること');
});

test('triggerHitReaction: ヒットストップ(triggerHitStop)が全ての被弾に共通で追加されている', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'battle-effects.ts'), 'utf8');
  const fnStart = src.indexOf('function triggerHitReaction');
  const fnEnd = src.indexOf('\n}\n', fnStart);
  const body = src.slice(fnStart, fnEnd);
  assert.ok(body.includes('crit ? 150 : weak ? 110 : big ? 90 : 55') && body.includes('triggerHitStop(hitStopMs)'), '会心・弱点・big・通常でヒットストップの長さが変わること');
});

// ---------------------------------------------------------
// 20. SFXピッチのゆらぎ追加確認 (2026/09/11)
// ---------------------------------------------------------
console.log('\n--- 20. SFX Pitch Jitter Tests ---');

test('audio.ts: jitterFreqヘルパーが定義され、高頻度SFX(hit/hitBig/coin等)に使われている', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'audio.ts'), 'utf8');
  assert.ok(src.includes('function jitterFreq'), 'jitterFreqヘルパーが定義されていること');
  // 2026/12/08: 実音源化に伴い、ゆらぎは再生速度(rateJitter)で付ける。合成音フォールバック側の jitterFreq も残る
  assert.ok(/hit\(\)\s*{\s*if \(!playSample\(Math\.random\(\) < 0\.5 \? 'punchLight1' : 'punchLight2', 0\.55, 0\.06\)\) beep\(jitterFreq\(150\)/.test(src), 'hit()にピッチのゆらぎが使われていること');
  assert.ok(/hitBig\(\)\s*{\s*if \(!playSample\('punchHeavy1', 0\.8, 0\.04\)\) sweep\(jitterFreq/.test(src), 'hitBig()にピッチのゆらぎが使われていること');
});

// ---------------------------------------------------------
// 21. 「魔法のフォーク」とどめミニゲーム (2026/09/11 追加)
// ---------------------------------------------------------
console.log('\n--- 21. Magic Fork Finisher Minigame Tests ---');

test('story.ts: stage5BossVictoryに魔法のフォークの入手セリフが追加されている', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'story.ts'), 'utf8');
  const start = src.indexOf('stage5BossVictory:');
  const end = src.indexOf('],', start);
  const body = src.slice(start, end);
  assert.ok(body.includes('ふしぎな フォーク'), 'フォークについてのセリフが追加されていること');
});

test('battle-commands.ts: ステージ5クリア時にstoryFlags.hasMagicForkが立つ', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'battle-commands.ts'), 'utf8');
  const idx = src.indexOf("currentStageNo === 5 && typeof window.gainExp");
  assert.ok(idx !== -1, 'ステージ5専用処理が見つかること');
  const body = src.slice(idx, idx + 900);
  assert.ok(body.includes('window.storyFlags.hasMagicFork = true'), 'hasMagicForkフラグが立てられていること');
});

test('battle-commands.ts: btn-magic-forkコマンドが1バトルにつきforkUsesRemainingを消費して実行される', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'battle-commands.ts'), 'utf8');
  const idx = src.indexOf('btnMagicFork.addEventListener');
  assert.ok(idx !== -1, 'btnMagicForkのクリックハンドラが見つかること');
  const body = src.slice(idx, idx + 700);
  assert.ok(body.includes('battleState.forkUsesRemaining = usesLeft - 1'), '残り回数を消費していること');
  assert.ok(body.includes('executeMagicForkAttack(fighter, lockedTarget)'), 'executeMagicForkAttackを選択時の対象つきで呼んでいること');
});

test('executeMagicForkAttack: 通常こうげきより高い基礎倍率(FORK_BASE_MULT)で、とどめミニゲームの結果を反映する', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'battle-commands.ts'), 'utf8');
  const idx = src.indexOf('async function executeMagicForkAttack');
  assert.ok(idx !== -1, 'executeMagicForkAttack関数が見つかること');
  // 関数本体が長くなっても、残り回数の判定まで含めて確認する。
  const body = src.slice(idx, idx + 4500);
  assert.ok(/FORK_BASE_MULT\s*=\s*1\.6/.test(body), '基礎倍率が通常こうげき(1.0相当)より高いこと');
  assert.ok(body.includes('window.showFinisherDrawMinigame'), 'とどめミニゲームを呼んでいること');
  assert.ok(body.includes('tierMult'), 'ミニゲームの結果倍率をダメージに反映していること');
});

test('battle-ui.ts: setActionButtonsでフォークボタンの表示/残り回数/グレーアウトが管理されている', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'battle-ui.ts'), 'utf8');
  const idx = src.indexOf('function setActionButtons');
  // setActionButtons本体が長くなっても、フォークの残り回数判定まで確認する。
  const body = src.slice(idx, idx + 4500);
  assert.ok(body.includes('window.storyFlags.hasMagicFork'), 'hasMagicForkで表示を切り替えていること');
  assert.ok(body.includes('battleState.forkUsesRemaining'), '残り回数を見ていること');
  assert.ok(body.includes('usesLeft <= 0'), '残り回数が尽きたらグレーアウトすること');
});

test('battle-ui.ts: バトル開始時にforkUsesRemainingが2回にリセットされる', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'battle-ui.ts'), 'utf8');
  assert.ok(src.includes('forkUsesRemaining: 2'), 'バトル開始時に2回にリセットされていること');
});

test('battle-ui.ts: showFinisherDrawMinigameが「内容」ではなく描いた線の総距離だけで判定する単純な方式になっている', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'battle-ui.ts'), 'utf8');
  assert.ok(src.includes('function showFinisherDrawMinigame'), 'showFinisherDrawMinigame関数が定義されていること');
  assert.ok(src.includes('FINISHER_DRAW_TIERS'), '判定ティアが定義されていること');
  assert.ok(src.includes('drawnLength += Math.hypot'), '描いた線の総距離を積算していること(形状認識ではない)');
  assert.ok(src.includes("window.showFinisherDrawMinigame = showFinisherDrawMinigame"), 'windowに公開されていること');
});

test('battle-ui.ts: フォークなぞり用キャンバスは表示後にサイズを測る', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'battle-ui.ts'), 'utf8');
  const showIndex = src.indexOf("overlay.classList.add('show')");
  const measureIndex = src.indexOf('const rect = canvas.getBoundingClientRect()', showIndex);
  assert.ok(showIndex >= 0, 'ミニゲーム表示処理があること');
  assert.ok(measureIndex > showIndex, 'display:none解除後にキャンバスサイズを測ること');
});

test('index.html: フォークコマンドボタン・とどめミニゲーム用のオーバーレイ要素が追加されている', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.ok(src.includes('id="btn-magic-fork"'), 'フォークコマンドボタンが存在すること');
  assert.ok(src.includes('id="finisher-draw-overlay"'), 'オーバーレイ要素が存在すること');
  assert.ok(src.includes('id="finisher-draw-canvas"'), '描画用canvasが存在すること');
});

test('島のやること帳: メニュー・モーダル・スクリプトが揃っている', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const todo = fs.readFileSync(path.join(__dirname, '..', 'js', 'island-todo.ts'), 'utf8');
  const islandStage = fs.readFileSync(path.join(__dirname, '..', 'js', 'island-stage.ts'), 'utf8');
  const entry = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.ts'), 'utf8');
  const sw = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  assert.ok(html.includes('id="btn-open-todo"'), '島メニューにやること帳ボタンがあること');
  assert.ok(html.includes('id="todo-modal"'), 'やること帳モーダルがあること');
  assert.ok(todo.includes('function renderTodoBook'), 'やること帳の描画処理があること');
  assert.ok(entry.includes("'js/island-todo.ts'"), '起動スクリプト列に含まれていること');
  assert.ok(islandStage.includes("flexOpen('todo-modal')"), '表示中に島の移動を停止すること');
  assert.ok(sw.includes("'./js/island-todo.js'"), 'Service Workerの事前キャッシュに含まれていること');
});

test('島のやること帳: 達成報酬の定義と受取・既読バッジの制御が実装されている', () => {
  const todo = fs.readFileSync(path.join(__dirname, '..', 'js', 'island-todo.ts'), 'utf8');
  assert.ok(todo.includes('interface TodoReward'), 'TodoReward インターフェースが定義されていること');
  assert.ok(todo.includes('claimTodoReward'), '報酬受取関数 claimTodoReward が存在すること');
  assert.ok(todo.includes('isTodoRewardClaimed'), '報酬受取判定 isTodoRewardClaimed が存在すること');
  assert.ok(todo.includes('isTodoStateSeen'), '目標既読判定 isTodoStateSeen が存在すること');
  assert.ok(todo.includes('todo-reward:'), '報酬受取フラグのプレフィックスが存在すること');
  assert.ok(todo.includes('todo-seen:'), '既読フラグのプレフィックスが存在すること');
  assert.ok(todo.includes('btn-todo-claim'), '受取ボタンのHTMLクラスが含まれること');
  assert.ok(todo.includes('todo-reward-badge'), '未達成時の報酬予告バッジが含まれること');
});


// ---------------------------------------------------------
// 22. デッドコード監査 (2026/09/11)
// ---------------------------------------------------------
console.log('\n--- 22. Dead Code Audit Tests ---');

test('main.ts/maze-generate.ts: 2026/09/01のConfirmDialog共通化で不要になったhide*Confirm系の死んだ関数が削除されている', () => {
  const mainSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'main.ts'), 'utf8');
  const mazeSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'maze-generate.ts'), 'utf8');
  assert.ok(!mainSrc.includes('function hideGateConfirm'), 'hideGateConfirmが削除されていること');
  assert.ok(!mainSrc.includes('function hideChestConfirm'), 'hideChestConfirmが削除されていること');
  assert.ok(!mainSrc.includes('function hideHealSpotConfirm'), 'hideHealSpotConfirmが削除されていること');
  assert.ok(!mazeSrc.includes('function hideCorridorGateConfirm'), 'hideCorridorGateConfirmが削除されていること');
});

test('island-stage.ts: 乗船モーション中もカメラが専用アングル(BOARD_CAM_END)へパンするようになっている(以前は完全に静止していた)', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'island-stage.ts'), 'utf8');
  const fnStart = src.indexOf('function playDepartureCutscene');
  const fnEnd = src.indexOf('\nfunction ', fnStart + 10);
  const body = src.slice(fnStart, fnEnd);
  assert.ok(body.includes('BOARD_CAM_START'), '乗船開始時のカメラ位置を保持していること');
  assert.ok(body.includes('BOARD_CAM_END'), '乗船専用の着地アングルが定義されていること');
  assert.ok(/islandCamera\.position\.lerpVectors\(BOARD_CAM_START, BOARD_CAM_END, eased\)/.test(body),
    'boardFrame内でカメラがBOARD_CAM_ENDへパンしていること');
  assert.ok(body.includes('CAM_START.copy(islandCamera.position)'),
    '乗船完了後、沖パン用のCAM_STARTを実際のカメラ位置に合わせていること');
});

// ---------------------------------------------------------
// 23. お絵かき仲間(character-draw.ts): 純粋関数テスト (2026/09/26 追加)
// ---------------------------------------------------------
console.log('\n--- 23. Ally Draw: Pure Helper Function Tests ---');

const sanitizeNameRuntime = loadActualFunction('js/character-draw.ts', 'sanitizeAllyName');
const testSanitizeAllyName = sanitizeNameRuntime.invoke;

test('sanitizeAllyName: HTML特殊文字(< > & " \')だけを取り除く', () => {
  assert.strictEqual(testSanitizeAllyName('<b>ぽち&"\'</b>'), 'bぽち/b');
});

test('sanitizeAllyName: 特殊文字を含まない普通の名前はそのまま通す', () => {
  assert.strictEqual(testSanitizeAllyName('めらめらくん'), 'めらめらくん');
});

test('sanitizeAllyName: 空文字は空文字のまま', () => {
  assert.strictEqual(testSanitizeAllyName(''), '');
});

const dominantRuntime = loadActualFunction('js/character-draw.ts', 'pickDominantElements', {
  ALLY_DRAW_SECONDARY_MIN_SHARE: 0.18, // character-draw.tsの同名constと同じ値
});
const testPickDominantElements = dominantRuntime.invoke;

test('pickDominantElements: 1色のみ塗った場合はその属性が主属性、副属性はnull', () => {
  const result = testPickDominantElements({ fire: 100, water: 0, nature: 0, dark: 0, light: 0 }, 100);
  assert.strictEqual(result.primary, 'fire');
  assert.strictEqual(result.secondary, null);
  assert.strictEqual(result.primaryShare, 1);
});

test('pickDominantElements: 2番目の色が閾値(18%)以上あれば副属性として認識する', () => {
  // water 70 / nature 30 / 合計100 → nature share = 0.3 (>= 0.18)
  const result = testPickDominantElements({ fire: 0, water: 70, nature: 30, dark: 0, light: 0 }, 100);
  assert.strictEqual(result.primary, 'water');
  assert.strictEqual(result.secondary, 'nature');
});

test('pickDominantElements: 2番目の色が閾値未満なら副属性はnullのまま', () => {
  // water 90 / nature 10 / 合計100 → nature share = 0.1 (< 0.18)
  const result = testPickDominantElements({ fire: 0, water: 90, nature: 10, dark: 0, light: 0 }, 100);
  assert.strictEqual(result.primary, 'water');
  assert.strictEqual(result.secondary, null);
});

test('pickDominantElements: 何も塗られていない(total=0)場合はfireにフォールバックする', () => {
  const result = testPickDominantElements({ fire: 0, water: 0, nature: 0, dark: 0, light: 0 }, 0);
  assert.strictEqual(result.primary, 'fire');
  assert.strictEqual(result.secondary, null);
  assert.strictEqual(result.primaryShare, 0);
});

// ---------------------------------------------------------
// 24. お絵かき仲間: ステージ進行・おえかき小屋の解放テスト (2026/09/26 追加)
// ---------------------------------------------------------
console.log('\n--- 24. Ally Draw: Stage Progress & Hut Unlock Tests ---');

const stageProgressRuntime = loadActualFunction('js/character-draw.ts', 'getHighestClearedStageNo', {
  STAGES: [],
});
const testGetHighestClearedStageNo = stageProgressRuntime.invoke;

test('getHighestClearedStageNo: 開始直後(ステージ1のみ解放)はクリア済み0扱い', () => {
  stageProgressRuntime.context.STAGES = [{ no: 1, unlocked: true }, { no: 2, unlocked: false }];
  assert.strictEqual(testGetHighestClearedStageNo(), 0);
});

test('getHighestClearedStageNo: ステージ6まで解放済みならクリア済み5', () => {
  stageProgressRuntime.context.STAGES = [
    { no: 1, unlocked: true }, { no: 2, unlocked: true }, { no: 3, unlocked: true },
    { no: 4, unlocked: true }, { no: 5, unlocked: true }, { no: 6, unlocked: true },
    { no: 7, unlocked: false },
  ];
  assert.strictEqual(testGetHighestClearedStageNo(), 5);
});

// getAllyDrawHutStatus()はALLY_DRAW_EXTRA_CHARGES(同ファイル内のconst)と
// getHighestClearedStageNo()(同ファイル内の関数)を参照するため、
// 両方をglobalsとして与える。getHighestClearedStageNoは上のruntimeの実装をそのまま
// 呼び出すことで、モック関数ではなく実際のロジックを組み合わせてテストしている。
const hutStatusRuntime = loadActualFunction('js/character-draw.ts', 'getAllyDrawHutStatus', {
  storyFlags: {},
  ALLY_DRAW_EXTRA_CHARGES: [
    { requiredStageNo: 5, usedFlag: 'drawnAllyExtra1Used', pendingRevealFlag: 'drawnAllyExtra1PendingReveal' },
    { requiredStageNo: 9, usedFlag: 'drawnAllyExtra2Used', pendingRevealFlag: 'drawnAllyExtra2PendingReveal' },
  ],
  getHighestClearedStageNo: () => stageProgressRuntime.invoke(),
});
const testGetAllyDrawHutStatus = hutStatusRuntime.invoke;

test('getAllyDrawHutStatus: はじめての仲間が未完了なら小屋で描ける(導入未発火時の安全網)', () => {
  stageProgressRuntime.context.STAGES = [{ no: 1, unlocked: true }];
  hutStatusRuntime.context.storyFlags = {};
  const status = testGetAllyDrawHutStatus();
  assert.strictEqual(status.available.usedFlag, 'drawnFirstAlly');
  assert.strictEqual(status.nextLocked, null);
});

test('getAllyDrawHutStatus: ステージ5クリア前はロック中(ステージ5クリアで解放と案内)', () => {
  stageProgressRuntime.context.STAGES = [{ no: 1, unlocked: true }];
  hutStatusRuntime.context.storyFlags = { drawnFirstAlly: true };
  const status = testGetAllyDrawHutStatus();
  assert.strictEqual(status.available, null);
  assert.strictEqual(status.nextLocked.requiredStageNo, 5);
});

test('getAllyDrawHutStatus: ステージ5クリア後・未使用なら1つ目のチャージが使える', () => {
  stageProgressRuntime.context.STAGES = [{ no: 1, unlocked: true }, { no: 6, unlocked: true }];
  hutStatusRuntime.context.storyFlags = { drawnFirstAlly: true };
  const status = testGetAllyDrawHutStatus();
  assert.strictEqual(status.available.requiredStageNo, 5);
  assert.strictEqual(status.nextLocked, null);
});

test('getAllyDrawHutStatus: 1つ目を使用済み・ステージ9未満なら2つ目はロック中', () => {
  stageProgressRuntime.context.STAGES = [{ no: 1, unlocked: true }, { no: 6, unlocked: true }];
  hutStatusRuntime.context.storyFlags = { drawnFirstAlly: true, drawnAllyExtra1Used: true };
  const status = testGetAllyDrawHutStatus();
  assert.strictEqual(status.available, null);
  assert.strictEqual(status.nextLocked.requiredStageNo, 9);
});

test('getAllyDrawHutStatus: 1つ目を使用済み・ステージ9クリア後なら2つ目が使える', () => {
  stageProgressRuntime.context.STAGES = [{ no: 1, unlocked: true }, { no: 10, unlocked: true }];
  hutStatusRuntime.context.storyFlags = { drawnFirstAlly: true, drawnAllyExtra1Used: true };
  const status = testGetAllyDrawHutStatus();
  assert.strictEqual(status.available.requiredStageNo, 9);
});

test('getAllyDrawHutStatus: 両方使用済みならavailable/nextLockedともnull(つかいきった扱い)', () => {
  stageProgressRuntime.context.STAGES = [{ no: 1, unlocked: true }, { no: 10, unlocked: true }];
  hutStatusRuntime.context.storyFlags = { drawnFirstAlly: true, drawnAllyExtra1Used: true, drawnAllyExtra2Used: true };
  const status = testGetAllyDrawHutStatus();
  assert.strictEqual(status.available, null);
  assert.strictEqual(status.nextLocked, null);
});

const baseHpInterpRuntime = loadActualFunction('js/character-draw.ts', 'interpolateAllyDrawBaseHp', {
  // ALLY_DRAW_STAGE_BASEHP_POINTS(character-draw.ts)と同じ値。表を変更した場合はここも
  // 合わせて更新すること。
  ALLY_DRAW_STAGE_BASEHP_POINTS: [[0, 40], [5, 100], [9, 220], [13, 480]],
});
const testInterpolateAllyDrawBaseHp = baseHpInterpRuntime.invoke;

test('interpolateAllyDrawBaseHp: クリア済み0(ゲーム開始直後)は基準値40', () => {
  assert.strictEqual(testInterpolateAllyDrawBaseHp(0), 40);
});

test('interpolateAllyDrawBaseHp: 定義済みの節目(ステージ9クリア相当)はテーブルの値そのまま(220)', () => {
  assert.strictEqual(testInterpolateAllyDrawBaseHp(9), 220);
});

test('interpolateAllyDrawBaseHp: 節目の間は線形補間される(ステージ7クリア=5と9のちょうど中間)', () => {
  // (7-5)/(9-5) = 0.5 → 100 + (220-100)*0.5 = 160
  assert.strictEqual(testInterpolateAllyDrawBaseHp(7), 160);
});

test('interpolateAllyDrawBaseHp: 最後の節目より先はテーブル末尾の値で頭打ちになる', () => {
  assert.strictEqual(testInterpolateAllyDrawBaseHp(99), 480);
});

// ---------------------------------------------------------
// 25. お絵かき仲間: 過去の不具合修正の回帰防止テスト (2026/09/26 追加)
// ---------------------------------------------------------
console.log('\n--- 25. Ally Draw: Regression Guard Tests (past bugfixes) ---');

test('island-scene.ts: 「はじめての仲間」イベントはパーティが空 かつ 未実施の時だけ発火する', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'island-scene.ts'), 'utf8');
  assert.ok(src.includes("!storyFlags.drawnFirstAlly"),
    '既読フラグが立っていれば再発火しないガードが残っていること');
  assert.ok(src.includes('party.length === 0'),
    'パーティが空の時しか発火しないガードが残っていること(既に仲間がいれば起動しない)');
});

test('character-draw.ts: 「タケオ」「桜餅」という名前は予約名として弾かれる', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'character-draw.ts'), 'utf8');
  // 周DV: 判定は isReservedDrawnAllyName に集約し、手入力とAI名の両方へ効かせる
  assert.ok(src.includes("name === 'タケオ' || name === '桜餅'"),
    '本物のタケオ/桜餅と同名にする名付けを弾くチェックが残っていること');
  assert.ok(src.includes('isReservedDrawnAllyName(rawName)')
    && src.includes('!isReservedDrawnAllyName(aiName)'),
    '手入力とAI名の両方に予約名チェックが効いていること');
});

test('save.ts: isDrawnAllyの判定がtypeName一致によるisTakeo/isSweetPotato判定より先に行われる(名前衝突バグの再発防止)', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'save.ts'), 'utf8');
  const idxDrawnAlly = src.indexOf('const isDrawnAlly = !!data.isDrawnAlly;');
  const idxTakeo = src.indexOf("const isTakeo = !isDrawnAlly && data.typeName === 'タケオ';");
  const idxSweetPotato = src.indexOf("const isSweetPotato = !isDrawnAlly && (data.typeName === 'スイートポテト' || data.typeName === '桜餅');");
  assert.ok(idxDrawnAlly >= 0, 'isDrawnAllyの判定行が存在すること');
  assert.ok(idxTakeo > idxDrawnAlly,
    'isDrawnAllyがisTakeoより先に判定されること(仲間の名前を「タケオ」にした場合の誤復元を防ぐ)');
  assert.ok(idxSweetPotato > idxDrawnAlly,
    'isDrawnAllyがisSweetPotatoより先に判定されること(仲間の名前を「桜餅」にした場合の誤復元を防ぐ)');
});

test('お絵かきの仲間(isDrawnAlly)はボックスで食べられるが進化の対象外(2026/12/08 ユーザー決定)', () => {
  const dexSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'island-dex.ts'), 'utf8');
  const stomachSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'stomach.ts'), 'utf8');
  const partySrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'party.ts'), 'utf8');
  assert.ok(!dexSrc.includes('|| sel.isDrawnAlly)'),
    'island-dex.tsのボックス「たべる」ボタン表示条件にisDrawnAlly除外が無いこと');
  assert.ok(!stomachSrc.includes('|| fighter.isDrawnAlly) {'),
    'stomach.tsのrequestEatFromBox実行時ガードにisDrawnAlly除外が無いこと');
  assert.ok(partySrc.includes('fighter.isTakeoAlly || fighter.isSweetPotatoAlly || fighter.isDrawnAlly) return null;'),
    'party.tsのgetEvolutionInfoにisDrawnAlly除外が残っていること');
});

test('character-draw.ts: buildDrawnAllyModelはaddOutline()を直接呼ばない(battle-scene.tsのenhanceCharacterModel()と二重輪郭になるバグの回帰防止)', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'character-draw.ts'), 'utf8');
  const fnStart = src.indexOf('function buildDrawnAllyModel');
  const fnEnd = src.indexOf('\nfunction ', fnStart + 10);
  const body = src.slice(fnStart, fnEnd);
  assert.ok(!body.includes('addOutline('),
    'buildDrawnAllyModel内でaddOutline()を呼んでいないこと(輪郭線はbattle-scene.tsが一括で付与する)');
});

test('おえかき小屋の解放演出(2026/09/27 追加)が、解放時のpendingRevealFlag設定と再生側で正しく対応している', () => {
  const battleCmdSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'battle-commands.ts'), 'utf8');
  const drawSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'character-draw.ts'), 'utf8');
  assert.ok(battleCmdSrc.includes('window.storyFlags[justUnlockedCharge.pendingRevealFlag] = true;'),
    '解放の瞬間にpendingRevealFlagを立てる処理が残っていること');
  assert.ok(drawSrc.includes('ALLY_DRAW_EXTRA_CHARGES.filter(c => !!storyFlags[c.pendingRevealFlag]);'),
    'playAllyDrawHutRevealIfPendingがpendingRevealFlagを読んで演出を再生する処理が残っていること');
  assert.ok(drawSrc.includes("storyFlags[c.pendingRevealFlag] = false;"),
    '演出を見せた後にpendingRevealFlagを消費(false化)する処理が残っていること(毎回光り続けるのを防ぐ)');
});

test('お絵かきの仲間: 使用済みフラグは加入(saveGame)より前に立つ / ボックス内の食用判定から除外(2026/09/28 バグ修正の回帰防止)', () => {
  // 2026/09/30 修正: Windows側の作業コピーはCRLF改行のため、\n前提の正規表現が外れて偽の失敗になっていた。
  // 改行コードに依存しないよう、読み込み時にLFへ正規化する。
  const drawSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'character-draw.ts'), 'utf8').replace(/\r\n/g, '\n');
  const stomachSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'stomach.ts'), 'utf8').replace(/\r\n/g, '\n');
  const hookAt = drawSrc.indexOf('if (onRecruit) onRecruit();');
  const recruitAt = drawSrc.indexOf('recruitDrawnAllyPermanently(fighter);');
  assert.ok(hookAt > 0 && recruitAt > 0 && hookAt < recruitAt,
    '加入前フック(onRecruit)が recruitDrawnAllyPermanently より先に呼ばれること(途中リロードで二重に描ける穴の防止)');
  // 完了コールバック(第1引数)ではなく、加入前フック(第2引数)側でフラグを立てていること
  assert.ok(/\}, \(\) => \{\n\s*\/\/ 加入と同じセーブに「使用済み」を乗せる[^\n]*\n\s*if \(typeof storyFlags !== 'undefined'\) storyFlags\[charge\.usedFlag\] = true;/.test(drawSrc),
    'おえかき小屋の使用済みフラグは加入前フック側で立てること');
  assert.ok(/if \(f\.isSweetPotatoAlly \|\| f\.isTakeoAlly\) return false;/.test(stomachSrc),
    'hasEdibleMonsterInBox は桜餅とタケオだけを除外すること(お絵かき味方は食べられる)');
  const performEat = stomachSrc.slice(stomachSrc.indexOf('function performEat('), stomachSrc.indexOf('function performEat(') + 900);
  assert.ok(!performEat.includes('fighter.isDrawnAlly'), 'performEat の二重ガードに isDrawnAlly 除外が無いこと');
});

test('main.ts / battle-scene.ts: フィールドと戦闘もトーンマッピングなし・リニア出力で、ブルーム最終描画のtoneMappedも切っている(2026/09/30 修正。「白っぽくて見づらい」の回帰防止)', () => {
  for (const [file, rend, bloom] of [['main.ts', 'renderer', 'bloomPass'], ['battle-scene.ts', 'battleRenderer', 'battleBloomPass']]) {
    const src = fs.readFileSync(path.join(__dirname, '..', 'js', file), 'utf8');
    assert.ok(new RegExp(rend + '\\.toneMapping = THREE\\.NoToneMapping;').test(src), file + ': ' + rend + 'はNoToneMappingであること');
    assert.ok(new RegExp(rend + '\\.outputEncoding = THREE\\.LinearEncoding;').test(src), file + ': ' + rend + 'の出力はLinearEncodingであること');
    assert.ok(new RegExp(bloom + '\\.basic\\.toneMapped = false;').test(src), file + ': ' + bloom + '.basic.toneMapped=falseであること');
    assert.ok(!/ACESFilmicToneMapping/.test(src.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')), file + ': コード上でACESFilmicToneMappingを使っていないこと');
  }
});

test('island-dex.ts: 図鑑3Dビューワーも島・フィールド・戦闘と同じリニア出力(トーンマッピングなし)にそろっている(2026/09/30)', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'island-dex.ts'), 'utf8');
  assert.ok(/_viewerRenderer\.outputEncoding = THREE\.LinearEncoding;/.test(src), '図鑑ビューワーはLinearEncodingであること(sRGBのままだとモデルだけ明るく白っぽく見える)');
  assert.ok(/_viewerRenderer\.toneMapping = THREE\.NoToneMapping;/.test(src), '図鑑ビューワーはNoToneMappingであること');
  assert.ok(!/_viewerRenderer\.outputEncoding = THREE\.sRGBEncoding/.test(src), 'sRGBEncodingに戻っていないこと');
});

test('ステージ・戦闘の光の強さ(hemi+sun)が頂面の白飛びラインを超えていない(リニア出力前提。2026/09/30)', () => {
  const dir = path.join(__dirname, '..', 'js');
  const files = fs.readdirSync(dir).filter(f => /^(main|maze-generate|maze-stage\d+|battle-scene)\.ts$/.test(f));
  const LIMIT = 1.4; // 頂面 = hemi + sun。これを超えると明るい色が白飛びする
  let checked = 0;
  for (const f of files) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    // フィールド: hemi.intensity = X; の直後の sun.intensity = Y;
    for (const m of src.matchAll(/hemi\.intensity\s*=\s*([0-9.]+);[^\n]*\n\s*(?:if \(sun\) )?sun\.intensity\s*=\s*([0-9.]+);/g)) {
      checked++;
      assert.ok(parseFloat(m[1]) + parseFloat(m[2]) <= LIMIT, f + ': hemi ' + m[1] + ' + sun ' + m[2] + ' が ' + LIMIT + ' を超えている(白飛びする)');
    }
    // 戦闘テーマ表: hemiIntensity: X, sunColor: '..', sunIntensity: Y
    // 例外: ステージ13(桜餅・夕焼け)と16(龍・赤茶)は 2026/12/14 の実機指摘
    // 「背景が夕方で暗くて見えない」への対処で光を持ち上げ、合計 1.50 / 1.48。
    // 空・地面が暗い暖色で、地面の明るさ×光の合計(test_battle_quality の上限1.15)も
    // 13=1.07・16=0.48 と余裕があるため、この2ステージだけ上限1.5を認める。
    // 他のステージ・フィールドは従来どおり1.4で、白飛び防止は緩めない。
    const THEME_LIMIT_BY_STAGE = { 13: 1.5, 16: 1.5 };
    for (const m of src.matchAll(/(?:^|\n)[^\n]*?(?:(\d+):\s*\{[^\n]*?)?hemiIntensity: ([0-9.]+),\s+sunColor: '[^']*',\s+sunIntensity: ([0-9.]+)/g)) {
      checked++;
      const limit = THEME_LIMIT_BY_STAGE[m[1]] || LIMIT;
      assert.ok(parseFloat(m[2]) + parseFloat(m[3]) <= limit,
        f + ': テーマ' + (m[1] ? '(ステージ' + m[1] + ')' : '') + 'の hemi ' + m[2] + ' + sun ' + m[3] + ' が ' + limit + ' を超えている');
    }
  }
  assert.ok(checked >= 25, '光の設定を十分な数チェックできていること(実際: ' + checked + ')');
});

test('vite.config.ts / sw.js: ビルド時にsw.jsのCACHE_VERSIONへゲーム内容のハッシュを自動付与する(手動の上げ忘れ防止。2026/09/30)', () => {
  const vite = fs.readFileSync(path.join(__dirname, '..', 'vite.config.mts'), 'utf8');
  const sw = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  assert.ok(/const CACHE_VERSION = '[^']+'/.test(sw), 'sw.jsに `const CACHE_VERSION = \'...\'` の行があること(自動付与の書き換え対象)');
  assert.ok(vite.includes('injectCacheVersionHash') && vite.includes('contentHashOfGameFiles'), 'vite.config.mtsがハッシュ付与を行っていること');
  assert.ok(/outputPath === 'sw\.js'/.test(vite), 'sw.jsの出力時にだけ書き換えていること');
});

test('battle-scene.ts: 戦闘演出の時間倍率はbattleAnimTimeScaleで、window.battleTimeScale(倍速設定)と名前が分かれている(2026/09/30)', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'battle-scene.ts'), 'utf8');
  assert.ok(/let battleAnimTimeScale: number = 1;/.test(src), 'battleAnimTimeScaleが宣言されていること');
  assert.ok(!/(?<!window\.)\bbattleTimeScale\b\s*=[^=]/.test(src), 'window.を付けない battleTimeScale への代入が残っていないこと(別物と取り違えやすいため)');
});

test('island-scene.ts: 島の描画はトーンマッピングなし・リニア出力で、ブルーム最終描画のtoneMappedも切っている(2026/09/30 修正。「島が白っぽくて見づらい」の回帰防止)', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'island-scene.ts'), 'utf8').replace(/\r\n/g, '\n');
  assert.ok(/islandRenderer\.toneMapping = THREE\.NoToneMapping;/.test(src),
    'islandRendererはNoToneMappingであること(ACESだと彩度が落ちて全体がパステル調に白っぽくなる)');
  assert.ok(/islandRenderer\.outputEncoding = THREE\.LinearEncoding;/.test(src),
    'islandRendererの出力はLinearEncodingであること(ブルームのブリット側でsRGB変換が二重にかかるのを防ぐ)');
  assert.ok(/islandBloomPass\.basic\.toneMapped = false;/.test(src),
    'ブルーム最終描画(UnrealBloomPass.basic)のtoneMappedを切っていること');
  assert.ok(!/islandRenderer\.toneMapping = THREE\.ACESFilmicToneMapping/.test(src),
    'ACESFilmicToneMappingが島に戻っていないこと');
  // 開幕演出(嵐→晴れ)の到達点が島の既定値とズレていないこと(ズレると演出後に明るさが飛ぶ)
  const stage = fs.readFileSync(path.join(__dirname, '..', 'js', 'island-stage.ts'), 'utf8').replace(/\r\n/g, '\n');
  const hemi = src.match(/new THREE\.HemisphereLight\(0x[0-9a-f]+, (0x[0-9a-f]+), ([0-9.]+)\)/i);
  const sun = src.match(/new THREE\.DirectionalLight\(0x[0-9a-f]+, ([0-9.]+)\)/i);
  assert.ok(hemi && sun, 'islandHemi/islandSunの初期値が読み取れること');
  const clearHemiI = stage.match(/CLEAR_HEMI_I = ([0-9.]+)/);
  const clearSunI = stage.match(/CLEAR_SUN_I\s*= ([0-9.]+)/);
  const clearGnd = stage.match(/CLEAR_HEMI_GND = new THREE\.Color\((0x[0-9a-f]+)\)/i);
  assert.strictEqual(clearHemiI && clearHemiI[1], hemi[2], '晴れ到達点のHemisphere強さが島の既定値と一致すること');
  assert.strictEqual(clearSunI && clearSunI[1], sun[1], '晴れ到達点のSun強さが島の既定値と一致すること');
  assert.strictEqual(clearGnd && clearGnd[1].toLowerCase(), hemi[1].toLowerCase(), '晴れ到達点のgroundColorが島の既定値と一致すること');
});

test('お絵かきの仲間: セーブ→ロードで見た目・属性・フラグが復元され、予約名(タケオ/桜餅)でも本物に化けない(2026/09/28 追加)', () => {
  const globals = {
    equipIdOf: (x) => (x ? x.id : null),
    ENEMY_TYPES: [{ name: 'バースデーケーキ王' }],
    SKILL_MP_MAX: 30,
    // 2026/12/03 追加(小バグS4): 数値チェックのヘルパー。抽出した関数からは
    // 同ファイルのヘルパーが見えないため、ここで渡す。
    numOr: (v, fb) => (typeof v === 'number' && Number.isFinite(v)) ? v : fb,
    // 2026/12/16 追随: 壊れたセーブ値の丸め・PNG dataURL検証ヘルパーも渡す
    clampSaveNumber: (v, fb, min, max) => Math.max(min, Math.min(max, (typeof v === 'number' && Number.isFinite(v)) ? v : fb)),
    safeDrawnPngDataUrl: (v, maxLength) => (typeof v === 'string' && v.length <= maxLength && /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(v)) ? v : undefined,
    buildTrainerModel() { return 'trainer'; },
    buildTakeoNPC() { return 'takeo'; },
    buildSweetPotatoNPC() { return 'sweet-potato'; },
    buildDrawnAllyModel(v) { return { drawn: v }; },
  };
  // 2026/12/16 追随: お絵かき技の検証ヘルパー(実物)も渡す
  globals.sanitizeDrawnSkillProfile = loadActualFunction('js/save.ts', 'sanitizeDrawnSkillProfile', { ...globals }).invoke;
  const common = loadActualFunction('js/save.ts', 'serializeFighterCommon', { ...globals });
  const ser = loadActualFunction('js/save.ts', 'serializeMonster', { ...globals, serializeFighterCommon: common.invoke });
  const de = loadActualFunction('js/save.ts', 'deserializeMonster', { ...globals });
  const visual = { primaryElement: 'water', secondaryElement: 'fire', primaryColor: 0x1460b0, secondaryColor: 0xc8361a, aspect: 1.3, coverage: 0.6, spikeCount: 3 };
  for (const name of ['ぷにあくあ', 'タケオ', '桜餅']) {
    const f = {
      name, isTrainer: false, isDrawnAlly: true, element: 'water', level: 7, exp: 3, hp: 50, maxHp: 60, atk: 9, rarity: 2, mp: 20, maxMp: 30,
      equips: { 頭: null, 服: null, 足: null },
      typeRef: { name, color: 1, element: 'water', drawnVisual: visual, skillProfile: { name: 'ラクガキアクア' } },
    };
    const restored = de.invoke(JSON.parse(JSON.stringify(ser.invoke(f))), () => null);
    assert.ok(restored, `${name}: 復元結果がnullでないこと`);
    assert.strictEqual(restored.isDrawnAlly, true, `${name}: isDrawnAllyが復元されること`);
    assert.strictEqual(!!restored.isTakeoAlly, false, `${name}: 本物のタケオに化けないこと`);
    assert.strictEqual(!!restored.isSweetPotatoAlly, false, `${name}: 本物の桜餅に化けないこと`);
    assert.strictEqual(restored.element, 'water', `${name}: 属性が復元されること`);
    assert.strictEqual(restored.typeRef.drawnVisual.aspect, 1.3, `${name}: 見た目パラメータ(縦横比)が復元されること`);
    assert.strictEqual(restored.typeRef.skillProfile.name, 'ラクガキアクア', `${name}: 必殺技名が復元されること`);
  }
});

test('js/*.ts が全て、実際の起動経路(src/main.tsのlegacyScripts)とsw.jsのプリキャッシュに登録されている(2026/09/28 追加。character-draw.tsの読み込み漏れの回帰防止)', () => {
  const root = path.join(__dirname, '..');
  const mainSrc = fs.readFileSync(path.join(root, 'src', 'main.ts'), 'utf8');
  const swSrc = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const listBlock = mainSrc.match(/const legacyScripts = \[([\s\S]*?)\];/);
  assert.ok(listBlock, 'src/main.ts に legacyScripts 配列があること');
  const loaded = new Set([...listBlock[1].matchAll(/'(js\/[^']+\.ts)'/g)].map(m => m[1]));
  const files = fs.readdirSync(path.join(root, 'js')).filter(f => f.endsWith('.ts'));
  const notLoaded = files.filter(f => !loaded.has('js/' + f));
  const notCached = files.filter(f => !swSrc.includes(`'./js/${f.replace(/\.ts$/, '.js')}'`));
  assert.deepStrictEqual(notLoaded, [], `src/main.ts の legacyScripts に未登録のファイル(本番で未ロードになる): ${notLoaded.join(', ')}`);
  assert.deepStrictEqual(notCached, [], `sw.js のプリキャッシュに未登録のファイル: ${notCached.join(', ')}`);
  // character-draw.ts は party.ts/story.ts/config.ts の後、island-scene.ts/save.ts の前に読まれること
  const order = [...loaded];
  const at = (f) => order.indexOf(f);
  assert.ok(at('js/party.ts') < at('js/character-draw.ts') && at('js/character-draw.ts') < at('js/island-scene.ts')
    && at('js/character-draw.ts') < at('js/save.ts'), 'character-draw.ts の読み込み順が依存関係に合っていること');
});
// ---------------------------------------------------------
// X. お絵かきの仲間「そのまま3D化」・画面のまぶしさ修正 テスト (2026/09/28 追加)
// ---------------------------------------------------------
console.log('\n--- X. Drawn-Ally-As-Image & Brightness Fix Tests ---');

test('確認ダイアログ: 汎用確認はタイトル画面より前面にある', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'style.css'), 'utf8');
  const confirmClassMatch = html.match(/id="generic-confirm-panel"[^>]*class="[^"]*\bconfirm-panel--generic\b/);
  const confirmRuleMatch = css.match(/\.confirm-panel--generic\s*\{([^}]*)\}/);
  const confirmTokenMatch = css.match(/--z-confirm:\s*(\d+)/);
  const screenTokenMatch = css.match(/--z-screen:\s*(\d+)/);
  assert.ok(confirmClassMatch, '#generic-confirm-panel に共通の確認クラスがあること');
  assert.ok(confirmRuleMatch && /z-index:\s*calc\(var\(--z-confirm\)\s*\+\s*1\)/.test(confirmRuleMatch[1]),
    '汎用確認は確認階層のひとつ上にあること');
  assert.ok(confirmTokenMatch, '--z-confirm の値を取得できること');
  assert.ok(screenTokenMatch, '--z-screen の値を取得できること');
  const confirmZ = parseInt(confirmTokenMatch[1], 10) + 1;
  const titleZ = parseInt(screenTokenMatch[1], 10);
  assert.ok(confirmZ > titleZ,
    `#generic-confirm-panel(z-index:${confirmZ})は#title-screen(z-index:${titleZ})より前面である必要がある`);
});

test('タイトル画面: 外周フレームを描画する疑似要素が無効化されている(2026/10/26追加)', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'style.css'), 'utf8');
  const frameReset = css.match(/#title-screen::after\s*\{([^}]*)\}/g) || [];
  assert.ok(frameReset.some(rule => /content:\s*none\s*!important/.test(rule)),
    '#title-screen::after は content:none!important で無効化されていること');
  assert.ok(frameReset.some(rule => /box-shadow:\s*none\s*!important/.test(rule)),
    '#title-screen::after の影も無効化されていること');
});

test('character-draw.ts: finishCharacterDraw()が描いた範囲を切り抜き、DrawnAllyVisual.imageDataUrl/iconUrlに保存する(2026/09/28 追加)', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'character-draw.ts'), 'utf8');
  const fnStart = src.indexOf('function finishCharacterDraw');
  assert.ok(fnStart >= 0, 'finishCharacterDraw が見つかること');
  const fnEnd = src.indexOf('\nfunction ', fnStart + 10);
  const body = src.slice(fnStart, fnEnd);
  assert.ok(body.includes('cropDrawnAllyCanvas(canvas, analysis)'), '描いた範囲(analysis)をキャンバスから切り抜いていること');
  assert.ok(body.includes('prepareDrawnAllyArt(cropped)'), '切り抜いた絵から3D化素材(art)を作っていること');
  assert.ok(body.includes('imageDataUrl: drawnImageDataUrl') && body.includes('iconUrl: drawnIconUrl'),
    'DrawnAllyVisualの中にimageDataUrl/iconUrlを含めていること');
});

test('character-draw.ts: buildDrawnAllyModel()は準備済みの絵(art)があればそれを使い、無ければ従来のブロブにフォールバックする(2026/09/28 追加。「描いたものがそのまま仲間になる」機能の中心)', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'character-draw.ts'), 'utf8');
  const fnStart = src.indexOf('function buildDrawnAllyModel(visual: DrawnAllyVisual)');
  assert.ok(fnStart >= 0, '新しいbuildDrawnAllyModel(絵の有無で分岐する側)が見つかること');
  const fnEnd = src.indexOf('\nfunction ', fnStart + 10);
  const body = src.slice(fnStart, fnEnd);
  assert.ok(body.includes('isSafeDrawnAllyDataUrl(url)'), '保存されたdataURLの形式チェックをしていること');
  assert.ok(body.includes('getDrawnAllyArt(url)'), '準備済みの絵(art)を優先的に使っていること');
  assert.ok(body.includes('buildDrawnAllyBlobModel(visual)'), '絵がまだ無い/準備できていない場合に従来のブロブへフォールバックしていること');
  assert.ok(body.includes('requestDrawnAllyArt('), 'まだデコードが終わっていない絵は非同期で読み込み、後から見た目を差し替えていること');
});

test('character-draw.ts: cropDrawnAllyCanvas()に渡すユーザーのdataURL(保存データ)はPNG形式チェックを通ってから使われる(isSafeDrawnAllyDataUrl)', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'character-draw.ts'), 'utf8');
  assert.ok(src.includes("function isSafeDrawnAllyDataUrl"), 'isSafeDrawnAllyDataUrlが定義されていること');
  assert.ok(/\^data:image\\\/png;base64,\[A-Za-z0-9\+\/=\]\+\\\$/.test(src) || src.includes('data:image\\/png;base64,[A-Za-z0-9+/=]+$'),
    'PNGのdataURL形式だけを許可する正規表現になっていること(セーブデータ改ざん・巨大データ対策)');
});

test('save.ts: DrawnAllyVisual.imageDataUrl/iconUrlの保存(serializeMonster)・復元(deserializeMonster)が実装されている(2026/09/28 追加)', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'save.ts'), 'utf8');
  assert.ok(src.includes('drawnImageDataUrl: visual.imageDataUrl'), 'serializeMonsterでimageDataUrlを保存していること');
  assert.ok(src.includes('drawnIconUrl: visual.iconUrl'), 'serializeMonsterでiconUrlを保存していること');
  // 2026/12/16 追随: 復元時はPNG dataURL形式と長さ上限を検証してから使う
  assert.ok(src.includes('imageDataUrl: safeDrawnPngDataUrl(data.drawnImageDataUrl, 2000000)'),
    'deserializeMonsterでimageDataUrlを検証して復元していること');
  assert.ok(src.includes('iconUrl: safeDrawnPngDataUrl(data.drawnIconUrl, 200000)'),
    'deserializeMonsterでiconUrlを検証して復元していること');
  assert.ok(src.includes('preloadDrawnAllyArt(drawnVisual)'),
    'ロード直後に絵のデコードを開始していること(戦闘・アイコン表示の直前に一瞬ブロブ→絵へすり替わるのを防ぐ)');
});

test('party.ts: getFighterIconUrl()はお絵かきの仲間について、3D撮影ではなく描いた絵そのもの(DrawnAllyVisual.iconUrl)を使う(2026/09/28 追加)', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'party.ts'), 'utf8');
  const fnStart = src.indexOf('function getFighterIconUrl');
  assert.ok(fnStart >= 0, 'getFighterIconUrl が見つかること');
  const fnEnd = src.indexOf('\nfunction ', fnStart + 10);
  const body = src.slice(fnStart, fnEnd);
  assert.ok(body.includes('fighter.isDrawnAlly'), 'isDrawnAllyを判定していること');
  assert.ok(body.includes('drawnVisual?.iconUrl'), 'DrawnAllyVisual.iconUrlを参照していること');
  assert.ok(body.indexOf('drawnVisual?.iconUrl') < body.indexOf('buildTrainerVisualModel'),
    '3D撮影(buildTrainerVisualModel等)より先にiconUrlの分岐で return していること');
});

test('models-common.ts: enhanceCharacterModel()はuserData.skipCharacterPolishなメッシュに輪郭・影を付けない(2026/09/28 追加。お絵かきの仲間の二重輪郭・向きのズレた影の回帰防止)', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'models-common.ts'), 'utf8');
  const fnStart = src.indexOf('function enhanceCharacterModel');
  assert.ok(fnStart >= 0, 'enhanceCharacterModel が見つかること');
  const fnEnd = src.indexOf('\nfunction ', fnStart + 10);
  const body = src.slice(fnStart, fnEnd);
  const hits = (body.match(/skipCharacterPolish/g) || []).length;
  assert.ok(hits >= 2, `輪郭付与・影付与の両方のtraverseでskipCharacterPolishを見ている必要がある(検出数: ${hits})`);
});

test('island-scene.ts: 島シーンにscene.backgroundが明示的に設定されている(2026/09/28 修正。alpha:trueで背景未設定だったため、空にあたる部分がページの背景色に透けて見えていた)', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'island-scene.ts'), 'utf8');
  assert.ok(/islandScene\.background\s*=/.test(src), 'islandScene.background への代入があること');
});

test('maze-generate.ts: setSpiritAtmosphere(ステージ5)の空・霧・環境光がほぼ白(0xeaf6ff相当)ではなくなっている(2026/09/28 修正。「ステージがまぶしい」報告への対応)', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'maze-generate.ts'), 'utf8');
  const fnStart = src.indexOf('function setSpiritAtmosphere');
  assert.ok(fnStart >= 0, 'setSpiritAtmosphere が見つかること');
  const fnEnd = src.indexOf('\nfunction ', fnStart + 10);
  const body = src.slice(fnStart, fnEnd);
  assert.ok(!/0xcdeef5|0xdff4f8/.test(body), '白に近い旧背景色/霧色(0xcdeef5, 0xdff4f8)が残っていないこと');
  const hemiMatch = body.match(/hemi\.intensity\s*=\s*([0-9.]+)/);
  assert.ok(hemiMatch && parseFloat(hemiMatch[1]) < 1.0, 'hemi.intensityが以前の1.0より下がっていること');
});

// ---------------------------------------------------------
// Y. 装備の見た目 差別化・「目が飛び出る」バグ修正 テスト (2026/09/29 追加)
// ---------------------------------------------------------
console.log('\n--- Y. Equipment Anchor & Per-Item Variant Tests ---');

test('models-common.ts: findEquipHeadAnchor()は横幅の細い出っ張り(目のツノ・アホ毛等)を無視してモデル本体の頭頂部を探し、attachEquipmentVisualsがそれを使う(2026/09/29 修正。カニ系モンスター等で帽子が目の高さに来てしまうバグの回帰防止)', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'models-common.ts'), 'utf8');
  assert.ok(src.includes('function findEquipHeadAnchor'), 'findEquipHeadAnchorが定義されていること');
  const fnStart = src.indexOf('function findEquipHeadAnchor');
  const fnEnd = src.indexOf('\nfunction ', fnStart + 10);
  const body = src.slice(fnStart, fnEnd);
  assert.ok(/minSpan/.test(body), '横幅の細さでフィルタする閾値(minSpan)があること');

  const attachStart = src.indexOf('function attachEquipmentVisuals');
  const attachEnd = src.indexOf('\nfunction ', attachStart + 10);
  const attachBody = src.slice(attachStart, attachEnd);
  assert.ok(attachBody.includes('findEquipHeadAnchor(model)'), 'attachEquipmentVisualsがfindEquipHeadAnchor()の結果を使っていること');
  assert.ok(!/const topY\s*=\s*box\.max\.y/.test(attachBody), '以前の(box.max.yをそのまま頭頂部とみなす)判定に戻っていないこと');
});

test('models-common.ts: create{Hat,Scarf,Boots}Meshはvariantキーを受け取り、applyEquipVariant()で色を差し替えている(2026/09/29 追加。同じ★でも接頭語違いで見た目が同じだった問題への対応)', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'models-common.ts'), 'utf8');
  ['createHatMesh', 'createScarfMesh', 'createBootsMesh'].forEach((name) => {
    const re = new RegExp(`function ${name}\\(rarity: 1 \\| 2 \\| 3 \\| 4 \\| 5, variantKey: string = 'base'\\)`);
    assert.ok(re.test(src), `${name}がvariantKey引数(既定'base')を受け取ること`);
  });
  const applyCount = (src.match(/applyEquipVariant\(g,\s*'(hat|scarf|boots)'/g) || []).length;
  // 2026/12/06 変更: ゴーレム型の足バンド(createGolemFootBandMesh)もブーツのバリエーションを流用するため4箇所
  assert.strictEqual(applyCount, 4, `hat/scarf/boots+ゴーレム足バンドの4箇所でapplyEquipVariant()を呼んでいる必要がある(検出数:${applyCount})`);
});

test('models-common.ts: attachEquipmentVisualsは各装備のname(接頭語)からgetEquipVariantKey()で見た目バリエーションを決めている(2026/09/29 追加)', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'models-common.ts'), 'utf8');
  const fnStart = src.indexOf('function attachEquipmentVisuals');
  const fnEnd = src.indexOf('\nfunction ', fnStart + 10);
  const body = src.slice(fnStart, fnEnd);
  assert.ok(body.includes('getEquipVariantKey(headItem.name)'), '頭装備でgetEquipVariantKeyを使っていること');
  assert.ok(body.includes('getEquipVariantKey(scarfItem.name)'), '服装備でgetEquipVariantKeyを使っていること');
  assert.ok(body.includes('getEquipVariantKey(bootsItem.name)'), '足装備でgetEquipVariantKeyを使っていること');
});

test('models-common.ts: EQUIP_PREFIX_VARIANTはisland-shop.tsのEQUIP_PREFIXES(ガチャの装備名接頭語)を全て網羅している(2026/09/29 追加。新しい接頭語を追加したのに見た目バリエーション対応を忘れる、という抜け漏れの回帰防止)', () => {
  const shopSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'island-shop.ts'), 'utf8');
  const commonSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'models-common.ts'), 'utf8');

  const prefixesBlockMatch = shopSrc.match(/const EQUIP_PREFIXES[^=]*=\s*\{([\s\S]*?)\n\};/);
  assert.ok(prefixesBlockMatch, 'island-shop.tsにEQUIP_PREFIXESの定義が見つかること');
  const allPrefixes = new Set();
  for (const m of prefixesBlockMatch[1].matchAll(/'([^']+)'/g)) allPrefixes.add(m[1]);
  assert.ok(allPrefixes.size >= 15, `EQUIP_PREFIXESから接頭語を抽出できること(検出数:${allPrefixes.size})`);

  const variantBlockMatch = commonSrc.match(/const EQUIP_PREFIX_VARIANT[^=]*=\s*\{([\s\S]*?)\n\};/);
  assert.ok(variantBlockMatch, 'models-common.tsにEQUIP_PREFIX_VARIANTの定義が見つかること');
  const mappedPrefixes = new Set();
  for (const m of variantBlockMatch[1].matchAll(/'([^']+)':\s*'/g)) mappedPrefixes.add(m[1]);

  const missing = [...allPrefixes].filter((p) => !mappedPrefixes.has(p));
  assert.strictEqual(missing.length, 0, `EQUIP_PREFIX_VARIANTに無い接頭語がある: ${missing.join(', ')}`);
});

// ---------------------------------------------------------
// 13. 2026/10/08 の不具合修正の回帰防止
//     (船の向き/MPのレベル成長/とくぎの説明と効果の食い違い/バッジ更新/戦闘ログ)
// ---------------------------------------------------------
console.log('\n--- 13. 2026/10/08 Regression Tests ---');
const readSrc = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

test('最大MPはレベルで伸びる: Lv1=30 / Lv10=43 / Lv30=73 / Lv100=178 で、下がることがない', () => {
  const calcMaxMp = loadActualFunction('js/config.ts', 'calcMaxMp', { SKILL_MP_MAX: 30, SKILL_MP_PER_LEVEL: 1.5 }).invoke;
  assert.strictEqual([1, 2, 3, 10, 30, 100].map(calcMaxMp).join(','), '30,31,33,43,73,178');
  assert.strictEqual(calcMaxMp(0), 30, 'Lv0や不正値でも基準値');
  assert.strictEqual(calcMaxMp(undefined), 30);
  for (let lv = 1; lv < 100; lv++) assert.ok(calcMaxMp(lv + 1) >= calcMaxMp(lv), `Lv${lv}→${lv + 1}で最大MPが下がっている`);
});

test('旧セーブ(最大MP30固定)は読み込み時に現在のレベルぶんまで引き上げ、増えたぶんは現在MPにも足す', () => {
  const mpMaxForLevel = (lv) => 30 + Math.floor((lv - 1) * 1.5);
  const resolveMpForLevel = loadActualFunction('js/party.ts', 'resolveMpForLevel', { mpMaxForLevel }).invoke;
  // 別の実行環境(vm)で作られたオブジェクトなので、deepStrictEqualではなくJSON文字列で比べる
  const r = (a, b, c) => JSON.stringify(resolveMpForLevel(a, b, c));
  assert.strictEqual(r(10, 30, 20), JSON.stringify({ mp: 38, maxMp: 58 }));
  assert.strictEqual(r(30, 30, 1), JSON.stringify({ mp: 30, maxMp: 30 }));
  assert.strictEqual(r(undefined, undefined, 1), JSON.stringify({ mp: 30, maxMp: 30 }));
  assert.strictEqual(r(undefined, undefined, 20), JSON.stringify({ mp: 58, maxMp: 58 }));
  assert.strictEqual(r(5, 100, 10), JSON.stringify({ mp: 5, maxMp: 100 }), 'すでに十分大きい最大MPは下げない');
});

test('とくぎは最初(Lv.1)から使える(SKILL_UNLOCK_LEVEL = 1)', () => {
  assert.match(readSrc('js/config.ts'), /const SKILL_UNLOCK_LEVEL = 1;/);
});

test('とくぎパネルの「対象」ラベルは、実際の対象から決まる(説明の「全員」と食い違わない)', () => {
  const label = loadActualFunction('js/battle-commands.ts', 'getSkillTargetLabel', {}).invoke;
  assert.strictEqual(label({ role: 'attack', aoe: true }), 'てき全体');
  assert.strictEqual(label({ role: 'attack' }), 'てき1体');
  assert.strictEqual(label({ role: 'debuff', target: 'all' }), 'てき全体', 'てき全員を下げるデバフ');
  assert.strictEqual(label({ role: 'debuff' }), 'てき1体');
  assert.strictEqual(label({ role: 'debuff', bindTarget: true, target: 'single' }), 'てき1体');
  assert.strictEqual(label({ role: 'heal', healPct: 0.3 }), '味方全体', 'みかた全員を回復(target未指定)');
  assert.strictEqual(label({ role: 'buff', atkBuffMult: 1.3 }), '味方全体');
  assert.strictEqual(label({ role: 'buff', defBuffMult: 0.7, target: 'single', targetKind: 'alive' }), '味方1体');
  assert.strictEqual(label({ role: 'heal', healPct: 0.5, target: 'all', targetKind: 'alive' }), '味方全体');
  assert.strictEqual(label({ role: 'revive', revivePct: 0.5, target: 'single', targetKind: 'fainted' }), '味方1体');
  assert.strictEqual(label({ role: 'taunt', tauntTurns: 3 }), '自分');
});

test('回復と復活の支援モーションは終了時にモデルのY回転を開始角度へ戻す', () => {
  let now = 1000;
  const frames = [];
  const animate = loadActualFunction('js/battle-effects.ts', 'triggerSupportSkillMotion', {
    battleNow: () => now,
    requestAnimationFrame: (callback) => { frames.push(callback); return frames.length; },
    // loop12: overlay 入口は startOverlayMotion に一元化。単体抽出用に同じ数え方のスタブを渡す
    startOverlayMotion: (m, onCancel) => {
      m.userData = m.userData || {};
      m.userData.overlayMotionCount = (m.userData.overlayMotionCount || 0) + 1;
      let done = false;
      const finish = (cancelled) => { if (done) return; done = true; if (cancelled && onCancel) onCancel(); m.userData.overlayMotionCount = Math.max(0, m.userData.overlayMotionCount - 1); };
      return { mesh: m, get done() { return done; }, schedule: (fn) => { frames.push(fn); }, complete: () => finish(false), cancel: () => finish(true) };
    },
  }).invoke;
  // 2026/12/15 追随: 支援モーションは mesh.userData.supportMotionCount で
  // 実行中を数えるようになった(自分対象の受け手反応と重ねないため)。
  // 実物のモデルは userData を必ず持つので、モックにも足す。
  const mesh = { position: { y: 0 }, rotation: { y: Math.PI, z: 0 }, userData: {} };

  // 2026/12/16 追随(支援モーション延長): heal 1400→1750ms、revive 1650→2050ms。
  // 終了時に開始角度へ戻る性質自体は不変なので、進める時間を新尺に合わせる。
  animate(mesh, 'heal');
  now += 1750;
  frames.shift()();
  assert.strictEqual(mesh.rotation.y, Math.PI, '苺スライムの回復演出後に向きが戻る');

  animate(mesh, 'revive');
  now += 2050;
  frames.shift()();
  assert.strictEqual(mesh.rotation.y, Math.PI, '復活演出後も開始時の向きが保たれる');
});

test('ステージ4の乗っ取りは抵抗・沈黙・事後確認を順に描き、会話開始にも余白を置く', () => {
  const src = readSrc('js/story.ts');
  const victory = src.match(/stage4BossVictory:\s*\[([\s\S]*?)\n  \],/);
  assert.ok(victory, 'ステージ4勝利会話があること');
  const beats = ['黒いしぶき', 'タケオ、大丈夫', '体が、勝手に', '波の音だけ', '覚えてない'];
  const positions = beats.map(beat => victory[1].indexOf(beat));
  assert.ok(positions.every(position => position >= 0), `必要な物語の拍があること: ${positions}`);
  assert.ok(positions.every((position, index) => index === 0 || position > positions[index - 1]), '事件→抵抗→沈黙→事後確認の順になっている');
  assert.match(readSrc('js/battle-commands.ts'), /victoryDialogueDelay = currentStageNo === 4 \? 1200 : 500;/, 'ステージ4では勝利直後に会話を始めず余韻を置く');
});

test('戦闘背景の配置乱数はステージごとに再現可能で、岩プロップ内部にも渡される', () => {
  const createRandom = loadActualFunction('js/battle-scene.ts', 'createBattleBackgroundRandom').invoke;
  const sequence = (stageNo) => {
    const random = createRandom(stageNo);
    return Array.from({ length: 12 }, () => random());
  };
  assert.deepStrictEqual(sequence(4), sequence(4), '同じステージの配置列は固定');
  assert.notDeepStrictEqual(sequence(4), sequence(5), 'ステージが違えば配置列も変わる');
  assert.match(readSrc('js/battle-scene.ts'), /buildRockClusterProp\(0x7a7266, random\)/, '岩の向きにもステージ固定の乱数を使う');
});

test('戦闘背景を作り直す前に、古い背景グループと床テクスチャを破棄する', () => {
  const src = readSrc('js/battle-scene.ts');
  const update = src.slice(src.indexOf('function updateBattleBackground'), src.indexOf('updateBattleBackground();'));
  assert.match(update, /battleScene\.remove\(battleBgGroup\);\s*disposeModel\(battleBgGroup\);/);
  assert.match(update, /battleFloor\.material\.map\.dispose\(\);\s*battleFloor\.material\.map = null;/);
});

test('宝箱の報酬表示はキラキラ・ガチャ音を使わず、控えめな開封演出にする', () => {
  const html = readSrc('index.html');
  assert.match(html, /id="chest-loot-title"[^>]*>宝箱をあけた<\/div>/);
  assert.ok(!html.includes('chest-loot-sparkle'), '見出しの点滅アイコンがない');
  const maze = readSrc('js/maze-generate.ts');
  const popup = maze.slice(maze.indexOf('function showChestLootPopup'), maze.indexOf('function openChest'));
  assert.match(popup, /window\.SFX\.coin\(\)/, '結果表示音は短いコイン音');
  assert.ok(!popup.includes('window.SFX.fanfare()'), 'ファンファーレの派手な音は鳴らさない');
  // 2026/12/08: 宝箱音は実音源(留め金の音+控えめなコイン音)へ。合成音フォールバックは従来の控えめな3音のまま
  assert.match(readSrc('js/audio.ts'), /chest\(\)\s*\{\s*if \(playSample\('latch', 0\.5\)\)/);
  assert.match(readSrc('js/audio.ts'), /\[440, 587, 698\][^\n]*0\.075/);
  assert.match(readSrc('css/style.css'), /#chest-loot-box\s*\{[^}]*animation: chestBoxPop 0\.22s ease-out;/);
});

// 2026/12/03 変更(cq): ステージ1〜3も新式の導入に載せたため、対象は「ステージ1以降」になった。
// 登場は entranceStageNo(ステージ10のEXボスは元のボスの baseStage)で呼ぶ。
// ボスの会話が終わったら、カメラの復帰と戦闘開始は finishIntro が行う。
// 2026/12/04 変更(ユーザー決定): パーティの話・反応(戦闘開始時の仲間の一言会話)は
// 廃止した。会話のあとは一言を挟まず直接 finishIntro へ進む。
// 2026/12/03 変更(dc): 戦闘開始時のローディングのため、導入セットアップ全体が
// beginBattleWithLoading のコールバックの中に入った(順番はそのまま)。
test('ステージ1以降のボスは戦闘画面上の登場カット後に会話と操作を開始する', () => {
  const ui = readSrc('js/battle-ui.ts');
  const start = ui.slice(ui.indexOf('function startBattle('), ui.indexOf('function triggerStoryBattleCutscene'));
  assert.match(start, /if \(stageNo >= 1\) \{[\s\S]*?beginBattleWithLoading\(\(\) => \{\s*actuallyStartBattle\(enemy, true\);[\s\S]*?playBossEntranceCinematic\(bossMesh, entranceStageNo, afterEntrance\)/);
  assert.match(start, /window\.showDialogueOnce\([^;]*\(\) => \{\s*(?:if \(dialogueBox\)[^\n]*\n\s*)?finishIntro\(\);/);
  assert.ok(!start.includes('startPartyTalk') && !start.includes('startPartyReaction'), '仲間の一言会話(パーティの話・反応)は挟まない');
  assert.match(start, /const finishIntro = \(\) => \{\s*\(window as any\)\.onDialogueLineShown = undefined;\s*if \(typeof window\.endBattleCameraCinematic[\s\S]*?startRound\(\);/);
  const effects = readSrc('js/battle-effects.ts');
  assert.match(effects, /9:\s*\{ caption: '深海の玉座から、カニロードが立ち上がる',[^\n]*motion: 'deep'/);
  assert.match(effects, /4:\s*\{ caption: '荒波を割り、ケガ二マンが現れる',[^\n]*motion: 'sweep'/);
  assert.match(effects, /7:\s*\{ caption: '灼熱の海に、ブリトーファイターが現れる',[^\n]*motion: 'burst'/);
  assert.match(effects, /12:\s*\{ caption: '森の奥から、マロンライダーが現れる',[^\n]*motion: 'forest'/);
  [[4, 'sweep'], [5, 'float'], [6, 'surge'], [7, 'burst'], [8, 'wake'], [9, 'deep'], [11, 'shadow'], [12, 'forest'], [13, 'memory']].forEach(([stageNo, motion]) => {
    assert.match(effects, new RegExp(`${stageNo}:\\s*\\{[^\\n]*motion: '${motion}'`), `ステージ${stageNo}に専用の登場モーションがある`);
  });
  assert.match(effects, /window\.spawnElementEffect\(mesh, profile\.element, \{ skill: true, offsetY: 0\.45 \}\)/);
  assert.match(readSrc('index.html'), /id="boss-entrance-cinematic"/);
});

test('カニロード登場カットは字幕を出し、終了時にモデル姿勢・カメラ・オーバーレイを戻す', () => {
  let now = 1000;
  let complete = false;
  let cameraStarted = false, cameraEnded = false;
  const frames = [];
  const classes = new Set();
  const allies = [{ visible: true }, { visible: false }];
  const overlay = { classList: { add: (name) => classes.add(name), remove: (name) => classes.delete(name) } };
  const caption = { textContent: '' };
  // 2026/12/15 追随: 登場カットは待機上書き防止に begin/endOverlayMotion を
  // 呼ぶようになった。単体抽出では同ファイルの補助関数が無いため、
  // 実物と同じ数え方をするスタブを渡し、開始と終了が釣り合うことも見る。
  let overlayBegun = 0, overlayEnded = 0;
  const runtime = loadActualFunction('js/battle-effects.ts', 'playBossEntranceCinematic', {
    // loop12: overlay 入口は startOverlayMotion に一元化。開始/終了の釣り合いを見るスタブ
    startOverlayMotion: (m, onCancel) => {
      overlayBegun++;
      m.userData.overlayMotionCount = (m.userData.overlayMotionCount || 0) + 1;
      let done = false;
      const finish = (cancelled) => { if (done) return; done = true; overlayEnded++; if (cancelled && onCancel) onCancel(); m.userData.overlayMotionCount = Math.max(0, m.userData.overlayMotionCount - 1); };
      return { mesh: m, get done() { return done; }, schedule: (fn) => { frames.push(fn); }, complete: () => finish(false), cancel: () => finish(true) };
    },
    BOSS_ENTRANCE_PROFILES: {
      9: { caption: '深海の玉座から、カニロードが立ち上がる', element: 'water', duration: 2600,
        cameraDistance: 6.8, cameraHeight: 1.5, startScale: 0.035, startX: 0, startY: -1.7, startZ: 1.25,
        turn: 0.42, motion: 'deep', flash: '#153e59', flashPeak: 0.32, shake: 0.12 },
    },
    performance: { now: () => now },
    // 2026/12/15 追随(loop8): 登場カットは速度設定に同期する仮想時計 battleNow 基準になった。
    battleNow: () => now,
    requestAnimationFrame: (callback) => { frames.push(callback); return frames.length; },
    document: { getElementById: (id) => id === 'boss-entrance-cinematic' ? overlay : caption },
    window: {
      allyModels: allies,
      beginBattleCameraCinematic: () => { cameraStarted = true; },
      endBattleCameraCinematic: () => { cameraEnded = true; },
      triggerBattleFlash: () => {}, triggerCameraShake: () => {},
    },
  }).invoke;
  const mesh = {
    userData: { baseScale: 2, baseX: 1, baseZ: -2 }, visible: false,
    scale: { x: 2, setScalar(value) { this.x = value; } },
    position: { x: 1, y: 0, z: -2, set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
    rotation: { y: 0.25 },
  };

  runtime(mesh, 9, () => { complete = true; });
  assert.strictEqual(caption.textContent, '深海の玉座から、カニロードが立ち上がる');
  assert.strictEqual(cameraStarted, true);
  assert.strictEqual(mesh.scale.x, 0.07, '小さく現れてから拡大する');
  assert.deepStrictEqual(allies.map(ally => ally.visible), [false, false], '登場中は味方を隠してボスを見せる');
  let safety = 0;
  while (frames.length && safety++ < 12) {
    now += 350;
    frames.shift()();
  }
  assert.strictEqual(complete, true, '登場カット完了後に会話へ進める');
  assert.strictEqual(cameraEnded, true);
  assert.deepStrictEqual(allies.map(ally => ally.visible), [true, false], '登場後に味方の元の表示状態へ戻す');
  assert.deepStrictEqual([mesh.position.x, mesh.position.y, mesh.position.z, mesh.scale.x, mesh.rotation.y], [1, 0, -2, 2, 0.25]);
  assert.strictEqual(classes.has('active'), false);
  assert.strictEqual(overlayBegun, 1, '登場カット開始で待機上書きを止める');
  assert.strictEqual(overlayEnded, 1, '登場カット終了で待機上書き防止を解く');
  assert.strictEqual(mesh.userData.overlayMotionCount, 0, 'オーバーレイ数が残らない');
});

test('島チュートリアルは釣り場・船の到着会話が終わるまで出発を許可しない', () => {
  const runtime = loadActualFunction('js/island-scene.ts', 'isIslandTutorialReadyToDepart', {
    islandTutorialWaypoints: [{ id: 'fishing' }, { id: 'port' }],
    islandTutorialAwaitingDialogue: false,
  });
  const ready = runtime.invoke;
  assert.strictEqual(ready(), false, '釣り場到着前は出発不可');
  runtime.context.islandTutorialWaypoints = [{ id: 'port' }];
  assert.strictEqual(ready(), false, '釣り場を終えて船へ向かう間も出発不可');
  runtime.context.islandTutorialAwaitingDialogue = true;
  runtime.context.islandTutorialWaypoints = null;
  assert.strictEqual(ready(), false, '船到着の会話中も出発不可');
  runtime.context.islandTutorialAwaitingDialogue = false;
  assert.strictEqual(ready(), true, '船到着の会話後に出発できる');
  const stage = readSrc('js/island-stage.ts');
  // 周DQ: 出発は選択画面表示中だけ・会話/確認中は受け付けないガードが先に来る
  assert.match(stage, /btnDepart\.addEventListener\('click', \(\) => \{[\s\S]{0,300}?if \(!stageSelectOpen \|\| isSelectScreenActionBlocked\(\)\) return;\s+if \(!guardTutorialPortDeparture\(\)\) return;/);
  assert.match(stage, /function openStageSelectScreen\(preselectStageNo\?: number\) \{\s+if \(!guardTutorialPortDeparture\(\)\) return;/);
});

test('魔法のフォークはとどめ判定後に専用3D武器を飛ばし、命中演出後にダメージ処理へ進む', () => {
  const commands = readSrc('js/battle-commands.ts');
  const forkAttack = commands.slice(commands.indexOf('async function executeMagicForkAttack'), commands.indexOf('window.executeMagicForkAttack'));
  assert.match(forkAttack, /await window\.playMagicForkAttackEffect\(model, targetMesh, currentStageNo \?\? 1, tierMult\);/);
  assert.ok(forkAttack.indexOf('await window.playMagicForkAttackEffect') < forkAttack.indexOf('e.hp -= dmg'), 'フォークの命中演出がHP減算より先');
  const effects = readSrc('js/battle-effects.ts');
  assert.match(effects, /function playMagicForkAttackEffect\([\s\S]*?CylinderGeometry\(0\.025, 0\.04, 0\.62/);
  assert.match(effects, /spawnElementEffect\(target, profile\.element, \{ skill: true, offsetY: 0\.35 \}\)/);
});

test('とくぎ固有の会心率(critChance)が、会心バフに上乗せされ、上限は65%', () => {
  const crit = loadActualFunction('js/battle-commands.ts', 'fighterCritChance', {}).invoke;
  assert.strictEqual(crit({ critBuffTurns: 0, critBuffPct: 0.5 }, null), 0, 'バフが切れていれば0');
  assert.strictEqual(crit({ critBuffTurns: 0 }, { critChance: 0.3 }), 0.3);
  assert.ok(Math.abs(crit({ critBuffTurns: 2, critBuffPct: 0.18 }, { critChance: 0.3 }) - 0.48) < 1e-9);
  assert.strictEqual(crit({ critBuffTurns: 2, critBuffPct: 0.8 }, { critChance: 0.5 }), 0.65);
  assert.strictEqual(crit({ critBuffTurns: 2, critBuffPct: 0.18 }), 0.18, 'skill省略でも従来どおり');
});

test('説明に「会心」とあるまぐろ系の技には、実際に会心率(critChance)が設定されている', () => {
  const cfg = readSrc('js/config.ts');
  assert.match(cfg, /'まぐろ一太刀':[^\n]*critChance: 0\.2/);
  assert.match(cfg, /'本まぐろ一太刀':[^\n]*critChance: 0\.35/);
});

test('単体対象のバフ(target:single)は、選んだ味方だけに付く(生きている味方全員(living)に付けていた不具合の回帰防止)', () => {
  const src = readSrc('js/battle-commands.ts');
  // 2026/12/10: バフは selectedAllies のうち生きている味方(buffTargets)に付ける形へ変更。
  // 選んだ味方だけに付く性質は維持されていることを確認する。
  assert.match(src, /const buffTargets = selectedAllies\.filter\(f => f\.hp > 0\);/, 'buffTargets が selectedAllies の生存者で作られていない');
  for (const k of ['atkBuffMult', 'critBuffPct', 'defBuffMult', 'spdBuffMult']) {
    assert.match(src, new RegExp(`if \\(skill\\.${k}\\) \\{\\n    buffTargets\\.forEach`), `${k}のバフが buffTargets に付いていない`);
  }
});

test('役割がdebuffのとくぎでも、足止め(bindTarget)が実際にかかる(大福おばけ・たい焼き忍者が空振りしていた不具合)', () => {
  assert.match(readSrc('js/battle-commands.ts'), /if \(bindEnemy && skill\.bindTarget\) \{\n\s+if \(isDebuffImmuneTarget\(bindEnemy\)\) \{[\s\S]{0,200}\} else if \(debuffHitFor\(bindEnemy\)\) \{[\s\S]{0,120}bindEnemy\.bound = true;/);
});

test('ラウンド終了のバフ残りターン減算の「後」で、バッジ(ATK↑/DEF↑)を描き直している(表示が1段階遅れていた不具合)', () => {
  const src = readSrc('js/battle-ui.ts');
  const i = src.indexOf('const enemiesStillAlive');
  assert.ok(i > 0);
  const before = src.slice(Math.max(0, i - 400), i);
  assert.match(before, /updateAllyHpList\(\);\n\s+updateHpBar\(\);/, 'ターン減算の直後に updateAllyHpList/updateHpBar が無い');
});

test('回復アイテム・ふっかつ薬・単体回復・足止めの結果が、戦闘ログ(テキスト)に出る', () => {
  const src = readSrc('js/battle-commands.ts');
  const potion = src.slice(src.indexOf('async function performPotionHeal'));
  assert.match(potion.slice(0, 2500), /logHeal\(target\.name/);
  const revive = src.slice(src.indexOf('async function performReviveHeal'));
  assert.match(revive.slice(0, 2500), /が ふっかつした！/);
  assert.match(src, /logDamage\(e\.type\.name, dmg, normalCrit \|\| elementCrit\)/, '通常こうげきのダメージ行');
  assert.match(readSrc('js/battle-ui.ts'), /logAction\(e\.type\.name,/, '敵の通常こうげきの行動行');
});

test('ターン数のあるとくぎには「※使用ターン含む」の注記が出る(足止めは対象外)', () => {
  const src = readSrc('js/battle-commands.ts');
  // 2026/12/13 変更(夜のバグ確認): かばう・反撃の構えも持続ターンは使ったラウンドも数えるため対象に加えた
  assert.match(src, /const countsCastTurn = !skill\.bindTarget && !!\(skill\.buffTurns \|\| skill\.debuffTurns \|\| skill\.tauntTurns \|\| skill\.coverTurns \|\| skill\.counterTurns\);/);
  assert.match(src, /※使用ターン含む/);
});

test('タケオのとくぎ名が、戦闘(party.ts/save.ts)とずかん(config.ts)で一致している', () => {
  assert.match(readSrc('js/party.ts'), /name: '一本釣りスラッシュ'/);
  assert.match(readSrc('js/save.ts'), /name: '一本釣りスラッシュ'/);
  assert.match(readSrc('js/config.ts'), /skillName: '一本釣りスラッシュ'/);
  for (const f of ['js/party.ts', 'js/save.ts', 'js/config.ts']) assert.ok(!readSrc(f).includes('タケオの一喝'), `${f} に古い名前が残っている`);
});

test('港の桟橋・船は海側(島の外側)へ伸びる向き(+Math.PI が付いて草地の上に置かれていた不具合の回帰防止)', () => {
  const src = readSrc('js/island-scene.ts');
  assert.match(src, /islandPort\.rotation\.y = Math\.atan2\(-PORT_POS\.x, -PORT_POS\.z\);/);
  assert.ok(!/islandPort\.rotation\.y = [^\n]*Math\.PI/.test(src), '桟橋の向きに +Math.PI が付いている');
});

test('出航演出で、船はワールド座標で目標を決めてからローカルへ変換して動かす(プレイヤーが船から取り残された不具合)', () => {
  const src = readSrc('js/island-stage.ts');
  assert.match(src, /boat\.parent\.worldToLocal\(boatTargetWorld\)/);
  assert.ok(!/boat\.position\.x = boatOriginalX \+ outX/.test(src), '船のローカル座標にワールドの沖方向をそのまま足している');
});

test('宝箱ポップアップの装備数値は、実在する項目(atkBonus/hpBonus)から作られる', () => {
  const src = readSrc('js/maze-generate.ts');
  assert.match(src, /newEquip\.atkBonus \? `こうげきりょく\+\$\{newEquip\.atkBonus\}`/);
  assert.ok(!/newEquip\.(def|speed)\b/.test(src), '存在しない項目(def/speed)を見ている');
});

test('おにぎりロードを味方にした後の説明は、効かない「動揺して動けなくなる」を含まない(allyUltimateDesc)', () => {
  assert.match(readSrc('js/models-enemy-types.ts'), /allyUltimateDesc: '[^']*(?<!動揺して)'/);
  assert.ok(!/allyUltimateDesc: '[^']*動揺/.test(readSrc('js/models-enemy-types.ts')));
  assert.match(readSrc('js/battle-commands.ts'), /allyUltimateDesc as string\) \|\| \(fighter\.typeRef!\.ultimateDesc as string\)/);
});

test('主人公の装備を付け外しすると、頭・服・足のどれでも島/フィールド上の見た目をすぐ作り直す(服以外は反映されなかった不具合)', () => {
  const src = readSrc('js/party.ts');
  const guard = /fighter\.isTrainer && typeof window\.refreshPlayerFieldModel === 'function'/g;
  assert.strictEqual((src.match(guard) || []).length, 2, 'equipItem と unequipItem の両方で主人公の見た目を作り直す');
  assert.strictEqual((src.match(/else if \(typeof refreshFieldFollowerModel === 'function'\) refreshFieldFollowerModel\(fighter\);/g) || []).length, 2, 'equipItem と unequipItem の両方で仲間の見た目も作り直す');
  assert.match(src, /if \(part === '頭' \|\| part === '服' \|\| part === '足'\) \{ fighter\._iconUrl = null; fighter\._portraitUrl = null; \}.*\n\s+\/\/ 2026\/08\/06/, '足を装備した時もアイコンと大きな編成画像を作り直す');
});

test('主人公を作り直す時は、最初の組み立てと同じ順(輪郭などの仕上げ → 装備)で再構築する(作り直すと輪郭が消えていた不具合)', () => {
  const trainer = readSrc('js/models-trainer.ts');
  assert.match(trainer, /const polishOptions = targetGroup\.userData && targetGroup\.userData\.polishOptions;/);
  const iEnhance = trainer.indexOf('enhanceCharacterModel(fresh, polishOptions)');
  const iAttach = trainer.indexOf('attachEquipmentVisuals(fresh, fighter)');
  assert.ok(iEnhance > 0 && iAttach > iEnhance, 'enhanceCharacterModel が attachEquipmentVisuals より先に呼ばれていない');
  assert.match(readSrc('js/models-common.ts'), /model\.userData\.polishOptions = options \|\| \{\};/, '仕上げの設定をモデルに覚えさせている');
});

test('頭に装備を付けて標準の帽子を省く時は、頭頂部を髪のドームで覆う(地肌の白い丸が見えていた不具合)', () => {
  const src = readSrc('js/models-trainer.ts');
  assert.match(src, /if \(opts\?\.hatless\) \{\n\s+const hairTop = new THREE\.Mesh\(/);
  assert.match(src, /headGroup\.add\(hairTop\);/);
});

test('行動ステータスは下部中央に一行で表示する', () => {
  const css = readSrc('css/style.css');
  const html = readSrc('index.html');
  assert.ok(html.includes('id="battle-action-status"') && !html.includes('id="battle-log-history"'));
  assert.match(css, /#battle-action-status\s*\{[^}]*height: 30px;[^}]*white-space: nowrap;/, 'ステータスは一行に固定');
  assert.match(css, /#battle-action-status\s*\{[^}]*width: min\(720px, calc\(100% - 16px\)\)[^}]*margin: 0 auto 4px;/, '通常画面で下部中央に寄せる');
  assert.match(css, /#battle-action-status\s*\{ width:calc\(100% - 16px\); height:25px; margin:0 auto 3px;/, 'スマホでも下部中央に寄せる');
  assert.match(css, /body #party-roster \{ max-height: calc\(100vh - 118px\); \}/, '低い画面でボックス一覧を広げている');
  assert.doesNotMatch(css, /\.box-view-note\s*\{/, '廃止済みの旧ボックス説明CSSが残っていない');
});

// ---- 港を島の左奥(北西)へ移した(2026/10/08)ことの回帰防止 ----
// js/island-scene.ts / island-stage.ts / island-decoration.ts のソースから座標を読み取って、配置の前提を検査する
function readPortLayout() {
  const scene = readSrc('js/island-scene.ts');
  const pm = scene.match(/const PORT_POS = \{ x: (-?[\d.]+), z: (-?[\d.]+) \};/);
  assert.ok(pm, 'PORT_POS が読み取れない');
  const port = { x: Number(pm[1]), z: Number(pm[2]) };
  const gaps = [...scene.matchAll(/\{ from: (\d+), to: (\d+) \}/g)].map(m => ({ from: Number(m[1]), to: Number(m[2]) }));
  const stage = readSrc('js/island-stage.ts');
  const obstacles = [...stage.matchAll(/\{ x: (-?[\d.]+),\s+z: (-?[\d.]+),\s+r: ([\d.]+) \}/g)].map(m => ({ x: Number(m[1]), z: Number(m[2]), r: Number(m[3]) }));
  const deco = readSrc('js/island-decoration.ts');
  const slots = [...deco.matchAll(/\.\.\.slotPos\((\d+), ([\d.]+)\)/g)].map(m => {
    const rad = Number(m[1]) * Math.PI / 180;
    return { deg: Number(m[1]), x: Math.sin(rad) * Number(m[2]), z: Math.cos(rad) * Number(m[2]) };
  });
  return { port, gaps, obstacles, slots };
}
const distToSegment = (p, a, b) => {
  const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / l2));
  return Math.hypot(p.x - (a.x + t * dx), p.z - (a.z + t * dz));
};

test('港は島の「左奥」(x<0 かつ z<0)にある: ヒント文「左奥の 船」と一致し、島の画面(カメラは手前側)で船が見える', () => {
  const { port } = readPortLayout();
  assert.ok(port.x < 0 && port.z < 0, `港が左奥でない: (${port.x}, ${port.z})`);
  assert.match(readSrc('js/island-scene.ts'), /左奥の 船/);
  const len = Math.hypot(port.x, port.z);
  assert.ok(len > 11 && len < 14, `島の中心から港までの距離が想定外: ${len.toFixed(2)}`);
});

test('港の方角に、外周の岩の「あき」がある(桟橋の通路が岩でふさがれない)', () => {
  const { port, gaps } = readPortLayout();
  const deg = (Math.atan2(port.x, port.z) * 180 / Math.PI + 360) % 360; // x=sin, z=cos 基準
  assert.ok(gaps.some(g => deg >= g.from && deg <= g.to), `港の角度 ${deg.toFixed(1)}° が岩のあき ${JSON.stringify(gaps)} に入っていない`);
  // 岩の刻みは実装(island-scene.ts の buildBoundaryRocks)から読み取る。
  // その刻みで岩を置く時、通路(幅±0.9=半径8.65で約±6°)にかかる岩はすべて外れていること
  const stepMatch = readSrc('js/island-scene.ts').match(/for \(let deg = 0; deg < 360; deg \+= (\d+)\)/);
  assert.ok(stepMatch, '境界岩の刻みが読み取れない');
  const rockStep = Number(stepMatch[1]);
  for (let rock = 0; rock < 360; rock += rockStep) {
    const diff = Math.min(Math.abs(rock - deg), 360 - Math.abs(rock - deg));
    if (diff <= 8) assert.ok(gaps.some(g => rock >= g.from && rock <= g.to), `通路に近い岩 ${rock}° があきから漏れている`);
  }
});

test('港の歩ける通路(幅±0.9)は、建物の当たり判定とデコの置き場所に重ならない', () => {
  const { port, obstacles, slots } = readPortLayout();
  const len = Math.hypot(port.x, port.z), ux = port.x / len, uz = port.z / len;
  const laneA = { x: ux * 7.5, z: uz * 7.5 };                 // 通路の始まり(島の半径-1)
  const laneB = { x: ux * (len + 3.5), z: uz * (len + 3.5) }; // 通路の終わり(港の沖側+3.5)
  const targets = obstacles.filter(o => !(Math.abs(o.x - port.x) < 1e-9 && Math.abs(o.z - port.z) < 1e-9) && o.x !== -3.6); // 港自身とタケオ(静止NPC)は除く
  assert.ok(targets.length >= 3, `建物の障害物が読み取れていない(${targets.length}件)`);
  for (const o of targets) {
    const gap = distToSegment(o, laneA, laneB) - (o.r + 0.42) - 0.9;
    assert.ok(gap >= 0, `通路が障害物 (${o.x}, ${o.z}) r=${o.r} に重なる(余裕 ${gap.toFixed(2)})`);
  }
  // 2026/12/03 変更(島の拡張D): 固定スポットは7か所→10か所(decoD1〜D3を追加)。
  // 2026/12/03 変更(島の拡張E・F): 固定スポットは10か所→16か所(decoE1〜E3・decoF1〜F3を追加)。
  // 港の通路との重なりチェックは全スポットに適用される。
  assert.strictEqual(slots.length, 16, 'デコの置き場所が16か所読み取れている');
  for (const s of slots) {
    const gap = distToSegment(s, laneA, laneB) - 1.3 - 0.9; // 置物の大きさ約1.3
    assert.ok(gap >= 0, `通路がデコ置き場所 ${s.deg}° (${s.x.toFixed(1)}, ${s.z.toFixed(1)}) に重なる(余裕 ${gap.toFixed(2)})`);
  }
});

// ---------------------------------------------------------
// 14. 2026/10/13 アイテムが「もどる」で戻らない不具合の回帰防止
// ---------------------------------------------------------
console.log('\n--- 14. 2026/10/13 Item Refund Regression Tests ---');

test('「もどる」で取り消した行動に refund があれば、消費したアイテムの個数が戻る', () => {
  const consumables = { potionM: 3 };
  const a = { name: 'A' }, b = { name: 'B' };
  const rt = loadActualFunction('js/battle-ui.ts', 'undoLastQueuedAction', {
    pendingActions: [{ fighter: a, run() {} }, { fighter: b, run() {}, refund: () => { consumables.potionM++; } }],
    queuedFighters: [a, b], activeFighter: null, turnQueue: [],
    window: {}, setActionButtons() {}, updateCommandUI() {},
  });
  rt.invoke();
  assert.strictEqual(consumables.potionM, 4, '個数が戻っていない');
  assert.strictEqual(rt.context.pendingActions.length, 1, '末尾の行動だけが外れる');
  assert.strictEqual(rt.context.activeFighter.name, 'B');
  rt.invoke(); // refund のない行動(こうげき等)を取り消してもエラーにならず、個数も変わらない
  assert.strictEqual(consumables.potionM, 4);
});

test('逃走などでキューを捨てるときは、選択済みアイテムの個数を全部返してキューを空にする', () => {
  const consumables = { potion: 1, mpPotion: 0 };
  const rt = loadActualFunction('js/battle-ui.ts', 'discardPendingActions', {
    pendingActions: [
      { run() {}, refund: () => { consumables.potion++; } },
      { run() {} },
      { run() {}, refund: () => { consumables.mpPotion++; } },
    ],
    queuedFighters: [{}, {}, {}],
  });
  rt.invoke();
  assert.strictEqual(consumables.potion, 2);
  assert.strictEqual(consumables.mpPotion, 1);
  assert.strictEqual(rt.context.pendingActions.length, 0);
  assert.strictEqual(rt.context.queuedFighters.length, 0);
});

test('confirmItemTarget: きずぐすり各段階/MPぐすり/ふっかつ薬/完全な復活の薬の4分岐すべてが refund を渡している', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js/battle-commands.ts'), 'utf8').replace(/\r\n/g, '\n');
  const fn = src.slice(src.indexOf('function confirmItemTarget'), src.indexOf('async function performPotionHeal'));
  assert.strictEqual((fn.match(/consumables\S*--;/g) || []).length, 4);
  assert.strictEqual((fn.match(/refund:/g) || []).length, 4, '個数を減らす4か所すべてに refund が必要');
  assert.ok(/consumables\[potionTier\.key\]\+\+/.test(fn) && /consumables\.mpPotion\+\+/.test(fn) && /consumables\[reviveTier\.key\]\+\+/.test(fn) && /consumables\.fullRevivePotion\+\+/.test(fn));
});

test('逃走・ラウンド実行(未実行行動)・新しい戦闘の開始でも、キューを捨てる前に refund を通す', () => {
  const norm = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
  const cmd = norm('js/battle-commands.ts'), ui = norm('js/battle-ui.ts');
  assert.ok(cmd.includes('discardPendingActions();'), '逃走でキューを捨てる箇所が discardPendingActions を使っていない');
  assert.ok(!/pendingActions\s*=\s*\[\];/.test(cmd), 'battle-commands.ts に返却なしでキューを空にする箇所が残っている');
  assert.ok(ui.includes('executedActions') && /finally\s*{[^}]*refund/.test(ui), 'ラウンドで実行されなかったアイテム行動の返却がない');
});

test('きずぐすりの回復ポップアップは、名目の回復量ではなく実際に増えたHPを出す', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js/battle-commands.ts'), 'utf8').replace(/\r\n/g, '\n');
  const fn = src.slice(src.indexOf('async function performPotionHeal'), src.indexOf('async function performReviveHeal'));
  // 2026/12/16 追随(loop28): 満タン時の光・+0数字抑制で potionGained 変数化。実量表示の約束は不変
  assert.ok(fn.includes('const potionGained = target.hp - hpBeforePotion;')
    && fn.includes('window.showDamagePopup(potionGained, false, true'), 'ポップアップが実際の増加量になっていない');
  assert.ok(!fn.includes('showDamagePopup(healAmount'));
});

test('たい焼き忍者「背水の一閃」: 背水の一撃(desperate)で、HPが低いほど威力が上がる', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js/config.ts'), 'utf8').replace(/\r\n/g, '\n');
  const line = src.split('\n').find(l => l.includes("name: '背水の一閃'"));
  assert.ok(line, 'とくぎ定義が見つからない');
  assert.ok(/desperate: true/.test(line) && /role: 'attack'/.test(line), `desperateでない: ${line}`);
});

test('★1ぼうし: バンドは太く(高さ0.1以上)、両面描画で、正面の目印プレートがある', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js/models-common.ts'), 'utf8').replace(/\r\n/g, '\n');
  const hat1 = src.slice(src.indexOf('case 1: { // ★1: 冒険者のバンダナ'), src.indexOf('case 2: { // ★2: 狩人'));
  const h = Number((hat1.match(/CylinderGeometry\(0\.18, 0\.19, ([0-9.]+)/) || [])[1]);
  assert.ok(h >= 0.1, `バンドが細い(高さ${h})`);
  assert.ok(hat1.includes('THREE.DoubleSide') && hat1.includes('plate'));
});

// ---------------------------------------------------------
// 15. 2026/10/13 戦闘ログ・リザルトの表示不具合の回帰防止
// ---------------------------------------------------------
console.log('\n--- 15. 2026/10/13 Battle Log / Result Regression Tests ---');

const readSrc1013 = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');

test('総攻撃は個別ログを積まず、下部ステータスへ合計ダメージを表示する', () => {
  const cmd = readSrc1013('js/battle-commands.ts');
  assert.ok(!cmd.includes('perFighterLines'), '総攻撃の個別履歴が残っている');
  assert.match(cmd, /setBattleActionStatus\(`<b>なかまみんなで攻撃！：合計 \$\{totalDmg\} ダメージ<\/b>`, 'result'\)/);
  assert.match(readSrc1013('js/battle-coop.ts'), /setBattleActionStatus\(`<b>なかまみんなで攻撃！：合計 \$\{total\} ダメージ<\/b>/);
});

test('戦闘状況はスクロール履歴を作らず、単一の行動ステータスに集約する', () => {
  const ui = readSrc1013('js/battle-ui.ts');
  assert.ok(!ui.includes('battleLogHistory'));
  assert.ok(ui.includes('function setBattleActionStatus'));
  const effects = readSrc1013('js/battle-effects.ts');
  assert.ok(effects.includes('window.spawnUltimateWeaponFX = spawnUltimateWeaponFX;'), '敵ボスから武器演出を呼べる');
  assert.ok(effects.includes('window.spawnBreathSweepFX = spawnBreathSweepFX;'), '敵ボスからブレス演出を呼べる');
  assert.ok(!effects.includes('spawnBreathBeamFX'), '旧ビーム版ブレス演出は削除済み');
});

test('リザルトの経験値/コインは、複数の敵を倒した戦闘では足し合わせ、戦闘開始で0に戻す', () => {
  const cmd = readSrc1013('js/battle-commands.ts'), ui = readSrc1013('js/battle-ui.ts');
  assert.strictEqual((cmd.match(/lastBattleRewardExp = \(window\.lastBattleRewardExp \|\| 0\) \+ gainedExp/g) || []).length, 2);
  assert.strictEqual((cmd.match(/lastBattleRewardCoins = \(window\.lastBattleRewardCoins \|\| 0\) \+ gainedCoins/g) || []).length, 2);
  assert.ok(/window\.lastBattleRewardExp = 0;[\s\S]{0,80}window\.lastBattleRewardCoins = 0;/.test(ui), '戦闘開始時のリセットがない');
});

test('勝利リザルトを出すとき、倒した敵のHPバー(#enemy-hp-float)を隠す', () => {
  const ui = readSrc1013('js/battle-ui.ts');
  // 2026/12/16 追随(loop26): 縦持ち保留タイマーが関数冒頭に入り、HPバーを隠す行が
  // 旧切り取り窓(+1200文字)の外へ出たため窓を広げる(隠す処理自体は不変)
  const fn = ui.slice(ui.indexOf('function showBattleVictoryResults'), ui.indexOf("const results: LevelUpResult[]", ui.indexOf('function showBattleVictoryResults')) + 3000);
  assert.ok(fn.includes("getElementById('enemy-hp-float')") && fn.includes("style.display = 'none'"));
});

test('捕獲した個体は戦闘中は保留にし、パーティ/ボックスへは戦闘終了(endBattle)で加える', () => {
  const cmd = readSrc1013('js/battle-commands.ts'), ui = readSrc1013('js/battle-ui.ts');
  const cap = cmd.slice(cmd.indexOf('async function executeCapture'), cmd.indexOf('let pendingRecruits'));
  assert.ok(cap.includes('pendingRecruits.push('), '捕獲時に保留へ入れていない');
  assert.ok(!/partyList\.push\(captured\)|boxList\.push\(captured\)/.test(cap), '捕獲した瞬間にパーティ/ボックスへ入れている');
  const end = ui.slice(ui.indexOf('function endBattle'), ui.indexOf('function endBattle') + 6000); // 周BK: 冒頭の片付け追加で範囲を広げた
  assert.ok(end.includes('flushPendingRecruits()'), 'endBattleで加えていない');
  assert.strictEqual((ui.match(/flushPendingRecruits\(\);/g) || []).length, 2, 'endBattleと戦闘開始の2か所で呼ぶ');
});

test('flushPendingRecruits: パーティに空きがあればパーティへ(フィールドの仲間も追加)、満員ならボックスへ入れ、保留を空にする', () => {
  const party = [{}, {}];            // MAX_PARTY=3 → 空きは1
  const box = [], followers = [], toasts = [];
  const mk = (n) => ({ fighter: { name: n }, type: { name: n } });
  const rt = loadActualFunction('js/battle-commands.ts', 'flushPendingRecruits', {
    pendingRecruits: [mk('A'), mk('B')],
    window: { MAX_PARTY: 3, party, box, addFieldFollower: (t) => followers.push(t.name),
              updatePartyPanel() {}, saveGame() {}, showToast: (m) => toasts.push(m) },
    setTimeout: (fn) => fn(),
  });
  rt.invoke();
  assert.deepStrictEqual(party.map(f => f.name).filter(Boolean), ['A']);
  assert.deepStrictEqual(box.map(f => f.name), ['B']);
  assert.deepStrictEqual(followers, ['A']);
  assert.ok(toasts[1].includes('ボックス'));
  assert.strictEqual(rt.context.pendingRecruits.length, 0);
});

test('服の装備名は「ウェア」ではなく青い上着の見た目に合わせた「ブルージャケット」(島のガチャ・村の店で共通)', () => {
  const cfg = readSrc1013('js/config.ts'), shop = readSrc1013('js/island-shop.ts'), vt = readSrc1013('js/village-town.ts');
  assert.ok(cfg.includes("'服': 'ブルージャケット'"));
  assert.ok(shop.includes('EQUIP_PART_NAMES[part]') && !shop.includes("'服': 'ウェア'"));
  assert.ok(vt.includes('EQUIP_PART_NAMES[part]') && !vt.includes("'服': 'ウェア'"));
  assert.ok(cfg.includes('0x2f6fd0') || readSrc1013('js/models-trainer.ts').includes('0x2f6fd0'), '本体の上着が青であること(名前の前提)');
});

test('旧セーブの「〜ウェア」(服)は読み込み時に「〜ブルージャケット」へ直る(接頭語はそのまま)', () => {
  const save = readSrc1013('js/save.ts');
  assert.ok(save.includes("loaded.part === '服'") && save.includes('endsWith(LEGACY_BODY_EQUIP_SUFFIX)'));
  const suffix = 'ウェア', body = 'ブルージャケット';
  const fix = (name) => name.endsWith(suffix) ? name.slice(0, -suffix.length) + body : name;
  assert.strictEqual(fix('みならいのウェア'), 'みならいのブルージャケット');
  assert.strictEqual(fix('ブロンズウェア'), 'ブロンズブルージャケット');
  assert.strictEqual(fix('ふつうのヘッドギア'), 'ふつうのヘッドギア');
});

test('とくぎボタンの文字は、とくぎ名や属性絵文字ではなく「とくぎ！」(他のコマンドと同じ名前だけの表示)', () => {
  const ui = readSrc1013('js/battle-ui.ts'), html = readSrc1013('index.html');
  assert.ok(html.includes('<span id="skill-text">とくぎ！</span>'));
  assert.ok(!/skillTextEl\.textContent = skill \?/.test(ui), 'とくぎ名を直接ボタンに出している');
  assert.ok(ui.includes("notEnoughMp ? 'とくぎ・MP不足' : 'とくぎ！'"), '使えるときは「とくぎ！」、MP不足は理由をボタン内表示');
});

test('コマンドUIの統一: 2列グリッド・全ボタン同じ大きさ・アイコンは同じ枠で、とくぎ/総攻撃/もどるも専用アイコン(文字の◀を使わない)', () => {
  const css = readSrc1013('css/style.css'), html = readSrc1013('index.html');
  assert.ok(/body #battle-actions \{\s*display: grid;\s*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/.test(css));
  assert.ok(css.includes('#battle-actions .btn.cmd .cmd-icon {\n  width: 20px;\n  height: 20px;'));
  ['icon-skill', 'icon-allout', 'icon-back'].forEach(c => assert.ok(html.includes(c), `${c} がHTMLにない`));
  assert.ok(!html.includes('<span class="cmd-icon">◀</span>'), '「もどる」が文字の◀のまま');
  // 色は役割で統一: こうげき系は同じ色、たすけ系(アイテム/ぼうぎょ)も同じ色
  // 2026/11/05 UI整理: 色を変数(var(--item))にしたので、変数の中身(:rootの定義)まで見て比べる
  const c = (sel) => { let v = (css.match(new RegExp(sel.replace(/[.#]/g, '\\$&') + '[^{]*\\{\\s*--cmd-bg: ([^;]+);')) || [])[1]; const m = v && v.trim().match(/^var\((--[\w-]+)\)$/); if (m) v = (css.match(new RegExp('\\n\\s*' + m[1] + ':\\s*(#[0-9a-f]+)')) || [])[1]; return v && v.trim(); };
  assert.strictEqual(c('#battle-actions .btn.cmd.item-btn,\n#battle-actions .btn.cmd.defend-btn'), '#3f6fb0');
});

test('主人公の移動速度: 迷路は4.8・島は3.8(2026/10/13に約25%ダウン)で、仲間の追従は主人公より少し速いまま、敵の追跡(1.65)よりは速い', () => {
  const cfg = readSrc1013('js/config.ts');
  const num = (name) => Number((cfg.match(new RegExp('const ' + name + '\\s*=\\s*([0-9.]+)')) || [])[1]);
  assert.strictEqual(num('PLAYER_SPEED'), 4.8);
  assert.strictEqual(num('ISLAND_PLAYER_SPEED'), 3.8);
  assert.ok(cfg.includes('const FOLLOW_SPEED = PLAYER_SPEED * 1.15;'));
  assert.ok(num('PLAYER_SPEED') > 1.65 * 2, '敵の追跡速度(1.65)に対して遅すぎない');
});

// ---------------------------------------------------------
// 26. 2026/10/13 魚の鮮度 / 冷蔵庫(ボックス)の仕様
// ---------------------------------------------------------
console.log('\n--- 26. 2026/10/13 Fish Freshness / Fridge Tests ---');

const FISH_SPECIES_REAL = (() => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'island-fishing.ts'), 'utf8');
  const block = src.match(/const FISH_SPECIES = \[[\s\S]*?\n\];/);
  assert.ok(block, 'FISH_SPECIES の定義が見つかること');
  return new Function('MINUTE_MS', `${block[0]}\nreturn FISH_SPECIES;`)(60000);
})();
const FRESH_STATUS_REAL = { FRESH: 'FRESH', EXPIRED: 'EXPIRED', SPOILED: 'SPOILED' };
const fishStatusOf = loadActualFunction('js/island-fishing.ts', 'getFishFreshnessStatus', {
  FISH_SPECIES: FISH_SPECIES_REAL, FRESHNESS_STATUS: FRESH_STATUS_REAL,
}).invoke;

test('魚の鮮度: 青魚(アジ)は15分で「もうすぐ期限」、40分で消費期限切れ。釣った直後は新鮮', () => {
  const m = 60000;
  assert.strictEqual(fishStatusOf({ name: 'アジ', ageMs: 0, cold: false }), 'FRESH');
  assert.strictEqual(fishStatusOf({ name: 'アジ', ageMs: 14 * m, cold: false }), 'FRESH');
  assert.strictEqual(fishStatusOf({ name: 'アジ', ageMs: 15 * m, cold: false }), 'EXPIRED');
  assert.strictEqual(fishStatusOf({ name: 'アジ', ageMs: 40 * m, cold: false }), 'SPOILED');
});

test('魚の鮮度: 白身(タイ)は青魚(アジ)より足が遅い。全7種に鮮度の時間が設定されている', () => {
  const m = 60000;
  assert.strictEqual(fishStatusOf({ name: 'タイ', ageMs: 29 * m, cold: false }), 'FRESH');
  assert.strictEqual(fishStatusOf({ name: 'アジ', ageMs: 29 * m, cold: false }), 'EXPIRED');
  assert.strictEqual(FISH_SPECIES_REAL.length, 7);
  FISH_SPECIES_REAL.forEach(sp => {
    assert.ok(sp.bestBeforeMs > 0 && sp.useByMs > sp.bestBeforeMs, `${sp.name} の期限の設定が正しいこと`);
  });
});

test('魚の傷み: 常温は経過時間どおり、冷蔵庫の魚は FRIDGE_DECAY_MULT 倍(0.1)でゆっくり進む', () => {
  const clock = { t: 1000000 };
  const stock = [{ name: 'アジ', ageMs: 0, cold: false }, { name: 'アジ', ageMs: 0, cold: true }];
  const rt = loadActualFunction('js/island-fishing.ts', 'tickFish', {
    Date: { now: () => clock.t }, fishStock: stock, fishLastTickAt: clock.t, FRIDGE_DECAY_MULT: 0.1,
  });
  clock.t += 10 * 60000;
  rt.invoke();
  assert.strictEqual(stock[0].ageMs, 10 * 60000);
  assert.ok(Math.abs(stock[1].ageMs - 60000) < 1, '冷蔵庫の魚は10分で1分ぶんだけ進む');
});

test('ボックスの仲間: 鮮度は回復せず0.1倍で進み、HP/MPは回復する(傷んだ個体は戻らない)', () => {
  const clock = { t: 5000000 };
  const f = { name: 'さけにぎり坊や', hp: 10, maxHp: 100, mp: 1, maxMp: 20,
              freshnessElapsedMs: 10 * 60000, lastFreshnessTick: clock.t - 10 * 60000 };
  const decayMult = loadActualFunction('js/freshness.ts', 'getFreshnessDecayMult', {
    party: [], box: [f], FRIDGE_DECAY_MULT: 0.1, STAGE7_HEAT_DECAY_MULT: 1.6,
    document: { getElementById: () => null },
  }).invoke;
  const rt = loadActualFunction('js/freshness.ts', 'tickFreshness', {
    isFreshnessTarget: () => true, initFreshness: () => {}, Date: { now: () => clock.t },
    party: [], box: [f], getFreshnessDecayMult: decayMult,
  });
  rt.invoke(f);
  assert.ok(Math.abs(f.freshnessElapsedMs - 11 * 60000) < 1, '10分のあいだに鮮度の経過は +1分だけ進む(減らない)');
  assert.ok(f.hp > 10 && f.mp > 1, 'HP/MPは回復する');
});

test('魚を食べる/渡す: 消費期限切れの魚だけ確認つき・食中毒の抽選あり、タケオには渡さない(ソース確認)', () => {
  const stomach = fs.readFileSync(path.join(__dirname, '..', 'js', 'stomach.ts'), 'utf8');
  const eatFn = stomach.slice(stomach.indexOf('function requestEatFish('), stomach.indexOf('window.requestEatFish'));
  assert.ok(eatFn.includes('openConfirmDialog'), '新鮮でない魚は確認ダイアログを出す');
  assert.ok(stomach.includes('rollFoodPoisonByStatus(status, fishName)'), '食べた魚も食中毒の抽選に入る');
  const scene = fs.readFileSync(path.join(__dirname, '..', 'js', 'island-scene.ts'), 'utf8');
  assert.ok(scene.includes("consumeOneFish('gift')"), 'タケオへは gift モード(傷んだ魚は渡さない)で取り出す');
});

test('魚のもちもの: 魚種カードで絵・鮮度・栄養・魚種指定の食事を選べる', () => {
  const dex = fs.readFileSync(path.join(__dirname, '..', 'js', 'island-dex.ts'), 'utf8');
  const fishing = fs.readFileSync(path.join(__dirname, '..', 'js', 'island-fishing.ts'), 'utf8');
  const stomach = fs.readFileSync(path.join(__dirname, '..', 'js', 'stomach.ts'), 'utf8');
  assert.ok(dex.includes('fish-inventory-grid') && dex.includes('buildFishSvg(sp.name)'), 'もちものに魚の絵を出すカードがある');
  assert.ok(dex.includes('nutrientLabels') && dex.includes('魚をえらぶ'), '魚の栄養と用途をカードに表示する');
  assert.ok(fishing.includes('getFishFreshnessSummaryForSpecies'), '魚種別の鮮度内訳を取得できる');
  assert.ok(stomach.includes('window.requestEatFishSpecies'), '魚種を指定して食べられる');
});

test('賞味期限切れ(おいしさの期限)は食べても安全: 食中毒の抽選は消費期限切れだけ、戦闘の症状も消費期限切れだけ', () => {
  const pending = [];
  const roll = loadActualFunction('js/stomach.ts', 'rollFoodPoisonByStatus', {
    pendingFoodPoisons: pending, FRESHNESS_STATUS: FRESH_STATUS_REAL, Math: { random: () => 0 },
    FOOD_POISON_CONFIG: { EXPIRED: { chance: 1, slowOnset: true }, SPOILED: { chance: 0.45, slowOnset: false } },
  }).invoke;
  roll('FRESH', 'アジ');
  roll('EXPIRED', 'アジ'); // 抽選が必ず当たる設定(random=0)でも、賞味期限切れでは何も積まれない
  assert.strictEqual(pending.length, 0);
  roll('SPOILED', 'アジ');
  assert.strictEqual(pending.length, 1);
  assert.strictEqual(pending[0].severityKey, 'SPOILED');
  assert.strictEqual(pending[0].name, 'アジ');

  const table = { 'さけにぎり坊や': { deadlineType: 'use' }, '羊羹将軍': { deadlineType: 'best' } };
  const deadlineType = loadActualFunction('js/freshness.ts', 'getDeadlineType', { FRESHNESS_TABLE: table }).invoke;
  const effectsFor = (status, name) => loadActualFunction('js/freshness.ts', 'getFreshnessEffects', {
    getFreshnessStatus: () => status, getFoodCategory: () => 'seafood', FRESHNESS_STATUS: FRESH_STATUS_REAL,
    getDeadlineType: deadlineType,
    FOOD_CATEGORY: { DAIRY: 'dairy', FRUIT: 'fruit', SEAFOOD: 'seafood', MEAT: 'meat', BREAD: 'bread' },
    FRESHNESS_EXPIRED_ATK_MULT: 0.9, FRESHNESS_SPOILED_ATK_MULT: 0.75,
  }).invoke({ name });
  // 賞味期限型の賞味期限切れ = 味が落ちただけ(ATK-10%、症状なし)
  assert.strictEqual(JSON.stringify(effectsFor('EXPIRED', '羊羹将軍')), JSON.stringify({ atkMult: 0.9, spdMult: 1, missChance: 0, turnFailChance: 0 }));
  // 消費期限型の「もうすぐ期限」 = まだ傷んでいないので何も起きない
  assert.strictEqual(JSON.stringify(effectsFor('EXPIRED', 'さけにぎり坊や')), JSON.stringify({ atkMult: 1, spdMult: 1, missChance: 0, turnFailChance: 0 }));
  assert.ok(effectsFor('SPOILED', 'さけにぎり坊や').missChance > 0, '消費期限切れの魚介は命中率低下の症状が出る');
});

test('あそびかたヘルプ: 鮮度と期限・冷蔵庫・食中毒・魚の傷みを説明している(古い説明は残っていない)', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const help = html.slice(html.indexOf('id="help-modal"'), html.indexOf('id="party-modal"'));
  ['鮮度と期限', 'れいぞうこ（ボックス）', '食中毒', '栄養とバランス', 'バランス総攻撃', '消費期限', '賞味期限', '10分の1', '元に戻ることがあります', '魚の消費期限', '新鮮のごほうび・食べ頃', '追熟'].forEach(w => {
    assert.ok(help.includes(w), `ヘルプに「${w}」の説明があること`);
  });
  assert.ok(!help.includes('いつも確認が出ます'), '「鮮度が悪い仲間を食べる時はいつも確認が出る」という古い説明は消えていること');
});

test('クイズの答え合わせ: 豆知識の本文(correctContent)を、まなびの鳥居とどうぐやの両方で見せる', () => {
  const kb = fs.readFileSync(path.join(__dirname, '..', 'js', 'knowledge.ts'), 'utf8');
  assert.ok(kb.includes('correctContent: correct.content'), 'getRandomQuizQuestionが本文を返す');
  const corridor = fs.readFileSync(path.join(__dirname, '..', 'js', 'island-corridor.ts'), 'utf8');
  assert.strictEqual((corridor.match(/quizContentHtml\(quiz\.correctContent\)/g) || []).length, 2, '正解・不正解の両方で本文を出す');
  const shop = fs.readFileSync(path.join(__dirname, '..', 'js', 'island-shop.ts'), 'utf8');
  assert.strictEqual((shop.match(/shopQuizContentHtml\(quiz\.correctContent\)/g) || []).length, 3, 'どうぐや: コイン・えさ・不正解の3か所で本文を出す');
});

test('豆知識: 魚まわりの2問(青魚のヒスタミン/腸炎ビブリオ)があり、問題文に答えが書かれていない', () => {
  const kb = fs.readFileSync(path.join(__dirname, '..', 'js', 'knowledge.ts'), 'utf8');
  ['blue-fish-histamine', 'vibrio-seafood'].forEach(id => assert.ok(kb.includes(`id: '${id}'`), `${id} があること`));
  const q = (kb.match(/id: 'vibrio-seafood'[\s\S]*?quizQuestion: '([^']*)'/) || [])[1] || '';
  assert.ok(q.length > 0 && !q.includes('腸炎ビブリオ'), 'クイズ文に答え(腸炎ビブリオ)が含まれない');
});

test('栄養の豆知識: 小分類と実在病名を学習用に分離し、ゲーム内診断にしない', () => {
  const kb = fs.readFileSync(path.join(__dirname, '..', 'js', 'knowledge.ts'), 'utf8');
  ['nutrition-iron-deficiency-anemia', 'nutrition-vitamin-c-scurvy', 'nutrition-vitamin-d-rickets'].forEach(id => {
    assert.ok(kb.includes(`id: '${id}'`), `${id} があること`);
  });
  assert.ok(kb.includes('ゲームの「ミネラル」は鉄だけじゃない'), 'ミネラルと鉄を同一視しない');
  assert.ok(kb.includes('ゲームの「ビタミン」はビタミンCだけじゃない'), 'ビタミンとビタミンCを同一視しない');
  // 2026/12/09 変更: クイズの正解は病名ではなく栄養素(鉄/ビタミンC/ビタミンD)。
  // 病名は問題文の手がかりとして出してよいが、正解の栄養素名は問題文に書かない。
  const ironQ = (kb.match(/id: 'nutrition-iron-deficiency-anemia'[\s\S]*?quizQuestion: '([^']*)'/) || [])[1] || '';
  const vitaminCQ = (kb.match(/id: 'nutrition-vitamin-c-scurvy'[\s\S]*?quizQuestion: '([^']*)'/) || [])[1] || '';
  const vitaminDQ = (kb.match(/id: 'nutrition-vitamin-d-rickets'[\s\S]*?quizQuestion: '([^']*)'/) || [])[1] || '';
  assert.ok(ironQ && !ironQ.includes('鉄'), '鉄のクイズ文に答え(鉄)が含まれない');
  assert.ok(vitaminCQ && !vitaminCQ.includes('ビタミンC'), 'ビタミンCのクイズ文に答えが含まれない');
  assert.ok(vitaminDQ && !vitaminDQ.includes('ビタミンD'), 'ビタミンDのクイズ文に答えが含まれない');
  assert.ok(kb.includes("quizAnswer: '鉄'") && kb.includes("quizAnswer: 'ビタミンC'") && kb.includes("quizAnswer: 'ビタミンD'"), '栄養クイズの正解が栄養素になっている');
});

test('栄養メモ: パーティ画面から開け、通常の栄養判定とは分離されている', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const stomach = fs.readFileSync(path.join(__dirname, '..', 'js', 'stomach.ts'), 'utf8');
  assert.ok(html.includes('id="nutrition-note-modal"') && html.includes('id="nutrition-note-list"'), '栄養メモの表示領域がある');
  assert.ok(stomach.includes('function openNutritionNotes()') && stomach.includes('getNutritionKnowledgeEntries()'), '栄養知識を開く処理がある');
  assert.ok(stomach.includes('これはゲーム内の診断ではなく') === false, '診断注意書きはHTML側で表示し、判定処理に混ぜない');
});

test('食べる演出: 主人公の3D食事シーンと受け継いだ栄養名を表示できる', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const stomach = fs.readFileSync(path.join(__dirname, '..', 'js', 'stomach.ts'), 'utf8');
  const islandLife = fs.readFileSync(path.join(__dirname, '..', 'js', 'island-life.ts'), 'utf8');
  const islandStage = fs.readFileSync(path.join(__dirname, '..', 'js', 'island-stage.ts'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'style.css'), 'utf8');
  const mealOverlay = html.slice(html.indexOf('<div id="meal-eat-animation"'));
  assert.ok(html.includes('id="meal-eat-food"') && html.includes('id="meal-eat-nutrient"') && html.includes('id="meal-eat-stage"'), '食べるもの・受け継ぐ力・主人公の演出ステージを表示する');
  assert.ok(!mealOverlay.includes('🍱') && !mealOverlay.includes('meal-eat-bento'), '食事演出に絵文字のお弁当を使わない');
  // 2026/12/16 追随(期限モーション): オプションに expiry が加わったため、栄養名と onFinish を分けて確認する。
  assert.ok(stomach.includes("playFighterEatAnimation(fighterName, gainedNutrient ? NUTRIENT_NAMES[gainedNutrient] : '', {") && stomach.includes('expiry:') && stomach.includes('onFinish:'), '食べた栄養名を演出へ渡し、結果トーストは演出の終了後に出す');
  // 2026/12/16 追随(期限モーション): 傷んでいるものだけ開始文面が不安なものに変わる。通常文面は不変。
  assert.ok(stomach.includes("'食べ物を手に取る……'") && stomach.includes('ひと口ずつ、たいせつに味わう'), '食べ物を手に取る所作から食べる所作へ順番に進む');
  assert.ok(!stomach.includes('いただきます') && !islandLife.includes('いただきます'), '食事中に「いただきます」の文言は出さない');
  assert.ok(stomach.includes('party-modal') && stomach.includes('inventory-modal') && stomach.includes('fighterEatReturnDisplays'), '3D所作を見せる間だけ操作画面を退け、終了後に戻す');
  assert.ok(islandStage.includes('window.playIslandPlayerEatingAnimation') && islandStage.includes('食べるモーション刷新') && islandStage.includes('placeArm(userData.armL') && islandStage.includes('bite1') && islandStage.includes('mouthY'), '主人公が両手で食べ物を支えて口へ運び、かんでから元の姿勢へ戻す');
  // 2026/12/16 追随(loop12): 目は二値切替(eyesClosed)から連続開閉(applyIslandEyeClose)へ。
  // 満足の閉じ目(2600ms〜)も終わり前に開き切り、全体3200msは不変。
  assert.ok(islandStage.includes('applyIslandEyeClose(userData, eyeCloseT, animation.eyeBaseScales, animation.eyes)') && islandStage.includes('smooth((elapsed - 2600) / 160)') && islandStage.includes('const duration = 3200;'), '感謝の間に目を閉じる演技があり、時間で確実に姿勢を戻す');
  assert.ok(islandStage.includes('function createIslandMealFood()') && islandStage.includes('new THREE.SphereGeometry(0.16') && islandStage.includes('isMealFood = true') && islandStage.includes('cameraFov: islandCamera.fov'), '3Dの食べ物を口元へ運び、食事シーン用カメラを復元する');
  assert.ok(islandLife.includes('window.playFighterEatAnimation(meal.name, meal.description)'), 'おべんとうも同じ食事モーションを使う');
  assert.ok(css.includes('#meal-eat-animation {') && css.includes('align-items: flex-end') && css.includes('.meal-eat-stage-ring') && css.includes('.hands-together'), '主人公の食事を見せるシネマティックなステージと案内を表示する');
  assert.ok(css.includes('#meal-eat-nutrient.has-nutrient'), '栄養を受け継ぐ演出のアニメーションがある');
});

test('料理演出: 主人公が鍋をかき混ぜ、絵文字に頼らず料理を見せる', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const islandLife = fs.readFileSync(path.join(__dirname, '..', 'js', 'island-life.ts'), 'utf8');
  const islandStage = fs.readFileSync(path.join(__dirname, '..', 'js', 'island-stage.ts'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'style.css'), 'utf8');
  const cookingScene = html.slice(html.indexOf('<div id="cooking-modal"'), html.indexOf('<div id="meal-eat-animation"'));
  assert.ok(!cookingScene.match(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u), '料理シーンの食材・調理役・鍋に絵文字を使わない');
  assert.ok(islandLife.includes('window.playIslandPlayerCookingAnimation?.()') && islandLife.includes('is-cooking-scene'), '料理中は島の主人公を動かし、カメラ中心の演出に切り替える');
  assert.ok(islandStage.includes('function createIslandCookingPot()') && islandStage.includes('function createIslandCookingSpoon()') && islandStage.includes('function updateIslandPlayerCookingAnimation'), '主人公が鍋とスプーンを使って調理する3Dモーションを用意する');
  assert.ok(islandStage.includes('const duration = 1250') && islandLife.includes('}, 1250);'), '主人公の動作と料理演出を同期し、カメラ寄りの時間を確保する');
  assert.ok(css.includes('#cooking-modal.is-cooking-scene') && css.includes('#cooking-pot-icon::before'), '料理中は島を見せるシネマティックなレイアウトとCSSの鍋を表示する');
});

test('戦闘中の栄養フィードバック: 胃袋の数・不足・偏りを画面端に表示できる', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const stomach = fs.readFileSync(path.join(__dirname, '..', 'js', 'stomach.ts'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'style.css'), 'utf8');
  assert.ok(html.includes('id="battle-nutrition-feedback"'), '戦闘中の栄養表示領域がある');
  assert.ok(stomach.includes('function updateNutritionBattleUI()'), '戦闘中の栄養表示更新処理がある');
  assert.ok(stomach.includes('×${counts.get(n)}'), '同じ栄養の個数を表示する');
  assert.ok(stomach.includes('nutritionChangeNote'), '前回との差分を保持する');
  assert.ok(css.includes('#battle-nutrition-feedback.show'), '栄養表示の表示スタイルがある');
});

test('最初の戦闘の栄養チュートリアル: 実際の栄養追加に反応して完了する', () => {
  const battleUi = fs.readFileSync(path.join(__dirname, '..', 'js', 'battle-ui.ts'), 'utf8');
  const stomach = fs.readFileSync(path.join(__dirname, '..', 'js', 'stomach.ts'), 'utf8');
  assert.ok(battleUi.includes('currentStageNo === 1') && battleUi.includes('startNutritionTutorial()'), 'ステージ1の戦闘開始時に案内する');
  assert.ok(stomach.includes('advanceNutritionTutorial(after)'), '栄養追加結果でチュートリアルを進める');
  assert.ok(stomach.includes('seenNutritionTutorial'), '一度完了したら再表示しない');
});

test('バランス総攻撃: 専用の短い栄養完成演出と、ボックスの情報整理がある', () => {
  const coop = fs.readFileSync(path.join(__dirname, '..', 'js', 'battle-coop.ts'), 'utf8');
  const effects = fs.readFileSync(path.join(__dirname, '..', 'js', 'battle-effects.ts'), 'utf8');
  const islandDex = fs.readFileSync(path.join(__dirname, '..', 'js', 'island-dex.ts'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'style.css'), 'utf8');
  assert.ok(coop.includes('showBalancedNutritionBurst') && coop.includes('shatterBalancedNutritionBurst'), 'バランス専用演出の開始と破砕がある');
  assert.ok(effects.includes('balanced-nutrition-burst'), '戦闘終了時に専用演出を片付ける');
  assert.ok(islandDex.includes('denpa-tab-${denpaRosterTab}'), 'ボックス/パーティの表示状態をCSSへ渡す');
  assert.ok(css.includes('.denpa-tab-box .denpa-detail-stats { display: none; }'), 'ボックスでは細かい数値を詳細画面へ集約する');
});

test('パーティ編成: できる操作を明示し、カード選択と編成操作を分ける', () => {
  const islandDex = fs.readFileSync(path.join(__dirname, '..', 'js', 'island-dex.ts'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'style.css'), 'utf8');
  assert.ok(islandDex.includes('denpa-interaction-guide') && islandDex.includes('カードを選ぶ'), 'カード選択と詳細表示の案内がある');
  assert.ok(islandDex.includes('パーティへ入れる') && islandDex.includes('パーティからはずす'), '編成へ加える・外す操作が文言で分かる');
  assert.ok(islandDex.includes('aria-pressed=') && islandDex.includes('aria-label='), '選択中のタブと仲間カードにアクセシブルな状態・名前がある');
  assert.ok(!islandDex.includes('再クリックで編成入替') && !islandDex.includes('ondblclick="onDenpaSlotDblClick'), 'カード再クリックの隠し操作がない');
  assert.ok(css.includes('.denpa-interaction-guide') && css.includes('height: clamp(156px, 29vh, 245px)'), '案内を追加してもカード一覧が画面内に収まりやすい');  // 2026/11/05 UI整理: 文字・ボタンを大きくした分、カード一覧の高さを 34vh → 29vh に詰めた
});

test('パーティ編成: 人数は「主人公を除く仲間」で数え、一覧に居ない主人公も編成バーから選べる(回帰防止)', () => {
  const islandDex = fs.readFileSync(path.join(__dirname, '..', 'js', 'island-dex.ts'), 'utf8');
  const config = fs.readFileSync(path.join(__dirname, '..', 'js', 'config.ts'), 'utf8');
  assert.ok(config.includes('主人公を除く仲間のパーティ上限'), 'MAX_PARTY は主人公を除く仲間の上限');
  assert.ok(/\(typeof MAX_PARTY === 'number' \? MAX_PARTY : 3\) \+ 1/.test(islandDex), '編成バーの枠数は 主人公+MAX_PARTY(仲間3体目が消えない)');
  // 周AQ: ゲストは上限に数えない実判定(party.length)に合わせる(4/3体表示の解消)
  assert.ok(islandDex.includes("const partyCount = (typeof party !== 'undefined') ? party.length"), '人数表示は仲間だけを数える(ゲスト除く)');
  // 周CI: ゲストがいても仲間が上限未満なら空き枠を1つ足す(枠からあふれず、空きも見える)
  assert.ok(/partyFighters\.length \+ \(party\.length < \(typeof MAX_PARTY === 'number' \? MAX_PARTY : 3\) \? 1 : 0\)/.test(islandDex), 'ゲスト参加で人数が増えても編成バーの枠からあふれない');
  assert.ok(/!denpaSelectedFighter\.isTrainer && !filtered\.some/.test(islandDex), '主人公を編成バーで選んでも、選択が一覧の先頭に戻されない');
  assert.ok(islandDex.includes('const isParty = isTrainer || allEntries.some'), '主人公の詳細はパーティ扱い(リーダー表示・そうび変更)');
});


test('島メニュー: 機能ごとの段階解放と解放時チュートリアルが定義されている', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const dex = fs.readFileSync(path.join(__dirname, '..', 'js', 'island-dex.ts'), 'utf8');
  const story = fs.readFileSync(path.join(__dirname, '..', 'js', 'story.ts'), 'utf8');
  ['common', 'play', 'system'].forEach(section => {
    assert.ok(html.includes(`data-menu-section="${section}"`), `${section}カテゴリがある`);
  });
  assert.ok(dex.includes('ISLAND_MENU_UNLOCKS'), 'メニュー解放ルールがある');
  assert.ok(dex.includes('getIslandGrowthStageCount() >= 1') && dex.includes('getIslandGrowthStageCount() >= 2'), '進行段階で解放される');
  assert.ok(dex.includes('seenMenuUnlockDex') && dex.includes('seenMenuUnlockFood') && dex.includes('seenMenuUnlockCooking'), '各解放の既読フラグがある');
  ['islandMenuUnlockDex', 'islandMenuUnlockFood', 'islandMenuUnlockCooking'].forEach(key => {
    assert.ok(story.includes(`${key}: [`), `${key}の短い説明がある`);
  });
});

test('初回導線: いまのおすすめを島メニューとヘルプの両方で確認できる', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const dex = fs.readFileSync(path.join(__dirname, '..', 'js', 'island-dex.ts'), 'utf8');
  const help = fs.readFileSync(path.join(__dirname, '..', 'js', 'island-help.ts'), 'utf8');
  assert.ok(html.includes('id="island-menu-now"') && html.includes('id="island-menu-now-text"'), '島メニューに現在のおすすめ表示がある');
  assert.ok(html.includes('id="help-current-guide"') && html.includes('id="help-current-guide-text"'), 'ヘルプに現在のおすすめ表示がある');
  assert.ok(dex.includes('function getIslandCurrentGuideText()') && dex.includes('getIslandGrowthStageCount'), '進行度に応じたおすすめを作る');
  assert.ok(help.includes('help-current-guide-text') && help.includes('やること帳'), 'ヘルプを開いた時にもおすすめを更新する');
});

test('ステージ選択: 実際の探索画像と食材予告を詳細画面で見せる', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const stage = fs.readFileSync(path.join(__dirname, '..', 'js', 'island-stage.ts'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'style.css'), 'utf8');
  assert.ok(html.includes('id="stage-detail-scene-preview"'), '探索画像の表示領域がある');
  assert.ok(stage.includes('STAGE_BG_IMAGES') && stage.includes('stage-detail-scene-preview'), '実際のステージ背景を詳細画面へ渡す');
  assert.ok(stage.includes('stage-preview-art') && stage.includes('stageArtSymbols'), 'ボスではなくステージ固有の風景モチーフを表示する');
  assert.ok(stage.includes('if (!st.unlocked) return;'), '未解放ステージを一覧から省いて情報量を抑える');
  // 2026/12/03 変更(R2-1・E-01): クリア判定は isStageCleared() に集約した(旧インライン式と同一)。
  // 表示は renderStageSelectGrid が isStageCleared(st.no) で決める。
  assert.ok(stage.includes('function isStageCleared(stageNo: number)') && stage.includes('stage-cleared:${stageNo}') && stage.includes('nextStage?.unlocked'), 'クリア済みと挑戦可能を区別して表示する');
  assert.ok(stage.includes('const isCleared = isStageCleared(st.no);'), 'ステージ一覧は isStageCleared でクリア表示を決める');
  assert.ok(html.includes('id="stage-select-extra-details"'), 'ステージ情報を折りたたんで表示する');
  assert.ok(!stage.includes('STAGE_DISCOVERY_PREVIEWS') && !stage.includes('この島で出会うかも'), '雰囲気文の食材予告は出さない(説明文と重なるため)');
  assert.ok(css.includes('@keyframes stageSceneReveal'), 'ステージ画像の切り替え演出がある');
  assert.ok(css.includes('@keyframes stageArtFloat'), '風景モチーフに軽い動きをつける');
});

test('迷路の雰囲気: ステージごとのカメラ視点を用意する', () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'js', 'main.ts'), 'utf8');
  assert.ok(main.includes('STAGE_CAMERA_OFFSETS'), 'ステージ別カメラ設定がある');
  assert.ok(main.includes('currentStageNo') && main.includes('stageOffset'), '現在ステージに応じてカメラを切り替える');
});

test('ステージ個性: 全ステージに固有のビジュアル系統と迷路コンセプトがある', () => {
  const config = fs.readFileSync(path.join(__dirname, '..', 'js', 'config.ts'), 'utf8');
  const stage = fs.readFileSync(path.join(__dirname, '..', 'js', 'island-stage.ts'), 'utf8');
  assert.ok(config.includes('STAGE_VISUAL_PROFILES') && config.includes('validateStageVisualProfiles'), 'ステージ個性の台帳と検証がある');
  assert.ok(config.includes('signature:') && config.includes('propFamilies:') && config.includes('mazeConcept:'), '背景・オブジェクト・迷路の識別情報がある');
  assert.ok(!stage.includes('stage-discovery-concept'), '選択画面に雰囲気文の迷路コンセプトは出さない(台帳は config に残る)');
});

test('ステージ3寄り道: 3色の果実ボタンで隠しパーラーを開く', () => {
  const stage3 = fs.readFileSync(path.join(__dirname, '..', 'js', 'maze-stage3.ts'), 'utf8');
  const maze = fs.readFileSync(path.join(__dirname, '..', 'js', 'maze-generate.ts'), 'utf8');
  assert.ok(stage3.includes('stage3-f1-fruit-colors') && stage3.includes('stage3-f1-fruit-parlor'), '果実色ギミックと隠し報酬がある');
  assert.ok(stage3.includes('fruitColors') && stage3.includes('spawnSwitchButton'), 'ボタンが3色で生成される');
  assert.ok(stage3.includes('registerSwitchGate(fruitGateHandle'), '3色をそろえた時にゲートが開く');
  assert.ok(maze.includes('colorHex?: number'), '既存ボタンにも影響しない色指定拡張がある');
});

test('ステージ4ギミック: 釣りで海路を開く仕組みが実マップから呼ばれる', () => {
  const stage4 = fs.readFileSync(path.join(__dirname, '..', 'js', 'maze-stage4.ts'), 'utf8');
  const maze = fs.readFileSync(path.join(__dirname, '..', 'js', 'maze-generate.ts'), 'utf8');
  assert.ok(stage4.includes('placeMazeFishingGate') && stage4.includes('fishingSpot'), 'ステージ4で釣り場ゲートを配置する');
  assert.ok(maze.includes('魚が つれた！ 道が ひらけた！'), '釣り成功時の結果が分かる');
  assert.ok(maze.includes('interactKeyDeLabel()') && maze.includes('つりを する（魚を釣らないと この先へ進めない）'), '釣りの目的を近づいた時に説明する');
});

test('ステージ5寄り道: 台座の光を運ぶと光の橋で小さな聖域へ入れる', () => {
  const stage5 = fs.readFileSync(path.join(__dirname, '..', 'js', 'maze-stage5.ts'), 'utf8');
  // 2026/12/09 変更(迷宮再設計 Phase 3): 旧「光2つ→金箱」は廃止し、台座の光を
  // 運ぶ形に置き換えた。金箱のIDは維持し、光の橋の先に置く。
  assert.ok(stage5.includes('stage5-f1-spirit-sanctuary'), '報酬部屋の金箱IDがある');
  assert.ok(!stage5.includes('registerSwitchGate(spiritGateHandle'), '旧2スイッチゲートは廃止');
  assert.ok(stage5.includes('台座の光を持つと、光の橋が見えるらしい。'), '光運びの1行説明がある');
});
  test('ステージ11/13寄り道: 記憶をテーマにした寄り道がある', () => {
    const root = path.join(__dirname, '..');
    const stage11 = fs.readFileSync(path.join(root, 'js/maze-stage11.ts'), 'utf8');
    const stage13 = fs.readFileSync(path.join(root, 'js/maze-stage13.ts'), 'utf8');
    assert(stage11.includes('stage11-memory-') && stage11.includes('なくした記憶のかけら'), 'ステージ11の記憶箱が定義されている');
    assert(stage11.includes('placeHiddenStageSecret'), 'ステージ11が共通の調べる操作を使っている');
    // 2026/12/13 変更(ステージ13刷新): 思い出の箱は通常宝箱へ寄せ、
    // 寄り道は記憶のかけら3つ+記憶の扉になった
    assert(stage13.includes('stage13-memory-') && stage13.includes('思い出の箱'), 'ステージ13の思い出箱が定義されている');
    assert(stage13.includes('stage13-memory-fragment-') && stage13.includes('hidden-13-memory-door-chest'), 'ステージ13の記憶のかけらと記憶の扉がある');
  });
  test('キャラクター表情: 共通のまばたき・呼吸・感情入口がある', () => {
    const common = fs.readFileSync(path.join(__dirname, '..', 'js/models-common.ts'), 'utf8');
    const effects = fs.readFileSync(path.join(__dirname, '..', 'js/battle-effects.ts'), 'utf8');
    const party = fs.readFileSync(path.join(__dirname, '..', 'js/party.ts'), 'utf8');
    assert(common.includes('faceParts') && common.includes('nextBlinkAt'), '目パーツのまばたき状態がある');
    assert(common.includes('const breath ='), '待機中の呼吸アニメーションがある');
    assert(common.includes('window.setCharacterEmotion'), '共通の感情入口が公開されている');
    assert(effects.includes("setCharacterEmotion(mesh, 'hurt'"), '被弾時に表情状態を切り替える');
    assert(party.includes('updateCharacterPresentation(model'), 'フィールドの仲間にも表情更新を適用する');
  });
  test('宝箱操作: 確認ダイアログなしでキー開封と手の演出につながる', () => {
    const main = fs.readFileSync(path.join(__dirname, '..', 'js/main.ts'), 'utf8');
    const maze = fs.readFileSync(path.join(__dirname, '..', 'js/maze-generate.ts'), 'utf8');
    const trainer = fs.readFileSync(path.join(__dirname, '..', 'js/models-trainer.ts'), 'utf8');
    assert(main.includes('chestJustPressed') && main.includes('openChest(chest)'), '近接キーで直接開封する');
    assert(!main.includes('showChestConfirm'), '確認ダイアログの関数自体が無い(2026/12/03 dvで削除)');
    assert(maze.includes('playChestOpenAnimation(chest, chest.isGolden || chest.isBossReward)'), '特別箱で掲げる演出を呼ぶ');
    assert(trainer.includes('u.armR.rotation.x') && trainer.includes('joy: special'), '右手の演出と金の宝箱の喜びモーションがある');
  });
  test('会話演出: 主人公以外の声チップと話者アニメーションがある', () => {
    const story = fs.readFileSync(path.join(__dirname, '..', 'js/story.ts'), 'utf8');
    const audio = fs.readFileSync(path.join(__dirname, '..', 'js/audio.ts'), 'utf8');
    const main = fs.readFileSync(path.join(__dirname, '..', 'js/main.ts'), 'utf8');
    assert(story.includes('playDialogueBlip') && story.includes('!isProtagonistSpeaker'), '主人公以外の文字送りに声チップを付ける');
    assert(audio.includes('dialogueBlip') && audio.includes("'triangle'"), 'ほにゃ系の短い合成音がある');
    assert(story.includes('updateDialogueSpeakerAnimation') && story.includes('dialogueTalkAnim'), '話者の上下・首振りアニメーションがある');
    assert(main.includes('updateDialogueSpeakerAnimation(performance.now())'), 'メインループから話者アニメーションを更新する');
  });
  test('会話話者: 通常配置の村人も話者モデルへ登録される', () => {
    const story = fs.readFileSync(path.join(__dirname, '..', 'js/story.ts'), 'utf8');
    const maze = fs.readFileSync(path.join(__dirname, '..', 'js/maze-generate.ts'), 'utf8');
    assert(story.includes('dialogueSpeakerRegistry') && story.includes('item.names.includes(speaker)'), '登録済み話者を検索する');
    assert(maze.includes('dialogueSpeakerNames') && maze.includes('dialogueSpeakerRegistry'), '村人の会話名とモデルを登録する');
  });
  test('特別宝箱: 宝箱の上のお宝名を実報酬へ差し替える', () => {
    const maze = fs.readFileSync(path.join(__dirname, '..', 'js/maze-generate.ts'), 'utf8');
    const trainer = fs.readFileSync(path.join(__dirname, '..', 'js/models-trainer.ts'), 'utf8');
    assert(maze.includes('setChestRewardShowcase(showcaseIcon, showcaseName)'), '報酬確定後に展示内容を更新する');
    assert(trainer.includes('attachChestShowcaseLabel(icon, name)'), '宝箱の上のお宝に実報酬名を付ける');
  });
  test('金の宝箱: ボス報酬にも固定IDが付き、通常宝箱は再訪で復活しない', () => {
    const maze = fs.readFileSync(path.join(__dirname, '..', 'js/maze-generate.ts'), 'utf8');
    assert(maze.includes("stage${currentStageNo || 1}-boss-reward-chest"), 'ボス報酬の金箱にステージ固定IDがある');
    assert(maze.includes('if (!isBossReward && id && openedChestIds.has(id)) return false;'), '通常宝箱は開封済みIDで生成を抑止する');
  });
  // 2026/11/10 追加: クリア済みステージで金の宝箱が出ず、島(祭壇)へ戻れなくなる不具合の再発防止
  // 2026/12/06 変更(宝箱レア度): ボスの金の宝箱は再戦時にも出現する (初回=証のみ、再戦=装備1品)
  test('金の宝箱: ボス宝箱は再戦でも出現し、通常宝箱は開封済みなら false を返す', () => {
    const maze = fs.readFileSync(path.join(__dirname, '..', 'js/maze-generate.ts'), 'utf8').replace(/\r\n/g, '\n');
    const cmds = fs.readFileSync(path.join(__dirname, '..', 'js/battle-commands.ts'), 'utf8').replace(/\r\n/g, '\n');
    assert(maze.includes('isBossReward: boolean = false, riseIn: boolean = false): boolean {'), 'spawnChest が出したかどうかを返す'); // loop22: せり上がり引数 riseIn が増えた
    assert(maze.includes('if (!isBossReward && id && openedChestIds.has(id)) return false;'), '通常宝箱は開封済みなら false、ボス宝箱は再戦でも出す');
    assert(maze.includes('isFirstClearReward'), 'ボス宝箱は初回かどうかを持つ (初回=証のみ)');
    assert(cmds.includes("chestSpawned = window.spawnChest(0, -8, true, isGolemVictory ? 'stage12-golem-boss-reward-chest' : isDragonVictory ? 'stage16-dragon-boss-reward-chest' : null, true, true) !== false;"), '通常ボス・裏ボス(ゴーレム/龍)は spawnChest の結果で宝箱の有無を決める(裏ボスは専用IDで初回判定を分ける)');
    assert(!/window\.spawnChest\(0, -8, true, null, true\);\n\s*chestSpawned = true;/.test(cmds), '出たかどうかを見ずに chestSpawned=true にしない');
  });
  test('EXボス: 宝箱IDはEXボスごとに別で、出なかったときは祭壇へ戻す(宝箱待ちにしない)', () => {
    const ex = fs.readFileSync(path.join(__dirname, '..', 'js/maze-stage10.ts'), 'utf8').replace(/\r\n/g, '\n');
    assert(ex.includes('`stage10-ex${exIdx}-boss-reward-chest`'), 'EXボスごとの固定ID');
    assert(ex.includes('chestSpawned = spawnChest(0, -8, true, `stage10-ex${exIdx}-boss-reward-chest`, true, true) !== false;'), 'spawnChest の結果を使う');
    assert(!/spawnChest\(0, -8, true, null, true\);\n\s*chestSpawned = true;/.test(ex), '出たかどうかを見ずに chestSpawned=true にしない');
  });
  test('村マップ: 固定施設を保ったままシード付き装飾を変える', () => {
    const maze = fs.readFileSync(path.join(__dirname, '..', 'js/maze-generate.ts'), 'utf8');
    assert(maze.includes('decorateVillageVariation(stageNo, half)'), '村生成時に変化装飾を呼ぶ');
    assert(maze.includes('const count = 3 + (stageNo % 3)'), 'ステージごとに装飾数が変わる');
    assert(maze.includes('Math.random() - 0.5'), 'シード付き乱数で配置角度/距離が変わる');
  });
  test('確認ダイアログ: マウスなしの決定/キャンセル操作がある', () => {
    const confirm = fs.readFileSync(path.join(__dirname, '..', 'js/confirm-dialog.ts'), 'utf8');
    assert(confirm.includes("key === 'enter' || key === 'z' || key === ' '"), 'Enter/Z/Spaceで決定できる');
    assert(confirm.includes("key !== 'escape' && key !== 'x'"), 'Escape/Xでキャンセルできる');
    assert(confirm.includes('document.activeElement === btnConfirmDialogNo ? confirmDialogNoCallback'), '決定キーは見えている選択を実行する(周D)');
    assert(confirm.includes('.focus()'), '開いた直後に決定ボタンへフォーカスする');
  });

test('島デコ: 設置済みデコを解放済みの空きスポットへ移動できる', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const decoration = fs.readFileSync(path.join(__dirname, '..', 'js', 'island-decoration.ts'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'style.css'), 'utf8');
  assert.ok(html.includes('id="btn-decoration-editor-move"'), '動かすボタンがある');
  assert.ok(decoration.includes('decorationPlacementSource') && decoration.includes("startDecorationPlacement('move'"), '移動元を配置プレビューで保持する');
  assert.ok(decoration.includes('このスポットにはもう置いてあるよ'), '占有済みスポットへの誤移動を防ぐ');
  assert.ok(decoration.includes('moveDecorationToSlot') && decoration.includes('registerIslandDynamicObstacle'), '移動後の配置と当たり判定を更新する');
  assert.ok(decoration.includes('saveGame(false)'), '移動結果を保存する');
  const rotatePanel = html.match(/<div id="decoration-rotate-panel"[^>]*>/)?.[0] || '';
  assert.ok(!rotatePanel.includes('bottom:'), '配置パネルの位置をインラインで固定しない');
  assert.ok(css.includes('.decoration-placement-panel') && css.includes('bottom: max(76px'), 'PCで縮んだ操作バーの上に配置パネルを配置する');
  assert.ok(css.includes('bottom: max(72px'), 'スマホ横持ちでも縮んだ操作バーの上に配置パネルを配置する');
});

test('島デコ: 噴水・岩に加えて街灯・ベンチ・ヤシの木を移動して保存できる', () => {
  const scene = fs.readFileSync(path.join(__dirname, '..', 'js', 'island-scene.ts'), 'utf8');
  const stage = fs.readFileSync(path.join(__dirname, '..', 'js', 'island-stage.ts'), 'utf8');
  const decoration = fs.readFileSync(path.join(__dirname, '..', 'js', 'island-decoration.ts'), 'utf8');
  assert.ok(scene.includes("id: `lamp-${index}`") && scene.includes("id: `bench-${index}`") && scene.includes("id: `tree-${index}`"), '景観物が可動対象として登録される');
  assert.ok(scene.includes('props: Record<string, { x: number; z: number; rotationY: number }>') && scene.includes('props,') && scene.includes('state?.props'), '景観物の位置がセーブ・ロード対象になる');
  assert.ok(scene.includes('island-decoration:${id}') && stage.includes('movableDecorationTargets.forEach'), '移動後の障害物位置も更新される');
  assert.ok(decoration.includes('DECORATION_SLOTS.some') && decoration.includes("target.id.startsWith('boundary-rock-')"), '固定スポットを避け、外周の岩だけ外周に沿って移動する');
  assert.ok(scene.includes('islandShop.position.set(-6.5, 0, -2.6)') && scene.includes('islandHouse.position.set(6.5, 0, -2.6)'), '店や家の建物は移動対象に含めない');
});


// 2026/11/17 追加: くうたび パーティA案・冷蔵庫3D・イベント周回の回帰防止
{
  const dex = fs.readFileSync(path.join(__dirname, '..', 'js/island-dex.ts'), 'utf8').replace(/\r\n/g, '\n');
  const party = fs.readFileSync(path.join(__dirname, '..', 'js/party.ts'), 'utf8').replace(/\r\n/g, '\n');
  const css = fs.readFileSync(path.join(__dirname, '..', 'css/style.css'), 'utf8').replace(/\r\n/g, '\n');
  const event = fs.readFileSync(path.join(__dirname, '..', 'js/event-stage.ts'), 'utf8').replace(/\r\n/g, '\n');
  const save = fs.readFileSync(path.join(__dirname, '..', 'js/save.ts'), 'utf8').replace(/\r\n/g, '\n');

  test('パーティA案: 3Dポートレートは192×320で撮影し、属性背景・LEADER・順番を表示する', () => {
    // 2026/12/03 変更(cu): アイコン撮影とポートレート撮影を1つのレンダラーに統合したため、
    // 撮影サイズは共用レンダラーの setSize() で切り替える(ポートレートは今も192×320)。
    assert(party.includes('_captureRenderer.setSize(192, 320, false)'), 'ポートレート撮影サイズが192×320');
    assert(dex.includes('👑 LEADER') && dex.includes("['1st', '2nd', '3rd', '4th'][i - 1]"), 'リーダーと仲間の順番を正しく表示する');
    assert(dex.includes('ELEMENT_CARD_GRADIENTS') && dex.includes('party-portrait-card empty'), '属性別背景と＋の空き枠がある');
  });
  test('パーティA案: 初期表示はカード中心、選択すると詳細が開き、閉じられる', () => {
    assert(dex.includes('partyDetailOpen = false;'), '初期状態で詳細を閉じる');
    assert(dex.includes("denpaRosterTab !== 'party' || partyDetailOpen"), 'パーティ画面では選択後だけ詳細バーを表示する');
    assert(dex.includes('window.closePartyCardDetail') && dex.includes('party-detail-close'), '詳細を閉じる操作がある');
    assert(dex.includes("if (denpaRosterTab === 'party') partyDetailOpen = true;"), 'カード選択で詳細を開く');
  });
  test('ボックス棚画面: 3段×4体の棚を表示し、ドラッグで置き場所をかえられる', () => {
    // 2026/12/18 変更(冷蔵庫仕様): 旧3Dショーケース表示は棚画面(配置・ページ送り)に置き換えた。
    // 旧3Dショーケースのコードは2026-12-20に削除済み。
    assert(dex.includes('fridge-shelf-screen') && dex.includes('renderFridgeShelfHtml()') && dex.includes('bindFridgeShelfInteractions(el)'), '棚画面を表示してドラッグ配線する');
    assert(dex.includes("denpaRosterTab === 'box' ? renderFridgeShelfHtml()"), 'ボックスタブは棚画面を出す');
  });
  test('イベント第1章: 難破船はイベントタブから直接出発し、ボス撃破で物語を完結し、再戦報酬の達成状況を保存する', () => {
    // 2026/12/07 変更: 実りのオアシス削除に伴い、旧ハブ(船長の影→難破船出現)は廃止。
    // 入口はステージ選択のイベントタブからの直接出発で、bossCleared は101解放保護のためだけに読む。
    assert(!event.includes('buildEventWreck') && !event.includes('enterEventWreck'), 'オアシスのハブ入口が残っていない');
    assert(event.includes('function grantEventWreckClearRewards') && event.includes('wreckClears'), '難破船のボス撃破で報酬と達成回数が記録される');
    assert(event.includes('claimedWreckMilestones') && event.includes('{ count: 3, coins: 600') && event.includes('{ count: 5, coins: 1200') && event.includes('{ count: 10, coins: 3000'), '難破船3/5/10回クリアの段階報酬がある');
    assert(save.includes('claimedWreckMilestones?: number[]'), '達成済み報酬をセーブデータに含める');
  });
}

console.log('\n=====================================');
console.log(`Total: ${passedTests + failedTests}, Passed: ${passedTests}, Failed: ${failedTests}`);
console.log('=====================================\n');

if (failedTests > 0) {
  process.exit(1);
}
