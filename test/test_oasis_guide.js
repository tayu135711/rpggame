// オアシス案内刷新 (2026/12/06) の回帰テスト
//  ・「今日の案内」カード: 4イベント分の状態 (未解放／きょうは閉まっている／
//    開いている)・目的1行・場所の目印1行が、曜日で正しく切り替わる
//  ・第1章 (101) は源泉の船長の影が主役。解放済みなら初回クリアまでは曜日
//    に関係なく「いま挑戦できる」と出す (影との戦闘は曜日ゲートの対象外)。
//    未解放なら特例は効かず、他の章と同じく「🔒＋解放ヒント」になる
//    (2026/12/06 解放条件の付け直し)
//  ・案内 (カード・看板・要約・初回会話・あそびかた) に船バトルへの言及が無い
//    (船バトルは 2026/12/06 のユーザー決定で撤廃。モジュールと入口の撤去は別タスク)
//  ・自動表示は1日1回 (guideShownDay)。旧セーブ (項目なし) でも壊れない
//  ・入口の看板には目的と今日の状態が出る。開いている入口には光の柱の目印が立つ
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
const indexHtml = read('index.html');
const cssSrc = read('css/style.css');

/* ---------- 1. 案内カードの内容 (曜日で切り替わる) ---------- */
console.log('\n[1] 今日の案内カードの内容');
{
  const wdStart = eventSrc.indexOf('const EVENT_WEEKDAY_NAMES');
  const wdMark = eventSrc.indexOf('function markEventWeekdayNoticeShown');
  const wdEnd = eventSrc.indexOf('\n}\n', wdMark) + 3;
  const gStart = eventSrc.indexOf('const OASIS_GUIDE_INFO');
  const gMark = eventSrc.indexOf('function markOasisGuideShown');
  const gEnd = eventSrc.indexOf('\n}\n', gMark) + 3;
  const sStart = eventSrc.indexOf('function getEventEntranceSignStateLine');
  const sEnd = eventSrc.indexOf('\n}\n', sStart) + 3;
  check('曜日ブロック・案内ブロック・看板状態行を抽出できる',
    wdStart >= 0 && wdEnd > wdStart && gStart >= 0 && gEnd > gStart && sStart >= 0 && sEnd > sStart);
  const code = transformSync('oasis-guide-extract.ts',
    eventSrc.slice(wdStart, wdEnd) + '\n' + eventSrc.slice(gStart, gEnd) + '\n' + eventSrc.slice(sStart, sEnd)).code;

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
  const entries = (date, unlocked) => run(`getOasisGuideEntries('${date}', ${JSON.stringify(unlocked)})`);
  const byNo = (list, no) => list.find((e) => e.stageNo === no);
  const ALL = [101, 102, 103, 104];

  // 月曜 (2026-12-07): 101だけ開く。第1章クリア済み (wreckClears=1) なので曜日判定
  let list = entries('2026-12-07', ALL);
  check('月曜: 101 は開いている (今日！)', byNo(list, 101).state === 'open' && byNo(list, 101).stateLabel === '今日！');
  check('月曜: 102 は閉まっていて次は火曜日', byNo(list, 102).state === 'closed' && byNo(list, 102).stateLabel.includes('火曜日'));
  check('月曜: 103 は閉まっていて次は水曜日', byNo(list, 103).state === 'closed' && byNo(list, 103).stateLabel.includes('水曜日'));
  check('月曜: 104 は閉まっていて次は日曜日', byNo(list, 104).state === 'closed' && byNo(list, 104).stateLabel.includes('日曜日'));

  // 火曜 (2026-12-08): 102だけ開く
  list = entries('2026-12-08', ALL);
  check('火曜: 102 は開いている', byNo(list, 102).state === 'open');
  check('火曜: 101 は閉まっている', byNo(list, 101).state === 'closed');

  // 日曜 (2026-12-06): 全部開く
  list = entries('2026-12-06', ALL);
  check('日曜: 4件すべて開いている', list.every((e) => e.state === 'open'));
  check('日曜: ラベルに日曜の全開放が入る', byNo(list, 104).stateLabel.includes('日曜は全部開く'));

  // 第1章の途中 (wreckClears=0・解放済み): 101 は曜日に関係なく挑戦できる
  sandbox.eventGardenProgress.wreckClears = 0;
  list = entries('2026-12-08', ALL); // 火曜は 101 の閉まっている日
  check('第1章の途中: 101 は閉まっている日でも「いま挑戦できる」',
    byNo(list, 101).state === 'open' && byNo(list, 101).stateLabel === 'いま挑戦できる！');
  sandbox.eventGardenProgress.wreckClears = 1;

  // 未解放: 解放ヒント付きの locked になる
  list = entries('2026-12-06', [101]);
  check('未解放: 102〜104 は locked で解放ヒントが出る',
    [102, 103, 104].every((no) => byNo(list, no).state === 'locked' && byNo(list, no).stateLabel.includes(`解放ヒント${no}`)));
  check('101 が解放済みなら表示は open のまま', byNo(list, 101).state === 'open');

  // 2026/12/06 付け直し: 101 が未解放なら、第1章の途中でも特例は効かず locked
  sandbox.eventGardenProgress.wreckClears = 0;
  list = entries('2026-12-06', []);
  check('未解放: 101 も locked で解放ヒントが出る (特例より解放が先)',
    byNo(list, 101).state === 'locked' && byNo(list, 101).stateLabel.includes('解放ヒント101'));
  sandbox.eventGardenProgress.wreckClears = 1;

  // 省略時 (isEventStageUnlocked で判定) の経路
  sandbox.__unlocked = new Set([102]);
  sandbox.eventGardenProgress.wreckClears = 1;
  list = run('getOasisGuideEntries()');
  check('解放判定は isEventStageUnlocked 側でも効く (102だけ解放)',
    byNo(list, 102).state !== 'locked' && byNo(list, 103).state === 'locked' && byNo(list, 104).state === 'locked');
  sandbox.__unlocked = new Set(ALL);

  // 中身の健全性: 名前・目的・場所がそろい、船バトルに触れない
  list = entries('2026-12-06', ALL);
  check('4件とも名前・目的・場所が入っている',
    list.length === 4 && list.every((e) => e.name.length > 0 && e.objective.length > 0 && e.place.length > 0 && e.icon.length > 0));
  check('101 の目的は船長の影が主役', byNo(list, 101).objective.includes('船長の影'));
  check('案内データに船バトル・大砲への言及が無い',
    !JSON.stringify(list).includes('船バトル') && !JSON.stringify(list).includes('大砲'));

  // 日付ラベル
  check('日付ラベル (日曜)', run(`getOasisGuideDateLabel('2026-12-06')`) === '12月6日（日曜日）');
  check('日付ラベル (月曜)', run(`getOasisGuideDateLabel('2026-12-07')`) === '12月7日（月曜日）');

  // 表示済みの記録 (1日1回)
  run(`markOasisGuideShown('2026-12-07')`);
  check('mark で guideShownDay が立つ', sandbox.eventGardenProgress.guideShownDay === '2026-12-07');
  check('mark でセーブが呼ばれる', saveCalls === 1);
  sandbox.__today = '2026-12-08';
  run('markOasisGuideShown()');
  check('日付省略時はきょうで記録する', sandbox.eventGardenProgress.guideShownDay === '2026-12-08');

  // 看板の状態行
  sandbox.__today = '2026-12-07'; // 月曜
  sandbox.__unlocked = new Set(ALL);
  check('看板: 月曜の 101 は開いている', run('getEventEntranceSignStateLine(101)') === '★ きょう開いているよ');
  check('看板: 月曜の 102 は次の曜日を示す', (run('getEventEntranceSignStateLine(102)') || '').includes('火曜日'));
  check('看板: 月曜の 104 は日曜日を示す', (run('getEventEntranceSignStateLine(104)') || '').includes('日曜日'));
  sandbox.__unlocked = new Set();
  check('看板: 未解放は鍵マーク', run('getEventEntranceSignStateLine(103)') === '🔒 まだ開いていない');
}

