// test_audit_i_orientation_1224.js — リリース前チェック周I(2026/12/24)
// 終了後の向き・姿勢・待機復帰: トレーナーの向き復帰、会話・確認・
// メニュー中の主人公と仲間の待機復帰、金箱ショーケースの会話中進行。
// 数値・判定・報酬・解放条件・セーブ形式は変えない。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const maze = fs.readFileSync(path.join(root, 'js/maze-generate.ts'), 'utf8');
const main = fs.readFileSync(path.join(root, 'js/main.ts'), 'utf8');
const party = fs.readFileSync(path.join(root, 'js/party.ts'), 'utf8');
let passed = 0, failed = 0;
function check(name, ok) {
  if (ok) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}`); }
}
// トレーナー: 配置時の向きを控え、会話・戦闘終了後に戻す
check('トレーナー配置時の向きを控える', maze.includes('mesh.userData.trainerHomeYaw = mesh.rotation.y;'));
check('トレーナーが元の向きへ戻る', maze.includes('t.mesh.userData.faceTargetYaw = tud.trainerHomeYaw;'));
check('勝負中・勝負待ち・会話中・戦闘中は戻さない',
  maze.includes('!t.inBattle && !(t.challengeRemainMs > 0)')
  && maze.includes("!(typeof window.dialogueOpen !== 'undefined' && window.dialogueOpen)\n      && !(typeof window.battleState !== 'undefined' && window.battleState)"));
// 宝箱: 金箱ショーケースも会話・メニュー中に進める(蓋・喜びと同系統)
const stopped = main.slice(main.indexOf('宝箱の喜び演出が報酬会話で凍結し'), main.indexOf('} else if (!battleState) {'));
check('停止分岐で宝箱アニメを進める', stopped.includes('updateChestAnimations(dt)'));
check('停止分岐で金箱ショーケースを進める', stopped.includes('updateGoldenChestShowcase(dt)'));
// 主人公・仲間: 歩行姿勢のまま静止しない
check('停止分岐で主人公を待機姿勢へ戻す', stopped.includes('updateWalkAnimation(player, dt, false)'));
check('停止分岐で仲間の待機復帰を進める', stopped.includes('updateFieldFollowersIdle(dt)'));
check('仲間待機復帰は位置を動かさず歩行姿勢を戻す',
  party.includes('function updateFieldFollowersIdle(dt: number)')
  && party.includes('updateFollowerWalkMotion(model, dt || 0.016, 0);'));
check('仲間待機復帰は表示(呼吸・クリップ)も進める',
  party.slice(party.indexOf('function updateFieldFollowersIdle')).includes('updateCharacterPresentation(model, performance.now())'));
check('入場・会話で変わった主人公の向きを同期する(宝箱喜び中は除く)',
  stopped.includes('!(player.userData && player.userData.chestOpenAnim)')
  && stopped.includes('window.playerAngle = playerAngle;'));
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
