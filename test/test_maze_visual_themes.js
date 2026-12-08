const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { loadActualFunction } = require('./actual_logic_loader');

const render = fs.readFileSync(path.join(__dirname, '..', 'js/maze-render.ts'), 'utf8').replace(/\r\n/g, '\n');
const maze = fs.readFileSync(path.join(__dirname, '..', 'js/maze-generate.ts'), 'utf8').replace(/\r\n/g, '\n');
const themes = render.slice(render.indexOf('const MAZE_VISUAL_THEMES'), render.indexOf('const wallMat'));
const stageEntries = [...themes.matchAll(/^\s*(\d+):\s*\{/gm)].map(match => Number(match[1]));
const themeShapes = [...themes.matchAll(/^\s*(\d+):\s*\{[^\n]*wallShape: '([^']+)'/gm)]
  .map(match => [Number(match[1]), match[2]]);
const expectedStages = [...Array.from({ length: 13 }, (_, index) => index + 1), 101, 102, 103, 104, 105];

assert.deepStrictEqual(stageEntries, expectedStages,
  '通常13ステージとイベント101〜105に個別の床・壁テーマがある');
assert(/interface MazeVisualTheme/.test(render) && /pattern: 'brick' \| 'moss'/.test(render)
  && /'wreck' \| 'warehouse' \| 'market' \| 'space'/.test(render),
  '色だけでなくタイル模様もテーマごとに切り替える');
assert(/function setupMazeFloor\(\): void[\s\S]*?applyMazeVisualTheme\(stageNo\)/.test(render),
  '床生成時に現在のステージテーマを反映する');
assert(/function addWallSegment[\s\S]*?applyMazeVisualTheme\(/.test(maze)
  && /function addRemovableWallSegment[\s\S]*?applyMazeVisualTheme\(/.test(maze),
  '各ステージ固有の壁色指定後にも、テーマ色を壁へ反映する');
assert(/mazeFloorMat = new THREE\.MeshStandardMaterial\(\{ color: 0xffffff, map: mazeFloorTexture/.test(render),
  '床テクスチャの色が旧ステージの色で暗く乗算されない');
assert(/wallShape: 'frosting'/.test(themes) && /wallShape: 'crystal'/.test(themes)
  && /wallShape: 'battlement'/.test(themes),
  'お菓子・結晶・城などステージごとに壁の形も異なる');
assert(/function createMazeWallGeometry[\s\S]*?new THREE\.ExtrudeGeometry/.test(render)
  && /createMazeWallSegmentMesh[\s\S]*?createMazeWallGeometry/.test(maze),
  'ステージ固有の上端形状を壁ジオメトリへ適用する');
const themedStages = new Set(themeShapes.map(([stage]) => stage));
assert([101, 102, 103, 104, 105].every(stage => themedStages.has(stage)),
  '5つのイベント迷路が通常ステージ1のテーマへフォールバックしない');

const threeContext = { console };
vm.createContext(threeContext);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js/vendor/three.min.js'), 'utf8'), threeContext);
const themeMap = Object.fromEntries(themeShapes.map(([stage, wallShape]) => [stage, { wallShape }]));
const wallBuilder = loadActualFunction('js/maze-render.ts', 'createMazeWallGeometry', {
  THREE: threeContext.THREE,
  MAZE_VISUAL_THEMES: themeMap,
  activeMazeThemeStage: 1,
});
const geometrySignatures = [];
for (const stage of expectedStages) {
  wallBuilder.context.activeMazeThemeStage = stage;
  const geometry = wallBuilder.invoke(4, 2.5, 0.5);
  geometry.computeBoundingBox();
  const bounds = geometry.boundingBox;
  assert(Math.abs(bounds.max.y - 2.5) < 1e-6 && bounds.min.y >= 0,
    `ステージ${stage}の壁は高さ・床面を保つ`);
  assert(bounds.max.x - bounds.min.x > 3.99 && bounds.max.z - bounds.min.z > 0.49,
    `ステージ${stage}の壁は通路寸法に収まる`);
  geometrySignatures.push(Array.from(geometry.attributes.position.array).map(value => value.toFixed(3)).join(','));
  geometry.dispose();
}
assert.strictEqual(new Set(geometrySignatures).size, expectedStages.length, '通常・イベント各ステージの壁シルエットがすべて異なる');

console.log(`Maze visual theme tests passed: ${expectedStages.length} palettes, tile patterns, and stage setup wiring.`);
