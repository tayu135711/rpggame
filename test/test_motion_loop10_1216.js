// test_motion_loop10_1216.js — モーション点検ループ10(2026/12/16)の回帰固定
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}
const dex = read('js/island-dex.ts');
const stage = read('js/island-stage.ts');
const fishing = read('js/island-fishing.ts');
const story = read('js/story.ts');
const deco = read('js/island-decoration.ts');
const entrance = read('js/story-entrance.ts');
const effects = read('js/battle-effects.ts');
const golem = read('js/models-stone-golem.ts');
const sailing = read('js/sailing.ts');
const party = read('js/party.ts');
const maze = read('js/maze-generate.ts');
const scene = read('js/island-scene.ts');

// 競合マーカーが残っていない(ループ10でmainに残っていた実害の再発防止)
const markerFiles = ['js/maze-generate.ts', 'js/island-scene.ts', 'js/battle-effects.ts', 'js/island-stage.ts', 'js/sailing.ts', 'js/main.ts'];
check('競合マーカーが残っていない',
  markerFiles.every((f) => !/^(<<<<<<< |>>>>>>> |=======$)/m.test(read(f))));
check('階段・橋・ステージ15足場の高さは最大値で統合',
  maze.includes('return Math.max(stairH, bridgeH, platformY, returnGateH, beltH, belt102H, jellyH);') // ループ12: 無限の島帰還門とステージ6ベルト上面、ループ13: 102ベルトとゼリー/氷床上面も統合
  && maze.includes('stage15PlatformHeightAt')
  && maze.includes('bridgeHeightAt(x, z)'));
check('跳ね・飛行・落下中は階段補正しない除外が残る',
  maze.includes('puddingBounce') && maze.includes('stage7PopcornFlight')
  && maze.includes('stage3RipeFall') && maze.includes('surprisePitfallFalling'));
check('境界岩の回転Yと半径更新が両方残る',
  scene.includes('rock.rotation.y = rotationY;')
  && scene.includes('islandBoundaryRockRadius = getCurrentIslandRadius();'));

// 島
check('図鑑happy終了後の逆回転がない(等価角ブレンド)',
  dex.includes('ry: wrapAngle(_viewerModelWrapper.rotation.y)'));
check('釣りアタリ中もウキ・竿・波紋が進む',
  stage.includes("fishingState === 'bite'") || stage.includes('fishingState===\'bite\'')
  || /bite.*updateFishingIdle|updateFishingIdle.*bite/s.test(stage));
check('釣れた魚の着地ピッチが連続',
  fishing.includes('landPitch'));
check('会話トークアニメは開始位相と振幅フェード',
  story.includes('startedAt') && /fade/i.test(story));
check('飾り付け影は経過時間250ms管理',
  deco.includes('DECO_SHADOW_SAFETY_INTERVAL_MS = 250'));
check('登場演出は両端速度0のeaseと距離駆動歩行',
  entrance.includes('travelledDistance') && entrance.includes('walkAmp(t)'));
// ループ13: 料理の目は二値排他表示から、食事側と同じ連続開閉(180ms/840ms境界)へ変更
check('料理の目開閉は180ms/840ms境界で連続開閉',
  stage.includes('const eyeCloseT = smooth((elapsed - 180) / 140) * (1 - smooth((elapsed - 840) / 140));')
  && stage.includes('applyIslandEyeClose(userData, eyeCloseT, animation.eyeBaseScales, animation.eyes)'));

// 戦闘
check('仮想時計停止中は粒子ステップ0',
  effects.includes('if (!(nowMs > prevMs)) return 0;') && effects.includes('battleFxStepSeconds'));
check('復活時にモーションパーツを基準へ戻す',
  effects.includes('resetMotionParts(mesh)') && effects.includes('resetSakuramochiParts(mesh)'));
check('反撃数字は当たる瞬間(775/(0.75*倍速))に出る',
  !effects.includes('775 * (1.15 / 0.75)') && !effects.includes('775*(1.15/0.75)'));
check('ゴーレム溜め咆哮は仮想時計窓',
  !effects.includes('bossChargeGlowAt = Date.now()') && golem.includes('1200'));
check('被弾が着地バウンドに埋もれない',
  effects.includes('triggerSettleBounce') && /hitAnim/.test(effects));
check('ため光・構え盾は被弾等の腕を上書きしない',
  (effects.match(/hitAnim/g) || []).length >= 3);
check('フォーク遅延は仮想時計で数字は命中瞬間',
  !effects.includes('setTimeout(settle, 110)') && !effects.includes('setTimeout(settle,110)'));
check('回復・ため・支援粒子は密度設定を反映',
  (effects.match(/getEffectDensity\(\)/g) || []).length >= 3);

// フィールド
check('航行は会話・メニュー中stepDt=0で凍結',
  sailing.includes('stepDt') && /stepDt = .*0|stepDt=0|blocked \? 0/.test(sailing));
check('ワープ後に追従仲間を即寄せる',
  party.includes('isTeleportJump') || /2以上|teleport/i.test(party));
check('お宝ウインチはdt換算',
  sailing.includes('540') && !sailing.includes('sailSalvageWinchDeg += 9'));
check('トレーナー向きはfaceTargetYaw補間',
  maze.includes('t.mesh.userData.faceTargetYaw = Math.atan2(player.position.x - t.mesh.position.x'));

// 数値不変の目印
check('桜餅の攻撃1150ms・当たる瞬間0.625が不変',
  effects.includes('1150') && effects.includes('0.625'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
