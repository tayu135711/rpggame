// test_audit_di_battle_result_restore_1226.js — リリース前チェック周DI(2026/12/26)
// 戦闘モーション終了後・常駐表示・決着復帰(3巡目)+セーブ置き換え境界:
//  勝利ポーズ→電波レベルアップ→勝利リザルト→進化演出→図鑑登録の
//  結果画面表示中にセーブ置き換え(競合控え復元・ファイル読み込み・
//  はじめから・つづきから)をすると、周CXの resetBattleStateForSaveRestore
//  は戦闘自体を畳むが、結果画面のモーダル(勝利/進化/電波/図鑑登録)は
//  誰も閉じず、閉じるボタンの処理・キー処理・レベルアップ/図鑑/ドロップ
//  の控えが残っていた。置き換え後に閉じると、置き換え前の進化演出・
//  ボス帰還・図鑑登録・ステージ9ゲートが置き換え後の冒険で成立し、
//  次の勝利リザルトでは古い閉じる処理と二重に発火し得た。
//  図鑑登録は endBattle 後(battleState=null)に出るため、早期returnでも
//  素通りしていた。結果画面の畳みを戦闘畳みの入口へ入れ、世代ガードで
//  旧結果の続き(リザルト表示・帰還・図鑑)を止める。
//  数値・判定・報酬・解放条件・セーブ形式・表示時間は変えない。
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const battleUi = read('js/battle-ui.ts');
const islandDex = read('js/island-dex.ts');
const saveTs = read('js/save.ts');
const pkg = JSON.parse(read('package.json'));

