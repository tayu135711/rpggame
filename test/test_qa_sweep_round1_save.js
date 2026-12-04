// 全体バグ検査・第1周(B: セーブ・ロード系)のテスト
// 対象: js/save.ts / js/party.ts(resolveMpForLevel) / js/freshness.ts(表示ガード)
// 検査した不具合:
//   B1 savedAt の NaN でオフライン劣化が NaN になる(防御)
//   B2 オフライン劣化が割引シールの劣化倍率(2.5倍)を無視していた
//   B3 ムキムキマン挑戦中にオートセーブすると空のパーティが保存される
//   B4 薬の補償が投げると loadGame() が例外で死ぬ / 補償の保存がブロックされる
//   B5 仲間・トレーナーの負の最大HP/攻撃・レア度999・レベル99999 が通る
//   B6 resolveMpForLevel の NaN が MP を NaN にする
//   B7 ロード時の数値バリデーション漏れ(通貨・魚・つりざお・クイズ・図鑑ボーナス・
//      消費アイテム・ログインボーナス日数・捕獲回数・Set の中身・デコ)
//   B8 isMukimukiAlly フラグが保存されずリロードで消える
//   B9 SaveData 型に brokenCrackedWalls / stage12SolvedRooms が無かった
// 回帰確認: S1(壊れたセーブで島に入らない・セーブをブロック)・S2(検証と全体 try/catch)・
//   S4(数値チェック)・S5(スタミナ)・S10(緊急食クールダウン)・S11(deleteSave)・A-6(劣化倍率)
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
let passed = 0, failed = 0;
function check(label, cond, detail) {
  if (cond) { passed++; console.log('  [PASS] ' + label); }
  else { failed++; console.log('  [FAIL] ' + label + (detail ? ' (' + detail + ')' : '')); }
}
function read(rel) { return fs.readFileSync(path.join(root, rel), 'utf8'); }
function stripTypes(file, code) { return transformSync(path.join(root, file), code).code; }
function extractFunction(text, signature) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) return null;
  let end = start;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i] === '}') { end = i; break; }
  }
  return lines.slice(start, end + 1).join('\n');
}
function runJsIn(ctx, file, code, ret) {
  const js = stripTypes(file, code);
  return vm.runInContext('(function(){\n' + js + '\n;return (' + ret + ');\n})()', ctx);
}

const saveSrc = read('js/save.ts');
const partySrc = read('js/party.ts');
const freshnessSrc = read('js/freshness.ts');
const mainSrc = read('js/main.ts');
const packageJson = read('package.json');

