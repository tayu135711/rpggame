/*
  ステージ16の連戦の動作テスト (2026/11/20 追加)
  龍のひげ飴の精 → ベタベタ菌王 → ぷくぷく菌王 → のこりび菌王 の順に出るか、
  途中で島へ戻ってもセーブから続きの段階で始まるか、クリア後は記録が消えるか、麹の精が1回だけ仲間になるかを、
  ゲーム本体を起動せず、必要な部品だけ作り物(モック)にして確かめる。
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');
const root = path.join(__dirname, '..');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

// 敵の一覧(名前の並び)を本物の定義ファイルから読む
const typesSrc = fs.readFileSync(path.join(root, 'js/models-enemy-types.ts'), 'utf8').replace(/\r\n/g, '\n');
const body = typesSrc.slice(typesSrc.indexOf('const ENEMY_TYPES'));
const ENEMY_NAMES = [...body.matchAll(/\n  \{ name: '([^']+)'(?:,\s+color: (0x[0-9a-fA-F]+))?/g)].map(m => m[1]);
const ENEMY_TYPES = ENEMY_NAMES.map(name => ({ name, color: 0xffffff, element: 'dark', baseHp: 100 }));

function makeWorld() {
  const log = { spawned: [], dialogues: [], saves: 0, toasts: [], guides: [] };
  const noop = () => {};
  const ctx = {
    console, Math, Set, Array, Object, Number,
    ENEMY_TYPES, STORY: {
      stage16KinPhase1: ['a'], stage16KinPhase2: ['b'], stage16KinPhase3: ['c'], stage16FinalVictory: ['d'],
    },
    openedChestIds: new Set(), pendingRecruits: [], pendingDexNewRegistrations: [],
    currentStageNo: 16, currentMapMode: 'bossArena',
    spawnBoss: (x, z, idx) => log.spawned.push(ENEMY_TYPES[idx].name),
    showDialogueOnce: (key, lines, cb) => { log.dialogues.push(key); if (cb) cb(); },
    // ボスの間を作るときに使う部品(中身は見ない)
    clearStageObjects: noop, applyStageMazeSize: () => ({}), setupMazeFloor: noop,
    scene: { fog: { color: { setHex: noop }, near: 0, far: 0 }, background: { setHex: noop }, add: noop },
    hemi: { intensity: 0 }, sun: { intensity: 0 },
    wallMat: { color: { setHex: noop } }, mazeFloorMat: { color: { setHex: noop } },
    minimapWrapEl: { style: {} }, addWallSegment: noop, spawnTorch: noop,
    buildGlowMushroomClusterProp: () => ({ position: { set: noop } }), stageDecorations: [],
    player: { position: { set: noop }, rotation: {} }, fieldPartyModels: [],
    spawnHealSpot: noop, withSeededRandom: (seed, fn) => fn(), getBossBgm: () => 'x', playBgm: noop,
    WALL_THICKNESS: 0.5,
    document: { getElementById: () => ({ style: {}, set textContent(v) { log.guides.push(v); } }) },
    STAGE_BOSS_TYPE_IDX: { 16: 51 },
  };
  ctx.window = ctx; ctx.globalThis = ctx;
  ctx.window.saveGame = () => { log.saves++; };
  ctx.window.showToast = (m) => log.toasts.push(m);
  ctx.window.calcCaptureLevel = () => 30;
  ctx.window.calcMaxMp = () => 40;
  ctx.window.calcRecruitStats = () => ({ maxHp: 200, hp: 160, atk: 30 });
  ctx.window.markMonsterCaught = () => true;
  vm.createContext(ctx);
  const f = path.join(root, 'js/maze-stage14-16.ts');
  const code = transformSync(f, fs.readFileSync(f, 'utf8')).code;
  vm.runInContext(code, ctx, { filename: f });
  return { ctx, log };
}
const lastSpawn = (log) => log.spawned[log.spawned.length - 1];

console.log('\n[最初から: ひげ飴 → 菌王①②③]');
{
  const { ctx, log } = makeWorld();
  ctx.setupLateStageBossArena(16);
  check('ボスの間に入ると最初は 龍のひげ飴の精', lastSpawn(log) === '龍のひげ飴の精', lastSpawn(log));
  check('ひげ飴を倒すと「連戦の途中」(true)で、クリア扱いにならない', ctx.stage16BossDefeated() === true);
  check('途中経過がセーブされた(phase:1)', ctx.openedChestIds.has('stage16-phase:1') && log.saves === 1);
  ctx.spawnStage16NextBoss();
  check('次に ベタベタ菌王 が出る(会話 stage16KinPhase1 のあと)', lastSpawn(log) === 'ベタベタ菌王' && log.dialogues.includes('stage16KinPhase1'), log.spawned.join());
  check('菌王①を倒すと途中(true)・記録は phase:2 だけ(1は消える)', ctx.stage16BossDefeated() === true && ctx.openedChestIds.has('stage16-phase:2') && !ctx.openedChestIds.has('stage16-phase:1'));
  ctx.spawnStage16NextBoss();
  check('次に ぷくぷく菌王', lastSpawn(log) === 'ぷくぷく菌王', lastSpawn(log));
  check('菌王②を倒すと途中(true)', ctx.stage16BossDefeated() === true);
  ctx.spawnStage16NextBoss();
  check('次に のこりび菌王', lastSpawn(log) === 'のこりび菌王', lastSpawn(log));
  check('最後の1体を倒すと false(=通常のクリア処理へ進む)', ctx.stage16BossDefeated() === false);
  check('クリア後は途中経過の記録が全部消える', [1, 2, 3].every(i => !ctx.openedChestIds.has(`stage16-phase:${i}`)));
  check('出た順番が 龍のひげ飴の精 → ベタベタ → ぷくぷく → のこりび', log.spawned.join() === '龍のひげ飴の精,ベタベタ菌王,ぷくぷく菌王,のこりび菌王', log.spawned.join());

  console.log('\n[最後の会話と麹の精]');
  let nextCalled = 0;
  ctx.runStage16Finale(() => { nextCalled++; });
  check('最後の会話(stage16FinalVictory)のあとにクリア処理(next)が呼ばれる', nextCalled === 1 && log.dialogues.includes('stage16FinalVictory'));
  check('麹の精が戦闘後の仲間リストに入った(1体)', ctx.pendingRecruits.length === 1 && ctx.pendingRecruits[0].fighter.name === '麹の精');
  check('麹の精のレベル・HP・装備欄が入っている', ctx.pendingRecruits[0].fighter.level === 30 && ctx.pendingRecruits[0].fighter.maxHp === 200 && 'equips' in ctx.pendingRecruits[0].fighter);
  ctx.grantKojiSprite();
  check('もう一度呼んでも二重に仲間にならない', ctx.pendingRecruits.length === 1);

  console.log('\n[クリア後にもう一度]');
  ctx.setupLateStageBossArena(16);
  check('クリア後にボスの間へ入ると、最初の 龍のひげ飴の精 から', lastSpawn(log) === '龍のひげ飴の精', lastSpawn(log));
}

console.log('\n[途中で島へ戻っても続きから]');
{
  const { ctx, log } = makeWorld();
  ctx.openedChestIds.add('stage16-phase:2'); // セーブに「ぷくぷく菌王の手前」まで進んだ記録がある
  ctx.setupLateStageBossArena(16);
  check('phase:2 のセーブがあると ぷくぷく菌王 から始まる', lastSpawn(log) === 'ぷくぷく菌王', lastSpawn(log));
  check('そこから倒すと 次は のこりび菌王', ctx.stage16BossDefeated() === true && (ctx.spawnStage16NextBoss(), lastSpawn(log) === 'のこりび菌王'));
  check('のこりび菌王を倒すと終わり(false)', ctx.stage16BossDefeated() === false);
}

console.log('\n[他のステージでは動かない]');
{
  const { ctx } = makeWorld();
  ctx.currentStageNo = 15;
  check('ステージ15のボス撃破では false(普通にクリア)', ctx.stage16BossDefeated() === false);
  ctx.currentStageNo = 16; ctx.currentMapMode = 'stage';
  check('ステージ16でもボスの間でなければ false', ctx.stage16BossDefeated() === false);
}

console.log(`\n結果: ${passed} 合格 / ${failed} 失敗`);
process.exit(failed ? 1 : 0);
