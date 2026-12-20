// 2026/12/11 実機指摘2件の回帰テスト
// 1. ステージ7の熱ゲージが島へ戻ったあとも残る
// 2. 食材合成屋の候補カードが画面下で切れる / 入店時に別れの挨拶が出る
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let pass = 0, fail = 0;
function check(name, ok) {
  if (ok) { pass++; } else { fail++; console.log('NG:', name); }
}

const stage7 = read('js/maze-stage7.ts');
const main = read('js/main.ts');
const islandStage = read('js/island-stage.ts');
const fusion = read('js/island-fusion.ts');
const shop = read('js/island-shop.ts');
const css = read('css/style.css');

// --- 熱ゲージ ---
check('熱ゲージを消す関数 hideStage7HeatGauge がある', /function hideStage7HeatGauge/.test(stage7));
check('熱ゲージの判定が islandOverlayOpen も見る', /islandFlagOpen/.test(stage7) && /islandOverlayOpen/.test(stage7));
check('熱ゲージは戦闘中に出さない', /inBattle/.test(stage7));
check('熱ゲージの更新が場面分岐の外で呼ばれる', (() => {
  const callIdx = main.indexOf("if (typeof updateStage7HeatGauge === 'function') updateStage7HeatGauge();");
  const branchIdx = main.indexOf('if (roomBattleActive) {');
  return callIdx !== -1 && branchIdx !== -1 && callIdx < branchIdx;
})());
check('熱ゲージの更新呼び出しは1か所だけ', (main.match(/updateStage7HeatGauge\(\)/g) || []).length === 1);
check('島帰還の片付けで熱ゲージを消す', /hideStage7HeatGauge/.test(islandStage));
check('島帰還の片付けで潮バッジと追跡の暗転も消す', /stage6-tide-badge/.test(islandStage) && /chase-vignette/.test(islandStage));

// --- 入店時の挨拶 ---
check('合成屋の入店挨拶から別れの挨拶を除く', /fusionEntryLines/.test(fusion) && /startsWith\('また'\)/.test(fusion)); // 2026/12/17 店主変更で接頭辞が変わり再発したため「また」で除く
check('どうぐやの入店挨拶から別れの挨拶を除く', /SWEET_POTATO_LINES\.filter\(\(l\) => !l\.startsWith\('また きてね'\)\)/.test(shop));
check('ダイヤショップの入店挨拶から別れの挨拶を除く', /SQUID_MERCHANT_LINES\.filter\(\(l\) => !l\.startsWith\('また'\)\)/.test(shop)); // 2026/12/20「また来いよ！」も除くため接頭辞へ広げた

// --- 合成屋の候補グリッド ---
check('合成屋パネルは固定で候補グリッドだけスクロールする', /#fusion-shop-list-panel \{[^}]*overflow: hidden/.test(css) && /#fusion-shop-list-panel \.fusion-grid \{[^}]*overflow-y: auto/.test(css));
check('候補グリッドは残りの高さを全部使う', /#fusion-shop-list-panel \.fusion-grid \{[^}]*flex: 1 1 auto/.test(css) && /#fusion-shop-list-panel \.fusion-grid \{[^}]*min-height: 0/.test(css));
check('候補一覧のラッパーが縦並びで高さを埋める', /#fusion-shop-list \{[^}]*display: flex/.test(css) && /#fusion-shop-list \{[^}]*min-height: 0/.test(css));
check('スクロール案内の要素と出し分けがある', /fusion-scroll-hint/.test(fusion) && /fusion-grid-scrollable/.test(fusion) && /\.fusion-scroll-hint \{/.test(css));
check('横向きではパネルの高さ指定を解除する', /#fusion-shop-list-panel \{ height: auto; \}/.test(css));
check('合成の仕様文言(2体はいなくなる・育成は引き継がれない)が残っている', /かけあわせた2体は いなくなるよ/.test(fusion) && /育てた分は 引き継がれないよ/.test(fusion));

// --- 合成の読み(2026/12/11 実機指摘: 「がっせい」は誤読、正しくは「ごうせい」) ---
check('合成ボタンと確認ボタンが「ごうせいする」になっている', /ごうせいする（\$\{FUSION_COST_COINS\}コイン）/.test(fusion) && /yesLabel: 'ごうせいする'/.test(fusion));
check('誤読「がっせい」が合成まわりのソースに残っていない', !/がっせい/.test(fusion) && !/がっせい/.test(shop));

console.log(`test_fusion_gauge_fix: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
