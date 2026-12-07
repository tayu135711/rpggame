const assert = require('assert');
const { loadActualFunction } = require('./actual_logic_loader');

// 2026/12/07: calculateBattleCommandCameraTargets が味方の列の収まり計算
// (battleRequiredAllyPlaneDistance)を使うようになったため、実物の補助関数を渡す
const battleHorizontalTan = loadActualFunction('js/battle-camera.ts', 'battleHorizontalTan').invoke;
const battleRequiredAllyPlaneDistance = loadActualFunction(
  'js/battle-camera.ts', 'battleRequiredAllyPlaneDistance', { battleHorizontalTan }
).invoke;
const battleAllyRowExtent = loadActualFunction('js/battle-camera.ts', 'battleAllyRowExtent').invoke;

const frameBattleCommandCamera = loadActualFunction(
  'js/battle-camera.ts',
  'calculateBattleCommandCameraTargets',
  {
    NORMAL_ENEMY_HEIGHT_BASELINE: 1.6, NORMAL_ENEMY_SPAN_BASELINE: 2.2,
    battleRequiredAllyPlaneDistance,
    battleHorizontalTan,
  }
).invoke;
const frameCinematicSideCamera = loadActualFunction(
  'js/battle-camera.ts',
  'calculateCinematicSideCameraDistance'
).invoke;

const ordinaryEnemy = frameBattleCommandCamera(0, -0.1, 0, 0.8, -2.5, 1.6, 1.8);
const oversizedEnemy = frameBattleCommandCamera(0, -0.1, 0, 2.1, -2.5, 4.2, 5.5);

// 2026/12/07: 列の広がりに張り出すパーツ(釣り竿等)の分を含めたため、
// 味方1人でも少しだけ引く(1.75→約2.25)。肩越しの画自体は維持する。
assert(ordinaryEnemy.position.z >= 1.75 && ordinaryEnemy.position.z <= 2.6, 'ordinary enemies keep the familiar command framing (slight pullback only)');
assert(ordinaryEnemy.position.x > 0.7, 'ordinary framing keeps the shoulder offset');
assert(oversizedEnemy.position.z > ordinaryEnemy.position.z + 4, 'oversized enemies pull the command camera back');
assert(oversizedEnemy.position.y > ordinaryEnemy.position.y, 'oversized enemies raise the camera');
assert(oversizedEnemy.look.y > ordinaryEnemy.look.y, 'the camera aims higher on oversized enemies');

const leftAlly = frameBattleCommandCamera(-1, -0.1, 0, 1.2, -2.5, 2, 2.2);
const rightAlly = frameBattleCommandCamera(1, -0.1, 0, 1.2, -2.5, 2, 2.2);
assert(leftAlly.position.x < 0 && rightAlly.position.x > 0, 'shoulder framing stays on the active ally side');

const ordinarySideDistance = frameCinematicSideCamera(0, -1.3, 0, -2.5, 2.3, 2.4, 1.6, 1.6, 1.6);
const oversizedSideDistance = frameCinematicSideCamera(0, -1.3, 0, -2.5, 2.3, 2.4, 5.5, 4.2, 4);
assert(oversizedSideDistance > ordinarySideDistance + 2, 'side cuts move outside oversized boss models');

class Vector3 {
  constructor(x = 0, y = 0, z = 0) { this.set(x, y, z); }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  copy(value) { return this.set(value.x, value.y, value.z); }
  add(value) { return this.set(this.x + value.x, this.y + value.y, this.z + value.z); }
  clone() { return new Vector3(this.x, this.y, this.z); }
}

const cameraGlobals = {
  // 2026/12/07: updateActionCameraForEnemyScale が味方の列の引き計算を使うため
  battleAllyRowExtent,
  battleRequiredAllyPlaneDistance,
  THREE: { Vector3 },
  window: {
    battleCameraBase: new Vector3(0, 2.5, 4.6),
    battleCameraLookAt: new Vector3(0, 1, -1.2),
  },
  BATTLE_CAM_ACTION_POS: new Vector3(),
  BATTLE_CAM_ACTION_LOOK: new Vector3(),
  BATTLE_CAM_ACTION_POS_WIDE: new Vector3(),
  BATTLE_CAM_ACTION_LOOK_WIDE: new Vector3(),
  BATTLE_CAM_ACTION_POS_CLOSE: new Vector3(),
  BATTLE_CAM_ACTION_LOOK_CLOSE: new Vector3(),
  BATTLE_CAM_ACTION_POS_MED: new Vector3(),
  BATTLE_CAM_ACTION_LOOK_MED: new Vector3(),
  // 2026/12/03 追加: updateActionCameraForEnemyScale が backWide(全体攻撃の着弾用)も再計算するようになったため。
  BATTLE_CAM_ACTION_POS_BACKWIDE: new Vector3(),
  BATTLE_CAM_ACTION_LOOK_BACKWIDE: new Vector3(),
};

loadActualFunction('js/battle-camera.ts', 'updateActionCameraForEnemyScale', cameraGlobals).invoke(2);
assert(cameraGlobals.BATTLE_CAM_ACTION_POS_MED.z > cameraGlobals.window.battleCameraBase.z, 'medium camera stays in the battle scene');
assert(cameraGlobals.BATTLE_CAM_ACTION_POS_CLOSE.z > cameraGlobals.window.battleCameraBase.z, 'close camera pulls back for oversized enemies');
assert(cameraGlobals.BATTLE_CAM_ACTION_POS_WIDE.z > cameraGlobals.BATTLE_CAM_ACTION_POS_MED.z, 'wide camera remains the most distant action view');

console.log('Battle camera framing tests passed');
