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

/**
 * 対戦で使える技の役割と対象の決まり方 (2026/12/07 補助技対応)。
 * 通常戦闘の SkillDef (role / target / reviveAll) からチーム構築時に導出する。
 * 対象モード:
 *  - enemy: 敵1体 (攻撃技は全体攻撃でも対戦では単体が仕様)
 *  - enemyAll: 敵全体 (全体デバフ)
 *  - ally: 生きている味方1体 (単体回復・単体バフ)
 *  - allyAll: 生きている味方全員 (全体回復・全体バフ)
 *  - fainted: たおれた味方1体 (単体蘇生)
 *  - faintedAll: たおれた味方全員 (全体蘇生)
 *  - self: 自分 (挑発)
 */
type PvpSkillRole = 'attack' | 'heal' | 'buff' | 'debuff' | 'revive' | 'taunt';
type PvpTargetMode = 'enemy' | 'enemyAll' | 'ally' | 'allyAll' | 'fainted' | 'faintedAll' | 'self';

interface PvpSkill {
  id: string;
  name: string;
  element: ElementKey;
  dmgMult: number;
  critChance: number;
  mpCost: number;
  role: PvpSkillRole;
  targetMode: PvpTargetMode;
  /** 回復割合 (最大HP比)。heal 役 */
  healPct?: number;
  /** 蘇生時のHP割合 (最大HP比)。revive 役 */
  revivePct?: number;
  /** バフ倍率と持続ターン (使ったターンも数える。通常戦闘と同じ) */
  atkBuffMult?: number;
  defBuffMult?: number;
  spdBuffMult?: number;
  critBuffPct?: number;
  buffTurns?: number;
  /** 攻撃力デバフ倍率と持続ターン。hitRate はデバフ系効果の命中率 (未設定なら1) */
  atkDebuffMult?: number;
  debuffTurns?: number;
  hitRate?: number;
  /** 足止め (次の行動を1回飛ばす) */
  bindTarget?: boolean;
  /** 挑発: 敵の通常攻撃を引きつけるターン数と、自分専用の被ダメージ倍率 */
  tauntTurns?: number;
  selfDefBuffMult?: number;
  /** 状態異常の付与確率・持続・毒の割合 (通常戦闘の SkillDef と同じ意味) */
  confuseChance?: number;
  confuseTurns?: number;
  angerChance?: number;
  angerTurns?: number;
  glareChance?: number;
  glareTurns?: number;
  poisonChance?: number;
  poisonTurns?: number;
  poisonPct?: number;
  /** 味方全員の攻撃力低下と足止めを解除する (攻撃技の付随効果) */
  cleanseSelf?: boolean;
  /** 技のモーション (通常戦闘の SkillDef.motion。演出専用で数値には影響しない) */
  motion?: string;
  /** 爆発系の技か (演出専用) */
  explosion?: boolean;
  /** 爆発の自傷割合 (最大HP比)。使用1回につき1回、自傷では倒れずHP1で残る */
  selfDamagePct?: number;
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
  /* 以下は戦闘中だけの状態 (2026/12/07 補助技対応)。ターンは使ったラウンドも数え、
     ラウンド終了時に1減る (通常戦闘と同じ数え方)。 */
  atkBuffMult?: number;
  atkBuffTurns?: number;
  defBuffMult?: number;
  defBuffTurns?: number;
  spdBuffMult?: number;
  spdBuffTurns?: number;
  critBuffPct?: number;
  critBuffTurns?: number;
  atkDebuffMult?: number;
  atkDebuffTurns?: number;
  tauntTurns?: number;
  /** 足止め中 (次の行動を1回飛ばして解除) */
  bound?: boolean;
  confuseTurns?: number;
  angerTurns?: number;
  glareTurns?: number;
  dotTurns?: number;
  dotPctPerTurn?: number;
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

/** 効果イベントの内訳 (バフ・デバフ・状態異常・行動不能の表示用) */
type PvpEffectStat = 'atk' | 'def' | 'spd' | 'crit' | 'taunt' | 'cleanse'
  | 'atkDown' | 'bind' | 'confuse' | 'anger' | 'glare' | 'poison';

interface PvpEvent {
  type: 'defend' | 'damage' | 'faint' | 'result'
    | 'skill' | 'heal' | 'revive' | 'buff' | 'debuff' | 'miss' | 'skip' | 'poison';
  side: PvpSide;
  fighterIdx: number;
  targetIdx?: number;
  /** damage イベントの対象側 (こんらんの味方攻撃では side と同じ側になる)。未設定なら相手側 */
  targetSide?: PvpSide;
  damage?: number;
  /** heal / revive イベントの回復量 (revive は復活後のHP) */
  amount?: number;
  critical?: boolean;
  affinity?: number;
  moveName?: string;
  /** 技を使ったときに消費したMP(画面のMPゲージを減らす表示用。勝敗の計算には使わない) */
  mpCost?: number;
  actionType?: PvpActionType;
  /** buff / debuff / skip イベントの効果内訳 */
  stat?: PvpEffectStat;
  /** こんらん・おこりで強制された攻撃のとき、その理由 */
  forced?: 'confuse' | 'anger';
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
  fighter.atkBuffMult = 1;
  fighter.atkBuffTurns = 0;
  fighter.defBuffMult = 1;
  fighter.defBuffTurns = 0;
  fighter.spdBuffMult = 1;
  fighter.spdBuffTurns = 0;
  fighter.critBuffPct = 0;
  fighter.critBuffTurns = 0;
  fighter.atkDebuffMult = 1;
  fighter.atkDebuffTurns = 0;
  fighter.tauntTurns = 0;
  fighter.bound = false;
  fighter.confuseTurns = 0;
  fighter.angerTurns = 0;
  fighter.glareTurns = 0;
  fighter.dotTurns = 0;
  fighter.dotPctPerTurn = 0;
}

/** おこり中の攻撃力倍率 (通常戦闘の angerAtkMult 既定値と同じ) */
const PVP_ANGER_ATK_MULT = 1.3;

/** バフ・デバフ・おこりを反映した攻撃力倍率 */
function pvpAtkMult(fighter: PvpFighter): number {
  let mult = 1;
  if ((fighter.atkBuffTurns || 0) > 0) mult *= fighter.atkBuffMult ?? 1;
  if ((fighter.atkDebuffTurns || 0) > 0) mult *= fighter.atkDebuffMult ?? 1;
  if ((fighter.angerTurns || 0) > 0) mult *= PVP_ANGER_ATK_MULT;
  return mult;
}

/** バフを反映した被ダメージ倍率 */
function pvpDefMult(fighter: PvpFighter): number {
  return (fighter.defBuffTurns || 0) > 0 ? fighter.defBuffMult ?? 1 : 1;
}

/** バフを反映したすばやさ (行動順の決定に使う) */
function pvpEffSpd(fighter: PvpFighter): number {
  return fighter.spd * ((fighter.spdBuffTurns || 0) > 0 ? fighter.spdBuffMult ?? 1 : 1);
}

/** バフを反映した会心率 (上限1.0は従来どおり) */
function pvpEffCritChance(fighter: PvpFighter, skill: PvpSkill | null): number {
  const buff = (fighter.critBuffTurns || 0) > 0 ? fighter.critBuffPct || 0 : 0;
  return Math.max(0, Math.min(1, fighter.critChance + (skill?.critChance || 0) + buff));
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
    // 対象の検証は技の対象モードごとに行う (2026/12/07 補助技対応)。
    // 検証はラウンド開始時点の状態で行う。解決の途中で対象が倒れたり復活したり
    // した場合の扱いは resolvePvpRound 側で通常戦闘と同じに寄せる。
    const targetIdx = action.targetIdx;
    const validTarget = (pool: PvpFighter[], wantAlive: boolean): boolean => (
      typeof targetIdx === 'number' && Number.isInteger(targetIdx)
      && !!pool[targetIdx] && (wantAlive ? pool[targetIdx]!.hp > 0 : pool[targetIdx]!.hp <= 0)
    );
    if (action.type === 'attack') {
      if (!validTarget(opponent.fighters, true)) throw new Error(`${side} action target is invalid`);
      return;
    }
    const skill = fighter.skills.find((candidate) => candidate.id === action.skillId);
    if (!skill) throw new Error(`${side} selected an unavailable skill`);
    if (fighter.mp < skill.mpCost) throw new Error(`${side} does not have enough MP`);
    switch (skill.targetMode) {
      case 'enemy':
        if (!validTarget(opponent.fighters, true)) throw new Error(`${side} action target is invalid`);
        break;
      case 'ally':
        if (!validTarget(team.fighters, true)) throw new Error(`${side} action target is invalid`);
        break;
      case 'fainted':
        if (!validTarget(team.fighters, false)) throw new Error(`${side} action target is invalid`);
        break;
      case 'enemyAll':
      case 'allyAll':
      case 'faintedAll':
      case 'self':
        break; // 対象指定なし (targetIdx は見ない)
      default:
        throw new Error(`${side} skill target mode is invalid`);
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
  const otherSide = (side: PvpSide): PvpSide => side === 'parent' ? 'child' : 'parent';

  // ぼうぎょの構えは行動順の前に全員へ付ける (従来どおり)。
  // 足止め・にらみで動けない者は構えも取れない。
  for (const { side, action } of actionEntries) {
    if (action.type !== 'defend') continue;
    const fighter = teamFor(side).fighters[action.fighterIdx]!;
    if (fighter.bound || (fighter.glareTurns || 0) > 0) continue;
    fighter.defending = true;
  }

  // 行動順はバフ込みのすばやさで決める (ラウンド開始時点の状態で固定)
  actionEntries.sort((a, b) => {
    const aFighter = teamFor(a.side).fighters[a.action.fighterIdx]!;
    const bFighter = teamFor(b.side).fighters[b.action.fighterIdx]!;
    return pvpEffSpd(bFighter) - pvpEffSpd(aFighter)
      || (a.side === b.side ? a.action.fighterIdx - b.action.fighterIdx : a.side === 'parent' ? -1 : 1);
  });

  const random = pvpRandom(seed);
  const events: PvpEvent[] = [];

  /** 通常攻撃・攻撃技のダメージ計算と反映 (倍率の数値は従来どおり。バフ・デバフは倍率として掛ける) */
  const applyDamage = (
    side: PvpSide, actorIdx: number, targetSide: PvpSide, targetIdx: number,
    skill: PvpSkill | null, forced?: 'anger',
  ): void => {
    const actor = teamFor(side).fighters[actorIdx]!;
    const target = teamFor(targetSide).fighters[targetIdx]!;
    const baseDamage = Math.max(1, Math.round(actor.atk + random() * 5));
    const affinity = skill ? pvpAffinity(skill.element, target.element) : 1;
    // 倍率は通常戦闘と共通の SKILL_ATTACK_POWER_BONUS (config.ts)。
    // 対戦ではこれに ELEMENT_ATK_STAB (1.25) も掛けるのが仕様 (2026/12/05 監査で確認)。
    // 通常戦闘では STAB は属性こうげき側の式にだけ付くが、対戦のとくぎは
    // 属性こうげきを兼ねる1本の技なので、とくぎ側にも意図的に STAB を掛けている。
    // そのぶん対戦のとくぎは通常戦闘より相対的に 25% 強い。数値は変えない。
    const skillMultiplier = skill ? skill.dmgMult * SKILL_ATTACK_POWER_BONUS * ELEMENT_ATK_STAB : 1;
    let damage = Math.max(1, Math.round(baseDamage * affinity * skillMultiplier * pvpAtkMult(actor)));
    const critical = random() < pvpEffCritChance(actor, skill);
    if (critical) damage = Math.round(damage * 1.7);
    if (target.defending) {
      damage = Math.max(1, Math.round(damage * DEFEND_DAMAGE_REDUCTION));
    }
    damage = Math.max(1, Math.round(damage * pvpDefMult(target)));

    target.hp = Math.max(0, target.hp - damage);
    events.push({
      type: 'damage',
      side,
      fighterIdx: actorIdx,
      targetIdx,
      targetSide,
      damage,
      critical,
      affinity,
      moveName: skill?.name || 'こうげき',
      actionType: skill ? 'skill' : 'attack',
      mpCost: skill?.mpCost || 0,
      ...(forced ? { forced } : {}),
    });
    if (target.hp === 0) {
      events.push({ type: 'faint', side: targetSide, fighterIdx: targetIdx });
    }
    // 2026/12/10 追加(うに大王のとげの反撃): 攻撃を受けて生き残ったうに大王は、
    // 攻撃者にその最大HPの2%のダメージを返す。乱数を使わないので両クライアントで一致する。
    if (target.hp > 0 && actor.hp > 0 && target.model?.typeName === 'うに大王') {
      const thorn = Math.max(1, Math.round(actor.maxHp * 0.02));
      actor.hp = Math.max(0, actor.hp - thorn);
      events.push({
        type: 'damage',
        side: targetSide,
        fighterIdx: targetIdx,
        targetIdx: actorIdx,
        targetSide: side,
        damage: thorn,
        critical: false,
        affinity: 1,
        moveName: 'とげの反撃',
        actionType: 'attack',
        mpCost: 0,
      });
      if (actor.hp === 0) {
        events.push({ type: 'faint', side, fighterIdx: actorIdx });
      }
    }
  };

  /** こんらん中の味方攻撃 (通常戦闘の executeConfusedAllyAttack と同じ計算: 会心・ぼうぎょ軽減なし) */
  const applyConfusedDamage = (side: PvpSide, actorIdx: number, targetIdx: number): void => {
    const actor = teamFor(side).fighters[actorIdx]!;
    const target = teamFor(side).fighters[targetIdx]!;
    const damage = Math.max(1, Math.round((actor.atk + random() * 5) * pvpAtkMult(actor)));
    target.hp = Math.max(0, target.hp - damage);
    events.push({
      type: 'damage',
      side,
      fighterIdx: actorIdx,
      targetIdx,
      targetSide: side,
      damage,
      critical: false,
      affinity: 1,
      moveName: 'こうげき',
      actionType: 'attack',
      forced: 'confuse',
    });
    if (target.hp === 0) {
      events.push({ type: 'faint', side, fighterIdx: targetIdx });
    }
  };

  /** 挑発: 敵の通常攻撃を挑発中の者へ向ける (通常戦闘と同じく通常攻撃だけが対象) */
  const tauntRedirect = (side: PvpSide, targetIdx: number): number => {
    const taunters = opposingTeamFor(side).fighters
      .map((fighter, idx) => ({ fighter, idx }))
      .filter(({ fighter }) => fighter.hp > 0 && (fighter.tauntTurns || 0) > 0);
    if (taunters.length === 0 || taunters.some(({ idx }) => idx === targetIdx)) return targetIdx;
    return taunters[Math.floor(random() * taunters.length)]!.idx;
  };

  /** 状態異常の付与抽選 (対象ごとに確率で判定。通常戦闘の applySkillStatusEffects と同じ既定値) */
  const rollAilments = (targetSide: PvpSide, targetIdx: number, skill: PvpSkill): void => {
    const target = teamFor(targetSide).fighters[targetIdx]!;
    if (target.hp <= 0) return;
    if ((skill.confuseChance || 0) > 0 && random() < (skill.confuseChance as number)) {
      target.confuseTurns = skill.confuseTurns || 2;
      events.push({ type: 'debuff', side: targetSide, fighterIdx: targetIdx, stat: 'confuse', moveName: skill.name });
    }
    if ((skill.angerChance || 0) > 0 && random() < (skill.angerChance as number)) {
      target.angerTurns = skill.angerTurns || 2;
      events.push({ type: 'debuff', side: targetSide, fighterIdx: targetIdx, stat: 'anger', moveName: skill.name });
    }
    if ((skill.glareChance || 0) > 0 && random() < (skill.glareChance as number)) {
      target.glareTurns = skill.glareTurns || 1;
      events.push({ type: 'debuff', side: targetSide, fighterIdx: targetIdx, stat: 'glare', moveName: skill.name });
    }
    if ((skill.poisonChance || 0) > 0 && random() < (skill.poisonChance as number)) {
      target.dotTurns = skill.poisonTurns || 3;
      target.dotPctPerTurn = skill.poisonPct || 0.06;
      events.push({ type: 'debuff', side: targetSide, fighterIdx: targetIdx, stat: 'poison', moveName: skill.name });
    }
  };

  /** デバフ系効果 (攻撃力低下・足止め・状態異常) を命中した対象へ付ける */
  const applyDebuffEffects = (targetSide: PvpSide, targetIdx: number, skill: PvpSkill): void => {
    const target = teamFor(targetSide).fighters[targetIdx]!;
    if (skill.atkDebuffMult) {
      const mergedPvpAtkDown = (typeof mergeBuffMultState === 'function') ? mergeBuffMultState(target.atkDebuffMult, target.atkDebuffTurns, skill.atkDebuffMult, skill.debuffTurns || 2, 'lower') : { mult: skill.atkDebuffMult, turns: skill.debuffTurns || 2 };
      target.atkDebuffMult = mergedPvpAtkDown.mult;
      target.atkDebuffTurns = mergedPvpAtkDown.turns;
      events.push({ type: 'debuff', side: targetSide, fighterIdx: targetIdx, stat: 'atkDown', moveName: skill.name });
    }
    if (skill.bindTarget) {
      target.bound = true;
      events.push({ type: 'debuff', side: targetSide, fighterIdx: targetIdx, stat: 'bind', moveName: skill.name });
    }
    rollAilments(targetSide, targetIdx, skill);
  };

  const hasDebuffRiders = (skill: PvpSkill): boolean => Boolean(
    skill.bindTarget || skill.atkDebuffMult || skill.confuseChance || skill.angerChance
    || skill.glareChance || skill.poisonChance,
  );

  /**
   * 技の実行。敵単体対象の技は、対象が倒れていたら通常戦闘と同じく次の生存者へ流れる
   * (2026/12/07 仕様合わせ。生存者がいなければ空振りでMPも消費しない)。
   * 味方対象(回復・蘇生)は対象の保存どおりで、流れない。
   */
  const executeSkill = (side: PvpSide, action: PvpAction, actor: PvpFighter, skill: PvpSkill): void => {
    const own = teamFor(side);
    const opp = opposingTeamFor(side);
    const oppSide = otherSide(side);
    let enemyTargetIdx = action.targetIdx!;
    if (skill.targetMode === 'enemy') {
      if ((opp.fighters[enemyTargetIdx]?.hp ?? 0) <= 0) {
        enemyTargetIdx = opp.fighters.findIndex((fighter) => fighter.hp > 0);
      }
      if (enemyTargetIdx === -1) return;
    }
    if (skill.targetMode === 'enemyAll' && !opp.fighters.some((fighter) => fighter.hp > 0)) return;
    // 2026/12/10 修正: 味方対象(回復・蘇生・バフ)は実行時点で対象が無効ならMPを消費しない。
    // 別の味方への自動振り替えはしない(通常戦闘と同じ)。技イベントは消費MP 0 で出し、
    // 対象がいなかった旨は miss イベントで伝える。
    const allyTargetInvalid = (): boolean => {
      if (skill.targetMode === 'ally') {
        const t = own.fighters[action.targetIdx!];
        return !t || t.hp <= 0;
      }
      if (skill.targetMode === 'fainted') {
        const t = own.fighters[action.targetIdx!];
        return !t || t.hp > 0;
      }
      if (skill.targetMode === 'faintedAll') return !own.fighters.some((fighter) => fighter.hp <= 0);
      return false;
    };
    if (allyTargetInvalid()) {
      events.push({ type: 'skill', side, fighterIdx: action.fighterIdx, moveName: skill.name, mpCost: 0 });
      events.push({ type: 'miss', side, fighterIdx: action.fighterIdx, moveName: skill.name });
      return;
    }

    actor.mp -= skill.mpCost;

    if (skill.role === 'attack') {
      applyDamage(side, action.fighterIdx, oppSide, enemyTargetIdx, skill);
      const target = opp.fighters[enemyTargetIdx]!;
      // 2026/12/11 追加(ユーザー決定): 爆発系の技は使用者も反動を受ける。
      // 使用1回につき1回だけ。自傷では倒れずHP1で残る。乱数を使わないため
      // 両クライアントで結果が一致する。とげの反撃で倒れた場合は受けない。
      if (typeof skill.selfDamagePct === 'number' && skill.selfDamagePct > 0 && actor.hp > 1) {
        const selfDmg = Math.min(Math.max(1, Math.round(actor.maxHp * skill.selfDamagePct)), actor.hp - 1);
        if (selfDmg > 0) {
          actor.hp = Math.max(1, actor.hp - selfDmg);
          events.push({
            type: 'damage',
            side,
            fighterIdx: action.fighterIdx,
            targetIdx: action.fighterIdx,
            targetSide: side,
            damage: selfDmg,
            critical: false,
            affinity: 1,
            moveName: 'ばくはつの反動',
            actionType: 'attack',
            mpCost: 0,
          });
        }
      }
      // 攻撃技についたデバフ効果は1回の命中抽選でまとめて決まる (通常戦闘と同じ)
      if (target.hp > 0 && hasDebuffRiders(skill)) {
        if (random() < (skill.hitRate ?? 1)) applyDebuffEffects(oppSide, enemyTargetIdx, skill);
        else events.push({ type: 'miss', side: oppSide, fighterIdx: enemyTargetIdx, moveName: skill.name });
      }
      if (skill.cleanseSelf) {
        own.fighters.forEach((fighter, idx) => {
          if ((fighter.atkDebuffTurns || 0) > 0 || fighter.bound) {
            fighter.atkDebuffTurns = 0;
            fighter.atkDebuffMult = 1;
            fighter.bound = false;
            events.push({ type: 'buff', side, fighterIdx: idx, stat: 'cleanse', moveName: skill.name });
          }
        });
      }
      return;
    }

    events.push({
      type: 'skill', side, fighterIdx: action.fighterIdx, moveName: skill.name, mpCost: skill.mpCost,
    });

    switch (skill.targetMode) {
      case 'enemy': {
        if (random() < (skill.hitRate ?? 1)) applyDebuffEffects(oppSide, enemyTargetIdx, skill);
        else events.push({ type: 'miss', side: oppSide, fighterIdx: enemyTargetIdx, moveName: skill.name });
        break;
      }
      case 'enemyAll': {
        opp.fighters.forEach((target, targetIdx) => {
          if (target.hp <= 0) return;
          if (random() < (skill.hitRate ?? 1)) applyDebuffEffects(oppSide, targetIdx, skill);
          else events.push({ type: 'miss', side: oppSide, fighterIdx: targetIdx, moveName: skill.name });
        });
        break;
      }
      case 'ally':
      case 'allyAll': {
        const targetIdxs = skill.targetMode === 'ally'
          ? [action.targetIdx!]
          : own.fighters.map((_, idx) => idx).filter((idx) => own.fighters[idx]!.hp > 0);
        if (skill.healPct) {
          let healedAny = false;
          targetIdxs.forEach((targetIdx) => {
            const target = own.fighters[targetIdx]!;
            if (target.hp <= 0) return; // 回復は生きている味方だけ (通常戦闘と同じ)
            healedAny = true;
            const before = target.hp;
            target.hp = Math.min(target.maxHp, target.hp + Math.max(1, Math.round(target.maxHp * (skill.healPct || 0))));
            events.push({ type: 'heal', side, fighterIdx: targetIdx, amount: target.hp - before, moveName: skill.name });
          });
          if (!healedAny) events.push({ type: 'miss', side, fighterIdx: action.fighterIdx, moveName: skill.name });
        }
        const turns = skill.buffTurns || 3;
        targetIdxs.forEach((targetIdx) => {
          const target = own.fighters[targetIdx]!;
          if (skill.atkBuffMult) {
            const mergedPvpAtkBuff = (typeof mergeBuffMultState === 'function') ? mergeBuffMultState(target.atkBuffMult, target.atkBuffTurns, skill.atkBuffMult, turns, 'higher') : { mult: skill.atkBuffMult, turns };
            target.atkBuffMult = mergedPvpAtkBuff.mult;
            target.atkBuffTurns = mergedPvpAtkBuff.turns;
            events.push({ type: 'buff', side, fighterIdx: targetIdx, stat: 'atk', moveName: skill.name });
          }
          if (skill.defBuffMult) {
            const mergedPvpDefBuff = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(target.defBuffMult, target.defBuffTurns, skill.defBuffMult, turns) : { mult: skill.defBuffMult, turns };
            target.defBuffMult = mergedPvpDefBuff.mult;
            target.defBuffTurns = mergedPvpDefBuff.turns;
            events.push({ type: 'buff', side, fighterIdx: targetIdx, stat: 'def', moveName: skill.name });
          }
          if (skill.spdBuffMult) {
            const mergedPvpSpdBuff = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(target.spdBuffMult, target.spdBuffTurns, skill.spdBuffMult, turns) : { mult: skill.spdBuffMult, turns };
            target.spdBuffMult = mergedPvpSpdBuff.mult;
            target.spdBuffTurns = mergedPvpSpdBuff.turns;
            events.push({ type: 'buff', side, fighterIdx: targetIdx, stat: 'spd', moveName: skill.name });
          }
          if (skill.critBuffPct) {
            const mergedPvpCritBuff = (typeof mergeBuffMultState === 'function') ? mergeBuffMultState(target.critBuffPct, target.critBuffTurns, skill.critBuffPct, turns, 'higher') : { mult: skill.critBuffPct, turns };
            target.critBuffPct = mergedPvpCritBuff.mult;
            target.critBuffTurns = mergedPvpCritBuff.turns;
            events.push({ type: 'buff', side, fighterIdx: targetIdx, stat: 'crit', moveName: skill.name });
          }
        });
        break;
      }
      case 'fainted':
      case 'faintedAll': {
        const targetIdxs = skill.targetMode === 'fainted'
          ? [action.targetIdx!]
          : own.fighters.map((_, idx) => idx).filter((idx) => own.fighters[idx]!.hp <= 0);
        let revivedAny = false;
        targetIdxs.forEach((targetIdx) => {
          const target = own.fighters[targetIdx]!;
          if (target.hp > 0) return; // 先に生き返っていたら何もしない (通常戦闘と同じ)
          revivedAny = true;
          target.hp = Math.max(1, Math.round(target.maxHp * (skill.revivePct || 0)));
          events.push({ type: 'revive', side, fighterIdx: targetIdx, amount: target.hp, moveName: skill.name });
        });
        if (!revivedAny) events.push({ type: 'miss', side, fighterIdx: action.fighterIdx, moveName: skill.name });
        break;
      }
      case 'self': {
        actor.tauntTurns = skill.tauntTurns || 0;
        if (skill.selfDefBuffMult) {
          const mergedPvpSelfDef = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(actor.defBuffMult, actor.defBuffTurns, skill.selfDefBuffMult, skill.tauntTurns || 0) : { mult: skill.selfDefBuffMult, turns: Math.max(actor.defBuffTurns || 0, skill.tauntTurns || 0) };
          actor.defBuffMult = mergedPvpSelfDef.mult;
          actor.defBuffTurns = mergedPvpSelfDef.turns;
        }
        events.push({ type: 'buff', side, fighterIdx: action.fighterIdx, stat: 'taunt', moveName: skill.name });
        break;
      }
      default:
        break;
    }
  };

  for (const { side, action } of actionEntries) {
    const actor = teamFor(side).fighters[action.fighterIdx]!;
    if (actor.hp <= 0) continue;

    // 足止め: 次の行動を1回飛ばして解除 (通常戦闘と同じ)
    if (actor.bound) {
      actor.bound = false;
      events.push({ type: 'skip', side, fighterIdx: action.fighterIdx, stat: 'bind' });
      continue;
    }
    // にらみ: 行動できない (ターンはラウンド終了時に減る)
    if ((actor.glareTurns || 0) > 0) {
      events.push({ type: 'skip', side, fighterIdx: action.fighterIdx, stat: 'glare' });
      continue;
    }
    // おこり: 指示できず、ランダムな敵へ通常攻撃する (通常戦闘と同じ)
    if ((actor.angerTurns || 0) > 0) {
      const living = opposingTeamFor(side).fighters
        .map((_, idx) => idx)
        .filter((idx) => opposingTeamFor(side).fighters[idx]!.hp > 0);
      if (living.length > 0) {
        const picked = living[Math.floor(random() * living.length)]!;
        applyDamage(side, action.fighterIdx, otherSide(side), tauntRedirect(side, picked), null, 'anger');
      }
      continue;
    }
    // こんらん: 50%で味方や自分を攻撃する (通常戦闘と同じ)
    if ((actor.confuseTurns || 0) > 0 && random() < 0.5) {
      const living = teamFor(side).fighters
        .map((_, idx) => idx)
        .filter((idx) => teamFor(side).fighters[idx]!.hp > 0);
      const picked = living[Math.floor(random() * living.length)]!;
      applyConfusedDamage(side, action.fighterIdx, picked);
      continue;
    }

    if (action.type === 'defend') {
      events.push({ type: 'defend', side, fighterIdx: action.fighterIdx });
      continue;
    }

    if (action.type === 'attack') {
      // 2026/12/07 仕様合わせ: 対象は行動を選んだ時点で保存済み(targetIdx)。
      // 実行前に倒れていたら、通常戦闘と同じく空振りにせず次の生存者へ流れる。
      const opposing = opposingTeamFor(side).fighters;
      let resolvedTargetIdx = action.targetIdx!;
      if (!opposing[resolvedTargetIdx] || opposing[resolvedTargetIdx]!.hp <= 0) {
        resolvedTargetIdx = opposing.findIndex((fighter) => fighter.hp > 0);
      }
      if (resolvedTargetIdx === -1) continue;
      applyDamage(side, action.fighterIdx, otherSide(side), tauntRedirect(side, resolvedTargetIdx), null);
      continue;
    }

    const skill = actor.skills.find((candidate) => candidate.id === action.skillId)!;
    executeSkill(side, action, actor, skill);
  }

  // ラウンド終了: 毒の継続ダメージ (対戦では味方側の通常戦闘と同じくHP1で止まる)
  for (const side of ['parent', 'child'] as const) {
    teamFor(side).fighters.forEach((fighter, idx) => {
      if ((fighter.dotTurns || 0) > 0 && fighter.hp > 0) {
        const damage = Math.max(1, Math.round(fighter.maxHp * (fighter.dotPctPerTurn || 0.06)));
        fighter.hp = Math.max(1, fighter.hp - damage);
        events.push({ type: 'poison', side, fighterIdx: idx, damage });
      }
    });
  }

  // ラウンド終了: 状態のターン経過 (使ったラウンドも数える。通常戦闘と同じ)
  const tickDown = (fighter: PvpFighter): void => {
    if ((fighter.atkBuffTurns || 0) > 0) {
      fighter.atkBuffTurns = (fighter.atkBuffTurns || 0) - 1;
      if (fighter.atkBuffTurns <= 0) fighter.atkBuffMult = 1;
    }
    if ((fighter.defBuffTurns || 0) > 0) {
      fighter.defBuffTurns = (fighter.defBuffTurns || 0) - 1;
      if (fighter.defBuffTurns <= 0) fighter.defBuffMult = 1;
    }
    if ((fighter.spdBuffTurns || 0) > 0) {
      fighter.spdBuffTurns = (fighter.spdBuffTurns || 0) - 1;
      if (fighter.spdBuffTurns <= 0) fighter.spdBuffMult = 1;
    }
    if ((fighter.critBuffTurns || 0) > 0) {
      fighter.critBuffTurns = (fighter.critBuffTurns || 0) - 1;
      if (fighter.critBuffTurns <= 0) fighter.critBuffPct = 0;
    }
    if ((fighter.atkDebuffTurns || 0) > 0) {
      fighter.atkDebuffTurns = (fighter.atkDebuffTurns || 0) - 1;
      if (fighter.atkDebuffTurns <= 0) fighter.atkDebuffMult = 1;
    }
    if ((fighter.tauntTurns || 0) > 0) fighter.tauntTurns = (fighter.tauntTurns || 0) - 1;
    if ((fighter.confuseTurns || 0) > 0) fighter.confuseTurns = (fighter.confuseTurns || 0) - 1;
    if ((fighter.angerTurns || 0) > 0) fighter.angerTurns = (fighter.angerTurns || 0) - 1;
    if ((fighter.glareTurns || 0) > 0) fighter.glareTurns = (fighter.glareTurns || 0) - 1;
    if ((fighter.dotTurns || 0) > 0) {
      fighter.dotTurns = (fighter.dotTurns || 0) - 1;
      if (fighter.dotTurns <= 0) fighter.dotPctPerTurn = 0;
    }
    fighter.defending = false;
  };
  parent.fighters.forEach(tickDown);
  child.fighters.forEach(tickDown);

  const parentLost = parent.fighters.every((fighter) => fighter.hp <= 0);
  const childLost = child.fighters.every((fighter) => fighter.hp <= 0);
  let winner: PvpSide | 'draw' | undefined = parentLost && childLost ? 'draw' : parentLost ? 'child' : childLost ? 'parent' : undefined;
  let roundLimit = false;
  if (!winner && state.round >= PVP_MAX_ROUNDS) {
    // ラウンド上限の決着ルール: 残HP割合 (hp/maxHp) の合計が高い側の勝ち、同点は引き分け。
    // 回復・蘇生で試合が長引いても、この判定で必ず決着する。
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
