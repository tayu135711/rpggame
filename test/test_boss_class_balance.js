/**
 * test_boss_class_balance.js — キャラ強さ調整 (2026/12/11) の固定テスト
 *
 * 対象:
 *  - ボス級仲間の基礎値 (captureBaseHp) が最上位級 (スコア60点以上) に届いていること
 *  - captureBaseHp の仮値 (おにぎりロード 50 等) が残っていないこと
 *  - 敵側 baseHp は変えていないこと (代表値の固定)
 *  - 新とくぎ6種 (反撃の構え・ため攻撃・まねる・背水の一撃・かばう・発酵のめぐみ) の定義と配線
 *  - 全員復活55%がボス級4種に絞られていること
 *  - 既存セーブ移行 (storyFlags.bossBalance20261211) の存在
 *  - PvP で新とくぎが両クライアント一致 (同一seedで同一結果) すること
 *
 * スコア計算は強さランキング文書 (2026-12-11-character-tier-list.md) の基準
 * (ステータス30%・とくぎ40%・必殺20%・役割の希少さ10%) を数式化したもの。
 *
 * 実行: node test/test_boss_class_balance.js
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { transformSync } = require('rolldown/experimental');

const ROOT = path.join(__dirname, '..');

/* ---------------- データ読み込み (実物ソースから定数宣言を抽出して評価) ---------------- */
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
  vm.runInContext(`${code}\n;globalThis.__out = { ${names.map((n) => `${n}: (typeof ${n} !== 'undefined') ? ${n} : undefined`).join(', ')} };`, ctx);
  return ctx.__out;
}
const CFG = evalDecls(stripTypes('js/config.ts'), ['ELEMENT_SKILLS', 'ALLY_SKILL_PROFILES', 'EVOLVED_SKILL_PROFILES']);
const { ENEMY_TYPES } = evalDecls(stripTypes('js/models-enemy-types.ts'), ['ENEMY_TYPES']);
const { COOP_MINI_TYPES } = evalDecls(stripTypes('js/coop-battle.ts'), ['COOP_MINI_TYPES']);
const typeByName = new Map(ENEMY_TYPES.map((t) => [t.name, t]));
const GUARDS = ['カニ衛兵隊長・壱', 'カニ衛兵隊長・弐', 'カニ衛兵隊長・参'];
const COMPANION_EXCEPTIONS = new Set(['海の精霊', 'カビカビ船長', 'ムキムキマン']);
const isBossClass = (t) => (t.bodySlam || t.captureRarityTier || GUARDS.includes(t.name))
  && (!t.uncatchable || COMPANION_EXCEPTIONS.has(t.name));

function effectiveSkill(t) {
  if (t.skillProfile) return t.skillProfile;
  if (t.bodySlam || GUARDS.includes(t.name)) {
    return CFG.ALLY_SKILL_PROFILES[t.name] || CFG.ELEMENT_SKILLS[t.element];
  }
  if (t.evolvedName && CFG.EVOLVED_SKILL_PROFILES[t.evolvedName]) return CFG.EVOLVED_SKILL_PROFILES[t.evolvedName];
  return CFG.ALLY_SKILL_PROFILES[t.name] || CFG.ELEMENT_SKILLS[t.element];
}

