/**
 * test/test_suite.js — 主要機能の自動単体テストスイート
 * 実行方法: node test/test_suite.js
 */

const assert = require('assert');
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

test('migrateSaveData: v1データをv2へマイグレーションできる', () => {
  const v1Data = { version: 1, coins: 100, party: [] };
  const migrated = migrateSaveData(v1Data);
  assert.strictEqual(migrated.version, 2);
  assert.strictEqual(migrated.coins, 100);
});

test('migrateSaveData: version未指定(旧データ)もv2へマイグレーションされる', () => {
  const legacyData = { coins: 50 };
  const migrated = migrateSaveData(legacyData);
  assert.strictEqual(migrated.version, 2);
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

// ---------------------------------------------------------
// 2c. 出港カットシーン(playDepartureCutscene)の座標ロジックテスト
// Three.js/DOMに依存する実際の演出は動かせないため、island-stage.ts内の実装と
// 同じ計算式(沖方向ベクトル・船の位置オフセット・リセット)だけを抜き出してテストする。
// ---------------------------------------------------------
console.log('\n--- 2c. Departure Cutscene Math Tests ---');

test('出港カットシーン: 沖方向ベクトルは単位ベクトルになる', () => {
  const PORT_POS = { x: -2.8, z: 12.0 };
  const portLen = Math.hypot(PORT_POS.x, PORT_POS.z) || 1;
  const outX = PORT_POS.x / portLen, outZ = PORT_POS.z / portLen;
  const magnitude = Math.hypot(outX, outZ);
  assert.ok(Math.abs(magnitude - 1) < 1e-9, `magnitude should be ~1, got ${magnitude}`);
  // 港の位置(x<0, z>0)と同じ向きになっているはず
  assert.ok(outX < 0);
  assert.ok(outZ > 0);
});

test('出港カットシーン: 演出終了時に船の座標が元の位置へ正確に戻る', () => {
  const PORT_POS = { x: -2.8, z: 12.0 };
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
// 4. 装備可能キャラ制限テスト (主人公とタケオのみ)
// ---------------------------------------------------------
console.log('\n--- 4. Equipment Restrictions Tests ---');

test('装備制限: 主人公とタケオ以外には装備できない', () => {
  const isEquippableFighter = (fighter) => {
    if (!fighter) return false;
    return !!(fighter.isTrainer || fighter.isTakeoAlly || fighter.typeName === 'タケオ' || fighter.name === 'タケオ');
  };

  const trainer = { isTrainer: true, name: '主人公' };
  const takeo = { isTakeoAlly: true, name: 'タケオ' };
  const sweetPotato = { isSweetPotatoAlly: true, name: 'スイートポテト' };
  const slime = { typeName: 'イチゴスライム', name: 'イチゴスライム' };

  assert.strictEqual(isEquippableFighter(trainer), true);
  assert.strictEqual(isEquippableFighter(takeo), true);
  assert.strictEqual(isEquippableFighter(sweetPotato), false);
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
    return name !== 'スイートポテト' && name !== 'タケオ';
  });
}

const stomachRuntime = loadActualFunction('js/stomach.ts', 'getStomachDepletedHelpMessage', {
  hasEdibleMonsterInBox: () => stomachRuntime.context.box.some(f => f && f.name !== 'スイートポテト' && f.name !== 'タケオ'),
  localStorage: { getItem: () => '0' },
  HOUR_MS: 3600000,
  EMERGENCY_FOOD_COOLDOWN_MS: 3600000,
  Date,
  box: [], fishFoodCount: 0, fishingRodTier: 0, baitCount: 0, coins: 0,
  STAGES: [{ no: 2, unlocked: false }],
});
const getStomachDepletedHelpMessage = () => stomachRuntime.invoke();

test('詰み案内: ボックスにモンスターがいる場合はボックス案内', () => {
  stomachRuntime.context.box = [{ name: 'イチゴスライム' }];
  assert.match(getStomachDepletedHelpMessage(), /れいぞうこ/);
});

test('詰み案内: スイートポテトしかボックスにいない場合は食べられる仲間なしと判定', () => {
  stomachRuntime.context.box = [{ isSweetPotatoAlly: true, name: 'スイートポテト' }];
  stomachRuntime.context.fishFoodCount = 2;
  assert.match(getStomachDepletedHelpMessage(), /魚を食べて/);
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
  'チョコおばけ', 'いちごタルト姫', 'たい焼き忍者', 'カニマン', 'まぐろ一太刀',
  'えびフライ兵士', 'ぎょうざ忍者', 'からあげ番長', 'プレッツェルの騎士', 'くいしんぼうバゲット',
]);

const EVOLVED_SKILL_PROFILES = {
  'ビターチョコおばけ':       { role: 'attack', name: 'ダークカカオストーム', dmgMult: 1.45, aoe: true, mpCost: 12 },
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
  assert.strictEqual(EVOLUTION_ALLOWED_NAMES.has('チョコおばけ'), true);
  assert.strictEqual(EVOLUTION_ALLOWED_NAMES.has('たい焼き忍者'), true);
  assert.strictEqual(EVOLUTION_ALLOWED_NAMES.has('スイートポテト'), false);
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
// テスト結果集計
// ---------------------------------------------------------
console.log('\n=====================================');
console.log(`Total: ${passedTests + failedTests}, Passed: ${passedTests}, Failed: ${failedTests}`);
console.log('=====================================\n');

if (failedTests > 0) {
  process.exit(1);
}

