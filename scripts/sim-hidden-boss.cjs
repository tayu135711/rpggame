// 裏ボス(ストーンゴーレム/飴の大龍)シミュレーション (2026/12/13)
// 必殺=味方全員2000(ぼうぎょ半減・かばうで1人に集約)、ため抽選25%/35%・CD2。
// ドラゴン: 倒すと第2形態(HP50%復活・攻撃×1.15)。
// ゴーレム: 第1形態は反撃なし、倒すと第2形態
// (HP50%復活・攻撃×1.1・受けるダメージ×0.7・反撃開始 1ラウンド1回×0.7)。
// 味方はLv99想定(HP900・攻撃170×4、回復薬200×6・復活×2)。
// 対処AI: ため予告で全員ぼうぎょ(かばう役がいる場合はかばう役だけ犠牲)。
let seed = 12345;
const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };

function sim(kind, mode, trials = 600) {
  let wins = 0, turnsSum = 0, ults = 0;
  for (let t = 0; t < trials; t++) {
    const party = Array.from({ length: 4 }, () => ({ hp: 900, maxHp: 900, atk: 170, defending: false, cover: false }));
    let bossHp = Number(process.env.BOSS_HP || 6500), bossMax = bossHp, phase2 = false, charged = false, cd = 0;
    let potions = 6, revives = 2, turn = 0, ultFired = 0;
    const bossAtk = () => 113 * (phase2 ? (kind === 'dragon' ? 1.15 : 1.1) : 1);
    while (turn < 60) {
      turn++;
      const alive = party.filter(f => f.hp > 0);
      if (!alive.length) break;
      // 味方行動
      let counterUsed = false;
      for (const f of alive) {
        f.defending = false; f.cover = false;
        if (charged && mode === 'guard') { f.defending = true; continue; }
        if (charged && mode === 'cover' && f === alive[0]) { f.cover = true; continue; }
        if (charged && mode === 'cover') continue; // 他は攻撃を続ける(かばう役が集める)
        const hurt = party.find(x => x.hp > 0 && x.hp < x.maxHp * 0.4);
        if (hurt && potions > 0 && rand() < 0.5) { potions--; hurt.hp = Math.min(hurt.maxHp, hurt.hp + 200); continue; }
        const dead = party.find(x => x.hp <= 0);
        if (dead && revives > 0 && rand() < 0.7) { revives--; dead.hp = Math.round(dead.maxHp * 0.5); continue; }
        let dmg = f.atk * (0.9 + rand() * 0.2) * 1.3; // とくぎ込み平均
        if (kind === 'golem' && phase2) dmg *= 0.75;
        bossHp -= dmg;
        if (kind === 'golem' && phase2 && bossHp > 0 && !counterUsed) {
          counterUsed = true;
          f.hp -= Math.round(75 * 0.7); // 反撃: 出現時atk75×0.7
        }
        if (bossHp <= 0) break;
      }
      if (bossHp <= 0) {
        if (!phase2) { phase2 = true; bossHp = Math.round(bossMax * (kind === 'golem' ? 0.35 : 0.5)); charged = false; cd = 0; }
        else break;
      }
      // ボス行動
      const targets = party.filter(f => f.hp > 0);
      if (!targets.length) break;
      if (charged) {
        charged = false; cd = 2; ults++; ultFired++;
        const coverer = targets.find(f => f.cover);
        let pending = 0;
        for (const f of targets) {
          let dmg = 2000;
          if (f.defending) dmg = Math.round(dmg * 0.5);
          if (coverer && f !== coverer) { pending += Math.round(dmg * 0.7); continue; }
          f.hp -= dmg;
        }
        if (coverer) coverer.hp -= pending;
      } else {
        // 通常攻撃+とくぎ平均(全体ブレス等を均した近似)
        const n = 2;
        if (kind === 'dragon' && turn % 3 === 0) { const mt = targets[Math.floor(rand() * targets.length)]; if (mt) mt.hp -= 130; } // まねる近似
        for (let i = 0; i < n; i++) {
          const t2 = targets[Math.floor(rand() * targets.length)];
          if (t2) t2.hp -= Math.round(bossAtk() * 0.75 * 1.55 * (0.85 + rand() * 0.3) * (t2.defending ? 0.5 : 1));
        }
        if (ultFired === 0 && turn >= 3) charged = true; // 初回は3ターン目に必ずためる
        else if (cd > 0) cd--;
        else if (rand() < (bossHp <= bossMax * 0.5 ? Number(process.env.CHARGE_LOW || 0.18) : Number(process.env.CHARGE || 0.12))) charged = true;
      }
      if (!party.some(f => f.hp > 0)) break;
    }
    if (bossHp <= 0 && party.some(f => f.hp > 0)) wins++;
    turnsSum += turn;
  }
  console.log(`${kind} ${mode}: 勝率${Math.round(wins / trials * 100)}% 平均${(turnsSum / trials).toFixed(1)}T 必殺${(ults / trials).toFixed(1)}回/戦`);
}
for (const kind of ['golem', 'dragon']) {
  sim(kind, 'naive');
  sim(kind, 'guard');
  sim(kind, 'cover');
}
console.log('例: 全員2000・4人でかばう1人に集めると 本人2000+他3人×1400=6200 を1人が受ける(他は無傷)');
console.log('例: 全員ぼうぎょなら1人1000。HP750では全員倒れるため、かばう犠牲か、ため中に倒し切る対処が要る');