/* ---------------- スコア計算 (ランキング基準の数式化) ---------------- */
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const logNorm = (v, lo, hi) => clamp01((Math.log(Math.max(1, v)) - Math.log(lo)) / (Math.log(hi) - Math.log(lo)));
function skillValue(skill) {
  if (!skill) return 0;
  const hit = skill.hitRate ?? 1;
  const mpF = 1 - Math.max(0, (skill.mpCost || 0) - 9) * 0.012;
  let v = 0;
  const statusV = ((skill.confuseChance || 0) * 0.35 + (skill.angerChance || 0) * 0.3 + (skill.glareChance || 0) * 0.3
    + (skill.poisonChance || 0) * (skill.poisonPct || 0.06) * (skill.poisonTurns || 3) * 6
    + (skill.burnChance || 0) * (skill.burnPct || 0.06) * (skill.burnTurns || 3) * 6);
  const debuffV = ((1 - (skill.atkDebuffMult ?? 1)) * (skill.debuffTurns || 2) * 1.2
    + ((skill.defDebuffMult ?? 1) - 1) * (skill.debuffTurns || 2) * 1.0
    + (1 - (skill.spdDebuffMult ?? 1)) * (skill.debuffTurns || 2) * 0.8
    + (skill.bindTarget ? 0.5 + 0.25 * ((skill.bindTurns || 1) - 1) : 0)) * hit;
  switch (skill.role) {
    case 'attack': {
      const mult = skill.desperate ? 2.1 : skill.chargeMult ? skill.chargeMult * 0.62 : (skill.dmgMult || 1);
      v = mult * (skill.aoe ? 1.8 : 1) * (1 + (skill.critChance || 0) * 0.7) + debuffV + statusV + (skill.lifestealPct || 0) * 1.2;
      break;
    }
    case 'heal': {
      v = (skill.healPct || 0) * (skill.target === 'single' ? 1 : 2.6) * 1.6
        + (skill.cleanse === 'all' ? 0.35 : skill.cleanse === 'target' ? 0.18 : 0)
        + (skill.mpRestore || 0) * 0.02
        + (skill.defBuffMult ? (1 - skill.defBuffMult) * (skill.buffTurns || 3) * 0.5 : 0)
        + (skill.critBuffPct || 0) * (skill.buffTurns || 3) * 0.4;
      break;
    }
    case 'revive': {
      v = (skill.revivePct || 0) * (skill.reviveAll ? 3.2 : 1.5) * 1.5 + (skill.healPct || 0) * 0.8;
      break;
    }
    case 'buff': {
      const allF = skill.target === 'single' ? 1 : 2.2;
      const turns = skill.buffTurns || 3;
      v = ((skill.atkBuffMult ? (skill.atkBuffMult - 1) * turns * 1.1 : 0)
        + (skill.defBuffMult ? (1 - skill.defBuffMult) * turns * 1.1 : 0)
        + (skill.spdBuffMult ? (skill.spdBuffMult - 1) * turns * 0.7 : 0)
        + (skill.critBuffPct ? skill.critBuffPct * turns * 1.4 : 0)) * allF;
      if (skill.coverTurns) v += 1.25 + (skill.coverTurns - 2) * 0.15 + (0.7 - (skill.coverMult ?? 0.7)) * 1.0;
      if (skill.counterTurns) v += 0.55 + skill.counterTurns * 0.08;
      if (skill.selfDefBuffMult) v += (1 - skill.selfDefBuffMult) * (skill.coverTurns || skill.counterTurns || turns) * 0.5;
      if (skill.nutritionGain) v += 1.6;
      if (skill.cleanse) v += skill.cleanse === 'all' ? 0.35 : 0.18;
      if (skill.mpRestore) v += skill.mpRestore * 0.02;
      break;
    }
    case 'debuff': {
      v = debuffV * (skill.target === 'all' ? 2.0 : 1) + statusV + (skill.lifestealPct || 0) * 1.2;
      break;
    }
    case 'taunt': {
      v = 0.75 + (skill.tauntTurns || 3) * 0.1 + (skill.selfDefBuffMult ? (1 - skill.selfDefBuffMult) * (skill.tauntTurns || 3) * 0.5 : 0)
        + (skill.counterTurns ? 0.55 + skill.counterTurns * 0.08 : 0);
      break;
    }
    default: v = 0.3;
  }
  if (skill.mimic) v = 1.35;
  return v * mpF;
}
function ultimateScore(t) {
  if (!t.bodySlam && !t.ultimateEffect) return 3;
  let s = 10;
  const eff = t.ultimateEffect;
  if (eff === 'doubleStrike') s += 4 + ((t.allyFollowUpMult || 0.45) - 0.45) * 4;
  else if (eff === 'trueDamage') s += 4.5 + ((t.allyUltimateDmgMult || 1) - 1) * 3;
  else if (eff === 'bind') s += 3.5;
  else if (eff === 'sleep') s += 3.5 * ((t.allySleepChance ?? t.sleepChance ?? 0.4) / 0.4);
  else if (eff === 'lifesteal') s += 3.5;
  else if (eff === 'dispel') s += 4 + (t.allyUltimateSpdDownMult ? 1 : 0);
  else if (eff === 'crit') s += 3 + (t.allyCritChance ?? t.critChance ?? 0.4) * 2;
  else if (eff === 'debuff' || eff === 'defDown' || eff === 'spdDown') s += 3 + ((t.allyDebuffTurns || 2) - 2) * 0.7;
  else if (eff === 'poison' || eff === 'burn') s += 3 + ((t.allyDotTurns || t.dotTurns || 3) - 3) * 0.4;
  else if (eff === 'guardUp') s += 2.5 + (t.allyUltimatePartyDefMult ? 1.2 : 0);
  else if (eff === 'selfBuff') s += 3;
  else if (eff === 'onigiriRain') s += 5;
  if (t.allyUltimateConfuseChance || t.ultimateConfuseChance) s += 0.8;
  return Math.min(20, s);
}
function rarityScore(skill) {
  if (!skill) return 3;
  if (skill.reviveAll) return 10;
  if (skill.role === 'revive') return 7;
  if (skill.coverTurns) return 8.5;
  if (skill.mimic) return 8;
  if (skill.nutritionGain) return 8;
  if (skill.role === 'taunt') return 8;
  if (skill.role === 'heal') return skill.target === 'single' ? 5.5 : 8;
  if (skill.role === 'buff' || skill.role === 'debuff') return skill.target === 'single' ? 4.5 : 6;
  if (skill.role === 'attack') return skill.aoe ? 4 : 3;
  return 3;
}
function scoreSpecies(t, coopMini) {
  const base = t.captureBaseHp ?? t.baseHp ?? 50;
  const isBoss = !!t.bodySlam || GUARDS.includes(t.name) || coopMini;
  const bossMult = isBoss ? 1.3 : 1.0;
  let hp = Math.round(base * 1.15 * bossMult);
  let atk = Math.round((5 + base / 9) * bossMult);
  const hasEvo = !coopMini && t.evolvedName && t.evolvedName !== t.name && CFG.EVOLVED_SKILL_PROFILES[t.evolvedName];
  if (hasEvo) { hp = Math.round(hp * 1.3); atk = Math.round(atk * 1.3); }
  const stat = 30 * (0.6 * logNorm(hp, 40, 800) + 0.4 * logNorm(atk, 8, 85));
  const skill = effectiveSkill(t);
  const sv = skillValue(skill);
  return stat + 40 * sv / (sv + 0.85) + ultimateScore(t) + rarityScore(skill);
}

