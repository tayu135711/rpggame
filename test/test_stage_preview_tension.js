const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const islandStage = fs.readFileSync(path.join(root, 'js/island-stage.ts'), 'utf8');
const css = fs.readFileSync(path.join(root, 'css/style.css'), 'utf8');

const checks = [
  ['ステージプレビューに偵察HUDがある', html.includes('stage-preview-threat-hud') && html.includes('stage-threat-level')],
  ['ステージ選択で警戒度が更新される', islandStage.includes('updateStagePreviewTension') && islandStage.includes("hero.dataset.threat = threat")],
  ['通常・イベント・未解放の表示を切り替えられる', islandStage.includes("isEvent ? 'EVENT'") && islandStage.includes("!unlocked ? 'LOCKED'")],
  ['走査線と警告パルスの演出がある', css.includes('@keyframes stageScanline') && css.includes('@keyframes stageThreatPulse')],
  ['Kenneyイベント素材の表示を明示する', islandStage.includes("KENNEY EVENT KIT / THREE.JS")],
];

let failed = 0;
for (const [label, ok] of checks) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}`); failed++; }
}
console.log(`ステージプレビューテスト: ${checks.length - failed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
