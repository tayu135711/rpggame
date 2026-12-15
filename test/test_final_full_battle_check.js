/**
 * test/test_final_full_battle_check.js — 最後の全点検(戦闘・カメラ・数値表示)
 * 2026/12/14 点検で見つけて直した不具合を固定する。
 * 実行方法: node test/test_final_full_battle_check.js
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const battleCommands = read('js/battle-commands.ts');
const battleCamera = read('js/battle-camera.ts');
const battleScene = read('js/battle-scene.ts');
const config = read('js/config.ts');
const coopBattle = read('js/coop-battle.ts');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// 1. アイテム使用の顔カットは終了する(きずぐすり/ふっかつ/MP薬の3経路)
check('アイテム3経路すべて cineEnd する',
  (battleCommands.match(/window\.cineEnd === 'function'\) window\.cineEnd\(\);\n  battleActionVariant = 'default';/g) || []).length >= 3);
// 2. 着弾カットの巨大判定は1体ごとの大きさ(全体技で味方の列の後ろへ下がらない)
check('巨大対象は1体ごとの箱で判定', battleCamera.includes('cineBounds([t])')
  && !battleCamera.includes('const hugeTarget = h >= 3 || w >= 4;'));
// 3. 協力16体の列カットは遮蔽回避で置き直したら画角を広げる
check('列カット置き直し時の画角補正', battleCamera.includes("kind === 'row' && avoided.moved"));
// 4. 協力でもおこり・にらみが付く(2026/12/15 夜間バグ探し第2周で配線)ため確率も表示する
check('協力パネルはおこり・にらみ確率を表示する', battleCommands.includes('excludeAngerGlare: false'));
check('確率表示は excludeAngerGlare でおこり・にらみを外す',
  config.includes("opts.excludeAngerGlare && (def.kind === 'anger' || def.kind === 'glare')"));
check('協力のボス状態異常判定はこんらん・どく・やけど・おこり・にらみ',
  coopBattle.includes('coopApplyBossStatuses') && coopBattle.includes('bossAngerTurns') && coopBattle.includes('bossGlareTurns'));
// 5. 板チョコ・ミミックは増援抽選に入らず単体(倍率の二重掛け防止)
check('板チョコ・ミミックは単体で出す',
  battleScene.includes('(seedEnemy as any).isChocoBar || (seedEnemy as any).isMimic) return [seedEnemy];'));
// 6. 協力の回復数字は実際に増えた量
check('協力の味方回復は実量表示', coopBattle.includes('const amount = t.hp - hpBefore;'));
check('協力ボスの回復は実量表示', (coopBattle.match(/const heal = state\.bossHp - healBefore;/g) || []).length === 2);
// 7. 協力・アリーナの技スナップショットに explosion が入る
check('技スナップショットに explosion', coopBattle.includes('explosion: !!skill.explosion,'));

if (failed) { console.error(`結果: ${failed} 件失敗`); process.exit(1); }
console.log('全て合格');
