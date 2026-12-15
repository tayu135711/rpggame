/**
 * test/test_motion_loop12_battle_1216.js — モーション点検ループ12 2周目(戦闘系統)
 * 対象: こんらん着弾 / 龍まねる着弾 / ダメージ数字の実寸頭上 / HPバー保持と最小幅 /
 *       召喚等の入場姿勢 / 素材クリップ被弾上書き防止 / 支援反応×ひんし /
 *       構え盾・ため光の実寸 / overlay rAF キャンセル
 * 実行方法: node test/test_motion_loop12_battle_1216.js
 */
const fs = require('fs');
const path = require('path');
const { stripTypeScriptTypes } = require('node:module');

const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const uiSrc = read('js/battle-ui.ts');
const cmdSrc = read('js/battle-commands.ts');
const fxSrc = read('js/battle-effects.ts');
const sceneSrc = read('js/battle-scene.ts');
const coopSrc = read('js/coop-battle.ts');
const battleCoopSrc = read('js/battle-coop.ts');
const roomSrc = read('js/online-room.ts');
const foodSrc = read('js/models-food-monsters.ts');
const golemSrc = read('js/models-stone-golem.ts');
const dragonSrc = read('js/models-dragon-glb.ts');
const cssSrc = read('css/style.css');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}
function segment(src, startMarker, endMarker) {
  const a = src.indexOf(startMarker);
  const b = endMarker ? src.indexOf(endMarker, a + 1) : -1;
  return (a >= 0 && b > a) ? src.slice(a, b) : '';
}
function evalSegment(code, params, args, returnExpr) {
  const stripped = stripTypeScriptTypes(code);
  return new Function(...params, stripped + `\nreturn ${returnExpr};`)(...args);
}

// ---------- 2. こんらん攻撃の着弾 ----------
check('味方こんらんは得意な動き+着弾時刻待ち(1.15換算)',
  cmdSrc.includes('resolveCharacterNormalMotion(f)') && cmdSrc.includes('wait(motionTiming.strikeDelayMs / 1.15)')
  && !/executeConfusedAllyAttack[\s\S]{0,2000}wait\(280\)/.test(cmdSrc));
