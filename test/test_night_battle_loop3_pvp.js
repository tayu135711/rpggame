/**
* test_night_battle_loop3_pvp.js — 夜間バグ探し第3周(2026/12/15)
*
* 1. ため攻撃の対象が前ラウンドに倒れていると検証例外で対戦が止まる
* 2. 全員が強制行動だとコマンドが送信されず無期限に停止する
* 3. 相手の重複送信 (hello再送でシードずれ / cmd重複 / 不正bg) への耐性
* 4. 相手チーム検証の穴 (技名の長さ・小数・0値が既定値に化ける・モデル偽装)
* 5. 表示と判定のずれ (毒の実量 / こんらん+ぼうぎょ / バッジ / アリーナ編成 /
* 先攻表示の速さ式)
*
* 実行: node test/test_night_battle_loop3_pvp.js
*/
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { transformSync} = require('rolldown/experimental');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const pvpBattleSource = read('js/pvp-battle.ts');
const onlineRoomSource = read('js/online-room.ts');
const onlineHubSource = read('js/online-hub.ts');
const coopBattleSource = read('js/coop-battle.ts');

const sent = [];
const context = {
document: {
getElementById: () => null,
createComment: (text) => ({ text}),
createElement: () => { throw new Error('not used in this test');},
},
window: {
setTimeout: () => 1,
clearTimeout: () => {},
setInterval: () => 1,
clearInterval: () => {},
},
console,
crypto: { getRandomValues: (arr) => { arr[0] = 424242; return arr;}},
WebSocket: { OPEN: 1, CLOSING: 2},
ELEMENT_AFFINITY: {
fire: { nature: 1.5, water: 0.5},
water: { fire: 1.5, nature: 0.5},
nature: { water: 1.5, fire: 0.5},
light: { dark: 1.5},
dark: { light: 1.5},
},
ELEMENT_ATK_STAB: 1.25,
DEFEND_DAMAGE_REDUCTION: 0.5,
SKILL_ATTACK_POWER_BONUS: 1.3,
// config.ts の実物と同じ合流規則 (イベントの残りターンが合流後の実値かを見るため)
mergeBuffMultState: (curMult, curTurns, newMult, newTurns, strongerWhen) => {
const turns = newTurns || 0;
if (typeof newMult!== 'number') return { mult: typeof curMult === 'number'? curMult: 1, turns: curTurns || 0};
if (!((curTurns || 0) > 0) || typeof curMult!== 'number') return { mult: newMult, turns};
const mult = strongerWhen === 'higher'? Math.max(curMult, newMult): Math.min(curMult, newMult);
return { mult, turns: Math.max(curTurns || 0, turns)};
},
mergeSharedBuffMultState: (curMult, curTurns, newMult, newTurns) => {
const turns = newTurns || 0;
if (typeof newMult!== 'number') return { mult: typeof curMult === 'number'? curMult: 1, turns: curTurns || 0};
if (!((curTurns || 0) > 0) || typeof curMult!== 'number' || curMult === 1 || newMult === 1) {
return { mult: newMult, turns};
}
const sameSide = (curMult < 1 && newMult < 1) || (curMult > 1 && newMult > 1);
if (!sameSide) return { mult: newMult, turns};
const mult = curMult < 1? Math.min(curMult, newMult): Math.max(curMult, newMult);
return { mult, turns: Math.max(curTurns || 0, turns)};
},
};
vm.createContext(context);
vm.runInContext(
`${transformSync('pvp-battle.ts', pvpBattleSource).code}\n`
+ `${transformSync('online-room.ts', onlineRoomSource).code}\n`
+ `this.api = {
resolvePvpRound, pvpReadRemoteTeam, pvpStatusBadges, pvpBeginCommands,
pvpHandleMessage, pvpUndoAction,
_set: (patch) => {
if ('battleState' in patch) pvpBattleState = patch.battleState;
if ('parent' in patch) pvpParent = patch.parent;
if ('localNonce' in patch) pvpLocalNonce = patch.localNonce;
if ('remoteNonce' in patch) pvpRemoteNonce = patch.remoteNonce;
if ('localTeam' in patch) pvpLocalTeam = patch.localTeam;
if ('remoteTeam' in patch) pvpRemoteTeam = patch.remoteTeam;
if ('localActions' in patch) pvpLocalActions = patch.localActions;
if ('remoteActions' in patch) pvpRemoteActions = patch.remoteActions;
if ('pendingRemote' in patch) pvpPendingRemote = patch.pendingRemote;
if ('resolving' in patch) pvpResolving = patch.resolving;
if ('finished' in patch) pvpFinished = patch.finished;
if ('socket' in patch) pvpSocket = patch.socket;
if ('cmdPicked' in patch) pvpCmdPicked = patch.cmdPicked;
if ('cmdOrder' in patch) pvpCmdOrder = patch.cmdOrder;
if ('helloSent' in patch && typeof pvpHelloSent!== 'undefined') pvpHelloSent = patch.helloSent;
},
_get: () => ({
localNonce: pvpLocalNonce, remoteNonce: pvpRemoteNonce,
localActions: pvpLocalActions, remoteActions: pvpRemoteActions,
pendingRemote: pvpPendingRemote, cmdPicked: pvpCmdPicked,
battleState: pvpBattleState,
}),
};`,
context,
);
const api = context.api;
const resolve = api.resolvePvpRound;

