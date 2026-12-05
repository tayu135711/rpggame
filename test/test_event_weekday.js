// 曜日イベント Phase 1 (2026/12/05) の回帰テスト
//  ・イベント101〜104は Asia/Tokyo の曜日で入口が開閉する
//    (月・木=101 / 火・金=102 / 水・土=103 / 日曜=全部。104 は日曜だけ)
//  ・曜日ゲートは既存の解放条件の上に重ねる追加条件で、判定は「入口を開く瞬間」
//    だけ。入場済みのステージからは日付またぎで追い出さない
//  ・日次お知らせは1日1回だけ。釣り大会の日は大会側が文面を合成して1本で出す
//  ・旧セーブ(weekdayNoticeDay 無し)でも壊れない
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
const islandStageSrc = read('js/island-stage.ts');
const fishingSrc = read('js/fishing-tournament.ts');

/* ---------- 1. 曜日ロジックの実行 ---------- */
console.log('\n[1] 曜日ゲートのロジック (event-stage.ts から抽出)');
{
  const start = eventSrc.indexOf('const EVENT_WEEKDAY_NAMES');
  const markEnd = eventSrc.indexOf('function markEventWeekdayNoticeShown');
  const end = eventSrc.indexOf('\n}\n', markEnd) + 3;
  check('曜日ブロックを抽出できる', start >= 0 && markEnd > start && end > markEnd);
  const code = transformSync('event-weekday-extract.ts', eventSrc.slice(start, end)).code;

  let saveCalls = 0;
  const sandbox = {
    window: { FEATURE_FLAGS: { allEventStages: false } },
    console,
    Date,
    Intl,
    EVENT_STAGE_NAMES: { 101: 'カビた難破船', 102: '忘れられた倉庫', 103: 'おかし工房の市場', 104: '星くず宇宙ステーション' },
    eventGardenProgress: { weekdayNoticeDay: '' },
    saveGame: () => { saveCalls++; },
    getEventGardenToday: () => '2026-12-07', // 月曜日
    isEventStageUnlocked: () => true,
  };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  const run = (expr) => vm.runInContext(expr, sandbox);
  const wd = (d) => run(`getEventWeekdayFromDate('${d}')`);
  const open = (no, d) => run(`isEventStageOpenOnWeekday(${no}, '${d}')`);

  // 曜日導出 (2026-12-05 は土曜、実カレンダーで確認済み)
  check('2026-12-05 は土曜(6)', wd('2026-12-05') === 6);
  check('2026-12-06 は日曜(0)', wd('2026-12-06') === 0);
  check('2026-12-07 は月曜(1)', wd('2026-12-07') === 1);
  check('2026-12-08 は火曜(2)', wd('2026-12-08') === 2);
  check('2026-12-09 は水曜(3)', wd('2026-12-09') === 3);
  check('2026-12-10 は木曜(4)', wd('2026-12-10') === 4);
  check('2026-12-11 は金曜(5)', wd('2026-12-11') === 5);
  check('2025-01-01 は水曜(3)', wd('2025-01-01') === 3);

  // 各曜日の開閉表
  const week = {
    '2026-12-07': [101],          // 月
    '2026-12-08': [102],          // 火
    '2026-12-09': [103],          // 水
    '2026-12-10': [101],          // 木
    '2026-12-11': [102],          // 金
    '2026-12-12': [103],          // 土
    '2026-12-06': [101, 102, 103, 104], // 日は全部
  };
  for (const [date, openNos] of Object.entries(week)) {
    for (const no of [101, 102, 103, 104]) {
      check(`${date} に ${no} は ${openNos.includes(no) ? '開く' : '閉まる'}`, open(no, date) === openNos.includes(no));
    }
  }

  // 日付省略時は getEventGardenToday (スタブ=月曜) で判定する
  check('日付省略時はきょう(月曜)で判定し 101 が開く', run('isEventStageOpenOnWeekday(101)') === true);
  check('日付省略時はきょう(月曜)で判定し 102 は閉まる', run('isEventStageOpenOnWeekday(102)') === false);

  // 全解放フラグのときは曜日ゲートも素通し
  sandbox.window.FEATURE_FLAGS.allEventStages = true;
  check('allEventStages のときは月曜でも 104 が開く', open(104, '2026-12-07') === true);
  check('allEventStages のときは火曜でも 101 が開く', open(101, '2026-12-08') === true);
  sandbox.window.FEATURE_FLAGS.allEventStages = false;

  // つぎに開く曜日
  const next = (no, d) => run(`getEventStageNextOpenWeekdayName(${no}, '${d}')`);
  check('月曜から 102 の次回は火曜日', next(102, '2026-12-07') === '火曜日');
  check('月曜から 104 の次回は日曜日', next(104, '2026-12-07') === '日曜日');
  check('水曜から 101 の次回は木曜日', next(101, '2026-12-09') === '木曜日');
  check('土曜から 102 の次回は日曜日(全部開く)', next(102, '2026-12-12') === '日曜日');
  check('金曜から 103 の次回は土曜日', next(103, '2026-12-11') === '土曜日');
  check('日曜から 101 の次回は月曜日', next(101, '2026-12-06') === '月曜日');

  // お知らせ文面
  const notice = (d, unlocked) => run(`getEventWeekdayNoticeText('${d}', ${JSON.stringify(unlocked)})`);
  const all = [101, 102, 103, 104];
  check('月曜は海賊デーの文面', (notice('2026-12-07', all) || '').includes('海賊デー') && notice('2026-12-07', all).includes('カビた難破船'));
  check('火曜は倉庫デーの文面', (notice('2026-12-08', all) || '').includes('倉庫デー'));
  check('水曜は市場デーの文面', (notice('2026-12-09', all) || '').includes('市場デー'));
  check('日曜は全部解放の文面', (notice('2026-12-06', all) || '').includes('日曜') && notice('2026-12-06', all).includes('星くずステーション'));
  check('月曜に 101 が未解放なら文面なし', notice('2026-12-07', [102, 103, 104]) === null);
  check('火曜に 102 が未解放なら文面なし', notice('2026-12-08', [101, 103, 104]) === null);
  check('解放済みが無ければどの曜日も文面なし', notice('2026-12-06', []) === null && notice('2026-12-07', []) === null);
  check('104 だけ解放済みでも日曜は文面あり', (notice('2026-12-06', [104]) || '').includes('日曜'));
  check('104 だけ解放済みだと平日は文面なし', notice('2026-12-07', [104]) === null);

  // お知らせ済みの記録
  run(`markEventWeekdayNoticeShown('2026-12-07')`);
  check('mark で weekdayNoticeDay が立つ', sandbox.eventGardenProgress.weekdayNoticeDay === '2026-12-07');
  check('mark でセーブが呼ばれる', saveCalls === 1);
}

