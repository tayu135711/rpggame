/*
  周CM(2026/12/26): イベント101〜105の中断・再開・二重付与・終了後復帰 2巡目
  ・フィナーレ完了コールバックが二度呼ばれても報酬・クリア回数・nextが1回だけ
    (修正前: 101/102/105は報酬が二重付与、103/104はクリア処理が二重実行)
  ・102/104の開始会話中に場面が片付けられたら、会話完了でラッシュ/計測を
    次の場面で始めない(103の周BGガードの横展開。currentStageNoは島帰還後も
    残るため、片付けで0に戻る lateStageMechanicNo で判定する)
  ・103屋台の開始/開店会話も同じ判定にそろえる
  ・初回出発の見送り会話中に出発ボタンを連打しても、胃袋消費・出発が
    二重に走らない(出発確定ガード)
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
const islandStage = read('js/island-stage.ts');

function makeFinaleCtx() {
  const compost = { berries: 0, nuts: 0, growth: 0 };
  const state = { dialogueCb: null, next: 0 };
  const win = {
    coins: 0,
    getCompostSaveState: () => compost,
    restoreCompostSaveState: (s) => Object.assign(compost, s),
    updateCurrencyUI() {}, showToast() {}, saveGame() {},
    STORY: { stage101FinalVictory: ['x'], stage102FinalVictory: ['x'], stage103FinalVictory: ['x'], stage104FinalVictory: ['x'], stage105FinalVictory: ['x'] },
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
    openedChestIds: new Set(), pendingRecruits: [], pendingDexNewRegistrations: [], currentStageNo: 101,
    ship101Run: { active: true, defeats: 0, damageTaken: 0, chestOpened: true },
  };
  win.window = win;
  ctx.saveGame = () => {};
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
  ctx.showDialogueOnce = win.showDialogueOnce;
  ctx.STORY = win.STORY;
  win.grantRecruitByName = ctx.grantRecruitByName;
  win.grantEventWreckClearRewards = ctx.grantEventWreckClearRewards;
  win.grantEventWarehouseClearRewards = ctx.grantEventWarehouseClearRewards;
  win.grantEventFishGrudgeClearRewards = ctx.grantEventFishGrudgeClearRewards;
  ctx.grantShip101RankRewards = () => [];
  return { ctx, win, state };
}

console.log('\n[フィナーレ完了コールバック二重呼び出しで二重付与しない]');
for (const [stageNo, fn, clearsKey] of [
  [101, 'runEventWreckFinale', 'wreckClears'],
  [102, 'runEventWarehouseFinale', 'warehouseClears'],
  [103, 'runEventMarketFinale', 'marketClears'],
  [104, 'runEventSpaceStationFinale', 'stationClears'],
  [105, 'runEventFishGrudgeFinale', 'fishGrudgeClears'],
]) {
  const { ctx, win, state } = makeFinaleCtx();
  ctx.currentStageNo = stageNo;
  ctx[fn](() => { state.next++; });
  const coinsBeforeCb = win.coins;
  state.dialogueCb();
  const coinsOnce = win.coins;
  state.dialogueCb();
  check(`${stageNo}: 完了を2回呼んでもクリア回数1・報酬1回分・next1回`,
    ctx.eventGardenProgress[clearsKey] === 1 && win.coins === coinsOnce && state.next === 1,
    `clears=${ctx.eventGardenProgress[clearsKey]} coins ${coinsBeforeCb}->${coinsOnce}->${win.coins} next=${state.next}`);
}

console.log('\n[開始会話中に場面が片付けられたら次の場面で始めない]');
{
  // 102: 片付け済み(lateStageMechanicNo=0)で会話が終わってもラッシュ開始しない
  const state = { cb: null };
  const ctx = {
    console,
    window: { showDialogue: (lines, cb) => { state.cb = cb; }, showToast() {} },
    warehouse102Rush: { state: 'idle', timeLeft: 0, spawnTimer: 0, lastGuideSecond: -1 },
    warehouse102BellInteract: null,
    lateStageMechanicNo: 0, currentStageNo: 102,
    WAREHOUSE102_RUSH_DURATION: 180, WAREHOUSE102_RUSH_SPAWN_INTERVAL: 3.8,
    spawnWarehouse102RushCargo() {}, refreshWarehouse102RushGuide() {}, warehouse102Sfx() {},
  };
  vm.createContext(ctx);
  vm.runInContext(strip(sliceFn(maze, 'startWarehouse102Rush'), 'js/maze-stage14-16.ts'), ctx);
  ctx.startWarehouse102Rush();
  state.cb();
  check('102: 片付け後の会話完了でラッシュが始まらない', ctx.warehouse102Rush.state === 'idle');
  ctx.lateStageMechanicNo = 102;
  ctx.startWarehouse102Rush();
  state.cb();
  check('102: 102にいる間の会話完了では通常どおり始まる', ctx.warehouse102Rush.state === 'running');
}
{
  const state = { cb: null };
  const ctx = {
    console,
    window: { showDialogue: (lines, cb) => { state.cb = cb; } },
    station104Run: { state: 'idle', timeLeft: 0, elapsed: 0, attempts: 0, lastGuideSecond: -1, goal: 3 },
    station104ConsoleInteract: null,
    lateStageMechanicNo: 0, currentStageNo: 104,
    STATION104_CAPSULE_TIME: 180,
    refreshStation104Guide() {}, station104Sfx() {},
  };
  vm.createContext(ctx);
  vm.runInContext(strip(sliceFn(maze, 'startStation104Run'), 'js/maze-stage14-16.ts'), ctx);
  ctx.startStation104Run();
  state.cb();
  check('104: 片付け後の会話完了で計測が始まらない', ctx.station104Run.state === 'idle' && ctx.station104Run.attempts === 0);
  ctx.lateStageMechanicNo = 104;
  ctx.startStation104Run();
  state.cb();
  check('104: 104にいる間の会話完了では通常どおり始まる', ctx.station104Run.state === 'running');
}
{
  const state = { cb: null, began: 0, opened: 0 };
  const ctx = {
    console,
    window: { showDialogue: (lines, cb) => { state.cb = cb; } },
    market103Rush: { state: 'idle' },
    lateStageMechanicNo: 0, currentStageNo: 103,
    beginMarket103Rush: () => { state.began++; },
    openMarketStallModal: () => { state.opened++; },
  };
  vm.createContext(ctx);
  vm.runInContext(strip(
    sliceFn(maze, 'openMarket103RushIntro') + sliceFn(maze, 'openMarketStallIntro'),
    'js/maze-stage14-16.ts'), ctx);
  ctx.openMarket103RushIntro();
  state.cb();
  ctx.openMarketStallIntro();
  state.cb();
  check('103: 片付け後の会話完了でラッシュ開始・開店しない(島帰還後もcurrentStageNoは103のまま)',
    state.began === 0 && state.opened === 0);
  ctx.lateStageMechanicNo = 103;
  ctx.openMarket103RushIntro();
  state.cb();
  ctx.openMarketStallIntro();
  state.cb();
  check('103: 103にいる間の会話完了では通常どおり始まる・開く', state.began === 1 && state.opened === 1);
}

console.log('\n[出発確定ガード(見送り会話中の連打で胃袋・出発を二重にしない)]');
check('出発ハンドラーは確定済みなら即戻る',
  /btnDepart\.addEventListener\('click', \(\) => \{\s*\n(?:.*\n)*?\s*if \(stageDepartureLaunchInProgress\) return;/.test(islandStage.slice(islandStage.indexOf("btnDepart.addEventListener"))));
check('胃袋消費(commitStageEntryDeparture)の前に確定印を立てる',
  (islandStage.match(/stageDepartureLaunchInProgress = true;/g) || []).length >= 2);
check('ステージ選択を開き直したら確定印を解く(次の出発を塞がない)',
  sliceFn(islandStage, 'openStageSelectScreen').includes('stageDepartureLaunchInProgress = false;'));

console.log(`\n周CM イベント中断2巡目テスト結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
