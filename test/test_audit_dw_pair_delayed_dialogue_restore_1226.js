/*
  周DW: ペア返事・好感度・会話選択肢の状態遷移 3巡目
  (セーブ置き換え境界+終了後復帰)
  - 結果画面待ち/縦持ち待ちで開始が遅れている会話(ペア紹介・反応・
    会話選択肢・タケオようじ等)が、セーブ置き換え(競合控え復元・
    ファイル読み込み・はじめから・つづきから)の後に開いて、置き換え前
    のセリフ表示・選択肢の onChoose・終了処理を置き換え後の冒険へ
    持ち込まないか(周CW/周AK既知残件「遅延ペア会話が置き換え後に
    旧セリフだけ表示される」の解消確認)
  - 置き換えが無ければ遅延会話は従来どおり開くか(回帰)
  - ペア会話の終了処理が、話しかけた時点の世代を控えて照合するか
    (完了時点で共通変数を読み直すと、後から始まった別会話の世代と
    一致して置き換え前の終了処理が成立し得る)
  - 置き換え後の冒険自身の未受け取り印は残り、話しかけ直しで
    受け取れるか(周CWの保証を維持)
  - 共通入口 resetTransientStateForSaveReplacement にペア系・会話
    選択肢系の畳みが登録され、全置き換え経路から呼ばれるか
  実行方法: node test/test_audit_dw_pair_delayed_dialogue_restore_1226.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const maze = read('js/maze-generate.ts');
const story = read('js/story.ts');
const save = read('js/save.ts');
const main = read('js/main.ts');
const pkg = JSON.parse(read('package.json'));

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

function extractBraced(text, startIdx) {
  let depth = 0, quote = null, escaped = false;
  for (let i = startIdx; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      if (escaped) { escaped = false; continue; }
      if (ch === '\\') { escaped = true; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') { quote = ch; continue; }
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (depth === 0) return text.slice(startIdx, i + 1); }
  }
  return null;
}
function extractFunction(src, signature) {
  const start = src.indexOf(signature);
  if (start < 0) return null;
  const brace = src.indexOf('{', start);
  return src.slice(start, brace) + extractBraced(src, brace);
}

/* ---- story.ts の会話開始遅延を実コードで再現する ---- */
const storyParts = [
  'function isBattleResultUiOpen(',
  'function showDialogue(',
  'function resetDialogueChoiceForSaveRestore(',
  'function closeDialogueForSaveRestore(',
].map((sig) => extractFunction(story, sig));
check('story.ts の対象関数が全部抜き出せる', storyParts.every(Boolean));

