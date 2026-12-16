/*
  イベント第2章「忘れられた倉庫」のテスト (2026/11/21 追加)
   ・敵5体(期限切れ缶づめ兵・期限切れおべんとう兵・期限切れ卵兵・たな卸し大佐・梅干しの精)の登録と弱点
   ・ステージ番号102の表(ボス・雑魚・BGM・ストーリー・大事なアイテム・強さの目安・図鑑)
   ・「賞味期限(best)と消費期限(use)」の設定が、ゲームの鮮度の設定にそのまま使われている
   ・倉庫のクリア報酬(難破船とは別に数える)と、梅干しの精が1回だけ仲間になる
   ・島の入口(難破船を1回クリアすると開く)から迷路・戦闘後への接続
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

console.log('\n[敵の登録] idx 61〜65');
const NEW = ['期限切れ缶づめ兵', '期限切れおべんとう兵', '期限切れ卵兵', 'たな卸し大佐', '梅干しの精'];
check('ENEMY_TYPES の61〜65番が設計どおりの5体', NEW.every((n, i) => names[61 + i] === n), names.slice(61, 66).join(','));
check('敵の名前に重複がない', new Set(names).size === names.length);
check('缶づめ兵は炎(=弱点はミネラル)', elementOf('期限切れ缶づめ兵') === 'fire');
check('おべんとう兵は闇(=弱点は炭水化物)', elementOf('期限切れおべんとう兵') === 'dark');
check('卵兵は自然(=弱点はたんぱく質)', elementOf('期限切れ卵兵') === 'nature');
check('ボス(たな卸し大佐)の弱点はビタミンで、定義が重複していない', /'たな卸し大佐': \{ nutrient: 'vitamin'/.test(stomach) && (stomach.match(/'たな卸し大佐':/g) || []).length === 1);
check('3種の雑魚の弱点がばらばら(栄養を切りかえて戦う)', new Set(['期限切れ缶づめ兵', '期限切れおべんとう兵', '期限切れ卵兵'].map(elementOf)).size === 3);
check('梅干しの精は仲間(つかまえられる)で、進化形は無い', !/uncatchable/.test(entries[65]) && !/evolvedName/.test(entries[65]));
check('ボスは miniboss(catchMod 0.45)', /captureRarityTier: 'miniboss'/.test(entries[64]) && /catchMod: 0\.45/.test(entries[64]));

console.log('\n[ステージ番号102の表]');
const bossMap = Object.fromEntries([...config.match(/const STAGE_BOSS_TYPE_IDX[^\n]*\{([^}]*)\}/)[1].matchAll(/(\d+):\s*(\d+)/g)].map(m => [m[1], Number(m[2])]));
check('102のボス = たな卸し大佐', names[bossMap[102]] === 'たな卸し大佐', String(bossMap[102]));
const mobBlock = config.slice(config.indexOf('const STAGE_MOB_TYPE_IDX'));
const mob102 = (mobBlock.match(/\n  102: \[([^\]]*)\]/) || [, ''])[1].split(',').map(s => names[Number(s.trim())]);
check('102の雑魚 = 缶づめ兵・おべんとう兵・卵兵・ゆでたまごぼうや', mob102.join() === '期限切れ缶づめ兵,期限切れおべんとう兵,期限切れ卵兵,ゆでたまごぼうや', mob102.join());
for (const key of ['stage102', 'boss102']) {
  const m = config.match(new RegExp(`\\n  ${key}:\\s+'(audio/[^']+)'`));
  check(`${key} のBGMが設定されていて、ファイルが実在する`, !!m && (!fs.existsSync(path.join(root, 'audio')) || fs.existsSync(path.join(root, m[1]))));
}
check('STAGES には 102 を載せない(通常ステージの一覧・解放に混ざらない)', !/\{ no:102,/.test(config));
check('大事なアイテム(たな卸し大佐の期限切れスタンプ)がある', /102: \{ id: 'colonel-expired-stamp'/.test(config));
check('図鑑の出現場所: 梅干しの精(65) = イベント(102)', /MONSTER_HOME_STAGE_EXTRA[^\n]*65: 102/.test(config));
check('戦闘の見出し用のステージ名がある', /EVENT_STAGE_NAMES[^\n]*102: '忘れられた倉庫'/.test(config));
check('強さの目安は、ステージ11相当(第1章より少し上)', /STAGE_LEVEL_ALIAS[^\n]*102: 11/.test(config));
{
  const alias = eval('(' + config.match(/const STAGE_LEVEL_ALIAS[^=]*=\s*(\{[^}]*\})/)[1] + ')');
  const ctx = { STAGE_LEVEL_ALIAS: alias, CAPTURE_LEVEL_BASE_STAGE1: 1, CAPTURE_LEVEL_PER_STAGE: 5, CAPTURE_LEVEL_BOSS_BONUS: 11, MAX_LEVEL: 100, Math, window: {} };
  vm.createContext(ctx);
  vm.runInContext(strip(sliceFn(config, 'calcCaptureLevel')) + '\n' + strip(sliceFn(read('js/maze-generate.ts'), 'rollDisplayLevelForStage')), ctx);
  check('捕獲レベル: ステージ102 = ステージ11と同じ', ctx.calcCaptureLevel(null, false, 102) === ctx.calcCaptureLevel(null, false, 11));
  const lv = Array.from({ length: 200 }, () => ctx.rollDisplayLevelForStage(102, false));
  const base = 1 + 5 * 10;
  check('敵の表示レベル: 102でも、ステージ11の ±15% の範囲に収まる', lv.every(v => v >= Math.round(base * 0.85) && v <= Math.round(base * 1.15)), `${Math.min(...lv)}〜${Math.max(...lv)}`);
}

console.log('\n[賞味期限と消費期限(ゲームの鮮度の設定)]');
const deadline = (n) => (config.match(new RegExp(`'${n}':\\s+\\{ deadlineType: '(\\w+)'`)) || [])[1];
check('お弁当(おべんとう兵)は「消費期限(use)」 = 安全の期限・短い', deadline('期限切れおべんとう兵') === 'use');
check('缶づめ・卵・保存食(梅干し)・大佐は「賞味期限(best)」', ['期限切れ缶づめ兵', '期限切れ卵兵', '梅干しの精', 'たな卸し大佐'].every(n => deadline(n) === 'best'));
{
  const ms = (n, k) => { const m = config.match(new RegExp(`'${n}':\\s+\\{[^}]*${k}: (\\d+) \\* (HOUR|MINUTE)_MS`)); return m ? Number(m[1]) * (m[2] === 'HOUR' ? 60 : 1) : NaN; };
  check('日持ちの長さ: 缶づめ・梅干し(保存食) > 卵 > お弁当', ms('期限切れ缶づめ兵', 'useByMs') > ms('期限切れ卵兵', 'useByMs') && ms('梅干しの精', 'useByMs') > ms('期限切れ卵兵', 'useByMs') && ms('期限切れ卵兵', 'useByMs') > ms('期限切れおべんとう兵', 'useByMs'));
}
check('たな卸し大佐のボスのセリフがある', /\n  'たな卸し大佐': \{\n    attack:/.test(config));
for (const key of ['stage102FloorIntro', 'stage102BossIntro', 'stage102BossVictory', 'stage102FinalVictory']) {
  check(`ストーリー ${key} がある`, new RegExp(`\\n  ${key}: \\[`).test(story));
}
check('ストーリーで、賞味期限=おいしく食べられる目安・消費期限=安全に食べられる期限 を教える', story.includes('「賞味期限」は、おいしく食べられる目安') && story.includes('「消費期限」は、安全に食べられる期限'));
check('ストーリーで、開けたものは早めに食べる、と教える', story.includes('開けたものは、期限にかかわらず早めに食べる'));

console.log('\n[倉庫のクリア報酬と梅干しの精]');
{
  const compost = { berries: 0, nuts: 0, growth: 0 };
  const win = { coins: 0, getCompostSaveState: () => compost, restoreCompostSaveState: (s) => Object.assign(compost, s), updateCurrencyUI() {}, saveGame() {} };
  const ctx = { eventGardenProgress: { wreckClears: 0, claimedWreckMilestones: [], warehouseClears: 0, claimedWarehouseMilestones: [] }, updateEventGardenQuestHud() {}, window: win };
  win.window = win;
  vm.createContext(ctx);
  vm.runInContext(strip(sliceFn(eventSrc, 'scaleCoinForEvent') + sliceFn(eventSrc, 'grantEventChapterRewards') + sliceFn(eventSrc, 'grantEventWreckClearRewards') + sliceFn(eventSrc, 'grantEventWarehouseClearRewards')), ctx);
  const r1 = ctx.grantEventWarehouseClearRewards();
  check('倉庫の初回: 1800G・野いちご8・木の実6(難破船の初回より大きい)', r1.firstClear === true && win.coins === 1800 && compost.berries === 8 && compost.nuts === 6, JSON.stringify([win.coins, compost]));
  check('メッセージに「倉庫クリア」と出る', r1.messages[0].startsWith('倉庫クリア！'), r1.messages[0]);
  const r2 = ctx.grantEventWarehouseClearRewards();
  check('2回目: 初回ではなく 600G', r2.firstClear === false && win.coins === 2400);
  const r3 = ctx.grantEventWarehouseClearRewards();
  check('3回目: 追加報酬(3回達成 +900G)', r3.messages.length === 2 && win.coins === 2400 + 600 + 900 && ctx.eventGardenProgress.claimedWarehouseMilestones.includes(3), r3.messages.join('|'));
  check('倉庫の回数は、難破船の回数とは別に数える', ctx.eventGardenProgress.warehouseClears === 3 && ctx.eventGardenProgress.wreckClears === 0 && ctx.eventGardenProgress.claimedWreckMilestones.length === 0);
  const w1 = ctx.grantEventWreckClearRewards();
  check('難破船の初回は今までどおり(1200G)で、倉庫に影響しない', w1.firstClear === true && ctx.eventGardenProgress.wreckClears === 1 && ctx.eventGardenProgress.warehouseClears === 3);
  for (let i = 0; i < 2; i++) ctx.grantEventWarehouseClearRewards();
  check('5回目: 追加報酬(5回達成)', ctx.eventGardenProgress.claimedWarehouseMilestones.includes(5));
  for (let i = 0; i < 5; i++) ctx.grantEventWarehouseClearRewards();
  check('10回目: 追加報酬(10回達成)が出て、3・5・10がそろう', ctx.eventGardenProgress.claimedWarehouseMilestones.join() === '3,5,10');
  const n = ctx.eventGardenProgress.claimedWarehouseMilestones.length;
  ctx.grantEventWarehouseClearRewards();
  check('11回目: 追加報酬は出ない(受け取り済み)', ctx.eventGardenProgress.claimedWarehouseMilestones.length === n);
}
{
  const enemyMocks = names.map(name => ({ name, color: 0xffffff, element: 'water', baseHp: 100 }));
  const log = { dialogues: [], toasts: [], levels: [], rewards: 0 };
  const ctx = {
    console, Math, Set, ENEMY_TYPES: enemyMocks, STORY: { stage101FinalVictory: ['a'], stage102FinalVictory: ['b'] },
    openedChestIds: new Set(), pendingRecruits: [], pendingDexNewRegistrations: [], currentStageNo: 102, currentMapMode: 'bossArena',
    showDialogueOnce: (key, lines, cb) => { log.dialogues.push(key); if (cb) cb(); },
    document: { getElementById: () => ({ style: {} }) },
  };
  ctx.window = ctx; ctx.globalThis = ctx;
  ctx.window.showToast = (m) => log.toasts.push(m);
  ctx.window.calcCaptureLevel = (rarity, boss, stage) => { log.levels.push(stage); return 40; };
  ctx.window.calcMaxMp = () => 40;
  ctx.window.calcRecruitStats = () => ({ maxHp: 200, hp: 160, atk: 30 });
  ctx.window.markMonsterCaught = () => true;
  ctx.window.grantEventWarehouseClearRewards = () => { log.rewards++; return { firstClear: log.rewards === 1, messages: ['倉庫報酬'] }; };
  ctx.window.grantEventWreckClearRewards = () => ({ firstClear: true, messages: ['難破船報酬'] });
  vm.createContext(ctx);
  const f = path.join(root, 'js/maze-stage14-16.ts');
  vm.runInContext(strip(fs.readFileSync(f, 'utf8'), 'js/maze-stage14-16.ts'), ctx, { filename: f });
  check('島の入口から呼ぶ setupStage102Floor1 が公開されている', typeof ctx.window.setupStage102Floor1 === 'function');
  let next = 0;
  ctx.runEventWarehouseFinale(() => { next++; });
  check('最後の会話(stage102FinalVictory)のあとに、クリア処理(next)が1回呼ばれる', next === 1 && log.dialogues.includes('stage102FinalVictory'));
  check('梅干しの精が仲間リストに入った(1体)', ctx.pendingRecruits.length === 1 && ctx.pendingRecruits[0].fighter.name === '梅干しの精');
  check('レベルは、ステージ番号102を渡して計算される(→ ステージ11相当)', log.levels[0] === 102, String(log.levels));
  check('報酬と「なかまになった」が表示される', ['倉庫報酬', '梅干しの精が なかまに なった！'].every(m => log.toasts.includes(m)), log.toasts.join('|'));
  ctx.runEventWarehouseFinale(() => { next++; });
  check('2周目: 報酬は毎回もらえるが、梅干しの精は二重に仲間にならない', log.rewards === 2 && ctx.pendingRecruits.length === 1 && next === 2);
  check('「仲間にした」記録は、ブルーチーズの精(第1章)とは別', ctx.openedChestIds.has('event-warehouse-ume-joined') && !ctx.openedChestIds.has('event-wreck-cheese-joined'));
  ctx.currentStageNo = 101;
  ctx.runEventWreckFinale(() => {});
  check('第1章のブルーチーズの精も、今までどおり仲間になる(別の記録)', ctx.pendingRecruits.length === 2 && ctx.pendingRecruits[1].fighter.name === 'ブルーチーズの精');
}

console.log('\n[島の入口・戦闘後のつなぎ込み]');
// 2026/12/07 オアシス削除: 倉庫の入口はステージ選択のイベントタブからの直接出発。
// 解放は相当ステージ(11)クリア、または倉庫クリア済み保護。
const islandStageSrcW = read('js/island-stage.ts');
check('オアシスのハブ入口(倉庫の建物・乗りこみ)が残っていない',
  !eventSrc.includes('buildEventWarehouse') && !eventSrc.includes('enterEventWarehouse') && !eventSrc.includes("target = 'warehouse'"));
check('102の解放: ステージ11クリアまたは倉庫クリア済み保護',
  islandStageSrcW.includes('return cleared(11) || !!(garden && (garden.warehouseClears || 0) >= 1);'));
check('イベント出発は解放チェックを通る',
  islandStageSrcW.includes('isEventStageUnlocked(selectedEventStageNo)') && islandStageSrcW.includes('commitStageEntryDeparture'));
check('倉庫のクリア回数が、保存・読み込みの両方に入る(旧セーブは0から)',
  eventSrc.includes('warehouseClears: Math.max(0, Math.floor(eventGardenProgress.warehouseClears || 0))') && eventSrc.includes('warehouseClears: Math.max(0, Math.floor(Number(raw.warehouseClears) || 0))') && eventSrc.includes('Array.isArray(raw.claimedWarehouseMilestones)'));
check('ボス撃破後、ステージ102なら 報酬+梅干しの精 の流れへ進む', read('js/battle-commands.ts').includes("currentStageNo === 102 && currentMapMode === 'bossArena'") && read('js/battle-commands.ts').includes('window.runEventWarehouseFinale(() => releaseBossFallThen(finishClear))'));
check('迷路のテーマ表の敵の名前が、実在する敵と一致する', (() => {
  const blk = maze.slice(maze.indexOf('\n  102: {'));
  const boss = (blk.match(/bossName: '([^']+)'/) || [])[1];
  const mobs = [...(blk.match(/mobNames: \[([^\]]*)\]/) || [, ''])[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
  return names[bossMap[102]] === boss && mobs.join() === mob102.join();
})());

console.log('\n[5体のモデル]');
{
  const ctx = { console, Math }; ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx; vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(root, 'js/vendor/three.min.js'), 'utf8'), ctx);
  for (const pre of ['js/models-common.ts', 'js/models-event-wreck.ts']) {
    const pf = path.join(root, pre);
    vm.runInContext(transformSync(pf, fs.readFileSync(pf, 'utf8')).code, ctx, { filename: pf });
  }
  const heights = {};
  for (const fn of ['buildExpiredCanSoldier', 'buildExpiredBentoSoldier', 'buildExpiredEggGuard', 'buildInventoryColonel', 'buildUmeboshiSprite']) {
    const m = ctx[fn]();
    let meshes = 0; m.traverse(o => { if (o.isMesh) meshes++; });
    const box = new ctx.THREE.Box3().setFromObject(m);
    heights[fn] = box.max.y - box.min.y;
    check(`${fn} が組み立てられる(メッシュ ${meshes}個・高さ ${heights[fn].toFixed(2)})`, meshes >= 15 && heights[fn] > 0.6 && heights[fn] < 3.5);
  }
  check('ボス(たな卸し大佐)が、通常の敵より大きい', ['buildExpiredCanSoldier', 'buildExpiredBentoSoldier', 'buildExpiredEggGuard', 'buildUmeboshiSprite'].every(f => heights.buildInventoryColonel > heights[f] * 1.4));
}

console.log(`\n結果: ${passed} 合格 / ${failed} 失敗`);
process.exit(failed ? 1 : 0);
