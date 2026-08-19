/* =========================================================
   battle-camera.js — バトル: カメラワーク
   (旧 battle.js を分割 / 2026/08/03 リファクタ)
   内容: 「敵に注目」モードと「行動を映す」モードを行き来するバトルカメラ制御
   依存: battle-scene.js (battleCamera, battleState等)
   読み込み順: battle-scene.js → battle-camera.js → battle-effects.js → ...
========================================================= */

/* ---------------------------------------------------------
   バトルカメラ: 「敵に注目」モードと「行動を映す」モードを行き来する
   コマンド選択中は敵だけがアップで映り、誰かが行動する瞬間だけ
   カメラが引いて味方も画面に入ってくる。
--------------------------------------------------------- */
const BATTLE_CAM_IDLE_POS    = new THREE.Vector3(0, 1.75, 0.6);
const BATTLE_CAM_IDLE_LOOK   = new THREE.Vector3(0, 1.05, -1.6);
const BATTLE_CAM_ACTION_POS  = battleCameraBase.clone();
const BATTLE_CAM_ACTION_LOOK = battleCameraLookAt.clone();
// 追加: 技ごとに異なる行動用カメラポジション（wide/close/medium）
const BATTLE_CAM_ACTION_POS_WIDE  = battleCameraBase.clone().add(new THREE.Vector3(0, 0, 2.4));
const BATTLE_CAM_ACTION_LOOK_WIDE = battleCameraLookAt.clone().add(new THREE.Vector3(0, 0, 0.2));
const BATTLE_CAM_ACTION_POS_CLOSE = battleCameraBase.clone().add(new THREE.Vector3(0, -0.2, -1.6));
const BATTLE_CAM_ACTION_LOOK_CLOSE= battleCameraLookAt.clone().add(new THREE.Vector3(0, 0, 0.9));
const BATTLE_CAM_ACTION_POS_MED   = battleCameraBase.clone().add(new THREE.Vector3(0, 0.1, 0.6));
const BATTLE_CAM_ACTION_LOOK_MED  = battleCameraLookAt.clone().add(new THREE.Vector3(0, 0, 0.1));
let battleActionVariant = 'default'; // 'default' | 'wide' | 'close' | 'medium' | 'skillFocus' — 更新時に参照される
// 2026/07/30 追加(重大バグ修正): 「攻撃モーションが1つも無ければカメラをdefaultに戻す」
// という毎フレームのリセットが、とくぎ/属性攻撃の「ため」演出中(まだ攻撃モーションの
// フラグが立っていない数百msの間)にも毎フレーム発火してしまい、キャラ単独クローズアップ
// (skillFocus)へスナップした直後に即座にdefaultへ戻されて、ズームがほぼ一瞬で
// 消えてしまっていた。演出シーケンス中はこのロックを立てて自動リセットを止める。
let battleCameraActionLocked = false;
// とくぎ発動時、キャラ単独にカメラを寄せる「技演出カメラ」用 (2026/07/28 追加)
// 常に画面全体が映っていた旧演出と違い、使い手だけにカメラを寄せて演出にメリハリを付ける
let skillFocusCasterModel   = null;
const BATTLE_CAM_SKILLFOCUS_POS  = new THREE.Vector3();
const BATTLE_CAM_SKILLFOCUS_LOOK = new THREE.Vector3();

/** skillFocusCasterModel の現在位置から、単独クローズアップ用のカメラ目標を計算する */
function updateSkillFocusCameraTarget() {
  if (!skillFocusCasterModel) return;
  const p = skillFocusCasterModel.position;
  // 2026/08/01 修正: 斜め横アングル→キャラの真正面に変更
  BATTLE_CAM_SKILLFOCUS_POS.set(p.x, 1.35, p.z + 1.2);
  BATTLE_CAM_SKILLFOCUS_LOOK.set(p.x, 1.05, p.z);
}

/**
 * とくぎ発動の瞬間、キャラ単独クローズアップへ「スナップカット」する。
 * (2026/07/28 追加: 参考動画のような、じわっと寄るのではなく
 *  一瞬でパッと切り替わる小気味よいカット演出にするため)
 */
