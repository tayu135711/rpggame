/*
  周AJ: 学びの回廊の中断・離脱・再読み込み状態遷移
  - 全問正解後、箱を選ぶ前に離脱/再読み込みしても箱報酬が消えない
  - 結果確定・結果モーダル閉じの二重実行でコイン/退出が重ならない
  - 入口で未受け取りの箱があることを知らせる
  実行方法: node test/test_audit_aj_corridor_pending_1225.js
*/
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const corridor = read('js/island-corridor.ts');
const maze = read('js/maze-generate.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

console.log('\n[箱報酬の保留]');
check('全問正解時にステージ別の未受け取り印を保存する',
  corridor.includes('corridorRewardPendingStage')
  && corridor.includes('markCorridorRewardPending(shrineStageNo)'));
check('箱を受け取ったら未受け取り印を消して保存する',
  // 周AP: 印消しは保存せず付与側の保存に同時に入れる形へ変更(二重付与防止)
  corridor.includes('clearCorridorRewardPending(shrineStageNo, false)')
  && corridor.includes('grantCorridorReward(rollCorridorReward())'));
check('回廊へ入り直したら扉と箱を復元する',
  maze.includes('restoreCorridorRewardPending(stageNo)')
  || corridor.includes('restoreCorridorRewardPending'));
check('入口確認で未受け取りの箱を知らせる',
  maze.includes('まだ受け取っていない ごほうび箱があるよ'));
check('抽選率とコイン報酬は変えない',
  corridor.includes('star5Chance: 0.05')
  && corridor.includes('coins += 200;')
  && corridor.includes('const rewardCoins = correctCount * 50;'));

console.log('\n[二重実行ガード]');
check('クイズ結果確定は1回だけ',
  corridor.includes('shrineQuizFinished')
  && corridor.includes('if (shrineQuizFinished) return;'));
check('結果モーダルの閉じ処理は1回だけ',
  corridor.includes('let shrineResultClosed = false;')
  && corridor.includes('if (shrineResultClosed) return;'));
check('箱選択は従来どおり1回だけ',
  corridor.includes("if (corridorRewardPhase !== 'choosing') return;"));

console.log('\n[終了後の向き・姿勢]');
check('回廊入場時に仲間も奥を向いて待機へそろえる',
  maze.includes('m.rotation.y = Math.PI;'));
check('星5演出後は主人公の姿勢を戻す',
  corridor.includes('player.rotation.x = from.rotX;'));

console.log(`\ntest_audit_aj_corridor_pending_1225: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
