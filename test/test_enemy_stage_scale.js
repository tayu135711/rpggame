/**
 * test_enemy_stage_scale.js — 敵バランス調整(ステージ倍率)固定 (2026/12/12 追加)
 *
 * 目的: 「ステージが進むにつれて味方の強さに敵が追いついていない。ステージ12の
 * 敵がすぐ倒れて弱い」という実機感想への対応を固定する。
 *  - 序盤(ステージ4・5)は現行維持(倍率1)。ステージ1〜3は2026/12/16に
 *    ユーザー要望で雑魚×0.85・ボス×0.90へやわらかくした(報酬基準は固定)
 *  - 中盤以降(6〜9・11〜17)は雑魚・ボスとも味方の成長に追いつく倍率が掛かる
 *  - ステージ10(試練・EX)・イベント・無限の島は対象外(倍率1)
 *  - ステージ11ボス(おにぎりロード HP6000・攻撃52)の水準は変えない
 *  - 種族定義(baseHp/atk/captureBaseHp)は変えないので、捕獲した仲間の強さと
 *    経験値・コインの基準は不変。ボスは rewardBaseHp で倍率適用前に固定する
 *  - 協力・アリーナ・PvP・海上・ボスラッシュ・無限の島のこうげきには掛けない
 *
 * 実行: node test/test_enemy_stage_scale.js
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
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

function stripTypes(relFile) {
  const filename = path.join(ROOT, relFile);
  const result = transformSync(filename, fs.readFileSync(filename, 'utf8'));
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
function evalDecls(source, names) {
  const stubs = {};
  for (const m of source.matchAll(/\bbuild[A-Z]\w*/g)) stubs[m[0]] = function () { return null; };
  const ctx = { window: {}, console, ...stubs };
  vm.createContext(ctx);
  const code = names.map((n) => extractConstDecl(source, n)).join('\n');
  vm.runInContext(`${code}\n;globalThis.__out = { ${names.join(', ')} };`, ctx);
  return ctx.__out;
}

const configSrc = stripTypes('js/config.ts');
const CFG = evalDecls(configSrc, ['ENEMY_STAGE_SCALE', 'ENEMY_HP_MULT', 'STAGE_MOB_TYPE_IDX', 'STAGE_BOSS_TYPE_IDX']);
const SCALE = CFG.ENEMY_STAGE_SCALE;
const getScale = loadActualFunction('js/config.ts', 'getEnemyStageScale', { ENEMY_STAGE_SCALE: SCALE }).invoke;
const scaleHp = loadActualFunction('js/config.ts', 'scaleEnemyHp', {
  ENEMY_HP_MULT: CFG.ENEMY_HP_MULT, getEnemyStageScale: getScale,
}).invoke;

console.log('=== 倍率表 ===');
for (const s of [4, 5, 10, 18, 101, 102, 103, 104, 105]) {
  const v = getScale(s);
  check(v.hp === 1 && v.atk === 1 && v.bossHp === 1 && v.bossAtk === 1,
    `ステージ${s}は対象外(倍率1)`);
}
check(getScale(null).hp === 1 && getScale(undefined).atk === 1, 'stageNoなしは倍率1(海上・イベント等の従来経路)');
// 2026/12/16 序盤のやわらかさ調整: S1〜3は雑魚×0.85・ボス×0.90
for (const s of [1, 2, 3]) {
  const v = getScale(s);
  check(v.hp === 0.85 && v.atk === 0.85 && v.bossHp === 0.90 && v.bossAtk === 0.90,
    `ステージ${s}はやわらかく(雑魚HP・こうげき×0.85、ボスHP・こうげき×0.90)`);
}
for (const s of [6, 7, 8, 9, 11, 12, 13, 14, 15, 16, 17]) {
  const v = getScale(s);
  check(v.hp > 1 && v.atk > 1, `ステージ${s}の雑魚はHP×${v.hp}・こうげき×${v.atk}`);
}
check(getScale(11).bossHp === 1 && getScale(11).bossAtk === 1,
  'ステージ11ボス(おにぎりロード)の水準は不変');
check(getScale(12).hp === 3.00 && getScale(12).atk === 2.00,
  'ステージ12の雑魚はHP×3.00・こうげき×2.00(2026/12/14 硬さ調整)');
