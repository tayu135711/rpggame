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
const BATTLE_CAM_ACTION_POS  = window.battleCameraBase ? window.battleCameraBase.clone() : new THREE.Vector3(0, 2.5, 4.6);
const BATTLE_CAM_ACTION_LOOK = window.battleCameraLookAt ? window.battleCameraLookAt.clone() : new THREE.Vector3(0, 1.0, -1.2);
// 追加: 技ごとに異なる行動用カメラポジション（wide/close/medium）
const BATTLE_CAM_ACTION_POS_WIDE  = BATTLE_CAM_ACTION_POS.clone().add(new THREE.Vector3(0, 0, 2.4));
const BATTLE_CAM_ACTION_LOOK_WIDE = BATTLE_CAM_ACTION_LOOK.clone().add(new THREE.Vector3(0, 0, 0.2));
const BATTLE_CAM_ACTION_POS_CLOSE = BATTLE_CAM_ACTION_POS.clone().add(new THREE.Vector3(0, -0.2, -1.6));
const BATTLE_CAM_ACTION_LOOK_CLOSE= BATTLE_CAM_ACTION_LOOK.clone().add(new THREE.Vector3(0, 0, 0.9));
const BATTLE_CAM_ACTION_POS_MED   = BATTLE_CAM_ACTION_POS.clone().add(new THREE.Vector3(0, 0, 0.1, 0.6));
const BATTLE_CAM_ACTION_LOOK_MED  = BATTLE_CAM_ACTION_LOOK.clone().add(new THREE.Vector3(0, 0, 0.1));
let battleActionVariant: string = 'default'; // 'default' | 'wide' | 'close' | 'medium' | 'skillFocus'
let battleCameraActionLocked: boolean = false;
let skillFocusCasterModel: any = null;
let skillCameraFocusStyle = 'close';
const BATTLE_CAM_SKILLFOCUS_POS  = new THREE.Vector3();
const BATTLE_CAM_SKILLFOCUS_LOOK = new THREE.Vector3();
const BATTLE_CAM_SKILL_BEAT_POS  = new THREE.Vector3();
const BATTLE_CAM_SKILL_BEAT_LOOK = new THREE.Vector3();
let skillCameraBeatUntil = 0;
let skillCameraBeatPower = 0;

/** 特技の命中・発動瞬間に、カメラを一拍だけ寄せて攻撃感を出す。 */
function triggerSkillCameraBeat(power: number = 0.18): void {
  skillCameraBeatUntil = battleNow() + 260;
  skillCameraBeatPower = Math.max(skillCameraBeatPower, power);
  triggerCameraShake(Math.max(0.07, power * 0.55));
}
window.triggerSkillCameraBeat = triggerSkillCameraBeat;

/** skillFocusCasterModel の現在位置から、単独クローズアップ用のカメラ目標を計算する */
function updateSkillFocusCameraTarget(): void {
  if (!skillFocusCasterModel) return;
  const p = skillFocusCasterModel.position;
  const style = skillCameraFocusStyle;
  const distance = style === 'wide' ? 1.85 : style === 'medium' ? 1.45 : style === 'low' ? 1.05 : 1.2;
  const height = style === 'wide' ? 1.62 : style === 'low' ? 1.08 : 1.35;
  BATTLE_CAM_SKILLFOCUS_POS.set(p.x, height, p.z + distance);
  BATTLE_CAM_SKILLFOCUS_LOOK.set(p.x, style === 'low' ? 0.88 : 1.05, p.z);
}

function setSkillCameraStyle(style: string = 'close'): void {
  skillCameraFocusStyle = style;
  updateSkillFocusCameraTarget();
}
window.setSkillCameraStyle = setSkillCameraStyle;

/**
 * とくぎ発動の瞬間、キャラ単独クローズアップへ「スナップカット」する。
 */
function snapCameraToSkillFocus(fighter: any): void {
  const findModelFn = window.findModelFor;
  const model = typeof findModelFn === 'function' ? findModelFn(fighter) : null;
  if (!model) return;
  skillFocusCasterModel = model;
  skillCameraFocusStyle = 'close';
  battleActionVariant   = 'skillFocus';
  updateSkillFocusCameraTarget();
  battleCameraCurrentPos.copy(BATTLE_CAM_SKILLFOCUS_POS);
  battleCameraCurrentLook.copy(BATTLE_CAM_SKILLFOCUS_LOOK);
}

