/*
  セーブ最終点検(2026/12/14)候補1・2の回帰テスト
  候補1: 同じページで「タイトルに戻る」→「はじめから」(deleteSave)しても
         前回の進行(パーティ/ボックス/レベル/ステージ解放/宝箱/装備/図鑑等)が
         メモリに残り、最初のオートセーブで新しい冒険として保存される。
  候補2: 複数タブ同時起動で、古いタブの離脱時オートセーブ(beforeunload→saveGame)が
         別タブで進めた新しいセーブを上書きする。「はじめから」で消したセーブも復活する。
  実行方法: node test/test_save_reset_multitab.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const saveTs = fs.readFileSync(path.join(root, 'js/save.ts'), 'utf8');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

function extractFunction(src, name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('function not found: ' + name);
  const paren = src.indexOf('(', start);
  let pDepth = 0, closeParen = -1;
  for (let i = paren; i < src.length; i++) {
    if (src[i] === '(') pDepth++;
    else if (src[i] === ')') { pDepth--; if (pDepth === 0) { closeParen = i; break; } }
  }
  for (let brace = closeParen + 1; brace < src.length; brace++) {
    if (src[brace] !== '{') continue;
    let depth = 0, end = -1;
    for (let i = brace; i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') { depth--; if (depth === 0) { end = i; break; } }
    }
    if (end < 0) continue;
    const slice = src.slice(start, end + 1);
    try {
      const code = transformSync('extract.ts', slice);
      if (!code.errors.length && code.code.includes('function ' + name)) return slice;
    } catch (e) { /* 次の候補へ */ }
  }
  throw new Error('body not found: ' + name);
}

function runIn(sandbox, code) {
  vm.createContext(sandbox);
  const js = transformSync('extract.ts', code).code;
  vm.runInContext(js, sandbox);
}

