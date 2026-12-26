// test_audit_dj_dex_restore_1226.js — リリース前チェック周DJ(2026/12/26)
// 図鑑・石像・アリーナ展示・記念撮影の状態遷移 3巡目+セーブ置き換え境界:
//  1. 図鑑・3Dビューア・新規登録発表・達成お祝いタイマーは、セーブ置き換えの
//     共通入口(resetTransientStateForSaveReplacement)に畳み処理が無かった。
//     開いたまま競合控え復元・ファイル読み込みをすると、置き換え前の実名・
//     姿・詳細・絞り込み・焦点・新規登録の続きが置き換え後の冒険へ漏れた。
//  2. 黄金の図鑑台(ジュークボックス)も畳みが無く、置き換え後も達成日表示と
//     選んだ曲が残り、初調べ会話の終了処理で未所持の冒険に開き得た。
//  3. 記念撮影・エンディングも畳みが無く、閉じたときの終了処理が
//     置き換え後の冒険へ endingSeen を書いて保存し得た。食卓会話の
//     終了処理で置き換え後の冒険に記念撮影が開き得た。
//  4. 石像の回想会話は選択肢に onChoose が無いため会話畳み(周CW)を素通りし、
//     終了処理(onReveal)が置き換え後の冒険へ既読フラグを書いて保存し得た。
// 数値・判定の強さ・報酬・解放条件・セーブ形式は変えない。
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const dexTs = read('js/island-dex.ts');
const decoTs = read('js/island-decoration.ts');
const endingTs = read('js/ending.ts');
const stageTs = read('js/maze-stage14-16.ts');
const saveTs = read('js/save.ts');
const pkg = JSON.parse(read('package.json'));

