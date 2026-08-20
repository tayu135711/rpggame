/* =========================================================
   battle-ui.js — バトル: UIヘルパー・バトル開始/終了・敵の反撃
   (旧 battle.js を分割 / 2026/08/03 リファクタ)
   内容: バトルUI更新ヘルパー, actuallyStartBattle/endBattle,
        ダイヤショップ在庫の確認ダイアログ, 敵の反撃処理
   依存: battle-scene.js, battle-camera.js, battle-effects.js
   読み込み順: ... → battle-effects.js → battle-ui.js → battle-commands.js → ...
========================================================= */

/* ---------------------------------------------------------
   バトルUI ヘルパー
--------------------------------------------------------- */
const overlay        = document.getElementById('battle-overlay');
const battleLog       = document.getElementById('battle-log');
const btnNormalAtk    = document.getElementById('btn-normal-atk');
const btnAllOut       = document.getElementById('btn-all-out');
// 2026/08/14 削除: 「おまかせ」コマンドをUIごと廃止したため btnAuto も撤去
// 2026/08/01 削除: btnElementAtk は属性攻撃コマンド廃止に伴い完全撤去
const btnSkill        = document.getElementById('btn-skill');
const btnCapture      = document.getElementById('btn-capture');
const btnDefend       = document.getElementById('btn-defend');
const btnRun          = document.getElementById('btn-run');
const btnItem         = document.getElementById('btn-item');
const itemPanel       = document.getElementById('item-panel');
const itemPanelList   = document.getElementById('item-panel-list');
const btnItemClose    = document.getElementById('btn-item-close');
// 2026/08/12 追加: とくぎ説明ミニウィンドウ
const skillPanel       = document.getElementById('skill-panel');
const skillPanelNameEl = document.getElementById('skill-panel-name');
const skillPanelDescEl = document.getElementById('skill-panel-desc');
const skillPanelMpEl   = document.getElementById('skill-panel-mp');
const btnSkillUse      = document.getElementById('btn-skill-use');
const btnSkillClose    = document.getElementById('btn-skill-close');
const queueListEl     = document.getElementById('battle-queue-list');
const activeActorLabel = document.getElementById('active-actor-label');
const btnCmdBack      = document.getElementById('btn-cmd-back');

/** このラウンドでまだ行動していないメンバー(行動中のキャラは含まない) */
let turnQueue     = [];
/** 現在コマンド選択中のキャラ */
let activeFighter = null;
let bossReturnScheduled = false;

let battleLogHideTimer = null;
function log(msg) {
  battleLog.innerHTML = msg;
  battleLog.classList.add('visible');
  clearTimeout(battleLogHideTimer);
  battleLogHideTimer = setTimeout(() => {
    battleLog.classList.remove('visible');
  }, 2200);
}

// 2026/07/30 追加: 「戦闘のテンポが速すぎる」との声を受けて、演出の「間」を
// 全体的に伸ばすための倍率。個別のwait(ms)呼び出し側は変更せず、ここ一箇所で調整する。
const BATTLE_PACE_MULT = 1.6;
function wait(ms) { return new Promise(resolve => setTimeout(resolve, ms * BATTLE_PACE_MULT)); }

/** 現在ターゲット中の敵が「つかまえられない」相手(精霊の幻など)かどうか (2026/07/28 追加) */
function isCurrentEnemyUncatchable() {
  const e = (typeof currentEnemy === 'function') ? currentEnemy() : null;
  return !!(e && e.type && e.type.uncatchable);
}

function setActionButtons(enabled) {
  btnNormalAtk.disabled  = !enabled;
  if (btnAllOut) btnAllOut.disabled = !enabled;
  btnSkill.disabled      = !enabled;
  // つかまえるは全体の有効/無効に加えて、残り回数が尽きているか、幻の敵なら常にグレーアウト(2026/07/28 追加)
  btnCapture.disabled    = !enabled || captureUsesLeft <= 0 || isCurrentEnemyUncatchable();
  btnDefend.disabled     = !enabled;
  btnRun.disabled        = !enabled;
  btnItem.disabled       = !enabled;
  if (btnCmdBack) btnCmdBack.disabled = !enabled || queuedFighters.length === 0;
}

let battleTutorialPracticeActive = false;
let battleTutorialStepIndex = 0;

// 2026/08/18 追加: 「こうげき」だけの単発実習だったのを、実戦で覚えられる
// 主要3コマンドを1つずつ実際に押しながら覚える形に拡張(仕様相談の結果)。
// 「とくぎ」はLv.10まで使えないため、この初回戦闘の実習には含めない
// (使えるようになった瞬間に一言トーストを出す形にした。battle-commands.js側)。
// つかまえる/総攻撃/にげる・もどるも同様、初めて押した時にトーストのみ表示する。
const BATTLE_TUTORIAL_STEPS = [
  { selector: '#btn-normal-atk', label: 'ここを押してみよう', hint: '実習：「こうげき」は MPを使わない基本攻撃だ。押してみよう' },
  { selector: '#btn-item',       label: 'ここを押してみよう', hint: '実習：「アイテム」は きずぐすりなどを使うコマンドだ。押してみよう' },
  { selector: '#btn-defend',     label: 'ここを押してみよう', hint: '実習：「ぼうぎょ」は そのターンのダメージを軽くする。押してみよう' },
];

/** ステージ1の最初の戦闘で、主要4コマンドを1つずつ実際に押してもらう。 */
function startBattleTutorialPractice() {
  battleTutorialPracticeActive = true;
  battleTutorialStepIndex = 0;
  showBattleTutorialStep();
}

/** 現在のステップに応じてヒント表示・カーソル・ボタン有効/無効を更新する。 */
function showBattleTutorialStep() {
  const step = BATTLE_TUTORIAL_STEPS[battleTutorialStepIndex];
  if (!step) { finishBattleTutorialPractice(); return; }
  const hint = document.getElementById('battle-tutorial-hint');
  if (hint) {
    hint.textContent = step.hint;
    hint.style.display = 'block';
  }
  setActionButtons(false);
  const targetBtn = document.querySelector(step.selector);
  if (targetBtn) targetBtn.disabled = false;
  if (typeof updateTakeoTutorialCursor === 'function') {
    updateTakeoTutorialCursor({ tutorialTarget: step.selector, tutorialCursorLabel: step.label });
  }
}

/**
 * コマンドボタンのクリックハンドラから呼ぶ。今の実習ステップが対象の
 * ボタンと一致していれば次のステップへ進める(一致しなければ何もしない=false)。
 * @returns {boolean} 実習の対象ボタンだった場合はtrue
 */
function advanceBattleTutorialStep(selector) {
  if (!battleTutorialPracticeActive) return false;
  const step = BATTLE_TUTORIAL_STEPS[battleTutorialStepIndex];
  if (!step || step.selector !== selector) return false;
  battleTutorialStepIndex += 1;
  // 2026/08/18 修正: 「アイテム」はパネルを開くだけでラウンドが進まないため、
  // ラウンド解決(nextActor経由)を待たず、ここで即座に次のステップの表示へ
  // 切り替える(「こうげき」「ぼうぎょ」は直後にqueueAction→setActionButtons(false)
  // が走るが、その後nextActor()で改めて同じ内容が表示されるだけなので問題ない)。
  if (battleTutorialStepIndex >= BATTLE_TUTORIAL_STEPS.length) {
    finishBattleTutorialPractice();
  } else {
    showBattleTutorialStep();
  }
  return true;
}

function finishBattleTutorialPractice() {
  if (!battleTutorialPracticeActive) return;
  battleTutorialPracticeActive = false;
  const hint = document.getElementById('battle-tutorial-hint');
  if (hint) hint.style.display = 'none';
  if (typeof hideTakeoTutorialCursor === 'function') hideTakeoTutorialCursor();
  if (typeof storyFlags !== 'undefined') storyFlags.seenTakeoBattlePractice = true;
  if (typeof saveGame === 'function') saveGame(false);
  showToast('いいぞ！ いまの操作が、戦闘の基本だ！');
  setActionButtons(true);
}
window.startBattleTutorialPractice = startBattleTutorialPractice;
window.advanceBattleTutorialStep = advanceBattleTutorialStep;

/** 行動中キャラのコマンドボタン・行動キュー表示を更新する */
function updateCommandUI() {
  if (!activeFighter) return;

  activeActorLabel.textContent = `▶ ${activeFighter.name} の ばん`;
  // 戻るボタンは現在の状態で有効かどうか（既に何かをキューに入れている場合に有効）
  if (btnCmdBack) btnCmdBack.disabled = queuedFighters.length === 0;

  const isTrainer = !!activeFighter.isTrainer;

  // 2026/08/01 修正(UX改善): 以前はコマンドごとにstyle.display='none'/'flex'を切り替えていたため、
  // 行動中のキャラが変わるたびにボタンの並びがガタガタ動いて操作しづらいという指摘があった。
  // 今後は全ボタンを常にdisplay:flexのまま固定位置に置き、「今は選べない」を disabled(グレーアウト)
  // だけで表現する。表示/非表示の切り替えは一切しない。

  // 総攻撃: 自分を含めて、このラウンドでまだ行動していない仲間が2人以上いる時だけ選べる
  // (2026/08/01 追加)
  if (btnAllOut) {
    const remainingActors = 1 + turnQueue.length; // activeFighter自身 + まだ行動していない仲間
    const canAllOut = remainingActors >= 2;
    btnAllOut.disabled = !canAllOut;
    btnAllOut.title = canAllOut ? '' : 'ほかに まだ行動していない仲間がいる時だけ使えるよ';
  }



  // つかまえる: プレイヤー(トレーナー)専用。仲間の番の時は常にグレーアウトして表示だけ残す
  const captureTextEl = document.getElementById('capture-text');
  const uncatchable = isCurrentEnemyUncatchable();
  if (!isTrainer) {
    if (captureTextEl) captureTextEl.textContent = 'つかまえる';
    btnCapture.title = 'なかまは つかまえられないよ';
    btnCapture.classList.add('mp-short');
    btnCapture.disabled = true;
  } else if (uncatchable) {
    // 精霊の分身などは幻なので、そもそも「つかまえる」を選べないことを明示する(2026/07/28 追加)
    if (captureTextEl) captureTextEl.textContent = 'つかまえられない';
    btnCapture.title = 'まぼろしの相手は つかまえられない';
    btnCapture.classList.add('mp-short');
    btnCapture.disabled = true;
  } else {
    // 残り回数をボタンに表示(2026/07/28 追加: 0になったらグレーアウトはsetActionButtons側で処理)
    if (captureTextEl) captureTextEl.textContent = `つかまえる×${captureUsesLeft}`;
    btnCapture.title = '';
    btnCapture.classList.toggle('mp-short', captureUsesLeft <= 0);
    btnCapture.disabled = captureUsesLeft <= 0;
  }

  // とくぎ (全キャラ共通レベルで解放。2026/07/27 修正: MPコスト表示とMP不足時のグレーアウトを追加)
  const skillReady = (activeFighter.level || 1) >= SKILL_UNLOCK_LEVEL;
  if (skillReady) {
    const skill = (typeof getFighterSkillInfo === 'function') ? getFighterSkillInfo(activeFighter) : ELEMENT_SKILLS[activeFighter.element];
    const mpCost = (skill && skill.mpCost) || 0;
    const notEnoughMp = (activeFighter.mp || 0) < mpCost;
    // 2026/08/01 修正: 属性ごとに色が変わるのをやめて全キャラ共通の skill-btn に統一
    btnSkill.className = 'btn cmd skill-btn' + (notEnoughMp ? ' mp-short' : '');
    // 2026/08/01 修正: 「アースクラッシュ (MP24)」のように長いスキル名+コストだと
    // 108px幅のボタンでは読めない形にはみ出していたため、本文は「とくぎ」固定にする。
    // スキルの正式名・MPコストはホバー時のtitleと、使用時のバナー表示(showSkillBanner)で分かる
    document.getElementById('skill-text').textContent = 'とくぎ';
    btnSkill.title = skill ? `${skill.name} (MP${mpCost})` : '';
    btnSkill.disabled = notEnoughMp;
  } else {
    // Lv未到達で まだとくぎが使えない (2026/08/01 修正: 消すのではなくグレーアウトのみにする)
    btnSkill.className = 'btn cmd skill-btn mp-short';
    document.getElementById('skill-text').textContent = 'とくぎ';
    btnSkill.title = `Lv.${SKILL_UNLOCK_LEVEL}で 使えるようになるよ`;
    btnSkill.disabled = true;
  }

  // キューリストの更新 (行動中キャラ → これから行動するキャラの順)
  // 2026/08/03 修正: イニシャル文字表示 → キャラアイコン画像表示に変更
  queueListEl.innerHTML = '';
  const upcoming = [activeFighter, ...turnQueue];
  upcoming.forEach((f, i) => {
    const item = document.createElement('div');
    item.className = 'queue-item';
    if (i === 0) item.classList.add('active');
    item.style.backgroundColor = '#' + f.color.toString(16).padStart(6, '0');
    item.title = f.name;
    const img = document.createElement('img');
    img.className = 'queue-item-icon';
    img.src = getFighterIconUrl(f);
    img.alt = f.name;
    item.appendChild(img);
    queueListEl.appendChild(item);
  });
  // queuedFighters を視覚的に示す（小さいスタック表示）
  const queuedStackEl = document.getElementById('queued-stack');
  if (queuedStackEl) {
    queuedStackEl.innerHTML = queuedFighters.map(f =>
      `<div class="queued-chips" title="${escapeHtml(f.name)}"><img class="queued-chips-icon" src="${getFighterIconUrl(f)}" alt="${escapeHtml(f.name)}"></div>`
    ).join('');
  }
}

