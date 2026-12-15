// セーブデータの互換性・堅牢性の総点検テスト(2026/12/04 追加)
// 対象: js/save.ts(loadGame / deserializeMonster / saveGame / restoreSaveContent /
//       tryRestoreSaveBackup / deleteSave)と js/island-stage.ts の reconcile 群。
// 過去の主要な時点のセーブ形式を再現したフィクスチャを通しで読み込み、
//   (a) エラーなく読める (b) データが欠落・化けしない (c) 再保存で情報が失われない
// ことを確認する。今後の変更で旧セーブが壊れたら落ちる回帰テスト。
//
// 検証する旧形式:
//   F1 改名前セーブ(2026/12/02時点): 旧名(チョコおばけ/ホールケーキ王/黒蜜の記憶喰らい/
//      怒りのホールケーキ王=EX捕獲個体)を含む仲間・図鑑・捕獲記録
//   F2 ステージ17追加前セーブ: stages に 17 が無く、stage-cleared:16 の記録だけがある
//   F3 試練公開前セーブ(フラグOFF時代): ステージ11が旧ルールで解放済み・EX状態なし
//   F4 バージョン無し・最小セーブ(最古形式): 新項目がほぼ全部欠けている
//   F5 フィールド欠落・型違い: trainer欠落 / stages型違い / party型違い(検証で弾く)
//   F6 破損時の復旧: 本体破損+バックアップ正常 / 復元ガード / 両方破損→新規開始可能
//   F7 保存の原子性: 本体書き込みが途中で失敗しても旧データとバックアップが残る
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

const saveSrc = read('js/save.ts');
const islandStageSrc = read('js/island-stage.ts');
const enemyTypesSrc = read('js/models-enemy-types.ts');
const configSrc = read('js/config.ts');
const packageJson = read('package.json');

const SAVE_KEY = 'capture_rpg_save_v1';

// ---------- フィクスチャの前提(現行コードに実在する名前で固定する) ----------
console.log('--- 前提: 現行の種族名・EX名が実在する ---');
{
  check('現行 ENEMY_TYPES に チョコドロップ / バースデーケーキ王 / ダークモンブラン がいる',
    enemyTypesSrc.includes("name: 'チョコドロップ'") && enemyTypesSrc.includes("name: 'バースデーケーキ王'") && enemyTypesSrc.includes("name: 'ダークモンブラン'"));
  check('現行 EX_STAGES に 怒りのバースデーケーキ王 がいる', configSrc.includes("'怒りのバースデーケーキ王'"));
}

