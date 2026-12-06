/*
  島の初期配置の整理(間引き)の回帰テスト (2026/12/06 追加)
  ユーザーの実機評価「島マップの初期にものがいっぱい置かれすぎてる」への対応。
  - ヤシの木は3本で、広場の内側ではなく外周寄り(フェーズAの可動半径8.5の内側)にあること
  - 木が施設・NPC・発見ポイント・港/釣り桟橋の通路・デコスポットに重ならないこと
  - 境界岩は21°刻みで16個、あき(港・釣り桟橋)が保たれていること
  - 歩行エリア内の常設小道具(噴水+街灯+ベンチ+木)が9個に収まること(整理前は12個)
  実行方法: node test/test_island_declutter.js
*/
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const scene = read('js/island-scene.ts');
const deco = read('js/island-decoration.ts');
const discovery = read('js/island-discovery.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const distToSegment = (p, a, b) => {
  const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / l2));
  return Math.hypot(p.x - (a.x + t * dx), p.z - (a.z + t * dz));
};

console.log('=== 島の初期配置の整理の回帰テスト ===');

// --- ヤシの木の配置 ---
const treeBlock = scene.match(/const islandTreeSpots = \[([\s\S]*?)\];/);
check('ヤシの木の配置表が読み取れる', !!treeBlock);
const trees = treeBlock ? [...treeBlock[1].matchAll(/\[\s*(-?[\d.]+),\s*(-?[\d.]+)\s*\]/g)]
  .map(m => ({ x: Number(m[1]), z: Number(m[2]) })) : [];
check('ヤシの木は3本(整理前6本)', trees.length === 3, `実際: ${trees.length}本`);
check('ヤシの木はすべてフェーズAの可動半径(8.5)の内側にある',
  trees.every(t => Math.hypot(t.x, t.z) < 8.5),
  trees.map(t => Math.hypot(t.x, t.z).toFixed(2)).join(', '));
check('ヤシの木は外周寄り(半径7.0以上)にある(広場の内側を空ける)',
  trees.every(t => Math.hypot(t.x, t.z) >= 7.0),
  trees.map(t => Math.hypot(t.x, t.z).toFixed(2)).join(', '));

// 施設・NPC・発見ポイントなどの固定点(ソースから読み取る)
function posOf(re, src, label) {
  const m = src.match(re);
  if (!m) throw new Error('座標が読み取れない: ' + label);
  return { x: Number(m[1]), z: Number(m[2]) };
}
const fixedPoints = [
  ['噴水', { x: 0, z: 0 }, 2.2],
  ['食材合成屋', posOf(/islandShop\.position\.set\((-?[\d.]+), 0, (-?[\d.]+)\)/, scene, 'islandShop'), 2.0],
  ['どうぐや', posOf(/islandHouse\.position\.set\((-?[\d.]+), 0, (-?[\d.]+)\)/, scene, 'islandHouse'), 2.0],
  ['ダイヤショップ', posOf(/islandDiamondShop\.position\.set\((-?[\d.]+), 0, (-?[\d.]+)\)/, scene, 'islandDiamondShop'), 2.0],
  ['主人公の出現場所', { x: 0, z: 3.6 }, 2.0],
  ['タケオ', posOf(/const TAKEO_POS = \{ x: (-?[\d.]+), z: (-?[\d.]+) \}/, scene, 'TAKEO_POS'), 1.5],
  ['ムキムキマン', posOf(/const MUKIMUKI_POS = \{ x: (-?[\d.]+), z: (-?[\d.]+) \}/, scene, 'MUKIMUKI_POS'), 1.5],
  ['きなこ', posOf(/const KINAKO_POS = \{ x: (-?[\d.]+), z: (-?[\d.]+) \}/, scene, 'KINAKO_POS'), 1.5],
];
const discoveries = [...discovery.matchAll(/pos: \{ x: (-?[\d.]+), z: (-?[\d.]+) \}/g)]
  .map((m, i) => [`発見ポイント${i + 1}`, { x: Number(m[1]), z: Number(m[2]) }, 1.5]);
