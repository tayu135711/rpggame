#!/usr/bin/env node
// ステージ選択画面のプレビュー拡大と右下の空白改善 (2026/12/09 実機指摘) の回帰テスト
//   - プレビューが余白を吸収して大きくなる (固定高さの帯に戻らない)
//   - 説明文が3行程度の長さを持つ
//   - パーティが折りたたみの中ではなく下部にある (出発前チェックは2026/12/12撤去)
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

// --- 下部: パーティがフッター内、折りたたみはステージ情報だけ ---
const footerStart = html.indexOf('id="stage-preview-footer"');
const footerHtml = footerStart >= 0 ? html.slice(footerStart, html.indexOf('</div>\n      </div>', footerStart)) : '';
// 2026/12/12 ユーザー決定: 出発前チェックの欄は撤去
check('出発前チェックの欄が無い', !html.includes('stage-detail-readiness') && !islandStage.includes('出発前チェック'));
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
// 2026/12/16: 試練ボタンは詳細画面から外された。出発ボタンは1つだけ
check('出発ボタンが重複していない', (html.match(/id="btn-depart"/g) || []).length === 1 && !html.includes('id="btn-open-ex-stage-select"'));

// --- パーティ描画の共通化: メインとイベントの両方が使う ---
check('パーティ描画の共通関数がある', islandStage.includes('function renderStagePreviewParty'));
check('共通関数の呼び出しが2か所以上ある', (islandStage.match(/renderStagePreviewParty\(/g) || []).length >= 3);
check('パーティ枠の表示切り替えがある', islandStage.includes("partyWrapEl.style.display"));

// --- ジオラマ: 縦に大きく、寄り気味 ---
check('ジオラマの高さが460', /const height = 460;/.test(islandStage));
check('ジオラマのカメラが全ステージ共通', islandStage.includes('camera.position.set(1.05, 1.3, 4.35)'));
check('プレビュー画像の位置が40%', (islandStage.match(/center 40%\/cover/g) || []).length >= 2);

// --- プレビューの霧: 島の形が読み取れる濃さ(全ステージ同じ基準) ---
check('ジオラマの霧がボスにはほぼ掛からない距離', islandStage.includes('new THREE.Fog(skyColor, 9, 26)'));
check('空の色が影色寄りで白っぽくない', islandStage.includes("lerp(new THREE.Color(theme?.shade || '#c98270'), 0.62)"));
check('未解放ステージの目隠し表示が残る', islandStage.includes('st.unlocked && !sailDiscoveryBlocked ? getStagePreviewDioramaUrl(st.no) : null'));

// --- ボスをデカデカと見せる (2026/12/24 ユーザー意見) ---
check('ボスの種族を STAGE_BOSS_TYPE_IDX から引く', islandStage.includes('function getStagePreviewBossIdx') && islandStage.includes('STAGE_BOSS_TYPE_IDX'));
check('ステージ11のボス(バーガーファイター)を補う', /stageNo === 11\) return 95/.test(islandStage));
check('ボスを中央に大きく置く', islandStage.includes('bossModel.position.set(0, 0, 0)') && islandStage.includes('Math.min(2.0 * bossScaleComp / bossH, 4.8 / bossProjectedW, 2.3 / bossH)'));
check('ボスがカメラへ斜めに向く', islandStage.includes('bossModel.rotation.y = 0.22'));
check('ボスだけを見せ、代表てきと群れを出さない',
  islandStage.includes('const m1 = bossModel ? null') && islandStage.includes('const m2 = bossModel ? null')
  && islandStage.includes('const crowdList = bossModel ? []'));
check('未クリアのボスは黒いシルエットで出す', islandStage.includes('MeshBasicMaterial') && islandStage.includes('color: 0x1a1420') && islandStage.includes('if (!revealBoss) toSilhouetteModel(bossModel)'));
check('色は本編と同じレンダリング設定', islandStage.includes('renderer.toneMapping = THREE.NoToneMapping') && islandStage.includes('renderer.outputEncoding = THREE.LinearEncoding') && !islandStage.includes('ACESFilmicToneMapping'));
check('ライティングが本編並みの強さ', islandStage.includes('stageNo >= 100 ? 0.85 : 0.78') && islandStage.includes('stageNo >= 100 ? 0.6 : 0.52'));
check('白い覆いと彩度補正が無い', !css.includes('linear-gradient(180deg, rgba(255,255,255,.08)') && !css.includes('filter: saturate(1.1)'));
check('ボスの素材が届くまでジオラマを固定しない', islandStage.includes('[bossModel, m1, m2].concat(crowd.children)'));
check('ボス名の札がHTMLにある', html.includes('id="stage-detail-boss-name"'));
check('ボス名の札に省略表示がある', /#stage-detail-boss-name\s*\{[^}]*text-overflow:\s*ellipsis/.test(css));
check('未解放・未発見ではボス名を伏せる', islandStage.includes('renderStagePreviewBossPlate(st.no, !!st.unlocked && !sailDiscoveryBlocked)'));
check('イベントでもボス名を出す(106は除く)', islandStage.includes('renderStagePreviewBossPlate(stageNo, unlocked && stageNo !== 106)'));

// --- 解放まわりの機能は変えていない ---
check('未解放ステージを一覧に出さない処理が残る', islandStage.includes('if (!st.unlocked) return;'));
check('未発見ステージを一覧に出さない処理が残る', islandStage.includes('if (discoveryBlocked) return;'));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
