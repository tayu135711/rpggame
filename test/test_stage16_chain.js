/*
  ステージ16(単独ボス)とステージ17フィナーレの動作テスト (2026/12/04 eb で書き直し)
  旧仕様: ステージ16は 龍のひげ飴の精 → 菌王3段階 の連戦だった。
  新仕様: ステージ16のボスは 龍のひげ飴の精 だけ。菌王はステージ17で
  「1体の形態変化」として戦い、倒すと runStage17Finale(会話 → 麹の精 → エンディング予約)へ進む。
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
  const log = { spawned: [], dialogues: [], saves: 0, toasts: [], guides: [], ending: 0 };
  const noop = () => {};
  const ctx = {
    console, Math, Set, Array, Object, Number,
    ENEMY_TYPES, STORY: {
      stage16KinPhase1: ['a'], stage16KinPhase2: ['b'], stage16KinPhase3: ['c'], stage16FinalVictory: ['d'],
    },
    openedChestIds: new Set(), pendingRecruits: [], pendingDexNewRegistrations: [],
    enemies: [],
    currentStageNo: 16, currentMapMode: 'bossArena',
    KIN_KING_FORM_TYPE_IDX: [68, 52, 53, 54],
    KIN_KING_FORM_HP_MULT: { 68: 0.4, 52: 0.5, 53: 0.6, 54: 0.85 },
    spawnBoss: (x, z, idx) => {
      log.spawned.push(ENEMY_TYPES[idx].name);
      ctx.enemies.push({ isBoss: true, enemyTypeIdx: idx, hp: 2660, maxHp: 2660, type: { name: ENEMY_TYPES[idx].name, baseHp: 2660 } });
    },
    showDialogueOnce: (key, lines, cb) => { log.dialogues.push(key); if (cb) cb(); },
    // ボスの間を作るときに使う部品(中身は見ない)
    clearStageObjects: noop, applyStageMazeSize: () => ({}), setupMazeFloor: noop,
    scene: { fog: { color: { setHex: noop }, near: 0, far: 0 }, background: { setHex: noop }, add: noop },
    hemi: { intensity: 0 }, sun: { intensity: 0 },
    wallMat: { color: { setHex: noop } }, mazeFloorMat: { color: { setHex: noop } },
    minimapWrapEl: { style: {} }, addWallSegment: noop, spawnTorch: noop,
    buildGlowMushroomClusterProp: () => ({ position: { set: noop }, scale: { setScalar: noop } }), stageDecorations: [],
    player: { position: { set: noop }, rotation: {} }, fieldPartyModels: [],
    spawnHealSpot: noop, withSeededRandom: (seed, fn) => fn(), getBossBgm: () => 'x', playBgm: noop,
    WALL_THICKNESS: 0.5,
    document: { getElementById: () => ({ style: {}, set textContent(v) { log.guides.push(v); } }) },
    STAGE_BOSS_TYPE_IDX: { 16: 51, 17: 54 },
  };
  ctx.window = ctx; ctx.globalThis = ctx;
  ctx.window.saveGame = () => { log.saves++; };
  ctx.window.showToast = (m) => log.toasts.push(m);
  ctx.window.calcCaptureLevel = () => 30;
  ctx.window.calcMaxMp = () => 40;
  ctx.window.calcRecruitStats = () => ({ maxHp: 200, hp: 160, atk: 30 });
  ctx.window.markMonsterCaught = () => true;
  ctx.window.queueEnding = () => { log.ending++; };
  vm.createContext(ctx);
  const f = path.join(root, 'js/maze-stage14-16.ts');
  const code = transformSync(f, fs.readFileSync(f, 'utf8')).code;
  vm.runInContext(code, ctx, { filename: f });
  return { ctx, log };
}
const lastSpawn = (log) => log.spawned[log.spawned.length - 1];

console.log('\n[ステージ16は単独ボス]');
{
  const { ctx, log } = makeWorld();
  ctx.setupLateStageBossArena(16);
  check('ボスの間に入ると 龍のひげ飴の精 だけが出る', log.spawned.length === 1 && lastSpawn(log) === '龍のひげ飴の精', log.spawned.join());
  check('連戦の関数はもう無い(stage16BossDefeated / spawnStage16NextBoss / runStage16Finale)',
    typeof ctx.stage16BossDefeated === 'undefined' && typeof ctx.spawnStage16NextBoss === 'undefined' && typeof ctx.runStage16Finale === 'undefined');
  check('連戦の途中記録(stage16-phase)も使わない', ![...ctx.openedChestIds].some(k => k.startsWith('stage16-phase')));
}

console.log('\n[ステージ17のボスは仮の姿で、HPは形態配分ぶんに絞られる]');
{
  const { ctx, log } = makeWorld();
  ctx.setupLateStageBossArena(17);
  check('ボスの間に入ると 寄生虫ビブリオ(仮の姿)が出る', lastSpawn(log) === '寄生虫ビブリオ', lastSpawn(log));
  const boss = ctx.enemies[ctx.enemies.length - 1];
  check('仮の姿のHPは配分0.4倍(2660→1064)に絞られる', boss.maxHp === 1064 && boss.hp === 1064, `maxHp=${boss.maxHp}`);
}

console.log('\n[ステージ17フィナーレ: 会話 → 麹の精 → エンディング]');
{
  const { ctx, log } = makeWorld();
  let nextCalled = 0;
  ctx.runStage17Finale(() => { nextCalled++; });
  check('最後の会話(stage16FinalVictory)のあとにクリア処理(next)が呼ばれる', nextCalled === 1 && log.dialogues.includes('stage16FinalVictory'));
  check('エンディングが予約される(1回)', log.ending === 1);
  check('麹の精が戦闘後の仲間リストに入った(1体)', ctx.pendingRecruits.length === 1 && ctx.pendingRecruits[0].fighter.name === '麹の精');
  check('麹の精のレベル・HP・装備欄が入っている', ctx.pendingRecruits[0].fighter.level === 30 && ctx.pendingRecruits[0].fighter.maxHp === 200 && 'equips' in ctx.pendingRecruits[0].fighter);
  ctx.grantKojiSprite();
  check('もう一度呼んでも二重に仲間にならない', ctx.pendingRecruits.length === 1);
}

console.log(`\n結果: ${passed} 合格 / ${failed} 失敗`);
process.exit(failed ? 1 : 0);
