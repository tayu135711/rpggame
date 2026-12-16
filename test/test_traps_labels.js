/*
  わな4種と敵Lvラベルの壁越し表示対策の自動検証 (2026/12/09 追加)

  検証項目:
  - 視線判定: 見通しが利けば表示、壁越しは非表示、角の隙間からも見えない
  - ミミック: 正体がばれるまで非表示、判明後は表示
  - わなのダメージ: 最大HPの5%、HP1未満にならない
  - わな配置: ステージ1に置かない、とげを避けてもゴールへ行ける、
    2階に4種そろう、入口・ゴールの近くに置かない、重ならない
  - 静的ピン: ラベル更新が視線判定を使い、わなの更新が配線されている

  実行方法: node test/test_traps_labels.js
*/
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function mathWithRandom(rng) {
  return {
    floor: Math.floor, ceil: Math.ceil, round: Math.round,
    min: Math.min, max: Math.max, abs: Math.abs, random: rng,
  };
}

// ---- 実コードの読み込み ----
const mazeGridLineOfSightClear = loadActualFunction('js/maze-render.ts', 'mazeGridLineOfSightClear').invoke;
const shouldShowEnemyFieldLabel = loadActualFunction('js/maze-render.ts', 'shouldShowEnemyFieldLabel').invoke;
const trapDamageForMaxHp = loadActualFunction('js/maze-generate.ts', 'trapDamageForMaxHp', { TRAP_DAMAGE_RATIO: 0.05 }).invoke;
const applyTrapDamageToHp = loadActualFunction('js/maze-generate.ts', 'applyTrapDamageToHp', { trapDamageForMaxHp }).invoke;
const validateTrapPlacement = loadActualFunction('js/maze-generate.ts', 'validateTrapPlacement').invoke;
const createPlacementLedger = loadActualFunction('js/maze-generate.ts', 'createPlacementLedger').invoke;
const selectTrapCells = loadActualFunction('js/maze-generate.ts', 'selectTrapCells', {
  TRAP_STAGES: [2, 3, 5, 6, 7, 8, 11, 13, 14, 15, 16],
  validateTrapPlacement,
}).invoke;
function makeLedger(grid, cols, rows, goalR, goalC, blockedKeys) {
  const ledger = createPlacementLedger(grid, cols, rows, goalR, goalC, { startR: 0, startC: 0, blockedKeys: blockedKeys || [] });
  ledger.claimFixed(0, 0, 'start');
  ledger.claimFixed(goalR, goalC, 'goal');
  return ledger;
}
const mazeMath = mathWithRandom(mulberry32(20261209));
const generateMaze = loadActualFunction('js/maze-generate.ts', 'generateMaze', {
  window: {}, currentMazeRooms: [], Math: mazeMath,
}).invoke;
const braidMaze = loadActualFunction('js/maze-generate.ts', 'braidMaze', {
  window: { MAZE_BRAID_CHANCE: 0.2 }, Math: mazeMath,
}).invoke;

