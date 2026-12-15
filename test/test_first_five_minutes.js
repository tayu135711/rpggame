/*
  段階1「最初の5分」の見直し(案1〜4)のテスト (2026/12/04 追加)
  ・案1: 村の宝箱→タンパク質の魚(アジ)を「食べるまで新鮮に固定」で渡し、実習で食べる
        (新鮮固定は時間がたっても外れず、食べたら魚ごと消える。食中毒の対象にならない)
        既存セーブ(宝箱開封済み)では魚の再配布も実習の割り込みも起きない
  ・案2: 栄養チュートリアルの誘導実習(基本実習のステップ数は増やさない。
        タンパク質が入った状態で総攻撃の栄養を選ぶと、ステージ1の敵の弱点と一致する)
  ・案3: ログインボーナスは島のチュートリアル完了まで出ない。完了後は出る
  ・案4: 弱点説明は2行。補足は2行版を見た人だけに、初めて弱点を突いたときに1度だけ
  ゲーム本体は起動せず、必要な関数だけ抜き出して作り物(モック)の上で動かす。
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

/** ソースから関数を1つ抜き出す(波かっこの対応で終端を探す) */
function extractFunction(text, signature) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) return null;
  let depth = 0, end = start;
  for (let i = start; i < lines.length; i++) {
    for (const ch of lines[i]) {
      if (ch === '{') depth++;
      if (ch === '}') depth--;
    }
    if (i > start && depth <= 0) { end = i; break; }
  }
  return lines.slice(start, end + 1).join('\n');
}

/** 前置きコード(状態変数やスタブ)+ 抜き出した関数群を1つの vm 文脈で動かす */
function loadWithPrelude(srcText, signatures, prelude, ctxExtra, fileLabel) {
  const parts = [prelude];
  for (const sig of signatures) {
    const code = extractFunction(srcText, sig);
    if (!code) throw new Error(`${fileLabel}: ${sig} が見つからない`);
    parts.push(transformSync(fileLabel, code).code);
  }
  const ctx = Object.assign({ console, Math, Array, Object, Number, Set, JSON }, ctxExtra);
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(parts.join('\n'), ctx, { filename: fileLabel });
  return ctx;
}

const fishing = read('js/island-fishing.ts');
const stomach = read('js/stomach.ts');
const village = read('js/village-town.ts');
const loginBonus = read('js/login-bonus.ts');
const saveSrc = read('js/save.ts');
const story = read('js/story.ts');
const battleUi = read('js/battle-ui.ts');
const battleCommands = read('js/battle-commands.ts');
const battleCoop = read('js/battle-coop.ts');
const mazeStage1 = read('js/maze-stage1.ts');
const enemyTypes = read('js/models-enemy-types.ts');

