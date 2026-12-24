const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { transformSync } = require('rolldown/experimental');

const battleSceneSource = fs.readFileSync(path.join(__dirname, '..', 'js', 'battle-scene.ts'), 'utf8');
const styleSource = fs.readFileSync(path.join(__dirname, '..', 'css', 'style.css'), 'utf8');
assert.match(battleSceneSource, /classList\.add\('room-battle-presentation'\)/);
assert.match(battleSceneSource, /classList\.remove\('room-battle-presentation'\)/);
assert.match(styleSource, /#battle-stage-wrap\.room-battle-presentation #enemy-hp-float\s*\{\s*display:\s*none\s*!important;/);

const source = fs.readFileSync(path.join(__dirname, '..', 'js', 'pvp-battle.ts'), 'utf8');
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
vm.runInContext(
  `${transformSync('pvp-battle.ts', source).code}\nthis.api = { resolvePvpRound, pvpRoundSeed, pvpBuildModelDescriptor, PVP_MAX_ROUNDS };`,
  context,
);
const { resolvePvpRound: resolve, pvpRoundSeed, pvpBuildModelDescriptor, PVP_MAX_ROUNDS } = context.api;

function fighter(name, overrides = {}) {
  return {
    name,
    element: 'nature',
    hp: 100,
    maxHp: 100,
    mp: 20,
    maxMp: 20,
    atk: 10,
    spd: 10,
    critChance: 0,
    skills: [],
    ...overrides,
  };
}

function state(parentFighters, childFighters) {
  return {
    parent: { name: 'parent', fighters: parentFighters },
    child: { name: 'child', fighters: childFighters },
    round: 1,
  };
}

const initial = state([fighter('A')], [fighter('B')]);
const parentAction = [{ fighterIdx: 0, type: 'attack', targetIdx: 0 }];
const childAction = [{ fighterIdx: 0, type: 'attack', targetIdx: 0 }];
const unchanged = JSON.stringify(initial);
const first = resolve(initial, parentAction, childAction, 123456);
const repeated = resolve(initial, parentAction, childAction, 123456);
assert.deepEqual(JSON.parse(JSON.stringify(first)), JSON.parse(JSON.stringify(repeated)));
assert.equal(JSON.stringify(initial), unchanged, 'resolution must not mutate the input state');
assert.equal(pvpRoundSeed(0x12345678, 0x87654321, 4), (((0x12345678 ^ 0x87654321) + 4) >>> 0));
assert.equal(first.events.find((event) => event.type === 'damage').actionType, 'attack');
assert.deepEqual(
  JSON.parse(JSON.stringify(pvpBuildModelDescriptor({
    name: 'trainer',
    isTrainer: true,
    appearance: 'cap',
    gender: 'girl',
    skin: 'm',
  }))),
  { kind: 'trainer', appearance: 'cap', gender: 'girl', skin: 'm' },
);
assert.deepEqual(
  JSON.parse(JSON.stringify(pvpBuildModelDescriptor({
    name: 'evolved',
    typeRef: { name: 'チョコドロップ' },
    evolved: true,
  }))),
  { kind: 'monster', typeName: 'チョコドロップ', evolved: true },
);
const modelRound = resolve(
  state([fighter('trainer', {
    model: { kind: 'trainer', appearance: 'cap', gender: 'girl', skin: 'm' },
  })], [fighter('opponent')]),
  parentAction,
  childAction,
  123,
);
assert.deepEqual(
  JSON.parse(JSON.stringify(modelRound.state.parent.fighters[0].model)),
  { kind: 'trainer', appearance: 'cap', gender: 'girl', skin: 'm' },
  '3D model identity must survive deterministic round resolution',
);

const parentWinsTie = resolve(
  state([fighter('fast parent', { hp: 1, atk: 100 })], [fighter('fast child', { hp: 1, atk: 100 })]),
  parentAction,
  childAction,
  7,
);
assert.equal(parentWinsTie.state.winner, 'parent', 'the parent acts first when speeds tie');
assert.equal(parentWinsTie.state.child.fighters[0].hp, 0);

const defending = resolve(
  state([fighter('attacker', { atk: 20, spd: 20 })], [fighter('defender', { spd: 1 })]),
  parentAction,
  [{ fighterIdx: 0, type: 'defend' }],
  987,
);
const defenseDamage = defending.events.find((event) => event.type === 'damage').damage;
assert.ok(defenseDamage > 0 && defenseDamage <= 13, 'defending halves incoming damage');

const skillState = state(
  [fighter('fire user', {
    skills: [{ id: 'flame', name: 'flame', element: 'fire', dmgMult: 1, critChance: 0, mpCost: 3, role: 'attack', targetMode: 'enemy' }],
  })],
  [fighter('nature target')],
);
const skilled = resolve(
  skillState,
  [{ fighterIdx: 0, type: 'skill', skillId: 'flame', targetIdx: 0 }],
  childAction,
  99,
);
const skillDamage = skilled.events.find((event) => event.type === 'damage');
assert.equal(skillDamage.affinity, 1.5);
assert.equal(skilled.state.parent.fighters[0].mp, 17);
assert.ok(resolve(initial, [], childAction, 1).state, '欠落cmdはぼうぎょに丸めて中断しない');

/* ---------- とくぎ倍率: 共通定数 SKILL_ATTACK_POWER_BONUS と STAB の厳密検証 ---------- */
assert.match(source, /baseMult \* SKILL_ATTACK_POWER_BONUS \* ELEMENT_ATK_STAB/,
  '対戦のとくぎ倍率は共通定数 SKILL_ATTACK_POWER_BONUS と STAB を使う');
assert.doesNotMatch(source, /dmgMult \* 1\.3/, '対戦側に 1.3 の複写が残っていない');
// pvpRandom と同じ xorshift を再現し、シード固定でダメージを厳密に予測する
function testRandom(seed) {
  let value = seed >>> 0;
  if (value === 0) value = 0x9e3779b9;
  return () => {
    value ^= value << 13;
    value ^= value >>> 17;
    value ^= value << 5;
    return (value >>> 0) / 0x100000000;
  };
}
{
  const rng = testRandom(4242);
  const base = Math.max(1, Math.round(10 + rng() * 5));
  // 相性1.5 × (倍率2 × 共通定数1.3 × STAB1.25)。相手はぼうぎょしているので最後に半減する
  const expected = Math.max(1, Math.round(Math.max(1, Math.round(base * 1.5 * (2 * 1.3 * 1.25))) * 0.5));
  const result = resolve(
    state(
      [fighter('stab user', { skills: [{ id: 'flame2', name: 'flame2', element: 'fire', dmgMult: 2, critChance: 0, mpCost: 3, role: 'attack', targetMode: 'enemy' }] })],
      [fighter('nature target')],
    ),
    [{ fighterIdx: 0, type: 'skill', skillId: 'flame2', targetIdx: 0 }],
    [{ fighterIdx: 0, type: 'defend' }],
    4242,
  );
  const dmgEvent = result.events.find((event) => event.type === 'damage');
  assert.equal(dmgEvent.damage, expected, 'とくぎダメージ = 基礎 × 相性 × dmgMult × 1.3 × STAB1.25');
}

/* ---------- 技を2つ持つキャラは、2つ目も id 指定で使える (ボス級の属性とくぎ用) ---------- */
{
  const twoSkills = resolve(
    state(
      [fighter('boss ally', {
        skills: [
          { id: 'ultimate', name: 'ultimate', element: 'dark', dmgMult: 1, critChance: 0, mpCost: 12, role: 'attack', targetMode: 'enemy' },
          { id: 'だいばくはつ', name: 'だいばくはつ', element: 'fire', dmgMult: 1.15, critChance: 0, mpCost: 12, role: 'attack', targetMode: 'enemy' },
        ],
      })],
      [fighter('target')],
    ),
    [{ fighterIdx: 0, type: 'skill', skillId: 'だいばくはつ', targetIdx: 0 }],
    [{ fighterIdx: 0, type: 'defend' }],
    77,
  );
  const secondEvent = twoSkills.events.find((event) => event.type === 'damage');
  assert.equal(secondEvent.moveName, 'だいばくはつ', '2つ目の技 (属性とくぎ) が選べる');
  assert.equal(twoSkills.state.parent.fighters[0].mp, 8, '2つ目の技のMPが消費される');
}

/* ---------- ラウンド上限の決着ルール (膠着対策) ---------- */
assert.equal(PVP_MAX_ROUNDS, 50, 'ラウンド上限は50');
const defendAction = [{ fighterIdx: 0, type: 'defend' }];
function playRounds(initialState, rounds, parentActs, childActs) {
  let current = initialState;
  let result = null;
  for (let i = 0; i < rounds; i++) {
    result = resolve(current, parentActs, childActs, 1000 + i);
    current = result.state;
    if (current.winner) break;
  }
  return result;
}
{
  // 両者ぼうぎょ継続: 上限までは決着せず、上限で残HP割合の高い側 (child) の勝ち
  const stalemate = state([fighter('P', { hp: 80 })], [fighter('C', { hp: 100 })]);
  const beforeLimit = playRounds(stalemate, PVP_MAX_ROUNDS - 1, defendAction, defendAction);
  assert.equal(beforeLimit.state.winner, undefined, '上限の手前では決着しない');
  assert.equal(beforeLimit.state.round, PVP_MAX_ROUNDS, 'ラウンド数が上限に到達');
  const atLimit = resolve(beforeLimit.state, defendAction, defendAction, 9999);
  assert.equal(atLimit.state.winner, 'child', '残HP割合が高い側の勝ち');
  const resultEvent = atLimit.events.find((event) => event.type === 'result');
  assert.equal(resultEvent.roundLimit, true, '結果イベントにラウンド上限決着の印が付く');
}
{
  // 残HP割合が同点なら引き分け
  const tied = state([fighter('P', { hp: 50 })], [fighter('C', { hp: 50 })]);
  const tiedResult = playRounds(tied, PVP_MAX_ROUNDS, defendAction, defendAction);
  assert.equal(tiedResult.state.winner, 'draw', '残HP割合が同点なら引き分け');
  assert.equal(tiedResult.events.find((event) => event.type === 'result').roundLimit, true);
}
{
  // 割合判定は「合計」: 2体編成の合計が上回れば勝ち
  const multi = state(
    [fighter('P', { hp: 60 })],
    [fighter('C1', { hp: 40 }), fighter('C2', { hp: 40 })],
  );
  const multiResult = playRounds(
    multi, PVP_MAX_ROUNDS,
    defendAction,
    [{ fighterIdx: 0, type: 'defend' }, { fighterIdx: 1, type: 'defend' }],
  );
  assert.equal(multiResult.state.winner, 'child', '残HP割合の合計が高い側の勝ち (0.6 < 0.4+0.4)');
}
{
  // 上限前に全滅で決着した場合は roundLimit の印は付かない
  const quick = resolve(
    state([fighter('strong', { atk: 500 })], [fighter('weak', { hp: 10 })]),
    parentAction, childAction, 5,
  );
  assert.equal(quick.state.winner, 'parent');
  assert.equal(quick.events.find((event) => event.type === 'result').roundLimit, undefined);
}
{
  // 2026/12/07 補助技対応: 両者が回復だけを繰り返しても膠着せず、
  // ラウンド上限で残HP割合判定により決着する
  const healSkill = {
    id: 'いやしのしずく', name: 'いやしのしずく', element: 'water',
    dmgMult: 0, critChance: 0, mpCost: 0, role: 'heal', targetMode: 'allyAll', healPct: 0.32,
  };
  const healAction = [{ fighterIdx: 0, type: 'skill', skillId: 'いやしのしずく' }];
  const healLoop = state(
    [fighter('P', { hp: 40, skills: [healSkill] })],
    [fighter('C', { hp: 90, skills: [healSkill] })],
  );
  const healed = resolve(healLoop, healAction, healAction, 42);
  assert.ok(healed.events.some((event) => event.type === 'heal'), '回復技が発動して heal イベントが出る');
  assert.ok(healed.state.parent.fighters[0].hp > 40, '回復でHPが増える');
  const healResult = playRounds(healLoop, PVP_MAX_ROUNDS + 5, healAction, healAction);
  assert.ok(healResult.state.winner, '回復の繰り返しでも勝者が決まる');
  assert.equal(healResult.events.find((event) => event.type === 'result').roundLimit, true,
    '回復膠着はラウンド上限で決着する');
}
{
  // 2026/12/07 補助技対応: 蘇生技で倒れた味方が復活し、蘇生の繰り返しでも決着する
  const reviveSkill = {
    id: 'せいなるひかり', name: 'せいなるひかり', element: 'light',
    dmgMult: 0, critChance: 0, mpCost: 0, role: 'revive', targetMode: 'faintedAll', revivePct: 0.55,
  };
  const reviveState = state(
    [fighter('P1', { skills: [reviveSkill] }), fighter('P2', { hp: 0 })],
    [fighter('C1', { skills: [reviveSkill] }), fighter('C2', { hp: 0 })],
  );
  // 生存者ぶんだけ行動を出す (蘇生後は2人ぶんになる)
  const reviveActs = (team) => team.fighters
    .map((f, idx) => (f.hp > 0
      ? (idx === 0 ? { fighterIdx: 0, type: 'skill', skillId: 'せいなるひかり' } : { fighterIdx: idx, type: 'defend' })
      : null))
    .filter(Boolean);
  const revived = resolve(reviveState, reviveActs(reviveState.parent), reviveActs(reviveState.child), 77);
  assert.ok(revived.events.some((event) => event.type === 'revive'), '蘇生技が発動して revive イベントが出る');
  assert.equal(revived.state.parent.fighters[1].hp, 55, '蘇生で最大HPの55%で復活する');
  let reviveCurrent = reviveState;
  let reviveResult = null;
  for (let i = 0; i < PVP_MAX_ROUNDS + 5; i++) {
    reviveResult = resolve(reviveCurrent, reviveActs(reviveCurrent.parent), reviveActs(reviveCurrent.child), 500 + i);
    reviveCurrent = reviveResult.state;
    if (reviveCurrent.winner) break;
  }
  assert.ok(reviveResult.state.winner, '蘇生の繰り返しでも勝者が決まる');
}

/* ---------- 補助技 (2026/12/07): 回復・蘇生・バフ・デバフ・挑発・状態異常 ---------- */

const healAllSkill = { id: 'いやしのしずく', name: 'いやしのしずく', element: 'water', dmgMult: 0, critChance: 0, mpCost: 9, role: 'heal', targetMode: 'allyAll', healPct: 0.32 };
const healSingleSkill = { id: 'ドーナツヒール', name: 'ドーナツヒール', element: 'water', dmgMult: 0, critChance: 0, mpCost: 7, role: 'heal', targetMode: 'ally', healPct: 0.3 };
const reviveAllSkill = { id: 'せいなるひかり', name: 'せいなるひかり', element: 'light', dmgMult: 0, critChance: 0, mpCost: 13, role: 'revive', targetMode: 'faintedAll', revivePct: 0.55 };
const reviveSingleSkill = { id: 'プレッツェル蘇生', name: 'プレッツェル蘇生', element: 'light', dmgMult: 0, critChance: 0, mpCost: 10, role: 'revive', targetMode: 'fainted', revivePct: 0.5 };
const defBuffSkill = { id: 'みどりのまもり', name: 'みどりのまもり', element: 'nature', dmgMult: 0, critChance: 0, mpCost: 9, role: 'buff', targetMode: 'allyAll', defBuffMult: 0.7, buffTurns: 3 };
const atkBuffSkill = { id: '応援', name: '応援', element: 'nature', dmgMult: 0, critChance: 0, mpCost: 8, role: 'buff', targetMode: 'allyAll', atkBuffMult: 1.4, buffTurns: 2 };
const debuffSkill = { id: 'のろいのことば', name: 'のろいのことば', element: 'dark', dmgMult: 0, critChance: 0, mpCost: 9, role: 'debuff', targetMode: 'enemy', atkDebuffMult: 0.6, debuffTurns: 2, hitRate: 1 };
const debuffMissSkill = { ...debuffSkill, id: '外れる呪い', name: '外れる呪い', hitRate: 0 };
const bindSkill = { id: 'もちもちバインド', name: 'もちもちバインド', element: 'nature', dmgMult: 0, critChance: 0, mpCost: 8, role: 'debuff', targetMode: 'enemy', bindTarget: true, hitRate: 1 };
const tauntSkill = { id: '挑発', name: '挑発', element: 'nature', dmgMult: 0, critChance: 0, mpCost: 6, role: 'taunt', targetMode: 'self', tauntTurns: 2, selfDefBuffMult: 0.7 };
const poisonSkill = { id: '毒針', name: '毒針', element: 'dark', dmgMult: 0, critChance: 0, mpCost: 8, role: 'debuff', targetMode: 'enemy', poisonChance: 1, poisonTurns: 3, poisonPct: 0.06, hitRate: 1 };

{
  // 全体回復: 生きている味方全員が最大HPの32%回復し、MPが減る
  const s = state(
    [fighter('healer', { skills: [healAllSkill], mp: 30 }), fighter('hurt', { hp: 40 })],
    [fighter('enemy')],
  );
  const r = resolve(s,
    [{ fighterIdx: 0, type: 'skill', skillId: 'いやしのしずく' }, { fighterIdx: 1, type: 'defend' }],
    defendAction, 42);
  assert.equal(r.state.parent.fighters[1].hp, 72, '全体回復で味方のHPが32回復する');
  assert.equal(r.state.parent.fighters[0].mp, 21, '回復技でMPが減る');
  // loop29追随: loop28で満タン対象ごとの0回復イベントを出さなくなったため、
  // 満タンの術者分は無く、実際に回復した味方の1件だけになる
  assert.equal(r.events.filter((e) => e.type === 'heal').length, 1, '回復イベントが実際に回復した味方ごとに起きる');
  assert.ok(r.events.some((e) => e.type === 'skill' && e.mpCost === 9), '技使用イベントに消費MPが付く');
}
{
  // 単体回復: 選んだ味方だけが回復する
  const s = state(
    [fighter('healer', { skills: [healSingleSkill], mp: 30 }), fighter('hurt', { hp: 40 }), fighter('hurt2', { hp: 40 })],
    [fighter('enemy')],
  );
  const r = resolve(s,
    [{ fighterIdx: 0, type: 'skill', skillId: 'ドーナツヒール', targetIdx: 2 }, { fighterIdx: 1, type: 'defend' }, { fighterIdx: 2, type: 'defend' }],
    defendAction, 42);
  assert.equal(r.state.parent.fighters[2].hp, 70, '単体回復で選んだ味方が回復する');
  assert.equal(r.state.parent.fighters[1].hp, 40, '選ばれなかった味方は回復しない');
}
{
  // 全体蘇生: たおれた味方全員がHP55%で復活する
  const s = state(
    [fighter('reviver', { skills: [reviveAllSkill], mp: 30 }), fighter('down1', { hp: 0 }), fighter('down2', { hp: 0, maxHp: 200 })],
    [fighter('enemy')],
  );
  const r = resolve(s,
    [{ fighterIdx: 0, type: 'skill', skillId: 'せいなるひかり' }],
    defendAction, 42);
  assert.equal(r.state.parent.fighters[1].hp, 55, '全体蘇生で味方がHP55%で復活する');
  assert.equal(r.state.parent.fighters[2].hp, 110, '全体蘇生は最大HP比で復活する');
  assert.equal(r.events.filter((e) => e.type === 'revive').length, 2, '蘇生イベントが2件起きる');
}
{
  // 単体蘇生: 選んだ1人だけ復活する
  const s = state(
    [fighter('reviver', { skills: [reviveSingleSkill], mp: 30 }), fighter('down1', { hp: 0 }), fighter('down2', { hp: 0 })],
    [fighter('enemy')],
  );
  const r = resolve(s,
    [{ fighterIdx: 0, type: 'skill', skillId: 'プレッツェル蘇生', targetIdx: 2 }],
    defendAction, 42);
  assert.equal(r.state.parent.fighters[2].hp, 50, '単体蘇生で選んだ味方が復活する');
  assert.equal(r.state.parent.fighters[1].hp, 0, '選ばれなかった味方は復活しない');
}
{
  // 防御バフ: 被ダメージが減り、使ったラウンドを含めて3ラウンドで切れる
  const s = state(
    [fighter('buffer', { skills: [defBuffSkill], mp: 30, spd: 20 })],
    [fighter('attacker', { atk: 20, spd: 5 })],
  );
  const buffAction = [{ fighterIdx: 0, type: 'skill', skillId: 'みどりのまもり' }];
  const r1 = resolve(s, buffAction, parentAction, 7);
  const dmg1 = r1.events.find((e) => e.type === 'damage').damage;
  const r2 = resolve(r1.state, defendAction, parentAction, 8);
  const dmg2 = r2.events.find((e) => e.type === 'damage').damage;
  assert.ok(dmg1 < 20 && dmg2 < 20, '防御バフ中は被ダメージが減る (ぼうぎょ中でもバフが重なる)');
  // バフなし・同じシードのぼうぎょと比べる (乱数の消費順が同じになる条件)
  const plain = resolve(s, defendAction, parentAction, 8);
  const plainDmg = plain.events.find((e) => e.type === 'damage').damage;
  assert.ok(dmg2 < plainDmg, '防御バフで被ダメージが通常より小さい');
  const r3 = resolve(r2.state, defendAction, parentAction, 9);
  assert.equal(r3.state.parent.fighters[0].defBuffTurns, 0, '防御バフは3ラウンドで切れる');
}
{
  // 攻撃バフ: 与ダメージが増える
  const s = state(
    [fighter('buffer', { skills: [atkBuffSkill], mp: 30, spd: 20, atk: 20 })],
    [fighter('target', { hp: 500, maxHp: 500, spd: 5 })],
  );
  const r1 = resolve(s, [{ fighterIdx: 0, type: 'skill', skillId: '応援' }], defendAction, 11);
  const r2 = resolve(r1.state, parentAction, defendAction, 11);
  const buffed = r2.events.find((e) => e.type === 'damage').damage;
  const plain = resolve(s, parentAction, defendAction, 11);
  const plainDmg = plain.events.find((e) => e.type === 'damage').damage;
  assert.ok(buffed > plainDmg, '攻撃バフで与ダメージが増える');
}
{
  // 攻撃デバフ: 相手の与ダメージが減る。命中率0なら外れる
  const s = state(
    [fighter('debuffer', { skills: [debuffSkill], mp: 30, spd: 20 })],
    [fighter('attacker', { atk: 20, spd: 5 })],
  );
  const r = resolve(s, [{ fighterIdx: 0, type: 'skill', skillId: 'のろいのことば', targetIdx: 0 }], parentAction, 13);
  assert.equal(r.state.child.fighters[0].atkDebuffTurns, 1, 'デバフは使ったラウンドを数えて残り1ターンになる');
  assert.ok(r.events.some((e) => e.type === 'debuff' && e.stat === 'atkDown'), '攻撃力低下イベントが起きる');
  // 次ラウンド同士で比べる (乱数の消費順がそろう)
  const r2 = resolve(r.state, defendAction, parentAction, 14);
  const plain2 = resolve(s, defendAction, parentAction, 14);
  assert.ok(
    r2.events.find((e) => e.type === 'damage').damage < plain2.events.find((e) => e.type === 'damage').damage,
    '攻撃デバフで相手の与ダメージが減る',
  );
  const missState = state(
    [fighter('debuffer', { skills: [debuffMissSkill], mp: 30, spd: 20 })],
    [fighter('attacker', { atk: 20, spd: 5 })],
  );
  const miss = resolve(missState, [{ fighterIdx: 0, type: 'skill', skillId: '外れる呪い', targetIdx: 0 }], parentAction, 13);
  assert.ok(miss.events.some((e) => e.type === 'miss'), '命中率0のデバフは外れる');
  assert.equal(miss.state.child.fighters[0].atkDebuffTurns || 0, 0, '外れたデバフは付かない');
}
{
  // 足止め: 次の行動を1回飛ばして解除される
  const s = state(
    [fighter('binder', { skills: [bindSkill], mp: 30, spd: 20 })],
    [fighter('victim', { atk: 20, spd: 5 })],
  );
  const r1 = resolve(s, [{ fighterIdx: 0, type: 'skill', skillId: 'もちもちバインド', targetIdx: 0 }], parentAction, 17);
  assert.ok(r1.events.some((e) => e.type === 'skip' && e.stat === 'bind'), '足止めされた側は行動を飛ばす');
  assert.equal(r1.state.child.fighters[0].bound, false, '足止めは飛ばした時点で解除される');
  assert.equal(r1.state.parent.fighters[0].hp, 100, '足止め中は攻撃を受けない');
  const r2 = resolve(r1.state, defendAction, parentAction, 18);
  assert.ok(r2.state.parent.fighters[0].hp < 100, '解除後は攻撃できる');
}
{
  // 挑発: 通常攻撃は挑発中の者へ向き、攻撃技は向きが変わらない
  const s = state(
    [fighter('tank', { skills: [tauntSkill], mp: 30, spd: 20, hp: 500, maxHp: 500 }), fighter('fragile', { hp: 500, maxHp: 500 })],
    [fighter('attacker', { atk: 20, spd: 5, skills: [{ id: 'flame', name: 'flame', element: 'fire', dmgMult: 1, critChance: 0, mpCost: 3, role: 'attack', targetMode: 'enemy' }], mp: 30 })],
  );
  const r1 = resolve(s,
    [{ fighterIdx: 0, type: 'skill', skillId: '挑発' }, { fighterIdx: 1, type: 'defend' }],
    [{ fighterIdx: 0, type: 'attack', targetIdx: 1 }], 19);
  const dmg = r1.events.find((e) => e.type === 'damage');
  assert.equal(dmg.targetIdx, 0, '通常攻撃は挑発中の者へ向く');
  const r2 = resolve(r1.state,
    [defendAction[0], { fighterIdx: 1, type: 'defend' }],
    [{ fighterIdx: 0, type: 'skill', skillId: 'flame', targetIdx: 1 }], 20);
  const skillDmg = r2.events.find((e) => e.type === 'damage');
  assert.equal(skillDmg.targetIdx, 1, '攻撃技は挑発で向きが変わらない');
}
{
  // 毒: ラウンド終了時に最大HPの6%ダメージ、HP1で止まり、3ターンで切れる
  const s = state(
    [fighter('poisoner', { skills: [poisonSkill], mp: 30, spd: 20 })],
    [fighter('victim', { hp: 10, maxHp: 100, spd: 5 })],
  );
  const r1 = resolve(s, [{ fighterIdx: 0, type: 'skill', skillId: '毒針', targetIdx: 0 }], defendAction, 23);
  assert.ok(r1.events.some((e) => e.type === 'poison' && e.damage === 6), '毒はラウンド終了時に6ダメージ');
  assert.equal(r1.state.child.fighters[0].hp, 4, '毒ダメージがHPに反映される');
  const r2 = resolve(r1.state, defendAction, defendAction, 24);
  assert.equal(r2.state.child.fighters[0].hp, 1, '毒ではHP1で止まる (戦闘不能にならない)');
  const r3 = resolve(r2.state, defendAction, defendAction, 25);
  assert.equal(r3.state.child.fighters[0].dotTurns, 0, '毒は3ターンで切れる');
}
{
  // おこり: 指示した技ではなく通常攻撃になり、攻撃力が上がる
  const s = state(
    [fighter('angry', { angerTurns: 2, atk: 20, skills: [healAllSkill], mp: 30 })],
    [fighter('target', { hp: 500, maxHp: 500 })],
  );
  const r = resolve(s, [{ fighterIdx: 0, type: 'skill', skillId: 'いやしのしずく' }], defendAction, 29);
  const dmg = r.events.find((e) => e.type === 'damage');
  assert.equal(dmg.forced, 'anger', 'おこり中は通常攻撃に置き換わる');
  assert.equal(r.state.parent.fighters[0].mp, 30, 'おこり中は技のMPを消費しない');
}
{
  // にらみ: 行動できない
  const s = state(
    [fighter('glared', { glareTurns: 1, atk: 20 })],
    [fighter('target')],
  );
  const r = resolve(s, parentAction, defendAction, 31);
  assert.ok(r.events.some((e) => e.type === 'skip' && e.stat === 'glare'), 'にらみ中は行動できない');
  assert.equal(r.state.child.fighters[0].hp, 100, 'にらみ中は攻撃できない');
}
{
  // こんらん: 50%抽選で味方や自分を攻撃する (抽選に当たるシードを探して検証)
  let confused = null;
  for (let seed = 1; seed < 200 && !confused; seed++) {
    const s = state(
      [fighter('confused', { confuseTurns: 2, atk: 20 }), fighter('ally')],
      [fighter('enemy')],
    );
    const r = resolve(s,
      [{ fighterIdx: 0, type: 'attack', targetIdx: 0 }, { fighterIdx: 1, type: 'defend' }],
      defendAction, seed);
    if (r.events.some((e) => e.forced === 'confuse')) confused = r;
  }
  assert.ok(confused, 'こんらん抽選に当たるシードが存在する');
  const dmg = confused.events.find((e) => e.forced === 'confuse');
  assert.equal(dmg.targetSide, 'parent', 'こんらん攻撃は味方側へ向く');
  assert.equal(confused.state.child.fighters[0].hp, 100, 'こんらん攻撃は敵には当たらない');
}
{
  // 対象検証: 単体回復はたおれた味方を対象にできない
  const s = state(
    [fighter('healer', { skills: [healSingleSkill], mp: 30 }), fighter('down', { hp: 0 })],
    [fighter('enemy')],
  );
  assert.ok(resolve(s, [{ fighterIdx: 0, type: 'skill', skillId: 'ドーナツヒール', targetIdx: 1 }], defendAction, 37).state, '不正な単体回復はぼうぎょに丸める');
}
{
  // 蘇生の対象検証: 生きている味方を蘇生対象にすると弾かれる
  const s = state(
    [fighter('reviver', { skills: [reviveSingleSkill], mp: 30 }), fighter('alive')],
    [fighter('enemy')],
  );
  assert.ok(resolve(s, [{ fighterIdx: 0, type: 'skill', skillId: 'プレッツェル蘇生', targetIdx: 1 }, { fighterIdx: 1, type: 'defend' }], defendAction, 41).state, '不正な蘇生はぼうぎょに丸める');
}
{
  // 回復とぼうぎょの膠着でもラウンド上限で決着する (回復し続けても終わる)
  const s = state(
    [fighter('healer', { skills: [healAllSkill], mp: 100000, maxMp: 100000, hp: 90 })],
    [fighter('attacker', { atk: 5, hp: 100 })],
  );
  let current = s;
  let result = null;
  for (let i = 0; i < PVP_MAX_ROUNDS; i++) {
    result = resolve(current,
      [{ fighterIdx: 0, type: 'skill', skillId: 'いやしのしずく' }],
      parentAction, 2000 + i);
    current = result.state;
    if (current.winner) break;
  }
  assert.ok(current.winner, '回復し続けてもラウンド上限で決着する');
  assert.equal(current.round, PVP_MAX_ROUNDS + 1, '決着は上限ラウンドの解決で付く');
  assert.equal(result.events.find((e) => e.type === 'result').roundLimit, true, '上限判定の印が付く');
}
{
  // 補助技を含む解決も決定的 (同じ入力なら同じ結果)
  const s = state(
    [fighter('mix', { skills: [debuffSkill, healAllSkill], mp: 30, spd: 20 }), fighter('hurt', { hp: 50 })],
    [fighter('enemy', { atk: 15 })],
  );
  const acts = [{ fighterIdx: 0, type: 'skill', skillId: 'のろいのことば', targetIdx: 0 }, { fighterIdx: 1, type: 'defend' }];
  const a = resolve(s, acts, parentAction, 777);
  const b = resolve(s, acts, parentAction, 777);
  assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), '補助技の解決は決定的');
}

