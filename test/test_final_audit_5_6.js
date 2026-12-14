// 最終全点検 ステージ5・6 の回帰テスト (node test/test_final_audit_5_6.js)
// 2026-12-14: 潮だまり小部屋の金箱がグリッド壁に埋まっていた件、
// 皿の宝箱の障害物が出現位置に残る件、精霊の聖域に床が無い件を固定する。
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const stage5Src = read('js/maze-stage5.ts');
const stage6Src = read('js/maze-stage6.ts');
const genSrc = read('js/maze-generate.ts');

// ---- 潮だまり小部屋の幾何 ----
// 開始セル(0,0)中心を原点、CELL=5。隣セル(0,1)中心は東へ5、その奥の
// グリッド壁は東へ7.5。旧実装は小部屋中心が東へ7.5で金箱が壁の真上だった。
const stage6TideDoorEdgeKey = loadActualFunction('js/maze-stage6.ts', 'stage6TideDoorEdgeKey').invoke;
check('潮の扉: 東向きは隣セルの奥の辺 V:0:2', stage6TideDoorEdgeKey('E') === 'V:0:2');
check('潮の扉: 南向きは隣セルの奥の辺 H:2:0', stage6TideDoorEdgeKey('S') === 'H:2:0');
check('潮の扉: 北・西はグリッド外なので辺キーなし',
  stage6TideDoorEdgeKey('N') === null && stage6TideDoorEdgeKey('W') === null);

const offsetMatch = stage6Src.match(/const STAGE6_TIDE_NICHE_OFFSET_CELLS = ([0-9.]+)/);
const offsetCells = offsetMatch ? Number(offsetMatch[1]) : null;
check('小部屋の中心は開始セルから2セル先(奥のセル中心)', offsetCells === 2, String(offsetCells));
{
  const CELL = 5;
  const chestX = offsetCells * CELL;          // 10
  const doorX = chestX - CELL / 2;            // 7.5 = 隣セルの奥の壁
  const gridWallsX = [2.5, 7.5, 12.5];        // 開始・隣・奥セルの東壁
  check('金箱はグリッド壁の上にない', !gridWallsX.includes(chestX), `chestX=${chestX}`);
  check('扉は隣セルの奥のグリッド壁と一致する', doorX === 7.5, `doorX=${doorX}`);
  check('小部屋は奥のセル(0,2)をちょうど占める',
    chestX - CELL / 2 === 7.5 && chestX + CELL / 2 === 12.5);
}
check('小部屋の中心計算が定数を使う(1.5セル先の旧計算が残っていない)',
  stage6Src.includes('cellConst * STAGE6_TIDE_NICHE_OFFSET_CELLS')
  && !stage6Src.includes('cellConst * 1.5'));
check('扉のグリッド壁は取り外し可能として生成しハンドルを受け取る',
  stage6Src.includes('stage6TideDoorEdgeKey(startOpenKeys[1]!)')
  && stage6Src.includes('new Set([tideDoorEdgeKey])')
  && stage6Src.includes('wallHandles.get(tideDoorEdgeKey)'));
check('潮の壁は受け取ったハンドルを使う(二重壁を作らない)',
  (stage6Src.match(/stage6TideWallHandle = tideDoorHandle \?\? addRemovableWallSegment/g) || []).length === 2);
check('金箱IDと★4上限の対象は不変',
  stage6Src.includes("spawnChest(niCx, niCz, true, 'stage6-tide-niche-chest')")
  && genSrc.includes("'stage6-tide-niche-chest'"));

// ---- 皿の宝箱の障害物 ----
check('皿の宝箱は見た目と一緒に障害物も運ぶ',
  stage6Src.includes('stage6ChestPlateChest.obstacle.x = pos.x')
  && stage6Src.includes('stage6ChestPlateChest.obstacle.z = pos.z'));
check('皿の宝箱の向きも皿に追従する',
  stage6Src.includes('stage6ChestPlateChest.mesh.rotation.y = plate.mesh.rotation.y'));
check('皿の宝箱IDは不変', stage6Src.includes("'stage6-f2-chest-plate'"));

// ---- 精霊の聖域の床 ----
check('聖域は外側小部屋の作り(壁3面+床)を使う',
  stage5Src.includes("buildMazeOutsideRoom(spiritRoomX, spiritRoomZ, 'S')"));
check('聖域の金箱IDは不変',
  stage5Src.includes("spawnChest(spiritRoomX, spiritRoomZ, true, 'stage5-f1-spirit-sanctuary')"));
check('外側小部屋は床パッチを敷く', genSrc.includes('function buildMazeOutsideRoom')
  && genSrc.includes('new THREE.PlaneGeometry(cellConst, cellConst), mazeFloorMat'));

console.log(`\n結果: ${pass} passed, ${fail} failed`);
process.exit(fail > 0 ? 1 : 0);