function updateHpBar() {
  const e = currentEnemy();
  if (!e) return;
  // 2026/08/11 修正: 「敵のHPは数字で見せず、緑のバーだけ見えるようにしてほしい」という
  // 要望を受けて、数字テキスト(#enemy-hp-text)の更新をやめた。要素自体はCSS側で非表示にしている
  // (もし将来また数字を出したくなった場合に備え、要素・DOM構造は残したまま中身だけ空にする)。
  const hpTextEl = document.getElementById('enemy-hp-text');
  if (hpTextEl) hpTextEl.textContent = '';
  const pct = Math.max(0, e.hp / e.maxHp);
  const bar = document.getElementById('enemy-hpbar');
  bar.style.width = (pct * 100) + '%';
  bar.className   = 'hpbar-inner' + (pct < 0.25 ? ' critical' : pct < 0.5 ? ' low' : '');
  document.getElementById('enemy-name').textContent =
    e.type.name + (e.isBoss ? '(ボス)' : '') + (e.isPhase2 ? '(真の姿)' : '');

  // 2026/08/11 追加: ボスの第2形態(フォームチェンジ)の発動チェック。
  // battleStateにいる全ての敵について、HPが設定しきい値を下回った瞬間に一度だけ発動する。
  if (battleState && battleState.enemies) {
    battleState.enemies.forEach(en => { if (en.alive !== false) maybeTriggerBossPhase2(en); });
  }
  // 敵が2体以上のときは、下の「こうどうじゅん」横のミニHP行(enemy-target-row)と
  // 情報が重複してしまうため、上の大きなHPバーは敵が1体のときだけ表示する
  // (2026/07/30 追加: HPバーが2つ表示されて見づらいとの指摘を受けて修正)
  const enemyHpFloatEl = document.getElementById('enemy-hp-float');
  if (enemyHpFloatEl) {
    enemyHpFloatEl.style.display = (battleState && battleState.enemies.length > 1) ? 'none' : 'block';
  }
  updateEnemyTargetRow();

  // 敵モデルのターゲット表示が残っている場合、HPが尽きたら解除する
  enemyBattleModels.forEach((m, i) => {
    if (!m) return;
    if (battleState && battleState.enemies[i]) return;
    // その敵がいなくなったらリセット
    m.userData.isTargeted = false;
    m.scale.set(m.userData.baseScale || 1, m.userData.baseScale || 1, m.userData.baseScale || 1);
  });
}

/** 敵が複数いるときに、狙う相手を選べる小さなターゲット行を表示する (2026/07/25 追加) */
function updateEnemyTargetRow() {
  const row = document.getElementById('enemy-target-row');
  if (!row || !battleState) return;
  if (battleState.enemies.length <= 1) {
    row.style.display = 'none';
    row.innerHTML = '';
    return;
  }
  row.style.display = 'flex';
  row.innerHTML = battleState.enemies.map((e, i) => {
    const pct = Math.max(0, e.hp / e.maxHp) * 100;
    return `
      <div class="enemy-target-chip${i === battleState.targetIdx ? ' active' : ''}" data-idx="${i}">
        <div class="enemy-target-name">${e.type.name}</div>
        <div class="hpbar-outer mini"><div class="hpbar-inner" style="width:${pct}%"></div></div>
      </div>`;
  }).join('');
  row.querySelectorAll('.enemy-target-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      const idx = parseInt(chip.dataset.idx, 10);
      if (battleState.enemies[idx] && battleState.enemies[idx].hp > 0) {
        battleState.targetIdx = idx;
        battleState.isLockedOn = true; // 2026/08/06 追加: 明示的にロックオンした状態にする(総攻撃でも固定される)
        updateHpBar();
        // 強調用のターゲットリング（もしモデルがあれば）
        enemyBattleModels.forEach((m, mi) => {
          if (!m) return;
          if (mi === idx) {
            m.userData.isTargeted = true;
            // 小さなスケール強調
            m.scale.set((m.userData.baseScale || 1) * 1.06, (m.userData.baseScale || 1) * 1.06, (m.userData.baseScale || 1) * 1.06);
          } else {
            m.userData.isTargeted = false;
            m.scale.set(m.userData.baseScale || 1, m.userData.baseScale || 1, m.userData.baseScale || 1);
          }
        });
      }
    });
  });
}

function updateAllyHpList() {
  const el = document.getElementById('ally-hp-list');
  const fighters = getAllFighters();
  el.innerHTML = fighters.map(f => {
    const pct = Math.max(0, f.hp / f.maxHp);
    const hpPct = Math.round(pct * 100);
    const hpNum = Math.max(0, Math.ceil(f.hp));
    // 2026/07/27 修正: 元々「AP」というプレースホルダー表示だったが、
    // とくぎ用のMP制を追加したのでそのまま流用する形にした
    const apVal = (typeof f.mp === 'number') ? f.mp : ((typeof f.ap === 'number') ? f.ap : ((typeof f.sp === 'number') ? f.sp : 0));
    // Detect MP max from data if available (maxMp/apMax/maxAp), otherwise fallback to 10
    const apMax = (typeof f.maxMp === 'number') ? f.maxMp : ((typeof f.apMax === 'number') ? f.apMax : ((typeof f.maxAp === 'number') ? f.maxAp : 10));
    const apPct = Math.min(100, Math.round((apMax > 0 ? (apVal / apMax) : 0) * 100));
    const faintedCls = f.hp <= 0 ? ' fainted' : '';
    const activeCls = (activeFighter && activeFighter === f) ? ' active' : '';
    const levelHtml = f.level ? `<div class="ally-card-level">Lv.${f.level}</div>` : '';
    const freshDot = (typeof getFreshnessDotHtml === 'function') ? getFreshnessDotHtml(f) : '';
    return `
      <div class="ally-card${faintedCls}${activeCls}" data-name="${escapeHtml(f.name)}">
        <div class="ally-card-left">
          <div class="ally-card-icon-wrap" style="position:relative;"><img class="ally-card-icon" src="${getFighterIconUrl(f)}" alt="${escapeHtml(f.name)}">${freshDot}</div>
          ${levelHtml}
        </div>
        <div class="ally-card-body">
          <div class="ally-card-name">${escapeHtml(f.name)}</div>
          <div class="hp-row">
            <div class="hp-label">HP</div>
            <div class="hpbar-outer small"><div class="hpbar-inner ${hpPct < 25 ? 'critical' : hpPct < 50 ? 'low' : ''}" style="width:${hpPct}%"></div></div>
            <div class="hp-num">${hpNum}</div>
          </div>
          <div class="ap-row">
            <div class="ap-label">MP</div>
            <div class="ap-bar-outer"><div class="ap-inner" style="width:${apPct}%"></div></div>
            <div class="ap-val">${Math.floor(apVal)}</div>
          </div>
        </div>
      </div>`;
  }).join('');
}

function updateBattleHeader() {
  const topBonus = document.getElementById('battle-top-bonus');
  if (!topBonus) return;
  const stage = (typeof STAGES !== 'undefined' && typeof currentStageNo === 'number')
    ? STAGES.find(s => s.no === currentStageNo)
    : null;
  const stageName = stage ? stage.name : 'ステージ';
  const chips = [
    `${stageName}`,
    'けいけんち +0%',
    'ゴールド +0%',
    'ドロップ +0%'
  ];
  topBonus.innerHTML = chips.map(text => `<div class="battle-bonus-chip">${escapeHtml(text)}</div>`).join('');
}

// small helper: escape simple HTML in names
function escapeHtml(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }


function findModelFor(fighter) {
  return allyModels.find(m => m.userData.fighter === fighter);
}

/* ---------------------------------------------------------
   バトル開始・終了
--------------------------------------------------------- */
function startBattle(enemy) {
  // ボス戦は開始前に一言、会話を挟む (初回のみ。2026/07/26 追加)
  if (enemy.isBoss && typeof getBossIntroLines === 'function') {
    const lines = getBossIntroLines(currentStageNo);
    if (lines && typeof showDialogueOnce === 'function') {
      triggerStoryBattleCutscene(currentStageNo, 'intro');
      pushPlayerAwayFromEnemy(enemy, 3.0); // 2026/07/30 追加: 会話中にモデルと重ならないよう距離を取る
      showDialogueOnce(`seenBossIntro_stage${currentStageNo}`, lines, () => actuallyStartBattle(enemy));
      return;
    }
  }
  // 2026/08/17 修正(バグ): 以前はここ(戦闘開始"前"のフィールド画面)で「タケオが
  // ボタンを指しながら説明する」演出をしていたが、その時点では #btn-normal-atk 等の
  // 戦闘UIがまだ display:none で存在しないため、指マークが一度も表示されずに
  // セリフだけが流れる状態になっていた。実際にボタンが画面に出てから説明するよう、
  // 先に actuallyStartBattle() でバトル画面を開き、その後で説明を挟む形に変更する。
  actuallyStartBattle(enemy);

  const seenFirstBattleAdvice = typeof storyFlags !== 'undefined' && storyFlags.seenTakeoFirstBattleAdvice;
  if (!enemy.isBoss && !seenFirstBattleAdvice && typeof STORY !== 'undefined' && STORY.takeoFirstBattleAdvice && typeof showDialogueOnce === 'function') {
    setActionButtons(false); // 説明が終わるまで誤操作できないようにする
    showDialogueOnce('seenTakeoFirstBattleAdvice', STORY.takeoFirstBattleAdvice, () => {
      startBattleTutorialPractice();
    });
  }
}

/**
 * ボス前後の短いインゲームカットシーン演出。
 * 長い動画を挟まず、画面フラッシュとカメラの揺れだけで「場面が切り替わった」感を出す。
 */
function triggerStoryBattleCutscene(stageNo, phase = 'intro') {
  const colors = {
    4: '#142b45', 5: '#54c9ff', 9: '#24101b',
    11: '#332516', 12: '#1b2b1d', 13: '#6f3047',
  };
  const color = colors[stageNo] || '#252033';
  // 2026/08/18 追加: 演出の頭で一瞬BGMを止めて「場面が切り替わった」静寂を作る。
  // intro: フラッシュに合わせてボスBGMを頭から鳴らし直す(ビートが落ちる感じ)。
  // victory: あえて鳴らし直さず、勝利セリフの間は無音のまま → セリフが終わって
  //          unlockNextStageAndSave()のステージクリアBGMが流れた瞬間の余韻を強める。
  if (typeof stopBgm === 'function') stopBgm();
  if (phase === 'intro' && typeof playBgm === 'function' && typeof getBossBgm === 'function') {
    const resumeBossBgm = () => playBgm(getBossBgm(stageNo));
    if (typeof scopedStoryTimeout === 'function') {
      scopedStoryTimeout(resumeBossBgm, 300);
    } else {
      setTimeout(resumeBossBgm, 300);
    }
  }
  if (typeof triggerBattleFlash === 'function') {
    triggerBattleFlash(color, phase === 'victory' ? 0.5 : 0.32);
  }
  if (typeof triggerCameraShake === 'function') {
    triggerCameraShake(phase === 'victory' ? 0.18 : 0.08);
  }
  if (typeof showToast === 'function' && phase === 'intro') {
    const labels = { 4: '荒波の向こうから、カニ軍団が現れた…', 5: '海の精霊が試練を始める…', 9: '深海の王が、玉座から立ち上がる…', 11: 'おにぎりロードが挑戦状を掲げた…', 12: '森の奥で、タケオの記憶がざわめく…', 13: '夕焼けの祭壇で、記憶の影が目を覚ます…' };
    if (labels[stageNo]) showToast(labels[stageNo]);
  }
}

