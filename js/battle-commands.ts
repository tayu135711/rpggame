/* =========================================================
   battle-commands.js — バトル: コマンド実行(通常こうげき/属性こうげき/つかまえる/アイテム/にげる)
   (旧 battle.js を分割 / 2026/08/03 リファクタ)
   内容: ラウンド進行・ターンキュー, 各コマンドの実行処理, 捕獲処理,
        アイテム(きずぐすり等), にげるコマンド
   依存: battle-scene.js, battle-camera.js, battle-effects.js, battle-ui.js
   読み込み順: ... → battle-ui.js → battle-commands.js → main.js
========================================================= */

/* ---------------------------------------------------------
   コマンドの実行 (通常こうげき / 属性こうげき / つかまえる)
--------------------------------------------------------- */
function fighterCritChance(fighter: Fighter, skill?: SkillDef | null): number {
  const buff = (fighter && (fighter.critBuffTurns || 0) > 0) ? (fighter.critBuffPct || 0) : 0;
  // 2026/10/08 追加: とくぎ固有の会心率(critChance)を、会心バフに上乗せする
  const own = (skill && typeof skill.critChance === 'number') ? skill.critChance : 0;
  const meal = (typeof window !== 'undefined') ? (window as any).cookingBuff : null;
  const mealCrit = meal && typeof meal.critBonus === 'number' ? meal.critBonus : 0;
  // 2026/12/13 変更(確率表示の合計表示): 合計と上限は表示と同じ
  // calcCritRateTotal (config.ts) で計算し、表示と判定を食い違わせない
  return (typeof calcCritRateTotal === 'function')
    ? calcCritRateTotal(buff + mealCrit, own)
    : Math.min(0.65, buff + own + mealCrit);
}
/**
 * 2026/12/08 追加(協力戦闘統合): 敵対象をホスト解決の targetRef へ変換する。
 * ボス='boss'、しもべ='minion番号'。対象が無いときは 'boss'。
 */
function coopTargetRefForEnemy(enemy: BattleEnemy | null): string {
  if (!enemy) return 'boss';
  if ((enemy as any).isCoopMinion) return `minion${(enemy as any).coopMinionIndex ?? 0}`;
  return 'boss';
}

/** 協力戦闘中だけ coopIntent を作る(通常戦闘では undefined で従来どおり) */
function coopIntentFor(action: string, targetRef: string): { action: string; targetRef: string } | undefined {
  if (typeof window.isCoopBattle === 'function' && window.isCoopBattle()) {
    return { action, targetRef };
  }
  return undefined;
}

/**
 * 2026/12/16 追加(モーション点検loop14): 味方の回復・復活で実際に増えた
 * HP量を対象モデル頭上へ出す。支援技・攻撃技の回復ライダー・吸収回復で
 * 数字が出ていなかった(敵側・アイテム・協力では出ていた)。
 * 満タン等で増えていないとき(amount<=0)は出さない。複数対象では
 * 名前ラベル付きで誰の回復か分かるようにする(全体攻撃の数字と同じ形)。
 */
function showAllyHealPopup(amount: number, mesh: any, label: string = ''): void {
  if (!(amount > 0)) return;
  if (typeof window.showDamagePopup === 'function') {
    window.showDamagePopup(amount, false, true, 'ally', false, mesh, !!label, '', label);
  }
}

/** MP回復も実際に増えた量を「MP +N」で頭上に出す(HP回復と見分けられる形) */
function showAllyMpPopup(amount: number, mesh: any): void {
  if (!(amount > 0)) return;
  if (typeof window.showDamagePopup === 'function') {
    window.showDamagePopup(amount, false, true, 'ally', false, mesh, true, '', 'MP');
  }
}

if (btnNormalAtk) {
  btnNormalAtk.addEventListener('click', () => {
    if (!battleState || btnNormalAtk.disabled || !activeFighter) return;
    if (typeof window.advanceBattleTutorialStep === 'function') {
      window.advanceBattleTutorialStep('#btn-normal-atk');
    }
    const fighter = activeFighter;
    // 2026/12/07 仕様変更: 対象はコマンドを選んだ時点でロックしていた敵に固定する
    const lockedTarget = snapshotCommandTarget();
    queueAction(fighter, () => executeSingleAttack(fighter, null, lockedTarget), {
      coopIntent: coopIntentFor('attack', coopTargetRefForEnemy(lockedTarget)),
    });
  });
}

// 2026/09/11 追加: 「魔法のフォーク」コマンド。ステージ5で入手後、いつでも使える
// (通常こうげきより強いが、1バトルにつき2回まで)。
// 2026/12/03 修正(第1周QA): もどる・にげる・未実行のときは使用回数を返す(アイテムと同じ扱い)。
if (btnMagicFork) {
  btnMagicFork.addEventListener('click', () => {
    if (!battleState || btnMagicFork.disabled || !activeFighter) return;
    const usesLeft = (typeof battleState.forkUsesRemaining === 'number') ? battleState.forkUsesRemaining : 0;
    if (usesLeft <= 0) return;
    battleState.forkUsesRemaining = usesLeft - 1;
    const fighter = activeFighter;
    const queuedBattle = battleState; // 返却先はこの戦闘(次の戦闘に返さないため)
    // 2026/12/07 仕様変更: 対象はコマンドを選んだ時点でロックしていた敵に固定する
    const lockedTarget = snapshotCommandTarget();
    queueAction(fighter, () => executeMagicForkAttack(fighter, lockedTarget), {
      refund: () => {
        if (queuedBattle && typeof queuedBattle.forkUsesRemaining === 'number') queuedBattle.forkUsesRemaining++;
      },
    });
  });
}

// 総攻撃: 自分 + まだ行動していない仲間全員をまとめて1回の行動として行動キューに積む
//
// 2026/11/19 修正: 総攻撃の入口を2つにはっきり分けた。
//   ・コマンドの「総攻撃」ボタン      → いつでも「ふつうの総攻撃」(栄養は使わない・消費しない)
//   ・胃袋パネルの「特殊必殺技」ボタン → 栄養を使う「連携攻撃/コンボ」(queueAllOut(true))
// 以前はどちらも同じ処理に合流し、実行する瞬間の栄養の状態で中身が決まっていたため、
//   - 特殊必殺技を押したのにふつうの総攻撃になる(押してから実行までに栄養の選択が変わる・準備中コンボで空振りなど)
//   - 栄養が胃袋にあると、ふつうの総攻撃が出せない(コマンドボタンまで特殊扱い/準備中でグレーアウト)
// が起きていた。特殊の場合は「押した瞬間の栄養プラン」を控えておき、実行時はそれを使う。
let queuedAllOutLockedTarget: BattleEnemy | null = null;
// 2026/12/02 追加: 総攻撃ボタンを押した瞬間に「プレイヤーが敵をロックオンしていたか」を控える。
// 以前は「選ばれている敵」を必ず保存していたため、ロックしていなくても常にロック扱いになり、
// 1体倒れた時点で残りの味方が攻撃しないまま総攻撃が終わっていた。
let queuedAllOutWasLocked = false;

// 2026/12/16 修正(判断待ち対応): 総攻撃に参加できるのは通常に行動できる者だけ。
// ため・足止め・腐敗・こんらん・おこり・戦闘不能は不参加(入口・表示・実行で共通)。
function canJoinAllOut(f: Fighter | null | undefined): boolean {
  return !!(f && f.hp > 0 && !f.chargingSkill && !f.bound && !(f as any).rotting
    && !((f.confuseTurns || 0) > 0) && !((f.angerTurns || 0) > 0));
}
(window as any).canJoinAllOut = canJoinAllOut;

function queueAllOut(special: boolean): boolean {
  if (!battleState || !btnAllOut || btnAllOut.disabled || !activeFighter) return false;
  // 2026/12/08 追加(協力戦闘統合): 協力では総攻撃・栄養コンボは使えない(ボタンの無効化と二重に守る)
  if (typeof window.isCoopBattle === 'function' && window.isCoopBattle()) return false;
  // 2026/12/08 追加(アリーナ作り直しC): アリーナでは栄養コンボ(特殊必殺技)だけ使えない。
  // 通常の総攻撃(special=false)は使える。
  if (special && typeof (window as any).isArenaBattle === 'function' && (window as any).isArenaBattle()) return false;

  // 特殊必殺技: 押した瞬間のプランを確定させる(実行までのあいだに栄養パネルを触られても変わらない)
  let planSnapshot: any = null;
  if (special) {
    const livePlan = (typeof window.getNutrientComboPlan === 'function') ? window.getNutrientComboPlan() : null;
    if (!livePlan || !livePlan.ready) {
      if (typeof window.showToast === 'function') window.showToast('つかえる栄養が ないよ。胃袋に栄養をためよう！');
      return false;
    }
    planSnapshot = { ...livePlan, nutrientsToSpend: [...livePlan.nutrientsToSpend] };
  }

  // 2026/08/18 追加: 初めて「総攻撃」を押した時に一言だけ教える
  if (typeof window.storyFlags !== 'undefined' && !window.storyFlags.seenTakeoAdviceAllOut
      && typeof window.STORY !== 'undefined' && window.STORY.takeoAdviceAllOutToast) {
    window.storyFlags.seenTakeoAdviceAllOut = true;
    if (typeof window.saveGame === 'function') window.saveGame(false);
    if (typeof window.showToast === 'function') window.showToast(window.STORY.takeoAdviceAllOutToast);
  }
  // 2026/12/11 修正(夜間点検): ため中の味方は総攻撃に参加しない。ため開始ターンは
  // 攻撃せず構えに入る仕様のため、総攻撃で攻撃してしまうと「攻撃しない」ぶんの
  // 代償が消えてしまう。ため自体は残り、次のターンに発動する。
  // 2026/12/12 修正(戦闘点検): うごけない味方 (足止め・腐敗) も参加しない。
  // 以前はコマンド選択を経由しないぶん状態チェックをすり抜けて攻撃していた。
  // 足止めは通常のコマンド選択と同じく、そのラウンドぶん消費する。
  const chargingFighters = turnQueue.filter(f => !!f.chargingSkill);
  const boundFighters = turnQueue.filter(f => !f.chargingSkill && !!f.bound);
  const rottingFighters = turnQueue.filter(f => !f.chargingSkill && !f.bound && !!(f as any).rotting);
  const confusedFighters = turnQueue.filter(f => !f.chargingSkill && !f.bound && !(f as any).rotting && (f.confuseTurns || 0) > 0);
  const angryFighters = turnQueue.filter(f => !f.chargingSkill && !f.bound && !(f as any).rotting && !((f.confuseTurns || 0) > 0) && (f.angerTurns || 0) > 0);
  const fightersToAct = [activeFighter, ...turnQueue].filter(f => canJoinAllOut(f));
  // 参加可能が2人未満なら総攻撃自体が成立しない(足止め消費より前に判定)
  if (fightersToAct.length < 2) {
    if (typeof window.showToast === 'function') window.showToast('総攻撃に 参加できる仲間が たりないよ');
    return false;
  }
  chargingFighters.forEach(f => log(`${escapeHtml(f.name)} は ためているので 総攻撃には 参加しない！`));
  boundFighters.forEach(f => {
    const boundRemain = Math.max(0, ((f.boundTurns || 1) - 1));
    f.boundTurns = boundRemain;
    f.bound = boundRemain > 0;
    log(boundRemain > 0
      ? `${escapeHtml(f.name)} は からみつかれて まだ うごけない！`
      : `${escapeHtml(f.name)} は からみつかれて うごけない！`);
  });
  rottingFighters.forEach(f => log((f as any).coconutTaken ? `${escapeHtml(f.name)} は ココナッツに されて 離脱している！` : `${escapeHtml(f.name)} は 腐敗して うごけない！`));
  confusedFighters.forEach(f => log(`${escapeHtml(f.name)} は こんらんして 総攻撃には 参加しない！`));
  angryFighters.forEach(f => log(`${escapeHtml(f.name)} は おこっていて 総攻撃には 参加しない！`));
  const leadFighter = fightersToAct[0];
  if (!leadFighter) return false;
  // 総攻撃をキューへ積んだ瞬間の選択対象を保存する。
  // isLockedOn のフラグだけを条件にすると、UI更新や別処理で一瞬フラグが
  // 外れた時に、総攻撃の途中で currentEnemy() が別の敵へ移ってしまう。
  // 総攻撃は「その時点で選ばれている敵」に集中させる仕様として、targetIdxの
  // 実体を必ず保存し、実行中はこの敵オブジェクトを使い続ける。
  const lockedTargetSnapshot: BattleEnemy | null =
    battleState.enemies[battleState.targetIdx] || battleState.enemies[0] || null;
  const wasLockedSnapshot = !!battleState.isLockedOn;
  turnQueue = [];
  setActionButtons(false);
  const getSpd = (typeof window.getSpeed === 'function') ? window.getSpeed : ((f: Fighter) => f.spd || 10);
  pendingActions.push({
    fighter: leadFighter,
    speed: Math.max(...fightersToAct.map(f => getSpd(f))),
    // ふつう: allowCoop=false で、栄養の連携攻撃には絶対ならない / 特殊: 控えておいたプランで発動
    run: () => {
      queuedAllOutLockedTarget = lockedTargetSnapshot;
      queuedAllOutWasLocked = wasLockedSnapshot;
      return special
        ? executeAllOutAttack(fightersToAct, true, planSnapshot)
        : executeNormalAllOutAttack(fightersToAct);
    },
    isDefend: false,
    allOutParticipants: fightersToAct,
  } as any);
  // 2026/12/26修正(周CX): 参加者全員をキュー済みとして記録する。
  // 代表者だけだと残留コマンドで参加者がもう1件積める余地があった。
  fightersToAct.forEach(f => { if (!queuedFighters.includes(f)) queuedFighters.push(f); });
  log(special ? 'パーティ 特殊必殺技！' : 'パーティ そうこうげき！');
  // 2026/12/04 追加(段階1・案2): 栄養の誘導実習中に特殊必殺技が押せたら、誘導を終える
  if (special && typeof window !== 'undefined' && typeof (window as any).completeNutritionAllOutPractice === 'function') {
    (window as any).completeNutritionAllOutPractice();
  }
  nextActor();
  return true;
}
window.queueAllOut = queueAllOut;

// 通常総攻撃は栄養連携と別の公開入口にする。
// 以前は queueAllOut(false) / executeAllOutAttack(..., false) という引数頼みで、
// 胃袋パネル・コマンド・テストから通常版を直接追跡しにくかった。
function queueNormalAllOut(): boolean {
  return queueAllOut(false);
}
window.queueNormalAllOut = queueNormalAllOut;

if (btnAllOut) {
  // コマンドの「総攻撃」= ふつうの総攻撃
  btnAllOut.addEventListener('click', () => {
    // 2026/12/04 追加(段階1・案2): 栄養の誘導実習中は、ふつうの総攻撃では弱点ヒットに
    // ならないので発動させず、右上パネルの「特殊必殺技」へ誘導し直す。
    if (typeof window !== 'undefined' && typeof (window as any).isNutritionAllOutPracticeActive === 'function'
        && (window as any).isNutritionAllOutPracticeActive()) {
      if (typeof window.showToast === 'function') window.showToast('いまは右上の「特殊必殺技」を押してみよう！');
      return;
    }
    queueNormalAllOut();
  });
}

declare function executeCoopAttack(fighters: Fighter[], nutrient: Nutrient, balanced?: boolean, comboPlan?: any, lockedTarget?: BattleEnemy | null): Promise<void>;
declare function canSpendNutrients(list: Nutrient[]): boolean;

function getAllyAttackMotionTiming(motionType: string): { durationMs: number; strikeDelayMs: number } {
  const durationMs = typeof window.getAttackMotionDuration === 'function'
    ? window.getAttackMotionDuration(motionType, false)
    : 1150;
  const strikeDelayMs = typeof window.getAttackMotionStrikeDelay === 'function'
    ? window.getAttackMotionStrikeDelay(motionType, false)
    : Math.round(durationMs * 0.55);
  return { durationMs, strikeDelayMs };
}

/**
 * そうこうげきの実行: 参加する味方全員のモーションを同時に発火し、
 * カメラは1人ずつ寄る演出をやめ、パーティ全体が見えるワイド画面(BATTLE_CAM_ACTION_POS_WIDE)
 * に演出中ずっと固定する。(2026/08/02 追加)
 */
async function executeAllOutAttack(
  fighters: Fighter[],
  allowCoop: boolean = true,
  lockedPlan: any = null,
  forcedTarget: BattleEnemy | null = null,
): Promise<void> {
  // 2026/12/16 修正(loop6): ラウンド途中で足止めされた参加者は実行時に除外されるが、
  // そのラウンド分として足止めを1回消費する(消費しないと次ラウンドでもう1回
  // 行動を失う二重損失になる)。キュー投入時点の足止め消費(queueAllOut)と同じ扱い。
  const allOutBoundExcluded = fighters.filter(f => f.hp > 0 && !!f.bound && !f.chargingSkill);
  allOutBoundExcluded.forEach(f => {
    const boundRemain = Math.max(0, ((f.boundTurns || 1) - 1));
    f.boundTurns = boundRemain;
    f.bound = boundRemain > 0;
    log(boundRemain > 0
      ? `${escapeHtml(f.name)} は からみつかれて まだ うごけない！`
      : `${escapeHtml(f.name)} は からみつかれて うごけない！`);
  });
  // 2026/12/16 修正(第4周): 代表者含め倒れた・腐敗した参加者だけを除く
  fighters = fighters.filter(f => canJoinAllOut(f)); // 実行時も同じ判定(こんらん・おこり等は参加しない)
  if (!fighters.length) return;
  if (!battleState || !battleState.enemies || battleState.enemies.length === 0) return;
  // 2026/12/03 追加(cn): 総攻撃の進行中フラグ。連携攻撃・通常総攻撃のどちらも、
  // 終わるまで敵ターゲットの変更(チップ/キャンバスのクリック)を無効化するための目印。
  // 下の各 return では必ず false へ戻す。
  (window as any).isAllOutAttackInProgress = true;
  // キュー経由だけでなく、特殊総攻撃のフォールバックからも対象を明示的に受け取る。
  // ここを暗黙の currentEnemy() 任せにすると、途中の targetIdx 更新で別の敵へ移る。
  const lockedEnemyAtStart = queuedAllOutLockedTarget || forcedTarget;
  queuedAllOutLockedTarget = null;
  // 2026/12/02 修正: ロックしたかどうかも、ここで1回だけ取り出してすぐ false へ戻す。
  // 以前は queuedAllOutWasLocked が残ったままだったので、次にロックしていない
  // 総攻撃まで「ロック中の総攻撃」扱いになっていた。lockedTarget と同じ扱いにする。
  const wasLockedAtStart = queuedAllOutWasLocked;
  queuedAllOutWasLocked = false;
  // 2026/12/07 修正: 総攻撃の実行でプレイヤーのロックがずれる不具合。
  // 演出中は表示追従のため targetIdx を今の的へ寄せるが、終わったら開始時点の
  // ロック(対象とロック有無)へ戻す。ロック対象が倒れていたら次の生存敵へ移し、ロック状態は保つ(2026/12/10)。
  const lockRestoreEnemy: BattleEnemy | null = battleState.enemies[battleState.targetIdx] || lockedEnemyAtStart || null;
  const lockRestoreWasLocked = !!battleState.isLockedOn;
  const restorePlayerLock = (): void => {
    if (!battleState || !battleState.enemies || battleState.enemies.length === 0) return;
    if (lockRestoreEnemy && lockRestoreEnemy.hp > 0 && battleState.enemies.indexOf(lockRestoreEnemy) !== -1) {
      battleState.targetIdx = battleState.enemies.indexOf(lockRestoreEnemy);
      battleState.isLockedOn = lockRestoreWasLocked;
    } else {
      const nextAlive = battleState.enemies.find((en: BattleEnemy) => en.hp > 0);
      if (nextAlive) {
        battleState.targetIdx = battleState.enemies.indexOf(nextAlive);
        // 2026/12/10 修正: 移った先の敵がそのまま固定対象になるため、ロック状態を保つ
        // (「ロック中」表示と実際に固定される対象を一致させる)
        battleState.isLockedOn = true;
      } else {
        battleState.isLockedOn = false;
      }
    }
    updateHpBar();
  };
  if (typeof window.SFX !== 'undefined' && typeof window.SFX.allOutStart === 'function') window.SFX.allOutStart();
  updateAllyHpList();

  // 2026/10/14 追加、2026/10/15 更新(案A): 栄養(たんぱく質など)があれば、総攻撃は約7秒の「連携攻撃」になる
  // (味方が敵を囲んで突撃し、炎の柱で締める。battle-coop.ts)。
  // 演出に必要なものが揃わないときは、executeCoopAttack側から allowCoop=false でこの関数を呼び直す。
  //
  // 2026/11/19 変更: 連携攻撃になるのは「特殊必殺技」ボタン(allowCoop=true)のときだけ。
  // コマンドの総攻撃ボタンは allowCoop=false で呼ぶので、胃袋に栄養があってもふつうの総攻撃になる。
  // lockedPlan は、特殊必殺技ボタンを押した瞬間に控えたプラン(無ければ いまの選択から作る)。
  if (allowCoop && typeof executeCoopAttack === 'function') {
    // 2026/11/18 変更(消費制): 連携攻撃に使えるのは「いま胃袋にある栄養」だけ。
    // 戦闘中の栄養パネルで選んだ栄養(選ばなければ いちばん最近食べたもの)を1つ消費して発動する。
    const comboPlan = lockedPlan
      ?? ((typeof (window as any).getNutrientComboPlan === 'function') ? (window as any).getNutrientComboPlan() : null);
    const availableNutrient = comboPlan ? comboPlan.primaryNutrient : ((typeof pickAllOutNutrient === 'function') ? pickAllOutNutrient() : null);
    if (availableNutrient) {
      // 2026/11/19 修正: 以前は準備中(ready=false)のコンボだと、何もせずに return して
      // 行動だけ消えていた。ここでは行動を無駄にせず、ふつうの総攻撃に切り替える。
      const spendList: Nutrient[] = comboPlan ? comboPlan.nutrientsToSpend : [availableNutrient];
      const stillHave = (typeof canSpendNutrients === 'function') ? canSpendNutrients(spendList) : true;
      if (comboPlan && (comboPlan.ready === false || !stillHave)) {
        log(stillHave ? 'このコンボは まだ じゅんびちゅう！ ふつうの総攻撃に なった' : '栄養が たりなくなったので ふつうの総攻撃に なった');
      } else {
        const balanced = comboPlan ? comboPlan.isBalanced : (typeof window.isBalancedNutrition === 'function' && window.isBalancedNutrition());
        await executeCoopAttack(fighters, availableNutrient, balanced, comboPlan, lockedEnemyAtStart);
        restorePlayerLock();
        (window as any).isAllOutAttackInProgress = false;
        return;
      }
    }
  }

  if (typeof window.highlightAllyModelsForAllOut === 'function') {
    window.highlightAllyModelsForAllOut(fighters);
  }
  if (typeof window.setBattleCameraMode === 'function') window.setBattleCameraMode('action');
  battleActionVariant = 'wide';
  battleCameraActionLocked = true; // ワイド画面に固定する演出中は自動リセットを止める
  if (typeof window.setBattleActionStatus === 'function') window.setBattleActionStatus('なかまみんなで攻撃中！');
  else log('パーティ 全員の こうげき！');
  await wait(460); // カメラが切り替わってから一拍おいて攻撃を始める
  if (!battleState) {
    battleActionVariant = 'default';
    battleCameraActionLocked = false;
    (window as any).isAllOutAttackInProgress = false;
    return;
  }

  let totalDmg = 0;
  let latestMotionEndAt = battleNow();

  // 2026/09/10 修正: ロックオン中に総攻撃を行い、その途中で(先に行動した仲間の一撃で)
  // ロック対象の敵が倒れると、removeEnemyFromBattle()側が「ロック中の敵が消えた」と
  // 判定してbattleState.isLockedOnをfalseに戻してしまい、まだ行動していない残りの
  // 仲間の攻撃だけロックオンが外れて他の敵にばらけてしまうバグがあった
  // (「総攻撃でも固定される」という設計意図に反する)。
  // ループの外で「今回の総攻撃が始まった時点でロックしていた敵そのもの」を一度だけ
  // 捕まえておき、以後はそのオブジェクトのhpだけを見て判定する(battleState.isLockedOnの
  // 変化やtargetIdxのずれに影響されない)。
  // 2026/12/02 修正: 「ロック中の総攻撃」になるのは、押した瞬間に本当にロックオンしていた時だけ。
  // (以前は選択中の敵を必ず渡していたので、ロックしていなくても常にこの扱いになっていた)
  // 2026/12/07 仕様確定(ユーザー): 総攻撃は全体攻撃ではなく、選んでいる敵1体への単体攻撃。
  // ロックの有無にかかわらず、総攻撃を押した時点で選ばれていた敵に全員で集中する。
  // (以前はロックなしのとき味方が敵を順番に分散して狙っていたため、全体に当たって見えていた)
  // ロックしていたかどうか(wasLockedAtStart)は対象の決め方には使わないが、
  // キュー側の控えを消費して false へ戻す処理は残す(次の総攻撃へ持ち越さないため)。
  void wasLockedAtStart;
  const focusEnemyAtStart: BattleEnemy | null =
    (lockedEnemyAtStart && lockedEnemyAtStart.hp > 0 && battleState.enemies.includes(lockedEnemyAtStart))
      ? lockedEnemyAtStart
      : (((typeof window.currentEnemy === 'function') ? window.currentEnemy() : null) || null);

  // 2026/09/11 修正(バグ): 総攻撃の途中で対象が倒れた場合、以前は
  // 「順番に狙う」フォールバックに合流させていたため、2人目以降の仲間がバラバラの敵を
  // 1体ずつ攻撃してしまい、結局ばらけて見えていた(集中攻撃の意味が無い、との指摘)。
  // 「今まさに集中攻撃している相手」(focusTarget)を保持する。
  // 2026/12/10 仕様変更(ユーザー決定): 対象が倒れたら次の敵へ乗り換えず、
  // 総攻撃はそこで終了する。余った味方の攻撃は行わない(とどめ用の技として扱う)。
  // (2026/12/02 の「倒れたら次の的へ選び直す」はこの仕様で置き換えた。
  //  当時の不具合「行動を使い切ったのに攻撃しない」は、乗り換えではなく
  //  「対象を倒したら総攻撃自体が終わる」形で解消する)
  let focusTarget: BattleEnemy | null = focusEnemyAtStart;
  // 2026/12/14 修正(リリース前点検): アリーナ敵のかばうは単体とくぎ・通常攻撃
  // だけに配線され、総攻撃が素通りしていた。開始時に1回だけ対象を寄せ、
  // かばった分は coverMult で軽減する(単体技と同じ扱い)。
  let allOutCovered = false;
  if (focusTarget && typeof window.resolveEnemyCoverTarget === 'function') {
    const cov = window.resolveEnemyCoverTarget(focusTarget);
    if (cov.target) { focusTarget = cov.target; allOutCovered = cov.covered; }
  }

  for (const f of fighters) {
    // 2026/12/12 修正(戦闘点検): 実行前に倒れた参加者は攻撃しない
    // (連携攻撃は倒れた参加者を除いている。総攻撃だけ残っていた)。
    if (f.hp <= 0) continue;
    const aliveEnemies = battleState.enemies.filter((en: BattleEnemy) => en.hp > 0);
    if (aliveEnemies.length === 0) break; // 敵が全滅していたら残りのキャラは攻撃しない

    // 対象が倒れていたら総攻撃はここで終了する(次の敵へは乗り換えない)。
    if (!focusTarget || focusTarget.hp <= 0) {
      log('対象を たおした！ そうこうげきは ここまで！');
      break;
    }
    const target: BattleEnemy = focusTarget;

    // 2026/09/10 修正: 総攻撃中、実際にダメージが入る相手(target)と、3Dレティクル・
    // HPバーの「狙い先」チップ表示(battleState.targetIdx基準)がずれて見える不具合を修正。
    // ダメージ計算(単体集中の対象解決)自体は変更せず、
    // 表示用のtargetIdxだけ「今まさに攻撃している相手」に毎回追従させる。
    const targetIdxNow = battleState.enemies.indexOf(target);
    if (targetIdxNow !== -1) battleState.targetIdx = targetIdxNow;

    // 2026/08/16修正(仕様会議⑪続き): 食あたり判定はモーションを見せる前に行う
    const impairment = (typeof window.checkFreshnessImpairment === 'function') ? window.checkFreshnessImpairment(f) : null;
    if (impairment && (impairment.failed || impairment.missed)) {
      // 2026/12/15 修正(残り点検): 総攻撃だけ食あたりの理由が出なかった
      log(`<span style="color:var(--dark);">${escapeHtml(f.name)} は ${impairment.reasonText}</span>`);
      await wait(120);
      continue;
    }

    const model = findModelFor(f);
    const kenneyProp = model && typeof window.attachKenneyAllOutProp === 'function'
      ? window.attachKenneyAllOutProp(model, fighters.indexOf(f)) : null;
    if (typeof window.SFX !== 'undefined' && typeof window.SFX.allOutStrike === 'function') {
      window.SFX.allOutStrike(fighters.indexOf(f));
    }
    const motionTiming = getAllyAttackMotionTiming('normal');
    const motionStartAt = battleNow();
    if (model && typeof window.triggerAttackMotion === 'function') {
      window.triggerAttackMotion(model, { x: 0, z: -1 }, 'normal', {});
    }
    latestMotionEndAt = Math.max(latestMotionEndAt, motionStartAt + motionTiming.durationMs);
    battleActionVariant = 'wide';
    await wait(motionTiming.strikeDelayMs);
    if (!battleState) {
      if (typeof window.removeKenneyAllOutProp === 'function') window.removeKenneyAllOutProp(model, kenneyProp); // loop18
      battleActionVariant = 'default'; battleCameraActionLocked = false; (window as any).isAllOutAttackInProgress = false; return;
    }
    if (typeof window.removeKenneyAllOutProp === 'function') {
      window.removeKenneyAllOutProp(model, kenneyProp);
    }

    // 2026/12/10 追加(総攻撃の強さ調整): 1人ぶんに ALL_OUT_DAMAGE_MULT を掛ける。
    // 2026/12/11 変更: 倍率を1.0にし、1撃を通常攻撃と同水準にした(config.ts の実測コメント参照)。
    // 対象が倒れたら終了する仕様のため、余った味方の行動が無駄になる分が通常攻撃との差になる。
    const allOutMult = (typeof (window as any).ALL_OUT_DAMAGE_MULT === 'number') ? (window as any).ALL_OUT_DAMAGE_MULT : 1;
    let dmg = Math.max(1, Math.round((f.atk + Math.random() * 5) * allOutMult));
    if ((f.atkDebuffTurns || 0) > 0) dmg = Math.round(dmg * (f.atkDebuffMult ?? 1));
    if ((f.atkBuffTurns || 0) > 0) dmg = Math.round(dmg * (f.atkBuffMult ?? 1));
    if (typeof window.getFreshnessAtkMult === 'function') dmg = Math.round(dmg * window.getFreshnessAtkMult(f));
    if (typeof window.getPartyFormationBonusMult === 'function') dmg = Math.round(dmg * window.getPartyFormationBonusMult(f));
    const allOutCrit = Math.random() < fighterCritChance(f);
    if (allOutCrit) dmg = Math.round(dmg * 1.7);
    // 2026/09/08 追加: ボスの自己ぼうぎょ上昇(guardUp)状態を反映
    if ((target.defBuffTurns || 0) > 0) dmg = Math.round(dmg * (target.defBuffMult ?? 1));
    if (allOutCovered) dmg = Math.max(1, Math.round(dmg * (((target as any).coverMult as number) ?? 0.7)));

    target.hp -= dmg;
    totalDmg += dmg;
    // 2026/12/02 追加(技ログ): 総攻撃は logDamage を通らないので、ここで技ごとに数える。OFFなら何もしない。
    if (typeof window !== 'undefined' && typeof window.skillLogRecordHit === 'function') window.skillLogRecordHit(f.name, target.type.name, dmg, { crit: allOutCrit, skill: '総攻撃' });
    const tMesh = (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(target) : target.mesh;
    if (typeof window.triggerHitReaction === 'function') window.triggerHitReaction(tMesh, { big: false, damage: dmg, critical: allOutCrit, sourceMesh: model });
    if (typeof window.showDamagePopup === 'function') window.showDamagePopup(dmg, false, false, 'enemy', allOutCrit, tMesh, false, '', '', target.hp <= 0);
    updateHpBar();
    // 2026/12/10 追加(うに大王のとげの反撃): 総攻撃の1撃ごとにも発動する
    if (typeof window.maybeUrchinThornCounterOnEnemyHit === 'function') window.maybeUrchinThornCounterOnEnemyHit(target, f);
    if (typeof window.maybeEnemyCounterStanceAttack === 'function') window.maybeEnemyCounterStanceAttack(target, f);

    if (target.hp <= 0) {
      handleEnemyDefeated(target);
      if (!battleState || battleState.enemies.length === 0) break;
    }
  }

  // 2026/12/07 修正: 演出中の表示追従で動いた targetIdx を、開始時点のロックへ戻す
  restorePlayerLock();

  if (typeof window.setBattleActionStatus === 'function') {
    window.setBattleActionStatus(`<b>なかまみんなで攻撃！：合計 ${totalDmg} ダメージ</b>`, 'result');
  }
  if (typeof window.SFX !== 'undefined' && typeof window.SFX.allOutFinish === 'function') window.SFX.allOutFinish();

  if (!battleState || battleState.enemies.length === 0) {
    await wait(Math.max(200, latestMotionEndAt - battleNow()));
    battleActionVariant = 'default';
    battleCameraActionLocked = false;
    (window as any).isAllOutAttackInProgress = false;
    return;
  }

  await wait(Math.max(240, latestMotionEndAt - battleNow()));
  battleActionVariant = 'default';
  battleCameraActionLocked = false;
  (window as any).isAllOutAttackInProgress = false;
}

/** 栄養を使わない通常総攻撃。連携攻撃へ分岐しないことを名前でも保証する。 */
async function executeNormalAllOutAttack(fighters: Fighter[]): Promise<void> {
  // 2026/12/18 修正(GLB読み込み失敗点検): 調理器具は装飾。読み込みが停滞・失敗しても
  // 総攻撃自体を止めないよう、最大1.2秒だけ待って道具なしで進める。
  if (typeof window.preloadKenneyAllOutProps === 'function') {
    try {
      await Promise.race([
        window.preloadKenneyAllOutProps(),
        new Promise((resolve) => setTimeout(resolve, 1200)),
      ]);
    } catch (_e) { /* 装飾なしで続ける */ }
  }
  await executeAllOutAttack(fighters, false, null);
}
window.executeNormalAllOutAttack = executeNormalAllOutAttack;

if (btnCapture) {
  btnCapture.addEventListener('click', () => {
    if (!battleState || btnCapture.disabled || !activeFighter || !activeFighter.isTrainer) return;
    if (typeof (window as any).isFoodPoisonBattleActive === 'function' && (window as any).isFoodPoisonBattleActive()) {
      if (typeof window.showToast === 'function') window.showToast('食中毒中は おなかが いたくて 弁当に つめられないよ');
      return;
    }
    // 2026/08/18 追加: 初めて「つかまえる」を押した時に一言だけ教える
    // 2026/12/11 変更(最初の15分点検): 敵が弱ってきた時点でも同じ案内を先に出す
    // (battle-ui.ts updateCommandUI)。フラグ共有のため、どちらか一度だけ出る。
    // 2026/12/19 変更: 初回は捕獲実習で同じ内容を体験するので、一言案内は重ねない。
    const capturePracticePending = typeof (window as any).capturePracticeBefore === 'function'
      && typeof window.storyFlags !== 'undefined' && !window.storyFlags.seenCapturePractice;
    if (!capturePracticePending
        && typeof window.storyFlags !== 'undefined' && !window.storyFlags.seenTakeoAdviceCapture
        && typeof window.STORY !== 'undefined' && window.STORY.takeoAdviceCaptureToast) {
      window.storyFlags.seenTakeoAdviceCapture = true;
      if (typeof window.saveGame === 'function') window.saveGame(false);
      if (typeof window.showToast === 'function') window.showToast(window.STORY.takeoAdviceCaptureToast);
    }
    // 2026/12/07 仕様変更: 対象はコマンドを選んだ時点でロックしていた敵に固定する
    const lockedTarget = snapshotCommandTarget();
    const fighter = activeFighter;
    const proceedCapture = () => {
      // 実習を挟んだ場合は、戦闘と行動順がそのままのときだけ本番へ進む
      if (!battleState || activeFighter !== fighter) return;
      queueAction(activeFighter, () => executeCapture(false, lockedTarget));
    };
    // 2026/12/19 追加(捕獲の実習): 初回だけ実習を挟む。練習は捕獲回数を消費しない。
    // 実習が無い環境では従来どおりそのまま本番へ進む(判定・数値は不変)。
    if (typeof (window as any).capturePracticeBefore === 'function') {
      (window as any).capturePracticeBefore(proceedCapture);
    } else {
      proceedCapture();
    }
  });
}

if (btnDefend) {
  btnDefend.addEventListener('click', () => {
    if (!battleState || btnDefend.disabled || !activeFighter) return;
    if (typeof window.advanceBattleTutorialStep === 'function') {
      window.advanceBattleTutorialStep('#btn-defend');
    }
    const fighter = activeFighter;
    queueAction(fighter, () => executeDefend(fighter), {
      isDefend: true,
      coopIntent: coopIntentFor('guard', 'boss'),
    });
  });
}

/** ぼうぎょの実行 (誰でも選べる。このラウンドの敵の攻撃で狙われた際の被ダメージを軽減する) */
async function executeDefend(fighter: Fighter): Promise<void> {
  const model = findModelFor(fighter);
  if (typeof window.showAllyModel === 'function') window.showAllyModel(fighter, true);
  if (typeof window.setBattleCameraMode === 'function') window.setBattleCameraMode('action');
  if (typeof window.triggerDefendMotion === 'function') window.triggerDefendMotion(model);
  fighter.defending = true;
  updateAllyHpList();
  if (typeof window.SFX !== 'undefined' && typeof window.SFX.defend === 'function') window.SFX.defend();
  await wait(320);
}

/**
 * ぼうぎょ(複数人): そうこうげきと同じ要領で、選んだ全員が同時に防御の構えを取る演出。
 */
async function executeGroupDefend(fighters: Fighter[]): Promise<void> {
  if (typeof window.highlightAllyModelsForAllOut === 'function') {
    window.highlightAllyModelsForAllOut(fighters);
  }
  if (typeof window.setBattleCameraMode === 'function') window.setBattleCameraMode('action');
  fighters.forEach(f => {
    const model = findModelFor(f);
    if (model && typeof window.triggerDefendMotion === 'function') window.triggerDefendMotion(model);
  });
  updateAllyHpList();
  if (typeof window.SFX !== 'undefined' && typeof window.SFX.defend === 'function') window.SFX.defend();
  log(fighters.length > 1 ? 'みんなで ぼうぎょの かまえ！' : `${escapeHtml(fighters[0]!.name)} は ぼうぎょの かまえ！`);
  await wait(320);
  // 強調表示で隠した非防御味方を戻す(戻さないと敵の全体攻撃・召喚等の間も消えたまま)
  if (typeof (window as any).resetAllAllyPoses === 'function') (window as any).resetAllAllyPoses();
}
window.executeGroupDefend = executeGroupDefend;

/**
 * 行動キャラの「とくぎ」情報(名前・説明・MPコスト)を取得する。
 * 2026/12/06 変更(宝箱見直し Phase 4): 特技変更装備を付けている3人
 * (主人公・タケオ・桜餅) は、その技が最優先で差し替わる。
 * 外せば下の通常解決に戻る。対戦 (PvP) には装備由来の技を持ち込まないため、
 * チーム構築は opts.forPvp=true (装備技を見ない) で解決する。
 */
function getFighterSkillInfo(fighter: Fighter, opts?: { forPvp?: boolean }): SkillDef | null {
  // 2026/12/13 追加(ユーザー指示): 消費MPは使用者のレベル帯で増える。
  // 表示も判定もこの解決結果だけを使うため、ここで一度だけ反映する
  // (config.ts の withSkillMpCostForLevel が共通定義)。
  // 協力の表示用Fighterはスナップショットの技 (作成時に反映済み) を持つため、
  // 二重に掛けないようそのまま返す (ホスト判定の値と一致させる)。
  const scaled = (skill: SkillDef | null | undefined): SkillDef | null => {
    if (!skill) return null;
    if ((fighter as any).isCoopFighter) return skill;
    return (typeof window.withSkillMpCostForLevel === 'function')
      ? window.withSkillMpCostForLevel(skill, fighter.level || 1)
      : skill;
  };
  // 2026/12/15 修正(夜間バグ探し第2周): 協力用Fighterはスナップショットの技
  // (レベル帯MP反映済み)がホスト判定の正。仲間ボス分岐で基礎MPの合成技を
  // 作ると表示と判定がずれるため、協力ではスナップショット技を最優先で返す。
  if ((fighter as any).isCoopFighter && fighter.skillProfile) return fighter.skillProfile;
  if (!opts || !opts.forPvp) {
    if (typeof getEquippedSkillChangeSkill === 'function') {
      const equipSkill = getEquippedSkillChangeSkill(fighter);
      if (equipSkill) return scaled(equipSkill);
    }
  }
  const baseSkill: SkillDef | null = window.ELEMENT_SKILLS ? window.ELEMENT_SKILLS[fighter.element as string] : null;
  const isCapturedBoss = fighter.typeRef && fighter.typeRef.bodySlam;
  if (isCapturedBoss) {
    // 2026/12/24修正(周H・表示一致): 味方ボス必殺は追加効果の種類によらず
    // てき全体へダメージが入る(executeBossUltimateSkill)。説明文に全体の
    // 記載が無い技(「重い一閃」等)は単体技に見えるため、頭に明記する。
    // 対戦では単体になる旨は対戦パネル側の注記(※対戦では単体)が担う。
    const ultRawDesc = (fighter.typeRef!.allyUltimateDesc as string) || (fighter.typeRef!.ultimateDesc as string) || `てき 全員に、野生時と おなじ 必殺の 全体こうげき！`;
    const ultDesc = /てき全体|敵全体|全体攻撃|全体こうげき|てき全員|敵全員/.test(ultRawDesc)
      ? ultRawDesc : `てき全体にダメージ。${ultRawDesc}`;
    return scaled({
      role: 'attack',
      name: ((fighter.typeRef as any).ultimateName as string) || (fighter.typeRef!.moveName as string) || `${fighter.name}の とくぎ`,
      // 2026/10/08 変更: 味方になった後の説明が野生時と違う技(allyUltimateDesc)はそちらを優先する
      desc: ultDesc,
      aoe: true, // 2026/10/08 追加: 説明は「てき ぜんいん」なのに、パネルの対象ラベルが「敵1体」になっていた
      ultimateMotion: (fighter.typeRef as any).ultimateMotion as string | undefined,
      mpCost: (baseSkill && baseSkill.mpCost) || 12,
    });
  }
  return scaled(fighter.skillProfile
    || (fighter.typeRef && (fighter.typeRef.skillProfile as SkillDef))
    || (fighter.typeRef && window.ALLY_SKILL_PROFILES && window.ALLY_SKILL_PROFILES[fighter.typeRef.name as string])
    || baseSkill
    || null);
}
window.getFighterSkillInfo = getFighterSkillInfo;

/** 2026/12/06 追加(宝箱見直し Phase 4): 対戦用。装備由来の技を除外して素のとくぎを解決する */
function getFighterSkillInfoForPvp(fighter: Fighter): SkillDef | null {
  return getFighterSkillInfo(fighter, { forPvp: true });
}
window.getFighterSkillInfoForPvp = getFighterSkillInfoForPvp;

/**
 * 2026/12/03 追加(da): ボス級の仲間の「第2のとくぎ」。
 * 「とくぎ！」が必殺技になるボス級の仲間は、属性とくぎ(ELEMENT_SKILLS)も使える。
 * 2026/12/04 変更: 出し方はコマンド列の独立ボタンではなく、とくぎパネル内の
 * 選択リストから選ぶ形に統一した(ユーザーの要望)。ボス級でなければ null。
 * (固有の第2の特技を23体ぶん新設する案は、数値設計が大きすぎるため見送り。
 *  既存の属性とくぎを使う小さい案にした。数値は一切新しくない。)
 */
function getFighterSecondSkillInfo(fighter: Fighter): SkillDef | null {
  // 2026/12/08 追加(協力戦闘統合): 協力の技はスナップショットの1技だけ。
  // 第2のとくぎを選べてしまうとホスト解決と食い違うので出さない。
  if ((fighter as any).isCoopFighter) return null;
  if (!fighter || !fighter.typeRef || !fighter.typeRef.bodySlam) return null;
  // 2026/12/11 変更(キャラ強さ調整): ボス級の第2のとくぎは、専用プロフィールがあれば
  // それを優先する(属性技の共有を解消)。専用が無いボス級(全員復活の4種など)は属性技のまま。
  const dedicated = window.ALLY_SKILL_PROFILES && window.ALLY_SKILL_PROFILES[fighter.typeRef.name as string];
  // 2026/12/13 追加(ユーザー指示): 第2のとくぎもレベル帯の消費MPを反映する
  // (表示・判定・対戦チーム構築が同じ値になるよう、解決の時点でそろえる)。
  const scaled = (skill: SkillDef | null | undefined): SkillDef | null => (
    skill && typeof window.withSkillMpCostForLevel === 'function'
      ? window.withSkillMpCostForLevel(skill, fighter.level || 1)
      : (skill || null)
  );
  if (dedicated) return scaled(dedicated);
  if (!fighter.element || !window.ELEMENT_SKILLS) return null;
  return scaled(window.ELEMENT_SKILLS[fighter.element] || null);
}
window.getFighterSecondSkillInfo = getFighterSecondSkillInfo;

/**
 * 2026/10/08 修正: とくぎパネルの「【対象：〇〇】」を、実際の対象の決まり方から作る。
 * 以前の判定は「てき全員を下げる」デバフ(target:'all')が「敵1体」、「みかた全員」のバフ/回復が
 * 「自分・味方」と出るなど、説明文と食い違う表示が13個のとくぎで出ていた。
 * (実際の対象: aoe=敵全体 / debuffはtarget:'all'で敵全体・それ以外は敵1体 / attack=敵1体 /
 *  taunt=自分 / target:'single'=味方1体 / それ以外の回復・バフ・復活=味方全体)
 */
function getSkillTargetLabel(skill: SkillDef): string {
  // 2026/12/11 追加(キャラ強さ調整): 新とくぎの対象表示
  if (skill.mimic) return 'まねた技の対象';
  if (skill.nutritionGain) return '栄養';
  if (skill.coverTurns) return '味方全体';
  if (skill.aoe) return 'てき全体';
  if (skill.role === 'debuff') return skill.target === 'all' ? 'てき全体' : 'てき1体';
  if (skill.role === 'attack') return 'てき1体';
  if (skill.role === 'taunt') return '自分';
  if (skill.target === 'single') return '味方1体';
  return '味方全体';
}
window.getSkillTargetLabel = getSkillTargetLabel;

/**
 * 2026/12/11 追加(確率表示・ユーザー要望): とくぎパネルに出す付与確率の短い表示。
 * 数字は判定と同じ定義 (config.ts の formatSkillProcLabel /
 * formatUltimateProcLabel) から取る。専用装備の上乗せ (もちもちお守り・
 * あんこの手裏剣) は実際の判定と同じ applySignatureSkillAdjust を通すため、
 * 装備で確率が上がったぶんも表示に反映される。
 * 仲間になったボスの必殺技 (第1のとくぎ) は typeRef 側の確率を出す。
 * 協力では必殺の追加効果が無い (スナップショットの技だけが判定される) ため、
 * 協力の味方には技定義側の確率だけを出す。
 */
function getSkillPanelProcLabel(fighter: Fighter, skill: SkillDef, isUltimate: boolean): string {
  // 2026/12/11 追加(キャラ強さ調整): 背水の一撃は今のHPでの倍率をそのまま出す
  if (skill.desperate) {
    const ratio = fighter.maxHp > 0 ? Math.max(0, Math.min(1, fighter.hp / fighter.maxHp)) : 1;
    return `【いま ×${(1.2 + (1 - ratio) * 1.8).toFixed(2)}】`;
  }
  if (isUltimate && !(fighter as any).isCoopFighter) {
    return (typeof window.formatUltimateProcLabel === 'function')
      ? window.formatUltimateProcLabel(fighter.typeRef as Record<string, unknown>)
      : '';
  }
  const effSkill: SkillDef = (typeof applySignatureSkillAdjust === 'function')
    ? applySignatureSkillAdjust(fighter, skill) : skill;
  // 2026/12/13 修正(確率表示の合計表示・実機指摘): 会心は上乗せぶんだけ
  // ではなく、通常分 (会心バフ＋料理ボーナス) と合わせた合計を出す。
  // 通常分は判定 (fighterCritChance) と同じ内訳で作る。協力の判定
  // (coop-battle.ts) は料理ボーナスが無いため、協力では
  // バフぶんだけを通常分とする (上限は通常・協力とも65%)。協力の攻撃役は状態異常が
  // 命中判定を通らないため、実効確率の掛け算もしない。
  const inCoop = typeof window.isCoopBattle === 'function' && window.isCoopBattle();
  const critBuff = ((fighter.critBuffTurns || 0) > 0) ? (fighter.critBuffPct || 0) : 0;
  const meal = (typeof window !== 'undefined') ? (window as any).cookingBuff : null;
  const mealCrit = (!inCoop && meal && typeof meal.critBonus === 'number') ? meal.critBonus : 0;
  return (typeof window.formatSkillProcLabel === 'function')
    ? window.formatSkillProcLabel(effSkill, {
      critBaseRate: critBuff + mealCrit,
      critCapRate: undefined,
      statusHitGate: !(inCoop && skill.role === 'attack'),
      // 2026/12/15 修正(夜間バグ探し第2周): 協力でもおこり・にらみが付くように
      // なったため、確率表示にも出す(表示と判定を一致させる)
      excludeAngerGlare: false,
    })
    : '';
}
window.getSkillPanelProcLabel = getSkillPanelProcLabel;

/**
 * 2026/12/03 追加(da): とくぎパネルの表示上書き。ボス級の仲間の第2のとくぎ(属性とくぎ)を
 * 使うときだけセットする。パネルの選択リストで第1のとくぎ(必殺技)を選び直すと null に戻る。
 */
let skillPanelSkillOverride: SkillDef | null = null;

/**
 * 2026/12/16 修正(loop6): まねるの必要MPは記録技のMP(レベル帯換算)で決まる。
 * パネル本体と選択リストで同じ計算を使う(選択リストだけ技定義の mpCost=0 を
 * 出していた)。記録が無ければ null(表示は「-」、選択自体は可能)。
 */
function mimicMpCostFor(fighter: Fighter, skill: SkillDef): number | null {
  if (!skill.mimic) return skill.mpCost || 0;
  const mimicRec = (battleState as any)?.lastEnemySkill as { skill: SkillDef; enemyName: string } | undefined;
  if (!mimicRec) return null;
  return (typeof window.skillMpCostForLevel === 'function')
    ? window.skillMpCostForLevel((mimicRec.skill as any).baseMpCost ?? mimicRec.skill.mpCost ?? 0, fighter.level || 1)
    : (mimicRec.skill.mpCost || 0);
}

/**
 * 2026/12/04 追加: とくぎパネル内の技の選択リスト。
 * 技が2つある仲間(ボス級: 必殺技＋属性とくぎ)だけ2行の選択肢を出し、タップで
 * 表示する技を切り替える(実行は従来どおり下の「つかう」)。選んでいる行が分かるよう
 * .selected を付け、MPが足りない技は .mp-short で薄くする(選ぶこと自体はできて、
 * 説明を読める。「つかう」が押せないのは従来どおり)。
 * 技が1つだけの仲間ではリストを出さない(従来のパネルのまま)。
 */
function renderSkillChoiceList(): void {
  if (!skillPanelListEl || !activeFighter) return;
  const fighter = activeFighter;
  const primary = getFighterSkillInfo(fighter);
  const second = (typeof window.getFighterSecondSkillInfo === 'function')
    ? window.getFighterSecondSkillInfo(fighter) : null;
  if (!primary || !second) {
    skillPanelListEl.innerHTML = '';
    skillPanelListEl.style.display = 'none';
    return;
  }
  const choices: { skill: SkillDef; tag: string; isSecond: boolean }[] = [
    { skill: primary, tag: 'ひっさつ', isSecond: false },
    { skill: second, tag: 'とくぎ', isSecond: true },
  ];
  skillPanelListEl.style.display = '';
  skillPanelListEl.innerHTML = choices.map((c) => {
    const cost = mimicMpCostFor(fighter, c.skill);
    const short = cost !== null && (fighter.mp || 0) < cost;
    const selected = c.isSecond ? !!skillPanelSkillOverride : !skillPanelSkillOverride;
    // 2026/12/11 追加(確率表示): 選ぶ前に付与確率が分かるよう行にも出す
    const procLabel = getSkillPanelProcLabel(fighter, c.skill, !c.isSecond);
    return `<button type="button" class="btn skill-choice-btn${selected ? ' selected' : ''}${short ? ' mp-short' : ''}" data-skill-choice="${c.isSecond ? 'second' : 'primary'}" aria-pressed="${selected ? 'true' : 'false'}">`
      + `<span class="skill-choice-mark" aria-hidden="true">▶</span>`
      + `<span class="skill-choice-tag">${c.tag}</span>`
      + `<span class="skill-choice-name">${escapeHtml(c.skill.name)}</span>`
      + `<span class="skill-choice-target">${getSkillTargetLabel(c.skill)}</span>`
      + (procLabel ? `<span class="skill-choice-proc">${escapeHtml(procLabel)}</span>` : '')
      + `<span class="skill-choice-mp">MP ${cost === null ? '-' : cost}${short ? '・MP不足' : ''}</span>`
      + `</button>`;
  }).join('');
  skillPanelListEl.querySelectorAll('button[data-skill-choice]').forEach((btn: Element) => {
    btn.addEventListener('click', () => {
      skillPanelSkillOverride = (btn as HTMLElement).dataset.skillChoice === 'second' ? second : null;
      renderSkillPanel();
    });
  });
}

function renderSkillPanel(): void {
  if (!activeFighter) return;
  const skill = skillPanelSkillOverride || getFighterSkillInfo(activeFighter);
  if (!skill) return;
  // 2026/12/11 追加(キャラ強さ調整): まねるは直前の味方とくぎの名前とMPを出す。
  const mimicRec = skill.mimic ? ((battleState as any)?.lastEnemySkill as { skill: SkillDef; enemyName: string } | undefined) : undefined;
  const mpCost = mimicMpCostFor(activeFighter, skill) ?? 0;
  // まねるは一番遅く行動するので、選択時点で記録が無くても選べる
  // (敵がこのターンにとくぎを使えばそれをまねる。MP不足は実行時に不発)。
  const notEnoughMp = skill.mimic ? false : (activeFighter.mp || 0) < mpCost;
  const mimicNote = skill.mimic
    ? (mimicRec ? ` まねる技：${mimicRec.skill.name}（MP${mpCost}）` : '')
    : '';
  // 2026/12/11 追加(キャラ強さ調整): 発酵のめぐみは協力では使えない表示にする。
  // 2026/12/11 修正(夜間点検): 栄養満タン・この戦闘で使用済みのときも、実行時の
  // 不発判定 (executeSupportSkill) とそろえて「つかう」を押せない表示にする。
  const nutritionBlockedReason = !skill.nutritionGain ? ''
    : (typeof window.isCoopBattle === 'function' && window.isCoopBattle()) ? ' ※協力では不可'
    : (battleState && (battleState as any).nutritionSkillUsed) ? ' ※この戦闘では使用済み'
    : (typeof window.getNutritionBufferCount === 'function' && window.getNutritionBufferCount() >= 3) ? ' ※栄養まんたん'
    : '';
  const nutritionBlocked = nutritionBlockedReason !== '';
  const nutritionNote = nutritionBlockedReason;
  if (skillPanelNameEl) skillPanelNameEl.textContent = skill.name;
  const targetLabel = getSkillTargetLabel(skill);
  // 2026/10/08 追加: バフ/デバフ/挑発の「◯ターン」は、使ったラウンドも1ターンに数える仕様
  // (実測: 敵が先に動くと「敵の攻撃力を2ターン下げる」が実際には1回ぶんしか効かない場面がある)。
  // 説明どおりの回数を期待させないよう、ターン数のある技にだけ注記を足す。
  // 足止め(bindTarget)の「1ターン」は「敵の次の行動を1回飛ばす」意味で数え方が違うので対象外。
  // 2026/12/13 修正(夜のバグ確認): かばう・反撃の構えも持続ターンは使った
  // ラウンドも数える (ラウンド終了で減る) ため、同じ注記を出す。
  const countsCastTurn = !skill.bindTarget && !!(skill.buffTurns || skill.debuffTurns || skill.tauntTurns || skill.coverTurns || skill.counterTurns);
  const turnNote = countsCastTurn ? ' ※使用ターン含む' : '';
  // 2026/12/09 修正(実機動画の指摘対応): 「【対象：〇〇】」の途中で折り返さないよう、
  // 対象の部分だけ改行しない span に入れる
  // 2026/12/11 追加(確率表示・ユーザー要望): 確率で効く技は対象の右に
  // 付与確率を短く出す (【40%】【対象ごとに 85%】【必中】等)。
  // 説明文の確率の記述はそのまま残し、こちらは一目で分かる要約にする。
  const isUltimateSkill = !skillPanelSkillOverride && !!(activeFighter.typeRef && activeFighter.typeRef.bodySlam);
  const procLabel = getSkillPanelProcLabel(activeFighter, skill, isUltimateSkill);
  const procTag = procLabel ? `<span class="skill-proc-tag">${escapeHtml(procLabel)}</span>` : '';
  // 2026/12/15 修正(夜間バグ探し第2周): 協力では必殺の追加効果(デバフ・
  // こんらん・おこり・追撃・吸収・自己バフ等)が付かない。説明文だけ通常戦闘の
  // ままだったため、追加効果のある必殺には注記を出す。
  const ultTypeRef: any = activeFighter.typeRef || {};
  const coopUltNote = ((activeFighter as any).isCoopFighter && isUltimateSkill
    && (ultTypeRef.ultimateEffect || ultTypeRef.ultimateConfuseChance || ultTypeRef.ultimateAngerChance))
    ? ' ※協力では追加効果なし' : '';
  if (skillPanelDescEl) skillPanelDescEl.innerHTML = `${escapeHtml(skill.desc || '')}${escapeHtml(mimicNote)}${escapeHtml(nutritionNote)}${escapeHtml(coopUltNote)}${escapeHtml(turnNote)}<span class="skill-target-tag">【対象：${escapeHtml(targetLabel)}】</span>${procTag}`;
  if (skillPanelMpEl) skillPanelMpEl.textContent = skill.mimic && !mimicRec
    ? `ひつようMP: - （のこりMP: ${Math.floor(activeFighter.mp || 0)}）`
    : `ひつようMP: ${mpCost} （のこりMP: ${Math.floor(activeFighter.mp || 0)}）`;
  if (btnSkillUse) {
    btnSkillUse.disabled = notEnoughMp || nutritionBlocked;
    btnSkillUse.textContent = notEnoughMp ? `MP不足（あと${Math.max(0, mpCost - Math.floor(activeFighter.mp || 0))}）`
      : nutritionBlocked ? nutritionBlockedReason.replace(/^ ※/, '') + 'で つかえない' : 'つかう';
  }
  if (typeof skillPanel !== 'undefined' && skillPanel) skillPanel.classList.toggle('has-choices', !!skillPanelListEl && skillPanelListEl.style.display !== 'none' && skillPanelListEl.innerHTML !== '');
  // 2026/12/04 追加: 技が2つある仲間では、パネル上部の選択リストもあわせて描き直す
  renderSkillChoiceList();
  if (typeof skillPanel !== 'undefined' && skillPanel) skillPanel.classList.toggle('has-choices', !!skillPanelListEl && skillPanelListEl.style.display !== 'none' && skillPanelListEl.innerHTML !== '');
}

if (btnSkill) {
  btnSkill.addEventListener('click', () => {
    if (!battleState || btnSkill.disabled || !activeFighter) return;
    const unlockLv = typeof window.SKILL_UNLOCK_LEVEL === 'number' ? window.SKILL_UNLOCK_LEVEL : 10;
    if ((activeFighter.level || 1) < unlockLv) return;
    // 2026/10/08 追加: 最初の戦闘の実習(こうげき→とくぎ→アイテム→ぼうぎょ)の「とくぎ」ステップを進める
    const inBattlePractice = typeof battleTutorialPracticeActive !== 'undefined' && battleTutorialPracticeActive;
    if (typeof window.advanceBattleTutorialStep === 'function') {
      window.advanceBattleTutorialStep('#btn-skill');
    }
    // 2026/08/18 追加: とくぎを初めて押した瞬間に一言だけ教える(2026/10/08: Lv.1から使える設計)
    // 実習中は実習のヒントと重複するので、トーストは出さずに「見た」ことだけ記録する
    if (typeof window.storyFlags !== 'undefined' && !window.storyFlags.seenTakeoAdviceSkill
        && typeof window.STORY !== 'undefined' && window.STORY.takeoAdviceSkillToast) {
      window.storyFlags.seenTakeoAdviceSkill = true;
      if (typeof window.saveGame === 'function') window.saveGame(false);
      if (!inBattlePractice && typeof window.showToast === 'function') window.showToast(window.STORY.takeoAdviceSkillToast);
    }
    const showing = skillPanel && skillPanel.style.display === 'flex';
    if (showing) {
      if (skillPanel) skillPanel.style.display = 'none';
    } else {
      if (itemPanel) itemPanel.style.display = 'none'; // アイテムパネルが開いていたら閉じておく
      skillPanelSkillOverride = null; // 2026/12/03 追加(da): 「とくぎ！」は必殺技に戻す
      renderSkillPanel();
      if (skillPanel) skillPanel.style.display = 'flex';
    }
  });
}

// 2026/12/04 削除: 第2のとくぎボタン(btn-skill2)のハンドラは廃止した。
// 属性とくぎは とくぎパネル内の選択リスト(renderSkillChoiceList)で選び、
// 実行は下の「つかう」(btnSkillUse)が skillPanelSkillOverride 経由で従来どおり行う。

if (btnSkillUse) {
  btnSkillUse.addEventListener('click', () => {
    if (!battleState || !activeFighter || btnSkillUse.disabled) return;
    // 2026/12/25修正(周BU): とくぎパネルが開いている間だけ確定できる。
    // 二重押し・残留ボタンのEnter連打で、次のキャラのとくぎまで
    // 勝手に確定していた(周BO道具確定の同系統)。
    if (skillPanel && skillPanel.style.display !== 'flex') return;
    const fighter = activeFighter;
    const skill = skillPanelSkillOverride || getFighterSkillInfo(fighter);
    if (!skill) return;
    // 2026/12/11 追加(キャラ強さ調整): まねるは直前の味方とくぎのMPと対象仕様で判定する。
    // まねるは一番遅く行動し、敵のターンの技をまねる。選択時点では
    // 記録が無くても積める(実行時に記録が無ければ不発・MP消費なし)。
    const mimicRec = skill.mimic ? ((battleState as any)?.lastEnemySkill as { skill: SkillDef; enemyName: string } | undefined) : undefined;
    const effectiveSkill: SkillDef | null = skill.mimic ? (mimicRec ? mimicRec.skill : skill) : skill;
    const mpCost = skill.mimic ? 0 : ((effectiveSkill && effectiveSkill.mpCost) || 0);
    if ((fighter.mp || 0) < mpCost) {
      log(`<span style="color:var(--red);">MPが たりない！ （のこり${Math.floor(fighter.mp || 0)}/ひつよう${mpCost}）</span>`);
      return;
    }
    const override = skillPanelSkillOverride;
    if (skillPanel) skillPanel.style.display = 'none';
    if (!skill.mimic && effectiveSkill.target === 'single' && effectiveSkill.targetKind) {
      // 対象選択へ進むときは上書きを残しておく(「もどる」で同じ技のパネルに戻るため)。
      // まねるのときは候補の絞り込みだけまねた技で行い、実行はまねる技のまま渡す。
      openSkillTargetSelect(fighter, effectiveSkill, override || undefined);
      return;
    }
    skillPanelSkillOverride = null;
    // 2026/12/07 仕様変更: 敵対象のとくぎは、選んだ時点でロックしていた敵に固定する
    const lockedTarget = snapshotCommandTarget();
    queueAction(fighter, () => executeSkillAttack(fighter, null, override || undefined, lockedTarget), {
      coopIntent: coopIntentFor('skill', coopTargetRefForEnemy(lockedTarget)),
      actLast: !!skill.mimic,
    });
  });
}

if (btnSkillClose) {
  btnSkillClose.addEventListener('click', () => {
    skillPanelSkillOverride = null;
    if (skillPanel) skillPanel.style.display = 'none';
  });
}

function openSkillTargetSelect(fighter: Fighter, skill: SkillDef, skillOverride?: SkillDef | null): void {
  if (!battleState || !fighter) return;
  const candidates: Fighter[] = (typeof window.getAllFighters === 'function')
    ? window.getAllFighters().filter((f: Fighter) => skill.targetKind === 'fainted' ? f.hp <= 0 : (f.hp > 0 && !(f as any).coconutTaken)) : [];
  if (!candidates.length) {
    if (typeof window.showToast === 'function') {
      window.showToast(skill.targetKind === 'fainted' ? '復活できる みかたがいないよ' : '回復できる みかたがいないよ');
    }
    return;
  }
  if (itemPanel) itemPanel.style.display = 'flex';
  const itemPanelTitleEl = document.getElementById('item-panel-title');
  if (itemPanelTitleEl) {
    itemPanelTitleEl.textContent = skill.targetKind === 'fainted'
      ? 'だれを ふっかつさせる？' : 'だれを たすける？';
  }
  if (itemPanelList) {
    itemPanelList.innerHTML = candidates.map((target: Fighter, i: number) => {
      const pct = Math.max(0, Math.round((target.hp / target.maxHp) * 100));
      const iconUrl = (typeof window.getFighterIconUrl === 'function') ? window.getFighterIconUrl(target) : '';
      return `<div class="item-row item-target-row">
        <img class="item-target-icon" src="${iconUrl}" alt="${escapeHtml(target.name)}">
        <span class="item-target-name">${escapeHtml(target.name)}<br><span class="item-target-hp">HP ${Math.max(0, Math.ceil(target.hp))}/${target.maxHp} (${pct}%)</span></span>
        <button class="btn" data-skill-target="${i}">えらぶ</button>
      </div>`;
    }).join('') + '<button class="btn" id="btn-skill-target-back">もどる</button>';
    itemPanelList.querySelectorAll('button[data-skill-target]').forEach((btn: Element) => {
      btn.addEventListener('click', () => {
        // 2026/12/25修正(周BU): 対象選択パネルが開いていて、選ぶ番の
        // キャラがそのままのときだけ確定できる。二重押しで同じキャラの
        // 行動が2件積まれ、次のキャラの番を飛ばしていた(周BO同系統)。
        if (itemPanel && itemPanel.style.display !== 'flex') return;
        if (!battleState || activeFighter !== fighter) return;
        if (itemPanel) itemPanel.style.display = 'none';
        skillPanelSkillOverride = null;
        const chosen = candidates[Number((btn as HTMLElement).dataset.skillTarget)];
        queueAction(fighter, () => executeSkillAttack(fighter, chosen, skillOverride || undefined), {
          // 2026/12/08 追加(協力戦闘統合): 味方対象は ally番号 でホストへ渡す
          coopIntent: coopIntentFor('skill', `ally${(chosen as any)?.coopIndex ?? 0}`),
        });
      });
    });
  }
  const back = document.getElementById('btn-skill-target-back');
  if (back) back.addEventListener('click', () => {
    if (itemPanel) itemPanel.style.display = 'none';
    renderSkillPanel();
    if (skillPanel) skillPanel.style.display = 'flex';
  });
}

/** 攻撃以外の役割技を実行する。攻撃対象を必要としないため、敵がいない状態でも使える。 */
async function executeSupportSkill(fighter: Fighter, skill: SkillDef, selectedTarget: Fighter | null = null, lockedTarget: BattleEnemy | null = null): Promise<void> {
  const preImpairment = (typeof window.checkFreshnessImpairment === 'function') ? window.checkFreshnessImpairment(fighter) : null;
  if (preImpairment && (preImpairment.failed || preImpairment.missed)) {
    if (typeof window.showAllyModel === 'function') window.showAllyModel(fighter, true);
    log(`<span style="color:var(--dark);">${escapeHtml(fighter.name)} は ${preImpairment.reasonText}</span>`);
    await wait(500);
    return;
  }
  if (preImpairment && preImpairment.flavorText) log(`<span style="color:#a08a3a;">${escapeHtml(fighter.name)} は ${preImpairment.flavorText}</span>`);

  // 2026/12/10 修正(回復技のMP無駄): 実行時点で対象が無効ならMPを消費しない。
  // 対象の有効判定は演出の前に行う(行動は順番に実行されるため、演出中に状態は変わらない)。
  // 別の味方への自動振り替えはしない(PvPの「味方対象は流れない」規則とそろえる)。
  const allies: Fighter[] = (typeof window.getAllFighters === 'function') ? window.getAllFighters() : [];
  const living = allies.filter(f => f.hp > 0 && !(f as any).coconutTaken);
  const selectedAllies = skill.target === 'single' && selectedTarget && !(selectedTarget as any).coconutTaken ? [selectedTarget] : (skill.target === 'single' ? [] : living);
  const debuffEnemy = (typeof resolveCommandTarget === 'function' ? resolveCommandTarget(lockedTarget) : ((typeof window.currentEnemy === 'function') ? window.currentEnemy() : null));
  const hasHealEffect = !!skill.healPct;
  const hasReviveEffect = !!skill.revivePct;
  const hasBuffEffect = !!(skill.atkBuffMult || skill.critBuffPct || skill.defBuffMult || skill.spdBuffMult || skill.cleanse || skill.mpRestore || skill.coverTurns || skill.counterTurns);
  const hasDebuffEffect = !!(skill.bindTarget || skill.atkDebuffMult || skill.defDebuffMult || skill.spdDebuffMult || skill.confuseChance || skill.angerChance || skill.glareChance || skill.poisonChance || skill.burnChance);
  const hasTauntEffect = !!skill.tauntTurns;
  // 2026/12/11 追加(キャラ強さ調整): 発酵のめぐみは栄養が満ちている・この戦闘で
  // すでに使った場合は不発 (MP消費なし)。協力では使えない表示にする。
  const hasNutritionEffect = !!skill.nutritionGain;
  let nutritionInvalidLog: string | null = null;
  if (hasNutritionEffect) {
    if (typeof window.isCoopBattle === 'function' && window.isCoopBattle()) nutritionInvalidLog = '協力では つかえない！';
    else if (battleState && (battleState as any).nutritionSkillUsed) nutritionInvalidLog = 'この戦闘では もう つかえない！';
    else if (typeof window.getNutritionBufferCount === 'function' && window.getNutritionBufferCount() >= 3) nutritionInvalidLog = '栄養は もう まんたんだ！';
  }
  let supportHasValidTarget = false;
  if (hasHealEffect && selectedAllies.some(f => f.hp > 0)) supportHasValidTarget = true;
  if (hasReviveEffect) {
    const faintedNow = (selectedTarget ? [selectedTarget] : allies.filter(f => f.hp <= 0)).filter(f => f.hp <= 0);
    if (faintedNow.length > 0) supportHasValidTarget = true;
  }
  if (hasBuffEffect && selectedAllies.some(f => f.hp > 0)) supportHasValidTarget = true;
  if (hasTauntEffect) supportHasValidTarget = true;
  if (hasDebuffEffect && debuffEnemy && debuffEnemy.hp > 0) supportHasValidTarget = true;
  if (hasNutritionEffect && !nutritionInvalidLog) supportHasValidTarget = true;
  if (hasNutritionEffect && nutritionInvalidLog) supportHasValidTarget = false;
  if (!hasHealEffect && !hasReviveEffect && !hasBuffEffect && !hasDebuffEffect && !hasTauntEffect && !hasNutritionEffect) supportHasValidTarget = true;
  let supportInvalidLog: string | null = null;
  if (!supportHasValidTarget && hasNutritionEffect && nutritionInvalidLog) supportInvalidLog = nutritionInvalidLog;
  else if (!supportHasValidTarget) {
    if (hasReviveEffect) supportInvalidLog = 'たおれている みかたは いなかった。';
    else if (hasHealEffect && selectedTarget) supportInvalidLog = `<b>${escapeHtml(selectedTarget.name)}</b>は たおれていて かいふくできなかった！`;
    else if (hasHealEffect) supportInvalidLog = '回復できる みかたが いなかった。';
    else if (hasBuffEffect && selectedTarget) supportInvalidLog = `<b>${escapeHtml(selectedTarget.name)}</b>は たおれていて こうかは なかった！`;
    else if (hasDebuffEffect) supportInvalidLog = 'てきが いなかった！';
    else supportInvalidLog = 'たいしょうが いなかった。';
  }
  const model = findModelFor(fighter);
  const effectElement: ElementKey = skill.effectElement || fighter.element || 'nature';
  if (typeof window.showAllyModel === 'function') window.showAllyModel(fighter, true);
  if (typeof window.setBattleCameraMode === 'function') window.setBattleCameraMode('action');
  battleCameraActionLocked = true;
  if (typeof window.focusCameraOnSkill === 'function') window.focusCameraOnSkill(fighter);
  // 2026/11/11 追加: 回復・補助のとくぎも、1カット目は本人の顔のアップ(集中線や衝撃は出さない)
  const supportCineInfo = { name: fighter.name, motion: 'normal', element: effectElement };
  if (typeof window.cineCut === 'function') window.cineCut('face', { ...supportCineInfo, caster: model, dur: 520 });
  // 2026/09/11 修正(バグ): triggerSkillCutIn(顔アイコン付きの「必殺技カットイン」)は本来
  // 必殺技専用の演出(仲間の必殺技はbig=trueで呼ばれている)だが、通常わざのここでも
  // 誤って一緒に呼んでいたため、技名バナー(showSkillBanner)とカットインが同時に出て
  // 名前表示が二重に見えてしまっていた。通常わざはバナーだけに戻す。
  if (typeof window.showSkillBanner === 'function') window.showSkillBanner(skill.name, effectElement);
  logAction(fighter.name, skill.name); // 2026/10/08 追加: 戦闘ログ(テキスト)
  if (typeof window.spawnSkillChargeEffect === 'function') window.spawnSkillChargeEffect(model, effectElement);
  if (fighter.isSweetPotatoAlly) {
    // 湯気と甘い粒は専用モーションの発動の山で出す(triggerSupportSkillMotion側)
    if (typeof SFX !== 'undefined' && typeof (SFX as any).sweetPotatoHappy === 'function') (SFX as any).sweetPotatoHappy();
    if (typeof window.showToast === 'function') window.showToast('桜餅の声援が みんなの背中を押した！');
  }
  await wait(500); // 補助技も本人の表情と技名を確認できる間を取る
  if (!battleState) { battleActionVariant = 'default'; battleCameraActionLocked = false; return; }
  if (!supportHasValidTarget) {
    // 対象が無効: MPは消費せず、理由が分かるログを出して終わる
    if (supportInvalidLog) log(supportInvalidLog);
    battleActionVariant = 'default';
    battleCameraActionLocked = false;
    return;
  }
  fighter.mp = Math.max(0, (fighter.mp || 0) - (skill.mpCost || 0));
  updateAllyHpList();
  recordAllySkillForMimic(fighter, skill);
  // 2026/12/16 変更(ユーザー要望「バフ・デバフ系をもっと時間を作って」):
  // 構え(0〜42%)の間は効果を付けず、山である42%地点で効果・数字・ログ・
  // 輪・受け側反応をまとめて出し、残り58%+短い余韻で広がりを見せる。
  // 待ちは戦闘仮想時計基準(速度・ヒットストップ・縦持ち・非表示に追随)。
  // 数値・効果量・持続ターン・成功率は不変。桜餅は専用1950ms。
  const sakuraBuffMs = (typeof (window as any).SAKURAMOCHI_BUFF_MOTION?.durationMs === 'number')
    ? (window as any).SAKURAMOCHI_BUFF_MOTION.durationMs : 1950;
  const supportTiming = (typeof (window as any).supportEffectTiming === 'function')
    ? (window as any).supportEffectTiming(skill.role, fighter.isSweetPotatoAlly ? sakuraBuffMs : undefined)
    : { durationMs: fighter.isSweetPotatoAlly ? sakuraBuffMs : 1750, effectDelayMs: 735, ringMs: 1135, remainderMs: 1135, afterglowMs: 120 };
  const supportMotionMs = supportTiming.durationMs;
  const supportMotionStartAt = (typeof window.battleNow === 'function') ? window.battleNow() : 0;
  if (typeof window.triggerSupportSkillMotion === 'function') window.triggerSupportSkillMotion(model, skill.role, skill.name);
  if (typeof window.setSkillCameraStyle === 'function') {
    window.setSkillCameraStyle(skill.role === 'heal' ? 'wide' : skill.role === 'revive' ? 'medium' : skill.role === 'debuff' ? 'low' : 'close');
  }
  if (typeof window.triggerSkillCameraBeat === 'function') window.triggerSkillCameraBeat(skill.role === 'revive' ? 0.12 : 0.16);

  // 2カット目 = 効果を受ける味方を正面から映す(顔と回復の数字が見える)。相手の敵を弱らせる技(debuff)は対象外
  if (typeof window.cineCut === 'function' && skill.role !== 'debuff') {
    const supportMeshes = (skill.revivePct ? allies.filter(f => f.hp <= 0 || f === fighter) : selectedAllies).map(f => findModelFor(f)).filter(Boolean);
    window.cineCut('row', { ...supportCineInfo, targets: supportMeshes.length ? supportMeshes : [model], soft: true, dur: supportMotionMs });
  }
  // 構えの山(42%地点)まで待ってから効果を発生させる
  if (typeof (window as any).waitBattleVirtualMs === 'function') {
    await (window as any).waitBattleVirtualMs(supportTiming.effectDelayMs, supportMotionStartAt);
  } else {
    await wait(supportTiming.effectDelayMs / 1.15);
  }
  if (!battleState) { battleActionVariant = 'default'; battleCameraActionLocked = false; return; }
  if (typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect(model, effectElement, skill.role, fighter.isSweetPotatoAlly ? { sparkles: false, durationMs: supportTiming.ringMs } : { durationMs: supportTiming.ringMs });
  // 2026/12/15 修正(残り点検): 復活+回復(シュークリームレスキュー)の healPct は
  // 復活後の追加回復で、ここで先に走ると対象が倒れているため
  // 「回復できる みかたが いなかった。」と誤って出ていた。復活分岐に任せる。
  if (skill.healPct && !skill.revivePct) {
    // 2026/12/03 修正(小バグB6): 回復とくぎは生きている味方にだけ使う。
    // 以前は単体回復の対象が戦闘不能でも hp 0 < maxHp のため回復してしまい、
    // 蘇生とくぎでもないのに蘇生していた。対象がいなければ何もしない。
    const healTargets = selectedAllies.filter(f => f.hp > 0);
    let healed = 0;
    healTargets.forEach(f => {
      // 2026/12/06 追加(宝箱見直し Phase 3): ベリーのティアラ (いちごタルト姫の専用装備) で回復量アップ
      const sigHealMult = (typeof getSignatureHealMult === 'function') ? getSignatureHealMult(fighter) : 1;
      const amount = Math.max(1, Math.round(f.maxHp * (skill.healPct || 0) * sigHealMult));
      const hpBefore = f.hp;
      if (f.hp < f.maxHp) {
        f.hp = Math.min(f.maxHp, f.hp + amount);
        healed++;
        const mesh = findModelFor(f);
        showAllyHealPopup(f.hp - hpBefore, mesh, healTargets.length > 1 ? f.name : '');
        if (mesh && typeof window.spawnHealEffect === 'function') {
          window.spawnHealEffect(mesh, { color: 0x5be0ff });
          // 2026/12/03(第14弾 di): 回復を受ける側も跳ねる
          if (typeof window.triggerSupportTargetReaction === 'function') window.triggerSupportTargetReaction(mesh, 'heal');
        }
      }
      // 2026/10/08 修正: 単体への回復でも「みかた全員」と出ていたので、対象とかいふく量を出す
      if (healTargets.length === 1) {
        if (f.hp > hpBefore) logHeal(f.name, f.hp - hpBefore);
        else log(`<b>${escapeHtml(f.name)}</b> の HPは まんたんだ！`);
      }
    });
    if (healTargets.length === 0) log('回復できる みかたが いなかった。');
    else if (healTargets.length !== 1) log(healed ? 'みかた全員の HPが かいふくした！' : 'みかた全員の HPは まんたんだ！');
    // 2026/12/02 追加(音): 回復とくぎは今まで無音だった。回復したときだけ回復音を鳴らす。
    if (healed > 0 && typeof window.SFX !== 'undefined' && typeof window.SFX.heal === 'function') window.SFX.heal();
  }
  if (skill.revivePct) {
    // 2026/12/03 修正(バグ修正の弾・B5): 実行時に hp <= 0 かどうかをもう一度チェックする。
    // 選んだ対象(selectedTarget)が別の蘇生で先に生き返っていると、max(1, maxHp×revivePct)で
    // 上書きしてHPが下がってしまう(蘇生なのに減る)。倒れている味方がいなければ何もしない。
    const fainted = (selectedTarget ? [selectedTarget] : allies.filter(f => f.hp <= 0)).filter(f => f.hp <= 0);
    const revived = skill.reviveAll ? fainted : fainted.slice(0, 1);
    revived.forEach(f => {
      // 2026/12/15 修正(夜間バグ探し第2周): ため中に倒れたらためは消滅し、
      // 同ラウンドに復活しても戻らない(死亡経路の漏れへの安全策も兼ねる)
      f.chargingSkill = null; f.chargeTargetRef = null;
      f.hp = Math.max(1, Math.round(f.maxHp * (skill.revivePct || 0)));
      const mesh = findModelFor(f);
      showAllyHealPopup(f.hp, mesh, revived.length > 1 ? f.name : '');
      if (mesh && typeof window.triggerReviveVisual === 'function') window.triggerReviveVisual(mesh);
      // 2026/12/03(第14弾 di): 復活する側も跳ねる
      if (mesh && typeof window.triggerSupportTargetReaction === 'function') window.triggerSupportTargetReaction(mesh, 'revive');
      log(`<span style="color:var(--gold); font-weight:bold;">${escapeHtml(f.name)} が ふっかつした！</span>`);
    });
    if (!revived.length) log('たおれている みかたは いなかった。');
    // 2026/12/11 追加(キャラ強さ調整): 復活+回復の技 (シュークリームレスキュー) は
    // 生きている味方の中でいちばん傷ついた1人を healPct ぶん回復する。
    if (revived.length > 0 && skill.healPct) {
      const livingNow = allies.filter(f => f.hp > 0 && !(f as any).coconutTaken);
      const healOne = livingNow.slice().sort((a, b) => (a.hp / a.maxHp) - (b.hp / b.maxHp))[0];
      if (healOne && healOne.hp < healOne.maxHp) {
        const amount = Math.max(1, Math.round(healOne.maxHp * (skill.healPct || 0)));
        const before = healOne.hp;
        healOne.hp = Math.min(healOne.maxHp, healOne.hp + amount);
        const mesh = findModelFor(healOne);
        showAllyHealPopup(healOne.hp - before, mesh);
        if (mesh && typeof window.spawnHealEffect === 'function') window.spawnHealEffect(mesh, { color: 0x5be0ff });
        // loop26: 復活+回復の追加回復だけ受け側反応が無かった(通常回復・
        // アリーナの復活+回復は反応が出る。復活した本人への追加回復では
        // 直前の復活反応と重なるため、反応側のoverlay置き換えに任せる)。
        if (mesh && typeof window.triggerSupportTargetReaction === 'function') window.triggerSupportTargetReaction(mesh, 'heal');
        logHeal(healOne.name, healOne.hp - before);
      }
    }
  }
  // 2026/12/11 追加(キャラ強さ調整): 状態異常・デバフの解除 (cleanse)。
  // 攻撃ダウン・足止め・こんらん・おこり・継続ダメージと、ぼうぎょ/すばやさの
  // 下がった状態をもとに戻す (上がった状態のバフは消さない)。
  if (skill.cleanse) {
    const cleanseTargets = (skill.cleanse === 'all' ? living : selectedAllies).filter(f => f.hp > 0);
    let cleansed = 0;
    cleanseTargets.forEach(f => {
      let changed = false;
      if ((f.atkDebuffTurns || 0) > 0) { f.atkDebuffTurns = 0; f.atkDebuffMult = 1; changed = true; }
      if (f.bound) { f.bound = false; f.boundTurns = 0; (f as any).boundSticky = false; changed = true; } // 周AU: ねばりも消す(アリーナ敵cleanseとそろえる)
      if ((f.confuseTurns || 0) > 0) { f.confuseTurns = 0; changed = true; }
      if ((f.angerTurns || 0) > 0) { f.angerTurns = 0; f.angerAtkMult = 1.3; changed = true; }
      if ((f.dotTurns || 0) > 0) { f.dotTurns = 0; f.dotPctPerTurn = 0; f.dotLabel = undefined; f.dotColorVar = undefined; changed = true; }
      if ((f.defBuffTurns || 0) > 0 && (f.defBuffMult ?? 1) > 1) { f.defBuffTurns = 0; f.defBuffMult = 1; changed = true; }
      if ((f.spdBuffTurns || 0) > 0 && (f.spdBuffMult ?? 1) < 1) { f.spdBuffTurns = 0; f.spdBuffMult = 1; changed = true; }
      if (changed) {
        cleansed++;
        const mesh = findModelFor(f);
        if (mesh && typeof window.spawnHealEffect === 'function') window.spawnHealEffect(mesh, { color: 0xa8f0c8 });
        // loop26: 浄化を受けた側の反応が無かった(対戦のcleanse再生は反応が
        // 出る。術者本人は支援モーション中のガードで重ならない)。
        if (mesh && typeof window.triggerSupportTargetReaction === 'function') window.triggerSupportTargetReaction(mesh, 'buff');
      }
    });
    if (cleansed > 0) log(skill.cleanse === 'all' ? 'みかた全員の からだの へんかが もとにもどった！' : 'からだの へんかが もとにもどった！');
    // loop29: 解けるものが無いと宣言だけで無言だった(回復満タンの表示と同じく結果を伝える)
    else log('からだの へんかは なかった！');
  }
  // 2026/12/11 追加(キャラ強さ調整): MP回復 (さけにぎり坊や・杏仁豆腐の精)。
  if (skill.mpRestore) {
    const mpTargets = (skill.target === 'single' ? selectedAllies : living).filter(f => f.hp > 0);
    let restored = 0;
    mpTargets.forEach(f => {
      const before = f.mp || 0;
      f.mp = Math.min(f.maxMp || 0, before + (skill.mpRestore || 0));
      if (f.mp > before) {
        restored++;
        const mpMesh = findModelFor(f);
        showAllyMpPopup(f.mp - before, mpMesh);
        // loop30: MP回復だけ受け側反応が無かった(協力・対戦再生・MPくすりは反応あり)
        if (mpMesh && mpMesh !== model && typeof window.triggerSupportTargetReaction === 'function') window.triggerSupportTargetReaction(mpMesh, 'buff');
      }
    });
    if (restored > 0) log(mpTargets.length === 1 ? `${escapeHtml(mpTargets[0]!.name)} の MPが かいふくした！` : 'みかた全員の MPが かいふくした！');
    // loop29: 全員MP満タンだと宣言だけで無言だった
    else if (mpTargets.length > 0) log(mpTargets.length === 1 ? `${escapeHtml(mpTargets[0]!.name)} の MPは まんたんだ！` : 'みかた全員の MPは まんたんだ！');
  }
  // 2026/12/11 追加(キャラ強さ調整): 発酵のめぐみ (栄養+1・1戦闘1回まで)。
  if (skill.nutritionGain) {
    if (battleState) (battleState as any).nutritionSkillUsed = true;
    if (typeof window.gainNutritionFromSkill === 'function') {
      window.gainNutritionFromSkill(skill.nutritionGain);
    }
    log(`<span style="color:var(--gold); font-weight:bold;">発酵のめぐみで 栄養が ふえた！</span>`);
  }
  // 2026/10/08 修正(説明と実際の食い違い): 以下のバフ4種は、回復と違って選んだ味方(selectedAllies)ではなく
  // 「生きている味方全員(living)」に付けていた。そのため「選んだ みかた1人を 2ターン守る」(抹茶ロール)や
  // 「選んだ みかた1人を 2ターン速くする」(はなみ団子三兄弟)が、実際は全員に効いていた
  // (全とくぎを実戦で撃って検出)。target:'single'のとくぎは選んだ1人だけに付ける。
  const buffWho: string | null = (skill.target === 'single' && selectedAllies.length === 1 && selectedAllies[0]) ? selectedAllies[0].name : null;
  // 2026/12/10 修正: バフは生きている味方にだけ付ける(倒れた味方へ付けても意味がないため)
  const buffTargets = selectedAllies.filter(f => f.hp > 0);
  if (skill.atkBuffMult) {
    buffTargets.forEach(f => {
      // 2026/12/02 追加(技ログ): バフの上書き(前の倍率→新しい倍率)を数える。OFFなら何もしない。
      const mergedAtkBuff = (typeof mergeBuffMultState === 'function') ? mergeBuffMultState(f.atkBuffMult, f.atkBuffTurns, skill.atkBuffMult, skill.buffTurns || 3, 'higher') : { mult: skill.atkBuffMult, turns: skill.buffTurns || 3 };
      if (typeof window !== 'undefined' && typeof window.skillLogBuffApplied === 'function') window.skillLogBuffApplied(f.name, skill.name, 'atk', f.atkBuffMult, mergedAtkBuff.mult, mergedAtkBuff.turns);
      f.atkBuffMult = mergedAtkBuff.mult;
      f.atkBuffTurns = mergedAtkBuff.turns;
      if (fighter.isSweetPotatoAlly) f.sakuramochiBuffTurns = Math.max(f.sakuramochiBuffTurns || 0, mergedAtkBuff.turns);
      const fMesh = findModelFor(f);
      if (fMesh && fMesh !== model && typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect(fMesh, effectElement, 'buff', fighter.isSweetPotatoAlly ? { sparkles: false, durationMs: supportTiming.ringMs } : { durationMs: supportTiming.ringMs });
      // 2026/12/03(第14弾 di): バフを受ける側も跳ねる
      if (fMesh && fMesh !== model && typeof window.triggerSupportTargetReaction === 'function') window.triggerSupportTargetReaction(fMesh, 'buff');
    });
    if (buffTargets.length > 0) log(`<span style="color:var(--red);">${buffWho ? `${buffWho} の` : 'みかた全員の'} こうげきりょくが 上がった！</span>`);
  }
  if (skill.critBuffPct) {
    buffTargets.forEach(f => {
      // 2026/12/02 追加(技ログ): バフの上書き(前の倍率→新しい倍率)を数える。OFFなら何もしない。
      const mergedCritBuff = (typeof mergeBuffMultState === 'function') ? mergeBuffMultState(f.critBuffPct, f.critBuffTurns, skill.critBuffPct, skill.buffTurns || 3, 'higher') : { mult: skill.critBuffPct, turns: skill.buffTurns || 3 };
      if (typeof window !== 'undefined' && typeof window.skillLogBuffApplied === 'function') window.skillLogBuffApplied(f.name, skill.name, 'crit', f.critBuffPct, mergedCritBuff.mult, mergedCritBuff.turns);
      f.critBuffPct = mergedCritBuff.mult;
      f.critBuffTurns = mergedCritBuff.turns;
      if (fighter.isSweetPotatoAlly) f.sakuramochiBuffTurns = Math.max(f.sakuramochiBuffTurns || 0, mergedCritBuff.turns);
      const fMesh = findModelFor(f);
      if (fMesh && fMesh !== model && typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect(fMesh, effectElement, 'buff', fighter.isSweetPotatoAlly ? { sparkles: false, durationMs: supportTiming.ringMs } : { durationMs: supportTiming.ringMs });
      // 2026/12/03(第14弾 di): バフを受ける側も跳ねる
      if (fMesh && fMesh !== model && typeof window.triggerSupportTargetReaction === 'function') window.triggerSupportTargetReaction(fMesh, 'buff');
    });
    if (buffTargets.length > 0) log(`<span style="color:var(--gold);">${buffWho ? `${buffWho} の` : 'みかた全員の'} 会心率が 上がった！</span>`);
  }
  if (skill.defBuffMult) {
    buffTargets.forEach(f => {
      // 2026/12/02 追加(技ログ): バフの上書き(前の倍率→新しい倍率)を数える。OFFなら何もしない。
      const mergedDefBuff = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(f.defBuffMult, f.defBuffTurns, skill.defBuffMult, skill.buffTurns || 3) : { mult: skill.defBuffMult, turns: skill.buffTurns || 3 };
      if (typeof window !== 'undefined' && typeof window.skillLogBuffApplied === 'function') window.skillLogBuffApplied(f.name, skill.name, 'def', f.defBuffMult, mergedDefBuff.mult, mergedDefBuff.turns);
      f.defBuffMult = mergedDefBuff.mult;
      f.defBuffTurns = mergedDefBuff.turns;
      const fMesh = findModelFor(f);
      if (fMesh && fMesh !== model && typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect(fMesh, effectElement, 'buff', fighter.isSweetPotatoAlly ? { sparkles: false, durationMs: supportTiming.ringMs } : { durationMs: supportTiming.ringMs });
      // 2026/12/03(第14弾 di): バフを受ける側も跳ねる
      if (fMesh && fMesh !== model && typeof window.triggerSupportTargetReaction === 'function') window.triggerSupportTargetReaction(fMesh, 'buff');
    });
    if (buffTargets.length > 0) log(`<span style="color:var(--blue);">${buffWho ?? 'みかた全員'} が かたくなった！</span>`);
  }
  if (skill.spdBuffMult) {
    buffTargets.forEach(f => {
      // 2026/12/02 追加(技ログ): バフの上書き(前の倍率→新しい倍率)を数える。OFFなら何もしない。
      const mergedSpdBuff = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(f.spdBuffMult, f.spdBuffTurns, skill.spdBuffMult, skill.buffTurns || 3) : { mult: skill.spdBuffMult, turns: skill.buffTurns || 3 };
      if (typeof window !== 'undefined' && typeof window.skillLogBuffApplied === 'function') window.skillLogBuffApplied(f.name, skill.name, 'spd', f.spdBuffMult, mergedSpdBuff.mult, mergedSpdBuff.turns);
      f.spdBuffMult = mergedSpdBuff.mult;
      f.spdBuffTurns = mergedSpdBuff.turns;
      const fMesh = findModelFor(f);
      if (fMesh && fMesh !== model && typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect(fMesh, effectElement, 'buff', fighter.isSweetPotatoAlly ? { sparkles: false, durationMs: supportTiming.ringMs } : { durationMs: supportTiming.ringMs });
      // 2026/12/03(第14弾 di): バフを受ける側も跳ねる
      if (fMesh && fMesh !== model && typeof window.triggerSupportTargetReaction === 'function') window.triggerSupportTargetReaction(fMesh, 'buff');
    });
    if (buffTargets.length > 0) log(`<span style="color:var(--purple);">${buffWho ?? 'みかた全員'} が すばやくなった！</span>`);
  }
  // 2026/09/13 追加: 挑発(ヘイト獲得)の盾役とくぎ。自分自身に「敵の通常攻撃を
  // 引きつける」状態と、任意で自分専用の被ダメージ軽減を付与する。
  if (skill.tauntTurns) {
    fighter.tauntTurns = skill.tauntTurns;
    if (skill.selfDefBuffMult) {
      // 2026/12/02 追加(技ログ): 挑発の自己防御バフも defBuffMult を上書きする。OFFなら何もしない。
      const mergedSelfDef = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(fighter.defBuffMult, fighter.defBuffTurns, skill.selfDefBuffMult, skill.tauntTurns) : { mult: skill.selfDefBuffMult, turns: Math.max(fighter.defBuffTurns || 0, skill.tauntTurns) };
      if (typeof window !== 'undefined' && typeof window.skillLogBuffApplied === 'function') window.skillLogBuffApplied(fighter.name, skill.name, 'def', fighter.defBuffMult, mergedSelfDef.mult, mergedSelfDef.turns);
      fighter.defBuffMult = mergedSelfDef.mult;
      fighter.defBuffTurns = mergedSelfDef.turns;
    }
    log(`<span style="color:var(--blue);">${escapeHtml(fighter.name)} が てきの こうげきを ひきつけた！</span>`);
  }
  // 2026/12/11 追加(キャラ強さ調整): 反撃の構え (パイナップル鎧武者・カニ衛兵隊長・壱)。
  if (skill.counterTurns) {
    fighter.counterStanceTurns = skill.counterTurns;
    fighter.counterMult = skill.counterMult ?? 0.7;
    log(`<span style="color:var(--gold);">${escapeHtml(fighter.name)} は 反撃の構えを とった！</span>`);
  }
  // 2026/12/11 追加(キャラ強さ調整): かばう (全員型)。同時に有効なのは1人だけで、
  // あとから使った側が優先する。selfDefBuffMult があれば自分の守りも上げる。
  if (skill.coverTurns) {
    allies.forEach(f => { if (f !== fighter) f.coverTurns = 0; });
    fighter.coverTurns = skill.coverTurns;
    fighter.coverMult = skill.coverMult ?? 0.7;
    if (skill.selfDefBuffMult) {
      const mergedCoverDef = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(fighter.defBuffMult, fighter.defBuffTurns, skill.selfDefBuffMult, skill.coverTurns) : { mult: skill.selfDefBuffMult, turns: skill.coverTurns };
      fighter.defBuffMult = mergedCoverDef.mult;
      fighter.defBuffTurns = mergedCoverDef.turns;
    }
    log(`<span style="color:var(--blue); font-weight:bold;">${escapeHtml(fighter.name)} が みんなを かばう構えを とった！</span>`);
  }
  // 2026/12/07 仕様変更: 単体デバフの対象もコマンド選択時の控えで決める(味方対象の補助は対象外)
  // 2026/12/10: 対象の有効判定で使った解決結果をそのまま使う
  // 2026/12/16 修正(判断待ち対応): デバフ技もかばうに集まる形へ統一。
  // 単体はかばう役へ差し替え、全体はかばう役だけに付く(アリーナ敵側・
  // ボス必殺と同じ扱い。挑発中がいればかばうは発動しない)。
  // 2026/12/16 修正(loop6): 敵かばうの解決(ログ・演出つき)はデバフ効果を
  // 持つ技だけ。回復・バフ・挑発・かばう構え等でも「かばった」表示が出ていた。
  const hasEnemyDebuffEffect = !!(skill.bindTarget || skill.atkDebuffMult || skill.defDebuffMult
    || skill.spdDebuffMult || skill.confuseChance || skill.angerChance || skill.glareChance
    || skill.poisonChance || skill.burnChance);
  const enemyCover = (hasEnemyDebuffEffect && debuffEnemy && typeof window.resolveEnemyCoverTarget === 'function')
    ? window.resolveEnemyCoverTarget(debuffEnemy) : null;
  const enemy = (skill.target !== 'all' && enemyCover?.covered) ? enemyCover.target : debuffEnemy;
  const debuffAllTargets = (): BattleEnemy[] => {
    const livingEnemies = (battleState?.enemies || []).filter((e: BattleEnemy) => e.hp > 0);
    if (skill.target !== 'all') return enemy ? [enemy] : [];
    const coverer = livingEnemies.find((e: BattleEnemy) => ((e as any).coverTurns || 0) > 0);
    const taunted = livingEnemies.some((e: BattleEnemy) => ((e as any).tauntTurns || 0) > 0);
    return (coverer && !taunted && livingEnemies.length > 1) ? [coverer] : livingEnemies;
  };
  // 2026/12/06 追加(宝箱見直し Phase 3): 専用装備の上乗せ (あんこの手裏剣=こんらん率、
  // もちもちお守り=デバフ命中率) を反映した技のコピー。以後のデバフ判定はこのコピーで回す
  // (元の skill 定義や表示は変えない)。
  const effSkill: SkillDef = (typeof applySignatureSkillAdjust === 'function') ? applySignatureSkillAdjust(fighter, skill) : skill;
  // 2026/12/02 追加(タスクC): デバフ技の命中判定(hitRate)。単体技は1回の判定で足止めと
  // 攻撃力ダウンがまとめて決まり、全体技は1体ずつ判定する。外れたら何もかからない。
  const debuffHitOnce = (typeof window.rollDebuffHit === 'function') ? window.rollDebuffHit(effSkill) : true;
  // 2026/12/16 修正(第4周): 全体デバフは対象ごとに1回だけ判定し、複数効果と
  // 状態異常で共有する(定義どおり。効果ごとに再抽選すると同時成立率がずれる)
  const debuffHitByTarget = new Map<BattleEnemy, boolean>();
  const debuffHitFor = (target: BattleEnemy): boolean => {
    if (skill.target !== 'all') return debuffHitOnce;
    if (!debuffHitByTarget.has(target)) {
      debuffHitByTarget.set(target, (typeof window.rollDebuffHit === 'function') ? window.rollDebuffHit(effSkill) : true);
    }
    return debuffHitByTarget.get(target)!;
  };
  // 2026/10/08 修正(説明と実際の食い違い): 足止め(bindTarget)の処理は「攻撃」役のとくぎ側にしか無く、
  // 役割が「debuff」の大福おばけ「もちもちバインド」(説明:敵1体を1ターンうごけなくする)は
  // MPを使うだけで何も起きず、たい焼き忍者「あんこ幻惑の術」も攻撃力ダウンだけで足止めが
  // かかっていなかった。ここ(デバフ役)でも足止めをかける。
  // 2026/12/17 修正(夜間点検): 全体デバフの足止めだけ主対象に付いていた。
  // かばう役がいる全体デバフは攻撃/防御/すばやさダウン・状態異常と同じく
  // かばう役だけに付ける(かばう無しの全体技は従来どおり主対象だけ)。
  const debuffBindTargets = debuffAllTargets();
  const bindEnemy = (skill.target === 'all' && debuffBindTargets.length === 1
    && (battleState?.enemies || []).filter((e: BattleEnemy) => e.hp > 0).length > 1)
    ? debuffBindTargets[0] : enemy;
  let debuffAppliedAny = false;
  if (bindEnemy && skill.bindTarget) {
    if (isDebuffImmuneTarget(bindEnemy)) {
      log(`<b>${bindEnemy.type.name}</b> には デバフが きかなかった！`);
    } else if (debuffHitFor(bindEnemy)) {
      debuffAppliedAny = true;
      bindEnemy.bound = true;
      // 2026/12/11 追加(キャラ強さ調整): 足止めの回数 (bindTurns、既定1回)
      (bindEnemy as any).boundTurns = Math.max((bindEnemy as any).boundTurns || 0, skill.bindTurns || 1);
      // 2026/12/06 追加(宝箱見直し Phase 3): もちもちお守りの「ねばり」。
      // 当たれば、足止めが消費されるときにもう1行動ぶん長引く (battle-ui.ts の消費側で判定)。
      if (typeof rollSignatureBindSticky === 'function' && rollSignatureBindSticky(fighter)) {
        (bindEnemy as any).boundSticky = true;
      }
      // loop27: 足止めだけ輪・反応が無かった(能力ダウンは反応あり)
      const bindMesh = (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(bindEnemy) : (bindEnemy as any).mesh;
      if (bindMesh && typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect(bindMesh, effectElement, 'debuff', { durationMs: supportTiming.ringMs });
      if (bindMesh && typeof window.triggerSupportTargetReaction === 'function') window.triggerSupportTargetReaction(bindMesh, 'debuff');
      log(`<b>${bindEnemy.type.name}</b> は からみつかれて うごけなくなった！`);
    } else {
      log(`<b>${bindEnemy.type.name}</b> には きかなかった！`);
    }
  }
  if (enemy && skill.atkDebuffMult) {
    const targets = debuffAllTargets();
    let hitCount = 0;
    targets.forEach((target: BattleEnemy) => {
      const hit = debuffHitFor(target);
      if (!hit) { log(`${target.type.name} には きかなかった！`); return; }
      if (isDebuffImmuneTarget(target)) { log(`${target.type.name} には デバフが きかなかった！`); return; }
      hitCount++;
      debuffAppliedAny = true;
      // 2026/12/02 追加(技ログ): 攻撃デバフの上書き(前の倍率→新しい倍率)を数える。OFFなら何もしない。
      const mergedAtkDown = (typeof mergeBuffMultState === 'function') ? mergeBuffMultState(target.atkDebuffMult, target.atkDebuffTurns, skill.atkDebuffMult, skill.debuffTurns || 2, 'lower') : { mult: skill.atkDebuffMult, turns: skill.debuffTurns || 2 };
      if (typeof window !== 'undefined' && typeof window.skillLogBuffApplied === 'function') window.skillLogBuffApplied(target.type.name, skill.name, 'atkDown', target.atkDebuffMult, mergedAtkDown.mult, mergedAtkDown.turns);
      target.atkDebuffMult = mergedAtkDown.mult;
      target.atkDebuffTurns = mergedAtkDown.turns;
      // 2026/12/03(第14弾 di): デバフを受けた敵も身をすくめる
      const tMesh = (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(target) : (target as any).mesh;
      // loop27: 反応だけで対象の輪が無かった(アリーナ・対戦・協力は輪あり)
      if (tMesh && typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect(tMesh, effectElement, 'debuff', { durationMs: supportTiming.ringMs });
      if (tMesh && typeof window.triggerSupportTargetReaction === 'function') window.triggerSupportTargetReaction(tMesh, 'debuff');
    });
    if (hitCount > 0) log(skill.target === 'all' ? (hitCount >= targets.length ? 'てき全員の こうげきりょくが さがった！' : 'てきの こうげきりょくが さがった！') : `${enemy.type.name} の こうげきりょくが さがった！`);
  }
  // 2026/12/11 追加(キャラ強さ調整): ぼうぎょダウン (defDebuffMult>1 は受けるダメージ増)。
  // ぼうぎょの枠 (defBuffMult) を共有し、重ねがけは共有枠の規則 (逆方向は後勝ち) に従う。
  if (enemy && skill.defDebuffMult) {
    const targets = debuffAllTargets();
    let hitCount = 0;
    targets.forEach((target: BattleEnemy) => {
      const hit = debuffHitFor(target);
      if (!hit) { log(`${target.type.name} には きかなかった！`); return; }
      if (isDebuffImmuneTarget(target)) { log(`${target.type.name} には デバフが きかなかった！`); return; }
      hitCount++;
      debuffAppliedAny = true;
      const mergedDefDown = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(target.defBuffMult, target.defBuffTurns, skill.defDebuffMult, skill.debuffTurns || 2) : { mult: skill.defDebuffMult, turns: skill.debuffTurns || 2 };
      if (typeof window !== 'undefined' && typeof window.skillLogBuffApplied === 'function') window.skillLogBuffApplied(target.type.name, skill.name, 'defDown', target.defBuffMult ?? 1, mergedDefDown.mult ?? 1, mergedDefDown.turns);
      target.defBuffMult = mergedDefDown.mult;
      target.defBuffTurns = mergedDefDown.turns;
      const tMesh = (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(target) : (target as any).mesh;
      // loop27: 反応だけで対象の輪が無かった(アリーナ・対戦・協力は輪あり)
      if (tMesh && typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect(tMesh, effectElement, 'debuff', { durationMs: supportTiming.ringMs });
      if (tMesh && typeof window.triggerSupportTargetReaction === 'function') window.triggerSupportTargetReaction(tMesh, 'debuff');
    });
    if (hitCount > 0) log(skill.target === 'all' ? (hitCount >= targets.length ? 'てき全員の ぼうぎょりょくが さがった！' : 'てきの ぼうぎょりょくが さがった！') : `${enemy.type.name} の ぼうぎょりょくが さがった！`);
  }
  // 2026/12/11 追加(キャラ強さ調整): すばやさダウン (spdDebuffMult<1)。すばやさの枠を共有する。
  if (enemy && skill.spdDebuffMult) {
    const targets = debuffAllTargets();
    let hitCount = 0;
    targets.forEach((target: BattleEnemy) => {
      const hit = debuffHitFor(target);
      if (!hit) { log(`${target.type.name} には きかなかった！`); return; }
      if (isDebuffImmuneTarget(target)) { log(`${target.type.name} には デバフが きかなかった！`); return; }
      hitCount++;
      debuffAppliedAny = true;
      const mergedSpdDown = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(target.spdBuffMult, target.spdBuffTurns, skill.spdDebuffMult, skill.debuffTurns || 2) : { mult: skill.spdDebuffMult, turns: skill.debuffTurns || 2 };
      if (typeof window !== 'undefined' && typeof window.skillLogBuffApplied === 'function') window.skillLogBuffApplied(target.type.name, skill.name, 'spdDown', target.spdBuffMult ?? 1, mergedSpdDown.mult ?? 1, mergedSpdDown.turns);
      target.spdBuffMult = mergedSpdDown.mult;
      target.spdBuffTurns = mergedSpdDown.turns;
      const tMesh = (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(target) : (target as any).mesh;
      // loop27: 反応だけで対象の輪が無かった(アリーナ・対戦・協力は輪あり)
      if (tMesh && typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect(tMesh, effectElement, 'debuff', { durationMs: supportTiming.ringMs });
      if (tMesh && typeof window.triggerSupportTargetReaction === 'function') window.triggerSupportTargetReaction(tMesh, 'debuff');
    });
    if (hitCount > 0) log(skill.target === 'all' ? (hitCount >= targets.length ? 'てき全員の すばやさが さがった！' : 'てきの すばやさが さがった！') : `${enemy.type.name} の すばやさが さがった！`);
  }
  // 2026/12/03 追加(da): 新しい状態異常(こんらん・おこり・にらみ・どく)。
  // 攻撃力ダウンと同じ対象・同じ命中判定の考え方で付ける。
  if (enemy && (skill.confuseChance || skill.angerChance || skill.glareChance || skill.poisonChance || skill.burnChance)) {
    const statusTargets = debuffAllTargets();
    const hitTargets: BattleEnemy[] = [];
    statusTargets.forEach((target: BattleEnemy) => {
      const hit = debuffHitFor(target);
      if (hit) hitTargets.push(target);
    });
    if (applySkillStatusEffects(effSkill, hitTargets, true, supportTiming.ringMs)) debuffAppliedAny = true;
  }
  // 2026/12/11 追加(キャラ強さ調整): デバフ技の吸収 (ダークモンブラン)。命中したら
  // 自分の最大HPの lifestealPct ぶん回復する。
  // 2026/12/14 修正(朝までのバグ見つけ): 全体デバフの吸収回復は対象ごとの
  // 成功と連動していなかった(別抽選)。1体でも当たったときだけ回復する。
  // 2026/12/17 修正(夜間点検): 判定は「命中抽選に通った」ではなく
  // 「実際に付いた」にする。デバフ無効で全部弾かれた単体技・防御/すばやさ
  // ダウンだけの全体技・足止め/状態異常だけの技でもずれていた。
  // 状態異常の付与後に判定するため、この位置へ移した(現行の吸収技は
  // 状態異常を持たないのでログ順・回復量は不変)。
  if (enemy && skill.lifestealPct && debuffAppliedAny && fighter.hp > 0 && fighter.hp < fighter.maxHp) {
    const drain = Math.max(1, Math.round(fighter.maxHp * skill.lifestealPct));
    const before = fighter.hp;
    fighter.hp = Math.min(fighter.maxHp, fighter.hp + drain);
    if (fighter.hp > before) {
      const mesh = findModelFor(fighter);
      showAllyHealPopup(fighter.hp - before, mesh);
      if (mesh && typeof window.spawnHealEffect === 'function') window.spawnHealEffect(mesh, { color: 0xc89bff });
      logHeal(fighter.name, fighter.hp - before);
    }
  }
  updateAllyHpList();
  updateHpBar(); // loop27: デバフ・状態異常の敵バッジが次の更新まで出なかった
  // 拡散〜余韻(モーション終了+短い余韻)まで仮想時計で見せてから次へ進む
  if (typeof (window as any).waitBattleVirtualMs === 'function') {
    await (window as any).waitBattleVirtualMs(supportMotionMs + supportTiming.afterglowMs, supportMotionStartAt);
  } else {
    await wait(Math.max(240, supportTiming.remainderMs / 1.15));
  }
  battleActionVariant = 'default';
  battleCameraActionLocked = false;
}

/**
 * 2026/12/13 追加(終盤ボスのデバフ無効): 判定は config.ts の
 * isDebuffImmuneBoss(ステージ12以降のメインステージボス)と同じ定義を使う。
 * 能力低下と阻害(足止め・こんらん・にらみ・どく・やけど・ねむけ)が対象で、
 * おこりと強化打ち消しは対象外。表示は敵HPバーの「デバフ無効」バッジ。
 */
function isDebuffImmuneTarget(t: BattleEnemy | null | undefined): boolean {
  return !!(t && typeof (window as any).isDebuffImmuneBoss === 'function'
    && (window as any).isDebuffImmuneBoss(t, typeof currentStageNo === 'number' ? currentStageNo : null));
}
(window as any).isDebuffImmuneTarget = isDebuffImmuneTarget;

/**
 * 2026/12/03 追加(da): 技についた新しい状態異常(こんらん・おこり・にらみ・どく)を
 * 敵のリストに付与する。hitRoll=false(技の命中抽選に外れた)なら何もしない。
 * 各効果は skill の確率フィールドで個別に抽選する。倒れた敵には付かない。
 * 攻撃役・補助役どちらの技からも呼ぶ。必殺技の追加効果は別経路。
 */
function applySkillStatusEffects(skill: SkillDef, targets: BattleEnemy[], hitRoll: boolean, ringDurationMs?: number): boolean {
  if (!skill || !targets || !targets.length || !hitRoll) return false;
  let appliedAny = false;
  targets.forEach((t: BattleEnemy) => {
    if (!t || t.hp <= 0) return;
    // 2026/12/13 追加(終盤ボスのデバフ無効): こんらん・にらみ・どく・やけどは
    // 効かない(おこりは攻撃力が上がる側なので従来どおり付く)。
    const debuffImmune = (typeof isDebuffImmuneTarget === 'function' && isDebuffImmuneTarget(t));
    if (debuffImmune && ((skill.confuseChance || 0) > 0 || (skill.glareChance || 0) > 0
        || (skill.poisonChance || 0) > 0 || (skill.burnChance || 0) > 0)) {
      log(`${t.type.name} には デバフが きかなかった！`);
    }
    // 2026/12/03 追加(dw): ボス耐性。ボスは こんらん・にらむの付与確率が半分、
    // どくの継続ダメージ(dotPctPerTurn)も半分。おこりはそのまま。
    const bossResist = t.isBoss ? 0.5 : 1;
    // loop27: 付いた状態異常がログだけで、対象に何も起きていなかった。
    // 1つでも付いたら最後に輪と反応を1回だけ出す(重ねない)。
    let statusApplied = false;
    if (!debuffImmune && (skill.confuseChance || 0) > 0 && Math.random() < (skill.confuseChance as number) * bossResist) {
      statusApplied = true;
      t.confuseTurns = skill.confuseTurns || 2;
      log(`<span style="color:var(--purple);">${t.type.name} は こんらんした！</span>`);
    }
    if ((skill.angerChance || 0) > 0 && Math.random() < (skill.angerChance as number)) {
      statusApplied = true;
      t.angerTurns = skill.angerTurns || 2;
      t.angerAtkMult = 1.3;
      log(`<span style="color:var(--red);">${t.type.name} は おこった！ こうげきりょくが 上がった！</span>`);
    }
    if (!debuffImmune && (skill.glareChance || 0) > 0 && Math.random() < (skill.glareChance as number) * bossResist) {
      statusApplied = true;
      t.glareTurns = skill.glareTurns || 1;
      log(`<span style="color:var(--dark);">${t.type.name} は にらまれて うごけなくなりそうだ！</span>`);
    }
    if (!debuffImmune && (skill.poisonChance || 0) > 0 && Math.random() < (skill.poisonChance as number)) {
      statusApplied = true;
      t.dotTurns = skill.poisonTurns || 3;
      t.dotPctPerTurn = (skill.poisonPct || 0.06) * bossResist;
      t.dotLabel = 'どく';
      t.dotColorVar = '--defend';
      log(`<span style="color:var(--defend);">${t.type.name} は 「どく」状態になった！</span>`);
    }
    // 2026/12/11 追加(キャラ強さ調整): やけど (どくと同じ継続ダメージの枠)。
    // どくと同時には重ならず、あとから付いた方に置き換わる (枠共有の現行仕様)。
    if (!debuffImmune && (skill.burnChance || 0) > 0 && Math.random() < (skill.burnChance as number)) {
      statusApplied = true;
      t.dotTurns = skill.burnTurns || 3;
      t.dotPctPerTurn = (skill.burnPct || 0.06) * bossResist;
      t.dotLabel = 'やけど';
      t.dotColorVar = '--red';
      log(`<span style="color:var(--red);">${t.type.name} は 「やけど」状態になった！</span>`);
    }
    if (statusApplied) {
      appliedAny = true;
      const statusMesh = (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(t) : (t as any).mesh;
      if (statusMesh && typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect(statusMesh, skill.effectElement || 'dark', 'debuff', (typeof ringDurationMs === 'number' && ringDurationMs > 0) ? { durationMs: ringDurationMs } : undefined);
      if (statusMesh && typeof window.triggerSupportTargetReaction === 'function') window.triggerSupportTargetReaction(statusMesh, 'debuff');
    }
  });
  return appliedAny;
}
window.applySkillStatusEffects = applySkillStatusEffects;

/**
 * 2026/12/11 追加(キャラ強さ調整): まねる (ぶどう妖精トリオ・海の精霊)。
 * 味方が直前に使ったとくぎを戦闘スコープで記録し、まねるの実行時にその技を
 * そのまま実行する。必殺技 (executeBossUltimateSkill)・復活系・ため攻撃・
 * まねる自体は記録しないため、まねられない。記録は戦闘ごとに battleState へ
 * 置くため、戦闘が終われば自然に消える (セーブには残らない)。
 */
let executingMimicSkill = false;
function recordAllySkillForMimic(fighter: Fighter, skill: SkillDef): void {
  if (!battleState || !skill || executingMimicSkill) return;
  // 2026/12/11 修正(夜間点検): 発酵のめぐみも記録しない。記録するとまねても
  // 「この戦闘では もう つかえない！」で必ず不発になり、まねられる技の記録も
  // 上書きされてしまうため (アリーナ・PvP の記録条件とそろえる)。
  if (skill.mimic || skill.chargeMult || skill.revivePct || skill.role === 'revive' || skill.nutritionGain) return;
  (battleState as any).lastAllySkill = { skill, fighterName: fighter.name };
}
window.recordAllySkillForMimic = recordAllySkillForMimic;

/** とくぎの実行 (Lv.1から使える。属性ごとに固有の追加効果を持つ) */
/**
 * 味方のとくぎ(攻撃系)。2026/11/11: 技のカット割り(顔のアップ→横から追う→着弾のアップ)を追加した。
 * 途中でどこから抜けても、最後に必ずカット割りを終えて通常のカメラへ戻す。
 */
async function executeSkillAttack(fighter: Fighter, selectedTarget: Fighter | null = null, skillOverride?: SkillDef | null, lockedTarget: BattleEnemy | null = null): Promise<void> {
  try {
    await executeSkillAttackCore(fighter, selectedTarget, skillOverride, lockedTarget);
  } finally {
    // 2026/12/14 修正(朝までのバグ見つけ): 例外時に variant/locked が残っていた
    if (typeof window.cineEnd === 'function') window.cineEnd();
    battleActionVariant = 'default';
    battleCameraActionLocked = false;
  }
}

async function executeSkillAttackCore(fighter: Fighter, selectedTarget: Fighter | null = null, skillOverride?: SkillDef | null, lockedTarget: BattleEnemy | null = null): Promise<void> {
  const isCapturedBoss = fighter.typeRef && fighter.typeRef.bodySlam;
  // 2026/12/03 追加(da): 第2のとくぎ(属性とくぎ)のときは、必殺技の分岐を飛ばしてその技を使う。
  if (isCapturedBoss && !skillOverride) {
    await executeBossUltimateSkill(fighter);
    return;
  }

  const skill = skillOverride || getFighterSkillInfo(fighter);
  if (!skill) return;
  // 2026/12/11 追加(キャラ強さ調整): まねる。実行時点の直前の味方とくぎを
  // そのまま実行する (MPはまねた技のコスト、モーションもまねた技のもの)。
  if (skill.mimic) {
    const rec = (battleState as any)?.lastEnemySkill as { skill: SkillDef; enemyName: string } | undefined;
    if (!rec || !rec.skill) {
      if (typeof window.showAllyModel === 'function') window.showAllyModel(fighter, true);
      log(`<span style="color:var(--dark);">${escapeHtml(fighter.name)} は まねる もとが ない！</span>`);
      await wait(500);
      return;
    }
    // 2026/12/16 修正(判断待ち対応): まねるMPは使用者のレベル帯で再計算
    const recordedBase = { ...rec.skill };
    const recorded = { ...recordedBase, mpCost: (typeof window.skillMpCostForLevel === 'function')
      ? window.skillMpCostForLevel((recordedBase as any).baseMpCost ?? recordedBase.mpCost ?? 0, fighter.level || 1)
      : (recordedBase.mpCost || 0) };
    if ((fighter.mp || 0) < (recorded.mpCost || 0)) {
      log(`<span style="color:var(--red);">MPが たりない！ （のこり${Math.floor(fighter.mp || 0)}/ひつよう${recorded.mpCost || 0}）</span>`);
      return;
    }
    log(`<span style="color:var(--gold); font-weight:bold;">${escapeHtml(fighter.name)} は ${escapeHtml(rec.enemyName)} の ${escapeHtml(recorded.name)} を まねた！</span>`);
    // 2026/12/11 追加(新とくぎ3案): まねるの合図(短い構えと音)をまねた技の前に重ねる
    const mimicModel = (typeof window.findModelFor === 'function') ? window.findModelFor(fighter) : null;
    if (mimicModel && typeof (window as any).playMimicPose === 'function') (window as any).playMimicPose(mimicModel);
    let mimicTarget = selectedTarget;
    if (recorded.target === 'single' && recorded.targetKind) {
      const alliesNow: Fighter[] = (typeof window.getAllFighters === 'function') ? window.getAllFighters() : [];
      const validTarget = mimicTarget && (recorded.targetKind === 'fainted' ? mimicTarget.hp <= 0 : mimicTarget.hp > 0);
      if (!validTarget) {
        // 実行時点で記録が変わっていた場合の自動選択 (回復は傷ついた味方、バフは自分)
        const livingNow = alliesNow.filter(f => f.hp > 0);
        mimicTarget = recorded.healPct
          ? (livingNow.slice().sort((a, b) => (a.hp / a.maxHp) - (b.hp / b.maxHp))[0] || null)
          : fighter;
      }
    }
    executingMimicSkill = true;
    try {
      await executeSkillAttackCore(fighter, mimicTarget, recorded, lockedTarget);
    } finally {
      executingMimicSkill = false;
    }
    return;
  }
  if (skill.role && skill.role !== 'attack') {
    await executeSupportSkill(fighter, skill, selectedTarget, lockedTarget);
    return;
  }
  // 2026/12/07 仕様変更: コマンド選択時に控えた対象を攻撃する(倒れていたら次の生存敵へ)
  const resolvedSkill = (typeof resolveCommandTarget === 'function' ? resolveCommandTarget(lockedTarget) : ((typeof window.currentEnemy === 'function') ? window.currentEnemy() : null));
  if (!resolvedSkill) return;
  // 2026/12/11 追加(キャラ強さ調整): アリーナ敵のかばうで単体技の対象が寄ることがある(全体技は対象外)
  const skillCover = (!skill.aoe && typeof window.resolveEnemyCoverTarget === 'function') ? window.resolveEnemyCoverTarget(resolvedSkill) : { target: resolvedSkill, covered: false };
  const e = skillCover.target!;
  const skillCovered = skillCover.covered;

  const skillElement: ElementKey = skill.effectElement || fighter.element || 'nature';

  const preSkillImpairment = (typeof window.checkFreshnessImpairment === 'function') ? window.checkFreshnessImpairment(fighter) : null;
  if (preSkillImpairment && (preSkillImpairment.failed || preSkillImpairment.missed)) {
    if (typeof window.showAllyModel === 'function') window.showAllyModel(fighter, true);
    // 2026/12/24修正(周E表示一致): ため発動の失敗ではためが残る仕様だが、
    // ログに無く翌ラウンドの突然の発動が分かりにくかったため一言添える。
    const chargeKeptText = (skill.chargeMult && fighter.chargingSkill === skill) ? ' ためは のこっている！' : '';
    log(`<span style="color:var(--dark);">${escapeHtml(fighter.name)} は ${preSkillImpairment.reasonText}${chargeKeptText}</span>`);
    await wait(500);
    return;
  }
  if (preSkillImpairment && preSkillImpairment.flavorText) {
    log(`<span style="color:#a08a3a;">${escapeHtml(fighter.name)} は ${preSkillImpairment.flavorText}</span>`);
  }

  // 2026/12/11 追加(キャラ強さ調整): ため攻撃 (大食いくいしんぼうバゲット・龍のひげ飴の精)。
  // ためたターンはMPを消費して「ため中」状態になるだけ。次のターンの行動は
  // battle-ui.ts の nextActor が自動で発動する。ため中の見た目 (構え・光) は
  // モーション担当の表示フック setChargeGlow へ委ねる (無ければ何もしない)。
  let chargeFireMult = 0;
  if (skill.chargeMult) {
    if (fighter.chargingSkill === skill) {
      fighter.chargingSkill = null;
      fighter.chargeTargetRef = null;
      chargeFireMult = skill.chargeMult;
      const fireModel = findModelFor(fighter);
      if (fireModel && typeof (window as any).setChargeGlow === 'function') (window as any).setChargeGlow(fireModel, false);
    } else {
      fighter.mp = Math.max(0, (fighter.mp || 0) - ((skill && skill.mpCost) || 0));
      updateAllyHpList();
      recordAllySkillForMimic(fighter, skill);
      fighter.chargingSkill = skill;
      fighter.chargeTargetRef = lockedTarget;
      const chargeModel = findModelFor(fighter);
      if (typeof window.showAllyModel === 'function') window.showAllyModel(fighter, true);
      if (typeof window.setBattleCameraMode === 'function') window.setBattleCameraMode('action');
      battleCameraActionLocked = true;
      if (typeof window.focusCameraOnSkill === 'function') window.focusCameraOnSkill(fighter);
      if (typeof window.showSkillBanner === 'function') window.showSkillBanner(skill.name, skillElement);
      logAction(fighter.name, skill.name);
      if (chargeModel && typeof (window as any).playChargeStartMotion === 'function') (window as any).playChargeStartMotion(chargeModel, skillElement);
      else if (typeof window.spawnSkillChargeEffect === 'function') window.spawnSkillChargeEffect(chargeModel, skillElement);
      if (chargeModel && typeof (window as any).setChargeGlow === 'function') (window as any).setChargeGlow(chargeModel, true, skillElement);
      log(`<span style="color:var(--gold); font-weight:bold;">${escapeHtml(fighter.name)} は 力を ためている！</span>`);
      updateAllyHpList();
      await wait(700);
      battleActionVariant = 'default';
      battleCameraActionLocked = false;
      return;
    }
  }

  if (chargeFireMult <= 0) {
    fighter.mp = Math.max(0, (fighter.mp || 0) - ((skill && skill.mpCost) || 0));
  }
  updateAllyHpList();
  recordAllySkillForMimic(fighter, skill);

  const model = findModelFor(fighter);
  if (typeof window.showAllyModel === 'function') window.showAllyModel(fighter, true);

  const SKILL_MOTION_MAP: Record<string, string> = { fire: 'spin', water: 'jump', nature: 'jump', dark: 'spin', light: 'spin' };
  if (typeof window.setBattleCameraMode === 'function') window.setBattleCameraMode('action');
  battleCameraActionLocked = true;
  if (typeof window.focusCameraOnSkill === 'function') window.focusCameraOnSkill(fighter);
  // 2026/11/11 追加: 1カット目 = 技を出す本人の顔のアップ(キャラごとに角度・寄り方が変わる)
  const elementMotion = (typeof (window as any).resolveCharacterElementMotion === 'function'
    ? (window as any).resolveCharacterElementMotion(fighter, skillElement, skill.motion || SKILL_MOTION_MAP[skillElement] || 'normal')
    : (skill.motion || SKILL_MOTION_MAP[skillElement] || 'normal'));
  // 2026/12/21: ボスが味方のときもとくぎはキャラ別skillMotionにする
  // (属性共通の回転/跳躍の使い回しをやめる)。攻撃時間・当たる瞬間は
  // 従来の属性モーションの値を timingMotion で保持する。
  const bossSkillMotion = (fighter.typeRef && fighter.typeRef.ultimateMotion && !skill.motion
    && typeof (window as any).resolveBossActionMotion === 'function')
    ? (window as any).resolveBossActionMotion(fighter.typeRef, 'skill') : null;
  const cineMotion = bossSkillMotion || elementMotion;
  const cineInfo = { name: fighter.name, motion: cineMotion, element: skillElement };
  const faceShotMs = 440;
  if (typeof window.cineCut === 'function') window.cineCut('face', { ...cineInfo, caster: model, dur: faceShotMs });
  // 2026/09/11 修正(バグ): 同上。通常の攻撃わざでもカットインが二重に出ていたため削除。
  if (typeof window.triggerSkillBurst === 'function') window.triggerSkillBurst(skillElement);
  if (typeof window.showSkillBanner === 'function') window.showSkillBanner(skill.name, skillElement);
  // 2026/12/03 変更(dw): ふつうの技の小さいカットインはやめる(必殺技だけに出して特別感を出す)。
  // 以前ここにあった triggerSkillCutIn(fighter, skill.name, skillElement, false) を削除。
  logAction(fighter.name, skill.name); // 2026/10/08 追加: 戦闘ログ(テキスト)
  if (typeof window.spawnSkillChargeEffect === 'function') window.spawnSkillChargeEffect(model, skillElement);
  await wait(faceShotMs); // 顔のカメラ移動を見せ切ってから、攻撃モーションへ移る
  if (!battleState) { battleActionVariant = 'default'; battleCameraActionLocked = false; return; }
  const motionType = cineMotion;
  const motionTiming = getAllyAttackMotionTiming(bossSkillMotion ? elementMotion : motionType);
  const motionStartAt = battleNow();
  if (typeof window.triggerAttackMotion === 'function') {
    // 2026/12/03 追加: 単体の近接わざは相手の前まで近づいて当てる。全体わざは対象を渡さない
    const skillTargetMesh = skill.aoe ? null : ((typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(e) : e.mesh);
    window.triggerAttackMotion(model, { x: 0, z: -1 }, motionType, { element: skillElement, targetMesh: skillTargetMesh, explosion: !!skill.explosion, skillCharge: true, timingMotion: bossSkillMotion ? elementMotion : undefined, chargeRelease: chargeFireMult > 0, desperateIntensity: skill.desperate ? 0.15 + 0.85 * Math.max(0, Math.min(1, 1 - (fighter.hp / Math.max(1, fighter.maxHp)))) : 0 });
  }
  // 2カット目 = 技を出す本人と相手を横から追う(集中線つき)
  if (typeof window.cineCut === 'function') {
    window.cineCut('side', { ...cineInfo, motion: motionType, caster: model, target: (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(e) : null, dur: motionTiming.strikeDelayMs });
  }
  if (typeof window.setSkillCameraStyle === 'function') {
    const cameraStyle = motionType === 'jump' || motionType === 'dragonRoar' || motionType === 'breath' ? 'wide'
      : motionType === 'smash' || motionType === 'bodyslam' ? 'low' : (motionType === 'spin' || motionType === 'dragonClaw') ? 'medium' : 'close';
    window.setSkillCameraStyle(cameraStyle);
  }
  await wait(motionTiming.strikeDelayMs);
  if (!battleState) { battleActionVariant = 'default'; battleCameraActionLocked = false; return; }

  // 2026/12/06 変更(宝箱見直し Phase 4): ダメージの基礎抽選を関数に切り出した。
  // 多段ヒット技 (skill.hits) はヒットごとにこの抽選と会心判定をやり直す。
  // 1ヒット技の計算順・式は従来と完全に同じ。
  const rollSkillBaseDmg = (): number => {
    let d = Math.max(1, Math.round(fighter.atk + Math.random() * 5));
    if ((fighter.atkDebuffTurns || 0) > 0) d = Math.round(d * (fighter.atkDebuffMult ?? 1));
    if ((fighter.atkBuffTurns || 0) > 0) d = Math.round(d * (fighter.atkBuffMult ?? 1));
    // 2026/12/03 追加(da): おこりの味方はこうげき力が上がる(既定1.3倍)。
    if ((fighter.angerTurns || 0) > 0) d = Math.round(d * (fighter.angerAtkMult ?? 1.3));
    if (typeof window.getFreshnessAtkMult === 'function') d = Math.round(d * window.getFreshnessAtkMult(fighter));
    if (typeof window.getPartyFormationBonusMult === 'function') d = Math.round(d * window.getPartyFormationBonusMult(fighter));
    return d;
  };
  const skillHitCount = (typeof skill.hits === 'number' && skill.hits > 1) ? Math.floor(skill.hits) : 1;
  let dmg = rollSkillBaseDmg();
  const skillCrit = Math.random() < fighterCritChance(fighter, skill);
  if (skillCrit) dmg = Math.round(dmg * 1.7);

  const targets = skill.aoe ? battleState.enemies.filter((en: BattleEnemy) => en.hp > 0) : [e];
  let anyCritEffective = false, anyCritWeak = false;

  // 3カット目 = 着弾のアップ(全体技なら敵の列ぜんぶ)。衝撃フレーム・ヒットストップ・画面ゆれがここで入る
  if (typeof window.cineCut === 'function') {
    const hitMeshes = targets.map((t: BattleEnemy) => (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(t) : t.mesh).filter(Boolean);
    window.cineCut('impact', { ...cineInfo, caster: model, targets: hitMeshes, power: skillCrit ? 1.5 : (skill.aoe ? 0.9 : 1.1), dur: 720 });
  }
  if (typeof window.triggerSkillCameraBeat === 'function') window.triggerSkillCameraBeat(motionType === 'smash' || motionType === 'bodyslam' ? 0.26 : 0.2);

  // 攻撃系の特技は、通常攻撃との差が一目で分かるように基礎威力を底上げする。
  // 回復・補助・弱体化系はこの分岐を通らないため、効果量は変わらない。
  // 倍率は config.ts の共通定数 SKILL_ATTACK_POWER_BONUS (対戦と共用。2026/12/05 に一本化)。
  // 2026/12/06 追加(宝箱見直し Phase 3): 専用装備の威力アップ (闇技=カカオのかけら /
  // 全体攻撃=ソースの極意書) をここに重ねる。対戦は別エンジンなので持ち込まれない。
  const sigSkillMult = (typeof getSignatureSkillDamageMult === 'function') ? getSignatureSkillDamageMult(fighter, skill, skillElement) : 1;
  // 2026/12/11 追加(キャラ強さ調整): 背水の一撃は倍率 = 1.2 + (1 − HP割合) × 1.8。
  // ため攻撃の発動時は chargeMult を倍率にする。
  const desperateMult = skill.desperate
    ? 1.2 + (1 - (fighter.maxHp > 0 ? Math.max(0, Math.min(1, fighter.hp / fighter.maxHp)) : 1)) * 1.8
    : null;
  const baseSkillMult = chargeFireMult > 0 ? chargeFireMult
    : (desperateMult !== null ? desperateMult : (typeof skill.dmgMult === 'number' ? skill.dmgMult : 1.0));
  const skillDmgMult = baseSkillMult * SKILL_ATTACK_POWER_BONUS * sigSkillMult;

  let hitPlans: Array<{ target: BattleEnemy; targetDmg: number; tMesh: any; hits: number[]; crits?: boolean[] }> = targets.map((target: BattleEnemy) => {
    const targetElement: ElementKey = target.type.element || 'nature';
    const affinityMap = window.ELEMENT_AFFINITY ? window.ELEMENT_AFFINITY[skillElement] : null;
    const targetAffinity = (affinityMap && typeof affinityMap[targetElement] === 'number') ? affinityMap[targetElement] : 1.0;
    if (targetAffinity > 1.0) anyCritEffective = true;
    else if (targetAffinity < 1.0) anyCritWeak = true;
    // 2026/12/09 追加(装備レア度の段階分け): 星4・星5の頭装備の弱点ダメージ倍率
    const weakEquipMult = targetAffinity > 1.0
      ? ((typeof getEquipWeaknessDamageMult === 'function') ? getEquipWeaknessDamageMult(fighter) : 1) : 1;
    const tMesh = (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(target) : target.mesh;
    // 2026/09/08 追加: ボスの自己ぼうぎょ上昇(guardUp)状態を反映する倍率
    const guardMult = (((target.defBuffTurns || 0) > 0) ? (target.defBuffMult ?? 1) : 1)
      * ((skillCovered && target === e) ? ((e as any).coverMult ?? 0.7) : 1);
    if (skillHitCount > 1) {
      // 2026/12/06 追加(宝箱見直し Phase 4): 多段ヒット技は、ヒットごとに基礎抽選と
      // 会心判定を行い、倍率は合計ぶん (skillDmgMult) をヒット数で割って当てる。
      // 期待値の合計は1ヒット技の dmgMult と同じになる (会心率の差だけが性格になる)。
      const perHitMult = skillDmgMult / skillHitCount;
      const hits: number[] = [];
      const crits: boolean[] = [];
      let total = 0;
      for (let h = 0; h < skillHitCount; h++) {
        let hitDmg = rollSkillBaseDmg();
        const hitCrit = Math.random() < fighterCritChance(fighter, skill);
        if (hitCrit) hitDmg = Math.round(hitDmg * 1.7);
        const part = Math.max(1, Math.round(hitDmg * targetAffinity * perHitMult * guardMult * weakEquipMult));
        hits.push(part);
        crits.push(hitCrit);
        total += part;
      }
      return { target, targetDmg: total, tMesh, hits, crits };
    }
    let targetDmg = Math.round(dmg * targetAffinity * skillDmgMult * weakEquipMult);
    if ((target.defBuffTurns || 0) > 0) targetDmg = Math.round(targetDmg * (target.defBuffMult ?? 1));
    if (skillCovered && target === e) targetDmg = Math.max(1, Math.round(targetDmg * ((e as any).coverMult ?? 0.7)));
    // 多段ヒット演出（合計ダメージは一切変えず、3連撃に分割して表示）
    const hits: number[] = targetDmg >= 6
      ? [
          Math.max(1, Math.round(targetDmg * 0.28)),
          Math.max(1, Math.round(targetDmg * 0.30)),
          Math.max(1, targetDmg - Math.round(targetDmg * 0.28) - Math.round(targetDmg * 0.30)),
        ]
      : [targetDmg];
    return { target, targetDmg, tMesh, hits };
  });

  // 2026/12/14 修正(朝までのバグ見つけ): プレイヤーの全体技だけアリーナ敵の
  // かばうを素通りしていた(逆方向は修正済み)。他者の分は coverMult で
  // かばう役へ集約し、状態異常等の追加効果もかばう役だけに付く形にそろえる。
  const aoeEnemyCoverer: BattleEnemy | null = skill.aoe && targets.length > 1
    ? (targets.find((t: BattleEnemy) => ((t as any).coverTurns || 0) > 0 && t.hp > 0) || null) : null;
  if (aoeEnemyCoverer) {
    const coverPlan = hitPlans.find((pl) => pl.target === aoeEnemyCoverer);
    if (coverPlan) {
      let pending = 0;
      hitPlans.forEach((pl) => {
        if (pl.target !== aoeEnemyCoverer) pending += Math.max(1, Math.round(pl.targetDmg * (((aoeEnemyCoverer as any).coverMult as number) ?? 0.7)));
      });
      if (pending > 0) {
        log(`<span style="color:var(--blue); font-weight:bold;">${escapeHtml(aoeEnemyCoverer.type.name)} が みんなを かばった！</span>`);
        coverPlan.targetDmg += pending;
        coverPlan.hits = [coverPlan.targetDmg];
        coverPlan.crits = undefined;
        hitPlans = [coverPlan];
      }
    }
  }
  const maxHits = hitPlans.reduce((mx, p) => Math.max(mx, p.hits.length), 1);
  for (let hIdx = 0; hIdx < maxHits; hIdx++) {
    if (!battleState) { battleActionVariant = 'default'; battleCameraActionLocked = false; return; }
    const isFinalHit = hIdx === maxHits - 1;
    hitPlans.forEach(({ target, tMesh: capturedMesh, hits, crits }, planIdx) => {
      if (hIdx >= hits.length) return;
      const partDmg = hits[hIdx]!;
      target.hp -= partDmg;
      // loop10: 途中の段で第2形態のモデル差し替えが走ると、残りの段の
      // 被弾反応・数字・エフェクトが破棄済みの旧モデルへ出ていた。
      // 段ごとに現在のモデルへ再解決する(ダメージ・段数・時刻は不変)。
      const tMesh = (typeof window.enemyMeshFor === 'function')
        ? (window.enemyMeshFor(target) || capturedMesh) : capturedMesh;
      const sourceMesh = (typeof findModelFor === 'function')
        ? (findModelFor(fighter) || model) : model;
      // 2026/12/09 修正(音の重なり): 打撃音は triggerHitReaction 側で1回だけ鳴らす。
      // 会心・ダメージ量を渡し、全体攻撃の2体目以降は無音にする。
      // 2026/12/11 修正(音の仕上げ): 多段ヒット「演出」の分割表示(critsなし)は
      // 75ms間隔で打撃音が3回重なっていたため、最初と最後(大きな音)だけ鳴らす。
      // 本物の多段ヒット技(critsあり)はヒットごとに鳴らす。
      const hitCritForSe = crits ? !!crits[hIdx] : skillCrit;
      const muteSplitPart = !crits && hIdx > 0 && !isFinalHit;
      if (typeof window.triggerHitReaction === 'function') window.triggerHitReaction(tMesh, { big: isFinalHit && !skill.aoe, damage: partDmg, critical: hitCritForSe, muteSe: planIdx > 0 || muteSplitPart, sourceMesh });
      if (typeof (window as any).spawnSlashArcFX === 'function') {
        (window as any).spawnSlashArcFX(tMesh, skillElement, { angle: (hIdx - 1) * 0.85, scale: isFinalHit ? 1.25 : 0.9, sourceMesh });
      }
      if (isFinalHit && typeof (window as any).spawnFinishPillarFX === 'function') {
        (window as any).spawnFinishPillarFX(tMesh, skillElement, { sourceMesh });
      }
      if (hIdx === 0 && typeof window.spawnElementEffect === 'function') window.spawnElementEffect(tMesh, skillElement, { skill: true, sourceMesh });
      // 2026/12/06 変更(宝箱見直し Phase 4): 多段ヒット技はヒットごとの会心で表示する
      const hitCrit = crits ? !!crits[hIdx] : skillCrit;
      if (typeof window.showDamagePopup === 'function') window.showDamagePopup(partDmg, isFinalHit, false, 'enemy', isFinalHit && hitCrit, tMesh, !!skill.aoe, '', skill.aoe ? target.type.name : '', target.hp <= 0);
    });
    // このヒット段で会心が出たか (多段ヒット技はヒット単位、従来技は skillCrit そのまま)
    const critThisHit = hitPlans.some(p => p.crits ? !!p.crits[hIdx] : skillCrit);
    // 2026/12/09 修正(音の重なり): 打撃音は triggerHitReaction、会心音と会心演出は
    // showDamagePopup 経由の triggerCriticalHitEffect だけが鳴らす。ここで会心音を
    // 鳴らすとポップアップ側と二重になるため鳴らさない(最終ヒットの会心は
    // showDamagePopup の crit 引数で伝わる)。
    if (isFinalHit && typeof (window as any).triggerCameraFovPunch === 'function') {
      (window as any).triggerCameraFovPunch(critThisHit ? 1.35 : 0.95);
    }
    if (isFinalHit && (critThisHit || skill.aoe) && typeof (window as any).triggerShockwave === 'function') {
      (window as any).triggerShockwave();
    }
    if (isFinalHit) {
      const stageWrap = document.getElementById('battle-stage-wrap');
      if (stageWrap) {
        // loop43: ビネットだけ消去220ms・入り0.04秒・消え0.22秒が
        // 実時間固定で、倍速では次の行動へ残り、縦持ち・タブ非表示の
        // 裏でも消えていた(フラッシュloop42・会心スタンプloop37と
        // 同じ横展開漏れ)。消去は保留+世代、遷移はCSS変数で倍速に
        // 合わせる(1倍速では従来どおり)。
        const vignetteScale = (typeof window.battleTimeScale === 'number' && window.battleTimeScale > 0)
          ? window.battleTimeScale : 1;
        stageWrap.style.setProperty('--battle-vignette-in', `${0.04 / vignetteScale}s`);
        stageWrap.style.setProperty('--battle-vignette-out', `${0.22 / vignetteScale}s`);
        stageWrap.classList.add('vignette-hit');
        const vignetteSeq = String(Number(stageWrap.dataset.vignetteHitSeq || 0) + 1);
        stageWrap.dataset.vignetteHitSeq = vignetteSeq;
        const vignetteHeld = (window as any).portraitHeldTimeout;
        const removeVignetteIfCurrent = () => {
          if (stageWrap.dataset.vignetteHitSeq === vignetteSeq) stageWrap.classList.remove('vignette-hit');
        };
        if (typeof vignetteHeld === 'function') vignetteHeld(removeVignetteIfCurrent, 220 / vignetteScale);
        else battleScopedTimeout(removeVignetteIfCurrent, 220 / vignetteScale);
      }
    }
    updateHpBar();
    if (!isFinalHit) {
      await wait(75);
    }
  }
  hitPlans.forEach((plan) => {
    // 2026/12/06 変更(宝箱見直し Phase 4): 多段ヒット技はヒットごとにログを出す
    if (plan.crits) {
      plan.hits.forEach((d, i) => logDamage(plan.target.type.name, d, !!plan.crits![i]));
    } else {
      logDamage(plan.target.type.name, plan.targetDmg, skillCrit);
    }
  });

  if (anyCritEffective) {
    log('<span style="color:var(--red);">こうかは ばつぐんだ！</span>');
  } else if (anyCritWeak) {
    log('<span style="color:var(--gold);">こうかは いまひとつ のようだ…</span>');
  }
  updateHpBar();

  if (skill.healPct) {
    let healedAny = false;
    const healedFighters: Array<{ f: Fighter; amount: number }> = [];
    // 2026/12/06 追加(宝箱見直し Phase 3): ベリーのティアラの回復アップは攻撃技の回復分にも効く
    const sigHealMult = (typeof getSignatureHealMult === 'function') ? getSignatureHealMult(fighter) : 1;
    if (typeof window.getAllFighters === 'function') {
      window.getAllFighters().forEach((f: Fighter) => {
        if (f.hp > 0 && !(f as any).coconutTaken && f.hp < f.maxHp) {
          const hpBeforeRider = f.hp;
          f.hp = Math.min(f.maxHp, f.hp + Math.round(f.maxHp * (skill.healPct || 0) * sigHealMult));
          healedAny = true;
          healedFighters.push({ f, amount: f.hp - hpBeforeRider });
        }
      });
    }
    if (healedAny) {
      healedFighters.forEach(({ f, amount }: { f: Fighter; amount: number }) => {
        const mesh = (typeof findModelFor === 'function') ? findModelFor(f) : null;
        showAllyHealPopup(amount, mesh, healedFighters.length > 1 ? f.name : '');
        if (mesh && typeof window.spawnHealEffect === 'function') {
          window.spawnHealEffect(mesh, { color: 0x5be0ff });
          // 2026/12/03(第14弾 di): 回復を受ける側も跳ねる
          if (typeof window.triggerSupportTargetReaction === 'function') window.triggerSupportTargetReaction(mesh, 'heal');
        }
      });
      log('みかた全員が すこし かいふくした！'); updateAllyHpList();
      // 2026/12/02 追加(音): 攻撃と同時に回復するとくぎも今まで無音だった。回復したときだけ回復音を鳴らす。
      if (typeof window.SFX !== 'undefined' && typeof window.SFX.heal === 'function') window.SFX.heal();
    }
  }

  if (skill.revivePct) {
    const faintedAll: Fighter[] = (typeof window.getAllFighters === 'function')
      ? window.getAllFighters().filter((f: Fighter) => f.hp <= 0) : [];
    // 2026/12/03 修正(バグ修正の弾・B5): 実行時に hp <= 0 かどうかをもう一度チェックする。
    // ここは選んだ時点で倒れている味方だけを取っているので、ふつうは通らないが、念のため。
    const targetsToRevive = (skill.reviveAll ? faintedAll : faintedAll.slice(0, 1)).filter(f => f.hp <= 0);
    targetsToRevive.forEach((fainted: Fighter) => {
      fainted.chargingSkill = null; fainted.chargeTargetRef = null; // ためは復活で戻らない
      fainted.hp = Math.max(1, Math.round(fainted.maxHp * (skill.revivePct || 0)));
      log(`<span style="color:var(--gold); font-weight:bold;">${escapeHtml(fainted.name)} が ふっかつした！</span>`);
      const reviveMesh = (typeof findModelFor === 'function') ? findModelFor(fainted) : null;
      showAllyHealPopup(fainted.hp, reviveMesh, targetsToRevive.length > 1 ? fainted.name : '');
      if (reviveMesh && typeof window.triggerReviveVisual === 'function') window.triggerReviveVisual(reviveMesh);
      // 2026/12/03(第14弾 di): 復活する側も跳ねる
      if (reviveMesh && typeof window.triggerSupportTargetReaction === 'function') window.triggerSupportTargetReaction(reviveMesh, 'revive');
    });
    if (targetsToRevive.length > 0) updateAllyHpList();
  }

  if (skill.atkBuffMult) {
    if (typeof window.getAllFighters === 'function') {
      window.getAllFighters().filter((f: Fighter) => f.hp > 0).forEach((f: Fighter) => {
        // 2026/12/02 追加(技ログ): バフの上書き(前の倍率→新しい倍率)を数える。OFFなら何もしない。
        const mergedAtkBuff = (typeof mergeBuffMultState === 'function') ? mergeBuffMultState(f.atkBuffMult, f.atkBuffTurns, skill.atkBuffMult, skill.buffTurns, 'higher') : { mult: skill.atkBuffMult, turns: skill.buffTurns || 0 };
        if (typeof window !== 'undefined' && typeof window.skillLogBuffApplied === 'function') window.skillLogBuffApplied(f.name, skill.name, 'atk', f.atkBuffMult, mergedAtkBuff.mult, mergedAtkBuff.turns);
        f.atkBuffMult = mergedAtkBuff.mult;
        f.atkBuffTurns = mergedAtkBuff.turns;
        const fMesh = findModelFor(f);
        if (fMesh && typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect(fMesh, skillElement, 'buff');
        // 2026/12/03(第14弾 di): バフを受ける側も跳ねる
        if (fMesh && typeof window.triggerSupportTargetReaction === 'function') window.triggerSupportTargetReaction(fMesh, 'buff');
      });
    }
    log('<span style="color:var(--red);">みかた全員の こうげきりょくが 上がった！</span>');
  }
  if (skill.defBuffMult) {
    if (typeof window.getAllFighters === 'function') {
      window.getAllFighters().filter((f: Fighter) => f.hp > 0).forEach((f: Fighter) => {
        // 2026/12/02 追加(技ログ): バフの上書き(前の倍率→新しい倍率)を数える。OFFなら何もしない。
        const mergedDefBuff = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(f.defBuffMult, f.defBuffTurns, skill.defBuffMult, skill.buffTurns) : { mult: skill.defBuffMult, turns: skill.buffTurns || 0 };
        if (typeof window !== 'undefined' && typeof window.skillLogBuffApplied === 'function') window.skillLogBuffApplied(f.name, skill.name, 'def', f.defBuffMult, mergedDefBuff.mult, mergedDefBuff.turns);
        f.defBuffMult = mergedDefBuff.mult;
        f.defBuffTurns = mergedDefBuff.turns;
        const fMesh = findModelFor(f);
        if (fMesh && typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect(fMesh, skillElement, 'buff');
        // 2026/12/03(第14弾 di): バフを受ける側も跳ねる
        if (fMesh && typeof window.triggerSupportTargetReaction === 'function') window.triggerSupportTargetReaction(fMesh, 'buff');
      });
    }
    log('<span style="color:var(--blue);">みかた全員が かたくなった！</span>');
  }
  if (skill.spdBuffMult) {
    if (typeof window.getAllFighters === 'function') {
      window.getAllFighters().filter((f: Fighter) => f.hp > 0).forEach((f: Fighter) => {
        // 2026/12/02 追加(技ログ): バフの上書き(前の倍率→新しい倍率)を数える。OFFなら何もしない。
        const mergedSpdBuff = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(f.spdBuffMult, f.spdBuffTurns, skill.spdBuffMult, skill.buffTurns) : { mult: skill.spdBuffMult, turns: skill.buffTurns || 0 };
        if (typeof window !== 'undefined' && typeof window.skillLogBuffApplied === 'function') window.skillLogBuffApplied(f.name, skill.name, 'spd', f.spdBuffMult, mergedSpdBuff.mult, mergedSpdBuff.turns);
        f.spdBuffMult = mergedSpdBuff.mult;
        f.spdBuffTurns = mergedSpdBuff.turns;
        const fMesh = findModelFor(f);
        if (fMesh && typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect(fMesh, skillElement, 'buff');
        // 2026/12/03(第14弾 di): バフを受ける側も跳ねる
        if (fMesh && typeof window.triggerSupportTargetReaction === 'function') window.triggerSupportTargetReaction(fMesh, 'buff');
      });
    }
    log('<span style="color:var(--purple);">みかた全員が すばやくなった！</span>');
  }

  // 2026/12/11 追加(キャラ強さ調整): 攻撃技の吸収 (lifestealPct)。与えたダメージの
  // 割合ぶん自分のHPを回復する (現行の攻撃技では未使用。デバフ技の吸収は補助側)。
  if (skill.lifestealPct && fighter.hp > 0 && fighter.hp < fighter.maxHp) {
    const totalDealt = hitPlans.reduce((sum, hp) => sum + (hp.targetDmg || 0), 0);
    const drain = Math.max(1, Math.round(totalDealt * skill.lifestealPct));
    const before = fighter.hp;
    fighter.hp = Math.min(fighter.maxHp, fighter.hp + drain);
    if (fighter.hp > before) {
      const mesh = findModelFor(fighter);
      showAllyHealPopup(fighter.hp - before, mesh);
      if (mesh && typeof window.spawnHealEffect === 'function') window.spawnHealEffect(mesh, { color: 0xc89bff });
      logHeal(fighter.name, fighter.hp - before);
      updateAllyHpList();
    }
  }

  // 2026/12/10 追加(うに大王のとげの反撃): とくぎが当たった敵ごとに1回発動する
  // (多段ヒット演出の分割表示では重ねない)。倒れた敵からは発動しない。
  if (typeof window.maybeUrchinThornCounterOnEnemyHit === 'function') {
    (aoeEnemyCoverer ? [aoeEnemyCoverer] : targets).forEach((t: BattleEnemy) => { window.maybeUrchinThornCounterOnEnemyHit(t, fighter); if (typeof window.maybeEnemyCounterStanceAttack === 'function') window.maybeEnemyCounterStanceAttack(t, fighter); });
  }

  // 2026/12/11 追加(ユーザー決定): 爆発系の技は使用者も反動でダメージを受ける。
  // 使用1回につき1回だけ (全体技でも対象数分は重ならない)。自傷では倒れずHP1で残る。
  // とげの反撃で倒れた場合は自傷を受けない (applyExplosionSelfDamageToFighter 側で hp を見る)。
  if (typeof window.applyExplosionSelfDamageToFighter === 'function') {
    window.applyExplosionSelfDamageToFighter(fighter, skill);
  }

  const defeatedTargets = targets.filter((t: BattleEnemy) => t.hp <= 0);
  if (defeatedTargets.length > 0) {
    defeatedTargets.forEach((t: BattleEnemy) => handleEnemyDefeated(t));
    if (!battleState) { battleActionVariant = 'default'; battleCameraActionLocked = false; return; }
  }
  // 2026/12/14 修正(朝までのバグ見つけ): 全体技で主対象だけ倒れると、生き残った
  // 敵への状態異常・装備デバフ・自己解除まで丸ごと消えていた。生存対象が
  // 残っている全体技では追加効果の処理へ進む(主デバフは主対象生存時のみ)。
  if ((!e || e.hp <= 0) && !(skill.aoe && targets.some((t: BattleEnemy) => t.hp > 0))) {
    await wait(Math.max(200, motionStartAt + motionTiming.durationMs - battleNow()));
    battleActionVariant = 'default';
    battleCameraActionLocked = false;
    return;
  }

  // 2026/12/02 追加(タスクC): 攻撃技についたデバフ効果も命中率で外れることがある(ダメージ自体は当たる)。
  // 2026/12/06 追加(宝箱見直し Phase 3): 専用装備の上乗せを反映したコピーで判定する (補助役と同じ)。
  const effSkillAtk: SkillDef = (typeof applySignatureSkillAdjust === 'function') ? applySignatureSkillAdjust(fighter, skill) : skill;
  const debuffHit = (typeof window.rollDebuffHit === 'function') ? window.rollDebuffHit(effSkillAtk) : true;
  // 2026/12/17 修正(夜間点検): 全体技をかばわれたとき、足止め・攻撃力
  // ダウンだけ主対象(かばわれた側)に付いていた。状態異常・装備デバフと
  // 同じく、追加効果は実際に受けたかばう役だけに付ける。
  const riderTarget = aoeEnemyCoverer || e;
  if (skill.bindTarget && riderTarget && riderTarget.hp > 0) {
    if (isDebuffImmuneTarget(riderTarget)) {
      log(`${riderTarget.type.name} には デバフが きかなかった！`);
    } else if (debuffHit) {
      riderTarget.bound = true;
      (riderTarget as any).boundTurns = Math.max((riderTarget as any).boundTurns || 0, skill.bindTurns || 1);
      // 2026/12/06 追加(同上): もちもちお守りの「ねばり」(足止めが長引くことがある)
      if (typeof rollSignatureBindSticky === 'function' && rollSignatureBindSticky(fighter)) {
        (riderTarget as any).boundSticky = true;
      }
      // loop27: 足止めだけ輪・反応が無かった(攻撃力ダウンは反応あり)
      const bindMeshAtk = (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(riderTarget) : (riderTarget as any).mesh;
      if (bindMeshAtk && typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect(bindMeshAtk, skill.effectElement || fighter.element || 'nature', 'debuff');
      if (bindMeshAtk && typeof window.triggerSupportTargetReaction === 'function') window.triggerSupportTargetReaction(bindMeshAtk, 'debuff');
      log(`${riderTarget.type.name} は からみつかれて うごけなくなった！`);
    } else {
      log(`${riderTarget.type.name} には きかなかった！`);
    }
  }
  if (skill.atkDebuffMult && riderTarget && riderTarget.hp > 0) {
    if (isDebuffImmuneTarget(riderTarget)) {
      if (!skill.bindTarget) log(`${riderTarget.type.name} には デバフが きかなかった！`);
    } else if (debuffHit) {
      // 2026/12/02 追加(技ログ): 攻撃デバフの上書き(前の倍率→新しい倍率)を数える。OFFなら何もしない。
      const mergedAtkDown = (typeof mergeBuffMultState === 'function') ? mergeBuffMultState(riderTarget.atkDebuffMult, riderTarget.atkDebuffTurns, skill.atkDebuffMult, skill.debuffTurns, 'lower') : { mult: skill.atkDebuffMult, turns: skill.debuffTurns || 0 };
      if (typeof window !== 'undefined' && typeof window.skillLogBuffApplied === 'function') window.skillLogBuffApplied(riderTarget.type.name, skill.name, 'atkDown', riderTarget.atkDebuffMult, mergedAtkDown.mult, mergedAtkDown.turns);
      riderTarget.atkDebuffMult = mergedAtkDown.mult;
      riderTarget.atkDebuffTurns = mergedAtkDown.turns;
      // 2026/12/03(第14弾 di): デバフを受けた敵も身をすくめる
      const eMesh = (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(riderTarget) : (riderTarget as any).mesh;
      // loop27: 反応だけで対象の輪が無かった
      if (eMesh && typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect(eMesh, skill.effectElement || fighter.element || 'nature', 'debuff');
      if (eMesh && typeof window.triggerSupportTargetReaction === 'function') window.triggerSupportTargetReaction(eMesh, 'debuff');
      log(`${riderTarget.type.name} の こうげきりょくが さがった！`);
    } else if (!skill.bindTarget) {
      log(`${riderTarget.type.name} には きかなかった！`);
    }
  }
  // 2026/12/03 追加(da): 新しい状態異常(こんらん・おこり・にらみ・どく)。命中率の抽選(debuffHit)に
  // 通った技だけが付与する。対象はこの技で攻撃した敵全員(倒れた敵には付かない)。
  if (debuffHit) {
    const statusTargets = (aoeEnemyCoverer ? [aoeEnemyCoverer] : targets).filter((t: BattleEnemy) => t.hp > 0);
    applySkillStatusEffects(effSkillAtk, statusTargets, true);
  }
  // 2026/12/06 追加(装備拡充): 攻撃時デバフ装備 (ねばねばエプロン) の判定。
  // この技で攻撃した生き残りの敵ごとに1回ずつ抽選する。
  if (typeof window.maybeApplyEquipDebuffOnHit === 'function') {
    (aoeEnemyCoverer ? [aoeEnemyCoverer] : targets).filter((t: BattleEnemy) => t.hp > 0).forEach((t: BattleEnemy) => window.maybeApplyEquipDebuffOnHit!(fighter, t));
  }
  if (skill.cleanseSelf) {
    let cleanseSelfChangedAny = false; // loop30: 誰も解けていないのに「もとにもどった」と出ていた
    if (typeof window.getAllFighters === 'function') {
      window.getAllFighters().forEach((f: Fighter) => {
        // loop27: 実際に解けた味方だけに緑の光と反応を出す(範囲は従来どおり。
        // 浄化技のcleanseはloop26で反応まで揃えたが、こちらは無動作だった)。
        const changedCleanseSelf = (f.atkDebuffTurns || 0) > 0 || !!f.bound || (f.boundTurns || 0) > 0;
        f.atkDebuffTurns = 0; f.atkDebuffMult = 1; f.bound = false; f.boundTurns = 0;
        if (changedCleanseSelf && f.hp > 0) {
          cleanseSelfChangedAny = true;
          const cleanseMesh = findModelFor(f);
          if (cleanseMesh && typeof window.spawnHealEffect === 'function') window.spawnHealEffect(cleanseMesh, { color: 0xa8f0c8 });
          if (cleanseMesh && typeof window.triggerSupportTargetReaction === 'function') window.triggerSupportTargetReaction(cleanseMesh, 'buff');
        }
      });
    }
    log(cleanseSelfChangedAny ? 'みかた全員の からだの へんかが もとにもどった！' : 'からだの へんかは なかった！');
  }
  // loop27: 足止め・攻撃力ダウン・状態異常・浄化のバッジをその場で反映する
  updateHpBar(); // loop27
  updateAllyHpList();

  // 着弾のアップを少し見せてから通常のカメラへ戻る(カット割りが無いときは従来どおり)
  const impactHoldMs = (typeof window.cineIsActive === 'function' && window.cineIsActive()) ? 520 : 180;
  await wait(Math.max(impactHoldMs, motionStartAt + motionTiming.durationMs - battleNow()));
  battleActionVariant = 'default';
  battleCameraActionLocked = false;
}

/**
 * 仲間になったボス専用のとくぎ。(2026/08/14 追加)
 */
async function executeBossUltimateSkill(fighter: Fighter): Promise<void> {
  const preUltImpairment = (typeof window.checkFreshnessImpairment === 'function') ? window.checkFreshnessImpairment(fighter) : null;
  if (preUltImpairment && (preUltImpairment.failed || preUltImpairment.missed)) {
    if (typeof window.showAllyModel === 'function') window.showAllyModel(fighter, true);
    log(`<span style="color:var(--dark);">${escapeHtml(fighter.name)} は ${preUltImpairment.reasonText}</span>`);
    await wait(500);
    return;
  }
  if (preUltImpairment && preUltImpairment.flavorText) {
    log(`<span style="color:#a08a3a;">${escapeHtml(fighter.name)} は ${preUltImpairment.flavorText}</span>`);
  }

  // 2026/12/04 変更(海賊ステージ作り替え): 必殺技専用の名前(ultimateName)があればそちらを出す
  // (仲間になったカビカビ船長の必殺技も「カビの大砲」になる。敵側の performBossUltimateCore と同じ)。
  const moveName = (fighter.typeRef && (fighter.typeRef as any).ultimateName as string) || (fighter.typeRef && fighter.typeRef.moveName as string) || `${fighter.name}の とくぎ`;
  const ultElement: ElementKey = fighter.element || 'nature';
  const baseSkill = window.ELEMENT_SKILLS ? window.ELEMENT_SKILLS[ultElement] : null;
  // 2026/12/13 追加(ユーザー指示): 必殺技の消費もレベル帯で増える。
  // パネル表示 (getFighterSkillInfo の捕獲ボス分岐) と同じ定義で決める。
  const mpCost = (typeof window.skillMpCostForLevel === 'function')
    ? window.skillMpCostForLevel((baseSkill && baseSkill.mpCost) || 12, fighter.level || 1)
    : ((baseSkill && baseSkill.mpCost) || 12);
  fighter.mp = Math.max(0, (fighter.mp || 0) - mpCost);
  updateAllyHpList();

  const model = findModelFor(fighter);
  if (typeof window.showAllyModel === 'function') window.showAllyModel(fighter, true);

  if (typeof window.setBattleCameraMode === 'function') window.setBattleCameraMode('action');
  battleCameraActionLocked = true;

  /* ---------- 1幕: 使い手へスナップカットして「ため」をしっかり見せる ---------- */
  if (typeof window.focusCameraOnSkill === 'function') window.focusCameraOnSkill(fighter);
  const ultCineMotion = ((fighter.typeRef && fighter.typeRef.ultimateMotion) as string | undefined) === 'breath' ? 'breath' : 'bodyslam';
  const ultCineInfo = { name: fighter.name, motion: ultCineMotion, element: ultElement };
  if (typeof window.cineCut === 'function') window.cineCut('face', { ...ultCineInfo, caster: model, dur: 900 });
  logAction(fighter.name, moveName);
  if (typeof window.triggerSkillCutIn === 'function') window.triggerSkillCutIn(fighter, moveName, ultElement, true);
  if (typeof window.triggerSkillBurst === 'function') window.triggerSkillBurst(ultElement);
  if (typeof window.spawnSkillChargeEffect === 'function') window.spawnSkillChargeEffect(model, ultElement);

  await wait(1050);
  if (!battleState) { battleActionVariant = 'default'; battleCameraActionLocked = false; return; }

  /* ---------- 2幕: 後ろからの広い画へ切り替えて全体攻撃を着弾させる ---------- */
  battleActionVariant = 'backWide';
  // 2カット目 = 横から追う(2幕のワイドの代わり。回り込みながら技の発動を映す)
  if (typeof window.cineCut === 'function') {
    const firstEnemy = battleState.enemies.find((en: BattleEnemy) => en.hp > 0);
    window.cineCut('side', { ...ultCineInfo, caster: model, target: (firstEnemy && typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(firstEnemy) : null, dur: 1100 });
  }
  await wait(430); // 自分ズームから敵へ焦点を移した直後の間
  if (!battleState) { battleActionVariant = 'default'; battleCameraActionLocked = false; return; }

  const ultimateMotion = (fighter.typeRef && fighter.typeRef.ultimateMotion) as string | undefined;
  const bodyMotionType = ultimateMotion === 'breath' ? 'breath'
    : (ultimateMotion && window.ULTIMATE_WEAPON_CONFIGS ? window.ULTIMATE_WEAPON_CONFIGS[ultimateMotion].style : 'bodyslam');
  if (typeof window.triggerAttackMotion === 'function') {
    window.triggerAttackMotion(model, { x: 0, z: -1 }, bodyMotionType, {
      element: ultElement,
      bossUltimate: true,
      bossMotion: ultimateMotion || bodyMotionType,
    });
  }
  if (ultimateMotion === 'breath') {
    // 2026/12/02 追加(ブレス薙ぎ払い): 直線ビームはやめて、敵の列を薙ぎ払うブレスにする。
    // 薙ぎ払いは下のダメージのループの直前で出す(先端とダメージのタイミングを合わせるため)。
  } else if (ultimateMotion) {
    if (typeof window.spawnUltimateWeaponFX === 'function') window.spawnUltimateWeaponFX(model, ultimateMotion as any, { x: 0, z: -1 });
  }
  battleActionVariant = 'backWide';

  const allyUltTotalMs  = (typeof window.getAttackMotionDuration === 'function') ? window.getAttackMotionDuration(bodyMotionType, false) : 1800;
  const allyUltStrikeMs = (typeof window.getAttackMotionStrikeDelay === 'function') ? window.getAttackMotionStrikeDelay(bodyMotionType, false) : 650;
  await wait(allyUltStrikeMs);
  if (!battleState) { battleActionVariant = 'default'; battleCameraActionLocked = false; return; }

  const typeRef = fighter.typeRef || {};
  // 2026/12/11 追加(キャラ強さ調整): 味方必殺の専用パラメータ (ally*)。
  // 敵側の必殺 (battle-ui.ts) は従来のフィールドだけを読むため、敵の強さは不変。
  const allyNum = (key: string, fallback: number): number => {
    const v = (typeRef as any)[key];
    return typeof v === 'number' ? v : fallback;
  };
  const targets = battleState.enemies.filter((en: BattleEnemy) => en.hp > 0);
  // 2026/12/14 修正(朝までのバグ見つけ): 味方必殺もアリーナ敵のかばうを
  // 素通りしていた。他者の分は coverMult でかばう役へ集約し、追加効果も
  // かばう役だけに付く形にそろえる(全体技・逆方向と同じ)。
  const ultEnemyCoverer: BattleEnemy | null = targets.length > 1
    ? (targets.find((t: BattleEnemy) => ((t as any).coverTurns || 0) > 0 && t.hp > 0) || null) : null;
  let ultCoverPending = 0;
  // 2026/12/16 修正(loop6): 集約分はその場でかばう役本人へ当て、倒れた時点で
  // 集約を打ち切って以降は各自が受ける(表示だけ最後にまとめる)。追加効果は
  // 実際に直接当たった生存者へ。敵ボス必殺・龍・アリーナ全体技と同じ扱い。
  const ultEnemyDirectTargets: BattleEnemy[] = [];
  if (ultEnemyCoverer) log(`<span style="color:var(--blue); font-weight:bold;">${escapeHtml(ultEnemyCoverer.type.name)} が みんなを かばった！</span>`);
  let totalDmg = 0;
  // 3カット目 = 着弾のアップ(敵の列ぜんぶ)
  if (typeof window.cineCut === 'function') {
    const ultHitMeshes = targets.map((t: BattleEnemy) => (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(t) : t.mesh).filter(Boolean);
    window.cineCut('impact', { ...ultCineInfo, caster: model, targets: ultHitMeshes, power: 1.5, dur: 900 });
  }
  // 2026/12/02 追加(ブレス薙ぎ払い): ブレスの必殺技は光のブレスが敵の列を横に薙ぎ払い、
  // 通った順にダメージの数字が出る(ボス側の必殺技と同じ流れ)。
  // 1人あたり 280ms の間をあけるので、数字が1人ずつ順番に出る。
  const isAllyBreathUlt = ultimateMotion === 'breath';
  const allyBreathSweepMs = 280;
  if (isAllyBreathUlt && typeof window.spawnBreathSweepFX === 'function') {
    const sweepTargets = targets.map((t: BattleEnemy) => (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(t) : t.mesh).filter(Boolean);
    window.spawnBreathSweepFX(model, ultElement, sweepTargets, allyBreathSweepMs, { x: 0, z: -1 });
  }
  // 2026/12/02 追加(武器の薙ぎ払い): 武器の必殺技も、斬撃・衝撃波が敵の列をなぞって
  // 通った順にダメージの数字が出る。ブレスと同じ流れで、間は少し短め(220ms)。
  const allyWeaponStyle = (ultimateMotion && window.ULTIMATE_WEAPON_CONFIGS && window.ULTIMATE_WEAPON_CONFIGS[ultimateMotion])
    ? window.ULTIMATE_WEAPON_CONFIGS[ultimateMotion].style : null;
  const isAllyWeaponUlt = !isAllyBreathUlt && !!allyWeaponStyle;
  const allyWeaponSweepMs = 220;
  if (isAllyWeaponUlt && !(typeof (window as any).isNoWeaponBossMesh === 'function' && (window as any).isNoWeaponBossMesh(model)) && typeof window.spawnWeaponSweepFX === 'function') { // 武器なしボスは軌跡を出さない(間隔は従来どおり)
    const sweepTargets = targets.map((t: BattleEnemy) => (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(t) : t.mesh).filter(Boolean);
    window.spawnWeaponSweepFX(ultElement, sweepTargets, allyWeaponSweepMs, allyWeaponStyle, { x: 0, z: -1 });
  }
  let ultHitIndex = 0;
  for (const target of targets) {
    if (target.hp <= 0) continue;
    const ultIdx = ultHitIndex++;
    let dmg = Math.max(1, Math.round(fighter.atk * (0.9 + Math.random() * 0.3)));
    if ((fighter.atkDebuffTurns || 0) > 0) dmg = Math.round(dmg * (fighter.atkDebuffMult ?? 1));
    if ((fighter.atkBuffTurns || 0) > 0) dmg = Math.round(dmg * (fighter.atkBuffMult ?? 1));
    // 2026/12/03 追加(バグ修正の弾・B4): おこりの味方はこうげき力が上がる(既定1.3倍)。
    if ((fighter.angerTurns || 0) > 0) dmg = Math.round(dmg * (fighter.angerAtkMult ?? 1.3));
    if (typeof window.getFreshnessAtkMult === 'function') dmg = Math.round(dmg * window.getFreshnessAtkMult(fighter));
    if (typeof window.getPartyFormationBonusMult === 'function') dmg = Math.round(dmg * window.getPartyFormationBonusMult(fighter));

    let isCrit = false;
    if (typeRef.ultimateEffect === 'crit' && Math.random() < allyNum('allyCritChance', (typeRef.critChance as number) || 0.28)) {
      isCrit = true;
      dmg = Math.round(dmg * allyNum('allyCritMult', (typeRef.critMult as number) || 1.7));
    }
    // 2026/12/11 追加(キャラ強さ調整): 防御無視の必殺の味方専用威力倍率
    if (typeRef.ultimateEffect === 'trueDamage') {
      dmg = Math.round(dmg * allyNum('allyUltimateDmgMult', 1));
    }
    // 2026/09/09 追加: おにぎりロード(onigiriRain)の威力補正を仲間版にも反映
    if (typeRef.ultimateEffect === 'onigiriRain') {
      dmg = Math.round(dmg * ((typeRef.ultimateDmgMult as number) || 1.7));
    }
    // 2026/09/08 追加: 相手ボスの自己ぼうぎょ上昇(guardUp)状態を反映(trueDamageは無視して押し切る)
    if (typeRef.ultimateEffect !== 'trueDamage' && (target.defBuffTurns || 0) > 0) dmg = Math.round(dmg * (target.defBuffMult ?? 1));

    if (ultEnemyCoverer && target !== ultEnemyCoverer && ultEnemyCoverer.hp > 0) {
      const coveredDmg = Math.max(1, Math.round(dmg * (((ultEnemyCoverer as any).coverMult as number) ?? 0.7)));
      ultEnemyCoverer.hp -= coveredDmg;
      ultCoverPending += coveredDmg;
      totalDmg += coveredDmg;
      await wait(isAllyBreathUlt ? allyBreathSweepMs : isAllyWeaponUlt ? allyWeaponSweepMs : 70);
      continue;
    }
    ultEnemyDirectTargets.push(target);
    target.hp -= dmg;
    totalDmg += dmg;
    // 2026/12/02 追加(技ログ): 仲間の必殺技は logDamage を通らないので、ここで技ごとに数える。OFFなら何もしない。
    if (typeof window !== 'undefined' && typeof window.skillLogRecordHit === 'function') window.skillLogRecordHit(fighter.name, target.type.name, dmg, { crit: isCrit, skill: moveName });
    if (isCrit) log(`<span style="color:var(--red);">✦ 会心の一撃！ ${target.type.name}に 大ダメージ！</span>`);
    const tMesh = (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(target) : target.mesh;
    // 2026/12/11 修正(音の仕上げ): 薙ぎ払い(220〜280ms間隔)は着弾ごとに鳴らすが、
    // 一斉着弾(70ms間隔)は大きな打撃音が重なるため2体目以降を無音にする
    if (typeof window.triggerHitReaction === 'function') window.triggerHitReaction(tMesh, { big: true, muteSe: ultIdx > 0 && !isAllyBreathUlt && !isAllyWeaponUlt, sourceMesh: model });
    if (typeof window.spawnElementEffect === 'function') window.spawnElementEffect(tMesh, ultElement, { skill: true, sourceMesh: model });
    // 2026/12/09 修正(実機動画の指摘対応): 全体攻撃の数字は受けた敵の位置に出し、名前を付ける
    if (typeof window.showDamagePopup === 'function') window.showDamagePopup(dmg, true, false, 'enemy', isCrit, tMesh, true, '', target.type.name, target.hp <= 0);
    // 2026/12/02 追加(ブレス・武器の薙ぎ払い): ブレスと武器の必殺技は1人ずつ間をあけて当てる
    // (薙ぎ払いの先端と合わせる)。それ以外は今まで通り 70ms。
    await wait(isAllyBreathUlt ? allyBreathSweepMs : isAllyWeaponUlt ? allyWeaponSweepMs : 70);
  }

  if (ultEnemyCoverer && ultCoverPending > 0) {
    // 集約分は既に本人へ当て済み。ここは表示だけ(倒れていても消さない)
    const coverMesh = (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(ultEnemyCoverer) : ultEnemyCoverer.mesh;
    if (typeof window.triggerHitReaction === 'function') window.triggerHitReaction(coverMesh, { big: true, sourceMesh: model });
    if (typeof window.showDamagePopup === 'function') window.showDamagePopup(ultCoverPending, true, false, 'enemy', false, coverMesh, true, '', ultEnemyCoverer.type.name, ultEnemyCoverer.hp <= 0);
    logDamage(ultEnemyCoverer.type.name, ultCoverPending, false);
  }
  updateHpBar();

  // 2026/09/08 追加: 仲間になったボスの必殺技でも、敵側だった時と同じ追加効果を発動できるようにする
  const allySurvivors = ultEnemyDirectTargets.filter((t: BattleEnemy) => t.hp > 0);
  // 2026/12/10 変更(阻害の確率化): 必殺の阻害は対象ごとに50%で判定する(以前は全員に確定)。
  // 外れた相手には「きかなかった！」を出す。敵側の必殺も同じ判定 (battle-ui.ts)。
  const rollUltDebuff = (): boolean => (typeof window.rollUltimateDebuff === 'function') ? window.rollUltimateDebuff() : Math.random() < 0.35;
  if (typeRef.ultimateEffect === 'debuff') {
    // 2026/09/09 追加: カニ衛兵隊長・参の「こうげきダウン」を仲間版にも反映
    let ultHitCount = 0;
    allySurvivors.forEach((t: BattleEnemy) => {
      if (isDebuffImmuneTarget(t)) { log(`${t.type.name} には デバフが きかなかった！`); return; }
      if (!rollUltDebuff()) { log(`${t.type.name} には きかなかった！`); return; }
      ultHitCount++;
      // 2026/12/02 追加(技ログ): 攻撃デバフの上書き(前の倍率→新しい倍率)を数える。OFFなら何もしない。
      const mergedUltAtkDown = (typeof mergeBuffMultState === 'function') ? mergeBuffMultState(t.atkDebuffMult, t.atkDebuffTurns, allyNum('allyDebuffAtkMult', (typeRef.debuffAtkMult as number) || 0.7), allyNum('allyDebuffTurns', (typeRef.debuffTurns as number) || 2), 'lower') : { mult: allyNum('allyDebuffAtkMult', (typeRef.debuffAtkMult as number) || 0.7), turns: allyNum('allyDebuffTurns', (typeRef.debuffTurns as number) || 2) };
      if (typeof window !== 'undefined' && typeof window.skillLogBuffApplied === 'function') window.skillLogBuffApplied(t.type.name, moveName, 'atkDown', t.atkDebuffMult, mergedUltAtkDown.mult, mergedUltAtkDown.turns);
      t.atkDebuffMult  = mergedUltAtkDown.mult;
      t.atkDebuffTurns = mergedUltAtkDown.turns;
      // loop27: 追加効果が当たった対象に輪が無かった(敵必殺と対で追加)
      if (typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect((typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(t) : (t as any).mesh, ultElement, 'debuff');
    });
    if (ultHitCount > 0) log(`<span style="color:var(--dark);">てきの こうげきりょくが さがった！</span>`);
  } else if (typeRef.ultimateEffect === 'defDown') {
    // 2026/09/09 追加: カニ衛兵隊長・弐の「ぼうぎょダウン」を仲間版にも反映
    let ultHitCount = 0;
    allySurvivors.forEach((t: BattleEnemy) => {
      if (isDebuffImmuneTarget(t)) { log(`${t.type.name} には デバフが きかなかった！`); return; }
      if (!rollUltDebuff()) { log(`${t.type.name} には きかなかった！`); return; }
      ultHitCount++;
      // 2026/12/02 追加(技ログ): 防御デバフの上書き(前の倍率→新しい倍率)を数える。OFFなら何もしない。
      const mergedUltDefDown = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(t.defBuffMult, t.defBuffTurns, allyNum('allyDebuffDefMult', (typeRef.debuffDefMult as number) || 1.4), allyNum('allyDebuffTurns', (typeRef.debuffTurns as number) || 2)) : { mult: allyNum('allyDebuffDefMult', (typeRef.debuffDefMult as number) || 1.4), turns: allyNum('allyDebuffTurns', (typeRef.debuffTurns as number) || 2) };
      if (typeof window !== 'undefined' && typeof window.skillLogBuffApplied === 'function') window.skillLogBuffApplied(t.type.name, moveName, 'defDown', t.defBuffMult, mergedUltDefDown.mult, mergedUltDefDown.turns);
      t.defBuffMult  = mergedUltDefDown.mult;
      t.defBuffTurns = mergedUltDefDown.turns;
      if (typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect((typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(t) : (t as any).mesh, ultElement, 'debuff');
    });
    if (ultHitCount > 0) log(`<span style="color:var(--dark);">てきの ぼうぎょりょくが さがった！</span>`);
  } else if (typeRef.ultimateEffect === 'spdDown') {
    // 2026/09/09 追加: ココナッツ大将軍の「すばやさダウン」を仲間版にも反映
    let ultHitCount = 0;
    allySurvivors.forEach((t: BattleEnemy) => {
      if (isDebuffImmuneTarget(t)) { log(`${t.type.name} には デバフが きかなかった！`); return; }
      if (!rollUltDebuff()) { log(`${t.type.name} には きかなかった！`); return; }
      ultHitCount++;
      // 2026/12/02 追加(技ログ): すばやさデバフの上書き(前の倍率→新しい倍率)を数える。OFFなら何もしない。
      const mergedUltSpdDown = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(t.spdBuffMult, t.spdBuffTurns, allyNum('allyDebuffSpdMult', (typeRef.debuffSpdMult as number) || 0.6), allyNum('allyDebuffTurns', (typeRef.debuffTurns as number) || 2)) : { mult: allyNum('allyDebuffSpdMult', (typeRef.debuffSpdMult as number) || 0.6), turns: allyNum('allyDebuffTurns', (typeRef.debuffTurns as number) || 2) };
      if (typeof window !== 'undefined' && typeof window.skillLogBuffApplied === 'function') window.skillLogBuffApplied(t.type.name, moveName, 'spd', t.spdBuffMult, mergedUltSpdDown.mult, mergedUltSpdDown.turns);
      t.spdBuffMult  = mergedUltSpdDown.mult;
      t.spdBuffTurns = mergedUltSpdDown.turns;
      if (typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect((typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(t) : (t as any).mesh, ultElement, 'debuff');
    });
    if (ultHitCount > 0) log(`<span style="color:var(--dark);">てきの すばやさが さがった！</span>`);
  } else if (typeRef.ultimateEffect === 'poison' || typeRef.ultimateEffect === 'burn') {
    const isBurn = typeRef.ultimateEffect === 'burn';
    const label  = (typeRef.dotLabel as string) || (isBurn ? 'やけど' : 'どく');
    let ultHitCount = 0;
    allySurvivors.forEach((t: BattleEnemy) => {
      if (isDebuffImmuneTarget(t)) { log(`${t.type.name} には デバフが きかなかった！`); return; }
      if (!rollUltDebuff()) { log(`${t.type.name} には きかなかった！`); return; }
      ultHitCount++;
      t.dotTurns      = allyNum('allyDotTurns', (typeRef.dotTurns as number) || 3);
      t.dotPctPerTurn = allyNum('allyDotPctPerTurn', (typeRef.dotPctPerTurn as number) || 0.06);
      t.dotLabel      = label;
      t.dotColorVar   = isBurn ? '--red' : '--defend';
      if (typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect((typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(t) : (t as any).mesh, ultElement, 'debuff');
    });
    if (ultHitCount > 0) log(`<span style="color:var(${isBurn ? '--red' : '--defend'});">てきが 「${label}」状態になった！</span>`);
  } else if (typeRef.ultimateEffect === 'doubleStrike' && allySurvivors.length > 0) {
    log(`<span style="color:var(--red);">たたみかける ふりきり追撃！</span>`);
    for (const target of allySurvivors) {
      if (target.hp <= 0) continue;
      let followDmg = Math.max(1, Math.round(fighter.atk * allyNum('allyFollowUpMult', 0.45) * (0.9 + Math.random() * 0.3)));
      // 2026/12/03 追加(バグ修正の弾・B4): おこりの味方はこうげき力が上がる(既定1.3倍)。必殺技の追撃も同じ。
      if ((fighter.angerTurns || 0) > 0) followDmg = Math.round(followDmg * (fighter.angerAtkMult ?? 1.3));
      // 2026/12/03 修正(第1周QA): 追撃にも本撃と同じ倍率を入れる(攻撃デバフ・自己攻撃バフ・
      // 鮮度・編成ボーナス・相手の防御バフ)。前はおこりだけで、状態が追撃に反映されていなかった。
      if ((fighter.atkDebuffTurns || 0) > 0) followDmg = Math.round(followDmg * (fighter.atkDebuffMult ?? 1));
      if ((fighter.atkBuffTurns || 0) > 0) followDmg = Math.round(followDmg * (fighter.atkBuffMult ?? 1));
      if (typeof window.getFreshnessAtkMult === 'function') followDmg = Math.round(followDmg * window.getFreshnessAtkMult(fighter));
      if (typeof window.getPartyFormationBonusMult === 'function') followDmg = Math.round(followDmg * window.getPartyFormationBonusMult(fighter));
      // doubleStrike の必殺技は trueDamage ではないので、防御バフは通常どおり効く
      if ((target.defBuffTurns || 0) > 0) followDmg = Math.round(followDmg * (target.defBuffMult ?? 1));
      target.hp -= followDmg;
      totalDmg += followDmg;
      // 2026/12/02 追加(技ログ): 追撃は logDamage を通らないので、ここで技ごとに数える。OFFなら何もしない。
      if (typeof window !== 'undefined' && typeof window.skillLogRecordHit === 'function') window.skillLogRecordHit(fighter.name, target.type.name, followDmg, { skill: moveName + '（追撃）' });
      const tMesh2 = (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(target) : target.mesh;
      if (typeof window.triggerHitReaction === 'function') window.triggerHitReaction(tMesh2, { sourceMesh: model });
      if (typeof window.showDamagePopup === 'function') window.showDamagePopup(followDmg, false, false, 'enemy', false, tMesh2, false, '', '', target.hp <= 0);
      await wait(60);
    }
    updateHpBar();
  } else if (typeRef.ultimateEffect === 'bind' && allySurvivors.length > 0) {
    // 2026/12/10 変更(阻害の確率化): 拘束は選ばれた1体への60%判定 (以前は確定)。
    const boundTarget = allySurvivors[Math.floor(Math.random() * allySurvivors.length)]!;
    const bindHit = (typeof window.rollUltimateBind === 'function') ? window.rollUltimateBind() : Math.random() < 0.4;
    if (isDebuffImmuneTarget(boundTarget)) {
      log(`${boundTarget.type.name} には デバフが きかなかった！`);
    } else if (bindHit) {
      boundTarget.bound = true;
      if (typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect((typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(boundTarget) : (boundTarget as any).mesh, ultElement, 'debuff');
      log(`<span style="color:var(--dark);">${boundTarget.type.name} は 根っこに からみつかれて 動けない！</span>`);
    } else {
      log(`${boundTarget.type.name} には きかなかった！`);
    }
  } else if (typeRef.ultimateEffect === 'sleep') {
    const sleepChance = allyNum('allySleepChance', (typeRef.sleepChance as number) || 0.28);
    const sleepers = allySurvivors.filter((t: BattleEnemy) => !isDebuffImmuneTarget(t) && Math.random() < sleepChance);
    if (allySurvivors.some((t: BattleEnemy) => isDebuffImmuneTarget(t))) {
      allySurvivors.filter((t: BattleEnemy) => isDebuffImmuneTarget(t))
        .forEach((t: BattleEnemy) => log(`${t.type.name} には デバフが きかなかった！`));
    }
    sleepers.forEach((t: BattleEnemy) => {
      t.bound = true;
      if (typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect((typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(t) : (t as any).mesh, ultElement, 'debuff');
    });
    // 2026/12/15 修正(残り点検): 一部だけ眠っても「全員」と出ていた
    if (sleepers.length > 0 && sleepers.length >= allySurvivors.length) log(`<span style="color:var(--dark);">てき 全員に ねむけが おそいかかった！</span>`);
    else sleepers.forEach((t: BattleEnemy) => log(`<span style="color:var(--dark);">${escapeHtml(t.type.name)} は ねむってしまった！</span>`));
  } else if (typeRef.ultimateEffect === 'lifesteal') {
    const stealPct = (typeRef.lifestealPct as number) || 0.5;
    const healAmt = Math.max(1, Math.round(totalDmg * stealPct));
    const hpBeforeHeal = fighter.hp;
    fighter.hp = Math.min(fighter.maxHp, fighter.hp + healAmt);
    // 2026/12/08 修正(夜間監査): HP上限で削られた分を除き、実際に回復した分を表示する
    const actualHeal = fighter.hp - hpBeforeHeal;
    // 2026/12/02 追加(技ログ): 吸収による回復を数える。OFFなら何もしない。
    if (typeof window !== 'undefined' && typeof window.skillLogRecordHeal === 'function') window.skillLogRecordHeal(fighter.name, fighter.name, actualHeal, { skill: moveName });
    updateAllyHpList();
    // loop27: 吸収回復の紫の光が無かった(支援技・アリーナの吸収は光が出る)
    if (actualHeal > 0 && model && typeof window.spawnHealEffect === 'function') window.spawnHealEffect(model, { color: 0xc89bff });
    showAllyHealPopup(actualHeal, (typeof findModelFor === 'function') ? findModelFor(fighter) : null);
    if (actualHeal > 0) log(`<span style="color:var(--defend);">${escapeHtml(fighter.name)} は 力を吸いとり ${actualHeal} かいふくした！</span>`);
    else log(`<span style="color:var(--defend);">${escapeHtml(fighter.name)} は 力を吸いとったが、HPは まんたんだ！</span>`);
  } else if (typeRef.ultimateEffect === 'guardUp') {
    // 2026/12/02 追加(技ログ): 自己防御バフの上書き(前の倍率→新しい倍率)を数える。OFFなら何もしない。
    const mergedGuardUp = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(fighter.defBuffMult, fighter.defBuffTurns, (typeRef.selfDefBuffMult as number) || 0.6, (typeRef.selfBuffTurns as number) || 3) : { mult: (typeRef.selfDefBuffMult as number) || 0.6, turns: (typeRef.selfBuffTurns as number) || 3 };
    if (typeof window !== 'undefined' && typeof window.skillLogBuffApplied === 'function') window.skillLogBuffApplied(fighter.name, moveName, 'def', fighter.defBuffMult, mergedGuardUp.mult, mergedGuardUp.turns);
    fighter.defBuffMult  = mergedGuardUp.mult;
    fighter.defBuffTurns = mergedGuardUp.turns;
    if (typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect(model, ultElement, 'buff');
    log(`<span style="color:var(--blue);">${escapeHtml(fighter.name)} は 大盾を構え、ぼうぎょりょくが 上がった！</span>`);
  } else if (typeRef.ultimateEffect === 'selfBuff') {
    // 2026/12/02 追加(技ログ): 自己攻撃バフの上書き(前の倍率→新しい倍率)を数える。OFFなら何もしない。
    const mergedSelfBuff = (typeof mergeBuffMultState === 'function') ? mergeBuffMultState(fighter.atkBuffMult, fighter.atkBuffTurns, (typeRef.selfAtkBuffMult as number) || 1.35, (typeRef.selfBuffTurns as number) || 2, 'higher') : { mult: (typeRef.selfAtkBuffMult as number) || 1.35, turns: (typeRef.selfBuffTurns as number) || 2 };
    if (typeof window !== 'undefined' && typeof window.skillLogBuffApplied === 'function') window.skillLogBuffApplied(fighter.name, moveName, 'atk', fighter.atkBuffMult, mergedSelfBuff.mult, mergedSelfBuff.turns);
    fighter.atkBuffMult  = mergedSelfBuff.mult;
    fighter.atkBuffTurns = mergedSelfBuff.turns;
    if (typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect(model, ultElement, 'buff');
    log(`<span style="color:var(--red);">${escapeHtml(fighter.name)} は 閃光を まとい、こうげきりょくが 上がった！</span>`);
  } else if (typeRef.ultimateEffect === 'dispel') {
    // 2026/09/11 修正: 敵側(battle-ui.ts)はatk/def/spd/critの4種すべてを打ち消すのに対し、
    // 仲間側はatk/defの2種しか打ち消していない食い違いがあったため揃えた。
    // 2026/12/10 変更(阻害の確率化): 強化打ち消しも対象ごとに50%で判定する。
    let dispelHitCount = 0;
    allySurvivors.forEach((t: BattleEnemy) => {
      if (!rollUltDebuff()) { log(`${t.type.name} には きかなかった！`); return; }
      // loop30: 命中しただけで、打ち消せる強化が誰にも無くても「打ち消された」と出ていた。
      // 防御/速度はデバフ方向(被ダメ増・遅い)を強化と数えない(状態の消去自体は従来どおり)。
      const hadUltBuffAlly = (t.atkBuffTurns || 0) > 0 || ((t.defBuffTurns || 0) > 0 && (t.defBuffMult ?? 1) < 1) || ((t.spdBuffTurns || 0) > 0 && (t.spdBuffMult ?? 1) > 1) || (t.critBuffTurns || 0) > 0;
      if (hadUltBuffAlly) dispelHitCount++;
      if (hadUltBuffAlly && typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect((typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(t) : (t as any).mesh, ultElement, 'debuff');
      // 2026/12/16 修正(判断待ち対応): 打ち消しは強化方向だけ消す(デバフは残す)
      t.atkBuffTurns = 0; t.atkBuffMult = 1;
      if ((t.defBuffMult ?? 1) < 1) { t.defBuffTurns = 0; t.defBuffMult = 1; }
      if ((t.spdBuffMult ?? 1) > 1) { t.spdBuffTurns = 0; t.spdBuffMult = 1; }
      t.critBuffTurns = 0; t.critBuffPct = 0; t.sakuramochiBuffTurns = 0;
    });
    if (dispelHitCount > 0) log(`<span style="color:var(--dark);">てきの 強化効果が 打ち消された…</span>`);
    else log('打ち消せる 強化効果は なかった！');
    // 2026/12/11 追加(キャラ強さ調整): あおカニ大王は打ち消しに加えてすばやさも下げる
    const ultSpdDownMult = allyNum('allyUltimateSpdDownMult', 0);
    if (ultSpdDownMult > 0) {
      let spdHitCount = 0;
      allySurvivors.forEach((t: BattleEnemy) => {
        if (isDebuffImmuneTarget(t)) { log(`${t.type.name} には デバフが きかなかった！`); return; }
        if (!rollUltDebuff()) return;
        spdHitCount++;
        const mergedUltSpd = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(t.spdBuffMult, t.spdBuffTurns, ultSpdDownMult, allyNum('allyUltimateSpdDownTurns', 2)) : { mult: ultSpdDownMult, turns: allyNum('allyUltimateSpdDownTurns', 2) };
        t.spdBuffMult = mergedUltSpd.mult;
        t.spdBuffTurns = mergedUltSpd.turns;
        if (typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect((typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(t) : (t as any).mesh, ultElement, 'debuff');
      });
      if (spdHitCount > 0) log(`<span style="color:var(--dark);">てきの すばやさが さがった！</span>`);
    }
  }
  // 2026/12/11 追加(キャラ強さ調整): カニ衛兵隊長・壱は自分の守りに加えて
  // みかた全員の守りも少し上げる
  if (typeRef.ultimateEffect === 'guardUp') {
    const partyDefMult = allyNum('allyUltimatePartyDefMult', 0);
    if (partyDefMult > 0 && typeof window.getAllFighters === 'function') {
      window.getAllFighters().filter((f: Fighter) => f.hp > 0).forEach((f: Fighter) => {
        const mergedPartyDef = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(f.defBuffMult, f.defBuffTurns, partyDefMult, allyNum('allyUltimatePartyDefTurns', 2)) : { mult: partyDefMult, turns: allyNum('allyUltimatePartyDefTurns', 2) };
        f.defBuffMult = mergedPartyDef.mult;
        f.defBuffTurns = mergedPartyDef.turns;
        const partyDefMesh = findModelFor(f);
        if (partyDefMesh && partyDefMesh !== model && typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect(partyDefMesh, ultElement, 'buff');
        if (partyDefMesh && partyDefMesh !== model && typeof window.triggerSupportTargetReaction === 'function') window.triggerSupportTargetReaction(partyDefMesh, 'buff');
      });
      log(`<span style="color:var(--blue);">みかた全員の 守りが 上がった！</span>`);
    }
  }

  // 2026/12/03 追加(da): 必殺技の追加効果(こんらん・おこり)。既存の ultimateEffect とは
  // 別枠で、対応するボスだけが確率で付与する。生存している敵が対象。
  const ultConfuseChance = allyNum('allyUltimateConfuseChance', (typeRef.ultimateConfuseChance as number) || 0);
  if (ultConfuseChance > 0 && allySurvivors.length > 0) {
    const confused = allySurvivors.filter((t: BattleEnemy) => !isDebuffImmuneTarget(t) && Math.random() < ultConfuseChance);
    if (allySurvivors.some((t: BattleEnemy) => isDebuffImmuneTarget(t))) {
      allySurvivors.filter((t: BattleEnemy) => isDebuffImmuneTarget(t))
        .forEach((t: BattleEnemy) => log(`${t.type.name} には デバフが きかなかった！`));
    }
    confused.forEach((t: BattleEnemy) => {
      t.confuseTurns = (typeRef.ultimateConfuseTurns as number) || 2;
      if (typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect((typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(t) : (t as any).mesh, ultElement, 'debuff');
    });
    if (confused.length > 0) log(`<span style="color:var(--purple);">${confused.map(t => t.type.name).join('、')} は こんらんした！</span>`);
  }
  const ultAngerChance = (typeRef.ultimateAngerChance as number) || 0;
  if (ultAngerChance > 0 && allySurvivors.length > 0) {
    // 2026/12/16 修正(判断待ち対応): おこりはデバフ無効の対象外(攻撃力が
    // 上がる側)。通常技のおこりと同じく終盤ボスにも付く形へそろえる。
    const angered = allySurvivors.filter((t: BattleEnemy) => Math.random() < ultAngerChance);
    angered.forEach((t: BattleEnemy) => {
      t.angerTurns = (typeRef.ultimateAngerTurns as number) || 2; t.angerAtkMult = 1.3;
      if (typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect((typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(t) : (t as any).mesh, ultElement, 'debuff');
    });
    if (angered.length > 0) log(`<span style="color:var(--red);">${angered.map(t => t.type.name).join('、')} は おこった！ こうげきりょくが 上がった！</span>`);
  }

  // 2026/12/02 追加(戦闘の刷新H): 味方の必殺技の全体攻撃も、ボスの必殺技と
  // 同じく平均ダメージを中央に大きく出す(合計のログは今まで通り残す)。
  // 2026/12/03 修正(第1周QA): 追撃(doubleStrike)まで含めたあとに出す(敵ボス側と同じ順番)。
  // 前は追撃の前に出していて、追撃ぶん少なく表示されていた。
  // loop27: 追加効果(デバフ・自己バフ・全体守り)のバッジが次の更新まで
  // 出なかった(敵必殺は末尾で味方リストを更新していた)。
  updateHpBar(); // loop27
  updateAllyHpList(); // loop27
  if (typeof window.showAreaDamageSummary === 'function') {
    window.showAreaDamageSummary(totalDmg, targets.length);
  }
  log(`てき 全員に ごうけい ${totalDmg} の ダメージ！`);

  // 2026/12/10 追加(うに大王のとげの反撃): 必殺技が当たった敵ごとに1回発動する
  // (追撃(doubleStrike)込みで1回)。倒れた敵からは発動しない。
  if (typeof window.maybeUrchinThornCounterOnEnemyHit === 'function') {
    (ultEnemyCoverer ? [ultEnemyCoverer] : targets).forEach((t: BattleEnemy) => { window.maybeUrchinThornCounterOnEnemyHit(t, fighter); if (typeof window.maybeEnemyCounterStanceAttack === 'function') window.maybeEnemyCounterStanceAttack(t, fighter); });
  }

  const defeatedTargets = targets.filter((t: BattleEnemy) => t.hp <= 0);
  if (defeatedTargets.length > 0) {
    defeatedTargets.forEach((t: BattleEnemy) => handleEnemyDefeated(t));
    if (!battleState) { battleActionVariant = 'default'; battleCameraActionLocked = false; return; }
  }

  await wait(700 + Math.max(0, (allyUltTotalMs - allyUltStrikeMs) - 70 * targets.length));
  battleActionVariant = 'default';
  battleCameraActionLocked = false;
}

/**
 * 1体のキャラでこうげきを実行する。
 * @param {object} fighter - 行動するキャラ
 * @param {string|null} element - 属性こうげきなら固有属性キー、通常こうげきなら null(無属性・等倍)
 */
/**
 * 通常こうげき。2026/11/15: 着弾の短いアップ(cineCut の basic)を追加した。
 * どこで抜けても、最後に必ずカット割りを終えて通常のカメラへ戻す。
 */
async function executeSingleAttack(fighter: Fighter, element: string | null, lockedTarget: BattleEnemy | null = null): Promise<void> {
  try {
    await executeSingleAttackCore(fighter, element, lockedTarget);
  } finally {
    if (typeof window.cineEnd === 'function') window.cineEnd();
    battleActionVariant = 'default';
    battleCameraActionLocked = false;
  }
}

/**
 * 2026/12/21 追加(ユーザー決定): 全攻撃全体化した種族(クラーケン大王)の
 * 仲間側 通常攻撃。おこり強制攻撃・食中毒ランダムコマンド・アリーナ味方も
 * executeSingleAttackCore を通るため自動で全体になる。
 * 通常攻撃の意味は保つ: 鮮度不調・おこり・バフ/デバフ・鮮度・編成・会心・
 * 装備デバフ・とげ・反撃の構え・星5王冠の追撃(追撃も全体)。
 * アリーナ敵のかばう集約・追加効果の扱いは既存の全体技・味方必殺にそろえる:
 * 他の敵の分は coverMult でかばう役へ集まり、かばう役が倒れたら以降は
 * 各自が受ける。装備デバフ・とげ・反撃は直接当たった生存者だけ。
 * 1体あたりの威力は全体化の代償で落とす(config.ts の定数)。
 */
async function executeAllAttacksAoeNormalAttack(fighter: Fighter, counterActionId: number | undefined): Promise<void> {
  const preImpairment = (typeof window.checkFreshnessImpairment === 'function') ? window.checkFreshnessImpairment(fighter) : null;
  if (preImpairment && (preImpairment.failed || preImpairment.missed)) {
    if (typeof window.showAllyModel === 'function') window.showAllyModel(fighter, true);
    log(`<span style="color:var(--dark);">${escapeHtml(fighter.name)} は ${preImpairment.reasonText}</span>`);
    await wait(500);
    return;
  }
  if (preImpairment && preImpairment.flavorText) {
    log(`<span style="color:#a08a3a;">${escapeHtml(fighter.name)} は ${preImpairment.flavorText}</span>`);
  }
  updateAllyHpList();
  const model = findModelFor(fighter);
  if (typeof window.showAllyModel === 'function') window.showAllyModel(fighter, true);
  if (typeof window.setBattleCameraMode === 'function') window.setBattleCameraMode('action');
  battleCameraActionLocked = true;
  if (typeof window.focusCameraOnSkill === 'function') window.focusCameraOnSkill(fighter);
  if (typeof window.setSkillCameraStyle === 'function') window.setSkillCameraStyle('wide');
  logAction(fighter.name, '全体こうげき', 'てき みんな');
  await wait(180);
  if (!battleState) { battleActionVariant = 'default'; battleCameraActionLocked = false; return; }

  const runWave = async (): Promise<void> => {
    if (!battleState) return;
    const targets = battleState.enemies.filter((en: BattleEnemy) => en.hp > 0);
    if (targets.length === 0) return;
    const motionType = (typeof (window as any).resolveCharacterNormalMotion === 'function')
      ? (window as any).resolveCharacterNormalMotion(fighter) : 'bodyslam';
    const motionTiming = getAllyAttackMotionTiming(motionType);
    const motionStartAt = battleNow();
    if (typeof window.triggerAttackMotion === 'function') {
      // 全体攻撃なので1体の前へは近づかない(targetMesh なし)。
      window.triggerAttackMotion(model, { x: 0, z: -1 }, motionType, { element: fighter.element || 'water' });
    }
    // 2026/12/23 最終点検: 通常攻撃で武器召喚(棘)を出さない(必殺だけ)。
    await wait(motionTiming.strikeDelayMs);
    if (!battleState) return;
    if (typeof window.cineCut === 'function') {
      const hitMeshes = targets.map((t: BattleEnemy) => (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(t) : t.mesh).filter(Boolean);
      window.cineCut('impact', { name: fighter.name, motion: motionType, element: fighter.element || 'water', caster: model, targets: hitMeshes, power: 0.9, dur: 650, basic: true });
    }
    const crit = Math.random() < fighterCritChance(fighter);
    const coverer: BattleEnemy | null = targets.length > 1
      ? (targets.find((t: BattleEnemy) => ((t as any).coverTurns || 0) > 0 && t.hp > 0) || null) : null;
    let coverPending = 0;
    const directTargets: BattleEnemy[] = [];
    if (coverer) log(`<span style="color:var(--blue); font-weight:bold;">${escapeHtml(coverer.type.name)} が みんなを かばった！</span>`);
    let hitIndex = 0;
    for (const target of targets) {
      if (!battleState) return;
      if (target.hp <= 0) continue;
      let dmg = Math.max(1, Math.round(fighter.atk + Math.random() * 5));
      if ((fighter.atkDebuffTurns || 0) > 0) dmg = Math.round(dmg * (fighter.atkDebuffMult ?? 1));
      if ((fighter.atkBuffTurns || 0) > 0) dmg = Math.round(dmg * (fighter.atkBuffMult ?? 1));
      if ((fighter.angerTurns || 0) > 0) dmg = Math.round(dmg * (fighter.angerAtkMult ?? 1.3));
      if (typeof window.getFreshnessAtkMult === 'function') dmg = Math.round(dmg * window.getFreshnessAtkMult(fighter));
      if (typeof window.getPartyFormationBonusMult === 'function') dmg = Math.round(dmg * window.getPartyFormationBonusMult(fighter));
      dmg = Math.max(1, Math.round(dmg * ALL_ATTACKS_AOE_NORMAL_MULT));
      if (crit) dmg = Math.round(dmg * 1.7);
      if ((target.defBuffTurns || 0) > 0) dmg = Math.round(dmg * (target.defBuffMult ?? 1));

      if (coverer && target !== coverer && coverer.hp > 0) {
        const coveredDmg = Math.max(1, Math.round(dmg * (((coverer as any).coverMult as number) ?? 0.7)));
        coverer.hp -= coveredDmg;
        coverPending += coveredDmg;
        await wait(70);
        continue;
      }
      directTargets.push(target);
      target.hp -= dmg;
      logDamage(target.type.name, dmg, crit);
      const tMesh = (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(target) : target.mesh;
      if (typeof window.triggerHitReaction === 'function') {
        window.triggerHitReaction(tMesh, { big: crit, critical: crit, muteSe: hitIndex > 0, sourceMesh: model });
      }
      if (typeof (window as any).spawnSlashArcFX === 'function') {
        (window as any).spawnSlashArcFX(tMesh, fighter.element || 'water', { scale: crit ? 1.15 : 0.9, sourceMesh: model });
      }
      if (typeof window.showDamagePopup === 'function') {
        window.showDamagePopup(dmg, crit, false, 'enemy', crit, tMesh, true, '', target.type.name, target.hp <= 0);
      }
      hitIndex++;
      await wait(70);
    }
    if (coverer && coverPending > 0) {
      const coverMesh = (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(coverer) : coverer.mesh;
      if (typeof window.triggerHitReaction === 'function') window.triggerHitReaction(coverMesh, { big: true, sourceMesh: model });
      if (typeof window.showDamagePopup === 'function') {
        window.showDamagePopup(coverPending, true, false, 'enemy', false, coverMesh, true, '', coverer.type.name, coverer.hp <= 0);
      }
      logDamage(coverer.type.name, coverPending, false);
      if (!directTargets.includes(coverer)) directTargets.push(coverer);
    }
    updateHpBar();
    // 装備デバフ・とげ・反撃は直接当たった生存者だけ(かばわれた敵には付かない)。
    const directSurvivors = directTargets.filter((t: BattleEnemy) => t.hp > 0);
    if (typeof window.maybeApplyEquipDebuffOnHit === 'function') {
      directSurvivors.forEach((t: BattleEnemy) => window.maybeApplyEquipDebuffOnHit!(fighter, t));
    }
    if (typeof window.maybeUrchinThornCounterOnEnemyHit === 'function') {
      directSurvivors.forEach((t: BattleEnemy) => window.maybeUrchinThornCounterOnEnemyHit(t, fighter));
    }
    if (typeof window.maybeEnemyCounterStanceAttack === 'function') {
      directSurvivors.forEach((t: BattleEnemy) => window.maybeEnemyCounterStanceAttack(t, fighter, counterActionId));
    }
    const defeated = targets.filter((t: BattleEnemy) => t.hp <= 0);
    defeated.forEach((t: BattleEnemy) => handleEnemyDefeated(t));
    await wait(Math.max(240, motionStartAt + motionTiming.durationMs - battleNow()));
  };

  await runWave();
  if (!battleState) { battleActionVariant = 'default'; battleCameraActionLocked = false; return; }

  // 星5王冠の追撃も全体攻撃(通常攻撃の意味を保つ)。とげ・反撃で
  // 倒れた場合や敵が残っていない場合は追撃しない。
  if (fighter.hp > 0 && battleState.enemies.some((en: BattleEnemy) => en.hp > 0)
      && fighter.equips && fighter.equips['頭'] && fighter.equips['頭'].rarity === 5
      && Math.random() < ((typeof window.STAR5_PART_PROC_CHANCE === 'number') ? window.STAR5_PART_PROC_CHANCE : 0.35)) {
    await wait(180);
    if (!battleState) { battleActionVariant = 'default'; battleCameraActionLocked = false; return; }
    log(`<span style="color:var(--gold);">✦ ${escapeHtml(fighter.name)}の 王冠が輝いた！ もう1回 全体こうげき！</span>`);
    await runWave();
  }
  battleActionVariant = 'default';
  battleCameraActionLocked = false;
}

async function executeSingleAttackCore(fighter: Fighter, element: string | null, lockedTarget: BattleEnemy | null = null): Promise<void> {
  // かばう反撃は通常攻撃1行動につき1回(王冠追撃込みで重ねない)
  const singleCounterActionId = (typeof (window as any).beginCoverCounterAction === 'function')
    ? (window as any).beginCoverCounterAction() : undefined;
  // 2026/12/07 仕様変更: コマンド選択時に控えた対象を攻撃する(倒れていたら次の生存敵へ)
  const resolvedSingle = (typeof resolveCommandTarget === 'function' ? resolveCommandTarget(lockedTarget) : ((typeof window.currentEnemy === 'function') ? window.currentEnemy() : null));
  if (!resolvedSingle) return;
  // 2026/12/21 追加(ユーザー決定): 全攻撃全体化した種族の通常攻撃は全体。
  if (!element && typeof isAllAttacksAoeType === 'function' && isAllAttacksAoeType(fighter.typeRef, fighter.name)) {
    await executeAllAttacksAoeNormalAttack(fighter, singleCounterActionId);
    return;
  }
  // 2026/12/11 追加(キャラ強さ調整): アリーナ敵のかばうで対象が寄ることがある
  const singleCover = (typeof window.resolveEnemyCoverTarget === 'function') ? window.resolveEnemyCoverTarget(resolvedSingle) : { target: resolvedSingle, covered: false };
  const e = singleCover.target!;
  const singleCovered = singleCover.covered;


  const preImpairment = (typeof window.checkFreshnessImpairment === 'function') ? window.checkFreshnessImpairment(fighter) : null;
  if (preImpairment && (preImpairment.failed || preImpairment.missed)) {
    if (typeof window.showAllyModel === 'function') window.showAllyModel(fighter, true);
    log(`<span style="color:var(--dark);">${escapeHtml(fighter.name)} は ${preImpairment.reasonText}</span>`);
    await wait(500);
    return;
  }
  if (preImpairment && preImpairment.flavorText) {
    log(`<span style="color:#a08a3a;">${escapeHtml(fighter.name)} は ${preImpairment.flavorText}</span>`);
  }

  updateAllyHpList();
  const enemyElement = e.type.element || 'light';
  const affinityMap = element && window.ELEMENT_AFFINITY ? window.ELEMENT_AFFINITY[element] : null;
  const affinity = (affinityMap && typeof affinityMap[enemyElement] === 'number') ? affinityMap[enemyElement] : 1.0;

  const model = findModelFor(fighter);
  const targetMesh = (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(e) : e.mesh;
  if (typeof window.showAllyModel === 'function') window.showAllyModel(fighter, true);

  const SKILL_MOTION_MAP: Record<string, string> = { fire: 'spin', water: 'jump', nature: 'jump', dark: 'spin', light: 'spin' };

  if (typeof window.setBattleCameraMode === 'function') window.setBattleCameraMode('action');
  if (element) {
    const elNames = window.ELEMENT_NAMES || {};
    const moveName = (fighter.typeRef && fighter.typeRef.moveName) || `${elNames[element] || element}こうげき`;
    log(`${escapeHtml(fighter.name)}の 「${moveName}」！`);
    battleCameraActionLocked = true;
    if (typeof window.focusCameraOnSkill === 'function') window.focusCameraOnSkill(fighter);
    if (typeof window.triggerSkillBurst === 'function') window.triggerSkillBurst(element);
  }
  await wait(180);
  if (!battleState) { battleActionVariant = 'default'; battleCameraActionLocked = false; return; }
  // 2026/12/09 変更: 無属性の通常攻撃は、そのキャラの得意な動き(signatureMotion)を使う。
  // 敵のときと同じ動きになる。属性つきの攻撃は属性の動きを土台にし、キャラごとの
  // 味付けと演出は battle-effects 側のプロファイルで付く。
  const motionType = element ? (typeof (window as any).resolveCharacterElementMotion === 'function'
      ? (window as any).resolveCharacterElementMotion(fighter, element, SKILL_MOTION_MAP[element] || 'normal')
      : (SKILL_MOTION_MAP[element] || 'normal'))
    : (typeof (window as any).resolveCharacterNormalMotion === 'function' ? (window as any).resolveCharacterNormalMotion(fighter) : 'normal');
  const motionTiming = getAllyAttackMotionTiming(motionType);
  let motionEndAt = battleNow() + motionTiming.durationMs;
  if (typeof window.triggerAttackMotion === 'function') {
    // 2026/12/03 追加: 対象のモデルを渡し、近接攻撃では相手の前まで近づいて当てる
    window.triggerAttackMotion(model, { x: 0, z: -1 }, motionType, { element: element, targetMesh: targetMesh });
  }
  await wait(motionTiming.strikeDelayMs);
  if (!battleState) { battleActionVariant = 'default'; battleCameraActionLocked = false; return; }

  let dmg = Math.max(1, Math.round(fighter.atk + Math.random() * 5));
  if ((fighter.atkDebuffTurns || 0) > 0) dmg = Math.round(dmg * (fighter.atkDebuffMult ?? 1));
  if ((fighter.atkBuffTurns || 0) > 0) dmg = Math.round(dmg * (fighter.atkBuffMult ?? 1));
  // 2026/12/03 追加(da): おこりの味方はこうげき力が上がる(既定1.3倍)。
  if ((fighter.angerTurns || 0) > 0) dmg = Math.round(dmg * (fighter.angerAtkMult ?? 1.3));
  if (typeof window.getFreshnessAtkMult === 'function') dmg = Math.round(dmg * window.getFreshnessAtkMult(fighter));
  if (typeof window.getPartyFormationBonusMult === 'function') dmg = Math.round(dmg * window.getPartyFormationBonusMult(fighter));
  const stab = typeof window.ELEMENT_ATK_STAB === 'number' ? window.ELEMENT_ATK_STAB : 1.25;
  dmg = Math.round(dmg * affinity * (element ? stab : 1));
  // 2026/12/09 追加(装備レア度の段階分け): 星4・星5の頭装備の弱点ダメージ倍率
  if (affinity > 1.0 && typeof getEquipWeaknessDamageMult === 'function') {
    dmg = Math.round(dmg * getEquipWeaknessDamageMult(fighter));
  }
  const normalCrit = !element && Math.random() < fighterCritChance(fighter);
  if (normalCrit) dmg = Math.round(dmg * 1.7);
  const elementCrit = !!element && Math.random() < fighterCritChance(fighter);
  if (elementCrit) dmg = Math.round(dmg * 1.7);

  // 2026/10/08 追加: 通常こうげきにはテキストが無く、何が起きたか分からなかった(属性わざは上で技名を出している)
  if (!element) logAction(fighter.name, 'こうげき');
  if (affinity > 1.0) {
    log('<span style="color:var(--red);">こうかは ばつぐんだ！</span>');
  } else if (affinity < 1.0) {
    log('<span style="color:var(--gold);">こうかは いまひとつ のようだ…</span>');
  }
  // 2026/09/08 追加: ボスの自己ぼうぎょ上昇(guardUp)状態を反映
  if ((e.defBuffTurns || 0) > 0) dmg = Math.round(dmg * (e.defBuffMult ?? 1));
  if (singleCovered) dmg = Math.max(1, Math.round(dmg * ((e as any).coverMult ?? 0.7)));

  // 着弾の短いアップは会心のときだけ(通常ヒットは引きカメラのまま揺れとズームで一連の動きを見せる)
  if ((normalCrit || elementCrit) && typeof window.cineCut === 'function') {
    window.cineCut('impact', { name: fighter.name, motion: 'normal', element: element, caster: model, targets: [targetMesh].filter(Boolean), power: 0.55, dur: 380, basic: true });
  } else {
    if (typeof window.triggerCameraShake === 'function') window.triggerCameraShake(0.08);
    if (typeof (window as any).triggerCameraFovPunch === 'function') (window as any).triggerCameraFovPunch(0.35);
  }
  e.hp -= dmg;
  logDamage(e.type.name, dmg, normalCrit || elementCrit);
  if (typeof window.triggerHitReaction === 'function') window.triggerHitReaction(targetMesh, { big: affinity > 1.0, weakness: affinity > 1.0, sourceMesh: model });
  if (typeof (window as any).spawnSlashArcFX === 'function') {
    (window as any).spawnSlashArcFX(targetMesh, element || fighter.element || 'light', { scale: (normalCrit || elementCrit) ? 1.15 : 0.88, sourceMesh: model });
  }
  if ((normalCrit || elementCrit) && typeof (window as any).triggerCameraFovPunch === 'function') {
    (window as any).triggerCameraFovPunch(0.85);
  }
  if (element && typeof window.spawnElementEffect === 'function') window.spawnElementEffect(targetMesh, element, { sourceMesh: model });
  if (typeof window.showDamagePopup === 'function') window.showDamagePopup(dmg, affinity > 1.0, false, 'enemy', normalCrit || elementCrit, targetMesh, false, affinity > 1.0 ? 'weak' : '', '', e.hp <= 0);
  updateHpBar();
  // 2026/12/06 追加(装備拡充): 攻撃時デバフ装備 (ねばねばエプロン) の判定
  if (typeof window.maybeApplyEquipDebuffOnHit === 'function') window.maybeApplyEquipDebuffOnHit(fighter, e);
  // 2026/12/10 追加(うに大王のとげの反撃)
  if (typeof window.maybeUrchinThornCounterOnEnemyHit === 'function') window.maybeUrchinThornCounterOnEnemyHit(e, fighter);
  if (typeof window.maybeEnemyCounterStanceAttack === 'function') window.maybeEnemyCounterStanceAttack(e, fighter, singleCounterActionId);

  if (e.hp <= 0) {
    handleEnemyDefeated(e);
    await wait(Math.max(200, motionEndAt - battleNow()));
    battleActionVariant = 'default';
    battleCameraActionLocked = false;
    return;
  }

  // ★5頭装備(王冠)の特殊能力: 通常攻撃時に35%の確率で2回攻撃 (2026/12/14 星5異次元強化: 15%→35%)
  // とげの反撃で倒れた場合は追撃しない
  if (!element && fighter.hp > 0 && fighter.equips && fighter.equips['頭'] && fighter.equips['頭'].rarity === 5
      && Math.random() < ((typeof window.STAR5_PART_PROC_CHANCE === 'number') ? window.STAR5_PART_PROC_CHANCE : 0.35)) {
    await wait(180);
    if (!battleState) { battleActionVariant = 'default'; battleCameraActionLocked = false; return; }
    log(`<span style="color:var(--gold);">✦ ${escapeHtml(fighter.name)}の 王冠が輝いた！ もう1回こうげき！</span>`);
    const followUpMotion = typeof (window as any).resolveCharacterNormalMotion === 'function' ? (window as any).resolveCharacterNormalMotion(fighter) : 'normal';
    const followUpTiming = getAllyAttackMotionTiming(followUpMotion);
    const followUpStartAt = battleNow();
    motionEndAt = Math.max(motionEndAt, followUpStartAt + followUpTiming.durationMs);
    if (typeof window.triggerAttackMotion === 'function') window.triggerAttackMotion(model, { x: 0, z: -1 }, followUpMotion, { element: null, targetMesh: targetMesh });
    await wait(followUpTiming.strikeDelayMs);
    if (!battleState) { battleActionVariant = 'default'; battleCameraActionLocked = false; return; }
    // 2026/12/08 修正(夜間監査): 追撃は1撃目のダメージ(会心込み)を非会心表示で
    // 再利用していたため、本撃と同じ計算で再抽選する(会心も引き直す)
    let followDmg = Math.max(1, Math.round(fighter.atk + Math.random() * 5));
    if ((fighter.atkDebuffTurns || 0) > 0) followDmg = Math.round(followDmg * (fighter.atkDebuffMult ?? 1));
    if ((fighter.atkBuffTurns || 0) > 0) followDmg = Math.round(followDmg * (fighter.atkBuffMult ?? 1));
    if ((fighter.angerTurns || 0) > 0) followDmg = Math.round(followDmg * (fighter.angerAtkMult ?? 1.3));
    if (typeof window.getFreshnessAtkMult === 'function') followDmg = Math.round(followDmg * window.getFreshnessAtkMult(fighter));
    if (typeof window.getPartyFormationBonusMult === 'function') followDmg = Math.round(followDmg * window.getPartyFormationBonusMult(fighter));
    followDmg = Math.round(followDmg * affinity);
    if (affinity > 1.0 && typeof getEquipWeaknessDamageMult === 'function') {
      followDmg = Math.round(followDmg * getEquipWeaknessDamageMult(fighter));
    }
    const followCrit = Math.random() < fighterCritChance(fighter);
    if (followCrit) followDmg = Math.round(followDmg * 1.7);
    if ((e.defBuffTurns || 0) > 0) followDmg = Math.round(followDmg * (e.defBuffMult ?? 1));
    if (singleCovered) followDmg = Math.max(1, Math.round(followDmg * ((e as any).coverMult ?? 0.7)));
    e.hp -= followDmg;
    logDamage(e.type.name, followDmg, followCrit);
    if (typeof window.triggerHitReaction === 'function') window.triggerHitReaction(targetMesh, { sourceMesh: model });
    if (typeof window.showDamagePopup === 'function') window.showDamagePopup(followDmg, false, false, 'enemy', followCrit, targetMesh, false, '', '', e.hp <= 0);
    updateHpBar();
    // 2026/12/06 追加(装備拡充): 追撃でも攻撃時デバフ装備の判定を行う
    if (typeof window.maybeApplyEquipDebuffOnHit === 'function') window.maybeApplyEquipDebuffOnHit(fighter, e);
    // 2026/12/10 追加(うに大王のとげの反撃): 王冠の追撃は別の1撃なので、ここでも発動する
    if (typeof window.maybeUrchinThornCounterOnEnemyHit === 'function') window.maybeUrchinThornCounterOnEnemyHit(e, fighter);
  if (typeof window.maybeEnemyCounterStanceAttack === 'function') window.maybeEnemyCounterStanceAttack(e, fighter, singleCounterActionId);
    if (e.hp <= 0) {
      handleEnemyDefeated(e);
      await wait(Math.max(200, motionEndAt - battleNow()));
      battleActionVariant = 'default';
      battleCameraActionLocked = false;
      return;
    }
  }

  await wait(Math.max(240, motionEndAt - battleNow()));
  battleActionVariant = 'default';
  battleCameraActionLocked = false;
}
window.executeSingleAttack = executeSingleAttack;
// 2026/12/10 追加(ステージ12のタケオ支援): ゲストNPCのとくぎ実行をbattle-ui側から呼ぶため公開する
window.executeSkillAttack = executeSkillAttack;

/**
 * 2026/12/03 追加(da): こんらんした味方の行動。生きている味方の中からランダムに
 * 1人を選んで通常攻撃と同じダメージで攻撃する。ひとりだけのときは自分を攻撃する。
 * 攻撃された味方がたおれても、戦闘不能の判定はラウンド終了時にまとめて行う
 * (全滅したら finishRoundBookkeeping のゲームオーバーへ進む)。
 */
async function executeConfusedAllyAttack(f: Fighter): Promise<void> {
  const allies = (typeof window.getAllFighters === 'function')
    ? window.getAllFighters().filter((a: Fighter) => a.hp > 0) : [];
  if (allies.length === 0 || !battleState) return;
  const victim = allies.length === 1 ? allies[0]! : allies[Math.floor(Math.random() * allies.length)]!;
  let dmg = Math.max(1, Math.round(f.atk + Math.random() * 5));
  if ((f.atkDebuffTurns || 0) > 0) dmg = Math.round(dmg * (f.atkDebuffMult ?? 1));
  if ((f.atkBuffTurns || 0) > 0) dmg = Math.round(dmg * (f.atkBuffMult ?? 1));
  // 2026/12/03 修正(小バグ・dsの残り): こんらん中の攻撃にも、おこりの攻撃力アップ(既定1.3倍)を入れる。
  // ほかの攻撃(通常・とくぎ・全体・連携)には入っているのに、ここだけ漏れていた。
  if ((f.angerTurns || 0) > 0) dmg = Math.round(dmg * (f.angerAtkMult ?? 1.3));
  if (typeof window.getFreshnessAtkMult === 'function') dmg = Math.round(dmg * window.getFreshnessAtkMult(f));
  // 2026/12/03 修正(第2周QA・R2-2): 編成ボーナスも入れる。party.ts の仕様は
  // 「鮮度倍率と同じ並びで、味方のダメージ式に掛ける」だが、ここだけ漏れていた(鮮度7箇所・編成6箇所)。
  if (typeof window.getPartyFormationBonusMult === 'function') dmg = Math.round(dmg * window.getPartyFormationBonusMult(f));
  const model = findModelFor(f);
  const victimModel = findModelFor(victim);
  if (typeof window.showAllyModel === 'function') window.showAllyModel(f, true);
  // 2026/12/16 モーション点検loop12: 従来は 'normal' 固定で280ms後に
  // ダメージが入っていたため、着弾の山より前に数字・被弾が出ていた。
  // 通常攻撃と同じ得意な動きを使い、その着弾時刻まで待つ。wait() は
  // 行動の間として1.15倍に伸びるため、着弾時刻に合わせるには割って渡す
  // (反撃数字の専用換算と同じ考え方。全体の待ち換算は変えない)。
  const motionType = (typeof (window as any).resolveCharacterNormalMotion === 'function')
    ? (window as any).resolveCharacterNormalMotion(f) : 'normal';
  const motionTiming = getAllyAttackMotionTiming(motionType);
  let dir = { x: 0, z: -1 };
  if (model && victimModel && victimModel !== model) {
    const vx = victimModel.position.x - model.position.x;
    const vz = victimModel.position.z - model.position.z;
    const len = Math.hypot(vx, vz);
    if (len > 0.05) dir = { x: vx / len, z: vz / len };
  }
  if (typeof window.triggerAttackMotion === 'function') window.triggerAttackMotion(model, dir, motionType, { element: f.element || null, targetMesh: victimModel });
  await wait(motionTiming.strikeDelayMs / 1.15);
  if (!battleState) return;
  victim.hp = Math.max(0, victim.hp - dmg);
  if (victim.hp <= 0) { victim.chargingSkill = null; victim.chargeTargetRef = null; } // ためは倒れたら消滅
  log(`${escapeHtml(f.name)} は こんらんして ${victim === f ? '自分' : escapeHtml(victim.name)} を こうげきした！ ${dmg} のダメージ！`);
  if (typeof window.triggerHitReaction === 'function') window.triggerHitReaction(victimModel, { sourceMesh: model });
  if (typeof window.showDamagePopup === 'function') window.showDamagePopup(dmg, false, false, 'ally', false, victimModel, true, '', victim.name, victim.hp <= 0);
  updateAllyHpList();
  await wait(Math.max(240, (motionTiming.durationMs - motionTiming.strikeDelayMs) / 1.15));
}
window.executeConfusedAllyAttack = executeConfusedAllyAttack;

/**
 * 「魔法のフォーク」こうげき (2026/09/11 追加)。
 * ステージ5で海の精霊からもらったフォークを使う特別なこうげき。いつでも使えるが
 * 1バトルにつき2回まで(呼び出し前にbattleState.forkUsesRemainingを消費済みの前提)。
 * とどめミニゲーム(showFinisherDrawMinigame)で「なぞりの勢い」を判定し、そのボーナス
 * 倍率を通常こうげきより高い基礎倍率(FORK_BASE_MULT)にさらに掛け合わせる。
 */
async function executeMagicForkAttack(fighter: Fighter, lockedTarget: BattleEnemy | null = null): Promise<void> {
  const FORK_BASE_MULT = 1.6; // 通常こうげき(倍率1.0相当)より明確に強くする基礎倍率
  // 2026/12/07 仕様変更: コマンド選択時に控えた対象を攻撃する(倒れていたら次の生存敵へ)
  const resolvedFork = (typeof resolveCommandTarget === 'function' ? resolveCommandTarget(lockedTarget) : ((typeof window.currentEnemy === 'function') ? window.currentEnemy() : null));
  // 2026/12/17 修正(夜間点検): 使用回数はコマンド選択時に消費済みのため、
  // 不発(対象なし・食あたり)では1回返す。とくぎが食あたり時にMPを
  // 消費しないのと同じ扱い。上限2回を超えて増やさない。
  const refundForkUse = () => {
    if (battleState && typeof battleState.forkUsesRemaining === 'number') {
      battleState.forkUsesRemaining = Math.min(2, battleState.forkUsesRemaining + 1);
    }
  };
  if (!resolvedFork) { refundForkUse(); return; }
  // 2026/12/14 修正(リリース前点検): 魔法のフォークもアリーナ敵のかばうを
  // 素通りしていた。単体直接攻撃として対象を寄せ、coverMult で軽減する。
  const forkCover = (typeof window.resolveEnemyCoverTarget === 'function')
    ? window.resolveEnemyCoverTarget(resolvedFork) : { target: resolvedFork, covered: false };
  const e = forkCover.target!;
  const forkCovered = forkCover.covered;

  const preImpairment = (typeof window.checkFreshnessImpairment === 'function') ? window.checkFreshnessImpairment(fighter) : null;
  if (preImpairment && (preImpairment.failed || preImpairment.missed)) {
    refundForkUse(); // 食あたりで不発なら使用回数を返す(上のコメント参照)
    if (typeof window.showAllyModel === 'function') window.showAllyModel(fighter, true);
    log(`<span style="color:var(--dark);">${escapeHtml(fighter.name)} は ${preImpairment.reasonText}</span>`);
    await wait(500);
    return;
  }
  if (preImpairment && preImpairment.flavorText) {
    log(`<span style="color:#a08a3a;">${escapeHtml(fighter.name)} は ${preImpairment.flavorText}</span>`);
  }

  updateAllyHpList();
  const model = findModelFor(fighter);
  const targetMesh = (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(e) : e.mesh;
  if (typeof window.showAllyModel === 'function') window.showAllyModel(fighter, true);
  if (typeof window.setBattleCameraMode === 'function') window.setBattleCameraMode('action');

  log(`${escapeHtml(fighter.name)} は 魔法のフォークを 構えた……！`);
  await wait(300);
  if (!battleState) return;

  // とどめミニゲームで「勢い」を判定し、その結果のボーナス倍率をダメージに反映する。
  const tierMult: number = await new Promise(resolve => {
    if (typeof window.showFinisherDrawMinigame === 'function') {
      window.showFinisherDrawMinigame(() => {
        resolve((typeof window.lastFinisherDrawBonusMult === 'number') ? window.lastFinisherDrawBonusMult : 1);
      }, targetMesh);
    } else {
      resolve(1);
    }
  });
  if (!battleState) return;

  if (typeof window.playMagicForkAttackEffect === 'function') {
    await window.playMagicForkAttackEffect(model, targetMesh, currentStageNo ?? 1, tierMult);
  } else {
    if (typeof window.triggerAttackMotion === 'function') {
      window.triggerAttackMotion(model, { x: 0, z: -1 }, 'normal', { element: null });
    }
    await wait(200);
  }
  if (!battleState) return;

  let dmg = Math.max(1, Math.round((fighter.atk + Math.random() * 5) * FORK_BASE_MULT * tierMult));
  if ((fighter.atkDebuffTurns || 0) > 0) dmg = Math.round(dmg * (fighter.atkDebuffMult ?? 1));
  if ((fighter.atkBuffTurns || 0) > 0) dmg = Math.round(dmg * (fighter.atkBuffMult ?? 1));
  // 2026/12/03 追加(バグ修正の弾・B4): おこりの味方はこうげき力が上がる(既定1.3倍)。
  if ((fighter.angerTurns || 0) > 0) dmg = Math.round(dmg * (fighter.angerAtkMult ?? 1.3));
  if (typeof window.getFreshnessAtkMult === 'function') dmg = Math.round(dmg * window.getFreshnessAtkMult(fighter));
  if (typeof window.getPartyFormationBonusMult === 'function') dmg = Math.round(dmg * window.getPartyFormationBonusMult(fighter));
  if ((e.defBuffTurns || 0) > 0) dmg = Math.round(dmg * (e.defBuffMult ?? 1));
  if (forkCovered) dmg = Math.max(1, Math.round(dmg * (((e as any).coverMult as number) ?? 0.7)));
  const isBigHit = tierMult >= 1.4;

  e.hp -= dmg;
  // 2026/12/02 追加(技ログ): 魔法のフォークは logDamage を通らないので、ここで技ごとに数える。OFFなら何もしない。
  if (typeof window !== 'undefined' && typeof window.skillLogRecordHit === 'function') window.skillLogRecordHit(fighter.name, e.type.name, dmg, { crit: isBigHit, skill: '魔法のフォーク' });
  if (typeof window.triggerHitReaction === 'function') window.triggerHitReaction(targetMesh, { big: isBigHit, sourceMesh: model });
  if (typeof window.showDamagePopup === 'function') window.showDamagePopup(dmg, isBigHit, false, 'enemy', isBigHit, targetMesh, false, '', '', e.hp <= 0);
  updateHpBar();
  log(`<span style="color:var(--gold);">魔法のフォークで ${dmg} の ダメージ！</span>`);
  // 2026/12/10 追加(うに大王のとげの反撃)
  if (typeof window.maybeUrchinThornCounterOnEnemyHit === 'function') window.maybeUrchinThornCounterOnEnemyHit(e, fighter);
  if (typeof window.maybeEnemyCounterStanceAttack === 'function') window.maybeEnemyCounterStanceAttack(e, fighter);

  if (e.hp <= 0) {
    handleEnemyDefeated(e);
    await wait(200);
    battleActionVariant = 'default';
    battleCameraActionLocked = false;
    return;
  }

  await wait(240);
  battleActionVariant = 'default';
  battleCameraActionLocked = false;
}
window.executeMagicForkAttack = executeMagicForkAttack;

/**
 * 戦闘スコープのタイマー (2026/11/26 追加)。endBattle() の clearAllBattleTimeouts() で一緒に消える。
 * 「戦闘が終わったら止めたい演出・遷移」にだけ使う。次のものには使わない:
 *  ・トーストなどの通知、ステージ解放の反映 (戦闘が先に終わっても必ず実行したい)
 *  ・自分で作った要素を片付ける remove() (消えると要素が残る)
 */
function battleScopedTimeout(fn: () => void, ms: number): ReturnType<typeof setTimeout> {
  // loop47: 勝利会話(500/1200ms)・戦闘後ポップアップ(900ms)への遷移が
  // 実時間で、縦持ち・タブ非表示の裏で会話とカットシーンのフラッシュ/
  // 揺れが消費されていた(EXボス側loop27・ボス帰還loop36・協力終了
  // loop27は保留済みの非対称)。横向き・表示中の時間で数える。
  // 保留タイマーは戦闘スコープ外のため、予約時の battleState と
  // 同じ戦闘の間だけ発火させ、endBattle で消える従来の約束を保つ
  // (待ち時間・遷移先・報酬は不変)。
  const scopedState = (typeof battleState !== 'undefined') ? battleState : null;
  const runIfSameBattle = () => {
    if (scopedState && (typeof battleState === 'undefined' || battleState !== scopedState)) return;
    fn();
  };
  const held = (window as any).portraitHeldTimeout;
  if (typeof held === 'function') return held(runIfSameBattle, ms) as ReturnType<typeof setTimeout>;
  const scoped = (typeof window.setBattleTimeout === 'function') ? window.setBattleTimeout : setTimeout;
  return scoped(runIfSameBattle, ms) as unknown as ReturnType<typeof setTimeout>;
}

let stageClearBannerGeneration = 0;
/** 2026/10/07 追加: ステージクリアバナーのポップ表示 + ファンファーレ */
function showStageClearBanner(): void {
  const el = document.getElementById('stage-clear-banner');
  if (el) {
    el.classList.remove('show');
    void el.offsetWidth; // リフロー強制
    el.classList.add('show');
    // 2026/12/16 修正(モーション点検ループ36島・戦闘): 消去が戦闘スコープの
    // 生タイマーで、CSS側を縦持ちpausedにしてもゲート裏で .show が
    // 外れ、横復帰時にポップの続きが見えなかった。reduced-motionでは
    // 終端姿勢で静止表示するため、戦闘終了で消去が消えると居座る。
    // 縦持ち保留タイマー+世代ガードにし、表示時間2700msは不変。
    // 次の戦闘の開始時にも actuallyStartBattle() が念のため .show を外す
    const generation = ++stageClearBannerGeneration;
    const bannerSeq = String(Number(el.dataset.clearBannerSeq || 0) + 1);
    el.dataset.clearBannerSeq = bannerSeq;
    const hideBannerIfCurrent = () => {
      if (generation === stageClearBannerGeneration && el.dataset.clearBannerSeq === bannerSeq) el.classList.remove('show');
    };
    const bannerHeld = (window as any).portraitHeldTimeout as
      ((fn: () => void, ms: number) => number) | undefined;
    if (typeof bannerHeld === 'function') bannerHeld(hideBannerIfCurrent, 2700);
    else battleScopedTimeout(hideBannerIfCurrent, 2700);
  }
  if (typeof window.SFX !== 'undefined' && typeof window.SFX.stageClearFanfare === 'function') {
    window.SFX.stageClearFanfare();
  }
}
window.showStageClearBanner = showStageClearBanner;

/**
 * 2026/12/25修正(周BK): ステージクリアの「記録の確定」と「表示」を分ける。
 * 従来は勝利会話→倒れる演出→フィナーレが全部終わってからクリア記録・
 * 次ステージ解放・初回報酬(ダイヤ/証)を付けていたため、会話中に
 * 再読み込み/離脱すると、離脱時オートセーブに経験値・コイン・撃破記録
 * だけが残り、クリア記録と解放が消えたままボス再戦になっていた
 * (経験値・コイン・撃破回数は再戦で二重に増え、初回クリア前なのに
 * 捕獲ロックだけ解けていた)。記録は勝利確定時点で保存し、バナー・
 * BGM・解放通知の表示は従来どおり会話のあとに出す。数値・報酬量・
 * 解放条件・セーブ形式は変えない。
 */
interface StageClearPresentation {
  stageNo: number | null;
  isFirstClearRecord: boolean;
  nextStageNo: number | null;
  versusJustUnlocked: boolean;
  islandRadiusBeforeUnlock: number | null;
}
let pendingStageClearPresentation: StageClearPresentation | null = null;

/** クリア記録・初回報酬・次ステージ解放を確定して保存する(表示はしない) */
function commitStageClearRecords(): void {
  // 同じ勝利で重なって呼ばれても二重に付けない。表示側(presentStageClear)が
  // 消費するか、戦闘終了で破棄されるまで次の確定は受け付けない。
  if (pendingStageClearPresentation) return;
  // 2026/10/01 追加: 「このステージのボスを倒したことがあるか」の記録(村が変わる条件。village-town.tsのvtIsCleared)。
  // 開封済み宝箱IDと同じセーブ項目に乗るので、リロードしても残る。次のステージが無いステージ13でも判定できる。
  // 2026/12/08 修正(夜間監査): 初回クリア報酬(ダイヤ+1・証+1)は「次ステージの新規解放時」
  // ではなく「クリア記録が新規追加されたとき」に付与する。EX導入前のセーブで
  // 「解放済み・証なし」の場合でも、再クリア1回で証を取り戻せるようにするため。
  const isFirstClearRecord = typeof openedChestIds !== 'undefined' && currentStageNo != null
    && !openedChestIds.has(`stage-cleared:${currentStageNo}`);
  if (typeof openedChestIds !== 'undefined' && currentStageNo != null) openedChestIds.add(`stage-cleared:${currentStageNo}`);
  if (isFirstClearRecord && currentStageNo != null && currentStageNo >= 1 && currentStageNo <= 17) {
    if (typeof window.diamonds !== 'undefined') {
      window.diamonds += 1;
      if (typeof window !== 'undefined' && typeof (window as any).recordStageRunDiamonds === 'function') (window as any).recordStageRunDiamonds(1);
      if (typeof window.updateCurrencyUI === 'function') window.updateCurrencyUI();
    }
    if (typeof window.stageProofs !== 'undefined') {
      window.stageProofs += 1;
      if (typeof window !== 'undefined' && typeof (window as any).recordStageRunProofs === 'function') (window as any).recordStageRunProofs(1);
      if (typeof window.updateInventoryUI === 'function') window.updateInventoryUI();
    }
  }
  const stages: StageDef[] = window.STAGES || [];
  const currentNo = currentStageNo ?? 1;
  const nextStage = stages.find(st => st.no === currentNo + 1);
  if (nextStage && !nextStage.unlocked) {
    // 2026/09/01 追加: 島の可動範囲フェーズ切り替え判定は、nextStage.unlockedをtrueに
    // する「前」の半径を控えておき、あとで変化したかどうか比較する必要がある。
    const islandRadiusBeforeUnlock = (typeof window.getCurrentIslandRadius === 'function') ? window.getCurrentIslandRadius() : null;
    nextStage.unlocked = true;
    // 2026/11/19 追加: EXを隠している間は、ステージ10(証の祭壇)が開いた時にステージ11も一緒に開く
    if (typeof window.reconcileFeatureFlagUnlocks === 'function') window.reconcileFeatureFlagUnlocks();
    // 2026/12/08 追加: ステージ5が開いたら対戦系(部屋コード対戦・アリーナ・協力ボス)も
    // 解放される。通知は一度だけ(記録はセーブ前に付けて、この後の saveGame で保存する)。
    const versusJustUnlocked = nextStage.no === 5
      && typeof window.markVersusUnlockNotified === 'function'
      && window.markVersusUnlockNotified();
    // 2026/12/07 追加: 新しい海域が開いたら、島で落ち着いたタイミングに知らせる
    if (typeof (window as any).sailOnStageUnlocked === 'function') (window as any).sailOnStageUnlocked();
    pendingStageClearPresentation = {
      stageNo: currentStageNo ?? null,
      isFirstClearRecord,
      nextStageNo: nextStage.no,
      versusJustUnlocked: !!versusJustUnlocked,
      islandRadiusBeforeUnlock,
    };
  } else {
    pendingStageClearPresentation = {
      stageNo: currentStageNo ?? null,
      isFirstClearRecord,
      nextStageNo: null,
      versusJustUnlocked: false,
      islandRadiusBeforeUnlock: null,
    };
  }
  if (typeof window.saveGame === 'function') window.saveGame(false);
}

/** 確定済みクリアの表示(バナー・BGM・解放通知)。従来のタイミングで呼ぶ */
function presentStageClear(): void {
  const pending = pendingStageClearPresentation;
  pendingStageClearPresentation = null;
  showStageClearBanner();
  if (pending && pending.isFirstClearRecord && typeof window.diamonds !== 'undefined'
    && typeof window.showToast === 'function') {
    window.showToast('はじめてクリア！ ダイヤ+1');
  }
  // loop16: 結果画面を閉じた後の endBattle で倒したボスの曲へ戻さない
  (window as any).__bossVictoryBgmHold = true;
  if (typeof window.playBgm === 'function' && window.BGM_PATHS) window.playBgm(window.BGM_PATHS.stageClear, false);
  const nextStage = pending && pending.nextStageNo !== null ? { no: pending.nextStageNo } : null;
  const versusJustUnlocked = !!(pending && pending.versusJustUnlocked);
  const islandRadiusBeforeUnlock = pending ? pending.islandRadiusBeforeUnlock : null;
  if (nextStage) {
    // loop36: 解放トースト群の開始遅延1400msが実時間で、縦持ちゲート裏で
    // トーストが消費され横復帰時に読めなかった(仲間加入トーストloop35と同じ)。
    const unlockHeld = (window as any).portraitHeldTimeout;
    const scheduleUnlockNotice = (fn: () => void, ms: number) => {
      if (typeof unlockHeld === 'function') unlockHeld(fn, ms);
      else setTimeout(fn, ms);
    };
    scheduleUnlockNotice(() => {
      // 2026/09/11 修正(バグ): どうぐやの実際の解放判定(isItemShopUnlocked)は2026/09/01の修正で
      // 「ステージ3が解放されたか(=ステージ2クリア済みか)」を見る方式に変わったが、この通知・
      // 見た目更新のトリガー条件だけが旧仕様(nextStage.no===2、ステージ1クリア時)のまま
      // 取り残されていたため、実際にステージ2をクリアしてもどうぐやが解放された合図
      // (トースト・見た目のくすみ解除)が一切出ないままになっていた(ダイヤショップ・
      // 食材合成屋は定数ベースで正しく判定できていたのに、どうぐやだけ取り残されていた)。
      // 2026/12/08 追加: 対戦系の解放通知。ステージ解放演出のあとに軽く知らせる。
      if (versusJustUnlocked) {
        if (typeof window.showToast === 'function') window.showToast('部屋コード対戦・みんなと対戦・協力ボスが解放されました！ 島のメニューから遊べるよ');
        if (typeof (window as any).refreshVersusMenuButtons === 'function') (window as any).refreshVersusMenuButtons();
      }
      if (nextStage.no === 3 && typeof window.isItemShopUnlocked === 'function' && window.isItemShopUnlocked()) {
        if (typeof window.showToast === 'function') window.showToast('どうぐやが 解放されました！');
        if (typeof window.refreshItemShopLockVisual === 'function') window.refreshItemShopLockVisual();
      }
      if (typeof window.DIAMOND_SHOP_UNLOCK_STAGE !== 'undefined' && nextStage.no === window.DIAMOND_SHOP_UNLOCK_STAGE + 1) {
        if (typeof window.showToast === 'function') window.showToast('ダイヤショップが 解放されました！');
        if (typeof window.refreshDiamondShopLockVisual === 'function') window.refreshDiamondShopLockVisual();
      }
      if (typeof window.FUSION_SHOP_UNLOCK_STAGE !== 'undefined' && nextStage.no === window.FUSION_SHOP_UNLOCK_STAGE + 1) {
        if (typeof window.showToast === 'function') window.showToast('食材合成屋が 解放されました！');
        if (typeof window.refreshFusionShopLockVisual === 'function') window.refreshFusionShopLockVisual();
      }
      // 2026/09/26 追加: 「おえかき小屋」の追加チャージが解放された瞬間の通知。
      // どうぐや等と同じ書き方(nextStage.noで判定→トースト→見た目更新)に揃えてある。
      // ALLY_DRAW_EXTRA_CHARGES(character-draw.ts)の各requiredStageNoは「そのステージを
      // クリアすると解放」なので、次のステージ(requiredStageNo+1)が解放された瞬間が
      // 通知のタイミングになる。
      // 2026/09/27 追加: トーストだけだと気づかれにくいので、実際に島メニューを開いた
      // 瞬間にボタン自体が光る演出(playAllyDrawHutRevealIfPending、character-draw.ts)を
      // 予約しておく。今この場では(戦闘中でボタンが見えないため)演出は再生しない。
      if (Array.isArray(window.ALLY_DRAW_EXTRA_CHARGES)) {
        const justUnlockedCharge = window.ALLY_DRAW_EXTRA_CHARGES.find(
          (c: { requiredStageNo: number }) => nextStage.no === c.requiredStageNo + 1
        );
        if (justUnlockedCharge) {
          if (typeof window.showToast === 'function') window.showToast('港の「おえかき小屋」で、あたらしい仲間を描けるようになった！');
          if (typeof window.storyFlags !== 'undefined') window.storyFlags[justUnlockedCharge.pendingRevealFlag] = true;
          if (typeof window.updateAllyDrawHutButtonLabel === 'function') window.updateAllyDrawHutButtonLabel();
        }
      }
      // 2026/09/01 追加: 島の可動範囲フェーズ(A/B/C)がこの解放で変わったかどうかを確認し、
      // 変わっていれば境界岩リング・桟橋の食い込み開始点を作り直す。
      if (typeof window.refreshIslandBoundary === 'function' && typeof window.getCurrentIslandRadius === 'function') {
        const islandRadiusAfterUnlock = window.getCurrentIslandRadius();
        if (islandRadiusBeforeUnlock !== null && islandRadiusAfterUnlock !== islandRadiusBeforeUnlock) {
          // 2026/09/03 修正: 広がる演出のため旧半径を渡す(演出はisland-scene.ts側で実施)
          window.refreshIslandBoundary(islandRadiusBeforeUnlock);
          if (typeof window.showToast === 'function') window.showToast('島の奥に 新しい道が 見えてきた！');
        }
      }
    }, 1400);
  }
}

/** ステージクリア共通処理 (次ステージ解放 + オートセーブ)。撃破・捕獲どちらからも呼ばれる */
function unlockNextStageAndSave(): void {
  commitStageClearRecords();
  presentStageClear();
}

// 戦闘がクリア表示まで進まずに終わったら、表示待ちだけ破棄する(記録は保存済み)。
// 残すと次の勝利の確定が「同じ勝利の二重呼び出し」と誤判定されてしまう。
(window as any).discardPendingStageClearPresentation = () => {
  pendingStageClearPresentation = null;
};

/**
 * 敵を1体、戦闘から取り除く共通処理 (倒された/捕獲された 両方から呼ばれる)。
 * まだ他の敵が生きていれば戦闘継続(false)、全滅していれば戦闘終了(true)を返す。
 */
function removeEnemyFromBattle(e: BattleEnemy): boolean {
  if (!battleState) return false;
  e.alive = false;
  if (e.mesh) {
    try {
      if (window.scene) window.scene.remove(e.mesh);
      if (typeof window.disposeModel === 'function') window.disposeModel(e.mesh);
    } catch (err) { /* noop */ }
  }

  const idx = battleState.enemies.indexOf(e);
  // 2026/09/09 修正: 総攻撃などで「ロックオン中の敵より手前」の敵が同じ行動中に倒されると、
  // targetIdx(配列インデックス)がずれて、ロックオンしているつもりが別の敵に
  // すり替わってしまうバグがあった。削除前に「今ロックオンしている敵そのもの」への
  // 参照を退避しておき、配列がずれた後もその同じ敵を指すようインデックスを追跡し直す。
  const trackedTarget = battleState.enemies[battleState.targetIdx];
  if (idx !== -1) {
    battleState.enemies.splice(idx, 1);
    if (Array.isArray(window.enemyBattleModels)) {
      const m = window.enemyBattleModels[idx];
      window.enemyBattleModels.splice(idx, 1);
      // 2026/09/03 追加: 即座に消すのではなく、縮小+フェードの消滅演出を挟んでから片付ける。
      // ロジック上(battleState.enemies/enemyBattleModels)は既に上で切り離し済みなので、
      // 他の処理(次の敵の判定・ボス撃破シーケンス等)には一切影響しない。
      if (m) {
        // 2026/09 追加: ボスが戦闘から消える瞬間(撃破/捕獲どちらも共通のこの経路を通る)だけ、
        // 一瞬だけ時間の流れそのものをスローにする。defeatAnim(縮小+フェード)は
        // battleNow()を参照するよう変更済みなので、この呼び出しだけで消滅演出が
        // 自動的にスローモーションで再生される。通常のザコ敵撃破では発動しない。
        if (e.isBoss && typeof window.setBattleSlowMotion === 'function') {
          window.setBattleSlowMotion(0.22, 900);
        }
        if (typeof window.triggerEnemyDefeatEffect === 'function') {
          window.triggerEnemyDefeatEffect(m, () => {
            try {
              if (window.battleScene) window.battleScene.remove(m);
              if (typeof window.disposeModel === 'function') window.disposeModel(m);
            } catch (err) { /* noop */ }
          });
        } else {
          if (window.battleScene) window.battleScene.remove(m);
          if (typeof window.disposeModel === 'function') window.disposeModel(m);
        }
      }
    }
  }
  if (trackedTarget && trackedTarget !== e) {
    // 倒されたのが自分より手前の敵だった場合、trackedTargetは配列内で1つ前の
    // インデックスにずれているはずなので、実際の現在位置を探して追従する。
    const newIdx = battleState.enemies.indexOf(trackedTarget);
    if (newIdx !== -1) battleState.targetIdx = newIdx;
  }
  if (battleState.targetIdx >= battleState.enemies.length) {
    battleState.targetIdx = Math.max(0, battleState.enemies.length - 1);
  }
  // 2026/12/10 修正: 対象は選んだ時点で固定される仕様のため、対象が残りの敵へ
  // 移ったあともその敵が固定対象になる。「ロック中」表示と固定対象を一致させるため、
  // 敵が残っている間はロック状態を保つ(以前はロック中の敵が倒れると表示だけ外れていた)。
  battleState.isLockedOn = battleState.enemies.length > 0;

  if (battleState.enemies.length > 0) {
    updateHpBar();
    return false;
  }
  return true;
}

/**
 * 2026/12/03 追加(da): ムキムキマン挑戦の勝利処理。ステージクリア・金の宝箱・
 * 次ステージ解放はしない。勝てばムキムキマンが仲間になる(捕獲ではなく勝利で加入)。
 * 加入は pendingRecruits 経由で、endBattle → flushPendingRecruits が
 * パーティ(空きがあれば)かボックスへ入れる。戦闘終了後に島へ戻る。
 */
function runMukimukiChallengeVictory(captured: boolean): void {
  // 2026/12/24修正(周J): 勝利確定の時点で保存を許可する。従来は挑戦中
  // ブロックで加入保留+加入フラグの保存が効かず、勝利会話中に閉じると
  // 加入が消えていた。保存側は退避パーティを合成して書くため、
  // 退避した仲間が消えることはない。endBattleの戻し→加入は従来どおり。
  if (typeof confirmMukimukiChallengeVictory === 'function') confirmMukimukiChallengeVictory();
  const alreadyJoined = (typeof hasMukimukimanCompanion === 'function' && hasMukimukimanCompanion());
  if (!alreadyJoined && typeof TRAINER !== 'undefined') {
    const types = (typeof ENEMY_TYPES !== 'undefined') ? ENEMY_TYPES : null;
    const type = types ? types.find((t: any) => t && t.name === 'ムキムキマン') : null;
    if (type) {
      const captureBaseHp = (typeof type.captureBaseHp === 'number') ? type.captureBaseHp : (type.baseHp as number);
      const recruitStats = (typeof window.calcRecruitStats === 'function')
        ? window.calcRecruitStats(captureBaseHp, true)
        : { maxHp: Math.round(captureBaseHp * 1.15 * 1.3), hp: Math.round(captureBaseHp * 1.15 * 1.3 * 0.8), atk: Math.round((5 + captureBaseHp / 9) * 1.3) };
      const joinLevel = TRAINER.level || 1;
      const mpMax = (typeof window.calcMaxMp === 'function') ? window.calcMaxMp(joinLevel) : 30;
      const joined: Fighter = {
        name: 'ムキムキマン',
        color: type.color,
        hp: recruitStats.hp,
        maxHp: recruitStats.maxHp,
        atk: recruitStats.atk,
        typeRef: type,
        element: type.element,
        level: joinLevel,
        exp: 0,
        rarity: 3,
        mp: mpMax,
        maxMp: mpMax,
        equips: { 頭: null, 服: null, 足: null },
        isMukimukiAlly: true,
      };
      // タケオと同じく「人」なので鮮度は付けない(initFreshnessは呼ばない)。
      pendingRecruits.push({ fighter: joined, type });
      if (typeof storyFlags !== 'undefined') storyFlags.mukimukiJoined = true;
      if (typeof window.markMonsterCaught === 'function') {
        const isFirstCatch = window.markMonsterCaught('ムキムキマン');
        if (isFirstCatch && typeof pendingDexNewRegistrations !== 'undefined') pendingDexNewRegistrations.push(type);
        // 2026/12/08 追加(全図鑑達成報酬): 加入でも図鑑の判定をその場で走らせる
        if (isFirstCatch && typeof window.checkDexMilestones === 'function') window.checkDexMilestones();
      }
      if (typeof window.saveGame === 'function') window.saveGame(false);
      log('ムキムキマン が なかまになった！');
    }
  }
  const proceed = () => {
    battleScopedTimeout(() => showPostBattlePopups(() => {
      endBattle();
      if (typeof window.openIslandOverlay === 'function') window.openIslandOverlay();
    }), 900);
  };
  const lines = (typeof STORY !== 'undefined' && STORY.mukimukiChallengeWin) ? STORY.mukimukiChallengeWin : null;
  if (lines) {
    battleScopedTimeout(() => { showDialogue(lines, proceed); }, 500);
  } else {
    proceed();
  }
}
window.runMukimukiChallengeVictory = runMukimukiChallengeVictory;

/**
 * 2026/12/03 追加(df): 迷宮のトレーナー戦の勝利処理。ステージクリア・金の宝箱・
 * 次ステージ解放はしない。迷宮に残ったまま、通常の戦闘後ポップアップへ進む。
 * 初勝利だけ賞金(コイン 100 + ステージ×50)と野いちご2こを渡す。
 * フラグは storyFlags に残す(defeatedTrainer_<stage>_<floor>)。敗北・逃走では立たない。
 */
function runTrainerVictory(e: any): void {
  // 2026/12/08 変更(音): 人らしい声はトレーナーの敗北に使う (ユーザーの指定)。
  // 2026/12/10 変更(音): 声の性別をトレーナーの性別に合わせる付け替え(元素材のキャラ帰属で判定)。
  // 女の子は「きーー！くやしーーー！」「私もまだまだね…」「負けました…」の3種、
  // 男の子は「くっ、こんなはずでは……」「ちくしょー、覚えてろよぉ！」の2種を回す。
  if (typeof window.SFX !== 'undefined' && typeof window.SFX.voice === 'function') {
    const girl = !!(e && (e as any).trainerGender === 'girl');
    const keyLen = (((e as any).trainerKey || '') as string).length;
    const girlVoices = ['vFrustrated', 'vLadyDefeat', 'vGirlDefeat'];
    const boyVoices = ['vBoyDefeat1', 'vBoyDefeat2'];
    window.SFX.voice(girl ? girlVoices[keyLen % girlVoices.length] : boyVoices[keyLen % boyVoices.length]);
  }
  const key = (e as any).trainerKey || '';
  const stageNo = currentStageNo ?? 1;
  const flags: any = (typeof window.storyFlags !== 'undefined') ? window.storyFlags
    : ((typeof storyFlags !== 'undefined') ? storyFlags : {});
  const firstWin = !!key && !flags[key];
  if (firstWin) {
    flags[key] = true;
    const prizeCoins = 100 + stageNo * 50;
    const scaled = (typeof (window as any).scaleCoinReward === 'function')
      ? (window as any).scaleCoinReward(prizeCoins) : prizeCoins;
    if (typeof window.coins === 'number') window.coins += scaled;
    if (typeof window !== 'undefined' && typeof (window as any).recordStageRunCoins === 'function') (window as any).recordStageRunCoins(scaled);
    if (typeof window.updateCurrencyUI === 'function') window.updateCurrencyUI();
    if (typeof window.addCompostBerries === 'function') window.addCompostBerries(2);
    if (typeof window.saveGame === 'function') window.saveGame(false);
    log(`トレーナーに 勝った！ しょうきん ${scaled}コイン と 野いちご2こ を もらった！`);
  }
  const proceed = () => {
    battleScopedTimeout(() => showPostBattlePopups(() => { endBattle(); }), 900);
  };
  const lines = (e as any).trainerWinLines || null;
  if (lines && lines.length) {
    battleScopedTimeout(() => { showDialogue(lines, proceed); }, 500);
  } else {
    proceed();
  }
}
window.runTrainerVictory = runTrainerVictory;

/**
 * 2026/12/07 追加(ステージ2もち兵隊): イベント敵(eventStoryKey付き)に勝ったときの記録。
 * 以前は接触した時点でフラグを立てていたが、強制戦闘イベントでは
 * 「勝ったら再発生しない／逃走・全滅では再発生する」にするため、勝利時に立てる。
 * 同じイベントのフィールド敵(突進してきた仲間)も一緒に取り除く。
 * 捕獲で全員制した場合も勝利として扱う(呼び出し側の両経路から呼ぶ)。
 */
function markEventBattleVictory(e: any): void {
  const key = e && (e as any).eventStoryKey;
  if (!key) return;
  if (typeof window.storyFlags !== 'undefined') {
    window.storyFlags[key] = true;
    if (typeof window.saveGame === 'function') window.saveGame(false);
  }
  try {
    if (typeof enemies !== 'undefined' && Array.isArray(enemies)) {
      enemies.forEach((fe: any) => {
        if (fe && fe.alive && fe.eventStoryKey === key) {
          fe.alive = false;
          fe.chargeToPlayer = false;
          if (fe.mesh && typeof window.scene !== 'undefined' && window.scene) {
            window.scene.remove(fe.mesh);
            // フィールド敵の後片付けは clearStageObjects と同じ disposeStageGeometry にそろえる
            if (typeof disposeStageGeometry === 'function') disposeStageGeometry(fe.mesh);
            else if (typeof window.disposeModel === 'function') window.disposeModel(fe.mesh);
          }
        }
      });
    }
  } catch (err) { /* フィールド敵の片付けに失敗しても勝利記録は残す */ }
}
window.markEventBattleVictory = markEventBattleVictory;

/**
 * ボスを倒した/つかまえた直後の共通シーケンス。
 */
function runBossVictorySequence(captured: boolean): void {
  // 2026/12/26追加(周DU): 勝利会話・フィナーレ・倒れる演出の間だけ
  // 立てる印。セーブ置き換えの畳み(main.ts)が、boss-talk窓形の無い
  // フィナーレ会話も含めてボス会話として閉じられるようにする。
  // finishClear と endBattle で下ろす。
  (window as any).__bossVictorySequenceActive = true;
  // 2026/12/13追加: 裏ボス(ロックゴーレム/おこげ龍)は各ステージボスとは別の勝利セリフ
  const isGolemVictoryLines = (window as any).golemBossActive === true;
  const isDragonVictoryLines = (window as any).dragonBossActive === true;
  const lines = (isGolemVictoryLines && typeof (window as any).getGolemVictoryLines === 'function')
    ? (window as any).getGolemVictoryLines()
    : (isDragonVictoryLines && typeof (window as any).getDragonVictoryLines === 'function')
      ? (window as any).getDragonVictoryLines()
    : (typeof window.getBossVictoryLines === 'function') ? window.getBossVictoryLines(currentStageNo ?? 1) : null;

  // 2026/12/16 追加(ユーザー指定): ボスは最後に喋ってから倒れる。
  // 撃破直後にボスモデルを「よろけながら立つ」状態で受け取り、会話が
  // 終わってから倒れるモーション+黒い靄へ移す。捕獲時は弁当の中なので対象外。
  const claimedBossName = (!captured && typeof (window as any).claimBossDefeatDialogue === 'function')
    ? (window as any).claimBossDefeatDialogue() as string | null
    : null;
  let bossFallReleased = false;
  const releaseBossFallThen = (next: () => void) => {
    if (bossFallReleased || claimedBossName === null || typeof (window as any).releaseBossDefeatFall !== 'function') {
      next();
      return;
    }
    bossFallReleased = true;
    const box = document.getElementById('dialogue-box');
    if (box) box.classList.remove('boss-talk');
    (window as any).onDialogueLineShown = undefined;
    if (typeof window.endBattleCameraCinematic === 'function') window.endBattleCameraCinematic();
    (window as any).releaseBossDefeatFall(next);
  };

  // 2026/12/25修正(周BK): 勝利が確定した時点で、クリア記録・次ステージ
  // 解放・初回報酬・加入(タケオ/桜餅)・ステージ5の修行経験値と魔法の
  // フォーク・裏ボス撃破フラグを確定して保存する。従来は勝利会話→
  // 倒れる演出→フィナーレのあとに付けていたため、会話中に再読み込み
  // すると経験値・コイン・撃破記録だけが離脱時オートセーブに残り、
  // クリアと加入が消えたまま再戦になっていた(報酬の二重増え・捕獲
  // ロックだけ先に解ける)。宝箱・ゲート・バナー・BGM・帰還予約の
  // 表示と配置は従来どおり finishClear で行う。数値・報酬量は不変。
  let victoryRecordsCommitted = false;
  const commitVictoryRecords = () => {
    if (victoryRecordsCommitted) return;
    victoryRecordsCommitted = true;
    commitStageClearRecords();
    if (currentStageNo === 12 && typeof window.recruitTakeoPermanently === 'function'
        && !(typeof takeoRecruited !== 'undefined' && takeoRecruited)) {
      takeoRecruited = true;
      window.recruitTakeoPermanently();
    }
    if (currentStageNo === 13 && typeof window.recruitSweetPotatoPermanently === 'function'
        && !(typeof window.party !== 'undefined' && window.party.some((f: Fighter) => f.isSweetPotatoAlly))) {
      window.recruitSweetPotatoPermanently();
      if (typeof window.storyFlags !== 'undefined') window.storyFlags.sweetPotatoJoined = true;
    }
    if (currentStageNo === 5 && typeof window.gainExp === 'function' && typeof window.getPlayerFighters === 'function') {
      const TRAINING_BONUS_EXP = 200;
      if (typeof window !== 'undefined' && typeof (window as any).recordStageRunExp === 'function') (window as any).recordStageRunExp(TRAINING_BONUS_EXP);
      window.getPlayerFighters().forEach((f: Fighter) => { if (f.hp > 0) window.gainExp(f, TRAINING_BONUS_EXP); });
      if (typeof window.storyFlags !== 'undefined') window.storyFlags.hasMagicFork = true;
    }
    // 2026/12/26修正(周CQ): ステージ17の麹の精加入とエンディング予約も
    // 勝利確定時点で確定する。従来はフィナーレ会話完了後だったため、
    // 会話中に再読み込みするとクリア記録だけが残り、加入と予約は
    // 菌王に再戦して勝つまで取り戻せなかった(タケオ/桜餅と同じ形)。
    // 加入・予約とも冪等なので、フィナーレ側の再呼び出しで二重にならない。
    if (currentStageNo === 17 && currentMapMode === 'bossArena') {
      if (typeof (window as any).grantKojiSprite === 'function') (window as any).grantKojiSprite();
      if (typeof window.queueEnding === 'function') window.queueEnding();
    }
    if ((window as any).golemBossActive === true && typeof window.storyFlags !== 'undefined') {
      window.storyFlags.stoneGolemDefeated = true;
    }
    if ((window as any).dragonBossActive === true && typeof window.storyFlags !== 'undefined') {
      window.storyFlags.dragonKingDefeated = true;
    }
    if (typeof window.saveGame === 'function') window.saveGame(false);
  };
  commitVictoryRecords();

  // 2026/12/04 変更(eb): 旧ステージ16連戦(龍→菌王3段階)は廃止。ステージ16は龍のひげ飴の精だけ、
  // 菌王はステージ17で「1体の3形態変化」として戦う。ステージ17の決着時だけ proceed 内で
  // フィナーレ会話と麹の精の加入を挟んでから通常のクリア処理へ進む。
  const proceed = () => {
    // 2026/11/21 追加: イベント難破船(ステージ番号101)のボスを倒した時は、会話 → 報酬・ブルーチーズの精 → 通常のクリア処理。
    if (currentStageNo === 101 && currentMapMode === 'bossArena' && typeof window.runEventWreckFinale === 'function') {
      window.runEventWreckFinale(() => releaseBossFallThen(finishClear));
      return;
    }
    // 第2章「忘れられた倉庫」(ステージ番号102): 会話 → 報酬・梅干しの精 → 通常のクリア処理。
    if (currentStageNo === 102 && currentMapMode === 'bossArena' && typeof window.runEventWarehouseFinale === 'function') {
      window.runEventWarehouseFinale(() => releaseBossFallThen(finishClear));
      return;
    }
    // 2026/12/03 追加(cp): 第3章「おかし工房の市場」(ステージ番号103): 会話 → 報酬 → 通常のクリア処理。
    if (currentStageNo === 103 && currentMapMode === 'bossArena' && typeof window.runEventMarketFinale === 'function') {
      window.runEventMarketFinale(() => releaseBossFallThen(finishClear));
      return;
    }
    if (currentStageNo === 105 && currentMapMode === 'bossArena' && typeof (window as any).runEventFishGrudgeFinale === 'function') {
      (window as any).runEventFishGrudgeFinale(() => releaseBossFallThen(finishClear));
      return;
    }
    if (currentStageNo === 104 && currentMapMode === 'bossArena' && typeof window.runEventSpaceStationFinale === 'function') {
      window.runEventSpaceStationFinale(() => releaseBossFallThen(finishClear));
      return;
    }
    // 2026/12/04 変更(eb): ステージ17の最終戦は菌王1体の3形態変化(1回の戦闘)。
    // のこりび菌王(第3形態+覚醒)を倒した時だけ、フィナーレ会話→麹の精の加入→
    // エンディング予約のあと、通常のクリア処理へ。ステージ16は龍のひげ飴の精だけに
    // なったので、専用ブロックは無く、そのまま finishClear()(ステージ17が解放される)。
    if (currentStageNo === 17 && currentMapMode === 'bossArena' && typeof window.runStage17Finale === 'function') {
      window.runStage17Finale(() => releaseBossFallThen(finishClear));
      return;
    }
    releaseBossFallThen(finishClear);
  };

  const finishClear = () => {
    (window as any).__bossVictorySequenceActive = false; // 周DU: 会話・倒れる演出は終わり、ここからは宝箱・帰還の表示だけ
    if (!victoryRecordsCommitted && currentStageNo === 12 && typeof window.recruitTakeoPermanently === 'function'
        && !(typeof takeoRecruited !== 'undefined' && takeoRecruited)) {
      takeoRecruited = true;
      window.recruitTakeoPermanently();
      if (typeof window.saveGame === 'function') window.saveGame(false);
    }
    if (!victoryRecordsCommitted && currentStageNo === 13 && typeof window.recruitSweetPotatoPermanently === 'function'
        && !(typeof window.party !== 'undefined' && window.party.some((f: Fighter) => f.isSweetPotatoAlly))) {
      window.recruitSweetPotatoPermanently();
      if (typeof window.storyFlags !== 'undefined') window.storyFlags.sweetPotatoJoined = true;
      if (typeof window.saveGame === 'function') window.saveGame(false);
    }
    if (currentStageNo === 5 && typeof window.gainExp === 'function' && typeof window.getPlayerFighters === 'function') {
      const TRAINING_BONUS_EXP = 200;
      // 周BK: 経験値と魔法のフォークのフラグは勝利確定時(commitVictoryRecords)に
      // 確定済み。ここでは案内だけを従来のタイミングで出す(二重付与しない)。
      if (!victoryRecordsCommitted) {
        if (typeof window !== 'undefined' && typeof (window as any).recordStageRunExp === 'function') (window as any).recordStageRunExp(TRAINING_BONUS_EXP);
        window.getPlayerFighters().forEach((f: Fighter) => { if (f.hp > 0) window.gainExp(f, TRAINING_BONUS_EXP); });
        // 2026/09/11 追加: 海の精霊からもらう「魔法のフォーク」。マロンライダー撃破時の
        // とどめミニゲーム(showFinisherDrawMinigame)を解放するフラグ。
        if (typeof window.storyFlags !== 'undefined') window.storyFlags.hasMagicFork = true;
      }
      log(`しゅぎょうの せいかで、けいけんち+${TRAINING_BONUS_EXP}を みんなが えた！`);
      if (typeof window.showToast === 'function') window.showToast('しゅぎょうの せいかで、ぐっと つよくなった気がする！');
    }
    let chestSpawned = false;
    // 2026/12/13追加(裏ボス): ゴーレム/龍の撃破記録と専用宝箱ID。
    // 宝箱IDに golem/dragon を含めることで、開封時に赤いゲートが再出現しない。
    const isGolemVictory = (window as any).golemBossActive === true;
    const isDragonVictory = (window as any).dragonBossActive === true;
    if (isGolemVictory) {
      (window as any).golemBossActive = false;
      if (typeof window.storyFlags !== 'undefined') window.storyFlags.stoneGolemDefeated = true;
    }
    if (isDragonVictory) {
      (window as any).dragonBossActive = false;
      if (typeof window.storyFlags !== 'undefined') window.storyFlags.dragonKingDefeated = true;
    }
    let hiddenGateSpawned = false;
    if (typeof window.spawnChest === 'function' && currentMapMode === 'bossArena') {
      // 2026/11/10 修正: クリア済みのステージ(金の宝箱を開封済み)では宝箱は出ない。以前はそれでも
      // 「出現した！」と案内して宝箱待ちの帰還タイマー(15秒)にしていたため、宝箱が無いのに島へ戻れなかった。
      // 2026/12/06 変更(宝箱レア度): ボスの金の宝箱は再戦時にも出現する (初回=証のみ、再戦=装備1品)。
      chestSpawned = window.spawnChest(0, -8, true, isGolemVictory ? 'stage12-golem-boss-reward-chest' : isDragonVictory ? 'stage16-dragon-boss-reward-chest' : null, true, true) !== false; // 途中出現はせり上がり(ループ22統合)
      if (typeof window.showToast === 'function' && chestSpawned) {
        window.showToast(captured
          ? 'ボスを弁当につめた！ 金の宝箱が出現した！ 取ってから しまにもどろう'
          : 'ボスを倒した！ 金の宝箱が出現した！ 取ってから しまにもどろう');
      }
    }
    // 2026/12/13変更(裏ボス): マロンライダーを倒したら、金の宝箱と赤いゲートを
    // 同時に出す。ゲートはゴゴゴとせり上がる演出つきで、宝箱を開ける前は入れない。
    // 宝箱の直後に出すことで、ゲート出現の案内トーストが最後に残る。
    if (currentStageNo === 12 && !isGolemVictory && currentMapMode === 'bossArena'
        && typeof (window as any).spawnStoneGolemGate === 'function') {
      (window as any).golemGatePending = true;
      (window as any).spawnStoneGolemGate();
      hiddenGateSpawned = true;
    }
    battleScopedTimeout(() => showPostBattlePopups(endBattle), 900);
    // 宝箱なしの通常ボスだけは、勝利リザルトを閉じた後に島へ戻す。
    // 待ち時間の長さで判定すると、EXボスや宝箱表示の短いタイマーまで巻き込む。
    // 2026/12/09 修正(実機指摘): 宝箱が出たときは撃破から15秒の自動帰還をやめ、
    // リザルトを閉じたあとに宝箱の見張り帰還へ切り替える (開け損ね防止)。
    if (chestSpawned) scheduleBossChestReturn();
    // ゲートが出ている間は自動で島へ戻さない(任意の強敵)。長めの保険だけ張る。
    else if (hiddenGateSpawned) scheduleBossReturn(30 * 60 * 1000);
    else scheduleBossReturn(1800, true);
    log('ステージクリア！');
    unlockNextStageAndSave();
    // 2026/12/06 追加(クリア演出): クリア保存が済んだあとで、島へ戻ったときの
    // 「仲間全員で喜ぶ一幕→リザルト」用の保留データを置く。保存・解放の処理は
    // 上の unlockNextStageAndSave で完了済みで、演出側はこのデータを消費するだけ
    // (演出を途中で閉じてもクリア処理が二重に走ることはない)。
    // 2026/12/11 変更(獲得台帳): 戦利品は宝箱の中身だけではなく、この入場中の
    // 獲得全部(コイン・経験値・捕獲・宝箱・レベルアップ・図鑑など)を台帳から出す。
    // 宝箱を開けたあとと島帰還の結果表示時点で台帳から集計し直すため、ここでは仮置き。
    {
      const stageList: any[] = (window as any).STAGES || [];
      const stageDef = stageList.find((s: any) => s.no === currentStageNo);
      const eventStageNames: Record<number, string> = {
        101: 'カビた難破船', 102: '忘れられた倉庫', 103: 'おかし工房の市場', 104: '星くず宇宙ステーション', 105: '魚のうらみ',
      };
      (window as any).pendingStageClearCelebration = {
        stageNo: currentStageNo,
        stageName: stageDef ? stageDef.name : (eventStageNames[currentStageNo as number] || ''),
        loot: (typeof window !== 'undefined' && typeof (window as any).buildStageRunLootEntries === 'function'
          ? (window as any).buildStageRunLootEntries() : []) as any[],
        hadChest: chestSpawned,
      };
    }
  };

  if (lines && typeof window.showDialogueOnce === 'function') {
    const victoryDialogueDelay = currentStageNo === 4 ? 1200 : 500;
    // 2026/12/24 修正(周C点検): 裏ボスは各ステージボスとは別の勝利セリフなのに、
    // ゴーレムだけ既読フラグがステージ12ボス(マロンライダー)と共通だった。
    // ゲートはマロン撃破後にしか出ないため、ゴーレムの勝利会話は常に既読扱いで
    // 最後の一言に潰れていた。龍(seenDragonVictory)と同じく専用フラグにする。
    const victoryFlag = isDragonVictoryLines ? 'seenDragonVictory'
      : isGolemVictoryLines ? 'seenGolemVictory'
      : `seenBossVictory_stage${currentStageNo}`;
    // 2026/11/26 修正: 生 setTimeout だと、待ち時間中に戦闘が終わっても(リタイア等)会話と proceed が走り、
    // 終わった戦闘の後始末(帰還予約・宝箱)だけが実行されていた。戦闘スコープのタイマーにして endBattle で一緒に消す。
    battleScopedTimeout(() => {
      if (typeof triggerStoryBattleCutscene === 'function') triggerStoryBattleCutscene(currentStageNo ?? 1, 'victory');
      // 2026/12/16 追加(ユーザー指定): 最初(導入会話)と同じ会話形式で最後に喋る。
      // boss-talk の会話窓+話者へ寄るカメラを勝利会話にも付け、終わったら倒れる。
      const dialogueBox = document.getElementById('dialogue-box');
      const bossTalkName = claimedBossName
        || ((lines as any[]).find((l: any) => l && typeof l === 'object' && l.name)?.name as string)
        || '';
      const beginBossTalk = () => {
        if (captured) return; // 捕獲時は弁当の中。倒れる演出も会話形式の寄りも付けない
        if (dialogueBox) dialogueBox.classList.add('boss-talk');
        (window as any).onDialogueLineShown = (speaker: string) => {
          if (typeof (window as any).focusCameraOnDialogueSpeaker === 'function') {
            (window as any).focusCameraOnDialogueSpeaker(speaker, bossTalkName);
          }
        };
      };
      const endBossTalkThenFall = () => {
        if (dialogueBox) dialogueBox.classList.remove('boss-talk');
        (window as any).onDialogueLineShown = undefined;
        releaseBossFallThen(proceed);
      };
      // 2026/12/04 追加(ec): ステージ4の勝利会話では、黒いしぶき=寄生虫がタケオに
      // 取りつく様子を3Dでも見せる(会話の行に同期して寄生虫が動き、終わったら片付ける)。
      if (currentStageNo === 4 && typeof window.beginStage4ParasiteScene === 'function') {
        window.beginStage4ParasiteScene();
        beginBossTalk();
        window.showDialogueOnce(victoryFlag, lines, () => {
          if (typeof window.endStage4ParasiteScene === 'function') window.endStage4ParasiteScene();
          endBossTalkThenFall();
        });
        return;
      }
      beginBossTalk();
      const alreadySeenVictory = typeof window.storyFlags !== 'undefined' && !!window.storyFlags[victoryFlag];
      if (alreadySeenVictory && claimedBossName && typeof window.showDialogue === 'function') {
        // 再戦時は長い勝利会話は出さないが、最後の一言だけは毎回喋ってから倒れる
        window.showDialogue([{ name: claimedBossName, text: '……くっ、ここまでか……！' }], endBossTalkThenFall);
      } else {
        window.showDialogueOnce(victoryFlag, lines, endBossTalkThenFall);
      }
    }, victoryDialogueDelay);
  } else {
    // 勝利セリフが無いボス(イベント103/105・ステージ17等)はフィナーレ会話が
    // 最後の会話になるので、そちらに同じ会話形式を付けてから倒れる
    if (claimedBossName !== null) {
      const dialogueBox = document.getElementById('dialogue-box');
      if (dialogueBox) dialogueBox.classList.add('boss-talk');
      (window as any).onDialogueLineShown = (speaker: string) => {
        if (typeof (window as any).focusCameraOnDialogueSpeaker === 'function') {
          (window as any).focusCameraOnDialogueSpeaker(speaker, claimedBossName || '');
        }
      };
    }
    const hasFinaleDialogue = currentStageNo === 103 || currentStageNo === 105 || currentStageNo === 17;
    if (claimedBossName && !hasFinaleDialogue && typeof window.showDialogue === 'function') {
      // 勝利セリフもフィナーレも無いボス(ステージ10等)は最後の一言を喋ってから倒れる
      battleScopedTimeout(() => {
        window.showDialogue([{ name: claimedBossName, text: '……くっ、ここまでか……！' }], proceed);
      }, 500);
      return;
    }
    proceed();
  }
}

/** 2026/12/03 追加(バグ修正の弾・大1): ボスを倒した・つかまえたとき、ボスが呼んだ敵(分身・召喚された仲間)も消える。
 * 以前は分身だけ消えていて、召喚された雑魚が残ると勝利処理が走らず、クリア・宝箱・解放が無かった。
 * 呼んだ敵には isSummoned が付いている(分身は buildBossClone、仲間は battle-ui.ts の召喚で付ける)。 */
function removeBossSummonedMinions(e: BattleEnemy): void {
  if (typeof battleState === 'undefined' || !battleState || !battleState.enemies) return;
  const living = battleState.enemies.filter((m: BattleEnemy) => m !== e && m.alive && (m as any).isSummoned);
  if (living.length === 0) return;
  const clones = living.filter((m: BattleEnemy) => (m as any).isClone);
  const summoned = living.filter((m: BattleEnemy) => !(m as any).isClone);
  living.forEach((m: BattleEnemy) => { removeEnemyFromBattle(m); });
  if (clones.length > 0) log('分身が 消えた！');
  if (summoned.length > 0) log('よんだ仲間が 消えた！');
}

/** 2026/12/04 追加(eb): 敵の光スキルで復活できる敵かどうか。
 * 対象はザコのみ。ボス・EXボス・分身・召喚した仲間・特殊戦闘(トレーナー/
 * ムキムキマン挑戦)の敵は対象外。すでに1回復活した敵(revivedByLight)も対象外。 */
function isLightReviveEligible(e: BattleEnemy): boolean {
  if (!e) return false;
  if (e.isBoss || e.isExBoss) return false;
  if ((e as any).isClone || (e as any).isSummoned) return false;
  if ((e as any).revivedByLight) return false;
  if ((e as any).isTrainerBattle || (e as any).isMukimukiChallenge) return false;
  if ((e as any).isArenaBattle) return false;
  return true;
}
(window as any).isLightReviveEligible = isLightReviveEligible;

/** 2026/12/04 追加(eb): たおれたザコを光復活の対象プール(battleState.faintedEnemies)へ控える。
 * 捕獲された敵はここを通らない(handleEnemyDefeated は撃破専用)ので、復活対象にならない。 */
function recordFaintedEnemy(e: BattleEnemy): void {
  if (typeof battleState === 'undefined' || !battleState) return;
  // 2026/12/08 追加(アリーナ作り直しC): アリーナ敵は相手の復活技の対象になるため、
  // 光復活の対象プールとは別に控える(1体につき復活は1回まで。arenaRevivedで判定)。
  if ((e as any).isArenaBattle) {
    if (!Array.isArray((battleState as any).arenaFaintedEnemies)) (battleState as any).arenaFaintedEnemies = [];
    if (!(battleState as any).arenaFaintedEnemies.includes(e)) (battleState as any).arenaFaintedEnemies.push(e);
    return;
  }
  if (!isLightReviveEligible(e)) return;
  if (!Array.isArray(battleState.faintedEnemies)) battleState.faintedEnemies = [];
  if (!battleState.faintedEnemies.includes(e)) battleState.faintedEnemies.push(e);
}
(window as any).recordFaintedEnemy = recordFaintedEnemy;

/** 2026/12/05 追加(後半ペーシング調整): ステージ15〜17の雑魚だけに掛かる経験値ボーナス倍率。
 * 本体は config.ts の lateStageExpMult。本体が無い/対象外ステージ/ボス・EXボスのときは 1。
 * 撃破 (handleEnemyDefeated) と捕獲 (この下の捕獲成功処理) の両方から使う。 */
function lateStageTrashExpMult(e: BattleEnemy): number {
  if (!e || e.isBoss || (e as any).isExBoss) return 1;
  if (typeof (window as any).lateStageExpMult !== 'function') return 1;
  return (window as any).lateStageExpMult(typeof currentStageNo === 'number' ? currentStageNo : null);
}

/**
 * 2026/12/24修正(周M・報酬経路): けいけんブーストの消費を「勝利リザルト表示時」
 * から「その戦闘で最初に経験値を得た時点」へ移す。従来は敵を倒して経験値を
 * 得たあと逃げる/全滅する/リタイアすると、ブーストが減らないまま経験値だけ
 * 2倍・3倍で残り、1回ぶんで何戦でも稼げた。消費は1戦闘に1回だけ
 * (expBoostConsumedKind に種類を覚え、同じ戦闘の2体目以降も同じ倍率で
 * 経験値を得られる)。経験値0の敵(分身・召喚など)だけでは消費しない。
 * 倍率・残り戦数の数値自体は変えない。
 */
function resolveExpBoostForBattle(willGainExp: boolean): { mult: number; gold: boolean } {
  const w = window as any;
  const kind = w.expBoostConsumedKind as ('gold' | 'normal' | null | undefined);
  if (kind === 'gold') return { mult: typeof w.EXP_BOOST_GOLD_MULT === 'number' ? w.EXP_BOOST_GOLD_MULT : 3, gold: true };
  if (kind === 'normal') return { mult: typeof w.EXP_BOOST_MULT === 'number' ? w.EXP_BOOST_MULT : 2, gold: false };
  if (!willGainExp || typeof consumables === 'undefined' || !consumables) return { mult: 1, gold: false };
  if (consumables.expBoostGoldBattles > 0) {
    consumables.expBoostGoldBattles--;
    w.expBoostConsumedKind = 'gold';
    if (typeof w.saveGame === 'function') w.saveGame(false);
    return { mult: typeof w.EXP_BOOST_GOLD_MULT === 'number' ? w.EXP_BOOST_GOLD_MULT : 3, gold: true };
  }
  if (consumables.expBoostBattles > 0) {
    consumables.expBoostBattles--;
    w.expBoostConsumedKind = 'normal';
    if (typeof w.saveGame === 'function') w.saveGame(false);
    return { mult: typeof w.EXP_BOOST_MULT === 'number' ? w.EXP_BOOST_MULT : 2, gold: false };
  }
  return { mult: 1, gold: false };
}
window.resolveExpBoostForBattle = resolveExpBoostForBattle;

/** 敵を倒したときの共通処理 (経験値・コイン獲得・ステージクリア判定) */
/**
 * 2026/12/06 追加(宝箱見直し Phase 3): 雑魚専用装備のドロップ抽選。
 * 対象種 (SIGNATURE_EQUIP_DEFS) の雑魚を倒したときだけ抽選し、当たればその場で入手する。
 * ボス・分身・召喚・対戦系の敵は対象外 (PvP は別エンジンなので元々ここを通らない)。
 * 表示は勝利リザルトの pendingBattleDrops に1〜2行で出す。
 */
function maybeDropSignatureEquip(e: BattleEnemy): void {
  if (!e || !e.type) return;
  if (e.isBoss || e.isExBoss) return;
  if ((e as any).isTrainerBattle || (e as any).isMukimukiChallenge) return;
  if ((e as any).isArenaBattle) return;
  if ((e as any).isSummoned || (e as any).isClone) return;
  if ((e as any).revivedByLight) return; // 2026/12/17 修正: 光復活の再撃破は報酬なし(EXP・コインとそろえる)
  if (typeof getSignatureEquipDefForSpecies !== 'function' || typeof grantSignatureEquip !== 'function') return;
  const def = getSignatureEquipDefForSpecies(e.type.name);
  if (!def) return;
  if (Math.random() >= def.dropRate) return;
  const granted = grantSignatureEquip(def.key);
  if (!granted) return;
  pendingBattleDrops.push(`🎁 ${e.type.name} が 「${def.name}」 を落とした！`);
  log(`「${def.name}」 を手に入れた！（${e.type.name} の専用装備）`);
  if (granted.isFirstForSpecies) {
    pendingBattleDrops.push(`📖 ずかんに ${e.type.name} の専用装備が記録された！`);
  }
}
window.maybeDropSignatureEquip = maybeDropSignatureEquip;

/**
 * 2026/12/06 追加(ボスラッシュ撤廃・図鑑設定の付け替え): ボスを倒した記録。
 * 捕獲できない種族の設定2(そのボスを通算2回倒すと開く)の導出に使う。
 * トレーナー戦では記録しない(PvPは別エンジンでここを通らない)。
 * 形態変化・覚醒の途中では handleEnemyDefeated の早期returnで弾かれるため、
 * 最終ボスは倒した時点の形態名(のこりび菌王)で記録される。
 * EXボスの「怒りの〜」は recordLoreBossDefeat 側で素の種族名に寄せる。
 */
function recordLoreBossDefeatForEnemy(e: BattleEnemy): void {
  if (!e || !e.type) return;
  // 2026/12/11 変更(衛兵ボスの捕獲ロック): 衛兵隊長 (isGuardBoss のボスの種) の
  // 撃破も記録する。記録が無いと初回捕獲ロックが永久に解けない。
  // 通常種の守り配置・板チョコは isBossSpeciesForCapture で除く。
  const guardBossSpecies = !!(e as any).isGuardBoss
    && typeof (window as any).isBossSpeciesForCapture === 'function'
    && (window as any).isBossSpeciesForCapture(e);
  if (!e.isBoss && !e.isExBoss && !guardBossSpecies) return;
  if ((e as any).isTrainerBattle) return;
  // loop15: 無限の島・ボスラッシュの撃破を本線の倒した記録へ混ぜない
  // (初回捕獲ロックの先行解除・図鑑設定の先行解放・再戦セリフ混入)
  if ((e as any).isInfiniteBoss || (e as any).isBossRush) return;
  if (typeof window !== 'undefined' && typeof window.recordLoreBossDefeat === 'function') {
    window.recordLoreBossDefeat(e.type.name);
  }
}
(window as any).recordLoreBossDefeatForEnemy = recordLoreBossDefeatForEnemy;

function handleEnemyDefeated(e: BattleEnemy): void {
  // 2026/12/04 追加(eb): ステージ17の最終戦は菌王1体の形態変化。
  // 第1・第2形態を倒しても戦闘は終わらず、次の形態に変化する(報酬・勝利処理は走らない)。
  // 第3形態(のこりび菌王)は変化しないので、この下の第2形態(覚醒)チェックへ進む。
  if (typeof window.maybeTransformKinKingForm === 'function' && window.maybeTransformKinKingForm(e)) return;
  // 2026/12/03 追加(バグ修正の弾・B3): 混乱の自滅などで倒れたボスは、ここで第2形態をチェックする。
  // 復活したら勝利処理は走らせない(第2形態を倒したときに、またここを通る)。
  // 混乱の自滅(performEnemyActionCore の混乱攻撃)は maybeTriggerBossPhase2 を呼ばずに
  // ここへ来るので、ここでチェックしないと第2形態を飛ばしてボス勝利が走ってしまう。
  if (e.isBoss && !e.isPhase2 && typeof window.maybeTriggerBossPhase2 === 'function') {
    window.maybeTriggerBossPhase2(e);
    if (e.isPhase2) return;
  }
  // 2026/12/24: あやつりココナッツは報酬・図鑑・ドロップなし。
  // 殻を倒したら離脱中の味方を傷つけず戻し、通常の撃破処理へは入れない。
  if ((e as any).isCoconutShell) {
    if ((e as any).defeatHandled) return;
    (e as any).defeatHandled = true;
    if (typeof window.updateStatusOverheadIcon === 'function') window.updateStatusOverheadIcon(e);
    log(`${e.type.name} をたおした！`);
    const boss = (e as any).coconutShellBoss as BattleEnemy | null;
    if (boss && typeof (window as any).releaseCoconutTakeover === 'function') {
      (window as any).releaseCoconutTakeover(boss, 'shell');
    } else {
      removeEnemyFromBattle(e);
    }
    return;
  }
  // 2026/11/21 追加: 同じ敵について2回呼ばれても、経験値・コイン・ボス撃破の処理が二重にならないようにする。
  // (ボス撃破の処理が2回走ると、ステージ16の連戦の段階が1つ飛んだり、報酬や宝箱が二重になったりする)
  if ((e as any).defeatHandled) return;
  (e as any).defeatHandled = true;
  // 2026/12/06 追加(図鑑設定の付け替え): ボス撃破を1回だけ記録する(defeatHandled の後)。
  if (typeof recordLoreBossDefeatForEnemy === 'function') recordLoreBossDefeatForEnemy(e);
  // 2026/12/02 追加(F): たおれたら頭上の状態アイコンをすぐ消す
  // (removeEnemyFromBattle の後だと battleState.enemies から外れていてモデルが探せないため、ここで消す)
  if (typeof window.updateStatusOverheadIcon === 'function') window.updateStatusOverheadIcon(e);
  log(`${e.type.name} をたおした！`);

  if (typeof window.spawnVictoryParticles === 'function') window.spawnVictoryParticles();

  // 2026/12/08 変更(アリーナ作り直しC): アリーナでは経験値・コインの通常報酬を出さない
  // (報酬はアリーナ結果記録の応答で付与する。「0 のけいけんち」の表示も出さない)。
  // 2026/12/25 修正(周AD): ボス撃破時は経験値付与より前にココナッツ化を解く。
  // 従来は付与後に戻していたため、離脱中の味方だけ「みかた全員が
  // けいけんちをえた」表示に反して経験値を受け取れなかった。
  if (e.isBoss && typeof (window as any).releaseCoconutTakeover === 'function') {
    (window as any).releaseCoconutTakeover(e, 'boss');
  }
  if (!(e as any).isArenaBattle) {
  const rareExpMult = (typeof window.getDiscountStickerExpMult === 'function')
    ? window.getDiscountStickerExpMult(e)
    : (e.isDiscountSticker
      ? ((typeof window.DISCOUNT_STICKER_EXP_MULT === 'number') ? window.DISCOUNT_STICKER_EXP_MULT : 30)
      : 1);
  // 2026/12/02 追加(ダイヤショップ刷新): けいけんブースト。のこり戦数がある間、けいけんち2倍。
  // 2026/12/09 追加(店の品揃えパワーアップ): ゴールド(3倍)が残っていればそちらを優先する
  const expBoostBase = (typeof e.type.rewardBaseHp === 'number' ? e.type.rewardBaseHp : e.type.baseHp) * 0.5 * rareExpMult * (typeof (e as any).rewardExpMult === 'number' ? (e as any).rewardExpMult : 1) * ((typeof dexExpBonusMult === 'number') ? dexExpBonusMult : 1) * (typeof lateStageTrashExpMult === 'function' ? lateStageTrashExpMult(e) : 1);
  const expBoost = (typeof resolveExpBoostForBattle === 'function') ? resolveExpBoostForBattle(expBoostBase > 0) : { mult: 1, gold: false };
  const expBoostGoldActive = expBoost.gold;
  const expBoostMult = expBoost.mult;
  const gainedExp = Math.round(((typeof e.type.rewardBaseHp === 'number') ? e.type.rewardBaseHp : e.type.baseHp) * 0.5 * rareExpMult * (typeof (e as any).rewardExpMult === 'number' ? (e as any).rewardExpMult : 1) * ((typeof dexExpBonusMult === 'number') ? dexExpBonusMult : 1) * expBoostMult * (typeof lateStageTrashExpMult === 'function' ? lateStageTrashExpMult(e) : 1));
  if (expBoostMult > 1) log(expBoostGoldActive ? 'けいけんブースト・ゴールド！ けいけんちが 3倍になった！' : 'けいけんブースト！ けいけんちが 2倍になった！');
  if (e.isDiscountSticker) log(`${e.discountTier === '50' ? '半額' : '3割引き'}！ 経験値${rareExpMult * 100}％！`);
  // 2026/12/03 修正(小バグB8): ログ・リザルトには食中毒の倍率を掛けたあとの値を出す。
  // gainExp() の中で倍率を掛けるため、掛ける前の値だと実際に増えた量と合わない。
  // gainExp() に渡す gainedExp 自体はそのまま(中で倍率が掛かる)。
  const gainedExpShown = (typeof window.foodPoisonRewardMult === 'number') ? Math.round(gainedExp * window.foodPoisonRewardMult) : gainedExp;
  let gainedCoins = Math.round((((typeof e.type.rewardBaseHp === 'number') ? e.type.rewardBaseHp : e.type.baseHp) * 0.3 + 2) * (typeof (e as any).rewardCoinMult === 'number' ? (e as any).rewardCoinMult : 1) * ((typeof dexCoinBonusMult === 'number') ? dexCoinBonusMult : 1));
  if (typeof window.foodPoisonRewardMult === 'number') gainedCoins = Math.round(gainedCoins * window.foodPoisonRewardMult);
  gainedCoins = (typeof (window as any).scaleCoinReward === 'function' ? (window as any).scaleCoinReward(gainedCoins) : gainedCoins); // 2026/12/02: コイン全体倍率(config.ts COIN_REWARD_MULT)
  log(`みかた全員が ${gainedExpShown} のけいけんちをえた！`);
  log(`コイン+${gainedCoins} を手に入れた！`);
  if ((e as any).isSillyMimic) log('あほなミミックは コインを たくさん 持っていた！'); // 2026/12/03 追加(db)
  if (typeof window.coins === 'number') window.coins += gainedCoins;
  if (typeof window.updateCurrencyUI === 'function') window.updateCurrencyUI();
  // 2026/09 追加: 統合バトル勝利リザルト画面(showBattleVictoryResults)に渡すため、
  // 直近の獲得コイン・経験値をwindowに退避しておく
  // 2026/10/13 修正: 複数の敵を倒した戦闘で、リザルトが最後の1体ぶんしか出ていなかった。戦闘中は足し合わせる(startBattleで0に戻す)
  window.lastBattleRewardExp = (window.lastBattleRewardExp || 0) + gainedExpShown;
  window.lastBattleRewardCoins = (window.lastBattleRewardCoins || 0) + gainedCoins;
  // 2026/12/11 追加(獲得台帳): 入場中の獲得として記録する (台帳が無い場面では何もしない)
  if (typeof window !== 'undefined' && typeof (window as any).recordStageRunCoins === 'function') (window as any).recordStageRunCoins(gainedCoins);
  if (typeof window !== 'undefined' && typeof (window as any).recordStageRunExp === 'function') (window as any).recordStageRunExp(gainedExpShown);

  if (typeof window.getAllFighters === 'function') {
    window.getAllFighters().forEach((f: Fighter) => {
      if (f.hp > 0 && !(f as any).coconutTaken && typeof window.gainExp === 'function') window.gainExp(f, gainedExp);
    });
  }

  }

  // 2026/12/06 追加(宝箱見直し Phase 3): 雑魚専用装備の戦闘ドロップ。
  // EXP・コインと同じく「倒した時点」で確定させる (全滅で巻き戻らない既存の流れに合わせる)。
  // typeof ガードは、関数を抜き出して使うテスト環境でも壊れないようにするため (recordFaintedEnemy と同じ)。
  if (typeof maybeDropSignatureEquip === 'function') maybeDropSignatureEquip(e);

  // 2026/12/10 追加(悪夢ピエロ): 倒すと装備を1品落とす。レア度は帯の金の宝箱抽選に合わせるが、
  // 星5の入手方針(ボス再戦・金の宝箱・試練・協力・アリーナ)を守るため★4までに抑える
  if ((e as any).isNightmareClown && typeof window.createEquipItem === 'function') {
    const rolled = (typeof window.rollGoldenChestRarity === 'function')
      ? window.rollGoldenChestRarity(typeof currentStageNo === 'number' ? currentStageNo : null)
      : 3;
    const rarity = Math.max(1, Math.min(4, rolled || 3));
    const drop = window.createEquipItem(rarity as Rarity);
    if (drop) {
      if (Array.isArray(window.playerEquipInventory)) window.playerEquipInventory.push(drop);
      log(`悪夢のポップコーンピエロは ${'★'.repeat(rarity)}そうび「${drop.name}」を落とした！`);
      if (typeof window.saveGame === 'function') window.saveGame(false);
    }
  }

  // 2026/12/03 追加(da): ボスがたおれたら、その分身も消える(経験値・コインは付かない)。
  // 2026/12/03 変更(バグ修正の弾・大1): 分身だけでなく、召喚された仲間も同じく消える。
  // 以前は召喚された雑魚が残ると勝利処理が走らず、クリア・宝箱・解放が無かった。
  // 殻の消去と離脱中の味方の復帰は経験値付与前に済ませている(周AD)。
  if (e.isBoss || (e as any).isGuardBoss) removeBossSummonedMinions(e); // 2026/12/17: 衛兵ボスの召喚体も残さない

  // 2026/12/04 追加(eb): 菌王を倒したら、腐敗させていた仲間は元に戻る
  // (他のボスでは rotTarget が無いので何も起きない)。
  if (e.isBoss && typeof window.releaseKinKingRot === 'function') window.releaseKinKingRot(e);
  // 2026/12/04 追加(eb): たおれたザコは光復活の対象プールへ控える(取り除く前に記録する)。
  // typeof ガードは、関数を抜き出して使うテスト環境でも壊れないようにするため。
  if (typeof recordFaintedEnemy === 'function') recordFaintedEnemy(e);
  // 2026/12/08 追加: 参戦したトレーナーが倒れたときの一言
  if ((e as any).isTrainerFighter) log(`トレーナーの${e.type.name} は へとへとに なった！`);
  const allDefeated = removeEnemyFromBattle(e);
  if (!allDefeated) return;
  // 2026/12/25 修正(周V): 勝利確定時点で味方・残りの敵の途中モーションと
  // 常駐表示(ため光・構え盾・状態表示)を決着戻しで待機へ戻す。ボスの
  // 最後の一言・勝利ポーズ・リザルトの裏にため/かばう表示を残さない。
  // 撃破演出中のモデルは settle 側が触らない。報酬・判定は不変。
  if (typeof (window as any).settleBattleEndPoses === 'function') (window as any).settleBattleEndPoses(true);
  if (!(e as any).isArenaBattle && typeof (window as any).reportStageTelemetry === 'function') {
    // 2026/12/09 追加(ボスラッシュ20連戦): 連戦の勝敗は出身ステージの計測に混ぜない
    // (currentStageNo が出身ステージになっているため、win も除外する)
    // 2026/12/10 追加(無限の島): 階層の勝敗もステージ計測に混ぜない
    if (!(e as any).isBossRush && !(e as any).isInfiniteBoss && !(e as any).isInfiniteEnemy) (window as any).reportStageTelemetry('win');
    // 試練のボスはステージのボス撃破に数えない
    if (e.isBoss && !e.isExBoss && !(e as any).isBossRush && !(e as any).isInfiniteBoss) (window as any).reportStageTelemetry('boss_clear');
  }
  // 2026/12/08 変更(音): 声素材は菌王とトレーナーにだけ付ける(ユーザーの指定)。
  // 菌王の敗北は「不覚をとったわい…」＋崩れる音。他のボスに声は付けない
  if (e.isBoss && (e as any).enemyTypeIdx === 54 && typeof window.SFX !== 'undefined') {
    if (typeof window.SFX.voice === 'function') window.SFX.voice('vOldmanDefeat');
    if (typeof window.SFX.collapse === 'function') window.SFX.collapse();
  }
  // 2026/12/02 追加(技ログ): 勝敗を控える。ボスならボス撃破ターンも控える。OFFなら何もしない。
  if (typeof window !== 'undefined' && typeof window.skillLogSetOutcome === 'function') window.skillLogSetOutcome('win', e.isBoss);
  if (typeof window.SFX !== 'undefined' && typeof window.SFX.victory === 'function') window.SFX.victory();

  // 2026/12/03 追加(da): ムキムキマン挑戦の勝利は、ステージクリア・金の宝箱・
  // 次ステージ解放をしない専用の勝利処理(仲間になるだけ)へ。
  if ((e as any).isMukimukiChallenge && typeof window.runMukimukiChallengeVictory === 'function') {
    window.runMukimukiChallengeVictory(false);
  } else if ((e as any).isArenaBattle && typeof (window as any).onArenaBattleVictory === 'function') {
    (window as any).onArenaBattleVictory(e);
  } else if ((e as any).isTrainerBattle && typeof window.runTrainerVictory === 'function') {
    window.runTrainerVictory(e);
  } else if (e.isExBoss && typeof window.runExBossVictorySequence === 'function') {
    window.runExBossVictorySequence(false, e.exIdx ?? 0);
  } else if ((e as any).isBossRush && typeof (window as any).onBossRushVictory === 'function') {
    // 2026/12/09 追加(ボスラッシュ20連戦): ステージクリア・宝箱・解放はせず、次の戦いへ進む
    (window as any).onBossRushVictory(e);
  } else if ((e as any).isInfiniteBoss && typeof (window as any).onInfiniteBossVictory === 'function') {
    // 2026/12/10 追加(無限の島): ステージクリア・証・ボス宝箱は出さず、節目報酬と下りの階段を出す
    (window as any).onInfiniteBossVictory(e);
  } else if (e.isBoss) {
    runBossVictorySequence(false);
  } else {
    // 2026/12/06 追加: 海上戦闘の勝利を控える (敵船は戦闘終了後に沈む)
    if ((e as any).isSeaEncounter && typeof window !== 'undefined' && typeof (window as any).onSeaBattleVictory === 'function') (window as any).onSeaBattleVictory(false);
    // 2026/12/07 追加(ステージ2もち兵隊): イベント敵の勝利を記録する(再発生しないように)
    markEventBattleVictory(e);
    battleScopedTimeout(() => showPostBattlePopups(endBattle), 900);
  }
}

/** 捕獲処理 (プレイヤーの自分のターンにのみ選択可能)
 *  2026/12/04 変更(判断バッチ): isInsuranceRetry は「もういっかい！」保険での投げなおし。
 *  保険の再挑戦では あまい香り を再消費しない(初回の投げで消費済み。「次の1回の捕獲だけ」
 *  という香りの説明とも一致させるため、再挑戦では香りの倍率も付けない)。 */
// 2026/12/09 追加(店の品揃えパワーアップ): rateBonus は「もういっかい！ゴールド」の
// 投げなおしで付く成功率の上乗せ(0.15=+15ポイント)。通常の投げでは0。
async function executeCapture(isInsuranceRetry: boolean = false, lockedTarget: BattleEnemy | null = null, rateBonus: number = 0): Promise<void> {
  // 2026/12/07 仕様変更: コマンド選択時に控えた対象へ投げる(倒れていたら次の生存敵へ)
  const e = (typeof resolveCommandTarget === 'function' ? resolveCommandTarget(lockedTarget) : ((typeof window.currentEnemy === 'function') ? window.currentEnemy() : null));
  if (!e) return;
  // 2026/12/10 追加(捕獲の流れ先表示): 控えた対象と解決先が違う=対象が倒れる等で
  // 次の生存敵へ流れた。流れ先が捕獲できない相手のときは、行動が消えた理由をログで知らせる。
  const flowedFrom = (lockedTarget && lockedTarget !== e) ? lockedTarget : null;
  // 捕獲不可ガード(UI無効化の保険)。捕獲回数を減らすより前に判定する。
  // 2026/12/08 追加(アリーナ作り直しC): アリーナの相手は捕獲できない(UIを経由しない呼び出しからも守る)
  let captureBlocked = !!(e as any).isArenaBattle;
  // 2026/12/09 追加(ボスラッシュ20連戦): 20連戦のボスは捕獲できない(UI無効化の保険)
  captureBlocked = captureBlocked || !!(e as any).isBossRush;
  // 2026/12/10 追加(無限の島): 中ボス・しんかいの主は捕獲できない(UI無効化の保険)
  captureBlocked = captureBlocked || !!(e as any).isInfiniteBoss;
  // ボスは初回の戦闘では捕獲不可。UIを経由しない呼び出しからも守る。
  // 2026/12/11 変更: ステージ1のボスだけだった判定を全ボスへ広げた
  // (1回倒したあとの再戦では捕獲できる。判定は battle-ui.ts の isBossCaptureLocked)。
  const bossFirstBattle = typeof (window as any).isBossCaptureLocked === 'function'
    ? (window as any).isBossCaptureLocked(e)
    : (currentStageNo === 1 && e.isBoss && !(typeof isStageCleared === 'function' && isStageCleared(1)));
  captureBlocked = captureBlocked || !!(e.type && (e.type.uncatchable || bossFirstBattle));
  // 2026/12/04 追加(eb): 光で復活した敵はつかまえられない(分身・召喚と同じ扱い)。
  captureBlocked = captureBlocked || !!(e as any).revivedByLight;
  // 2026/12/13 修正(夜のバグ確認): 召喚体 (isSummoned) 自体もつかまえられない。
  // 判定から漏れていて、ボスが呼んだ仲間 (カニ衛兵隊長などボス種を含む) を
  // 初回戦闘でも弁当につめられていた。捕獲回数は減らさない。
  captureBlocked = captureBlocked || !!(e as any).isSummoned;
  // 2026/12/08 修正(夜間監査): トレーナー戦・アリーナ戦は捕獲不可(UI無効化の保険)
  captureBlocked = captureBlocked || !!((e as any).isTrainerBattle || (e as any).isArenaBattle);
  // loop16: 協力・ムキムキマン挑戦も防御的に捕獲不可へ含める
  // 周BJ: 全体判定に加え対象自身の協力フラグでも塞ぐ(戦闘終了後に
  // 予約済み行動が実行され全体判定が外れていても協力相手を捕獲しない)
  captureBlocked = captureBlocked || !!(e as any).isCoopBattle
    || (typeof window.isCoopBattle === 'function' && window.isCoopBattle()) || !!(e as any).isMukimukiChallenge;
  if (captureBlocked) {
    // 流れて捕獲できない相手に当たったときは理由を表示する。捕獲回数は減らさず、
    // 別の捕獲可能な敵への自動振り替えもしない。
    // 2026/12/14 修正(リリース前点検): 直接選んだ場合も無言にしない。UI無効化の
    // 漏れ(ボスラッシュ/無限の島)で押せてしまったとき、ターンだけ消えて
    // 理由が分からなかったため、保険としてここでも理由を出す。
    const toName = (e.type && e.type.name) ? e.type.name : 'てき';
    if (flowedFrom) {
      const fromName = (flowedFrom.type && flowedFrom.type.name) ? flowedFrom.type.name : 'てき';
      const goneText = flowedFrom.hp <= 0 ? `${fromName}は たおれてしまった！` : `${fromName}は もう いない！`;
      log(`${goneText} ${toName} は 弁当につめられない…！`);
    } else {
      log(`${toName} は 弁当につめられない…！`);
    }
    return;
  }

  // 2026/12/25 修正(周AQ): 回数が残っていないときは投げない(UIの「弁当・回数なし」と実判定をそろえる)。
  // 保険の投げなおしは回数を戻してから呼ぶので影響しない。
  if (typeof captureUsesLeft === 'number' && captureUsesLeft <= 0) {
    log('弁当につめる回数が のこっていない…！');
    return;
  }
  if (typeof captureUsesLeft === 'number') {
    captureUsesLeft = Math.max(0, captureUsesLeft - 1);
  }
  updateCommandUI();

  const hpPct    = Math.max(0, e.hp / e.maxHp);
  const baseChance = 0.15 + (1 - hpPct) * 0.65;
  const catchMod = (e.type && typeof e.type.catchMod === 'number') ? e.type.catchMod : 1.0;
  let chance = Math.min(0.95, baseChance * catchMod);
  // 2026/12/02 追加(ダイヤショップ刷新): あまい香り。次の1回の捕獲だけ成功率が上がる(投げた時点で1回ぶん使う)。
  // 2026/12/04 修正(判断バッチ): 保険の再挑戦(isInsuranceRetry)では消費も倍率も付けない。
  if (!isInsuranceRetry && typeof consumables !== 'undefined' && consumables.sweetScent > 0) {
    const scentMult = (typeof window.SWEET_SCENT_CATCH_MULT === 'number') ? window.SWEET_SCENT_CATCH_MULT : 1.5;
    chance = Math.min(0.95, chance * scentMult);
    consumables.sweetScent--;
    log('あまい香りが ただよっている！ 弁当につめやすくなった！');
    if (typeof saveGame === 'function') saveGame(false);
  }
  const bossCatchPenalty = typeof window.BOSS_CATCH_PENALTY === 'number' ? window.BOSS_CATCH_PENALTY : 0.4;
  // 2026/12/08 修正(夜間監査): 衛兵隊長(isGuardBoss)にもボス捕獲補正を掛ける
  if (e.isBoss || (e as any).isGuardBoss || (e as any).isExBoss) chance = Math.min(0.5, chance * bossCatchPenalty);
  // 2026/12/09 追加(店の品揃えパワーアップ): ゴールド保険の上乗せ(ボス補正の後に足す)
  if (rateBonus > 0) chance = Math.min(0.95, chance + rateBonus);
  // 2026-12-02 変更(お弁当箱の捕獲演出): 結果は先に決めておき、演出で見せる。
  // 白いフラッシュだけだった投げの瞬間を、お弁当箱が飛んで敵が入る演出にした。
  const caught = Math.random() < chance;
  log(`おべんとう箱をなげた！ （つめる成功率 約${Math.round(chance * 100)}%）`);
  if (typeof window.playBentoCaptureCinematic === 'function') {
    await window.playBentoCaptureCinematic(e, caught);
  }
  if (!battleState) return;

  if (caught) {
    log(`やった！ ${e.type.name} を弁当につめた！`);
    if (typeof window.HAPTICS !== 'undefined') window.HAPTICS.capture();

    const rollFloor: (minRarity: Rarity) => Rarity = (typeof window.rollRarityWithFloor === 'function')
      ? window.rollRarityWithFloor
      : (() => 5);
    const rollCapture: (enemyType: BattleEnemyType) => Rarity = (typeof window.rollMonsterCaptureRarity === 'function')
      ? window.rollMonsterCaptureRarity
      : (() => 1);
    const rolledRarity = e.isDiscountSticker
      ? rollFloor(5)
      : rollCapture(e.type);
    if (e.isDiscountSticker) {
      log(`${e.discountTier === '50' ? '半額' : '3割引き'}個体だった……！ まさかの掘り出し物、星5確定だ！`);
    }
    const captureBaseHp = (typeof e.type.captureBaseHp === 'number') ? e.type.captureBaseHp : e.type.baseHp;
    // 2026/12/11 追加(キャラ強さ調整): 衛兵ボス (カニ衛兵隊長・壱/弐/参) は isBoss が
    // 立たない通常戦扱いのため、捕獲時のボス補正 (レベル+11・HP/攻撃×1.3) が漏れていた。
    // ボス種 (captureRarityTier あり) の衛兵ボスは捕獲時だけボスとして扱う。
    const isBossCapture = !!e.isBoss || (!!e.isGuardBoss && !!(e.type && e.type.captureRarityTier));
    const calcLv = (typeof window.calcCaptureLevel === 'function')
      ? window.calcCaptureLevel(rolledRarity, isBossCapture, currentStageNo ?? 1) : 1;
    // 2026/10/08 変更: 最大MPはレベルで伸びる(捕獲時のレベルcalcLvに応じた値)
    const mpMax = typeof window.calcMaxMp === 'function' ? window.calcMaxMp(calcLv) : (typeof window.SKILL_MP_MAX !== 'undefined' ? window.SKILL_MP_MAX : 30);
    // 2026/09/09 修正: 「主人公・なかま側を強くしてやさしめに」との方針を受け、
    // 捕獲時のステータス計算を全体的に強化(HP×1.15、ATKの底上げ)。
    // 例: captureBaseHp=36の個体は maxHp 36→41、atk 4+3.6=8→5+4=9 くらいの上昇。
    // 2026/09/10 修正: この式をconfig.tsのcalcRecruitStats()に切り出し、合成(island-fusion.ts)
    // と共有する形にした(以前は合成側だけこの強化が反映されておらず、同じcaptureBaseHpでも
    // 合成産のほうが弱くなってしまうズレが生じていたため)。
    // 2026/09/11 修正: ボス個体を捕獲した時だけ、calcRecruitStats()にisBoss=trueを渡して
    // 雑魚より明確に一段強いステータスにする(「特別感が薄い」との指摘を受けての対応)。
    const recruitStats = (typeof window.calcRecruitStats === 'function')
      ? window.calcRecruitStats(captureBaseHp, isBossCapture)
      : { maxHp: Math.round(captureBaseHp * 1.15 * (e.isBoss ? 1.2 : 1)), hp: Math.round(captureBaseHp * 1.15 * (e.isBoss ? 1.2 : 1) * 0.8), atk: Math.round((5 + captureBaseHp / 9) * (e.isBoss ? 1.2 : 1)) };
    // 2026/12/11 統一(試練まわりの仕様衝突点検): EXボス(怒りの〜)を捕獲したとき、
    // 図鑑・捕獲記録は素の種族名で数える(ボス撃破記録と同じ寄せ方)。
    // 以前は「怒りの〜」のまま記録されていたため、図鑑の捕獲数に数えられず、素の種族が
    // 未捕獲のまま残り、図鑑登録ポップアップも図鑑に無い種族で出ていた。仲間になる個体も
    // 素の種族として迎える(怒りが収まった姿。ステータスは captureBaseHp 基準で従来どおり)。
    const exDef = ((e as any).isExBoss && typeof (e as any).exIdx === 'number' && typeof EX_STAGES !== 'undefined')
      ? EX_STAGES[(e as any).exIdx] : undefined;
    const exBaseType = (exDef && typeof ENEMY_TYPES !== 'undefined')
      ? (ENEMY_TYPES[exDef.bossTypeIdx] as typeof e.type | undefined) : undefined;
    const capturedType = exBaseType || e.type;
    const captured: Fighter = {
      name:    capturedType.name,
      color:   capturedType.color,
      hp:      recruitStats.hp,
      maxHp:   recruitStats.maxHp,
      atk:     recruitStats.atk,
      typeRef: capturedType,
      element: capturedType.element,
      level:   calcLv,
      exp:     0,
      rarity:  rolledRarity,
      mp:      mpMax,
      maxMp:   mpMax,
      equips:  { 頭: null, 服: null, 足: null },
    };
    if (typeof window.initFreshness === 'function') window.initFreshness(captured);
    if (e.isDiscountSticker) captured.freshnessDecayMult = 2.5;

    // 2026/12/06 追加(宝箱見直し Phase 3): 専用装備の「捕獲時の所持」。
    // 対象種をつかまえたとき、低確率でその個体が専用装備を付けた状態で仲間になる。
    // 撃破ドロップと同じく、この戦闘の勝利リザルトに1行で出す。
    if (!e.isBoss && !e.isExBoss && typeof getSignatureEquipDefForSpecies === 'function' && typeof grantSignatureEquip === 'function') {
      const sigDef = getSignatureEquipDefForSpecies(e.type.name);
      if (sigDef && Math.random() < sigDef.captureHoldRate) {
        const granted = grantSignatureEquip(sigDef.key);
        if (granted && typeof equipSignatureItem === 'function' && equipSignatureItem(captured, granted.item)) {
          pendingBattleDrops.push(`✨ ${e.type.name} は 「${sigDef.name}」 を持っていた！`);
          log(`✨ ${e.type.name} は 「${sigDef.name}」 を持っていた！`);
          if (granted.isFirstForSpecies) {
            pendingBattleDrops.push(`📖 ずかんに ${e.type.name} の専用装備が記録された！`);
          }
        }
      }
    }

    // 2026/10/13 変更: つかまえた直後に、この戦闘の味方リスト/勝利リザルトにアイコンが出てしまうのは不自然、との指摘。
    // 戦闘中は「保留」にしておき、戦闘が終わるとき(endBattle → flushPendingRecruits)にパーティ/ボックスへ加える。
    pendingRecruits.push({ fighter: captured, type: capturedType });
    // 2026/12/06 追加: 図鑑「設定」の解放導出用に、捕獲時点のレベルも最高到達として残す
    if (typeof window.recordLoreMaxLevel === 'function') window.recordLoreMaxLevel(capturedType.name, calcLv);
    log(exBaseType
      ? `${e.type.name} を 弁当につめた！ 怒りが収まって ${capturedType.name} として なかまになるよ`
      : `${e.type.name} を 弁当につめた！ バトルがおわると なかまになるよ`);

    // 2026/12/07 変更(豆知識の表示場所): 捕獲時の豆知識と栄養の行は、勝利リザルトではなく
    // 図鑑登録ポップアップ(捕獲の発表画面)で見せる形に戻した。ここでは積まない。
    // 新しく開いた設定断片は、戦闘開始時の控えとの差分で勝利時に拾い、
    // 初めて登録される種族の分はポップアップが取り出して出す。

    if (typeof window.markMonsterCaught === 'function') {
      const isFirstCatch = window.markMonsterCaught(capturedType.name);
      if (isFirstCatch) {
        if (typeof pendingDexNewRegistrations !== 'undefined') pendingDexNewRegistrations.push(capturedType);
        // 2026/09/24 追加: 図鑑コンプリート報酬のマイルストーン判定(新種のみで十分)
        if (typeof window.checkDexMilestones === 'function') window.checkDexMilestones();
      }
    }

    // 2026/12/25 修正(周AD): ボス捕獲時も経験値付与・保存より前に
    // ココナッツ化を解き、戻った味方が経験値を受け取れるようにする。
    if (e.isBoss && typeof (window as any).releaseCoconutTakeover === 'function') {
      (window as any).releaseCoconutTakeover(e, 'boss');
    }
    const rareExpMult = (typeof window.getDiscountStickerExpMult === 'function')
      ? window.getDiscountStickerExpMult(e)
      : (e.isDiscountSticker
        ? ((typeof window.DISCOUNT_STICKER_EXP_MULT === 'number') ? window.DISCOUNT_STICKER_EXP_MULT : 30)
        : 1);
    // 2026/12/02 追加(ダイヤショップ刷新): けいけんブースト。のこり戦数がある間、けいけんち2倍(総攻撃・連携で倒したときも同じ)。
    // 2026/12/09 追加(店の品揃えパワーアップ): ゴールド(3倍)が残っていればそちらを優先する
    const expBoostBase = (typeof e.type.rewardBaseHp === 'number' ? e.type.rewardBaseHp : e.type.baseHp) * 0.5 * rareExpMult * (typeof (e as any).rewardExpMult === 'number' ? (e as any).rewardExpMult : 1) * ((typeof dexExpBonusMult === 'number') ? dexExpBonusMult : 1) * (typeof lateStageTrashExpMult === 'function' ? lateStageTrashExpMult(e) : 1);
    const expBoost = (typeof resolveExpBoostForBattle === 'function') ? resolveExpBoostForBattle(expBoostBase > 0) : { mult: 1, gold: false };
    const expBoostGoldActive = expBoost.gold;
    const expBoostMult = expBoost.mult;
    const gainedExp = Math.round(((typeof e.type.rewardBaseHp === 'number') ? e.type.rewardBaseHp : e.type.baseHp) * 0.5 * rareExpMult * (typeof (e as any).rewardExpMult === 'number' ? (e as any).rewardExpMult : 1) * ((typeof dexExpBonusMult === 'number') ? dexExpBonusMult : 1) * expBoostMult * (typeof lateStageTrashExpMult === 'function' ? lateStageTrashExpMult(e) : 1));
    // 2026/12/03 修正(小バグB8): ログ・リザルトには食中毒の倍率を掛けたあとの値を出す。
    // gainExp() の中で倍率を掛けるため、掛ける前の値だと実際に増えた量と合わない。
    // gainExp() に渡す gainedExp 自体はそのまま(中で倍率が掛かる)。
    const gainedExpShown = (typeof window.foodPoisonRewardMult === 'number') ? Math.round(gainedExp * window.foodPoisonRewardMult) : gainedExp;
    if (expBoostMult > 1) log(expBoostGoldActive ? 'けいけんブースト・ゴールド！ けいけんちが 3倍になった！' : 'けいけんブースト！ けいけんちが 2倍になった！');
    let gainedCoins = Math.round((((typeof e.type.rewardBaseHp === 'number') ? e.type.rewardBaseHp : e.type.baseHp) * 0.3 + 2) * (typeof (e as any).rewardCoinMult === 'number' ? (e as any).rewardCoinMult : 1) * ((typeof dexCoinBonusMult === 'number') ? dexCoinBonusMult : 1));
    if (typeof window.foodPoisonRewardMult === 'number') gainedCoins = Math.round(gainedCoins * window.foodPoisonRewardMult);
  gainedCoins = (typeof (window as any).scaleCoinReward === 'function' ? (window as any).scaleCoinReward(gainedCoins) : gainedCoins); // 2026/12/02: コイン全体倍率(config.ts COIN_REWARD_MULT)
    log(`みかた全員が ${gainedExpShown} のけいけんちをえた！`);
    log(`コイン+${gainedCoins} を手に入れた！`);
    if ((e as any).isSillyMimic) log('あほなミミックは コインを たくさん 持っていた！'); // 2026/12/03 追加(db)
    if (typeof window.coins === 'number') window.coins += gainedCoins;
    if (typeof window.updateCurrencyUI === 'function') window.updateCurrencyUI();
    // 2026/09 追加: 統合バトル勝利リザルト画面(showBattleVictoryResults)に渡すため、
    // 直近の獲得コイン・経験値をwindowに退避しておく
    window.lastBattleRewardExp = (window.lastBattleRewardExp || 0) + gainedExpShown; // 2026/10/13: 足し合わせ(同上)
    window.lastBattleRewardCoins = (window.lastBattleRewardCoins || 0) + gainedCoins;
    // 2026/12/11 追加(獲得台帳): 捕獲の報酬も入場中の獲得として記録する
    if (typeof window !== 'undefined' && typeof (window as any).recordStageRunCoins === 'function') (window as any).recordStageRunCoins(gainedCoins);
    if (typeof window !== 'undefined' && typeof (window as any).recordStageRunExp === 'function') (window as any).recordStageRunExp(gainedExpShown);

    if (typeof window.getAllFighters === 'function') {
      window.getAllFighters().forEach((f: Fighter) => {
        if (f.hp > 0 && !(f as any).coconutTaken && typeof window.gainExp === 'function') window.gainExp(f, gainedExp);
      });
    }

    if (typeof window.saveGame === 'function') window.saveGame(false);

    // 殻の消去と味方の復帰は経験値付与前に済ませている(周AD)。
    // 2026/12/03 追加(バグ修正の弾・大1): ボスをつかまえたときも、呼んだ敵(分身・召喚された仲間)を消す。
    // 以前は分身すら消えず、雑魚が残ると勝利処理が走らなかった(たおしたときと同じ)。
    if (e.isBoss || (e as any).isGuardBoss) removeBossSummonedMinions(e); // 2026/12/17: 衛兵ボスの召喚体も残さない


    const allDefeated = removeEnemyFromBattle(e);
    if (!allDefeated) { await wait(200); return; }
    // 2026/12/25 修正(周V): 捕獲で制した勝利も撃破勝利と同じく決着戻し
    if (typeof (window as any).settleBattleEndPoses === 'function') (window as any).settleBattleEndPoses(true);
    if (typeof window.SFX !== 'undefined' && typeof window.SFX.victory === 'function') window.SFX.victory();

    if (e.isExBoss && typeof e.exIdx === 'number' && typeof window.runExBossVictorySequence === 'function') {
      window.runExBossVictorySequence(true, e.exIdx);
    } else if (e.isBoss) {
      runBossVictorySequence(true);
    } else {
      // 2026/12/06 追加: 海上戦闘を捕獲で制した場合は、敵船は沈まずに離脱する
      if ((e as any).isSeaEncounter && typeof window !== 'undefined' && typeof (window as any).onSeaBattleVictory === 'function') (window as any).onSeaBattleVictory(true);
      // 2026/12/07 追加(ステージ2もち兵隊): 捕獲で制した場合もイベント勝利として記録する
      markEventBattleVictory(e);
      battleScopedTimeout(() => showPostBattlePopups(endBattle), 900);
    }
  } else {
    log(`あ！ 弁当につめられなかった… ${e.type.name} が おべんとう箱から でてしまった！`);

    // 2026/12/09 追加(店の品揃えパワーアップ): ゴールド保険があれば先にそちらを聞く。
    // 使って失敗したら、この失敗処理がもう一度走り、通常の保険も聞ける。
    if (typeof consumables !== 'undefined' && consumables.catchInsuranceGold > 0 && battleState) {
      const useGold = await confirmDiamondPrompt(
        'もういっかい！ゴールドを つかいますか？',
        `成功率が15ポイント上がって なげなおせます （のこり${consumables.catchInsuranceGold}こ）`
      );
      if (useGold && battleState) {
        consumables.catchInsuranceGold--;
        log('「もういっかい！ゴールド」を つかった！ 成功率が上がって なげなおす…');
        const maxCapUsesG = typeof window.MAX_CAPTURE_USES !== 'undefined' ? window.MAX_CAPTURE_USES : 3;
        const curCapUsesG = typeof captureUsesLeft === 'number' ? captureUsesLeft : 0;
        captureUsesLeft = Math.min(maxCapUsesG, curCapUsesG + 1);
        updateCommandUI();
        await executeCapture(true, e, (typeof window.CATCH_INSURANCE_GOLD_BONUS === 'number') ? window.CATCH_INSURANCE_GOLD_BONUS : 0.15);
        return;
      }
    }
    if (typeof consumables !== 'undefined' && consumables.catchInsurance > 0 && battleState) {
      const useInsurance = await confirmDiamondPrompt(
        'もういっかい！を つかいますか？',
        `もう一度 なげなおせます （のこり${consumables.catchInsurance}こ）`
      );
      if (useInsurance && battleState) {
        consumables.catchInsurance--;
        log('「もういっかい！」を つかった！ もう一度 なげなおす…');
        const maxCapUses = typeof window.MAX_CAPTURE_USES !== 'undefined' ? window.MAX_CAPTURE_USES : 3;
        const curCapUses = typeof captureUsesLeft === 'number' ? captureUsesLeft : 0;
        captureUsesLeft = Math.min(maxCapUses, curCapUses + 1);
        updateCommandUI();
        await executeCapture(true, e); // 保険の再挑戦: 同じ相手へ投げ直す。あまい香りは再消費しない
      }
    }
  }
}

/**
 * 2026/10/13 追加: 戦闘中につかまえた個体の保留リスト。戦闘が終わるまではパーティにもボックスにも入れない
 * (=味方リスト・勝利リザルト・経験値の対象に出ない)。endBattle / 次の戦闘開始時に flushPendingRecruits() で加える。
 */
let pendingRecruits: { fighter: Fighter; type: BattleEnemyType }[] = [];

// 2026/12/06 追加(宝箱見直し Phase 3): 戦闘ドロップの表示行。撃破のたびに積み、
// 勝利リザルト (showBattleVictoryResults) で表示して消費する。startBattle で空にする。
let pendingBattleDrops: string[] = [];
window.pendingBattleDrops = pendingBattleDrops;

/** 2026/12/09 追加(戦闘リタイア): リタイア時は戦闘中の捕獲を報酬にしないため保留を捨てる */
function discardPendingRecruits(skipSave?: boolean): void {
  const hadPending = pendingRecruits.length > 0;
  pendingRecruits = [];
  // 2026/12/14 修正(リリース前点検): 保留個体はセーブにも控えるようになったため、
  // 捨てた分が次回読み込みで復活しないよう保存して控えを消す。
  // 読み込み・新規開始時の片付け(skipSave)では保存しない(セーブを上書きしないため)。
  if (hadPending && !skipSave && typeof window.saveGame === 'function') window.saveGame(false);
}
window.discardPendingRecruits = discardPendingRecruits;

/**
 * 2026/12/10 追加(再点検): 図鑑マイルストーンのボーナス適用先に保留中の個体を含めるための窓口。
 * マイルストーン到達のきっかけになった捕獲個体は保留中(パーティ/ボックス未配置)のため、
 * 適用先から漏れると、その個体だけHP・攻撃ボーナスを恒久に受け取れなかった。
 */
function getPendingRecruitFighters(): Fighter[] {
  return pendingRecruits.map((r) => r.fighter);
}
window.getPendingRecruitFighters = getPendingRecruitFighters;

/** 保留中の捕獲個体を、パーティ(空きがあれば)またはボックスへ加える。 */
function flushPendingRecruits(): void {
  if (!pendingRecruits.length) return;
  const list = pendingRecruits;
  pendingRecruits = [];
  const maxParty = typeof window.MAX_PARTY === 'number' ? window.MAX_PARTY : 3;
  const partyList = window.party || [];
  const boxList = window.box || [];
  list.forEach((r, i) => {
    const toParty = partyList.length < maxParty;
    if (toParty) {
      partyList.push(r.fighter);
      if (typeof window.addFieldFollower === 'function') window.addFieldFollower(r.type);
    } else {
      boxList.push(r.fighter);
    }
    const msg = toParty ? `${r.type.name} が なかまになった！` : `${r.type.name} が なかまになった！（パーティがいっぱいなので ボックスへ）`;
    // loop35: ずらし表示が実時間で、縦持ちゲート裏で後続トーストが前の
    // トーストを上書きし、横に戻すと最後の1件しか読めなかった。
    // 表示の間隔は横向きの時間で数える(900ms間隔自体は不変)。
    if (typeof window.showToast === 'function') {
      const toastHeld = (window as any).portraitHeldTimeout;
      if (typeof toastHeld === 'function' && i > 0) toastHeld(() => window.showToast(msg), i * 900);
      else setTimeout(() => window.showToast(msg), i * 900);
    }
  });
  if (typeof window.updatePartyPanel === 'function') window.updatePartyPanel();
  if (typeof window.saveGame === 'function') window.saveGame(false);
  // 2026/12/05 追加: 元ネタの種族(いちごスライム等)を仲間にしたら、主人公の形態が解放されることがある
  if (typeof (window as any).checkHeroFormUnlocks === 'function') (window as any).checkHeroFormUnlocks();
  // 2026/12/10 削除(ユーザーの実機指摘): 捕獲直後の桜餅の反応会話+3択は出さない。図鑑登録カードは従来どおり。
}

/* ---------------------------------------------------------
   アイテム (きずぐすり) — シンプルな回復アイテム。
--------------------------------------------------------- */
// 2026/09/09 修正: 「主人公・なかま側を強くしてやさしめに」との方針で、
// 初期所持数をきずぐすり3→4、ふっかつのくすり1→2に増量
// 2026/10/02 追加: きずぐすりの上位3段階(potionM/potionL/potionMax)。村のどうぐや(village-town.ts)で、先の村ほど強い薬が買える。
// 旧セーブには無いキーなので、読み込み側(save.ts)で0に補う。
let consumables = { potion: 4, revive: 2, catchInsurance: 0, mpPotion: 2, potionM: 0, potionL: 0, potionMax: 0, reviveM: 0, reviveMax: 0,
  // 2026/12/02 追加(ダイヤショップ刷新): けいけんブーストの残り戦数 / あまい香りの残り回数
  expBoostBattles: 0, sweetScent: 0,
  // 2026/12/09 追加(店の品揃えパワーアップ): とくせいえさ / けいけんブースト・ゴールドの残り戦数 / もういっかい！ゴールド
  premiumBait: 0, expBoostGoldBattles: 0, catchInsuranceGold: 0,
  // 2026/12/17 追加(学びの回廊): 金ぴかの「完全な復活の薬」。旧セーブには無いので読み込み側で0に補う
  fullRevivePotion: 0 };
const POTION_HEAL: number      = 50; // 2026/09/09 修正: 「やさしめに」との方針で40→50に増量

/** きずぐすりの段階表。上から順に強い。full=trueは最大HPまで全回復。回復量や名前はここだけ変えればよい */
// price=売値(0は既存の島のどうぐやの定数を使う基本の薬)。unlockStage=そのステージに着いたら、村と島のどうぐやで買える
interface PotionTier { key: 'potion' | 'potionM' | 'potionL' | 'potionMax'; name: string; heal: number; full: boolean; price: number; unlockStage: number; }
const POTION_TIERS: PotionTier[] = [
  { key: 'potion',    name: 'きずぐすり',       heal: POTION_HEAL, full: false, price: 0,   unlockStage: 1  },
  { key: 'potionM',   name: 'いいきずぐすり',   heal: 110,         full: false, price: 40,  unlockStage: 5  },
  { key: 'potionL',   name: 'すごいきずぐすり', heal: 200,         full: false, price: 90,  unlockStage: 12 },
  { key: 'potionMax', name: 'まんたんぐすり',   heal: 0,           full: true,  price: 180, unlockStage: 13 },
];
function consumableCount(key: string): number { return ((consumables as Record<string, number>)[key]) || 0; }
function potionCount(key: string): number { return consumableCount(key); }
/** そのステージに(解放されて)着いているか。ステージ1は最初から。村・島のどうぐやの品揃えの判定に使う */
function isStageReachedNo(no: number): boolean {
  if (no <= 1) return true;
  const stages: any[] = (typeof window !== 'undefined' && window.STAGES) ? window.STAGES : [];
  return stages.some(st => st.no === no && st.unlocked);
}
/** 薬tierが、対象に実際に回復させるHP量(全回復は最大HPまでの不足分) */
function calcPotionHeal(tier: PotionTier, target: { hp: number; maxHp: number }): number {
  return tier.full ? Math.max(0, target.maxHp - target.hp) : tier.heal;
}
const REVIVE_HEAL_PCT: number  = 0.5;

/** ふっかつのくすりの段階表(2026/10/02 追加)。pct=復活したときのHP割合。ほかはPOTION_TIERSと同じ考え方 */
interface ReviveTier { key: 'revive' | 'reviveM' | 'reviveMax'; name: string; pct: number; price: number; unlockStage: number; }
const REVIVE_TIERS: ReviveTier[] = [
  { key: 'revive',    name: 'ふっかつのくすり',         pct: REVIVE_HEAL_PCT, price: 0,   unlockStage: 1  },
  { key: 'reviveM',   name: 'いいふっかつのくすり',     pct: 0.75,            price: 80,  unlockStage: 5  },
  { key: 'reviveMax', name: 'せいなるふっかつのくすり', pct: 1.0,             price: 160, unlockStage: 12 },
];

function renderItemPanel(): void {
  const fighters: Fighter[] = (typeof window.getAllFighters === 'function') ? window.getAllFighters() : [];
  const canUsePotion   = consumables.potion > 0 && !!battleState && fighters.some(f => f.hp > 0 && !(f as any).coconutTaken && f.hp < f.maxHp);
  const hasFainted     = !!battleState && fighters.some(f => f.hp <= 0);
  const canUseRevive   = consumables.revive > 0 && !!battleState && hasFainted;
  // 上位の復活薬は所持数>0の行だけ出すため、基本薬の個数では縛らない(回復薬の上位行と同じ考え方)
  const canUseReviveTier = !!battleState && hasFainted;
  const hasMpToRestore = !!battleState && fighters.some(f => f.hp > 0 && !(f as any).coconutTaken && (f.mp || 0) < (f.maxMp || 0));
  const canUseMpPotion = consumables.mpPotion > 0 && !!battleState && hasMpToRestore;
  // 完全な復活の薬: たおれた仲間がいるか、誰かのHP/MPが減っていれば使える
  const needsFullRevive = !!battleState && fighters.some(f => !(f as any).coconutTaken && (f.hp < f.maxHp || (f.mp || 0) < (f.maxMp || 0)));
  const canUseFullRevivePotion = consumableCount('fullRevivePotion') > 0 && needsFullRevive;
  const itemPanelTitleEl = document.getElementById('item-panel-title');
  if (itemPanelTitleEl) itemPanelTitleEl.textContent = 'アイテム';
  if (itemPanelList) {
    const itemRow = (id: string, icon: string, name: string, detail: string, count: number, disabled: boolean, iconClass = '') => `
      <div class="item-row">
        <span class="item-row-label">
          <span class="item-row-icon ${iconClass}" aria-hidden="true">${icon}</span>
          <span class="item-row-copy"><strong>${name}</strong><small>のこり${count}　·　${detail}</small></span>
        </span>
        <button class="btn" id="${id}" ${disabled ? 'disabled' : ''}>つかう</button>
      </div>`;
    itemPanelList.innerHTML = `
      ${itemRow('btn-use-potion', '🧪', 'きずぐすり', consumables.potion <= 0 ? 'もっていないよ' : canUsePotion ? `HP +${POTION_HEAL}` : 'みんなHPまんたんだよ', consumables.potion, !canUsePotion)}
      ${POTION_TIERS.slice(1).filter(t => potionCount(t.key) > 0).map(t =>
        itemRow(`btn-use-${t.key}`, '🧪', t.name, fighters.some(f => f.hp > 0 && !(f as any).coconutTaken && f.hp < f.maxHp) ? (t.full ? 'HP全回復' : `HP +${t.heal}`) : 'みんなHPまんたんだよ', potionCount(t.key), !battleState || !fighters.some(f => f.hp > 0 && !(f as any).coconutTaken && f.hp < f.maxHp))
      ).join('')}
      ${itemRow('btn-use-revive', '✨', 'ふっかつのくすり', consumables.revive <= 0 ? 'もっていないよ' : hasFainted ? `HP${Math.round(REVIVE_HEAL_PCT * 100)}%で復活` : 'たおれている仲間がいないよ', consumables.revive, !canUseRevive)}
      ${REVIVE_TIERS.slice(1).filter(t => consumableCount(t.key) > 0).map(t =>
        itemRow(`btn-use-${t.key}`, '✨', t.name, hasFainted ? `HP${Math.round(t.pct * 100)}%で復活` : 'たおれている仲間がいないよ', consumableCount(t.key), !canUseReviveTier)
      ).join('')}
      ${itemRow('btn-use-mp-potion', '💧', 'MPのくすり', consumables.mpPotion <= 0 ? 'もっていないよ' : hasMpToRestore ? 'MP全回復' : 'みんなMPまんたんだよ', consumables.mpPotion, !canUseMpPotion)}
      ${consumableCount('fullRevivePotion') > 0 ? itemRow('btn-use-full-revive-potion', '薬', '金ぴかの完全な復活の薬', needsFullRevive ? 'みんなHP・MPまんたん' : 'みんなまんたんだよ', consumableCount('fullRevivePotion'), !canUseFullRevivePotion, 'golden-potion-row-icon') : ''}`;
    const useBtn = document.getElementById('btn-use-potion');
    if (useBtn) useBtn.addEventListener('click', () => openItemTargetSelect('potion'));
    POTION_TIERS.slice(1).forEach(t => {
      const tb = document.getElementById(`btn-use-${t.key}`);
      if (tb) tb.addEventListener('click', () => openItemTargetSelect(t.key));
    });
    REVIVE_TIERS.slice(1).forEach(t => {
      const rb = document.getElementById(`btn-use-${t.key}`);
      if (rb) rb.addEventListener('click', () => openItemTargetSelect(t.key));
    });
    const reviveBtn = document.getElementById('btn-use-revive');
    if (reviveBtn) reviveBtn.addEventListener('click', () => openItemTargetSelect('revive'));
    const mpBtn = document.getElementById('btn-use-mp-potion');
    if (mpBtn) mpBtn.addEventListener('click', () => openItemTargetSelect('mpPotion'));
    const fullReviveBtn = document.getElementById('btn-use-full-revive-potion');
    if (fullReviveBtn) fullReviveBtn.addEventListener('click', () => confirmFullRevivePotion());
  }
}

/**
 * アイテムを使う相手(味方)を選ばせる画面に切り替える。
 */
function openItemTargetSelect(kind: string): void {
  if (!battleState || !activeFighter) return;
  // 2026/12/26修正(周CX): アイテムパネルが開いている間だけ対象選択へ
  // 進める。閉じた後の残留「つかう」で次のキャラの対象選択を開き直し、
  // そのまま次のキャラの行動を道具で奪えた(周BO確定ガードの入口版)。
  if (itemPanel && itemPanel.style.display !== 'flex') return;
  const actor = activeFighter;
  const fighters: Fighter[] = (typeof window.getAllFighters === 'function') ? window.getAllFighters() : [];
  const isRevive = REVIVE_TIERS.some(t => t.key === kind);
  const candidates = fighters.filter(f => isRevive ? f.hp <= 0 : (f.hp > 0 && !(f as any).coconutTaken));
  if (candidates.length === 0) return;

  const itemPanelTitleEl = document.getElementById('item-panel-title');
  if (itemPanelTitleEl) {
    itemPanelTitleEl.textContent =
      isRevive ? 'だれを ふっかつさせる？' : 'だれに つかう？';
  }

  if (itemPanelList) {
    itemPanelList.innerHTML = candidates.map((f, i) => {
      const pct = Math.max(0, Math.round((f.hp / f.maxHp) * 100));
      const isFull = kind === 'mpPotion' ? (f.mp || 0) >= (f.maxMp || 0) : (!isRevive && f.hp >= f.maxHp);
      const statLine = (kind === 'mpPotion'
        ? `MP ${Math.floor(f.mp || 0)}/${f.maxMp || 0}`
        : `HP ${Math.max(0, Math.ceil(f.hp))}/${f.maxHp} (${pct}%)`) + (isFull ? '（まんたん）' : '');
      const iconUrl = (typeof window.getFighterIconUrl === 'function') ? window.getFighterIconUrl(f) : '';
      return `
        <div class="item-row item-target-row">
          <img class="item-target-icon" src="${iconUrl}" alt="${escapeHtml(f.name)}">
          <span class="item-target-name">${escapeHtml(f.name)}<br><span class="item-target-hp">${statLine}</span></span>
          <button class="btn" data-idx="${i}" ${isFull ? 'disabled' : ''}>えらぶ</button>
        </div>`;
    }).join('') + `<button class="btn" id="btn-item-target-back">もどる</button>`;

    itemPanelList.querySelectorAll('button[data-idx]').forEach((btn: Element) => {
      btn.addEventListener('click', () => confirmItemTarget(kind, candidates[Number((btn as HTMLElement).dataset.idx)]!, actor));
    });
  }
  const backBtn = document.getElementById('btn-item-target-back');
  if (backBtn) backBtn.addEventListener('click', renderItemPanel);
}

/** 対象の味方が決まったら、実際にアイテムを消費して行動をキューに入れる */
function confirmItemTarget(kind: string, target: Fighter, actor?: Fighter | null): void {
  if (!target || !battleState || !activeFighter) return;
  // 2026/12/26修正(周CX): 対象選択を開いた本人の番だけ確定できる
  // (とくぎ対象選択の本人ガードと同系統)。
  if (actor && activeFighter !== actor) return;
  // 周BO: アリーナではアイテムを使えない(btnItemの無効化と二重に守る)
  if (typeof (window as any).isArenaBattle === 'function' && (window as any).isArenaBattle()) return;
  // 2026/12/25修正(周BO): アイテムパネルが開いている間だけ確定できる。
  // 二重押し・残留ボタンのEnter連打で2個消費し、次のキャラの行動まで
  // 道具で奪っていた(1回目でパネルは閉じ、activeFighterは次へ進む)。
  if (itemPanel && itemPanel.style.display !== 'flex') return;
  if (itemPanel) itemPanel.style.display = 'none';
  if (skillPanel) skillPanel.style.display = 'none';
  const potionTier = POTION_TIERS.find(t => t.key === kind);
  if (potionTier) {
    if (potionCount(potionTier.key) <= 0) return;
    consumables[potionTier.key]--;
    const actor = activeFighter;
    queueAction(actor, () => performPotionHeal(target, potionTier, actor),
      { refund: () => { consumables[potionTier.key]++; }, foodPoisonExempt: true }); // どうぐは食中毒でもランダム化しない
  } else if (kind === 'mpPotion') {
    if (consumables.mpPotion <= 0) return;
    consumables.mpPotion--;
    const actor = activeFighter;
    queueAction(actor, () => performMpPotionHeal(target, actor),
      { refund: () => { consumables.mpPotion++; }, foodPoisonExempt: true });
  } else {
    const reviveTier = REVIVE_TIERS.find(t => t.key === kind);
    if (!reviveTier || consumableCount(reviveTier.key) <= 0) return;
    consumables[reviveTier.key]--;
    const actor = activeFighter;
    queueAction(actor, () => performReviveHeal(target, reviveTier, actor),
      { refund: () => { consumables[reviveTier.key]++; }, foodPoisonExempt: true });
  }
}

/** 完全な復活の薬は対象を選ばず、パーティ全員に効く */
function confirmFullRevivePotion(): void {
  if (!battleState || !activeFighter) return;
  // 周BO: アリーナではアイテムを使えない(btnItemの無効化と二重に守る)
  if (typeof (window as any).isArenaBattle === 'function' && (window as any).isArenaBattle()) return;
  // 2026/12/25修正(周BO): confirmItemTargetと同じ二重押し防止
  if (itemPanel && itemPanel.style.display !== 'flex') return;
  if (consumableCount('fullRevivePotion') <= 0) return;
  if (itemPanel) itemPanel.style.display = 'none';
  if (skillPanel) skillPanel.style.display = 'none';
  consumables.fullRevivePotion--;
  const actor = activeFighter;
  queueAction(actor, () => performFullRevivePotion(actor),
    { refund: () => { consumables.fullRevivePotion++; }, foodPoisonExempt: true });
}
window.confirmFullRevivePotion = confirmFullRevivePotion;

async function performFullRevivePotion(actor: Fighter | null = null): Promise<void> {
  try {
    await performFullRevivePotionCore(actor);
  } finally {
    if (typeof window.cineEnd === 'function') window.cineEnd();
    battleActionVariant = 'default';
    battleCameraActionLocked = false;
  }
}
window.performFullRevivePotion = performFullRevivePotion;

async function performFullRevivePotionCore(actor: Fighter | null = null): Promise<void> {
  const fighters: Fighter[] = (typeof window.getAllFighters === 'function') ? window.getAllFighters() : [];
  const needsHeal = fighters.some(f => !(f as any).coconutTaken && (f.hp < f.maxHp || (f.mp || 0) < (f.maxMp || 0)));
  if (!needsHeal) {
    consumables.fullRevivePotion++;
    log('みんな HPもMPも まんたんだった… アイテムは もどってきた！');
    return;
  }
  const revived = fighters.filter(f => f.hp <= 0);
  const coconutTakenSnapshot = fighters.filter(f => (f as any).coconutTaken)
    .map(f => ({ f, hp: f.hp, mp: f.mp }));
  revived.forEach(f => { f.chargingSkill = null; f.chargeTargetRef = null; });
  // 既存の全回復(いやしのいずみ・島帰還)と同じ healPartyFully を使う。
  // たおれたなかまも復活し、HP・MPともまんたんになる。
  if (typeof healPartyFully === 'function') healPartyFully();
  else fighters.forEach(f => { f.hp = f.maxHp; f.mp = f.maxMp; });
  // ココナッツ化で離脱中の味方は回復対象外。HP/MPは離脱時のまま保つ。
  coconutTakenSnapshot.forEach(({ f, hp, mp }) => { f.hp = hp; f.mp = mp; });
  log('<span style="color:var(--gold); font-weight:bold;">金ぴかの完全な復活の薬で、みんな ふっかつして HPとMPが まんたんになった！</span>');
  const actorModel = actor && typeof window.findModelFor === 'function' ? window.findModelFor(actor) : null;
  const itemMotionStartAt = battleNow();
  if (actorModel && typeof window.triggerItemUseMotion === 'function') window.triggerItemUseMotion(actorModel, !!actor?.isTrainer);
  fighters.filter(f => !(f as any).coconutTaken).forEach(f => {
    if (typeof window.showAllyModel === 'function') window.showAllyModel(f, true);
    const model = (typeof findModelFor === 'function') ? findModelFor(f) : null;
    if (model && revived.includes(f) && typeof window.triggerReviveVisual === 'function') window.triggerReviveVisual(model);
    else if (model && typeof window.spawnHealEffect === 'function') window.spawnHealEffect(model);
    if (model && typeof window.setCharacterEmotion === 'function') window.setCharacterEmotion(model, 'happy', 1400);
  });
  if (typeof window.showBattleResourceCallout === 'function') window.showBattleResourceCallout('完全ふっかつ！', 'みんなのHPとMPが まんたん', 'revive');
  updateAllyHpList();
  if (typeof window.SFX !== 'undefined' && typeof window.SFX.levelUp === 'function') window.SFX.levelUp();
  if (typeof window.SFX !== 'undefined' && typeof window.SFX.cure === 'function') window.SFX.cure();
  await waitItemUseMotion(itemMotionStartAt, 600);
  if (typeof window.cineEnd === 'function') window.cineEnd();
  battleActionVariant = 'default';
  battleCameraActionLocked = false;
}

/**
 * 2026/12/16 修正(モーション点検): アイテム使用モーション(1050ms)より
 * 待ち(500/600ms)が短く、次の行動と重なっていた。支援技と同じく
 * モーションの残時間まで待つ(従来の待ちは下限として残す)。
 * 効果の発生時点・数値は従来どおりで、ここは余韻の待ちだけ。
 */
async function waitItemUseMotion(itemMotionStartAt: number, minWaitMs: number): Promise<void> {
  const motionMs = (typeof (window as any).ITEM_USE_MOTION_MS === 'number')
    ? (window as any).ITEM_USE_MOTION_MS : 1050;
  await wait(Math.max(minWaitMs, itemMotionStartAt + motionMs - battleNow()));
}

/** きずぐすりの効果を実行する (対象は openItemTargetSelect で選ばれた味方) */
async function performPotionHeal(target: Fighter, tier: PotionTier = POTION_TIERS[0]!, actor: Fighter | null = null): Promise<void> {
  try {
    await performPotionHealCore(target, tier, actor);
  } finally {
    // 2026/12/14 修正(朝までのバグ見つけ): 例外時も顔カットを必ず終了する
    if (typeof window.cineEnd === 'function') window.cineEnd();
    battleActionVariant = 'default';
    battleCameraActionLocked = false;
  }
}

async function performPotionHealCore(target: Fighter, tier: PotionTier = POTION_TIERS[0]!, actor: Fighter | null = null): Promise<void> {
  const fighters: Fighter[] = (typeof window.getAllFighters === 'function') ? window.getAllFighters() : [];
  if (target && (target as any).coconutTaken) {
    consumables[tier.key]++;
    log(`<b>${escapeHtml(target.name)}</b> は ココナッツに されて 離脱している… アイテムは もどってきた！`);
    return;
  }
  if (!target || target.hp <= 0) {
    const alive = fighters.filter(f => f.hp > 0 && !(f as any).coconutTaken);
    if (alive.length === 0) return;
    target = alive.reduce((a, b) => (a.hp / a.maxHp <= b.hp / b.maxHp ? a : b));
  }
  const healAmount = calcPotionHeal(tier, target);
  const hpBeforePotion = target.hp;
  target.hp = Math.min(target.maxHp, target.hp + healAmount);
  // 2026/10/08 追加: 回復アイテムにはテキストが一切出ていなかった
  if (target.hp > hpBeforePotion) logHeal(target.name, target.hp - hpBeforePotion);
  else { consumables[tier.key]++; log(`<b>${escapeHtml(target.name)}</b> の HPは まんたんだった… アイテムは もどってきた！`); }

  if (typeof window.showAllyModel === 'function') window.showAllyModel(target, true);
  const actorModel = actor && typeof window.findModelFor === 'function' ? window.findModelFor(actor) : null;
  const itemMotionStartAt = battleNow();
  if (actorModel && typeof window.triggerItemUseMotion === 'function') window.triggerItemUseMotion(actorModel, !!actor?.isTrainer);
  if (typeof window.setBattleCameraMode === 'function') window.setBattleCameraMode('action');
  // 2026/12/02 追加: アイテム使用時も、とくぎと同じく対象にカメラを向ける(誰に効いたか追えるように)
  battleCameraActionLocked = true;
  if (typeof window.focusCameraOnSkill === 'function') window.focusCameraOnSkill(target);
  if (typeof window.setSkillCameraStyle === 'function') window.setSkillCameraStyle('medium');
  const itemTargetModel = (typeof findModelFor === 'function') ? findModelFor(target) : null;
  if (typeof window.cineCut === 'function') window.cineCut('face', { name: target.name, motion: 'normal', element: 'nature', caster: itemTargetModel, dur: 520 });
  const potionMesh = (typeof findModelFor === 'function') ? findModelFor(target) : null;
  // loop28: 満タンで増えていないのに回復の光・+0数字・回復音・にっこり顔が出ていた
  const potionGained = target.hp - hpBeforePotion;
  if (potionGained > 0 && potionMesh && typeof window.spawnHealEffect === 'function') window.spawnHealEffect(potionMesh);
  // loop26: アイテム回復の受け側反応が無かった(ゲストおべんとう・回復技は
  // 反応が出る)。自分への使用では使用モーションと重ねない。
  if (potionMesh && actor !== target && target.hp > hpBeforePotion && typeof window.triggerSupportTargetReaction === 'function') {
    window.triggerSupportTargetReaction(potionMesh, 'heal');
  }
  if (potionGained > 0 && typeof window.showDamagePopup === 'function') window.showDamagePopup(potionGained, false, true, 'ally', false, potionMesh); // 2026/10/13 修正: 名目の回復量でなく実際に増えた量を出す
  if (potionGained > 0 && typeof window.showBattleResourceCallout === 'function') window.showBattleResourceCallout('HP 回復！', `${target.name}　${hpBeforePotion} → ${target.hp}`, 'heal');
  if (potionGained > 0 && typeof window.findModelFor === 'function' && typeof window.setCharacterEmotion === 'function') { const happyModel = window.findModelFor(target); if (happyModel) window.setCharacterEmotion(happyModel, 'happy', 1400); } // 2026/11/11: 回復・復活でにっこり顔
  updateAllyHpList();
  // 2026/12/02 追加(音): きずぐすりは今まで無音だった。回復音を鳴らす。
  if (potionGained > 0 && typeof window.SFX !== 'undefined' && typeof window.SFX.heal === 'function') window.SFX.heal();

  await waitItemUseMotion(itemMotionStartAt, 500);
  // 2026/12/14 修正(最後の全点検): 顔カットを終了しないと、次の行動が
  // 通常攻撃・コマンド選択のとき最大約8.5秒顔アップのまま進んでいた
  if (typeof window.cineEnd === 'function') window.cineEnd();
  battleActionVariant = 'default';
  battleCameraActionLocked = false;
}

/** ふっかつのくすりの効果を実行する (対象は openItemTargetSelect で選ばれた味方) */
async function performReviveHeal(target: Fighter, tier: ReviveTier = REVIVE_TIERS[0]!, actor: Fighter | null = null): Promise<void> {
  try {
    await performReviveHealCore(target, tier, actor);
  } finally {
    // 2026/12/14 修正(朝までのバグ見つけ): 例外時も顔カットを必ず終了する
    if (typeof window.cineEnd === 'function') window.cineEnd();
    battleActionVariant = 'default';
    battleCameraActionLocked = false;
  }
}

async function performReviveHealCore(target: Fighter, tier: ReviveTier = REVIVE_TIERS[0]!, actor: Fighter | null = null): Promise<void> {
  const fighters: Fighter[] = (typeof window.getAllFighters === 'function') ? window.getAllFighters() : [];
  if (!target || target.hp > 0) {
    target = fighters.find(f => f.hp <= 0)!;
  }
  // 2026/12/03 修正(小バグB7): ふっかつさせる味方がいなければ、アイテムを消費しない。
  // 先にキューに入った行動で対象が生き返っていた場合など、実行時に誰も倒れていない
  // ことがある。confirmItemTarget で先に1個引いているので、ここで1個戻す。
  if (!target) {
    if (typeof consumables !== 'undefined' && consumables && typeof (consumables as any)[tier.key] === 'number') {
      (consumables as any)[tier.key]++;
    }
    log('たおれている みかたは いなかった。');
    return;
  }

  target.chargingSkill = null; target.chargeTargetRef = null; // ためは復活で戻らない
  target.hp = Math.max(1, Math.round(target.maxHp * tier.pct));
  log(`<span style="color:var(--gold); font-weight:bold;">${escapeHtml(target.name)} が ふっかつした！ （HP ${target.hp}）</span>`); // 2026/10/08 追加

  if (typeof window.showAllyModel === 'function') window.showAllyModel(target, true);
  const actorModel = actor && typeof window.findModelFor === 'function' ? window.findModelFor(actor) : null;
  const itemMotionStartAt = battleNow();
  if (actorModel && typeof window.triggerItemUseMotion === 'function') window.triggerItemUseMotion(actorModel, !!actor?.isTrainer);
  if (typeof window.setBattleCameraMode === 'function') window.setBattleCameraMode('action');
  // 2026/12/02 追加: アイテム使用時も、とくぎと同じく対象にカメラを向ける(誰に効いたか追えるように)
  battleCameraActionLocked = true;
  if (typeof window.focusCameraOnSkill === 'function') window.focusCameraOnSkill(target);
  if (typeof window.setSkillCameraStyle === 'function') window.setSkillCameraStyle('medium');
  const itemTargetModel = (typeof findModelFor === 'function') ? findModelFor(target) : null;
  if (typeof window.cineCut === 'function') window.cineCut('face', { name: target.name, motion: 'normal', element: 'nature', caster: itemTargetModel, dur: 520 });
  const reviveMesh = (typeof findModelFor === 'function') ? findModelFor(target) : null;
  if (reviveMesh && typeof window.triggerReviveVisual === 'function') window.triggerReviveVisual(reviveMesh);
  // loop26: ふっかつのくすりだけ復活の受け側反応が無かった(復活技・協力/
  // 対戦の復活再生は反応が出る。対象は倒れていたため使用者とは別個体)。
  if (reviveMesh && typeof window.triggerSupportTargetReaction === 'function') {
    window.triggerSupportTargetReaction(reviveMesh, 'revive');
  }
  if (typeof window.showDamagePopup === 'function') window.showDamagePopup(target.hp, false, true, 'ally', false, reviveMesh);
  if (typeof window.showBattleResourceCallout === 'function') window.showBattleResourceCallout('ふっかつ！', `${target.name}　HP ${target.hp}/${target.maxHp}`, 'revive');
  if (typeof window.findModelFor === 'function' && typeof window.setCharacterEmotion === 'function') { const happyModel = window.findModelFor(target); if (happyModel) window.setCharacterEmotion(happyModel, 'happy', 1400); } // 2026/11/11: 回復・復活でにっこり顔
  updateAllyHpList();

  if (typeof window.SFX !== 'undefined' && typeof window.SFX.levelUp === 'function') window.SFX.levelUp();
  // 2026/12/08 追加(音): ふっかつのくすりはステータス治療の音を重ねる (効果音ラボ)
  if (typeof window.SFX !== 'undefined' && typeof window.SFX.cure === 'function') window.SFX.cure();
  await waitItemUseMotion(itemMotionStartAt, 600);
  if (typeof window.cineEnd === 'function') window.cineEnd();
  battleActionVariant = 'default';
  battleCameraActionLocked = false;
}

/**
 * MPのくすりの効果を実行する (対象は openItemTargetSelect で選ばれた味方)。(2026/08/14 追加)
 */
async function performMpPotionHeal(target: Fighter, actor: Fighter | null = null): Promise<void> {
  try {
    await performMpPotionHealCore(target, actor);
  } finally {
    // 2026/12/14 修正(朝までのバグ見つけ): 例外時も顔カットを必ず終了する
    if (typeof window.cineEnd === 'function') window.cineEnd();
    battleActionVariant = 'default';
    battleCameraActionLocked = false;
  }
}

async function performMpPotionHealCore(target: Fighter, actor: Fighter | null = null): Promise<void> {
  const fighters: Fighter[] = (typeof window.getAllFighters === 'function') ? window.getAllFighters() : [];
  if (target && (target as any).coconutTaken) {
    consumables.mpPotion++;
    log(`<b>${escapeHtml(target.name)}</b> は ココナッツに されて 離脱している… アイテムは もどってきた！`);
    return;
  }
  if (!target || target.hp <= 0) {
    const alive = fighters.filter(f => f.hp > 0 && !(f as any).coconutTaken);
    if (alive.length === 0) return;
    target = alive.reduce((a, b) => (a.mp / a.maxMp <= b.mp / b.maxMp ? a : b));
  }
  const mpBeforePotion = target.mp || 0;
  target.mp = target.maxMp || 0;

  if (typeof window.showAllyModel === 'function') window.showAllyModel(target, true);
  const actorModel = actor && typeof window.findModelFor === 'function' ? window.findModelFor(actor) : null;
  const itemMotionStartAt = battleNow();
  if (actorModel && typeof window.triggerItemUseMotion === 'function') window.triggerItemUseMotion(actorModel, !!actor?.isTrainer);
  if (typeof window.setBattleCameraMode === 'function') window.setBattleCameraMode('action');
  // 2026/12/02 追加: アイテム使用時も、とくぎと同じく対象にカメラを向ける(誰に効いたか追えるように)
  battleCameraActionLocked = true;
  if (typeof window.focusCameraOnSkill === 'function') window.focusCameraOnSkill(target);
  if (typeof window.setSkillCameraStyle === 'function') window.setSkillCameraStyle('medium');
  const itemTargetModel = (typeof findModelFor === 'function') ? findModelFor(target) : null;
  if (typeof window.cineCut === 'function') window.cineCut('face', { name: target.name, motion: 'normal', element: 'nature', caster: itemTargetModel, dur: 520 });
  const mpMesh = (typeof findModelFor === 'function') ? findModelFor(target) : null;
  const mpGained = target.mp - mpBeforePotion; // loop28: 満タンでは光・ログ・音を出さない
  if (mpGained > 0 && mpMesh && typeof window.spawnHealEffect === 'function') window.spawnHealEffect(mpMesh, { color: 0x5a8cff });
  // loop25: HP回復・復活は頭上に数字が出るのに、MP回復だけ数字が無かった
  // (協力・対戦のMP回復再生と同じく「MP +N」で出す。満タンでは出さない)。
  if (target.mp > mpBeforePotion && typeof window.showDamagePopup === 'function') {
    window.showDamagePopup(target.mp - mpBeforePotion, false, true, 'ally', false, mpMesh, true, '', 'MP');
  }
  // loop26: MP回復の受け側反応も無かった(自分への使用では重ねない)。
  if (mpMesh && actor !== target && target.mp > mpBeforePotion && typeof window.triggerSupportTargetReaction === 'function') {
    window.triggerSupportTargetReaction(mpMesh, 'heal');
  }
  if (mpGained > 0) log(`<span style="color:var(--blue);">${escapeHtml(target.name)}の MPが 全回復した！</span>`);
  else { consumables.mpPotion++; log(`<b>${escapeHtml(target.name)}</b> の MPは まんたんだった… アイテムは もどってきた！`); }
  if (mpGained > 0 && typeof window.showBattleResourceCallout === 'function') window.showBattleResourceCallout('MP 全回復！', `${target.name}　MP ${target.mp}/${target.maxMp}`, 'mp');
  updateAllyHpList();
  // 2026/12/02 追加(音): MPのくすりは今まで無音だった。回復音を鳴らす。
  // 2026/12/08 変更(音): MP回復は専用のゲージ回復音 (効果音ラボ) に分ける
  if (mpGained > 0 && typeof window.SFX !== 'undefined' && typeof window.SFX.mpHeal === 'function') window.SFX.mpHeal();
  else if (mpGained > 0 && typeof window.SFX !== 'undefined' && typeof window.SFX.heal === 'function') window.SFX.heal();

  await waitItemUseMotion(itemMotionStartAt, 500);
  // 2026/12/14 修正(最後の全点検): 顔カットを終了しないと、次の行動が
  // 通常攻撃・コマンド選択のとき最大約8.5秒顔アップのまま進んでいた
  if (typeof window.cineEnd === 'function') window.cineEnd();
  battleActionVariant = 'default';
  battleCameraActionLocked = false;
}

if (btnItem) {
  btnItem.addEventListener('click', () => {
    if (!battleState || btnItem.disabled || !activeFighter) return;
    // 2026/12/08 追加(アリーナ作り直しC): アリーナではアイテムを使えない(ボタンの無効化と二重に守る)
    if (typeof (window as any).isArenaBattle === 'function' && (window as any).isArenaBattle()) return;
    if (typeof window.advanceBattleTutorialStep === 'function') {
      window.advanceBattleTutorialStep('#btn-item');
    }
    const showing = itemPanel && itemPanel.style.display === 'flex';
    if (showing) {
      if (itemPanel) itemPanel.style.display = 'none';
      if (skillPanel) skillPanel.style.display = 'none';
    } else {
      if (skillPanel) skillPanel.style.display = 'none';
      renderItemPanel();
      if (itemPanel) itemPanel.style.display = 'flex';
    }
  });
}

if (btnItemClose) {
  btnItemClose.addEventListener('click', () => {
    if (itemPanel) itemPanel.style.display = 'none';
    if (skillPanel) skillPanel.style.display = 'none';
  });
}

/* ---------------------------------------------------------
   にげる コマンド
--------------------------------------------------------- */
if (btnRun) {
  btnRun.addEventListener('click', async () => {
    if (!battleState || btnRun.disabled || !activeFighter) return;
    // 2026/12/26修正(周CX): 待ち時間のあとに別の戦闘が始まっていたら、
    // 古い逃走結果で新しい戦闘を終わらせたり実行したりしない。
    const fleeBattle = battleState;
    // 2026/08/18 追加: 初めて「にげる」を押した時に一言だけ教える
    if (typeof window.storyFlags !== 'undefined' && !window.storyFlags.seenTakeoAdviceRun
        && typeof window.STORY !== 'undefined' && window.STORY.takeoAdviceRunToast) {
      window.storyFlags.seenTakeoAdviceRun = true;
      if (typeof window.saveGame === 'function') window.saveGame(false);
      if (typeof window.showToast === 'function') window.showToast(window.STORY.takeoAdviceRunToast);
    }
    setActionButtons(false);

    const e = (typeof window.currentEnemy === 'function') ? window.currentEnemy() : null;
    if (!e) { nextActor(); return; }

    // ボスからは絶対に逃げられない
    // 2026/12/04 修正(全面点検): 判定が「今ねらっている敵」だけだったため、ボスが召喚した
    // 雑魚や分身(isBoss=false)をねらうとボス戦から逃げられてしまった。
    // 生存中の敵の中にボスが1体でもいれば逃走不可にする。
    // 2026/12/04 修正(判断バッチ): 衛兵ボス(isGuardBoss)も逃走不可に統一する。
    // ステージ9の衛兵隊長は進行ゲート(ゲート文言も「たおすまで もどれません」)だが、
    // isBoss=false の standGuard 配置のため判定から漏れていた。battle-scene.ts の
    // ボス種別判定(isBoss || isGuardBoss || isExBoss)と同じ「ボス級」の考え方にそろえる。
    // EXボスは spawnBoss 経由で isBoss=true になるため、従来どおり対象になる。
    // 2026/12/07 追加(ステージ2もち兵隊): fleeableEvent の衛兵ボスは例外で逃走できる。
    // 強制戦闘だが、逃げたら2階へ入り直したときに再びイベントが起きる仕様のため。
    // 生存中のボス級が全員 fleeableEvent のときだけ逃走を許す(本物のボスが混ざれば従来どおり不可)。
    // 2026/12/08 変更(逃走不可の戦闘): 判定は battleFleeBlocked に集約した
    // (ボス・衛兵ボス・トレーナー・イベント戦・アリーナ戦。ボタン自体も無効化済みで、ここは保険)。
    const fleeBlocked = (typeof (window as any).battleFleeBlocked === 'function')
      ? (window as any).battleFleeBlocked() : false;
    if (fleeBlocked) {
      const isArena = !!(battleState && Array.isArray(battleState.enemies)
        && battleState.enemies.some((en: any) => en && en.isArenaBattle && en.hp > 0));
      log(isArena ? 'みんなと対戦からは にげられない！' : 'この戦闘からは にげられない！');

      await wait(1000);
      if (battleState !== fleeBattle) return;
      // 2026/12/26修正(周CX): 逃走不可は今のキャラの番のまま選び直させる。
      // nextActor を呼ぶと今のキャラの番を飛ばしていた。
      setActionButtons(true);
      if (typeof updateCommandUI === 'function') updateCommandUI();
      return;
    }

    // 2026/12/16 修正(loop6): まだコマンド選択で処理されていない味方を控える。
    // 処理済みの足止めは nextActor で消費済みのため、逃走失敗でもう1回消費しない。
    const fleeUnprocessed: Fighter[] = [activeFighter, ...turnQueue].filter((f): f is Fighter => !!f);
    turnQueue      = [];
    discardPendingActions(); // 2026/10/13 修正: 逃走でキューを捨てるとき、選択済みアイテムの個数を返す
    activeFighter  = null;

    // 2026/12/13 変更(逃走のレベル帯化・ユーザー指示): 成功率は
    // 主人公＋パーティの平均Lvと、生存中の敵全員の表示Lv・逃走耐性から
    // 決まる (config.ts の calcBattleFleeChance が唯一の定義で、ボタンの
    // 説明表示も同じ currentBattleFleeChance を使うため表示と判定は一致)。
    // 旧式は敵レベルを最大HPから作っていたため、中盤以降は成功率が
    // 常に下限4%に張り付いていた。同レベル・既定耐性では従来どおり54.7%。
    const fleeInfo = (typeof (window as any).currentBattleFleeChance === 'function')
      ? (window as any).currentBattleFleeChance() : null;
    const runChance = fleeInfo ? fleeInfo.chance
      : ((typeof (window as any).calcFleeChance === 'function')
        ? (window as any).calcFleeChance(1, 1, e.type ? e.type.fleeResistance : undefined) : 0);
    const runChancePct = (typeof (window as any).fleeChancePct === 'function')
      ? (window as any).fleeChancePct(runChance) : Math.round(runChance * 100);

    log(`パーティ全員で にげだそうと している… （成功率： 約${runChancePct}%）`);
    // 2026/12/02 追加(音): 逃走の試みは今まで無音だった。SFX.flee(定義はあるが呼ばれていなかった)を鳴らす。
    if (typeof window.SFX !== 'undefined' && typeof window.SFX.flee === 'function') window.SFX.flee();
    await wait(800);
    if (battleState !== fleeBattle) return;

    if (Math.random() < runChance) {
      log('うまく にげきれた！');
      // 2026/12/26 修正(周CG): 逃走も決着の一種。勝利/捕獲/全滅/リタイアと
      // 同じく決着戻しで常駐表示(ため光・構え盾・状態文法・頭上アイコン・
      // 防御盾・桜餅オーラ・対象拡大)を消し、再適用を止める。従来は逃走だけ
      // 呼ばず、走り去る味方にため光・構え盾が付き、敵の状態表示・対象拡大・
      // HPゲージ/対象行も逃走モーション中ずっと残っていた。本体モーションは
      // 保持し(settle(true))、逃走モーションはこの後に付ける。成功率・
      // モーション長・数値は不変。
      if (typeof (window as any).settleBattleEndPoses === 'function') (window as any).settleBattleEndPoses(true);
      updateHpBar(); // 決着済みの印で敵HPゲージ・対象行をその場で隠す(周Wのガード)
      // 2026/09/24 修正: 逃げるときに味方だけ映して逃げるモーションを追加
      if (typeof window.setBattleCameraMode === 'function') window.setBattleCameraMode('action');
      battleActionVariant = 'wide';
      battleCameraActionLocked = true;
      if (typeof window.getAllFighters === 'function') {
        window.getAllFighters().forEach((f: Fighter) => {
          if (f.hp <= 0) return; // ひんしの味方は逃走モーションで立ち上がらせない
          const model = typeof window.findModelFor === 'function' ? window.findModelFor(f) : null;
          if (model && typeof window.triggerAttackMotion === 'function') {
            // 2026/12/16 修正(loop13): 通常攻撃モーション流用だと敵を向いたまま
            // 手前へ跳んで元の位置へ戻っていた。逃走専用('flee': 手前へ振り向いて
            // 走り去り戻らない)にする。逃走成功率等の数値は不変。
            window.triggerAttackMotion(model, { x: 0, z: 1 }, 'flee', {}); // 手前方向へ走り去る
          }
        });
      }

      if (typeof window.SFX !== 'undefined' && typeof window.SFX.fleeSuccess === 'function') window.SFX.fleeSuccess();
      // 2026/12/24修正(周P): 増援(meshなし)をねらって逃げると、フィールドの
      // 種敵だけが主人公のそばに追跡状態で残っていた。戦闘に参加した
      // フィールド敵は全員引き離す(逃走成功率・距離は不変)。
      const fledEnemy = e;
      const fledFieldEnemies = Array.from(new Set([
        ...(battleState.enemies || []).filter((en: any) => en?.mesh),
        ...(fledEnemy && fledEnemy.mesh ? [fledEnemy] : []),
      ]));
      // 2026/12/16 修正(loop13): 終了は実時間固定1200msではなく仮想時計基準。
      // 逃走モーション長(FLEE_MOTION_MS)を wait の換算(/1.15)で待つと、
      // 倍速・スローでもモーションの終わりに合わせて戦闘が終わる。
      const fleeMotionMs = (typeof (window as any).FLEE_MOTION_MS === 'number')
        ? (window as any).FLEE_MOTION_MS : 1100;
      await wait(fleeMotionMs / 1.15);
      if (battleState !== fleeBattle) return;
      if (typeof window.pushEnemyAway === 'function') {
        fledFieldEnemies.forEach((en: any) => window.pushEnemyAway(en));
      }
      battleActionVariant = 'default';
      battleCameraActionLocked = false;
      // 2026/12/02 追加(技ログ): 逃げたことを控えてから戦闘を終える。OFFなら何もしない。
      if (typeof window !== 'undefined' && typeof window.skillLogSetOutcome === 'function') window.skillLogSetOutcome('flee');
      // 2026/12/06 追加: 海上戦闘から逃げたら、敵船に再エンカウントの猶予を付ける
      if (typeof window !== 'undefined' && typeof (window as any).onSeaBattleFlee === 'function') (window as any).onSeaBattleFlee();
      (battleState as any).foodPoisonCarryOver = true; // 残りターンは次の戦闘へ持ち越し
      endBattle();
    } else {
      log('にげられなかった！ このラウンドは なにもできない…');
      // 2026/12/16 修正(判断待ち対応): 逃走失敗でラウンドを消費したので、
      // 未処理の足止めは1回分消費し、ためは中断する(無条件持ち越しにしない)
      // loop6: 処理済み(nextActorで消費済み)の足止めは二重消費しない
      if (typeof window.getAllFighters === 'function') window.getAllFighters().forEach((f: Fighter) => {
        if (f.hp <= 0) return;
        if (f.bound && fleeUnprocessed.includes(f)) { const remain = Math.max(0, (f.boundTurns || 1) - 1); f.boundTurns = remain; f.bound = remain > 0; }
        if (f.chargingSkill) { f.chargingSkill = null; f.chargeTargetRef = null; log(`${escapeHtml(f.name)} の ためは とけてしまった！`); }
      });
      await wait(1000);
      if (battleState !== fleeBattle) return;
      await resolveRound();
    }
  });
}

// 2026/08/28 追加: let宣言がwindowに自動で乗らないバグの一括修正(詳細はconfig.ts参照)
window.consumables = consumables;
