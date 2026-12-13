/**
 * test_lategame_pacing.js — 後半 (ステージ14〜17) のレベル上げペーシング回帰テスト (2026/12/05 追加)
 *
 * 背景: 必要経験値は ×1.05/Lv (1ステージ=+5Lv で ×1.276) で伸びるのに、雑魚の
 * 経験値は baseHp 連動で後半プールの baseHp は約 +6.5%/ステージしか伸びず、
 * 「推奨Lvで+5Lvに必要な戦闘数」が S14≈148 → S15≈177 → S16≈213 と膨らんでいた。
 * 対策として config.ts に lateStageExpMult (ステージ15〜17の雑魚のみ ×1.09/ステージ)
 * を入れ、battle-commands.ts の経験値付与 (撃破・捕獲の2箇所) で掛けている。
 * このテストは (1) 倍率関数の実物を値で検証し、(2) 配線をソース断片で担保し、
 * (3) 実データ (ENEMY_TYPES / STAGE_MOB_TYPE_IDX) から必要戦闘数を再試算して
 * S16 が 180 回以下・単調増加に収まることを固定する。前提が変わったらここが落ちる。
 *
 * 物差しは監査 (~/workspace/enemy-xp-curve-audit.md) と同じ:
 *   1戦闘EXP = 1.45×E[シード] + 0.30×E[増援プール] (編成期待値1.75体、追加は60%同種/40%プール)
 *   敵1体EXP = round(baseHp×0.5)、+5Lv必要量 = Σ floor(150×1.05^(lv-1)) (推奨Lv=1+5×(ステージ-1))
 *   ※ボスは lateStageExpMult の対象外なので、この試算にもボスEXPは含めない。
 *
 * 実行: node test/test_lategame_pacing.js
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
function approx(a, b, eps = 1e-9) { return Math.abs(a - b) <= eps; }

/* ---------------- データ読み込み (test_balance_audit.js と同じ方式) ---------------- */
function stripTypes(relFile) {
  const filename = path.join(ROOT, relFile);
  const raw = fs.readFileSync(filename, 'utf8');
  const result = transformSync(filename, raw);
  if (result.errors.length > 0) throw new Error(`${relFile} の型除去に失敗`);
  return result.code;
}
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
  'STAGE_MOB_TYPE_IDX',
  'LATE_STAGE_EXP_BONUS_FIRST_STAGE', 'LATE_STAGE_EXP_BONUS_LAST_STAGE', 'LATE_STAGE_EXP_BONUS_PER_STAGE',
]);
const enemySrc = stripTypes('js/models-enemy-types.ts');
const buildStubs = {};
for (const m of enemySrc.matchAll(/\bbuild[A-Z]\w*/g)) buildStubs[m[0]] = function () { return null; };
const { ENEMY_TYPES } = evalDecls(enemySrc, ['ENEMY_TYPES'], buildStubs);

console.log('=== 倍率関数の実物検証 ===');
check(CFG.LATE_STAGE_EXP_BONUS_FIRST_STAGE === 15 && CFG.LATE_STAGE_EXP_BONUS_LAST_STAGE === 17 && CFG.LATE_STAGE_EXP_BONUS_PER_STAGE === 1.12,
  '定数: 対象ステージ 15〜17 / ×1.12 per stage');
const multFn = loadActualFunction('js/config.ts', 'lateStageExpMult', {
  LATE_STAGE_EXP_BONUS_FIRST_STAGE: CFG.LATE_STAGE_EXP_BONUS_FIRST_STAGE,
  LATE_STAGE_EXP_BONUS_LAST_STAGE: CFG.LATE_STAGE_EXP_BONUS_LAST_STAGE,
  LATE_STAGE_EXP_BONUS_PER_STAGE: CFG.LATE_STAGE_EXP_BONUS_PER_STAGE,
});
check(multFn.invoke(1) === 1 && multFn.invoke(13) === 1 && multFn.invoke(14) === 1, 'ステージ14以下は ×1 (序盤〜中盤とS14の手触りは不変)');
check(approx(multFn.invoke(15), 1.12) && approx(multFn.invoke(16), 1.12 ** 2) && approx(multFn.invoke(17), 1.12 ** 3),
  'ステージ15/16/17 = ×1.12 / ×1.2544 / ×1.4049');
check(multFn.invoke(18) === 1 && multFn.invoke(99) === 1 && multFn.invoke(101) === 1 && multFn.invoke(104) === 1,
  '試練(99)・イベント(101〜104)には掛からない');
check(multFn.invoke(null) === 1 && multFn.invoke(undefined) === 1, 'ステージ不明 (null/undefined) は ×1');

console.log('=== 配線のソース担保 ===');
const bcSrc = fs.readFileSync(path.join(ROOT, 'js/battle-commands.ts'), 'utf8');
const wired = (bcSrc.match(/gainedExp = Math\.round\([^\n]*lateStageTrashExpMult\(e\)/g) || []).length;
check(wired === 2, `経験値付与の2箇所 (撃破・捕獲) 両方に lateStageTrashExpMult(e) が掛かっている (実測 ${wired} 箇所)`);
check(/function lateStageTrashExpMult\(e: BattleEnemy\): number \{\s*\n\s*if \(!e \|\| e\.isBoss \|\| \(e as any\)\.isExBoss\) return 1;/.test(bcSrc),
  'ボス・EXボスは倍率の対象外 (ボスの経験値は従来どおり)');

console.log('=== 必要戦闘数の再試算 (実データ) ===');
const xpOf = (idx) => Math.round(ENEMY_TYPES[idx].baseHp * 0.5);
const mean = (arr) => arr.reduce((a, b) => a + b, 0) / arr.length;
const needFor5 = (recLv) => {
  let s = 0;
  for (let k = 0; k < 5; k++) s += Math.floor(150 * Math.pow(1.05, recLv - 1 + k));
  return s;
};
function battlesNeeded(stage, useMult) {
  const pool = CFG.STAGE_MOB_TYPE_IDX[stage];
  const perBattle = (1.45 * mean(pool.map(xpOf)) + 0.30 * mean(pool.map(xpOf)))
    * (useMult ? multFn.invoke(stage) : 1);
  return needFor5(1 + 5 * (stage - 1)) / perBattle;
}
const b13 = battlesNeeded(13, true), b14 = battlesNeeded(14, true);
const b15 = battlesNeeded(15, true), b16 = battlesNeeded(16, true);
const b16Before = battlesNeeded(16, false);
console.log(`  参考値: S13=${b13.toFixed(1)} / S14=${b14.toFixed(1)} / S15=${b15.toFixed(1)} / S16=${b16.toFixed(1)} (緩和前 S16=${b16Before.toFixed(1)})`);
check(b16Before > 200, `緩和前の S16 は 200 回超だった (実測 ${b16Before.toFixed(1)}) = 問題の再現`);
check(approx(battlesNeeded(13, true), battlesNeeded(13, false)) && approx(battlesNeeded(14, true), battlesNeeded(14, false)),
  'S13・S14 の必要戦闘数は緩和前から不変');
check(b13 < b14 && b14 < b15 && b15 < b16, 'S13 < S14 < S15 < S16 の単調増加を維持 (進むごとに少しずつ重くなる)');
check(b16 <= 180, `S16 の必要戦闘数が 180 回以下 (実測 ${b16.toFixed(1)})`);
check(b16 / b15 <= 1.15 && b15 / b14 <= 1.15, 'ステージ間の増加率が ×1.15 以内 (跳ね上がりなし)');

console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