/**
 * ボスとの会話演出の前に、プレイヤーをボスから一定距離だけ引き離す。
 * (2026/07/30 追加: エンカウント距離が近いままだと、会話ウィンドウ表示中に
 *  カメラとボスモデルが重なって見づらくなるため)
 * 壁にぶつからない範囲でだけ後退させ、無理な場合はその場にとどまる。
 */
function pushPlayerAwayFromEnemy(enemy, distance) {
  if (typeof player === 'undefined' || !enemy || !enemy.mesh) return;
  const dx = player.position.x - enemy.mesh.position.x;
  const dz = player.position.z - enemy.mesh.position.z;
  const dist = Math.hypot(dx, dz) || 0.001;
  const dirX = dx / dist;
  const dirZ = dz / dist;
  const targetX = enemy.mesh.position.x + dirX * distance;
  const targetZ = enemy.mesh.position.z + dirZ * distance;
  if (typeof collidesWithWalls !== 'function' || !collidesWithWalls(targetX, targetZ, 0.4)) {
    player.position.x = targetX;
    player.position.z = targetZ;
    if (typeof player.rotation !== 'undefined') {
      player.rotation.y = Math.atan2(-dirX, -dirZ); // ボスの方を向かせる
    }
  }
}

function actuallyStartBattle(enemy) {
  // 2026/07/31 修正(バグ): 技を発動中に戦闘が終了すると、まれに演出のカメラロックや
  // バナー表示がリセットされないまま残ってしまい、次の戦闘に入った瞬間に
  // 前の技の演出(カメラの寄り・バナー・光条バースト)が一瞬映ってしまうことがあった。
  // 原因を1つずつ潰すより、戦闘開始時に演出系の状態を必ずクリーンな状態へ戻す方が確実なため、
  // ここでまとめてリセットする。
  battleActionVariant      = 'default';
  battleCameraActionLocked = false;
  skillFocusCasterModel    = null;
  if (skillBannerEl) skillBannerEl.classList.remove('show');
  if (skillBurstEl)  skillBurstEl.classList.remove('show');
  if (damagePopupContainer) damagePopupContainer.innerHTML = ''; // 表示待ちのダメージ数値も持ち越さない

  // ステージ4・9はボス戦だけ、タケオが一時的にゲスト参戦する
  // (2026/07/28 追加、2026/08/06 修正: ステージ9のカニロード戦にも対応)
  // ステージ1は「クリアするまでずっと同行している」設定のため、ボス戦に限らず全戦闘に参戦させる
  // (2026/08/14 修正: 以前はステージ1もボス戦限定になっていて、道中の雑魚戦にタケオが
  //  いないのは同行設定と矛盾していた。stage1BossVictoryで離脱するので、そのフラグが立つまでを対象にする)
  // 2026/08/14 追加: 既に(釣りで)恒久的な仲間になっている場合は、party側に本人がいるので
  // ゲスト枠には出さない(二重に出てしまうのを防止)
  const takeoAlreadyPermanent = typeof takeoRecruited !== 'undefined' && takeoRecruited;
  const takeoStillTaggingAlongStage1 = currentStageNo === 1 && !takeoAlreadyPermanent &&
    !(typeof storyFlags !== 'undefined' && storyFlags.seenBossVictory_stage1);
  if (typeof buildTakeoGuestFighter === 'function' &&
      ((enemy.isBoss && (currentStageNo === 4 || currentStageNo === 9) && !takeoAlreadyPermanent) || takeoStillTaggingAlongStage1)) {
    takeoGuestActive = true;
    takeoFighter = buildTakeoGuestFighter();
  } else {
    takeoGuestActive = false;
  }
  // ステージ13ではスイートポテト本人を操作可能なゲストとして必ず戦闘に参加させる。
  // ボス撃破後に正式加入させるため、パーティ満員でもこの章では一時枠を使う。
  const sweetPotatoAlreadyPermanent = typeof party !== 'undefined' && party.some(f => f.isSweetPotatoAlly);
  if (currentStageNo === 13 && !sweetPotatoAlreadyPermanent && typeof buildSweetPotatoGuestFighter === 'function') {
    sweetPotatoGuestActive = true;
    sweetPotatoFighter = buildSweetPotatoGuestFighter();
    if (typeof markMonsterDiscovered === 'function') markMonsterDiscovered('スイートポテト');
  } else {
    sweetPotatoGuestActive = false;
    sweetPotatoFighter = null;
  }
  const group = buildEncounterGroup(enemy);
  // 2026/08/04 追加: 出会っただけでも図鑑にシルエット登録する(17シート No.2)
  if (typeof markMonsterDiscovered === 'function') {
    group.forEach(e => markMonsterDiscovered(e.type.name));
  }
  battleState = { enemies: group, targetIdx: 0, isLockedOn: false }; // 2026/08/06: 初期状態はロックオンなし
  pendingActions = [];
  bossReturnScheduled = false;
  // 「つよくなった！」演出画面用の集計を、新しい戦闘のたびにリセットする (2026/08/03 追加)
  if (typeof levelUpResultsQueue !== 'undefined') levelUpResultsQueue = [];
  // 図鑑新規登録演出のキューも同様に新しい戦闘のたびリセットする (2026/08/06 追加)
  if (typeof pendingDexNewRegistrations !== 'undefined') pendingDexNewRegistrations = [];
  // 状態異常のリセット (前回のバトルの束縛・攻撃力低下を持ち越さない)
  getAllFighters().forEach(f => {
    f.atkDebuffMult = 1; f.atkDebuffTurns = 0; f.bound = false;
    f.critBuffPct = 0; f.critBuffTurns = 0;
  });
  group.forEach(e => { e.atkDebuffMult = 1; e.atkDebuffTurns = 0; e.bound = false; });

  document.getElementById('battle-title').textContent = enemy.isBoss
    ? `ボスが たちふさがった！ ${enemy.type.name}`
    : (group.length > 1
        ? `やせいの ${enemy.type.name} たちが ${group.length}ひき あらわれた！`
        : `やせいの ${enemy.type.name} があらわれた！`);
  document.getElementById('enemy-name').textContent =
    enemy.type.name + (enemy.isBoss ? '(ボス)' : '');
  log('戦闘開始！');
  if (typeof SFX !== 'undefined') (enemy.isBoss ? SFX.bossAppear() : SFX.menu());
  // 通常戦闘は専用BGMに切り替える(ボス戦は既にボスの間でボスBGMが鳴っているのでそのまま)
  if (!enemy.isBoss && typeof playBgm === 'function') playBgm(BGM_PATHS.battle);
  overlay.style.display = 'flex';
  resizeBattleCanvas();
  // 2026/07/28 修正(重大バグ): フィールド探索用の「パーティ早見パネル」(#party-panel)が
  // 戦闘開始時に隠されておらず、バトル画面の右側にずっと重なって表示され続けていた。
  const fieldPartyPanel = document.getElementById('party-panel');
  if (fieldPartyPanel) fieldPartyPanel.style.display = 'none';

  // 2026/08/12 追加(バグ): スマホ探索用のdpad・「はなす」ボタン(#mobile-controls/#mobile-action)が
  // 戦闘開始時に隠されておらず、バトルのコマンドボタン列の裏に重なったまま表示・タップ判定が
  // 残っていた(「戦闘画面のスマホ版もできているか確認して」との指摘で発見)。他の画面
  // (ショップ・ステージ選択等)と同様、戦闘中も隠す。
  const battleMobileControls = document.getElementById('mobile-controls');
  const battleMobileAction   = document.getElementById('mobile-action');
  if (battleMobileControls) battleMobileControls.style.display = 'none';
  if (battleMobileAction)   battleMobileAction.style.display = 'none';
  
  // 背景更新
  updateBattleBackground();
  
  // 2026/08/02 修正: 「battleScaleの数値」からカメラ引き量を逆算する方式は、
  // モデルの実際の縦横比までは考慮できず、今後追加される敵の形状次第では
  // 同じ問題(全身が見切れる)が再発しかねない。placeBattleModels()を先に呼んで
  // 実際にシーンへ置いたメッシュのTHREE.Box3から高さを実測し、その値からカメラを引く。
  placeBattleModels();
  const sizePullback = computeSizePullbackFromEnemyBounds();
  updateIdleCameraForEnemyCount(battleState.enemies.length, getAllFighters().length, sizePullback);
  updateActionCameraForEnemyScale(sizePullback); // ボス戦の時だけ、攻撃演出用カメラも追加で引く
  // 最初のコマンド選択時は全員が映るようにカメラを引いて表示する
  battleJustStarted = true;
  setBattleCameraMode('action');
  // 入場ズームイン演出
  triggerEnemyEnterAnimation();
  updateHpBar();
  updateAllyHpList();
  updateBattleHeader();
  startRound();
  // 2026/08/17 修正: 実演練習(startBattleTutorialPractice)の呼び出しは startBattle() 側の
  // 会話完了コールバックに一本化した(以前はここでも条件を見て呼んでいたが、会話の
  // 表示タイミングをバトル画面が開いた後ろに変更したことで、二重発火の芽になるため削除)。
}

/** このラウンドで全員が選んだ行動 (実行はまだ) — 2026/07/25 追加: 全員選択後に素早さ順で一斉実行するため */
let pendingActions = [];
let queuedFighters = []; // プレイヤーがコマンドを選んだ順に積むスタック（戻る操作で使う）;

/**
 * コマンドを1つキューに積んで、次のなかまのコマンド選択に進む。
 * 全員選び終わったら resolveRound() が呼ばれて一斉に実行される。
 */
function queueAction(fighter, run, opts = {}) {
  setActionButtons(false);
  // pendingActions に行動を保存する際に fighter 参照も保持しておく
  pendingActions.push({ fighter, speed: getSpeed(fighter), run, isDefend: !!opts.isDefend });
  queuedFighters.push(fighter);
  nextActor();
}

/** 直前にキューに入れた行動を取り消して、前のキャラへ戻す (UIの「もどる」ボタン用) */
function undoLastQueuedAction() {
  if (queuedFighters.length === 0) return;
  // pendingActionsは同順で積まれているはずなので末尾を取り除く
  const lastAction = pendingActions.pop();
  const lastFighter = queuedFighters.pop();

  // 2026/07/28 修正(重大バグ): 今まではここで lastFighter を turnQueue の先頭に
  // 戻した上で activeFighter にも設定していたため、その後 queueAction() → nextActor()
  // で turnQueue からもう一度 lastFighter が取り出されてしまい、同じキャラが
  // 2回連続で行動できてしまっていた。さらに、「もどる」を押した時点で選択中だった
  // (まだ行動を確定していない)キャラが turnQueue のどこにも戻されず、
  // そのラウンドから完全に消えてしまう問題もあった。
  //
  // 正しくは: 選択中だったキャラ(あれば)を turnQueue の先頭に戻し、
  // 直前に確定したキャラ(lastFighter)は turnQueue には入れず activeFighter にだけ
  // 設定して再選択させる(再選択後は queueAction() が改めて次のキャラへ進めてくれる)。
  if (activeFighter && activeFighter !== lastFighter) {
    turnQueue.unshift(activeFighter);
  }
  activeFighter = lastFighter;

  hideAllAllyModels();
  showAllyModel(activeFighter, true);
  setBattleCameraMode('action');
  setActionButtons(true);
  updateCommandUI();
}

if (btnCmdBack) {
  btnCmdBack.addEventListener('click', () => {
    undoLastQueuedAction();
  });
}

