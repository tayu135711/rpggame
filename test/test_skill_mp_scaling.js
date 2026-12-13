/**
 * test/test_skill_mp_scaling.js — とくぎ消費MPのレベル帯スケーリング (2026/12/13)
 *
 * ユーザー指示: レベルが上がるごとに、とくぎの消費MPも増やしてよい。
 * 10レベルを1帯とし、帯ごとに基礎コストへ +20% (上限 ×3.0)。
 * Lv1〜10 は従来どおり。表示と判定は同じ定義 (config.ts) から作る。
 *
 * 確認すること:
 * 1) 帯ごとの倍率・消費量 (代表コスト 7/9/12/14)
 * 2) 最大MPとのバランス (使用回数の目安が序盤〜後半で崩れない)
 * 3) getFighterSkillInfo / getFighterSecondSkillInfo が反映済みの値を返し、
 *    元の技定義 (基礎コスト) を書き換えない
 * 4) 協力の表示用Fighter (スナップショット技) は二重に掛けない
 * 5) 必殺技の消費・進化習得案内も同じ定義を通る (静的確認)
 *
 * 実行方法: node test/test_skill_mp_scaling.js
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { transformSync } = require('rolldown/experimental');

const ROOT = path.join(__dirname, '..');
let passed = 0;
function check(label, fn) {
  fn();
  passed++;
  console.log(`  [PASS] ${label}`);
}

function stripTypes(relFile) {
  const filename = path.join(ROOT, relFile);
  const result = transformSync(filename, fs.readFileSync(filename, 'utf8'));
  if (result.errors.length > 0) throw new Error(`${relFile} の型除去に失敗`);
  return result.code;
}
function extractFunction(text, signature) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) throw new Error(`${signature} が見つからない`);
  let bodyStart = -1;
  for (let i = start; i < Math.min(lines.length, start + 6); i++) {
    if (/\)\s*(:[^{]+)?\{\s*$/.test(lines[i])) { bodyStart = i; break; }
  }
  if (bodyStart < 0) throw new Error(`${signature} の本体が見つからない`);
  let depth = 0;
  let end = bodyStart;
  for (let i = bodyStart; i < lines.length; i++) {
    for (const ch of lines[i]) {
      if (ch === '{') depth++;
      if (ch === '}') depth--;
    }
    end = i;
    if (depth <= 0) break;
  }
  return lines.slice(start, end + 1).join('\n');
}

const configSrc = stripTypes('js/config.ts');
const commandsSrc = stripTypes('js/battle-commands.ts');

const ctx = { window: {}, console };
vm.createContext(ctx);
const configCode = [
  'const SKILL_MP_MAX = 30;',
  'const SKILL_MP_PER_LEVEL = 1.5;',
  extractFunction(configSrc, 'function calcMaxMp'),
  // 定数はソースからそのまま取る (値の変更にテストが追随しないよう下で固定もする)
  configSrc.match(/const SKILL_MP_COST_BAND_STEP = [^;]+;/)[0],
  configSrc.match(/const SKILL_MP_COST_MAX_MULT\s*= [^;]+;/)[0],
  extractFunction(configSrc, 'function skillMpCostMultForLevel'),
  extractFunction(configSrc, 'function skillMpCostForLevel'),
  extractFunction(configSrc, 'function withSkillMpCostForLevel'),
].join('\n');
vm.runInContext(`${configCode}
window.calcMaxMp = calcMaxMp;
window.skillMpCostMultForLevel = skillMpCostMultForLevel;
window.skillMpCostForLevel = skillMpCostForLevel;
window.withSkillMpCostForLevel = withSkillMpCostForLevel;
window.ELEMENT_SKILLS = { fire: { role: 'attack', name: 'だいばくはつ', mpCost: 12, desc: '' },
  water: { role: 'heal', name: 'いやしのしずく', mpCost: 9, desc: '' } };
window.ALLY_SKILL_PROFILES = { '毒きのこ': { role: 'buff', name: '毒きのこの加護', mpCost: 11, desc: '' } };
globalThis.__out = { calcMaxMp, skillMpCostMultForLevel, skillMpCostForLevel, withSkillMpCostForLevel };`, ctx);
const { calcMaxMp, skillMpCostMultForLevel, skillMpCostForLevel, withSkillMpCostForLevel } = ctx.__out;

console.log('--- 1) 帯ごとの倍率・消費量 ---');
check('Lv1〜10 は従来どおり (×1.0)', () => {
  for (const lv of [1, 5, 10]) assert.equal(skillMpCostMultForLevel(lv), 1);
  assert.equal(skillMpCostForLevel(9, 10), 9);
});
check('10レベル帯ごとに +20%', () => {
  assert.equal(skillMpCostMultForLevel(11), 1.2);
  assert.equal(skillMpCostMultForLevel(20), 1.2);
  assert.equal(skillMpCostMultForLevel(21), 1.4);
  assert.equal(skillMpCostMultForLevel(56), 2.0);
  assert.equal(skillMpCostMultForLevel(90), 2.6);
  assert.equal(skillMpCostMultForLevel(100), 2.8);
});
check('倍率の上限は ×3.0', () => {
  assert.equal(skillMpCostMultForLevel(300), 3.0);
});
check('代表コストの変更後 (Lv56 / Lv90)', () => {
  assert.deepEqual([7, 9, 12, 14].map((b) => skillMpCostForLevel(b, 56)), [14, 18, 24, 28]);
  assert.deepEqual([7, 9, 12, 14].map((b) => skillMpCostForLevel(b, 90)), [18, 23, 31, 36]);
});
check('基礎コスト0 (まねる) は0のまま', () => {
  assert.equal(skillMpCostForLevel(0, 90), 0);
});

console.log('--- 2) 最大MPとのバランス ---');
check('基礎コスト9の使用回数の目安が序盤〜後半で崩れない', () => {
  const uses = (lv) => calcMaxMp(lv) / skillMpCostForLevel(9, lv);
  assert.ok(uses(10) > 4 && uses(10) < 5.5, `Lv10 ${uses(10)}`);
  assert.ok(uses(30) > 5 && uses(30) < 7, `Lv30 ${uses(30)}`);
  assert.ok(uses(56) > 5.5 && uses(56) < 7.5, `Lv56 ${uses(56)}`);
  assert.ok(uses(90) > 6 && uses(90) < 8.5, `Lv90 ${uses(90)}`);
});
check('重い技 (基礎14) でも後半に使える', () => {
  assert.ok(calcMaxMp(56) / skillMpCostForLevel(14, 56) >= 3.5);
  assert.ok(calcMaxMp(90) / skillMpCostForLevel(14, 90) >= 4);
});
check('協力の回復 (毎ターン+6) で空から数ターンで打てる', () => {
  assert.ok(skillMpCostForLevel(9, 56) / 6 <= 3.5);
  assert.ok(skillMpCostForLevel(9, 90) / 6 <= 4.5);
});

console.log('--- 3) 技解決への反映 ---');
const commandsCode = [
  extractFunction(commandsSrc, 'function getFighterSkillInfo'),
  extractFunction(commandsSrc, 'function getFighterSecondSkillInfo'),
].join('\n');
vm.runInContext(`${commandsCode}
globalThis.__cmd = { getFighterSkillInfo, getFighterSecondSkillInfo };`, ctx);
const { getFighterSkillInfo, getFighterSecondSkillInfo } = ctx.__cmd;

check('Lv56 の属性とくぎは反映済みの消費量で返る', () => {
  const f = { level: 56, element: 'water', skillProfile: null, typeRef: null };
  assert.equal(getFighterSkillInfo(f).mpCost, 18);
});
check('元の技定義 (基礎コスト) は書き換わらない', () => {
  assert.equal(ctx.window.ELEMENT_SKILLS.water.mpCost, 9);
});
check('Lv10 以下は元の定義そのまま (参照も同じ)', () => {
  const f = { level: 10, element: 'water', skillProfile: null, typeRef: null };
  assert.equal(getFighterSkillInfo(f), ctx.window.ELEMENT_SKILLS.water);
});
check('捕獲ボスの必殺技もレベル帯で増える', () => {
  const f = { level: 56, element: 'fire', skillProfile: null,
    typeRef: { bodySlam: true, moveName: '必殺', name: 'ボス' } };
  assert.equal(getFighterSkillInfo(f).mpCost, 24); // 基礎12 ×2.0
});
check('第2のとくぎも反映される', () => {
  const f = { level: 56, element: 'nature', skillProfile: null,
    typeRef: { bodySlam: true, name: '毒きのこ' } };
  assert.equal(getFighterSecondSkillInfo(f).mpCost, 22); // 基礎11 ×2.0
});
check('協力の表示用Fighterは二重に掛けない', () => {
  const snapSkill = { role: 'heal', name: 'いやしのしずく', mpCost: 18, desc: '' };
  const f = { level: 56, element: 'water', skillProfile: snapSkill, typeRef: null, isCoopFighter: true };
  assert.equal(getFighterSkillInfo(f).mpCost, 18);
});
check('withSkillMpCostForLevel はコピーを返し元を変えない', () => {
  const base = { name: '技', mpCost: 9 };
  const scaled = withSkillMpCostForLevel(base, 56);
  assert.equal(scaled.mpCost, 18);
  assert.equal(base.mpCost, 9);
  assert.notEqual(scaled, base);
});

console.log('--- 4) 表示と判定の配線 (静的確認) ---');
const rawCommands = fs.readFileSync(path.join(ROOT, 'js', 'battle-commands.ts'), 'utf8');
const rawUi = fs.readFileSync(path.join(ROOT, 'js', 'battle-ui.ts'), 'utf8');
const rawCoop = fs.readFileSync(path.join(ROOT, 'js', 'coop-battle.ts'), 'utf8');
const rawRoom = fs.readFileSync(path.join(ROOT, 'js', 'online-room.ts'), 'utf8');
check('必殺技の消費が共通定義を通る', () => {
  assert.ok(rawCommands.includes('window.skillMpCostForLevel((baseSkill && baseSkill.mpCost) || 12, fighter.level || 1)'));
});
check('進化習得案内の表示が共通定義を通る', () => {
  assert.ok(rawUi.includes('window.skillMpCostForLevel(entry.learnedSkill.mpCost, entry.fighter.level || 1)'));
});
check('協力スナップショットは解決済み技から作る (反映済みの値が判定に渡る)', () => {
  assert.ok(rawCoop.includes('getFighterSkillInfo(f)'));
  assert.ok(rawCoop.includes('mpCost: skill.mpCost || 0'));
});
check('対戦チーム構築は解決済み技から作る', () => {
  assert.ok(rawRoom.includes('getFighterSkillInfoForPvp(fighter)'));
  assert.ok(rawRoom.includes('mpCost: candidate.mpCost || 0'));
});
check('まねるは記録された技の消費量をそのまま払う (表示と判定が同じ値)', () => {
  assert.ok(rawCommands.includes('(fighter.mp || 0) < (recorded.mpCost || 0)'));
});

console.log(`\ntest_skill_mp_scaling: ${passed}件合格`);
