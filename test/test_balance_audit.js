/**
 * test_balance_audit.js — 戦闘バランス実測監査 (2026/12/04 追加)
 *
 * 目的: 「技の数値はログ検証が先」という方針に沿い、ゲーム自身のデータ
 * (ENEMY_TYPES / ELEMENT_SKILLS / ALLY_SKILL_PROFILES / EVOLVED_SKILL_PROFILES)
 * と計算式 (config.ts の実関数 + battle-commands.ts / battle-ui.ts の式) を
 * 読み込んで、技ごとの実効倍率・MP効率、ステージごとのボス撃破ターン数などを
 * 期待値ベースで実測する。DOM/3D に依存する実行部は、元コードの式を再現し、
 * 再現が元と一致することは (1) 実関数の抜き出し実行との照合 と
 * (2) ソース断片の存在チェック で担保する。計算式やデータの前提が変わると
 * このテストが落ちる = 再監査の合図になる。
 *
 * 実行: node test/test_balance_audit.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');
const { loadActualFunction } = require('./actual_logic_loader');

const ROOT = path.join(__dirname, '..');
let failures = 0;
function check(cond, label) {
  if (cond) { console.log(`  ✓ ${label}`); }
  else { failures++; console.log(`  ✗ ${label}`); }
}
function approx(a, b, eps = 1e-9) { return Math.abs(a - b) <= eps; }

/* ---------------- データ読み込み (実物ソースから定数宣言を抽出して評価) ---------------- */
function stripTypes(relFile) {
  const filename = path.join(ROOT, relFile);
  const raw = fs.readFileSync(filename, 'utf8');
  const result = transformSync(filename, raw);
  if (result.errors.length > 0) throw new Error(`${relFile} の型除去に失敗`);
  return result.code;
}

// `const NAME = ...;` を波括弧・文字列・コメントを数えて正確に切り出す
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

function evalDecls(source, names, extraGlobals = {}) {
  const ctx = { window: {}, console, ...extraGlobals };
  vm.createContext(ctx);
  const code = names.map((n) => extractConstDecl(source, n)).join('\n');
  vm.runInContext(`${code}\n;globalThis.__out = { ${names.map((n) => `${n}: (typeof ${n} !== 'undefined') ? ${n} : undefined`).join(', ')} };`, ctx);
  return ctx.__out;
}

const configSrc = stripTypes('js/config.ts');
const CFG = evalDecls(configSrc, [
  'ELEMENT_SKILLS', 'ALLY_SKILL_PROFILES', 'EVOLVED_SKILL_PROFILES', 'ELEMENT_AFFINITY',
  'STAGE_MOB_TYPE_IDX', 'STAGE_BOSS_TYPE_IDX', 'STAGE_LEVEL_ALIAS',
  'ENEMY_HP_MULT', 'ENEMY_ATK_MULT', 'BOSS_ULTIMATE_DMG_MULT', 'BOSS_WATER_HEAL_PCT',
  'ENEMY_LIGHT_REVIVE_PCT', 'BOSS_HP_MULT', 'BOSS_HP_MULT_STAGE1', 'BOSS_HP_MULT_STAGE2',
  'BOSS_HP_MULT_STAGE3', 'BOSS_ATK_MULT_STAGE1', 'ELEMENT_ATK_STAB', 'DEFEND_DAMAGE_REDUCTION',
  'SKILL_MP_MAX', 'SKILL_MP_PER_LEVEL', 'STAGE11_BOSS_HP', 'STAGE11_BOSS_ATK',
  'KIN_KING_FORM_TYPE_IDX', 'KIN_KING_FORM_HP_MULT',
  'CAPTURE_LEVEL_BASE_STAGE1', 'CAPTURE_LEVEL_PER_STAGE', 'CAPTURE_LEVEL_BOSS_BONUS', 'MAX_LEVEL',
]);

// ENEMY_TYPES: build 関数はダミーで埋める (数値データだけが対象)
const enemySrc = stripTypes('js/models-enemy-types.ts');
const buildStubs = {};
for (const m of enemySrc.matchAll(/\bbuild[A-Z]\w*/g)) buildStubs[m[0]] = function () { return null; };
const { ENEMY_TYPES } = evalDecls(enemySrc, ['ENEMY_TYPES'], buildStubs);

