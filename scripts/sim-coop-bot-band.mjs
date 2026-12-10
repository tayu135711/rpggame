// scripts/sim-coop-bot-band.mjs
// 協力ボスのボットレベル帯の根拠シミュレーション(2026/12/10 追加)。
// 自分 Lv合計86(平均Lv22×4体)+ボット編成(Lv合計を変える)で、
// 帯外の強いボットが「正面では勝てない」水準を壊すか、帯内では保てるかを測る。
// 実行: node scripts/sim-coop-bot-band.mjs [seed数]
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { transformSync } from 'rolldown/experimental';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const coopSrc = fs.readFileSync(path.join(root, 'js', 'coop-battle.ts'), 'utf8');

function extractFunction(text, signature) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) throw new Error(`not found: ${signature}`);
  let end = start;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i] === '}') { end = i; break; }
  }
  return lines.slice(start, end + 1).join('\n');
}
function extractBlock(text, startMarker, endMarker) {
  const start = text.indexOf(startMarker);
  if (start < 0) throw new Error(`not found: ${startMarker}`);
  const end = text.indexOf(endMarker, start);
  if (end < 0) throw new Error(`end not found: ${endMarker}`);
  return text.slice(start, end + endMarker.length);
}

const bossesBlock = extractBlock(coopSrc, 'const COOP_BOSSES', '];');
const elementsBlock = extractBlock(coopSrc, 'const COOP_ELEMENTS', '];');
const elementNamesBlock = extractBlock(coopSrc, 'const COOP_ELEMENT_NAMES', '};');
const fns = [
  'function coopBossDef(', 'function coopFighterActive(', 'function coopScalingFactors(', 'function coopInitialState(',
  'function coopDamageToBoss(', 'function coopDamageToFighter(', 'function coopResolveTurn(',
  'function coopApplySkill(', 'function coopBossAction(',
].map((s) => extractFunction(coopSrc, s)).join('\n');

function makeSandbox(seed) {
  let s = seed >>> 0;
  const rng = () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const sb = {
    console,
    buildCoopPudding: () => null, buildCoopSushiChef: () => null,
    buildCoopFridgeGod: () => null, buildCoopMoldEmperor: () => null,
  };
  sb.window = sb;
  vm.createContext(sb);
  vm.runInContext(transformSync('x.ts', `${bossesBlock}\n${elementsBlock}\n${elementNamesBlock}\n${fns}\nthis.api = { coopInitialState, coopResolveTurn, coopBossDef };`).code, sb);
  sb.Math = Object.create(Math);
  sb.Math.random = rng;
  return sb;
}

// レベル→ステータス(sim-coop-difficulty.mjs の PARTY_MODEL と同じ直線)
function modelFor(level) {
  return { level, hp: Math.round(135 + 5 * level), atk: Math.round(17 + level), maxMp: Math.round(24 + 0.4 * level) };
}
const ELEMENTS = ['fire', 'water', 'nature', 'dark', 'light'];
function makeFighter(model, role, element, owner, idx) {
  const skills = {
    attacker: { name: 'とくぎこうげき', role: 'attack', dmgMult: 1.4, mpCost: 10, effectElement: element },
    healer:   { name: 'いやしのしずく', role: 'heal', healPct: 0.32, mpCost: 9, effectElement: 'water', target: 'all' },
    buffer:   { name: 'みどりのまもり', role: 'buff', defBuffMult: 0.7, buffTurns: 3, mpCost: 9, effectElement: 'nature', target: 'all' },
    reviver:  { name: 'せいなるひかり', role: 'revive', revivePct: 0.55, reviveAll: true, mpCost: 13, effectElement: 'light' },
  };
  return {
    owner, name: `${owner}-${role}${idx}`, typeName: role, element,
    level: model.level, hp: model.hp, maxHp: model.hp, atk: model.atk,
    mp: model.maxMp, maxMp: model.maxMp, speed: 24, skill: skills[role], role,
  };
}
function makePartyOf(level, owner, off) {
  const m = modelFor(level);
  return [
    makeFighter(m, 'attacker', ELEMENTS[off % 5], owner, 0),
    makeFighter(m, 'healer', 'water', owner, 1),
    makeFighter(m, 'buffer', 'nature', owner, 2),
    makeFighter(m, 'reviver', 'light', owner, 3),
  ];
}

