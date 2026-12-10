/*
  無限の島の金箱が星5の無限入手源になる不具合の再発防止テスト
  (2026/12/10 再点検で確定)

  無限の島は再挑戦で宝箱IDが新しくなるため、金箱が無限に開けられる。
  星上限つきでないと、金箱の★5抽選(有限前提)と目玉枠が
  「星5はボス再戦・本線金箱・試練のみ」の方針をすり抜ける。
  地図枠(t1b)だけは無限の島の金箱でも対象に残す。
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
  // 括弧の対応で関数末尾まで取る(関数内の閉じ括弧が行頭にあるファイル対策)
  let depth = 0, started = false;
  for (let i = s; i < src.length; i++) {
    if (src[i] === '{') { depth++; started = true; }
    else if (src[i] === '}') { depth--; if (started && depth === 0) return src.slice(s, i + 1); }
  }
  throw new Error('関数の末尾が見つからない: ' + name);
}

const maze = read('js/maze-generate.ts');
const sailing = read('js/sailing.ts');

const code = strip([
  "const EVENT_UNLOCK_GOLD_CHEST_IDS = ['stage2-f1-switch-treasure', 'stage3-f1-fruit-parlor', 'stage5-f1-spirit-sanctuary', 'stage6-tide-niche-chest'];",
  sliceFn(maze, 'isStarCappedChestId'),
  sliceFn(maze, 'capChestEquipRarity'),
  sliceFn(sailing, 'sailTreasureMapForChest'),
  'globalThis.__api = { isStarCappedChestId, capChestEquipRarity, sailTreasureMapForChest };',
].join('\n'), 'js/maze-generate.ts');

const sandbox = { console, window: {} };
vm.createContext(sandbox);
vm.runInContext(code, sandbox);
const { isStarCappedChestId, capChestEquipRarity, sailTreasureMapForChest } = sandbox.__api;

console.log('\n[星上限の判定]');
check('無限の島の金箱は星上限つき', isStarCappedChestId('infinite-1234567-f3-gold-4-5') === true);
check('無限の島の通常箱は対象外(金箱でない)', isStarCappedChestId('infinite-1234567-f3-chest-4-5') === false);
check('無限の島の隠し銀箱は星上限つき(従来どおり)', isStarCappedChestId('infinite-1234567-f3-secret-chest') === true);
check('本線の金箱は星上限つきでない', isStarCappedChestId('stage5-f2-gold-1') === false);
check('隠し金箱は星上限つき(従来どおり)', isStarCappedChestId('hidden-5-f1-chest') === true);
check('無限の島の金箱で★5は★4に切られる', capChestEquipRarity('infinite-1234567-f11-gold-0-2', 5) === 4);
check('無限の島の金箱で★4以下はそのまま', capChestEquipRarity('infinite-1234567-f11-gold-0-2', 3) === 3);
check('本線の金箱で★5はそのまま', capChestEquipRarity('stage5-f2-gold-1', 5) === 5);

console.log('\n[地図枠(t1b)は無限の島の金箱でも残る]');
{
  const none = () => false;
  const always = () => 0.99; // 抽選が外れる乱数
  const infinite = sailTreasureMapForChest(
    { rarity: 'gold', stageNo: 18, isBossReward: false, isFirstClearReward: false, starCapped: true, chestId: 'infinite-1234567-f3-gold-4-5' },
    none, none, always);
  check('星上限つきでも無限の島の金箱では t1b が出る(ステージ5以降確定)', infinite === 't1b', String(infinite));
  const hidden = sailTreasureMapForChest(
    { rarity: 'gold', stageNo: 9, isBossReward: false, isFirstClearReward: false, starCapped: true, chestId: 'hidden-9-f1-chest' },
    none, none, always);
  check('隠しの金箱では地図は出ない(従来どおり)', hidden === null, String(hidden));
  const mainline = sailTreasureMapForChest(
    { rarity: 'gold', stageNo: 9, isBossReward: false, isFirstClearReward: false, starCapped: false, chestId: 'stage9-f1-gold-1' },
    none, none, always);
  check('本線の金箱では t1b が出る(従来どおり)', mainline === 't1b', String(mainline));
}

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
