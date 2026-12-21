// 敵バランス再調整用シミュレーション (2026-12-13)
// 実コードのダメージ式に寄せたモデル。旧 enemy-balance-sim.cjs との違い:
//  - ボス必殺は「ターン終わりにため抽選(序盤15%/HP半分以下20%、中盤以降25%/35%、
//   使用後クールダウン2ターン)→次ターン確定全体」。
//    必殺倍率は config.ts の bossUltimateDmgMultForStage(序盤1.3・中盤1.8・終盤2.35)。
//    ULT_MULT_JSON 環境変数で帯別に上書きできる: {"12":1.3,...}(変更前の再現用)。
//  - 終盤ボス(S12以降)のデバフ無効は、味方AIがデバフを使わないモデルのため
//    勝率には影響しない(デバフ頼みの戦い方は実機で別途確認)。
//    (2026/12/13 確率標準B。ULT_CHARGE / ULT_CHARGE_LOW 環境変数で変更前の値も測れる)
//    (旧: 3ターンごとに確定)。ため予告を見てぼうぎょする対処AIも測る
//  - ボス複数回攻撃 (S1-6:2回×0.75 / S7-12:3回×0.55 / S13-17:3回×0.6 / 菌王最終4回×0.5)
//  - のしかかり45%×1.4(単体・複数回攻撃の代わり)、召喚20%最大5(第2形態不可)、
//    全攻撃全体化した種族(クラーケン大王)は通常・のしかかり・追撃も全体
//    (1体あたり ALL_ATTACKS_AOE_NORMAL_MULT、とくぎは自己回復でなく全体攻撃
//    ALL_ATTACKS_AOE_SKILL_MULT。のしかかり1.4倍は spikeAttack 経路では乗らない)
//    分身12%最大2、自己強化・属性とくぎ20%(HP半分以下25%)
//  - マロンライダー第2形態(復活100%・攻撃×1.1・必殺×1.25・ねむけ50%)と
//    ステージ12初回だけのタケオ支援参戦(平均ステータス・おべんとう回復45%・とくぎ35%)
//  - 菌王4形態+覚醒復活100%・攻撃×1.35・必殺×1.25、腐敗(形態ごと1回・2ラウンド不能)
//  - 敵ダメージには ENEMY_ATK_MULT 0.75 と ENEMY_STAGE_SCALE の atk/bossAtk を掛ける
//    (scripts/sim-boss-phase2.mjs は 0.75 が抜けていて敵ダメージを約33%過大評価していた)
//  - 味方: 主人公(HP50+4/Lv・攻撃9+1.5/Lv)+仲間3体。仲間は捕獲式
//    maxHp=captureBaseHp×1.15×(ボス級1.3)+4/成長Lv、atk=(5+captureBaseHp/9)×(1.3)+1.5/成長Lv、
//    Lv30進化でHP/攻撃×1.3。装備は主人公だけ(仲間モンスターは装備不可、
//    2026/12/19に全員へ付けていた過大評価を修正)。
//    通常編成=直近ステージ帯の雑魚捕獲中心+回復役1体。強編成=ボス級/衛兵級中心(ユーザー実編成相当)
//  - 味方AI 2条件: 素朴(とくぎ/通常+回復とくぎのみ、ぼうぎょ・アイテムなし) /
//    対処あり(ため予告でHP85%以下はぼうぎょ、きずぐすり6・復活2、料理攻撃×1.1、連携1回)
//  - 回復なし条件(2026/12/14 終盤ボス威力引き上げ): 対処ありのうち回復とくぎ・
//    きずぐすり・タケオのおべんとう回復だけを止めた条件。ぼうぎょ・復活・料理・
//    連携は残し、「回復しないと追い付けない」水準かを回復ありと比べる
//  - 連携攻撃(栄養総攻撃)は対処あり条件で1回だけ近似(全員の通常攻撃合計×0.9)
// SCALE_JSON 環境変数で倍率表を上書きできる: {"12":[mobHp,mobAtk,bossHp,bossAtk],...}
// 無指定なら実コードの ENEMY_STAGE_SCALE を読む。
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { createRequire } = require('module');
const ROOT = process.env.REPO || path.join(__dirname, '..');
const repoRequire = createRequire(path.join(ROOT, 'package.json'));
const { transformSync } = repoRequire('rolldown/experimental');

function stripTypes(relFile) {
  const filename = path.join(ROOT, relFile);
  const result = transformSync(filename, fs.readFileSync(filename, 'utf8'));
  if (result.errors.length > 0) throw new Error(`${relFile} の型除去に失敗`);
  return result.code;
}
function extractConstDecl(source, name) {
  const re = new RegExp(`const\\s+${name}\\b`);
  const m = re.exec(source);
  if (!m) throw new Error(`const ${name} が見つからない`);
  const start = m.index;
  let i = source.indexOf('=', start);
  let depth = 0, quote = null, esc = false, lineC = false, blockC = false;
  for (; i < source.length; i++) {
    const ch = source[i], nx = source[i + 1];
    if (lineC) { if (ch === '\n') lineC = false; continue; }
    if (blockC) { if (ch === '*' && nx === '/') { blockC = false; i++; } continue; }
    if (quote) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === quote) quote = null; continue; }
    if (ch === '/' && nx === '/') { lineC = true; i++; continue; }
    if (ch === '/' && nx === '*') { blockC = true; i++; continue; }
    if (ch === '"' || ch === "'" || ch === '`') { quote = ch; continue; }
    if (ch === '{' || ch === '[' || ch === '(') depth++;
    if (ch === '}' || ch === ']' || ch === ')') depth--;
    if (ch === ';' && depth === 0) return source.slice(start, i + 1);
  }
  throw new Error(`const ${name} の終端が見つからない`);
}
function evalDecls(source, names) {
  const stubs = {};
  for (const m of source.matchAll(/\bbuild[A-Z]\w*/g)) stubs[m[0]] = function () { return null; };
  const ctx = { window: {}, console, ...stubs };
  vm.createContext(ctx);
  const code = names.map((n) => extractConstDecl(source, n)).join('\n');
  vm.runInContext(`${code}\n;globalThis.__out = { ${names.join(', ')} };`, ctx);
  return ctx.__out;
}
const CFG = evalDecls(stripTypes('js/config.ts'),
  ['STAGE_BOSS_TYPE_IDX', 'STAGE_MOB_TYPE_IDX', 'ENEMY_STAGE_SCALE', 'ELEMENT_AFFINITY',
   'NIGHTMARE_CLOWN_BOSS_HP_MULT', 'NIGHTMARE_CLOWN_BOSS_ATK_MULT',
   'ALL_ATTACKS_AOE_NORMAL_MULT', 'ALL_ATTACKS_AOE_SKILL_MULT']);
