const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const draw = fs.readFileSync(path.join(root, 'js/character-draw.ts'), 'utf8');
const css = fs.readFileSync(path.join(root, 'css/style.css'), 'utf8');
const checks = [
  ['5種類の筆ボタンがある', ['marker', 'pencil', 'crayon', 'spray', 'stamp'].every((id) => html.includes(`data-brush="${id}"`))],
  ['筆の種類ごとの描画設定がある', ['marker', 'pencil', 'crayon', 'spray', 'stamp'].every((id) => draw.includes(`${id}:`))],
  ['スタンプとスプレーの描画処理がある', draw.includes("brush === 'stamp'") && draw.includes("brush === 'spray'")],
  ['1手もどすがキャンバス履歴を復元する', draw.includes('allyDrawUndoStack') && draw.includes('putImageData')],
  ['お絵描きUIがモバイル幅に対応する', css.includes('#ally-draw-brushes') && css.includes('#ally-draw-panel {\n  width: min(360px, 100%);')],
  ['AIにおまかせボタンがある', html.includes('id="btn-ally-draw-ai"')],
  ['AIデザイン生成の配線がある', draw.includes('finishAiDesignAlly') && draw.includes('/api/v1/drawn-ally/design')],
  ['AIデザインは強さをルール計算のままにする', draw.includes('calcRecruitStats(effectiveBaseHp, false)') && draw.includes('buildDrawnAllySkill(primary, secondary')],
];
let failed = 0;
for (const [label, ok] of checks) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}`); failed++; }
}
console.log(`お絵描きUIテスト: ${checks.length - failed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