// 2026/12/13 再調整: マロンライダーが簡単すぎるとの実機感想を受け、中盤以降の
// ボス全体を引き上げた(scripts/sim-enemy-balance.cjs で測定)。
check(getScale(12).bossHp === 1.40 && getScale(12).bossAtk === 1.45,
  'ステージ12ボス(マロンライダー)はHP×1.40・こうげき×1.45(2026/12/19 sim是正)');
check(getScale(7).bossAtk > 1 && getScale(8).bossAtk > 1,
  'ステージ7・8のボスも引き上げ対象(前回は必殺頻度の見積もり違いで据え置きだった)');
for (const s of [6, 7, 8, 9, 12, 13, 14, 15, 16]) {
  const v = getScale(s);
  // 2026/12/19 是正でS6・S8のbossAtkは1.3未満になったため下限を1.2へ
  check(v.bossHp >= 1.3 && v.bossAtk >= 1.2, `ステージ${s}のボスはHP×${v.bossHp}・こうげき×${v.bossAtk}`);
}
check(getScale(17).bossHp === 0.945 && getScale(17).bossAtk === 1.15,
  'ステージ17ボス(菌王)はHP-10%(bossHp1.05→0.945、2026/12/24 推奨案)・bossAtk1.15は不変');
// 2026/12/13 追加指示: ステージ13以降の道中の敵をもっと上げる
check(getScale(13).hp === 3.35 && getScale(13).atk === 2.35, 'ステージ13の雑魚はHP×3.35・こうげき×2.35(2026/12/14 硬さ調整)');
check(getScale(16).hp === 3.45 && getScale(16).atk === 2.55, 'ステージ16の雑魚はHP×3.45・こうげき×2.55(2026/12/14 硬さ調整)');
check(getScale(17).hp === 3.40 && getScale(17).atk === 2.65, 'ステージ17の雑魚はHP×3.40・こうげき×2.65(2026/12/14 硬さ調整)');

// 2026/12/14 硬さ調整: 中盤〜終盤の雑魚HPと、余地のある帯のボスHPを上げる。
// S12・S17・S11のボスHPは据え置き、こうげき倍率は全帯不変。
const HARDNESS_HP = { 6: [1.45, 1.35], 7: [1.65, 1.40], 8: [1.85, 1.40], 9: [2.35, 1.45],
  11: [2.75, 1.00], 12: [3.00, 1.40], 13: [3.35, 1.65], 14: [3.15, 1.60],
  15: [3.25, 1.60], 16: [3.45, 1.55], 17: [3.40, 0.945] }; // S17は2026/12/24に菌王HP-10%
for (const [s, [hp, bossHp]] of Object.entries(HARDNESS_HP)) {
  const v = getScale(Number(s));
  check(v.hp === hp && v.bossHp === bossHp,
    `ステージ${s}の硬さ: 雑魚HP×${hp}・ボスHP×${bossHp}`);
}

console.log('=== scaleEnemyHp ===');
check(scaleHp(100) === 150, 'stageNoなし: 100→150(従来どおり×1.5)');
check(scaleHp(100, 5) === 150, 'ステージ5: 100→150(現行維持)');
check(scaleHp(100, 1) === 128, 'ステージ1: 100→128(×1.5×0.85、やわらかく)');
check(scaleHp(65, 3) === 83, 'ステージ3いちごスライム: 65→83(変更前98)');
check(scaleHp(132, 12) === 594, 'ステージ12プレッツェルの騎士: 132→594');
check(scaleHp(64, 12) === 288, 'ステージ12毒きのこ(雑魚配置): 64→288');
check(scaleHp(100, 101) === 150, 'イベント101: 100→150(対象外)');

console.log('=== 配線 ===');
const maze = read('js/maze-generate.ts');
const battleScene = read('js/battle-scene.ts');
const battleUi = read('js/battle-ui.ts');
const battleEffects = read('js/battle-effects.ts');
check(maze.includes("window.scaleEnemyHp(type.baseHp, (typeof currentStageNo === 'number' ? currentStageNo : null))"),
  'フィールドの雑魚出現にステージ倍率が掛かる');
check(maze.includes('getEnemyStageScale((typeof currentStageNo') && maze.includes('!boost'),
  'ボスHP倍率はメインステージだけ(boost=ボスラッシュ・無限の島は対象外)');
