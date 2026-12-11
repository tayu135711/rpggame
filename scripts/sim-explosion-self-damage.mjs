// 爆発系の技の自傷ダメージ量を決めるためのシミュレーション。
// 実ゲームのダメージ式 (味方: atk+乱数0-5 に倍率×SKILL_ATTACK_POWER_BONUS 1.3、
// 敵: atk×ENEMY_ATK_MULT 0.75×(0.8〜1.2)) を使った簡易ターン制モデル。
// 自傷量の候補 0/8/10/12/15% で、ボス戦の勝率・平均ターン数・爆発技使用者の
// 生存率を比較する。敵側の爆発攻撃 (だいばくはつあくび相当) の自傷が
// 勝率をどれだけ上げるかも測る。
// 実行: node scripts/sim-explosion-self-damage.mjs

const SKILL_BONUS = 1.3;
const ENEMY_ATK_MULT = 0.75;

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ステージ帯ごとの代表値。味方は推奨Lv帯のパーティ (主人公+仲間3体)。
// HP/攻撃は仲間時の基礎値にレベル成長 (HP+4/Lv・攻撃+1.5/Lv 目安) を足した水準。
const BANDS = [
  { name: 'S5-8', lv: 25, allyHp: 260, allyAtk: 38, bossHp: 1500, bossAtk: 42, minibossHp: 900, minibossAtk: 34 },
  { name: 'S9-12', lv: 45, allyHp: 380, allyAtk: 56, bossHp: 3200, bossAtk: 58, minibossHp: 1900, minibossAtk: 47 },
  { name: 'S13-16', lv: 65, allyHp: 500, allyAtk: 74, bossHp: 5200, bossAtk: 74, minibossHp: 3100, minibossAtk: 60 },
];

function simBossFight(band, selfPct, enemySelfPct, seed, opts = {}) {
  const rnd = mulberry(seed);
  const maxMp = 34;
  // 味方4体: 1体が火属性の爆発技使用者 (だいばくはつ MP12)、他は通常攻撃+回復1体
  const allies = [0, 1, 2, 3].map((i) => ({
    hp: band.allyHp, maxHp: band.allyHp, atk: band.allyAtk,
    mp: maxMp, fire: i === 0, healer: i === 3, alive: true,
  }));
  const boss = { hp: opts.miniboss ? band.minibossHp : band.bossHp, maxHp: opts.miniboss ? band.minibossHp : band.bossHp, atk: opts.miniboss ? band.minibossAtk : band.bossAtk };
  let turns = 0;
  let explosionUses = 0;
  while (turns < 80) {
    turns++;
    // 味方の行動
    for (const a of allies) {
      if (!a.alive) continue;
      if (a.healer) {
        const hurt = allies.filter((x) => x.alive && x.hp < x.maxHp * 0.55);
        if (hurt.length && a.mp >= 9) {
          a.mp -= 9;
          allies.forEach((x) => { if (x.alive) x.hp = Math.min(x.maxHp, x.hp + Math.round(x.maxHp * 0.32)); });
          continue;
        }
      }
      if (a.fire && a.mp >= 12) {
        a.mp -= 12;
        explosionUses++;
        let dmg = Math.max(1, Math.round(a.atk + rnd() * 5));
        if (rnd() < 0.08) dmg = Math.round(dmg * 1.7);
        dmg = Math.round(dmg * 1.15 * SKILL_BONUS);
        boss.hp -= dmg;
        if (boss.hp <= 0) break;
        // 自傷 (HP1で残る)
        if (selfPct > 0 && a.hp > 1) {
          const sd = Math.min(Math.max(1, Math.round(a.maxHp * selfPct)), a.hp - 1);
          a.hp = Math.max(1, a.hp - sd);
        }
      } else {
        let dmg = Math.max(1, Math.round(a.atk + rnd() * 5));
        if (rnd() < 0.08) dmg = Math.round(dmg * 1.7);
        boss.hp -= dmg;
        if (boss.hp <= 0) break;
      }
    }
    if (boss.hp <= 0) break;
    // ボスの行動 (爆発攻撃は3ターンに1回相当として自傷を入れる)
    const aliveAllies = allies.filter((x) => x.alive);
    if (!aliveAllies.length) break;
    const isExplosionTurn = turns % 3 === 0;
    if (opts.hard && turns % 3 === 0) {
      // 厳しい条件: ボスが3ターンに1回、全体攻撃 (0.7倍) を放つ
      for (const t of aliveAllies) {
        let dmg = Math.max(1, Math.round(boss.atk * ENEMY_ATK_MULT * 0.7 * (0.8 + rnd() * 0.4)));
        t.hp -= dmg;
        if (t.hp <= 0) { t.hp = 0; t.alive = false; }
      }
    } else if (opts.miniboss && isExplosionTurn) {
      // 全体爆発 (倍率1.0相当の全体攻撃として全員へ)
      for (const t of aliveAllies) {
        let dmg = Math.max(1, Math.round(boss.atk * ENEMY_ATK_MULT * (0.8 + rnd() * 0.4)));
        t.hp -= dmg;
        if (t.hp <= 0) { t.hp = 0; t.alive = false; }
      }
      if (enemySelfPct > 0 && boss.hp > 1) {
        const sd = Math.min(Math.max(1, Math.round(boss.maxHp * enemySelfPct)), boss.hp - 1);
        boss.hp = Math.max(1, boss.hp - sd);
      }
    } else {
      const target = aliveAllies[Math.floor(rnd() * aliveAllies.length)];
      let dmg = Math.max(1, Math.round(boss.atk * ENEMY_ATK_MULT * (0.8 + rnd() * 0.4)));
      target.hp -= dmg;
      if (target.hp <= 0) { target.hp = 0; target.alive = false; }
    }
    if (!allies.some((x) => x.alive)) break;
  }
  const win = boss.hp <= 0;
  return { win, turns, fireAlive: allies[0].alive, fireHpPct: allies[0].hp / allies[0].maxHp, explosionUses };
}

