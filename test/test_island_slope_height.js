/*
  島の斜面・段差の高さ追従 (2026/12/11 実機指摘: みはらし台の斜めの板に主人公がめり込む) の回帰テスト
  - みはらし台のスロープと床は歩ける面として登録され、足元の高さが板・床の上面に合う
  - 床の縁・手すり・板の横のような大きな段差は歩いて越えられない
  - 感謝の広場の台座と桟橋の板も足元の高さに反映される
  - 配置したみはらし台は円形の当たり判定ではなく歩ける面として登録され、向きの変更にも追従する
  実行方法: node test/test_island_slope_height.js
*/
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const islandStage = fs.readFileSync(path.join(root, 'js/island-stage.ts'), 'utf8');
const islandScene = fs.readFileSync(path.join(root, 'js/island-scene.ts'), 'utf8');
const islandDecoration = fs.readFileSync(path.join(root, 'js/island-decoration.ts'), 'utf8');
const modelsScenery = fs.readFileSync(path.join(root, 'js/models-scenery.ts'), 'utf8');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
function num(src, re, fallback) {
  const m = src.match(re);
  return m ? Number(m[1]) : fallback;
}

/* ---- モデルの寸法と高さ定数が合っている ---- */
const floorTopY = num(islandStage, /LOOKOUT_FLOOR_TOP_Y = ([\d.]+)/, NaN);
const floorHalf = num(islandStage, /LOOKOUT_FLOOR_HALF = ([\d.]+)/, NaN);
const slopeHalfW = num(islandStage, /LOOKOUT_SLOPE_HALF_WIDTH = ([\d.]+)/, NaN);
const guardHalfW = num(islandStage, /LOOKOUT_SLOPE_GUARD_HALF_WIDTH = ([\d.]+)/, NaN);
const stepLimit = num(islandStage, /ISLAND_STEP_LIMIT = ([\d.]+)/, NaN);
check('床の上面はモデルの床(中心1.12+厚み0.18/2=1.21)と合う',
  floorTopY === 1.21 && modelsScenery.includes('floor.position.y = 1.12;') && modelsScenery.includes('BoxGeometry(2.7, 0.18, 2.7)'));
check('床の半幅はモデルの床2.7四方と合う', floorHalf === 1.35);
check('スロープの幅はモデルの板0.9幅を少しだけ広げた値', slopeHalfW >= 0.45 && slopeHalfW <= 0.55
  && modelsScenery.includes('BoxGeometry(0.9, 0.12, 2.22)'));
check('板の横の余白は板の半幅より広い', guardHalfW > slopeHalfW);
check('段差の上限は床の高さ(1.21)より十分小さい', stepLimit > 0 && stepLimit < floorTopY / 2);

/* ---- スロープ上面の式がモデルの板と合う ---- */
// 板: 中心 y=0.565・z=2.3、傾き rotation.x=0.544、厚み0.12 → 上面 y = 0.565 + (2.3-z)*tan(0.544) + 0.06/cos(0.544)
const slopeTop = (lz) => Math.max(0, 0.635 + (2.3 - lz) * 0.606);
const modelTop = (lz) => 0.565 + (2.3 - lz) * Math.tan(0.544) + 0.06 / Math.cos(0.544);
check('スロープ上端(z=1.35)は床の上面と合う', Math.abs(slopeTop(1.35) - floorTopY) < 0.01
  && Math.abs(modelTop(1.35) - floorTopY) < 0.01);
check('スロープ下端(z=3.25)は地面すれすれ', slopeTop(3.25) >= 0 && slopeTop(3.25) < 0.1);
check('スロープ中間(z=2.3)はモデルの板の上面と合う', Math.abs(slopeTop(2.3) - modelTop(2.3)) < 0.01);
check('ソースのスロープ式が板の中心と傾きを使う',
  islandStage.includes('0.635 + (2.3 - lz) * 0.606') && modelsScenery.includes('stair.position.set(0, 0.565, 2.3);')
  && modelsScenery.includes('stair.rotation.x = 0.544;'));

