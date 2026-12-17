/**
 * test/test_overnight_battle_bugs.js — 朝までのバグ見つけ(戦闘・カメラ・数値表示)
 * 2026/12/14 点検で見つけて直した不具合を固定する。
 * 実行方法: node test/test_overnight_battle_bugs.js
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const bc = read('js/battle-commands.ts');
const bu = read('js/battle-ui.ts');
const cam = read('js/battle-camera.ts');
const coop = read('js/coop-battle.ts');
const bcoop = read('js/battle-coop.ts');
const pvp = read('js/pvp-battle.ts');
const online = read('js/online-room.ts');
const config = read('js/config.ts');
const enemyTypes = read('js/models-enemy-types.ts');

let failed = 0;
function check(label, ok) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}`); failed++; }
}

// 戦闘進行
check('アリーナ敵まねるは相手陣営(lastAllySkill)をまねる', bu.includes('const rec = (battleState as any)?.lastAllySkill;'));
check('アリーナ敵の技をプレイヤーまねる用に記録', bu.includes('(battleState as any).lastEnemySkill = { skill: { ...effectiveSkill }'));
check('アリーナまねた技は再記録しない', bu.includes('!(e as any)._arenaMimic'));
check('全体技は敵かばうへ集約', bc.includes('aoeEnemyCoverer'));
check('味方必殺は敵かばうへ集約', bc.includes('ultEnemyCoverer'));
check('全体技で主対象死亡でも追加効果へ進む', bc.includes('skill.aoe && targets.some((t: BattleEnemy) => t.hp > 0)'));
check('栄養連携デバフはデバフ無効を通す', bcoop.includes('comboDebuffImmune'));
check('協力しもべ対象デバフはしもべへ', coop.includes('targetMinionIdx >= 0') && coop.includes('coopApplyBossDebuffs(state, skill, events, actorBase, ti)'));
check('協力しもべこんらんはしもべへ', coop.includes('m.confuseTurns = skill.confuseTurns || 2;'));
check('アリーナ時間切れでため発動', bu.includes('ため発動待ちが時間切れでぼうぎょに'));
check('協力全体大技は挑発があってもかばう', coop.includes('aoe: true') && coop.includes('opts?.aoe ? null'));
check('PvPまねた技は再記録しない', pvp.includes('!opts?.viaMimic'));
check('PvPかばわれた攻撃のデバフは受領者へ', pvp.includes('applyDebuffEffects(oppSide, recipientIdx, skill)'));
check('協力再生デバフ演出はtargetRef対象へ', coop.includes('coopEnemyForRef(ev.targetRef) || s.bossEnemy'));
check('アリーナ敵回復数字は対象位置へ', bu.includes("showDamagePopup(gained, false, true, 'enemy', false, tMesh"));
check('協力回復+バフ複合', coop.includes('healBuffApplied'));
check('協力バフ+回復複合', coop.includes('バフ+回復複合技'));
check('アリーナ回復+バフ複合', bu.includes('回復+バフ複合技'));
check('アリーナバフ+回復複合', bu.includes('バフ+回復複合技'));

// カメラ
check('巨大引きはcine/総攻撃に二重掛けしない', cam.includes('!cine.active && !(coopCinematic && coopCinematic.active)'));
check('着弾画角は幅と画面比も見る', cam.includes('impactAspect') && cam.includes('hFov'));
check('横カット画角は対象寸法を見る', cam.includes('sideTargetH'));
check('押し出しは最小距離の後にもう一度', cam.includes('最後にもう一度押し出す'));
check('NaNでカメラ初期値へ戻す', cam.includes('finiteVec') && cam.includes('battleCameraCurrentPos.copy(BATTLE_CAM_IDLE_POS)'));
check('総攻撃カメラ失効', cam.includes('battleNow() - coopCinematic.start > 12000'));
check('アイテム例外時も顔カット終了', bc.includes('performPotionHealCore') && bc.includes('performReviveHealCore') && bc.includes('performMpPotionHealCore'));
check('味方wrapper例外時にvariant/locked復帰', (bc.match(/battleCameraActionLocked = false;\n  }\n}/g) || []).length >= 2);

// 数値表示
check('対戦かばう・反撃に使用ターン注記', online.includes('skill.coverTurns || skill.counterTurns'));
check('対戦背水の現在倍率', online.includes('desperateLabel') && online.includes('entryDesperateLabel'));
check('対戦まねるは選択時MP不足で無効化しない', online.includes('(!skill.mimic && fighter.mp < pvpEffectiveMpCost)'));
check('全体デバフログは一部成功で全員と言わない', bc.includes('hitCount >= targets.length'));
check('吸収は全体デバフ成功と連動', bc.includes('debuffAppliedAny'));
// 2026/12/16 追随(かばう反撃は攻撃ごとに1回): 説明文が
// 「守りが上がり攻撃のたび反撃する」へ具体化された。
check('技説明の省略補完', config.includes('MP6を 回復') && config.includes('MP3を 回復') && config.includes('守りが上がり攻撃のたび反撃する'));
check('もちもちお守り説明に命中率', config.includes('命中率+25%'));
check('おにぎり必殺説明に主語', enemyTypes.includes('耐えられると本人が1ターンうごけなくなる'));

if (failed) { console.error(`結果: ${failed} 件失敗`); process.exit(1); }
console.log('全て合格');
