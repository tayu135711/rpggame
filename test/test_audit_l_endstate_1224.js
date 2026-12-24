// test_audit_l_endstate_1224.js — リリース前チェック周L(2026/12/24)
// 迷宮・ステージ進行の「終わったあと」: 仲良し2人組の相方の向き、
// 金箱ショーケース等がメニューの裏で終わり切る問題。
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

// 仲良し2人組: 配置時の向きを両方控える
check('相方の配置時の向きを控える',
  maze.includes('meshB.userData.friendlyPairHomeYaw = meshB.rotation.y;'));
check('本人の配置時の向きも控える',
  maze.includes('meshA.userData.friendlyPairHomeYaw = meshA.rotation.y;'));
// 話しかけたら相方も主人公を向く
check('話しかけで相方も主人公を向く',
  maze.includes('talkPartner.userData.faceTargetYaw = Math.atan2(')
  && maze.includes('player.position.x - talkPartner.position.x'));
// 会話・戦闘が終わったら相方は元の向きへ戻る(会話・戦闘中は戻さない)
check('相方が元の向きへ戻る',
  maze.includes('pairPartner.userData.faceTargetYaw = pairPartner.userData.friendlyPairHomeYaw;'));
check('会話中・戦闘中は相方を戻さない',
  maze.includes("!(typeof window.dialogueOpen !== 'undefined' && window.dialogueOpen)\n        && !(typeof window.battleState !== 'undefined' && window.battleState)\n        && typeof pairPartner.userData.faceTargetYaw !== 'number'"));
// 相方の向き補間が待機更新で進む
check('相方の向き補間が進む',
  maze.includes('pairPartner.rotation.y += partnerDiff * (1 - Math.exp(-8 * Math.max(0, dt)));'));
// 素材到着の作り替えで戻る向きを失わない
check('素材作り替えで戻る向きを保持する',
  party.includes("'villagerHomeYaw', 'friendlyPairHomeYaw', 'trainerHomeYaw'"));

// 金箱: メニュー・確認・ステージ選択の裏では演出を進めない
check('メニュー保留の判定がある',
  maze.includes('function chestPresentationHeldByMenu(): boolean')
  && maze.includes('if (typeof isFieldMenuOpen === \'function\' && isFieldMenuOpen()) return true;')
  && maze.includes("if (typeof stageSelectOpen !== 'undefined' && stageSelectOpen) return true;"));
const stopped = main.slice(main.indexOf('宝箱の喜び演出が報酬会話で凍結し'), main.indexOf('} else if (!battleState) {'));
check('停止分岐はメニュー保留中だけ宝箱演出を止める',
  stopped.includes('const chestPresentationHeld =')
  && stopped.includes('if (!chestPresentationHeld) {')
  && stopped.includes('updateChestAnimations(dt)')
  && stopped.includes('updateGoldenChestShowcase(dt)'));
check('保留中は主人公の喜びの開始時刻を繰り延べる',
  stopped.includes('player.userData.chestOpenAnim.start += Math.max(0, dt) * 1000;'));
// 報酬付与・ミミック出現・発表バナーの待ちもメニュー裏で消費しない
check('報酬付与の待ちはメニュー裏で保留する',
  maze.includes('? 720 : 550,') && maze.includes('chestPresentationHeldByMenu : undefined'));
check('ミミック出現の待ちはメニュー裏で保留する',
  (maze.match(/}, 420, typeof chestPresentationHeldByMenu/g) || []).length === 2);
check('発表バナーの待ちはメニュー裏で保留する',
  maze.includes('}, 1750, typeof chestPresentationHeldByMenu'));
// 会話中は従来どおり進める(周Iの修正を壊さない)
check('会話中進行の説明が残る',
  maze.includes('会話中も宝箱の蓋・主人公の喜びと同じく進める'));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
