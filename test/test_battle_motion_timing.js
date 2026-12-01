const assert = require('assert');
const { loadActualFunction } = require('./actual_logic_loader');

const motionDurations = { normal: 1150, spin: 1450, jump: 1350 };
const strikeRatios = { normal: 0.55, spin: 0.6, jump: 0.85 };
const getAllyAttackMotionTiming = loadActualFunction(
  'js/battle-commands.ts',
  'getAllyAttackMotionTiming',
  {
    window: {
      getAttackMotionDuration: type => motionDurations[type],
      getAttackMotionStrikeDelay: type => Math.round(motionDurations[type] * strikeRatios[type]),
    },
  }
).invoke;

assert.deepStrictEqual(
  JSON.parse(JSON.stringify(getAllyAttackMotionTiming('normal'))),
  { durationMs: 1150, strikeDelayMs: 633 },
  'normal ally attacks use the motion strike keyframe'
);
assert.deepStrictEqual(
  JSON.parse(JSON.stringify(getAllyAttackMotionTiming('spin'))),
  { durationMs: 1450, strikeDelayMs: 870 },
  'spinning skills keep their later strike timing'
);
assert.deepStrictEqual(
  JSON.parse(JSON.stringify(getAllyAttackMotionTiming('jump'))),
  { durationMs: 1350, strikeDelayMs: 1148 },
  'jump skills land at the jump motion strike keyframe'
);

const cameraInterpolationAlpha = loadActualFunction(
  'js/battle-camera.ts',
  'cameraInterpolationAlpha'
).invoke;
const remainingAfterOneSecond = fps => {
  const frameAlpha = cameraInterpolationAlpha(1000 / fps, 84);
  return Math.pow(1 - frameAlpha, fps);
};
const expectedRemaining = Math.exp(-1000 / 84);
for (const fps of [30, 60, 120]) {
  assert(
    Math.abs(remainingAfterOneSecond(fps) - expectedRemaining) < 1e-10,
    `camera interpolation is frame-rate independent at ${fps} FPS`
  );
}

const cameraPosition = { x: 1, y: 2, z: 3 };
const cameraLook = { x: 4, y: 5, z: 6 };
const model = { position: { x: 0, y: 0, z: 0 } };
const focusCameraOnSkill = loadActualFunction(
  'js/battle-camera.ts',
  'focusCameraOnSkill',
  {
    window: { findModelFor: () => model },
    skillFocusCasterModel: null,
    skillCameraFocusStyle: 'wide',
    battleActionVariant: 'default',
    battleCameraCurrentPos: cameraPosition,
    battleCameraCurrentLook: cameraLook,
    updateSkillFocusCameraTarget: () => {},
  }
).invoke;
focusCameraOnSkill({});
assert.strictEqual(cameraPosition.x, 1, 'focusing on a skill does not teleport the camera position');
assert.strictEqual(cameraLook.x, 4, 'focusing on a skill does not teleport the camera target');

console.log('Battle motion timing tests passed');
