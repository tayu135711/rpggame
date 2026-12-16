/*
  イベント「実りのオアシス 第1章」難破船のテスト (2026/11/21 追加)
   ・敵5体(カビパン海賊・カビみかん砲手・カビハム見張り・カビカビ船長・ブルーチーズの精)の登録と、食べ物の栄養に対応した弱点
   ・ステージ番号101(特別枠)の表: ボス・雑魚・BGM・ストーリー・大事なアイテム・図鑑の出現場所
   ・番号が大きいステージでレベルが暴走しない(Lv500 になる問題の対策)
   ・難破船のクリア報酬(初回は大きく、3・5・10回で追加)と、ブルーチーズの精が1回だけ仲間になる
   ・島の入口(船長の影を倒すと出現)から迷路への接続、戦闘後の接続
   ・5体のモデルが組み立てられる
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

const config = read('js/config.ts');
const typesSrc = read('js/models-enemy-types.ts');
const stomach = read('js/stomach.ts');
const eventSrc = read('js/event-stage.ts');
const maze = read('js/maze-stage14-16.ts');
const story = read('js/story.ts');
const body = typesSrc.slice(typesSrc.indexOf('const ENEMY_TYPES'));
const entries = body.split(/\n  (?=\{ name: ')/).slice(1);
const names = entries.map(e => e.match(/^\{ name: '([^']+)'/)[1]);
const elementOf = (n) => (entries[names.indexOf(n)].match(/element: '(\w+)'/) || [])[1];

console.log('\n[敵の登録] idx 56〜60');
const NEW = ['カビパン海賊', 'カビみかん砲手', 'カビハム見張り', 'カビカビ船長', 'ブルーチーズの精'];
check('ENEMY_TYPES の56〜60番が設計どおりの5体', NEW.every((n, i) => names[56 + i] === n), names.slice(56, 61).join(','));
check('敵の名前に重複がない', new Set(names).size === names.length);
check('カビパン海賊は闇(=弱点は炭水化物)', elementOf('カビパン海賊') === 'dark');
check('カビみかん砲手は光(=弱点はビタミン)', elementOf('カビみかん砲手') === 'light');
check('カビハム見張りは自然(=弱点はたんぱく質)', elementOf('カビハム見張り') === 'nature');
// 弱点の個別指定が重複していないことの確認。数える範囲は個別指定ブロックの中だけ:
// 主な栄養の割り当て表にも名前が出るのは通常形(ダークモンブラン等と同じ)なので、
// ファイル全体で数えると栄養登録しただけで落ちてしまう (2026/12/04 判断バッチで範囲を修正)。
const specificRulesBlock = stomach.slice(
  stomach.indexOf('const ENEMY_SPECIFIC_WEAKNESS_RULES'),
  stomach.indexOf('const ENEMY_WEAKNESS_BY_ELEMENT'));
check('ボスの弱点はミネラル(塩はカビを抑える)で、定義が重複していない',
  /'カビカビ船長': \{ nutrient: 'mineral'/.test(specificRulesBlock) && (specificRulesBlock.match(/'カビカビ船長':/g) || []).length === 1);
check('ブルーチーズの精は水属性で、つかまえられる(uncatchableでない)', elementOf('ブルーチーズの精') === 'water' && !/uncatchable/.test(entries[60]));
check('ボスは miniboss で、つかまえられるが捕獲しにくい(catchMod 0.45)', /captureRarityTier: 'miniboss'/.test(entries[59]) && /catchMod: 0\.45/.test(entries[59]));

console.log('\n[ステージ番号101の表]');
const bossMap = Object.fromEntries([...config.match(/const STAGE_BOSS_TYPE_IDX[^\n]*\{([^}]*)\}/)[1].matchAll(/(\d+):\s*(\d+)/g)].map(m => [m[1], Number(m[2])]));
check('101のボス = カビカビ船長', names[bossMap[101]] === 'カビカビ船長', String(bossMap[101]));
const mobBlock = config.slice(config.indexOf('const STAGE_MOB_TYPE_IDX'));
const mob101 = (mobBlock.match(/\n  101: \[([^\]]*)\]/) || [, ''])[1].split(',').map(s => names[Number(s.trim())]);
check('101の雑魚 = カビの船員6種', mob101.join() === 'カビパン海賊,カビみかん砲手,カビハム見張り,カビもち甲板員,カビきのこ航海士,カビケーキ調理長', mob101.join());
for (const key of ['stage101', 'boss101']) {
  const m = config.match(new RegExp(`\\n  ${key}:\\s+'(audio/[^']+)'`));
  check(`${key} のBGMが設定されていて、ファイルが実在する`, !!m && (!fs.existsSync(path.join(root, 'audio')) || fs.existsSync(path.join(root, m[1]))));
}
check('STAGES には 101 を載せない(通常ステージの一覧・解放に混ざらない)', !/\{ no:101,/.test(config));
check('大事なアイテム(カビカビ船長の三角帽)がある', /101: \{ id: 'moldy-captain-hat'/.test(config));
check('図鑑の出現場所: ブルーチーズの精(60) = イベント(101)', /MONSTER_HOME_STAGE_EXTRA[^\n]*60: 101/.test(config));
check('図鑑は 100 以上の番号を「イベント」と表示する', /function formatStageLabel[\s\S]{0,120}'イベント'/.test(config) && read('js/island-dex.ts').includes('formatStageLabel('));
check('戦闘の画面の見出しに、イベントのステージ名を使う', read('js/battle-ui.ts').includes('EVENT_STAGE_NAMES[currentStageNo'));
for (const n of NEW) {
  check(`${n} の鮮度の設定がある`, new RegExp(`'${n}':\\s+\\{ deadlineType`).test(config));
}
check('カビカビ船長のボスのセリフがある', /\n  'カビカビ船長': \{\n    attack:/.test(config));
for (const key of ['stage101FloorIntro', 'stage101BossIntro', 'stage101BossVictory', 'stage101FinalVictory']) {
  check(`ストーリー ${key} がある`, new RegExp(`\\n  ${key}: \\[`).test(story));
}

console.log('\n[レベルが暴走しない]');
{
  const alias = eval('(' + config.match(/const STAGE_LEVEL_ALIAS[^=]*=\s*(\{[^}]*\})/)[1] + ')');
  // 2026/12/07 オアシス削除: 99 の読み替えは無い
  check('STAGE_LEVEL_ALIAS で 101 はステージ9相当・99は無い', alias[101] === 9 && alias[99] === undefined, JSON.stringify(alias));
  const ctx = { STAGE_LEVEL_ALIAS: alias, CAPTURE_LEVEL_BASE_STAGE1: 1, CAPTURE_LEVEL_PER_STAGE: 5, CAPTURE_LEVEL_BOSS_BONUS: 11, MAX_LEVEL: 100, Math, window: {} };
  vm.createContext(ctx);
  vm.runInContext(strip(sliceFn(config, 'calcCaptureLevel')) + '\n' + strip(sliceFn(read('js/maze-generate.ts'), 'rollDisplayLevelForStage')), ctx);
  check('捕獲レベル: ステージ101 = ステージ9と同じ', ctx.calcCaptureLevel(null, false, 101) === ctx.calcCaptureLevel(null, false, 9), `${ctx.calcCaptureLevel(null, false, 101)} vs ${ctx.calcCaptureLevel(null, false, 9)}`);
  check('捕獲レベル: ボスも 101 = ステージ9と同じ', ctx.calcCaptureLevel(null, true, 101) === ctx.calcCaptureLevel(null, true, 9));
  check('捕獲レベル: 通常ステージ(13)は今までどおり 1+5×12', ctx.calcCaptureLevel(null, false, 13) === 61);
  const lv = Array.from({ length: 200 }, () => ctx.window ? ctx.rollDisplayLevelForStage(101, false) : 0);
  const base9 = 1 + 5 * 8;
  check('敵の表示レベル: 101でも、ステージ9の ±15% の範囲に収まる(Lv500にならない)', lv.every(v => v >= Math.round(base9 * 0.85) && v <= Math.round(base9 * 1.15)), `${Math.min(...lv)}〜${Math.max(...lv)}`);
}

console.log('\n[難破船のクリア報酬]');
{
  const compost = { berries: 0, nuts: 0, growth: 0 };
  const win = { coins: 0, playerEquipInventory: [], getAllFighters: () => [], getCompostSaveState: () => compost, restoreCompostSaveState: (s) => Object.assign(compost, s), updateCurrencyUI() {}, saveGame() { win.saves = (win.saves || 0) + 1; } };
  const ctx = { eventGardenProgress: { wreckClears: 0, claimedWreckMilestones: [] }, updateEventGardenQuestHud() {}, window: win };
  win.window = win;
  vm.createContext(ctx);
  vm.runInContext(strip(sliceFn(eventSrc, 'scaleCoinForEvent') + sliceFn(eventSrc, 'ownsTravelerCharm') + sliceFn(eventSrc, 'grantEventChapterRewards') + sliceFn(eventSrc, 'grantEventWreckClearRewards')), ctx); // 報酬は章ごとの共通の関数(grantEventChapterRewards)を使う。旅人の守りの判定(ownsTravelerCharm)も含む
  const r1 = ctx.grantEventWreckClearRewards();
  check('1回目: 初回クリア扱いで 1200G・野いちご6・木の実5', r1.firstClear === true && win.coins === 1200 && compost.berries === 6 && compost.nuts === 5, JSON.stringify([win.coins, compost]));
  const r2 = ctx.grantEventWreckClearRewards();
  check('2回目: 初回ではなく 400G(合計1600G)', r2.firstClear === false && win.coins === 1600);
  const r3 = ctx.grantEventWreckClearRewards();
  check('3回目: 追加報酬(3回達成 +600G)が出る', r3.messages.length === 3 && win.coins === 1600 + 400 + 600 && ctx.eventGardenProgress.claimedWreckMilestones.includes(3), r3.messages.join('|'));
  check('3回目: 限定装備「旅人の守り」が渡る (2026/12/09 実り交換から移設)',
    r3.messages.some(m => m.includes('限定装備「旅人の守り」を手に入れた'))
    && win.playerEquipInventory.length === 1
    && win.playerEquipInventory[0].name === '旅人の守り'
    && win.playerEquipInventory[0].rarity === 4
    && win.playerEquipInventory[0].hpBonus === 30
    && win.playerEquipInventory[0].atkBonus === 8);
  ctx.grantEventWreckClearRewards();
  const r5 = ctx.grantEventWreckClearRewards();
  check('5回目: 追加報酬(5回達成)が出る', r5.messages.length === 2 && ctx.eventGardenProgress.claimedWreckMilestones.includes(5));
  for (let i = 0; i < 4; i++) ctx.grantEventWreckClearRewards();
  const r10 = ctx.grantEventWreckClearRewards();
  check('10回目: 追加報酬(10回達成)が出る', r10.messages.length === 2 && ctx.eventGardenProgress.claimedWreckMilestones.includes(10));
  const r11 = ctx.grantEventWreckClearRewards();
  check('11回目: 追加報酬は出ない(受け取り済み)', r11.messages.length === 1 && ctx.eventGardenProgress.claimedWreckMilestones.join() === '3,5,10');
  check('旅人の守りは1回だけ渡る', win.playerEquipInventory.filter(it => it.name === '旅人の守り').length === 1);
  check('報酬のたびにセーブされる', win.saves === 11, String(win.saves));
}

console.log('\n[ブルーチーズの精と戦闘後の流れ]');
{
  const enemyMocks = names.map(name => ({ name, color: 0xffffff, element: 'water', baseHp: 100 }));
  const log = { dialogues: [], toasts: [], levels: [], rewards: 0 };
  const ctx = {
    console, Math, Set, ENEMY_TYPES: enemyMocks, STORY: { stage101FinalVictory: ['x'], stage16FinalVictory: ['y'] },
    openedChestIds: new Set(), pendingRecruits: [], pendingDexNewRegistrations: [], currentStageNo: 101, currentMapMode: 'bossArena',
    showDialogueOnce: (key, lines, cb) => { log.dialogues.push(key); if (cb) cb(); },
    document: { getElementById: () => ({ style: {} }) },
  };
  ctx.window = ctx; ctx.globalThis = ctx;
  ctx.window.showToast = (m) => log.toasts.push(m);
  ctx.window.calcCaptureLevel = (rarity, boss, stage) => { log.levels.push(stage); return 30; };
  ctx.window.calcMaxMp = () => 40;
  ctx.window.calcRecruitStats = () => ({ maxHp: 200, hp: 160, atk: 30 });
  ctx.window.markMonsterCaught = () => true;
  ctx.window.grantEventWreckClearRewards = () => { log.rewards++; return { firstClear: log.rewards === 1, messages: ['報酬A', '報酬B'] }; };
  vm.createContext(ctx);
  const f = path.join(root, 'js/maze-stage14-16.ts');
  vm.runInContext(strip(fs.readFileSync(f, 'utf8'), 'js/maze-stage14-16.ts'), ctx, { filename: f });
  check('島の入口から呼ぶ setupStage101Floor1 が公開されている', typeof ctx.window.setupStage101Floor1 === 'function');
  let nextCalled = 0;
  ctx.runEventWreckFinale(() => { nextCalled++; });
  check('最後の会話(stage101FinalVictory)のあとに、クリア処理(next)が1回呼ばれる', nextCalled === 1 && log.dialogues.includes('stage101FinalVictory'));
  check('ブルーチーズの精が仲間リストに入った(1体)', ctx.pendingRecruits.length === 1 && ctx.pendingRecruits[0].fighter.name === 'ブルーチーズの精');
  check('レベルは、ステージ番号101を渡して計算される(→ ステージ9相当)', log.levels[0] === 101, String(log.levels));
  check('報酬のメッセージと「なかまになった」が表示される', ['報酬A', '報酬B', 'ブルーチーズの精が なかまに なった！'].every(m => log.toasts.includes(m)), log.toasts.join('|'));
  ctx.runEventWreckFinale(() => { nextCalled++; });
  check('2周目: 報酬は毎回もらえるが、ブルーチーズの精は二重に仲間にならない', log.rewards === 2 && ctx.pendingRecruits.length === 1 && nextCalled === 2);
  check('「仲間にした」記録が保存される場所(openedChestIds)に入る', ctx.openedChestIds.has('event-wreck-cheese-joined'));
  // 麹の精の仲間入りに影響していない
  ctx.currentStageNo = 16;
  ctx.grantKojiSprite();
  check('麹の精の仲間入りは今までどおり(別の記録)', ctx.pendingRecruits.length === 2 && ctx.pendingRecruits[1].fighter.name === '麹の精' && ctx.openedChestIds.has('stage16-koji-joined'));
}

console.log('\n[入口・戦闘後のつなぎ込み]');
// 2026/12/07 オアシス削除: 入口はステージ選択のイベントタブからの直接出発。
// 旧ハブ(船長の影→難破船出現)は廃止し、bossCleared は101解放保護のためだけに読む。
const islandStageSrc2 = read('js/island-stage.ts');
check('オアシスのハブ入口(影・難破船出現・乗りこみ)が残っていない',
  !eventSrc.includes('buildEventWreck') && !eventSrc.includes('enterEventWreck') && !eventSrc.includes("target = 'wreck'"));
check('101の解放保護: ステージ9クリア/旧影撃破/難破船クリアのいずれかで開く',
  islandStageSrc2.includes('return cleared(9) || !!(garden && (garden.bossCleared || (garden.wreckClears || 0) >= 1));'));
check('イベント出発は解放チェックを通る',
  islandStageSrc2.includes('isEventStageUnlocked(selectedEventStageNo)') && islandStageSrc2.includes('commitStageEntryDeparture'));
check('難破船のクリア回数が、保存・読み込みの両方に入る',
  eventSrc.includes('wreckClears: Math.max(0, Math.floor(eventGardenProgress.wreckClears || 0))') && eventSrc.includes('wreckClears: Math.max(0, Math.floor(Number(raw.wreckClears) || 0))'));
check('旧セーブ(難破船の項目が無い)でも 0 から始まる', eventSrc.includes('Number(raw.wreckClears) || 0') && eventSrc.includes('Array.isArray(raw.claimedWreckMilestones)'));
check('ボス撃破後、ステージ101なら 報酬+ブルーチーズ の流れへ進む', read('js/battle-commands.ts').includes("currentStageNo === 101 && currentMapMode === 'bossArena'") && read('js/battle-commands.ts').includes('window.runEventWreckFinale(() => releaseBossFallThen(finishClear))'));
check('モデルファイルが index.html・main.ts・tsconfig・sw.js に登録されている',
  read('index.html').includes('js/models-event-wreck.ts') && read('src/main.ts').includes("'js/models-event-wreck.ts'") && read('tsconfig.json').includes('js/models-event-wreck.ts') && read('sw.js').includes('./js/models-event-wreck.js'));

console.log('\n[5体のモデル]');
{
  const ctx = { console, Math }; ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx; vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(root, 'js/vendor/three.min.js'), 'utf8'), ctx);
  for (const pre of ['js/models-common.ts', 'js/models-event-wreck.ts']) {
    const pf = path.join(root, pre);
    vm.runInContext(transformSync(pf, fs.readFileSync(pf, 'utf8')).code, ctx, { filename: pf });
  }
  const heights = {};
  for (const fn of ['buildMoldyBreadPirate', 'buildMoldyMandarinGunner', 'buildMoldyHamLookout', 'buildMoldyCaptain', 'buildBlueCheeseSprite']) {
    const m = ctx[fn]();
    let meshes = 0; m.traverse(o => { if (o.isMesh) meshes++; });
    const box = new ctx.THREE.Box3().setFromObject(m);
    heights[fn] = box.max.y - box.min.y;
    check(`${fn} が組み立てられる(メッシュ ${meshes}個・高さ ${heights[fn].toFixed(2)})`, meshes >= 15 && heights[fn] > 0.6 && heights[fn] < 3.5);
  }
  check('ボス(カビカビ船長)が、通常の敵より大きい', ['buildMoldyBreadPirate', 'buildMoldyMandarinGunner', 'buildMoldyHamLookout', 'buildBlueCheeseSprite'].every(f => heights.buildMoldyCaptain > heights[f] * 1.4));
}

console.log(`\n結果: ${passed} 合格 / ${failed} 失敗`);
process.exit(failed ? 1 : 0);