function snapCameraToSkillFocus(fighter) {
  const model = findModelFor(fighter);
  if (!model) return;
  skillFocusCasterModel = model;
  battleActionVariant   = 'skillFocus';
  updateSkillFocusCameraTarget();
  battleCameraCurrentPos.copy(BATTLE_CAM_SKILLFOCUS_POS);
  battleCameraCurrentLook.copy(BATTLE_CAM_SKILLFOCUS_LOOK);
}

/**
 * モーションタイプからカメラバリアントを決めるユーティリティ
 * @param {string} motionType - 'normal'|'spin'|'jump'|'bodyslam' など
 */
function variantForMotion(motionType) {
  switch (motionType) {
    case 'spin': return 'wide';
    case 'bodyslam': return 'close';
    case 'jump': return 'medium';
    case 'breath': return 'wide'; // 2026/08/16 追加: マロンライダーの「いがいがスパーク」(全体攻撃)向け
    case 'slash': case 'thrust': case 'clamp': case 'smash': return 'close';
    default: return 'default';
  }
}

/**
 * 敵の人数に応じてIDLEカメラの位置を調整する (2026/07/26 修正)
 * 以前は敵が1体のときの近距離(z:0.6)のまま固定されていたため、
 * 2〜3体並んだときに画面の端が切れるほど近すぎる問題があった。
 * (2026/07/27 修正: ボスなど battleScale が大きい敵は、1体でも
 *  近距離カメラだと画面からはみ出るほど大きく映ってしまっていたため、
 *  敵の大きさ分だけ追加でカメラを引くようにした)
 */
/**
 * ボスが画面上部で見切れる問題の修正 (2026/08/02)。
 * 「大きい敵はカメラを引く」という仕組み自体は updateIdleCameraForEnemyCount() として
 * コード上にあり、コマンド選択中のidleカメラでは正しく機能していた。
 * だが実際に攻撃モーションが再生されるactionカメラ(BATTLE_CAM_ACTION_POS/_WIDE等)は
 * モジュール読み込み時に一度だけ計算される固定値で、敵のbattleScaleを一切見ていなかった
 * ため、攻撃演出のたびにボスが画面上部で見切れていた。ボス戦の時だけ、idleカメラと同じ
 * 計算式でactionカメラ側にも追加のひき量を適用する。
 */
/**
 * 敵モデルの実測サイズ(THREE.Box3)から、カメラの追加引き量(sizePullback)を計算する。
 * (2026/08/02 追加: 全身表示のBox3実測化)
 *
 * 以前は type.battleScale という「倍率の数値」だけを見てカメラを引いていたが、これだと
 * ・同じ倍率でも縦長/横長のモデルでは実際の見え方が変わる
 * ・今後モンスターが増えるたびに、都度カメラ側の係数を手動で調整する必要がある
 * という弱点があった。placeBattleModels()でシーンに実際に配置された後のメッシュを
 * THREE.Box3で測り、「等倍の標準的な敵の高さ」との差分から引き量を逆算することで、
 * モデル形状が変わっても自動的に適切な引き量になるようにする。
 */
const NORMAL_ENEMY_HEIGHT_BASELINE = 1.6; // 等倍(battleScale未指定)の敵のだいたいの高さの目安
const SIZE_PULLBACK_PER_HEIGHT     = 1.0; // 基準よりどれだけ高いかに対する引き量の係数(要調整ならここだけ変える)

function computeSizePullbackFromEnemyBounds() {
  let maxHeight = NORMAL_ENEMY_HEIGHT_BASELINE;
  enemyBattleModels.forEach(m => {
    const box = new THREE.Box3().setFromObject(m);
    if (box.isEmpty()) return;
    const h = box.max.y - box.min.y;
    if (h > maxHeight) maxHeight = h;
  });
  return Math.max(0, maxHeight - NORMAL_ENEMY_HEIGHT_BASELINE) * SIZE_PULLBACK_PER_HEIGHT;
}

