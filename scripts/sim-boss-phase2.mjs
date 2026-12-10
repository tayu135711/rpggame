// ボス第2形態の数値シミュレーション (2026/12/10)
// 菌王の復活HP100%化と、マロンライダー第2形態(復活100%・攻撃倍率候補)の
// 勝率・ターン数・残HPを、実ゲームのダメージ式に沿ったモデルで測る。
//
// モデルの根拠 (実コードから):
// - 味方通常攻撃: atk + U(0,5)、弱点1.5倍、装備弱点補正、会心5%で1.7倍 (battle-commands.ts)
// - とくぎ: 基礎威力×1.3 (SKILL_ATTACK_POWER_BONUS)。代表値 dmgMult1.35・MP9
// - 敵通常攻撃: atk × (0.8+U(0,0.4))、とくぎ抽選20%(ボス)×1.3
// - ボス複数回攻撃: S7-12 は3回×0.55、S13-17 は3回×0.6、菌王は4回×0.5 (bossMultiAttackPlan)
// - 必殺技: ターン終わりに18%(HP半分以下25%)でため→次ターン全体に×1.3 (BOSS_ULTIMATE_DMG_MULT)
// - のしかかり(マロン): 45%で単体×1.4
// - 召喚(マロン): 20%・最大5回・第2形態では不可。召喚体 HP195/攻撃15
// - 味方ステータス: 捕獲時 maxHp=captureBaseHp×1.495 / atk=(5+captureBaseHp/9)×1.3、
//   以後レベルごとに HP+4 / 攻撃+1.5 (期待値)。装備はレア度帯の合計値
// - タケオ支援: 傷ついた味方(55%以下)がいたら45%でおべんとう回復(最大HPの30%)、
//   それ以外は35%でとくぎ、残りは通常攻撃 (トレーナー支援役の数値を流用)
// - 菌王の腐敗: 形態ごとに1回、味方1体が2ラウンド行動不能になる簡易モデル
// - 行動順は味方→敵の固定順で近似 (実ゲームは素早さ順。味方先行はやや有利側)

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const EQUIP_SET = { // 3部位合計 (config.ts EQUIP_STAT_BY_RARITY × 部位バイアス)
  3: { hp: 21, atk: 9, weakMult: 1.0, regenPct: 0, mpRegen: 0 },
  4: { hp: 36, atk: 16, weakMult: 1.15, regenPct: 0.05, mpRegen: 4 },
  5: { hp: 96, atk: 39, weakMult: 1.35, regenPct: 0.08, mpRegen: 3 },
};

function makeFighter(rng, { captureBaseHp, captureLv, level, equipRarity, weakAttacker }) {
  const eq = EQUIP_SET[equipRarity];
  const grown = Math.max(0, level - captureLv);
  const maxHp = Math.round(captureBaseHp * 1.495 + 4 * grown) + eq.hp;
  const atk = Math.round((5 + captureBaseHp / 9) * 1.3 + 1.5 * grown) + eq.atk;
  return { hp: maxHp, maxHp, atk, mp: 45, maxMp: 45, weakAttacker, eq, sleepTurns: 0, rotTurns: 0, alive: true };
}

function allyDamage(rng, f, useSkill, meal) {
  let dmg = f.atk + rng() * 5;
  if (meal) dmg *= meal.atkMult;
  if (useSkill) dmg *= 1.35 * 1.3;
  if (f.weakAttacker) dmg *= 1.5 * f.eq.weakMult;
  const crit = (useSkill ? 0.1 : 0) + (meal ? meal.critBonus : 0);
  if (rng() < crit) dmg *= 1.7;
  return Math.max(1, Math.round(dmg));
}

function enemyHit(rng, atk, mult = 1) {
  return Math.max(1, Math.round(atk * (0.8 + rng() * 0.4) * mult));
}