function fighter(name, overrides = {}) {
return {
name, element: 'nature', hp: 100, maxHp: 100, mp: 20, maxMp: 20,
atk: 10, spd: 10, critChance: 0, skills: [],...overrides,
};
}
function state(parentFighters, childFighters, round = 2) {
return {
parent: { name: 'parent', fighters: parentFighters},
child: { name: 'child', fighters: childFighters},
round,
};
}
const chargeSkill = {
id: 'ため技', name: 'ため技', element: 'nature', dmgMult: 1, critChance: 0,
mpCost: 5, role: 'attack', targetMode: 'enemy', chargeMult: 2.8,
};

/* ---------- 1. ため対象が前ラウンドに倒れている ---------- */
{
// 解決側: 倒れた対象を指したままの発動コマンドでも例外にならず、生存者へ流れる
const s = state(
[fighter('ため役', { spd: 20, skills: [chargeSkill], chargingSkillId: 'ため技', chargeTargetIdx: 0})],
[fighter('倒れた相手', { hp: 0}), fighter('生きてる相手', { hp: 500, maxHp: 500})],
);
const result = resolve(
s,
[{ fighterIdx: 0, type: 'skill', targetIdx: 0, skillId: 'ため技'}],
[{ fighterIdx: 1, type: 'attack', targetIdx: 0}],
12345,
);
const dmg = result.events.find((e) => e.type === 'damage' && e.side === 'parent');
assert.ok(dmg, 'ため攻撃が発動する');
assert.equal(dmg.targetIdx, 1, 'ため対象が倒れていたら生きている相手へ流れる');
assert.ok(result.state.child.fighters[1].hp < 500, '流れた先にダメージが入る');

// 送信側: 自動確定でも倒れた対象を送らない
sent.length = 0;
api._set({
parent: true, finished: false, resolving: false, localActions: null, remoteActions: null,
socket: { readyState: 1, send: (m) => sent.push(JSON.parse(m))},
battleState: state(
[fighter('ため役', { skills: [chargeSkill], chargingSkillId: 'ため技', chargeTargetIdx: 0})],
[fighter('倒れた相手', { hp: 0}), fighter('生きてる相手')],
),
});
api.pvpBeginCommands();
assert.equal(sent.length, 1, 'ため中だけの編成でもコマンドが送信される');
assert.equal(sent[0].actions[0].targetIdx, 1, '自動確定の対象は生きている相手');
}

