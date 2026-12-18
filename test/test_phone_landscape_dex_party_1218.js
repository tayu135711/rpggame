// 2026/12/18 スマホ横持ち点検(740x360 / 高さ300想定)の再発防止。
// 図鑑・パーティ・ボックス・そうびで見出し類が高さを使い切り一覧が細い帯しか
// 見えなかったため、低い横画面(max-height:430px)だけ詰める指定が残っていること。
// タップ対象は40pxを下回らせない。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const css = fs.readFileSync(path.join(root, 'css/style.css'), 'utf8');
const checkPage = fs.readFileSync(path.join(root, 'character-check.html'), 'utf8');
let fails = 0;
function check(name, ok) {
  if (ok) console.log('ok -', name);
  else { console.error('FAIL -', name); fails++; }
}
const marker = 'スマホ横持ち点検(740x360';
const block = css.slice(css.indexOf(marker));
check('低い横画面の詰め指定がある', css.includes(marker) && block.includes('@media (orientation: landscape) and (max-height: 430px)'));
check('図鑑グリッドが残り高さを使う', block.includes('#dex-grid { flex: 1 1 auto; min-height: 0; max-height: none;'));
check('図鑑詳細アイコンが低い横画面で小さくなる', block.includes('.dex-detail-icon { width: 72px; height: 72px;'));
check('パーティ/ボックスのグリッド高さが低い横画面で確保される',
  block.includes('.denpa-roster-grid { height: clamp(104px, 30vh, 170px);'));
check('タップ対象は40pxを下回らない',
  ['.party-screen-tab { min-height: 40px;', '.denpa-btn-act { min-height: 40px;',
   '#dex-filter-select { min-height: 40px;', '.dexstand-track-btn { min-height: 40px;',
   '.dex-viewer-action-btn, .dex-viewer-util-btn { min-height: 40px; }']
    .every(s => block.includes(s)));
check('キャラ確認ページも低い横画面で詰める',
  checkPage.includes('スマホ横持ち点検') && checkPage.includes('header p { display: none; }'));
if (fails) { console.error(fails + '件失敗'); process.exit(1); }
console.log('test_phone_landscape_dex_party_1218: 全合格');
