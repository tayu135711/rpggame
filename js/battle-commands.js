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
function fighterCritChance(fighter) {
  return (fighter && fighter.critBuffTurns > 0) ? Math.min(0.9, fighter.critBuffPct || 0) : 0;
}
btnNormalAtk.addEventListener('click', () => {
  if (!battleState || btnNormalAtk.disabled || !activeFighter) return;
  if (typeof advanceBattleTutorialStep === 'function') {
    advanceBattleTutorialStep('#btn-normal-atk');
  }
  // 2026/07/26 修正: activeFighterは後で(ラウンド実行時に)別のキャラや
  // nullに変わってしまう共有変数なので、クロージャの中でそのまま参照すると
  // 実行タイミングによってはnullを読んでクラッシュする。ローカル変数に
  // 値を退避してから使うことで、選んだ瞬間のキャラを確実に保持する。
  const fighter = activeFighter;
  queueAction(fighter, () => executeSingleAttack(fighter, null));
});

// 総攻撃: 自分 + まだ行動していない仲間全員をまとめて1回の行動として行動キューに積む
// (2026/08/01 追加、2026/08/02 修正)。
// 修正前は「全員ぶんの通常こうげきを1人ずつ順番に」pendingActionsへ積んでいたため、
// resolveRound()側の素早さ順ソートで他の行動(敵の反撃など)と混ざり合ってしまい、
// 見た目上バラバラに攻撃しているように見えていた。executeAllOutAttack()という
// 専用関数を新設し、全員のモーションを同時発火・ダメージも合算して「1回のヒット」
// として演出するpendingActionsのエントリを1つだけ積むように変更した。
if (btnAllOut) {
  btnAllOut.addEventListener('click', () => {
    if (!battleState || btnAllOut.disabled || !activeFighter) return;
    // 2026/08/18 追加: 初めて「総攻撃」を押した時に一言だけ教える
    if (typeof storyFlags !== 'undefined' && !storyFlags.seenTakeoAdviceAllOut
        && typeof STORY !== 'undefined' && STORY.takeoAdviceAllOutToast) {
      storyFlags.seenTakeoAdviceAllOut = true;
      if (typeof saveGame === 'function') saveGame(false);
      showToast(STORY.takeoAdviceAllOutToast);
    }
    const fightersToAct = [activeFighter, ...turnQueue];
    turnQueue = [];
    setActionButtons(false);
    pendingActions.push({
      fighter: fightersToAct[0],
      speed: Math.max(...fightersToAct.map(f => getSpeed(f))),
      run: () => executeAllOutAttack(fightersToAct),
    });
    queuedFighters.push(fightersToAct[0]);
    log('パーティ そうこうげき！');
    nextActor();
  });
}

/**
 * そうこうげきの実行: 参加する味方全員のモーションを同時に発火し、
 * カメラは1人ずつ寄る演出をやめ、パーティ全体が見えるワイド画面(BATTLE_CAM_ACTION_POS_WIDE)
 * に演出中ずっと固定する。(2026/08/02 追加)
 * 2026/08/04 修正: 以前は全員が同じ1体にダメージを集中させ、合算した数値を1回だけ表示していたが、
 *   - 敵が複数いる場合は順番に振り分けて攻撃するようにした(全員が同じ敵に集中しない)
 *   - 攻撃対象の敵のHPが0になったら、その敵への割り振りをやめて残りの生きている敵に振り分け直す
 *   - 1人ずつの実際のダメージをログに出し、最後に合計ダメージもログに出すようにした
 */
async function executeAllOutAttack(fighters) {
  if (!battleState || !battleState.enemies || battleState.enemies.length === 0) return;
  updateAllyHpList();

  highlightAllyModelsForAllOut(fighters);
  setBattleCameraMode('action');
  battleActionVariant = 'wide';
  battleCameraActionLocked = true; // ワイド画面に固定する演出中は自動リセットを止める
  log('パーティ ぜんいんの こうげき！');
  await wait(350); // カメラが切り替わってから一拍おいて攻撃を始める(他の行動と同じ「間」)
  if (!battleState) { battleActionVariant = 'default'; battleCameraActionLocked = false; return; }

  let totalDmg = 0;
  const perFighterLines = [];

  // 2026/08/06 修正: ロックオン状態(battleState.isLockedOn)の時は、全員が同じ敵だけを狙うようにする。
  // 以前は「1人目だけロック中の敵を狙い、以降はローテーションで散らばる」実装だったが、
  // 「ロックオン中は総攻撃でもその敵に固定する(HPが0になったら別の敵に切り替える)」という
  // 仕様のため、ロック中は毎回 currentEnemy() を狙い直す形に変更した。
  // ロックオンしていない(isLockedOnがfalse)時だけ、従来通りローテーションで分散させる。
  let enemyRotation = 0;
  if (!battleState.isLockedOn) {
    const lockedOnEnemy = (typeof currentEnemy === 'function') ? currentEnemy() : null;
    if (lockedOnEnemy) {
      const initialAlive = battleState.enemies.filter(en => en.hp > 0);
      const lockedIdx = initialAlive.indexOf(lockedOnEnemy);
      if (lockedIdx >= 0) enemyRotation = lockedIdx;
    }
  }

  // 2026/08/03 修正: 以前は全員ぴったり同時に攻撃モーションを発火していたが、
  // 1人ずつ敵に近づいて攻撃するようにテンポを少しずつずらしてほしいという
  // プレイテストの要望を反映。今回さらに、1人ずつ違う敵を狙えるようにした
  // (ただしロックオン中は全員が同じ敵を狙う。上記コメント参照)。
  for (const f of fighters) {
    const aliveEnemies = battleState.enemies.filter(en => en.hp > 0);
    if (aliveEnemies.length === 0) break; // 敵が全滅していたら残りのキャラは攻撃しない

    let target;
    if (battleState.isLockedOn) {
      // ロック中の敵がまだ生きていればそれを最優先で狙う。倒れていたら通常の分散に切り替える
      const lockedNow = (typeof currentEnemy === 'function') ? currentEnemy() : null;
      target = (lockedNow && lockedNow.hp > 0) ? lockedNow : aliveEnemies[enemyRotation % aliveEnemies.length];
    } else {
      target = aliveEnemies[enemyRotation % aliveEnemies.length];
    }
    enemyRotation++;

    // 2026/08/16修正(仕様会議⑪続き): 食あたり判定はモーションを見せる前に行う
    const impairment = (typeof checkFreshnessImpairment === 'function') ? checkFreshnessImpairment(f) : null;
    if (impairment && (impairment.failed || impairment.missed)) {
      perFighterLines.push(`${f.name}: ${impairment.reasonText}`);
      await wait(120);
      continue;
    }

    const model = findModelFor(f);
    if (model) triggerAttackMotion(model, { x: 0, z: -1 }, 'normal', {});
    battleActionVariant = 'wide'; // triggerAttackMotion内でdefaultに戻されるため、都度ワイドに固定し直す
    await wait(160);
    if (!battleState) { battleActionVariant = 'default'; battleCameraActionLocked = false; return; }

    let dmg = Math.max(1, Math.round(f.atk + Math.random() * 5));
    if (f.atkDebuffTurns > 0) dmg = Math.round(dmg * f.atkDebuffMult);
    if (f.atkBuffTurns > 0) dmg = Math.round(dmg * f.atkBuffMult); // 2026/08/14 追加: とくぎの全体こうげき力アップ
    if (typeof getFreshnessAtkMult === 'function') dmg = Math.round(dmg * getFreshnessAtkMult(f));
    const allOutCrit = Math.random() < fighterCritChance(f);
    if (allOutCrit) dmg = Math.round(dmg * 1.7);

    target.hp -= dmg;
    totalDmg += dmg;
    perFighterLines.push(impairment && impairment.flavorText ? `${f.name} ${dmg}(${impairment.flavorText}）` : `${f.name} ${dmg}`);

    const tMesh = enemyMeshFor(target);
    triggerHitReaction(tMesh, { big: false });
    showDamagePopup(dmg, false, false, 'enemy', allOutCrit);
    updateHpBar();

    if (target.hp <= 0) {
      handleEnemyDefeated(target);
      if (!battleState || battleState.enemies.length === 0) break; // 全滅したらそこで終了
    }
  }

  log(perFighterLines.join('　/　'));
  log(`<b>ごうけいダメージ: ${totalDmg}</b>`);

  if (!battleState || battleState.enemies.length === 0) {
    await wait(200);
    battleActionVariant = 'default';
    battleCameraActionLocked = false;
    return;
  }

  await wait(180);
  battleActionVariant = 'default';
  battleCameraActionLocked = false;
}

// 2026/08/14 削除: 「おまかせ」コマンドはUIごと廃止したため、クリックリスナーも撤去
// 2026/08/01 削除: 属性攻撃ボタンのクリックリスナーは廃止済みコマンドのため完全撤去

btnCapture.addEventListener('click', () => {
  if (!battleState || btnCapture.disabled || !activeFighter || !activeFighter.isTrainer) return;
  // 2026/08/18 追加: 初めて「つかまえる」を押した時に一言だけ教える
  if (typeof storyFlags !== 'undefined' && !storyFlags.seenTakeoAdviceCapture
      && typeof STORY !== 'undefined' && STORY.takeoAdviceCaptureToast) {
    storyFlags.seenTakeoAdviceCapture = true;
    if (typeof saveGame === 'function') saveGame(false);
    showToast(STORY.takeoAdviceCaptureToast);
  }
  queueAction(activeFighter, () => executeCapture());
});

