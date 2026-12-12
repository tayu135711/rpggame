#!/usr/bin/env node
// ステージ選択画面のプレビュー拡大と右下の空白改善 (2026/12/09 実機指摘) の回帰テスト
//   - プレビューが余白を吸収して大きくなる (固定高さの帯に戻らない)
//   - 説明文が3行程度の長さを持つ
//   - 出発前チェックとパーティが折りたたみの中ではなく下部にある
//   - ジオラマが寄り気味に撮られ、キャラが大きく見える
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const islandStage = fs.readFileSync(path.join(root, 'js', 'island-stage.ts'), 'utf8');
const config = fs.readFileSync(path.join(root, 'js', 'config.ts'), 'utf8');

let passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log('  [PASS] ' + name); }
  else { failed++; console.log('  [FAIL] ' + name + (detail ? ' — ' + detail : '')); }
}

// --- プレビューの高さ: 固定値ではなく flex で余白を吸収する ---
const heroRule = css.match(/#stage-preview-hero\s*\{([^}]*)\}/);
check('プレビュー枠の基本ルールがある', !!heroRule);
check('プレビューが flex で伸びる', !!heroRule && /flex:\s*1\s+1/.test(heroRule[1]), heroRule && heroRule[1]);
check('プレビューに固定 height が残っていない', !!heroRule && !/(^|;)\s*height:/.test(heroRule[1]));
check('PC広画面でプレビュー基準が300px', /#stage-preview-hero\s*\{\s*flex-basis:\s*300px/.test(css));
check('PC広画面の旧215px固定が残っていない', !/#stage-preview-hero\s*\{\s*height:\s*215px/.test(css));
check('スマホ横持ち(高さ520以下)でも下限つきで縮む', /flex:\s*0 0 clamp\(56px,\s*17dvh,\s*80px\);\s*min-height:\s*52px/.test(css));
check('スマホ横持ちでは出発バーが下部に固定される', /#stage-preview-footer\s*\{[^}]*position:\s*sticky;[^}]*bottom:\s*0;/.test(css));
// 2026/12/12 実機指摘: PCでも高さが足りないと出発ボタンがペインの下へ押し出された。
// ペインは縦スクロール、出発バーは全画面で下部固定、プレビュー下限は96px以下。
check('詳細ペインは縦スクロールで出発バーを下部固定できる',
  /#stage-detail-pane\s*\{[^}]*overflow-y:\s*auto;/.test(css)
  && (css.match(/#stage-preview-footer\s*\{[^}]*position:\s*sticky;[^}]*bottom:\s*0;/g) || []).length >= 2);
check('プレビューの下限がフッターを押し出さない高さ', !!heroRule && /min-height:\s*96px/.test(heroRule[1]));
check('パーティ枠は縮まず、幅不足では列ごと折り返す', /\.stage-detail-party-slot\s*\{[^}]*flex:\s*0 0 34px;[^}]*aspect-ratio:\s*1 \/ 1;/.test(css)
  && /#stage-preview-depart-info\s*\{[^}]*flex-wrap:\s*wrap;/.test(css)
  && /#stage-detail-party-wrap\s*\{[^}]*flex:\s*0 0 auto;/.test(css));
check('出発前チェックは推奨Lvとの関係を出す', islandStage.includes('buildStageReadinessLevelLine') && islandStage.includes('推奨Lv.${recommendedLevel}：平均Lv.${avgLevel}で届いている') && islandStage.includes('（あと${recommendedLevel - avgLevel}）'));
check('栄養表示は不足とそろった後の効果を出す', islandStage.includes('buildStageReadinessNutritionLine') && islandStage.includes('今とちがう栄養があと${need}種類で、戦闘でバランス総攻撃が使える') && islandStage.includes('3種類そろった。戦闘でバランス総攻撃が使える'));
check('スマホ横持ちでも栄養表示を消さない', !/\.readiness-nutrition\s*\{\s*display:\s*none;\s*\}/.test(css));
check('旧62px帯ルールが残っていない', !/#stage-detail-scene-preview\s*\{\s*height:\s*62px/.test(css));

// --- 本文は伸びず、余白はプレビューへ ---
const bodyRule = css.match(/#stage-preview-body\s*\{([^}]*)\}/);
check('本文が flex:1 で空白を抱えない', !!bodyRule && /flex:\s*0\s+1\s+auto/.test(bodyRule[1]), bodyRule && bodyRule[1]);
check('説明文に3行分の高さ確保がある', /\.stage-desc-text\s*\{[^}]*min-height:\s*calc\(1\.65em \* 3/.test(css));

// --- 説明文の長さ: 全メインステージが3行程度 (70字以上) ---
// 2026/12/11 例外: ステージ10(試練の祭壇)は実機指摘「試練の案内が言葉が多すぎる」を受け、
// イベント説明と同じ基準で「1行でやることが分かる」短文にする(証・ステージ11条件は残す)。
const stagesBlock = config.slice(config.indexOf('const STAGES'), config.indexOf('];', config.indexOf('const STAGES')));
const descs = [...stagesBlock.matchAll(/no:\s*(\d+),[^}]*desc:'([^']*)'/g)];
check('メインステージの説明が17件ある', descs.length === 17, 'found ' + descs.length);
descs.forEach(m => {
  if (m[1] === '10') {
    check('ステージ10の説明は1行で分かる短文(40字以内・証とステージ11条件つき)',
      m[2].length <= 40 && m[2].includes('証を ささげて') && m[2].includes('ステージ11'), m[2].length + '字: ' + m[2]);
    return;
  }
  check(`ステージ${m[1]}の説明が70字以上`, m[2].length >= 70, m[2].length + '字: ' + m[2]);
});

// --- 下部: チェックとパーティがフッター内、折りたたみは食材ヒントだけ ---
const footerStart = html.indexOf('id="stage-preview-footer"');
const footerHtml = footerStart >= 0 ? html.slice(footerStart, html.indexOf('</div>\n      </div>', footerStart)) : '';
check('フッター内に出発前チェックがある', footerHtml.includes('id="stage-detail-readiness"'));
check('フッター内にパーティ列がある', footerHtml.includes('id="stage-detail-party-wrap"'));
check('フッター内に下部情報の入れ物がある', footerHtml.includes('id="stage-preview-depart-info"'));
check('フッター内に出発ボタンがある', footerHtml.includes('id="btn-depart"'));
const detailsStart = html.indexOf('id="stage-select-extra-details"');
const detailsHtml = detailsStart >= 0 ? html.slice(detailsStart, html.indexOf('</details>', detailsStart)) : '';
check('折りたたみにチェックが残っていない', !detailsHtml.includes('stage-detail-readiness'));
check('折りたたみにパーティが残っていない', !detailsHtml.includes('stage-detail-party-wrap'));
check('折りたたみの見出しがステージ情報だけ', detailsHtml.includes('ステージ情報') && !detailsHtml.includes('出発前チェック'));
check('雰囲気文の食材ヒント欄が残っていない', !detailsHtml.includes('食材のヒント') && !islandStage.includes('STAGE_DISCOVERY_PREVIEWS') && !islandStage.includes('この島で出会うかも'));
check('ステージ情報は判断材料だけ(モンスターLvとギミック注意)', detailsHtml.includes('stage-detail-monsterlv') && detailsHtml.includes('stage-detail-caution') && !islandStage.includes('探索の特徴：'));
check('胃袋0の理由表示がある', html.includes('id="stage-depart-stomach-note"') && html.includes('胃袋が空っぽ。出発を押すと非常食の案内が出るよ') && islandStage.includes('updateDepartStomachState'));
check('パーティ表示に人数が出る', islandStage.includes('出発パーティ（${fighters.length}人）'));
check('出発ボタンが重複していない', (html.match(/id="btn-open-ex-stage-select"/g) || []).length === 1);

// --- パーティ描画の共通化: メインとイベントの両方が使う ---
check('パーティ描画の共通関数がある', islandStage.includes('function renderStagePreviewParty'));
check('共通関数の呼び出しが2か所以上ある', (islandStage.match(/renderStagePreviewParty\(/g) || []).length >= 3);
check('パーティ枠の表示切り替えがある', islandStage.includes("partyWrapEl.style.display"));

// --- ジオラマ: 縦に大きく、寄り気味 ---
check('ジオラマの高さが460', /const height = 460;/.test(islandStage));
check('ジオラマの引きが1.08', /PULL_BACK = stageNo >= 100 \? 0\.9 : 1\.08/.test(islandStage));
check('プレビュー画像の位置が40%', (islandStage.match(/center 40%\/cover/g) || []).length >= 2);

// --- プレビューの霧: 島の形が読み取れる濃さ(全ステージ同じ基準) ---
check('ジオラマの霧が島の範囲に掛からない距離', islandStage.includes('new THREE.Fog(skyColor, 12, 30)'));
check('空の色が影色寄りで白っぽくない', islandStage.includes("lerp(new THREE.Color(theme?.shade || '#c98270'), 0.62)"));
check('未解放ステージの目隠し表示が残る', islandStage.includes('st.unlocked && !sailDiscoveryBlocked ? getStagePreviewDioramaUrl(st.no) : null'));

// --- 解放まわりの機能は変えていない ---
check('未解放ステージを一覧に出さない処理が残る', islandStage.includes('if (!st.unlocked) return;'));
check('未発見ステージを一覧に出さない処理が残る', islandStage.includes('if (discoveryBlocked) return;'));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