/* ---------- 2. 全員が強制行動でも送信される ---------- */
{
sent.length = 0;
api._set({
parent: true, finished: false, resolving: false, localActions: null, remoteActions: null,
socket: { readyState: 1, send: (m) => sent.push(JSON.parse(m))},
battleState: state(
[
fighter('足止め', { bound: true, boundTurns: 2}),
fighter('にらみ', { glareTurns: 1}),
fighter('おこり', { angerTurns: 2}),
fighter('ため中', { skills: [chargeSkill], chargingSkillId: 'ため技', chargeTargetIdx: 0}),
],
[fighter('相手')],
),
});
api.pvpBeginCommands();
assert.equal(sent.length, 1, '全員強制行動でもコマンドが送信される (無期限停止しない)');
assert.equal(sent[0].t, 'cmd');
assert.equal(sent[0].actions.length, 4, '生きている全員ぶんの行動が入る');

// 戻る操作で自動確定分を消しても、再び自動確定して送信まで進む (ため中も取り消し対象にしない)
sent.length = 0;
api._set({ localActions: null, remoteActions: null});
api.pvpBeginCommands();
assert.equal(sent.length, 1, '再開時も送信される');
}

/* ---------- 3. 重複送信への耐性 ---------- */
{
const socket = { readyState: 1, send: (m) => sent.push(JSON.parse(m))};
// hello再送 (対戦開始後・別nonce) でシードがずれない
sent.length = 0;
api._set({
parent: true, finished: false, resolving: false, socket,
localNonce: 111, remoteNonce: 222, helloSent: true,
localTeam: { name: 'me', fighters: [fighter('me')]},
battleState: state([fighter('me')], [fighter('opp')], 3),
localActions: null, remoteActions: null, pendingRemote: null,
});
api.pvpHandleMessage(JSON.stringify({ t: 'hello', v: 2, nonce: 999, name: 'opp'}));
assert.equal(api._get().remoteNonce, 222, '対戦開始後のhello再送で相手nonceが変わらない');
assert.equal(sent.length, 0, '対戦開始後のhello再送でpartyを送り直さない');

// 同一helloの再送 (開始前) でもpartyを送り直さない
sent.length = 0;
api._set({ battleState: null, remoteNonce: 222, localNonce: 111});
api.pvpHandleMessage(JSON.stringify({ t: 'hello', v: 2, nonce: 222, name: 'opp'}));
assert.equal(sent.length, 0, '同一hello再送ではpartyを送り直さない');

// start の重複で自分のnonceが変わらない
sent.length = 0;
api._set({ battleState: null, remoteNonce: null, localNonce: 555, helloSent: true});
api.pvpHandleMessage('start');
assert.equal(api._get().localNonce, 555, 'start重複で自分のnonceが変わらない');
assert.equal(sent.length, 0, 'start重複でhelloを送り直さない');

// cmd の同一重複は無視し、内容の違う重複は従来どおり中断 (例外) のまま
const actions = [{ fighterIdx: 0, type: 'attack', targetIdx: 0}];
api._set({
battleState: state([fighter('me')], [fighter('opp')], 3),
remoteActions: actions, localActions: null, resolving: false, pendingRemote: null,
});
api.pvpHandleMessage(JSON.stringify({ t: 'cmd', round: 3, actions}));
assert.deepEqual(api._get().remoteActions, actions, '同一cmd重複は無視される');
assert.throws(
() => api.pvpHandleMessage(JSON.stringify({
t: 'cmd', round: 3, actions: [{ fighterIdx: 0, type: 'defend'}],
})),
/正しくありません/,
'内容の違うcmd重複は従来どおり中断扱い',
);
// 過ぎたラウンドのcmd再送は無視する (状態に影響しない)
api.pvpHandleMessage(JSON.stringify({ t: 'cmd', round: 2, actions}));
// 演出中の次ラウンドcmdの同一重複も無視する
api._set({ resolving: true, remoteActions: actions, pendingRemote: { round: 4, actions}});
api.pvpHandleMessage(JSON.stringify({ t: 'cmd', round: 4, actions}));
assert.deepEqual(api._get().pendingRemote, { round: 4, actions}, '取り置きcmdの同一重複は無視される');
api._set({ resolving: false});

// 不正な背景指定で対戦を中断しない
api.pvpHandleMessage(JSON.stringify({ t: 'bg', stage: 9999}));
api.pvpHandleMessage(JSON.stringify({ t: 'bg', stage: 'x'}));
}

