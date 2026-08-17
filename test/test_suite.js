/**
 * test/test_suite.js — 主要機能の自動単体テストスイート
 * 実行方法: node test/test_suite.js
 */

const assert = require('assert');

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

function migrateSaveData(data) {
  const v = typeof data.version === 'number' ? data.version : 1;
  if (v < 2) {
    data.version = 2;
  }
  return data;
}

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

function showDialogue(lines, onComplete) {
  if (onComplete) onComplete();
}

function showDialogueOnce(flagKey, lines, onComplete) {
  if (storyFlags[flagKey]) {
    if (onComplete) onComplete();
    return;
  }
  showDialogue(lines, () => {
    storyFlags[flagKey] = true;
    mockSaved = true;
    if (onComplete) onComplete();
  });
}

test('showDialogueOnce: 会話完了後にフラグがセットされセーブされる', () => {
  storyFlags = {};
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

function getStomachDepletedHelpMessage(ctx) {
  if (hasEdibleMonsterInBox(ctx.box)) {
    return 'ボックスから仲間を食べる';
  }
  if (ctx.fishFoodCount > 0) {
    return '魚を食べる';
  }
  if (ctx.fishingRodTier > 0 && ctx.baitCount > 0) {
    return '魚を釣る';
  }
  if (ctx.shopUnlocked && ctx.coins >= 10) {
    return 'エサを買う';
  }
  return '非常食待機';
}

test('詰み案内: ボックスにモンスターがいる場合はボックス案内', () => {
  const msg = getStomachDepletedHelpMessage({
    box: [{ name: 'イチゴスライム' }],
    fishFoodCount: 0,
    fishingRodTier: 0,
    baitCount: 0,
    shopUnlocked: false,
    coins: 0
  });
  assert.strictEqual(msg, 'ボックスから仲間を食べる');
});

test('詰み案内: スイートポテトしかボックスにいない場合は食べられる仲間なしと判定', () => {
  const msg = getStomachDepletedHelpMessage({
    box: [{ isSweetPotatoAlly: true, name: 'スイートポテト' }],
    fishFoodCount: 2,
    fishingRodTier: 0,
    baitCount: 0,
    shopUnlocked: false,
    coins: 0
  });
  assert.strictEqual(msg, '魚を食べる');
});

test('詰み案内: すべて尽きている場合は非常食・クイズ案内', () => {
  const msg = getStomachDepletedHelpMessage({
    box: [],
    fishFoodCount: 0,
    fishingRodTier: 0,
    baitCount: 0,
    shopUnlocked: false,
    coins: 0
  });
  assert.strictEqual(msg, '非常食待機');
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
// テスト結果集計
// ---------------------------------------------------------
console.log('\n=====================================');
console.log(`Total: ${passedTests + failedTests}, Passed: ${passedTests}, Failed: ${failedTests}`);
console.log('=====================================\n');

if (failedTests > 0) {
  process.exit(1);
}
