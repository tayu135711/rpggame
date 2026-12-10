// scripts/sim-coop-difficulty.mjs
// 協力ボスの難易度シミュレーション(2026/12/10 追加)。
// js/coop-battle.ts の実関数(coopInitialState / coopResolveTurn)を抽出して動かし、
// 難易度×人数×戦略(対処/正面)ごとの勝敗とターン数を測る。
// 実行: node scripts/sim-coop-difficulty.mjs [seed数]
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
  const rng = () => { // mulberry32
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

// ---- パーティモデル ----
// 難易度ごとの想定到達度: かんたん=ステージ6相当(Lv25)、ふつう=ステージ10相当(Lv45)、
// むずかしい=ステージ14相当(Lv65)、最強=クリア後(Lv85)。
// 数値は calcRecruitStats(基礎HP150想定)+レベル成長(HP+4/atk+1.5)×帯装備の概算。
const PARTY_MODEL = {
  easy:      { level: 25, hp: 260, atk: 42, maxMp: 34 },
  normal:    { level: 45, hp: 360, atk: 62, maxMp: 42 },
  hard:      { level: 65, hp: 460, atk: 82, maxMp: 50 },
  strongest: { level: 85, hp: 560, atk: 102, maxMp: 58 },
};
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

function makeParty(bossKey, players, format) {
  const model = PARTY_MODEL[bossKey];
  const fighters = [];
  if (format === 'single') {
    // 1体戦: 各プレイヤーが1体ずつ。役割はプレイヤー順に回す
    const roles = ['attacker', 'healer', 'buffer', 'reviver'];
    for (let p = 0; p < players; p++) {
      fighters.push(makeFighter(model, roles[p % 4], ELEMENTS[p % 5], `P${p + 1}`, 0));
    }
  } else {
    for (let p = 0; p < players; p++) {
      const off = p % 5;
      fighters.push(makeFighter(model, 'attacker', ELEMENTS[off], `P${p + 1}`, 0));
      fighters.push(makeFighter(model, 'healer', 'water', `P${p + 1}`, 1));
      fighters.push(makeFighter(model, 'buffer', 'nature', `P${p + 1}`, 2));
      fighters.push(makeFighter(model, 'reviver', 'light', `P${p + 1}`, 3));
    }
  }
  return fighters;
}

// ---- 戦略 ----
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
      // 大技は、受けると危ない味方だけぼうぎょで受ける。回復役は誰かが3割未満なら回復を優先
      const bigDmg = state.bossAtk * 3.8;
      if (f.role === 'healer' && lowestAlly && lowestAlly.hp / lowestAlly.maxHp < 0.3 && skillReady) { cmds[i] = { action: 'skill' }; return; }
      if (f.hp < bigDmg * 1.1 || f.hp / f.maxHp < 0.45) { cmds[i] = { action: 'guard' }; return; }
      // 余裕のある味方は攻撃を続ける(下の通常判断へ)
    }
    if (f.role === 'healer') {
      if (lowestAlly && lowestAlly.hp / lowestAlly.maxHp < 0.55 && skillReady) { cmds[i] = { action: 'skill' }; return; }
    }
    if (f.role === 'buffer') {
      const buffActive = alive.some((a) => (a.defBuffTurns || 0) > 0);
      if (!buffActive && skillReady) { cmds[i] = { action: 'skill' }; return; }
    }
    // 指名されている味方は、HPが半分未満ならぼうぎょ
    if (state.focusIdx === i && f.hp / f.maxHp < 0.5) { cmds[i] = { action: 'guard' }; return; }
    // しもべ優先
    if (minionsAlive) {
      const mi = state.minions.findIndex((m) => m.hp > 0);
      cmds[i] = skillReady && f.role === 'attacker' ? { action: 'skill', target: `minion${mi}` } : { action: 'attack', target: `minion${mi}` };
      return;
    }
    // シールド中は全員技で割る(弱点属性が一番効く)。回復役は回復が要るときだけ回復
    if (state.shield > 0) {
      if (f.role === 'healer' && lowestAlly && lowestAlly.hp / lowestAlly.maxHp < 0.5 && skillReady) { cmds[i] = { action: 'skill' }; return; }
      if (skillReady && (f.role === 'attacker' || f.role === 'buffer')) { cmds[i] = { action: 'skill', target: 'boss' }; return; }
      cmds[i] = { action: 'attack', target: 'boss' };
      return;
    }
    // 通常: 攻撃役はMPがあれば技、他は通常攻撃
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

function runBattle(bossKey, players, format, strategy, seed, soloHealer = false) {
  const sb = makeSandbox(seed);
  const fighters = makeParty(bossKey, players, format);
  if (soloHealer && fighters.length === 1) {
    // 1体戦1人で回復役を連れた場合の確認用(回復で粘る編成)
    const f = fighters[0];
    f.role = 'healer';
    f.skill = { name: 'いやしのしずく', role: 'heal', healPct: 0.32, mpCost: 9, effectElement: 'water', target: 'all' };
  }
  const state = sb.api.coopInitialState(bossKey, fighters);
  const choose = strategy === 'counter' ? commandsCounter : commandsFrontal;
  let turns = 0;
  while (!state.finished && turns < 120) {
    sb.api.coopResolveTurn(state, choose(state));
    turns++;
  }
  return { victory: state.victory, turns: state.turn - 1, bossHpLeft: state.bossHp, bossMaxHp: state.bossMaxHp, bossAtk: state.bossAtk };
}

const seeds = Number(process.argv[2] || 30);
const difficulties = ['easy', 'normal', 'hard', 'strongest'];
console.log(`seeds=${seeds}`);
for (const format of ['party', 'single']) {
  console.log(`\n=== 形式: ${format === 'party' ? 'パーティ戦' : '1体戦'} ===`);
  for (const bossKey of difficulties) {
    for (const players of [1, 2, 4]) {
      for (const strategy of ['counter', 'frontal']) {
        let wins = 0, turnSum = 0, hpLeftSum = 0;
        for (let s = 0; s < seeds; s++) {
          const r = runBattle(bossKey, players, format, strategy, 1000 + s * 7919 + players * 131);
          if (r.victory) { wins++; turnSum += r.turns; } else hpLeftSum += r.bossHpLeft / r.bossMaxHp;
        }
        const label = `${bossKey.padEnd(9)} ${players}人 ${strategy === 'counter' ? '対処' : '正面'}`;
        console.log(`${label}: 勝率 ${wins}/${seeds}${wins ? ` 平均${(turnSum / wins).toFixed(1)}ターン` : ''}${wins < seeds ? ` 敗北時ボス残HP平均${((hpLeftSum / (seeds - wins)) * 100).toFixed(0)}%` : ''}`);
      }
    }
  }
  if (format === 'single') {
    // 1体戦1人は回復役を連れた場合も確認する(攻撃役だけでは回復が無く粘れない)
    for (const bossKey of difficulties) {
      let wins = 0, turnSum = 0;
      for (let s = 0; s < seeds; s++) {
        const r = runBattle(bossKey, 1, 'single', 'counter', 1000 + s * 7919 + 131, true);
        if (r.victory) { wins++; turnSum += r.turns; }
      }
      console.log(`${bossKey.padEnd(9)} 1人 対処(回復役): 勝率 ${wins}/${seeds}${wins ? ` 平均${(turnSum / wins).toFixed(1)}ターン` : ''}`);
    }
  }
}