/* ---------------- ボス級スコア帯 ---------------- */
{
  const bossSpecies = ENEMY_TYPES.filter((t) => t.name && isBossClass(t));
  assert.ok(bossSpecies.length >= 25, `ボス級仲間が25種以上列挙できる (${bossSpecies.length}種)`);
  for (const t of bossSpecies) {
    const score = scoreSpecies(t, false);
    assert.ok(score >= 60, `${t.name} のスコアがA相当(60点以上): ${score.toFixed(1)}`);
  }
  for (const [name, t] of Object.entries(COOP_MINI_TYPES)) {
    const score = scoreSpecies({ ...t, name, bodySlam: true }, true);
    assert.ok(score >= 60, `協力限定 ${name} のスコアがA相当(60点以上): ${score.toFixed(1)}`);
  }
}

/* ---------------- captureBaseHp の仮値残存なし・敵側 baseHp 不変 ---------------- */
{
  const onigiri = typeByName.get('おにぎりロード');
  assert.equal(onigiri.captureBaseHp, 321, 'おにぎりロードの仲間時基礎値が仮値50から引き上げられている');
  assert.equal(onigiri.baseHp, 50, 'おにぎりロードの敵側 baseHp は不変 (専用値で上書きされる)');
  assert.equal(typeByName.get('バースデーケーキ王').captureBaseHp, 201, 'バースデーケーキ王の仲間時基礎値が引き上げられている');
  assert.equal(typeByName.get('バースデーケーキ王').baseHp, 70, 'バースデーケーキ王の敵側 baseHp は不変');
  assert.equal(typeByName.get('カニ衛兵隊長・壱').baseHp, 220, '衛兵ボスの敵側 baseHp は不変');
  assert.equal(typeByName.get('ムキムキマン').captureBaseHp, 290, 'ムキムキマンの仲間時基礎値が仮値90から引き上げられている');
  for (const t of ENEMY_TYPES.filter((x) => x.name && isBossClass(x))) {
    assert.ok((t.captureBaseHp ?? t.baseHp) >= 150, `${t.name} の仲間時基礎値が仮値級に残っていない`);
  }
}

