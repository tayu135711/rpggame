/**
 * test_stage_mob_pools.js — ステージ9・10の敵割り当て固定 (2026/12/10 追加)
 *
 * 目的: STAGE_MOB_TYPE_IDX のステージ9・10がステージ8のパン系のままだった問題を
 * 直し、変更後の割り当て・強さ帯・捕獲可能な全78種の入手経路・図鑑の出現ステージと
 * 直し、変更後の割り当て・強さ帯・捕獲可能な全82種の入手経路・図鑑の出現ステージと
 * 推奨Lv表示が真実を語ることを固定する。
 *
 * 実行: node test/test_stage_mob_pools.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');
const { loadActualFunction } = require('./actual_logic_loader');

const ROOT = path.join(__dirname, '..');
let failures = 0;
function check(cond, label) {
  if (cond) { console.log(`  ✓ ${label}`); }
  else { failures++; console.log(`  ✗ ${label}`); }
}

function stripTypes(relFile) {
  const filename = path.join(ROOT, relFile);
  const raw = fs.readFileSync(filename, 'utf8');
  const result = transformSync(filename, raw);
  if (result.errors.length > 0) throw new Error(`${relFile} の型除去に失敗`);
  return result.code;
}

// test_balance_audit.js と同じ作法: const 宣言を波括弧・文字列・コメントを数えて切り出す
function extractConstDecl(source, name) {
  const re = new RegExp(`const\\s+${name}\\b`);
  const m = re.exec(source);
  if (!m) throw new Error(`const ${name} が見つからない`);
  const start = m.index;
  let i = source.indexOf('=', start);
  let depth = 0, quote = null, esc = false, lineC = false, blockC = false;
  for (; i < source.length; i++) {
    const ch = source[i], nx = source[i + 1];
    if (lineC) { if (ch === '\n') lineC = false; continue; }
    if (blockC) { if (ch === '*' && nx === '/') { blockC = false; i++; } continue; }
    if (quote) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === quote) quote = null; continue; }
    if (ch === '/' && nx === '/') { lineC = true; i++; continue; }
    if (ch === '/' && nx === '*') { blockC = true; i++; continue; }
    if (ch === '"' || ch === "'" || ch === '`') { quote = ch; continue; }
    if (ch === '{' || ch === '[' || ch === '(') depth++;
    if (ch === '}' || ch === ']' || ch === ')') depth--;
    if (ch === ';' && depth === 0) return source.slice(start, i + 1);
  }
  throw new Error(`const ${name} の終端が見つからない`);
}

function evalDecls(source, names, extraGlobals = {}) {
  const ctx = { window: {}, console, ...extraGlobals };
  vm.createContext(ctx);
  const code = names.map((n) => extractConstDecl(source, n)).join('\n');
  vm.runInContext(`${code}\n;globalThis.__out = { ${names.map((n) => `${n}: (typeof ${n} !== 'undefined') ? ${n} : undefined`).join(', ')} };`, ctx);
  return ctx.__out;
}

const configSrc = stripTypes('js/config.ts');
const CFG = evalDecls(configSrc, [
  'STAGE_MOB_TYPE_IDX', 'STAGE_BOSS_TYPE_IDX', 'MONSTER_HOME_STAGE_EXTRA',
  'ENEMY_HP_MULT', 'STAGE_LEVEL_ALIAS',
  'CAPTURE_LEVEL_BASE_STAGE1', 'CAPTURE_LEVEL_PER_STAGE', 'CAPTURE_LEVEL_BOSS_BONUS', 'MAX_LEVEL',
]);

const enemySrc = stripTypes('js/models-enemy-types.ts');
const buildStubs = {};
for (const m of enemySrc.matchAll(/\bbuild[A-Z]\w*/g)) buildStubs[m[0]] = function () { return null; };
const { ENEMY_TYPES } = evalDecls(enemySrc, ['ENEMY_TYPES'], buildStubs);