/** 新しいラウンドを開始する (パーティ全員の行動キューを組み直す) */
function startRound() {
  if (!battleState) return;
  // 前ラウンドで発動した「ぼうぎょ」の効果はここでリセットする
  // (敵の反撃 → finishEnemyTurn → startRound の順で呼ばれるため、
  //  防御の効果が実際に使われた"後"にリセットされる)
  getAllFighters().forEach(f => { f.defending = false; });
  turnQueue = getAllFighters().filter(f => f.hp > 0);
  // ラウンド開始時は queuedFighters をクリアしておく
  queuedFighters = [];
  nextActor();
}

/** キューから次のキャラを取り出してコマンド選択を促す。全員選び終わったら resolveRound() へ */
function nextActor() {
  if (!battleState) return;
  if (turnQueue.length === 0) {
    resolveRound();
    return;
  }
  const f = turnQueue.shift();
  if (f.bound) {
    log(`${f.name} は からみつかれて うごけない！`);
    f.bound = false;
    nextActor();
    return;
  }
  activeFighter = f;
  hideAllAllyModels();

  // タケオ(ゲストNPC)は操作させず、自動で通常こうげきを行う (2026/07/28 追加)
  if (f.isGuestNPC) {
    setBattleCameraMode('idle');
    itemPanel.style.display = 'none';
    if (typeof skillPanel !== 'undefined' && skillPanel) skillPanel.style.display = 'none';
    setActionButtons(false);
    queueAction(f, () => executeSingleAttack(f, null));
    return;
  }

  // バトル開始直後の最初の選択ではカメラを引いたままにする
  if (battleJustStarted) {
    setBattleCameraMode('action');
    battleJustStarted = false;
  } else {
    setBattleCameraMode('idle');
  }
  itemPanel.style.display = 'none';
    if (typeof skillPanel !== 'undefined' && skillPanel) skillPanel.style.display = 'none';
  setActionButtons(true);
  updateCommandUI();
  // 2026/08/18 追加: 実習中(battleTutorialPracticeActive)にラウンドが進んで
  // ここに戻ってきた場合、上のsetActionButtons(true)で全ボタンが解放されて
  // しまうので、現在の実習ステップの表示(次に押すべきボタンだけ有効)へ戻す。
  if (battleTutorialPracticeActive && typeof showBattleTutorialStep === 'function') {
    showBattleTutorialStep();
  }
}

/* ---------------------------------------------------------
   ダイヤショップの在庫アイテムをその場で使うか確認するダイアログ
   (2026/08/02 追加。捕獲保険・敗北救済の両方で共用する汎用パーツ)
--------------------------------------------------------- */
const diamondConfirmPanelEl = document.getElementById('diamond-confirm-panel');
const diamondConfirmTitleEl = document.getElementById('diamond-confirm-title');
const diamondConfirmDescEl  = document.getElementById('diamond-confirm-desc');
const btnDiamondConfirmYes  = document.getElementById('btn-diamond-confirm-yes');
const btnDiamondConfirmNo   = document.getElementById('btn-diamond-confirm-no');
let diamondConfirmResolve = null;
let diamondConfirmWatchdog = null; // 2026/08/11 追加(重大バグ修正): 下記参照

/**
 * 2026/08/11 修正(重大バグ): 「つかまえる」失敗時に「もういっかい！」の確認ダイアログを
 * 開いたまま何らかの理由(パネル要素が見つからない・ボタンのクリックが何らかの事情で
 * 届かない等)でユーザーの回答を受け取れなかった場合、executeCapture() が
 * `await confirmDiamondPrompt(...)` の行で永遠に停止し、以後ラウンドの残りの行動は
 * おろか次のコマンド選択にも進めず、ボタンが全てグレーアウトしたまま何を押しても
 * 反応が無い「フリーズ」状態になってしまうバグがあった。
 *
 * 対策:
 *  1) 確認要素が見つからない場合は Promise を作らずその場で false を返す
 *     (ダイアログを出せないなら「使わない」扱いにして進行を止めない)
 *  2) 前回の確認がまだ残っていた場合は、新しいダイアログを出す前にそれを
 *     false で解決してから上書きする(解決されないPromiseを作って
 *     取り残す=フリーズの原因になっていた)
 *  3) 万一ボタンのクリックが何らかの理由で処理系に届かなくても、
 *     一定時間(20秒)で自動的に「使わない」を選んだことにして進行を止めない
 *     セーフティ用のwatchdogタイマーを追加
 */
function confirmDiamondPrompt(title, desc) {
  if (!diamondConfirmPanelEl || !btnDiamondConfirmYes || !btnDiamondConfirmNo) {
    // ダイアログ自体が出せない環境なら「使わない」扱いにして、ここで止まらないようにする
    return Promise.resolve(false);
  }
  // 前の確認が未解決のまま残っていたら、フリーズの元になる前にここで片付ける
  if (diamondConfirmResolve) {
    const prev = diamondConfirmResolve;
    diamondConfirmResolve = null;
    if (diamondConfirmWatchdog) { clearTimeout(diamondConfirmWatchdog); diamondConfirmWatchdog = null; }
    prev(false);
  }
  return new Promise(resolve => {
    diamondConfirmResolve = resolve;
    diamondConfirmTitleEl.textContent = title;
    diamondConfirmDescEl.textContent  = desc;
    diamondConfirmPanelEl.style.display = 'block';
    // セーフティネット: 何らかの理由でクリックが処理されなくても、20秒後には
    // 自動的に「使わない」を選んだことにして、ゲームが永久に止まらないようにする
    diamondConfirmWatchdog = setTimeout(() => {
      diamondConfirmWatchdog = null;
      if (diamondConfirmPanelEl) diamondConfirmPanelEl.style.display = 'none';
      const r = diamondConfirmResolve; diamondConfirmResolve = null;
      if (r) r(false);
    }, 20000);
  });
}
if (btnDiamondConfirmYes) {
  btnDiamondConfirmYes.addEventListener('click', () => {
    if (diamondConfirmPanelEl) diamondConfirmPanelEl.style.display = 'none';
    if (diamondConfirmWatchdog) { clearTimeout(diamondConfirmWatchdog); diamondConfirmWatchdog = null; }
    const r = diamondConfirmResolve; diamondConfirmResolve = null;
    if (r) r(true);
  });
}
if (btnDiamondConfirmNo) {
  btnDiamondConfirmNo.addEventListener('click', () => {
    if (typeof SFX !== 'undefined') SFX.cancel();
    if (diamondConfirmPanelEl) diamondConfirmPanelEl.style.display = 'none';
    if (diamondConfirmWatchdog) { clearTimeout(diamondConfirmWatchdog); diamondConfirmWatchdog = null; }
    const r = diamondConfirmResolve; diamondConfirmResolve = null;
    if (r) r(false);
  });
}

function endBattle() {
  battleTutorialPracticeActive = false;
  const battleTutorialHint = document.getElementById('battle-tutorial-hint');
  if (battleTutorialHint) battleTutorialHint.style.display = 'none';
  if (typeof hideTakeoTutorialCursor === 'function') hideTakeoTutorialCursor();
  overlay.style.display = 'none';
  itemPanel.style.display = 'none';
    if (typeof skillPanel !== 'undefined' && skillPanel) skillPanel.style.display = 'none';
  clearBattleModels();
  battleState = null;
  takeoGuestActive = false; // タケオはあくまでゲスト参戦なので、戦闘が終わるたびに毎回外れる (2026/07/28 追加、2026/08/14 コメント更新)
  sweetPotatoGuestActive = false;
  sweetPotatoFighter = null;
  updatePartyPanel();
  // 2026/07/28 修正: 戦闘開始時に隠したparty-panelをフィールドに戻すタイミングで再表示する。
  // ただし島にいる場合(通常は無いが念のため)は表示しない。
  const fieldPartyPanel = document.getElementById('party-panel');
  const islandOpen = document.getElementById('island-overlay')?.style.display !== 'none';
  if (fieldPartyPanel && !islandOpen) fieldPartyPanel.style.display = 'block';
  // 2026/08/12 追加: 戦闘開始時に隠したdpad・「はなす」ボタンを、フィールドに戻すタイミングで
  // 再表示する。島にいる場合は島側の入退場処理が別途表示/非表示を管理しているので触らない。
  const battleMobileControls = document.getElementById('mobile-controls');
  const battleMobileAction   = document.getElementById('mobile-action');
  if (!islandOpen) {
    if (battleMobileControls) battleMobileControls.style.removeProperty('display');
    if (battleMobileAction)   battleMobileAction.style.removeProperty('display');
  }
  // 戦闘終了直後にすぐ再エンカウントしないよう猶予を設ける
  encounterGraceUntil = performance.now() + ENCOUNTER_GRACE_MS;
  resumeExplorationBgm();
}

/**
 * 戦闘終了後の演出をまとめて呼ぶ入り口 (2026/08/06 追加、同日中に順序を再修正)。
 * 「レベルアップ結果 → 戦闘終了(フィールドに戻る) → 図鑑の新規登録」の順で呼ぶ。
 * 以前は図鑑登録がレベルアップ演出と別々のタイマーで動いていたため、戦闘画面が
 * 閉じる前に両方が同時に開いてしまうことがあった。「ずかんにとうろくされました」の
 * メッセージは、戦闘がちゃんと終わってフィールドに戻ってから見せる。
 */
function showPostBattlePopups(onDone) {
  const afterBattleEnds = () => {
    onDone(); // 戦闘画面を閉じてフィールド/島に戻す
    if (typeof showDexRegistrationQueueThen === 'function') showDexRegistrationQueueThen(() => {});
    // 2026/08/06 追加: ステージ9のような「小さな決戦アリーナ」で、通常戦(isBoss:false)の
    // 勝利後に次のゲートを出す等の処理をしたい場合の汎用フック。普段はnullなので何も起きない。
    if (typeof window.onArenaEnemyCleared === 'function') {
      const cb = window.onArenaEnemyCleared;
      window.onArenaEnemyCleared = null;
      cb();
    }
  };
  showLevelUpResultsIfAny(afterBattleEnds);
}

/* ---------------------------------------------------------
   レベルアップ演出: キャラの真正面にカメラを置いた3Dお披露目シーン
   (2026/08/06 刷新: 以前はアイコン画像を並べたカードリストだったが、
   レベルが上がったキャラをその場でジャンプ+バンザイさせつつ、
   カメラもそのモーションにわずかに追従させる「お披露目」演出に変更した)
--------------------------------------------------------- */
const levelupCanvas   = document.getElementById('levelup-canvas');
const levelupScene    = new THREE.Scene();
const levelupCamera   = new THREE.PerspectiveCamera(38, 1, 0.1, 30);
const levelupRenderer = levelupCanvas
  ? new THREE.WebGLRenderer({ canvas: levelupCanvas, antialias: true, alpha: true })
  : null;
if (levelupRenderer) levelupRenderer.setClearColor(0x000000, 0);

levelupScene.add(new THREE.HemisphereLight(0xfff6dc, 0x8a5a3a, 1.0));
const levelupKeyLight = new THREE.DirectionalLight(0xffedc0, 0.9);
levelupKeyLight.position.set(2.5, 4, 3.5);
levelupScene.add(levelupKeyLight);
const levelupRimLight = new THREE.DirectionalLight(0xbfe0ff, 0.4);
levelupRimLight.position.set(-3, 2, -3);
levelupScene.add(levelupRimLight);

// 足元の光の輪(パワーアップ感を出す簡単なリング。キャラごとにサイズを合わせる)
const levelupGlowRing = new THREE.Mesh(
  new THREE.RingGeometry(0.55, 1, 32),
  new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.55, side: THREE.DoubleSide })
);
levelupGlowRing.rotation.x = -Math.PI / 2;
levelupScene.add(levelupGlowRing);

let levelupCurrentModel = null;
let levelupAnimTime     = 0;
let levelupAnimFrameId  = null;
let levelupRingBaseScale = 1;
let levelupFrameCamY    = 1;

function resizeLevelupCanvas() {
  if (!levelupRenderer) return;
  const w = levelupCanvas.clientWidth  || 300;
  const h = levelupCanvas.clientHeight || 300;
  levelupRenderer.setSize(w, h, false);
  levelupCamera.aspect = w / h;
  levelupCamera.updateProjectionMatrix();
}
window.addEventListener('resize', resizeLevelupCanvas);