{
  // 2026/12/24: PvP表示中も素材・龍クリップは仮想時計(battleNow)で進める
  const common = fs.readFileSync(path.join(__dirname, '..', 'js', 'models-common.ts'), 'utf8');
  const dragon = fs.readFileSync(path.join(__dirname, '..', 'js', 'models-dragon-glb.ts'), 'utf8');
  const room = fs.readFileSync(path.join(__dirname, '..', 'js', 'online-room.ts'), 'utf8');
  assert.match(common, /isRoomBattlePresentationActive[\s\S]{0,200}battleNow/,
    'updateCharacterPresentationの戦闘表示中判定にPvP表示を含む');
  assert.match(dragon, /isRoomBattlePresentationActive/,
    'updateDragonMixerの戦闘表示中判定にPvP表示を含む');
  // 攻撃技の宣言では支援モーション・支援エフェクトを出さない(待ち・まねる合図は維持)
  assert.match(room, /skillRole !== 'attack' && typeof window\.triggerSupportSkillMotion/,
    'PvP攻撃宣言で支援モーションを呼ばない');
  assert.match(room, /skillRole !== 'attack' && typeof window\.spawnSupportSkillEffect/,
    'PvP攻撃宣言で支援エフェクトを呼ばない');
  assert.match(room, /pvpWaitForBattleTime\(850 \+ pvpSupportExtensionMs/,
    'PvP技宣言の待ち時間は従来どおり');
  assert.match(room, /event\.viaMimic && model[\s\S]{0,120}playMimicPose/,
    'まねる合図は従来どおり');
}

console.log('PvP battle tests passed');
