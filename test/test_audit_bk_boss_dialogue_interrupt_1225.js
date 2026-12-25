/*
  周BK(2026/12/25): ボス戦前後会話・登場演出・撃破後の中断と終了後復帰
  ・勝利会話→倒れる演出→フィナーレの途中で再読み込み/離脱しても、
    クリア記録・次ステージ解放・初回報酬・加入が保存済みであること
    (修正前: 経験値・コイン・撃破記録だけ離脱時オートセーブに残り、
     クリアと加入が消えたまま再戦になり、報酬が二重に増えていた)
  ・表示(バナー・ダイヤ案内・宝箱)は従来どおり会話のあとに1回だけ
  ・ボス登場演出(登場→叫び→会話→登場カード→ほえ)中のリタイア不可と、
    戦闘終了時のカード/常駐表示/予約の片付け
  ・再戦は短い2行だけ(通常・隠し・EX)、未解放漏れと reduced-motion の回帰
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
const battleCommands = read('js/battle-commands.ts');
const battleUi = read('js/battle-ui.ts');
const story = read('js/story.ts');

function makeVictoryCtx(stageNo, opts = {}) {
  const state = { saves: [], timers: [], dialogueCb: null, popups: 0, chests: 0, toasts: [], banners: 0, bgms: [] };
  const fighters = [{ hp: 10, exp: 0 }, { hp: 10, exp: 0 }];
  const win = {
    diamonds: 0, stageProofs: 0, coins: 100, storyFlags: {},
    STAGES: [{ no: stageNo, unlocked: true }, { no: stageNo + 1, unlocked: false }],
    BGM_PATHS: { stageClear: 'clear' },
    showToast: (m) => state.toasts.push(m),
    updateCurrencyUI() {}, updateInventoryUI() {},
    playBgm: (p) => state.bgms.push(p),
    getBossVictoryLines: () => [{ name: 'ボス', text: 'ぐぬぬ' }],
    claimBossDefeatDialogue: () => 'ボス',
    releaseBossDefeatFall: (cb) => cb(),
    showDialogueOnce: (k, l, cb) => { state.dialogueCb = cb; },
    showDialogue: (l, cb) => { state.dialogueCb = cb; },
    spawnChest: () => { state.chests++; return true; },
    buildStageRunLootEntries: () => [],
    recruitTakeoPermanently: () => { win.__takeo = true; },
    recruitSweetPotatoPermanently: () => { win.__sakura = true; },
    gainExp: (f, n) => { f.exp = (f.exp || 0) + n; },
    getPlayerFighters: () => fighters,
    golemBossActive: !!opts.golem, dragonBossActive: !!opts.dragon,
    getGolemVictoryLines: () => [{ name: 'ロックゴーレム', text: '……' }],
    getDragonVictoryLines: () => [{ name: 'おこげ龍', text: '……' }],
  };
  const ctx = {
    console, setTimeout, window: win,
    currentStageNo: stageNo, currentMapMode: 'bossArena',
    openedChestIds: new Set(opts.cleared ? [`stage-cleared:${stageNo}`] : []),
    storyFlags: win.storyFlags, takeoRecruited: false,
    document: { getElementById: () => ({ classList: { add() {}, remove() {} } }) },
    showStageClearBanner: () => { state.banners++; },
    log() {},
    battleScopedTimeout: (fn) => { state.timers.push(fn); },
    showPostBattlePopups: () => { state.popups++; },
    endBattle() {},
    scheduleBossChestReturn() {}, scheduleBossReturn() {},
    triggerStoryBattleCutscene() {},
  };
  win.window = win;
  ctx.saveGame = () => {
    state.saves.push({
      cleared: [...ctx.openedChestIds], diamonds: win.diamonds, proofs: win.stageProofs,
      nextUnlocked: win.STAGES[1].unlocked, takeo: !!win.__takeo, sakura: !!win.__sakura,
      flags: { ...win.storyFlags }, exp: fighters.map((f) => f.exp),
    });
  };
  win.saveGame = ctx.saveGame;
  vm.createContext(ctx);
  const code = 'let pendingStageClearPresentation = null;\n'
    + ['commitStageClearRecords', 'presentStageClear', 'unlockNextStageAndSave', 'runBossVictorySequence']
      .map((n) => sliceFn(battleCommands, n)).join('\n');
  vm.runInContext(strip(code, 'js/battle-commands.ts'), ctx);
  return { ctx, win, state, fighters };
}
const lastSave = (state) => state.saves[state.saves.length - 1];

console.log('\n[勝利会話中の中断: クリア記録・解放・初回報酬が保存済み]');
{
  const { ctx, state } = makeVictoryCtx(3);
  ctx.runBossVictorySequence(false);
  state.timers.splice(0).forEach((fn) => fn()); // 勝利会話開始
  ctx.saveGame(); // 離脱時オートセーブ(beforeunload/pagehide)
  const last = lastSave(state);
  check('会話中の保存にクリア記録・次解放・ダイヤ+1・証+1がそろっている',
    last.cleared.includes('stage-cleared:3') && last.nextUnlocked && last.diamonds === 1 && last.proofs === 1,
    JSON.stringify(last));
  check('表示(バナー・宝箱・ダイヤ案内)は会話のあとまで出ない',
    state.banners === 0 && state.chests === 0 && !state.toasts.some((t) => t.includes('ダイヤ+1')));
  state.dialogueCb(); // 会話完了→倒れる→finishClear
  check('会話完了でバナー・宝箱・ダイヤ案内が1回だけ出る',
    state.banners === 1 && state.chests === 1
    && state.toasts.filter((t) => t.includes('ダイヤ+1')).length === 1,
    JSON.stringify({ banners: state.banners, chests: state.chests, toasts: state.toasts }));
  check('会話完了後もダイヤ・証は二重に付かない',
    lastSave(state).diamonds === 1 && lastSave(state).proofs === 1);
  // 再戦勝利: 初回報酬は付かず、バナーと宝箱は改めて出る
  ctx.runBossVictorySequence(false);
  state.timers.splice(0).forEach((fn) => fn());
  state.dialogueCb();
  check('再戦勝利では初回報酬が二重に付かず、表示は改めて1回出る',
    lastSave(state).diamonds === 1 && lastSave(state).proofs === 1
    && state.banners === 2 && state.chests === 2);
}

console.log('\n[捕獲勝利・加入・修行経験値・裏ボスも会話前に確定]');
{
  const { ctx, state } = makeVictoryCtx(12);
  ctx.runBossVictorySequence(true); // 捕獲
  state.timers.splice(0).forEach((fn) => fn());
  ctx.saveGame();
  check('ステージ12捕獲: 会話中にクリア記録とタケオ加入が保存済み',
    lastSave(state).cleared.includes('stage-cleared:12') && lastSave(state).takeo === true,
    JSON.stringify(lastSave(state)));
}
{
  const { ctx, state } = makeVictoryCtx(13);
  ctx.runBossVictorySequence(false);
  state.timers.splice(0).forEach((fn) => fn());
  ctx.saveGame();
  check('ステージ13: 会話中に桜餅加入と加入フラグが保存済み',
    lastSave(state).sakura === true && lastSave(state).flags.sweetPotatoJoined === true,
    JSON.stringify(lastSave(state)));
}
{
  const { ctx, state, fighters } = makeVictoryCtx(5);
  ctx.runBossVictorySequence(false);
  state.timers.splice(0).forEach((fn) => fn());
  ctx.saveGame();
  check('ステージ5: 会話中に修行経験値+200と魔法のフォークが確定済み',
    fighters.every((f) => f.exp === 200) && lastSave(state).flags.hasMagicFork === true,
    JSON.stringify(lastSave(state)));
  state.dialogueCb();
  check('ステージ5: 会話完了後も修行経験値は二重に付かない',
    fighters.every((f) => f.exp === 200));
}
for (const [opts, flag, label] of [
  [{ golem: true, cleared: true }, 'stoneGolemDefeated', 'ロックゴーレム'],
  [{ dragon: true, cleared: true }, 'dragonKingDefeated', 'おこげ龍'],
]) {
  const { ctx, state } = makeVictoryCtx(opts.golem ? 12 : 16, opts);
  ctx.runBossVictorySequence(false);
  state.timers.splice(0).forEach((fn) => fn());
  ctx.saveGame();
  check(`${label}: 会話中に撃破フラグが保存済み`, lastSave(state).flags[flag] === true,
    JSON.stringify(lastSave(state)));
}

console.log('\n[登場演出中のリタイアと終了後片付け]');
{
  const ctx = { window: {}, battleState: { enemies: [{ alive: true }] } };
  vm.createContext(ctx);
  vm.runInContext(strip(sliceFn(battleUi, 'battleRetireBlockedByDecidedOutcome'), 'js/battle-ui.ts'), ctx);
  check('通常の戦闘中はリタイアできる', ctx.battleRetireBlockedByDecidedOutcome('normal') === false);
  ctx.window.bossIntroSequenceActive = true;
  check('ボス登場演出中はリタイアできない', ctx.battleRetireBlockedByDecidedOutcome('normal') === true);
  check('協力は離脱の仕組みが別のため対象外', ctx.battleRetireBlockedByDecidedOutcome('coop') === false);
  check('startBattleのボス導入で登場演出の印を立てる',
    battleUi.includes('(window as any).bossIntroSequenceActive = true;'));
  check('最初のラウンド開始で印を下ろす',
    sliceFn(battleUi, 'startRound').includes('bossIntroSequenceActive = false'));
  const endBattle = sliceFn(battleUi, 'endBattle');
  check('endBattleで登場カード・斉射予約・boss-talk・話者フック・クリア表示待ちを片付ける',
    endBattle.includes('hideBossIntroCard();')
    && endBattle.includes('captainBarragePending = false;')
    && endBattle.includes("classList.remove('boss-talk')")
    && endBattle.includes('onDialogueLineShown = undefined')
    && endBattle.includes('discardPendingStageClearPresentation'));
  check('登場カード終了後の続きは戦闘が続いているときだけ進む',
    battleUi.includes('const guardedNext = () => { if (battleState) next(); };'));
}

console.log('\n[再戦2行・未解放漏れ・reduced-motion 回帰]');
{
  const constSlice = (name) => {
    const s = story.indexOf(`const ${name}`);
    if (s < 0) throw new Error('定数が見つからない: ' + name);
    return story.slice(s, story.indexOf('\n};\n', s) + 3);
  };
  const ctx = { window: {}, EX_STAGES: [{ name: '怒りのテスト' }] };
  vm.createContext(ctx);
  vm.runInContext(strip(
    constSlice('BOSS_REMATCH_LINES') + constSlice('BOSS_REMATCH_ALT_LINES')
    + sliceFn(story, 'getBossRematchLines')
    + constSlice('HIDDEN_BOSS_REMATCH_LINES') + constSlice('HIDDEN_BOSS_REMATCH_ALT_LINES')
    + sliceFn(story, 'getHiddenBossRematchLines')
    + sliceFn(story, 'getExBossRematchLines'), 'js/story.ts'), ctx);
  let allTwo = true;
  for (const stageNo of [1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14, 15, 16, 17, 101, 102, 103, 104, 105]) {
    for (const count of [1, 2, 5]) {
      const lines = ctx.getBossRematchLines(stageNo, count);
      if (!lines || lines.length !== 2) allTwo = false;
    }
  }
  check('通常・イベントボスの再戦セリフは全ステージ2行だけ', allTwo);
  check('隠しボス(龍/ゴーレム)の再戦セリフも2行だけ',
    ctx.getHiddenBossRematchLines('dragon', 1).length === 2
    && ctx.getHiddenBossRematchLines('golem', 3).length === 2);
  check('EXボスの再戦セリフも2行だけ', ctx.getExBossRematchLines(0).length === 2);
  const main = read('js/main.ts');
  check('門前警告はボス名を出さず準備不足だけを伝える',
    !sliceFn(main, 'showGateConfirm').includes('getBossIntroCard')
    && sliceFn(main, 'showGateConfirm').includes('このまま ボスと 戦う？'));
  check('登場カードはreduced-motion/ゆれなしでゆれとフラッシュを止める',
    sliceFn(battleUi, 'bossIntroCardReducedMotion').includes('getScreenShakeScale')
    && battleUi.includes('if (!reduced) {'));
  const gfx = read('js/graphics-settings.ts');
  check('reduced-motionでは画面のゆれとフラッシュの倍率が0になる',
    gfx.includes('gfxPrefersReducedMotion() ? 0 : gfxShakeScale')
    && gfx.includes('gfxPrefersReducedMotion() ? 0 : gfxFlashScale'));
  check('決定キー長押しの連射ガードがある(会話・確認が一気に進まない)',
    read('js/config.ts').includes('[input-repeat-guard:start]'));
  check('初回会話の既読は会話完了時にだけ保存される(途中で消えない)',
    sliceFn(story, 'showDialogueOnce').includes('storyFlags[flagKey] = true;'));
}

console.log(`\n周BK ボス会話中断テスト結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