/** fighter (トレーナー or パーティのモンスター) からお披露目用モデルを1体組み立てる */
function buildLevelUpDisplayModel(fighter) {
  const model = fighter.isTrainer
    ? buildTrainerModel({ clothed: !!fighter.equips['服'] })
    : (fighter.evolved && fighter.typeRef.evolvedBuild ? fighter.typeRef.evolvedBuild({ ally: true }) : fighter.typeRef.build({ ally: true }));
  if (typeof attachEquipmentVisuals === 'function') attachEquipmentVisuals(model, fighter);
  return model;
}

function _levelupCleanupModel() {
  if (!levelupCurrentModel) return;
  levelupScene.remove(levelupCurrentModel);
  levelupCurrentModel.traverse(o => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.dispose());
  });
  levelupCurrentModel = null;
}

function _levelupAnimate() {
  levelupAnimFrameId = requestAnimationFrame(_levelupAnimate);
  levelupAnimTime += 0.016;
  const model = levelupCurrentModel;
  if (model) {
    // ぴょんぴょん弾む「パワーアップ」モーション
    const bounce = Math.abs(Math.sin(levelupAnimTime * 3.1)) * 0.16;
    model.position.y  = bounce;
    model.rotation.y  = Math.sin(levelupAnimTime * 1.5) * 0.22;
    // 腕をあげてバンザイするポーズ(腕の参照を持つ人型モデルのみ。参照が無いモデルは無視される)
    if (model.userData.armL) model.userData.armL.rotation.z =  0.18 + 1.55 + Math.sin(levelupAnimTime * 3.1) * 0.15;
    if (model.userData.armR) model.userData.armR.rotation.z = -0.18 - 1.55 - Math.sin(levelupAnimTime * 3.1 + 0.4) * 0.15;
    // カメラもキャラの弾みにわずかに追従させる(「モーションと一緒に動く」)
    levelupCamera.position.y = levelupFrameCamY + bounce * 0.4;
  }
  levelupGlowRing.rotation.z += 0.006;
  const ringPulse = 1 + Math.sin(levelupAnimTime * 2.4) * 0.06;
  levelupGlowRing.scale.set(levelupRingBaseScale * ringPulse, levelupRingBaseScale * ringPulse, 1);
  if (levelupRenderer) levelupRenderer.render(levelupScene, levelupCamera);
}

/**
 * 戦闘に勝利したとき、レベルアップしたキャラがいれば「つよくなった！」演出画面を
 * 挟んでから onDone (通常は endBattle) を呼ぶ。誰もレベルアップしていなければ
 * 画面は出さずそのまま onDone を呼ぶ。(2026/08/03 追加、2026/08/06 3D演出に刷新)
 * 複数人レベルアップしていた場合は、1人ずつ順番にお披露目してから onDone を呼ぶ。
 */
function showLevelUpResultsIfAny(onDone) {
  const results = (typeof levelUpResultsQueue !== 'undefined') ? levelUpResultsQueue : [];
  if (typeof levelUpResultsQueue !== 'undefined') levelUpResultsQueue = [];

  const modal = document.getElementById('levelup-modal');
  if (!results.length || !modal || !levelupRenderer) { onDone(); return; }

  if (typeof SFX !== 'undefined') SFX.levelUp();
  // 2026/08/03追加、2026/08/04再復元: とくぎ解放があれば、レベルアップ音の少し後に専用の効果音を重ねる
  if (typeof SFX !== 'undefined' && results.some(r => r.skillUnlocked)) {
    setTimeout(() => SFX.skillReady(), 260);
  }

  modal.style.display = 'flex';
  requestAnimationFrame(resizeLevelupCanvas);

  const pagerEl = document.getElementById('levelup-pager');
  pagerEl.innerHTML = results.length > 1
    ? results.map((_, i) => `<span class="levelup-dot" data-i="${i}"></span>`).join('')
    : '';
  const dots = pagerEl.querySelectorAll('.levelup-dot');

  const nameEl    = document.getElementById('levelup-name');
  const lvEl      = document.getElementById('levelup-lv');
  const statsEl   = document.getElementById('levelup-stats');
  const expInner  = document.getElementById('levelup-expbar-inner');
  const badgesEl  = document.getElementById('levelup-badges');
  const closeBtn  = document.getElementById('btn-levelup-close');

  let idx = 0;

  const showCard = (i) => {
    idx = i;
    const r = results[i];
    const f = r.fighter;

    _levelupCleanupModel();
    const model = buildLevelUpDisplayModel(f);
    levelupScene.add(model);
    levelupCurrentModel = model;

    // モデルのバウンディングボックスに合わせて、カメラをキャラの真正面に自動フレーミング
    const box    = new THREE.Box3().setFromObject(model);
    const size   = new THREE.Vector3(); box.getSize(size);
    const center = new THREE.Vector3(); box.getCenter(center);
    const dist   = Math.max(size.x, size.y, size.z, 0.5) * 1.6;
    levelupFrameCamY = center.y + size.y * 0.06;
    levelupCamera.position.set(center.x, levelupFrameCamY, center.z + dist);
    levelupCamera.lookAt(center.x, center.y, center.z);

    levelupRingBaseScale = Math.max(size.x, size.z) * 0.6;
    levelupGlowRing.scale.setScalar(levelupRingBaseScale);
    levelupGlowRing.position.set(center.x, box.min.y + 0.01, center.z);

    levelupAnimTime = 0;

    // テキスト情報
    const nextExp = (typeof calcNextExp === 'function') ? calcNextExp(f.level) : 0;
    const pct = (f.level >= MAX_LEVEL || !nextExp) ? 100 : Math.max(2, Math.min(100, Math.round((f.exp / nextExp) * 100)));
    nameEl.textContent = f.name;
    lvEl.innerHTML = `Lv.${r.startLevel} <span class="levelup-arrow">→</span> <span class="levelup-lv-new">Lv.${f.level}</span>`;
    statsEl.textContent = `HP +${r.hpGrow}　こうげき +${r.atkGrow}`;
    expInner.style.width = '0%';
    requestAnimationFrame(() => {
      setTimeout(() => { expInner.style.width = pct + '%'; }, 100);
    });

    const evolvedBadge = r.evolved  ? `<div class="levelup-badge evolve-badge">しんか！</div>` : '';
    const rarityBadge  = r.rarityUp ? `<div class="levelup-badge rarity-badge">★ レアリティ上昇！</div>` : '';
    const skillBadge   = r.skillUnlocked ? `<div class="levelup-badge skill-badge">🌟 とくぎ かいほう！</div>` : '';
    badgesEl.innerHTML = evolvedBadge + rarityBadge + skillBadge;

    dots.forEach((d, di) => d.classList.toggle('active', di === i));
    closeBtn.textContent = (i < results.length - 1) ? 'つぎへ' : 'つづける';
  };

  const onClose = () => {
    if (idx < results.length - 1) { showCard(idx + 1); return; }
    if (levelupAnimFrameId) { cancelAnimationFrame(levelupAnimFrameId); levelupAnimFrameId = null; }
    _levelupCleanupModel();
    modal.style.display = 'none';
    closeBtn.removeEventListener('click', onClose);

    // 2026/08/17 追加: 進化した仲間がいる場合、レベルアップ画面の後に専用進化演出を順次再生
    const evolvedEntries = results.filter(r => r.evolved);
    if (evolvedEntries.length > 0) {
      showEvolutionSequence(evolvedEntries, 0, onDone);
    } else {
      onDone();
    }
  };
  closeBtn.addEventListener('click', onClose);

  showCard(0);
  if (!levelupAnimFrameId) _levelupAnimate();
}

/**
 * 進化した仲間たちのシネマティック変身演出を順次再生する (2026/08/17 追加)
 * @param {Array} entries - 進化した levelupEntries の配列
 * @param {number} index - 現在再生中のインデックス
 * @param {function} onDone - すべて完了したときのコールバック
 */
function showEvolutionSequence(entries, index, onDone) {
  if (index >= entries.length) {
    if (onDone) onDone();
    return;
  }
  showEvolutionModal(entries[index], () => {
    showEvolutionSequence(entries, index + 1, onDone);
  });
}

/**
 * 1体のモンスターの進化演出モーダルを表示する (2026/08/17 追加)
 */
function showEvolutionModal(entry, onComplete) {
  const modal      = document.getElementById('evolution-modal');
  const promptEl   = document.getElementById('evolution-stage-prompt');
  const auraEl     = document.getElementById('evolution-light-aura');
  const iconEl     = document.getElementById('evolution-monster-icon');
  const titleEl    = document.getElementById('evolution-main-title');
  const textEl     = document.getElementById('evolution-congrats-text');
  const statsEl    = document.getElementById('evolution-stats-boost');
  const skillEl    = document.getElementById('evolution-skill-unlock');
  const closeBtn   = document.getElementById('btn-evolution-close');

  if (!modal || !iconEl) {
    if (onComplete) onComplete();
    return;
  }

  // 初期化: 進化前の姿でパルス発光を開始
  promptEl.textContent = 'おや……？ ようすが……！';
  iconEl.src = entry.preEvoIconUrl || (typeof getFighterIconUrl === 'function' ? getFighterIconUrl(entry.fighter) : '');
  iconEl.className = 'pulsing';
  auraEl.className = 'active';
  titleEl.textContent = `${entry.preEvoName || entry.fighter.name}`;
  textEl.textContent = 'からだじゅうが まぶしい光につつまれている……！';
  statsEl.innerHTML = '';
  skillEl.style.display = 'none';
  closeBtn.style.display = 'none';
  modal.style.display = 'flex';

  if (typeof SFX !== 'undefined' && SFX.gacha) SFX.gacha();

  // 1.8秒後、変身（ホワイトアウト・姿の切り替え・ファンファーレ）
  setTimeout(() => {
    if (typeof triggerScreenFlashGlobal === 'function') triggerScreenFlashGlobal('#ffffff', 0.95);
    if (typeof triggerCameraShake === 'function') triggerCameraShake(0.18);
    if (typeof SFX !== 'undefined' && SFX.evolve) SFX.evolve();

    const postName = entry.postEvoName || entry.fighter.name;
    iconEl.src = entry.postEvoIconUrl || (typeof getFighterIconUrl === 'function' ? getFighterIconUrl(entry.fighter) : '');
    iconEl.className = 'flash-evolve';

    promptEl.textContent = 'おめでとう！ しんかした！';
    titleEl.textContent = `【${postName}】`;
    textEl.innerHTML = `<strong>${entry.preEvoName || 'モンスター'}</strong> は <strong>${postName}</strong> に進化した！`;

    // ステータス上昇バッジ
    statsEl.innerHTML = `
      <div class="evo-stat-badge">HP <span class="grow">+${entry.hpBoost || Math.round(entry.fighter.maxHp * 0.3)}</span></div>
      <div class="evo-stat-badge">こうげき <span class="grow">+${entry.atkBoost || Math.round(entry.fighter.atk * 0.3)}</span></div>
    `;

    // 専用強化技の習得案内
    if (entry.learnedSkill) {
      skillEl.innerHTML = `
        <div class="skill-title">専用とくぎ習得！「${entry.learnedSkill.name}」</div>
        <div>${entry.learnedSkill.desc || ''} (消費MP: ${entry.learnedSkill.mpCost})</div>
      `;
      skillEl.style.display = 'block';
    } else {
      skillEl.style.display = 'none';
    }

    // 閉じるボタンを表示
    setTimeout(() => {
      closeBtn.style.display = 'inline-block';
    }, 400);
  }, 1800);

  const onCloseClick = () => {
    closeBtn.removeEventListener('click', onCloseClick);
    modal.style.display = 'none';
    auraEl.className = '';
    iconEl.className = '';
    if (onComplete) onComplete();
  };
  closeBtn.addEventListener('click', onCloseClick);
}
window.showEvolutionModal = showEvolutionModal;

/** 戦闘が終わったとき、探索していた場所のBGMに戻す (2026/07/26 追加) */
function resumeExplorationBgm() {
  if (typeof playBgm !== 'function') return;
  if (currentMapMode === 'bossArena') {
    playBgm(getBossBgm(currentStageNo));
  } else {
    playBgm(getStageBgm(currentStageNo));
  }
}

let bossReturnTimeoutId = null;