check('敵こんらんは攻撃・被弾モーションと対象アンカー付き数字',
  uiSrc.includes('pickEnemyNormalMotion(e.type') && uiSrc.includes('wait(confusedStrikeMs / 1.15)')
  && /triggerHitReaction\(victimMesh/.test(uiSrc) && /showDamagePopup\([\s\S]{0,300}victimMesh/.test(uiSrc));

// ---------- 3. 龍まねる着弾 ----------
check('龍まねるは技モーションの着弾時刻まで待つ(固定800msでない)',
  uiSrc.includes('getAttackMotionStrikeDelay(mimicMotion, true)') && uiSrc.includes('wait(mimicStrikeMs / 1.15)'));
check('龍クリップの山を技ごとの着弾へ合わせる',
  dragonSrc.includes('getAttackMotionStrikeDelay(atk.type, true)'));

// ---------- 5. ダメージ数字の実寸頭上 ----------
check('数字の高さは実寸頭上+余白のみ(固定1.35/1.55でない)',
  sceneSrc.includes('battleModelWorldMetrics(anchor)') && sceneSrc.includes('worldPos.y += headHeight + 0.38'));
check('アンカー無し数字はランダム位置でない',
  !/showDamagePopup[\s\S]{0,2500}Math\.random/.test(sceneSrc.slice(sceneSrc.indexOf('function showDamagePopup'), sceneSrc.indexOf('function showDamagePopup') + 3000)));
check('連携フィニッシュ/ボーナス数字に対象アンカー',
  (battleCoopSrc.match(/showDamagePopup\([\s\S]{0,200}tMesh/g) || []).length >= 2);

// ---------- 6. HPバー保持・最小幅・実数幅 ----------
check('味方カード/敵チップは既存要素保持(署名一致で幅だけ更新)',
  uiSrc.includes('_allyCardSignature') && uiSrc.includes('_chipSignature') && uiSrc.includes('tryRetainCards'));
check('対戦カード/チップも既存要素保持',
  roomSrc.includes('_pvpCardSignature') && roomSrc.includes('_pvpChipSignature'));
check('最小幅は生存中(alive)だけ', cssSrc.includes('.hpbar-inner.alive { min-width:6px; }')
  && cssSrc.includes('.ap-inner.alive { min-width:6px; }')
  && !cssSrc.includes('.hp-row .hpbar-inner { min-width'));
const widthText = evalSegment(
  segment(uiSrc, 'function battleBarWidthText', '\nfunction replaceStatusBadgesHtml'),
  [], [], 'battleBarWidthText');
check('微量HP 1/1000 は 0.1%(空にならない)', widthText(1, 1000) === '0.1%', widthText(1, 1000));
check('HP 0 は 0%', widthText(0, 1000) === '0%');
check('HP 5/60 は 8.33%', widthText(5, 60) === '8.33%', widthText(5, 60));
check('満タンは 100%、超過も 100%止まり', widthText(60, 60) === '100%' && widthText(90, 60) === '100%');

// ---------- 7. 入場姿勢 ----------
check('召喚/分身/復活/形態変化/協力召喚の配線',
  (uiSrc.match(/triggerBattleEntranceForModels/g) || []).length >= 5
  && coopSrc.includes('triggerBattleEntranceForModels')
  && fxSrc.includes('triggerBattleEntranceForModels([(typeof window.enemyMeshFor'));
const entrance = evalSegment(
  segment(fxSrc, 'function triggerBattleEntranceForModels', '\n(window as any).triggerBattleEntranceForModels'),
  ['battleNow'], [() => 1000], 'triggerBattleEntranceForModels');
const mkModel = (ud) => ({ userData: ud, position: { y: 5 }, scale: { v: 1, setScalar(x) { this.v = x; } } });
const newModel = mkModel({ baseScale: 2 });
const faintedModel = mkModel({ baseScale: 2, fainted: true });
entrance([newModel, faintedModel, null, undefined]);
check('新規個体だけ入場姿勢(小さい状態から開始)',
  !!newModel.userData.enterAnim && newModel.scale.v === 0.3 && newModel.position.y === 0
  && !faintedModel.userData.enterAnim);

// ---------- 8. 素材クリップ被弾上書き防止 ----------
check('Food_Monsters は攻撃中の被弾でクリップを置き換えない',
  foodSrc.includes('played.hit = ud.hitAnim.start') && foodSrc.includes('atkActive && ud.hitAnim'));
check('石ゴーレムは攻撃/溜め中の被弾でクリップを置き換えない',
  golemSrc.includes('played.hit = ud.hitAnim.start') && golemSrc.includes('(atkActive || skillActive) && ud.hitAnim'));

// ---------- 10/12. overlay キャンセル ----------
check('ひんし/撃破/復活で overlay キャンセル',
  (fxSrc.match(/cancelOverlayMotionsForMesh\(mesh\)/g) || []).length >= 3);
check('戦闘片付けと再配置で overlay キャンセル',
  fxSrc.includes('cancelAllOverlayMotions()') && sceneSrc.includes('cancelOverlayMotionsForModels'));
check('復活時に baseX/baseZ/baseScale へ戻す',
  fxSrc.includes('mesh.position.x = mesh.userData.baseX')
  && fxSrc.includes('mesh.position.z = mesh.userData.baseZ')
  // loop54: 復活時の大きさは常駐寄せ(residentScaleFactor)を掛けて戻す形へ追随
  && fxSrc.includes('mesh.scale.setScalar(mesh.userData.baseScale * (typeof residentScaleFactor'));

const rafQueue = new Map();
let rafSeq = 0;
const fakeWindow = {};
const overlay = evalSegment(
  segment(fxSrc, 'function beginOverlayMotion', '\nfunction triggerSupportSkillMotion'),
  ['window', 'requestAnimationFrame', 'cancelAnimationFrame'],
  [fakeWindow,
    (fn) => { const id = ++rafSeq; rafQueue.set(id, fn); return id; },
    (id) => { rafQueue.delete(id); }],
  '({ startOverlayMotion, cancelOverlayMotionsForMesh, cancelAllOverlayMotions })');
const meshA = { userData: {} };
let cancelCount = 0;
let ranCount = 0;
const handleA = overlay.startOverlayMotion(meshA, () => { cancelCount++; });
handleA.schedule(() => { ranCount++; });
check('overlay 開始でカウント+1', meshA.userData.overlayMotionCount === 1);
overlay.cancelOverlayMotionsForMesh(meshA);
overlay.cancelOverlayMotionsForMesh(meshA); // 二重キャンセル
[...rafQueue.values()].forEach((fn) => fn());
check('キャンセルで終了処理は一度だけ・予約は実行されない・カウント0',
  cancelCount === 1 && ranCount === 0 && meshA.userData.overlayMotionCount === 0,
  `cancel=${cancelCount} ran=${ranCount} count=${meshA.userData.overlayMotionCount}`);
const meshB = { userData: {} };
let cancelB = 0;
const handleB = overlay.startOverlayMotion(meshB, () => { cancelB++; });
handleB.complete();
handleB.cancel();
check('通常終了後のキャンセルは終了処理を呼ばない', cancelB === 0 && meshB.userData.overlayMotionCount === 0);
const meshC = { userData: {} };
let cancelC = 0;
overlay.startOverlayMotion(meshC, () => { cancelC++; });
overlay.cancelAllOverlayMotions();
check('cancelAll で全 overlay 終了', cancelC === 1 && meshC.userData.overlayMotionCount === 0);

// ---------- 11. 構え盾・ため光の実寸 ----------
const layouts = evalSegment(
  segment(fxSrc, 'function battleModelWorldMetrics', '\n(window as any).battleModelWorldMetrics')
  + '\n' + segment(fxSrc, 'function chargeGlowLayout', '\nfunction setChargeGlow')
  + '\n' + segment(fxSrc, 'function stanceGlowLayout', '\nfunction setStanceGlow'),
  ['window'], [{}],
  '({ battleModelWorldMetrics, chargeGlowLayout, stanceGlowLayout })');
const small = { userData: { baseScale: 0.8, modelTopY: 1.0, modelFrontRadius: 0.4 } };
const large = { userData: { baseScale: 2.0, modelTopY: 1.6, modelFrontRadius: 0.7 } };
const mSmall = layouts.battleModelWorldMetrics(small);
const mLarge = layouts.battleModelWorldMetrics(large);
check('実寸メトリクスは modelTopY×baseScale / 前面半径×baseScale',
  Math.abs(mSmall.height - 0.8) < 1e-9 && Math.abs(mLarge.height - 3.2) < 1e-9
  && Math.abs(mLarge.frontRadius - 1.4) < 1e-9);
const glowSmall = layouts.chargeGlowLayout(small);
const glowLarge = layouts.chargeGlowLayout(large);
check('ため光は大きいモデルほど大きく、上限で止まる',
  glowLarge.ringOuter > glowSmall.ringOuter && glowLarge.ringOuter <= 2.4
  && glowLarge.shellY > glowSmall.shellY);
const shieldSmall = layouts.stanceGlowLayout(small, 'cover');
const shieldLarge = layouts.stanceGlowLayout(large, 'cover');
check('構え盾は実寸に追随し、前面より前に出る',
  shieldLarge.shieldH > shieldSmall.shieldH && shieldLarge.shieldW > shieldSmall.shieldW
  && shieldLarge.frontZ > mLarge.frontRadius && shieldSmall.frontZ > mSmall.frontRadius);

console.log(`モーション点検loop12 戦闘系統: ${failed ? failed + ' failed' : 'all passed'}`);
process.exitCode = failed ? 1 : 0;
