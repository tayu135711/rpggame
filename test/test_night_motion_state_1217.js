/**
 * test_night_motion_state_1217.js — 戦闘モーション・状態表示まわりの夜間点検
 * (2026/12/17) の固定テスト
 *
 * 対象:
 *  1. かばう解決の順序: 全体技/全体デバフをかばわれたとき、足止め・
 *     攻撃力ダウンだけ主対象(かばわれた側)に付いていた。追加効果は
 *     実際に受けたかばう役だけに付ける(状態異常・装備デバフと同じ)。
 *  2. デバフ吸収回復の判定ずれ: 吸収回復は「命中抽選に通った」ではなく
 *     「実際に付いた」ときだけ。通常(デバフ無効・防御/すばやさダウン
 *     だけ・足止め/状態異常だけ)、アリーナ(状態異常無効装備)、
 *     協力(足止め空振り・状態異常抽選外れ)、対戦でそろえる。
 *  3. 連携攻撃で倒れた参加者: 計画後に倒れた参加者は攻撃・突撃音を
 *     出さず、参加者全員が倒れていたらフィニッシュも出さない。
 *
 * 実行: node test/test_night_motion_state_1217.js
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { transformSync } = require('rolldown/experimental');

const ROOT = path.join(__dirname, '..');
let passed = 0;
function check(name, cond, detail) {
  assert.ok(cond, `${name}${detail ? ` (${detail})` : ''}`);
  passed++;
}
function stripTypes(relFile) {
  const filename = path.join(ROOT, relFile);
  const result = transformSync(filename, fs.readFileSync(filename, 'utf8'));
  if (result.errors.length > 0) throw new Error(`${relFile} の型除去に失敗`);
  return result.code;
}
function extractFunction(source, name) {
  const re = new RegExp(`(?:async\\s+)?function\\s+${name}\\s*\\(`);
  const m = re.exec(source);
  if (!m) throw new Error(`function ${name} が見つからない`);
  const start = m.index;
  let i = source.indexOf('{', start);
  let depth = 0, quote = null, esc = false, lineC = false, blockC = false;
  for (; i < source.length; i++) {
    const ch = source[i], nx = source[i + 1];
    if (lineC) { if (ch === '\n') lineC = false; continue; }
    if (blockC) { if (ch === '*' && nx === '/') { blockC = false; i++; } continue; }
    if (quote) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === quote) quote = null; continue; }
    if (ch === '/' && nx === '/') { lineC = true; i++; continue; }
    if (ch === '/' && nx === '*') { blockC = true; i++; continue; }
    if (ch === '"' || ch === "'" || ch === '`') { quote = ch; continue; }
    if (ch === '{') depth++;
    if (ch === '}') { depth--; if (depth === 0) return source.slice(start, i + 1); }
  }
  throw new Error(`function ${name} の終端が見つからない`);
}

const bcSrc = stripTypes('js/battle-commands.ts');
const buSrc = stripTypes('js/battle-ui.ts');
const coopSrc = stripTypes('js/battle-coop.ts');
const coopBattleSrc = stripTypes('js/coop-battle.ts');
const pvpSrc = stripTypes('js/pvp-battle.ts');

/* ---- 1. かばう: 追加効果はかばう役だけ ---- */
{
  check('全体技の足止め・攻撃力ダウンは riderTarget(かばう役)へ',
    bcSrc.includes('const riderTarget = aoeEnemyCoverer || e;')
    && bcSrc.includes('skill.bindTarget && riderTarget')
    && bcSrc.includes('skill.atkDebuffMult && riderTarget'));
  check('全体技の追加効果が主対象 e へ直接付かない',
    !bcSrc.includes('skill.bindTarget && e && e.hp > 0')
    && !bcSrc.includes('skill.atkDebuffMult && e && e.hp > 0'));
  check('全体デバフの足止めはかばう役(bindEnemy)へ',
    bcSrc.includes('const bindEnemy =')
    && bcSrc.includes('bindEnemy && skill.bindTarget'));
}