/**
 * ボス撃破後、しばらくしてから島へ戻る。
 * ※ このタイマーは「島へ戻る」処理のみを行う。戦闘画面を閉じてボスの間を
 *   歩けるようにする処理(endBattle)は呼び出し側で別途すぐに行うこと。
 *   (2026/07/25 修正: 以前はendBattleもこのタイマー任せだったため、
 *    金の宝箱を取りに行く前にボスの間へすら出られないバグがあった)
 * 金の宝箱を開けると短い遅延で上書き予約されるので、
 * 通常は「宝箱を取ってからすぐ戻る」形になる。
 * 宝箱を無視して放置した場合の保険として、既定では長めの猶予(15秒)を確保する。
 * @param {number} delayMs
 */
function scheduleBossReturn(delayMs = 15000) {
  bossReturnScheduled = true;
  if (bossReturnTimeoutId) clearTimeout(bossReturnTimeoutId);
  bossReturnTimeoutId = setTimeout(() => {
    try { openIslandOverlay(); } catch (err) {
      const island = document.getElementById('island-overlay');
      if (island) island.style.display = 'flex';
    }
    showToast('しまに戻ってきた！');
  }, delayMs);
}

/* ---------------------------------------------------------
   敵の反撃
--------------------------------------------------------- */
/**
 * このラウンドの行動をすべて集め、素早さ順に一斉実行する。
 * (2026/07/25 追加: 以前は1人選ぶ→即実行の繰り返しだったが、
 *  全員のコマンドを選び終えてから一斉に行動する方式に変更)
 */
async function resolveRound() {
  if (!battleState) return;
  itemPanel.style.display = 'none';
    if (typeof skillPanel !== 'undefined' && skillPanel) skillPanel.style.display = 'none';
  activeFighter = null;
  activeActorLabel.textContent = '';
  queueListEl.innerHTML = '';

  const enemyActions = buildEnemyActions();
  // 2026/08/03 修正: 防御はスピードに関係なく必ず先行して効果を発揮させ、かつ
  // 複数人が防御を選んでいた場合は「そうこうげき」と同じように全員同時に
  // 防御の構えを取る演出にする(以前は防御も他の行動と同様スピード順の自分の
  // 番が来るまでポーズが取られず、バラバラのタイミングで1人ずつ構えていた)。
  const defendActions    = pendingActions.filter(a => a.isDefend);
  const nonDefendActions = pendingActions.filter(a => !a.isDefend);
  defendActions.forEach(a => { a.fighter.defending = true; });

  // ★5足装備の特殊能力: 行動順決定時に15%の確率で先制(そのターン最速)
  // speed を 9999 に上書きするだけで sort 後に自動的に先頭に来る
  nonDefendActions.forEach(a => {
    if (a.fighter && a.fighter.equips && a.fighter.equips['足']
        && a.fighter.equips['足'].rarity === 5 && Math.random() < 0.15) {
      a.speed = 9999;
      log(`<span style="color:var(--gold);">✦ ${a.fighter.name}の 足装備が光った！ 先制こうどう！</span>`);
    }
  });

  const allActions = [...nonDefendActions, ...enemyActions].sort((a, b) => b.speed - a.speed);
  pendingActions = [];
  // 戻る操作のための queuedFighters スタックをリセットする（ラウンド実行後は不要）
  queuedFighters = [];

  if (defendActions.length > 0) {
    await executeGroupDefend(defendActions.map(a => a.fighter));
    if (!battleState) return;
  }

  for (const action of allActions) {
    if (!battleState) return;
    const enemiesLeft = battleState.enemies.some(e => e.hp > 0);
    const alliesLeft  = getPlayerFighters().some(f => f.hp > 0);
    if (!enemiesLeft || !alliesLeft) break;
    // 2026/08/03 修正(バグ): 味方がラウンド中(例:先に行動した敵の攻撃)で戦闘不能になった場合、
    // すでに選んでいたコマンドを実行しないようにする。敵側は元々performEnemyAction内で自己チェック
    // していたが、味方側にはガードが無く、HP0のキャラが攻撃/防御/とくぎを行えてしまうバグがあった。
    if (action.fighter && action.fighter.hp <= 0) continue;
    await action.run();
    // 2026/08/06 追加: 自分の行動が終わったら、次の行動(特に敵の攻撃)が始まる前に
    // 即座に定位置へ戻す。以前はこのリセットを次の行動側のshowAllyModel()任せに
    // していたため、「敵が攻撃してきた瞬間に、直前に行動した味方がガクッと一歩
    // 下がる」ように見えてしまっていた(敵の攻撃に驚いて後ずさったような誤解を招く)。
    if (typeof resetAllAllyPoses === 'function') resetAllAllyPoses();
    await wait(500);
  }
  if (!battleState) return;
  finishRoundBookkeeping();
}

/** 生きている敵それぞれの行動を1つずつ組み立てる */
function buildEnemyActions() {
  if (!battleState) return [];
  return battleState.enemies
    .filter(e => e.hp > 0)
    .map(e => ({ speed: getSpeed(e), run: () => performEnemyAction(e) }));
}

/** 敵1体分の行動を実行する (旧enemyCounterattackを複数体対応にしたもの) */
async function performEnemyAction(e) {
  if (!battleState || e.hp <= 0) return;

  // 2026/08/15 追加: 必殺技「おにぎりシャイニングバード」に耐えられた反動で、
  // 1ターン動けなくなる(stunOnSurvive)。ボスの通常攻撃・必殺技どちらも封じる
  if (e.stunTurns > 0) {
    e.stunTurns--;
    log(`${e.type.name} は ひっさつわざの はんどうで うごけない！`);
    await wait(500);
    return;
  }

  // 束縛されていたら反撃できない (からみつくツタ の効果)
  if (e.bound) {
    e.bound = false;
    log(`${e.type.name} は からみつかれて うごけない！`);
    await wait(500);
    return;
  }

  const alive = getAllFighters().filter(f => f.hp > 0);
  if (alive.length === 0) return;

  // ボスの全体攻撃必殺技 (2026/08/11 追加)
  // bodySlamフラグ(=ボス級モンスター)を持つ敵だけが、一定確率でパーティ全員を
  // 巻き込む必殺技を繰り出す。専用の演出はperformBossUltimate()を参照。
  // 2026/08/15追加(仕様会議⑧): カニロードだけは、必殺技より先に戦闘中1回だけ
  // 「仲間を呼ぶ」(summonAllyIndices持ち)を優先的に抽選する。第2形態(真の姿)に
  // なった後は、もう応援を待たず自分の全力で戦う方針のため呼ばない。
  if (e.type.summonAllyIndices && !e.summonUsed && !e.isPhase2 && Math.random() < 0.22) {
    await performBossSummonAlly(e);
    return;
  }
  if (e.type.bodySlam && Math.random() < 0.25) {
    await performBossUltimate(e);
    return;
  }

  // 2026/08/14 修正: ヘイト(重み付き抽選)は「とくぎ」の話であって、敵の通常攻撃の
  // ターゲット選択はランダムのままでよいとのことだったため、元の完全ランダムに戻す
  const target      = alive[Math.floor(Math.random() * alive.length)];
  const targetModel = findModelFor(target);
  const mesh         = enemyMeshFor(e);
  showAllyModel(target, true);
  setBattleCameraMode('action');
  await wait(400); // 敵の行動も一拍おいてから繰り出す(のちのち「近づいてくる」モーションを挟む余地を作っておく)
  if (!battleState) return;

  // 一定確率で敵も固有属性のとくぎを使ってくる(捕獲後どんな技を使えるかのプレビューにもなる)
  // 2026/08/03 修正: ケガ二マン(水属性・HP880)が回復技(いやしのしずく=最大HPの18%回復)を
  // 通常と同じ30%で使うと、体力が多い分1回の回復量も大きくテンポが悪かったため、
  // HPが多いボス個体は回復の発動確率を下げる
  const skillChance = (e.isBoss && e.maxHp >= 300) ? 0.12 : 0.3;
  const skill = Math.random() < skillChance ? ELEMENT_SKILLS[e.type.element] : null;

  // 2026/08/16 修正(重なりバグ): 以前はここで一度「spikeAttackならthrust、
  // それ以外はnormal」のモーションを発火→280ms後に、回復スキルでなければ
  // さらに別のモーション(bodyslam/spin/jump/wobble/roll/normal)を発火し直して
  // いた。triggerAttackMotionは呼ぶたびmesh.userData.atkAnimを丸ごと上書きする
  // ため、1つ目のモーションは毎回大写しの途中(進行17%前後)で強制打ち切られ、
  // 元の立ち位置へ一瞬でワープしてから2つ目が始まる、という表示になっていた。
  // 通常攻撃(2026/08/16の「歩いて近づく」演出化)で特に目立つ上、うに大王用に
  // 追加したspikeAttackのthrust演出も、この2回目の上書きで実質発動していなかった。
  // → モーションは「どれを出すか」を先に1回だけ決めて、実際に発火するのも1回だけにする。
  if (skill && skill.healPct) {
    // 水: 攻撃せず自己回復。専用モーションは無いため、従来どおりnormalモーションで代用する。
    triggerAttackMotion(mesh, { x: 0, z: 1 }, 'normal', { element: e.type ? e.type.element : null });
    await wait(280);
    if (!battleState) return;
    const healAmt = Math.round(e.maxHp * skill.healPct);
    e.hp = Math.min(e.maxHp, e.hp + healAmt);
    spawnElementEffect(mesh, e.type.element, { skill: true });
    showDamagePopup(healAmt, false, true, 'enemy');
    updateHpBar();
    await wait(400);
    return;
  }
  // 2026/08/20 追加: 自然(なかまをまもる)は敵全員をかたくする防御バフ。
  // これまでdefBuffMultが未使用のまま通常攻撃にフォールバックしていた(意図した効果が
  // 一切発動しない)ため、プレイヤー側(battle-commands.ts)と同じ仕組みで実装する。
  if (skill && skill.defBuffMult) {
    triggerAttackMotion(mesh, { x: 0, z: 1 }, 'normal', { element: e.type ? e.type.element : null });
    await wait(280);
    if (!battleState) return;
    const livingEnemies = battleState.enemies.filter(en => en.hp > 0);
    livingEnemies.forEach(en => {
      en.defBuffMult = skill.defBuffMult;
      en.defBuffTurns = skill.buffTurns || 3;
    });
    spawnElementEffect(mesh, e.type.element, { skill: true });
    log(`<span style="color:var(--blue);">${e.type.name} は なかまを まもる たいせいを とった！</span>`);
    await wait(500);
    return;
  }
  // 2026/08/20 追加: 光(たおれた なかまを ふっかつ)。たおれている敵がいない場合は
  // 空撃ちにせず通常攻撃へフォールバックする。
  if (skill && skill.revivePct) {
    const faintedEnemies = battleState.enemies.filter(en => en.hp <= 0);
    if (faintedEnemies.length > 0) {
      triggerAttackMotion(mesh, { x: 0, z: 1 }, 'normal', { element: e.type ? e.type.element : null });
      await wait(280);
      if (!battleState) return;
      const revived = skill.reviveAll ? faintedEnemies : faintedEnemies.slice(0, 1);
      revived.forEach(en => {
        en.hp = Math.max(1, Math.round(en.maxHp * skill.revivePct));
        const revivedMesh = enemyMeshFor(en);
        if (revivedMesh && typeof spawnReviveEffect === 'function') spawnReviveEffect(revivedMesh);
        log(`<span style="color:var(--gold); font-weight:bold;">✨ ${en.type.name} が ふっかつした！</span>`);
      });
      updateHpBar();
      await wait(500);
      return;
    }
  }
  if (!battleState) return;

  let dmg = Math.max(1, Math.round((e.type.atk || 5) * (0.8 + Math.random() * 0.4)));
  if (e.atkDebuffTurns > 0) dmg = Math.round(dmg * e.atkDebuffMult);
  // 2026/08/20 修正(NaN HPバグ): ELEMENT_SKILLSのdark/nature/lightはそれぞれ
  // debuff/buff/revive役割で dmgMult を持たないため、素通しで掛けるとHPがNaNになっていた。
  // skill.roleが'attack'(dmgMultを持つ)の時だけ倍率を適用する。
  if (skill && skill.role === 'attack' && typeof skill.dmgMult === 'number') {
    dmg = Math.round(dmg * skill.dmgMult);
  }

  // 2026/08/16 追加(たくあんたく報告→再修正): うに大王のような spikeAttack フラグ持ちは、
  // 通常攻撃で必ず spikes の武器演出(thrustモーション)を使う。以前はこことは別に
  // もう一度モーションを発火していて実質発動していなかったため、このモーション選択に統合した。
  const useBodySlam = e.type.bodySlam && Math.random() < 0.45;
  let motionUsed;
  if (e.type && e.type.spikeAttack) {
    motionUsed = 'thrust';
    triggerAttackMotion(mesh, { x: 0, z: 1 }, 'thrust', { element: e.type ? e.type.element : null });
    spawnUltimateWeaponFX(mesh, 'spikes', { x: 0, z: 1 });
  } else if (e.type && e.type.ultimateMotion && e.type.ultimateMotion !== 'breath') {
    // 2026/08/17追加(⑨個別モーション): ボディだけの汎用モーション(spin/jump/wobble/roll)
    // に頼らず、必殺技と同じ「そのボスに合った武器」を通常攻撃でも毎回振るう。
    // 気合が乗った時(useBodySlamの抽選に成功した時)は同じ武器でダメージだけ上乗せする
    // ことで、以前のbodyslam(1.4倍)の強弱リズムはそのまま維持する。
    const wcfg = ULTIMATE_WEAPON_CONFIGS[e.type.ultimateMotion];
    motionUsed = wcfg.style;
    triggerAttackMotion(mesh, { x: 0, z: 1 }, wcfg.style, { element: e.type ? e.type.element : null });
    spawnUltimateWeaponFX(mesh, e.type.ultimateMotion, { x: 0, z: 1 });
    if (useBodySlam) dmg = Math.round(dmg * 1.4);
  } else if (useBodySlam) {
    // のしかかり専用モーション (bodySlamフラグがある敵タイプの時)
    motionUsed = 'bodyslam';
    triggerAttackMotion(mesh, { x: 0, z: 1 }, 'bodyslam', { element: e.type ? e.type.element : null });
    dmg = Math.round(dmg * 1.4); // のしかかりは強力
  } else {
    // ランダムにモーションを切り替え (2026/08/06: 新規モーション wobble/roll を追加)
    const rand = Math.random();
    motionUsed = rand < 0.2 ? 'spin'
               : rand < 0.4 ? 'jump'
               : rand < 0.6 ? 'wobble'
               : rand < 0.8 ? 'roll'
               : 'normal';
    triggerAttackMotion(mesh, { x: 0, z: 1 }, motionUsed, { element: e.type ? e.type.element : null });
  }

  // 2026/08/16 追加(たくあんたく報告): 以前はモーション発火直後に即ダメージが反映されて
  // いたため、「歩いて近づく→踏み込む」演出だと見た目より数値が先行してしまっていた。
  // → モーションごとの「当たった瞬間」の目安(getAttackMotionStrikeDelay)までwaitしてから
  // ダメージ・被弾リアクションを適用するようにする。
  const totalMotionMs = (typeof getAttackMotionDuration === 'function') ? getAttackMotionDuration(motionUsed, true) : 1150;
  const strikeDelayMs = (typeof getAttackMotionStrikeDelay === 'function') ? getAttackMotionStrikeDelay(motionUsed, true) : Math.round(totalMotionMs * 0.5);
  await wait(strikeDelayMs);
  if (!battleState) return;

  let defended = false;
  if (target.defending) {
    dmg = Math.max(1, Math.round(dmg * DEFEND_DAMAGE_REDUCTION));
    defended = true;
  }
  // 2026/08/14 追加: とくぎ「からみつくツタ」の全体かたくなる効果
  if (target.defBuffTurns > 0) dmg = Math.max(1, Math.round(dmg * target.defBuffMult));

  // ★5服装備の特殊能力: 被ダメージ時に15%の確率でダメージ半減
  let clothesGuard = false;
  if (target.equips && target.equips['服'] && target.equips['服'].rarity === 5
      && Math.random() < 0.15) {
    dmg = Math.max(1, Math.round(dmg * 0.5));
    clothesGuard = true;
  }

  target.hp = Math.max(0, target.hp - dmg);
  if (defended) log(`<span style="color:var(--defend);">${target.name} は ぼうぎょして ダメージを おさえた！</span>`);
  if (clothesGuard) log(`<span style="color:var(--gold);">✦ ${target.name}の 服が光った！ ダメージを おさえた！</span>`);
  triggerHitReaction(targetModel, { element: e.type.element });
  if (skill) spawnElementEffect(targetModel, e.type.element, { skill: true });
  showDamagePopup(dmg, useBodySlam, false, 'ally');
  updateAllyHpList();

  if (target.hp <= 0) log(`${target.name} は たおれた！`);

  if (skill && skill.bindTarget && target.hp > 0) {
    target.bound = true;
    log(`${target.name} は からみつかれて うごけなくなった！`);
  }
  if (skill && skill.atkDebuffMult && target.hp > 0) {
    target.atkDebuffMult = skill.atkDebuffMult;
    target.atkDebuffTurns = skill.debuffTurns;
    log(`${target.name} の こうげきりょくが さがった！`);
  }
  if (skill && skill.cleanseSelf) {
    e.atkDebuffTurns = 0; e.atkDebuffMult = 1; e.bound = false;
    log(`${e.type.name} は ちからを とりもどした！`);
  }

  // 2026/08/16 修正: 以前はモーション種別に関わらず「useBodySlamなら1300ms、それ以外は
  // 一律450ms」という固定waitで、特にenemyNormalDuration(1650ms)延長後は実際のモーション尺
  // より大幅に短く、次の行動がモーション再生中に始まってしまっていた。
  // → 実際のモーション尺(totalMotionMs)から、すでにwait済みのstrikeDelayMs分を差し引いた
  // 残り時間ぶんだけ待つことで、必ずモーションが終わり切ってから次の行動に進むようにする。
  await wait(Math.max(0, totalMotionMs - strikeDelayMs));
}

