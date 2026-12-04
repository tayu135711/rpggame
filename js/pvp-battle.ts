type PvpSide = 'parent' | 'child';
type PvpActionType = 'attack' | 'skill' | 'defend';

interface PvpModelDescriptor {
  kind: 'trainer' | 'monster' | 'generic';
  typeName?: string;
  evolved?: boolean;
  appearance?: 'short' | 'cap' | 'ribbon';
  gender?: 'boy' | 'girl';
  skin?: string;
  color?: number;
}

interface PvpModelSource {
  name: string;
  isTrainer?: boolean;
  typeName?: string;
  typeRef?: { name?: string } | null;
  evolved?: boolean;
  appearance?: 'short' | 'cap' | 'ribbon';
  gender?: 'boy' | 'girl';
  skin?: string;
  color?: number;
}

function pvpBuildModelDescriptor(fighter: PvpModelSource): PvpModelDescriptor {
  if (fighter.isTrainer) {
    return {
      kind: 'trainer',
      appearance: fighter.appearance,
      gender: fighter.gender,
      skin: fighter.skin,
    };
  }
  const typeName = fighter.typeRef?.name || fighter.typeName;
  if (typeName) return { kind: 'monster', typeName, evolved: Boolean(fighter.evolved) };
  return {
    kind: 'generic',
    color: Number.isInteger(fighter.color) ? fighter.color : undefined,
  };
}

interface PvpSkill {
  id: string;
  name: string;
  element: ElementKey;
  dmgMult: number;
  critChance: number;
  mpCost: number;
}

interface PvpFighter {
  name: string;
  element: ElementKey;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  atk: number;
  spd: number;
  critChance: number;
  skills: PvpSkill[];
  model?: PvpModelDescriptor;
  defending?: boolean;
}

interface PvpTeam {
  name: string;
  fighters: PvpFighter[];
}

interface PvpBattleState {
  parent: PvpTeam;
  child: PvpTeam;
  round: number;
  winner?: PvpSide | 'draw';
}

interface PvpAction {
  fighterIdx: number;
  type: PvpActionType;
  targetIdx?: number;
  skillId?: string;
}

interface PvpEvent {
  type: 'defend' | 'damage' | 'faint' | 'result';
  side: PvpSide;
  fighterIdx: number;
  targetIdx?: number;
  damage?: number;
  critical?: boolean;
  affinity?: number;
  moveName?: string;
  /** 技を使ったときに消費したMP(画面のMPゲージを減らす表示用。勝敗の計算には使わない) */
  mpCost?: number;
  actionType?: PvpActionType;
  winner?: PvpSide | 'draw';
}

interface PvpRoundResult {
  state: PvpBattleState;
  events: PvpEvent[];
}

function pvpCloneTeam(team: PvpTeam): PvpTeam {
  return {
    name: team.name,
    fighters: team.fighters.map((fighter) => ({
      ...fighter,
      skills: fighter.skills.map((skill) => ({ ...skill })),
    })),
  };
}

/**
 * 対戦の1体(PvpFighter)の「戦闘中だけの状態」を元に戻す。(2026/12/04 追加・段階4 C-2)
 *
 * 本編の戦闘開始リセット(味方 resetFighterBattleStatus / 敵 resetEnemyBattleStatus)に
 * 対応する、対戦専用の集約先。PvpFighter の戦闘中だけの状態は defending だけで、
 * ラウンド終了時に resolvePvpRound が戻している。チームは対戦のたびに作り直される
 * (pvpReset で破棄され、入室時に再構築される)ため通常は何も付いていないが、
 * 「開始時に必ず戻す」を入口で保証するため、pvpStartBattle(online-room.ts)から
 * 両チーム全員に呼ばれる。本編とは型が別のため、集約関数もこちら専用になる。
 */
function resetPvpFighterBattleStatus(fighter: PvpFighter): void {
  fighter.defending = false;
}

function pvpRandom(seed: number): () => number {
  let value = seed >>> 0;
  if (value === 0) value = 0x9e3779b9;
  return () => {
    value ^= value << 13;
    value ^= value >>> 17;
    value ^= value << 5;
    return (value >>> 0) / 0x100000000;
  };
}

function pvpRoundSeed(parentNonce: number, childNonce: number, round: number): number {
  return ((parentNonce ^ childNonce) + round) >>> 0;
}