// ---- 視線判定 ----
console.log('視線判定 (mazeGridLineOfSightClear):');
function makeGrid(cols, rows, wallsSpec) {
  const grid = [];
  for (let r = 0; r < rows; r++) {
    const row = [];
    for (let c = 0; c < cols; c++) {
      row.push({ walls: { N: r === 0, S: r === rows - 1, E: c === cols - 1, W: c === 0 } });
    }
    grid.push(row);
  }
  for (const [r, c, dir] of wallsSpec) {
    grid[r][c].walls[dir] = true;
    if (dir === 'E' && c + 1 < cols) grid[r][c + 1].walls.W = true;
    if (dir === 'W' && c > 0) grid[r][c - 1].walls.E = true;
    if (dir === 'S' && r + 1 < rows) grid[r + 1][c].walls.N = true;
    if (dir === 'N' && r > 0) grid[r - 1][c].walls.S = true;
  }
  return grid;
}
{
  const open = makeGrid(5, 5, []);
  check('同じセルは見える', mazeGridLineOfSightClear(open, 5, 5, 2, 2, 2, 2) === true);
  check('壁のない直線は見える', mazeGridLineOfSightClear(open, 5, 5, 2, 0, 2, 4) === true);
  check('壁のない斜めは見える', mazeGridLineOfSightClear(open, 5, 5, 0, 0, 4, 4) === true);

  const wallBetween = makeGrid(5, 5, [[2, 1, 'E']]);
  check('壁の向こうは見えない', mazeGridLineOfSightClear(wallBetween, 5, 5, 2, 0, 2, 4) === false);
  check('壁の手前は見える', mazeGridLineOfSightClear(wallBetween, 5, 5, 2, 0, 2, 1) === true);
  check('壁の真後ろは見えない', mazeGridLineOfSightClear(wallBetween, 5, 5, 2, 0, 2, 2) === false);
  check('壁の端を回り込む視線は通る', mazeGridLineOfSightClear(wallBetween, 5, 5, 2, 0, 1, 2) === true);

  const cornerWall = makeGrid(5, 5, [[0, 0, 'E']]);
  check('角の隙間からは見えない(斜め)', mazeGridLineOfSightClear(cornerWall, 5, 5, 0, 0, 1, 1) === false);
  const cornerOpen = makeGrid(5, 5, [[0, 1, 'S']]);
  check('角の先の壁は斜め視線を遮らない', mazeGridLineOfSightClear(cornerOpen, 5, 5, 0, 0, 1, 1) === true);

  check('範囲外は見えない扱い', mazeGridLineOfSightClear(open, 5, 5, 0, 0, 9, 9) === false);
}

// ---- ラベル表示判定 ----
console.log('ラベル表示判定 (shouldShowEnemyFieldLabel):');
{
  check('視線が通れば表示', shouldShowEnemyFieldLabel({}, true) === true);
  check('壁越しは非表示', shouldShowEnemyFieldLabel({}, false) === false);
  check('ミミックは正体判明まで非表示', shouldShowEnemyFieldLabel({ isMimic: true }, true) === false);
  check('ミミックは判明後に表示', shouldShowEnemyFieldLabel({ isMimic: true, mimicRevealed: true }, true) === true);
  check('判明済みでも壁越しは非表示', shouldShowEnemyFieldLabel({ isMimic: true, mimicRevealed: true }, false) === false);
  check('敵なしは非表示', shouldShowEnemyFieldLabel(null, true) === false);
}

const trapNearHintText = loadActualFunction('js/maze-generate.ts', 'trapNearHintText').invoke;
const jellyRectDistance = loadActualFunction('js/maze-generate.ts', 'jellyRectDistance').invoke;
const jellyNearHintText = loadActualFunction('js/maze-generate.ts', 'jellyNearHintText').invoke;

