// 迷宮再設計 Phase 3 ステージ7 (やきもののしま・焼肉) のテスト
// (node test/test_maze_phase3_s7.js)
// 2026-12-09: 火加減 (網セル)・ポップコーン・炭掘り・火柱・冷蔵室・
// 2階改変・隠し家具「鉄板テーブル」の純粋関数と配線を検証する。
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}

const root = path.join(__dirname, '..');
const s7Src = fs.readFileSync(path.join(root, 'js', 'maze-stage7.ts'), 'utf8');
const genSrc = fs.readFileSync(path.join(root, 'js', 'maze-generate.ts'), 'utf8');
const decorSrc = fs.readFileSync(path.join(root, 'js', 'island-decoration.ts'), 'utf8');
const mainSrc = fs.readFileSync(path.join(root, 'js', 'main.ts'), 'utf8');
const configSrc = fs.readFileSync(path.join(root, 'js', 'config.ts'), 'utf8');
const scenerySrc = fs.readFileSync(path.join(root, 'js', 'models-scenery.ts'), 'utf8');

// ---- ソースから定数を取り出す (テスト側で写さない) ----
function extractNumber(src, constName) {
  const m = src.match(new RegExp('const ' + constName + '[^=]*=\\s*([0-9.]+)'));
  return m ? parseFloat(m[1]) : null;
}
const GRILL_ATTRACT = extractNumber(s7Src, 'STAGE7_GRILL_ATTRACT_SECONDS');
const POP_PERIOD = extractNumber(s7Src, 'STAGE7_POPCORN_PERIOD');
const POP_AT = extractNumber(s7Src, 'STAGE7_POPCORN_POP_AT');
const FLAME_PERIOD = extractNumber(s7Src, 'STAGE7_FLAME_PERIOD');
const FLAME_ERUPT = extractNumber(s7Src, 'STAGE7_FLAME_ERUPT_SECONDS');
const FLAME_WARN = extractNumber(s7Src, 'STAGE7_FLAME_WARN_SECONDS');
const PLAYER_SPEED = extractNumber(configSrc, 'PLAYER_SPEED');
const CELL = extractNumber(configSrc, 'CELL') || 4;

check('網の敵寄せは3秒', GRILL_ATTRACT === 3, `GRILL_ATTRACT=${GRILL_ATTRACT}`);
check('火柱の周期は4秒', FLAME_PERIOD === 4, `FLAME_PERIOD=${FLAME_PERIOD}`);
check('ポップコーンの周期は4秒・弾けるのは3.2秒時点', POP_PERIOD === 4 && POP_AT === 3.2,
  `POP_PERIOD=${POP_PERIOD} POP_AT=${POP_AT}`);

// ---- 実コードの読み込み ----
const constDeps = {
  STAGE7_GRILL_ATTRACT_SECONDS: GRILL_ATTRACT,
  STAGE7_POPCORN_PERIOD: POP_PERIOD,
  STAGE7_POPCORN_POP_AT: POP_AT,
  STAGE7_FLAME_PERIOD: FLAME_PERIOD,
  STAGE7_FLAME_ERUPT_SECONDS: FLAME_ERUPT,
  STAGE7_FLAME_WARN_SECONDS: FLAME_WARN,
};
const stage7FlameStateAt = loadActualFunction('js/maze-stage7.ts', 'stage7FlameStateAt', constDeps).invoke;
const stage7FlamePassableSeconds = loadActualFunction('js/maze-stage7.ts', 'stage7FlamePassableSeconds', constDeps).invoke;
const stage7PopcornPhaseAt = loadActualFunction('js/maze-stage7.ts', 'stage7PopcornPhaseAt', constDeps).invoke;
const stage7CoalOutcome = loadActualFunction('js/maze-stage7.ts', 'stage7CoalOutcome').invoke;
const stage7GrillNextTimer = loadActualFunction('js/maze-stage7.ts', 'stage7GrillNextTimer', constDeps).invoke;
const mazeFindPath = loadActualFunction('js/maze-generate.ts', 'mazeFindPath').invoke;
const findStage7PopcornLanding = loadActualFunction('js/maze-stage7.ts', 'findStage7PopcornLanding', { mazeFindPath }).invoke;

