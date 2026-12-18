/* 悪夢のポップコーンピエロのチェック (2026/12/10 ユーザー決定)
   - 帯のボスより強い水準。2026/12/13に火力をかなり高く・HPをかなり低くした
     (HP=ボスHP×0.6、こうげき=ボスこうげき×3.6。短時間で倒せるが受けると危ない形。
     経験値・コインの基準は従来のHP式×2.2で固定し報酬は不変)
   - 劇場ダーツの大外れ(的の7.5%)で出る。2026/12/18に与ダメージ平均約300へ固定し、
     序盤は倒せず終盤でやっと倒せる形にした。出現前に警告、逃走可能
   - 報酬はコイン×6・経験値×3+装備1品(★4まで。星5の方針を守る)
   - 捕獲不可・図鑑に載らない(分母71種は不変) */
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const repoRoot = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(repoRoot, p), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
console.log('\n[悪夢のポップコーンピエロのチェック]');

const POOLS = { 5: [16, 12, 14, 18, 22, 10], 17: [75, 76, 77, 78, 79, 73] };
const TYPES = [];
TYPES[16] = { baseHp: 65, atk: 12 }; TYPES[12] = { baseHp: 80, atk: 13 }; TYPES[14] = { baseHp: 76, atk: 17 };
TYPES[18] = { baseHp: 96, atk: 15 }; TYPES[22] = { baseHp: 90, atk: 16 }; TYPES[10] = { baseHp: 70, atk: 12 };
TYPES[75] = { baseHp: 210, atk: 30 }; TYPES[76] = { baseHp: 201, atk: 34 }; TYPES[77] = { baseHp: 195, atk: 31 };
TYPES[78] = { baseHp: 220, atk: 32 }; TYPES[79] = { baseHp: 240, atk: 29 }; TYPES[73] = { baseHp: 213, atk: 33 };
TYPES[17] = { baseHp: 140, atk: 23 }; TYPES[54] = { baseHp: 600, atk: 44 };
const statsFn = loadActualFunction('js/config.ts', 'getNightmareClownStatsForStage', {
  STAGE_MOB_TYPE_IDX: POOLS, ENEMY_TYPES: TYPES, scaleEnemyHp: (v) => Math.round(v * 1.5),
  STAGE_BOSS_TYPE_IDX: { 5: 17, 17: 54 }, BOSS_HP_MULT: 7.7,
  NIGHTMARE_CLOWN_BOSS_HP_MULT: 0.6, NIGHTMARE_CLOWN_BOSS_ATK_MULT: 3.6,
  NIGHTMARE_CLOWN_REWARD_HP_MULT: 2.2, NIGHTMARE_CLOWN_ATK: 400,
  // 2026/12/12 追加(敵バランス調整): ステージ17ボスのHP倍率1.05に追随する
  // 2026/12/13 再調整: ステージ17は雑魚HP×3.20・こうげき×2.20、ボスこうげき×1.10
  getEnemyStageScale: (s) => (s === 17 ? { hp: 3.2, atk: 2.2, bossHp: 1.05, bossAtk: 1.10 } : { hp: 1, atk: 1, bossHp: 1, bossAtk: 1 }),
});
const stats = (s) => statsFn.invoke(s);
{
  const s5 = stats(5);
  check('ステージ5は HP647・こうげき400(HPはボスHP1078の0.6倍、与ダメージ平均約300)', s5.hp === 647 && s5.atk === 400, JSON.stringify(s5));
  check('ステージ5の報酬基準は従来HP2372のまま(経験値・コイン不変)', s5.rewardBaseHp === 2372, JSON.stringify(s5));
  const s17 = stats(17);
  check('ステージ17は HP2911・こうげき400(HPだけ終盤水準、与ダメージ平均約300)', s17.hp === 2911 && s17.atk === 400, JSON.stringify(s17));
  check('ステージ17の報酬基準は従来HP10672のまま', s17.rewardBaseHp === 10672, JSON.stringify(s17));
  const fb = loadActualFunction('js/config.ts', 'getNightmareClownStatsForStage', {
    NIGHTMARE_CLOWN_BOSS_HP_MULT: 0.6, NIGHTMARE_CLOWN_BOSS_ATK_MULT: 3.6,
    NIGHTMARE_CLOWN_REWARD_HP_MULT: 2.2, NIGHTMARE_CLOWN_ATK: 400,
  }).invoke(17);
  check('データが無い環境では代替式になる(低HP・高火力、報酬基準は従来式)', fb.hp === 3700 && fb.atk === 400 && fb.rewardBaseHp === 2130, JSON.stringify(fb));
}

