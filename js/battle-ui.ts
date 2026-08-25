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
const overlay        = document.getElementById('battle-overlay') as HTMLElement | null;
const battleLog       = document.getElementById('battle-log') as HTMLElement | null;
const btnNormalAtk    = document.getElementById('btn-normal-atk') as HTMLButtonElement | null;
const btnAllOut       = document.getElementById('btn-all-out') as HTMLButtonElement | null;
// 2026/08/14 削除: 「おまかせ」コマンドをUIごと廃止したため btnAuto も撤去
// 2026/08/01 削除: btnElementAtk は属性攻撃コマンド廃止に伴い完全撤去
const btnSkill        = document.getElementById('btn-skill') as HTMLButtonElement | null;
const btnCapture      = document.getElementById('btn-capture') as HTMLButtonElement | null;
const btnDefend       = document.getElementById('btn-defend') as HTMLButtonElement | null;
const btnRun          = document.getElementById('btn-run') as HTMLButtonElement | null;
const btnItem         = document.getElementById('btn-item') as HTMLButtonElement | null;
const itemPanel       = document.getElementById('item-panel') as HTMLElement | null;
const itemPanelList   = document.getElementById('item-panel-list') as HTMLElement | null;
const btnItemClose    = document.getElementById('btn-item-close') as HTMLButtonElement | null;
// 2026/08/12 追加: とくぎ説明ミニウィンドウ
const skillPanel       = document.getElementById('skill-panel') as HTMLElement | null;
const skillPanelNameEl = document.getElementById('skill-panel-name') as HTMLElement | null;
const skillPanelDescEl = document.getElementById('skill-panel-desc') as HTMLElement | null;
const skillPanelMpEl   = document.getElementById('skill-panel-mp') as HTMLElement | null;
const btnSkillUse      = document.getElementById('btn-skill-use') as HTMLButtonElement | null;
const btnSkillClose    = document.getElementById('btn-skill-close') as HTMLButtonElement | null;
const queueListEl     = document.getElementById('battle-queue-list') as HTMLElement | null;
const activeActorLabel = document.getElementById('active-actor-label') as HTMLElement | null;
const btnCmdBack      = document.getElementById('btn-cmd-back') as HTMLButtonElement | null;

/** このラウンドでまだ行動していないメンバー(行動中のキャラは含まない) */
let turnQueue: any[]     = [];
/** 現在コマンド選択中のキャラ */
let activeFighter: any = null;
let bossReturnScheduled: boolean = false;

let battleLogHideTimer: ReturnType<typeof setTimeout> | null = null;
function log(msg: string): void {
  if (battleLog) {
    battleLog.innerHTML = msg;
    battleLog.classList.add('visible');
  }
  if (battleLogHideTimer) clearTimeout(battleLogHideTimer);
  battleLogHideTimer = setTimeout(() => {
    if (battleLog) battleLog.classList.remove('visible');
  }, 2200);
}

// 2026/07/30 追加: 「戦闘のテンポが速すぎる」との声を受けて、演出の「間」を
// 全体的に伸ばすための倍率。個別のwait(ms)呼び出し側は変更せず、ここ一箇所で調整する。
const BATTLE_PACE_MULT: number = 1.6;
function wait(ms: number): Promise<void> { return new Promise(resolve => setTimeout(resolve, ms * BATTLE_PACE_MULT)); }

/** 現在ターゲット中の敵が「つかまえられない」相手(精霊の幻など)かどうか (2026/07/28 追加) */
function isCurrentEnemyUncatchable(): boolean {
  const e = (typeof (window as any).currentEnemy === 'function') ? (window as any).currentEnemy() : null;
  return !!(e && e.type && e.type.uncatchable);
}

function setActionButtons(enabled: boolean): void {
  if (btnNormalAtk) btnNormalAtk.disabled  = !enabled;
  if (btnAllOut) btnAllOut.disabled = !enabled;
  if (btnSkill) btnSkill.disabled      = !enabled;
  // つかまえるは全体の有効/無効に加えて、残り回数が尽きているか、幻の敵なら常にグレーアウト(2026/07/28 追加)
  if (btnCapture) {
    const captureUses = (typeof (window as any).captureUsesLeft === 'number') ? (window as any).captureUsesLeft : 0;
    btnCapture.disabled = !enabled || captureUses <= 0 || isCurrentEnemyUncatchable();
  }
  if (btnDefend) btnDefend.disabled     = !enabled;
  if (btnRun) btnRun.disabled        = !enabled;
  if (btnItem) btnItem.disabled       = !enabled;
  if (btnCmdBack) {
    const qCount = Array.isArray(queuedFighters) ? queuedFighters.length : 0;
    btnCmdBack.disabled = !enabled || qCount === 0;
  }
}

let battleTutorialPracticeActive: boolean = false;
let battleTutorialStepIndex: number = 0;

interface BattleTutorialStep {
  selector: string;
  label: string;
  hint: string;
}

// 2026/08/18 追加: 「こうげき」だけの単発実習だったのを、実戦で覚えられる
// 主要3コマンドを1つずつ実際に押しながら覚える形に拡張(仕様相談の結果)。
// 「とくぎ」はLv.10まで使えないため、この初回戦闘の実習には含めない
// (使えるようになった瞬間に一言トーストを出す形にした。battle-commands.js側)。
// つかまえる/総攻撃/にげる・もどるも同様、初めて押した時にトーストのみ表示する。
const BATTLE_TUTORIAL_STEPS: BattleTutorialStep[] = [
  { selector: '#btn-normal-atk', label: 'ここを押してみよう', hint: '実習：「こうげき」は MPを使わない基本攻撃だ。押してみよう' },
  { selector: '#btn-item',       label: 'ここを押してみよう', hint: '実習：「アイテム」は きずぐすりなどを使うコマンドだ。押してみよう' },
  { selector: '#btn-defend',     label: 'ここを押してみよう', hint: '実習：「ぼうぎょ」は そのターンのダメージを軽くする。押してみよう' },
];

/** ステージ1の最初の戦闘で、主要4コマンドを1つずつ実際に押してもらう。 */
function startBattleTutorialPractice(): void {
  battleTutorialPracticeActive = true;
  battleTutorialStepIndex = 0;
  showBattleTutorialStep();
}

/** 現在のステップに応じてヒント表示・カーソル・ボタン有効/無効を更新する。 */
function showBattleTutorialStep(): void {
  const step = BATTLE_TUTORIAL_STEPS[battleTutorialStepIndex];
  if (!step) { finishBattleTutorialPractice(); return; }
  const hint = document.getElementById('battle-tutorial-hint');
  if (hint) {
    hint.textContent = step.hint;
    hint.style.display = 'block';
  }
  setActionButtons(false);
  const targetBtn = document.querySelector(step.selector) as HTMLButtonElement | null;
  if (targetBtn) targetBtn.disabled = false;
  if (typeof (window as any).updateTakeoTutorialCursor === 'function') {
    (window as any).updateTakeoTutorialCursor({ tutorialTarget: step.selector, tutorialCursorLabel: step.label });
  }
}

/**
 * コマンドボタンのクリックハンドラから呼ぶ。今の実習ステップが対象の
 * ボタンと一致していれば次のステップへ進める(一致しなければ何もしない=false)。
 * @returns {boolean} 実習の対象ボタンだった場合はtrue
 */
