// 船で見つけた島もステージ情報を見てから入る (2026/12/17 実機指摘)
const fs = require('fs'); const path = require('path');
const root = path.join(__dirname, '..');
const sailing = fs.readFileSync(path.join(root, 'js/sailing.ts'), 'utf8');
const stage = fs.readFileSync(path.join(root, 'js/island-stage.ts'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
let passed = 0, failed = 0;
function check(name, cond) { if (cond) { passed++; console.log(`  [PASS] ${name}`); } else { failed++; console.log(`  [FAIL] ${name}`); } }
check('上陸確認から情報画面を開く', sailing.includes('sailOpenStageInfoForLanding(port)'));
check('発見登録と停泊は情報画面の前に確定', sailing.includes('markSailPortVisited(port.stageNo);')
  && sailing.includes('sailShipDockStageNo = port.stageNo;'));
check('未解放の港は情報画面も開かない', sailing.includes('if (!sailIsPortLandable(port.stageNo))'));
check('選択画面は見つけた島を選んだ状態で開く', stage.includes('stageSelectPreselectNo')
  && sailing.includes('openStageSelectScreen(port.stageNo)'));
check('未解放ステージは一覧に出さない', stage.includes('if (!st.unlocked) return;'));
check('新しい島では解放を発表する', sailing.includes('が解放されました！') && sailing.includes('firstDiscovery'));
check('package.json の test に組み込まれている', pkg.scripts.test.includes('test_landing_stage_info.js'));
console.log(`\ntest_landing_stage_info: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
