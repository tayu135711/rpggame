// ステージ選択を簡素にする固定テスト (2026/12/17 実機指摘)
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const css = fs.readFileSync(path.join(root, 'css/style.css'), 'utf8');
const stage = fs.readFileSync(path.join(root, 'js/island-stage.ts'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
let passed = 0, failed = 0;
function check(name, cond) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}`); }
}
check('余分な表示を隠す', css.includes('#stage-select-status-hud,')
  && css.includes('#stage-preview-enemies,')
  && css.includes('#stage-detail-party-wrap {') && !css.includes('#stage-detail-scene-preview { display: none'));
check('説明は短く切る', css.includes('#stage-detail-desc {') && css.includes('-webkit-line-clamp: 3'));
check('未解放ステージは一覧に出さない', stage.includes('if (!st.unlocked) return;'));
check('CSSの波括弧が釣り合っている', css.split('{').length === css.split('}').length);
check('胃袋の残りが出発前に見える', html.includes('胃袋の残り') && stage.includes('胃袋の残りが見える'));
check('胃袋バッジが非表示リストに無い', !css.includes('#stage-preview-badges .stamina-pill'));
check('package.json の test に組み込まれている', pkg.scripts.test.includes('test_stage_select_simple.js'));
console.log(`\ntest_stage_select_simple: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
