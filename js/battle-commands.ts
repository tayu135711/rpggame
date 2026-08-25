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
function fighterCritChance(fighter: any): number {
  return (fighter && fighter.critBuffTurns > 0) ? Math.min(0.9, fighter.critBuffPct || 0) : 0;
}
if (btnNormalAtk) {
  btnNormalAtk.addEventListener('click', () => {
    if (!battleState || btnNormalAtk.disabled || !activeFighter) return;
    if (typeof (window as any).advanceBattleTutorialStep === 'function') {
      (window as any).advanceBattleTutorialStep('#btn-normal-atk');
    }
    const fighter = activeFighter;
    queueAction(fighter, () => executeSingleAttack(fighter, null));
  });
}

// 総攻撃: 自分 + まだ行動していない仲間全員をまとめて1回の行動として行動キューに積む
if (btnAllOut) {
  btnAllOut.addEventListener('click', () => {
    if (!battleState || btnAllOut.disabled || !activeFighter) return;
    // 2026/08/18 追加: 初めて「総攻撃」を押した時に一言だけ教える
    if (typeof (window as any).storyFlags !== 'undefined' && !(window as any).storyFlags.seenTakeoAdviceAllOut
        && typeof (window as any).STORY !== 'undefined' && (window as any).STORY.takeoAdviceAllOutToast) {
      (window as any).storyFlags.seenTakeoAdviceAllOut = true;
      if (typeof (window as any).saveGame === 'function') (window as any).saveGame(false);
      if (typeof (window as any).showToast === 'function') (window as any).showToast((window as any).STORY.takeoAdviceAllOutToast);
    }
    const fightersToAct = [activeFighter, ...turnQueue];
    turnQueue = [];
    setActionButtons(false);
    const getSpd = (typeof (window as any).getSpeed === 'function') ? (window as any).getSpeed : ((f: any) => f.spd || 10);
    pendingActions.push({
      fighter: fightersToAct[0],
      speed: Math.max(...fightersToAct.map(f => getSpd(f))),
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
 */
async function executeAllOutAttack(fighters: any[]): Promise<void> {
  if (!battleState || !battleState.enemies || battleState.enemies.length === 0) return;
  updateAllyHpList();

  if (typeof (window as any).highlightAllyModelsForAllOut === 'function') {
    (window as any).highlightAllyModelsForAllOut(fighters);
  }
  if (typeof (window as any).setBattleCameraMode === 'function') (window as any).setBattleCameraMode('action');
  (window as any).battleActionVariant = 'wide';
  (window as any).battleCameraActionLocked = true; // ワイド画面に固定する演出中は自動リセットを止める
  log('パーティ ぜんいんの こうげき！');
  await wait(350); // カメラが切り替わってから一拍おいて攻撃を始める
  if (!battleState) { (window as any).battleActionVariant = 'default'; (window as any).battleCameraActionLocked = false; return; }

  let totalDmg = 0;
  const perFighterLines: string[] = [];

  let enemyRotation = 0;
  if (!battleState.isLockedOn) {
    const lockedOnEnemy = (typeof (window as any).currentEnemy === 'function') ? (window as any).currentEnemy() : null;
    if (lockedOnEnemy) {
      const initialAlive = battleState.enemies.filter((en: any) => en.hp > 0);
      const lockedIdx = initialAlive.indexOf(lockedOnEnemy);
      if (lockedIdx >= 0) enemyRotation = lockedIdx;
    }
  }

  for (const f of fighters) {
    const aliveEnemies = battleState.enemies.filter((en: any) => en.hp > 0);
    if (aliveEnemies.length === 0) break; // 敵が全滅していたら残りのキャラは攻撃しない

    let target: any;
    if (battleState.isLockedOn) {
      const lockedNow = (typeof (window as any).currentEnemy === 'function') ? (window as any).currentEnemy() : null;
      target = (lockedNow && lockedNow.hp > 0) ? lockedNow : aliveEnemies[enemyRotation % aliveEnemies.length];
    } else {
      target = aliveEnemies[enemyRotation % aliveEnemies.length];
    }
    enemyRotation++;

    // 2026/08/16修正(仕様会議⑪続き): 食あたり判定はモーションを見せる前に行う
    const impairment = (typeof (window as any).checkFreshnessImpairment === 'function') ? (window as any).checkFreshnessImpairment(f) : null;
    if (impairment && (impairment.failed || impairment.missed)) {
      perFighterLines.push(`${f.name}: ${impairment.reasonText}`);
      await wait(120);
      continue;
    }

    const model = findModelFor(f);
    if (model && typeof (window as any).triggerAttackMotion === 'function') {
      (window as any).triggerAttackMotion(model, { x: 0, z: -1 }, 'normal', {});
    }
    (window as any).battleActionVariant = 'wide';
    await wait(160);
    if (!battleState) { (window as any).battleActionVariant = 'default'; (window as any).battleCameraActionLocked = false; return; }

    let dmg = Math.max(1, Math.round(f.atk + Math.random() * 5));
    if (f.atkDebuffTurns > 0) dmg = Math.round(dmg * f.atkDebuffMult);
    if (f.atkBuffTurns > 0) dmg = Math.round(dmg * f.atkBuffMult);
    if (typeof (window as any).getFreshnessAtkMult === 'function') dmg = Math.round(dmg * (window as any).getFreshnessAtkMult(f));
    const allOutCrit = Math.random() < fighterCritChance(f);
    if (allOutCrit) dmg = Math.round(dmg * 1.7);

    target.hp -= dmg;
    totalDmg += dmg;
    perFighterLines.push(impairment && impairment.flavorText ? `${f.name} ${dmg}(${impairment.flavorText}）` : `${f.name} ${dmg}`);

    const tMesh = (typeof (window as any).enemyMeshFor === 'function') ? (window as any).enemyMeshFor(target) : target.mesh;
    if (typeof (window as any).triggerHitReaction === 'function') (window as any).triggerHitReaction(tMesh, { big: false });
    if (typeof (window as any).showDamagePopup === 'function') (window as any).showDamagePopup(dmg, false, false, 'enemy', allOutCrit);
    updateHpBar();

    if (target.hp <= 0) {
      handleEnemyDefeated(target);
      if (!battleState || battleState.enemies.length === 0) break;
    }
  }

  log(perFighterLines.join('　/　'));
  log(`<b>ごうけいダメージ: ${totalDmg}</b>`);

  if (!battleState || battleState.enemies.length === 0) {
    await wait(200);
    (window as any).battleActionVariant = 'default';
    (window as any).battleCameraActionLocked = false;
    return;
  }

  await wait(180);
  (window as any).battleActionVariant = 'default';
  (window as any).battleCameraActionLocked = false;
}

if (btnCapture) {
  btnCapture.addEventListener('click', () => {
    if (!battleState || btnCapture.disabled || !activeFighter || !activeFighter.isTrainer) return;
    // 2026/08/18 追加: 初めて「つかまえる」を押した時に一言だけ教える
    if (typeof (window as any).storyFlags !== 'undefined' && !(window as any).storyFlags.seenTakeoAdviceCapture
        && typeof (window as any).STORY !== 'undefined' && (window as any).STORY.takeoAdviceCaptureToast) {
      (window as any).storyFlags.seenTakeoAdviceCapture = true;
      if (typeof (window as any).saveGame === 'function') (window as any).saveGame(false);
      if (typeof (window as any).showToast === 'function') (window as any).showToast((window as any).STORY.takeoAdviceCaptureToast);
    }
    queueAction(activeFighter, () => executeCapture());
  });
}

if (btnDefend) {
  btnDefend.addEventListener('click', () => {
    if (!battleState || btnDefend.disabled || !activeFighter) return;
    if (typeof (window as any).advanceBattleTutorialStep === 'function') {
      (window as any).advanceBattleTutorialStep('#btn-defend');
    }
    const fighter = activeFighter;
    queueAction(fighter, () => executeDefend(fighter), { isDefend: true });
  });
}

/** ぼうぎょの実行 (誰でも選べる。このラウンドの敵の攻撃で狙われた際の被ダメージを軽減する) */
async function executeDefend(fighter: any): Promise<void> {
  const model = findModelFor(fighter);
  if (typeof (window as any).showAllyModel === 'function') (window as any).showAllyModel(fighter, true);
  if (typeof (window as any).setBattleCameraMode === 'function') (window as any).setBattleCameraMode('action');
  if (typeof (window as any).triggerDefendMotion === 'function') (window as any).triggerDefendMotion(model);
  fighter.defending = true;
  updateAllyHpList();
  if (typeof (window as any).SFX !== 'undefined' && typeof (window as any).SFX.defend === 'function') (window as any).SFX.defend();
  await wait(320);
}

/**
 * ぼうぎょ(複数人): そうこうげきと同じ要領で、選んだ全員が同時に防御の構えを取る演出。
 */
async function executeGroupDefend(fighters: any[]): Promise<void> {
  if (typeof (window as any).highlightAllyModelsForAllOut === 'function') {
    (window as any).highlightAllyModelsForAllOut(fighters);
  }
  if (typeof (window as any).setBattleCameraMode === 'function') (window as any).setBattleCameraMode('action');
  fighters.forEach(f => {
    const model = findModelFor(f);
    if (model && typeof (window as any).triggerDefendMotion === 'function') (window as any).triggerDefendMotion(model);
  });
  updateAllyHpList();
  if (typeof (window as any).SFX !== 'undefined' && typeof (window as any).SFX.defend === 'function') (window as any).SFX.defend();
  log(fighters.length > 1 ? 'みんなで ぼうぎょの かまえ！' : `${fighters[0].name} は ぼうぎょの かまえ！`);
  await wait(320);
}
(window as any).executeGroupDefend = executeGroupDefend;

/**
 * 行動キャラの「とくぎ」情報(名前・説明・MPコスト)を取得する。
 */
function getFighterSkillInfo(fighter: any): any {
  const baseSkill = (window as any).ELEMENT_SKILLS ? (window as any).ELEMENT_SKILLS[fighter.element] : null;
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
    || (fighter.typeRef && (window as any).ALLY_SKILL_PROFILES && (window as any).ALLY_SKILL_PROFILES[fighter.typeRef.name])
    || baseSkill;
}
(window as any).getFighterSkillInfo = getFighterSkillInfo;

function renderSkillPanel(): void {
  if (!activeFighter) return;
  const skill = getFighterSkillInfo(activeFighter);
  if (!skill) return;
  const mpCost = skill.mpCost || 0;
  const notEnoughMp = (activeFighter.mp || 0) < mpCost;
  if (skillPanelNameEl) skillPanelNameEl.textContent = skill.name;
  if (skillPanelDescEl) skillPanelDescEl.textContent = skill.desc || '';
  if (skillPanelMpEl) skillPanelMpEl.textContent = `ひつようMP: ${mpCost} (のこりMP: ${Math.floor(activeFighter.mp || 0)})`;
  if (btnSkillUse) btnSkillUse.disabled = notEnoughMp;
}

if (btnSkill) {
  btnSkill.addEventListener('click', () => {
    if (!battleState || btnSkill.disabled || !activeFighter) return;
    const unlockLv = typeof (window as any).SKILL_UNLOCK_LEVEL === 'number' ? (window as any).SKILL_UNLOCK_LEVEL : 10;
    if ((activeFighter.level || 1) < unlockLv) return;
    // 2026/08/18 追加: とくぎがLv.10で解放されて初めて押せた瞬間に一言だけ教える
    if (typeof (window as any).storyFlags !== 'undefined' && !(window as any).storyFlags.seenTakeoAdviceSkill
        && typeof (window as any).STORY !== 'undefined' && (window as any).STORY.takeoAdviceSkillToast) {
      (window as any).storyFlags.seenTakeoAdviceSkill = true;
      if (typeof (window as any).saveGame === 'function') (window as any).saveGame(false);
      if (typeof (window as any).showToast === 'function') (window as any).showToast((window as any).STORY.takeoAdviceSkillToast);
    }
    const showing = skillPanel && skillPanel.style.display === 'block';
    if (showing) {
      if (skillPanel) skillPanel.style.display = 'none';
    } else {
      if (itemPanel) itemPanel.style.display = 'none'; // アイテムパネルが開いていたら閉じておく
      renderSkillPanel();
      if (skillPanel) skillPanel.style.display = 'block';
    }
  });
}

if (btnSkillUse) {
  btnSkillUse.addEventListener('click', () => {
    if (!battleState || !activeFighter || btnSkillUse.disabled) return;
    const fighter = activeFighter;
    const skill = getFighterSkillInfo(fighter);
    const mpCost = (skill && skill.mpCost) || 0;
    if ((fighter.mp || 0) < mpCost) {
      log(`<span style="color:var(--red);">MPが たりない！ (のこり${Math.floor(fighter.mp || 0)}/ひつよう${mpCost})</span>`);
      return;
    }
    if (skillPanel) skillPanel.style.display = 'none';
    if (skill.target === 'single' && skill.targetKind) {
      openSkillTargetSelect(fighter, skill);
      return;
    }
    queueAction(fighter, () => executeSkillAttack(fighter));
  });
}

if (btnSkillClose) {
  btnSkillClose.addEventListener('click', () => {
    if (skillPanel) skillPanel.style.display = 'none';
  });
}

function openSkillTargetSelect(fighter: any, skill: any): void {
  if (!battleState || !fighter) return;
  const candidates = (typeof (window as any).getAllFighters === 'function')
    ? (window as any).getAllFighters().filter((f: any) => skill.targetKind === 'fainted' ? f.hp <= 0 : f.hp > 0) : [];
  if (!candidates.length) {
    if (typeof (window as any).showToast === 'function') {
      (window as any).showToast(skill.targetKind === 'fainted' ? '復活できる みかたがいないよ' : '回復できる みかたがいないよ');
    }
    return;
  }
  if (itemPanel) itemPanel.style.display = 'block';
  const itemPanelTitleEl = document.getElementById('item-panel-title');
  if (itemPanelTitleEl) {
    itemPanelTitleEl.textContent = skill.targetKind === 'fainted'
      ? 'だれを ふっかつさせる？' : 'だれを たすける？';
  }
  if (itemPanelList) {
    itemPanelList.innerHTML = candidates.map((target: any, i: number) => {
      const pct = Math.max(0, Math.round((target.hp / target.maxHp) * 100));
      const iconUrl = (typeof (window as any).getFighterIconUrl === 'function') ? (window as any).getFighterIconUrl(target) : '';
      return `<div class="item-row item-target-row">
        <img class="item-target-icon" src="${iconUrl}" alt="${escapeHtml(target.name)}">
        <span class="item-target-name">${escapeHtml(target.name)}<br><span class="item-target-hp">HP ${Math.max(0, Math.ceil(target.hp))}/${target.maxHp} (${pct}%)</span></span>
        <button class="btn" data-skill-target="${i}">えらぶ</button>
      </div>`;
    }).join('') + '<button class="btn" id="btn-skill-target-back">もどる</button>';
    itemPanelList.querySelectorAll('button[data-skill-target]').forEach((btn: Element) => {
      btn.addEventListener('click', () => {
        if (itemPanel) itemPanel.style.display = 'none';
        queueAction(fighter, () => executeSkillAttack(fighter, candidates[Number((btn as HTMLElement).dataset.skillTarget)]));
      });
    });
  }
  const back = document.getElementById('btn-skill-target-back');
  if (back) back.addEventListener('click', () => {
    if (itemPanel) itemPanel.style.display = 'none';
    renderSkillPanel();
    if (skillPanel) skillPanel.style.display = 'block';
  });
}

/** 攻撃以外の役割技を実行する。攻撃対象を必要としないため、敵がいない状態でも使える。 */
async function executeSupportSkill(fighter: any, skill: any, selectedTarget: any = null): Promise<void> {
  const preImpairment = (typeof (window as any).checkFreshnessImpairment === 'function') ? (window as any).checkFreshnessImpairment(fighter) : null;
  if (preImpairment && (preImpairment.failed || preImpairment.missed)) {
    if (typeof (window as any).showAllyModel === 'function') (window as any).showAllyModel(fighter, true);
    log(`<span style="color:var(--dark);">${fighter.name}は ${preImpairment.reasonText}</span>`);
    await wait(500);
    return;
  }
  if (preImpairment && preImpairment.flavorText) log(`<span style="color:#a08a3a;">${fighter.name}は ${preImpairment.flavorText}</span>`);

  fighter.mp = Math.max(0, (fighter.mp || 0) - (skill.mpCost || 0));
  updateAllyHpList();
  const model = findModelFor(fighter);
  const effectElement = skill.effectElement || fighter.element;
  if (typeof (window as any).showAllyModel === 'function') (window as any).showAllyModel(fighter, true);
  if (typeof (window as any).setBattleCameraMode === 'function') (window as any).setBattleCameraMode('action');
  (window as any).battleCameraActionLocked = true;
  if (typeof (window as any).snapCameraToSkillFocus === 'function') (window as any).snapCameraToSkillFocus(fighter);
  if (typeof (window as any).showSkillBanner === 'function') (window as any).showSkillBanner(skill.name, effectElement);
  if (typeof (window as any).spawnSkillChargeEffect === 'function') (window as any).spawnSkillChargeEffect(model, effectElement);
  if (fighter.isSweetPotatoAlly && typeof (window as any).currentStageNo !== 'undefined' && (window as any).currentStageNo === 13) {
    if (typeof (window as any).triggerSweetPotatoCheerEffect === 'function') (window as any).triggerSweetPotatoCheerEffect(model);
    if (typeof (window as any).showToast === 'function') (window as any).showToast('スイートポテトの声援が みんなの背中を押した！');
  }
  await wait(380);
  if (!battleState) { (window as any).battleActionVariant = 'default'; (window as any).battleCameraActionLocked = false; return; }
  if (typeof (window as any).triggerSupportSkillMotion === 'function') (window as any).triggerSupportSkillMotion(model, skill.role);
  if (typeof (window as any).spawnSupportSkillEffect === 'function') (window as any).spawnSupportSkillEffect(model, effectElement, skill.role);

  const allies: any[] = (typeof (window as any).getAllFighters === 'function') ? (window as any).getAllFighters() : [];
  const living = allies.filter(f => f.hp > 0);
  const selectedAllies = skill.target === 'single' && selectedTarget ? [selectedTarget] : living;
  if (skill.healPct) {
    let healed = 0;
    selectedAllies.forEach(f => {
      const amount = Math.max(1, Math.round(f.maxHp * skill.healPct));
      if (f.hp < f.maxHp) { f.hp = Math.min(f.maxHp, f.hp + amount); healed++; }
      const mesh = findModelFor(f);
      if (mesh && typeof (window as any).spawnHealEffect === 'function') (window as any).spawnHealEffect(mesh, { color: 0x5be0ff });
    });
    log(healed ? 'みかた全員の HPが かいふくした！' : 'みかた全員の HPは まんたんだ！');
  }
  if (skill.revivePct) {
    const fainted = selectedTarget ? [selectedTarget] : allies.filter(f => f.hp <= 0);
    const revived = skill.reviveAll ? fainted : fainted.slice(0, 1);
    revived.forEach(f => {
      f.hp = Math.max(1, Math.round(f.maxHp * skill.revivePct));
      const mesh = findModelFor(f);
      if (mesh && typeof (window as any).spawnReviveEffect === 'function') (window as any).spawnReviveEffect(mesh);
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
  const enemy = (typeof (window as any).currentEnemy === 'function') ? (window as any).currentEnemy() : null;
  if (enemy && skill.atkDebuffMult) {
    const targets = skill.target === 'all' ? battleState.enemies.filter((e: any) => e.hp > 0) : [enemy];
    targets.forEach((target: any) => {
      target.atkDebuffMult = skill.atkDebuffMult;
      target.atkDebuffTurns = skill.debuffTurns || 2;
    });
    log(skill.target === 'all' ? 'てき全員の こうげきりょくが さがった！' : `${enemy.type.name} の こうげきりょくが さがった！`);
  }
  updateAllyHpList();
  (window as any).battleActionVariant = 'default';
  (window as any).battleCameraActionLocked = false;
}

/** とくぎの実行 (Lv.10で解放。属性ごとに固有の追加効果を持つ) */
async function executeSkillAttack(fighter: any, selectedTarget: any = null): Promise<void> {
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
  const e = (typeof (window as any).currentEnemy === 'function') ? (window as any).currentEnemy() : null;
  if (!e) return;
  const skillElement = skill.effectElement || fighter.element;

  const preSkillImpairment = (typeof (window as any).checkFreshnessImpairment === 'function') ? (window as any).checkFreshnessImpairment(fighter) : null;
  if (preSkillImpairment && (preSkillImpairment.failed || preSkillImpairment.missed)) {
    if (typeof (window as any).showAllyModel === 'function') (window as any).showAllyModel(fighter, true);
    log(`<span style="color:var(--dark);">${fighter.name}は ${preSkillImpairment.reasonText}</span>`);
    await wait(500);
    return;
  }
  if (preSkillImpairment && preSkillImpairment.flavorText) {
    log(`<span style="color:#a08a3a;">${fighter.name}は ${preSkillImpairment.flavorText}</span>`);
  }

  fighter.mp = Math.max(0, (fighter.mp || 0) - ((skill && skill.mpCost) || 0));
  updateAllyHpList();

  const model = findModelFor(fighter);
  if (typeof (window as any).showAllyModel === 'function') (window as any).showAllyModel(fighter, true);

  const SKILL_MOTION_MAP: Record<string, string> = { fire: 'spin', water: 'jump', nature: 'jump', dark: 'spin', light: 'spin' };
  if (typeof (window as any).setBattleCameraMode === 'function') (window as any).setBattleCameraMode('action');
  (window as any).battleCameraActionLocked = true;
  if (typeof (window as any).snapCameraToSkillFocus === 'function') (window as any).snapCameraToSkillFocus(fighter);
  if (typeof (window as any).triggerSkillBurst === 'function') (window as any).triggerSkillBurst(skillElement);
  if (typeof (window as any).showSkillBanner === 'function') (window as any).showSkillBanner(skill.name, skillElement);
  if (typeof (window as any).spawnSkillChargeEffect === 'function') (window as any).spawnSkillChargeEffect(model, skillElement);
  await wait(400);
  if (!battleState) { (window as any).battleActionVariant = 'default'; (window as any).battleCameraActionLocked = false; return; }
  const motionType = skill.motion || SKILL_MOTION_MAP[skillElement] || 'normal';
  if (typeof (window as any).triggerAttackMotion === 'function') {
    (window as any).triggerAttackMotion(model, { x: 0, z: -1 }, motionType, { element: skillElement });
  }
  if ((window as any).battleActionVariant === 'wide') {
    if ((window as any).battleCameraCurrentPos && (window as any).BATTLE_CAM_ACTION_POS_WIDE) (window as any).battleCameraCurrentPos.copy((window as any).BATTLE_CAM_ACTION_POS_WIDE);
    if ((window as any).battleCameraCurrentLook && (window as any).BATTLE_CAM_ACTION_LOOK_WIDE) (window as any).battleCameraCurrentLook.copy((window as any).BATTLE_CAM_ACTION_LOOK_WIDE);
  } else if ((window as any).battleActionVariant === 'medium') {
    if ((window as any).battleCameraCurrentPos && (window as any).BATTLE_CAM_ACTION_POS_MED) (window as any).battleCameraCurrentPos.copy((window as any).BATTLE_CAM_ACTION_POS_MED);
    if ((window as any).battleCameraCurrentLook && (window as any).BATTLE_CAM_ACTION_LOOK_MED) (window as any).battleCameraCurrentLook.copy((window as any).BATTLE_CAM_ACTION_LOOK_MED);
  }
  await wait(220);
  if (!battleState) { (window as any).battleActionVariant = 'default'; (window as any).battleCameraActionLocked = false; return; }

  let dmg = Math.max(1, Math.round(fighter.atk + Math.random() * 5));
  if (fighter.atkDebuffTurns > 0) dmg = Math.round(dmg * fighter.atkDebuffMult);
  if (fighter.atkBuffTurns > 0) dmg = Math.round(dmg * fighter.atkBuffMult);
  if (typeof (window as any).getFreshnessAtkMult === 'function') dmg = Math.round(dmg * (window as any).getFreshnessAtkMult(fighter));
  const skillCrit = Math.random() < fighterCritChance(fighter);
  if (skillCrit) dmg = Math.round(dmg * 1.7);

  const targets = skill.aoe ? battleState.enemies.filter((en: any) => en.hp > 0) : [e];
  let anyCritEffective = false, anyCritWeak = false;

  const skillDmgMult = typeof skill.dmgMult === 'number' ? skill.dmgMult : 1.0;

  targets.forEach((target: any) => {
    const targetElement = target.type.element;
    const affinityMap = (window as any).ELEMENT_AFFINITY ? (window as any).ELEMENT_AFFINITY[skillElement] : null;
    const targetAffinity = (affinityMap && typeof affinityMap[targetElement] === 'number') ? affinityMap[targetElement] : 1.0;
    const targetDmg = Math.round(dmg * targetAffinity * skillDmgMult);
    target.hp -= targetDmg;
    if (targetAffinity > 1.0) anyCritEffective = true;
    else if (targetAffinity < 1.0) anyCritWeak = true;
    const tMesh = (typeof (window as any).enemyMeshFor === 'function') ? (window as any).enemyMeshFor(target) : target.mesh;
    if (typeof (window as any).triggerHitReaction === 'function') (window as any).triggerHitReaction(tMesh, { big: !skill.aoe });
    if (typeof (window as any).spawnElementEffect === 'function') (window as any).spawnElementEffect(tMesh, skillElement, { skill: true });
    if (typeof (window as any).showDamagePopup === 'function') (window as any).showDamagePopup(skillCrit ? Math.round(targetDmg * 1.0) : targetDmg, true, false, 'enemy', skillCrit);
  });

  if (anyCritEffective) {
    log('<span style="color:var(--red);">こうかは ばつぐんだ！</span>');
  } else if (anyCritWeak) {
    log('<span style="color:var(--gold);">こうかは いまひとつ のようだ…</span>');
  }
  updateHpBar();

  if (skill.healPct) {
    let healedAny = false;
    if (typeof (window as any).getAllFighters === 'function') {
      (window as any).getAllFighters().forEach((f: any) => {
        if (f.hp > 0 && f.hp < f.maxHp) {
          f.hp = Math.min(f.maxHp, f.hp + Math.round(f.maxHp * skill.healPct));
          healedAny = true;
        }
      });
    }
    if (healedAny) { log('なかま全員が すこし かいふくした！'); updateAllyHpList(); }
  }

  if (skill.revivePct) {
    const faintedAll = (typeof (window as any).getAllFighters === 'function')
      ? (window as any).getAllFighters().filter((f: any) => f.hp <= 0) : [];
    const targetsToRevive = skill.reviveAll ? faintedAll : faintedAll.slice(0, 1);
    targetsToRevive.forEach((fainted: any) => {
      fainted.hp = Math.max(1, Math.round(fainted.maxHp * skill.revivePct));
      log(`<span style="color:var(--gold); font-weight:bold;">✨ ${fainted.name} が ふっかつした！</span>`);
      const reviveMesh = (typeof findModelFor === 'function') ? findModelFor(fainted) : null;
      if (reviveMesh && typeof (window as any).spawnReviveEffect === 'function') (window as any).spawnReviveEffect(reviveMesh);
    });
    if (targetsToRevive.length > 0) updateAllyHpList();
  }

  if (skill.atkBuffMult) {
    if (typeof (window as any).getAllFighters === 'function') {
      (window as any).getAllFighters().filter((f: any) => f.hp > 0).forEach((f: any) => {
        f.atkBuffMult = skill.atkBuffMult;
        f.atkBuffTurns = skill.buffTurns;
      });
    }
    log('<span style="color:var(--red);">なかま全員の こうげき力が 上がった！</span>');
  }
  if (skill.defBuffMult) {
    if (typeof (window as any).getAllFighters === 'function') {
      (window as any).getAllFighters().filter((f: any) => f.hp > 0).forEach((f: any) => {
        f.defBuffMult = skill.defBuffMult;
        f.defBuffTurns = skill.buffTurns;
      });
    }
    log('<span style="color:var(--blue);">なかま全員が かたくなった！</span>');
  }
  if (skill.spdBuffMult) {
    if (typeof (window as any).getAllFighters === 'function') {
      (window as any).getAllFighters().filter((f: any) => f.hp > 0).forEach((f: any) => {
        f.spdBuffMult = skill.spdBuffMult;
        f.spdBuffTurns = skill.buffTurns;
      });
    }
    log('<span style="color:var(--purple);">なかま全員が すばやくなった！</span>');
  }

  const defeatedTargets = targets.filter((t: any) => t.hp <= 0);
  if (defeatedTargets.length > 0) {
    defeatedTargets.forEach((t: any) => handleEnemyDefeated(t));
    if (!battleState) { (window as any).battleActionVariant = 'default'; (window as any).battleCameraActionLocked = false; return; }
  }
  if (!e || e.hp <= 0) {
    await wait(200);
    (window as any).battleActionVariant = 'default';
    (window as any).battleCameraActionLocked = false;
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
    if (typeof (window as any).getAllFighters === 'function') {
      (window as any).getAllFighters().forEach((f: any) => { f.atkDebuffTurns = 0; f.atkDebuffMult = 1; f.bound = false; });
    }
    log('なかま全員の からだの へんかが もとにもどった！');
  }

  await wait(180);
  (window as any).battleActionVariant = 'default';
  (window as any).battleCameraActionLocked = false;
}

/**
 * 仲間になったボス専用のとくぎ。(2026/08/14 追加)
 */
async function executeBossUltimateSkill(fighter: any): Promise<void> {
  const preUltImpairment = (typeof (window as any).checkFreshnessImpairment === 'function') ? (window as any).checkFreshnessImpairment(fighter) : null;
  if (preUltImpairment && (preUltImpairment.failed || preUltImpairment.missed)) {
    if (typeof (window as any).showAllyModel === 'function') (window as any).showAllyModel(fighter, true);
    log(`<span style="color:var(--dark);">${fighter.name}は ${preUltImpairment.reasonText}</span>`);
    await wait(500);
    return;
  }
  if (preUltImpairment && preUltImpairment.flavorText) {
    log(`<span style="color:#a08a3a;">${fighter.name}は ${preUltImpairment.flavorText}</span>`);
  }

  const moveName = (fighter.typeRef && fighter.typeRef.moveName) || `${fighter.name}の とくぎ`;
  const baseSkill = (window as any).ELEMENT_SKILLS ? (window as any).ELEMENT_SKILLS[fighter.element] : null;
  const mpCost = (baseSkill && baseSkill.mpCost) || 12;
  fighter.mp = Math.max(0, (fighter.mp || 0) - mpCost);
  updateAllyHpList();

  const model = findModelFor(fighter);
  if (typeof (window as any).showAllyModel === 'function') (window as any).showAllyModel(fighter, true);

  if (typeof (window as any).setBattleCameraMode === 'function') (window as any).setBattleCameraMode('action');
  (window as any).battleCameraActionLocked = true;

  /* ---------- 1幕: 使い手へスナップカットして「ため」をしっかり見せる ---------- */
  if (typeof (window as any).snapCameraToSkillFocus === 'function') (window as any).snapCameraToSkillFocus(fighter);
  log(`<span style="color:var(--red);">${fighter.name}の 「${moveName}」！</span>`);
  if (typeof (window as any).showSkillBanner === 'function') (window as any).showSkillBanner(moveName, fighter.element);
  if (typeof (window as any).triggerSkillBurst === 'function') (window as any).triggerSkillBurst(fighter.element);
  if (typeof (window as any).spawnSkillChargeEffect === 'function') (window as any).spawnSkillChargeEffect(model, fighter.element);

  await wait(900);
  if (!battleState) { (window as any).battleActionVariant = 'default'; (window as any).battleCameraActionLocked = false; return; }

  /* ---------- 2幕: ワイドへ切り替えて全体攻撃を着弾させる ---------- */
  (window as any).battleActionVariant = 'wide';
  if ((window as any).battleCameraCurrentPos && (window as any).BATTLE_CAM_ACTION_POS_WIDE) (window as any).battleCameraCurrentPos.copy((window as any).BATTLE_CAM_ACTION_POS_WIDE);
  if ((window as any).battleCameraCurrentLook && (window as any).BATTLE_CAM_ACTION_LOOK_WIDE) (window as any).battleCameraCurrentLook.copy((window as any).BATTLE_CAM_ACTION_LOOK_WIDE);
  await wait(250);
  if (!battleState) { (window as any).battleActionVariant = 'default'; (window as any).battleCameraActionLocked = false; return; }

  const ultimateMotion = fighter.typeRef && fighter.typeRef.ultimateMotion;
  const bodyMotionType = ultimateMotion === 'breath' ? 'breath'
    : (ultimateMotion && (window as any).ULTIMATE_WEAPON_CONFIGS ? (window as any).ULTIMATE_WEAPON_CONFIGS[ultimateMotion].style : 'bodyslam');
  if (typeof (window as any).triggerAttackMotion === 'function') {
    (window as any).triggerAttackMotion(model, { x: 0, z: -1 }, bodyMotionType, { element: fighter.element });
  }
  if (ultimateMotion === 'breath') {
    if (typeof (window as any).spawnBreathBeamFX === 'function') (window as any).spawnBreathBeamFX(model, fighter.element, { x: 0, z: -1 });
  } else if (ultimateMotion) {
    if (typeof (window as any).spawnUltimateWeaponFX === 'function') (window as any).spawnUltimateWeaponFX(model, ultimateMotion, { x: 0, z: -1 });
  }
  (window as any).battleActionVariant = 'wide';

  const allyUltTotalMs  = (typeof (window as any).getAttackMotionDuration === 'function') ? (window as any).getAttackMotionDuration(bodyMotionType, false) : 1800;
  const allyUltStrikeMs = (typeof (window as any).getAttackMotionStrikeDelay === 'function') ? (window as any).getAttackMotionStrikeDelay(bodyMotionType, false) : 650;
  await wait(allyUltStrikeMs);
  if (!battleState) { (window as any).battleActionVariant = 'default'; (window as any).battleCameraActionLocked = false; return; }

  const typeRef = fighter.typeRef || {};
  const targets = battleState.enemies.filter((en: any) => en.hp > 0);
  let totalDmg = 0;
  for (const target of targets) {
    if (target.hp <= 0) continue;
    let dmg = Math.max(1, Math.round(fighter.atk * (0.9 + Math.random() * 0.3)));
    if (fighter.atkDebuffTurns > 0) dmg = Math.round(dmg * fighter.atkDebuffMult);
    if (fighter.atkBuffTurns > 0) dmg = Math.round(dmg * fighter.atkBuffMult);
    if (typeof (window as any).getFreshnessAtkMult === 'function') dmg = Math.round(dmg * (window as any).getFreshnessAtkMult(fighter));

    let isCrit = false;
    if (typeRef.ultimateEffect === 'crit' && Math.random() < (typeRef.critChance || 0.4)) {
      isCrit = true;
      dmg = Math.round(dmg * (typeRef.critMult || 1.7));
    }

    target.hp -= dmg;
    totalDmg += dmg;
    if (isCrit) log(`<span style="color:var(--red);">✦ 会心の一撃！ ${target.type.name}に 大ダメージ！</span>`);
    const tMesh = (typeof (window as any).enemyMeshFor === 'function') ? (window as any).enemyMeshFor(target) : target.mesh;
    if (typeof (window as any).triggerHitReaction === 'function') (window as any).triggerHitReaction(tMesh, { big: true });
    if (typeof (window as any).spawnElementEffect === 'function') (window as any).spawnElementEffect(tMesh, fighter.element, { skill: true });
    if (typeof (window as any).showDamagePopup === 'function') (window as any).showDamagePopup(dmg, true, false, 'enemy', isCrit);
    await wait(70);
  }

  updateHpBar();
  log(`てき ぜんいんに ごうけい ${totalDmg} の ダメージ！`);

  const defeatedTargets = targets.filter((t: any) => t.hp <= 0);
  if (defeatedTargets.length > 0) {
    defeatedTargets.forEach((t: any) => handleEnemyDefeated(t));
    if (!battleState) { (window as any).battleActionVariant = 'default'; (window as any).battleCameraActionLocked = false; return; }
  }

  await wait(700 + Math.max(0, (allyUltTotalMs - allyUltStrikeMs) - 70 * targets.length));
  (window as any).battleActionVariant = 'default';
  (window as any).battleCameraActionLocked = false;
}

/**
 * 1体のキャラでこうげきを実行する。
 * @param {object} fighter - 行動するキャラ
 * @param {string|null} element - 属性こうげきなら固有属性キー、通常こうげきなら null(無属性・等倍)
 */
async function executeSingleAttack(fighter: any, element: string | null): Promise<void> {
  const e = (typeof (window as any).currentEnemy === 'function') ? (window as any).currentEnemy() : null;
  if (!e) return;

  const preImpairment = (typeof (window as any).checkFreshnessImpairment === 'function') ? (window as any).checkFreshnessImpairment(fighter) : null;
  if (preImpairment && (preImpairment.failed || preImpairment.missed)) {
    if (typeof (window as any).showAllyModel === 'function') (window as any).showAllyModel(fighter, true);
    log(`<span style="color:var(--dark);">${fighter.name}は ${preImpairment.reasonText}</span>`);
    await wait(500);
    return;
  }
  if (preImpairment && preImpairment.flavorText) {
    log(`<span style="color:#a08a3a;">${fighter.name}は ${preImpairment.flavorText}</span>`);
  }

  updateAllyHpList();
  const enemyElement = e.type.element;
  const affinityMap = element && (window as any).ELEMENT_AFFINITY ? (window as any).ELEMENT_AFFINITY[element] : null;
  const affinity = (affinityMap && typeof affinityMap[enemyElement] === 'number') ? affinityMap[enemyElement] : 1.0;

  const model = findModelFor(fighter);
  const targetMesh = (typeof (window as any).enemyMeshFor === 'function') ? (window as any).enemyMeshFor(e) : e.mesh;
  if (typeof (window as any).showAllyModel === 'function') (window as any).showAllyModel(fighter, true);

  const SKILL_MOTION_MAP: Record<string, string> = { fire: 'spin', water: 'jump', nature: 'jump', dark: 'spin', light: 'spin' };

  if (typeof (window as any).setBattleCameraMode === 'function') (window as any).setBattleCameraMode('action');
  if (element) {
    const elNames = (window as any).ELEMENT_NAMES || {};
    const moveName = (fighter.typeRef && fighter.typeRef.moveName) || `${elNames[element] || element}こうげき`;
    log(`${fighter.name}の 「${moveName}」！`);
    (window as any).battleCameraActionLocked = true;
    if (typeof (window as any).snapCameraToSkillFocus === 'function') (window as any).snapCameraToSkillFocus(fighter);
    if (typeof (window as any).triggerSkillBurst === 'function') (window as any).triggerSkillBurst(element);
  }
  await wait(350);
  if (!battleState) { (window as any).battleActionVariant = 'default'; (window as any).battleCameraActionLocked = false; return; }
  const motionType = element ? (SKILL_MOTION_MAP[element] || 'normal') : 'normal';
  if (typeof (window as any).triggerAttackMotion === 'function') {
    (window as any).triggerAttackMotion(model, { x: 0, z: -1 }, motionType, { element: element });
  }
  await wait(200);
  if (!battleState) { (window as any).battleActionVariant = 'default'; (window as any).battleCameraActionLocked = false; return; }

  if (element) {
    (window as any).battleActionVariant = 'close';
    if ((window as any).battleCameraCurrentPos && (window as any).BATTLE_CAM_ACTION_POS_CLOSE) (window as any).battleCameraCurrentPos.copy((window as any).BATTLE_CAM_ACTION_POS_CLOSE);
    if ((window as any).battleCameraCurrentLook && (window as any).BATTLE_CAM_ACTION_LOOK_CLOSE) (window as any).battleCameraCurrentLook.copy((window as any).BATTLE_CAM_ACTION_LOOK_CLOSE);
  }

  let dmg = Math.max(1, Math.round(fighter.atk + Math.random() * 5));
  if (fighter.atkDebuffTurns > 0) dmg = Math.round(dmg * fighter.atkDebuffMult);
  if (fighter.atkBuffTurns > 0) dmg = Math.round(dmg * fighter.atkBuffMult);
  if (typeof (window as any).getFreshnessAtkMult === 'function') dmg = Math.round(dmg * (window as any).getFreshnessAtkMult(fighter));
  const stab = typeof (window as any).ELEMENT_ATK_STAB === 'number' ? (window as any).ELEMENT_ATK_STAB : 1.25;
  dmg = Math.round(dmg * affinity * (element ? stab : 1));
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
  if (typeof (window as any).triggerHitReaction === 'function') (window as any).triggerHitReaction(targetMesh, { big: affinity > 1.0 });
  if (element && typeof (window as any).spawnElementEffect === 'function') (window as any).spawnElementEffect(targetMesh, element);
  if (typeof (window as any).showDamagePopup === 'function') (window as any).showDamagePopup(dmg, affinity > 1.0, false, 'enemy', normalCrit || elementCrit);
  updateHpBar();

  if (e.hp <= 0) {
    handleEnemyDefeated(e);
    await wait(200);
    (window as any).battleActionVariant = 'default';
    (window as any).battleCameraActionLocked = false;
    return;
  }

  // ★5頭装備(王冠)の特殊能力: 通常攻撃時に15%の確率で2回攻撃
  if (!element && fighter.equips && fighter.equips['頭'] && fighter.equips['頭'].rarity === 5
      && Math.random() < 0.15) {
    await wait(180);
    if (!battleState) { (window as any).battleActionVariant = 'default'; (window as any).battleCameraActionLocked = false; return; }
    log(`<span style="color:var(--gold);">✦ ${fighter.name}の 王冠が輝いた！ もう1回こうげき！</span>`);
    if (typeof (window as any).triggerAttackMotion === 'function') (window as any).triggerAttackMotion(model, { x: 0, z: -1 }, 'normal', { element: null });
    await wait(200);
    if (!battleState) { (window as any).battleActionVariant = 'default'; (window as any).battleCameraActionLocked = false; return; }
    e.hp -= dmg;
    if (typeof (window as any).triggerHitReaction === 'function') (window as any).triggerHitReaction(targetMesh, {});
    if (typeof (window as any).showDamagePopup === 'function') (window as any).showDamagePopup(dmg, false, false, 'enemy');
    updateHpBar();
    if (e.hp <= 0) {
      handleEnemyDefeated(e);
      await wait(200);
      (window as any).battleActionVariant = 'default';
      (window as any).battleCameraActionLocked = false;
      return;
    }
  }

  await wait(180);
  (window as any).battleActionVariant = 'default';
  (window as any).battleCameraActionLocked = false;
}
(window as any).executeSingleAttack = executeSingleAttack;

/** ステージクリア共通処理 (次ステージ解放 + オートセーブ)。撃破・捕獲どちらからも呼ばれる */
function unlockNextStageAndSave(): void {
  if (typeof (window as any).playBgm === 'function' && (window as any).BGM_PATHS) (window as any).playBgm((window as any).BGM_PATHS.stageClear, false);
  const stages: any[] = (window as any).STAGES || [];
  const currentNo = (window as any).currentStageNo;
  const nextStage = stages.find(st => st.no === currentNo + 1);
  if (nextStage && !nextStage.unlocked) {
    nextStage.unlocked = true;
    if (typeof (window as any).diamonds !== 'undefined') {
      (window as any).diamonds += 1;
      if (typeof (window as any).updateCurrencyUI === 'function') (window as any).updateCurrencyUI();
      if (typeof (window as any).showToast === 'function') (window as any).showToast('はじめてクリア！ ダイヤ+1');
    }
    if (typeof (window as any).stageProofs !== 'undefined') {
      (window as any).stageProofs += 1;
      if (typeof (window as any).updateInventoryUI === 'function') (window as any).updateInventoryUI();
    }
    setTimeout(() => {
      if (nextStage.no === 2 && typeof (window as any).isItemShopUnlocked === 'function' && (window as any).isItemShopUnlocked()) {
        if (typeof (window as any).showToast === 'function') (window as any).showToast('どうぐやが 解放されました！');
        if (typeof (window as any).refreshItemShopLockVisual === 'function') (window as any).refreshItemShopLockVisual();
      }
      if (typeof (window as any).DIAMOND_SHOP_UNLOCK_STAGE !== 'undefined' && nextStage.no === (window as any).DIAMOND_SHOP_UNLOCK_STAGE + 1) {
        if (typeof (window as any).showToast === 'function') (window as any).showToast('ダイヤショップが 解放されました！');
        if (typeof (window as any).refreshDiamondShopLockVisual === 'function') (window as any).refreshDiamondShopLockVisual();
      }
      if (typeof (window as any).FUSION_SHOP_UNLOCK_STAGE !== 'undefined' && nextStage.no === (window as any).FUSION_SHOP_UNLOCK_STAGE + 1) {
        if (typeof (window as any).showToast === 'function') (window as any).showToast('食材合成屋が 解放されました！');
        if (typeof (window as any).refreshFusionShopLockVisual === 'function') (window as any).refreshFusionShopLockVisual();
      }
    }, 1400);
  }
  if (typeof (window as any).saveGame === 'function') (window as any).saveGame(false);
}

/**
 * 敵を1体、戦闘から取り除く共通処理 (倒された/捕獲された 両方から呼ばれる)。
 * まだ他の敵が生きていれば戦闘継続(false)、全滅していれば戦闘終了(true)を返す。
 */
function removeEnemyFromBattle(e: any): boolean {
  e.alive = false;
  if (e.mesh) {
    try {
      if ((window as any).scene) (window as any).scene.remove(e.mesh);
      if (typeof (window as any).disposeModel === 'function') (window as any).disposeModel(e.mesh);
    } catch (err) { /* noop */ }
  }

  const idx = battleState.enemies.indexOf(e);
  if (idx !== -1) {
    if (idx === battleState.targetIdx) battleState.isLockedOn = false;
    battleState.enemies.splice(idx, 1);
    if (Array.isArray((window as any).enemyBattleModels)) {
      const m = (window as any).enemyBattleModels[idx];
      if (m) {
        if ((window as any).battleScene) (window as any).battleScene.remove(m);
        if (typeof (window as any).disposeModel === 'function') (window as any).disposeModel(m);
      }
      (window as any).enemyBattleModels.splice(idx, 1);
    }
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
 */
function runBossVictorySequence(captured: boolean): void {
  const lines = (typeof (window as any).getBossVictoryLines === 'function') ? (window as any).getBossVictoryLines((window as any).currentStageNo) : null;

  const proceed = () => {
    if ((window as any).currentStageNo === 12 && typeof (window as any).recruitTakeoPermanently === 'function'
        && !(typeof (window as any).takeoRecruited !== 'undefined' && (window as any).takeoRecruited)) {
      (window as any).takeoRecruited = true;
      (window as any).recruitTakeoPermanently();
      if (typeof (window as any).saveGame === 'function') (window as any).saveGame(false);
    }
    if ((window as any).currentStageNo === 13 && typeof (window as any).recruitSweetPotatoPermanently === 'function'
        && !(typeof (window as any).party !== 'undefined' && (window as any).party.some((f: any) => f.isSweetPotatoAlly))) {
      (window as any).recruitSweetPotatoPermanently();
      if (typeof (window as any).storyFlags !== 'undefined') (window as any).storyFlags.sweetPotatoJoined = true;
      if (typeof (window as any).saveGame === 'function') (window as any).saveGame(false);
    }
    if ((window as any).currentStageNo === 5 && typeof (window as any).gainExp === 'function' && typeof (window as any).getPlayerFighters === 'function') {
      const TRAINING_BONUS_EXP = 200;
      (window as any).getPlayerFighters().forEach((f: any) => { if (f.hp > 0) (window as any).gainExp(f, TRAINING_BONUS_EXP); });
      log(`しゅぎょうの せいかで、けいけんち+${TRAINING_BONUS_EXP}を みんなが えた！`);
      if (typeof (window as any).showToast === 'function') (window as any).showToast('しゅぎょうの せいかで、ぐっと つよくなった気がする！');
    }
    let chestSpawned = false;
    if (typeof (window as any).spawnChest === 'function' && (window as any).currentMapMode === 'bossArena') {
      (window as any).spawnChest(0, -8, true);
      chestSpawned = true;
      if (typeof (window as any).showToast === 'function') {
        (window as any).showToast(captured
          ? 'ボスをつかまえた！ 金の宝箱が出現した！ 取ってから しまにもどろう'
          : 'ボスを倒した！ 金の宝箱が出現した！ 取ってから しまにもどろう');
      }
    }
    setTimeout(() => showPostBattlePopups(endBattle), 900);
    scheduleBossReturn(chestSpawned ? 15000 : 1800);
    log('ステージクリア！');
    unlockNextStageAndSave();
  };

  if (lines && typeof (window as any).showDialogueOnce === 'function') {
    setTimeout(() => {
      if (typeof triggerStoryBattleCutscene === 'function') triggerStoryBattleCutscene((window as any).currentStageNo, 'victory');
      (window as any).showDialogueOnce(`seenBossVictory_stage${(window as any).currentStageNo}`, lines, proceed);
    }, 500);
  } else {
    proceed();
  }
}

/** 敵を倒したときの共通処理 (経験値・コイン獲得・ステージクリア判定) */
function handleEnemyDefeated(e: any): void {
  log(`${e.type.name} をたおした！`);

  if (typeof (window as any).spawnVictoryParticles === 'function') (window as any).spawnVictoryParticles();

  const gainedExp = Math.round(e.type.baseHp * 0.5);
  let gainedCoins = Math.round(e.type.baseHp * 0.3) + 2;
  if (typeof (window as any).foodPoisonRewardMult === 'number') gainedCoins = Math.round(gainedCoins * (window as any).foodPoisonRewardMult);
  log(`なかま全員が ${gainedExp} のけいけんちをえた！`);
  log(`コイン+${gainedCoins} を手に入れた！`);
  if (typeof (window as any).coins === 'number') (window as any).coins += gainedCoins;
  if (typeof (window as any).updateCurrencyUI === 'function') (window as any).updateCurrencyUI();

  if (typeof (window as any).getAllFighters === 'function') {
    (window as any).getAllFighters().forEach((f: any) => {
      if (f.hp > 0 && typeof (window as any).gainExp === 'function') (window as any).gainExp(f, gainedExp);
    });
  }

  const allDefeated = removeEnemyFromBattle(e);
  if (!allDefeated) return;
  if (typeof (window as any).SFX !== 'undefined' && typeof (window as any).SFX.victory === 'function') (window as any).SFX.victory();

  if (e.isExBoss && typeof (window as any).runExBossVictorySequence === 'function') {
    (window as any).runExBossVictorySequence(false, e.exIdx);
  } else if (e.isBoss) {
    runBossVictorySequence(false);
  } else {
    setTimeout(() => showPostBattlePopups(endBattle), 900);
  }
}

/** 捕獲処理 (プレイヤーの自分のターンにのみ選択可能) */
async function executeCapture(): Promise<void> {
  const e = (typeof (window as any).currentEnemy === 'function') ? (window as any).currentEnemy() : null;
  if (!e) return;
  if (e.type && e.type.uncatchable) return;

  if (typeof (window as any).captureUsesLeft === 'number') {
    (window as any).captureUsesLeft = Math.max(0, (window as any).captureUsesLeft - 1);
  }
  updateCommandUI();

  const hpPct    = Math.max(0, e.hp / e.maxHp);
  const baseChance = 0.15 + (1 - hpPct) * 0.65;
  const catchMod = (e.type && typeof e.type.catchMod === 'number') ? e.type.catchMod : 1.0;
  let chance = Math.min(0.95, baseChance * catchMod);
  const bossCatchPenalty = typeof (window as any).BOSS_CATCH_PENALTY === 'number' ? (window as any).BOSS_CATCH_PENALTY : 0.4;
  if (e.isBoss) chance = Math.min(0.5, chance * bossCatchPenalty);
  log(`ボールをなげた！ (成功率 約${Math.round(chance * 100)}%)`);
  if (typeof (window as any).SFX !== 'undefined' && typeof (window as any).SFX.captureThrow === 'function') (window as any).SFX.captureThrow();

  const flash = document.getElementById('catch-flash');
  if (flash) flash.style.opacity = '0.6';
  await wait(150);
  if (flash) flash.style.opacity = '0';
  await wait(350);
  if (!battleState) return;

  if (Math.random() < chance) {
    log(`やった！ ${e.type.name} をつかまえた！`);
    if (typeof (window as any).SFX !== 'undefined' && typeof (window as any).SFX.captureSuccess === 'function') (window as any).SFX.captureSuccess();

    const rollFloor = (typeof (window as any).rollRarityWithFloor === 'function') ? (window as any).rollRarityWithFloor : (() => 5);
    const rollCapture = (typeof (window as any).rollMonsterCaptureRarity === 'function') ? (window as any).rollMonsterCaptureRarity : (() => 1);
    const rolledRarity = e.isDiscountSticker
      ? rollFloor(5)
      : rollCapture(e.type);
    if (e.isDiscountSticker) {
      log(`値引きシールの個体だった……！ まさかの掘り出し物、星5確定だ！`);
    }
    const captureBaseHp = (typeof e.type.captureBaseHp === 'number') ? e.type.captureBaseHp : e.type.baseHp;
    const calcLv = (typeof (window as any).calcCaptureLevel === 'function')
      ? (window as any).calcCaptureLevel(rolledRarity, e.isBoss, (window as any).currentStageNo) : 1;
    const mpMax = typeof (window as any).SKILL_MP_MAX !== 'undefined' ? (window as any).SKILL_MP_MAX : 30;
    const captured: any = {
      name:    e.type.name,
      color:   e.type.color,
      hp:      Math.round(captureBaseHp * 0.8),
      maxHp:   captureBaseHp,
      atk:     Math.round(4 + captureBaseHp / 10),
      typeRef: e.type,
      element: e.type.element,
      level:   calcLv,
      exp:     0,
      rarity:  rolledRarity,
      mp:      mpMax,
      maxMp:   mpMax,
    };
    if (typeof (window as any).initFreshness === 'function') (window as any).initFreshness(captured);

    const maxParty = typeof (window as any).MAX_PARTY === 'number' ? (window as any).MAX_PARTY : 3;
    const partyList = (window as any).party || [];
    const boxList = (window as any).box || [];

    if (partyList.length < maxParty) {
      partyList.push(captured);
      if (typeof (window as any).addFieldFollower === 'function') (window as any).addFieldFollower(e.type);
      if (typeof (window as any).updatePartyPanel === 'function') (window as any).updatePartyPanel();
      if (typeof (window as any).showToast === 'function') (window as any).showToast(`${e.type.name} が なかまになった！`);
    } else {
      boxList.push(captured);
      if (typeof (window as any).updatePartyPanel === 'function') (window as any).updatePartyPanel();
      if (typeof (window as any).showToast === 'function') (window as any).showToast(`${e.type.name} が なかまになった！(パーティがいっぱいなので ボックスへ)`);
    }

    const knowledgeLine = (typeof (window as any).getMonsterKnowledgeLine === 'function')
      ? (window as any).getMonsterKnowledgeLine(e.type.name, 'capture') : null;
    if (knowledgeLine) {
      setTimeout(() => { if (typeof (window as any).showToast === 'function') (window as any).showToast(knowledgeLine); }, 850);
    }

    if (typeof (window as any).markMonsterCaught === 'function') {
      const isFirstCatch = (window as any).markMonsterCaught(e.type.name);
      if (isFirstCatch) {
        if (typeof (window as any).pendingDexNewRegistrations !== 'undefined') (window as any).pendingDexNewRegistrations.push(e.type);
      }
    }

    const gainedExp = Math.round(e.type.baseHp * 0.5);
    let gainedCoins = Math.round(e.type.baseHp * 0.3) + 2;
    if (typeof (window as any).foodPoisonRewardMult === 'number') gainedCoins = Math.round(gainedCoins * (window as any).foodPoisonRewardMult);
    log(`なかま全員が ${gainedExp} のけいけんちをえた！`);
    log(`コイン+${gainedCoins} を手に入れた！`);
    if (typeof (window as any).coins === 'number') (window as any).coins += gainedCoins;
    if (typeof (window as any).updateCurrencyUI === 'function') (window as any).updateCurrencyUI();
    
    if (typeof (window as any).getAllFighters === 'function') {
      (window as any).getAllFighters().forEach((f: any) => {
        if (f.hp > 0 && typeof (window as any).gainExp === 'function') (window as any).gainExp(f, gainedExp);
      });
    }

    if (typeof (window as any).saveGame === 'function') (window as any).saveGame(false);

    const allDefeated = removeEnemyFromBattle(e);
    if (!allDefeated) { await wait(200); return; }
    if (typeof (window as any).SFX !== 'undefined' && typeof (window as any).SFX.victory === 'function') (window as any).SFX.victory();

    if (e.isExBoss && typeof (window as any).runExBossVictorySequence === 'function') {
      (window as any).runExBossVictorySequence(true, e.exIdx);
    } else if (e.isBoss) {
      runBossVictorySequence(true);
    } else {
      setTimeout(() => showPostBattlePopups(endBattle), 900);
    }
  } else {
    log(`あ！ボールから ${e.type.name} が でてしまった…`);
    if (typeof (window as any).SFX !== 'undefined' && typeof (window as any).SFX.captureFail === 'function') (window as any).SFX.captureFail();
    await wait(300);

    if (typeof consumables !== 'undefined' && consumables.catchInsurance > 0 && battleState) {
      const useInsurance = await confirmDiamondPrompt(
        'もういっかい！を つかいますか？',
        `捕獲を成功あつかいにできます (のこり${consumables.catchInsurance}こ)`
      );
      if (useInsurance && battleState) {
        consumables.catchInsurance--;
        log('「もういっかい！」を つかった！もう一度 なげなおす…');
        const maxCapUses = typeof (window as any).MAX_CAPTURE_USES !== 'undefined' ? (window as any).MAX_CAPTURE_USES : 3;
        const curCapUses = typeof (window as any).captureUsesLeft === 'number' ? (window as any).captureUsesLeft : 0;
        (window as any).captureUsesLeft = Math.min(maxCapUses, curCapUses + 1);
        updateCommandUI();
        await executeCapture();
      }
    }
  }
}

/* ---------------------------------------------------------
   アイテム (きずぐすり) — シンプルな回復アイテム。
--------------------------------------------------------- */
let consumables = { potion: 3, revive: 1, catchInsurance: 0, mpPotion: 2 };
const POTION_HEAL: number      = 40;
const REVIVE_HEAL_PCT: number  = 0.5;
const MP_POTION_RESTORE: string = 'full';

function renderItemPanel(): void {
  const canUsePotion   = consumables.potion > 0 && !!battleState;
  const fighters: any[] = (typeof (window as any).getAllFighters === 'function') ? (window as any).getAllFighters() : [];
  const hasFainted     = !!battleState && fighters.some(f => f.hp <= 0);
  const canUseRevive   = consumables.revive > 0 && !!battleState && hasFainted;
  const hasMpToRestore = !!battleState && fighters.some(f => f.hp > 0 && (f.mp || 0) < (f.maxMp || 0));
  const canUseMpPotion = consumables.mpPotion > 0 && !!battleState && hasMpToRestore;
  const itemPanelTitleEl = document.getElementById('item-panel-title');
  if (itemPanelTitleEl) itemPanelTitleEl.textContent = 'アイテム';
  if (itemPanelList) {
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
}

/**
 * アイテムを使う相手(味方)を選ばせる画面に切り替える。
 */
function openItemTargetSelect(kind: string): void {
  if (!battleState || !activeFighter) return;
  const fighters: any[] = (typeof (window as any).getAllFighters === 'function') ? (window as any).getAllFighters() : [];
  const candidates = fighters.filter(f => kind === 'revive' ? f.hp <= 0 : f.hp > 0);
  if (candidates.length === 0) return;

  const itemPanelTitleEl = document.getElementById('item-panel-title');
  if (itemPanelTitleEl) {
    itemPanelTitleEl.textContent =
      kind === 'revive' ? 'だれを ふっかつさせる？' : 'だれに つかう？';
  }

  if (itemPanelList) {
    itemPanelList.innerHTML = candidates.map((f, i) => {
      const pct = Math.max(0, Math.round((f.hp / f.maxHp) * 100));
      const statLine = kind === 'mpPotion'
        ? `MP ${Math.floor(f.mp || 0)}/${f.maxMp || 0}`
        : `HP ${Math.max(0, Math.ceil(f.hp))}/${f.maxHp} (${pct}%)`;
      const iconUrl = (typeof (window as any).getFighterIconUrl === 'function') ? (window as any).getFighterIconUrl(f) : '';
      return `
        <div class="item-row item-target-row">
          <img class="item-target-icon" src="${iconUrl}" alt="${escapeHtml(f.name)}">
          <span class="item-target-name">${escapeHtml(f.name)}<br><span class="item-target-hp">${statLine}</span></span>
          <button class="btn" data-idx="${i}">えらぶ</button>
        </div>`;
    }).join('') + `<button class="btn" id="btn-item-target-back">もどる</button>`;

    itemPanelList.querySelectorAll('button[data-idx]').forEach((btn: Element) => {
      btn.addEventListener('click', () => confirmItemTarget(kind, candidates[Number((btn as HTMLElement).dataset.idx)]));
    });
  }
  const backBtn = document.getElementById('btn-item-target-back');
  if (backBtn) backBtn.addEventListener('click', renderItemPanel);
}

/** 対象の味方が決まったら、実際にアイテムを消費して行動をキューに入れる */
function confirmItemTarget(kind: string, target: any): void {
  if (!target || !battleState || !activeFighter) return;
  if (itemPanel) itemPanel.style.display = 'none';
  if (skillPanel) skillPanel.style.display = 'none';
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
async function performPotionHeal(target: any): Promise<void> {
  const fighters: any[] = (typeof (window as any).getAllFighters === 'function') ? (window as any).getAllFighters() : [];
  if (!target || target.hp <= 0) {
    const alive = fighters.filter(f => f.hp > 0);
    if (alive.length === 0) return;
    target = alive.reduce((a, b) => (a.hp / a.maxHp <= b.hp / b.maxHp ? a : b));
  }
  target.hp = Math.min(target.maxHp, target.hp + POTION_HEAL);

  if (typeof (window as any).showAllyModel === 'function') (window as any).showAllyModel(target, true);
  if (typeof (window as any).setBattleCameraMode === 'function') (window as any).setBattleCameraMode('action');
  const potionMesh = (typeof findModelFor === 'function') ? findModelFor(target) : null;
  if (potionMesh && typeof (window as any).spawnHealEffect === 'function') (window as any).spawnHealEffect(potionMesh);
  if (typeof (window as any).showDamagePopup === 'function') (window as any).showDamagePopup(POTION_HEAL, false, true, 'ally');
  updateAllyHpList();

  await wait(500);
}

/** ふっかつのくすりの効果を実行する (対象は openItemTargetSelect で選ばれた味方) */
async function performReviveHeal(target: any): Promise<void> {
  const fighters: any[] = (typeof (window as any).getAllFighters === 'function') ? (window as any).getAllFighters() : [];
  if (!target || target.hp > 0) {
    target = fighters.find(f => f.hp <= 0);
  }
  if (!target) return;

  target.hp = Math.max(1, Math.round(target.maxHp * REVIVE_HEAL_PCT));

  if (typeof (window as any).showAllyModel === 'function') (window as any).showAllyModel(target, true);
  if (typeof (window as any).setBattleCameraMode === 'function') (window as any).setBattleCameraMode('action');
  const reviveMesh = (typeof findModelFor === 'function') ? findModelFor(target) : null;
  if (reviveMesh && typeof (window as any).spawnReviveEffect === 'function') (window as any).spawnReviveEffect(reviveMesh);
  if (typeof (window as any).showDamagePopup === 'function') (window as any).showDamagePopup(target.hp, false, true, 'ally');
  updateAllyHpList();

  if (typeof (window as any).SFX !== 'undefined' && typeof (window as any).SFX.levelUp === 'function') (window as any).SFX.levelUp();
  await wait(600);
}

/**
 * MPのくすりの効果を実行する (対象は openItemTargetSelect で選ばれた味方)。(2026/08/14 追加)
 */
async function performMpPotionHeal(target: any): Promise<void> {
  const fighters: any[] = (typeof (window as any).getAllFighters === 'function') ? (window as any).getAllFighters() : [];
  if (!target || target.hp <= 0) {
    const alive = fighters.filter(f => f.hp > 0);
    if (alive.length === 0) return;
    target = alive.reduce((a, b) => (a.mp / a.maxMp <= b.mp / b.maxMp ? a : b));
  }
  target.mp = target.maxMp || 0;

  if (typeof (window as any).showAllyModel === 'function') (window as any).showAllyModel(target, true);
  if (typeof (window as any).setBattleCameraMode === 'function') (window as any).setBattleCameraMode('action');
  const mpMesh = (typeof findModelFor === 'function') ? findModelFor(target) : null;
  if (mpMesh && typeof (window as any).spawnHealEffect === 'function') (window as any).spawnHealEffect(mpMesh, { color: 0x5a8cff });
  log(`<span style="color:var(--blue);">${target.name}の MPが 全回復した！</span>`);
  updateAllyHpList();

  await wait(500);
}

if (btnItem) {
  btnItem.addEventListener('click', () => {
    if (!battleState || btnItem.disabled || !activeFighter) return;
    if (typeof (window as any).advanceBattleTutorialStep === 'function') {
      (window as any).advanceBattleTutorialStep('#btn-item');
    }
    const showing = itemPanel && itemPanel.style.display === 'block';
    if (showing) {
      if (itemPanel) itemPanel.style.display = 'none';
      if (skillPanel) skillPanel.style.display = 'none';
    } else {
      if (skillPanel) skillPanel.style.display = 'none';
      renderItemPanel();
      if (itemPanel) itemPanel.style.display = 'block';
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
    // 2026/08/18 追加: 初めて「にげる」を押した時に一言だけ教える
    if (typeof (window as any).storyFlags !== 'undefined' && !(window as any).storyFlags.seenTakeoAdviceRun
        && typeof (window as any).STORY !== 'undefined' && (window as any).STORY.takeoAdviceRunToast) {
      (window as any).storyFlags.seenTakeoAdviceRun = true;
      if (typeof (window as any).saveGame === 'function') (window as any).saveGame(false);
      if (typeof (window as any).showToast === 'function') (window as any).showToast((window as any).STORY.takeoAdviceRunToast);
    }
    setActionButtons(false);

    const e = (typeof (window as any).currentEnemy === 'function') ? (window as any).currentEnemy() : null;
    if (!e) { nextActor(); return; }

    // ボスからは絶対に逃げられない
    if (e.isBoss) {
      log('ボスからは にげられない！');
      await wait(1000);
      if (!battleState) return;
      nextActor();
      return;
    }

    turnQueue      = [];
    pendingActions = [];
    queuedFighters = [];
    activeFighter  = null;

    const partyLevels = (typeof (window as any).getAllFighters === 'function')
      ? (window as any).getAllFighters().map((f: any) => f.level || 1) : [1];
    const maxPartyLevel = Math.max(...partyLevels);
    const enemyLevel = Math.max(1, Math.round(e.maxHp / 6 + (e.type ? e.type.atk || 5 : 5) / 2));
    const resistance = Math.min(0.95, (e.type && typeof e.type.fleeResistance === 'number') ? e.type.fleeResistance : 0.35);
    let runChance = 0.82 - resistance * 0.78 + (maxPartyLevel - enemyLevel) * 0.018;
    runChance = Math.max(0.04, Math.min(0.88, runChance));

    log(`パーティ全員で にげだそうと している… (成功率: 約${Math.round(runChance * 100)}%)`);
    await wait(800);
    if (!battleState) return;

    if (Math.random() < runChance) {
      log('うまく にげきれた！');
      const fledEnemy = e;
      setTimeout(() => {
        if (typeof (window as any).pushEnemyAway === 'function') (window as any).pushEnemyAway(fledEnemy);
        endBattle();
      }, 800);
    } else {
      log('にげられなかった！ このラウンドは なにもできない…');
      await wait(1000);
      if (!battleState) return;
      await resolveRound();
    }
  });
}
