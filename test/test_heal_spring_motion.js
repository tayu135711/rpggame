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
let now = 1000;
const frames = [];
const model = {
  rotation: rotation(),
  userData: {
    armL: { rotation: rotation() },
    armR: { rotation: rotation() },
    isBlockyHero: true,
    blockyMixerPaused: false,
  },
};
const motion = loadActualFunction('js/main.ts', 'playSpringHealMotion', {
  window: { player: model },
  performance: { now: () => now },
  requestAnimationFrame: (fn) => frames.push(fn),
});

motion.invoke();
check('主人公のブロックモデルのミキサーを一時停止する', model.userData.blockyMixerPaused === true);
check('両腕の手上げアニメーションを予約する', frames.length === 1);
now = 1500;
frames.shift()();
// 2026/12/03(第14弾 di): 両腕を頭上へ大きく回す形(左右に ±2.45)から、両腕を前に出す形へ変えた。
// 腕が胴体を突き抜けないよう、x で前に上げて z は外側へ少しだけ開く。
check('モーション中は両腕を前に出す(胴体を突き抜けない)', model.userData.armL.rotation.x < -0.8 && model.userData.armR.rotation.x < -0.8 && model.userData.armL.rotation.z > 0 && model.userData.armR.rotation.z < 0);
now = 2800;
frames.shift()();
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
