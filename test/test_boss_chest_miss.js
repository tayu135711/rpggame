/*
  ボス宝箱の取り逃し防止 (2026/12/09 実機指摘) の回帰テスト
  - ボス撃破後、宝箱が出たときは撃破から15秒の自動帰還をしない
  - リザルトを閉じたあとに宝箱の見張りを始め、未開封の間は自動帰還しない
  - 未開封のままリタイアしようとすると確認文で知らせる
  - 試練 (EX) の祭壇帰還も同じ見張りをする
  - 宝箱の中身の仕様 (初回=証、再戦=装備1品) は変えない
  実行方法: node test/test_boss_chest_miss.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const battleUi = read('js/battle-ui.ts');
const battleCommands = read('js/battle-commands.ts');
const maze = read('js/maze-generate.ts');
const stage10 = read('js/maze-stage10.ts');
const islandDex = read('js/island-dex.ts');
const pkg = JSON.parse(read('package.json'));

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

function fnBody(src, name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) return '';
  const brace = src.indexOf('{', start);
  let depth = 0;
  for (let i = brace; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  return src.slice(start);
}

console.log('[静的チェック]');
check('宝箱が出たら15秒自動帰還を使わない',
  !/scheduleBossReturn\(chestSpawned \? 15000/.test(battleCommands)
  && /if \(chestSpawned\) scheduleBossChestReturn\(\);/.test(battleCommands));
check('宝箱なしのボスは従来どおりリザルト後帰還', /else scheduleBossReturn\(1800, true\);/.test(battleCommands));
check('見張り開始はリザルトを閉じたあと', /if \(chestWatch\) startBossChestReturnWatch\(\);/.test(battleUi));
check('未開封の間は自動帰還せず見張りを続ける',
  /if \(unopened\) \{[\s\S]*?startBossChestReturnWatch\(\);\s*\n\s*return;/.test(battleUi));
check('未開封判定ヘルパーがある', /function hasUnopenedBossRewardChest\(\): boolean \{\s*\n\s*return chests\.some\(\(c: any\) => c\.isBossReward && !c\.opened\);/.test(maze));
check('リタイア確認で宝箱の残りを知らせる',
  /金の宝箱が まだ残っているよ！/.test(islandDex) && /hasUnopenedBossRewardChest/.test(islandDex));
check('試練の祭壇帰還も見張る',
  /金の宝箱が まだ残っているよ！ 開けてから 祭壇に戻ろう/.test(stage10)
  && /scheduleAltarReturn\(60000\);/.test(stage10));
check('宝箱の中身の仕様は不変 (初回判定は開封記録)',
  /const isFirstClearReward = isBossReward && !\(id && openedChestIds\.has\(id\)\);/.test(maze));
check('このテストが npm test に入っている',
  (pkg.scripts.test || '').includes('test/test_boss_chest_miss.js'));

console.log('\n[見張りシミュレーション]');
const timers = [];
const toasts = [];
let returned = 0;
let unopened = true;
const sandbox = {
  console,
  window: {
    showToast: (t) => toasts.push(t),
    hasUnopenedBossRewardChest: () => unopened,
    scheduleHeldTimeout: (fn, ms) => { timers.push({ fn, ms, held: true }); return { cancel: () => {} }; },
  },
  bossReturnScheduled: false,
  bossChestReturnAfterResults: false,
  bossReturnTimeoutId: null,
  returnToIslandAfterBoss: () => { returned++; },
  setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
  clearTimeout: () => {},
  chests: [
    { isBossReward: true, opened: false },
    { isBossReward: false, opened: false },
  ],
};
vm.createContext(sandbox);
vm.runInContext(transformSync('b.ts',
  'let bossReturnSeq = 0; let bossReturnHeldTimer = null;\n' + fnBody(battleUi, 'scheduleBossReturnHeld') + '\n' + fnBody(battleUi, 'cancelBossReturnTimer') + '\n' + fnBody(battleUi, 'scheduleBossChestReturn') + '\n' + fnBody(battleUi, 'startBossChestReturnWatch')).code, sandbox);
vm.runInContext(transformSync('m.ts', fnBody(maze, 'hasUnopenedBossRewardChest')).code, sandbox);

check('未開封のボス宝箱を検出する', sandbox.hasUnopenedBossRewardChest() === true);
sandbox.chests[0].opened = true;
check('開封済みなら残りなし', sandbox.hasUnopenedBossRewardChest() === false);
sandbox.chests[0].opened = false;

sandbox.scheduleBossChestReturn();
check('予約直後はタイマーを張らない (リザルト待ち)', timers.length === 0 && sandbox.bossChestReturnAfterResults === true);
sandbox.startBossChestReturnWatch();
const heldTimers = () => timers.filter((t) => t.held);
check('見張りは60秒タイマー', heldTimers().length === 1 && heldTimers()[0].ms === 60000);
heldTimers()[0].fn();
check('未開封なら帰還せず案内して見張り継続', returned === 0 && toasts.length === 1 && heldTimers().length === 2);
unopened = false;
heldTimers()[1].fn();
check('開封後は島へ戻る', returned === 1);

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
