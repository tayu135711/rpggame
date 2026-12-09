/*
  「旅人の守り」付与のテスト (2026/12/09 夜間点検で確定した不具合の再発防止)
   ・PR #65 以前に難破船3回クリア済みの旧セーブ（claimedWreckMilestones に 3 が入り、
     「旅人の守り」は未所持）でも、次のクリアで付与されること
   ・3回クリアに到達した通常の流れでも付与されること
   ・売却後などに再付与されないこと（付与記録で防ぐ）
   ・付与記録がセーブ往復で保持されること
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

const eventSrc = read('js/event-stage.ts');
// eventGardenProgress の初期化ブロックを切り出す
const initStart = eventSrc.indexOf('let eventGardenProgress');
const initEnd = eventSrc.indexOf('};', initStart) + 2;
const code = strip([
  eventSrc.slice(initStart, initEnd),
  sliceFn(eventSrc, 'scaleCoinForEvent'),
  sliceFn(eventSrc, 'getEventGardenSaveState'),
  sliceFn(eventSrc, 'restoreEventGardenSaveState'),
  sliceFn(eventSrc, 'ownsTravelerCharm'),
  sliceFn(eventSrc, 'grantEventChapterRewards'),
  'globalThis.__api = { getEventGardenSaveState, restoreEventGardenSaveState, ownsTravelerCharm, grantEventChapterRewards };',
].join('\n'), 'js/event-stage.ts');

function makeEnv() {
  const window = {
    playerEquipInventory: [],
    coins: 0,
    getCompostSaveState: () => ({ berries: 0, nuts: 0, growth: 0 }),
    restoreCompostSaveState: () => {},
    updateCurrencyUI: () => {},
    saveGame: () => {},
    getAllFighters: () => [],
  };
  const sandbox = { window, console, Date };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return { window, api: sandbox.__api };
}

console.log('\n[旧セーブ: 3回クリア済み・未所持でも付与される]');
{
  const { window, api } = makeEnv();
  // PR #65 以前に3回クリア済みのセーブ（3回マイルストーン受取済み、守りは未所持）
  api.restoreEventGardenSaveState({ wreckClears: 3, claimedWreckMilestones: [3] });
  const r1 = api.grantEventChapterRewards('wreck'); // 4回目のクリア
  check('4回目クリアで「旅人の守り」が付与される',
    window.playerEquipInventory.some(it => it.name === '旅人の守り'),
    JSON.stringify(window.playerEquipInventory));
  check('付与メッセージが出る', r1.messages.some(m => m.includes('旅人の守り')), r1.messages.join(' / '));
  const r2 = api.grantEventChapterRewards('wreck'); // 5回目
  check('5回目で二重付与されない',
    window.playerEquipInventory.filter(it => it.name === '旅人の守り').length === 1);
  check('5回目のメッセージに守りの付与が出ない', !r2.messages.some(m => m.includes('旅人の守り')));
}

console.log('\n[通常の流れ: 3回目で付与される]');
{
  const { window, api } = makeEnv();
  api.restoreEventGardenSaveState({ wreckClears: 2, claimedWreckMilestones: [] });
  api.grantEventChapterRewards('wreck'); // 3回目
  check('3回目クリアで付与される', window.playerEquipInventory.some(it => it.name === '旅人の守り'));
}

console.log('\n[売却後の再付与防止]');
{
  const { window, api } = makeEnv();
  api.restoreEventGardenSaveState({ wreckClears: 3, claimedWreckMilestones: [3] });
  api.grantEventChapterRewards('wreck');
  window.playerEquipInventory = []; // 売却した想定
  api.grantEventChapterRewards('wreck');
  check('売却後は再付与されない', window.playerEquipInventory.length === 0,
    JSON.stringify(window.playerEquipInventory));
}

console.log('\n[所持済み旧セーブ: 売却しても再付与されない]');
{
  const { window, api } = makeEnv();
  window.playerEquipInventory = [{ id: 'equip-traveler-charm-old', name: '旅人の守り', part: '服', rarity: 4, hpBonus: 30, atkBonus: 8 }];
  api.restoreEventGardenSaveState({ wreckClears: 4, claimedWreckMilestones: [3] });
  api.grantEventChapterRewards('wreck');
  check('所持済みなら追加付与されない',
    window.playerEquipInventory.filter(it => it.name === '旅人の守り').length === 1);
  window.playerEquipInventory = []; // 売却
  api.grantEventChapterRewards('wreck');
  check('所持済みだったセーブでも売却後に再付与されない', window.playerEquipInventory.length === 0);
}

console.log('\n[セーブ往復で付与記録が保持される]');
{
  const { window, api } = makeEnv();
  api.restoreEventGardenSaveState({ wreckClears: 3, claimedWreckMilestones: [3] });
  api.grantEventChapterRewards('wreck');
  const saved = api.getEventGardenSaveState();
  check('付与記録がセーブ状態に含まれる', saved.travelerCharmGranted === true, JSON.stringify(saved));
  const env2 = makeEnv();
  env2.api.restoreEventGardenSaveState(saved);
  env2.window.playerEquipInventory = []; // 売却後の再読込想定
  env2.api.grantEventChapterRewards('wreck');
  check('再読込後も再付与されない', env2.window.playerEquipInventory.length === 0);
}

console.log('\n[2回クリアでは付与されない]');
{
  const { window, api } = makeEnv();
  api.restoreEventGardenSaveState({ wreckClears: 1, claimedWreckMilestones: [] });
  api.grantEventChapterRewards('wreck'); // 2回目
  check('2回目では付与されない', window.playerEquipInventory.length === 0);
}

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