function runBattle(rng, cfg) {
  const party = cfg.party.map((p) => makeFighter(rng, p));
  const takeo = cfg.takeo ? (() => {
    const avgHp = Math.round(party.reduce((s, f) => s + f.maxHp, 0) / party.length);
    const avgAtk = Math.round(party.reduce((s, f) => s + f.atk, 0) / party.length);
    return { hp: avgHp, maxHp: avgHp, atk: avgAtk, mp: 45, maxMp: 45, weakAttacker: true, eq: EQUIP_SET[3], sleepTurns: 0, rotTurns: 0, alive: true, isTakeo: true };
  })() : null;
  const fighters = takeo ? [...party, takeo] : party;
  let potions = cfg.potions, revives = cfg.revives, mpPotions = cfg.mpPotions || 0;
  const healAmt = cfg.healAmt; // null = 全回復

  // ボス: forms は [{hp, atk, rot}] の連戦。最後の形態に第2形態(復活)が付く
  let formIdx = 0;
  let boss = { hp: cfg.forms[0].hp, maxHp: cfg.forms[0].hp, atk: cfg.forms[0].atk };
  let phase2 = false, charged = false, summons = [], summonCount = 0, rotUsed = false;
  let turns = 0, deaths = 0, phase2Seen = false;

  const aliveFighters = () => fighters.filter((f) => f.hp > 0);
  const playerAlive = () => party.some((f) => f.hp > 0);

  while (turns < 200) {
    turns++;
    // --- 味方の行動 ---
    for (const f of fighters) {
      if (f.hp <= 0) continue;
      if (f.rotTurns > 0) { f.rotTurns--; continue; }
      if (f.sleepTurns > 0) { f.sleepTurns--; continue; }
      f.defending = false;
      if (charged && f.hp <= f.maxHp * 0.7 && !f.isTakeo) { f.defending = true; continue; }
      if (f.isTakeo) {
        const hurt = fighters.filter((x) => x.hp > 0 && x.hp <= x.maxHp * 0.55)
          .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
        if (hurt && rng() < 0.45) {
          hurt.hp = Math.min(hurt.maxHp, hurt.hp + Math.round(hurt.maxHp * 0.3));
          continue;
        }
        const useSkill = f.mp >= 9 && rng() < 0.35;
        if (useSkill) f.mp -= 9;
        boss.hp -= allyDamage(rng, f, useSkill, cfg.meal);
      } else {
        // 回復判断: 誰か(自分含む)が35%以下で薬があれば、この味方が薬を使う
        const hurt = party.filter((x) => x.hp > 0 && x.hp <= x.maxHp * 0.45)
          .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
        const dead = party.find((x) => x.hp <= 0);
        if (dead && revives > 0 && rng() < 0.8) {
          revives--; dead.hp = Math.round(dead.maxHp * cfg.revivePct); continue;
        }
        if (hurt && potions > 0) {
          potions--; hurt.hp = healAmt === null ? hurt.maxHp : Math.min(hurt.maxHp, hurt.hp + healAmt);
          continue;
        }
        // 召喚体がいたら最も攻撃の低い味方が処理に回る
        if (summons.length > 0 && f === party.filter((x) => x.hp > 0).sort((a, b) => a.atk - b.atk)[0]) {
          const m = summons[0];
          m.hp -= allyDamage(rng, f, false, cfg.meal);
          if (m.hp <= 0) summons.shift();
          continue;
        }
        if (f.mp < 9 && mpPotions > 0) { mpPotions--; f.mp = Math.min(f.maxMp, f.mp + 30); }
        const useSkill = f.mp >= 9 && rng() < 0.6;
        if (useSkill) f.mp -= 9;
        boss.hp -= allyDamage(rng, f, useSkill, cfg.meal);
      }
      if (boss.hp <= 0) break;
    }
    if (boss.hp <= 0) {
      // 形態変化 / 第2形態 / 撃破
      if (formIdx < cfg.forms.length - 1) {
        formIdx++;
        boss = { hp: cfg.forms[formIdx].hp, maxHp: cfg.forms[formIdx].hp, atk: cfg.forms[formIdx].atk };
        rotUsed = false; charged = false;
      } else if (!phase2 && cfg.phase2) {
        phase2 = true; phase2Seen = true;
        boss.hp = Math.max(1, Math.round(boss.maxHp * cfg.phase2.revivePct));
        boss.atk = Math.round(boss.atk * cfg.phase2.atkMult);
        charged = false;
      } else {
        break;
      }
    }
    // --- 敵の行動 ---
    const targets = aliveFighters();
    if (targets.length === 0) break;
    const pick = () => targets[Math.floor(rng() * targets.length)];
    if (charged) {
      charged = false;
      for (const f of targets) {
        f.hp -= Math.max(1, Math.round(enemyHit(rng, boss.atk, 1.3 * (phase2 && cfg.phase2 ? 1.25 : 1)) * (f.defending ? 0.5 : 1)));
        if (cfg.ultimateSleep && f.hp > 0 && rng() < 0.5) f.sleepTurns = 1;
      }
    } else if (cfg.rot && !rotUsed && aliveFighters().length >= 2 && rng() < 0.25) {
      rotUsed = true;
      pick().rotTurns = 2;
    } else if (cfg.summon && !phase2 && summonCount < 5 && rng() < 0.2) {
      summonCount++;
      summons.push({ hp: 195, atk: 15 });
    } else if (cfg.bodySlam && rng() < 0.45) {
      { const t = pick(); t.hp -= Math.max(1, Math.round(enemyHit(rng, boss.atk, 1.4) * (t.defending ? 0.5 : 1))); }
    } else {
      const plan = cfg.multiPlan;
      for (let i = 0; i < plan.count; i++) {
        const t = pick();
        if (!t) break;
        let mult = plan.mult;
        if (rng() < 0.2) mult *= 1.3; // とくぎ抽選
        t.hp -= Math.max(1, Math.round(enemyHit(rng, boss.atk, mult) * (t.defending ? 0.5 : 1)));
      }
    }
    for (const m of summons) {
      const t = pick();
      if (t) t.hp -= enemyHit(rng, m.atk, 1);
    }
    // ため判定 (ターン終わり)
    if (boss.hp > 0 && !charged) {
      const chance = boss.hp <= boss.maxHp * 0.5 ? 0.25 : 0.18;
      if (rng() < chance) charged = true;
    }
    // 装備の毎ターン回復・MP回復
    for (const f of fighters) {
      if (f.hp <= 0) continue;
      if (f.eq.regenPct) f.hp = Math.min(f.maxHp, f.hp + Math.round(f.maxHp * f.eq.regenPct));
      f.mp = Math.min(f.maxMp, f.mp + f.eq.mpRegen);
    }
    if (!playerAlive()) break;
  }
  deaths = party.filter((f) => f.hp <= 0).length;
  const win = boss.hp <= 0 && playerAlive();
  const hpPct = party.reduce((s, f) => s + Math.max(0, f.hp) / f.maxHp, 0) / party.length;
  return { win, turns, hpPct, deaths, phase2Seen };
}

