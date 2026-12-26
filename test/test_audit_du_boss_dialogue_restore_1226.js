// test_audit_du_boss_dialogue_restore_1226.js — リリース前チェック周DU(2026/12/26)
// ボス戦前後会話・登場演出・撃破後・門前警告の状態遷移(3巡目)+
// セーブ置き換え境界+終了後復帰:
//  周CWは会話選択肢だけ、周CX/DIは戦闘と結果画面を畳んだが、
//  ボス会話そのもの(フィールド導入・戦闘導入・勝利/フィナーレ)と
//  登場カード・門前確認・倒れる演出の保険タイマー・クリア一幕の保留は
//  誰も畳んでいなかった。置き換え後に会話を送ると、置き換え前の
//  終了処理(戦闘開始・宝箱出現・クリア記録の再確定・加入・ゲート遷移)が
//  置き換え後の冒険で成立し得た。結果画面待ちで開始を遅らせている
//  会話(300ms再試行)も世代ガードが無く、置き換え後に旧会話が開いた。
//  ボス会話系の畳みを共通入口へ登録し、開始待ちにも世代ガードを付ける。
//  勝利記録の確定タイミング(周BK/CQ)・再戦2行・数値・報酬・解放条件・
//  セーブ形式は変えない。勝利会話中断で宝箱が消える既知の判断待ちも
//  現状維持(置き換え時は旧冒険の宝箱を新冒険へ持ち込まないだけ)。
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const story = read('js/story.ts');
const main = read('js/main.ts');
const battleUi = read('js/battle-ui.ts');
const battleCommands = read('js/battle-commands.ts');
const saveTs = read('js/save.ts');
const pkg = JSON.parse(read('package.json'));

