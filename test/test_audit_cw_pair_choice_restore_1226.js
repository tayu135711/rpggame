/*
  周CW: ペア返事・好感度・会話選択肢の状態遷移 2巡目
  - ペア返事の会話中・選択肢表示中・反応中にセーブ競合控え復元・
    ファイル読み込みで冒険が置き換わったら、置き換え前の会話終了・
    反応終了・勝負開始待ちが、置き換え後の冒険へ報酬・保留フラグ
    消去・選択肢表示を持ち込まないか
  - 会話選択肢(真面目/普通/面白)表示中に置き換わったら、残留選択肢の
    onChoose が置き換え後の冒険で成立しないか
  - 3トーン固定順・各トーン専用反応・主人公返事の一人称なし・
    好感度(タケオ魚渡し)が選択肢より前に確定保存されるかの機械照合
  実行方法: node test/test_audit_cw_pair_choice_restore_1226.js
*/
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const maze = read('js/maze-generate.ts');
const story = read('js/story.ts');
const save = read('js/save.ts');
const islandScene = read('js/island-scene.ts');
const pkg = read('package.json');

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
function clean(code) {
  return code
    .replace(/function (\w+)\(([^)]*)\)(?:: [^{]+)? \{/, (m, name, params) =>
      `function ${name}(${params.replace(/: [a-zA-Z0-9_[\]<>| ]+(?=[,)]|$)/g, '').replace(/: any = null/g, ' = null')}) {`)
    .replace(/const party: any\[\] = /, 'const party = ')
    .replace(/\(f: any\)/g, '(f)')
    .replace(/\(t: any\)/g, '(t)')
    .replace(/\(msg: string\)/g, '(msg)')
    .replace(/\(started: boolean\)/g, '(started)')
    .replace(/const types: any\[\] =/, 'const types =')
    .replace(/const enemy: any =/, 'const enemy =');
}

const names = [
  'function getPairFlagKey(', 'function getPairStoryFlags(', 'function healPartyByPct(',
  'function getPairPendingKey(', 'function getPairPendingOptionIndex(', 'function clearPairPending(',
  'function claimPairPendingReward(', 'function choosePairReply(',
  'function applyPairReward(', 'function startPairBattle(',
  'function handlePairDialogueComplete(', 'function resetPairReplyStateForSaveRestore(',
];
const parts = names.map((n) => extractFunction(maze, n));
check('対象関数が全部抜き出せる', parts.every(Boolean),
  names.filter((n, i) => !parts[i]).join(','));

function makeWorld() {
  const world = {
    flags: {}, coins: 0, party: [{ hp: 50, maxHp: 100 }],
    saves: 0, dialogue: null, toasts: [], battleBegins: [], battlesStarted: [],
    choiceOpened: 0, dialogueClosed: 0,
  };
  globalThis.__cwWindow = {
    storyFlags: world.flags,
    coins: 0,
    party: world.party,
    showToast: (m) => world.toasts.push(m),
    showDialogue: (lines, cb) => { world.dialogue = { lines, cb }; },
    recordStageRunCoins: () => {},
    beginBattleWithLoading: (begin) => { world.battleBegins.push(begin); },
    closeDialogueForSaveRestore: () => { world.dialogueClosed++; },
    ENEMY_TYPES: [{ name: 'たい焼き忍者', baseHp: 56 }],
  };
  const ctx = `
    const window = globalThis.__cwWindow;
    const storyFlags = window.storyFlags;
    const ENEMY_TYPES = window.ENEMY_TYPES;
    const currentStageNo = 2;
    let dialogueOpen = false;
    const document = { getElementById: () => null, body: { classList: { remove() {} } } };
    const saveGame = () => { globalThis.__cwSaves++; };
    const actuallyStartBattle = (enemy) => { globalThis.__cwBattles.push(enemy); };
    const getAllFighters = () => window.party;
    const updatePartyPanel = () => {};
    const openPairReplyChoice = () => { globalThis.__cwChoiceOpened++; };
    let pairReplyGeneration = 0;
    let pairChoiceModalOpen = false;
    let pairDialogueActive = false;
    let pairActiveDialogueGeneration = 0;
    const pairRewardClaimInFlight = new Set();
    ${parts.filter(Boolean).map(clean).join('\n')}
    return {
      choosePairReply, claimPairPendingReward, getPairPendingOptionIndex,
      handlePairDialogueComplete: typeof handlePairDialogueComplete === 'function' ? handlePairDialogueComplete : null,
      resetPairReplyStateForSaveRestore: typeof resetPairReplyStateForSaveRestore === 'function' ? resetPairReplyStateForSaveRestore : null,
      getGeneration: () => pairReplyGeneration,
      setPairDialogueActive: (v) => { pairDialogueActive = v; pairActiveDialogueGeneration = pairReplyGeneration; },
      getPairDialogueActive: () => pairDialogueActive,
      setPairChoiceModalOpen: (v) => { pairChoiceModalOpen = v; },
    };
  `;
  globalThis.__cwSaves = 0;
  globalThis.__cwChoiceOpened = 0;
  globalThis.__cwBattles = world.battlesStarted;
  world.api = new Function(ctx)();
  world.swapAdventure = (newFlags, newCoins) => {
    // セーブ置き換え: storyFlags とコインが別冒険のものに替わる
    world.flags = newFlags;
    globalThis.__cwWindow.storyFlags = newFlags;
    globalThis.__cwWindow.coins = newCoins || 0;
    if (world.api.resetPairReplyStateForSaveRestore) world.api.resetPairReplyStateForSaveRestore();
  };
  return world;
}

const coinDef = {
  options: [
    { label: 'a', reaction: [{ name: 'A', text: 'r1' }], reward: { kind: 'hp', pct: 0.12 } },
    { label: 'b', reaction: [{ name: 'B', text: 'r2' }], reward: { kind: 'coins', min: 50, max: 50 } },
    { label: 'c', reaction: [{ name: 'C', text: 'r3' }], reward: { kind: 'coins', min: 50, max: 50 } },
  ],
  repeat: [{ name: 'A', text: 'again' }],
};

console.log('\n[反応中に置き換え: 置き換え後の保留を勝手に受け取らない]');
{
  const w = makeWorld();
  w.api.choosePairReply(1, 0, coinDef, 1); // 反応会話が開く(未受け取り印は旧冒険)
  check('反応会話が開いている', !!w.dialogue);
  // 置き換え後の冒険にも同じペアの未受け取り(選択肢2)がある
  const newFlags = { seenPairReply_1_0: true, seenPairReply_1_0_pending2: true };
  w.swapAdventure(newFlags, 10);
  w.dialogue.cb(); // 置き換え前の反応終了が遅れて成立する形
  check('置き換え後の冒険へ報酬が付かない', globalThis.__cwWindow.coins === 10,
    `coins=${globalThis.__cwWindow.coins}`);
  check('置き換え後の未受け取り印が消えない', newFlags.seenPairReply_1_0_pending2 === true);
}

console.log('\n[紹介会話中に置き換え: 選択肢も報酬も持ち込まない]');
{
  const w = makeWorld();
  check('会話終了ハンドラがある', typeof w.api.handlePairDialogueComplete === 'function');
  if (w.api.handlePairDialogueComplete) {
    // 通常: 未見なら選択肢が開く経路(handlePairDialogueComplete が openPairReplyChoice を呼ぶ)
    // ここでは世代が替わった場合だけを見る(開く先は window 経由で数える)
    const genAtTalk = w.api.getGeneration();
    const newFlags = {}; // 置き換え後は未見
    w.swapAdventure(newFlags, 0);
    const handled = w.api.handlePairDialogueComplete(1, 0, coinDef, genAtTalk);
    check('世代が替わった会話終了は何もしない', handled === false);
    check('置き換え後の冒険に見た記録・保留が付かない',
      Object.keys(newFlags).length === 0, JSON.stringify(newFlags));
    // 置き換え後に話しかけ直した会話(現世代)は通常どおり処理される
    const newFlags2 = { seenPairReply_1_0: true, seenPairReply_1_0_pending1: true };
    globalThis.__cwWindow.storyFlags = newFlags2;
    const handled2 = w.api.handlePairDialogueComplete(1, 0, coinDef, w.api.getGeneration());
    check('現世代の未受け取りは通常どおり受け取れる',
      handled2 === true && globalThis.__cwWindow.coins === 50
      && !newFlags2.seenPairReply_1_0_pending1);
    // 通常経路: 現世代・未見なら選択肢が開く
    const w2 = makeWorld();
    const handled3 = w2.api.handlePairDialogueComplete(1, 0, coinDef, w2.api.getGeneration());
    check('現世代の未見は通常どおり選択肢が開く',
      handled3 === true && globalThis.__cwChoiceOpened === 1);
  }
}

console.log('\n[勝負報酬の開始待ち中に置き換え: 戦闘を始めない]');
{
  const battleDef = {
    options: [
      { label: 'a', reaction: [{ name: 'A', text: 'r' }], reward: { kind: 'battle', enemyName: 'たい焼き忍者' } },
      { label: 'b', reaction: [{ name: 'B', text: 'r' }], reward: { kind: 'hp', pct: 0.12 } },
      { label: 'c', reaction: [{ name: 'C', text: 'r' }], reward: { kind: 'hp', pct: 0.12 } },
    ],
    repeat: [],
  };
  const w = makeWorld();
  w.flags.seenPairReply_2_0 = true;
  w.flags.seenPairReply_2_0_pending0 = true;
  check('勝負の受け取りが開始待ちに入る', w.api.claimPairPendingReward(2, 0, battleDef) === true
    && w.battleBegins.length === 1);
  const newFlags = { seenPairReply_2_0: true, seenPairReply_2_0_pending0: true };
  w.swapAdventure(newFlags, 0);
  w.battleBegins[0](); // ローディング明けの開始が遅れて成立する形
  check('置き換え後の冒険で戦闘が始まらない', w.battlesStarted.length === 0);
  check('置き換え後の未受け取り印が消えない', newFlags.seenPairReply_2_0_pending0 === true);
}

console.log('\n[置き換え時の畳み込み配線]');
check('save.ts がペア返事の畳みを呼ぶ',
  save.includes('resetPairReplyStateForSaveRestore'));
check('save.ts が会話選択肢の畳みを呼ぶ',
  save.includes('resetDialogueChoiceForSaveRestore'));
check('ペア選択肢モーダルのクリックが世代を照合する',
  /openPairReplyChoice[\s\S]{0,4000}pairReplyGeneration/.test(maze));
check('ペア会話中は置き換えで会話を閉じる配線がある',
  maze.includes('pairDialogueActive') && maze.includes('closeDialogueForSaveRestore'));
check('会話選択肢クリックが世代を照合する',
  story.includes('dialogueChoiceGeneration'));
check('会話選択肢の畳みが選択肢領域を閉じる',
  /function resetDialogueChoiceForSaveRestore[\s\S]{0,900}closeDialogueChoiceArea/.test(story));
check('onChoose確定後の反応中に置き換わったら会話ごと畳む',
  story.includes('dialogueOnChooseGeneration = dialogueChoiceGeneration')
  && /function resetDialogueChoiceForSaveRestore[\s\S]{0,500}closeDialogueForSaveRestore/.test(story));

console.log('\n[3トーン・反応・一人称の機械照合]');
{
  const start = maze.indexOf('const MONSTER_DIALOGUES');
  const end = maze.indexOf('window.MONSTER_DIALOGUES', start);
  const segAll = maze.slice(start, end);
  const seg = segAll.slice(segAll.indexOf('}[]> = {')); // 型定義を除く
  const tones = [...seg.matchAll(/tone: '(serious|normal|funny)', label:/g)].map((m) => m[1]);
  check('ペア返事は3トーン×組数ぶんある', tones.length > 0 && tones.length % 3 === 0,
    `tones=${tones.length}`);
  let orderOk = true;
  for (let i = 0; i < tones.length; i += 3) {
    if (tones.slice(i, i + 3).join(',') !== 'serious,normal,funny') orderOk = false;
  }
  check('真面目→普通→面白の固定順', orderOk);
  check('全選択肢に専用反応がある',
    (seg.match(/reaction: \[/g) || []).length === tones.length
    && !(seg.match(/reaction: \[\]/g) || []).length);
  check('全選択肢に報酬定義がある',
    (seg.match(/reward: \{ kind:/g) || []).length === tones.length);
  const labels = [...maze.matchAll(/label: '([^']*)'/g)].map((m) => m[1]);
  check('主人公の返事ラベルに一人称(ぼく/わたし)が無い',
    labels.every((l) => !/ぼく|わたし/.test(l)),
    labels.filter((l) => /ぼく|わたし/.test(l)).join(','));
  const youLines = [...maze.matchAll(/name: 'あなた', text: '([^']*)'/g)].map((m) => m[1]);
  check('主人公の返事セリフに一人称(ぼく/わたし)が無い',
    youLines.every((l) => !/ぼく|わたし/.test(l)),
    youLines.filter((l) => /ぼく|わたし/.test(l)).join(','));
}

console.log('\n[好感度(タケオ魚渡し)の確定順]');
{
  const giftAt = islandScene.indexOf('takeoAffinity = (typeof takeoAffinity');
  const choiceAt = islandScene.indexOf('takeoFishGiftChoice', giftAt);
  const saveAt = islandScene.indexOf('saveGame(false)', choiceAt);
  check('好感度加算は選択肢会話より前', giftAt > 0 && choiceAt > giftAt);
  check('魚渡しの保存が同じ処理内にある', saveAt > choiceAt && saveAt - giftAt < 3000);
  const choiceSeg = story.slice(story.indexOf('takeoFishGiftChoice'),
    story.indexOf('takeoAffinityMilestone'));
  check('魚渡し選択肢に onChoose が無い(返事で好感度が変わらない)',
    choiceSeg.length > 0 && !choiceSeg.includes('onChoose'));
  const milestoneAt = islandScene.indexOf('storyFlags.takeoAffinityMilestoneSeen = true');
  const diamondAt = islandScene.indexOf('diamonds += 1', milestoneAt);
  const milestoneDialogueAt = islandScene.indexOf('takeoAffinityMilestone', diamondAt);
  check('節目ダイヤは会話より前に確定する',
    milestoneAt > 0 && diamondAt > milestoneAt && milestoneDialogueAt > diamondAt);
}

console.log('\n[終了後の向き・姿勢]');
check('本人・相方とも会話後に元の向きへ戻る配線がある',
  maze.includes('villagerHomeYaw') && maze.includes('friendlyPairHomeYaw')
  && maze.includes('pairPartner.userData.faceTargetYaw = pairPartner.userData.friendlyPairHomeYaw'));
check('package.json の npm test に入っている',
  pkg.includes('test_audit_cw_pair_choice_restore_1226.js'));

console.log(`\ntest_audit_cw_pair_choice_restore_1226: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