console.log('=== データ読み込み ===');
check(Array.isArray(ENEMY_TYPES) && ENEMY_TYPES.length >= 70, `ENEMY_TYPES を実物から読み込み (${ENEMY_TYPES.length} 体)`);
check(Object.keys(CFG.ALLY_SKILL_PROFILES).length >= 20, `ALLY_SKILL_PROFILES (${Object.keys(CFG.ALLY_SKILL_PROFILES).length} 件)`);
check(CFG.ENEMY_HP_MULT === 1.5 && CFG.ENEMY_ATK_MULT === 0.75, '全体倍率 ENEMY_HP_MULT=1.5 / ENEMY_ATK_MULT=0.75');
check(CFG.BOSS_HP_MULT === 7.7 && CFG.BOSS_HP_MULT_STAGE1 === 3.3 && CFG.BOSS_HP_MULT_STAGE2 === 5.0 && CFG.BOSS_HP_MULT_STAGE3 === 5.5, 'ボスHP倍率 3.3 / 5.0 / 5.5 / 7.7');
check(CFG.BOSS_ULTIMATE_DMG_MULT === 1.3 && CFG.ELEMENT_ATK_STAB === 1.25, 'BOSS_ULTIMATE_DMG_MULT=1.3 / STAB=1.25');

/* ---------------- 実関数との照合 (再現式の忠実度チェック) ---------------- */
console.log('=== 実関数との照合 ===');
const recruit = loadActualFunction('js/config.ts', 'calcRecruitStats', {});
for (const [cap, boss, hp, atk] of [[32, false, 37, 9], [70, true, 105, 17], [300, true, 449, 50], [42, false, 48, 10]]) {
  const r = recruit.invoke(cap, boss);
  check(r.maxHp === hp && r.atk === atk, `calcRecruitStats(${cap}, ${boss}) = HP${hp}/ATK${atk} (実関数と一致)`);
}
const maxMp = loadActualFunction('js/config.ts', 'calcMaxMp', { SKILL_MP_MAX: CFG.SKILL_MP_MAX, SKILL_MP_PER_LEVEL: CFG.SKILL_MP_PER_LEVEL });
check(maxMp.invoke(1) === 30 && maxMp.invoke(30) === 73 && maxMp.invoke(51) === 105, 'calcMaxMp: Lv1=30 / Lv30=73 / Lv51=105');
const scaleHp = loadActualFunction('js/config.ts', 'scaleEnemyHp', { ENEMY_HP_MULT: CFG.ENEMY_HP_MULT });
check(scaleHp.invoke(56) === 84 && scaleHp.invoke(300) === 450, 'scaleEnemyHp: 56→84 / 300→450 (雑魚HP×1.5)');
const capLv = loadActualFunction('js/config.ts', 'calcCaptureLevel', {
  STAGE_LEVEL_ALIAS: CFG.STAGE_LEVEL_ALIAS, CAPTURE_LEVEL_BASE_STAGE1: CFG.CAPTURE_LEVEL_BASE_STAGE1,
  CAPTURE_LEVEL_PER_STAGE: CFG.CAPTURE_LEVEL_PER_STAGE, CAPTURE_LEVEL_BOSS_BONUS: CFG.CAPTURE_LEVEL_BOSS_BONUS,
  MAX_LEVEL: CFG.MAX_LEVEL,
});
check(capLv.invoke(null, false, 1) === 1 && capLv.invoke(null, false, 9) === 41 && capLv.invoke(null, true, 9) === 52,
  'calcCaptureLevel: S1=1 / S9=41 / S9ボス=52');
const critFn = loadActualFunction('js/battle-commands.ts', 'fighterCritChance', { window: {} });
check(approx(critFn.invoke({ critBuffTurns: 2, critBuffPct: 0.2 }, { critChance: 0.3 }), 0.5)
  && approx(critFn.invoke({ critBuffTurns: 2, critBuffPct: 0.2 }, { critChance: 0.5 }), 0.65)
  && approx(critFn.invoke({}, { critChance: 0.95 }), 0.65)
  && approx(critFn.invoke({}, null), 0), 'fighterCritChance: バフ+固有の合算と上限0.65');

