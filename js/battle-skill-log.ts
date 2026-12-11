/* =========================================================
   battle-skill-log.ts — 技バランス調査用の戦闘ログ (2026/12/02 追加)

   目的: 技のバランス調整の判断材料として、実際の戦闘で「どの技が
   どれだけ使われ、どれだけ効いたか」を集計して出す。技の数値や
   計算式は一切変えない。ログの追加だけ。

   有効化: ブラウザの開発者ツールのコンソールで、次の1行を実行する。
       window.KUUTABI_SKILL_LOG = true
   無効化: window.KUUTABI_SKILL_LOG = false (既定は無効)。
   出力先: ブラウザのコンソール (console.log / console.table)。
   確認方法: コンソールを開いて戦闘し、戦闘が終わると集計が出る。
   対戦も同じフラグで有効になる(1試合ごとに集計が出る)。

   しくみ: battle-ui.ts の logAction / logDamage / logHeal など、
   もともとあるログ関数の呼び出し口に、1行ずつのフックを足してある。
   フック先の関数は、フラグがOFFなら何もせずすぐ戻るので、通常の
   プレイ(ログOFF時)の処理も戦闘結果も変わらない。集計の処理も
   OFFのときは走らない。

   登録先: src/main.ts の legacyScripts (battle-coop.ts のあと)。
========================================================= */

interface SkillLogSkillStat {
  uses: number;
  damage: number;
  heal: number;
  crits: number;
  /** 攻撃バフ倍率ごとの与ダメージ (例: {'1.45': 1234})。攻撃バフの重ね掛け検証用 */
  byAtkBuff: Record<string, number>;
}

interface SkillLogBuffEvent {
  round: number;
  fighter: string;
  skill: string;
  kind: string; // 'atk' | 'crit' | 'def' | 'spd' | 'atkDebuff' | 'defDown' | 'spdDown' | 'cleanse'
  oldMult: number;
  newMult: number;
  turns: number;
}

interface SkillLogPhase2Event {
  round: number;
  boss: string;
  atkMult: number;
  reviveHpPct: number;
}

interface SkillLogCoopEvent {
  round: number;
  name: string;
  dmgMult: number;
  healPct: number;
  atkDebuff: number | null;
  defBuff: number | null;
  atkBuff: number | null;
  defDebuff: number | null;
  cleanse: boolean;
  totalDamage: number;
  totalHeal: number;
}

interface SkillLogBattle {
  startedAt: number;
  enemyNames: string[];
  isBoss: boolean;
  stageNo: number | null;
  partyNames: string[];
  rounds: number;
  outcome: string; // 'win' | 'lose' | 'flee' | '中断'
  bossKillRound: number | null;
  skills: Record<string, SkillLogSkillStat>;
  fighterActions: Record<string, number>;
  fighterDamage: Record<string, number>;
  fighterHeal: Record<string, number>;
  incomingDamage: number;
  incomingHits: number;
  incomingWhileAtkDebuffedDamage: number;
  incomingWhileAtkDebuffedHits: number;
  mitigated: Record<string, number>;
  dotDamageDealt: number;
  dotDamageTaken: number;
  buffEvents: SkillLogBuffEvent[];
  phase2Events: SkillLogPhase2Event[];
  coopEvents: SkillLogCoopEvent[];
  endHpMp: Array<{ name: string; hp: number; maxHp: number; mp: number; maxMp: number }>;
}

interface SkillLogPvpMatch {
  startedAt: number;
  localNames: string[];
  remoteNames: string[];
  localIsParent: boolean;
  rounds: number;
  firstActorSide: string | null; // 'local' | 'remote' | null (1ラウンド目に最初に行動した側)
  outcome: string | null; // 'win' | 'lose' | 'draw' | 'abort' | null
  skills: Record<string, SkillLogSkillStat>;
  fighterDamage: Record<string, number>;
  defends: number;
  debuffs: number;
  faints: number;
}

/** ログが有効かどうか。OFFなら、フック先の関数は何もせず戻る。 */
function skillLogEnabled(): boolean {
  return typeof window !== 'undefined' && (window as any).KUUTABI_SKILL_LOG === true;
}