// ---- 近づいたときの案内 (2026/12/10 追加) ----
console.log('近づいたときの案内:');
{
  check('とげ: 触れる前に避け方が分かる', /くりのいがだ/.test(trapNearHintText('thorn')) && /避けて通ろう/.test(trapNearHintText('thorn')));
  check('杵: 影の予告が分かる', /もちつきの杵だ/.test(trapNearHintText('press')) && /影が濃くなったら/.test(trapNearHintText('press')));
  check('はちみつ: 遅くなることが分かる', /はちみつの床だ/.test(trapNearHintText('honey')) && /足が遅くなる/.test(trapNearHintText('honey')));
  check('炭酸: 吹き飛ばされることが分かる', /炭酸の吹き出し口だ/.test(trapNearHintText('soda')) && /吹き飛ばされる/.test(trapNearHintText('soda')));
  const rect = { minX: 0, maxX: 4, minZ: 0, maxZ: 4, kind: 'jelly' };
  check('ゼリー: 床の上は距離0', jellyRectDistance(rect, 2, 2) === 0);
  check('ゼリー: 床の縁までの距離', Math.abs(jellyRectDistance(rect, 7, 2) - 3) < 1e-9);
  check('ゼリー: 斜めの距離', Math.abs(jellyRectDistance(rect, 7, 8) - 5) < 1e-9);
  check('ゼリー: 案内文が滑ることを伝える', jellyNearHintText('jelly') === 'ゼリーの床だ！ 乗ると滑って止まれないよ');
  check('濡れた床: 案内文が滑ることを伝える', jellyNearHintText('wet') === '濡れた床だ！ 乗ると滑って止まれないよ');
  const genTs = read('js/maze-generate.ts');
  check('わな: 近づいた時点で案内を出す配線',
    /dist < TRAP_NEAR_HINT_RADIUS && !trapNearHintShownKinds\.has\(t\.kind\)/.test(genTs) &&
    /showToast\(trapNearHintText\(t\.kind\)\)/.test(genTs));
  check('わな: 案内は種類ごとに一度だけ', /trapNearHintShownKinds\.add\(t\.kind\)/.test(genTs));
  check('ゼリー: 近づいた時点で案内を出す配線',
    /jellyRectDistance\(rect, player\.position\.x, player\.position\.z\) < JELLY_HINT_DISTANCE/.test(genTs) &&
    /showToast\(jellyNearHintText\(rect\.kind\)\)/.test(genTs));
  check('ゼリー: 案内は一度だけ・フロア切替で戻る',
    /jellyHintShown = true/.test(genTs) && /jellyHintShown = false/.test(genTs));
  check('わなの数値は不変 (ダメージ5%・HP1で止まる)',
    genTs.includes('TRAP_DAMAGE_RATIO = 0.05') && /Math\.max\(1, hp - trapDamageForMaxHp\(maxHp\)\)/.test(genTs));
}
// ---- わなのダメージ ----
console.log('わなのダメージ:');
{
  check('最大HP100で5ダメージ', trapDamageForMaxHp(100) === 5);
  check('最大HP37で2ダメージ(切り上げ)', trapDamageForMaxHp(37) === 2);
  check('最低1ダメージ', trapDamageForMaxHp(1) === 1);
  check('HPは1未満にならない', applyTrapDamageToHp(3, 100) === 1);
  check('通常の減算', applyTrapDamageToHp(50, 100) === 45);
}

// ---- わな配置 ----
console.log('わな配置 (selectTrapCells / validateTrapPlacement):');
function makeMaze(cols, rows) {
  let grid = generateMaze(cols, rows);
  if (grid && typeof braidMaze === 'function') {
    try { grid = braidMaze(grid, cols, rows) || grid; } catch (_) { /* braid は任意 */ }
  }
  return grid;
}
{
  const grid = makeMaze(11, 11);
  check('迷路を生成できる', !!grid);
  if (grid) {
    const far = { r: 10, c: 10 };
    const stage1 = selectTrapCells(makeLedger(grid, 11, 11, far.r, far.c), grid, 11, 11, 0, 0, far.r, far.c, 1, 1);
    check('ステージ1には置かない', stage1.length === 0);

    const floor1 = selectTrapCells(makeLedger(grid, 11, 11, far.r, far.c), grid, 11, 11, 0, 0, far.r, far.c, 3, 0);
    const floor1Kinds = new Set(floor1.map(t => t.kind));
    check('1階はとげ・はちみつだけ', [...floor1Kinds].every(k => k === 'thorn' || k === 'honey'),
      `kinds=${[...floor1Kinds].join(',')}`);
    const f1Issues = validateTrapPlacement(grid, 11, 11, 0, 0, far.r, far.c, floor1);
    check('1階の配置が検証を通る', f1Issues.length === 0, f1Issues.join(' / '));

    const floor2 = selectTrapCells(makeLedger(grid, 11, 11, far.r, far.c), grid, 11, 11, 0, 0, far.r, far.c, 3, 1);
    const floor2Kinds = new Set(floor2.map(t => t.kind));
    check('2階に4種そろう', ['thorn', 'press', 'honey', 'soda'].every(k => floor2Kinds.has(k)),
      `kinds=${[...floor2Kinds].join(',')} count=${floor2.length}`);
    const f2Issues = validateTrapPlacement(grid, 11, 11, 0, 0, far.r, far.c, floor2);
    check('2階の配置が検証を通る(とげを避けてもゴールへ行ける)', f2Issues.length === 0, f2Issues.join(' / '));

    const stage8 = selectTrapCells(makeLedger(grid, 11, 11, far.r, far.c), grid, 11, 11, 0, 0, far.r, far.c, 8, 1);
    check('ステージ8の2階は杵プレスが2つ', stage8.filter(t => t.kind === 'press').length === 2,
      `press=${stage8.filter(t => t.kind === 'press').length}`);

    const blocked = floor2.map(t => `${t.r},${t.c}`);
    const withBlocked = selectTrapCells(makeLedger(grid, 11, 11, far.r, far.c, blocked), grid, 11, 11, 0, 0, far.r, far.c, 3, 1);
    check('先行配置のセルを避ける', withBlocked.every(t => !blocked.includes(`${t.r},${t.c}`)));

    const nearStart = [...floor1, ...floor2].some(t => Math.max(Math.abs(t.r), Math.abs(t.c)) <= 1);
    check('入口の隣に置かない', !nearStart);
    const dup = new Set([...floor2.map(t => `${t.r},${t.c}`)]);
    check('同じセルに重ならない', dup.size === floor2.length);
  }
}