/* ---------- 4. 相手チーム検証の穴 ---------- */
function remoteFighter(overrides = {}) {
return {
name: 'あいてキャラ', element: 'fire', hp: 100, maxHp: 100, mp: 30, maxMp: 30,
atk: 50, spd: 10, critChance: 0, skills: [],
model: { kind: 'generic', color: 0x123456},
...overrides,
};
}
const remoteTeam = (fighters) => ({ name: 'あいて', fighters});
const skill = (overrides = {}) => ({
id: 's', name: 's', element: 'fire', dmgMult: 1, critChance: 0, mpCost: 5,
role: 'attack', targetMode: 'enemy',...overrides,
});
{
// 正規の形は通る (攻撃力の小数=鮮度倍率、技倍率の小数、補助技のdmgMult 0)
const ok = api.pvpReadRemoteTeam(remoteTeam([remoteFighter({
atk: 57.5,
skills: [
skill(),
skill({ id: 'heal', name: 'heal', role: 'heal', targetMode: 'allyAll', dmgMult: 0, healPct: 0.32}),
],
})]));
assert.equal(ok.fighters[0].skills.length, 2, '正規の相手チームは通る');

const badCases = [
['技名が長すぎる', remoteTeam([remoteFighter({ skills: [skill({ name: 'あ'.repeat(41)})]})])],
['技IDが長すぎる', remoteTeam([remoteFighter({ skills: [skill({ id: 'a'.repeat(41)})]})])],
['技名が空', remoteTeam([remoteFighter({ skills: [skill({ name: ''})]})])],
['キャラ名が空', remoteTeam([remoteFighter({ name: ''})])],
['技IDの重複', remoteTeam([remoteFighter({ skills: [skill(), skill()]})])],
['HPが小数', remoteTeam([remoteFighter({ hp: 99.5})])],
['最大HPが小数', remoteTeam([remoteFighter({ hp: 100, maxHp: 100.5})])],
['MPが小数', remoteTeam([remoteFighter({ mp: 29.5})])],
['最大MPが小数', remoteTeam([remoteFighter({ maxMp: 30.5})])],
['技MPコストが小数', remoteTeam([remoteFighter({ skills: [skill({ mpCost: 4.5})]})])],
['MP回復量が小数', remoteTeam([remoteFighter({ skills: [skill({ role: 'buff', targetMode: 'allyAll', mpRestore: 3.5})]})])],
['バフターンが小数', remoteTeam([remoteFighter({ skills: [skill({ role: 'buff', targetMode: 'allyAll', atkBuffMult: 1.3, buffTurns: 2.5})]})])],
['バフターン0が既定3に化ける', remoteTeam([remoteFighter({ skills: [skill({ role: 'buff', targetMode: 'allyAll', atkBuffMult: 1.3, buffTurns: 0})]})])],
['デバフターン0が既定2に化ける', remoteTeam([remoteFighter({ skills: [skill({ role: 'debuff', atkDebuffMult: 0.6, debuffTurns: 0})]})])],
['こんらんターン0が既定2に化ける', remoteTeam([remoteFighter({ skills: [skill({ confuseChance: 0.5, confuseTurns: 0})]})])],
['毒割合0が既定6%に化ける', remoteTeam([remoteFighter({ skills: [skill({ poisonChance: 0.5, poisonPct: 0})]})])],
['やけど割合0が既定6%に化ける', remoteTeam([remoteFighter({ skills: [skill({ burnChance: 0.5, burnPct: 0})]})])],
['蘇生割合0でHP1復活になる', remoteTeam([remoteFighter({ skills: [skill({ role: 'revive', targetMode: 'faintedAll', revivePct: 0})]})])],
['ため倍率0で即時攻撃になる', remoteTeam([remoteFighter({ skills: [skill({ chargeMult: 0})]})])],
['かばう倍率0でダメージ1固定になる', remoteTeam([remoteFighter({ skills: [skill({ role: 'buff', targetMode: 'allyAll', coverTurns: 2, coverMult: 0})]})])],
['攻撃バフ倍率が1未満 (向きが逆)', remoteTeam([remoteFighter({ skills: [skill({ role: 'buff', targetMode: 'allyAll', atkBuffMult: 0.5, buffTurns: 3})]})])],
['防御バフ倍率が1超 (向きが逆)', remoteTeam([remoteFighter({ skills: [skill({ role: 'buff', targetMode: 'allyAll', defBuffMult: 1.5, buffTurns: 3})]})])],
['防御デバフ倍率が1未満 (向きが逆)', remoteTeam([remoteFighter({ skills: [skill({ role: 'debuff', defDebuffMult: 0.5, debuffTurns: 2})]})])],
['速さデバフ倍率が1超 (向きが逆)', remoteTeam([remoteFighter({ skills: [skill({ role: 'debuff', spdDebuffMult: 1.5, debuffTurns: 2})]})])],
['属性が無い', remoteTeam([remoteFighter({ element: undefined})])],
['モデルが無い (名前から推測させない)', remoteTeam([remoteFighter({ model: undefined})])],
['モデル偽装: 別名なのにうに大王モデル', remoteTeam([remoteFighter({
name: 'ただのキャラ', element: 'fire',
model: { kind: 'monster', typeName: 'うに大王', evolved: false},
})])],
['モデル偽装: うに大王名でも属性が違う', remoteTeam([remoteFighter({
name: 'うに大王', element: 'fire',
model: { kind: 'monster', typeName: 'うに大王', evolved: false},
})])],
['cleanseの不正値', remoteTeam([remoteFighter({ skills: [skill({ role: 'buff', targetMode: 'allyAll', cleanse: 'everything'})]})])],
];
for (const [label, data] of badCases) {
assert.throws(() => api.pvpReadRemoteTeam(data), /正しくありません/, `検証漏れを塞ぐ: ${label}`);
}

// 本物のうに大王 (名前・属性・モデルが一致) は通り、とげの反撃も付く
const uni = api.pvpReadRemoteTeam(remoteTeam([remoteFighter({
name: '深海のうに大王', element: 'water',
model: { kind: 'monster', typeName: 'うに大王', evolved: true},
})]));
assert.equal(uni.fighters[0].name, '深海のうに大王', '本物のうに大王は通る');

// 解決側でも、名前・属性が合わないモデル偽装にはとげが付かない
const fake = resolve(
state([fighter('攻撃役', { atk: 10, spd: 20, hp: 1000, maxHp: 1000})],
[fighter('ただのキャラ', { element: 'fire', hp: 1000, maxHp: 1000, model: { kind: 'monster', typeName: 'うに大王', evolved: false}})]),
[{ fighterIdx: 0, type: 'attack', targetIdx: 0}],
[{ fighterIdx: 0, type: 'defend'}],
777,
);
assert.ok(!fake.events.some((e) => e.moveName === 'とげの反撃'), 'モデル偽装ではとげの反撃が付かない');
const real = resolve(
state([fighter('攻撃役', { atk: 10, spd: 20, hp: 1000, maxHp: 1000})],
[fighter('うに大王', { element: 'water', hp: 1000, maxHp: 1000, model: { kind: 'monster', typeName: 'うに大王', evolved: false}})]),
[{ fighterIdx: 0, type: 'attack', targetIdx: 0}],
[{ fighterIdx: 0, type: 'defend'}],
777,
);
assert.ok(real.events.some((e) => e.moveName === 'とげの反撃'), '本物のうに大王にはとげの反撃が付く');
}

