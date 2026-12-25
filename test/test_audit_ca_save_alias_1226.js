// 周CA: 旧セーブ互換・改名別名・セーブ復元境界 2巡目 (2026/12/26)
// - 進化形の旧名/現行名で保存された仲間が消えず、進化済みとして復元される
// - 「怒りの旧名」の名前記録が明示表に無い組み合わせでも新名へ寄る
// - loreMaxLevels(最高到達レベル)は旧名+新名で合算せず大きい方を残す
// - stages/exStageState の unlocked が文字列 "false" 等の型違いで開かない
// - 別名表(TYPE_NAME_ALIASES 2か所・RENAMED_MONSTER_NAMES)の機械照合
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
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const stripTypes = (file, code) => transformSync(path.join(root, file), code).code;
const saveSrc = read('js/save.ts');
const loreSrc = read('js/monster-lore.ts');
const enemyTypesSrc = read('js/models-enemy-types.ts');

// ---------- 別名表の機械照合 ----------
console.log('--- 別名表の機械照合 ---');
function extractTable(src, marker, from) {
  const start = src.indexOf(marker, from || 0);
  if (start < 0) return {};
  const end = src.indexOf('};', start);
  const table = {};
  for (const m of src.slice(start, end).matchAll(/'([^']+)':\s*'([^']+)'/g)) table[m[1]] = m[2];
  return table;
}
const typeAliases = extractTable(saveSrc, 'const TYPE_NAME_ALIASES');
const innerIdx = saveSrc.indexOf('const TYPE_NAME_ALIASES', saveSrc.indexOf('const TYPE_NAME_ALIASES') + 10);
const innerAliases = extractTable(saveSrc, 'const TYPE_NAME_ALIASES', innerIdx);
const renamed = extractTable(saveSrc, 'const RENAMED_MONSTER_NAMES');
const currentNames = new Set();
const baseNames = new Set();
for (const m of enemyTypesSrc.matchAll(/\bname:\s*'([^']+)'/g)) { currentNames.add(m[1]); baseNames.add(m[1]); }
for (const m of enemyTypesSrc.matchAll(/evolvedName:\s*'([^']+)'/g)) currentNames.add(m[1]);
const specialNames = new Set(['桜餅', 'タケオ', '海苔塩ポセイドン']);
check('TYPE_NAME_ALIASES 共通表と仲間復元内の複製が一致する',
  JSON.stringify(typeAliases) === JSON.stringify(innerAliases),
  `top=${Object.keys(typeAliases).length} inner=${Object.keys(innerAliases).length}`);
check('別名の寄せ先はすべて現行種族/進化形/特別枠の名前',
  Object.values(typeAliases).every((v) => currentNames.has(v) || specialNames.has(v)),
  Object.entries(typeAliases).filter(([, v]) => !currentNames.has(v) && !specialNames.has(v)).map(([k, v]) => `${k}->${v}`).join(','));
check('旧名が現行種族/進化形名と衝突しない',
  Object.keys(typeAliases).every((k) => !currentNames.has(k)),
  Object.keys(typeAliases).filter((k) => currentNames.has(k)).join(','));
check('別名の連鎖が最終名へ直接寄る(寄せ先が別の旧名になっていない)',
  Object.values(typeAliases).every((v) => !(v in typeAliases)));
check('TYPE_NAME_ALIASES の全件が RENAMED_MONSTER_NAMES にも同じ寄せ先である',
  Object.entries(typeAliases).every(([k, v]) => renamed[k] === v),
  Object.entries(typeAliases).filter(([k, v]) => renamed[k] !== v).map(([k]) => k).join(','));

// ---------- loadGame 用モック ----------
const SAVE_KEY = 'capture_rpg_save_v1';
function makeLocalStorage(seed) {
  const m = new Map(Object.entries(seed || {}));
  return {
    getItem(k) { return m.has(k) ? m.get(k) : null; },
    setItem(k, v) { m.set(k, String(v)); },
    removeItem(k) { m.delete(k); },
    _map: m,
  };
}
// monster-lore.ts の sanitizeLoreCountRecord だけ抜き出して実物を使う
function extractFunction(text, signature) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) return null;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i] === '}') return lines.slice(start, i + 1).join('\n');
  }
  return null;
}
const sanitizeSrc = extractFunction(loreSrc, 'function sanitizeLoreCountRecord(');
check('sanitizeLoreCountRecord が抜き出せる', !!sanitizeSrc);