const TYPES = evalDecls(stripTypes('js/models-enemy-types.ts'), ['ENEMY_TYPES']).ENEMY_TYPES;
// 必殺倍率は config.ts の関数をそのまま評価する(表示・判定と同じ定義)
const ULT_FN = (() => {
  const src = stripTypes('js/config.ts');
  const base = evalDecls(src, ['BOSS_ULTIMATE_DMG_MULT']);
  const m = src.match(/function bossUltimateDmgMultForStage[\s\S]*?\n}/);
  if (!m) throw new Error('bossUltimateDmgMultForStage が見つからない');
  const ctx = { BOSS_ULTIMATE_DMG_MULT: base.BOSS_ULTIMATE_DMG_MULT };
  vm.createContext(ctx);
  vm.runInContext(`${m[0]}\n;globalThis.__fn = bossUltimateDmgMultForStage;`, ctx);
  return ctx.__fn;
})();
const ULT_OVERRIDE = process.env.ULT_MULT_JSON ? JSON.parse(process.env.ULT_MULT_JSON) : null;
const ultMultForStage = (stage) => (ULT_OVERRIDE && ULT_OVERRIDE[stage] != null) ? ULT_OVERRIDE[stage] : ULT_FN(stage);

const SCALE_OVERRIDE = process.env.SCALE_JSON ? JSON.parse(process.env.SCALE_JSON) : null;
function scaleOf(stage) {
  if (SCALE_OVERRIDE && SCALE_OVERRIDE[stage]) {
    const s = SCALE_OVERRIDE[stage];
    return { hp: s[0], atk: s[1], bossHp: s[2], bossAtk: s[3] };
  }
  return CFG.ENEMY_STAGE_SCALE[stage] || { hp: 1, atk: 1, bossHp: 1, bossAtk: 1 };
}
const REC = { 1: 1, 2: 6, 3: 15, 4: 16, 5: 21, 6: 28, 7: 31, 8: 36, 9: 41, 11: 58, 12: 65, 13: 66, 14: 66, 15: 71, 16: 76, 17: 90 };
// REC_JSON 環境変数で推奨Lv候補を上書きできる: {"12":68,...}(表示変更前の検証用)
if (process.env.REC_JSON) Object.assign(REC, JSON.parse(process.env.REC_JSON));
const EQUIP = { 2: { hp: 12, atk: 6, weak: 1.0, regen: 0 }, 3: { hp: 21, atk: 9, weak: 1.0, regen: 0 }, 4: { hp: 36, atk: 16, weak: 1.15, regen: 0.05 }, 5: { hp: 96, atk: 39, weak: 1.35, regen: 0.08 } };
const equipRarityFor = (stage) => (stage <= 8 ? 3 : stage <= 12 ? 3 : stage <= 16 ? 4 : 4);

