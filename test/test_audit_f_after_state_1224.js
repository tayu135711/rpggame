// test_audit_f_after_state_1224.js — 規律全体チェック周F(2026/12/24)
// 遷移の終わったあとの状態: 会話終了後に村人の向きが元の向きへ戻ること。
// 数値・判定・報酬・解放条件・セーブ形式は変えない。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const maze = fs.readFileSync(path.join(root, 'js/maze-generate.ts'), 'utf8');
let passed = 0, failed = 0;
function check(name, ok) {
  if (ok) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}`); }
}
check('会話前に村人の元の向きを控える', maze.includes('v.mesh.userData.villagerHomeYaw = v.mesh.rotation.y;'));
check('会話終了後に元の向きへ戻す', maze.includes('v.mesh.userData.faceTargetYaw = v.mesh.userData.villagerHomeYaw;'));
check('会話中は戻さない', maze.includes("!(typeof window.dialogueOpen !== 'undefined' && window.dialogueOpen)"));
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
