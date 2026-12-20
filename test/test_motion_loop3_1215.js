// test_motion_loop3_1215.js — モーション点検ループ3(2026/12/15)の回帰固定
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
const fusion = read('js/island-fusion.ts');
const shop = read('js/island-shop.ts');
const dex = read('js/island-dex.ts');
const life = read('js/island-life.ts');
const effects = read('js/battle-effects.ts');
const commands = read('js/battle-commands.ts');
const party = read('js/party.ts');
const sailing = read('js/sailing.ts');
const field = read('js/field-battle.ts');
const main = read('js/main.ts');

// 料理: 1250msの長さは維持し、内部境界が到達可能になっている
check('料理モーションの境界が1250ms内に収まる',
  stage.includes('const duration = 1250;')
  && stage.includes('elapsed >= 220 && elapsed < 820')
  && stage.includes('const finish = elapsed >= 820;')
  && !stage.includes('elapsed >= 2350'));
// クリア祝い: 島スケールを共通表示の基準へ同期
check('クリア祝いの仲間スケールを基準へ同期する', stage.includes('model.userData.baseScale = s;'));
// 合成屋: 踏み台の基準高さ
check('店主ムキムキマンが踏み台へ沈まない', shop.includes('npc.position.y = SHOP_NPC_BASE_Y') && shop.includes('(0.5 - 0.5 * Math.cos(mukimukiShopIdleTime * 2.4)) * 0.06')); // ループ12: 半周期接地を滑らかな包絡へ(最大高さ・周期不変)
// 図鑑ビューア: userData参照・中断時の戻し・ミキサー更新
check('図鑑ビューアの目・頭はuserDataを参照する',
  !dex.includes('_viewerModel.openEyesGroup') && !dex.includes('_viewerModel.headGroup')
  && dex.includes('_viewerModel.userData.openEyes') && dex.includes('_viewerModel.userData.headGroup'));
check('図鑑ビューアは切替時に閉じ目と傾きを戻す',
  dex.includes('_viewerHeadBaseZ') && dex.includes('_viewerEyeCloseT = 0;') && dex.includes('_viewerHeadTiltZ = 0;')); // loop21: 頭だけ即時リセットをやめ、開くときに閉じ目・傾きの現在値を初期化する形へ
check('島住民・冷蔵庫・図鑑で素材クリップを進める',
  life.includes('window.updateCharacterPresentation(r.model, now)')
  && (dex.match(/updateCharacterPresentation\(/g) || []).length >= 2);
check('素材クリップの骨を腕振りで上書きしない',
  life.includes('if (!hasAssetMixer)') && dex.includes('if (!hasAssetMixer)') && party.includes('if (!hasAssetClip)'));
// ひんし: 元の不透明度を控えて戻す
// loop54追随: 復活の濃さは loop53 で開始濃さから寄せる形になった
check('ひんし→復活で元の半透明を戻す',
  effects.includes('opacity: typeof m.opacity')
  && effects.includes('st.m.opacity = st.opacity * (reviveStartFactor + (1 - reviveStartFactor) * ease)')
  && effects.includes('st.m.opacity = st.opacity;')
  && !effects.includes('(mesh.userData.faintMats || []).forEach((m: any) => { m.opacity = 1; })'));
// 逃走: ひんしを立ち上がらせない
check('逃走モーションはひんしの味方に出さない',
  commands.includes('if (f.hp <= 0) return; // ひんしの味方は逃走モーションで立ち上がらせない')
  && effects.includes('!mesh.userData.fainted && typeof window.playBlockyHeroClip'));
// ため光: 再配置後に状態から付け直す
check('ため光はモデル再配置後も付け直す',
  effects.includes('const skill = entity && (entity.chargingSkill || entity.chargingSkillId);')
  && effects.includes('setChargeGlow(mesh, true,'));
// コマンド選択中の前進
// loop54追随: 前進0.14は常駐表示の寄せで bz へ織り込む形になった
check('コマンド選択中の前進を待機が消さない',
  effects.includes('- 0.14 * commandBlend')
  && effects.includes("residentBlend(mesh, '_commandBlend', mesh.userData.isCommandActive ? 1 : 0, 12)"));
// 船: 回転順序(数値でも確認)
check('船・敵船の回転順序はYXZ', (sailing.match(/rotation\.order = 'YXZ'/g) || []).length >= 3);
try {
  const THREE = require(path.join(root, 'js/vendor/three.min.js'));
  const o = new THREE.Object3D();
  o.rotation.order = 'YXZ'; o.rotation.set(0.1, Math.PI / 2, 0);
  const fwd = new THREE.Vector3(0, 0, 1).applyEuler(o.rotation);
  check('YXZでは方位によらず船首が上下する', Math.abs(fwd.y + 0.1) < 0.01, 'fwd.y=' + fwd.y);
} catch (e) { check('YXZでは方位によらず船首が上下する', false, String(e)); }
// クジラ: 突進・怯みの平滑化
check('クジラの突進・怯みが二値で跳ねない',
  field.includes('Math.sin(lungeP * Math.PI) * 2.2') && field.includes('_fbStaggerAmt'));
// 宝箱・向き同期
check('宝箱演出は会話中も進み、演出中は移動しない',
  main.includes('宝箱の喜び演出が報酬会話で凍結し')
  && main.includes('player.userData.chestOpenAnim) {\n      desiredDx = 0;'));
check('外から変えられた向きをplayerAngleへ取り込む',
  main.includes('playerAngle = player.rotation.y;') && main.includes('window.playerAngle = playerAngle;'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
