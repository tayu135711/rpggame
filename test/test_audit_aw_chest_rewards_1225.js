#!/usr/bin/env node
// 周AW: 宝箱・隠し・夜宝箱・家具抽選の報酬経路 (2026/12/25)
//  - 隠し開封後に宝箱を開けず離れても再入場で出し直す(2池底石/3落下棚/3ヤシ)
//  - 目玉装備(特技変更・効果つき)も獲得行を出す(一宝箱一景品の表示一致)
//  - ミミック開封記録は出現と同時(中断で永久消失しない)
//  - 会話・確認・メニュー・戦闘をZ押しっぱなしで閉じても宝箱が開かない
//  - 開封喜びモーション中の連続開封で向き・姿勢基準を上書きしない
//  - 4レア度・★4上限(隠し/イベント/無限)・夜宝箱銀+ミニマップ非表示・
//    家具抽選(金箱/アリーナ)が到達・解放済みのみ、の既存規律を固定する
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const maze = read('js/maze-generate.ts');
const main = read('js/main.ts');
const stage2 = read('js/maze-stage2.ts');
const stage3 = read('js/maze-stage3.ts');
const stage6 = read('js/maze-stage6.ts');
const stage8 = read('js/maze-stage8.ts');
const render = read('js/maze-render.ts');
const deco = read('js/island-decoration.ts');
const hub = read('js/online-hub.ts');
const config = read('js/config.ts');
let passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log('  [PASS] ' + name); }
  else { failed++; console.log('  [FAIL] ' + name + (detail ? ' — ' + detail : '')); }
}
const count = (src, s) => src.split(s).length - 1;

// 隠し宝箱の再入場復元(onOpen+再入場の2か所で spawn する)
for (const [name, src, flag, chest] of [
  ['2池底石', stage2, 'stage2-f1-pond-stone', 'stage2-f1-secret-pond'],
  ['3落下棚', stage3, 'stage3-f1-fall-shelf', 'stage3-f1-fall-shelf-chest'],
  ['3ヤシ', stage3, 'stage3-f1-melon-tree', 'stage3-f1-secret-melon'],
  ['6貝殻(既存)', stage6, 'stage6-f1-shell-pattern', 'stage6-f1-shell-secret'],
  ['8小麦粉棚(既存)', stage8, 'stage8-f1-flour-shelf', 'stage8-f1-secret-flour'],
]) {
  check(`${name} 開封済み再入場で未開封宝箱を出し直す`,
    count(src, `'${chest}'`) >= 2 && src.includes(`['${flag}']`),
    `chest occurrences=${count(src, `'${chest}'`)}`);
}

// 目玉装備の獲得行
check('目玉装備を控えて獲得行に出す',
  maze.includes('let gotSpecialEquip')
  && maze.includes('gotSpecialEquip = effectEquip')
  && maze.includes('gotSpecialEquip = specialEquip')
  && maze.includes('if (gotSpecialEquip) {'));

// ミミック記録は出現コールバック内(先行保存しない)
{
  const i = maze.indexOf('if (chest.isMimic) {');
  const seg = maze.slice(i, i + 2600);
  check('ミミック開封記録は出現と同時',
    seg.includes('const recordMimicOpened')
    && count(seg, 'recordMimicOpened();') === 2
    && seg.indexOf('openedChestIds.add') > seg.indexOf('const recordMimicOpened'));
}

// 宝箱キー同期と連続開封防止
check('探索以外で宝箱キー状態を同期する',
  main.includes('if (!fieldVisualActive) {')
  && main.includes("chestInteractKeyWasDown = !!(keys['z'] || keys['enter'] || keys[' ']);"));
check('喜びモーション中は次の宝箱を開けない',
  main.includes('chestJustPressed && !(player.userData && player.userData.chestOpenAnim)'));

// 既存規律の固定(数値は変えない)
check('宝箱4レア度の抽選重み不変',
  config.includes('const CHEST_LOOT_WEIGHTS = { coin: 40, item: 35, equip: 25 };')
  && config.includes('const SILVER_CHEST_LOOT_WEIGHTS = { item: 45, coin: 35, equip: 20 };')
  && config.includes('const GOLDEN_CHEST_LOOT_WEIGHTS = { furniture: 55, equip: 25, special: 15, coin: 5 };'));
check('★4上限はイベント金箱4件+無限+隠し部屋',
  maze.includes("'stage2-f1-switch-treasure', 'stage3-f1-fruit-parlor',")
  && maze.includes("'stage5-f1-spirit-sanctuary', 'stage6-tide-niche-chest',")
  && maze.includes('/^infinite-\\d+-f\\d+-gold-\\d+-\\d+$/')
  && maze.includes('/^hidden-[\\w-]+-chest$/')
  && maze.includes("starCappedChest && rolledCategory === 'special'"));
check('夜宝箱は銀でミニマップに出さない',
  maze.includes("/^night-chest-/") && render.includes('/^night-chest-/'));
check('同ID未開封宝箱を二重に置かない',
  maze.includes('chests.some((c: any) => c.id === id && !c.opened)'));
check('金箱家具抽選は隠し/無限/図鑑を除き節目到達後のみ',
  deco.includes("d.source !== 'hidden' && d.source !== 'infinite'")
  && deco.includes('isStageReachedNo(d.unlockStage)'));
check('アリーナ家具抽選も同じ到達条件',
  hub.includes("d.source !== 'dex' && d.source !== 'infinite' && d.source !== 'hidden'")
  && hub.includes('stageReached(d.unlockStage)'));
check('村お礼金箱は判断待ちのまま(★上限を勝手に付けない)',
  !maze.includes('village-') || !/isStarCappedChestId[\s\S]{0,600}thanks/.test(maze));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
