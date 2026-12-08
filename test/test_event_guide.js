// 「きょうのイベント案内」カード (2026/12/06 追加、2026/12/07 オアシス削除で移設) の回帰テスト
//  ・4イベント分の状態 (未解放／きょうは閉まっている／開いている)・目的1行・
//    場所1行が、曜日で正しく切り替わる
//  ・案内データにオアシス・船長の影・船バトルへの言及が無い
//  ・自動表示は1日1回 (guideShownDay)。旧セーブ (項目なし) でも壊れない
//  ・入口はステージ選択のイベントタブ (案内カードボタン＋自動表示チェック)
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
const indexHtml = read('index.html');
const cssSrc = read('css/style.css');

/* ---------- 1. 案内カードの内容 (曜日で切り替わる) ---------- */
console.log('\n[1] きょうのイベント案内カードの内容');
{
  const wdStart = eventSrc.indexOf('const EVENT_WEEKDAY_NAMES');
  const wdMark = eventSrc.indexOf('function markEventWeekdayNoticeShown');
  const wdEnd = eventSrc.indexOf('\n}\n', wdMark) + 3;
  const gStart = eventSrc.indexOf('const EVENT_GUIDE_INFO');
  const gMark = eventSrc.indexOf('function markEventGuideShown');
  const gEnd = eventSrc.indexOf('\n}\n', gMark) + 3;
  check('曜日ブロック・案内ブロックを抽出できる',
    wdStart >= 0 && wdEnd > wdStart && gStart >= 0 && gEnd > gStart);
  const code = transformSync('event-guide-extract.ts',
    eventSrc.slice(wdStart, wdEnd) + '\n' + eventSrc.slice(gStart, gEnd)).code;

  let saveCalls = 0;
  const sandbox = {
    window: { FEATURE_FLAGS: { allEventStages: false } },
    console,
    Date,
    Intl,
    EVENT_STAGE_NAMES: { 101: 'カビた難破船', 102: '忘れられた倉庫', 103: 'おかし工房の市場', 104: '星くず宇宙ステーション' },
    eventGardenProgress: { weekdayNoticeDay: '', guideShownDay: '', wreckClears: 1 },
    saveGame: () => { saveCalls++; },
    __today: '2026-12-07',
    __unlocked: new Set([101, 102, 103, 104]),
  };
  sandbox.getEventGardenToday = () => sandbox.__today;
  sandbox.isEventStageUnlocked = (no) => sandbox.__unlocked.has(no);
  sandbox.getEventStageUnlockHint = (no) => `解放ヒント${no}`;
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  const run = (expr) => vm.runInContext(expr, sandbox);
  const entries = (date, unlocked) => run(`getEventGuideEntries('${date}', ${JSON.stringify(unlocked)})`);
  const byNo = (list, no) => list.find((e) => e.stageNo === no);
  const ALL = [101, 102, 103, 104, 105];

  // 月曜 (2026-12-07): 101だけ開く
  let list = entries('2026-12-07', ALL);
  check('月曜: 101 は開いている (今日！)', byNo(list, 101).state === 'open' && byNo(list, 101).stateLabel === '今日！');
  check('月曜: 102 は閉まっていて次は火曜日', byNo(list, 102).state === 'closed' && byNo(list, 102).stateLabel.includes('火曜日'));
  check('月曜: 103 は閉まっていて次は水曜日', byNo(list, 103).state === 'closed' && byNo(list, 103).stateLabel.includes('水曜日'));
  check('月曜: 104 は閉まっていて次は日曜日', byNo(list, 104).state === 'closed' && byNo(list, 104).stateLabel.includes('日曜日'));

  // 火曜 (2026-12-08): 102だけ開く (101 の影特例は廃止)
  list = entries('2026-12-08', ALL);
  check('火曜: 102 は開いている', byNo(list, 102).state === 'open');
  check('火曜: 101 は閉まっている (影特例なし)', byNo(list, 101).state === 'closed');

  // 日曜 (2026-12-06): 全部開く
  list = entries('2026-12-06', ALL);
  check('日曜: 5件すべて開いている', list.every((e) => e.state === 'open'));
  check('日曜: ラベルに日曜の全開放が入る', byNo(list, 104).stateLabel.includes('日曜は全部開く'));

  // 未解放: 解放ヒント付きの locked になる
  list = entries('2026-12-06', [101]);
  check('未解放: 102〜104 は locked で解放ヒントが出る',
    [102, 103, 104].every((no) => byNo(list, no).state === 'locked' && byNo(list, no).stateLabel.includes(`解放ヒント${no}`)));
  check('101 が解放済みなら表示は open のまま', byNo(list, 101).state === 'open');
  list = entries('2026-12-06', []);
  check('未解放: 101 も locked で解放ヒントが出る',
    byNo(list, 101).state === 'locked' && byNo(list, 101).stateLabel.includes('解放ヒント101'));

  // 省略時 (isEventStageUnlocked で判定) の経路
  sandbox.__unlocked = new Set([102]);
  list = run('getEventGuideEntries()');
  check('解放判定は isEventStageUnlocked 側でも効く (102だけ解放)',
    byNo(list, 102).state !== 'locked' && byNo(list, 103).state === 'locked' && byNo(list, 104).state === 'locked');
  sandbox.__unlocked = new Set(ALL);

  // 中身の健全性: 名前・目的・場所がそろい、オアシス・影・船バトルに触れない
  list = entries('2026-12-06', ALL);
  check('5件とも名前・目的・場所が入っている',
    list.length === 5 && list.every((e) => e.name.length > 0 && e.objective.length > 0 && e.place.length > 0 && e.icon.length > 0));
  check('101 の目的はカビカビ船長を倒すこと', byNo(list, 101).objective.includes('カビカビ船長'));
  check('場所はイベントタブからの出発を示す', list.every((e) => e.place.includes('イベントタブ')));
  check('案内データにオアシス・船長の影・船バトルへの言及が無い',
    !JSON.stringify(list).includes('オアシス') && !JSON.stringify(list).includes('船長の影')
    && !JSON.stringify(list).includes('船バトル') && !JSON.stringify(list).includes('大砲'));

  // 日付ラベル
  check('日付ラベル (日曜)', run(`getEventGuideDateLabel('2026-12-06')`) === '12月6日（日曜日）');
  check('日付ラベル (月曜)', run(`getEventGuideDateLabel('2026-12-07')`) === '12月7日（月曜日）');

  // 表示済みの記録 (1日1回)
  run(`markEventGuideShown('2026-12-07')`);
  check('mark で guideShownDay が立つ', sandbox.eventGardenProgress.guideShownDay === '2026-12-07');
  check('mark でセーブが呼ばれる', saveCalls === 1);
  sandbox.__today = '2026-12-08';
  run('markEventGuideShown()');
  check('日付省略時はきょうで記録する', sandbox.eventGardenProgress.guideShownDay === '2026-12-08');
}