/* ---------- 5a. 毒/やけどの実量表示 ---------- */
{
const s = state(
[fighter('毒役', { hp: 3, dotTurns: 2, dotPctPerTurn: 0.06, dotLabel: 'どく'}),
fighter('やけど役', { hp: 1, dotTurns: 2, dotPctPerTurn: 0.06, dotLabel: 'やけど'})],
[fighter('相手')],
);
const result = resolve(
s,
[{ fighterIdx: 0, type: 'defend'}, { fighterIdx: 1, type: 'defend'}],
[{ fighterIdx: 0, type: 'defend'}],
999,
);
const poison = result.events.find((e) => e.type === 'poison' && e.fighterIdx === 0);
const burn = result.events.find((e) => e.type === 'poison' && e.fighterIdx === 1);
assert.equal(poison.damage, 2, '毒は名目6でなく実際に減った2を表示する (HP1で止まる)');
assert.equal(burn.damage, 0, 'HP1のやけどは実量0を表示する');
assert.equal(result.state.parent.fighters[0].hp, 1);
assert.match(onlineRoomSource, /たえている/, '実量0のときは耐えている文にする');
assert.match(coopBattleSource, /bossHpBeforeDot - state\.bossHp/, '協力ボスの毒も実量表示');
assert.match(coopBattleSource, /minionHpBeforeDot - m\.hp/, '協力しもべの毒も実量表示');
}

