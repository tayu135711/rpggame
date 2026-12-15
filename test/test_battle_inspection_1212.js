/**
 * test_battle_inspection_1212.js — 戦闘点検 (2026/12/12) の固定テスト
 *
 * 対象 (全クリ前点検で見つけた配線漏れ):
 *  1. 味方側の足止め (bound) が残り回数 (boundTurns) を消費しない。
 *     大福おばけ「もちもちバインド」は説明どおり2ターン止まるはずが、
 *     味方が受けた場合だけ1ターンで解けていた (敵側・PvP・協力は2ターン)。
 *     あわせて boundTurns が戦闘をまたいで残る (リセット漏れ) と、
 *     次の戦闘のねむけ等が長引くため、リセットと解除経路もそろえる。
 *  2. 総攻撃に、うごけない味方 (足止め・腐敗) が参加して攻撃してしまう。
 *     ため中の味方を外した夜間点検と同じ考え方で参加者から外す。
 *     足止めはそのラウンドぶん消費する (通常のコマンド選択と同じ)。
 *  3. 総攻撃の実行前に倒れた参加者が、そのまま攻撃してしまう
 *     (連携攻撃は倒れた参加者を除いている)。
 *
 * 実行: node test/test_battle_inspection_1212.js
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

const battleCommandsSrc = stripTypes('js/battle-commands.ts');
const battleUiSrc = stripTypes('js/battle-ui.ts');
const battleCoopSrc = stripTypes('js/battle-coop.ts');

/* ---- 1a. 味方の足止めは残り回数ぶん続く ---- */
{
  const logs = [];
  const ctx = {
    battleState: { enemies: [] },
    turnQueue: [],
    log: (s) => logs.push(s),
    escapeHtml: (s) => s,
    resolveRound: () => { ctx.__resolved = (ctx.__resolved || 0) + 1; },
    console,
  };
  vm.createContext(ctx);
  vm.runInContext(`${extractFunction(battleUiSrc, 'nextActor')}\n;globalThis.__next = nextActor;`, ctx);
  const ally = { name: '主人公', hp: 100, bound: true, boundTurns: 2, chargingSkill: { name: 'ため' } };
  ctx.turnQueue = [ally];
  ctx.__next();
  check('足止め2ターンの1回目でまだ解けない', ally.bound === true && ally.boundTurns === 1,
    `bound=${ally.bound} boundTurns=${ally.boundTurns}`);
  check('足止めでため攻撃が中断する', ally.chargingSkill === null);
  ctx.turnQueue = [ally];
  ctx.__next();
  check('足止め2ターンの2回目で解ける', ally.bound === false && ally.boundTurns === 0,
    `bound=${ally.bound} boundTurns=${ally.boundTurns}`);
  // 回数を持たない足止め (ねむけ等) は従来どおり1回で解ける
  const sleeper = { name: 'なかま', hp: 100, bound: true };
  ctx.turnQueue = [sleeper];
  ctx.__next();
  check('ねむけ等の足止めは1回で解ける', sleeper.bound === false && (sleeper.boundTurns || 0) === 0,
    `bound=${sleeper.bound} boundTurns=${sleeper.boundTurns}`);
}

/* ---- 1b. 足止めの残り回数は戦闘をまたいで残らない ---- */
{
  const ctx = { window: {}, console };
  vm.createContext(ctx);
  vm.runInContext(`${extractFunction(battleUiSrc, 'resetFighterBattleStatus')}\n;globalThis.__reset = resetFighterBattleStatus;`, ctx);
  const ally = { bound: true, boundTurns: 2 };
  ctx.__reset(ally);
  check('戦闘開始リセットで足止めの残り回数も消える', ally.bound === false && ally.boundTurns === 0,
    `bound=${ally.bound} boundTurns=${ally.boundTurns}`);
  // 解除経路 (cleanse 系) でも残り回数を消す (同系統の横展開)
  check('補助技の解除で足止めの残り回数も消える',
    /f\.bound = false;\s*f\.boundTurns = 0/.test(battleCommandsSrc));
  check('攻撃技の自己解除で足止めの残り回数も消える',
    /f\.bound = false;\s*f\.boundTurns = 0/.test(battleCommandsSrc.slice(battleCommandsSrc.indexOf('cleanseSelf'))));
  const comboCleanseIdx = battleCoopSrc.indexOf('comboPlan.cleanse');
  check('連携コンボの弱体解除で足止めの残り回数も消える',
    comboCleanseIdx > 0 && /boundTurns = 0/.test(battleCoopSrc.slice(comboCleanseIdx, comboCleanseIdx + 400)));
  // 敵の足止め技が味方へ残り回数を付ける (通常戦闘の敵行動)
  const enemyBindIdx = battleUiSrc.indexOf('からみつかれて うごけなくなった');
  assert.ok(enemyBindIdx > 0, '敵の足止め付与が見つからない');
  const around = battleUiSrc.slice(Math.max(0, battleUiSrc.lastIndexOf('skill.bindTarget', enemyBindIdx)), enemyBindIdx + 200);
  check('敵の足止め技は味方へ残り回数も付ける', /boundTurns/.test(around), around.slice(0, 200));
  // バッジは残り2回以上のとき「あと○」を出す (PvPバッジとそろえる)
  const badgeIdx = battleUiSrc.indexOf('label: "うごけない"');
  assert.ok(badgeIdx > 0, 'うごけないバッジが見つからない');
  check('うごけないバッジは残り回数を表示する',
    /boundTurns/.test(battleUiSrc.slice(badgeIdx, badgeIdx + 200)));
}

