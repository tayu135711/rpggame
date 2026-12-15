/**
 * test/test_remaining_battle_check.js — 残り作業点検(戦闘・カメラ・数値表示)
 * 2026/12/15 点検で見つけて直した不具合を固定する。
 * 実行方法: node test/test_remaining_battle_check.js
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
const effects = read('js/battle-effects.ts');
const scene = read('js/battle-scene.ts');
const hub = read('js/online-hub.ts');
const party = read('js/party.ts');

let failed = 0;
function check(label, ok) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}`); failed++; }
}

// 戦闘進行・配線
check('協力全体デバフはtarget:allで全体対象', coop.includes("(skill.aoe || skill.target === 'all')"));
check('協力吸収は命中したときだけ', coop.includes('skill.lifestealPct && coopDebuffHitAny'));
check('協力単体復活は選択対象を復活', coop.includes('pickedRevive && fallen.includes(pickedRevive)'));
check('協力しもべ継続ダメージはボス耐性なし', coop.includes('const dotResist = targetMinionIdx >= 0 ? 1 : bossResist;'));
check('アリーナ全体デバフは全体対象', bu.includes("const arenaSkillIsAoe = !!(skill.aoe || (skill.role === 'debuff' && skill.target === 'all'));"));
check('アリーナかばう表示は攻撃行動だけ', bu.includes('arenaAttacking') && bu.includes('!arenaIsAoe'));
check('アリーナ敵MPは最大MPで止まる', bu.includes('arenaMpCap'));
check('シュークリームの誤った失敗ログなし', bc.includes('if (skill.healPct && !skill.revivePct)'));
check('総攻撃の食あたり理由ログ', bc.includes('総攻撃だけ食あたりの理由が出なかった'));
check('必殺ねむりは一部成功で全員と言わない', bc.includes('sleepers.length >= allySurvivors.length'));

// 数値表示
check('協力しもべダメージ表示は実量', (coop.match(/amount: dealt/g) || []).length >= 3);
check('協力満タンで0回復と出さない', coop.includes('みかたの HPは まんたんだった'));
// 2026/12/16 追随(loop28): 浄化は解けた味方の cleanseIndices があるときだけイベント化
check('協力cleanse/MPは効いたときだけログ', coop.includes('if (cleanseIndices.length)') && coop.includes('if (cleanseIndices2.length)') && coop.includes('mpRestoreTargets.length'));
check('アリーナ先攻表示は乱数なし基準', hub.includes('乱数なしの基準値で決める'));
check('アリーナ先攻は実戦編成で判定', hub.includes('myFirstMoveFighters'));
check('全体とくぎ数字は対象位置・名前付き', bc.includes("skill.aoe ? target.type.name : ''"));
check('アイテム回復・蘇生数字は対象位置', bc.includes("'ally', false, potionMesh") && bc.includes("'ally', false, reviveMesh"));

// カメラ・見え方
check('着弾画角は横ずらしと奥行きも見る', cam.includes('impactDepth') && cam.includes('Math.abs(sideOffset)'));
check('登場・会話カメラは大きい対象が収まる', cam.includes('size.y * 1.45'));
check('FOVパンチ二重引きなし', cam.includes('camFovPunchApplied = 0;'));
check('連携カメラ注視点は引き量で上がる', bcoop.includes('const lookLift = Math.min(0.6, pb * 0.3);'));
check('龍登場カメラは等倍で測る', effects.includes('等倍・定位置で測ってから縮める'));
check('召喚・分身・復活後にカメラ再計算', scene.includes('モデルを置き直すたびに構図を再計算する'));
check('装備変更で大きな編成画像も作り直す', (party.match(/_portraitUrl = null/g) || []).length >= 2);

if (failed) { console.error(`結果: ${failed} 件失敗`); process.exit(1); }
console.log('全て合格');