let passed = 0;
let failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}${detail ? ` :: ${detail}` : ''}`); }
}
const strip = (code, name = 'x.ts') => transformSync(path.join(root, name), code).code;
function sliceFn(src, name) {
  const s = src.indexOf(`function ${name}`);
  if (s < 0) throw new Error('関数が見つからない: ' + name);
  return src.slice(s, src.indexOf('\n}\n', s) + 3);
}

// ---- 1. 結果画面待ちの会話開始待ちが置き換え後に開かない(実関数) ----
{
  const timers = [];
  let resultUiOpen = true;
  const calls = [];
  const ctx = {
    console,
    setTimeout: (fn) => { timers.push(fn); return timers.length; },
    dialogueOpen: false,
    dialogueStartPendingCount: 0,
    dialogueChoiceOpen: false,
    dialogueChoiceGeneration: 0,
    dialogueOnChooseGeneration: -1,
    dialogueStartGeneration: 0,
    dialogueQueue: [],
    dialogueOnComplete: null,
    isBattleResultUiOpen: () => resultUiOpen,
    dialogueHeldForOrientation: () => false,
    preloadDialogueVoices: () => {},
    closeDialogueChoiceArea: () => {},
    stopDialogueTyping: () => {},
    advanceDialogue: () => calls.push('advance'),
    dialogueBoxEl: { style: {} },
    document: { body: { classList: { add() {}, remove() {} } } },
  };
  ctx.window = { repositionToast: () => {} };
  vm.createContext(ctx);
  const code = ['showDialogue', 'resetDialogueChoiceForSaveRestore']
    .map((n) => sliceFn(story, n)).join('\n');
  vm.runInContext(strip(code, 'js/story.ts'), ctx);
  let completed = 0;
  ctx.showDialogue([{ name: 'ボス', text: 'ぐぬぬ' }], () => { completed++; });
  check('結果画面表示中は会話開始が保留される',
    ctx.dialogueOpen === false && ctx.dialogueStartPendingCount === 1 && timers.length === 1);
  // セーブ置き換え(共通入口が呼ぶ会話選択肢の畳み)
  ctx.resetDialogueChoiceForSaveRestore();
  resultUiOpen = false;
  timers.splice(0).forEach((fn) => fn());
  check('置き換え前の開始待ち会話は置き換え後に開かない',
    ctx.dialogueOpen === false && !calls.includes('advance') && completed === 0,
    `open=${ctx.dialogueOpen} advance=${calls.length} completed=${completed}`);
  check('開始待ちの数えは戻る(会話なし誤判定を残さない)',
    ctx.dialogueStartPendingCount === 0, String(ctx.dialogueStartPendingCount));
  // 置き換え後に新しく始めた会話は通常どおり開く
  ctx.showDialogue([{ name: 'ボス', text: 'あらためて' }], () => { completed++; });
  check('置き換え後の新しい会話は開く', ctx.dialogueOpen === true && calls.includes('advance'));
}

// ---- 2. ボス会話・門前確認の畳み(実関数) ----
{
  const calls = [];
  const boxClasses = new Set(['boss-talk']);
  const gate = { promptOpen: true, promptAnswered: false };
  const win = {
    bossIntroSequenceActive: true,
    __bossVictorySequenceActive: true,
    __rematchLineShownForStage: 3,
    __bossCardFirstTimeStage: 3,
    onDialogueLineShown: () => {},
    closeDialogueForSaveRestore: () => calls.push('closeDialogue'),
    closeConfirmDialog: (id) => calls.push(`closeConfirm:${id}`),
  };
  const ctx = {
    console,
    window: win,
    bossDialogueStaging: { active: true },
    bossGate: gate,
    endBossDialogueStaging: (immediate) => calls.push(`endStaging:${immediate}`),
    document: {
      getElementById: (id) => (id === 'dialogue-box'
        ? { classList: { contains: (c) => boxClasses.has(c), remove: (c) => boxClasses.delete(c) } }
        : null),
    },
  };
  let fn = null;
  try {
    fn = loadActualFunction('js/main.ts', 'resetBossDialogueStateForSaveRestore', ctx).invoke;
  } catch (e) { /* 未実装なら下のcheckで落とす */ }
  check('ボス会話系の畳み入口がある', typeof fn === 'function');
  if (fn) {
    fn();
    check('ボス会話は終了処理を呼ばずに閉じる(戦闘開始・宝箱・加入を持ち込まない)',
      calls.includes('closeDialogue'));
    check('会話カメラ演出はその場で片付ける(壁・霧・光・話者姿勢の復帰)',
      calls.includes('endStaging:true'));
    check('boss-talk窓形と話者カメラのフックを外す',
      !boxClasses.has('boss-talk') && win.onDialogueLineShown === undefined);
    check('門前警告・門前確認を続きを呼ばずに閉じ、promptOpenを戻す',
      calls.includes('closeConfirm:boss-gate-food-poison-warning')
      && calls.includes('closeConfirm:boss-gate-prep-warning')
      && calls.includes('closeConfirm:boss-gate-confirm')
      && gate.promptOpen === false,
      calls.join(','));
    check('登場・勝利の進行印と再戦/カードの控えを捨てる',
      win.bossIntroSequenceActive === false
      && win.__bossVictorySequenceActive === false
      && win.__rematchLineShownForStage === null
      && win.__bossCardFirstTimeStage === null);
  }
  // ボス会話でない通常会話は畳まない(周CWの判断を維持)
  const calls2 = [];
  const win2 = {
    closeDialogueForSaveRestore: () => calls2.push('closeDialogue'),
    closeConfirmDialog: (id) => calls2.push(`closeConfirm:${id}`),
  };
  const ctx2 = {
    console,
    window: win2,
    bossDialogueStaging: null,
    bossGate: null,
    endBossDialogueStaging: () => calls2.push('endStaging'),
    document: { getElementById: () => ({ classList: { contains: () => false, remove: () => {} } }) },
  };
  let fn2 = null;
  try {
    fn2 = loadActualFunction('js/main.ts', 'resetBossDialogueStateForSaveRestore', ctx2).invoke;
  } catch (e) { /* 未実装 */ }
  if (fn2) {
    fn2();
    check('通常会話・無関係な確認は畳まない(門前確認のidだけ閉じる)',
      !calls2.includes('closeDialogue') && !calls2.includes('endStaging'),
      calls2.join(','));
  }
}

// ---- 3. 登場カード・クリア保留・倒れる保険タイマーの畳み(実関数) ----
{
  const calls = [];
  const fallDone = () => calls.push('fallDone');
  const elements = {
    'battle-victory-modal': { style: { display: 'none' } },
    'btn-battle-victory-close': { style: {}, removeEventListener: () => {} },
    'evolution-modal': { style: { display: 'none' } },
    'dex-new-registration': { style: { display: 'none' }, _pendingOnClose: null },
    'dialogue-box': { classList: { remove: (c) => calls.push(`removeClass:${c}`) } },
  };
  const ctx = {
    console,
    document: { getElementById: (id) => elements[id] || null },
    battleResultDisplayGeneration: 0,
    battleVictoryCloseHandler: null,
    evolutionModalCancel: null,
    levelUpResultsQueue: [],
    pendingDexNewRegistrations: [],
    pendingBattleDrops: [],
    battleLoreSnapshot: {},
    hideBossIntroCard: () => calls.push('hideCard'),
  };
  ctx.window = {
    lastBattleRewardExp: 0,
    lastBattleRewardCoins: 0,
    bossIntroSequenceActive: true,
    __bossVictorySequenceActive: true,
    onDialogueLineShown: () => {},
    pendingStageClearCelebration: { stageNo: 3, stageName: '旧ステージ', loot: [], hadChest: true },
    discardPendingStageClearPresentation: () => calls.push('discardPresentation'),
    discardStageRunLedger: () => calls.push('discardLedger'),
    defeatingModels: [{ userData: { defeatAnim: { bossFall: true, phase: 'fall', fallDone } } }],
  };
  const { invoke } = loadActualFunction('js/battle-ui.ts', 'foldBattleResultDisplaysForSaveRestore', ctx);
  invoke();
  check('登場カードを閉じ、登場・勝利の進行印を下ろす',
    calls.includes('hideCard')
    && ctx.window.bossIntroSequenceActive === false
    && ctx.window.__bossVictorySequenceActive === false);
  check('クリア表示待ちと島帰還後の一幕保留・獲得台帳を捨てる',
    calls.includes('discardPresentation')
    && ctx.window.pendingStageClearCelebration === null
    && calls.includes('discardLedger'));
  check('倒れる演出の保険タイマー先(fallDone)を捨てる(宝箱・帰還を持ち込まない)',
    ctx.window.defeatingModels[0].userData.defeatAnim.fallDone === null
    && !calls.includes('fallDone'));
  check('boss-talk窓形と話者フックを外す',
    calls.includes('removeClass:boss-talk') && ctx.window.onDialogueLineShown === undefined);
}

// ---- 4. 配線: 共通入口・勝利印・門前確認id ----
{
  const entryStart = saveTs.indexOf('function resetTransientStateForSaveReplacement');
  const entry = saveTs.slice(entryStart,
    saveTs.indexOf('(window as any).resetTransientStateForSaveReplacement = resetTransientStateForSaveReplacement;', entryStart));
  const bossIdx = entry.indexOf('resetBossDialogueStateForSaveRestore()');
  const battleIdx = entry.indexOf('resetBattleStateForSaveRestore()');
  check('共通入口からボス会話の畳みが戦闘畳みより前に呼ばれる',
    bossIdx >= 0 && battleIdx > bossIdx, `boss=${bossIdx} battle=${battleIdx}`);
  check('全経路(復元・はじめから・つづきから)が共通入口を通る',
    (saveTs.match(/resetTransientStateForSaveReplacement\(\)/g) || []).length >= 2
    && main.includes('resetTransientStateForSaveReplacement()'));
  const victory = battleCommands.slice(battleCommands.indexOf('function runBossVictorySequence'),
    battleCommands.indexOf('function removeBossSummonedMinions'));
  check('勝利シーケンス開始で進行印を立て、finishClearで下ろす',
    victory.includes('__bossVictorySequenceActive = true')
    && victory.includes('__bossVictorySequenceActive = false'));
  check('戦闘終了でも勝利印を下ろす(置き去りにしない)',
    battleUi.includes('__bossVictorySequenceActive = false'));
  const gate = main.slice(main.indexOf('function showGateConfirm'),
    main.indexOf('function showHealSpotConfirm') > 0
      ? main.indexOf('function showHealSpotConfirm')
      : main.indexOf('いやしのいずみで回復するか'));
  check('門前最終確認にもidがあり畳み側から閉じられる',
    gate.includes("id: 'boss-gate-confirm'"));
  check('会話開始待ちの世代ガードと畳みでの世代進行がある',
    story.includes('dialogueStartGeneration')
    && (story.match(/dialogueStartGeneration(\+\+| \+= 1)/g) || []).length >= 2);
}

// ---- 5. 回帰: 既知の判断待ち・確定タイミングを変えていない ----
{
  check('ステージ5再戦の修行経験値+200は現状維持(意図的可能性)',
    battleCommands.includes('const TRAINING_BONUS_EXP = 200;'));
  check('勝利記録は勝利確定時点で確定する(周BK/CQ)',
    battleCommands.includes('commitVictoryRecords();')
    && battleCommands.includes('grantKojiSprite')
    && battleCommands.includes('queueEnding'));
  const testCmd = (pkg.scripts && pkg.scripts.test) || '';
  const dirTest = (pkg.directories && pkg.directories.test) || '';
  check('package.json に本テストが登録されている',
    testCmd.includes('test_audit_du_boss_dialogue_restore_1226.js')
    && dirTest.includes('test_audit_du_boss_dialogue_restore_1226.js')
    && !!(pkg.scripts && pkg.scripts['test:audit-du']));
}

console.log(`\ntest_audit_du_boss_dialogue_restore_1226: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
