/**
 * test/test_motion_loop16_battle_1216.js — モーション点検ループ16(戦闘系統)
 * 対象: 協力全体技の同時着弾(aoeHit/旧「にも」) / とげの反撃の殴りモーション廃止(協力・対戦) /
 *       対戦爆発自傷の自分殴りモーション廃止 / 継続ダメージ実量表示(協力ボス・しもべ/対戦HP1・たえている)
 * 実行方法: node test/test_motion_loop16_battle_1216.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { stripTypeScriptTypes } = require('node:module');

const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const coopSrc = read('js/coop-battle.ts');
const pvpSrc = read('js/pvp-battle.ts');
const onlineSrc = read('js/online-room.ts');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}
function segment(src, startMarker, endMarker) {
  const a = src.indexOf(startMarker);
  const b = endMarker ? src.indexOf(endMarker, a + 1) : -1;
  return (a >= 0 && b > a) ? src.slice(a, b) : '';
}

// ---------- 協力の実関数ロード ----------
const cctx = {
  console, window: {},
  document: { getElementById: () => null, querySelectorAll: () => [] },
  THREE: {},
};
vm.createContext(cctx);
vm.runInContext(
  `${stripTypeScriptTypes(coopSrc)}\nthis.api = { coopInitialState, coopResolveTurn };`,
  cctx);
const coop = cctx.api;
const cf = (name, over = {}) => ({
  name, element: 'nature', hp: 1000, maxHp: 1000, mp: 30, maxMp: 30,
  atk: 50, speed: 99, skill: null, ...over,
});
function coopSetup(fighters, bossKey = 'easy') {
  const st = coop.coopInitialState(bossKey, fighters);
  st.turn = 2;
  st.chargeTurns = -1;
  return st;
}
const guardAll = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [i, { action: 'guard' }]));

// ---------- 1(協力): 全体技は aoeHit 付きで同時着弾にまとまる ----------
{
  const aoe = {
    name: '全体技', role: 'attack', target: 'all', aoe: true, dmgMult: 1,
    mpCost: 5, element: 'fire', effectElement: 'fire', motion: 'smash',
  };
  const st = coopSetup([cf('a', { skill: aoe }), cf('b')], 'normal');
  st.minions = [{ hp: 500, maxHp: 500, atk: 1 }, { hp: 500, maxHp: 500, atk: 1 }];
  const evs = coop.coopResolveTurn(st, { 0: { action: 'skill', target: 'boss' }, 1: { action: 'guard' } });
  const hits = evs.filter((e) => e.kind === 'attack');
  check('協力全体技: ボス+しもべ2体すべてに aoeHit が載る',
    hits.length === 3 && hits.every((e) => e.aoeHit === true),
    JSON.stringify(hits.map((e) => [e.targetRef, e.aoeHit])));
  const groupSeg = segment(coopSrc, '味方の全体技はボス+しもべ全員へ同時のはずが', "if (ev.kind === 'boss' && ev.bigAttack)");
  check('協力全体技再生: aoeHit連続と旧ホスト「にも」文言の両方をまとめる',
    groupSeg.includes('next.aoeHit') && groupSeg.includes("next.text.includes('にも')")
    && groupSeg.includes('coopPlayFighterAoeAttack(aoeHits)'));
  const playSeg = segment(coopSrc, 'async function coopPlayFighterAoeAttack', '\n/**\n * 2026/12/16 追加(モーション点検): ボス大技');
  check('協力全体技再生: モーション1回・打撃音は2体目以降ミュート・倒れたしもべは後でまとめる',
    (playSeg.match(/w\.triggerAttackMotion\(model/g) || []).length === 1
    && playSeg.includes('muteSe: hitIdx > 0')
    && playSeg.includes('Promise.all(downMinions.map'));
  check('協力全体技再生: シールド命中と弱点ログを単体再生とそろえる',
    playSeg.includes('hit.shieldHit') && playSeg.includes('coop-log-weak'));
  // しもべ無しの全体技は単体再生のまま(まとめない)
  const st2 = coopSetup([cf('a', { skill: aoe }), cf('b')]);
  const evs2 = coop.coopResolveTurn(st2, { 0: { action: 'skill', target: 'boss' }, 1: { action: 'guard' } });
  check('協力全体技: しもべ無しでは攻撃イベント1件だけ',
    evs2.filter((e) => e.kind === 'attack').length === 1);
}

// ---------- 2(協力): とげの反撃は殴りに行かない ----------
{
  const st = coopSetup([cf('うに大王', { typeName: 'うに大王', speed: 1 })]);
  st.bossSpeed = 999; // ボスが先に攻撃してとげが刺さる形にする
  const evs = coop.coopResolveTurn(st, guardAll(1));
  const thorn = evs.find((e) => e.kind === 'attack' && e.skillName === 'とげの反撃');
  check('協力とげ: イベント自体は従来どおり出る', !!thorn, JSON.stringify(evs.map((e) => [e.kind, e.skillName])));
  const seg = segment(coopSrc, "if (ev.skillName === 'とげの反撃')", 'const fighter = coopFighterAt(ev.actorIndex);');
  check('協力とげ再生: 攻撃モーション無しで被弾・数字・HP反映だけ',
    seg.length > 0 && !seg.includes('triggerAttackMotion')
    && seg.includes('triggerHitReaction') && seg.includes('showDamagePopup')
    && seg.includes('thornEnemy.hp = Math.max(0, thornEnemy.hp - thornAmount)'));
}

// ---------- 3(協力): 継続ダメージは実量 ----------
{
  const st = coopSetup([cf('a'), cf('b')]);
  st.bossHp = 3; st.bossDotTurns = 2; st.bossDotPct = 0.06; st.bossDotLabel = 'どく';
  const evs = coop.coopResolveTurn(st, guardAll(2));
  const dot = evs.find((e) => e.dot && e.targetRef === 'boss');
  check('協力ボス継続: 残り3なら amount・ログとも3(名目114を出さない)',
    !!dot && dot.amount === 3 && dot.text.includes('で 3 ダメージ') && st.bossHp === 0,
    JSON.stringify(dot));
  const st2 = coopSetup([cf('a'), cf('b')], 'normal');
  st2.minions = [{ hp: 2, maxHp: 1000, atk: 1, dotTurns: 2, dotPct: 0.06, dotLabel: 'やけど' }];
  const evs2 = coop.coopResolveTurn(st2, guardAll(2));
  const mdot = evs2.find((e) => e.dot && e.targetRef === 'minion0');
  check('協力しもべ継続: 残り2なら amount・ログとも2',
    !!mdot && mdot.amount === 2 && mdot.text.includes('で 2 ダメージ'),
    JSON.stringify(mdot));
  const seg = segment(coopSrc, 'async function coopPlayDotDamage', '\nasync function coopPlayEnemyAttack');
  check('協力継続再生: 旧ホストの名目量も残りHPで頭打ちにする',
    seg.includes('Math.min(ev.amount || 0, Math.max(0, enemy.hp))'));
}

// ---------- 対戦の実関数ロード ----------
const pctx = {
  ELEMENT_AFFINITY: { fire: { nature: 1.5 }, water: { fire: 1.5 }, nature: { water: 1.5 }, light: { dark: 1.5 }, dark: { light: 1.5 } },
  ELEMENT_ATK_STAB: 1.25, DEFEND_DAMAGE_REDUCTION: 0.5, SKILL_ATTACK_POWER_BONUS: 1.3,
};
vm.createContext(pctx);
vm.runInContext(`${stripTypeScriptTypes(pvpSrc)}\nthis.api = { resolvePvpRound };`, pctx);
const pf = (name, over = {}) => ({
  name, element: 'nature', hp: 500, maxHp: 500, mp: 20, maxMp: 20,
  atk: 10, spd: 10, critChance: 0, skills: [], ...over,
});

// ---------- 4(対戦): 爆発自傷・とげの目印と再生 ----------
{
  const boom = {
    id: 'boom', name: 'ばくはつ', role: 'attack', targetMode: 'enemy', dmgMult: 1,
    mpCost: 5, element: 'fire', explosion: true, selfDamagePct: 0.1,
  };
  const st = {
    parent: { name: 'p', fighters: [pf('爆発側', { spd: 30, skills: [boom] })] },
    child: { name: 'c', fighters: [pf('相手', { spd: 1 })] },
    round: 1,
  };
  const res = pctx.api.resolvePvpRound(st,
    [{ fighterIdx: 0, type: 'skill', skillId: 'boom', targetIdx: 0 }],
    [{ fighterIdx: 0, type: 'defend' }], 42);
  const self = res.events.find((e) => e.moveName === 'ばくはつの反動');
  check('対戦自傷: selfDamage と技属性が任意項目で載る(HP結果は従来どおり)',
    !!self && self.selfDamage === true && self.skillElement === 'fire'
    && res.state.parent.fighters[0].hp === 450,
    JSON.stringify(self));

  const st2 = {
    parent: { name: 'p', fighters: [pf('攻撃側', { spd: 30, atk: 50 })] },
    child: { name: 'c', fighters: [pf('うに大王', { spd: 1, element: 'water', model: { typeName: 'うに大王' } })] },
    round: 1,
  };
  const res2 = pctx.api.resolvePvpRound(st2,
    [{ fighterIdx: 0, type: 'attack', targetIdx: 0 }],
    [{ fighterIdx: 0, type: 'defend' }], 42);
  const thorn = res2.events.find((e) => e.moveName === 'とげの反撃');
  check('対戦とげ: thorn が任意項目で載る', !!thorn && thorn.thorn === true, JSON.stringify(thorn));

  const seg = segment(onlineSrc, '爆発系の自傷ととげの反撃が', 'const weakness =');
  check('対戦自傷・とげ再生: 攻撃モーション無し・旧イベントは文言で拾う・HP反映あり',
    seg.length > 0 && !seg.includes('triggerAttackMotion')
    && seg.includes("event.moveName === 'ばくはつの反動'")
    && seg.includes("event.moveName === 'とげの反撃'")
    && seg.includes('viewTarget.hp = Math.max(0, viewTarget.hp - (event.damage || 0))'));
  check('対戦自傷・とげ再生: ログは「反動」「刺さった」で出す',
    seg.includes('ばくはつの はんどうで') && seg.includes('とげが 刺さった'));
}

// ---------- 5(対戦): 継続ダメージ実量と「たえている」 ----------
{
  const mk = (hp) => ({
    parent: { name: 'p', fighters: [pf('毒側', { hp, dotTurns: 2, dotPctPerTurn: 0.06, dotLabel: 'どく' })] },
    child: { name: 'c', fighters: [pf('相手')] },
    round: 1,
  });
  const res1 = pctx.api.resolvePvpRound(mk(1),
    [{ fighterIdx: 0, type: 'defend' }], [{ fighterIdx: 0, type: 'defend' }], 42);
  const poison1 = res1.events.find((e) => e.type === 'poison');
  check('対戦継続: HP1では damage 0(名目30を出さない)でHPは1のまま',
    !!poison1 && poison1.damage === 0 && res1.state.parent.fighters[0].hp === 1,
    JSON.stringify(poison1));
  const res2 = pctx.api.resolvePvpRound(mk(10),
    [{ fighterIdx: 0, type: 'defend' }], [{ fighterIdx: 0, type: 'defend' }], 42);
  const poison2 = res2.events.find((e) => e.type === 'poison');
  check('対戦継続: HP10では実量9でHP1に止まる',
    !!poison2 && poison2.damage === 9 && res2.state.parent.fighters[0].hp === 1,
    JSON.stringify(poison2));
  const seg = segment(onlineSrc, "if (event.type === 'poison')", '\n  }\n  return epoch');
  check('対戦継続再生: 旧イベントも表示HPから実量を出し、0では「たえている」で数字・被弾なし',
    seg.includes('viewHpBefore - 1') && seg.includes('に たえている！')
    && seg.indexOf('actualDamage > 0') < seg.indexOf('showDamagePopup'));
  check('対戦継続再生: 減ったときは被弾・属性演出を出す(協力とそろえる)',
    seg.includes('triggerHitReaction') && seg.includes('spawnElementEffect'));
}

console.log(`モーション点検loop16 戦闘系統: ${failed ? failed + ' failed' : 'all passed'}`);
process.exitCode = failed ? 1 : 0;
