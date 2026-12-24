// 迷宮ギミック「終わったあと」の場面切替片付けテスト (2026-12-24 周A)
// (node test/test_maze_gimmick_after_state_1224.js)
//
// 不具合: わなは beginMazePlacement を呼ぶステージでしか作り直されず、
// clearStageObjects はわなの見た目(stageDecorations)だけを破棄していた。
// そのため、わなのあるステージ(2,3,5,6,7,8,13,14,15,16)から島を経て
// 台帳を使わないステージ(4,9,11,12,17,101〜105等)へ入ると、前の
// ステージのわなが見えないまま残り、とげ・杵のダメージと吹き飛び、
// 炭酸の吹き飛び、はちみつの減速がそのまま発動していた
// (updateMazeTraps / getTrapMoveSpeedMult にステージ判定が無い)。
// 同系統: ポップコーン飛行・熟れた床の落下・ステージ12落とし穴の落下は
// 場面切替で状態が残り、別場面で接地補正が止まる/落下が完了して
// 位置が跳ぶ。渦ワープのクールダウンとトロッコ乗車フラグも残っていた。
// 修正: clearStageObjects(場面切替の共通片付け)で全部そろえて解く。
// ただし熟れた床の着地予約(stage3FallLandingPending)は、落下完了→
// setupStage3Floor1 の中で読まれるため、ここでは消さない。
const fs = require('fs');
const path = require('path');

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const gen = read('js/maze-generate.ts');

// clearStageObjects 本体を取り出す
const clearStart = gen.indexOf('function clearStageObjects()');
check('clearStageObjects が存在する', clearStart >= 0);
const clearBody = clearStart >= 0 ? gen.slice(clearStart, gen.indexOf('\nlet stageSecretHintUntil', clearStart)) : '';
check('clearStageObjects 本体を取り出せる', clearBody.length > 1000, `len=${clearBody.length}`);

// 1. わな本体(判定・吹き飛び・硬直・無敵・時計)を場面切替で解く
check('場面切替で clearMazeTraps() を呼ぶ', /clearMazeTraps\(\)/.test(clearBody));
const clearTrapsStart = gen.indexOf('function clearMazeTraps()');
const clearTrapsBody = gen.slice(clearTrapsStart, gen.indexOf('if (typeof window', clearTrapsStart));
check('clearMazeTraps が mazeTraps を空にする', /mazeTraps = \[\]/.test(clearTrapsBody));
check('clearMazeTraps が吹き飛びを持ち越さない', /trapKnockback = null/.test(clearTrapsBody));
check('clearMazeTraps が硬直・無敵を戻す',
  /trapStunUntilSec = 0/.test(clearTrapsBody) && /trapInvulnUntilSec = 0/.test(clearTrapsBody));

// 前提の固定: 台帳を使わないステージが実在し、わな更新にステージ判定が無い
// (だからこそ共通片付け側で解く必要がある)
for (const f of ['js/maze-stage4.ts', 'js/maze-stage9.ts', 'js/maze-stage11.ts', 'js/maze-stage12.ts']) {
  check(`${f} は beginMazePlacement を呼ばない(前提)`, !read(f).includes('beginMazePlacement('));
}
const updateTrapsStart = gen.indexOf('function updateMazeTraps(');
const updateTrapsHead = gen.slice(updateTrapsStart, updateTrapsStart + 900);
check('updateMazeTraps は場面モードと村だけで絞る(前提)',
  updateTrapsHead.includes("currentMapMode !== 'stage'") && !updateTrapsHead.includes('TRAP_STAGES'));

// 2. 同系統の飛行・落下状態を場面切替で解く
check('場面切替で resetStage7Gimmicks() を呼ぶ(ポップコーン飛行・網・火柱)',
  /resetStage7Gimmicks\(\)/.test(clearBody));
check('場面切替で clearStage12PitfallTimer() を呼ぶ(ステージ12落下)',
  /clearStage12PitfallTimer\(\)/.test(clearBody));
check('場面切替で stage3RipeFall を解く(熟れた床の落下)',
  /stage3RipeFall = null/.test(clearBody));
check('熟れた床の着地予約は消さない(落下完了後の着地を壊さない)',
  !/stage3FallLandingPending = false/.test(clearBody));

// 3. 渦ワープのクールダウンとトロッコ乗車フラグを持ち越さない
check('場面切替で mazeWarpCooldownUntil を戻す', /mazeWarpCooldownUntil = 0/.test(clearBody));
check('場面切替で stage16TrolleyRiding を下ろす', /stage16TrolleyRiding = false/.test(clearBody));

// 4. 既存の片付けが消えていない(回帰)
check('驚き要素・隠し部屋・ゼリー・泉の片付けが残っている',
  clearBody.includes('clearSurpriseElements()')
  && clearBody.includes('clearHiddenRooms()')
  && clearBody.includes('jellySlideDir = null')
  && clearBody.includes('healSpringUsedThisRun = false'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