/* ---- 2. 総攻撃: うごけない味方は参加しない ---- */
{
  const logs = [];
  const lead = { name: '主人公', hp: 100, spd: 10 };
  const boundAlly = { name: '足止め中', hp: 100, spd: 10, bound: true, boundTurns: 2 };
  const rottingAlly = { name: '腐敗中', hp: 100, spd: 10, rotting: true };
  const chargingAlly = { name: 'ため中', hp: 100, spd: 10, chargingSkill: { name: 'ため' } };
  const normalAlly = { name: 'ふつう', hp: 100, spd: 10 };
  const ctx = {
    battleState: { enemies: [{ hp: 100, type: { name: 'てき' } }], targetIdx: 0, isLockedOn: true },
    btnAllOut: { disabled: false },
    activeFighter: lead,
    turnQueue: [boundAlly, rottingAlly, chargingAlly, normalAlly],
    pendingActions: [],
    queuedFighters: [],
    window: {},
    log: (s) => logs.push(s),
    escapeHtml: (s) => s,
    setActionButtons: () => {},
    nextActor: () => {},
    console,
  };
  vm.createContext(ctx);
  vm.runInContext(`let queuedAllOutLockedTarget = null; let queuedAllOutWasLocked = false;\n${extractFunction(battleCommandsSrc, 'canJoinAllOut')}\n${extractFunction(battleCommandsSrc, 'queueAllOut')}\n;globalThis.__queue = queueAllOut;`, ctx);
  check('総攻撃をキューできる', ctx.__queue(false) === true);
  check('総攻撃の行動が1つ積まれる', ctx.pendingActions.length === 1);
  // 参加者は run のクロージャに閉じているため、実行側の代わりに
  // fightersToAct の組み立てをソースでも確認し、状態変化で裏付ける
  check('足止め中の味方はそのラウンドぶん消費される', boundAlly.boundTurns === 1 && boundAlly.bound === true,
    `bound=${boundAlly.bound} boundTurns=${boundAlly.boundTurns}`);
  check('ため中の味方のためは残る', !!chargingAlly.chargingSkill);
  const queueFn = extractFunction(battleCommandsSrc, 'queueAllOut');
  check('総攻撃の参加者から足止め・腐敗の味方を外す',
    /bound/.test(queueFn) && /rotting/.test(queueFn));
}

/* ---- 3. 総攻撃: 実行前に倒れた参加者は攻撃しない ---- */
(async () => {
  const enemy = { hp: 100000, maxHp: 100000, type: { name: 'てき' }, defBuffTurns: 0 };
  const alive = { name: '主人公', hp: 100, maxHp: 100, atk: 100 };
  const dead = { name: '倒れたなかま', hp: 0, maxHp: 100, atk: 10000 };
  const ctx = {
    battleState: { enemies: [enemy], targetIdx: 0, isLockedOn: true },
    window: { currentEnemy: () => enemy },
    log: () => {},
    escapeHtml: (s) => s,
    wait: () => Promise.resolve(),
    battleNow: () => 0,
    findModelFor: () => null,
    fighterCritChance: () => 0,
    handleEnemyDefeated: () => {},
    updateHpBar: () => {},
    updateAllyHpList: () => {},
    getAllyAttackMotionTiming: () => ({ durationMs: 0, strikeDelayMs: 0 }),
    console,
  };
  vm.createContext(ctx);
  vm.runInContext(`let queuedAllOutLockedTarget = null; let queuedAllOutWasLocked = false; let battleActionVariant = 'default'; let battleCameraActionLocked = false;\n${extractFunction(battleCommandsSrc, 'canJoinAllOut')}\n${extractFunction(battleCommandsSrc, 'executeAllOutAttack')}\n;globalThis.__allOut = executeAllOutAttack;`, ctx);
  await ctx.__allOut([alive, dead], false, null, enemy);
  const dealt = 100000 - enemy.hp;
  check('倒れた参加者は総攻撃で攻撃しない', dealt > 0 && dealt < 1000, `dealt=${dealt}`);
  console.log(`battle inspection 1212 tests passed (${passed} checks)`);
})().catch((err) => { console.error(err); process.exit(1); });
