/*
  周DB: チュートリアル・実習・あそびかた・TODO/つぎの目的 3巡目
  (セーブ置き換え境界の横展開。周BZ/CP〜CZの続き)
  - 実習オーバーレイ(捕獲/ラッピング/期限探し)・ボックス案内・島メニュー
    解放案内・戦闘実習・栄養実習・あそびかた・やること帳・村の魚実習を
    持ったままセーブ競合控え復元・ファイル読み込み・はじめからで冒険が
    置き換わったら、置き換え後の冒険へ完了フラグ・本番処理・報酬表示・
    案内状態が漏れないか
    (島メニューはボックス案内・解放案内の待機中も開けるため到達可能。
     実習・戦闘実習など設定入口に届きにくいものも、海/迷路釣りと同じく
     入口が増えても漏れないよう防御する)
  - 一度だけ会話の既読は、見せ始めた冒険にだけ付くか
  - 数値・判定・報酬・解放条件・セーブ形式は不変
  実行方法: node test/test_audit_db_tutorial_restore_1226.js
*/
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');
const dex = read('js/island-dex.ts');
const battleUi = read('js/battle-ui.ts');
const stomach = read('js/stomach.ts');
const help = read('js/island-help.ts');
const todo = read('js/island-todo.ts');
const story = read('js/story.ts');
const village = read('js/village-town.ts');
const save = read('js/save.ts');
const main = read('js/main.ts');
const pkg = JSON.parse(read('package.json'));