// ---------- loadGame 用のモック環境(round1 save テストと同じ作り) ----------
function makeLocalStorage(seed) {
  const m = new Map(Object.entries(seed || {}));
  return {
    getItem(k) { return m.has(k) ? m.get(k) : null; },
    setItem(k, v) { m.set(k, String(v)); },
    removeItem(k) { m.delete(k); },
    _map: m,
  };
}
function makeCtx(localStorage) {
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
    // 現行の実名に合わせた種族表(ステータスは実物どおりの代表値)
    ENEMY_TYPES: [
      { name: 'チョコドロップ', baseHp: 32, atk: 5, color: 1, element: 'dark', evolvedName: 'ビターチョコドロップ' },
      { name: 'バースデーケーキ王', baseHp: 70, atk: 11, color: 2, element: 'light', evolvedName: 'バースデーケーキ大王' },
      { name: 'ダークモンブラン', baseHp: 480, atk: 39, color: 3, element: 'dark', evolvedName: '真夜中のダークモンブラン' },
      { name: 'カニマン', baseHp: 56, atk: 8, color: 4, element: 'water', evolvedName: 'ケガ二マン' },
    ],
    TRAINER: {
      name: 'あなた', appearance: 'short', gender: 'boy', skin: 'e', color: 1,
      hp: 50, maxHp: 50, atk: 9, isTrainer: true, element: 'light',
      skillProfile: { role: 'attack', name: 'ゆうきの一撃', dmgMult: 1.3, mpCost: 8, effectElement: 'light', motion: 'slash', desc: '' },
      level: 1, exp: 0, rarity: 1, equips: { 頭: null, 服: null, 足: null }, mp: 30, maxMp: 30,
    },
    party: [], box: [], fieldPartyModels: [],
    playerEquipInventory: [],
    STAGES: Array.from({ length: 17 }, (_, i) => ({ no: i + 1, unlocked: i === 0 })),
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
    clearedCorridors: new Set(), exStageState: [], EX_STAGES: Array.from({ length: 9 }, () => ({})),
    consumables: { potion: 4, revive: 2, catchInsurance: 0, mpPotion: 2, potionM: 0, potionL: 0, potionMax: 0, reviveM: 0, reviveMax: 0, expBoostBattles: 0, sweetScent: 0 },
    decorationInventory: {}, placedDecorations: {}, freeDecorations: [], placedDecorationRotations: {},
    islandExpansionLevel: 0,
    dexClaimedMilestones: new Set(), dexHpBonus: 0, dexAtkBonus: 0,
    dexSpeedBonusMult: 1, dexExpBonusMult: 1, dexCoinBonusMult: 1,
    coins: 0, diamonds: 0, stageProofs: 0,
    calcMaxMp: (lv) => 30 + Math.floor((Math.max(1, lv) - 1) * 1.5),
    isFreshnessTarget: () => false,
    getEquipPartDisplayName: () => 'ぼうし',
    repairEquipNameRepeat: (name) => name,
    LEGACY_BODY_EQUIP_SUFFIX: 'xxx',
    EQUIP_PART_NAMES: { 頭: '頭', 服: '服', 足: '足' },
    buildTrainerModel() { return {}; },
    regenStamina() {}, updateStaminaUI() {},
  };
  vm.createContext(ctx);
  vm.runInContext(stripTypes('js/save.ts', saveSrc), ctx);
  return ctx;
}
const runIn = (ctx, code) => vm.runInContext(code, ctx);
function mon(typeName, extra) {
  return Object.assign({
    typeName, hp: 40, maxHp: 40, atk: 8, level: 3, exp: 0, rarity: 2,
    mp: 30, maxMp: 30, evolved: false, freshnessElapsedMs: 0,
    equips: { 頭: null, 服: null, 足: null },
  }, extra || {});
}
function baseSave(overrides) {
  const now = Date.now();
  return Object.assign({
    version: 3, savedAt: now, coins: 100, diamonds: 5, stageProofs: 2,
    trainer: { appearance: 'short', gender: 'boy', skin: 'e', hp: 50, maxHp: 50, atk: 9, level: 1, exp: 0, rarity: 1, mp: 30, maxMp: 30, equips: { 頭: null, 服: null, 足: null } },
    party: [], box: [], equipInventory: [],
    stages: [{ no: 1, unlocked: true }],
    openedChests: [], pressedSwitches: [], brokenCrackedWalls: [], stage12SolvedRooms: [],
    storyItems: [], storyFlags: {}, stamina: 3, lastStaminaTick: now, pendingFoodPoisons: [],
    fishCount: 0, fishFoodCount: 0, loginBonusLastDate: '', loginBonusClaimedDays: 0,
    loginBonusDismissedDate: '', emergencyFoodLastAt: 0,
    fishInventory: {}, nutrientBuffer: [], eatenBonus: { atk: 0, hp: 0, spd: 0, mp: 0 },
    fishStock: [], takeoAffinity: 0, takeoRecruited: false,
    fishingRodTier: 0, baitCount: 0, dailyQuizCount: 0, dailyQuizResetAt: now, dailyQuizDayKey: '',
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
function loadObj(ctx, localStorage, obj) {
  localStorage.setItem(SAVE_KEY, JSON.stringify(obj));
  return runIn(ctx, 'loadGame(false)');
}

// ---------- F1: 改名前セーブ(2026/12/02時点の名前を含む) ----------
console.log('--- F1: 改名前セーブの移行 ---');
{
  const localStorage = makeLocalStorage();
  const ctx = makeCtx(localStorage);
  const oldSave = baseSave({
    coins: 777, diamonds: 3,
    party: [
      mon('チョコおばけ', { hp: 30, maxHp: 32 }),
      mon('ホールケーキ王', { hp: 70, maxHp: 70 }),
      mon('黒蜜の記憶喰らい', { hp: 200, maxHp: 420 }),
    ],
    box: [
      // EXボスとして捕獲された個体は typeName が「怒りの〜」で保存される(祭壇・ラッシュ共通)
      mon('怒りのホールケーキ王', { hp: 300, maxHp: 686 }),
      // かびた旧名の仲間(moldedFrom も旧名)
      mon('チョコおばけ', { molded: true, moldedFrom: 'チョコおばけ' }),
      // 進化済みの旧名(evolved フラグ + 素の種族名で保存される)
      mon('チョコおばけ', { evolved: true }),
    ],
    discoveredMonsters: ['チョコおばけ', 'ホールケーキ王', '黒蜜の記憶喰らい', '怒りのホールケーキ王', 'カニマン'],
    caughtMonsters: ['チョコおばけ', 'ホールケーキ王', '黒蜜の記憶喰らい'],
    seenEvolvedMonsters: ['チョコおばけ'],
    discoveredWeaknesses: ['黒蜜の記憶喰らい'],
    eatenMonsters: ['ホールケーキ王'],
    caughtCounts: { 'チョコおばけ': 3, 'ホールケーキ王': 1, '黒蜜の記憶喰らい': 2 },
  });
  const ok = loadObj(ctx, localStorage, oldSave);
  check('改名前セーブがエラーなく読める', ok === true);
  check('通貨がそのまま残る', ctx.coins === 777 && ctx.diamonds === 3);
  check('パーティの旧名3体が新名の種族で復元される',
    ctx.party.length === 3
    && ctx.party[0].typeRef.name === 'チョコドロップ'
    && ctx.party[1].typeRef.name === 'バースデーケーキ王'
    && ctx.party[2].typeRef.name === 'ダークモンブラン',
    'party=' + ctx.party.map((f) => f.typeRef && f.typeRef.name).join(','));
  check('EX捕獲個体(怒りのホールケーキ王)が消えずに素の種族で復元される',
    ctx.box.some((f) => f.typeRef && f.typeRef.name === 'バースデーケーキ王'),
    'box=' + ctx.box.map((f) => f.typeRef && f.typeRef.name).join(','));
  check('かびた仲間の moldedFrom が新名に寄る',
    ctx.box.some((f) => f.molded && f.moldedFrom === 'チョコドロップ'));
  check('進化済みの旧名は進化形の表示名になる',
    ctx.box.some((f) => f.evolved && f.name === 'ビターチョコドロップ'));
  check('図鑑の発見記録が新名に寄る(旧名が残らない)',
    ctx.discoveredMonsters.has('チョコドロップ') && ctx.discoveredMonsters.has('バースデーケーキ王')
    && ctx.discoveredMonsters.has('ダークモンブラン') && ctx.discoveredMonsters.has('怒りのバースデーケーキ王')
    && ctx.discoveredMonsters.has('カニマン')
    && !ctx.discoveredMonsters.has('チョコおばけ') && !ctx.discoveredMonsters.has('ホールケーキ王')
    && !ctx.discoveredMonsters.has('黒蜜の記憶喰らい') && !ctx.discoveredMonsters.has('怒りのホールケーキ王'),
    'discovered=' + Array.from(ctx.discoveredMonsters).join(','));
  check('捕獲・進化目撃・弱点・食事の記録も新名に寄る',
    ctx.caughtMonsters.has('ダークモンブラン') && ctx.seenEvolvedMonsters.has('チョコドロップ')
    && ctx.discoveredWeaknesses.has('ダークモンブラン') && ctx.eatenMonsters.has('バースデーケーキ王'));
  check('捕獲回数が新名キーに寄る',
    ctx.caughtCounts['チョコドロップ'] === 3 && ctx.caughtCounts['バースデーケーキ王'] === 1
    && ctx.caughtCounts['ダークモンブラン'] === 2 && !('チョコおばけ' in ctx.caughtCounts));

  // (c) 読み込み後の再保存で情報が失われない(往復)
  const savedOk = runIn(ctx, 'saveGame(false)');
  const persisted = JSON.parse(localStorage.getItem(SAVE_KEY));
  check('再保存できる', savedOk === true && !!persisted);
  check('再保存された仲間の typeName は新名だけになる',
    persisted && persisted.party.every((p) => !['チョコおばけ', 'ホールケーキ王', '黒蜜の記憶喰らい'].includes(p.typeName))
    && persisted.box.every((p) => !['チョコおばけ', 'ホールケーキ王', '黒蜜の記憶喰らい', '怒りのホールケーキ王'].includes(p.typeName)),
    persisted ? 'party=' + persisted.party.map((p) => p.typeName).join(',') + ' box=' + persisted.box.map((p) => p.typeName).join(',') : '');
  const partySize = ctx.party.length, boxSize = ctx.box.length;
  const ok2 = loadObj(ctx, localStorage, persisted);
  check('再保存データを読み直しても仲間の数が減らない',
    ok2 === true && ctx.party.length === partySize && ctx.box.length === boxSize,
    `party ${partySize}->${ctx.party.length}, box ${boxSize}->${ctx.box.length}`);
}

// ---------- F2: ステージ17追加前セーブ + reconcile ----------
console.log('--- F2: ステージ17追加前セーブ ---');
{
  const localStorage = makeLocalStorage();
  const ctx = makeCtx(localStorage);
  // reconcile 群を同じ環境に読み込む(ステージ選択を開くときに走る処理)
  const rec1 = extractFunction(islandStageSrc, 'function reconcileLateStageUnlocks(');
  const rec2 = extractFunction(islandStageSrc, 'function reconcileFeatureFlagUnlocks(');
  check('reconcile 関数が抜き出せる', !!rec1 && !!rec2);
  vm.runInContext(stripTypes('js/island-stage.ts', rec1 + '\n' + rec2), ctx);

  const stagesUpTo16 = Array.from({ length: 16 }, (_, i) => ({ no: i + 1, unlocked: true }));
  const oldSave = baseSave({
    stages: stagesUpTo16, // 17 の項目自体が無い
    openedChests: ['stage-cleared:15', 'stage-cleared:16'],
    stageProofs: 16,
  });
  const ok = loadObj(ctx, localStorage, oldSave);
  check('ステージ17追加前セーブが読める', ok === true);
  check('ロード直後はステージ17が未解放(データに無いため)', ctx.STAGES.find((s) => s.no === 17).unlocked === false);
  runIn(ctx, 'reconcileLateStageUnlocks()');
  check('reconcile で stage-cleared:16 からステージ17が解放される', ctx.STAGES.find((s) => s.no === 17).unlocked === true);
  check('reconcile は何度呼んでも安全', (runIn(ctx, 'reconcileLateStageUnlocks()'), ctx.STAGES.find((s) => s.no === 17).unlocked === true));

  // クリア記録が無いセーブでは解放されない(誤解放しない)
  const localStorage2 = makeLocalStorage();
  const ctx2 = makeCtx(localStorage2);
  vm.runInContext(stripTypes('js/island-stage.ts', rec1 + '\n' + rec2), ctx2);
  loadObj(ctx2, localStorage2, baseSave({ stages: stagesUpTo16, openedChests: [] }));
  runIn(ctx2, 'reconcileLateStageUnlocks()');
  check('クリア記録が無ければステージ17は開かない', ctx2.STAGES.find((s) => s.no === 17).unlocked === false);
}

// ---------- F3: 試練公開前セーブ(フラグOFF時代) ----------
console.log('--- F3: 試練公開前セーブ ---');
{
  const localStorage = makeLocalStorage();
  const ctx = makeCtx(localStorage);
  const rec1 = extractFunction(islandStageSrc, 'function reconcileLateStageUnlocks(');
  const rec2 = extractFunction(islandStageSrc, 'function reconcileFeatureFlagUnlocks(');
  vm.runInContext(stripTypes('js/island-stage.ts', rec1 + '\n' + rec2), ctx);

  // フラグOFF時代は「ステージ10が開いたらステージ11も開く」付け替えで 11 が開き、
  // その状態が stages に保存されている。EX状態の項目は無い(または空)。
  const oldSave = baseSave({
    stages: [{ no: 9, unlocked: true }, { no: 10, unlocked: true }, { no: 11, unlocked: true }],
    exStageState: [],
  });
  delete oldSave.exStageState; // 項目自体が無い形も試す
  const ok = loadObj(ctx, localStorage, oldSave);
  check('試練公開前セーブが読める', ok === true);
  check('旧ルールで開いたステージ11の解放がデータから維持される', ctx.STAGES.find((s) => s.no === 11).unlocked === true);
  check('EX状態は全て未解放・未クリアで初期化される',
    Array.isArray(ctx.exStageState) && ctx.exStageState.length === 9 && ctx.exStageState.every((s) => !s.unlocked && !s.cleared));

  // フラグOFFの付け替え自体の回帰(フラグを戻した環境でも 10→11 が補われる)
  const localStorage2 = makeLocalStorage();
  const ctx2 = makeCtx(localStorage2);
  vm.runInContext(stripTypes('js/island-stage.ts', rec1 + '\n' + rec2), ctx2);
  ctx2.window.FEATURE_FLAGS = { exStages: false };
  loadObj(ctx2, localStorage2, baseSave({ stages: [{ no: 10, unlocked: true }] }));
  runIn(ctx2, 'reconcileFeatureFlagUnlocks()');
  check('フラグOFF時はステージ10解放からステージ11が補われる', ctx2.STAGES.find((s) => s.no === 11).unlocked === true);
  // フラグONでは付け替えは走らない(11 は EX クリアで開く現行ルール)
  const localStorage3 = makeLocalStorage();
  const ctx3 = makeCtx(localStorage3);
  vm.runInContext(stripTypes('js/island-stage.ts', rec1 + '\n' + rec2), ctx3);
  ctx3.window.FEATURE_FLAGS = { exStages: true };
  loadObj(ctx3, localStorage3, baseSave({ stages: [{ no: 10, unlocked: true }] }));
  runIn(ctx3, 'reconcileFeatureFlagUnlocks()');
  check('フラグON時は付け替えでステージ11が開かない', ctx3.STAGES.find((s) => s.no === 11).unlocked === false);
}

// ---------- F4: バージョン無し・最小セーブ(最古形式) ----------
console.log('--- F4: バージョン無し・最小セーブ ---');
{
  const localStorage = makeLocalStorage();
  const ctx = makeCtx(localStorage);
  const ancient = {
    // version フィールド自体が無い(バージョン管理が入る前の形式)
    savedAt: Date.now(),
    coins: 250, diamonds: 1,
    trainer: { hp: 45, maxHp: 50, atk: 9, level: 2, exp: 10, rarity: 1, equips: { 頭: null, 服: null, 足: null } },
    party: [mon('カニマン', { hp: 50, maxHp: 56 })],
    stages: [{ no: 1, unlocked: true }, { no: 2, unlocked: true }],
    openedChests: ['stage1-chest-a'],
    storyFlags: { introSeen: true },
  };
  const ok = loadObj(ctx, localStorage, ancient);
  check('バージョン無しセーブが読める', ok === true);
  check('仲間と通貨と解放が残る',
    ctx.party.length === 1 && ctx.party[0].typeRef.name === 'カニマン' && ctx.coins === 250
    && ctx.STAGES.find((s) => s.no === 2).unlocked === true);
  check('欠けた項目は既定値で補完される(消費アイテム初期値・EX状態・デコ)',
    ctx.consumables.potion === 4 && ctx.consumables.revive === 2
    && ctx.exStageState.length === 9 && Object.keys(ctx.placedDecorations).length === 0);
  const savedOk = runIn(ctx, 'saveGame(false)');
  const persisted = JSON.parse(localStorage.getItem(SAVE_KEY));
  check('再保存で現行バージョン(3)になる', savedOk === true && persisted && persisted.version === 3);
  const ok2 = loadObj(ctx, localStorage, persisted);
  check('再保存データを読み直しても仲間が残る', ok2 === true && ctx.party.length === 1);
}

// ---------- F5: フィールド欠落・型違いへの耐性 ----------
console.log('--- F5: フィールド欠落・型違い ---');
{
  // trainer が丸ごと欠落: 主人公は初期値に戻り、他のデータは読める
  const localStorage = makeLocalStorage();
  const ctx = makeCtx(localStorage);
  const noTrainer = baseSave({ party: [mon('カニマン')], coins: 42 });
  delete noTrainer.trainer;
  const ok = loadObj(ctx, localStorage, noTrainer);
  check('trainer 欠落でもロードできる', ok === true);
  check('trainer は初期値に戻り、仲間と通貨は残る',
    ctx.TRAINER.level === 1 && ctx.TRAINER.maxHp === 50 && ctx.party.length === 1 && ctx.coins === 42);

  // stages が型違い(数値): ロード全体が落ちず、解放は初期状態で補完される
  const localStorage2 = makeLocalStorage();
  const ctx2 = makeCtx(localStorage2);
  const badStages = baseSave({ stages: 42, coins: 55, party: [mon('カニマン')] });
  const ok2 = loadObj(ctx2, localStorage2, badStages);
  check('stages が型違いでもロードできる', ok2 === true);
  check('stages 型違い時はステージ1だけ解放・他データは残る',
    ctx2.STAGES.find((s) => s.no === 1).unlocked === true && ctx2.STAGES.find((s) => s.no === 2).unlocked === false
    && ctx2.coins === 55 && ctx2.party.length === 1);

  // party が型違い: 検証(isValidSaveData)で弾かれ、半端に適用されない
  const localStorage3 = makeLocalStorage();
  const ctx3 = makeCtx(localStorage3);
  localStorage3.setItem(SAVE_KEY, JSON.stringify(baseSave({ party: 'こわれた', coins: 999 })));
  const ok3 = runIn(ctx3, 'loadGame(false)');
  check('party が型違いのセーブは検証で弾かれる', ok3 === false && ctx3.coins === 0);
  const blockedSave = runIn(ctx3, 'saveGame(false)');
  check('弾かれた後はセーブで上書きされない', blockedSave === false);
}

// ---------- F6: 破損時の復旧 ----------
console.log('--- F6: 破損時の復旧 ---');
{
  // 本体が壊れ、バックアップが正常 → 復元で本体がバックアップの内容になる
  const goodBackup = JSON.stringify(baseSave({ coins: 314 }));
  const localStorage = makeLocalStorage({ [SAVE_KEY]: '{壊れたJSON', [SAVE_KEY + '_backup']: goodBackup });
  const ctx = makeCtx(localStorage);
  const loaded = runIn(ctx, 'loadGame(false)');
  check('本体が壊れていると loadGame は false', loaded === false);
  const restored = runIn(ctx, 'tryRestoreSaveBackup()');
  // 2026/12/14: 復元後は移行済みの現行版で保存し直すため、文字列一致ではなく
  // 中身(コインと版数)で確認する
  const restoredSave = JSON.parse(localStorage.getItem(SAVE_KEY));
  check('バックアップ復元が走る', restored === true && restoredSave.coins === 314 && !!restoredSave.trainer && Array.isArray(restoredSave.party));
  const ok = runIn(ctx, 'loadGame(false)');
  check('復元後は読めるようになる', ok === true && ctx.coins === 314);

  // 復元ガード: 壊れた内容での復元は、本体もバックアップも書き換えない(2026/12/04 全面点検の回帰)
  const localStorage2 = makeLocalStorage();
  const ctx2 = makeCtx(localStorage2);
  const goodCurrent = JSON.stringify(baseSave({ coins: 100 }));
  const goodPrev = JSON.stringify(baseSave({ coins: 50 }));
  localStorage2.setItem(SAVE_KEY, goodCurrent);
  localStorage2.setItem(SAVE_KEY + '_backup', goodPrev);
  runIn(ctx2, `restoreSaveContent('{これも壊れたJSON', 'x')`);
  check('壊れた内容の復元では本体・バックアップとも書き換わらない',
    localStorage2.getItem(SAVE_KEY) === goodCurrent && localStorage2.getItem(SAVE_KEY + '_backup') === goodPrev);
  runIn(ctx2, `restoreSaveContent('{"version":"文字列"}', 'x')`);
  check('形の違う内容の復元でも書き換わらない',
    localStorage2.getItem(SAVE_KEY) === goodCurrent && localStorage2.getItem(SAVE_KEY + '_backup') === goodPrev);

  // 両方壊れた場合: タイトルで詰まらず、はじめから(削除→保存)ができる
  const localStorage3 = makeLocalStorage({ [SAVE_KEY]: '{x', [SAVE_KEY + '_backup']: '{y' });
  const ctx3 = makeCtx(localStorage3);
  check('両方壊れていても loadGame は false を返すだけ', runIn(ctx3, 'loadGame(false)') === false);
  runIn(ctx3, 'tryRestoreSaveBackup()');
  check('復元できない場合も本体は壊れたまま保持される(勝手に消さない)', localStorage3.getItem(SAVE_KEY) === '{x');
  runIn(ctx3, 'deleteSave()');
  check('deleteSave で本体・バックアップが消える', runIn(ctx3, 'hasSaveData()') === false);
  // 見た目選択が終わるまでは保存が抑制されるため、選択完了を模して解除する
  runIn(ctx3, 'window.__kuutabiSuppressSaveUntilNewGameStarts = false');
  check('削除後はセーブできる(新規開始が詰まらない)', runIn(ctx3, 'saveGame(false)') === true);
}

// ---------- F7: 保存の原子性 ----------
console.log('--- F7: 保存の原子性 ---');
{
  // 本体への書き込みだけが失敗する storage(容量不足の再現)
  function makeFlakyStorage() {
    const m = new Map();
    return {
      getItem(k) { return m.has(k) ? m.get(k) : null; },
      setItem(k, v) {
        if (k === SAVE_KEY) { const e = new Error('quota'); e.name = 'QuotaExceededError'; e.code = 22; throw e; }
        m.set(k, String(v));
      },
      removeItem(k) { m.delete(k); },
      _map: m,
    };
  }
  const flaky = makeFlakyStorage();
  const previousGood = JSON.stringify(baseSave({ coins: 111 }));
  flaky._map.set(SAVE_KEY, previousGood);
  const ctx = makeCtx(flaky);
  const okLoad = runIn(ctx, 'loadGame(false)');
  check('事前に正常なセーブが読める', okLoad === true && ctx.coins === 111);
  ctx.coins = 222; // 進行が変わった状態で保存を試みる
  const okSave = runIn(ctx, 'saveGame(false)');
  check('本体書き込みの失敗で saveGame は false を返す', okSave === false);
  check('失敗しても本体には旧データが残る', flaky._map.get(SAVE_KEY) === previousGood);
  check('バックアップにも旧データが退避されている', flaky._map.get(SAVE_KEY + '_backup') === previousGood);

  // 正常時: 保存のたびに「直前の本体」がバックアップへ退避される
  const localStorage = makeLocalStorage();
  const ctx2 = makeCtx(localStorage);
  loadObj(ctx2, localStorage, baseSave({ coins: 10 }));
  runIn(ctx2, 'saveGame(false)');
  const firstMain = localStorage.getItem(SAVE_KEY);
  ctx2.coins = 20;
  runIn(ctx2, 'saveGame(false)');
  check('2回目の保存でバックアップが1回目の本体と一致する', localStorage.getItem(SAVE_KEY + '_backup') === firstMain);
  check('本体は最新の内容になっている', JSON.parse(localStorage.getItem(SAVE_KEY)).coins === 20);
}

// ---------- F8: チュートリアル完了フラグの封印救済 (2026/12/05 追加) ----------
// seenTakeoIslandTutorial は島のタケオに話しかけたときしか立たず、ステージ4
// クリア後の後日談でタケオが島を離れると二度と立てられなくなり、ログインボーナス
// (checkLoginBonus と島メニューの入口がこのフラグで解放)が永久に封印される。
// ロード時の補完(進行度が地点を越えたセーブだけフラグを追いつかせる)を確認する。
console.log('--- F8: チュートリアル完了フラグの封印救済 ---');
{
  const stagesUpTo = (n) => Array.from({ length: n }, (_, i) => ({ no: i + 1, unlocked: true }));

  // 封印セーブ: ステージ4クリア済み(ステージ5解放)なのにフラグが無い
  {
    const localStorage = makeLocalStorage();
    const ctx = makeCtx(localStorage);
    const ok = loadObj(ctx, localStorage, baseSave({
      storyFlags: { metTakeo: true },
      stages: stagesUpTo(5),
    }));
    check('ステージ5解放・フラグ無しのセーブが読める', ok === true);
    check('ロード時に seenTakeoIslandTutorial が補完される', ctx.storyFlags.seenTakeoIslandTutorial === true);
    // 補完が次の保存にも残る(救済が一回きりで終わらない)
    runIn(ctx, 'saveGame(false)');
    const persisted = JSON.parse(localStorage.getItem(SAVE_KEY));
    check('再保存後もフラグが残る', persisted.storyFlags.seenTakeoIslandTutorial === true);
  }

  // 封印セーブ(別経路): 後日談を見終わった記録だけがある場合もタケオは既にいない
  {
    const localStorage = makeLocalStorage();
    const ctx = makeCtx(localStorage);
    const ok = loadObj(ctx, localStorage, baseSave({
      storyFlags: { metTakeo: true, seenTakeoCurseAftermath: true },
      stages: stagesUpTo(4),
    }));
    check('後日談済み・フラグ無しのセーブで補完される', ok === true && ctx.storyFlags.seenTakeoIslandTutorial === true);
  }

  // 新規セーブ: 進行度ゼロでは絶対に立てない
  {
    const localStorage = makeLocalStorage();
    const ctx = makeCtx(localStorage);
    const ok = loadObj(ctx, localStorage, baseSave({ storyFlags: {}, stages: stagesUpTo(1) }));
    check('新規セーブではフラグは立たない', ok === true && !ctx.storyFlags.seenTakeoIslandTutorial);
  }

  // チュートリアル可能圏: ステージ4解放まで(クリア前)はタケオがまだ島にいるので立てない
  {
    const localStorage = makeLocalStorage();
    const ctx = makeCtx(localStorage);
    const ok = loadObj(ctx, localStorage, baseSave({
      storyFlags: { metTakeo: true },
      stages: stagesUpTo(4),
    }));
    check('ステージ4クリア前ではフラグは立たない(チュートリアルを受けられる)', ok === true && !ctx.storyFlags.seenTakeoIslandTutorial);
  }

  // 既に立っているセーブはそのまま
  {
    const localStorage = makeLocalStorage();
    const ctx = makeCtx(localStorage);
    const ok = loadObj(ctx, localStorage, baseSave({
      storyFlags: { seenTakeoIslandTutorial: true },
      stages: stagesUpTo(1),
    }));
    check('フラグ済みのセーブはそのまま維持される', ok === true && ctx.storyFlags.seenTakeoIslandTutorial === true);
  }
}

// ---------- F8: 知らない種族の仲間の持ち越し(2026/12/14 夜間点検) ----------
console.log('--- F8: 知らない種族の仲間 ---');
{
  const localStorage = makeLocalStorage();
  const ctx = makeCtx(localStorage);
  const unknown = mon('未来のドラゴン', { hp: 999, maxHp: 1200, level: 50 });
  const ok = loadObj(ctx, localStorage, baseSave({
    party: [mon('チョコドロップ'), unknown],
    box: [mon('未来のゴーレム', { level: 40 })],
  }));
  check('知らない種族がいても読み込める', ok === true && ctx.party.length === 1 && ctx.box.length === 0);
  const savedOk = runIn(ctx, 'saveGame(false)');
  const persisted = JSON.parse(localStorage.getItem(SAVE_KEY));
  check('再保存で知らない種族がボックスに元の記録のまま残る(消えない)',
    savedOk === true && persisted.box.length === 2
    && persisted.box.some((m) => m.typeName === '未来のドラゴン' && m.hp === 999 && m.level === 50)
    && persisted.box.some((m) => m.typeName === '未来のゴーレム' && m.level === 40),
    persisted ? 'box=' + persisted.box.map((m) => m.typeName).join(',') : '');
  // 読み直しても二重に増えない
  const ok2 = loadObj(ctx, localStorage, persisted);
  runIn(ctx, 'saveGame(false)');
  const persisted2 = JSON.parse(localStorage.getItem(SAVE_KEY));
  check('読み直して再保存しても知らない種族が増えない',
    ok2 === true && persisted2.box.filter((m) => m.typeName.startsWith('未来の')).length === 2);
  // 新しい冒険(deleteSave)へは持ち越さない
  runIn(ctx, 'deleteSave()');
  // 見た目選択が終わるまでは保存抑制がかかるため、選択完了を再現してから保存する
  runIn(ctx, 'window.__kuutabiSuppressSaveUntilNewGameStarts = false');
  runIn(ctx, 'saveGame(false)');
  const fresh = JSON.parse(localStorage.getItem(SAVE_KEY));
  check('deleteSave 後は知らない種族を持ち越さない',
    fresh && !fresh.box.some((m) => m.typeName && m.typeName.startsWith('未来の')));
}

// ---------- テスト配線 ----------
console.log('--- テスト配線 ---');
{
  check('npm test のチェーンに test_save_compat.js がある', packageJson.includes('node test/test_save_compat.js'));
}

console.log(`\nセーブ互換性・堅牢性の総点検: ${passed}件 合格 / ${failed}件 不合格`);
if (failed > 0) process.exit(1);
