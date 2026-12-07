type PvpSide = 'parent' | 'child';
type PvpActionType = 'attack' | 'skill' | 'defend';

/**
 * 対戦のラウンド上限 (2026/12/05 追加: 膠着対策)。
 * 両者とも「ぼうぎょ」を選び続けると、対戦には回復もデバフも無いため
 * ダメージが一切発生せず試合が永遠に終わらなかった。上限に達しても
 * 全滅が付いていない場合は、両チームの「残HP割合の合計」が高い側の勝ち、
 * 同点なら引き分けとして決着させる (両クライアントが同じ状態から
 * 同じ計算をするため、判定は必ず一致する)。
 * 50 は「攻撃し合えばまず届かない長さ」で、ぼうぎょ合戦だけを止める値。
 */
const PVP_MAX_ROUNDS = 50;

interface PvpModelDescriptor {
  kind: 'trainer' | 'monster' | 'generic';
  typeName?: string;
  evolved?: boolean;
  appearance?: 'short' | 'cap' | 'ribbon';
  gender?: 'boy' | 'girl';
  skin?: string;
  /** 主人公のすがた (2026/12/05 追加)。受信側でホワイトリスト検証し、不正値は 'human' に落とす */
  form?: string;
  /** 体の色のインデックス (2026/12/05 追加)。2026/12/06 の作り直しでモンスター形態は本人の色(0)固定 */
  formColor?: number;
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
  form?: string;
  formColor?: number;
  color?: number;
}

function pvpBuildModelDescriptor(fighter: PvpModelSource): PvpModelDescriptor {
  if (fighter.isTrainer) {
    return {
      kind: 'trainer',
      appearance: fighter.appearance,
      gender: fighter.gender,
      skin: fighter.skin,
      form: fighter.form,
      // 2026/12/06 作り直し: モンスター形態は本人の色に固定なので、送信値も 0 に寄せる
      formColor: (!fighter.form || fighter.form === 'human') ? fighter.formColor : 0,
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
  /** ラウンド上限 (PVP_MAX_ROUNDS) による残HP割合判定で決着したとき true。結果表示で理由を出すため */
  roundLimit?: boolean;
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

    // 2026/12/07 仕様合わせ: 対象は行動を選んだ時点で保存済み(targetIdx)。
    // 実行前に倒れていたら、通常戦闘と同じく空振りにせず次の生存者へ流れる。
    const opposingFighters = opposingTeamFor(side).fighters;
    let resolvedTargetIdx = action.targetIdx!;
    if (!opposingFighters[resolvedTargetIdx] || opposingFighters[resolvedTargetIdx]!.hp <= 0) {
      resolvedTargetIdx = opposingFighters.findIndex((fighter) => fighter.hp > 0);
    }
    if (resolvedTargetIdx === -1) continue;
    const target = opposingFighters[resolvedTargetIdx]!;

    const skill = action.type === 'skill'
      ? actor.skills.find((candidate) => candidate.id === action.skillId)!
      : null;
    if (skill) actor.mp -= skill.mpCost;

    const baseDamage = Math.max(1, Math.round(actor.atk + random() * 5));
    const affinity = skill ? pvpAffinity(skill.element, target.element) : 1;
    // 倍率は通常戦闘と共通の SKILL_ATTACK_POWER_BONUS (config.ts)。
    // 対戦ではこれに ELEMENT_ATK_STAB (1.25) も掛けるのが仕様 (2026/12/05 監査で確認)。
    // 通常戦闘では STAB は属性こうげき側の式にだけ付くが、対戦のとくぎは
    // 属性こうげきを兼ねる1本の技なので、とくぎ側にも意図的に STAB を掛けている。
    // そのぶん対戦のとくぎは通常戦闘より相対的に 25% 強い。数値は変えない。
    const skillMultiplier = skill ? skill.dmgMult * SKILL_ATTACK_POWER_BONUS * ELEMENT_ATK_STAB : 1;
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
      targetIdx: resolvedTargetIdx,
      damage,
      critical,
      affinity,
      moveName: skill?.name || 'こうげき',
      actionType: skill ? 'skill' : 'attack',
      mpCost: skill?.mpCost || 0,
    });
    if (target.hp === 0) {
      events.push({ type: 'faint', side: side === 'parent' ? 'child' : 'parent', fighterIdx: resolvedTargetIdx });
    }
  }

  parent.fighters.forEach((fighter) => { fighter.defending = false; });
  child.fighters.forEach((fighter) => { fighter.defending = false; });

  const parentLost = parent.fighters.every((fighter) => fighter.hp <= 0);
  const childLost = child.fighters.every((fighter) => fighter.hp <= 0);
  let winner: PvpSide | 'draw' | undefined = parentLost && childLost ? 'draw' : parentLost ? 'child' : childLost ? 'parent' : undefined;
  let roundLimit = false;
  if (!winner && state.round >= PVP_MAX_ROUNDS) {
    // ラウンド上限の決着ルール: 残HP割合 (hp/maxHp) の合計が高い側の勝ち、同点は引き分け。
    roundLimit = true;
    const ratioSum = (team: PvpTeam): number => team.fighters.reduce(
      (sum, fighter) => sum + (fighter.maxHp > 0 ? Math.max(0, fighter.hp) / fighter.maxHp : 0), 0);
    const parentRatio = ratioSum(parent);
    const childRatio = ratioSum(child);
    winner = Math.abs(parentRatio - childRatio) < 1e-9 ? 'draw'
      : parentRatio > childRatio ? 'parent' : 'child';
  }
  if (winner) events.push({ type: 'result', side: 'parent', fighterIdx: -1, winner, ...(roundLimit ? { roundLimit: true } : {}) });

  return {
    state: { parent, child, round: state.round + 1, ...(winner ? { winner } : {}) },
    events,
  };
}
