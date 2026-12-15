/**
 * test/test_stage12_stairs_gate.js — 階段ゲートの上段到達可能性 (2026/12/12 実機報告)
 *
 * 実機報告: ステージ12「不気味な森」で階段の上まで来ても先へ進めない。
 * 原因: 部屋1・部屋4の階段ゲート(0, -10.2)は北壁(z=-11)まで0.8しかなく、
 * プレイヤー(壁判定半径0.4)は z=-10.35 までしか近づけない。
 * 一方、確認ダイアログの出る「上段」判定(stairsGateAtTop: 高さ2.0以上)は
 * ゲート中心から北へ0.2以上(z<=-10.4)が必要で、壁に塞がれて永遠に届かない。
 *
 * このテストは、階段ゲートの全配置について「南から歩いて上段判定が成立する
 * 位置まで実際に立てるか」を、壁・ゲート面の当たり判定込みで機械的に確認する。
 * 実行方法: node test/test_stage12_stairs_gate.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const stage12Src = read('js/maze-stage12.ts');
const mazeGenSrc = read('js/maze-generate.ts');
const stage9Src = read('js/maze-stage9.ts');
const configSrc = read('js/config.ts');
const packageJson = read('package.json');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

function extractFunction(text, signature) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) return null;
  let depth = 0;
  let end = start;
  for (let i = start; i < lines.length; i++) {
    for (const ch of lines[i]) {
      if (ch === '{') depth++;
      if (ch === '}') depth--;
    }
    if (i > start && depth <= 0) { end = i; break; }
  }
  return lines.slice(start, end + 1).join('\n');
}

// stairsHeightAt / stairsGateAtTop を実コードから取り出して使う
// 2026/12/16 追随: 両関数は通常の階段ゲートの段だけを見る
// bossStairsHeightAt へ分離された(帰還門・ベルト等の共通接地と上段判定を
// 分けるため)ので、依存関数も一緒に取り出す。
const bossHeightFn = extractFunction(mazeGenSrc, 'function bossStairsHeightAt');
const heightFn = extractFunction(mazeGenSrc, 'function stairsHeightAt');
const topFn = extractFunction(mazeGenSrc, 'function stairsGateAtTop');
const topConst = mazeGenSrc.match(/const STAIRS_GATE_TOP_HEIGHT = ([\d.]+);/);
check('上段判定の実コードが取り出せる', !!bossHeightFn && !!heightFn && !!topFn && !!topConst);
const ctx = vm.createContext({ console, window: {} });
const topCode = 'let bossGate = null;\nconst STAIRS_GATE_TOP_HEIGHT = ' + (topConst ? topConst[1] : '2.0') + ';\n'
  + bossHeightFn + '\n' + heightFn + '\n' + topFn + '\n'
  + 'return function(gx, gz, x, z) { bossGate = { kind: "stairs", x: gx, z: gz }; return stairsGateAtTop(x, z); };';
const stairsGateAtTop = vm.runInContext(
  '(function(){\n' + transformSync(path.join(root, 'js/maze-generate.ts'), topCode).code + '\n})()',
  ctx,
);

const WALL_R = 0.4; // 壁判定のプレイヤー半径(main.ts / collidesWithWalls と同じ)

/**
 * ゲート正面(x=gx)を南から北へ歩くシミュレーション。
 * 北壁(中心 wallZ・厚さ wallThick)とゲート面の当たり判定
 * (spawnBossGate: minZ=gz-1.8, maxZ=gz-1.45)で止まる。
 * 上段判定が成立し、かつゲート中心から2.0以内(main.ts の発火条件)に
 * 立てる位置へ到達できれば true。
 */
function canReachStairsTop(gx, gz, wallZ, wallThick = 0.5) {
  const colliders = [
    { minX: gx - 30, maxX: gx + 30, minZ: wallZ - wallThick / 2, maxZ: wallZ + wallThick / 2 },
    { minX: gx - 1.3, maxX: gx + 1.3, minZ: gz - 1.8, maxZ: gz - 1.45 },
  ];
  const blocked = (x, z) => colliders.some((w) => {
    const dx = x - Math.max(w.minX, Math.min(x, w.maxX));
    const dz = z - Math.max(w.minZ, Math.min(z, w.maxZ));
    return dx * dx + dz * dz < WALL_R * WALL_R;
  });
  // 南(gz+3)から0.01刻みで北へ。塞がれたらそこで止まる(壁押し)。
  for (let z = gz + 3; z > gz - 3; z -= 0.01) {
    if (blocked(gx, z)) return false;
    if (Math.hypot(gx - gx, z - gz) < 2.0 && stairsGateAtTop(gx, gz, gx, z)) return true;
  }
  return false;
}

