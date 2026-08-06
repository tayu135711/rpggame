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
const btnAuto         = document.getElementById('btn-auto');
// 2026/08/01 削除: btnElementAtk は属性攻撃コマンド廃止に伴い完全撤去
const btnSkill        = document.getElementById('btn-skill');
const btnCapture      = document.getElementById('btn-capture');
const btnDefend       = document.getElementById('btn-defend');
const btnRun          = document.getElementById('btn-run');
const btnItem         = document.getElementById('btn-item');
const itemPanel       = document.getElementById('item-panel');
const itemPanelList   = document.getElementById('item-panel-list');
const btnItemClose    = document.getElementById('btn-item-close');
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
  if (btnAuto) btnAuto.disabled = !enabled;
  btnSkill.disabled      = !enabled;
  // つかまえるは全体の有効/無効に加えて、残り回数が尽きているか、幻の敵なら常にグレーアウト(2026/07/28 追加)
  btnCapture.disabled    = !enabled || captureUsesLeft <= 0 || isCurrentEnemyUncatchable();
  btnDefend.disabled     = !enabled;
  btnRun.disabled        = !enabled;
  btnItem.disabled       = !enabled;
  if (btnCmdBack) btnCmdBack.disabled = !enabled || queuedFighters.length === 0;
}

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
    const skill = ELEMENT_SKILLS[activeFighter.element];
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

  // おまかせ: 誰の番でも常に選べる(2026/08/01 追加)
  if (btnAuto) btnAuto.title = 'このキャラの行動を おまかせで決めるよ';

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
  const pct = Math.max(0, e.hp / e.maxHp);
  const bar = document.getElementById('enemy-hpbar');
  bar.style.width = (pct * 100) + '%';
  bar.className   = 'hpbar-inner' + (pct < 0.25 ? ' critical' : pct < 0.5 ? ' low' : '');
  document.getElementById('enemy-hp-text').textContent =
    `HP ${Math.max(0, Math.ceil(e.hp))}/${e.maxHp}`;
  document.getElementById('enemy-name').textContent =
    e.type.name + (e.isBoss ? '(ボス)' : '');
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
      pushPlayerAwayFromEnemy(enemy, 3.0); // 2026/07/30 追加: 会話中にモデルと重ならないよう距離を取る
      showDialogueOnce(`seenBossIntro_stage${currentStageNo}`, lines, () => actuallyStartBattle(enemy));
      return;
    }
  }
  actuallyStartBattle(enemy);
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

  // ステージ4のボス戦だけ、タケオが一時的にゲスト参戦する (2026/07/28 追加)
  if (enemy.isBoss && currentStageNo === 4 && typeof buildTakeoGuestFighter === 'function') {
    takeoGuestActive = true;
    takeoFighter = buildTakeoGuestFighter();
  } else {
    takeoGuestActive = false;
  }
  const group = buildEncounterGroup(enemy);
  // 2026/08/04 追加: 出会っただけでも図鑑にシルエット登録する(17シート No.2)
  if (typeof markMonsterDiscovered === 'function') {
    group.forEach(e => markMonsterDiscovered(e.type.name));
  }
  battleState = { enemies: group, targetIdx: 0 };
  pendingActions = [];
  bossReturnScheduled = false;
  // 「つよくなった！」演出画面用の集計を、新しい戦闘のたびにリセットする (2026/08/03 追加)
  if (typeof levelUpResultsQueue !== 'undefined') levelUpResultsQueue = [];
  // 状態異常のリセット (前回のバトルの束縛・攻撃力低下を持ち越さない)
  getAllFighters().forEach(f => { f.atkDebuffMult = 1; f.atkDebuffTurns = 0; f.bound = false; });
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
  setActionButtons(true);
  updateCommandUI();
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

