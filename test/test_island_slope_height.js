/*
  島の段差の高さ追従 (2026/12/11 実機指摘: 高さのある面で主人公がめり込む) の回帰テスト
  - 感謝の広場の台座と桟橋の板の上では足元の高さが面の上面に合う
  - 段差が大きすぎる場所は歩いて越えられない
  - みはらし台(固定・家具とも)は2026/12/11に撤去され、スロープ対応も残っていない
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

/* ---- 段差の上限 ---- */
const stepLimit = num(islandStage, /ISLAND_STEP_LIMIT = ([\d.]+)/, NaN);
check('段差の上限は台座の高さ(0.12)より大きく、壁として働く高さより小さい',
  stepLimit > 0.12 && stepLimit < 1.0, `stepLimit=${stepLimit}`);
check('段差判定は上り・下りの両方を見る',
  islandStage.includes('toHeight - fromHeight > ISLAND_STEP_LIMIT')
  && islandStage.includes('fromHeight - toHeight > ISLAND_STEP_LIMIT'));

/* ---- 移動への組み込み ---- */
check('X/Zの移動判定に段差判定が入っている',
  islandStage.includes('canIslandStepTo(fromHeight, tryX, nz)')
  && islandStage.includes('canIslandStepTo(getIslandGroundHeightAt(nx, nz), nx, tryZ)'));
check('主人公の y を足元の高さへ合わせる',
  islandStage.includes('const islandGroundY = getIslandGroundHeightAt(islandPlayer.position.x, islandPlayer.position.z);')
  && islandStage.includes('islandPlayer.position.y += (islandGroundY - islandPlayer.position.y)'));
check('足元の高さの取得が公開されている',
  islandStage.includes('getIslandGroundHeightAt = getIslandGroundHeightAt')
  && islandStage.includes('canIslandStepTo = canIslandStepTo'));

/* ---- 感謝の広場の台座 ---- */
check('感謝の広場の台座の高さを反映する',
  islandScene.includes('markIslandPlazaBuilt') && islandStage.includes('ISLAND_PLAZA_CENTER = { x: 0, z: 12.6 }')
  && islandStage.includes('height = Math.max(height, 0.12);'));
check('台座の上面はモデルの台座(中心0.06+高さ0.12/2=0.12)と合う',
  modelsScenery.includes('CylinderGeometry(1.6, 1.7, 0.12, 24)') && modelsScenery.includes('base.position.y = 0.06;'));
check('看板の柱ととうろうには当たる',
  islandScene.includes("'island-plaza-sign'") && islandScene.includes("'island-plaza-lantern-l'")
  && islandScene.includes("'island-plaza-lantern-r'"));

/* ---- 桟橋の板の高さ ---- */
check('釣り桟橋と港の桟橋の板の上面を足元に反映する',
  islandStage.includes('isOnFishingDock(x, z)) height = Math.max(height, 0.07);')
  && islandStage.includes('isOnPortDock(x, z)) height = Math.max(height, 0.06);')
  && modelsScenery.includes('plank.position.set(0, 0.02, 0.25 + i * 0.42);'));

/* ---- みはらし台の撤去 ---- */
check('固定のみはらし台は島に置かれない',
  !islandScene.includes('buildLookoutPlatform()') && !modelsScenery.includes('function buildLookoutPlatform'));
check('家具のみはらし台は定義から消えている',
  !islandDecoration.includes("key: 'lookout'") && !islandDecoration.includes('lookout: 1.2'));
check('スロープ専用の歩ける面の仕組みは残っていない',
  !islandStage.includes('registerIslandLookoutSurface') && !islandStage.includes('islandLookoutLocalHeight')
  && !islandDecoration.includes('registerIslandLookoutSurface'));
check('家具の歩行判定は円形の当たり判定で登録される',
  islandDecoration.includes('(window as any).registerIslandDynamicObstacle(key, x, z, getDecorationObstacleRadius(itemKey));')
  && (islandDecoration.match(/registerDecorationWalkCollision\(/g) || []).length >= 10
  && (islandDecoration.match(/unregisterDecorationWalkCollision\(/g) || []).length >= 5);

console.log(`test_island_slope_height: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
