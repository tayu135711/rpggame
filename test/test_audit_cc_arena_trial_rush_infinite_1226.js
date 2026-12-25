// test_audit_cc_arena_trial_rush_infinite_1226.js — リリース前チェック周CC(2026/12/26)
// アリーナ・試練EX・ボスラッシュ・無限の島の進行/報酬/終了後復帰 2巡目:
//  1. ボスラッシュ勝利後の結果表示待ち中に挑戦が終わる/新しい挑戦が始まると、
//     旧挑戦の「次の戦い」出現・制覇トースト・島帰還・獲得一覧が
//     新しい場面へ漏れていた(周BBの無限の島・非制覇側だけ直っていた横展開漏れ)。
//  2. 無限の島も制覇側は同じ漏れがあり、制覇会話・島帰還・獲得一覧が
//     中断後の場面へ出ていた。
//  3. アリーナ節目報酬の控えが1件だけで、付与に失敗した節目の控えが
//     次の節目の受け取りで上書きされて消えていた(結果控え周BIの横展開漏れ)。
// 数値・判定の強さ・報酬量・解放条件・セーブ形式は変えない
// (控えは1件のとき従来形式のまま、複数件のときだけ配列にする)。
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
const islandStage = read('js/island-stage.ts');
const battleUi = read('js/battle-ui.ts');
const battleCommands = read('js/battle-commands.ts');
const config = read('js/config.ts');
const pkg = JSON.parse(read('package.json'));