/* ---- 段差の判定: スロープは歩け、床の縁と板の横は越えられない ---- */
check('スロープは1歩ごとに段差の上限を超えない',
  (slopeTop(2.0) - slopeTop(2.3)) < stepLimit && (floorTopY - slopeTop(1.45)) < stepLimit);
check('地面から床へ直接は上がれない(段差1.21 > 上限)', floorTopY - 0 > stepLimit);
check('板の中ほど(z=2.0)の横からは入れない(高さ0.82 > 上限)', slopeTop(2.0) > stepLimit);
check('板の下のほう(z=3.0)の横からは歩いて乗れる', slopeTop(3.0) <= stepLimit);
check('段差判定は上り・下り・体の余白の3つを見る',
  islandStage.includes('toHeight - fromHeight > ISLAND_STEP_LIMIT')
  && islandStage.includes('fromHeight - toHeight > ISLAND_STEP_LIMIT')
  && islandStage.includes('getIslandGuardHeightAt(toX, toZ) - fromHeight > ISLAND_STEP_LIMIT'));

/* ---- 移動への組み込み ---- */
check('X/Zの移動判定に段差判定が入っている',
  islandStage.includes('canIslandStepTo(fromHeight, tryX, nz)')
  && islandStage.includes('canIslandStepTo(getIslandGroundHeightAt(nx, nz), nx, tryZ)'));
check('主人公の y を足元の高さへ合わせる',
  islandStage.includes('const islandGroundY = getIslandGroundHeightAt(islandPlayer.position.x, islandPlayer.position.z);')
  && islandStage.includes('islandPlayer.position.y += (islandGroundY - islandPlayer.position.y)'));
check('歩ける面の登録・解除が公開されている',
  islandStage.includes('registerIslandLookoutSurface') && islandStage.includes('unregisterIslandLookoutSurface')
  && islandStage.includes('getIslandGroundHeightAt = getIslandGroundHeightAt'));

/* ---- 固定のみはらし台と感謝の広場の登録 ---- */
check('固定のみはらし台を歩ける面として登録する',
  islandScene.includes("registerIslandLookoutSurface('island-lookout-fixed', lookout.position.x, lookout.position.z, lookout.rotation.y)"));
check('感謝の広場の台座の高さを反映する',
  islandScene.includes('markIslandPlazaBuilt') && islandStage.includes('ISLAND_PLAZA_CENTER = { x: 0, z: 12.6 }')
  && islandStage.includes('height = Math.max(height, 0.12);'));
check('看板の柱ととうろうには当たる',
  islandScene.includes("'island-plaza-sign'") && islandScene.includes("'island-plaza-lantern-l'")
  && islandScene.includes("'island-plaza-lantern-r'"));

/* ---- 桟橋の板の高さ ---- */
check('釣り桟橋と港の桟橋の板の上面を足元に反映する',
  islandStage.includes('isOnFishingDock(x, z)) height = Math.max(height, 0.07);')
  && islandStage.includes('isOnPortDock(x, z)) height = Math.max(height, 0.06);')
  && modelsScenery.includes('plank.position.set(0, 0.02, 0.25 + i * 0.42);'));

/* ---- 配置したみはらし台の登録 ---- */
check('みはらし台は円形判定ではなく歩ける面として登録する',
  islandDecoration.includes("if (itemKey === 'lookout') {")
  && islandDecoration.includes('registerIslandLookoutSurface(key, x, z, rotation)'));
check('配置・移動・撤去の全経路が歩ける面の登録を通る',
  (islandDecoration.match(/registerDecorationWalkCollision\(/g) || []).length >= 10
  && (islandDecoration.match(/unregisterDecorationWalkCollision\(/g) || []).length >= 5);
check('向きの変更でも歩ける面の向きが追従する',
  islandDecoration.includes("registerDecorationWalkCollision(`deco:${slotId}`, placedDecorations[slotId]!, slot.x, slot.z, rotation);")
  && islandDecoration.includes("registerDecorationWalkCollision(`deco-free:${id}`, rec.itemKey, rec.x, rec.z, rotation);"));
check('みはらし台以外の家具は従来の円形判定のまま',
  islandDecoration.includes('(window as any).registerIslandDynamicObstacle(key, x, z, getDecorationObstacleRadius(itemKey));'));

console.log(`test_island_slope_height: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
