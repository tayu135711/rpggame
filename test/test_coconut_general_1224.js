/*
  ココナッツ大将軍 (2026/12/24 ユーザー決定) の回帰テスト
  - ステージ3ボスをマスクメロン将軍からヤシの木原型のココナッツ大将軍へ置き換え
  - 第1形態は黒丸目だけ、第2形態はくぼみ付き濃い赤の斜め睨み目(黒なし)
  - HP0で一度だけ第2形態へ復帰(第1形態80% + 復帰25% = 総HP約105%)
  - ココナッツ化は本編ステージ3の第2形態専用、回避なし、殻HP15%・回復5%
  - 旧名セーブ互換、素材クレジット同期
  実行方法: node test/test_coconut_general_1224.js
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
console.log('== ココナッツ大将軍 2026/12/24 ==');

const config = read('js/config.ts');
const foodGlb = read('js/models-food-glb.ts');
const stage23 = read('js/models-stage2-3.ts');
const battleUi = read('js/battle-ui.ts');
const battleCommands = read('js/battle-commands.ts');
const battleEffects = read('js/battle-effects.ts');
const battleScene = read('js/battle-scene.ts');
const maze = read('js/maze-generate.ts');
const save = read('js/save.ts');
const index = read('index.html');

check('ヤシの木原型GLBが存在し、coconutPalmとして登録されている',
  fs.existsSync(path.join(root, 'images/models/boss-library/palm-tree.glb')) &&
  foodGlb.includes("coconutPalm:") && foodGlb.includes('images/models/boss-library/palm-tree.glb') &&
  foodGlb.includes("'ココナッツ大将軍':   { build: 'coconutPalm', evolvedBuild: 'coconutPalm' }"));
check('旧ココナッツ単体GLBとPoly by Google表記が残っていない',
  !fs.existsSync(path.join(root, 'images/models/food-glb/coconut.glb')) &&
  !read('LICENSES.md').includes('Poly by Google') && !index.includes('Poly by Google'));
check('第1形態は黒丸目、第2形態は濃い赤の斜め目で黒い瞳を作らない',
  foodGlb.includes('0x20140e') && foodGlb.includes('0xc20010') && foodGlb.includes('0xe81c0c') &&
  foodGlb.includes('makeCoconutNutModel') && foodGlb.includes('phase2'));
check('手組みフォールバックもヤシ姿で、手・口・眉・頬を付けない',
  stage23.includes('手組みヤシ姿') && stage23.includes('makeCoconutNutModel') &&
  !stage23.slice(stage23.indexOf('function buildCoconutGeneral'), stage23.indexOf('function buildCoconutGeneralEvolved')).includes('armL.position'));
check('第2形態設定は本編S3限定・攻撃1.1・拡大1.12・体を染めない',
  config.includes('mainStageOnly: 3') && config.includes('atkMult: 1.1') &&
  config.includes('scaleMult: 1.12') && config.includes('colorIntensity: 0'));
check('HPは第1形態80%・復帰25%で、最大HP569なら455→142',
  config.includes('phase1HpPct: 0.8') && config.includes('reviveHpPct: 0.25') &&
  Math.round(569 * 0.8) === 455 && Math.round(569 * 0.25) === 142 &&
  maze.includes('enemyTypeIdx === 13') && maze.includes('currentStageNo === 3'));
check('必殺はココナッツ落としで落下予告の影と赤い輪がある',
  battleEffects.includes("weaponKey === 'coconutdrop'") &&
  battleEffects.includes('CircleGeometry(0.78') && battleEffects.includes('RingGeometry(0.78, 0.92') &&
  battleEffects.includes('makeCoconutNutModel(0.42'));
check('モーションはヤシらしく揺れ・頭突きで、転がり・回転・踏み鳴らしではない',
  battleEffects.includes("'ココナッツ大将軍': { skillMotion: 'wobble', signatureMotion: 'headbutt'") &&
  battleEffects.includes("'大将軍ココナッツ': { skillMotion: 'wobble', signatureMotion: 'headbutt'") &&
  battleEffects.includes("'ココナッツ大将軍': 'sway'"));
check('離脱中の味方は姿を消し、バッジは腐敗ではなくココナッツ化',
  battleScene.includes('!f.coconutTaken') && battleUi.includes("label: 'ココナッツ化'") &&
  battleUi.includes("icon: '🥥'"));
check('殻撃破・ボス撃破・ボス捕獲・戦闘終了で味方が戻る',
  battleCommands.includes("releaseCoconutTakeover(boss, 'shell')") &&
  (battleCommands.match(/releaseCoconutTakeover\(e, 'boss'\)/g) || []).length >= 2 &&
  battleUi.includes("releaseCoconutTakeover(en, 'end')"));
check('旧名セーブ互換(仲間・図鑑・EX・進化形)がある',
  save.includes("'マスクメロン将軍': 'ココナッツ大将軍'") &&
  save.includes("'怒りのマスクメロン将軍': '怒りのココナッツ大将軍'") &&
  save.includes("'大将軍マスクメロン': '大将軍ココナッツ'"));
const credit = '"Palm Tree" by Polyfork (https://polyfork.dev/asset/palm-tree-a307da), CC BY 4.0';
check('素材クレジットがLICENSES・README・公開README・あそびかた・スタッフロールで同期',
  read('LICENSES.md').includes('Polyfork') && read('README.md').includes(credit) &&
  read('public/README.md').includes(credit) && index.includes(credit) &&
  read('js/ending.ts').includes(credit));
check('あそびかたに第2形態とココナッツ化の対処が書かれている',
  index.includes('あやつりココナッツを倒すと、味方は傷つかずに戻ってきます') &&
  index.includes('ぼうぎょや状態異常解除では防げません'));

// ---- ココナッツ化の判定・殻・回復・復帰を実際に動かす ----
async function runBattleChecks() {
  const start = battleUi.indexOf('const COCONUT_TAKEOVER_SHELL_HP_PCT');
  const end = battleUi.indexOf('/**\n * 2026/12/04 追加(eb): 菌王の固有技「腐敗」を実行する。', start);
  const src = battleUi.slice(start, end);
  class Group {
    constructor() { this.children = []; this.userData = {}; this.position = { y: 0 }; }
    add(x) { this.children.push(x); }
  }
  class Obj { constructor() { this.position = { set() {} }; } }
  const logs = [];
  const ctx = {
    console,
    currentStageNo: 3,
    battleState: { enemies: [] },
    battleCameraActionLocked: false,
    THREE: { Group, Object3D: Obj, Mesh: class {}, SphereGeometry: class {}, MeshStandardMaterial: class {} },
    log: (s) => logs.push(String(s)),
    logHeal: (name, amt) => logs.push(`heal:${name}:${amt}`),
    escapeHtml: (s) => String(s),
    updateHpBar() {}, updateAllyHpList() {},
    findModelFor: () => null,
    wait: async () => {},
    window: {
      makeCoconutNutModel: () => ({ position: { y: 0 } }),
      getAllFighters: () => ctx.fighters,
      placeBattleModels() {},
      enemyMeshFor: () => null,
      removeEnemyFromBattle: (e) => {
        const i = ctx.battleState.enemies.indexOf(e);
        if (i >= 0) ctx.battleState.enemies.splice(i, 1);
        return ctx.battleState.enemies.length === 0;
      },
    },
  };
  ctx.window.window = ctx.window;
  vm.createContext(ctx);
  vm.runInContext(transformSync(path.join(root, 'js/battle-ui.ts'), src).code, ctx);

  const hero = { name: '主人公', hp: 100, maxHp: 120, mp: 20, maxMp: 30 };
  const ally = { name: '仲間', hp: 80, maxHp: 100, mp: 10, maxMp: 20 };
  ctx.fighters = [hero, ally];
  const boss = {
    type: { name: 'ココナッツ大将軍' }, enemyTypeIdx: 13, isBoss: true, isPhase2: true,
    hp: 142, maxHp: 569, alive: true, coconutTakeoverPending: true,
    coconutTakeoverUses: 0, coconutTakeoverCooldownRounds: 0,
  };
  ctx.battleState.enemies = [boss];
  check('本編S3第2形態・味方2人ならココナッツ化できる(主人公も候補)',
    ctx.canCoconutTakeover(boss, ctx.fighters) === true);
  check('味方が1人だけなら使わない(詰み防止)',
    ctx.canCoconutTakeover(boss, [hero]) === false);
  ctx.currentStageNo = 4;
  check('ステージ3以外では使わない', ctx.canCoconutTakeover(boss, ctx.fighters) === false);
  ctx.currentStageNo = 3;
  boss.isExBoss = true;
  check('EXでは使わない', ctx.canCoconutTakeover(boss, ctx.fighters) === false);
  boss.isExBoss = false;

  await ctx.performCoconutTakeover(boss);
  const taken = boss.coconutTakeoverTarget;
  const shell = boss.coconutShell;
  check('味方1人が離脱し、敵側にあやつりココナッツが立つ',
    !!taken && taken.coconutTaken === true && taken.rotting === true &&
    !!shell && shell.type.name === `あやつりココナッツ（${taken.name}）` &&
    ctx.battleState.enemies.includes(shell));
  check('殻HPはボス最大HP569の15%=85で、味方HPとは別枠',
    shell.hp === 85 && shell.maxHp === 85 && taken.hp === (taken === hero ? 100 : 80));
  check('殻は捕獲不可・報酬なし',
    shell.type.uncatchable === true && shell.rewardExpMult === 0 && shell.rewardCoinMult === 0);

  boss.hp = 100;
  await ctx.performCoconutShellHeal(shell);
  check('殻は敵行動の最後にボス最大HPの5%=28回復する', boss.hp === 128, String(boss.hp));
  boss.hp = 569;
  await ctx.performCoconutShellHeal(shell);
  check('ボス満タンでは回復量が増えない', boss.hp === 569);

  const hpBefore = taken.hp, mpBefore = taken.mp;
  ctx.releaseCoconutTakeover(boss, 'shell');
  check('殻を倒すと味方は傷つかず戻り、そのターンは行動できない',
    taken.coconutTaken === false && taken.rotting === false &&
    taken.hp === hpBefore && taken.mp === mpBefore &&
    taken.coconutReturnedThisRound === true && !ctx.battleState.enemies.includes(shell));
  check('戻ってから4ターン再使用待ちになる',
    boss.coconutTakeoverCooldownRounds === 4 && boss.coconutTakeoverPending === true &&
    ctx.canCoconutTakeover(boss, ctx.fighters) === false);
  boss.coconutTakeoverCooldownRounds = 0;
  boss.coconutTakeoverUses = 2;
  check('1戦闘最大2回まで', ctx.canCoconutTakeover(boss, ctx.fighters) === false);
}

runBattleChecks().then(() => {
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}).catch((err) => {
  console.error(err);
  process.exit(1);
});