/**
 * モーションタイプからカメラバリアントを決めるユーティリティ
 */
function variantForMotion(motionType: string): string {
  switch (motionType) {
    case 'spin': return 'wide';
    case 'bodyslam': return 'close';
    case 'jump': return 'medium';
    case 'breath': return 'wide';
    case 'slash': case 'thrust': case 'clamp': case 'smash': return 'close';
    default: return 'default';
  }
}

const NORMAL_ENEMY_HEIGHT_BASELINE = 1.6; // 等倍(battleScale未指定)の敵のだいたいの高さの目安
const SIZE_PULLBACK_PER_HEIGHT     = 1.0; // 基準よりどれだけ高いかに対する引き量の係数(要調整ならここだけ変える)

function computeSizePullbackFromEnemyBounds(): number {
  let maxHeight = NORMAL_ENEMY_HEIGHT_BASELINE;
  const enemyModels: any[] = window.enemyBattleModels || [];
  enemyModels.forEach((m: any) => {
    if (!m) return;
    const box = new THREE.Box3().setFromObject(m);
    if (box.isEmpty()) return;
    const h = box.max.y - box.min.y;
    if (h > maxHeight) maxHeight = h;
  });
  return Math.max(0, maxHeight - NORMAL_ENEMY_HEIGHT_BASELINE) * SIZE_PULLBACK_PER_HEIGHT;
}

function updateActionCameraForEnemyScale(sizePullback: number = 0): void {
  const basePos = window.battleCameraBase || new THREE.Vector3(0, 2.5, 4.6);
  const baseLook = window.battleCameraLookAt || new THREE.Vector3(0, 1.0, -1.2);
  BATTLE_CAM_ACTION_POS.copy(basePos).add(new THREE.Vector3(0, sizePullback * 0.85, sizePullback));
  BATTLE_CAM_ACTION_LOOK.copy(baseLook).add(new THREE.Vector3(0, sizePullback * 0.15, -sizePullback * 0.3));
  BATTLE_CAM_ACTION_POS_WIDE.copy(basePos).add(new THREE.Vector3(0, sizePullback * 0.85, 2.4 + sizePullback));
  BATTLE_CAM_ACTION_LOOK_WIDE.copy(baseLook).add(new THREE.Vector3(0, sizePullback * 0.15, 0.2 - sizePullback * 0.3));
}