// ---- 火柱: 周期と通行可能時間 ----
{
  const step = 0.05;
  let eruptTime = 0, idleTime = 0, warnTime = 0;
  for (let t = 0; t < FLAME_PERIOD; t += step) {
    const s = stage7FlameStateAt(t, 0);
    if (s === 'erupt') eruptTime += step;
    else if (s === 'warn') warnTime += step;
    else idleTime += step;
  }
  check('火柱: 噴出は1周期あたり約1.6秒', Math.abs(eruptTime - FLAME_ERUPT) < 0.1, `erupt=${eruptTime.toFixed(2)}`);
  check('火柱: 予告が噴出の直前に出る', stage7FlameStateAt(FLAME_PERIOD - 0.25, 0) === 'warn' && warnTime > 0.3,
    `warn=${warnTime.toFixed(2)}`);
  check('火柱: 静止 (通れる) 時間がある', idleTime > 0, `idle=${idleTime.toFixed(2)}`);
  const passable = stage7FlamePassableSeconds();
  const crossing = CELL / PLAYER_SPEED; // セル1つ分を歩く時間
  check('火柱: 通れる時間がセル横断時間より十分長い (必ず通れる)',
    passable > crossing * 2, `passable=${passable} crossing=${crossing.toFixed(2)}`);
  // 周期のずれ: offset を変えても状態の並びは同じ
  check('火柱: offsetで周期がずれる',
    stage7FlameStateAt(0, 2) !== stage7FlameStateAt(0, 0) || stage7FlameStateAt(1, 2) !== stage7FlameStateAt(1, 0));
  check('火柱: 周期が繰り返す', stage7FlameStateAt(0.5, 0) === stage7FlameStateAt(0.5 + FLAME_PERIOD * 3, 0));
}

// ---- 網セル: 敵寄せタイマーと通り抜け ----
{
  let r = stage7GrillNextTimer(true, 0, 1.5);
  check('網: 1.5秒では寄せない', !r.attract && Math.abs(r.timer - 1.5) < 1e-9);
  r = stage7GrillNextTimer(true, r.timer, 1.4);
  check('網: 2.9秒では寄せない', !r.attract);
  r = stage7GrillNextTimer(true, r.timer, 0.2);
  check('網: 3秒で敵を寄せてタイマーが戻る', r.attract && r.timer === 0);
  r = stage7GrillNextTimer(false, 2.9, 0.5);
  check('網: 離れるとタイマーが0に戻る', !r.attract && r.timer === 0);
  const crossing = CELL / PLAYER_SPEED;
  check('網: セル1つ分の横断は3秒未満 (立ち止まらなければ通り抜けられる)',
    crossing < GRILL_ATTRACT, `crossing=${crossing.toFixed(2)}`);
  check('網: 寄せる敵は一番近い1体だけ (経路追跡を付ける)',
    // 2026/12/10 変更(逃走フラグ棚卸し): 追跡イベント用の chaseEvent を借りると
    // 通常の雑魚戦まで逃走不可になるため、寄せ専用の stage7Lured に分けた。
    /nearest\.stage7Lured = true/.test(s7Src) && /焼けた においに 敵が 寄ってきた/.test(s7Src)
    && !/nearest\.chaseEvent = true/.test(s7Src));
  check('網: HPを減らす処理が無い (移動の圧だけ)',
    !/stage7Grill[\s\S]{0,2000}hp\s*-=/.test(s7Src) && !/damagePlayer|takeDamage/.test(s7Src.split('updateStage7Gimmicks')[1] || ''));
}