/**
 * カニロード専用: 「仲間を呼ぶ」(2026/08/15追加・仕様会議⑧)
 * 戦闘中1回だけ、配下のカニ衛兵隊長(壱/弐/参からランダムで1体)を呼び寄せて加勢させる。
 * 呼ばれた衛兵隊長は既に本編で疲弊している設定のため、控えめなHPで参戦する。
 * 新しい敵をbattleState.enemiesへ追加してモデルを再配置するだけの、比較的軽量な演出。
 */
async function performBossSummonAlly(e) {
  if (!battleState) return;
  e.summonUsed = true;

  const mesh = enemyMeshFor(e);
  setBattleCameraMode('action');
  log(`<span style="color:var(--dark);">${e.type.name}の 「${e.type.summonMoveName || 'てかを よぶ'}」！</span>`);
  showSkillBanner(e.type.summonMoveName || 'てかを よぶ', e.type.element);
  triggerAttackMotion(mesh, { x: 0, z: 1 }, 'roll', { element: e.type.element });
  // 2026/08/16 修正: rollモーションの尺(1150ms)に対して固定500msしか待っておらず、
  // 演出中に召喚後の再配置(placeBattleModels)が割り込む余地があったため、
  // 実際のモーション尺に合わせてwaitするようにする。
  const summonMotionMs = (typeof getAttackMotionDuration === 'function') ? getAttackMotionDuration('roll', true) : 1150;
  await wait(summonMotionMs);
  if (!battleState) return;

  const idxPool = e.type.summonAllyIndices || [];
  if (idxPool.length === 0) return;
  const allyIdx  = idxPool[Math.floor(Math.random() * idxPool.length)];
  const allyType = ENEMY_TYPES[allyIdx];
  if (!allyType) return;

  // 呼ばれた衛兵隊長は本編で既に疲弊している想定で、控えめなHPで参戦させる
  const summonedHp = Math.max(1, Math.round(allyType.baseHp * 0.45));
  const summoned = {
    type: allyType, hp: summonedHp, maxHp: summonedHp,
    alive: true, isBoss: false, mesh: null,
    atkDebuffMult: 1, atkDebuffTurns: 0, bound: false,
  };
  battleState.enemies.push(summoned);
  if (typeof markMonsterDiscovered === 'function') markMonsterDiscovered(allyType.name);

  log(`<span style="color:var(--dark);">${allyType.name}が かけつけた！</span>`);
  if (typeof triggerBattleFlash === 'function') triggerBattleFlash('#3a2848', 0.35);
  if (typeof SFX !== 'undefined' && SFX.bossAppear) SFX.bossAppear();

  // モデルを再配置(既存の敵味方をすべて作り直す。多少コストはあるが戦闘中に数回程度なので許容)
  if (typeof placeBattleModels === 'function') placeBattleModels();
  updateHpBar();
  updateAllyHpList();
  await wait(500);
}

/**
 * ボス専用: 全体攻撃の必殺技 (2026/08/11 追加、同日「シーンをしっかり入れる」要望で拡張)
 * 新しいアニメーションは作らず、既存の演出パーツを組み合わせて実装している
 * (優先: 実装のしやすさ)。流れは2幕構成:
 *   1幕(ため): カメラをボスへスナップカット(既存のBATTLE_CAM_ACTION_POS_CLOSE =
 *      プレイヤーの属性攻撃が命中する瞬間に敵をクローズアップする、既に実戦で
 *      使われているカメラ位置を流用)。技名バナー・光条バースト・チャージ
 *      パーティクルを重ねて「必殺技を溜めている」間をしっかり見せる。
 *   2幕(着弾): カメラをパーティ全体が入るワイド画面(そうこうげきと同じ手法)へ
 *      切り替え、既存の「のしかかり」(bodyslam)モーションで攻撃。跳躍→つぶれる
 *      着地→衝撃波・カメラシェイクまで一式そろっており、全体攻撃の
 *      「地面ごと揺らす一撃」の演出としてそのまま使い回せる。
 *  対象: e.type.moveName を持つボス(=bodySlam:trueの8体)全員。
 *  ダメージは単体のしかかり(1.4倍)より控えめな0.9〜1.2倍を、生存する
 *  パーティ全員に個別に適用する。
 */