check(maze.includes('rewardBaseHp: Math.round(baseType.baseHp * hpMult * hpBoost)'),
  'ボスの経験値・コイン基準は倍率適用前で固定(報酬仕様は不変)');
check(battleScene.includes('window.scaleEnemyHp(type.baseHp, stageNo)'),
  '戦闘中の増援にもステージ倍率が掛かる');
check(battleScene.includes('window.scaleEnemyHp(type.baseHp) : type.baseHp;\n      seaGroup.push('),
  '海上の敵船の増援には掛けない');
check((battleUi.match(/enemyStageAtkMultFor\(e\)/g) || []).length >= 4,
  '敵こうげき(通常・必殺・追撃・こんらん)全部に倍率が掛かる');
for (const flag of ['isArenaBattle', 'isCoopBattle', 'isSeaEncounter', 'isInfiniteEnemy', 'isBossRush', 'isMimic', 'isNightmareClown']) {
  check(battleUi.includes(flag), `こうげき倍率の対象外に ${flag} がある`);
}
check(battleEffects.includes('getEnemyStageScale((typeof currentStageNo'),
  '菌王の形態変化後もボスHP倍率がそろう');
check(read('js/config.ts').includes('(window as any).getEnemyStageScale = getEnemyStageScale;'),
  'getEnemyStageScale が window へ公開されている');

console.log('=== 種族定義は不変(仲間・報酬・捕獲に影響しない) ===');
const typesSrc = stripTypes('js/models-enemy-types.ts');
const types = evalDecls(typesSrc, ['ENEMY_TYPES']).ENEMY_TYPES;
const marron = types[CFG.STAGE_BOSS_TYPE_IDX[12]];
check(marron.name === 'マロンライダー' && marron.baseHp === 420 && marron.atk === 36 && marron.captureBaseHp === 378,
  'マロンライダーの種族定義は不変(baseHp420・atk36・captureBaseHp378)');
const pretzel = types[34];
check(pretzel.baseHp === 132 && pretzel.atk === 22, 'プレッツェルの騎士の種族定義は不変');
// マロンライダーの実数値: HP=420×7.7×1.40=4528(第2形態で同量復活し総計9056)、
// 必殺平均=攻撃58×ENEMY_ATK_MULT0.75×bossAtk1.45×乱数平均1.05×必殺2.35≒156
// (2026/12/14 終盤ボス威力引き上げ。変更前はbossAtk1.55・必殺2.2で約147)。
const marronHp = Math.round(marron.baseHp * 7.7 * getScale(12).bossHp);
check(marronHp === 4528, `マロンライダーの出現HPは4528(第2形態込み総計9056): ${marronHp}`);
const marronUltAvg = Math.round(marron.atk * 1.6) * 0.75 * getScale(12).bossAtk * 1.05 * 2.35;
check(marronUltAvg > 148 && marronUltAvg < 164, `マロンライダーの必殺平均は約156: ${marronUltAvg.toFixed(1)}`);

// 2026/12/16 序盤のやわらかさ調整: ボス出現HPの実数値と報酬基準の固定
const bossHpOf = (stage, mult) => Math.round(types[CFG.STAGE_BOSS_TYPE_IDX[stage]].baseHp * mult * getScale(stage).bossHp);
check(bossHpOf(1, 3.3) === 208, `ステージ1ケーキ王の出現HPは208(変更前231): ${bossHpOf(1, 3.3)}`);
check(bossHpOf(2, 5.0) === 428, `ステージ2羊羹将軍の出現HPは428(変更前475): ${bossHpOf(2, 5.0)}`);
check(bossHpOf(3, 5.5) === 569, `ステージ3ココナッツ大将軍の出現HPは569(変更前633): ${bossHpOf(3, 5.5)}`);
check(maze.includes('rewardBaseHp: mimicStats.rewardHp'),
  'ミミック・板チョコの報酬基準はやわらかくする前のHPで固定');
check(read('js/config.ts').includes('Math.max(1, stageScale.bossHp)'),
  '悪夢ピエロの報酬基準はやわらかくする前で固定');

if (failures > 0) { console.log(`\n${failures}件失敗`); process.exit(1); }
console.log('\n全て合格');