// ---- ポップコーン: 周期と着地点の帰還 ----
{
  check('ポップコーン: 加熱→弾ける→次の周期が来る',
    stage7PopcornPhaseAt(0, 0) === 'heat' &&
    stage7PopcornPhaseAt(POP_AT, 0) === 'pop' &&
    stage7PopcornPhaseAt(POP_PERIOD - 0.1, 0) === 'pop' &&
    stage7PopcornPhaseAt(POP_PERIOD, 0) === 'heat' &&
    stage7PopcornPhaseAt(POP_PERIOD + POP_AT, 0) === 'pop');
  check('ポップコーン: 弾ける窓がある (乗り損ねても次が来る前提で窓>0)',
    POP_PERIOD - POP_AT > 0.5, `window=${(POP_PERIOD - POP_AT).toFixed(2)}`);

  // 合成グリッド: 7x7 全開放。発射セル (3,3) の東に壁 → 東2マス先が着地点になる
  function makeGrid(rows, cols) {
    const g = [];
    for (let r = 0; r < rows; r++) {
      g.push([]);
      for (let c = 0; c < cols; c++) g[r].push({ walls: { N: false, S: false, E: false, W: false } });
    }
    return g;
  }
  const fakeLedger = (grid) => ({
    walkable: (r, c) => {
      const cell = grid[r] && grid[r][c];
      return !!cell && (!cell.walls.N || !cell.walls.S || !cell.walls.E || !cell.walls.W);
    },
    isClaimed: () => false,
  });
  const grid = makeGrid(7, 7);
  grid[3][3].walls.E = true; grid[3][4].walls.W = true;
  const landing = findStage7PopcornLanding(fakeLedger(grid), grid, 7, 7, 3, 3);
  check('ポップコーン: 壁のある向きを優先して2マス先に着地する',
    landing && landing.r === 3 && landing.c === 5, JSON.stringify(landing));
  const back = mazeFindPath(grid, landing.r, landing.c, 3, 3);
  check('ポップコーン: 着地点から歩いて戻れる', back.length > 0, `back=${back.length}`);

  // 着地点候補が全部孤立している場合は置かない (詰み防止)
  const grid2 = makeGrid(7, 7);
  for (const [r, c] of [[1, 3], [5, 3], [3, 5], [3, 1]]) {
    grid2[r][c].walls = { N: true, S: true, E: true, W: true };
  }
  const none = findStage7PopcornLanding(fakeLedger(grid2), grid2, 7, 7, 3, 3);
  check('ポップコーン: 戻れない着地点しか無い場合は置かない', none === null, JSON.stringify(none));

  check('ポップコーン: 往復ペアで置く (戻り用も同じ関数で配置)',
    (s7Src.match(/spawnStage7Popcorn\(/g) || []).length >= 2 &&
    /landing\.r, landing\.c, spot\.r, spot\.c/.test(s7Src));
  check('ポップコーン: 本線の必須経路にしない (壁を消す処理が無い)',
    !/placeStage7PopcornPair[\s\S]{0,1200}setMazeEdge/.test(s7Src));
  check('ポップコーン: 着地直後は戻り用で即跳ね返らない (クールダウン)',
    /stage7PopcornCooldown = 1\.2/.test(s7Src) && /stage7PopcornCooldown <= 0/.test(s7Src));
}

// ---- 炭掘り: 結果の振り分け ----
{
  check('炭掘り: 食材50% / 宝箱30% / 敵20%',
    stage7CoalOutcome(0) === 'ingredient' &&
    stage7CoalOutcome(0.49) === 'ingredient' &&
    stage7CoalOutcome(0.5) === 'chest' &&
    stage7CoalOutcome(0.79) === 'chest' &&
    stage7CoalOutcome(0.8) === 'enemy' &&
    stage7CoalOutcome(0.99) === 'enemy');
  check('炭掘り: 敵は1体だけ・即戦闘にしない (逃走可)',
    /煙が 上がって 敵が あらわれた/.test(s7Src) &&
    !/spawnStage7CoalDig[\s\S]{0,2500}triggerEncounter/.test(s7Src));
  check('炭掘り: kind=coal が基盤に定義されている',
    /'coal'/.test(genSrc) && /kind === 'coal'/.test(genSrc));
}

// ---- 2階改変と冷蔵室 ----
{
  check('2階: 扉ずらしを適用する', /applyMazeDoorShift\(grid, cols, rows, bossCell, 7\)/.test(s7Src));
  check('2階: 一方通行ショートカットを設置する',
    /findMazeShortcutEdge/.test(s7Src) && /setupMazeShortcutGate\(grid, cols, rows, shortcutEdge, ledger, 'stage7-f2-shortcut'/.test(s7Src));
  check('2階: 冷蔵室に回復スポットがある', /spawnHealSpot\(cx, cz\)/.test(s7Src));
  check('2階: 冷蔵室では火柱の周期が止まる',
    /if \(!inColdRoom\) stage7FlameClock \+= dt/.test(s7Src));
  check('2階: 火柱は押し出すだけ (ダメージなし)',
    /噴いている間は通れない \(ダメージなし/.test(s7Src) &&
    !/updateStage7Gimmicks[\s\S]{0,6000}hp\s*-=/.test(s7Src));
  check('隠し(深): 落とし穴→小部屋→鉄板テーブル',
    /spawnHiddenPitfall\(bx, bz, bx, landingZ, 'stage7-f2-cold-pitfall'/.test(s7Src) &&
    /spawnReturnLadder\(bx - 1\.2, landingZ, bx, bz\)/.test(s7Src) &&
    /grantDecorationItem\('irontable', 1\)/.test(s7Src));
}

// ---- 家具「鉄板テーブル」 ----
{
  check('家具: 鉄板テーブルは hidden・HP+5',
    /key: 'irontable',\s+label: '鉄板テーブル'[\s\S]{0,160}source: 'hidden'[\s\S]{0,60}effect: \{ hp: 5 \}/.test(decorSrc));
  check('家具: 星5装備を隠し報酬に入れていない',
    !/irontable[\s\S]{0,200}star5|star5[\s\S]{0,200}irontable/.test(s7Src));
  check('家具: 見た目の生成関数がある', /function buildIronTableProp/.test(scenerySrc));
}

// ---- 配置と数値の維持 ----
{
  check('敵数は現行維持 (1階9・2階11)',
    /spawned < 9/.test(s7Src) && /spawned < 11/.test(s7Src));
  check('固定ID stage7-f2-fixed-chest を変更していない',
    /'stage7-f2-fixed-chest'/.test(s7Src));
  check('配置は台帳経由 (gimmick/secret/heal)',
    /ledger\.pick\('gimmick'/.test(s7Src) && /ledger\.pick\('secret'/.test(s7Src) && /ledger\.pick\('heal'/.test(s7Src));
  check('網は本線にも置く (maxOffPath: 0)',
    /maxOffPath: 0/.test(s7Src));
  check('火柱は本線に置く (maxOffPath: 0)', (s7Src.match(/maxOffPath: 0/g) || []).length >= 2);
}

// ---- 配線と文言 ----
{
  check('main: updateStage7Gimmicks が毎フレーム呼ばれる',
    /updateStage7Gimmicks\(dt\)/.test(mainSrc));
  check('文言: 主人公の一人称 (ぼく/わたし) が無い',
    !/ぼく|わたし/.test(s7Src.split('迷宮再設計 Phase 3')[1] || ''));
  const seriousAt = s7Src.indexOf("tone: 'serious'");
  const normalAt = s7Src.indexOf("tone: 'normal'");
  const funnyAt = s7Src.indexOf("tone: 'funny'");
  check('選択肢: 真面目→普通→面白の3トーン順',
    seriousAt >= 0 && seriousAt < normalAt && normalAt < funnyAt);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
