// 実りのオアシス完全削除 (2026/12/07 ユーザー決定) の回帰テスト
//  ・オアシスへの入口が無い (港・ステージ名・レベル読み替え・上陸処理)
//  ・旧セーブ (オアシス項目入り) の読み込みで壊れず、項目は捨てられる
//  ・カビ系 (56〜59) は捕獲不可のまま海の敵船に出る (船長は第4海域のみ)
//  ・報酬の入手先が残っている (実り交換・イベント報酬・旅人の守り)
//  ・イベントステージ101〜104 と試練は残っている
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');

let passed = 0;
let failed = 0;
function check(name, condition) {
  if (condition) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}`); }
}

const eventSrc = read('js/event-stage.ts');
const sailingSrc = read('js/sailing.ts');
const configSrc = read('js/config.ts');
const islandStageSrc = read('js/island-stage.ts');
const discoverySrc = read('js/island-discovery.ts');
const enemyTypesSrc = read('js/models-enemy-types.ts');
const loreSrc = read('js/monster-lore.ts');
const saveSrc = read('js/save.ts');

/* ---------- 1. 入口が無い ---------- */
console.log('\n[1] オアシスへの入口が無い');
{
  check('港の定義に 99 が無い', !/stageNo:\s*99/.test(sailingSrc));
  check('オアシス島の装飾関数が無い', !sailingSrc.includes('decorateSailOasisIsland'));
  check('上陸処理に 99 の分岐が無い', !sailingSrc.includes('port.stageNo === 99'));
  check('EVENT_STAGE_NAMES に 99 が無い', !/99:\s*'実りのオアシス'/.test(configSrc));
  check('STAGE_LEVEL_ALIAS に 99 が無い', !/STAGE_LEVEL_ALIAS[^;]*99:/.test(configSrc));
  check('オアシスの setup/leave/update 関数が無い',
    !eventSrc.includes('function setupEventStageGarden')
    && !eventSrc.includes('function leaveEventGardenStage')
    && !eventSrc.includes('function updateEventStageGarden'));
  check('イベントタブにオアシスカードが無い', !islandStageSrc.includes("stage-item-text\">実りのオアシス"));
  check('selectEventStage (オアシス選択) が無い', !islandStageSrc.includes('function selectEventStage('));
  check('出発処理に 99 の発見ゲートが無い', !islandStageSrc.includes('selectedEventStageNo === null ? 99'));
  check('オアシスの敵・宝箱・日替わり目標の仕組みが無い',
    !eventSrc.includes('defeatEventGardenFoe')
    && !eventSrc.includes('eventGardenChest')
    && !eventSrc.includes('dailyGoalClaimed'));
  check('イベントステージ101〜104 は残っている',
    [101, 102, 103, 104].every((no) => configSrc.includes(`${no}:`)));
}

/* ---------- 2. 旧セーブ互換 ---------- */
console.log('\n[2] 旧セーブ互換');
{
  const start = eventSrc.indexOf('let eventGardenProgress');
  const end = eventSrc.indexOf('(window as any).getEventGardenSaveState');
  check('進行データのブロックを抽出できる', start >= 0 && end > start);
  const code = transformSync('oasis-removed-save-extract.ts', eventSrc.slice(start, end)).code;
  const sandbox = { window: {}, console };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  const run = (expr) => vm.runInContext(expr, sandbox);
  // オアシス時代のセーブ (討伐数・日替わり・マイルストーン入り) を読ませる
  run(`restoreEventGardenSaveState({
    piratesDefeated: 42, bossWins: 5, bossCleared: true,
    claimedMilestones: [5, 15], claimedBossMilestones: [3],
    killsSinceBoss: 2, dailyDate: '2026-12-06', dailyDefeats: 4, dailyGoalClaimed: true,
    wreckClears: 3, claimedWreckMilestones: [3]
  })`);
  const state = run('getEventGardenSaveState()');
  check('旧セーブを読んでも壊れない', !!state && typeof state === 'object');
  check('オアシス項目は捨てられる',
    state.piratesDefeated === undefined && state.bossWins === undefined
    && state.claimedMilestones === undefined && state.dailyGoalClaimed === undefined);
  check('bossCleared は101解放保護のため残る', state.bossCleared === true);
  check('章のクリア回数は残る', state.wreckClears === 3);
  check('save.ts の型からオアシス項目が外れている',
    !/eventGarden\?:\s*\{[^}]*piratesDefeated/.test(saveSrc));
  check('薬の補償呼び出しが外れている', !saveSrc.includes('grantEventGardenPotionCompensation'));
}

/* ---------- 3. カビ系の移設と捕獲不可 ---------- */
console.log('\n[3] カビ系の移設と捕獲不可');
{
  // 種族定義: 56〜59 が uncatchable
  const typeLines = enemyTypesSrc.split('\n').filter((l) => /name:\s*'カビ/.test(l));
  check('カビ系4種が定義されている', typeLines.length >= 4);
  check('カビ系4種すべて uncatchable', typeLines.slice(0, 4).every((l) => l.includes('uncatchable: true')));
  check('ブルーチーズの精は捕獲不可ではない (仲間化はクリア報酬)',
    !enemyTypesSrc.split('\n').find((l) => l.includes("name: 'ブルーチーズの精'"))?.includes('uncatchable'));

  // 海の敵船: 第3・第4海域に海賊、船長(59)は第4海域の lead のみ
  const areasBlock = sailingSrc.slice(sailingSrc.indexOf('SAIL_SEA_ENEMY_AREAS'), sailingSrc.indexOf('SAIL_PIRATE_TYPE_IDX'));
  check('第3海域の敵船にカビ海賊がいる', /areaId:\s*3,[^}]*leadPool:\s*\[56, 57, 58, 77, 78, 79\]/.test(areasBlock));
  check('第4海域の敵船にカビカビ船長(59)がいる', /areaId:\s*4,[^}]*leadPool:\s*\[[^\]]*59[^\]]*\]/.test(areasBlock));
  check('船長は第3海域には出ない (序盤〜中盤の強さの壁を作らない)',
    !/areaId:\s*3,[^}]*59/.test(areasBlock));
  check('敵のステータス数値は変更されていない',
    enemyTypesSrc.includes("name: 'カビカビ船長'") && /カビカビ船長'[^}]*baseHp: 360/.test(enemyTypesSrc));

  // 図鑑設定: 撃破経路で開く。過去に捕獲した個体がいる場合は捕獲経路を保つ
  check('図鑑設定の撃破ステージにカビ系→101 が入っている',
    loreSrc.includes("'カビパン海賊': 101") && loreSrc.includes("'カビカビ船長': 101"));
  check('捕獲済み個体がいる場合は捕獲経路の解放を保つ',
    loreSrc.includes('uncatchable && !facts.caught'));
}

/* ---------- 4. 報酬の入手先 ---------- */
console.log('\n[4] 報酬の入手先が残っている');
{
  check('実りの物々交換は削除されている (2026/12/09)', !eventSrc.includes('HARVEST_TRADES') && !eventSrc.includes('openHarvestTradeModal') && !eventSrc.includes('function showEventHelpDialogue'));
  // 2026/12/09 夜間点検で修正: 付与判定はマイルストーン分岐の外(クリア数≧3・未付与記録なし)に移した。
  // 旧セーブ(3回分を受取済み)でも入手できるようにするため。挙動の検証は test_traveler_charm_grant.js。
  check('旅人の守り (限定装備) は難破船3回クリア報酬で手に入る', eventSrc.includes("kind === 'wreck' && progress.wreckClears >= 3") && eventSrc.includes('travelerCharmGranted') && eventSrc.includes('限定装備「旅人の守り」を手に入れた'));
  check('旅のひろい屋は削除されている', !discoverySrc.includes('forageNpc'));
  check('タケオの用件 (さかなをあげる) の配線がある',
    read('js/island-scene.ts').includes('talkToTakeoErrand'));
  check('タケオの用件が公開されている', eventSrc.includes('(window as any).talkToTakeoErrand = talkToTakeoErrand'));
  check('タケオの用件は「さかなを あげる」と「やめる」だけ',
    eventSrc.includes("label: 'さかなを あげる'") && eventSrc.includes("label: 'やめる'")
    && !eventSrc.includes("label: '実りを交換する'") && !eventSrc.includes("label: 'イベントの話を聞く'"));
  check('初回の会話で丘の木の実ポイントが開く', eventSrc.includes('islandForageQuestAccepted = true'));
  check('イベント章の報酬 (コイン・野いちご・木の実) が残っている',
    eventSrc.includes('grantEventChapterRewards') && eventSrc.includes('berries: 6, nuts: 5'));
  check('101クリアでブルーチーズの精が仲間になる経路が残っている',
    read('js/maze-stage14-16.ts').includes("grantRecruitByName('ブルーチーズの精',"));
}

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
