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
};
vm.createContext(context);
vm.runInContext(
  `${transformSync('pvp-battle.ts', source).code}\nthis.api = { resolvePvpRound, pvpRoundSeed, pvpBuildModelDescriptor };`,
  context,
);
const { resolvePvpRound: resolve, pvpRoundSeed, pvpBuildModelDescriptor } = context.api;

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

console.log('PvP battle tests passed');