let skillLogBattle: SkillLogBattle | null = null;
let skillLogLastBattle: SkillLogBattle | null = null;
let skillLogSession: { fighterActions: Record<string, number>; skillDamage: Record<string, number>; battles: number } = { fighterActions: {}, skillDamage: {}, battles: 0 };
let skillLogCurrentAction: { actor: string; move: string } | null = null;
/** 味方ごとの「いま有効な防御バフの技名」。軽減量の内訳を技名で出すため */
let skillLogDefBuffSource: Record<string, string> = {};
let skillLogPendingCoop: SkillLogCoopEvent | null = null;
let skillLogPvpMatch: SkillLogPvpMatch | null = null;
let skillLogPvpSession: { picks: Record<string, number>; wins: Record<string, number>; matches: number; firstActorWins: number; firstActorMatches: number } = { picks: {}, wins: {}, matches: 0, firstActorWins: 0, firstActorMatches: 0 };

function skillLogNewBattle(): SkillLogBattle {
  return {
    startedAt: Date.now(),
    enemyNames: [], isBoss: false, stageNo: null, partyNames: [],
    rounds: 0, outcome: '中断', bossKillRound: null,
    skills: {}, fighterActions: {}, fighterDamage: {}, fighterHeal: {},
    incomingDamage: 0, incomingHits: 0,
    incomingWhileAtkDebuffedDamage: 0, incomingWhileAtkDebuffedHits: 0,
    mitigated: {}, dotDamageDealt: 0, dotDamageTaken: 0,
    buffEvents: [], phase2Events: [], coopEvents: [], endHpMp: [],
  };
}

function skillLogSkillStat(battle: SkillLogBattle, key: string): SkillLogSkillStat {
  let stat = battle.skills[key];
  if (!stat) {
    stat = { uses: 0, damage: 0, heal: 0, crits: 0, byAtkBuff: {} };
    battle.skills[key] = stat;
  }
  return stat;
}

function skillLogAdd(map: Record<string, number>, key: string, amount: number): void {
  map[key] = (map[key] || 0) + amount;
}

/** 対象の名前から、敵か味方かを調べる。分からなければ 'unknown' */
function skillLogFindSide(targetName: string): string {
  try {
    const bs: any = (typeof window !== 'undefined') ? (window as any).battleState : null;
    if (bs && Array.isArray(bs.enemies)) {
      for (const en of bs.enemies) {
        if (en && en.type && en.type.name === targetName) return 'enemy';
      }
    }
    if (typeof window !== 'undefined' && typeof (window as any).getAllFighters === 'function') {
      const fighters: any[] = (window as any).getAllFighters();
      for (const f of fighters) {
        if (f && f.name === targetName) return 'ally';
      }
    }
  } catch (e) { /* ログの集計で戦闘を止めない */ }
  return 'unknown';
}

/** 行動者の「いまの攻撃バフ倍率」を調べる。分からなければ 1 */
function skillLogActorAtkBuffMult(actorName: string): number {
  try {
    if (typeof window !== 'undefined' && typeof (window as any).getAllFighters === 'function') {
      const fighters: any[] = (window as any).getAllFighters();
      for (const f of fighters) {
        if (f && f.name === actorName && (f.atkBuffTurns || 0) > 0) return (typeof f.atkBuffMult === 'number') ? f.atkBuffMult : 1;
      }
    }
    const bs: any = (typeof window !== 'undefined') ? (window as any).battleState : null;
    if (bs && Array.isArray(bs.enemies)) {
      for (const en of bs.enemies) {
        if (en && en.type && en.type.name === actorName && (en.atkBuffTurns || 0) > 0) return (typeof en.atkBuffMult === 'number') ? en.atkBuffMult : 1;
      }
    }
  } catch (e) { /* ログの集計で戦闘を止めない */ }
  return 1;
}

/** 敵が攻撃デバフ状態かどうか。被ダメージの内訳(デバフあり/なし)用 */
function skillLogActorAtkDebuffed(actorName: string): boolean {
  try {
    const bs: any = (typeof window !== 'undefined') ? (window as any).battleState : null;
    if (bs && Array.isArray(bs.enemies)) {
      for (const en of bs.enemies) {
        if (en && en.type && en.type.name === actorName) return (en.atkDebuffTurns || 0) > 0;
      }
    }
  } catch (e) { /* ログの集計で戦闘を止めない */ }
  return false;
}

