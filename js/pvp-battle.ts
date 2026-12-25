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
  baseMpCost?: number;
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
  // 2026/12/11 追加(キャラ強さ調整): 新とくぎ・付随効果(通常戦闘の SkillDef と同じ意味)
  bindTurns?: number;
  defDebuffMult?: number;
  spdDebuffMult?: number;
  burnChance?: number;
  burnTurns?: number;
  burnPct?: number;
  lifestealPct?: number;
  cleanse?: 'target' | 'all';
  mpRestore?: number;
  counterTurns?: number;
  counterMult?: number;
  coverTurns?: number;
  coverMult?: number;
  chargeMult?: number;
  mimic?: boolean;
  desperate?: boolean;
  nutritionGain?: number;
  /** 技のモーション (通常戦闘の SkillDef.motion。演出専用で数値には影響しない) */
  motion?: string;
  /** 爆発系の技か (演出専用) */
  explosion?: boolean;
  /** 爆発の自傷割合 (最大HP比)。使用1回につき1回、自傷では倒れずHP1で残る */
  selfDamagePct?: number;
}

interface PvpFighter {
  name: string;
  level?: number;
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
  dotLabel?: string;
  // 2026/12/11 追加(キャラ強さ調整): 新とくぎ用の戦闘中状態
  defDebuffMult?: number;
  defDebuffTurns?: number;
  boundTurns?: number;
  counterStanceTurns?: number;
  counterMult?: number;
  counterUsedThisRound?: boolean;
  coverTurns?: number;
  coverMult?: number;
  chargingSkillId?: string;
  chargeTargetIdx?: number;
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
  /** まねる用: 陣営ごとに直前に使われたとくぎ (2026/12/11 追加) */
  lastSkillBySide?: { parent?: { skill: PvpSkill; fighterIdx: number }; child?: { skill: PvpSkill; fighterIdx: number } };
}

interface PvpAction {
  fighterIdx: number;
  type: PvpActionType;
  targetIdx?: number;
  skillId?: string;
}

/** 効果イベントの内訳 (バフ・デバフ・状態異常・行動不能の表示用) */
type PvpEffectStat = 'atk' | 'def' | 'spd' | 'crit' | 'taunt' | 'cleanse'
  | 'atkDown' | 'bind' | 'confuse' | 'anger' | 'glare' | 'poison'
  | 'defDown' | 'spdDown' | 'burn' | 'counter' | 'cover' | 'charge' | 'mpRestore';

interface PvpEvent {
  type: 'defend' | 'damage' | 'faint' | 'result'
    | 'skill' | 'heal' | 'revive' | 'buff' | 'debuff' | 'miss' | 'skip' | 'poison';
  side: PvpSide;
  fighterIdx: number;
  targetIdx?: number;
  /** damage イベントの対象側 (こんらんの味方攻撃では side と同じ側になる)。未設定なら相手側 */
  targetSide?: PvpSide;
  /**
   * 2026/12/11 追加(かばいの合図): かばいが発生した damage イベントだけに載る表示用の合図。
   * targetIdx がかばう側(実際にダメージを受けた者)、coveredFromIdx が本来の対象
   * (かばわれた味方、対象側チーム内の番号)。再生側はこの合図を見て、
   * かばう側が守る味方の前へ出る動きを出す。任意項目のため古いクライアントが
   * 無視しても壊れない。判定には使わない(両クライアントで同じ値になる)。
   */
  coveredFromIdx?: number;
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
  /**
   * 2026/12/15 追加(夜間バグ探し第3周): 効果を付けた直後の残りターンと倍率の実値。
   * 再生側バッジが技名から技を逆引きして近似表示していたため、合流(強い方・
   * 長い方を残す)後の実値とずれていた。イベントは通信に載らず両画面で同じ値になる。
   */
  effectTurns?: number;
  effectMult?: number;
  /** 挑発に付随する防御バフの実値 (stat='taunt' のときだけ) */
  effectDefTurns?: number;
  effectDefMult?: number;
  /** poison イベントの継続ダメージ名 (どく/やけど) */
  dotLabel?: string;
  /** こんらん・おこりで強制された攻撃のとき、その理由 */
  forced?: 'confuse' | 'anger';
  /**
   * 2026/12/16 追加(モーション点検loop14): skill / miss イベントの技の役割・属性。
   * まねた支援技は使用者自身の技に無い名前で届くため、再生側が名前検索だけでは
   * 役割・属性を既定(buff/使用者属性)に寄せてしまっていた。任意項目のため
   * 古いクライアントが無視しても壊れない(判定・数値には使わない)。
   */
  skillRole?: PvpSkillRole;
  skillElement?: ElementKey;
  /** まねて実行した技の宣言か(再生側でまねる合図と宣言文を出す) */
  viaMimic?: boolean;
  // 2026/12/16 追加(モーション点検loop16): 爆発系の自傷・とげの反撃の目印。
  // 再生側は通常攻撃モーションで殴りに行かず、被弾・数字だけを見せる。
  // 任意項目で、無い旧イベントは moveName+対象で拾う。
  selfDamage?: boolean;
  thorn?: boolean;
  // 2026/12/16 追加(モーション点検loop20): 攻撃技の cleanseSelf による
  // 部分浄化(攻撃力低下・足止めだけ)の目印。再生側が通常の cleanse
  // (全状態解除)と同じ消し方をすると、残るはずのこんらん・どく等の
  // バッジが再生中だけ消えてラウンド終了の同期で戻っていた。
  // 任意項目で、無い旧イベントは技の cleanseSelf 有無で拾う。
  cleanseSelf?: boolean;
  // loop29: 浄化・MP回復が空振りしたときの結果文。miss の既定文
  // (「には きかなかった」)では対象が術者になってしまうため任意項目で渡す。
  // 無い旧イベントは従来の役割別文言に落とす。
  missText?: string;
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
  fighter.dotLabel = undefined;
  fighter.defDebuffMult = 1;
  fighter.defDebuffTurns = 0;
  fighter.boundTurns = 0;
  fighter.counterStanceTurns = 0;
  fighter.counterMult = 0.7;
  fighter.counterUsedThisRound = false;
  fighter.coverTurns = 0;
  fighter.coverMult = 0.7;
  fighter.chargingSkillId = undefined;
  fighter.chargeTargetIdx = undefined;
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
  const buff = (fighter.defBuffTurns || 0) > 0 ? fighter.defBuffMult ?? 1 : 1;
  const debuff = (fighter.defDebuffTurns || 0) > 0 ? fighter.defDebuffMult ?? 1 : 1;
  return buff * debuff;
}

/** バフを反映したすばやさ (行動順の決定に使う) */
function pvpEffSpd(fighter: PvpFighter): number {
  return fighter.spd * ((fighter.spdBuffTurns || 0) > 0 ? fighter.spdBuffMult ?? 1 : 1);
}

