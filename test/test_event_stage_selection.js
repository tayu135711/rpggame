const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const stage = fs.readFileSync(path.join(root, 'js/island-stage.ts'), 'utf8');
const config = fs.readFileSync(path.join(root, 'js/config.ts'), 'utf8');
const maze = fs.readFileSync(path.join(root, 'js/maze-stage14-16.ts'), 'utf8');
const event = fs.readFileSync(path.join(root, 'js/event-stage.ts'), 'utf8');
const serviceWorker = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const checks = [
  ['イベントタブに101〜104の直接カードがある', stage.includes('directEvents') && [101, 102, 103, 104].every(n => stage.includes(`no: ${n}`))],
  ['直接イベントは対応するFloor1へ出発する', stage.includes("setupStage' + selectedEventStageNo + 'Floor1")],
  ['条件付き解放モードが有効で、相当ステージクリア連動の解放判定がある', config.includes('allEventStages: false') && stage.includes('isEventStageUnlocked') && stage.includes('cleared(9)') && stage.includes('cleared(12)') && !stage.includes('stage3-f1-fruit-parlor')],
  ['全解放フラグが有効なときは島に4つの入口が生成される', event.includes('allEventStages && !eventGardenWreckBuilt') && event.includes('allEventStages && !eventGardenWarehouseBuilt') && event.includes('allEventStages && !eventGardenMarketBuilt') && event.includes('allEventStages && !eventGardenStationBuilt')],
  ['102の景観は倉庫ラックで構成し、テーマに合わない列車・線路を置かない', maze.includes('function buildEventWarehouseRack') && maze.includes('spawnEventWarehouseRacks(group, cols, rows)') && !maze.includes("'railroad-straight.glb'") && !maze.includes("'train-locomotive-a.glb'")],
  ['倉庫テーマ変更後の旧モデルをオフラインキャッシュ対象から外す', !serviceWorker.includes('railroad-straight.glb') && !serviceWorker.includes('train-locomotive-a.glb') && !serviceWorker.includes('train-carriage-box.glb') && !serviceWorker.includes('events/102/roof-flat-square.glb') && !serviceWorker.includes('events/102/column-thin.glb')],
  ['イベントプレビューに専用敵ペアと明るいカメラ設定がある', stage.includes('101: [56, 57]') && stage.includes('102: [61, 62]') && stage.includes('104: [43, 44]') && stage.includes('PULL_BACK = stageNo >= 100 ? 0.96')],
];
let failed = 0;
for (const [label, ok] of checks) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}`); failed++; }
}
console.log(`イベントステージ選択テスト: ${checks.length - failed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
