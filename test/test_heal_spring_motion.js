/*
  いやしの泉での手上げモーションの回帰テスト。
*/
const { loadActualFunction } = require('./actual_logic_loader');
let passed = 0, failed = 0;
function check(name, condition) {
  if (condition) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}`); }
}

const rotation = () => ({
  x: 0, y: 0, z: 0,
  set(x, y, z) { this.x = x; this.y = y; this.z = z; },
});
// 2026/12/06: モーションはクォータニオンで正準姿勢へ寄せる形になったため、
// THREE.Quaternion の最小モック(copy/clone/slerp/set)を用意し、
// slerp の結果を rotation(Euler XYZ)へ反映して従来の検証を続けられるようにする。
function quatToEulerXYZ(q) {
  const { x, y, z, w } = q;
  const m11 = 1 - 2 * (y * y + z * z), m12 = 2 * (x * y - z * w), m13 = 2 * (x * z + y * w);
  const m22 = 1 - 2 * (x * x + z * z), m23 = 2 * (y * z - x * w);
  const m32 = 2 * (y * z + x * w), m33 = 1 - 2 * (x * x + y * y);
  const ey = Math.asin(Math.max(-1, Math.min(1, m13)));
  return { x: Math.atan2(-m23, m33), y: ey, z: Math.atan2(-m12, m11) };
}
class MockQuaternion {
  constructor(x = 0, y = 0, z = 0, w = 1) { this.x = x; this.y = y; this.z = z; this.w = w; this._sync = null; }
  set(x, y, z, w) { this.x = x; this.y = y; this.z = z; this.w = w; if (this._sync) this._sync(); return this; }
  clone() { return new MockQuaternion(this.x, this.y, this.z, this.w); }
  copy(q) { return this.set(q.x, q.y, q.z, q.w); }
  slerp(q, t) {
    let dot = this.x * q.x + this.y * q.y + this.z * q.z + this.w * q.w;
    const s = dot < 0 ? -1 : 1;
    dot = Math.min(1, Math.abs(dot));
    const theta = Math.acos(dot);
    const sin = Math.sin(theta);
    const a = sin < 1e-6 ? 1 - t : Math.sin((1 - t) * theta) / sin;
    const b = sin < 1e-6 ? t : Math.sin(t * theta) / sin;
    return this.set(
      a * this.x + b * s * q.x,
      a * this.y + b * s * q.y,
      a * this.z + b * s * q.z,
      a * this.w + b * s * q.w,
    );
  }
}
const makeArm = (px) => {
  const arm = { rotation: rotation(), position: { x: px }, quaternion: new MockQuaternion() };
  arm.quaternion._sync = () => {
    const e = quatToEulerXYZ(arm.quaternion);
    arm.rotation.set(e.x, e.y, e.z);
  };
  return arm;
};
let now = 1000;
const frames = [];
const model = {
  rotation: rotation(),
  userData: {
    armL: makeArm(0.4),
    armR: makeArm(-0.4),
    isBlockyHero: true,
    blockyMixerPaused: false,
  },
};
const motion = loadActualFunction('js/main.ts', 'playSpringHealMotion', {
  window: { player: model },
  performance: { now: () => now },
  requestAnimationFrame: (fn) => frames.push(fn),
  THREE: { Quaternion: MockQuaternion },
  armOutwardSign: loadActualFunction('js/main.ts', 'armOutwardSign').invoke,
  computeSpringHealArmQuaternion: loadActualFunction('js/main.ts', 'computeSpringHealArmQuaternion').invoke,
  springHealElapsedMs: loadActualFunction('js/main.ts', 'springHealElapsedMs').invoke,
  // ループ48: 腕の震えが純関数 springHealShimmer へ切り出されたため注入する
  springHealShimmer: loadActualFunction('js/main.ts', 'springHealShimmer').invoke,
});

motion.invoke();
check('主人公のブロックモデルのミキサーを一時停止する', model.userData.blockyMixerPaused === true);
check('両腕の手上げアニメーションを予約する', frames.length === 1);
// ループ35: 経過はフレーム差分の積算(上限50ms)になったため、
// 実フレーム刻みで1500msまで進める(1回で500ms跳ばすと50ms分だけ進む)
while (now < 1500) { now = Math.min(1500, now + 16.7); frames.shift()(); }
// 2026/12/03(第14弾 di): 両腕を頭上へ大きく回す形(左右に ±2.45)から、両腕を前に出す形へ変えた。
// 腕が胴体を突き抜けないよう、x で前に上げて z は外側へ少しだけ開く。
check('モーション中は両腕を前に出す(胴体を突き抜けない)', model.userData.armL.rotation.x < -0.8 && model.userData.armR.rotation.x < -0.8 && model.userData.armL.rotation.z > 0 && model.userData.armR.rotation.z < 0);
while (now < 2800 && frames.length) { now = Math.min(2800, now + 16.7); frames.shift()(); }
check('モーション終了時に腕を戻し、ミキサーを再開する',
  model.userData.armL.rotation.z === 0 && model.userData.armR.rotation.z === 0
    && model.userData.blockyMixerPaused === false && model.userData.fieldHealMotionUntil === 0);

let fallbackClip = '';
const fallback = loadActualFunction('js/main.ts', 'playSpringHealMotion', {
  window: { player: { userData: { isBlockyHero: true } }, playBlockyHeroClip: (_model, clip) => { fallbackClip = clip; } },
  performance: { now: () => now },
  requestAnimationFrame: () => {},
});
fallback.invoke();
check('腕ノードがない場合は主人公の手を使うクリップへフォールバックする', fallbackClip === 'interact-right');

console.log(`Passed: ${passed}, Failed: ${failed}`);
process.exit(failed ? 1 : 0);