const POOLS = CFG.STAGE_MOB_TYPE_IDX;
const nameOf = (i) => ENEMY_TYPES[i] && ENEMY_TYPES[i].name;
const medianOf = (arr) => {
  const s = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};
const scaledMedianHp = (stage) => medianOf(POOLS[stage].map((i) => Math.round(ENEMY_TYPES[i].baseHp * CFG.ENEMY_HP_MULT)));
const avgAtk = (stage) => POOLS[stage].reduce((s, i) => s + ENEMY_TYPES[i].atk, 0) / POOLS[stage].length;

console.log('=== ステージ9・10の敵割り当て ===');
check(JSON.stringify(POOLS[9]) === JSON.stringify([14, 21, 56, 57, 58]),
  `ステージ9のプールは [14,21,56,57,58] (${POOLS[9].map(nameOf).join('・')})`);
check(JSON.stringify(POOLS[10]) === JSON.stringify([20, 21, 25, 24, 26]),
  `ステージ10のプールは [20,21,25,24,26] (${POOLS[10].map(nameOf).join('・')})`);
check(JSON.stringify(POOLS[8]) === JSON.stringify([30, 31, 32, 33, 34, 85]),
  'ステージ8のプールはパン系 [30,31,32,33,34] + バタークロワッサンぼうや(85)');
const BREAD = [30, 31, 32, 33, 34, 35];
check(!POOLS[9].some((i) => BREAD.includes(i)) && !POOLS[10].some((i) => BREAD.includes(i)),
  'ステージ9・10にパン系(30〜35)が残っていない');
check(POOLS[9].includes(14) && POOLS[9].includes(21),
  'ステージ9(カニロードの城)に衛兵のカニマン・えびフライ兵士がいる');
check([56, 57, 58].every((i) => ENEMY_TYPES[i].uncatchable),
  'カビ3種は従来どおり捕獲不可 (カビ系は捕獲できない設計のまま。捕獲経路には数えない)');
check(POOLS[10].every((i) => [20, 21, 24, 25, 26].includes(i)),
  'ステージ10(試練の祭壇)は試練の顔ぶれの戦士系でそろっている');
for (const stage of [9, 10]) {
  const pool = POOLS[stage];
  check(pool.every((i) => ENEMY_TYPES[i]), `ステージ${stage}のプールは全て実在する種`);
  check(new Set(pool).size === pool.length, `ステージ${stage}のプールに重複が無い`);
  check(pool.every((i) => ENEMY_TYPES[i].uncatchable || ENEMY_TYPES[i].catchMod > 0),
    `ステージ${stage}のプールの捕獲可能種は全て catchMod > 0 (成功率が0にならない)`);
}

console.log('=== 強さ帯 (推奨Lv表示が真実を語る前提) ===');
check(scaledMedianHp(9) === 195 && scaledMedianHp(9) === scaledMedianHp(8),
  `ステージ9の中央値HP ${scaledMedianHp(9)} はステージ8帯 (${scaledMedianHp(8)}) と同水準`);
check(scaledMedianHp(10) === 168 && scaledMedianHp(10) >= scaledMedianHp(8) * 0.85,
  `ステージ10の中央値HP ${scaledMedianHp(10)} はステージ7帯 (${scaledMedianHp(7)}) と同水準で、ステージ8比の低下も15%以内`);
check(avgAtk(9) >= 19 && avgAtk(10) >= 20,
  `平均攻撃力はステージ9=${avgAtk(9).toFixed(1)} / ステージ10=${avgAtk(10).toFixed(1)} で前後ステージの帯に収まる`);

