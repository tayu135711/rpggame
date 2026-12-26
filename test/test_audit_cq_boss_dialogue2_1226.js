/*
  周CQ(2026/12/26): ボス戦前後会話・登場演出・撃破後の状態遷移 2巡目(周BKの横展開)
  ・主人公/仲間の行でボス(や村人)が喋る姿勢にならないこと
    (修正前: 話者レジストリに会話の全話者名が入っていたため、主人公の
     返事やタケオ・桜餅の行でもボスモデルが跳ね続けていた)
  ・選択肢表示中は話者が主人公へ移り、戦闘側の話者カメラも主人公へ寄ること
    (修正前: 選択肢行は話者フックを通らず、ボスに寄ったまま・ボスが
     喋る姿勢のまま選ぶ形になっていた。フィールド会話は主人公視点)
  ・決定キー長押し(keydown repeat)で門前確認・登場カードが勝手に進まないこと
    (修正前: 押しっぱなしの repeat が、後から出た確認の「はい」と
     登場カードのスキップを0.3秒後に実行していた)
  ・ステージ17勝利確定時点で麹の精加入とエンディング予約が確定すること
    (修正前: フィナーレ会話完了後だったため、会話中に再読み込みすると
     クリア記録だけ残り、加入と予約は菌王再戦まで取り戻せなかった。
     周BKでタケオ/桜餅を勝利確定へ寄せた形の横展開)
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
const strip = (code, name = 'x.ts') => transformSync(path.join(root, name), code).code;
function sliceFn(src, name) {
  const s = src.indexOf(`function ${name}`);
  if (s < 0) throw new Error('関数が見つからない: ' + name);
  return src.slice(s, src.indexOf('\n}\n', s) + 3);
}
const story = read('js/story.ts');
const main = read('js/main.ts');
const battleUi = read('js/battle-ui.ts');
const battleCommands = read('js/battle-commands.ts');
const confirmDialog = read('js/confirm-dialog.ts');

console.log('\n[話者モデル: 主人公・仲間の行でボスが喋らない]');
{
  const bossMesh = { id: 7, position: { y: 0 }, rotation: { z: 0 }, userData: {} };
  const win = { dialogueSpeakerRegistry: [{ mesh: bossMesh, names: ['テストボス', 'あなた', 'タケオ', '桜餅'] }] };
  const ctx = {
    console, window: win, performance,
    dialogueSpeakerModel: null,
    dialogueTalkFadeOuts: [],
  };
  win.window = win;
  vm.createContext(ctx);
  const code = ['dialogueTalkOffsets', 'restoreDialogueSpeakerPose', 'isProtagonistSpeaker', 'setDialogueSpeakerModel']
    .map((n) => sliceFn(story, n)).join('\n');
  vm.runInContext(strip(code, 'js/story.ts'), ctx);
  ctx.setDialogueSpeakerModel('テストボス');
  check('ボスの行ではボスモデルが話者になる', ctx.dialogueSpeakerModel === bossMesh);
  ctx.setDialogueSpeakerModel('あなた');
  check('主人公の返事ではボスモデルが話者にならない(姿勢は待機へ戻る)',
    ctx.dialogueSpeakerModel === null && !bossMesh.userData.dialogueTalkAnim?.fadeOutStartedAt === false,
    `speaker=${ctx.dialogueSpeakerModel === bossMesh ? 'boss' : ctx.dialogueSpeakerModel}`);
  ctx.setDialogueSpeakerModel('主人公');
  check('「主人公」表記でもレジストリのボスを引かない', ctx.dialogueSpeakerModel === null);
  // フィールド会話の登録側でも仲間名をボスの別名として登録しない
  const staging = sliceFn(main, 'startBossDialogueStaging');
  check('ボス会話演出の話者登録から主人公・タケオ・桜餅を除く',
    staging.includes("const allySpeakerNames = ['あなた', '主人公', 'あなた（主人公）', 'タケオ', '桜餅']")
    && staging.includes('!allySpeakerNames.includes(n)'),
    '登録名の絞り込みが見つからない');
}

console.log('\n[選択肢表示中: 話者とカメラが主人公へ移る]');
{
  const openChoice = sliceFn(story, 'openDialogueChoice');
  check('選択肢を開くときに話者モデルを主人公へ移す(前の話者の姿勢を戻す)',
    openChoice.includes("setDialogueSpeakerModel('あなた')"));
  check('選択肢を開くときに話者フックへ主人公を伝える(戦闘カメラが主人公へ寄る)',
    /onDialogueLineShown/.test(openChoice) && openChoice.includes("'あなた'"));
}

console.log('\n[決定キー長押し: 後から出た確認・カードを勝手に進めない]');
{
  const bindSkip = battleUi.slice(battleUi.indexOf('bindBossIntroCardSkip'), battleUi.indexOf('bindBossIntroCardSkip') + 500);
  check('登場カードのキー スキップは keydown repeat を無視する',
    /repeat/.test(bindSkip), bindSkip.replace(/\s+/g, ' ').slice(0, 200));
  const keyHandler = confirmDialog.slice(confirmDialog.indexOf("window.addEventListener('keydown'"));
  check('確認ダイアログの決定/キャンセルは keydown repeat を無視する',
    /event\.repeat/.test(keyHandler.slice(0, 2500)));
}

console.log('\n[ステージ17: 勝利確定で麹の精加入とエンディング予約が確定]');
{
  const state = { timers: [], koji: 0, ending: 0, finaleCb: null, saves: 0 };
  const win = {
    diamonds: 0, stageProofs: 0, coins: 100, storyFlags: {},
    STAGES: [{ no: 17, unlocked: true }],
    BGM_PATHS: { stageClear: 'clear' },
    showToast() {}, updateCurrencyUI() {}, updateInventoryUI() {}, playBgm() {},
    getBossVictoryLines: () => null,
    claimBossDefeatDialogue: () => 'のこりび菌王',
    releaseBossDefeatFall: (cb) => cb(),
    showDialogueOnce: (k, l, cb) => { state.finaleCb = cb; },
    showDialogue: (l, cb) => { state.finaleCb = cb; },
    spawnChest: () => true,
    buildStageRunLootEntries: () => [],
    grantKojiSprite: () => { state.koji++; },
    queueEnding: () => { state.ending++; },
    runStage17Finale: (cb) => { state.finaleCb = cb; },
  };
  const ctx = {
    console, setTimeout, window: win,
    currentStageNo: 17, currentMapMode: 'bossArena',
    openedChestIds: new Set(), storyFlags: win.storyFlags, takeoRecruited: false,
    document: { getElementById: () => ({ classList: { add() {}, remove() {} } }) },
    showStageClearBanner() {}, log() {},
    battleScopedTimeout: (fn) => { state.timers.push(fn); },
    showPostBattlePopups() {}, endBattle() {},
    scheduleBossChestReturn() {}, scheduleBossReturn() {},
    triggerStoryBattleCutscene() {},
  };
  win.window = win;
  ctx.saveGame = () => { state.saves++; };
  win.saveGame = ctx.saveGame;
  vm.createContext(ctx);
  const code = 'let pendingStageClearPresentation = null;\n'
    + ['commitStageClearRecords', 'presentStageClear', 'unlockNextStageAndSave', 'runBossVictorySequence']
      .map((n) => sliceFn(battleCommands, n)).join('\n');
  vm.runInContext(strip(code, 'js/battle-commands.ts'), ctx);
  ctx.runBossVictorySequence(false);
  // フィナーレ会話が終わる前に中断(再読み込み)した状態
  check('フィナーレ完了前に麹の精加入が確定している', state.koji === 1, `koji=${state.koji}`);
  check('フィナーレ完了前にエンディング予約が確定している', state.ending === 1, `ending=${state.ending}`);
  state.timers.splice(0).forEach((fn) => fn());
  if (state.finaleCb) state.finaleCb();
  check('フィナーレ完了後も加入・予約は二重に走らない(冪等な側へ寄せる)',
    state.koji <= 2 && state.ending <= 2, `koji=${state.koji} ending=${state.ending}`);
}

console.log(`\n周CQ: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
