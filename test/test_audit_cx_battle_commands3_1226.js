// test_audit_cx_battle_commands3_1226.js — リリース前チェック周CX(2026/12/26)
// 戦闘コマンド・とくぎ・必殺の表示と実判定(3巡目)+中断・置き換え境界:
//  1. セーブ置き換え(競合控え復元・ファイル読み込み)の適用が戦闘中へ
//     割り込んだ場合、置き換え前の戦闘・報酬・捕獲が置き換え後の冒険で
//     成立しないよう、戦闘を報酬なしで畳む入口が無かった(周CP〜CT同系統)。
//     設定入口自体は戦闘中に出ないが、ファイル読み込みの適用待ちや
//     協力・アリーナのマッチ成立と重なると割り込み得る。
//  2. とくぎ/アイテムパネルを開いたまま「もどる」で前のキャラへ戻ると、
//     パネルは次のキャラの表示のまま残り、確定は前のキャラで成立して
//     表示と実判定が食い違っていた。自動行動(こんらん・おこり・ため発動)
//     の番でも前のキャラのパネルが残っていた。
//  3. アイテム対象選択は開いた本人の番でなくても確定でき、残留した
//     「つかう」から閉じたパネルの対象選択を開き直せた。
//  4. 逃走の待ち時間のあと、別の戦闘が始まっていると古い逃走結果で
//     新しい戦闘を終わらせたりラウンドを実行したりし得た(battleStateの
//     有無だけ見て同一性を見ていなかった)。逃走不可の分岐では
//     nextActor で今のキャラの番を飛ばしていた。
//  5. 二重押し(detail>=2)ガードにリタイア・胃袋の総攻撃ボタンが無く、
//     総攻撃参加者が queuedFighters に入らず、総攻撃を「もどる」で
//     差し戻す余地があった。敵対象チップは古い戦闘の状態を掴んだまま
//     押せた。
// 数値・判定・報酬・解放条件・セーブ形式は変えない(入力・中断ガードのみ)。
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const battleUi = read('js/battle-ui.ts');
const battleCmd = read('js/battle-commands.ts');
const saveTs = read('js/save.ts');
const pkg = JSON.parse(read('package.json'));