btnDefend.addEventListener('click', () => {
  if (!battleState || btnDefend.disabled || !activeFighter) return;
  if (typeof advanceBattleTutorialStep === 'function') {
    advanceBattleTutorialStep('#btn-defend');
  }
  const fighter = activeFighter;
  queueAction(fighter, () => executeDefend(fighter), { isDefend: true });
});

/** ぼうぎょの実行 (誰でも選べる。このラウンドの敵の攻撃で狙われた際の被ダメージを軽減する) */
async function executeDefend(fighter) {
  const model = findModelFor(fighter);
  showAllyModel(fighter, true);
  setBattleCameraMode('action');
  triggerDefendMotion(model);
  fighter.defending = true;
  updateAllyHpList();
  if (typeof SFX !== 'undefined') SFX.defend();
  await wait(320);
}

/**
 * ぼうぎょ(複数人): そうこうげきと同じ要領で、選んだ全員が同時に防御の構えを取る演出。
 * (2026/08/03 追加) resolveRound() からラウンドの最初に必ず呼ばれる。
 */
async function executeGroupDefend(fighters) {
  highlightAllyModelsForAllOut(fighters);
  setBattleCameraMode('action');
  fighters.forEach(f => {
    const model = findModelFor(f);
    if (model) triggerDefendMotion(model);
  });
  updateAllyHpList();
  if (typeof SFX !== 'undefined') SFX.defend();
  log(fighters.length > 1 ? 'みんなで ぼうぎょの かまえ！' : `${fighters[0].name} は ぼうぎょの かまえ！`);
  await wait(320);
}

/**
 * とくぎ説明ミニウィンドウの中身を今の activeFighter に合わせて描画する。
 * (2026/08/12 追加: 「特技の説明欄がほしい」との要望を受けて、以前は
 *  ボタンを押した瞬間に即実行していたのをやめ、アイテムと同じように
 *  「効果を見てから つかう」の2段階にした)
 */
/**
 * 行動キャラの「とくぎ」情報(名前・説明・MPコスト)を取得する。
 * 仲間になったボス(typeRef.bodySlam)は、属性共通のとくぎではなく、
 * そのボス自身の必殺技(野生時と同じ全体攻撃)の情報を返す。(2026/08/14 追加)
 */
function getFighterSkillInfo(fighter) {
  const baseSkill = ELEMENT_SKILLS[fighter.element];
  const isCapturedBoss = fighter.typeRef && fighter.typeRef.bodySlam;
  if (isCapturedBoss) {
    return {
      name: fighter.typeRef.moveName || `${fighter.name}の とくぎ`,
      desc: fighter.typeRef.ultimateDesc || `てき ぜんいんに、野生時と おなじ 必殺の 全体こうげき！`,
      mpCost: (baseSkill && baseSkill.mpCost) || 12,
    };
  }
  return fighter.skillProfile
    || (fighter.typeRef && fighter.typeRef.skillProfile)
    || (fighter.typeRef && ALLY_SKILL_PROFILES[fighter.typeRef.name])
    || baseSkill;
}

function renderSkillPanel() {
  if (!activeFighter) return;
  const skill = getFighterSkillInfo(activeFighter);
  if (!skill) return;
  const mpCost = skill.mpCost || 0;
  const notEnoughMp = (activeFighter.mp || 0) < mpCost;
  skillPanelNameEl.textContent = skill.name;
  skillPanelDescEl.textContent = skill.desc || '';
  skillPanelMpEl.textContent = `ひつようMP: ${mpCost} (のこりMP: ${Math.floor(activeFighter.mp || 0)})`;
  btnSkillUse.disabled = notEnoughMp;
}

btnSkill.addEventListener('click', () => {
  if (!battleState || btnSkill.disabled || !activeFighter) return;
  if ((activeFighter.level || 1) < SKILL_UNLOCK_LEVEL) return;
  // 2026/08/18 追加: とくぎがLv.10で解放されて初めて押せた瞬間に一言だけ教える
  if (typeof storyFlags !== 'undefined' && !storyFlags.seenTakeoAdviceSkill
      && typeof STORY !== 'undefined' && STORY.takeoAdviceSkillToast) {
    storyFlags.seenTakeoAdviceSkill = true;
    if (typeof saveGame === 'function') saveGame(false);
    showToast(STORY.takeoAdviceSkillToast);
  }
  const showing = skillPanel.style.display === 'block';
  if (showing) {
    skillPanel.style.display = 'none';
  } else {
    itemPanel.style.display = 'none'; // アイテムパネルが開いていたら閉じておく
    renderSkillPanel();
    skillPanel.style.display = 'block';
  }
});

btnSkillUse.addEventListener('click', () => {
  if (!battleState || !activeFighter || btnSkillUse.disabled) return;
  const fighter = activeFighter;
  const skill = getFighterSkillInfo(fighter);
  const mpCost = (skill && skill.mpCost) || 0;
  if ((fighter.mp || 0) < mpCost) {
    log(`<span style="color:var(--red);">MPが たりない！ (のこり${Math.floor(fighter.mp || 0)}/ひつよう${mpCost})</span>`);
    return;
  }
  skillPanel.style.display = 'none';
  if (skill.target === 'single' && skill.targetKind) {
    openSkillTargetSelect(fighter, skill);
    return;
  }
  queueAction(fighter, () => executeSkillAttack(fighter));
});

btnSkillClose.addEventListener('click', () => {
  skillPanel.style.display = 'none';
});

function openSkillTargetSelect(fighter, skill) {
  if (!battleState || !fighter) return;
  const candidates = getAllFighters().filter(f => skill.targetKind === 'fainted' ? f.hp <= 0 : f.hp > 0);
  if (!candidates.length) {
    showToast(skill.targetKind === 'fainted' ? '復活できる みかたがいないよ' : '回復できる みかたがいないよ');
    return;
  }
  itemPanel.style.display = 'block';
  document.getElementById('item-panel-title').textContent = skill.targetKind === 'fainted'
    ? 'だれを ふっかつさせる？' : 'だれを たすける？';
  itemPanelList.innerHTML = candidates.map((target, i) => {
    const pct = Math.max(0, Math.round((target.hp / target.maxHp) * 100));
    return `<div class="item-row item-target-row">
      <img class="item-target-icon" src="${getFighterIconUrl(target)}" alt="${escapeHtml(target.name)}">
      <span class="item-target-name">${escapeHtml(target.name)}<br><span class="item-target-hp">HP ${Math.max(0, Math.ceil(target.hp))}/${target.maxHp} (${pct}%)</span></span>
      <button class="btn" data-skill-target="${i}">えらぶ</button>
    </div>`;
  }).join('') + '<button class="btn" id="btn-skill-target-back">もどる</button>';
  itemPanelList.querySelectorAll('button[data-skill-target]').forEach(btn => {
    btn.addEventListener('click', () => {
      itemPanel.style.display = 'none';
      queueAction(fighter, () => executeSkillAttack(fighter, candidates[Number(btn.dataset.skillTarget)]));
    });
  });
  const back = document.getElementById('btn-skill-target-back');
  if (back) back.addEventListener('click', () => { itemPanel.style.display = 'none'; renderSkillPanel(); skillPanel.style.display = 'block'; });
}