/** 戦闘開始。パーティと敵の名前を控える。 */
function skillLogBattleStart(enemy: any): void {
  if (!skillLogEnabled()) return;
  if (skillLogBattle) skillLogBattleEnd();
  const battle = skillLogNewBattle();
  try {
    if (enemy) {
      battle.enemyNames = [enemy.type && enemy.type.name ? enemy.type.name : (enemy.name || 'てき')];
      battle.isBoss = !!enemy.isBoss;
    }
    if (typeof window !== 'undefined') {
      // 2026/12/08 修正(夜間監査): window.currentStageNo は未割当で常時 null だったため、
      // 実体の currentStageNo を typeof ガードで読む
      battle.stageNo = (typeof currentStageNo === 'number') ? currentStageNo : null;
      if (typeof (window as any).getAllFighters === 'function') {
        battle.partyNames = ((window as any).getAllFighters() as any[]).map((f: any) => f.name);
      }
    }
  } catch (e) { /* ログの集計で戦闘を止めない */ }
  skillLogBattle = battle;
  skillLogCurrentAction = null;
  skillLogDefBuffSource = {};
  skillLogPendingCoop = null;
}

/** ラウンド開始。ターン数を数える。 */
function skillLogRoundStart(): void {
  if (!skillLogEnabled()) return;
  if (!skillLogBattle) skillLogBattle = skillLogNewBattle();
  skillLogBattle.rounds += 1;
}

/** 行動の開始(logActionのフック)。技の使用回数と、仲間の行動回数を数える。 */
function skillLogActionStart(actor: string, move: string): void {
  if (!skillLogEnabled()) return;
  if (!skillLogBattle) skillLogBattle = skillLogNewBattle();
  skillLogCurrentAction = { actor: actor || '', move: move || '' };
  if (actor) {
    skillLogAdd(skillLogBattle.fighterActions, actor, 1);
    skillLogAdd(skillLogSession.fighterActions, actor, 1);
    const key = `${actor} / ${move || 'こうげき'}`;
    skillLogSkillStat(skillLogBattle, key).uses += 1;
  }
}

/**
 * ダメージの記録(logDamageのフックと、各所の直接呼び出しから使う)。
 * 対象が敵なら「与ダメージ」、味方なら「被ダメージ」として数える。
 * opts.skill を渡すと、logActionで控えた技名よりそちらを優先する
 * (ボスの必殺技・連携攻撃・魔法のフォークなど、logDamageを通らない経路用)。
 */
function skillLogRecordHit(actor: string, target: string, dmg: number, opts?: { crit?: boolean; skill?: string }): void {
  if (!skillLogEnabled()) return;
  if (!skillLogBattle) skillLogBattle = skillLogNewBattle();
  const battle = skillLogBattle;
  const amount = Math.max(0, Math.round(dmg) || 0);
  let skillName = (opts && opts.skill) ? opts.skill : '';
  if (!skillName && skillLogCurrentAction && skillLogCurrentAction.actor === actor) {
    skillName = skillLogCurrentAction.move;
  }
  if (!skillName) skillName = 'こうげき';
  const side = skillLogFindSide(target);
  const key = `${actor || '？'} / ${skillName}`;
  const stat = skillLogSkillStat(battle, key);
  stat.damage += amount;
  if (opts && opts.crit) stat.crits += 1;
  if (side === 'enemy') {
    if (actor) skillLogAdd(battle.fighterDamage, actor, amount);
    skillLogAdd(skillLogSession.skillDamage, key, amount);
    // 攻撃バフを重ねたときの実ダメージ(C-5)。行動者のいまの攻撃バフ倍率ごとに分ける。
    const mult = skillLogActorAtkBuffMult(actor);
    const multKey = String(mult);
    stat.byAtkBuff[multKey] = (stat.byAtkBuff[multKey] || 0) + amount;
    // 連携攻撃の合計ダメージも、ここで足す。
    if (skillLogPendingCoop && skillName === skillLogPendingCoop.name) {
      skillLogPendingCoop.totalDamage += amount;
    }
  } else if (side === 'ally') {
    battle.incomingDamage += amount;
    battle.incomingHits += 1;
    if (skillLogActorAtkDebuffed(actor)) {
      battle.incomingWhileAtkDebuffedDamage += amount;
      battle.incomingWhileAtkDebuffedHits += 1;
    }
  }
}

/** 回復の記録(logHealのフックと、連携攻撃の回復から使う)。 */
function skillLogRecordHeal(actor: string, target: string, amount: number, opts?: { skill?: string }): void {
  if (!skillLogEnabled()) return;
  if (!skillLogBattle) skillLogBattle = skillLogNewBattle();
  const battle = skillLogBattle;
  const healed = Math.max(0, Math.round(amount) || 0);
  let skillName = (opts && opts.skill) ? opts.skill : '';
  if (!skillName && skillLogCurrentAction && skillLogCurrentAction.actor === actor) {
    skillName = skillLogCurrentAction.move;
  }
  if (!skillName) skillName = '回復';
  const key = `${actor || '？'} / ${skillName}`;
  const stat = skillLogSkillStat(battle, key);
  stat.heal += healed;
  if (actor) skillLogAdd(battle.fighterHeal, actor, healed);
  if (skillLogPendingCoop && skillName === skillLogPendingCoop.name) {
    skillLogPendingCoop.totalHeal += healed;
  }
}