/* ---------- 2. セーブ互換 (旧セーブに weekdayNoticeDay が無い) ---------- */
console.log('\n[2] セーブ互換');
{
  const start = eventSrc.indexOf('let eventGardenProgress');
  const end = eventSrc.indexOf('(window as any).getEventGardenSaveState');
  check('進行データのブロックを抽出できる', start >= 0 && end > start);
  const code = transformSync('event-garden-save-extract.ts', eventSrc.slice(start, end)).code;
  const sandbox = {
    window: {},
    console,
    updateEventGardenQuestHud: () => {},
  };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  const run = (expr) => vm.runInContext(expr, sandbox);
  run('restoreEventGardenSaveState({ piratesDefeated: 12, wreckClears: 2 })');
  check('旧セーブ復元で weekdayNoticeDay は空文字に落ちる', run('getEventGardenSaveState().weekdayNoticeDay') === '');
  check('旧セーブの既存記録はそのまま残る', run('getEventGardenSaveState().piratesDefeated') === 12 && run('getEventGardenSaveState().wreckClears') === 2);
  run("restoreEventGardenSaveState({ weekdayNoticeDay: '2026-12-07' })");
  check('新セーブの weekdayNoticeDay は往復する', run('getEventGardenSaveState().weekdayNoticeDay') === '2026-12-07');
  run('restoreEventGardenSaveState({ weekdayNoticeDay: 12345 })');
  check('壊れた型の weekdayNoticeDay は空文字に落ちる', run('getEventGardenSaveState().weekdayNoticeDay') === '');
}

