/**
 * test_night_audit_battle.js — 夜間点検 (2026/12/11) の固定テスト
 *
 * 対象 (新とくぎ6種とバフ・デバフ表示の配線漏れ点検で見つけた不具合):
 *  1. まねるの記録に発酵のめぐみが入ってしまう (通常戦闘のみ)。
 *     まねても「この戦闘では もう つかえない！」で必ず不発になり、
 *     まねられる技の記録も上書きされてしまう。アリーナ・PvP と同じく
 *     記録対象から外す。
 *  2. 反撃の構えのとどめダメージ数字に、とどめ保持表示 (killing-blow) の
 *     フラグが渡っていない (装備反撃・とげ反撃は渡っている)。
 *  3. 発酵のめぐみは栄養満タン・使用済みのときも「つかう」が押せてしまい、
 *     実行時に不発で行動だけ消える (協力の使えない表示とそろえる)。
 *  4. ため中の味方が総攻撃に参加して攻撃してしまう (ため開始ターンは
 *     攻撃せず構えに入る仕様と食い違う)。ため中の味方は総攻撃の
 *     参加者から外し、ためは次のターンに発動する。
 *  5. 気絶 (stunTurns) で行動できない敵のためが中断しない
 *     (拘束・にらみ・こんらんと同じ行動不能系としてそろえる)。
 *  6. PvP の状態バッジが色・形・「あと○」表示になっていない
 *     (通常戦闘のバフ=青・丸 / デバフ=赤・角 とそろえる)。
 *
 * 実行: node test/test_night_audit_battle.js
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
  const re = new RegExp(`function\\s+${name}\\s*\\(`);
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
const partySrc = stripTypes('js/party.ts');
const coopSrc = stripTypes('js/coop-battle.ts');
const onlineRoomSrc = stripTypes('js/online-room.ts');

/* ---- 1. まねるの記録: 発酵のめぐみは記録しない ---- */
{
  const fn = extractFunction(battleCommandsSrc, 'recordAllySkillForMimic');
  const ctx = { battleState: {}, window: {}, console };
  vm.createContext(ctx);
  vm.runInContext(`let executingMimicSkill = false;\n${fn}\n;globalThis.__rec = recordAllySkillForMimic;`, ctx);
  const fighter = { name: '麹の精' };
  ctx.__rec(fighter, { name: '発酵のめぐみ', nutritionGain: 1, role: 'buff' });
  check('発酵のめぐみはまねるの記録に入らない', !ctx.battleState.lastAllySkill,
    `lastAllySkill=${JSON.stringify(ctx.battleState.lastAllySkill)}`);
  ctx.__rec(fighter, { name: 'だいばくはつ', role: 'attack', selfDamagePct: 0.1 });
  check('通常のとくぎはまねるの記録に入る', ctx.battleState.lastAllySkill && ctx.battleState.lastAllySkill.skill.name === 'だいばくはつ');
  ctx.__rec(fighter, { name: '発酵のめぐみ', nutritionGain: 1, role: 'buff' });
  check('発酵のめぐみで記録が上書きされない', ctx.battleState.lastAllySkill.skill.name === 'だいばくはつ');
  // 協力側の記録条件も同じ除外になっていること (同系統の横展開)
  check('協力のまねる記録も発酵のめぐみを除外する',
    /!skill\.nutritionGain/.test(coopSrc.slice(coopSrc.indexOf('まねるの記録'), coopSrc.indexOf('まねるの記録') + 200)));
}

