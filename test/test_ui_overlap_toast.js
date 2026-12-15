/*
  UIの重なり修正 (2026/12/09 実機指摘) の回帰テスト
  - 会話ボックスが出ている間、トーストは会話ボックスの上へ逃げる
  - 会話の開閉でトースト位置を決め直す
  - 上部のステータスカードは画面上端から84px以上空ける (切れない)
  - 「話す」ヒントは会話・確認・モーダル・食事演出中に出ない
  - 食事・料理の寄りカメラは少し引いた距離にする
  実行方法: node test/test_ui_overlap_toast.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { JSDOM } = require('jsdom');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const party = read('js/party.ts');
const story = read('js/story.ts');
const islandStage = read('js/island-stage.ts');
const islandScene = read('js/island-scene.ts');
const fishing = read('js/island-fishing.ts');
const decoration = read('js/island-decoration.ts');
const maze = read('js/maze-generate.ts');
const pkg = JSON.parse(read('package.json'));

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

function fnBody(src, name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) return '';
  // 引数の既定値 {} を本体と取り違えないよう、引数リストの閉じ括弧の後ろから探す
  let paren = 0, brace = -1;
  for (let i = src.indexOf('(', start); i < src.length; i++) {
    if (src[i] === '(') paren++;
    else if (src[i] === ')') { paren--; if (paren === 0) { brace = src.indexOf('{', i); break; } }
  }
  let depth = 0;
  for (let i = brace; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  return src.slice(start);
}

console.log('[静的チェック]');
check('showToastが位置決めを共通関数へ寄せている', /repositionToast\(\);/.test(fnBody(party, 'showToast')));
check('会話ボックス表示中はその上へ逃がす', /dialogue-box/.test(fnBody(party, 'repositionToast')));
check('会話を開くときに位置を決め直す', (story.match(/repositionToast/g) || []).length >= 2);
check('ステータスカードは上端から84px以上空ける', /Math\.max\(84, window\.innerHeight \* 0\.18/.test(party));
check('ヒントを隠す判定がある', /function shouldHideIslandTalkHints/.test(islandStage));
check('タケオ/ムキムキマンのヒントに判定が入る',
  (islandScene.match(/shouldHideIslandTalkHints\(\)/g) || []).length >= 2);
check('釣りヒントに判定が入る', /shouldHideIslandTalkHints\(\)/.test(fishing));
check('図鑑台ヒントに判定が入る', /shouldHideIslandTalkHints\(\)/.test(decoration));
check('村人ヒントは会話・モーダル中で隠れる', /isAnyModalOpen\(\)\)\) visible = false/.test(maze) || /visible = false;/.test(fnBody(maze, 'updateVillagerHint')));
check('食事カメラは引いた距離 (z 4.6)', /new THREE\.Vector3\(0, 1\.9, 4\.6\)/.test(islandStage));
check('このテストが npm test に入っている',
  (pkg.scripts.test || '').includes('test/test_ui_overlap_toast.js'));

console.log('\n[トースト位置シミュレーション]');
const dom = new JSDOM(`<!doctype html><body>
  <div id="toast"></div>
  <div id="dialogue-box" style="display:block"></div>
  <div id="battle-overlay" style="display:none"></div>
  <div id="battle-bottom-bar"></div>
  <div id="island-overlay" style="display:block"></div>
</body>`, { pretendToBeVisual: true });
const { window } = dom;
Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
const dialogueBox = window.document.getElementById('dialogue-box');
dialogueBox.getBoundingClientRect = () => ({ top: 640, height: 130, bottom: 770, left: 0, right: 600, width: 600 });
const battleBar = window.document.getElementById('battle-bottom-bar');
battleBar.getBoundingClientRect = () => ({ top: 620, height: 180, bottom: 800, left: 0, right: 800, width: 800 });

const sandbox = {
  console,
  window,
  document: window.document,
  getComputedStyle: window.getComputedStyle,
  setTimeout, clearTimeout,
  islandOverlayOpen: true,
};
vm.createContext(sandbox);
const code = transformSync('s.ts',
  // 2026/12/16 変更(モーション点検ループ23): 消去タイマーが保留方式の
  // scheduleNoticeHide 経由になったため、抽出にも含める。
  fnBody(party, 'scheduleNoticeHide') + '\n' +
  fnBody(party, 'repositionToast') + '\n' + fnBody(party, 'showToast') + '\n' + fnBody(party, 'showStatChangeOverlay')).code;
vm.runInContext(code, sandbox);

const toast = window.document.getElementById('toast');
sandbox.repositionToast();
check('会話中はトーストが会話ボックスの上 (bottom=172px)', toast.style.bottom === '172px' && toast.style.top === 'auto',
  `bottom=${toast.style.bottom} top=${toast.style.top}`);

dialogueBox.style.display = 'none';
sandbox.repositionToast();
check('会話が閉じたら通常位置に戻る', toast.style.bottom === '' && toast.style.top === '');

window.document.getElementById('battle-overlay').style.display = 'flex';
sandbox.repositionToast();
check('戦闘中は下部バーの上 (bottom=192px)', toast.style.bottom === '192px', `bottom=${toast.style.bottom}`);
window.document.getElementById('battle-overlay').style.display = 'none';

sandbox.showStatChangeOverlay('テスト', [{ label: 'あなたの MP', before: 55, after: 57, gain: 2 }], 'eat');
const card = window.document.getElementById('stat-change-overlay');
check('ステータスカードの上位置が84px以上', parseInt(card.style.top, 10) >= 84, `top=${card.style.top}`);
check('ステータスカードが表示状態になる', card.classList.contains('show'));

console.log('\n[ヒント非表示判定シミュレーション]');
const sandbox2 = {
  console,
  window: {},
  confirmDialogOpen: false,
  fishingStartConfirmOpen: false,
  dialogueOpen: false,
  eatConfirmOpen: false,
  isAnyModalOpen: () => false,
  islandPlayerEatAnimation: null,
  islandPlayerCookingAnimation: null,
};
vm.createContext(sandbox2);
vm.runInContext(transformSync('s.ts',
  fnBody(islandStage, 'isAnyIslandConfirmOpen') + '\n' + fnBody(islandStage, 'shouldHideIslandTalkHints')).code, sandbox2);
check('通常時はヒントを出してよい', sandbox2.shouldHideIslandTalkHints() === false);
sandbox2.dialogueOpen = true;
check('会話中は隠す', sandbox2.shouldHideIslandTalkHints() === true);
sandbox2.dialogueOpen = false;
sandbox2.isAnyModalOpen = () => true;
check('モーダル中は隠す', sandbox2.shouldHideIslandTalkHints() === true);
sandbox2.isAnyModalOpen = () => false;
sandbox2.islandPlayerEatAnimation = {};
check('食事演出中は隠す', sandbox2.shouldHideIslandTalkHints() === true);

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