(async () => {
// ---------- B6: resolveMpForLevel の NaN ----------
console.log('--- B6: MP復元の NaN 対策 ---');
{
  const mpMaxSrc = extractFunction(partySrc, 'function mpMaxForLevel(');
  const resolveSrc = extractFunction(partySrc, 'function resolveMpForLevel(');
  check('mpMaxForLevel / resolveMpForLevel が抜き出せる', !!mpMaxSrc && !!resolveSrc);
  if (mpMaxSrc && resolveSrc) {
    const run = (mp, maxMp, level) => {
      const ctx = {
        console, Date, MAX_LEVEL: 100, SKILL_MP_MAX: 30,
        calcMaxMp: (lv) => 30 + Math.floor((Math.max(1, lv) - 1) * 1.5),
      };
      vm.createContext(ctx);
      const code = mpMaxSrc + '\n' + resolveSrc;
      const fn = runJsIn(ctx, 'js/party.ts', code, 'resolveMpForLevel');
      return fn(mp, maxMp, level);
    };
    const nan = run(NaN, NaN, 5);
    check('MP・最大MPが NaN でも有限な値に落ちる', nan && Number.isFinite(nan.mp) && Number.isFinite(nan.maxMp) && nan.mp >= 0 && nan.mp <= nan.maxMp);
    const neg = run(-10, 30, 1);
    check('負の現在MPは 0 になる', neg && neg.mp === 0 && neg.maxMp === 30);
    const over = run(999, 30, 1);
    check('最大MPを超える現在MPは最大MPに収まる', over && over.mp === 30 && over.maxMp === 30);
    const negMax = run(10, -5, 5);
    check('負の最大MPはレベル相当の最大MPに落ちる', negMax && negMax.maxMp === 36 && negMax.mp <= negMax.maxMp);
    const hugeLevel = run(500, 40, 99999);
    check('レベル99999でも最大MPは Lv100 相当に収まる', hugeLevel && hugeLevel.maxMp === 178 && Number.isFinite(hugeLevel.mp));
  }
  check('save.ts のフォールバック側も NaN を通さない', saveSrc.includes('numOr(data.maxMp, mpFallback)') && saveSrc.includes('numOr(data.trainer.maxMp, trainerMpFallback)'));
}

// ---------- B5/B8: deserializeMonster の範囲チェックとフラグ保存 ----------
console.log('--- B5/B8: 仲間復元の範囲チェック ---');
{
  const numOrSrc = extractFunction(saveSrc, 'function numOr(');
  const mpMaxSrc = extractFunction(partySrc, 'function mpMaxForLevel(');
  const resolveSrc = extractFunction(partySrc, 'function resolveMpForLevel(');
  const serCommonSrc = extractFunction(saveSrc, 'function serializeFighterCommon(');
  const serSrc = extractFunction(saveSrc, 'function serializeMonster(');
  const deSrc = extractFunction(saveSrc, 'function deserializeMonster(');
  check('deserializeMonster が抜き出せる', !!deSrc);
  if (numOrSrc && mpMaxSrc && resolveSrc && deSrc) {
    const run = (data) => {
      const ctx = {
        console, Date, MAX_LEVEL: 100, SKILL_MP_MAX: 30,
        ENEMY_TYPES: [
          { name: 'テスト', baseHp: 50, atk: 10, color: 1, element: 'fire' },
          { name: 'ムキムキマン', baseHp: 100, atk: 20, color: 2, element: 'fire' },
        ],
        calcMaxMp: (lv) => 30 + Math.floor((Math.max(1, lv) - 1) * 1.5),
        buildTrainerModel() { return {}; },
        buildTakeoNPC() { return {}; },
        buildSweetPotatoNPC() { return {}; },
      };
      vm.createContext(ctx);
      const code = numOrSrc + '\n' + mpMaxSrc + '\n' + resolveSrc + '\n' + deSrc;
      const fn = runJsIn(ctx, 'js/save.ts', code, 'deserializeMonster');
      return fn(data, () => null);
    };
    const broken = run({ typeName: 'テスト', hp: 10, maxHp: -5, atk: -2, level: 99999, exp: 0, rarity: 999, mp: NaN, maxMp: NaN });
    check('負の最大HPは 1 に、HPは 0〜最大HP に収まる', broken && broken.maxHp === 1 && broken.hp === 1);
    check('負の攻撃は 0 になる', broken && broken.atk === 0);
    check('レア度999は 5 に、レベル99999は 100 に収まる', broken && broken.rarity === 5 && broken.level === 100);
    check('MP・最大MPの NaN は有限な値に落ちる', broken && Number.isFinite(broken.mp) && Number.isFinite(broken.maxMp) && broken.mp >= 0 && broken.mp <= broken.maxMp);
    const negDecay = run({ typeName: 'テスト', hp: 10, maxHp: 50, atk: 10, level: 1, exp: 0, rarity: 1, mp: 10, maxMp: 30, freshnessDecayMult: -1 });
    check('劣化倍率の負数は 0 に収まる', negDecay && negDecay.freshnessDecayMult === 0);
    const hugeDecay = run({ typeName: 'テスト', hp: 10, maxHp: 50, atk: 10, level: 1, exp: 0, rarity: 1, mp: 10, maxMp: 30, freshnessDecayMult: 1e9 });
    check('劣化倍率の巨大値は 10 に収まる', hugeDecay && hugeDecay.freshnessDecayMult === 10);
    const normalDecay = run({ typeName: 'テスト', hp: 10, maxHp: 50, atk: 10, level: 1, exp: 0, rarity: 1, mp: 10, maxMp: 30, freshnessDecayMult: 2.5 });
    check('劣化倍率 2.5 はそのまま残る(A-6 回帰)', normalDecay && normalDecay.freshnessDecayMult === 2.5);
  }
  if (serCommonSrc && serSrc && deSrc && numOrSrc && mpMaxSrc && resolveSrc) {
    const runRoundTrip = (f) => {
      const ctx = {
        console, Date, MAX_LEVEL: 100, SKILL_MP_MAX: 30, f,
        ENEMY_TYPES: [{ name: 'ムキムキマン', baseHp: 100, atk: 20, color: 2, element: 'fire' }],
        calcMaxMp: (lv) => 30 + Math.floor((Math.max(1, lv) - 1) * 1.5),
        equipIdOf: (x) => (x ? x.id : null),
        buildTrainerModel() { return {}; },
        buildTakeoNPC() { return {}; },
        buildSweetPotatoNPC() { return {}; },
      };
      vm.createContext(ctx);
      const code = numOrSrc + '\n' + mpMaxSrc + '\n' + resolveSrc + '\n' + serCommonSrc + '\n' + serSrc + '\n' + deSrc;
      const saved = runJsIn(ctx, 'js/save.ts', code, 'serializeMonster(f)');
      ctx.saved = saved;
      const restored = runJsIn(ctx, 'js/save.ts', code, 'deserializeMonster(saved, () => null)');
      return { saved, restored };
    };
    const f = {
      name: 'ムキムキマン', isTrainer: false, isMukimukiAlly: true, element: 'fire',
      level: 5, exp: 0, hp: 100, maxHp: 100, atk: 20, rarity: 3, mp: 30, maxMp: 30,
      equips: { 頭: null, 服: null, 足: null },
      freshnessElapsedMs: 0, freshnessDecayMult: 1,
      typeRef: { name: 'ムキムキマン', color: 2, element: 'fire' },
    };
    const { saved, restored } = runRoundTrip(f);
    check('ムキムキマン加入フラグが保存される', saved && saved.isMukimukiAlly === true);
    check('ムキムキマン加入フラグが復元される', restored && restored.isMukimukiAlly === true);
  } else {
    check('serialize/deserialize の抜き出し', false);
  }
}

// ---------- B1/B2/B3/B4/B7: loadGame の統合テスト ----------
console.log('--- loadGame 統合テスト ---');
{
  const SAVE_KEY = 'capture_rpg_save_v1';
  function makeLocalStorage() {
    const m = new Map();
    return {
      getItem(k) { return m.has(k) ? m.get(k) : null; },
      setItem(k, v) { m.set(k, String(v)); },
      removeItem(k) { m.delete(k); },
    };
  }
  function makeCtx() {
    const localStorage = makeLocalStorage();
    const ctx = {
      console, Date, localStorage,
      window: { addEventListener() {} },
      document: { getElementById: () => null },
      showToast() {},
      updateCurrencyUI() {},
      updatePartyPanel() {},
      SAVE_KEY, SAVE_VERSION: 3,
      SKILL_MP_MAX: 30, MAX_PARTY: 3, MAX_LEVEL: 100, MAX_STAMINA: 3,
      OFFLINE_DECAY_CAP_MS: 30 * 60 * 1000, FRIDGE_DECAY_MULT: 0.1,
      NUTRIENT_IDS: ['protein', 'carb', 'fat', 'vitamin', 'mineral'], NUTRIENT_BUFFER_MAX: 3,
      LOGIN_BONUS_REWARDS: [{}, {}, {}, {}, {}, {}, {}],
      ENEMY_TYPES: [
        { name: 'テスト', baseHp: 50, atk: 10, color: 1, element: 'fire' },
        { name: 'ムキムキマン', baseHp: 100, atk: 20, color: 2, element: 'fire' },
      ],
      TRAINER: {
        name: 'あなた', appearance: 'short', gender: 'boy', skin: 'e', color: 1,
        hp: 50, maxHp: 50, atk: 9, isTrainer: true, element: 'light',
        skillProfile: { role: 'attack', name: 'ゆうきの一撃', dmgMult: 1.3, mpCost: 8, effectElement: 'light', motion: 'slash', desc: '' },
        level: 1, exp: 0, rarity: 1, equips: { 頭: null, 服: null, 足: null }, mp: 30, maxMp: 30,
      },
      party: [], box: [], fieldPartyModels: [],
      playerEquipInventory: [],
      STAGES: [{ no: 1, unlocked: true }, { no: 2, unlocked: false }, { no: 3, unlocked: false }],
      openedChestIds: new Set(), pressedSwitchIds: new Set(),
      brokenCrackedWalls: new Set(), stage12SolvedRooms: new Set(),
      storyItems: new Set(), storyFlags: {},
      stamina: 3, lastStaminaTick: Date.now(), pendingFoodPoisons: [],
      fishCount: 0, fishFoodCount: 0,
      loginBonusLastDate: '', loginBonusClaimedDays: 0, loginBonusDismissedDate: '',
      emergencyFoodLastAt: 0,
      fishInventory: {}, nutrientBuffer: [], eatenBonus: { atk: 0, hp: 0, spd: 0, mp: 0 },
      fishStock: [], fishLastTickAt: Date.now(),
      takeoAffinity: 0, takeoRecruited: false,
      fishingRodTier: 0, baitCount: 0,
      dailyQuizCount: 0, dailyQuizResetAt: Date.now(), dailyQuizDayKey: '',
      discoveredMonsters: new Set(), caughtMonsters: new Set(), seenEvolvedMonsters: new Set(),
      discoveredWeaknesses: new Set(), eatenMonsters: new Set(), caughtCounts: {},
      clearedCorridors: new Set(), exStageState: [], EX_STAGES: [{}, {}],
      consumables: { potion: 4, revive: 2, catchInsurance: 0, mpPotion: 2, potionM: 0, potionL: 0, potionMax: 0, reviveM: 0, reviveMax: 0, expBoostBattles: 0, sweetScent: 0 },
      decorationInventory: {}, placedDecorations: {}, freeDecorations: [], placedDecorationRotations: {},
      islandExpansionLevel: 0,
      dexClaimedMilestones: new Set(), dexHpBonus: 0, dexAtkBonus: 0,
      dexSpeedBonusMult: 1, dexExpBonusMult: 1, dexCoinBonusMult: 1,
      coins: 0, diamonds: 0, stageProofs: 0,
      calcMaxMp: (lv) => 30 + Math.floor((Math.max(1, lv) - 1) * 1.5),
      isFreshnessTarget: (f) => !!f && !!f.typeRef && f.typeRef.name === 'テスト',
      getEquipPartDisplayName: () => 'ぼうし',
      repairEquipNameRepeat: (name) => name,
      LEGACY_BODY_EQUIP_SUFFIX: 'xxx',
      EQUIP_PART_NAMES: { 頭: '頭', 服: '服', 足: '足' },
      buildTrainerModel() { return {}; },
      regenStamina() {}, updateStaminaUI() {},
    };
    vm.createContext(ctx);
    vm.runInContext(stripTypes('js/save.ts', saveSrc), ctx);
    return { ctx, localStorage };
  }
  const runIn = (ctx, code) => vm.runInContext(code, ctx);
  function baseSave(overrides) {
    const now = Date.now();
    return Object.assign({
      version: 3, savedAt: now, coins: 100, diamonds: 5, stageProofs: 2,
      trainer: { appearance: 'short', gender: 'boy', skin: 'e', hp: 50, maxHp: 50, atk: 9, level: 1, exp: 0, rarity: 1, mp: 30, maxMp: 30, equips: { 頭: null, 服: null, 足: null } },
      party: [], box: [], equipInventory: [],
      stages: [{ no: 1, unlocked: true }, { no: 2, unlocked: true }],
      openedChests: [], pressedSwitches: [], brokenCrackedWalls: [], stage12SolvedRooms: [],
      storyItems: [], storyFlags: {}, stamina: 3, lastStaminaTick: now, pendingFoodPoisons: [],
      fishCount: 3, fishFoodCount: 3, loginBonusLastDate: '', loginBonusClaimedDays: 0,
      loginBonusDismissedDate: '', emergencyFoodLastAt: 0,
      fishInventory: {}, nutrientBuffer: [], eatenBonus: { atk: 0, hp: 0, spd: 0, mp: 0 },
      fishStock: [], takeoAffinity: 0, takeoRecruited: false,
      fishingRodTier: 1, baitCount: 5, dailyQuizCount: 0, dailyQuizResetAt: now, dailyQuizDayKey: '',
      discoveredMonsters: [], caughtMonsters: [], seenEvolvedMonsters: [],
      discoveredWeaknesses: [], eatenMonsters: [], caughtCounts: {},
      clearedCorridors: [], exStageState: [],
      consumables: { potion: 4, revive: 2, catchInsurance: 0, mpPotion: 2, potionM: 0, potionL: 0, potionMax: 0, reviveM: 0, reviveMax: 0, expBoostBattles: 0, sweetScent: 0 },
      decorationInventory: {}, placedDecorations: {}, freeDecorations: [], placedDecorationRotations: {},
      islandExpansionLevel: 0, potionCompensationGranted: true,
      dexClaimedMilestones: [], dexHpBonus: 0, dexAtkBonus: 0,
      dexSpeedBonusMult: 1, dexExpBonusMult: 1, dexCoinBonusMult: 1,
    }, overrides || {});
  }
  function loadRaw(ctx, localStorage, raw) {
    localStorage.setItem(SAVE_KEY, raw);
    return runIn(ctx, 'loadGame(false)');
  }
  function loadObj(ctx, localStorage, obj) {
    return loadRaw(ctx, localStorage, JSON.stringify(obj));
  }

  // T1: ふつうのセーブが読める
  {
    const { ctx, localStorage } = makeCtx();
    const ok = loadObj(ctx, localStorage, baseSave());
    check('ふつうのセーブが読める', ok === true && ctx.coins === 100 && ctx.diamonds === 5);
    check('ステージ解放が復元される', ctx.STAGES[1].unlocked === true && ctx.STAGES[2].unlocked === false);
  }

  // T2: 壊れた数値(1e999=Infinity・負数・文字列)が 0 や既定値に落ちる
  {
    const { ctx, localStorage } = makeCtx();
    const raw = '{"version":3,"savedAt":' + Date.now() + ',"coins":1e999,"diamonds":-5,"stageProofs":"3",'
      + '"trainer":{"appearance":"short","gender":"boy","skin":"e","hp":50,"maxHp":-10,"atk":-5,"level":99999,"exp":0,"rarity":999,"mp":1e999,"maxMp":1e999,"equips":{"頭":null,"服":null,"足":null}},'
      + '"party":[],"box":[],"equipInventory":[],"stages":[],"fishCount":1e999,"fishFoodCount":1e999,'
      + '"loginBonusClaimedDays":999,"fishingRodTier":99,"baitCount":-2,"dailyQuizCount":1e999,"dailyQuizResetAt":1e999,'
      + '"takeoAffinity":1e999,"dexHpBonus":1e999,"dexAtkBonus":-3,"dexSpeedBonusMult":0,"dexExpBonusMult":-2,"dexCoinBonusMult":1e999,'
      + '"consumables":{"potion":1e999,"revive":-1,"catchInsurance":0,"mpPotion":2,"potionM":-3,"potionL":0,"potionMax":0,"reviveM":0,"reviveMax":0,"expBoostBattles":0,"sweetScent":0},'
      + '"potionCompensationGranted":true}';
    const ok = loadRaw(ctx, localStorage, raw);
    check('壊れた数値のセーブでもロードが成功する', ok === true);
    check('通貨の Infinity・負数・文字列は 0 になる', ctx.coins === 0 && ctx.diamonds === 0 && ctx.stageProofs === 0);
    check('トレーナーの負の最大HP・攻撃・レア度999・レベル99999が範囲に収まる',
      ctx.TRAINER.maxHp === 1 && ctx.TRAINER.hp === 1 && ctx.TRAINER.atk === 0 && ctx.TRAINER.rarity === 5 && ctx.TRAINER.level === 100);
    check('トレーナーの MP・最大MP の Infinity は有限な値に落ちる',
      Number.isFinite(ctx.TRAINER.mp) && Number.isFinite(ctx.TRAINER.maxMp) && ctx.TRAINER.mp >= 0 && ctx.TRAINER.mp <= ctx.TRAINER.maxMp);
    check('魚の数・好感度・つりざお・えさ・クイズ回数が範囲に収まる',
      ctx.fishCount === 0 && ctx.fishFoodCount === 0 && ctx.takeoAffinity === 0
      && ctx.fishingRodTier === 3 && ctx.baitCount === 0 && ctx.dailyQuizCount === 0);
    check('クイズのリセット時刻の Infinity は現在時刻に落ちる', Number.isFinite(ctx.dailyQuizResetAt));
    check('ログインボーナス日数999は 7 に収まる', ctx.loginBonusClaimedDays === 7);
    check('図鑑ボーナスの Infinity・負数・0倍率は既定値に落ちる',
      ctx.dexHpBonus === 0 && ctx.dexAtkBonus === 0 && ctx.dexSpeedBonusMult === 1 && ctx.dexExpBonusMult === 1 && ctx.dexCoinBonusMult === 1);
    check('消費アイテムの Infinity・負数は既定値・0に落ちる',
      ctx.consumables.potion === 4 && ctx.consumables.revive === 0 && ctx.consumables.potionM === 0);
  }

  // T3: 壊れた要素が混ざってもロード全体は失敗しない
  {
    const { ctx, localStorage } = makeCtx();
    const good = { typeName: 'テスト', hp: 50, maxHp: 50, atk: 10, level: 1, exp: 0, rarity: 1, mp: 30, maxMp: 30, evolved: false, freshnessElapsedMs: 0, equips: { 頭: null, 服: null, 足: null } };
    const save = baseSave({
      party: [null, 'x', { typeName: '知らない種族', hp: 1, maxHp: 1, atk: 1, level: 1, exp: 0, rarity: 1, mp: 1, maxMp: 1, evolved: false, freshnessElapsedMs: 0, equips: { 頭: null, 服: null, 足: null } }, good],
      box: [null, good],
      equipInventory: [null, { name: 'id無し' }, { id: 1, name: 'テストぼうし', part: '頭', rarity: 1, hpBonus: 5, atkBonus: 0 }],
      stages: [null, { no: '2' }, { no: 2, unlocked: true }],
    });
    const ok = loadObj(ctx, localStorage, save);
    check('壊れた要素が混ざってもロードが成功する', ok === true);
    check('壊れたパーティ要素は読み飛ばされ、有効な仲間だけ残る', ctx.party.length === 1 && ctx.party[0].typeRef.name === 'テスト');
    check('壊れたボックス要素は読み飛ばされる', ctx.box.length === 1);
    check('壊れた装備要素は読み飛ばされ、有効な装備だけ残る', ctx.playerEquipInventory.length === 1 && ctx.playerEquipInventory[0].id === 1);
    check('壊れたステージ要素は読み飛ばされ、有効な解放だけ反映される', ctx.STAGES[1].unlocked === true);
  }

  // T4: Set の中身の検証(文字列の "10" は数値の 10 にならない)
  {
    const { ctx, localStorage } = makeCtx();
    const save = baseSave({
      dexClaimedMilestones: ['10', 20, null, 30],
      clearedCorridors: ['3', 5, null],
      caughtCounts: { 'テスト': '3', 'カニマン': 2, 'マイナス': -1 },
      discoveredMonsters: ['テスト', 123, null],
      openedChests: ['chest1', 456],
      storyFlags: 'こわれた',
    });
    const ok = loadObj(ctx, localStorage, save);
    check('Set の検証があってもロードが成功する', ok === true);
    check('マイルストーンは数値だけ残る(文字列の "10" は has(10) にならない)',
      ctx.dexClaimedMilestones.has(20) && ctx.dexClaimedMilestones.has(30) && !ctx.dexClaimedMilestones.has(10));
    check('回廊クリアは数値だけ残る', ctx.clearedCorridors.has(5) && !ctx.clearedCorridors.has(3));
    check('捕獲回数の文字列 "3" は消え、数値だけ残る(文字列結合 "31" にならない)',
      ctx.caughtCounts['カニマン'] === 2 && !('テスト' in ctx.caughtCounts) && !('マイナス' in ctx.caughtCounts));
    check('図鑑・宝箱の Set には文字列だけ残る', ctx.discoveredMonsters.has('テスト') && !ctx.discoveredMonsters.has(123) && ctx.openedChestIds.has('chest1') && !ctx.openedChestIds.has(456));
    check('storyFlags の文字列は空オブジェクトに落ちる', ctx.storyFlags && typeof ctx.storyFlags === 'object' && !Array.isArray(ctx.storyFlags));
  }

  // T5: オフライン劣化に割引シールの倍率が掛かる(B2)・savedAt の防御(B1)
  {
    const { ctx, localStorage } = makeCtx();
    const tenMinAgo = Date.now() - 10 * 60 * 1000;
    const mon = { typeName: 'テスト', hp: 50, maxHp: 50, atk: 10, level: 1, exp: 0, rarity: 1, mp: 30, maxMp: 30, evolved: false, freshnessElapsedMs: 0, freshnessDecayMult: 2.5, equips: { 頭: null, 服: null, 足: null } };
    const save = baseSave({ savedAt: tenMinAgo, party: [Object.assign({}, mon)], box: [Object.assign({}, mon)] });
    const ok = loadObj(ctx, localStorage, save);
    const partyElapsed = ctx.party[0].freshnessElapsedMs;
    const boxElapsed = ctx.box[0].freshnessElapsedMs;
    check('オフライン劣化でパーティの仲間に 2.5倍 が掛かる(10分→25分)',
      ok === true && Math.abs(partyElapsed - 25 * 60 * 1000) < 120 * 1000, 'elapsed=' + partyElapsed);
    check('オフライン劣化でボックスの仲間に 2.5倍×冷蔵庫0.1倍 が掛かる(10分→2.5分)',
      Math.abs(boxElapsed - 2.5 * 60 * 1000) < 60 * 1000, 'elapsed=' + boxElapsed);
  }
  {
    const { ctx, localStorage } = makeCtx();
    const mon = { typeName: 'テスト', hp: 50, maxHp: 50, atk: 10, level: 1, exp: 0, rarity: 1, mp: 30, maxMp: 30, evolved: false, freshnessElapsedMs: 1000, freshnessDecayMult: 1, equips: { 頭: null, 服: null, 足: null } };
    const raw = JSON.stringify(baseSave({ party: [mon] })).replace(/"savedAt":\d+/, '"savedAt":"こわれた"');
    const ok = loadRaw(ctx, localStorage, raw);
    check('savedAt が文字列でも劣化が NaN にならずロードが成功する',
      ok === true && Number.isFinite(ctx.party[0].freshnessElapsedMs) && ctx.party[0].freshnessElapsedMs === 1000);
  }

  // T6: S1 回帰(壊れたセーブで島に入らない・セーブをブロックする)
  {
    const { ctx, localStorage } = makeCtx();
    localStorage.setItem(SAVE_KEY, '{こわれたJSON');
    const loaded = runIn(ctx, 'loadGame(false)');
    check('壊れたJSONは loadGame が false を返す', loaded === false);
    const savedWhileFailed = runIn(ctx, 'saveGame(false)');
    check('読み込み失敗中は saveGame が false を返す(上書き防止)', savedWhileFailed === false);
    const ok = loadObj(ctx, localStorage, baseSave());
    check('その後の正しいセーブは読める', ok === true);
    const savedAfter = runIn(ctx, 'saveGame(false)');
    check('読み込み成功後はセーブが書ける', savedAfter === true);
  }
  check('タイトル画面の「つづきから」は失敗時に島に入らず復元を案内する(S1)',
    mainSrc.includes('if (!loaded)') && mainSrc.includes('tryRestoreSaveBackup') && mainSrc.includes('return;'));

  // T7: B3 ムキムキマン挑戦中はセーブしない
  {
    const { ctx, localStorage } = makeCtx();
    loadObj(ctx, localStorage, baseSave());
    runIn(ctx, 'saveGame(false)');
    const before = localStorage.getItem(SAVE_KEY);
    ctx.isMukimukimanChallengeActive = () => true;
    const blocked = runIn(ctx, 'saveGame(false)');
    check('挑戦中は saveGame が false を返す', blocked === false);
    check('挑戦中のセーブで中身が変わらない', localStorage.getItem(SAVE_KEY) === before);
    ctx.isMukimukimanChallengeActive = () => false;
    const allowed = runIn(ctx, 'saveGame(false)');
    check('挑戦が終わればセーブが書ける', allowed === true);
  }

  // T8: B4 補償が投げてもロードは成功する / 補償の保存がブロックされない
  {
    const { ctx, localStorage } = makeCtx();
    ctx.window.grantFestivalStampPotionCompensation = () => { throw new Error('boom'); };
    const ok = loadObj(ctx, localStorage, baseSave({ potionCompensationGranted: false }));
    check('補償が投げても loadGame は true を返す', ok === true);
  }
  {
    const { ctx, localStorage } = makeCtx();
    localStorage.setItem(SAVE_KEY, '{こわれたJSON');
    runIn(ctx, 'loadGame(false)');
    const ok = loadObj(ctx, localStorage, baseSave({ potionCompensationGranted: false }));
    const persisted = JSON.parse(localStorage.getItem(SAVE_KEY));
    check('前の失敗のあとのロードでも補償フラグが保存される', ok === true && persisted && persisted.potionCompensationGranted === true);
  }

  // T9: 旧セーブ(v1・新項目なし)の移行
  {
    const { ctx, localStorage } = makeCtx();
    const old = {
      version: 1, savedAt: Date.now(), coins: 50, diamonds: 1, stageProofs: 0,
      trainer: { appearance: 'short', gender: 'boy', skin: 'e', hp: 50, maxHp: 50, atk: 9, level: 1, exp: 0, rarity: 1, mp: 30, maxMp: 30, equips: { 頭: null, 服: null, 足: null } },
      party: [], box: [], equipInventory: [], stages: [{ no: 1, unlocked: true }],
      openedChests: [], pressedSwitches: [], storyItems: [], storyFlags: {},
      stamina: 3, lastStaminaTick: Date.now(), pendingFoodPoisons: [],
      fishCount: 2, fishFoodCount: 2, takeoAffinity: 0, takeoRecruited: false,
      fishingRodTier: 0, baitCount: 0, dailyQuizCount: 0, dailyQuizResetAt: Date.now(),
      discoveredMonsters: [], caughtMonsters: [], seenEvolvedMonsters: [],
      discoveredWeaknesses: [], eatenMonsters: [], caughtCounts: {}, clearedCorridors: [],
      exStageState: [],
      consumables: { potion: 3, revive: 1, catchInsurance: 0, mpPotion: 2 },
      decorationInventory: {}, placedDecorations: {},
      dexClaimedMilestones: [], dexHpBonus: 0, dexAtkBonus: 0,
      dexSpeedBonusMult: 1, dexExpBonusMult: 1, dexCoinBonusMult: 1,
    };
    const ok = loadObj(ctx, localStorage, old);
    check('v1の旧セーブが読める', ok === true && ctx.coins === 50);
    check('旧セーブの新項目は既定値になる(島拡張0・ログインボーナス0日・壁と部屋は空)',
      ctx.islandExpansionLevel === 0 && ctx.loginBonusClaimedDays === 0
      && ctx.brokenCrackedWalls.size === 0 && ctx.stage12SolvedRooms.size === 0);
    check('旧セーブの魚は fishFoodCount=fishCount で移行する', ctx.fishFoodCount === 2);
  }

  // T10: ムキムキマン加入フラグのセーブ→ロード往復(B8)
  {
    const { ctx, localStorage } = makeCtx();
    const mon = { typeName: 'ムキムキマン', hp: 100, maxHp: 100, atk: 20, level: 5, exp: 0, rarity: 3, mp: 30, maxMp: 30, evolved: false, freshnessElapsedMs: 0, isMukimukiAlly: true, equips: { 頭: null, 服: null, 足: null } };
    const ok = loadObj(ctx, localStorage, baseSave({ party: [mon] }));
    check('ムキムキマンがロードできる', ok === true && ctx.party.length === 1);
    runIn(ctx, 'saveGame(false)');
    const persisted = JSON.parse(localStorage.getItem(SAVE_KEY));
    check('セーブし直しても加入フラグが残る', persisted && persisted.party && persisted.party[0] && persisted.party[0].isMukimukiAlly === true);
    const ok2 = loadObj(ctx, localStorage, persisted);
    check('セーブし直したデータからも加入フラグが復元される', ok2 === true && ctx.party[0].isMukimukiAlly === true);
  }

  // T11: S10 回帰(緊急食クールダウンの移行)・S11 回帰(deleteSave)
  {
    const { ctx, localStorage } = makeCtx();
    const t = Date.now() - 1000;
    const ok = loadObj(ctx, localStorage, baseSave({ emergencyFoodLastAt: t }));
    check('緊急食クールダウンが復元される(S10)', ok === true && ctx.emergencyFoodLastAt === t);
    runIn(ctx, 'saveGame(false)');
    runIn(ctx, 'deleteSave()');
    check('deleteSave で本体・バックアップ・保存時刻が消える(S11)',
      localStorage.getItem(SAVE_KEY) === null && localStorage.getItem(SAVE_KEY + '_backup') === null && localStorage.getItem(SAVE_KEY + '_savedAt') === null);
  }
}

// ---------- B1(表示側): 期限表示の NaN ガード ----------
console.log('--- 期限表示の NaN ガード ---');
{
  const fnSrc = extractFunction(freshnessSrc, 'function formatDeadlineDuration(');
  check('formatDeadlineDuration が抜き出せる', !!fnSrc);
  if (fnSrc) {
    const ctx = { console, Date, MINUTE_MS: 60000 };
    vm.createContext(ctx);
    const fn = runJsIn(ctx, 'js/freshness.ts', fnSrc, 'formatDeadlineDuration');
    check('NaN は「0分」になる', fn(NaN) === '0分');
    check('Infinity は「0分」になる', fn(Infinity) === '0分');
    check('90分は「1時間30分」になる', fn(90 * 60000) === '1時間30分');
  }
}

// ---------- S2 回帰: 検証と全体 try/catch ----------
console.log('--- S2 回帰 ---');
{
  const fnSrc = extractFunction(saveSrc, 'function isValidSaveData(');
  check('isValidSaveData が抜き出せる', !!fnSrc);
  if (fnSrc) {
    const ctx = { console, Date };
    vm.createContext(ctx);
    const fn = runJsIn(ctx, 'js/save.ts', fnSrc, 'isValidSaveData');
    check('null・配列・バージョン文字列・party文字列を弾く',
      fn(null) === false && fn([]) === false && fn({ version: '3' }) === false && fn({ party: 'x' }) === false);
    check('ふつうのセーブは通る', fn({ version: 3, trainer: {}, party: [] }) === true);
  }
  check('loadGame に全体の try/catch がある', /セーブデータの適用に失敗しました/.test(saveSrc));
}

// ---------- package.json: 新規テストが npm test に入っている ----------
console.log('--- テスト配線 ---');
{
  check('npm test のチェーンに test_qa_sweep_round1_save.js がある',
    packageJson.includes('node test/test_qa_sweep_round1_save.js'));
}

console.log(`\n全体バグ検査・第1周(B: セーブ・ロード系)のテスト: ${passed}件 合格 / ${failed}件 不合格`);
if (failed > 0) process.exit(1);
})();
