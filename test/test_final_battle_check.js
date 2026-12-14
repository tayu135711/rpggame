/**
 * test/test_final_battle_check.js — 最後のリリース前点検(戦闘・カメラ・数値表示)
 * 2026/12/14 点検で見つけて直した配線漏れ・表示ずれを固定する。
 * 実行方法: node test/test_final_battle_check.js
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const battleUi = read('js/battle-ui.ts');
const battleCommands = read('js/battle-commands.ts');
const battleCoop = read('js/battle-coop.ts');
const battleCamera = read('js/battle-camera.ts');
const config = read('js/config.ts');
const coopBattle = read('js/coop-battle.ts');
const enemyTypes = read('js/models-enemy-types.ts');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// 1. 飴の大龍の必殺説明のやけど確率が判定(35%)と一致
check('龍の野生時必殺説明はやけど35%', enemyTypes.includes('2000ダメージ＋35%の確率で やけど') && !enemyTypes.includes('2000ダメージ＋50%'));
// 2. 必殺デバフ/拘束フォールバックが確率標準B
check('必殺デバフのフォールバックは0.35', battleUi.includes('Math.random() < 0.35'));
check('必殺拘束のフォールバックは0.4', battleUi.includes('Math.random() < 0.4'));
check('旧フォールバック0.5/0.6が残っていない',
  !/rollUltimateDebuff[\s\S]{0,200}Math\.random\(\) < 0\.5/.test(battleUi));
// 3. デバフ無効の注記
check('とくぎ主効果に終盤ボス無効の注記', config.includes('足止め') && config.includes('（終盤ボス無効）'));
check('必殺デバフ・拘束・ねむり・こんらんに終盤ボス無効の注記',
  (config.match(/終盤ボス無効/g) || []).length >= 6);
// 4. とくぎパネルは安い方基準
check('とくぎボタンはどれか1つ使えれば開ける', battleUi.includes('skillAffordable') && battleUi.includes('getFighterSecondSkillInfo'));
// 5. 自動行動は「もどる」で差し戻せない
check('自動行動に auto フラグが付く', (battleUi.match(/auto: true/g) || []).length >= 6);
check('もどるは自動行動で無効', /undoLastQueuedAction[\s\S]{0,600}auto/.test(battleUi));
// 6. 協力ボスの攻撃デバフは期限付き・重ね掛けなし
check('協力ボス攻撃デバフは bossAtkDebuffMult/Turns 管理',
  coopBattle.includes('bossAtkDebuffMult') && coopBattle.includes('bossAtkDebuffTurns'));
check('協力ボスの bossAtk 本体を直接書き換えない',
  !/bossAtk\s*\*?=/.test(coopBattle.replace(/bossAtkDebuff/g, '')) || coopBattle.includes('bossAtkNow'));
// 7. 協力ボットのまねるは敵の技記録を見る
check('協力ボットのまねる判定は lastEnemySkill', coopBattle.includes('lastEnemySkill'));
// 8. かばう全体集約: 龍ブレス・アリーナ全体技
check('龍ブレスにかばう集約', battleUi.includes('breathCoverer') && battleUi.includes('breathCoverExtra'));
check('アリーナ全体とくぎにかばう集約', battleUi.includes('arenaAoeCoverer') && battleUi.includes('arenaCoverPending'));
// 9. 敵側かばう: 総攻撃・連携・フォーク
check('総攻撃が敵側かばうを通る', battleCommands.includes('allOutCovered'));
check('魔法のフォークが敵側かばうを通る', battleCommands.includes('forkCovered'));
check('連携攻撃が敵側かばうを通る', battleCoop.includes('coopCovered'));
// 10. 連携攻撃のとげ反撃・反撃の構え
check('連携攻撃にとげ反撃・反撃の構えが配線',
  battleCoop.includes('maybeUrchinThornCounterOnEnemyHit(target, row.fighter)')
  && battleCoop.includes('maybeEnemyCounterStanceAttack(target, row.fighter)'));
// 11. 列カットの奥行き下限
check('列カット camera z 下限 -3.85', battleCamera.includes('Math.max(-3.85, box.min.z - zDist)'));
// 12. 横カットの回り込み左右対称 + 対象も遮蔽判定
check('横カット回り込みは左右とも手前向き', battleCamera.includes('const a0 = 0, a1 = profile.orbit;'));
check('横カットの遮蔽判定に対象の体も含む', battleCamera.includes('bodyLooks(opts.target, 0.8)'));
// 13. 光の筋を遮蔽物にしない
check('半透明・depthWrite無効を中景遮蔽物から除外',
  battleCamera.includes('hasSolid') && battleCamera.includes('m.opacity < 0.35'));

if (failed > 0) { console.error(`\n${failed} 件失敗`); process.exit(1); }
console.log('\n全て合格');