function makeCtx(localStorage) {
  const ctx = {
    console, Date, localStorage,
    window: { addEventListener() {} },
    document: { getElementById: () => null },
    showToast() {}, updateCurrencyUI() {}, updatePartyPanel() {},
    SAVE_KEY, SAVE_VERSION: 8,
    SKILL_MP_MAX: 30, MAX_PARTY: 3, MAX_LEVEL: 100, MAX_STAMINA: 3,
    OFFLINE_DECAY_CAP_MS: 30 * 60 * 1000, FRIDGE_DECAY_MULT: 0.1,
    NUTRIENT_IDS: ['protein', 'carb', 'fat', 'vitamin', 'mineral'], NUTRIENT_BUFFER_MAX: 3,
    LOGIN_BONUS_REWARDS: [{}, {}, {}, {}, {}, {}, {}],
    ENEMY_TYPES: [
      { name: 'チョコドロップ', baseHp: 32, atk: 5, color: 1, element: 'dark', evolvedName: 'ビターチョコドロップ' },
      { name: 'バースデーケーキ王', baseHp: 70, atk: 11, color: 2, element: 'light', evolvedName: 'バースデーケーキ大王' },
      { name: 'ダークモンブラン', baseHp: 480, atk: 39, color: 3, element: 'dark', evolvedName: '真夜中のダークモンブラン' },
      { name: 'ココナッツ大将軍', baseHp: 104, atk: 14, color: 4, element: 'nature', evolvedName: '大将軍ココナッツ' },
      { name: 'たこやき一舟ボンバー', baseHp: 60, atk: 9, color: 5, element: 'fire', evolvedName: '特製たこやき一舟ボンバー' },
    ],
    TRAINER: {
      name: 'あなた', appearance: 'short', gender: 'boy', skin: 'e', color: 1,
      hp: 50, maxHp: 50, atk: 9, isTrainer: true, element: 'light',
      skillProfile: { role: 'attack', name: 'ゆうきの一撃', dmgMult: 1.3, mpCost: 8, effectElement: 'light', motion: 'slash', desc: '' },
      level: 1, exp: 0, rarity: 1, equips: { 頭: null, 服: null, 足: null }, mp: 30, maxMp: 30,
    },
    party: [], box: [], fieldPartyModels: [],
    playerEquipInventory: [], signatureEquipInventory: [], signatureEquipObtained: new Set(),
    STAGES: Array.from({ length: 17 }, (_, i) => ({ no: i + 1, unlocked: i === 0 })),
    openedChestIds: new Set(), pressedSwitchIds: new Set(),
    brokenCrackedWalls: new Set(), stage12SolvedRooms: new Set(),
    storyItems: new Set(), storyFlags: {},
    stamina: 3, lastStaminaTick: Date.now(), pendingFoodPoisons: [],
    fishCount: 0, fishFoodCount: 0,
    loginBonusLastDate: '', loginBonusClaimedDays: 0, loginBonusDismissedDate: '',
    fishInventory: {}, nutrientBuffer: [], eatenBonus: { atk: 0, hp: 0, spd: 0, mp: 0 },
    fishStock: [], fishLastTickAt: Date.now(),
    takeoAffinity: 0, takeoRecruited: false,
    fishingRodTier: 0, baitCount: 0,
    dailyQuizCount: 0, dailyQuizDayKey: '', dailyJankenCount: 0, dailyJankenDayKey: '',
    discoveredMonsters: new Set(), caughtMonsters: new Set(), seenEvolvedMonsters: new Set(),
    discoveredWeaknesses: new Set(), eatenMonsters: new Set(), caughtCounts: {},
    loreMaxLevels: {}, loreBossDefeatCounts: {},
    clearedCorridors: new Set(), exStageState: [], EX_STAGES: Array.from({ length: 9 }, () => ({})),
    consumables: { potion: 4, revive: 2, catchInsurance: 0, mpPotion: 2, potionM: 0, potionL: 0, potionMax: 0, reviveM: 0, reviveMax: 0, expBoostBattles: 0, sweetScent: 0 },
    decorationInventory: {}, placedDecorations: {}, freeDecorations: [], placedDecorationRotations: {},
    islandExpansionLevel: 0,
    dexClaimedMilestones: new Set(), dexHpBonus: 0, dexAtkBonus: 0,
    dexSpeedBonusMult: 1, dexExpBonusMult: 1, dexCoinBonusMult: 1,
    coins: 0, diamonds: 0, stageProofs: 0,
    isFreshnessTarget: () => false,
    getEquipPartDisplayName: () => 'ぼうし',
    repairEquipNameRepeat: (name) => name,
    LEGACY_BODY_EQUIP_SUFFIX: 'xxx',
    EQUIP_PART_NAMES: { 頭: '頭', 服: '服', 足: '足' },
    buildTrainerModel() { return {}; },
    regenStamina() {}, updateStaminaUI() {},
  };
  vm.createContext(ctx);
  if (sanitizeSrc) vm.runInContext(stripTypes('js/monster-lore.ts', sanitizeSrc), ctx);
  vm.runInContext(stripTypes('js/save.ts', saveSrc), ctx);
  return ctx;
}
const runIn = (ctx, code) => vm.runInContext(code, ctx);
function mon(typeName, extra) {
  return Object.assign({
    typeName, hp: 40, maxHp: 40, atk: 8, level: 20, exp: 0, rarity: 3,
    mp: 30, maxMp: 30, evolved: false, freshnessElapsedMs: 0,
    equips: { 頭: null, 服: null, 足: null },
  }, extra || {});
}
function baseSave(overrides) {
  return Object.assign({
    version: 8, savedAt: Date.now(), coins: 100, diamonds: 0, stageProofs: 0,
    trainer: { hp: 50, maxHp: 50, atk: 9, level: 5, exp: 0, rarity: 1, mp: 30, maxMp: 30, equips: { 頭: null, 服: null, 足: null } },
    party: [], box: [], equipInventory: [],
    stages: [{ no: 1, unlocked: true }],
    openedChests: [], storyFlags: {},
  }, overrides || {});
}
function loadWith(saveObj) {
  const ls = makeLocalStorage({ [SAVE_KEY]: JSON.stringify(saveObj) });
  const ctx = makeCtx(ls);
  const ok = runIn(ctx, 'loadGame(false)');
  return { ctx, ok, ls };
}

