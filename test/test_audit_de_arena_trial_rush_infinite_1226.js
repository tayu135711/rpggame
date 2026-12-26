// test_audit_de_arena_trial_rush_infinite_1226.js — リリース前チェック周DE(2026/12/26)
// アリーナ・試練EX・ボスラッシュ・無限の島の状態遷移 3巡目+セーブ置き換え境界:
//  1. アリーナ勝敗確定後の結果表示待ち(送信+900/1200ms)中にセーブが
//     置き換わると、旧試合の結果画面・島再表示・戦闘前HP復元が
//     置き換え後の冒険へ漏れていた(周CC世代ガードの横展開漏れ。
//     結果控え・節目控えの行列自体は既知の判断待ちのため触らない)。
//  2. 試練EX勝利後の祭壇自動帰還タイマーと帰還保留(exBossReturnPending)が
//     置き換え後も残り、置き換え後の冒険を祭壇へ飛ばしたり、
//     次のEX勝利を保留扱いで止めたりしていた。
//  3. ボスラッシュ/無限の島の島シーン(連絡・感謝)会話中に置き換わると、
//     会話完了処理が置き換え後の記録へ既読・手紙取得を書き、
//     島を開き直していた。
//  4. 無限の島のチェックポイント開始は旧記録の階層をそのまま受け付け、
//     置き換え後の記録で未到達の階層から始められた。
// 数値・判定の強さ・報酬量・解放条件・セーブ形式は変えない。
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const hub = read('js/online-hub.ts');
const bossRush = read('js/boss-rush.ts');
const infinite = read('js/infinite-island.ts');
const stage10 = read('js/maze-stage10.ts');
const saveTs = read('js/save.ts');
const config = read('js/config.ts');
const pkg = JSON.parse(read('package.json'));

