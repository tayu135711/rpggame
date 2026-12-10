/*
  うに大王の「とげの反撃」(最大HPの2%) の戦闘シミュレーション (2026/12/10)
  ステージ6ボス戦 (うに大王) を、test_balance_audit.js と同じ味方モデル
  (partyForStage: 主人公+同種族の仲間3体) と実数値で回し、
  とげ有無で勝率・ターン数・味方が受ける反撃ダメージ総量を比較する。
  あわせて、仲間のうに大王がステージ7ボス戦で与える反撃ダメージも測る。

  モデルの前提 (比較用の簡略化。絶対値より有無の差を見る):
  ・行動順は味方→ボス→しもべ。味方は3ターンに1回とくぎ、それ以外は属性こうげき
  ・ボスは複数回攻撃 2回×0.75 (ステージ6帯)、40%でのしかかり (×1.45)
  ・必殺技はため抽選18%→翌ターン全体攻撃 (×1.3) + どく (最大HP6%/ターン×3)
  ・水ボスの自己回復: 25%で最大HPの15%回復 (期待値 約3.75%/ターン)
  ・召喚: 6ターンごとに1回まで、いくらの大群+カニマン相当 (HP150/攻撃18) を呼ぶ
    味方はボス集中 (しもべは味方を殴るだけ) なので、やや厳しめの見積もり
  ・回復アイテム: 誰かが35%未満なら手番1つで40%回復 (6個まで)、蘇生2個
  実行: node scripts/sim-urchin-thorn.mjs
*/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const configSrc = read('js/config.ts');
const enemyTypesSrc = read('js/models-enemy-types.ts');

// config.ts から数値リテラルを抜く (test_balance_audit.js と同じ流儀の簡易版)
function numConst(name) {
  const m = configSrc.match(new RegExp(`const ${name}(?::[^=]+)?\\s*=\\s*([0-9.]+)`));
  if (!m) throw new Error(`const not found: ${name}`);
  return Number(m[1]);
}
const ENEMY_ATK_MULT = numConst('ENEMY_ATK_MULT');
const BOSS_HP_MULT = numConst('BOSS_HP_MULT');
const BOSS_ULTIMATE_DMG_MULT = numConst('BOSS_ULTIMATE_DMG_MULT');
const BOSS_WATER_HEAL_PCT = numConst('BOSS_WATER_HEAL_PCT');
const ELEMENT_ATK_STAB = numConst('ELEMENT_ATK_STAB');
const SKILL_ATTACK_POWER_BONUS = numConst('SKILL_ATTACK_POWER_BONUS');
const CAPTURE_LEVEL_BASE_STAGE1 = numConst('CAPTURE_LEVEL_BASE_STAGE1');
const CAPTURE_LEVEL_PER_STAGE = numConst('CAPTURE_LEVEL_PER_STAGE');
const MAX_LEVEL = numConst('MAX_LEVEL');

// 種族の基礎値 (models-enemy-types.ts から名前で引く)
function species(name) {
  const re = new RegExp(`name: '${name}',[^}]*?baseHp: ([0-9]+)[^}]*?atk: ([0-9]+)[^}]*?element: '(\\w+)'`);
  const m = enemyTypesSrc.match(re);
  if (!m) throw new Error(`species not found: ${name}`);
  return { name, baseHp: Number(m[1]), atk: Number(m[2]), element: m[3] };
}
const AFFINITY = {
  fire: { nature: 1.5, water: 0.5 }, water: { fire: 1.5, nature: 0.5 },
  nature: { water: 1.5, fire: 0.5 }, light: { dark: 1.5 }, dark: { light: 1.5 },
};
const affinity = (a, b) => (AFFINITY[a] && AFFINITY[a][b]) || 1;

// 仲間化ステータス (party.ts calcRecruitStats の実測値テーブルから: HP37/ATK9 @cap32 等の式を再現)
// party.ts の式: maxHp = round(cap * 1.15) + ... 実関数の代わりに test_balance_audit の実測点で線形近似する
function recruitStats(capBaseHp) {
  // 実測: cap32→HP37/ATK9, cap70→HP105/ATK17 (ボス格), cap300→HP449/ATK50 (ボス格)
  const maxHp = Math.round(capBaseHp * 1.5);
  const atk = Math.round(4 + capBaseHp * 0.15);
  return { maxHp, atk };
}