/* ---------------- ソース断片チェック (再現した式が元コードと一致することの担保) ---------------- */
console.log('=== 計算式のソース照合 ===');
const bcSrc = fs.readFileSync(path.join(ROOT, 'js/battle-commands.ts'), 'utf8');
const buSrc = fs.readFileSync(path.join(ROOT, 'js/battle-ui.ts'), 'utf8');
check(configSrc.includes('const SKILL_ATTACK_POWER_BONUS = 1.3;') && bcSrc.includes('* SKILL_ATTACK_POWER_BONUS'), '味方とくぎ: SKILL_ATTACK_POWER_BONUS=1.3 は config.ts の共通定数で battle-commands.ts が参照 (2026/12/05 に対戦と共通化)');
check(bcSrc.includes('fighter.atk * (0.9 + Math.random() * 0.3)'), '味方必殺技: 基礎式 atk×(0.9+rand×0.3)');
check(bcSrc.includes('fighter.atk + Math.random() * 5'), '味方通常/とくぎ: 基礎式 atk+rand(0..5)');
check(buSrc.includes('(e.type.atk || 5) * enemyAtkMult * (0.8 + Math.random() * 0.4)'), '敵通常攻撃: type.atk×0.85×(0.8+rand×0.4)');
check(buSrc.includes('(e.type.atk || 5) * enemyAtkMult * (0.9 + Math.random() * 0.3)'), '敵必殺技: type.atk×0.85×(0.9+rand×0.3)');
check(buSrc.includes('dmg = Math.round(dmg * 1.4); // のしかかりは強力'), '敵のしかかり: ×1.4');
// ×1.3 の非対称性: BOSS_ULTIMATE_DMG_MULT は敵側 (battle-ui.ts) 専用で、味方側には存在しない
check(buSrc.includes('BOSS_ULTIMATE_DMG_MULT') && !bcSrc.includes('BOSS_ULTIMATE_DMG_MULT'),
  '×1.3 (BOSS_ULTIMATE_DMG_MULT) は敵ボス必殺技専用で、味方側コードには現れない (設計として固定)');

/* ---------------- 期待値モデル (元コードの式の再現) ---------------- */
// 味方: 通常 E=atk+2.5 / 属性 E=(atk+2.5)×相性×1.25 / とくぎ E=(atk+2.5)×相性×dmgMult×1.3×会心期待
// 敵: 通常 E=atk×0.85 / 必殺 E=atk×0.85×1.05×(bodySlam?1.3:1) / のしかかり ×1.4 (45%)
const SKILL_BONUS = 1.3; // SKILL_ATTACK_POWER_BONUS (上のソース照合で実在を確認)
const critFactor = (p) => (1 - p) + 1.7 * p;
const affinity = (atkEl, defEl) => {
  const row = CFG.ELEMENT_AFFINITY[atkEl];
  return row && typeof row[defEl] === 'number' ? row[defEl] : 1.0;
};
const skillFactor = (s) => (s.dmgMult ?? 1) * SKILL_BONUS * critFactor(s.critChance ?? 0);

/* ---------------- 技テーブルと支配関係 (下位互換) の検出 ---------------- */
console.log('=== 攻撃とくぎ 実効倍率 (基礎 (atk+2.5) に対する倍率, 相性等倍) ===');
// 2026/12/11 追加(キャラ強さ調整): 差別化の付随効果 (やけど・状態異常解除・MP回復・守り・ため・背水等) も追加効果として数える
const EXTRA_KEYS = ['glareChance', 'poisonChance', 'angerChance', 'confuseChance', 'bindTarget', 'atkDebuffMult', 'critBuffPct',
  'burnChance', 'defDebuffMult', 'spdDebuffMult', 'cleanse', 'mpRestore', 'defBuffMult', 'spdBuffMult', 'atkBuffMult',
  'chargeMult', 'desperate', 'mimic', 'coverMult', 'counterMult', 'nutritionGain', 'lifestealPct'];