/**
 * 軽減量の記録(敵の攻撃で「ぼうぎょ」「防御バフ」「★5服」が効いたとき)。
 * source が '防御バフ' のときは、その味方にいま効いている防御バフの技名に置き換える。
 */
function skillLogMitigation(targetName: string, amount: number, source: string): void {
  if (!skillLogEnabled()) return;
  if (!skillLogBattle) skillLogBattle = skillLogNewBattle();
  const mitigated = Math.max(0, Math.round(amount) || 0);
  if (mitigated <= 0) return;
  let label = source || '軽減';
  if (label === '防御バフ' && skillLogDefBuffSource[targetName]) {
    label = skillLogDefBuffSource[targetName]!;
  }
  skillLogAdd(skillLogBattle.mitigated, label, mitigated);
}

/**
 * バフ・デバフの適用記録。oldMult → newMult を残すことで、
 * 「同種のバフは重なるか上書きか」(C-5)をログで確認できる。
 * kind: 'atk' | 'crit' | 'def' | 'spd' | 'atkDown' | 'defDown'
 */
function skillLogBuffApplied(fighterName: string, skillName: string, kind: string, oldMult: number, newMult: number, turns: number): void {
  if (!skillLogEnabled()) return;
  if (!skillLogBattle) skillLogBattle = skillLogNewBattle();
  skillLogBattle.buffEvents.push({
    round: skillLogBattle.rounds,
    fighter: fighterName,
    skill: skillName,
    kind: kind,
    oldMult: (typeof oldMult === 'number') ? oldMult : 1,
    newMult: (typeof newMult === 'number') ? newMult : 1,
    turns: (typeof turns === 'number') ? turns : 0,
  });
  if (kind === 'def') {
    skillLogDefBuffSource[fighterName] = skillName;
  } else if (kind === 'defDown') {
    skillLogDefBuffSource[fighterName] = `${skillName}（防御ダウン）`;
  }
}

/** 継続ダメージ(どく・やけど)の記録。isEnemySide が真なら敵への継続ダメージ。 */
function skillLogDotDamage(targetName: string, amount: number, label: string, isEnemySide: boolean): void {
  if (!skillLogEnabled()) return;
  if (!skillLogBattle) skillLogBattle = skillLogNewBattle();
  const dealt = Math.max(0, Math.round(amount) || 0);
  if (isEnemySide) {
    skillLogBattle.dotDamageDealt += dealt;
    const key = `継続ダメージ / ${label || 'どく'}`;
    skillLogSkillStat(skillLogBattle, key).damage += dealt;
  } else {
    skillLogBattle.dotDamageTaken += dealt;
  }
}

/** 連携攻撃(総攻撃の栄養つき)の開始。プランの内容を控える。 */
function skillLogCoopStart(name: string, plan: any): void {
  if (!skillLogEnabled()) return;
  if (!skillLogBattle) skillLogBattle = skillLogNewBattle();
  const p = plan || {};
  const event: SkillLogCoopEvent = {
    round: skillLogBattle.rounds,
    name: name || '連携攻撃',
    dmgMult: (typeof p.dmgMult === 'number') ? p.dmgMult : 1,
    healPct: (typeof p.healPct === 'number') ? p.healPct : 0,
    atkDebuff: (typeof p.atkDebuff === 'number') ? p.atkDebuff : null,
    defBuff: (typeof p.defBuff === 'number') ? p.defBuff : null,
    atkBuff: (typeof p.atkBuff === 'number') ? p.atkBuff : null,
    defDebuff: (typeof p.defDebuff === 'number') ? p.defDebuff : null,
    cleanse: !!p.cleanse,
    totalDamage: 0,
    totalHeal: 0,
  };
  skillLogBattle.coopEvents.push(event);
  skillLogPendingCoop = event;
}

/** ボスの第2形態への変身の記録。 */
function skillLogPhase2(bossName: string, atkMult: number, reviveHpPct: number): void {
  if (!skillLogEnabled()) return;
  if (!skillLogBattle) skillLogBattle = skillLogNewBattle();
  skillLogBattle.phase2Events.push({
    round: skillLogBattle.rounds,
    boss: bossName,
    atkMult: (typeof atkMult === 'number') ? atkMult : 1,
    reviveHpPct: (typeof reviveHpPct === 'number') ? reviveHpPct : 0.5,
  });
}