/* =========================================================
   (a) 新鮮固定の魚: 時間がたっても新鮮 / 食べたら固定ごと消える / 食中毒にならない
========================================================= */
console.log('\n== (a) 新鮮固定の魚 ==');
{
  const now = { t: 1000000 };
  const ctx = loadWithPrelude(fishing,
    ['function tickFish', 'function getFishFreshnessStatus', 'function consumeOneFish',
     'function grantPinnedFreshFish', 'function hasPinnedFreshFish'],
    `
    var fishStock = [];
    var fishLastTickAt = 1000000;
    function syncFishCounts() {}
    const FISH_SPECIES = [{ name: 'アジ', bestBeforeMs: 1000, useByMs: 2000, weight: 10 }];
    const FRESHNESS_STATUS = { FRESH: 'FRESH', EXPIRED: 'EXPIRED', SPOILED: 'SPOILED' };
    `,
    { performance: { now: () => now.t }, Date: { now: () => now.t } },
    'island-fishing.ts');

  ctx.grantPinnedFreshFish('アジ');
  check('実習の魚(アジ)を新鮮固定で渡せる', ctx.hasPinnedFreshFish('アジ') === true && ctx.fishStock.length === 1);
  check('渡した直後は新鮮', ctx.getFishFreshnessStatus(ctx.fishStock[0]) === 'FRESH');

  // 10日ぶん時間がたっても、固定された魚は傷まない(経過時間そのものが足されない)
  now.t += 10 * 24 * 60 * 60 * 1000;
  ctx.tickFish();
  check('10日たっても新鮮固定の魚は新鮮のまま', ctx.getFishFreshnessStatus(ctx.fishStock[0]) === 'FRESH',
    `status=${ctx.getFishFreshnessStatus(ctx.fishStock[0])}`);
  check('新鮮固定の魚は経過時間が足されていない', ctx.fishStock[0].ageMs === 0);

  // ふつうの魚は同じ条件で傷む(固定の効果が本物であることの対照)
  ctx.fishStock.push({ name: 'アジ', ageMs: 0, cold: false });
  now.t += 10 * 24 * 60 * 60 * 1000;
  ctx.tickFish();
  const normalFish = ctx.fishStock.find(f => !f.pinnedFresh);
  check('ふつうの魚は時間がたつと傷む(対照)', ctx.getFishFreshnessStatus(normalFish) === 'SPOILED',
    `status=${ctx.getFishFreshnessStatus(normalFish)}`);
  check('時間がたっても固定の魚だけは新鮮', ctx.getFishFreshnessStatus(ctx.fishStock.find(f => f.pinnedFresh)) === 'FRESH');

  // 食べると、固定された魚から優先して消える(固定は魚ごと外れる)
  const eaten = ctx.consumeOneFish('eat', 'FRESH', 'アジ');
  check('食べると新鮮として取り出せる', !!eaten && eaten.status === 'FRESH');
  check('食べたら固定の魚が消える(残るのは傷んだふつうの魚)', ctx.hasPinnedFreshFish('アジ') === false
    && ctx.fishStock.length === 1 && !ctx.fishStock[0].pinnedFresh);
}
{
  // 食中毒の抽選は SPOILED のときだけ。FRESH は何回引いても当たらない
  const poisonPrelude = `
     var pendingFoodPoisons = [];
     const FOOD_POISON_CONFIG = { SPOILED: { chance: 0.25, slowOnset: false } };
     const FRESHNESS_STATUS = { FRESH: 'FRESH', EXPIRED: 'EXPIRED', SPOILED: 'SPOILED' };`;
  const ctx = loadWithPrelude(stomach,
    ['function rollFoodPoisonByStatus'],
    poisonPrelude,
    {},
    'stomach.ts');
  for (let i = 0; i < 300; i++) ctx.rollFoodPoisonByStatus('FRESH');
  check('新鮮な魚は食中毒の抽選対象にならない(300回中0回)', ctx.pendingFoodPoisons.length === 0);
  const spoiledCtx = loadWithPrelude(stomach,
    ['function rollFoodPoisonByStatus'],
    poisonPrelude,
    { Math: Object.assign(Object.create(Math), { random: () => 0 }) },
    'stomach.ts');
  spoiledCtx.rollFoodPoisonByStatus('SPOILED');
  check('傷んだ魚は抽選対象になる(対照)', spoiledCtx.pendingFoodPoisons.length === 1);
}

