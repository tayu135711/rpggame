// 2026/12/17: 図鑑モーション確認の「まばたき」ボタン削除(ユーザー要望)の再発防止。
// ボタンは全キャラ共通だったため、HTML・対応表・リスナー・アクション分岐の
// どれにも残っていないこと。待機中の自動まばたき(たいきの目の開閉)は維持する。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const dex = fs.readFileSync(path.join(root, 'js/island-dex.ts'), 'utf8');
let fails = 0;
function check(name, ok) {
  if (ok) console.log('ok -', name);
  else { console.error('FAIL -', name); fails++; }
}
check('index.htmlにまばたきボタンがない', !html.includes('btn-viewer-blink') && !html.includes('>まばたき</button>'));
check('他のモーションボタンは残っている',
  ['btn-viewer-idle', 'btn-viewer-attack', 'btn-viewer-happy', 'btn-viewer-auto-rotate', 'btn-viewer-reset']
    .every(id => html.includes(id)));
check('island-dex.tsにまばたきアクションが残っていない',
  !dex.includes('btn-viewer-blink') && !dex.includes("'blink'") && !dex.includes('dexViewerActionBtns.blink'));
check('待機中の自動まばたきは維持されている',
  dex.includes('desiredEyeClose = smooth01((Math.sin(elapsed * 2) - 0.88) / 0.12)'));
check('よろこぶの目の開閉は維持されている',
  dex.includes('desiredEyeClose = smooth01(elapsed / 0.14)'));
if (fails) { console.error(fails + '件失敗'); process.exit(1); }
console.log('test_dex_blink_remove_1217: 全合格');