const extrasOf = (s) => EXTRA_KEYS.filter((k) => s[k] !== undefined);
function collectAttackSkills() {
  const list = [];
  const push = (owner, s) => { if (s && s.role === 'attack') list.push({ owner, ...s }); };
  push('属性技(火)', { ...CFG.ELEMENT_SKILLS.fire, effectElement: 'fire' });
  for (const [k, v] of Object.entries(CFG.ALLY_SKILL_PROFILES)) push(k, v);
  for (const [k, v] of Object.entries(CFG.EVOLVED_SKILL_PROFILES)) push(`${k}(進化)`, v);
  push('主人公', { role: 'attack', name: 'ゆうきの一撃', dmgMult: 1.3, mpCost: 8, effectElement: 'light' });
  push('タケオ', { role: 'attack', name: '一本釣りスラッシュ', dmgMult: 1.35, mpCost: 9, effectElement: 'light' });
  return list;
}
const atkSkills = collectAttackSkills();
for (const s of atkSkills) {
  console.log(`  ${s.name} [${s.owner}] ${s.effectElement}/${s.aoe ? '全体' : '単体'} 実効×${skillFactor(s).toFixed(3)} MP${s.mpCost} 効率${(skillFactor(s) / s.mpCost).toFixed(3)}/MP${extrasOf(s).length ? ' 追加効果:' + extrasOf(s).join(',') : ''}`);
}
// 厳密な支配: 同じ属性・同じ範囲・追加効果なし同士で、倍率もMP効率もコストも全部負けている
function findDominations(list, valueOf, costOf, groupOf) {
  const out = [];
  for (const x of list) for (const y of list) {
    if (x === y || groupOf(x) !== groupOf(y)) continue;
    if (extrasOf(x).length || extrasOf(y).length) continue;
    if (valueOf(y) >= valueOf(x) && costOf(y) <= costOf(x) && (valueOf(y) > valueOf(x) || costOf(y) < costOf(x))) {
      out.push(`${x.name} ← ${y.name}`);
    }
  }
  return [...new Set(out)];
}
const atkDom = findDominations(atkSkills, skillFactor, (s) => s.mpCost, (s) => `${s.effectElement}|${s.aoe ? 'aoe' : 'single'}`);
console.log('  攻撃技の厳密な下位互換:', atkDom.length ? atkDom.join(' / ') : 'なし');
// ソフト支配: 倍率とMP効率の両方で負け、コスト差が1以内 (実質的に選ぶ理由が薄い)
const atkSoft = [];
for (const x of atkSkills) for (const y of atkSkills) {
  if (x === y || `${x.effectElement}|${x.aoe ? 'aoe' : 'single'}` !== `${y.effectElement}|${y.aoe ? 'aoe' : 'single'}`) continue;
  if (extrasOf(x).length || extrasOf(y).length) continue;
  if (skillFactor(y) > skillFactor(x) && skillFactor(y) / y.mpCost > skillFactor(x) / x.mpCost && y.mpCost <= x.mpCost + 1) {
    atkSoft.push(`${x.name} ← ${y.name}`);
  }
}
console.log('  攻撃技のソフト下位互換:', [...new Set(atkSoft)].length ? [...new Set(atkSoft)].join(' / ') : 'なし');

console.log('=== 回復とくぎ ===');
const healSkills = [];
for (const [k, v] of Object.entries({ ...CFG.ALLY_SKILL_PROFILES })) if (v.role === 'heal') healSkills.push({ owner: k, ...v });
for (const [k, v] of Object.entries(CFG.EVOLVED_SKILL_PROFILES)) if (v.role === 'heal') healSkills.push({ owner: `${k}(進化)`, ...v });
healSkills.push({ owner: '属性技(水)', ...CFG.ELEMENT_SKILLS.water });
for (const s of healSkills) console.log(`  ${s.name} [${s.owner}] 回復${Math.round(s.healPct * 100)}% ${s.target === 'single' ? '単体' : '全体'} MP${s.mpCost}`);
const healDom = findDominations(healSkills, (s) => s.healPct, (s) => s.mpCost, (s) => (s.target === 'single' ? 'single' : 'all'));
console.log('  回復技の厳密な下位互換:', healDom.length ? healDom.join(' / ') : 'なし');

console.log('=== 挑発とくぎ ===');
const taunts = [];
for (const [src, tag] of [[CFG.ALLY_SKILL_PROFILES, ''], [CFG.EVOLVED_SKILL_PROFILES, '(進化)']]) {
  for (const [k, v] of Object.entries(src)) if (v.role === 'taunt') taunts.push({ owner: k + tag, ...v });
}
for (const s of taunts) console.log(`  ${s.name} [${s.owner}] 被ダメ×${s.selfDefBuffMult} ${s.tauntTurns}ターン MP${s.mpCost}`);
const tauntDom = findDominations(taunts, (s) => -s.selfDefBuffMult, (s) => s.mpCost, () => 'taunt')
  .filter((d) => { const [a, b] = d.split(' ← '); const x = taunts.find((t) => t.name === a), y = taunts.find((t) => t.name === b); return y.tauntTurns >= x.tauntTurns; });
