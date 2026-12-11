#!/usr/bin/env node
// UI統一点検 (通常画面) (2026/12/11) の回帰テスト
//   料理と設定は見出し・「とじる」を固定し本文だけスクロールする。
//   そうびのボタンはスマホ横持ちでも押しやすい高さにする。
//   図鑑は絞り込み0件のとき空欄にせず理由を出す。
const fs = require('fs');
const path = require('path');

const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'style.css'), 'utf8');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const dex = fs.readFileSync(path.join(__dirname, '..', 'js', 'island-dex.ts'), 'utf8');

let passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log('  [PASS] ' + name); }
  else { failed++; console.log('  [FAIL] ' + name + (detail ? ' — ' + detail : '')); }
}

// 料理: 箱は縦並びで一覧だけスクロールし、とじるが末尾に沈まない
check('料理の箱が縦並びで固定される', /#cooking-box\s*\{[^}]*display:\s*flex;[^}]*flex-direction:\s*column;[^}]*overflow:\s*hidden/.test(css));
check('料理一覧だけがスクロールする', /#cooking-list\s*\{[^}]*flex:\s*1 1 auto;[^}]*min-height:\s*0;[^}]*overflow-y:\s*auto/.test(css));
check('料理の見出しととじるが縮まない', /#cooking-box > :not\(#cooking-list\)\s*\{\s*flex:\s*0 0 auto/.test(css));

// 設定: 本文ラッパーだけスクロールし、とじるはラッパーの外にある
check('設定の本文ラッパーがある', html.includes('<div class="settings-scroll">'));
const scrollOpen = html.indexOf('<div class="settings-scroll">');
const settingsClose = html.indexOf('id="btn-audio-settings-close"');
check('設定のとじるが本文ラッパーの外にある', scrollOpen >= 0 && settingsClose > scrollOpen && html.slice(scrollOpen, settingsClose).includes('</div>'));
check('設定の箱が縦並びで固定される', /#audio-settings-box\s*\{\s*display:\s*flex;\s*flex-direction:\s*column;\s*overflow:\s*hidden/.test(css));
check('設定の本文だけがスクロールする', /\.settings-scroll\s*\{[^}]*flex:\s*1 1 auto;[^}]*min-height:\s*0;[^}]*overflow-y:\s*auto/.test(css));

// そうび: タッチ対象の高さ
check('そうびのメンバー切替が40px以上の高さ', /\.denpa-equip-member-tab\s*\{[^}]*min-height:\s*40px/.test(css));
check('そうびの部位ボタンが40px以上の高さ', /\.denpa-equip-part-btn\s*\{[^}]*min-height:\s*40px/.test(css));

// 図鑑: 絞り込み0件の案内
check('図鑑の0件案内がある', dex.includes('dex-empty-note') && dex.includes('filteredEnemyCells.length === 0'));
check('図鑑の0件案内が一覧いっぱいに広がる', /\.dex-empty-note\s*\{[^}]*grid-column:\s*1 \/ -1/.test(css));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
