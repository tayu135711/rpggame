/*
  周BC(2026/12/25): イベント101〜105の中断・再開・二重付与・終了後復帰
  ・103/104フィナーレ会話中の再読み込みで「精」の加入が保存されること
    (修正前: クリア回数・初回報酬だけ保存され、精は消えていた)
  ・勝利確定後/会話中のリタイアを受け付けないこと
    (修正前: 103/104で精が永久消失、101/102/105でリタイア後に報酬が付いた)
  ・101/102/105は会話→報酬の順のまま(意図的設計の可能性があるためそろえない)
  ・102仕分けモーダルを開いたまま場面片付けしたら会話ロックが残らないこと
  ・未解放イベントの名前・目的・ボス名が選択画面/詳細に漏れないこと(回帰)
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
const eventSrc = read('js/event-stage.ts');
const maze = read('js/maze-stage14-16.ts');
const battleUi = read('js/battle-ui.ts');
const islandStage = read('js/island-stage.ts');

function makeFinaleCtx() {
  const compost = { berries: 0, nuts: 0, growth: 0 };
  const state = { saves: [], dialogueCb: null, next: 0 };
  const win = {
    coins: 0,
    getCompostSaveState: () => compost,
    restoreCompostSaveState: (s) => Object.assign(compost, s),
    updateCurrencyUI() {}, showToast() {},
    STORY: { stage101FinalVictory: ['x'], stage102FinalVictory: ['x'], stage103FinalVictory: ['x'], stage104FinalVictory: ['x'], stage105FinalVictory: ['x'] },
    // 会話表示中で止める(完了コールバックは保持だけ)
    showDialogueOnce: (key, lines, cb) => { state.dialogueCb = cb; },
  };
  const ctx = {
    console,
    eventGardenProgress: {
      wreckClears: 0, claimedWreckMilestones: [], warehouseClears: 0, claimedWarehouseMilestones: [],
      marketClears: 0, claimedMarketMilestones: [], stationClears: 0, claimedStationMilestones: [],
      fishGrudgeClears: 0, claimedFishGrudgeMilestones: [], travelerCharmGranted: false,
    },
    window: win,
    ENEMY_TYPES: ['ブルーチーズの精', '梅干しの精', 'マカロンの精', 'シャーベットの精']
      .map((name, i) => ({ name, color: i, baseHp: 100, element: 'sweet' })),
    openedChestIds: new Set(), pendingRecruits: [], pendingDexNewRegistrations: [], currentStageNo: 103,
    ship101Run: { active: false, defeats: 0, damageTaken: 0, chestOpened: false },
  };
  win.window = win;
  ctx.saveGame = () => {
    state.saves.push({
      clears: { ...ctx.eventGardenProgress }, coins: win.coins,
      pending: ctx.pendingRecruits.map((r) => r.fighter.name),
      markers: [...ctx.openedChestIds],
    });
  };
  win.saveGame = ctx.saveGame;
  vm.createContext(ctx);
  vm.runInContext(strip(
    sliceFn(eventSrc, 'scaleCoinForEvent') + sliceFn(eventSrc, 'grantEventChapterRewards')
    + sliceFn(eventSrc, 'grantEventWreckClearRewards') + sliceFn(eventSrc, 'grantEventWarehouseClearRewards')
    + sliceFn(eventSrc, 'grantEventMarketClearRewards') + sliceFn(eventSrc, 'grantEventStationClearRewards')
    + sliceFn(eventSrc, 'grantEventFishGrudgeClearRewards')
    + sliceFn(eventSrc, 'runEventMarketFinale') + sliceFn(eventSrc, 'runEventSpaceStationFinale'),
    'js/event-stage.ts'), ctx);
  vm.runInContext(strip(
    sliceFn(maze, 'grantRecruitByName')
    + sliceFn(maze, 'runEventWarehouseFinale') + sliceFn(maze, 'runEventWreckFinale')
    + sliceFn(maze, 'runEventFishGrudgeFinale'),
    'js/maze-stage14-16.ts'), ctx);
  // 101/102/105のフィナーレは素のグローバル(showDialogueOnce/STORY)を見る
  ctx.showDialogueOnce = win.showDialogueOnce;
  ctx.STORY = win.STORY;
  win.grantRecruitByName = ctx.grantRecruitByName;
  win.grantEventWreckClearRewards = ctx.grantEventWreckClearRewards;
  win.grantEventWarehouseClearRewards = ctx.grantEventWarehouseClearRewards;
  win.grantEventFishGrudgeClearRewards = ctx.grantEventFishGrudgeClearRewards;
  // 101のランク報酬は本テストの対象外(航行を数えていない扱い)
  ctx.grantShip101RankRewards = () => [];
  return { ctx, win, state };
}

console.log('\n[103/104: フィナーレ会話中に再読み込みしても精が残る]');
for (const [stageNo, fn, clearsKey, sprite, marker, coins] of [
  [103, 'runEventMarketFinale', 'marketClears', 'マカロンの精', 'event-market-macaron-joined', 2100],
  [104, 'runEventSpaceStationFinale', 'stationClears', 'シャーベットの精', 'event-station-sherbet-joined', 2400],
]) {
  const { ctx, state } = makeFinaleCtx();
  ctx.currentStageNo = stageNo;
  ctx[fn](() => { state.next++; });
  const last = state.saves[state.saves.length - 1];
  check(`${stageNo}: 会話中の最後のセーブにクリア回数・初回報酬・精の保留・加入記録がそろっている`,
    last.clears[clearsKey] === 1 && last.coins === coins
    && last.pending.includes(sprite) && last.markers.includes(marker),
    JSON.stringify(last));
  check(`${stageNo}: 会話が終わるまでクリア処理(next)は走らない`, state.next === 0);
  state.dialogueCb();
  check(`${stageNo}: 会話完了でクリア処理が1回だけ走る`, state.next === 1);
}

console.log('\n[101/102/105: 会話→報酬の順は変えていない(中断では何も付かない)]');
for (const [stageNo, fn, clearsKey, sprite] of [
  [101, 'runEventWreckFinale', 'wreckClears', 'ブルーチーズの精'],
  [102, 'runEventWarehouseFinale', 'warehouseClears', '梅干しの精'],
  [105, 'runEventFishGrudgeFinale', 'fishGrudgeClears', null],
]) {
  const { ctx, win, state } = makeFinaleCtx();
  ctx.currentStageNo = stageNo;
  ctx[fn](() => { state.next++; });
  check(`${stageNo}: 会話中は報酬・クリア回数・加入がまだ付かない`,
    win.coins === 0 && ctx.eventGardenProgress[clearsKey] === 0 && ctx.pendingRecruits.length === 0 && state.next === 0);
  state.dialogueCb();
  const last = state.saves[state.saves.length - 1];
  check(`${stageNo}: 会話完了で報酬とクリア回数が1回だけ付く`,
    win.coins > 0 && ctx.eventGardenProgress[clearsKey] === 1 && state.next === 1);
  if (sprite) {
    check(`${stageNo}: 精の保留と加入記録が同じセーブに入っている`,
      last.pending.includes(sprite) && last.markers.length === 1, JSON.stringify(last));
  }
}

console.log('\n[リタイア: 勝利確定後・会話中は受け付けない]');
{
  const ctx = { window: {}, battleState: { enemies: [{ alive: true }] } };
  vm.createContext(ctx);
  vm.runInContext(strip(sliceFn(battleUi, 'battleRetireBlockedByDecidedOutcome'), 'js/battle-ui.ts'), ctx);
  check('戦闘中(敵が残っている・会話なし)はリタイアできる',
    ctx.battleRetireBlockedByDecidedOutcome('normal') === false);
  ctx.window.dialogueOpen = true;
  check('会話表示中はリタイアできない', ctx.battleRetireBlockedByDecidedOutcome('normal') === true);
  ctx.window.dialogueOpen = false;
  ctx.battleState = { enemies: [] };
  check('敵が全員いなくなった後(勝利確定後)はリタイアできない',
    ctx.battleRetireBlockedByDecidedOutcome('normal') === true);
  check('協力は離脱の仕組みが別のため対象外',
    ctx.battleRetireBlockedByDecidedOutcome('coop') === false);
  const req = sliceFn(battleUi, 'requestBattleRetire');
  const exe = sliceFn(battleUi, 'executeBattleRetire');
  check('request/execute の両方でガードを確認する(確認表示中の決着にも効く)',
    req.includes('battleRetireBlockedByDecidedOutcome') && exe.includes('battleRetireBlockedByDecidedOutcome'));
}

console.log('\n[102: 仕分けモーダルを開いたまま場面片付け]');
{
  const modal = { style: { display: 'flex' } };
  const ctx = {
    window: {}, dialogueOpen: true,
    document: { getElementById: (id) => (id === 'shrine-quiz-modal' ? modal : null) },
    warehouse102Belts: [1], warehouse102CargoList: [1], warehouse102SortChoiceOpen: true,
    warehouse102BellInteract: {},
    freshWarehouse102Rush: () => ({ state: 'idle' }),
  };
  vm.createContext(ctx);
  vm.runInContext(strip(sliceFn(maze, 'clearWarehouse102Belts'), 'js/maze-stage14-16.ts'), ctx);
  ctx.clearWarehouse102Belts();
  check('モーダルが閉じ、会話ロックが解け、ラッシュ状態が初期化される',
    modal.style.display === 'none' && ctx.dialogueOpen === false
    && ctx.window.dialogueOpen === false && ctx.warehouse102Rush.state === 'idle'
    && ctx.warehouse102SortChoiceOpen === false);
}

console.log('\n[回帰: 未解放漏れ・ラッシュ二重付与ガード]');
check('未解放カードは？？？と解放条件だけ(実名・目的文を出さない)',
  islandStage.includes("card.innerHTML = `<div class=\"stage-item-check\">🔒</div><div class=\"stage-item-text\">？？？</div>"));
check('未解放詳細の説明は解放条件だけ(ボス名を含む紹介文を出さない)',
  islandStage.includes("setText('stage-detail-desc', unlocked"));
check('未解放ではボス名札を出さない',
  islandStage.includes('renderStagePreviewBossPlate(stageNo, unlocked && stageNo !== 106)'));
for (const fn of ['finishWarehouse102Rush', 'finishMarket103Rush', 'finishStation104Run']) {
  check(`${fn} は running のときだけ報酬を払う(二重付与なし)`,
    sliceFn(maze, fn).includes("state !== 'running'"));
}
check('104カプセルは taken ガードで二重に開けられない',
  sliceFn(maze, 'collectStation104Capsule').includes('if (cap.taken) return;'));
check('102仕分けは opened ガードで二重判定しない',
  sliceFn(maze, 'resolveWarehouse102Sort').includes('if (cargo.opened) return;'));
check('103品物渡しは phase ガードで二重に渡せない',
  sliceFn(maze, 'serveMarket103Item').includes("rush.phase !== 'choice'"));

console.log(`\n周BC イベント中断テスト結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