/** 戦闘の結果を控える。ボスを倒したときは、そのラウンドも控える。 */
function skillLogSetOutcome(outcome: string, isBossKill?: boolean): void {
  if (!skillLogEnabled()) return;
  if (!skillLogBattle) skillLogBattle = skillLogNewBattle();
  skillLogBattle.outcome = outcome;
  if (isBossKill && skillLogBattle.bossKillRound === null) {
    skillLogBattle.bossKillRound = skillLogBattle.rounds;
  }
}

/** 戦闘終了時の残りHP・MPを控える。 */
function skillLogCaptureEndHpMp(battle: SkillLogBattle): void {
  try {
    if (typeof window !== 'undefined' && typeof (window as any).getAllFighters === 'function') {
      const fighters: any[] = (window as any).getAllFighters();
      battle.endHpMp = fighters.map((f: any) => ({
        name: f.name,
        hp: Math.max(0, Math.round(f.hp) || 0),
        maxHp: Math.max(0, Math.round(f.maxHp) || 0),
        mp: Math.max(0, Math.round(f.mp) || 0),
        maxMp: Math.max(0, Math.round(f.maxMp) || 0),
      }));
    }
  } catch (e) { /* ログの集計で戦闘を止めない */ }
}

/** 1戦闘ぶんの集計をコンソールに出す。 */
function skillLogPrintBattle(battle: SkillLogBattle): void {
  const tag = '[技ログ]';
  const bossMark = battle.isBoss ? '（ボス）' : '';
  const stageMark = (battle.stageNo !== null) ? ` / ステージ${battle.stageNo}` : '';
  console.log(`${tag} 戦闘終了 ─ てき： ${battle.enemyNames.join('、') || '？'}${bossMark}${stageMark} / ${battle.rounds}ターン / 結果： ${battle.outcome}${battle.bossKillRound !== null ? ` / ボス撃破: ${battle.bossKillRound}ターン目` : ''}`);
  const skillRows = Object.keys(battle.skills).map((key) => {
    const stat = battle.skills[key]!;
    const buffKeys = Object.keys(stat.byAtkBuff);
    const buffText = buffKeys.length > 1
      ? buffKeys.map((k) => `×${k}:${stat.byAtkBuff[k]}`).join(' ')
      : (buffKeys.length === 1 ? `攻撃バフ×${buffKeys[0]}` : '—');
    return { '技': key, '回数': stat.uses, '与ダメージ': stat.damage, '回復量': stat.heal, '会心': stat.crits, '攻撃バフ別与ダメ': buffText };
  });
  if (skillRows.length > 0) {
    console.log(`${tag} 技ごとの集計：`);
    console.table(skillRows);
  } else {
    console.log(`${tag} 技ごとの集計： （記録なし）`);
  }
  console.log(`${tag} 仲間の行動回数：`, battle.fighterActions);
  console.log(`${tag} 受けたダメージ： ${battle.incomingDamage} （${battle.incomingHits}回） / うちてきの攻撃デバフ中の被ダメージ： ${battle.incomingWhileAtkDebuffedDamage} （${battle.incomingWhileAtkDebuffedHits}回）`);
  const mitigatedKeys = Object.keys(battle.mitigated);
  const mitigatedTotal = mitigatedKeys.reduce((sum, k) => sum + (battle.mitigated[k] || 0), 0);
  console.log(`${tag} 軽減したダメージ合計： ${mitigatedTotal}${mitigatedKeys.length > 0 ? ` (内訳: ${mitigatedKeys.map((k) => `${k}:${battle.mitigated[k]}`).join(' / ')})` : ''}`);
  if (battle.dotDamageDealt > 0 || battle.dotDamageTaken > 0) {
    console.log(`${tag} 継続ダメージ： 与えた ${battle.dotDamageDealt} / 受けた ${battle.dotDamageTaken}`);
  }
  if (battle.buffEvents.length > 0) {
    console.log(`${tag} バフ・デバフの適用履歴（上書きの証拠： 前の倍率 → 新しい倍率）:`);
    console.table(battle.buffEvents.map((ev) => ({ 'ターン': ev.round, '対象': ev.fighter, '技': ev.skill, '種類': ev.kind, '前': ev.oldMult, '後': ev.newMult, '持続': `${ev.turns}ターン` })));
  }
  if (battle.phase2Events.length > 0) {
    console.log(`${tag} 第2形態：`, battle.phase2Events.map((ev) => `${ev.boss}が${ev.round}ターン目に変身 （攻撃×${ev.atkMult} / HP${Math.round(ev.reviveHpPct * 100)}%で復活）`).join(' / '));
  }
  if (battle.coopEvents.length > 0) {
    console.log(`${tag} 連携攻撃：`);
    console.table(battle.coopEvents.map((ev) => ({
      'ターン': ev.round, '名前': ev.name, '倍率': `×${ev.dmgMult}`,
      '回復': ev.healPct > 0 ? `${Math.round(ev.healPct * 100)}%` : '—',
      'てき攻撃ダウン': ev.atkDebuff !== null ? `×${ev.atkDebuff}` : '—',
      '味方防御': ev.defBuff !== null ? `×${ev.defBuff}` : '—',
      '味方攻撃': ev.atkBuff !== null ? `×${ev.atkBuff}` : '—',
      '与ダメージ': ev.totalDamage, '回復量': ev.totalHeal,
    })));
  }
  if (battle.endHpMp.length > 0) {
    console.log(`${tag} 戦闘終了時の残りHP/MP:`);
    console.table(battle.endHpMp.map((f) => ({ '仲間': f.name, 'HP': `${f.hp}/${f.maxHp}`, 'MP': `${f.mp}/${f.maxMp}` })));
  }
  console.log(`${tag} セッション合計（このタブを開いてからの全${skillLogSession.battles}戦）: 仲間の行動回数：`, skillLogSession.fighterActions);
}