// ---------- ステージ12の全6部屋 ----------
console.log('--- ステージ12: 階段ゲートの上段に立てるか ---');
// 部屋ごとの北壁とゲート位置を実コードから読む
const roomDefs = [
  { name: '部屋1(松明の間)', setup: 'function setupStage12Room1', gateFn: 'function stage12LightTorch(' },
  { name: '部屋2(落ち葉の回廊)', setup: 'function setupStage12Room2', gateFn: 'function setupStage12Room2' },
  { name: '部屋3(分かれ道の森)', setup: 'function setupStage12Room3', gateFn: 'function setupStage12Room3' },
  { name: '部屋4(灯りの間・奥)', setup: 'function setupStage12Room4', gateFn: 'function stage12LightTorchRoom4' },
  { name: '部屋5(落ち葉の回廊・奥)', setup: 'function setupStage12Room5', gateFn: 'function setupStage12Room5' },
  { name: '部屋6(4つの分かれ道)', setup: 'function setupStage12Room6', gateFn: 'function setupStage12Room6' },
];
for (const room of roomDefs) {
  const setupSrc = extractFunction(stage12Src, room.setup) || '';
  const halfM = setupSrc.match(/const half = ([\d.]+);/);
  const lenM = setupSrc.match(/lenZ = ([\d.]+)/);
  const wallZ = halfM ? -Number(halfM[1]) : (lenM ? -Number(lenM[1]) : null);
  const gateSrc = extractFunction(stage12Src, room.gateFn) || '';
  const gateM = gateSrc.match(/spawnBossGate\(([^,]+),\s*([^,]+),/);
  let gx = null, gz = null;
  if (gateM) {
    const evalCoord = (expr) => {
      const e = expr.trim()
        .replace(/-lenZ \+ ([\d.]+)/, (_, n) => String(-Math.abs(wallZ) + Number(n)))
        .replace('correctX', '0');
      return /^-?[\d.]+$/.test(e) ? Number(e) : null;
    };
    gx = evalCoord(gateM[1]);
    gz = evalCoord(gateM[2]);
  }
  check(`${room.name}: 北壁とゲート位置が読める`, wallZ !== null && gx !== null && gz !== null,
    `wallZ=${wallZ} gx=${gx} gz=${gz}`);
  if (wallZ !== null && gx !== null && gz !== null) {
    check(`${room.name}: 階段の上段(確認ダイアログ)まで歩いて立てる`,
      canReachStairsTop(gx, gz, wallZ),
      `ゲート(${gx}, ${gz}) 北壁z=${wallZ} 距離=${(gz - wallZ).toFixed(2)}`);
  }
}

// ---------- 横展開: 他の階段ゲート ----------
console.log('--- 横展開: 他ステージの階段ゲート ---');
// 村(四角): ゲート -(half-1.5)、北壁 -half。half は 6.5(小さい村)/14(町の村)
check('村ゲートの配置式が -(half-1.5) のまま', /villageGateZ = \(useTown && vtShape === 'round'\) \? -\(half - 2\.4\) : -\(half - 1\.5\)/.test(mazeGenSrc));
for (const half of [6.5, 14]) {
  check(`村(四角 half=${half}): 上段に立てる`, canReachStairsTop(0, -(half - 1.5), -half));
}
// 村(丸): ゲート -(half-2.4)、北の壁ブロック(1.6角・中心 -half)
check('村(丸 half=14): 上段に立てる', canReachStairsTop(0, -(14 - 2.4), -14, 1.6));
// 迷宮の階段セル/無限島のゴールセル: セル中心にゲート、北壁はセル北辺
const cellM = configSrc.match(/const CELL\s*= ([\d.]+);/);
const CELL = cellM ? Number(cellM[1]) : null;
check('CELL定数が読める', CELL !== null);
if (CELL !== null) {
  check('迷宮の階段セル(ステージ1/2/3/5/6/7/8・無限島): 上段に立てる',
    canReachStairsTop(0, 0, -CELL / 2));
}
// ステージ9: ゲート (0,-6) と (0,-(STAGE9_ARENA_HALF-3))、北壁 -STAGE9_ARENA_HALF
const arenaHalfM = stage9Src.match(/STAGE9_ARENA_HALF = ([\d.]+)/)
  || configSrc.match(/STAGE9_ARENA_HALF = ([\d.]+)/);
check('ステージ9のアリーナ半径が読める', !!arenaHalfM);
if (arenaHalfM) {
  const ah = Number(arenaHalfM[1]);
  check('ステージ9 前半ゲート(0,-6): 上段に立てる', canReachStairsTop(0, -6, -ah));
  check('ステージ9 ボス前ゲート: 上段に立てる', canReachStairsTop(0, -(ah - 3), -ah));
}

// ---------- 登録 ----------
check('package.json の test に登録されている', packageJson.includes('test_stage12_stairs_gate.js'));

console.log(failed === 0 ? '\nALL PASS' : `\n${failed} FAIL`);
process.exit(failed === 0 ? 0 : 1);