/** 攻撃以外の役割技を実行する。攻撃対象を必要としないため、敵がいない状態でも使える。 */
async function executeSupportSkill(fighter, skill, selectedTarget = null) {
  const preImpairment = (typeof checkFreshnessImpairment === 'function') ? checkFreshnessImpairment(fighter) : null;
  if (preImpairment && (preImpairment.failed || preImpairment.missed)) {
    showAllyModel(fighter, true);
    log(`<span style="color:var(--dark);">${fighter.name}は ${preImpairment.reasonText}</span>`);
    await wait(500);
    return;
  }
  if (preImpairment && preImpairment.flavorText) log(`<span style="color:#a08a3a;">${fighter.name}は ${preImpairment.flavorText}</span>`);

  fighter.mp = Math.max(0, (fighter.mp || 0) - (skill.mpCost || 0));
  updateAllyHpList();
  const model = findModelFor(fighter);
  const effectElement = skill.effectElement || fighter.element;
  showAllyModel(fighter, true);
  setBattleCameraMode('action');
  battleCameraActionLocked = true;
  snapCameraToSkillFocus(fighter);
  showSkillBanner(skill.name, effectElement);
  spawnSkillChargeEffect(model, effectElement);
  if (fighter.isSweetPotatoAlly && typeof currentStageNo !== 'undefined' && currentStageNo === 13) {
    if (typeof triggerSweetPotatoCheerEffect === 'function') triggerSweetPotatoCheerEffect(model);
    showToast('スイートポテトの声援が みんなの背中を押した！');
  }
  await wait(380);
  if (!battleState) { battleActionVariant = 'default'; battleCameraActionLocked = false; return; }
  if (typeof triggerSupportSkillMotion === 'function') triggerSupportSkillMotion(model, skill.role);
  if (typeof spawnSupportSkillEffect === 'function') spawnSupportSkillEffect(model, effectElement, skill.role);

  const allies = getAllFighters();
  const living = allies.filter(f => f.hp > 0);
  const selectedAllies = skill.target === 'single' && selectedTarget ? [selectedTarget] : living;
  if (skill.healPct) {
    let healed = 0;
    selectedAllies.forEach(f => {
      const amount = Math.max(1, Math.round(f.maxHp * skill.healPct));
      if (f.hp < f.maxHp) { f.hp = Math.min(f.maxHp, f.hp + amount); healed++; }
      const mesh = findModelFor(f);
      if (mesh && typeof spawnHealEffect === 'function') spawnHealEffect(mesh, { color: 0x5be0ff });
    });
    log(healed ? 'みかた全員の HPが かいふくした！' : 'みかた全員の HPは まんたんだ！');
  }
  if (skill.revivePct) {
    const fainted = selectedTarget ? [selectedTarget] : allies.filter(f => f.hp <= 0);
    const revived = skill.reviveAll ? fainted : fainted.slice(0, 1);
    revived.forEach(f => {
      f.hp = Math.max(1, Math.round(f.maxHp * skill.revivePct));
      const mesh = findModelFor(f);
      if (mesh && typeof spawnReviveEffect === 'function') spawnReviveEffect(mesh);
      log(`<span style="color:var(--gold); font-weight:bold;">✨ ${f.name} が ふっかつした！</span>`);
    });
    if (!revived.length) log('たおれている みかたは いなかった。');
  }
  if (skill.atkBuffMult) {
    living.forEach(f => { f.atkBuffMult = skill.atkBuffMult; f.atkBuffTurns = skill.buffTurns || 3; });
    log(`<span style="color:var(--red);">みかた全員の こうげき力が 上がった！</span>`);
  }
  if (skill.critBuffPct) {
    living.forEach(f => { f.critBuffPct = skill.critBuffPct; f.critBuffTurns = skill.buffTurns || 3; });
    log(`<span style="color:var(--gold);">みかた全員の 会心率が 上がった！</span>`);
  }
  if (skill.defBuffMult) {
    living.forEach(f => { f.defBuffMult = skill.defBuffMult; f.defBuffTurns = skill.buffTurns || 3; });
    log(`<span style="color:var(--blue);">みかた全員が かたくなった！</span>`);
  }
  if (skill.spdBuffMult) {
    living.forEach(f => { f.spdBuffMult = skill.spdBuffMult; f.spdBuffTurns = skill.buffTurns || 3; });
    log(`<span style="color:var(--purple);">みかた全員が すばやくなった！</span>`);
  }
  const enemy = currentEnemy();
  if (enemy && skill.atkDebuffMult) {
    const targets = skill.target === 'all' ? battleState.enemies.filter(e => e.hp > 0) : [enemy];
    targets.forEach(target => {
      target.atkDebuffMult = skill.atkDebuffMult;
      target.atkDebuffTurns = skill.debuffTurns || 2;
    });
    log(skill.target === 'all' ? 'てき全員の こうげきりょくが さがった！' : `${enemy.type.name} の こうげきりょくが さがった！`);
  }
  updateAllyHpList();
  battleActionVariant = 'default';
  battleCameraActionLocked = false;
}

/** とくぎの実行 (Lv.10で解放。属性ごとに固有の追加効果を持つ) */
async function executeSkillAttack(fighter, selectedTarget = null) {
  // 2026/08/14 修正: 「仲間になったボスのとくぎは、野生時にそのボスが使っているのと
  // 同じ効果(名前だけでなく、全体攻撃+専用モーション)にしてほしい」との要望を受け、
  // 属性共通のとくぎを名前だけ差し替えるのではなく、専用の必殺技演出(executeBossUltimateSkill)
  // へ完全に分岐させるようにした。対象は typeRef.bodySlam を持つボス(=8体)全員。
  const isCapturedBoss = fighter.typeRef && fighter.typeRef.bodySlam;
  if (isCapturedBoss) {
    await executeBossUltimateSkill(fighter);
    return;
  }

  const skill = getFighterSkillInfo(fighter);
  if (!skill) return;
  if (skill.role && skill.role !== 'attack') {
    await executeSupportSkill(fighter, skill, selectedTarget);
    return;
  }
  const e = currentEnemy();
  if (!e) return;
  const skillElement = skill.effectElement || fighter.element;

  // 2026/08/16修正(仕様会議⑪続き): 食あたり判定は演出・MP消費より前(先頭)で行う。
  // 以前はMP消費→カメラ演出をひととおり見せた後、ダメージ計算の直前で判定していたため、
  // 「MPだけ減って、演出も最後まで見せられた後に実は不発でした」という理不尽な体験になっていた。
  const preSkillImpairment = (typeof checkFreshnessImpairment === 'function') ? checkFreshnessImpairment(fighter) : null;
  if (preSkillImpairment && (preSkillImpairment.failed || preSkillImpairment.missed)) {
    showAllyModel(fighter, true);
    log(`<span style="color:var(--dark);">${fighter.name}は ${preSkillImpairment.reasonText}</span>`);
    await wait(500);
    return;
  }
  if (preSkillImpairment && preSkillImpairment.flavorText) {
    log(`<span style="color:#a08a3a;">${fighter.name}は ${preSkillImpairment.flavorText}</span>`);
  }

  // MP消費 (2026/07/27 追加)
  fighter.mp = Math.max(0, (fighter.mp || 0) - ((skill && skill.mpCost) || 0));
  updateAllyHpList();

  const model = findModelFor(fighter);
  showAllyModel(fighter, true);

  // とくぎは「使い手だけを大きく映す」演出に統一(2026/07/28 変更:
  // 以前は wide/close/medium いずれも画面全体が映ってしまっていたため)
  const SKILL_MOTION_MAP = { fire: 'spin', water: 'jump', nature: 'jump', dark: 'spin', light: 'spin' };
  setBattleCameraMode('action');
  battleCameraActionLocked = true; // 演出シーケンス中は自動リセットを止める
  snapCameraToSkillFocus(fighter); // じわっと寄るのではなく一瞬でパッと切り替える
  triggerSkillBurst(skillElement);
  showSkillBanner(skill.name, skillElement);
  spawnSkillChargeEffect(model, skillElement);
  await wait(400); // とくぎは通常こうげきより長めの「ため」で演出にメリハリを出す
  if (!battleState) { battleActionVariant = 'default'; battleCameraActionLocked = false; return; }
  const motionType = skill.motion || SKILL_MOTION_MAP[skillElement] || 'normal';
  // 技は属性情報を meta として渡して、モーション側で要素別の追加表現ができるようにする
  triggerAttackMotion(model, { x: 0, z: -1 }, motionType, { element: skillElement });
  // 2026/08/12 修正: 「属性エフェクトと相手の被弾モーションもちゃんと見えるようにしたい」
  // との要望を受けて追加。triggerAttackMotion内でbattleActionVariantはwide/mediumに
  // 切り替わるが、そのままだとカメラがじわっと寄っていく途中でエフェクトが出てしまい
  // 見えづらかったため、こうげきモーションと同時に使い手+相手が両方映るフレームへ
  // 一気にスナップする(ためのskillFocusから一気に切り替わる小気味よさも兼ねる)。
  if (battleActionVariant === 'wide') {
    battleCameraCurrentPos.copy(BATTLE_CAM_ACTION_POS_WIDE);
    battleCameraCurrentLook.copy(BATTLE_CAM_ACTION_LOOK_WIDE);
  } else if (battleActionVariant === 'medium') {
    battleCameraCurrentPos.copy(BATTLE_CAM_ACTION_POS_MED);
    battleCameraCurrentLook.copy(BATTLE_CAM_ACTION_LOOK_MED);
  }
  await wait(220);
  if (!battleState) { battleActionVariant = 'default'; battleCameraActionLocked = false; return; }

  // 2026/08/12 修正: 上でカメラをすでにwide/mediumへスナップ済みなので、ここで改めて
  // 敵クローズアップへカットする必要はなくなった。属性エフェクト(spawnElementEffect)と
  // 被弾モーション(triggerHitReaction)は、この時点で使い手・相手の両方が画面に
  // 映っている状態のまま自然に発生する。

  let dmg = Math.max(1, Math.round(fighter.atk + Math.random() * 5));
  if (fighter.atkDebuffTurns > 0) dmg = Math.round(dmg * fighter.atkDebuffMult);
  if (fighter.atkBuffTurns > 0) dmg = Math.round(dmg * fighter.atkBuffMult); // 2026/08/14 追加: とくぎの全体こうげき力アップ
  if (typeof getFreshnessAtkMult === 'function') dmg = Math.round(dmg * getFreshnessAtkMult(fighter));
  const skillCrit = Math.random() < fighterCritChance(fighter);
  if (skillCrit) dmg = Math.round(dmg * 1.7);

  // とくぎが全体攻撃(aoe)の場合は、生きている敵全員にダメージを与える。
  // (2026/08/03 追加: 「全体攻撃を持つキャラもほしい」という要望を受け、
  //  だいばくはつ[fire]を全体攻撃技にした。単体のときより効果を少し抑えている)
  const targets = skill.aoe ? battleState.enemies.filter(en => en.hp > 0) : [e];
  let anyCritEffective = false, anyCritWeak = false;

  // 2026/08/20 修正(NaN HPバグ): skillがELEMENT_SKILLS由来のdark/nature/light等
  // (debuff/buff/revive役割)にフォールバックすると dmgMult が存在せずNaNになるため、
  // 数値でない場合は倍率なし(1.0)として扱う。
  const skillDmgMult = typeof skill.dmgMult === 'number' ? skill.dmgMult : 1.0;

  targets.forEach(target => {
    const targetElement = target.type.element;
    const targetAffinity = ELEMENT_AFFINITY[skillElement]?.[targetElement] || 1.0;
    const targetDmg = Math.round(dmg * targetAffinity * skillDmgMult);
    target.hp -= targetDmg;
    if (targetAffinity > 1.0) anyCritEffective = true;
    else if (targetAffinity < 1.0) anyCritWeak = true;
    triggerHitReaction(enemyMeshFor(target), { big: !skill.aoe });
    spawnElementEffect(enemyMeshFor(target), skillElement, { skill: true });
    showDamagePopup(skillCrit ? Math.round(targetDmg * 1.0) : targetDmg, true, false, 'enemy', skillCrit);
  });

  if (anyCritEffective) {
    log('<span style="color:var(--red);">こうかは ばつぐんだ！</span>');
  } else if (anyCritWeak) {
    log('<span style="color:var(--gold);">こうかは いまひとつ のようだ…</span>');
  }
  updateHpBar();

  if (skill.healPct) {
    let healedAny = false;
    getAllFighters().forEach(f => {
      if (f.hp > 0 && f.hp < f.maxHp) {
        f.hp = Math.min(f.maxHp, f.hp + Math.round(f.maxHp * skill.healPct));
        healedAny = true;
      }
    });
    if (healedAny) { log('なかま全員が すこし かいふくした！'); updateAllyHpList(); }
  }

  // 復活(revive): たおれている仲間を一定割合のHPで復活させる。
  // (2026/08/03 追加: 「特技で復活できるキャラもほしい」という要望を受け、
  //  せいなるひかり[light]に復活効果を追加した)
  // (2026/08/14 修正: 「みんなふっかつがほしい」との要望を受け、reviveAllが立っている
  //  場合は最初の1人だけでなく、たおれている仲間全員を復活させるように拡張した)
  if (skill.revivePct) {
    const faintedAll = getAllFighters().filter(f => f.hp <= 0);
    const targetsToRevive = skill.reviveAll ? faintedAll : faintedAll.slice(0, 1);
    targetsToRevive.forEach(fainted => {
      fainted.hp = Math.max(1, Math.round(fainted.maxHp * skill.revivePct));
      log(`<span style="color:var(--gold); font-weight:bold;">✨ ${fainted.name} が ふっかつした！</span>`);
      const reviveMesh = (typeof findModelFor === 'function') ? findModelFor(fainted) : null;
      if (reviveMesh && typeof spawnReviveEffect === 'function') spawnReviveEffect(reviveMesh);
    });
    if (targetsToRevive.length > 0) updateAllyHpList();
  }

  // 全体バフ(2026/08/14 追加): こうげき力アップ(火)・防御アップ(自然)・すばやさアップ(闇)。
  // いずれも生きているみかた全員に一定ターンだけ効果を掛ける。
  if (skill.atkBuffMult) {
    getAllFighters().filter(f => f.hp > 0).forEach(f => {
      f.atkBuffMult = skill.atkBuffMult;
      f.atkBuffTurns = skill.buffTurns;
    });
    log('<span style="color:var(--red);">なかま全員の こうげき力が 上がった！</span>');
  }
  if (skill.defBuffMult) {
    getAllFighters().filter(f => f.hp > 0).forEach(f => {
      f.defBuffMult = skill.defBuffMult;
      f.defBuffTurns = skill.buffTurns;
    });
    log('<span style="color:var(--blue);">なかま全員が かたくなった！</span>');
  }
  if (skill.spdBuffMult) {
    getAllFighters().filter(f => f.hp > 0).forEach(f => {
      f.spdBuffMult = skill.spdBuffMult;
      f.spdBuffTurns = skill.buffTurns;
    });
    log('<span style="color:var(--purple);">なかま全員が すばやくなった！</span>');
  }

  const defeatedTargets = targets.filter(t => t.hp <= 0);
  if (defeatedTargets.length > 0) {
    defeatedTargets.forEach(t => handleEnemyDefeated(t));
    if (!battleState) { battleActionVariant = 'default'; battleCameraActionLocked = false; return; }
  }
  if (!e || e.hp <= 0) {
    await wait(200);
    battleActionVariant = 'default';
    battleCameraActionLocked = false;
    return;
  }

  if (skill.bindTarget) {
    e.bound = true;
    log(`${e.type.name} は からみつかれて うごけなくなった！`);
  }
  if (skill.atkDebuffMult) {
    e.atkDebuffMult = skill.atkDebuffMult;
    e.atkDebuffTurns = skill.debuffTurns;
    log(`${e.type.name} の こうげきりょくが さがった！`);
  }
  if (skill.cleanseSelf) {
    getAllFighters().forEach(f => { f.atkDebuffTurns = 0; f.atkDebuffMult = 1; f.bound = false; });
    log('なかま全員の からだの へんかが もとにもどった！');
  }

  await wait(180);
  battleActionVariant = 'default';
  battleCameraActionLocked = false;
}

