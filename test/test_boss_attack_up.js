/**
 * test_boss_attack_up.js — ボス攻撃力引き上げ・終盤ボスのデバフ無効・技の溜め固定
 * (2026/12/13 追加)
 *
 * ユーザー指示: ボスの攻撃をもっと上げる(HP500で200ぐらい削れる水準)、
 * ボスの技モーションに溜めを作る、終盤のボスはデバフ無効。
 *  - 必殺倍率は帯別(序盤1.3・中盤1.8・終盤2.35、S17菌王だけ2.0)、S11おにぎりロードは不変
 *  - bossAtk は中盤以降だけ小幅に上げる(序盤・S11は不変)
 *  - ステージ12以降のメインステージボスは能力低下と阻害が効かない
 *    (協力・アリーナ・ボスラッシュ等は対象外、表示は「デバフ無効」バッジ)
 *  - ボス級の攻撃とくぎ・のしかかりは攻撃前に溜めの間(650ms)が入る
 *
 * 実行: node test/test_boss_attack_up.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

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

// config.ts の該当定義だけを評価する
const configSrc = stripTypes('js/config.ts');
function extractBlock(re) {
  const m = configSrc.match(re);
  if (!m) throw new Error(`定義が見つからない: ${re}`);
  return m[0];
}
const ctx = { window: {}, console };
vm.createContext(ctx);
vm.runInContext([
  extractBlock(/const ENEMY_STAGE_SCALE[\s\S]*?\n};/),
  extractBlock(/const BOSS_ULTIMATE_DMG_MULT = [0-9.]+;/),
  extractBlock(/function bossUltimateDmgMultForStage[\s\S]*?\n}/),
  extractBlock(/const LATE_BOSS_DEBUFF_IMMUNE_STAGE = [0-9]+;/),
  extractBlock(/function isDebuffImmuneBoss[\s\S]*?\n}/),
  extractBlock(/const HIDDEN_BOSS_ULTIMATE_DAMAGE = [0-9e.]+;/),
  extractBlock(/function isHiddenBossUltimate[\s\S]*?\n}/),
  extractBlock(/function bossUltimateChargeChanceForStage[\s\S]*?\n}/),
  'globalThis.__out = { ENEMY_STAGE_SCALE, bossUltimateDmgMultForStage, isDebuffImmuneBoss, LATE_BOSS_DEBUFF_IMMUNE_STAGE, HIDDEN_BOSS_ULTIMATE_DAMAGE, isHiddenBossUltimate, bossUltimateChargeChanceForStage };',
].join('\n'), ctx);
const { ENEMY_STAGE_SCALE, bossUltimateDmgMultForStage, isDebuffImmuneBoss, HIDDEN_BOSS_ULTIMATE_DAMAGE, isHiddenBossUltimate, bossUltimateChargeChanceForStage } = ctx.__out;

// 必殺倍率の帯
check(bossUltimateDmgMultForStage(1) === 1.3 && bossUltimateDmgMultForStage(5) === 1.3, '序盤(S1〜5)の必殺倍率は従来1.3');
check(bossUltimateDmgMultForStage(6) === 1.8 && bossUltimateDmgMultForStage(9) === 1.8, '中盤(S6〜9)の必殺倍率は1.8');
check(bossUltimateDmgMultForStage(11) === 1.3, 'S11おにぎりロードの必殺倍率は従来1.3(水準不変)');
check(bossUltimateDmgMultForStage(12) === 2.35 && bossUltimateDmgMultForStage(16) === 2.35, '終盤(S12〜16)の必殺倍率は2.35(2026/12/14 終盤ボス威力引き上げ)');
check(bossUltimateDmgMultForStage(17) === 2.0, 'S17菌王の必殺倍率は2.0(2026/12/24 少しやさしく・推奨案)');
check(bossUltimateDmgMultForStage(101) === 1.3 && bossUltimateDmgMultForStage(null) === 1.3, 'イベント・メイン外は従来1.3');

// S12マロンライダーの必殺がHP500で200前後になること(素の必殺・第2形態)
const marronAtk = 36; // models-enemy-types.ts の atk
// 出現時にatk×1.6された値が e.type.atk になる
const ultBase = marronAtk * 1.6 * 0.75 * ENEMY_STAGE_SCALE[12].bossAtk * bossUltimateDmgMultForStage(12);
check(ultBase > 140 && ultBase < 155, `S12必殺の素ダメージが約147(計算値${ultBase.toFixed(0)}、2026/12/19是正前約162)`);
check(ultBase * 1.25 > 175, `S12第2形態の必殺は約184(計算値${(ultBase * 1.25).toFixed(0)})`);

// bossAtk の引き上げ範囲
check(ENEMY_STAGE_SCALE[11].bossAtk === 1.0, 'S11ボスのbossAtkは不変');
// 2026/12/19 是正: simの装備過大評価で引き上げ過ぎていた帯を戻した(config.ts参照)。
// 回復なしでは勝てない水準は維持し、S13は据え置き。S16は2026/12/20に必殺追撃込み再測で1.75へ是正。
check(ENEMY_STAGE_SCALE[12].bossAtk === 1.45 && ENEMY_STAGE_SCALE[13].bossAtk === 2.00
  && ENEMY_STAGE_SCALE[14].bossAtk === 1.70 && ENEMY_STAGE_SCALE[15].bossAtk === 1.60
  && ENEMY_STAGE_SCALE[16].bossAtk === 1.75 && ENEMY_STAGE_SCALE[17].bossAtk === 1.15,
  '終盤ボス(S12〜17)のbossAtkが是正後の回復必須水準(2026/12/19・S16は12/20)');
check(ENEMY_STAGE_SCALE[6].bossAtk === 1.20 && ENEMY_STAGE_SCALE[8].bossAtk === 1.28
  && ENEMY_STAGE_SCALE[9].bossAtk === 1.38,
  '中盤ボス(S6・8・9)のbossAtkは是正後の値(2026/12/19)');
check(ENEMY_STAGE_SCALE[1].bossAtk === 0.90 && !ENEMY_STAGE_SCALE[5], '序盤はS1〜3だけやわらかく(bossAtk×0.90、2026/12/16)、S4・5は倍率表に無く従来どおり');

// デバフ無効の判定
check(isDebuffImmuneBoss({ isBoss: true }, 13) === true, 'S13ボスはデバフ無効');
check(isDebuffImmuneBoss({ isBoss: true }, 17) === true, 'S17ボスはデバフ無効');
check(isDebuffImmuneBoss({ isGuardBoss: true }, 14) === true, 'S14衛兵ボスもデバフ無効');
check(isDebuffImmuneBoss({ isBoss: true }, 12) === true, 'S12ボスもデバフ無効');
check(isDebuffImmuneBoss({ isBoss: true }, 11) === false, 'S11ボスは対象外');
check(isDebuffImmuneBoss({ isBoss: false }, 15) === false, 'S15雑魚は対象外');
check(isDebuffImmuneBoss({ isBoss: true, isBossRush: true }, 15) === false, 'ボスラッシュは対象外');
check(isDebuffImmuneBoss({ isBoss: true, isArenaBattle: true }, 15) === false, 'アリーナは対象外');
check(isDebuffImmuneBoss({ isBoss: true }, 101) === false, 'イベントは対象外');

// 配線(判定・表示・溜め)
const battleUi = read('js/battle-ui.ts');
const battleCommands = read('js/battle-commands.ts');
const party = read('js/party.ts');
check(battleUi.includes('bossUltimateDmgMultForStage'), '必殺ダメージが帯別倍率を使う');
check(battleUi.includes('デバフ無効') && battleUi.includes('isDebuffImmuneBoss'), '敵HPバーに「デバフ無効」バッジが出る');
check(battleUi.includes('bossSkillCharge') && battleUi.includes('await wait(650)'), 'ボスの攻撃とくぎ・のしかかりに溜めの間がある');
check(battleCommands.includes('isDebuffImmuneTarget'), '味方とくぎ・必殺のデバフ判定に無効が入る');
check(party.includes('isDebuffImmuneTarget'), '装備の攻撃時デバフにも無効が入る');
check(read('index.html').includes('ステージ12以降のボスはデバフ無効'), 'あそびかたにデバフ無効の説明がある');
check(!read('js/config.ts').includes('（終盤ボス無効）'), '確率表示に終盤ボス無効の注記はない（技説明の短縮。バッジとあそびかたで知らせる）');

// 裏ボス必殺2000(ゴーレムと龍だけ)
check(HIDDEN_BOSS_ULTIMATE_DAMAGE === 2000, '裏ボス必殺は固定2000');
check(isHiddenBossUltimate({ type: { name: 'ロックゴーレム' } }), 'ロックゴーレムが対象');
check(isHiddenBossUltimate({ type: { name: 'おこげ龍' } }), 'おこげ龍が対象');
check(!isHiddenBossUltimate({ type: { name: 'マロンライダー' } }), 'その他のボスは対象外');
check(battleUi.includes('isHiddenBossUltimate'), '必殺ダメージに裏ボス固定2000が配線されている');
check(read('js/models-enemy-types.ts').includes('味方全員に2000ダメージ'), '図鑑等の必殺説明に2000と明記');
// 必殺頻度
check(bossUltimateChargeChanceForStage(3, false) === 0.15 && bossUltimateChargeChanceForStage(3, true) === 0.2, '序盤のため抽選は従来15%/20%');
check(bossUltimateChargeChanceForStage(6, false) === 0.25 && bossUltimateChargeChanceForStage(12, true) === 0.35, '中盤以降のため抽選は25%/35%');
check(bossUltimateChargeChanceForStage(11, false) === 0.15, 'S11おにぎりロードは従来どおり');
check(battleUi.includes('bossUltimateChargeChanceForStage'), 'ため抽選が帯別頻度を使う');
// かばう全体対応
check(battleUi.includes('ultCoverer') && battleUi.includes('みんなを かばった'), '全体必殺がかばう1人に集まる');
// 2026/12/16 追随(かばう反撃は攻撃ごとに1回): 全体大技の全対象で同じ
// counterActionId を渡し、集約先のかばう反撃を1回に束ねる形になった。
// aoe+counterable でかばう対象であること自体は不変。
check(/\{ counterable: true, aoe: true, counterActionId: `boss-big-\$\{state\.turn\}` \}/.test(read('js/coop-battle.ts')), '協力の全体必殺もかばう対象');
check(read('js/config.ts').includes('全体も自分に集まる'), 'とくぎ説明にかばう全体対応を明記');
// ゴーレム第2形態・反撃
const configAll = read('js/config.ts');
check(configAll.includes('82: { // ロックゴーレム') && configAll.includes('defMult: 0.75'), 'ゴーレム第2形態は防御アップ(受けるダメージ×0.75)');
check(read('js/party.ts').includes('golemCounter') && read('js/party.ts').includes('(enemy as any).isPhase2'), 'ゴーレムは第2形態から反撃を始める');
check(battleUi.includes("label: '反撃'"), '反撃バッジで表示される');
check(read('index.html').includes('味方全員に2000ダメージ'), 'あそびかたに裏ボス必殺2000の説明がある');
check(configAll.includes('81: { // おこげ龍'), 'ドラゴンにも第2形態がある');
check((configAll.match(/colorIntensity: 0,/g) || []).length >= 2, 'ゴーレムとドラゴンは形態間で色味が同じ(再着色なし)');
check(battleUi.includes('hiddenUltFired') && battleUi.includes('全体2000ダメージが来る'), '裏ボスは3ターン目に必ずためて必殺2000(かばう必須)');
check(read('js/models-enemy-types.ts').includes('かばうで1人に集めないと全滅級'), '必殺説明にかばう必須と明記');
check(battleUi.includes('まねて返した') && battleUi.includes('lastAllySkill'), 'ドラゴンが味方の技をまねて返す');
check(!battleUi.includes('かばうを貫通する'), 'かばうはドラゴンにも通用(貫通なし)');
check(battleUi.includes('lastEnemySkill') && battleUi.includes('actLast'), 'まねるは一番遅く敵の技をまねる');
check(read('js/config.ts').includes('うらみのまねっこ'), '捕獲できるボス(あおカニ大王)にもまねる');

if (failures > 0) { console.log(`\n${failures}件失敗`); process.exit(1); }
console.log('\n全て合格');