console.log('=== 捕獲可能な全78種の入手経路 ===');
const capturable = ENEMY_TYPES.map((t, i) => ({ ...t, idx: i })).filter((t) => !t.uncatchable);
check(capturable.length === 78, `捕獲可能な種は78種 (実際 ${capturable.length})`);
console.log('=== 捕獲可能な全82種の入手経路 ===');
const capturable = ENEMY_TYPES.map((t, i) => ({ ...t, idx: i })).filter((t) => !t.uncatchable);
check(capturable.length === 82, `捕獲可能な種は82種 (実際 ${capturable.length})`);
const sources = new Set();
for (const pool of Object.values(POOLS)) for (const i of pool) sources.add(i);
for (const i of Object.values(CFG.STAGE_BOSS_TYPE_IDX)) sources.add(i);
for (const i of Object.keys(CFG.MONSTER_HOME_STAGE_EXTRA)) sources.add(Number(i));
// 裏ボス龍(81)・ゴーレム(82)は赤いゲートの先で再戦捕獲(2026/12/14 仲間化)
sources.add(81); sources.add(82);
const noSource = capturable.filter((t) => !sources.has(t.idx));
check(noSource.length === 0,
  `捕獲可能種は全て出現表にある${noSource.length ? ' (不足: ' + noSource.map((t) => t.name).join(',') + ')' : ''}`);
check([30, 31, 32, 33, 34].every((i) => POOLS[8].includes(i)),
  'パン系5種はステージ8で従来どおり入手できる (9・10から外しても経路は残る)');

console.log('=== 図鑑の出現ステージと推奨Lv ===');
const capLv = loadActualFunction('js/config.ts', 'calcCaptureLevel', {
  STAGE_LEVEL_ALIAS: CFG.STAGE_LEVEL_ALIAS,
  CAPTURE_LEVEL_BASE_STAGE1: CFG.CAPTURE_LEVEL_BASE_STAGE1,
  CAPTURE_LEVEL_PER_STAGE: CFG.CAPTURE_LEVEL_PER_STAGE,
  CAPTURE_LEVEL_BOSS_BONUS: CFG.CAPTURE_LEVEL_BOSS_BONUS,
  MAX_LEVEL: CFG.MAX_LEVEL,
});
const homeFn = loadActualFunction('js/config.ts', 'getMonsterHomeStage', {
  STAGE_MOB_TYPE_IDX: POOLS,
  STAGE_BOSS_TYPE_IDX: CFG.STAGE_BOSS_TYPE_IDX,
  MONSTER_HOME_STAGE_EXTRA: CFG.MONSTER_HOME_STAGE_EXTRA,
});
const recLvFn = loadActualFunction('js/config.ts', 'getRecommendedLevelForMonster', {
  ENEMY_TYPES,
  getMonsterHomeStage: (...a) => homeFn.invoke(...a),
  calcCaptureLevel: (...a) => capLv.invoke(...a),
});
check(homeFn.invoke(30) === 8, 'くるくるクロワッサンの出現ステージは8のまま');
check(homeFn.invoke(14) === 4 && homeFn.invoke(20) === 6 && homeFn.invoke(26) === 7,
  '既存種の出現ステージは変わらない (カニマン=4 / まぐろ一太刀=6 / ニワトリ番長=7)');
check([56, 57, 58].every((i) => homeFn.invoke(i) === 9),
  'カビ3種の出現ステージは9 (ステージ9でも出会えるため)');
check(recLvFn.invoke(56) === 41 && recLvFn.invoke(30) === 36,
  `推奨Lvは出現ステージの捕獲Lvと一致 (カビパン海賊=${recLvFn.invoke(56)} / くるくるクロワッサン=${recLvFn.invoke(30)})`);
check(POOLS[9].every((i) => recLvFn.invoke(i) !== null) && POOLS[10].every((i) => recLvFn.invoke(i) !== null),
  'ステージ9・10のプール全種に推奨Lvが表示される');

console.log(failures === 0 ? '\n=== ステージ9・10敵割り当てテスト: 全チェック合格 ===' : `\n=== ステージ9・10敵割り当てテスト: ${failures} 件のチェックが失敗 ===`);
process.exit(failures === 0 ? 0 : 1);
