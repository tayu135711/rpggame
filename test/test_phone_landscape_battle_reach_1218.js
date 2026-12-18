// スマホ横持ち(740x360/740x300)戦闘まわり未到達画面点検の回帰テスト (2026/12/18)
// 勝利リザルトとレベルアップが低画面で切れない形を固定する。
const fs = require('fs');
const path = require('path');
const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'style.css'), 'utf8');
let passed = 0, failed = 0;
function check(name, ok) {
  if (ok) { passed++; console.log('  [PASS] ' + name); }
  else { failed++; console.log('  [FAIL] ' + name); }
}
const block = css.slice(css.indexOf('続き点検(戦闘まわり)'));
check('横持ち低画面ブロックがある', css.includes('@media (orientation: landscape) and (max-height: 430px)'));
check('装備管理のキャラ枠が低画面で畳まれる', /#party-box\.equipment-mode \.denpa-equip-char-box \{ display: none; \}/.test(block));
check('勝利リザルトの箱が低画面で画面内に収まる', /#battle-victory-box \{ padding: 8px 14px 10px; max-height: calc\(100dvh - 12px\); \}/.test(block));
check('勝利リザルトの行が詰まっている', /\.battle-victory-row \{ padding: 4px 8px; gap: 8px; \}/.test(block));
check('勝利リザルトの次へボタンが40px以上', /#btn-battle-victory-close \{ margin-top: 6px; min-height: 40px; \}/.test(block));
check('レベルアップのステータス行が詰まっている', /\.denpa-stat-row \{ padding: 1px 4px; \}/.test(block));
check('レベルアップの経験値欄の余白が詰まっている', /\.denpa-exp-block \{ padding-top: 4px; margin-top: 4px; \}/.test(block));
console.log(`結果: ${passed} passed / ${failed} failed`);
process.exit(failed ? 1 : 0);