// ---------- 進化形名で保存された仲間 ----------
console.log('--- 進化形名で保存された仲間の復元 ---');
{
  const { ctx, ok } = loadWith(baseSave({
    party: [mon('大将軍マスクメロン'), mon('ビターチョコおばけ'), mon('怒りの大将軍マスクメロン')],
    box: [mon('大将軍ココナッツ'), mon('特製たこやきボンバー'), mon('ホールケーキ大王')],
  }));
  check('進化形旧名を含むセーブが読める', ok === true);
  const partyNames = ctx.party.map((f) => `${f.name}/${f.evolved}`);
  check('大将軍マスクメロン → 大将軍ココナッツ(進化済み)で復元',
    partyNames.includes('大将軍ココナッツ/true'), partyNames.join(','));
  check('ビターチョコおばけ → ビターチョコドロップ(進化済み)で復元',
    partyNames.includes('ビターチョコドロップ/true'), partyNames.join(','));
  check('怒りの大将軍マスクメロン → 大将軍ココナッツ(進化済み)で復元',
    partyNames.filter((n) => n === '大将軍ココナッツ/true').length === 2, partyNames.join(','));
  const boxNames = ctx.box.map((f) => `${f.name}/${f.evolved}`);
  check('現行進化形名 大将軍ココナッツ も進化済みで復元',
    boxNames.includes('大将軍ココナッツ/true'), boxNames.join(','));
  check('特製たこやきボンバー → 特製たこやき一舟ボンバー(進化済み)で復元',
    boxNames.includes('特製たこやき一舟ボンバー/true'), boxNames.join(','));
  check('ホールケーキ大王 → バースデーケーキ大王(進化済み)で復元',
    boxNames.includes('バースデーケーキ大王/true'), boxNames.join(','));
  // 再保存で素の種族名+evolved に正規化される(旧名が残らない)
  runIn(ctx, 'saveGame(false)');
  const saved = JSON.parse(ctx.localStorage.getItem(SAVE_KEY));
  const savedNames = [...saved.party, ...saved.box].map((m) => `${m.typeName}/${m.evolved}`);
  check('再保存では素の種族名+evolved:true に正規化され旧名が残らない',
    savedNames.every((n) => !n.includes('マスクメロン') && !n.includes('おばけ') && !n.includes('ホールケーキ')),
    savedNames.join(','));
}
{
  const { ctx, ok } = loadWith(baseSave({ party: [mon('未知の種族XYZ')] }));
  check('未知種族は従来どおり読み飛ばす(セーブ全体は読める)', ok === true && ctx.party.length === 0);
}