/**
 * 仲間になったボス専用のとくぎ。(2026/08/14 追加)
 * 「仲間になったボスのとくぎは、野生時にそのボスが使っている必殺技と同じ効果
 * (全体攻撃+専用のしかかりモーション+技名バナー)にしてほしい」との要望を受け、
 * 敵側の必殺技 performBossUltimate() と同じ構成(クローズアップでため→ワイドで
 * のしかかり→敵全員に順番にヒット)を、仲間側から敵全員に向けて再現する。
 * 属性バフ等の追加効果は持たせず、野生時の必殺技と同じ「シンプルな全体攻撃」のまま。
 * @param {object} fighter - 使い手(typeRef.bodySlamを持つ、仲間になったボス)
 */
async function executeBossUltimateSkill(fighter) {
  // 2026/08/16修正(仕様会議⑪続き): 食あたり判定はMP消費・ため演出より前(先頭)で行う。
  // ボス必殺技は「ため」の演出が特に長い(0.9秒+0.25秒+0.65秒)ため、演出をフルで
  // 見せた後に不発と言われると特にモヤっとする。先頭で判定して、失敗ならそもそも
  // ため演出に入らないようにする。
  const preUltImpairment = (typeof checkFreshnessImpairment === 'function') ? checkFreshnessImpairment(fighter) : null;
  if (preUltImpairment && (preUltImpairment.failed || preUltImpairment.missed)) {
    showAllyModel(fighter, true);
    log(`<span style="color:var(--dark);">${fighter.name}は ${preUltImpairment.reasonText}</span>`);
    await wait(500);
    return;
  }
  if (preUltImpairment && preUltImpairment.flavorText) {
    log(`<span style="color:#a08a3a;">${fighter.name}は ${preUltImpairment.flavorText}</span>`);
  }

  const moveName = (fighter.typeRef && fighter.typeRef.moveName) || `${fighter.name}の とくぎ`;
  const baseSkill = ELEMENT_SKILLS[fighter.element];
  const mpCost = (baseSkill && baseSkill.mpCost) || 12;
  fighter.mp = Math.max(0, (fighter.mp || 0) - mpCost);
  updateAllyHpList();

  const model = findModelFor(fighter);
  showAllyModel(fighter, true);

  setBattleCameraMode('action');
  battleCameraActionLocked = true;

  /* ---------- 1幕: 使い手へスナップカットして「ため」をしっかり見せる ---------- */
  snapCameraToSkillFocus(fighter);
  log(`<span style="color:var(--red);">${fighter.name}の 「${moveName}」！</span>`);
  showSkillBanner(moveName, fighter.element);
  triggerSkillBurst(fighter.element);
  spawnSkillChargeEffect(model, fighter.element);

  await wait(900);
  if (!battleState) { battleActionVariant = 'default'; battleCameraActionLocked = false; return; }

  /* ---------- 2幕: ワイドへ切り替えて全体攻撃を着弾させる ---------- */
  battleActionVariant = 'wide';
  battleCameraCurrentPos.copy(BATTLE_CAM_ACTION_POS_WIDE);
  battleCameraCurrentLook.copy(BATTLE_CAM_ACTION_LOOK_WIDE);
  await wait(250);
  if (!battleState) { battleActionVariant = 'default'; battleCameraActionLocked = false; return; }

  // 2026/08/14 追加: 野生時と同じ専用武器モーションを、仲間側からも再現する
  // 2026/08/16 追加: 'breath'(マロンライダー)は武器を振るう系ではないため、専用分岐にする
  const ultimateMotion = fighter.typeRef && fighter.typeRef.ultimateMotion;
  const bodyMotionType = ultimateMotion === 'breath' ? 'breath'
    : ultimateMotion ? ULTIMATE_WEAPON_CONFIGS[ultimateMotion].style : 'bodyslam';
  triggerAttackMotion(model, { x: 0, z: -1 }, bodyMotionType, { element: fighter.element });
  if (ultimateMotion === 'breath') {
    if (typeof spawnBreathBeamFX === 'function') spawnBreathBeamFX(model, fighter.element, { x: 0, z: -1 });
  } else if (ultimateMotion) {
    spawnUltimateWeaponFX(model, ultimateMotion, { x: 0, z: -1 });
  }
  battleActionVariant = 'wide'; // triggerAttackMotion内で'close'に戻されるため、ワイドに固定し直す

  // 2026/08/16 修正(たくあんたく報告の派生): ここも固定650msをやめて、実際のモーション尺・
  // ストライクタイミングから計算する(performBossUltimate側と同じ考え方)
  const allyUltTotalMs  = (typeof getAttackMotionDuration === 'function') ? getAttackMotionDuration(bodyMotionType, false) : 1800;
  const allyUltStrikeMs = (typeof getAttackMotionStrikeDelay === 'function') ? getAttackMotionStrikeDelay(bodyMotionType, false) : 650;
  await wait(allyUltStrikeMs);
  if (!battleState) { battleActionVariant = 'default'; battleCameraActionLocked = false; return; }

  const typeRef = fighter.typeRef || {};
  const targets = battleState.enemies.filter(en => en.hp > 0);
  let totalDmg = 0;
  for (const target of targets) {
    if (target.hp <= 0) continue; // 演出中に既に倒れていたら飛ばす
    let dmg = Math.max(1, Math.round(fighter.atk * (0.9 + Math.random() * 0.3)));
    if (fighter.atkDebuffTurns > 0) dmg = Math.round(dmg * fighter.atkDebuffMult);
    if (fighter.atkBuffTurns > 0) dmg = Math.round(dmg * fighter.atkBuffMult);
    if (typeof getFreshnessAtkMult === 'function') dmg = Math.round(dmg * getFreshnessAtkMult(fighter));

    // 2026/08/14 追加: 野生時と同じ必殺技効果(会心の一撃)を、仲間側からも再現する
    let isCrit = false;
    if (typeRef.ultimateEffect === 'crit' && Math.random() < (typeRef.critChance || 0.4)) {
      isCrit = true;
      dmg = Math.round(dmg * (typeRef.critMult || 1.7));
    }

    target.hp -= dmg;
    totalDmg += dmg;
    if (isCrit) log(`<span style="color:var(--red);">✦ 会心の一撃！ ${target.type.name}に 大ダメージ！</span>`);
    triggerHitReaction(enemyMeshFor(target), { big: true });
    spawnElementEffect(enemyMeshFor(target), fighter.element, { skill: true });
    showDamagePopup(dmg, true, false, 'enemy', isCrit);
    await wait(70); // 衝撃波が敵全員を順に飲み込んでいくように、ごく短い間を置く
  }

  // 味方になったボスの必殺技は「攻撃」役に統一する。
  // 野生時のデバフは敵側の脅威として残すが、味方側では攻撃とデバフを
  // 1つの技へ重ねない方針にする。

  updateHpBar();
  log(`てき ぜんいんに ごうけい ${totalDmg} の ダメージ！`);

  const defeatedTargets = targets.filter(t => t.hp <= 0);
  if (defeatedTargets.length > 0) {
    defeatedTargets.forEach(t => handleEnemyDefeated(t));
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
async function executeSingleAttack(fighter, element) {
  const e = currentEnemy();
  if (!e) return;

  // 2026/08/16修正(仕様会議⑪続き): 食あたり判定は演出が始まる前(先頭)で行う。
  // 以前はモーション・カメラ演出をフルで見せた後にダメージ計算の直前で判定していたため、
  // 「演出を見せられた後に実は不発でした」という体験になってしまっていた。
  const preImpairment = (typeof checkFreshnessImpairment === 'function') ? checkFreshnessImpairment(fighter) : null;
  if (preImpairment && (preImpairment.failed || preImpairment.missed)) {
    showAllyModel(fighter, true);
    log(`<span style="color:var(--dark);">${fighter.name}は ${preImpairment.reasonText}</span>`);
    await wait(500);
    return;
  }
  if (preImpairment && preImpairment.flavorText) {
    log(`<span style="color:#a08a3a;">${fighter.name}は ${preImpairment.flavorText}</span>`);
  }

  updateAllyHpList();
  const enemyElement = e.type.element;
  const affinity = element ? (ELEMENT_AFFINITY[element]?.[enemyElement] || 1.0) : 1.0;

  const model = findModelFor(fighter);
  const targetMesh = enemyMeshFor(e);
  showAllyModel(fighter, true);
  // 2026/07/30 修正: 属性攻撃(=各モンスター固有の「スキル」)は、画面全体が映る
  // wide/close/medium ではなく、そのモンスターだけを大きく映す単独クローズアップに統一。
  // 通常こうげき(elementなし)は今まで通りのカメラのまま変更しない。
  const SKILL_MOTION_MAP = { fire: 'spin', water: 'jump', nature: 'jump', dark: 'spin', light: 'spin' };

  setBattleCameraMode('action');
  if (element) {
    const moveName = (fighter.typeRef && fighter.typeRef.moveName) || `${ELEMENT_NAMES[element]}こうげき`;
    log(`${fighter.name}の 「${moveName}」！`);
    battleCameraActionLocked = true; // 演出シーケンス中は自動リセットを止める
    snapCameraToSkillFocus(fighter); // 一瞬でそのキャラだけにカメラを切り替える
    triggerSkillBurst(element);
  }
  await wait(350); // カメラが切り替わってから一拍おいて攻撃を始める(「間」を持たせる)
  if (!battleState) { battleActionVariant = 'default'; battleCameraActionLocked = false; return; }
  const motionType = element ? (SKILL_MOTION_MAP[element] || 'normal') : 'normal';
  triggerAttackMotion(model, { x: 0, z: -1 }, motionType, { element: element });
  await wait(200);
  if (!battleState) { battleActionVariant = 'default'; battleCameraActionLocked = false; return; }

  if (element) {
    // 着弾の瞬間だけ敵側のクローズアップにスナップカットして「当たった」感を出す(とくぎと統一)
    battleActionVariant = 'close';
    battleCameraCurrentPos.copy(BATTLE_CAM_ACTION_POS_CLOSE);
    battleCameraCurrentLook.copy(BATTLE_CAM_ACTION_LOOK_CLOSE);
  }

  let dmg = Math.max(1, Math.round(fighter.atk + Math.random() * 5));
  if (fighter.atkDebuffTurns > 0) dmg = Math.round(dmg * fighter.atkDebuffMult);
  if (fighter.atkBuffTurns > 0) dmg = Math.round(dmg * fighter.atkBuffMult); // 2026/08/14 追加: とくぎの全体こうげき力アップ
  if (typeof getFreshnessAtkMult === 'function') dmg = Math.round(dmg * getFreshnessAtkMult(fighter));
  // 属性こうげきには自属性ボーナス(STAB)がかかる。通常こうげきは常に等倍のまま
  dmg = Math.round(dmg * affinity * (element ? ELEMENT_ATK_STAB : 1));
  const normalCrit = !element && Math.random() < fighterCritChance(fighter);
  if (normalCrit) dmg = Math.round(dmg * 1.7);
  const elementCrit = !!element && Math.random() < fighterCritChance(fighter);
  if (elementCrit) dmg = Math.round(dmg * 1.7);

  if (affinity > 1.0) {
    log('<span style="color:var(--red);">こうかは ばつぐんだ！</span>');
  } else if (affinity < 1.0) {
    log('<span style="color:var(--gold);">こうかは いまひとつ のようだ…</span>');
  }

  e.hp -= dmg;
  triggerHitReaction(targetMesh, { big: affinity > 1.0 });
  if (element) spawnElementEffect(targetMesh, element); // 通常の属性攻撃は skill:false のまま
  showDamagePopup(dmg, affinity > 1.0, false, 'enemy', normalCrit || elementCrit);
  updateHpBar();

  if (e.hp <= 0) {
    handleEnemyDefeated(e);
    await wait(200);
    battleActionVariant = 'default';
    battleCameraActionLocked = false;
    return;
  }

  // ★5頭装備(王冠)の特殊能力: 通常攻撃時に15%の確率で2回攻撃
  // 属性こうげき(スキル)は対象外 — element が null の時(通常攻撃)のみ発動
  if (!element && fighter.equips && fighter.equips['頭'] && fighter.equips['頭'].rarity === 5
      && Math.random() < 0.15) {
    await wait(180);
    if (!battleState) { battleActionVariant = 'default'; battleCameraActionLocked = false; return; }
    log(`<span style="color:var(--gold);">✦ ${fighter.name}の 王冠が輝いた！ もう1回こうげき！</span>`);
    triggerAttackMotion(model, { x: 0, z: -1 }, 'normal', { element: null });
    await wait(200);
    if (!battleState) { battleActionVariant = 'default'; battleCameraActionLocked = false; return; }
    e.hp -= dmg;
    triggerHitReaction(targetMesh, {});
    showDamagePopup(dmg, false, false, 'enemy');
    updateHpBar();
    if (e.hp <= 0) {
      handleEnemyDefeated(e);
      await wait(200);
      battleActionVariant = 'default';
      battleCameraActionLocked = false;
      return;
    }
  }

  await wait(180);
  battleActionVariant = 'default';
  battleCameraActionLocked = false;
}

/** ステージクリア共通処理 (次ステージ解放 + オートセーブ)。撃破・捕獲どちらからも呼ばれる */
function unlockNextStageAndSave() {
  if (typeof playBgm === 'function') playBgm(BGM_PATHS.stageClear, false);
  const nextStage = STAGES.find(st => st.no === currentStageNo + 1);
  if (nextStage && !nextStage.unlocked) {
    nextStage.unlocked = true;
    // 2026/08/02 追加: ダイヤは「1ステージにつき1個、初回クリア時のみ」入手できる方式に変更。
    // このif内は「そのステージを初めてクリアした瞬間」にしか通らないため、ここで付与すれば
    // 周回プレイでダイヤを無限に稼げてしまう問題を避けられる
    if (typeof diamonds !== 'undefined') {
      diamonds += 1;
      if (typeof updateCurrencyUI === 'function') updateCurrencyUI();
      showToast('はじめてクリア！ ダイヤ+1');
    }
    // 2026/08/06 追加: 初回クリアで「証」も1個手に入る(EXステージ解放の交換用)
    if (typeof stageProofs !== 'undefined') {
      stageProofs += 1;
      if (typeof updateInventoryUI === 'function') updateInventoryUI();
    }
    // 2026/08/13 追加: このクリアで新しく解放された建物があれば、島に戻る前に知らせる。
    // 各ショップは「nextStage.no」がそれぞれの解放しきい値(unlockStage+1)と一致した瞬間だけ解放される。
    setTimeout(() => {
      if (nextStage.no === 2 && typeof isItemShopUnlocked === 'function' && isItemShopUnlocked()) {
        showToast('どうぐやが 解放されました！');
        if (typeof refreshItemShopLockVisual === 'function') refreshItemShopLockVisual();
      }
      if (typeof DIAMOND_SHOP_UNLOCK_STAGE !== 'undefined' && nextStage.no === DIAMOND_SHOP_UNLOCK_STAGE + 1) {
        showToast('ダイヤショップが 解放されました！');
        if (typeof refreshDiamondShopLockVisual === 'function') refreshDiamondShopLockVisual();
      }
      if (typeof FUSION_SHOP_UNLOCK_STAGE !== 'undefined' && nextStage.no === FUSION_SHOP_UNLOCK_STAGE + 1) {
        showToast('食材合成屋が 解放されました！');
        if (typeof refreshFusionShopLockVisual === 'function') refreshFusionShopLockVisual();
      }
    }, 1400); // 「はじめてクリア！ ダイヤ+1」のトーストと重ならないよう少し遅らせる
  }
  if (typeof saveGame === 'function') saveGame(false);
}

/**
 * 敵を1体、戦闘から取り除く共通処理 (倒された/捕獲された 両方から呼ばれる)。
 * まだ他の敵が生きていれば戦闘継続(false)、全滅していれば戦闘終了(true)を返す。
 * 2026/07/25 追加: 複数体バトル対応
 */
function removeEnemyFromBattle(e) {
  e.alive = false;
  if (e.mesh) { try { scene.remove(e.mesh); disposeModel(e.mesh); } catch (err) { /* noop */ } }

  const idx = battleState.enemies.indexOf(e);
  if (idx !== -1) {
    // 2026/08/06 追加: ロック中の敵が倒れたら、ロック状態を解除する(以後は別の敵を自由に狙えるように)
    if (idx === battleState.targetIdx) battleState.isLockedOn = false;
    battleState.enemies.splice(idx, 1);
    const m = enemyBattleModels[idx];
    if (m) { battleScene.remove(m); disposeModel(m); }
    enemyBattleModels.splice(idx, 1);
  }
  if (battleState.targetIdx >= battleState.enemies.length) {
    battleState.targetIdx = Math.max(0, battleState.enemies.length - 1);
  }

  if (battleState.enemies.length > 0) {
    updateHpBar();
    return false;
  }
  return true;
}

/**
 * ボスを倒した/つかまえた直後の共通シーケンス。
 * 会話があれば先に見せてから、宝箱・ステージクリア処理に進む。
 * (2026/07/26 追加)
 */
function runBossVictorySequence(captured) {
  const lines = (typeof getBossVictoryLines === 'function') ? getBossVictoryLines(currentStageNo) : null;

  const proceed = () => {
    // ステージ12「不気味な森」の決着で、タケオが正式な仲間になる。
    // 魚渡しは好感度イベントとして残し、加入条件は本編クリアに一本化する。
    if (currentStageNo === 12 && typeof recruitTakeoPermanently === 'function'
        && !(typeof takeoRecruited !== 'undefined' && takeoRecruited)) {
      takeoRecruited = true;
      recruitTakeoPermanently();
      if (typeof saveGame === 'function') saveGame(false);
    }
    // ステージ13の決着後、共に戦ったスイートポテトを正式な仲間にする。
    if (currentStageNo === 13 && typeof recruitSweetPotatoPermanently === 'function'
        && !(typeof party !== 'undefined' && party.some(f => f.isSweetPotatoAlly))) {
      recruitSweetPotatoPermanently();
      if (typeof storyFlags !== 'undefined') storyFlags.sweetPotatoJoined = true;
      if (typeof saveGame === 'function') saveGame(false);
    }
    // ステージ5(修行の場)クリア時は、修行の成果として追加の経験値ボーナスを与える (2026/07/28 追加)
    if (currentStageNo === 5 && typeof gainExp === 'function' && typeof getPlayerFighters === 'function') {
      const TRAINING_BONUS_EXP = 200;
      getPlayerFighters().forEach(f => { if (f.hp > 0) gainExp(f, TRAINING_BONUS_EXP); });
      log(`しゅぎょうの せいかで、けいけんち+${TRAINING_BONUS_EXP}を みんなが えた！`);
      showToast('しゅぎょうの せいかで、ぐっと つよくなった気がする！');
    }
    let chestSpawned = false;
    if (typeof spawnChest === 'function' && currentMapMode === 'bossArena') {
      // 2026/07/27 修正: 以前は (0, -3.8) 固定で、戦闘開始位置(プレイヤーの目の前)に
      // かなり近く、出現と同時に「あけますか？」が出てすぐ開いてしまっていた。
      // ボスがいた場所(0, -6)のさらに奥に出すことで、歩いて取りに行く距離を確保する。
      spawnChest(0, -8, true);
      chestSpawned = true;
      showToast(captured
        ? 'ボスをつかまえた！ 金の宝箱が出現した！ 取ってから しまにもどろう'
        : 'ボスを倒した！ 金の宝箱が出現した！ 取ってから しまにもどろう');
    }
    // まず戦闘画面を閉じてボスの間を歩けるようにする (これをしないと宝箱を取りに行けない)
    setTimeout(() => showPostBattlePopups(endBattle), 900);
    // 金の宝箱があるときは、開けるまで長めに猶予をとる(取り忘れ防止)。
    scheduleBossReturn(chestSpawned ? 15000 : 1800);
    log('ステージクリア！');
    unlockNextStageAndSave();
  };

  if (lines && typeof showDialogueOnce === 'function') {
    setTimeout(() => {
      if (typeof triggerStoryBattleCutscene === 'function') triggerStoryBattleCutscene(currentStageNo, 'victory');
      showDialogueOnce(`seenBossVictory_stage${currentStageNo}`, lines, proceed);
    }, 500);
  } else {
    proceed();
  }
}

/** 敵を倒したときの共通処理 (経験値・コイン獲得・ステージクリア判定) */
function handleEnemyDefeated(e) {
  log(`${e.type.name} をたおした！`);

  // 勝利パーティクル
  spawnVictoryParticles();

  // 経験値とコイン獲得
  const gainedExp = Math.round(e.type.baseHp * 0.5);
  let gainedCoins = Math.round(e.type.baseHp * 0.3) + 2;
  if (typeof window.foodPoisonRewardMult === 'number') gainedCoins = Math.round(gainedCoins * window.foodPoisonRewardMult);
  log(`なかま全員が ${gainedExp} のけいけんちをえた！`);
  log(`コイン+${gainedCoins} を手に入れた！`);
  coins += gainedCoins;
  updateCurrencyUI();

  // 全味方に経験値を分配
  getAllFighters().forEach(f => {
    if (f.hp > 0) gainExp(f, gainedExp);
  });

  const allDefeated = removeEnemyFromBattle(e);
  if (!allDefeated) return; // まだ他の敵が残っている→そのまま戦闘継続
  if (typeof SFX !== 'undefined') SFX.victory();

  if (e.isExBoss) {
    runExBossVictorySequence(false, e.exIdx);
  } else if (e.isBoss) {
    runBossVictorySequence(false);
  } else {
    setTimeout(() => showPostBattlePopups(endBattle), 900);
  }
}

/** 捕獲処理 (プレイヤーの自分のターンにのみ選択可能) */
async function executeCapture() {
  const e = currentEnemy();
  if (!e) return;
  if (e.type && e.type.uncatchable) return; // 精霊の幻などはそもそもつかまえられない(2026/07/28 追加)

  // つかまえる回数を消費 (成功・失敗にかかわらず1回分減る。2026/07/28 追加)
  captureUsesLeft = Math.max(0, captureUsesLeft - 1);
  updateCommandUI();

  const hpPct    = Math.max(0, e.hp / e.maxHp);
  const baseChance = 0.15 + (1 - hpPct) * 0.65;
  let chance = Math.min(0.95, baseChance * e.type.catchMod);
  // ボスは通常のモンスターよりずっとつかまえにくい (2026/07/25 修正:
  // 以前はボスを一切つかまえられず、必ず「たおす」しかできなかったバグを修正)
  if (e.isBoss) chance = Math.min(0.5, chance * BOSS_CATCH_PENALTY);
  log(`ボールをなげた！ (成功率 約${Math.round(chance * 100)}%)`);
  if (typeof SFX !== 'undefined') SFX.captureThrow();

  const flash = document.getElementById('catch-flash');
  flash.style.opacity = '0.6';
  await wait(150);
  flash.style.opacity = '0';
  await wait(350);
  if (!battleState) return;

  if (Math.random() < chance) {
    log(`やった！ ${e.type.name} をつかまえた！`);
    if (typeof SFX !== 'undefined') SFX.captureSuccess();

    // 2026/08/02 追加: フィールドで「値引きシール」がついていた個体は、
    // 捕獲成功時にレアリティが星5(最高)で確定する(通常の抽選を使わない)
    // 2026/08/15 修正(仕様会議⑥): 通常時のレアリティは敵の強さと無関係な
    // rollRarity()ではなく、敵の種類/ボスかどうかで決まるrollMonsterCaptureRarity()に変更
    const rolledRarity = e.isDiscountSticker
      ? rollRarityWithFloor(5)
      : rollMonsterCaptureRarity(e.type);
    if (e.isDiscountSticker) {
      log(`値引きシールの個体だった……！ まさかの掘り出し物、星5確定だ！`);
    }
    // 2026/08/12 追加: 通常は野生時のステータス(e.type.baseHp)がそのまま仲間HPの
    // 基準になるが、ステージ11ボス「おにぎりロード」のように野生HPが極端に高い
    // 個体は、仲間にした時だけ専用の控えめな基準値(captureBaseHp)を使う。
    const captureBaseHp = (typeof e.type.captureBaseHp === 'number') ? e.type.captureBaseHp : e.type.baseHp;
    const captured = {
      name:    e.type.name,
      color:   e.type.color,
      hp:      Math.round(captureBaseHp * 0.8),
      maxHp:   captureBaseHp,
      atk:     Math.round(4 + captureBaseHp / 10),
      typeRef: e.type,
      element: e.type.element,
      level:   calcCaptureLevel(rolledRarity, e.isBoss, currentStageNo),
      exp:     0,
      rarity:  rolledRarity,
      // MP (2026/07/27 追加: とくぎ使用に必要)
      mp:      (typeof SKILL_MP_MAX !== 'undefined') ? SKILL_MP_MAX : 30,
      maxMp:   (typeof SKILL_MP_MAX !== 'undefined') ? SKILL_MP_MAX : 30,
    };
    // 鮮度 (2026/08/01 追加: 捕獲した瞬間から劣化がはじまる)
    if (typeof initFreshness === 'function') initFreshness(captured);

    // パーティに空きがあればそのまま加入、満員ならボックスへ预ける
    if (party.length < MAX_PARTY) {
      party.push(captured);
      addFieldFollower(e.type);
      updatePartyPanel();
      showToast(`${e.type.name} が なかまになった！`);
    } else {
      box.push(captured);
      updatePartyPanel();
      showToast(`${e.type.name} が なかまになった！(パーティがいっぱいなので ボックスへ)`);
    }

    const knowledgeLine = getMonsterKnowledgeLine(e.type.name, 'capture');
    if (knowledgeLine) {
      setTimeout(() => showToast(knowledgeLine), 850);
    }

    // 2026/08/04 追加: 図鑑登録(17シート No.6)。種族として初めての捕獲なら「新登録」画面を出す
    if (typeof markMonsterCaught === 'function') {
      const isFirstCatch = markMonsterCaught(e.type.name);
      if (isFirstCatch) {
        // 2026/08/06 修正: 即ポップアップせず、いったんキューに溜めておく。
        // 戦闘終了後、レベルアップ演出より先に1つずつ出す (showPostBattlePopups 参照)。
        if (typeof pendingDexNewRegistrations !== 'undefined') pendingDexNewRegistrations.push(e.type);
      }
    }

    // 捕獲成功時も経験値とコイン獲得
    const gainedExp = Math.round(e.type.baseHp * 0.5);
    let gainedCoins = Math.round(e.type.baseHp * 0.3) + 2;
  if (typeof window.foodPoisonRewardMult === 'number') gainedCoins = Math.round(gainedCoins * window.foodPoisonRewardMult);
    log(`なかま全員が ${gainedExp} のけいけんちをえた！`);
    log(`コイン+${gainedCoins} を手に入れた！`);
    coins += gainedCoins;
    updateCurrencyUI();
    
    getAllFighters().forEach(f => {
      if (f.hp > 0) gainExp(f, gainedExp);
    });

    if (typeof saveGame === 'function') saveGame(false);

    const allDefeated = removeEnemyFromBattle(e);
    if (!allDefeated) { await wait(200); return; } // まだ他の敵が残っている→戦闘継続
    if (typeof SFX !== 'undefined') SFX.victory();

    if (e.isExBoss) {
      runExBossVictorySequence(true, e.exIdx);
    } else if (e.isBoss) {
      // ボスを捕獲した場合も「たおした」場合と同様にステージクリア扱いにする
      runBossVictorySequence(true);
    } else {
      setTimeout(() => showPostBattlePopups(endBattle), 900);
    }
  } else {
    log(`あ！ボールから ${e.type.name} が でてしまった…`);
    if (typeof SFX !== 'undefined') SFX.captureFail();
    await wait(300);

    // ダイヤショップ枠2「もういっかい!」(捕獲保険。2026/08/02 追加): 所持していれば、
    // 捕獲失敗の直後に確認したうえで、ダイヤ1個分の在庫を消費してその場で成功に変えられる
    if (typeof consumables !== 'undefined' && consumables.catchInsurance > 0 && battleState) {
      const useInsurance = await confirmDiamondPrompt(
        'もういっかい！を つかいますか？',
        `捕獲を成功あつかいにできます (のこり${consumables.catchInsurance}こ)`
      );
      if (useInsurance && battleState) {
        consumables.catchInsurance--;
        log('「もういっかい！」を つかった！もう一度 なげなおす…');
        captureUsesLeft = Math.min(
          (typeof MAX_CAPTURE_USES !== 'undefined' ? MAX_CAPTURE_USES : captureUsesLeft + 1),
          captureUsesLeft + 1
        ); // 保険を使った分は「つかまえる」の残り回数を消費しなかったことにする
        updateCommandUI();
        await executeCapture();
      }
    }
  }
}

/* ---------------------------------------------------------
   アイテム (きずぐすり) — シンプルな回復アイテム。
   2026/08/10 追加: 所持数はセーブデータに永続化される(save.js参照)。
--------------------------------------------------------- */
let consumables = { potion: 3, revive: 1, catchInsurance: 0, mpPotion: 2 };
const POTION_HEAL      = 40;
const REVIVE_HEAL_PCT  = 0.5; // ふっかつのくすりで戻るHPの割合(最大HPの50%)
// 2026/08/14 追加: 「みんなMP回復もほしい」との要望を受けたMP回復アイテム。
// きずぐすり(HP)と対になる存在として、対象1体のMPを最大まで全回復する
const MP_POTION_RESTORE = 'full'; // 数値ではなく「全回復」扱い(下のperformMpPotionHealで対象.maxMpまで戻す)

function renderItemPanel() {
  const canUsePotion   = consumables.potion > 0 && !!battleState;
  const hasFainted     = !!battleState && getAllFighters().some(f => f.hp <= 0);
  const canUseRevive   = consumables.revive > 0 && !!battleState && hasFainted;
  // 2026/08/14 追加: 「みんなMP回復もほしい」との要望を受けたMPのくすり。
  // 対象がMP満タンの時は無意味なので、MPが減っている味方が1人でもいる時だけ使える
  const hasMpToRestore = !!battleState && getAllFighters().some(f => f.hp > 0 && (f.mp || 0) < (f.maxMp || 0));
  const canUseMpPotion = consumables.mpPotion > 0 && !!battleState && hasMpToRestore;
  document.getElementById('item-panel-title').textContent = 'アイテム';
  itemPanelList.innerHTML = `
    <div class="item-row">
      <span>きずぐすり (のこり${consumables.potion}) HP+${POTION_HEAL}</span>
      <button class="btn" id="btn-use-potion" ${canUsePotion ? '' : 'disabled'}>つかう</button>
    </div>
    <div class="item-row">
      <span>ふっかつのくすり (のこり${consumables.revive}) HP${Math.round(REVIVE_HEAL_PCT * 100)}%で復活</span>
      <button class="btn" id="btn-use-revive" ${canUseRevive ? '' : 'disabled'}>つかう</button>
    </div>
    <div class="item-row">
      <span>MPのくすり (のこり${consumables.mpPotion}) MP全回復</span>
      <button class="btn" id="btn-use-mp-potion" ${canUseMpPotion ? '' : 'disabled'}>つかう</button>
    </div>`;
  const useBtn = document.getElementById('btn-use-potion');
  if (useBtn) useBtn.addEventListener('click', () => openItemTargetSelect('potion'));
  const reviveBtn = document.getElementById('btn-use-revive');
  if (reviveBtn) reviveBtn.addEventListener('click', () => openItemTargetSelect('revive'));
  const mpBtn = document.getElementById('btn-use-mp-potion');
  if (mpBtn) mpBtn.addEventListener('click', () => openItemTargetSelect('mpPotion'));
}

/**
 * アイテムを使う相手(味方)を選ばせる画面に切り替える。
 * (2026/08/03 追加: これまでは「いちばんHPが減っている味方」「倒れている先頭の1人」に
 *  自動選択されていたが、プレイヤーが任意の味方を指定できるようにした)
 * きずぐすり(potion)は生きている味方、ふっかつのくすり(revive)は倒れている味方、
 * MPのくすり(mpPotion)は生きている味方が候補になる。(2026/08/14 追加)
 */
function openItemTargetSelect(kind) {
  if (!battleState || !activeFighter) return;
  const candidates = getAllFighters().filter(f => kind === 'revive' ? f.hp <= 0 : f.hp > 0);
  if (candidates.length === 0) return;

  document.getElementById('item-panel-title').textContent =
    kind === 'revive' ? 'だれを ふっかつさせる？' : 'だれに つかう？';

  itemPanelList.innerHTML = candidates.map((f, i) => {
    const pct = Math.max(0, Math.round((f.hp / f.maxHp) * 100));
    const statLine = kind === 'mpPotion'
      ? `MP ${Math.floor(f.mp || 0)}/${f.maxMp || 0}`
      : `HP ${Math.max(0, Math.ceil(f.hp))}/${f.maxHp} (${pct}%)`;
    return `
      <div class="item-row item-target-row">
        <img class="item-target-icon" src="${getFighterIconUrl(f)}" alt="${escapeHtml(f.name)}">
        <span class="item-target-name">${escapeHtml(f.name)}<br><span class="item-target-hp">${statLine}</span></span>
        <button class="btn" data-idx="${i}">えらぶ</button>
      </div>`;
  }).join('') + `<button class="btn" id="btn-item-target-back">もどる</button>`;

  itemPanelList.querySelectorAll('button[data-idx]').forEach(btn => {
    btn.addEventListener('click', () => confirmItemTarget(kind, candidates[Number(btn.dataset.idx)]));
  });
  const backBtn = document.getElementById('btn-item-target-back');
  if (backBtn) backBtn.addEventListener('click', renderItemPanel);
}

/** 対象の味方が決まったら、実際にアイテムを消費して行動をキューに入れる */
function confirmItemTarget(kind, target) {
  if (!target || !battleState || !activeFighter) return;
  itemPanel.style.display = 'none';
  if (typeof skillPanel !== 'undefined' && skillPanel) skillPanel.style.display = 'none';
  if (kind === 'potion') {
    if (consumables.potion <= 0) return;
    consumables.potion--;
    queueAction(activeFighter, () => performPotionHeal(target));
  } else if (kind === 'mpPotion') {
    if (consumables.mpPotion <= 0) return;
    consumables.mpPotion--;
    queueAction(activeFighter, () => performMpPotionHeal(target));
  } else {
    if (consumables.revive <= 0) return;
    consumables.revive--;
    queueAction(activeFighter, () => performReviveHeal(target));
  }
}

/** きずぐすりの効果を実行する (対象は openItemTargetSelect で選ばれた味方) */
async function performPotionHeal(target) {
  // 念のためのフォールバック: 対象が渡されなかった/既に戦闘不能になっていた場合は自動選択する
  if (!target || target.hp <= 0) {
    const alive = getAllFighters().filter(f => f.hp > 0);
    if (alive.length === 0) return;
    target = alive.reduce((a, b) => (a.hp / a.maxHp <= b.hp / b.maxHp ? a : b));
  }
  target.hp = Math.min(target.maxHp, target.hp + POTION_HEAL);

  showAllyModel(target, true);
  setBattleCameraMode('action');
  const potionMesh = (typeof findModelFor === 'function') ? findModelFor(target) : null;
  if (potionMesh && typeof spawnHealEffect === 'function') spawnHealEffect(potionMesh);
  showDamagePopup(POTION_HEAL, false, true, 'ally');
  updateAllyHpList();

  await wait(500);
}

/** ふっかつのくすりの効果を実行する (対象は openItemTargetSelect で選ばれた味方) */
async function performReviveHeal(target) {
  // 念のためのフォールバック: 対象が渡されなかった/既に他の手段で復活していた場合は自動選択する
  if (!target || target.hp > 0) {
    target = getAllFighters().find(f => f.hp <= 0);
  }
  if (!target) return;

  target.hp = Math.max(1, Math.round(target.maxHp * REVIVE_HEAL_PCT));

  showAllyModel(target, true);
  setBattleCameraMode('action');
  const reviveMesh = (typeof findModelFor === 'function') ? findModelFor(target) : null;
  if (reviveMesh && typeof spawnReviveEffect === 'function') spawnReviveEffect(reviveMesh);
  showDamagePopup(target.hp, false, true, 'ally');
  updateAllyHpList();

  if (typeof SFX !== 'undefined') SFX.levelUp(); // 復活の華やかさを既存のレベルアップ音で代用
  await wait(600);
}

/**
 * MPのくすりの効果を実行する (対象は openItemTargetSelect で選ばれた味方)。(2026/08/14 追加)
 * きずぐすり(HP)と対になるアイテム。数値でHP同様のポップアップを出すと紛らわしいので、
 * ログとエフェクトだけで「MPが全回復した」ことを伝える。
 */
async function performMpPotionHeal(target) {
  // 念のためのフォールバック: 対象が渡されなかった/既に戦闘不能になっていた場合は自動選択する
  if (!target || target.hp <= 0) {
    const alive = getAllFighters().filter(f => f.hp > 0);
    if (alive.length === 0) return;
    target = alive.reduce((a, b) => (a.mp / a.maxMp <= b.mp / b.maxMp ? a : b));
  }
  target.mp = target.maxMp || 0;

  showAllyModel(target, true);
  setBattleCameraMode('action');
  const mpMesh = (typeof findModelFor === 'function') ? findModelFor(target) : null;
  if (mpMesh && typeof spawnHealEffect === 'function') spawnHealEffect(mpMesh, { color: 0x5a8cff });
  log(`<span style="color:var(--blue);">${target.name}の MPが 全回復した！</span>`);
  updateAllyHpList();

  await wait(500);
}

btnItem.addEventListener('click', () => {
  if (!battleState || btnItem.disabled || !activeFighter) return;
  if (typeof advanceBattleTutorialStep === 'function') {
    advanceBattleTutorialStep('#btn-item');
  }
  const showing = itemPanel.style.display === 'block';
  if (showing) {
    itemPanel.style.display = 'none';
  if (typeof skillPanel !== 'undefined' && skillPanel) skillPanel.style.display = 'none';
  } else {
    if (typeof skillPanel !== 'undefined' && skillPanel) skillPanel.style.display = 'none'; // とくぎパネルが開いていたら閉じておく
    renderItemPanel();
    itemPanel.style.display = 'block';
  }
});

btnItemClose.addEventListener('click', () => {
  itemPanel.style.display = 'none';
  if (typeof skillPanel !== 'undefined' && skillPanel) skillPanel.style.display = 'none';
});

/* ---------------------------------------------------------
   にげる コマンド
--------------------------------------------------------- */
btnRun.addEventListener('click', async () => {
  if (!battleState || btnRun.disabled || !activeFighter) return;
  // 2026/08/18 追加: 初めて「にげる」を押した時に一言だけ教える(「もどる」も合わせて説明)
  if (typeof storyFlags !== 'undefined' && !storyFlags.seenTakeoAdviceRun
      && typeof STORY !== 'undefined' && STORY.takeoAdviceRunToast) {
    storyFlags.seenTakeoAdviceRun = true;
    if (typeof saveGame === 'function') saveGame(false);
    showToast(STORY.takeoAdviceRunToast);
  }
  setActionButtons(false);

  const e = currentEnemy();
  if (!e) { nextActor(); return; }

  // ボスからは絶対に逃げられない
  if (e.isBoss) {
    log('ボスからは にげられない！');
    await wait(1000);
    if (!battleState) return;
    nextActor();
    return;
  }

  // にげるはパーティ全体の決断として扱う。まだ選んでいない仲間の選択はスキップし、
  // すでに選ばれていた仲間の行動もキャンセルして、1回のロールで全員の運命を決める。
  // (2026/07/27 修正: 以前は選んだ本人だけの判定になっていて、失敗しても他の
  //  仲間はそのまま行動を選び続けられ、「一人だけ勝手ににげようとした」ように
  //  見えてしまっていた)
  turnQueue      = [];
  pendingActions = [];
  queuedFighters = [];
  activeFighter  = null;

  // 逃走成功確率の計算。敵の強さ(HP/攻撃力/逃走耐性)を反映し、
  // 弱い敵は逃げやすく、強い敵はほぼ逃げられないようにする。
  const partyLevels = getAllFighters().map(f => f.level || 1);
  const maxPartyLevel = Math.max(...partyLevels);
  const enemyLevel = Math.max(1, Math.round(e.maxHp / 6 + e.type.atk / 2));
  const resistance = Math.min(0.95, e.type.fleeResistance ?? 0.35);
  let runChance = 0.82 - resistance * 0.78 + (maxPartyLevel - enemyLevel) * 0.018;
  runChance = Math.max(0.04, Math.min(0.88, runChance));

  log(`パーティ全員で にげだそうと している… (成功率: 約${Math.round(runChance * 100)}%)`);
  await wait(800);
  if (!battleState) return;

  if (Math.random() < runChance) {
    log('うまく にげきれた！');
    const fledEnemy = e;
    setTimeout(() => {
      // その場にいる敵からすぐ再エンカウントしないよう、引き離してから戦闘を終える
      if (typeof pushEnemyAway === 'function') pushEnemyAway(fledEnemy);
      endBattle();
    }, 800);
  } else {
    log('にげられなかった！ このラウンドは なにもできない…');
    await wait(1000);
    if (!battleState) return;
    // 逃走失敗: パーティの行動はすべて無駄になり、敵だけがこのラウンド行動する
    // (pendingActionsは既に空にしてあるので、resolveRound()は敵の行動だけを実行する)
    await resolveRound();
  }
});
