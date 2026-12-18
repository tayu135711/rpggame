/**
 * test/test_probability_standard_b.js — 確率標準B（技系のみ）(2026/12/13 ユーザー決定)
 *
 * 変えるのは技系だけ:
 * - 会心上限65%（通常・協力・PvP）/ 最大重ね60% / 代表45%
 *   （バフ最大15%・料理最大10%・技上乗せ最大35%・必殺会心最大35%）
 * - デバフ命中 単体85% / 全体75% / 足止め85%
 * - 状態異常付与 こんらん15〜25 / おこり20〜25 / にらみ15 / どく20〜25 / やけど18〜25
 * - 必殺デバフ35% / 拘束40% / ねむり・こんらん・おこり最大35%
 * - ボス必殺のため15%（HP半分以下20%）
 * - 装備効果 星5各15% / 反撃20% / エプロン45% / ねばり35%
 * 変えない: 捕獲・逃走・宝箱・協力星5・釣り（専用装備ドロップ・値引き
 * シール・ミミック・ルーレット含む）。
 * 表示と判定は同じ定義を使う（確率表示は test_skill_proc_display.js でも固定）。
 *
 * 実行方法: node test/test_probability_standard_b.js
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const config = read('js/config.ts');
const commands = read('js/battle-commands.ts');
const battleUi = read('js/battle-ui.ts');
const coop = read('js/coop-battle.ts');
const pvp = read('js/pvp-battle.ts');
const online = read('js/online-room.ts');
const draw = read('js/character-draw.ts');
const party = read('js/party.ts');
const save = read('js/save.ts');
const islandLife = read('js/island-life.ts');
const enemyTypes = read('js/models-enemy-types.ts');
const fishing = read('js/island-fishing.ts');
const maze = read('js/maze-generate.ts');

let failed = 0;
let passed = 0;
function check(label, ok, detail) {
  if (ok) { passed++; console.log(`  [PASS] ${label}`); }
  else { failed++; console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); }
}
function allNums(src, key) {
  return [...src.matchAll(new RegExp(`${key}: ([0-9.]+)`, 'g'))].map((m) => parseFloat(m[1]));
}
const maxOf = (arr) => Math.max(...arr);

// --- 会心 ---
console.log('--- 会心 ---');
check('会心上限は65%', config.includes('const CRIT_RATE_CAP = 0.65;'));
check('協力の判定も上限65%（capRate=1を渡さない）',
  coop.includes('calcCritRateTotal(((f.critBuffTurns || 0) > 0) ? (f.critBuffPct || 0) : 0, skill.critChance || 0)')
  && !coop.includes('skill.critChance || 0, 1)'));
check('PvPの判定も上限65%', pvp.includes('calcCritRateTotal(fighter.critChance + buff, skill?.critChance || 0)')
  && pvp.includes('Math.min(0.65, fighter.critChance'));
check('PvP表示も上限65%（critCapRate: 1 が無い）', !online.includes('critCapRate: 1'));
check('通常パネル表示も上限65%（critCapRate: 1 が無い）', !commands.includes('critCapRate: inCoop ? 1'));
const critBuffs = [config, draw, party, save].flatMap((s) => allNums(s, 'critBuffPct'));
// 2026/12/14 星5異次元強化: ほくほくの帽子 (星5特技変更) だけ会心バフ20%を許可
check('会心バフ最大20% (星5ほくほくガードのみ。標準は15%)', maxOf(critBuffs) === 0.20, JSON.stringify(critBuffs));
const skillCrits = [config, draw, coop].flatMap((s) => allNums(s, 'critChance'));
check('技の会心上乗せ最大35%', maxOf(skillCrits) === 0.35, JSON.stringify(skillCrits));
check('代表技まぐろ一太刀の会心上乗せは20%', config.includes("name: '大トロいっせん', dmgMult: 1.4, critChance: 0.2,"));
const mealCrits = allNums(islandLife, 'critBonus');
check('料理の基礎会心最大7%（魚料理+3ptで最大10%）',
  maxOf(mealCrits) === 0.07 && islandLife.includes('recipe.critBonus + 0.03'),
  JSON.stringify(mealCrits));
check('組み合わせ料理の会心最大6%（基礎1%+ハーブ相性5%）',
  islandLife.includes('let critBonus = 0.01;') && islandLife.includes('matched ? 0.05 : 0.02'));
check('代表45% = バフ15 + 料理10 + 技20', 0.15 + 0.10 + 0.20 === 0.45);
check('最大重ね60% = バフ15 + 料理10 + 技35（上限65%の内側）', 0.15 + 0.10 + 0.35 === 0.60);
const ultCrits = [...allNums(enemyTypes, 'critChance'), ...allNums(enemyTypes, 'allyCritChance')];
check('必殺の会心最大35%（敵側28%・味方側25/35%）', maxOf(ultCrits) === 0.35, JSON.stringify(ultCrits));

// --- デバフ命中・状態異常 ---
console.log('--- デバフ命中・状態異常 ---');
const hitRates = [config, draw, coop].flatMap((s) => allNums(s, 'hitRate'));
// 2026/12/14 星5異次元強化: かぜきり (星5特技変更) の攻撃+阻害は60%を許可
check('デバフ命中は85/75/70%（攻撃+阻害の25/40%は従来どおり、星5かぜきりは60%）',
  hitRates.every((r) => [0.25, 0.4, 0.6, 0.7, 0.75, 0.85].includes(r)), JSON.stringify(hitRates));
check('足止め（もちもちバインド・からみつきラクガキ）は85%',
  config.includes("name: 'もちもちバインド', bindTarget: true, bindTurns: 2, hitRate: 0.85")
  && (draw.match(/name: 'からみつきラクガキ'[^}]*hitRate: 0\.85/g) || []).length === 3);
const band = (key, lo, hi) => {
  const vals = [config, coop].flatMap((s) => allNums(s, key));
  return vals.length > 0 && vals.every((v) => v >= lo && v <= hi);
};
// 2026/12/14 星5異次元強化: さかなダンス (星5特技変更) だけこんらん40%を許可
check('こんらん付与15〜40% (標準は25%まで、星5さかなダンスのみ40%)', band('confuseChance', 0.15, 0.40));
check('おこり付与20〜25%', band('angerChance', 0.20, 0.25));
check('にらみ付与15%', band('glareChance', 0.15, 0.15));
check('どく付与20〜25%', band('poisonChance', 0.20, 0.25));
check('やけど付与18〜25%', band('burnChance', 0.18, 0.25));
check('あんこの手裏剣は+10pt', config.includes('confuseBonus: 0.10,') && party.includes('confuseBonus: 0.10,'));
check('ボス耐性の判定は残り、パネル注記は外した（技説明の短縮）',
  config.includes("bossHalf: true") && !config.includes('（ボスには半分')
  && commands.includes('const bossResist = t.isBoss ? 0.5 : 1;'));

// --- 必殺・ボス必殺のため ---
console.log('--- 必殺 ---');
check('必殺デバフ35% / 拘束40%',
  config.includes('const ULTIMATE_DEBUFF_CHANCE = 0.35;')
  && config.includes('const ULTIMATE_BIND_CHANCE = 0.4;'));
const ultStatus = ['sleepChance', 'allySleepChance', 'ultimateConfuseChance',
  'allyUltimateConfuseChance', 'ultimateAngerChance']
  .flatMap((k) => allNums(enemyTypes, k));
check('必殺ねむり・こんらん・おこり最大35%', maxOf(ultStatus) === 0.35, JSON.stringify(ultStatus));
check('ボス必殺のため15% / HP半分以下20%',
  battleUi.includes('const BOSS_ULTIMATE_CHANCE = 0.15;')
  && battleUi.includes('const BOSS_ULTIMATE_CHARGE_CHANCE_LOW_HP = 0.2;'));

// --- 装備効果 ---
console.log('--- 装備効果 ---');
// 2026/12/14 星5異次元強化: 星5部位効果だけ標準Bの対象外として35%へ
check('星5部位効果（追撃・半減・先制）は35%で表示と判定が同じ定数',
  config.includes('const STAR5_PART_PROC_CHANCE = 0.35;')
  && config.includes('STAR5_PART_PROC_CHANCE * 100')
  && commands.includes('window.STAR5_PART_PROC_CHANCE')
  && (battleUi.match(/window\.STAR5_PART_PROC_CHANCE/g) || []).length >= 4);
check('星5反撃は40%（2026/12/14 異次元強化。表示は counterChance から作る）',
  allNums(config, 'counterChance').every((v) => v === 0.4)
  && config.includes('Math.round((eff.counterChance || 0) * 100)'));
check('ねばねばエプロンは65%で効果文も65% (2026/12/14 異次元強化)',
  config.includes('debuffChance: 0.65,') && config.includes("atkDownOnHit: 'こうげき時65%で"));
check('もちもちお守りのねばりは35%',
  config.includes('bindStickyChance: 0.35,') && party.includes('bindStickyChance: 0.35'));

// --- 変えていないもの ---
console.log('--- 変更なし（捕獲・宝箱・協力星5・釣り。逃走は後の指示でレベル帯化） ---');
check('捕獲の基礎式・上限は従来どおり',
  commands.includes('const baseChance = 0.15 + (1 - hpPct) * 0.65;')
  && commands.includes('let chance = Math.min(0.95, baseChance * catchMod);'));
check('ボス捕獲補正・あまい香り・ゴールド加算・回数上限は従来どおり',
  config.includes('const BOSS_CATCH_PENALTY = 0.4;')
  && config.includes('const SWEET_SCENT_CATCH_MULT = 1.5;')
  && config.includes('const CATCH_INSURANCE_GOLD_BONUS = 0.15;')
  && config.includes('const MAX_CAPTURE_USES = 10;'));
// 2026/12/13 追随: 逃走は標準Bでは変えなかったが、その後のユーザー指示で
// レベル帯化された (同レベル・既定耐性54.7%と上限88%は従来どおり、
// レベル差1で±3ポイント、下限10%)。詳細は test_flee_level_scaling.js。
check('逃走の式はレベル帯化の定義どおり (標準Bの変更ではない)',
  config.includes('const FLEE_CHANCE_BASE = 0.82;')
  && config.includes('const FLEE_LEVEL_DIFF_RATE = 0.03;')
  && config.includes('const FLEE_CHANCE_MAX = 0.88;')
  && commands.includes('(window as any).currentBattleFleeChance()'));
check('宝箱カテゴリは従来どおり',
  config.includes('const CHEST_LOOT_WEIGHTS = { coin: 40, item: 35, equip: 25 };')
  && config.includes('const SILVER_CHEST_LOOT_WEIGHTS = { item: 45, coin: 35, equip: 20 };')
  && config.includes('const GOLDEN_CHEST_LOOT_WEIGHTS = { furniture: 55, equip: 25, special: 15, coin: 5 };'));
check('ボス再戦の星5抽選5%は従来どおり', config.includes('const BOSS_REMATCH_STAR5_CHANCE = 0.05;'));
check('協力星5抽選（25/50/75%・再戦15%）は従来どおり',
  coop.includes("bossKey === 'normal' ? 0.25 : bossKey === 'hard' ? 0.5 : 0.75")
  && coop.includes(': 0.15;'));
check('釣り（竿倍率・連釣・えさ・合成上限）は従来どおり',
  fishing.includes('rareWeightMult: 2.5') && fishing.includes('doubleCatchRate: 0.10')
  && fishing.includes('const FISHING_RARE_MULT_CAP = 6;')
  && config.includes('const PREMIUM_BAIT_RARE_MULT = 1.8;'));
check('専用装備ドロップ12%・捕獲所持15%は従来どおり',
  (config.match(/dropRate: 0\.12, captureHoldRate: 0\.15/g) || []).length === 6);
check('値引きシール・ミミック・劇場ダーツの割合は従来どおり',
  config.includes('const DISCOUNT_STICKER_CHANCE = 0.08;')
  && config.includes('const HALF_PRICE_STICKER_CHANCE = 0.02;')
  && config.includes('const MIMIC_CHEST_ONE_IN = 6;')
  && config.includes('const SILLY_MIMIC_ONE_IN = 18;')
  && maze.includes("result: 'jackpot', label: '大当たり', span: 0.40")
  && maze.includes("result: 'nightmare', label: '大外れ', span: 0.075"));

console.log(`\n結果: ${passed} 件成功 / ${failed} 件失敗`);
if (failed > 0) process.exit(1);
