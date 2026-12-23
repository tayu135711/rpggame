// test_night_maze_guide_1223.js — 迷宮・進行の案内不一致修正 (2026/12/23)
// 1. 無限の島の帰還門案内がタッチ端末でも「Zキー」固定だった
//    → interactKeyDeLabel() で端末に合わせる (PC: Zで / タッチ: 「はなす」ボタンで)。
// 2. イベント106の操作ヘルプが「調べる: Eキー」だけで、近づくと出る
//    タッチ用ボタンと Enter キーが案内されていなかった。
// 3. 試練祭壇の神様セリフが、ステージ11本線ボスの置き換え後も
//    旧ボス「おにぎりロード」が待つと案内していた (現行はバーガーファイター。
//    おにぎりロードは中ボスとして脇に残るため種族名・記録は変えない)。
// 4. 航行HUDの「つぎの目的」が、港を持たないステージ17では近い島案内へ
//    落ちて最終決戦を伝えていなかった。
// 数値・判定・報酬・解放条件・セーブ形式は変えない案内だけの修正。
// 実行方法: node test/test_night_maze_guide_1223.js
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

let passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
}
const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

console.log('--- 無限の島: 帰還門案内が端末に合う ---');
const infinite = read('js/infinite-island.ts');
check('帰還門案内は interactKeyDeLabel() を使う',
  infinite.includes('帰還の門 （${interactKeyDeLabel()}島へ戻る）'));
check('「Zキーで島へ戻る」固定文が残っていない',
  !infinite.includes('Zキーで島へ戻る'));

console.log('--- イベント106: 調べる操作の案内 ---');
const eventStage = read('js/event-stage.ts');
check('ヘルプにボタンと E・Enter キーを出す',
  eventStage.includes('調べる: 近づいてボタン / E・Enterキー'));
check('実判定も E / Enter キーとボタンで調べられる',
  eventStage.includes("e.key === 'e' || e.key === 'E' || e.key === 'Enter'")
    && eventStage.includes('data-nt-action="collect"'));

console.log('--- 試練祭壇: 神様セリフの相手が現行ボス ---');
const stage10 = read('js/maze-stage10.ts');
check('神様セリフ4箇所がバーガーファイターを案内する',
  stage10.includes('バーガーファイターが 待っているよ')
    && stage10.includes('バーガーファイターへの備えだよ')
    && stage10.includes('バーガーファイターが、目覚めようとしている')
    && stage10.includes('バーガーファイターに 立ち向かう備えは'));
check('祭壇ファイルに旧ボス名の案内が残っていない',
  !stage10.includes('おにぎりロード'));
const story = read('js/story.ts');
check('おにぎりロードは中ボスとして残る記録を消していない',
  story.includes('おにぎりロードは中ボスとして、回廊の脇で控えている'));

console.log('--- 航行HUD: 港が無い目的 (試練 / ステージ17) ---');
function islandLabel({ trial = null, unlocked17 = false, cleared17 = false } = {}) {
  return loadActualFunction('js/sailing.ts', 'sailIslandObjectiveLabel', {
    getTrialGateObjectiveInfo: () => trial,
    sailIsStageUnlocked: (no) => no === 17 && unlocked17,
    isStageCleared: (no) => no === 17 && cleared17,
    sailStageNameOf: (no) => (no === 17 ? '最終決戦の間' : ''),
  }).invoke();
}
check('試練ゲート中は試練ラベルを優先する',
  islandLabel({ trial: { label: '試練を あと3つ' }, unlocked17: true }) === '試練を あと3つ');
check('ステージ17解放・未クリアでは最終決戦を目的に出す',
  islandLabel({ unlocked17: true }) === 'ステージ17「最終決戦の間」');
check('ステージ17未解放では目的ラベルを出さない',
  islandLabel({ unlocked17: false }) === null);
check('ステージ17クリア後は目的ラベルを出さない',
  islandLabel({ unlocked17: true, cleared17: true }) === null);
const sailing = read('js/sailing.ts');
check('航行HUDとE2E取得の両方が同じラベル関数を使う',
  (sailing.match(/sailIslandObjectiveLabel\(\)/g) || []).length >= 3);

console.log(`\n== ${passed} PASS / ${failed} FAIL ==`);
process.exit(failed > 0 ? 1 : 0);