function advanceBattleTutorialStep(selector: string): boolean {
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

function finishBattleTutorialPractice(): void {
  if (!battleTutorialPracticeActive) return;
  battleTutorialPracticeActive = false;
  const hint = document.getElementById('battle-tutorial-hint');
  if (hint) hint.style.display = 'none';
  if (typeof (window as any).hideTakeoTutorialCursor === 'function') (window as any).hideTakeoTutorialCursor();
  if (typeof (window as any).storyFlags !== 'undefined') (window as any).storyFlags.seenTakeoBattlePractice = true;
  if (typeof (window as any).saveGame === 'function') (window as any).saveGame(false);
  if (typeof (window as any).showToast === 'function') (window as any).showToast('いいぞ！ いまの操作が、戦闘の基本だ！');
  setActionButtons(true);
}
(window as any).startBattleTutorialPractice = startBattleTutorialPractice;
(window as any).advanceBattleTutorialStep = advanceBattleTutorialStep;

/** 行動中キャラのコマンドボタン・行動キュー表示を更新する */
function updateCommandUI(): void {
  if (!activeFighter) return;

  if (activeActorLabel) activeActorLabel.textContent = `▶ ${activeFighter.name} の ばん`;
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
  const captureUses = (typeof (window as any).captureUsesLeft === 'number') ? (window as any).captureUsesLeft : 0;
  if (btnCapture) {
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
      if (captureTextEl) captureTextEl.textContent = `つかまえる×${captureUses}`;
      btnCapture.title = '';
      btnCapture.classList.toggle('mp-short', captureUses <= 0);
      btnCapture.disabled = captureUses <= 0;
    }
  }

  // とくぎ (全キャラ共通レベルで解放。2026/07/27 修正: MPコスト表示とMP不足時のグレーアウトを追加)
  const skillReady = (activeFighter.level || 1) >= (typeof (window as any).SKILL_UNLOCK_LEVEL === 'number' ? (window as any).SKILL_UNLOCK_LEVEL : 10);
  if (btnSkill) {
    const skillTextEl = document.getElementById('skill-text');
    if (skillReady) {
      const skill = (typeof (window as any).getFighterSkillInfo === 'function')
        ? (window as any).getFighterSkillInfo(activeFighter)
        : ((window as any).ELEMENT_SKILLS ? (window as any).ELEMENT_SKILLS[activeFighter.element] : null);
      const mpCost = (skill && skill.mpCost) || 0;
      const notEnoughMp = (activeFighter.mp || 0) < mpCost;
      // 2026/08/01 修正: 属性ごとに色が変わるのをやめて全キャラ共通の skill-btn に統一
      btnSkill.className = 'btn cmd skill-btn' + (notEnoughMp ? ' mp-short' : '');
      // 2026/08/01 修正: 「アースクラッシュ (MP24)」のように長いスキル名+コストだと
      // 108px幅のボタンでは読めない形にはみ出していたため、本文は「とくぎ」固定にする。
      // スキルの正式名・MPコストはホバー時のtitleと、使用時のバナー表示(showSkillBanner)で分かる
      if (skillTextEl) skillTextEl.textContent = 'とくぎ';
      btnSkill.title = skill ? `${skill.name} (MP${mpCost})` : '';
      btnSkill.disabled = notEnoughMp;
    } else {
      // Lv未到達で まだとくぎが使えない (2026/08/01 修正: 消すのではなくグレーアウトのみにする)
      btnSkill.className = 'btn cmd skill-btn mp-short';
      if (skillTextEl) skillTextEl.textContent = 'とくぎ';
      const unlockLv = (typeof (window as any).SKILL_UNLOCK_LEVEL === 'number' ? (window as any).SKILL_UNLOCK_LEVEL : 10);
      btnSkill.title = `Lv.${unlockLv}で 使えるようになるよ`;
      btnSkill.disabled = true;
    }
  }

  // キューリストの更新 (行動中キャラ → これから行動するキャラの順)
  // 2026/08/03 修正: イニシャル文字表示 → キャラアイコン画像表示に変更
  if (queueListEl) {
    queueListEl.innerHTML = '';
    const upcoming = [activeFighter, ...turnQueue];
    upcoming.forEach((f: any, i: number) => {
      const item = document.createElement('div');
      item.className = 'queue-item';
      if (i === 0) item.classList.add('active');
      const hexColor = typeof f.color === 'number' ? '#' + f.color.toString(16).padStart(6, '0') : '#ffffff';
      item.style.backgroundColor = hexColor;
      item.title = f.name || '';
      const img = document.createElement('img');
      img.className = 'queue-item-icon';
      img.src = (typeof (window as any).getFighterIconUrl === 'function') ? (window as any).getFighterIconUrl(f) : '';
      img.alt = f.name || '';
      item.appendChild(img);
      queueListEl.appendChild(item);
    });
  }
  // queuedFighters を視覚的に示す（小さいスタック表示）
  const queuedStackEl = document.getElementById('queued-stack');
  if (queuedStackEl) {
    queuedStackEl.innerHTML = queuedFighters.map((f: any) =>
      `<div class="queued-chips" title="${escapeHtml(f.name)}"><img class="queued-chips-icon" src="${(typeof (window as any).getFighterIconUrl === 'function') ? (window as any).getFighterIconUrl(f) : ''}" alt="${escapeHtml(f.name)}"></div>`
    ).join('');
  }
}