// ---- 検証関数の異常系 ----
console.log('配置検証の異常系:');
{
  // 一本道の迷路: とげを本線に置くと安全な道が消える
  const line = makeGrid(5, 1, []);
  const issues = validateTrapPlacement(line, 5, 1, 0, 0, 0, 4, [{ kind: 'thorn', r: 0, c: 2 }]);
  check('一本道のとげは安全な道なしとして検出', issues.some(i => i.includes('安全な道がない')), issues.join(' / '));
  const okIssues = validateTrapPlacement(line, 5, 1, 0, 0, 0, 4, [{ kind: 'honey', r: 0, c: 2 }]);
  check('はちみつは一本道でも通れる扱い', okIssues.length === 0, okIssues.join(' / '));
  const dupIssues = validateTrapPlacement(line, 5, 1, 0, 0, 0, 4, [
    { kind: 'honey', r: 0, c: 2 }, { kind: 'soda', r: 0, c: 2 },
  ]);
  check('重なりを検出', dupIssues.some(i => i.includes('重なっている')));
}

// ---- 静的ピン ----
console.log('配線の静的ピン:');
{
  const mainTs = read('js/main.ts');
  const genTs = read('js/maze-generate.ts');
  const renderTs = read('js/maze-render.ts');
  check('ラベル更新が視線判定を使う', mainTs.includes('isEnemyVisibleFromPlayer') && mainTs.includes('shouldShowEnemyFieldLabel'));
  check('視線判定はセル変化時のみ再判定する', mainTs.includes('__losKey'));
  check('マーカー表示は視線判定と連動する', mainTs.includes('markerVisible = labelVisible && !!e.alertMarkerOn'));
  check('わなの更新が配線されている', mainTs.includes('updateMazeTraps'));
  check('はちみつでダッシュ無効・速度低下が配線されている',
    mainTs.includes('isOnHoneyTrap') && mainTs.includes('getTrapMoveSpeedMult'));
  check('炭酸は旧・押し戻しドリフトではなくノックバック配線', !mainTs.includes('getSodaPushVelocity') && genTs.includes("startTrapKnockback('soda', t.x, t.z)"));
  check('硬直が配線されている', mainTs.includes('isPlayerTrapStunned'));
  check('わなの配置が台帳確定後に呼ばれる', genTs.includes('spawnTrapsWithLedger(ledger, grid, cols, rows, goalCell)'));
  check('階数がラベルから記録される', renderTs.includes('currentMazeFloorIdx'));
  check('台帳がわなを確保する', genTs.includes("ledger.claim(pick.r, pick.c, 'trap')"));
  check('ミミックは判明済みとして出現する', genTs.includes('mimicRevealed: true'));
  check('ダメージ割合は定数化されている', genTs.includes('TRAP_DAMAGE_RATIO = 0.05'));
}

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
