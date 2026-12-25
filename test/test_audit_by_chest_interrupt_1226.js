#!/usr/bin/env node
// 周BY: 宝箱・鍵/スイッチ・隠し部屋・ミミックの中断/再開/終了後復帰 2巡目 (2026/12/26)
//  - 開封直後に敵と接触して戦闘が始まっても、報酬付与・ミミック出現・金箱発表が
//    戦闘の裏で進まない(ミミックは記録だけ残って永久消失しない)
//  - 開封喜びモーション中はエンカウントで割り込まない(付与会話が戦闘に重ならない)
//  - 付与が場面遷移後にずれても、抽選・証は開けたステージのものになる
//  - あほなミミックの逃走コインは保存され、メニュー/会話/戦闘の裏で逃げない
//  - Z押しっぱなしで会話・メニューを閉じてもスイッチ/栄養の扉/ひび割れ/隠し壁/
//    ステージ秘密が誤発火しない(宝箱と同じ押下エッジ方式)
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const maze = read('js/maze-generate.ts');
const main = read('js/main.ts');
const hidden = read('js/hidden-rooms.ts');
let passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log('  [PASS] ' + name); }
  else { failed++; console.log('  [FAIL] ' + name + (detail ? ' — ' + detail : '')); }
}

// 1. 宝箱タイマーの保留条件に戦闘が含まれる
{
  const i = maze.indexOf('function chestPresentationHeldByMenu');
  const seg = maze.slice(i, i + 700);
  check('宝箱演出タイマーは戦闘中も保留する', seg.includes('battleState'), seg.slice(0, 200));
}

// 2. 開封モーション中はエンカウントしない
{
  const i = main.indexOf('distToPlayer < ENCOUNTER_DIST');
  const seg = main.slice(i, i + 500);
  check('開封モーション中はエンカウントで割り込まない',
    seg.includes('chestOpenAnim'), seg.slice(0, 200));
}

// 3. 付与のステージは開封時点で固定する
{
  const i = maze.indexOf('function openChest');
  const seg = maze.slice(i, i + 900);
  check('開封時点のステージを控える', /const chestStageNo/.test(seg));
  const body = maze.slice(i, maze.indexOf('function spawnMimic', i));
  check('証は開けたステージのもの', body.includes('collectStoryItem(chestStageNo'));
  check('抽選系も開けたステージ基準',
    body.includes('rollChestConsumable(chestStageNo')
    && body.includes('rollGoldenChestRarity(chestStageNo')
    && body.includes('getAvailableChestSpecialEntries(chestStageNo'));
}

// 4. あほなミミック逃走コインの保存と保留
{
  const i = maze.indexOf('function scheduleSillyMimicEscape');
  const seg = maze.slice(i, i + 2600);
  check('逃走コイン付与後に保存する', seg.includes('saveGame'));
  check('逃走タイマーはメニュー/会話/戦闘で保留する',
    seg.includes('chestPresentationHeldByMenu') && seg.includes('dialogueOpen'));
}

// 5. Z押しっぱなし漏れ: スイッチ/栄養の扉/ひび割れ/ステージ秘密/隠し壁は押下エッジ
for (const [name, src, fn] of [
  ['スイッチ', maze, 'function updateSwitchButtons'],
  ['栄養の扉', maze, 'function updateNutritionDoors'],
  ['ひび割れ', maze, 'function updateCrackedSecrets'],
  ['ステージ秘密', maze, 'function updateStageInteractables'],
  ['隠し壁', hidden, 'function updateHiddenRooms'],
]) {
  const i = src.indexOf(fn);
  const seg = src.slice(i, i + 9000);
  check(`${name}はZ押しっぱなしで発火しない(押下エッジ)`,
    /JustPressed|justPressed/.test(seg)
    && !seg.includes("if ((keys['z'] || keys['enter']) &&"));
}
check('探索以外で迷路インタラクトキー状態を同期する',
  main.includes('syncMazeInteractKeyState') && main.includes('syncHiddenRoomInteractKeyState'));

// 既存規律の回帰(変更しないもの)
check('村お礼金箱は★4上限対象外のまま(判断待ち・現状維持)',
  !maze.includes('village-') || !/isStarCappedChestId[\s\S]{0,600}thanks/.test(maze));
check('家具抽選は到達・解放済みのみ(回帰)',
  read('js/island-decoration.ts').includes('isStageReachedNo(d.unlockStage)'));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
