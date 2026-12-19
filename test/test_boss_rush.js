/*
  ボスラッシュ20連戦 (2026/12/09) の回帰テスト
  ・対戦表20体の順序・種族・出身ステージ
  ・目標カーブの単調性 (1戦目≧ステージ17ボス級、20戦目が最大) と
    spawnBoss の出現倍率で目標HP・目標攻撃へ寄ること (菌王は4形態合計)
  ・シミュレーション: Lv90パーティで「しっかり準備すれば制覇可能・
    無策では途中で力尽きる」と経済 (コイン・経験値) の釣り合い
  ・HP/MP持ち越し (連戦の合間に回復しない)、逃走・捕獲不可、
    図鑑の撃破記録、節目コインの一度だけ付与、制覇報酬の二重付与防止
  ・セーブ互換 (bossRushGate は任意項目、旧セーブは初期値)
  ・ゲート (第4海域・ステージ17クリア前は出ない) と海図マーカー、
    船首像・ゲートマントが店・宝箱・試練の入手経路に入らないこと
  実行方法: node test/test_boss_rush.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const bossRushSrc = read('js/boss-rush.ts');
const battleUi = read('js/battle-ui.ts');
const battleCommands = read('js/battle-commands.ts');
const battleEffects = read('js/battle-effects.ts');
const sailing = read('js/sailing.ts');
const shipParts = read('js/ship-parts.ts');
const config = read('js/config.ts');
const party = read('js/party.ts');
const save = read('js/save.ts');
const islandDex = read('js/island-dex.ts');
const islandStage = read('js/island-stage.ts');
const mazeGenerate = read('js/maze-generate.ts');
const enemyTypesSrc = read('js/models-enemy-types.ts');
const indexHtml = read('index.html');
const mainTs = read('src/main.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

// ---- ENEMY_TYPES の素の数値をソースから抜く (並び順 = typeIdx) ----
const enemyTypes = [];
{
  const re = /\{\s*name:\s*'([^']+)',[^}]*?baseHp:\s*(\d+),[^}]*?atk:\s*(\d+),[^}]*?element:\s*'(\w+)'[^}]*?\}/gs;
  let m;
  while ((m = re.exec(enemyTypesSrc)) !== null) {
    enemyTypes.push({ name: m[1], baseHp: Number(m[2]), atk: Number(m[3]), element: m[4], bodySlam: /bodySlam:\s*true/.test(m[0]) });
  }
}
check('ENEMY_TYPES を70種以上抜き出せる', enemyTypes.length >= 70, `got ${enemyTypes.length}`);

// ---- boss-rush.ts を変換して vm で読み込む ----
const transformed = transformSync('boss-rush.ts', bossRushSrc).code;
let shipPartGrants = [];
let mantleCreates = 0;
const sandbox = {
  console,
  performance: { now: () => 0 },
  document: { getElementById: () => null },
  THREE: {},
  window: null,
  setTimeout: () => 0,
  clearTimeout: () => {},
};
sandbox.window = sandbox;
sandbox.window.ENEMY_TYPES = enemyTypes;
sandbox.window.BOSS_HP_MULT = 7.7;
sandbox.window.BOSS_HP_MULT_STAGE1 = 3.3;
sandbox.window.BOSS_HP_MULT_STAGE2 = 5.0;
sandbox.window.BOSS_HP_MULT_STAGE3 = 5.5;
sandbox.window.BOSS_ATK_MULT_STAGE1 = 1.0;
sandbox.window.KIN_KING_FORM_TYPE_IDX = [68, 52, 53, 54];
sandbox.window.KIN_KING_FORM_HP_MULT = { 68: 0.4, 52: 0.5, 53: 0.6, 54: 0.85 };
sandbox.window.coins = 0;
sandbox.window.playerEquipInventory = [];
sandbox.grantShipPart = (key) => { shipPartGrants.push(key); return true; };
sandbox.createEffectEquipItem = (key) => { mantleCreates++; return { name: 'おうごんのゲートマント', effectEquipKey: key }; };
sandbox.saveGame = () => {};
sandbox.isStageCleared = () => true;
vm.createContext(sandbox);
vm.runInContext(transformed, sandbox);

const W = sandbox.window;
const lineup = W.BOSS_RUSH_LINEUP;

// ---- 対戦表 ----
console.log('\n[対戦表]');
check('20戦ぶんある', Array.isArray(lineup) && lineup.length === 20);
const expectedIdx = [1, 90, 13, 15, 91, 92, 93, 94, 36, 37, 38, 39, 95, 41, 42, 45, 96, 97, 66, 68];
check('種族の順序が仕様どおり', JSON.stringify(lineup.map(e => e.typeIdx)) === JSON.stringify(expectedIdx),
  JSON.stringify(lineup.map(e => e.typeIdx)));
const expectedNames = ['バースデーケーキ王', 'ジンジャーブレッド将軍', 'マスクメロン将軍', 'ケガ二マン', 'ぷかぷかいか', 'クラーケン大王',
  'ブリトーファイター', 'まるパンファイター', 'カニ衛兵隊長・壱', 'カニ衛兵隊長・弐', 'カニ衛兵隊長・参',
  'カニロード', 'バーガーファイター', 'マロンライダー', 'ダークモンブラン', 'キーンとひめ', 'パンプキンナイト',
  'わたあめおばけ', 'ムキムキマン', '寄生虫ビブリオ'];
check('種族名が仕様どおり (20戦目は菌王の仮の姿)',
  lineup.every((e, i) => enemyTypes[e.typeIdx] && enemyTypes[e.typeIdx].name === expectedNames[i]),
  lineup.map(e => enemyTypes[e.typeIdx] && enemyTypes[e.typeIdx].name).join(','));
const expectedStages = [1, 2, 3, 4, 5, 6, 7, 8, 9, 9, 9, 9, 11, 12, 13, 14, 15, 16, 3, 17];
check('出身ステージ (登場演出・BGM・複数回攻撃の帯) が仕様どおり',
  JSON.stringify(lineup.map(e => e.originStage)) === JSON.stringify(expectedStages));

// ---- 目標カーブ ----
console.log('\n[目標カーブ]');
const hpCurve = Array.from({ length: 20 }, (_, i) => W.bossRushTargetHp(i));
const atkCurve = Array.from({ length: 20 }, (_, i) => W.bossRushTargetAtk(i));
check('目標HPは単調増加', hpCurve.every((v, i) => i === 0 || v > hpCurve[i - 1]), hpCurve.join(','));
check('目標攻撃は単調増加', atkCurve.every((v, i) => i === 0 || v > atkCurve[i - 1]), atkCurve.join(','));
const stage17Form3Hp = Math.round(600 * 7.7 * 0.85); // のこりび菌王 3927
check('1戦目HPがステージ17ボス級以上', hpCurve[0] >= stage17Form3Hp, `${hpCurve[0]} >= ${stage17Form3Hp}`);
check('1戦目攻撃がステージ17ボス級 (70の8割以上)', atkCurve[0] >= 56, `${atkCurve[0]}`);
check('20戦目が最大', hpCurve[19] === Math.max(...hpCurve) && atkCurve[19] === Math.max(...atkCurve));

function spawnMults(stage) {
  return {
    hpMult: stage === 1 ? 3.3 : stage === 2 ? 5.0 : stage === 3 ? 5.5 : 7.7,
    atkMult: stage === 1 ? 1.0 : 1.6,
  };
}
let boostOk = true; const boostDetail = [];
lineup.forEach((entry, i) => {
  const boost = W.bossRushBoostFor(i);
  const mults = spawnMults(entry.originStage);
  let hp, atk;
  if (i === 19) {
    hp = W.bossRushKinKingPoolHp() * boost.hpMult;
    atk = enemyTypes[54].atk * mults.atkMult * boost.atkMult;
  } else if (entry.typeIdx === 40) {
    hp = hpCurve[i]; atk = atkCurve[i]; // 直接指定を目標値へ差し替える
  } else {
    hp = enemyTypes[entry.typeIdx].baseHp * mults.hpMult * boost.hpMult;
    atk = enemyTypes[entry.typeIdx].atk * mults.atkMult * boost.atkMult;
  }
  if (Math.abs(hp - hpCurve[i]) > hpCurve[i] * 0.02 || Math.abs(atk - atkCurve[i]) > atkCurve[i] * 0.02) {
    boostOk = false; boostDetail.push(`${i + 1}戦目 hp=${Math.round(hp)}/${hpCurve[i]} atk=${Math.round(atk)}/${atkCurve[i]}`);
  }
});
check('出現倍率で全戦のHP・攻撃が目標値へ寄る (±2%)', boostOk, boostDetail.join(' / '));
check('菌王の形態変化へブーストを引き継ぐ配線がある',
  battleEffects.includes('bossRushHpBoost') && battleEffects.includes('bossRushAtkBoost'));
check('バーガーファイターは直接指定ではなく目標値へ差し替える',
  bossRushSrc.includes('entry.typeIdx === 95') && bossRushSrc.includes('bossRushTargetHp(fightIndex)'));

// ---- シミュレーション (実ダメージ式の近似) ----
console.log('\n[シミュレーション]');
function makeParty() {
  return [
    { name: '主人公', maxHp: 880, hp: 880, atk: 168, mp: 163, maxMp: 163, level: 90, exp: 0, role: 'attack', skillMult: 1.35, skillMp: 8 },
    { name: '回復役', maxHp: 830, hp: 830, atk: 150, mp: 163, maxMp: 163, level: 90, exp: 0, role: 'healer', skillMult: 1.2, skillMp: 7, healPct: 0.38, healMp: 7, aoeHealPct: 0.32, aoeHealMp: 9 },
    { name: '攻撃役', maxHp: 810, hp: 810, atk: 160, mp: 163, maxMp: 163, level: 90, exp: 0, role: 'attack', skillMult: 1.45, skillMp: 9 },
    { name: '支援役', maxHp: 850, hp: 850, atk: 145, mp: 163, maxMp: 163, level: 90, exp: 0, role: 'support', skillMult: 1.25, skillMp: 8, reviveMp: 13 },
  ];
}
function calcNextExp(lv) { return Math.floor(150 * Math.pow(1.05, lv - 1)); }
function planFor(stage, isNokoribi) {
  if (isNokoribi) return { count: 4, mult: 0.5 };
  if (stage >= 1 && stage <= 6) return { count: 2, mult: 0.75 };
  if (stage >= 13 && stage <= 17) return { count: 3, mult: 0.6 };
  return { count: 3, mult: 0.55 };
}
function simulate(policy, items, seed) {
  let s = seed;
  const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  const party = makeParty();
  const inv = { ...items };
  const used = { potionMax: 0, potionL: 0, mpPotion: 0, reviveMax: 0 };
  let totalCoins = 0, totalExp = 0, wins = 0;
  const roundsPerFight = [];
  for (let i = 0; i < 20; i++) {
    const entry = lineup[i];
    const base = enemyTypes[entry.typeIdx];
    let bossHp = hpCurve[i];
    const bossMaxHp = bossHp;
    let bossAtk = atkCurve[i];
    const isKin = i === 19;
    let charged = false, rounds = 0, debuffTurns = 0;
    while (bossHp > 0 && party.some(f => f.hp > 0) && rounds < 80) {
      rounds++;
      for (const f of party) {
        if (bossHp <= 0 || f.hp <= 0) continue;
        const alive = party.filter(x => x.hp > 0);
        const fainted = party.filter(x => x.hp <= 0);
        const hurt = alive.slice().sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
        let acted = false;
        if (policy.heal) {
          if (fainted.length && f.role === 'support' && f.mp >= f.reviveMp) {
            f.mp -= f.reviveMp; fainted.forEach(x => { x.hp = Math.round(x.maxHp * 0.55); }); acted = true;
          } else if (fainted.length && inv.reviveMax > 0 && f === alive[0]) {
            inv.reviveMax--; used.reviveMax++; fainted[0].hp = fainted[0].maxHp; acted = true;
          }
          if (!acted && f.role === 'healer') {
            const low = alive.filter(x => x.hp / x.maxHp < 0.55).length;
            if (low >= 2 && f.mp >= f.aoeHealMp) {
              f.mp -= f.aoeHealMp; alive.forEach(x => { x.hp = Math.min(x.maxHp, x.hp + Math.round(x.maxHp * f.aoeHealPct)); }); acted = true;
            } else if (hurt && hurt.hp / hurt.maxHp < 0.42 && f.mp >= f.healMp) {
              f.mp -= f.healMp; hurt.hp = Math.min(hurt.maxHp, hurt.hp + Math.round(hurt.maxHp * f.healPct)); acted = true;
            }
          }
          if (!acted && hurt && hurt.hp / hurt.maxHp < 0.3 && inv.potionMax > 0) {
            inv.potionMax--; used.potionMax++; hurt.hp = hurt.maxHp; acted = true;
          } else if (!acted && hurt && hurt.hp / hurt.maxHp < 0.45 && inv.potionL > 0 && f.role === 'attack') {
            inv.potionL--; used.potionL++; hurt.hp = Math.min(hurt.maxHp, hurt.hp + 200); acted = true;
          } else if (!acted && (f.role === 'healer' || f.role === 'support') && f.mp < 18 && inv.mpPotion > 0) {
            inv.mpPotion--; used.mpPotion++; f.mp = f.maxMp; acted = true;
          }
          if (!acted && f.role === 'support' && debuffTurns <= 0 && f.mp >= 9 && rnd() < 0.85) {
            f.mp -= 9; debuffTurns = 2; acted = true;
          }
        }
        if (!acted) {
          const conserve = policy.heal && f.role === 'healer' && party.some(x => x.hp > 0 && x.hp / x.maxHp < 0.6);
          let dmg;
          if (f.mp >= f.skillMp && !conserve) { f.mp -= f.skillMp; dmg = f.atk * f.skillMult * (0.9 + rnd() * 0.3); }
          else dmg = f.atk + rnd() * 5;
          dmg *= 1.12;
          if (rnd() < 0.06) dmg *= 1.5;
          bossHp -= Math.max(1, Math.round(dmg));
        }
      }
      if (bossHp <= 0) break;
      const aliveNow = () => party.filter(x => x.hp > 0);
      if (!aliveNow().length) break;
      const plan = planFor(entry.originStage, isKin && bossHp / bossMaxHp < 0.3);
      const debuffMult = debuffTurns > 0 ? 0.6 : 1;
      const hitOne = (mult, isFirst) => {
        const alive = aliveNow(); if (!alive.length) return;
        const t = alive[Math.floor(rnd() * alive.length)];
        let dmg = bossAtk * 0.75 * (0.8 + rnd() * 0.4) * mult * debuffMult;
        if (isFirst) {
          const skillChance = bossHp / bossMaxHp <= 0.5 ? 0.25 : 0.2;
          if (rnd() < skillChance) {
            if (base.element === 'water') { bossHp = Math.min(bossMaxHp, bossHp + bossMaxHp * 0.15); return; }
            if (base.element === 'fire') {
              alive.forEach(x => { x.hp -= Math.max(1, Math.round(bossAtk * 0.75 * 1.15 * mult * debuffMult)); });
              return;
            }
            if (base.element === 'nature' || base.element === 'light') return;
            dmg *= 1.3;
          } else if (base.bodySlam && rnd() < 0.45) dmg *= 1.4;
        }
        t.hp -= Math.max(1, Math.round(dmg));
      };
      if (charged) {
        charged = false;
        aliveNow().forEach(x => { x.hp -= Math.max(1, Math.round(bossAtk * 0.75 * (0.9 + rnd() * 0.3) * 1.3 * debuffMult)); });
        for (let k = 1; k < plan.count; k++) hitOne(plan.mult, false);
      } else {
        hitOne(plan.mult, true);
        for (let k = 1; k < plan.count; k++) hitOne(plan.mult, false);
        if (rnd() < (bossHp / bossMaxHp <= 0.5 ? 0.25 : 0.18)) charged = true;
      }
      if (debuffTurns > 0) debuffTurns--;
      if (isKin) {
        const lost = 1 - bossHp / bossMaxHp;
        bossAtk = atkCurve[i] * (0.82 + 0.36 * lost) * (lost > 0.85 ? 1.35 : 1);
      }
    }
    roundsPerFight.push(rounds);
    if (!(bossHp <= 0 && party.some(f => f.hp > 0))) break;
    wins++;
    const expBase = isKin ? Math.round(hpCurve[i] * 0.34) : hpCurve[i];
    const exp = Math.round(expBase * 0.5);
    totalExp += exp;
    party.forEach(f => {
      if (f.hp <= 0 || f.level >= 100) return;
      f.exp += exp;
      while (f.exp >= calcNextExp(f.level) && f.level < 100) {
        f.exp -= calcNextExp(f.level); f.level++; f.maxHp += 4; f.atk += 1.5; f.hp = f.maxHp;
      }
    });
    totalCoins += Math.round((expBase * 0.3 + 2) * 0.6);
  }
  return { wins, used, totalCoins, totalExp, roundsPerFight };
}

const preparedItems = { potionMax: 20, potionL: 20, mpPotion: 12, reviveMax: 6 };
let clears = 0; const prepSamples = [];
for (let sIdx = 0; sIdx < 20; sIdx++) {
  const r = simulate({ heal: true }, preparedItems, 1000 + sIdx * 7919);
  if (r.wins === 20) clears++;
  prepSamples.push(r);
}
check('しっかり準備すれば20戦制覇できる (20シード中16以上)', clears >= 16, `clears=${clears}/20`);
const recklessWins = [];
for (let sIdx = 0; sIdx < 20; sIdx++) {
  recklessWins.push(simulate({ heal: false }, { potionMax: 0, potionL: 0, mpPotion: 0, reviveMax: 0 }, 1000 + sIdx * 7919).wins);
}
recklessWins.sort((a, b) => a - b);
check('無策 (回復も道具も使わない) では途中で力尽きる', recklessWins[19] < 20 && recklessWins[10] <= 12,
  `wins min/med/max=${recklessWins[0]}/${recklessWins[10]}/${recklessWins[19]}`);
const sample = prepSamples[0];
const milestoneTotal = W.BOSS_RUSH_MILESTONES.reduce((a, m) => a + m.coins, 0);
check('経済: 制覇時の通常ドロップ+節目コインが過剰でない (<6万)',
  sample.totalCoins + milestoneTotal < 60000, `drops=${sample.totalCoins} milestones=${milestoneTotal}`);
check('経済: 経験値で全員が数レベル上がる程度に収まる', sample.totalExp > 30000 && sample.totalExp < 120000,
  `exp=${sample.totalExp}`);
console.log(`  [INFO] 制覇サンプル: rounds=${sample.roundsPerFight.join(',')} used=${JSON.stringify(sample.used)} coins=${sample.totalCoins} exp=${sample.totalExp}`);

// ---- ルール (持ち越し・逃走・捕獲・記録) ----
console.log('\n[ルール]');
check('連戦の合間に味方を回復しない (HP/MP持ち越し)',
  !/fighter\.hp\s*=|f\.hp\s*=|hp:\s*f\.maxHp/.test(bossRushSrc.replace(/enemy\.hp = targetHp/, '')));
check('逃走不可の集約に乗っている', battleUi.includes('en.isBossRush') && /battleFleeBlocked/.test(battleUi));
check('捕獲ボタンが無効化される', battleUi.includes('bossRushBattle'));
check('捕獲の実行ガードがある', battleCommands.includes("captureBlocked = captureBlocked || !!(e as any).isBossRush;"));
check('計測: 連戦の勝利はステージ計測(win/boss_clear)に入らない',
  // 2026/12/10 変更(無限の島): 無限の島の敵・ボスも同じ除外に加わった
  battleCommands.includes("if (!(e as any).isBossRush && !(e as any).isInfiniteBoss && !(e as any).isInfiniteEnemy) (window as any).reportStageTelemetry('win')")
  && battleCommands.includes("!(e as any).isBossRush && !(e as any).isInfiniteBoss) (window as any).reportStageTelemetry('boss_clear')"));
check('計測: 連戦の挑戦・全滅はステージ計測(attempt/wipe)に入らない',
  battleUi.includes("!(enemy as any).isBossRush) reportStageTelemetry('attempt')")
  && battleUi.includes("if (!foesWipe.some((en: any) => en && en.isBossRush)) reportStageTelemetry('wipe')"));
const loreIdx = battleCommands.indexOf('recordLoreBossDefeatForEnemy(e)');
const rushBranchIdx = battleCommands.indexOf('onBossRushVictory');
const bossBranchIdx = battleCommands.indexOf('runBossVictorySequence(false)');
check('図鑑の撃破記録が20連戦の勝利分岐より前に付く', loreIdx > 0 && rushBranchIdx > loreIdx);
check('勝利分岐は通常ボス処理より前 (ステージクリア・宝箱・解放をしない)',
  rushBranchIdx > 0 && bossBranchIdx > rushBranchIdx);
check('全滅フックで挑戦を終える', battleUi.includes('onBossRushWipe'));
check('戦闘画面に「○戦目 / 20」を出す配線がある',
  indexHtml.includes('id="boss-rush-indicator"') && battleUi.includes('updateBossRushIndicator'));
check('島へ戻る経路で挑戦中断を締める', islandStage.includes('onBossRushRunInterrupted'));
check('オートバトルを入れていない', !bossRushSrc.includes('isAutoBattle') && !bossRushSrc.includes('autoBattle'));

// ---- 節目・制覇報酬 ----
console.log('\n[節目・制覇報酬]');
W.restoreBossRushSaveState({});
W.coins = 0;
check('5連勝で節目コイン3000', W.bossRushGrantMilestone(5) === 3000 && W.coins === 3000);
check('節目コインは一度だけ', W.bossRushGrantMilestone(5) === 0 && W.coins === 3000);
check('節目でない連勝では出ない', W.bossRushGrantMilestone(7) === 0);
check('節目は5/10/15/20連勝でコインのみ',
  JSON.stringify(W.BOSS_RUSH_MILESTONES) === JSON.stringify([
    { wins: 5, coins: 3000 }, { wins: 10, coins: 5000 }, { wins: 15, coins: 8000 }, { wins: 20, coins: 12000 }]));
shipPartGrants = []; mantleCreates = 0; W.playerEquipInventory = [];
check('初回制覇で報酬が付く', W.bossRushGrantClearRewards() === true
  && shipPartGrants.join(',') === 'figurehead_gate' && W.playerEquipInventory.length === 1);
check('制覇報酬は二重付与されない', W.bossRushGrantClearRewards() === false
  && W.playerEquipInventory.length === 1 && mantleCreates === 1);
check('制覇記録が残る', W.getBossRushRecord().cleared === true && W.bossRushDexRecordLine().includes('制覇'));

// ---- セーブ互換 ----
console.log('\n[セーブ互換]');
W.restoreBossRushSaveState(undefined);
check('項目なし (旧セーブ) は初期値', W.getBossRushRecord().bestStreak === 0 && W.getBossRushRecord().cleared === false);
W.restoreBossRushSaveState({ bestStreak: 99, cleared: 'yes', claimedMilestones: [5, 7, 'x'], letterOwned: true });
const sanitized = W.getBossRushRecord();
check('壊れた値は丸める (最高連勝は20上限・節目は定義済みだけ)',
  sanitized.bestStreak === 20 && sanitized.cleared === false
  && JSON.stringify(sanitized.claimedMilestones) === '[5]' && sanitized.letterOwned === true);
W.restoreBossRushSaveState({ bestStreak: 12, cleared: true, claimedMilestones: [5, 10], letterOwned: true, thanksSeen: true, gateNoticeSeen: true });
const roundtrip = W.getBossRushSaveState();
W.restoreBossRushSaveState(roundtrip);
check('保存と復元の往復で記録が保たれる', W.getBossRushRecord().bestStreak === 12 && W.getBossRushRecord().letterOwned === true);
check('セーブに bossRushGate の保存・復元がある',
  save.includes('bossRushGate:') && save.includes('restoreBossRushSaveState'));
check('旧ボスラッシュの記録とは別項目', save.includes('bossRush:') || save.includes('bossRushDefeatedCounts'));

// ---- ゲートと航行 ----
console.log('\n[ゲートと航行]');
check('ゲートは第4海域にある', W.BOSS_RUSH_GATE.areaId === 4);
check('解放条件はステージ17クリア', bossRushSrc.includes('isStageCleared(17)'));
check('航行が近接判定を呼ぶ', sailing.includes('bossRushGateUpdate('));
check('ゲート入場の遷移がある', sailing.includes('sailEnterBossRushGate') && sailing.includes('beginBossRushRun'));
check('海図に謎のゲートのマーカーと行き先がある',
  sailing.includes("kind: 'bossRush'") && sailing.includes('謎のゲート'));
check('確認ダイアログに持ち越し・回復手段・途中離脱不可の注意がある',
  bossRushSrc.includes('HPとMPは持ち越し') && bossRushSrc.includes('戦闘中の道具と技だけ') && bossRushSrc.includes('途中でやめると'));
check('タケオの連絡と感謝シーンが島を開くときに流れる',
  islandStage.includes('maybeBossRushIslandScene') && bossRushSrc.includes('ここまで遊んでくれて、ありがとう'));
check('手紙はもちものから読み返せる',
  islandDex.includes('readBossRushLetter()') && bossRushSrc.includes('ありがとうの手紙'));
check('図鑑に20連戦の記録行が出る', islandDex.includes('bossRushDexRecordLine'));

// ---- 制覇報酬の定義 ----
console.log('\n[制覇報酬の定義]');
const gatePart = shipParts.match(/key: 'figurehead_gate'[\s\S]*?\n  \}/);
check('船首像「しんかいの門の船首像」がある', !!gatePart && shipParts.includes('しんかいの門の船首像'));
check('船首像は3効果全部入り', !!gatePart && gatePart[0].includes('fishRadiusMult: 1.6')
  && gatePart[0].includes('hullDamageMult: 0.5') && gatePart[0].includes('nightVision: true'));
check('船首像は店・宝箱・試練の入手経路に入らない', !!gatePart
  && !gatePart[0].includes('price:') && !gatePart[0].includes('chestMinStage:') && !gatePart[0].includes('exBaseStage:'));
check('船首像の入手先表示は「20連戦制覇」', shipParts.includes("return '20連戦制覇'"));
check('船首像の見た目 (金色の門) がある', shipParts.includes("def.key === 'figurehead_gate'"));
const mantle = config.match(/key: 'gateMantle'[\s\S]*?\}/);
check('装備「おうごんのゲートマント」がある (服・★5・継続回復HP18%+MP6、2026/12/14 異次元強化)', !!mantle
  && mantle[0].includes("part: '服'") && mantle[0].includes('rarity: 5')
  && mantle[0].includes('statRarity: 5') && mantle[0].includes('regenPct: 0.18')
  && mantle[0].includes('mpRegen: 6'));
check('ゲートマントの継続回復は効果つき装備の中で最上位 (星5服の固有回復15%より上)', (() => {
  const defs = [...config.matchAll(/key: '(\w+)', name: '[^']+', part: '[^']+', rarity: \d, statRarity: \d,\n    effectId: '\w+', minStage: \d+(?:, regenPct: ([\d.]+))?/g)];
  const gate = defs.find(d => d[1] === 'gateMantle');
  return !!gate && Number(gate[2]) === 0.18
    && defs.every(d => d[1] === 'gateMantle' || !d[2] || Number(d[2]) < 0.18);
})());
check('ゲートマントは宝箱の目玉プールに入っていない', !mazeGenerate.includes('gateMantle'));
check('継続回復の発動は効果つき装備の regenPct/mpRegen を合算する経路に乗る',
  party.includes('function applyEquipRegenTick') && party.includes('getFighterEquipEffects(fighter).forEach'));
check('効果文が18%+MP6と一致する', config.includes("gateRegen: 'ラウンド終了時、最大HPの18%とMP6を回復する'"));

// ---- 読み込み一覧 ----
console.log('\n[読み込み一覧]');
check('index.html と src/main.ts の両方に boss-rush.ts がある',
  indexHtml.includes('js/boss-rush.ts') && mainTs.includes('js/boss-rush.ts'));

console.log(`\ntest_boss_rush: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