let passed = 0, failed = 0;
function check(label, ok, detail = '') {
  if (ok) { passed++; console.log(`  [PASS] ${label}`); }
  else { failed++; console.log(`  [FAIL] ${label}${detail ? ` (${detail})` : ''}`); }
}
function functionBody(src, name) {
  const start = src.search(new RegExp(`function\\s+${name}\\s*\\(`));
  if (start < 0) return '';
  const brace = src.indexOf('{', src.indexOf(')', start));
  let depth = 0;
  for (let i = brace; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  return '';
}
const makeEl = () => ({
  style: { display: '', setProperty() {}, removeProperty() {} },
  textContent: '', innerHTML: '', dataset: {},
  classList: { add() {}, remove() {}, contains: () => false, toggle() {} },
  addEventListener() {}, removeEventListener() {}, focus() {},
});

console.log('\n[実習・ボックス案内・メニュー解放案内: 置き換えで畳む]');
try {
  const state = { cancelled: 0, removed: 0, cursorHidden: 0, timerCleared: 0 };
  const overlay = { __practiceCancel() { state.cancelled++; }, remove() { state.removed++; } };
  const ctx = {
    window: { hideTakeoTutorialCursor() { state.cursorHidden++; } },
    document: { querySelectorAll(sel) { return sel.includes('fridge-practice-overlay') ? [overlay] : []; } },
    boxGuideActive: true, boxGuideSentOnce: true, boxGuideShownKey: 'send|1|2',
    boxGuideToastShown: true,
    islandMenuUnlockTutorialTimer: 123,
    clearTimeout(id) { if (id === 123) state.timerCleared++; },
  };
  const loaded = loadActualFunction('js/island-dex.ts', 'resetTutorialGuideStateForSaveRestore', ctx);
  loaded.invoke();
  const c = loaded.context;
  check('実習は済み・本番消費なしのキャンセル経路で閉じる',
    state.cancelled === 1 && state.removed === 0);
  check('ボックス案内の進行(預けた記録・一言済み)が残らない',
    c.boxGuideActive === false && c.boxGuideSentOnce === false
    && c.boxGuideShownKey === '' && c.boxGuideToastShown === false);
  check('案内カーソルを消し、メニュー解放案内の待ちタイマーを止める',
    state.cursorHidden >= 1 && state.timerCleared === 1
    && c.islandMenuUnlockTutorialTimer === null);
} catch (e) {
  check('resetTutorialGuideStateForSaveRestore が実関数として実行できる', false, e.message);
}
check('メニュー解放案内の会話完了は冒険が替わっていたら次案内へ連鎖しない',
  /offeredStoryFlags/.test(functionBody(dex, 'checkIslandMenuUnlockTutorials')));

console.log('\n[戦闘実習・栄養実習: 置き換えで畳み、済みにしない]');
try {
  const state = { cursorHidden: 0, intervalCleared: 0, commandUiUpdated: 0 };
  const hint = makeEl(); hint.style.display = 'block';
  const ctx = {
    window: {
      hideTakeoTutorialCursor() { state.cursorHidden++; },
      clearInterval() { state.intervalCleared++; },
      storyFlags: {},
      saveGame() { throw new Error('置き換えで保存してはいけない'); },
      showToast() { throw new Error('置き換えで完了トーストを出してはいけない'); },
    },
    document: { getElementById(id) { return id === 'battle-tutorial-hint' ? hint : null; } },
    battleTutorialPracticeActive: true, battleTutorialStepIndex: 3,
    battleTutorialCursorTimer: 7,
    nutritionAllOutPracticePending: true, nutritionAllOutPracticeActive: true,
    battleState: { enemies: [] }, activeFighter: { name: '主人公' },
    updateCommandUI() { state.commandUiUpdated++; },
  };
  const loaded = loadActualFunction('js/battle-ui.ts', 'resetBattleTutorialForSaveRestore', ctx);
  loaded.invoke();
  const c = loaded.context;
  check('基本実習・栄養実習の進行と予約が残らない',
    c.battleTutorialPracticeActive === false && c.battleTutorialStepIndex === 0
    && c.nutritionAllOutPracticePending === false && c.nutritionAllOutPracticeActive === false);
  check('ヒント・カーソル・カーソルタイマーを片付け、済みフラグを付けない',
    hint.style.display === 'none' && state.cursorHidden >= 1
    && state.intervalCleared === 1 && c.battleTutorialCursorTimer === null
    && !ctx.window.storyFlags.seenTakeoBattlePractice
    && !ctx.window.storyFlags.seenNutritionAllOutPractice);
  check('戦闘中ならコマンド可否を実判定で組み直す (実習の制限を残さない)',
    state.commandUiUpdated === 1);
} catch (e) {
  check('resetBattleTutorialForSaveRestore が実関数として実行できる', false, e.message);
}
check('戦闘開始の説明会話は冒険が替わっていたら実習を始めない',
  /adviceStoryFlags/.test(battleUi));
try {
  const state = { uiUpdated: 0 };
  const ctx = {
    window: { storyFlags: {} },
    nutritionTutorialActive: true, nutritionTutorialStep: 2,
    nutritionChangeNote: '栄養を1つためたよ',
    updateNutritionBattleUI() { state.uiUpdated++; },
  };
  const loaded = loadActualFunction('js/stomach.ts', 'resetNutritionTutorialForSaveRestore', ctx);
  loaded.invoke();
  const c = loaded.context;
  check('栄養チュートリアルの進行が残らず、済みにもならない',
    c.nutritionTutorialActive === false && c.nutritionTutorialStep === 0
    && c.nutritionChangeNote === '' && !ctx.window.storyFlags.seenNutritionTutorial);
} catch (e) {
  check('resetNutritionTutorialForSaveRestore が実関数として実行できる', false, e.message);
}

console.log('\n[あそびかた・やること帳: 古い冒険の表示を残さない]');
try {
  const helpModal = makeEl(); helpModal.style.display = 'flex';
  const state = { closedId: null };
  const ctx = {
    window: {},
    helpModal,
    closeModal(id) { state.closedId = id; helpModal.style.display = 'none'; return true; },
  };
  const loaded = loadActualFunction('js/island-help.ts', 'resetHelpBookForSaveRestore', ctx);
  loaded.invoke();
  check('あそびかたは焦点を奪わずに閉じる (設定の中の焦点を動かさない)',
    state.closedId === 'help-modal' && helpModal.style.display === 'none');
} catch (e) {
  check('resetHelpBookForSaveRestore が実関数として実行できる', false, e.message);
}
try {
  const todoModal = makeEl(); todoModal.style.display = 'flex';
  const state = { badgeUpdated: 0 };
  const ctx = {
    window: {},
    todoModal,
    updateTodoAttentionBadge() { state.badgeUpdated++; },
  };
  const loaded = loadActualFunction('js/island-todo.ts', 'resetTodoBookForSaveRestore', ctx);
  loaded.invoke();
  check('やること帳は閉じ、バッジは置き換え後の冒険で数え直す',
    todoModal.style.display === 'none' && state.badgeUpdated === 1);
} catch (e) {
  check('resetTodoBookForSaveRestore が実関数として実行できる', false, e.message);
}
check('やること帳の受取は押した時点の冒険で再判定する (古い表示で報酬を出さない)',
  /function claimTodoReward[\s\S]{0,300}const entry = todoEntries\(\)\.find/.test(todo)
  && /isTodoTierClaimable\(entry, tier\)/.test(functionBody(todo, 'claimTodoReward')));

console.log('\n[一度だけ会話・島チュートリアル・村の魚実習の同一性照合]');
try {
  const state = { dialogueCb: null, saved: 0, completed: 0 };
  const oldFlags = {};
  const ctx = {
    window: { saveGame() { state.saved++; } },
    storyFlags: oldFlags,
    showDialogue(lines, cb) { state.dialogueCb = cb; },
  };
  const loaded = loadActualFunction('js/story.ts', 'showDialogueOnce', ctx);
  loaded.invoke('seenSomething', [{ name: 'タケオ', text: '説明' }], () => { state.completed++; });
  // 会話中にセーブ置き換え: storyFlags の実体が替わる
  loaded.context.storyFlags = {};
  state.dialogueCb();
  check('会話中に冒険が替わったら既読を新しい冒険へ付けず、保存もしない',
    !loaded.context.storyFlags.seenSomething && state.saved === 0
    && state.completed === 1);
} catch (e) {
  check('showDialogueOnce が実関数として実行できる', false, e.message);
}
check('島チュートリアル会話の完了は冒険が替わっていたら済み・ツアー開始を持ち込まない',
  /tutorialStoryFlags/.test(functionBody(story, 'showTakeoIslandTutorial')));
check('村の魚実習は会話完了で冒険が替わっていたら食べる・済みを持ち込まない',
  /practiceStoryFlags/.test(functionBody(village, 'vtStartFishPractice')));
try {
  const ctx = {
    window: {},
    vtFishPracticeState: 'waiting', vtFishPracticeWaitMs: 3000,
  };
  const loaded = loadActualFunction('js/village-town.ts', 'resetVillageFishPracticeForSaveRestore', ctx);
  loaded.invoke();
  check('村の魚実習の待ち状態は置き換えで捨てる (新しい冒険の宝箱記録で誤発火しない)',
    loaded.context.vtFishPracticeState === 'done' && loaded.context.vtFishPracticeWaitMs === 0);
} catch (e) {
  check('resetVillageFishPracticeForSaveRestore が実関数として実行できる', false, e.message);
}

console.log('\n[セーブ置き換え・はじめから入口への配線]');
// 周DCで畳み処理は共通入口 resetTransientStateForSaveReplacement へ集約され、
// 復元(restoreSaveContent)・はじめから(deleteSave)・つづきから
// (startContinueGame)の全経路がそれを通す形になった。
const helper = functionBody(save, 'resetTransientStateForSaveReplacement');
for (const name of [
  'resetTutorialGuideStateForSaveRestore',
  'resetBattleTutorialForSaveRestore',
  'resetNutritionTutorialForSaveRestore',
  'resetHelpBookForSaveRestore',
  'resetTodoBookForSaveRestore',
  'resetVillageFishPracticeForSaveRestore',
]) {
  check(`共通入口が ${name} を呼ぶ`, helper.includes(`${name}()`));
}
check('復元・はじめから・つづきからの全経路が共通入口を通す',
  functionBody(save, 'restoreSaveContent').includes('resetTransientStateForSaveReplacement()')
  && functionBody(save, 'deleteSave').includes('resetTransientStateForSaveReplacement()')
  && functionBody(main, 'startContinueGame').includes('resetTransientStateForSaveReplacement'));
check('はじめからは storyFlags 差し替え後にやること帳バッジを数え直す',
  functionBody(main, 'startNewGameConfirmed').includes('resetTodoBookForSaveRestore'));
check('船の初回出航案内カーソルも置き換えで消す',
  helper.includes('sailHideFirstDepartGuide'));
check('実習の畳みはあそびかたを閉じるより先 (実習はあそびかたの手前にある)',
  helper.indexOf('resetTutorialGuideStateForSaveRestore') >= 0
  && helper.indexOf('resetTutorialGuideStateForSaveRestore')
    < helper.indexOf('resetHelpBookForSaveRestore'));
check('島実習ツアーの張り直し(maybeResume)は畳みの後 (周AT/CPの順序を守る)',
  save.lastIndexOf('resetTransientStateForSaveReplacement()')
    < save.lastIndexOf('maybeResumeIslandTutorialTour'));

console.log('\n[数値・仕様の不変条件]');
check('ラッピング実習の本番出やすさ表示は大成功15%/成功55%/失敗30%のまま',
  dex.includes('大成功15%／成功55%／失敗30%'));
check('戦闘実習は4ステップのまま',
  (battleUi.match(/selector: '#btn-(normal-atk|skill|item|defend)'/g) || []).length === 4);
check('やること帳の段階報酬の定義は不変 (ダイヤ総量の定義箇所が残る)',
  todo.includes("todoTierClaimKey") && todo.includes('todoDiamond(15)'));
check('このテストが npm test に登録されている',
  (pkg.scripts.test || '').includes('test_audit_db_tutorial_restore_1226.js'));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