const config = read('js/config.ts');
const maze = read('js/maze-generate.ts');
const battleScene = read('js/battle-scene.ts');
const battleCommands = read('js/battle-commands.ts');
const models = read('js/models-scenery.ts');
const types = read('js/models-enemy-types.ts');

check('大外れは的の7.5%(旧ハズレ30%×25%と同割合)', config.includes('const NIGHTMARE_CLOWN_ATK = 400;') && maze.includes("span: 0.075"));
check('捕獲不可で図鑑の分母に影響しない', maze.includes('uncatchable: true') && !types.includes('悪夢のポップコーンピエロ'));
check('逃走可能(逃げにくさ0.1、ボス級フラグなし)', maze.includes('fleeResistance: 0.1') && maze.includes("isNightmareClown: kind === 'nightmare'"));
check('出現前に強い敵の警告が出る', maze.includes('ヤバそうなヤツに出会ったよ！ あれは…サーカスの悪夢だ！'));
check('警告の話者は主人公ではなく仲間になる', maze.includes('f && f.name && !f.isTrainer') && !maze.includes("f.name !== '主人公'"));
check('赤い幕とタイトルの登場演出がある', read('index.html').includes('id="nightmare-curtain"')
  && read('css/style.css').includes('.nightmare-curtain-panel')
  && maze.includes('startNightmareClownStaging'));
check('演出中は操作が止まる', read('js/main.ts').includes('nightmareStagingActive'));
check('フィールドで追ってくる(経路追跡・ゲートで逃げ切り)', maze.includes('chaseEvent: true')
  && maze.includes('NIGHTMARE_CHASE_TIME_LIMIT = 75')
  && maze.includes('ボスの間のゲートまで逃げ切れば大丈夫'));
check('戦闘は逃走可能で、逃げれば追跡が再開する', maze.includes('fleeableEvent: true'));
check('劇場ダーツの案内でも警告する', maze.includes('大外れは、とんでもないのが追ってくるから気をつけてね！'));
check('報酬はコイン×6・経験値×3', maze.includes("rewardCoinMult: kind === 'nightmare' ? 6 : 2.2") && maze.includes("rewardExpMult: kind === 'nightmare' ? 3 : 1.5"));
check('倒すと装備を落とす(★4まで、星5の方針を守る)', battleCommands.includes('isNightmareClown') && battleCommands.includes('Math.min(4, rolled || 3)'));
check('戦闘ではボスより大きく出る(高さ2.6)', battleScene.includes('isNightmareClown') && battleScene.includes('? 2.6'));
check('専用モデルがある', models.includes('function buildNightmareClown()') && models.includes('window.buildNightmareClown = buildNightmareClown;'));
check('技は悪夢ジャグリング(全体0.9倍)', maze.includes("name: '悪夢ジャグリング', dmgMult: 0.9, aoe: true"));

check('内蔵の長い腕を登録し自動追加の手足と重ならない',
  models.includes('g.userData.armL = arm') && models.includes('g.userData.legL = dummyLeg();'));

console.log(`\ntest_nightmare_clown: ${passed}件 合格 / ${failed}件 不合格`);
process.exit(failed > 0 ? 1 : 0);