function runCase(label, cfg, trials = 3000) {
  let wins = 0, turns = 0, hp = 0, deaths = 0, p2 = 0;
  for (let i = 0; i < trials; i++) {
    const r = runBattle(mulberry(100000 + i * 7919), cfg);
    if (r.win) wins++;
    turns += r.turns; hp += r.hpPct; deaths += r.deaths; if (r.phase2Seen) p2++;
  }
  console.log(`${label}: 勝率${(wins / trials * 100).toFixed(1)}% / 平均${(turns / trials).toFixed(1)}ターン / 残HP${(hp / trials * 100).toFixed(0)}% / 平均戦闘不能${(deaths / trials).toFixed(2)}人 / 第2形態到達${(p2 / trials * 100).toFixed(0)}%`);
  return wins / trials;
}

// ステージ12: 推奨Lv58。捕獲種族はS7-11帯 (captureBaseHp 100-125、捕獲Lv36-51)
const party12 = (equipRarity) => [
  { captureBaseHp: 115, captureLv: 41, level: 58, equipRarity, weakAttacker: true },
  { captureBaseHp: 105, captureLv: 46, level: 58, equipRarity, weakAttacker: true },
  { captureBaseHp: 125, captureLv: 36, level: 57, equipRarity, weakAttacker: false },
  { captureBaseHp: 100, captureLv: 51, level: 58, equipRarity, weakAttacker: false },
];
const marronBase = {
  forms: [{ hp: 3234, atk: 58 }],
  multiPlan: { count: 3, mult: 0.55 },
  bodySlam: true, summon: true, ultimateSleep: true,
  healAmt: 200, revivePct: 0.5,
};

console.log('=== マロンライダー (ステージ12・推奨Lv58) ===');
runCase('現行(第2形態なし・タケオなし・星3装備・薬6/復活2)', { ...marronBase, party: party12(3), potions: 6, revives: 2, mpPotions: 2, meal: { atkMult: 1.1, critBonus: 0.05 }, phase2: null, takeo: false });
runCase('現行(タケオ支援あり)', { ...marronBase, party: party12(3), potions: 6, revives: 2, mpPotions: 2, meal: { atkMult: 1.1, critBonus: 0.05 }, phase2: null, takeo: true });
for (const atkMult of [1.0, 1.15, 1.3]) {
  runCase(`第2形態(復活100%・攻撃×${atkMult})+タケオ支援`, { ...marronBase, party: party12(3), potions: 6, revives: 2, mpPotions: 2, meal: { atkMult: 1.1, critBonus: 0.05 }, phase2: { revivePct: 1.0, atkMult }, takeo: true });
}
runCase('第2形態(復活100%・攻撃×1.15)+タケオ支援・星4混じり', { ...marronBase, party: party12(4), potions: 6, revives: 2, mpPotions: 2, meal: { atkMult: 1.1, critBonus: 0.05 }, phase2: { revivePct: 1.0, atkMult: 1.15 }, takeo: true });
runCase('第2形態(復活100%・攻撃×1.15)+タケオ支援・薬少なめ(3/1)', { ...marronBase, party: party12(3), potions: 3, revives: 1, mpPotions: 0, meal: null, phase2: { revivePct: 1.0, atkMult: 1.15 }, takeo: true });