/* ---------------- 新とくぎ6種の定義 ---------------- */
{
  const pine = CFG.ALLY_SKILL_PROFILES['パイナップル鎧武者'];
  assert.equal(pine.counterTurns, 3, '反撃の構え: パイナップル鎧武者は3ターン');
  assert.equal(pine.counterMult, 0.7, '反撃の構え: 反撃倍率0.7');
  assert.match(pine.desc, /反撃/, '反撃の構えの説明に反撃が書かれている');

  const guard1 = CFG.ALLY_SKILL_PROFILES['カニ衛兵隊長・壱'];
  assert.equal(guard1.coverTurns, 2, 'かばう: カニ衛兵隊長・壱は2ターン');
  assert.equal(guard1.coverMult, 0.7, 'かばう: かばったダメージは70%に軽減');
  assert.equal(guard1.counterTurns, 2, 'カニ衛兵隊長・壱はかばうに反撃を併せる');
  assert.match(guard1.desc, /代わりに受け/, 'かばうの説明に代わりに受けることが書かれている');
  assert.match(guard1.desc, /反撃/, 'かばう+反撃の説明に反撃が書かれている');

  const kaniman = CFG.ALLY_SKILL_PROFILES['カニマン'];
  assert.equal(kaniman.coverTurns, 2, 'かばう: カニマンは2ターン');
  assert.equal(kaniman.coverMult, 0.7, 'かばう: カニマンは70%軽減');
  const bigClaw = CFG.EVOLVED_SKILL_PROFILES['ビッグクロー・カニマン'];
  assert.equal(bigClaw.coverTurns, 3, 'かばう: 進化後は3ターン');
  assert.equal(bigClaw.coverMult, 0.65, 'かばう: 進化後は65%軽減');

  const baguette = CFG.EVOLVED_SKILL_PROFILES['大食いくいしんぼうバゲット'];
  assert.equal(baguette.chargeMult, 2.8, 'ため攻撃: 単体は×2.8');
  const dragon = CFG.ALLY_SKILL_PROFILES['龍のひげ飴の精'];
  assert.equal(dragon.chargeMult, 1.8, 'ため攻撃: 全体は×1.8');
  assert.equal(dragon.aoe, true, 'ため攻撃: 龍のひげ飴の精は全体');

  const grape = CFG.ALLY_SKILL_PROFILES['ぶどう妖精トリオ'];
  assert.equal(grape.mimic, true, 'まねる: ぶどう妖精トリオ');
  assert.match(grape.desc, /まねて使う/, 'まねるの説明がある');
  const seaSpirit = CFG.ALLY_SKILL_PROFILES['海の精霊'];
  assert.equal(seaSpirit.mimic, true, 'まねる: 海の精霊');

  assert.equal(CFG.ALLY_SKILL_PROFILES['たい焼き忍者'].desperate, true, '背水の一撃: たい焼き忍者');
  assert.equal(CFG.ALLY_SKILL_PROFILES['板チョコ'].desperate, true, '背水の一撃: 板チョコ');

  const koji = CFG.ALLY_SKILL_PROFILES['麹の精'];
  assert.equal(koji.nutritionGain, 1, '発酵のめぐみ: 栄養+1');
  assert.equal(koji.mpCost, 14, '発酵のめぐみ: MP14');
  assert.match(koji.desc, /栄養/, '発酵のめぐみの説明に栄養が書かれている');
}

