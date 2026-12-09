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
check('CSS: カード高さは固定520pxでない', !boxRule.includes('520px') && boxRule.includes('height: auto'));
check('CSS: PC広画面でも固定580px高さでない', !css.includes('height: min(580px, 92vh)'));
check('CSS: 経験値バーのスタイルがある', css.includes('.denpa-exp-bar-track') && css.includes('.denpa-exp-bar-fill'));
check('CSS: 変化前表示のスタイルがある', css.includes('.denpa-before') && css.includes('.denpa-lv-before'));
check('CSS: 縦の短い画面(横持ち)向け調整がある', /@media \(max-height: 480px\) \{[^}]*\.denpa-status-box/.test(css) || css.includes('@media (max-height: 480px)'));

// JS: 変化前→変化後の算出と経験値バー
check('JS: setBeforeAfter で変化前→変化後を出す', dexTs.includes('setBeforeAfter') && dexTs.includes('`${before} → `'));
check('JS: HPの変化前は maxHp - hpGrow', dexTs.includes('maxHp - r.hpGrow'));
check('JS: ぼうぎょの変化前は表示式を変化前の値で評価', dexTs.includes('(maxHp - r.hpGrow) * 0.2 + (atk - r.atkGrow) * 0.45'));
check('JS: すばやさの変化前は startLevel で評価', dexTs.includes('r.startLevel * 1.5'));
check('JS: Lvの変化前表示がある', dexTs.includes('denpa-lv-before') && dexTs.includes('r.startLevel < level'));
check('JS: 経験値バーは calcNextExp に対する割合', dexTs.includes('denpa-exp-bar-fill') && dexTs.includes('curExp / needExp'));
check('JS: 最大レベルではバー満タン', dexTs.includes('level >= MAX_LEVEL ? 100'));
check('JS: レベルアップ時のみ is-levelup を付ける', dexTs.includes("classList.toggle('is-levelup', isLevelUp)"));

// テストチェーン登録
check('npm test のチェーンに test_levelup_card_display.js がある',
  (pkg.scripts.test || '').includes('test/test_levelup_card_display.js'));

console.log(`\n結果: ${passed} passed / ${failed} failed`);
process.exit(failed ? 1 : 0);