function partyForStage(stage, recruitSpecies) {
  // 捕獲レベル帯 + ボス到達までの成長ぶん (+5Lv。監査実測: S6は平均31で突破)
  const L = Math.min(MAX_LEVEL, CAPTURE_LEVEL_BASE_STAGE1 + CAPTURE_LEVEL_PER_STAGE * (stage - 1) + 5);
  const hero = { name: '主人公', atk: 9 + 1.5 * (L - 1), maxHp: 50 + 4 * (L - 1), element: 'light', isUrchin: false };
  const rec = recruitStats(recruitSpecies.baseHp);
  const grow = 1 + 0.05 * 5; // 到達までの成長ぶんを一律に乗せる
  const allies = [0, 1, 2].map((i) => ({
    name: `${recruitSpecies.name}${i + 1}`, atk: Math.round(rec.atk * grow), maxHp: Math.round(rec.maxHp * grow),
    element: recruitSpecies.element, isUrchin: recruitSpecies.name === 'うに大王',
  }));
  return { L, party: [hero, ...allies] };
}

// 決定的な乱数 (mulberry32)
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function simulate({ stage, bossSpecies, recruitSpecies, thorn, seed }) {
  const rand = rng(seed);
  const { party } = partyForStage(stage, recruitSpecies);
  const fighters = party.map((f) => ({ ...f, hp: f.maxHp, poisonTurns: 0 }));
  const bossMaxHp = Math.round(bossSpecies.baseHp * BOSS_HP_MULT);
  const bossAtk = Math.round(bossSpecies.atk * 1.6);
  let bossHp = bossMaxHp;
  let minions = [];
  let charge = false;
  let ultCooldown = 0;
  let summonCount = 0;
  let healItems = 6;
  let reviveItems = 2;
  let thornTotal = 0;
  let thornKills = 0;
  let bossThornTaken = 0;

  const alive = () => fighters.filter((f) => f.hp > 0);
  const thornDmg = (maxHp) => Math.max(1, Math.round(maxHp * 0.02));

  for (let turn = 1; turn <= 120; turn++) {
    // 味方の行動
    for (const f of fighters) {
      if (bossHp <= 0) break;
      if (f.hp <= 0) continue;
      // 回復アイテム: 誰かが35%未満で在庫があれば手番を使う
      const hurt = alive().filter((x) => x.hp < x.maxHp * 0.35);
      const downed = fighters.filter((x) => x.hp <= 0);
      if (downed.length > 0 && reviveItems > 0 && f === alive()[0]) {
        reviveItems--;
        downed[0].hp = Math.round(downed[0].maxHp * 0.5);
        continue;
      }
      if (hurt.length > 0 && healItems > 0 && f === alive()[0]) {
        healItems--;
        const t = hurt[0];
        t.hp = Math.min(t.maxHp, t.hp + Math.round(t.maxHp * 0.4));
        continue;
      }
      const useSkill = turn % 3 === 0;
      let dmg = Math.max(1, Math.round((f.atk + rand() * 5) * affinity(f.element, bossSpecies.element)
        * (useSkill ? SKILL_ATTACK_POWER_BONUS * 1.2 : ELEMENT_ATK_STAB)));
      if (rand() < 0.05) dmg = Math.round(dmg * 1.7);
      // しもべがいる間はしもべを優先して倒す (実プレイの定石)
      const minionTarget = minions.find((m) => m.hp > 0);
      if (minionTarget) {
        minionTarget.hp = Math.max(0, minionTarget.hp - dmg);
        continue;
      }
      bossHp = Math.max(0, bossHp - dmg);
      // とげの反撃 (敵うに大王が生き残ったとき)
      if (thorn && bossHp > 0 && bossSpecies.name === 'うに大王') {
        const td = thornDmg(f.maxHp);
        f.hp = Math.max(0, f.hp - td);
        thornTotal += td;
        if (f.hp <= 0) thornKills++;
      }
    }
    if (bossHp <= 0) return { win: true, turns: turn, thornTotal, thornKills, bossThornTaken, survivors: alive().length };
    if (alive().length === 0) return { win: false, turns: turn, thornTotal, thornKills, bossThornTaken, survivors: 0 };

    // ボスの行動
    if (charge) {
      charge = false;
      ultCooldown = 2;
      const ultDmg = Math.round(bossAtk * ENEMY_ATK_MULT * BOSS_ULTIMATE_DMG_MULT * 1.05);
      for (const f of alive()) {
        f.hp = Math.max(0, f.hp - Math.round(ultDmg * (0.9 + rand() * 0.3)));
        f.poisonTurns = 3;
        // 味方うに大王のとげ (ボスへ)
        if (thorn && f.hp > 0 && f.isUrchin && bossHp > 0) {
          const td = thornDmg(bossMaxHp);
          bossHp = Math.max(0, bossHp - td);
          bossThornTaken += td;
        }
      }
    } else {
      // 複数回攻撃 2回×0.75
      for (let hit = 0; hit < 2; hit++) {
        const targets = alive();
        if (!targets.length) break;
        const t = targets[Math.floor(rand() * targets.length)];
        const slam = rand() < 0.4 ? 1.45 : 1;
        const dmg = Math.max(1, Math.round(bossAtk * ENEMY_ATK_MULT * 0.75 * slam * (0.9 + rand() * 0.3)));
        t.hp = Math.max(0, t.hp - dmg);
        if (thorn && t.hp > 0 && t.isUrchin && bossHp > 0) {
          const td = thornDmg(bossMaxHp);
          bossHp = Math.max(0, bossHp - td);
          bossThornTaken += td;
        }
      }
      // 自己回復 (水ボス)
      if (bossSpecies.element === 'water' && rand() < 0.25) {
        bossHp = Math.min(bossMaxHp, bossHp + Math.round(bossMaxHp * BOSS_WATER_HEAL_PCT));
      }
      // 召喚
      if (bossSpecies.name === 'うに大王' && summonCount < 5 && turn % 6 === 0 && minions.length < 2) {
        summonCount++;
        minions.push({ hp: 150, atk: 18 }, { hp: 150, atk: 18 });
      }
      // ため抽選
      if (ultCooldown > 0) ultCooldown--;
      else if (rand() < 0.18) charge = true;
    }
    // しもべの行動
    for (const m of minions) {
      const targets = alive();
      if (!targets.length) break;
      const t = targets[Math.floor(rand() * targets.length)];
      t.hp = Math.max(0, t.hp - Math.max(1, Math.round(m.atk * (0.85 + rand() * 0.3))));
      if (thorn && t.hp > 0 && t.isUrchin && m.hp > 0) {
        m.hp = Math.max(0, m.hp - thornDmg(150));
      }
    }
    minions = minions.filter((m) => m.hp > 0);
    // どく
    for (const f of fighters) {
      if (f.hp > 0 && f.poisonTurns > 0) {
        f.hp = Math.max(0, f.hp - Math.max(1, Math.round(f.maxHp * 0.06)));
        f.poisonTurns--;
      }
    }
    if (bossHp <= 0) return { win: true, turns: turn, thornTotal, thornKills, bossThornTaken, survivors: alive().length };
    if (alive().length === 0) return { win: false, turns: turn, thornTotal, thornKills, bossThornTaken, survivors: 0 };
  }
  return { win: false, turns: 120, thornTotal, thornKills, bossThornTaken, survivors: alive().length };
}