function run(label, fn, n = 2000) {
  let wins = 0, turnsSum = 0, fireAlive = 0, fireHpSum = 0, usesSum = 0;
  for (let i = 0; i < n; i++) {
    const r = fn(1000 + i * 7919);
    if (r.win) wins++;
    turnsSum += r.turns;
    if (r.fireAlive) fireAlive++;
    fireHpSum += r.fireHpPct;
    usesSum += r.explosionUses;
  }
  console.log(`${label}: 勝率 ${(wins / n * 100).toFixed(1)}% / 平均ターン ${(turnsSum / n).toFixed(1)} / 爆発技使用者の生存率 ${(fireAlive / n * 100).toFixed(1)}% / 終了時HP% ${(fireHpSum / n * 100).toFixed(0)}% / 爆発技の平均使用回数 ${(usesSum / n).toFixed(1)}`);
}

console.log('=== 味方の自傷量の比較 (ボス戦) ===');
for (const band of BANDS) {
  console.log(`-- ${band.name} (Lv${band.lv}) --`);
  for (const pct of [0, 0.08, 0.10, 0.12, 0.15]) {
    run(`自傷${Math.round(pct * 100)}%`, (seed) => simBossFight(band, pct, 0, seed));
  }
}

// 厳しい条件: ボスの攻撃力を1.7倍にし、勝率が6〜8割になる水準で差を見る。
// (実ゲームのボス戦は装備・料理・バフ前提で、素のモデルより厳しい場面がある)
console.log('\n=== 味方の自傷量の比較 (厳しいボス戦: ボス攻撃力1.7倍) ===');
for (const band of BANDS) {
  const hard = { ...band, bossAtk: Math.round(band.bossAtk * 1.7) };
  console.log(`-- ${band.name} (Lv${band.lv}) --`);
  for (const pct of [0, 0.08, 0.10, 0.12, 0.15]) {
    run(`自傷${Math.round(pct * 100)}%`, (seed) => simBossFight(hard, pct, 0, seed, { hard: true }));
  }
}

console.log('\n=== 敵側の自傷の影響 (中ボス戦、敵が3ターンに1回全体爆発) ===');
for (const band of BANDS) {
  console.log(`-- ${band.name} --`);
  for (const pct of [0, 0.10]) {
    run(`敵自傷${Math.round(pct * 100)}%`, (seed) => simBossFight(band, 0.10, pct, seed, { miniboss: true }));
  }
}

// 連打の可否: MP34・MP12技は最大2回 (MP回復なし)。自傷10%×2回で最大HPの20%。
console.log('\n=== 連打の確認 ===');
console.log('最大MP34でMP12の技は最大2回。自傷10%なら2回で最大HPの20% (HP1残りのため自滅なし)。');
console.log('MP回復装備 (毎ターンMP+4) でも、3ターンに1回程度の使用で自傷が積み上がる水準。');
