/*
  周DG: 村NPC・子供・住民・店員・港の人々の状態遷移 3巡目(セーブ置き換え境界)
  - 村を組み立てた時点のクリア状態で固定されたセリフ(子供・住民・入口村人・
    かんばん)が、セーブ置き換え後の冒険へ漏れないか(話しかけた時点の
    クリア状態で出す)
  - かんばん会話の終了処理(栄養クイズ開始)が置き換え後の冒険で成立しないか
  - 収穫祭: 未クリアの冒険で開始キー・材料かご取得・120コイン報酬が
    置き換え前の村の状態から成立しないか
  - 家の出入り暗転中に置き換わったら、置き換え後の冒険で移動が成立しないか
  - 掲示板クイズ8件・知識クイズ85件の「？」終わり/現実の食べ物のみ(差分確認)
  - 既知の判断待ち(収穫祭の未解放村名・子供の菌王名・入口クリア後文に
    選択肢なし・お礼の金の宝箱★5可)は現状のままであることだけ確認する
  数値・判定・報酬・解放条件・セーブ形式は変えない。
  実行方法: node test/test_audit_dg_village_npc3_1226.js
*/
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');
const village = read('js/village-town.ts');
const story = read('js/story.ts');
const maze = read('js/maze-generate.ts');
const knowledge = read('js/knowledge.ts');
const pkg = JSON.parse(read('package.json'));

let passed = 0, failed = 0;
function check(label, ok, detail = '') {
  if (ok) { passed++; console.log(`  [PASS] ${label}`); }
  else { failed++; console.log(`  [FAIL] ${label}${detail ? ` (${detail})` : ''}`); }
}
function fnBody(src, name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) return '';
  let depth = 0; const brace = src.indexOf('{', start);
  for (let i = brace; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) return src.slice(start, i + 1);
  }
  return src.slice(start);
}