console.log('  挑発技の厳密な下位互換:', tauntDom.length ? tauntDom.join(' / ') : 'なし');

// 既知の異常 (2026/12/04 監査で確認済み・判断待ちとして記録)。集合が変わったら再監査すること。
// 比較は「支配されている側の技名」の集合で行う (支配する側は複数ありうる)。
// 2026/12/11 再監査 (キャラ強さ調整): 付随効果つきの差別化で旧リストの大半は解消。
// 残りは種ごとの入手・特性 (うに大王のとげ反撃等) が異なる全体回復3種で、差は1〜4%のため既知として記録する。
const KNOWN_DOMINATED = ['いやしのしずく', 'うに大王の恵み', 'クラーケンの恵み', 'シャーベットシャワー']; // クラーケンの恵みはうに大王の恵みと同じ数値の置き換えペア
const foundDominated = [...new Set([...atkDom, ...healDom, ...tauntDom].map((d) => d.split(' ← ')[0]))].sort();
check(JSON.stringify(foundDominated) === JSON.stringify([...KNOWN_DOMINATED].sort()),
  `厳密な下位互換の集合が既知リストと一致 (現在: ${foundDominated.join(' / ') || 'なし'})`);
const softOnly = [...new Set(atkSoft)].filter((d) => !atkDom.includes(d));
check(JSON.stringify(softOnly.sort()) === JSON.stringify(['だいばくはつ ← 小籠包ボム・大', '小籠包ボム・大 ← 灼熱ジューシーナックル'].sort()),
  'ソフト下位互換は火全体の段階差2件のみ (既知・判断待ち)');

/* ---------------- 構造チェック (データの配線ミス = 明らかな欠陥の検出) ---------------- */
console.log('=== 構造チェック ===');
const typeByName = new Map(ENEMY_TYPES.map((t) => [t.name, t]));
const profileKeyMisses = Object.keys(CFG.ALLY_SKILL_PROFILES).filter((k) => !typeByName.has(k));
check(profileKeyMisses.length === 0, `ALLY_SKILL_PROFILES のキーが全て実在の種族名と一致 (不一致: ${profileKeyMisses.join(',') || 'なし'})`);
const evoAllowed = ['チョコドロップ', 'いちごタルト姫', 'たい焼き忍者', 'カニマン', 'まぐろ一太刀',
  'えびフライ兵士', 'ぎょうざ忍者', 'ニワトリ番長', 'プレッツェルの騎士', 'くいしんぼうバゲット'];
const evoMisses = evoAllowed.filter((n) => {
  const t = typeByName.get(n);
  return !t || !t.evolvedName || !CFG.EVOLVED_SKILL_PROFILES[t.evolvedName];
});
check(evoMisses.length === 0, `進化10体の進化後とくぎが全て台帳に存在 (欠落: ${evoMisses.join(',') || 'なし'})`);
check(ENEMY_TYPES.every((t) => t.baseHp > 0 && t.atk > 0), '全種族 baseHp/atk が正の値');
// ボス (STAGE_BOSS_TYPE_IDX) は全員 bodySlam 持ち = 必殺技のため抽選に入れること
const bossIdxSet = new Set(Object.values(CFG.STAGE_BOSS_TYPE_IDX));
const bossesNoSlam = [...bossIdxSet].filter((i) => !ENEMY_TYPES[i].bodySlam).map((i) => ENEMY_TYPES[i].name);
check(bossesNoSlam.length === 0, `ステージボス全員が bodySlam 持ち (無し: ${bossesNoSlam.join(',') || 'なし'})`);
// 必殺技データ (ultimateEffect) を持ちながら bodySlam が無く、ため抽選に入れないボス級
const ultNoSlam = ENEMY_TYPES.filter((t) => t.ultimateEffect && !t.bodySlam && t.captureRarityTier);
console.log('  必殺技データあり・bodySlam無しのボス級:', ultNoSlam.map((t) => `${t.name}(${t.ultimateEffect})`).join(' / ') || 'なし');
// bodySlam を持ちながらボス級でない種族 (ボス扱いの必殺技・のしかかりが付く)
const slamTrash = ENEMY_TYPES.filter((t, i) => t.bodySlam && !t.captureRarityTier && !bossIdxSet.has(i));
console.log('  bodySlam持ちの非ボス種族:', slamTrash.map((t) => t.name).join(' / ') || 'なし');