/* ---------- 2. セーブ互換 (旧セーブに guideShownDay が無い) ---------- */
console.log('\n[2] セーブ互換');
{
  const start = eventSrc.indexOf('let eventGardenProgress');
  const end = eventSrc.indexOf('(window as any).getEventGardenSaveState');
  check('進行データのブロックを抽出できる', start >= 0 && end > start);
  const code = transformSync('oasis-guide-save-extract.ts', eventSrc.slice(start, end)).code;
  const sandbox = { window: {}, console, updateEventGardenQuestHud: () => {} };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  const run = (expr) => vm.runInContext(expr, sandbox);
  run('restoreEventGardenSaveState({ piratesDefeated: 3 })');
  check('旧セーブ復元で guideShownDay は空文字に落ちる', run('getEventGardenSaveState().guideShownDay') === '');
  run("restoreEventGardenSaveState({ guideShownDay: '2026-12-06' })");
  check('新セーブの guideShownDay は往復する', run('getEventGardenSaveState().guideShownDay') === '2026-12-06');
  run('restoreEventGardenSaveState({ guideShownDay: 12345 })');
  check('壊れた型の guideShownDay は空文字に落ちる', run('getEventGardenSaveState().guideShownDay') === '');
}

/* ---------- 3. 配線 ---------- */
console.log('\n[3] 配線');
{
  const setupStart = eventSrc.indexOf('function setupEventStageGarden(');
  const setupEnd = eventSrc.indexOf('function updateEventStageGarden(');
  const setupBody = eventSrc.slice(setupStart, setupEnd);
  check('到着時に案内カードの自動表示チェックが走る', setupBody.includes('checkOasisGuideCard();'));
  check('到着時に目印 (光の柱) が置かれる', setupBody.includes('buildEventGardenGuideMarkers(scene)'));
  check('桟橋に「きょうの案内」看板が置かれる', setupBody.includes('🗺 きょうの案内') && setupBody.includes('EVENT_GUIDE_SIGN_X'));
  check('看板のプロンプトと開く処理がある',
    eventSrc.includes("target = 'guideSign'") && eventSrc.includes("target === 'guideSign'") && eventSrc.includes('openOasisGuideCard();'));
  check('案内カード表示中は背後の操作を受けない', eventSrc.includes('isOasisGuideCardOpen()'));
  check('オアシスを離れるときに案内カードを閉じる', eventSrc.includes('closeOasisGuideCard(); // 案内カードを開いたまま場面を離れない'));
  check('自動表示は guideShownDay で1日1回に制限される',
    eventSrc.includes('if (eventGardenProgress.guideShownDay === today) return;'));
  check('自動表示は会話・モーダルが閉じるまで待つ',
    eventSrc.includes('oasisGuideWatchId = setTimeout(tick, 500)'));
  check('入口看板に目的と状態が出る (4入口分)',
    [101, 102, 103, 104].every((no) => eventSrc.includes(`getEventEntranceSignStateLine(${no})`)));
  check('目印は光の柱 (加算ブレンドの円柱＋宝石)', eventSrc.includes('AdditiveBlending') && eventSrc.includes('CylinderGeometry(0.55, 0.8, 11'));
  check('101 の目印は船長の影に追随する', eventSrc.includes('eventGardenGuideMarker101.position.set(eventGardenBoss.position.x'));
  check('案内まわりの関数が window に公開されている',
    eventSrc.includes('(window as any).openOasisGuideCard = openOasisGuideCard')
    && eventSrc.includes('(window as any).getOasisGuideEntries = getOasisGuideEntries'));
  // 船バトルは 2026/12/06 のユーザー決定で撤廃済み (別タスクで実施)。
  // 案内まわりが船バトルの入口に依存していないことを確認する
  check('船バトルの入口コードは撤廃済みで、案内は依存していない',
    !eventSrc.includes('buildEventShipBattleStand') && !eventSrc.includes('enterEventShipBattle'));
}

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