console.log('\n[収穫祭: 置き換え前の村状態で開始・報酬が成立しない]');
{
  // かんばん使用: 組み立て時の cleared=true を渡されても、今の冒険が
  // 未クリアなら収穫祭を開始しない
  const calls = [];
  const ctx = {
    vtIsCleared: () => false,
    openedChestIds: new Set(),
    HARVEST_FESTIVAL_START_KEY: 'harvest-festival:started',
    vtStartHarvestFestival: () => calls.push('start'),
    vtCompleteHarvestFestival: () => calls.push('complete'),
    vtFestivalDialogue: () => calls.push('dialogue'),
    vtNextBoardTip: () => 'tip',
  };
  const { invoke } = loadActualFunction('js/village-town.ts', 'vtUseHarvestFestivalBoard', ctx);
  invoke({}, true); // 置き換え前はクリア済みだった村のかんばん
  check('未クリアの冒険では収穫祭を開始・完了させない',
    !calls.includes('start') && !calls.includes('complete'), calls.join(','));
}
{
  const calls = [];
  const ctx = {
    vtIsCleared: () => true,
    openedChestIds: new Set(),
    HARVEST_FESTIVAL_START_KEY: 'harvest-festival:started',
    vtStartHarvestFestival: () => calls.push('start'),
    vtCompleteHarvestFestival: () => calls.push('complete'),
    vtFestivalDialogue: () => calls.push('dialogue'),
    vtNextBoardTip: () => 'tip',
  };
  const { invoke } = loadActualFunction('js/village-town.ts', 'vtUseHarvestFestivalBoard', ctx);
  invoke({}, false); // 組み立て時は未クリアでも、今クリア済みなら開始できる
  check('クリア済みの冒険では従来どおり収穫祭を開始できる', calls.includes('start'), calls.join(','));
}
{
  // 開始処理そのものも未クリアでは開始キーを付けない(多重防御)
  const opened = new Set();
  const ctx = {
    vtIsCleared: () => false,
    openedChestIds: opened,
    HARVEST_FESTIVAL_START_KEY: 'harvest-festival:started',
    saveGame: () => true,
    showToast: () => {},
    vtAddHarvestBasket: () => {},
    vtFestivalDialogue: () => {},
  };
  const { invoke } = loadActualFunction('js/village-town.ts', 'vtStartHarvestFestival', ctx);
  invoke({});
  check('未クリアでは開始キーが付かない', !opened.has('harvest-festival:started'));
}
{
  // 完了処理: 材料がそろっていても、開始していない冒険では120コインを出さない
  const opened = new Set([
    'harvest-festival:pickup:1', 'harvest-festival:pickup:5', 'harvest-festival:pickup:6',
  ]);
  const ctx = {
    openedChestIds: opened,
    HARVEST_FESTIVAL_START_KEY: 'harvest-festival:started',
    HARVEST_FESTIVAL_COMPLETE_KEY: 'harvest-festival:complete',
    HARVEST_FESTIVAL_STOPS: { 1: { item: 'いちご' }, 5: { item: '精霊のしずく' }, 6: { item: '海の幸' } },
    vtFestivalCollectedCount: () => 3,
    vtFestivalDialogue: () => {},
    vtBuildHarvestFestivalDecor: () => {},
    saveGame: () => true,
    showToast: () => {},
    window: {},
    VILLAGE_THEMES: { 1: {} },
    VILLAGE_THEME_DEFAULT: {},
    coins: 100,
  };
  const loaded = loadActualFunction('js/village-town.ts', 'vtCompleteHarvestFestival', ctx);
  loaded.invoke();
  check('開始していない冒険では完了キー・120コインが出ない',
    !opened.has('harvest-festival:complete') && loaded.context.coins === 100,
    `coins=${loaded.context.coins}`);
}
{
  // 開始済み・材料そろいなら従来どおり完了できる(回帰)
  const opened = new Set([
    'harvest-festival:started',
    'harvest-festival:pickup:1', 'harvest-festival:pickup:5', 'harvest-festival:pickup:6',
  ]);
  const ctx = {
    openedChestIds: opened,
    HARVEST_FESTIVAL_START_KEY: 'harvest-festival:started',
    HARVEST_FESTIVAL_COMPLETE_KEY: 'harvest-festival:complete',
    HARVEST_FESTIVAL_STOPS: { 1: { item: 'いちご' }, 5: { item: '精霊のしずく' }, 6: { item: '海の幸' } },
    vtFestivalCollectedCount: () => 3,
    vtFestivalDialogue: () => {},
    vtBuildHarvestFestivalDecor: () => {},
    saveGame: () => true,
    showToast: () => {},
    window: {},
    VILLAGE_THEMES: { 1: {} },
    VILLAGE_THEME_DEFAULT: {},
    coins: 100,
  };
  const loaded = loadActualFunction('js/village-town.ts', 'vtCompleteHarvestFestival', ctx);
  loaded.invoke();
  check('開始済みなら従来どおり120コインで完了する',
    opened.has('harvest-festival:complete') && loaded.context.coins === 220,
    `coins=${loaded.context.coins}`);
}
check('材料かご取得は開始済み・解放済みの冒険でのみ成立する',
  fnBody(village, 'vtAddHarvestBasket').includes('HARVEST_FESTIVAL_START_KEY')
  && fnBody(village, 'vtAddHarvestBasket').includes('vtStageUnlockedNow'));