/** 戦闘終了(endBattleのフック)。集計を出して、次の戦闘に備えて片付ける。 */
function skillLogBattleEnd(): void {
  if (!skillLogEnabled()) {
    skillLogBattle = null;
    skillLogCurrentAction = null;
    skillLogPendingCoop = null;
    return;
  }
  if (!skillLogBattle) return;
  const battle = skillLogBattle;
  skillLogCaptureEndHpMp(battle);
  skillLogSession.battles += 1;
  skillLogLastBattle = battle;
  skillLogBattle = null;
  skillLogCurrentAction = null;
  skillLogPendingCoop = null;
  try {
    skillLogPrintBattle(battle);
  } catch (e) { /* ログの出力で戦闘を止めない */ }
}

/** 手動で、いま(または直前)の戦闘の集計をもう一度出す。 */
function skillLogPrint(): void {
  if (!skillLogEnabled()) {
    console.log('[技ログ] ログはOFFです。window.KUUTABI_SKILL_LOG = true で有効にしてください。');
    return;
  }
  const battle = skillLogBattle || skillLogLastBattle;
  if (!battle) {
    console.log('[技ログ] まだ集計できる戦闘がありません。');
    return;
  }
  skillLogPrintBattle(battle);
}

/* ---------------------------------------------------------
   対戦 (ローカル対戦 / 部屋コード対戦) のログ
   対戦は通常戦闘と別の計算(resolvePvpRound)で回るため、
   こちらは pvpAfterRound / pvpFinish の結果から集計する。
--------------------------------------------------------- */

/** 対戦の開始。両チームの編成を控える。 */
function skillLogPvpMatchStart(localTeam: any, remoteTeam: any, isParent: boolean): void {
  if (!skillLogEnabled()) return;
  const namesOf = (team: any): string[] => {
    try {
      if (team && Array.isArray(team.fighters)) return team.fighters.map((f: any) => f.name || '？');
    } catch (e) { /* ログの集計で対戦を止めない */ }
    return [];
  };
  skillLogPvpMatch = {
    startedAt: Date.now(),
    localNames: namesOf(localTeam),
    remoteNames: namesOf(remoteTeam),
    localIsParent: !!isParent,
    rounds: 0,
    firstActorSide: null,
    outcome: null,
    skills: {},
    fighterDamage: {},
    defends: 0,
    debuffs: 0,
    faints: 0,
  };
}