/* ---------- 3. 配線 ---------- */
console.log('\n[3] 配線');
check('曜日関数が window に公開されている',
  eventSrc.includes('(window as any).isEventStageOpenOnWeekday = isEventStageOpenOnWeekday')
  && eventSrc.includes('(window as any).checkEventWeekdayNotice = checkEventWeekdayNotice')
  && eventSrc.includes('(window as any).getEventWeekdayNoticeText = getEventWeekdayNoticeText')
  && eventSrc.includes('(window as any).markEventWeekdayNoticeShown = markEventWeekdayNoticeShown'));
check('ハブの入口4つすべてに曜日ガードがある',
  ['enterEventWreck', 'enterEventWarehouse', 'enterEventMarket', 'enterEventSpaceStation'].every(fn => {
    const i = eventSrc.indexOf(`function ${fn}(`);
    return i >= 0 && eventSrc.slice(i, i + 200).includes('guardEventWeekdayEntrance(');
  }));
check('お知らせは1日1回 (weekdayNoticeDay で判定)',
  eventSrc.includes('if (eventGardenProgress.weekdayNoticeDay === today) return;'));
check('釣り大会の日はイベント側が単独で出さず合成に任せる',
  eventSrc.includes('isFishingTournamentDay') && eventSrc.includes('tState.noticeDay !== today'));
check('釣り大会側が文面を合成し、イベント側にも記録する',
  fishingSrc.includes('getEventWeekdayNoticeText') && fishingSrc.includes('markEventWeekdayNoticeShown'));
check('島到着時に曜日お知らせが呼ばれる (釣り大会の後)',
  islandStageSrc.indexOf('checkEventWeekdayNotice') > islandStageSrc.indexOf('checkFishingTournamentDayNotice'));
check('ステージ選択: きょう開くカードに「今日！」バッジ',
  islandStageSrc.includes('event-stage-today-badge') && islandStageSrc.includes('今日！'));
check('ステージ選択: 閉まっているカードは未解放と別の見た目',
  islandStageSrc.includes('weekday-closed') && islandStageSrc.includes('きょうはお休み'));
check('ステージ詳細: 3状態 (未解放 / きょうは閉まっている / 出発前チェック)',
  islandStageSrc.includes('🌙 きょうは閉まっているよ') && islandStageSrc.includes("btnDepart.textContent = !unlocked ? '未解放' : !openToday ? 'きょうはお休み' : 'イベントへ出発'"));
check('出発ハンドラーでも曜日チェックする (ボタンの disabled だけに頼らない)',
  islandStageSrc.includes('!isEventOpenToday(selectedEventStageNo)'));

/* ---------- 4. またぎで追い出さない ---------- */
console.log('\n[4] プレイ中の日付またぎ');
{
  const start = eventSrc.indexOf('function updateEventStageGarden(');
  const stop = eventSrc.indexOf('(window as any).setupEventStageGarden');
  const body = eventSrc.slice(start, stop > start ? stop : undefined);
  check('オアシスの毎フレーム更新から曜日ゲートを呼ばない',
    !body.includes('isEventStageOpenOnWeekday') && !body.includes('guardEventWeekdayEntrance'));
  check('迷宮側 (maze-stage14-16.ts) からも曜日ゲートを呼ばない',
    !read('js/maze-stage14-16.ts').includes('isEventStageOpenOnWeekday'));
}

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