console.log('\n[村NPCセリフ: 話しかけた時点のクリア状態で出す]');
check('子供のセリフは関数で渡し、話しかけた時点でクリア判定する',
  /spawnVillagerNPC\(layout\.child\[0\], layout\.child\[1\], \(\) =>/.test(village)
  && village.includes("vtIsCleared(stageNo) ? st.childClear : st.child"));
check('住民(おばあさん)のセリフも関数で渡し、話しかけた時点で判定する',
  /spawnVillagerNPC\(cx - 1\.2, cz - 2\.4, \(\) =>/.test(village)
  && village.includes('vtIsCleared(stageNoAtBuild) ? st.grannyClear : st.granny'));
{
  const entrance = {
    1: '村の老人', 2: 'わがし屋の女将', 3: '南国のおばあ', 4: '年老いた漁師',
    5: '先代の修行者', 6: '港のおかみさん', 7: '炭焼き職人', 8: 'パン屋のおじいさん',
  };
  for (const [stage, name] of Object.entries(entrance)) {
    const src = read(`js/maze-stage${stage}.ts`);
    check(`ステージ${stage} 入口村人は関数セリフ+話者名ヒント(${name})`,
      src.includes(`() => window.getVillageDialogueLines(${stage}), '${name}'`));
  }
}
check('関数セリフは配置時に呼ばない(桜餅の加入・配布が配置で起きない)',
  !fnBody(maze, 'spawnVillagerNPC').includes('dialogueLines()')
  && fnBody(maze, 'updateVillagerProximity').includes('v.dialogueLines()'));

console.log('\n[かんばん・家の出入り: 置き換え後の冒険で完了処理が成立しない]');
{
  const build = fnBody(village, 'buildVillageTown');
  check('かんばんは使用時点のクリア状態で読む',
    build.includes('vtUseHarvestFestivalBoard(th, vtIsCleared(stageNo))')
    && build.includes('vtIsCleared(stageNo) ? st.boardClear : st.board'));
  check('かんばん会話の終了処理(クイズ開始)は冒険の同一性照合を通る',
    build.includes('boardStoryFlags') && build.includes('storyFlags !== boardStoryFlags'));
}
check('家の出入り暗転は冒険の同一性照合を通る',
  fnBody(village, 'vtGo').includes('goStoryFlags'));

console.log('\n[掲示板クイズ・知識クイズの差分確認]');
{
  const qBlock = village.match(/const VILLAGE_NUTRITION_QUIZ_QUESTIONS: string\[\] = \[([\s\S]*?)\];/);
  const questions = qBlock ? [...qBlock[1].matchAll(/'([^']+)'/g)].map((m) => m[1]) : [];
  check('掲示板クイズは8件すべて「？」終わり',
    questions.length === 8 && questions.every((q) => q.endsWith('？')), `${questions.length}件`);
  const aBlock = village.match(/const VILLAGE_NUTRITION_QUIZ_ANSWERS: string\[\] = \[([\s\S]*?)\];/);
  const answers = aBlock ? [...aBlock[1].matchAll(/'([^']+)'/g)].map((m) => m[1]) : [];
  check('掲示板クイズの正解は現実の栄養・行いのみ(キャラ名なし)',
    answers.length === 8
    && answers.every((a) => !/王|将軍|ファイター|菌王|桜餅|タケオ/.test(a)), answers.join('/'));
  const kbQuestions = [...knowledge.matchAll(/quizQuestion: '([^']+)'/g)].map((m) => m[1]);
  check('知識クイズは85件すべて「？」終わり',
    kbQuestions.length === 85 && kbQuestions.every((q) => q.endsWith('？')),
    `${kbQuestions.length}件`);
  check('掲示板クイズは報酬なし・閉じた後の残留選択肢で答え合わせしない(回帰)',
    fnBody(village, 'vtOpenBoardNutritionQuiz').includes("modal.style.display !== 'flex'")
    && !/coins\s*\+=/.test(fnBody(village, 'vtOpenBoardNutritionQuiz')));
}

console.log('\n[終了後の向き・姿勢・待機復帰とヒント残留(回帰)]');
check('村人は会話後に元の向きへ戻る',
  fnBody(maze, 'updateVillagerIdle').includes('villagerHomeYaw'));
check('会話・メニュー中は話しかけヒントを消し、長押しで再会話しない',
  fnBody(maze, 'updateVillagerProximity').includes('fieldInteractJustPressed')
  && fnBody(maze, 'updateVillagerProximity').includes('cooldownUntil'));
check('店主は待機のみ登録で話しかけ対象にならない',
  village.includes('idleOnly: true')
  && fnBody(maze, 'updateVillagerProximity').includes('idleOnly'));
check('村のヒントは会話・メニュー・店の裏で消える',
  fnBody(village, 'updateVillageTown').includes('vtHideHint()'));

console.log('\n[既知の判断待ちは現状維持(変更しない)]');
check('収穫祭の未解放村名の先出しは現状のまま',
  village.includes('ケーキむらの いちご、精霊のさとの しずく、りょうしむらの 海の幸'));
check('子供NPCの菌王名は現状のまま', village.includes('菌王みたいに'));
check('お礼の金の宝箱は現状のまま',
  village.includes("spawnChest(spot[0]!, spot[1]!, true, `village-${stageNo}-thanks`)"));
check('package.json に周DGテストが登録されている',
  pkg.scripts.test.includes('test_audit_dg_village_npc3_1226.js'));

console.log(`\n周DG 村NPC3巡目: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
