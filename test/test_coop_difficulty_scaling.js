/**
 * test/test_coop_difficulty_scaling.js — 協力ボスの人数連動の回帰チェック (2026/12/10)
 * 仕様(ユーザー決定・友人の意見を採用):
 * - 1人でも2人でも、ギミック対処をすればクリアできる水準にする。
 * - 既存方針「正面では勝てない水準・ギミック対処で勝てる」は維持する。
 * - ボスの体力・攻撃力・大技の圧・しもべ回復・荒ぶり開始ターンは味方の総数
 *   (主人公+パーティ+ボット)に連動する。4体(1人パーティ戦)が基準。
 * 数値の根拠は scripts/sim-coop-difficulty.mjs のシミュレーション
 * (難易度×人数×対処/正面、50シードでパーティ戦は対処44〜50/50・正面0/50)。
 * 実行方法: node test/test_coop_difficulty_scaling.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const coopSrc = fs.readFileSync(path.join(root, 'js', 'coop-battle.ts'), 'utf8');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// --- 静的チェック ---
check('coopScalingFactors が定義されている', /function coopScalingFactors\(/.test(coopSrc));
check('体力倍率: 4体以上は (n/4)^0.85', /Math\.pow\(ratio, 0\.85\)/.test(coopSrc));
check('体力倍率: 4体未満は (n/4)^0\.8', /Math\.pow\(ratio, 0\.8\)/.test(coopSrc));
check('攻撃力倍率: 4体以上は 1+0.12*log2', /1 \+ 0\.12 \* Math\.log2\(ratio\)/.test(coopSrc));
check('攻撃力倍率: 4体未満は 0.48+0.11n', /0\.48 \+ 0\.11 \* n/.test(coopSrc));
check('大技倍率: 人数連動(上限5.5)', /Math\.min\(5\.5, 3\.8 \* \(1 \+ 0\.2/.test(coopSrc));
check('シールド初期値20%', /Math\.round\(maxHp \* 0\.2\)/.test(coopSrc));
check('しもべ生存中の被ダメージ0.35倍', /Math\.round\(dmg \* 0\.35\)/.test(coopSrc));
check('弱点以外のシールドダメージ減衰(技0.35/通常0.1)', /isSkill \? 0\.35 : 0\.1/.test(coopSrc));
check('シールド中回復3.5%/ターン', /bossMaxHp \* 0\.035/.test(coopSrc));
check('しもべ回復に上限(最大2.5%/ターン)', /0\.01 \* Math\.min\(2\.5/.test(coopSrc));
check('しもべ召喚は turn%4===2(大技のためと重ならない)', /state\.turn % 4 === 2/.test(coopSrc));
check('シールド中の大技は1.2倍', /state\.shield > 0 \? 1\.2 : 1/.test(coopSrc));
check('荒ぶり開始ターンは少人数ほど遅い', /34 \+ Math\.max\(0, 12 - state\.fighters\.length\)/.test(coopSrc));
check('むずかしい: HP5000/攻撃46', /key: 'hard'[^}]*hp: 5000, atk: 46/.test(coopSrc));
check('最強: HP5200', /key: 'strongest'[^}]*hp: 5200/.test(coopSrc));

// --- 実関数の挙動チェック(シミュレーションと同じ抽出方式) ---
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
// 2026/12/16 追随: かばう反撃を攻撃行動ごとに1回にするため
// coopDamageToFighter がモジュール側の連番 coopCoverCounterSeq を使う。
// 関数だけ抜き出すと宣言が無く ReferenceError になるため、宣言行も実物から取る。
const coopCounterSeqDecl = coopSrc.split('\n').find((l) => l.startsWith('let coopCoverCounterSeq'));
if (!coopCounterSeqDecl) throw new Error('not found: let coopCoverCounterSeq');
const fns = [
  'function coopBossDef(', 'function coopFighterActive(', 'function coopScalingFactors(', 'function coopInitialState(',
  'function coopDamageToBoss(', 'function coopDamageToFighter(', 'function coopResolveMinionTarget(', 'function coopResolveTurn(',
  // 2026/12/16 追随(loop15): coopApplySkill が付与時点のバフ控えを
  // coopBuffStatesSnapshot でイベントへ載せるようになったため、実物を一緒に抽出する。
  'function coopBuffStatesSnapshot(', 'function coopApplySkill(', 'function coopBossAction(',
  'function coopMinionDefMult(', 'function coopApplyBossDebuffs(', 'function coopApplyBossStatuses(', 'function coopResolveSkill(',
  'function coopSanitizeSkill(', 'function coopSkillSnapshot(', 'function coopAlive(', 'function coopClampNum(', 'function coopBuffStatesSnapshot(',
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
  vm.runInContext(transformSync('x.ts', `${bossesBlock}\n${elementsBlock}\n${elementNamesBlock}\n${coopCounterSeqDecl}\n${fns}\nthis.api = { coopInitialState, coopResolveTurn, coopBossDef, coopScalingFactors };`).code, sb);
  sb.Math = Object.create(Math);
  sb.Math.random = rng;
  return sb;
}

const sb = makeSandbox(42);
const api = sb.api;

// coopScalingFactors の値
const f4 = api.coopScalingFactors(4);
check('4体: 体力倍率1', Math.abs(f4.hpFactor - 1) < 1e-9, JSON.stringify(f4));
check('4体: 攻撃力倍率1', Math.abs(f4.atkFactor - 1) < 1e-9);
check('4体: 大技倍率3.8', Math.abs(f4.bigAttackMult - 3.8) < 1e-9);
const f16 = api.coopScalingFactors(16);
check('16体: 体力倍率約3.25', Math.abs(f16.hpFactor - 3.249) < 0.01, String(f16.hpFactor));
check('16体: 攻撃力倍率1.24', Math.abs(f16.atkFactor - 1.24) < 1e-9);
check('16体: 大技倍率5.32', Math.abs(f16.bigAttackMult - 5.32) < 1e-9);
const f2 = api.coopScalingFactors(2);
check('2体: 体力倍率約0.574', Math.abs(f2.hpFactor - 0.5743) < 0.001, String(f2.hpFactor));
check('2体: 攻撃力倍率0.70', Math.abs(f2.atkFactor - 0.70) < 1e-9);
const f1 = api.coopScalingFactors(1);
check('1体: 体力倍率約0.33', Math.abs(f1.hpFactor - 0.3299) < 0.001, String(f1.hpFactor));
check('1体: 攻撃力倍率0.59', Math.abs(f1.atkFactor - 0.59) < 1e-9);

// coopInitialState の人数連動(むずかしい)
function dummyFighters(n) {
  return Array.from({ length: n }, (_, i) => ({
    owner: 'P1', name: `f${i}`, typeName: 'attacker', element: 'fire',
    level: 65, hp: 460, maxHp: 460, atk: 82, mp: 50, maxMp: 50, speed: 24,
    skill: { name: 'とくぎ', role: 'attack', dmgMult: 1.4, mpCost: 10, effectElement: 'fire' },
  }));
}
const hard4 = api.coopInitialState('hard', dummyFighters(4));
check('むずかしい4体: HP5000', hard4.bossMaxHp === 5000, String(hard4.bossMaxHp));
check('むずかしい4体: 攻撃46', hard4.bossAtk === 46, String(hard4.bossAtk));
check('むずかしい4体: シールド1000(20%)', hard4.shield === 1000, String(hard4.shield));
const hard16 = api.coopInitialState('hard', dummyFighters(16));
check('むずかしい16体: HP16245', hard16.bossMaxHp === 16245, String(hard16.bossMaxHp));
check('むずかしい16体: 攻撃57', hard16.bossAtk === 57, String(hard16.bossAtk));
const hard2 = api.coopInitialState('hard', dummyFighters(2));
check('むずかしい2体: HP2872', hard2.bossMaxHp === 2872, String(hard2.bossMaxHp));
check('むずかしい2体: 攻撃32', hard2.bossAtk === 32, String(hard2.bossAtk));

// ボット込みの人数連動(PR #161のボットも fighters に入るため味方総数に数える)
function botFighters(n) {
  return Array.from({ length: n }, (_, i) => ({
    owner: 'bot:mine', name: `bot${i}`, typeName: 'attacker', element: 'fire',
    level: 65, hp: 460, maxHp: 460, atk: 82, mp: 50, maxMp: 50, speed: 24,
    isBot: true, botName: 'テストボット',
    skill: { name: 'とくぎ', role: 'attack', dmgMult: 1.4, mpCost: 10, effectElement: 'fire' },
  }));
}
const hardWithBots = api.coopInitialState('hard', [...dummyFighters(4), ...botFighters(4)]);
check('ボット込み8体: HP9013(8体連動)', hardWithBots.bossMaxHp === 9013, String(hardWithBots.bossMaxHp));
check('ボット込み8体: 攻撃52(8体連動)', hardWithBots.bossAtk === 52, String(hardWithBots.bossAtk));
check('ボット込み8体: シールド1803(20%)', hardWithBots.shield === 1803, String(hardWithBots.shield));
check('ボット込み8体: fightersにボットが残る', hardWithBots.fighters.filter((f) => f.isBot).length === 4);
const f8 = api.coopScalingFactors(8);
check('8体: 大技倍率4.56', Math.abs(f8.bigAttackMult - 4.56) < 1e-9, String(f8.bigAttackMult));
const hardBotsOnly16 = api.coopInitialState('hard', [...dummyFighters(4), ...botFighters(12)]);
check('ボット込み16体: HP16245(16体連動)', hardBotsOnly16.bossMaxHp === 16245, String(hardBotsOnly16.bossMaxHp));

// しもべ回復の上限(ふつう・16体・しもべ6体 → 2.5%/ターン)
{
  const state = api.coopInitialState('normal', dummyFighters(16));
  state.minions = Array.from({ length: 6 }, () => ({ hp: 100, maxHp: 100, atk: 10 }));
  state.bossHp = Math.round(state.bossMaxHp * 0.5);
  const before = state.bossHp;
  const cmds = {};
  state.fighters.forEach((f, i) => { cmds[i] = { action: 'guard' }; });
  api.coopResolveTurn(state, cmds);
  const heal = state.bossHp - before;
  const expected = Math.round(state.bossMaxHp * 0.025);
  check('しもべ回復は最大2.5%/ターンで頭打ち', heal === expected, `heal=${heal} expected=${expected}`);
}

// --- シミュレーション要約(対処勝ち・正面負け) ---
// パーティモデルと戦略は scripts/sim-coop-difficulty.mjs と同じ前提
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
    const roles = ['attacker', 'healer', 'buffer', 'reviver'];
    for (let p = 0; p < players; p++) fighters.push(makeFighter(model, roles[p % 4], ELEMENTS[p % 5], `P${p + 1}`, 0));
  } else {
    for (let p = 0; p < players; p++) {
      fighters.push(makeFighter(model, 'attacker', ELEMENTS[p % 5], `P${p + 1}`, 0));
      fighters.push(makeFighter(model, 'healer', 'water', `P${p + 1}`, 1));
      fighters.push(makeFighter(model, 'buffer', 'nature', `P${p + 1}`, 2));
      fighters.push(makeFighter(model, 'reviver', 'light', `P${p + 1}`, 3));
    }
  }
  return fighters;
}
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
    if (f.role === 'healer' && lowestAlly && lowestAlly.hp / lowestAlly.maxHp < 0.55 && skillReady) { cmds[i] = { action: 'skill' }; return; }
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
function runBattle(bossKey, players, format, strategy, seed) {
  const sandbox = makeSandbox(seed);
  const state = sandbox.api.coopInitialState(bossKey, makeParty(bossKey, players, format));
  const choose = strategy === 'counter' ? commandsCounter : commandsFrontal;
  let turns = 0;
  while (!state.finished && turns < 120) {
    sandbox.api.coopResolveTurn(state, choose(state));
    turns++;
  }
  return state.victory;
}
function winCount(bossKey, players, format, strategy, seeds) {
  let wins = 0;
  for (let s = 0; s < seeds; s++) {
    if (runBattle(bossKey, players, format, strategy, 1000 + s * 7919 + players * 131)) wins++;
  }
  return wins;
}

const SEEDS = 20;
const cells = [
  // [bossKey, players, format, counterMin, frontalMax]
  // 50シード実測: パーティ戦は対処44〜50/50・正面0/50、1体戦2人・4人は対処41〜50/50・正面0〜3/50
  ['easy', 1, 'party', 20, 0],
  ['normal', 1, 'party', 20, 0],
  ['normal', 2, 'party', 20, 0],
  ['hard', 1, 'party', 16, 1],
  ['hard', 2, 'party', 16, 1],
  ['hard', 4, 'party', 20, 0],
  ['strongest', 2, 'party', 20, 0],
  ['strongest', 4, 'party', 19, 0],
  ['normal', 2, 'single', 20, 0],
  ['hard', 2, 'single', 14, 2],
  ['strongest', 4, 'single', 20, 0],
];
for (const [bossKey, players, format, counterMin, frontalMax] of cells) {
  const cw = winCount(bossKey, players, format, 'counter', SEEDS);
  const fw = winCount(bossKey, players, format, 'frontal', SEEDS);
  check(`${bossKey} ${players}人 ${format}: 対処で勝てる(${cw}/${SEEDS} >= ${counterMin})`, cw >= counterMin);
  check(`${bossKey} ${players}人 ${format}: 正面では勝てない(${fw}/${SEEDS} <= ${frontalMax})`, fw <= frontalMax);
}

console.log(failed ? `\n${failed}件失敗` : '\n全件合格');
process.exit(failed ? 1 : 0);
