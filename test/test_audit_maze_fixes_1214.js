#!/usr/bin/env node
/* 全ステージ点検の判断待ち項目・迷宮まわり (2026/12/14)
   1) ステージ5・7の迷宮サイズ設定が実寸9x9と一致する
   2) ステージ4とEXアリーナ(ステージ10)に回復の泉がある
   3) ステージ13〜16の通常宝箱化した箱がミニマップに出て、隠しは出ない
   4) ステージ14の凍った床の色が通常床と分かれている */
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? ' — ' + detail : ''}`); }
}

const configSrc = read('js/config.ts');
check('ステージ5のサイズ設定は実寸9x9', /^\s*5: \{ cols: 9, rows: 9 \}/m.test(configSrc));
check('ステージ7のサイズ設定は実寸9x9', /^\s*7: \{ cols: 9, rows: 9 \}/m.test(configSrc));
check('ステージ5・7は applyStageMazeSize を呼ばず既定9x9のまま(レイアウト不変)',
  !read('js/maze-stage5.ts').includes('applyStageMazeSize')
  && !read('js/maze-stage7.ts').includes('applyStageMazeSize'));

const stage4Src = read('js/maze-stage4.ts');
check('ステージ4: 中島の空き地(placed台帳)に回復スポットを置く',
  stage4Src.includes('randomOpenSpotRetry(2.6, 1)')
  && /placed\.push\(\{ x: spot\.x, z: spot\.z, r: 1\.2 \}\);\s*\n\s*spawnHealSpot\(spot\.x, spot\.z\);/.test(stage4Src));
const stage10Src = read('js/maze-stage10.ts');
check('ステージ10祭壇: 回復の泉がある', stage10Src.includes('spawnHealSpot(11.5, 11.5)'));
check('EXアリーナ: 回復の泉がある', stage10Src.includes('spawnHealSpot(half - 3, half - 2)'));

const isMinimapHiddenChest = loadActualFunction('js/maze-render.ts', 'isMinimapHiddenChest', {
  MINIMAP_HIDDEN_CHEST_IDS: {
    'stage1-f1-cream-sofa': true, 'stage3-f1-fruit-parlor': true,
    'stage6-tide-niche-chest': true, 'stage9-crest-cache': true,
  },
}).invoke;
for (const id of ['stage13-memory-3-4', 'stage14-secret-2-5', 'stage15-secret-6-1', 'stage16-secret-9-9']) {
  check(`通常宝箱化した箱 ${id} はミニマップに出る`, isMinimapHiddenChest(id) === false);
}
for (const id of ['hidden-13-memory-door-chest', 'hidden-14-f0-chest', 'hidden-15-f0-chest',
  'hidden-16-f0-chest', 'stage5-f1-secret-2-3', 'stage4-secret-chest', 'night-chest-3-1-2026-12-14',
  'stage1-f1-cream-sofa']) {
  check(`隠しの箱 ${id} はミニマップに出ない`, isMinimapHiddenChest(id) === true);
}
check('通常宝箱はミニマップに出る', isMinimapHiddenChest('stage13-f1-chest-1-2') === false);

const mazeGenSrc = read('js/maze-generate.ts');
const iceColorMatch = mazeGenSrc.match(/kind === 'ice' \? 0x([0-9a-f]{6})/);
check('凍った床の色が定義されている', !!iceColorMatch);
if (iceColorMatch) {
  const ice = parseInt(iceColorMatch[1], 16);
  const floor = 0xc2dfef; // ステージ14の通常床
  const dist = Math.hypot(
    ((ice >> 16) & 255) - ((floor >> 16) & 255),
    ((ice >> 8) & 255) - ((floor >> 8) & 255),
    (ice & 255) - (floor & 255));
  check('凍った床の色は通常床と十分離れている', dist > 80, `dist=${dist.toFixed(1)}`);
}
check('凍った床に白い縁取りがある', mazeGenSrc.includes('iceFloorEdge'));
check('凍った床の不透明度は通常より高い', mazeGenSrc.includes("opacity: kind === 'ice' ? 0.88"));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