console.log('=== 候補1: はじめから(deleteSave)で前回の進行が残らない ===');
{
  const store = { 'kuutabi-save': 'OLD', 'kuutabi-save_backup': 'OLD_B', 'kuutabi-save_savedAt': '1' };
  const restored = [];
  const sandbox = {
    console,
    SAVE_KEY: 'kuutabi-save',
    MAX_STAMINA: 100,
    SKILL_MP_MAX: 30,
    saveLoadFailed: false,
    saveLoadFailedFutureVersion: false,
    preservedUnknownSaveFields: { futureField: 1 },
    festivalFruitsConverted: true,
    festivalFruitConversionCoins: 50,
    lookoutRemovalRefundCoins: 120,
    potionCompensationGranted: false,
    coins: 9999, diamonds: 88, stageProofs: 7,
    TRAINER: {
      name: '旧プレイヤー', appearance: 'ribbon', gender: 'girl', skin: 'a',
      form: 'slime', formColor: 3, color: 0x123456, hp: 5, maxHp: 500, atk: 99,
      isTrainer: true, element: 'light', level: 60, exp: 12345, rarity: 5,
      equips: { '頭': { id: 1 }, '服': { id: 2 }, '足': { id: 3 } }, mp: 1, maxMp: 200,
      _iconUrl: 'old-icon', _portraitUrl: 'old-portrait',
    },
    party: [{ name: '旧仲間', level: 50 }],
    box: [{ name: '旧ボックス仲間' }, { name: '旧ボックス仲間2' }],
    fieldPartyModels: [{}, {}],
    playerEquipInventory: [{ id: 1 }, { id: 2 }],
    signatureEquipInventory: [{ id: 9, key: 'x' }],
    signatureEquipObtained: new Set(['旧専用装備']),
    STAGES: [{ no: 1, unlocked: true }, { no: 2, unlocked: true }, { no: 16, unlocked: true }],
    exStageState: [{ unlocked: true, cleared: true }],
    openedChestIds: new Set(['chest-1', 'stage-cleared:16']),
    pressedSwitchIds: new Set(['sw-1']),
    brokenCrackedWalls: new Set(['wall-1']),
    stage12SolvedRooms: new Set(['room-1']),
    storyItems: new Set(['item-1']),
    storyFlags: { seenOpening: true, bossBalance20261211: true },
    claimedPresentIds: new Set(['present-1']),
    claimedArenaRewardMilestones: new Set([10]),
    stamina: 3, lastStaminaTick: 1,
    pendingFoodPoisons: [{ severityKey: 'x', delayRemaining: 2 }],
    fishCount: 12, fishFoodCount: 9,
    fishInventory: { 'アジ': 5 },
    nutrientBuffer: ['protein'],
    eatenBonus: { atk: 10, hp: 30, spd: 5, mp: 20 },
    fishStock: [{ name: 'アジ', ageMs: 1000 }],
    takeoAffinity: 99, takeoRecruited: true,
    fishingRodTier: 3, baitCount: 44,
    loginBonusLastDate: '2026-12-14', loginBonusClaimedDays: 5,
    loginBonusCyclesCompleted: 2, loginBonusDismissedDate: '2026-12-14',
    dailyQuizCount: 3, dailyQuizDayKey: '2026-12-14',
    discoveredMonsters: new Set(['旧種']),
    caughtMonsters: new Set(['旧種']),
    seenEvolvedMonsters: new Set(['旧進化']),
    discoveredWeaknesses: new Set(['旧弱点']),
    eatenMonsters: new Set(['旧食事']),
    caughtCounts: { '旧種': 9 },
    loreMaxLevels: { '旧種': 99 },
    loreBossDefeatCounts: { '旧ボス': 3 },
    clearedCorridors: new Set([1, 2]),
    seenShopAssortmentTier: 4,
    consumables: { potion: 99, revive: 99, catchInsurance: 9, mpPotion: 99, potionM: 9, potionL: 9, potionMax: 9, reviveM: 9, reviveMax: 9, expBoostBattles: 9, sweetScent: 9, premiumBait: 9, expBoostGoldBattles: 9, catchInsuranceGold: 9 },
    decorationInventory: { bench: 3, trophy: 1 },
    placedDecorations: { slot1: 'bench' },
    freeDecorations: [{ id: 'f1', itemKey: 'bench', x: 1, z: 2, rotation: 0 }],
    placedDecorationRotations: { slot1: 1.5 },
    islandExpansionLevel: 3,
    dexClaimedMilestones: new Set([10, 20]),
    dexHpBonus: 30, dexAtkBonus: 10, dexSpeedBonusMult: 1.5,
    dexExpBonusMult: 2, dexCoinBonusMult: 2, dexCompletedAt: '2026-12-01',
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; },
    },
    updateCurrencyUI: () => {},
    updateSaveMeta: () => {},
    scene: { remove: () => {} },
  };
  sandbox.window = sandbox;
  for (const fn of ['restoreCookingSaveState', 'restoreCompostSaveState', 'restoreFieldSaveState',
    'restoreSailingSaveState', 'restoreBossRushSaveState', 'restoreInfiniteSaveState',
    'restoreFieldBattleSaveState', 'restoreEventGardenSaveState',
    'restoreIslandMovableDecorationSaveState', 'discardPendingRecruits',
    'resetDecorationBonusApplied']) {
    sandbox[fn] = (arg) => restored.push([fn, arg]);
  }
  runIn(sandbox, extractFunction(saveTs, 'deleteSave'));
  vm.runInContext('deleteSave()', sandbox);

  check('パーティが空になる', sandbox.party.length === 0, `party=${sandbox.party.length}`);
  check('ボックスが空になる', sandbox.box.length === 0, `box=${sandbox.box.length}`);
  check('フィールド追従モデルが消える', sandbox.fieldPartyModels.length === 0);
  check('主人公がLv1・初期ステータスへ戻る',
    sandbox.TRAINER.level === 1 && sandbox.TRAINER.exp === 0
    && sandbox.TRAINER.maxHp === 50 && sandbox.TRAINER.hp === 50 && sandbox.TRAINER.atk === 9,
    `level=${sandbox.TRAINER.level} maxHp=${sandbox.TRAINER.maxHp} atk=${sandbox.TRAINER.atk}`);
  check('主人公のすがた・装備が初期へ戻る(未解放形態を持ち越さない)',
    sandbox.TRAINER.form === 'human'
    && sandbox.TRAINER.equips['頭'] === null && sandbox.TRAINER.equips['服'] === null && sandbox.TRAINER.equips['足'] === null,
    `form=${sandbox.TRAINER.form}`);
  check('ステージ解放が1だけに戻る',
    sandbox.STAGES[0].unlocked === true && sandbox.STAGES[1].unlocked === false && sandbox.STAGES[2].unlocked === false);
  check('EXステージが未解放・未クリアに戻る',
    sandbox.exStageState[0].unlocked === false && sandbox.exStageState[0].cleared === false);
  check('開封済み宝箱・スイッチ・壁・部屋・物語アイテムが消える',
    sandbox.openedChestIds.size === 0 && sandbox.pressedSwitchIds.size === 0
    && sandbox.brokenCrackedWalls.size === 0 && sandbox.stage12SolvedRooms.size === 0
    && sandbox.storyItems.size === 0);
  check('装備・専用装備が消える',
    sandbox.playerEquipInventory.length === 0 && sandbox.signatureEquipInventory.length === 0
    && sandbox.signatureEquipObtained.size === 0);
  check('通貨・証が0に戻る', sandbox.coins === 0 && sandbox.diamonds === 0 && sandbox.stageProofs === 0);
  check('消費アイテムが初期値に戻る',
    sandbox.consumables.potion === 4 && sandbox.consumables.revive === 2
    && sandbox.consumables.mpPotion === 2 && sandbox.consumables.potionMax === 0
    && sandbox.consumables.catchInsuranceGold === 0 && sandbox.seenShopAssortmentTier === 0);
  check('図鑑・捕獲・ボス撃破記録が消える',
    sandbox.discoveredMonsters.size === 0 && sandbox.caughtMonsters.size === 0
    && sandbox.seenEvolvedMonsters.size === 0 && sandbox.discoveredWeaknesses.size === 0
    && sandbox.eatenMonsters.size === 0 && Object.keys(sandbox.caughtCounts).length === 0
    && Object.keys(sandbox.loreMaxLevels).length === 0
    && Object.keys(sandbox.loreBossDefeatCounts).length === 0
    && sandbox.clearedCorridors.size === 0);
  check('魚・栄養・食べた強化・タケオ・釣りが初期へ戻る',
    sandbox.fishCount === 0 && sandbox.fishFoodCount === 0
    && Object.keys(sandbox.fishInventory).length === 0 && sandbox.fishStock.length === 0
    && sandbox.nutrientBuffer.length === 0
    && sandbox.eatenBonus.atk === 0 && sandbox.eatenBonus.hp === 0
    && sandbox.takeoAffinity === 0 && sandbox.takeoRecruited === false
    && sandbox.fishingRodTier === 0 && sandbox.baitCount === 0);
  check('スタミナ・食中毒キューが初期へ戻る',
    sandbox.stamina === 100 && sandbox.pendingFoodPoisons.length === 0);
  check('家具・島拡張が初期へ戻る',
    sandbox.decorationInventory.bench === 0 && sandbox.decorationInventory.trophy === 0
    && Object.keys(sandbox.placedDecorations).length === 0
    && sandbox.freeDecorations.length === 0
    && Object.keys(sandbox.placedDecorationRotations).length === 0
    && sandbox.islandExpansionLevel === 0);
  check('ストーリーフラグが消える(移行済み印だけ残る)',
    sandbox.storyFlags.seenOpening === undefined && sandbox.storyFlags.bossBalance20261211 === true,
    JSON.stringify(sandbox.storyFlags));
  check('サブ状態(料理/たい肥/畑/船/ボスラッシュ/無限/フィールド戦闘/イベント/可動家具)が初期化される',
    ['restoreCookingSaveState', 'restoreCompostSaveState', 'restoreFieldSaveState',
     'restoreSailingSaveState', 'restoreBossRushSaveState', 'restoreInfiniteSaveState',
     'restoreFieldBattleSaveState', 'restoreEventGardenSaveState',
     'restoreIslandMovableDecorationSaveState']
      .every((fn) => restored.some(([n, arg]) => n === fn && arg && Object.keys(arg).length === 0)),
    restored.map(([n]) => n).join(','));
  check('セーブ本体・バックアップ・保存時刻が消える',
    !('kuutabi-save' in store) && !('kuutabi-save_backup' in store) && !('kuutabi-save_savedAt' in store));
  check('未知項目を持ち越さない',
    Object.keys(sandbox.preservedUnknownSaveFields).length === 0);
  // 意図的に残すもの: プレゼント付与済み・ログインボーナス・日替わりクイズは
  // 「はじめから」の繰り返しで再取得できないよう残す(進行ではなく取得記録)。
  check('プレゼント付与済み・ログインボーナス・クイズ回数は残る(再取得防止)',
    sandbox.claimedPresentIds.has('present-1') && sandbox.loginBonusClaimedDays === 5
    && sandbox.dailyQuizCount === 3);
  check('見た目選択が終わるまで保存が抑制される(選択中に閉じても復活しない)',
    sandbox.__kuutabiSuppressSaveUntilNewGameStarts === true);
  check('複数タブ判定の基準が「セーブ無し」になる',
    sandbox.__kuutabiLastKnownSaveData === null);
}

