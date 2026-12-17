/*
  動きを減らす設定の線引き (2026/12/18 ユーザー依頼)
  ・止めるのは画面全体のゆれと大きなフラッシュだけ
    (getScreenShakeScale / getFlashScale が reduced-motion で0になる)
  ・当たったキャラの反応・倒れる動き・攻撃モーション・星5の吹っ飛びは残す
  ・数値・判定・報酬・解放条件・セーブ形式・攻撃時間・当たる瞬間は不変
*/
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

const gfx = read('js/graphics-settings.ts');
const fx = read('js/battle-effects.ts');
const cam = read('js/battle-camera.ts');
const main = read('js/main.ts');
const corridor = read('js/island-corridor.ts');
const css = read('css/style.css');
const golem = read('js/models-stone-golem.ts');
const behemoth = read('js/models-drowned-behemoth.ts');
const dragon = read('js/models-dragon-glb.ts');

// 画面全体のゆれ・フラッシュは中央倍率で止まる
check('reduced-motionで画面のゆれ倍率が0になる',
  gfx.includes("window.getScreenShakeScale = (): number => (gfxPrefersReducedMotion() ? 0 : gfxShakeScale(gfxSettings.shake));"));
check('reduced-motionで画面のフラッシュ倍率が0になる',
  gfx.includes("window.getFlashScale = (): number => (gfxPrefersReducedMotion() ? 0 : gfxFlashScale(gfxSettings.flash));"));
check('戦闘カメラのゆれ・FOVパンチはゆれ倍率を経由する',
  (cam.match(/getScreenShakeScale/g) || []).length >= 2);
check('戦闘フラッシュ・集中線・衝撃フレームはフラッシュ倍率を経由する',
  cam.includes('peak *= (typeof window.getFlashScale') && cam.includes("fx.classList.toggle('lines', lines && flash > 0)"));
check('フィールド地鳴り・汎用フラッシュも同じ倍率を経由する',
  main.includes('window.getScreenShakeScale() === 0') && main.includes('peak *= (typeof window.getFlashScale'));

// キャラ単体の手応えは残る
check('支援技・受け側反応の振幅はreduced-motionでも落とさない',
  /function supportReducedMotionAmp\(\): number \{\s*return 1;\s*\}/.test(fx));
check('ボスの倒れる動きは等倍で出し、着地のゆれだけ倍率経由で止まる',
  fx.includes('const reduced = false;') && fx.includes('triggerCameraShake(da.giantCollapse ? 0.22 : 0.12);'));
check('被弾の発光(キャラ単体)はフラッシュ設定で止めない',
  fx.includes('function triggerHitEmissiveFlash') && !/triggerHitEmissiveFlash[\s\S]{0,600}getFlashScale/.test(fx));
check('ゴーレムは待機/歩行ループだけ遅くし、攻撃・被弾・倒れるは等速',
  golem.includes("const loopKind = kind === 'idle' || kind === 'walk';"));
check('ベヒモスは待機/歩行ループだけ遅くし、必殺技の体の動きは等倍',
  behemoth.includes("const loopKind = kind === 'idle' || kind === 'walk' || kind === 'swim';")
  && behemoth.includes('computeBehemothUltimatePose(t, false)'));
check('龍の咆哮の体の動きは等倍で残す',
  dragon.includes("dragonDebuffPoseAt(ud.dragonRoarKind || 'awaken', roarElapsed, false)"));

// 学びの回廊の星5演出
check('星5の吹っ飛び・粒子・長さは設定で止めず、光だけフラッシュ倍率で消える',
  corridor.includes('const amp = 1;')
  && corridor.includes('const count = 42;')
  && corridor.includes('const duration = 2100;')
  && corridor.includes("fx.style.setProperty('--corridor-flash', String(flashScale));")
  && !corridor.includes('getScreenShakeScale'));
check('星5の光の回転・拡大はreduced-motionで止め、文字は吹っ飛びの間残る',
  css.includes('#corridor-star5-effect.show { animation-duration: 2.1s; }')
  && /#corridor-star5-effect\.show \.corridor-star5-core,[\s\S]{0,200}animation: none;/.test(css));

console.log(`\ntest_reduced_motion_battle_1218: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
