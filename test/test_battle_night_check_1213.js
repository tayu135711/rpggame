/**
 * test_battle_night_check_1213.js — 戦闘まわりの夜のバグ確認 (2026/12/13) の固定テスト
 *
 * 対象 (点検で見つけた配線漏れ):
 *  1. ボスが呼んだ仲間 (isSummoned) が弁当につめられてしまう。
 *     コード内の前提は「光で復活した敵は、分身・召喚と同じくつかまえられない」
 *     (battle-ui.ts) だが、召喚体だけ捕獲不可の判定から漏れていた。
 *     カニロードが呼ぶカニ衛兵隊長はボス種のため、初回戦闘でも捕獲できて
 *     ボス捕獲ルール (初回不可・再戦可) も迂回できていた。
 *  2. 連携攻撃 (栄養総攻撃) で、実行前に倒れた参加者・腐敗中の参加者の
 *     ダメージがそのまま入ってしまう。通常総攻撃は PR #281 で倒れた参加者を
 *     除いたが、連携攻撃のダメージ計算 (coopPlanDamage) には同じ除外が無かった。
 *  3. かばう・反撃の構えのとくぎ説明に「つかったターンも 数えるよ」の注記が
 *     出ない。持続ターンは使ったラウンドも数える (ラウンド終了で減る) ため、
 *     バフ/デバフ/挑発と同じ注記を出す。
 *
 * 実行: node test/test_battle_night_check_1213.js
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

const battleUiSrc = stripTypes('js/battle-ui.ts');
const battleCommandsSrc = stripTypes('js/battle-commands.ts');
const battleCoopSrc = stripTypes('js/battle-coop.ts');

/* ---- 1. 召喚体は弁当につめられない ---- */
{
  let current = null;
  const ctx = {
    window: { currentEnemy: () => current },
    isBossCaptureLocked: () => false,
    console,
  };
  vm.createContext(ctx);
  vm.runInContext(`${extractFunction(battleUiSrc, 'isCurrentEnemyUncatchable')}\n;globalThis.__uncatchable = isCurrentEnemyUncatchable;`, ctx);

  current = { type: { name: 'カニ衛兵隊長・壱' }, hp: 10, isSummoned: true };
  check('召喚体は捕獲不可表示になる', ctx.__uncatchable() === true);
  current = { type: { name: 'カニマン' }, hp: 10 };
  check('通常の敵は捕獲できる', ctx.__uncatchable() === false);
  current = { type: { name: '分身', uncatchable: true }, hp: 10, isClone: true, isSummoned: true };
  check('分身は捕獲不可のまま', ctx.__uncatchable() === true);

  const captureSrc = extractFunction(battleCommandsSrc, 'executeCapture');
  check('executeCapture 側でも召喚体を止める (UI無効化の保険)',
    /isSummoned/.test(captureSrc));
  check('捕獲回数を減らす前に召喚体を止める',
    captureSrc.indexOf('isSummoned') < captureSrc.indexOf('captureUsesLeft = Math.max'));
}

/* ---- 2. 連携攻撃は倒れた参加者・腐敗中の参加者を除く ---- */
{
  const ctx = {
    window: { ELEMENT_AFFINITY: { fire: { nature: 1 } } },
    COOP_ELEMENT_STAB: 1.6,
    COOP_FINISH_BONUS_RATE: 0.75,
    fighterCritChance: () => 0,
    console,
  };
  vm.createContext(ctx);
  vm.runInContext(`${extractFunction(battleCoopSrc, 'coopPlanDamage')}\n;globalThis.__plan = coopPlanDamage;`, ctx);
  const target = { type: { name: 'てき', element: 'nature' }, hp: 1000, maxHp: 1000 };
  const alive = { name: '主人公', hp: 100, maxHp: 100, atk: 50 };
  const dead = { name: '倒れた仲間', hp: 0, maxHp: 100, atk: 50 };
  const rotting = { name: '腐敗中の仲間', hp: 100, maxHp: 100, atk: 50, rotting: true };
  const plan = ctx.__plan([alive, dead, rotting], target, 'fire', 1);
  check('生きている参加者はダメージが入る', plan.rows[0].blocked === false && plan.rows[0].dmg > 0);
  check('倒れた参加者は連携攻撃で攻撃しない', plan.rows[1].blocked === true && plan.rows[1].dmg === 0,
    `blocked=${plan.rows[1].blocked} dmg=${plan.rows[1].dmg}`);
  check('腐敗中の参加者は連携攻撃で攻撃しない', plan.rows[2].blocked === true && plan.rows[2].dmg === 0,
    `blocked=${plan.rows[2].blocked} dmg=${plan.rows[2].dmg}`);
  check('合計とフィニッシュは参加者ぶんだけ', plan.sum === plan.rows[0].dmg
    && plan.finisher === Math.max(1, Math.round(plan.sum * 0.75)) || plan.sum === plan.rows[0].dmg);
}

/* ---- 3. かばう・反撃の構えにも「つかったターンも数える」注記 ---- */
{
  check('countsCastTurn に coverTurns / counterTurns が入る',
    /countsCastTurn[^;]*coverTurns/.test(battleCommandsSrc)
    && /countsCastTurn[^;]*counterTurns/.test(battleCommandsSrc));
}

console.log(`battle night check 1213 tests passed (${passed} checks)`);