console.log('=== 候補2: 別タブで更新されたセーブを古いタブが上書きしない ===');
function makeSaveSandbox(store, baseline) {
  const sandbox = {
    console,
    SAVE_KEY: 'kuutabi-save',
    saveLoadFailed: false,
    buildSaveData: () => ({ version: 7, coins: 1, savedAt: 9999, updatedAt: 9999 }),
    updateSaveMeta: () => {},
    showToast: (m) => { sandbox.__toasts.push(m); },
    __toasts: [],
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; },
    },
  };
  sandbox.window = sandbox;
  sandbox.__kuutabiSaveStateLoaded = true;
  if (baseline !== undefined) sandbox.__kuutabiLastKnownSaveData = baseline;
  // saveGame 本体と、その補助関数(実在すれば)を一緒に読み込む
  let code = '';
  for (const fn of ['saveDataSubstantivelyEqual', 'saveGame']) {
    try { code += extractFunction(saveTs, fn) + '\n'; } catch (e) { /* 補助が無い版でも再現できるように */ }
  }
  runIn(sandbox, code);
  return sandbox;
}
{
  // このタブが読み込んだ時点のセーブ
  const loaded = JSON.stringify({ version: 7, coins: 100, savedAt: 1000, updatedAt: 1000 });
  // 別タブが進めて保存したセーブ
  const newer = JSON.stringify({ version: 7, coins: 5000, savedAt: 2000, updatedAt: 2000 });
  const store = { 'kuutabi-save': newer };
  const sandbox = makeSaveSandbox(store, loaded);
  const ok = vm.runInContext('saveGame(false)', sandbox);
  check('別タブの新しい進行を古いタブのオートセーブが上書きしない',
    ok === false && store['kuutabi-save'] === newer,
    `ok=${ok} stored=${store['kuutabi-save']}`);
  check('上書きを止めた理由が知らされる(無言で消えない)',
    sandbox.__toasts.length > 0, JSON.stringify(sandbox.__toasts));
}
{
  // 別タブで「はじめから」してセーブが消えた(まだ新しいセーブは無い)
  const loaded = JSON.stringify({ version: 7, coins: 100, savedAt: 1000, updatedAt: 1000 });
  const store = {};
  const sandbox = makeSaveSandbox(store, loaded);
  const ok = vm.runInContext('saveGame(false)', sandbox);
  check('別タブで消したセーブを古いタブが復活させない',
    ok === false && !('kuutabi-save' in store),
    `ok=${ok} stored=${store['kuutabi-save']}`);
}
{
  // 別タブが「はじめから」して新しい冒険を保存した
  const loaded = JSON.stringify({ version: 7, coins: 100, savedAt: 1000, updatedAt: 1000 });
  const fresh = JSON.stringify({ version: 7, coins: 0, savedAt: 3000, updatedAt: 3000 });
  const store = { 'kuutabi-save': fresh };
  const sandbox = makeSaveSandbox(store, loaded);
  const ok = vm.runInContext('saveGame(false)', sandbox);
  check('別タブの新しい冒険を古いタブが上書きしない',
    ok === false && store['kuutabi-save'] === fresh);
}
{
  // 自分のタブで読み込んだセーブのままなら通常どおり保存できる
  const loaded = JSON.stringify({ version: 7, coins: 100, savedAt: 1000, updatedAt: 1000 });
  const store = { 'kuutabi-save': loaded };
  const sandbox = makeSaveSandbox(store, loaded);
  const ok = vm.runInContext('saveGame(false)', sandbox);
  check('自分のタブのセーブは通常どおり保存できる',
    ok === true && JSON.parse(store['kuutabi-save']).coins === 1);
  // 続けて2回目の保存もできる(基準が自分の書き込みへ更新される)
  sandbox.buildSaveData = () => ({ version: 7, coins: 2, savedAt: 10000, updatedAt: 10000 });
  const ok2 = vm.runInContext('saveGame(false)', sandbox);
  check('自分の書き込みのあとも続けて保存できる',
    ok2 === true && JSON.parse(store['kuutabi-save']).coins === 2);
}
{
  // 別タブが同じ内容を保存し直しただけ(保存時刻・魚の傷み・鮮度だけ違う)なら止めない
  const loaded = JSON.stringify({
    version: 7, coins: 100, savedAt: 1000, updatedAt: 1000, lastStaminaTick: 1000,
    fishStock: [{ name: 'アジ', ageMs: 100, cold: false }],
    party: [{ typeName: 'x', freshnessElapsedMs: 100 }],
  });
  const resaved = JSON.stringify({
    version: 7, coins: 100, savedAt: 2000, updatedAt: 2000, lastStaminaTick: 2000,
    fishStock: [{ name: 'アジ', ageMs: 99999, cold: false }],
    party: [{ typeName: 'x', freshnessElapsedMs: 99999 }],
  });
  const store = { 'kuutabi-save': resaved };
  const sandbox = makeSaveSandbox(store, loaded);
  const ok = vm.runInContext('saveGame(false)', sandbox);
  check('保存時刻・時間経過だけの差では保存を止めない',
    ok === true && JSON.parse(store['kuutabi-save']).coins === 1,
    `ok=${ok}`);
}
{
  // セーブが無い状態から始めたタブ(基準=null)は通常どおり保存できる
  const store = {};
  const sandbox = makeSaveSandbox(store, null);
  const ok = vm.runInContext('saveGame(false)', sandbox);
  check('セーブ無しから始めたタブは保存できる', ok === true && 'kuutabi-save' in store);
}
{
  // 「はじめから」の見た目選択中(抑制中)は離脱時オートセーブでも書かない
  const store = {};
  const sandbox = makeSaveSandbox(store, null);
  sandbox.__kuutabiSuppressSaveUntilNewGameStarts = true;
  const ok = vm.runInContext('saveGame(false)', sandbox);
  check('見た目選択中は保存されず、セーブ無しのままになる',
    ok === false && !('kuutabi-save' in store));
}

console.log(`\n結果: ${passed} passed / ${failed} failed`);
process.exit(failed ? 1 : 0);