/* ---------- 5b. こんらん/おこり + ぼうぎょで軽減だけ残らない ---------- */
{
// おこり: ぼうぎょを送っても構えは付かず、後続の攻撃は軽減されない
const anger = resolve(
state([fighter('おこり役', { angerTurns: 2, hp: 1000, maxHp: 1000, spd: 20})],
[fighter('遅い攻撃役', { atk: 100, spd: 1})]),
[{ fighterIdx: 0, type: 'defend'}],
[{ fighterIdx: 0, type: 'attack', targetIdx: 0}],
4242,
);
const angerHit = anger.events.find((e) => e.type === 'damage' && e.side === 'child');
assert.ok(angerHit.damage >= 100, `おこり+ぼうぎょで軽減が残らない (damage=${angerHit.damage})`);

// こんらん: 発動したらその後の攻撃は軽減されない
let checked = false;
for (let seed = 1; seed < 200 &&!checked; seed++) {
const result = resolve(
state([fighter('こんらん役', { confuseTurns: 2, hp: 1000, maxHp: 1000, spd: 20, atk: 1})],
[fighter('遅い攻撃役', { atk: 100, spd: 1})]),
[{ fighterIdx: 0, type: 'defend'}],
[{ fighterIdx: 0, type: 'attack', targetIdx: 0}],
seed,
);
if (!result.events.some((e) => e.forced === 'confuse')) continue;
const hit = result.events.find((e) => e.type === 'damage' && e.side === 'child');
assert.ok(hit.damage >= 100, `こんらん発動後はぼうぎょ軽減が残らない (damage=${hit.damage})`);
checked = true;
}
assert.ok(checked, 'こんらん発動ケースを再現できた');
}