/* ---------------- 復活の絞り込みと回復の差別化 ---------------- */
{
  const allRevive55 = ENEMY_TYPES.filter((t) => {
    if (!t.name || t.uncatchable) return false;
    const s = effectiveSkill(t);
    return s && s.reviveAll && s.revivePct === 0.55;
  }).map((t) => t.name).sort();
  assert.deepEqual(JSON.parse(JSON.stringify(allRevive55)), ['キーンとひめ', 'たな卸し大佐', 'ねむたげフランスパン元帥', '高野豆腐将軍'].sort(),
    '全員復活55%はボス級4種だけ');

  const cake = CFG.ALLY_SKILL_PROFILES['バースデーケーキ王'];
  assert.equal(cake.revivePct, 0.7, 'バースデーケーキ王は単体復活70%');
  assert.ok(!cake.reviveAll, 'バースデーケーキ王は全員復活ではない');
  const choux = CFG.ALLY_SKILL_PROFILES['シュークリームぼうず'];
  assert.equal(choux.revivePct, 0.5, 'シュークリームぼうずは単体復活50%');
  assert.ok(choux.healPct > 0, 'シュークリームぼうずは復活+HP回復小');
  const macaron = CFG.ALLY_SKILL_PROFILES['マカロンの精'];
  assert.equal(macaron.reviveAll, true, 'マカロンの精は全員復活');
  assert.equal(macaron.revivePct, 0.2, 'マカロンの精は全員HP20%復活');

  assert.equal(CFG.ALLY_SKILL_PROFILES['ドーナツリング'].healPct, 0.45, 'ドーナツリング回復45%');
  const ichigo = CFG.ALLY_SKILL_PROFILES['いちごスライム'];
  assert.equal(ichigo.healPct, 0.4, 'いちごスライム回復40%');
  assert.equal(ichigo.cleanse, 'target', 'いちごスライムは状態異常解除つき');
  const sake = CFG.ALLY_SKILL_PROFILES['さけにぎり坊や'];
  assert.equal(sake.healPct, 0.4, 'さけにぎり坊や回復40%');
  assert.ok(sake.mpRestore > 0, 'さけにぎり坊やはMP回復小つき');
  const croissant = CFG.ALLY_SKILL_PROFILES['くるくるクロワッサン'];
  assert.equal(croissant.healPct, 0.4, 'くるくるクロワッサン回復40%');
  assert.equal(croissant.defBuffMult, 0.85, 'くるくるクロワッサンはぼうぎょアップ小つき');
  assert.equal(CFG.ALLY_SKILL_PROFILES['大福おばけ'].bindTurns, 2, '大福おばけの拘束は2ターン');
}

/* ---------------- ボス級の専用とくぎ (属性技共有の解消) ---------------- */
{
  const dedicated = {
    'ダークモンブラン': '闇のモンブラン・ヴェール',
    'マロンライダー': 'むきぐり旋風',
    'カニロード': '深海の威圧',
    'カニ衛兵隊長・壱': '衛兵の盾号令',
    '羊羹将軍': '羊羹の重圧',
    'おにぎりロード': 'おにぎり大行進',
    '溶岩ステーキ王': '溶岩ステーキ・グリル',
    'マスクメロン将軍': 'メロンの王命',
    'ムキムキマン': 'ムキムキ筋肉増強',
  };
  for (const [species, skillName] of Object.entries(dedicated)) {
    const profile = CFG.ALLY_SKILL_PROFILES[species];
    assert.ok(profile, `${species} に専用とくぎがある`);
    assert.equal(profile.name, skillName, `${species} の専用とくぎ名`);
    const t = typeByName.get(species);
    assert.notEqual(profile.name, CFG.ELEMENT_SKILLS[t.element].name, `${species} は属性技の使い回しではない`);
  }
}

