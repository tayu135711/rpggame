// test_ui_overlap_clear_trivia.js — UI重なり2件の回帰テスト (2026/12/07 実機報告)
// 1. ステージクリア結果の表示中に帰還会話が始まり、結果ボタンを覆っていた。
// 2. 勝利リザルトの豆知識が多いと上部が切れ、閉じるボタンまで届かなかった。
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const story = read('js/story.ts');
const islandStage = read('js/island-stage.ts');
const battleUi = read('js/battle-ui.ts');
const mazeGen = read('js/maze-generate.ts');
const html = read('index.html');
const css = read('css/style.css');

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}

// ---------- 1. クリア結果と会話の順序 ----------
console.log('\n[clear-overlap] 結果表示中は会話を始めない');
check('isBattleResultUiOpen がステージクリア結果とCLEAR!!一幕を含む',
  story.includes("'battle-victory-modal', 'evolution-modal', 'stage-clear-modal', 'stage-clear-celebration'"));
// 2026/12/16 追随(loop37): 待ち条件に縦持ち・タブ非表示の保留
// (dialogueHeldForOrientation)が加わった。ゲート裏で新規会話を始めない
// ための意図した追加で、結果表示中の300ms再試行はそのまま残っている。
check('showDialogue は結果表示中に再試行して待つ',
  /if \(isBattleResultUiOpen\(\) \|\| \(!dialogueOpen && typeof dialogueHeldForOrientation === 'function' && dialogueHeldForOrientation\(\)\)\) \{[\s\S]*?dialogueStartPendingCount\+\+;[\s\S]*?const startGeneration = dialogueStartGeneration;[\s\S]*?setTimeout\(\(\) => \{[\s\S]*?dialogueStartPendingCount--;[\s\S]*?if \(startGeneration !== dialogueStartGeneration\) return;[\s\S]*?showDialogue\(lines, onComplete\);[\s\S]*?\}, 300\);/.test(story));
check('島側にクリア演出の占有判定がある',
  islandStage.includes('function isStageClearPresentationOpen(): boolean') &&
  islandStage.includes("resultModal.style.display === 'flex'") &&
  islandStage.includes("celebration.classList.contains('show')"));
// 2026/12/16 追随(loop17): 案内監視タイマーの待ち条件に縦持ち判定
// (isPortraitOrientationBlocked)が加わった。縦持ちゲートの裏で紹介会話を
// 始めないための意図した追加で、従来の待ち条件もそのまま残っている。
// あわせて、チェック名にあるログインボーナス表示中の待ちも実際に照合する。
check('店紹介は縦持ちゲート・会話・クリア結果・ログインボーナスの表示中は待つ',
  /openingCutscenePlaying \|\| \(typeof window !== 'undefined' && \(window as any\)\.isPortraitOrientationBlocked\?\.\(\)\) \|\| \(typeof dialogueOpen !== 'undefined' && dialogueOpen\) \|\| isIslandMenuOpen\(\) \|\|\n\s+\(typeof isStageClearPresentationOpen === 'function' && isStageClearPresentationOpen\(\)\) \|\|\n\s+\(!!loginBonus && loginBonus\.style\.display === 'flex'\)/.test(islandStage));
check('イベント解放通知もクリア結果の表示中は待つ',
  /if \(typeof isStageClearPresentationOpen === 'function' && isStageClearPresentationOpen\(\)\) \{ eventUnlockNoticeWatchId = setTimeout\(tick, 500\); return; \}/.test(islandStage));

// isBattleResultUiOpen の実物抽出テスト
{
  const start = story.indexOf('function isBattleResultUiOpen()');
  const end = story.indexOf('\n}\n', start);
  check('isBattleResultUiOpen を抽出できる', start >= 0 && end > start);
  const fnSrc = story.slice(start, end + 2).replace(': boolean', '');
  const elements = new Map();
  const makeEl = (display = 'none', show = false) => ({
    style: { display },
    classList: { contains: (c) => c === 'show' && show },
  });
  const sandbox = {
    document: { getElementById: (id) => elements.get(id) || null },
  };
  vm.createContext(sandbox);
  vm.runInContext(fnSrc + '\nthis.__isOpen = isBattleResultUiOpen;', sandbox);
  const isOpen = sandbox.__isOpen;

  elements.clear();
  check('何も開いていなければ会話を開始できる', isOpen() === false);
  elements.set('stage-clear-modal', makeEl('flex'));
  check('ステージクリア結果が開いている間は会話を待つ', isOpen() === true);
  elements.set('stage-clear-modal', makeEl('none'));
  elements.set('stage-clear-celebration', makeEl('none', true));
  check('CLEAR!!一幕の間も会話を待つ', isOpen() === true);
  elements.set('stage-clear-celebration', makeEl('none', false));
  elements.set('battle-victory-modal', makeEl('flex'));
  check('従来の勝利リザルトでも会話を待つ', isOpen() === true);
  elements.set('battle-victory-modal', makeEl('none'));
  check('結果を閉じたら会話を開始できる', isOpen() === false);
}

// ---------- 2. 勝利リザルトの豆知識スクロール ----------
console.log('\n[trivia-overlap] 豆知識が多くても閉じるボタンが見える');
const victoryStart = html.indexOf('id="battle-victory-box"');
const victoryEnd = html.indexOf('id="login-bonus-modal"', victoryStart);
const victoryHtml = victoryStart >= 0 && victoryEnd > victoryStart ? html.slice(victoryStart, victoryEnd) : '';
const scrollIdx = victoryHtml.indexOf('id="battle-victory-scroll"');
const knowledgeIdx = victoryHtml.indexOf('id="battle-victory-knowledge"');
const dropsIdx = victoryHtml.indexOf('id="battle-victory-drops"');
const partyIdx = victoryHtml.indexOf('id="battle-victory-party-list"');
const closeIdx = victoryHtml.indexOf('id="btn-battle-victory-close"');
check('豆知識・ドロップ・パーティ一覧が1つのスクロール領域に入っている',
  scrollIdx >= 0 && scrollIdx < knowledgeIdx && knowledgeIdx < dropsIdx && dropsIdx < partyIdx && partyIdx < closeIdx);
check('閉じるボタンはスクロール領域の外にある',
  closeIdx > partyIdx && victoryHtml.slice(partyIdx, closeIdx).includes('</div>'));

const victoryBoxCss = css.slice(css.indexOf('#battle-victory-box {'), css.indexOf('#battle-victory-rewards {'));
check('勝利リザルトの箱は画面高に収まり、箱自体ははみ出さない',
  victoryBoxCss.includes('max-height: calc(100dvh - 24px)') && victoryBoxCss.includes('overflow: hidden'));
check('勝利リザルトのスクロール領域は縮んで内部スクロールする',
  victoryBoxCss.includes('#battle-victory-scroll {') &&
  victoryBoxCss.includes('flex: 1 1 auto') &&
  victoryBoxCss.includes('min-height: 0') &&
  victoryBoxCss.includes('overflow-y: auto'));
check('勝利リザルトの閉じるボタンは固定側にある',
  victoryBoxCss.includes('#btn-battle-victory-close {') && victoryBoxCss.includes('flex: 0 0 auto'));
const partyCss = css.slice(css.indexOf('#battle-victory-party-list {'), css.indexOf('.battle-victory-row {'));
check('パーティ一覧に二重スクロールを作らない',
  !partyCss.includes('max-height: 54vh') && !partyCss.includes('overflow-y: auto'));
check('勝利リザルトを開くたびスクロールを先頭に戻す',
  battleUi.includes("document.getElementById('battle-victory-scroll')") && battleUi.includes('victoryScrollEl.scrollTop = 0'));

// ---------- 3. ステージクリア結果のボタン固定 ----------
console.log('\n[clear-result] 結果ボタンが画面内に残る');
const stageClearBoxCss = css.slice(css.indexOf('#stage-clear-box {'), css.indexOf('#loot-reveal-icon {'));
check('ステージクリア結果の箱は画面高に収まる',
  stageClearBoxCss.includes('max-height: calc(100dvh - 24px)') && stageClearBoxCss.includes('overflow: hidden'));
const lootCss = css.slice(css.indexOf('#stage-clear-loot-list {'), css.indexOf('.stage-clear-loot-row {'));
check('戦利品一覧だけが内部スクロールする',
  lootCss.includes('min-height: 0') && lootCss.includes('overflow-y: auto'));
check('ステージクリア結果を開くたび戦利品スクロールを先頭に戻す',
  mazeGen.includes('listEl.scrollTop = 0;'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
