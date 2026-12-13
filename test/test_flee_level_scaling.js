/**
 * test_flee_level_scaling.js — 「にげる」成功率のレベル帯化の固定 (2026/12/13 追加)
 *
 * ユーザー指示: 逃げる確率をレベル帯の形にし、自分のレベルが相手より
 * 高い場合は高めにする。表示と判定を一致させる。
 *
 * 決めた基準:
 * - 味方: 主人公＋パーティの平均Lv (ゲストNPCは含めない)
 * - 敵: 表示Lv (displayLevel)。無い敵はステージ基準Lvで代用
 * - 複数敵: 敵ごとに計算し一番低い成功率を採用
 * - 逃走耐性 (fleeResistance) は従来どおり合成。耐性1以上は成功率0
 * - 同レベル・既定耐性0.35で従来どおり54.7%、レベル差1で±3ポイント、
 *   上限88% (従来どおり)、下限10% (従来4%から引き上げ)
 *
 * 旧式は敵レベルを最大HPから作っていたため、中盤以降は成功率が常に
 * 下限4%に張り付いていた。その形に戻っていないことも固定する。
 *
 * 実行: node test/test_flee_level_scaling.js
 */
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const ROOT = path.join(__dirname, '..');
let failures = 0;
function check(cond, label) {
  if (cond) { console.log(`  ✓ ${label}`); }
  else { failures++; console.log(`  ✗ ${label}`); }
}
const near = (a, b) => Math.abs(a - b) < 1e-9;
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const config = read('js/config.ts');
const battleUi = read('js/battle-ui.ts');
const battleCommands = read('js/battle-commands.ts');

/* ---- 定数は config.ts の実物から読む (テスト側で数字を持たない) ---- */
function constValue(name) {
  const m = config.match(new RegExp(`const ${name} = ([0-9.]+);`));
  return m ? Number(m[1]) : null;
}
const FLEE_CONSTS = {
  FLEE_CHANCE_BASE: constValue('FLEE_CHANCE_BASE'),
  FLEE_RESISTANCE_WEIGHT: constValue('FLEE_RESISTANCE_WEIGHT'),
  FLEE_DEFAULT_RESISTANCE: constValue('FLEE_DEFAULT_RESISTANCE'),
  FLEE_LEVEL_DIFF_RATE: constValue('FLEE_LEVEL_DIFF_RATE'),
  FLEE_CHANCE_MIN: constValue('FLEE_CHANCE_MIN'),
  FLEE_CHANCE_MAX: constValue('FLEE_CHANCE_MAX'),
};
console.log('=== 定数 ===');
check(FLEE_CONSTS.FLEE_CHANCE_BASE === 0.82 && FLEE_CONSTS.FLEE_RESISTANCE_WEIGHT === 0.78,
  '基礎82%・耐性の重み0.78 (同レベル・既定耐性で従来どおり54.7%になる土台)');
check(FLEE_CONSTS.FLEE_DEFAULT_RESISTANCE === 0.35, '既定耐性は従来どおり0.35');
check(FLEE_CONSTS.FLEE_LEVEL_DIFF_RATE === 0.03, 'レベル差1で±3ポイント (1ステージ分の5Lv差で±15ポイント)');
check(FLEE_CONSTS.FLEE_CHANCE_MAX === 0.88, '上限は従来どおり88%');
check(FLEE_CONSTS.FLEE_CHANCE_MIN === 0.10, '下限は10% (大きく格上でも逃げられる余地。期待試行回数10回)');

const calcFleeChance = loadActualFunction('js/config.ts', 'calcFleeChance', { ...FLEE_CONSTS }).invoke;
const fleeChancePct = loadActualFunction('js/config.ts', 'fleeChancePct', {}).invoke;
const calcBattleFleeChance = loadActualFunction('js/config.ts', 'calcBattleFleeChance', {
  ...FLEE_CONSTS, calcFleeChance,
}).invoke;

/* ---- レベル差ごとの成功率 (既定耐性0.35) ---- */
console.log('=== レベル差ごとの成功率 (既定耐性) ===');
const table = [
  [-20, 0.10], [-15, 0.10], [-10, 0.247], [-5, 0.397], [0, 0.547],
  [5, 0.697], [10, 0.847], [15, 0.88], [20, 0.88],
];
table.forEach(([diff, expected]) => {
  const chance = calcFleeChance(50 + diff, 50);
  check(near(chance, expected),
    `レベル差 ${diff >= 0 ? '+' : ''}${diff}: ${Math.round(expected * 1000) / 10}% (期待試行回数 ${(1 / expected).toFixed(2)}回)`);
});
check(near(calcFleeChance(50, 50), 0.547) && fleeChancePct(calcFleeChance(50, 50)) === 55,
  '同レベルは従来どおり54.7%で、表示は「約55%」');
let monotonic = true;
for (let diff = -30; diff < 30; diff++) {
  if (calcFleeChance(50 + diff + 1, 50) < calcFleeChance(50 + diff, 50)) monotonic = false;
}
check(monotonic, '自分のレベルが高いほど成功率は下がらない (単調)');
check(calcFleeChance(100, 1) === 0.88 && calcFleeChance(1, 100) === 0.10,
  '極端なレベル差でも上限88%・下限10%で止まる');

