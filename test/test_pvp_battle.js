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
    skills: [{ id: 'flame', name: 'flame', element: 'fire', dmgMult: 1, critChance: 0, mpCost: 3 }],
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
assert.throws(
  () => resolve(initial, [], childAction, 1),
  /one action per living fighter/,
);

/* ---------- とくぎ倍率: 共通定数 SKILL_ATTACK_POWER_BONUS と STAB の厳密検証 ---------- */
assert.match(source, /skill\.dmgMult \* SKILL_ATTACK_POWER_BONUS \* ELEMENT_ATK_STAB/,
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
      [fighter('stab user', { skills: [{ id: 'flame2', name: 'flame2', element: 'fire', dmgMult: 2, critChance: 0, mpCost: 3 }] })],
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
          { id: 'ultimate', name: 'ultimate', element: 'dark', dmgMult: 1, critChance: 0, mpCost: 12 },
          { id: 'だいばくはつ', name: 'だいばくはつ', element: 'fire', dmgMult: 1.15, critChance: 0, mpCost: 12 },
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

console.log('PvP battle tests passed');
