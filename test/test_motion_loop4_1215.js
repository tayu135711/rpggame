// test_motion_loop4_1215.js — モーション点検ループ4(2026/12/15)の回帰固定
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}
const config = read('js/config.ts');
const stage = read('js/island-stage.ts');
const scene = read('js/island-scene.ts');
const dex = read('js/island-dex.ts');
const discovery = read('js/island-discovery.ts');
const commands = read('js/battle-commands.ts');
const coop = read('js/coop-battle.ts');
const online = read('js/online-room.ts');
const sailing = read('js/sailing.ts');
const main = read('js/main.ts');
const trainer = read('js/models-trainer.ts');
const common = read('js/models-common.ts');
const appearance = read('js/appearance-chooser.ts');

// ダッシュ息切れ: 対象モデル・頭の戻し・共通表示の上書き防止
check('息切れ演出は現在の主人公に付く(島/フィールド/船null)',
  config.includes('window.triggerDashExhaustion(target)')
  && stage.includes('window.updateDashStamina(dt, wantsDash, true, islandPlayer)')
  && main.includes('window.updateDashStamina(dt, wantsDash && movingInput && !onHoneyTrap, movingInput, player)')
  && sailing.includes('window.updateDashStamina(stepDt, wantsShipDash && hasInput, hasInput, null)')); // ループ10: 航行凍結でstepDt
check('息切れ終了後に頭の傾きを戻し、共通表示が上書きしない',
  trainer.includes('u.headGroup.rotation.x *= Math.exp(-13.4 * Math.max(0, dt)); // 息切れ終了後')
  && common.includes('(model.userData.dashExhaustionUntil || 0) > elapsedMs'));
check('モデル作り直しで一時演出状態を落とす',
  trainer.includes("'blockyMixerPaused', 'fieldHealMotionUntil', 'fieldHealMotionToken', 'chestOpenAnim', 'dashExhaustionUntil'"));
// 島の残り
check('発見物の時間が進む', discovery.includes('islandDiscoveryTime += dt;'));
check('漂着後に水面を基準へ戻す',
  stage.includes('water.material.opacity = 0.92;') && stage.includes('water.material.color.setHex(0x3fa8e0);'));
check('会話・メニューで島NPCの目を開け、移動の滑りを止める',
  scene.includes('function openIslandNpcEyes(skipMukimuki') && stage.includes('openIslandNpcEyes(inDialogue);')
  && stage.includes('smoothIslandMoveX = 0; smoothIslandMoveZ = 0; // 閉じた直後に滑らない'));
check('釣りリール中は移動しない',
  stage.includes("typeof fishingReel !== 'undefined' && !!fishingReel"));
check('乗船中も歩行アニメーションを進める',
  stage.includes('updateWalkAnimation(islandPlayer, boardDt, t < 1)')); // 実dt(足運びが端末に依らない)
check('クリア祝いで既存住民と二重表示しない',
  stage.includes('hiddenResidents') && stage.includes('m.visible = false;')
  && stage.includes('(state.hiddenResidents || []).forEach'));
check('祝い・回復で素材の腕ボーンを上書きしない',
  (stage.match(/!ud\.foodMixer && !ud\.golemMixer && !ud\.dragonMixer/g) || []).length >= 1
  && stage.includes('!rud.foodMixer && !rud.golemMixer && !rud.dragonMixer'));
check('回復エフェクトは足元の高さに付く', stage.includes('_healBaseY'));
// 図鑑
check('図鑑こうげきは正面へ突進し、happyはちょうど1回転',
  dex.includes('_viewerModelWrapper.position.set(0, attackT * _viewerMaxDim * 0.14, attackT * _viewerMaxDim * 0.43);') // ループ12: 振幅を表示寸法比例へ(標準1.4で従来値とほぼ一致)
  && /rotation\.set\(0, \(elapsed \/ 0\.9\) \* Math\.PI \* 2/.test(dex)); // ループ10: 全軸書き+等価角ブレンド
check('図鑑首かしげは素材頭ボーンを上書きせず桜餅専用入口を使う',
  dex.includes('setSakuramochiHeadTilt(0, _viewerHeadTiltZ)') // loop21: 速度制限付き現在値を渡す形へ
  && dex.includes('!hud.foodMixer && !hud.golemMixer && !hud.dragonMixer'));
// 戦闘
check('グループ防御後に非防御味方を表示へ戻す',
  commands.includes('強調表示で隠した非防御味方を戻す'));
check('協力リタイア者に構え・ため光を付けない',
  coop.includes('リタイア者は本体が消えているため光だけ浮かせない'));
check('対戦ため中断で光を消し、ラウンド終了で再同期する',
  online.includes('束縛・にらみでためが中断されたら')
  && online.includes('ため光も権威状態へ再同期する')
  && online.includes('chargeGlow.entity = viewTarget'));
// フィールド・海
check('敵船再出現は同じフレームで位置を合わせる',
  sailing.includes('ship.mesh.position.set(respawnX, 0, respawnZ);')); // loop8: 巡回円上の位置で再出現する形へ追随
check('癒しの泉モーション中は移動しない',
  main.includes('player.userData.fieldHealMotionUntil > performance.now()'));
check('フィールド素材敵は歩行クリップへ切り替え骨を上書きしない',
  main.includes('_fieldClipState') && main.includes('playFoodMonsterClip(e.mesh, clipState)'));
// 外見プレビュー
check('外見プレビューは切替で向きを戻し沈まず共通表示を進める',
  appearance.includes('st.startedAt = performance.now(); // 切替時に横向きのままにならない')
  && appearance.includes('(0.5 + 0.5 * Math.sin(t * 2.4)) * 0.024')
  && appearance.includes('updateCharacterPresentation(st.model, st.virtualMs)'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
