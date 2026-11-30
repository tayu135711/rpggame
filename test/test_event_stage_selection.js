const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const stage = fs.readFileSync(path.join(root, 'js/island-stage.ts'), 'utf8');
const config = fs.readFileSync(path.join(root, 'js/config.ts'), 'utf8');
const maze = fs.readFileSync(path.join(root, 'js/maze-stage14-16.ts'), 'utf8');
const event = fs.readFileSync(path.join(root, 'js/event-stage.ts'), 'utf8');
const checks = [
  ['イベントタブに101〜104の直接カードがある', stage.includes('directEvents') && [101, 102, 103, 104].every(n => stage.includes(`no: ${n}`))],
  ['直接イベントは対応するFloor1へ出発する', stage.includes("setupStage' + selectedEventStageNo + 'Floor1")],
  ['条件付き解放モードが有効で、隠し宝箱連動判定がある', config.includes('allEventStages: false') && stage.includes('isEventStageUnlocked') && stage.includes('stage3-f1-fruit-parlor')],
  ['全解放フラグが有効なときは島に4つの入口が生成される', event.includes('allEventStages && !eventGardenWreckBuilt') && event.includes('allEventStages && !eventGardenWarehouseBuilt') && event.includes('allEventStages && !eventGardenMarketBuilt') && event.includes('allEventStages && !eventGardenStationBuilt')],
  // 柱・屋根は、迷路内に置くとカメラを塞ぐため意図的に使わない(maze-stage14-16.ts のコメント参照)。
  ['102がKenney列車・線路・低い壁で構成され、柱・屋根は迷路に置かない', maze.includes("'railroad-straight.glb'") && maze.includes("'train-locomotive-a.glb'") && maze.includes("'train-carriage-box.glb'") && maze.includes("'wall-low.glb'") && !maze.includes("'column-thin.glb'") && !maze.includes("'roof-flat-square.glb'")],
  ['イベントプレビューに専用敵ペアと明るいカメラ設定がある', stage.includes('101: [56, 57]') && stage.includes('102: [61, 62]') && stage.includes('104: [18, 19]') && stage.includes('PULL_BACK = stageNo >= 100 ? 0.96')],
];
let failed = 0;
for (const [label, ok] of checks) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}`); failed++; }
}
console.log(`イベントステージ選択テスト: ${checks.length - failed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
