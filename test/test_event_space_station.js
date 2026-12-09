/* イベント104「星くず宇宙ステーション」の配線・保存・素材の回帰テスト */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function check(name, condition, detail = '') {
  if (condition) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? `\n         ${detail}` : ''}`); }
}

const config = read('js/config.ts');
const maze = read('js/maze-stage14-16.ts');
const event = read('js/event-stage.ts');
const battle = read('js/battle-commands.ts');
const save = read('js/save.ts');
const story = read('js/story.ts');
const sw = read('sw.js');
const types = read('js/models-enemy-types.ts');
const names = [...types.matchAll(/\{ name: '([^']+)'/g)].map(m => m[1]);

console.log('\n[イベント104のステージ定義]');
check('ステージ104の難易度は通常ステージ12相当', /104: 12/.test(config));
check('イベント名が設定されている', /104: '星くず宇宙ステーション'/.test(config));
check('ボスは専用の「冷凍庫の番人」', /104: 75/.test(config) && names[75] === '冷凍庫の番人', names[75]);
check('雑魚は冷凍スイーツ2種', /104: \[43, 44\]/.test(config));
// 2026/12/09 BGM割り当て修正: ボス104は通常戦闘曲の仮置きから専用曲 boss104.bin（PeriTune「Crisis」）へ
check('ステージ/BOSSのBGMが設定されている', /stage104:\s+'audio\/upbeat_area\.bin'/.test(config) && /boss104:\s+'audio\/boss104\.bin'/.test(config));
check('通常ステージ一覧には混ざらない', !/\{ no:104,/.test(config));

console.log('\n[島からイベント104への導線]');
// 2026/12/07 オアシス削除: 入口はステージ選択のイベントタブからの直接出発。
// 解放は相当ステージ(12)クリア、またはステーションクリア済み保護。
const islandStageSrcS = read('js/island-stage.ts');
check('オアシスのハブ入口(ステーションの建物・乗りこみ)が残っていない',
  !/buildEventSpaceStation/.test(event) && !/function enterEventSpaceStation/.test(event) && !/target = 'station';/.test(event));
check('104の解放: ステージ12クリアまたはステーションクリア済み保護',
  islandStageSrcS.includes('return cleared(12) || !!(garden && (garden.stationClears || 0) >= 1);'));
check('イベント出発は解放チェックを通る',
  islandStageSrcS.includes('isEventStageUnlocked(selectedEventStageNo)') && islandStageSrcS.includes('commitStageEntryDeparture'));
check('ステージ104のクリア回数を保存・復元する', /stationClears: Math\.max\(0, Math\.floor\(eventGardenProgress\.stationClears/.test(event) && /stationClears: Math\.max\(0, Math\.floor\(Number\(raw\.stationClears\)/.test(event) && /claimedStationMilestones/.test(event));
check('共通セーブ型にも追加フィールドがある', /stationClears\?: number/.test(save) && /claimedStationMilestones\?: number\[\]/.test(save));

console.log('\n[ステージ104の迷路・戦闘後処理]');
check('宇宙ステーション専用テーマがある', /\n  104: \{[\s\S]*?星くず宇宙ステーション/.test(maze));
check('Kenney景観を104だけに追加する', /stageNo !== 102 && stageNo !== 103 && stageNo !== 104/.test(maze) && /stageNo === 102/.test(maze) && /stageNo === 103/.test(maze) && /addEventKenneyProp\(group, 104/.test(maze));
check('入口から呼ぶsetupStage104Floor1が公開されている', /window\.setupStage104Floor1 = \(\) => setupLateStageFloor1\(104\)/.test(maze));
check('ボス撃破後に104専用フィナーレへ進む', /currentStageNo === 104 && currentMapMode === 'bossArena'[\s\S]*runEventSpaceStationFinale/.test(battle));
check('報酬処理とステージ104の会話がある', /grantEventStationClearRewards/.test(event) && /stage104FinalVictory/.test(event));

console.log('\n[ストーリー・キャッシュ]');
for (const key of ['stage104FloorIntro', 'stage104BossIntro', 'stage104BossVictory', 'stage104FinalVictory']) {
  check(`ストーリー ${key} がある`, new RegExp(`\\n  ${key}: \\[`).test(story));
}
const assets = [
  'floor.glb', 'wall.glb', 'wall-window.glb', 'computer-system.glb',
  'table-display-planet.glb', 'pipe.glb', 'door-double-closed.glb', 'Textures/colormap.png'
];
for (const asset of assets) {
  const relative = `images/models/events/104/${asset}`;
  check(`素材が存在する: ${asset}`, fs.existsSync(path.join(root, relative)) && sw.includes(`./${relative}`));
}

console.log(`\nイベント104テスト結果: ${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