function updateActionCameraForEnemyScale(sizePullback = 0) {
  // 2026/08/02 修正: 単純に後ろへ引くだけだと、手前の味方モデルとボスの脚が
  // 画面上でほぼ同じ高さに重なってしまい、ボスの下半身が味方の頭で隠れて見えなくなる。
  // カメラのY(高さ)側の引き量係数を0.3→0.85へ強化し、見下ろし角度を強めることで
  // 味方の頭とボスの脚の間に画面上の隙間を作り、全身が見えるようにする。
  BATTLE_CAM_ACTION_POS.copy(battleCameraBase).add(new THREE.Vector3(0, sizePullback * 0.85, sizePullback));
  BATTLE_CAM_ACTION_LOOK.copy(battleCameraLookAt).add(new THREE.Vector3(0, sizePullback * 0.15, -sizePullback * 0.3));
  BATTLE_CAM_ACTION_POS_WIDE.copy(battleCameraBase).add(new THREE.Vector3(0, sizePullback * 0.85, 2.4 + sizePullback));
  BATTLE_CAM_ACTION_LOOK_WIDE.copy(battleCameraLookAt).add(new THREE.Vector3(0, sizePullback * 0.15, 0.2 - sizePullback * 0.3));
}

function updateIdleCameraForEnemyCount(enemyCount, allyCount = null, sizePullback = 0) {
  // allyCount を省略した場合は現在のパーティから取得
  if (allyCount === null) allyCount = (typeof getAllFighters === 'function') ? getAllFighters().length : 1;

  // 両側に表示する必要がある幅を見積もる (おおよその基準)
  const totalSpread = Math.max(enemyCount, allyCount);

  // 敵・味方の数に応じてZを後退させ、Yを少し高めにする
  // 2026/08/02 修正: Y側の引き量係数を強化(0.3→0.55など)。ボス(sizePullbackが大きい)の時に
  // 見下ろし角度を強めて、手前の味方の頭とボスの脚が画面上で重ならないようにする。
  if (totalSpread >= 3) {
    BATTLE_CAM_IDLE_POS.set(0, 2.4 + sizePullback * 0.55, 3.2 + sizePullback);
    BATTLE_CAM_IDLE_LOOK.set(0, 1.15, -2.6);
  } else if (totalSpread === 2) {
    BATTLE_CAM_IDLE_POS.set(0, 2.15 + sizePullback * 0.55, 2.1 + sizePullback);
    BATTLE_CAM_IDLE_LOOK.set(0, 1.1, -2.3);
  } else {
    BATTLE_CAM_IDLE_POS.set(0, 1.75 + sizePullback * 0.6, 0.6 + sizePullback);
    BATTLE_CAM_IDLE_LOOK.set(0, 1.05 + sizePullback * 0.15, -1.6 - sizePullback * 0.3);
  }
}

let battleCameraMode = 'idle'; // 'idle' | 'action'
const battleCameraCurrentPos  = BATTLE_CAM_IDLE_POS.clone();
const battleCameraCurrentLook = BATTLE_CAM_IDLE_LOOK.clone();

function setBattleCameraMode(mode) {
  battleCameraMode = mode;
}

/**
 * 味方は常時表示のまま、指定したキャラだけ手前に踏み出して強調表示する。
 * それ以外は待機ポーズ(定位置・等身大)に戻す。
 * (2026/07/27 変更: 以前は行動中の子だけ表示/他は非表示だったが、
 *  常にパーティ全員が見えるようにしてほしいという要望を受けて変更)
 * @param {object}  fighter
 * @param {boolean} show - falseの場合は誰も強調せず全員を待機ポーズに戻す
 */
function showAllyModel(fighter, show = true) {
  resetAllAllyPoses();
  if (!show || !fighter) return;
  const m = findModelFor(fighter);
  if (!m) return;
  const base = m.userData.baseScale || 0.6;
  const highlightScale = base * 1.18;
  m.scale.set(highlightScale, highlightScale, highlightScale);
  m.position.z = (m.userData.baseZ ?? 1.4) + 0.55; // 手前に踏み出す
  m.userData.highlighted = true;
}

