// レベルアップカード表示の改善(2026/12/09)の固定テスト。
// - 左カードの空白詰め(space-between廃止・固定高さ廃止)
// - ステータスの「変化前 → 変化後 +上昇値」表示
// - 次のレベルまでの経験値バー
// 数値計算は不変で表示のみの変更であることを、HTML/CSS/JSの静的チェックで固定する。
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'css/style.css'), 'utf8');
const dexTs = fs.readFileSync(path.join(root, 'js/island-dex.ts'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

let passed = 0, failed = 0;
function check(name, ok, detail = '') {
  if (ok) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? ' ' + detail : ''}`); }
}

console.log('\n--- レベルアップカード表示 ---');

// HTML: 変化前表示と経験値バーの器がある
for (const id of ['denpa-before-hp', 'denpa-before-mp', 'denpa-before-atk', 'denpa-before-def', 'denpa-before-spd', 'denpa-lv-before', 'denpa-exp-bar-fill', 'denpa-exp-bar-label']) {
  check(`HTML: #${id} がある`, html.includes(`id="${id}"`));
}
// 既存の表示idは残っている(他の処理が参照するため)
for (const id of ['denpa-val-hp', 'denpa-val-mp', 'denpa-val-atk', 'denpa-val-def', 'denpa-val-spd', 'denpa-val-lv', 'denpa-val-total-exp', 'denpa-val-next-exp', 'denpa-gain-hp', 'denpa-gain-mp', 'denpa-gain-atk', 'denpa-gain-def', 'denpa-gain-spd']) {
  check(`HTML: 既存 #${id} が残っている`, html.includes(`id="${id}"`));
}
// HPとMPは別行(変化前表示で横に詰まらない)
check('HTML: HP行とMP行が分かれている', (html.match(/class="denpa-stat-row"/g) || []).length >= 5);
check('HTML: HP/MP同行のインライン余白が無い', !html.includes('denpa-lbl" style="margin-left:8px;"'));

// CSS: 空白詰め
const leftRule = (css.match(/\.denpa-status-left \{[^}]*\}/) || [''])[0];
check('CSS: 左パネルは space-between で引き伸ばさない', !leftRule.includes('justify-content: space-between') && leftRule.includes('justify-content: flex-start'));
const boxRule = (css.match(/\.denpa-status-box \{[^}]*\}/) || [''])[0];
// 2026/12/09 変更(レベルアップカード統一): キャラごとに大きさが変わる不快感への対応で、
// カード高さは全キャラ共通に固定し、下半分だけをスクロールさせる形に変えた
check('CSS: カード高さは全キャラ共通の固定値', boxRule.includes('height: min(660px, 94vh)'));
check('CSS: 下半分だけスクロールする器がある', css.includes('.denpa-status-lower') && html.includes('class="denpa-status-lower"'));
check('CSS: 通知2行ぶんの高さ確保がある', css.includes('.denpa-status-notices') && html.includes('class="denpa-status-notices"'));
check('CSS: プレビューは固定枠表示', /\.denpa-char-art \{[^}]*width: 220px;[^}]*height: 220px;/.test(css));
check('CSS: 経験値バーのスタイルがある', css.includes('.denpa-exp-bar-track') && css.includes('.denpa-exp-bar-fill'));
check('CSS: 変化前表示のスタイルがある', css.includes('.denpa-before') && css.includes('.denpa-lv-before'));
check('CSS: 縦の短い画面(横持ち)向け調整がある', /@media \(max-height: 480px\) \{[^}]*\.denpa-status-box/.test(css) || css.includes('@media (max-height: 480px)'));