/* ---------------- ×1.3 の件: 敵ボス必殺技 vs 仲間ボス必殺技の実測比較 ---------------- */
console.log('=== 必殺技の両側比較 (1人あたり期待値) ===');
console.log('  敵側: 戦闘ATK×0.85×1.05×1.3(ボス) / 味方側: 仲間ATK×1.05 (×1.3なし)');
const idxToStage = {};
for (const [s, i] of Object.entries(CFG.STAGE_BOSS_TYPE_IDX)) idxToStage[i] = Number(s);
for (const i of [...bossIdxSet].slice(0, 8)) {
  const t = ENEMY_TYPES[i];
  const st = idxToStage[i] ?? 4;
  const battleAtk = Math.round(t.atk * (st === 1 ? CFG.BOSS_ATK_MULT_STAGE1 : 1.6));
  const enemyUlt = battleAtk * CFG.ENEMY_ATK_MULT * 1.05 * CFG.BOSS_ULTIMATE_DMG_MULT;
  const rec = recruit.invoke(t.captureBaseHp ?? t.baseHp, true);
  const allyUlt = rec.atk * 1.05;
  console.log(`  ${t.name}: 敵時 戦闘ATK${battleAtk}→必殺E${enemyUlt.toFixed(1)} / 仲間時 ATK${rec.atk}→必殺E${allyUlt.toFixed(1)}`);
}

