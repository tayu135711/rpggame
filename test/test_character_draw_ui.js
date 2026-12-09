const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const draw = fs.readFileSync(path.join(root, 'js/character-draw.ts'), 'utf8');
const save = fs.readFileSync(path.join(root, 'js/save.ts'), 'utf8');
const dex = fs.readFileSync(path.join(root, 'js/island-dex.ts'), 'utf8');
const css = fs.readFileSync(path.join(root, 'css/style.css'), 'utf8');
const checks = [
  ['5種類の筆ボタンがある', ['marker', 'pencil', 'crayon', 'spray', 'stamp'].every((id) => html.includes(`data-brush="${id}"`))],
  ['筆の種類ごとの描画設定がある', ['marker', 'pencil', 'crayon', 'spray', 'stamp'].every((id) => draw.includes(`${id}:`))],
  ['スタンプとスプレーの描画処理がある', draw.includes("brush === 'stamp'") && draw.includes("brush === 'spray'")],
  ['1手もどすがキャンバス履歴を復元する', draw.includes('allyDrawUndoStack') && draw.includes('putImageData')],
  ['お絵描きUIがモバイル幅に対応する', css.includes('#ally-draw-brushes') && css.includes('#ally-draw-panel {\n  width: min(360px, 100%);')],
  // 2026/12/09: AI一本化。「AIにおまかせ」(AIデザイン生成)は廃止し、完成時にAI評価を組み込む
  ['AIにおまかせボタンが無い', !html.includes('id="btn-ally-draw-ai"')],
  ['AIデザイン生成の配線が無い', !draw.includes('finishAiDesignAlly') && !draw.includes('/api/v1/drawn-ally/design')],
  ['強さの合計はルール計算のまま', draw.includes('calcRecruitStats(effectiveBaseHp, false)')],
  ['AI説明APIの配線がある', draw.includes('/api/v1/drawn-ally/describe') && draw.includes('fetchDrawnAllyAiDescription')],
  ['AI説明の属性をゲーム属性へ対応づける', draw.includes('mapDrawnAllyAiElement') && draw.includes("case 'grass': return 'nature'")],
  ['属性は色判定を主にAI属性は使った色の範囲内のみ採用', draw.includes('pickDrawnAllyElement(dom, aiElement)')],
  ['AI評価で能力配分を寄せる配線がある', draw.includes('applyDrawnAllyStatFocus({ atk, maxHp }, statFocus)') && draw.includes('normalizeDrawnAllyStatFocus')],
  ['AI評価で技の型を選ぶ配線がある', draw.includes('buildDrawnAllySkillByEffect(skillEffect, primary, secondary') && draw.includes('normalizeDrawnAllySkillEffect')],
  ['AIの技説明は採用せず型の説明を使う', !draw.includes('drawnSkill.desc = ai.skillDesc')],
  ['性格をセーブに保存・復元する', save.includes('drawnPersonality') && save.includes('data.drawnPersonality') && draw.includes('drawnPersonality: aiPersonality')],
  ['すばやさ寄せをセーブに保存・復元する', save.includes('drawnSpd') && save.includes('data.drawnSpd')],
  ['誕生リビールにAI評価の表示要素がある',
    ['ally-draw-reveal-eval', 'ally-draw-reveal-features', 'ally-draw-reveal-growth', 'ally-draw-reveal-personality']
      .every((id) => html.includes(`id="${id}"`))],
  ['誕生リビールの表示時間が読める長さになっている', draw.includes('}, 3600);')],
  ['AIが無いときの定型評価文がある', draw.includes('buildDrawnAllyFallbackEvaluation') && draw.includes('じぶんらしい絵だね')],
  ['ステータス画面に性格の表示要素がある', html.includes('id="denpa-status-personality"') && dex.includes('denpa-status-personality')],
  ['AI由来文字列をinnerHTMLに入れない', !draw.includes('evalEl.innerHTML') && draw.includes('evalEl.textContent')],
];
let failed = 0;
for (const [label, ok] of checks) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}`); failed++; }
}
console.log(`お絵描きUIテスト: ${checks.length - failed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
