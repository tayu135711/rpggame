// 「きょうのイベント案内」カードの削除 (2026/12/11 死にコード整理) の回帰テスト
//  ・案内カード一式 (関数・モーダル・CSS・window公開) が復活していない
//  ・曜日お知らせ (checkEventWeekdayNotice) は生きている
//  ・旧セーブ (guideShownDay あり) を読み込んでも壊れず、項目は保存結果に残らない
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

/* ---------- 1. 案内カード一式が削除されている ---------- */
console.log('\n[1] 案内カード一式の削除');
{
  check('案内カードの関数・定数は無い',
    !/EVENT_GUIDE_INFO|EventGuideEntry|getEventGuideEntries|getEventGuideDateLabel|markEventGuideShown|ensureEventGuideModal|renderEventGuideCard|openEventGuideCard|closeEventGuideCard|isEventGuideCardOpen|checkEventGuideCard|eventGuideWatchId/.test(eventSrc));
  check('案内カードの window 公開は無い',
    !/openEventGuideCard|closeEventGuideCard|checkEventGuideCard|getEventGuideEntries/.test(eventSrc));
  check('guideShownDay の参照は無い', !eventSrc.includes('guideShownDay'));
  check('イベントタブに案内カードの入口がない', !islandStageSrc.includes('event-guide-item'));
  check('イベントタブ表示時に自動表示チェックが走らない', !islandStageSrc.includes('checkEventGuideCard'));
  check('モーダルは index.html に無い',
    !indexHtml.includes('event-guide-modal') && !indexHtml.includes('btn-event-guide-close'));
  check('案内カードの CSS は無い', !cssSrc.includes('event-guide'));
}

/* ---------- 2. 曜日お知らせ・曜日ゲートは生きている ---------- */
console.log('\n[2] 曜日お知らせ・曜日ゲート');
{
  check('曜日お知らせの関数は残っている',
    eventSrc.includes('function checkEventWeekdayNotice')
    && eventSrc.includes('(window as any).checkEventWeekdayNotice = checkEventWeekdayNotice'));
  check('曜日ゲートの判定は残っている',
    eventSrc.includes('function isEventStageOpenOnWeekday')
    && eventSrc.includes('function getEventStageNextOpenWeekdayName'));
  check('weekdayNoticeDay はセーブ項目として残っている', eventSrc.includes('weekdayNoticeDay'));
}

/* ---------- 3. セーブ互換 (旧セーブに guideShownDay がある) ---------- */
console.log('\n[3] セーブ互換');
{
  const start = eventSrc.indexOf('let eventGardenProgress');
  const end = eventSrc.indexOf('(window as any).getEventGardenSaveState');
  check('進行データのブロックを抽出できる', start >= 0 && end > start);
  const code = transformSync('event-guide-save-extract.ts', eventSrc.slice(start, end)).code;
  const sandbox = { window: {}, console };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  const run = (expr) => vm.runInContext(expr, sandbox);
  run("restoreEventGardenSaveState({ guideShownDay: '2026-12-06', wreckClears: 2, weekdayNoticeDay: '2026-12-06' })");
  check('guideShownDay のある旧セーブでも復元が壊れない', run('getEventGardenSaveState().wreckClears') === 2);
  check('guideShownDay は保存結果に残らない', run('getEventGardenSaveState().guideShownDay') === undefined);
  check('他の項目は往復する', run('getEventGardenSaveState().weekdayNoticeDay') === '2026-12-06');
  run('restoreEventGardenSaveState({ piratesDefeated: 3 })');
  check('旧セーブのオアシス項目は復元結果に残らない', run('getEventGardenSaveState().piratesDefeated') === undefined);
}

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
