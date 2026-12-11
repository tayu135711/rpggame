// PvP補助技カバレッジ (2026/12/07 全体バグチェック準備)
// config.ts の全補助技 (回復・バフ・デバフ・蘇生・挑発) が、
// online-room.ts の導出 (pvpSkillTargetMode / addSkill) を通って
// PvPエンジンで実際に発動することを固定する。
// 数値は config の技定義そのままで、ここでは変更しない。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const configSource = fs.readFileSync(path.join(root, 'js', 'config.ts'), 'utf8');
const onlineSource = fs.readFileSync(path.join(root, 'js', 'online-room.ts'), 'utf8');
const pvpSource = fs.readFileSync(path.join(root, 'js', 'pvp-battle.ts'), 'utf8');

/* ---------- config から技台帳を取り出す ---------- */
function extractRecord(source, name) {
  const start = source.indexOf(`const ${name}`);
  assert.ok(start >= 0, `${name} が見つかる`);
  const braceStart = source.indexOf('{', source.indexOf('=', start));
  let depth = 0;
  let i = braceStart;
  let inStr = null;
  for (; i < source.length; i++) {
    const ch = source[i];
    if (inStr) {
      if (ch === '\\') { i++; continue; }
      if (ch === inStr) inStr = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') { inStr = ch; continue; }
    if (ch === '{') depth++;
    if (ch === '}') { depth--; if (depth === 0) break; }
  }
  const literal = source.slice(braceStart, i + 1);
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(transformSync('snippet.ts', `this.value = ${literal};`).code, ctx);
  return ctx.value;
}

const elementSkills = extractRecord(configSource, 'ELEMENT_SKILLS');
const allyProfiles = extractRecord(configSource, 'ALLY_SKILL_PROFILES');
const evolvedProfiles = extractRecord(configSource, 'EVOLVED_SKILL_PROFILES');

/* ---------- online-room.ts の対象モード導出を取り出す ---------- */
function extractFunction(source, name) {
  const start = source.indexOf(`function ${name}`);
  assert.ok(start >= 0, `${name} が見つかる`);
  const braceStart = source.indexOf('{', start);
  let depth = 0;
  let i = braceStart;
  let inStr = null;
  for (; i < source.length; i++) {
    const ch = source[i];
    if (inStr) {
      if (ch === '\\') { i++; continue; }
      if (ch === inStr) inStr = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') { inStr = ch; continue; }
    if (ch === '{') depth++;
    if (ch === '}') { depth--; if (depth === 0) break; }
  }
  const fnText = source.slice(start, i + 1);
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(`${transformSync('fn.ts', fnText).code}\nthis.fn = ${name};`, ctx);
  return ctx.fn;
}
const pvpSkillTargetMode = extractFunction(onlineSource, 'pvpSkillTargetMode');

// addSkill のフィールド対応が online-room.ts に残っていることを固定する
for (const field of ['healPct', 'revivePct', 'atkBuffMult', 'defBuffMult', 'spdBuffMult',
  'critBuffPct', 'buffTurns', 'atkDebuffMult', 'debuffTurns', 'hitRate', 'bindTarget',
  'tauntTurns', 'selfDefBuffMult', 'confuseChance', 'angerChance', 'glareChance',
  'poisonChance', 'cleanseSelf']) {
  assert.ok(onlineSource.includes(field), `addSkill が ${field} を運ぶ`);
}
assert.ok(onlineSource.includes('targetMode: pvpSkillTargetMode(candidate)'),
  'targetMode は pvpSkillTargetMode で導出する');

/* ---------- PvPエンジン ---------- */
const context = {
  ELEMENT_AFFINITY: {
    fire: { nature: 1.5, water: 0.5 },
    water: { fire: 1.5, nature: 0.5 },
    nature: { water: 1.5, fire: 0.5 },
    light: { dark: 1.5 },
    dark: { light: 1.5 },
  },
  ELEMENT_ATK_STAB: 1.25,
  DEFEND_DAMAGE_REDUCTION: 0.5,
  SKILL_ATTACK_POWER_BONUS: 1.3,
};
vm.createContext(context);
vm.runInContext(
  `${transformSync('pvp-battle.ts', pvpSource).code}\nthis.api = { resolvePvpRound, PVP_MAX_ROUNDS };`,
  context,
);
const { resolvePvpRound: resolve, PVP_MAX_ROUNDS } = context.api;
assert.equal(PVP_MAX_ROUNDS, 50, 'ラウンド上限は50のまま');

/* online-room.ts の addSkill と同じ変換 (数値は技定義そのまま) */
function toPvpSkill(def, fighterElement) {
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
  return {
    id: def.name,
    name: def.name,
    element: def.effectElement || fighterElement || 'nature',
    dmgMult: typeof def.dmgMult === 'number' ? def.dmgMult : 1,
    critChance: typeof def.critChance === 'number' ? def.critChance : 0,
    mpCost: def.mpCost || 0,
    role: def.role,
    targetMode: pvpSkillTargetMode(def),
    healPct: num(def.healPct),
    revivePct: num(def.revivePct),
    atkBuffMult: num(def.atkBuffMult),
    defBuffMult: num(def.defBuffMult),
    spdBuffMult: num(def.spdBuffMult),
    critBuffPct: num(def.critBuffPct),
    buffTurns: num(def.buffTurns),
    atkDebuffMult: num(def.atkDebuffMult),
    debuffTurns: num(def.debuffTurns),
    hitRate: num(def.hitRate),
    bindTarget: def.bindTarget ? true : undefined,
    tauntTurns: num(def.tauntTurns),
    selfDefBuffMult: num(def.selfDefBuffMult),
    confuseChance: num(def.confuseChance),
    confuseTurns: num(def.confuseTurns),
    angerChance: num(def.angerChance),
    angerTurns: num(def.angerTurns),
    glareChance: num(def.glareChance),
    glareTurns: num(def.glareTurns),
    poisonChance: num(def.poisonChance),
    poisonTurns: num(def.poisonTurns),
    poisonPct: num(def.poisonPct),
    cleanseSelf: def.cleanseSelf ? true : undefined,
    // 2026/12/11 追加(キャラ強さ調整): 新とくぎ・付随効果 (online-room.ts の addSkill と同じ変換)
    bindTurns: num(def.bindTurns),
    defDebuffMult: num(def.defDebuffMult),
    spdDebuffMult: num(def.spdDebuffMult),
    burnChance: num(def.burnChance),
    burnTurns: num(def.burnTurns),
    burnPct: num(def.burnPct),
    lifestealPct: num(def.lifestealPct),
    cleanse: (def.cleanse === 'target' || def.cleanse === 'all') ? def.cleanse : undefined,
    mpRestore: num(def.mpRestore),
    counterTurns: num(def.counterTurns),
    counterMult: num(def.counterMult),
    coverTurns: num(def.coverTurns),
    coverMult: num(def.coverMult),
    chargeMult: num(def.chargeMult),
    mimic: def.mimic ? true : undefined,
    desperate: def.desperate ? true : undefined,
    nutritionGain: num(def.nutritionGain),
    explosion: def.explosion ? true : undefined,
    selfDamagePct: num(def.selfDamagePct),
  };
}

function fighter(name, overrides = {}) {
  return {
    name, element: 'nature', hp: 100, maxHp: 100, mp: 99, maxMp: 99,
    atk: 10, spd: 10, critChance: 0, skills: [], ...overrides,
  };
}
function state(parentFighters, childFighters) {
  return {
    parent: { name: 'parent', fighters: parentFighters },
    child: { name: 'child', fighters: childFighters },
    round: 1,
  };
}

/* ---------- 補助技の列挙 ---------- */
const SUPPORT_ROLES = ['heal', 'buff', 'debuff', 'revive', 'taunt'];
const supportSkills = [];
for (const [species, def] of Object.entries(allyProfiles)) {
  if (SUPPORT_ROLES.includes(def.role)) supportSkills.push({ species, def });
}
for (const [species, def] of Object.entries(evolvedProfiles)) {
  if (SUPPORT_ROLES.includes(def.role)) supportSkills.push({ species, def });
}
for (const [element, def] of Object.entries(elementSkills)) {
  if (SUPPORT_ROLES.includes(def.role)) supportSkills.push({ species: `属性とくぎ(${element})`, def });
}
assert.ok(supportSkills.length >= 18,
  `補助技を持つ種族・属性が18以上ある (実際: ${supportSkills.length})`);

/* ---------- 各補助技が実際に発動する ---------- */
let verified = 0;
for (const { species, def } of supportSkills) {
  const skill = toPvpSkill(def, 'nature');
  const label = `${species}「${def.name}」(${def.role}/${skill.targetMode})`;

  // 2026/12/11 追加(キャラ強さ調整): 発酵のめぐみは対戦では使えない (対象なしで運び、ボタン無効)
  if (def.nutritionGain) {
    assert.equal(skill.targetMode, 'self', `${label}: 対戦では対象なしになる`);
    verified++;
    continue;
  }

  // 対象モードが役割と食い違わない
  if (def.role === 'heal' || def.role === 'buff') {
    assert.ok(['ally', 'allyAll'].includes(skill.targetMode), `${label}: 味方対象になる`);
  }
  if (def.role === 'revive') {
    assert.ok(['fainted', 'faintedAll'].includes(skill.targetMode), `${label}: たおれた味方対象になる`);
  }
  if (def.role === 'debuff') {
    assert.ok(['enemy', 'enemyAll'].includes(skill.targetMode), `${label}: 敵対象になる`);
  }
  if (def.role === 'taunt') {
    assert.equal(skill.targetMode, 'self', `${label}: 自分対象になる`);
  }

  const caster = fighter(species, { skills: [skill] });
  const hurtAlly = fighter('味方', { hp: 30 });
  const faintedAlly = fighter('たおれた味方', { hp: 0 });
  const dummy = fighter('相手', { hp: 100 });
  const dummy2 = fighter('相手2', { hp: 100 });

  let action;
  if (skill.targetMode === 'ally') action = [{ fighterIdx: 0, type: 'skill', skillId: skill.id, targetIdx: 1 }];
  else if (skill.targetMode === 'fainted') action = [{ fighterIdx: 0, type: 'skill', skillId: skill.id, targetIdx: 1 }];
  else if (skill.targetMode === 'enemy') action = [{ fighterIdx: 0, type: 'skill', skillId: skill.id, targetIdx: 0 }];
  else action = [{ fighterIdx: 0, type: 'skill', skillId: skill.id }];

  const allyIdx = 1;
  const parentTeam = [caster, def.role === 'revive' ? faintedAlly : hurtAlly];
  const childTeam = [dummy, dummy2];
  // 生存者全員ぶんの行動を出す (エンジンの検証を通すため)
  const fullAction = parentTeam
    .map((f, idx) => (f.hp > 0 ? (idx === 0 ? action[0] : { fighterIdx: idx, type: 'defend' }) : null))
    .filter(Boolean);
  const defend = [{ fighterIdx: 0, type: 'defend' }, { fighterIdx: 1, type: 'defend' }];

  // 命中抽選のある技はシードを変えて最大40回まで試す (数値は変えない)
  let ok = false;
  let lastEvents = [];
  for (let seed = 1; seed <= 40 && !ok; seed++) {
    const result = resolve(state(parentTeam, childTeam), fullAction, defend, seed * 7919);
    lastEvents = result.events;
    const ev = result.events;
    const after = result.state;
    switch (def.role) {
      case 'heal': {
        const healEv = ev.find((e) => e.type === 'heal' && e.moveName === skill.name);
        ok = Boolean(healEv) && after.parent.fighters[allyIdx].hp > 30;
        if (ok) {
          const expected = Math.min(100, 30 + Math.max(1, Math.round(100 * def.healPct)));
          assert.equal(after.parent.fighters[allyIdx].hp, expected, `${label}: 回復量が技定義どおり`);
        }
        break;
      }
      case 'buff': {
        const buffEv = ev.find((e) => e.type === 'buff' && e.moveName === skill.name);
        ok = Boolean(buffEv);
        if (ok && def.atkBuffMult) {
          assert.equal(after.parent.fighters[allyIdx].atkBuffMult, def.atkBuffMult, `${label}: 攻撃バフ倍率が技定義どおり`);
        }
        if (ok && def.defBuffMult) {
          assert.equal(after.parent.fighters[allyIdx].defBuffMult, def.defBuffMult, `${label}: 防御バフ倍率が技定義どおり`);
        }
        break;
      }
      case 'debuff': {
        const debuffEv = ev.find((e) => e.type === 'debuff' && e.moveName === skill.name);
        const target = after.child.fighters[0];
        ok = Boolean(debuffEv) || target.bound === true || (target.atkDebuffTurns || 0) > 0;
        break;
      }
      case 'revive': {
        const reviveEv = ev.find((e) => e.type === 'revive' && e.moveName === skill.name);
        ok = Boolean(reviveEv) && after.parent.fighters[allyIdx].hp > 0;
        if (ok) {
          // 2026/12/11 変更(キャラ強さ調整): 蘇生+小回復の複合技は蘇生分に回復分が乗る
          const expectedHp = Math.min(100, Math.max(1, Math.round(100 * def.revivePct)) + Math.round(100 * (def.healPct || 0)));
          assert.equal(after.parent.fighters[allyIdx].hp,
            expectedHp, `${label}: 蘇生HPが技定義どおり`);
        }
        break;
      }
      case 'taunt': {
        const tauntEv = ev.find((e) => e.type === 'buff' && e.stat === 'taunt' && e.moveName === skill.name);
        ok = Boolean(tauntEv) && (after.parent.fighters[0].tauntTurns || 0) > 0;
        break;
      }
      default:
        break;
    }
  }
  assert.ok(ok, `${label}: PvPで発動する (events: ${lastEvents.map((e) => e.type).join(',')})`);
  verified++;
}
assert.equal(verified, supportSkills.length, '全補助技を検証した');

/* ---------- 補助技中心の編成でも膠着しない ---------- */
function pickSupport(name) {
  const found = supportSkills.find((s) => s.def.name === name);
  assert.ok(found, `${name} が台帳にある`);
  return toPvpSkill(found.def, 'nature');
}
function buildTeam() {
  return [
    fighter('回復役', { hp: 120, maxHp: 120, atk: 8, skills: [pickSupport('いやしのしずく')] }),
    fighter('蘇生役', { hp: 110, maxHp: 110, atk: 9, skills: [pickSupport('せいなるひかり')] }),
    fighter('攻撃役', { hp: 130, maxHp: 130, atk: 16, skills: [] }),
  ];
}
function policy(team, opponent) {
  const actions = [];
  const targetIdx = opponent.fighters.findIndex((x) => x.hp > 0);
  team.fighters.forEach((f, idx) => {
    if (f.hp <= 0) return;
    const skill = f.skills[0];
    const faintedIdx = team.fighters.findIndex((x) => x.hp <= 0);
    const hurtIdx = team.fighters.findIndex((x) => x.hp > 0 && x.hp < x.maxHp * 0.6);
    if (skill && skill.role === 'revive' && faintedIdx >= 0 && f.mp >= skill.mpCost) {
      actions.push({ fighterIdx: idx, type: 'skill', skillId: skill.id });
    } else if (skill && skill.role === 'heal' && hurtIdx >= 0 && f.mp >= skill.mpCost) {
      actions.push({ fighterIdx: idx, type: 'skill', skillId: skill.id });
    } else {
      actions.push({ fighterIdx: idx, type: 'attack', targetIdx: Math.max(0, targetIdx) });
    }
  });
  return actions;
}
for (const seed of [11, 222, 3333]) {
  let current = state(buildTeam(), buildTeam());
  let result = null;
  for (let round = 0; round < PVP_MAX_ROUNDS + 5; round++) {
    result = resolve(current, policy(current.parent, current.child), policy(current.child, current.parent), seed + round * 131);
    current = result.state;
    if (current.winner) break;
  }
  assert.ok(current.winner, `補助技中心の編成でも決着する (seed ${seed})`);
  assert.ok(current.round <= PVP_MAX_ROUNDS + 1, `ラウンド上限内で決着する (seed ${seed}, round ${current.round})`);
}

console.log(`PvP support coverage tests passed (${supportSkills.length} support skills verified)`);