// 戦略は sim-coop-difficulty.mjs と同じ(対処/正面)
function commandsCounter(state) {
  const cmds = {};
  const alive = state.fighters.filter((f) => f.hp > 0 && !f.retired);
  const minionsAlive = state.minions.some((m) => m.hp > 0);
  const bigAttackNow = state.chargeTurns === 0;
  const anyDown = state.fighters.some((f) => f.hp <= 0 && !f.retired);
  const lowestAlly = alive.reduce((m, f) => (f.hp / f.maxHp < (m ? m.hp / m.maxHp : 2) ? f : m), null);
  state.fighters.forEach((f, i) => {
    if (f.hp <= 0 || f.retired) return;
    const skillReady = f.skill && f.mp >= (f.skill.mpCost || 0);
    if (f.role === 'reviver' && anyDown && skillReady) { cmds[i] = { action: 'skill' }; return; }
    if (bigAttackNow) {
      const bigDmg = state.bossAtk * 3.8;
      if (f.role === 'healer' && lowestAlly && lowestAlly.hp / lowestAlly.maxHp < 0.3 && skillReady) { cmds[i] = { action: 'skill' }; return; }
      if (f.hp < bigDmg * 1.1 || f.hp / f.maxHp < 0.45) { cmds[i] = { action: 'guard' }; return; }
    }
    if (f.role === 'healer') {
      if (lowestAlly && lowestAlly.hp / lowestAlly.maxHp < 0.55 && skillReady) { cmds[i] = { action: 'skill' }; return; }
    }
    if (f.role === 'buffer') {
      const buffActive = alive.some((a) => (a.defBuffTurns || 0) > 0);
      if (!buffActive && skillReady) { cmds[i] = { action: 'skill' }; return; }
    }
    if (state.focusIdx === i && f.hp / f.maxHp < 0.5) { cmds[i] = { action: 'guard' }; return; }
    if (minionsAlive) {
      const mi = state.minions.findIndex((m) => m.hp > 0);
      cmds[i] = skillReady && f.role === 'attacker' ? { action: 'skill', target: `minion${mi}` } : { action: 'attack', target: `minion${mi}` };
      return;
    }
    if (state.shield > 0) {
      if (f.role === 'healer' && lowestAlly && lowestAlly.hp / lowestAlly.maxHp < 0.5 && skillReady) { cmds[i] = { action: 'skill' }; return; }
      if (skillReady && (f.role === 'attacker' || f.role === 'buffer')) { cmds[i] = { action: 'skill', target: 'boss' }; return; }
      cmds[i] = { action: 'attack', target: 'boss' };
      return;
    }
    if (f.role === 'attacker' && skillReady) cmds[i] = { action: 'skill', target: 'boss' };
    else cmds[i] = { action: 'attack', target: 'boss' };
  });
  return cmds;
}
function commandsFrontal(state) {
  const cmds = {};
  const alive = state.fighters.filter((f) => f.hp > 0 && !f.retired);
  const lowestAlly = alive.reduce((m, f) => (f.hp / f.maxHp < (m ? m.hp / m.maxHp : 2) ? f : m), null);
  state.fighters.forEach((f, i) => {
    if (f.hp <= 0 || f.retired) return;
    const skillReady = f.skill && f.mp >= (f.skill.mpCost || 0);
    if (f.role === 'healer' && lowestAlly && lowestAlly.hp / lowestAlly.maxHp < 0.3 && skillReady) { cmds[i] = { action: 'skill' }; return; }
    if (f.role === 'attacker' && skillReady) cmds[i] = { action: 'skill', target: 'boss' };
    else cmds[i] = { action: 'attack', target: 'boss' };
  });
  return cmds;
}

function runBattle(bossKey, botLevel, botCount, strategy, seed) {
  const sb = makeSandbox(seed);
  const fighters = makePartyOf(22, 'P1', 0); // 自分 Lv合計88(平均22×4)
  for (let b = 0; b < botCount; b++) fighters.push(...makePartyOf(botLevel, `BOT${b + 1}`, b + 1));
  const state = sb.api.coopInitialState(bossKey, fighters);
  const choose = strategy === 'counter' ? commandsCounter : commandsFrontal;
  let turns = 0;
  while (!state.finished && turns < 120) {
    sb.api.coopResolveTurn(state, choose(state));
    turns++;
  }
  return { victory: state.victory, turns: state.turn - 1, bossHpLeft: state.bossHp, bossMaxHp: state.bossMaxHp };
}

const seeds = Number(process.argv[2] || 50);
console.log(`自分 Lv合計88(平均Lv22×4体) / seeds=${seeds}`);
for (const bossKey of ['easy', 'normal']) {
  console.log(`\n=== ボス: ${bossKey} ===`);
  for (const botLevel of [22, 30, 43, 65, 90]) {
    const botTotal = botLevel * 4;
    const ratio = (botTotal / 88).toFixed(2);
    for (const botCount of [1, 3]) {
      for (const strategy of ['counter', 'frontal']) {
        let wins = 0, turnSum = 0, hpLeftSum = 0;
        for (let s = 0; s < seeds; s++) {
          const r = runBattle(bossKey, botLevel, botCount, strategy, 1000 + s * 7919 + botLevel * 131 + botCount * 17);
          if (r.victory) { wins++; turnSum += r.turns; } else hpLeftSum += r.bossHpLeft / r.bossMaxHp;
        }
        const label = `ボットLv合計${botTotal}(自分比${ratio})×${botCount} ${strategy === 'counter' ? '対処' : '正面'}`;
        console.log(`${label}: 勝率 ${wins}/${seeds}${wins ? ` 平均${(turnSum / wins).toFixed(1)}ターン` : ''}${wins < seeds ? ` 敗北時ボス残HP平均${((hpLeftSum / (seeds - wins)) * 100).toFixed(0)}%` : ''}`);
      }
    }
  }
}
