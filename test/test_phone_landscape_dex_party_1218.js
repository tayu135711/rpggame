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
  checkPage.includes('スマホ横持ち点検') && checkPage.includes('header p { display: none; }')
  && checkPage.includes('.card .name, .card .meta { overflow-wrap: anywhere; word-break: break-all; }'));
// 2026/12/18 続き点検: 図鑑新規登録の「とじる」が低い横画面で画面下に隠れない
check('図鑑新規登録は豆知識欄だけスクロールし、とじるが常に見える',
  block.includes('#dex-new-registration-box { display: flex; flex-direction: column; overflow-y: hidden; }')
  && block.includes('#dex-new-registration-scroll { flex: 1 1 auto; min-height: 0; max-height: none; }')
  && block.includes('#btn-dex-new-registration-close { min-height: 40px; flex: 0 0 auto; }'));
check('3Dかんしょうのキャンバス入れ物が枠いっぱいに固定される',
  block.includes('#dex-viewer-canvas-container { position: absolute; inset: 0; height: auto; }'));
check('図鑑詳細は本文だけスクロールし、戻るボタンが常に見える',
  block.includes('#dex-detail-content { flex: 1 1 auto; min-height: 0; overflow-y: auto; align-self: stretch; }')
  && block.includes('#btn-dex-detail-back { min-height: 40px; flex: 0 0 auto; align-self: center; }'));
check('未発見セルの出現テキストが折り返す',
  block.includes('.dex-cell-home { white-space: normal; text-align: center; line-height: 1.3; }'));
const dex = fs.readFileSync(path.join(root, 'js/island-dex.ts'), 'utf8');
check('図鑑詳細はflex表示で開く(本文スクロール+戻る常時表示の前提)',
  (dex.match(/dexDetailBoxEl\.style\.display = 'flex';/g) || []).length === 3);
if (fails) { console.error(fails + '件失敗'); process.exit(1); }
console.log('test_phone_landscape_dex_party_1218: 全合格');