const party12lv = (equipRarity, level) => party12(equipRarity).map((p) => ({ ...p, level }));
const party12mix = [
  { captureBaseHp: 115, captureLv: 41, level: 58, equipRarity: 4, weakAttacker: true },
  { captureBaseHp: 105, captureLv: 46, level: 58, equipRarity: 3, weakAttacker: true },
  { captureBaseHp: 125, captureLv: 36, level: 57, equipRarity: 4, weakAttacker: false },
  { captureBaseHp: 100, captureLv: 51, level: 58, equipRarity: 3, weakAttacker: false },
];
runCase('第2形態(復活100%・攻撃×1.1)+タケオ支援・Lv58', { ...marronBase, party: party12(3), potions: 6, revives: 2, mpPotions: 2, meal: { atkMult: 1.1, critBonus: 0.05 }, phase2: { revivePct: 1.0, atkMult: 1.1 }, takeo: true });
runCase('第2形態(復活100%・攻撃×1.15)+タケオ支援・Lv60', { ...marronBase, party: party12lv(3, 60), potions: 6, revives: 2, mpPotions: 2, meal: { atkMult: 1.1, critBonus: 0.05 }, phase2: { revivePct: 1.0, atkMult: 1.15 }, takeo: true });
runCase('第2形態(復活100%・攻撃×1.15)+タケオ支援・星3/星4半々', { ...marronBase, party: party12mix, potions: 6, revives: 2, mpPotions: 2, meal: { atkMult: 1.1, critBonus: 0.05 }, phase2: { revivePct: 1.0, atkMult: 1.15 }, takeo: true });

// ステージ17: 推奨Lv87。捕獲種族はS13-16帯 (captureBaseHp 120-145、捕獲Lv61-76)
const party17 = (equipRarity, level) => [
  { captureBaseHp: 135, captureLv: 66, level, equipRarity, weakAttacker: true },
  { captureBaseHp: 125, captureLv: 71, level, equipRarity, weakAttacker: true },
  { captureBaseHp: 145, captureLv: 61, level: level - 1, equipRarity, weakAttacker: false },
  { captureBaseHp: 120, captureLv: 76, level, equipRarity, weakAttacker: false },
];
const kinForms = [
  { hp: 1170, atk: 61 }, { hp: 1848, atk: 66 }, { hp: 2495, atk: 67 }, { hp: 3927, atk: 70 },
];
const kinBase = {
  forms: kinForms,
  multiPlan: { count: 4, mult: 0.5 },
  bodySlam: false, summon: false, ultimateSleep: false, rot: true,
  healAmt: null, revivePct: 1.0,
};

console.log('\n=== のこりび菌王 (ステージ17・推奨Lv87) ===');
runCase('現行(復活50%・攻撃×1.35・星4装備・まんたん6/復活3)', { ...kinBase, party: party17(4, 87), potions: 6, revives: 3, mpPotions: 3, meal: { atkMult: 1.2, critBonus: 0 }, phase2: { revivePct: 0.5, atkMult: 1.35 } });
runCase('復活100%・攻撃×1.35', { ...kinBase, party: party17(4, 87), potions: 6, revives: 3, mpPotions: 3, meal: { atkMult: 1.2, critBonus: 0 }, phase2: { revivePct: 1.0, atkMult: 1.35 } });
runCase('復活100%・攻撃×1.35・Lv90', { ...kinBase, party: party17(4, 90), potions: 6, revives: 3, mpPotions: 3, meal: { atkMult: 1.2, critBonus: 0 }, phase2: { revivePct: 1.0, atkMult: 1.35 } });
runCase('復活100%・攻撃×1.35・星5混じり(Lv87)', { ...kinBase, party: party17(5, 87), potions: 6, revives: 3, mpPotions: 3, meal: { atkMult: 1.2, critBonus: 0 }, phase2: { revivePct: 1.0, atkMult: 1.35 } });
runCase('復活100%・攻撃×1.35・薬少なめ(3/1)', { ...kinBase, party: party17(4, 87), potions: 3, revives: 1, mpPotions: 0, meal: null, phase2: { revivePct: 1.0, atkMult: 1.35 } });
