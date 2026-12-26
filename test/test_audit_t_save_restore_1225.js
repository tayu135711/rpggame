// test_audit_t_save_restore_1225.js — リリース前チェック周T(2026/12/25)
// セーブ・引き継ぎ・競合・復元後の状態 / 報酬の消失経路:
//  1. 可動家具(噴水・街灯・ベンチ・ヤシの木・境界岩)は「まわす」で向きを
//     変えられるのに、保存状態が位置だけだったため、再読み込みで向きが
//     初期へ戻り、控え復元・新しい冒険では前の向きが残っていた。
//     向きも保存し、項目が無い旧セーブでは初期の向きへ戻す。
//  2. デコの undo も可動家具の向きを戻せなかった(位置だけ控えていた)。
//  3. ムキムキマンの会話クイズは、挑戦回数を保存したあとに報酬(えさ)を
//     足していたため、正解直後に閉じると回数だけ消費して報酬が消えた。
//     報酬を足してから同じ保存で確定させる。
// 数値・判定・報酬額・解放条件は変えない。保存は任意項目の追加のみで、
// 旧セーブ(向きなし)は初期の向きで読める。
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const scene = read('js/island-scene.ts');
const decoration = read('js/island-decoration.ts');
const shop = read('js/island-shop.ts');

let passed = 0;
let failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}${detail ? ` :: ${detail}` : ''}`); }
}
const near = (a, b) => typeof a === 'number' && Math.abs(a - b) < 1e-9;

function makeProp(x, z, rotationY) {
  return {
    position: { x, y: 0, z, set(nx, ny, nz) { this.x = nx; this.y = ny; this.z = nz; } },
    rotation: { y: rotationY },
  };
}

// ---- 1. 保存状態に向きが入る(実関数) ----
{
  const fountain = makeProp(1, 2, 0.7);
  const lamp = makeProp(3, 4, 1.1);
  const bench = makeProp(5, 6, 2.2);
  const tree = makeProp(7, 8, -0.4);
  const rock = makeProp(9, 10, 2.9);
  const { invoke } = loadActualFunction('js/island-scene.ts', 'getIslandMovableDecorationSaveState', {
    islandFountain: fountain,
    islandLamps: [lamp],
    islandBenches: [bench],
    islandTrees: [tree],
    islandBoundaryRocks: [rock],
    islandBoundaryRockAngles: [30],
  });
  const state = invoke();
  check('噴水の向きが保存状態に入る', near(state.fountain.rotationY, 0.7), JSON.stringify(state.fountain));
  check('街灯の向きが保存状態に入る', near(state.props['lamp-0'].rotationY, 1.1), JSON.stringify(state.props['lamp-0']));
  check('ベンチの向きが保存状態に入る', near(state.props['bench-0'].rotationY, 2.2), JSON.stringify(state.props['bench-0']));
  check('ヤシの木の向きが保存状態に入る', near(state.props['tree-0'].rotationY, -0.4), JSON.stringify(state.props['tree-0']));
  check('境界岩の向きが保存状態に入る',
    Array.isArray(state.boundaryRockRotations) && near(state.boundaryRockRotations[0], 2.9),
    JSON.stringify(state.boundaryRockRotations));
}

// ---- 2. 復元で向きが戻り、向きなし旧セーブでは初期の向きへ戻る(実関数) ----
{
  const fountain = makeProp(0, 0, 9);
  const lamp = makeProp(0, 0, 9);
  const bench = makeProp(0, 0, 9);
  const tree = makeProp(0, 0, 9);
  const rock = makeProp(0, 0, 9);
  const defaults = {
    fountain: { x: 1, z: 1, rotationY: 0.1 },
    boundaryRockAngles: [30],
    boundaryRockRotations: [0.3],
    props: {
      'lamp-0': { x: 2, z: 2, rotationY: 0.2 },
      'bench-0': { x: 3, z: 3, rotationY: 0.25 },
      'tree-0': { x: 4, z: 4, rotationY: 0.35 },
    },
  };
  const globals = {
    islandFountain: fountain,
    islandLamps: [lamp],
    islandBenches: [bench],
    islandTrees: [tree],
    islandBoundaryRocks: [rock],
    islandBoundaryRockAngles: [30],
    ISLAND_MOVABLE_DEFAULTS: defaults,
    buildBoundaryRocks: () => {},
    getCurrentIslandRadius: () => 12,
    getIslandMovableDecorationTargets: () => [],
    window: {},
  };
  const { invoke } = loadActualFunction('js/island-scene.ts', 'restoreIslandMovableDecorationSaveState', globals);

  invoke({
    fountain: { x: 5, z: 5, rotationY: 1.7 },
    boundaryRockAngles: [40],
    boundaryRockRotations: [2.4],
    props: {
      'lamp-0': { x: 6, z: 6, rotationY: 1.8 },
      'bench-0': { x: 7, z: 7, rotationY: 1.9 },
      'tree-0': { x: 8, z: 8, rotationY: -1.2 },
    },
  });
  check('復元で噴水・街灯・ベンチ・木・岩の向きが保存どおり戻る',
    near(fountain.rotation.y, 1.7) && near(lamp.rotation.y, 1.8)
    && near(bench.rotation.y, 1.9) && near(tree.rotation.y, -1.2) && near(rock.rotation.y, 2.4),
    [fountain, lamp, bench, tree, rock].map((o) => o.rotation.y).join(','));

  // 旧セーブ(向きの項目なし)・新しい冒険({}): 前の向きを残さず初期へ
  invoke({});
  check('向きなし復元では前の向きが残らず初期の向きへ戻る',
    near(fountain.rotation.y, 0.1) && near(lamp.rotation.y, 0.2)
    && near(bench.rotation.y, 0.25) && near(tree.rotation.y, 0.35) && near(rock.rotation.y, 0.3),
    [fountain, lamp, bench, tree, rock].map((o) => o.rotation.y).join(','));

  // 壊れた向き(NaN・文字列)は初期の向きへ寄せる
  invoke({
    fountain: { x: 5, z: 5, rotationY: NaN },
    boundaryRockAngles: [40],
    boundaryRockRotations: ['x'],
    props: { 'bench-0': { x: 7, z: 7, rotationY: 'x' } },
  });
  check('壊れた向きは初期の向きへ寄せる',
    near(fountain.rotation.y, 0.1) && near(bench.rotation.y, 0.25) && near(rock.rotation.y, 0.3),
    [fountain.rotation.y, bench.rotation.y, rock.rotation.y].join(','));
}

// ---- 3. undo の控えにも向きが入り、戻すときに向きまで戻す ----
check('undo の控えが可動家具の向きも持つ',
  /movable: Array<\{ id: string; x: number; z: number; rotationY\?: number \}>/.test(decoration)
  && /movable: getDecorationMovableTargets\(\)\.map\(target => \(\{ id: target\.id, x: target\.x, z: target\.z, rotationY: target\.rotationY \}\)\)/.test(decoration));
check('undo の復元が向きの差でも moveIslandDecoration を呼ぶ',
  /Math\.abs\(\(current\.rotationY \?\? 0\) - \(saved\.rotationY \?\? 0\)\) > 0\.001/.test(decoration)
  && /move\(saved\.id, saved\.x, saved\.z, saved\.rotationY\)/.test(decoration));
check('可動家具の一覧が向きを返す',
  /rotationY: islandFountain\.rotation\.y/.test(scene)
  && /rotationY: lamp\.rotation\.y/.test(scene)
  && /rotationY: bench\.rotation\.y/.test(scene)
  && /rotationY: tree\.rotation\.y/.test(scene)
  && /rotationY: rock\.rotation\.y/.test(scene));

// ---- 4. 会話クイズ: 報酬を足してから保存する(回数と報酬を同じ保存で確定) ----
{
  const start = shop.indexOf('function getDiamondShopChatQuizLines');
  const end = shop.indexOf('(window as any).getDiamondShopChatQuizLines', start);
  const body = shop.slice(start, end);
  const baitAt = body.indexOf('baitCount += 1');
  // 周CK: 残り0の早期returnでも声かけ日だけ保存するため、報酬後の保存を見る
  const saveAt = body.indexOf('saveGame(false)', baitAt);
  check('会話クイズの報酬付与が保存より前にある',
    baitAt >= 0 && saveAt > baitAt,
    `baitAt=${baitAt} saveAt=${saveAt}`);
  check('会話クイズの挑戦回数も同じ保存で確定する',
    body.indexOf('dailyQuizCount++') >= 0 && body.indexOf('dailyQuizCount++') < saveAt);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