let passed = 0;
let failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}${detail ? ` :: ${detail}` : ''}`); }
}
const slice = (src, from, to) => {
  const i = src.indexOf(from);
  if (i < 0) return '';
  const j = to ? src.indexOf(to, i + from.length) : -1;
  return src.slice(i, j < 0 ? undefined : j);
};
const runCode = (sandbox, code) => {
  vm.createContext(sandbox);
  vm.runInContext(transformSync('extract.ts', code).code, sandbox);
  return sandbox;
};

// ---- 1. 図鑑・ビューア・新規登録の畳み入口(実コード) ----
{
  const events = { closeViewer: 0, recheckCelebration: 0, pendingCloseCalled: 0 };
  const newRegEl = {
    style: { display: 'flex' },
    _pendingOnClose: () => { events.pendingCloseCalled++; },
  };
  const els = {
    'dex-new-registration': newRegEl,
    'dex-new-registration-name': { textContent: '菌王' },
    'dex-new-registration-element': { innerHTML: '<span>属性</span>' },
    'dex-new-registration-trivia': { innerHTML: '豆知識', style: {} },
    'dex-new-registration-lore': { innerHTML: '設定', style: {} },
    'dex-new-registration-icon': { src: 'icon.png' },
    'dex-reward-banner': { innerHTML: '達成日 2026/12/25' },
    'dex-filter-select': { value: 'stage-16' },
  };
  const sandbox = {
    console,
    clearTimeout,
    dexFilter: 'stage-16',
    dexPage: 3,
    dexLastFocusKey: 'dex-cell-99',
    dexDetailViaKeyboard: true,
    dexModalEl: { style: { display: 'flex' } },
    dexBoxEl: { style: { display: 'none' }, classList: { remove() {} } },
    dexDetailBoxEl: { style: { display: 'flex' } },
    dexDetailContentEl: { innerHTML: '菌王の詳細' },
    dexGridEl: { innerHTML: '一覧' },
    dexProgressEl: { textContent: '発見 107/107' },
    dexViewerTitleEl: { textContent: '菌王' },
    dexViewerElementBadgeEl: { innerHTML: '<span>属性</span>' },
    dexCompleteCelebrationTimer: setTimeout(() => {}, 60000),
    pendingDexNewRegistrations: [{ name: '菌王' }],
    closeDex3DViewer: () => { events.closeViewer++; },
    checkDexCompleteCelebration: () => { events.recheckCelebration++; },
    document: { getElementById: (id) => els[id] || null },
    window: {},
  };
  sandbox.window.window = sandbox.window;
  const code = dexTs.includes('function resetDexStateForSaveRestore')
    ? slice(dexTs, '// 周DJ: 図鑑の畳み入口', 'window.resetDexStateForSaveRestore = resetDexStateForSaveRestore;')
      + '\nwindow.resetDexStateForSaveRestore = resetDexStateForSaveRestore;'
    : '';
  runCode(sandbox, code);
  check('図鑑の置き換え畳み入口がある',
    typeof sandbox.window.resetDexStateForSaveRestore === 'function');
  if (typeof sandbox.window.resetDexStateForSaveRestore === 'function') {
    sandbox.resetDexStateForSaveRestore();
  }
  check('3Dビューアを閉じ経路で畳み、実名・属性表示を残さない',
    events.closeViewer === 1
      && sandbox.dexViewerTitleEl.textContent === ''
      && sandbox.dexViewerElementBadgeEl.innerHTML === '');
  check('図鑑・詳細を閉じ、詳細・一覧・進捗・達成バナーの旧表示を残さない',
    sandbox.dexModalEl.style.display === 'none'
      && sandbox.dexDetailBoxEl.style.display === 'none'
      && sandbox.dexDetailContentEl.innerHTML === ''
      && sandbox.dexGridEl.innerHTML === ''
      && sandbox.dexProgressEl.textContent === ''
      && els['dex-reward-banner'].innerHTML === '');
  check('絞り込み・ページ・焦点の控えが前の冒険から残らない',
    sandbox.dexFilter === 'all' && sandbox.dexPage === 0
      && sandbox.dexLastFocusKey === null && sandbox.dexDetailViaKeyboard === false
      && els['dex-filter-select'].value === 'all');
  check('新規登録発表を閉じ、続き処理を呼ばずに捨て、待ち行列も空にする',
    newRegEl.style.display === 'none' && newRegEl._pendingOnClose === null
      && events.pendingCloseCalled === 0
      && Array.isArray(sandbox.pendingDexNewRegistrations)
      && sandbox.pendingDexNewRegistrations.length === 0
      && els['dex-new-registration-name'].textContent === '');
  check('達成お祝いタイマーを止め、置き換え後の保留で判定し直す',
    sandbox.dexCompleteCelebrationTimer === null && events.recheckCelebration === 1);
  // お祝い会話の終了処理が置き換え後の冒険へ保留解除・保存を書かない
  const celebration = slice(dexTs, 'function checkDexCompleteCelebration', 'window.checkDexCompleteCelebration');
  check('達成お祝いの終了処理は開始時の storyFlags と一致するときだけ書く',
    celebration.includes('celebrationFlags')
      && /storyFlags !== celebrationFlags/.test(celebration));
}

// ---- 2. 黄金の図鑑台の畳み入口(実コード) ----
{
  const events = { bgm: [] };
  const modal = { style: { display: 'flex' } };
  const sandbox = {
    console,
    dexstandModalOpen: true,
    dexstandPlayingPath: 'audio/boss.mp3',
    dexstandBgmBeforeOpen: 'audio/island.mp3',
    dexstandInteractKeyWasDown: true,
    dexstandSaveEpoch: 0,
    BGM_PATHS: { island: 'audio/island.mp3' },
    playBgm: (p) => { events.bgm.push(p); },
    document: { getElementById: (id) => (id === 'dexstand-modal' ? modal : null) },
    window: {},
  };
  sandbox.window.window = sandbox.window;
  const code = decoTs.includes('function resetDexStandStateForSaveRestore')
    ? slice(decoTs, '// 周DJ: 図鑑台の畳み入口', 'window.resetDexStandStateForSaveRestore = resetDexStandStateForSaveRestore;')
      + '\nwindow.resetDexStandStateForSaveRestore = resetDexStandStateForSaveRestore;'
    : '';
  runCode(sandbox, code);
  check('図鑑台の置き換え畳み入口がある',
    typeof sandbox.window.resetDexStandStateForSaveRestore === 'function');
  if (typeof sandbox.window.resetDexStandStateForSaveRestore === 'function') {
    sandbox.resetDexStandStateForSaveRestore();
  }
  check('図鑑台を閉じ、再生中の曲と開く前の曲の控えを残さない',
    modal.style.display === 'none' && sandbox.dexstandModalOpen === false
      && sandbox.dexstandPlayingPath === null && sandbox.dexstandBgmBeforeOpen === null);
  check('ジュークボックスの曲を止めて島の曲へ戻す(置き換え前の曲を残さない)',
    events.bgm.length === 1 && events.bgm[0] === 'audio/island.mp3',
    JSON.stringify(events.bgm));
  check('初調べ会話の世代を進める(終了処理で開かないため)',
    sandbox.dexstandSaveEpoch === 1);
  const proximity = slice(decoTs, 'function updateDexStandProximity', 'window.updateDexStandProximity');
  check('初調べ会話の終了処理は世代が変わっていたら図鑑台を開かない',
    proximity.includes('dexstandSaveEpoch') && /epochAtExamine/.test(proximity));
}

// ---- 3. 記念撮影・エンディングの畳み入口(実コード) ----
{
  const events = { removed: [], callbacks: 0 };
  const mkOverlay = (id) => ({ id, remove: () => { events.removed.push(id); } });
  const els = {
    'feast-photo-overlay': mkOverlay('feast-photo-overlay'),
    'ending-overlay': mkOverlay('ending-overlay'),
  };
  const sandbox = {
    console,
    endingPending: true,
    endingOpen: true,
    endingChainInProgress: true,
    endingChainAfterCallbacks: [() => { events.callbacks++; }],
    endingCloseCallbacks: [() => { events.callbacks++; }],
    feastPhotoOpen: true,
    feastPhotoNextCallbacks: [() => { events.callbacks++; }],
    endingSaveEpoch: 0,
    document: { getElementById: (id) => els[id] || null },
    window: {},
  };
  sandbox.window.window = sandbox.window;
  const code = endingTs.includes('function resetEndingPhotoStateForSaveRestore')
    ? slice(endingTs, '// 周DJ: 記念撮影の畳み入口', 'window.resetEndingPhotoStateForSaveRestore = resetEndingPhotoStateForSaveRestore;')
      + '\nwindow.resetEndingPhotoStateForSaveRestore = resetEndingPhotoStateForSaveRestore;'
    : '';
  runCode(sandbox, code);
  check('記念撮影・エンディングの置き換え畳み入口がある',
    typeof sandbox.window.resetEndingPhotoStateForSaveRestore === 'function');
  if (typeof sandbox.window.resetEndingPhotoStateForSaveRestore === 'function') {
    sandbox.resetEndingPhotoStateForSaveRestore();
  }
  check('撮影・ロールの画面を取り除き、開いたままの印を残さない',
    events.removed.includes('feast-photo-overlay')
      && events.removed.includes('ending-overlay')
      && sandbox.feastPhotoOpen === false && sandbox.endingOpen === false
      && sandbox.endingChainInProgress === false);
  check('預かった後処理を呼ばずに捨てる(置き換え後の冒険へ島帰還等を漏らさない)',
    events.callbacks === 0
      && sandbox.endingChainAfterCallbacks.length === 0
      && sandbox.endingCloseCallbacks.length === 0
      && sandbox.feastPhotoNextCallbacks.length === 0);
  check('メモリ上のエンディング予約を捨て、世代を進める(セーブ側の予約は触らない)',
    sandbox.endingPending === false && sandbox.endingSaveEpoch === 1);
  const feast = slice(endingTs, 'function playFinalFeastThen', 'let feastPhotoOpen');
  check('食卓会話の終了処理は世代が変わっていたら記念撮影を開かない',
    feast.includes('endingSaveEpoch') && /epochAtFeast/.test(feast));
}

// ---- 4. 石像の既読書き込みの世代ガード ----
{
  const sandbox = { console, stage17StatueSaveEpoch: 0, window: {} };
  sandbox.window.window = sandbox.window;
  const code = stageTs.includes('function resetStage17StatueStateForSaveRestore')
    ? slice(stageTs, '// 周DJ: 石像の畳み入口', '(window as any).resetStage17StatueStateForSaveRestore = resetStage17StatueStateForSaveRestore;')
      + '\n(window as any).resetStage17StatueStateForSaveRestore = resetStage17StatueStateForSaveRestore;'
    : '';
  runCode(sandbox, code);
  check('石像の置き換え畳み入口がある',
    typeof sandbox.window.resetStage17StatueStateForSaveRestore === 'function');
  if (typeof sandbox.window.resetStage17StatueStateForSaveRestore === 'function') {
    sandbox.resetStage17StatueStateForSaveRestore();
  }
  check('石像会話の世代を進める(終了処理で既読を書かないため)',
    sandbox.stage17StatueSaveEpoch === 1);
  const spawn = slice(stageTs, 'function spawnStage17StatueSecret', '/** e2e・確認用の状態公開 */');
  check('石像の onReveal は置き換え前の世代なら既読・保存・限定会話を行わない',
    spawn.includes('statueSaveEpochAtSpawn')
      && /stage17StatueSaveEpoch !== statueSaveEpochAtSpawn/.test(spawn));
}

// ---- 5. 共通入口への配線(各ちょうど1回)+アリーナ展示の回帰 ----
{
  const helper = slice(saveTs, 'function resetTransientStateForSaveReplacement',
    '(window as any).resetTransientStateForSaveReplacement');
  for (const name of [
    'resetDexStateForSaveRestore',
    'resetDexStandStateForSaveRestore',
    'resetEndingPhotoStateForSaveRestore',
    'resetStage17StatueStateForSaveRestore',
  ]) {
    const count = (helper.match(new RegExp(`${name}\\(\\)`, 'g')) || []).length;
    check(`共通入口が ${name} をちょうど1回呼ぶ`, count === 1, `count=${count}`);
  }
  // アリーナ展示(表彰台・ランキング)は周DE/DFの畳みで閉じる(回帰)
  const arenaCount = (helper.match(/resetOnlineArenaStateForSaveRestore\(\)/g) || []).length;
  check('アリーナ展示の畳みは従来どおり共通入口にある(回帰)', arenaCount === 1);
  check('このテストが npm test に登録されている',
    pkg.scripts.test.includes('test_audit_dj_dex_restore_1226.js'));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
