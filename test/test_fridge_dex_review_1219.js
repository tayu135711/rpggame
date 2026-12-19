/* 厳し目評価(2026/12/19)冷蔵庫・図鑑・ボックス・捕獲まわりの回帰テスト */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let passed = 0, failed = 0;
function check(name, cond) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}`); }
}
const css = read('css/style.css');
const battleUi = read('js/battle-ui.ts');
const dex = read('js/island-dex.ts');

// 図鑑バナー: 各行が縦積み+すき間で、折り返しても重ならない
const banner = css.slice(css.indexOf('#dex-reward-banner {'), css.indexOf('#dex-reward-banner {') + 900);
check('図鑑バナーは縦積みflex', /#dex-reward-banner \{[^}]*display:flex; flex-direction:column/.test(banner));
check('図鑑バナーに行間のすき間', /#dex-reward-banner \{[^}]*gap:4px; line-height:1\.5/.test(banner));
check('ごほうび行は幅上限+折り返し', /\.dex-next-reward \{[^}]*max-width:100%[^}]*overflow-wrap:anywhere/.test(banner));
check('コンプリート行は幅上限+折り返し', /\.dex-complete-banner \{[^}]*max-width:100%[^}]*overflow-wrap:anywhere/.test(banner));
check('記録行はブロック表示', /\.dex-boss-rush-record \{ display:block/.test(banner));
check('図鑑題名と進捗にすき間', css.includes('#dex-box .modal-title { gap:10px; }'));

// 捕獲: ボス初回はボタン文字で理由が分かる(titleだけに頼らない)
check('ボス初回は「再戦でつめられる」表示', battleUi.includes("isBossCaptureLocked(capTargetForText) ? '再戦でつめられる' : '弁当につめられない'"));
check('捕獲不可の理由titleは維持', battleUi.includes('ボスは 1回 たおしたあとの再戦で 弁当につめられるよ'));

// 図鑑の未捕獲ボス案内と捕獲ロックの集合がそろっている
check('図鑑に未捕獲ボスの再戦案内', dex.includes('ボスは 1回 たおしたあとの再戦で 弁当につめられるよ'));
check('捕獲ロック集合に旧ボス・バーガー含む', battleUi.includes('[9, 17, 23, 29, 35, 48, 51, 95].includes(idx)'));
check('図鑑案内集合に旧ボス・バーガー含む', dex.includes('36, 37, 38, 40, 81, 82, 9, 17, 23, 29, 35, 48, 51, 95'));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