/* ---------------- 必殺の味方専用パラメータ (敵側不変) ---------------- */
{
  assert.equal(typeByName.get('羊羹将軍').allyCritChance, 0.25, '羊羹将軍の必殺は味方専用パラメータで差別化');
  assert.equal(typeByName.get('カニロード').allyCritChance, 0.35, 'カニロードの必殺は味方専用パラメータで差別化');
  assert.equal(typeByName.get('海の精霊').allyDebuffAtkMult, 0.5, '海の精霊の必殺は味方専用パラメータで差別化');
  const commands = fs.readFileSync(path.join(ROOT, 'js', 'battle-commands.ts'), 'utf8');
  assert.match(commands, /allyNum\(/, '味方必殺経路が ally* フィールドを優先読みする');
  const battleUi = fs.readFileSync(path.join(ROOT, 'js', 'battle-ui.ts'), 'utf8');
  assert.doesNotMatch(battleUi, /allyCritChance|allyDebuffAtkMult/, '敵側の必殺経路は ally* を読まない (敵の強さ不変)');
}

/* ---------------- 実行機構の配線 (ソース照合) ---------------- */
{
  const commands = fs.readFileSync(path.join(ROOT, 'js', 'battle-commands.ts'), 'utf8');
  const battleUi = fs.readFileSync(path.join(ROOT, 'js', 'battle-ui.ts'), 'utf8');
  const party = fs.readFileSync(path.join(ROOT, 'js', 'party.ts'), 'utf8');
  const coop = fs.readFileSync(path.join(ROOT, 'js', 'coop-battle.ts'), 'utf8');
  const pvp = fs.readFileSync(path.join(ROOT, 'js', 'pvp-battle.ts'), 'utf8');
  const onlineRoom = fs.readFileSync(path.join(ROOT, 'js', 'online-room.ts'), 'utf8');
  const save = fs.readFileSync(path.join(ROOT, 'js', 'save.ts'), 'utf8');

  // 通常戦闘
  assert.match(commands, /nutritionSkillUsed/, '発酵のめぐみは1戦闘1回まで');
  assert.match(commands, /まねる もとが ない/, 'まねるの記録なしは不発');
  assert.match(commands, /setChargeGlow/, 'ため攻撃の表示フックがある');
  assert.match(commands + battleUi + party, /counterUsedThisRound/, '反撃は1ラウンド1回まで');
  assert.match(commands, /1\.2 \+ \(1 -/, '背水の一撃の倍率式 (1.2 + (1-HP割合)×1.8)');
  assert.match(battleUi, /chargingSkill/, 'ため状態が戦闘状態にある');
  assert.match(battleUi, /coverTurns/, 'かばう状態が戦闘状態にある');
  assert.match(party, /maybeCounterStanceAttack/, '反撃の構えの実行がある');
  assert.match(party, /resolveEnemyCoverTarget/, 'アリーナ敵のかばう解決がある');
  assert.match(party, /maybeEnemyCounterStanceAttack/, 'アリーナ敵の反撃の構えがある');

  // 協力
  assert.match(coop, /lastAllySkill/, '協力のまねる記録がある');
  assert.match(coop, /協力では つかえない/, '発酵のめぐみは協力で使えない');
  assert.match(coop, /counterUsedThisTurn/, '協力の反撃は1ターン1回まで');
  assert.match(coop, /nutritionGain/, '協力スナップショットに新フィールドが通る');
  assert.match(coop, /chargeMult/, '協力スナップショットにため攻撃が通る');

  // PvP
  assert.match(pvp, /lastSkillBySide/, 'PvPのまねる記録はサイド別');
  assert.match(pvp, /chargingSkillId/, 'PvPのため状態がある');
  assert.match(pvp, /nutritionGain/, 'PvPは発酵のめぐみを対象外にする');
  assert.match(onlineRoom, /chargeMult/, 'PvP受信検証にため攻撃の上限チェックがある');
  assert.match(onlineRoom, /cleanse/, 'PvP受信検証に状態異常解除のチェックがある');

  // セーブ移行
  assert.match(save, /bossBalance20261211/, '既存セーブ移行フラグがある');
  // 新規セーブは新しい基礎値で捕獲されるため、移行実施済みの印を最初から持つ
  // (無いと初回リロードで差分が二重加算される。2026/12/12 セーブ点検で検出)
  const main = fs.readFileSync(path.join(ROOT, 'js', 'main.ts'), 'utf8');
  assert.match(main, /storyFlags = \{ bossBalance20261211: true \}/, '新規開始時に移行実施済みの印を立てる');
  assert.match(save, /'おにぎりロード': \{ old: 50/, '移行表におにぎりロードの旧基礎値がある');
  assert.match(save, /'ムキムキマン': \{ old: 90/, '移行表にムキムキマンの旧基礎値がある');
}

/* ---------------- PvP: 新とくぎの両クライアント一致 (同一seedで同一結果) ---------------- */
{
  const source = fs.readFileSync(path.join(ROOT, 'js', 'pvp-battle.ts'), 'utf8');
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
  vm.runInContext(`${transformSync('pvp-battle.ts', source).code}\nthis.api = { resolvePvpRound };`, context);
  const resolve = context.api.resolvePvpRound;
  const fighter = (name, overrides = {}) => ({
    name, element: 'nature', hp: 200, maxHp: 200, mp: 50, maxMp: 50,
    atk: 20, spd: 10, critChance: 0, skills: [], ...overrides,
  });
  const state = (p, c) => ({ parent: { name: 'parent', fighters: p }, child: { name: 'child', fighters: c }, round: 1 });
  const sameTwice = (run) => {
    const a = run();
    const b = run();
    assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), '同一seedで両クライアント一致');
    return a;
  };

  // ため攻撃: 1ラウンド目はため、2ラウンド目にMP再消費なしで発動
  {
    const run = () => {
      const chargeSkill = { id: 'charge', name: 'ため攻撃', element: 'nature', dmgMult: 1, chargeMult: 2.8, critChance: 0, mpCost: 10, role: 'attack', targetMode: 'enemy' };
      const s0 = state([fighter('charger', { spd: 20, skills: [chargeSkill] })], [fighter('target', { spd: 1 })]);
      const r1 = resolve(s0, [{ fighterIdx: 0, type: 'skill', skillId: 'charge', targetIdx: 0 }], [{ fighterIdx: 0, type: 'defend' }], 4242);
      assert.equal(r1.state.parent.fighters[0].mp, 40, 'ためたターンはMPを消費する');
      assert.ok(!r1.events.some((e) => e.type === 'damage' && e.moveName === 'ため攻撃'), 'ためたターンは攻撃しない');
      const r2 = resolve(r1.state, [{ fighterIdx: 0, type: 'attack', targetIdx: 0 }], [{ fighterIdx: 0, type: 'defend' }], 4243);
      const dmg = r2.events.find((e) => e.type === 'damage' && e.moveName === 'ため攻撃');
      assert.ok(dmg, 'ため攻撃が次ラウンドに発動する');
      assert.equal(r2.state.parent.fighters[0].mp, 40, '発動時にMPを再消費しない');
      return r2;
    };
    sameTwice(run);
  }

  // かばう+反撃: かばう側が代わりに受けて反撃する
  {
    const run = () => {
      const guardSkill = { id: 'guard', name: '衛兵の盾号令', element: 'water', dmgMult: 0, critChance: 0, mpCost: 10, role: 'buff', targetMode: 'allyAll', coverTurns: 2, coverMult: 0.7, counterTurns: 2, counterMult: 0.7 };
      const s0 = state(
        [fighter('coverer', { spd: 30, skills: [guardSkill] }), fighter('ally', { spd: 5 })],
        [fighter('attacker', { spd: 20, atk: 30 })],
      );
      const r = resolve(s0,
        [{ fighterIdx: 0, type: 'skill', skillId: 'guard', targetIdx: 0 }, { fighterIdx: 1, type: 'defend' }],
        [{ fighterIdx: 0, type: 'attack', targetIdx: 1 }],
        777);
      assert.equal(r.state.parent.fighters[1].hp, 200, 'かばわれた味方はダメージを受けない');
      assert.ok(r.state.parent.fighters[0].hp < 200, 'かばう側が代わりに受ける');
      assert.ok(r.state.child.fighters[0].hp < 200, '反撃の構えで攻撃者に反撃する');
      return r;
    };
    sameTwice(run);
  }

  // まねる: 直前の味方の技をまねて、まねた技のMPを消費する
  {
    const run = () => {
      const flame = { id: 'flame', name: 'ほのお', element: 'fire', dmgMult: 1.5, critChance: 0, mpCost: 6, role: 'attack', targetMode: 'enemy' };
      const mimic = { id: 'mimic', name: 'まねる', element: 'dark', dmgMult: 0, critChance: 0, mpCost: 0, role: 'attack', targetMode: 'enemy', mimic: true };
      const s0 = state(
        [fighter('caster', { spd: 20, skills: [flame] }), fighter('mimicker', { spd: 10, skills: [mimic] })],
        [fighter('target', { spd: 1 })],
      );
      const r1 = resolve(s0,
        [{ fighterIdx: 0, type: 'skill', skillId: 'flame', targetIdx: 0 }, { fighterIdx: 1, type: 'defend' }],
        [{ fighterIdx: 0, type: 'defend' }],
        3131);
      const r2 = resolve(r1.state,
        [{ fighterIdx: 0, type: 'defend' }, { fighterIdx: 1, type: 'skill', skillId: 'mimic', targetIdx: 0 }],
        [{ fighterIdx: 0, type: 'defend' }],
        3132);
      const dmg = r2.events.find((e) => e.type === 'damage' && e.moveName === 'ほのお');
      assert.ok(dmg, 'まねるで直前の技が実行される');
      assert.equal(r2.state.parent.fighters[1].mp, 44, 'まねた技のMPコスト分を消費する');
      return r2;
    };
    sameTwice(run);
  }

  // 背水の一撃: HPが少ないほど強い
  {
    const run = () => {
      const desperate = { id: 'desperate', name: '背水の一撃', element: 'dark', dmgMult: 1, critChance: 0, mpCost: 8, role: 'attack', targetMode: 'enemy', desperate: true };
      const plain = { id: 'plain', name: 'ふつうの技', element: 'dark', dmgMult: 1, critChance: 0, mpCost: 8, role: 'attack', targetMode: 'enemy' };
      const hurt = state([fighter('hurt', { hp: 20, spd: 20, skills: [desperate] })], [fighter('target', { spd: 1 })]);
      const rD = resolve(hurt, [{ fighterIdx: 0, type: 'skill', skillId: 'desperate', targetIdx: 0 }], [{ fighterIdx: 0, type: 'defend' }], 999);
      const full = state([fighter('full', { hp: 200, spd: 20, skills: [plain] })], [fighter('target', { spd: 1 })]);
      const rP = resolve(full, [{ fighterIdx: 0, type: 'skill', skillId: 'plain', targetIdx: 0 }], [{ fighterIdx: 0, type: 'defend' }], 999);
      const dDmg = rD.events.find((e) => e.type === 'damage').damage;
      const pDmg = rP.events.find((e) => e.type === 'damage').damage;
      assert.ok(dDmg >= pDmg * 2, `背水の一撃はHP10%で通常技の2倍以上 (${dDmg} vs ${pDmg})`);
      return rD;
    };
    sameTwice(run);
  }

  // 発酵のめぐみ: PvPでは不発でMPを消費しない
  {
    const run = () => {
      const ferment = { id: 'ferment', name: '発酵のめぐみ', element: 'nature', dmgMult: 0, critChance: 0, mpCost: 14, role: 'buff', targetMode: 'self', nutritionGain: 1 };
      const s0 = state([fighter('koji', { spd: 20, skills: [ferment] })], [fighter('target', { spd: 1 })]);
      const r = resolve(s0, [{ fighterIdx: 0, type: 'skill', skillId: 'ferment', targetIdx: 0 }], [{ fighterIdx: 0, type: 'defend' }], 555);
      assert.equal(r.state.parent.fighters[0].mp, 50, '発酵のめぐみはPvPでMPを消費しない');
      return r;
    };
    sameTwice(run);
  }
}

console.log('boss class balance tests passed');