/* ---- 2. デバフ吸収: 実際に付いたときだけ ---- */
{
  // 状態異常の付与結果が返る(無効なら false、おこりが付いたら true)
  const ctx = {
    window: {},
    log: () => {},
    isDebuffImmuneTarget: (t) => !!t.immune,
    console,
  };
  vm.createContext(ctx);
  vm.runInContext(`${extractFunction(bcSrc, 'applySkillStatusEffects')}\n;globalThis.__apply = applySkillStatusEffects;`, ctx);
  const immune = { type: { name: 'ボス' }, hp: 100, immune: true, isBoss: true };
  check('デバフ無効には状態異常が付かず false',
    ctx.__apply({ confuseChance: 1, confuseTurns: 2 }, [immune], true) === false);
  const angry = { type: { name: 'てき' }, hp: 100 };
  check('おこりが付いたら true',
    ctx.__apply({ angerChance: 1, angerTurns: 2 }, [angry], true) === true && angry.angerTurns === 2);
  const none = { type: { name: 'てき' }, hp: 100 };
  check('状態異常の無い技は false',
    ctx.__apply({}, [none], true) === false);

  check('通常: 吸収は debuffAppliedAny(実際に付いた)で判定',
    bcSrc.includes('skill.lifestealPct && debuffAppliedAny')
    && (bcSrc.match(/debuffAppliedAny = true/g) || []).length >= 5);
  check('アリーナ: 吸収判定は付いた分だけ立てる',
    buSrc.includes('if (arenaDebuffApplied || arenaStatusApplied) arenaDebuffHitAny = true;')
    && !buSrc.includes('let arenaDebuffApplied = false;\n        arenaDebuffHitAny = true;'));
  check('対戦: 吸収は applyDebuffEffects の結果で判定',
    pvpSrc.includes('const debuffApplied = applyDebuffEffects(oppSide, debuffCoverIdx, skill);')
    && pvpSrc.includes('if (applyDebuffEffects(oppSide, targetIdx, skill)) hitAny = true;'));
}

/* ---- 2b. 協力: 足止め空振り・抽選外れでは付いたことにならない ---- */
{
  const ctx = {
    window: {},
    coopBossDef: () => ({ minionName: 'しもべ' }),
    mergeSharedBuffMultState: (mult, turns, nextMult, nextTurns) => ({ mult: nextMult, turns: nextTurns }),
    console,
  };
  vm.createContext(ctx);
  vm.runInContext(
    `${extractFunction(coopBattleSrc, 'coopApplyBossDebuffs')}\n`
    + `${extractFunction(coopBattleSrc, 'coopApplyBossStatuses')}\n`
    + ';globalThis.__debuffs = coopApplyBossDebuffs; globalThis.__statuses = coopApplyBossStatuses;',
    ctx);
  const baseState = () => ({
    bossName: 'ボス', bossHp: 1000, chargeTurns: -1, minions: [{ hp: 100 }],
  });
  const events = [];
  check('協力: ためていないボスへの足止めは空振りで false',
    ctx.__debuffs(baseState(), { bindTarget: true, bindTurns: 1 }, events, {}, -1) === false);
  const charging = baseState(); charging.chargeTurns = 2;
  check('協力: ため中のボスへの足止めは付いて true',
    ctx.__debuffs(charging, { bindTarget: true, bindTurns: 1 }, events, {}, -1) === true
    && charging.chargeTurns === 3);
  check('協力: 攻撃力ダウンは付いて true',
    ctx.__debuffs(baseState(), { atkDebuffMult: 0.6, debuffTurns: 3 }, events, {}, -1) === true);
  check('協力: 状態異常の無い技は false',
    ctx.__statuses(baseState(), {}, events, {}, -1) === false);
  check('協力: 吸収は付いた結果で判定',
    coopBattleSrc.includes('if (coopApplyBossDebuffs(state, skill, events, actorBase, ti)) coopDebuffHitAny = true;')
    && coopBattleSrc.includes('if (coopApplyBossStatuses(state, skill, events, actorBase, ti)) coopDebuffHitAny = true;'));
}

/* ---- 3. 連携攻撃: 倒れた参加者は攻撃しない ---- */
{
  check('連携: 着弾時に参加者の生存を見る',
    coopSrc.includes('row.fighter.hp <= 0')
    && coopSrc.includes('たおれているので 参加できない'));
  check('連携: 突撃音も参加できない・倒れた参加者は出さない',
    coopSrc.includes('if (row.blocked || row.fighter.hp <= 0) return;'));
  check('連携: フィニッシュは生存参加者がいるときだけ',
    coopSrc.includes('const finisherAlive = plan.rows.some((row) => !row.blocked && row.fighter.hp > 0);')
    && coopSrc.includes('plan.finisher > 0 && finisherAlive'));
}

console.log(`test_night_motion_state_1217: ${passed} checks passed`);
