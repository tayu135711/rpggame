/**
 * クラーケン大王 全攻撃全体化 (2026/12/21 ユーザー決定)。
 * 通常攻撃・とくぎ・必殺のすべてが全体攻撃。進化形「深海のクラーケン大王」
 * とEX「怒りのクラーケン大王」・ボスラッシュも同じ種族定義で同じ扱い。
 * 敵・仲間・アリーナ敵・協力の通常攻撃も全体。対戦(PvP)は既存仕様
 * 「全体攻撃も対戦では単体」の例外を維持し、表示にも明記する。
 * 総攻撃/連携は全員で1体に集中する既存仕様のまま。
 * 1体あたり威力は全体化の代償で落とす(sim前後は報告に明記)。
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const config = read('js/config.ts');
const types = read('js/models-enemy-types.ts');
const battleUi = read('js/battle-ui.ts');
const battleCmd = read('js/battle-commands.ts');
const coop = read('js/coop-battle.ts');
const onlineHub = read('js/online-hub.ts');
const onlineRoom = read('js/online-room.ts');
const dex = read('js/island-dex.ts');
const index = read('index.html');
const sim = read('scripts/sim-enemy-balance.cjs');

let passed = 0, failed = 0;
function check(label, ok, detail) {
  if (ok) { passed++; console.log(`  [PASS] ${label}`); }
  else { failed++; console.log(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); }
}

console.log('== 種族・倍率・技定義 ==');
check('allAttacksAoe はクラーケン大王だけ',
  (types.match(/allAttacksAoe: true/g) || []).length === 1
  && types.includes("name: 'クラーケン大王'")
  && types.includes("evolvedName: '深海のクラーケン大王'"));
check('通常全体倍率0.55・とくぎ全体倍率0.8',
  config.includes('const ALL_ATTACKS_AOE_NORMAL_MULT = 0.55;')
  && config.includes('const ALL_ATTACKS_AOE_SKILL_MULT = 0.8;'));
check('判定ヘルパーが進化形・EX名でも効く(旧スナップショット対策)',
  config.includes("name === '深海のクラーケン大王'")
  && config.includes("name === '怒りのクラーケン大王'"));
check('第2とくぎは全体回復から全体攻撃「触手の大波」へ',
  config.includes("'クラーケン大王':     { role: 'attack', name: '触手の大波', dmgMult: 0.8, aoe: true")
  && !config.includes('クラーケンの恵み')
  && !index.includes('クラーケンの恵み'));
check('必殺は全体+どくのまま',
  types.includes("ultimateDesc: '触手で全体攻撃。どくにする'")
  && types.includes("allyUltimateDesc: '触手で全体攻撃。強いどく（毎ターン最大HP8%）'"));
check('ボス台詞が回復前提でない',
  config.includes("skill: ['触手の大波を みせよう……']")
  && !config.includes('大王の 恵みを みせよう'));

console.log('== 敵側(通常・のしかかり・追撃・とくぎ) ==');
check('敵全体経路がある', battleUi.includes('async function performAllAttacksAoeEnemyAction('));
check('敵通常・追撃が全体経路へ入る',
  battleUi.includes("const allAttacksAoe = typeof isAllAttacksAoeType === 'function' && isAllAttacksAoeType(e.type);")
  && battleUi.includes('await performAllAttacksAoeEnemyAction(e, alive, skill, !!useBodySlam, followUpMult, enemyElement, mesh);'));
check('敵とくぎは自己回復でなく第2とくぎと同じ全体攻撃',
  battleUi.includes('if (allAttacksAoe && skill) {')
  && battleUi.includes('ALLY_SKILL_PROFILES[e.type.name]'));
check('敵全体はかばう集約・かばう役死亡後は各自受け',
  battleUi.includes('if (coverer && target !== coverer && coverer.hp > 0) {')
  && battleUi.includes('coverPending += coveredDmg;'));
check('敵全体の反撃は行動IDで1行動1回に寄せる',
  battleUi.includes('window.maybeCounterStanceAttack(target, e, counterActionId);')
  && battleUi.includes('window.maybeCounterStanceAttack(coverer, e, counterActionId);'));
check('敵全体は反撃で倒れたら残りに当たらない',
  battleUi.includes('if (!battleState || e.hp <= 0 || (e as { alive?: boolean }).alive === false) break;'));

console.log('== 仲間側(通常・王冠追撃) ==');
check('仲間通常全体経路がある', battleCmd.includes('async function executeAllAttacksAoeNormalAttack('));
check('仲間通常が全体経路へ入る',
  battleCmd.includes("if (!element && typeof isAllAttacksAoeType === 'function' && isAllAttacksAoeType(fighter.typeRef, fighter.name)) {"));
check('王冠追撃も全体',
  battleCmd.includes('もう1回 全体こうげき！')
  && (battleCmd.match(/await runWave\(\);/g) || []).length === 2);
check('仲間全体はアリーナ敵かばう集約・直接生存者だけ追加効果',
  battleCmd.includes('if (coverer && target !== coverer && coverer.hp > 0) {')
  && battleCmd.includes('const directSurvivors = directTargets.filter((t: BattleEnemy) => t.hp > 0);'));

console.log('== アリーナ・協力・対戦 ==');
check('アリーナ敵通常も全体',
  battleUi.includes("const arenaAllAttacksAoe = typeof isAllAttacksAoeType === 'function' && isAllAttacksAoeType(e.type);")
  && battleUi.includes("logAction(e.type.name, '全体こうげき'"));
check('アリーナ必殺のダメージ0・どくなしを補う',
  onlineHub.includes('dmgMult: (typeof skill.dmgMult === \'number\' && skill.dmgMult > 0) ? skill.dmgMult : 0.8,')
  && onlineHub.includes('poisonChance: (typeof skill.poisonChance === \'number\') ? skill.poisonChance : 0.35,'));
check('協力通常も全体(ボス+しもべ、aoeHit再生)',
  coop.includes('const coopAllAttacksAoe = typeof isAllAttacksAoeType === \'function\'')
  && coop.includes('const aoeDmg = Math.max(1, Math.round(dmg * ALL_ATTACKS_AOE_NORMAL_MULT));')
  && coop.includes('{ aoeHit: true }'));
check('対戦は既存仕様どおり単体例外',
  onlineRoom.includes('全体攻撃も対戦では単体が仕様')
  && onlineRoom.includes('※対戦では単体'));

console.log('== 表示・sim ==');
check('通常攻撃ボタンが全体攻撃表示になる(スマホ横持ちで省略されない短さ)',
  battleUi.includes("setCmdLabel(btnNormalAtk, normalAoe ? '全体攻撃' : 'こうげき');"));
check('図鑑とくせいに全攻撃全体(対戦例外つき)',
  dex.includes('type.allAttacksAoe')
  && config.includes('とくせい「全攻撃全体」：こうげき・とくぎ・必殺のすべてが全体こうげき（部屋コード対戦では単体）'));
check('あそびかたに1文追随',
  index.includes('クラーケン大王は、こうげき・とくぎ・必殺のすべてが全体こうげきです（部屋コード対戦では単体）。'));
check('simが全体化を再現する',
  sim.includes('boss.allAttacksAoe')
  && sim.includes('CFG.ALL_ATTACKS_AOE_NORMAL_MULT')
  && sim.includes('CFG.ALL_ATTACKS_AOE_SKILL_MULT'));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