/**
 * そうこうげき専用: 参加する味方全員を同時に強調表示する。
 * showAllyModel()は1人だけを強調する前提のため、複数人を同時に踏み出させたい
 * そうこうげきでは使えない。中身は同じロジックを全員分まとめて適用するだけ。
 * (2026/08/02 追加)
 */
function highlightAllyModelsForAllOut(fighters) {
  resetAllAllyPoses();
  fighters.forEach(f => {
    const m = findModelFor(f);
    if (!m) return;
    const base = m.userData.baseScale || 0.6;
    const highlightScale = base * 1.18;
    m.scale.set(highlightScale, highlightScale, highlightScale);
    m.position.z = (m.userData.baseZ ?? 1.4) + 0.55;
    m.userData.highlighted = true;
  });
}

/** 全員を待機ポーズ(等身大・定位置)に戻す。表示状態そのものは変えない(常時表示) */
function resetAllAllyPoses() {
  allyModels.forEach(m => {
    const s = m.userData.baseScale || 0.6;
    m.scale.set(s, s, s);
    if (m.userData.baseX !== undefined) m.position.x = m.userData.baseX;
    if (m.userData.baseZ !== undefined) m.position.z = m.userData.baseZ;
    m.visible = true;
    m.userData.highlighted = false;
  });
}
function hideAllAllyModels() {
  resetAllAllyPoses();
}

let camShakeUntil = 0;
let camShakeMag   = 0;
const CAM_SHAKE_DURATION = 220;

function triggerCameraShake(mag = 0.10) {
  camShakeMag   = mag;
  camShakeUntil = performance.now() + CAM_SHAKE_DURATION;
}

function updateCameraShake() {
  // カメラターゲットはモードとアクションのバリアントで切り替える
  let targetPos, targetLook;
  if (battleCameraMode === 'action') {
    if (battleActionVariant === 'skillFocus') {
      updateSkillFocusCameraTarget();
      targetPos = BATTLE_CAM_SKILLFOCUS_POS;
      targetLook = BATTLE_CAM_SKILLFOCUS_LOOK;
    } else if (battleActionVariant === 'wide') {
      targetPos = BATTLE_CAM_ACTION_POS_WIDE;
      targetLook = BATTLE_CAM_ACTION_LOOK_WIDE;
    } else if (battleActionVariant === 'close') {
      targetPos = BATTLE_CAM_ACTION_POS_CLOSE;
      targetLook = BATTLE_CAM_ACTION_LOOK_CLOSE;
    } else if (battleActionVariant === 'medium') {
      targetPos = BATTLE_CAM_ACTION_POS_MED;
      targetLook = BATTLE_CAM_ACTION_LOOK_MED;
    } else {
      targetPos = BATTLE_CAM_ACTION_POS;
      targetLook = BATTLE_CAM_ACTION_LOOK;
    }
  } else {
    targetPos = BATTLE_CAM_IDLE_POS;
    targetLook = BATTLE_CAM_IDLE_LOOK;
  }

  battleCameraCurrentPos.lerp(targetPos, 0.09);
  battleCameraCurrentLook.lerp(targetLook, 0.09);

  const now = performance.now();
  if (now < camShakeUntil) {
    const t   = (camShakeUntil - now) / CAM_SHAKE_DURATION;
    const mag = camShakeMag * t;
    battleCamera.position.set(
      battleCameraCurrentPos.x + (Math.random() - 0.5) * mag,
      battleCameraCurrentPos.y + (Math.random() - 0.5) * mag,
      battleCameraCurrentPos.z + (Math.random() - 0.5) * mag * 0.5
    );
  } else {
    battleCamera.position.copy(battleCameraCurrentPos);
  }
  battleCamera.lookAt(battleCameraCurrentLook);
}

/** 被弾フラッシュ (白=通常ヒット、金=こうかばつぐん) */
function triggerBattleFlash(color = '#ffffff', peak = 0.45) {
  if (!battleFlashEl) return;
  battleFlashEl.style.transition = 'none';
  battleFlashEl.style.background = color;
  battleFlashEl.style.opacity    = String(peak);
  requestAnimationFrame(() => {
    battleFlashEl.style.transition = 'opacity 0.32s ease-out';
    battleFlashEl.style.opacity    = '0';
  });
}

