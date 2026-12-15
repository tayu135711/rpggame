// test_motion_loop9_1215.js — モーション点検ループ9(2026/12/15-16)の回帰固定
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}

const entrance = read('js/story-entrance.ts');
const dex = read('js/island-dex.ts');
const life = read('js/island-life.ts');
const stage = read('js/island-stage.ts');
const shop = read('js/island-shop.ts');
const deco = read('js/island-decoration.ts');
const scene = read('js/island-scene.ts');
const town = read('js/village-town.ts');
const maze = read('js/maze-generate.ts');
const main = read('js/main.ts');
const golem = read('js/models-stone-golem.ts');
const effects = read('js/battle-effects.ts');
const common = read('js/models-common.ts');
const coop = read('js/battle-coop.ts');
const trainer = read('js/models-trainer.ts');
const stage6 = read('js/maze-stage6.ts');
const stage7 = read('js/maze-stage7.ts');
const sailing = read('js/sailing.ts');
const fb = read('js/field-battle.ts');
const stage5 = read('js/maze-stage5.ts');
const stage14 = read('js/maze-stage14-16.ts');
const stage12 = read('js/maze-stage12.ts');

// 島・図鑑・村
check('登場/退場の歩行ポーズは終わりで減衰して跳ねない',
  entrance.includes('applyEntranceWalkPose(mesh: any, travelledDistance: number, amp = 1)')
  && entrance.includes('walkAmp(t)')); // ループ10: 移動距離駆動+両端減衰
check('図鑑の箱冷蔵庫はリサイズ再構築で歩行位相を保つ',
  dex.includes('boxFridgeStartAt') && dex.includes('preservedFridgeStartAt') || dex.includes('boxFridgeStartAt ='));
check('図鑑アクション割り込みは180msブレンドで跳ねない',
  dex.includes('viewerBlendFrom') && dex.includes('180'));
check('島住民のhomeは未使用スロットから選ぶ',
  life.includes('usedHomes') || life.includes('unused'));
check('飾り付け中も島住民は止まらない',
  stage.includes('window.updateIslandLife(dt)'));
check('料理・食事の向きは補間で正面へ寄り戻る',
  stage.includes('faceBlend') || (stage.includes('220') && stage.includes('350')));
check('料理の頭の傾きは境界で連続する',
  stage.includes('0.09 - 0.11'));
check('店の桜餅リアクションは入り・抜け180msで待機と混ざる',
  shop.includes('reactionPoseDone') && shop.includes('elapsedR / SWEET_POTATO_POSE_BLEND_SECONDS')); // ループ11: 180ms定数化
check('可動家具ゴーストは実物複製で回転も確定へ反映',
  deco.includes('getIslandMovableDecorationMesh')
  && deco.includes('move(source.movableId, point.x, point.z, rotation)')
  && scene.includes('rotationY'));
check('実物複製ゴーストの共有ジオメトリを破棄しない',
  deco.includes('ownsGeometry'));
check('村の店主も待機モーション対象に入る',
  town.includes('vtPendingKeepers') && maze.includes('idleOnly'));
check('村人の向きは補間で寄る',
  maze.includes('faceTargetYaw'));

// 戦闘
check('ゴーレムの溜め咆哮は状態判定で被弾後も再開する',
  golem.includes('ultimateCharged') && golem.includes("played.charge = 'off'"));
check('サポート終了で溜め予約が残らない',
  effects.includes('delete ud.bossSkillChargeAnim'));
check('復活時に古いアニメ予約を掃除する',
  effects.includes('triggerReviveVisual') && effects.includes("'landAnim'"));
check('戦闘待機の顔向きは経過時間で寄る',
  effects.includes('1 - Math.exp(-10.5 * yawDt)'));
check('気絶時に協力ポーズを先に片付ける',
  effects.includes('finishCoopAllyMesh'));
check('共通表示が戦闘待機の傾き・拡縮・顔向きを上書きしない',
  common.includes('battleIdleLife'));
check('協力攻撃で行動不能の味方は飛ばない',
  coop.includes('plan.rows[i].blocked'));

// フィールド
check('主人公の歩行は実変位で決まり壁押しで足が動かない',
  trainer.includes('_walkDisp') && trainer.includes('_walkDisp * 1.875'));
check('ステージ6皿敵は通常AIで動かず皿上面に接地する',
  stage6.includes('onStage6Plate') && main.includes('onStage6Plate ? 0.185')
  && main.includes('e.visionRange ?? 8.5'));
check('ステージ7蒸気はdt積算位相で強さ変更で跳ばない',
  stage7.includes('_steamPhase'));
check('釣り場の波紋はdt積算位相で周期切替で跳ばない',
  sailing.includes('_ripplePhase'));
check('クジラの水柱は判定位置に固定され戦闘時計で消える',
  fb.includes('spoutWorld') && fb.includes('spoutHideAt')
  && !fb.includes('setTimeout(() => { if (fbSpoutMesh) fbSpoutMesh.visible = false; }, 700)'));
check('ステージ5台座ライトは夜間ブースト基準も状態へ合わせる',
  stage5.includes('_weatherBaseIntensity = targetIntensity')); // ループ11: フェード目標値を基準にする
check('干し足場の上面高さが共通接地判定に入る',
  stage14.includes('stage15PlatformHeightAt') && maze.includes('platformY'));
check('動くチョコ壁は警告・上昇の境界で高さが連続する',
  // ループ46追随: 警告の顔出しは peekK へ切り出した(判定値は同じ線形)。
  // 見た目は visualFraction の包絡で、境界の連続性は維持される。
  maze.includes('const peekK = Math.min(1, (t - downEnd) / 250);')
  && maze.includes('MOVING_CHOCO_WALL_WARN_PEEK + (1 - MOVING_CHOCO_WALL_WARN_PEEK)'));
check('トロッコ風粒子はdt積算位相で速度変更で跳ばない',
  stage14.includes('_windPhase'));
check('ステージ12落とし穴はdt駆動で階段高さと取り合わない',
  stage12.includes('stage12PitfallFall')
  && !stage12.includes('stage12PitfallTimer = setInterval')
  && maze.includes('surprisePitfallFalling) return'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