/** バフを反映した会心率 (上限1.0は従来どおり) */
function pvpEffCritChance(fighter: PvpFighter, skill: PvpSkill | null): number {
  const buff = (fighter.critBuffTurns || 0) > 0 ? fighter.critBuffPct || 0 : 0;
  // 2026/12/13 変更(確率表示の合計表示): 表示と同じ calcCritRateTotal で
  // 合計する (対戦の上限は従来どおり1.0)
  return (typeof calcCritRateTotal === 'function')
    ? calcCritRateTotal(fighter.critChance + buff, skill?.critChance || 0)
    : Math.max(0, Math.min(0.65, fighter.critChance + (skill?.critChance || 0) + buff));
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

function pvpNormalizeActions(team: PvpTeam, opponent: PvpTeam, actions: PvpAction[]): PvpAction[] {
  // 2026/12/16 修正(判断待ち対応): cmd重複・不正で対戦を中断せず、協力と同じく
  // 決定的に丸める。最初の有効コマンドを採用し、後続重複・不正・欠落はぼうぎょ。
  // loop6: 不正コマンドは登録しない(ぼうぎょとして登録すると後続の有効
  // コマンドまで塞いでいた)。有効コマンドが1つも無い者だけぼうぎょになる。
  const byFighter = new Map<number, PvpAction>();
  const validTarget = (pool: PvpFighter[], targetIdx: unknown, wantAlive: boolean): boolean => (
    typeof targetIdx === 'number' && Number.isInteger(targetIdx)
    && !!pool[targetIdx] && (wantAlive ? pool[targetIdx]!.hp > 0 : pool[targetIdx]!.hp <= 0)
  );
  for (const action of (Array.isArray(actions) ? actions : [])) {
    if (!action || !Number.isInteger(action.fighterIdx) || byFighter.has(action.fighterIdx)) continue;
    const fighter = team.fighters[action.fighterIdx];
    if (!fighter || fighter.hp <= 0) continue;
    let normalized: PvpAction | null = null;
    if (action.type === 'defend') normalized = { fighterIdx: action.fighterIdx, type: 'defend' };
    else if (action.type === 'attack' && validTarget(opponent.fighters, action.targetIdx, true)) {
      normalized = { fighterIdx: action.fighterIdx, type: 'attack', targetIdx: action.targetIdx };
    } else if (action.type === 'skill') {
      const skill = fighter.skills.find((candidate) => candidate.id === action.skillId);
      const isChargeFire = !!skill?.chargeMult && fighter.chargingSkillId === skill.id;
      const mimicCost = skill?.mimic ? null : skill?.mpCost;
      if (skill && (isChargeFire || mimicCost === null || fighter.mp >= (mimicCost || 0))) {
        const targetOk = skill.targetMode === 'enemy' ? (isChargeFire || validTarget(opponent.fighters, action.targetIdx, true))
          : skill.targetMode === 'ally' ? validTarget(team.fighters, action.targetIdx, true)
          : skill.targetMode === 'fainted' ? validTarget(team.fighters, action.targetIdx, false)
          : ['enemyAll','allyAll','faintedAll','self'].includes(skill.targetMode);
        if (targetOk) normalized = { fighterIdx: action.fighterIdx, type: 'skill', targetIdx: action.targetIdx, skillId: action.skillId };
      }
    }
    if (normalized) byFighter.set(action.fighterIdx, normalized);
  }
  return team.fighters.map((fighter, fighterIdx) => ({ fighter, fighterIdx }))
    .filter(({ fighter }) => fighter.hp > 0)
    .map(({ fighterIdx }) => byFighter.get(fighterIdx) || { fighterIdx, type: 'defend' as const });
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
  parentActions = pvpNormalizeActions(parent, child, parentActions);
  childActions = pvpNormalizeActions(child, parent, childActions);
  // 2026/12/16 修正(loop6): ため攻撃の保存対象がラウンド開始時点で倒れているか
  // を控える。倒れていれば提出対象を使い、ラウンド中に倒れた場合は従来どおり
  // 先頭生存者へ振り替える(下の executeSkill)。
  const roundStartAlive: Record<PvpSide, boolean[]> = {
    parent: parent.fighters.map((f) => f.hp > 0),
    child: child.fighters.map((f) => f.hp > 0),
  };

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
    if (fighter.bound || (fighter.boundTurns || 0) > 0 || (fighter.glareTurns || 0) > 0) continue;
    // 2026/12/15 修正(夜間バグ探し第3周): おこり中は指示できず通常攻撃になるため、
    // ぼうぎょを送られても構えは付かない (軽減だけ残るのを防ぐ)。
    if ((fighter.angerTurns || 0) > 0) continue;
    if (fighter.chargingSkillId) continue; // ため中はぼうぎょできない
    fighter.defending = true;
  }

  // 行動順はバフ込みのすばやさで決める (ラウンド開始時点の状態で固定)
  const isMimicAction = (entry: { side: PvpSide; action: PvpAction }): boolean => {
    const fighter = teamFor(entry.side).fighters[entry.action.fighterIdx]!;
    const skill = entry.action.type === 'skill' && entry.action.skillId
      ? fighter.skills.find((s) => s.id === entry.action.skillId) : undefined;
    return !!skill?.mimic;
  };
  actionEntries.sort((a, b) => {
    const aMimic = isMimicAction(a); const bMimic = isMimicAction(b);
    if (aMimic !== bMimic) return aMimic ? 1 : -1; // まねるは必ず一番遅い
    const aFighter = teamFor(a.side).fighters[a.action.fighterIdx]!;
    const bFighter = teamFor(b.side).fighters[b.action.fighterIdx]!;
    return pvpEffSpd(bFighter) - pvpEffSpd(aFighter)
      || (a.side === b.side ? a.action.fighterIdx - b.action.fighterIdx : a.side === 'parent' ? -1 : 1);
  });

  const random = pvpRandom(seed);
  const events: PvpEvent[] = [];
  // まねる用: 陣営ごとに直前に使われたとくぎ (ラウンドをまたいで持ち越す)
  const lastSkillBySide: { parent?: { skill: PvpSkill; fighterIdx: number }; child?: { skill: PvpSkill; fighterIdx: number } } = {
    parent: state.lastSkillBySide?.parent ? { skill: { ...state.lastSkillBySide.parent.skill }, fighterIdx: state.lastSkillBySide.parent.fighterIdx } : undefined,
    child: state.lastSkillBySide?.child ? { skill: { ...state.lastSkillBySide.child.skill }, fighterIdx: state.lastSkillBySide.child.fighterIdx } : undefined,
  };

  /** 通常攻撃・攻撃技のダメージ計算と反映 (倍率の数値は従来どおり。バフ・デバフは倍率として掛ける) */
  const applyDamage = (
    side: PvpSide, actorIdx: number, targetSide: PvpSide, targetIdx: number,
    skill: PvpSkill | null, forced?: 'anger', opts?: { chargeFire?: boolean },
  ): number => {
    const actor = teamFor(side).fighters[actorIdx]!;
    // 2026/12/11 追加(キャラ強さ調整): かばう(全員型)。挑発中がいないときだけ、
    // 敵からの単体攻撃をかばう側が代わりに受ける(こんらん攻撃は別経路で対象外)。
    let recipientIdx = targetIdx;
    let covered = false;
    if (side !== targetSide) {
      const targetTeam = teamFor(targetSide).fighters;
      const hasTaunter = targetTeam.some((x) => x.hp > 0 && (x.tauntTurns || 0) > 0);
      if (!hasTaunter) {
        const ci = targetTeam.findIndex((x, i) => i !== targetIdx && x.hp > 0 && (x.coverTurns || 0) > 0);
        if (ci >= 0) { recipientIdx = ci; covered = true; }
      }
    }
    const target = teamFor(targetSide).fighters[recipientIdx]!;
    if (covered) {
      // targetIdx は かばわれた味方の番号(飛び出しの再生用)
      events.push({ type: 'buff', side: targetSide, fighterIdx: recipientIdx, targetIdx, stat: 'cover', moveName: 'かばう', effectTurns: target.coverTurns || 0, effectMult: target.coverMult ?? 0.7 });
    }
    const baseDamage = Math.max(1, Math.round(actor.atk + random() * 5));
    const affinity = skill ? pvpAffinity(skill.element, target.element) : 1;
    // 倍率は通常戦闘と共通の SKILL_ATTACK_POWER_BONUS (config.ts)。
    // 対戦ではこれに ELEMENT_ATK_STAB (1.25) も掛けるのが仕様 (2026/12/05 監査で確認)。
    // 通常戦闘では STAB は属性こうげき側の式にだけ付くが、対戦のとくぎは
    // 属性こうげきを兼ねる1本の技なので、とくぎ側にも意図的に STAB を掛けている。
    // そのぶん対戦のとくぎは通常戦闘より相対的に 25% 強い。数値は変えない。
    // 2026/12/11 追加(キャラ強さ調整): 背水の一撃はHP割合で倍率が変わり、
    // ため攻撃の発動は chargeMult を倍率にする。
    const hpRatio = actor.maxHp > 0 ? actor.hp / actor.maxHp : 1;
    const baseMult = skill
      ? (opts?.chargeFire ? (skill.chargeMult || skill.dmgMult) : skill.desperate ? 1.2 + (1 - hpRatio) * 1.8 : skill.dmgMult)
      : 1;
    const skillMultiplier = skill ? baseMult * SKILL_ATTACK_POWER_BONUS * ELEMENT_ATK_STAB : 1;
    let damage = Math.max(1, Math.round(baseDamage * affinity * skillMultiplier * pvpAtkMult(actor)));
    const critical = random() < pvpEffCritChance(actor, skill);
    if (critical) damage = Math.round(damage * 1.7);
    if (target.defending) {
      damage = Math.max(1, Math.round(damage * DEFEND_DAMAGE_REDUCTION));
    }
    damage = Math.max(1, Math.round(damage * pvpDefMult(target)));
    if (covered) damage = Math.max(1, Math.round(damage * (target.coverMult ?? 0.7)));

    target.hp = Math.max(0, target.hp - damage);
    events.push({
      type: 'damage',
      side,
      fighterIdx: actorIdx,
      targetIdx: recipientIdx,
      targetSide,
      damage,
      critical,
      affinity,
      moveName: skill?.name || 'こうげき',
      actionType: skill ? 'skill' : 'attack',
      mpCost: skill ? (opts?.chargeFire ? 0 : skill.mpCost) : 0,
      ...(covered ? { coveredFromIdx: targetIdx } : {}),
      ...(forced ? { forced } : {}),
    });
    if (target.hp === 0) {
      target.chargingSkillId = undefined;
      target.chargeTargetIdx = undefined;
      events.push({ type: 'faint', side: targetSide, fighterIdx: recipientIdx });
    }
    // 2026/12/11 追加(キャラ強さ調整): 攻撃技の吸収(与ダメージ割合を回復)
    if (skill?.lifestealPct && actor.hp > 0 && actor.hp < actor.maxHp) {
      const before = actor.hp;
      actor.hp = Math.min(actor.maxHp, actor.hp + Math.max(1, Math.round(damage * skill.lifestealPct)));
      if (actor.hp > before) events.push({ type: 'heal', side, fighterIdx: actorIdx, amount: actor.hp - before, moveName: skill.name });
    }
    // 2026/12/11 追加(キャラ強さ調整): 反撃の構え。直接攻撃を受けて生き残ったら
    // 攻撃×counterMult で反撃する(乱数は使わない)。2026/12/16 変更:
    // かばう中は攻撃行動ごとに1回(applyDamage 1回=1行動で、多段・全体の
    // 集約でも重ねない)、かばう無しは従来どおり1ラウンド1回まで。
    // 反撃イベント自体は applyDamage を通らないので連鎖しない。
    if (side !== targetSide && target.hp > 0 && actor.hp > 0 && (target.counterStanceTurns || 0) > 0
      && ((target.coverTurns || 0) > 0 || !target.counterUsedThisRound)) {
      target.counterUsedThisRound = true;
      let cdmg = Math.max(1, Math.round(target.atk * pvpAtkMult(target) * (target.counterMult ?? 0.7)));
      cdmg = Math.max(1, Math.round(cdmg * pvpDefMult(actor)));
      actor.hp = Math.max(0, actor.hp - cdmg);
      events.push({
        type: 'damage', side: targetSide, fighterIdx: recipientIdx, targetIdx: actorIdx, targetSide: side,
        damage: cdmg, critical: false, affinity: 1, moveName: '反撃', actionType: 'attack', mpCost: 0,
      });
      if (actor.hp === 0) {
        actor.chargingSkillId = undefined;
        actor.chargeTargetIdx = undefined;
        events.push({ type: 'faint', side, fighterIdx: actorIdx });
      }
    }
    // 2026/12/10 追加(うに大王のとげの反撃): 攻撃を受けて生き残ったうに大王は、
    // 攻撃者にその最大HPの2%のダメージを返す。乱数を使わないので両クライアントで一致する。
    // 2026/12/15 修正(夜間バグ探し第3周): 表示用モデル名だけの偽装でとげが付かないよう、
    // 名前(進化形含む)・属性・モデルがそろった本物だけに付ける。
    if (target.hp > 0 && actor.hp > 0 && target.model?.typeName === 'うに大王'
      && (target.name === 'うに大王' || target.name === '深海のうに大王')
      && target.element === 'water') {
      const thorn = Math.max(1, Math.round(actor.maxHp * 0.02));
      actor.hp = Math.max(0, actor.hp - thorn);
      events.push({
        type: 'damage',
        side: targetSide,
        fighterIdx: recipientIdx,
        targetIdx: actorIdx,
        targetSide: side,
        damage: thorn,
        critical: false,
        affinity: 1,
        thorn: true,
        moveName: 'とげの反撃',
        actionType: 'attack',
        mpCost: 0,
      });
      if (actor.hp === 0) {
        actor.chargingSkillId = undefined;
        actor.chargeTargetIdx = undefined;
        events.push({ type: 'faint', side, fighterIdx: actorIdx });
      }
    }
    return recipientIdx;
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
      // loop17: 他の気絶経路(applyDamage)とそろえ、ためも中断する。
      // 従来はこんらん攻撃で倒れた場合だけためが残り、同ラウンドに
      // 復活すると翌ラウンドにため攻撃が発動してしまっていた。
      target.chargingSkillId = undefined;
      target.chargeTargetIdx = undefined;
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
  const rollAilments = (targetSide: PvpSide, targetIdx: number, skill: PvpSkill): boolean => {
    const target = teamFor(targetSide).fighters[targetIdx]!;
    if (target.hp <= 0) return false;
    let appliedAny = false;
    if ((skill.confuseChance || 0) > 0 && random() < (skill.confuseChance as number)) {
      target.confuseTurns = skill.confuseTurns || 2;
      appliedAny = true; events.push({ type: 'debuff', side: targetSide, fighterIdx: targetIdx, stat: 'confuse', moveName: skill.name, effectTurns: target.confuseTurns });
    }
    if ((skill.angerChance || 0) > 0 && random() < (skill.angerChance as number)) {
      target.angerTurns = skill.angerTurns || 2;
      appliedAny = true; events.push({ type: 'debuff', side: targetSide, fighterIdx: targetIdx, stat: 'anger', moveName: skill.name, effectTurns: target.angerTurns });
    }
    if ((skill.glareChance || 0) > 0 && random() < (skill.glareChance as number)) {
      target.glareTurns = skill.glareTurns || 1;
      appliedAny = true; events.push({ type: 'debuff', side: targetSide, fighterIdx: targetIdx, stat: 'glare', moveName: skill.name, effectTurns: target.glareTurns });
    }
    if ((skill.poisonChance || 0) > 0 && random() < (skill.poisonChance as number)) {
      target.dotTurns = skill.poisonTurns || 3;
      target.dotPctPerTurn = skill.poisonPct || 0.06;
      target.dotLabel = 'どく';
      appliedAny = true; events.push({ type: 'debuff', side: targetSide, fighterIdx: targetIdx, stat: 'poison', moveName: skill.name, effectTurns: target.dotTurns, effectMult: target.dotPctPerTurn });
    }
    if ((skill.burnChance || 0) > 0 && random() < (skill.burnChance as number)) {
      target.dotTurns = skill.burnTurns || 3;
      target.dotPctPerTurn = skill.burnPct || 0.06;
      target.dotLabel = 'やけど';
      appliedAny = true; events.push({ type: 'debuff', side: targetSide, fighterIdx: targetIdx, stat: 'burn', moveName: skill.name, effectTurns: target.dotTurns, effectMult: target.dotPctPerTurn });
    }
    return appliedAny;
  };

  /** デバフ系効果 (攻撃力低下・足止め・状態異常) を命中した対象へ付ける */
  const applyDebuffEffects = (targetSide: PvpSide, targetIdx: number, skill: PvpSkill): boolean => {
    let appliedAny = false;
    const target = teamFor(targetSide).fighters[targetIdx]!;
    if (skill.atkDebuffMult) {
      const mergedPvpAtkDown = (typeof mergeBuffMultState === 'function') ? mergeBuffMultState(target.atkDebuffMult, target.atkDebuffTurns, skill.atkDebuffMult, skill.debuffTurns || 2, 'lower') : { mult: skill.atkDebuffMult, turns: skill.debuffTurns || 2 };
      target.atkDebuffMult = mergedPvpAtkDown.mult;
      target.atkDebuffTurns = mergedPvpAtkDown.turns;
      appliedAny = true; events.push({ type: 'debuff', side: targetSide, fighterIdx: targetIdx, stat: 'atkDown', moveName: skill.name, effectTurns: target.atkDebuffTurns, effectMult: target.atkDebuffMult });
    }
    if (skill.defDebuffMult) {
      const mergedPvpDefDown = (typeof mergeBuffMultState === 'function') ? mergeBuffMultState(target.defDebuffMult, target.defDebuffTurns, skill.defDebuffMult, skill.debuffTurns || 2, 'higher') : { mult: skill.defDebuffMult, turns: skill.debuffTurns || 2 };
      target.defDebuffMult = mergedPvpDefDown.mult;
      target.defDebuffTurns = mergedPvpDefDown.turns;
      appliedAny = true; events.push({ type: 'debuff', side: targetSide, fighterIdx: targetIdx, stat: 'defDown', moveName: skill.name, effectTurns: target.defDebuffTurns, effectMult: target.defDebuffMult });
    }
    if (skill.spdDebuffMult) {
      const mergedPvpSpdDown = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(target.spdBuffMult, target.spdBuffTurns, skill.spdDebuffMult, skill.debuffTurns || 2) : { mult: skill.spdDebuffMult, turns: skill.debuffTurns || 2 };
      target.spdBuffMult = mergedPvpSpdDown.mult;
      target.spdBuffTurns = mergedPvpSpdDown.turns;
      appliedAny = true; events.push({ type: 'debuff', side: targetSide, fighterIdx: targetIdx, stat: 'spdDown', moveName: skill.name, effectTurns: target.spdBuffTurns, effectMult: target.spdBuffMult });
    }
    if (skill.bindTarget) {
      target.bound = true;
      target.boundTurns = Math.max(target.boundTurns || 0, skill.bindTurns || 1);
      appliedAny = true; events.push({ type: 'debuff', side: targetSide, fighterIdx: targetIdx, stat: 'bind', moveName: skill.name, effectTurns: target.boundTurns || 0 });
    }
    if (rollAilments(targetSide, targetIdx, skill)) appliedAny = true;
    return appliedAny;
  };

  const hasDebuffRiders = (skill: PvpSkill): boolean => Boolean(
    skill.bindTarget || skill.atkDebuffMult || skill.defDebuffMult || skill.spdDebuffMult
    || skill.confuseChance || skill.angerChance
    || skill.glareChance || skill.poisonChance || skill.burnChance,
  );

  /**
   * 技の実行。敵単体対象の技は、対象が倒れていたら通常戦闘と同じく次の生存者へ流れる
   * (2026/12/07 仕様合わせ。生存者がいなければ空振りでMPも消費しない)。
   * 味方対象(回復・蘇生)は対象の保存どおりで、流れない。
   */
  const executeSkill = (side: PvpSide, action: PvpAction, actor: PvpFighter, skill: PvpSkill, opts?: { viaMimic?: boolean }): void => {
    const own = teamFor(side);
    const opp = opposingTeamFor(side);
    const oppSide = otherSide(side);
    // 2026/12/11 追加(キャラ強さ調整): 発酵のめぐみは対戦では使えない(MP消費なし)。
    if (skill.nutritionGain) {
      events.push({ type: 'skill', side, fighterIdx: action.fighterIdx, moveName: skill.name, mpCost: 0, skillRole: skill.role, skillElement: skill.element, viaMimic: !!opts?.viaMimic });
      // loop34: 結果文が無いと再生側が術者名で「には きかなかった」と出し、
      // 誰に効かなかったのか分からなかった(協力の「協力では つかえない！」と同じ形)。
      events.push({ type: 'miss', side, fighterIdx: action.fighterIdx, moveName: skill.name, skillRole: skill.role, skillElement: skill.element, viaMimic: !!opts?.viaMimic, missText: '対戦では つかえない！' });
      return;
    }
    // 2026/12/11 追加(キャラ強さ調整): まねる。同じ陣営で直前に使われたとくぎを
    // そのまま実行する。MPはまねた技のコスト。もとが無ければMP消費なしで不発。
    if (skill.mimic) {
      const rec = lastSkillBySide[otherSide(side)]; // 敵のターンの技をまねる
      const mimicMpCost = rec ? ((typeof skillMpCostForLevel === 'function')
        ? skillMpCostForLevel(rec.skill.baseMpCost ?? rec.skill.mpCost ?? 0, actor.level || 1)
        : rec.skill.mpCost) : 0;
      if (!rec || actor.mp < mimicMpCost) {
        events.push({ type: 'skill', side, fighterIdx: action.fighterIdx, moveName: skill.name, mpCost: 0, skillRole: skill.role, skillElement: skill.element });
        // loop34: まねる不発も結果文が無く、再生側が術者名で「には きかなかった」と
        // 出していた。通常・協力の「まねる もとが ない！」/MP不足の理由にそろえる。
        events.push({ type: 'miss', side, fighterIdx: action.fighterIdx, moveName: skill.name, skillRole: skill.role, skillElement: skill.element, missText: !rec ? `${actor.name} は まねる もとが ない！` : 'MPが たりない！' });
        return;
      }
      const eff = { ...rec.skill, mpCost: mimicMpCost };
      let effTargetIdx: number | undefined = action.targetIdx;
      if (eff.targetMode === 'ally') {
        const living = own.fighters.map((x, i) => ({ x, i })).filter(({ x }) => x.hp > 0)
          .sort((a, b) => (a.x.hp / a.x.maxHp) - (b.x.hp / b.x.maxHp));
        effTargetIdx = living.length ? living[0]!.i : action.fighterIdx;
      } else if (eff.targetMode === 'fainted') {
        const fi = own.fighters.findIndex((x) => x.hp <= 0);
        effTargetIdx = fi >= 0 ? fi : action.fighterIdx;
      }
      // 2026/12/16 修正(モーション点検loop14): 支援技をまねると、まねる技の宣言と
      // 記録技の宣言が二重に出て待ちも850ms×2になっていた。支援技は記録技側の
      // 宣言1本に寄せ(viaMimic で合図を出す)、攻撃技は従来どおりまねる宣言→
      // ダメージの形を保つ。効果・数値・MPは変えない。
      if (eff.role === 'attack') {
        events.push({ type: 'skill', side, fighterIdx: action.fighterIdx, moveName: skill.name, mpCost: 0, skillRole: skill.role, skillElement: skill.element });
      }
      executeSkill(side, { fighterIdx: action.fighterIdx, type: 'skill', targetIdx: effTargetIdx, skillId: eff.id }, actor, eff, { viaMimic: true });
      return;
    }
    // 2026/12/11 追加(キャラ強さ調整): ため攻撃。ためたターンはMPを消費して構えるだけ、
    // 次のラウンドにMP再消費なしで発動する(対象はためた時点の控え)。
    const chargeFire = !!skill.chargeMult && actor.chargingSkillId === skill.id;
    // 保存対象がラウンド開始時点で倒れていれば、提出対象(送信側が生きている
    // 相手へ切り替えて送る)を使う。開始時点で生きていて途中で倒れた場合は
    // 下の先頭生存者への振り替え(現行維持)。
    const savedChargeTargetDeadAtStart = chargeFire && actor.chargeTargetIdx !== undefined
      && !roundStartAlive[oppSide][actor.chargeTargetIdx];
    let enemyTargetIdx = chargeFire && !savedChargeTargetDeadAtStart
      ? (actor.chargeTargetIdx ?? action.targetIdx!) : action.targetIdx!;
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
      events.push({ type: 'skill', side, fighterIdx: action.fighterIdx, moveName: skill.name, mpCost: 0, skillRole: skill.role, skillElement: skill.element, viaMimic: !!opts?.viaMimic });
      // loop35: 結果文が無いと再生側が術者名で「には きかなかった」と出し、
      // 倒れた対象ではなく術者に効かなかったように読めた(loop34の横展開漏れ)。
      // 通常・協力と同じく対象名と理由を出す。蘇生は再生側の定型文で足りる。
      const invalidAlly = skill.targetMode === 'ally' ? own.fighters[action.targetIdx!] : undefined;
      const missText = invalidAlly
        ? (skill.role === 'heal'
          ? `${invalidAlly.name} は たおれていて かいふくできなかった！`
          : `${invalidAlly.name} は たおれていて こうかは なかった！`)
        : undefined;
      events.push({ type: 'miss', side, fighterIdx: action.fighterIdx, moveName: skill.name, skillRole: skill.role, skillElement: skill.element, viaMimic: !!opts?.viaMimic, ...(missText ? { missText } : {}) });
      return;
    }
    if (skill.chargeMult && !chargeFire) {
      actor.mp -= skill.mpCost;
      actor.chargingSkillId = skill.id;
      actor.chargeTargetIdx = action.targetIdx;
      events.push({ type: 'skill', side, fighterIdx: action.fighterIdx, moveName: skill.name, mpCost: skill.mpCost, skillRole: skill.role, skillElement: skill.element, viaMimic: !!opts?.viaMimic });
      events.push({ type: 'buff', side, fighterIdx: action.fighterIdx, stat: 'charge', moveName: skill.name });
      return;
    }
    if (chargeFire) {
      actor.chargingSkillId = undefined;
      actor.chargeTargetIdx = undefined;
    } else {
      actor.mp -= skill.mpCost;
    }
    // まねるの記録(必殺・復活系・ため攻撃・まねる自体・発酵のめぐみは記録しない)
    // 2026/12/14 修正(朝までのバグ見つけ): まねて実行した技を自陣の記録として
    // 再記録していて、まね返し連鎖が起きていた。通常・協力と同じく再記録しない。
    if (!opts?.viaMimic && !skill.mimic && !skill.chargeMult && skill.role !== 'revive' && !skill.revivePct && !skill.nutritionGain) {
      lastSkillBySide[side] = { skill: { ...skill }, fighterIdx: action.fighterIdx };
    }

    if (skill.role === 'attack') {
      // 2026/12/14 修正(朝までのバグ見つけ): かばわれた攻撃のデバフ・状態異常が
      // 本来の対象に付いていた。実際に受けた者(かばう役)へ付ける。
      const recipientIdx = applyDamage(side, action.fighterIdx, oppSide, enemyTargetIdx, skill, undefined, { chargeFire });
      const target = opp.fighters[recipientIdx]!;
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
            selfDamage: true,
            skillElement: skill.element,
            moveName: 'ばくはつの反動',
            actionType: 'attack',
            mpCost: 0,
          });
        }
      }
      // 攻撃技についたデバフ効果は1回の命中抽選でまとめて決まる (通常戦闘と同じ)
      if (target.hp > 0 && hasDebuffRiders(skill)) {
        if (random() < (skill.hitRate ?? 1)) applyDebuffEffects(oppSide, recipientIdx, skill);
        else events.push({ type: 'miss', side: oppSide, fighterIdx: recipientIdx, moveName: skill.name, skillRole: skill.role, skillElement: skill.element, viaMimic: !!opts?.viaMimic });
      }
      if (skill.cleanseSelf) {
        let pvpCleanseSelfAny = false; // loop33: 誰も解けていないと宣言だけで無言だった(通常戦闘loop30と同じ結果表示)
        own.fighters.forEach((fighter, idx) => {
          if ((fighter.atkDebuffTurns || 0) > 0 || fighter.bound || (fighter.boundTurns || 0) > 0) {
            fighter.atkDebuffTurns = 0;
            fighter.atkDebuffMult = 1;
            fighter.bound = false;
            // 2026/12/16 修正(モーション点検loop19): bound だけ消して
            // boundTurns が残っていたため、浄化したはずの味方が同ラウンドも
            // 翌ラウンドも足止めで飛ばされ、バッジだけ消えて見えていた。
            // 通常戦闘の味方側 cleanseSelf と同じく残り回数も消す。
            fighter.boundTurns = 0;
            // loop28: 倒れた味方は状態だけ解き、緑の光・反応のイベントは
            // 出さない(通常戦闘cleanseSelfは生存者だけに演出する)。
            if (fighter.hp > 0) { pvpCleanseSelfAny = true; events.push({ type: 'buff', side, fighterIdx: idx, stat: 'cleanse', moveName: skill.name, cleanseSelf: true }); }
          }
        });
        if (!pvpCleanseSelfAny) events.push({ type: 'miss', side, fighterIdx: action.fighterIdx, moveName: skill.name, skillRole: skill.role, skillElement: skill.element, viaMimic: !!opts?.viaMimic, missText: 'からだの へんかは なかった！' });
      }
      return;
    }

    events.push({
      type: 'skill', side, fighterIdx: action.fighterIdx, moveName: skill.name, mpCost: skill.mpCost,
      skillRole: skill.role, skillElement: skill.element, viaMimic: !!opts?.viaMimic,
    });

    switch (skill.targetMode) {
      case 'enemy': {
        // 2026/12/16 修正(判断待ち対応): デバフ技もかばう役に集まる(他モードと統一)
        const debuffCoverIdx = (() => {
          if (opp.fighters.some((x) => x.hp > 0 && (x.tauntTurns || 0) > 0)) return enemyTargetIdx;
          const ci = opp.fighters.findIndex((x, i) => i !== enemyTargetIdx && x.hp > 0 && (x.coverTurns || 0) > 0);
          return ci >= 0 ? ci : enemyTargetIdx;
        })();
        if (debuffCoverIdx !== enemyTargetIdx) events.push({ type: 'buff', side: oppSide, fighterIdx: debuffCoverIdx, targetIdx: enemyTargetIdx, stat: 'cover', moveName: 'かばう', effectTurns: opp.fighters[debuffCoverIdx]?.coverTurns || 0, effectMult: opp.fighters[debuffCoverIdx]?.coverMult ?? 0.7 });
        if (random() < (skill.hitRate ?? 1)) {
          // 2026/12/17 修正(夜間点検): 吸収回復は実際に付いたときだけ
          const debuffApplied = applyDebuffEffects(oppSide, debuffCoverIdx, skill);
          if (debuffApplied && skill.lifestealPct && actor.hp > 0 && actor.hp < actor.maxHp) {
            const before = actor.hp;
            actor.hp = Math.min(actor.maxHp, actor.hp + Math.max(1, Math.round(actor.maxHp * skill.lifestealPct)));
            if (actor.hp > before) events.push({ type: 'heal', side, fighterIdx: action.fighterIdx, amount: actor.hp - before, moveName: skill.name });
          }
        } else events.push({ type: 'miss', side: oppSide, fighterIdx: debuffCoverIdx, moveName: skill.name, skillRole: skill.role, skillElement: skill.element, viaMimic: !!opts?.viaMimic });
        break;
      }
      case 'enemyAll': {
        let hitAny = false;
        // 全体デバフはかばう役だけに集まる(挑発中は集約しない)
        const allCoverIdx = opp.fighters.some((x) => x.hp > 0 && (x.tauntTurns || 0) > 0) ? -1
          : opp.fighters.findIndex((x) => x.hp > 0 && (x.coverTurns || 0) > 0);
        const debuffIdxs = (allCoverIdx >= 0 && opp.fighters.filter((x) => x.hp > 0).length > 1)
          ? [allCoverIdx] : opp.fighters.map((_, i) => i);
        if (debuffIdxs.length === 1 && allCoverIdx >= 0 && opp.fighters.filter((x) => x.hp > 0).length > 1) {
          events.push({ type: 'buff', side: oppSide, fighterIdx: allCoverIdx, stat: 'cover', moveName: 'かばう', effectTurns: opp.fighters[allCoverIdx]?.coverTurns || 0, effectMult: opp.fighters[allCoverIdx]?.coverMult ?? 0.7 });
        }
        debuffIdxs.forEach((targetIdx) => { const target = opp.fighters[targetIdx]!;
          if (target.hp <= 0) return;
          if (random() < (skill.hitRate ?? 1)) { if (applyDebuffEffects(oppSide, targetIdx, skill)) hitAny = true; }
          else events.push({ type: 'miss', side: oppSide, fighterIdx: targetIdx, moveName: skill.name, skillRole: skill.role, skillElement: skill.element, viaMimic: !!opts?.viaMimic });
        });
        if (hitAny && skill.lifestealPct && actor.hp > 0 && actor.hp < actor.maxHp) {
          const before = actor.hp;
          actor.hp = Math.min(actor.maxHp, actor.hp + Math.max(1, Math.round(actor.maxHp * skill.lifestealPct)));
          if (actor.hp > before) events.push({ type: 'heal', side, fighterIdx: action.fighterIdx, amount: actor.hp - before, moveName: skill.name });
        }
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
            const before = target.hp;
            target.hp = Math.min(target.maxHp, target.hp + Math.max(1, Math.round(target.maxHp * (skill.healPct || 0))));
            // loop28: 満タンの対象ごとに「0回復」イベント(ログ+待ち)を
            // 出していた。実際に増えた対象だけ出し、全員満タンなら
            // 先頭1人分の0回復で1回だけ伝える(協力・通常戦闘と同じ)。
            if (target.hp > before) {
              healedAny = true;
              events.push({ type: 'heal', side, fighterIdx: targetIdx, amount: target.hp - before, moveName: skill.name });
            }
          });
          if (!healedAny) {
            const firstLiving = targetIdxs.find((idx) => own.fighters[idx]!.hp > 0);
            if (firstLiving !== undefined) events.push({ type: 'heal', side, fighterIdx: firstLiving, amount: 0, moveName: skill.name });
            else events.push({ type: 'miss', side, fighterIdx: action.fighterIdx, moveName: skill.name, skillRole: skill.role, skillElement: skill.element, viaMimic: !!opts?.viaMimic });
          }
        }
        const turns = skill.buffTurns || 3;
        targetIdxs.forEach((targetIdx) => {
          const target = own.fighters[targetIdx]!;
          if (skill.atkBuffMult) {
            const mergedPvpAtkBuff = (typeof mergeBuffMultState === 'function') ? mergeBuffMultState(target.atkBuffMult, target.atkBuffTurns, skill.atkBuffMult, turns, 'higher') : { mult: skill.atkBuffMult, turns };
            target.atkBuffMult = mergedPvpAtkBuff.mult;
            target.atkBuffTurns = mergedPvpAtkBuff.turns;
            events.push({ type: 'buff', side, fighterIdx: targetIdx, stat: 'atk', moveName: skill.name, effectTurns: target.atkBuffTurns, effectMult: target.atkBuffMult });
          }
          if (skill.defBuffMult) {
            const mergedPvpDefBuff = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(target.defBuffMult, target.defBuffTurns, skill.defBuffMult, turns) : { mult: skill.defBuffMult, turns };
            target.defBuffMult = mergedPvpDefBuff.mult;
            target.defBuffTurns = mergedPvpDefBuff.turns;
            events.push({ type: 'buff', side, fighterIdx: targetIdx, stat: 'def', moveName: skill.name, effectTurns: target.defBuffTurns, effectMult: target.defBuffMult });
          }
          if (skill.spdBuffMult) {
            const mergedPvpSpdBuff = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(target.spdBuffMult, target.spdBuffTurns, skill.spdBuffMult, turns) : { mult: skill.spdBuffMult, turns };
            target.spdBuffMult = mergedPvpSpdBuff.mult;
            target.spdBuffTurns = mergedPvpSpdBuff.turns;
            events.push({ type: 'buff', side, fighterIdx: targetIdx, stat: 'spd', moveName: skill.name, effectTurns: target.spdBuffTurns, effectMult: target.spdBuffMult });
          }
          if (skill.critBuffPct) {
            const mergedPvpCritBuff = (typeof mergeBuffMultState === 'function') ? mergeBuffMultState(target.critBuffPct, target.critBuffTurns, skill.critBuffPct, turns, 'higher') : { mult: skill.critBuffPct, turns };
            target.critBuffPct = mergedPvpCritBuff.mult;
            target.critBuffTurns = mergedPvpCritBuff.turns;
            events.push({ type: 'buff', side, fighterIdx: targetIdx, stat: 'crit', moveName: skill.name, effectTurns: target.critBuffTurns, effectMult: target.critBuffPct });
          }
        });
        // 2026/12/11 追加(キャラ強さ調整): 状態異常解除・MP回復・かばう・反撃の構え
        if (skill.cleanse) {
          let pvpCleansedAny = false; // loop29: 空振りが宣言だけで無言だった
          const cleanseIdxs = skill.cleanse === 'all'
            ? own.fighters.map((_, idx) => idx).filter((idx) => own.fighters[idx]!.hp > 0)
            : targetIdxs;
          cleanseIdxs.forEach((targetIdx) => {
            const target = own.fighters[targetIdx]!;
            if (target.hp <= 0) return;
            const had = (target.atkDebuffTurns || 0) > 0 || target.bound || (target.boundTurns || 0) > 0
              || (target.defDebuffTurns || 0) > 0 || ((target.spdBuffTurns || 0) > 0 && (target.spdBuffMult ?? 1) < 1)
              || (target.confuseTurns || 0) > 0 || (target.angerTurns || 0) > 0 || (target.glareTurns || 0) > 0
              || (target.dotTurns || 0) > 0;
            target.atkDebuffTurns = 0; target.atkDebuffMult = 1;
            target.bound = false; target.boundTurns = 0;
            target.defDebuffTurns = 0; target.defDebuffMult = 1;
            if ((target.spdBuffTurns || 0) > 0 && (target.spdBuffMult ?? 1) < 1) { target.spdBuffMult = 1; target.spdBuffTurns = 0; } // 周AU: 残り0の古い倍率に触らない
            target.confuseTurns = 0; target.angerTurns = 0; target.glareTurns = 0;
            target.dotTurns = 0; target.dotPctPerTurn = 0; target.dotLabel = undefined;
            if (had) { pvpCleansedAny = true; events.push({ type: 'buff', side, fighterIdx: targetIdx, stat: 'cleanse', moveName: skill.name }); }
          });
          if (!pvpCleansedAny) events.push({ type: 'miss', side, fighterIdx: action.fighterIdx, moveName: skill.name, skillRole: skill.role, skillElement: skill.element, viaMimic: !!opts?.viaMimic, missText: 'からだの へんかは なかった！' });
        }
        if (skill.mpRestore) {
          let pvpMpRestoredAny = false; // loop29: 全員MP満タンが宣言だけで無言だった
          targetIdxs.forEach((targetIdx) => {
            const target = own.fighters[targetIdx]!;
            if (target.hp <= 0) return;
            const before = target.mp;
            target.mp = Math.min(target.maxMp, target.mp + (skill.mpRestore || 0));
            if (target.mp > before) { pvpMpRestoredAny = true; events.push({ type: 'buff', side, fighterIdx: targetIdx, stat: 'mpRestore', amount: target.mp - before, moveName: skill.name }); }
          });
          if (!pvpMpRestoredAny) events.push({ type: 'miss', side, fighterIdx: action.fighterIdx, moveName: skill.name, skillRole: skill.role, skillElement: skill.element, viaMimic: !!opts?.viaMimic, missText: 'みかたの MPは まんたんだ！' });
        }
        if (skill.coverTurns) {
          own.fighters.forEach((x, i) => { if (i !== action.fighterIdx) x.coverTurns = 0; });
          actor.coverTurns = skill.coverTurns;
          actor.coverMult = skill.coverMult ?? 0.7;
          if (skill.selfDefBuffMult) {
            const m = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(actor.defBuffMult, actor.defBuffTurns, skill.selfDefBuffMult, skill.coverTurns) : { mult: skill.selfDefBuffMult, turns: skill.coverTurns };
            actor.defBuffMult = m.mult; actor.defBuffTurns = m.turns;
          }
          events.push({ type: 'buff', side, fighterIdx: action.fighterIdx, stat: 'cover', moveName: skill.name, effectTurns: actor.coverTurns, effectMult: actor.coverMult });
        }
        if (skill.counterTurns) {
          actor.counterStanceTurns = skill.counterTurns;
          actor.counterMult = skill.counterMult ?? 0.7;
          if (skill.selfDefBuffMult && !skill.coverTurns) {
            const m = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(actor.defBuffMult, actor.defBuffTurns, skill.selfDefBuffMult, skill.counterTurns) : { mult: skill.selfDefBuffMult, turns: skill.counterTurns };
            actor.defBuffMult = m.mult; actor.defBuffTurns = m.turns;
          }
          events.push({ type: 'buff', side, fighterIdx: action.fighterIdx, stat: 'counter', moveName: skill.name, effectTurns: actor.counterStanceTurns, effectMult: actor.counterMult });
        }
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
        if (!revivedAny) events.push({ type: 'miss', side, fighterIdx: action.fighterIdx, moveName: skill.name, skillRole: skill.role, skillElement: skill.element, viaMimic: !!opts?.viaMimic });
        // 復活+回復の技: いちばん傷ついた生存味方1人を回復する
        if (skill.healPct) {
          const living = own.fighters.map((x, i) => ({ x, i })).filter(({ x }) => x.hp > 0)
            .sort((a, b) => (a.x.hp / a.x.maxHp) - (b.x.hp / b.x.maxHp));
          const healOne = living[0];
          if (healOne && healOne.x.hp < healOne.x.maxHp) {
            const before = healOne.x.hp;
            healOne.x.hp = Math.min(healOne.x.maxHp, healOne.x.hp + Math.max(1, Math.round(healOne.x.maxHp * (skill.healPct || 0))));
            events.push({ type: 'heal', side, fighterIdx: healOne.i, amount: healOne.x.hp - before, moveName: skill.name });
          }
        }
        break;
      }
      case 'self': {
        actor.tauntTurns = skill.tauntTurns || 0;
        if (skill.selfDefBuffMult) {
          const mergedPvpSelfDef = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(actor.defBuffMult, actor.defBuffTurns, skill.selfDefBuffMult, skill.tauntTurns || 0) : { mult: skill.selfDefBuffMult, turns: Math.max(actor.defBuffTurns || 0, skill.tauntTurns || 0) };
          actor.defBuffMult = mergedPvpSelfDef.mult;
          actor.defBuffTurns = mergedPvpSelfDef.turns;
        }
        events.push({ type: 'buff', side, fighterIdx: action.fighterIdx, stat: 'taunt', moveName: skill.name, effectTurns: actor.tauntTurns, effectDefTurns: actor.defBuffTurns || 0, effectDefMult: actor.defBuffMult });
        if (skill.counterTurns) {
          actor.counterStanceTurns = skill.counterTurns;
          actor.counterMult = skill.counterMult ?? 0.7;
          events.push({ type: 'buff', side, fighterIdx: action.fighterIdx, stat: 'counter', moveName: skill.name, effectTurns: actor.counterStanceTurns, effectMult: actor.counterMult });
        }
        break;
      }
      default:
        break;
    }
  };

  for (const { side, action } of actionEntries) {
    const actor = teamFor(side).fighters[action.fighterIdx]!;
    if (actor.hp <= 0) continue;

    // 足止め: 行動を飛ばす。bindTurns ぶん続く(通常戦闘と同じ)。ため攻撃は中断する。
    if (actor.bound || (actor.boundTurns || 0) > 0) {
      if ((actor.boundTurns || 0) > 0) actor.boundTurns = (actor.boundTurns || 0) - 1;
      actor.bound = (actor.boundTurns || 0) > 0;
      actor.chargingSkillId = undefined;
      actor.chargeTargetIdx = undefined;
      events.push({ type: 'skip', side, fighterIdx: action.fighterIdx, stat: 'bind', effectTurns: actor.boundTurns || 0 });
      continue;
    }
    // にらみ: 行動できない (ターンはラウンド終了時に減る)。ため攻撃は中断する。
    if ((actor.glareTurns || 0) > 0) {
      actor.chargingSkillId = undefined;
      actor.chargeTargetIdx = undefined;
      events.push({ type: 'skip', side, fighterIdx: action.fighterIdx, stat: 'glare', effectTurns: Math.max(0, (actor.glareTurns || 0) - 1) });
      continue;
    }
    // おこり: 指示できず、ランダムな敵へ通常攻撃する (通常戦闘と同じ)。ため攻撃は中断する。
    if ((actor.angerTurns || 0) > 0) {
      actor.chargingSkillId = undefined;
      actor.chargeTargetIdx = undefined;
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
      // 2026/12/15 修正(夜間バグ探し第3周): こんらんで味方を攻撃したら、
      // ぼうぎょの構えは解ける (通常戦闘ではこんらん発動時にぼうぎょを選べない)。
      actor.defending = false;
      actor.chargingSkillId = undefined;
      actor.chargeTargetIdx = undefined;
      const living = teamFor(side).fighters
        .map((_, idx) => idx)
        .filter((idx) => teamFor(side).fighters[idx]!.hp > 0);
      const picked = living[Math.floor(random() * living.length)]!;
      applyConfusedDamage(side, action.fighterIdx, picked);
      continue;
    }

    // ため攻撃の発動: ため中は提出コマンドによらず、ためた技を発動する
    if (actor.chargingSkillId) {
      const chargeSkill = actor.skills.find((candidate) => candidate.id === actor.chargingSkillId);
      if (chargeSkill) {
        // 提出対象をそのまま渡す(保存対象との使い分けは executeSkill 側)
        executeSkill(side, { fighterIdx: action.fighterIdx, type: 'skill', targetIdx: action.targetIdx, skillId: chargeSkill.id }, actor, chargeSkill);
        continue;
      }
      actor.chargingSkillId = undefined;
      actor.chargeTargetIdx = undefined;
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
        const nominalDamage = Math.max(1, Math.round(fighter.maxHp * (fighter.dotPctPerTurn || 0.06)));
        const hpBeforeDot = fighter.hp;
        fighter.hp = Math.max(1, fighter.hp - nominalDamage);
        // 2026/12/16 修正(loop16): HP1で止まるのに名目量(HP1では30等)を
        // ログ・数字に出していた。通常戦闘と同じく実際に減った量を載せる
        // (HP1で減らなければ0で、再生側は「たえている」にする)。
        const damage = hpBeforeDot - fighter.hp;
        events.push({ type: 'poison', side, fighterIdx: idx, damage, dotLabel: fighter.dotLabel || 'どく' });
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
    if ((fighter.dotTurns || 0) > 0 && fighter.hp > 0) { // 死亡中は毒の残りを減らさない(足止めと統一)
      fighter.dotTurns = (fighter.dotTurns || 0) - 1;
      if (fighter.dotTurns <= 0) { fighter.dotPctPerTurn = 0; fighter.dotLabel = undefined; }
    }
    if ((fighter.defDebuffTurns || 0) > 0) {
      fighter.defDebuffTurns = (fighter.defDebuffTurns || 0) - 1;
      if (fighter.defDebuffTurns <= 0) fighter.defDebuffMult = 1;
    }
    if ((fighter.counterStanceTurns || 0) > 0) fighter.counterStanceTurns = (fighter.counterStanceTurns || 0) - 1;
    if ((fighter.coverTurns || 0) > 0) fighter.coverTurns = (fighter.coverTurns || 0) - 1;
    fighter.counterUsedThisRound = false;
    if (fighter.hp <= 0) { fighter.chargingSkillId = undefined; fighter.chargeTargetIdx = undefined; }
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
    state: { parent, child, round: state.round + 1, lastSkillBySide, ...(winner ? { winner } : {}) },
    events,
  };
}