/* ---------------- ステージ進行モデル ---------------- */
console.log('=== ステージ進行 (代表編成: 主人公 + そのステージの中央値の雑魚3体・捕獲直後) ===');
const capBase = (t) => t.captureBaseHp ?? t.baseHp;
function medianOf(arr) { const s = [...arr].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; }
function partyForStage(stage, poolIdx) {
  const L = Math.min(CFG.MAX_LEVEL, CFG.CAPTURE_LEVEL_BASE_STAGE1 + CFG.CAPTURE_LEVEL_PER_STAGE * (stage - 1));
  const hero = { atk: 9 + 1.5 * (L - 1), maxHp: 50 + 4 * (L - 1), maxMp: maxMp.invoke(L) };
  const species = poolIdx.map((i) => ENEMY_TYPES[i]);
  const medCap = medianOf(species.map(capBase));
  const med = species.find((t) => capBase(t) === medCap) || species[0];
  const rec = recruit.invoke(capBase(med), false);
  const recruitF = { atk: rec.atk, maxHp: rec.maxHp, element: med.element, name: med.name, typeRef: med };
  return { L, hero, recruitF, party: [hero, recruitF, recruitF, recruitF] };
}
function fighterSkill(f) {
  if (!f.typeRef) return { role: 'attack', name: 'ゆうきの一撃', dmgMult: 1.3, mpCost: 8, effectElement: 'light' };
  return f.typeRef.skillProfile || CFG.ALLY_SKILL_PROFILES[f.typeRef.name] || { ...CFG.ELEMENT_SKILLS[f.typeRef.element], effectElement: f.typeRef.element };
}
// 持続DPS: 主人公=通常攻撃 / 仲間=属性こうげき (相性は対象の属性で計算)
function sustainedDps(party, targetElement) {
  let dps = party[0].atk + 2.5;
  for (const f of party.slice(1)) dps += (f.atk + 2.5) * affinity(f.element, targetElement) * CFG.ELEMENT_ATK_STAB;
  return dps;
}
// バーストDPS: 全員が攻撃とくぎ (無い者は属性こうげき)
function burstDps(party, targetElement) {
  let dps = 0;
  for (const f of party) {
    const s = fighterSkill(f);
    if (s && s.role === 'attack') {
      const el = s.effectElement || f.element;
      const per = (f.atk + 2.5) * affinity(el, targetElement) * skillFactor(s);
      dps += s.aoe ? per : per; // ボス単体戦では全体技も1体分で数える
    } else {
      dps += (f.atk + 2.5) * affinity(f.element, targetElement) * CFG.ELEMENT_ATK_STAB;
    }
  }
  return dps;
}
function bossBattleStats(stage, t) {
  if (stage === 11) return { hp: CFG.STAGE11_BOSS_HP, atk: CFG.STAGE11_BOSS_ATK };
  const hpMult = stage === 1 ? CFG.BOSS_HP_MULT_STAGE1 : stage === 2 ? CFG.BOSS_HP_MULT_STAGE2 : stage === 3 ? CFG.BOSS_HP_MULT_STAGE3 : CFG.BOSS_HP_MULT;
  const atkMult = stage === 1 ? CFG.BOSS_ATK_MULT_STAGE1 : 1.6;
  return { hp: Math.round(t.baseHp * hpMult), atk: Math.round(t.atk * atkMult) };
}
// 2026/12/08 追加(ボス複数回攻撃・案B): 回数と威力倍率 (js/battle-ui.ts の bossMultiAttackPlan と同じ)
function bossMultiPlan(stage, t) {
  if (t && t.name === 'のこりび菌王') return { count: 4, mult: 0.58 };
  if (stage >= 1 && stage <= 6) return { count: 2, mult: 0.75 };
  if (stage >= 13 && stage <= 17) return { count: 3, mult: 0.72 };
  return { count: 3, mult: 0.65 };
}
// ボスの1ターン期待被ダメ (味方1人あたり): 単体攻撃は4人に分散 + 必殺技は全員
function bossThreatPerAlly(t, battleAtk, avgAllyHp, stage) {
  const bsFactor = t.bodySlam ? 1 + 0.45 * 0.4 : 1; // のしかかり期待値 ×1.18
  const skillShare = t.element === 'fire' ? 0.2 * 1.15 * bsFactor : 0;
  // 複数回攻撃: 1回目は従来抽選ぶん、追撃は通常攻撃のみ。全てに威力倍率が掛かる
  const plan = bossMultiPlan(stage || 8, t);
  const single = battleAtk * CFG.ENEMY_ATK_MULT * plan.mult * (0.8 * bsFactor + skillShare + (plan.count - 1) * 1.0);
  let ultE = battleAtk * CFG.ENEMY_ATK_MULT * 1.05 * (t.bodySlam ? CFG.BOSS_ULTIMATE_DMG_MULT : 1);
  if (t.ultimateEffect === 'crit') ultE *= critFactor(t.critChance ?? 0.4);
  if (t.ultimateEffect === 'onigiriRain') ultE *= (t.ultimateDmgMult ?? 1.7);
  const ultRate = t.bodySlam ? (1 / (1 / 0.18 + 3)) : 0.03; // ため18%+CT2 / ザコ3%
  return { perTurn: single / 4 + ultE * ultRate, ultE };
}