function run(label, opts) {
  const N = 300;
  let wins = 0, turnsSum = 0, thornSum = 0, thornKillSum = 0, bossThornSum = 0, survSum = 0;
  for (let s = 1; s <= N; s++) {
    const r = simulate({ ...opts, seed: s * 7919 });
    if (r.win) wins++;
    turnsSum += r.turns;
    thornSum += r.thornTotal;
    thornKillSum += r.thornKills;
    bossThornSum += r.bossThornTaken;
    survSum += r.survivors;
  }
  console.log(`${label}: 勝率 ${(wins / N * 100).toFixed(1)}% (${wins}/${N}) / 平均 ${(turnsSum / N).toFixed(1)}ターン / 味方が受けたとげ反撃 合計平均 ${(thornSum / N).toFixed(1)} (1人あたり ${(thornSum / N / 4).toFixed(1)}) / とげで倒れた味方 平均 ${(thornKillSum / N).toFixed(2)}人 / ボスが受けたとげ反撃 平均 ${(bossThornSum / N).toFixed(1)} / 生存 平均 ${(survSum / N).toFixed(2)}人`);
}

const urchin = species('うに大王');
const steakKing = species('溶岩ステーキ王');
const ikura = species('いくらの大群'); // 自然属性 (水ボスの弱点) のステージ6帯の仲間

console.log('=== ステージ6 うに大王戦 (味方はステージ6帯の仲間) ===');
run('とげなし', { stage: 6, bossSpecies: urchin, recruitSpecies: ikura, thorn: false });
run('とげあり', { stage: 6, bossSpecies: urchin, recruitSpecies: ikura, thorn: true });
console.log('=== ステージ7 溶岩ステーキ王戦 (味方にうに大王を連れた場合) ===');
run('とげなし', { stage: 7, bossSpecies: steakKing, recruitSpecies: urchin, thorn: false });
run('とげあり', { stage: 7, bossSpecies: steakKing, recruitSpecies: urchin, thorn: true });