let passed = 0;
let failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}${detail ? ` :: ${detail}` : ''}`); }
}
const slice = (src, from, to) => src.slice(src.indexOf(from), src.indexOf(to, src.indexOf(from)));

// ---- 1. ボスラッシュ: 結果表示待ち中の中断・新挑戦へ旧処理が漏れない(実コード) ----
function bossRushSandbox(run) {
  const code = slice(bossRush, '/** 挑戦を終えて島へ戻る', '/** 全滅時の締め');
  const events = { toasts: [], island: 0, loot: 0, spawn: [], scheduled: [], popupCb: null, endBattle: 0 };
  const sandbox = {
    console,
    bossRushRun: run,
    bossRushRunGen: 0,
    bossRushRecord: { bestStreak: 0, cleared: false, claimedMilestones: [], letterOwned: false, thanksSeen: false, gateNoticeSeen: false },
    BOSS_RUSH_TOTAL_FIGHTS: 20,
    window: {
      coins: 0,
      saveGame: () => true,
      updateCurrencyUI: () => {},
      discardStageRunLedger: () => {},
      finishStageRunLedger: () => ({}),
      showStageClearResultModal: () => { events.loot++; },
      scheduleHeldTimeout: (fn) => { events.scheduled.push(fn); return { cancel: () => {} }; },
      dialogueOpen: false,
    },
    bossRushGrantMilestone: () => 0,
    bossRushGrantClearRewards: () => true,
    saveBossRushRecord: () => {},
    updateBossRushIndicator: () => {},
    showToast: (t) => events.toasts.push(String(t)),
    showPostBattlePopups: (cb) => { events.popupCb = cb; },
    endBattle: () => { events.endBattle++; },
    openIslandOverlay: () => { events.island++; },
    spawnBossRushFight: (i) => events.spawn.push(i),
    setTimeout: (fn) => { events.scheduled.push(fn); return 0; },
  };
  sandbox.window.window = sandbox.window;
  vm.createContext(sandbox);
  vm.runInContext(transformSync('extract.ts', code).code, sandbox);
  return { sandbox, events };
}
{
  // 非制覇: 勝利→結果待ち中に中断→新しい挑戦が始まっている
  const { sandbox, events } = bossRushSandbox({ active: true, fightIndex: 0, wins: 0 });
  sandbox.onBossRushVictory({ bossRushFight: 1 });
  events.popupCb(); // 結果表示が終わり「次の戦い」の待ちが入る
  sandbox.finishBossRushRun('interrupt');
  sandbox.bossRushRun = { active: true, fightIndex: 0, wins: 0 }; // 新しい挑戦
  events.scheduled.splice(0).forEach((fn) => fn());
  check('旧挑戦の「次の戦い」が新しい挑戦へ出現しない',
    events.spawn.length === 0, JSON.stringify(events.spawn));
}
{
  // 制覇: 20戦目勝利→結果待ち中に中断(セーブ置き換え等)
  const { sandbox, events } = bossRushSandbox({ active: true, fightIndex: 19, wins: 19 });
  sandbox.onBossRushVictory({ bossRushFight: 20 });
  sandbox.finishBossRushRun('interrupt');
  const toastsBefore = events.toasts.length;
  events.popupCb();
  events.scheduled.splice(0).forEach((fn) => fn());
  check('中断後の旧制覇で島帰還・獲得一覧・制覇トーストが出ない',
    events.island === 0 && events.loot === 0
      && !events.toasts.slice(toastsBefore).some((t) => t.includes('制覇')),
    JSON.stringify({ island: events.island, loot: events.loot, toasts: events.toasts }));
  check('中断後でも戦闘終了の片付け自体は行う', events.endBattle === 1, String(events.endBattle));
}
{
  // 通常の制覇は従来どおり島帰還・獲得一覧まで進む(回帰)
  const { sandbox, events } = bossRushSandbox({ active: true, fightIndex: 19, wins: 19 });
  sandbox.onBossRushVictory({ bossRushFight: 20 });
  events.popupCb();
  events.scheduled.splice(0).forEach((fn) => fn());
  check('通常の制覇では島帰還と獲得一覧が出る',
    events.island === 1 && events.loot === 1, JSON.stringify(events));
}

// ---- 2. 無限の島: 制覇側も中断後の場面へ漏れない(実コード) ----
function infiniteSandbox(run) {
  const code = slice(infinite, '/** 挑戦を終える', '/** 全滅時の締め');
  const events = { toasts: [], island: 0, loot: 0, dialogue: 0, stairs: 0, popupCb: null, endBattle: 0 };
  const sandbox = {
    console,
    infiniteRun: run,
    infiniteRunGen: 0,
    infiniteRecord: { bestFloor: 30, checkpoint: 20, cleared: false, claimedMilestones: [], runSeedCounter: 1, noticeSeen: false, thanksSeen: false },
    INFINITE_TOTAL_FLOORS: 30,
    INFINITE_MILESTONES: { 10: { coins: 5000 }, 20: { coins: 8000 } },
    infiniteReturnGates: [],
    infiniteBossStairsPos: { x: 1, z: 2 },
    infiniteGateGuideNear: false,
    window: {
      discardStageRunLedger: () => {},
      finishStageRunLedger: () => ({}),
      showStageClearResultModal: () => { events.loot++; },
      scheduleHeldTimeout: (fn) => { fn(); return { cancel: () => {} }; },
      dialogueOpen: false,
    },
    infiniteGrantMilestone: () => ({ coins: 0 }),
    infiniteGrantClearRewards: () => true,
    saveInfiniteRecord: () => {},
    updateInfiniteIndicator: () => {},
    showToast: (t) => events.toasts.push(String(t)),
    showPostBattlePopups: (cb) => { events.popupCb = cb; },
    endBattle: () => { events.endBattle++; },
    showDialogue: (lines, cb) => { events.dialogue++; if (cb) cb(); },
    openIslandOverlay: () => { events.island++; },
    spawnBossGate: () => { events.stairs++; },
    showInfiniteClearLoot: () => { events.loot++; },
    setInfiniteGuide: () => {},
    setupInfiniteFloor: () => {},
    setTimeout: (fn) => { fn(); return 0; },
  };
  vm.createContext(sandbox);
  vm.runInContext(transformSync('extract.ts', code).code, sandbox);
  return { sandbox, events };
}
{
  const { sandbox, events } = infiniteSandbox({ active: true, floor: 30, runSeed: 1, startFloor: 20, bossDefeated: false });
  sandbox.onInfiniteBossVictory({});
  sandbox.finishInfiniteRun('interrupt');
  events.popupCb();
  check('中断後の旧制覇で制覇会話・島帰還・獲得一覧が出ない',
    events.dialogue === 0 && events.island === 0 && events.loot === 0,
    JSON.stringify(events));
}
{
  const { sandbox, events } = infiniteSandbox({ active: true, floor: 30, runSeed: 1, startFloor: 20, bossDefeated: false });
  sandbox.onInfiniteBossVictory({});
  events.popupCb();
  check('通常の制覇では会話・島帰還・獲得一覧が出る',
    events.dialogue === 1 && events.island === 1 && events.loot === 1,
    JSON.stringify(events));
}
{
  // 非制覇(10F): 中断後に下りの階段を出さない(周BBの回帰)
  const { sandbox, events } = infiniteSandbox({ active: true, floor: 10, runSeed: 1, startFloor: 1, bossDefeated: false });
  sandbox.onInfiniteBossVictory({});
  sandbox.finishInfiniteRun('interrupt');
  events.popupCb();
  check('中断後に下りの階段を出さない(周BB回帰)', events.stairs === 0, JSON.stringify(events));
}

// ---- 3. アリーナ節目報酬の控えは節目ごとに残る(実コード) ----
{
  const code = slice(hub, 'const ONLINE_ARENA_REWARD_PENDING_KEY', '/** 星5装備を1品付与する');
  const store = new Map();
  const sandbox = {
    console,
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(transformSync('extract.ts', code).code, sandbox);
  sandbox.onlineArenaRewardSetPending({ milestoneWins: 3, type: 'coins', coins: 300 });
  const rawOne = JSON.parse(store.get('kuutabi_arena_reward_pending_v1'));
  check('控えが1件のときは従来どおり単体形式', !Array.isArray(rawOne) && rawOne.milestoneWins === 3,
    JSON.stringify(rawOne));
  sandbox.onlineArenaRewardSetPending({ milestoneWins: 6, type: 'coins', coins: 500 });
  const list = typeof sandbox.onlineArenaRewardPendingList === 'function'
    ? sandbox.onlineArenaRewardPendingList() : [];
  check('付与失敗した節目の控えが次の節目で上書きされない',
    list.length === 2 && list[0].milestoneWins === 3 && list[1].milestoneWins === 6,
    JSON.stringify(list));
  sandbox.onlineArenaRewardSetPending(null, 6);
  const after = typeof sandbox.onlineArenaRewardPendingList === 'function'
    ? sandbox.onlineArenaRewardPendingList() : [];
  check('解決した節目の控えだけを取り除く',
    after.length === 1 && after[0].milestoneWins === 3, JSON.stringify(after));
  const process = slice(hub, 'function onlineProcessArenaRewardPending',
    'const onlineArenaClaiming');
  check('控えの処理は全節目分を回す', process.includes('onlineArenaRewardPendingList()'));
}

// ---- 4. 回帰: 試練EX・菌王・逃走/捕獲・名前漏れ ----
check('試練は9件・7クリアでステージ11解放',
  (config.match(/baseStage:/g) || []).length >= 9
    && config.includes('EX_STAGES_NEEDED_FOR_STAGE11 = 7'));
check('未解放の試練タイル・詳細は名前を伏せる',
  islandStage.includes("st.unlocked ? ex.name : '？？？'")
    && islandStage.includes('st.unlocked ? ex.name : `試練${exIdx + 1}`'));
check('未解放の試練は入場を受け付けない(周Y回帰)',
  stage10.includes('if (!exStageState[exIdx]?.unlocked) return;'));
check('菌王数値PR #758を戻していない(bossHp 0.945・覚醒70%・必殺2.0)',
  config.includes('bossHp: 0.945') && config.includes('reviveHpPct: 0.7')
    && config.includes('if (stageNo === 17) return 2.0'));
check('ボスラッシュ菌王は出身ステージ17で必殺2.0を引き継ぐ',
  bossRush.includes('originStage: 17') && bossRush.includes('currentStageNo = entry.originStage'));
check('無限の島ボスは捕獲不可・逃走不可(ボス判定)',
  infinite.includes('uncatchable: true')
    && battleCommands.includes('captureBlocked = captureBlocked || !!(e as any).isInfiniteBoss')
    && battleUi.includes('en.isBoss || en.isCoopBattle'));
check('ボスラッシュは捕獲不可・逃走不可',
  battleCommands.includes('captureBlocked = captureBlocked || !!(e as any).isBossRush')
    && battleUi.includes('en.isBossRush || en.isEventBattle'));
check('無限の島制覇報酬は初回だけ(深海の記念碑＋しんかいのくつ)',
  infinite.includes("if (firstClear) {")
    && infinite.includes("grantDecorationItem('abyssmonument', 1)")
    && infinite.includes("createEffectEquipItem('abyssShoes')"));
check('package.json に周CCテストが登録されている',
  pkg.scripts['test:audit-cc'] === 'node test/test_audit_cc_arena_trial_rush_infinite_1226.js'
    && pkg.scripts.test.includes('test_audit_cc_arena_trial_rush_infinite_1226.js'));

console.log(`\n周CC: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