function updateHpBar(): void {
  const e = (typeof (window as any).currentEnemy === 'function') ? (window as any).currentEnemy() : null;
  if (!e) return;
  // 2026/08/11 修正: 「敵のHPは数字で見せず、緑のバーだけ見えるようにしてほしい」という
  // 要望を受けて、数字テキスト(#enemy-hp-text)の更新をやめた。要素自体はCSS側で非表示にしている
  // (もし将来また数字を出したくなった場合に備え、要素・DOM構造は残したまま中身だけ空にする)。
  const hpTextEl = document.getElementById('enemy-hp-text');
  if (hpTextEl) hpTextEl.textContent = '';
  const pct = Math.max(0, e.hp / e.maxHp);
  const bar = document.getElementById('enemy-hpbar');
  if (bar) {
    bar.style.width = (pct * 100) + '%';
    bar.className   = 'hpbar-inner' + (pct < 0.25 ? ' critical' : pct < 0.5 ? ' low' : '');
  }
  const enemyNameEl = document.getElementById('enemy-name');
  if (enemyNameEl && e.type) {
    enemyNameEl.textContent =
      e.type.name + (e.isBoss ? '(ボス)' : '') + (e.isPhase2 ? '(真の姿)' : '');
  }

  // 2026/08/11 追加: ボスの第2形態(フォームチェンジ)の発動チェック。
  // battleStateにいる全ての敵について、HPが設定しきい値を下回った瞬間に一度だけ発動する。
  if (battleState && battleState.enemies) {
    battleState.enemies.forEach((en: any) => {
      if (en.alive !== false && typeof (window as any).maybeTriggerBossPhase2 === 'function') {
        (window as any).maybeTriggerBossPhase2(en);
      }
    });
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
  if (Array.isArray((window as any).enemyBattleModels)) {
    (window as any).enemyBattleModels.forEach((m: any, i: number) => {
      if (!m) return;
      if (battleState && battleState.enemies[i]) return;
      // その敵がいなくなったらリセット
      if (m.userData) {
        m.userData.isTargeted = false;
        const base = m.userData.baseScale || 1;
        m.scale.set(base, base, base);
      }
    });
  }
}

/** 敵が複数いるときに、狙う相手を選べる小さなターゲット行を表示する (2026/07/25 追加) */
function updateEnemyTargetRow(): void {
  const row = document.getElementById('enemy-target-row');
  if (!row || !battleState) return;
  if (battleState.enemies.length <= 1) {
    row.style.display = 'none';
    row.innerHTML = '';
    return;
  }
  row.style.display = 'flex';
  row.innerHTML = battleState.enemies.map((e: any, i: number) => {
    const pct = Math.max(0, e.hp / e.maxHp) * 100;
    return `
      <div class="enemy-target-chip${i === battleState.targetIdx ? ' active' : ''}" data-idx="${i}">
        <div class="enemy-target-name">${e.type.name}</div>
        <div class="hpbar-outer mini"><div class="hpbar-inner" style="width:${pct}%"></div></div>
      </div>`;
  }).join('');
  row.querySelectorAll('.enemy-target-chip').forEach((chip: Element) => {
    chip.addEventListener('click', () => {
      const idx = parseInt((chip as HTMLElement).dataset.idx || '0', 10);
      if (battleState.enemies[idx] && battleState.enemies[idx].hp > 0) {
        battleState.targetIdx = idx;
        battleState.isLockedOn = true; // 2026/08/06 追加: 明示的にロックオンした状態にする(総攻撃でも固定される)
        updateHpBar();
        // 強調用のターゲットリング（もしモデルがあれば）
        if (Array.isArray((window as any).enemyBattleModels)) {
          (window as any).enemyBattleModels.forEach((m: any, mi: number) => {
            if (!m) return;
            if (mi === idx) {
              m.userData.isTargeted = true;
              // 小さなスケール強調
              const scaleVal = (m.userData.baseScale || 1) * 1.06;
              m.scale.set(scaleVal, scaleVal, scaleVal);
            } else {
              m.userData.isTargeted = false;
              const scaleVal = m.userData.baseScale || 1;
              m.scale.set(scaleVal, scaleVal, scaleVal);
            }
          });
        }
      }
    });
  });
}

function updateAllyHpList(): void {
  const el = document.getElementById('ally-hp-list');
  if (!el) return;
  const fighters = (typeof (window as any).getAllFighters === 'function') ? (window as any).getAllFighters() : [];
  el.innerHTML = fighters.map((f: any) => {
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
    const freshDot = (typeof (window as any).getFreshnessDotHtml === 'function') ? (window as any).getFreshnessDotHtml(f) : '';
    const iconUrl = (typeof (window as any).getFighterIconUrl === 'function') ? (window as any).getFighterIconUrl(f) : '';
    return `
      <div class="ally-card${faintedCls}${activeCls}" data-name="${escapeHtml(f.name)}">
        <div class="ally-card-left">
          <div class="ally-card-icon-wrap" style="position:relative;"><img class="ally-card-icon" src="${iconUrl}" alt="${escapeHtml(f.name)}">${freshDot}</div>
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

function updateBattleHeader(): void {
  const topBonus = document.getElementById('battle-top-bonus');
  if (!topBonus) return;
  const stage = (typeof (window as any).STAGES !== 'undefined' && typeof (window as any).currentStageNo === 'number')
    ? (window as any).STAGES.find((s: any) => s.no === (window as any).currentStageNo)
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
function escapeHtml(s: any): string { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }

function findModelFor(fighter: any): any {
  if (!Array.isArray((window as any).allyModels)) return null;
  return (window as any).allyModels.find((m: any) => m && m.userData && m.userData.fighter === fighter);
}

/* ---------------------------------------------------------
   バトル開始・終了
--------------------------------------------------------- */
function startBattle(enemy: any): void {
  // ボス戦は開始前に一言、会話を挟む (初回のみ。2026/07/26 追加)
  if (enemy.isBoss && typeof (window as any).getBossIntroLines === 'function') {
    const lines = (window as any).getBossIntroLines((window as any).currentStageNo);
    if (lines && typeof (window as any).showDialogueOnce === 'function') {
      triggerStoryBattleCutscene((window as any).currentStageNo, 'intro');
      pushPlayerAwayFromEnemy(enemy, 3.0); // 2026/07/30 追加: 会話中にモデルと重ならないよう距離を取る
      (window as any).showDialogueOnce(`seenBossIntro_stage${(window as any).currentStageNo}`, lines, () => actuallyStartBattle(enemy));
      return;
    }
  }
  // 2026/08/17 修正(バグ): 以前はここ(戦闘開始"前"のフィールド画面)で「タケオが
  // ボタンを指しながら説明する」演出をしていたが、その時点では #btn-normal-atk 等の
  // 戦闘UIがまだ display:none で存在しないため、指マークが一度も表示されずに
  // セリフだけが流れる状態になっていた。実際にボタンが画面に出てから説明するよう、
  // 先に actuallyStartBattle() でバトル画面を開き、その後で説明を挟む形に変更する。
  actuallyStartBattle(enemy);

  const seenFirstBattleAdvice = typeof (window as any).storyFlags !== 'undefined' && (window as any).storyFlags.seenTakeoFirstBattleAdvice;
  if (!enemy.isBoss && !seenFirstBattleAdvice && typeof (window as any).STORY !== 'undefined' && (window as any).STORY.takeoFirstBattleAdvice && typeof (window as any).showDialogueOnce === 'function') {
    setActionButtons(false); // 説明が終わるまで誤操作できないようにする
    (window as any).showDialogueOnce('seenTakeoFirstBattleAdvice', (window as any).STORY.takeoFirstBattleAdvice, () => {
      startBattleTutorialPractice();
    });
  }
}

/**
 * ボス前後の短いインゲームカットシーン演出。
 * 長い動画を挟まず、画面フラッシュとカメラの揺れだけで「場面が切り替わった」感を出す。
 */
function triggerStoryBattleCutscene(stageNo: number, phase: string = 'intro'): void {
  const colors: Record<number, string> = {
    4: '#142b45', 5: '#54c9ff', 9: '#24101b',
    11: '#332516', 12: '#1b2b1d', 13: '#6f3047',
  };
  const color = colors[stageNo] || '#252033';
  // 2026/08/18 追加: 演出の頭で一瞬BGMを止めて「場面が切り替わった」静寂を作る。
  // intro: フラッシュに合わせてボスBGMを頭から鳴らし直す(ビートが落ちる感じ)。
  // victory: あえて鳴らし直さず、勝利セリフの間は無音のまま → セリフが終わって
  //          unlockNextStageAndSave()のステージクリアBGMが流れた瞬間の余韻を強める。
  if (typeof (window as any).stopBgm === 'function') (window as any).stopBgm();
  if (phase === 'intro' && typeof (window as any).playBgm === 'function' && typeof (window as any).getBossBgm === 'function') {
    const resumeBossBgm = () => (window as any).playBgm((window as any).getBossBgm(stageNo));
    if (typeof (window as any).scopedStoryTimeout === 'function') {
      (window as any).scopedStoryTimeout(resumeBossBgm, 300);
    } else {
      setTimeout(resumeBossBgm, 300);
    }
  }
  if (typeof (window as any).triggerBattleFlash === 'function') {
    (window as any).triggerBattleFlash(color, phase === 'victory' ? 0.5 : 0.32);
  }
  if (typeof (window as any).triggerCameraShake === 'function') {
    (window as any).triggerCameraShake(phase === 'victory' ? 0.18 : 0.08);
  }
  if (typeof (window as any).showToast === 'function' && phase === 'intro') {
    const labels: Record<number, string> = { 4: '荒波の向こうから、カニ軍団が現れた…', 5: '海の精霊が試練を始める…', 9: '深海の王が、玉座から立ち上がる…', 11: 'おにぎりロードが挑戦状を掲げた…', 12: '森の奥で、タケオの記憶がざわめく…', 13: '夕焼けの祭壇で、記憶の影が目を覚ます…' };
    if (labels[stageNo]) (window as any).showToast(labels[stageNo]);
  }
}

/**
 * ボスとの会話演出の前に、プレイヤーをボスから一定距離だけ引き離す。
 * (2026/07/30 追加: エンカウント距離が近いままだと、会話ウィンドウ表示中に
 *  カメラとボスモデルが重なって見づらくなるため)
 * 壁にぶつからない範囲でだけ後退させ、無理な場合はその場にとどまる。
 */
function pushPlayerAwayFromEnemy(enemy: any, distance: number): void {
  if (typeof (window as any).player === 'undefined' || !enemy || !enemy.mesh) return;
  const p = (window as any).player;
  const dx = p.position.x - enemy.mesh.position.x;
  const dz = p.position.z - enemy.mesh.position.z;
  const dist = Math.hypot(dx, dz) || 0.001;
  const dirX = dx / dist;
  const dirZ = dz / dist;
  const targetX = enemy.mesh.position.x + dirX * distance;
  const targetZ = enemy.mesh.position.z + dirZ * distance;
  if (typeof (window as any).collidesWithWalls !== 'function' || !(window as any).collidesWithWalls(targetX, targetZ, 0.4)) {
    p.position.x = targetX;
    p.position.z = targetZ;
    if (typeof p.rotation !== 'undefined') {
      p.rotation.y = Math.atan2(-dirX, -dirZ); // ボスの方を向かせる
    }
  }
}

function actuallyStartBattle(enemy: any): void {
  // 2026/07/31 修正(バグ): 技を発動中に戦闘が終了すると、まれに演出のカメラロックや
  // バナー表示がリセットされないまま残ってしまい、次の戦闘に入った瞬間に
  // 前の技の演出(カメラの寄り・バナー・光条バースト)が一瞬映ってしまうことがあった。
  // 原因を1つずつ潰すより、戦闘開始時に演出系の状態を必ずクリーンな状態へ戻す方が確実なため、
  // ここでまとめてリセットする。
  (window as any).battleActionVariant      = 'default';
  (window as any).battleCameraActionLocked = false;
  (window as any).skillFocusCasterModel    = null;
  const skillBannerEl = document.getElementById('skill-banner');
  const skillBurstEl  = document.getElementById('skill-burst');
  const damagePopupContainer = document.getElementById('damage-popup-container');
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
  const takeoAlreadyPermanent = typeof (window as any).takeoRecruited !== 'undefined' && (window as any).takeoRecruited;
  const takeoStillTaggingAlongStage1 = (window as any).currentStageNo === 1 && !takeoAlreadyPermanent &&
    !(typeof (window as any).storyFlags !== 'undefined' && (window as any).storyFlags.seenBossVictory_stage1);
  if (typeof (window as any).buildTakeoGuestFighter === 'function' &&
      ((enemy.isBoss && ((window as any).currentStageNo === 4 || (window as any).currentStageNo === 9) && !takeoAlreadyPermanent) || takeoStillTaggingAlongStage1)) {
    (window as any).takeoGuestActive = true;
    (window as any).takeoFighter = (window as any).buildTakeoGuestFighter();
  } else {
    (window as any).takeoGuestActive = false;
  }
  // ステージ13ではスイートポテト本人を操作可能なゲストとして必ず戦闘に参加させる。
  // ボス撃破後に正式加入させるため、パーティ満員でもこの章では一時枠を使う。
  const sweetPotatoAlreadyPermanent = typeof (window as any).party !== 'undefined' && (window as any).party.some((f: any) => f.isSweetPotatoAlly);
  if ((window as any).currentStageNo === 13 && !sweetPotatoAlreadyPermanent && typeof (window as any).buildSweetPotatoGuestFighter === 'function') {
    (window as any).sweetPotatoGuestActive = true;
    (window as any).sweetPotatoFighter = (window as any).buildSweetPotatoGuestFighter();
    if (typeof (window as any).markMonsterDiscovered === 'function') (window as any).markMonsterDiscovered('スイートポテト');
  } else {
    (window as any).sweetPotatoGuestActive = false;
    (window as any).sweetPotatoFighter = null;
  }
  const group = (typeof (window as any).buildEncounterGroup === 'function') ? (window as any).buildEncounterGroup(enemy) : [enemy];
  // 2026/08/04 追加: 出会っただけでも図鑑にシルエット登録する(17シート No.2)
  if (typeof (window as any).markMonsterDiscovered === 'function') {
    group.forEach((e: any) => (window as any).markMonsterDiscovered(e.type.name));
  }
  battleState = { enemies: group, targetIdx: 0, isLockedOn: false }; // 2026/08/06: 初期状態はロックオンなし
  pendingActions = [];
  bossReturnScheduled = false;
  // 「つよくなった！」演出画面用の集計を、新しい戦闘のたびにリセットする (2026/08/03 追加)
  if (typeof (window as any).levelUpResultsQueue !== 'undefined') (window as any).levelUpResultsQueue = [];
  // 図鑑新規登録演出のキューも同様に新しい戦闘のたびリセットする (2026/08/06 追加)
  if (typeof (window as any).pendingDexNewRegistrations !== 'undefined') (window as any).pendingDexNewRegistrations = [];
  // 状態異常のリセット (前回のバトルの束縛・攻撃力低下を持ち越さない)
  if (typeof (window as any).getAllFighters === 'function') {
    (window as any).getAllFighters().forEach((f: any) => {
      f.atkDebuffMult = 1; f.atkDebuffTurns = 0; f.bound = false;
      f.critBuffPct = 0; f.critBuffTurns = 0;
    });
  }
  group.forEach((e: any) => { e.atkDebuffMult = 1; e.atkDebuffTurns = 0; e.bound = false; });

  const battleTitleEl = document.getElementById('battle-title');
  if (battleTitleEl) {
    battleTitleEl.textContent = enemy.isBoss
      ? `ボスが たちふさがった！ ${enemy.type.name}`
      : (group.length > 1
          ? `やせいの ${enemy.type.name} たちが ${group.length}ひき あらわれた！`
          : `やせいの ${enemy.type.name} があらわれた！`);
  }
  const enemyNameEl = document.getElementById('enemy-name');
  if (enemyNameEl && enemy.type) {
    enemyNameEl.textContent =
      enemy.type.name + (enemy.isBoss ? '(ボス)' : '');
  }
  log('戦闘開始！');
  if (typeof (window as any).SFX !== 'undefined') {
    if (enemy.isBoss && typeof (window as any).SFX.bossAppear === 'function') {
      (window as any).SFX.bossAppear();
    } else if (typeof (window as any).SFX.menu === 'function') {
      (window as any).SFX.menu();
    }
  }
  // 通常戦闘は専用BGMに切り替える(ボス戦は既にボスの間でボスBGMが鳴っているのでそのまま)
  if (!enemy.isBoss && typeof (window as any).playBgm === 'function' && (window as any).BGM_PATHS) {
    (window as any).playBgm((window as any).BGM_PATHS.battle);
  }
  if (overlay) overlay.style.display = 'flex';
  if (typeof (window as any).resizeBattleCanvas === 'function') (window as any).resizeBattleCanvas();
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
  if (typeof (window as any).updateBattleBackground === 'function') (window as any).updateBattleBackground();
  
  // 2026/08/02 修正: 「battleScaleの数値」からカメラ引き量を逆算する方式は、
  // モデルの実際の縦横比までは考慮できず、今後追加される敵の形状次第では
  // 同じ問題(全身が見切れる)が再発しかねない。placeBattleModels()を先に呼んで
  // 実際にシーンへ置いたメッシュのTHREE.Box3から高さを実測し、その値からカメラを引く。
  if (typeof (window as any).placeBattleModels === 'function') (window as any).placeBattleModels();
  const sizePullback = (typeof (window as any).computeSizePullbackFromEnemyBounds === 'function')
    ? (window as any).computeSizePullbackFromEnemyBounds() : 0;
  const fighterCount = (typeof (window as any).getAllFighters === 'function') ? (window as any).getAllFighters().length : 1;
  if (typeof (window as any).updateIdleCameraForEnemyCount === 'function') {
    (window as any).updateIdleCameraForEnemyCount(battleState.enemies.length, fighterCount, sizePullback);
  }
  if (typeof (window as any).updateActionCameraForEnemyScale === 'function') {
    (window as any).updateActionCameraForEnemyScale(sizePullback); // ボス戦の時だけ、攻撃演出用カメラも追加で引く
  }
  // 最初のコマンド選択時は全員が映るようにカメラを引いて表示する
  (window as any).battleJustStarted = true;
  if (typeof (window as any).setBattleCameraMode === 'function') (window as any).setBattleCameraMode('action');
  // 入場ズームイン演出
  if (typeof (window as any).triggerEnemyEnterAnimation === 'function') (window as any).triggerEnemyEnterAnimation();
  updateHpBar();
  updateAllyHpList();
  updateBattleHeader();
  startRound();
}

/** このラウンドで全員が選んだ行動 (実行はまだ) — 2026/07/25 追加: 全員選択後に素早さ順で一斉実行するため */
let pendingActions: any[] = [];
let queuedFighters: any[] = []; // プレイヤーがコマンドを選んだ順に積むスタック（戻る操作で使う）;

/**
 * コマンドを1つキューに積んで、次のなかまのコマンド選択に進む。
 * 全員選び終わったら resolveRound() が呼ばれて一斉に実行される。
 */
function queueAction(fighter: any, run: () => Promise<void> | void, opts: { isDefend?: boolean } = {}): void {
  setActionButtons(false);
  const getSpd = (typeof (window as any).getSpeed === 'function') ? (window as any).getSpeed : ((f: any) => f.spd || 10);
  // pendingActions に行動を保存する際に fighter 参照も保持しておく
  pendingActions.push({ fighter, speed: getSpd(fighter), run, isDefend: !!opts.isDefend });
  queuedFighters.push(fighter);
  nextActor();
}

/** 直前にキューに入れた行動を取り消して、前のキャラへ戻す (UIの「もどる」ボタン用) */
function undoLastQueuedAction(): void {
  if (queuedFighters.length === 0) return;
  // pendingActionsは同順で積まれているはずなので末尾を取り除く
  pendingActions.pop();
  const lastFighter = queuedFighters.pop();

  if (activeFighter && activeFighter !== lastFighter) {
    turnQueue.unshift(activeFighter);
  }
  activeFighter = lastFighter;

  if (typeof (window as any).hideAllAllyModels === 'function') (window as any).hideAllAllyModels();
  if (typeof (window as any).showAllyModel === 'function') (window as any).showAllyModel(activeFighter, true);
  if (typeof (window as any).setBattleCameraMode === 'function') (window as any).setBattleCameraMode('action');
  setActionButtons(true);
  updateCommandUI();
}

if (btnCmdBack) {
  btnCmdBack.addEventListener('click', () => {
    undoLastQueuedAction();
  });
}

/** 新しいラウンドを開始する (パーティ全員の行動キューを組み直す) */
function startRound(): void {
  if (!battleState) return;
  // 前ラウンドで発動した「ぼうぎょ」の効果はここでリセットする
  // (敵の反撃 → finishEnemyTurn → startRound の順で呼ばれるため、
  //  防御の効果が実際に使われた"後"にリセットされる)
  if (typeof (window as any).getAllFighters === 'function') {
    (window as any).getAllFighters().forEach((f: any) => { f.defending = false; });
    turnQueue = (window as any).getAllFighters().filter((f: any) => f.hp > 0);
  } else {
    turnQueue = [];
  }
  // ラウンド開始時は queuedFighters をクリアしておく
  queuedFighters = [];
  nextActor();
}

/** キューから次のキャラを取り出してコマンド選択を促す。全員選び終わったら resolveRound() へ */
function nextActor(): void {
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
  if (typeof (window as any).hideAllAllyModels === 'function') (window as any).hideAllAllyModels();

  // タケオ(ゲストNPC)は操作させず、自動で通常こうげきを行う (2026/07/28 追加)
  if (f.isGuestNPC) {
    if (typeof (window as any).setBattleCameraMode === 'function') (window as any).setBattleCameraMode('idle');
    if (itemPanel) itemPanel.style.display = 'none';
    if (skillPanel) skillPanel.style.display = 'none';
    setActionButtons(false);
    queueAction(f, () => {
      if (typeof (window as any).executeSingleAttack === 'function') {
        return (window as any).executeSingleAttack(f, null);
      }
    });
    return;
  }

  // バトル開始直後の最初の選択ではカメラを引いたままにする
  if ((window as any).battleJustStarted) {
    if (typeof (window as any).setBattleCameraMode === 'function') (window as any).setBattleCameraMode('action');
    (window as any).battleJustStarted = false;
  } else {
    if (typeof (window as any).setBattleCameraMode === 'function') (window as any).setBattleCameraMode('idle');
  }
  if (itemPanel) itemPanel.style.display = 'none';
  if (skillPanel) skillPanel.style.display = 'none';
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
const diamondConfirmPanelEl = document.getElementById('diamond-confirm-panel') as HTMLElement | null;
const diamondConfirmTitleEl = document.getElementById('diamond-confirm-title') as HTMLElement | null;
const diamondConfirmDescEl  = document.getElementById('diamond-confirm-desc') as HTMLElement | null;
const btnDiamondConfirmYes  = document.getElementById('btn-diamond-confirm-yes') as HTMLButtonElement | null;
const btnDiamondConfirmNo   = document.getElementById('btn-diamond-confirm-no') as HTMLButtonElement | null;
let diamondConfirmResolve: ((value: boolean) => void) | null = null;
let diamondConfirmWatchdog: ReturnType<typeof setTimeout> | null = null; // 2026/08/11 追加(重大バグ修正): 下記参照

/**
 * 2026/08/11 修正(重大バグ): 「つかまえる」失敗時に「もういっかい！」の確認ダイアログを
 * 開いたまま何らかの理由(パネル要素が見つからない・ボタンのクリックが何らかの事情で
 * 届かない等)でユーザーの回答を受け取れなかった場合、executeCapture() が
 * `await confirmDiamondPrompt(...)` の行で永遠に停止し、以後ラウンドの残りの行動は
 * おろか次のコマンド選択にも進めず、ボタンが全てグレーアウトしたまま何を押しても
 * 反応が無い「フリーズ」状態になってしまうバグがあった。
 */
function confirmDiamondPrompt(title: string, desc: string): Promise<boolean> {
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
  return new Promise<boolean>(resolve => {
    diamondConfirmResolve = resolve;
    if (diamondConfirmTitleEl) diamondConfirmTitleEl.textContent = title;
    if (diamondConfirmDescEl) diamondConfirmDescEl.textContent  = desc;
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
    if (typeof (window as any).SFX !== 'undefined' && typeof (window as any).SFX.cancel === 'function') (window as any).SFX.cancel();
    if (diamondConfirmPanelEl) diamondConfirmPanelEl.style.display = 'none';
    if (diamondConfirmWatchdog) { clearTimeout(diamondConfirmWatchdog); diamondConfirmWatchdog = null; }
    const r = diamondConfirmResolve; diamondConfirmResolve = null;
    if (r) r(false);
  });
}

function endBattle(): void {
  battleTutorialPracticeActive = false;
  const battleTutorialHint = document.getElementById('battle-tutorial-hint');
  if (battleTutorialHint) battleTutorialHint.style.display = 'none';
  if (typeof (window as any).hideTakeoTutorialCursor === 'function') (window as any).hideTakeoTutorialCursor();
  if (overlay) overlay.style.display = 'none';
  if (itemPanel) itemPanel.style.display = 'none';
  if (skillPanel) skillPanel.style.display = 'none';
  if (typeof (window as any).clearBattleModels === 'function') (window as any).clearBattleModels();
  battleState = null;
  (window as any).takeoGuestActive = false; // タケオはあくまでゲスト参戦なので、戦闘が終わるたびに毎回外れる (2026/07/28 追加、2026/08/14 コメント更新)
  (window as any).sweetPotatoGuestActive = false;
  (window as any).sweetPotatoFighter = null;
  if (typeof (window as any).updatePartyPanel === 'function') (window as any).updatePartyPanel();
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
  const graceMs = typeof (window as any).ENCOUNTER_GRACE_MS === 'number' ? (window as any).ENCOUNTER_GRACE_MS : 3000;
  (window as any).encounterGraceUntil = performance.now() + graceMs;
  resumeExplorationBgm();
}

/**
 * 戦闘終了後の演出をまとめて呼ぶ入り口 (2026/08/06 追加、同日中に順序を再修正)。
 * 「レベルアップ結果 → 戦闘終了(フィールドに戻る) → 図鑑の新規登録」の順で呼ぶ。
 */
function showPostBattlePopups(onDone: () => void): void {
  const afterBattleEnds = () => {
    onDone(); // 戦闘画面を閉じてフィールド/島に戻す
    if (typeof (window as any).showDexRegistrationQueueThen === 'function') {
      (window as any).showDexRegistrationQueueThen(() => {});
    }
    // 2026/08/06 追加: ステージ9のような「小さな決戦アリーナ」で、通常戦(isBoss:false)の
    // 勝利後に次のゲートを出す等の処理をしたい場合の汎用フック。普段はnullなので何も起きない。
    if (typeof (window as any).onArenaEnemyCleared === 'function') {
      const cb = (window as any).onArenaEnemyCleared;
      (window as any).onArenaEnemyCleared = null;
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
const levelupCanvas   = document.getElementById('levelup-canvas') as HTMLCanvasElement | null;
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

let levelupCurrentModel: any = null;
let levelupAnimTime: number     = 0;
let levelupAnimFrameId: number | null  = null;
let levelupRingBaseScale: number = 1;
let levelupFrameCamY: number    = 1;

function resizeLevelupCanvas(): void {
  if (!levelupRenderer || !levelupCanvas) return;
  const w = levelupCanvas.clientWidth  || 300;
  const h = levelupCanvas.clientHeight || 300;
  levelupRenderer.setSize(w, h, false);
  levelupCamera.aspect = w / h;
  levelupCamera.updateProjectionMatrix();
}
window.addEventListener('resize', resizeLevelupCanvas);

/** fighter (トレーナー or パーティのモンスター) からお披露目用モデルを1体組み立てる */
function buildLevelUpDisplayModel(fighter: any): any {
  const model = fighter.isTrainer
    ? (typeof (window as any).buildTrainerModel === 'function' ? (window as any).buildTrainerModel({ clothed: !!(fighter.equips && fighter.equips['服']) }) : new THREE.Group())
    : (fighter.evolved && fighter.typeRef && fighter.typeRef.evolvedBuild ? fighter.typeRef.evolvedBuild({ ally: true }) : (fighter.typeRef && fighter.typeRef.build ? fighter.typeRef.build({ ally: true }) : new THREE.Group()));
  if (typeof (window as any).attachEquipmentVisuals === 'function') (window as any).attachEquipmentVisuals(model, fighter);
  return model;
}

function _levelupCleanupModel(): void {
  if (!levelupCurrentModel) return;
  levelupScene.remove(levelupCurrentModel);
  levelupCurrentModel.traverse((o: any) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m: any) => m.dispose());
  });
  levelupCurrentModel = null;
}

function _levelupAnimate(): void {
  levelupAnimFrameId = requestAnimationFrame(_levelupAnimate);
  levelupAnimTime += 0.016;
  const model = levelupCurrentModel;
  if (model) {
    // ぴょんぴょん弾む「パワーアップ」モーション
    const bounce = Math.abs(Math.sin(levelupAnimTime * 3.1)) * 0.16;
    model.position.y  = bounce;
    model.rotation.y  = Math.sin(levelupAnimTime * 1.5) * 0.22;
    // 腕をあげてバンザイするポーズ(腕の参照を持つ人型モデルのみ。参照が無いモデルは無視される)
    if (model.userData && model.userData.armL) model.userData.armL.rotation.z =  0.18 + 1.55 + Math.sin(levelupAnimTime * 3.1) * 0.15;
    if (model.userData && model.userData.armR) model.userData.armR.rotation.z = -0.18 - 1.55 - Math.sin(levelupAnimTime * 3.1 + 0.4) * 0.15;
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
 */
function showLevelUpResultsIfAny(onDone: () => void): void {
  const results: any[] = (typeof (window as any).levelUpResultsQueue !== 'undefined') ? (window as any).levelUpResultsQueue : [];
  if (typeof (window as any).levelUpResultsQueue !== 'undefined') (window as any).levelUpResultsQueue = [];

  const modal = document.getElementById('levelup-modal');
  if (!results.length || !modal || !levelupRenderer) { onDone(); return; }

  if (typeof (window as any).SFX !== 'undefined' && typeof (window as any).SFX.levelUp === 'function') (window as any).SFX.levelUp();
  // 2026/08/03追加、2026/08/04再復元: とくぎ解放があれば、レベルアップ音の少し後に専用の効果音を重ねる
  if (typeof (window as any).SFX !== 'undefined' && typeof (window as any).SFX.skillReady === 'function' && results.some((r: any) => r.skillUnlocked)) {
    setTimeout(() => (window as any).SFX.skillReady(), 260);
  }

  modal.style.display = 'flex';
  requestAnimationFrame(resizeLevelupCanvas);

  const pagerEl = document.getElementById('levelup-pager');
  if (pagerEl) {
    pagerEl.innerHTML = results.length > 1
      ? results.map((_, i) => `<span class="levelup-dot" data-i="${i}"></span>`).join('')
      : '';
  }
  const dots = pagerEl ? pagerEl.querySelectorAll('.levelup-dot') : [];

  const nameEl    = document.getElementById('levelup-name');
  const lvEl      = document.getElementById('levelup-lv');
  const statsEl   = document.getElementById('levelup-stats');
  const expInner  = document.getElementById('levelup-expbar-inner');
  const badgesEl  = document.getElementById('levelup-badges');
  const closeBtn  = document.getElementById('btn-levelup-close') as HTMLButtonElement | null;

  let idx = 0;

  const showCard = (i: number) => {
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
    const nextExp = (typeof (window as any).calcNextExp === 'function') ? (window as any).calcNextExp(f.level) : 0;
    const maxLv = typeof (window as any).MAX_LEVEL === 'number' ? (window as any).MAX_LEVEL : 50;
    const pct = (f.level >= maxLv || !nextExp) ? 100 : Math.max(2, Math.min(100, Math.round((f.exp / nextExp) * 100)));
    if (nameEl) nameEl.textContent = f.name;
    if (lvEl) lvEl.innerHTML = `Lv.${r.startLevel} <span class="levelup-arrow">→</span> <span class="levelup-lv-new">Lv.${f.level}</span>`;
    if (statsEl) statsEl.textContent = `HP +${r.hpGrow}　こうげき +${r.atkGrow}`;
    if (expInner) {
      expInner.style.width = '0%';
      requestAnimationFrame(() => {
        setTimeout(() => { if (expInner) expInner.style.width = pct + '%'; }, 100);
      });
    }

    const evolvedBadge = r.evolved  ? `<div class="levelup-badge evolve-badge">しんか！</div>` : '';
    const rarityBadge  = r.rarityUp ? `<div class="levelup-badge rarity-badge">★ レアリティ上昇！</div>` : '';
    const skillBadge   = r.skillUnlocked ? `<div class="levelup-badge skill-badge">🌟 とくぎ かいほう！</div>` : '';
    if (badgesEl) badgesEl.innerHTML = evolvedBadge + rarityBadge + skillBadge;

    dots.forEach((d: Element, di: number) => d.classList.toggle('active', di === i));
    if (closeBtn) closeBtn.textContent = (i < results.length - 1) ? 'つぎへ' : 'つづける';
  };

  const onClose = () => {
    if (idx < results.length - 1) { showCard(idx + 1); return; }
    if (levelupAnimFrameId) { cancelAnimationFrame(levelupAnimFrameId); levelupAnimFrameId = null; }
    _levelupCleanupModel();
    modal.style.display = 'none';
    if (closeBtn) closeBtn.removeEventListener('click', onClose);

    // 2026/08/17 追加: 進化した仲間がいる場合、レベルアップ画面の後に専用進化演出を順次再生
    const evolvedEntries = results.filter((r: any) => r.evolved);
    if (evolvedEntries.length > 0) {
      showEvolutionSequence(evolvedEntries, 0, onDone);
    } else {
      onDone();
    }
  };
  if (closeBtn) closeBtn.addEventListener('click', onClose);

  showCard(0);
  if (!levelupAnimFrameId) _levelupAnimate();
}

/**
 * 進化した仲間たちのシネマティック変身演出を順次再生する (2026/08/17 追加)
 */
function showEvolutionSequence(entries: any[], index: number, onDone: () => void): void {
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
function showEvolutionModal(entry: any, onComplete: () => void): void {
  const modal      = document.getElementById('evolution-modal');
  const promptEl   = document.getElementById('evolution-stage-prompt');
  const auraEl     = document.getElementById('evolution-light-aura');
  const iconEl     = document.getElementById('evolution-monster-icon') as HTMLImageElement | null;
  const titleEl    = document.getElementById('evolution-main-title');
  const textEl     = document.getElementById('evolution-congrats-text');
  const statsEl    = document.getElementById('evolution-stats-boost');
  const skillEl    = document.getElementById('evolution-skill-unlock');
  const closeBtn   = document.getElementById('btn-evolution-close') as HTMLButtonElement | null;

  if (!modal || !iconEl) {
    if (onComplete) onComplete();
    return;
  }

  // 初期化: 進化前の姿でパルス発光を開始
  if (promptEl) promptEl.textContent = 'おや……？ ようすが……！';
  iconEl.src = entry.preEvoIconUrl || ((typeof (window as any).getFighterIconUrl === 'function') ? (window as any).getFighterIconUrl(entry.fighter) : '');
  iconEl.className = 'pulsing';
  if (auraEl) auraEl.className = 'active';
  if (titleEl) titleEl.textContent = `${entry.preEvoName || entry.fighter.name}`;
  if (textEl) textEl.textContent = 'からだじゅうが まぶしい光につつまれている……！';
  if (statsEl) statsEl.innerHTML = '';
  if (skillEl) skillEl.style.display = 'none';
  if (closeBtn) closeBtn.style.display = 'none';
  modal.style.display = 'flex';

  if (typeof (window as any).SFX !== 'undefined' && typeof (window as any).SFX.gacha === 'function') (window as any).SFX.gacha();

  // 1.8秒後、変身（ホワイトアウト・姿の切り替え・ファンファーレ）
  setTimeout(() => {
    if (typeof (window as any).triggerScreenFlashGlobal === 'function') (window as any).triggerScreenFlashGlobal('#ffffff', 0.95);
    if (typeof (window as any).triggerCameraShake === 'function') (window as any).triggerCameraShake(0.18);
    if (typeof (window as any).SFX !== 'undefined' && typeof (window as any).SFX.evolve === 'function') (window as any).SFX.evolve();

    const postName = entry.postEvoName || entry.fighter.name;
    iconEl.src = entry.postEvoIconUrl || ((typeof (window as any).getFighterIconUrl === 'function') ? (window as any).getFighterIconUrl(entry.fighter) : '');
    iconEl.className = 'flash-evolve';

    if (promptEl) promptEl.textContent = 'おめでとう！ しんかした！';
    if (titleEl) titleEl.textContent = `【${postName}】`;
    if (textEl) textEl.innerHTML = `<strong>${entry.preEvoName || 'モンスター'}</strong> は <strong>${postName}</strong> に進化した！`;

    // ステータス上昇バッジ
    if (statsEl) {
      statsEl.innerHTML = `
        <div class="evo-stat-badge">HP <span class="grow">+${entry.hpBoost || Math.round(entry.fighter.maxHp * 0.3)}</span></div>
        <div class="evo-stat-badge">こうげき <span class="grow">+${entry.atkBoost || Math.round(entry.fighter.atk * 0.3)}</span></div>
      `;
    }

    // 専用強化技の習得案内
    if (skillEl) {
      if (entry.learnedSkill) {
        skillEl.innerHTML = `
          <div class="skill-title">専用とくぎ習得！「${entry.learnedSkill.name}」</div>
          <div>${entry.learnedSkill.desc || ''} (消費MP: ${entry.learnedSkill.mpCost})</div>
        `;
        skillEl.style.display = 'block';
      } else {
        skillEl.style.display = 'none';
      }
    }

    // 閉じるボタンを表示
    setTimeout(() => {
      if (closeBtn) closeBtn.style.display = 'inline-block';
    }, 400);
  }, 1800);

  const onCloseClick = () => {
    if (closeBtn) closeBtn.removeEventListener('click', onCloseClick);
    modal.style.display = 'none';
    if (auraEl) auraEl.className = '';
    iconEl.className = '';
    if (onComplete) onComplete();
  };
  if (closeBtn) closeBtn.addEventListener('click', onCloseClick);
}
(window as any).showEvolutionModal = showEvolutionModal;

/** 戦闘が終わったとき、探索していた場所のBGMに戻す (2026/07/26 追加) */
function resumeExplorationBgm(): void {
  if (typeof (window as any).playBgm !== 'function') return;
  if ((window as any).currentMapMode === 'bossArena') {
    if (typeof (window as any).getBossBgm === 'function') (window as any).playBgm((window as any).getBossBgm((window as any).currentStageNo));
  } else {
    if (typeof (window as any).getStageBgm === 'function') (window as any).playBgm((window as any).getStageBgm((window as any).currentStageNo));
  }
}

let bossReturnTimeoutId: ReturnType<typeof setTimeout> | null = null;

/**
 * ボス撃破後、しばらくしてから島へ戻る。
 */
function scheduleBossReturn(delayMs: number = 15000): void {
  bossReturnScheduled = true;
  if (bossReturnTimeoutId) clearTimeout(bossReturnTimeoutId);
  bossReturnTimeoutId = setTimeout(() => {
    try {
      if (typeof (window as any).openIslandOverlay === 'function') (window as any).openIslandOverlay();
    } catch (err) {
      const island = document.getElementById('island-overlay');
      if (island) island.style.display = 'flex';
    }
    if (typeof (window as any).showToast === 'function') (window as any).showToast('しまに戻ってきた！');
  }, delayMs);
}

/* ---------------------------------------------------------
   敵の反撃
--------------------------------------------------------- */
/**
 * このラウンドの行動をすべて集め、素早さ順に一斉実行する。
 */
async function resolveRound(): Promise<void> {
  if (!battleState) return;
  if (itemPanel) itemPanel.style.display = 'none';
  if (skillPanel) skillPanel.style.display = 'none';
  activeFighter = null;
  if (activeActorLabel) activeActorLabel.textContent = '';
  if (queueListEl) queueListEl.innerHTML = '';

  const enemyActions = buildEnemyActions();
  // 2026/08/03 修正: 防御はスピードに関係なく必ず先行して効果を発揮させ、かつ
  // 複数人が防御を選んでいた場合は「そうこうげき」と同じように全員同時に
  // 防御の構えを取る演出にする
  const defendActions    = pendingActions.filter(a => a.isDefend);
  const nonDefendActions = pendingActions.filter(a => !a.isDefend);
  defendActions.forEach(a => { if (a.fighter) a.fighter.defending = true; });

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
    if (typeof (window as any).executeGroupDefend === 'function') {
      await (window as any).executeGroupDefend(defendActions.map(a => a.fighter));
    }
    if (!battleState) return;
  }

  for (const action of allActions) {
    if (!battleState) return;
    const enemiesLeft = battleState.enemies.some((e: any) => e.hp > 0);
    const alliesLeft  = (typeof (window as any).getPlayerFighters === 'function')
      ? (window as any).getPlayerFighters().some((f: any) => f.hp > 0) : true;
    if (!enemiesLeft || !alliesLeft) break;
    // 2026/08/03 修正(バグ): 味方がラウンド中(例:先に行動した敵の攻撃)で戦闘不能になった場合、
    // すでに選んでいたコマンドを実行しないようにする。
    if (action.fighter && action.fighter.hp <= 0) continue;
    if (typeof action.run === 'function') await action.run();
    // 2026/08/06 追加: 自分の行動が終わったら、次の行動(特に敵の攻撃)が始まる前に
    // 即座に定位置へ戻す。
    if (typeof (window as any).resetAllAllyPoses === 'function') (window as any).resetAllAllyPoses();
    await wait(500);
  }
  if (!battleState) return;
  finishRoundBookkeeping();
}

/** 生きている敵それぞれの行動を1つずつ組み立てる */
function buildEnemyActions(): any[] {
  if (!battleState) return [];
  const getSpd = (typeof (window as any).getSpeed === 'function') ? (window as any).getSpeed : ((e: any) => e.type?.spd || 10);
  return battleState.enemies
    .filter((e: any) => e.hp > 0)
    .map((e: any) => ({ speed: getSpd(e), run: () => performEnemyAction(e) }));
}

/** 敵1体分の行動を実行する (旧enemyCounterattackを複数体対応にしたもの) */
async function performEnemyAction(e: any): Promise<void> {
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

  const alive = (typeof (window as any).getAllFighters === 'function')
    ? (window as any).getAllFighters().filter((f: any) => f.hp > 0) : [];
  if (alive.length === 0) return;

  // ボスの全体攻撃必殺技 (2026/08/11 追加)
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
  const mesh        = (typeof (window as any).enemyMeshFor === 'function') ? (window as any).enemyMeshFor(e) : e.mesh;
  if (typeof (window as any).showAllyModel === 'function') (window as any).showAllyModel(target, true);
  if (typeof (window as any).setBattleCameraMode === 'function') (window as any).setBattleCameraMode('action');
  await wait(400); // 敵の行動も一拍おいてから繰り出す
  if (!battleState) return;

  // 一定確率で敵も固有属性のとくぎを使ってくる(捕獲後どんな技を使えるかのプレビューにもなる)
  const skillChance = (e.isBoss && e.maxHp >= 300) ? 0.12 : 0.3;
  const skill = (Math.random() < skillChance && (window as any).ELEMENT_SKILLS && e.type)
    ? (window as any).ELEMENT_SKILLS[e.type.element] : null;

  if (skill && skill.healPct) {
    // 水: 攻撃せず自己回復。専用モーションは無いため、従来どおりnormalモーションで代用する。
    if (typeof (window as any).triggerAttackMotion === 'function') {
      (window as any).triggerAttackMotion(mesh, { x: 0, z: 1 }, 'normal', { element: e.type ? e.type.element : null });
    }
    await wait(280);
    if (!battleState) return;
    const healAmt = Math.round(e.maxHp * skill.healPct);
    e.hp = Math.min(e.maxHp, e.hp + healAmt);
    if (typeof (window as any).spawnElementEffect === 'function') (window as any).spawnElementEffect(mesh, e.type.element, { skill: true });
    if (typeof (window as any).showDamagePopup === 'function') (window as any).showDamagePopup(healAmt, false, true, 'enemy');
    updateHpBar();
    await wait(400);
    return;
  }
  // 2026/08/20 追加: 自然(なかまをまもる)は敵全員をかたくする防御バフ。
  if (skill && skill.defBuffMult) {
    if (typeof (window as any).triggerAttackMotion === 'function') {
      (window as any).triggerAttackMotion(mesh, { x: 0, z: 1 }, 'normal', { element: e.type ? e.type.element : null });
    }
    await wait(280);
    if (!battleState) return;
    const livingEnemies = battleState.enemies.filter((en: any) => en.hp > 0);
    livingEnemies.forEach((en: any) => {
      en.defBuffMult = skill.defBuffMult;
      en.defBuffTurns = skill.buffTurns || 3;
    });
    if (typeof (window as any).spawnElementEffect === 'function') (window as any).spawnElementEffect(mesh, e.type.element, { skill: true });
    log(`<span style="color:var(--blue);">${e.type.name} は なかまを まもる たいせいを とった！</span>`);
    await wait(500);
    return;
  }
  // 2026/08/20 追加: 光(たおれた なかまを ふっかつ)。
  if (skill && skill.revivePct) {
    const faintedEnemies = battleState.enemies.filter((en: any) => en.hp <= 0);
    if (faintedEnemies.length > 0) {
      if (typeof (window as any).triggerAttackMotion === 'function') {
        (window as any).triggerAttackMotion(mesh, { x: 0, z: 1 }, 'normal', { element: e.type ? e.type.element : null });
      }
      await wait(280);
      if (!battleState) return;
      const revived = skill.reviveAll ? faintedEnemies : faintedEnemies.slice(0, 1);
      revived.forEach((en: any) => {
        en.hp = Math.max(1, Math.round(en.maxHp * skill.revivePct));
        const revivedMesh = (typeof (window as any).enemyMeshFor === 'function') ? (window as any).enemyMeshFor(en) : en.mesh;
        if (revivedMesh && typeof (window as any).spawnReviveEffect === 'function') (window as any).spawnReviveEffect(revivedMesh);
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
  if (skill && skill.role === 'attack' && typeof skill.dmgMult === 'number') {
    dmg = Math.round(dmg * skill.dmgMult);
  }

  const useBodySlam = e.type.bodySlam && Math.random() < 0.45;
  let motionUsed: string;
  if (e.type && e.type.spikeAttack) {
    motionUsed = 'thrust';
    if (typeof (window as any).triggerAttackMotion === 'function') {
      (window as any).triggerAttackMotion(mesh, { x: 0, z: 1 }, 'thrust', { element: e.type ? e.type.element : null });
    }
    if (typeof (window as any).spawnUltimateWeaponFX === 'function') {
      (window as any).spawnUltimateWeaponFX(mesh, 'spikes', { x: 0, z: 1 });
    }
  } else if (e.type && e.type.ultimateMotion && e.type.ultimateMotion !== 'breath' && (window as any).ULTIMATE_WEAPON_CONFIGS) {
    const wcfg = (window as any).ULTIMATE_WEAPON_CONFIGS[e.type.ultimateMotion];
    motionUsed = wcfg ? wcfg.style : 'normal';
    if (typeof (window as any).triggerAttackMotion === 'function') {
      (window as any).triggerAttackMotion(mesh, { x: 0, z: 1 }, motionUsed, { element: e.type ? e.type.element : null });
    }
    if (typeof (window as any).spawnUltimateWeaponFX === 'function') {
      (window as any).spawnUltimateWeaponFX(mesh, e.type.ultimateMotion, { x: 0, z: 1 });
    }
    if (useBodySlam) dmg = Math.round(dmg * 1.4);
  } else if (useBodySlam) {
    motionUsed = 'bodyslam';
    if (typeof (window as any).triggerAttackMotion === 'function') {
      (window as any).triggerAttackMotion(mesh, { x: 0, z: 1 }, 'bodyslam', { element: e.type ? e.type.element : null });
    }
    dmg = Math.round(dmg * 1.4); // のしかかりは強力
  } else {
    const rand = Math.random();
    motionUsed = rand < 0.2 ? 'spin'
               : rand < 0.4 ? 'jump'
               : rand < 0.6 ? 'wobble'
               : rand < 0.8 ? 'roll'
               : 'normal';
    if (typeof (window as any).triggerAttackMotion === 'function') {
      (window as any).triggerAttackMotion(mesh, { x: 0, z: 1 }, motionUsed, { element: e.type ? e.type.element : null });
    }
  }

  const totalMotionMs = (typeof (window as any).getAttackMotionDuration === 'function')
    ? (window as any).getAttackMotionDuration(motionUsed, true) : 1150;
  const strikeDelayMs = (typeof (window as any).getAttackMotionStrikeDelay === 'function')
    ? (window as any).getAttackMotionStrikeDelay(motionUsed, true) : Math.round(totalMotionMs * 0.5);
  await wait(strikeDelayMs);
  if (!battleState) return;

  let defended = false;
  const defReduction = typeof (window as any).DEFEND_DAMAGE_REDUCTION === 'number' ? (window as any).DEFEND_DAMAGE_REDUCTION : 0.5;
  if (target.defending) {
    dmg = Math.max(1, Math.round(dmg * defReduction));
    defended = true;
  }
  if (target.defBuffTurns > 0) dmg = Math.round(dmg * target.defBuffMult);

  let clothesGuard = false;
  if (target.equips && target.equips['服'] && target.equips['服'].rarity === 5
      && Math.random() < 0.15) {
    dmg = Math.max(1, Math.round(dmg * 0.5));
    clothesGuard = true;
  }

  target.hp = Math.max(0, target.hp - dmg);
  if (defended) log(`<span style="color:var(--defend);">${target.name} は ぼうぎょして ダメージを おさえた！</span>`);
  if (clothesGuard) log(`<span style="color:var(--gold);">✦ ${target.name}の 服が光った！ ダメージを おさえた！</span>`);
  if (typeof (window as any).triggerHitReaction === 'function') (window as any).triggerHitReaction(targetModel, { element: e.type.element });
  if (skill && typeof (window as any).spawnElementEffect === 'function') (window as any).spawnElementEffect(targetModel, e.type.element, { skill: true });
  if (typeof (window as any).showDamagePopup === 'function') (window as any).showDamagePopup(dmg, useBodySlam, false, 'ally');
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

  await wait(Math.max(0, totalMotionMs - strikeDelayMs));
}

/**
 * カニロード専用: 「仲間を呼ぶ」(2026/08/15追加・仕様会議⑧)
 */
async function performBossSummonAlly(e: any): Promise<void> {
  if (!battleState) return;
  e.summonUsed = true;

  const mesh = (typeof (window as any).enemyMeshFor === 'function') ? (window as any).enemyMeshFor(e) : e.mesh;
  if (typeof (window as any).setBattleCameraMode === 'function') (window as any).setBattleCameraMode('action');
  log(`<span style="color:var(--dark);">${e.type.name}の 「${e.type.summonMoveName || 'てかを よぶ'}」！</span>`);
  if (typeof (window as any).showSkillBanner === 'function') (window as any).showSkillBanner(e.type.summonMoveName || 'てかを よぶ', e.type.element);
  if (typeof (window as any).triggerAttackMotion === 'function') (window as any).triggerAttackMotion(mesh, { x: 0, z: 1 }, 'roll', { element: e.type.element });
  const summonMotionMs = (typeof (window as any).getAttackMotionDuration === 'function') ? (window as any).getAttackMotionDuration('roll', true) : 1150;
  await wait(summonMotionMs);
  if (!battleState) return;

  const idxPool = e.type.summonAllyIndices || [];
  if (idxPool.length === 0) return;
  const allyIdx  = idxPool[Math.floor(Math.random() * idxPool.length)];
  const allyType = (window as any).ENEMY_TYPES ? (window as any).ENEMY_TYPES[allyIdx] : null;
  if (!allyType) return;

  const summonedHp = Math.max(1, Math.round(allyType.baseHp * 0.45));
  const summoned = {
    type: allyType, hp: summonedHp, maxHp: summonedHp,
    alive: true, isBoss: false, mesh: null,
    atkDebuffMult: 1, atkDebuffTurns: 0, bound: false,
  };
  battleState.enemies.push(summoned);
  if (typeof (window as any).markMonsterDiscovered === 'function') (window as any).markMonsterDiscovered(allyType.name);

  log(`<span style="color:var(--dark);">${allyType.name}が かけつけた！</span>`);
  if (typeof (window as any).triggerBattleFlash === 'function') (window as any).triggerBattleFlash('#3a2848', 0.35);
  if (typeof (window as any).SFX !== 'undefined' && typeof (window as any).SFX.bossAppear === 'function') (window as any).SFX.bossAppear();

  if (typeof (window as any).placeBattleModels === 'function') (window as any).placeBattleModels();
  updateHpBar();
  updateAllyHpList();
  await wait(500);
}

/**
 * ボス専用: 全体攻撃の必殺技 (2026/08/11 追加、同日「シーンをしっかり入れる」要望で拡張)
 */
async function performBossUltimate(e: any): Promise<void> {
  const mesh    = (typeof (window as any).enemyMeshFor === 'function') ? (window as any).enemyMeshFor(e) : e.mesh;
  const targets = (typeof (window as any).getAllFighters === 'function')
    ? (window as any).getAllFighters().filter((f: any) => f.hp > 0) : [];
  if (targets.length === 0) return;

  if (typeof (window as any).setBattleCameraMode === 'function') (window as any).setBattleCameraMode('action');
  (window as any).battleCameraActionLocked = true; // 演出中はカメラの自動リセットを止める

  /* ---------- 1幕: ボスへスナップカットして「ため」をしっかり見せる ---------- */
  (window as any).battleActionVariant = 'close';
  if ((window as any).battleCameraCurrentPos && (window as any).BATTLE_CAM_ACTION_POS_CLOSE) {
    (window as any).battleCameraCurrentPos.copy((window as any).BATTLE_CAM_ACTION_POS_CLOSE);
  }
  if ((window as any).battleCameraCurrentLook && (window as any).BATTLE_CAM_ACTION_LOOK_CLOSE) {
    (window as any).battleCameraCurrentLook.copy((window as any).BATTLE_CAM_ACTION_LOOK_CLOSE);
  }

  const moveName = (e.isPhase2 && e.type.phase2MoveName) ? e.type.phase2MoveName : (e.type.moveName || `${e.type.name}の とくぎ`);
  const isOnigiriUltimate = e.type.ultimateEffect === 'onigiriRain';

  if (isOnigiriUltimate) {
    log(`<span style="color:var(--red);">${e.type.name}は ちからを ためている……</span>`);
    await wait(700);
    if (!battleState) { (window as any).battleActionVariant = 'default'; (window as any).battleCameraActionLocked = false; return; }
    log(`<span style="color:var(--red);">ちからを かいほうした！</span>`);
  }

  if (e.isPhase2 && e.type.phase2Dialogue) {
    for (const line of e.type.phase2Dialogue) {
      log(`<span style="color:var(--red);">${line}</span>`);
      await wait(550);
      if (!battleState) { (window as any).battleActionVariant = 'default'; (window as any).battleCameraActionLocked = false; return; }
    }
  }

  log(`<span style="color:var(--red);">${e.type.name}の 「${moveName}」！</span>`);
  if (typeof (window as any).showSkillBanner === 'function') (window as any).showSkillBanner(moveName, e.type.element);
  if (typeof (window as any).triggerSkillBurst === 'function') (window as any).triggerSkillBurst(e.type.element);
  if (typeof (window as any).spawnElementEffect === 'function') (window as any).spawnElementEffect(mesh, e.type.element, { skill: true, offsetY: 0.3 });

  await wait(900); // クローズアップ・バナー・バーストをしっかり見せる「ため」の間
  if (!battleState) { (window as any).battleActionVariant = 'default'; (window as any).battleCameraActionLocked = false; return; }

  /* ---------- 2幕: ワイドへ切り替えて全体攻撃を着弾させる ---------- */
  (window as any).battleActionVariant = 'wide'; // パーティ全員入りのワイド画面(そうこうげきと同じ)へ切り替え
  await wait(250);
  if (!battleState) { (window as any).battleActionVariant = 'default'; (window as any).battleCameraActionLocked = false; return; }

  const ultimateMotion = e.type.ultimateMotion;
  const bodyMotionType = ultimateMotion === 'breath' ? 'breath'
    : (ultimateMotion && (window as any).ULTIMATE_WEAPON_CONFIGS ? (window as any).ULTIMATE_WEAPON_CONFIGS[ultimateMotion].style : 'bodyslam');
  if (typeof (window as any).triggerAttackMotion === 'function') {
    (window as any).triggerAttackMotion(mesh, { x: 0, z: 1 }, bodyMotionType, { element: e.type.element });
  }
  if (ultimateMotion === 'breath') {
    if (typeof (window as any).spawnBreathBeamFX === 'function') (window as any).spawnBreathBeamFX(mesh, e.type.element, { x: 0, z: 1 });
  } else if (ultimateMotion) {
    if (typeof (window as any).spawnUltimateWeaponFX === 'function') (window as any).spawnUltimateWeaponFX(mesh, ultimateMotion, { x: 0, z: 1 });
  }
  (window as any).battleActionVariant = 'wide';

  const ultimateTotalMs  = (typeof (window as any).getAttackMotionDuration === 'function') ? (window as any).getAttackMotionDuration(bodyMotionType, true) : 1800;
  const ultimateStrikeMs = (typeof (window as any).getAttackMotionStrikeDelay === 'function') ? (window as any).getAttackMotionStrikeDelay(bodyMotionType, true) : 650;
  await wait(ultimateStrikeMs);
  if (!battleState) { (window as any).battleActionVariant = 'default'; (window as any).battleCameraActionLocked = false; return; }

  let totalDmg = 0;
  const defReduction = typeof (window as any).DEFEND_DAMAGE_REDUCTION === 'number' ? (window as any).DEFEND_DAMAGE_REDUCTION : 0.5;
  for (const target of targets) {
    if (target.hp <= 0) continue;
    const targetModel = findModelFor(target);

    let dmg = Math.max(1, Math.round((e.type.atk || 5) * (0.9 + Math.random() * 0.3)));
    if (e.atkDebuffTurns > 0) dmg = Math.round(dmg * e.atkDebuffMult);

    if (e.isPhase2 && e.type.phase2MoveName) dmg = Math.round(dmg * 1.25);

    let isCrit = false;
    if (e.type.ultimateEffect === 'crit' && Math.random() < (e.type.critChance || 0.4)) {
      isCrit = true;
      dmg = Math.round(dmg * (e.type.critMult || 1.7));
    }

    if (isOnigiriUltimate) {
      dmg = Math.round(dmg * (e.type.ultimateDmgMult || 1.7));
      if (typeof (window as any).spawnOnigiriRainFX === 'function') (window as any).spawnOnigiriRainFX(targetModel);
    }

    let defended = false;
    if (target.defending) {
      dmg = Math.max(1, Math.round(dmg * defReduction));
      defended = true;
    }
    if (target.defBuffTurns > 0) dmg = Math.round(dmg * target.defBuffMult);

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
    if (typeof (window as any).triggerHitReaction === 'function') (window as any).triggerHitReaction(targetModel, { element: e.type.element, big: true });
    if (typeof (window as any).showDamagePopup === 'function') (window as any).showDamagePopup(dmg, true, false, 'ally', isCrit);
    if (target.hp <= 0) log(`${target.name} は たおれた！`);
    await wait(70);
  }

  const survivors = targets.filter(t => t.hp > 0);
  if (e.type.ultimateEffect === 'debuff') {
    survivors.forEach(t => {
      t.atkDebuffMult  = e.type.debuffAtkMult || 0.7;
      t.atkDebuffTurns = e.type.debuffTurns || 2;
    });
    if (survivors.length > 0) log(`<span style="color:var(--dark);">パーティ ぜんいんの こうげきりょくが さがった！</span>`);
  } else if (e.type.ultimateEffect === 'defDown') {
    survivors.forEach(t => {
      t.defBuffMult  = e.type.debuffDefMult || 1.4;
      t.defBuffTurns = e.type.debuffTurns || 2;
    });
    if (survivors.length > 0) log(`<span style="color:var(--dark);">パーティ ぜんいんの ぼうぎょりょくが さがった！</span>`);
  } else if (e.type.ultimateEffect === 'spdDown') {
    survivors.forEach(t => {
      t.spdBuffMult  = e.type.debuffSpdMult || 0.6;
      t.spdBuffTurns = e.type.debuffTurns || 2;
    });
    if (survivors.length > 0) log(`<span style="color:var(--dark);">パーティ ぜんいんの すばやさが さがった！</span>`);
  } else if (isOnigiriUltimate && e.type.stunOnSurvive) {
    if (survivors.length > 0) {
      log(`<span style="color:var(--gold);">${e.type.name}「おれの ひっさつわざを たえるだと!!？？」</span>`);
      e.stunTurns = (e.stunTurns || 0) + 1;
    }
  }

  updateAllyHpList();
  log(`パーティ ぜんいんに ごうけい ${totalDmg} の ダメージ！`);

  const perTargetWaitMs = 70 * targets.length;
  const remainingMotionMs = Math.max(0, (ultimateTotalMs - ultimateStrikeMs) - perTargetWaitMs);
  await wait(700 + remainingMotionMs);
  (window as any).battleActionVariant = 'default';
  (window as any).battleCameraActionLocked = false;
}

/** ラウンド終了後の共通後処理 (勝敗判定・デバフのターン経過・次ラウンドへ) */
function finishRoundBookkeeping(): void {
  if (!battleState) return;
  const stillAlive = (typeof (window as any).getPlayerFighters === 'function')
    ? (window as any).getPlayerFighters().some((f: any) => f.hp > 0) : true;
  if (!stillAlive) {
    if (typeof (window as any).SFX !== 'undefined' && typeof (window as any).SFX.wipe === 'function') (window as any).SFX.wipe();
    const penaltyRatio = typeof (window as any).WIPE_PENALTY_COIN_RATIO === 'number' ? (window as any).WIPE_PENALTY_COIN_RATIO : 0.2;
    const currentCoins = typeof (window as any).coins === 'number' ? (window as any).coins : 0;
    const lostCoins = Math.min(currentCoins, Math.round(currentCoins * penaltyRatio));
    if (typeof (window as any).coins === 'number') (window as any).coins -= lostCoins;
    if (typeof (window as any).updateCurrencyUI === 'function') (window as any).updateCurrencyUI();
    log(lostCoins > 0
      ? `みんな たおれてしまった…しまに はこばれた…(コイン-${lostCoins})`
      : 'みんな たおれてしまった…しまに はこばれた…');
    setActionButtons(false);
    setTimeout(() => {
      endBattle();
      if (typeof (window as any).openIslandOverlay === 'function') (window as any).openIslandOverlay();
      if (typeof (window as any).showToast === 'function') {
        (window as any).showToast(lostCoins > 0 ? `しまに はこばれた…コインを ${lostCoins} おとしてしまった` : 'しまに はこばれた…');
      }
    }, 1600);
    return;
  }

  // 味方にかかった攻撃力低下のターン経過
  if (typeof (window as any).getAllFighters === 'function') {
    (window as any).getAllFighters().forEach((f: any) => {
      if (f.atkDebuffTurns > 0) {
        f.atkDebuffTurns--;
        if (f.atkDebuffTurns <= 0) f.atkDebuffMult = 1;
      }
    });
  }
  // 敵にかかった攻撃力低下のターン経過
  battleState.enemies.forEach((e: any) => {
    if (e.atkDebuffTurns > 0) {
      e.atkDebuffTurns--;
      if (e.atkDebuffTurns <= 0) e.atkDebuffMult = 1;
    }
  });

  // 2026/08/14 追加: 味方にかかった全体バフのターン経過
  if (typeof (window as any).getAllFighters === 'function') {
    (window as any).getAllFighters().forEach((f: any) => {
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
  }

  const enemiesStillAlive = battleState.enemies.some((e: any) => e.hp > 0);
  if (!enemiesStillAlive) return;

  startRound();
}