/* ---------- 5c. バッジ表示 (残りターンの実値・ぼうぎょ中・足止め) ---------- */
{
const buffSkill = {
id: 'buff', name: 'buff', element: 'nature', dmgMult: 0, critChance: 0, mpCost: 5,
role: 'buff', targetMode: 'allyAll', atkBuffMult: 1.2, buffTurns: 3,
};
const result = resolve(
state([fighter('バフ役', { spd: 20, skills: [buffSkill], atkBuffMult: 1.5, atkBuffTurns: 5})],
[fighter('相手')]),
[{ fighterIdx: 0, type: 'skill', skillId: 'buff'}],
[{ fighterIdx: 0, type: 'defend'}],
31337,
);
const buffEvent = result.events.find((e) => e.type === 'buff' && e.stat === 'atk');
assert.equal(buffEvent.effectTurns, 5, 'バッジ用イベントは合流後の残りターン実値を持つ (近似でない)');
assert.equal(buffEvent.effectMult, 1.5, 'バッジ用イベントは合流後の倍率実値を持つ');

const bindSkill = {
id: 'bind', name: 'bind', element: 'nature', dmgMult: 0, critChance: 0, mpCost: 5,
role: 'debuff', targetMode: 'enemy', bindTarget: true, bindTurns: 3, hitRate: 1,
};
const bindResult = resolve(
state([fighter('足止め役', { spd: 20, skills: [bindSkill]})], [fighter('相手')]),
[{ fighterIdx: 0, type: 'skill', targetIdx: 0, skillId: 'bind'}],
[{ fighterIdx: 0, type: 'defend'}],
2222,
);
const bindEvent = bindResult.events.find((e) => e.type === 'debuff' && e.stat === 'bind');
assert.equal(bindEvent.effectTurns, 3, '足止めイベントは残り回数の実値を持つ');

const badges = api.pvpStatusBadges(fighter('表示', {
defending: true, bound: false, boundTurns: 2,
defBuffTurns: 2, defBuffMult: 1.4,
}));
assert.ok(badges.some((b) => b.label === 'ぼうぎょ中'), 'ぼうぎょ中バッジが出る');
assert.ok(badges.some((b) => b.label === '足止め' && b.turns === 2),
'bound=falseでも残り回数があれば足止めバッジが出る');
assert.ok(badges.some((b) => b.label === '守' && b.kind === 'debuff' && b.dir === 'down'),
'防御倍率が1超なら守ダウン表示になる');
assert.match(onlineRoomSource, /event\.effectTurns/, '再生側バッジはイベントの実値を使う');
}

/* ---------- 5d. アリーナ編成タブの表示と登録内容 ---------- */
{
const start = onlineHubSource.indexOf('function onlineArenaMyPartyCards');
const end = onlineHubSource.indexOf('function onlineArenaMyBattleCards');
assert.ok(start >= 0 && end > start, '編成タブのカード生成がある');
const block = onlineHubSource.slice(start, end);
assert.match(block, /TRAINER/, '編成タブに主人公も出す (登録内容と一致)');
assert.match(block, /maxHp/, '編成タブは全快登録に合わせて最大HPで出す');
assert.doesNotMatch(block, /f\.hp \?\?/, '編成タブに現在HPを出さない (登録は全快)');
assert.match(onlineHubSource, /主人公と仲間編成が全快で登録されます/,
'編成タブの説明が登録内容 (主人公+全快) と一致する');
}

/* ---------- 5e. 先攻表示の速さ式が実戦 (getSpeed) と一致 ---------- */
{
const start = onlineHubSource.indexOf('function onlineArenaFighterSpeed');
const end = onlineHubSource.indexOf('function onlineArenaMemberSpeed');
assert.ok(start >= 0 && end > start, '先攻表示の速さ計算がある');
const fnSource = transformSync('online-hub.ts', onlineHubSource.slice(start, end)).code;
// 実戦 getSpeed (battle-scene.ts): 主人公 14+eatenBonus.spd、
// 仲間 (6+atk*0.9+お絵かき上乗せ)*鮮度spdMult。乱数+0〜2だけ表示では省く。
const speedOf = new Function(
'eatenBonus', 'getFreshnessEffects', 'window',
`${fnSource}; return onlineArenaFighterSpeed;`,
)({ spd: 5}, (f) => ({ spdMult: f.freshnessSpdMult?? 1}), {});
assert.equal(speedOf({ isTrainer: true}), 19, '主人公は食べた仲間のすばやさ分を含む');
assert.equal(
speedOf({ atk: 10, freshnessSpdMult: 0.6}),
(6 + 10 * 0.9) * 0.6,
'仲間は鮮度のすばやさ倍率を含む',
);
assert.equal(
speedOf({ atk: 10, spdBuffTurns: 3, spdBuffMult: 1.5}),
6 + 10 * 0.9,
'戦闘開始で消えるすばやさバフは先攻表示に入れない',
);
}

console.log('night battle loop3 pvp tests passed');
