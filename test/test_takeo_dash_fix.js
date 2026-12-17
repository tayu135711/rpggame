// タケオが開始直後に広場へ走る不具合の固定テスト
// 原因: showDialogueOnce は既読でも onComplete を呼ぶため、島を開くたびに
// ステージ4後日談の退場歩行が再発していた。同系統のステージ9地鳴りも含む。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const stage = fs.readFileSync(path.join(root, 'js/island-stage.ts'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

let passed = 0, failed = 0;
function check(name, cond) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}`); }
}

const aftermath = stage.slice(stage.indexOf('function checkStage4AftermathEvent'));
check('後日談を見た後は退場歩行を再発させない',
  aftermath.indexOf('if (typeof storyFlags !== \'undefined\' && storyFlags.seenTakeoCurseAftermath) return;')
    < aftermath.indexOf("showDialogueOnce('seenTakeoCurseAftermath'"));
check('初回の退場歩行そのものは残っている',
  aftermath.includes('startTakeoPortExitWalk'));
const ending = stage.slice(stage.indexOf('function checkStage9EndingEvent'));
check('ステージ9エンディングを見た後は地鳴りを再発させない',
  ending.indexOf('if (typeof storyFlags !== \'undefined\' && storyFlags.seenStage9Ending) return;')
    < ending.indexOf("showDialogueOnce('seenStage9Ending'"));
check('package.json の test に組み込まれている',
  pkg.scripts.test.includes('test_takeo_dash_fix.js'));
check('CI未実行だった test_cake_dash_1217 も組み込まれている',
  pkg.scripts.test.includes('test_cake_dash_1217.js'));

console.log(`\ntest_takeo_dash_fix: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