/* ---- 逃走耐性との合成 ---- */
console.log('=== 逃走耐性との合成 ===');
check(near(calcFleeChance(50, 50, 0.1), 0.742), '耐性0.1 (悪夢のポップコーンピエロ) は同レベルで74.2%');
check(near(calcFleeChance(58, 67, 0.1), 0.472),
  'ピエロ (表示Lvはボス級で+11) でも推奨Lv帯なら47.2%で逃げられる余地がある');
check(near(calcFleeChance(50, 50, 0.9), 0.118), '耐性0.9 (ミニボス級) は同レベルで11.8%');
check(calcFleeChance(100, 1, 1) === 0, '完全耐性 (耐性1) はレベル差が大きくても成功率0のまま');
check(near(calcFleeChance(50, 50, undefined), 0.547), '耐性未設定は既定0.35で計算する');
check(near(calcFleeChance(50, 50, 0.97), 0.10), '耐性0.97は0.95に丸めたうえで下限10%が効く');

/* ---- 味方の基準 (平均Lv) と複数敵の基準 (一番低い成功率) ---- */
console.log('=== 味方・複数敵の基準 ===');
{
  const avg = calcBattleFleeChance([60, 40], [{ hp: 100, displayLevel: 50, type: {} }], 50);
  check(near(avg.partyLevel, 50) && near(avg.chance, 0.547),
    '味方は平均Lvで見る (Lv60+Lv40の平均50 vs 敵Lv50で54.7%。最高Lvではない)');
  const multi = calcBattleFleeChance([50], [
    { hp: 100, displayLevel: 45, type: {} },
    { hp: 100, displayLevel: 55, type: {} },
  ], 50);
  check(near(multi.chance, 0.397) && multi.enemyLevel === 55,
    '複数敵は一番逃げにくい相手 (表示Lvが一番高い敵) の成功率を採用する');
  const byResistance = calcBattleFleeChance([50], [
    { hp: 100, displayLevel: 50, type: { fleeResistance: 0.1 } },
    { hp: 100, displayLevel: 50, type: { fleeResistance: 0.9 } },
  ], 50);
  check(near(byResistance.chance, 0.118) && byResistance.resistance === 0.9,
    '複数敵では耐性が高い相手が成功率を決める');
  const deadIgnored = calcBattleFleeChance([50], [
    { hp: 0, displayLevel: 99, type: { fleeResistance: 1 } },
    { hp: 100, displayLevel: 50, type: {} },
  ], 50);
  check(near(deadIgnored.chance, 0.547), '倒れた敵は成功率の計算に入らない');
  const fallback = calcBattleFleeChance([50], [{ hp: 100, type: {} }], 55);
  check(near(fallback.chance, 0.397) && fallback.enemyLevel === 55,
    '表示Lvが無い敵 (増援など) はステージ基準Lvで代用する');
  const immune = calcBattleFleeChance([50], [
    { hp: 100, displayLevel: 50, type: {} },
    { hp: 100, displayLevel: 50, type: { fleeResistance: 1 } },
  ], 50);
  check(immune.chance === 0, '完全耐性の敵が生存していれば成功率0');
}

/* ---- 表示と判定が同じ定義であること (配線) ---- */
console.log('=== 表示と判定の一致 (配線) ===');
check(config.includes('(window as any).calcBattleFleeChance = calcBattleFleeChance;')
  && config.includes('(window as any).fleeChancePct = fleeChancePct;'),
  'config.ts の定義が window 経由で公開されている');
check(battleUi.includes('function currentBattleFleeChance()')
  && battleUi.includes('(window as any).calcBattleFleeChance(partyLevels, battleState.enemies, fallbackEnemyLevel)'),
  '現在の戦闘の成功率は calcBattleFleeChance 一箇所で取る');
check(battleUi.includes('getPlayerFighters') && battleUi.includes('calcCaptureLevel(null, false,'),
  '味方は主人公＋パーティ (ゲスト除く)、表示Lvなしの敵はステージ基準Lv');
check(/btnRun\.title = flee/.test(battleUi) && battleUi.includes('fleeChancePct(flee.chance)'),
  'ボタンの説明表示は判定と同じ成功率を fleeChancePct で出す');
check(battleUi.includes("btnRun.title = 'この戦闘からは にげられない';"),
  '逃走不可の戦闘ではボタンの説明もその旨になる');
check(battleCommands.includes('(window as any).currentBattleFleeChance()')
  && battleCommands.includes('fleeChancePct(runChance)')
  && battleCommands.includes('Math.random() < runChance'),
  '実行時のログ表示と判定は同じ runChance を使う');
check(!battleCommands.includes('e.maxHp / 6') && !battleCommands.includes('maxPartyLevel'),
  '旧式 (最大HPから作る疑似レベル・味方最高Lv) は残っていない');
check(battleUi.includes('btnRun.disabled = !enabled || fleeBlocked;')
  && battleCommands.includes('(window as any).battleFleeBlocked()'),
  '逃走不可の判定 (battleFleeBlocked) は従来どおりボタン無効化＋実行時保険');

console.log(failures === 0
  ? '\n=== 逃走レベル帯化テスト: 全チェック合格 ==='
  : `\n=== 逃走レベル帯化テスト: ${failures} 件のチェックが失敗 ===`);
process.exit(failures === 0 ? 0 : 1);
