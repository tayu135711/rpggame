/**
 * test/test_shop_ui.js — 店UIの使いやすさ改善 (2026/12/03 追加)
 *
 * 実行方法: node test/test_shop_ui.js
 * 重い処理なし。ソース文字列を読む静的チェック+横向き寸法の数値確認。
 * 背景: プレイヤーから「ダイヤショップとか、島にある店の売ってるUIが使いにくい」
 * という意見があった。客観的に確認できた問題と、その修正が入っているかを見る:
 *   1. 横向き(914×331)で店の一覧パネルが約100pxしか見えなかった
 *      → 横向きでは左カラム(店名・セリフ・でる)+右カラム(一覧 全高)の2カラムにする
 *   2. タブ/カテゴリボタンが44px未満だった(.btnではないため基盤ルールが効かない)
 *   3. 買う/選ぶたびに一覧のスクロールが先頭に戻っていた → 位置を保つ
 *   4. ダイヤの買い物が1タップ即購入だった → 確認ダイアログを挟む(コインは従来どおり)
 *   5. ガチャのタブに古い価格(コイン30)が残っていた(実際は300) → 定数から出す
 *   6. 村の店モーダルのボタンが44px未満だった → min-height:44px
 *   7. どうぐやのカテゴリ判定が品名の文字列依存だった → 行のクラスで判定する
 * 商品・価格・効果は変えていないこともあわせて確認する。
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');
const css = read('css/style.css');
const html = read('index.html');
const shopSrc = read('js/island-shop.ts');
const fusionSrc = read('js/island-fusion.ts');
const villageSrc = read('js/village-town.ts');

let passed = 0, failed = 0;
function check(label, ok, detail) {
  if (ok) { passed++; console.log(`  [PASS] ${label}`); }
  else { failed++; console.log(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); }
}

// CSSのコメントを除いた本文(コメント内の数値・色を拾わないため)
const cssCode = css.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));

// --- 1. 横向きの店レイアウト ---
const landIdx = cssCode.indexOf('.island-shop-screen .shop-list-panel');
check('横向き用の店レイアウト(.island-shop-screen .shop-list-panel)がある', landIdx >= 0);
const landBlock = landIdx >= 0 ? cssCode.slice(cssCode.lastIndexOf('@media', landIdx), cssCode.indexOf('\n}', landIdx) + 2 + 400) : '';
check('横向きブロックは orientation: landscape / max-height: 520px / min-width: 701px の条件',
  /@media \(orientation: landscape\) and \(max-height: 520px\) and \(min-width: 701px\) \{[^]*?\.island-shop-screen \.shop-list-panel/.test(cssCode));
check('横向きでは一覧パネルが右カラム( right 指定・transform なし)',
  /\.island-shop-screen \.shop-list-panel \{[^}]*right:\s*max\(12px/.test(cssCode) &&
  /\.island-shop-screen \.shop-list-panel \{[^}]*transform:\s*none/.test(cssCode));
check('横向きでは3店のパネルの max-height 制限を外す(全高で使う)',
  /#shop-list-panel, #diamond-shop-list-panel, #fusion-shop-list-panel \{ max-height: none; \}/.test(landBlock));
check('横向きでは でる ボタンが左下に移る',
  /#btn-shop-exit, #btn-diamond-shop-exit, #btn-fusion-shop-exit \{[^}]*left:\s*16px/.test(landBlock));
check('横向きブロックに #hex の直書きがない', !/#[0-9a-fA-F]{3,8}\b/.test(landBlock), (landBlock.match(/#[0-9a-fA-F]{3,8}\b/g) || []).join(','));

// 横向き 914×331 での寸法を、CSSに書かれた数値から計算して重なりを見る
{
  const W = 914, H = 331;
  const panelRule = (cssCode.match(/\.island-shop-screen \.shop-list-panel \{([^}]*)\}/) || [])[1] || '';
  const widthMin = panelRule.match(/width:\s*min\((\d+)px,\s*(\d+)vw\)/);
  const panelW = widthMin ? Math.min(Number(widthMin[1]), W * Number(widthMin[2]) / 100) : 0;
  const panelRight = 12, panelTop = 12, panelBottom = 12;
  const panel = { l: W - panelRight - panelW, t: panelTop, r: W - panelRight, b: H - panelBottom };
  check('横向きの一覧パネルは高さ280px以上を確保できる(以前は約99px)', panel.b - panel.t >= 280, `panel height=${panel.b - panel.t}`);
  // セリフ(左16px・幅 min(400px,42vw))とパネルが横に重ならない
  const dlgW = Math.min(400, W * 0.42);
  check('横向きでセリフ欄(左カラム)と一覧パネルが重ならない', 16 + dlgW < panel.l, `dialogue right=${16 + dlgW}, panel left=${panel.l}`);
  // でるボタン(左16px・概算幅130px)とパネルが重ならない
  check('横向きで でる ボタンと一覧パネルが重ならない', 16 + 130 < panel.l, `panel left=${panel.l}`);
}

// --- 1b. 横向き: どうぐや一覧の2カラム化と行の圧縮 (2026/12/04 追加) ---
// 実機で「一度に2品しか見えない」との指摘を受け、幅861px以上の横向きでは
// どうぐやだけグリッド化し、それ未満では1カラムのまま余白を詰める形にした。
// landBlock は先頭数百文字しか切り出さないため、ここではメディアクエリ全体を切り直す
{
  const mediaStart = cssCode.lastIndexOf('@media', landIdx);
  const landFull = mediaStart >= 0 ? cssCode.slice(mediaStart, cssCode.indexOf('\n}', landIdx) + 2) : '';
  check('横向きブロック全体を切り出せる', landFull.length > 400, `len=${landFull.length}`);
  check('横向きでは商品行が圧縮される(padding 8px 10px)',
    /\.island-shop-screen \.shop-item-row \{ padding: 8px 10px;/.test(landFull));
  check('幅861px未満の横向きブロックでは一覧をグリッド化しない(細くなりすぎるため)',
    !/#item-shop-list \{[^}]*display: grid/.test(landFull));

  const gridStart = cssCode.indexOf('@media (orientation: landscape) and (max-height: 520px) and (min-width: 861px)');
  const gridBlock = gridStart >= 0 ? cssCode.slice(gridStart, cssCode.indexOf('\n}', gridStart) + 2) : '';
  check('幅861px以上の横向きブロックがある', gridBlock.length > 200, `len=${gridBlock.length}`);
  check('幅861px以上の横向きでどうぐや一覧(#item-shop-list)が2カラムグリッド',
    /#item-shop-list \{[^}]*display: grid;/.test(gridBlock) &&
    /#item-shop-list \{[^}]*grid-template-columns: repeat\(2,/.test(gridBlock));
  check('グリッドでタブと見出し行は全幅(grid-column: 1 / -1)',
    /#item-shop-list > \.shop-tab-bar \{[^}]*grid-column: 1 \/ -1/.test(gridBlock) &&
    /#item-shop-list > \.shop-section-title \{[^}]*grid-column: 1 \/ -1/.test(gridBlock));
  check('グリッドでカテゴリと所持金が同じ行(grid-row: 2)に並び、ヘッダーの縦幅を節約する',
    /#item-shop-list > \.shop-category-bar \{[^}]*grid-row: 2/.test(gridBlock) &&
    /#item-shop-list > \.shop-wallet-note \{[^}]*grid-row: 2/.test(gridBlock));
  check('グリッドの末尾に余白があり、最後の行が下端に張り付かない',
    /#item-shop-list \{[^}]*padding-bottom: 6px/.test(gridBlock));
  check('ダイヤショップ一覧は2カラム化しない(見出し区切りで品が1つずつ並ぶ構成のため)',
    !/#diamond-shop-list \{[^}]*display: grid/.test(gridBlock));
}

// --- 2. タップ対象の大きさ ---
{
  const tabRule = (cssCode.match(/\.shop-tab-btn \{([^}]*)\}/) || [])[1] || '';
  check('.shop-tab-btn は min-height: 44px', /min-height:\s*44px/.test(tabRule), tabRule.replace(/\s+/g, ' ').slice(0, 120));
  const catRule = (cssCode.match(/\.shop-category-btn \{([^}]*)\}/) || [])[1] || '';
  check('.shop-category-btn は min-height: 44px', /min-height:\s*44px/.test(catRule), catRule.replace(/\s+/g, ' ').slice(0, 120));
}

// --- 3. スクロール位置の保持 ---
check('どうぐや: 再描画でパネルのスクロール位置を戻している',
  /const prevScrollTop = shopPanel \? shopPanel\.scrollTop : 0;/.test(shopSrc) &&
  (shopSrc.match(/shopPanel\.scrollTop = prevScrollTop;/g) || []).length >= 2);
check('ダイヤショップ: 再描画でパネルのスクロール位置を戻している',
  /diamondPanel\.scrollTop = prevScrollTop;/.test(shopSrc));
check('合成屋: パネルと候補グリッドのスクロール位置を戻している',
  /fusionPanel\.scrollTop = prevPanelScrollTop;/.test(fusionSrc) &&
  /newGrid\.scrollTop = prevGridScrollTop;/.test(fusionSrc));

// --- 4. ダイヤ購入の確認 ---
check('ダイヤ購入の確認ヘルパー confirmDiamondPurchase がある',
  /function confirmDiamondPurchase\(/.test(shopSrc) && /openConfirmDialog/.test(shopSrc));
for (const [label, fn] of [['もういっかい！', 'buyCatchInsurance'], ['けいけんブースト', 'buyExpBoost'], ['あまい香り', 'buySweetScent']]) {
  check(`ダイヤ商品「${label}」は確認を挟んでから買う`, new RegExp(`confirmDiamondPurchase\\([^;]*${fn}\\)`).test(shopSrc));
  check(`買う処理 ${fn} 自体は残っている`, new RegExp(`function ${fn}\\(`).test(shopSrc));
}

// --- 5. ガチャ削除(2026/12/06: ガチャはすべて廃止。栄養装備は直接購入) ---
check('ガチャモーダルが index.html に無い', !/id="gacha-modal"/.test(html) && !/btn-gacha-pull/.test(html));
check('ガチャの入口 openGachaModal / openPremiumEquipGacha が無い',
  !/function openGachaModal\(/.test(shopSrc) && !/function openPremiumEquipGacha\(/.test(fusionSrc));
check('栄養の余韻つき星4装備は部位を選んで直接買える',
  /btn-buy-nutrition-equip-head/.test(shopSrc) && /btn-buy-nutrition-equip-body/.test(shopSrc)
  && /btn-buy-nutrition-equip-feet/.test(shopSrc) && /function buyNutritionEquip\(/.test(shopSrc));
check('栄養装備の購入も確認を挟む',
  /confirmDiamondPurchase\([^;]*buyNutritionEquip/.test(shopSrc));

// --- 6. 村の店モーダルのボタン ---
check('村の店: 買うボタンが min-height:44px', /min-width:92px;min-height:44px;/.test(villageSrc));
check('村の店: とじるボタンが min-height:44px', /data-vt="close" style="[^"]*min-height:44px/.test(villageSrc));

// --- 7. どうぐやのカテゴリ判定はクラスで行う ---
check('カテゴリ判定が品名の文字列ではなく行のクラスで行われる',
  /classList\.contains\('shop-fishing-row'\)/.test(shopSrc) &&
  !/text\.includes\('つりざお'\)/.test(shopSrc));
check('「かざりもの」見出し行もデコカテゴリに付く', /shop-section-title shop-decoration-row/.test(shopSrc));

// --- 商品・価格は変えていない ---
check('どうぐやの価格は従来どおり(きずぐすり15/ふっかつ40/MP20)',
  /const POTION_PRICE\s*=\s*15;/.test(shopSrc) &&
  /const REVIVE_PRICE\s*=\s*40;/.test(shopSrc) &&
  /const MP_POTION_PRICE\s*=\s*20;/.test(shopSrc));

console.log(`\n店UIのテスト: ${passed}件 合格 / ${failed}件 不合格`);
process.exit(failed ? 1 : 0);