function updateIdleCameraForEnemyCount(enemyCount: number, allyCountArg: number | null = null, sizePullback: number = 0): void {
  let allyCount: number;
  if (allyCountArg === null) {
    const getFightersFn = window.getAllFighters;
    allyCount = typeof getFightersFn === 'function' ? getFightersFn().length : 1;
  } else {
    allyCount = allyCountArg;
  }

  const totalSpread = Math.max(enemyCount, allyCount);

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

let battleCameraMode: string = 'idle'; // 'idle' | 'action'
const battleCameraCurrentPos  = BATTLE_CAM_IDLE_POS.clone();
const battleCameraCurrentLook = BATTLE_CAM_IDLE_LOOK.clone();
const battleCameraCinematicPos = new THREE.Vector3();
const battleCameraCinematicLook = new THREE.Vector3();

function beginBattleCameraCinematic(mesh: any, distance: number = 3.8, heightOffset: number = 1.1): void {
  if (!mesh) return;
  const bounds = new THREE.Box3().setFromObject(mesh);
  const targetY = bounds.isEmpty() ? 1.1 : Math.min(3.2, Math.max(0.9, bounds.max.y * 0.58));
  battleCameraCinematicPos.set(mesh.position.x, targetY + heightOffset, mesh.position.z + distance);
  battleCameraCinematicLook.set(mesh.position.x, targetY, mesh.position.z);
  battleCameraMode = 'cinematic';
}

function endBattleCameraCinematic(): void {
  battleCameraMode = 'action';
}

function setBattleCameraMode(mode: string): void {
  battleCameraMode = mode;
}

/**
 * 戦闘を途中終了した場合にも、次の戦闘へカメラ演出を持ち越さない。
 * 通常の攻撃終了時は各演出側が個別に戻すが、リタイアや強制遷移では
 * その後処理を通らないことがあるため、戦闘ライフサイクル用に一括で戻す。
 */
function resetBattleCameraState(): void {
  battleCameraMode = 'idle';
  battleActionVariant = 'default';
  battleCameraActionLocked = false;
  skillFocusCasterModel = null;
  skillCameraBeatUntil = 0;
  skillCameraBeatPower = 0;
  camShakeUntil = 0;
  camShakeMag = 0;
}

/**
 * 味方は常時表示のまま、指定したキャラだけ手前に踏み出して強調表示する。
 */
function showAllyModel(fighter: any, show: boolean = true): void {
  resetAllAllyPoses();
  if (!show || !fighter) return;
  const findModelFn = window.findModelFor;
  const m = typeof findModelFn === 'function' ? findModelFn(fighter) : null;
  if (!m) return;
  const base = m.userData.baseScale || 0.6;
  const highlightScale = base * 1.18;
  m.scale.set(highlightScale, highlightScale, highlightScale);
  m.position.z = (m.userData.baseZ ?? (window.ALLY_BATTLE_Z ?? 0.2)) + 0.55;
  m.userData.highlighted = true;
}

/**
 * そうこうげき専用: 参加する味方全員を同時に強調表示する。
 */
function highlightAllyModelsForAllOut(fighters: any[]): void {
  resetAllAllyPoses();
  const findModelFn = window.findModelFor;
  fighters.forEach(f => {
    const m = typeof findModelFn === 'function' ? findModelFn(f) : null;
    if (!m) return;
    const base = m.userData.baseScale || 0.6;
    const highlightScale = base * 1.18;
    m.scale.set(highlightScale, highlightScale, highlightScale);
    m.position.z = (m.userData.baseZ ?? (window.ALLY_BATTLE_Z ?? 0.2)) + 0.55;
    m.userData.highlighted = true;
  });
}

/** 全員を待機ポーズ(等身大・定位置)に戻す。 */
function resetAllAllyPoses(): void {
  const allyList: any[] = window.allyModels || [];
  allyList.forEach((m: any) => {
    if (!m) return;
    const s = m.userData.baseScale || 0.6;
    m.scale.set(s, s, s);
    if (m.userData.baseX !== undefined) m.position.x = m.userData.baseX;
    if (m.userData.baseZ !== undefined) m.position.z = m.userData.baseZ;
    const baseRotationY = m.userData.baseRotationY ?? Math.PI;
    if (m.rotation && typeof m.rotation.set === 'function') {
      m.rotation.set(0, baseRotationY, 0);
    } else if (m.rotation) {
      // 軽量なテスト用モックや簡易モデルにも対応する。
      m.rotation.x = 0;
      m.rotation.y = baseRotationY;
      m.rotation.z = 0;
    }
    m.visible = true;
    m.userData.highlighted = false;
  });
}

function hideAllAllyModels(): void {
  resetAllAllyPoses();
}

let camShakeUntil = 0;
let camShakeMag   = 0;
const CAM_SHAKE_DURATION = 220;

function triggerCameraShake(mag: number = 0.10): void {
  // 2026/10/16 追加: 設定の「画面のゆれ」(なし=0 / よわい=0.5 / ふつう=1)を掛ける。画面酔いしやすい人向け
  const shakeScale = (typeof window.getScreenShakeScale === 'function') ? window.getScreenShakeScale() : 1;
  camShakeMag   = mag * shakeScale;
  camShakeUntil = battleNow() + CAM_SHAKE_DURATION;
}

function updateCameraShake(): void {
  let targetPos: any, targetLook: any;
  // 栄養つき総攻撃の専用カメラ。battle-coop.ts が登録する battleCinematic を
  // ここで毎フレーム実際のカメラ座標へ反映する(以前は登録だけされていて死んでいた)。
  const coopCinematic = window.battleCinematic;
  // 2026/10/20 追加: compute(経過ms)を持つ演出(魔法のフォークなど)は、それで直接カメラ位置を決める
  if (coopCinematic && coopCinematic.active && typeof coopCinematic.compute === 'function') {
    const pose = coopCinematic.compute(battleNow() - coopCinematic.start);
    coopCinematic.pos.set(pose.px, pose.py, pose.pz);
    coopCinematic.look.set(pose.lx, pose.ly, pose.lz);
    targetPos = coopCinematic.pos;
    targetLook = coopCinematic.look;
  } else if (coopCinematic && coopCinematic.active && typeof window.computeCoopCamera === 'function') {
    const pose = window.computeCoopCamera(coopCinematic.ctx, battleNow() - coopCinematic.start);
    coopCinematic.pos.set(pose.px, pose.py, pose.pz);
    coopCinematic.look.set(pose.lx, pose.ly, pose.lz);
    targetPos = coopCinematic.pos;
    targetLook = coopCinematic.look;
  } else if (battleCameraMode === 'cinematic') {
    targetPos = battleCameraCinematicPos;
    targetLook = battleCameraCinematicLook;
  } else if (battleCameraMode === 'action') {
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

  const now = battleNow();
  if (now < skillCameraBeatUntil && battleActionVariant === 'skillFocus') {
    const p = (skillCameraBeatUntil - now) / 260;
    const kick = Math.sin((1 - p) * Math.PI) * skillCameraBeatPower;
    BATTLE_CAM_SKILL_BEAT_POS.copy(targetPos);
    BATTLE_CAM_SKILL_BEAT_POS.z -= kick;
    BATTLE_CAM_SKILL_BEAT_LOOK.copy(targetLook);
    BATTLE_CAM_SKILL_BEAT_LOOK.z -= kick * 0.55;
    targetPos = BATTLE_CAM_SKILL_BEAT_POS;
    targetLook = BATTLE_CAM_SKILL_BEAT_LOOK;
    if (p < 0.05) skillCameraBeatPower = 0;
  }
  battleCameraCurrentPos.lerp(targetPos, 0.12);
  battleCameraCurrentLook.lerp(targetLook, 0.12);

  const cam = window.battleCamera;
  if (cam) {
    if (now < camShakeUntil) {
      const t   = (camShakeUntil - now) / CAM_SHAKE_DURATION;
      const mag = camShakeMag * t;
      cam.position.set(
        battleCameraCurrentPos.x + (Math.random() - 0.5) * mag,
        battleCameraCurrentPos.y + (Math.random() - 0.5) * mag,
        battleCameraCurrentPos.z + (Math.random() - 0.5) * mag * 0.5
      );
    } else {
      cam.position.copy(battleCameraCurrentPos);
    }
    cam.lookAt(battleCameraCurrentLook);
  }
}

/** 被弾フラッシュ (白=通常ヒット、金=こうかばつぐん) */
function triggerBattleFlash(color: string = '#ffffff', peak: number = 0.45): void {
  const flashEl = document.getElementById('battle-flash');
  if (!flashEl) return;
  // 2026/10/16 追加: 設定の「画面のフラッシュ」(なし=0 / よわい=0.5 / ふつう=1)
  peak *= (typeof window.getFlashScale === 'function') ? window.getFlashScale() : 1;
  if (peak <= 0.005) return;
  flashEl.style.transition = 'none';
  flashEl.style.background = color;
  flashEl.style.opacity    = String(peak);
  requestAnimationFrame(() => {
    flashEl.style.transition = 'opacity 0.32s ease-out';
    flashEl.style.opacity    = '0';
  });
}

// 2026/09/16 追加: 「画面切り替えがハードカットで、フェードを挟むだけで演出された感が
// 出るのでは」との要望を受けて追加。triggerBattleFlashと似ているが目的が違う:
// battleFlashは「ある瞬間のインパクト」を伝える一瞬の光(peakから0へ即減衰)なのに対し、
// こちらは「画面の切り替わり自体を隠す」ための黒つぶし→復帰。
// 呼び出し側は「これを呼ぶ→(同じ関数内で)DOM表示切り替え→処理を続ける」という順で使う。
// 実際の切り替えはJSが同期的に一瞬で終わるため、非同期化(async/await)はせず、
// 「一瞬で真っ黒にする(transition:none)→次のフレームでゆっくり透明に戻す」という
// 片道フェードだけで、体感上は自然な「暗転からの復帰」に見える。
function triggerSceneFadeReveal(durationMs: number = 260): void {
  const el = document.getElementById('scene-fade-overlay');
  if (!el) return;
  el.style.transition = 'none';
  el.style.opacity = '1';
  void el.offsetWidth; // reflowを挟んで、真っ黒な状態を一度確実に反映させる
  requestAnimationFrame(() => {
    el.style.transition = `opacity ${durationMs}ms ease-out`;
    el.style.opacity = '0';
  });
}
window.triggerSceneFadeReveal = triggerSceneFadeReveal;


/* ---------------------------------------------------------
   演出: 会心の一撃 (クリティカル) 専用エフェクト (2026/09 追加)
   これまでは赤文字ポップアップとログの「会心の一撃！」だけだったので、
   フラッシュ・カメラの一瞬のズームパンチ・「会心の一撃」カットインスタンプを
   まとめて発火する。showDamagePopup(battle-scene.js)からcrit=trueの時だけ呼ばれる。
--------------------------------------------------------- */
function triggerCriticalHitEffect(): void {
  triggerBattleFlash('#ff4a30', 0.55);
  triggerCameraShake(0.2);
  // 2026/10/16 追加: 会心の一撃は、通常の着弾(55ms)・強い攻撃(90ms)より長く止めて、重さを出す
  triggerHitStop(150);

  const canvasEl = document.getElementById('battle-canvas');
  if (canvasEl) {
    canvasEl.classList.remove('crit-punch');
    void canvasEl.offsetWidth; // reflow でアニメーションを再スタートさせる
    canvasEl.classList.add('crit-punch');
  }

  const stampEl = document.getElementById('crit-stamp');
  if (stampEl) {
    stampEl.classList.remove('show');
    void stampEl.offsetWidth;
    stampEl.classList.add('show');
  }

  if (typeof window.SFX !== 'undefined' && typeof window.SFX.critHit === 'function') window.SFX.critHit();
}
window.triggerCriticalHitEffect = triggerCriticalHitEffect;

window.BATTLE_CAM_IDLE_POS = BATTLE_CAM_IDLE_POS;
window.BATTLE_CAM_IDLE_LOOK = BATTLE_CAM_IDLE_LOOK;
window.BATTLE_CAM_ACTION_POS = BATTLE_CAM_ACTION_POS;
window.BATTLE_CAM_ACTION_LOOK = BATTLE_CAM_ACTION_LOOK;
window.battleActionVariant = battleActionVariant;
window.battleCameraActionLocked = battleCameraActionLocked;
window.battleCameraMode = battleCameraMode;
window.battleCameraCurrentPos = battleCameraCurrentPos;
window.battleCameraCurrentLook = battleCameraCurrentLook;
window.snapCameraToSkillFocus = snapCameraToSkillFocus;
window.variantForMotion = variantForMotion;
window.computeSizePullbackFromEnemyBounds = computeSizePullbackFromEnemyBounds;
window.updateActionCameraForEnemyScale = updateActionCameraForEnemyScale;
window.updateIdleCameraForEnemyCount = updateIdleCameraForEnemyCount;
window.setBattleCameraMode = setBattleCameraMode;
window.resetBattleCameraState = resetBattleCameraState;
window.beginBattleCameraCinematic = beginBattleCameraCinematic;
window.endBattleCameraCinematic = endBattleCameraCinematic;
window.showAllyModel = showAllyModel;
window.highlightAllyModelsForAllOut = highlightAllyModelsForAllOut;
window.resetAllAllyPoses = resetAllAllyPoses;
window.hideAllAllyModels = hideAllAllyModels;
window.triggerCameraShake = triggerCameraShake;
window.updateCameraShake = updateCameraShake;
window.triggerBattleFlash = triggerBattleFlash;



// 2026/08/28 追加: const宣言がwindowに自動で乗らないバグの一括修正(詳細はconfig.ts参照)
window.BATTLE_CAM_ACTION_POS_WIDE = BATTLE_CAM_ACTION_POS_WIDE;
window.BATTLE_CAM_ACTION_LOOK_WIDE = BATTLE_CAM_ACTION_LOOK_WIDE;
window.BATTLE_CAM_ACTION_POS_CLOSE = BATTLE_CAM_ACTION_POS_CLOSE;
window.BATTLE_CAM_ACTION_LOOK_CLOSE = BATTLE_CAM_ACTION_LOOK_CLOSE;
window.BATTLE_CAM_ACTION_POS_MED = BATTLE_CAM_ACTION_POS_MED;
window.BATTLE_CAM_ACTION_LOOK_MED = BATTLE_CAM_ACTION_LOOK_MED;