function confirmDiamondPrompt(title, desc) {
  return new Promise(resolve => {
    diamondConfirmResolve = resolve;
    if (diamondConfirmTitleEl) diamondConfirmTitleEl.textContent = title;
    if (diamondConfirmDescEl)  diamondConfirmDescEl.textContent  = desc;
    if (diamondConfirmPanelEl) diamondConfirmPanelEl.style.display = 'block';
  });
}
if (btnDiamondConfirmYes) {
  btnDiamondConfirmYes.addEventListener('click', () => {
    if (diamondConfirmPanelEl) diamondConfirmPanelEl.style.display = 'none';
    const r = diamondConfirmResolve; diamondConfirmResolve = null;
    if (r) r(true);
  });
}
if (btnDiamondConfirmNo) {
  btnDiamondConfirmNo.addEventListener('click', () => {
    if (typeof SFX !== 'undefined') SFX.cancel();
    if (diamondConfirmPanelEl) diamondConfirmPanelEl.style.display = 'none';
    const r = diamondConfirmResolve; diamondConfirmResolve = null;
    if (r) r(false);
  });
}

function endBattle() {
  overlay.style.display = 'none';
  itemPanel.style.display = 'none';
  clearBattleModels();
  battleState = null;
  takeoGuestActive = false; // タケオはボス戦限定のゲストなので、戦闘が終わったら外れる (2026/07/28 追加)
  updatePartyPanel();
  // 2026/07/28 修正: 戦闘開始時に隠したparty-panelをフィールドに戻すタイミングで再表示する。
  // ただし島にいる場合(通常は無いが念のため)は表示しない。
  const fieldPartyPanel = document.getElementById('party-panel');
  const islandOpen = document.getElementById('island-overlay')?.style.display !== 'none';
  if (fieldPartyPanel && !islandOpen) fieldPartyPanel.style.display = 'block';
  // 戦闘終了直後にすぐ再エンカウントしないよう猶予を設ける
  encounterGraceUntil = performance.now() + ENCOUNTER_GRACE_MS;
  resumeExplorationBgm();
}

/**
 * 戦闘に勝利したとき、レベルアップしたキャラがいれば「つよくなった！」演出画面を
 * 挟んでから onDone (通常は endBattle) を呼ぶ。誰もレベルアップしていなければ
 * 画面は出さずそのまま onDone を呼ぶ。(2026/08/03 追加)
 */