function cleanStory(code) {
  return code
    .replace(/function showDialogue\(lines: DialogueLine\[\] \| DialogueLine, onComplete\?: \(\) => void(, startGeneration\?: number)?\)/,
      'function showDialogue(lines, onComplete, startGeneration)')
    .replace(/: void \{/g, ' {')
    .replace(/: boolean \{/g, ' {')
    .replace(/\(window as any\)/g, 'window')
    .replace(/dialogueQueue\.shift\(\)!/g, 'dialogueQueue.shift()');
}

function makeStoryWorld() {
  const timers = [];
  const resultEl = { style: { display: 'none' }, classList: { contains: () => false } };
  const sandbox = {
    console,
    __export: {},
    __timers: timers,
    __resultEl: resultEl,
    setTimeout: (fn) => { timers.push(fn); return timers.length; },
    clearTimeout: () => {},
  };
  sandbox.window = sandbox;
  sandbox.document = {
    body: { classList: { add() {}, remove() {}, toggle() {} } },
    getElementById: (id) => (id === 'battle-victory-modal' ? resultEl : null),
  };
  vm.createContext(sandbox);
  const script = `
    let dialogueQueue = [];
    let dialogueOnComplete = null;
    let dialogueOpen = false;
    let dialogueStartPendingCount = 0;
    let dialogueChoiceOpen = false;
    let dialogueChoiceGeneration = 0;
    let dialogueOnChooseGeneration = -1;
    let dialogueStartGeneration = 0;
    let dialogueCurrentVoiceId = '';
    let dialogueSpeakerModel = null;
    const dialogueBoxEl = { style: {}, classList: { add() {}, remove() {} } };
    function stopDialogueTyping() {}
    function stopDialogueSpeech() {}
    function closeDialogueChoiceArea() {}
    function hideTakeoTutorialCursor() {}
    function restoreDialogueSpeakerPose() {}
    function preloadDialogueVoices() {}
    function dialogueHeldForOrientation() { return false; }
    let advanceCalls = 0;
    function advanceDialogue() { advanceCalls++; }
    ${storyParts.filter(Boolean).map(cleanStory).join('\n')}
    __export.showDialogue = showDialogue;
    __export.resetDialogueChoiceForSaveRestore = resetDialogueChoiceForSaveRestore;
    __export.closeDialogueForSaveRestore = closeDialogueForSaveRestore;
    __export.state = () => ({
      dialogueOpen, dialogueStartPendingCount,
      queueLength: dialogueQueue.length, advanceCalls,
      hasOnComplete: !!dialogueOnComplete,
    });
  `;
  vm.runInContext(script, sandbox);
  sandbox.flushTimers = () => {
    let guard = 0;
    while (timers.length && guard++ < 50) timers.shift()();
  };
  return sandbox;
}

/* 1. 遅延会話が置き換え後に開かない(ペア紹介/反応・選択肢会話共通) */
{
  const w = makeStoryWorld();
  w.__resultEl.style.display = 'flex'; // 結果画面表示中=開始遅延
  let completed = 0;
  w.__export.showDialogue([{ name: 'チョコドロップ', text: '置き換え前のセリフ' }],
    () => { completed++; });
  check('結果画面中は会話開始が遅延する',
    w.__export.state().dialogueOpen === false
    && w.__export.state().dialogueStartPendingCount === 1);
  // セーブ置き換え(共通入口経由で会話選択肢の畳みが呼ばれる)
  w.__export.resetDialogueChoiceForSaveRestore();
  w.__resultEl.style.display = 'none';
  w.flushTimers();
  const st = w.__export.state();
  check('置き換え前の遅延会話は置き換え後に開かない',
    st.dialogueOpen === false && st.queueLength === 0 && st.advanceCalls === 0,
    JSON.stringify(st));
  check('置き換え前の遅延会話の終了処理も走らない', completed === 0);
  check('遅延待ちの数えが残らない', st.dialogueStartPendingCount === 0);
}

/* 2. 会話ごと畳む経路(closeDialogueForSaveRestore)でも遅延分が落ちる */
{
  const w = makeStoryWorld();
  w.__resultEl.style.display = 'flex';
  let completed = 0;
  w.__export.showDialogue([{ name: 'タケオ', text: 'ようじ' }], () => { completed++; });
  w.__export.closeDialogueForSaveRestore();
  w.__resultEl.style.display = 'none';
  w.flushTimers();
  const st = w.__export.state();
  check('会話畳み後の遅延会話も開かない',
    st.dialogueOpen === false && completed === 0 && st.dialogueStartPendingCount === 0,
    JSON.stringify(st));
}

/* 3. 回帰: 置き換えが無ければ遅延会話は従来どおり開く */
{
  const w = makeStoryWorld();
  w.__resultEl.style.display = 'flex';
  w.__export.showDialogue([{ name: 'A', text: '通常の遅延会話' }], () => {});
  w.flushTimers(); // 結果画面が開いたままなら待ち続ける
  check('結果画面が開いた間は待ち続ける',
    w.__export.state().dialogueOpen === false
    && w.__export.state().dialogueStartPendingCount === 1);
  w.__resultEl.style.display = 'none';
  w.flushTimers();
  const st = w.__export.state();
  check('置き換えが無ければ遅延会話は開く',
    st.dialogueOpen === true && st.queueLength === 1 && st.advanceCalls === 1,
    JSON.stringify(st));
}

/* 4. 回帰: 置き換え後に始めた会話は遅延しても開く */
{
  const w = makeStoryWorld();
  w.__export.resetDialogueChoiceForSaveRestore(); // 置き換え
  w.__resultEl.style.display = 'flex';
  w.__export.showDialogue([{ name: 'B', text: '置き換え後の会話' }], () => {});
  w.__resultEl.style.display = 'none';
  w.flushTimers();
  check('置き換え後に始めた遅延会話は開く',
    w.__export.state().dialogueOpen === true);
}

/* ---- ペア会話の終了処理が話しかけた時点の世代を控えるか ---- */
{
  const spawnAt = maze.indexOf('function spawnMonsterConvoNPCs(');
  const spawnBody = spawnAt >= 0
    ? maze.slice(spawnAt, maze.indexOf('window.spawnMonsterConvoNPCs', spawnAt)) : '';
  check('ペア会話の終了処理が完了時点で共通変数を読み直さない',
    spawnBody.length > 0
    && !/handlePairDialogueComplete\(stageNo, pairIdx, def, pairActiveDialogueGeneration\)/.test(spawnBody));
  check('話しかけた時点の世代を控えた終了処理を登録する',
    /onDialogueComplete\s*=\s*\(\)\s*=>\s*\{\s*handlePairDialogueComplete\(stageNo, pairIdx, def, talkGeneration\)/.test(spawnBody));
}

/* ---- 共通入口への登録と全置き換え経路からの呼び出し ---- */
{
  const entry = extractFunction(save, 'function resetTransientStateForSaveReplacement(') || '';
  check('共通入口にペア返事の畳みが登録されている',
    entry.includes('resetPairReplyStateForSaveRestore'));
  check('共通入口に会話選択肢の畳みが登録されている',
    entry.includes('resetDialogueChoiceForSaveRestore'));
  const calls = (src) => (src.match(/resetTransientStateForSaveReplacement\(\)/g) || []).length;
  check('復元・はじめから経路(save.ts)が共通入口を呼ぶ', calls(save) >= 2,
    `calls=${calls(save)}`);
  check('つづきから経路(main.ts)が共通入口を呼ぶ', calls(main) >= 1);
}

/* ---- 置き換え後の未受け取り印が残り、再開で受け取れる(周CW保証の維持) ---- */
{
  const resetFn = extractFunction(maze, 'function resetPairReplyStateForSaveRestore(') || '';
  check('ペア畳みが未受け取り印(storyFlags)を消さない',
    resetFn.length > 0 && !/clearPairPending|delete flags/.test(resetFn));
  check('ペア畳みが世代を進めて開始待ちを無効化する',
    /pairReplyGeneration \+= 1/.test(resetFn));
}

check('package.json の npm test に入っている',
  (pkg.scripts.test || '').includes('test_audit_dw_pair_delayed_dialogue_restore_1226.js'));

console.log(`\n周DW: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