const stageRows = [];
for (const stage of [1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14, 15, 16, 17]) {
  const pool = CFG.STAGE_MOB_TYPE_IDX[stage] || CFG.STAGE_MOB_TYPE_IDX[8]; // S9/S11 は固定配置のみでプール無し → 直前ステージで代表
  const { L, party } = partyForStage(stage, pool);
  const avgAllyHp = party.reduce((s, f) => s + f.maxHp, 0) / party.length;
  let bossT, bossStats, effHp;
  if (stage === 17) {
    bossT = ENEMY_TYPES[54];
    bossStats = { hp: 0, atk: Math.round(bossT.atk * 1.6) };
    effHp = CFG.KIN_KING_FORM_TYPE_IDX.reduce((s, idx) => s + Math.round(ENEMY_TYPES[idx].baseHp * CFG.BOSS_HP_MULT * CFG.KIN_KING_FORM_HP_MULT[idx]), 0);
    effHp += Math.round(ENEMY_TYPES[54].baseHp * CFG.BOSS_HP_MULT * CFG.KIN_KING_FORM_HP_MULT[54] * 0.5); // 覚醒復活50%
  } else if (stage === 11) {
    bossT = typeByName.get('おにぎりロード'); // ステージ11は専用スポーン (STAGE_BOSS_TYPE_IDX を介さない)
    bossStats = bossBattleStats(stage, bossT);
    // 2026/12/08: 第2形態は最終ボスだけに残したため、復活ぶんの実効HPは
    // BOSS_PHASE2_CONFIGS に設定があるボスだけに数える
    effHp = bossStats.hp * (CFG.BOSS_PHASE2_CONFIGS && CFG.BOSS_PHASE2_CONFIGS[40] ? 1.5 : 1);
  } else {
    bossT = ENEMY_TYPES[CFG.STAGE_BOSS_TYPE_IDX[stage]];
    bossStats = bossBattleStats(stage, bossT);
    effHp = bossStats.hp * (CFG.BOSS_PHASE2_CONFIGS && CFG.BOSS_PHASE2_CONFIGS[CFG.STAGE_BOSS_TYPE_IDX[stage]] ? 1.5 : 1);
  }
  let dps = sustainedDps(party, bossT.element);
  let bdps = burstDps(party, bossT.element);
  let healNote = '';
  if (bossT.element === 'water') { const heal = 0.2 * CFG.BOSS_WATER_HEAL_PCT * effHp; dps -= heal; bdps -= heal; healNote = ` (自己回復 -${heal.toFixed(0)}/T 控除)`; }
  if (bossT.element === 'nature') { dps *= 0.82; bdps *= 0.82; healNote = ' (防御バフ被覆率ぶん ×0.82)'; }
  const ttk = effHp / dps;
  const ttkBurst = effHp / bdps;
  const threat = bossThreatPerAlly(bossT, bossStats.atk, avgAllyHp, stage);
  const survival = avgAllyHp / threat.perTurn;
  stageRows.push({ stage, ttk, survival });
  console.log(`  S${stage} Lv${L} ${bossT.name}: 実効HP${effHp} DPS${dps.toFixed(1)}${healNote} → 撃破${ttk.toFixed(1)}ターン (全員とくぎ連打なら${ttkBurst.toFixed(1)}) / 被ダメ${threat.perTurn.toFixed(1)}/T (必殺E${threat.ultE.toFixed(0)}) → 味方1人が落ちるまで約${survival.toFixed(1)}ターン`);
}
for (const r of stageRows) {
  check(r.ttk >= 2 && r.ttk <= 65, `S${r.stage} ボス撃破ターン ${r.ttk.toFixed(1)} が想定範囲 2〜65`);
  check(r.survival >= 3.5, `S${r.stage} 味方生存ターン ${r.survival.toFixed(1)} が下限 3.5 以上`);
}
// 既知の外れ値 (2026/12/04 監査): 40ターン超は S6/S17。
// S11 (おにぎりロード) は 2026/12/07 の弱体化 (HP7150→6000・攻撃58→52) で
// 撃破37.6ターンとなり40ターン超から外れた。S17 (最終戦・全形態合計 約10370) は設計上の最終盤の壁。
// S6 (うに大王) は中盤で、水ボスの自己回復 (期待値で最大HPの4%/ターン)
// と相性不利編成が重なって長くなる別種の外れ値。この集合が変わったら再監査すること。
const longStages = stageRows.filter((r) => r.ttk > 40).map((r) => r.stage);
check(JSON.stringify(longStages) === JSON.stringify([17]), `撃破40ターン超は既知の S17 のみ (2026/12/17 GLB新種でS6編成が強くなり外れた) (現在: ${longStages.join(',') || 'なし'})`);
// 雑魚プールの実効HP (単調性の目安)
console.log('=== 雑魚プール実効HP (scaleEnemyHp後・中央値) ===');
let prevMed = 0;
for (const stage of [1, 2, 3, 4, 5, 6, 7, 8, 9, 12, 13, 14, 15, 16, 17]) {
  const pool = CFG.STAGE_MOB_TYPE_IDX[stage];
  if (!pool) continue;
  const med = medianOf(pool.map((i) => scaleHp.invoke(ENEMY_TYPES[i].baseHp)));
  console.log(`  S${stage}: 中央値 ${med} (プール ${pool.map((i) => `${ENEMY_TYPES[i].name}:${scaleHp.invoke(ENEMY_TYPES[i].baseHp)}`).join(' ')})${prevMed && med < prevMed * 0.85 ? ' ← 前ステージ比で低下' : ''}`);
  prevMed = med;
}

console.log(failures === 0 ? '\n=== 監査テスト: 全チェック合格 ===' : `\n=== 監査テスト: ${failures} 件のチェックが失敗 ===`);
process.exit(failures === 0 ? 0 : 1);