/* =========================================================
   (b) 栄養チュートリアルの進行: タンパク質→総攻撃で弱点ヒット / 実習の食べる経路
========================================================= */
console.log('\n== (b) 栄養の実習と弱点ヒット ==');
{
  const strip = (code) => transformSync('stomach.ts', code).code;
  const fishNutrientBlock = strip(stomach.match(/const FISH_NUTRIENT[^;]*?};/s)[0]);
  const nutrientIdsLine = strip(stomach.match(/const NUTRIENT_IDS[^;]*;/s)[0]);
  const bufferMaxLine = strip(stomach.match(/const NUTRIENT_BUFFER_MAX[^;]*;/s)[0]);
  // 弱点の決定に使う表と関数(本体そのまま): 種類表(freshness.ts)+ 弱点表(stomach.ts)
  const freshness = read('js/freshness.ts');
  const foodCategoryEnum = strip(freshness.match(/const FOOD_CATEGORY[^;]*?};/s)[0]);
  const foodCategoryBlock = strip(freshness.match(/const FOOD_CATEGORY_TABLE[^;]*?};/s)[0]);
  const getFoodCategoryFn = strip(extractFunction(freshness, 'function getFoodCategory'));
  const alloutElementBlock = strip(stomach.match(/const NUTRIENT_ALLOUT_ELEMENT[^;]*?};/s)[0]);
  const weaknessTables = [
    /const ENEMY_WEAKNESS_BY_CATEGORY[^;]*?};/s,
    /const ENEMY_SPECIFIC_WEAKNESS_RULES[^;]*?};/s,
    /const ENEMY_WEAKNESS_BY_ELEMENT[^;]*?};/s,
    /const ENEMY_WEAKNESS_DEFAULT_RULE[^;]*?};/s,
  ].map(re => strip(stomach.match(re)[0])).join('\n');
  const ctx = loadWithPrelude(stomach,
    ['function getNutrientOfFish', 'function assessNutrition', 'function isNutritionBufferBalanced',
     'function addNutrient', 'function pickAllOutNutrient', 'function selectAllOutNutrient',
     'function clearNutrientSelection', 'function eatFishForTutorial',
     'function resolveEnemyFoodCategory', 'function getEnemyWeaknessInfo', 'function getEnemyNutrientWeakness'],
    `
    ${fishNutrientBlock}
    ${nutrientIdsLine}
    ${bufferMaxLine}
    ${foodCategoryEnum}
    ${foodCategoryBlock}
    ${getFoodCategoryFn}
    ${weaknessTables}
    ${alloutElementBlock}
    var nutrientBuffer = [];
    var selectedAllOutNutrient = null;
    var nutritionTutorialActive = false;
    var nutritionTutorialStep = 0;
    var nutritionChangeNote = '';
    function setNutritionChangeNote() {}
    function advanceNutritionTutorial() {}
    function announceNutritionTransition() {}
    function updateNutritionStatusUI() {}
    function updateAllOutNutrientUI() {}
    function updateNutritionBattleUI() {}
    const FRESHNESS_STATUS = { FRESH: 'FRESH', EXPIRED: 'EXPIRED', SPOILED: 'SPOILED' };
    `,
    {},
    'stomach.ts');

  check('アジはタンパク質になる(FISH_NUTRIENT)', ctx.getNutrientOfFish('アジ') === 'protein');

  // ステージ1の最初の敵(チョコドロップ)の弱点は、本体の弱点判定でタンパク質になること
  const chocoIdx = enemyTypes.indexOf("name: 'チョコドロップ'");
  const chocoBlock = enemyTypes.slice(chocoIdx, chocoIdx + 400);
  check('チョコドロップの実データは element: dark', /element: 'dark'/.test(chocoBlock));
  check('チョコドロップの弱点はタンパク質(本体の判定)', ctx.getEnemyNutrientWeakness({ name: 'チョコドロップ', element: 'dark' }) === 'protein',
    `weak=${ctx.getEnemyNutrientWeakness({ name: 'チョコドロップ', element: 'dark' })}`);

  // 実習で食べたあとの状態: 胃袋にタンパク質が入り、総攻撃の栄養はタンパク質になる
  ctx.addNutrient(ctx.getNutrientOfFish('アジ'));
  check('食べると胃袋にタンパク質が入る', ctx.nutrientBuffer.includes('protein'));
  check('総攻撃で使う栄養はタンパク質(=弱点に刺さる)', ctx.pickAllOutNutrient() === 'protein');

  // 実習専用の食べる経路: 固定された魚があるときだけ、新鮮として食べる処理を呼ぶ
  const eatenCalls = [];
  let pinnedExists = true;
  ctx.hasPinnedFreshFish = () => pinnedExists;
  ctx.eatFishOfStatus = (status, name) => { eatenCalls.push([status, name]); pinnedExists = false; return { name }; };
  check('実習の食べる経路は固定の魚を新鮮として食べる', ctx.eatFishForTutorial('アジ') === true
    && eatenCalls.length === 1 && eatenCalls[0][0] === 'FRESH' && eatenCalls[0][1] === 'アジ');
  check('固定の魚が無いときは実習の食べる経路は何もしない', ctx.eatFishForTutorial('アジ') === false && eatenCalls.length === 1);

  // 栄養はセーブされ、消す処理が無いこと(村→島→出発→初戦まで残る根拠)
  check('胃袋(栄養)はセーブ対象になっている', /nutrientBuffer: \(typeof nutrientBuffer !== 'undefined'\)/.test(saveSrc));
  // 「はじめから」(deleteSave)での初期化だけは例外として除く
  const saveSrcWithoutDelete = saveSrc.replace(/function deleteSave\(\)[\s\S]*?\n\}/, '');
  check('胃袋を空にする処理は存在しない(はじめからの初期化を除く)', !/nutrientBuffer = \[\]|nutrientBuffer\.length = 0/.test(
    [stomach, saveSrcWithoutDelete, battleUi, read('js/island-stage.ts')].join('\n')));
}
{
  // 配線の静的確認: 誘導実習は基本実習のステップを増やさず、特殊必殺技へ誘導する
  const stepsBlock = battleUi.match(/const BATTLE_TUTORIAL_STEPS[\s\S]*?\];/)[0];
  const stepCount = (stepsBlock.match(/selector: '/g) || []).length;
  check('基本実習のステップ数は4つのまま(増やしていない)', stepCount === 4, `count=${stepCount}`);
  check('誘導は特殊必殺技ボタン(#btn-nutrition-all-out)へ向ける', battleUi.includes("tutorialTarget: '#btn-nutrition-all-out'"));
  check('誘導の予約は栄養チュートリアル開始時に立つ', battleUi.includes('armNutritionAllOutPractice'));
  check('特殊必殺技を押したら誘導が終わる(完了フック)', battleCommands.includes('completeNutritionAllOutPractice'));
  check('栄養パネルの再描画で誘導の見た目を付け直す', stomach.includes('applyAllOutPracticeGuide'));
  check('栄養チュートリアルの一言は総攻撃の実習への案内になっている', stomach.includes('栄養は「特殊必殺技」で使うよ'));
}

/* =========================================================
   (c) ログインボーナスのガード
========================================================= */
console.log('\n== (c) ログインボーナスのガード ==');
{
  const ctx = loadWithPrelude(loginBonus,
    ['function checkLoginBonus()'],
    `
    var openCalls = 0;
    var loginBonusClaimedDays = 0;
    var loginBonusLastDate = '';
    var loginBonusDismissedDate = '';
    const LOGIN_BONUS_REWARDS = [1, 2, 3, 4, 5, 6, 7];
    function getLoginBonusDate() { return '2026-12-04'; }
    function isLoginBonusClaimedForToday() { return loginBonusLastDate !== '' && getLoginBonusDate() <= loginBonusLastDate; }
    function openLoginBonus() { openCalls++; }
    // 2026/12/06: checkLoginBonus は即表示ではなくお知らせキューへ積む。
    // キュー側が openLoginBonus を呼ぶ流れは test_title_screen で確認する。
    var enqueuedKinds = [];
    function enqueueDailyNotice(kind) { enqueuedKinds.push(kind); openLoginBonus(); }
    `,
    { storyFlags: {} },
    'login-bonus.ts');

  ctx.checkLoginBonus();
  check('島のチュートリアル未完了では出ない', ctx.openCalls === 0 && ctx.enqueuedKinds.length === 0);
  check('未完了のあいだは何も消費されない(日付の記録が進まない)', ctx.loginBonusLastDate === '');

  ctx.storyFlags.seenTakeoIslandTutorial = true;
  ctx.checkLoginBonus();
  check('チュートリアル完了後は出る(お知らせキュー経由)', ctx.openCalls === 1 && ctx.enqueuedKinds[0] === 'login-bonus');
}

/* =========================================================
   (d) 既存セーブで魚が再配布されない / 弱点説明の二重表示防止
========================================================= */
console.log('\n== (d) 既存セーブへの影響と二重表示の防止 ==');
{
  const ctx = loadWithPrelude(village,
    ['function vtFishPracticeTick'],
    `
    var vtActive = true;
    var vtStageNo = 1;
    var vtFishPracticeState = 'idle';
    var vtFishChestWasOpened = true;
    var vtFishPracticeWaitStart = 0;
    var dialogueOpen = false;
    const VT_TUT_CHEST = 'village-1-house-a';
    var openedChestIds = new Set(['village-1-house-a']);
    var practiceStarts = 0;
    function vtStartFishPractice() { practiceStarts++; }
    `,
    { performance: { now: () => 0 } },
    'village-town.ts');

  // 既存セーブ相当: 村に入った時点で宝箱は開封済み → 実習は始まらない
  ctx.vtFishPracticeTick();
  check('開封済みの宝箱では実習は始まらない(状態は終了)', ctx.vtFishPracticeState === 'done');
  check('開封済みの宝箱では魚は再配布されない', ctx.practiceStarts === 0);

  // 新規相当: 未開封 → この滞在で開ける → 会話が閉じてから実習が始まる
  ctx.vtFishPracticeState = 'idle';
  ctx.vtFishChestWasOpened = false;
  ctx.openedChestIds.clear();
  ctx.vtFishPracticeTick();
  check('未開封のあいだは実習は始まらない', ctx.vtFishPracticeState === 'idle' && ctx.practiceStarts === 0);
  ctx.openedChestIds.add('village-1-house-a');
  ctx.vtFishPracticeTick();
  check('宝箱を開けると実習の待機に入る', ctx.vtFishPracticeState === 'waiting' && ctx.practiceStarts === 0);
  ctx.dialogueOpen = true;
  ctx.vtFishPracticeTick();
  check('宝箱の会話の表示中は実習を始めない', ctx.vtFishPracticeState === 'sawDialogue' && ctx.practiceStarts === 0);
  ctx.dialogueOpen = false;
  ctx.vtFishPracticeTick();
  check('会話が閉じたら実習が始まる', ctx.practiceStarts === 1);

  // 村に入るたび、宝箱の開封状態を入り直した時点の値で控える(遷移でだけ発火する根拠)
  check('村の構築時に宝箱の開封状態を控える', village.includes('vtFishChestWasOpened = openedChestIds.has(VT_TUT_CHEST)'));
  check('実習の魚はタンパク質のアジ', village.includes("const VT_TUT_FISH_NAME = 'アジ';"));

  // 新鮮固定は任意項目としてセーブ/復元される(古いセーブでも壊れない)
  check('新鮮固定は任意項目でセーブされる', /pinnedFresh\?: boolean/.test(saveSrc) && saveSrc.includes('pinnedFresh: true'));
  check('新鮮固定は復元時に読み戻される', saveSrc.includes('const pinnedFresh = !!d.pinnedFresh'));
  check('固定した魚は復元時に経過時間を足されない', /ageMs: pinnedFresh \? base :/.test(saveSrc));

  // 弱点説明: 2行版 + 補足は2行版を見た人だけ(V2フラグ)に1度だけ
  const explainerBlock = story.match(/weaknessExplainer: \[([\s\S]*?)\],/)[1];
  const explainerLines = (explainerBlock.match(/\{ name:/g) || []).length;
  check('弱点説明は2行になっている', explainerLines === 2, `lines=${explainerLines}`);
  check('弱点ヒットの補足文がある', story.includes('weaknessHitTip'));
  check('2行版を見た印(V2)は初回表示のときだけ立つ', mazeStage1.includes('seenWeaknessExplainerV2') && mazeStage1.includes('alreadySeenExplainer'));
  check('補足はV2がある人だけに出る', stomach.includes('flags.seenWeaknessExplainerV2') && stomach.includes('flags.seenWeaknessHitTip'));
  check('補足は弱点ヒットの結果表示から呼ばれる', battleCoop.includes('maybeShowWeaknessHitTip'));
  check('補足はトースト表示(ターン進行を止めない)', /function maybeShowWeaknessHitTip[\s\S]*?showToast/.test(stomach));

  // --- 最初の15分点検(2026/12/11): 島の目的地案内と捕獲案内の先出し ---
  const css = read('css/style.css');
  const islandScene = read('js/island-scene.ts');
  const sailing = read('js/sailing.ts');
  const battleUi = read('js/battle-ui.ts');
  check('島の目的地案内は常時非表示(!important)でない',
    !/#island-title,\s*#island-hint,\s*#island-guide-hint\s*\{\s*display:\s*none\s*!important/.test(css)
    && css.includes('#island-guide-hint.show'));
  check('目的地案内はチュートリアル中だけ表示される',
    islandScene.includes("islandGuideHintEl.classList.toggle('show', guideHintVisible)")
    && islandScene.includes('!!wp || !tutorialFinished || !drawnFirstAlly || !departedOnce'));
  check('初出発の判定はwindow経由で読む(sailing.tsのlet直接参照を避ける)',
    islandScene.includes('(window as any).hasSailDepartedOnce')
    && sailing.includes('(window as any).hasSailDepartedOnce = hasSailDepartedOnce'));
  check('島案内の初出発済みはステージ出発/クリアでも判定する(旧セーブで残らない)',
    islandScene.includes('storyFlags.departureCutsceneSeen')
    && islandScene.includes('(window as any).isStageCleared(1)')
    && islandScene.includes('const departedOnce = sailDepartedOnce || stageDepartureDone'));
  check('捕獲案内は敵が弱ってきた時点でも先に出る',
    battleUi.includes('target.hp / target.maxHp <= 0.5')
    && battleUi.includes('seenTakeoAdviceCapture')
    && battleUi.includes('takeoAdviceCaptureToast'));
}

console.log(`\n結果: ${passed} passed / ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
