// test_motion_loop5_1215.js — モーション点検ループ5(2026/12/15)の回帰固定
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}
const stage = read('js/island-stage.ts');
const life = read('js/island-life.ts');
const appearance = read('js/appearance-chooser.ts');
const dex = read('js/island-dex.ts');
const shop = read('js/island-shop.ts');
const fusion = read('js/island-fusion.ts');
const scene = read('js/island-scene.ts');
const common = read('js/models-common.ts');
const trainer = read('js/models-trainer.ts');
const food = read('js/models-food-monsters.ts');
const golem = read('js/models-stone-golem.ts');
const dragon = read('js/models-dragon-glb.ts');
const camera = read('js/battle-camera.ts');
const effects = read('js/battle-effects.ts');
const online = read('js/online-room.ts');
const field = read('js/field-battle.ts');
const entrance = read('js/story-entrance.ts');
const sailing = read('js/sailing.ts');
const party = read('js/party.ts');
const main = read('js/main.ts');

// 島
// 2026/12/16 追随(loop13): 料理の目は二値切替から連続開閉へ。180msから140msで閉じ、
// 840msから140msで開く。閉じ切り(c>=0.98)では開いた目を隠すので同時表示にはならない。
check('料理の仕上げで目が跳ばず連続に閉じ開きし、閉じ切りでは開いた目が出ない',
  stage.includes('const eyeCloseT = smooth((elapsed - 180) / 140) * (1 - smooth((elapsed - 840) / 140));')
  && stage.includes('applyIslandEyeClose(userData, eyeCloseT, animation.eyeBaseScales, animation.eyes)')
  && stage.includes('userData.openEyes.visible = c < 0.98;')
  && !stage.includes('const eyesClosed = elapsed >= 180'));
check('食事の食べ物は縮んでから消える', stage.includes('swallowShrink'));
check('料理演出中はタブ切替・閉じるができない',
  life.includes('let cookingAnimationActive = false;')
  && life.includes('if (cookingAnimationActive) return;')
  && life.includes("'#cooking-tabs .cooking-tab'"));
check('外見プレビューのまばたきは共通表示に一本化',
  !appearance.includes('blinker(true)') && appearance.includes('まばたきは共通表示'));
check('図鑑アクション割り込みで姿勢が残らない(ループ9で180msブレンド化)',
  dex.includes('viewerBlendFrom')
  && dex.includes('_viewerModelWrapper.position.set(0, 0, 0);'));
check('図鑑自動回転・島カメラはdt換算',
  dex.includes('_spherical.theta += 0.006 * frameDt * 60;')
  && stage.includes('const camLerp = (k: number) => 1 - Math.pow(1 - k, camDt * 60);'));
check('メニュー・会話中は島住民も止まる',
  stage.indexOf('島住民もメニュー・会話中は止める') > stage.indexOf('isIslandMenuOpen()'));
check('店主ムキムキマンの腕は待機で揺れる',
  shop.includes('npc.userData.armR.rotation.x = Math.sin(mukimukiShopIdleTime * 1.8) * 0.12 - 0.1;')
  && shop.includes('npc.userData.armL.rotation.x = Math.cos(mukimukiShopIdleTime * 1.5) * 0.08;'));
check('タケオ・ムキムキの頷きが二値で跳ばない',
  !scene.includes('> 0.8 ? 0.08 : 0')
  && scene.includes('Math.max(0, Math.sin(takeoIdleTime * 0.5) - 0.8) / 0.2'));

// 戦闘
check('素材ミキサーは戦闘の仮想時計で進む',
  common.includes('const mixerMs =')
  && common.includes('updateFoodMonsterMixer(model, mixerMs)')
  && common.includes('updateStoneGolemMixer(model, mixerMs)')
  && common.includes('updateBlockyHeroMixer(model, mixerMs)'));
check('ひんし・ため拡大を共通表示が消さない',
  common.includes('const busy = model.userData.fainted || model.userData.faintAnim || model.userData.chargeTremble ||'));
// 2026/12/24 追随(最終点検ループ5): ひんし中もクリップは止めたまま、
// ファイターの拳復帰だけ進める形になった。止まる約束自体は維持。
check('ひんし中は素材クリップが止まる',
  food.includes('if (ud.fainted) {')
  && food.includes('ud.foodLastMs = elapsedMs;')
  && food.includes('if (ud.fighterPunchBones) returnFighterPunchPose(model, elapsedMs);')
  && golem.includes('if (ud.fainted) { ud.golemLastMs = elapsedMs; return; }')
  && dragon.includes('if (model.userData.fainted)'));
// loop54追随: 強調は常駐表示の寄せで基準大きさへ織り込む形になった
check('行動中の強調拡大・前進が待機・攻撃でも残る',
  camera.includes('m.userData.highlightFactor = 1.18;')
  && effects.includes("residentBlend(mesh, '_highlightFactorValue',")
  && common.includes('model.scale.multiplyScalar(model.userData.highlightFactor);'));
// 2026/12/16 追随(loop14/15): かばう発動(isCoverTrigger)は構え盾の専用表示が
// 主役のため受け側反応を重ねない条件が加わった。ため開始(charge)を除外する
// 本来の約束はそのまま残っている。
check('対戦のため開始が受け側反応に潰れない',
  // 2026/12/16 追随(loop31): 術者本人への輪・反応重複除外で !pvpBuffIsActor が加わった
  online.includes("if (!pvpBuffIsActor && event.stat !== 'charge' && !isCoverTrigger && typeof window.triggerSupportTargetReaction === 'function')"));
check('宝箱終了時に向きが跳ね戻らない',
  (common.match(/1 - ss\(0\.8, 1, p\)/g) || []).length >= 2);

// フィールド・海
check('フィールドバトル終了後に点滅・予告が残らない',
  field.includes("fbState.phase === 'fight' ? fbState.boss.telegraph : null")
  && field.includes("const hurt = fbState.phase === 'fight' && fbState.time < h.hurtFlashUntil;"));
check('弱点玉はクジラ本体のオフセットに追従する',
  field.includes('_fbOffset') && field.includes('holder.position.set(wp.x + wOff.x'));
check('潮柱は予告円の中心に出る', field.includes('当たる場所(予告円の中心)に柱を出す'));
check('登場演出中は主人公が歩き去れない',
  entrance.includes('(window as any).fieldEventLock = true; // 登場中に主人公が歩き去れないようにする')
  && entrance.includes('(window as any).fieldEventLock = false;'));
check('去る敵船も陸地をすり抜けない',
  sailing.includes('leaveObstacles') && sailing.includes('sailPushOutOfCircles(ship.x, ship.z, leaveObstacles'));
check('係留船も波で揺れる', sailing.includes('const mooredSway = sailHullSway(sailTime, 0, 0,'));
check('トロッコ乗車中は追従が歩行モーションをしない',
  party.includes('if ((window as any).stage16TrolleyRiding) moved = 0;'));
check('ボス会話で仲間の向きが補間され歩行ポーズが付く',
  main.includes('f.mesh.rotation.y = bossDialogueAngleLerp(f.fromRot, f.rot, slide);')
  && main.includes('updateFollowerWalkMotion(f.mesh, slideDt, fSlideDist)'));

// 数値の約束: 攻撃長さ・当たる瞬間などの代表値が変わっていない
check('桜餅の攻撃1150ms・当たる瞬間0.625が不変',
  effects.includes('1150') && effects.includes('0.625'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