/* ---------- 2. セーブ互換 (旧セーブに guideShownDay が無い) ---------- */
console.log('\n[2] セーブ互換');
{
  const start = eventSrc.indexOf('let eventGardenProgress');
  const end = eventSrc.indexOf('(window as any).getEventGardenSaveState');
  check('進行データのブロックを抽出できる', start >= 0 && end > start);
  const code = transformSync('event-guide-save-extract.ts', eventSrc.slice(start, end)).code;
  const sandbox = { window: {}, console };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  const run = (expr) => vm.runInContext(expr, sandbox);
  run('restoreEventGardenSaveState({ piratesDefeated: 3, dailyDate: "2026-12-06" })');
  check('旧セーブ復元で guideShownDay は空文字に落ちる', run('getEventGardenSaveState().guideShownDay') === '');
  check('旧セーブのオアシス項目は復元結果に残らない', run('getEventGardenSaveState().piratesDefeated') === undefined);
  run("restoreEventGardenSaveState({ guideShownDay: '2026-12-06' })");
  check('新セーブの guideShownDay は往復する', run('getEventGardenSaveState().guideShownDay') === '2026-12-06');
  run('restoreEventGardenSaveState({ guideShownDay: 12345 })');
  check('壊れた型の guideShownDay は空文字に落ちる', run('getEventGardenSaveState().guideShownDay') === '');
}

/* ---------- 3. 配線 ---------- */
console.log('\n[3] 配線');
{
  // 2026/12/08 削除: 案内カードの入口と自動表示はなくなった (実機の指摘)
  check('イベントタブに案内カードの入口がない', !islandStageSrc.includes('event-guide-item'));
  check('イベントタブ表示時に自動表示チェックが走らない', !islandStageSrc.includes('checkEventGuideCard'));
  check('自動表示は guideShownDay で1日1回に制限される',
    eventSrc.includes('if (eventGardenProgress.guideShownDay === today) return;'));
  check('自動表示は会話が閉じるまで待つ',
    eventSrc.includes('eventGuideWatchId = setTimeout(tick, 500)'));
  check('案内カード表示中は背後の操作を受けない', eventSrc.includes('isEventGuideCardOpen()'));
  check('案内まわりの関数が window に公開されている',
    eventSrc.includes('(window as any).openEventGuideCard = openEventGuideCard')
    && eventSrc.includes('(window as any).getEventGuideEntries = getEventGuideEntries')
    && eventSrc.includes('(window as any).checkEventGuideCard = checkEventGuideCard'));
  check('モーダルは event-guide 系の id で用意されている',
    indexHtml.includes('id="event-guide-modal"') && indexHtml.includes('id="btn-event-guide-close"')
    && !indexHtml.includes('oasis-guide'));
  check('PC幅の案内スタイルが event-guide 系になっている',
    cssSrc.includes('#event-guide-list') && !cssSrc.includes('oasis-guide'));
  check('船バトルの入口コードは撤廃済みで、案内は依存していない',
    !eventSrc.includes('buildEventShipBattleStand') && !eventSrc.includes('enterEventShipBattle'));
}

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