async function performBossUltimate(e) {
  const mesh    = enemyMeshFor(e);
  const targets = getAllFighters().filter(f => f.hp > 0);
  if (targets.length === 0) return;

  setBattleCameraMode('action');
  battleCameraActionLocked = true; // 演出中はカメラの自動リセットを止める(そうこうげきと同じ仕組み)

  /* ---------- 1幕: ボスへスナップカットして「ため」をしっかり見せる ---------- */
  // プレイヤーの属性攻撃が命中する瞬間と同じ、実戦で調整済みのクローズアップ位置を流用する
  battleActionVariant = 'close';
  battleCameraCurrentPos.copy(BATTLE_CAM_ACTION_POS_CLOSE);
  battleCameraCurrentLook.copy(BATTLE_CAM_ACTION_LOOK_CLOSE);

  const moveName = (e.isPhase2 && e.type.phase2MoveName) ? e.type.phase2MoveName : (e.type.moveName || `${e.type.name}の とくぎ`);
  const isOnigiriUltimate = e.type.ultimateEffect === 'onigiriRain';

  // 2026/08/15 追加: おにぎりロード専用の「ためる→解放」演出。
  // 他のボスの必殺技バナーより前に、専用のセリフをひと呼吸おいて挟む。
  if (isOnigiriUltimate) {
    log(`<span style="color:var(--red);">${e.type.name}は ちからを ためている……</span>`);
    await wait(700);
    if (!battleState) { battleActionVariant = 'default'; battleCameraActionLocked = false; return; }
    log(`<span style="color:var(--red);">ちからを かいほうした！</span>`);
  }

  // 2026/08/15追加(仕様会議⑧): カニロードの第2形態(真の姿)専用必殺技には、
  // 「これでもくらえ！我が最強技ッ！」のようなセリフ付きの派手な演出を挟む
  if (e.isPhase2 && e.type.phase2Dialogue) {
    for (const line of e.type.phase2Dialogue) {
      log(`<span style="color:var(--red);">${line}</span>`);
      await wait(550);
      if (!battleState) { battleActionVariant = 'default'; battleCameraActionLocked = false; return; }
    }
  }

  log(`<span style="color:var(--red);">${e.type.name}の 「${moveName}」！</span>`);
  showSkillBanner(moveName, e.type.element);
  triggerSkillBurst(e.type.element);
  spawnElementEffect(mesh, e.type.element, { skill: true, offsetY: 0.3 }); // ボスの足元でチャージするパーティクル

  await wait(900); // クローズアップ・バナー・バーストをしっかり見せる「ため」の間
  if (!battleState) { battleActionVariant = 'default'; battleCameraActionLocked = false; return; }

  /* ---------- 2幕: ワイドへ切り替えて全体攻撃を着弾させる ---------- */
  battleActionVariant = 'wide'; // パーティ全員入りのワイド画面(そうこうげきと同じ)へ切り替え
  await wait(250); // クローズアップからワイドへのカット替わりを一拍見せる
  if (!battleState) { battleActionVariant = 'default'; battleCameraActionLocked = false; return; }

  // 2026/08/14 追加: ボスごとに専用武器(剣・ハサミ・つち等)を召喚して振るう演出。
  // e.type.ultimateMotion が無い(=未設定の)ボスは従来通りのしかかり(bodyslam)のまま
  // 2026/08/16 追加: 'breath'(マロンライダーの吐息攻撃)は武器を振るう系ではないため、
  // ULTIMATE_WEAPON_CONFIGS のルックアップ自体をバイパスし、専用のbreathモーション+
  // spawnBreathBeamFX()の光線FXを使う。
  const ultimateMotion = e.type.ultimateMotion;
  const bodyMotionType = ultimateMotion === 'breath' ? 'breath'
    : ultimateMotion ? ULTIMATE_WEAPON_CONFIGS[ultimateMotion].style : 'bodyslam';
  triggerAttackMotion(mesh, { x: 0, z: 1 }, bodyMotionType, { element: e.type.element });
  if (ultimateMotion === 'breath') {
    if (typeof spawnBreathBeamFX === 'function') spawnBreathBeamFX(mesh, e.type.element, { x: 0, z: 1 });
  } else if (ultimateMotion) {
    spawnUltimateWeaponFX(mesh, ultimateMotion, { x: 0, z: 1 });
  }
  battleActionVariant = 'wide'; // triggerAttackMotion内で'close'に戻されるため、ワイドに固定し直す

  // 2026/08/16 修正(たくあんたく報告の派生): ここも通常攻撃と同じく「モーションが実際に
  // 当たる瞬間」と合わせるべき箇所だったので、固定650msをやめてgetAttackMotionStrikeDelay()
  // から計算する。以前はthrust(650ms)だけたまたま近い値で、bodyslam(実際は1170ms前後)・
  // slash/smash(750〜800ms)・clamp(770ms)はいずれもダメージ反映が早すぎていた。
  const ultimateTotalMs  = (typeof getAttackMotionDuration === 'function') ? getAttackMotionDuration(bodyMotionType, true) : 1800;
  const ultimateStrikeMs = (typeof getAttackMotionStrikeDelay === 'function') ? getAttackMotionStrikeDelay(bodyMotionType, true) : 650;
  await wait(ultimateStrikeMs); // 武器がヒットする瞬間(のしかかりの場合は着地の衝撃波)のタイミングに合わせて一拍おく
  if (!battleState) { battleActionVariant = 'default'; battleCameraActionLocked = false; return; }

  let totalDmg = 0;
  for (const target of targets) {
    if (target.hp <= 0) continue; // 演出中に既に倒れていたら飛ばす
    const targetModel = findModelFor(target);

    let dmg = Math.max(1, Math.round((e.type.atk || 5) * (0.9 + Math.random() * 0.3)));
    if (e.atkDebuffTurns > 0) dmg = Math.round(dmg * e.atkDebuffMult);

    // 2026/08/15追加(仕様会議⑧): 第2形態専用必殺技は「我が最強技」を名乗るからには
    // 通常の必殺技より一段と強くしたい、ということで少しダメージを上乗せする
    if (e.isPhase2 && e.type.phase2MoveName) dmg = Math.round(dmg * 1.25);

    // 2026/08/14 追加: ボスごとの必殺技効果(会心の一撃)。ultimateEffect:'crit'を持つボスだけ抽選する
    let isCrit = false;
    if (e.type.ultimateEffect === 'crit' && Math.random() < (e.type.critChance || 0.4)) {
      isCrit = true;
      dmg = Math.round(dmg * (e.type.critMult || 1.7));
    }

    // 2026/08/15 追加: おにぎりロード専用「おにぎりシャイニングバード」。かなりのダメージ倍率+
    // 上から降り注ぐおにぎりの専用FXを、通常のヒット演出に重ねて出す
    if (isOnigiriUltimate) {
      dmg = Math.round(dmg * (e.type.ultimateDmgMult || 1.7));
      if (typeof spawnOnigiriRainFX === 'function') spawnOnigiriRainFX(targetModel);
    }

    let defended = false;
    if (target.defending) {
      dmg = Math.max(1, Math.round(dmg * DEFEND_DAMAGE_REDUCTION));
      defended = true;
    }
    // 2026/08/14 追加: とくぎ「からみつくツタ」の全体かたくなる効果
    if (target.defBuffTurns > 0) dmg = Math.max(1, Math.round(dmg * target.defBuffMult));

    // ★5服装備の特殊能力: 被ダメージ時に15%の確率でダメージ半減(通常攻撃と同じ仕様)
    let clothesGuard = false;
    if (target.equips && target.equips['服'] && target.equips['服'].rarity === 5
        && Math.random() < 0.15) {
      dmg = Math.max(1, Math.round(dmg * 0.5));
      clothesGuard = true;
    }

    target.hp = Math.max(0, target.hp - dmg);
    totalDmg += dmg;
    if (isCrit) log(`<span style="color:var(--red);">✦ 会心の一撃！ ${target.name}に 大ダメージ！</span>`);
    if (defended) log(`<span style="color:var(--defend);">${target.name} は ぼうぎょして ダメージを おさえた！</span>`);
    if (clothesGuard) log(`<span style="color:var(--gold);">✦ ${target.name}の 服が光った！ ダメージを おさえた！</span>`);
    triggerHitReaction(targetModel, { element: e.type.element, big: true });
    showDamagePopup(dmg, true, false, 'ally', isCrit);
    if (target.hp <= 0) log(`${target.name} は たおれた！`);
    await wait(70); // 衝撃波がパーティ全員を順に飲み込んでいくように、ごく短い間を置く
  }

  // 2026/08/14 追加、2026/08/15 拡張: ボスごとの必殺技デバフ効果。
  // ultimateEffect の種類に応じて、パーティ全体にかかる弱体化を出し分ける
  //   'debuff'  : こうげきりょくダウン(既存)
  //   'defDown' : ぼうぎょダウン(被ダメージが増える)
  //   'spdDown' : すばやさダウン(行動順が遅くなる)
  const survivors = targets.filter(t => t.hp > 0);
  if (e.type.ultimateEffect === 'debuff') {
    survivors.forEach(t => {
      t.atkDebuffMult  = e.type.debuffAtkMult || 0.7;
      t.atkDebuffTurns = e.type.debuffTurns || 2;
    });
    if (survivors.length > 0) log(`<span style="color:var(--dark);">パーティ ぜんいんの こうげきりょくが さがった！</span>`);
  } else if (e.type.ultimateEffect === 'defDown') {
    survivors.forEach(t => {
      t.defBuffMult  = e.type.debuffDefMult || 1.4; // 1より大きい=被ダメージ増加
      t.defBuffTurns = e.type.debuffTurns || 2;
    });
    if (survivors.length > 0) log(`<span style="color:var(--dark);">パーティ ぜんいんの ぼうぎょりょくが さがった！</span>`);
  } else if (e.type.ultimateEffect === 'spdDown') {
    survivors.forEach(t => {
      t.spdBuffMult  = e.type.debuffSpdMult || 0.6; // 1より小さい=行動が遅くなる
      t.spdBuffTurns = e.type.debuffTurns || 2;
    });
    if (survivors.length > 0) log(`<span style="color:var(--dark);">パーティ ぜんいんの すばやさが さがった！</span>`);
  } else if (isOnigiriUltimate && e.type.stunOnSurvive) {
    // 2026/08/15 追加: 必殺技に耐えられると、驚いて1ターン動けなくなる
    if (survivors.length > 0) {
      log(`<span style="color:var(--gold);">${e.type.name}「おれの ひっさつわざを たえるだと!!？？」</span>`);
      e.stunTurns = (e.stunTurns || 0) + 1;
    }
  }

  updateAllyHpList();
  log(`パーティ ぜんいんに ごうけい ${totalDmg} の ダメージ！`);

  // 2026/08/16 修正: 上のダメージ演出ループ(1体あたりwait(70))を差し引いても、
  // モーションの残り尺(ultimateTotalMs - ultimateStrikeMs)を必ず使い切ってから
  // カメラ・variantを戻すようにする(以前は固定700msだけで、ボスやパーティ人数の
  // 組み合わせ次第ではモーション再生中にカメラが戻ってしまう余地があった)。
  const perTargetWaitMs = 70 * targets.length;
  const remainingMotionMs = Math.max(0, (ultimateTotalMs - ultimateStrikeMs) - perTargetWaitMs);
  await wait(700 + remainingMotionMs);
  battleActionVariant = 'default';
  battleCameraActionLocked = false;
}

/** ラウンド終了後の共通後処理 (勝敗判定・デバフのターン経過・次ラウンドへ) */
function finishRoundBookkeeping() {
  if (!battleState) return;
  const stillAlive = getPlayerFighters().some(f => f.hp > 0);
  if (!stillAlive) {
    if (typeof SFX !== 'undefined') SFX.wipe();
    const lostCoins = Math.min(coins, Math.round(coins * WIPE_PENALTY_COIN_RATIO));
    coins -= lostCoins;
    updateCurrencyUI();
    log(lostCoins > 0
      ? `みんな たおれてしまった…しまに はこばれた…(コイン-${lostCoins})`
      : 'みんな たおれてしまった…しまに はこばれた…');
    setActionButtons(false);
    setTimeout(() => {
      endBattle();
      openIslandOverlay();
      showToast(lostCoins > 0 ? `しまに はこばれた…コインを ${lostCoins} おとしてしまった` : 'しまに はこばれた…');
    }, 1600);
    return;
  }

  // 味方にかかった攻撃力低下のターン経過
  getAllFighters().forEach(f => {
    if (f.atkDebuffTurns > 0) {
      f.atkDebuffTurns--;
      if (f.atkDebuffTurns <= 0) f.atkDebuffMult = 1;
    }
  });
  // 敵にかかった攻撃力低下のターン経過
  battleState.enemies.forEach(e => {
    if (e.atkDebuffTurns > 0) {
      e.atkDebuffTurns--;
      if (e.atkDebuffTurns <= 0) e.atkDebuffMult = 1;
    }
  });

  // 2026/08/14 追加: 味方にかかった全体バフ(こうげき力アップ/防御アップ/すばやさアップ)の
  // ターン経過。とくぎのbuffTurnsぶんだけ持続し、0になったら効果(倍率)を1に戻す
  getAllFighters().forEach(f => {
    if (f.atkBuffTurns > 0) {
      f.atkBuffTurns--;
      if (f.atkBuffTurns <= 0) f.atkBuffMult = 1;
    }
    if (f.defBuffTurns > 0) {
      f.defBuffTurns--;
      if (f.defBuffTurns <= 0) f.defBuffMult = 1;
    }
    if (f.spdBuffTurns > 0) {
      f.spdBuffTurns--;
      if (f.spdBuffTurns <= 0) f.spdBuffMult = 1;
    }
    if (f.critBuffTurns > 0) {
      f.critBuffTurns--;
      if (f.critBuffTurns <= 0) f.critBuffPct = 0;
    }
  });

  // 2026/07/26 修正: ラウンドの途中(まだ全員の行動が終わる前)に敵を全滅させていた場合、
  // handleEnemyDefeated側で既に勝利処理(endBattle/scheduleBossReturnの予約)が
  // 走っているので、ここで新しいラウンドを始めてはいけない。
  // これを怠ると、勝利アニメーションを待っている間に無意味な「おまけラウンド」の
  // コマンド選択が始まってしまい、何を押しても反応が無いように見える(フリーズしたように見える)
  // バグがあった。
  const enemiesStillAlive = battleState.enemies.some(e => e.hp > 0);
  if (!enemiesStillAlive) return;

  startRound();
}