let passed = 0;
let failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}${detail ? ` :: ${detail}` : ''}`); }
}
const slice = (src, from, to) => src.slice(src.indexOf(from), src.indexOf(to, src.indexOf(from)));
const runCode = (sandbox, code) => {
  vm.createContext(sandbox);
  vm.runInContext(transformSync('extract.ts', code).code, sandbox);
  return sandbox;
};

// ---- 1. アリーナ: 結果表示待ち中の置き換えへ旧結果が漏れない(実コード) ----
async function arenaSandbox() {
  const events = { endBattle: 0, island: 0, result: [], restore: 0, scheduled: [] };
  const sandbox = {
    console,
    onlineArenaResultDecided: false,
    onlineArenaMatchId: 'm1',
    onlineArenaOpponent: { matchId: 'm1', opponentName: '相手', members: [] },
    onlineArenaPreBattle: [{ fighter: { hp: 1, mp: 1, maxHp: 10, maxMp: 10 }, hp: 10, mp: 10 }],
    onlineArenaVsSummaryCache: {},
    onlineArenaViewSeq: 0,
    onlineArenaEl: { hidden: false },
    onlineReportArenaResult: async () => ({ ok: true, rewardCoins: 100, wins: 1, losses: 0 }),
    onlineRestoreArenaPreBattle: () => { events.restore++; },
    onlineShowArenaResult: (r) => events.result.push(r),
    window: {
      scheduleHeldTimeout: (fn) => { events.scheduled.push(fn); return { cancel: () => {} }; },
      showPostBattlePopups: (cb) => cb(),
      endBattle: () => { events.endBattle++; },
      openIslandOverlay: () => { events.island++; },
      arenaBattleFighters: [{}],
    },
  };
  sandbox.window.window = sandbox.window;
  const code = slice(hub, 'function onlineCloseArena', '/** 対戦系が未解放')
    + slice(hub, '(window as any).isArenaResultDecided', '/** バッジ(未読・未受取)');
  // 置き換え境界の畳み入口(未実装なら空)
  const resetCode = hub.includes('function resetArenaStateForSaveRestore')
    ? slice(hub, '// 周DE: アリーナ試合の世代', '(window as any).resetArenaStateForSaveRestore')
    : '';
  runCode(sandbox, code + resetCode);
  return { sandbox, events };
}
async function arenaTests() {
{
  const { sandbox, events } = await arenaSandbox();
  check('アリーナ置き換え畳み入口がある', typeof sandbox.resetArenaStateForSaveRestore === 'function');
  sandbox.window.onArenaBattleVictory({});
  await new Promise((r) => setImmediate(r));
  if (typeof sandbox.resetArenaStateForSaveRestore === 'function') {
    sandbox.resetArenaStateForSaveRestore();
  }
  events.scheduled.splice(0).forEach((fn) => fn());
  check('置き換え後の旧アリーナ結果画面・島再表示・HP復元が出ない',
    events.result.length === 0 && events.island === 0 && events.restore === 0 && events.endBattle === 0,
    JSON.stringify(events));
  check('畳みで試合・相手・確定フラグ・編成差し替えが消える',
    sandbox.onlineArenaMatchId === null && sandbox.onlineArenaOpponent === null
      && sandbox.onlineArenaResultDecided === false && sandbox.window.arenaBattleFighters === null
      && sandbox.onlineArenaEl.hidden === true,
    JSON.stringify({ m: sandbox.onlineArenaMatchId, d: sandbox.onlineArenaResultDecided }));
}
{
  const { sandbox, events } = await arenaSandbox();
  sandbox.window.onArenaBattleDefeat();
  await new Promise((r) => setImmediate(r));
  events.scheduled.splice(0).forEach((fn) => fn());
  check('通常の敗北では結果画面と島再表示が出る(回帰)',
    events.result.length === 1 && events.island === 1 && events.restore === 1,
    JSON.stringify(events));
}

}
// ---- 2. 試練EX: 祭壇帰還タイマー・帰還保留が置き換え後へ残らない(実コード) ----
function exSandbox() {
  const events = { altar: 0, toasts: [], scheduled: [] };
  const sandbox = {
    console,
    altarReturnTimeoutId: null,
    altarReturnTimer: null,
    currentMapMode: 'bossArena',
    currentStageNo: 10,
    schedulePortraitHeldTimeout: (fn) => {
      const entry = { fn, cancelled: false };
      events.scheduled.push(entry);
      return { cancel: () => { entry.cancelled = true; } };
    },
    altarReturnHeld: () => false,
    hasUnopenedBossRewardChest: () => false,
    setupStage10: () => { events.altar++; },
    showToast: (t) => events.toasts.push(String(t)),
    setTimeout: () => 1,
    clearTimeout: () => {},
    window: { exBossReturnPending: true },
  };
  sandbox.window.window = sandbox.window;
  const code = slice(stage10, 'function cancelAltarReturnTimer', '// 周DE: 試練EXの世代')
    + slice(stage10, 'function scheduleAltarReturn', '/**\n * EXボスを倒す');
  const resetCode = stage10.includes('function resetExTrialStateForSaveRestore')
    ? slice(stage10, '// 周DE: 試練EXの世代', '(window as any).resetExTrialStateForSaveRestore')
    : '';
  runCode(sandbox, code + resetCode);
  return { sandbox, events };
}
{
  const { sandbox, events } = exSandbox();
  check('試練EX置き換え畳み入口がある', typeof sandbox.resetExTrialStateForSaveRestore === 'function');
  sandbox.scheduleAltarReturn(1200);
  if (typeof sandbox.resetExTrialStateForSaveRestore === 'function') {
    sandbox.resetExTrialStateForSaveRestore();
  }
  events.scheduled.forEach((e) => { if (!e.cancelled) e.fn(); });
  check('置き換え後に旧試練の祭壇帰還が発火しない', events.altar === 0, JSON.stringify(events));
  check('帰還保留が消える(次のEX勝利を止めない)',
    sandbox.window.exBossReturnPending === false);
}
{
  const { sandbox, events } = exSandbox();
  sandbox.scheduleAltarReturn(1200);
  events.scheduled.forEach((e) => { if (!e.cancelled) e.fn(); });
  check('通常の祭壇帰還は発火する(回帰)', events.altar === 1, JSON.stringify(events));
}

// ---- 3. 島シーン会話完了が置き換え後の記録へ書かない(実コード) ----
{
  const events = { toasts: [], reopen: 0, dialogueCb: null };
  const sandbox = {
    console,
    bossRushRecord: { bestStreak: 20, cleared: true, claimedMilestones: [], letterOwned: false, thanksSeen: false, gateNoticeSeen: true },
    bossRushScenePending: false,
    bossRushRunGen: 0,
    isBossRushUnlocked: () => true,
    saveBossRushRecord: () => {},
    showDialogue: (lines, cb) => { events.dialogueCb = cb; },
    showToast: (t) => events.toasts.push(String(t)),
  };
  runCode(sandbox, slice(bossRush, 'function maybeBossRushIslandScene', '/** だいじなもの'));
  sandbox.maybeBossRushIslandScene(() => { events.reopen++; });
  // 置き換え: 記録が別冒険のものになり世代が進む(restoreBossRushSaveState 相当)
  sandbox.bossRushRecord = { bestStreak: 0, cleared: false, claimedMilestones: [], letterOwned: false, thanksSeen: false, gateNoticeSeen: false };
  sandbox.bossRushRunGen++;
  sandbox.bossRushScenePending = false;
  events.dialogueCb();
  check('置き換え後のボスラッシュ記録へ感謝既読・手紙を書かない',
    sandbox.bossRushRecord.thanksSeen === false && sandbox.bossRushRecord.letterOwned === false
      && events.reopen === 0 && !events.toasts.some((t) => t.includes('手紙')),
    JSON.stringify({ rec: sandbox.bossRushRecord, events }));
}
{
  const events = { reopen: 0, dialogueCb: null };
  const sandbox = {
    console,
    infiniteRecord: { bestFloor: 30, checkpoint: 20, cleared: true, claimedMilestones: [], runSeedCounter: 1, noticeSeen: true, thanksSeen: false },
    infiniteScenePending: false,
    infiniteRunGen: 0,
    isInfiniteIslandUnlocked: () => true,
    saveInfiniteRecord: () => {},
    showDialogue: (lines, cb) => { events.dialogueCb = cb; },
  };
  runCode(sandbox, slice(infinite, 'function maybeInfiniteIslandScene', '/** 図鑑に出す'));
  sandbox.maybeInfiniteIslandScene(() => { events.reopen++; });
  sandbox.infiniteRecord = { bestFloor: 0, checkpoint: 0, cleared: false, claimedMilestones: [], runSeedCounter: 0, noticeSeen: false, thanksSeen: false };
  sandbox.infiniteRunGen++;
  sandbox.infiniteScenePending = false;
  events.dialogueCb();
  check('置き換え後の無限の島記録へ感謝既読を書かない',
    sandbox.infiniteRecord.thanksSeen === false && events.reopen === 0,
    JSON.stringify({ rec: sandbox.infiniteRecord, events }));
}
{
  // 通常完了は既読+開き直し(回帰)
  const events = { reopen: 0, dialogueCb: null };
  const sandbox = {
    console,
    infiniteRecord: { bestFloor: 30, checkpoint: 20, cleared: true, claimedMilestones: [], runSeedCounter: 1, noticeSeen: true, thanksSeen: false },
    infiniteScenePending: false,
    infiniteRunGen: 0,
    isInfiniteIslandUnlocked: () => true,
    saveInfiniteRecord: () => {},
    showDialogue: (lines, cb) => { events.dialogueCb = cb; },
  };
  runCode(sandbox, slice(infinite, 'function maybeInfiniteIslandScene', '/** 図鑑に出す'));
  sandbox.maybeInfiniteIslandScene(() => { events.reopen++; });
  events.dialogueCb();
  check('通常の感謝シーン完了では既読になり島を開き直す(回帰)',
    sandbox.infiniteRecord.thanksSeen === true && events.reopen === 1);
}

// ---- 4. 無限の島チェックポイントは現記録の到達分まで(実コード) ----
function infiniteBeginSandbox(checkpoint) {
  const sandbox = {
    console,
    infiniteRecord: { bestFloor: 0, checkpoint, cleared: false, claimedMilestones: [], runSeedCounter: 0, noticeSeen: true, thanksSeen: false },
    infiniteRun: { active: false, floor: 1, runSeed: 0, startFloor: 1, bossDefeated: false },
    infiniteRunGen: 0,
    INFINITE_CHECKPOINT_FLOORS: [10, 20],
    openedChestIds: new Set(),
    captureUsesLeft: 0,
    isInfiniteIslandUnlocked: () => true,
    setRaftVisual: () => {},
    saveInfiniteRecord: () => {},
    closeIslandOverlay: () => {},
    showToast: () => {},
    setupInfiniteFloor: () => {},
    window: { MAX_CAPTURE_USES: 3 },
  };
  runCode(sandbox, slice(infinite, 'function beginInfiniteIslandRun', '/** 節目報酬の付与'));
  return sandbox;
}
{
  const s = infiniteBeginSandbox(0);
  s.beginInfiniteIslandRun(20);
  check('未到達チェックポイント(20F)からは始められない', s.infiniteRun.floor === 1,
    JSON.stringify(s.infiniteRun));
  const s2 = infiniteBeginSandbox(20);
  s2.beginInfiniteIslandRun(20);
  check('到達済みチェックポイント(20F)からは再開できる(回帰)', s2.infiniteRun.floor === 20,
    JSON.stringify(s2.infiniteRun));
}

// ---- 5. 配線・回帰 ----
check('置き換え境界でアリーナ・試練EXの畳みを通す',
  saveTs.includes('resetArenaStateForSaveRestore')
    && saveTs.includes('resetExTrialStateForSaveRestore'));
check('結果控え・節目控えの行列は触らない(判断待ちの現状維持)',
  hub.includes("ONLINE_ARENA_RESULT_PENDING_KEY = 'kuutabi_arena_result_pending_v1'")
    && hub.includes("ONLINE_ARENA_REWARD_PENDING_KEY = 'kuutabi_arena_reward_pending_v1'"));
check('試練は9件・7クリアでステージ11解放',
  (config.match(/baseStage:/g) || []).length >= 9
    && config.includes('EX_STAGES_NEEDED_FOR_STAGE11 = 7'));
check('菌王数値PR #758を戻していない(bossHp 0.945・覚醒70%・必殺2.0)',
  config.includes('bossHp: 0.945') && config.includes('reviveHpPct: 0.7')
    && config.includes('if (stageNo === 17) return 2.0'));
check('package.json に周DEテストが登録されている',
  pkg.scripts['test:audit-de'] === 'node test/test_audit_de_arena_trial_rush_infinite_1226.js'
    && pkg.scripts.test.includes('test_audit_de_arena_trial_rush_infinite_1226.js'));

arenaTests().then(() => {
  console.log(`\n周DE: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
});