/** 対戦の1ラウンドぶん(pvpAfterRoundのフック)。 */
function skillLogPvpRound(result: any): void {
  if (!skillLogEnabled()) return;
  if (!skillLogPvpMatch) {
    skillLogPvpMatch = {
      startedAt: Date.now(), localNames: [], remoteNames: [], localIsParent: false,
      rounds: 0, firstActorSide: null, outcome: null, skills: {}, fighterDamage: {}, defends: 0, debuffs: 0, faints: 0,
    };
  }
  const match = skillLogPvpMatch;
  const state = (result && result.state) ? result.state : null;
  // result.state.round は「次のラウンド」の番号(resolvePvpRoundで+1される)なので、
  // いま終わったラウンドは state.round - 1。
  const playedRound = (state && typeof state.round === 'number') ? Math.max(1, state.round - 1) : match.rounds + 1;
  match.rounds = playedRound;
  const events: any[] = (result && Array.isArray(result.events)) ? result.events : [];
  const isLocalSide = (side: string): boolean => (side === 'parent') === match.localIsParent;
  for (const ev of events) {
    if (!ev || typeof ev !== 'object') continue;
    // 1ラウンド目に最初に行動した側を「先手」とする。
    if (playedRound === 1 && match.firstActorSide === null && (ev.type === 'damage' || ev.type === 'defend' || ev.type === 'debuff' || ev.type === 'miss')) {
      match.firstActorSide = isLocalSide(ev.side) ? 'local' : 'remote';
    }
    if (ev.type === 'damage') {
      const actorName = skillLogPvpFighterName(ev.side, ev.fighterIdx);
      const skillName = (ev.moveName && ev.moveName !== 'こうげき') ? ev.moveName : 'こうげき';
      const key = `${actorName} / ${skillName}`;
      let stat = match.skills[key];
      if (!stat) {
        stat = { uses: 0, damage: 0, heal: 0, crits: 0, byAtkBuff: {} };
        match.skills[key] = stat;
      }
      // ダメージイベントは1行動に1つ(単体攻撃)なので、回数も1つ数える。
      stat.uses += 1;
      stat.damage += Math.max(0, Math.round(ev.damage) || 0);
      if (ev.critical) stat.crits += 1;
      if (actorName) skillLogAdd(match.fighterDamage, actorName, Math.max(0, Math.round(ev.damage) || 0));
    } else if (ev.type === 'defend') {
      match.defends += 1;
    } else if (ev.type === 'debuff') {
      match.debuffs += 1;
      const actorName = skillLogPvpFighterName(ev.side, ev.fighterIdx);
      const key = `${actorName} / ${ev.moveName || 'デバフ技'}`;
      let stat = match.skills[key];
      if (!stat) {
        stat = { uses: 0, damage: 0, heal: 0, crits: 0, byAtkBuff: {} };
        match.skills[key] = stat;
      }
      stat.uses += 1;
    } else if (ev.type === 'faint') {
      match.faints += 1;
    }
  }
}

/** 対戦のラウンド結果から、行動者の名前を調べる。 */
function skillLogPvpFighterName(side: string, fighterIdx: number): string {
  try {
    if (!skillLogPvpMatch) return '？';
    // localIsParent が真なら local=parent、偽なら local=child。
    const isLocal = (side === 'parent') === skillLogPvpMatch.localIsParent;
    const list = isLocal ? skillLogPvpMatch.localNames : skillLogPvpMatch.remoteNames;
    if (typeof fighterIdx === 'number' && list[fighterIdx]) return list[fighterIdx]!;
  } catch (e) { /* ログの集計で対戦を止めない */ }
  return '？';
}