check('発見ポイントが4件読み取れる', discoveries.length === 4, `実際: ${discoveries.length}件`);
const slots = [...deco.matchAll(/\.\.\.slotPos\((\d+), ([\d.]+)\)/g)].map(m => {
  const rad = Number(m[1]) * Math.PI / 180;
  return { x: Math.sin(rad) * Number(m[2]), z: Math.cos(rad) * Number(m[2]) };
});
check('デコスポットが読み取れる', slots.length >= 10, `実際: ${slots.length}件`);

for (const [label, p, min] of [...fixedPoints, ...discoveries]) {
  check(`ヤシの木が${label}から${min}以上離れている`,
    trees.every(t => dist(t, p) >= min),
    trees.map(t => dist(t, p).toFixed(2)).join(', '));
}
check('ヤシの木がデコスポットから1.5以上離れている',
  trees.every(t => slots.every(s => dist(t, s) >= 1.5)),
  trees.flatMap(t => slots.map(s => dist(t, s).toFixed(2))).filter(v => Number(v) < 1.5).join(', '));

// 港の通路(中心→PORT_POS)と釣り桟橋の付け根
const port = posOf(/const PORT_POS = \{ x: (-?[\d.]+), z: (-?[\d.]+) \}/, scene, 'PORT_POS');
check('ヤシの木が港の通路(幅±0.9)にかからない',
  trees.every(t => distToSegment(t, { x: 0, z: 0 }, port) >= 1.5),
  trees.map(t => distToSegment(t, { x: 0, z: 0 }, port).toFixed(2)).join(', '));
check('ヤシの木が釣り桟橋の付け根から2.0以上離れている',
  trees.every(t => dist(t, { x: -9.5, z: 8.5 }) >= 2.0),
  trees.map(t => dist(t, { x: -9.5, z: 8.5 }).toFixed(2)).join(', '));
check('ヤシの木同士が3.0以上離れている',
  trees.every((a, i) => trees.every((b, j) => i >= j || dist(a, b) >= 3.0)));

// --- 境界岩 ---
const stepMatch = scene.match(/for \(let deg = 0; deg < 360; deg \+= (\d+)\)/);
check('境界岩の刻みが読み取れる', !!stepMatch);
const rockStep = stepMatch ? Number(stepMatch[1]) : 0;
check('境界岩の刻みは21°(整理前14°)', rockStep === 21, `実際: ${rockStep}°`);
const gaps = [...scene.matchAll(/\{ from: (\d+), to: (\d+) \}/g)].map(m => ({ from: Number(m[1]), to: Number(m[2]) }));
check('境界岩のあきが2か所(港・釣り桟橋)ある', gaps.length === 2, JSON.stringify(gaps));
const inGap = (deg) => gaps.some(g => deg >= g.from && deg <= g.to);
const rocks = [];
for (let deg = 0; deg < 360; deg += rockStep) if (!inGap(deg)) rocks.push(deg);
check('境界岩は16個(整理前22個)', rocks.length === 16, `実際: ${rocks.length}個`);
const angleDiff = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
const portDeg = (Math.atan2(port.x, port.z) * 180 / Math.PI + 360) % 360;
check('境界岩が港の通路(約203°±10°)にかからない',
  rocks.every(r => angleDiff(r, portDeg) >= 10),
  rocks.filter(r => angleDiff(r, portDeg) < 10).join(', '));
check('境界岩が釣り桟橋の通路(約312°±10°)にかからない',
  rocks.every(r => angleDiff(r, 312) >= 10),
  rocks.filter(r => angleDiff(r, 312) < 10).join(', '));
check('境界岩の大きさは0.32〜0.46(整理前0.36〜0.54)',
  scene.includes('const rs = 0.32 + Math.random() * 0.14'));

// --- 歩行エリア内の密度 ---
const lampBlock = scene.match(/\[\[-3\.8, 3\.4\], \[3\.8, 3\.4\], \[-3\.8, -4\.6\], \[3\.8, -4\.6\]\]/);
check('街灯は広場の四隅に4本(変更なし)', !!lampBlock);
const benchBlock = scene.match(/\[\[2\.6, 4\.2, -0\.15\]\]/);
check('ベンチは1台(変更なし)', !!benchBlock);
check('歩行エリア内の常設小道具は9個(噴水1+街灯4+ベンチ1+木3。整理前12個)',
  1 + 4 + 1 + trees.length === 9, `実際: ${1 + 4 + 1 + trees.length}個`);

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
