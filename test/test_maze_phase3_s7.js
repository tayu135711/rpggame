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
const GRILL_RADIUS = extractNumber(s7Src, 'STAGE7_GRILL_ATTRACT_RADIUS');
const GRILL_MAX = extractNumber(s7Src, 'STAGE7_GRILL_ATTRACT_MAX');
const GRILL_CHASE = extractNumber(s7Src, 'STAGE7_GRILL_CHASE_SPEED');
const GRILL_RELEASE = extractNumber(s7Src, 'STAGE7_GRILL_RELEASE_SECONDS');
// 2026/12/13 変更: 壁ミミックだけ chaseEventSpeed で速くするため、既定値(寄せた敵・亡霊用)を読む
const CHASE_EVENT_SPEED = (() => {
  const m = mainSrc.match(/chaseEventSpeed === 'number'\) \? e\.chaseEventSpeed : ([0-9.]+)/);
  return m ? parseFloat(m[1]) : extractNumber(mainSrc, 'CHASE_EVENT_SPEED');
})();
const POP_PERIOD = extractNumber(s7Src, 'STAGE7_POPCORN_PERIOD');
const POP_AT = extractNumber(s7Src, 'STAGE7_POPCORN_POP_AT');
const FLAME_PERIOD = extractNumber(s7Src, 'STAGE7_FLAME_PERIOD');
const FLAME_ERUPT = extractNumber(s7Src, 'STAGE7_FLAME_ERUPT_SECONDS');
const FLAME_WARN = extractNumber(s7Src, 'STAGE7_FLAME_WARN_SECONDS');
const PLAYER_SPEED = extractNumber(configSrc, 'PLAYER_SPEED');
const CELL = extractNumber(configSrc, 'CELL') || 4;

check('網の再発動は3秒ごと', GRILL_ATTRACT === 3, `GRILL_ATTRACT=${GRILL_ATTRACT}`);
check('網の寄せ範囲は14・最大3体', GRILL_RADIUS === 14 && GRILL_MAX === 3, `RADIUS=${GRILL_RADIUS} MAX=${GRILL_MAX}`);
check('網の解除は離れて2.5秒', GRILL_RELEASE === 2.5, `RELEASE=${GRILL_RELEASE}`);
check('火柱の周期は4秒', FLAME_PERIOD === 4, `FLAME_PERIOD=${FLAME_PERIOD}`);
check('ポップコーンの周期は4秒・弾けるのは3.2秒時点', POP_PERIOD === 4 && POP_AT === 3.2,
  `POP_PERIOD=${POP_PERIOD} POP_AT=${POP_AT}`);