/** 対戦の終了(pvpFinishのフック)。試合の集計と、セッションの編成・勝率を出す。 */
function skillLogPvpMatchFinish(outcome?: string): void {
  if (!skillLogEnabled()) {
    skillLogPvpMatch = null;
    return;
  }
  if (!skillLogPvpMatch) return;
  const match = skillLogPvpMatch;
  const finalOutcome = (outcome === 'win' || outcome === 'lose' || outcome === 'draw') ? outcome : 'abort';
  match.outcome = finalOutcome;
  // セッションの編成回数と勝率を更新する。
  skillLogPvpSession.matches += 1;
  for (const name of match.localNames) {
    skillLogAdd(skillLogPvpSession.picks, name, 1);
    if (finalOutcome === 'win') skillLogAdd(skillLogPvpSession.wins, name, 1);
  }
  if (match.firstActorSide !== null) {
    skillLogPvpSession.firstActorMatches += 1;
    const firstActorWon = (match.firstActorSide === 'local' && finalOutcome === 'win')
      || (match.firstActorSide === 'remote' && finalOutcome === 'lose');
    if (firstActorWon) skillLogPvpSession.firstActorWins += 1;
  }
  skillLogPvpMatch = null;
  try {
    const tag = '[技ログ：対戦]';
    const firstText = match.firstActorSide === null ? '先手： 不明'
      : match.firstActorSide === 'local' ? '先手： 自分' : '先手： 相手';
    const outcomeText = finalOutcome === 'win' ? 'しょうり' : finalOutcome === 'lose' ? 'はいぼく' : finalOutcome === 'draw' ? '引き分け' : '中断';
    console.log(`${tag} 試合終了 ─ 勝敗： ${outcomeText} / ${match.rounds}ターン / ${firstText} / 自分の編成： ${match.localNames.join('、') || '？'} / 相手の編成： ${match.remoteNames.join('、') || '？'}`);
    const skillRows = Object.keys(match.skills).map((key) => {
      const stat = match.skills[key]!;
      return { '技': key, '回数': stat.uses, '与ダメージ': stat.damage, '会心': stat.crits };
    });
    if (skillRows.length > 0) {
      console.log(`${tag} 技ごとの集計：`);
      console.table(skillRows);
    }
    console.log(`${tag} ぼうぎょの回数： ${match.defends} / デバフ技の回数： ${match.debuffs} / たおれた回数： ${match.faints}`);
    const session = skillLogPvpSession;
    const firstRate = session.firstActorMatches > 0
      ? `${Math.round((session.firstActorWins / session.firstActorMatches) * 100)}% (${session.firstActorWins}/${session.firstActorMatches})`
      : '—';
    console.log(`${tag} セッション合計（${session.matches}試合）: 先手の勝率 ${firstRate}`);
    const pickRows = Object.keys(session.picks).map((name) => {
      const picks = session.picks[name] || 0;
      const wins = session.wins[name] || 0;
      return { '仲間': name, '編成回数': picks, '勝ち': wins, '勝率': picks > 0 ? `${Math.round((wins / picks) * 100)}%` : '—' };
    });
    if (pickRows.length > 0) {
      console.log(`${tag} 仲間ごとの編成回数と勝率：`);
      console.table(pickRows);
    }
  } catch (e) { /* ログの出力で対戦を止めない */ }
}

/** 手動で、対戦セッションの編成・勝率をもう一度出す。 */
function skillLogPvpPrint(): void {
  if (!skillLogEnabled()) {
    console.log('[技ログ：対戦] ログはOFFです。window.KUUTABI_SKILL_LOG = true で有効にしてください。');
    return;
  }
  const session = skillLogPvpSession;
  if (session.matches === 0) {
    console.log('[技ログ：対戦] まだ集計できる試合がありません。');
    return;
  }
  const pickRows = Object.keys(session.picks).map((name) => {
    const picks = session.picks[name] || 0;
    const wins = session.wins[name] || 0;
    return { '仲間': name, '編成回数': picks, '勝ち': wins, '勝率': picks > 0 ? `${Math.round((wins / picks) * 100)}%` : '—' };
  });
  console.log(`[技ログ：対戦] セッション合計（${session.matches}試合）:`);
  console.table(pickRows);
}

/** デバッグ用: いま・直前の戦闘と、セッションの集計をそのまま返す。 */
function skillLogDebugState(): any {
  return {
    battle: skillLogBattle,
    lastBattle: skillLogLastBattle,
    session: skillLogSession,
    pvpMatch: skillLogPvpMatch,
    pvpSession: skillLogPvpSession,
  };
}

if (typeof window !== 'undefined') {
  (window as any).skillLogDebugState = skillLogDebugState;
  (window as any).skillLogBattleStart = skillLogBattleStart;
  (window as any).skillLogRoundStart = skillLogRoundStart;
  (window as any).skillLogActionStart = skillLogActionStart;
  (window as any).skillLogRecordHit = skillLogRecordHit;
  (window as any).skillLogRecordHeal = skillLogRecordHeal;
  (window as any).skillLogMitigation = skillLogMitigation;
  (window as any).skillLogBuffApplied = skillLogBuffApplied;
  (window as any).skillLogDotDamage = skillLogDotDamage;
  (window as any).skillLogCoopStart = skillLogCoopStart;
  (window as any).skillLogPhase2 = skillLogPhase2;
  (window as any).skillLogSetOutcome = skillLogSetOutcome;
  (window as any).skillLogBattleEnd = skillLogBattleEnd;
  (window as any).skillLogPrint = skillLogPrint;
  (window as any).skillLogPvpMatchStart = skillLogPvpMatchStart;
  (window as any).skillLogPvpRound = skillLogPvpRound;
  (window as any).skillLogPvpMatchFinish = skillLogPvpMatchFinish;
  (window as any).skillLogPvpPrint = skillLogPvpPrint;
}