function pvpValidateActions(team: PvpTeam, opponent: PvpTeam, actions: PvpAction[], side: PvpSide): void {
  if (!Array.isArray(actions)) throw new Error(`${side} actions must be an array`);
  const livingFighters = team.fighters
    .map((fighter, fighterIdx) => ({ fighter, fighterIdx }))
    .filter(({ fighter }) => fighter.hp > 0);
  if (actions.length !== livingFighters.length) throw new Error(`${side} must submit one action per living fighter`);

  const submitted = new Set<number>();
  actions.forEach((action) => {
    if (!action || !Number.isInteger(action.fighterIdx) || submitted.has(action.fighterIdx)) {
      throw new Error(`${side} contains an invalid or duplicate fighter index`);
    }
    const fighter = team.fighters[action.fighterIdx];
    if (!fighter || fighter.hp <= 0) throw new Error(`${side} action belongs to a non-living fighter`);
    submitted.add(action.fighterIdx);

    if (action.type === 'defend') return;
    if (action.type !== 'attack' && action.type !== 'skill') throw new Error(`${side} action type is invalid`);
    const targetIdx = action.targetIdx;
    if (typeof targetIdx !== 'number' || !Number.isInteger(targetIdx)
        || !opponent.fighters[targetIdx] || opponent.fighters[targetIdx]!.hp <= 0) {
      throw new Error(`${side} action target is invalid`);
    }
    if (action.type === 'skill') {
      const skill = fighter.skills.find((candidate) => candidate.id === action.skillId);
      if (!skill) throw new Error(`${side} selected an unavailable skill`);
      if (fighter.mp < skill.mpCost) throw new Error(`${side} does not have enough MP`);
    }
  });

  if (livingFighters.some(({ fighterIdx }) => !submitted.has(fighterIdx))) {
    throw new Error(`${side} omitted a living fighter`);
  }
}

function pvpAffinity(attacker: ElementKey, defender: ElementKey): number {
  const affinity = ELEMENT_AFFINITY[attacker];
  return affinity && typeof affinity[defender] === 'number' ? affinity[defender]! : 1;
}

function resolvePvpRound(
  state: PvpBattleState,
  parentActions: PvpAction[],
  childActions: PvpAction[],
  seed: number,
): PvpRoundResult {
  if (state.winner) throw new Error('The PvP battle has already ended');

  const parent = pvpCloneTeam(state.parent);
  const child = pvpCloneTeam(state.child);
  pvpValidateActions(parent, child, parentActions, 'parent');
  pvpValidateActions(child, parent, childActions, 'child');

  const actionEntries = [
    ...parentActions.map((action) => ({ side: 'parent' as const, action })),
    ...childActions.map((action) => ({ side: 'child' as const, action })),
  ];
  const teamFor = (side: PvpSide): PvpTeam => side === 'parent' ? parent : child;
  const opposingTeamFor = (side: PvpSide): PvpTeam => side === 'parent' ? child : parent;

  for (const { side, action } of actionEntries) {
    if (action.type === 'defend') {
      teamFor(side).fighters[action.fighterIdx]!.defending = true;
    }
  }

  actionEntries.sort((a, b) => {
    const aFighter = teamFor(a.side).fighters[a.action.fighterIdx]!;
    const bFighter = teamFor(b.side).fighters[b.action.fighterIdx]!;
    return bFighter.spd - aFighter.spd
      || (a.side === b.side ? a.action.fighterIdx - b.action.fighterIdx : a.side === 'parent' ? -1 : 1);
  });

  const random = pvpRandom(seed);
  const events: PvpEvent[] = [];
  for (const { side, action } of actionEntries) {
    const actor = teamFor(side).fighters[action.fighterIdx]!;
    if (actor.hp <= 0) continue;

    if (action.type === 'defend') {
      events.push({ type: 'defend', side, fighterIdx: action.fighterIdx });
      continue;
    }

    const target = opposingTeamFor(side).fighters[action.targetIdx!]!;
    if (target.hp <= 0) continue;

    const skill = action.type === 'skill'
      ? actor.skills.find((candidate) => candidate.id === action.skillId)!
      : null;
    if (skill) actor.mp -= skill.mpCost;

    const baseDamage = Math.max(1, Math.round(actor.atk + random() * 5));
    const affinity = skill ? pvpAffinity(skill.element, target.element) : 1;
    const skillMultiplier = skill ? skill.dmgMult * 1.3 * ELEMENT_ATK_STAB : 1;
    let damage = Math.max(1, Math.round(baseDamage * affinity * skillMultiplier));
    const critChance = Math.max(0, Math.min(1, actor.critChance + (skill?.critChance || 0)));
    const critical = random() < critChance;
    if (critical) damage = Math.round(damage * 1.7);
    if (target.defending) {
      damage = Math.max(1, Math.round(damage * DEFEND_DAMAGE_REDUCTION));
    }

    target.hp = Math.max(0, target.hp - damage);
    events.push({
      type: 'damage',
      side,
      fighterIdx: action.fighterIdx,
      targetIdx: action.targetIdx,
      damage,
      critical,
      affinity,
      moveName: skill?.name || 'こうげき',
      actionType: skill ? 'skill' : 'attack',
      mpCost: skill?.mpCost || 0,
    });
    if (target.hp === 0) {
      events.push({ type: 'faint', side: side === 'parent' ? 'child' : 'parent', fighterIdx: action.targetIdx! });
    }
  }

  parent.fighters.forEach((fighter) => { fighter.defending = false; });
  child.fighters.forEach((fighter) => { fighter.defending = false; });

  const parentLost = parent.fighters.every((fighter) => fighter.hp <= 0);
  const childLost = child.fighters.every((fighter) => fighter.hp <= 0);
  const winner = parentLost && childLost ? 'draw' : parentLost ? 'child' : childLost ? 'parent' : undefined;
  if (winner) events.push({ type: 'result', side: 'parent', fighterIdx: -1, winner });

  return {
    state: { parent, child, round: state.round + 1, ...(winner ? { winner } : {}) },
    events,
  };
}