/* ---- 2. 反撃の構え: とどめの数字に保持表示フラグが渡る ---- */
{
  const popupCalls = [];
  const ctx = {
    window: {
      showDamagePopup: (...args) => popupCalls.push(args),
      updateHpBar: () => {}, updateAllyHpList: () => {},
      enemyMeshFor: () => null,
      handleEnemyDefeated: () => {},
      triggerFaintEffect: () => {},
    },
    log: () => {}, escapeHtml: (s) => s, findModelFor: () => null, console,
  };
  vm.createContext(ctx);
  vm.runInContext(`${extractFunction(partySrc, 'maybeCounterStanceAttack')}\n${extractFunction(partySrc, 'maybeEnemyCounterStanceAttack')}\n;globalThis.__ally = maybeCounterStanceAttack; globalThis.__enemy = maybeEnemyCounterStanceAttack;`, ctx);
  // 味方の反撃で敵を倒す
  const ally = { name: 'カニマン', hp: 100, maxHp: 100, atk: 100, counterStanceTurns: 2, counterMult: 0.7, counterUsedThisRound: false };
  const enemy = { hp: 10, maxHp: 100, type: { name: 'てき' } };
  ctx.__ally(ally, enemy);
  check('味方の反撃で敵が倒れる', enemy.hp <= 0);
  const allyPopup = popupCalls[popupCalls.length - 1];
  check('味方の反撃のとどめ数字に保持表示フラグが渡る', allyPopup && allyPopup[9] === true,
    `args=${JSON.stringify(allyPopup)}`);
  // 敵の反撃で味方を倒す
  popupCalls.length = 0;
  const arenaEnemy = { hp: 100, maxHp: 100, type: { name: 'てき', atk: 100 }, counterStanceTurns: 2, counterMult: 0.7, counterUsedThisRound: false };
  const victim = { name: '主人公', hp: 10, maxHp: 100, atk: 10 };
  ctx.__enemy(arenaEnemy, victim);
  check('敵の反撃で味方が倒れる', victim.hp <= 0);
  const enemyPopup = popupCalls[popupCalls.length - 1];
  check('敵の反撃のとどめ数字に保持表示フラグが渡る', enemyPopup && enemyPopup[9] === true,
    `args=${JSON.stringify(enemyPopup)}`);
  // 倒れない場合はフラグなし (通常表示のまま)
  popupCalls.length = 0;
  const ally2 = { name: 'カニマン', hp: 100, maxHp: 100, atk: 10, counterStanceTurns: 2, counterMult: 0.7, counterUsedThisRound: false };
  const enemy2 = { hp: 100, maxHp: 100, type: { name: 'てき' } };
  ctx.__ally(ally2, enemy2);
  const normalPopup = popupCalls[popupCalls.length - 1];
  check('倒れない反撃の数字は通常表示のまま', normalPopup && normalPopup[9] !== true,
    `args=${JSON.stringify(normalPopup)}`);
}

/* ---- 3. 発酵のめぐみ: 満タン・使用済みではパネルで押せない ---- */
{
  const panelFn = extractFunction(battleCommandsSrc, 'renderSkillPanel');
  check('発酵のめぐみの使用済みをパネルで判定する', /nutritionSkillUsed/.test(panelFn));
  check('発酵のめぐみの栄養満タンをパネルで判定する', /getNutritionBufferCount/.test(panelFn));
  check('発酵のめぐみが使えないとき「つかう」を無効化する',
    /btnSkillUse\.disabled\s*=\s*notEnoughMp\s*\|\|\s*nutritionBlocked/.test(panelFn));
}

/* ---- 4. 総攻撃: ため中の味方は参加しない ---- */
{
  const queueFn = extractFunction(battleCommandsSrc, 'queueAllOut');
  check('総攻撃の参加者からため中の味方を外す', /chargingSkill/.test(queueFn));
}

/* ---- 5. 気絶: ため攻撃を中断する ---- */
{
  const stunIdx = battleUiSrc.indexOf('ひっさつわざの はんどうで うごけない');
  assert.ok(stunIdx > 0, '気絶の分岐が見つからない');
  const stunBlock = battleUiSrc.slice(Math.max(0, stunIdx - 400), stunIdx + 200);
  check('気絶でため攻撃が中断する', /chargingSkill\s*=\s*null/.test(stunBlock));
}

/* ---- 6. PvP バッジ: バフ/デバフの色・形・あと○表示 ---- */
{
  const badgeFn = extractFunction(onlineRoomSrc, 'pvpStatusBadges');
  const ctx = { console };
  vm.createContext(ctx);
  vm.runInContext(`${badgeFn}\n;globalThis.__badges = pvpStatusBadges;`, ctx);
  const entries = ctx.__badges({
    atkBuffTurns: 2, atkDebuffTurns: 3, counterStanceTurns: 2, coverTurns: 1,
    chargingSkillId: 'x', confuseTurns: 2, dotTurns: 2, dotLabel: 'どく',
  });
  const find = (label) => entries.find((e) => (typeof e === 'string' ? e : e.label).includes(label));
  check('PvPバッジが構造化されている (kind を持つ)', entries.every((e) => typeof e === 'object' && (e.kind === 'buff' || e.kind === 'debuff')),
    `entries=${JSON.stringify(entries)}`);
  check('PvPの攻撃アップはバフ分類', find('攻') && entries.find((e) => e.label === '攻' && e.dir === 'up')?.kind === 'buff');
  check('PvPの反撃の構えはバフ分類', find('反撃の構え')?.kind === 'buff');
  check('PvPのこんらんはデバフ分類', find('こんらん')?.kind === 'debuff');
  check('PvPバッジの描画に status-badge の形クラスを使う',
    /status-badge-\$\{/.test(onlineRoomSrc) || /status-badge-buff/.test(onlineRoomSrc));
  check('PvPバッジの残りターンは「あと○」表示', /あと/.test(onlineRoomSrc.slice(onlineRoomSrc.indexOf('function pvpStatusBadges'), onlineRoomSrc.indexOf('function pvpStatusBadges') + 4000)));
}

console.log(`night audit battle tests passed (${passed} checks)`);