// ---------- 怒りの旧名の名前記録 ----------
console.log('--- 怒りの旧名の名前記録 ---');
{
  const { ctx, ok } = loadWith(baseSave({
    discoveredMonsters: ['怒りの黒蜜の記憶喰らい', '怒りのチョコおばけ', '怒りのスイートポテト'],
    caughtMonsters: ['怒りのビターチョコおばけ'],
    caughtCounts: { '怒りのチョコおばけ': 2, '怒りのチョコドロップ': 1 },
    loreBossDefeatCounts: { '怒りのホールケーキ大王': 2 },
  }));
  check('怒りの旧名を含むセーブが読める', ok === true);
  check('図鑑: 怒りの黒蜜の記憶喰らい → 怒りのダークモンブラン',
    ctx.discoveredMonsters.has('怒りのダークモンブラン') && !ctx.discoveredMonsters.has('怒りの黒蜜の記憶喰らい'),
    [...ctx.discoveredMonsters].join(','));
  check('図鑑: 怒りのチョコおばけ → 怒りのチョコドロップ',
    ctx.discoveredMonsters.has('怒りのチョコドロップ'));
  check('図鑑: 怒りのスイートポテト → 怒りの桜餅',
    ctx.discoveredMonsters.has('怒りの桜餅'));
  check('捕獲記録: 怒りのビターチョコおばけ → 怒りのビターチョコドロップ',
    ctx.caughtMonsters.has('怒りのビターチョコドロップ'));
  check('捕獲回数: 怒りの旧名と新名が合算される',
    ctx.caughtCounts['怒りのチョコドロップ'] === 3 && !('怒りのチョコおばけ' in ctx.caughtCounts),
    JSON.stringify(ctx.caughtCounts));
  check('ボス撃破回数: 怒りのホールケーキ大王 → 怒りのバースデーケーキ大王',
    ctx.loreBossDefeatCounts['怒りのバースデーケーキ大王'] === 2,
    JSON.stringify(ctx.loreBossDefeatCounts));
}

// ---------- loreMaxLevels は合算しない ----------
console.log('--- loreMaxLevels の寄せ方 ---');
{
  const { ctx, ok } = loadWith(baseSave({
    loreMaxLevels: { 'マスクメロン将軍': 15, 'ココナッツ大将軍': 15 },
    loreBossDefeatCounts: { 'マスクメロン将軍': 1, 'ココナッツ大将軍': 2 },
  }));
  check('lore記録を含むセーブが読める', ok === true);
  check('最高到達レベルは旧名+新名で合算せず大きい方(15のまま)',
    ctx.loreMaxLevels['ココナッツ大将軍'] === 15,
    JSON.stringify(ctx.loreMaxLevels));
  check('ボス撃破回数は従来どおり合算(1+2=3)',
    ctx.loreBossDefeatCounts['ココナッツ大将軍'] === 3,
    JSON.stringify(ctx.loreBossDefeatCounts));
}

// ---------- unlocked の型違い ----------
console.log('--- unlocked の型違いで開かない ---');
{
  const { ctx, ok } = loadWith(baseSave({
    stages: [
      { no: 1, unlocked: true },
      { no: 2, unlocked: 'false' },
      { no: 3, unlocked: 1 },
      { no: 4, unlocked: true },
    ],
    exStageState: [{ unlocked: 'false', cleared: 'false' }, { unlocked: true, cleared: true }],
  }));
  check('型違い unlocked を含むセーブが読める', ok === true);
  const st = (no) => ctx.STAGES.find((s) => s.no === no).unlocked;
  check('stages: 文字列 "false" では開かない', st(2) === false);
  check('stages: 数値 1 では開かない(真偽値 true のみ)', st(3) === false);
  check('stages: 真偽値 true は従来どおり開く', st(4) === true);
  check('EX: 文字列 "false" では開かずクリアにもならない',
    ctx.exStageState[0].unlocked === false && ctx.exStageState[0].cleared === false,
    JSON.stringify(ctx.exStageState[0]));
  check('EX: 真偽値 true は従来どおり開く',
    ctx.exStageState[1].unlocked === true && ctx.exStageState[1].cleared === true);
}

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