let passed = 0;
let failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}${detail ? ` :: ${detail}` : ''}`); }
}

// ---- 1. 結果画面の畳み(実関数) ----
{
  const calls = [];
  const closeHandler = () => calls.push('oldVictoryClose');
  const removed = [];
  const elements = {
    'battle-victory-modal': { style: { display: 'flex' } },
    'btn-battle-victory-close': {
      style: {},
      removeEventListener: (ev, fn) => removed.push([ev, fn]),
    },
    'evolution-modal': { style: { display: 'flex' } },
    'dex-new-registration': { style: { display: 'flex' }, _pendingOnClose: () => calls.push('oldDexNext') },
  };
  const ctx = {
    console,
    document: { getElementById: (id) => elements[id] || null },
    battleResultDisplayGeneration: 3,
    battleVictoryCloseHandler: closeHandler,
    evolutionModalCancel: () => calls.push('evolutionCancel'),
    levelUpResultsQueue: [{ fighter: { name: 'A' } }],
    pendingDexNewRegistrations: [{ name: 'B' }],
    pendingBattleDrops: ['drop'],
    battleLoreSnapshot: { A: [true] },
  };
  ctx.window = {
    lastBattleRewardExp: 120,
    lastBattleRewardCoins: 45,
    cancelDenpaStatusModalForSaveRestore: () => calls.push('denpaCancel'),
  };
  let fn = null;
  let loadedCtx = null;
  try {
    const loaded = loadActualFunction('js/battle-ui.ts', 'foldBattleResultDisplaysForSaveRestore', ctx);
    fn = loaded.invoke; loadedCtx = loaded.context;
  } catch (e) { /* 未実装なら下のcheckで落とす */ }
  check('結果画面を畳む入口がある', typeof fn === 'function');
  if (fn) {
    fn();
    check('勝利・進化・図鑑登録モーダルを閉じる',
      elements['battle-victory-modal'].style.display === 'none'
      && elements['evolution-modal'].style.display === 'none'
      && elements['dex-new-registration'].style.display === 'none');
    check('勝利リザルトの閉じる処理を外す(次の勝利と二重発火しない)',
      removed.length === 1 && removed[0][0] === 'click' && removed[0][1] === closeHandler
      && !calls.includes('oldVictoryClose'),
      JSON.stringify(removed.map(([ev]) => ev)));
    check('進化演出と電波モーダルは続きを呼ばずに畳む',
      calls.includes('evolutionCancel') && calls.includes('denpaCancel'));
    check('図鑑登録の続き(次の登録表示)を捨てる',
      elements['dex-new-registration']._pendingOnClose === null
      && !calls.includes('oldDexNext'));
    check('レベルアップ・図鑑・ドロップ・設定断片・報酬表示の控えを捨てる',
      loadedCtx.levelUpResultsQueue.length === 0
      && loadedCtx.pendingDexNewRegistrations.length === 0
      && loadedCtx.pendingBattleDrops.length === 0
      && Object.keys(loadedCtx.battleLoreSnapshot).length === 0
      && ctx.window.lastBattleRewardExp === 0
      && ctx.window.lastBattleRewardCoins === 0);
    check('世代を進めて旧結果の続きを弾く',
      loadedCtx.battleResultDisplayGeneration === 4,
      String(loadedCtx.battleResultDisplayGeneration));
  }
}

// ---- 2. 戦闘畳みの入口が早期returnより前に結果画面も畳む ----
{
  const resetSrc = battleUi.slice(battleUi.indexOf('function resetBattleStateForSaveRestore'),
    battleUi.indexOf('function showVictoryTeamPoseSequence'));
  const foldIdx = resetSrc.indexOf('foldBattleResultDisplaysForSaveRestore()');
  const earlyIdx = resetSrc.indexOf('if (!battleState && !pvpActive)');
  check('battleStateが無くても(図鑑登録表示中など)結果画面を畳む',
    foldIdx >= 0 && earlyIdx > foldIdx);
  check('共通入口(resetTransientStateForSaveReplacement)から戦闘畳みが呼ばれる',
    saveTs.includes('resetBattleStateForSaveRestore()'));
}

// ---- 3. 旧結果の続きが置き換え後の冒険へ進まない(世代ガード) ----
{
  const popupsSrc = battleUi.slice(battleUi.indexOf('function showPostBattlePopups'),
    battleUi.indexOf('function showBattleVictoryResults'));
  check('結果表示の世代を控えて帰還・図鑑・リザルト表示を守る',
    popupsSrc.includes('const resultGen = battleResultDisplayGeneration;')
    && (popupsSrc.match(/resultGen !== battleResultDisplayGeneration/g) || []).length >= 2,
    String((popupsSrc.match(/resultGen !== battleResultDisplayGeneration/g) || []).length));
  const victorySrc = battleUi.slice(battleUi.indexOf('function showBattleVictoryResults'),
    battleUi.indexOf('function showEvolutionSequence'));
  check('勝利リザルトの閉じる処理を畳み側から外せるよう控える',
    victorySrc.includes('battleVictoryCloseHandler = onClose;'));
  const evoSrc = battleUi.slice(battleUi.indexOf('function showEvolutionModal'),
    battleUi.indexOf('function resumeExplorationBgm'));
  check('進化演出は畳みで閉じる処理と変身タイマーを止める',
    evoSrc.includes('evolutionModalCancel =')
    && evoSrc.includes('if (evolutionCancelled) return;'));
  check('電波モーダルは続きを呼ばずに畳める入口を持つ',
    islandDex.includes('cancelDenpaStatusModalForSaveRestore')
    && islandDex.includes('denpaStatusModalCancel'));
}

// ---- 4. 決着復帰・常駐表示の回帰(既存の決着戻しが残っている) ----
{
  const commands = read('js/battle-commands.ts');
  const effects = read('js/battle-effects.ts');
  check('勝利・捕獲・逃走の決着戻し settle(true) が残っている',
    (commands.match(/settleBattleEndPoses\(true\)/g) || []).length >= 3,
    String((commands.match(/settleBattleEndPoses\(true\)/g) || []).length));
  check('決着戻しは常駐表示を消し、ひんしを立たせない',
    effects.includes('clearBattleEndResidentDisplays')
    && effects.includes('battleEndSettled = true')
    && effects.includes('applyFaintFinalPose'));
  const testCmd = (pkg.scripts && pkg.scripts.test) || '';
  const dirTest = (pkg.directories && pkg.directories.test) || '';
  check('package.json に本テストが登録されている',
    testCmd.includes('test_audit_di_battle_result_restore_1226.js')
    && dirTest.includes('test_audit_di_battle_result_restore_1226.js'));
}

console.log(`\ntest_audit_di_battle_result_restore_1226: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