function showLevelUpResultsIfAny(onDone) {
  const results = (typeof levelUpResultsQueue !== 'undefined') ? levelUpResultsQueue : [];
  if (typeof levelUpResultsQueue !== 'undefined') levelUpResultsQueue = [];

  const modal   = document.getElementById('levelup-modal');
  const cardsEl = document.getElementById('levelup-cards');
  if (!results.length || !modal || !cardsEl) { onDone(); return; }

  if (typeof SFX !== 'undefined') SFX.levelUp();
  // 2026/08/03追加、2026/08/04再復元: とくぎ解放があれば、レベルアップ音の少し後に専用の効果音を重ねる
  if (typeof SFX !== 'undefined' && results.some(r => r.skillUnlocked)) {
    setTimeout(() => SFX.skillReady(), 260);
  }

  cardsEl.innerHTML = results.map(r => {
    const f = r.fighter;
    const nextExp = (typeof calcNextExp === 'function') ? calcNextExp(f.level) : 0;
    const pct = (f.level >= MAX_LEVEL || !nextExp) ? 100 : Math.max(2, Math.min(100, Math.round((f.exp / nextExp) * 100)));
    const evolvedBadge = r.evolved  ? `<div class="levelup-badge evolve-badge">✨ しんか！</div>` : '';
    const rarityBadge  = r.rarityUp ? `<div class="levelup-badge rarity-badge">★ レアリティ上昇！</div>` : '';
    const skillBadge   = r.skillUnlocked ? `<div class="levelup-badge skill-badge">🌟 とくぎ かいほう！</div>` : '';
    return `
      <div class="levelup-card">
        <img class="levelup-card-icon" src="${getFighterIconUrl(f)}" alt="${escapeHtml(f.name)}">
        <div class="levelup-card-body">
          <div class="levelup-card-name">${escapeHtml(f.name)}</div>
          <div class="levelup-card-lv">Lv.${r.startLevel} <span class="levelup-arrow">→</span> <span class="levelup-lv-new">Lv.${f.level}</span></div>
          <div class="levelup-card-stats">HP +${r.hpGrow}　こうげき +${r.atkGrow}</div>
          <div class="levelup-expbar-outer"><div class="levelup-expbar-inner" data-pct="${pct}"></div></div>
          ${evolvedBadge}${rarityBadge}${skillBadge}
        </div>
      </div>`;
  }).join('');

  modal.style.display = 'flex';

  // EXPバーを少し遅らせてアニメーションで伸ばす
  requestAnimationFrame(() => {
    setTimeout(() => {
      cardsEl.querySelectorAll('.levelup-expbar-inner').forEach(el => {
        el.style.width = el.dataset.pct + '%';
      });
    }, 100);
  });

  const closeBtn = document.getElementById('btn-levelup-close');
  const onClose = () => {
    modal.style.display = 'none';
    closeBtn.removeEventListener('click', onClose);
    onDone();
  };
  closeBtn.addEventListener('click', onClose);
}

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

  // 束縛されていたら反撃できない (からみつくツタ の効果)
  if (e.bound) {
    e.bound = false;
    log(`${e.type.name} は からみつかれて うごけない！`);
    await wait(500);
    return;
  }

  const alive = getAllFighters().filter(f => f.hp > 0);
  if (alive.length === 0) return;

  const target      = alive[Math.floor(Math.random() * alive.length)];
  const targetModel = findModelFor(target);
  const mesh         = enemyMeshFor(e);
  showAllyModel(target, true);
  setBattleCameraMode('action');
  await wait(400); // 敵の行動も一拍おいてから繰り出す(のちのち「近づいてくる」モーションを挟む余地を作っておく)
  if (!battleState) return;
  triggerAttackMotion(mesh, { x: 0, z: 1 }, 'normal', { element: e.type ? e.type.element : null });

  // 一定確率で敵も固有属性のとくぎを使ってくる(捕獲後どんな技を使えるかのプレビューにもなる)
  // 2026/08/03 修正: ケガ二マン(水属性・HP880)が回復技(いやしのしずく=最大HPの18%回復)を
  // 通常と同じ30%で使うと、体力が多い分1回の回復量も大きくテンポが悪かったため、
  // HPが多いボス個体は回復の発動確率を下げる
  const skillChance = (e.isBoss && e.maxHp >= 300) ? 0.12 : 0.3;
  const skill = Math.random() < skillChance ? ELEMENT_SKILLS[e.type.element] : null;

  await wait(280);
  if (!battleState) return;

  if (skill && skill.healPct) {
    // 水: 攻撃せず自己回復
    const healAmt = Math.round(e.maxHp * skill.healPct);
    e.hp = Math.min(e.maxHp, e.hp + healAmt);
    spawnElementEffect(mesh, e.type.element, { skill: true });
    showDamagePopup(healAmt, false, true, 'enemy');
    updateHpBar();
    await wait(400);
    return;
  }

  let dmg = Math.max(1, Math.round((e.type.atk || 5) * (0.8 + Math.random() * 0.4)));
  if (e.atkDebuffTurns > 0) dmg = Math.round(dmg * e.atkDebuffMult);
  if (skill) dmg = Math.round(dmg * skill.dmgMult);

  // のしかかり専用モーション (bodySlamフラグがある敵タイプの時)
  const useBodySlam = e.type.bodySlam && Math.random() < 0.45;
  if (useBodySlam) {
    triggerAttackMotion(mesh, { x: 0, z: 1 }, 'bodyslam', { element: e.type ? e.type.element : null });
    dmg = Math.round(dmg * 1.4); // のしかかりは強力
  } else {
    // ランダムにモーションを切り替え
        // ランダムにモーションを切り替え (2026/08/06: 新規モーション wobble/roll を追加)
    const rand = Math.random();
    const motionType = rand < 0.2 ? 'spin'
                     : rand < 0.4 ? 'jump'
                     : rand < 0.6 ? 'wobble'
                     : rand < 0.8 ? 'roll'
                     : 'normal';
    triggerAttackMotion(mesh, { x: 0, z: 1 }, motionType, { element: e.type ? e.type.element : null });
  }

  let defended = false;
  if (target.defending) {
    dmg = Math.max(1, Math.round(dmg * DEFEND_DAMAGE_REDUCTION));
    defended = true;
  }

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

  await wait(useBodySlam ? 1300 : 450);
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