function rng(seed) { let s = seed >>> 0; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
const affinity = (a, d) => { const r = CFG.ELEMENT_AFFINITY[a]; return r && typeof r[d] === 'number' ? r[d] : 1.0; };

function protagonist(level, equipRarity) {
  const eq = EQUIP[equipRarity];
  return {
    name: '主人公', maxHp: 50 + 4 * (level - 1) + eq.hp, hp: 0, atk: Math.round(9 + 1.5 * (level - 1)) + eq.atk,
    element: 'light', mp: 30 + Math.round(1.5 * level), maxMp: 30 + Math.round(1.5 * level),
    skillMult: 1.3, skillMp: 8, healer: false, eq, level,
  };
}
function allyFromType(idx, level, equipRarity, captureStage) {
  const t = TYPES[idx];
  const isBoss = !!t.bodySlam || /衛兵隊長/.test(t.name);
  const bossMult = isBoss ? 1.3 : 1.0;
  const capBase = t.captureBaseHp ?? t.baseHp;
  const capLv = Math.min(99, 1 + 5 * (captureStage - 1) + (isBoss ? 11 : 0));
  let maxHp = Math.round(capBase * 1.15 * bossMult);
  let atk = Math.round((5 + capBase / 9) * bossMult);
  const grown = Math.max(0, level - capLv);
  maxHp += 4 * grown; atk += Math.round(1.5 * grown);
  if (level >= 30 && t.evolvedName) { maxHp = Math.round(maxHp * 1.3); atk = Math.round(atk * 1.3); }
  // 2026/12/19 修正(迷宮厳し目点検): 装備を付けられるのは主人公・タケオ・桜餅だけ
  // (party.ts canUseEquipment)。仲間モンスターへ装備合計を足していたため、
  // 従来の測定はパーティ全体を過大評価していた(★3でHP+63/攻撃+27、★4でHP+108/攻撃+48と
  // 弱点+15%・毎ターンHP5%回復まで全員に付いていた)。仲間は装備なしで測る。
  const eq = { hp: 0, atk: 0, weak: 1.0, regen: 0 };
  return {
    name: t.name, maxHp, hp: 0, atk, element: t.element,
    mp: 30 + Math.round(1.5 * level), maxMp: 30 + Math.round(1.5 * level),
    skillMult: 1.35, skillMp: 9, healer: t.element === 'water', eq, level,
  };
}
const idxOf = (name) => TYPES.findIndex((t) => t.name === name);
// 通常編成: 主人公+直近帯の雑魚捕獲3体(うち回復役は水属性を優先して1体)
function normalParty(stage, level) {
  const eq = equipRarityFor(stage);
  const poolStages = [Math.max(1, stage - 2), Math.max(1, stage - 1), stage].filter((s) => CFG.STAGE_MOB_TYPE_IDX[s]);
  const picks = [];
  for (const s of poolStages) {
    let pool = CFG.STAGE_MOB_TYPE_IDX[s].filter((i) => !TYPES[i].uncatchable);
    if (!pool.length) pool = CFG.STAGE_MOB_TYPE_IDX[Math.max(1, s - 1)].filter((i) => !TYPES[i].uncatchable);
    // プール中央値の種族を選ぶ(強い種族だけ拾う想定にしない)
    const sorted = [...pool].sort((a, b) => TYPES[a].baseHp - TYPES[b].baseHp);
    picks.push({ idx: sorted[Math.floor(sorted.length / 2)], stage: s });
  }
  while (picks.length < 3) picks.push(picks[picks.length - 1]);
  const party = [protagonist(level, eq), ...picks.slice(0, 3).map((p) => allyFromType(p.idx, level, eq, p.stage))];
  // 回復役が居なければ3体目を水属性の回復役に差し替える(しゃぶしゃぶゆらり相当)
  if (!party.some((f) => f.healer)) party[3] = allyFromType(idxOf('しゃぶしゃぶゆらり'), level, eq, Math.min(stage, 7));
  party.forEach((f) => { f.hp = f.maxHp; });
  return party;
}
// 強編成(ユーザー実編成相当): ボス級/衛兵級中心。S12はLv53〜58・HP279〜504に寄せる
function strongParty(stage, level) {
  const eq = equipRarityFor(stage);
  const party = [protagonist(level, eq),
    allyFromType(idxOf('毒きのこ'), level, eq, 5),
    allyFromType(idxOf('カニ衛兵隊長・弐'), Math.max(1, level - 4), eq, 9),
    allyFromType(idxOf('しゃぶしゃぶゆらり'), Math.max(1, level - 2), eq, 7)];
  party.forEach((f) => { f.hp = f.maxHp; });
  return party;
}
// 中間編成: 主人公+ボス級仲間1体(3ステージ前のボス捕獲)+雑魚捕獲1体+回復役
function midParty(stage, level) {
  const eq = equipRarityFor(stage);
  let bossStage = Math.max(1, stage - 3);
  if (bossStage === 10 || bossStage === 11) bossStage = 9;
  const bossIdx = CFG.STAGE_BOSS_TYPE_IDX[bossStage];
  const pool = CFG.STAGE_MOB_TYPE_IDX[Math.max(1, stage - 1)].filter((i) => !TYPES[i].uncatchable);
  const sorted = [...pool].sort((a, b) => TYPES[a].baseHp - TYPES[b].baseHp);
  const party = [protagonist(level, eq),
    allyFromType(bossIdx, level, eq, bossStage),
    allyFromType(sorted[Math.floor(sorted.length / 2)], level, eq, Math.max(1, stage - 1)),
    allyFromType(idxOf('しゃぶしゃぶゆらり'), level, eq, Math.min(stage, 7))];
  party.forEach((f) => { f.hp = f.maxHp; });
  return party;
}
// ユーザー実編成相当(S12動画): Lv53〜58・HP279〜504を直接置く。攻撃力は式からの推定
function userParty12() {
  const eq = EQUIP[3];
  const mk = (name, level, maxHp, atk, element, healer) => ({
    name, level, maxHp, hp: maxHp, atk, element, mp: 30 + Math.round(1.5 * level),
    maxMp: 30 + Math.round(1.5 * level), skillMult: 1.35, skillMp: 9, healer: !!healer, eq,
  });
  return [
    mk('主人公', 58, 279, 95 + 9, 'light'),
    mk('仲間A(HP504)', 58, 504, 115, 'nature'),
    mk('仲間B', 56, 400, 105, 'water', true),
    mk('仲間C', 53, 340, 95, 'fire'),
  ];
}

function bossForms(stage) {
  const scale = scaleOf(stage);
  if (stage === 11) return [{ name: 'おにぎりロード', hp: 6000, atk: 52, element: 'dark', ultMult: ultMultForStage(11) * 1.7, slam: true }];
  if (stage === 17) {
    const formMult = { 68: 0.4, 52: 0.5, 53: 0.6, 54: 0.85 };
    return [68, 52, 53, 54].map((idx) => {
      const t = TYPES[idx];
      return {
        name: t.name, hp: Math.round(t.baseHp * 7.7 * formMult[idx] * scale.bossHp),
        atk: Math.round(t.atk * 1.6), element: t.element, slam: !!t.bodySlam,
        summon: t.summonAllyIndices, clone: t.canClone, ultEffect: t.ultimateEffect,
      };
    });
  }
  const t = TYPES[CFG.STAGE_BOSS_TYPE_IDX[stage]];
  const hpMult = stage === 1 ? 3.3 : stage === 2 ? 5.0 : stage === 3 ? 5.5 : stage === 4 ? 6.5 : 7.7;
  return [{
    name: t.name, hp: Math.round(t.baseHp * hpMult * scale.bossHp),
    atk: Math.round(t.atk * 1.6 * (stage === 1 ? 1.0 / 1.6 : 1)), element: t.element,
    slam: !!t.bodySlam, summon: t.summonAllyIndices, clone: t.canClone,
    ultEffect: t.ultimateEffect, ultMult: t.ultimateMult, selfBuff: t.selfBuff,
    allAttacksAoe: !!t.allAttacksAoe,
  }];
}
const multiPlan = (stage, formName) => {
  if (formName === 'のこりび菌王') return { count: 4, mult: 0.5 };
  if (stage >= 1 && stage <= 6) return { count: 2, mult: 0.75 };
  if (stage >= 13 && stage <= 17) return { count: 3, mult: 0.6 };
  return { count: 3, mult: 0.55 };
};

function runBossBattle(stage, makeParty, rand, opts = {}) {
  const prepared = !!opts.prepared;
  const noHeal = !!opts.noHeal;
  const party = makeParty();
  let takeo = null;
  if (opts.takeo) {
    const avgHp = Math.round(party.reduce((s, f) => s + f.maxHp, 0) / party.length);
    const avgAtk = Math.round(party.reduce((s, f) => s + f.atk, 0) / party.length);
    takeo = { name: 'タケオ', maxHp: avgHp, hp: avgHp, atk: avgAtk, element: 'light', mp: 90, maxMp: 90, skillMult: 1.35, skillMp: 9, healer: false, eq: EQUIP[3], isTakeo: true };
  }
  const fighters = takeo ? [...party, takeo] : party;
  fighters.forEach((f) => { f.defending = false; f.sleep = 0; f.rot = 0; f.atkDebuff = 1; f.atkDebuffTurns = 0; });
  const scale = scaleOf(stage);
  const forms = bossForms(stage);
  let formIdx = 0;
  let boss = { ...forms[0], maxHp: forms[0].hp };
  let phase2 = false, charged = false, ultCd = 0, summonCount = 0, cloneCount = 0, rotUsed = false;
  let summons = [];
  let potions = (prepared && !noHeal) ? 6 : 0, revives = prepared ? 2 : 0, comboLeft = prepared ? 1 : 0;
  const mealMult = prepared ? 1.1 : 1.0;
  let turns = 0, ultHits = [], ultCount = 0, phase2Seen = false, deaths = 0;
  const alive = () => fighters.filter((f) => f.hp > 0);
  const playerAlive = () => party.some((f) => f.hp > 0);

  function allyDamage(f, useSkill, targetElement) {
    let dmg = f.atk + rand() * 5;
    dmg *= mealMult * (f.atkDebuffTurns > 0 ? f.atkDebuff : 1);
    if (useSkill) dmg *= f.skillMult * 1.3;
    const aff = affinity(f.element, targetElement);
    dmg *= aff;
    if (aff > 1) dmg *= f.eq.weak;
    if (rand() < (useSkill ? 0.1 : 0.05)) dmg *= 1.7;
    return Math.max(1, Math.round(dmg));
  }
  function enemyDamage(rawAtk, mult, target) {
    let dmg = rawAtk * 0.75 * scale.bossAtk * (0.9 + rand() * 0.3) * mult;
    if (target.defending) dmg *= 0.5;
    return Math.max(1, Math.round(dmg));
  }
  function enemyNormalDamage(rawAtk, mult, target) {
    let dmg = rawAtk * 0.75 * scale.bossAtk * (0.8 + rand() * 0.4) * mult;
    if (target.defending) dmg *= 0.5;
    return Math.max(1, Math.round(dmg));
  }

  while (turns < 80) {
    turns++;
    // 味方の行動
    for (const f of fighters) {
      if (f.hp <= 0 || boss.hp <= 0) continue;
      if (f.rot > 0) { f.rot--; continue; }
      if (f.sleep > 0) { f.sleep--; continue; }
      f.defending = false;
      if (prepared && charged && !f.isTakeo && f.hp <= f.maxHp * 0.85) { f.defending = true; continue; }
      if (f.isTakeo) {
        const hurt = fighters.filter((x) => x.hp > 0 && x.hp <= x.maxHp * 0.55)
          .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
        if (!noHeal && hurt && rand() < 0.45) { hurt.hp = Math.min(hurt.maxHp, hurt.hp + Math.round(hurt.maxHp * 0.3)); continue; }
        const useSkill = f.mp >= 9 && rand() < 0.35;
        if (useSkill) f.mp -= 9;
        boss.hp -= allyDamage(f, useSkill, boss.element);
        continue;
      }
      const dead = party.find((x) => x.hp <= 0);
      if (prepared && dead && revives > 0 && rand() < 0.8) { revives--; dead.hp = Math.round(dead.maxHp * 0.5); continue; }
      const hurt = party.filter((x) => x.hp > 0 && x.hp <= x.maxHp * 0.45)
        .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
      if (prepared && hurt && potions > 0 && !f.healer) {
        potions--; hurt.hp = Math.min(hurt.maxHp, hurt.hp + 200); continue;
      }
      if (f.healer && !noHeal) {
        const hurt2 = party.filter((x) => x.hp > 0 && x.hp <= x.maxHp * 0.55)
          .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
        if (hurt2 && f.mp >= 10) {
          f.mp -= 10;
          for (const x of party) if (x.hp > 0) x.hp = Math.min(x.maxHp, x.hp + Math.round(x.maxHp * 0.32));
          continue;
        }
      }
      if (comboLeft > 0 && f === party[0] && turns >= 3 && boss.hp > boss.maxHp * 0.35) {
        comboLeft--;
        let total = 0;
        for (const x of alive()) total += allyDamage(x, false, boss.element);
        boss.hp -= Math.round(total * 0.9);
        continue;
      }
      if (summons.length > 0 && f === party.filter((x) => x.hp > 0).sort((a, b) => a.atk - b.atk)[0]) {
        const m = summons[0];
        m.hp -= allyDamage(f, false, m.element);
        if (m.hp <= 0) summons.shift();
        continue;
      }
      const useSkill = f.mp >= f.skillMp && rand() < 0.6;
      if (useSkill) f.mp -= f.skillMp;
      boss.hp -= allyDamage(f, useSkill, boss.element);
    }
    if (boss.hp <= 0) {
      if (formIdx < forms.length - 1) {
        formIdx++;
        boss = { ...forms[formIdx], maxHp: forms[formIdx].hp };
        rotUsed = false; charged = false; summonCount = 0; cloneCount = 0;
      } else if (!phase2 && (stage === 12 || stage === 17)) {
        phase2 = true; phase2Seen = true;
        boss.hp = boss.maxHp;
        boss.atk = Math.round(boss.atk * (stage === 12 ? 1.1 : 1.35));
        charged = false;
      } else break;
    }
    // 敵の行動
    const targets = alive();
    if (!targets.length) break;
    const pick = () => { const t = alive(); return t[Math.floor(rand() * t.length)]; };
    if (charged) {
      charged = false; ultCd = 2; ultCount++;
      const ultMult = (boss.ultMult || ultMultForStage(stage)) * (phase2 ? 1.25 : 1);
      for (const f of alive()) {
        let dmg = enemyDamage(boss.atk, ultMult, f);
        // 2026/12/20 修正: doubleStrike必殺の追撃が抜けていた(実コード battle-ui.ts:
        // 追撃は atk*0.75*bossAtk*0.45*(0.9..1.2)、ぼうぎょで半減)。
        // わたあめおばけ(S16)等で勝率を過大評価していたため実式に合わせる。
        if (boss.ultEffect === 'doubleStrike') {
          let follow = boss.atk * 0.75 * scale.bossAtk * 0.45 * (0.9 + rand() * 0.3);
          if (f.defending) follow *= 0.5;
          dmg += Math.max(1, Math.round(follow));
        }
        ultHits.push(dmg);
        f.hp -= dmg;
        if (stage === 12 && phase2 && f.hp > 0 && rand() < 0.5) f.sleep = 1;
        if (boss.ultEffect === 'debuff' && f.hp > 0 && rand() < 0.5) { f.atkDebuff = 0.7; f.atkDebuffTurns = 2; }
      }
    } else if (stage === 17 && !rotUsed && alive().length >= 2 && rand() < 0.25) {
      rotUsed = true; pick().rot = 2;
    } else if (boss.summon && !phase2 && summonCount < 5 && rand() < 0.2) {
      summonCount++;
      const idx = boss.summon[Math.floor(rand() * boss.summon.length)];
      const t = TYPES[idx];
      summons.push({ name: t.name, hp: Math.round(t.baseHp * 1.5 * scale.hp), atk: t.atk, element: t.element });
    } else if (boss.clone && !phase2 && cloneCount < 2 && rand() < 0.12) {
      cloneCount++;
      summons.push({ name: '分身', hp: Math.round(boss.maxHp * 0.3), atk: boss.atk, element: boss.element, isClone: true });
    } else if (boss.allAttacksAoe) {
      // 2026/12/21 追加(ユーザー決定): 全攻撃全体化。1回目はとくぎ抽選
      // (自己回復でなく全体攻撃)・のしかかり・通常の順で全体、追撃も全体。
      // かばう・反撃・状態異常無効はこのモデルでは近似しない(全体必殺と同じ)。
      const plan = multiPlan(stage, boss.name);
      const skillChance = boss.hp <= boss.maxHp * 0.5 ? 0.25 : 0.2;
      const firstMult = rand() < skillChance
        ? plan.mult * CFG.ALL_ATTACKS_AOE_SKILL_MULT
        : plan.mult * CFG.ALL_ATTACKS_AOE_NORMAL_MULT;
      for (const f of alive()) f.hp -= enemyNormalDamage(boss.atk, firstMult, f);
      for (let i = 1; i < plan.count; i++) {
        for (const f of alive()) f.hp -= enemyNormalDamage(boss.atk, plan.mult * CFG.ALL_ATTACKS_AOE_NORMAL_MULT, f);
      }
    } else if (boss.slam && rand() < 0.45) {
      const t = pick();
      if (t) t.hp -= enemyNormalDamage(boss.atk, 1.4, t);
      // 追撃(複数回攻撃の残り)は通常攻撃として続く近似は入れない(のしかかりが本体行動)
      const plan = multiPlan(stage, boss.name);
      for (let i = 1; i < plan.count; i++) { const t2 = pick(); if (t2) t2.hp -= enemyNormalDamage(boss.atk, plan.mult, t2); }
    } else {
      const plan = multiPlan(stage, boss.name);
      for (let i = 0; i < plan.count; i++) {
        const t = pick();
        if (!t) break;
        let mult = plan.mult;
        const skillChance = boss.hp <= boss.maxHp * 0.5 ? 0.25 : 0.2;
        if (rand() < skillChance) {
          if (boss.element === 'water') { boss.hp = Math.min(boss.maxHp, boss.hp + Math.round(boss.maxHp * 0.15)); continue; }
          mult *= 1.3;
        }
        t.hp -= enemyNormalDamage(boss.atk, mult, t);
      }
    }
    for (const m of summons) {
      const t = pick();
      if (t) t.hp -= Math.max(1, Math.round(m.atk * 0.75 * (m.isClone ? scale.bossAtk : scale.atk) * (0.8 + rand() * 0.4) * (t.defending ? 0.5 : 1)));
    }
    if (ultCd > 0) ultCd--;
    if (boss.hp > 0 && !charged && ultCd <= 0) {
      // 中盤以降(S6〜)は頻度引き上げ(既定25%/35%)、序盤は従来15%/20%
      const mid = stage >= 6 && stage !== 11;
      const chance = boss.hp <= boss.maxHp * 0.5
        ? Number(process.env.ULT_CHARGE_LOW || (mid ? 0.35 : 0.2))
        : Number(process.env.ULT_CHARGE || (mid ? 0.25 : 0.15));
      if (rand() < chance) charged = true;
    }
    for (const f of fighters) {
      if (f.hp <= 0) continue;
      if (f.eq.regen) f.hp = Math.min(f.maxHp, f.hp + Math.round(f.maxHp * f.eq.regen));
      f.mp = Math.min(f.maxMp, f.mp + 3 + (f.eq === EQUIP[4] ? 4 : 0));
      if (f.atkDebuffTurns > 0) f.atkDebuffTurns--;
    }
    if (!playerAlive()) break;
  }
  deaths = party.filter((f) => f.hp <= 0).length;
  const win = boss.hp <= 0 && playerAlive();
  const hpPct = party.reduce((s, f) => s + Math.max(0, f.hp) / f.maxHp, 0) / party.length;
  const allAlive = party.every((f) => f.hp > 0);
  return { win, turns, hpPct, deaths, phase2Seen, ultHits, ultCount, allAlive };
}

function simBoss(stage, partyKind, prepared, trials = 600, noHeal = false) {
  let wins = 0, turns = 0, hp = 0, deaths = 0, ultSum = 0, ultN = 0, ultCnt = 0, allAlive = 0;
  for (let i = 0; i < trials; i++) {
    const rand = rng(50000 + stage * 1000 + i * 7919 + (prepared ? 13 : 0) + (partyKind === 'strong' ? 7 : partyKind === 'user' ? 11 : 0));
    const make = partyKind === 'user' ? userParty12
      : partyKind === 'strong' ? () => strongParty(stage, REC[stage])
      : partyKind === 'mid' ? () => midParty(stage, REC[stage])
      : () => normalParty(stage, REC[stage]);
    const r = runBossBattle(stage, make, rand, { prepared, noHeal, takeo: stage === 12 });
    if (r.win) wins++;
    turns += r.turns; hp += r.hpPct; deaths += r.deaths;
    ultSum += r.ultHits.reduce((a, b) => a + b, 0); ultN += r.ultHits.length; ultCnt += r.ultCount;
    if (r.win && r.allAlive) allAlive++;
  }
  return {
    win: wins / trials, turns: turns / trials, hp: hp / trials, deaths: deaths / trials,
    ultAvg: ultN ? ultSum / ultN : 0, ultCnt: ultCnt / trials, allAliveWin: wins ? allAlive / wins : 0,
  };
}

function simMob(stage, prepared, trials = 600) {
  const scale = scaleOf(stage);
  let wins = 0, turns = 0, hpLeft = 0, dmgTaken = 0;
  for (let i = 0; i < trials; i++) {
    const rand = rng(31000 + stage * 1000 + i * 7919);
    const party = normalParty(stage, REC[stage]);
    const totalHp = party.reduce((a, x) => a + x.maxHp, 0);
    const pool = CFG.STAGE_MOB_TYPE_IDX[stage];
    const n = rand() < 0.45 ? 1 : rand() < 0.82 ? 2 : 3;
    const enemies = [];
    for (let k = 0; k < n; k++) {
      const t = TYPES[pool[Math.floor(rand() * pool.length)]];
      enemies.push({ name: t.name, hp: Math.round(t.baseHp * 1.5 * scale.hp), maxHp: Math.round(t.baseHp * 1.5 * scale.hp), atk: t.atk, element: t.element, slam: !!t.bodySlam });
    }
    let t2 = 0;
    while (t2 < 40 && enemies.some((e) => e.hp > 0) && party.some((f) => f.hp > 0)) {
      t2++;
      for (const f of party) {
        if (f.hp <= 0) continue;
        const aliveE = enemies.filter((e) => e.hp > 0);
        if (!aliveE.length) break;
        if (f.healer && party.some((x) => x.hp > 0 && x.hp <= x.maxHp * 0.55) && f.mp >= 10) {
          f.mp -= 10;
          for (const x of party) if (x.hp > 0) x.hp = Math.min(x.maxHp, x.hp + Math.round(x.maxHp * 0.32));
          continue;
        }
        const e = aliveE[Math.floor(rand() * aliveE.length)];
        const useSkill = f.mp >= f.skillMp && rand() < 0.6;
        if (useSkill) f.mp -= f.skillMp;
        let dmg = (f.atk + rand() * 5) * (useSkill ? f.skillMult * 1.3 : 1) * affinity(f.element, e.element);
        if (affinity(f.element, e.element) > 1) dmg *= f.eq.weak;
        e.hp -= Math.max(1, Math.round(dmg));
      }
      for (const e of enemies) {
        if (e.hp <= 0) continue;
        const aliveP = party.filter((f) => f.hp > 0);
        if (!aliveP.length) break;
        const t = aliveP[Math.floor(rand() * aliveP.length)];
        let mult = 1;
        if (e.slam && rand() < 0.45) mult = 1.4;
        else if (rand() < 0.3) mult = 1.3;
        t.hp -= Math.max(1, Math.round(e.atk * 0.75 * scale.atk * (0.8 + rand() * 0.4) * mult));
      }
      for (const f of party) if (f.hp > 0) f.mp = Math.min(f.maxMp, f.mp + 3);
    }
    const win = enemies.every((e) => e.hp <= 0) && party.some((f) => f.hp > 0);
    if (win) wins++;
    turns += t2;
    const left = party.reduce((a, x) => a + Math.max(0, x.hp), 0);
    hpLeft += left / totalHp;
    dmgTaken += Math.max(0, totalHp - left);
  }
  return { win: wins / trials, turns: turns / trials, hp: hpLeft / trials, dmg: dmgTaken / trials };
}

const fmt = (r) => `勝率${(r.win * 100).toFixed(0)}% ${r.turns.toFixed(1)}T 残HP${(r.hp * 100).toFixed(0)}% 戦闘不能${r.deaths.toFixed(2)}人 必殺平均${r.ultAvg.toFixed(0)}(${r.ultCnt.toFixed(1)}回) 全員生存勝ち${(r.allAliveWin * 100).toFixed(0)}%`;
console.log(`倍率表: ${JSON.stringify(SCALE_OVERRIDE || CFG.ENEMY_STAGE_SCALE)}`);
for (const stage of [6, 7, 8, 9, 11, 12, 13, 14, 15, 16, 17]) {
  const forms = bossForms(stage);
  const totalHp = forms.reduce((a, f) => a + f.hp, 0) + (stage === 12 ? forms[0].hp : stage === 17 ? forms[3].hp : 0);
  const m = simMob(stage, false);
  console.log(`S${stage} 推奨Lv${REC[stage]} ボス${forms.map((f) => f.name).join('→')} 総HP${totalHp} 攻撃${forms.map((f) => f.atk).join('/')}`);
  console.log(`  雑魚(通常編成): 勝率${(m.win * 100).toFixed(0)}% ${m.turns.toFixed(1)}T 残HP${(m.hp * 100).toFixed(0)}% 被ダメ${m.dmg.toFixed(0)}`);
  console.log(`  ボス 通常編成・素朴:   ${fmt(simBoss(stage, 'normal', false))}`);
  console.log(`  ボス 通常編成・対処あり: ${fmt(simBoss(stage, 'normal', true))}`);
  console.log(`  ボス 中間編成・素朴:     ${fmt(simBoss(stage, 'mid', false))}`);
  console.log(`  ボス 中間編成・対処あり: ${fmt(simBoss(stage, 'mid', true))}`);
  if (stage >= 12) console.log(`  ボス 中間編成・対処あり・回復なし: ${fmt(simBoss(stage, 'mid', true, 600, true))}`);
  console.log(`  ボス 強編成・対処あり:   ${fmt(simBoss(stage, 'strong', true))}`);
}
console.log('--- S12 ユーザー実編成相当(Lv53-58・HP279-504・タケオ支援あり) ---');
console.log(`  素朴:     ${fmt(simBoss(12, 'user', false))}`);
console.log(`  対処あり: ${fmt(simBoss(12, 'user', true))}`);
// 悪夢のポップコーンピエロ: ボス級フラグなし(複数回攻撃・ため必殺なし)。
// 敵行動は通常攻撃が中心で、30%で闇とくぎ「のろいのことば」(単体こうげき低下・
// ダメージなし)、3%でザコ必殺(全体・×1.0)。こうげき倍率は出現時に畳み込み済みで
// ENEMY_STAGE_SCALE は二重に掛からない(enemyStageAtkMultFor の対象外)。
// CLOWN_HP_MULT / CLOWN_ATK_MULT 環境変数で候補値を試せる。
function clownStats(stage) {
  const hpMult = Number(process.env.CLOWN_HP_MULT || CFG.NIGHTMARE_CLOWN_BOSS_HP_MULT);
  const atkMult = Number(process.env.CLOWN_ATK_MULT || CFG.NIGHTMARE_CLOWN_BOSS_ATK_MULT);
  const boss = TYPES[CFG.STAGE_BOSS_TYPE_IDX[stage]];
  const scale = scaleOf(stage);
  return {
    hp: Math.round(boss.baseHp * 7.7 * scale.bossHp * hpMult),
    atk: Math.round(boss.atk * 1.6 * scale.bossAtk * atkMult),
  };
}
function simClown(stage, partyKind, prepared, trials = 600) {
  let wins = 0, turns = 0, hpLeft = 0, dmgTaken = 0, deaths = 0;
  for (let i = 0; i < trials; i++) {
    const rand = rng(77000 + stage * 1000 + i * 7919 + (prepared ? 13 : 0));
    const party = partyKind === 'user' ? userParty12()
      : partyKind === 'mid' ? midParty(stage, REC[stage]) : normalParty(stage, REC[stage]);
    party.forEach((f) => { f.atkDebuff = 1; f.atkDebuffTurns = 0; });
    const totalHp = party.reduce((a, x) => a + x.maxHp, 0);
    const clown = { ...clownStats(stage), element: 'dark' };
    let potions = prepared ? 6 : 0, revives = prepared ? 2 : 0, t2 = 0;
    while (t2 < 40 && clown.hp > 0 && party.some((f) => f.hp > 0)) {
      t2++;
      for (const f of party) {
        if (f.hp <= 0 || clown.hp <= 0) continue;
        const dead = party.find((x) => x.hp <= 0);
        if (prepared && dead && revives > 0 && rand() < 0.8) { revives--; dead.hp = Math.round(dead.maxHp * 0.5); continue; }
        const hurt = party.filter((x) => x.hp > 0 && x.hp <= x.maxHp * 0.45)
          .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
        if (prepared && hurt && potions > 0 && !f.healer) {
          potions--; hurt.hp = Math.min(hurt.maxHp, hurt.hp + 200); continue;
        }
        if (f.healer && party.some((x) => x.hp > 0 && x.hp <= x.maxHp * 0.55) && f.mp >= 10) {
          f.mp -= 10;
          for (const x of party) if (x.hp > 0) x.hp = Math.min(x.maxHp, x.hp + Math.round(x.maxHp * 0.32));
          continue;
        }
        const useSkill = f.mp >= f.skillMp && rand() < 0.6;
        if (useSkill) f.mp -= f.skillMp;
        let dmg = (f.atk + rand() * 5) * (prepared ? 1.1 : 1) * (f.atkDebuffTurns > 0 ? f.atkDebuff : 1)
          * (useSkill ? f.skillMult * 1.3 : 1) * affinity(f.element, clown.element);
        if (affinity(f.element, clown.element) > 1) dmg *= f.eq.weak;
        if (rand() < (useSkill ? 0.1 : 0.05)) dmg *= 1.7;
        clown.hp -= Math.max(1, Math.round(dmg));
      }
      if (clown.hp <= 0) break;
      const aliveP = party.filter((f) => f.hp > 0);
      if (!aliveP.length) break;
      const roll = rand();
      if (roll < 0.03) {
        for (const t of aliveP) t.hp -= Math.max(1, Math.round(clown.atk * 0.75 * (0.9 + rand() * 0.3)));
      } else if (roll < 0.33) {
        const t = aliveP[Math.floor(rand() * aliveP.length)];
        if (rand() < 0.95) { t.atkDebuff = 0.6; t.atkDebuffTurns = 2; }
      } else {
        const t = aliveP[Math.floor(rand() * aliveP.length)];
        t.hp -= Math.max(1, Math.round(clown.atk * 0.75 * (0.8 + rand() * 0.4)));
      }
      for (const f of party) {
        if (f.hp <= 0) continue;
        if (f.eq.regen) f.hp = Math.min(f.maxHp, f.hp + Math.round(f.maxHp * f.eq.regen));
        f.mp = Math.min(f.maxMp, f.mp + 3);
        if (f.atkDebuffTurns > 0) f.atkDebuffTurns--;
      }
    }
    const win = clown.hp <= 0 && party.some((f) => f.hp > 0);
    if (win) wins++;
    turns += t2;
    const left = party.reduce((a, x) => a + Math.max(0, x.hp), 0);
    hpLeft += left / totalHp;
    dmgTaken += Math.max(0, totalHp - left);
    deaths += party.filter((f) => f.hp <= 0).length;
  }
  return { win: wins / trials, turns: turns / trials, hp: hpLeft / trials, dmg: dmgTaken / trials, deaths: deaths / trials };
}
console.log('--- 悪夢のポップコーンピエロ ---');
for (const stage of [6, 9, 12, 13, 16, 17]) {
  const cs = clownStats(stage);
  const naive = simClown(stage, 'mid', false);
  const prep = simClown(stage, 'mid', true);
  console.log(`S${stage} HP${cs.hp} こうげき${cs.atk} | 中間編成・素朴: 勝率${(naive.win * 100).toFixed(0)}% ${naive.turns.toFixed(1)}T 残HP${(naive.hp * 100).toFixed(0)}% 被ダメ${naive.dmg.toFixed(0)} 戦闘不能${naive.deaths.toFixed(2)}人 | 対処あり: 勝率${(prep.win * 100).toFixed(0)}% ${prep.turns.toFixed(1)}T 残HP${(prep.hp * 100).toFixed(0)}% 被ダメ${prep.dmg.toFixed(0)} 戦闘不能${prep.deaths.toFixed(2)}人`);
}
{
  const cs = clownStats(12);
  const naive = simClown(12, 'user', false);
  const prep = simClown(12, 'user', true);
  console.log(`S12ユーザー相当 HP${cs.hp} こうげき${cs.atk} | 素朴: 勝率${(naive.win * 100).toFixed(0)}% ${naive.turns.toFixed(1)}T 残HP${(naive.hp * 100).toFixed(0)}% 被ダメ${naive.dmg.toFixed(0)} 戦闘不能${naive.deaths.toFixed(2)}人 | 対処あり: 勝率${(prep.win * 100).toFixed(0)}% ${prep.turns.toFixed(1)}T 残HP${(prep.hp * 100).toFixed(0)}% 被ダメ${prep.dmg.toFixed(0)} 戦闘不能${prep.deaths.toFixed(2)}人`);
}
const np = normalParty(12, 60), sp = strongParty(12, 60), up = userParty12();
console.log('S12通常編成:', np.map((f) => `${f.name} HP${f.maxHp} 攻${f.atk}`).join(' / '));
console.log('S12強編成:', sp.map((f) => `${f.name} HP${f.maxHp} 攻${f.atk}`).join(' / '));
console.log('S12ユーザー相当:', up.map((f) => `${f.name} Lv${f.level} HP${f.maxHp} 攻${f.atk}`).join(' / '));
