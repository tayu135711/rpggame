const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace(/\r\n/g, '\n');
const draw = fs.readFileSync(path.join(root, 'js/character-draw.ts'), 'utf8').replace(/\r\n/g, '\n');
const save = fs.readFileSync(path.join(root, 'js/save.ts'), 'utf8').replace(/\r\n/g, '\n');
const dex = fs.readFileSync(path.join(root, 'js/island-dex.ts'), 'utf8').replace(/\r\n/g, '\n');
const css = fs.readFileSync(path.join(root, 'css/style.css'), 'utf8').replace(/\r\n/g, '\n');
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
  ['誕生リビールの表示時間が読める長さになっている', draw.includes('Math.max(3600, Math.min(7000') && draw.includes('revealEl.addEventListener(\'click\', finishReveal)')],
  ['AIが無いときの定型評価文がある', draw.includes('buildDrawnAllyFallbackEvaluation') && draw.includes('じぶんらしい絵だね')],
  ['ステータス画面に性格の表示要素がある', html.includes('id="denpa-status-personality"') && dex.includes('denpa-status-personality')],
  ['AI由来文字列をinnerHTMLに入れない', !draw.includes('evalEl.innerHTML') && draw.includes('evalEl.textContent')],
  // 2026/12/09: 描画ツールの拡充
  ['パレットが20色ある(濃淡15+かざり色5)', (html.match(/data-color="/g) || []).length === 20
    && html.includes('data-color="fire-light"') && html.includes('data-color="light-dark"')
    && html.includes('data-color="neutral-black"') && html.includes('data-color="neutral-gray"')],
  ['パレットの背景色が生成値と一致する', html.includes('data-color="fire-light"   style="background:#ff6e52;"')
    && html.includes('data-color="water-dark"  style="background:#002878;"')
    && html.includes('data-color="neutral-pink"  style="background:#f28bb4;"')],
  ['パレットが5列グリッドで40pxボタンを保つ', css.includes('grid-template-columns: repeat(5, 40px)')
    && css.includes('.ally-draw-swatch { width: 40px; height: 40px;')],
  ['けしゴムとバケツの筆ボタンがある', html.includes('data-brush="eraser"') && html.includes('data-brush="bucket"')
    && draw.includes("eraser: 'けしゴム'") && draw.includes("bucket: 'バケツ'")],
  ['けしゴムは destination-out で消しストローク数に数えない',
    draw.includes("'destination-out'") && draw.includes("selectedBrush !== 'eraser'")],
  ['筆の太さ3段階のボタンと倍率がある', ['thin', 'normal', 'thick'].every((id) => html.includes(`data-size="${id}"`))
    && draw.includes('thin: 0.6') && draw.includes('thick: 1.7') && draw.includes('ALLY_DRAW_SIZE_FACTORS[allyDrawState.selectedSize]')],
  ['色の状態が selectedColor で持たれる', draw.includes('selectedColor: AllyDrawColorId') && !draw.includes('selectedElement')],
  ['選択ラベルに色の濃淡と太さが出る', draw.includes('色：${color.label}') && draw.includes('太さ：${ALLY_DRAW_SIZE_NAMES[allyDrawState.selectedSize]}')],
  ['属性判定がパレット所属方式になっている', draw.includes('classifyAllyDrawPalettePixel') && draw.includes('buildAllyDrawPalette')
    && draw.includes('pickDominantElements(analysis.counts, analysis.elementInk, analysis.fallbackElement)')],
  ['解像度対応(devicePixelRatio上限2)がある', draw.includes('window.devicePixelRatio') && draw.includes('ctx.setTransform(scale, 0, 0, scale, 0, 0)')
    && draw.includes('dataset.drawScale')],
  ['redo(1手すすむ)がある', html.includes('id="btn-ally-draw-redo"') && draw.includes('function redoAllyDraw()')
    && draw.includes('allyDrawRedoStack.length = 0')],
  // 2026/12/10: 開くと戻れない指摘への対応。描かずに戻れる「とじる」(描きかけは確認つき)
  ['とじるボタンと閉じる処理がある', html.includes('id="btn-ally-draw-close"') && draw.includes('function closeAllyDrawEvent()')
    && draw.includes("id: 'ally-draw-close-confirm'")],
  ['バケツの塗りつぶしと予算インクの配線がある', draw.includes('floodFillAllyDrawPixels') && draw.includes('applyAllyDrawBucket')
    && draw.includes('computeDrawnAllyBudgetInk') && draw.includes('analysis.budgetInk / analysis.sampleArea')],
  ['バケツ所有サンプルがundo/redoスナップショットに含まれる', draw.includes('bucketSampleClasses: allyDrawBucketSampleClasses.slice()')
    && draw.includes('markAllyDrawBucketSamples') && draw.includes('clearAllyDrawBucketSamplesAlongSegment')],
  ['完成ゲートでインク不足を止める', draw.includes('ALLY_DRAW_MIN_INK_SAMPLES') && draw.includes("showToast('なにか書こう！')")
    && draw.includes('analyzeAllyCanvas(canvas).totalInk < ALLY_DRAW_MIN_INK_SAMPLES')],
  ['スマホ横持ちで筆が7列に収まる', css.includes('grid-template-columns: repeat(7, minmax(0, 1fr))')],
];

// Geminiへ送る絵は対辺256px以下。maxSideが将来変わったら気づけるよう、
// 実関数を取り出して大きな絵・小さい絵の両方で寸法を固定する。
{
  const fnMatch = draw.match(/function buildDrawnAllyAiImageDataUrl[\s\S]*?\n\}/);
  let aiImageSizeOk = false;
  let aiImageDetail = '関数が見つからない';
  if (fnMatch) {
    const fnSrc = fnMatch[0].replace(
      'function buildDrawnAllyAiImageDataUrl(cropped: HTMLCanvasElement): string | null',
      'function buildDrawnAllyAiImageDataUrl(cropped)');
    const makeCanvas = (width, height) => ({
      width, height,
      getContext: () => ({ drawImage: () => {} }),
      toDataURL: function () { return `data:image/png;${this.width}x${this.height}`; },
    });
    const documentMock = { createElement: () => makeCanvas(0, 0) };
    const build = new Function('document', `${fnSrc}; return buildDrawnAllyAiImageDataUrl;`)(documentMock);
    const cases = [
      [1024, 512, 'data:image/png;256x128'],
      [512, 1024, 'data:image/png;128x256'],
      [200, 100, 'data:image/png;200x100'],
      [256, 256, 'data:image/png;256x256'],
    ];
    const results = cases.map(([w, h]) => build(makeCanvas(w, h)));
    aiImageSizeOk = cases.every(([, , expected], i) => results[i] === expected)
      && draw.includes('const maxSide = 256;');
    aiImageDetail = results.join(', ');
  }
  checks.push(['AIへ送る絵は対辺256px以下に縮小される', aiImageSizeOk]);
  if (!aiImageSizeOk) console.error(`  AI画像寸法の実測: ${aiImageDetail}`);
}

let failed = 0;
for (const [label, ok] of checks) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}`); failed++; }
}
console.log(`お絵描きUIテスト: ${checks.length - failed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