let passed = 0;
let failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}${detail ? ` :: ${detail}` : ''}`); }
}

// ---- 1. セーブ置き換えで戦闘を畳む実関数 ----
{
  const calls = [];
  const ctx = {
    console,
    battleState: { enemies: [{ hp: 10 }] },
    turnQueue: [{ name: 'B' }],
    activeFighter: { name: 'A' },
    itemPanel: { style: { display: 'flex' } },
    skillPanel: { style: { display: 'flex' } },
    discardPendingActions: () => calls.push('discardActions'),
    // 周DI: 結果画面の畳みが戦闘畳みの先頭に入ったためモックへ追随
    foldBattleResultDisplaysForSaveRestore: () => calls.push('foldResults'),
    closeBattleMenu: () => calls.push('closeMenu'),
    endBattle: () => { calls.push('endBattle'); ctx.battleState = null; },
  };
  ctx.window = ctx;
  ctx.window.discardPendingRecruits = () => calls.push('discardRecruits');
  ctx.window.settleBattleEndPoses = () => calls.push('settle');
  ctx.window.openIslandOverlay = () => calls.push('island');
  ctx.window.isPvpBattleActive = () => false;
  let fn = null;
  let loadedCtx = null;
  try {
    const loaded = loadActualFunction('js/battle-ui.ts', 'resetBattleStateForSaveRestore', ctx);
    fn = loaded.invoke; loadedCtx = loaded.context;
  } catch (e) { /* 未実装なら下のcheckで落とす */ }
  check('セーブ置き換えで戦闘を畳む入口がある', typeof fn === 'function');
  if (fn) {
    fn();
    check('置き換え前の行動・捕獲保留を捨ててから戦闘を終える',
      calls.indexOf('discardActions') >= 0
      && calls.indexOf('discardRecruits') >= 0
      && calls.indexOf('discardRecruits') < calls.indexOf('endBattle')
      && calls.includes('island'),
      calls.join(','));
    check('パネルも閉じる',
      ctx.itemPanel.style.display === 'none' && ctx.skillPanel.style.display === 'none');
    // 戦闘中でなければ何もしない(島へ戻したりしない)
    calls.length = 0;
    if (loadedCtx) loadedCtx.battleState = null;
    fn();
    check('戦闘中でなければ島へ戻さない', !calls.includes('island') && !calls.includes('endBattle'),
      calls.join(','));
  }
  check('セーブ置き換えの適用経路から呼ばれる',
    saveTs.includes('resetBattleStateForSaveRestore'));
}

// ---- 2. 「もどる」と自動行動でパネルを閉じる ----
{
  const A = { name: 'A', hp: 10 };
  const B = { name: 'B', hp: 10 };
  const ctx = {
    console,
    battleState: { enemies: [] },
    queuedFighters: [A],
    pendingActions: [{ fighter: A, auto: false }],
    turnQueue: [],
    activeFighter: B,
    commandButtonsEnabled: true,
    itemPanel: { style: { display: 'flex' } },
    skillPanel: { style: { display: 'flex' } },
    setActionButtons: () => {},
    updateCommandUI: () => {},
  };
  ctx.window = ctx;
  const loadedUndo = loadActualFunction('js/battle-ui.ts', 'undoLastQueuedAction', ctx);
  loadedUndo.invoke();
  ctx.activeFighter = loadedUndo.context.activeFighter;
  check('もどるで前のキャラへ戻りパネルは閉じる',
    ctx.activeFighter === A
    && ctx.itemPanel.style.display === 'none'
    && ctx.skillPanel.style.display === 'none',
    `active=${ctx.activeFighter && ctx.activeFighter.name} item=${ctx.itemPanel.style.display} skill=${ctx.skillPanel.style.display}`);

  // ラウンド実行中・総攻撃は差し戻せない
  const ctx2 = {
    console,
    battleState: { enemies: [] },
    queuedFighters: [A],
    pendingActions: [{ fighter: A, auto: false, allOutParticipants: [A, B] }],
    turnQueue: [],
    activeFighter: B,
    commandButtonsEnabled: false,
    itemPanel: { style: { display: 'none' } },
    skillPanel: { style: { display: 'none' } },
    setActionButtons: () => {},
    updateCommandUI: () => {},
  };
  ctx2.window = ctx2;
  ctx2.window.isBattleResolving = true;
  const loadedUndo2 = loadActualFunction('js/battle-ui.ts', 'undoLastQueuedAction', ctx2);
  loadedUndo2.invoke();
  ctx2.activeFighter = loadedUndo2.context.activeFighter;
  check('実行中の総攻撃はもどるで差し戻せない',
    ctx2.pendingActions.length === 1 && ctx2.activeFighter === B);

  const nextActorSrc = battleUi.slice(battleUi.indexOf('function nextActor'),
    battleUi.indexOf('function nextActor') + 600);
  check('番が移るたびに前のキャラのパネルを閉じる',
    nextActorSrc.includes("itemPanel.style.display = 'none'")
    && nextActorSrc.includes("skillPanel.style.display = 'none'"));
}

// ---- 3. アイテム対象選択の本人・表示ガード ----
{
  const openSrc = battleCmd.slice(battleCmd.indexOf('function openItemTargetSelect'),
    battleCmd.indexOf('function confirmItemTarget'));
  check('アイテム対象選択はパネルが開いている間だけ開ける',
    openSrc.includes("if (itemPanel && itemPanel.style.display !== 'flex') return;"));
  check('アイテム確定は開いた本人の番だけ成立する',
    openSrc.includes('confirmItemTarget(kind, candidates[Number((btn as HTMLElement).dataset.idx)]!, actor)')
    && battleCmd.includes('function confirmItemTarget(kind: string, target: Fighter, actor?: Fighter | null)')
    && battleCmd.includes('if (actor && activeFighter !== actor) return;'));
}

// ---- 4. 逃走の同一性ガードと逃走不可で番を飛ばさない ----
{
  const runSrc = battleCmd.slice(battleCmd.indexOf("btnRun.addEventListener"),
    battleCmd.indexOf('window.consumables = consumables'));
  check('逃走は開始した戦闘そのものが続いている間だけ決着する',
    runSrc.includes('const fleeBattle = battleState;')
    && (runSrc.match(/battleState !== fleeBattle/g) || []).length >= 3,
    String((runSrc.match(/battleState !== fleeBattle/g) || []).length));
  const blockedSrc = runSrc.slice(runSrc.indexOf('if (fleeBlocked)'),
    runSrc.indexOf('const fleeUnprocessed'));
  check('逃走不可では今のキャラの番を飛ばさない',
    !blockedSrc.includes('nextActor()') && blockedSrc.includes('setActionButtons(true)'));
}

// ---- 5. 二重押しガードの範囲・総攻撃参加者・対象チップ ----
{
  check('二重押しガードにリタイアと胃袋の総攻撃も入る',
    battleUi.includes("'btn-battle-retire-cmd'")
    && battleUi.includes("'btn-nutrition-all-out'")
    && battleUi.includes("'btn-normal-all-out'"));
  const allOutSrc = battleCmd.slice(battleCmd.indexOf('function queueAllOut'),
    battleCmd.indexOf('window.queueAllOut'));
  check('総攻撃参加者は全員キュー済みとして記録される',
    allOutSrc.includes('fightersToAct.forEach(f => { if (!queuedFighters.includes(f)) queuedFighters.push(f); });'));
  const chipSrc = battleUi.slice(battleUi.indexOf("chip.addEventListener('click'"),
    battleUi.indexOf("chip.addEventListener('click'") + 1400);
  check('敵対象チップは今の戦闘のものだけ効く',
    chipSrc.includes('battleState !== state'));
}

// ---- 6. 周BUの機械照合・ため・食中毒の回帰(文字列の存在) ----
{
  check('ため発動失敗でためが残る表示が残っている',
    battleCmd.includes('ためは のこっている'));
  check('食中毒ランダム化と例外の明示が残っている',
    battleUi.includes('isFoodPoisonBattleActive() && !opts.auto && !opts.foodPoisonExempt'));
  check('総攻撃参加条件(行動できない状態は参加させない)が残っている',
    battleCmd.includes('function canJoinAllOut')
    && battleCmd.includes('!f.chargingSkill && !f.bound'));
  const testCmd = (pkg.scripts && pkg.scripts.test) || '';
  const dirTest = (pkg.directories && pkg.directories.test) || '';
  check('package.json に本テストが登録されている',
    testCmd.includes('test_audit_cx_battle_commands3_1226.js')
    && dirTest.includes('test_audit_cx_battle_commands3_1226.js'));
}

console.log(`\ntest_audit_cx_battle_commands3_1226: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
