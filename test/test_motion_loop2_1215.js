// test_motion_loop2_1215.js — モーション点検ループ2(2026/12/15)の回帰固定
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}
const common = read('js/models-common.ts');
const effects = read('js/battle-effects.ts');
const party = read('js/party.ts');
const draw = read('js/character-draw.ts');
const scene = read('js/battle-scene.ts');
const camera = read('js/battle-camera.ts');
const story = read('js/story.ts');
const main = read('js/main.ts');
const island = read('js/island-life.ts');
const save = read('js/save.ts');
const coop = read('js/coop-battle.ts');
const battleCoop = read('js/battle-coop.ts');

check('共通表示が反撃・かばう・着地・まねる・ため開始を消さない',
  ['counterAnim','coverAnim','settleAnim','mimicAnim','chargeStartAnim'].every((k) => common.includes('model.userData.' + k)));
check('追従の上下動が地面へ沈まない', party.includes('(0.5 + 0.5 * Math.sin(followerEnvSec * 2.5 + model.id)) * 0.02')); // ループ12: 実時間位相から環境時計へ(周期400ms/rad・振幅不変)
check('追従は実変位で歩行と向きを決め、ワープは歩行扱いしない',
  party.includes('const actualMoved = Math.hypot(actualDx, actualDz)')
  && party.includes('if (!warped) moved = Math.max(moved, actualMoved)')
  && party.includes('Math.atan2(actualDx, actualDz)'));
check('進化で大きなポートレートも作り直す', party.includes('fighter._portraitUrl = null; // 進化後の見た目'));
check('進化後の追従モデルを使う', party.includes('fighter?.evolved && type.evolvedBuild'));
check('セーブ読込で追従へfighterを渡す', (save.match(/addFieldFollower\(f\.typeRef, f\)/g) || []).length >= 2);
check('島住民は進化・装備変更で姿を作り直す', island.includes('islandResidentVisualKey') && island.includes('attachEquipmentVisuals(model, fighter)'));
check('支援と受け手反応が同一モデルで重ならない', effects.includes('supportMotionCount') && effects.includes('if ((mesh.userData.supportMotionCount || 0) > 0) return;'));
check('支援の基準は定位置から取る', effects.includes('const baseY = 0;') && effects.includes('mesh.userData.baseX'));
check('ボス登場・咆哮・捕獲演出が待機上書きから保護される',
  // loop12: 入口は startOverlayMotion に一元化(内部で begin/end を数える)
  (effects.match(/startOverlayMotion\(/g) || []).length >= 8
  && effects.includes('待機上書きで箱へ入る動きが消えていた'));
check('コマンド選択・勝利結果で顔向きが待機に消されない', effects.includes('const desiredYaw = mesh.userData.faceCameraYaw + (rotY - baseRotY)'));
check('防御で地面へ沈まない', !effects.includes('position.y = -dip*0.5') && !effects.includes('position.y = -dip * 0.5'));
check('描いた味方の寸法は絵の矩形で測る', draw.includes('geo.boundingBox.min.set(-art.w * sc / 2, 0') && draw.includes('geo.boundingBox.max.set(art.w * sc / 2, art.h * sc'));
check('描いた味方は名前で手足・武器を足されない', draw.includes('g.userData.isDrawnAllyModel = true') && scene.includes('m.userData.isDrawnAllyModel'));
// 2026/12/16 追随: 装備の見た目反映は人間型主人公だけになり、描いた味方も含め
// 非主人公は名前によらず一律で装備表示なしになったため、同名混線の心配自体が消えた。
check('描いた味方の同名プロフィール混線を避ける', effects.includes('isDrawnAllyModel') && common.includes('!fighter.isTrainer'));
check('ひんし・撃破フェードでalphaTestポップを避ける', effects.includes('faintMatState') && effects.includes('m.alphaTest = 0'));
check('ひんし最終姿勢を再配置・姿勢リセット・連携終了で再適用する',
  effects.includes('window.applyFaintFinalPose = applyFaintFinalPose')
  && scene.includes('applyFaintFinalPose(m)')
  && camera.includes('applyFaintFinalPose(m)')
  && battleCoop.includes('applyFaintFinalPose(mesh)'));
check('会話トーク姿勢を話者交代・会話終了・ボス会話終了で戻す',
  story.includes('function restoreDialogueSpeakerPose')
  && (story.match(/restoreDialogueSpeakerPose\(dialogueSpeakerModel\)/g) || []).length >= 2
  && main.includes('restoreDialogueSpeakerPose(st.mesh)'));
check('協力の回復・復活で受け手反応を出し、復活粒子を二重にしない',
  coop.includes("triggerSupportTargetReaction(model, 'revive')")
  && coop.includes("triggerSupportTargetReaction(model, 'heal')")
  && !coop.includes('spawnReviveEffect(model);'));
check('協力の構え表示をモデル再生成後に張り直す', coop.includes('function coopRefreshStanceGlows') && (coop.match(/coopRefreshStanceGlows\(\);/g) || []).length >= 2);
check('連携攻撃のかばう表示は着弾まで遅らせる', party.includes('deferVisual') && battleCoop.includes('{ deferVisual: true }') && battleCoop.includes('coopStrikeImpactAt(0, fighters.length)'));
check('数値・攻撃時間の目印は従来どおり', effects.includes('durationMs:1250') || effects.includes('durationMs: 1250'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