// JS: 変化前→変化後の算出と経験値バー
check('JS: setBeforeAfter で変化前→変化後を出す', dexTs.includes('setBeforeAfter') && dexTs.includes('`${before} → `'));
check('JS: HPの変化前は maxHp - hpGrow', dexTs.includes('maxHp - r.hpGrow'));
check('JS: ぼうぎょは数値ステータス表示', dexTs.includes('const def = defOf(fighter)') && dexTs.includes('elDef.textContent = String(def)'));
check('JS: うけるダメージ割合はステータス確認だけ短く添える', dexTs.includes("isLevelUp ? '' : '（うけるダメージ100%）'"));
check('JS: ぼうぎょ共通定義がある', fs.readFileSync(path.join(root, 'js/config.ts'), 'utf8').includes('function getDefenseStat'));
check('HTML: ぼうぎょ割合の短い注記の器がある', html.includes('id="denpa-def-note"'));
check('JS: すばやさは実速度定義で評価', dexTs.includes('getBaseSpeed'));
check('JS: Lvの変化前表示がある', dexTs.includes('denpa-lv-before') && dexTs.includes('r.startLevel < level'));
check('JS: 経験値バーは calcNextExp に対する割合', dexTs.includes('denpa-exp-bar-fill') && dexTs.includes('curExp / needExp'));
check('JS: 最大レベルではバー満タン', dexTs.includes('level >= MAX_LEVEL ? 100'));
check('JS: レベルアップ時のみ is-levelup を付ける', dexTs.includes("classList.toggle('is-levelup', isLevelUp)"));

// 2026/12/09 追加(レベルアップカード統一): プレビューの大きさ統一とプレゼント説明の行表示
const partyTs = fs.readFileSync(path.join(root, 'js/party.ts'), 'utf8');
check('JS: アイコン撮影は共通フレーミング(frameIconCamera)を使う', partyTs.includes('function frameIconCamera'));
check('JS: フレーミングは画角から収まる距離を計算する', partyTs.includes('Math.max(halfW, halfH) / tanHalf * 1.12'));
check('JS: 撮影結果を測って寄せ直す2段撮影がある', partyTs.includes('function renderFramedCapture') && partyTs.includes('const targetFill = 0.9') && (partyTs.match(/renderFramedCapture\(model, /g) || []).length >= 4);
check('JS: 旧フレーミング(最大寸法×0.7×2.3)が残っていない', !partyTs.includes('radius * 2.3'));
check('JS: ステータス用プレビュー(384px)がある', partyTs.includes('function getStatusPreviewUrl') && partyTs.includes('renderFramedCapture(model, 384)'));
// 横展開: パーティ画面の大型ポートレートも撮影結果を測って寄せ直す(基準0.88)
check('JS: ポートレートも2段撮影で見かけの大きさをそろえる', partyTs.includes('function getPartyPortraitUrl') && partyTs.includes('const targetFill = 0.88'));
// 専用装備ボタンが押せない不具合: 会話ウィンドウ(--z-confirm)がカードより手前だと
// カード下部を覆ってボタンが押せなくなるため、カードは会話より手前に出す
check('CSS: ステータスモーダルは会話ウィンドウより手前', css.includes('z-index: calc(var(--z-confirm) + 1);') && css.includes('#denpa-status-modal'));
// 縦が短い画面で上半分が縮んで下半分へ重ならないこと・パネル全体スクロールへ切り替わること
check('CSS: 上半分は縮ませない', /\.denpa-status-header,\s*\n\.denpa-stats-list,\s*\n\.denpa-exp-block \{\s*\n  flex: none;/.test(css));
check('CSS: 縦が短い画面では左パネル全体がスクロールする', /@media \(max-height: 480px\) \{[\s\S]*?\.denpa-status-left \{\s*\n    overflow-y: auto;/.test(css));
check('JS: ステータス画面はプレビュー画像を使う', dexTs.includes('getStatusPreviewUrl(fighter)'));
check('JS: プレゼント説明はアイテムごとの行で出す', dexTs.includes('denpa-present-growth-row') && dexTs.includes('denpa-present-growth-rest'));
check('CSS: プレゼント行のスタイルがある', css.includes('.denpa-present-growth-row') && css.includes('.denpa-present-growth-name'));

// テストチェーン登録
check('npm test のチェーンに test_levelup_card_display.js がある',
  (pkg.scripts.test || '').includes('test/test_levelup_card_display.js'));

console.log(`\n結果: ${passed} passed / ${failed} failed`);
process.exit(failed ? 1 : 0);