// ---- 実コードの読み込み ----
const constDeps = {
  STAGE7_GRILL_ATTRACT_SECONDS: GRILL_ATTRACT,
  STAGE7_GRILL_ATTRACT_RADIUS: GRILL_RADIUS,
  STAGE7_GRILL_ATTRACT_MAX: GRILL_MAX,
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
const stage7GrillNextState = loadActualFunction('js/maze-stage7.ts', 'stage7GrillNextState', constDeps).invoke;
const stage7SelectGrillLureTargets = loadActualFunction('js/maze-stage7.ts', 'stage7SelectGrillLureTargets', constDeps).invoke;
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

// ---- 網セル: 踏んだらすぐ寄せる・範囲と速さ ----
{
  // 入った瞬間に発動する
  let r = stage7GrillNextState(false, true, 0, 0.016);
  check('網: 踏んだ瞬間に発動する', r.attract && r.onGrill && r.timer === 0);
  // 立ち続けると3秒ごとに再発動
  r = stage7GrillNextState(true, true, 0, 1.5);
  check('網: 立ち続けて1.5秒では再発動しない', !r.attract && Math.abs(r.timer - 1.5) < 1e-9);
  r = stage7GrillNextState(true, true, r.timer, 1.4);
  check('網: 2.9秒では再発動しない', !r.attract);
  r = stage7GrillNextState(true, true, r.timer, 0.2);
  check('網: 3秒で再発動してタイマーが戻る', r.attract && r.timer === 0);
  // 離れるとタイマーが戻り、入り直すと即発動
  r = stage7GrillNextState(true, false, 2.9, 0.5);
  check('網: 離れるとタイマーが0に戻る', !r.attract && r.timer === 0 && !r.onGrill);
  r = stage7GrillNextState(r.onGrill, true, r.timer, 0.016);
  check('網: 入り直すと即発動する', r.attract);
  // 飛翔中 (ポップコーン) は発動しない
  r = stage7GrillNextState(false, true, 0, 0.016, true);
  check('網: 飛翔中は発動しない', !r.attract && !r.onGrill);
  r = stage7GrillNextState(true, true, 2.9, 0.5, true);
  check('網: 飛翔中は再発動もしない', !r.attract && r.timer === 0);

  // 対象の選び方: 範囲14以内を近い順に最大3体、衛兵ボスと寄せ済みは除く
  const cands = [
    { x: 20, z: 0 },                       // 範囲外
    { x: 5, z: 0 },                        // 2番目に近い
    { x: 1, z: 0 },                        // 一番近い
    { x: 2, z: 0, isGuardBoss: true },     // 衛兵ボスは除く
    { x: 3, z: 0, stage7Lured: true },     // 寄せ済みは除く
    { x: 9, z: 0 },                        // 3番目
    { x: 13, z: 0 },                       // 4番目 (上限で落ちる)
    { x: 14, z: 0 },                       // 境界 (範囲内だが上限で落ちる)
  ];
  const picked = stage7SelectGrillLureTargets(cands, 0, 0);
  check('網: 範囲内の敵を近い順に最大3体まで寄せる',
    JSON.stringify(picked) === JSON.stringify([2, 1, 5]), JSON.stringify(picked));
  check('網: 範囲外の敵だけなら寄せない',
    stage7SelectGrillLureTargets([{ x: 15, z: 0 }], 0, 0).length === 0);
  check('網: 境界14ちょうどは範囲内',
    stage7SelectGrillLureTargets([{ x: 14, z: 0 }], 0, 0).length === 1);

  // 速さと解除: 追跡はプレイヤーより遅く、離れて2.5秒で解ける
  check('網: 追跡速度がプレイヤー速度未満 (逃げ切れる)',
    GRILL_CHASE === 4.35 && CHASE_EVENT_SPEED === GRILL_CHASE && GRILL_CHASE < PLAYER_SPEED,
    `chase=${GRILL_CHASE} main=${CHASE_EVENT_SPEED} player=${PLAYER_SPEED}`);
  check('網: 離れて2.5秒で寄せが解ける配線',
    /stage7GrillOffTimer >= STAGE7_GRILL_RELEASE_SECONDS/.test(s7Src) && /releaseStage7LuredEnemies\(\)/.test(s7Src));
  check('網: 寄せる敵に寄せ専用の印を付ける (逃走判定を借りない)',
    /e\.stage7Lured = true/.test(s7Src) && !/\.chaseEvent = true/.test(s7Src.split('attractStage7GrillEnemies')[1] || ''));
  check('網: 踏んだ予告 (ジューッ音・湯気・気づいた表示) がある',
    /grillSizzle/.test(s7Src) && /spawnStage7SteamBurst/.test(s7Src) &&
    /ジューッ！ 焼けたにおいでてきが気づいた！/.test(s7Src));
  check('網: 近づいたときの案内が「踏むと寄る」内容',
    /熱い鉄板だ！ 踏むと ジューッと焼けて てきが 寄ってくるよ/.test(s7Src));
  check('網: 敵の数値 (HP・攻撃) を変える処理が無い',
    !/attractStage7GrillEnemies[\s\S]{0,1500}\.(hp|atk|attack|maxHp)\s*[-+*/]?=/.test(s7Src) &&
    !/updateStage7Gimmicks[\s\S]{0,9000}hp\s*-=/.test(s7Src));
  check('網: 飛翔中の高さ条件が発動判定に入っている',
    /player\.position\.y > 0\.5/.test(s7Src) && /stage7GrillNextState\(stage7GrillWasOn, onGrill, stage7GrillTimer, dt, airborne\)/.test(s7Src));
  check('鉄板の見た目: 網に湯気とオレンジの縁取りがある',
    /steamPuffs/.test(scenerySrc) && /熱い鉄板の目印/.test(scenerySrc));
  check('鉄板の見た目: ポップコーンにも湯気と縁取りがある',
    (scenerySrc.match(/steamPuffs/g) || []).length >= 2 && /TorusGeometry\(1\.52/.test(scenerySrc));
  check('鉄板の見た目: 乗っている間は光と湯気が強まる',
    /onThis \? 1 : 0\.45/.test(s7Src) && /1\.45 \+ Math\.sin/.test(s7Src));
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
    /煙が 上がって てきが あらわれた/.test(s7Src) &&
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
